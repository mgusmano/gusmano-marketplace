import type { EngineInterface } from 'claude-code'

// The plugin's skills, read from skills/<name>/SKILL.md frontmatter. Read once, then kept.
let skillOptionsCache: Promise<{ value: string; label: string }[]> | undefined
export function loadSkillOptions($: EngineInterface) {
  skillOptionsCache ??= (async () => {
    const skillsDir = `${$.plugin.root}/skills`
    const entries = await $.fs.list(skillsDir).catch(() => [])
    const options: { value: string; label: string }[] = []
    for (const entry of entries) {
      if (entry.kind !== 'dir') continue
      const text = await $.fs.read(`${skillsDir}/${entry.name}/SKILL.md`).catch(() => '')
      const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? ''
      const name = /^name:\s*(.+)$/m.exec(frontmatter)?.[1]?.trim() ?? entry.name
      options.push({ value: `/${name}`, label: `/${name}` })
    }
    return options.sort((a, b) => a.label.localeCompare(b.label))
  })()
  return skillOptionsCache
}
