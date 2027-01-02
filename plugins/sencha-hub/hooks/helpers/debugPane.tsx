import type { EngineInterface } from 'claude-code'
import { doError } from '../../common'
import { buildHeader } from './header'
import { clearLog } from './debug'
import { applyMaskedInput, maskedDisplay } from './maskedKey'

// the debug pane's id, opened from the Debug button
export const DEBUG_PANE = 'sencha-debug-tail'

// how many of the newest lines of sencha.log the pane shows
const TAIL_LINES = 300
// the most characters the pane draws; the Log pane's note says the engine refuses a draw over 100000 characters
const TAIL_CHARS = 90000

// the lines shown in the pane, and the status text shown when there are none. Nothing is shown until Get is pressed.
let tailText = ''
let tailStatus = 'Press Get to load the log.'
// true when tailStatus is an error, so it shows in the same red as the Activity Log's errors
let tailFailed = false
// the admin key typed in the pane: kept in memory only, never written to disk
let debugKey = ''

// reads the newest lines of sencha.log in the session's folder
async function readTail($: EngineInterface): Promise<void> {
  const path = `${await $.session.cwd()}/sencha.log`
  if (!(await $.fs.exists(path))) {
    tailText = ''
    tailStatus = 'No log yet.'
    return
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
  tailText = text
  tailStatus = text === '' ? 'No log rows yet.' : ''
  tailFailed = false
}

// the message shown when Get or Clear is pressed with no admin key typed
const KEY_NEEDED = 'Admin key is needed. Type it above, then press Get or Clear again.'

// true when an admin key is typed; otherwise shows the message and returns false
function hasKey($: EngineInterface): boolean {
  if (debugKey.trim() !== '') return true
  tailText = ''
  tailStatus = KEY_NEEDED
  tailFailed = true
  $.ui.invalidate('ui.render')
  return false
}

// Loads the log once, when Get is pressed (the pane does not follow the file)
async function getLog($: EngineInterface): Promise<void> {
  if (!hasKey($)) return
  tailStatus = 'Loading…'
  tailFailed = false
  $.ui.invalidate('ui.render')
  try {
    await readTail($)
  }
  catch (err: any) {
    tailText = ''
    tailStatus = `Log could not load: ${err?.message ?? String(err)}`
    tailFailed = true
  }
  $.ui.invalidate('ui.render')
}

// opens the debug pane. Its log loads when Get is pressed.
export async function openDebugPane($: EngineInterface) {
  await $.ui.open({ id: DEBUG_PANE, title: 'Debug Console', focus: true, closeOnEscape: true })
}

// Renders the debug pane the same way as the Activity Log: the header with close, the admin key field, the Get button,
// and then the log lines (or the status text) only after Get has been pressed.
export async function renderDebugPane($: EngineInterface, e: any) {
  const { Box, Text, Button, Input } = $.ui.resolve(e)
  const { header } = await buildHeader($, e, 'Debug Console')
  return (
    <Box flexDirection="column">
      <Box flexDirection="row">
        {header}
        <Box flexGrow={1} />
        <Button key="tail-close" label="close" onPress={() => { $.ui.close({ id: DEBUG_PANE }).catch(() => undefined) }} />
      </Box>
      <Box flexDirection="column" width={'100%'} marginTop={1}>
        <Input
          key="debug-key"
          label={'Admin key:\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0'}
          placeholder={'Enter Admin key\n' + '*Required*'}
          rows={2}
          value={maskedDisplay(debugKey)}
          onInput={(value: string) => { debugKey = applyMaskedInput(debugKey, value); $.ui.invalidate('ui.render') }}
          onSubmit={(value: string) => { debugKey = applyMaskedInput(debugKey, value); getLog($).catch(err => doError($, err)) }}
        />
      </Box>
      <Box flexDirection="row" gap={e.surface === 'vscode' ? 0.5 : 0}>
        <Button key="tail-get" label="Get" onPress={() => { getLog($).catch(err => doError($, err)) }} />
        <Button key="tail-clear" label="Clear" onPress={() => {
          if (!hasKey($)) return
          clearLog($)
            .then(() => readTail($))
            .then(() => $.ui.invalidate('ui.render'))
            .catch(err => doError($, err))
        }} />
      </Box>
      {tailText === ''
        ? <Box marginTop={1}><Text dimColor={!tailFailed} color={tailFailed ? '#f87171' : undefined}>{tailStatus}</Text></Box>
        : <Box marginTop={1} flexDirection="column"><Text mono wrap="wrap">{tailText}</Text></Box>}
    </Box>
  )
}
