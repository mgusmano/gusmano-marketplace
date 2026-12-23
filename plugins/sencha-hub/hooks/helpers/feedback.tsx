import type { EngineInterface } from 'claude-code'
import { doError } from '../../common'
import { postLogRow } from './logApi'
import type { SessionIdentity } from './sessionLog'

// the feedback form's text, whether a send is in flight, and the message shown under the Send button
let feedbackText = ''
let feedbackSending = false
let feedbackStatus = ''

// Posts one feedback row for the given user and records the result for the form to show.
export async function sendFeedback($: EngineInterface, text: string, who: SessionIdentity): Promise<void> {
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
    $.ui.log(`result: ${JSON.stringify(row)}`)
    const res = await postLogRow($, row)
    feedbackStatus = res.status === 201 ? 'successfully sent' : res.text
  } catch (err) {
    feedbackStatus = `Send failed: ${err instanceof Error ? err.message : String(err)}`
    doError($, err)
  } finally {
    feedbackSending = false
    $.ui.invalidate('ui.render')
  }
}

// the feedback form: used by the card and the side pane, so both show the same text and status.
// `who` is null until the session-start log has succeeded; the email shows and Send enables only then.
export function feedbackForm($: EngineInterface, e: any, who: SessionIdentity | null) {
  let { Box, Text, Input, Button, Progress } = $.ui.resolve(e);
  return (
    <Box flexDirection="column" width={'100%'} >
      <Text>Give us your feedback</Text>
      <Text>{who ? `User email: ${who.email}` : 'User email:'}</Text>
      <Box width={70} borderStyle="round">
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
