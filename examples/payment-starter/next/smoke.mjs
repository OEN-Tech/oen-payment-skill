import assert from 'node:assert/strict'
import { createHash, createHmac } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'

test('Next.js 實際收件、驗簽與持久化防重複', async t => {
  for (const key of Object.keys(process.env)) if (key.startsWith('OEN_')) delete process.env[key]
  const dir = await mkdtemp(join(tmpdir(), 'oen-next-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  Object.assign(process.env, {
    NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1',
    OEN_MODE: 'mock', OEN_DB: join(dir, 'mock.sqlite'),
  })
  const { default: next } = await import('next')
  const app = next({ dev: false, dir: import.meta.dirname, hostname: '127.0.0.1' })
  const server = createServer(app.getRequestHandler())
  try {
    await app.prepare()
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const base = `http://127.0.0.1:${server.address().port}`
    const request = (path, init) => fetch(base + path, {
      redirect: 'error', signal: AbortSignal.timeout(10_000), ...init,
    })
    const health = await request('/health')
    assert.equal(health.status, 200)
    assert.equal(await health.text(), 'ok')
    const result = await request('/return?success=true&status=claimed')
    assert.equal(result.status, 200)
    assert.equal(await result.text(), '付款結果以商家回查為準。')
    assert.equal((await request('/webhook')).status, 405)

    t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 0, 1) })
    const ts = Math.floor(Date.now() / 1000)
    const id = 'A'.repeat(27)
    const payload = {
      purpose: 'charge', merchantId: 'demo', id, status: 'claimed', success: true,
      orderId: 'N001', amount: 300,
    }
    const raw = JSON.stringify(payload, null, 2) + '\n'
    const identity = JSON.stringify(['charge', 'demo', id, 'claimed', true])
    const eventId = 'evt_' + createHash('sha256').update(identity).digest('hex').slice(0, 32)
    const sig = createHmac('sha256', 'offline-only').update(`${ts}.${raw}`).digest('hex')
    const headers = {
      'Content-Type': 'application/json', 'OenPay-Event-Id': eventId,
      'OenPay-Signature': `t=${ts},v1=${sig}`,
    }
    const post = body => request('/webhook', { method: 'POST', headers, body })
    const unsigned = { 'Content-Type': 'application/json', 'OenPay-Event-Id': eventId }
    assert.equal((await request('/webhook', { method: 'POST', headers: unsigned, body: raw })).status, 400)
    assert.equal((await post(JSON.stringify(payload))).status, 400)
    assert.equal((await post(raw)).status, 204)
    assert.equal((await post(raw)).status, 204)

    const db = new DatabaseSync(process.env.OEN_DB, { readOnly: true })
    try {
      const rows = db.prepare('SELECT eventId, purpose, ref, state FROM inbox').all()
      assert.deepEqual(rows.map(row => ({ ...row })), [{ eventId, purpose: 'charge', ref: id, state: 'pending' }])
    } finally {
      db.close()
    }
  } finally {
    if (server.listening) await new Promise(resolve => server.close(resolve))
    await app.close()
  }
})
