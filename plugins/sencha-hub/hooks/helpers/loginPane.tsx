import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import { doError } from '../../common'
import { buildHeader } from './header'
import { senchaLogin, senchaLogout, senchaTrial, senchaTrialLogin } from './senchaLogin'
import type { SenchaAccount, AccountType, TrialForm } from './senchaLogin'
import { TRIAL_COUNTRIES, TRIAL_STATES, TRIAL_GDPR_COUNTRIES, STATE_LABELS } from './registerData'
import { saveEntitlement, restoreEntitlement, restoreReason, clearEntitlement, keptEntitlementPresent, keptEntitlementToken, keptTrialEmail, saveTrialEmail } from './entitlement'
import { signInLog } from './signInLog'
import { readIdentityRecord, ensureIdentity } from './identity'
import { postLogRow } from './logApi'

// Log-in lifetime
// How long a Pro or Enterprise log-in stays valid, in milliseconds, counted from the moment the person logged in. Change this number to set the lifetime.
// 8 hours. (It was a 10-second test value, which logged every session out after 10 seconds.)
const LOGIN_LIFETIME_MS = 8 * 60 * 60 * 1000
//const LOGIN_LIFETIME_MS = 10000
// the time this session's log-in ends (epoch ms), or 0 when not logged in
let loginExpiresAt = 0

// ---------------------------------------------------------------------------
// Module state. Every variable this module keeps is declared here, at the top.
// ---------------------------------------------------------------------------

// Form state. The password lives only in this module, is never stored, and is cleared after each attempt.
let loginEmail = ''
let loginPassword = ''
// true from a successful sign-in until a sign-out: read by the hooks, so a held command runs right after sign-in even before the shared atom reads back
let signedInThisSession = false
// true when this session's sign-in is a trial: a trial has no kept entitlement, so the shared-store check skips it (the lifetime still applies)
let signedInAsTrial = false

// Pane id and its one-time flag
// the Login side pane's id, opened from the Login button
export const LOGIN_PANE = 'sencha-login'
// the id prefix of the welcome row placed in the transcript after each sign-in ("Welcome" and the email); register.tsx draws it
export const WELCOME = 'sencha-welcome'
// whether the Login pane has already asked for the session-identity lookup in this session, so opening it again does not fork again
let paneLookupAsked = false

// the email of the account signed in with this form ('' when signed out), read by the above-prompt row
export const loginAtom = atom({ plugin: 'sencha-hub', key: 'login' } as const, '' as string)
// the signed-in account's license_type ('' when signed out): read with read($, licenseTypeAtom) by any function that checks it
export const licenseTypeAtom = atom({ plugin: 'sencha-hub', key: 'license-type' } as const, '' as string)
// the license_type of an account's data, or '' when it has none
function licenseTypeOf(account: SenchaAccount | null): string {
  const type = account?.license_type
  return typeof type === 'string' ? type : ''
}

// the account type the radio buttons show: trial, pro or enterprise (the same three as the VS Code extension)
let accountType: AccountType = 'enterprise'
// trial only: true (the default) shows the email-only form for an existing trial; false shows the sign-up form
let trialSignIn = true
const emptyTrial: TrialForm = { firstName: '', lastName: '', company: '', email: '', phone: '', country: '', state: '', agreeTerms: false, privacyOptIn: false }
let trialForm: TrialForm = { ...emptyTrial }
// the country, state and GDPR lists the trial form uses, built into the plugin (see registerData.ts)
const registerOptions = { countries: TRIAL_COUNTRIES, states: TRIAL_STATES, gdprCountries: TRIAL_GDPR_COUNTRIES, stateLabels: STATE_LABELS }

// a prompt that was blocked while signed out: held here, and sent again once a sign-in succeeds
let heldPrompt = ''
// the email of the last successful sign-in, kept so a log off does not clear it from the field
let lastSignedInEmail = ''
let loginBusy = false
let loginStatus = ''
// true when loginStatus is an error (drawn in red, as the other panes draw errors)
let loginStatusIsError = false
// the whole account data the last successful sign-in returned, or null
let loginAccount: SenchaAccount | null = null
// the access token the sign-in returned (Pro and Enterprise only), shown with the account data; kept only in this module
let loginToken = ''
// a trial sign-in's signed token: kept in memory for this session only (never saved), so Log out can end it on the Worker
let trialLogoutToken = ''
// the signed entitlement the Worker checks: a trial's is kept in memory only, a Pro or Enterprise one is kept in the store.
// (loginToken is the Sencha account's own API token, which the Worker does not accept, so it is not used here.)
export async function currentEntitlementToken($: EngineInterface): Promise<string> {
  return trialLogoutToken || (await keptEntitlementToken($))
}

// How many renders are in flight. State writes are refused while one is, so a timer that wants to write waits for it.
let renderDepth = 0

// Watcher state: the shared-store watch and the header's log-out timer
// Watches the shared store for a log out made in another session, so this session's indicator follows within a few seconds.
// The store read is local, so the check is cheap. Started once per session from session.start.
const LOGIN_WATCH_MS = 3000
// how often the header's log-out timer redraws while logged in, in milliseconds
const COUNTDOWN_TICK_MS = 1000
let loginWatchStarted = false
// the last kept token this session looked at: the Worker is asked only when the stored token changes, not on every tick
let lastStoredToken: string | null = null

