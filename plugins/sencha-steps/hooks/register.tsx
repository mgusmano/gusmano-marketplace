import { atom, read, update } from 'claude-code'
import type { Register, UiLogOptions, UiLogSink } from 'claude-code'
// the Steps pane's own tooltips switch (its "? on" button). Steps owns this atom, so only Steps writes it.
const tooltipsAtom = atom({ plugin: 'sencha-steps', key: 'tooltips' } as const, true as boolean)
// the email of the account signed in from sencha-hub's Login pane ('' when signed out): read only, never written here
const loginAtom = atom({ plugin: 'sencha-hub', key: 'login' } as const, '' as string)
import {
  clearAll,
  appendLines,
  startProgress,
  progressCursor,
  progressFinished,
  relativeTo,
  PANE
} from './helpers'
import { versionString, doError, LOGO_SVG, LOGO_PNG } from '../common'
import { commandSteps } from './commands/commandSteps'
//import type { ExpanderProps } from './components/ExpanderTypes'
import { Header } from './components/header'
import { Steps } from './components/steps'
import {
  sections, expanderProps, scrollSection, writeExpanderFile, expandAll, collapseAll, toggleSection, toggleIds, toggleFold, addItem, addSection,
  addItemToLatestSection, setSectionStatus, runTests, setSessionTag, linkSpawn, RAW_ROW, accordionOn, toggleAccordion,
} from './helpers/sections'

// The row of Test, Add Section and Add Item to Latest Section: shown until the "T" button hides it.
let toolsOpen = false
// the control whose ? is open on VS Code, where a hover card cannot show ('' for none)
let openTipId = ''

// short hover and tap text for the Steps pane's controls, keyed by control (as the hub's HELP_TEXT is)
const HELP_TEXT: Record<string, string> = {
  'bottom': 'Scrolls this pane to its last step.',
  'export': "Writes every step, with its ids and raw data, to an HTML file in this session's folder.",
  'accordion': 'When on, opening a step closes the others.',
  'toggle': 'Opens every step and its ids and raw data, or closes them all.',
  'tips': 'Shows a card for each button when hovered. On VS Code, a ? beside each button opens it instead.',
  'tools': 'Shows or hides the Test, Add Section and Add Item row.',
  'clear': 'Clears every step from this pane and its saved file.',
  'close': 'Closes this pane.',
  'test': 'Adds a test run of sections and items to this pane.',
  'add-section': 'Adds an empty step to this pane.',
  'add-item-latest': 'Adds an item to the latest step.',
}
function toggleTools($: any) {
  toolsOpen = !toolsOpen
  $.ui.invalidate('ui.render')
}

// Everything a step receives, as JSON lines under the step's Raw expander: the event, or a tool's result when given.
async function addRaw($: any, value: unknown) {
  let json: string
  try { json = JSON.stringify(value, null, 2) ?? String(value) } catch { json = String(value) }
  for (const line of json.split('\n')) await addItemToLatestSection($, line, undefined, undefined, RAW_ROW)
}

