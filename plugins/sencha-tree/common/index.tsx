import type { EngineInterface } from 'claude-code'

export const LOGO_SVG = 'common/assets/rapid.svg'
export const LOGO_PNG = 'common/assets/rapid.png'

// The plugin's version from its manifest, as `v0.0.01`; `v?` when it cannot be read.
export async function versionString($: EngineInterface): Promise<string> {
  try {
    const manifest = JSON.parse(await $.fs.read(`${$.plugin.root}/.claude-plugin/plugin.json`)) as { version?: unknown }
    return typeof manifest.version === 'string' ? `v${manifest.version}` : 'v?'
  } catch {
    return 'v?'
  }
}
