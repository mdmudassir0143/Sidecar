import { coin, fmtPrice, type ArmedRule, type RuleSpec } from '@sidecar/shared'

const fraction = (f: number) => (Math.abs(f - 0.5) < 1e-6 ? 'half' : Math.abs(f - 1 / 3) < 0.01 ? 'a third' : `${Math.round(f * 100)}%`)

export function ruleText(r: RuleSpec): string {
  const c = coin(r.symbol)
  switch (r.kind) {
    case 'close_below': return `Close ${c} below ${fmtPrice(r.price)}`
    case 'close_above': return `Close ${c} above ${fmtPrice(r.price)}`
    case 'reduce_at': return `Take ${fraction(r.fraction)} of ${c} at ${fmtPrice(r.price)}`
    case 'alert_at': return `Alert when ${c} hits ${fmtPrice(r.price)}`
  }
}

export const clock = (t: number) => {
  const d = new Date(t)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export function ruleStatus(r: ArmedRule, now: number): string {
  if (r.firedAt) return `Fired ${clock(r.firedAt)}`
  return r.expiresAt > now ? 'Armed' : 'Expired'
}
