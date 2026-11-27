import { describe, expect, it, vi } from 'vitest'
import { BinanceSpot } from '../src/binance/spot'
import { rig } from './helpers'

function binance(routes: Record<string, unknown>) {
  const calls: string[] = []
  const fetchFn = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? 'GET'} ${url}`)
    const body = routes[`${init?.method ?? 'GET'} ${new URL(url).pathname}`]
    return new Response(JSON.stringify(body ?? { code: -1, msg: 'no route' }), { status: body === undefined ? 404 : 200 })
  }) as unknown as typeof fetch
  return { gw: new BinanceSpot({ key: 'k', secret: 's', symbols: ['SOLUSDT', 'ETHUSDT'], fetch: fetchFn, now: () => 1 }), calls }
}

describe('BinanceSpot open orders', () => {
  it('lists open orders on the watched pairs, newest first', async () => {
    const { gw } = binance({
      'GET /api/v3/openOrders': [
        { symbol: 'SOLUSDT', orderId: 11, price: '70.00000000', origQty: '1.00000000', executedQty: '0.25000000', type: 'LIMIT', side: 'SELL', time: 1000 },
        { symbol: 'ETHUSDT', orderId: 12, price: '1600.00', origQty: '0.1', executedQty: '0', type: 'LIMIT', side: 'BUY', time: 2000 },
        { symbol: 'DOGEUSDT', orderId: 13, price: '0.1', origQty: '10', executedQty: '0', type: 'LIMIT', side: 'BUY', time: 3000 },
      ],
    })
    expect(await gw.openOrders()).toEqual([
      { id: '12', symbol: 'ETHUSDT', side: 'Buy', type: 'Limit', price: 1600, qty: 0.1, filled: 0, createdAt: 2000 },
      { id: '11', symbol: 'SOLUSDT', side: 'Sell', type: 'Limit', price: 70, qty: 1, filled: 0.25, createdAt: 1000 },
    ])
  })
  it('cancels one order by id', async () => {
    const { gw, calls } = binance({ 'DELETE /api/v3/order': { orderId: 11, status: 'CANCELED' } })
    expect(await gw.cancelOrder('SOLUSDT', '11')).toEqual({ ok: true, orderId: '11', error: null })
    expect(calls.find(c => c.startsWith('DELETE'))).toContain('symbol=SOLUSDT&orderId=11')
  })
  it('reports when the account says which coins are held in orders', async () => {
    const { gw } = binance({
      'GET /api/v3/account': { balances: [{ asset: 'SOL', free: '2', locked: '1' }] },
      'GET /api/v3/ticker/price': [{ symbol: 'SOLUSDT', price: '73.19' }],
    })
    expect((await gw.positions())[0]).toMatchObject({ symbol: 'SOLUSDT', size: 2, locked: 1 })
  })
})

describe('open orders on the desk', () => {
  it('are sent to the phone with the holdings, and a failed fetch keeps the last list', async () => {
    const { gw, session } = rig()
    gw.openList = [{ id: '7', symbol: 'SOLUSDT', side: 'Sell', type: 'Limit', price: 70, qty: 1, filled: 0, createdAt: 5 }]
    await session.refreshPositions()
    expect(session.mirror().openOrders).toEqual(gw.openList)
    gw.openFails = true
    await session.refreshPositions()
    expect(session.mirror().openOrders).toHaveLength(1)
  })
  it('cancelling an order logs it and refreshes the list', async () => {
    const { gw, session, store } = rig()
    gw.openList = [{ id: '7', symbol: 'SOLUSDT', side: 'Sell', type: 'Limit', price: 70, qty: 1, filled: 0, createdAt: 5 }]
    await session.refreshPositions()
    expect(await session.cancelOrder('SOLUSDT', '7')).toEqual({ ok: true, error: null })
    expect(gw.openList).toEqual([])
    expect(session.mirror().openOrders).toEqual([])
    expect(store.recentLog(1)[0]).toMatchObject({ text: 'CANCEL SOL order 7', orderId: '7', ok: true })
  })
})

describe('POST /orders/cancel', () => {
  it('cancels the named order and refuses a bad body', async () => {
    const { buildHttp } = await import('../src/http')
    const { loadConfig } = await import('../src/config')
    const { orderRoutes } = await import('../src/session')
    const { gw, session } = rig()
    gw.openList = [{ id: '7', symbol: 'SOLUSDT', side: 'Sell', type: 'Limit', price: 70, qty: 1, filled: 0, createdAt: 5 }]
    const app = await buildHttp({ config: loadConfig({ BYBIT_MODE: 'paper' }), onClient: () => {}, routes: a => orderRoutes(a, session) })
    expect((await app.inject({ method: 'POST', url: '/orders/cancel', payload: { symbol: 'SOLUSDT' } })).statusCode).toBe(400)
    const ok = await app.inject({ method: 'POST', url: '/orders/cancel', payload: { symbol: 'SOLUSDT', id: '7' } })
    expect(ok.json()).toEqual({ ok: true, error: null })
    expect(gw.openList).toEqual([])
    await app.close()
  })
})
