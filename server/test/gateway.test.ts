import { describe, expect, it } from 'vitest'
import { ensureOneWay } from '../src/bybit/gateway'
import { FakeGateway } from '../src/bybit/fake'

const ethLong = { symbol: 'ETHUSDT', side: 'Buy' as const, size: 0.5, avgPrice: 3150, markPrice: 3180, unrealisedPnl: 15, stopLoss: null, liqPrice: null }

describe('ensureOneWay', () => {
  it('switches a hedge account with no positions', async () => {
    const g = new FakeGateway()
    g.mode = 'hedge'
    await ensureOneWay(g)
    expect(g.mode).toBe('one-way')
  })
  it('refuses a hedge account with open positions', async () => {
    const g = new FakeGateway()
    g.mode = 'hedge'
    g.positionsList = [ethLong]
    await expect(ensureOneWay(g)).rejects.toThrow(/Hedge mode/)
    expect(g.mode).toBe('hedge')
  })
  it('leaves a one-way account alone', async () => {
    const g = new FakeGateway()
    await ensureOneWay(g)
    expect(g.switched).toBe(0)
  })
})

describe('FakeGateway', () => {
  it('fails the next order once when failNext is set', async () => {
    const g = new FakeGateway()
    g.failNext = 'insufficient balance'
    expect(await g.placeMarket({ symbol: 'ETHUSDT', side: 'Buy', qty: 0.1, reduceOnly: false })).toEqual({ ok: false, orderId: null, error: 'insufficient balance' })
    const ok = await g.placeMarket({ symbol: 'ETHUSDT', side: 'Buy', qty: 0.1, reduceOnly: false })
    expect(ok.ok).toBe(true)
    expect(g.placed).toHaveLength(1)
  })
  it('applies fills to positions', async () => {
    const g = new FakeGateway()
    g.positionsList = [ethLong]
    await g.placeMarket({ symbol: 'ETHUSDT', side: 'Sell', qty: 0.2, reduceOnly: true })
    expect((await g.positions())[0].size).toBeCloseTo(0.3)
    await g.placeMarket({ symbol: 'ETHUSDT', side: 'Sell', qty: 0.3, reduceOnly: true })
    expect(await g.positions()).toEqual([])
  })
})
