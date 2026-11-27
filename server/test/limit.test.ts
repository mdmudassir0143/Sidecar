import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Position } from '@sidecar/shared'
import { normalize } from '../src/voice/normalize'
import { matchGrammar } from '../src/voice/grammar'
import { parse } from '../src/voice/parse'
import { Orders } from '../src/orders'
import { FakeGateway } from '../src/bybit/fake'
import { PriceBook } from '../src/market'
import { Store } from '../src/store'
import { loadConfig } from '../src/config'
import { BinanceSpot } from '../src/binance/spot'

const cfg = { ollamaUrl: 'http://ollama.test', ollamaModel: 'llama3.2' }
const g = (s: string) => matchGrammar(normalize(s))

describe('limit orders in the grammar', () => {
  const table: [string, unknown][] = [
    ['sell 1 sol at 70', { kind: 'limit', symbol: 'SOLUSDT', side: 'Sell', qty: 1, price: 70 }],
    ['sell 1 sol if it goes 70', { kind: 'limit', symbol: 'SOLUSDT', side: 'Sell', qty: 1, price: 70 }],
    ['sell one sol if goes to 70', { kind: 'limit', symbol: 'SOLUSDT', side: 'Sell', qty: 1, price: 70 }],
    ['sell 1 sol when it hits 70', { kind: 'limit', symbol: 'SOLUSDT', side: 'Sell', qty: 1, price: 70 }],
    ['buy 0.1 eth at 3,000', { kind: 'limit', symbol: 'ETHUSDT', side: 'Buy', qty: 0.1, price: 3000 }],
    ['buy 0.1 eth if it drops to 1,650', { kind: 'limit', symbol: 'ETHUSDT', side: 'Buy', qty: 0.1, price: 1650 }],
    ['limit buy $200 of btc at 60,000', { kind: 'limit', symbol: 'BTCUSDT', side: 'Buy', usd: 200, price: 60000 }],
    ['place a limit sell 0.5 eth at 1800', { kind: 'limit', symbol: 'ETHUSDT', side: 'Sell', qty: 0.5, price: 1800 }],
  ]
  for (const [said, want] of table) it(`"${said}"`, () => expect(g(said)).toEqual(want))

  it('still reads a plain market order without a price', () => {
    expect(g('sell 1 sol')).toEqual({ kind: 'open', symbol: 'SOLUSDT', side: 'Sell', qty: 1 })
  })
})

describe('limit drafts from the LLM', () => {
  it('maps a limit draft and keeps the said price', async () => {
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ message: { content: JSON.stringify({ kind: 'limit', symbol: 'SOL', side: 'Sell', qty: 1, price: 70 }) } }))) as unknown as typeof fetch
    const r = await parse('could you sell a single solana around seventy', cfg, fetchFn)
    expect(r.intent).toBeNull() // "1" was never said, so the qty is not grounded
    const r2 = await parse('please sell 1 solana around seventy please', cfg, fetchFn)
    expect(r2).toMatchObject({ source: 'llm', intent: { kind: 'limit', symbol: 'SOLUSDT', side: 'Sell', qty: 1, price: 70 } })
  })
  it('tells the model that a number after "goes to" is a price', async () => {
    let body = ''
    const fetchFn = vi.fn(async (_u: string, init?: RequestInit) => { body = String(init?.body); return new Response(JSON.stringify({ message: { content: '{"kind":"unknown"}' } })) }) as unknown as typeof fetch
    await parse('could you maybe sell solana when it rises a bit', cfg, fetchFn)
    expect(body).toContain('limit')
    expect(body).toMatch(/price, never usd/i)
  })
})

const solLong = (size: number): Position => ({ symbol: 'SOLUSDT', side: 'Buy', size, avgPrice: 73, markPrice: 73, unrealisedPnl: 0, stopLoss: null, liqPrice: null })

function setup(locked = false) {
  const gw = new FakeGateway()
  const book = new PriceBook()
  const store = new Store(':memory:')
  const orders = new Orders({ gw, book, store, clock: () => Date.now(), config: loadConfig({ BINANCE_KEY: 'k', BINANCE_SECRET: 's' }), isLocked: () => locked })
  book.update('SOLUSDT', 73.19, 73.19, Date.now())
  book.update('ETHUSDT', 1744, 1744, Date.now())
  return { gw, orders, store }
}

