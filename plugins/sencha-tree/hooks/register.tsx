import { atom, read, update } from 'claude-code'
import type { EngineInterface, FsEntry, Register, Timer } from 'claude-code'

import type { Activity, Baseline, Phase } from '../types'

import { clipDiff, unifiedDiff } from './diff'
import { Header } from './header'
import { LOGO_PNG, LOGO_SVG, versionString } from '../common'

const PANE = 'sencha-tree'
const TITLE = 'Tree'

// How often the open folders are listed again, and how long a finished
// edit keeps rippling before it settles to a green dot.
const POLL_MS = 1500
const RIPPLE_MS = 2500
// A streamed call that never ran (denied, interrupted) stops showing after this.
const STALE_MS = 120000

// Folders never worth drawing.
const SKIP = new Set([
  'node_modules', '.git', '.next', 'dist', 'build', '.turbo', '.cache',
  '.DS_Store', '.sencha', 'coverage', '.playwright-mcp',
])

// Tools that change a file.
const EDIT_TOOLS = ['Edit', 'Write', 'MultiEdit', 'NotebookEdit']
// Shell commands are not told which files they touch, so the tree is scanned
// before and after each one. The scan stops at this many entries.
const SCAN_LIMIT = 3000
const MAX_SHELL_FILES = 200
// The file a streaming Edit/Write call names, once its string has closed.
const PATH_RE = /"(?:file_path|notebook_path)"\s*:\s*"((?:[^"\\]|\\.)*)"/

const activity = atom({ plugin: 'sencha-tree', key: 'activity' } as const, [], { shape: 'activity-1' })
const changed = atom({ plugin: 'sencha-tree', key: 'changed' } as const, [], { shape: 'paths-1' })
// These root folders start closed; every other folder is shown open.
const closed = atom({ plugin: 'sencha-tree', key: 'closed' } as const, ['.claude', '.opencode', 'ext'], { shape: 'paths-2' })
// Folders an edit must never open on its own: an edit inside them leaves them closed.
// Any folder named EXT (any letter case, at any depth) and everything under it: never read into the tree, never opened.
const staysClosed = (path: string) => path.split('/').some(part => part.toLowerCase() === 'ext')
// The folders an edit to `path` opens: its ancestors, minus the ones that stay closed.
const toOpen = (path: string) => ancestors(path).filter(d => !staysClosed(d))
const rev = atom({ plugin: 'sencha-tree', key: 'rev' } as const, 0, { shape: 'rev-1' })
const selected = atom({ plugin: 'sencha-tree', key: 'selected' } as const, [], { shape: 'paths-1' })
// Edited files the person has switched to show in full, rather than as a diff.
const entireFile = atom({ plugin: 'sencha-tree', key: 'entireFile' } as const, [], { shape: 'paths-1' })
// The folder the pane shows, fixed when the session starts. Only this folder is listed,
// even if the session's working folder moves (a shell `cd`, or a folder a command creates).
// the email of the account signed in from sencha-hub's Login pane ('' when signed out): read only, never written here
const loginAtom = atom({ plugin: 'sencha-hub', key: 'login' } as const, '' as string)
// Kept in an atom, not a module variable: a reload of the plugin's code empties module variables.
const baselines = atom({ plugin: 'sencha-tree', key: 'baselines' } as const, [] as Baseline[], { shape: 'baselines-1' })
// Baselines larger than this are not kept, so the diff falls back to git.
const MAX_BASELINE_CHARS = 1_000_000
// Most characters of a file the pane draws; the Code element draws up to 100,000.
const MAX_SHOWN_CHARS = 30_000
// Characters the tree's rows may draw; the pane stops near 100,000 in all, so the rest of the pane gets the remainder.
const TREE_CHARS = 30_000

// Ripple colour and row tint per phase, and the words beside the name.
const LOOK: Record<Phase, { ring: string; tint: string; text: 'suggestion' | 'warning' | 'success'; label: string }> = {
  writing: { ring: '#3B82F6', tint: '#3B82F62E', text: 'suggestion', label: 'writing…' },
  editing: { ring: '#F59E0B', tint: '#F59E0B40', text: 'warning', label: 'editing…' },
  done: { ring: '#22C55E', tint: '#22C55E26', text: 'success', label: 'saved' },
}

