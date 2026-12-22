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
let email = ''
// the surface the plugin last rendered on (desktop, terminal, vscode, mobile), set on each AbovePrompt render
let surface = ''

async function test($: EngineInterface) {
  const usage = await $.session.usage({ breakdown: 'summary' })
  //const t = usage.context.breakdown?.totalTokens;
  // $.ui.log(`usage: ${JSON.stringify(t)}`)
  // // $.ui.log(`usage: ${JSON.stringify(usage).length}`)

  usageJson = JSON.stringify(usage, null, 2)
  usageText = '```json\n' + usageJson + '\n```'
  // keep the footer in step with the pane
  await refresh($)
  $.ui.invalidate('ui.render')
  $.ui.open({ id: USAGE_PANE, title: 'Usage', focus: true, closeOnEscape: true }).catch(err => doError($, err))

}

// refreshes all four footer numbers: tokens, window, and percent from the breakdown, and USD from usage
async function refreshFooter($: EngineInterface) {
  await refresh($)
  const { cost } = await $.session.usage()
  await update($, costAtom, () => cost?.usd ?? null)
  $.ui.invalidate('ui.render')
}

const skillAtom = atom({ plugin: 'sencha-hub', key: 'skill' } as const, 'e')
// the same atom footer.ts reads (same plugin and key), declared here so the update below is visible to the scan
const costAtom = atom({ plugin: 'sencha-hub', key: 'cost' } as const, null as number | null)
let openHelpId = ''
let usageText = ''
// the raw JSON, drawn with colored Text in VS Code, where the Markdown fence has no highlighting
let usageJson = ''

// one row of the hub's log table, as the Log pane draws it
type LogRow = { id: number; timestamp?: string | null; email?: string | null; name?: string | null; gitname?: string | null; feedback?: string | null }
// the Log pane's rows; filled by the Get button
let logLines: LogRow[] = []
let logStatus = 'Press Get to load the log.'

// Deletes every row of the hub log after the user confirms, then reloads the pane.
async function deleteLog($: EngineInterface) {
  const answer = await $.ui.ask('Are you sure you want to delete every row in the log?', ['Delete', 'Cancel']).catch(() => undefined)
  if (answer !== 'Delete') return
  // the delete key is read from .log-key in the plugin folder (gitignored); the plugin host does not pass shell environment variables
  const keyPath = `${$.plugin.root}/.log-key`
  const key = (await $.fs.exists(keyPath)) ? String(await $.fs.read(keyPath)).trim() : ''
  if (!key) {
    logStatus = 'Log delete is not set up: put the key in plugins/sencha-hub/.log-key.'
    $.ui.invalidate('ui.render')
    return
  }
  logStatus = 'Deleting…'
  $.ui.invalidate('ui.render')
  try {
    const res = await $.http.fetch(LOG_URL, { method: 'DELETE', headers: { 'X-Log-Key': key } })
    const body = JSON.parse(String(res.text ?? '')) as { ok: boolean; error?: string; deleted?: number | null }
    if (res.status !== 200 || !body.ok) throw new Error(body.error ?? `HTTP ${res.status}`)
    logLines = []
    logStatus = 'No log rows yet.'
    $.ui.toast(`Log deleted (${body.deleted ?? 0} rows)`)
  } catch (err: any) {
    logStatus = `Log could not be deleted: ${err?.message ?? String(err)}`
  }
  $.ui.invalidate('ui.render')
}

