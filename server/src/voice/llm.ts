import { z } from 'zod'
import type { Intent } from '@sidecar/shared'
import type { Config } from '../config'
import { toSymbol } from './normalize'

// The LLM may only draft simple single-step intents; handoffs must come from the grammar.
const draft = z.object({
  kind: z.enum(['open', 'limit', 'reduce', 'set_stop', 'alert', 'cancel', 'status']),
  dir: z.enum(['above', 'below', 'touch']).optional(),
  symbol: z.string().optional(),
  side: z.enum(['Buy', 'Sell']).optional(),
  qty: z.number().positive().optional(),
  usd: z.number().positive().optional(),
  fraction: z.number().gt(0).max(1).optional(),
  price: z.number().positive().optional(),
})

const SCHEMA = {
  type: 'object',
  properties: {
    kind: { type: 'string', enum: ['open', 'limit', 'reduce', 'set_stop', 'alert', 'cancel', 'status', 'unknown'] },
    dir: { type: 'string', enum: ['above', 'below', 'touch'], description: 'for alert: above, below, or touch (reaches the level)' },
    symbol: { type: 'string', description: 'coin ticker such as ETH, BTC, SOL' },
    side: { type: 'string', enum: ['Buy', 'Sell'] },
    qty: { type: 'number' },
    usd: { type: 'number' },
    fraction: { type: 'number', description: 'share of the position to close, 1 = all' },
    price: { type: 'number', description: 'the price level for limit or set_stop' },
  },
  required: ['kind'],
}

const SYSTEM = `You turn a trader's spoken command about ONE coin into JSON for a crypto perpetuals desk.
kinds:
- open: buy or sell NOW at market. side "Buy" for buy/long, "Sell" for sell/short. Amount in coins -> qty, in dollars/bucks/usd -> usd.
- limit: buy or sell at a price level: "at 70", "if it goes to 70", "when it hits 70", "once it drops to 1650". That number is the price, never usd. Amount in coins -> qty, in dollars -> usd.
- reduce: close part or all of ONE position. fraction 1 = all, 0.5 = half.
- set_stop: stop loss at a price.
- alert: tell me when a coin crosses a price; no order. dir "above", "below", or "touch" when no direction is said.
- cancel, status.
- unknown: anything else, anything about several coins, or anything unclear.
Never invent numbers that were not said.
Examples:
"get me out of the ether trade" -> {"kind":"reduce","symbol":"ETH","fraction":1}
"go long bitcoin with 200 bucks" -> {"kind":"open","symbol":"BTC","side":"Buy","usd":200}
"sell 1 sol if goes 70" -> {"kind":"limit","symbol":"SOL","side":"Sell","qty":1,"price":70}
"buy 200 dollars of eth when it drops to 1650" -> {"kind":"limit","symbol":"ETH","side":"Buy","usd":200,"price":1650}
"dump half my solana" -> {"kind":"reduce","symbol":"SOL","fraction":0.5}
"put my eth stop at 3050" -> {"kind":"set_stop","symbol":"ETH","price":3050}
"give me a heads up if solana gets past 80" -> {"kind":"alert","symbol":"SOL","dir":"above","price":80}
"what a nice day" -> {"kind":"unknown"}`

export async function llmDraft(text: string, cfg: Pick<Config, 'ollamaUrl' | 'ollamaModel'>, fetchFn: typeof fetch = fetch): Promise<Intent | null> {
  let content: string
  try {
    const res = await fetchFn(`${cfg.ollamaUrl}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: cfg.ollamaModel,
        stream: false,
        format: SCHEMA,
        options: { temperature: 0 },
        messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: text }],
      }),
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) return null
    content = ((await res.json()) as { message?: { content?: string } }).message?.content ?? ''
  } catch {
    return null
  }
  let raw: unknown
  try {
    raw = JSON.parse(content)
  } catch {
    return null
  }
  const r = draft.safeParse(raw)
  if (!r.success) return null
  const d = r.data
  if (d.kind === 'cancel' || d.kind === 'status') return { kind: d.kind }
  const symbol = d.symbol ? toSymbol(d.symbol) : null
  if (!symbol) return null
  if (d.kind === 'reduce') return { kind: 'reduce', symbol, fraction: d.fraction ?? 1 }
  if (d.kind === 'set_stop') return d.price ? { kind: 'set_stop', symbol, price: d.price } : null
  if (d.kind === 'alert') return d.price ? { kind: 'alert', symbol, dir: d.dir ?? 'touch', price: d.price } : null
  if (!d.side || (!d.qty && !d.usd)) return null
  if (d.kind === 'limit') {
    if (!d.price) return null
    return d.usd ? { kind: 'limit', symbol, side: d.side, usd: d.usd, price: d.price } : { kind: 'limit', symbol, side: d.side, qty: d.qty, price: d.price }
  }
  return d.usd ? { kind: 'open', symbol, side: d.side, usd: d.usd } : { kind: 'open', symbol, side: d.side, qty: d.qty }
}

/** Loads the model into memory so the first real command isn't slow. */
export async function warmUp(cfg: Pick<Config, 'ollamaUrl' | 'ollamaModel'>): Promise<boolean> {
  try {
    const res = await fetch(`${cfg.ollamaUrl}/api/generate`, { method: 'POST', body: JSON.stringify({ model: cfg.ollamaModel, prompt: '', keep_alive: '30m' }), signal: AbortSignal.timeout(30_000) })
    return res.ok
  } catch {
    return false
  }
}
