import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Position } from '@sidecar/shared'
import { Orders } from '../src/orders'
import { FakeGateway } from '../src/bybit/fake'
import { PriceBook } from '../src/market'
import { Store } from '../src/store'
import { loadConfig } from '../src/config'

const ethLong = (size: number): Position => ({ symbol: 'ETHUSDT', side: 'Buy', size, avgPrice: 3150, markPrice: 3200, unrealisedPnl: 0, stopLoss: null, liqPrice: null })

function setup(opts: { locked?: boolean } = {}) {
  const gw = new FakeGateway()
  const book = new PriceBook()
  const store = new Store(':memory:')
  const config = loadConfig({ BINANCE_KEY: 'k', BINANCE_SECRET: 's' })
  let locked = opts.locked ?? false
  const orders = new Orders({ gw, book, store, clock: () => Date.now(), config, isLocked: () => locked })
  book.update('ETHUSDT', 3200, 3200, Date.now())
  return { gw, book, store, orders, setLocked: (v: boolean) => (locked = v) }
}

const ok = <T,>(r: { order: T } | { error: string }): T => {
  if ('error' in r) throw new Error(r.error)
  return r.order
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(1_000_000)
})
afterEach(() => vi.useRealTimers())

describe('Orders.prepare sizing', () => {
  it('sizes a dollar amount down to the qty step', async () => {
    const { orders } = setup()
    const o = ok(await orders.prepare({ kind: 'open', symbol: 'ETHUSDT', side: 'Buy', usd: 500 }, 'voice', []))
    expect(o.qty).toBe(0.15)
    expect(o.reduceOnly).toBe(false)
    expect(o.label).toBe('BUY 0.15 ETH')
  })
  it('trims half of a position down to the step', async () => {
    const { orders } = setup()
    const o = ok(await orders.prepare({ kind: 'reduce', symbol: 'ETHUSDT', fraction: 0.5 }, 'tap', [ethLong(0.05)]))
    expect(o.qty).toBe(0.02)
    expect(o.side).toBe('Sell')
    expect(o.reduceOnly).toBe(true)
  })
  it('refuses a trim that rounds below the minimum', async () => {
    const { orders } = setup()
    expect(await orders.prepare({ kind: 'reduce', symbol: 'ETHUSDT', fraction: 0.5 }, 'tap', [ethLong(0.01)])).toEqual({ error: 'Below Bybit minimum 0.01 ETH' })
  })
  it('refuses an opening order over the notional cap', async () => {
    const { orders } = setup()
    expect(await orders.prepare({ kind: 'open', symbol: 'ETHUSDT', side: 'Buy', usd: 6000 }, 'voice', [])).toEqual({ error: 'Over the $5,000 per-order limit' })
  })
  it('never caps reduce-only orders', async () => {
    const { orders } = setup()
    const o = ok(await orders.prepare({ kind: 'reduce', symbol: 'ETHUSDT', fraction: 1 }, 'tap', [ethLong(16)]))
    expect(o.notionalUsd).toBeGreaterThan(50_000)
  })
  it('refuses opening when the price is stale', async () => {
    const { orders } = setup()
    vi.setSystemTime(1_000_000 + 6000)
    expect(await orders.prepare({ kind: 'open', symbol: 'ETHUSDT', side: 'Buy', qty: 0.1 }, 'voice', [])).toEqual({ error: 'No live price for ETH yet' })
  })
  it('refuses reducing a position that does not exist', async () => {
    const { orders } = setup()
    expect(await orders.prepare({ kind: 'reduce', symbol: 'ETHUSDT', fraction: 1 }, 'tap', [])).toEqual({ error: 'No open ETH position' })
  })
  it('blocks opening orders during a tilt lock but allows reducing', async () => {
    const { orders } = setup({ locked: true })
    expect(await orders.prepare({ kind: 'open', symbol: 'ETHUSDT', side: 'Buy', qty: 0.1 }, 'voice', [])).toEqual({ error: 'Tilt lock: only reducing risk is allowed' })
    expect('order' in (await orders.prepare({ kind: 'reduce', symbol: 'ETHUSDT', fraction: 1 }, 'voice', [ethLong(0.5)]))).toBe(true)
  })
  it('prepares a break-even stop at the entry price', async () => {
    const { orders, gw } = setup()
    const o = ok(await orders.prepare({ kind: 'set_stop', symbol: 'ETHUSDT', price: 'breakeven' }, 'tap', [ethLong(0.5)]))
    expect(o.action).toBe('stop')
    expect(o.price).toBe(3150)
    expect(o.label).toBe('STOP ETH 3,150.0')
    gw.positionsList = [ethLong(0.5)]
    expect((await orders.send(o)).ok).toBe(true)
    expect(gw.stops).toEqual([{ symbol: 'ETHUSDT', price: 3150 }])
  })
})

