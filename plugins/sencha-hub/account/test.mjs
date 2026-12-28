// Local check for sencha-hub-account.mjs. Runs a mock Worker on localhost, signs entitlements with a throwaway
// Ed25519 key, and uses a separate keychain service name and a temp home. Nothing here touches the real Worker,
// the real keychain item, or the real sencha-hub folder.
import { spawn, spawnSync } from 'node:child_process'
import { createServer } from 'node:http'
import { generateKeyPairSync, sign as nodeSign } from 'node:crypto'
import { mkdtempSync, readFileSync, readdirSync, rmSync, existsSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const script = join(here, 'sencha-hub-account.mjs')
const PASSWORD = 'correct-horse-battery-staple'
const EMAIL = 'Pro.User@Example.com'

const { privateKey, publicKey } = generateKeyPairSync('ed25519')
const pubB64 = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64')
const b64url = (buf) => Buffer.from(buf).toString('base64url')

// same token format as src/entitlement.ts
function makeToken(claims) {
  const payload = Buffer.from(JSON.stringify({ v: 1, ...claims }))
  const sig = nodeSign(null, payload, privateKey)
  return `${b64url(payload)}.${b64url(sig)}`
}

const now = Math.floor(Date.now() / 1000)
let issuedExp = now + 7 * 86400 // the Worker caps this at the license end; here the license runs longer
let mode = 'good'

const server = createServer((req, res) => {
  let body = ''
  req.on('data', (c) => { body += c })
  req.on('end', () => {
    const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)) }
    if (req.url === '/api/sencha-public-key') return send(200, { ok: true, publicKey: pubB64 })
    if (req.url === '/api/sencha-login') {
      const b = JSON.parse(body || '{}')
      if (b.password !== PASSWORD) return send(401, { ok: false, error: 'Sign-in failed. Check your email and password.' })
      const sub = b.email.trim().toLowerCase()
      if (mode === 'mismatch') {
        return send(200, { ok: true, data: { email: b.email }, entitlement: makeToken({ sub: 'someone-else@example.com', type: 'pro', iat: now, exp: issuedExp }) })
      }
      return send(200, {
        ok: true,
        data: { email: b.email, license_type: 'PRO' },
        token: 'SENCHA-TOKEN-SHOULD-NOT-BE-STORED',
        entitlement: makeToken({ sub, type: 'pro', iat: now, exp: issuedExp }),
      })
    }
    send(404, { ok: false })
  })
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const port = server.address().port

const home = mkdtempSync(join(tmpdir(), 'sencha-hub-test-'))
const service = `sencha-hub-test-${process.pid}`
const env = {
  ...process.env,
  SENCHA_HUB_HOME: home,
  SENCHA_HUB_KEYCHAIN_SERVICE: service,
  SENCHA_HUB_WORKER_URL: `http://127.0.0.1:${port}`,
}
delete env.SENCHA_HUB_NOW

// async on purpose: the mock Worker runs in this process, so a blocking spawnSync would stop it answering
const run = (command, input = '', extraEnv = {}) => new Promise((resolve, reject) => {
  const child = spawn(process.execPath, [script, command], { env: { ...env, ...extraEnv } })
  let stdout = '', stderr = ''
  child.stdout.on('data', (c) => { stdout += c })
  child.stderr.on('data', (c) => { stderr += c })
  child.on('error', reject)
  child.on('close', (code) => {
    let out = null
    try { out = JSON.parse(stdout) } catch { out = { raw: stdout } }
    resolve({ code, out, stderr })
  })
  child.stdin.end(input)
})

