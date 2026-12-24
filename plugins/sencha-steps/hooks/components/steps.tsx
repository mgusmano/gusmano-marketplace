import { CHEVRON_CLOSED, CHEVRON_OPEN, CIRCLE_FILLED, CIRCLE_NERD } from './icons'
import type { Row, StepsItem, StepsProps, StepsView } from './stepsTypes'

// rows of an expanded section the host sends at a time; scrolling moves this window
export const WINDOW = 100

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

// a row's text, then its total character count in parentheses to the right (the count is of the whole text, not the cut one)
// a row's text, cut to the room it has (no character count)
const withCount = (it: Row): string => clean(it.text, it.italic ? Infinity : ROW_CHARS)

// A tree past 100,000 characters serialized unmounts the pane. The limit leaves room for the host's own wrapping.
// the host cuts a pane past ~100,000 drawn characters; the tree keeps well under that, leaving room for the header and buttons
const TREE_LIMIT = 60_000
// the smallest step keeps a short meta (the prompt's start), so a long tree never blanks the message
const CAPS: [number, number][] = [[160, 400], [80, 160], [40, 60], [24, 40]]

// the gray behind a section title: a fixed-width box, so every title fills its column
const TITLE_BG = '#2a3138'

// the characters a tree draws: every string in an element's props and children, walked recursively. Counting the
// drawn text (not the JSON of the element) is what the host's pane limit is measured in.
const measure = (x: any): number => {
  if (x == null || typeof x === 'boolean') return 0
  if (typeof x === 'string' || typeof x === 'number') return String(x).length
  if (Array.isArray(x)) return x.reduce((n: number, y) => n + measure(y), 0)
  if (typeof x === 'object') {
    const props = x.props ?? x
    return Object.values(props).reduce((n: number, v) => n + (typeof v === 'function' ? 0 : measure(v)), 0)
  }
  return 0
}

/**
 * The sections as a list of elements, drawn with the expander's layout: a caret or dot gutter, the title column,
 * the meta column, the rows of an expanded section (windowed, with a scrollbar), and a status color on the title.
 * Called from a render with the surface's `$`/`e` (see register.tsx); the caller supplies `Box` and `Text`.
 */
export function Steps({ ui, sections, onToggle, onScroll, onToggleIds, onToggleFold, ...props }: { ui: any; sections: StepsView[]; onToggle?: (id: string, open: boolean) => void; onScroll?: (id: string, offset: number) => void; onToggleIds?: (id: string, open: boolean) => void; onToggleFold?: (id: string, group: string, open: boolean) => void } & Omit<StepsProps, 'sections'>): any {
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
      // a tool call still running shows "..." in place of the caret; once done, the caret comes back
      const running = sec.title === 'tool.call' && sec.status === 'runs'
      const glyph = running ? '...' : (sec.expanded ? caretOpen : caretClosed)
      const maxScroll = Math.max(0, sec.total - cap)
      const clipped = Boolean(sec.expanded) && sec.total > cap
      const shown = sec.expanded ? items : []
      const barSize = clipped ? Math.max(1, Math.round((cap * cap) / sec.total)) : 0
      const barPos = clipped && maxScroll > 0 ? Math.round((sec.offset * (cap - barSize)) / maxScroll) : 0
      const titleColor =
        sec.title !== 'tool.call' && sec.status !== 'runs' && sec.status !== 'fail' ? (sec.title === 'turn.start' || sec.title === 'turn.complete' ? '#facc15' : '#2dd4bf')
          : sec.status === 'runs' ? 'warning'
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
      // the agent id of a tool call or prompt run in a subagent's loop, in parentheses in cyan, first
      if (sec.agent) parts.push({ text: `agent: ${clean(sec.agent, metaCap)}`, color: '#22d3ee' })
      if (meta) parts.push({ text: meta, color: 'white' })
      // a turn's id, after its message, in the agent id's colour
      if (sec.turnId && (sec.title === 'turn.start' || sec.title === 'turn.complete')) parts.push({ text: `· turn: ${clean(sec.turnId, metaCap)}`, color: '#22d3ee' })
      if (subagent) parts.push({ text: `· ${subagent}`, color: 'white' })
      const head = (
        <Box
          key={sec.id}
          flexDirection="row"
          height={1}
          overflow="hidden"
          {...(hoverOn(sec.id, 0) ? { backgroundColor: props.hoverBg } : {})}
        >
          <Box width={5} flexShrink={0} height={1} overflow="hidden">
            {onToggle
              ? <Button key={`glyph-${sec.id}`} label={glyph} hover={{ color: 'white' }} onPress={() => onToggle(sec.id, !sec.expanded)} />
              : <Text color={titleColor}>{` ${glyph}`}</Text>}
          </Box>
          <Box width={titleCol - 2} flexShrink={0} overflow="hidden" marginRight={1}>
            <Text color={titleColor} wrap="truncate-end">{title}</Text>
          </Box>
          {clipped && onScroll ? (
            <Box flexDirection="row" flexShrink={0} height={1}>
              <Box width={5} flexShrink={0} height={1}>
                <Button key={`top-${sec.id}`} label="⤒" onPress={() => onScroll(sec.id, 0)} />
              </Box>
              <Box width={5} flexShrink={0} height={1}>
                <Button key={`up-${sec.id}`} label="↑" onPress={() => onScroll(sec.id, Math.max(0, sec.offset - 1))} />
              </Box>
              <Box width={5} flexShrink={0} height={1}>
                <Button key={`down-${sec.id}`} label="↓" onPress={() => onScroll(sec.id, Math.min(maxScroll, sec.offset + 1))} />
              </Box>
              <Box width={5} flexShrink={0} height={1}>
                <Button key={`bottom-${sec.id}`} label="⤓" onPress={() => onScroll(sec.id, maxScroll)} />
              </Box>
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
          marginBottom={0}
          overflow="hidden"
          {...(hoverOn(sec.id, 1 + i) ? { backgroundColor: props.hoverBg } : {})}
        >
          <Box marginLeft={5} flexGrow={1} flexShrink={1} overflow="hidden">
            {it.fold !== undefined && onToggleFold
              ? <Box flexDirection="row" height={1} marginBottom={it.foldOpen ? 0 : 1} overflow="hidden">
                  <Box width={5} flexShrink={0} height={1} overflow="hidden">
                    <Button key={`fold-${sec.id}-${it.fold}`} label={it.foldOpen ? caretOpen : caretClosed} hover={{ color: 'white' }} onPress={() => onToggleFold(sec.id, it.fold as string, !it.foldOpen)} />
                  </Box>
                  <Text color={it.color ?? props.itemColor} {...(it.italic === false ? {} : { italic: true })} wrap="wrap">{withCount(it)}</Text>
                </Box>
              : it.idsToggle && onToggleIds
              ? <Box flexDirection="row" height={1} marginBottom={it.idsOpen ? 0 : 0.5} overflow="hidden">
                  <Box width={5} flexShrink={0} height={1} overflow="hidden">
                    <Button key={`ids-${sec.id}`} label={it.idsOpen ? caretOpen : caretClosed} hover={{ color: '#93c5fd' }} onPress={() => onToggleIds(sec.id, !it.idsOpen)} />
                  </Box>
                  <Text color={it.color}>{withCount(it)}</Text>
                </Box>
              : it.color === undefined && props.itemMonospace
              ? <Code source={withCount(it)} wrap="truncate-end" />
              : <Text color={it.color ?? props.itemColor} {...(it.dim ? { dimColor: true } : {})} {...(it.italic ? { italic: true } : {})} wrap="wrap">{withCount(it)}</Text>}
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
