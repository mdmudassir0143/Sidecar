// Testnet smoke test for the exchange in server/.env (EXCHANGE=binance by default):
// prints the positions, buys a small amount of ETH, waits, sells it back, prints both order ids.
import 'dotenv/config'
import { loadConfig } from '../src/config'
import { LiveGateway } from '../src/bybit/live'
import { BinanceSpot } from '../src/binance/spot'
import { ensureOneWay, type BybitGateway } from '../src/bybit/gateway'

const cfg = loadConfig(process.env)
const g: BybitGateway = cfg.exchange === 'bybit'
  ? new LiveGateway(cfg.apiKey, cfg.apiSecret)
  : new BinanceSpot({ key: cfg.apiKey, secret: cfg.apiSecret, symbols: cfg.symbols })
if (cfg.exchange === 'bybit') await ensureOneWay(g)

console.log(`exchange: ${cfg.exchange} testnet`)
console.log('positions', await g.positions())
const inst = await g.instrument('ETHUSDT')
// Spot needs about 10 USDT per order; a 0.01 ETH order clears that on both venues.
const qty = Math.max(inst.minQty, 0.01)
const buy = await g.placeMarket({ symbol: 'ETHUSDT', side: 'Buy', qty, reduceOnly: false })
console.log('buy', buy)
await new Promise(r => setTimeout(r, 2000))
const sell = await g.placeMarket({ symbol: 'ETHUSDT', side: 'Sell', qty, reduceOnly: true })
console.log('sell', sell)
console.log('positions after', await g.positions())
