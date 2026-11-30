import type { ClientModule, ClientSurface } from 'claude-code'

// The terminal's ripple: a ring that grows and fades, drawn in characters.
// (Desktop, VS Code and mobile draw an animated SVG instead.)
type Props = { phase: 'writing' | 'editing' | 'done' }

const FRAMES = ['·', '∙', '•', '●', '◉', '◎', '○', '◌', ' ']
const COLORS = { writing: 'suggestion', editing: 'warning', done: 'success' } as const
const started = new WeakSet<object>()

const Ripple: ClientModule<Props, number> = (props, surface: ClientSurface<number>) => {
  const { Text } = surface.elements
  if (!started.has(surface)) {
    started.add(surface)
    surface.every(props.phase === 'editing' ? 90 : 140, () => {
      if (surface.isMotionReduced) return
      surface.setState(((surface.state ?? 0) + 1) % FRAMES.length)
    })
  }
  const frame = surface.isMotionReduced ? 3 : (surface.state ?? 0)

  return <Text color={COLORS[props.phase]}>{FRAMES[frame]}</Text>
}

export default Ripple
