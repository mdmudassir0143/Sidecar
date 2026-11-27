import type { Decision, PendingOrder, RenderCtx, View } from '@sidecar/shared'

// Fixed moments of the story, drawn by the same renderScreen the glasses use.
const now = Date.UTC(2026, 10, 28, 14, 2)
const eth = { symbol: 'ETHUSDT', side: 'Buy' as const, size: 0.5, avgPrice: 3150, markPrice: 3182.4, unrealisedPnl: 16.2, stopLoss: null, liqPrice: 2520 }
const ctx: RenderCtx = { now, positions: [eth], prices: { ETHUSDT: 3182.4 }, away: { until: now + 47 * 60_000, armed: 1 }, testnet: true }

const close: PendingOrder = { id: 'o', action: 'market', symbol: 'ETHUSDT', side: 'Sell', qty: 0.5, price: null, reduceOnly: true, notionalUsd: 1549, label: 'SELL 0.5 ETH', origin: 'rule', draft: false }
const decision: Decision = { id: 'd', ruleId: 'r', order: close, createdAt: now - 2000, deadline: now + 8000, status: 'open', closedBy: null, note: 'ETH below 3,100.0, now 3,098.0' }

export interface Frame { view: View; ctx: RenderCtx }
export interface Step { title: string; said: string | null; body: string; frame: Frame }

export const hero: Frame = { view: { v: 'desk', index: 0 }, ctx }

export const steps: Step[] = [
  {
    title: 'Step away',
    said: 'Away 1 hour, close ETH below 3,100.',
    body: 'Say it as you leave your desk and tap once to arm it. The rule runs on your server, not on your phone, so it keeps working when the app is closed.',
    frame: { view: { v: 'handoff_review', minutes: 60, rules: [{ kind: 'close_below', symbol: 'ETHUSDT', price: 3100 }] }, ctx: { ...ctx, away: null } },
  },
  {
    title: 'It fires',
    said: null,
    body: 'ETH dips to 3,098 while you walk. The glasses and Telegram ask at the same time. If you don’t answer in 10 seconds, it does what you said it should.',
    frame: { view: { v: 'decision', decision, queued: 0 }, ctx },
  },
  {
    title: 'One tap',
    said: null,
    body: 'A tap on the temple or the ring sends a real market order to your exchange. The order id on the lens matches the one in your exchange history.',
    frame: { view: { v: 'result', ok: true, title: 'Filled', detail: 'SELL 0.5 ETH\norder 7d2f91ac' }, ctx },
  },
  {
    title: 'Tilt lock',
    said: 'Come on, come on, double it, buy two ETH!',
    body: 'Fast, loud, heated speech and revenge-sized orders raise a tilt score. At 70, new positions pause for 10 minutes. Closing and reducing still work.',
    frame: { view: { v: 'tilt', until: now + 598_000 }, ctx },
  },
]

const btc = { symbol: 'BTCUSDT', side: 'Buy' as const, size: 0.02, avgPrice: 66800, markPrice: 67412, unrealisedPnl: 12.24, stopLoss: null, liqPrice: 54100 }
const sol = { symbol: 'SOLUSDT', side: 'Sell' as const, size: 4, avgPrice: 190, markPrice: 186.9, unrealisedPnl: 12.4, stopLoss: 198, liqPrice: 231 }
const trim: PendingOrder = { ...close, id: 'v', qty: 0.25, notionalUsd: 795.6, label: 'SELL 0.25 ETH', origin: 'voice' }
const limit: PendingOrder = { ...close, id: 'l', action: 'limit', symbol: 'SOLUSDT', qty: 1, price: 75, reduceOnly: false, notionalUsd: 75, label: 'SELL 1 SOL AT 75.00', origin: 'voice' }

/** The idea: what the lenses show, calm, then the rule, then done. Spot holdings, like the desk. */
const ethSpot = { symbol: 'ETHUSDT', side: 'Buy' as const, size: 2.5, avgPrice: 0, markPrice: 3112, unrealisedPnl: 0, stopLoss: null, liqPrice: null }
const spotCtx: RenderCtx = { ...ctx, positions: [ethSpot], prices: { ETHUSDT: 3112 }, away: { until: now + 45 * 60_000, armed: 1 }, spot: true }
export const ideaFrames: Frame[] = [
  { view: { v: 'desk', index: 0 }, ctx: spotCtx },
  { view: { v: 'decision', decision, queued: 0 }, ctx: spotCtx },
  { view: { v: 'result', ok: true, title: 'Sold 0.5 ETH', detail: 'at 3,098.0\norder 7d2f91ac' }, ctx: spotCtx },
]
export const ideaPositions = [ethSpot]

/** Named moments for the landing page. */
export const frames = {
  hero: { view: { v: 'decision', decision, queued: 0 }, ctx } as Frame,
  arm: steps[0].frame,
  fires: steps[1].frame,
  filled: steps[2].frame,
  decision: { view: { v: 'decision', decision, queued: 1 }, ctx } as Frame,
  voice: { view: { v: 'confirm', order: limit }, ctx } as Frame,
  tilt: steps[3].frame,
  panic: { view: { v: 'panic', count: 3, pnl: 40.84 }, ctx: { ...ctx, positions: [eth, btc, sol] } } as Frame,
  grace: { view: { v: 'grace', order: trim, endsAt: now + 2000 }, ctx } as Frame,
  listen: { view: { v: 'thinking', text: 'move stop to break even on eth' }, ctx } as Frame,
}
