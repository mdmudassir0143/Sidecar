import { describe, expect, it } from 'vitest'
import { loadConfig } from '../src/config'

const base = { BINANCE_KEY: 'k', BINANCE_SECRET: 's' }

describe('loadConfig', () => {
  it('defaults to Binance and names the missing key', () => {
    expect(() => loadConfig({ BINANCE_SECRET: 's' })).toThrow(/BINANCE_KEY/)
    expect(loadConfig(base).exchange).toBe('binance')
  })
  it('still runs Bybit when asked', () => {
    expect(() => loadConfig({ EXCHANGE: 'bybit', BYBIT_SECRET: 's' })).toThrow(/BYBIT_KEY/)
    const c = loadConfig({ EXCHANGE: 'bybit', BYBIT_KEY: 'k', BYBIT_SECRET: 's' })
    expect(c.exchange).toBe('bybit')
    expect(c.apiKey).toBe('k')
  })
  it('applies defaults', () => {
    const c = loadConfig(base)
    expect(c.port).toBe(8787)
    expect(c.maxNotionalUsd).toBe(5000)
    expect(c.maxOpensPerMin).toBe(3)
    expect(c.appOrigin).toBe('http://localhost:5173')
    expect(c.symbols).toEqual(['BTCUSDT', 'ETHUSDT', 'SOLUSDT'])
    expect(c.telegramToken).toBeNull()
  })
  it('treats an empty telegram token as disabled', () => {
    expect(loadConfig({ ...base, TELEGRAM_BOT_TOKEN: '' }).telegramToken).toBeNull()
  })
  it('does not need keys in paper mode', () => {
    const c = loadConfig({ BYBIT_MODE: 'paper' })
    expect(c.paper).toBe(true)
    expect(c.apiKey).toBe('')
  })
})