export const register: Register = on => {
  let startedAt = 0
  let sessionCwd = ''
  let sessionId = ''
  let startedSession = ''

  on('session.start', async ($, e, next) => {
    sessionCwd = e.cwd
    sessionId = await $.session.id()
    // a repeated session.start for the same session adds nothing: no second section, no second time line
    if (sessionId === startedSession) return next(e)
    startedSession = sessionId
    setSessionTag(sessionId)
    await $.command.register({ name: 'sencha-steps', description: 'open the Sencha Steps side pane' })
    // the time is made here, not received, so it goes on the session's header line
    await addSection($, 'session.start', `cwd: ${e.cwd} · at: ${new Date().toLocaleString()}`)
    await addRaw($, e)
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('agent.spawn', async ($, e, next) => {
    const res = await next(e)
    if ('agentId' in res && res.agentId !== undefined) linkSpawn($, e.tool_use_id, res.agentId)
    return res
  })

  on('ui.close', async ($, e, next) => {
    await addSection($, 'ui.close', JSON.stringify(e))
    await addRaw($, e)
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('session.end', async ($, e, next) => {
    if (e.reason === 'clear') {
      $.ui.invalidate('ui.render')
      return next(e)
    }
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('command.run', { command: 'sencha-steps' }, async $ => commandSteps($)).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('prompt.submit', async ($, e, next) => {
    // the rows are added only once the prompt enters: a prompt another hook drops (such as one blocked for sign-in) leaves none
    const result = await next(e)
    if ((result as { drop?: string }).drop !== undefined) return result
    // e.agentId is set when the prompt runs in a subagent's loop; the section shows it in parentheses
    await addSection($, 'prompt.submit', e.text, undefined, { agent: (e as { agentId?: string }).agentId })
    await addRaw($, e)
    return result
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  // the turn each loop is in (key: the subagent's id, '' for the main loop), from its turn.start to its turn.complete.
  // A tool call's event carries no turn id, so its section takes the id from here.
  const turnOfLoop = new Map<string, string>()

  on('turn.start', async ($, e, next) => {
    //$.ui.log(`turn.start ${JSON.stringify(e)}`)
    let hasCommandMessage = false
    let isExtjsPrompt = false
    let isReExtPrompt = false
    const begin = e.text.indexOf('<command-message>')
    const end = e.text.indexOf('</command-message>')
    hasCommandMessage = begin >= 0 && end > begin
    const inner = hasCommandMessage ? e.text.slice(begin + 17, end).trim() : ''
    isExtjsPrompt = inner.startsWith('extjs')
    isReExtPrompt = inner.startsWith('reext')
    const parts: string[] = []
    if (hasCommandMessage) parts.push(`command: ${inner.slice(0, 60)}`)
    if (isExtjsPrompt || isReExtPrompt) parts.push(`isExtjsProject: ${String(isExtjsPrompt)} · isReExtPrompt: ${String(isReExtPrompt)}`)
    let message = parts.join(' · ')
    try {
      let surfaces = await $.session.surfaces()
      if (surfaces.length === 0) {
        message = 'no surfaces'
      }
      else {
        message = JSON.stringify(surfaces)
      }
    }
    catch (error: any) {
      message = error.toString()
    }
    const turnId = (e as { turnId?: string }).turnId
    if (turnId) turnOfLoop.set(e.agentId ?? '', turnId)
    await addSection($, 'turn.start', message, undefined, { agent: e.agentId, turnId })
    await addRaw($, e)
    // open the pane for this turn, so it shows even when the slash command cannot run mid-turn. Not awaited: the
    // open may never settle, and the turn must not wait on it. The host accepts focus only as true or left out.
    // only when the prompt has a <command-message>…</command-message> tag whose text starts with "sencha-hub:"
    // (compared without case, since the commands are written lowercase)
    // signed out: the pane does not open (the prompt is dropped by sencha-hub until a sign-in)
    const signedIn = (await read($, loginAtom)) !== ''
    if (signedIn && hasCommandMessage &&
      (
        inner.toLowerCase().startsWith('sencha-hub:') ||
        inner.toLowerCase().startsWith('extjs') ||
        inner.toLowerCase().startsWith('reext')
      )) {
      //$.ui.log(`yes`)
      // the Tree runs its own command, so its listing and polling start; opening its pane by id alone left it empty.
      // It opens first, and fails quietly if the sencha-tree plugin is not loaded.
      // Steps opens its own pane; Sencha Hub opens the Tree pane (the host refuses another plugin's pane id)
      Promise.resolve($.ui.open({ id: PANE, title: 'Skill Steps List', columns: 200 }))
        .catch(err => $.ui.log(`steps pane open at turn.start failed: ${err?.message ?? String(err)}`))
    }
    else {
      //$.ui.log(`not hasCommandMessage: ${hasCommandMessage}, inner: ${inner}`)
    }
    startedAt = await $.clock.now()
    const nextE = await next(e)
    return nextE
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('turn.complete', async ($, e, next) => {
    const seconds = Math.round(((await $.clock.now()) - startedAt) / 1000)
    const dur = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
    const message = `time: ${dur}`;
    const result = await next(e)
    const turnId = (e as { turnId?: string }).turnId ?? turnOfLoop.get(e.agentId ?? '')
    await addSection($, 'turn.complete', message, undefined, { agent: e.agentId, turnId })
    await addRaw($, e)
    turnOfLoop.delete(e.agentId ?? '')
    // spaces after the commas and colons give the row word breaks, so it wraps inside the pane instead of running off the right edge
    return result;
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('tool.call', async ($, e, next) => {
    let isProgress = false;
    // if (
    //   (e.tool as string) === `mcp__plugin_sencha-hub_reext-tools__reext-create-app` ||
    //   (e.tool as string) === `mcp__plugin_sencha-hub_extjs-tools__sencha-app-watch` ||
    //   (e.tool as string) === `mcp__plugin_sencha-hub_extjs-tools__extjs-lint-test`
    // ) {
    //   isProgress = true;
    // }
    if ('progress' in e) {
      if (e.progress === true) {
        isProgress = true;
        //$.ui.log(`e.progress ${e.progress}`)
      }
    }
    //$.ui.log(`isProgress ${isProgress} tool: ${e.tool}`)
    //$.ui.log(`isProgress ${isProgress} e: ${JSON.stringify(e)}`)
    let stop = false;
    let out: any;
    let detail: string | undefined
    if (e.tool === 'Bash') detail = (e as { description?: string }).description
    if (e.tool === 'Read') detail = relativeTo(sessionCwd, e.file_path)
    if (e.tool === 'Edit') detail = relativeTo(sessionCwd, (e as { file_path?: string }).file_path)
    if (e.tool === 'Write') detail = relativeTo(sessionCwd, (e as { file_path?: string }).file_path)
    // e.agentId is set when the call runs in a subagent's loop; absent on the main loop
    // an Agent call starts a subagent: its section shows the description the call gives it
    let subagent: string | undefined
    if (e.tool === 'Agent') {
      const input = e as { description?: unknown }
      const description = typeof input.description === 'string' ? input.description.trim() : ''
      subagent = description !== '' ? description : 'subagent call'
    }
    // the call's own tool_use_id: an Agent call's id is what its subagent's sections are correlated to
    const toolId = (e as { tool_use_id?: string }).tool_use_id
    const sectionId = await addSection($, 'tool.call', e.tool, detail, { status: 'runs', agent: e.agentId, subagent, toolId, turnId: turnOfLoop.get(e.agentId ?? '') })
    await addRaw($, e)
    let theResult;
    // a tool that throws must still leave its section as failed, not stuck on "runs" (the "..." glyph)
    try {
    if (isProgress) {
      // The tool's own result can arrive before its last progress lines. Keep polling until the
      // progress says it is done, so every line lands in this section before the next tool starts.
      const testGlobalGetTool = `mcp__plugin_sencha-hub_extjs-tools__test-global-get`;
      const testGlobalGetName = 'test-global-get';
      // A failed read (a denied call, an unexpected result shape, or unparseable text) must not end polling:
      // the tool keeps running, so the error is shown once in the section and the next poll tries again.
      let lastReadError = ''
      // Reads the lines from index `since` on (none when since is left out) and the list's length after them.
      // The server sends only the new lines, so a poll stays small however long the run is.
      const readProgress = async (since?: number): Promise<{ data: { name?: string }[]; next: number } | undefined> => {
        try {
          const args: Record<string, unknown> = since === undefined
            ? { tool: testGlobalGetTool, name: testGlobalGetName }
            : { tool: testGlobalGetTool, name: testGlobalGetName, since }
          // Explicit tool type: without it, the generic overload of $.tool.call infers its result type
          // from `never`, which hits TS2589 here.
          // @ts-ignore
          const testGlobalGetResult: any = await $.tool.call<string>(args as never)
          const text = testGlobalGetResult?.result?.[0]?.text
          if (typeof text !== 'string') {
            // show what came back, so a missing or odd response can be told apart from a parse error
            throw new Error(`no text in result: ${JSON.stringify(testGlobalGetResult)?.slice(0, 200)}`)
          }
          const parsed = JSON.parse(text) as { data: { name?: string }[]; next: number }
          return { data: parsed.data, next: parsed.next }
        } catch (err: any) {
          const message = `progress read failed: ${err?.message ?? String(err)}`
          if (message !== lastReadError) {
            lastReadError = message
            await addItemToLatestSection($, message, '#e64e4e', true)

            const to: UiLogSink = 'transcript'
            const options: UiLogOptions = { to }
            $.ui.log(message, options)
          }
          return undefined
        }
      }
      // Count the server's list before this tool starts, so its leftover lines and "polling done" are skipped
      startProgress((await readProgress())?.next ?? 0)
      out = next(e).then(toolResult => { theResult = toolResult })
      let polledDone = false
      let pollsAfterResult = 0
      while (!polledDone) {
        // a failed read leaves the cursor where it was, so the next poll asks for the same lines again
        let read = await readProgress(progressCursor())
        // the server's list has fewer lines than the cursor, so it started again: the cursor is past its end and every
        // new line would be skipped. Read the list from the start instead.
        if (read !== undefined && read.next < progressCursor()) read = await readProgress(0)
        if (read !== undefined) {
          // diagnostic: what this poll received, so the Raw expander shows whether progress lines arrive
          await addRaw($, { poll: { since: progressCursor(), next: read.next, data: read.data } })
          await appendLines($, read.data, read.next)
          if (progressFinished(read.data)) polledDone = true
        }
        // safety: if the progress never says done, stop a few polls after the tool's own result
        if (theResult !== undefined && ++pollsAfterResult >= 3) {
          stop = true
        }
        if (stop) break
      }
      await out
    }
    else {
      out = await next(e)
      theResult = out;
    }
    } catch (err) {
      setSectionStatus($, sectionId, 'fail')
      throw err
    }
    const failed = theResult != null && (theResult.isError === true || theResult.deny !== undefined)
    if (failed === true) {
      await addItemToLatestSection($, theResult.result)
    }
    setSectionStatus($, sectionId, failed ? 'fail' : 'done')
    await addRaw($, { result: theResult })
    return theResult;
  }).catch((_, e, next) => next(e))

  // The expander (Client) posts a row's toggle and a scroll here; answering with props redraws it.
  on('ui.message', { element: 'expander' }, async ($, e, next) => {
    const data = e.data as { log?: string; toggle?: { section: string; open: boolean }; scroll?: { section: string; offset: number } } | undefined
    if (data?.log !== undefined) return next(e)
    if (data?.toggle) {
      await toggleSection($, data.toggle.section, data.toggle.open)
      return { props: expanderProps() }
    }
    if (data?.scroll) {
      scrollSection(data.scroll.section, data.scroll.offset)
      return { props: expanderProps() }
    }
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e, next) => {
    const { Box, Text, Button } = $.ui.resolve(e)
    try {
      const allExpanded = sections().length > 0 && sections().every(s => s.expanded)
      // the Steps pane's tooltips switch: on, a control's card shows while the pointer is over it
      const tooltipsOn = (await read($, tooltipsAtom)) === true
      // a control with a hover card: a small card above it, shown only while the pointer is over the control and the tooltips are on
      const tip = (id: string, control: any) => (
        <Box key={`tip-${id}`} flexDirection="row">
          {control}
          {tooltipsOn
            ? <Box position="absolute" top={0} left={0} width={0} display="none" hover={{ display: 'flex' }}>
                <Text size="body">{HELP_TEXT[id]}</Text>
              </Box>
            : null}
          {/* VS Code cannot show a hover card: its ? opens the same text beneath the row instead */}
          {tooltipsOn && e.surface === 'vscode'
            ? <Button key={`help-${id}`} dimColor label="?" onPress={() => { openTipId = openTipId === id ? '' : id; $.ui.invalidate('ui.render') }} />
            : null}
        </Box>
      )
      const tipText = (id: string) => (tooltipsOn && e.surface === 'vscode' && openTipId === id
        ? <Box marginTop={1}><Text size="body">{HELP_TEXT[id]}</Text></Box>
        : null)
      const top = (Button: any) => (
        <Box flexDirection="row" marginTop={1}>
          {tip('bottom', <Button key="bottom" label="go to bottom" onPress={() => $.ui.scroll({ in: PANE, to: 'end' }).catch(err => doError($, err))} />)}
          <Box marginLeft={1} marginRight={1}>
            {tip('export', <Button key="export" label="Export" onPress={() => writeExpanderFile($).catch(err => doError($, err))} />)}
          </Box>
          <Box marginRight={1}>
            {tip('accordion', <Button key="accordion" label={`Accordion ${accordionOn() ? 'on' : 'off'}`} onPress={() => toggleAccordion($)} />)}
          </Box>
          <Box marginRight={1}>
            {tip('toggle', <Button key="toggle" label={allExpanded ? 'Collapse All' : 'Expand All'} onPress={() => {
              const all = sections().length > 0 && sections().every(s => s.expanded)
              return (all ? collapseAll($) : expandAll($)).catch(err => doError($, err))
            }} />)}
          </Box>
          <Box flexGrow={1} />
          <Box marginRight={0.5}>
            {tip('tips', <Button key="tips-toggle" label={tooltipsOn ? '? on' : '? off'} dimColor={!tooltipsOn} onPress={() => update($, tooltipsAtom, () => !tooltipsOn).then(() => $.ui.invalidate('ui.render')).catch(err => doError($, err))} />)}
          </Box>
          <Box marginRight={0.5}>
            {tip('tools', <Button key="tools-toggle" label="T" onPress={() => toggleTools($)} />)}
          </Box>
          <Box marginRight={0.5}>
            {tip('clear', <Button key="clear" label="clear" onPress={() => clearAll($).catch(err => doError($, err))} />)}
          </Box>
        </Box>
      )
      const third = (Button: any) => (
        <Box flexDirection="row" marginTop={1}>
          {tip('test', <Button key="test" label="Test" onPress={() => runTests($).catch(err => doError($, err))} />)}
          {tip('add-section', <Button key="add-section" label="Add Section" onPress={() => addSection($).catch(err => doError($, err))} />)}
          {tip('add-item-latest', <Button key="add-item-latest" label="Add Item to Latest Section" onPress={() => addItemToLatestSection($).catch(err => doError($, err))} />)}
        </Box>
      )
      const bottom = (Button: any) => (
        <Box flexDirection="row" marginTop={1}>
          <Button key="top" label="go to top" onPress={() => $.ui.scroll({ in: PANE, to: 'start' }).catch(err => doError($, err))} />
        </Box>
      )
      if (e.surface === 'desktop' || e.surface === 'terminal' || e.surface === 'vscode') {
        const ui = $.ui.resolve(e)
        const { Box, Text, Button } = ui
        const dropped: string[] = []
        const expander = expanderProps(dropped)
        if (dropped.length > 0) $.ui.log(`expander props: dropped ${dropped.join(', ')}`)
        const { Svg, Image, Client } = ui as { Svg?: any; Image?: any; Client?: any }
        const header = e.surface === 'desktop'
          ? <Header Box={Box} Text={Text} Svg={Svg} logo={await $.fs.read(`${$.plugin.root}/${LOGO_SVG}`)} name="Steps" version={await versionString($)} />
          : <Header Box={Box} Text={Text} Image={Image} logo={{ png: (await $.fs.read(`${$.plugin.root}/${LOGO_PNG}`, { as: 'bytes' })).base64 }} name="Steps" version={await versionString($)} />
        return (
          <Box flexDirection="column">
            <Box flexDirection="row">
              {header}
              <Box flexGrow={1} />
              {tip('close', <Button key="close" label="close" onPress={() => $.ui.close({ id: PANE }).catch(() => undefined)} />)}
            </Box>
            <Box marginTop={1}><Text color="cyan" dimColor>{`session: ${sessionId}`}</Text></Box>
            {top(Button)}
            {tipText('clear')}
            {toolsOpen ? third(Button) : null}
            <Box marginTop={1}><Text color="yellow" italic>STEPS</Text></Box>
            {dropped.length > 0 ? <Box marginTop={1}><Text color="error">{`expander props: dropped ${dropped.join(', ')}`}</Text></Box> : null}

            <Steps
              ui={ui}
              sections={expander.sections}
              titleColor={expander.titleColor}
              itemColor={expander.itemColor}
              itemMonospace={expander.itemMonospace}
              hoverBg={expander.hoverBg}
              unicode={expander.unicode}
              onToggle={(id, open) => {
                toggleSection($, id, open).then(() => $.ui.invalidate('ui.render')).catch(err => doError($, err))
              }}
              onScroll={(id, offset) => { scrollSection(id, offset); $.ui.invalidate('ui.render') }}
              onToggleIds={(id, open) => { toggleIds($, id, open) }}
              onToggleFold={(id, group, open) => { toggleFold($, id, group, open) }}
            />

            {bottom(Button)}
          </Box>
        )
      }
      //             <Client key="expander" module="./components/expander.tsx" props={expander satisfies ExpanderProps} />
      //             {e.surface !== 'vscode' ? <Client key="expander" module="./components/expander.tsx" props={expander satisfies ExpanderProps} /> : null}

      if (e.surface === 'mobile') {
        return (<Text>mobile not yet supported</Text>)
      }
      return next(e)
    }
    catch (error) {
      return (<Text>register Error</Text>)
    }
  }).catch(($, e, next) => { doError($, e, next); return next(e) });
}
