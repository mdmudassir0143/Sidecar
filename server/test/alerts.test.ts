import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Alerts, wireAlerts, alertRoutes } from '../src/alerts'
import { PriceBook } from '../src/market'
import { Store } from '../src/store'
import { normalize } from '../src/voice/normalize'
import { matchGrammar } from '../src/voice/grammar'
import { routeParse } from '../src/voice/route'
import { rig } from './helpers'

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(1_000_000) })
afterEach(() => vi.useRealTimers())

function setup(store = new Store(':memory:'), book = new PriceBook()) {
  const alerts = new Alerts({ store, book, clock: () => Date.now() })
  const fired: string[] = []
  alerts.onFire((a, price) => fired.push(`${a.symbol} ${a.dir} ${a.price} @ ${price}`))
  const tick = (symbol: string, p: number) => book.update(symbol, p, p, Date.now())
  return { alerts, store, book, fired, tick }
}

describe('Alerts', () => {
  it('fires once when the price goes above the level', () => {
    const { alerts, fired, tick } = setup()
    tick('SOLUSDT', 73)
    expect(alerts.add({ symbol: 'SOLUSDT', dir: 'above', price: 80 })).toMatchObject({ alert: { symbol: 'SOLUSDT', dir: 'above', price: 80, firedAt: null } })
    tick('SOLUSDT', 79.9)
    expect(fired).toEqual([])
    tick('SOLUSDT', 80.12)
    tick('SOLUSDT', 81)
    expect(fired).toEqual(['SOLUSDT above 80 @ 80.12'])
    expect(alerts.list()[0]).toMatchObject({ firedAt: 1_000_000, firedPrice: 80.12 })
  })
  it('fires when the price drops below the level', () => {
    const { alerts, fired, tick } = setup()
    tick('ETHUSDT', 1744)
    alerts.add({ symbol: 'ETHUSDT', dir: 'below', price: 1700 })
    tick('ETHUSDT', 1699.5)
    expect(fired).toEqual(['ETHUSDT below 1700 @ 1699.5'])
  })
  it('a touch alert fires when the price reaches the level from either side', () => {
    const { alerts, fired, tick } = setup()
    tick('BTCUSDT', 61000)
    alerts.add({ symbol: 'BTCUSDT', dir: 'touch', price: 60000 })
    alerts.add({ symbol: 'BTCUSDT', dir: 'touch', price: 62000 })
    tick('BTCUSDT', 60500)
    expect(fired).toEqual([])
    tick('BTCUSDT', 59990)
    expect(fired).toEqual(['BTCUSDT touch 60000 @ 59990'])
  })
  it('refuses a level the price is already past, and a bad price', () => {
    const { alerts, tick } = setup()
    tick('SOLUSDT', 73.19)
    expect(alerts.add({ symbol: 'SOLUSDT', dir: 'above', price: 70 })).toEqual({ error: 'SOL is already above 70.00 (now 73.19)' })
    expect(alerts.add({ symbol: 'SOLUSDT', dir: 'below', price: 75 })).toEqual({ error: 'SOL is already below 75.00 (now 73.19)' })
    expect(alerts.add({ symbol: 'SOLUSDT', dir: 'above', price: 0 })).toEqual({ error: 'Set a price above 0' })
  })
  it('tells listeners when an alert is set, with the price then', () => {
    const { alerts, tick } = setup()
    tick('SOLUSDT', 71.8)
    const set: string[] = []
    alerts.onAdd((a, now) => set.push(`${a.symbol} ${a.dir} ${a.price} @ ${now}`))
    alerts.add({ symbol: 'SOLUSDT', dir: 'touch', price: 65 })
    alerts.add({ symbol: 'SOLUSDT', dir: 'above', price: 70 }) // refused: already above, so no note
    expect(set).toEqual(['SOLUSDT touch 65 @ 71.8'])
  })
  it('survives a restart and can be removed', () => {
    const store = new Store(':memory:')
    const book = new PriceBook()
    const a = setup(store, book)
    a.tick('SOLUSDT', 73)
    const r = a.alerts.add({ symbol: 'SOLUSDT', dir: 'above', price: 80 })
    if (!('alert' in r)) throw new Error(r.error)
    const again = setup(store, book)
    expect(again.alerts.list().map(x => x.id)).toEqual([r.alert.id])
    expect(again.alerts.symbols()).toEqual(['SOLUSDT'])
    expect(again.alerts.remove(r.alert.id)).toBe(true)
    expect(again.alerts.list()).toEqual([])
    expect(again.alerts.remove('nope')).toBe(false)
  })
})

