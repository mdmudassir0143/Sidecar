// Bybit TESTNET smoke test: reads positions, opens and closes the minimum ETH size.
import 'dotenv/config'
import { loadConfig } from '../src/config'
import { LiveGateway } from '../src/bybit/live'
import { ensureOneWay } from '../src/bybit/gateway'

const cfg = loadConfig(process.env)
const g = new LiveGateway(cfg.bybitKey, cfg.bybitSecret)
await ensureOneWay(g)
console.log('positions', await g.positions())
const inst = await g.instrument('ETHUSDT')
const buy = await g.placeMarket({ symbol: 'ETHUSDT', side: 'Buy', qty: inst.minQty, reduceOnly: false })
console.log('buy', buy)
await new Promise(r => setTimeout(r, 2000))
const sell = await g.placeMarket({ symbol: 'ETHUSDT', side: 'Sell', qty: inst.minQty, reduceOnly: true })
console.log('sell', sell)
console.log('positions after', await g.positions())
