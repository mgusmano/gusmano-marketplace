import type { EngineInterface } from 'claude-code'

// Sencha account sign-in, ported from getNpmTokenDetails in the vNext agent extension
// (/Users/marcgusmano/@/vNext/agent/src/LoginManagerHelper.ts). Two calls:
//   1. POST api.sencha.com/login with the email and password; the reply carries a token in data.data.code.
//   2. GET api.sencha.com/v1/myget with that token; the reply carries the account's data when success is true.
// The password is sent in the login call only. It is never logged or returned.

export const SENCHA_LOGIN_URL = 'https://api.sencha.com/login'
export const SENCHA_MYGET_URL = 'https://api.sencha.com/v1/myget'

// the account data the myget call returns (the fields the agent extension reads; others pass through)
export type SenchaAccount = Record<string, unknown>

export type SenchaLoginResult =
  | { success: true; data: SenchaAccount }
  | { success: false; error: string }

// the HTTP status is in the 2xx range
const ok = (status: number) => status >= 200 && status < 300

// Signs in with an email and password. Returns the account data, or an error message the caller can show.
export async function senchaLogin($: EngineInterface, email: string, password: string): Promise<SenchaLoginResult> {
  try {
    // 1. the login call: form-encoded credentials, as the agent extension sends them
    const loginRes = await $.http.fetch(SENCHA_LOGIN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        key: 'sencha',
        returnType: 'json',
        scopes: 'portal_product_read',
        system: 'sencha',
        username: email,
        password,
        is_vscode: 'true',
      }).toString(),
    })
    // only the status is reported, never the body, which holds the password
    if (!ok(loginRes.status)) {
      return { success: false, error: `api.sencha.com/login failed with HTTP ${loginRes.status}` }
    }
    const loginBody = parseJson(loginRes.text)
    const token = (loginBody as { data?: { code?: unknown } } | undefined)?.data?.code
    if (typeof token !== 'string' || token === '') {
      return { success: false, error: 'Sign-in failed. Check your email and password.' }
    }

    // 2. the myget call: the token is passed in the query string, as the agent extension does
    const myGetRes = await $.http.fetch(`${SENCHA_MYGET_URL}?sencha_api_access_token=${encodeURIComponent(token)}`, {
      method: 'GET',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    })
    if (!ok(myGetRes.status)) {
      return { success: false, error: `api.sencha.com/v1/myget failed with HTTP ${myGetRes.status}` }
    }
    const myGetBody = parseJson(myGetRes.text) as { success?: boolean; data?: SenchaAccount } | undefined
    if (!myGetBody?.success || !myGetBody.data) {
      return { success: false, error: 'Sign-in failed: the account could not be read.' }
    }
    return { success: true, data: myGetBody.data }
  }
  catch (err: any) {
    // the error text names the step that failed, never the credentials
    return { success: false, error: `Sign-in failed: ${err?.message ?? String(err)}` }
  }
}

// the reply's JSON, or undefined when it is not JSON
function parseJson(text: unknown): unknown {
  try { return JSON.parse(String(text ?? '')) } catch { return undefined }
}
