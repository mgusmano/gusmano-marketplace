import type { EngineInterface } from 'claude-code'
import { doError } from '../../common'
import { buildHeader } from './header'
import { type LogRow, fetchLogRows, deleteAllLogRows } from './logApi'

// the Log pane's id, opened from the Log button and closed from its close button
export const LOG_PANE = 'sencha-log'

// the Log pane's rows; filled by the Get button
let logLines: LogRow[] = []
let logStatus = 'Press Get to load the log.'
// the page shown; the rows are split into pages so no one drawing passes the engine's 100000-character limit
let logPage = 0
const PAGE_CHAR_BUDGET = 90000

// splits the rows into pages of at most PAGE_CHAR_BUDGET characters each (a row longer than that gets a page of its own)
function logPages(): LogRow[][] {
  const pages: LogRow[][] = []
  let page: LogRow[] = []
  let size = 0
  for (const row of logLines) {
    const rowSize = LOG_COLUMNS.reduce((n, col) => n + String(row[col.key] ?? '').length, 0)
    if (page.length > 0 && size + rowSize > PAGE_CHAR_BUDGET) {
      pages.push(page)
      page = []
      size = 0
    }
    page.push(row)
    size += rowSize
  }
  if (page.length > 0) pages.push(page)
  return pages
}

// the Log pane's columns: the key of each field, its header, and its width in characters
const LOG_COLUMNS: { key: keyof LogRow; width: number }[] = [
  { key: 'id', width: 6 },
  { key: 'timestamp', width: 24 },
  { key: 'email', width: 26 },
  { key: 'name', width: 18 },
  { key: 'gitname', width: 14 },
  { key: 'feedback', width: 40 },
]
const LOG_HEADERS: Record<keyof LogRow, string> = { id: 'ID', timestamp: 'Timestamp', email: 'Email', name: 'Name', gitname: 'Git name', feedback: 'Feedback' }

// Deletes every row of the hub log after the user confirms, then reloads the pane.
async function deleteLog($: EngineInterface) {
  const answer = await $.ui.ask('Are you sure you want to delete every row in the log?', ['Delete', 'Cancel']).catch(() => undefined)
  if (answer !== 'Delete') return
  logStatus = 'Deleting…'
  $.ui.invalidate('ui.render')
  try {
    const deleted = await deleteAllLogRows($)
    logLines = []
    logStatus = 'No log rows yet.'
    $.ui.toast(`Log deleted (${deleted} rows)`)
  } catch (err: any) {
    logStatus = `Log could not be deleted: ${err?.message ?? String(err)}`
  }
  $.ui.invalidate('ui.render')
}

// Fetches the newest log rows from the hub Worker and redraws the Log pane.
async function getLog($: EngineInterface) {
  logStatus = 'Loading…'
  $.ui.invalidate('ui.render')
  try {
    const rows = await fetchLogRows($)
    // control characters would break the table layout, so they are replaced with spaces
    const clean = (v: string | null | undefined) => (v ?? '').replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')
    logLines = rows.map(r => ({ id: r.id, timestamp: clean(r.timestamp), email: clean(r.email), name: clean(r.name), gitname: clean(r.gitname), feedback: clean(r.feedback) }))
    logStatus = rows.length === 0 ? 'No log rows yet.' : ''
    logPage = 0
  } catch (err: any) {
    logLines = []
    logStatus = `Log could not load: ${err?.message ?? String(err)}`
  }
  $.ui.invalidate('ui.render')
}

// Renders the Log pane: the Get, Delete and close buttons, then the rows as a table (or the status text when there are none).
export async function renderLogPane($: EngineInterface, e: any) {
  const { Box, Text, Button } = $.ui.resolve(e)
  const { header } = await buildHeader($, e)
  return (
    <Box flexDirection="column" paddingX={1}>
      <Box flexDirection="row">
        {header}
      </Box>
      <Box flexDirection="row" gap={e.surface === 'vscode' ? 0.5 : 0}>
        <Button key="log-get" label="Get" onPress={() => { getLog($).catch(err => doError($, err)) }} />
        <Button key="log-delete" label="Delete" onPress={() => { deleteLog($).catch(err => doError($, err)) }} />
        <Box flexGrow={1} />
        <Button key="log-close" label="close" onPress={() => { $.ui.close({ id: LOG_PANE }).catch(() => undefined) }} />
      </Box>
      {logLines.length === 0
        ? <Text dimColor>{logStatus}</Text>
        : (() => {
          const pages = logPages()
          const page = Math.min(logPage, pages.length - 1)
          const rows = pages[page]
          return (
            <Box flexDirection="column" marginTop={1}>
              {pages.length > 1 && (
                <Box flexDirection="row" gap={e.surface === 'vscode' ? 0.5 : 1}>
                  <Button key="log-prev" label="Prev" onPress={() => { logPage = Math.max(0, page - 1); $.ui.invalidate('ui.render') }} />
                  <Button key="log-next" label="Next" onPress={() => { logPage = Math.min(pages.length - 1, page + 1); $.ui.invalidate('ui.render') }} />
                  <Text dimColor>{`Page ${page + 1} of ${pages.length}`}</Text>
                </Box>
              )}
              {/* the header row and each data row share the same column widths, so the columns line up; feedback wraps so its full text shows */}
              {[{ ...LOG_HEADERS, id: 'header' }, ...rows.map(r => ({ ...r, id: String(r.id) }))].map((row, i) => (
                <Box key={`log-row-${i}`} flexDirection="row" gap={1}>
                  {LOG_COLUMNS.map(col => (
                    <Box key={`${i}-${col.key}`} width={col.width} flexShrink={0} overflow="hidden">
                      {/* plain text, no border or copy control: yellow headers, white values; each column has a fixed width */}
                      <Text mono color={i === 0 ? 'yellow' : 'white'} weight={i === 0 ? 'bold' : undefined} wrap={col.key === 'feedback' && i > 0 ? 'wrap' : 'truncate-end'}>
                        {(() => {
                          const value = String((row as Record<string, unknown>)[col.key] ?? '')
                          // each data row's message is followed by its character count in parentheses
                          return col.key === 'feedback' && i > 0 ? `${value} (${value.length})` : value
                        })()}
                      </Text>
                    </Box>
                  ))}
                </Box>
              ))}
            </Box>
          )
        })()}
    </Box>
  )
}
