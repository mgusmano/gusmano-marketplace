import type { EngineInterface } from 'claude-code'
import type { SenchaAccount, SenchaLoginResult } from './senchaLogin'

// Sencha Login Agent: the same sign-in as senchaLogin.ts, but run on the hub's Cloudflare Worker. The plugin sends the
// email and password to the Worker, which makes the two Sencha calls and returns the account data.
// The password is sent to the Worker in the request body only. It is never logged or returned.

// the Worker's endpoint for the Sencha sign-in (see CloudflareWorkersGate/src/index.ts)
export const SENCHA_LOGIN_AGENT_URL = 'https://ai-hub.gusmano.workers.dev/api/sencha-login'

// the Worker's JSON reply: ok with the account data, or ok false with an error message
type AgentReply = { ok?: boolean; data?: SenchaAccount; error?: string }

// Signs in through the Worker. Returns the account data, or an error message the caller can show.
export async function senchaLoginAgent($: EngineInterface, email: string, password: string): Promise<SenchaLoginResult> {
  try {
    const res = await $.http.fetch(SENCHA_LOGIN_AGENT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    })
    const reply = parseReply(res.text)
    if (res.status >= 200 && res.status < 300 && reply?.ok === true && reply.data) {
      return { success: true, data: reply.data }
    }
    // the Worker's error names the failed step and never holds the password
    return { success: false, error: reply?.error ?? `Sign-in failed: the Worker answered HTTP ${res.status}` }
  }
  catch (err: any) {
    return { success: false, error: `Sign-in failed: ${err?.message ?? String(err)}` }
  }
}

// the reply's JSON, or undefined when it is not JSON
function parseReply(text: unknown): AgentReply | undefined {
  try { return JSON.parse(String(text ?? '')) as AgentReply } catch { return undefined }
}
