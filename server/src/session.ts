import { z } from 'zod'
import { actionItems, coin, renderScreen, type ChainStep, type InputKind, type MirrorData, type OpenOrder, type Position, type ScreenModel, type ServerMsg, type View } from '@sidecar/shared'
import type { BybitGateway } from './bybit/gateway'
import type { PriceBook } from './market'
import type { Store } from './store'
import type { Orders, SendResult } from './orders'
import type { Client } from './http'

export interface SessionDeps {
  gw: BybitGateway
  book: PriceBook
  store: Store
  clock: () => number
  orders: Orders
  /** Spot exchange: the lens offers only spot trading (sell half / sell all, no stops). */
  spot?: boolean
}

type ViewHandler = (i: InputKind) => void | Promise<void>

const AUTO_RETURN_MS = 4000

/** Owns what the lens shows and what each input does. The server is the source of truth. */
export class Session {
  view: View = { v: 'desk', index: 0 }
  positions: Position[] = []
  private open: OpenOrder[] = []
  chain: ChainStep = 'idle'
  /** Increments whenever a new card is shown; inputs echo it so a tap never lands on a card the user didn't see. */
  seq = 0
  /** Extension points used by later modules. */
  handlers: Partial<Record<View['v'], ViewHandler>> = {}
  onHold?: (phase: 'start' | 'end') => void
  onPcm?: (b: Buffer) => void
  onDouble?: () => void
  /** "I'm back": disarm handoff rules (Task 12). */
  onBack?: () => void
  /** Tilt lock end time, if locked (Task 15). */
  lockedUntil?: () => number | null
  away: () => { until: number; armed: number } | null = () => null
  mirrorExtra: () => Partial<MirrorData> = () => ({})
  /** Called whenever a view that may hide a waiting decision closes. */
  onIdle?: () => void
  /** Sets a price alert from a spoken command (wired by wireAlerts). */
  onAlert?: (spec: { symbol: string; dir: 'above' | 'below' | 'touch'; price: number }) => Promise<void>

  private clients = new Set<Client>()
  private holder: Client | null = null
  private grace: { cancel(): boolean } | null = null
  private autoReturn: ReturnType<typeof setTimeout> | null = null
  private ticker: ReturnType<typeof setInterval> | null = null
  private lastRender = 0

  constructor(private d: SessionDeps) {
    d.book.onTick(() => {
      if (this.view.v === 'desk' && d.clock() - this.lastRender >= 500) this.render()
    })
  }

  start(): void {
    const poll = setInterval(() => void this.refreshPositions().catch(() => {}), 3000)
    poll.unref?.()
  }

  attach(c: Client): void {
    c.onHello(() => {
      this.clients.add(c)
      c.send({ t: 'screen', screen: this.screen(), seq: this.seq })
      c.send({ t: 'mirror', data: this.mirror() })
    })
    c.onInput(i => {
      if (i.input === 'hold_start') this.holder = c
      void this.input(i.input, i.index, i.seq)
    })
    // Only the client holding push-to-talk may feed audio (the glasses mic must not mix into a phone/desktop hold).
    c.onPcm(b => {
      if (this.holder === c) this.onPcm?.(b)
    })
    c.onClose(() => this.clients.delete(c))
  }

  broadcast(m: ServerMsg, only?: 'lens' | 'mirror'): void {
    for (const c of this.clients) if (!only || c.kind === only) c.send(m)
  }

  /** Sends to the client currently holding push-to-talk. */
  toHolder(m: ServerMsg): void {
    this.holder?.send(m)
  }

  async refreshPositions(): Promise<void> {
    const [positions, open] = await Promise.all([this.d.gw.positions(), this.d.gw.openOrders().catch(() => null)])
    this.positions = positions
    if (open) this.open = open // a failed fetch keeps the last list rather than showing none
    if (this.view.v === 'desk' && this.view.index > this.positions.length) this.view = { v: 'desk', index: 0 }
    if (this.view.v === 'desk') this.render()
    else this.pushMirror()
  }

  ctx() {
    const now = this.d.clock()
    return { now, positions: this.positions, prices: this.d.book.snapshot(now), away: this.away(), testnet: true as const, spot: this.d.spot ?? false }
  }

  screen(): ScreenModel {
    return renderScreen(this.view, this.ctx())
  }

