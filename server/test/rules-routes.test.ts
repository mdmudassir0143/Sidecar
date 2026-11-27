import { describe, expect, it, vi } from 'vitest'
import Fastify from 'fastify'
import { handoffRoutes, type HandoffRouteSession } from '../src/handoff'

function setup(blocking = false) {
  const shown: unknown[] = []
  const session: HandoffRouteSession = {
    isBlocking: () => blocking,
    show: v => void shown.push(v),
    onBack: vi.fn(),
  }
  const app = Fastify()
  handoffRoutes(app, session)
  return { app, shown, session }
}

const rule = { kind: 'close_below', symbol: 'ETHUSDT', price: 3100 }

describe('POST /rules/review', () => {
  it('puts the away rules on the lens for a tap to arm', async () => {
    const { app, shown } = setup()
    const res = await app.inject({ method: 'POST', url: '/rules/review', payload: { minutes: 60, rules: [rule, { kind: 'reduce_at', symbol: 'SOLUSDT', price: 190, fraction: 0.5 }] } })
    expect(res.statusCode).toBe(200)
    expect(shown).toEqual([{ v: 'handoff_review', minutes: 60, rules: [rule, { kind: 'reduce_at', symbol: 'SOLUSDT', price: 190, fraction: 0.5 }] }])
  })

  it('refuses bad input without touching the lens', async () => {
    const { app, shown } = setup()
    for (const payload of [
      { minutes: 60, rules: [] },
      { minutes: 0, rules: [rule] },
      { minutes: 60, rules: [{ ...rule, price: -1 }] },
      { minutes: 60, rules: [{ ...rule, symbol: 'eth' }] },
      { minutes: 60, rules: [{ kind: 'reduce_at', symbol: 'ETHUSDT', price: 3100, fraction: 2 }] },
      { minutes: 60, rules: [rule, rule, rule, rule, rule] },
    ]) {
      const res = await app.inject({ method: 'POST', url: '/rules/review', payload })
      expect(res.statusCode, JSON.stringify(payload)).toBe(400)
    }
    expect(shown).toEqual([])
  })

  it('waits while the lens is busy with a confirm or decision', async () => {
    const { app, shown } = setup(true)
    const res = await app.inject({ method: 'POST', url: '/rules/review', payload: { minutes: 60, rules: [rule] } })
    expect(res.statusCode).toBe(409)
    expect(shown).toEqual([])
  })
})

describe('POST /rules/disarm', () => {
  it('runs the same "I\'m back" path as the voice command', async () => {
    const { app, session } = setup()
    const res = await app.inject({ method: 'POST', url: '/rules/disarm' })
    expect(res.statusCode).toBe(200)
    expect(session.onBack).toHaveBeenCalledOnce()
  })
})
