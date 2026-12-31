import type { EngineInterface } from 'claude-code'

// Runs sencha app build in the current folder and returns its output. Errors are thrown so the caller can show them.
export async function commandBuild($: EngineInterface): Promise<{ text: string }> {
  $.ui.toast('in commandBuild')
  // the absolute path of the current folder, the same way deleteV8 works on the current folder
  // $.session.cwd() asks the host for the folder; `pwd` is not a program on Windows
  const cwd = (await $.session.cwd()).trim()
  const tool = 'mcp__plugin_sencha-hub_extjs-tools__sencha-app-build'
  // The generated MCP result union exceeds TypeScript's instantiation depth for this dynamic call.
  // @ts-ignore
  const result: any = await $.tool.call({ tool, cwd, progress: true } as never)
  return { text: typeof result?.text === 'string' ? result.text : JSON.stringify(result) }
}
