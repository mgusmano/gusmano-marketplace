import { atom, read, update } from 'claude-code'
import type { Register, EngineInterface } from 'claude-code'
import { doError } from '../common'
import { commandBuild } from './commands/commandBuild'
import { commandPermissionTest } from './commands/commandPermissionTest'
import { buildHeader } from './helpers/header'
import { ABOUT_PANE, HELP_TEXT } from './helpers/help'
import { renderAboutPane } from './helpers/aboutPane'
import { renderUsagePane, openUsage, USAGE_PANE } from './helpers/usagePane'
import { renderLogPane, LOG_PANE } from './helpers/logPane'
import { footerText, refresh, refreshFooter } from './helpers/footer'
import { registeredCommands } from './helpers/commands'
import { loadSkillOptions } from './helpers/skills'
import { deleteV8, deleteEverything } from './helpers/actions'
import { logSessionStart } from './helpers/sessionLog'
import { renderFeedbackPane, FEEDBACK_PANE } from './helpers/feedbackPane'
import { renderLoginPane, loginForm, accountDetails, signOut, placePrompt, suggestLoginEmail, LOGIN_PANE, LOGIN_PROMPT } from './helpers/loginPane'
import { writeLog, clearLog } from './helpers/debug'
import { renderDebugPane, openDebugPane, DEBUG_PANE } from './helpers/debugPane'
import type { SessionIdentity } from './helpers/sessionLog'

const STEPS_PANE = 'sencha-steps'
const TREE_PANE = 'sencha-tree'
const WELCOME = 'sencha-welcome'

let userEmail = ''
let userName = ''
let userGitName = ''
let surface = ''

// the footer's cost, written by session.measure; the same atom footer.ts reads (same plugin and key)
const costAtom = atom({ plugin: 'sencha-hub', key: 'cost' } as const, null as number | null)
const skillAtom = atom({ plugin: 'sencha-hub', key: 'skill' } as const, 'e')
let openHelpId = ''
// the hover tooltips on the prompt's buttons, toggled by the ? button beside About. An atom, so the Steps pane
// (its own plugin, same plugin and key) shows its tooltips under the same switch.
const tooltipsAtom = atom({ plugin: 'sencha-hub', key: 'tooltips' } as const, false as boolean)
// the email of the account signed in from the Login pane ('' when signed out); the same atom loginPane.tsx writes
const loginAtom = atom({ plugin: 'sencha-hub', key: 'login' } as const, '' as string)
// whether the signed-in note shows the account data (expanded) or hides it (collapsed)
// (a module variable, not an atom: the host only accepts its own list of atom keys)
let accountExpanded = false

// the folder the current turn started in, read at turn.start; the Delete button works in it
let turnFolder = ''

// the session-start log is sent once it succeeds (see turn.complete)
let sessionLogged = false
// true while logSessionStart is running, so a second turn doesn't start another one
let sessionLogging = false

// the session-start identity once it has succeeded, or null before then
function sessionIdentity(): SessionIdentity | null {
  return sessionLogged ? { name: userName, gitname: userGitName, email: userEmail } : null
}

async function loginPrompt($: EngineInterface, e: any) {
  const { Box } = $.ui.resolve(e);
  const { header } = await buildHeader($, e)
  return (
    <Box flexDirection="column" borderStyle="round" paddingX={1} gap="md">
      <Box flexDirection="row">
        {header} <Box marginLeft={1}> You are not logged in.</Box>
      </Box>
      {loginForm($, e)}
    </Box>
  )
}

// the note placed after a successful sign-in from the card: who is signed in now, with a button on the right that
// expands and collapses the account data
async function loggedInNote($: EngineInterface, e: any) {
  const { Box, Button } = $.ui.resolve(e);
  const { header } = await buildHeader($, e)
  const email = await read($, loginAtom)
  const expanded = accountExpanded
  return (
    <Box key="logged-in-note" flexDirection="column" borderStyle="round" paddingX={1} gap="md">
      <Box flexDirection="row">
        {header} <Box marginLeft={1}> Now logged in as {email}</Box>
        <Box flexGrow={1} />
        <Button key="account-toggle" label={expanded ? 'Hide account' : 'Show account'} onPress={() => {
          accountExpanded = !expanded
          $.ui.invalidate('ui.render')
        }} />
      </Box>
      {expanded ? accountDetails($, e) : null}
    </Box>
  )
}

