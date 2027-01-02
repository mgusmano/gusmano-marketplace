import { atom, read, update } from 'claude-code'
import type { Register, EngineInterface } from 'claude-code'
import { doError } from '../common'
import { buildHeader } from './helpers/header'
import { HELP_TEXT } from './helpers/help'
import { footerText, refresh, refreshFooter } from './helpers/footer'
import { registeredCommands } from './helpers/commands'
import { loadSkillNames, loadSkillOptions } from './helpers/skills'
import { deleteV8, deleteEverything } from './helpers/actions'
import { ABOUT_PANE, renderAboutPane, openAboutPane } from './helpers/aboutPane'
import { USAGE_PANE, renderUsagePane, openUsagePane } from './helpers/usagePane'
import { LOG_PANE, renderLogPane, openLogPane } from './helpers/logPane'
import { FEEDBACK_PANE, renderFeedbackPane, openFeedbackPane } from './helpers/feedbackPane'
import { DEBUG_PANE, renderDebugPane, openDebugPane } from './helpers/debugPane'
import { LOGIN_PANE, renderLoginPane, openLoginPane, WELCOME, watchLoginState, loginIsStale, inRender, restoreSignedIn, holdPrompt, isSignedInNow, prepareLoginPane, lookupIdentity } from './helpers/loginPane'
import { readIdentityRecord, sessionIdentity } from './helpers/identity'
import { readTestRow, writeTestRow } from './helpers/testRowSetting'
import { MESSAGE_PANE, openMessagePane, renderMessagePane } from './helpers/messagePane'
import { firstUrl, openLink, startUpdatePoll, updateStatusText } from './helpers/updates'

const STEPS_PANE = 'sencha-steps'
// the license type in parentheses after the email, e.g. " (PRO)"; '' when there is none
const licenseParens = (type: string): string => (type === '' ? '' : ` (${type})`)
const TREE_PANE = 'sencha-tree'
// the id prefix of a notice placed in the transcript (a refused action); its text is keyed by the part after the prefix
const NOTICE = 'sencha-notice'
const NOTICE_TEXT: Record<string, string> = { enterprise: 'Only Enterprise users can use this feature' }
let surface = ''
let openHelpId = ''
let turnFolder = ''
// the last width of the area above the prompt, so a width change is logged once
let lastPromptColumns = -1
let paneChoice = 'e'
const skillAtom = atom({ plugin: 'sencha-hub', key: 'skill' } as const, 'e')
const tooltipsAtom = atom({ plugin: 'sencha-hub', key: 'tooltips' } as const, false as boolean)
const loginAtom = atom({ plugin: 'sencha-hub', key: 'login' } as const, '' as string)
// the signed-in account's license_type, kept in step with loginAtom by the login pane
const licenseTypeAtom = atom({ plugin: 'sencha-hub', key: 'license-type' } as const, '' as string)

async function isModSkillName($: EngineInterface, name: string): Promise<boolean> {
  const skills = await loadSkillNames($)
  return skills.includes(name.replace(/^sencha-hub:/, '').toLowerCase())
}

async function isModSkillPrompt($: EngineInterface, text: string): Promise<boolean> {
  const tagged = text.match(/<command-message>\s*(?:sencha-hub:)?([^<\s]+)\s*<\/command-message>/)
  const typed = text.match(/^\s*\/([^\s]+)/)
  return isModSkillName($, tagged?.[1] ?? typed?.[1] ?? '')
}

async function openLoginDialog($: EngineInterface): Promise<void> {
  try { await prepareLoginPane($, () => lookupIdentity($, surface)) }
  catch (err) { doError($, err) }
  openLoginPane($)
}

async function openStepsPane($: EngineInterface, signedIn: boolean): Promise<void> {
  if (!signedIn) { $.ui.toast('Sign in first to open Steps'); return }
  await $.command.run({ command: STEPS_PANE, args: '' })
}

async function openTreePane($: EngineInterface, signedIn: boolean): Promise<void> {
  if (!signedIn) { $.ui.toast('Sign in first to open Tree'); return }
  await $.command.run({ command: TREE_PANE, args: '' })
}

