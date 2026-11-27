import { describe, expect, it } from 'vitest'
import { renderScreen, type PendingOrder, type RenderCtx, type TextBox } from '../src/index'

const ctx: RenderCtx = { now: 0, positions: [], prices: {}, away: null, testnet: true, spot: true }
const order: PendingOrder = { id: 'o', action: 'limit', symbol: 'SOLUSDT', side: 'Sell', qty: 1, price: 70, reduceOnly: true, notionalUsd: 70, label: 'SELL 1 SOL AT 70.00', origin: 'voice', draft: false }

describe('limit card', () => {
  it('says it is a limit that rests until filled', () => {
    const t = renderScreen({ v: 'confirm', order }, ctx).boxes.filter((b): b is TextBox => b.kind === 'text').map(b => b.content).join('\n')
    expect(t).toContain('SELL 1 SOL AT 70.00')
    expect(t).toContain('limit, waits for 70.00')
    expect(t).not.toContain('market')
  })
})
