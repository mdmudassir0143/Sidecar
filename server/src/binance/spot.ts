import { createHmac } from 'node:crypto'
import type { OpenOrder, Position } from '@sidecar/shared'
import type { BybitGateway as Gateway, Instrument, LimitOrder, MarketOrder, PlaceResult } from '../bybit/gateway'

/** Binance Spot TESTNET only. Never pointed at the live exchange. */
const REST = 'https://testnet.binance.vision'
const WS = 'wss://stream.testnet.binance.vision/stream'

export function sign(query: string, secret: string): string {
  return createHmac('sha256', secret).update(query).digest('hex')
}

/** A quantity floored to the step, written without float noise (Binance rejects 0.15000000000000002). */
export function qtyString(qty: number, step: number): string {
  const decimals = Math.max(0, Math.round(-Math.log10(step)))
  const n = Math.floor(qty / step + 1e-9)
  return String(Number((n * step).toFixed(decimals)))
}

interface Filter { filterType: string; tickSize?: string; minQty?: string; stepSize?: string }
export function parseFilters(info: { symbols: { symbol: string; filters: Filter[] }[] }, symbol: string): Instrument {
  const s = info.symbols.find(x => x.symbol === symbol)
  if (!s) throw new Error(`Unknown symbol ${symbol}`)
  const lot = s.filters.find(f => f.filterType === 'LOT_SIZE')
  const price = s.filters.find(f => f.filterType === 'PRICE_FILTER')
  return { symbol, qtyStep: Number(lot?.stepSize ?? 0.0001), minQty: Number(lot?.minQty ?? 0.0001), tickSize: Number(price?.tickSize ?? 0.01) }
}

export interface BinanceSpotOpts {
  key: string
  secret: string
  /** The USDT pairs Sidecar watches; their coin balances are the "positions". */
  symbols: string[]
  fetch?: typeof fetch
  now?: () => number
}

/**
 * Binance Spot testnet behind the same interface as Bybit. Spot has no positions, shorts, stops or liquidations:
 * a coin balance on a watched pair is a long, closing sells the coin, and the futures-only actions say so.
 */
export class BinanceSpot implements Gateway {
  private f: typeof fetch
  private now: () => number
  private instruments = new Map<string, Instrument>()

  constructor(private o: BinanceSpotOpts) {
    this.f = o.fetch ?? fetch
    this.now = o.now ?? Date.now
  }

  private async call<T>(method: 'GET' | 'POST' | 'DELETE', path: string, params: Record<string, string> = {}, signed = false): Promise<T> {
    let query = new URLSearchParams(params).toString()
    const headers: Record<string, string> = {}
    if (signed) {
      query = query ? `${query}&recvWindow=5000&timestamp=${this.now()}` : `recvWindow=5000&timestamp=${this.now()}`
      query += `&signature=${sign(query, this.o.secret)}`
      headers['X-MBX-APIKEY'] = this.o.key
    }
    const res = await this.f(`${REST}${path}${query ? `?${query}` : ''}`, { method, headers })
    const body = (await res.json().catch(() => ({}))) as T & { code?: number; msg?: string }
    if (!res.ok) throw Object.assign(new Error(body.msg || `Binance ${res.status}`), { code: body.code })
    return body
  }

  private coin(symbol: string) {
    return symbol.replace(/USDT$/, '')
  }

  async positions(): Promise<Position[]> {
    const acct = await this.call<{ balances: { asset: string; free: string; locked: string }[] }>('GET', '/api/v3/account', { omitZeroBalances: 'true' }, true)
    const held = this.o.symbols
      .map(symbol => ({ symbol, b: acct.balances.find(x => x.asset === this.coin(symbol)) }))
      .filter(x => x.b && Number(x.b.free) > 0)
    if (!held.length) return []
    const prices = await this.call<{ symbol: string; price: string }[]>('GET', '/api/v3/ticker/price', { symbols: JSON.stringify(held.map(h => h.symbol)) })
    return held.map(({ symbol, b }) => {
      const p = Number(prices.find(x => x.symbol === symbol)?.price ?? 0)
      // Spot keeps no entry price for coins it was given, so the mark stands in and the PnL starts at zero.
      return { symbol, side: 'Buy' as const, size: Number(b!.free), avgPrice: p, markPrice: p, unrealisedPnl: 0, stopLoss: null, liqPrice: null, locked: Number(b!.locked) || 0 }
    })
  }

  async instrument(symbol: string): Promise<Instrument> {
    const hit = this.instruments.get(symbol)
    if (hit) return hit
    const info = await this.call<{ symbols: { symbol: string; filters: Filter[] }[] }>('GET', '/api/v3/exchangeInfo', { symbol })
    const inst = parseFilters(info, symbol)
    this.instruments.set(symbol, inst)
    return inst
  }

