#!/usr/bin/env node
// Sencha Hub account: sign-in, status and sign-out, run as a Node process.
//
// Commands (argv[2]):
//   signin   stdin: JSON {"email","password","accountType"?}   stdout: JSON status (never the password or token)
//   status   stdout: JSON status, checked offline against the stored public key
//   signout  removes the stored entitlement and account file
//
// Where things live (the shared Sencha Hub home):
//   account.json  email, entitlement type and expiry, public key, last-seen time, device id (not secret)
//   device.json   random device id
//   keychain      the signed entitlement token (macOS Keychain, through `security`)
//
// Other platforms are not implemented yet: status and signin fail closed there.
//
// Test-only overrides (unset in normal use): SENCHA_HUB_HOME, SENCHA_HUB_WORKER_URL,
// SENCHA_HUB_KEYCHAIN_SERVICE, SENCHA_HUB_NOW (unix seconds).

import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, platform } from 'node:os'
import { dirname, join } from 'node:path'
import { randomUUID, webcrypto } from 'node:crypto'

const subtle = webcrypto.subtle
const DEFAULT_WORKER = 'https://ai-hub.gusmano.workers.dev'
const KEY_ACCOUNT = 'entitlement'
// The token's own lifetime is the Worker's refresh interval (7 days), so most tokens have days left and are not a warning.
// Warn only in the last day. A license that ends sooner than the refresh interval is capped at its end date, so it warns then too.
const WARN_DAYS = 1
const CLOCK_TOLERANCE_SECONDS = 300

// ---------- paths ----------

export function homeDir() {
  if (process.env.SENCHA_HUB_HOME) return process.env.SENCHA_HUB_HOME
  const home = homedir()
  if (platform() === 'darwin') return join(home, 'Library', 'Application Support', 'sencha-hub')
  if (platform() === 'win32') return join(process.env.APPDATA || join(home, 'AppData', 'Roaming'), 'sencha-hub')
  return join(process.env.XDG_CONFIG_HOME || join(home, '.config'), 'sencha-hub')
}

const workerUrl = () => process.env.SENCHA_HUB_WORKER_URL || DEFAULT_WORKER
const keychainService = () => process.env.SENCHA_HUB_KEYCHAIN_SERVICE || 'sencha-hub'
const nowSeconds = () => (process.env.SENCHA_HUB_NOW ? Number(process.env.SENCHA_HUB_NOW) : Math.floor(Date.now() / 1000))

// ---------- files (atomic, owner-only) ----------

function writeJsonAtomic(file, value) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  const tmp = `${file}.${process.pid}.tmp`
  writeFileSync(tmp, JSON.stringify(value, null, 2), { mode: 0o600 })
  renameSync(tmp, file)
}

function readJson(file) {
  if (!existsSync(file)) return null
  try { return JSON.parse(readFileSync(file, 'utf8')) } catch { return null }
}

const accountFile = () => join(homeDir(), 'account.json')
const deviceFile = () => join(homeDir(), 'device.json')

function deviceId() {
  const existing = readJson(deviceFile())
  if (existing?.deviceId) return existing.deviceId
  const id = randomUUID()
  writeJsonAtomic(deviceFile(), { deviceId: id })
  return id
}

// ---------- secret store: macOS Keychain ----------

const b64url = (buf) => Buffer.from(buf).toString('base64url')

function requireKeychain() {
  if (platform() !== 'darwin') throw new Error(`secret store is not implemented on ${platform()} yet`)
}

// Writes the secret through `security -i` on stdin, so the value is never on a command line.
// The value is base64url (no quotes or spaces), so a single-quoted argument is safe.
function keychainSet(value) {
  requireKeychain()
  const line = `add-generic-password -U -s ${keychainService()} -a ${KEY_ACCOUNT} -w '${value}'\n`
  const r = spawnSync('security', ['-i'], { input: line, encoding: 'utf8' })
  if (r.status !== 0 || r.stderr.trim()) throw new Error(`keychain write failed: ${r.stderr.trim() || r.status}`)
}

function keychainGet() {
  requireKeychain()
  const r = spawnSync('security', ['find-generic-password', '-s', keychainService(), '-a', KEY_ACCOUNT, '-w'], { encoding: 'utf8' })
  if (r.status === 44) return null // not found
  if (r.status !== 0) throw new Error(`keychain read failed: ${r.stderr.trim() || r.status}`)
  return r.stdout.replace(/\n$/, '')
}

function keychainDelete() {
  requireKeychain()
  spawnSync('security', ['delete-generic-password', '-s', keychainService(), '-a', KEY_ACCOUNT], { encoding: 'utf8' })
}

// ---------- entitlement check (same format as src/entitlement.ts in the Worker) ----------

function b64Decode(s) { return Uint8Array.from(Buffer.from(s, 'base64')) }

