
// import { renderPlacedItem } from './helpers/loginPlaced'

// on('ui.render', { component: 'Placed' }, async ($, e, next) => {
//   const drawn: any = await renderPlacedItem($, e, userEmail, () => { openLoginDialog($).catch(err => doError($, err)) })
//   return drawn ?? next(e)
// }).catch(($, e, next) => { doError($, e, next); return next(e) })


import { atom, read } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import { buildHeader } from './header'

// the email of the account signed in ('' when signed out): the same atom loginPane.tsx and register.tsx use (same plugin and key)
const loginAtom = atom({ plugin: 'sencha-hub', key: 'login' } as const, '' as string)

// the placed items this file draws: the welcome card and the sign-in card shown when a prompt is blocked
export const WELCOME = 'sencha-welcome'
export const SIGN_IN_NEEDED = 'sencha-sign-in-needed'

// the card shown in the transcript when a prompt is blocked for signing in: a message and a Login button (onSignIn opens the Login dialog)
async function signInNeeded($: EngineInterface, e: any, onSignIn: () => void) {
  const { Box, Text, Button } = $.ui.resolve(e);
  const { header } = await buildHeader($, e)
  // once signed in, the same card says who is signed in and drops the Login button
  const email = await read($, loginAtom)
  return (
    <Box key="sign-in-needed" flexDirection="column" borderStyle="round" paddingX={1} gap="md">
      <Box flexDirection="row">
        {header} <Box marginLeft={1}>{email !== ''
          ? <Text color="green">{`Logged in as ${email}`}</Text>
          : <Text color="yellow">Sign in first. This prompt was not sent. Use the sign-in button.</Text>}</Box>
        <Box flexGrow={1} />
        {email === '' ? (
          <Button key="sign-in-login" label="Sign in" onPress={onSignIn} />
        ) : null}
      </Box>
    </Box>
  )
}

async function welcome($: EngineInterface, e: any, userEmail: string) {
  const { Box } = $.ui.resolve(e);
  const { header } = await buildHeader($, e)
  return (
    <Box flexDirection="column" borderStyle="round" paddingX={1} gap="md">
      <Box flexDirection="row">
        {header} <Box marginLeft={1}> Welcome {userEmail}</Box>
      </Box>
    </Box>
  )
}

// draws one of this plugin's placed items. Returns undefined when the id is not one of them, so the caller passes it on.
// onSignIn is run by the sign-in card's Login button.
export async function renderPlacedItem($: EngineInterface, e: any, userEmail: string, onSignIn: () => void): Promise<unknown> {
  const id: string = e.props.id
  if (id.startsWith(`${WELCOME}-`)) {
    return welcome($, e, userEmail)
  }
  if (id.startsWith(`${SIGN_IN_NEEDED}-`)) {
    return signInNeeded($, e, onSignIn)
  }
  return undefined
}