  mirror(): MirrorData {
    return {
      positions: this.positions,
      rules: this.d.store.sessionRules(),
      log: this.d.store.recentLog(20),
      openOrders: this.open,
      tilt: { score: 0, lockedUntil: null, history: [] },
      chain: this.chain,
      connected: { bybit: true, telegram: false },
      mode: 'testnet',
      ...this.mirrorExtra(),
    }
  }

  setChain(step: ChainStep): void {
    this.chain = step
    this.pushMirror()
  }

  /** Cancels one resting order (from the phone page), logs it and refreshes the list. */
  async cancelOrder(symbol: string, id: string): Promise<{ ok: boolean; error: string | null }> {
    const r = await this.d.gw.cancelOrder(symbol, id).catch(e => ({ ok: false, orderId: id, error: (e as Error).message }))
    const c = coin(symbol)
    this.d.store.log({ at: this.d.clock(), origin: 'tap', text: r.ok ? `CANCEL ${c} order ${id}` : `CANCEL ${c} order ${id} failed: ${r.error}`, orderId: id, ok: r.ok })
    await this.refreshPositions().catch(() => this.pushMirror())
    return { ok: r.ok, error: r.ok ? null : r.error }
  }

  pushMirror(): void {
    this.broadcast({ t: 'mirror', data: this.mirror() })
  }

  render(): void {
    this.lastRender = this.d.clock()
    this.broadcast({ t: 'screen', screen: this.screen(), seq: this.seq })
    this.pushMirror()
  }

  show(v: View): void {
    const wasBlocking = this.isBlocking()
    if (this.autoReturn) clearTimeout(this.autoReturn)
    this.autoReturn = null
    if (this.ticker) clearInterval(this.ticker)
    this.ticker = null
    this.view = v
    this.seq++
    if (v.v === 'result' || v.v === 'message') {
      this.autoReturn = setTimeout(() => {
        if (this.view === v) this.toDesk()
      }, AUTO_RETURN_MS)
    }
    if (v.v === 'grace' || v.v === 'decision' || v.v === 'tilt' || v.v === 'listening') {
      // Countdowns redraw once a second.
      this.ticker = setInterval(() => this.view === v && this.render(), 1000)
    }
    this.render()
    if (wasBlocking && !this.isBlocking()) this.onIdle?.()
  }

  /** Views a rule decision must not interrupt. */
  isBlocking(): boolean {
    return ['confirm', 'grace', 'panic', 'actions', 'handoff_review'].includes(this.view.v)
  }

  /** Writes a system line to the activity log and refreshes the mirror. */
  note(text: string, ok = true): void {
    this.d.store.log({ at: this.d.clock(), origin: 'system', text, orderId: null, ok })
    this.pushMirror()
  }

  toDesk(): void {
    this.show({ v: 'desk', index: 0 })
  }

  exitLens(): void {
    this.broadcast({ t: 'screen', screen: { layout: 'exit', boxes: [] }, seq: this.seq }, 'lens')
  }

  async input(i: InputKind, index?: number, seq?: number): Promise<void> {
    try {
      await this.inputUnsafe(i, index, seq)
    } catch (e) {
      console.error('[input]', (e as Error).message)
      this.show({ v: 'message', text: `Something went wrong: ${(e as Error).message}`.slice(0, 200) })
    }
  }

