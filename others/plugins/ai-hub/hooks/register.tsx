import type { Register, ThemeSetArgs } from 'claude-code'

const SENCHA_LOGO_SCENE = 'ai-hub-sencha-logo'
const SENCHA_LOGO_SVG = 'assets/sencha-logo.svg'
const SENCHA_BACKDROP: NonNullable<ThemeSetArgs['backdrop']> = {
  scene: SENCHA_LOGO_SCENE,
  glass: { blur: 0, tint: '#000000', opacity: 0 },
}
const WATERMARK_OPACITY = 0.12
let activeTheme: ThemeSetArgs = {}

// Keep the launcher data-driven so more skill buttons can be added without
// changing the prompt-area rendering or command dispatch.
const SKILL_BUTTONS = [
  { id: 'design-artifact-leads', label: '/design-artifact-leads', command: 'design-artifact-leads' },
] as const

const senchaLogoScene = (logo: string) => `
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="100%" height="100%" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid meet" pointer-events="none">
  <g opacity="${WATERMARK_OPACITY}" transform="translate(358 330) scale(8.5)">${logo}</g>
</svg>`

export const register: Register = on => {
  // Keep the user's active palette and glass settings while swapping in the
  // Sencha watermark, matching the Sencha plugin's backdrop behavior.
  on('theme.set', async ($, e, next) => {
    activeTheme = { ...e }
    return next({ ...e, backdrop: SENCHA_BACKDROP })
  })

  on('session.start', async ($, e, next) => {
    await $.theme.set({
      ...activeTheme,
      backdrop: SENCHA_BACKDROP,
    }).catch(err => $.ui.log(`AI Hub backdrop could not be set: ${String(err)}`))
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.surface !== 'desktop' && e.surface !== 'terminal') return next(e)

    const { Box, Button, Text } = $.ui.resolve(e)
    const beneath = await next(e)
    const buttons = SKILL_BUTTONS.map(skill => (
      <Box key={skill.id} marginRight={1}>
        <Button
          label={skill.label}
          onPress={() => $.command.run({ command: skill.command, args: '' }).catch(err => {
            $.ui.log(`AI Hub could not run /${skill.command}: ${String(err)}`)
          })}
        />
      </Box>
    ))

    return (
      <Box flexDirection="column" marginTop={0} marginBottom={1}>
        <Box flexDirection="row">
          <Text color="yellow" italic>Sencha AI Hub</Text>
        </Box>
        <Box flexDirection="row" marginTop={1}>
          {buttons}
        </Box>
        {beneath}
      </Box>
    )
  })

  on('ui.render', { component: 'Backdrop' }, async ($, e, next) => {
    if (e.props.scene !== SENCHA_LOGO_SCENE) return next(e)
    const { Svg } = $.ui.resolve(e)
    const logo = (await $.fs.read(`${$.plugin.root}/${SENCHA_LOGO_SVG}`))
      .replace(/^\s*<\?xml[^>]*\?>\s*/, '')
      .replace(/^\s*<svg\b[^>]*>/, '')
      .replace(/<\/svg>\s*$/, '')
    return <Svg source={senchaLogoScene(logo)} alt="Sencha logo watermark" />
  })
}
