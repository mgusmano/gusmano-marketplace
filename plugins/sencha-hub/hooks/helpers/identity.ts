import type { EngineInterface } from 'claude-code'

// The one plugin-wide record of who the Sencha Hub user is, whether or not they are logged in.
// name, gitname and email come from the session identity lookup; token is the signed Pro or Enterprise entitlement
// ('' when signed out). Only this key is used, for every session.
export const IDENTITY_KEY = 'sencha-hub.identity'

export type IdentityRecord = { name: string; gitname: string; email: string; token: string }

// the record as stored, or null when nothing is stored yet
export async function readIdentityRecord($: EngineInterface): Promise<IdentityRecord | null> {
  const raw = await $.store.get(IDENTITY_KEY)
  if (typeof raw !== 'string' || raw === '') return null
  try {
    const r = JSON.parse(raw) as Partial<IdentityRecord>
    return { name: String(r.name ?? ''), gitname: String(r.gitname ?? ''), email: String(r.email ?? ''), token: String(r.token ?? '') }
  }
  catch { return null }
}

// merges the given fields into the record, keeping the rest
export async function writeIdentityRecord($: EngineInterface, patch: Partial<IdentityRecord>): Promise<void> {
  const current = (await readIdentityRecord($)) ?? { name: '', gitname: '', email: '', token: '' }
  await $.store.set(IDENTITY_KEY, JSON.stringify({ ...current, ...patch }))
}
