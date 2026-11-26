import { describe, expect, it } from 'vitest'
import { PriceBook, startFeed } from '../src/market'
import { FakeGateway } from '../src/bybit/fake'

describe('PriceBook', () => {
  it('returns null for an unknown symbol', () => {
    expect(new PriceBook().last('ETHUSDT', 0)).toBeNull()
  })
  it('treats prices older than 5s as stale', () => {
    const b = new PriceBook()
    b.update('ETHUSDT', 3200, 3201, 0)
    expect(b.last('ETHUSDT', 4999)).toBe(3200)
    expect(b.mark('ETHUSDT', 4999)).toBe(3201)
    expect(b.last('ETHUSDT', 6000)).toBeNull()
  })
  it('ignores non-positive prices', () => {
    const b = new PriceBook()
    b.update('ETHUSDT', 3200, 3200, 0)
    b.update('ETHUSDT', 0, 0, 10)
    expect(b.last('ETHUSDT', 20)).toBe(3200)
  })
  it('notifies listeners on valid updates only', () => {
    const b = new PriceBook()
    const seen: number[] = []
    b.onTick((_s, last) => seen.push(last))
    b.update('ETHUSDT', 3200, 3200, 0)
    b.update('ETHUSDT', -1, -1, 1)
    expect(seen).toEqual([3200])
  })
  it('snapshots only fresh prices', () => {
    const b = new PriceBook()
    b.update('ETHUSDT', 3200, 3200, 0)
    b.update('BTCUSDT', 60000, 60000, 9000)
    expect(b.snapshot(10000)).toEqual({ BTCUSDT: 60000 })
  })
})

describe('startFeed', () => {
  it('pipes gateway ticks into the book', () => {
    const g = new FakeGateway()
    const b = new PriceBook()
    let now = 100
    startFeed(g, b, () => ['ETHUSDT'], () => now)
    g.emitPrice('ETHUSDT', 3150)
    expect(b.last('ETHUSDT', now)).toBe(3150)
  })
})
