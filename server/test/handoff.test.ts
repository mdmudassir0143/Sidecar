import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Position } from '@sidecar/shared'
import { Rules } from '../src/rules'
import { Decisions } from '../src/decisions'
import { wireHandoff } from '../src/handoff'
import { rig, TestClient } from './helpers'

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(1_000_000) })
afterEach(() => vi.useRealTimers())

const eth: Position = { symbol: 'ETHUSDT', side: 'Buy', size: 0.5, avgPrice: 3150, markPrice: 3200, unrealisedPnl: 25, stopLoss: null, liqPrice: null }

async function setup() {
  const r = rig()
  r.gw.positionsList = [{ ...eth }]
  const tick = (p: number) => r.book.update('ETHUSDT', p, p, Date.now())
  tick(3200)
  await r.session.refreshPositions()
  const rules = new Rules({ store: r.store, book: r.book, clock: r.clock })
  const decisions = new Decisions({ store: r.store, orders: r.orders, clock: r.clock, timeoutMs: 10_000 })
  wireHandoff(r.session, { rules, decisions, orders: r.orders, gw: r.gw })
  const c = new TestClient()
  r.session.attach(c)
  c.sayHello('lens')
  const step = async (i: Parameters<typeof c.press>[0]) => { c.press(i); await vi.advanceTimersByTimeAsync(0) }
  return { ...r, rules, decisions, c, tick, step }
}

async function armEthRule(s: Awaited<ReturnType<typeof setup>>) {
  s.session.show({ v: 'handoff_review', minutes: 60, rules: [{ kind: 'close_below', symbol: 'ETHUSDT', price: 3100 }] })
  await s.step('tap')
}

describe('handoff on the lens', () => {
  it('tap arms the rules and the desk shows the away status', async () => {
    const s = await setup()
    await armEthRule(s)
    expect(s.rules.away()).toEqual({ until: 1_000_000 + 3_600_000, armed: 1 })
    s.session.toDesk()
    expect(s.c.lastText()).toContain('AWAY 60m')
  })
  it('swipe on the review cancels without arming', async () => {
    const s = await setup()
    s.session.show({ v: 'handoff_review', minutes: 60, rules: [{ kind: 'close_below', symbol: 'ETHUSDT', price: 3100 }] })
    await s.step('down')
    expect(s.rules.away()).toBeNull()
    expect(s.session.view.v).toBe('desk')
  })
  it('a fired rule shows a decision card with the rule and the close order', async () => {
    const s = await setup()
    await armEthRule(s)
    s.session.toDesk()
    s.tick(3098)
    await vi.advanceTimersByTimeAsync(0)
    expect(s.session.view.v).toBe('decision')
    expect(s.c.lastText()).toContain('ETH below 3,100.0, now 3,098.0')
    expect(s.c.lastText()).toContain('SELL 0.5 ETH')
  })
  it('tap on the decision closes the position now', async () => {
    const s = await setup()
    await armEthRule(s)
    s.session.toDesk()
    s.tick(3098)
    await vi.advanceTimersByTimeAsync(0)
    await s.step('tap')
    expect(s.gw.placed).toEqual([{ symbol: 'ETHUSDT', side: 'Sell', qty: 0.5, reduceOnly: true }])
    expect(s.c.lastText()).toContain('Filled')
  })
  it('swipe on the decision skips it', async () => {
    const s = await setup()
    await armEthRule(s)
    s.session.toDesk()
    s.tick(3098)
    await vi.advanceTimersByTimeAsync(0)
    await s.step('down')
    await vi.advanceTimersByTimeAsync(20_000)
    expect(s.gw.placed).toHaveLength(0)
  })
  it('a decision never interrupts a confirm card and shows after it with the time left', async () => {
    const s = await setup()
    await armEthRule(s)
    s.session.toDesk()
    await s.step('tap') // actions
    await s.step('tap') // Trim half → confirm
    expect(s.session.view.v).toBe('confirm')
    s.tick(3098)
    await vi.advanceTimersByTimeAsync(3000)
    expect(s.session.view.v).toBe('confirm')
    await s.step('down') // cancel confirm
    expect(s.session.view.v).toBe('decision')
    expect(s.c.lastText()).toContain('doing it in 7s')
  })
  it('runs on timeout even while hidden behind a confirm card', async () => {
    const s = await setup()
    await armEthRule(s)
    s.session.toDesk()
    await s.step('tap')
    await s.step('tap')
    s.tick(3098)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(s.gw.placed).toHaveLength(1)
    expect(s.session.view.v).toBe('confirm')
  })
  it('an alert rule only shows a message', async () => {
    const s = await setup()
    s.session.show({ v: 'handoff_review', minutes: 60, rules: [{ kind: 'alert_at', symbol: 'ETHUSDT', price: 3300 }] })
    await s.step('tap')
    s.session.toDesk()
    s.tick(3301)
    await vi.advanceTimersByTimeAsync(0)
    expect(s.session.view).toMatchObject({ v: 'message' })
    expect(s.c.lastText()).toContain('ETH hit 3,300.0')
    expect(s.decisions.current()).toBeNull()
  })
  it("\"I'm back\" disarms and summarises", async () => {
    const s = await setup()
    await armEthRule(s)
    s.session.onBack?.()
    expect(s.rules.away()).toBeNull()
    expect(s.c.lastText()).toContain('Welcome back. 1 rule: 0 fired, 1 disarmed')
  })
})