describe('alerts by voice', () => {
  const g = (s: string) => matchGrammar(normalize(s))
  it.each([
    ['alert me when sol goes above 80', { kind: 'alert', symbol: 'SOLUSDT', dir: 'above', price: 80 }],
    ['tell me if eth drops below 1,600', { kind: 'alert', symbol: 'ETHUSDT', dir: 'below', price: 1600 }],
    ['ping me when bitcoin hits 70,000', { kind: 'alert', symbol: 'BTCUSDT', dir: 'touch', price: 70000 }],
    ['alert me if solana is above eighty', { kind: 'alert', symbol: 'SOLUSDT', dir: 'above', price: 80 }],
    ['let me know when eth falls under 1650', { kind: 'alert', symbol: 'ETHUSDT', dir: 'below', price: 1650 }],
  ])('"%s"', (said, want) => expect(g(said)).toEqual(want))

  it('the away grammar still reads its own alert rule', () => {
    expect(g('away 1 hour, alert me when btc hits 70000')).toEqual({ kind: 'handoff', minutes: 60, rules: [{ kind: 'alert_at', symbol: 'BTCUSDT', price: 70000 }] })
  })
})

describe('alerts on the glasses', () => {
  function wired() {
    const r = rig()
    const alerts = new Alerts({ store: r.store, book: r.book, clock: r.clock })
    wireAlerts(r.session, alerts)
    r.book.update('SOLUSDT', 73, 73, Date.now())
    return { ...r, alerts }
  }
  it('a spoken alert is set and confirmed on the lens', async () => {
    const { session, alerts } = wired()
    await routeParse(session, { text: 'alert me when sol goes above 80', intent: { kind: 'alert', symbol: 'SOLUSDT', dir: 'above', price: 80 }, source: 'grammar' })
    expect(alerts.list()).toHaveLength(1)
    expect(session.view).toEqual({ v: 'message', text: 'Alert set\nSOL goes above 80.00' })
  })
  it('a refused alert says why', async () => {
    const { session } = wired()
    await routeParse(session, { text: 'x', intent: { kind: 'alert', symbol: 'SOLUSDT', dir: 'above', price: 70 }, source: 'grammar' })
    expect(session.view).toEqual({ v: 'message', text: 'No alert set: SOL is already above 70.00 (now 73.00)' })
  })
  it('when it fires, the note shows on the lens, is logged, and goes to the phone page', () => {
    const { session, alerts, book, store } = wired()
    alerts.add({ symbol: 'SOLUSDT', dir: 'above', price: 80 })
    book.update('SOLUSDT', 80.12, 80.12, Date.now())
    expect(session.view).toEqual({ v: 'message', text: 'Alert\nSOL above 80.00\nnow 80.12' })
    expect(store.recentLog(1)[0].text).toBe('Alert: SOL above 80.00, now 80.12')
    expect(session.mirror().alerts?.[0]).toMatchObject({ firedPrice: 80.12 })
  })
  it('waits for a card that needs an answer, then shows', async () => {
    const { session, alerts, book } = wired()
    session.show({ v: 'handoff_review', minutes: 60, rules: [] })
    alerts.add({ symbol: 'SOLUSDT', dir: 'above', price: 80 })
    book.update('SOLUSDT', 81, 81, Date.now())
    expect(session.view.v).toBe('handoff_review')
    session.toDesk()
    expect(session.view).toEqual({ v: 'message', text: 'Alert\nSOL above 80.00\nnow 81.00' })
  })
})

