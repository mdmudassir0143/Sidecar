import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Tilt, LOCK_MS } from '../src/tilt'
import { Store } from '../src/store'
import { rig, TestClient } from './helpers'
import { Orders } from '../src/orders'
import { Session } from '../src/session'
import { wireTilt } from '../src/tilt'

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(1_000_000) })
afterEach(() => vi.useRealTimers())

const calm = { text: 'trim eth by half', words: 4, durationSec: 1.6, rms: 0.06 }

function setup() {
  const store = new Store(':memory:')
  const tilt = new Tilt({ clock: () => Date.now(), store })
  for (let i = 0; i < 5; i++) tilt.onUtterance(calm) // baseline 2.5 w/s, rms 0.06
  return { tilt, store }
}

describe('Tilt score', () => {
  it('stays low for calm speech', () => {
    const { tilt } = setup()
    tilt.onUtterance({ text: 'close sol', words: 2, durationSec: 0.8, rms: 0.065 })
    expect(tilt.score()).toBeLessThan(20)
    expect(tilt.lockedUntil()).toBeNull()
  })
  it('locks on fast, loud, heated speech', () => {
    const { tilt, store } = setup()
    tilt.onUtterance({ text: 'come on come on double it buy two eth', words: 9, durationSec: 1.8, rms: 0.12 })
    expect(tilt.score()).toBeGreaterThanOrEqual(70)
    expect(tilt.lockedUntil()).toBe(1_000_000 + LOCK_MS)
    expect(LOCK_MS).toBe(600_000)
    expect(store.recentLog(1)[0].text).toContain('Tilt lock')
  })
  it('counts revenge sizing after a realised loss', () => {
    const { tilt } = setup()
    tilt.onOrder({ opening: true, notionalUsd: 1000 })
    tilt.onRealised(-120)
    tilt.onOrder({ opening: true, notionalUsd: 1600 })
    expect(tilt.score()).toBeGreaterThanOrEqual(20)
  })
  it('counts many opening orders in 10 minutes', () => {
    const { tilt } = setup()
    for (let i = 0; i < 3; i++) tilt.onOrder({ opening: true, notionalUsd: 100 })
    expect(tilt.score()).toBeGreaterThanOrEqual(15)
  })
  it('decays to zero after 5 calm minutes', () => {
    const { tilt } = setup()
    tilt.onUtterance({ text: 'come on come on', words: 4, durationSec: 1, rms: 0.1 })
    expect(tilt.score()).toBeGreaterThan(0)
    vi.setSystemTime(1_000_000 + 300_000)
    expect(tilt.score()).toBe(0)
  })
  it('unlock clears the lock', () => {
    const { tilt } = setup()
    tilt.onUtterance({ text: 'come on come on double it buy two eth', words: 9, durationSec: 1.8, rms: 0.12 })
    tilt.unlock()
    expect(tilt.lockedUntil()).toBeNull()
    expect(tilt.isLocked()).toBe(false)
  })
  it('the lock expires after 10 minutes', () => {
    const { tilt } = setup()
    tilt.onUtterance({ text: 'come on come on double it buy two eth', words: 9, durationSec: 1.8, rms: 0.12 })
    vi.setSystemTime(1_000_000 + LOCK_MS + 1)
    expect(tilt.isLocked()).toBe(false)
  })
})

describe('Tilt on the lens', () => {
  it('a blocked opening order shows the tilt lock card, reducing still works', async () => {
    const r = rig()
    const tilt = new Tilt({ clock: r.clock, store: r.store })
    const orders = new Orders({ gw: r.gw, book: r.book, store: r.store, clock: r.clock, config: r.config, isLocked: () => tilt.isLocked() })
    const session = new Session({ gw: r.gw, book: r.book, store: r.store, clock: r.clock, orders })
    wireTilt(session, tilt, orders)
    r.gw.positionsList = [{ symbol: 'ETHUSDT', side: 'Buy', size: 0.5, avgPrice: 3100, markPrice: 3200, unrealisedPnl: 50, stopLoss: null, liqPrice: null }]
    r.book.update('ETHUSDT', 3200, 3200, Date.now())
    await session.refreshPositions()
    const c = new TestClient()
    session.attach(c)
    c.sayHello('lens')
    for (let i = 0; i < 5; i++) tilt.onUtterance(calm)
    tilt.onUtterance({ text: 'come on come on double it buy two eth', words: 9, durationSec: 1.8, rms: 0.12 })
    await session.prepareAndConfirm({ kind: 'open', symbol: 'ETHUSDT', side: 'Buy', qty: 2 }, 'voice')
    expect(session.view).toEqual({ v: 'tilt', until: 1_000_000 + LOCK_MS })
    expect(c.lastText()).toContain('TILT LOCK  10:00')
    await session.prepareAndConfirm({ kind: 'reduce', symbol: 'ETHUSDT', fraction: 1 }, 'voice')
    expect(session.view.v).toBe('confirm')
    expect(session.mirror().tilt.lockedUntil).toBe(1_000_000 + LOCK_MS)
  })
})

describe('Tilt lock moment', () => {
  it('shows the tilt card as soon as the lock starts', async () => {
    const r = rig()
    const tilt = new Tilt({ clock: r.clock, store: r.store })
    wireTilt(r.session, tilt, r.orders)
    for (let i = 0; i < 5; i++) tilt.onUtterance(calm)
    tilt.onUtterance({ text: 'come on come on double it buy two eth', words: 9, durationSec: 1.8, rms: 0.12 })
    expect(r.session.view).toEqual({ v: 'tilt', until: 1_000_000 + LOCK_MS })
  })
})

describe('POST /tilt/unlock', () => {
  it('requires the typed word and then lifts the lock', async () => {
    vi.useRealTimers() // fastify inject needs real timers
    const { buildHttp } = await import('../src/http')
    const { loadConfig } = await import('../src/config')
    const { tiltRoutes } = await import('../src/tilt')
    const { tilt } = setup()
    tilt.onUtterance({ text: 'come on come on double it buy two eth', words: 9, durationSec: 1.8, rms: 0.12 })
    const app = await buildHttp({ config: loadConfig({ BYBIT_MODE: 'paper' }), onClient: () => {}, routes: a => tiltRoutes(a, tilt, () => {}) })
    const bad = await app.inject({ method: 'POST', url: '/tilt/unlock', payload: { confirm: 'yes' } })
    expect(bad.statusCode).toBe(400)
    expect(tilt.isLocked()).toBe(true)
    const ok = await app.inject({ method: 'POST', url: '/tilt/unlock', payload: { confirm: 'unlock' } })
    expect(ok.statusCode).toBe(200)
    expect(tilt.isLocked()).toBe(false)
    await app.close()
  })
})
