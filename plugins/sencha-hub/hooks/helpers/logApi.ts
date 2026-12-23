import type { EngineInterface } from 'claude-code'

// the hub Worker's log endpoint: every call to the log table goes through the helpers below
export const LOG_URL = 'https://ai-hub.gusmano.workers.dev/api/log'

// one row of the hub's log table
export type LogRow = { id: number; timestamp?: string | null; email?: string | null; name?: string | null; gitname?: string | null; feedback?: string | null }

// the fields sent when a row is added
export type LogRowInput = { name?: string; gitname?: string; email?: string; timestamp: string; feedback: string }

// Adds one row to the log table. Returns the HTTP status and body text so the caller can report the result.
export async function postLogRow($: EngineInterface, row: LogRowInput): Promise<{ status: number; text: string }> {
  const res = await $.http.fetch(LOG_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(row),
  })
  return { status: res.status, text: String(res.text ?? '') }
}

// Reads the newest rows of the log table. Throws when the Worker does not answer with ok.
export async function fetchLogRows($: EngineInterface): Promise<LogRow[]> {
  const res = await $.http.fetch(LOG_URL)
  const body = JSON.parse(String(res.text ?? '')) as { ok: boolean; error?: string; rows?: LogRow[] }
  if (res.status !== 200 || !body.ok) throw new Error(body.error ?? `HTTP ${res.status}`)
  return body.rows ?? []
}

// Deletes every row of the log table. The delete key is read from .log-key in the plugin folder (gitignored).
// Returns how many rows were deleted. Throws when the key is missing or the Worker does not answer with ok.
export async function deleteAllLogRows($: EngineInterface): Promise<number> {
  // the plugin host does not pass shell environment variables, so the key comes from the file
  const keyPath = `${$.plugin.root}/.log-key`
  const key = (await $.fs.exists(keyPath)) ? String(await $.fs.read(keyPath)).trim() : ''
  if (!key) throw new Error('Log delete is not set up: put the key in plugins/sencha-hub/.log-key.')
  const res = await $.http.fetch(LOG_URL, { method: 'DELETE', headers: { 'X-Log-Key': key } })
  const body = JSON.parse(String(res.text ?? '')) as { ok: boolean; error?: string; deleted?: number | null }
  if (res.status !== 200 || !body.ok) throw new Error(body.error ?? `HTTP ${res.status}`)
  return body.deleted ?? 0
}
