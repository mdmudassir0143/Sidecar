// Final-review findings (C1, C2, I1–I5, re-graded M4). Each test reproduces one finding.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ArmedRule, PendingOrder, Position } from '@sidecar/shared'
import { rig, TestClient } from './helpers'
import { Decisions } from '../src/decisions'
import { Rules } from '../src/rules'
import { wireHandoff } from '../src/handoff'
import { Panic, wirePanic } from '../src/panic'
import { wireVoice } from '../src/voice/capture'
import { routeParse } from '../src/voice/route'
import { buildHttp } from '../src/http'
import { loadConfig } from '../src/config'
import { flattenButton, parseCallback, flattenButtonValid } from '../src/telegram'

const eth = (side: 'Buy' | 'Sell' = 'Buy', size = 0.5): Position => ({ symbol: 'ETHUSDT', side, size, avgPrice: 3100, markPrice: 3200, unrealisedPnl: 5, stopLoss: null, liqPrice: null })
const sellEth: PendingOrder = { id: 'o', action: 'market', symbol: 'ETHUSDT', side: 'Sell', qty: 0.5, price: null, reduceOnly: true, notionalUsd: 1600, label: 'SELL 0.5 ETH', origin: 'rule', draft: false }
const rule: ArmedRule = { id: 'r1', spec: { kind: 'close_below', symbol: 'ETHUSDT', price: 3100 }, armedAt: 0, expiresAt: 9e15, firedAt: 1 }

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(1_000_000) })
afterEach(() => vi.useRealTimers())

async function ready() {
  const r = rig()
  r.gw.positionsList = [eth()]
  r.book.update('ETHUSDT', 3200, 3200, Date.now())
  await r.session.refreshPositions()
  const c = new TestClient()
  r.session.attach(c)
  c.sayHello('lens')
  return { ...r, c }
}

describe('C1: exchange errors never crash the server', () => {
  it('Orders.send turns a thrown positions() into a failed result', async () => {
    const { orders, gw } = await ready()
    gw.positions = async () => { throw new Error('ETIMEDOUT') }
    const r = await orders.send(sellEth)
    expect(r).toMatchObject({ ok: false, error: 'ETIMEDOUT' })
  })
  it('a decision whose send throws is recorded as failed, not as run', async () => {
    const r = await ready()
    const decisions = new Decisions({ store: r.store, orders: r.orders, clock: r.clock, timeoutMs: 10_000 })
    r.orders.send = async () => { throw new Error('boom') }
    const d = decisions.create(rule, sellEth, 'n')
    await vi.advanceTimersByTimeAsync(10_000)
    expect(r.store.getDecision(d.id)).toMatchObject({ status: 'failed', note: 'boom' })
  })
  it('a grace action that throws does not escape', async () => {
    const { orders } = await ready()
    orders.grace(async () => { throw new Error('boom') })
    await vi.advanceTimersByTimeAsync(3000) // an unhandled rejection would fail this test run
  })
  it('panic reports an error when positions cannot be read', async () => {
    const { gw, orders } = await ready()
    gw.positions = async () => { throw new Error('ETIMEDOUT') }
    const panic = new Panic({ gw, orders })
    await expect(panic.run()).resolves.toEqual({ closed: [], error: 'ETIMEDOUT' })
    await expect(panic.preview()).resolves.toEqual({ count: 0, pnl: 0 })
  })
  it('a session input whose handler throws does not escape', async () => {
    const { session } = await ready()
    session.handlers.desk = async () => { throw new Error('boom') }
    await session.input('tap')
  })
})

