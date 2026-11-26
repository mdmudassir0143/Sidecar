import { describe, expect, it, vi } from 'vitest'
import { normalize } from '../src/voice/normalize'
import { matchGrammar } from '../src/voice/grammar'
import { parse } from '../src/voice/parse'

const cfg = { ollamaUrl: 'http://ollama.test', ollamaModel: 'llama3.2' }

describe('normalize', () => {
  it('turns number words into digits', () => {
    expect(normalize('close eth below three thousand one hundred')).toBe('close ETHUSDT below 3100')
    expect(normalize('buy zero point one ether')).toBe('buy 0.1 ETHUSDT')
    expect(normalize('long five hundred dollars of solana')).toBe('long 500 dollars of SOLUSDT')
  })
  it('handles symbols, commas and currency signs', () => {
    expect(normalize('Close ETH below 3,100.')).toBe('close ETHUSDT below 3100')
    expect(normalize('Buy $500 of BTC')).toBe('buy 500 dollars of BTCUSDT')
    expect(normalize('trim sol 25%')).toBe('trim SOLUSDT 25 percent')
  })
  it('keeps clause commas as separators', () => {
    expect(normalize('away 1 hour, close eth below 3100')).toBe('away 1 hour , close ETHUSDT below 3100')
  })
})

const table: [string, unknown][] = [
  ['buy 0.1 eth', { kind: 'open', symbol: 'ETHUSDT', side: 'Buy', qty: 0.1 }],
  ['long five hundred dollars of sol', { kind: 'open', symbol: 'SOLUSDT', side: 'Buy', usd: 500 }],
  ['sell 0.2 btc', { kind: 'open', symbol: 'BTCUSDT', side: 'Sell', qty: 0.2 }],
  ['short $300 of eth', { kind: 'open', symbol: 'ETHUSDT', side: 'Sell', usd: 300 }],
  ['trim ETH by half', { kind: 'reduce', symbol: 'ETHUSDT', fraction: 0.5 }],
  ['trim a third of sol', { kind: 'reduce', symbol: 'SOLUSDT', fraction: 1 / 3 }],
  ['trim btc 25 percent', { kind: 'reduce', symbol: 'BTCUSDT', fraction: 0.25 }],
  ['close eth', { kind: 'reduce', symbol: 'ETHUSDT', fraction: 1 }],
  ['flat eth', { kind: 'reduce', symbol: 'ETHUSDT', fraction: 1 }],
  ['close my ethereum position', { kind: 'reduce', symbol: 'ETHUSDT', fraction: 1 }],
  ['stop eth at 3100', { kind: 'set_stop', symbol: 'ETHUSDT', price: 3100 }],
  ['move stop to break even on eth', { kind: 'set_stop', symbol: 'ETHUSDT', price: 'breakeven' }],
  ['flatten everything', { kind: 'flatten' }],
  ['never mind', { kind: 'cancel' }],
  ["I'm back", { kind: 'back' }],
  ['status', { kind: 'status' }],
  ['move 500 from funding to trading', { kind: 'transfer', usd: 500 }],
]

describe('matchGrammar', () => {
  for (const [said, intent] of table) {
    it(`"${said}"`, () => {
      const got = matchGrammar(normalize(said))
      if (got && 'fraction' in got && intent && typeof intent === 'object' && 'fraction' in intent) {
        expect(got.fraction).toBeCloseTo((intent as { fraction: number }).fraction)
        expect({ ...got, fraction: 0 }).toEqual({ ...(intent as object), fraction: 0 })
      } else {
        expect(got).toEqual(intent)
      }
    })
  }
  it('parses a handoff with several rules', () => {
    expect(matchGrammar(normalize('away 1 hour, close eth below three thousand one hundred, take half on sol at 190'))).toEqual({
      kind: 'handoff',
      minutes: 60,
      rules: [
        { kind: 'close_below', symbol: 'ETHUSDT', price: 3100 },
        { kind: 'reduce_at', symbol: 'SOLUSDT', price: 190, fraction: 0.5 },
      ],
    })
  })
  it('parses "an hour" and minutes', () => {
    expect(matchGrammar(normalize('going away for an hour and close btc above 70000'))).toMatchObject({ kind: 'handoff', minutes: 60, rules: [{ kind: 'close_above', symbol: 'BTCUSDT', price: 70000 }] })
    expect(matchGrammar(normalize('away 30 minutes, alert me when eth hits 3000'))).toMatchObject({ kind: 'handoff', minutes: 30, rules: [{ kind: 'alert_at', symbol: 'ETHUSDT', price: 3000 }] })
  })
  it('joins comma fragments that are not new rules (Whisper adds commas)', () => {
    expect(matchGrammar(normalize('Away one hour, close Ethereum, below, 1678.'))).toEqual({ kind: 'handoff', minutes: 60, rules: [{ kind: 'close_below', symbol: 'ETHUSDT', price: 1678 }] })
  })
  it('does not match a handoff without rules', () => {
    expect(matchGrammar(normalize('away 1 hour'))).toBeNull()
  })
})

