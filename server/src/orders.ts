import { randomUUID } from 'node:crypto'
import { coin, fmtPrice, fmtQty, type Intent, type OrderOrigin, type PendingOrder, type Position } from '@sidecar/shared'
import type { BybitGateway, PlaceResult } from './bybit/gateway'
import type { PriceBook } from './market'
import type { Store } from './store'
import type { Config } from './config'

export const GRACE_MS = 3000

export type SendResult = PlaceResult & { label: string; order: PendingOrder; realised?: number }
export type Prepared = { order: PendingOrder } | { error: string }

export interface OrdersDeps {
  gw: BybitGateway
  book: PriceBook
  store: Store
  clock: () => number
  config: Pick<Config, 'maxNotionalUsd' | 'maxOpensPerMin'>
  isLocked: () => boolean
}

/** Floor `qty` to a multiple of `step`, tolerant of float noise. */
function floorToStep(qty: number, step: number): number {
  const decimals = Math.max(0, -Math.floor(Math.log10(step) + 1e-9))
  const n = Math.floor(qty / step + 1e-9)
  return Number((n * step).toFixed(decimals))
}

export class Orders {
  private opens: number[] = []
  onSent?: (r: SendResult) => void

  constructor(private d: OrdersDeps) {}

  async prepare(intent: Intent, origin: OrderOrigin, positions: Position[]): Promise<Prepared> {
    const { gw, book, clock, config } = this.d
    const now = clock()
    const base = { id: randomUUID(), origin, draft: false, price: null as number | null }

    if (intent.kind === 'transfer') {
      return { order: { ...base, action: 'transfer', symbol: 'USDT', side: 'Buy', qty: intent.usd, reduceOnly: false, notionalUsd: intent.usd, label: `MOVE $${intent.usd} TO TRADING` } }
    }
    if (intent.kind !== 'open' && intent.kind !== 'reduce' && intent.kind !== 'set_stop') {
      return { error: 'Not an order' }
    }

    const c = coin(intent.symbol)
    let inst
    try {
      inst = await gw.instrument(intent.symbol)
    } catch {
      return { error: `Unknown market ${c}` }
    }
    const pos = positions.find(p => p.symbol === intent.symbol)

    if (intent.kind === 'set_stop') {
      if (!pos) return { error: `No open ${c} position` }
      const price = intent.price === 'breakeven' ? pos.avgPrice : intent.price
      return { order: { ...base, action: 'stop', symbol: intent.symbol, side: pos.side, qty: pos.size, price, reduceOnly: false, notionalUsd: 0, label: `STOP ${c} ${fmtPrice(price)}` } }
    }

    if (intent.kind === 'reduce') {
      if (!pos) return { error: `No open ${c} position` }
      const qty = floorToStep(pos.size * intent.fraction, inst.qtyStep)
      if (qty < inst.minQty) return { error: `Below Bybit minimum ${fmtQty(inst.minQty)} ${c}` }
      const price = book.last(intent.symbol, now) ?? pos.markPrice
      const side = pos.side === 'Buy' ? 'Sell' : 'Buy'
      return { order: { ...base, action: 'market', symbol: intent.symbol, side, qty, reduceOnly: true, notionalUsd: qty * price, label: `${side.toUpperCase()} ${fmtQty(qty)} ${c}` } }
    }

    // open
    if (this.d.isLocked()) return { error: 'Tilt lock: only reducing risk is allowed' }
    const price = book.last(intent.symbol, now)
    if (price === null) return { error: `No live price for ${c} yet` }
    const rawQty = intent.qty ?? (intent.usd ?? 0) / price
    const qty = floorToStep(rawQty, inst.qtyStep)
    if (qty < inst.minQty) return { error: `Below Bybit minimum ${fmtQty(inst.minQty)} ${c}` }
    const notionalUsd = qty * price
    if (notionalUsd > config.maxNotionalUsd) return { error: `Over the $${config.maxNotionalUsd.toLocaleString('en-US')} per-order limit` }
    this.opens = this.opens.filter(t => now - t < 60_000)
    if (this.opens.length >= config.maxOpensPerMin) return { error: `${config.maxOpensPerMin} new orders in the last minute. Wait a moment.` }
    return { order: { ...base, action: 'market', symbol: intent.symbol, side: intent.side, qty, reduceOnly: false, notionalUsd, label: `${intent.side.toUpperCase()} ${fmtQty(qty)} ${c}` } }
  }

  /** Sends now. Reduce-only orders are re-checked against the live position first. */
  /** Sends now. Reduce-only orders are re-checked against the live position first. Never throws. */
  async send(order: PendingOrder): Promise<SendResult> {
    try {
      return await this.sendUnsafe(order)
    } catch (e) {
      return this.finish(order, { ok: false, orderId: null, error: (e as Error).message || 'Exchange request failed' })
    }
  }

  private async sendUnsafe(order: PendingOrder): Promise<SendResult> {
    const { gw, clock } = this.d
    let o = order
    let r: PlaceResult
    let realised: number | undefined
    if (o.action === 'transfer') {
      r = await gw.transferFundToUnified(o.qty)
    } else if (o.action === 'stop') {
      r = await gw.setStop(o.symbol, o.price ?? 0)
    } else {
      if (o.reduceOnly) {
        const pos = (await gw.positions()).find(p => p.symbol === o.symbol)
        if (!pos) return this.finish(o, { ok: false, orderId: null, error: `${coin(o.symbol)} position already closed` })
        // A reduce-only order must be on the opposite side of the position it was made for.
        if (pos.side === o.side) return this.finish(o, { ok: false, orderId: null, error: `${coin(o.symbol)} position changed side since the card. Nothing was sent.` })
        if (pos.size < o.qty) o = { ...o, qty: pos.size, label: `${o.side.toUpperCase()} ${fmtQty(pos.size)} ${coin(o.symbol)}` }
        realised = pos.size > 0 ? pos.unrealisedPnl * (o.qty / pos.size) : undefined
      } else {
        this.opens.push(clock())
      }
      r = await gw.placeMarket({ symbol: o.symbol, side: o.side, qty: o.qty, reduceOnly: o.reduceOnly })
    }
    return this.finish(o, r, r.ok ? realised : undefined)
  }

  private finish(o: PendingOrder, r: PlaceResult, realised?: number): SendResult {
    this.d.store.log({ at: this.d.clock(), origin: o.origin, text: r.ok ? o.label : `${o.label} failed: ${r.error}`, orderId: r.orderId, ok: r.ok })
    const res: SendResult = { ...r, label: o.label, order: o, realised }
    this.onSent?.(res)
    return res
  }

  /** Runs `fn` after the grace window unless cancelled first. */
  grace(fn: () => void | Promise<void>, ms = GRACE_MS): { cancel(): boolean; endsAt: number } {
    let live = true
    const timer = setTimeout(() => {
      if (!live) return
      live = false
      Promise.resolve()
        .then(fn)
        .catch(e => console.error('[grace]', (e as Error).message))
    }, ms)
    return {
      endsAt: this.d.clock() + ms,
      cancel: () => {
        if (!live) return false
        live = false
        clearTimeout(timer)
        return true
      },
    }
  }

  startGrace(order: PendingOrder, onDone: (r: SendResult) => void): { cancel(): boolean; endsAt: number } {
    return this.grace(async () => onDone(await this.send(order)))
  }
}
