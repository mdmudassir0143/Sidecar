import { describe, expect, it } from 'vitest'
import { Store } from '../src/store'
import type { ArmedRule, Decision, PendingOrder } from '@sidecar/shared'

const order: PendingOrder = { id: 'o1', action: 'market', symbol: 'ETHUSDT', side: 'Sell', qty: 0.5, price: null, reduceOnly: true, notionalUsd: 1600, label: 'SELL 0.5 ETH', origin: 'rule', draft: false }
const decision: Decision = { id: 'd1', ruleId: 'r1', order, createdAt: 0, deadline: 10_000, status: 'open', closedBy: null, note: '' }
const rule = (id: string, expiresAt: number, firedAt: number | null = null): ArmedRule => ({ id, spec: { kind: 'close_below', symbol: 'ETHUSDT', price: 3100 }, armedAt: 0, expiresAt, firedAt })

describe('Store', () => {
  it('closes a decision only once', () => {
    const s = new Store(':memory:')
    s.saveDecision(decision)
    expect(s.closeDecision('d1', 'done', 'lens', '')).toBe(true)
    expect(s.closeDecision('d1', 'done', 'telegram', '')).toBe(false)
    expect(s.openDecisions()).toEqual([])
  })
  it('lists only active rules', () => {
    const s = new Store(':memory:')
    s.saveRule(rule('live', 1000))
    s.saveRule(rule('expired', 10))
    s.saveRule(rule('fired', 1000, 5))
    expect(s.activeRules(100).map(r => r.id)).toEqual(['live'])
    s.markRuleFired('live', 200)
    expect(s.activeRules(300)).toEqual([])
  })
  it('disarms all rules', () => {
    const s = new Store(':memory:')
    s.saveRule(rule('a', 1000))
    s.disarmAll()
    expect(s.activeRules(1)).toEqual([])
  })
  it('returns the log newest first', () => {
    const s = new Store(':memory:')
    for (const at of [1, 2, 3]) s.log({ at, origin: 'system', text: `e${at}`, orderId: null, ok: true })
    expect(s.recentLog(2).map(e => e.text)).toEqual(['e3', 'e2'])
  })
  it('stores settings', () => {
    const s = new Store(':memory:')
    expect(s.getSetting('x')).toBeNull()
    s.setSetting('x', '42')
    expect(s.getSetting('x')).toBe('42')
  })
})
