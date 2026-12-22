export type ExpanderItem = { text: string; color?: string; dim?: boolean; italic?: boolean }
export type ExpanderStatus = 'runs' | 'done' | 'fail'
export type ExpanderSection = {
  id: string
  title: string
  message?: string
  status?: ExpanderStatus
  subject?: string
  detail?: string
  // the session id, drawn in light gray ahead of the message
  session?: string
  // the subagent loop's id, for a section run by a subagent; drawn in light gray after the session id
  agent?: string
  // the label of a tool call that starts a subagent ("subagent call (type)"); drawn in amber
  subagent?: string
  // the tool_use_id of the call this section is for (the tool call's own id); drawn in light gray
  toolId?: string
  turnId?: string
  // for a section run by a subagent: the tool_use_id of the Agent call that started that subagent; light gray
  parentTool?: string
  items?: (string | ExpanderItem)[]
  expanded?: boolean
}
// what the client gets for a section: `items` is only the window at `offset`, `total` the whole list
export type ExpanderView = Omit<ExpanderSection, 'items'> & {
  items: (string | ExpanderItem)[]
  total: number
  offset: number
}
export type ExpanderProps = {
  sections: ExpanderView[]
  titleColor?: string
  itemColor?: string
  // draw rows that use the default item color (the progress lines) with the host's code font, so columns line up.
  // Code takes no color, so these rows show in the default text color rather than itemColor.
  itemMonospace?: boolean
  hoverBg?: string
  unicode?: boolean
}
