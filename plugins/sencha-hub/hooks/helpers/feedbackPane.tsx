import type { EngineInterface } from 'claude-code'
import { doError } from '../../common'
import { buildHeader } from './header'
import { postLogRow } from './logApi'
import { currentEntitlementToken, openLoginPane } from './loginPane'
import type { SessionIdentity } from './sessionLog'

// the feedback side pane's id, opened from the Feedback button
export const FEEDBACK_PANE = 'sencha-feedback'

// the feedback form's text, whether a send is in flight, and the message shown under the Send button
let feedbackText = ''
let feedbackSending = false
let feedbackStatus = ''
// true when the message in feedbackStatus is an error (shown in red)
let feedbackFailed = false

// the message from a Worker error body ({ ok: false, error }), or the text itself when it is not JSON
function errorMessage(text: string): string {
  try {
    const body = JSON.parse(text) as { error?: unknown }
    if (typeof body?.error === 'string' && body.error !== '') return body.error
  } catch { /* not JSON: show the text */ }
  return text
}

// the message shown when Send is pressed (or Enter is) with no feedback typed
const FEEDBACK_NEEDED = 'Feedback is required. Type it above, then press Send.'

// shows the missing-feedback message under the Send button, in red, and redraws the pane
function setMissingFeedback($: EngineInterface): void {
  feedbackStatus = FEEDBACK_NEEDED
  feedbackFailed = true
  $.ui.invalidate('ui.render')
}

// Posts one feedback row for the given user and records the result for the form to show.
async function sendFeedback($: EngineInterface, text: string, who: SessionIdentity): Promise<void> {
  feedbackSending = true
  feedbackStatus = ''
  feedbackFailed = false
  $.ui.invalidate('ui.render')
  try {
    const row = {
      name: who.name,
      gitname: who.gitname,
      email: who.email,
      timestamp: new Date().toISOString(),
      feedback: text
    }
    //$.ui.log(`result: ${JSON.stringify(row)}`)
    // the header marks the row as sent from this pane, so the Worker emails it to the owner
    // the session's sign-in token: a trial's is kept in memory only, so it is not in the saved entitlement
    const res = await postLogRow($, row, await currentEntitlementToken($), { 'X-Feedback-Source': 'pane' })
    if (res.status === 201) {
      feedbackStatus = 'Your feedback has been sent.'
      feedbackText = '' // clear the box only once the row is saved, so a failed send keeps the text
    } else {
      // the Worker answers with JSON ({ ok: false, error }): show only the message, in red
      feedbackStatus = errorMessage(res.text)
      feedbackFailed = true
    }
  } catch (err) {
    feedbackStatus = `Send failed: ${err instanceof Error ? err.message : String(err)}`
    feedbackFailed = true
    doError($, err)
  } finally {
    feedbackSending = false
    $.ui.invalidate('ui.render')
  }
}

// the feedback form, shown in the Feedback pane.
// `who` is null until the session-start log has succeeded; the email shows and Send enables only then.
// `loggedInAs` is the signed-in email ('' when signed out), shown the same way as in the Login pane.
// `stored` is the identity record's name and git name, read the same way the Login pane reads them.
export function feedbackForm($: EngineInterface, e: any, who: SessionIdentity | null, loggedInAs: string, stored: { name: string; gitname: string } | null) {
  let { Box, Text, Input, Button, Progress } = $.ui.resolve(e);
  return (
    <Box flexDirection="column" gap="sm">
      <Box flexDirection="column">
        <Text>{`name: ${stored?.name ?? ''}`}</Text>
        <Text>{`git name: ${stored?.gitname ?? ''}`}</Text>
        <Text>{`logged in as: ${loggedInAs !== '' ? loggedInAs : 'not logged in'}`}</Text>
      </Box>
      <Text>Give us your feedback.</Text>
      <Box flexDirection="column" width={'100%'} marginTop={1}>
        <Input
          key="feedback-text"
          label={'Feedback:'}
          placeholder={'Enter Feedback\n' + '*Required*'}
          rows={2}
          value={feedbackText}
          onInput={(value: string) => {
            feedbackText = value
          }}
          // Enter sends, as Enter does on the login pane; nothing is sent while signed out or while empty
          onSubmit={(value: string) => {
            feedbackText = value
            if (who && value.trim() !== '' && !feedbackSending) {
              sendFeedback($, value, who).catch(err => doError($, err))
            } else {
              if (value.trim() === '') setMissingFeedback($)
              else $.ui.invalidate('ui.render')
            }
          }}
        />
      </Box>
      <Box key="feedback-actions" flexDirection="row" gap="md">
        <Button
          key="post-agent-host"
          label="Send"
          disabled={!who}
          onPress={async () => {
            // the user details come from the session-start log, so nothing is sent before it succeeds
            if (!who) return
            // nothing is sent without feedback typed: the message shows instead, as the other panes do
            if (feedbackText.trim() === '') { setMissingFeedback($); return }
            sendFeedback($, feedbackText, who).catch(err => doError($, err))
          }}
        />
        {loggedInAs === ''
          // signed out: the way to sign in is right here, next to Send
          ? <Button key="feedback-login" label="Log In" onPress={() => { openLoginPane($) }} />
          : null}
      </Box>
      <Box key="feedback-status" width="100%" minHeight={1}>
        {feedbackSending
          ? <Progress key="post-agent-host-progress" label="Waiting for agent host..." />
          : feedbackStatus
            ? <Text color={feedbackFailed ? '#f87171' : '#22c55e'}>{feedbackStatus}</Text>
            : !who
              // Send is disabled until signed in, so say why here
              ? <Text color="#f87171">{loggedInAs === '' ? 'Not logged in. Click Log In next to Send to sign in and send feedback.' : 'Waiting for your session to start. Send will enable when it is ready.'}</Text>
              : null}
      </Box>
    </Box>
  )
}

// opens the feedback pane (the Feedback button calls this)
export async function openFeedbackPane($: EngineInterface) {
  await $.ui.open({ id: FEEDBACK_PANE, title: 'Send Feedback', focus: true, closeOnEscape: true })
}

// Renders the Feedback pane: the header, then the feedback form (Send stays disabled until the session is logged).
export async function renderFeedbackPane($: EngineInterface, e: any, session: SessionIdentity | null, loggedInAs: string, stored: { name: string; gitname: string } | null) {
  const { Box, Button, Text } = $.ui.resolve(e)
  // a signed-in account is enough to send; the session-start log only adds the details it has already read
  const who: SessionIdentity | null = session
    ?? (loggedInAs !== '' ? { name: stored?.name ?? '', gitname: stored?.gitname ?? '', email: loggedInAs } : null)
  const { header } = await buildHeader($, e, 'Send Feedback')
  return (
    <Box flexDirection="column" gap="sm">
      {/* the header row holds the close button at its right, as in the Usage and Log panes */}
      <Box flexDirection="row">
        {header}
        <Box flexGrow={1} />
        <Button key="close-feedback" label="close" onPress={() => { $.ui.close({ id: FEEDBACK_PANE }).catch(err => doError($, err)) }} />
      </Box>
      {feedbackForm($, e, who, loggedInAs, stored)}
    </Box>
  )
}
