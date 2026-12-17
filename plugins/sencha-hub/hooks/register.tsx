import { atom, read, update } from 'claude-code'
import type { Register, EngineInterface } from 'claude-code'
import { versionString, doError, LOGO_SVG, LOGO_PNG } from '../common'
import { commandCallit } from './commands/commandCallit'
import { commandAsk } from './commands/commandAsk'
import { Header } from './components/header'
import { HELP_PANE, HELP_MARKDOWN } from './helpers/help'

const percentAtom = atom({ plugin: 'sencha-hub', key: 'percent' } as const, null)
const tokensAtom = atom({ plugin: 'sencha-hub', key: 'tokens' } as const, null)
const windowAtom = atom({ plugin: 'sencha-hub', key: 'window' } as const, null)
const costAtom = atom({ plugin: 'sencha-hub', key: 'cost' } as const, null)
const skillAtom = atom({ plugin: 'sencha-hub', key: 'skill' } as const, 'e')
let openHelpId = ''

const HELP_TEXT: Record<string, string> = {
  'about': 'About Sencha: what the Sencha Hub is and the tools it puts in the prompt row.',
  'run-skill': 'Runs the skill picked in the list. Pick a skill first.',
  'steps': "Opens the Steps pane: each turn's prompts, tool calls, subagents and timings.",
  'tree': "Opens the project's file tree pane.",
}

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

// names of the commands registered right now; a plugin that is not installed registers none of its commands
const registeredCommands = async ($: EngineInterface): Promise<Set<string>> => {
  try {
    const rows = (await $.command.list()) as unknown[]
    const names = rows.map(row => typeof row === 'string' ? row : (row as { name?: unknown })?.name)
    return new Set(names.filter((name): name is string => typeof name === 'string'))
  } catch {
    return new Set()
  }
}

// deletes the v8 folder after the user confirms; the result shows as a toast
const deleteV8 = async ($: EngineInterface) => {
  const answer = await $.ui.ask('Are you sure you want to delete V8?', ['Delete', 'Cancel']).catch(() => undefined)
  if (answer !== 'Delete') return
  await $.process.run(['rm', '-rf', 'v8'])
    .then(({ exitCode, stderr }) => {
      if (exitCode === 0) $.ui.toast('v8 folder deleted')
      else $.ui.toast(`delete v8 failed: ${stderr.trim()}`)
    })
}

export const register: Register = on => {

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
    const openHelp = openHelpId
    const toggleHelp = async (id: string) => {
      openHelpId = openHelpId === id ? '' : id
      $.ui.invalidate('ui.render')
    }
    // a control with a tooltip: a small card floating above it, hidden until the pointer is over the control
    const tip = (id: string, control: any) => (
      <Box key={`tip-${id}`} flexDirection="row">
        {control}
        <Box position="absolute" top={-3} left={0} width={48} display="none" hover={{ display: 'flex' }} borderStyle="round" paddingX={1}>
          <Text size="caption">{HELP_TEXT[id]}</Text>
        </Box>
      </Box>
    )
    // the ? toggles are for VS Code, where a hover can't show a card; the desktop shows the hover card instead
    const helpButton = (id: string) => (e.surface === 'vscode'
      ? <Button key={`help-${id}`} label="?" onPress={() => toggleHelp(id).catch(err => doError($, err))} />
      : null)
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
    const commands = await registeredCommands($);
    const hasSteps = commands.has('sencha-steps');
    const hasTree = commands.has('sencha-tree');
    return (
      <Box flexDirection="column" marginLeft={0} marginTop={0} marginBottom={marginBottom}>
        <Box flexDirection="row">
          {header}
          <Box flexGrow={1} />
          <Box marginLeft={1}>
            {tip('about', <Button key="help" label="about" onPress={() => $.ui.open({ id: HELP_PANE, title: 'About Sencha', focus: true, closeOnEscape: true }).catch(err => doError($, err))} />)}
            {helpButton('about')}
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
            {tip('run-skill', <Button key="run-skill" label="run skill" onPress={() => {
              current === 'e'
                ? $.ui.log('Select a skill first')
                : $.command.run({ command: current.replace(/^\//, ''), args: '' }).catch(err => doError($, err))
            }} />)}
            {helpButton('run-skill')}
          </Box>
        </Box>
        <Box flexDirection="row" gap={0.5} marginLeft={0} marginTop={rowMarginTop} marginRight={0} marginBottom={0}>
          {hasSteps && tip('steps', <Button key="open-sencha" label="Steps" onPress={() => $.command.run({ command: 'sencha-steps', args: '' }).catch(err => doError($, err))} />)}
          {hasSteps && helpButton('steps')}
          {hasTree && tip('tree', <Button key="sencha-tree" label="Tree" onPress={() => $.command.run({ command: 'sencha-tree', args: '' }).catch(err => doError($, err))} />)}
          <Button key="delete-v8" label="delete v8 folder" onPress={() => deleteV8($).catch(err => doError($, err))} />
          {hasTree && helpButton('tree')}
          <Box flexGrow={1}></Box>
          <Text size="caption" color="#fb923c" dimColor>{footer}</Text>
        </Box>
        {openHelp !== '' && HELP_TEXT[openHelp] !== undefined
          ? <Box marginTop={0.5}><Text size="caption" color="#fb923c">{HELP_TEXT[openHelp]}</Text></Box>
          : null}
        {beneath}
      </Box>
    )
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('ui.render', { component: 'Pane', requestId: HELP_PANE }, async ($, e, next) => {
    const { Box, Markdown } = $.ui.resolve(e)
    return (
      <Box flexDirection="column">
        <Markdown text={HELP_MARKDOWN} />
      </Box>
    )
  }).catch(($, e, next) => { doError($, e, next); return next(e) })

}
