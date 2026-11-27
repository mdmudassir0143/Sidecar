import type { ListBox, Position, RenderCtx, RuleSpec, ScreenModel, TextBox, View } from './types'
import { bar, coin, countdown, fmtPct, fmtPrice, fmtQty, fmtUsd } from './format'
import { G } from './glyphs'

// Geometry. The G2 font is proportional, so values that must line up get their own box.
const MAIN = { x: 0, y: 0, w: 576, h: 228 }
const HINT = { x: 0, y: 236, w: 576, h: 52 }

function text(id: number, name: string, geo: { x: number; y: number; w: number; h: number }, content: string, opts: Partial<TextBox> = {}): TextBox {
  return { kind: 'text', id, name, ...geo, border: 0, borderColor: 0, radius: 0, padding: 8, content, capture: false, ...opts }
}

function hint(content: string): TextBox {
  return text(9, 'hint', HINT, content, { border: 1, borderColor: 6, radius: 6, padding: 6 })
}

/** One main card (optionally emphasised) plus the hint line at the bottom. */
function card(layout: string, body: string, hintLine: string, emphasis = false): ScreenModel {
  return {
    layout,
    boxes: [
      text(1, 'main', MAIN, body, { capture: true, border: emphasis ? 2 : 0, borderColor: 15, radius: emphasis ? 8 : 0, padding: emphasis ? 14 : 8 }),
      hint(hintLine),
    ],
  }
}

function ruleLine(r: RuleSpec, spot = false): string {
  const c = coin(r.symbol)
  // Spot: closing means selling the coin, so say so.
  const close = spot ? 'sell all' : 'close'
  switch (r.kind) {
    case 'close_below': return `${close} ${c} below ${fmtPrice(r.price)}`
    case 'close_above': return `${close} ${c} above ${fmtPrice(r.price)}`
    case 'reduce_at': return `${spot ? 'sell' : 'take'} ${fractionWord(r.fraction)} of ${c} at ${fmtPrice(r.price)}`
    case 'alert_at': return `alert when ${c} hits ${fmtPrice(r.price)}`
  }
}

function fractionWord(f: number): string {
  if (Math.abs(f - 0.5) < 1e-6) return 'half'
  if (Math.abs(f - 1 / 3) < 0.01) return 'a third'
  if (Math.abs(f - 0.25) < 1e-6) return 'a quarter'
  return `${Math.round(f * 100)}%`
}

function awayLine(ctx: RenderCtx): string {
  if (!ctx.away) return 'At desk'
  const mins = Math.max(0, Math.ceil((ctx.away.until - ctx.now) / 60_000))
  return `AWAY ${mins}m   ${ctx.away.armed} rule${ctx.away.armed === 1 ? '' : 's'} armed`
}

function riskLines(p: Position, price: number): string[] {
  const long = p.side === 'Buy'
  const guard = p.stopLoss ?? p.liqPrice
  if (!guard) return ['no stop set']
  const dist = long ? (price - guard) / price : (guard - price) / price
  const label = p.stopLoss ? 'stop' : 'liq'
  // 5% away fills the bar; closer = emptier.
  return [`${label} ${fmtPrice(guard)}`, `to ${label}  ${bar(dist / 0.05)}  ${(Math.max(0, dist) * 100).toFixed(1)}%`]
}

/** What a position's action menu offers. Spot can only sell coins; stops need futures. */
export function actionItems(spot = false): string[] {
  return spot ? ['Sell half', 'Sell all', 'Back'] : ['Trim half', 'Close', 'Stop to break even', 'Back']
}

/** Spot desk card: the coin you hold, what it's worth, the price. No long/short, stops or liquidation. */
function spotDesk(view: Extract<View, { v: 'desk' }>, ctx: RenderCtx, p: Position, n: number): ScreenModel {
  const price = ctx.prices[p.symbol] ?? p.markPrice
  return {
    layout: 'desk',
    boxes: [
      text(1, 'head', { x: 0, y: 0, w: 380, h: 52 }, `${coin(p.symbol)}  ${fmtQty(p.size)} held`, { capture: true }),
      text(2, 'pnl', { x: 380, y: 0, w: 196, h: 52 }, `$${fmtPrice(p.size * price)}`),
      text(3, 'body', { x: 0, y: 52, w: 576, h: 176 }, [`${fmtPrice(price)} USDT   spot`, awayLine(ctx)].join('\n')),
      hint(`${view.index + 1}/${n}   tap = sell   hold = speak`),
    ],
  }
}

