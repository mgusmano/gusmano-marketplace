import type { EngineInterface } from 'claude-code'

// appends one timestamped line to sencha.log in the session's folder
export async function writeLog($: EngineInterface, label: string, data?: unknown) {
  const entry = `--- ${new Date().toISOString()} | ${label} --- ${JSON.stringify(data, null, 0)}\n`;
  //const entry = `\n--- ${new Date().toISOString()} | ${label} ---\n${JSON.stringify(data, null, 2)}\n`;
  //$.fs.write('/tmp/claude-register-debug.log', entry);
  // the file API has no append: read what is there, then write it back with the new entry added
  const path = `${await $.session.cwd()}/sencha.log`;
  const previous = (await $.fs.exists(path)) ? String(await $.fs.read(path)) : '';
  await $.fs.write(path, previous + entry);
}

// empties sencha.log in the session's folder; does nothing when the file is not there
export async function clearLog($: EngineInterface) {
  const path = `${await $.session.cwd()}/sencha.log`;
  if (await $.fs.exists(path)) {
    await $.fs.write(path, '');
  }
}
