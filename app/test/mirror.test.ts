import { describe, expect, it } from 'vitest'
import type { ScreenModel } from '@sidecar/shared'
import { mirrorHtml } from '../src/companion/mirror'
import { ruleText, ruleStatus } from '../src/companion/format'

const s: ScreenModel = {
  layout: 'confirm',
  boxes: [
    { kind: 'text', id: 1, name: 'main', x: 0, y: 0, w: 576, h: 228, border: 2, borderColor: 15, radius: 8, padding: 14, content: 'SELL 0.25 ETH\n<b>x</b>', capture: true },
    { kind: 'list', id: 2, name: 'acts', x: 0, y: 236, w: 576, h: 52, border: 0, borderColor: 0, radius: 0, padding: 8, items: ['Trim half', 'Close'], capture: false },
  ],
}

describe('mirrorHtml', () => {
  it('places each box in lens pixels', () => {
    const h = mirrorHtml(s)
    expect(h).toContain('left:0px;top:0px;width:576px;height:228px')
    expect(h).toContain('border-width:2px')
    expect(h).toContain('top:236px')
  })
  it('escapes content and keeps line breaks and spaces (pre-wrap)', () => {
    const h = mirrorHtml(s)
    expect(h).toContain('SELL 0.25 ETH\n&lt;b&gt;x&lt;/b&gt;')
    expect(h).not.toContain('<b>x</b>')
  })
  it('renders list items with the first one selected', () => {
    const h = mirrorHtml(s)
    expect(h).toContain('<li class="sel">Trim half</li><li>Close</li>')
  })
})

describe('rule wording', () => {
  it('reads like the spoken command', () => {
    expect(ruleText({ kind: 'close_below', symbol: 'ETHUSDT', price: 3100 })).toBe('Close ETH below 3,100.0')
    expect(ruleText({ kind: 'reduce_at', symbol: 'SOLUSDT', price: 190, fraction: 0.5 })).toBe('Take half of SOL at 190.00')
    expect(ruleText({ kind: 'alert_at', symbol: 'BTCUSDT', price: 70000 })).toBe('Alert when BTC hits 70,000')
  })
  it('shows fired time or armed', () => {
    const base = { id: 'r', spec: { kind: 'close_below' as const, symbol: 'ETHUSDT', price: 3100 }, armedAt: 0, expiresAt: 10 }
    expect(ruleStatus({ ...base, firedAt: null }, 5)).toBe('Armed')
    expect(ruleStatus({ ...base, firedAt: null }, 20)).toBe('Expired')
    expect(ruleStatus({ ...base, firedAt: new Date(2026, 10, 26, 14, 2).getTime() }, 5)).toBe('Fired 14:02')
  })
})
