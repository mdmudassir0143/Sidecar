import type { OpenOrder, Position, Side } from '@sidecar/shared'

export interface Instrument { symbol: string; qtyStep: number; minQty: number; tickSize: number }
export interface PlaceResult { ok: boolean; orderId: string | null; error: string | null }
export interface MarketOrder { symbol: string; side: Side; qty: number; reduceOnly: boolean }
export interface LimitOrder extends MarketOrder { price: number }

export interface BybitGateway {
  positions(): Promise<Position[]>
  instrument(symbol: string): Promise<Instrument>
  placeMarket(o: MarketOrder): Promise<PlaceResult>
  /** Good till cancelled. Price is rounded to the tick by the gateway. */
  placeLimit(o: LimitOrder): Promise<PlaceResult>
  cancelAll(): Promise<void>
  /** Resting orders on the watched markets, newest first. */
  openOrders(): Promise<OpenOrder[]>
  cancelOrder(symbol: string, id: string): Promise<PlaceResult>
  setStop(symbol: string, price: number): Promise<PlaceResult>
  /** 'hedge' is also returned when the mode can't be read (no positions): switching is idempotent. */
  positionMode(): Promise<'one-way' | 'hedge'>
  switchToOneWay(): Promise<void>
  transferFundToUnified(usd: number): Promise<PlaceResult>
  subscribeTickers(symbols: string[], onPrice: (symbol: string, last: number, mark: number) => void): () => void
}

export async function ensureOneWay(g: BybitGateway): Promise<void> {
  if ((await g.positionMode()) === 'one-way') return
  if ((await g.positions()).length > 0) {
    throw new Error('Hedge mode with open positions: close them or switch to one-way on testnet.bybit.com')
  }
  await g.switchToOneWay()
}
