import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { Shot } from '../types'

const PANE = 'sim-view'
const EVERY_MS = 2000
const shot = atom({ plugin: 'sim-view', key: 'shot' } as const, { path: '', generation: 0 } as Shot, {
  shape: 'shot-1',
})

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    $.ui.log(`sim-view`)
    const started = await next(e)
    await $.command.register({
      name: 'sim',
      description: 'Show the booted iOS simulator in a pane',
    })
    const env = await $.process.hookEnv()
    const path = `${env.CLAUDE_PLUGIN_DATA}/sim.png`
    let busy = false
    const capture = async () => {
      if (busy) return
      busy = true
      try {
        const r = await $.process.run(
          ['xcrun', 'simctl', 'io', 'booted', 'screenshot', '--type=png', `${path}.tmp.png`],
          { timeoutMs: 15000 },
        )
        // Swap in whole, so a redraw never reads a half-written file.
        if (r.exitCode === 0) {
          // Scale down so the PNG stays well under a pane image's 2 MiB limit.
          await $.process.run(['sips', '-Z', '1000', `${path}.tmp.png`])
          await $.process.run(['mv', '-f', `${path}.tmp.png`, path])
        }
        await update($, shot, old =>
          r.exitCode === 0
            ? { path, generation: old.generation + 1 }
            : { ...old, error: 'No booted simulator' },
        )
      } catch {
        await update($, shot, old => ({ ...old, error: 'Screenshot failed' }))
      } finally {
        busy = false
      }
    }
    void capture()
    $.clock.every(EVERY_MS, capture)
    void $.ui.open({ id: PANE, title: 'iOS Simulator' })

    return started
  })

  on('command.run', { command: 'sim' }, async $ => {
    await $.ui.open({ id: PANE, title: 'iOS Simulator' })

    return { text: 'Simulator pane opened.' }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Image } = $.ui.resolve(e)
    const s = await read($, shot)
    const rows = Math.min(255, Math.max(8, (e.viewport?.rows ?? 40) - 3))
    const columns = Math.min(255, Math.max(8, e.viewport?.columns ?? 40))
    let png = ''
    if (s.path) {
      try {
        png = (await $.fs.read(s.path, { as: 'bytes' })).base64
      } catch {
        png = ''
      }
    }

    return (
      <Box flexDirection="column" gap={1}>
        {s.error && <Text dimColor>{s.error}</Text>}
        {png ? (
          <Image
            source={{ png }}
            columns={columns}
            rows={rows}
            alt="iOS simulator screen"
          />
        ) : (
          <Text dimColor>Waiting for the simulator…</Text>
        )}
      </Box>
    )
  })
}
