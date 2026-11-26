import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { pcmToWav } from '../src/stt/wav'
import { rms } from '../src/stt/levels'
import { transcribe, isJunk, whisperArgs } from '../src/stt/whisper'

describe('pcmToWav', () => {
  it('writes a 16 kHz mono 16-bit RIFF header', () => {
    const pcm = Buffer.alloc(3200)
    const wav = pcmToWav(pcm)
    expect(wav.subarray(0, 4).toString()).toBe('RIFF')
    expect(wav.subarray(8, 12).toString()).toBe('WAVE')
    expect(wav.readUInt16LE(22)).toBe(1) // channels
    expect(wav.readUInt32LE(24)).toBe(16000)
    expect(wav.readUInt16LE(34)).toBe(16)
    expect(wav.readUInt32LE(40)).toBe(3200)
    expect(wav.length).toBe(44 + 3200)
  })
})

describe('rms', () => {
  it('is 0 for silence', () => {
    expect(rms(Buffer.alloc(320))).toBe(0)
  })
  it('is about 1 for a full-scale square wave', () => {
    const b = Buffer.alloc(320)
    for (let i = 0; i < 160; i++) b.writeInt16LE(i % 2 ? 32767 : -32768, i * 2)
    expect(rms(b)).toBeGreaterThan(0.99)
  })
})

describe('whisperArgs', () => {
  it('biases whisper toward trading words with a prompt', () => {
    const a = whisperArgs('m.bin', 'in.wav', 'out')
    expect(a.slice(0, 4)).toEqual(['-m', 'm.bin', '-f', 'in.wav'])
    const prompt = a[a.indexOf('--prompt') + 1]
    expect(prompt).toContain('Ethereum')
    expect(prompt).toContain('trim')
  })
})

describe('isJunk', () => {
  it.each(['', '[BLANK_AUDIO]', '(wind blowing)', ' [Music] ', 'you', 'Thank you.'])('treats %j as junk', t => {
    expect(isJunk(t)).toBe(true)
  })
  it('keeps a real command', () => {
    expect(isJunk('close eth')).toBe(false)
  })
})

const sample = '/opt/homebrew/share/whisper-cpp/jfk.wav'
const model = join(homedir(), '.cache/whisper-cpp/ggml-small.en.bin')
describe.skipIf(!existsSync(sample) || !existsSync(model))('transcribe (whisper.cpp)', () => {
  it('transcribes the JFK sample', async () => {
    const t0 = Date.now()
    const r = await transcribe(readFileSync(sample), { whisperBin: 'whisper-cli', whisperModel: model })
    expect(r.text.toLowerCase()).toContain('country')
    expect(r.words).toBeGreaterThan(10)
    expect(r.durationSec).toBeGreaterThan(10)
    console.log(`jfk transcribed in ${Date.now() - t0} ms`)
  }, 30_000)
})
