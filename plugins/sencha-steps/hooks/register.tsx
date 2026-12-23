import type { Register, UiLogOptions, UiLogSink } from 'claude-code'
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
  addItemToLatestSection, setSectionStatus, runTests, setSessionTag, linkSpawn, DETAILS_ROW,
} from './helpers/sections'

// Adds one key: value field under a section. An array gets one row per element, each element kept on a single line as compact JSON. An object stays on one line too.
// Its rows are Details rows: purple and italic, under the section's Details expander.
async function addField($: any, key: string, value: unknown) {
  if (Array.isArray(value)) {
    await addItemToLatestSection($, `${key}:`, '#c4b5fd', true, DETAILS_ROW)
    for (const el of value) {
      await addItemToLatestSection($, JSON.stringify(el), '#c4b5fd', true, DETAILS_ROW)
    }
    return
  }
  await addItemToLatestSection($, `${key}: ${typeof value === 'string' ? value : JSON.stringify(value)}`, '#c4b5fd', true, DETAILS_ROW)
}

// AskUserQuestion's questions: a count row and one row per question, all Details rows
async function addQuestions($: any, questions: unknown[]) {
  await addItemToLatestSection($, `questions: ${questions.length}`, '#c4b5fd', true, DETAILS_ROW)
  for (const q of questions) {
    await addItemToLatestSection($, JSON.stringify(q), '#c4b5fd', true, DETAILS_ROW)
  }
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
    await addSection($, 'session.start', `cwd: ${e.cwd}`)
    await addItemToLatestSection($, `at: ${new Date().toLocaleString()}`, '#c4b5fd', true, DETAILS_ROW)
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('agent.spawn', async ($, e, next) => {
    const res = await next(e)
    if ('agentId' in res && res.agentId !== undefined) linkSpawn($, e.tool_use_id, res.agentId)
    return res
  })

  on('ui.close', async ($, e, next) => {
    await addSection($, 'ui.close', JSON.stringify(e))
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
    // e.agentId is set when the prompt runs in a subagent's loop; the section shows it in parentheses
    await addSection($, 'prompt.submit', e.text, undefined, { agent: (e as { agentId?: string }).agentId })
    // the full prompt text under the title, in italic purple, so it can be read when the title row is truncated
    await addItemToLatestSection($, `text: ${e.text}`, '#c084fc', true, DETAILS_ROW)
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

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
    await addSection($, 'turn.start', message, undefined, { agent: e.agentId, turnId: (e as { turnId?: string }).turnId })
    // every field the event carries, one line each under the section; for a subagent's turn, the Agent call
    // that started it, which is what the loop id correlates to
    // keys already shown elsewhere in the section (the prompt in the title and text row, the agent and parent in
    // the blue id rows, the command in the title meta) are not repeated as rows
    const shownElsewhere = new Set(['text', 'agentId', 'command', 'turnId'])
    for (const [key, value] of Object.entries(e)) {
      if (value === undefined || shownElsewhere.has(key)) continue
      await addField($, key, value)
    }
    // open the pane for this turn, so it shows even when the slash command cannot run mid-turn. Not awaited: the
    // open may never settle, and the turn must not wait on it. The host accepts focus only as true or left out.
    // only when the prompt has a <command-message>…</command-message> tag whose text starts with "sencha-hub:"
    // (compared without case, since the commands are written lowercase)
    if (hasCommandMessage &&
      (
        inner.toLowerCase().startsWith('sencha-hub:') ||
        inner.toLowerCase().startsWith('extjs') ||
        inner.toLowerCase().startsWith('reext')
      )) {
      //$.ui.log(`yes`)
      // the Tree runs its own command, so its listing and polling start; opening its pane by id alone left it empty.
      // It opens first, and fails quietly if the sencha-tree plugin is not loaded.
      // Steps opens its own pane; Sencha Hub opens the Tree pane (the host refuses another plugin's pane id)
      Promise.resolve($.ui.open({ id: PANE, title: 'Steps', columns: 200 }))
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
    await addSection($, 'turn.complete', message, undefined, { agent: e.agentId })
    // spaces after the commas and colons give the row word breaks, so it wraps inside the pane instead of running off the right edge
    const usage = `${'usage'}: ${JSON.stringify(result?.usage)?.replace(/,/g, ', ').replace(/:/g, ': ')}`
    await addItemToLatestSection($, usage, '#c4b5fd', true, DETAILS_ROW)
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
        $.ui.log(`e.progress ${e.progress}`)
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
    // an Agent call starts a subagent: its section says so, with the subagent type the call names
    let subagent: string | undefined
    if (e.tool === 'Agent') {
      const input = e as { subagent_type?: unknown; subagentType?: unknown }
      const type = input.subagent_type ?? input.subagentType
      subagent = type !== undefined ? `subagent call (${String(type)})` : 'subagent call'
    }
    // the call's own tool_use_id: an Agent call's id is what its subagent's sections are correlated to
    const toolId = (e as { tool_use_id?: string }).tool_use_id
    const sectionId = await addSection($, 'tool.call', e.tool, detail, { status: 'runs', agent: e.agentId, subagent, toolId })
    for (const [key, value] of Object.entries(e)) {
      if (key === 'tool' || key === 'tool_use_id' || value === undefined) continue
      if ((e.tool as string) === 'AskUserQuestion' && key === 'questions' && Array.isArray(value)) {
        await addQuestions($, value)
        continue
      }
      await addField($, key, value)
    }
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
    const { Box, Text } = $.ui.resolve(e)
    try {
      const allExpanded = sections().length > 0 && sections().every(s => s.expanded)
      const top = (Button: any) => (
        <Box flexDirection="row" marginTop={1}>
          <Button key="bottom" label="go to bottom" onPress={() => $.ui.scroll({ in: PANE, to: 'end' }).catch(err => doError($, err))} />
          <Button key="clear" label="clear" onPress={() => clearAll($).catch(err => doError($, err))} />
          <Box flexGrow={1} />
          <Button key="close" label="close" onPress={() => $.ui.close({ id: PANE }).catch(() => undefined)} />
        </Box>
      )
      const test = (Button: any) => (
        <Box flexDirection="row" marginTop={1}>
          <Button key="test" label="Test" onPress={() => runTests($).catch(err => doError($, err))} />
          <Button key="export" label="Export" onPress={() => writeExpanderFile($).catch(err => doError($, err))} />
          <Button key="add-section" label="Add Section" onPress={() => addSection($).catch(err => doError($, err))} />
          <Button key="add-item-latest" label="Add Item to Latest Section" onPress={() => addItemToLatestSection($).catch(err => doError($, err))} />
          <Button key="toggle" label={allExpanded ? 'Collapse All' : 'Expand All'} onPress={() => {
            const all = sections().length > 0 && sections().every(s => s.expanded)
            return (all ? collapseAll($) : expandAll($)).catch(err => doError($, err))
          }} />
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
            </Box>
            <Box marginTop={1}><Text color="cyan" dimColor>{`session: ${sessionId}`}</Text></Box>
            {top(Button)}
            {test(Button)}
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
