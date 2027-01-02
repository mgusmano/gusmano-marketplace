import type { EngineInterface } from 'claude-code'
import { doError } from '../../common'
import { buildHeader } from './header'
import { LOG_URL, type LogRow, clearLogRows, fetchLogRows } from './logApi'
import { applyMaskedInput, maskedDisplay } from './maskedKey'

// the Log pane's id, opened from the Log button and closed from its close button
export const LOG_PANE = 'sencha-log'

// the Log pane's rows; filled by the Get button
let logLines: LogRow[] = []
let logStatus = 'Press Get to load the log.'
// true when logStatus is an error: it is then drawn in the same red as the other panes' error messages
let logFailed = false
// the admin read key typed in the pane: kept in memory only, sent with Get, never written to disk
let logKey = ''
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
  { key: 'email', width: 26 },
  { key: 'feedback', width: 67 },
  { key: 'timestamp', width: 24 },
  { key: 'name', width: 18 },
  { key: 'gitname', width: 14 },
]
const LOG_HEADERS: Record<keyof LogRow, string> = { id: 'ID', timestamp: 'Timestamp', email: 'Email', name: 'Name', gitname: 'Git name', feedback: 'Feedback' }

// Fetches the newest log rows from the hub Worker and redraws the Log pane.
async function getLog($: EngineInterface) {
  if (!hasLogKey($)) return
  logStatus = 'Loading…'
  logFailed = false
  $.ui.invalidate('ui.render')
  try {
    const rows = await fetchLogRows($, logKey)
    // control characters would break the table layout, so they are replaced with spaces
    const clean = (v: string | null | undefined) => (v ?? '').replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')
    logLines = rows.map(r => ({ id: r.id, timestamp: clean(r.timestamp), email: clean(r.email), name: clean(r.name), gitname: clean(r.gitname), feedback: clean(r.feedback) }))
    logStatus = rows.length === 0 ? 'No log rows yet.' : ''
    logPage = 0
  } catch (err: any) {
    logLines = []
    logStatus = `Log could not load: ${err?.message ?? String(err)}`
    logFailed = true
  }
  $.ui.invalidate('ui.render')
}

// the message shown when Get or Clear is pressed with no admin key typed
const LOG_KEY_NEEDED = 'Admin key is needed. Type it above, then press Get or Clear again.'

// true when the admin key is typed; otherwise shows the message and returns false
function hasLogKey($: EngineInterface): boolean {
  if (logKey.trim() !== '') return true
  logLines = []
  logStatus = LOG_KEY_NEEDED
  logFailed = true
  $.ui.invalidate('ui.render')
  return false
}

// Clears every row of the activity log on the Worker, then reloads the (now empty) log.
// The button's handler returns at once: the confirmation and the clear run as a separate step, so the press does not wait on the dialog.
async function clearLogs($: EngineInterface) {
  if (!hasLogKey($)) return
  // asks first: nothing is cleared unless the person answers Yes
  $.ui.ask('Clear every row of the activity log? This cannot be undone.', ['Yes', 'No'])
    .catch(() => undefined) // a dismissed dialog counts as No
    .then(answer => { if (answer === 'Yes') return runClear($) })
    .catch(err => doError($, err))
}

async function runClear($: EngineInterface) {
  logStatus = 'Clearing…'
  logFailed = false
  $.ui.invalidate('ui.render')
  try {
    await clearLogRows($, logKey)
    // the same reload Get does, so the pane shows what the Worker now holds (no rows)
    await getLog($)
  } catch (err: any) {
    $.ui.log(`Activity Log: clear failed: ${err?.message ?? String(err)}`)
    logStatus = `Log could not clear: ${err?.message ?? String(err)}`
    logFailed = true
    $.ui.invalidate('ui.render')
  }
}

// Opens the Log pane. Its rows load when Get is pressed, as before.
export async function openLogPane($: EngineInterface) {
  await $.ui.open({ id: LOG_PANE, title: 'Activity Log', focus: true, closeOnEscape: true }).catch(err => doError($, err))
}

// Renders the Log pane: the Get and close buttons, then the rows as a table (or the status text when there are none).
export async function renderLogPane($: EngineInterface, e: any) {
  const { Box, Text, Button, Input } = $.ui.resolve(e)
  const { header } = await buildHeader($, e, 'Activity Log')
  return (
    <Box flexDirection="column">
      <Box flexDirection="row">
        {header}
        <Box flexGrow={1} />
        <Button key="log-close" label="close" onPress={() => { $.ui.close({ id: LOG_PANE }).catch(() => undefined) }} />
      </Box>
      <Box flexDirection="column" width={'100%'} marginTop={1}>
        <Input
          key="log-key"
          label={'Admin key:\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0'}
          placeholder={'Enter Admin key\n' + '*Required*'}
          rows={2}
          value={maskedDisplay(logKey)}
          onInput={(value: string) => { logKey = applyMaskedInput(logKey, value); $.ui.invalidate('ui.render') }}
          onSubmit={(value: string) => { logKey = applyMaskedInput(logKey, value); getLog($).catch(err => doError($, err)) }}
        />
      </Box>
      <Box flexDirection="row" gap={e.surface === 'vscode' ? 0.5 : 0}>
        <Button key="log-get" label="Get" onPress={() => { getLog($).catch(err => doError($, err)) }} />
        <Button key="log-clear" label="Clear" onPress={() => { clearLogs($).catch(err => doError($, err)) }} />
      </Box>
      {logLines.length === 0
        ? <Text dimColor={!logFailed} color={logFailed ? '#f87171' : undefined}>{logStatus}</Text>
        : (() => {
          const pages = logPages()
          const page = Math.min(logPage, pages.length - 1)
          const rows = pages[page] ?? []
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
              {[{ ...LOG_HEADERS },...rows.map(r => ({ ...r, id: String(r.id) }))].map((row, i) => (
                <Box key={`log-row-${i}`} flexDirection="row" gap={1}>
                  {LOG_COLUMNS.map(col => (
                    <Box key={`${i}-${col.key}`} width={col.width} flexShrink={0} overflow="hidden">
                      {/* plain text, no border or copy control: yellow headers, white values; each column has a fixed width */}
                      <Text mono color={i === 0 ? 'yellow' : 'white'} weight={i === 0 ? 'bold' : undefined} wrap={col.key === 'feedback' && i > 0 ? 'wrap' : 'truncate-end'}>
                        {(() => {
                          return String((row as Record<string, unknown>)[col.key] ?? '')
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