type Row = { path: string; name: string; depth: number; isDir: boolean }

// A folder's listing, refreshed by the poller and after edits.
const listings = new Map<string, FsEntry[]>()
let poller: Timer | undefined
let isPolling = false

async function cwd($: EngineInterface) {
  return (await $.session.cwd()).replace(/\/+$/, '')
}

// The root is always this session's working folder. It is not stored: a shared store would let another session
// (a pre-started spare session runs in its own folder) set it for this one.
async function pinnedRoot($: EngineInterface) {
  return cwd($)
}

function relative(root: string, path: string) {
  if (path.startsWith(root + '/')) return path.slice(root.length + 1)
  if (!path.startsWith('/')) return path.replace(/^\.\//, '')

  return undefined
}

function ancestors(path: string) {
  const parts = path.split('/')

  return parts.slice(0, -1).map((_, i) => parts.slice(0, i + 1).join('/'))
}

function sortEntries(entries: FsEntry[]) {
  return entries
    .filter(entry => !SKIP.has(entry.name))
    .sort((a, b) =>
      a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'dir' ? -1 : 1,
    )
}

function signature(entries: FsEntry[]) {
  return entries.map(e => `${e.name}|${e.kind}|${e.size}|${e.mtimeMs}`).join('\n')
}

async function list($: EngineInterface, root: string, dir: string) {
  const known = listings.get(dir)
  if (known) return known
  const fresh = await $.fs.list(dir === '' ? root : `${root}/${dir}`).then(sortEntries).catch(() => undefined)
  // A failed read (a file being replaced mid-write, say) is not cached as an empty folder,
  // so the next draw reads it again instead of hiding its files.
  if (fresh === undefined) return []
  listings.set(dir, fresh)

  return fresh
}

async function walk(
  $: EngineInterface, root: string, closedDirs: Set<string>, dir: string, depth: number, out: Row[],
) {
  for (const entry of await list($, root, dir)) {
    const path = dir === '' ? entry.name : `${dir}/${entry.name}`
    const isDir = entry.kind === 'dir'
    out.push({ path, name: entry.name, depth, isDir })
    // the EXT folder and its subfolders are never read into the tree, even when it is open in the stored state
    if (isDir && !closedDirs.has(path) && !staysClosed(path) && out.length < 2000) {
      await walk($, root, closedDirs, path, depth + 1, out)
    }
  }
}

async function rows($: EngineInterface, root: string, closedDirs: Set<string>) {
  const out: Row[] = []
  await walk($, root, closedDirs, '', 0, out)

  return out
}

// Lists every folder on screen again; redraws when anything on disk moved.
async function poll($: EngineInterface) {
  if (isPolling) return
  isPolling = true
  try {
    const root = await pinnedRoot($)
    let isChanged = false
    for (const [dir, old] of [...listings]) {
      const fresh = await $.fs
        .list(dir === '' ? root : `${root}/${dir}`)
        .then(sortEntries)
        .catch(() => undefined)
      if (fresh === undefined) {
        listings.delete(dir)
        isChanged = true
      } else if (signature(fresh) !== signature(old)) {
        listings.set(dir, fresh)
        isChanged = true
      }
    }
    if (isChanged) await update($, rev, n => n + 1)
  } finally {
    isPolling = false
  }
}

// Every file and folder under the root (up to SCAN_LIMIT), keyed by path, with
// a stamp that changes when the entry does. Used to see what a shell command did.
async function scan($: EngineInterface, root: string) {
  const stamps = new Map<string, string>()
  const queue = ['']
  while (queue.length > 0 && stamps.size < SCAN_LIMIT) {
    const dir = queue.shift() as string
    const entries = sortEntries(await $.fs.list(dir === '' ? root : `${root}/${dir}`).catch(() => []))
    for (const entry of entries) {
      if (stamps.size >= SCAN_LIMIT) break
      const path = dir === '' ? entry.name : `${dir}/${entry.name}`
      stamps.set(path, `${entry.kind}|${entry.size}|${entry.mtimeMs}`)
      // the EXT folder and its subfolders are not listed, so a shell scan does not read a whole framework folder
      if (entry.kind === 'dir' && !staysClosed(path)) queue.push(path)
    }
  }

  return stamps
}

// Files a shell command added or changed, between two scans.
function touchedFiles(before: Map<string, string>, after: Map<string, string>) {
  return [...after]
    .filter(([path, stamp]) => stamp.startsWith('file|') && before.get(path) !== stamp)
    .map(([path]) => path)
    .slice(0, MAX_SHELL_FILES)
}

function startPolling($: EngineInterface) {
  poller?.cancel()
  poller = $.clock.every(POLL_MS, () => void poll($).catch(() => undefined))
}

// Marks a file's phase, opens the folders down to it and scrolls it into view.
async function mark($: EngineInterface, path: string, phase: Phase) {
  const at = await $.clock.now()
  await update($, activity, list => [...list.filter(a => a.path !== path), { path, phase, at }])
  if (phase !== 'done') {
    await update($, closed, dirs => dirs.filter(d => !toOpen(path).includes(d)))
    $.clock.after(150, () => {
      void $.ui.scroll({ to: { key: `file:${path}` }, in: PANE, block: 'center' }).catch(() => undefined)
    })
  }
}

// Drops finished ripples once they have played, and streamed calls that never ran.
async function prune($: EngineInterface) {
  const now = await $.clock.now()
  await update($, activity, list =>
    list.filter(a =>
      a.phase === 'done' ? now - a.at < RIPPLE_MS : a.phase === 'editing' || now - a.at < STALE_MS,
    ),
  )
}

// The ripple: rings that grow from the dot and fade, as CSS keyframes in an SVG.
function rippleSvg(phase: Phase) {
  const { ring } = LOOK[phase]
  const ms = phase === 'editing' ? 900 : phase === 'writing' ? 1500 : 1200
  const rings = [0, 1, 2]
    .map(i => `<circle class="r" style="animation-delay:${Math.round((ms / 3) * i)}ms" cx="12" cy="9" r="8"/>`)
    .join('')

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="18" viewBox="0 0 24 18">` +
    `<style>` +
    `.r{fill:none;stroke:${ring};stroke-width:1.6;transform-origin:12px 9px;transform-box:view-box;` +
    `animation:ripple ${ms}ms cubic-bezier(0.2,0.6,0.3,1) infinite;opacity:0}` +
    `.c{fill:${ring};transform-origin:12px 9px;transform-box:view-box;animation:pulse ${ms}ms ease-in-out infinite}` +
    `@keyframes ripple{0%{transform:scale(0.2);opacity:0.95}100%{transform:scale(1);opacity:0}}` +
    `@keyframes pulse{0%,100%{transform:scale(0.85)}50%{transform:scale(1.15)}}` +
    `@media (prefers-reduced-motion:reduce){.r{animation:none;opacity:0.5;transform:scale(0.6)}.c{animation:none}}` +
    `</style>${rings}<circle class="c" cx="12" cy="9" r="3"/></svg>`
  )
}

// Opens the pane when a window is attached to this session. Returns false when none is,
// as in a headless or non-interactive session, rather than throwing.
async function openPane($: EngineInterface) {
  // signed out: the pane does not load (sencha-hub's Login pane sets the atom on sign-in)
  if ((await read($, loginAtom)) === '') return false
  const surfaces = await $.session.surfaces().catch(() => [])
  if (surfaces.length === 0) return false
  try {
    await $.ui.open({ id: PANE, title: 'Project File Tree', focus: true })
    return true
  } catch {
    return false
  }
}

// A file's text, or null when it cannot be read (missing, binary or over 4 MiB).
async function readText($: EngineInterface, path: string) {
  return await $.fs.read(path).catch(() => null)
}

// The file's text from before this session first edited it: null when the file
// did not exist, undefined when no edit has been recorded for it.
async function baselineOf($: EngineInterface, path: string) {
  const found = (await read($, baselines)).find(b => b.path === path)

  return found === undefined ? undefined : found.text
}

// Records a file's baseline once; the first recorded text is kept.
async function setBaseline($: EngineInterface, path: string, text: string | null) {
  if (text !== null && text.length > MAX_BASELINE_CHARS) return
  await update($, baselines, list =>
    list.some(b => b.path === path) ? list : [...list, { path, text }],
  )
}

// Replaces a "did not exist" marker with the text the file had when it was first edited.
async function replaceBaseline($: EngineInterface, path: string, text: string) {
  if (text.length > MAX_BASELINE_CHARS) return
  await update($, baselines, list => [...list.filter(b => b.path !== path), { path, text }])
}

// The unified diff of one file against the last commit, when a version control
// system the folder is in can give it; undefined when none can.
async function gitDiff($: EngineInterface, root: string, abs: string) {
  const copy = await $.vcs.detect({ path: root }).catch(() => null)
  if (copy === null) return undefined
  const rel = relative(copy.root, abs)
  if (rel === undefined) return undefined
  const result = await $.vcs
    .diff({ path: copy.root, vcs: copy.vcs, base: 'head', paths: [rel] })
    .catch(() => undefined)
  if (result === undefined || result.unknown !== undefined) return undefined
  // A file the diff does not name is the same as the last commit.
  const file = result.files.find(f => f.path === rel)

  return file === undefined ? '' : file.patch
}

// The file's change, and what it is compared with: this session's first text of
// the file, else the last commit for a file this session did not edit.
async function changeFor($: EngineInterface, root: string, path: string) {
  const abs = `${root}/${path}`
  const current = await readText($, abs)
  const earlier = await baselineOf($, path)
  // A file that did not exist before this session is shown as it is, not as a diff.
  if (earlier === null) return { current, isCreated: true, base: undefined, diff: undefined }
  if (earlier !== undefined) {
    return { current, isCreated: false, base: 'the start of this session', diff: unifiedDiff(earlier, current ?? '') }
  }
  const diff = await gitDiff($, root, abs)

  return diff === undefined
    ? { current, isCreated: false, base: undefined, diff: undefined }
    : { current, isCreated: false, base: 'the last commit', diff }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    listings.clear()
    await $.command.register({
      name: 'sencha-tree',
      description: 'Show the project file tree in a side pane',
    })
    void openPane($)
    startPolling($)

    return next(e)
  })

  on('command.run', { command: 'sencha-tree' }, async $ => {
    listings.clear()
    await update($, rev, n => n + 1)
    const isOpen = await openPane($)
    startPolling($)
    if (!isOpen && (await read($, loginAtom)) === '') return { text: 'Sign in first. The file tree pane was not opened.' }
    return { text: isOpen ? 'Sencha Tree pane opened' : 'No window is attached to this session, so the file tree pane cannot be shown.' }
  })

  // While the model streams an Edit/Write call, show its file as soon as the
  // path in the call's arguments is complete: before the tool even runs.
  on('turn.step', async function* ($, e, next) {
    const root = await pinnedRoot($)
    const calls = new Map<number, { buf: string; isDone: boolean }>()
    for await (const chunk of next(e)) {
      yield chunk
      if (chunk.kind === 'tool') {
        if (EDIT_TOOLS.includes(chunk.name)) calls.set(chunk.index, { buf: '', isDone: false })
      } else if (chunk.kind === 'input') {
        const call = calls.get(chunk.index)
        if (!call || call.isDone || call.buf.length > 8000) continue
        call.buf += chunk.json
        const found = PATH_RE.exec(call.buf)?.[1]
        if (found === undefined) continue
        call.isDone = true
        const raw = (() => {
          try {
            return JSON.parse(`"${found}"`) as string
          } catch {
            return found
          }
        })()
        const path = relative(root, raw)
        if (path !== undefined) await mark($, path, 'writing').catch(() => undefined)
      }
    }
  })

  on('tool.call', async ($, e, next) => {
    if (!EDIT_TOOLS.includes(e.tool)) {
      // Shell commands and MCP tools (such as the ReExt app creator) can add files without
      // an Edit or Write: scan before and after, and show the new or changed ones as saved.
      if (e.tool !== 'Bash' && !e.tool.startsWith('mcp__')) return next(e)

      const root = await pinnedRoot($)
      const before = await scan($, root).catch(() => new Map<string, string>())
      const ran = await next(e)
      const after = await scan($, root).catch(() => new Map<string, string>())
      const touched = touchedFiles(before, after)
      // A file is marked only when its text differs from its starting text, so a mark always
      // has a diff behind it. A file with no starting text yet is saved as it is now, with no
      // mark: a later edit marks it, and its diff starts from this text.
      const changedNow: string[] = []
      for (const path of touched) {
        const now = await readText($, `${root}/${path}`)
        const base = await baselineOf($, path)
        if (base === undefined) {
          await setBaseline($, path, now)
        } else if (base !== now) {
          changedNow.push(path)
        }
      }
      if (touched.length > 0) {
        for (const path of touched) {
          listings.delete('')
          for (const dir of ancestors(path)) listings.delete(dir)
        }
        for (const path of changedNow) {
          await update($, closed, dirs => dirs.filter(d => !toOpen(path).includes(d)))
          await mark($, path, 'done')
        }
        if (changedNow.length > 0) {
          await update($, changed, paths => [...paths.filter(p => !changedNow.includes(p)), ...changedNow].slice(-200))
          $.clock.after(RIPPLE_MS + 50, () => void prune($).catch(() => undefined))
        }
        await update($, rev, n => n + 1)
      } else {
        // Nothing new on disk, but a listing may still be stale: look again now.
        void poll($).catch(() => undefined)
      }

      return ran
    }
    const input = e as { file_path?: string; notebook_path?: string }
    const raw = input.file_path ?? input.notebook_path
    const root = await pinnedRoot($)
    const path = raw === undefined ? undefined : relative(root, raw)
    if (path === undefined) return next(e)

    // Keep the file's text from before this session first changed it, for the diff.
    // A file recorded as created (by a shell command) has no text yet: the text it has
    // just before this edit is where the diff starts.
    const known = await baselineOf($, path)
    if (known === undefined) {
      await setBaseline($, path, await readText($, `${root}/${path}`))
    } else if (known === null) {
      const before = await readText($, `${root}/${path}`)
      if (before !== null) await replaceBaseline($, path, before)
    }

    await mark($, path, 'editing')
    $.ui.status(`editing ${path}`)

    try {
      return await next(e)
    } finally {
      // A Write may have made the file or its folders: list them again.
      for (const dir of ['', ...ancestors(path)]) listings.delete(dir)
      // Marked only when the text now differs from the starting text: an edit that changed
      // nothing gets no mark, so a mark always has a diff behind it.
      const base = await baselineOf($, path)
      const now = await readText($, `${root}/${path}`)
      const hasChange = base !== now
      await update($, changed, paths => hasChange
        ? [...paths.filter(p => p !== path), path].slice(-200)
        : paths.filter(p => p !== path))
      await update($, rev, n => n + 1)
      if (hasChange) {
        await mark($, path, 'done')
        $.clock.after(RIPPLE_MS + 50, () => void prune($).catch(() => undefined))
      } else {
        await update($, activity, list => list.filter(a => a.path !== path))
      }
      $.ui.status(undefined)
    }
  }).catch(($, e, next) => next(e))

  // A turn's end clears streamed calls that never ran.
  on('turn.complete', async ($, e, next) => {
    await update($, activity, list => list.filter(a => a.phase !== 'writing'))

    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const els = $.ui.resolve(e)
    const { Box, Text, Button } = els
    const Svg = 'Svg' in els ? els.Svg : undefined
    const Client = 'Client' in els ? els.Client : undefined
    const Code = 'Code' in els ? els.Code : undefined
    const Image = 'Image' in els ? els.Image : undefined
    // A logo that cannot be read leaves the header without its mark.
    const logo = Svg
      ? await $.fs.read(`${$.plugin.root}/${LOGO_SVG}`).catch(() => '')
      : { png: await $.fs.read(`${$.plugin.root}/${LOGO_PNG}`, { as: 'bytes' }).then(b => b.base64).catch(() => '') }
    const version = await versionString($)

    await read($, rev)
    const root = await pinnedRoot($)
    const closedDirs = new Set(await read($, closed))
    const live = await read($, activity)
    const phases = new Map(live.map(a => [a.path, a.phase] as const))
    const done = await read($, changed)
    const doneSet = new Set(done)
    const last = done[done.length - 1]
    const all = await rows($, root, closedDirs)
    // the rows drawn stop at the character budget; the rest are counted, not drawn
    let used = 0
    let count = 0
    for (const row of all) {
      used += row.name.length + row.depth * 2 + 12
      if (used > TREE_CHARS) break
      count++
    }
    const tree = all.slice(0, count)
    const hiddenRows = all.length - count

    // The file picked in the tree: an edited one shows its diff, any other its contents.
    const [diffPath] = await read($, selected)
    const entireFiles = new Set(await read($, entireFile))
    const showFile = diffPath !== undefined && entireFiles.has(diffPath)
    const isEdited = diffPath !== undefined && doneSet.has(diffPath)
    const view = diffPath === undefined || !isEdited ? undefined : await changeFor($, root, diffPath)
    const picked = diffPath === undefined || isEdited ? undefined : await readText($, `${root}/${diffPath}`)
    const clipped = view?.diff === undefined ? undefined : clipDiff(view.diff)

    // The folder over a busy file ripples with the file's phase.
    const dirPhase = new Map<string, Phase>()
    for (const a of live) for (const dir of ancestors(a.path)) {
      if (a.phase !== 'done' || !dirPhase.has(dir)) dirPhase.set(dir, a.phase)
    }

    const toggle = (dir: string) =>
      update($, closed, dirs => dirs.includes(dir) ? dirs.filter(d => d !== dir) : [...dirs, dir])

    const ripple = (key: string, phase: Phase) =>
      Svg ? (
        <Svg source={rippleSvg(phase)} alt={`${LOOK[phase].label} ripple`} width={24} height={18} isInteractive />
      ) : Client ? (
        <Client key={`ripple:${key}:${phase}`} module="./ripple.tsx" props={{ phase }} />
      ) : (
        <Text color={LOOK[phase].text}>●</Text>
      )

    const diffBody = (text: string, format: 'source' | 'diff') =>
      Code ? (
        <Code source={text} format={format} path={diffPath} />
      ) : (
        <Box flexDirection="column">
          {text.split('\n').map((line, i) => (
            <Text key={`line:${i}`} color={line.startsWith('+') ? 'success' : line.startsWith('-') ? 'warning' : undefined}>
              {line === '' ? ' ' : line}
            </Text>
          ))}
        </Box>
      )

    return (
      <Box flexDirection="column">
        {/* the header row holds the close button at its right, as in the other panes */}
        <Box flexDirection="row" marginBottom={1}>
          <Header Box={Box} Text={Text} Svg={Svg} Image={Image} logo={logo} name={TITLE} version={version} />
          <Box flexGrow={1} />
          <Button key="close" label="close" onPress={() => $.ui.close({ id: PANE }).catch(() => undefined)} />
        </Box>
        <Box flexDirection="row" gap={1} alignItems="center">
          {/* <Text dimColor>auto-refresh {POLL_MS / 1000}s</Text> */}
          <Text dimColor wrap="truncate-start">{root}</Text>
        </Box>
        {/* <Text dimColor wrap="truncate-start">{root}</Text> */}

        {live.filter(a => a.phase !== 'done').map(a => (
          <Box key={`now:${a.path}`} flexDirection="row" gap={1} alignItems="center" backgroundColor={LOOK[a.phase].tint}>
            {ripple(`now:${a.path}`, a.phase)}
            <Text color={LOOK[a.phase].text} weight="bold" wrap="truncate-start">
              {a.phase === 'writing' ? 'Claude is writing' : 'Editing'} {a.path}
            </Text>
          </Box>
        ))}

        <Box flexDirection="column" marginTop={1}>
          {tree.length === 0 && <Text dimColor>Empty folder.</Text>}
          {tree.map(row => {
            // Every row uses the same columns, so names line up: indent, then one fixed status
            // slot. A folder's expander sits in that slot, where a file shows its ripple or saved
            // dot. A folder that is busy ripples after its name.
            const isOpen = row.isDir && !closedDirs.has(row.path)
            const phase = row.isDir ? dirPhase.get(row.path) : phases.get(row.path)
            const isSaved = !row.isDir && doneSet.has(row.path)

            return (
              <Box
                key={`file:${row.path}`}
                flexDirection="row"
                alignItems="center"
                backgroundColor={!row.isDir && phase ? LOOK[phase].tint : undefined}
              >
                <Box width={row.depth * 2} />
                <Box width={3}>
                  {row.isDir
                    ? staysClosed(row.path)
                      ? <Button key={`fold:${row.path}`} plain disabled label="▶" onPress={() => undefined} />
                      : <Button key={`fold:${row.path}`} plain label={isOpen ? '▼' : '▶'} onPress={() => toggle(row.path)} />
                    : phase
                      ? ripple(`status:${row.path}`, phase)
                      : isSaved
                        ? <Text color="success"> ●</Text>
                        : <Text> </Text>}
                </Box>
                <Button
                  key={`name:${row.path}`}
                  plain
                  label={row.isDir ? `${row.name}/` : row.name}
                  onPress={() => row.isDir ? (staysClosed(row.path) ? undefined : toggle(row.path)) : update($, selected, () => [row.path])}
                />
                {row.isDir && phase && <Box marginLeft={1}>{ripple(`dir:${row.path}`, phase)}</Box>}
                {!row.isDir && phase && <Text color={LOOK[phase].text} italic>{'  '}{LOOK[phase].label}</Text>}
                {row.path === last && isSaved && <Text color="success" weight="bold">  (last edit)</Text>}
              </Box>
            )
          })}
        </Box>
        {hiddenRows > 0 && <Text dimColor>{`${hiddenRows} more rows not shown; close a folder to see the rest.`}</Text>}

        {diffPath !== undefined && (picked !== undefined || view !== undefined) && (
          <Text dimColor wrap="truncate-end">{'─'.repeat(200)}</Text>
        )}

        {diffPath !== undefined && picked !== undefined && !isEdited && (
          <Box flexDirection="column" marginTop={1}>
            <Box flexDirection="row" alignItems="center" gap={1}>
              <Text weight="bold" wrap="truncate-start">{diffPath}</Text>
              <Button key="close-view" label="close file" onPress={() => update($, selected, () => [])} />
            </Box>
            <Text dimColor>Not edited this session. Showing the file as it is.</Text>
            {picked === null
              ? <Text dimColor>The file could not be read.</Text>
              : diffBody(picked.length > MAX_SHOWN_CHARS ? picked.slice(0, MAX_SHOWN_CHARS) : picked, 'source')}
            {picked !== null && picked.length > MAX_SHOWN_CHARS && (
              <Text dimColor>File too long to show in full; the first part is shown.</Text>
            )}
          </Box>
        )}

        {diffPath !== undefined && view !== undefined && isEdited && (
          <Box flexDirection="column" marginTop={1}>
            <Box flexDirection="row" alignItems="center" gap={1}>
              <Text weight="bold" wrap="truncate-start">{diffPath}</Text>
              {!view.isCreated && (
                <Button key="show-diff" label="Diff" onPress={() => update($, entireFile, list => list.filter(p => p !== diffPath))} />
              )}
              {!view.isCreated && (
                <Button key="show-file" label="Entire file" onPress={() => update($, entireFile, list => [...list.filter(p => p !== diffPath), diffPath])} />
              )}
              <Button key="close-diff" label="Close" onPress={() => update($, selected, () => [])} />
            </Box>
            {view.isCreated && (
              <>
                <Text dimColor>Created this session.</Text>
                {view.current === null
                  ? <Text dimColor>The file is no longer there.</Text>
                  : diffBody(view.current, 'source')}
              </>
            )}
            {!view.isCreated && showFile && (
              <>
                {view.current === null
                  ? <Text dimColor>The file could not be read.</Text>
                  : diffBody(view.current.length > MAX_SHOWN_CHARS ? view.current.slice(0, MAX_SHOWN_CHARS) : view.current, 'source')}
                {view.current !== null && view.current.length > MAX_SHOWN_CHARS
                  ? <Text dimColor>File too long to show in full; the first part is shown.</Text>
                  : ''}
              </>
            )}
            {!view.isCreated && !showFile && view.base !== undefined && <Text dimColor>Compared with {view.base}</Text>}
            {!view.isCreated && !showFile && clipped === undefined && (
              <>
                <Text dimColor>No starting text was saved: this file was edited before the plugin last reloaded. Edit it again to start a diff. Showing the file as it is.</Text>
                {diffBody(view.current ?? '', 'source')}
              </>
            )}
            {!view.isCreated && !showFile && clipped !== undefined && clipped.text === '' && (
              <Text dimColor>{clipped.isClipped ? 'The diff is too long to draw.' : 'No changes to show.'}</Text>
            )}
            {!view.isCreated && !showFile && clipped !== undefined && clipped.text !== '' && (
              <>
                {clipped.isClipped
                  ? <Text dimColor>Diff too long to show in full; the first changes are shown.</Text>
                  : ''}
                {diffBody(clipped.text, 'diff')}
              </>
            )}
          </Box>
        )}
      </Box>
    )
  })
}
