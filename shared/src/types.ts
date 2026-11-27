import { z } from 'zod'

export type Symbol = string // e.g. 'ETHUSDT'
export type Side = 'Buy' | 'Sell'

export interface Position {
  symbol: Symbol
  side: Side
  size: number
  avgPrice: number
  markPrice: number
  unrealisedPnl: number
  stopLoss: number | null
  liqPrice: number | null
  /** Spot only: coins held in open orders, not counted in `size`. */
  locked?: number
}

export type AlertDir = 'above' | 'below' | 'touch'

/** A price alert: a note on the lens when a coin crosses a level. Never sends an order. */
export interface PriceAlert {
  id: string
  symbol: Symbol
  dir: AlertDir
  price: number
  createdAt: number
  firedAt: number | null
  firedPrice?: number
}

/** An order resting on the exchange (a limit waiting for its price). */
export interface OpenOrder {
  id: string
  symbol: Symbol
  side: Side
  type: string
  price: number
  qty: number
  filled: number
  createdAt: number
}

export type RuleSpec =
  | { kind: 'close_below' | 'close_above'; symbol: Symbol; price: number }
  | { kind: 'reduce_at'; symbol: Symbol; price: number; fraction: number }
  | { kind: 'alert_at'; symbol: Symbol; price: number }

export type Intent =
  | { kind: 'open'; symbol: Symbol; side: Side; qty?: number; usd?: number }
  /** Rests on the book at `price` until filled or cancelled (GTC). */
  | { kind: 'limit'; symbol: Symbol; side: Side; price: number; qty?: number; usd?: number }
  | { kind: 'reduce'; symbol: Symbol; fraction: number } // 1 = close
  | { kind: 'set_stop'; symbol: Symbol; price: number | 'breakeven' }
  | { kind: 'handoff'; minutes: number; rules: RuleSpec[] }
  | { kind: 'transfer'; usd: number }
  | { kind: 'alert'; symbol: Symbol; dir: AlertDir; price: number }
  | { kind: 'flatten' }
  | { kind: 'cancel' }
  | { kind: 'status' }
  | { kind: 'back' }

export interface ParseResult {
  text: string
  intent: Intent | null
  source: 'grammar' | 'llm' | 'none'
}

export type OrderOrigin = 'tap' | 'voice' | 'rule' | 'telegram' | 'panic'

export interface PendingOrder {
  id: string
  action: 'market' | 'limit' | 'stop' | 'transfer'
  symbol: Symbol
  side: Side
  qty: number
  price: number | null
  reduceOnly: boolean
  notionalUsd: number
  label: string
  origin: OrderOrigin
  draft: boolean
}

export interface Decision {
  id: string
  ruleId: string
  order: PendingOrder
  createdAt: number
  deadline: number
  status: 'open' | 'done' | 'skipped' | 'timeout' | 'failed'
  closedBy: 'lens' | 'telegram' | 'timeout' | null
  note: string
}

export interface ArmedRule {
  id: string
  spec: RuleSpec
  armedAt: number
  expiresAt: number
  firedAt: number | null
}

export type ChainStep = 'idle' | 'hear' | 'parse' | 'confirm' | 'filled' | 'rejected'

export interface LogEntry {
  at: number
  origin: OrderOrigin | 'system'
  text: string
  orderId: string | null
  ok: boolean
}

export type View =
  | { v: 'desk'; index: number }
  | { v: 'actions'; symbol: Symbol; sel: number }
  | { v: 'confirm'; order: PendingOrder }
  | { v: 'grace'; order: PendingOrder; endsAt: number }
  | { v: 'result'; ok: boolean; title: string; detail: string }
  | { v: 'listening'; startedAt: number }
  | { v: 'thinking'; text: string }
  | { v: 'handoff_review'; minutes: number; rules: RuleSpec[] }
  | { v: 'decision'; decision: Decision; queued: number }
  | { v: 'tilt'; until: number }
  | { v: 'panic'; count: number; pnl: number }
  | { v: 'message'; text: string }

export interface RenderCtx {
  now: number
  positions: Position[]
  prices: Record<Symbol, number>
  away: { until: number; armed: number } | null
  testnet: true
  /** Spot exchange (Binance spot testnet): coins held, no shorts, stops or liquidation, so the lens shows none. */
  spot?: boolean
}

interface BoxBase {
  id: number
  name: string
  x: number
  y: number
  w: number
  h: number
  border: number
  borderColor: number
  radius: number
  padding: number
  capture: boolean
}
export interface TextBox extends BoxBase { kind: 'text'; content: string }
export interface ListBox extends BoxBase { kind: 'list'; items: string[] }
/** Same `layout` string ⇒ same box geometry, names and kinds. */
export interface ScreenModel { layout: string; boxes: (TextBox | ListBox)[] }

export type InputKind = 'tap' | 'double' | 'up' | 'down' | 'hold_start' | 'hold_end'
export type InputSource = 'glasses_l' | 'glasses_r' | 'ring' | 'mirror' | 'unknown'
export type ClientMsg =
  | { t: 'hello'; client: 'lens' | 'mirror' }
  | { t: 'input'; input: InputKind; source: InputSource; index?: number; seq?: number }

export interface MirrorData {
  positions: Position[]
  rules: ArmedRule[]
  log: LogEntry[]
  tilt: { score: number; lockedUntil: number | null; history: number[] }
  chain: ChainStep
  connected: { bybit: boolean; telegram: boolean }
  mode: 'testnet' | 'paper'
  /** Where orders go, e.g. "Binance spot testnet". */
  venue?: string
  /** Spot exchange: holdings, not long/short positions. */
  spot?: boolean
  /** Orders resting on the exchange, newest first. */
  openOrders?: OpenOrder[]
  /** Price alerts, waiting and fired, newest first. */
  alerts?: PriceAlert[]
}

export type ServerMsg =
  | { t: 'screen'; screen: ScreenModel; seq: number }
  | { t: 'mirror'; data: MirrorData }
  | { t: 'mic'; on: boolean }
// PCM travels as binary WS frames between hold_start and hold_end.

const clientMsgSchema = z.discriminatedUnion('t', [
  z.object({ t: z.literal('hello'), client: z.enum(['lens', 'mirror']) }),
  z.object({
    t: z.literal('input'),
    input: z.enum(['tap', 'double', 'up', 'down', 'hold_start', 'hold_end']),
    source: z.enum(['glasses_l', 'glasses_r', 'ring', 'mirror', 'unknown']),
    index: z.number().int().min(0).optional(),
    seq: z.number().int().min(0).optional(),
  }),
])

export function parseClientMsg(raw: string): ClientMsg | null {
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return null
  }
  const r = clientMsgSchema.safeParse(data)
  return r.success ? r.data : null
}