function desk(view: Extract<View, { v: 'desk' }>, ctx: RenderCtx): ScreenModel {
  const n = ctx.positions.length
  if (n === 0) {
    return card('desk-empty', `No open positions\n\n${awayLine(ctx)}`, 'hold = speak   double tap = flatten')
  }
  if (view.index >= n) {
    return card('desk-exit', 'Exit Sidecar\n\nRules keep running on the server.', 'tap = exit   swipe = back')
  }
  const p = ctx.positions[Math.max(0, view.index)]
  if (ctx.spot) return spotDesk(view, ctx, p, n)
  const price = ctx.prices[p.symbol] ?? p.markPrice
  const move = p.avgPrice > 0 ? (price - p.avgPrice) / p.avgPrice : 0
  const [guardLine, distLine] = riskLines(p, price)
  return {
    layout: 'desk',
    boxes: [
      text(1, 'head', { x: 0, y: 0, w: 380, h: 52 }, `${coin(p.symbol)}  ${p.side === 'Buy' ? 'LONG' : 'SHORT'} ${fmtQty(p.size)}`, { capture: true }),
      text(2, 'pnl', { x: 380, y: 0, w: 196, h: 52 }, fmtUsd(p.unrealisedPnl)),
      text(3, 'body', { x: 0, y: 52, w: 576, h: 176 }, [`${fmtPrice(price)}  ${fmtPct(move)}   ${guardLine}`, distLine ?? '', awayLine(ctx)].filter(Boolean).join('\n')),
      hint(`${view.index + 1}/${n}   tap = actions   hold = speak`),
    ],
  }
}

function actions(view: Extract<View, { v: 'actions' }>, spot = false): ScreenModel {
  const list: ListBox = {
    kind: 'list', id: 1, name: 'acts', x: 0, y: 0, w: 576, h: 228, border: 0, borderColor: 0, radius: 0, padding: 8,
    items: actionItems(spot), capture: true,
  }
  return { layout: 'actions', boxes: [list, hint(`${coin(view.symbol)}   swipe = move   tap = pick`)] }
}

export function renderScreen(view: View, ctx: RenderCtx): ScreenModel {
  switch (view.v) {
    case 'desk':
      return desk(view, ctx)
    case 'actions':
      return actions(view, ctx.spot)
    case 'confirm': {
      const o = view.order
      const kind = o.action === 'market' ? 'market' : o.action === 'limit' ? `limit, waits for ${fmtPrice(o.price ?? 0)}` : o.action === 'stop' ? 'stop loss' : 'transfer'
      const lines = [
        view.order.draft ? 'draft, check it' : '',
        o.label,
        `${kind}${o.notionalUsd > 0 ? `   about $${fmtPrice(o.notionalUsd)}` : ''}${o.reduceOnly && !ctx.spot ? '   reduce only' : ''}`,
        'testnet',
      ].filter(Boolean)
      return card('confirm', lines.join('\n'), 'tap = send   swipe = cancel', true)
    }
    case 'grace':
      return card('grace', `Sending in ${Math.max(0, Math.ceil((view.endsAt - ctx.now) / 1000))}s\n${view.order.label}\ntestnet`, 'tap = cancel', true)
    case 'result':
      return card('result', `${view.ok ? G.dot : G.ring} ${view.title}\n${view.detail}`, 'tap = desk')
    case 'listening':
      return card('listening', `${G.dot} Listening\n\nSay a command, then let go.`, 'release to send')
    case 'thinking':
      return card('thinking', `Heard: "${view.text.slice(0, 200)}"`, 'working')
    case 'handoff_review':
      return card('handoff', [`AWAY ${view.minutes}m`, ...view.rules.slice(0, 4).map(r => `- ${ruleLine(r, ctx.spot)}`)].join('\n'), 'tap = arm   swipe = cancel', true)
    case 'decision': {
      const d = view.decision
      const secs = Math.max(0, Math.ceil((d.deadline - ctx.now) / 1000))
      return card(
        'decision',
        [`RULE  ${d.note}`, d.order.label, `doing it in ${secs}s${view.queued > 0 ? `   +${view.queued} more` : ''}`].join('\n'),
        'tap = now   swipe = skip',
        true,
      )
    }
    case 'tilt':
      return card('tilt', `TILT LOCK  ${countdown(view.until - ctx.now)}\nnew positions paused\nyou can still reduce or close`, 'swipe = desk', true)
    case 'panic':
      return card('panic', `FLATTEN ALL?\n${view.count} position${view.count === 1 ? '' : 's'}   ${fmtUsd(view.pnl)}\nnothing is sent until you tap`, 'tap = flatten   swipe = cancel', true)
    case 'message':
      return card('message', view.text, 'tap = desk')
  }
}
