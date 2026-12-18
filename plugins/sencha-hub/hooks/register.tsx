import { atom, read, update } from 'claude-code'
import type { Register, EngineInterface } from 'claude-code'
import { versionString, doError, LOGO_SVG, LOGO_PNG } from '../common'
//import { commandCallit } from './commands/commandCallit'
//import { commandAsk } from './commands/commandAsk'
import { Header } from './components/header'
import { HELP_PANE, HELP_MARKDOWN, HELP_TEXT } from './helpers/help'
import { footerText, refresh } from './helpers/footer'
import { registeredCommands } from './helpers/commands'
import { loadSkillOptions } from './helpers/skills'
import { deleteV8 } from './helpers/actions'

async function test($: EngineInterface) {
  const answer = await $.ui.ask('Are you sure you want to test', ['Delete', 'Cancel']).catch(() => undefined)
  if (answer !== 'Delete') return
  await $.process.run(['rm', '-rf', 'v8'])
    .then(({ exitCode, stderr }) => {
      if (exitCode === 0) $.ui.toast('v8 folder deleted')
      else $.ui.toast(`delete v8 failed: ${stderr.trim()}`)
    })
}

const skillAtom = atom({ plugin: 'sencha-hub', key: 'skill' } as const, 'e')
let openHelpId = ''

export const register: Register = on => {

  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'sencha-hub', description: 'open the Sencha side pane' })
    //await $.command.register({ name: 'callit', description: 'call a tool' })
    //await $.command.register({ name: 'ask', description: 'ask example' })
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('command.run', { command: 'sencha-hub' }, async $ => $.command.run({ command: 'sencha-steps', args: '' })).catch(($, e, next) => { doError($, e, next); return next(e) });
  //on('command.run', { command: 'callit' }, async $ => commandCallit($)).catch(($, e, next) => { doError($, e, next); return next(e) });
  //on('command.run', { command: 'ask' }, async ($, e, next) => commandAsk($, e, next)).catch(($, e, next) => { doError($, e, next); return next(e) });

  // on('turn.complete', async ($, e, next) => {
  //   await refresh($)
  //   return next(e)
  // }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('ui.render', { component: 'Pane', requestId: HELP_PANE }, async ($, e, next) => {
    const { Box, Markdown } = $.ui.resolve(e)
    return (
      <Box flexDirection="column">
        <Markdown text={HELP_MARKDOWN} />
      </Box>
    )
  }).catch(($, e, next) => { doError($, e, next); return next(e) })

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
    // pressing an action button clears any open help text
    const closeHelp = () => {
      if (openHelpId === '') return
      openHelpId = ''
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
      ? <Button key={`help-${id}`} dimColor label="?" onPress={() => toggleHelp(id).catch(err => doError($, err))} />
      : null)
    // a control with its ? right beside it, with no gap, so the pair reads as one unit
    const withHelp = (id: string, control: any) => (
      <Box key={`pair-${id}`} flexDirection="row">
        {tip(id, control)}
        {helpButton(id)}
      </Box>
    )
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

    const beneath = await next(e)
    let marginBottom = 0;
    if (beneath.type !== 'engine') {
      marginBottom = 1
    }

    const current = (await read($, skillAtom)) ?? 'e';
    const skillOptions = await loadSkillOptions($);
    const commands = await registeredCommands($);
    const hasSteps = commands.has('sencha-steps');
    const hasTree = commands.has('sencha-tree');
    return (
      <Box flexDirection="column" marginLeft={0} marginTop={0} marginBottom={marginBottom}>
        <Box flexDirection="row">
          {header}
          <Box flexGrow={1} />
          <Box marginLeft={1}>
            {tip('about', <Button key="help" label="about" onPress={() => { closeHelp(); $.ui.open({ id: HELP_PANE, title: 'About Sencha', focus: true, closeOnEscape: true }).catch(err => doError($, err)) }} />)}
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
                  ...skillOptions,
                ]}
                value={current}
                autoFocus
                onSelect={(value: any, e: any) => {
                  update($, skillAtom, () => value)
                }}
              />
            </Box>
            {tip('run-skill', <Button key="run-skill" label="run skill" onPress={() => {
              closeHelp()
              current === 'e'
                ? $.ui.log('Select a skill first')
                : $.command.run({ command: current.replace(/^\//, ''), args: '' }).catch(err => doError($, err))
            }} />)}
            {helpButton('run-skill')}
          </Box>
        </Box>
        <Box flexDirection="row" gap={0.5} marginLeft={0} marginTop={rowMarginTop} marginRight={0} marginBottom={0}>
          {hasSteps && withHelp('steps', <Button key="open-sencha" label="Steps" onPress={() => { closeHelp(); $.command.run({ command: 'sencha-steps', args: '' }).catch(err => doError($, err)) }} />)}
          {hasTree && withHelp('tree', <Button key="sencha-tree" label="Tree" onPress={() => { closeHelp(); $.command.run({ command: 'sencha-tree', args: '' }).catch(err => doError($, err)) }} />)}
          {withHelp('delete-v8', <Button key="delete-v8" label="delete v8 folder" onPress={() => { closeHelp(); deleteV8($).catch(err => doError($, err)) }} />)}
          {withHelp('test', <Button key="test" label="test" onPress={() => { closeHelp(); test($).catch(err => doError($, err)) }} />)}
          <Box flexGrow={1}></Box>
          <Text size="caption" color="#fb923c" dimColor>{footer}</Text>
        </Box>
        {/* VS Code: one line is always reserved for the help text, so the panel does not grow when a ? is clicked */}
        {e.surface === 'vscode'
          ? <Box marginTop={0.5} height={1}><Text size="caption" color="#fb923c">{openHelp !== '' && HELP_TEXT[openHelp] !== undefined ? HELP_TEXT[openHelp] : ''}</Text></Box>
          : openHelp !== '' && HELP_TEXT[openHelp] !== undefined
            ? <Box marginTop={0.5}><Text size="caption" color="#fb923c">{HELP_TEXT[openHelp]}</Text></Box>
            : null}
        {beneath}
      </Box>
    )
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

}
