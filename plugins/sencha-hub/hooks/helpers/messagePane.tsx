import type { EngineInterface } from 'claude-code'
import { doError } from '../../common'
import { buildHeader } from './header'
import { LOG_URL } from './logApi'
import { applyMaskedInput, maskedDisplay } from './maskedKey'

// the Message pane's id, opened from the pane list above the prompt and closed from its close button
export const MESSAGE_PANE = 'sencha-message'

// the Worker's message routes: GET {LOG_URL}/latest reads the newest message, PUT MESSAGE_URL adds a new one
const MESSAGE_URL = 'https://ai-hub.gusmano.workers.dev/api/message'

// the message shown now, the text typed in the box, and the pane's status line
let currentMessage = ''
let draft = ''
let messageStatus = 'Loading the current message…'
// the admin key typed in the pane: kept in memory only, sent with Save, never written to disk
let messageKey = ''
// whether this session has loaded the message yet: a reload can leave the pane open with fresh state, and nothing else loads it
let messageLoaded = false

// Reads the newest message from the Worker into the pane.
async function loadMessage($: EngineInterface): Promise<void> {
  try {
    const res = await $.http.fetch(`${LOG_URL}/latest`, { method: 'GET' })
    if (res.status !== 200) throw new Error(`HTTP ${res.status}`)
    const body = JSON.parse(String(res.text ?? '')) as { message?: string | null }
    currentMessage = body.message == null ? '' : String(body.message)
    messageStatus = currentMessage === '' ? 'No message yet.' : ''
  } catch (err: any) {
    messageStatus = `Message could not load: ${err?.message ?? String(err)}`
  }
  $.ui.invalidate('ui.render')
}

// Saves the draft as the new message. The Worker adds it as the newest row of the messages table.
async function saveMessage($: EngineInterface): Promise<void> {
  const text = draft.trim()
  if (text === '') {
    messageStatus = 'Type a message first.'
    $.ui.invalidate('ui.render')
    return
  }
  messageStatus = 'Saving…'
  $.ui.invalidate('ui.render')
  try {
    const res = await $.http.fetch(MESSAGE_URL, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Log-Key': messageKey },
      body: JSON.stringify({ message: text }),
    })
    const raw = String(res.text ?? '')
    let body: { ok?: boolean; error?: string } = {}
    try { body = JSON.parse(raw) } catch {
      // not JSON: the Worker is missing this route or sent an error page; show the status and the start of the reply
      throw new Error(`HTTP ${res.status}: ${raw.slice(0, 80) || 'no reply body'}`)
    }
    if ((res.status !== 200 && res.status !== 201) || !body.ok) throw new Error(body.error ?? `HTTP ${res.status}`)
    currentMessage = text
    draft = ''
    messageStatus = 'Saved.'
  } catch (err: any) {
    messageStatus = `Message could not save: ${err?.message ?? String(err)}`
  }
  $.ui.invalidate('ui.render')
}

// Opens the Message pane and loads the current message.
export async function openMessagePane($: EngineInterface): Promise<void> {
  await $.ui.open({ id: MESSAGE_PANE, title: 'Hub Message Board', focus: true, closeOnEscape: true }).catch(err => doError($, err))
  messageLoaded = true
  await loadMessage($).catch(err => doError($, err))
}

// Renders the Message pane: the header with close at its right, the current message, the box for a new one, and Save.
export async function renderMessagePane($: EngineInterface, e: any) {
  const { Box, Text, Button, Input } = $.ui.resolve(e)
  // a pane still open after a reload has no message yet: load it once, after this render has finished
  if (!messageLoaded) {
    messageLoaded = true
    ;(globalThis as any).setTimeout(() => { loadMessage($).catch(err => doError($, err)) }, 0)
  }
  const { header } = await buildHeader($, e, 'Hub Message Board')
  return (
    <Box flexDirection="column">
      <Box flexDirection="row">
        {header}
        <Box flexGrow={1} />
        <Button key="close-message" label="close" onPress={() => { $.ui.close({ id: MESSAGE_PANE }).catch(() => undefined) }} />
      </Box>
      <Box flexDirection="column" marginTop={1}>
        <Text>Current message:</Text>
        <Text color="cyan">{currentMessage === '' ? '(none)' : currentMessage}</Text>
      </Box>
      <Box flexDirection="column" width={'100%'} marginTop={1}>
        <Input
          key="message-draft"
          label={'New message:'}
          placeholder={'Enter New message\n' + '*Required*'}
          rows={2}
          value={draft}
          onInput={(value: string) => { draft = value }}
          onSubmit={(value: string) => { draft = value; saveMessage($).catch(err => doError($, err)) }}
        />
      </Box>
      <Box flexDirection="column" width={'100%'} marginTop={1}>
        <Input
          key="message-key"
          label={'Admin key:\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0'}
          placeholder={'Enter Admin key\n' + '*Required*'}
          rows={2}
          value={maskedDisplay(messageKey)}
          onInput={(value: string) => { messageKey = applyMaskedInput(messageKey, value); $.ui.invalidate('ui.render') }}
          onSubmit={(value: string) => { messageKey = applyMaskedInput(messageKey, value); saveMessage($).catch(err => doError($, err)) }}
        />
      </Box>
      <Box flexDirection="row" marginTop={1}>
        <Button key="message-save" label="Save" onPress={() => { saveMessage($).catch(err => doError($, err)) }} />
      </Box>
      <Box marginTop={1}>
        <Text dimColor>{messageStatus}</Text>
      </Box>
    </Box>
  )
}
