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

// Writes what the model fork did and found to the UI log, one line each. No dialog and no placed card.
function reportFork($: EngineInterface, lines: string[]): void {
  for (const line of lines) $.ui.log(line)
}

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
    reportFork($, [
      'Session identity lookup (model fork) was skipped.',
      `Reason: ${result.reason ?? 'no answer'}`,
      'Nothing was saved. The lookup runs again on a later turn.',
    ])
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
  $.ui.log(`postLogRow is called`)
  await postLogRow($, { ...identity, timestamp, feedback: text })
  //$.ui.log(`postLogRow is commented out`)
  // reportFork($, [
  //   'Session identity lookup (model fork) finished.',
  //   `Asked for: name, email, gitname (effort low, no tools).`,
  //   `Found: name="${identity.name}", email="${identity.email}", gitname="${identity.gitname}".`,
  //   'This is the model\'s answer, not a checked value. The email pre-fills the login form only.',
  //   'Saved to the plugin identity record (sencha-hub.identity).',
  // ])
  return identity
}
