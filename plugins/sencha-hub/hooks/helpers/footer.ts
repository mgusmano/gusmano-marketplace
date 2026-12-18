import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

export type Fill = number | null

export const tokensAtom = atom({ plugin: 'sencha-hub', key: 'tokens' } as const, null)
export const windowAtom = atom({ plugin: 'sencha-hub', key: 'window' } as const, null)
export const percentAtom = atom({ plugin: 'sencha-hub', key: 'percent' } as const, null)
export const costAtom = atom({ plugin: 'sencha-hub', key: 'cost' } as const, null)

// reads the session's context and cost usage into the atoms above; keeps the last reading on error
export async function refresh($: EngineInterface) {
  try {
    //const { version, base, builtAt } = await $.session.version()
    const { context, cost } = await $.session.usage()
    let fill: Fill;
    fill = context.tokens ?? null
    await update($, tokensAtom, () => fill)
    fill = context.window ?? null
    await update($, windowAtom, () => fill)
    fill = context.percent ?? null
    await update($, percentAtom, () => fill)
    fill = cost?.usd ?? null
    await update($, costAtom, () => fill)
  } catch {
    // keep the last reading
  }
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
  const costValSmall = Math.round((costVal ?? 0) * 100) / 100
  return `${tokensValFormatted}/${windowValFormatted} (${percentVal ?? 0}%) $${costValSmall.toFixed(2)}`
}
