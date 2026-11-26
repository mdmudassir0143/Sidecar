import 'dotenv/config'
import { loadConfig } from './config'
import { Store } from './store'
import { buildHttp } from './http'
import { LiveGateway } from './bybit/live'
import { ensureOneWay } from './bybit/gateway'
import { PriceBook, startFeed } from './market'
import { Orders } from './orders'
import { Session } from './session'

const config = loadConfig(process.env)
const store = new Store(config.dbPath)
const clock = () => Date.now()
const gw = new LiveGateway(config.bybitKey, config.bybitSecret)
await ensureOneWay(gw)

const book = new PriceBook()
const orders = new Orders({ gw, book, store, clock, config, isLocked: () => false })
const session = new Session({ gw, book, store, clock, orders })

startFeed(gw, book, () => [...config.symbols, ...session.positions.map(p => p.symbol)], clock)
await session.refreshPositions()
session.start()

const app = await buildHttp({ config, onClient: c => session.attach(c) })
await app.listen({ port: config.port, host: '0.0.0.0' })
console.log(`Sidecar server on http://localhost:${config.port} (Bybit testnet)`)
