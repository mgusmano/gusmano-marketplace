import type { EngineInterface } from 'claude-code'
import { doError } from '../../common'
import { LOG_URL } from './logApi'

// Watches the hub Worker for a new message. The Worker route GET {LOG_URL}/latest returns { ok, message }, where
// message is the newest value of its `message` table (null when empty). When the message changes, the prompt area is
// redrawn and the line shown beside the sign-in status is updated. The route lives in the ai-hub Worker, not in this repo.
export const UPDATE_POLL_MS = 10000

let latestMessage = ''
let pollStarted = false

// the line shown beside the sign-in status on the prompt row ('' until a message is received)
export function updateStatusText(): string {
  return latestMessage
}

// asks the Worker for its newest message once; a failed check leaves the shown line as it was
async function checkUpdates($: EngineInterface): Promise<void> {
  const res = await $.http.fetch(`${LOG_URL}/latest`, { method: 'GET' })
  if (res.status !== 200) return
  const body = JSON.parse(String(res.text ?? '')) as { message?: string | null }
  const next = body.message == null ? '' : String(body.message)
  if (next === latestMessage) return
  latestMessage = next
  $.ui.invalidate('ui.render')
}

// starts the poll once for the whole plugin
export function startUpdatePoll($: EngineInterface): void {
  if (pollStarted) return
  pollStarted = true
  ;(globalThis as any).setInterval(() => {
    checkUpdates($).catch(err => doError($, err))
  }, UPDATE_POLL_MS)
}
