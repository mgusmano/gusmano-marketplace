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
import type { ExpanderProps } from './components/expander'
import { Header } from './components/header'
import {
  sections, expanderProps, scrollSection, writeExpanderFile, expandAll, collapseAll, toggleSection, addItem, addSection,
  addItemToLatestSection, setSectionStatus, runTests, setSessionTag, linkSpawn, parentToolOf,
} from './helpers/sections'

export const register: Register = on => {
  let startedAt = 0
  let sessionCwd = ''
  let sessionId = ''

  on('session.start', async ($, e, next) => {
    $.ui.log(`session.start`)
    sessionCwd = e.cwd
    sessionId = await $.session.id()
    setSessionTag(sessionId)
    await $.command.register({ name: 'sencha-steps', description: 'open the Sencha Steps side pane' })
    await addSection($, 'session.start', `cwd: ${e.cwd}`)
    await addItemToLatestSection($, `at: ${new Date().toLocaleString()}`, '#c4b5fd', true)
    await addItemToLatestSection($, `cwd: ${e.cwd}`, '#c4b5fd', true)
    await addItemToLatestSection($, `sessionid: ${await $.session.id()}`, '#c4b5fd', true)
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
    await addSection($, 'prompt.submit', e.text)
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('turn.start', async ($, e, next) => {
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
    await addSection($, 'turn.start', message, undefined, { agent: e.agentId })
    // every field the event carries, one line each under the section; for a subagent's turn, the Agent call
    // that started it, which is what the loop id correlates to
    for (const [key, value] of Object.entries(e)) {
      if (value === undefined) continue
      await addItemToLatestSection($, `${key}: ${typeof value === 'string' ? value : JSON.stringify(value)}`, '#c4b5fd', true)
    }
    const parent = parentToolOf(e.agentId)
    if (parent !== undefined) await addItemToLatestSection($, `parent tool_use_id (Agent call that started this subagent): ${parent}`, '#c4b5fd', true)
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
    const usage = `${'usage'}: ${JSON.stringify(result?.usage)}`
    await addItemToLatestSection($, usage, '#c4b5fd')
    return result;
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('tool.call', async ($, e, next) => {
    let isProgress = false;
    if (
      (e.tool as string) === `mcp__plugin_sencha-hub_extjs-tools__sencha-app-watch` ||
      (e.tool as string) === `mcp__plugin_sencha-hub_extjs-tools__extjs-lint-test`
    ) {
      isProgress = true;
    }
    if ('progress' in e) {
      isProgress = true;
    }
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
      const text = typeof value === 'string' ? value : JSON.stringify(value)
      await addItemToLatestSection($, `${key}: ${text}`, '#c4b5fd', true)
    }
    let theResult;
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
        const read = await readProgress(progressCursor())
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

            {sections().map((section, idx) => {
              const titleColor =
                section.status === 'runs' ? 'warning'
                  : section.status === 'done' ? 'success'
                    : section.status === 'fail' ? 'error'
                      : 'white'
              const meta = [section.message, section.detail, section.subject].filter(Boolean).join(' · ')
              return (
                <Box key={String(idx)} flexDirection="row" height={1} overflow="hidden">
                  <Box width={3} flexShrink={0}>
                    <Text color={titleColor}>{' ●'}</Text>
                  </Box>
                  <Box width={11} flexShrink={0} overflow="hidden">
                    <Text color="cyan" wrap="truncate-end">{section.title || 'Untitled'}</Text>
                  </Box>
                  {meta ? (
                    <Box flexDirection="row" flexShrink={1} overflow="hidden">
                      <Text color="white" wrap="truncate-end">{meta}</Text>
                    </Box>
                  ) : null}
                </Box>
              )
            })}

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
