import type { ServerMsg } from '@sidecar/shared'
import type { Client, InputMsg } from '../src/http'
import { FakeGateway } from '../src/bybit/fake'
import { PriceBook } from '../src/market'
import { Store } from '../src/store'
import { Orders } from '../src/orders'
import { Session } from '../src/session'
import { loadConfig } from '../src/config'

export class TestClient implements Client {
  kind: Client['kind'] = 'pending'
  sent: ServerMsg[] = []
  private input: ((i: InputMsg) => void)[] = []
  private pcm: ((b: Buffer) => void)[] = []
  private hello: ((k: 'lens' | 'mirror') => void)[] = []
  private close: (() => void)[] = []
  send(m: ServerMsg) { this.sent.push(m) }
  onInput(cb: (i: InputMsg) => void) { this.input.push(cb) }
  onPcm(cb: (b: Buffer) => void) { this.pcm.push(cb) }
  onHello(cb: (k: 'lens' | 'mirror') => void) { this.hello.push(cb) }
  onClose(cb: () => void) { this.close.push(cb) }
  sayHello(k: 'lens' | 'mirror' = 'lens') { this.kind = k; this.hello.forEach(c => c(k)) }
  press(input: InputMsg['input'], index?: number) { this.input.forEach(c => c({ t: 'input', input, source: 'unknown', index })) }
  sendPcm(b: Buffer) { this.pcm.forEach(c => c(b)) }
  disconnect() { this.close.forEach(c => c()) }
  screens() { return this.sent.filter(m => m.t === 'screen').map(m => (m as Extract<ServerMsg, { t: 'screen' }>).screen) }
  lastText() {
    const s = this.screens().at(-1)
    return s ? s.boxes.map(b => (b.kind === 'text' ? b.content : b.items.join('\n'))).join('\n') : ''
  }
}

export function rig() {
  const gw = new FakeGateway()
  const book = new PriceBook()
  const store = new Store(':memory:')
  const config = loadConfig({ BINANCE_KEY: 'k', BINANCE_SECRET: 's' })
  const clock = () => Date.now()
  const orders = new Orders({ gw, book, store, clock, config, isLocked: () => false })
  const session = new Session({ gw, book, store, clock, orders })
  return { gw, book, store, orders, session, config, clock }
}

export const flush = () => new Promise<void>(r => setImmediate(r))
