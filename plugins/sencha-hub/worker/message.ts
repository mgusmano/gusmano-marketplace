// The hub message write route for the Message pane in the sencha-hub plugin. The live copy is src/message.ts in the
// Worker project (CloudflareWorkersGate), registered in its index.ts with registerMessageRoutes(app).
// Reads the newest row of the `message` table in GET /api/log/latest. This route adds a new row to that table.
// Needs the D1 binding DB and the LOG_READ_KEY secret (the same admin key the Log pane sends).

export function registerMessageRoutes(app: any): void {
  app.put('/api/message', async (c: any) => {
    if (!c.env.DB) return c.json({ ok: false, error: 'Hub database binding is not configured' }, 503)
    const expected = c.env.LOG_READ_KEY
    if (!expected || c.req.header('x-log-key') !== expected) {
      return c.json({ ok: false, error: 'Unauthorized' }, 401)
    }
    let body: any
    try { body = await c.req.json() } catch { return c.json({ ok: false, error: 'Invalid request body' }, 400) }
    const message = String(body?.message ?? '').trim()
    if (message === '') return c.json({ ok: false, error: 'The message is empty.' }, 400)
    if (message.length > 500) return c.json({ ok: false, error: 'The message is longer than 500 characters.' }, 400)
    try {
      const result = await c.env.DB.prepare('INSERT INTO message (message) VALUES (?)').bind(message).run()
      return c.json({ ok: true, id: result.meta?.last_row_id ?? null }, 201)
    } catch {
      return c.json({ ok: false, error: 'Failed to save the message' }, 500)
    }
  })
}
