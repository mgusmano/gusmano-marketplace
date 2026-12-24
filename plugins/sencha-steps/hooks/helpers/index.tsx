import type { EngineInterface, ToolCallInput } from 'claude-code'
import { addItemToLatestSection, resetSections, PROGRESS_ROW } from './sections'

export function relativeTo(cwd: string, path: string | undefined): string | undefined {
  if (!path || !cwd) return path
  const prefix = cwd.endsWith('/') ? cwd : `${cwd}/`
  return path.startsWith(prefix) ? path.slice(prefix.length) : path
}

export function subjectOf(e: ToolCallInput): string | undefined {
  switch (e.tool) {
    case 'Bash':
      return e.command
    case 'Read':
    case 'Edit':
    case 'Write':
      return e.file_path
    case 'NotebookEdit':
      return e.notebook_path
    case 'ToolSearch':
    case 'WebSearch':
      return e.query
    case 'WebFetch':
      return e.url
    default:
      return undefined
  }
}

export const PANE = 'sencha'
let cursor = 0

export function progressCursor(): number {
  return cursor
}

export async function clearAll($: any) {
  cursor = 0
  resetSections($)
}

export function startProgress(length: number) {
  cursor = length
}

export function progressFinished(items: { name?: string }[]): boolean {
  return items.length > 0 && items[items.length - 1]?.name === 'polling done'
}

export async function appendLines($: EngineInterface, items: { name?: string }[], next: number): Promise<number> {
  cursor = next
  // the tool's progress lines carry terminal escape codes (colors, cursor moves) and carriage returns; those are stripped, so no codes trail a line
  const plain = (s: string) => s
    .replace(/\x1b\][^\x07\x1b]*(\x07|\x1b\\)/g, '')
    .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '')
    .replace(/\x1b./g, '')
    .replace(/\r/g, '')
    .replace(/\[[0-9;]*m/g, '')
    .trimEnd()
  const fresh = items.flatMap(item => item.name === undefined || plain(item.name).trim() === '.' ? [] : [{ name: plain(item.name) }])
  if (fresh.length > 0) {
    for (const item of fresh) {
      await addItemToLatestSection($, item.name, undefined, undefined, PROGRESS_ROW)
    }
    await $.ui.scroll({ in: PANE, to: 'end' })
  }
  return fresh.length
}
