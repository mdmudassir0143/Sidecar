import { describe, expect, it } from 'vitest'
import { renderScreen, fmtUsd, fmtPrice, countdown, bar, ALLOWED_GLYPHS, type PendingOrder, type RenderCtx, type View, type Decision, type TextBox } from '../src/index'

const now = 1_000_000
const eth = { symbol: 'ETHUSDT', side: 'Buy' as const, size: 0.5, avgPrice: 3100, markPrice: 3182.4, unrealisedPnl: 42.1, stopLoss: 3100, liqPrice: 2500 }
const sol = { symbol: 'SOLUSDT', side: 'Sell' as const, size: 4, avgPrice: 190, markPrice: 187.42, unrealisedPnl: 10.32, stopLoss: null, liqPrice: 230 }
const ctx: RenderCtx = { now, positions: [eth, sol], prices: { ETHUSDT: 3182.4, SOLUSDT: 187.42 }, away: { until: now + 47 * 60_000, armed: 2 }, testnet: true }
const order: PendingOrder = { id: 'o1', action: 'market', symbol: 'ETHUSDT', side: 'Sell', qty: 0.25, price: null, reduceOnly: true, notionalUsd: 795.6, label: 'SELL 0.25 ETH', origin: 'voice', draft: false }
const decision: Decision = { id: 'd1', ruleId: 'r1', order: { ...order, qty: 0.5, label: 'SELL 0.50 ETH', origin: 'rule' }, createdAt: now - 2000, deadline: now + 8000, status: 'open', closedBy: null, note: 'ETH below 3,100, now 3,098' }

const views: View[] = [
  { v: 'desk', index: 0 },
  { v: 'desk', index: 2 },
  { v: 'actions', symbol: 'ETHUSDT', sel: 1 },
  { v: 'confirm', order },
  { v: 'confirm', order: { ...order, draft: true } },
  { v: 'grace', order, endsAt: now + 2000 },
  { v: 'result', ok: true, title: 'Filled', detail: 'SELL 0.25 ETH at 3,182.4\norder 1a2b3c' },
  { v: 'result', ok: false, title: 'Rejected', detail: 'Below Bybit minimum 0.01 ETH' },
  { v: 'listening', startedAt: now },
  { v: 'thinking', text: 'trim eth by half' },
  { v: 'handoff_review', minutes: 60, rules: [{ kind: 'close_below', symbol: 'ETHUSDT', price: 3100 }, { kind: 'reduce_at', symbol: 'SOLUSDT', price: 190, fraction: 0.5 }] },
  { v: 'decision', decision, queued: 1 },
  { v: 'tilt', until: now + 462_000 },
  { v: 'panic', count: 3, pnl: -212 },
  { v: 'message', text: "Didn't catch that. Hold and try again." },
]

const allowed = new RegExp(`^[\\x20-\\x7E\\n${ALLOWED_GLYPHS}]*$`)
const text = (v: View, c: RenderCtx = ctx) => renderScreen(v, c).boxes.map(b => (b.kind === 'text' ? b.content : b.items.join('\n'))).join('\n')

describe('renderScreen limits', () => {
  for (const view of views) {
    it(`${view.v} fits the G2 container rules`, () => {
      const s = renderScreen(view, ctx)
      expect(s.boxes.length).toBeGreaterThanOrEqual(1)
      expect(s.boxes.length).toBeLessThanOrEqual(8)
      expect(s.boxes.filter(b => b.capture)).toHaveLength(1)
      const names = s.boxes.map(b => b.name)
      expect(new Set(names).size).toBe(names.length)
      for (const b of s.boxes) {
        expect(b.name.length).toBeLessThanOrEqual(16)
        expect(b.x).toBeGreaterThanOrEqual(0)
        expect(b.y).toBeGreaterThanOrEqual(0)
        expect(b.x + b.w).toBeLessThanOrEqual(576)
        expect(b.y + b.h).toBeLessThanOrEqual(288)
        if (b.kind === 'text') {
          expect(b.content.length).toBeLessThanOrEqual(1000)
          expect(b.content).toMatch(allowed)
        } else {
          expect(b.items.length).toBeLessThanOrEqual(20)
          for (const i of b.items) {
            expect(i.length).toBeLessThanOrEqual(64)
            expect(i).toMatch(allowed)
          }
        }
      }
    })
  }
})

