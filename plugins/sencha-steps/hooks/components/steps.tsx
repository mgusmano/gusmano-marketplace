import { CHEVRON_CLOSED, CHEVRON_OPEN, CIRCLE_FILLED, CIRCLE_NERD } from './icons'

// rows of an expanded section the host sends at a time; scrolling moves this window
export const WINDOW = 10

export type StepsItem = { text: string; color?: string; dim?: boolean; italic?: boolean }
export type StepsStatus = 'runs' | 'done' | 'fail'
export type StepsSection = {
  id: string
  title: string
  message?: string
  status?: StepsStatus
  subject?: string
  detail?: string
  // the session id, drawn in light gray ahead of the message
  session?: string
  // the subagent loop's id, for a section run by a subagent; drawn in light gray after the session id
  agent?: string
  // the label of a tool call that starts a subagent ("subagent call (type)"); drawn in amber
  subagent?: string
  // the tool_use_id of the call this section is for; drawn in light gray
  toolId?: string
  // for a section run by a subagent: the tool_use_id of the Agent call that started that subagent; light gray
  parentTool?: string
  items?: (string | StepsItem)[]
  expanded?: boolean
}
// what the host gives for a section: `items` is only the window at `offset`, `total` the whole list
export type StepsView = Omit<StepsSection, 'items'> & {
  items: (string | StepsItem)[]
  total: number
  offset: number
}
export type StepsProps = {
  sections: StepsView[]
  titleColor?: string
  itemColor?: string
  // draw rows that use the default item color with the host's code font
  itemMonospace?: boolean
  hoverBg?: string
  unicode?: boolean
  // which section the pointer is over, if any, for the hover background; the host owns hover state
  hover?: { sec: string; row: number } | null
}
type Row = { text: string; color?: string; dim?: boolean; italic?: boolean }

const toRows = (items?: (string | StepsItem)[]): Row[] =>
  (items ?? []).map(i => (typeof i === 'string' ? { text: i } : i))