describe('C2: only the app may drive the server', () => {
  const config = () => loadConfig({ BYBIT_MODE: 'paper' })
  it('binds to localhost by default', () => {
    expect(config().host).toBe('127.0.0.1')
  })
  it('rejects a WebSocket from another web origin', async () => {
    vi.useRealTimers()
    const app = await buildHttp({ config: config(), onClient: () => {} })
    await app.ready()
    await expect(app.injectWS('/ws', { headers: { origin: 'https://evil.example' } })).rejects.toThrow()
    await app.close()
  })
  it('accepts the app origin', async () => {
    vi.useRealTimers()
    const app = await buildHttp({ config: config(), onClient: () => {} })
    await app.ready()
    const ws = await app.injectWS('/ws', { headers: { origin: 'http://localhost:5173' } })
    ws.terminate()
    await app.close()
  })
  it('ignores inputs and audio from a socket that never said hello', async () => {
    vi.useRealTimers()
    const seen: string[] = []
    const app = await buildHttp({
      config: config(),
      onClient: c => { c.onInput(i => seen.push(i.input)); c.onPcm(() => seen.push('pcm')) },
    })
    await app.ready()
    const ws = await app.injectWS('/ws')
    ws.send(JSON.stringify({ t: 'input', input: 'tap', source: 'ring' }))
    ws.send(Buffer.alloc(10))
    ws.send(JSON.stringify({ t: 'hello', client: 'mirror' }))
    ws.send(JSON.stringify({ t: 'input', input: 'down', source: 'ring' }))
    await new Promise(r => setTimeout(r, 50))
    expect(seen).toEqual(['down'])
    ws.terminate()
    await app.close()
  })
  it('requires the token when one is configured', async () => {
    vi.useRealTimers()
    const app = await buildHttp({ config: loadConfig({ BYBIT_MODE: 'paper', SIDECAR_TOKEN: 's3cret' }), onClient: () => {} })
    await app.ready()
    await expect(app.injectWS('/ws')).rejects.toThrow()
    const ok = await app.injectWS('/ws?token=s3cret')
    ok.terminate()
    await app.close()
  })
})

describe('I1: nothing hides a live grace window', () => {
  async function inGrace() {
    const r = await ready()
    wireVoice(r.session, { transcribe: async () => ({ text: 'x', durationSec: 1, words: 1 }), onUtterance: async () => {} })
    await r.session.input('tap')
    await r.session.input('tap', 1) // Close
    await r.session.input('tap') // grace
    expect(r.session.view.v).toBe('grace')
    return r
  }
  it('hold to talk is ignored during grace', async () => {
    const { session, c } = await inGrace()
    c.press('hold_start')
    expect(session.view.v).toBe('grace')
  })
  it('saying cancel during grace cancels the order', async () => {
    const { session, gw } = await inGrace()
    await routeParse(session, { text: 'cancel', intent: { kind: 'cancel' }, source: 'grammar' })
    await vi.advanceTimersByTimeAsync(5000)
    expect(gw.placed).toHaveLength(0)
  })
  it('"I\'m back" during grace disarms but keeps the grace card', async () => {
    const r = await inGrace()
    const rules = new Rules({ store: r.store, book: r.book, clock: r.clock })
    wireHandoff(r.session, { rules, decisions: new Decisions({ store: r.store, orders: r.orders, clock: r.clock, timeoutMs: 10_000 }), orders: r.orders, gw: r.gw })
    r.session.onBack?.()
    expect(r.session.view.v).toBe('grace')
  })
  it('a second grace cannot start while one is live', async () => {
    const { session, gw } = await inGrace()
    session.startTask('FLATTEN ALL', async () => { gw.placed.push({ symbol: 'X', side: 'Buy', qty: 1, reduceOnly: true }) })
    await vi.advanceTimersByTimeAsync(5000)
    expect(gw.placed.map(p => p.symbol)).toEqual(['ETHUSDT'])
  })
})

