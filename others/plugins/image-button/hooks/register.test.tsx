import { expect, test } from 'claude-code/testing'

const PANE = {
  plugin: 'image-button',
  component: 'Pane',
  requestId: 'image-button',
  props: {
    title: 'Image button',
    isFocused: false,
    bodyColumns: 40,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 20 },
    view: {},
  },
} as const

test('a click writes a numbered line to the UI log, on every surface', async ($, on) => {
  const logged: string[] = []
  on('command.register', () => ({ value: { command: 'image-button' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('process.hookEnv', () => ({ value: { CLAUDE_PLUGIN_ROOT: '/mod' } }))
  // A 1x1 PNG for byte reads, a bare SVG for text reads.
  const PNG =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
  on('fs.read', (_, e) => ({
    value:
      (e as { as?: string }).as === 'bytes'
        ? { base64: PNG }
        : '<svg xmlns="http://www.w3.org/2000/svg"/>',
  }))
  on('ui.log', (_, e) => {
    logged.push(e.text)

    return { value: undefined }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.find({ type: 'Button' }))?.props?.label).toBe(
      'Play: writes a line to the log',
    )
    await ui.press({ key: 'image-button' })
    await ui.unmount()
  }

  for (const surface of ['terminal', 'desktop'] as const) {
    const band = await $.ui.mount({
      plugin: 'image-button',
      component: 'AbovePrompt',
      surface,
      props: { hasSurvey: false, isCollapsed: false },
    } as never)
    await band.press({ key: 'image-button-band' })
    await band.unmount()
  }

  expect(logged).toEqual([
    ...[1, 2, 3, 4].map(n => `image-button: clicked (${n}, pane)`),
    ...[5, 6].map(n => `image-button: clicked (${n}, band)`),
  ])
})

test('the band yields to a survey', async ($, on) => {
  on('ui.render', ($, e) => $.ui.resolve(e).Text({ children: 'survey' }))
  const band = await $.ui.mount({
    plugin: 'image-button',
    component: 'AbovePrompt',
    surface: 'desktop',
    props: { hasSurvey: true, isCollapsed: false },
  } as never)

  expect(await band.find({ type: 'Button' })).toBeUndefined()
  await band.unmount()
})
