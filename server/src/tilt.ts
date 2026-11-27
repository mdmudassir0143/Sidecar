import type { Store } from './store'
import type { Session } from './session'
import type { Orders } from './orders'

export const LOCK_MS = 600_000
const DECAY_MS = 300_000
const THRESHOLD = 70
const DEFAULT_RATE = 2.5 // words per second
const DEFAULT_RMS = 0.06

const PHRASES = [/\bcome on\b/g, /\bagain\b/g, /\ball in\b/g, /\bdouble it\b/g, /\bf+u+c+k\w*|\bs+h+i+t+\w*|\bdamn\w*|\bcrap\b/g]
const STOP = new Set(['the', 'a', 'to', 'it', 'on', 'eth', 'btc', 'sol', 'and', 'of', 'i', 'my'])

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]
/** 0 at `from`× the baseline, `max` at `to`×, linear between. */
const ramp = (ratio: number, from: number, to: number, max: number) => Math.max(0, Math.min(max, ((ratio - from) / (to - from)) * max))

export interface UtteranceSignal { text: string; words: number; durationSec: number; rms: number }

/** Tilt score 0-100 from voice and behaviour. ≥ 70 locks new risk for 10 minutes. */
export class Tilt {
  private events: { at: number; value: number }[] = []
  private rates: number[] = []
  private levels: number[] = []
  private opens: { at: number; notional: number }[] = []
  private lastLossAt = 0
  private locked = 0
  private history: number[] = []
  onLock?: (until: number) => void

  constructor(private d: { clock: () => number; store: Store }) {}

  private add(value: number): void {
    if (value <= 0) return
    const now = this.d.clock()
    this.events.push({ at: now, value })
    const s = this.score()
    this.history = [...this.history, Math.round(s)].slice(-30)
    if (s >= THRESHOLD && !this.isLocked()) {
      this.locked = now + LOCK_MS
      this.d.store.log({ at: now, origin: 'system', text: `Tilt lock for 10 minutes (score ${Math.round(s)})`, orderId: null, ok: false })
      this.onLock?.(this.locked)
    }
  }

  onUtterance(u: UtteranceSignal): void {
    const rate = u.durationSec > 0 ? u.words / u.durationSec : 0
    const baseRate = this.rates.length >= 5 ? median(this.rates.slice(0, 5)) : DEFAULT_RATE
    const baseRms = this.levels.length >= 5 ? median(this.levels.slice(0, 5)) : DEFAULT_RMS
    if (this.rates.length < 5) { this.rates.push(rate || DEFAULT_RATE); this.levels.push(u.rms || DEFAULT_RMS) }

    const text = u.text.toLowerCase()
    let phrases = 0
    for (const re of PHRASES) phrases += (text.match(re) ?? []).length * 15
    const counts = new Map<string, number>()
    for (const w of text.replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(w => w && !STOP.has(w))) counts.set(w, (counts.get(w) ?? 0) + 1)
    if ([...counts.values()].some(n => n >= 3)) phrases += 10

    this.add(ramp(rate / baseRate, 1.2, 1.8, 25) + ramp(u.rms / baseRms, 1.3, 2.0, 15) + Math.min(30, phrases))
  }

  onOrder(o: { opening: boolean; notionalUsd: number }): void {
    if (!o.opening) return
    const now = this.d.clock()
    const prev = this.opens.at(-1)
    this.opens = [...this.opens.filter(x => now - x.at < 600_000), { at: now, notional: o.notionalUsd }]
    let v = 0
    if (this.opens.length >= 3) v += 15
    if (prev && now - this.lastLossAt < 600_000 && o.notionalUsd > 1.5 * prev.notional) v += 20
    this.add(v)
  }

  onRealised(pnl: number): void {
    if (pnl < 0) this.lastLossAt = this.d.clock()
  }

  score(): number {
    const now = this.d.clock()
    this.events = this.events.filter(e => now - e.at < DECAY_MS)
    return Math.min(100, this.events.reduce((s, e) => s + e.value * (1 - (now - e.at) / DECAY_MS), 0))
  }

  isLocked(): boolean {
    return this.locked > this.d.clock()
  }

  lockedUntil(): number | null {
    return this.isLocked() ? this.locked : null
  }

  unlock(): void {
    this.locked = 0
    this.events = []
    this.d.store.log({ at: this.d.clock(), origin: 'system', text: 'Tilt lock lifted early from the phone', orderId: null, ok: true })
  }

  state(): { score: number; lockedUntil: number | null; history: number[] } {
    return { score: Math.round(this.score()), lockedUntil: this.lockedUntil(), history: this.history }
  }
}

export function wireTilt(session: Session, tilt: Tilt, orders: Orders): void {
  session.lockedUntil = () => tilt.lockedUntil()
  const prevMirror = session.mirrorExtra
  session.mirrorExtra = () => ({ ...prevMirror(), tilt: tilt.state() })
  tilt.onLock = until => {
    session.pushMirror()
    if (!session.isBlocking()) session.show({ v: 'tilt', until })
  }
  const prevSent = orders.onSent
  orders.onSent = r => {
    prevSent?.(r)
    if (!r.ok || (r.order.action !== 'market' && r.order.action !== 'limit')) return
    if (r.order.reduceOnly) {
      if (r.realised !== undefined) tilt.onRealised(r.realised)
    } else {
      tilt.onOrder({ opening: true, notionalUsd: r.order.notionalUsd })
    }
  }
}

/** Phone-only early unlock. The user must type "unlock": deliberate friction. */
export function tiltRoutes(app: import('fastify').FastifyInstance, tilt: Tilt, onChange: () => void): void {
  app.post('/tilt/unlock', async (req, reply) => {
    const body = (req.body ?? {}) as { confirm?: string }
    if (body.confirm?.trim().toLowerCase() !== 'unlock') return reply.code(400).send({ error: 'Type unlock to lift the tilt lock early.' })
    tilt.unlock()
    onChange()
    return { ok: true }
  })
}
