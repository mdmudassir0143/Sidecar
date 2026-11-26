import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Rules } from '../src/rules'
import { PriceBook } from '../src/market'
import { Store } from '../src/store'

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(1_000_000) })
afterEach(() => vi.useRealTimers())

function setup() {
  const store = new Store(':memory:')
  const book = new PriceBook()
  const rules = new Rules({ store, book, clock: () => Date.now() })
  const fired: { id: string; price: number }[] = []
  rules.onFire((r, price) => fired.push({ id: r.id, price }))
  const tick = (symbol: string, price: number) => book.update(symbol, price, price, Date.now())
  return { store, book, rules, fired, tick }
}

describe('Rules', () => {
  it('fires close_below once when the price reaches it', () => {
    const { rules, fired, tick } = setup()
    const [r] = rules.arm(60, [{ kind: 'close_below', symbol: 'ETHUSDT', price: 3100 }])
    for (const p of [3150, 3120, 3099, 3090]) tick('ETHUSDT', p)
    expect(fired).toEqual([{ id: r.id, price: 3099 }])
  })
  it('fires close_above at or over the price', () => {
    const { rules, fired, tick } = setup()
    rules.arm(60, [{ kind: 'close_above', symbol: 'BTCUSDT', price: 70000 }])
    tick('BTCUSDT', 69999)
    tick('BTCUSDT', 70000)
    expect(fired).toHaveLength(1)
  })
  it('fires reduce_at when the price crosses from the side it was armed on', () => {
    const { rules, fired, tick } = setup()
    tick('SOLUSDT', 180)
    rules.arm(60, [{ kind: 'reduce_at', symbol: 'SOLUSDT', price: 190, fraction: 0.5 }])
    tick('SOLUSDT', 185)
    expect(fired).toHaveLength(0)
    tick('SOLUSDT', 190.5)
    expect(fired).toHaveLength(1)
  })
  it('never fires after the away window expires', () => {
    const { rules, fired, tick } = setup()
    rules.arm(60, [{ kind: 'close_below', symbol: 'ETHUSDT', price: 3100 }])
    vi.setSystemTime(1_000_000 + 61 * 60_000)
    tick('ETHUSDT', 3000)
    expect(fired).toHaveLength(0)
  })
  it('does not fire on a stale price that was already past the trigger when armed', () => {
    const { rules, fired, book } = setup()
    book.update('ETHUSDT', 3000, 3000, Date.now() - 60_000)
    rules.arm(60, [{ kind: 'close_below', symbol: 'ETHUSDT', price: 3100 }])
    rules.evaluate()
    expect(fired).toHaveLength(0)
  })
  it('reports the away state and clears it on disarm', () => {
    const { rules } = setup()
    rules.arm(45, [{ kind: 'close_below', symbol: 'ETHUSDT', price: 3100 }, { kind: 'alert_at', symbol: 'BTCUSDT', price: 70000 }])
    expect(rules.away()).toEqual({ until: 1_000_000 + 45 * 60_000, armed: 2 })
    const summary = rules.disarmAll()
    expect(summary).toEqual({ fired: 0, waiting: 2 })
    expect(rules.away()).toBeNull()
  })
  it('re-arming replaces the previous away session', () => {
    const { rules } = setup()
    rules.arm(45, [{ kind: 'close_below', symbol: 'ETHUSDT', price: 3100 }])
    rules.arm(30, [{ kind: 'close_below', symbol: 'SOLUSDT', price: 150 }])
    expect(rules.away()?.armed).toBe(1)
  })
})
