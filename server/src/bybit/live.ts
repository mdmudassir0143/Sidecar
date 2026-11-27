import { randomUUID } from 'node:crypto'
import { RestClientV5, WebsocketClient } from 'bybit-api'
import type { Position, OpenOrder } from '@sidecar/shared'
import type { BybitGateway, Instrument, LimitOrder, MarketOrder, PlaceResult } from './gateway'

const CATEGORY = 'linear' as const

function num(v: unknown): number | null {
  const n = Number(v)
  return Number.isFinite(n) && n !== 0 ? n : null
}

/** Bybit v5 TESTNET gateway. Never constructed with testnet:false. */
export class LiveGateway implements BybitGateway {
  private rest: RestClientV5
  private ws: WebsocketClient | null = null
  private instruments = new Map<string, Instrument>()

  constructor(key: string, secret: string) {
    this.rest = new RestClientV5({ testnet: true, key, secret })
  }

  private async raw() {
    const r = await this.rest.getPositionInfo({ category: CATEGORY, settleCoin: 'USDT' })
    if (r.retCode !== 0) throw new Error(`Bybit positions: ${r.retMsg}`)
    return r.result.list.filter(p => Number(p.size) > 0)
  }

  async positions(): Promise<Position[]> {
    return (await this.raw()).map(p => ({
      symbol: p.symbol,
      side: p.side as Position['side'],
      size: Number(p.size),
      avgPrice: Number(p.avgPrice),
      markPrice: Number(p.markPrice),
      unrealisedPnl: Number(p.unrealisedPnl),
      stopLoss: num(p.stopLoss),
      liqPrice: num(p.liqPrice),
    }))
  }

  async instrument(symbol: string): Promise<Instrument> {
    const hit = this.instruments.get(symbol)
    if (hit) return hit
    const r = await this.rest.getInstrumentsInfo({ category: CATEGORY, symbol })
    const i = r.result.list[0] as { lotSizeFilter: { qtyStep: string; minOrderQty: string }; priceFilter: { tickSize: string } } | undefined
    if (r.retCode !== 0 || !i) throw new Error(`Unknown symbol ${symbol}`)
    const inst = { symbol, qtyStep: Number(i.lotSizeFilter.qtyStep), minQty: Number(i.lotSizeFilter.minOrderQty), tickSize: Number(i.priceFilter.tickSize) }
    this.instruments.set(symbol, inst)
    return inst
  }

  async placeLimit(o: LimitOrder): Promise<PlaceResult> {
    try {
      const tick = (await this.instrument(o.symbol)).tickSize
      const decimals = Math.max(0, Math.round(-Math.log10(tick)))
      const r = await this.rest.submitOrder({
        category: CATEGORY,
        symbol: o.symbol,
        side: o.side,
        orderType: 'Limit',
        qty: String(o.qty),
        price: (Math.round(o.price / tick) * tick).toFixed(decimals),
        timeInForce: 'GTC',
        positionIdx: 0,
        reduceOnly: o.reduceOnly,
      })
      return r.retCode === 0 ? { ok: true, orderId: r.result.orderId, error: null } : { ok: false, orderId: null, error: r.retMsg }
    } catch (e) {
      return { ok: false, orderId: null, error: (e as Error).message ?? 'Bybit request failed' }
    }
  }

  async placeMarket(o: MarketOrder): Promise<PlaceResult> {
    try {
      const r = await this.rest.submitOrder({
        category: CATEGORY,
        symbol: o.symbol,
        side: o.side,
        orderType: 'Market',
        qty: String(o.qty),
        timeInForce: 'IOC',
        positionIdx: 0,
        reduceOnly: o.reduceOnly,
      })
      return r.retCode === 0 ? { ok: true, orderId: r.result.orderId, error: null } : { ok: false, orderId: null, error: r.retMsg }
    } catch (e) {
      return { ok: false, orderId: null, error: (e as Error).message ?? 'Bybit request failed' }
    }
  }

  async openOrders(): Promise<OpenOrder[]> {
    const r = await this.rest.getActiveOrders({ category: CATEGORY, settleCoin: 'USDT' })
    if (r.retCode !== 0) throw new Error(r.retMsg)
    return (r.result.list as { orderId: string; symbol: string; side: 'Buy' | 'Sell'; orderType: string; price: string; qty: string; cumExecQty: string; createdTime: string }[])
      .map(o => ({ id: o.orderId, symbol: o.symbol, side: o.side, type: o.orderType, price: Number(o.price), qty: Number(o.qty), filled: Number(o.cumExecQty), createdAt: Number(o.createdTime) }))
      .sort((a, b) => b.createdAt - a.createdAt)
  }

  async cancelOrder(symbol: string, id: string): Promise<PlaceResult> {
    try {
      const r = await this.rest.cancelOrder({ category: CATEGORY, symbol, orderId: id })
      return r.retCode === 0 ? { ok: true, orderId: id, error: null } : { ok: false, orderId: id, error: r.retMsg }
    } catch (e) {
      return { ok: false, orderId: id, error: (e as Error).message ?? 'Bybit request failed' }
    }
  }

  async cancelAll(): Promise<void> {
    await this.rest.cancelAllOrders({ category: CATEGORY, settleCoin: 'USDT' })
  }

  async setStop(symbol: string, price: number): Promise<PlaceResult> {
    const r = await this.rest.setTradingStop({ category: CATEGORY, symbol, stopLoss: String(price), tpslMode: 'Full', positionIdx: 0 })
    return r.retCode === 0 ? { ok: true, orderId: null, error: null } : { ok: false, orderId: null, error: r.retMsg }
  }

  async positionMode(): Promise<'one-way' | 'hedge'> {
    const list = await this.raw()
    if (list.length === 0) return 'hedge' // unknown; switching is idempotent
    return list.every(p => Number(p.positionIdx) === 0) ? 'one-way' : 'hedge'
  }

  async switchToOneWay(): Promise<void> {
    const r = await this.rest.switchPositionMode({ category: CATEGORY, coin: 'USDT', mode: 0 })
    // 110025 = "Position mode is not modified" (already one-way)
    if (r.retCode !== 0 && r.retCode !== 110025) throw new Error(`Could not switch to one-way mode: ${r.retMsg}`)
  }

  async transferFundToUnified(usd: number): Promise<PlaceResult> {
    const r = await this.rest.createInternalTransfer(randomUUID(), 'USDT', String(usd), 'FUND', 'UNIFIED')
    return r.retCode === 0 ? { ok: true, orderId: r.result.transferId, error: null } : { ok: false, orderId: null, error: r.retMsg }
  }

  subscribeTickers(symbols: string[], onPrice: (s: string, last: number, mark: number) => void): () => void {
    const ws = new WebsocketClient({ testnet: true })
    this.ws = ws
    const latest = new Map<string, { last: number; mark: number }>()
    ws.on('update', (msg: { topic?: string; data?: { symbol?: string; lastPrice?: string; markPrice?: string } }) => {
      if (!msg.topic?.startsWith('tickers.') || !msg.data?.symbol) return
      const prev = latest.get(msg.data.symbol) ?? { last: 0, mark: 0 }
      const next = { last: num(msg.data.lastPrice) ?? prev.last, mark: num(msg.data.markPrice) ?? prev.mark }
      latest.set(msg.data.symbol, next)
      if (next.last > 0) onPrice(msg.data.symbol, next.last, next.mark || next.last)
    })
    ws.subscribeV5(symbols.map(s => `tickers.${s}`), CATEGORY)
    return () => {
      ws.closeAll(true)
      if (this.ws === ws) this.ws = null
    }
  }
}
