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
  '/proj': [file('package.json'), dir('src'), dir('node_modules')],
  '/proj/src': [file('App.tsx'), file('main.tsx')],
}
// The text of each file; an edit changes it, as a real edit does.
const TEXT: Record<string, string> = { '/proj/src/App.tsx': 'old\n' }

type On = Parameters<typeof mock.clock>[0]
type Tools = { tool: { call: (input: Record<string, string>) => Promise<unknown> } }

// A plain call shape keeps the type checker off the full union of tool inputs.
const toolCall = ($: unknown, input: Record<string, string>) => ($ as Tools).tool.call(input)

// Stands for the engine: the session's folder, its disk, and calls answered quietly.
const engine = (on: On) => {
  TEXT['/proj/src/App.tsx'] = 'old\n'
  const clock = mock.clock(on)
  on('command.register', () => ({ value: { command: 'file-tree' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.scroll', () => ({}))
  on('session.cwd', () => ({ value: '/proj' }))
  on('fs.list', (_, e) => ({ value: DISK[(e as { path?: string }).path ?? '/proj'] ?? [] }))
  on('fs.read', (_, e) => ({ value: TEXT[(e as { path?: string }).path ?? ''] ?? '' }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  return clock
}

test('an edited file opens its folder and ripples while it is edited, then is saved', async ($, on) => {
  const clock = engine(on)

  let name: string | undefined
  let label: string | undefined
  let hasRipple = false
  on('tool.call', async () => {
    TEXT['/proj/src/App.tsx'] = 'new\n'
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    name = (await ui.find({ type: 'Text', text: /^App\.tsx$/ }))?.text
    label = (await ui.find({ type: 'Text', text: /editing…/ }))?.text
    hasRipple = (await ui.find({ type: 'Svg' })) !== undefined
    await ui.unmount()

    return { result: {} }
  })

  await $.session.start({ cwd: '/proj', surface: 'desktop', isInteractive: true })

  const before = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await before.find({ type: 'Text', text: /node_modules/ })).toBe(undefined)
  expect(await before.find({ type: 'Text', text: /App\.tsx/ })).toBe(undefined)
  await before.unmount()

  await toolCall($, { tool: 'Edit', file_path: '/proj/src/App.tsx', old_string: 'a', new_string: 'b' })

  expect(name).toBe('App.tsx')
  expect(label).toBe('editing…')
  expect(hasRipple).toBe(true)

  // Right after the edit the row still ripples, marked saved.
  const after = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await after.find({ type: 'Text', text: /saved/ }))?.text).toBe('saved')
  expect((await after.find({ type: 'Text', text: /main\.tsx/ }))?.text).not.toContain('●')
  await after.unmount()

  // Once the ripple has played it settles to the last-edit mark.
  await clock.advance(3000)
  const later = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await later.find({ type: 'Text', text: /saved/ })).toBe(undefined)
  expect((await later.find({ type: 'Text', text: /last edit/ }))?.text).toContain('(last edit)')
  await later.unmount()
})

test('the terminal draws the edited row without SVG', async ($, on) => {
  engine(on)
  on('tool.call', () => {
    TEXT['/proj/src/App.tsx'] = 'new\n'
    return { result: {} }
  })

  await $.session.start({ cwd: '/proj', surface: 'terminal', isInteractive: true })
  await toolCall($, { tool: 'Write', file_path: '/proj/src/App.tsx', content: 'x' })

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /^App\.tsx$/ }))?.text).toBe('App.tsx')
  expect((await ui.find({ type: 'Text', text: /saved/ }))?.text).toBe('saved')
  await ui.unmount()
})
