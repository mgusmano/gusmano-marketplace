import type { EngineInterface } from 'claude-code'
import { ABOUT_MARKDOWN } from './help'

// Renders the About pane: the help markdown in a column box.
export function renderAboutPane($: EngineInterface, e: any) {
  const { Box, Markdown } = $.ui.resolve(e)
  return (
    <Box flexDirection="column">
      <Markdown text={ABOUT_MARKDOWN} />
    </Box>
  )
}
