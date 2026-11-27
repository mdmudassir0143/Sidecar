import { describe, expect, it } from 'vitest'
import type { Decision } from '@sidecar/shared'
import { decisionText, outcomeText, parseCallback, pairChat, statusText } from '../src/telegram'
import { Store } from '../src/store'

const d: Decision = {
  id: 'abc', ruleId: 'r', createdAt: 0, deadline: 10_000, status: 'open', closedBy: null, note: 'ETH below 3,100.0, now 3,098.0',
  order: { id: 'o', action: 'market', symbol: 'ETHUSDT', side: 'Sell', qty: 0.5, price: null, reduceOnly: true, notionalUsd: 1549, label: 'SELL 0.5 ETH', origin: 'rule', draft: false },
}

describe('telegram text', () => {
  it('describes a decision with its countdown', () => {
    expect(decisionText(d)).toBe('Rule hit: ETH below 3,100.0, now 3,098.0\nSELL 0.5 ETH, about $1,549 (testnet)\nRuns in 10s unless you skip.')
  })
  it('describes outcomes', () => {
    expect(outcomeText({ ...d, status: 'done', closedBy: 'telegram' }, { ok: true, orderId: 'a1f2c3d4e5', error: null, label: 'SELL 0.5 ETH' })).toBe('Done: SELL 0.5 ETH. Order a1f2c3d4')
    expect(outcomeText({ ...d, status: 'timeout', closedBy: 'timeout' }, { ok: true, orderId: 'x', error: null, label: 'SELL 0.5 ETH' })).toBe('Ran on timeout: SELL 0.5 ETH. Order x')
    expect(outcomeText({ ...d, status: 'skipped', closedBy: 'lens' })).toBe('Skipped on the glasses. Nothing was sent.')
    expect(outcomeText({ ...d, status: 'failed', note: 'insufficient margin' }, { ok: false, orderId: null, error: 'insufficient margin', label: 'SELL 0.5 ETH' })).toBe('Not sent: insufficient margin')
  })
  it('summarises status', () => {
    const t = statusText([{ symbol: 'ETHUSDT', side: 'Buy', size: 0.5, avgPrice: 3100, markPrice: 3200, unrealisedPnl: 50, stopLoss: null, liqPrice: null }], { until: 60 * 60_000, armed: 2 }, 0)
    expect(t).toContain('ETH long 0.5  +$50.00')
    expect(t).toContain('Away 60m, 2 rules armed')
  })
  it('on spot, says what you hold and its worth, not long and P&L', () => {
    const t = statusText([{ symbol: 'BTCUSDT', side: 'Buy', size: 0.5, avgPrice: 0, markPrice: 59844, unrealisedPnl: 0, stopLoss: null, liqPrice: null }], null, 0, undefined, true)
    expect(t).toContain('BTC 0.5 held  $29,922')
    expect(t).not.toContain('long')
  })
})

describe('parseCallback', () => {
  it('reads decision buttons', () => {
    expect(parseCallback('d:abc:skip')).toEqual({ kind: 'decision', id: 'abc', action: 'skip' })
    expect(parseCallback('d:abc:do')).toEqual({ kind: 'decision', id: 'abc', action: 'do' })
  })
  it('reads the flatten button with its issue time', () => {
    expect(parseCallback('p:go:lfls')).toEqual({ kind: 'flatten', issuedAt: parseInt('lfls', 36) })
    expect(parseCallback('p:go')).toBeNull()
  })
  it('rejects junk', () => {
    expect(parseCallback('d:abc')).toBeNull()
    expect(parseCallback('x')).toBeNull()
  })
})

describe('pairChat', () => {
  it('pairs the first chat and refuses others', () => {
    const s = new Store(':memory:')
    expect(pairChat(s, 42)).toBe(true)
    expect(pairChat(s, 42)).toBe(true)
    expect(pairChat(s, 7)).toBe(false)
  })
})