// Layout and picker state
// the table's label column is as wide as "Password:"; the field column takes the rest of each row, so both rows match
const LABEL_COLUMN = 10
// the width, in cells, of each text field's box: the input fills it (the host sets the pane's own width, so this is fixed)
const FIELD_WIDTH = 80
// The country and state pickers: a Find box narrows the list, and at most MATCH_MAX matches show as buttons.
// Before anything is typed, the common countries show as shortcuts. Once chosen, the pick shows on one line with a Change button.
const MATCH_MAX = 8
const COMMON_COUNTRIES = ['US', 'CA', 'GB', 'AU', 'DE', 'FR']
let countryFilter = ''
let stateFilter = ''

// ---------------------------------------------------------------------------
// Functions
// ---------------------------------------------------------------------------

// what caused this sign-in, from the form state of the attempt: named in the sencha.log line
function signInCause(): string {
  if (accountType === 'trial') return trialSignIn ? 'trial sign-in' : 'trial sign-up'
  return `new login (${accountType})`
}

function loginLifetimeOver(): boolean {
  return signedInThisSession && loginExpiresAt > 0 && Date.now() >= loginExpiresAt
}

// runs `run` once a surface is attached: checks every half second for up to 30 seconds, then gives up quietly
function whenSurface($: EngineInterface, run: () => Promise<unknown>, attemptsLeft = 60): void {
  const quiet = (err: unknown) => /no-surface|no surface/i.test(String((err as { message?: string })?.message ?? err))
  Promise.resolve($.session.surfaces())
    .then(surfaces => {
      if (Array.isArray(surfaces) && surfaces.length > 0) return run()
      if (attemptsLeft > 0) {
        (globalThis as any).setTimeout(() => whenSurface($, run, attemptsLeft - 1), 500)
      }
    })
    .catch(err => { if (!quiet(err)) doError($, err) })
}

// sends a held prompt: a text that starts with /name runs that command (the host refuses a /command given to prompt.submit); anything else is submitted as the person's words
async function sendHeld($: EngineInterface, text: string): Promise<unknown> {
  const slash = text.match(/^\s*\/([^\s]+)\s*([\s\S]*)$/)
  if (slash) return $.command.run({ command: slash[1] ?? '', args: (slash[2] ?? '').trim() })
  return $.prompt.submit({ text, asUser: true })
}

function takeHeldPrompt(): string {
  const text = heldPrompt
  heldPrompt = ''
  return text
}

// the trial form's agreements are cleared when the account type changes, as the extension does
function clearAgreements(): void {
  trialForm = { ...trialForm, state: '', agreeTerms: false, privacyOptIn: false }
}

// the transcript card that says the session is logged out (the Welcome card from sign-in does not change on its own)
async function placeLoggedOutCard($: EngineInterface): Promise<void> {
  await $.ui.place({ id: `${WELCOME}-out-${Date.now()}` }).catch(err => doError($, err))
}

// Shared success path for every sign-in kind: records the account, updates the atom and sends any held prompt.
async function finishSignIn($: EngineInterface, email: string, data: SenchaAccount, token?: string, entitlement?: string): Promise<void> {
  loginStatus = `Logged in as ${String(data.email ?? email)}`
  loginAccount = data
  loginToken = token ?? ''
  loginExpiresAt = Date.now() + LOGIN_LIFETIME_MS
  // Pro and Enterprise keep the signed entitlement, so the next start restores the sign-in (trials have none)
  const cause = signInCause()
  if (accountType === 'trial') {
    // a trial keeps no token (the Worker sends none): its email is kept, and checked again on the next start
    trialLogoutToken = entitlement ?? ''
    await saveTrialEmail($, email)
  }
  else if (entitlement) {
    try { await saveEntitlement($, entitlement) }
    catch (err) { await signInLog($, cause, 'save failed', { message: err instanceof Error ? err.message : String(err) }) }
  }
  else {
    // no entitlement came back: the Worker sends one only when its signing key is set, and trials never get one
    await signInLog($, cause, 'signed in, no entitlement in the reply', { accountType })
  }
  await signInLog($, cause, 'signed in', { email, accountType })
  await update($, loginAtom, () => email)
  await update($, licenseTypeAtom, () => licenseTypeOf(data))
  lastSignedInEmail = email
  signedInThisSession = true
  signedInAsTrial = accountType === 'trial'
  // a prompt held while signed out goes now, as the person's own words; not awaited, so the sign-in still finishes
  const held = takeHeldPrompt()
  if (held) Promise.resolve(sendHeld($, held)).catch(err => doError($, err))
  // the welcome row: a new one each sign-in, so each sign-in adds its own "Welcome <email>" to the transcript
  await $.ui.place({ id: `${WELCOME}-${Date.now()}` }).catch(err => doError($, err))
  $.ui.invalidate('ui.render')
}