describe('I2: decisions survive a restart safely', () => {
  it('re-arms a decision whose deadline is still ahead', async () => {
    const r = await ready()
    const before = new Decisions({ store: r.store, orders: r.orders, clock: r.clock, timeoutMs: 10_000 })
    before.create(rule, sellEth, 'n')
    const after = new Decisions({ store: r.store, orders: r.orders, clock: r.clock, timeoutMs: 10_000 })
    after.recover()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(r.gw.placed).toHaveLength(1)
  })
  it('expires a decision whose deadline passed while the server was down', async () => {
    const r = await ready()
    const before = new Decisions({ store: r.store, orders: r.orders, clock: r.clock, timeoutMs: 10_000 })
    const d = before.create(rule, sellEth, 'n')
    vi.setSystemTime(1_000_000 + 2 * 3600_000)
    const after = new Decisions({ store: r.store, orders: r.orders, clock: r.clock, timeoutMs: 10_000 })
    after.recover()
    expect(r.store.getDecision(d.id)).toMatchObject({ status: 'skipped', note: 'Expired: the server was offline at the deadline' })
    expect(after.current()).toBeNull()
    expect(r.gw.placed).toHaveLength(0)
  })
})

describe('I3: a flipped position is never closed with the wrong side', () => {
  it('sends nothing when the long became a short', async () => {
    const { orders, gw } = await ready()
    gw.positionsList = [eth('Sell', 0.5)]
    const r = await orders.send(sellEth)
    expect(r).toMatchObject({ ok: false, error: 'ETH position changed side since the card. Nothing was sent.' })
    expect(gw.placed).toHaveLength(0)
  })
  it('the paper exchange rejects reduce-only orders that would grow a position', async () => {
    const { gw } = await ready()
    gw.positionsList = [eth('Sell', 0.5)]
    const r = await gw.placeMarket({ symbol: 'ETHUSDT', side: 'Sell', qty: 0.5, reduceOnly: true })
    expect(r.ok).toBe(false)
    expect(gw.positionsList[0].size).toBe(0.5)
  })
})

describe('I4: taps only act on the card the user saw', () => {
  it('drops a tap sent for an earlier screen', async () => {
    const { session } = await ready()
    const seenSeq = session.seq
    session.show({ v: 'message', text: 'something new' })
    await session.input('tap', undefined, seenSeq)
    expect(session.view.v).toBe('message')
    await session.input('tap', undefined, session.seq)
    expect(session.view.v).toBe('desk')
  })
  it('screens carry their sequence number', async () => {
    const { session, c } = await ready()
    session.show({ v: 'message', text: 'x' })
    const last = c.sent.filter(m => m.t === 'screen').at(-1) as { seq: number }
    expect(last.seq).toBe(session.seq)
  })
})

describe('I5: Telegram flatten buttons expire and can be cancelled', () => {
  it('flatten buttons carry a timestamp and expire after 60 s', () => {
    const data = flattenButton(1_000_000)
    expect(parseCallback(data)).toEqual({ kind: 'flatten', issuedAt: 1_000_000 })
    const used = new Set<string>()
    expect(flattenButtonValid(data, 1_030_000, used)).toBe(true)
    expect(flattenButtonValid(data, 1_061_000, used)).toBe(false)
  })
  it('a flatten button works only once', () => {
    const data = flattenButton(1_000_000)
    const used = new Set<string>()
    expect(flattenButtonValid(data, 1_001_000, used)).toBe(true)
    expect(flattenButtonValid(data, 1_002_000, used)).toBe(false)
  })
  it('a Telegram flatten can be cancelled during its grace', async () => {
    const { gw, orders } = await ready()
    const panic = new Panic({ gw, orders })
    const run = panic.runWithGrace('telegram')
    expect(run.cancel()).toBe(true)
    await vi.advanceTimersByTimeAsync(5000)
    expect(await run.done).toBeNull()
    expect(gw.placed).toHaveLength(0)
  })
  it('parses the cancel button', () => {
    expect(parseCallback('p:x')).toEqual({ kind: 'flatten_cancel' })
  })
})

describe('M4 (re-graded): every armed rule gets a price feed', () => {
  it('lists the symbols of active rules', async () => {
    const r = await ready()
    const rules = new Rules({ store: r.store, book: r.book, clock: r.clock })
    rules.arm(60, [{ kind: 'alert_at', symbol: 'DOGEUSDT', price: 1 }, { kind: 'close_below', symbol: 'ETHUSDT', price: 3000 }])
    expect(rules.symbols().sort()).toEqual(['DOGEUSDT', 'ETHUSDT'])
  })
})

void wirePanic
