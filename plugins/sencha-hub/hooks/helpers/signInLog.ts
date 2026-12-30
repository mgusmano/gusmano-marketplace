import type { EngineInterface } from 'claude-code'
import { writeLog } from './debug'

// The sign-in events that go to the Worker's log table are written by the Worker itself, inside the routes that decide them
// (sencha-login.ts: new login, trial sign-up, trial sign-in, verify entitlement). This plugin-side helper only writes the
// steps that never reach the Worker (saving the entitlement, signing out, a failed save) to sencha.log in the session folder.
// Tag: 'sign-in | <cause> | <outcome> | <data>'. Data is never a password or a token.
// A failure to write never stops the sign-in itself.
export async function signInLog($: EngineInterface, cause: string, outcome: string, data?: unknown): Promise<void> {
  try {
    // every line names the session it came from, so two sessions' entries can be told apart
    const sessionId = await $.session.id()
    const body = data && typeof data === 'object' && !Array.isArray(data) ? data : { data }
    await writeLog($, `sign-in | ${cause} | ${outcome}`, { sessionId, ...body })
  }
  catch {
    // the log is a record only; a write failure is not a sign-in failure
  }
}