// Runs the sign-in for the current form: Pro or Enterprise (email and password), trial sign-up, or trial sign-in (email only).
// The Worker does the checks and the Sencha calls; this only sends the form and shows the reply.
async function signIn($: EngineInterface): Promise<void> {
  loginBusy = true
  loginStatus = ''
  loginStatusIsError = false
  loginAccount = null
  $.ui.invalidate('ui.render')
  try {
    if (accountType === 'trial' && trialSignIn) {
      const email = trialForm.email.trim()
      if (!email) { loginStatus = 'Enter the email you created the trial with.'; loginStatusIsError = true; return }
      const result = await senchaTrialLogin($, email)
      if (result.success && result.data) await finishSignIn($, email, result.data, undefined, result.entitlement)
      else { loginStatus = result.error ?? 'Log-in failed.'; loginStatusIsError = true; await signInLog($, signInCause(), 'failed', { error: loginStatus }) }
      return
    }
    if (accountType === 'trial') {
      const form = { ...trialForm, email: trialForm.email.trim() }
      const result = await senchaTrial($, form)
      if (result.success && result.data) await finishSignIn($, form.email, result.data, undefined, result.entitlement)
      else { loginStatus = result.error ?? 'Trial start failed.'; loginStatusIsError = true; await signInLog($, signInCause(), 'failed', { error: loginStatus }) }
      return
    }
    const email = loginEmail.trim()
    const password = loginPassword
    if (!email || !password) { loginStatus = 'Enter both an email and a password.'; loginStatusIsError = true; return }
    const result = await senchaLogin($, email, password, accountType)
    if (result.success && result.data) await finishSignIn($, email, result.data, result.token, result.entitlement)
    else { loginStatus = result.error ?? 'Log-in failed.'; loginStatusIsError = true; await signInLog($, signInCause(), 'failed', { error: loginStatus }) }
  }
  catch (err) {
    loginStatus = `Log-in failed: ${err instanceof Error ? err.message : String(err)}`
    loginStatusIsError = true
    await signInLog($, signInCause(), 'threw', { message: loginStatus })
    doError($, err)
  }
  finally {
    // the password is not kept after an attempt
    loginPassword = ''
    loginBusy = false
    $.ui.invalidate('ui.render')
  }
}

// the trial sign-up needs every required field, the state when the country has states, and the agreements (as the extension)
function trialReady(): boolean {
  const t = trialForm
  const needsState = !!registerOptions.states[t.country]
  const isGdpr = !!t.country && registerOptions.gdprCountries.includes(t.country)
  return !!t.firstName.trim() && !!t.lastName.trim() && !!t.company.trim() && !!t.email.trim() && !!t.phone.trim()
    && !!t.country && (!needsState || !!t.state) && t.agreeTerms && (!isGdpr || t.privacyOptIn)
}

// Chooses an account type: clears the status and the agreements, and loads the trial's lists the first time
function chooseAccountType($: EngineInterface, type: AccountType): void {
  accountType = type
  // the trial starts on its email-only form; the sign-up form is reached from "Start a new trial instead"
  trialSignIn = true
  loginStatus = ''
  clearAgreements()
  // the trial email starts from the same email the Enterprise form uses, as the Enterprise form does
  trialForm = { ...trialForm, email: trialForm.email || loginEmail }
  $.ui.invalidate('ui.render')
}

// Ends the log-in when its lifetime has passed: clears the stored sign-in (so every session sees it end) and says why.
// showPane: the timer's expiry brings the Login pane up in this session, focused, so the person sees they are logged out
async function expireLogin($: EngineInterface, showPane = false): Promise<void> {
  // every session that holds this log-in reaches its expiry; only the first one to still see the shared sign-in clears it and logs the row
  const firstToExpire = (await read($, loginAtom)) !== ''
  const wasSignedIn = signedInThisSession
  // the kept token is read before it is cleared, so the log row can be sent with it
  const token = trialLogoutToken || (await keptEntitlementToken($))
  signedInThisSession = false
  signedInAsTrial = false
  loginExpiresAt = 0
  loginAccount = null
  loginToken = ''
  loginStatus = 'Your log-in has expired. Log in again to continue.'
  try {
    if (firstToExpire) {
      // claim the expiry before the slow network write: clearing the shared sign-in first stops the other sessions from also writing a row
      await update($, loginAtom, () => '')
      await update($, licenseTypeAtom, () => '')
      await clearEntitlement($)
    }
    if (firstToExpire) {
      // the timer's log-out goes to the log table in D1 (through the Worker's /api/log), as a row with the account's identity
      const identity = await readIdentityRecord($)
      try {
        await postLogRow($, {
          name: identity?.name ?? '',
          gitname: identity?.gitname ?? '',
          email: identity?.email ?? '',
          timestamp: new Date().toISOString(),
          feedback: 'logged out (timer)',
        }, token)
      }
      catch (err) { doError($, err) }
    }
  }
  catch (err) { doError($, err) }
  if (wasSignedIn) await placeLoggedOutCard($)
  $.ui.invalidate('ui.render')
  if (showPane) openLoginPane($)
}

// log in made in another session: a new stored token restores it here; a removed one (log out elsewhere) clears it here
async function checkStoredLogin($: EngineInterface): Promise<void> {
  const token = await keptEntitlementToken($)
  if (token === lastStoredToken) return
  lastStoredToken = token
  if (token && !signedInThisSession) await restoreSignedIn($)
  // checks the lifetime and a log out elsewhere every tick (a local check)
  if (signedInThisSession) await syncWithStore($)
}

// how many of the first stars in the text are stars the field drew for the password (at most `max` of them)
function leadingStars(text: string, max: number): number {
  let i = 0
  while (i < text.length && i < max && text[i] === '*') i++
  return i
}

// the account data as JSON, one line per row, so every field the sign-in returned is shown
function accountLines(account: SenchaAccount): string[] {
  let json: string
  try { json = JSON.stringify(account, null, 2) ?? String(account) } catch { json = String(account) }
  return json.split('\n')
}

