import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Position } from '@sidecar/shared'
import { Panic, wirePanic } from '../src/panic'
import { rig, TestClient } from './helpers'

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(1_000_000) })
afterEach(() => vi.useRealTimers())

const p = (symbol: string, side: 'Buy' | 'Sell', size: number, pnl: number): Position => ({ symbol, side, size, avgPrice: 100, markPrice: 100, unrealisedPnl: pnl, stopLoss: null, liqPrice: null })

async function setup() {
  const r = rig()
  r.gw.positionsList = [p('ETHUSDT', 'Buy', 0.5, -100), p('SOLUSDT', 'Sell', 4, -150), p('BTCUSDT', 'Buy', 0.01, 38)]
  await r.session.refreshPositions()
  const panic = new Panic({ gw: r.gw, orders: r.orders })
  wirePanic(r.session, panic)
  const c = new TestClient()
  r.session.attach(c)
  c.sayHello('lens')
  const step = async (i: Parameters<typeof c.press>[0]) => { c.press(i); await vi.advanceTimersByTimeAsync(0) }
  return { ...r, panic, c, step }
}

describe('Panic', () => {
  it('previews count and total pnl', async () => {
    const { panic } = await setup()
    expect(await panic.preview()).toEqual({ count: 3, pnl: -212 })
  })
  it('cancels open orders then closes every position reduce-only with the opposite side', async () => {
    const { panic, gw } = await setup()
    const r = await panic.run()
    expect(gw.cancelled).toBe(1)
    expect(gw.placed).toEqual([
      { symbol: 'ETHUSDT', side: 'Sell', qty: 0.5, reduceOnly: true },
      { symbol: 'SOLUSDT', side: 'Buy', qty: 4, reduceOnly: true },
      { symbol: 'BTCUSDT', side: 'Sell', qty: 0.01, reduceOnly: true },
    ])
    expect(r.closed.every(c => c.ok)).toBe(true)
  })
  it('keeps going when one close fails', async () => {
    const { panic, gw } = await setup()
    gw.failSymbols.add('SOLUSDT')
    const r = await panic.run()
    expect(r.closed.map(c => c.ok)).toEqual([true, false, true])
    expect(r.closed[1].error).toBe('rejected SOLUSDT')
  })
  it('logs every close with origin panic', async () => {
    const { panic, store } = await setup()
    await panic.run()
    expect(store.recentLog(10).filter(e => e.origin === 'panic')).toHaveLength(3)
  })
})

describe('Panic on the lens', () => {
  it('double tap on the desk shows the flatten card and sends nothing', async () => {
    const { step, session, gw, c } = await setup()
    await step('double')
    expect(session.view).toEqual({ v: 'panic', count: 3, pnl: -212 })
    expect(c.lastText()).toContain('FLATTEN ALL?')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(gw.placed).toHaveLength(0)
  })
  it('swipe on the flatten card goes back to the desk', async () => {
    const { step, session, gw } = await setup()
    await step('double')
    await step('up')
    expect(session.view.v).toBe('desk')
    expect(gw.placed).toHaveLength(0)
  })
  it('tap flattens after the 3 s grace and lists each close', async () => {
    const { step, session, gw, c } = await setup()
    await step('double')
    await step('tap')
    expect(session.view.v).toBe('grace')
    await vi.advanceTimersByTimeAsync(2999)
    expect(gw.placed).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(1)
    expect(gw.placed).toHaveLength(3)
    expect(c.lastText()).toContain('Flattened 3 of 3')
  })
  it('tap during the grace window cancels the flatten', async () => {
    const { step, gw } = await setup()
    await step('double')
    await step('tap')
    await step('tap')
    await vi.advanceTimersByTimeAsync(5000)
    expect(gw.placed).toHaveLength(0)
  })
  it('double tap is ignored on a confirm card', async () => {
    const { step, session } = await setup()
    await step('tap') // actions
    await step('tap') // trim half → confirm
    await step('double')
    expect(session.view.v).toBe('confirm')
  })
  it('flatten still works during a tilt lock', async () => {
    const r = rig()
    r.gw.positionsList = [p('ETHUSDT', 'Buy', 0.5, 0)]
    const panic = new Panic({ gw: r.gw, orders: r.orders })
    await panic.run()
    expect(r.gw.placed).toHaveLength(1)
  })
  it('runWithGrace (Telegram) waits 3 s and returns a summary', async () => {
    const { panic, gw } = await setup()
    const run = panic.runWithGrace('telegram')
    await vi.advanceTimersByTimeAsync(3000)
    expect(await run.done).toBe('Flattened 3 of 3 positions (testnet).')
    expect(gw.placed).toHaveLength(3)
  })
})