let failures = 0
const check = (name, cond) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}`)
  if (!cond) failures++
}

try {
  // 1. bad password: no sign-in, nothing stored
  let r = await run('signin', JSON.stringify({ email: EMAIL, password: 'wrong', accountType: 'pro' }))
  check('wrong password is refused', r.out.ok === false && r.code === 1)
  check('wrong password stores nothing', !existsSync(join(home, 'account.json')))

  // 2. good sign-in
  r = await run('signin', JSON.stringify({ email: EMAIL, password: PASSWORD, accountType: 'pro' }))
  check('sign-in succeeds', r.out.ok === true)
  // 7 days from issue, less the seconds since: 6 or 7 whole days left
  check('sign-in reports valid with days left', r.out.status === 'valid' && r.out.daysLeft >= 6 && r.out.daysLeft <= 7)
  check('output has no password or Sencha token', !JSON.stringify(r.out).includes(PASSWORD) && !JSON.stringify(r.out).includes('SENCHA-TOKEN'))

  // 3. files: nothing secret on disk
  const files = readdirSync(home)
  const onDisk = files.map((f) => readFileSync(join(home, f), 'utf8')).join('\n')
  check('account.json has no password or Sencha token', !onDisk.includes(PASSWORD) && !onDisk.includes('SENCHA-TOKEN'))
  const account = JSON.parse(readFileSync(join(home, 'account.json'), 'utf8'))
  check('account email is lowercased', account.email === 'pro.user@example.com')
  check('account file is owner-only', (statSync(join(home, 'account.json')).mode & 0o077) === 0)

  // 4. status works offline: point the Worker at a dead port
  r = await run('status', '', { SENCHA_HUB_WORKER_URL: 'http://127.0.0.1:9' })
  check('status works with no network', r.out.status === 'valid' && r.out.type === 'pro')

  // 5. tampering: a forged token in the keychain is rejected (run before any time travel, so last-seen is current)
  const forged = makeToken({ sub: EMAIL.toLowerCase(), type: 'enterprise', iat: now, exp: now + 999 * 86400 })
  const tampered = spawnSync('security', ['-i'], { input: `add-generic-password -U -s ${service} -a entitlement -w '${forged.replace(/\.[^.]*$/, '.AAAA')}'\n`, encoding: 'utf8' })
  check('tamper write ran', tampered.status === 0)
  r = await run('status')
  check('forged signature is invalid', r.out.status === 'invalid' && r.out.reason === 'signature')

  // 6. restore a real token by signing in again
  r = await run('signin', JSON.stringify({ email: EMAIL, password: PASSWORD, accountType: 'pro' }))
  check('sign-in restores valid', r.out.status === 'valid')

  // 7. time travel, in order: each check moves last-seen forward, so a rollback check goes last
  r = await run('status', '', { SENCHA_HUB_NOW: String(now + 6 * 86400 + 3600) })
  check('near expiry (under a day left) reports expiring', r.out.status === 'expiring' && r.out.daysLeft === 0)

  r = await run('status', '', { SENCHA_HUB_NOW: String(now + 8 * 86400) })
  check('expired entitlement reports expired', r.out.status === 'expired')

  r = await run('status', '', { SENCHA_HUB_NOW: String(now - 2 * 86400) })
  check('clock rolled back reports invalid', r.out.status === 'invalid' && r.out.reason === 'clock')

  // 8. restore real time with a fresh sign-in, then check the wrong account type and sign out
  r = await run('signin', JSON.stringify({ email: EMAIL, password: PASSWORD, accountType: 'pro' }))
  check('sign-in after time checks is valid', r.out.status === 'valid')

  r = await run('signin', JSON.stringify({ email: EMAIL, password: PASSWORD, accountType: 'enterprise' }))
  check('wrong account type is refused', r.out.ok === false && /not an Enterprise/.test(r.out.error))

  r = await run('signout')
  check('sign-out succeeds', r.out.ok === true && r.out.signedIn === false)
  check('sign-out removes account file', !existsSync(join(home, 'account.json')))
  r = await run('status')
  check('after sign-out status is signedOut', r.out.status === 'signedOut')
  const keyGone = spawnSync('security', ['find-generic-password', '-s', service, '-a', 'entitlement', '-w'], { encoding: 'utf8' })
  check('sign-out removes the keychain item', keyGone.status === 44)

  // 10. a mismatched entitlement from the Worker is refused and stores nothing
  mode = 'mismatch'
  r = await run('signin', JSON.stringify({ email: EMAIL, password: PASSWORD, accountType: 'pro' }))
  check('entitlement for another account is refused', r.out.ok === false && /different account/.test(r.out.error))
  check('refused sign-in stores nothing', !existsSync(join(home, 'account.json')))
} finally {
  // clean up: the test keychain item, the temp home, the mock server
  spawnSync('security', ['delete-generic-password', '-s', service, '-a', 'entitlement'], { encoding: 'utf8' })
  rmSync(home, { recursive: true, force: true })
  server.close()
}

if (failures) {
  console.error(`${failures} check(s) failed`)
  process.exit(1)
}
console.log('all account checks passed')
