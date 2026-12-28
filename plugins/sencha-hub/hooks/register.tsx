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
import { watchLoginState, syncWithStore, loginIsStale, logoutCountdownMs, formatCountdown, inRender, renderLoginPane, loginForm, accountDetails, signOut, restoreSignedIn, placePrompt, suggestLoginEmail, holdPrompt, isSignedInNow, openLoginPane, placeLoginFormWhenReady, LOGIN_PANE, LOGIN_PROMPT, prepareLoginPane, outsideRender, loginTimedOutNow } from './helpers/loginPane'
import { clearLog } from './helpers/debug'
import { renderDebugPane, openDebugPane, DEBUG_PANE } from './helpers/debugPane'
import type { SessionIdentity } from './helpers/sessionLog'
import { readIdentityRecord, writeIdentityRecord } from './helpers/identity'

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

// the note placed after a successful sign-in from the card: who is signed in now, with a button on the right that
// expands and collapses the account data
async function loggedInNote($: EngineInterface, e: any) {
  const { Box, Text, Button } = $.ui.resolve(e);
  const { header } = await buildHeader($, e)
  const email = await read($, loginAtom)
  const expanded = accountExpanded
  return (
    <Box key="logged-in-note" flexDirection="column" borderStyle="round" paddingX={1} gap="md">
      <Box flexDirection="row">
        {header} <Box marginLeft={1}><Text>{`Now logged in as ${email}`}</Text></Box>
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

// the skills this mod ships (the folder names under skills/); only a prompt that runs one of them needs a sign-in
const MOD_SKILLS = [
  'design-artifact-leads', 'design-artifact-sales', 'design-system-create', 'extjs-artifact', 'extjs-create',
  'extjs-dependency-report', 'extjs-publish', 'extjs-rules', 'extjs-upgrade', 'reext-create', 'reext-migrate',
]
// true when the prompt runs one of this mod's skills: as <command-message>sencha-hub:<skill></command-message>, or as /<skill> at the start
function isModSkillName(name: string): boolean {
  return MOD_SKILLS.includes(name.replace(/^sencha-hub:/, '').toLowerCase())
}
function isModSkillPrompt(text: string): boolean {
  const tagged = text.match(/<command-message>\s*(?:sencha-hub:)?([^<\s]+)\s*<\/command-message>/)
  const typed = text.match(/^\s*\/([^\s]+)/)
  return isModSkillName(tagged?.[1] ?? typed?.[1] ?? '')
}

// the card shown in the transcript when a prompt is blocked for signing in: a message and a Login button that opens the Login dialog
const SIGN_IN_NEEDED = 'sencha-sign-in-needed'
async function signInNeeded($: EngineInterface, e: any) {
  const { Box, Text, Button } = $.ui.resolve(e);
  const { header } = await buildHeader($, e)
  // once signed in, the same card says who is signed in and drops the Login button
  const email = await read($, loginAtom)
  return (
    <Box key="sign-in-needed" flexDirection="column" borderStyle="round" paddingX={1} gap="md">
      <Box flexDirection="row">
        {header} <Box marginLeft={1}>{email !== ''
          ? <Text color="green">{`Logged in as ${email}`}</Text>
          : <Text color="yellow">Sign in first. This prompt was not sent. Use the sign-in button.</Text>}</Box>
        <Box flexGrow={1} />
        {email === '' ? (
          <Button key="sign-in-login" label="Sign in" onPress={() => {
            openLoginDialog($).catch(err => doError($, err))
          }} />
        ) : null}
      </Box>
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

// Looks up the Sencha Hub user's identity once, for the whole plugin: from the one identity record when it is there,
// otherwise from the model fork (then saved to that record). Called from turn.complete and from session.attach.
async function ensureIdentity($: EngineInterface, surfaceName: string): Promise<void> {
  const known = await readIdentityRecord($)
  // the record counts as complete only when name, git name and email are all there; a partial record is filled in by the fork
  if (known && known.email !== '' && known.name !== '' && known.gitname !== '') {
    userEmail = known.email
    suggestLoginEmail(userEmail)
    userName = known.name
    userGitName = known.gitname
    sessionLogged = true
    return
  }
  // apply whatever the partial record already has, so it is used even if the fork cannot answer
  if (known) {
    userEmail = known.email
    userName = known.name
    userGitName = known.gitname
    if (userEmail) suggestLoginEmail(userEmail)
  }
  if (sessionLogging) return
  sessionLogging = true
  try {
    const who = await logSessionStart($, surfaceName)
    if (who) {
      // the stored values win; the fork only supplies the pieces that are still empty
      const merged = {
        name: known?.name || who.name,
        gitname: known?.gitname || who.gitname,
        email: known?.email || who.email,
      }
      userEmail = merged.email
      suggestLoginEmail(userEmail)
      userName = merged.name
      userGitName = merged.gitname
      sessionLogged = true
      await writeIdentityRecord($, merged)
      // re-render so the Send buttons become enabled
      $.ui.invalidate('ui.render')
    }
  }
  catch (err) {
    doError($, err)
  }
  finally {
    sessionLogging = false
  }
}

// Opens the Login pane from a button. The button is a handler, so the restore and the identity lookup can write state here
// (not in the render). The pane opens after they finish.
async function openLoginDialog($: EngineInterface): Promise<void> {
  try { await prepareLoginPane($, () => ensureIdentity($, surface)) }
  catch (err) { doError($, err) }
  await $.ui.open({ id: LOGIN_PANE, title: 'Login', focus: true, closeOnEscape: true, backgroundColor: 'transparent' })
}

export const register: Register = on => {

  on('session.start', async ($, e, next) => {
    // a kept Pro or Enterprise sign-in is checked as the session opens, so "signed in" shows before any prompt runs.
    // Not awaited: the session does not wait on the Worker check; the login state updates when it returns.
    restoreSignedIn($).catch(err => doError($, err))
    // keeps this session's logged-in indicator in step with a log out made in another session
    watchLoginState($)
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  // LOGIN: when a sign-in is needed, the prompt is held and the login form is added as a placed item to the main area
  // (placeLoginFormWhenReady places the LOGIN_PROMPT item in the transcript; the Login pane also opens). The item is drawn
  // by the 'Placed' render below. Once sign-in succeeds, the held prompt is sent again.
  // signed out: the prompt does not enter. The sign-in form is shown so the person can sign in first.
  on('prompt.submit', async ($, e, next) => {
    // a kept Pro or Enterprise sign-in is restored first (checked offline), so a returning person is not asked again
    if (isModSkillPrompt(e.text)) await restoreSignedIn($)
    if ((await read($, loginAtom)) === '' && isModSkillPrompt(e.text)) {
      // the text is held and sent again once sign-in succeeds (see signIn in loginPane.tsx)
      holdPrompt(e.text)
      // the sign-in cards are placed a moment after the drop, so they land below the host's "blocked" message
      ;(globalThis as any).setTimeout(() => {
        // placePrompt($).catch(err => doError($, err))
        // the same sign-in form card as a skill typed into the prompt (not the one-line card)
        placeLoginFormWhenReady($)
        // and bring up the Login pane, so the person can sign in straight away
        openLoginPane($)
      }, 300)
      // the message itself is a JSX card with a Login button; the drop reason is plain text, so it stays short
      return { drop: 'Sign in first.' }
    }
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  // LOGIN: a skill run as a command while signed out adds the login form as a placed item to the main area
  // (placeLoginFormWhenReady) and opens the Login pane; the command is held and run after sign-in.
  // a mod skill run as a command (typed as /extjs-create, even before the session starts) is held while signed out
  on('command.run', async ($, e, next) => {
    if (isModSkillName(e.command)) await restoreSignedIn($)
    const signedIn = isSignedInNow() || (await read($, loginAtom)) !== ''
    if (!signedIn && isModSkillName(e.command)) {
      // the command is held and run again once sign-in succeeds (sendHeld runs a /name text as a command)
      holdPrompt(`/${e.command}${e.args ? ` ${e.args}` : ''}`)
      // bring up the Login pane too, and place the sign-in form in the transcript (both wait for a surface; not awaited)
      openLoginPane($)
      placeLoginFormWhenReady($)
      return { text: 'Sign in first. This command was not run. Use the sign-in button.' }
    }
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  // the folder the turn started in: a folder the turn creates is not the one it began in
  on('turn.start', async ($, e, next) => {
    // not awaited: the turn must not wait on a shell call (a wait here would hold the prompt's turn open)
    Promise.resolve($.process.run(['pwd']))
      .then(res => { turnFolder = String((res as { stdout: string }).stdout).trim() })
      .catch(err => $.ui.log(`turn folder read failed: ${err?.message ?? String(err)}`))
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  on('turn.complete', async ($, e, next) => {
    await refresh($)
    // a kept Pro or Enterprise sign-in is restored at the start too, so the login state is right before any prompt
    await restoreSignedIn($).catch(err => doError($, err))
    // the session's identity is looked up once (see ensureIdentity)
    await ensureIdentity($, surface)
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });


  on('ui.render', { component: 'Placed' }, async ($, e, next) => {
    const id = e.props.id
    if (id.startsWith(`${WELCOME}-`)) {
      return welcome($, e, id)
    }
    // LOGIN: the placed login item in the main area (added by placeLoginFormWhenReady): the form while signed out,
    // and the signed-in note once signed in
    if (id.startsWith(`${LOGIN_PROMPT}-`)) {
      // the placed item only ever shows the signed-in note. It is hidden (an empty box) when signed out, after a log out,
      // or after the timer ends the log-in, until the next sign-in
      const stale = await loginIsStale($)
      const signedIn = !loginTimedOutNow() && !stale && (await read($, loginAtom)) !== ''
      if (!signedIn) { const { Box: EmptyBox } = $.ui.resolve(e); return <EmptyBox key="login-hidden" /> }
      return loggedInNote($, e)
    }
    if (id.startsWith(`${SIGN_IN_NEEDED}-`)) {
      return signInNeeded($, e)
    }
    return next(e)
  })
  on('ui.render', { component: 'Pane', requestId: LOGIN_PANE }, async ($, e, next) => {
    return renderLoginPane($, e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) })
  on('ui.render', { component: 'Pane', requestId: FEEDBACK_PANE }, async ($, e, next) => renderFeedbackPane($, e, sessionIdentity())).catch(($, e, next) => { doError($, e, next); return next(e) })
  on('ui.render', { component: 'Pane', requestId: ABOUT_PANE }, async ($, e, next) => renderAboutPane($, e)).catch(($, e, next) => { doError($, e, next); return next(e) })
  on('ui.render', { component: 'Pane', requestId: USAGE_PANE }, async ($, e, next) => renderUsagePane($, e)).catch(($, e, next) => { doError($, e, next); return next(e) })
  on('ui.render', { component: 'Pane', requestId: LOG_PANE }, async ($, e, next) => renderLogPane($, e)).catch(($, e, next) => { doError($, e, next); return next(e) });
  on('ui.render', { component: 'Pane', requestId: DEBUG_PANE }, async ($, e, next) => renderDebugPane($, e)).catch(($, e, next) => { doError($, e, next); return next(e) })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => inRender(async () => {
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
    // a log out made in another session shows as not logged in here (the check itself runs after this render)
    const signedInAs = (await loginIsStale($)) ? '' : await read($, loginAtom);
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
          <Box flexGrow={1} />
          <Box marginLeft={1}>
            <Box key="login-gap" marginRight={0.5}>
              {withHelp('login', <Button key="login" label="Log In" onPress={() => {
                closeHelp();
                openLoginDialog($).catch(err => doError($, err))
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
                  // signed out: the Tree and Steps panes stay closed; the skill itself is held until sign-in (see command.run above)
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
        </Box>
        <Box flexDirection="row" gap={0.5} alignItems={e.surface === 'vscode' ? 'center' : undefined} marginLeft={0} marginTop={rowMarginTop} marginRight={0} marginBottom={rowMarginBottom}>
          {hasSteps && withHelp('steps', <Button key="open-sencha" label="Steps" onPress={() => {
            closeHelp()
            if (signedInAs === '') { $.ui.toast('Sign in first to open Steps'); return }
            $.command.run({ command: STEPS_PANE, args: '' }).catch(err => doError($, err))
          }} />)}
          {hasTree && withHelp('tree', <Button key={TREE_PANE} label="Tree" onPress={() => {
            closeHelp();
            if (signedInAs === '') { $.ui.toast('Sign in first to open Tree'); return }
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
  })).catch(($, e, next) => { doError($, e, next); return next(e) });

  // on('ui.render', { component: 'AgentRow' }, async ($, e, next) => {
  //   $.ui.log(`AgentRow`)
  //   // the row's text is its description, with the agent id after it in parentheses in cyan (SGR escapes are drawn in the body)
  //   const { id, description } = e.props
  //   const idPart = id ? ` \x1b[36m(${id})\x1b[0m` : ''
  //   const body = `${idPart.trimStart()}${idPart ? ' ' : ''}${description ?? ''}`
  //   return next({ ...e, props: { ...e.props, body } })
  // }).catch(($, e, next) => { doError($, e, next); return next(e) });

  // when this session is attached (the person switches to it), write a line with its id and folder name, and whether it is logged in
  on('session.attach', async ($, e, next) => {
    const id = await $.session.id()
    const cwd = String(await $.session.cwd())
    const folder = cwd.split('/').filter(Boolean).pop() ?? cwd
    const loggedIn = (await read($, loginAtom)) !== '' ? 'logged in' : 'not logged in'
    // a session with no turn yet is identified here too (the model fork can answer once the session is attached)
    ensureIdentity($, e.surface).catch(err => doError($, err))
    $.ui.log(`session attached: ${folder} (id ${id}, ${e.clientId}, ${e.surface}) ${loggedIn}`)
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) })

  // when a client leaves this session (it switched away, or the session ended), write a line with the session's id and folder name
  on('session.detach', async ($, e, next) => {
    const id = await $.session.id()
    const cwd = String(await $.session.cwd())
    const folder = cwd.split('/').filter(Boolean).pop() ?? cwd
    const reason = (e as { reason?: string }).reason ?? 'detached'
    $.ui.log(`session detached: ${folder} (id ${id}, ${e.clientId}, ${e.surface}) ${reason}`)
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) })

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
