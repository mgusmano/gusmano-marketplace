import type { EngineInterface } from 'claude-code'
import { doError } from '../../common'
import { buildHeader } from './header'
import { postLogRow } from './logApi'
import type { SessionIdentity } from './sessionLog'

// the feedback side pane's id, opened from the Feedback button
export const FEEDBACK_PANE = 'sencha-feedback'

// the feedback form's text, whether a send is in flight, and the message shown under the Send button
let feedbackText = ''
let feedbackSending = false
let feedbackStatus = ''

// Posts one feedback row for the given user and records the result for the form to show.
async function sendFeedback($: EngineInterface, text: string, who: SessionIdentity): Promise<void> {
  feedbackSending = true
  feedbackStatus = ''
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
    const res = await postLogRow($, row)
    feedbackStatus = res.status === 201 ? 'Your feedback has been sent.' : res.text
  } catch (err) {
    feedbackStatus = `Send failed: ${err instanceof Error ? err.message : String(err)}`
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
    <Box flexDirection="column" width={'100%'} >
      <Text>Give us your feedback</Text>
      <Text>{`name: ${stored?.name ?? ''}`}</Text>
      <Text>{`git name: ${stored?.gitname ?? ''}`}</Text>
      <Text>{`logged in as: ${loggedInAs !== '' ? loggedInAs : 'not logged in'}`}</Text>
      <Box width={70}>
        <Input
          key="feedback-text"
          label="Feedback:"
          placeholder="feedback to send"
          rows={4}
          columns={15}
          value={feedbackText}
          onInput={(value: string) => {
            feedbackText = value
          }}
          onSubmit={(value: string) => {
            feedbackText = `${value}\n`
            $.ui.invalidate('ui.render')
          }}
        />
      </Box>
      <Button
        key="post-agent-host"
        label="Send"
        disabled={!who}
        onPress={async () => {
          // the user details come from the session-start log, so nothing is sent before it succeeds
          if (!who) return
          sendFeedback($, feedbackText, who).catch(err => doError($, err))
        }}
      />
      <Box key="feedback-status" minHeight={1}>
        {feedbackSending
          ? <Progress key="post-agent-host-progress" label="Waiting for agent host..." />
          : feedbackStatus
            ? <Text>{feedbackStatus}</Text>
            : null}
      </Box>
    </Box>
  )
}

// opens the feedback pane (the Feedback button calls this)
export async function openFeedbackPane($: EngineInterface) {
  await $.ui.open({ id: FEEDBACK_PANE, title: 'Feedback', focus: true, closeOnEscape: true })
}

// Renders the Feedback pane: the header, then the feedback form (Send stays disabled until the session is logged).
export async function renderFeedbackPane($: EngineInterface, e: any, who: SessionIdentity | null, loggedInAs: string, stored: { name: string; gitname: string } | null) {
  const { Box, Button } = $.ui.resolve(e)
  const { header } = await buildHeader($, e)
  return (
    <Box flexDirection="column" paddingX={1} gap="md">
      {/* the header row holds the close button at its right, as in the Usage and Log panes */}
      <Box flexDirection="row">
        {header}
        <Box flexGrow={1} />
        <Button key="close-feedback" label="close" role="dismiss" onPress={() => { $.ui.close({ id: FEEDBACK_PANE }).catch(err => doError($, err)) }} />
      </Box>
      {feedbackForm($, e, who, loggedInAs, stored)}
    </Box>
  )
}
