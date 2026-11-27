import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { coin, fmtPrice, type PriceAlert, type AlertDir } from '@sidecar/shared'
import type { PriceBook } from './market'
import type { Store } from './store'
import type { Session } from './session'

export interface AlertsDeps { store: Store; book: PriceBook; clock: () => number }
export type AlertSpec = { symbol: string; dir: AlertDir; price: number }
type FireCb = (a: PriceAlert, price: number) => void
type AddCb = (a: PriceAlert, now: number | null) => void

const WORD: Record<AlertDir, string> = { above: 'goes above', below: 'drops below', touch: 'touches' }
export const alertText = (a: AlertSpec) => `${coin(a.symbol)} ${WORD[a.dir]} ${fmtPrice(a.price)}`
const hitText = (a: AlertSpec) => `${coin(a.symbol)} ${a.dir === 'touch' ? 'at' : a.dir} ${fmtPrice(a.price)}`

/**
 * Price alerts: not tied to being away, never send an order. Each watches one coin, fires once on a fresh tick,
 * and stays in the list (marked fired) until removed. A touch alert fires when the price reaches the level
 * from whichever side it started on.
 */
export class Alerts {
  private fire: FireCb[] = []
  private added: AddCb[] = []
  /** Last price seen per touch alert, to detect the crossing. */
  private ref = new Map<string, number>()

  constructor(private d: AlertsDeps) {
    d.book.onTick((symbol, last) => this.check(symbol, last))
  }

  onFire(cb: FireCb): void {
    this.fire.push(cb)
  }

  /** Called with each new alert and the price when it was set (null before the first tick). */
  onAdd(cb: AddCb): void {
    this.added.push(cb)
  }

  list(): PriceAlert[] {
    return this.d.store.alerts()
  }

  /** Coins with a waiting alert: they must stay in the price feed. */
  symbols(): string[] {
    return [...new Set(this.list().filter(a => !a.firedAt).map(a => a.symbol))]
  }

  add(spec: AlertSpec): { alert: PriceAlert } | { error: string } {
    if (!(spec.price > 0)) return { error: 'Set a price above 0' }
    const now = this.d.clock()
    const last = this.d.book.last(spec.symbol, now)
    const c = coin(spec.symbol)
    if (last !== null && spec.dir === 'above' && last >= spec.price) return { error: `${c} is already above ${fmtPrice(spec.price)} (now ${fmtPrice(last)})` }
    if (last !== null && spec.dir === 'below' && last <= spec.price) return { error: `${c} is already below ${fmtPrice(spec.price)} (now ${fmtPrice(last)})` }
    const alert: PriceAlert = { id: randomUUID(), symbol: spec.symbol, dir: spec.dir, price: spec.price, createdAt: now, firedAt: null }
    this.d.store.saveAlert(alert)
    if (last !== null) this.ref.set(alert.id, last)
    this.added.forEach(cb => cb(alert, last))
    return { alert }
  }

  remove(id: string): boolean {
    this.ref.delete(id)
    return this.d.store.deleteAlert(id)
  }

  private check(symbol: string, last: number): void {
    const now = this.d.clock()
    for (const a of this.list()) {
      if (a.firedAt || a.symbol !== symbol) continue
      let hit = false
      if (a.dir === 'above') hit = last >= a.price
      else if (a.dir === 'below') hit = last <= a.price
      else {
        const prev = this.ref.get(a.id)
        hit = last === a.price || (prev !== undefined && (prev - a.price) * (last - a.price) < 0)
        this.ref.set(a.id, last)
      }
      if (!hit) continue
      const done: PriceAlert = { ...a, firedAt: now, firedPrice: last }
      this.d.store.saveAlert(done)
      this.ref.delete(a.id)
      this.fire.forEach(cb => cb(done, last))
    }
  }
}

/** Views an alert must wait behind: anything asking for an answer, counting down, or listening. */
const BUSY = ['confirm', 'grace', 'panic', 'actions', 'handoff_review', 'decision', 'listening', 'thinking', 'tilt']

/** Fired alerts show on the lens (once it is free), land in the log, and reach the phone page. */
export function wireAlerts(session: Session, alerts: Alerts): () => void {
  const pending: string[] = []
  const free = () => !BUSY.includes(session.view.v)
  const flush = () => {
    if (!pending.length || !free()) return
    session.setChain('idle')
    session.show({ v: 'message', text: pending.shift()! })
  }
  alerts.onFire((a, price) => {
    session.note(`Alert: ${hitText(a)}, now ${fmtPrice(price)}`)
    pending.push(`Alert\n${hitText(a)}\nnow ${fmtPrice(price)}`)
    flush()
  })

  const prevIdle = session.onIdle
  session.onIdle = () => { prevIdle?.(); flush() }
  const timer = setInterval(flush, 1000)
  timer.unref?.()

  const prevMirror = session.mirrorExtra
  session.mirrorExtra = () => ({ ...prevMirror(), alerts: alerts.list() })

  session.onAlert = async spec => {
    const r = alerts.add(spec)
    session.setChain('idle')
    session.show({ v: 'message', text: 'alert' in r ? `Alert set\n${alertText(spec)}` : `No alert set: ${r.error}` })
  }
  return () => clearInterval(timer)
}

const AddBody = z.object({ symbol: z.string().regex(/^[A-Z0-9]+USDT$/), dir: z.enum(['above', 'below', 'touch']), price: z.number().positive() })
const RemoveBody = z.object({ id: z.string().min(1).max(64) })

export function alertRoutes(app: import('fastify').FastifyInstance, alerts: Alerts, onChange: () => void): void {
  app.post('/alerts/add', async (req, reply) => {
    const parsed = AddBody.safeParse(req.body)
    if (!parsed.success) return reply.code(400).send({ error: 'Pick a coin, above, below or touches, and a price above 0.' })
    const r = alerts.add(parsed.data)
    if ('error' in r) return reply.code(400).send({ error: r.error })
    onChange()
    return { ok: true }
  })
  app.post('/alerts/remove', async (req, reply) => {
    const parsed = RemoveBody.safeParse(req.body)
    if (!parsed.success) return reply.code(400).send({ error: 'Which alert?' })
    alerts.remove(parsed.data.id)
    onChange()
    return { ok: true }
  })
}
