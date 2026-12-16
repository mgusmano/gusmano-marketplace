import { atom, read, update } from 'claude-code'
import type { Register, EngineInterface, RenderSurface, PaneOpenArgs, ThemeSetArgs, Args, Frozen, Next, UiLogOptions, UiLogSink } from 'claude-code'
import {
  renderMessage,
  clearAll,
  appendLines,
  startProgress,
  progressCursor,
  progressFinished,
  relativeTo,
  PANE
} from './helpers'
import { versionString, doError, LOGO_SVG, LOGO_PNG } from '../common'

import { renderCommandOutput, renderToolProgress } from './helpers/render'
import { commandSencha } from './commands/commandSencha'
import { commandCallit } from './commands/commandCallit'
import { commandAsk } from './commands/commandAsk'
import type { ButtonProps } from './components/button'
import type { ExpanderProps } from './components/expander'
import { HoverHint } from './components/hoverhint'
import { Header } from './components/header'
import { HELP_PANE, HELP_MARKDOWN } from './helpers/help'
import {
  sections, expanderProps, scrollSection, writeExpanderFile, expandAll, collapseAll, toggleSection, addItem, addSection,
  addItemToLatestSection, setSectionStatus, runTests, setSessionTag, linkSpawn, parentToolOf,
} from './helpers/sections'

const spaces = 0
const SENCHA_LOGO_SCENE = 'sencha-logo'
const WATERMARK_LOGO_SVG = 'assets/extjs-logo.svg'
const SENCHA_BACKDROP: NonNullable<ThemeSetArgs['backdrop']> = {
  scene: SENCHA_LOGO_SCENE,
  glass: { blur: 0, tint: '#000000', opacity: 0 },
}
const WATERMARK_OPACITY = 0.12
// The 104×40 wordmark is 884×340, centered in the viewBox.
const senchaLogoScene = (logo: string, isShown: boolean) =>
  `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="100%" height="100%" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid meet" pointer-events="none"><g opacity="${isShown ? WATERMARK_OPACITY : 0}" transform="translate(358 330) scale(8.5)">${logo}</g></svg>`

export type Fill = number | null
const percentAtom = atom({ plugin: 'sencha', key: 'percent' } as const, null)
const tokensAtom = atom({ plugin: 'sencha', key: 'tokens' } as const, null)
const windowAtom = atom({ plugin: 'sencha', key: 'window' } as const, null)
const costAtom = atom({ plugin: 'sencha', key: 'cost' } as const, null)
const envAtom = atom({ plugin: 'sencha', key: 'env' } as const, 'e')

let isExtJSUpgrade = false;

const footerText = async ($: EngineInterface): Promise<string> => {
  const formatCount = (value: number | null | undefined): string => (value ?? 0).toLocaleString('en-US')
  const tokensVal = await read($, tokensAtom)
  const tokensValFormatted = formatCount(tokensVal)
  const windowVal = await read($, windowAtom)
  const windowValFormatted = formatCount(windowVal)
  const percentVal = await read($, percentAtom)
  const costVal = await read($, costAtom)
  const costValSmall = Math.round((costVal ?? 0) * 100) / 100
  return `${tokensValFormatted}/${windowValFormatted} (${percentVal}%) $${costValSmall.toFixed(2)}`
}