describe('parse', () => {
  it('uses the grammar first without calling the LLM', async () => {
    const fetch = vi.fn()
    expect(await parse('close eth', cfg, fetch)).toEqual({ text: 'close eth', intent: { kind: 'reduce', symbol: 'ETHUSDT', fraction: 1 }, source: 'grammar' })
    expect(fetch).not.toHaveBeenCalled()
  })
  it.each(['[BLANK_AUDIO]', 'you', 'banana'])('returns none for junk %j without the LLM', async t => {
    const fetch = vi.fn()
    expect(await parse(t, cfg, fetch)).toMatchObject({ intent: null, source: 'none' })
    expect(fetch).not.toHaveBeenCalled()
  })
  it('falls back to the local LLM for unmatched phrasing and marks it as llm', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ message: { content: JSON.stringify({ kind: 'reduce', symbol: 'ETH', fraction: 1 }) } })))
    const r = await parse('get me out of the ether trade', cfg, fetch as unknown as typeof globalThis.fetch)
    expect(r).toEqual({ text: 'get me out of the ether trade', intent: { kind: 'reduce', symbol: 'ETHUSDT', fraction: 1 }, source: 'llm' })
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('http://ollama.test/api/chat')
    const body = JSON.parse(String(init.body))
    expect(body.model).toBe('llama3.2')
    expect(body.stream).toBe(false)
    expect(body.options.temperature).toBe(0)
    expect(body.format).toBeTypeOf('object')
  })
  it('returns none when the LLM answers with something invalid', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ message: { content: '{"kind":"buy_the_dip"}' } })))
    expect(await parse('do the thing with my ether please', cfg, fetch as unknown as typeof globalThis.fetch)).toMatchObject({ intent: null, source: 'none' })
  })
  it('never accepts a flatten drafted by the LLM', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ message: { content: '{"kind":"flatten"}' } })))
    expect(await parse('get me out of everything somehow', cfg, fetch as unknown as typeof globalThis.fetch)).toMatchObject({ intent: null, source: 'none' })
  })
  it('rejects an LLM draft whose coin was never said', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ message: { content: '{"kind":"reduce","symbol":"BTC","fraction":1}' } })))
    expect(await parse('away one hour close the three below 1670', cfg, fetch as unknown as typeof globalThis.fetch)).toMatchObject({ intent: null, source: 'none' })
  })
  it('rejects an LLM draft with a number that was never said', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ message: { content: '{"kind":"open","symbol":"ETH","side":"Buy","usd":5000}' } })))
    expect(await parse('please get me some ether exposure', cfg, fetch as unknown as typeof globalThis.fetch)).toMatchObject({ intent: null, source: 'none' })
  })
  it('keeps an LLM draft whose coin and numbers were said', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ message: { content: '{"kind":"open","symbol":"BTC","side":"Buy","usd":200}' } })))
    expect(await parse('I want to go long bitcoin with 200 bucks', cfg, fetch as unknown as typeof globalThis.fetch)).toMatchObject({ intent: { kind: 'open', symbol: 'BTCUSDT', usd: 200 }, source: 'llm' })
  })
  it('never sends an unparsed handoff to the LLM', async () => {
    const fetch = vi.fn()
    expect(await parse('away one hour close the three below 1670', cfg, fetch)).toMatchObject({ intent: null, source: 'none' })
    expect(fetch).not.toHaveBeenCalled()
  })
  it('returns none when the LLM is unreachable', async () => {
    const fetch = vi.fn(async () => { throw new Error('ECONNREFUSED') })
    expect(await parse('do the thing with my ether please', cfg, fetch as unknown as typeof globalThis.fetch)).toMatchObject({ intent: null, source: 'none' })
  })
})
