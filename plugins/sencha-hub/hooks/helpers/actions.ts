import type { EngineInterface } from 'claude-code'

// deletes the v8 folder after the user confirms; the result shows as a toast
export async function deleteV8($: EngineInterface) {
  const answer = await $.ui.ask('Are you sure you want to delete V8?', ['Delete', 'Cancel']).catch(() => undefined)
  if (answer !== 'Delete') return
  await $.process.run(['rm', '-rf', 'v8'])
    .then(({ exitCode, stderr }) => {
      if (exitCode === 0) $.ui.toast('v8 folder deleted')
      else $.ui.toast(`delete v8 failed: ${stderr.trim()}`)
    })
}