  async placeMarket(o: MarketOrder): Promise<PlaceResult> {
    try {
      const step = this.instruments.get(o.symbol)?.qtyStep ?? 0.00001
      const r = await this.call<{ orderId: number }>('POST', '/api/v3/order', { symbol: o.symbol, side: o.side === 'Buy' ? 'BUY' : 'SELL', type: 'MARKET', quantity: qtyString(o.qty, step), newOrderRespType: 'RESULT' }, true)
      return { ok: true, orderId: String(r.orderId), error: null }
    } catch (e) {
      return { ok: false, orderId: null, error: (e as Error).message }
    }
  }

  async placeLimit(o: LimitOrder): Promise<PlaceResult> {
    try {
      const inst = this.instruments.get(o.symbol) ?? await this.instrument(o.symbol)
      const price = qtyString(Math.round(o.price / inst.tickSize) * inst.tickSize + inst.tickSize * 1e-6, inst.tickSize)
      const r = await this.call<{ orderId: number }>('POST', '/api/v3/order', { symbol: o.symbol, side: o.side === 'Buy' ? 'BUY' : 'SELL', type: 'LIMIT', timeInForce: 'GTC', quantity: qtyString(o.qty, inst.qtyStep), price, newOrderRespType: 'RESULT' }, true)
      return { ok: true, orderId: String(r.orderId), error: null }
    } catch (e) {
      return { ok: false, orderId: null, error: (e as Error).message }
    }
  }

  async openOrders(): Promise<OpenOrder[]> {
    const list = await this.call<{ symbol: string; orderId: number; price: string; origQty: string; executedQty: string; type: string; side: string; time: number }[]>('GET', '/api/v3/openOrders', {}, true)
    return list
      .filter(o => this.o.symbols.includes(o.symbol))
      .map(o => ({ id: String(o.orderId), symbol: o.symbol, side: o.side === 'BUY' ? 'Buy' as const : 'Sell' as const, type: o.type.charAt(0) + o.type.slice(1).toLowerCase().replace(/_/g, ' '), price: Number(o.price), qty: Number(o.origQty), filled: Number(o.executedQty), createdAt: o.time }))
      .sort((a, b) => b.createdAt - a.createdAt)
  }

  async cancelOrder(symbol: string, id: string): Promise<PlaceResult> {
    try {
      await this.call('DELETE', '/api/v3/order', { symbol, orderId: id }, true)
      return { ok: true, orderId: id, error: null }
    } catch (e) {
      return { ok: false, orderId: id, error: (e as Error).message }
    }
  }

  async cancelAll(): Promise<void> {
    await Promise.all(this.o.symbols.map(symbol => this.call('DELETE', '/api/v3/openOrders', { symbol }, true).catch(() => {})))
  }

  async setStop(_symbol?: string, _price?: number): Promise<PlaceResult> {
    return { ok: false, orderId: null, error: 'Stop-loss orders need futures; Binance spot testnet has none' }
  }

  async positionMode(): Promise<'one-way' | 'hedge'> {
    return 'one-way'
  }

  async switchToOneWay(): Promise<void> {}

  async transferFundToUnified(): Promise<PlaceResult> {
    return { ok: false, orderId: null, error: 'Transfers are not available on Binance spot testnet' }
  }

  /** Current prices for `symbols` from REST. Empty on failure: the next poll or a stream tick will cover it. */
  async pollPrices(symbols: string[]): Promise<[string, number][]> {
    if (!symbols.length) return []
    try {
      const rows = await this.call<{ symbol: string; price: string }[]>('GET', '/api/v3/ticker/price', { symbols: JSON.stringify(symbols) })
      return rows.map(r => [r.symbol, Number(r.price)] as [string, number]).filter(([, p]) => p > 0)
    } catch {
      return []
    }
  }

  /**
   * Live prices: the miniTicker stream for moves, plus a REST poll every 2 s. The stream only sends when a trade
   * happens, and the testnet is thin (ETH can go 10+ s without one), so without the poll a quiet but current price
   * would look stale and orders would be refused with "No live price".
   */
  subscribeTickers(symbols: string[], onPrice: (symbol: string, last: number, mark: number) => void): () => void {
    let ws: WebSocket | null = null
    let stopped = false
    const poll = async () => {
      for (const [s, p] of await this.pollPrices(symbols)) if (!stopped) onPrice(s, p, p)
    }
    void poll()
    const timer = setInterval(() => void poll(), 2000)
    timer.unref?.()
    let retry = 500
    const open = () => {
      const streams = symbols.map(s => `${s.toLowerCase()}@miniTicker`).join('/')
      ws = new WebSocket(`${WS}?streams=${streams}`)
      ws.onopen = () => { retry = 500 }
      ws.onmessage = ev => {
        try {
          const d = JSON.parse(String(ev.data)).data as { s?: string; c?: string }
          const last = Number(d?.c)
          if (d?.s && last > 0) onPrice(d.s, last, last)
        } catch { /* ignore */ }
      }
      ws.onclose = () => {
        if (stopped) return
        setTimeout(open, retry)
        retry = Math.min(10_000, retry * 2)
      }
    }
    open()
    return () => { stopped = true; clearInterval(timer); ws?.close() }
  }
}