  private async inputUnsafe(i: InputKind, index?: number, seq?: number): Promise<void> {
    // A gesture made on an older card is dropped (holding to talk is never stale).
    if (seq !== undefined && seq !== this.seq && i !== 'hold_start' && i !== 'hold_end') return
    if (i === 'hold_start' || i === 'hold_end') {
      this.onHold?.(i === 'hold_start' ? 'start' : 'end')
      return
    }
    const custom = this.handlers[this.view.v]
    if (custom) return custom(i)
    const v = this.view
    switch (v.v) {
      case 'desk': {
        if (i === 'double') return this.onDouble?.()
        const n = this.positions.length
        if (n === 0) return
        const total = n + 1
        if (i === 'down') return this.show({ v: 'desk', index: (v.index + 1) % total })
        if (i === 'up') return this.show({ v: 'desk', index: (v.index - 1 + total) % total })
        if (i === 'tap') {
          if (v.index >= n) return this.exitLens()
          return this.show({ v: 'actions', symbol: this.positions[v.index].symbol, sel: 0 })
        }
        return
      }
      case 'actions': {
        const ACTIONS = actionItems(this.d.spot)
        if (i === 'down') return this.show({ ...v, sel: (v.sel + 1) % ACTIONS.length })
        if (i === 'up') return this.show({ ...v, sel: (v.sel - 1 + ACTIONS.length) % ACTIONS.length })
        if (i === 'double') return this.toDesk()
        if (i !== 'tap') return
        const pick = ACTIONS[index ?? v.sel] ?? 'Back'
        if (pick === 'Back') return this.toDesk()
        const intent =
          pick === 'Trim half' || pick === 'Sell half' ? { kind: 'reduce' as const, symbol: v.symbol, fraction: 0.5 }
          : pick === 'Close' || pick === 'Sell all' ? { kind: 'reduce' as const, symbol: v.symbol, fraction: 1 }
          : { kind: 'set_stop' as const, symbol: v.symbol, price: 'breakeven' as const }
        return this.prepareAndConfirm(intent, 'tap')
      }
      case 'confirm':
        if (i === 'tap') return this.startGrace(v.order)
        if (i === 'up' || i === 'down') return this.toDesk()
        return
      case 'grace':
        if (i === 'tap') this.cancelGrace()
        return
      case 'result':
      case 'message':
      case 'thinking':
        if (i === 'tap' || i === 'up' || i === 'down') return this.toDesk()
        return
      default:
        if (i === 'up' || i === 'down') return this.toDesk()
    }
  }

  async prepareAndConfirm(intent: Parameters<Orders['prepare']>[0], origin: Parameters<Orders['prepare']>[1], draft = false): Promise<void> {
    const r = await this.d.orders.prepare(intent, origin, this.positions)
    if ('error' in r) {
      this.setChain('rejected')
      const until = this.lockedUntil?.()
      if (until && r.error.startsWith('Tilt lock')) return this.show({ v: 'tilt', until })
      return this.show({ v: 'message', text: r.error })
    }
    this.setChain('confirm')
    this.show({ v: 'confirm', order: { ...r.order, draft } })
  }

  /** Cancels a pending grace window. True if something was cancelled (nothing was sent). */
  cancelGrace(): boolean {
    if (!this.grace?.cancel()) return false
    this.grace = null
    this.setChain('idle')
    this.show({ v: 'message', text: 'Cancelled. Nothing was sent.' })
    return true
  }

  startGrace(order: Extract<View, { v: 'confirm' }>['order']): void {
    if (this.grace) return // one grace window at a time
    const g = this.d.orders.startGrace(order, res => this.afterSend(res))
    this.grace = g
    this.show({ v: 'grace', order, endsAt: g.endsAt })
  }

  /** Grace window for a non-order action (flatten): `label` is shown, `fn` runs unless the user taps to cancel. */
  startTask(label: string, fn: () => Promise<void>): void {
    if (this.grace) return // one grace window at a time
    const order = { id: 'task', action: 'market' as const, symbol: '', side: 'Sell' as const, qty: 0, price: null, reduceOnly: true, notionalUsd: 0, label, origin: 'panic' as const, draft: false }
    const g = this.d.orders.grace(async () => {
      this.grace = null
      await fn()
    })
    this.grace = g
    this.show({ v: 'grace', order, endsAt: g.endsAt })
  }

  afterSend(res: SendResult): void {
    this.grace = null
    this.setChain(res.ok ? 'filled' : 'rejected')
    const detail = res.ok ? `${res.label}${res.orderId ? `\norder ${res.orderId.slice(0, 8)}` : ''}` : (res.error ?? 'Rejected')
    this.show({ v: 'result', ok: res.ok, title: res.ok ? (res.order.action === 'market' ? 'Filled' : res.order.action === 'limit' ? 'Placed' : 'Done') : 'Not sent', detail })
    void this.refreshPositions().catch(() => {})
  }
}

const CancelBody = z.object({ symbol: z.string().regex(/^[A-Z0-9]+USDT$/), id: z.string().min(1).max(64) })

/** The phone page cancels a resting order here. */
export function orderRoutes(app: import('fastify').FastifyInstance, session: Pick<Session, 'cancelOrder'>): void {
  app.post('/orders/cancel', async (req, reply) => {
    const parsed = CancelBody.safeParse(req.body)
    if (!parsed.success) return reply.code(400).send({ error: 'Name the pair and the order id.' })
    const r = await session.cancelOrder(parsed.data.symbol, parsed.data.id)
    return r.ok ? r : reply.code(502).send({ error: r.error ?? 'Cancel failed' })
  })
}
