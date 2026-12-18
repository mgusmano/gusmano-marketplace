import { atom, read, update } from 'claude-code'
import type { Register, EngineInterface } from 'claude-code'
import { doError } from '../common'
//import { commandCallit } from './commands/commandCallit'
//import { commandAsk } from './commands/commandAsk'
import { buildHeader } from './helpers/header'
import { HELP_PANE, HELP_MARKDOWN, HELP_TEXT } from './helpers/help'
import { footerText, refresh } from './helpers/footer'
import { registeredCommands } from './helpers/commands'
import { loadSkillOptions } from './helpers/skills'
import { deleteV8 } from './helpers/actions'

let nextCardId = 0
const awayCards = new Set<string>()

async function test($: EngineInterface) {
 // const id = `${CARD}-${++nextCardId}`
 // await $.ui.place({ id })

   const usage = await $.session.usage({ breakdown: 'summary' })

  // $.ui.log(`usage: ${JSON.stringify(usage).length}`)

   usageText = '```json\n' + JSON.stringify(usage, null, 2) + '\n```'
   $.ui.invalidate('ui.render')
   $.ui.open({ id: USAGE_PANE, title: 'Usage', focus: true, closeOnEscape: true }).catch(err => doError($, err))

}

const skillAtom = atom({ plugin: 'sencha-hub', key: 'skill' } as const, 'e')
let openHelpId = ''
let usageText = ''

const PLUGIN = 'sencha-hub'
const CARD = 'sencha-card'
// the usage pane, opened from the test button
const USAGE_PANE = 'sencha-usage'
// the feedback side pane, opened from the Test Two button
const FEEDBACK_PANE = 'sencha-feedback'
const FEEDBACK_PANE_ID = 'side-pane'
const AGENT_HOST_URL = 'https://ai-hub.gusmano.workers.dev/api/log'

// type CardElements = Pick<
//   ReturnType<EngineInterface['ui']['resolve']>,
//   'Box' | 'Text' | 'Button'
// >;

function putCardAway($: EngineInterface, id: string): void {
  awayCards.add(id)
  $.ui.invalidate('ui.render')
}

const cardTexts = new Map<string, string>()
const sendingCards = new Set<string>()
const cardStatuses = new Map<string, string>()

async function sendToAgentHost($: EngineInterface, id: string, text: string): Promise<void> {
  if (!AGENT_HOST_URL) {
    $.ui.log('Agent host URL is not set')
    return
  }
  sendingCards.add(id)
  cardStatuses.delete(id)
  $.ui.invalidate('ui.render')
  try {
    const res = await $.http.fetch(AGENT_HOST_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    })
    cardStatuses.set(id, res.status === 201 ? 'successfully sent' : res.text)
    //$.ui.log(`Agent host responded ${res.status}`)
  } catch (err) {
    cardStatuses.set(id, `Send failed: ${err instanceof Error ? err.message : String(err)}`)
    doError($, err)
  } finally {
    sendingCards.delete(id)
    $.ui.invalidate('ui.render')
  }
}

// the feedback form: shared by the card and the side pane; each keeps its own text and status by id
function feedbackForm($: EngineInterface, e: any, id: string) {
  let { Box, Text, Input, Button, Progress } = $.ui.resolve(e);
  return (
    <Box flexDirection="column" width={'100%'} >
      <Text>Give us your feedback.</Text>
      <Box width={70} borderStyle="round">
        <Input
          key={`agent-text-${id}`}
          label="Feedback:"
          placeholder="feedback to send"
          rows={4}
          columns={15}
          value={cardTexts.get(id) ?? ''}
          onInput={(value: string) => {
            cardTexts.set(id, value)
          }}
          onSubmit={(value: string) => {
            cardTexts.set(id, `${value}\n`)
            $.ui.invalidate('ui.render')
          }}
        />
      </Box>
      <Button
        key="post-agent-host"
        label="Send"
        onPress={() => {
          sendToAgentHost($, id, cardTexts.get(id) ?? '').catch(err => doError($, err))
        }}
      />
      <Box key={`agent-status-${id}`} minHeight={1}>
        {sendingCards.has(id)
          ? <Progress key="post-agent-host-progress" label="Waiting for agent host..." />
          : cardStatuses.has(id)
            ? <Text>{cardStatuses.get(id)}</Text>
            : null}
      </Box>
    </Box>
  )
}

