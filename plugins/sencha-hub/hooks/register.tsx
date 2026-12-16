import { atom, read, update } from 'claude-code'
import type { Register, EngineInterface } from 'claude-code'
import { versionString, doError, LOGO_SVG, LOGO_PNG } from '../common'
import { commandCallit } from './commands/commandCallit'
import { commandAsk } from './commands/commandAsk'
import { HoverHint } from './components/hoverhint'
import { Header } from './components/header'
import { HELP_PANE, HELP_MARKDOWN } from './helpers/help'

const spaces = 0
const SENCHA_LOGO_SCENE = 'sencha-logo'
const WATERMARK_LOGO_SVG = 'assets/extjs-logo.svg'
const WATERMARK_OPACITY = 0.12
const senchaLogoScene = (logo: string, isShown: boolean) =>
  `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="100%" height="100%" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid meet" pointer-events="none"><g opacity="${isShown ? WATERMARK_OPACITY : 0}" transform="translate(358 330) scale(8.5)">${logo}</g></svg>`
const percentAtom = atom({ plugin: 'sencha-hub', key: 'percent' } as const, null)
const tokensAtom = atom({ plugin: 'sencha-hub', key: 'tokens' } as const, null)
const windowAtom = atom({ plugin: 'sencha-hub', key: 'window' } as const, null)
const costAtom = atom({ plugin: 'sencha-hub', key: 'cost' } as const, null)
const skillAtom = atom({ plugin: 'sencha-hub', key: 'skill' } as const, 'e')

export type Fill = number | null

const footerText = async ($: EngineInterface): Promise<string> => {
  const formatCount = (value: number | null | undefined): string => (value ?? 0).toLocaleString('en-US')
  const tokensVal = await read($, tokensAtom)
  const tokensValFormatted = formatCount(tokensVal)
  const windowVal = await read($, windowAtom)
  const windowValFormatted = formatCount(windowVal)
  const percentVal = await read($, percentAtom)
  const costVal = await read($, costAtom)
  const costValSmall = Math.round((costVal ?? 0) * 100) / 100
  return `${tokensValFormatted}/${windowValFormatted} (${percentVal ?? 0}%) $${costValSmall.toFixed(2)}`
}

const refresh = async ($: EngineInterface) => {
  try {
    //const { version, base, builtAt } = await $.session.version()
    const { context, cost } = await $.session.usage()
    let fill: Fill;
    fill = context.tokens ?? null
    await update($, tokensAtom, () => fill)
    fill = context.window ?? null
    await update($, windowAtom, () => fill)
    fill = context.percent ?? null
    await update($, percentAtom, () => fill)
    fill = cost?.usd ?? null
    await update($, costAtom, () => fill)
  } catch {
    // keep the last reading
  }
}

// // Logs every row a host list reports, one ui.log line per row, prefixed with its kind.
// const logList = async ($: EngineInterface, kind: 'tool' | 'command' | 'config' | 'agent' | 'fs') => {
//   let rows: unknown[] = []
//   switch (kind) {
//     case 'tool': rows = await $.tool.list(); break
//     case 'command': rows = await $.command.list(); break
//     case 'config': rows = await $.config.list(); break
//     case 'agent': rows = await $.agent.list(); break
//     case 'fs': rows = await $.fs.list(); break
//   }
//   for (const row of rows) $.ui.log(`${kind} ${JSON.stringify(row)}`)
// }

// const hasSurface = async ($: EngineInterface): Promise<boolean> => {
//   let surfaces: readonly RenderSurface[]
//   try {
//     surfaces = await $.session.surfaces()
//   } catch {
//     return false
//   }
//   return surfaces.length > 0
// }

