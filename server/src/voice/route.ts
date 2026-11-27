import type { ParseResult } from '@sidecar/shared'
import type { Session } from '../session'
import { RETRY } from './capture'

/** Turns a parsed utterance into the next screen. Nothing here sends an order. */
export async function routeParse(session: Session, r: ParseResult): Promise<void> {
  const i = r.intent
  if (!i) {
    if (session.view.v === 'tilt') return // the tilt card from this same utterance stays
    session.setChain('idle')
    return session.show({ v: 'message', text: RETRY })
  }
  switch (i.kind) {
    case 'open':
    case 'limit':
    case 'reduce':
    case 'set_stop':
    case 'transfer':
      return session.prepareAndConfirm(i, 'voice', r.source === 'llm')
    case 'alert':
      return session.onAlert ? session.onAlert(i) : session.show({ v: 'message', text: 'Alerts are not set up on this server' })
    case 'handoff':
      session.setChain('confirm')
      return session.show({ v: 'handoff_review', minutes: i.minutes, rules: i.rules })
    case 'flatten':
      return session.onDouble?.()
    case 'back':
      return session.onBack ? session.onBack() : session.toDesk()
    case 'cancel':
      if (session.cancelGrace()) return
      session.setChain('idle')
      return session.toDesk()
    case 'status':
      session.setChain('idle')
      return session.toDesk()
  }
}