// reads the footer numbers again a few times after a /clear or /compact, since the new session's usage may not be ready at once
function refreshFooterSoon($: EngineInterface): void {
  for (const ms of [0, 1000, 3000]) {
    (globalThis as any).setTimeout(() => { refreshFooter($).catch(() => undefined) }, ms)
  }
}

export const register: Register = on => {

  on('session.start', async ($, e, next) => {
    restoreSignedIn($).catch(err => doError($, err))
    watchLoginState($)
    startUpdatePoll($)
    await $.command.register({ name: 'test', description: 'show or hide the test row above the prompt (the T button)' })
    await refresh($)
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('prompt.submit', async ($, e, next) => {
    // a /clear typed or sent from the test row refreshes the footer (see refreshFooterSoon below)
    if (/^\s*\/clear\s*$/.test(e.text ?? '')) refreshFooterSoon($)
    const modSkill = await isModSkillPrompt($, e.text)
    if (modSkill) await restoreSignedIn($)
    if ((await read($, loginAtom)) === '' && modSkill) {
      holdPrompt(e.text)
        ; (globalThis as any).setTimeout(() => {
          openLoginPane($)
        }, 300)
      return { drop: 'Sign in first.' }
    }
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('session.measure', async ($, e, next) => {
    const result = await next(e)
    await refresh($)
    $.ui.invalidate('ui.render')
    // await take($, e.rateLimits, e.cost?.usd).catch(() => {})
    return result
  })

  // /clear starts a new session with no session.start and no turn, and /compact empties the window with no turn ending:
  // read the numbers again for both. The new session's usage may not be ready at once, so the footer is read again a few times.
  on('session.end', async ($, e, next) => {
    const r = await next(e)
    if (e.reason === 'clear') refreshFooterSoon($)
    return r
  }).catch(($, e, next) => { doError($, e, next); return next(e) })

  on('session.compact', async ($, e, next) => {
    const r = await next(e)
    if (!e.agentId) await refreshFooter($).catch(() => undefined)
    return r
  }).catch(($, e, next) => { doError($, e, next); return next(e) })

  on('command.run', async ($, e, next) => {
    const modSkill = await isModSkillName($, e.command)
    if (modSkill) await restoreSignedIn($)
    const signedIn = isSignedInNow() || (await read($, loginAtom)) !== ''
    if (!signedIn && modSkill) {
      holdPrompt(`/${e.command}${e.args ? ` ${e.args}` : ''}`)
      openLoginPane($)
      return { text: 'Sign in first. This command was not run. Use the sign-in button.' }
    }
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  // /test does exactly what the T button above the prompt does: shows or hides the test row
  on('command.run', { command: 'test' }, async $ => {
    const shown = !(await readTestRow($))
    await writeTestRow($, shown)
    $.ui.invalidate('ui.render')
    return { text: `Test row ${shown ? 'shown' : 'hidden'}.` }
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('turn.start', async ($, e, next) => {
    // $.session.cwd() asks the host for the folder; it does not spawn `pwd`, which Windows does not have
    Promise.resolve($.session.cwd())
      .then(cwd => { turnFolder = String(cwd).trim() })
      .catch(err => $.ui.log(`turn folder read failed: ${err?.message ?? String(err)}`))
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('turn.complete', async ($, e, next) => {
    await refresh($)
    await restoreSignedIn($).catch(err => doError($, err))
    await lookupIdentity($, surface)
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('ui.render', { component: 'Pane', requestId: LOGIN_PANE }, async ($, e, next) => { return renderLoginPane($, e) }).catch(($, e, next) => { doError($, e, next); return next(e) })
  on('ui.render', { component: 'Pane', requestId: FEEDBACK_PANE }, async ($, e, next) => {
    const identity = await readIdentityRecord($)
    const stored = identity ? { name: identity.name ?? '', gitname: identity.gitname ?? '' } : null
    return renderFeedbackPane($, e, sessionIdentity(), (await loginIsStale($)) ? '' : await read($, loginAtom), stored)
  }).catch(($, e, next) => { doError($, e, next); return next(e) })
  on('ui.render', { component: 'Pane', requestId: ABOUT_PANE }, async ($, e, next) => renderAboutPane($, e)).catch(($, e, next) => { doError($, e, next); return next(e) })
  on('ui.render', { component: 'Pane', requestId: USAGE_PANE }, async ($, e, next) => renderUsagePane($, e)).catch(($, e, next) => { doError($, e, next); return next(e) })
  on('ui.render', { component: 'Pane', requestId: LOG_PANE }, async ($, e, next) => renderLogPane($, e)).catch(($, e, next) => { doError($, e, next); return next(e) });
  on('ui.render', { component: 'Pane', requestId: DEBUG_PANE }, async ($, e, next) => renderDebugPane($, e)).catch(($, e, next) => { doError($, e, next); return next(e) })
  on('ui.render', { component: 'Pane', requestId: MESSAGE_PANE }, async ($, e, next) => renderMessagePane($, e)).catch(($, e, next) => { doError($, e, next); return next(e) })

  on('ui.render', { component: 'Placed' }, async ($, e, next) => {
    if (String(e.props.id).startsWith(`${NOTICE}-`)) {
      const { Box, Text } = $.ui.resolve(e)
      const { header } = await buildHeader($, e)
      const kind = String(e.props.id).slice(NOTICE.length + 1).split('-')[0] ?? ''
      return (
        <Box key="notice" flexDirection="column" borderStyle="round" paddingX={1}>
          <Box flexDirection="row">
            {header}
            <Box marginLeft={1}><Text color="#f87171">{NOTICE_TEXT[kind] ?? ''}</Text></Box>
          </Box>
        </Box>
      )
    }
    if (!String(e.props.id).startsWith(`${WELCOME}-`)) return next(e)
    const { Box, Text } = $.ui.resolve(e)
    const { header } = await buildHeader($, e)
    // the same signed-in check as the header above the prompt: a log out elsewhere counts as signed out
    const signedInAs = (await loginIsStale($)) ? '' : await read($, loginAtom)
    const licenseSuffix = signedInAs === '' ? '' : licenseParens(String(await read($, licenseTypeAtom)))
    return (
      <Box key="welcome" flexDirection="column" borderStyle="round" paddingX={1}>
        <Box flexDirection="row">
          {header}
          {signedInAs !== ''
            ? <Box key="welcome-line" marginLeft={1} flexDirection="row"><Text>Welcome</Text><Box marginLeft={1}><Text color="#22c55e">{`${signedInAs}${licenseSuffix}`}</Text></Box></Box>
            : <Box key="logged-out" marginLeft={1}><Text color="#f87171">Logged out. Log in to continue.</Text></Box>}
        </Box>
      </Box>
    )
  }).catch(($, e, next) => { doError($, e, next); return next(e) })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => inRender(async () => {
    // a redraw after the panel width changes carries the new width; log it only when it differs from the last one
    const columns = e.viewport?.columns
    if (columns !== undefined && columns !== lastPromptColumns) {
      lastPromptColumns = columns
      //$.ui.log(`sencha-hub: width above prompt is now ${columns} columns`)
    }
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
    const tip = (id: string, control: any) => (
      <Box key={`tip-${id}`} flexDirection="row">
        {control}
        {tooltipsOn
          ? <Box position="absolute" top={0} left={0} width={0} display="none" hover={{ display: 'flex' }}>
            <Text size="body">{HELP_TEXT[id]}</Text>
          </Box>
          : null}
      </Box>
    )
    const helpButton = (id: string) => (e.surface === 'vscode' && tooltipsOn
      ? <Button key={`help-${id}`} dimColor label="?" onPress={() => toggleHelp(id).catch(err => doError($, err))} />
      : null)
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
    const tooltipsOn = (await read($, tooltipsAtom)) === true;
    // the fourth row's shown/hidden choice has its own store key, so it persists across sessions
    const showTestRow = await readTestRow($);
    const sessionId = String(await $.session.id());
    // a log out made in another session shows as not logged in here (the check itself runs after this render)
    const signedInAs = (await loginIsStale($)) ? '' : await read($, loginAtom);
    const licenseSuffix = signedInAs === '' ? '' : licenseParens(String(await read($, licenseTypeAtom)));
    // the first web address in the message on the status row, if any; the Open button opens it in the browser
    const statusUrl = firstUrl(updateStatusText()) ?? '';
    const current = (await read($, skillAtom)) ?? 'e';
    const skillOptions = await loadSkillOptions($);
    const commands = await registeredCommands($);
    const hasSteps = commands.has(STEPS_PANE);
    const hasTree = commands.has(TREE_PANE);
    const paneActions: Record<string, () => void> = {
      steps: () => { openStepsPane($, signedInAs !== '').catch(err => doError($, err)) },
      tree: () => { openTreePane($, signedInAs !== '').catch(err => doError($, err)) },
      usage: () => { openUsagePane($).catch(err => doError($, err)) },
      log: () => { openLogPane($).catch(err => doError($, err)) },
      debug: () => { openDebugPane($).catch(err => doError($, err)) },
      message: () => { openMessagePane($).catch(err => doError($, err)) },
    }
    const paneOptions = [
      { value: 'e', label: 'open a pane...' },
      ...(hasSteps ? [{ value: 'steps', label: 'Steps' }] : []),
      ...(hasTree ? [{ value: 'tree', label: 'Tree' }] : []),
      { value: 'usage', label: 'Usage Statistics' },
      { value: 'log', label: 'Activity Log' },
      { value: 'debug', label: 'Debug Console' },
      { value: 'message', label: 'Hub Message Board' },
    ]
    const testRow = () => (
      <Box flexDirection="column">
      <Box flexDirection="row" gap={0.5} marginLeft={0} marginTop={1.5} marginRight={0} marginBottom={0}>
        <Box key="pane-select">
          {tip('pane-select', <Select
            key="pane-select-input"
            options={paneOptions}
            value={paneChoice}
            onSelect={(value: any) => {
              closeHelp()
              const choice = String(value)
              paneChoice = choice
              if (choice !== 'e') paneActions[choice]?.()
              $.ui.invalidate('ui.render')
            }}
          />)}
        </Box>
        {withHelp('delete-v8',<Button key="delete-v8" label="delete v8" onPress={() => { closeHelp(); deleteV8($).catch(err => doError($, err)) }} />)}
        {withHelp('delete-everything', <Button key="delete-everything" label="Delete" onPress={async () => { closeHelp(); await deleteEverything($, turnFolder).catch(err => doError($, err)) }} />)}
        {withHelp('reload-plugin', <Button key="reload-plugin" label="/reload-plugins" onPress={() => { closeHelp(); $.prompt.fill({ text: '/reload-plugins', mode: 'replace' }).catch(err => doError($, err)) }} />)}
        {withHelp('clear', <Button key="clear" label="/clear" onPress={() => { closeHelp(); $.prompt.fill({ text: '/clear', mode: 'replace' }).catch(err => doError($, err)) }} />)}
        <Box key="testrow-spacer" flexGrow={1} />
        {withHelp('refresh-footer', <Button key="refresh-footer" label="refresh" onPress={() => { refreshFooter($).catch(err => doError($, err)) }} />)}
      </Box>
      <Box key="testrow-session" flexDirection="row" marginTop={1}>
        <Text color="cyan" dimColor>{`session: ${sessionId}`}</Text>
      </Box>
      </Box>
    )
    return (
      <Box flexDirection="column" marginLeft={0} marginTop={0} marginBottom={showTestRow ? 0 : marginBottom}>
        <Box flexDirection="row" marginBottom={rowMarginBottom}>
          {header}
          <Box flexGrow={1} />
          <Box marginLeft={1}>
            {(columns === undefined || columns >= 65) ? <Box key="wide-buttons" flexDirection="row">
            <Box key="login-gap" marginRight={0.5}>
              {withHelp('login', <Button key="login" label="Log In" onPress={() => {
                closeHelp();
                openLoginDialog($).catch(err => doError($, err))
              }} />)}
            </Box>
            <Box key="feedback-gap" marginRight={0.5}>
              {withHelp('test-two', <Button key="test-two" label="Feedback" onPress={() => {
                closeHelp();
                openFeedbackPane($).catch(err => doError($, err))
              }} />)}
            </Box>
            <Box key="about-gap" marginRight={0.5}>
              {tip('about', <Button key="help" label="About" onPress={() => { closeHelp(); openAboutPane($).catch(err => doError($, err)) }} />)}
              {helpButton('about')}
            </Box>
            <Box key="tip-tooltips" flexDirection="row" marginLeft={0.5}>
              <Button key="tooltips" label="?" dimColor={!tooltipsOn} onPress={() => { closeHelp(); update($, tooltipsAtom, () => !tooltipsOn).then(() => $.ui.invalidate('ui.render')).catch(err => doError($, err)) }} />
              <Box position="absolute" top={0} left={0} width={0} display="none" hover={{ display: 'flex' }}>
                <Text size="body">{tooltipsOn ? 'Tooltips are on. Click to turn them off.' : 'Tooltips are off. Click to turn them on.'}</Text>
              </Box>
            </Box>
            </Box> : null}
          </Box>
        </Box>
        <Box flexDirection="row" gap={0.5} marginLeft={0} marginTop={rowMarginTop} marginRight={0} marginBottom={rowMarginBottom}>
          <Box>
            <Box marginRight={0.5}>
              {tip('skill', <Select
                key="skill"
                options={[
                  { value: 'e', label: 'select a skill to run...' },
                  ...skillOptions,
                ]}
                value={current}
                autoFocus
                onSelect={(value: any, e: any) => {
                  update($, skillAtom, () => value)
                }}
              />)}
            </Box>
            {tip('run-skill', <Button key="run-skill" label="Run" onPress={() => {
              closeHelp()
              current === 'e'
                ? $.ui.log('Select a skill first')
                : void (async () => {
                  // the Ext JS upgrade is for Enterprise accounts only
                  const skillName = current.replace(/^\//, '')
                  const isUpgrade = skillName === 'extjs-upgrade' || skillName.endsWith(':extjs-upgrade')
                  if (isUpgrade && String(await read($, licenseTypeAtom)) !== 'ENT') {
                    $.ui.toast('Only Enterprise users can use this feature.')
                    await $.ui.place({ id: `${NOTICE}-enterprise-${Date.now()}` }).catch(err => doError($, err))
                    return
                  }
                  if ((await read($, loginAtom)) !== '') {
                    // each plugin opens its own pane (the host refuses another plugin's pane id): Tree first, Steps second, then the skill
                    await $.command.run({ command: TREE_PANE, args: '' }).catch(err => doError($, err))
                    await $.command.run({ command: STEPS_PANE, args: '' }).catch(err => doError($, err))
                  }
                  await $.command.run({ command: current.replace(/^\//, ''), args: '' }).catch(err => doError($, err))
                })()
            }} />)}
            {helpButton('run-skill')}
          </Box>
          <Box flexGrow={1}></Box>
          {(columns === undefined || columns >= 65) ? <Text size="caption" color="#fb923c" dimColor>{footer}</Text> : null}
        </Box>
        <Box flexDirection="row" alignItems="center" marginLeft={0} marginTop={0.5} marginRight={0} marginBottom={0}>
          {signedInAs !== ''
            ? <Box key="logged-in" flexDirection="row"><Text>Welcome</Text><Box marginLeft={1}><Text color="#22c55e">{`${signedInAs}${licenseSuffix}`}</Text></Box></Box>
            : <Box key="logged-in"><Text color="#f87171">not logged in</Text></Box>}
        </Box>
        <Box flexDirection="row" alignItems="center" marginLeft={0} marginTop={1} marginRight={0} marginBottom={0}>
          {updateStatusText() !== ''
            ? <Box key="update-status" flexDirection="row" alignItems="center" flexGrow={1} borderStyle="round" paddingX={1}>
              <Text color="#c084fc" italic>{updateStatusText()}</Text>
              {statusUrl !== ''
                ? <Box key="open-link" marginLeft={1}><Button label="Open" onPress={() => { openLink($, statusUrl).catch(err => doError($, err)) }} /></Box>
                : null}
            </Box>
            : null}
        </Box>
        {showTestRow && (columns === undefined || columns >= 65) ? testRow() : null}
        {e.surface === 'vscode'
          ? <Box marginTop={0.5} height={1}><Text size="caption" color="#fb923c">{openHelp !== '' && HELP_TEXT[openHelp] !== undefined ? HELP_TEXT[openHelp] : ''}</Text></Box>
          : openHelp !== '' && HELP_TEXT[openHelp] !== undefined
            ? <Box marginTop={0.5}><Text size="caption" color="#fb923c">{HELP_TEXT[openHelp]}</Text></Box>
            : null}
        {showTestRow ? null : beneath}
      </Box>
    )
  })).catch(($, e, next) => { doError($, e, next); return next(e) });

}