export const register: Register = on => {
  let hoverHints: Partial<Record<'above' | 'pane', string>> = {}

  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'sencha-hub', description: 'open the Sencha side pane' })
    await $.command.register({ name: 'callit', description: 'call a tool' })
    await $.command.register({ name: 'ask', description: 'ask example' })
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('command.run', { command: 'sencha-hub' }, async $ => $.command.run({ command: 'sencha-steps', args: '' })).catch(($, e, next) => { doError($, e, next); return next(e) });
  on('command.run', { command: 'callit' }, async $ => commandCallit($)).catch(($, e, next) => { doError($, e, next); return next(e) });
  on('command.run', { command: 'ask' }, async ($, e, next) => commandAsk($, e, next)).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('turn.complete', async ($, e, next) => {
    await refresh($)
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const footer = await footerText($)
    const ui = $.ui.resolve(e);
    const { Box, Text, Select } = ui;
    const { Svg, Image, Client, Button } = ui as { Svg?: any; Image?: any; Client?: any; Button?: any }
    const headerImage = <Header Box={Box} Text={Text} Image={Image} logo={{ png: (await $.fs.read(`${$.plugin.root}/${LOGO_PNG}`, { as: 'bytes' })).base64 }} name="Sencha Hub" version={await versionString($)} />
    const headerSvg = <Header Box={Box} Text={Text} Svg={Svg} logo={await $.fs.read(`${$.plugin.root}/${LOGO_SVG}`)} name="Sencha Hub" version={await versionString($)} />
    let header;
    let rowMarginTop;
    let rowMarginBottom;
    if (e.surface === 'desktop') {
      header = headerSvg;
      rowMarginTop = 0.8;
      rowMarginBottom = 0.8;
    }
    if (e.surface === 'mobile') {
      header = headerSvg;
      rowMarginTop = 0.8;
      rowMarginBottom = 0.8;
    }
    if (e.surface === 'terminal') {
      header = headerImage;
      rowMarginTop = 0.3;
      rowMarginBottom = 0.3;
    }
    if (e.surface === 'vscode') {
      header = headerSvg;
      rowMarginTop = 0.2;
      rowMarginBottom = 0.2;
    }

    //   if (e.surface === 'desktop' || e.surface === 'terminal' || e.surface === 'vscode') {
    //  const ui = $.ui.resolve(e)
    //  const { Box, Text, Button, Select } = ui
    const beneath = await next(e)
    let marginBottom = 0;
    if (beneath.type !== 'engine') {
      marginBottom = 1
    }

    const current = (await read($, skillAtom)) ?? 'e';
    return (
      <Box flexDirection="column" marginLeft={0} marginTop={0} marginBottom={marginBottom}>
        <Box flexDirection="row">
          {header}
          <Box marginLeft={2} flexGrow={1}>
            <HoverHint Box={Box} Text={Text} hint={hoverHints.above} />
          </Box>
          <Box marginLeft={1}>
            <Button key="help" label="about" onPress={() => $.ui.open({ id: HELP_PANE, title: 'About Sencha', focus: true, closeOnEscape: true }).catch(err => doError($, err))} />
          </Box>
        </Box>
        <Box flexDirection="row" alignSelf="flex-start" gap={0.5} marginLeft={0} marginTop={rowMarginTop} marginRight={0} marginBottom={rowMarginBottom}>
          <Box>
            <Box marginRight={0.5}>
              <Select
                key="skill"
                label="Skill:"
                options={[
                  { value: 'e', label: 'select a skill to run...' },
                  { value: '/extjs-upgrade', label: '/extjs-upgrade' },
                  { value: '/extjs-create', label: '/extjs-create' },
                  { value: '/extjs-publish', label: '/extjs-publish' },
                  { value: '/reext-migrate', label: '/reext-migrate' },
                  { value: '/reext-create', label: '/reext-create' },
                  { value: '/design-system-create', label: '/design-system-create' },
                  { value: '/design-artifact-sales', label: '/design-artifact-sales' },
                  { value: '/design-artifact-leads', label: '/design-artifact-leads' },
                ]}
                value={current}
                autoFocus
                onSelect={(value: any, e: any) => {
                  update($, skillAtom, () => value)
                }}
              />
            </Box>
            <Button key="run-skill" label="run skill" onPress={() => {
              current === 'e'
                ? $.ui.log('Select a skill first')
                : $.command.run({ command: current.replace(/^\//, ''), args: '' }).catch(err => doError($, err))
            }} />
          </Box>
        </Box>
        <Box flexDirection="row" gap={0.5} marginLeft={0} marginTop={rowMarginTop} marginRight={0} marginBottom={0}>
          <Button key="open-sencha" label="Steps" onPress={() => $.command.run({ command: 'sencha-steps', args: '' }).catch(err => doError($, err))} />
          <Button key="sencha-tree" label="Tree" onPress={() => $.command.run({ command: 'sencha-tree', args: '' }).catch(err => doError($, err))} />
          <Box flexGrow={1}></Box>
          <Text size="caption" color="#fb923c" dimColor>{footer}</Text>
        </Box>
        {beneath}
      </Box>
    )
    //   }
    // if (e.surface === 'mobile') {
    //   const { Box, Text, Button } = $.ui.resolve(e)
    //   let marginBottom = 0;
    //   return (
    //     <Box flexDirection="column" marginLeft={0} marginTop={0} marginBottom={marginBottom}>
    //       <Text>mobile</Text>
    //       <Box marginLeft={1} >
    //         <Button key="open-sencha" label="Steps" onPress={() => $.command.run({ command: 'show-pane', args: '' }).catch(err => doError($, err))} />
    //       </Box>
    //     </Box>
    //   )
    // }
   // return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('ui.render', { component: 'Pane', requestId: HELP_PANE }, async ($, e, next) => {
    const { Box, Markdown } = $.ui.resolve(e)
    return (
      <Box flexDirection="column">
        <Markdown text={HELP_MARKDOWN} />
      </Box>
    )
  }).catch(($, e, next) => { doError($, e, next); return next(e) })


  // on('ui.press', async ($, e, next) => {
  //   if (e.plugin !== $.plugin.name || e.requestId !== PANE) return next(e)
  //   if (e.element === 'close') await $.ui.close({ id: PANE }).catch(() => undefined)
  //   return next(e)
  // }).catch(($, e, next) => { doError($, e, next); return next(e) });

  //    size?: "caption" | "footnote" | "body" | "heading" | "title";

  // // Pane messages
  // on('ui.message', { element: 'clear' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
  //   if ((e.data as { press?: boolean }).press === true) {
  //     void clearAll($).catch(err => doError($, err))
  //   }
  //   return next(e)
  // }).catch(($, e, next) => { doError($, e, next); return next(e) });

  // on('ui.message', { element: 'close' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
  //   if ((e.data as { press?: boolean }).press === true) {
  //     await $.ui.close({ id: PANE }).catch(() => undefined)
  //   }
  //   return next(e)
  // }).catch(($, e, next) => { doError($, e, next); return next(e) });

  // on('ui.message', { element: 'bottom' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
  //   if ((e.data as { press?: boolean }).press === true) {
  //     await $.ui.scroll({ in: PANE, to: 'end' })
  //   }
  //   return next(e)
  // }).catch(($, e, next) => { doError($, e, next); return next(e) });

  // on('ui.message', { element: 'top' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
  //   if ((e.data as { press?: boolean }).press === true) {
  //     await $.ui.scroll({ in: PANE, to: 'start' })
  //   }
  //   return next(e)
  // }).catch(($, e, next) => { doError($, e, next); return next(e) });

  // // Any button that reports hover: its hint shows in the status bar and in the spot for its place.
  // on('ui.message', async ($, e, next) => {
  //   //$.ui.log('ui.message')
  //   // the expander posts its tree as text (components/expander.tsx, `debug`); only the hooks can log it
  //   const debug = (e.data as { debug?: unknown } | undefined)?.debug
  //   //if (typeof debug === 'string') $.ui.log(`mjg expander tree: ${debug}`)
  //   const data = e.data as { over?: boolean; hint?: string; place?: 'above' | 'pane' } | undefined
  //   if (data?.over === undefined || data.place === undefined) return next(e)
  //   const hint = data.over ? data.hint : undefined
  //   hoverHints = { ...hoverHints, [data.place]: hint }
  //   $.ui.invalidate('ui.render')
  //   return next(e)
  // }).catch(($, e, next) => { doError($, e, next); return next(e) });

  // Every $.ui.log line passes here before it is written. Left as is, each line goes where it was sent:
  // next({ ...e, to: 'debug' }) keeps a line out of the transcript, and returning without next drops it.
  //on('ui.log', ($, e, next) => next(e)).catch(($, e, next) => { doError($, e, next); return next(e) });

  // // expander messages
  // on('ui.message', { element: 'expander' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
  //   const data = e.data as {
  //     log?: string
  //     toggle?: { section: string; open: boolean }
  //     scroll?: { section: string; offset: number }
  //   }
  //   if (data?.log !== undefined) {
  //     //$.ui.log(data.log)
  //     return next(e)
  //   }
  //   if (data?.toggle) {
  //     await toggleSection($, data.toggle.section, data.toggle.open)
  //     return { props: expanderProps() }
  //   }
  //   if (data?.scroll) {
  //     scrollSection(data.scroll.section, data.scroll.offset)
  //     return { props: expanderProps() }
  //   }
  //   return next(e)
  // }).catch(($, e, next) => { doError($, e, next); return next(e) });

  // // test messages
  // on('ui.message', { element: 'test' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
  //   if ((e.data as { press?: boolean }).press === true) {
  //     void runTests($).catch(err => doError($, err))
  //   }
  //   return next(e)
  // }).catch(($, e, next) => { doError($, e, next); return next(e) });

  // on('ui.message', { element: 'add-item-latest' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
  //   if ((e.data as { press?: boolean }).press === true) {
  //     await addItemToLatestSection($)
  //   }
  //   return next(e)
  // }).catch(($, e, next) => { doError($, e, next); return next(e) });

  // on('ui.message', { element: 'toggle' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
  //   if ((e.data as { press?: boolean }).press === true) {
  //     const all = sections().length > 0 && sections().every(s => s.expanded)
  //     if (all) await collapseAll($)
  //     else await expandAll($)
  //   }
  //   return next(e)
  // }).catch(($, e, next) => { doError($, e, next); return next(e) });


  // // AbovePrompt messages
  // on('ui.message', { element: 'design-system-create' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
  //   if ((e.data as { press?: boolean }).press === true) {
  //     await openWorkflowPanes($)
  //     await $.command.run({ command: 'design-system-create', args: '' }).catch(err => doError($, err))
  //   }
  //   return next(e)
  // }).catch(($, e, next) => { doError($, e, next); return next(e) });

  // on('ui.message', { element: 'design-artifact-sales' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
  //   if ((e.data as { press?: boolean }).press === true) {
  //     await openWorkflowPanes($)
  //     await $.command.run({ command: 'design-artifact-sales', args: '' }).catch(err => doError($, err))
  //   }
  //   return next(e)
  // }).catch(($, e, next) => { doError($, e, next); return next(e) });

  // on('ui.message', { element: 'design-artifact-leads' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
  //   if ((e.data as { press?: boolean }).press === true) {
  //     await openWorkflowPanes($)
  //     await $.command.run({ command: 'design-artifact-leads', args: '' }).catch(err => doError($, err))
  //   }
  //   return next(e)
  // }).catch(($, e, next) => { doError($, e, next); return next(e) });

  // on('ui.message', { element: 'extjs-upgrade' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
  //   if ((e.data as { press?: boolean }).press === true) {
  //     await openWorkflowPanes($)
  //     await $.command.run({ command: 'extjs-upgrade', args: '' }).catch(err => doError($, err))
  //   }
  //   return next(e)
  // }).catch(($, e, next) => { doError($, e, next); return next(e) });

  // on('ui.message', { element: 'extjs-dependency-report' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
  //   if ((e.data as { press?: boolean }).press === true) {
  //     await openWorkflowPanes($)
  //     await $.command.run({ command: 'extjs-dependency-report', args: '' }).catch(err => doError($, err))
  //   }
  //   return next(e)
  // }).catch(($, e, next) => { doError($, e, next); return next(e) });

  // on('ui.message', { element: 'extjs-create' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
  //   if ((e.data as { press?: boolean }).press === true) {
  //     await openWorkflowPanes($)
  //     await $.command.run({ command: 'extjs-create', args: '' }).catch(err => doError($, err))
  //   }
  //   return next(e)
  // }).catch(($, e, next) => { doError($, e, next); return next(e) });

  // on('ui.message', { element: 'extjs-publish' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
  //   if ((e.data as { press?: boolean }).press === true) {
  //     await openWorkflowPanes($)
  //     await $.command.run({ command: 'extjs-publish', args: '' }).catch(err => doError($, err))
  //   }
  //   return next(e)
  // }).catch(($, e, next) => { doError($, e, next); return next(e) });

  // on('ui.message', { element: 'sencha' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
  //   if ((e.data as { press?: boolean }).press === true) {
  //     await commandSencha($).catch(err => doError($, err))
  //   }
  //   return next(e)
  // }).catch(($, e, next) => { doError($, e, next); return next(e) });

  // on('ui.message', { element: 'delete-v8' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
  //   if ((e.data as { press?: boolean }).press === true) {
  //     const answer = await $.ui.ask('Are you sure you want to delete V8?', ['Delete', 'Cancel']).catch(() => undefined)
  //     if (answer !== 'Delete') return next(e)
  //     await $.process.run(['rm', '-rf', 'v8'])
  //       .then(({ exitCode, stderr }) => {
  //         if (exitCode === 0) $.ui.toast('v8 folder deleted')
  //         else $.ui.toast(`delete v8 failed: ${stderr.trim()}`)
  //       })
  //       .catch(err => doError($, err))
  //   }
  //   return next(e)
  // }).catch(($, e, next) => { doError($, e, next); return next(e) });

  // on('ui.message', { element: 'copy-band' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
  //   if ((e.data as { press?: boolean }).press === true) {
  //     const text = await footerText($)
  //     await $.ui.copy({ text, surface: e.surface })
  //       .then(result => { if (!result.isCopied) $.ui.toast(`copy failed: ${result.reason}`) })
  //       .catch(err => doError($, err))
  //   }
  //   return next(e)
  // }).catch(($, e, next) => { doError($, e, next); return next(e) });

  // on('ui.message', { element: 'prompt' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
  //   if ((e.data as { press?: boolean }).press === true) {
  //     await $.command.run({ command: 'prompt', args: '' })
  //       .catch(err => {
  //         doError($, err)
  //         $.ui.toast(`could not run /prompt: ${err instanceof Error ? err.message : String(err)}`)
  //       })
  //   }
  //   return next(e)
  // }).catch(($, e, next) => { doError($, e, next); return next(e) });

  // on('ui.message', { element: 'open-files' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
  //   if ((e.data as { press?: boolean }).press === true) {
  //     await $.command.run({ command: 'file-tree', args: '' })
  //       .catch(err => doError($, err))
  //   }
  //   return next(e)
  // }).catch(($, e, next) => { doError($, e, next); return next(e) });

  // on('ui.message', { element: 'toggle-santa' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
  //   if ((e.data as { press?: boolean }).press === true) {
  //     isSantaShown = !isSantaShown
  //     await $.command.run({ command: 'santa', args: isSantaShown ? 'show' : 'hide' })
  //       .catch(err => doError($, err))
  //     $.ui.invalidate('ui.render')
  //   }
  //   return next(e)
  // }).catch(($, e, next) => { doError($, e, next); return next(e) });

  // on('ui.message', { element: 'toggle-snow' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
  //   if ((e.data as { press?: boolean }).press === true) {
  //     isSnowShown = !isSnowShown
  //     await $.command.run({ command: 'snow', args: isSnowShown ? 'show' : 'hide' })
  //       .catch(err => doError($, err))
  //     $.ui.invalidate('ui.render')
  //   }
  //   return next(e)
  // }).catch(($, e, next) => { doError($, e, next); return next(e) });

  // on('ui.message', { element: 'toggle-logo' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
  //   if ((e.data as { press?: boolean }).press === true) {
  //     isLogoShown = !isLogoShown
  //     $.ui.invalidate('ui.render')
  //   }
  //   return next(e)
  // }).catch(($, e, next) => { doError($, e, next); return next(e) });

  // on('ui.message', { element: 'reext-migrate' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
  //   if ((e.data as { press?: boolean }).press === true) {
  //     await openWorkflowPanes($)
  //     await $.command.run({ command: 'reext-migrate', args: '' }).catch(err => doError($, err))
  //   }
  //   return next(e)
  // }).catch(($, e, next) => { doError($, e, next); return next(e) });

  // on('ui.message', { element: 'help' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
  //   if ((e.data as { press?: boolean }).press === true) {
  //     await $.ui.open({ id: HELP_PANE, title: 'About Sencha', focus: true, closeOnEscape: true }).catch(err => doError($, err))
  //   }
  //   return next(e)
  // }).catch(($, e, next) => { doError($, e, next); return next(e) });


}