describe('renderScreen content', () => {
  it('confirm shows the order and testnet', () => {
    const t = text({ v: 'confirm', order })
    expect(t).toContain('SELL 0.25 ETH')
    expect(t).toContain('testnet')
  })
  it('marks LLM drafts', () => {
    expect(text({ v: 'confirm', order: { ...order, draft: true } })).toContain('draft')
  })
  it('grace shows testnet', () => {
    expect(text({ v: 'grace', order, endsAt: now + 2000 })).toContain('testnet')
  })
  it('decision shows seconds left and queue', () => {
    const t = text({ v: 'decision', decision, queued: 1 })
    expect(t).toContain('8s')
    expect(t).toContain('+1 more')
  })
  it('tilt shows the remaining lock time', () => {
    expect(text({ v: 'tilt', until: now + 462_000 })).toContain('7:42')
  })
  it('desk shows symbol, pnl, away status and position counter', () => {
    const t = text({ v: 'desk', index: 0 })
    expect(t).toContain('ETH')
    expect(t).toContain('+$42.10')
    expect(t).toContain('AWAY 47m')
    expect(t).toContain('1/2')
  })
  it('desk past the last position is the exit card', () => {
    expect(text({ v: 'desk', index: 2 })).toContain('Exit Sidecar')
  })
  it('desk without positions invites speaking', () => {
    expect(text({ v: 'desk', index: 0 }, { ...ctx, positions: [] })).toContain('No open positions')
  })
  it('actions lists the four actions', () => {
    const s = renderScreen({ v: 'actions', symbol: 'ETHUSDT', sel: 0 }, ctx)
    const list = s.boxes.find(b => b.kind === 'list')
    expect(list && list.kind === 'list' && list.items).toEqual(['Trim half', 'Close', 'Stop to break even', 'Back'])
    expect(list?.capture).toBe(true)
  })
})

describe('renderScreen layout stability', () => {
  it('same view kind keeps the same layout across data', () => {
    const a = renderScreen({ v: 'confirm', order }, ctx)
    const b = renderScreen({ v: 'confirm', order: { ...order, qty: 1, label: 'BUY 1 ETH' } }, ctx)
    expect(a.layout).toBe(b.layout)
    const geo = (s: typeof a) => s.boxes.map(({ name, x, y, w, h, kind }) => ({ name, x, y, w, h, kind }))
    expect(geo(a)).toEqual(geo(b))
  })
  it('desk layout is stable across positions', () => {
    expect(renderScreen({ v: 'desk', index: 0 }, ctx).layout).toBe(renderScreen({ v: 'desk', index: 1 }, ctx).layout)
  })
})

describe('format', () => {
  it('formats usd with sign', () => {
    expect(fmtUsd(42.1)).toBe('+$42.10')
    expect(fmtUsd(-212)).toBe('−$212.00')
    expect(fmtUsd(-5432.1)).toBe('−$5,432')
  })
  it('formats prices by magnitude', () => {
    expect(fmtPrice(3182.4)).toBe('3,182.4')
    expect(fmtPrice(59699.1)).toBe('59,699')
    expect(fmtPrice(187.42)).toBe('187.42')
  })
  it('formats countdowns', () => {
    expect(countdown(462_000)).toBe('7:42')
    expect(countdown(5_000)).toBe('0:05')
  })
  it('draws bars with verified glyphs', () => {
    expect(bar(0.3, 10)).toBe('███▒▒▒▒▒▒▒')
    expect(bar(2, 4)).toBe('████')
    expect(bar(-1, 4)).toBe('▒▒▒▒')
  })
})

describe('spot (Binance spot testnet)', () => {
  const spot: RenderCtx = { ...ctx, positions: [{ ...eth, stopLoss: null, liqPrice: null }], spot: true }

  it('desk shows the coin held and its value, with no long/short, stop or liquidation', () => {
    const t = text({ v: 'desk', index: 0 }, spot)
    expect(t).toContain('ETH  0.5 held')
    expect(t).toContain('$1,591.2')
    expect(t).not.toMatch(/LONG|SHORT|stop|liq/)
  })

  it('actions offer only spot selling', () => {
    expect(text({ v: 'actions', symbol: 'ETHUSDT', sel: 0 }, spot)).toMatch(/^Sell half\nSell all\nBack/)
  })

  it('away review says sell, not close', () => {
    const t = text({ v: 'handoff_review', minutes: 60, rules: [{ kind: 'close_below', symbol: 'ETHUSDT', price: 3100 }, { kind: 'reduce_at', symbol: 'SOLUSDT', price: 190, fraction: 0.5 }] }, spot)
    expect(t).toContain('- sell all ETH below 3,100.0')
    expect(t).toContain('- sell half of SOL at 190.00')
  })

  it('confirm leaves out reduce only', () => {
    expect(text({ v: 'confirm', order }, spot)).not.toContain('reduce only')
  })
})

void (null as unknown as TextBox)
