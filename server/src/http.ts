import Fastify, { type FastifyInstance } from 'fastify'
import cors from '@fastify/cors'
import websocket from '@fastify/websocket'
import { parseClientMsg, type ClientMsg, type ServerMsg } from '@sidecar/shared'
import type { Config } from './config'

export type InputMsg = Extract<ClientMsg, { t: 'input' }>

export interface Client {
  kind: 'lens' | 'mirror' | 'pending'
  send(m: ServerMsg): void
  onInput(cb: (i: InputMsg) => void): void
  onPcm(cb: (b: Buffer) => void): void
  onHello(cb: (kind: 'lens' | 'mirror') => void): void
  onClose(cb: () => void): void
}

export interface HttpDeps {
  config: Config
  onClient(c: Client): void
  routes?: (app: FastifyInstance) => void
}

export async function buildHttp(deps: HttpDeps): Promise<FastifyInstance> {
  const app = Fastify({ logger: false })
  await app.register(cors, { origin: [deps.config.appOrigin] })
  await app.register(websocket)

  app.get('/health', async () => ({ ok: true }))
  deps.routes?.(app)

  app.get('/ws', { websocket: true }, socket => {
    const inputCbs: ((i: InputMsg) => void)[] = []
    const pcmCbs: ((b: Buffer) => void)[] = []
    const helloCbs: ((k: 'lens' | 'mirror') => void)[] = []
    const closeCbs: (() => void)[] = []
    const client: Client = {
      kind: 'pending',
      send: m => {
        if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(m))
      },
      onInput: cb => void inputCbs.push(cb),
      onPcm: cb => void pcmCbs.push(cb),
      onHello: cb => void helloCbs.push(cb),
      onClose: cb => void closeCbs.push(cb),
    }
    socket.on('message', (data, isBinary) => {
      if (isBinary) {
        const buf = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer)
        pcmCbs.forEach(cb => cb(buf))
        return
      }
      const msg = parseClientMsg(data.toString())
      if (!msg) return
      if (msg.t === 'hello') {
        client.kind = msg.client
        helloCbs.forEach(cb => cb(msg.client))
      } else {
        inputCbs.forEach(cb => cb(msg))
      }
    })
    socket.on('close', () => closeCbs.forEach(cb => cb()))
    deps.onClient(client)
  })

  return app
}
