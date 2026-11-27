import type { OpenOrder, Position } from '@sidecar/shared'
import type { BybitGateway, Instrument, LimitOrder, MarketOrder, PlaceResult } from './gateway'

/** In-memory gateway for tests and offline demos. */
export class FakeGateway implements BybitGateway {
  positionsList: Position[] = []
  placed: MarketOrder[] = []
  stops: { symbol: string; price: number }[] = []
  transfers: number[] = []
  cancelled = 0
  switched = 0
  mode: 'one-way' | 'hedge' = 'one-way'
  failNext: string | null = null
  seeded = false
  failSymbols = new Set<string>()
  instruments: Record<string, Instrument> = {
    BTCUSDT: { symbol: 'BTCUSDT', qtyStep: 0.001, minQty: 0.001, tickSize: 0.1 },
    ETHUSDT: { symbol: 'ETHUSDT', qtyStep: 0.01, minQty: 0.01, tickSize: 0.01 },
    SOLUSDT: { symbol: 'SOLUSDT', qtyStep: 0.1, minQty: 0.1, tickSize: 0.001 },
  }
  private seq = 0
  private listeners: ((s: string, last: number, mark: number) => void)[] = []

  async positions() { return this.positionsList.map(p => ({ ...p })) }
  async instrument(symbol: string) {
    const i = this.instruments[symbol]
    if (!i) throw new Error(`Unknown symbol ${symbol}`)
    return i
  }
  private fail(): PlaceResult | null {
    if (!this.failNext) return null
    const error = this.failNext
    this.failNext = null
    return { ok: false, orderId: null, error }
  }
  openList: OpenOrder[] = []
  openFails = false
  async openOrders(): Promise<OpenOrder[]> {
    if (this.openFails) throw new Error('openOrders failed')
    return this.openList.map(o => ({ ...o }))
  }
  async cancelOrder(symbol: string, id: string): Promise<PlaceResult> {
    const before = this.openList.length
    this.openList = this.openList.filter(o => !(o.symbol === symbol && o.id === id))
    return this.openList.length < before ? { ok: true, orderId: id, error: null } : { ok: false, orderId: id, error: 'Unknown order sent.' }
  }

  limits: LimitOrder[] = []
  async placeLimit(o: LimitOrder): Promise<PlaceResult> {
    const f = this.fail()
    if (f) return f
    this.limits.push({ ...o })
    return { ok: true, orderId: `fake-limit-${this.limits.length}`, error: null }
  }

  async placeMarket(o: MarketOrder): Promise<PlaceResult> {
    const f = this.fail()
    if (f) return f
    if (this.failSymbols.has(o.symbol)) return { ok: false, orderId: null, error: `rejected ${o.symbol}` }
    const p = this.positionsList.find(x => x.symbol === o.symbol)
    // Like Bybit: reduce-only may only shrink an existing position on the opposite side.
    if (o.reduceOnly && (!p || p.side === o.side)) return { ok: false, orderId: null, error: 'reduce-only order would not reduce a position' }
    this.placed.push({ ...o })
    const signed = o.side === 'Buy' ? o.qty : -o.qty
    if (!p) {
      if (!o.reduceOnly) this.positionsList.push({ symbol: o.symbol, side: o.side, size: o.qty, avgPrice: 0, markPrice: 0, unrealisedPnl: 0, stopLoss: null, liqPrice: null })
    } else {
      const cur = p.side === 'Buy' ? p.size : -p.size
      const next = Math.round((cur + signed) * 1e8) / 1e8
      if (next === 0) this.positionsList = this.positionsList.filter(x => x !== p)
      else { p.size = Math.abs(next); p.side = next > 0 ? 'Buy' : 'Sell' }
    }
    return { ok: true, orderId: `fake-${++this.seq}`, error: null }
  }
  async cancelAll() { this.cancelled++ }
  async setStop(symbol: string, price: number): Promise<PlaceResult> {
    const f = this.fail()
    if (f) return f
    this.stops.push({ symbol, price })
    return { ok: true, orderId: null, error: null }
  }
  async positionMode() { return this.mode }
  async switchToOneWay() { this.mode = 'one-way'; this.switched++ }
  async transferFundToUnified(usd: number): Promise<PlaceResult> {
    this.transfers.push(usd)
    return { ok: true, orderId: `xfer-${++this.seq}`, error: null }
  }
  subscribeTickers(_symbols: string[], onPrice: (s: string, last: number, mark: number) => void) {
    this.listeners.push(onPrice)
    return () => { this.listeners = this.listeners.filter(l => l !== onPrice) }
  }
  emitPrice(symbol: string, last: number, mark = last) { this.listeners.forEach(l => l(symbol, last, mark)) }
}
