import type { BybitGateway } from './bybit/gateway'

type Tick = (symbol: string, last: number, mark: number) => void

export class PriceBook {
  private prices = new Map<string, { last: number; mark: number; at: number }>()
  private listeners: Tick[] = []

  constructor(private maxAgeMs = 5000) {}

  update(symbol: string, last: number, mark: number, at: number): void {
    if (!(last > 0)) return
    this.prices.set(symbol, { last, mark: mark > 0 ? mark : last, at })
    this.listeners.forEach(l => l(symbol, last, mark > 0 ? mark : last))
  }

  private fresh(symbol: string, now: number) {
    const p = this.prices.get(symbol)
    return p && now - p.at <= this.maxAgeMs ? p : null
  }

  last(symbol: string, now: number): number | null { return this.fresh(symbol, now)?.last ?? null }
  mark(symbol: string, now: number): number | null { return this.fresh(symbol, now)?.mark ?? null }

  snapshot(now: number): Record<string, number> {
    const out: Record<string, number> = {}
    for (const s of this.prices.keys()) {
      const p = this.fresh(s, now)
      if (p) out[s] = p.last
    }
    return out
  }

  onTick(cb: Tick): () => void {
    this.listeners.push(cb)
    return () => { this.listeners = this.listeners.filter(l => l !== cb) }
  }
}

/** Subscribes to tickers for `symbols()` and re-subscribes when that set changes (checked every 5 s). */
export function startFeed(g: BybitGateway, book: PriceBook, symbols: () => string[], clock: () => number = Date.now): () => void {
  let key = ''
  let unsub: (() => void) | null = null
  const sync = () => {
    const list = [...new Set(symbols())].sort()
    const next = list.join(',')
    if (next === key) return
    key = next
    unsub?.()
    unsub = g.subscribeTickers(list, (s, last, mark) => book.update(s, last, mark, clock()))
  }
  sync()
  const timer = setInterval(sync, 5000)
  timer.unref?.()
  return () => { clearInterval(timer); unsub?.() }
}
