import type { Register, ThemeSetArgs } from 'claude-code'
import { makeColors } from './make-colors.js'

function doError($: any, e: any, next?: { error?: { kind?: string; message?: string } }) {
  const f = next?.error
  const why = f ? ` (${f.kind}: ${f.message ?? ''})` : ''
  // JSON.stringify drops an Error's message, so show name and message for those
  const detail = e instanceof Error || typeof e?.message === 'string' ? `${e.name}: ${e.message}` : JSON.stringify(e)
  //$.ui.log(`doError3 error${why}: ${detail}`)
  $.ui.log(`doError3 error${why}`)
  // $.ui.log(`doError2 error:${JSON.stringify(next)}`)
}

// A cool slate look with a teal accent, in light and dark.
// const { theme, problems } = makeColors({
//   label: 'Basic slate',
//   roles: { accent: '#0f766e', danger: '#b42318', success: '#2e7d32', warning: '#b26a00', pro: '#6b46c1' },
//   light: {
//     gray: {
//       anchors: {
//         'surface-0': '#e9eef2',
//         'surface-1': '#f1f5f8',
//         'surface-2': '#f8fafc',
//         'text-primary': '#16202a',
//         'text-secondary': '#3a4754',
//         'text-muted': '#55636f',
//       },
//     },
//   },
//   dark: {
//     gray: {
//       anchors: {
//         'surface-0': '#141a20',
//         'surface-1': '#1b232a',
//         'surface-2': '#222b33',
//         'surface-3': '#29333c',
//         'text-primary': '#e8eef3',
//         'text-secondary': '#c3ccd4',
//         'text-muted': '#9aa6b1',
//       },
//     },
//   },
// })
// const LOOK: ThemeSetArgs = {
//   backdrop: {
//     scene: 'basic',
//     glass: { blur: 0, tint: '#0a1326', opacity: 0.2 }
//   },
//   colors: theme
// }

// Sencha.com look: navy surfaces and text with the Sencha green accent, in light and dark.
// Navy #072D40 and green #7DBA42 are the Sencha brand colors used in the Sencha plugin's logo.
const { theme: senchaTheme, problems: senchaProblems } = makeColors({
  label: 'Sencha',
  roles: { accent: '#7DBA42', danger: '#b42318', success: '#2e7d32', warning: '#b26a00', pro: '#6b46c1' },
  light: {
    gray: {
      anchors: {
        'surface-0': '#eaf0f3',
        'surface-1': '#f4f7f9',
        'surface-2': '#ffffff',
        'surface-3': '#ffffff',
        'text-primary': '#072D40',
        'text-secondary': '#2c4a5a',
        'text-muted': '#5b6f7a',
      },
    },
  },
  dark: {
    gray: {
      anchors: {
        'surface-0': '#010b11',
        'surface-1': '#031520',
        'surface-2': '#06202e',
        'surface-3': '#06202e',
        'text-primary': '#f2f6f8',
        'text-secondary': '#c9d6de',
        'text-muted': '#8fa6b2',
      },
    },
  },
})
const SENCHA_LOOK: ThemeSetArgs = {
  backdrop: {
    scene: 'sencha',
    glass: { blur: 0, tint: '#072D40', opacity: 0.0 }
  },
  colors: senchaTheme
}

// const SENCHA_BACKDROP: NonNullable<ThemeSetArgs['backdrop']> = {
//   scene: SENCHA_SCENE,
//   glass: { blur: 0, tint: '#000000', opacity: 0 },
// }

