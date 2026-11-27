import { Bot, InlineKeyboard } from 'grammy'
import { coin, fmtUsd, fmtQty, type Decision, type Position } from '@sidecar/shared'
import type { Store } from './store'
import type { Decisions } from './decisions'
import type { Session } from './session'
import type { Orders } from './orders'
import type { Rules } from './rules'
import type { PlaceResult } from './bybit/gateway'

const usd = (n: number) => {
  const dp = n >= 1000 ? 0 : 2
  return `$${n.toLocaleString('en-US', { maximumFractionDigits: dp, minimumFractionDigits: dp })}`
}

export function decisionText(d: Decision): string {
  const secs = Math.round((d.deadline - d.createdAt) / 1000)
  return `Rule hit: ${d.note}\n${d.order.label}, about ${usd(d.order.notionalUsd)} (testnet)\nRuns in ${secs}s unless you skip.`
}

export function outcomeText(d: Decision, r?: PlaceResult & { label: string }): string {
  if (d.status === 'skipped') return `Skipped${d.closedBy === 'lens' ? ' on the glasses' : ''}. Nothing was sent.`
  if (!r?.ok) return `Not sent: ${r?.error ?? d.note}`
  const order = r.orderId ? ` Order ${r.orderId.slice(0, 8)}` : ''
  return `${d.status === 'timeout' ? 'Ran on timeout' : 'Done'}: ${r.label}.${order}`
}

export function statusText(
  positions: Position[],
  away: { until: number; armed: number } | null,
  now: number,
  tilt?: { score: number; lockedUntil: number | null },
  spot = false,
): string {
  // Spot holds coins: say how much and what it is worth. Futures: side, size and P&L.
  const lines = positions.length
    ? positions.map(p => spot
      ? `${coin(p.symbol)} ${fmtQty(p.size)} held  ${usd(p.size * p.markPrice)}`
      : `${coin(p.symbol)} ${p.side === 'Buy' ? 'long' : 'short'} ${fmtQty(p.size)}  ${fmtUsd(p.unrealisedPnl)}`)
    : ['No open positions']
  lines.push(away ? `Away ${Math.ceil((away.until - now) / 60_000)}m, ${away.armed} rule${away.armed === 1 ? '' : 's'} armed` : 'At desk, no rules armed')
  if (tilt) {
    lines.push(tilt.lockedUntil && tilt.lockedUntil > now ? `Tilt lock: ${Math.ceil((tilt.lockedUntil - now) / 60_000)}m left` : `Tilt score ${Math.round(tilt.score)}`)
  }
  return lines.join('\n')
}

export type Callback = { kind: 'decision'; id: string; action: 'do' | 'skip' } | { kind: 'flatten'; issuedAt: number } | { kind: 'flatten_cancel' }

const FLATTEN_BUTTON_MS = 60_000

/** Flatten buttons carry their issue time: they expire after a minute and work once. */
export function flattenButton(now: number): string {
  return `p:go:${now.toString(36)}`
}

export function flattenButtonValid(data: string, now: number, used: Set<string>): boolean {
  const cb = parseCallback(data)
  if (cb?.kind !== 'flatten' || used.has(data) || now - cb.issuedAt > FLATTEN_BUTTON_MS || cb.issuedAt > now) return false
  used.add(data)
  return true
}

export function parseCallback(data: string): Callback | null {
  const m = data.match(/^d:([\w-]+):(do|skip)$/)
  if (m) return { kind: 'decision', id: m[1], action: m[2] as 'do' | 'skip' }
  const f = data.match(/^p:go:([0-9a-z]+)$/)
  if (f) return { kind: 'flatten', issuedAt: parseInt(f[1], 36) }
  if (data === 'p:x') return { kind: 'flatten_cancel' }
  return null
}

/** The first chat to /start becomes the only chat this server talks to. */
export function pairChat(store: Store, chatId: number): boolean {
  const cur = store.getSetting('telegram_chat')
  if (!cur) {
    store.setSetting('telegram_chat', String(chatId))
    return true
  }
  return cur === String(chatId)
}

export interface PanicLike {
  preview(): Promise<{ count: number; pnl: number }>
  runWithGrace(origin: 'telegram'): { cancel(): boolean; done: Promise<string | null> }
}

export interface TelegramDeps {
  token: string
  store: Store
  decisions: Decisions
  session: Session
  orders: Orders
  rules: Rules
  panic?: PanicLike
  tilt?: () => { score: number; lockedUntil: number | null }
  /** Spot exchange: /status shows holdings, not long/short and P&L. */
  spot?: boolean
}

export interface TelegramHandle {
  notify(text: string): Promise<void>
  stop(): void
  connected(): boolean
}

