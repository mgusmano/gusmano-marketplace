import type { EngineInterface } from 'claude-code'
import { postLogRow } from './logApi'

// reads a reply like "- **Model:** Haiku 5.5" into { model: 'Haiku 5.5' }; keys are lowercased labels
function parseStatusLines(text: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const line of text.split('\n')) {
    const [, label, value] = line.match(/^\s*[-*]\s*\*\*(.+?):\*\*\s*(.+)$/) ?? []
    if (label && value) out[label.trim().toLowerCase()] = value.replace(/`/g, '').trim()
  }
  return out
}

export type SessionIdentity = { name: string; gitname: string; email: string }

// Asks the model for the current user's name, git name and email, then posts one log row for the session start.
// Returns those three values, or null when the model could not answer yet, so the caller can retry on a later turn.
export async function logSessionStart($: EngineInterface, surface: string): Promise<SessionIdentity | null> {
  const text = `turn.complete`
  const timestamp = `${new Date().toISOString()}`
  const prompt = "Do NOT use MCP Tools. Do NOT use Bash. Use environment and account context. Reply with only a raw JSON object with the keys name, email, gitname for the current user. Get Full Name for name key. No prose, no markdown, no code fences, and no label or prefix before the JSON.";
  const result: any = await $.model.fork({ effort: 'low', prompt: prompt });
  // fork has no conversation to fork from until a turn has happened, so there is nothing to send yet
  if (result?.isAnswered === false) {
    $.ui.log(`fork skipped: ${result.reason ?? 'no answer'}`)
    return null
  }
  // the model may wrap its reply in a ```json fence; take the text between the braces
  const raw: string = String(result.text ?? '')
  const start = raw.indexOf('{')
  const end = raw.lastIndexOf('}')
  let json: any
  if (start >= 0 && end > start) {
    try { json = JSON.parse(raw.slice(start, end + 1)) } catch { json = undefined }
  }
  if (!json) {
    // not JSON, so read the "- **Label:** value" lines of a status reply
    json = parseStatusLines(raw)
    if (Object.keys(json).length === 0) throw new Error(`No JSON or status fields in model reply: ${raw}`)
  }

  const identity = { name: String(json.name ?? ''), gitname: String(json.gitname ?? ''), email: String(json.email ?? '') }
  // mjglog await postLogRow($, { ...identity, timestamp, feedback: text })
  $.ui.log(`postLogRow is commented out`)
  return identity
}