async function card($: EngineInterface, e: any, id: string) {
  let { Box, Text, Button } = $.ui.resolve(e);
  const { header } = await buildHeader($, e)
  return (
    <Box flexDirection="column" borderStyle="round" paddingX={1} gap="md">
      <Box flexDirection="row">
        {header}
        <Box flexGrow={1} />
        <Button
          key="close-card"
          label="Close"
          role="dismiss"
          onPress={() => putCardAway($, id)}
        />
      </Box>
      {feedbackForm($, e, id)}
    </Box>
  )
}

export const register: Register = on => {

  // // Every block of the model's reply comes through here once, as text, before it is stored.
  // on('session.append', { door: 'response' }, async ($, e, next) => {
  //   const said = e.message.content.some(
  //     block => block.type === 'text' && typeof block.text === 'string' && WORD.test(block.text),
  //   )

  //   if (said && (await goesOffByItself($))) {
  //     await fireworks($)
  //   }

  //   return next(e)
  // })

  on('ui.render', { component: 'Placed' }, async ($, e, next) => {
    const id = e.props.id
    if (e.props.plugin !== PLUGIN || !id.startsWith(`${CARD}-`) || awayCards.has(id)) {
      return next(e)
    }
    return card($, e, id)
  })

  on('session.start', async ($, e, next) => {
    // const id = `${CARD}-${++nextCardId}`
    // await $.ui.place({ id })
    await $.command.register({ name: 'sencha-hub', description: 'open the Sencha side pane' })
    //await $.command.register({ name: 'callit', description: 'call a tool' })
    //await $.command.register({ name: 'ask', description: 'ask example' })
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('command.run', { command: 'sencha-hub' }, async $ => $.command.run({ command: 'sencha-steps', args: '' })).catch(($, e, next) => { doError($, e, next); return next(e) });
  //on('command.run', { command: 'callit' }, async $ => commandCallit($)).catch(($, e, next) => { doError($, e, next); return next(e) });
  //on('command.run', { command: 'ask' }, async ($, e, next) => commandAsk($, e, next)).catch(($, e, next) => { doError($, e, next); return next(e) });
  on('turn.complete', async ($, e, next) => {
    await refresh($)
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('ui.render', { component: 'Pane', requestId: HELP_PANE }, async ($, e, next) => {
    const { Box, Markdown } = $.ui.resolve(e)
    return (
      <Box flexDirection="column">
        <Markdown text={HELP_MARKDOWN} />
      </Box>
    )
  }).catch(($, e, next) => { doError($, e, next); return next(e) })

  on('ui.render', { component: 'Pane', requestId: USAGE_PANE }, async ($, e, next) => {
    const { Box, Markdown } = $.ui.resolve(e)
    return (
      <Box flexDirection="column" paddingX={1}>
        <Markdown text={usageText || 'No usage data yet. Press test.'} />
      </Box>
    )
  }).catch(($, e, next) => { doError($, e, next); return next(e) })

  on('ui.render', { component: 'Pane', requestId: FEEDBACK_PANE }, async ($, e, next) => {
    const { Box } = $.ui.resolve(e)
    const { header } = await buildHeader($, e)
    return (
      <Box flexDirection="column" paddingX={1} gap="md">
        <Box flexDirection="row">
          {header}
        </Box>
        {feedbackForm($, e, FEEDBACK_PANE_ID)}
      </Box>
    )
  }).catch(($, e, next) => { doError($, e, next); return next(e) })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const footer = await footerText($)
    const ui = $.ui.resolve(e);
    const { Box, Text, Select } = ui;
    const { Button } = ui as { Button?: any }
    const openHelp = openHelpId
    const toggleHelp = async (id: string) => {
      openHelpId = openHelpId === id ? '' : id
      $.ui.invalidate('ui.render')
    }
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

    const { header, rowMarginTop, rowMarginBottom } = await buildHeader($, e)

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
          {withHelp('test', <Button key="test" label="test" onPress={() => {
            closeHelp();
            test($).catch(err => doError($, err))
          }} />)}
          {withHelp('test-two', <Button key="test-two" label="Feedback" onPress={() => {
            closeHelp();
            $.ui.open({ id: FEEDBACK_PANE, title: 'Feedback', focus: true, closeOnEscape: true }).catch(err => doError($, err))
          }} />)}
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

  on('ui.render', { component: 'AgentRow' }, async ($, e, next) => {
    $.ui.log(`AgentRow`)
    const body = 'mjg hello'; //renderRow(e.props, descWidth, columns, clr, now)
    return next({ ...e, props: { ...e.props, body } })
  })

}
