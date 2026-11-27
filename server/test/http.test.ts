import { describe, expect, it } from 'vitest'
import { buildHttp } from '../src/http'
import { loadConfig } from '../src/config'

describe('http', () => {
  it('serves health with CORS for the app origin', async () => {
    const app = await buildHttp({ config: loadConfig({ BINANCE_KEY: 'k', BINANCE_SECRET: 's' }), onClient: () => {} })
    const res = await app.inject({ method: 'GET', url: '/health', headers: { origin: 'http://localhost:5173' } })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({ ok: true })
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173')
    await app.close()
  })
})
