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
  const allowed = new Set([deps.config.appOrigin, deps.config.appOrigin.replace('localhost', '127.0.0.1')])
  await app.register(cors, { origin: [...allowed] })
  await app.register(websocket)

  // Only the Sidecar app (or a local script, which sends no Origin) may talk to the server.
  app.addHook('onRequest', async (req, reply) => {
    if (req.url === '/health') return
    const origin = req.headers.origin
    if (origin && !allowed.has(origin)) {
      console.warn(`[http] refused origin ${origin} (allowed: ${[...allowed].join(', ')})`)
      return reply.code(403).send({ error: 'Origin not allowed' })
    }
    const token = deps.config.token
    if (token) {
      const given = (req.query as { token?: string } | undefined)?.token ?? req.headers['x-sidecar-token']
      if (given !== token) return reply.code(401).send({ error: 'Missing or wrong SIDECAR_TOKEN' })
    }
  })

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
        if (client.kind === 'pending') return // nothing counts before hello
        const buf = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer)
        pcmCbs.forEach(cb => cb(buf))
        return
      }
      const msg = parseClientMsg(data.toString())
      if (!msg) return
      if (msg.t === 'hello') {
        client.kind = msg.client
        helloCbs.forEach(cb => cb(msg.client))
      } else if (client.kind !== 'pending') {
        inputCbs.forEach(cb => cb(msg))
      }
    })
    socket.on('close', () => closeCbs.forEach(cb => cb()))
    deps.onClient(client)
  })

  return app
}
