import type { EngineInterface } from 'claude-code'
import { doError } from '../../common'
import { logSessionStart } from './sessionLog'
import type { SessionIdentity } from './sessionLog'

// The one plugin-wide record of who the Sencha Hub user is, whether or not they are logged in.
// name, gitname and email come from the session identity lookup; token is the signed Pro or Enterprise entitlement
// ('' when signed out). Only this key is used, for every session.
export const IDENTITY_KEY = 'sencha-hub.identity'

// trialEmail is the email of a signed-in trial ('' otherwise): a trial has no token, so it is checked again with its email on the next start
export type IdentityRecord = { name: string; gitname: string; email: string; token: string; trialEmail: string }

// the record as stored, or null when nothing is stored yet
export async function readIdentityRecord($: EngineInterface): Promise<IdentityRecord | null> {
  const raw = await $.store.get(IDENTITY_KEY)
  if (typeof raw !== 'string' || raw === '') return null
  try {
    const r = JSON.parse(raw) as Partial<IdentityRecord>
    return { name: String(r.name ?? ''), gitname: String(r.gitname ?? ''), email: String(r.email ?? ''), token: String(r.token ?? ''), trialEmail: String(r.trialEmail ?? '') }
  }
  catch { return null }
}

// merges the given fields into the record, keeping the rest
export async function writeIdentityRecord($: EngineInterface, patch: Partial<IdentityRecord>): Promise<void> {
  const current = (await readIdentityRecord($)) ?? { name: '', gitname: '', email: '', token: '', trialEmail: '' }
  await $.store.set(IDENTITY_KEY, JSON.stringify({ ...current, ...patch }))
}

// the session identity from the session-start log: name, git name and email, and whether that lookup has succeeded (Feedback reads it)
let userEmail = ''
let userName = ''
let userGitName = ''
let sessionLogged = false
let sessionLogging = false

// the session-start identity once it has succeeded, or null before then
export function sessionIdentity(): SessionIdentity | null {
  return sessionLogged ? { name: userName, gitname: userGitName, email: userEmail } : null
}

// Looks up the Sencha Hub user's identity once, for the whole plugin: from the identity record when it is complete,
// otherwise from the model fork (then saved to the record). Returns the email now held ('' when none), so the caller can suggest it.
export async function ensureIdentity($: EngineInterface, surfaceName: string): Promise<string> {
  const known = await readIdentityRecord($)
  // the record counts as complete only when name, git name and email are all there; a partial record is filled in by the fork
  if (known && known.email !== '' && known.name !== '' && known.gitname !== '') {
    userEmail = known.email
    userName = known.name
    userGitName = known.gitname
    sessionLogged = true
    return userEmail
  }
  // apply whatever the partial record already has, so it is used even if the fork cannot answer
  if (known) {
    userEmail = known.email
    userName = known.name
    userGitName = known.gitname
  }
  if (sessionLogging) return userEmail
  sessionLogging = true
  try {
    const who = await logSessionStart($, surfaceName)
    if (who) {
      // the stored values win; the fork only supplies the pieces that are still empty
      const merged = {
        name: known?.name || who.name,
        gitname: known?.gitname || who.gitname,
        email: known?.email || who.email,
      }
      userEmail = merged.email
      userName = merged.name
      userGitName = merged.gitname
      sessionLogged = true
      await writeIdentityRecord($, merged)
      // re-render so the Send buttons become enabled
      $.ui.invalidate('ui.render')
    }
  }
  catch (err) {
    doError($, err)
  }
  finally {
    sessionLogging = false
  }
  return userEmail
}
