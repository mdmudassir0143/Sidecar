import { randomUUID } from 'node:crypto'
import type { ArmedRule, RuleSpec } from '@sidecar/shared'
import type { PriceBook } from './market'
import type { Store } from './store'

export interface RulesDeps { store: Store; book: PriceBook; clock: () => number }
type FireCb = (r: ArmedRule, price: number) => void

/** Handoff rules: armed for an away window, evaluated on every fresh price tick, each fires once. */
export class Rules {
  private fire: FireCb[] = []
  /** Price on the side the rule was armed from, for crossing rules. */
  private ref = new Map<string, number>()

  constructor(private d: RulesDeps) {
    d.book.onTick((symbol, last) => this.check(symbol, last))
  }

  onFire(cb: FireCb): void {
    this.fire.push(cb)
  }

  arm(minutes: number, specs: RuleSpec[]): ArmedRule[] {
    const now = this.d.clock()
    this.d.store.disarmAll()
    this.ref.clear()
    const expiresAt = now + minutes * 60_000
    this.d.store.setSetting('away_until', String(expiresAt))
    return specs.map(spec => {
      const r: ArmedRule = { id: randomUUID(), spec, armedAt: now, expiresAt, firedAt: null }
      this.d.store.saveRule(r)
      const p = this.d.book.last(spec.symbol, now)
      if (p !== null) this.ref.set(r.id, p)
      return r
    })
  }

  disarmAll(): { fired: number; waiting: number } {
    const all = this.d.store.sessionRules()
    const fired = all.filter(r => r.firedAt !== null).length
    this.d.store.disarmAll()
    this.d.store.setSetting('away_until', '0')
    this.ref.clear()
    return { fired, waiting: all.length - fired }
  }

  away(): { until: number; armed: number } | null {
    const until = Number(this.d.store.getSetting('away_until') ?? 0)
    const now = this.d.clock()
    if (until <= now) return null
    return { until, armed: this.d.store.activeRules(now).length }
  }

  /** Symbols that active rules watch: they must be in the price feed even without a position. */
  symbols(): string[] {
    return [...new Set(this.d.store.activeRules(this.d.clock()).map(r => r.spec.symbol))]
  }

  /** Re-checks every active rule against fresh prices only (stale prices never fire). */
  evaluate(): void {
    const now = this.d.clock()
    for (const r of this.d.store.activeRules(now)) {
      const p = this.d.book.last(r.spec.symbol, now)
      if (p !== null) this.check(r.spec.symbol, p)
    }
  }

  private check(symbol: string, last: number): void {
    const now = this.d.clock()
    for (const r of this.d.store.activeRules(now)) {
      if (r.spec.symbol !== symbol) continue
      if (this.hit(r, last)) {
        this.d.store.markRuleFired(r.id, now)
        this.fire.forEach(cb => cb({ ...r, firedAt: now }, last))
      } else if (!this.ref.has(r.id)) {
        this.ref.set(r.id, last)
      }
    }
  }

  private hit(r: ArmedRule, last: number): boolean {
    const s = r.spec
    if (s.kind === 'close_below') return last <= s.price
    if (s.kind === 'close_above') return last >= s.price
    // reduce_at / alert_at: fire when the price crosses the level from the side it was armed on.
    const ref = this.ref.get(r.id)
    if (ref === undefined) return false
    return ref < s.price ? last >= s.price : last <= s.price
  }
}