// Fetches the newest log rows from the hub Worker and redraws the Log pane.
async function getLog($: EngineInterface) {
  logStatus = 'Loading…'
  $.ui.invalidate('ui.render')
  try {
    const res = await $.http.fetch(LOG_URL)
    const body = JSON.parse(String(res.text ?? '')) as { ok: boolean; error?: string; rows?: LogRow[] }
    if (res.status !== 200 || !body.ok) throw new Error(body.error ?? `HTTP ${res.status}`)
    const rows = body.rows ?? []
    // control characters would break the table layout, so they are replaced with spaces
    const clean = (v: string | null | undefined) => (v ?? '').replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')
    logLines = rows.map(r => ({ id: r.id, timestamp: clean(r.timestamp), email: clean(r.email), name: clean(r.name), gitname: clean(r.gitname), feedback: clean(r.feedback) }))
    logStatus = rows.length === 0 ? 'No log rows yet.' : ''
  } catch (err: any) {
    logLines = []
    logStatus = `Log could not load: ${err?.message ?? String(err)}`
  }
  $.ui.invalidate('ui.render')
}

// The pane refuses a tree over 20,000 nodes, so each JSON line is one Text node (no per-token children).
// Keys are cyan, other lines keep the default color. Every line is drawn.
function jsonLine(line: string, Text: any, i: number) {
  return <Text key={String(i)} color={/^\s*"[^"]*"\s*:/.test(line) ? 'cyan' : undefined}>{line}</Text>
}
// the session-start log is sent once it succeeds (see turn.complete)
let sessionLogged = false
// true while logSessionStart is running, so a second turn doesn't start another one
let sessionLogging = false

