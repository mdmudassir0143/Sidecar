import { G, fmtPct, fmtPrice, fmtQty, type OpenOrder, type Position, type PriceAlert, type ScreenModel } from '@sidecar/shared'

/**
 * The worn view's cards. The left lens turns the live lens screen into a card (header, why, headline, numbers,
 * countdown, actions); the right lens shows the market for the coin on screen. The plain lens view still shows
 * the exact 576x288 screen G2 draws.
 */
export interface EventCard {
  title: string
  right: string
  kick: string
  lg: string
  rows: [string, string][]
  lines: string[]
  list?: string[]
  timer?: { label: string; left: number }
  acts: [string, string][]
  coin: string | null
  tone: 'ok' | 'bad' | null
}

const COINS = /\b(BTC|ETH|SOL|BNB|XRP|DOGE|ADA|AVAX|LINK|TON)\b/i
const findCoin = (...texts: string[]) => texts.map(t => t.match(COINS)?.[1]?.toUpperCase()).find(Boolean) ?? null
const split = (line: string) => line.split(/\s{2,}/).map(x => x.trim()).filter(Boolean)
const strip = (line: string) => line.replace(new RegExp(`^[${G.dot}${G.ring}]\\s*`), '').trim()

/** "1/3   tap = sell   hold = speak" -> the position count and the gestures. */
function parseHint(hint: string): { right: string; acts: [string, string][] } {
  let right = ''
  const acts: [string, string][] = []
  for (const part of split(hint)) {
    if (/^\d+\/\d+$/.test(part)) right = part
    else if (part.includes(' = ')) acts.push(part.split(' = ', 2) as [string, string])
    else if (/ to /.test(part)) acts.push(part.split(' to ', 2) as [string, string])
  }
  return { right, acts }
}

/** "now 80.12" -> ["now", "80.12"]: a short word label then a number. */
const asRow = (line: string): [string, string] | null => {
  const m = line.match(/^([a-z][a-z ]{0,14}?)\s+([\d$+▲▼−-].*)$/i)
  return m ? [m[1], m[2]] : null
}

