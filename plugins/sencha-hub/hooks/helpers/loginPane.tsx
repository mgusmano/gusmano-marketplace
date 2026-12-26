import { atom, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import { doError } from '../../common'
import { buildHeader } from './header'
import { senchaLogin } from './senchaLogin'
import type { SenchaAccount } from './senchaLogin'

// the Login side pane's id, opened from the Login button
export const LOGIN_PANE = 'sencha-login'

// the card shown to a signed-out user at the start of a new session, and the note shown after a sign-in from it
export const LOGIN_PROMPT = 'sencha-login-prompt'

// whether the LOGIN_PROMPT item has been placed in this session, so it is placed once and not again
let promptPlaced = false

// fills the email field with the session's identity email (from the welcome lookup), unless the person has already typed one
export function suggestLoginEmail(email: string): void {
  if (email && loginEmail === '') loginEmail = email
}

// places the LOGIN_PROMPT item if this session has not placed it yet
export async function placePrompt($: EngineInterface): Promise<void> {
  if (promptPlaced) return
  promptPlaced = true
  await $.ui.place({ id: `${LOGIN_PROMPT}-1` })
}

// the email of the account signed in with this form ('' when signed out), read by the above-prompt row
export const loginAtom = atom({ plugin: 'sencha-hub', key: 'login' } as const, '' as string)

// the form's text and the sign-in state. The password lives only in this module, is never stored, and is cleared
// after each attempt.
let loginEmail = ''
// the email of the last successful sign-in, kept so a log off does not clear it from the field
let lastSignedInEmail = ''
let loginPassword = ''
let loginBusy = false
let loginStatus = ''
// the whole account data the last successful sign-in returned, or null
let loginAccount: SenchaAccount | null = null

// Signs in with the typed email and password (see senchaLogin.ts) and records the result for the form to show.
async function signIn($: EngineInterface): Promise<void> {
  const email = loginEmail.trim()
  const password = loginPassword
  if (!email || !password) {
    loginStatus = 'Enter both an email and a password.'
    $.ui.invalidate('ui.render')
    return
  }
  loginBusy = true
  loginStatus = ''
  loginAccount = null
  $.ui.invalidate('ui.render')
  try {
    const result = await senchaLogin($, email, password)
    if (result.success) {
      loginStatus = `Signed in as ${String(result.data.email ?? email)}`
      loginAccount = result.data
      await update($, loginAtom, () => email)
      lastSignedInEmail = email
      // the same placed item (LOGIN_PROMPT) now draws the signed-in note in place of the form; place it if this session never did
      await placePrompt($)
      $.ui.invalidate('ui.render')
      // the redraw happens after this returns, so the scroll target may not exist yet: try once more if it is denied
      // the target is the placed item itself (its id), since the host only finds elements that are keyed by their placed id
      const scrollToNote = () => $.ui.scroll({ to: { key: `${LOGIN_PROMPT}-1` }, block: 'end' }).catch(err => { doError($, err); return {} as { deny?: string } })
      let scrolled = await scrollToNote() as { deny?: string }
      if (scrolled.deny) {
        // a short pause for the host to draw the note (setTimeout is not typed in this project, so it is called on globalThis)
        await new Promise<void>(resolve => (globalThis as any).setTimeout(resolve, 300))
        scrolled = await scrollToNote() as { deny?: string }
      }
      if (scrolled.deny) $.ui.log(`mjg scroll to the note denied: ${scrolled.deny}`)
    }
    else {
      loginStatus = result.error
    }
  }
  catch (err) {
    loginStatus = `Sign-in failed: ${err instanceof Error ? err.message : String(err)}`
    doError($, err)
  }
  finally {
    // the password is not kept after an attempt
    loginPassword = ''
    loginBusy = false
    $.ui.invalidate('ui.render')
  }
}

// Clears the signed-in account: the pane's account data and the shared atom the above-prompt row reads.
export async function signOut($: EngineInterface): Promise<void> {
  loginAccount = null
  loginStatus = 'Logged off.'
  // the email stays in the field after a log off: it is kept in its own variable, not cleared with the account
  loginEmail = lastSignedInEmail || loginEmail
  try {
    await update($, loginAtom, () => '')
  }
  catch (err) {
    doError($, err)
  }
  $.ui.invalidate('ui.render')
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

// the table's label column is as wide as "Password:"; the field column takes the rest of each row, so both rows match
const LABEL_COLUMN = 12

// the sign-in form: email, password, Sign in, and the result under it
export function loginForm($: EngineInterface, e: any) {
  const { Box, Text, Input, Button, Progress } = $.ui.resolve(e)
  return (
    <Box flexDirection="column" width={'100%'}>
      <Text>Sign in to your Sencha account</Text>
      {/* a two-column table: the labels share one column and the boxes share the next, so both rows line up */}
      <Box flexDirection="column">
        <Box flexDirection="row">
          <Box width={LABEL_COLUMN} flexShrink={0}><Text>Email:</Text></Box>
          <Box flexGrow={1} borderStyle="round">
            <Input
              key="login-email"
              placeholder="you@example.com"
              value={loginEmail}
              onInput={(value: string) => { loginEmail = value }}
              onSubmit={(value: string) => { loginEmail = value; $.ui.invalidate('ui.render') }}
            />
          </Box>
        </Box>
        <Box flexDirection="row">
          <Box width={LABEL_COLUMN} flexShrink={0}><Text>Password:</Text></Box>
          <Box flexGrow={1} borderStyle="round">
            {/* the input has no masked mode: it draws one star per character, and the real password is kept here */}
            <Input
              key="login-password"
              placeholder="password"
              value={'*'.repeat(loginPassword.length)}
              onInput={(value: string) => {
                // the field holds stars for the password so far, so the stars that are still there are kept and the rest is typed
                const kept = leadingStars(value, loginPassword.length)
                loginPassword = loginPassword.slice(0, kept) + value.slice(kept)
                $.ui.invalidate('ui.render')
              }}
              onSubmit={() => {
                signIn($).catch(err => doError($, err))
              }}
            />
          </Box>
        </Box>
      </Box>
      <Button
        key="login-submit"
        label="Sign in"
        disabled={loginBusy}
        onPress={() => {
          //console.log('signin');
          debugger;
          $.ui.log(`submit2`)
          signIn($).catch(err => doError($, err))
        }}
      />
      <Box key="login-status" minHeight={1}>
        {loginBusy
          ? <Progress key="login-progress" label="Signing in..." />
          : loginStatus
            ? <Text>{loginStatus}</Text>
            : null}
      </Box>
    </Box>
  )
}

// the signed-in account's data, for the signed-in note: nothing while signed out
export function accountDetails($: EngineInterface, e: any) {
  const { Box, Text } = $.ui.resolve(e)
  if (!loginAccount) return null
  return (
    <Box key="login-account" flexDirection="column">
      <Text>Account data:</Text>
      {accountLines(loginAccount).map((line, i) => <Text key={`account-${i}`} size="caption">{line}</Text>)}
    </Box>
  )
}

// Renders the Login pane: the header, the close row, then the sign-in form.
export async function renderLoginPane($: EngineInterface, e: any) {
  const { Box, Button } = $.ui.resolve(e)
  const { header } = await buildHeader($, e)
  return (
    <Box flexDirection="column" paddingX={1} gap="md">
      <Box flexDirection="column">
        <Box flexDirection="row">
          {header}
        </Box>
        <Box flexDirection="row">
          <Box flexGrow={1} />
          <Button key="close-login" label="close" role="dismiss" onPress={() => { $.ui.close({ id: LOGIN_PANE }).catch(err => doError($, err)) }} />
        </Box>
      </Box>
      {loginForm($, e)}
    </Box>
  )
}
