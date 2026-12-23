import type { Register, ThemeSetArgs } from 'claude-code'
import { makeColors } from './make-colors.js'

function doError($: any, e: any, next?: { error?: { kind?: string; message?: string } }) {
  const f = next?.error
  const why = f ? ` (${f.kind}: ${f.message ?? ''})` : ''
  const detail = e instanceof Error || typeof e?.message === 'string' ? `${e.name}: ${e.message}` : JSON.stringify(e)
  //$.ui.log(`doError3 error${why}: ${detail}`)
  $.ui.log(`doError3 error${why}`)
}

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
        'surface-3': '#11202e',
        'text-primary': '#f2f6f8',
        'text-secondary': '#c9d6de',
        'text-muted': '#8fa6b2'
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

// A theme only draws on an attached desktop or mobile client. Until one attaches,
// the theme is held and applied on the first turn after a surface appears.
let themeDrawn = false
// true while applyTheme runs, so a render during it doesn't start another
let applying = false

async function hasSurface($: any): Promise<boolean> {
  try {
    return (await $.session.surfaces()).length > 0
  } catch {
    return false
  }
}

async function applyTheme($: any): Promise<void> {
  try {
    const set = await $.theme.set(SENCHA_LOOK)
    themeDrawn = set.isDrawn === true
    if (!set.isDrawn) {
      $.ui.status(set.reason)
    }
  }
  catch (e) {
    $.ui.log(`catch`)
  }
}

export const register: Register = on => {

  on('session.start', async ($, e, next) => {
    const unpainted = senchaProblems.find(line => line.startsWith("Desktop won't paint"))
    if (unpainted !== undefined) {
      $.ui.toast(unpainted)
    }
    if ((await hasSurface($))) {
      const surfaces = await $.session.surfaces();
      if (surfaces.some((s: string) => s !== 'vscode')) {
        await applyTheme($)
      }
    }
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) })

  on('turn.start', async ($, e, next) => {
    if (!themeDrawn && (await hasSurface($))) {
      const surfaces = await $.session.surfaces();
      if (surfaces.some((s: string) => s !== 'vscode')) {
        await applyTheme($)
      }
    }
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) })

  // The prompt draws on every reload, not only on a turn, so retry the theme here until it is drawn.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (!themeDrawn && !applying && e.surface !== 'vscode') {
      applying = true
      try {
        await applyTheme($)
      }
      finally {
        applying = false
      }
    }
    return next(e)
  }).catch(($, e, next) => { doError($, e, next); return next(e) })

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

  // on('plugin.register', async ($, e, next) => {
  //   const set = await $.theme.set(SENCHA_LOOK)
  //   if (!set.isDrawn) {
  //     $.ui.status('reason: ' + set.reason)
  //   }
  //   return next(e)
  // }).catch(($, e, next) => { doError($, e, next); return next(e) });

  // on('theme.set', async ($, e, next) => {
  //   //activeTheme = { ...e }
  //   $.ui.log(`theme.set`)
  //   //$.ui.log(`theme.set: ${JSON.stringify(e)}`)
  //   return next({ ...e, backdrop: SENCHA_LOOK.backdrop, colors: SENCHA_LOOK.colors })
  // }).catch(($, e, next) => { doError($, e, next); return next(e) })

}