// the radio-style account type row: the selected one shows a filled dot
function accountTypeRow($: EngineInterface, e: any) {
  const { Box, Text, Button } = $.ui.resolve(e)
  const choices: { value: AccountType; label: string }[] = [
    { value: 'enterprise', label: 'Enterprise' },
    { value: 'pro', label: 'Pro' },
    { value: 'trial', label: 'Trial' },
  ]
  return (
    <Box key="login-account-type" flexDirection="row">
      <Box width={LABEL_COLUMN} flexShrink={0}><Text>Account:</Text></Box>
      <Box flexDirection="row" gap="sm">
        {choices.map(c => (
          <Button
            key={`login-type-${c.value}`}
            label={`${accountType === c.value ? '(•)' : '( )'} ${c.label}`}
            disabled={loginBusy}
            onPress={() => chooseAccountType($, c.value)}
          />
        ))}
      </Box>
    </Box>
  )
}

// one labelled row of the form: the label in the label column, the control beside it
// `fill`: the control takes the rest of the pane's width and follows its resizing, instead of FIELD_WIDTH
function formRow($: EngineInterface, e: any, label: string, control: any, key: string, fill = false) {
  const { Box, Text } = $.ui.resolve(e)
  return (
    control
  )
}



// // one labelled row of the form: the label in the label column, the control beside it
// // `fill`: the control takes the rest of the pane's width and follows its resizing, instead of FIELD_WIDTH
// function formRow($: EngineInterface, e: any, label: string, control: any, key: string, fill = false) {
//   const { Box, Text } = $.ui.resolve(e)
//   return (
//     <Box key={key} flexDirection="row" gap="sm">
//       <Box width={LABEL_COLUMN} flexShrink={0}><Text>{label}</Text></Box>
//       {fill ? <Box flexDirection="row" gap="sm" flexGrow={1}>{control}</Box> : <Box flexDirection="row" gap="sm" width={FIELD_WIDTH}>{control}</Box>}
//     </Box>
//   )
// }

// a text input bound to one trial field. The field's name is its placeholder and there is no label, so every
// trial field is the same width and starts at the same column.
// the prefix a field draws before its box: the name, padded with no-break spaces to the width of the Enterprise form's "Email:" prefix
// extra no-break spaces after a sign-up label, so its box starts in the same column as the others (tuned by eye: proportional text)
const FIELD_LABEL_EXTRA: Record<string, number> = { 'First Name:': 2, 'Last Name:': 1, 'Email:': 5, 'Phone:': 3 }
function fieldLabel(name: string): string {
  return name.padEnd(13, '\u00A0') + '\u00A0'.repeat(FIELD_LABEL_EXTRA[name] ?? 0)
}

function trialInput($: EngineInterface, e: any, field: keyof TrialForm, text: string, name: string) {
  const { Input } = $.ui.resolve(e)
  return (
    <Input
      key={`trial-${field}`}
      label={fieldLabel(name)}
      placeholder={'Enter ' + text + '\n' + '*Required*'}
      rows={2}
      value={String(trialForm[field] ?? '')}
      onInput={(value: string) => { trialForm = { ...trialForm, [field]: value }; $.ui.invalidate('ui.render') }}
      onSubmit={(value: string) => { trialForm = { ...trialForm, [field]: value }; $.ui.invalidate('ui.render') }}
    />
  )
}

// the matches for a filter, as buttons (at most MATCH_MAX), with a note when more match
function matchButtons<T extends { code: string; name: string }>(
  $: EngineInterface, e: any, prefix: string, items: T[], onPick: (code: string) => void,
) {
  const { Box, Text, Button } = $.ui.resolve(e)
  const shown = items.slice(0, MATCH_MAX)
  return (
    <Box flexDirection="column" gap="sm">
      <Box flexDirection="row" flexWrap="wrap" gap="sm">
        {shown.map(o => (
          <Button key={`${prefix}-${o.code}`} label={o.name} onPress={() => onPick(o.code)} />
        ))}
      </Box>
      {items.length === 0 && <Text size="caption">No matches. Try another word.</Text>}
      {items.length > MATCH_MAX && <Text size="caption">{`Showing ${MATCH_MAX} of ${items.length}. Type more to narrow the list.`}</Text>}
    </Box>
  )
}

// a Find box and its matches for one list, or the chosen entry with a Change button
function findPicker<T extends { code: string; name: string }>(
  $: EngineInterface, e: any, prefix: string, label: string, items: T[], chosen: string,
  filter: string, setFilter: (value: string) => void, onPick: (code: string) => void, onChange: () => void,
) {
  const { Box, Text, Button, Input } = $.ui.resolve(e)
  const picked = items.find(o => o.code === chosen)
  if (picked) {
    return (
      <Box flexDirection="row" gap="sm">
        <Text>{`${label}: ${picked.name}`}</Text>
        <Button key={`${prefix}-change`} label="Change" onPress={onChange} />
      </Box>
    )
  }
  const f = filter.trim().toLowerCase()
  const matches = items.filter(o => f === '' || o.name.toLowerCase().includes(f))
  const shortcuts = f === '' ? items.filter(o => COMMON_COUNTRIES.includes(o.code) && prefix === 'trial-country') : []
  return (
    <Box flexDirection="column" gap="sm">
      {formRow($, e, `${label} find:`, <Input
        key={`${prefix}-filter`}
        label={fieldLabel(`${label} find:`)}
        placeholder={`type to find a ${label.toLowerCase()}`}
        value={filter}
        onInput={(value: string) => { setFilter(value); $.ui.invalidate('ui.render') }}
        onSubmit={(value: string) => { setFilter(value); $.ui.invalidate('ui.render') }}
      />, `${prefix}-filter-row`)}
      {f === '' && shortcuts.length > 0 && <Text size="caption">Common countries:</Text>}
      {f === '' && shortcuts.length > 0 && (
        <Box flexDirection="row" flexWrap="wrap" gap="sm">
          {shortcuts.map(o => (
            <Button key={`${prefix}-common-${o.code}`} label={o.name} onPress={() => onPick(o.code)} />
          ))}
        </Box>
      )}
      {f !== '' && matchButtons($, e, `${prefix}-match`, matches, onPick)}
    </Box>
  )
}

