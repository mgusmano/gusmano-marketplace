import type { Register, EngineInterface } from 'claude-code'
import { commandBuild } from './commands/commandBuild'
import { commandPermissionTest } from './commands/commandPermissionTest'

// reports an error in the plugin's log (the same way Sencha Hub reports its own)
function doError($: EngineInterface, err: unknown) {
  const detail = err instanceof Error ? `${err.name}: ${err.message}` : JSON.stringify(err)
  $.ui.log(`error: ${detail}`)
}

export const register: Register = on => {

  // the test row above the prompt: Build 2 and Permission Test, then whatever the other plugins draw beneath it
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const { Box, Button } = $.ui.resolve(e) as { Box: any; Button: any }
    const beneath = await next(e)
    return (
      <Box flexDirection="column">
        <Box flexDirection="row" gap={0.5}>
          <Button key="build" label="Build 2" onPress={() => {
            $.ui.toast('Sencha app build running…')
            commandBuild($)
              .then((out: any) => $.ui.toast(String(out?.text ?? out)))
              .catch(err => { doError($, err); $.ui.toast(`Sencha app build failed: ${err?.message ?? String(err)}`) })
          }} />
          <Button key="permission-test" label="Permission Test" onPress={() => {
            $.ui.toast('Permission Test running…')
            commandPermissionTest($)
              .then((out: any) => $.ui.toast(String(out?.text ?? out)))
              .catch(err => { doError($, err); $.ui.toast(`Permission test failed: ${err?.message ?? String(err)}`) })
          }} />
        </Box>
        {beneath}
      </Box>
    )
  }).catch(($, e, next) => { doError($, e); return next(e) })

  // // when this session is attached (the person switches to it), write a line with its id and folder name, and whether it is logged in
  // on('session.attach', async ($, e, next) => {
  //   const sessionid = await $.session.id()
  //   const cwd = String(await $.session.cwd())
  //   const folder = cwd.split('/').filter(Boolean).pop() ?? cwd
  //   const loggedIn = (await read($, loginAtom)) !== '' ? 'logged in' : 'not logged in'
  //   lookupIdentity($, e.surface).catch(err => doError($, err))
  //   $.ui.log(JSON.stringify({ event: 'session attached', folder, sessionid, clientId: e.clientId, surface: e.surface, loggedIn }, null, 2))
  //   return next(e)
  // }).catch(($, e, next) => { doError($, e, next); return next(e) })

  // // when a client leaves this session (it switched away, or the session ended), write a line with the session's id and folder name
  // on('session.detach', async ($, e, next) => {
  //   const id = await $.session.id()
  //   const cwd = String(await $.session.cwd())
  //   const folder = cwd.split('/').filter(Boolean).pop() ?? cwd
  //   const reason = (e as { reason?: string }).reason ?? 'detached'
  //   $.ui.log(`session detached: ${folder} (id ${id}, ${e.clientId}, ${e.surface}) ${reason}`)
  //   return next(e)
  // }).catch(($, e, next) => { doError($, e, next); return next(e) })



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

  // on('ui.render', { component: 'AgentRow' }, async ($, e, next) => {
  //   $.ui.log(`AgentRow`)
  //   // the row's text is its description, with the agent id after it in parentheses in cyan (SGR escapes are drawn in the body)
  //   const { id, description } = e.props
  //   const idPart = id ? ` \x1b[36m(${id})\x1b[0m` : ''
  //   const body = `${idPart.trimStart()}${idPart ? ' ' : ''}${description ?? ''}`
  //   return next({ ...e, props: { ...e.props, body } })
  // }).catch(($, e, next) => { doError($, e, next); return next(e) });



}