export const register: Register = on => {

  on('plugin.register', async ($, e, next) => {
    const set = await $.theme.set(SENCHA_LOOK)
    if (!set.isDrawn) {
      $.ui.status(set.reason)
    }
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  // on('theme.set', async ($, e, next) => {
  //   //activeTheme = { ...e }
  //   $.ui.log(`theme.set`)
  //   //$.ui.log(`theme.set: ${JSON.stringify(e)}`)
  //   return next({ ...e, backdrop: SENCHA_LOOK.backdrop, colors: SENCHA_LOOK.colors })
  // }).catch(($, e, next) => { doError($, e, next); return next(e) })

  on('session.start', async ($, e, next) => {
    //$.ui.log('session.start')
    const unpainted = senchaProblems.find(line => line.startsWith("Desktop won't paint"))
    if (unpainted !== undefined) {
      $.ui.toast(unpainted)
    }
    const set = await $.theme.set(SENCHA_LOOK)
    if (!set.isDrawn) {
      $.ui.status(set.reason)
    }
    return next(e)
  })

  on('ui.render', { component: 'Backdrop' }, async ($, e, next) => {
    if (e.surface !== 'desktop' && e.surface !== 'mobile') return next(e)
    if (e.props.scene !== 'sencha') return next(e)
    const { Svg } = $.ui.resolve(e)
    const scene = (logo: string) => `
      <svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 1198 525" preserveAspectRatio="xMidYMid slice" >
        <g opacity="0.04" transform="translate(200 100) scale(0.7)">${logo}</g>
      </svg>
    `
    const SENCHA_LOGO_SVG = 'assets/sencha.svg';
    const logo = await $.fs.read(`${$.plugin.root}/${SENCHA_LOGO_SVG}`)
    return (
      <Svg source={scene(logo)} alt="ReExt" isInteractive />
    )
  }).catch(($, e, next) => { doError($, e, next); return next(e) });

  // on('ui.render', { component: 'Backdrop' }, async ($, e, next) => {
  //   const senchaLogoScene = (logo: string, isShown: boolean) =>
  //     `<svg 
  //       xmlns="http://www.w3.org/2000/svg" 
  //       xmlns:xlink="http://www.w3.org/1999/xlink" 
  //       width="100%" height="100%" 
  //       viewBox="0 0 1600 1000" 
  //       preserveAspectRatio="xMidYMid meet" 
  //       pointer-events="none"
  //     >
  //       <g opacity="1.0" transform="translate(358 330) scale(8.5)">${logo}</g>
  //     </svg>`

  //   if (e.props.scene !== 'sencha2') return next(e)
  //   const WATERMARK_LOGO_SVG = 'assets/extjs-logo.svg';
  //   const SENCHA_LOGO_SVG = 'assets/sencha.svg';
  //   // `$.ui.resolve(e)` returns the union of every surface's element table; only
  //   // desktop/mobile/vscode carry `Svg` (terminal does not), so cast like the
  //   // AbovePrompt handler does elsewhere in this file.
  //   const { Svg } = $.ui.resolve(e) as { Svg?: any; Image?: any }
  //   const logo = (await $.fs.read(`${$.plugin.root}/${SENCHA_LOGO_SVG}`))
  //     .replace(/^\s*<\?xml[^>]*\?>\s*/, '')
  //     .replace(/^\s*<svg\b[^>]*>/, '')
  //     .replace(/<\/svg>\s*$/, '')
  //   //.replace('fill="#072D40"', 'fill="#7DBA42"')
  //   return <Svg source={senchaLogoScene(logo, true)} alt="Sencha logo watermark" />
  // }).catch(($, e, next) => { doError($, e, next); return next(e) });


  // Concentric rings centered in a 1600x1000 viewBox; preserveAspectRatio="xMidYMid meet" keeps the
  // center at the middle of the window at any window size.
  //   on('ui.render', { component: 'Backdrop' }, async ($, e, next) => {
  //     if (e.props.scene !== 'basic') return next(e)
  //     const { Svg } = $.ui.resolve(e) as { Svg?: any }
  //     const rings = `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid meet" pointer-events="none">
  //   <g fill="none" stroke="#0f766e" stroke-opacity="0.25" stroke-width="3">
  //     <circle cx="800" cy="500" r="120"/>
  //     <circle cx="800" cy="500" r="240"/>
  //     <circle cx="800" cy="500" r="360"/>
  //   </g>
  // </svg>`
  //     return <Svg source={rings} alt="Basic backdrop" />
  //   }).catch(($, e, next) => { doError($, e, next); return next(e) });

  // on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
  //   const ui = $.ui.resolve(e);
  //   const { Box, Text, Button } = ui;
  //   return (
  //     <Box>
  //       <Text>Basic slate theme</Text>
  //       <Button label="clear theme"
  //         onPress={async () => {
  //           $.ui.log('clicked clear theme button')
  //           await $.theme.clear()
  //         }}
  //       />
  //       <Button label="Apply Sencha theme"
  //         onPress={async () => {
  //           const set = await $.theme.set(SENCHA_LOOK)
  //           if (!set.isDrawn) $.ui.status(set.reason)
  //         }}
  //       />
  //       <Button label="Apply Look theme"
  //         onPress={async () => {
  //           const set = await $.theme.set(LOOK)
  //           if (!set.isDrawn) $.ui.status(set.reason)
  //         }}
  //       />
  //     </Box>
  //   )
  // })
}
