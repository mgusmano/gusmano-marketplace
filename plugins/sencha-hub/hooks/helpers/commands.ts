import type { EngineInterface } from 'claude-code'

// names of the commands registered right now; a plugin that is not installed registers none of its commands
export async function registeredCommands($: EngineInterface): Promise<Set<string>> {
  try {
    const rows = (await $.command.list()) as unknown[]
    const names = rows.map(row => typeof row === 'string' ? row : (row as { name?: unknown })?.name)
    return new Set(names.filter((name): name is string => typeof name === 'string'))
  } catch {
    return new Set()
  }
}
