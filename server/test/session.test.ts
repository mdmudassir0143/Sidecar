import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Position } from '@sidecar/shared'
import { rig, TestClient } from './helpers'

const pos = (symbol: string, size: number): Position => ({ symbol, side: 'Buy', size, avgPrice: 3100, markPrice: 3200, unrealisedPnl: 5, stopLoss: null, liqPrice: null })

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(1_000_000)
})
afterEach(() => vi.useRealTimers())

async function ready() {
  const r = rig()
  r.gw.positionsList = [pos('ETHUSDT', 0.5), pos('SOLUSDT', 4)]
  r.book.update('ETHUSDT', 3200, 3200, Date.now())
  r.book.update('SOLUSDT', 187, 187, Date.now())
  await r.session.refreshPositions()
  const c = new TestClient()
  r.session.attach(c)
  c.sayHello('lens')
  return { ...r, c }
}

describe('Session desk', () => {
  it('sends the current screen on hello', async () => {
    const { c } = await ready()
    expect(c.lastText()).toContain('ETH')
  })
  it('swipes through positions to the exit card', async () => {
    const { c, session } = await ready()
    c.press('down')
    await vi.advanceTimersByTimeAsync(0)
    expect(c.lastText()).toContain('SOL')
    c.press('down')
    await vi.advanceTimersByTimeAsync(0)
    expect(c.lastText()).toContain('Exit Sidecar')
    c.press('down')
    await vi.advanceTimersByTimeAsync(0)
    expect(session.view).toEqual({ v: 'desk', index: 0 })
  })
  it('tap on the exit card asks the lens to exit', async () => {
    const { c } = await ready()
    c.press('up')
    await vi.advanceTimersByTimeAsync(0)
    c.press('tap')
    await vi.advanceTimersByTimeAsync(0)
    expect(c.screens().at(-1)?.layout).toBe('exit')
  })
})

describe('Session actions', () => {
  it('tap on a position opens its actions, Close prepares a full reduce-only order', async () => {
    const { c, session } = await ready()
    c.press('tap')
    await vi.advanceTimersByTimeAsync(0)
    expect(session.view).toEqual({ v: 'actions', symbol: 'ETHUSDT', sel: 0 })
    c.press('down')
    await vi.advanceTimersByTimeAsync(0)
    c.press('tap')
    await vi.advanceTimersByTimeAsync(0)
    expect(session.view.v).toBe('confirm')
    if (session.view.v !== 'confirm') return
    expect(session.view.order).toMatchObject({ reduceOnly: true, qty: 0.5, side: 'Sell', symbol: 'ETHUSDT' })
  })
  it('swipe on a confirm card cancels back to the desk', async () => {
    const { c, session } = await ready()
    c.press('tap'); await vi.advanceTimersByTimeAsync(0)
    c.press('tap'); await vi.advanceTimersByTimeAsync(0) // Trim half
    expect(session.view.v).toBe('confirm')
    c.press('down'); await vi.advanceTimersByTimeAsync(0)
    expect(session.view.v).toBe('desk')
  })
  it('shows a readable error when an action cannot be prepared', async () => {
    const { c, session, gw } = await ready()
    gw.positionsList = [pos('ETHUSDT', 0.01)]
    await session.refreshPositions()
    c.press('tap'); await vi.advanceTimersByTimeAsync(0)
    c.press('tap'); await vi.advanceTimersByTimeAsync(0) // Trim half of 0.01
    expect(c.lastText()).toContain('Below Bybit minimum 0.01 ETH')
  })
})

describe('Session native list selection', () => {
  it('a tap carrying the list index picks that action', async () => {
    const { session } = await ready()
    await session.input('tap')
    await session.input('tap', 1) // Close, selected natively on the glasses
    expect(session.view.v).toBe('confirm')
    if (session.view.v === 'confirm') expect(session.view.order.qty).toBe(0.5)
  })
})

describe('Session grace and reconnect', () => {
  it('a lens that reconnects mid-grace gets the grace screen and the order is sent once', async () => {
    const { c, session, gw } = await ready()
    c.press('tap'); await vi.advanceTimersByTimeAsync(0)
    c.press('down'); await vi.advanceTimersByTimeAsync(0)
    c.press('tap'); await vi.advanceTimersByTimeAsync(0) // Close → confirm
    c.press('tap'); await vi.advanceTimersByTimeAsync(0) // → grace
    expect(session.view.v).toBe('grace')
    c.disconnect()

    await vi.advanceTimersByTimeAsync(1000)
    const c2 = new TestClient()
    session.attach(c2)
    c2.sayHello('lens')
    expect(c2.screens().at(-1)?.layout).toBe('grace')

    await vi.advanceTimersByTimeAsync(2500)
    expect(gw.placed).toHaveLength(1)
    expect(c2.lastText()).toContain('Filled')
    expect(c2.lastText()).toContain('fake-1')
  })
  it('tap during grace cancels and sends nothing', async () => {
    const { c, session, gw } = await ready()
    c.press('tap'); await vi.advanceTimersByTimeAsync(0)
    c.press('tap'); await vi.advanceTimersByTimeAsync(0)
    c.press('tap'); await vi.advanceTimersByTimeAsync(0) // grace
    c.press('tap'); await vi.advanceTimersByTimeAsync(0) // cancel
    await vi.advanceTimersByTimeAsync(5000)
    expect(gw.placed).toHaveLength(0)
    expect(session.view.v).toBe('desk')
  })
  it('results return to the desk on their own after 4 s', async () => {
    const { session } = await ready()
    session.show({ v: 'result', ok: true, title: 'Filled', detail: 'x' })
    await vi.advanceTimersByTimeAsync(4000)
    expect(session.view.v).toBe('desk')
  })
})
