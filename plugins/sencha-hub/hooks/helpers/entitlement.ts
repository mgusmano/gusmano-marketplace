import type { EngineInterface } from 'claude-code'
import { signInLog } from './signInLog'
import { readIdentityRecord, writeIdentityRecord } from './identity'

// The signed Pro or Enterprise entitlement, kept in the plugin's store so a returning person stays signed in after a restart.
// Only the signed token is kept: never the password, and never the Sencha access token. The Worker signs the token and
// checks it on restore (POST /api/sencha-verify-entitlement), so the host needs no crypto of its own.
// Trials have no entitlement and are not kept here.

const BASE = 'https://ai-hub.gusmano.workers.dev'
const VERIFY_ENDPOINT = `${BASE}/api/sencha-verify-entitlement`

// the claims the Worker signs (see entitlement.ts in the Worker)
export type EntitlementClaims = { v: number; sub: string; type: 'pro' | 'enterprise'; iat: number; exp: number; deviceId?: string; details?: Record<string, unknown> }

// Keeps the signed entitlement after a Pro or Enterprise sign-in. The token itself is not logged.
export async function saveEntitlement($: EngineInterface, token: string): Promise<void> {
  await writeIdentityRecord($, { token })
  await signInLog($, 'save entitlement', 'kept', { bytes: token.length })
}

// Why the last restore returned no claims: 'expired' (a genuine sign-in whose time ran out), 'invalid', 'unreachable', or 'none' (nothing kept).
export type RestoreReason = 'none' | 'expired' | 'invalid' | 'unreachable'
let lastRestoreReason: RestoreReason = 'none'
export function restoreReason(): RestoreReason { return lastRestoreReason }

// Reads the kept entitlement and asks the Worker to check it. Returns its claims when still good.
// An expired or invalid token is cleared. A network failure keeps it and returns null, so a later start can try again.
export async function restoreEntitlement($: EngineInterface): Promise<EntitlementClaims | null> {
  lastRestoreReason = 'none'
  const cause = 'verify entitlement'
  let kept: string
  try {
    kept = (await readIdentityRecord($))?.token ?? ''
  }
  catch (err) {
    await signInLog($, cause, 'store read failed', { message: err instanceof Error ? err.message : String(err) })
    return null
  }
  if (kept === '') {
    // nothing kept: no request is made, and nothing is logged (this runs on every turn for a signed-out person)
    return null
  }
  try {
    const res = await $.http.fetch(VERIFY_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: kept }),
    })
    const reply = JSON.parse(res.text) as { ok?: boolean; claims?: EntitlementClaims; error?: string; reason?: string }
    if (reply.ok === true && reply.claims) {
      await signInLog($, cause, 'verified', { sub: reply.claims.sub, type: reply.claims.type, exp: reply.claims.exp, httpStatus: res.status })
      return reply.claims
    }
    lastRestoreReason = reply.reason === 'expired' ? 'expired' : 'invalid'
    await signInLog($, cause, lastRestoreReason === 'expired' ? 'expired, cleared' : 'rejected, cleared', { httpStatus: res.status, error: reply.error ?? 'no reason given' })
    await clearEntitlement($)
    return null
  }
  catch (err) {
    lastRestoreReason = 'unreachable'
    await signInLog($, cause, 'network error, kept for next try', { message: err instanceof Error ? err.message : String(err) })
    return null
  }
}

// The kept entitlement token itself ('' when none). Read locally from the shared store; the token is only compared, never logged.
export async function keptEntitlementToken($: EngineInterface): Promise<string> {
  return (await readIdentityRecord($))?.token ?? ''
}

// Whether a kept entitlement exists in the plugin-wide identity record. The store is shared by every session, so this tells whether anyone is still logged in.
export async function keptEntitlementPresent($: EngineInterface): Promise<boolean> {
  const record = await readIdentityRecord($)
  return (record?.token ?? '') !== '' || (record?.trialEmail ?? '') !== ''
}

// The email of the signed-in trial, kept so it can be checked again on the next start ('' when none).
export async function keptTrialEmail($: EngineInterface): Promise<string> {
  return (await readIdentityRecord($))?.trialEmail ?? ''
}

// Keeps the email of a signed-in trial.
export async function saveTrialEmail($: EngineInterface, email: string): Promise<void> {
  await writeIdentityRecord($, { trialEmail: email })
}

// Forgets the kept entitlement (sign-out, or a rejected one).
export async function clearEntitlement($: EngineInterface): Promise<void> {
  await writeIdentityRecord($, { token: '', trialEmail: '' })
}
