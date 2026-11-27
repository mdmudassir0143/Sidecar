import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { Config } from '../config'
import { wavDuration } from './wav'

const run = promisify(execFile)

export interface Transcript { text: string; durationSec: number; words: number }

// Whisper's usual output on silence or noise.
const HALLUCINATIONS = new Set(['you', 'thank you', 'thanks for watching', 'bye', 'okay', 'ok', 'so'])

/** True for empty transcripts, bracketed non-speech tags and Whisper's silence hallucinations. */
export function isJunk(text: string): boolean {
  const stripped = text.replace(/\[[^\]]*\]|\([^)]*\)|\*[^*]*\*/g, ' ').trim()
  const plain = stripped.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!plain) return true
  return HALLUCINATIONS.has(plain)
}

// Biases recognition toward the command vocabulary (coin names, verbs, numbers).
const PROMPT = 'Trading commands: buy, sell, long, short, trim, close, flatten everything, stop at, break even, away one hour, below, above, take half, alert me when SOL goes above 80, drops below. Ethereum, ETH, Bitcoin, BTC, Solana, SOL.'

export function whisperArgs(model: string, input: string, out: string): string[] {
  return ['-m', model, '-f', input, '-oj', '-of', out, '-np', '-l', 'en', '--prompt', PROMPT]
}

/** Runs whisper.cpp on a WAV buffer. Temp files are always removed. */
export async function transcribe(wav: Buffer, cfg: Pick<Config, 'whisperBin' | 'whisperModel'>): Promise<Transcript> {
  const dir = await mkdtemp(join(tmpdir(), 'sidecar-stt-'))
  try {
    const input = join(dir, 'in.wav')
    const out = join(dir, 'out')
    await writeFile(input, wav)
    await run(cfg.whisperBin, whisperArgs(cfg.whisperModel, input, out), { timeout: 20_000 })
    const json = JSON.parse(await readFile(`${out}.json`, 'utf8')) as { transcription?: { text: string }[] }
    const text = (json.transcription ?? []).map(s => s.text).join(' ').replace(/\s+/g, ' ').trim()
    return { text, durationSec: wavDuration(wav), words: text ? text.split(' ').length : 0 }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