// the trial sign-up form: the same fields and rules as the extension's sign-up page
function trialSignUpForm($: EngineInterface, e: any) {
  const { Box, Text, Button } = $.ui.resolve(e)
  const t = trialForm
  const countries = registerOptions.countries
  const stateList = registerOptions.states[t.country]
  const isGdpr = !!t.country && registerOptions.gdprCountries.includes(t.country)
  const stateLabel = registerOptions.stateLabels[t.country] ?? 'State'
  return (
    <Box flexDirection="column" gap="sm">
      {formRow($, e, 'First Name:', trialInput($, e, 'firstName', 'First Name', 'First Name:'), 'trial-first')}
      {formRow($, e, 'Last Name:', trialInput($, e, 'lastName', 'Last Name', 'Last Name:'), 'trial-last')}
      {formRow($, e, 'Company:', trialInput($, e, 'company', 'Company', 'Company:'), 'trial-company')}
      {formRow($, e, 'Email:', trialInput($, e, 'email', 'Email', 'Email:'), 'trial-email')}
      {formRow($, e, 'Phone:', trialInput($, e, 'phone', 'Phone Number', 'Phone:'), 'trial-phone')}
      {findPicker($, e, 'trial-country', 'Country', countries, t.country, countryFilter,
        value => { countryFilter = value },
        code => { trialForm = { ...trialForm, country: code, state: '' }; stateFilter = ''; countryFilter = ''; $.ui.invalidate('ui.render') },
        () => { trialForm = { ...trialForm, country: '', state: '' }; $.ui.invalidate('ui.render') })}
      {stateList && findPicker($, e, 'trial-state', stateLabel, stateList, t.state, stateFilter,
        value => { stateFilter = value },
        code => { trialForm = { ...trialForm, state: code }; stateFilter = ''; $.ui.invalidate('ui.render') },
        () => { trialForm = { ...trialForm, state: '' }; $.ui.invalidate('ui.render') })}
      <Button
        key="trial-agree"
        label={`${t.agreeTerms ? '[x]' : '[ ]'} I agree to the Software License Agreement (https://www.sencha.com/legal/sencha-software-license-agreement)`}
        onPress={() => { trialForm = { ...trialForm, agreeTerms: !trialForm.agreeTerms }; $.ui.invalidate('ui.render') }}
      />
      {isGdpr && (
        <Button
          key="trial-privacy"
          label={`${t.privacyOptIn ? '[x]' : '[ ]'} I accept the Terms and Conditions (https://www.ideracorp.com/legal/sencha#tabs-2) and Privacy Statement (https://www.ideracorp.com/legal/sencha#tabs-3)`}
          onPress={() => { trialForm = { ...trialForm, privacyOptIn: !trialForm.privacyOptIn }; $.ui.invalidate('ui.render') }}
        />
      )}
    </Box>
  )
}

// the trial sign-in form: only the email the trial was signed up with (a trial has no password)
function trialSignInForm($: EngineInterface, e: any) {
  const { Box, Input } = $.ui.resolve(e)
  return (
    <Box flexDirection="column" width={'100%'} gap="sm">
      {formRow($, e, 'Email:', <Input
        key="trial-signin-email-input"
        placeholder={'Enter Email\n' + '*Required*'}
        label={'Email:\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0'}
        rows={2}
        value={trialForm.email}
        onInput={(value: string) => { trialForm = { ...trialForm, email: value }; $.ui.invalidate('ui.render') }}
        // Enter runs Log in to trial
        onSubmit={(value: string) => {
          trialForm = { ...trialForm, email: value }
          if (value.trim()) signIn($).catch(err => doError($, err))
          else $.ui.invalidate('ui.render')
        }}
      />, 'trial-signin-email')}
    </Box>
  )
}