async function welcome($: EngineInterface, e: any, id: string) {
  let { Box, Text, Button } = $.ui.resolve(e);
  const { header } = await buildHeader($, e)
  return (
    <Box flexDirection="column" borderStyle="round" paddingX={1} gap="md">
      <Box flexDirection="row">
        {header} <Box marginLeft={1}> Welcome {userEmail}</Box>
      </Box>
    </Box>
  )
}

export const register: Register = on => {

  on('session.start', async ($, e, next) => {
    // await $.command.register({ name: 'sencha-hub', description: 'open the Sencha side pane' })
    // await $.command.register({ name: 'sencha-build', description: 'run a Sencha app build in this folder' })
    // await $.command.register({ name: 'sencha-permission-test', description: 'permission test example' })
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  // on('command.run', { command: 'sencha-hub' }, async $ => $.command.run({ command: STEPS_PANE, args: '' })).catch(($, e, next) => { doError($, e, next); return next(e) });
  // on('command.run', { command: 'sencha-build' }, async $ => commandBuild($)).catch(($, e, next) => { doError($, e, next); return next(e) });
  // on('command.run', { command: 'sencha-permission-test' }, async $ => commandPermissionTest($)).catch(($, e, next) => { doError($, e, next); return next(e) });

  // the folder the turn started in: a folder the turn creates is not the one it began in
  on('turn.start', async ($, e, next) => {
    turnFolder = String(((await $.process.run(['pwd'])) as { stdout: string }).stdout).trim()
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('turn.complete', async ($, e, next) => {
    await refresh($)
    // the session's identity is kept in the store, so a plugin reload (which resets module variables) does not ask the model again
    const storeKey = `sencha-hub.session-logged.${await $.session.id()}`
    if (!sessionLogged) {
      const stored = await $.store.get(storeKey)
      if (typeof stored === 'string') {
        const who = JSON.parse(stored) as SessionIdentity
        userEmail = who.email
        suggestLoginEmail(userEmail)
        userName = who.name
        userGitName = who.gitname
        sessionLogged = true
      }
    }
    if (!sessionLogged && !sessionLogging) {
      sessionLogging = true
      try {
        const who = await logSessionStart($, surface)
        if (who) {
          userEmail = who.email
          suggestLoginEmail(userEmail)
          userName = who.name
          userGitName = who.gitname
          sessionLogged = true
          await $.store.set(storeKey, JSON.stringify(who))
          // re-render so the Send buttons become enabled
          $.ui.invalidate('ui.render')
          if (surface === 'desktop') {
            await $.ui.place({ id: `${WELCOME}-1` })
            // not signed in at the start of a new session: show the sign-in form in a card too
            if ((await read($, loginAtom)) === '') {
              await placePrompt($)
            }
          }
          else if (surface === 'vscode') {
            $.ui.log(`Welcome ${who.email}`)
          }
        }
      }
      catch (err) {
        doError($, err)
      }
      finally {
        sessionLogging = false
      }
      return next(e)
    }
    else {
      $.ui.log(`session already logged`)
      return next(e)
    }
  }).catch(($, e, next) => { doError($, e, next); return next(e) });


  on('ui.render', { component: 'Placed' }, async ($, e, next) => {
    const id = e.props.id
    if (id.startsWith(`${WELCOME}-`)) {
      return welcome($, e, id)
    }
    // one placed item for sign-in: the form while signed out, and the signed-in note once signed in
    if (id.startsWith(`${LOGIN_PROMPT}-`)) {
      return (await read($, loginAtom)) === '' ? loginPrompt($, e) : loggedInNote($, e)
    }
    return next(e)
  })
  on('ui.render', { component: 'Pane', requestId: LOGIN_PANE }, async ($, e, next) => renderLoginPane($, e)).catch(($, e, next) => { doError($, e, next); return next(e) })
  on('ui.render', { component: 'Pane', requestId: FEEDBACK_PANE }, async ($, e, next) => renderFeedbackPane($, e, sessionIdentity())).catch(($, e, next) => { doError($, e, next); return next(e) })
  on('ui.render', { component: 'Pane', requestId: ABOUT_PANE }, async ($, e, next) => renderAboutPane($, e)).catch(($, e, next) => { doError($, e, next); return next(e) })
  on('ui.render', { component: 'Pane', requestId: USAGE_PANE }, async ($, e, next) => renderUsagePane($, e)).catch(($, e, next) => { doError($, e, next); return next(e) })
  on('ui.render', { component: 'Pane', requestId: LOG_PANE }, async ($, e, next) => renderLogPane($, e)).catch(($, e, next) => { doError($, e, next); return next(e) });
  on('ui.render', { component: 'Pane', requestId: DEBUG_PANE }, async ($, e, next) => renderDebugPane($, e)).catch(($, e, next) => { doError($, e, next); return next(e) })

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
    const signedInAs = await read($, loginAtom);
    const current = (await read($, skillAtom)) ?? 'e';
    const skillOptions = await loadSkillOptions($);
    const commands = await registeredCommands($);
    const hasSteps = commands.has(STEPS_PANE);
    const hasTree = commands.has(TREE_PANE);
    return (
      <Box flexDirection="column" marginLeft={0} marginTop={0} marginBottom={marginBottom}>
        <Box flexDirection="row" marginBottom={rowMarginBottom}>
          {header}
          {signedInAs !== ''
            ? <Box key="logged-in" marginLeft={1}><Text color="#22c55e">logged in</Text></Box>
            : <Box key="logged-in" marginLeft={1}><Text color="#f87171">not logged in</Text></Box>}
          {signedInAs !== ''
            ? <Box key="log-off-gap" marginLeft={0.5}>
              <Button key="log-off" label="Log off" onPress={() => { closeHelp(); signOut($).catch(err => doError($, err)) }} />
            </Box>
            : null}
          <Box flexGrow={1} />
          <Box marginLeft={1}>
            <Box key="test-debug-gap" marginRight={0.5}>
              <Button key="debug" label="Test Debug" onPress={async () => {
                closeHelp()
                await writeLog($, 'test debug', { name: 'marc' });
              }} />
            </Box>
            <Box key="login-gap" marginRight={0.5}>
              {withHelp('login', <Button key="login" label="Login" onPress={() => {
                closeHelp();
                $.ui.open({ id: LOGIN_PANE, title: 'Login', focus: true, closeOnEscape: true }).catch(err => doError($, err))
              }} />)}
            </Box>
            <Box key="feedback-gap" marginRight={0.5}>
              {withHelp('test-two', <Button key="test-two" label="Feedback" onPress={() => {
                closeHelp();
                $.ui.open({ id: FEEDBACK_PANE, title: 'Feedback', focus: true, closeOnEscape: true }).catch(err => doError($, err))
              }} />)}
            </Box>
            {tip('about', <Button key="help" label="about" onPress={() => { closeHelp(); $.ui.open({ id: ABOUT_PANE, title: 'About Sencha', focus: true, closeOnEscape: true }).catch(err => doError($, err)) }} />)}
            {helpButton('about')}
            <Box key="tip-tooltips" flexDirection="row" marginLeft={0.5}>
              <Button key="tooltips" label={tooltipsOn ? '? on' : '? off'} dimColor={!tooltipsOn} onPress={() => { closeHelp(); update($, tooltipsAtom, () => !tooltipsOn).then(() => $.ui.invalidate('ui.render')).catch(err => doError($, err)) }} />
              <Box position="absolute" top={0} left={0} width={0} display="none" hover={{ display: 'flex' }}>
                <Text size="body">{tooltipsOn ? 'Tooltips are on. Click to turn them off.' : 'Tooltips are off. Click to turn them on.'}</Text>
              </Box>
            </Box>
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
                  await $.command.run({ command: TREE_PANE, args: '' }).catch(err => doError($, err))
                  await $.command.run({ command: STEPS_PANE, args: '' }).catch(err => doError($, err))
                  await $.command.run({ command: current.replace(/^\//, ''), args: '' }).catch(err => doError($, err))
                })()
            }} />)}
            {helpButton('run-skill')}
          </Box>
        </Box>
        <Box flexDirection="row" gap={0.5} alignItems={e.surface === 'vscode' ? 'center' : undefined} marginLeft={0} marginTop={rowMarginTop} marginRight={0} marginBottom={rowMarginBottom}>
          {hasSteps && withHelp('steps', <Button key="open-sencha" label="Steps" onPress={() => { closeHelp(); $.command.run({ command: STEPS_PANE, args: '' }).catch(err => doError($, err)) }} />)}
          {hasTree && withHelp('tree', <Button key={TREE_PANE} label="Tree" onPress={() => {
            closeHelp();
            $.command.run({ command: TREE_PANE, args: '' }).catch(err => doError($, err))
          }} />)}
          {withHelp('usage', <Button key="usage" label="Usage" onPress={() => {
            closeHelp();
            openUsage($).catch(err => doError($, err))
          }} />)}

          {withHelp('log', <Button key="log" label="Log" onPress={() => {
            closeHelp();
            $.ui.open({ id: LOG_PANE, title: 'Log', focus: true, closeOnEscape: true }).catch(err => doError($, err))
          }} />)}
          <Button key="debug-pane" label="Debug" onPress={() => {
            closeHelp()
            openDebugPane($).catch(err => doError($, err))
          }} />
          <Box flexGrow={1}></Box>
          <Text size="caption" color="#fb923c" dimColor>{footer}</Text>
          {withHelp('refresh-footer', <Button key="refresh-footer" label="refresh" onPress={() => { refreshFooter($).catch(err => doError($, err)) }} />)}
        </Box>
        {/* the test row: the command test buttons, on their own line under the main row */}
        <Box flexDirection="row" gap={0.5} marginLeft={0} marginTop={rowMarginTop} marginRight={0} marginBottom={0}>
          {withHelp('build', <Button key="build" label="Build2" onPress={() => {
            closeHelp()
            $.ui.toast('Sencha app build running…')
            commandBuild($)
              .then((out: any) => $.ui.toast(String(out?.text ?? out)))
              .catch(err => { doError($, err); $.ui.toast(`Sencha app build failed: ${err?.message ?? String(err)}`) })
          }} />)}
          {withHelp('permission-test', <Button key="permission-test" label="Permission test" onPress={() => {
            closeHelp();
            $.ui.toast('Permission Test running…')
            commandPermissionTest($)
              .then((out: any) => $.ui.toast(String(out?.text ?? out)))
              .catch(err => { doError($, err); $.ui.toast(`Permission test failed: ${err?.message ?? String(err)}`) })
            // $.command.run({ command: 'sencha-permission-test', args: '' }).catch(err => doError($, err))
          }} />)}
          {withHelp('delete-v8', <Button key="delete-v8" label="delete v8 folder" onPress={() => { closeHelp(); deleteV8($).catch(err => doError($, err)) }} />)}
          {withHelp('delete-everything', <Button key="delete-everything" label="Delete" onPress={async () => { closeHelp(); await deleteEverything($, turnFolder).catch(err => doError($, err)) }} />)}
          {withHelp('reload-plugin', <Button key="reload-plugin" label="/reload-plugins" onPress={() => { closeHelp(); $.prompt.fill({ text: '/reload-plugins', mode: 'replace' }).catch(err => doError($, err)) }} />)}
          {withHelp('clear', <Button key="clear" label="/clear" onPress={() => { closeHelp(); $.prompt.fill({ text: '/clear', mode: 'replace' }).catch(err => doError($, err)) }} />)}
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

  // on('ui.render', { component: 'AgentRow' }, async ($, e, next) => {
  //   $.ui.log(`AgentRow`)
  //   // the row's text is its description, with the agent id after it in parentheses in cyan (SGR escapes are drawn in the body)
  //   const { id, description } = e.props
  //   const idPart = id ? ` \x1b[36m(${id})\x1b[0m` : ''
  //   const body = `${idPart.trimStart()}${idPart ? ' ' : ''}${description ?? ''}`
  //   return next({ ...e, props: { ...e.props, body } })
  // }).catch(($, e, next) => { doError($, e, next); return next(e) });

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

}
