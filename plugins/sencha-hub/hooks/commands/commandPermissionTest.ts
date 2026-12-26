import type { EngineInterface } from 'claude-code'

// Asks for permission to set a test global, then returns the result. Errors are thrown so the caller can show them.
export async function commandPermissionTest($: EngineInterface): Promise<{ text: string }> {
  const tool = 'mcp__plugin_sencha-hub_extjs-tools__test-global-set'
  const name = 'test-global-set'
  const value = 'hello'
  const { decision } = await $.tool.check({ tool, input: { name, value } })
  if (decision !== 'allow') {
    const answer = await $.ui.ask(`SET Allow ${name} with value '${value}'?`, ['Yes', 'No'])
    if (answer !== 'Yes') return { text: 'ask cancelled' }
  }
  return { text: JSON.stringify({ text: 'polling done' }) }
}
