import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routeParse } from '../src/voice/route'
import { RETRY } from '../src/voice/capture'
import { rig } from './helpers'

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(1_000_000) })
afterEach(() => vi.useRealTimers())

async function setup() {
  const r = rig()
  r.gw.positionsList = [{ symbol: 'ETHUSDT', side: 'Buy', size: 0.5, avgPrice: 3100, markPrice: 3200, unrealisedPnl: 5, stopLoss: null, liqPrice: null }]
  r.book.update('ETHUSDT', 3200, 3200, Date.now())
  await r.session.refreshPositions()
  return r
}

describe('routeParse', () => {
  it('turns a grammar order into a confirm card', async () => {
    const { session } = await setup()
    await routeParse(session, { text: 'close eth', intent: { kind: 'reduce', symbol: 'ETHUSDT', fraction: 1 }, source: 'grammar' })
    expect(session.view.v).toBe('confirm')
    if (session.view.v === 'confirm') {
      expect(session.view.order.draft).toBe(false)
      expect(session.view.order.origin).toBe('voice')
    }
  })
  it('marks LLM orders as drafts', async () => {
    const { session } = await setup()
    await routeParse(session, { text: 'get me out of ether', intent: { kind: 'reduce', symbol: 'ETHUSDT', fraction: 1 }, source: 'llm' })
    expect(session.view.v === 'confirm' && session.view.order.draft).toBe(true)
  })
  it('shows a handoff for review', async () => {
    const { session } = await setup()
    await routeParse(session, { text: 'x', intent: { kind: 'handoff', minutes: 60, rules: [{ kind: 'close_below', symbol: 'ETHUSDT', price: 3100 }] }, source: 'grammar' })
    expect(session.view).toEqual({ v: 'handoff_review', minutes: 60, rules: [{ kind: 'close_below', symbol: 'ETHUSDT', price: 3100 }] })
  })
  it('asks to retry when nothing was understood', async () => {
    const { session } = await setup()
    await routeParse(session, { text: 'banana', intent: null, source: 'none' })
    expect(session.view).toEqual({ v: 'message', text: RETRY })
  })
  it('an unparsed line keeps a tilt card that just appeared', async () => {
    const { session } = await setup()
    session.show({ v: 'tilt', until: Date.now() + 600_000 })
    await routeParse(session, { text: 'come on come on', intent: null, source: 'none' })
    expect(session.view.v).toBe('tilt')
  })
  it('cancel and status go back to the desk', async () => {
    const { session } = await setup()
    await routeParse(session, { text: 'cancel', intent: { kind: 'cancel' }, source: 'grammar' })
    expect(session.view.v).toBe('desk')
  })
  it('flatten opens the panic flow', async () => {
    const { session } = await setup()
    const panic = vi.fn()
    session.onDouble = panic
    await routeParse(session, { text: 'flatten everything', intent: { kind: 'flatten' }, source: 'grammar' })
    expect(panic).toHaveBeenCalled()
  })
})
