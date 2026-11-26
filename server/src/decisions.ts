import { randomUUID } from 'node:crypto'
import type { ArmedRule, Decision, PendingOrder } from '@sidecar/shared'
import type { Store } from './store'
import type { Orders, SendResult } from './orders'

export interface DecisionsDeps { store: Store; orders: Orders; clock: () => number; timeoutMs: number }
type ChangeCb = (d: Decision, result?: SendResult) => void

/** Rule triggers waiting for a yes/no. The countdown starts at creation; the armed action runs on timeout. */
export class Decisions {
  private cbs: ChangeCb[] = []
  private timers = new Map<string, ReturnType<typeof setTimeout>>()

  constructor(private d: DecisionsDeps) {}

  onChange(cb: ChangeCb): void {
    this.cbs.push(cb)
  }

  create(rule: ArmedRule, order: PendingOrder, note: string): Decision {
    const now = this.d.clock()
    const dec: Decision = { id: randomUUID(), ruleId: rule.id, order, createdAt: now, deadline: now + this.d.timeoutMs, status: 'open', closedBy: null, note }
    this.d.store.saveDecision(dec)
    this.arm(dec.id, this.d.timeoutMs)
    this.emit(dec)
    return dec
  }

  private arm(id: string, ms: number): void {
    this.timers.set(id, setTimeout(() => {
      this.close(id, 'timeout', 'timeout').catch(e => console.error('[decision]', (e as Error).message))
    }, Math.max(0, ms)))
  }

  /** After a restart: re-arm decisions still in time; expire the ones whose deadline passed while offline. */
  recover(): void {
    const now = this.d.clock()
    for (const d of this.d.store.openDecisions()) {
      if (d.deadline > now) {
        this.arm(d.id, d.deadline - now)
      } else if (this.d.store.closeDecision(d.id, 'skipped', 'timeout', 'Expired: the server was offline at the deadline')) {
        this.emit(this.d.store.getDecision(d.id)!)
      }
    }
  }

  /** First answer wins. Returns false if the decision was already closed. */
  resolve(id: string, by: 'lens' | 'telegram', action: 'do' | 'skip'): Promise<boolean> {
    return this.close(id, action === 'do' ? 'done' : 'skipped', by)
  }

  current(): Decision | null {
    return this.d.store.openDecisions()[0] ?? null
  }

  queued(): number {
    return Math.max(0, this.d.store.openDecisions().length - 1)
  }

  get(id: string): Decision | null {
    return this.d.store.getDecision(id)
  }

  private async close(id: string, status: 'done' | 'skipped' | 'timeout', by: Decision['closedBy']): Promise<boolean> {
    if (!this.d.store.closeDecision(id, status, by, '')) return false
    clearTimeout(this.timers.get(id))
    this.timers.delete(id)
    let dec = this.d.store.getDecision(id)!
    if (status === 'skipped') {
      this.emit(dec)
      return true
    }
    let result: SendResult
    try {
      result = await this.d.orders.send(dec.order)
    } catch (e) {
      result = { ok: false, orderId: null, error: (e as Error).message || 'send failed', label: dec.order.label, order: dec.order }
    }
    if (!result.ok) {
      dec = { ...dec, status: 'failed', note: result.error ?? 'rejected' }
      this.d.store.saveDecision(dec)
    }
    this.emit(dec, result)
    return true
  }

  private emit(d: Decision, r?: SendResult): void {
    this.cbs.forEach(cb => cb(d, r))
  }
}