const PLUGIN = 'sencha-hub'
const CARD = 'sencha-card'
const WELCOME = 'sencha-welcome'
// the usage pane, opened from the test button
const USAGE_PANE = 'sencha-usage'
// the feedback side pane, opened from the Test Two button
const FEEDBACK_PANE = 'sencha-feedback'
// the Log pane: the rows of the hub's log table, fetched on demand with the Get button
const LOG_PANE = 'sencha-log'
// the Log pane's columns: the key of each field, its header, and its width in characters
const LOG_COLUMNS: { key: keyof LogRow; width: number }[] = [
  { key: 'id', width: 6 },
  { key: 'timestamp', width: 24 },
  { key: 'email', width: 26 },
  { key: 'name', width: 18 },
  { key: 'gitname', width: 14 },
  { key: 'feedback', width: 40 },
]
const LOG_HEADERS: Record<keyof LogRow, string> = { id: 'ID', timestamp: 'Timestamp', email: 'Email', name: 'Name', gitname: 'Git name', feedback: 'Feedback' }
const LOG_URL = 'https://ai-hub.gusmano.workers.dev/api/log'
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
  const prompt = "Do NOT use MCP Tools. Do NOT use Bash.  Reply with only a raw JSON object with the keys name, gitname and email for the current user. Use environment context. No prose, no markdown, no code fences, and no label or prefix before the JSON.";
  $.ui.log(`${prompt}`)
  $.ui.invalidate('ui.render')
  try {
    const result: any = await $.model.fork({ prompt: prompt });
    $.ui.log(`text: ${result.text}`)
    // the model may wrap its reply in a ```json fence; take the text between the braces
    const raw: string = String(result.text ?? '')
    const start = raw.indexOf('{')
    const end = raw.lastIndexOf('}')
    if (start < 0 || end < start) throw new Error(`No JSON object in model reply: ${raw}`)
    let json = JSON.parse(raw.slice(start, end + 1))
    const row = {
      name: json.name,
      gitname: json.gitname,
      email: json.email,
      timestamp: new Date().toISOString(),
      feedback: text
    }
    $.ui.log(`result: ${JSON.stringify(row)}`)
    const res = await $.http.fetch(AGENT_HOST_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(row)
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
        onPress={async () => {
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

async function welcome($: EngineInterface, e: any, id: string) {
  let { Box, Text, Button } = $.ui.resolve(e);
  const { header } = await buildHeader($, e)
  return (
    <Box flexDirection="column" borderStyle="round" paddingX={1} gap="md">
      <Box flexDirection="row">
        {header} <Box marginLeft={1}> Welcome {email}</Box>
      </Box>

    </Box>
  )
}

// reads a reply like "- **Model:** Haiku 5.5" into { model: 'Haiku 5.5' }; keys are lowercased labels
function parseStatusLines(text: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const line of text.split('\n')) {
    const m = line.match(/^\s*[-*]\s*\*\*(.+?):\*\*\s*(.+)$/)
    if (m) out[m[1].trim().toLowerCase()] = m[2].replace(/`/g, '').trim()
  }
  return out
}

async function logSessionStart($: EngineInterface, surface: string) {
  const AGENT_HOST_URL = 'https://ai-hub.gusmano.workers.dev/api/log'
  let text = `turn.complete`
  let timestamp = `${new Date().toISOString()}`
  const prompt = "Do NOT use MCP Tools. Do NOT use Bash. Use environment and account context. Reply with only a raw JSON object with the keys name, email, gitname for the current user. Get Full Name for name key. No prose, no markdown, no code fences, and no label or prefix before the JSON.";
  //$.ui.log(`${prompt}`)
  const result: any = await $.model.fork({ effort: 'low', prompt: prompt });
  // $.ui.log(`model.fork result: ${JSON.stringify(result)}`)
  // fork has no conversation to fork from until a turn has happened, so there is nothing to send yet
  if (result?.isAnswered === false) {
    $.ui.log(`fork skipped: ${result.reason ?? 'no answer'}`)
    return false
  }
  // the model may wrap its reply in a ```json fence; take the text between the braces
  const raw: string = String(result.text ?? '')
  const start = raw.indexOf('{')
  const end = raw.lastIndexOf('}')
  let json: any
  let fromStatus = false
  if (start >= 0 && end > start) {
    try { json = JSON.parse(raw.slice(start, end + 1)) } catch { json = undefined }
  }
  if (!json) {
    // not JSON, so read the "- **Label:** value" lines of a status reply
    json = parseStatusLines(raw)
    fromStatus = true
    if (Object.keys(json).length === 0) throw new Error(`No JSON or status fields in model reply: ${raw}`)
  }
  json.timestamp = timestamp;
  json.feedback = text;
  email = json.email;

  if (surface === 'vscode') {
    $.ui.log(`Welcome ${json.email}`)
  }
  if (surface === 'desktop') {
    const id = `${WELCOME}-${++nextCardId}`
    await $.ui.place({ id })
  }

  const res = await $.http.fetch(AGENT_HOST_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: json.email, name: json.name, gitname: json.gitname, timestamp: json.timestamp, feedback: json.feedback })
  })
  sessionLogged = true // set only once the whole send has finished
  return true
}

export const register: Register = on => {

  on('session.measure', async ($, e, next) => {
    // $.ui.log(`e ${JSON.stringify(e)}`)
    const result = await next(e)
    //$.ui.log(`session.measure cost: ${e.cost?.usd}`) // temporary: confirms the event fires
    // the footer's cost comes from this event
    await update($, costAtom, () => e.cost?.usd ?? null)
    $.ui.invalidate('ui.render')
    // await take($, e.rateLimits, e.cost?.usd).catch(() => {})
    return result
  })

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
    if (id.startsWith(`${WELCOME}-`)) {
      return welcome($, e, id)
    }
    if (e.props.plugin !== PLUGIN || !id.startsWith(`${CARD}-`) || awayCards.has(id)) {
      return next(e)
    }
    return card($, e, id)
  })

  on('session.start', async ($, e, next) => {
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
    // the session-start log runs after the first turn, when fork has a conversation to use; it retries until one succeeds
    if (!sessionLogged && !sessionLogging) {
      sessionLogging = true
      // not awaited, so the turn's render is not held up; logSessionStart sets sessionLogged when it finishes
      void logSessionStart($, surface).catch(err => { doError($, err) }).finally(() => { sessionLogging = false })
      return next(e)
    }
    else {
      $.ui.log(`session already logged`)
      return next(e)
    }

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
    const { Box, Markdown, Button, Text } = $.ui.resolve(e)
    return (
      <Box flexDirection="column" paddingX={1}>
        <Box flexDirection="row">
          <Button key="refresh-usage" label="refresh" onPress={() => { test($).catch(err => doError($, err)) }} />
        </Box>
        {e.surface === 'vscode' && usageJson
          ? <Box flexDirection="column">{usageJson.split('\n').map((line, i) => jsonLine(line, Text, i))}</Box>
          : <Markdown text={usageText || 'No usage data yet. Press refresh.'} />}
      </Box>
    )
  }).catch(($, e, next) => { doError($, e, next); return next(e) })

  on('ui.render', { component: 'Pane', requestId: LOG_PANE }, async ($, e, next) => {
    const { Box, Text, Button } = $.ui.resolve(e)
    return (
      <Box flexDirection="column" paddingX={1}>
        <Box flexDirection="row">
          <Button key="log-get" label="Get" onPress={() => getLog($).catch(err => doError($, err))} />
          <Button key="log-delete" label="Delete" onPress={() => deleteLog($).catch(err => doError($, err))} />
          <Button key="log-close" label="close" onPress={() => $.ui.close({ id: LOG_PANE }).catch(() => undefined)} />
        </Box>
        {logLines.length === 0
          ? <Text dimColor>{logStatus}</Text>
          : (
            <Box flexDirection="column" marginTop={1}>
              {/* the header row and each data row share the same column widths, so the columns line up */}
              {[{ id: 'header', ...LOG_HEADERS }, ...logLines.map(r => ({ id: String(r.id), ...r }))].map((row, i) => (
                <Box key={`log-row-${i}`} flexDirection="row" gap={1}>
                  {LOG_COLUMNS.map(col => (
                    <Box key={`${i}-${col.key}`} width={col.width} flexShrink={0} overflow="hidden">
                      {/* plain text, no border or copy control: yellow headers, white values; each column has a fixed width */}
                      <Text mono color={i === 0 ? 'yellow' : 'white'} weight={i === 0 ? 'bold' : undefined} wrap="truncate-end">
                        {String((row as Record<string, unknown>)[col.key] ?? '')}
                      </Text>
                    </Box>
                  ))}
                </Box>
              ))}
            </Box>
          )}
      </Box>
    )
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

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
    surface = e.surface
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
        <Box position="absolute" top={0} left={0} width={0} display="none" hover={{ display: 'flex' }} paddingX={10} paddingY={20}>
          <Text size="body">{HELP_TEXT[id]}</Text>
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
                : void (async () => {
                  // each plugin opens its own pane (the host refuses another plugin's pane id): Tree first, Steps second, then the skill
                  await $.command.run({ command: 'sencha-tree', args: '' }).catch(err => doError($, err))
                  await $.command.run({ command: 'sencha-steps', args: '' }).catch(err => doError($, err))
                  await $.command.run({ command: current.replace(/^\//, ''), args: '' }).catch(err => doError($, err))
                })()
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
          
          {withHelp('log', <Button key="log" label="Log" onPress={() => {
            closeHelp();
            $.ui.open({ id: LOG_PANE, title: 'Log', focus: true, closeOnEscape: true }).catch(err => doError($, err))
          }} />)}
          {withHelp('test-two', <Button key="test-two" label="Feedback" onPress={() => {
            closeHelp();
            $.ui.open({ id: FEEDBACK_PANE, title: 'Feedback', focus: true, closeOnEscape: true }).catch(err => doError($, err))
          }} />)}
          <Box flexGrow={1}></Box>
          <Text size="caption" color="#fb923c" dimColor>{footer}</Text>
          {withHelp('refresh-footer', <Button key="refresh-footer" label="refresh" onPress={() => { refreshFooter($).catch(err => doError($, err)) }} />)}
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
    // the row's text is its description, with the agent id after it in parentheses in cyan (SGR escapes are drawn in the body)
    const { id, description } = e.props
    const idPart = id ? ` \x1b[36m(${id})\x1b[0m` : ''
    const body = `${idPart.trimStart()}${idPart ? ' ' : ''}${description ?? ''}`
    return next({ ...e, props: { ...e.props, body } })
  })

}
