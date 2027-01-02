import type { EngineInterface } from 'claude-code'
import { doError } from '../../common'
import { buildHeader } from './header'

// the about pane's id, opened from the About button
export const ABOUT_PANE = 'sencha-about'

// opens the about pane
export async function openAboutPane($: EngineInterface) {
  await $.ui.open({ id: ABOUT_PANE, title: 'About Sencha Hub', focus: true, closeOnEscape: true })
}

// the help text the About pane shows
export const ABOUT_MARKDOWN = `Sencha Hub is a Claude Code plugin for Ext JS and ReExt work. It adds a row of controls above the prompt and side panes that open beside the chat.

## Header
- **Log In**: opens the Login pane. Sign in with an Enterprise or Pro account (email and password), or start or sign in to a trial. A Pro or Enterprise sign-in lasts 8 hours, and the pane shows the time left.
- **Feedback**: opens the Feedback pane, where you write a note and send it.
- **About**: opens this page.
- **? on / ? off**: turns the hover tips on or off for the buttons.

## Above the prompt
- **Skill list and Run**: pick a skill from the list and press Run. The list is read from the plugin's skills folder. Running a skill needs a sign-in. When signed out, the skill is held and runs after you sign in. When signed in, Run opens the Tree and Steps panes first.
- **Footer and refresh**: shows the session's tokens used, the context window, the percent full and the cost. refresh reads the numbers again.
- **Welcome and email, or not logged in**: shows Welcome and your email in green when signed in, and not logged in in red when signed out.
- **Pane list**: pick Steps, Tree, Usage, Log or Debug to open that pane. Steps and Tree appear only when their plugins are installed.
- **delete v8 folder**: asks you to confirm, then deletes the v8 folder in the current folder.
- **Delete**: asks whether to delete everything in the current folder, then deletes it if you answer Yes.
- **/reload-plugins** and **/clear**: put the command in the prompt.

## Panes
- **Login**: your name, git name and the account you are logged in as. Pick the account type (Enterprise, Pro or Trial). The yellow line counts down the time left in the log-in.
- **Feedback**: your name, git name and the account you are logged in as, then a box for your feedback. Send it and the pane confirms that it was sent.
- **Log**: enter the read key, then press Get to load the newest rows of the hub log.
- **Usage**: the session's usage, shown as JSON or Markdown.
- **Debug**: diagnostic output for the plugin.
- **Steps** and **Tree**: open the step list and the file tree from their own plugins.

## Hover tips
With the tips on, hover over a button to see what it does. The ? beside a button shows the same text in VS Code.
`

// Renders the About pane: the header, with the close button at its right, then the help markdown.
export async function renderAboutPane($: EngineInterface, e: any) {
  const { Box, Button, Markdown, Text } = $.ui.resolve(e)
  const { header } = await buildHeader($, e, 'About Sencha Hub')
  return (
    <Box flexDirection="column">
      <Box flexDirection="row">
        {header}
        <Box flexGrow={1} />
        <Button key="close-about" label="close" onPress={() => { $.ui.close({ id: ABOUT_PANE }).catch(err => doError($, err)) }} />
      </Box>
      <Markdown text={ABOUT_MARKDOWN} />
    </Box>
  )
}
