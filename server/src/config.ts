import { homedir } from 'node:os'
import { join } from 'node:path'

export interface Config {
  /** BYBIT_MODE=paper or EXCHANGE=paper: in-memory account, live testnet prices, no keys. */
  paper: boolean
  /** Which testnet orders go to: Binance spot (default) or Bybit linear perps. */
  exchange: 'binance' | 'bybit'
  apiKey: string
  apiSecret: string
  telegramToken: string | null
  port: number
  /** Interface to listen on. Default 127.0.0.1: only this machine can reach the server. */
  host: string
  /** Optional shared secret (SIDECAR_TOKEN) required on every request when set, e.g. when listening on the LAN. */
  token: string | null
  appOrigin: string
  whisperBin: string
  whisperModel: string
  ollamaUrl: string
  ollamaModel: string
  maxNotionalUsd: number
  maxOpensPerMin: number
  dbPath: string
  symbols: string[]
}

function required(env: NodeJS.ProcessEnv, name: string): string {
  const v = env[name]?.trim()
  if (!v) throw new Error(`Missing ${name} in server/.env (see server/.env.example)`)
  return v
}

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const paper = env.BYBIT_MODE === 'paper' || env.EXCHANGE === 'paper'
  const exchange = env.EXCHANGE === 'bybit' ? 'bybit' : 'binance'
  const P = exchange === 'bybit' ? 'BYBIT' : 'BINANCE'
  return {
    paper,
    exchange,
    apiKey: paper ? '' : required(env, `${P}_KEY`),
    apiSecret: paper ? '' : required(env, `${P}_SECRET`),
    telegramToken: env.TELEGRAM_BOT_TOKEN?.trim() || null,
    port: Number(env.PORT ?? 8787),
    host: env.HOST ?? '127.0.0.1',
    token: env.SIDECAR_TOKEN?.trim() || null,
    appOrigin: env.APP_ORIGIN ?? 'http://localhost:5173',
    whisperBin: env.WHISPER_BIN ?? 'whisper-cli',
    whisperModel: env.WHISPER_MODEL ?? join(homedir(), '.cache/whisper-cpp/ggml-small.en.bin'),
    ollamaUrl: env.OLLAMA_URL ?? 'http://localhost:11434',
    ollamaModel: env.OLLAMA_MODEL ?? 'llama3.2',
    maxNotionalUsd: Number(env.MAX_NOTIONAL_USD ?? 5000),
    maxOpensPerMin: Number(env.MAX_OPENS_PER_MIN ?? 3),
    dbPath: env.DB_PATH ?? 'sidecar.sqlite',
    symbols: (env.SYMBOLS ?? 'BTCUSDT,ETHUSDT,SOLUSDT').split(',').map(s => s.trim()).filter(Boolean),
  }
}