// Reads the live window's fill into the atom; the write redraws the band.
// Never throws: a failed read must not hold up the prompt it gates.
const refresh = async ($: EngineInterface) => {
  try {
    //const { version, base, builtAt } = await $.session.version()
    //const all = await $.session.version()
    //$.ui.log(`version ${JSON.stringify(all)}`)
    //const usage = await $.session.usage()
    //$.ui.log(`usage ${JSON.stringify(usage)}`)
    const { context, cost } = await $.session.usage()
    //$.ui.log(`context ${JSON.stringify(context)}`)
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

// Logs every row a host list reports, one ui.log line per row, prefixed with its kind.
const logList = async ($: EngineInterface, kind: 'tool' | 'command' | 'config' | 'agent' | 'fs') => {
  let rows: unknown[] = []
  switch (kind) {
    case 'tool': rows = await $.tool.list(); break
    case 'command': rows = await $.command.list(); break
    case 'config': rows = await $.config.list(); break
    case 'agent': rows = await $.agent.list(); break
    case 'fs': rows = await $.fs.list(); break
  }
  for (const row of rows) $.ui.log(`${kind} ${JSON.stringify(row)}`)
}

const hasSurface = async ($: EngineInterface): Promise<boolean> => {
  let surfaces: readonly RenderSurface[]
  try {
    surfaces = await $.session.surfaces()
  } catch {
    return false
  }
  return surfaces.length > 0
}

const openSenchaPane = async ($: EngineInterface): Promise<void> => {
  if (!(await hasSurface($))) return

  const pane: PaneOpenArgs = { id: PANE, title: 'Sencha', columns: 320 }
  try {
    await $.ui.open(pane)
  } catch {
    // Keep prompt submission working if the pane cannot be placed.
  }
}

const openFilesPane = async ($: EngineInterface): Promise<void> => {
  if (!(await hasSurface($))) return

  try {
    await $.command.run({ command: 'file-tree', args: '' })
  } catch {
    // The file-tree plugin may not be installed in this session.
  }
}

const openSidePanes = async ($: EngineInterface): Promise<void> => {
  await openFilesPane($)
  await openSenchaPane($)
}

const openWorkflowPanes = async ($: EngineInterface): Promise<void> => {
  await openFilesPane($)
  await addSection($, 'command.run', `command 'sencha' executed.`)
  await openSenchaPane($)
}

export const register: Register = on => {
  let startedAt = 0
  let sessionCwd = ''
  let activeTheme: ThemeSetArgs = {}
  // the session's id, read at session.start; shown in the pane and in the names of exported files
  let sessionId = ''
  // current date/time: epoch seconds, and a display string (same format as session.start uses)
  const nowSeconds = Math.floor(Date.now() / 1000)
  const nowDisplay = new Date(nowSeconds * 1000).toLocaleString()
  let hoverHints: Partial<Record<'above' | 'pane', string>> = {}
  // Santa's sleigh and the falling snow on the Christmas theme's backdrop; same state and defaults as the ReExt plugin (Santa starts hidden, snow starts shown)
  let isSantaShown = false
  let isSnowShown = true
  let isLogoShown = true

  on('session.start', async ($, e, next) => {
    //$.ui.log(`session.start:e ${JSON.stringify(e)}`)
    //$.ui.log(`env ${await $.env.get('CLAUDE_CODE_DEBUG_LOGS_DIR')}`)
    // $.ui.log(`$.plugin.name ${$.plugin.name}`)
    //$.ui.log(`$.plugin.root ${$.plugin.root}`)
    //$.telemetry.log
    //  let model = $.
    //  $.ui.log(`session.start:model ${JSON.stringify(model)}`)
    //await logList($, 'tool')
    //await logList($, 'command')
    //await logList($, 'config')
    //await logList($, 'agent')
    //await logList($, 'fs')

    await refresh($)
    // await $.theme.set({
    //   ...activeTheme,
    //   backdrop: SENCHA_BACKDROP,
    // }).catch(err => doError($, err))
    sessionCwd = e.cwd
    sessionId = await $.session.id()
    setSessionTag(sessionId)
    await $.command.register({ name: 'sencha', description: 'open the Sencha side pane' })
    await $.command.register({ name: 'show-pane', description: 'show the Sencha pane' })
    await $.command.register({ name: 'callit', description: 'call a tool' })
    await $.command.register({ name: 'ask', description: 'ask example' })

    await openSidePanes($)

    await addSection($, 'session.start', `cwd: ${e.cwd}`)
    await addItemToLatestSection($, `at: ${new Date().toLocaleString()}`, '#c4b5fd', true)
    await addItemToLatestSection($, `cwd: ${e.cwd}`, '#c4b5fd', true)
    await addItemToLatestSection($, `sessionid: ${await $.session.id()}`, '#c4b5fd', true)
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  // // Keep the active palette and styles; Sencha replaces only the backdrop.
  // on('theme.set', async ($, e, next) => {
  //   activeTheme = { ...e }
  //   return next({ ...e, backdrop: SENCHA_BACKDROP })
  // }).catch(($, e, next) => { doError($, e, next); return next(e) })

  on('agent.spawn', async ($, e, next) => {
    const res = await next(e)
    //$.ui.log(`agent.spawn:e ${JSON.stringify(e)}`)
    // if ('agentId' in res && res.agentId) {
    //   let name = e.description
    //   try {
    //     name = agentName(
    //       { prompt: e.prompt, description: e.description, subagentType: e.subagentType, name: e.name, cwd: e.cwd },
    //       parts,
    //       root,
    //     )
    //   } catch {
    //     // keep the description
    //   }
    //   known.set(res.agentId, { name, description: e.description, parentId: e.parentAgentId })
    //   safe(() => office.spawn(res.agentId!, name, e.description, e.parentAgentId))
    // }
    // the subagent's id (the result) is linked to the Agent call that started it (e.tool_use_id)
    if ('agentId' in res && res.agentId !== undefined) linkSpawn($, e.tool_use_id, res.agentId)
    return res
  })

  on('ui.close', async ($, e, next) => {
    const message = JSON.stringify(e, null, spaces)
    await addSection($, 'ui.close', message)
    if (e.id !== PANE) return next(e)
    //isPaneOpen = false
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('ui.press', async ($, e, next) => {
    if (e.plugin !== $.plugin.name || e.requestId !== PANE) return next(e)
    if (e.element === 'close') await $.ui.close({ id: PANE }).catch(() => undefined)
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('session.end', async ($, e, next) => {
    if (e.reason === 'clear') {
      $.ui.invalidate('ui.render')
      return next(e)
    }
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('command.run', { command: 'sencha' }, async $ => commandSencha($)).catch(($, e, next) => { doError($, e, next); return next(e) });

  //on('command.run', { command: 'show-pane' }, async $ => commandSencha($)).catch(($, e, next) => { doError($, e, next); return next(e) });
  on('command.run', { command: 'show-pane' }, async ($) => {
    // $.ui.log('command.run show-pane');
    return commandSencha($);
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('command.run', { command: 'callit' }, async $ => commandCallit($)).catch(($, e, next) => { doError($, e, next); return next(e) });
  on('command.run', { command: 'ask' }, async ($, e, next) => commandAsk($, e, next)).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('prompt.submit', async ($, e, next) => {
    await openSidePanes($)
    await refresh($)
    await addSection($, 'prompt.submit', e.text)
    if (e.text === '/extjs-upgrade') {
      isExtJSUpgrade = true;
    }
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('turn.start', async ($, e, next) => {
    // $.ui.log(`turn.startA ${JSON.stringify(e)}`)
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
    // if (message === '') {
    //   message = e.turnId;
    // }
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
    // $.ui.log(`turn.start:nextE ${JSON.stringify(nextE)}`)
    return nextE
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('turn.step', async function* (_, e, next) {
    yield* next(e);
  }).catch(async function* ($, e, next) { doError($, e, next); yield* next(e); });

  on('turn.complete', async ($, e, next) => {
    await refresh($)
    const seconds = Math.round(((await $.clock.now()) - startedAt) / 1000)
    const dur = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
    const message = `time: ${dur}`;

    const result = await next(e)
    // $.ui.log(`turn.complete:e ${JSON.stringify(e)}`)
    // $.ui.log(`turn.complete:result ${JSON.stringify(result)}`)

    await addSection($, 'turn.complete', message, undefined, { agent: e.agentId })
    const usage = `${'usage'}: ${JSON.stringify(result?.usage)}`
    //$.ui.log(usage)
    await addItemToLatestSection($, usage, '#c4b5fd')

    if (isExtJSUpgrade === true) {
      //await writeExpanderFile($)
    }
    else {
      //$.ui.log(`expander file not written`)
    }

    return result;
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('tool.call', async ($, e, next) => {
    //$.ui.log(`tool.call ${JSON.stringify(e)}`)
    //const isProgress = 'progress' in e ? e.progress : undefined;
    let isProgress = false;
    if (
      e.tool === `mcp__plugin_sencha_extjs-tools__sencha-app-watch` ||
      e.tool === `mcp__plugin_sencha_extjs-tools__extjs-lint-test`
    ) {
      isProgress = true;
    }
    if ('progress' in e) {
      isProgress = true;
    }
    //$.ui.log(`isProgress ${isProgress} ${e.tool}`)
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
      const testGlobalGetTool = `mcp__plugin_sencha_extjs-tools__test-global-get`;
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
          const testGlobalGetResult: any = await $.tool.call(args as never)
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
        //$.ui.log(`in polling while loop for ${e.tool}`)
        // a failed read leaves the cursor where it was, so the next poll asks for the same lines again
        const read = await readProgress(progressCursor())
        if (read !== undefined) {
          await appendLines($, read.data, read.next)
          if (progressFinished(read.data)) polledDone = true
        }
        // safety: if the progress never says done, stop a few polls after the tool's own result
        if (theResult !== undefined && ++pollsAfterResult >= 3) {
          //$.ui.log(`theResult ${theResult}`)
          stop = true
        }
        if (stop) break
        //await $.clock.sleep(500)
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

  // on('ui.render', { component: 'AskUserQuestion' }, async ($, e, next) => renderMessage($, e, next)).catch(($, e, next) => { doError($, e, next); return next(e) });

  //on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => renderMessage($, e, next)).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('ui.render', { component: 'Backdrop' }, async ($, e, next) => {
    if (e.props.scene !== SENCHA_LOGO_SCENE) return next(e)
    // `$.ui.resolve(e)` returns the union of every surface's element table; only
    // desktop/mobile/vscode carry `Svg` (terminal does not), so cast like the
    // AbovePrompt handler does elsewhere in this file.
    const { Svg } = $.ui.resolve(e) as { Svg?: any; Image?: any }
    const logo = (await $.fs.read(`${$.plugin.root}/${WATERMARK_LOGO_SVG}`))
      .replace(/^\s*<\?xml[^>]*\?>\s*/, '')
      .replace(/^\s*<svg\b[^>]*>/, '')
      .replace(/<\/svg>\s*$/, '')
      .replace('fill="#072D40"', 'fill="#7DBA42"')
    return <Svg source={senchaLogoScene(logo, isLogoShown)} alt="Sencha logo watermark" />
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  let doIt = false;
  if (doIt) {
    on('ui.render', { component: 'CommandOutput' }, async ($, e, next) => renderCommandOutput($, e, next)).catch(($, e, next) => { doError($, e, next); return next(e) });
    on('ui.render', { component: 'InfoNotice' }, async ($, e, next) => renderMessage($, e, next)).catch(($, e, next) => { doError($, e, next); return next(e) });
    //on('ui.render', { component: 'Pane' }, async ($, e, next) => renderMessage($, e, next)).catch(($, e, next) => { doError($, e, next); return next(e) });
    //on('ui.render', { component: 'PromptHint' }, async ($, e, next) => renderMessage($, e, next)).catch(($, e, next) => { doError($, e, next); return next(e) });
    on('ui.render', { component: 'SessionMode' }, async ($, e, next) => renderMessage($, e, next)).catch(($, e, next) => { doError($, e, next); return next(e) });
    on('ui.render', { component: 'Spinner' }, async ($, e, next) => renderMessage($, e, next)).catch(($, e, next) => { doError($, e, next); return next(e) });
    // on('ui.render', { component: 'ToolGroup'}, async ($, e, next) => renderMessage($, e, next)).catch(($, e, next) => { doError($, e, next); return next(e) });
    on('ui.render', { component: 'ToolProgress' }, async ($, e, next) => renderToolProgress($, e, next)).catch(($, e, next) => { doError($, e, next); return next(e) });
    //on('ui.render', { component: 'ToolResult' }, async ($, e, next) => renderMessage($, e, next)).catch(($, e, next) => { doError($, e, next); return next(e) });
    //on('ui.render', { component: 'ToolUse' }, async ($, e, next) => renderMessage($, e, next)).catch(($, e, next) => { doError($, e, next); return next(e) });
    on('ui.render', { component: 'TurnDuration' }, async ($, e, next) => renderMessage($, e, next)).catch(($, e, next) => { doError($, e, next); return next(e) });
    on('ui.render', { component: 'UserMessage' }, async ($, e, next) => renderMessage($, e, next)).catch(($, e, next) => { doError($, e, next); return next(e) });
  }
  // Any button that reports hover: its hint shows in the status bar and in the spot for its place.
  on('ui.message', async ($, e, next) => {
    //$.ui.log('ui.message')
    // the expander posts its tree as text (components/expander.tsx, `debug`); only the hooks can log it
    const debug = (e.data as { debug?: unknown } | undefined)?.debug
    //if (typeof debug === 'string') $.ui.log(`mjg expander tree: ${debug}`)
    const data = e.data as { over?: boolean; hint?: string; place?: 'above' | 'pane' } | undefined
    if (data?.over === undefined || data.place === undefined) return next(e)
    const hint = data.over ? data.hint : undefined
    hoverHints = { ...hoverHints, [data.place]: hint }
    $.ui.invalidate('ui.render')
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  // Every $.ui.log line passes here before it is written. Left as is, each line goes where it was sent:
  // next({ ...e, to: 'debug' }) keeps a line out of the transcript, and returning without next drops it.
  //on('ui.log', ($, e, next) => next(e)).catch(($, e, next) => { doError($, e, next); return next(e) });

  // expander messages
  on('ui.message', { element: 'expander' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
    const data = e.data as {
      log?: string
      toggle?: { section: string; open: boolean }
      scroll?: { section: string; offset: number }
    }
    if (data?.log !== undefined) {
      //$.ui.log(data.log)
      return next(e)
    }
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

  // test messages
  on('ui.message', { element: 'test' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
    if ((e.data as { press?: boolean }).press === true) {
      void runTests($).catch(err => doError($, err))
    }
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('ui.message', { element: 'add-section' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
    if ((e.data as { press?: boolean }).press === true) {
      await addSection($)
    }
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('ui.message', { element: 'add-item-latest' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
    if ((e.data as { press?: boolean }).press === true) {
      await addItemToLatestSection($)
    }
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('ui.message', { element: 'toggle' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
    if ((e.data as { press?: boolean }).press === true) {
      const all = sections().length > 0 && sections().every(s => s.expanded)
      if (all) await collapseAll($)
      else await expandAll($)
    }
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });


  // AbovePrompt messages
  on('ui.message', { element: 'design-system-create' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
    if ((e.data as { press?: boolean }).press === true) {
      await openWorkflowPanes($)
      await $.command.run({ command: 'design-system-create', args: '' }).catch(err => doError($, err))
    }
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('ui.message', { element: 'design-artifact-sales' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
    if ((e.data as { press?: boolean }).press === true) {
      await openWorkflowPanes($)
      await $.command.run({ command: 'design-artifact-sales', args: '' }).catch(err => doError($, err))
    }
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('ui.message', { element: 'design-artifact-leads' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
    if ((e.data as { press?: boolean }).press === true) {
      await openWorkflowPanes($)
      await $.command.run({ command: 'design-artifact-leads', args: '' }).catch(err => doError($, err))
    }
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('ui.message', { element: 'extjs-upgrade' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
    if ((e.data as { press?: boolean }).press === true) {
      await openWorkflowPanes($)
      await $.command.run({ command: 'extjs-upgrade', args: '' }).catch(err => doError($, err))
    }
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('ui.message', { element: 'extjs-dependency-report' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
    if ((e.data as { press?: boolean }).press === true) {
      await openWorkflowPanes($)
      await $.command.run({ command: 'extjs-dependency-report', args: '' }).catch(err => doError($, err))
    }
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('ui.message', { element: 'extjs-create' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
    if ((e.data as { press?: boolean }).press === true) {
      await openWorkflowPanes($)
      await $.command.run({ command: 'extjs-create', args: '' }).catch(err => doError($, err))
    }
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('ui.message', { element: 'extjs-publish' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
    if ((e.data as { press?: boolean }).press === true) {
      await openWorkflowPanes($)
      await $.command.run({ command: 'extjs-publish', args: '' }).catch(err => doError($, err))
    }
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('ui.message', { element: 'sencha' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
    if ((e.data as { press?: boolean }).press === true) {
      await commandSencha($).catch(err => doError($, err))
    }
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('ui.message', { element: 'delete-v8' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
    if ((e.data as { press?: boolean }).press === true) {
      const answer = await $.ui.ask('Are you sure you want to delete V8?', ['Delete', 'Cancel']).catch(() => undefined)
      if (answer !== 'Delete') return next(e)
      await $.process.run(['rm', '-rf', 'v8'])
        .then(({ exitCode, stderr }) => {
          if (exitCode === 0) $.ui.toast('v8 folder deleted')
          else $.ui.toast(`delete v8 failed: ${stderr.trim()}`)
        })
        .catch(err => doError($, err))
    }
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('ui.message', { element: 'copy-band' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
    if ((e.data as { press?: boolean }).press === true) {
      const text = await footerText($)
      await $.ui.copy({ text, surface: e.surface })
        .then(result => { if (!result.isCopied) $.ui.toast(`copy failed: ${result.reason}`) })
        .catch(err => doError($, err))
    }
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('ui.message', { element: 'prompt' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
    if ((e.data as { press?: boolean }).press === true) {
      await $.command.run({ command: 'prompt', args: '' })
        .catch(err => {
          doError($, err)
          $.ui.toast(`could not run /prompt: ${err instanceof Error ? err.message : String(err)}`)
        })
    }
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('ui.message', { element: 'open-files' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
    if ((e.data as { press?: boolean }).press === true) {
      await $.command.run({ command: 'file-tree', args: '' })
        .catch(err => doError($, err))
    }
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('ui.message', { element: 'toggle-santa' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
    if ((e.data as { press?: boolean }).press === true) {
      isSantaShown = !isSantaShown
      await $.command.run({ command: 'santa', args: isSantaShown ? 'show' : 'hide' })
        .catch(err => doError($, err))
      $.ui.invalidate('ui.render')
    }
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('ui.message', { element: 'toggle-snow' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
    if ((e.data as { press?: boolean }).press === true) {
      isSnowShown = !isSnowShown
      await $.command.run({ command: 'snow', args: isSnowShown ? 'show' : 'hide' })
        .catch(err => doError($, err))
      $.ui.invalidate('ui.render')
    }
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('ui.message', { element: 'toggle-logo' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
    if ((e.data as { press?: boolean }).press === true) {
      isLogoShown = !isLogoShown
      $.ui.invalidate('ui.render')
    }
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('ui.message', { element: 'reext-migrate' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
    if ((e.data as { press?: boolean }).press === true) {
      await openWorkflowPanes($)
      await $.command.run({ command: 'reext-migrate', args: '' }).catch(err => doError($, err))
    }
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('ui.message', { element: 'help' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
    if ((e.data as { press?: boolean }).press === true) {
      await $.ui.open({ id: HELP_PANE, title: 'About Sencha', focus: true, closeOnEscape: true }).catch(err => doError($, err))
    }
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const footer = await footerText($)

    const ui = $.ui.resolve(e);
    const { Box, Text } = ui;
    //const { Svg, Image } = ui as { Svg?: any; Image?: any }

    const { Svg, Image, Client, Button } = ui as { Svg?: any; Image?: any; Client?: any; Button?: any }
    const headerImage = <Header Box={Box} Text={Text} Image={Image} logo={{ png: (await $.fs.read(`${$.plugin.root}/${LOGO_PNG}`, { as: 'bytes' })).base64 }} name="SenchaReExt" version={await versionString($)} />
    const headerSvg = <Header Box={Box} Text={Text} Svg={Svg} logo={await $.fs.read(`${$.plugin.root}/${LOGO_SVG}`)} name="Sencha AI Hub" version={await versionString($)} />


    // const header = e.surface === 'desktop' || e.surface === 'vscode'
    //   ? <Header Box={Box} Text={Text} Svg={Svg} logo={await $.fs.read(`${$.plugin.root}/${LOGO_SVG}`)} name="Sencha AI Hub" version={await versionString($)} />
    //   : <Header Box={Box} Text={Text} Image={Image} logo={{ png: (await $.fs.read(`${$.plugin.root}/${LOGO_PNG}`, { as: 'bytes' })).base64 }} name="AI Hub" version={await versionString($)} />
    // // : <Header Box={Box} Text={Text} Image={Image} logo={{ png: (await $.fs.read(`${$.plugin.root}/${LOGO_PNG}`, { as: 'bytes' })).base64 }} name="AI Hub" version={await versionString($)} />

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

    if (e.surface === 'desktop' || e.surface === 'terminal' || e.surface === 'vscode') {
      const ui = $.ui.resolve(e)
      const { Box, Text, Button, Select } = ui
      const beneath = await next(e)
      //$.ui.log(`beneath ${JSON.stringify(beneath)}`)
      let marginBottom = 0;
      if (beneath.type !== 'engine') {
        marginBottom = 1
      }
      //const { Svg, Image } = ui as { Svg?: any; Image?: any }
      // const header = e.surface === 'desktop'
      //   ? <Header Box={Box} Text={Text} Svg={Svg} logo={await $.fs.read(`${$.plugin.root}/${LOGO_SVG}`)} name="Sencha AI Hub" version={await versionString($)} />
      //   : <Header Box={Box} Text={Text} Image={Image} logo={{ png: (await $.fs.read(`${$.plugin.root}/${LOGO_PNG}`, { as: 'bytes' })).base64 }} name="Sencha AI Hub" version={await versionString($)} />

      const runSkill = (name: string) => async () => {
        await openWorkflowPanes($)
        await $.command.run({ command: name, args: '' }).catch(err => doError($, err))
      }

      //const rowMarginTop = e.surface === 'vscode' ? 0.2 : 0.8
      //const rowMarginBottom = e.surface === 'vscode' ? 0.2 : 0.8

      const current = (await read($, envAtom)) ?? 'e';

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

            <Select
              key="env"                      // the element's address; e.element at ui.select
              label="Skill:"            // drawn before the current value
              options={[
                { value: 'e', label: 'select skill...' },
                { value: '/extjs-create', label: '/extjs-create' },
                { value: '/extjs-publish', label: '/extjs-publish' },
                { value: '/reext-migrate', label: '/reext-migrate' },
                { value: '/reext-create', label: '/reext-create' },
                { value: '/design-system-create', label: '/design-system-create' },
                { value: '/design-artifact-sales', label: '/design-artifact-sales' },
                { value: '/design-artifact-leads', label: '/design-artifact-leads' },
              ]}
              value={current}                // which option shows as selected
              autoFocus                      // optional: focus starts here
              onSelect={(value, e) => {
                $.ui.log(`Skill selected: ${value}`)
                update($, envAtom, () => value)
              }}
            />
            <Button key="run-skill" label="run skill" onPress={() => current === 'e'
              ? $.ui.log('Select a skill first')
              : $.command.run({ command: current.replace(/^\//, ''), args: '' }).catch(err => doError($, err))} />
          </Box>


          {/* <Box flexDirection="row" gap={0.5} marginLeft={0} marginTop={rowMarginTop} marginRight={0} marginBottom={rowMarginBottom}>
            <Button key="design-system-create" label="/design-system-create" onPress={runSkill('design-system-create')} />
            <Button key="design-artifact-sales" label="/design-artifact-sales" onPress={runSkill('design-artifact-sales')} />
            <Button key="design-artifact-leads" label="/design-artifact-leads" onPress={runSkill('design-artifact-leads')} />
          </Box>
          <Box flexDirection="row" gap={0.5} marginLeft={0} marginTop={rowMarginTop} marginRight={0} marginBottom={rowMarginBottom}>
            <Button key="extjs-create" label="/extjs-create" onPress={runSkill('extjs-create')} />
            <Button key="extjs-publish" label="/extjs-publish" onPress={runSkill('extjs-publish')} />
            <Button key="reext-migrate" label="/reext-migrate" onPress={runSkill('reext-migrate')} />
            <Button key="reext-create" label="/reext-create" onPress={runSkill('reext-create')} />
          </Box> */}
          {/* <Box flexDirection="row" gap={0.5} marginLeft={0} marginTop={rowMarginTop} marginRight={0} marginBottom={rowMarginBottom}>
            <Button key="open-sencha" label="Steps" onPress={async () => await commandSencha($).catch(err => doError($, err))} />
            <Button key="open-files" label="Files" onPress={() => $.command.run({ command: 'file-tree', args: '' }).catch(err => doError($, err))} />
            <Button key="toggle-logo" label={isLogoShown ? 'Hide logo' : 'Show logo'} onPress={() => { isLogoShown = !isLogoShown; $.ui.invalidate('ui.render') }} />
            <Button key="toggle-santa" label={isSantaShown ? 'Hide Santa' : 'Show Santa'} onPress={async () => { isSantaShown = !isSantaShown; await $.command.run({ command: 'santa', args: isSantaShown ? 'show' : 'hide' }).catch(err => doError($, err)); $.ui.invalidate('ui.render') }} />
            <Button key="toggle-snow" label={isSnowShown ? 'Hide Snow' : 'Show Snow'} onPress={async () => { isSnowShown = !isSnowShown; await $.command.run({ command: 'snow', args: isSnowShown ? 'show' : 'hide' }).catch(err => doError($, err)); $.ui.invalidate('ui.render') }} />
          </Box> */}
          <Box flexDirection="row" gap={0.5} marginLeft={0} marginTop={rowMarginTop} marginRight={0} marginBottom={0}>
            <Button key="open-sencha" label="Steps" onPress={async () => await commandSencha($).catch(err => doError($, err))} />
            <Button key="open-files" label="Files" onPress={() => $.command.run({ command: 'file-tree', args: '' }).catch(err => doError($, err))} />

            <Box flexGrow={1}></Box>
            <Text size="caption" color="#fb923c" dimColor>{footer}</Text>
          </Box>
          {beneath}
        </Box>
      )
    }

    // if (e.surface === 'vscode') {
    //   const { Box, Text, Button } = $.ui.resolve(e);
    //   let marginBottom = 0;
    //   return (
    //     <Box flexDirection="column" marginLeft={0} marginTop={0} marginBottom={marginBottom}>
    //       {header}
    //       <Box flexDirection="row" marginTop={0} marginRight={0} marginBottom={0} marginLeft={0}>
    //         <Box marginLeft={0} >
    //           <Button key="open-sencha" label="Steps" onPress={async () => await commandSencha($).catch(err => doError($, err))} />

    //           {/* <Button key="open-sencha" label="Steps" onPress={() => {
    //             $.ui.log('showing Sencha pane')
    //             $.command.run({ command: 'show-pane', args: '' }).catch(err => doError($, err))
    //           }} /> */}
    //         </Box>
    //         <Box marginLeft={1} >
    //           <Button key="open-files" label="Files" onPress={() => $.command.run({ command: 'file-tree', args: '' }).catch(err => doError($, err))} />
    //         </Box>
    //       </Box>


    //     </Box>
    //   )
    // }

    if (e.surface === 'mobile') {
      const { Box, Text, Button } = $.ui.resolve(e)
      let marginBottom = 0;
      return (
        <Box flexDirection="column" marginLeft={0} marginTop={0} marginBottom={marginBottom}>
          <Text>mobile</Text>

          <Box marginLeft={1} >
            <Button key="open-sencha" label="Steps" onPress={() => $.command.run({ command: 'show-pane', args: '' }).catch(err => doError($, err))} />
          </Box>

        </Box>
      )
    }

    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  //    size?: "caption" | "footnote" | "body" | "heading" | "title";

  // Pane messages
  on('ui.message', { element: 'clear' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
    if ((e.data as { press?: boolean }).press === true) {
      void clearAll($).catch(err => doError($, err))
    }
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('ui.message', { element: 'close' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
    if ((e.data as { press?: boolean }).press === true) {
      await $.ui.close({ id: PANE }).catch(() => undefined)
    }
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('ui.message', { element: 'bottom' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
    if ((e.data as { press?: boolean }).press === true) {
      await $.ui.scroll({ in: PANE, to: 'end' })
    }
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('ui.message', { element: 'top' }, async ($: EngineInterface, e: Frozen<Args<'ui.message'>>, next: Next<'ui.message'>) => {
    if ((e.data as { press?: boolean }).press === true) {
      await $.ui.scroll({ in: PANE, to: 'start' })
    }
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });


  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e, next) => {
    // $.ui.log('ui.render Pane')
    const { Box, Text } = $.ui.resolve(e)
    try {
      const allExpanded = sections().length > 0 && sections().every(s => s.expanded)
      const top = (Client: any, surface: RenderSurface) => (
        <Box flexDirection="row" marginTop={1}>
          <Client key="bottom" module="./components/button.tsx" props={{ id: 'bottom', label: 'go to bottom', dim: false, surface, place: 'pane', hint: 'go to the bottom of the panel' } satisfies ButtonProps} />
          <Client key="clear" module="./components/button.tsx" props={{ id: 'clear', label: 'clear', dim: false, surface, place: 'pane', hint: 'Clear All Steps' } satisfies ButtonProps} />
          <Box flexGrow={1} />
          <Client key="close" module="./components/button.tsx" props={{ id: 'close', label: 'close', dim: false, surface, place: 'pane', hint: 'Close' } satisfies ButtonProps} />
        </Box>
      )
      const test = (Client: any, surface: RenderSurface) => (
        <Box flexDirection="row" marginTop={1}>
          <Client key="test" module="./components/button.tsx" props={{ id: 'test', label: 'Test', dim: false, surface, place: 'pane', hint: 'Add 10 test sections' } satisfies ButtonProps} />
          <Client key="add-section" module="./components/button.tsx" props={{ id: 'add-section', label: 'Add Section', dim: false, surface, place: 'pane', hint: 'Add Section' } satisfies ButtonProps} />
          <Client key="add-item-latest" module="./components/button.tsx" props={{ id: 'add-item-latest', label: 'Add Item to Latest Section', dim: false, surface, place: 'pane', hint: 'Add Item' } satisfies ButtonProps} />
          <Client key="toggle" module="./components/button.tsx" props={{ id: 'toggle', label: allExpanded ? 'Collapse All' : 'Expand All', dim: false, surface, place: 'pane', hint: 'Toggle' } satisfies ButtonProps} />
        </Box>
      )
      const bottom = (Client: any, surface: RenderSurface) => (
        <Box flexDirection="row" marginTop={1}>
          <Client key="top" module="./components/button.tsx" props={{ id: 'top', label: 'go to top', dim: false, surface, place: 'pane', hint: 'go to the top of the panel' } satisfies ButtonProps} />
        </Box>
      )

      if (e.surface === 'desktop' || e.surface === 'terminal') {
        const ui = $.ui.resolve(e)
        const { Box, Text, Client } = ui
        const dropped: string[] = []
        const expander = expanderProps(dropped)
        if (dropped.length > 0) $.ui.log(`expander props: dropped ${dropped.join(', ')}`)
        const { Svg, Image } = ui as { Svg?: any; Image?: any }
        const header = e.surface === 'desktop'
          ? <Header Box={Box} Text={Text} Svg={Svg} logo={await $.fs.read(`${$.plugin.root}/${LOGO_SVG}`)} name="Sencha" version={await versionString($)} />
          : <Header Box={Box} Text={Text} Image={Image} logo={{ png: (await $.fs.read(`${$.plugin.root}/${LOGO_PNG}`, { as: 'bytes' })).base64 }} name="Sencha" version={await versionString($)} />
        return (
          <Box flexDirection="column">
            <Box flexDirection="row">
              {header}
              <Box marginLeft={2}><HoverHint Box={Box} Text={Text} hint={hoverHints.pane} /></Box>
            </Box>
            <Box marginTop={1}><Text color="cyan" dimColor>{`session: ${sessionId}`}</Text></Box>
            {top(Client, e.surface)}
            {test(Client, e.surface)}
            <Box marginTop={1}><Text color="yellow" italic>STEPS</Text></Box>
            {dropped.length > 0 ? <Box marginTop={1}><Text color="error">{`expander props: dropped ${dropped.join(', ')}`}</Text></Box> : null}
            <Client key="expander" module="./components/expander.tsx" props={expander satisfies ExpanderProps} />
            {bottom(Client, e.surface)}
          </Box>
        )
      }

      if (e.surface === 'vscode') {
        return (<Text>vscode not yet suppoeted</Text>)
      }

      if (e.surface === 'mobile') {
        return (<Text>mobile not yet supported</Text>)
      }

      return next(e)
    }
    catch (error) {
      return (<Text>register Error</Text>)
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

}
