import { coin, fmtPrice, type ArmedRule, type Decision, type View } from '@sidecar/shared'
import type { Session } from './session'
import type { Rules } from './rules'
import type { Decisions } from './decisions'
import type { Orders, SendResult } from './orders'
import type { BybitGateway } from './bybit/gateway'

export interface HandoffDeps { rules: Rules; decisions: Decisions; orders: Orders; gw: BybitGateway }

function describeHit(r: ArmedRule, price: number): string {
  const s = r.spec
  const c = coin(s.symbol)
  const now = `now ${fmtPrice(price)}`
  if (s.kind === 'close_below') return `${c} below ${fmtPrice(s.price)}, ${now}`
  if (s.kind === 'close_above') return `${c} above ${fmtPrice(s.price)}, ${now}`
  return `${c} hit ${fmtPrice(s.price)}, ${now}`
}

/** Connects away rules and rule decisions to the lens. */
export function wireHandoff(session: Session, d: HandoffDeps): void {
  const { rules, decisions, orders, gw } = d
  let wasAway = false

  session.away = () => rules.away()

  const showIfFree = () => {
    const cur = decisions.current()
    if (!cur || session.isBlocking()) return
    if (session.view.v === 'decision' && session.view.decision.id === cur.id) return
    session.setChain('confirm')
    session.show({ v: 'decision', decision: cur, queued: decisions.queued() })
  }
  session.onIdle = showIfFree

  session.handlers.handoff_review = i => {
    const v = session.view as Extract<View, { v: 'handoff_review' }>
    if (i === 'tap') {
      const armed = rules.arm(v.minutes, v.rules)
      wasAway = true
      session.setChain('filled')
      return session.show({ v: 'message', text: `Armed ${armed.length} rule${armed.length === 1 ? '' : 's'} for ${v.minutes}m.\nThey keep running while the app is closed.` })
    }
    if (i === 'up' || i === 'down' || i === 'double') {
      session.setChain('idle')
      return session.toDesk()
    }
  }

  session.handlers.decision = async i => {
    const v = session.view as Extract<View, { v: 'decision' }>
    if (i === 'tap') await decisions.resolve(v.decision.id, 'lens', 'do')
    else if (i === 'up' || i === 'down') await decisions.resolve(v.decision.id, 'lens', 'skip')
  }

  session.onBack = () => {
    const s = rules.disarmAll()
    wasAway = false
    const n = s.fired + s.waiting
    const text = `Welcome back. ${n} rule${n === 1 ? '' : 's'}: ${s.fired} fired, ${s.waiting} disarmed`
    session.note(text)
    if (session.isBlocking()) return // never cover a confirm or grace card
    session.setChain('idle')
    session.show({ v: 'message', text })
  }

  rules.onFire((rule, price) => void (async () => {
    const note = describeHit(rule, price)
    session.note(`Rule hit: ${note}`)
    if (rule.spec.kind === 'alert_at') {
      if (!session.isBlocking()) session.show({ v: 'message', text: `Alert: ${note}` })
      return
    }
    const fraction = rule.spec.kind === 'reduce_at' ? rule.spec.fraction : 1
    const prepared = await orders.prepare({ kind: 'reduce', symbol: rule.spec.symbol, fraction }, 'rule', await gw.positions())
    if ('error' in prepared) {
      session.note(`Rule could not act: ${prepared.error}`, false)
      if (!session.isBlocking()) session.show({ v: 'message', text: `Rule hit, nothing to do: ${prepared.error}` })
      return
    }
    decisions.create(rule, prepared.order, note)
  })())

  decisions.onChange((dec: Decision, res?: SendResult) => {
    session.pushMirror()
    if (dec.status === 'open') return showIfFree()
    const onScreen = session.view.v === 'decision' && session.view.decision.id === dec.id
    void session.refreshPositions().catch(() => {})
    if (!onScreen) return
    const next = decisions.current()
    if (next) return showIfFree()
    if (dec.status === 'skipped') {
      session.setChain('idle')
      return session.show({ v: 'message', text: 'Skipped. Nothing was sent.' })
    }
    const ok = !!res?.ok
    session.setChain(ok ? 'filled' : 'rejected')
    const title = !ok ? 'Not sent' : dec.status === 'timeout' ? 'Ran on timeout' : 'Filled'
    session.show({ v: 'result', ok, title, detail: ok ? `${res!.label}${res!.orderId ? `\norder ${res!.orderId.slice(0, 8)}` : ''}` : (res?.error ?? dec.note) })
  })

  // Away window end.
  const t = setInterval(() => {
    if (wasAway && !rules.away()) {
      wasAway = false
      session.pushMirror()
      if (!session.isBlocking()) session.show({ v: 'message', text: 'Away time is up. Your rules are off.' })
    }
  }, 5000)
  t.unref?.()
}
