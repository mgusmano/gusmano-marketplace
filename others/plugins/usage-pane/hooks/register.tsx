import type { Register } from 'claude-code'

const PANE = 'usage'
const COST_URL = 'https://api.anthropic.com/v1/organizations/cost_report'

type CostBucket = {
  starting_at: string
  results: { amount: string; currency: string; description: string | null }[]
}

const bar = (percent: number, width = 20) => {
  const filled = Math.round((Math.min(100, Math.max(0, percent)) / 100) * width)
  return '█'.repeat(filled) + '░'.repeat(width - filled)
}

// Month to date from the first of the UTC month. The API reports amounts in
// cents, as decimal strings.
const monthStart = (now: Date) =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString()

export const register: Register = (on, options) => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'org-usage',
      description: 'Show this session’s usage and the organization’s month-to-date API spend',
    })
    void $.ui.open({ id: PANE, title: 'Usage' })

    return next(e)
  })

  on('command.run', { command: 'org-usage' }, async $ => {
    await $.ui.open({ id: PANE, title: 'Usage' })

    return { text: 'Usage pane opened.' }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    const usage = await $.session.usage()

    let org: { total: number; byProduct: Map<string, number> } | string
    const key = String(options.adminKey ?? '')
    if (!key) {
      org = 'Set the Admin API key in the plugin options.'
    } else {
      try {
        const url = `${COST_URL}?starting_at=${encodeURIComponent(monthStart(new Date()))}&group_by[]=description`
        const res = await $.http.fetch(url, {
          headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
        })
        if (!res.ok) {
          org = `Admin API returned ${res.status}.`
        } else {
          const body = JSON.parse(res.text) as { data: CostBucket[] }
          const byProduct = new Map<string, number>()
          let total = 0
          for (const bucket of body.data)
            for (const r of bucket.results) {
              const dollars = Number(r.amount) / 100
              total += dollars
              const name = r.description ?? 'Other'
              byProduct.set(name, (byProduct.get(name) ?? 0) + dollars)
            }
          org = { total, byProduct }
        }
      } catch {
        org = 'Could not reach the Admin API.'
      }
    }

    return (
      <Box flexDirection="column">
        <Text bold>Organization spend, this month (UTC)</Text>
        {typeof org === 'string' ? (
          <Text dimColor>{org}</Text>
        ) : (
          <Box flexDirection="column">
            <Text>${org.total.toFixed(2)}</Text>
            {[...org.byProduct.entries()]
              .sort((a, b) => b[1] - a[1])
              .map(([name, dollars]) => (
                <Text>
                  {name}  ${dollars.toFixed(2)}
                </Text>
              ))}
          </Box>
        )}
        <Text> </Text>
        <Text bold>This session</Text>
        <Text>
          {usage.cost
            ? `$${usage.cost.usd.toFixed(2)}${usage.cost.hasUnknownPrice ? ' (some models unpriced)' : ''}`
            : 'Not available'}
        </Text>
        <Text bold>Rate limits</Text>
        {usage.rateLimits.length === 0 && <Text dimColor>No readings yet.</Text>}
        {usage.rateLimits.map(limit => (
          <Text>
            {limit.kind} {bar(limit.percentUsed)} {Math.round(limit.percentUsed)}%
            {limit.resetsAt ? ` · resets ${new Date(limit.resetsAt).toLocaleString()}` : ''}
          </Text>
        ))}
        <Text>
          Context {bar(usage.context.percent ?? 0)} {Math.round(usage.context.percent ?? 0)}%
        </Text>
      </Box>
    )
  })
}
