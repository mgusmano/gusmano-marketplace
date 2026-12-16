// Project-relative file or folder paths.
export type Paths = string[]

// What is happening to a file right now:
// - writing: Claude is streaming the Edit/Write call that names it
// - editing: the edit tool is running on it
// - done: the edit just finished (the ripple plays out, then fades)
export type Phase = 'writing' | 'editing' | 'done'

export type Activity = { path: string; phase: Phase; at: number }

// A file's text before this session first edited it; text null when it did not exist.
export type Baseline = { path: string; text: string | null }

declare module 'claude-code' {
  interface PluginState {
    'sencha-tree': {
      // files with something happening to them now, one entry per file
      activity: Shaped<Activity[]>
      // files edited this session, most recent last
      changed: Shaped<Paths>
      // folders the person has closed; the rest are shown open
      closed: Shaped<Paths>
      // the edited file the diff pane shows, if any
      selected: Shaped<Paths>
      // edited files the person has switched to show in full, rather than as a diff
      entireFile: Shaped<Paths>
      // the folder the pane shows, fixed when the session starts
      pinned: Shaped<Paths>
      // each edited file's text from before this session first changed it
      baselines: Shaped<Baseline[]>
      // bumped when the disk changed, so the pane redraws
      rev: Shaped<number>
    }
  }
}
