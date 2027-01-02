import type { EngineInterface } from 'claude-code'
import { doError } from '../../common'
import { refresh } from './footer'
import { buildHeader } from './header'

// the Usage pane's id, opened from the Usage button
export const USAGE_PANE = 'sencha-usage'

// the last usage read: the raw JSON (drawn with colored Text in VS Code) and the Markdown fence (everywhere else)
let usageJson = ''
let usageText = ''

// reads the usage, keeps the footer in step, and redraws the pane
export async function loadUsage($: EngineInterface) {
  const usage = await $.session.usage({ breakdown: 'summary' })
  usageJson = JSON.stringify(usage, null, 2)
  usageText = '```json\n' + usageJson + '\n```'
  await refresh($)
  $.ui.invalidate('ui.render')
}

// reads the usage and opens the pane (the Usage button)
export async function openUsagePane($: EngineInterface) {
  await loadUsage($)
  $.ui.open({ id: USAGE_PANE, title: 'Usage Statistics', focus: true, closeOnEscape: true }).catch(err => doError($, err))
}

// The pane refuses a tree over 20,000 nodes, so each JSON line is one Text node (no per-token children).
// Keys are cyan, other lines keep the default color. Every line is drawn.
function jsonLine(line: string, Text: any, i: number) {
  return <Text key={String(i)} color={/^\s*"[^"]*"\s*:/.test(line) ? 'cyan' : undefined}>{line}</Text>
}

// Renders the Usage pane: a refresh button, then the usage as colored JSON in VS Code or Markdown elsewhere.
// The refresh button reads the usage again.
export async function renderUsagePane($: EngineInterface, e: any) {
  const { Box, Markdown, Button, Text } = $.ui.resolve(e)
  const { header } = await buildHeader($, e, 'Usage Statistics')
  return (
    <Box flexDirection="column">
      <Box flexDirection="row">
        {header}
        <Box flexGrow={1} />
        <Button key="close-usage" label="close" onPress={() => { $.ui.close({ id: USAGE_PANE }).catch(err => doError($, err)) }} />
      </Box>
      <Box flexDirection="row" gap={e.surface === 'vscode' ? 0.5 : 0}>
        <Button key="refresh-usage" label="refresh" onPress={() => { loadUsage($).catch(err => doError($, err)) }} />
      </Box>
      {e.surface === 'vscode' && usageJson
        ? <Box flexDirection="column">{usageJson.split('\n').map((line, i) => jsonLine(line, Text, i))}</Box>
        : <Markdown text={usageText || 'No usage data yet. Press refresh.'} />}
    </Box>
  )
}
