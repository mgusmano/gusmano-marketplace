import type { BoxProps, ElementTable, Register } from 'claude-code'

// ---------------------------------------------------------------------------
// Customize here
// ---------------------------------------------------------------------------

/** Shown on hover, and the button's accessible name. */
const TOOLTIP = 'mjg4 Play: writes a line to the log'

/** What a click writes to the UI log; `where` is 'pane' or 'band'. */
const logLine = (count: number, where: string) =>
  `image-button: clicked (${count}, ${where})`

/** The tooltip's look; it sits just right of the button. */
const TOOLTIP_STYLE: BoxProps = {
  borderStyle: 'round',
  borderColor: 'promptBorder',
  backgroundColor: 'userMessageBackground',
  paddingX: 1,
}

/** The pane's button. IMAGE is relative to the mod's folder: .png or .svg. */
const PANE_BUTTON: Site = {
  image: 'assets/button.svg',
  png: { columns: 12, rows: 6 },
  svg: { width: 64, height: 64 },
  tooltipGap: 1,
  style: {
    borderStyle: 'round',
    borderColor: '#7a5af8',
    backgroundColor: '#1e1b2e',
    padding: 1,
    alignItems: 'center',
    justifyContent: 'center',
    hover: { borderColor: '#d97757', backgroundColor: '#2a2540' },
  },
}

/** The button in the row above the prompt. */
const BAND_BUTTON: Site = {
  image: 'assets/button.png',
  png: { columns: 4, rows: 2 },
  svg: { width: 24, height: 24 },
  tooltipGap: 1,
  style: {
    borderStyle: 'round',
    borderColor: '#7a5af8',
    paddingX: 1,
    hover: { borderColor: '#d97757' },
  },
}

// ---------------------------------------------------------------------------

type Site = {
  image: string
  png: { columns: number; rows: number }
  svg: { width: number; height: number }
  /** Cells between the button's right edge and the tooltip. */
  tooltipGap: number
  style: BoxProps
}

type Picture =
  | { kind: 'png'; png: string }
  | { kind: 'svg'; svg: string }
  | { kind: 'missing'; why: string }

const PANE = 'image-button'
const TITLE = 'Image button'

export const register: Register = on => {
  const pictures = new Map<string, Picture>()
  let clicks = 0

  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await $.command.register({
      name: 'image-button',
      description: 'Show the image button pane',
    })
    const { CLAUDE_PLUGIN_ROOT: root } = await $.process.hookEnv()
    for (const image of new Set([PANE_BUTTON.image, BAND_BUTTON.image])) {
      const path = `${root}/${image}`
      try {
        pictures.set(
          image,
          image.toLowerCase().endsWith('.svg')
            ? { kind: 'svg', svg: String(await $.fs.read(path, { as: 'text' })) }
            : { kind: 'png', png: (await $.fs.read(path, { as: 'bytes' })).base64 },
        )
      } catch {
        pictures.set(image, { kind: 'missing', why: `Could not read ${image}` })
      }
    }
    void $.ui.open({ id: PANE, title: TITLE })

    return started
  })

  on('command.run', { command: 'image-button' }, async $ => {
    await $.ui.open({ id: PANE, title: TITLE })

    return { text: 'Image button pane opened.' }
  })

  /** The button, its picture and its hover tooltip, for one site. */
  const drawButton = (
    ui: ElementTable,
    site: Site,
    key: string,
    onPress: () => void,
  ) => {
    const { Box, Text, Button, Image } = ui
    // The terminal has no Svg: it shows the tooltip text in its place.
    const Svg = 'Svg' in ui ? ui.Svg : undefined
    const picture = pictures.get(site.image) ?? { kind: 'missing', why: 'Loading…' }

    const face =
      picture.kind === 'png' ? (
        <Image source={{ png: picture.png }} {...site.png} alt={TOOLTIP} />
      ) : picture.kind === 'svg' && Svg ? (
        <Svg source={picture.svg} {...site.svg} alt={TOOLTIP} />
      ) : picture.kind === 'svg' ? (
        <Text>{TOOLTIP}</Text>
      ) : (
        <Text dimColor>{picture.why}</Text>
      )

    return (
      // The outer Box fills the site's width; the keyed Box inside it is the
      // hover scope and is only as wide as the button, so the tooltip shows
      // while the pointer is on the button and hides once it leaves.
      <Box flexDirection="row">
        <Box
          key={`${key}-scope`}
          flexDirection="row"
          alignItems="center"
          flexGrow={0}
          flexShrink={0}
          alignSelf="flex-start"
        >
          <Button key={key} plain label={TOOLTIP} onPress={onPress}>
            <Box {...site.style}>{face}</Box>
          </Button>
          {/* In the row after the button, so it starts at the button's right
              edge whatever width a surface draws the button at. */}
          <Box
            display="none"
            marginLeft={site.tooltipGap}
            flexShrink={0}
            {...TOOLTIP_STYLE}
            hover={{ display: 'flex' }}
          >
            <Text>{TOOLTIP}</Text>
          </Box>
        </Box>
      </Box>
    )
  }

  on('ui.render', { component: 'Pane', requestId: PANE }, ($, e) =>
    drawButton($.ui.resolve(e), PANE_BUTTON, 'image-button', () => {
      clicks += 1
      $.ui.log(logLine(clicks, 'pane'))
    }),
  )

  on('ui.render', { component: 'AbovePrompt' }, ($, e, next) => {
    // A survey holds the band: give it the row.
    if (e.props.hasSurvey) return next(e)

    return drawButton($.ui.resolve(e), BAND_BUTTON, 'image-button-band', () => {
      clicks += 1
      $.ui.log(logLine(clicks, 'band'))
    })
  })
}
