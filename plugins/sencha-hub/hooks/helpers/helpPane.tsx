import type { EngineInterface } from 'claude-code'
import { HELP_MARKDOWN } from './help'

// Renders the About pane: the help markdown in a column box.
export function renderHelpPane($: EngineInterface, e: any) {
  const { Box, Markdown } = $.ui.resolve(e)
  return (
    <Box flexDirection="column">
      <Markdown text={HELP_MARKDOWN} />
    </Box>
  )
}