// the Pro or Enterprise form: email and password
function passwordSignInForm($: EngineInterface, e: any) {
  const { Box, Input, Text } = $.ui.resolve(e)
  return (
    <Box flexDirection="column" width={'100%'} gap="sm" marginBottom="sm">

      {/* <Box flexDirection="column" gap="sm">
        <Input
          key="login-email2"
          label={'Email:\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0'}
          placeholder="you@example.com"
          value={loginEmail}
          rows={2}
          onInput={(value: string) => { loginEmail = value }}
          onSubmit={(value: string) => { loginEmail = value; $.ui.invalidate('ui.render') }}
        />
      </Box>

      <Box flexDirection="column" gap="sm">
        <Input
          key="login-password2"
          label="Password:"
          placeholder="password"
          value={'*'.repeat(loginPassword.length)}
          rows={2}
          onInput={(value: string) => {
            // the field holds stars for the password so far, so the stars that are still there are kept and the rest is typed
            const kept = leadingStars(value, loginPassword.length)
            loginPassword = loginPassword.slice(0, kept) + value.slice(kept)
            $.ui.invalidate('ui.render')
          }}
          onSubmit={() => { signIn($).catch(err => doError($, err)) }}
        />
      </Box>

      <Box flexDirection="column" gap="sm">
        <Text size="caption">The password is not kept after a sign-in attempt.</Text>
      </Box> */}

      {formRow($, e, 'Email:', <Input
        key="login-email"
        placeholder={'Enter Email\n' + '*Required*'}
        value={loginEmail}
        label={'Email:\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0'}
        rows={2}
        onInput={(value: string) => { loginEmail = value }}
        onSubmit={(value: string) => { loginEmail = value; $.ui.invalidate('ui.render') }}
      />, 'login-email-row', true)}
      {formRow($, e, 'Password:', <Input
        key="login-password2"
        placeholder={'Enter Password\n' + '*Required*'}
        // the input has no masked mode: it draws one star per character, and the real password is kept here
        value={'*'.repeat(loginPassword.length)}
        label="Password:"
        rows={2}
        onInput={(value: string) => {
          // the field holds stars for the password so far, so the stars that are still there are kept and the rest is typed
          const kept = leadingStars(value, loginPassword.length)
          loginPassword = loginPassword.slice(0, kept) + value.slice(kept)
          $.ui.invalidate('ui.render')
        }}
        onSubmit={() => { signIn($).catch(err => doError($, err)) }}
      />, 'login-password-row', true)}
    </Box>
  )
}

// the signed-in view: who is signed in, and a sign out button. The account details are drawn by accountDetails below it.
function signedInView($: EngineInterface, e: any) {
  const { Box, Text, Button } = $.ui.resolve(e)
  return (
    <Box flexDirection="column" width={'100%'} gap="sm">
      {!loginAccount && <Text size="caption">Account details are not on this login. Log out and log in again to see them.</Text>}
      <Button key="login-signout" label="Log out" onPress={() => { signOut($).catch(err => doError($, err)) }} />
    </Box>
  )
}

// milliseconds left before this session's log-in ends (0 when not logged in); read by the header row's log-out timer
function logoutCountdownMs(): number {
  if (!signedInThisSession || loginExpiresAt <= 0) return 0
  return Math.max(0, loginExpiresAt - Date.now())
}

// the time left as hours, minutes and seconds, e.g. "7h 59m 58s" (seconds round up, so it reads 0s only at the end)
function formatCountdown(ms: number): string {
  const total = Math.ceil(Math.max(0, ms) / 1000)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return `${h}h ${m}m ${s}s`
}

// true (once per session) when the pane has no email to suggest and the identity lookup should run now: the caller runs it, outside the render
function claimPaneIdentityAsk(): boolean {
  if (loginEmail || signedInThisSession || paneLookupAsked) return false
  paneLookupAsked = true
  return true
}

// Runs `run` (which may write state) once no render is in flight, checking again every 20 ms until then
function outsideRender($: EngineInterface, run: () => Promise<unknown>): void {
  if (renderDepth > 0) {
    (globalThis as any).setTimeout(() => outsideRender($, run), 20)
    return
  }
  // a timer, not a microtask: the write must land after the current render dispatch has finished, or the host refuses it
  ; (globalThis as any).setTimeout(() => { Promise.resolve().then(run).catch(err => doError($, err)) }, 0)
}

async function syncWithStore($: EngineInterface): Promise<void> {
  if (!signedInThisSession) return
  if (loginLifetimeOver()) { await expireLogin($); return }
  if (signedInAsTrial || (await keptEntitlementPresent($))) return
  signedInThisSession = false
  lastSignedInEmail = ''
  loginAccount = null
  loginToken = ''
  loginStatus = 'Logged off.'
  await update($, loginAtom, () => '')
  await update($, licenseTypeAtom, () => '')
  $.ui.invalidate('ui.render')
}

// Clears the signed-in account: the pane's account data and the shared atom the above-prompt row reads.
async function signOut($: EngineInterface): Promise<void> {
  const wasSignedIn = signedInThisSession
  signedInThisSession = false
  signedInAsTrial = false
  loginExpiresAt = 0
  loginAccount = null
  loginToken = ''
  loginStatus = 'Logged off.'
  // the email stays in the field after a log off: it is kept in its own variable, not cleared with the account
  loginEmail = lastSignedInEmail || loginEmail
  try {
    // ends every copy of this sign-in on the server first (the Worker logs the sign-out), then forgets it here
    const token = trialLogoutToken || (await keptEntitlementToken($))
    trialLogoutToken = ''
    // the Worker ends the sign-in on the server and writes the log-out row (its text is set on the Worker side)
    if (token) await senchaLogout($, token)
    // a log off forgets the kept entitlement too, so the next start asks for a sign-in
    await clearEntitlement($)
    await update($, loginAtom, () => '')
    await update($, licenseTypeAtom, () => '')
    await signInLog($, 'log out', 'signed out', { email: loginEmail, serverEnded: token !== '' })
  }
  catch (err) {
    doError($, err)
  }
  if (wasSignedIn) await placeLoggedOutCard($)
  $.ui.invalidate('ui.render')
}

// function loginForm($: EngineInterface, e: any) {
//   if (signedInThisSession) return signedInView($, e)
//   const { Box, Text, Button, Progress, Input } = $.ui.resolve(e)
//   const isTrial = accountType === 'trial'
//   const canSubmit = !loginBusy && (!isTrial || (trialSignIn ? !!trialForm.email.trim() : trialReady()))
//   const heading = isTrial ? (trialSignIn ? 'Log in to your trial' : 'Start a trial') : 'Log in to your Sencha account'
//   return (
//     <Box flexDirection="column" width={'100%'} gap="sm">


