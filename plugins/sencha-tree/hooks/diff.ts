// A line diff in unified format, the text the Code element draws as `format: 'diff'`.

type Op = { kind: ' ' | '+' | '-'; text: string; oldNo: number; newNo: number }
type Line = { kind: ' ' | '+' | '-'; text: string }

// Lines of context kept around each change.
const CONTEXT = 3
// Past this many cells of LCS table, the middle is shown as one remove and one add.
const MAX_CELLS = 4_000_000
// Drawn diffs stay under the Code element's character limit.
const MAX_CHARS = 90_000

function splitLines(text: string) {
  return text === '' ? [] : text.replace(/\n$/, '').split('\n')
}

function lcs(a: string[], b: string[]): Line[] {
  const n = a.length
  const m = b.length
  const w = m + 1
  const table = new Uint32Array((n + 1) * w)
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[i * w + j] = a[i] === b[j]
        ? table[(i + 1) * w + j + 1] + 1
        : Math.max(table[(i + 1) * w + j], table[i * w + j + 1])
    }
  }
  const out: Line[] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push({ kind: ' ', text: a[i] }); i++; j++
    } else if (table[(i + 1) * w + j] >= table[i * w + j + 1]) {
      out.push({ kind: '-', text: a[i] }); i++
    } else {
      out.push({ kind: '+', text: b[j] }); j++
    }
  }
  while (i < n) out.push({ kind: '-', text: a[i++] })
  while (j < m) out.push({ kind: '+', text: b[j++] })

  return out
}

// Shared lines at both ends are kept as they are; the middle is compared.
function lines(before: string[], after: string[]): Line[] {
  let head = 0
  while (head < before.length && head < after.length && before[head] === after[head]) head++
  let endA = before.length
  let endB = after.length
  while (endA > head && endB > head && before[endA - 1] === after[endB - 1]) { endA--; endB-- }

  const middleA = before.slice(head, endA)
  const middleB = after.slice(head, endB)
  const middle: Line[] = middleA.length * middleB.length > MAX_CELLS
    ? [...middleA.map(text => ({ kind: '-' as const, text })), ...middleB.map(text => ({ kind: '+' as const, text }))]
    : lcs(middleA, middleB)

  return [
    ...before.slice(0, head).map(text => ({ kind: ' ' as const, text })),
    ...middle,
    ...before.slice(endA).map(text => ({ kind: ' ' as const, text })),
  ]
}

// The changes between two texts as unified-diff hunks; '' when they match.
export function unifiedDiff(before: string, after: string) {
  if (before === after) return ''
  const numbered: Op[] = []
  let oldNo = 1
  let newNo = 1
  for (const line of lines(splitLines(before), splitLines(after))) {
    numbered.push({ ...line, oldNo, newNo })
    if (line.kind !== '+') oldNo++
    if (line.kind !== '-') newNo++
  }

  const changes = numbered.flatMap((op, i) => (op.kind === ' ' ? [] : [i]))
  if (changes.length === 0) return ''

  const last = numbered.length - 1
  const ranges: Array<[number, number]> = []
  let from = Math.max(0, changes[0] - CONTEXT)
  let to = Math.min(last, changes[0] + CONTEXT)
  for (const at of changes.slice(1)) {
    if (at - CONTEXT <= to + 1) {
      to = Math.min(last, at + CONTEXT)
    } else {
      ranges.push([from, to])
      from = Math.max(0, at - CONTEXT)
      to = Math.min(last, at + CONTEXT)
    }
  }
  ranges.push([from, to])

  const out: string[] = []
  for (const [start, end] of ranges) {
    const part = numbered.slice(start, end + 1)
    const oldCount = part.filter(op => op.kind !== '+').length
    const newCount = part.filter(op => op.kind !== '-').length
    // An empty side is numbered from the line before it, as unified diffs do.
    const oldStart = oldCount === 0 ? part[0].oldNo - 1 : part[0].oldNo
    const newStart = newCount === 0 ? part[0].newNo - 1 : part[0].newNo
    out.push(`@@ -${oldStart},${oldCount} +${newStart},${newCount} @@`)
    for (const op of part) out.push(op.kind + op.text)
  }

  return out.join('\n')
}

// Keeps whole hunks only, so a long diff still parses when drawn.
export function clipDiff(diff: string) {
  if (diff.length <= MAX_CHARS) return { text: diff, isClipped: false }
  const cut = diff.lastIndexOf('\n@@', MAX_CHARS)
  const text = cut > 0 ? diff.slice(0, cut) : ''

  return { text, isClipped: true }
}
