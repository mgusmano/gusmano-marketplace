import type { EngineInterface } from 'claude-code'
import { keptEntitlementToken } from './entitlement'

// the hub Worker's log endpoint. Writes need the signed-in person's token; reading the whole table is admin-only on the Worker,
// so the in-app log pane shows the Worker's refusal for ordinary users. No secret is kept in the plugin.
export const LOG_URL = 'https://ai-hub.gusmano.workers.dev/api/log'

// one row of the hub's log table
export type LogRow = { id: number; timestamp?: string | null; email?: string | null; name?: string | null; gitname?: string | null; feedback?: string | null }

// the fields sent when a row is added (the Worker sets the email from the signed-in account, whatever is sent here)
export type LogRowInput = { name?: string; gitname?: string; email?: string; timestamp: string; feedback: string }

// Adds one row to the log table, sent with the sign-in token: the one given, else the kept one. Returns the HTTP status and body text.
export async function postLogRow($: EngineInterface, row: LogRowInput, given?: string, extraHeaders?: Record<string, string>): Promise<{ status: number; text: string }> {
  const token = given || (await keptEntitlementToken($))
  const res = await $.http.fetch(LOG_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(extraHeaders ?? {}) },
    body: JSON.stringify(row),
  })
  return { status: res.status, text: String(res.text ?? '') }
}

// Reads the newest rows of the log table, sent with the admin read key the person typed in the Log pane (never stored).
// Throws when the Worker refuses (no key, a wrong key, or the read not configured on the Worker).
export async function fetchLogRows($: EngineInterface, readKey: string): Promise<LogRow[]> {
  const res = await $.http.fetch(LOG_URL, { headers: { 'X-Log-Key': readKey } })
  const body = JSON.parse(String(res.text ?? '')) as { ok: boolean; error?: string; rows?: LogRow[] }
  if (res.status !== 200 || !body.ok) throw new Error(body.error ?? `HTTP ${res.status}`)
  return body.rows ?? []
}