//       {isTrial
//         ? <Text>hi</Text>
//         : passwordSignInForm($, e)
//       }

//     </Box>

//   )
// }

// the sign-in form: the account type radio row, the form for that type, the submit button, and the result under it
// `signedIn`: the render's own check (the session is logged in and the shared store still holds it), so a cleared session shows Log in
function loginForm($: EngineInterface, e: any, signedIn: boolean) {
  if (signedIn) return signedInView($, e)
  const { Box, Text, Button, Progress, Input } = $.ui.resolve(e)
  const isTrial = accountType === 'trial'
  const canSubmit = !loginBusy && (!isTrial || (trialSignIn ? !!trialForm.email.trim() : trialReady()))
  const accountName = accountType === 'enterprise' ? 'Enterprise' : 'Pro'
  const heading = isTrial ? (trialSignIn ? 'Log into your Sencha Trial account' : 'Create a 30-day Sencha trial account. No password is needed.') : `Log in to your Sencha ${accountName} account`
  return (
    <Box flexDirection="column" width={'100%'} gap="sm">






      {accountTypeRow($, e)}
      {isTrial
        ? (
          <Box key="trial-heading-row" flexDirection="row" gap="sm" height={1}>
            <Text>{heading}</Text>
            <Box flexGrow={1} />
            {trialSignIn
              ? <Button key="trial-to-signup" label="Create a Sencha trial account" onPress={() => { trialSignIn = false; loginStatus = ''; trialForm = { ...trialForm, email: trialForm.email || loginEmail }; $.ui.invalidate('ui.render') }} />
              : <Button key="trial-to-signin" label="Already have a trial? Log In" onPress={() => { trialSignIn = true; loginStatus = ''; trialForm = { ...trialForm, email: trialForm.email || loginEmail }; $.ui.invalidate('ui.render') }} />}
          </Box>
        )
        : <Text>{heading}</Text>}
      {isTrial
        ? (trialSignIn ? trialSignInForm($, e) : trialSignUpForm($, e))
        : passwordSignInForm($, e)}
      <Button
        key="login-submit"
        label={isTrial ? (trialSignIn ? 'Log in to trial' : 'Create trial') : 'Log in'}
        disabled={!canSubmit}
        onPress={() => { signIn($).catch(err => doError($, err)) }}
      />
      <Box key="login-status" minHeight={1}>
        {loginBusy
          ? <Progress key="login-progress" label={isTrial ? 'Submitting...' : 'Logging in...'} />
          : loginStatus
            ? <Text color={loginStatusIsError ? '#f87171' : undefined}>{loginStatus}</Text>
            : null}
      </Box>
    </Box>
  )
}

export function watchLoginState($: EngineInterface): void {
  if (loginWatchStarted) return
  loginWatchStarted = true
    ; (globalThis as any).setInterval(() => { outsideRender($, () => checkStoredLogin($)) }, LOGIN_WATCH_MS)
    // the log-out timer: redraws the header while logged in, and ends the log-in the moment its time runs out
    ; (globalThis as any).setInterval(() => {
      if (!signedInThisSession) return
      if (loginLifetimeOver()) { outsideRender($, () => expireLogin($, true)); return }
      // drops the session as soon as the shared store no longer holds it, so the buttons and the status line agree within a second
      outsideRender($, () => syncWithStore($))
      $.ui.invalidate('ui.render')
    }, COUNTDOWN_TICK_MS)
}

// Restores a Pro or Enterprise sign-in kept from an earlier session: checks the stored entitlement offline and, if it is
// still good, signs the person in again without asking. Called before a blocked prompt is decided, so the gate sees it.
// A trial has no entitlement, so a trial sign-in is not restored and the person signs in again.
// Checks this session's logged-in state against the shared store. A log out in another session clears the store,
// so this session drops its logged-in state too, and the indicator above the prompt follows.
// Render-safe check: true when this session thinks it is logged in but the shared store no longer holds the sign-in.
// Renders must not write state, so the reset itself is scheduled outside the render.
export async function loginIsStale($: EngineInterface): Promise<boolean> {
  // pure: called from renders, so it only reads. The watcher timers (watchLoginState) do the writes that end a stale login.
  if (!signedInThisSession) return false
  if (loginLifetimeOver()) return true
  if (signedInAsTrial) return false
  return !(await keptEntitlementPresent($))
}

export async function inRender<T>(draw: () => Promise<T>): Promise<T> {
  renderDepth++
  try { return await draw() }
  finally { renderDepth-- }
}

// Renders the Login pane: the header with the close button at its right, then the sign-in form.
export async function renderLoginPane($: EngineInterface, e: any) {
  // renders only read state; the restore and identity lookup run from the Login button (see prepareLoginPane)
  const { Box, Button, Text } = $.ui.resolve(e)
  const { header } = await buildHeader($, e, 'Log In to Sencha')
  // the stored identity's name and git name, shown as plain text to check whether the fields hold data
  const identity = await readIdentityRecord($)
  // the countdown shows only while signed in (a log out made in another session counts as signed out)
  const signedIn = (await loginIsStale($)) ? '' : await read($, loginAtom)
  return (
    <Box flexDirection="column" gap="sm">
      <Box flexDirection="row">
        {header}
        <Box flexGrow={1} />
        <Button key="close-login" label="close" onPress={() => { $.ui.close({ id: LOGIN_PANE }).catch(err => doError($, err)) }} />
      </Box>
      <Box flexDirection="column">
        <Text>{`name: ${identity?.name ?? ''}`}</Text>
        <Text>{`git name: ${identity?.gitname ?? ''}`}</Text>
        <Text>{`logged in as: ${signedIn !== '' ? signedIn : 'not logged in'}`}</Text>
        {signedIn !== '' ? <Text color="#facc15">{`Log out in ${formatCountdown(logoutCountdownMs())}`}</Text> : null}
      </Box>
      {loginForm($, e, signedIn !== '')}
      {signedIn !== '' ? accountDetails($, e) : null}
    </Box>
  )
}

