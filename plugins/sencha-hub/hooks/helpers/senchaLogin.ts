import type { EngineInterface } from 'claude-code'
import { readIdentityRecord } from './identity'

// the name and git name from the plugin-wide identity record, sent with a sign-in or log out so the Worker's log row has them
async function identityBody($: EngineInterface): Promise<{ name: string; gitname: string }> {
  const known = await readIdentityRecord($)
  return { name: known?.name ?? '', gitname: known?.gitname ?? '' }
}

// Sencha sign-in, trial sign-up and trial sign-in. All the logic is in the AI Hub Worker (worker/sencha-login.ts in the
// plugin folder): this module only sends the form and reads the reply. Passwords go to the Worker in the request body
// only; they are never logged or returned.

const BASE = 'https://ai-hub.gusmano.workers.dev'
export const REGISTER_OPTIONS_ENDPOINT = `${BASE}/api/sencha-register-options`
export const SENCHA_LOGIN_ENDPOINT = `${BASE}/api/sencha-login`
export const TRIAL_ENDPOINT = `${BASE}/api/sencha-trial`
export const TRIAL_LOGIN_ENDPOINT = `${BASE}/api/sencha-trial-login`
export const LOGOUT_ENDPOINT = `${BASE}/api/sencha-logout`

// Ends every copy of this sign-in on the server (the Worker bumps the account's session counter, so the stored token stops
// working everywhere). Returns false when the Worker could not be reached; the local sign-out still happens.
export async function senchaLogout($: EngineInterface, token: string): Promise<boolean> {
  try {
    const res = await $.http.fetch(LOGOUT_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, ...(await identityBody($)) }),
    })
    return res.status === 200
  }
  catch {
    return false
  }
}

// the account data the Worker returns
export type SenchaAccount = Record<string, unknown>

// success with the account data (and the token, for Pro and Enterprise), or an error message the form shows
// entitlement: the signed Pro or Enterprise token the client checks offline (absent for trials)
// answered: the Worker replied with a refusal (its error is shown), as opposed to a network failure
export type SenchaLoginResult = { success: boolean; data?: SenchaAccount; token?: string; entitlement?: string; error?: string; answered?: boolean }

export type AccountType = 'trial' | 'pro' | 'enterprise'

// the trial form's fields, named as the Worker reads them
export type TrialForm = {
  firstName: string; lastName: string; company: string; email: string; phone: string
  country: string; state: string; agreeTerms: boolean; privacyOptIn: boolean
}

export type RegisterOptions = {
  countries: { code: string; name: string }[]
  states: Record<string, { code: string; name: string }[]>
  gdprCountries: string[]
  stateLabels: Record<string, string>
}

type Reply = { ok?: boolean; error?: string; data?: SenchaAccount; token?: string; entitlement?: string } & Record<string, unknown>

// Posts JSON to the Worker and returns its reply, or a failure with the message to show.
async function post($: EngineInterface, url: string, body: unknown, fail: string): Promise<SenchaLoginResult> {
  try {
    const res = await $.http.fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const reply = parseJson(res.text) as Reply | undefined
    if (reply?.ok === true && reply.data) {
      return { success: true, data: reply.data, token: reply.token, entitlement: reply.entitlement }
    }
    return { success: false, error: reply?.error ?? `${fail} (HTTP ${res.status}).`, answered: reply !== undefined }
  }
  catch (err: any) {
    return { success: false, error: `${fail}: ${err?.message ?? String(err)}` }
  }
}

// Pro or Enterprise sign-in. The Worker rejects an account whose license is not the chosen type.
export async function senchaLogin($: EngineInterface, email: string, password: string, accountType: 'pro' | 'enterprise'): Promise<SenchaLoginResult> {
  return post($, SENCHA_LOGIN_ENDPOINT, { email, password, accountType, ...(await identityBody($)) }, 'Sign-in failed')
}

// Trial sign-up. The Worker validates the form, checks the email, sends the lead and saves the trial.
export function senchaTrial($: EngineInterface, form: TrialForm): Promise<SenchaLoginResult> {
  return post($, TRIAL_ENDPOINT, form, 'Sign-up failed')
}

// Sign in to an existing trial with its email only.
export function senchaTrialLogin($: EngineInterface, email: string): Promise<SenchaLoginResult> {
  return post($, TRIAL_LOGIN_ENDPOINT, { email }, 'Sign-in failed')
}

// The country, state and GDPR lists for the trial form, or null when the Worker cannot be reached.
export async function fetchRegisterOptions($: EngineInterface): Promise<RegisterOptions | null> {
  try {
    const res = await $.http.fetch(REGISTER_OPTIONS_ENDPOINT)
    const body = parseJson(res.text) as (Reply & RegisterOptions) | undefined
    if (!body?.ok) return null
    return { countries: body.countries, states: body.states, gdprCountries: body.gdprCountries, stateLabels: body.stateLabels }
  }
  catch {
    return null
  }
}

// the reply's JSON, or undefined when it is not JSON
function parseJson(text: unknown): unknown {
  try { return JSON.parse(String(text ?? '')) } catch { return undefined }
}
