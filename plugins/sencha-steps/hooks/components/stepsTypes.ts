// fold: this row is the header of a fold group (a count row with an open/close control); foldOf: this row belongs to
// that group and is drawn only while the group is open. foldOpen is set by the view: whether the header's group is open.
export type StepsItem = { text: string; color?: string; dim?: boolean; italic?: boolean; idsToggle?: boolean; idsOpen?: boolean; fold?: string; foldOf?: string; foldOpen?: boolean; progress?: boolean }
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
  turnId?: string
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
  // whether the section's IDs sub-expander is open
  idsOpen?: boolean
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
export type Row = { text: string; color?: string; dim?: boolean; italic?: boolean; idsToggle?: boolean; idsOpen?: boolean; fold?: string; foldOf?: string; foldOpen?: boolean; progress?: boolean }
