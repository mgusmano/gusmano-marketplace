import type { EngineInterface } from 'claude-code'

// The plugin's skills, read from skills/<name>/SKILL.md frontmatter. Read once, then kept.
// This is the one place the skill list comes from: the Skill dropdown and the mod-skill checks both use it.
let skillNamesCache: Promise<string[]> | undefined
export function loadSkillNames($: EngineInterface): Promise<string[]> {
  skillNamesCache ??= (async () => {
    const skillsDir = `${$.plugin.root}/skills`
    const entries = await $.fs.list(skillsDir).catch(() => [])
    const names: string[] = []
    for (const entry of entries) {
      if (entry.kind !== 'dir') continue
      const text = await $.fs.read(`${skillsDir}/${entry.name}/SKILL.md`).catch(() => '')
      const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? ''
      names.push(/^name:\s*(.+)$/m.exec(frontmatter)?.[1]?.trim() ?? entry.name)
    }
    return names.sort((a, b) => a.localeCompare(b))
  })()
  return skillNamesCache
}

export async function loadSkillOptions($: EngineInterface): Promise<{ value: string; label: string }[]> {
  const names = await loadSkillNames($)
  return names.map(name => ({ value: `/${name}`, label: `/${name}` }))
}