export function eventCard(s: ScreenModel): EventCard {
  const box = (name: string) => {
    const b = s.boxes.find(x => x.name === name)
    return b?.kind === 'text' ? b.content : ''
  }
  const { right, acts } = parseHint(box('hint'))
  const c: EventCard = { title: 'Sidecar', right, kick: '', lg: '', rows: [], lines: [], acts, coin: null, tone: null }
  const main = box('main').split('\n').map(l => l.trim()).filter(Boolean)

  switch (s.layout) {
    case 'desk': {
      const [coin, ...held] = split(box('head'))
      const body = box('body').split('\n').filter(Boolean)
      const spot = /\bspot\b/.test(body[0] ?? '')
      c.title = coin ?? 'Desk'
      c.lg = held.join('  ')
      c.rows.push([spot ? 'worth' : 'P&L', box('pnl')])
      if (body[0]) c.rows.push(['price', spot ? split(body[0])[0] : split(body[0]).join('  ')])
      for (const l of body.slice(1, -1)) c.lines.push(l)
      if (body.length > 1) c.rows.push(['status', body[body.length - 1].replace(/^AWAY\s+(\S+)\s+/, 'Away $1 · ')])
      break
    }
    case 'actions': {
      const list = s.boxes.find(b => b.kind === 'list')
      c.list = list?.kind === 'list' ? list.items : []
      c.title = split(box('hint'))[0] ?? 'Actions'
      break
    }
    case 'confirm': {
      c.title = 'Confirm'
      for (const l of main) {
        if (l === 'draft, check it') c.kick = l
        else if (l === 'testnet') c.right = 'testnet'
        else if (!c.lg) c.lg = l
        else for (const [i, part] of split(l).entries()) {
          if (part.startsWith('about ')) c.rows.push(['about', part.slice(6)])
          else c.rows.push([i === 0 ? 'type' : part, i === 0 ? part : ''])
        }
      }
      break
    }
    case 'grace': {
      const secs = Number(main[0]?.match(/(\d+)s/)?.[1] ?? 0)
      c.title = 'Sending'
      c.lg = main[1] ?? ''
      c.right = main[2] ?? ''
      c.timer = { label: `${secs}s`, left: secs }
      break
    }
    case 'decision': {
      const [note, label, tail = ''] = main
      const [doing, ...more] = split(tail)
      const secs = Number(doing?.match(/(\d+)s/)?.[1] ?? 0)
      c.title = 'Rule hit'
      c.kick = (note ?? '').replace(/^RULE\s+/, '')
      c.lg = label ?? ''
      c.timer = { label: `${secs}s`, left: secs }
      c.lines.push(...more)
      break
    }
    case 'result': {
      c.tone = main[0]?.startsWith(G.dot) ? 'ok' : 'bad'
      c.title = c.tone === 'ok' ? 'Done' : 'Failed'
      c.lg = strip(main[0] ?? '')
      c.lines = main.slice(1)
      break
    }
    case 'handoff': {
      const rules = main.slice(1).map(l => l.replace(/^-\s*/, ''))
      c.title = (main[0] ?? 'Away').replace(/^AWAY/, 'Away')
      c.lg = `Arm ${rules.length} rule${rules.length === 1 ? '' : 's'}?`
      c.lines = rules
      break
    }
    case 'tilt': {
      c.title = 'Tilt lock'
      c.lg = (main[0] ?? '').replace(/^TILT LOCK\s*/, '')
      c.lines = main.slice(1)
      break
    }
    case 'panic': {
      c.title = 'Flatten all'
      c.lg = 'Flatten all?'
      c.lines = main.slice(1).map(l => split(l).join('  ·  '))
      break
    }
    case 'thinking': {
      c.title = 'Heard'
      c.lg = (main[0] ?? '').replace(/^Heard:\s*/, '')
      break
    }
    case 'desk-empty': {
      c.title = 'Desk'
      c.lg = main[0] ?? ''
      if (main[1]) c.rows.push(['status', main[1]])
      break
    }
    default: {
      // message, listening, desk-exit and anything new: a short first line is the header.
      const lines = main.map(strip)
      if (lines.length > 1 && lines[0].length <= 24) c.title = lines.shift()!
      c.lg = lines.shift() ?? ''
      for (const l of lines) {
        const r = asRow(l)
        if (r) c.rows.push(r)
        else c.lines.push(l)
      }
    }
  }
  c.coin = findCoin(c.title, c.kick, c.lg, ...c.lines)
  return c
}

/** Recent prices per symbol, from the desk's live updates, for the little price line. */
export class PriceTrail {
  private m = new Map<string, { p: number; t: number }[]>()
  constructor(private keep = 90) {}
  add(symbol: string, price: number, t: number): void {
    if (!(price > 0)) return
    const a = this.m.get(symbol) ?? []
    if (a.at(-1)?.p === price) return
    a.push({ p: price, t })
    if (a.length > this.keep) a.shift()
    this.m.set(symbol, a)
  }
  points(symbol: string): number[] {
    return (this.m.get(symbol) ?? []).map(x => x.p)
  }
}

export interface MarketCard { coin: string; price: string; move: string; points: number[]; rows: [string, string][] }
export interface MarketData { positions: Position[]; openOrders?: OpenOrder[]; alerts?: PriceAlert[] }

export function marketCard(coin: string, d: MarketData, trail: PriceTrail): MarketCard | null {
  const sym = `${coin}USDT`
  const pos = d.positions.find(p => p.symbol === sym)
  const points = trail.points(sym)
  const price = pos?.markPrice || points.at(-1)
  if (!price) return null
  const rows: [string, string][] = []
  if (pos) rows.push(['holding', `${fmtQty(pos.size)} ${coin}`], ['worth', `$${fmtPrice(pos.size * price)}`])
  const open = (d.openOrders ?? []).filter(o => o.symbol === sym).length
  if (open) rows.push(['open orders', String(open)])
  const watching = (d.alerts ?? []).filter(a => a.symbol === sym && !a.firedAt).length
  if (watching) rows.push(['alerts', `${watching} watching`])
  const move = points.length > 1 ? fmtPct((points.at(-1)! - points[0]) / points[0]) : ''
  return { coin, price: fmtPrice(price), move, points, rows }
}

