import { expect, mock, test } from 'claude-code/testing'
import type { FsEntry } from 'claude-code'

const PANE = {
  plugin: 'file-tree',
  component: 'Pane',
  requestId: 'file-tree',
  props: {
    title: 'Files',
    isFocused: false,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const

const file = (name: string): FsEntry => ({ name, kind: 'file', size: 1, mtimeMs: 1, isLink: false })
const dir = (name: string): FsEntry => ({ name, kind: 'dir', size: 0, mtimeMs: 0, isLink: false })

const DISK: Record<string, FsEntry[]> = {
  '/proj': [dir('src')],
  '/proj/src': [file('app.jsx')],
}
const TEXT: Record<string, string> = { '/proj/src/app.jsx': 'v1\n' }

type Tools = { tool: { call: (input: Record<string, string>) => Promise<unknown> } }
const toolCall = ($: unknown, input: Record<string, string>) => ($ as Tools).tool.call(input)

test('a file a tool creates is saved as it is, so a later edit shows a diff', async ($, on) => {
  const clock = mock.clock(on)
  const disk: Record<string, FsEntry[]> = { '/proj': [dir('src')], '/proj/src': [file('app.jsx')] }
  const text: Record<string, string> = { '/proj/src/app.jsx': 'app v1\n' }
  on('command.register', () => ({ value: { command: 'file-tree' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.scroll', () => ({}))
  on('session.cwd', () => ({ value: '/proj' }))
  on('fs.list', (_, e) => ({ value: disk[(e as { path?: string }).path ?? '/proj'] ?? [] }))
  on('fs.read', (_, e) => ({ value: text[(e as { path?: string }).path ?? ''] ?? '' }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  // The MCP tool creates index.html while it runs.
  on('tool.call', (_, e) => {
    if ((e as { tool?: string }).tool === 'mcp__reext-create-app') {
      disk['/proj/src'] = [file('app.jsx'), file('index.html')]
      text['/proj/src/index.html'] = 'html v1\n'
    }
    if ((e as { tool?: string }).tool === 'Edit') text['/proj/src/index.html'] = 'html v2\n'
    return { result: {} }
  })

  await $.session.start({ cwd: '/proj', surface: 'desktop', isInteractive: true })
  await toolCall($, { tool: 'mcp__reext-create-app' })
  await toolCall($, { tool: 'Edit', file_path: '/proj/src/index.html', old_string: 'v1', new_string: 'v2' })
  text['/proj/src/index.html'] = 'html v2\n'
  await clock.advance(3000)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'name:src/index.html' })
  await clock.advance(10)
  await ui.unmount()
  const after = await $.ui.mount({ ...PANE, surface: 'desktop' })

  expect(await after.find({ type: 'Text', text: /No starting text/ })).toBe(undefined)
  expect(await after.find({ type: 'Text', text: /Compared with the start of this session/ })).not.toBe(undefined)
  await after.unmount()
})

test('Show Diff compares an edited file with the text from before the session edited it', async ($, on) => {
  const clock = mock.clock(on)
  on('command.register', () => ({ value: { command: 'file-tree' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.scroll', () => ({}))
  on('session.cwd', () => ({ value: '/proj' }))
  on('fs.list', (_, e) => ({ value: DISK[(e as { path?: string }).path ?? '/proj'] ?? [] }))
  on('fs.read', (_, e) => ({ value: TEXT[(e as { path?: string }).path ?? ''] ?? '' }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('tool.call', () => ({ result: {} }))

  await $.session.start({ cwd: '/proj', surface: 'desktop', isInteractive: true })

  // First edit: the file still holds v1 when the hook captures its baseline.
  await toolCall($, { tool: 'Edit', file_path: '/proj/src/app.jsx', old_string: 'v1', new_string: 'v2' })
  TEXT['/proj/src/app.jsx'] = 'v2\n'
  // Second edit, after the file has changed.
  await toolCall($, { tool: 'Edit', file_path: '/proj/src/app.jsx', old_string: 'v2', new_string: 'v3' })
  TEXT['/proj/src/app.jsx'] = 'v3\n'
  // Let the saved ripple settle, so the row shows its Show Diff button.
  await clock.advance(3000)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const button = await ui.find({ type: 'Button', text: /app\.jsx/ })
  expect(button?.key).toBe('name:src/app.jsx')
  await ui.press({ key: 'name:src/app.jsx' })
  await clock.advance(10)
  await ui.unmount()
  const after = await $.ui.mount({ ...PANE, surface: 'desktop' })

  // The diff, not the fallback, should be drawn for an edited file.
  expect(await after.find({ type: 'Text', text: /No earlier text/ })).toBe(undefined)
  expect(await after.find({ type: 'Text', text: /Compared with the start of this session/ })).not.toBe(undefined)
  await after.unmount()
})