describe('alert routes', () => {
  it('adds and removes alerts from the phone page', async () => {
    vi.useRealTimers()
    const { buildHttp } = await import('../src/http')
    const { loadConfig } = await import('../src/config')
    const r = rig()
    const alerts = new Alerts({ store: r.store, book: r.book, clock: r.clock })
    r.book.update('SOLUSDT', 73, 73, Date.now())
    const app = await buildHttp({ config: loadConfig({ BYBIT_MODE: 'paper' }), onClient: () => {}, routes: a => alertRoutes(a, alerts, () => {}) })
    expect((await app.inject({ method: 'POST', url: '/alerts/add', payload: { symbol: 'SOLUSDT', dir: 'sideways', price: 80 } })).statusCode).toBe(400)
    const bad = await app.inject({ method: 'POST', url: '/alerts/add', payload: { symbol: 'SOLUSDT', dir: 'above', price: 60 } })
    expect(bad.statusCode).toBe(400)
    expect(bad.json().error).toBe('SOL is already above 60.00 (now 73.00)')
    const ok = await app.inject({ method: 'POST', url: '/alerts/add', payload: { symbol: 'SOLUSDT', dir: 'above', price: 80 } })
    expect(ok.statusCode).toBe(200)
    const id = alerts.list()[0].id
    expect((await app.inject({ method: 'POST', url: '/alerts/remove', payload: { id } })).statusCode).toBe(200)
    expect(alerts.list()).toEqual([])
    await app.close()
  })
})

describe('alerts by voice, the way Whisper writes them', () => {
  const g = (s: string) => matchGrammar(normalize(s))
  const sol = (dir: string, price = 80) => ({ kind: 'alert', symbol: 'SOLUSDT', dir, price })
  it.each([
    ['Alert me when SOL goes above $80.', sol('above')],
    ['Alert me when Solana goes above 80 dollars.', sol('above')],
    ['Alert me when SOL is above 80 USDT.', sol('above')],
    ['Alert me when SOL price goes above 80.', sol('above')],
    ['Alert me when the SOL goes above 80.', sol('above')],
    ['Set an alert for SOL at 80.', sol('touch')],
    ['Set alert when SOL goes above 80', sol('above')],
    ['Create an alert SOL above 80', sol('above')],
    ['Alert SOL above 80', sol('above')],
    ['Alert, SOL above 80.', sol('above')],
    ['Alert me when SOL goes up to 80.', sol('above')],
    ['Alert me when SOL goes down to 70.', sol('below', 70)],
    ['Remind me when SOL falls below 70.', sol('below', 70)],
    ['Put an alert on Solana below seventy', sol('below', 70)],
  ])('"%s"', (said, want) => expect(g(said)).toEqual(want))

  it('does not swallow orders or away rules', () => {
    expect(g('sell 1 sol at 70')).toMatchObject({ kind: 'limit' })
    expect(g('away 1 hour, alert me when btc hits 70000')).toMatchObject({ kind: 'handoff' })
  })
})

describe('alert drafts from the LLM', () => {
  it('maps an alert draft when the grammar misses, with the said price', async () => {
    const { parse } = await import('../src/voice/parse')
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ message: { content: JSON.stringify({ kind: 'alert', symbol: 'SOL', dir: 'above', price: 80 }) } }))) as unknown as typeof fetch
    const r = await parse('give me a heads up once solana is past 80 please', { ollamaUrl: 'http://o.test', ollamaModel: 'm' }, fetchFn)
    expect(r).toMatchObject({ source: 'llm', intent: { kind: 'alert', symbol: 'SOLUSDT', dir: 'above', price: 80 } })
  })
})

describe('whisper prompt', () => {
  it('primes Whisper for alert commands', async () => {
    const { whisperArgs } = await import('../src/stt/whisper')
    expect(whisperArgs('m', 'i', 'o').at(-1)).toMatch(/alert me when/i)
  })
})

describe('coin names Whisper mishears', () => {
  it.each(['sole', 'solano', 'salana', 'solona', 'sol.'])('"%s" is SOL', w => {
    expect(matchGrammar(normalize(`alert me when ${w} goes above 80`))).toMatchObject({ symbol: 'SOLUSDT' })
  })
  it.each(['etherium', 'eath', 'bit coin'])('"%s" is a coin', w => {
    expect(matchGrammar(normalize(`alert me when ${w} goes above 80`))).toMatchObject({ kind: 'alert' })
  })
})
