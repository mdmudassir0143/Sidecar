import 'dotenv/config'

process.on('unhandledRejection', e => console.error('[unhandled]', e))
import { loadConfig } from './config'
import { Store } from './store'
import { buildHttp } from './http'
import { LiveGateway } from './bybit/live'
import { BinanceSpot } from './binance/spot'
import { ensureOneWay, type BybitGateway } from './bybit/gateway'
import { FakeGateway } from './bybit/fake'
import { PriceBook, startFeed } from './market'
import { Orders } from './orders'
import { Session, orderRoutes } from './session'
import { fmtPrice } from '@sidecar/shared'
import { Alerts, alertRoutes, alertText, wireAlerts } from './alerts'
import { wireVoice } from './voice/capture'
import { transcribe } from './stt/whisper'
import { parse } from './voice/parse'
import { routeParse } from './voice/route'
import { warmUp } from './voice/llm'
import { Rules } from './rules'
import { Decisions } from './decisions'
import { handoffRoutes, wireHandoff } from './handoff'
import { startTelegram } from './telegram'
import { Panic, wirePanic } from './panic'
import { Tilt, wireTilt, tiltRoutes } from './tilt'

const config = loadConfig(process.env)
const store = new Store(config.dbPath)
const clock = () => Date.now()
const live: BybitGateway = config.exchange === 'bybit'
  ? new LiveGateway(config.apiKey, config.apiSecret)
  : new BinanceSpot({ key: config.apiKey, secret: config.apiSecret, symbols: config.symbols })
let gw: BybitGateway = live
if (config.paper) {
  // Paper mode: pretend account in memory, real public testnet prices.
  const fake = new FakeGateway()
  // Fills and PnL follow live prices; the first ETH tick seeds a 0.5 ETH long so the desk has something to show.
  fake.subscribeTickers = (symbols, onPrice) =>
    live.subscribeTickers(symbols, (s, last, mark) => {
      if (s === 'ETHUSDT' && !fake.seeded) {
        fake.seeded = true
        fake.positionsList.push({ symbol: s, side: 'Buy', size: 0.5, avgPrice: Math.round(last * 0.99), markPrice: mark, unrealisedPnl: 0, stopLoss: null, liqPrice: Math.round(last * 0.8) })
      }
      for (const p of fake.positionsList.filter(x => x.symbol === s)) {
        if (!p.avgPrice) p.avgPrice = last
        p.markPrice = mark
        p.unrealisedPnl = (p.side === 'Buy' ? 1 : -1) * (mark - p.avgPrice) * p.size
      }
      onPrice(s, last, mark)
    })
  gw = fake
  console.log('PAPER MODE: orders are simulated in memory, prices are live Bybit testnet')
} else {
  if (config.exchange === 'bybit') await ensureOneWay(gw)
}

const book = new PriceBook()
const tilt = new Tilt({ clock, store })
const orders = new Orders({ gw, book, store, clock, config, isLocked: () => tilt.isLocked() })
const venue = config.exchange === 'bybit' ? 'Bybit testnet' : 'Binance spot testnet'
const spot = !config.paper && config.exchange === 'binance'
const session = new Session({ gw, book, store, clock, orders, spot })

const rules = new Rules({ store, book, clock })
const alerts = new Alerts({ store, book, clock })
const decisions = new Decisions({ store, orders, clock, timeoutMs: 10_000 })
wireHandoff(session, { rules, decisions, orders, gw })
decisions.recover() // re-arm or expire decisions left open by a restart

wireVoice(session, {
  transcribe: wav => transcribe(wav, config),
  onUtterance: async u => {
    tilt.onUtterance(u)
    const r = await parse(u.text, config)
    console.log(`[voice] "${u.text}" -> ${r.source} ${JSON.stringify(r.intent)}`)
    await routeParse(session, r)
  },
})

void warmUp(config).then(ok => console.log(ok ? `Ollama ${config.ollamaModel} ready` : 'Ollama not reachable: voice uses the grammar only'))

startFeed(gw, book, () => [...config.symbols, ...session.positions.map(p => p.symbol), ...rules.symbols(), ...alerts.symbols()], clock)
await session.refreshPositions()
session.start()

const panic = new Panic({ gw, orders })
wirePanic(session, panic)

const telegram = config.telegramToken ? startTelegram({ token: config.telegramToken, store, decisions, session, orders, rules, panic, tilt: () => tilt.state(), spot }) : null
if (!telegram) console.log('Telegram off: add TELEGRAM_BOT_TOKEN to server/.env to get rule hits on your phone')
session.mirrorExtra = () => ({ connected: { bybit: true, telegram: telegram?.connected() ?? false }, mode: config.paper ? 'paper' : 'testnet', venue: config.paper ? 'Paper account' : venue, spot })
wireTilt(session, tilt, orders)
wireAlerts(session, alerts) // after mirrorExtra and wireHandoff: it chains onto both
alerts.onFire((a, price) => void telegram?.notify(`Alert: ${alertText(a)}, now ${fmtPrice(price)}`))
alerts.onAdd((a, now) => void telegram?.notify(`Alert set: ${alertText(a)}${now !== null ? ` (now ${fmtPrice(now)})` : ''}. I'll message you when it happens.`))

const app = await buildHttp({ config, onClient: c => session.attach(c), routes: a => { handoffRoutes(a, session); orderRoutes(a, session); alertRoutes(a, alerts, () => session.pushMirror()); tiltRoutes(a, tilt, () => {
  // Lifting the lock early also clears the TILT LOCK card from the lens.
  if (session.view.v === 'tilt') session.toDesk()
  else session.pushMirror()
}) } })
await app.listen({ port: config.port, host: config.host })
console.log(`Sidecar server on http://localhost:${config.port} (${config.paper ? `paper, prices from ${venue}` : venue})`)