describe('Orders: limit', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(1_000_000) })
  afterEach(() => vi.useRealTimers())

  it('prepares a limit sell of coins you hold as reducing risk, labelled with its price', async () => {
    const { orders } = setup()
    const r = await orders.prepare({ kind: 'limit', symbol: 'SOLUSDT', side: 'Sell', qty: 1, price: 70 }, 'voice', [solLong(3)])
    expect(r).toMatchObject({ order: { action: 'limit', side: 'Sell', qty: 1, price: 70, reduceOnly: true, notionalUsd: 70, label: 'SELL 1 SOL AT 70.00' } })
  })
  it('sizes a dollar limit at the limit price', async () => {
    const { orders } = setup()
    const r = await orders.prepare({ kind: 'limit', symbol: 'ETHUSDT', side: 'Buy', usd: 500, price: 1600 }, 'voice', [])
    expect(r).toMatchObject({ order: { qty: 0.31, price: 1600, reduceOnly: false } })
  })
  it('caps a new limit order like any new order, and refuses it during a tilt lock', async () => {
    expect(await setup().orders.prepare({ kind: 'limit', symbol: 'ETHUSDT', side: 'Buy', qty: 10, price: 1700 }, 'voice', [])).toEqual({ error: 'Over the $5,000 per-order limit' })
    expect(await setup(true).orders.prepare({ kind: 'limit', symbol: 'ETHUSDT', side: 'Buy', qty: 0.1, price: 1700 }, 'voice', [])).toEqual({ error: 'Tilt lock: only reducing risk is allowed' })
    expect('order' in (await setup(true).orders.prepare({ kind: 'limit', symbol: 'SOLUSDT', side: 'Sell', qty: 1, price: 70 }, 'voice', [solLong(3)]))).toBe(true)
  })
  it('refuses a price far from the market, which is almost always a misheard number', async () => {
    expect(await setup().orders.prepare({ kind: 'limit', symbol: 'SOLUSDT', side: 'Sell', qty: 1, price: 700 }, 'voice', [solLong(3)])).toEqual({ error: 'Limit 700.00 is far from SOL at 73.19. Say it again?' })
  })
  it('sends a limit order to the exchange at its price', async () => {
    const { orders, gw } = setup()
    gw.positionsList = [solLong(3)]
    const p = await orders.prepare({ kind: 'limit', symbol: 'SOLUSDT', side: 'Sell', qty: 1, price: 70 }, 'voice', [solLong(3)])
    if (!('order' in p)) throw new Error(p.error)
    const r = await orders.send(p.order)
    expect(r.ok).toBe(true)
    expect(gw.limits).toEqual([{ symbol: 'SOLUSDT', side: 'Sell', qty: 1, price: 70, reduceOnly: true }])
    expect(gw.placed).toHaveLength(0)
  })
})

describe('BinanceSpot limit', () => {
  it('places a LIMIT GTC order with stepped quantity and tick-rounded price', async () => {
    const calls: string[] = []
    const fetchFn = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method} ${url}`)
      if (url.includes('exchangeInfo')) return new Response(JSON.stringify({ symbols: [{ symbol: 'SOLUSDT', filters: [{ filterType: 'PRICE_FILTER', tickSize: '0.01' }, { filterType: 'LOT_SIZE', minQty: '0.001', stepSize: '0.001' }] }] }))
      return new Response(JSON.stringify({ orderId: 77, status: 'NEW' }))
    }) as unknown as typeof fetch
    const gw = new BinanceSpot({ key: 'k', secret: 's', symbols: ['SOLUSDT'], fetch: fetchFn, now: () => 1 })
    await gw.instrument('SOLUSDT')
    expect(await gw.placeLimit({ symbol: 'SOLUSDT', side: 'Sell', qty: 1, price: 70.004, reduceOnly: true })).toEqual({ ok: true, orderId: '77', error: null })
    expect(calls.find(c => c.startsWith('POST'))).toContain('symbol=SOLUSDT&side=SELL&type=LIMIT&timeInForce=GTC&quantity=1&price=70')
  })
})

describe('limit through the voice route', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(1_000_000) })
  afterEach(() => vi.useRealTimers())

  it('shows a limit card, then "Placed" once it is on the book', async () => {
    const { routeParse } = await import('../src/voice/route')
    const { rig } = await import('./helpers')
    const r = rig()
    r.gw.positionsList = [solLong(3)]
    r.book.update('SOLUSDT', 73.19, 73.19, Date.now())
    await r.session.refreshPositions()
    await routeParse(r.session, { text: 'sell 1 sol at 70', intent: { kind: 'limit', symbol: 'SOLUSDT', side: 'Sell', qty: 1, price: 70 }, source: 'grammar' })
    expect(r.session.view.v === 'confirm' && r.session.view.order.action).toBe('limit')
    if (r.session.view.v !== 'confirm') return
    const order = r.session.view.order
    r.session.afterSend({ ok: true, orderId: 'abc12345', error: null, label: order.label, order })
    expect(r.session.view).toMatchObject({ v: 'result', ok: true, title: 'Placed' })
  })
})

describe('limit and the Tilt Breaker', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(1_000_000) })
  afterEach(() => vi.useRealTimers())

  it('counts a new limit order as an opening order', async () => {
    const { rig } = await import('./helpers')
    const { Tilt, wireTilt } = await import('../src/tilt')
    const r = rig()
    const tilt = new Tilt({ clock: r.clock, store: r.store })
    const seen = vi.spyOn(tilt, 'onOrder')
    wireTilt(r.session, tilt, r.orders)
    const order = { id: 'x', action: 'limit' as const, symbol: 'ETHUSDT', side: 'Buy' as const, qty: 0.5, price: 1600, reduceOnly: false, notionalUsd: 800, label: 'BUY 0.5 ETH AT 1,600.00', origin: 'voice' as const, draft: false }
    r.orders.onSent?.({ ok: true, orderId: '1', error: null, label: order.label, order })
    expect(seen).toHaveBeenCalledWith({ opening: true, notionalUsd: 800 })
  })
})
