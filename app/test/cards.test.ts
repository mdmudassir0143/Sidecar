import { describe, expect, it } from 'vitest'
import { renderScreen, type PendingOrder, type Position, type RenderCtx } from '@sidecar/shared'
import { eventCard, marketCard, PriceTrail } from '../src/pov/cards'

const NOW = 1_000_000
const ctx = (over: Partial<RenderCtx> = {}): RenderCtx => ({ now: NOW, positions: [], prices: {}, away: null, testnet: true, spot: true, ...over })
const btc: Position = { symbol: 'BTCUSDT', side: 'Buy', size: 0.5, avgPrice: 0, markPrice: 59828, unrealisedPnl: 0, stopLoss: null, liqPrice: null }
const order = (o: Partial<PendingOrder> = {}): PendingOrder => ({
  id: 'o1', action: 'market', symbol: 'ETHUSDT', side: 'Sell', qty: 0.5, price: null, reduceOnly: true, notionalUsd: 1549, label: 'SELL 0.5 ETH', origin: 'voice', draft: false, ...o,
})

describe('eventCard: each lens screen as a card', () => {
  it('desk (spot): the coin, what you hold, worth and price; the position count goes in the header', () => {
    const c = eventCard(renderScreen({ v: 'desk', index: 0 }, ctx({ positions: [btc, btc, btc], prices: { BTCUSDT: 59828 } })))
    expect(c).toMatchObject({ title: 'BTC', right: '1/3', lg: '0.5 held', coin: 'BTC' })
    expect(c.rows).toEqual([['worth', '$29,914'], ['price', '59,828 USDT'], ['status', 'At desk']])
    expect(c.acts).toEqual([['tap', 'sell'], ['hold', 'speak']])
  })
  it('desk while away: the status reads as words', () => {
    const c = eventCard(renderScreen({ v: 'desk', index: 0 }, ctx({ positions: [btc], prices: { BTCUSDT: 59828 }, away: { until: NOW + 47 * 60_000, armed: 2 } })))
    expect(c.rows.at(-1)).toEqual(['status', 'Away 47m · 2 rules armed'])
  })
  it('confirm a limit: the order is the headline, its kind and size beneath', () => {
    const c = eventCard(renderScreen({ v: 'confirm', order: order({ action: 'limit', price: 70, symbol: 'SOLUSDT', qty: 1, notionalUsd: 70, label: 'SELL 1 SOL AT 70.00' }) }, ctx()))
    expect(c).toMatchObject({ title: 'Confirm', right: 'testnet', lg: 'SELL 1 SOL AT 70.00', coin: 'SOL' })
    expect(c.rows).toEqual([['type', 'limit, waits for 70.00'], ['about', '$70.00']])
    expect(c.acts).toEqual([['tap', 'send'], ['swipe', 'cancel']])
  })
  it('a voice draft says so above the order', () => {
    const c = eventCard(renderScreen({ v: 'confirm', order: order({ draft: true }) }, ctx()))
    expect(c.kick).toBe('draft, check it')
  })
  it('a rule decision: why, the order, and a countdown bar', () => {
    const c = eventCard(renderScreen({ v: 'decision', queued: 0, decision: { id: 'd', ruleId: 'r', order: order(), createdAt: NOW, deadline: NOW + 8000, status: 'open', closedBy: null, note: 'ETH below 3,100' } }, ctx()))
    expect(c).toMatchObject({ title: 'Rule hit', kick: 'ETH below 3,100', lg: 'SELL 0.5 ETH', coin: 'ETH', timer: { label: '8s', left: 8 } })
    expect(c.acts).toEqual([['tap', 'now'], ['swipe', 'skip']])
  })
  it('an alert note: the first line is the header, the level is the headline', () => {
    const c = eventCard(renderScreen({ v: 'message', text: 'Alert\nSOL above 80.00\nnow 80.12' }, ctx()))
    expect(c).toMatchObject({ title: 'Alert', lg: 'SOL above 80.00', coin: 'SOL' })
    expect(c.rows).toEqual([['now', '80.12']])
  })
  it('a result: done or failed in the header, the title as headline', () => {
    const ok = eventCard(renderScreen({ v: 'result', ok: true, title: 'Placed', detail: 'SELL 1 SOL AT 70.00' }, ctx()))
    expect(ok).toMatchObject({ title: 'Done', lg: 'Placed', kick: '' })
    expect(ok.lines).toEqual(['SELL 1 SOL AT 70.00'])
    expect(eventCard(renderScreen({ v: 'result', ok: false, title: 'Rejected', detail: 'no balance' }, ctx())).title).toBe('Failed')
  })
  it('the action menu: a list with the first item picked', () => {
    const c = eventCard(renderScreen({ v: 'actions', symbol: 'BTCUSDT', sel: 0 }, ctx()))
    expect(c).toMatchObject({ title: 'BTC', list: ['Sell half', 'Sell all', 'Back'], coin: 'BTC' })
    expect(c.acts).toEqual([['swipe', 'move'], ['tap', 'pick']])
  })
  it('any other screen still shows: first line large, the rest beneath', () => {
    const c = eventCard(renderScreen({ v: 'listening', startedAt: NOW }, ctx()))
    expect(c).toMatchObject({ title: 'Listening', lg: 'Say a command, then let go.' })
    expect(c.acts).toEqual([['release', 'send']])
  })
})

describe('marketCard: the coin on screen, from live desk data', () => {
  it('shows price, holding and worth, and the move since the trail began', () => {
    const t = new PriceTrail()
    t.add('BTCUSDT', 60000, 1)
    t.add('BTCUSDT', 59400, 2)
    const m = marketCard('BTC', { positions: [{ ...btc, markPrice: 59400 }], openOrders: [], alerts: [] }, t)
    expect(m).toMatchObject({ coin: 'BTC', price: '59,400', move: '▼1.0%', rows: [['holding', '0.5 BTC'], ['worth', '$29,700']] })
    expect(m!.points).toEqual([60000, 59400])
  })
  it('counts open orders and alerts for that coin', () => {
    const m = marketCard('SOL', {
      positions: [{ ...btc, symbol: 'SOLUSDT', size: 2, markPrice: 73.19 }],
      openOrders: [{ id: '7', symbol: 'SOLUSDT', side: 'Sell', type: 'LIMIT', price: 70, qty: 1, filled: 0, createdAt: 1 }],
      alerts: [{ id: 'a', symbol: 'SOLUSDT', dir: 'above', price: 80, createdAt: 1, firedAt: null }],
    }, new PriceTrail())
    expect(m!.rows).toEqual([['holding', '2 SOL'], ['worth', '$146.38'], ['open orders', '1'], ['alerts', '1 watching']])
  })
  it('nothing to show for a coin you neither hold nor priced', () => {
    expect(marketCard('DOGE', { positions: [], openOrders: [], alerts: [] }, new PriceTrail())).toBeNull()
  })
})