// Text draws one row of plain text: control characters (newlines, carriage returns, ANSI escapes) would draw
// past the row's bounds or make the tree malformed, and a row longer than the room is cut.
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/g
const ROW_CHARS = 500
const clean = (value: string | undefined, max = ROW_CHARS): string => {
  const text = (value ?? '').replace(/\t/g, '    ').replace(CONTROL, ' ')
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

// A tree past 100,000 characters serialized unmounts the pane. The limit leaves room for the host's own wrapping.
const TREE_LIMIT = 80_000
// the smallest step keeps a short meta (the prompt's start), so a long tree never blanks the message
const CAPS: [number, number][] = [[160, 400], [80, 160], [40, 60], [24, 40]]

// the gray behind a section title: a fixed-width box, so every title fills its column
const TITLE_BG = '#2a3138'

const measure = (x: unknown): number => JSON.stringify(x)?.length ?? 0

/**
 * The sections as a list of elements, drawn with the expander's layout: a caret or dot gutter, the title column,
 * the meta column, the rows of an expanded section (windowed, with a scrollbar), and a status color on the title.
 * Called from a render with the surface's `$`/`e` (see register.tsx); the caller supplies `Box` and `Text`.
 */
export function Steps({ ui, sections, onToggle, onScroll, ...props }: { ui: any; sections: StepsView[]; onToggle?: (id: string, open: boolean) => void; onScroll?: (id: string, offset: number) => void } & Omit<StepsProps, 'sections'>): any {
  const { Box, Text, Code, Button } = ui
  const cap = WINDOW
  const caretOpen = props.unicode ? '▼' : CHEVRON_OPEN
  const caretClosed = props.unicode ? '▶' : CHEVRON_CLOSED
  const hoverOn = (sec: string, row: number) =>
    props.hover != null && props.hover.sec === sec && props.hover.row === row

  // One section: a compact header row (the root node, which is never cut), then its rows. `rows` is how many of
  // its window's rows to draw; `titleCap` and `metaCap` trim the title and the meta so every header fits the limit.
  const sectionBlock = (sec: StepsView, rows: number, titleCap: number, metaCap: number): any[] => {
    try {
      const items = toRows(sec.items).slice(0, rows)
      const hasItems = sec.total > 0
      const glyph = hasItems ? (sec.expanded ? caretOpen : caretClosed) : (props.unicode ? CIRCLE_FILLED : CIRCLE_NERD)
      const maxScroll = Math.max(0, sec.total - cap)
      const clipped = Boolean(sec.expanded) && sec.total > cap
      const shown = sec.expanded ? items : []
      const barSize = clipped ? Math.max(1, Math.round((cap * cap) / sec.total)) : 0
      const barPos = clipped && maxScroll > 0 ? Math.round((sec.offset * (cap - barSize)) / maxScroll) : 0
      const titleColor =
        sec.status === 'runs' ? 'warning'
          : sec.status === 'done' ? 'success'
            : sec.status === 'fail' ? 'error'
              : props.titleColor
      // the first column is as wide as the longest title (at least 11), so the second column lines up in every section
      const titleCol = Math.max(11, ...sections.map(s => Math.min(s.title.length, titleCap)))
      const title = clean(sec.title, titleCap)
      const subagent = sec.subagent ? clean(sec.subagent, metaCap) : ''
      const meta = clean([sec.message, sec.detail, sec.subject].filter(Boolean).join(' · '), metaCap)
      // the second column, in order: a subagent call in amber, then the rest
      const parts: { text: string; color?: string }[] = []
      if (meta) parts.push({ text: meta, color: 'white' })
      if (subagent) parts.push({ text: subagent, color: '#f59e0b' })
      const head = (
        <Box
          key={sec.id}
          flexDirection="row"
          height={1}
          overflow="hidden"
          {...(hoverOn(sec.id, 0) ? { backgroundColor: props.hoverBg } : {})}
        >
          <Box width={1} flexShrink={0}>
            {hasItems && onToggle
              ? <Button key={`glyph-${sec.id}`} plain label={glyph} onPress={() => onToggle(sec.id, !sec.expanded)} />
              : <Text color={titleColor}>{glyph}</Text>}
          </Box>
          <Box width={titleCol + 1} flexShrink={0} overflow="hidden" marginLeft={1} marginRight={1}>
            <Text color={titleColor} wrap="truncate-end">{title}</Text>
          </Box>
          {clipped && onScroll ? (
            <Box flexDirection="row" flexShrink={0}>
              <Button key={`up-${sec.id}`} label="up" onPress={() => onScroll(sec.id, Math.max(0, sec.offset - 1))} />
              <Button key={`down-${sec.id}`} label="down" onPress={() => onScroll(sec.id, Math.min(maxScroll, sec.offset + 1))} />
            </Box>
          ) : null}
          {parts.length > 0 ? (
            <Box flexDirection="row" flexShrink={1} overflow="hidden">
              {parts.map((p, i) => (
                <Text key={String(i)} color={p.color} wrap="truncate-end">{i === 0 ? p.text : `  ${p.text}`}</Text>
              ))}
            </Box>
          ) : null}
        </Box>
      )
      const rowEls = shown.map((it, i) => (
        <Box
          key={`${sec.id}-${i}`}
          flexDirection="row"
          marginBottom={i === shown.length - 1 ? 1 : 0}
          overflow="hidden"
          {...(hoverOn(sec.id, 1 + i) ? { backgroundColor: props.hoverBg } : {})}
        >
          <Box marginLeft={2} flexGrow={1} flexShrink={1} overflow="hidden">
            {it.color === undefined && props.itemMonospace
              ? <Code source={clean(it.text)} wrap="truncate-end" />
              : <Text color={it.color ?? props.itemColor} {...(it.dim ? { dimColor: true } : {})} {...(it.italic ? { italic: true } : {})} wrap="wrap">{clean(it.text)}</Text>}
          </Box>
          {clipped ? <Text>{i >= barPos && i < barPos + barSize ? '┃' : '│'}</Text> : null}
        </Box>
      ))
      return [head, ...rowEls]
    }
    catch (error: any) {
      return [<Text>{`ERROR: ${String(error)}`}</Text>]
    }
  }

  // Fit the tree to TREE_LIMIT without losing a section. Every header is drawn: the title and meta are trimmed
  // (in steps) only as far as all headers fit in 60% of the limit. The expanded rows then take what is left, and
  // are cut before anything else.
  let [titleCap, metaCap] = CAPS[CAPS.length - 1] ?? [24, 40]
  for (const [t, m] of CAPS) {
    const headers = sections.reduce((n, sec) => n + measure(sectionBlock(sec, 0, t, m)), 0)
    if (headers <= TREE_LIMIT * 0.6) { titleCap = t; metaCap = m; break }
  }
  let budget = TREE_LIMIT - sections.reduce((n, sec) => n + measure(sectionBlock(sec, 0, titleCap, metaCap)), 0)
  const blocks: any[] = []
  for (const sec of sections) {
    const base = measure(sectionBlock(sec, 0, titleCap, metaCap))
    let rows = 0
    if (sec.expanded && sec.items.length > 0) {
      // the most rows of this section that still fit: the size grows with the rows, so search for the largest
      const fits = (n: number) => measure(sectionBlock(sec, n, titleCap, metaCap)) - base <= budget
      let lo = 0
      let hi = sec.items.length
      while (lo < hi) {
        const mid = Math.floor((lo + hi + 1) / 2)
        if (fits(mid)) lo = mid
        else hi = mid - 1
      }
      rows = lo
      budget -= measure(sectionBlock(sec, rows, titleCap, metaCap)) - base
    }
    blocks.push(...sectionBlock(sec, rows, titleCap, metaCap))
  }
  return <Box flexDirection="column">{blocks}</Box>
}