// the signed-in account's data, shown in the pane: nothing while signed out (or after a log out, expiry or a log out elsewhere)
function accountDetails($: EngineInterface, e: any) {
  const { Box, Text } = $.ui.resolve(e)
  if (!signedInThisSession || !loginAccount) return null
  return (
    <Box key="login-account" flexDirection="column">
      <Text>Account data:</Text>
      {accountLines(loginAccount).map((line, i) => <Text key={`account-${i}`} size="caption">{line}</Text>)}
    </Box>
  )
}

// Checks a kept trial again with its email (the Worker answers whether it still runs). Returns false when no trial is kept.
async function restoreTrial($: EngineInterface): Promise<boolean> {
  const email = await keptTrialEmail($)
  if (email === '') return false
  const result = await senchaTrialLogin($, email)
  if (!result.success) {
    // a refusal (expired or no trial) ends the kept trial; a network failure keeps it for the next start
    if (result.answered) {
      await clearEntitlement($)
      loginStatus = result.error ?? 'Trial sign-in failed.'
      loginStatusIsError = true
      $.ui.invalidate('ui.render')
    }
    return true
  }
  const data = (result.data ?? {}) as SenchaAccount
  signedInThisSession = true
  signedInAsTrial = true
  // the trial's signed token is kept in memory again, so feedback and log-out send it after a restart
  trialLogoutToken = result.entitlement ?? ''
  loginExpiresAt = Date.now() + LOGIN_LIFETIME_MS
  lastSignedInEmail = email
  loginEmail = email
  loginAccount = data
  loginToken = ''
  loginStatus = ''
  await update($, loginAtom, () => email)
  await update($, licenseTypeAtom, () => licenseTypeOf(data))
  $.ui.invalidate('ui.render')
  return true
}

export async function restoreSignedIn($: EngineInterface): Promise<void> {
  if (signedInThisSession) { await syncWithStore($); return }
  const claims = await restoreEntitlement($)
  if (!claims && restoreReason() === 'none' && await restoreTrial($)) return
  if (!claims) {
    // a kept sign-in that ran out: say so in the form, so the person knows why they are asked to sign in again
    if (restoreReason() === 'expired') {
      loginStatus = 'Your log-in has expired. Log in again to continue.'
      $.ui.invalidate('ui.render')
    }
    // no sign-in to restore (a trial never is, or the kept one ran out): drop the persisted name too, so the header,
    // the Feedback pane and the Log In pane agree. An unreachable Worker keeps it, so a Pro sign-in is not lost offline.
    if (restoreReason() !== 'unreachable' && (await read($, loginAtom)) !== '') {
      await update($, loginAtom, () => '')
      await update($, licenseTypeAtom, () => '')
      $.ui.invalidate('ui.render')
    }
    return
  }
  // the lifetime counts from the login itself (the token's issue time), so a restart does not extend it
  const expiresAt = claims.iat * 1000 + LOGIN_LIFETIME_MS
  if (Date.now() >= expiresAt) {
    await expireLogin($)
    return
  }
  loginExpiresAt = expiresAt
  signedInThisSession = true
  signedInAsTrial = false
  lastSignedInEmail = claims.sub
  loginEmail = claims.sub
  // the account details come with the signed entitlement, so the signed-in view needs no second call
  loginAccount = (claims.details as SenchaAccount | undefined) ?? null
  loginToken = ''
  loginStatus = ''
  await update($, loginAtom, () => claims.sub)
  await update($, licenseTypeAtom, () => licenseTypeOf(loginAccount))
  $.ui.invalidate('ui.render')
}

// fills the email field with the session's identity email (from the welcome lookup), unless the person has already typed one
export function suggestLoginEmail(email: string): void {
  if (email && loginEmail === '') loginEmail = email
}

export function holdPrompt(text: string): void {
  heldPrompt = text
}

export function isSignedInNow(): boolean {
  return signedInThisSession
}

// opens the Login pane. When no surface is attached yet, it checks again every half second for up to 30 seconds, then opens the pane once one is there
export function openLoginPane($: EngineInterface): void {
  whenSurface($, () => $.ui.open({ id: LOGIN_PANE, title: 'Log In to Sencha', focus: true, closeOnEscape: true, backgroundColor: 'transparent' }))
}

// Runs from the Login button (a handler, so state writes are allowed), before the pane opens: restores a kept sign-in,
// then asks for the identity when there is no email to suggest. Never called from a render.
export async function prepareLoginPane($: EngineInterface, askIdentity: () => Promise<void>): Promise<void> {
  await restoreSignedIn($)
  if (claimPaneIdentityAsk()) await askIdentity()
}

// the session-start identity once it has succeeded, or null before then

// the Login pane's identity lookup: fills the email field from the identity when the person has not typed one
export async function lookupIdentity($: EngineInterface, surfaceName: string): Promise<void> {
  suggestLoginEmail(await ensureIdentity($, surfaceName))
}
