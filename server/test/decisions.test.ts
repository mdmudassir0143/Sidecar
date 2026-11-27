import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ArmedRule, PendingOrder, Position } from '@sidecar/shared'
import { Decisions } from '../src/decisions'
import { Orders } from '../src/orders'
import { FakeGateway } from '../src/bybit/fake'
import { PriceBook } from '../src/market'
import { Store } from '../src/store'
import { loadConfig } from '../src/config'

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(1_000_000) })
afterEach(() => vi.useRealTimers())

const pos = (symbol: string, size: number): Position => ({ symbol, side: 'Buy', size, avgPrice: 100, markPrice: 100, unrealisedPnl: 0, stopLoss: null, liqPrice: null })
const rule = (id: string): ArmedRule => ({ id, spec: { kind: 'close_below', symbol: 'ETHUSDT', price: 3100 }, armedAt: 0, expiresAt: 9e12, firedAt: 1 })
const order = (symbol: string, qty: number): PendingOrder => ({ id: `o-${symbol}`, action: 'market', symbol, side: 'Sell', qty, price: null, reduceOnly: true, notionalUsd: 100, label: `SELL ${qty} ${symbol}`, origin: 'rule', draft: false })

function setup() {
  const gw = new FakeGateway()
  gw.positionsList = [pos('ETHUSDT', 0.5), pos('SOLUSDT', 4)]
  const store = new Store(':memory:')
  const orders = new Orders({ gw, book: new PriceBook(), store, clock: () => Date.now(), config: loadConfig({ BINANCE_KEY: 'k', BINANCE_SECRET: 's' }), isLocked: () => false })
  const decisions = new Decisions({ store, orders, clock: () => Date.now(), timeoutMs: 10_000 })
  return { gw, store, decisions }
}

describe('Decisions', () => {
  it('runs the order on timeout at exactly 10 s', async () => {
    const { gw, decisions, store } = setup()
    const d = decisions.create(rule('r1'), order('ETHUSDT', 0.5), 'ETH below 3,100, now 3,098')
    expect(d.deadline).toBe(1_010_000)
    await vi.advanceTimersByTimeAsync(9_999)
    expect(gw.placed).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(1)
    expect(gw.placed).toHaveLength(1)
    expect(store.getDecision(d.id)).toMatchObject({ status: 'timeout', closedBy: 'timeout' })
  })
  it('first answer wins: lens then telegram sends one order', async () => {
    const { gw, decisions } = setup()
    const d = decisions.create(rule('r1'), order('ETHUSDT', 0.5), 'n')
    expect(await decisions.resolve(d.id, 'lens', 'do')).toBe(true)
    expect(await decisions.resolve(d.id, 'telegram', 'do')).toBe(false)
    await vi.advanceTimersByTimeAsync(20_000)
    expect(gw.placed).toHaveLength(1)
  })
  it('skip sends nothing, even after the deadline', async () => {
    const { gw, decisions, store } = setup()
    const d = decisions.create(rule('r1'), order('ETHUSDT', 0.5), 'n')
    await decisions.resolve(d.id, 'telegram', 'skip')
    await vi.advanceTimersByTimeAsync(20_000)
    expect(gw.placed).toHaveLength(0)
    expect(store.getDecision(d.id)).toMatchObject({ status: 'skipped', closedBy: 'telegram' })
  })
  it('queues decisions in order and runs each at its own deadline', async () => {
    const { gw, decisions } = setup()
    const a = decisions.create(rule('r1'), order('ETHUSDT', 0.5), 'a')
    await vi.advanceTimersByTimeAsync(2000)
    const b = decisions.create(rule('r2'), order('SOLUSDT', 4), 'b')
    expect(decisions.current()?.id).toBe(a.id)
    expect(decisions.queued()).toBe(1)
    await vi.advanceTimersByTimeAsync(8000)
    expect(gw.placed.map(p => p.symbol)).toEqual(['ETHUSDT'])
    expect(decisions.current()?.id).toBe(b.id)
    await vi.advanceTimersByTimeAsync(2000)
    expect(gw.placed.map(p => p.symbol)).toEqual(['ETHUSDT', 'SOLUSDT'])
    expect(decisions.current()).toBeNull()
  })
  it('records a failed send', async () => {
    const { gw, decisions, store } = setup()
    gw.failNext = 'insufficient margin'
    const d = decisions.create(rule('r1'), order('ETHUSDT', 0.5), 'n')
    await decisions.resolve(d.id, 'lens', 'do')
    expect(store.getDecision(d.id)).toMatchObject({ status: 'failed' })
  })
  it('notifies listeners on create and close', async () => {
    const { decisions } = setup()
    const seen: string[] = []
    decisions.onChange(d => seen.push(d.status))
    const d = decisions.create(rule('r1'), order('ETHUSDT', 0.5), 'n')
    await decisions.resolve(d.id, 'lens', 'do')
    expect(seen).toEqual(['open', 'done'])
  })
})
