import { addSection } from '../helpers/sections'
import { PANE } from '../helpers'

export async function commandSteps($: any): Promise<{ text: string }> {
  const message = `command 'sencha-steps' executed.`
  await addSection($, 'command.run', message)
  // No surface attached (bare -p run): ui.open may never settle, so check first
  if ((await $.session.surfaces()).length === 0) {
    return { text: 'Steps pane could not open: no surface is attached' }
  }
  try {
    const opened = await $.ui.open({ id: PANE, title: 'Skill Steps List', focus: true, columns: 320 })
    if (!opened.isPlaced) return { text: `Steps pane waiting: ${opened.reason}` }
  } catch {
    return { text: 'Steps pane could not open: no surface is attached' }
  }
  return { text: 'Sencha Steps pane opened' }
}
