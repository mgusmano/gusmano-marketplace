import type { EngineInterface } from 'claude-code'
import { writeLog } from './debug'

// TEMPORARY host test. Runs the account script through the host's $.process.run and writes what came back to
// sencha.log (the Test Debug button shows it). Remove once register.tsx calls the script for real.
//
// Two checks, neither contacts the Worker:
//   1. status: runs the script with no arguments beyond the command, and reports exit code and output.
//   2. stdin: sends a JSON body with no email or password. The script answers "Enter both an email and a password."
//      only if the body arrived on stdin, so that message proves stdin reaches the script.
export async function probeAccountScript($: EngineInterface): Promise<void> {
  const script = `${$.plugin.root}/account/sencha-hub-account.mjs`

  try {
    const status = await $.process.run(['node', script, 'status'])
    await writeLog($, 'account probe: status', status)
  }
  catch (err: any) {
    await writeLog($, 'account probe: status threw', { message: err?.message ?? String(err) })
  }

  try {
    // the option name for stdin is not documented in this mod: try `stdin`, and log whatever the host says
    const signin = await ($.process.run as any)(['node', script, 'signin'], { stdin: '{"probe":"stdin"}' })
    await writeLog($, 'account probe: signin with stdin', signin)
  }
  catch (err: any) {
    await writeLog($, 'account probe: signin with stdin threw', { message: err?.message ?? String(err) })
  }
}
