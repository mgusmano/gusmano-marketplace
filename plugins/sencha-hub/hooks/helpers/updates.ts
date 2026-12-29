import type { EngineInterface } from 'claude-code'
import { doError } from '../../common'
import { LOG_URL } from './logApi'

// Watches the hub Worker for new log rows. The Worker is asked for a small change marker (its newest row id);
// when that marker moves, the prompt area is redrawn and the line shown beside the sign-in status is updated.
// The Worker route GET {LOG_URL}/latest returns { "latest": <number> }. It is not in this repo (it lives in the ai-hub Worker).
export const UPDATE_POLL_MS = 10000

let latestId = ''
let pollStarted = false

// the line shown beside the sign-in status on the prompt row ('' until the first check succeeds)
export function updateStatusText(): string {
  return latestId === '' ? '' : `Latest entry: ${latestId}`
}

// asks the Worker for its newest row id once; a failed check leaves the shown line as it was
async function checkUpdates($: EngineInterface): Promise<void> {
  const res = await $.http.fetch(`${LOG_URL}/latest`, { method: 'GET' })
  if (res.status !== 200) return
  const body = JSON.parse(String(res.text ?? '')) as { latest?: number | string }
  const next = String(body.latest ?? '')
  if (next === '' || next === latestId) return
  latestId = next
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
