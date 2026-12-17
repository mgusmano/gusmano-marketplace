import type { EngineInterface } from 'claude-code'

export async function commandCallit($: EngineInterface): Promise<{ text: string }> {
  //const tool = `mcp__plugin_sencha-hub_extjs-tools__extjs-initialize-with-sencha-cmd`

  // const args: any = { 
  //   tool: `mcp__plugin_sencha-hub_extjs-tools__extjs-initialize-with-sencha-cmd`, 
  //   progress: true, 
  //   rootPath: '/Users/demo/upgrade/run/MyWorkspaceRun' 
  // }


  // const args: any = {
  //   tool: `mcp__plugin_sencha-hub_extjs-tools__extjs-prettier-all`,
  //   progress: false,
  //   folderPath: '/Users/demo/upgrade/run/MyWorkspaceRun/v8/MyWorkspace'
  // }

  const args: Record<string, unknown> = {
    tool: `mcp__plugin_sencha-hub_extjs-tools__sencha-app-build`,
    progress: true,
    cwd: '/Users/demo/upgrade/run/MyWorkspaceRun/MyWorkspace/apps/demos/login'
  }

  // The generated MCP result union exceeds TypeScript's instantiation depth for this dynamic call.
  // @ts-ignore
  void $.tool.call(args as never)

  //let out = $.tool.call(args)
  // $.ui.log(`out ${JSON.stringify(out)}`)
  // $.tool.call(args).then(async extjsInitializeWithSenchaCmdResult => {
  //   //out = next(e).then(async extjsInitializeWithSenchaCmdResult => {
  //   if (extjsInitializeWithSenchaCmdResult.deny) {
  //     //message = JSON.stringify(extjsInitializeWithSenchaCmdResult)
  //     //stop = true;
  //   }
  // })
  return { text: 'running' }
}