const esc = (s: string) => s.replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!)

const MARK = `<svg viewBox="2 1 30 14" aria-hidden="true"><path d="M3 5.2C3 2.6 5.3 1.5 9 1.5s6 1.1 6 3.7c0 4.6-2.4 8.3-6 8.3S3 9.8 3 5.2Zm16 0c0-2.6 2.3-3.7 6-3.7s6 1.1 6 3.7c0 4.6-2.4 8.3-6 8.3s-6-3.7-6-8.3Z" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M15 4.6c1.2-.8 2.8-.8 4 0" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`
const head = (title: string, right: string) => `<div class="c-head">${MARK}<span>${esc(title)}</span><span class="c-r">${esc(right)}</span></div>`
const rowsHtml = (rows: [string, string][]) => rows.length ? `<div class="c-rows">${rows.map(([k, v]) => `<span>${esc(k)}</span><span>${esc(v)}</span>`).join('')}</div>` : ''

/** `frac`: how much of the countdown is left (0..1), worked out by the caller from the largest value it has seen. */
export function eventHtml(c: EventCard, frac = 1, clock = ''): string {
  const body = [
    c.kick ? `<div class="c-kick">${esc(c.kick)}</div>` : '',
    c.lg ? `<div class="c-lg">${esc(c.lg)}</div>` : '',
    c.list ? `<ul class="c-list">${c.list.map((it, i) => `<li${i === 0 ? ' class="sel"' : ''}>${esc(it)}</li>`).join('')}</ul>` : '',
    rowsHtml(c.rows),
    c.lines.map(l => `<div class="c-line">${esc(l)}</div>`).join(''),
    c.timer ? `<div class="c-timer"><div class="c-bar"><i style="width:${Math.round(Math.max(0, Math.min(1, frac)) * 100)}%"></i></div><span>${esc(c.timer.label)}</span></div>` : '',
  ].join('')
  const acts = c.acts.length ? `<div class="c-acts">${c.acts.map(([k, v]) => `<div><b>${esc(k)}</b> <span>${esc(v)}</span></div>`).join('')}</div>` : ''
  return `<div class="c-card${c.tone ? ` c-${c.tone}` : ''}">${head(c.title, c.right || clock)}<div class="c-body">${body}</div></div>${acts}`
}

export function marketHtml(m: MarketCard, level?: number): string {
  return `<div class="c-card">${head(m.coin, m.move)}<div class="c-body"><div class="c-lg">${esc(m.price)}</div>${sparkSvg(m.points, level)}${rowsHtml(m.rows)}</div></div>`
}

/** The price line, scaled to its own range, with a dashed line at a level when one is in play. */
function sparkSvg(points: number[], level?: number): string {
  if (points.length < 2) return '<svg class="c-spark" viewBox="0 0 200 38" aria-hidden="true"><line x1="0" x2="200" y1="19" y2="19" stroke="rgba(122,242,104,0.35)" stroke-dasharray="3 4" vector-effect="non-scaling-stroke"/></svg>'
  const all = level ? [...points, level] : points
  const lo = Math.min(...all), hi = Math.max(...all), span = hi - lo || 1
  const y = (p: number) => (34 - ((p - lo) / span) * 30).toFixed(1)
  const step = 200 / (points.length - 1)
  const pts = points.map((p, i) => `${(i * step).toFixed(1)},${y(p)}`)
  const [lx, ly] = pts.at(-1)!.split(',')
  const lvl = level ? `<line x1="0" x2="200" y1="${y(level)}" y2="${y(level)}" stroke="rgba(122,242,104,0.45)" stroke-dasharray="3 4" vector-effect="non-scaling-stroke"/>` : ''
  return `<svg class="c-spark" viewBox="0 0 200 38" preserveAspectRatio="none" aria-hidden="true">${lvl}<polyline points="${pts.join(' ')}" fill="none" stroke="#7af268" stroke-width="1.6" vector-effect="non-scaling-stroke"/><circle cx="${lx}" cy="${ly}" r="2.6" fill="#7af268"/></svg>`
}
