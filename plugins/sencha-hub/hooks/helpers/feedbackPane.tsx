import type { EngineInterface } from 'claude-code'
import { doError } from '../../common'
import { buildHeader } from './header'
import { feedbackForm } from './feedback'
import type { SessionIdentity } from './sessionLog'

// the feedback side pane's id, opened from the Feedback button
export const FEEDBACK_PANE = 'sencha-feedback'

// Renders the Feedback pane: the header, then the feedback form (Send stays disabled until the session is logged).
export async function renderFeedbackPane($: EngineInterface, e: any, who: SessionIdentity | null) {
  const { Box, Button } = $.ui.resolve(e)
  const { header } = await buildHeader($, e)
  return (
    <Box flexDirection="column" paddingX={1} gap="md">
      {/* the header and the close row sit together with no gap, as in the Usage and Log panes */}
      <Box flexDirection="column">
        <Box flexDirection="row">
          {header}
        </Box>
        <Box flexDirection="row">
          <Box flexGrow={1} />
          <Button key="close-feedback" label="close" role="dismiss" onPress={() => { $.ui.close({ id: FEEDBACK_PANE }).catch(err => doError($, err)) }} />
        </Box>
      </Box>
      {feedbackForm($, e, who)}
    </Box>
  )
}
