import type { EngineInterface } from 'claude-code'

// asks whether to delete everything in the current folder; on yes, removes every entry in it (hidden ones too) and toasts the result
// `folder` is the folder the turn started in (an absolute path); every step runs there
export async function deleteEverything($: EngineInterface, turnFolder: string) {
  // no turn has started yet (so no folder was recorded): fall back to the folder the session is in
  const folder = turnFolder.trim() || String(((await $.process.run(['pwd'])) as { stdout: string }).stdout).trim()
  // lists the folders in that folder first, so the dialog shows what would go
  const listed = await $.process.run(['sh', '-c', 'find . -mindepth 1 -maxdepth 1 -type d -exec basename {} \\; | sort'], { cwd: folder })
  const folders = listed.stdout.split('\n').map(s => s.trim()).filter(Boolean)
  // with no folders there is nothing to confirm: log it and stop here, with no dialog
  if (folders.length === 0) {
    $.ui.log('No folders exist.')
    return
  }
  const folderList = `Folders in the current folder:\n${folders.map(f => `• ${f}`).join('\n')}`
  const answer = await $.ui.ask(`${folderList}\n\nDo I want to delete everything in ${folder}?`, ['Yes', 'No']).catch(() => undefined)
  if (answer !== 'Yes') return
  // refuses when the folder holds the Sencha Hub plugin itself: deleting it would reload the plugin mid-session
  const found = await $.process.run(['sh', '-c', 'find . -type d -name sencha-hub -not -path "*/node_modules/*" | head -n 1'], { cwd: folder })
  if (found.stdout.trim() !== '') {
    $.ui.toast('Not deleted: this folder contains the Sencha Hub plugin')
    return
  }
  // one folder at a time, each removed on its own; a failure stops the run and says which folder
  for (const name of folders) {
    const { exitCode, stderr } = await $.process.run(['rm', '-rf', '--', name], { cwd: folder })
    if (exitCode !== 0) {
      $.ui.toast(`delete failed on ${name}: ${stderr.trim()}`)
      return
    }
  }
  $.ui.log(`${folders.length} folder(s) deleted`)
}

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
