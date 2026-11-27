import { describe, expect, it, vi } from 'vitest'
import { sign, qtyString, parseFilters, BinanceSpot } from '../src/binance/spot'

describe('Binance signing', () => {
  it('matches the HMAC example from the Binance API docs', () => {
    const secret = 'NhqPtmdSJYdKjVHjA7PZj4Mge3R5YNiP1e3UZjInClVN65XAbvqqM6A7H5fATj0j'
    const q = 'symbol=LTCBTC&side=BUY&type=LIMIT&timeInForce=GTC&quantity=1&price=0.1&recvWindow=5000&timestamp=1499827319559'
    expect(sign(q, secret)).toBe('c8db56825ae71d6d79447849e617115f4a920fa2acdcab2b053c4b2838bd6b71')
  })
})

describe('Binance quantities', () => {
  it('formats a quantity to the step size without float noise', () => {
    expect(qtyString(0.15000000000000002, 0.0001)).toBe('0.15')
    expect(qtyString(2, 0.001)).toBe('2')
    expect(qtyString(0.12345, 0.001)).toBe('0.123')
  })
  it('reads lot and price filters from exchangeInfo', () => {
    const info = { symbols: [{ symbol: 'ETHUSDT', filters: [
      { filterType: 'PRICE_FILTER', tickSize: '0.01000000' },
      { filterType: 'LOT_SIZE', minQty: '0.00010000', stepSize: '0.00010000' },
    ] }] }
    expect(parseFilters(info, 'ETHUSDT')).toEqual({ symbol: 'ETHUSDT', qtyStep: 0.0001, minQty: 0.0001, tickSize: 0.01 })
  })
})

function fakeFetch(routes: Record<string, unknown>) {
  const calls: { url: string; init?: RequestInit }[] = []
  const fn = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init })
    const path = new URL(url).pathname
    const body = routes[`${init?.method ?? 'GET'} ${path}`]
    if (body === undefined) return new Response(JSON.stringify({ code: -1, msg: `no route ${path}` }), { status: 404 })
    if (body instanceof Response) return body
    return new Response(JSON.stringify(body), { status: 200 })
  })
  return { fn: fn as unknown as typeof fetch, calls }
}

describe('BinanceSpot gateway', () => {
  const symbols = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT']

  it('turns watched coin balances into long positions with live prices', async () => {
    const { fn } = fakeFetch({
      'GET /api/v3/account': { balances: [{ asset: 'ETH', free: '0.5', locked: '0' }, { asset: 'USDT', free: '10000', locked: '0' }, { asset: 'BTC', free: '0', locked: '0' }, { asset: 'DOGE', free: '50', locked: '0' }] },
      'GET /api/v3/ticker/price': [{ symbol: 'ETHUSDT', price: '3200.5' }],
    })
    const g = new BinanceSpot({ key: 'k', secret: 's', symbols, fetch: fn, now: () => 1 })
    expect(await g.positions()).toEqual([{ symbol: 'ETHUSDT', side: 'Buy', size: 0.5, avgPrice: 3200.5, markPrice: 3200.5, unrealisedPnl: 0, stopLoss: null, liqPrice: null, locked: 0 }])
  })

  it('signs private requests and sends the key header', async () => {
    const { fn, calls } = fakeFetch({ 'GET /api/v3/account': { balances: [] }, 'GET /api/v3/ticker/price': [] })
    await new BinanceSpot({ key: 'KEY', secret: 's', symbols, fetch: fn, now: () => 1700000000000 }).positions()
    const acct = calls.find(c => c.url.includes('/api/v3/account'))!
    expect(acct.url).toMatch(/^https:\/\/testnet\.binance\.vision\/api\/v3\/account\?/)
    expect(acct.url).toContain('timestamp=1700000000000')
    expect(acct.url).toMatch(/signature=[0-9a-f]{64}$/)
    expect((acct.init?.headers as Record<string, string>)['X-MBX-APIKEY']).toBe('KEY')
  })

  it('places a market order with the stepped quantity and returns its id', async () => {
    const { fn, calls } = fakeFetch({
      'GET /api/v3/exchangeInfo': { symbols: [{ symbol: 'ETHUSDT', filters: [{ filterType: 'PRICE_FILTER', tickSize: '0.01' }, { filterType: 'LOT_SIZE', minQty: '0.0001', stepSize: '0.0001' }] }] },
      'POST /api/v3/order': { orderId: 4242, status: 'FILLED' },
    })
    const g = new BinanceSpot({ key: 'k', secret: 's', symbols, fetch: fn, now: () => 1 })
    await g.instrument('ETHUSDT')
    const r = await g.placeMarket({ symbol: 'ETHUSDT', side: 'Sell', qty: 0.25000000000000006, reduceOnly: true })
    expect(r).toEqual({ ok: true, orderId: '4242', error: null })
    const order = calls.find(c => c.init?.method === 'POST')!
    expect(order.url).toContain('symbol=ETHUSDT&side=SELL&type=MARKET&quantity=0.25')
  })

  it('reports Binance errors in their own words', async () => {
    const { fn } = fakeFetch({ 'POST /api/v3/order': new Response(JSON.stringify({ code: -2010, msg: 'Account has insufficient balance for requested action.' }), { status: 400 }) })
    const g = new BinanceSpot({ key: 'k', secret: 's', symbols, fetch: fn, now: () => 1 })
    expect(await g.placeMarket({ symbol: 'ETHUSDT', side: 'Buy', qty: 1, reduceOnly: false })).toEqual({ ok: false, orderId: null, error: 'Account has insufficient balance for requested action.' })
  })

  it('says plainly what spot cannot do', async () => {
    const g = new BinanceSpot({ key: 'k', secret: 's', symbols, fetch: fakeFetch({}).fn, now: () => 1 })
    expect(await g.setStop('ETHUSDT', 3000)).toEqual({ ok: false, orderId: null, error: 'Stop-loss orders need futures; Binance spot testnet has none' })
    expect(await g.positionMode()).toBe('one-way')
  })

  it('cancels open orders on every watched symbol and ignores symbols with none', async () => {
    const { fn, calls } = fakeFetch({ 'DELETE /api/v3/openOrders': new Response(JSON.stringify({ code: -2011, msg: 'Unknown order sent.' }), { status: 400 }) })
    await new BinanceSpot({ key: 'k', secret: 's', symbols, fetch: fn, now: () => 1 }).cancelAll()
    expect(calls.filter(c => c.init?.method === 'DELETE')).toHaveLength(3)
  })
})

describe('BinanceSpot price polling', () => {
  it('reads current prices for the watched symbols, so a quiet testnet market still counts as live', async () => {
    const { fn, calls } = fakeFetch({ 'GET /api/v3/ticker/price': [{ symbol: 'ETHUSDT', price: '1740.12' }, { symbol: 'SOLUSDT', price: '0' }] })
    const g = new BinanceSpot({ key: 'k', secret: 's', symbols: ['ETHUSDT', 'SOLUSDT'], fetch: fn, now: () => 1 })
    expect(await g.pollPrices(['ETHUSDT', 'SOLUSDT'])).toEqual([['ETHUSDT', 1740.12]])
    expect(decodeURIComponent(calls[0].url)).toContain('symbols=["ETHUSDT","SOLUSDT"]')
  })
  it('returns nothing (no throw) when the request fails', async () => {
    const g = new BinanceSpot({ key: 'k', secret: 's', symbols: ['ETHUSDT'], fetch: fakeFetch({}).fn, now: () => 1 })
    expect(await g.pollPrices(['ETHUSDT'])).toEqual([])
  })
})
