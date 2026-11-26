import type { ClientMsg, InputKind, InputSource } from '@sidecar/shared'

// OsEventTypeList values (SDK 0.0.16). CLICK (0) arrives as a missing eventType.
const CLICK = 0, SCROLL_TOP = 1, SCROLL_BOTTOM = 2, DOUBLE = 3, LONG = 9, LONG_RELEASE = 10

interface Envelope { eventType?: number; eventSource?: number; currentSelectItemIndex?: number }
export interface HubEventLike {
  sysEvent?: Envelope
  textEvent?: Envelope
  listEvent?: Envelope
  audioEvent?: unknown
}

const SOURCES: Record<number, InputSource> = { 1: 'glasses_r', 2: 'ring', 3: 'glasses_l' }

function kindOf(type: number): InputKind | null {
  switch (type) {
    case CLICK: return 'tap'
    case DOUBLE: return 'double'
    case SCROLL_TOP: return 'up'
    case SCROLL_BOTTOM: return 'down'
    case LONG: return 'hold_start'
    case LONG_RELEASE: return 'hold_end'
    default: return null // lifecycle, IMU, etc.
  }
}

/** Translates one SDK event into an input message. The missing-eventType ⇒ tap rule applies only inside an envelope that exists. */
export function eventToInput(e: HubEventLike): Extract<ClientMsg, { t: 'input' }> | null {
  const env = e.sysEvent ?? e.listEvent ?? e.textEvent
  if (!env) return null
  const input = kindOf(env.eventType ?? CLICK)
  if (!input) return null
  const msg: Extract<ClientMsg, { t: 'input' }> = { t: 'input', input, source: SOURCES[env.eventSource ?? 0] ?? 'unknown' }
  if (e.listEvent && input === 'tap' && typeof e.listEvent.currentSelectItemIndex === 'number') msg.index = e.listEvent.currentSelectItemIndex
  return msg
}
