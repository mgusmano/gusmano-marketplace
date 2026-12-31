import type { EngineInterface } from 'claude-code'

// Whether the fourth row above the prompt is shown. Its own key in the plugin store, hidden by default (the T button turns it on).
export const TEST_ROW_KEY = 'sencha-hub.test-row'

export async function readTestRow($: EngineInterface): Promise<boolean> {
  return (await $.store.get(TEST_ROW_KEY)) === 'shown'
}

export async function writeTestRow($: EngineInterface, shown: boolean): Promise<void> {
  await $.store.set(TEST_ROW_KEY, shown ? 'shown' : 'hidden')
}