// Checks the signature only. Returns the claims, or null. Expiry is checked by the caller.
async function verifySignature(publicKeyRawB64, token) {
  const parts = String(token).split('.')
  if (parts.length !== 2) return null
  try {
    const payload = Uint8Array.from(Buffer.from(parts[0], 'base64url'))
    const sig = Uint8Array.from(Buffer.from(parts[1], 'base64url'))
    const key = await subtle.importKey('raw', b64Decode(publicKeyRawB64), { name: 'Ed25519' }, false, ['verify'])
    if (!(await subtle.verify({ name: 'Ed25519' }, key, sig, payload))) return null
    const claims = JSON.parse(new TextDecoder().decode(payload))
    return claims.v === 1 ? claims : null
  } catch {
    return null
  }
}

// ---------- status ----------

// Works out the status from the stored files and keychain. No network.
async function evaluate() {
  const account = readJson(accountFile())
  if (!account?.email) return { signedIn: false, status: 'signedOut' }
  const now = nowSeconds()

  // clock rolled back past what was last seen: treat as invalid until the time is right again
  if (account.lastSeen && now < account.lastSeen - CLOCK_TOLERANCE_SECONDS) {
    return { signedIn: true, email: account.email, status: 'invalid', reason: 'clock' }
  }

  let token
  try { token = keychainGet() } catch (err) { return { signedIn: true, email: account.email, status: 'invalid', reason: err.message } }
  const claims = token ? await verifySignature(account.publicKey, token) : null
  if (!claims || claims.sub !== account.email) {
    return { signedIn: true, email: account.email, status: 'invalid', reason: 'signature' }
  }

  writeJsonAtomic(accountFile(), { ...account, lastSeen: Math.max(now, account.lastSeen ?? 0) })

  if (claims.exp <= now) {
    return { signedIn: true, email: account.email, type: claims.type, status: 'expired', daysLeft: 0, expiresAt: claims.exp }
  }
  const daysLeft = Math.floor((claims.exp - now) / 86400)
  return {
    signedIn: true,
    email: account.email,
    type: claims.type,
    status: daysLeft <= WARN_DAYS ? 'expiring' : 'valid',
    daysLeft,
    expiresAt: claims.exp,
  }
}

// ---------- commands ----------

async function signin(input) {
  const email = String(input.email ?? '').trim()
  const password = String(input.password ?? '')
  const accountType = input.accountType ? String(input.accountType) : null
  if (!email || !password) return { ok: false, error: 'Enter both an email and a password.' }

  // 1. the Worker checks the account and returns the signed entitlement
  let reply
  try {
    const res = await fetch(`${workerUrl()}/api/sencha-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    })
    reply = await res.json().catch(() => ({}))
    if (!res.ok || reply.ok !== true) return { ok: false, error: reply.error ?? `Sign-in failed (HTTP ${res.status}).` }
  } catch (err) {
    return { ok: false, error: `Sign-in failed: could not reach the server (${err.message}).` }
  }
  if (!reply.entitlement) return { ok: false, error: 'No entitlement was issued for this account.' }

  // 2. the public key, then the entitlement is checked offline
  let publicKey
  try {
    const res = await fetch(`${workerUrl()}/api/sencha-public-key`)
    publicKey = (await res.json()).publicKey
  } catch { publicKey = null }
  if (!publicKey) return { ok: false, error: 'Could not load the entitlement public key.' }

  const claims = await verifySignature(publicKey, reply.entitlement)
  if (!claims) return { ok: false, error: 'The entitlement did not verify.' }
  if (claims.sub !== email.toLowerCase()) return { ok: false, error: 'The entitlement is for a different account.' }
  if (accountType && claims.type !== accountType) return { ok: false, error: `This account is not ${accountType === 'pro' ? 'a Pro' : 'an Enterprise'} account.` }
  if (claims.exp <= nowSeconds()) return { ok: false, error: 'This license has expired.' }

  // 3. store: the token in the keychain, the rest in account.json. The Sencha token and password are not kept.
  try {
    keychainSet(reply.entitlement)
  } catch (err) {
    return { ok: false, error: err.message }
  }
  writeJsonAtomic(accountFile(), {
    email: email.toLowerCase(),
    publicKey,
    deviceId: deviceId(),
    lastSeen: nowSeconds(),
  })
  return { ok: true, ...(await evaluate()) }
}

async function signout() {
  try { keychainDelete() } catch { /* nothing stored */ }
  rmSync(accountFile(), { force: true })
  return { ok: true, signedIn: false, status: 'signedOut' }
}

// ---------- entry ----------

function readStdin() {
  return new Promise((resolve, reject) => {
    let data = ''
    process.stdin.setEncoding('utf8')
    process.stdin.on('data', (c) => { data += c })
    process.stdin.on('end', () => resolve(data))
    process.stdin.on('error', reject)
  })
}

async function main() {
  const command = process.argv[2]
  let result
  try {
    if (command === 'signin') {
      const raw = await readStdin()
      result = await signin(JSON.parse(raw || '{}'))
    }
    else if (command === 'status') result = await evaluate()
    else if (command === 'signout') result = await signout()
    else result = { ok: false, error: 'usage: sencha-hub-account.mjs signin|status|signout' }
  } catch (err) {
    result = { ok: false, error: err.message }
  }
  process.stdout.write(JSON.stringify(result) + '\n')
  process.exitCode = result.ok === false ? 1 : 0
}

if (import.meta.url === `file://${process.argv[1]}`) main()
