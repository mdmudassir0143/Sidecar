import { coin, fmtQty, type PendingOrder, type View } from '@sidecar/shared'
import type { BybitGateway } from './bybit/gateway'
import type { Orders } from './orders'
import type { Session } from './session'

export interface PanicResult { closed: { symbol: string; ok: boolean; orderId: string | null; error: string | null }[]; error?: string }

/** Closes everything: cancels open orders, then a reduce-only market close per position. Ignores caps and the tilt lock. */
export class Panic {
  constructor(private d: { gw: BybitGateway; orders: Orders }) {}

  async preview(): Promise<{ count: number; pnl: number }> {
    const ps = await this.d.gw.positions().catch(() => [])
    return { count: ps.length, pnl: Math.round(ps.reduce((s, p) => s + p.unrealisedPnl, 0) * 100) / 100 }
  }

  async run(origin: PendingOrder['origin'] = 'panic'): Promise<PanicResult> {
    await this.d.gw.cancelAll().catch(() => {})
    const closed: PanicResult['closed'] = []
    let positions
    try {
      positions = await this.d.gw.positions()
    } catch (e) {
      return { closed, error: (e as Error).message || 'Could not read positions' }
    }
    for (const p of positions) {
      const side = p.side === 'Buy' ? 'Sell' : 'Buy'
      const order: PendingOrder = {
        id: `panic-${p.symbol}`, action: 'market', symbol: p.symbol, side, qty: p.size, price: null, reduceOnly: true,
        notionalUsd: p.size * p.markPrice, label: `${side.toUpperCase()} ${fmtQty(p.size)} ${coin(p.symbol)}`, origin, draft: false,
      }
      const r = await this.d.orders.send(order)
      closed.push({ symbol: p.symbol, ok: r.ok, orderId: r.orderId, error: r.error })
    }
    return { closed }
  }

  /** For Telegram: the same 3 s grace (cancellable), then a one-line summary. `done` resolves null if cancelled. */
  runWithGrace(origin: 'telegram'): { cancel(): boolean; done: Promise<string | null> } {
    let resolve!: (v: string | null) => void
    const done = new Promise<string | null>(r => (resolve = r))
    const g = this.d.orders.grace(async () => resolve(summary(await this.run(origin))))
    return {
      done,
      cancel: () => {
        if (!g.cancel()) return false
        resolve(null)
        return true
      },
    }
  }
}

export function summary(r: PanicResult): string {
  const ok = r.closed.filter(c => c.ok).length
  if (r.error) return `Flatten failed: ${r.error}. Check positions on Bybit.`
  if (r.closed.length === 0) return 'Nothing to flatten.'
  const failed = r.closed.filter(c => !c.ok).map(c => `${coin(c.symbol)}: ${c.error}`)
  return `Flattened ${ok} of ${r.closed.length} position${r.closed.length === 1 ? '' : 's'} (testnet).${failed.length ? `\nFailed: ${failed.join('; ')}` : ''}`
}

const NO_PANIC_ON: View['v'][] = ['confirm', 'grace', 'decision']

export function wirePanic(session: Session, panic: Panic): void {
  session.onDouble = async () => {
    if (NO_PANIC_ON.includes(session.view.v)) return
    const p = await panic.preview()
    if (p.count === 0) return session.show({ v: 'message', text: 'No open positions to flatten.' })
    session.show({ v: 'panic', count: p.count, pnl: p.pnl })
  }

  session.handlers.panic = i => {
    if (i === 'up' || i === 'down') return session.toDesk()
    if (i !== 'tap') return
    session.startTask('FLATTEN ALL', async () => {
      const r = await panic.run()
      const ok = r.closed.every(c => c.ok)
      session.setChain(ok ? 'filled' : 'rejected')
      const lines = r.closed.map(c => `${c.ok ? 'closed' : 'failed'} ${coin(c.symbol)}${c.ok ? '' : `: ${c.error}`}`)
      session.show({ v: 'result', ok, title: summary(r).split('\n')[0].replace(' (testnet).', ''), detail: lines.slice(0, 5).join('\n') })
      void session.refreshPositions().catch(() => {})
    })
  }
}