describe('Orders rate limit', () => {
  it('refuses a 4th opening order within a minute', async () => {
    const { orders, book } = setup()
    for (let i = 0; i < 3; i++) {
      await orders.send(ok(await orders.prepare({ kind: 'open', symbol: 'ETHUSDT', side: 'Buy', qty: 0.1 }, 'voice', [])))
    }
    expect(await orders.prepare({ kind: 'open', symbol: 'ETHUSDT', side: 'Buy', qty: 0.1 }, 'voice', [])).toEqual({ error: '3 new orders in the last minute. Wait a moment.' })
    vi.setSystemTime(1_000_000 + 61_000)
    book.update('ETHUSDT', 3200, 3200, Date.now())
    expect('order' in (await orders.prepare({ kind: 'open', symbol: 'ETHUSDT', side: 'Buy', qty: 0.1 }, 'voice', []))).toBe(true)
  })
})

describe('Orders grace window and send', () => {
  it('sends after 3 seconds and logs the order id', async () => {
    const { orders, gw, store } = setup()
    gw.positionsList = [ethLong(0.5)]
    const o = ok(await orders.prepare({ kind: 'reduce', symbol: 'ETHUSDT', fraction: 1 }, 'tap', [ethLong(0.5)]))
    const done = vi.fn()
    const g = orders.startGrace(o, done)
    expect(g.endsAt).toBe(1_000_000 + 3000)
    await vi.advanceTimersByTimeAsync(2999)
    expect(gw.placed).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(1)
    expect(gw.placed).toEqual([{ symbol: 'ETHUSDT', side: 'Sell', qty: 0.5, reduceOnly: true }])
    expect(done).toHaveBeenCalledWith(expect.objectContaining({ ok: true, orderId: 'fake-1', label: 'SELL 0.5 ETH' }))
    const log = store.recentLog(5)
    expect(log).toHaveLength(1)
    expect(log[0]).toMatchObject({ orderId: 'fake-1', ok: true, origin: 'tap' })
  })
  it('cancelling during grace sends nothing', async () => {
    const { orders, gw } = setup()
    gw.positionsList = [ethLong(0.5)]
    const o = ok(await orders.prepare({ kind: 'reduce', symbol: 'ETHUSDT', fraction: 1 }, 'tap', [ethLong(0.5)]))
    const done = vi.fn()
    const g = orders.startGrace(o, done)
    await vi.advanceTimersByTimeAsync(1000)
    expect(g.cancel()).toBe(true)
    await vi.advanceTimersByTimeAsync(5000)
    expect(gw.placed).toHaveLength(0)
    expect(done).not.toHaveBeenCalled()
    expect(g.cancel()).toBe(false)
  })
  it('sends nothing when the position closed during grace', async () => {
    const { orders, gw } = setup()
    gw.positionsList = [ethLong(0.5)]
    const o = ok(await orders.prepare({ kind: 'reduce', symbol: 'ETHUSDT', fraction: 1 }, 'tap', [ethLong(0.5)]))
    const done = vi.fn()
    orders.startGrace(o, done)
    gw.positionsList = []
    await vi.advanceTimersByTimeAsync(3000)
    expect(gw.placed).toHaveLength(0)
    expect(done).toHaveBeenCalledWith(expect.objectContaining({ ok: false, error: 'ETH position already closed' }))
  })
  it('clamps a reduce to a position that shrank', async () => {
    const { orders, gw } = setup()
    gw.positionsList = [ethLong(0.5)]
    const o = ok(await orders.prepare({ kind: 'reduce', symbol: 'ETHUSDT', fraction: 1 }, 'tap', [ethLong(0.5)]))
    gw.positionsList = [ethLong(0.2)]
    const r = await orders.send(o)
    expect(r.ok).toBe(true)
    expect(gw.placed[0].qty).toBe(0.2)
  })
  it('reports exchange errors', async () => {
    const { orders, gw, store } = setup()
    gw.failNext = 'ab not enough for new order'
    const o = ok(await orders.prepare({ kind: 'open', symbol: 'ETHUSDT', side: 'Buy', qty: 0.1 }, 'voice', []))
    const r = await orders.send(o)
    expect(r).toMatchObject({ ok: false, error: 'ab not enough for new order' })
    expect(store.recentLog(1)[0].ok).toBe(false)
  })
})