/** Telegram backup channel: decision buttons, fills, alerts, /status, /flatten, /back. Long polling, no public URL. */
export function startTelegram(d: TelegramDeps): TelegramHandle {
  const bot = new Bot(d.token)
  const chat = () => {
    const c = d.store.getSetting('telegram_chat')
    return c ? Number(c) : null
  }
  const messageIds = new Map<string, number>() // decision id → telegram message id
  const usedButtons = new Set<string>()
  let flattenRun: { cancel(): boolean; done: Promise<string | null> } | null = null
  let running = false

  const send = async (text: string, extra?: Parameters<typeof bot.api.sendMessage>[2]) => {
    const c = chat()
    if (!c) return undefined
    try {
      return await bot.api.sendMessage(c, text, extra)
    } catch (e) {
      console.error('[telegram]', (e as Error).message)
      return undefined
    }
  }

  bot.use(async (ctx, next) => {
    if (!ctx.chat) return
    if (ctx.message?.text?.startsWith('/start')) {
      const ok = pairChat(d.store, ctx.chat.id)
      await ctx.reply(ok
        ? 'Sidecar is paired with this chat. Rule hits, fills and alerts will come here.\nCommands: /status /flatten /back'
        : 'This Sidecar is paired with another chat.')
      d.session.pushMirror()
      return
    }
    if (String(ctx.chat.id) !== d.store.getSetting('telegram_chat')) {
      await ctx.reply('This Sidecar is paired with another chat.')
      return
    }
    await next()
  })

  bot.command('status', ctx => ctx.reply(statusText(d.session.positions, d.rules.away(), Date.now(), d.tilt?.(), d.spot)))

  bot.command('back', async ctx => {
    d.session.onBack?.()
    await ctx.reply('Rules disarmed. Welcome back.')
  })

  bot.command('flatten', async ctx => {
    if (!d.panic) return ctx.reply('Flatten is not available.')
    const p = await d.panic.preview()
    if (p.count === 0) return ctx.reply('No open positions.')
    await ctx.reply(
      `Flatten all? ${p.count} position${p.count === 1 ? '' : 's'}, ${fmtUsd(p.pnl)} (testnet).\nNothing is sent until you press the button.`,
      { reply_markup: new InlineKeyboard().text('Flatten all', flattenButton(Date.now())) },
    )
  })

  bot.on('callback_query:data', async ctx => {
    const cb = parseCallback(ctx.callbackQuery.data)
    if (!cb) return ctx.answerCallbackQuery()
    if (cb.kind === 'decision') {
      const won = await d.decisions.resolve(cb.id, 'telegram', cb.action)
      await ctx.answerCallbackQuery({ text: won ? (cb.action === 'do' ? 'Sending' : 'Skipped') : 'Already decided' })
      return
    }
    if (!d.panic) return ctx.answerCallbackQuery({ text: 'Flatten is not available.' })
    if (cb.kind === 'flatten_cancel') {
      const cancelled = flattenRun?.cancel() ?? false
      flattenRun = null
      await ctx.answerCallbackQuery({ text: cancelled ? 'Cancelled' : 'Too late to cancel' })
      if (cancelled) await ctx.editMessageText('Flatten cancelled. Nothing was sent.').catch(() => {})
      return
    }
    if (flattenRun || !flattenButtonValid(ctx.callbackQuery.data, Date.now(), usedButtons)) {
      await ctx.answerCallbackQuery({ text: flattenRun ? 'A flatten is already running' : 'This button expired. Send /flatten again.' })
      await ctx.editMessageReplyMarkup({ reply_markup: undefined }).catch(() => {})
      return
    }
    await ctx.answerCallbackQuery({ text: 'Flattening in 3 s' })
    await ctx.editMessageText('Flattening all positions in 3 s (testnet).', { reply_markup: new InlineKeyboard().text('Cancel', 'p:x') }).catch(() => {})
    const run = d.panic.runWithGrace('telegram')
    flattenRun = run
    // Not awaited: decision buttons must keep working during the grace window.
    void run.done.then(async summary => {
      if (flattenRun === run) flattenRun = null
      if (summary) await send(summary)
    })
  })

  d.decisions.onChange(async (dec, res) => {
    const c = chat()
    if (!c) return
    if (dec.status === 'open') {
      const m = await send(decisionText(dec), {
        reply_markup: new InlineKeyboard().text('Do it', `d:${dec.id}:do`).text('Skip', `d:${dec.id}:skip`),
      })
      if (m) messageIds.set(dec.id, m.message_id)
      return
    }
    const mid = messageIds.get(dec.id)
    const text = `${decisionText(dec).split('\n').slice(0, 2).join('\n')}\n${outcomeText(dec, res)}`
    if (mid) await bot.api.editMessageText(c, mid, text).catch(() => send(text))
    else await send(text)
    messageIds.delete(dec.id)
  })

  // Fills from the glasses and the panic button also land in the chat.
  const prevSent = d.orders.onSent
  d.orders.onSent = r => {
    prevSent?.(r)
    if (r.order.origin === 'rule' || r.order.origin === 'telegram') return // reported with the decision or panic summary
    const who = r.order.origin === 'panic' ? 'Flatten' : 'Glasses'
    void send(r.ok
      ? `${who}: ${r.label} filled (testnet). Order ${r.orderId?.slice(0, 8) ?? ''}`
      : `${who}: ${r.label} not sent: ${r.error}`)
  }

  d.rules.onFire((r, price) => {
    if (r.spec.kind === 'alert_at') void send(`Alert: ${coin(r.spec.symbol)} hit ${r.spec.price} (now ${price})`)
  })

  bot.catch(e => console.error('[telegram]', e.message))
  bot
    .start({ onStart: () => { running = true; console.log('Telegram bot running. Send /start to it to pair.') } })
    .catch(e => console.error('[telegram] could not start:', (e as Error).message))

  return {
    notify: async t => { await send(t) },
    stop: () => void bot.stop(),
    connected: () => running && chat() !== null,
  }
}
