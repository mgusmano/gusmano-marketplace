import type { EngineInterface } from 'claude-code'
import { doError } from '../../common'
import { buildHeader } from './header'
import { clearLog } from './debug'

// the Sencha log side pane's id, opened from the Sencha log button
export const SENCHA_LOG_PANE = 'sencha-log-tail'

// how many of the newest lines of sencha.log the pane shows
const TAIL_LINES = 300
// the most characters the pane draws; the Log pane's note says the engine refuses a draw over 100000 characters
const TAIL_CHARS = 90000
// how often the pane checks sencha.log for new lines, in milliseconds
const POLL_MS = 500

// the lines shown in the pane, and the status text shown when there are none
let tailText = ''
let tailStatus = 'Waiting for the log…'
// false while paused: the timer keeps running but does not read the file
let following = true
// the timer functions, typed here because the plugin's TypeScript setup does not declare them
const timers = globalThis as unknown as {
  setInterval(handler: () => void, ms: number): unknown
  clearInterval(id: unknown): void
}
// the poll timer, running while the pane is open
let timer: unknown = null

// reads the newest lines of sencha.log in the session's folder; returns true when the shown text changed
async function readTail($: EngineInterface): Promise<boolean> {
  const path = `${await $.session.cwd()}/sencha.log`
  if (!(await $.fs.exists(path))) {
    const changed = tailText !== ''
    tailText = ''
    tailStatus = 'No log yet.'
    return changed
  }
  const lines = String(await $.fs.read(path)).split('\n')
  // control characters (such as the ANSI colour codes the log can hold) would garble the pane, so they become spaces
  // the text is also cut to the character budget so one draw stays under the engine's limit
  let text = lines.slice(-TAIL_LINES).join('\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g, ' ')
  if (text.length > TAIL_CHARS) {
    const cut = text.length - TAIL_CHARS
    const newline = text.indexOf('\n', cut)
    text = newline === -1 ? '' : text.slice(newline + 1)
  }
  const changed = text !== tailText
  tailText = text
  tailStatus = ''
  return changed
}

// one poll: reads the file and redraws only when something new came in
async function tick($: EngineInterface) {
  if (!following) return
  try {
    if (await readTail($)) $.ui.invalidate('ui.render')
  }
  catch (err: any) {
    tailText = ''
    tailStatus = `Log could not be read: ${err?.message ?? String(err)}`
    $.ui.invalidate('ui.render')
  }
}

// starts following sencha.log; called when the pane opens. Does nothing if it is already running.
export function startTail($: EngineInterface) {
  if (timer) return
  timer = timers.setInterval(() => { tick($).catch(err => doError($, err)) }, POLL_MS)
  tick($).catch(err => doError($, err))
}

// stops following sencha.log; called when the pane closes
export function stopTail() {
  if (timer) timers.clearInterval(timer)
  timer = null
}

// opens the Sencha log pane and starts following the log
export async function openSenchaLogPane($: EngineInterface) {
  await $.ui.open({ id: SENCHA_LOG_PANE, title: 'Debug', focus: true, closeOnEscape: true })
  startTail($)
}

// Renders the Sencha log pane: the Pause/Follow, Clear and close buttons, then the newest lines of the log.
export async function renderSenchaLogPane($: EngineInterface, e: any) {
  const { Box, Text, Button } = $.ui.resolve(e)
  const { header } = await buildHeader($, e)
  return (
    <Box flexDirection="column" paddingX={1}>
      <Box flexDirection="row">
        {header}
      </Box>
      <Box flexDirection="row" gap={e.surface === 'vscode' ? 0.5 : 0}>
        <Button key="tail-follow" label={following ? 'Pause' : 'Follow'} onPress={() => { following = !following; $.ui.invalidate('ui.render') }} />
        <Button key="tail-clear" label="Clear" onPress={() => {
          clearLog($)
            .then(() => readTail($))
            .then(() => $.ui.invalidate('ui.render'))
            .catch(err => doError($, err))
        }} />
        <Box flexGrow={1} />
        <Button key="tail-close" label="close" onPress={() => { stopTail(); $.ui.close({ id: SENCHA_LOG_PANE }).catch(() => undefined) }} />
      </Box>
      {tailText === ''
        ? <Box marginTop={1}><Text dimColor>{tailStatus}</Text></Box>
        : <Box marginTop={1} flexDirection="column"><Text mono wrap="wrap">{tailText}</Text></Box>}
    </Box>
  )
}
