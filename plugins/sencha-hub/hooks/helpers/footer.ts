import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

export type Fill = number | null

export const tokensAtom = atom({ plugin: 'sencha-hub', key: 'tokens' } as const, null)
export const windowAtom = atom({ plugin: 'sencha-hub', key: 'window' } as const, null)
export const percentAtom = atom({ plugin: 'sencha-hub', key: 'percent' } as const, null)
export const costAtom = atom({ plugin: 'sencha-hub', key: 'cost' } as const, null as number | null)

// reads the session's context and cost usage into the atoms above, from one usage call; keeps the last reading on error
export async function refresh($: EngineInterface) {
  try {
    //const { version, base, builtAt } = await $.session.version()
    // same call as the usage pane, so the footer and the pane read the same numbers
    const { context, cost } = await $.session.usage({ breakdown: 'summary' })
    let fill: Fill;

    fill = context.breakdown?.totalTokens ?? null;
    //fill = context.tokens ?? null
    await update($, tokensAtom, () => fill)
    // the window is the breakdown's raw max, the same figure context-bar uses (context.window is not)
    fill = context.breakdown?.rawMaxTokens ?? context.window ?? null
    await update($, windowAtom, () => fill)
    fill = context.breakdown?.percentage ?? context.percent ?? null
    await update($, percentAtom, () => fill)
    // the cost comes from the same usage call
    await update($, costAtom, () => cost?.usd ?? null)
  } catch {
    // keep the last reading
  }
}

// refreshes all four footer numbers (tokens, window, percent, and cost) and redraws the footer
export async function refreshFooter($: EngineInterface) {
  await refresh($)
  $.ui.invalidate('ui.render')
}

// the status line under the prompt: tokens used/window, percent, and cost
export async function footerText($: EngineInterface): Promise<string> {
  const formatCount = (value: number | null | undefined): string => (value ?? 0).toLocaleString('en-US')
  const tokensVal = await read($, tokensAtom)
  const tokensValFormatted = formatCount(tokensVal)
  const windowVal = await read($, windowAtom)
  const windowValFormatted = formatCount(windowVal)
  const percentVal = await read($, percentAtom)
  const costVal = await read($, costAtom)
  return `${tokensValFormatted}/${windowValFormatted} (${percentVal ?? 0}%) $${(costVal ?? 0).toFixed(2)}`
}
