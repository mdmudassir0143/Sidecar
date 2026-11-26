import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { wireVoice, MAX_PCM_BYTES } from '../src/voice/capture'
import { rig, TestClient } from './helpers'

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(1_000_000) })
afterEach(() => vi.useRealTimers())

function setup(transcribe = vi.fn(async () => ({ text: 'close eth', durationSec: 1.2, words: 2 }))) {
  const r = rig()
  const handled: { text: string; rms: number }[] = []
  wireVoice(r.session, { transcribe, onUtterance: async u => { handled.push({ text: u.text, rms: u.rms }) } })
  const c = new TestClient()
  r.session.attach(c)
  c.sayHello('lens')
  return { ...r, c, transcribe, handled }
}

describe('push-to-talk', () => {
  it('hold opens the mic and shows the listening card', async () => {
    const { c, session } = setup()
    c.press('hold_start')
    await vi.advanceTimersByTimeAsync(0)
    expect(session.view.v).toBe('listening')
    expect(c.sent).toContainEqual({ t: 'mic', on: true })
  })
  it('release closes the mic, transcribes the buffered audio and hands over the utterance', async () => {
    const { c, transcribe, handled, session } = setup()
    c.press('hold_start')
    c.sendPcm(Buffer.alloc(3200, 1))
    c.sendPcm(Buffer.alloc(3200, 1))
    c.press('hold_end')
    await vi.advanceTimersByTimeAsync(0)
    expect(c.sent).toContainEqual({ t: 'mic', on: false })
    expect(transcribe).toHaveBeenCalledTimes(1)
    const wav = (transcribe.mock.calls[0] as unknown as [Buffer])[0]
    expect(wav.length).toBe(44 + 6400)
    expect(handled).toHaveLength(1)
    expect(handled[0].text).toBe('close eth')
    expect(session.chain).toBe('parse')
  })
  it('only takes audio from the client that is holding', async () => {
    const { c, session, transcribe } = setup()
    const other = new TestClient()
    session.attach(other)
    other.sayHello('lens')
    c.press('hold_start')
    c.sendPcm(Buffer.alloc(3200, 1))
    other.sendPcm(Buffer.alloc(3200, 9))
    c.press('hold_end')
    await vi.advanceTimersByTimeAsync(0)
    const wav = (transcribe.mock.calls[0] as unknown as [Buffer])[0]
    expect(wav.length).toBe(44 + 3200)
    expect(wav.subarray(44).every(b => b === 1)).toBe(true)
  })
  it('turns on only the holding client\'s mic', async () => {
    const { c, session } = setup()
    const other = new TestClient()
    session.attach(other)
    other.sayHello('lens')
    c.press('hold_start')
    expect(other.sent).not.toContainEqual({ t: 'mic', on: true })
    expect(c.sent).toContainEqual({ t: 'mic', on: true })
  })
  it('ignores audio that arrives when not holding', async () => {
    const { c, transcribe } = setup()
    c.sendPcm(Buffer.alloc(3200))
    c.press('hold_end')
    await vi.advanceTimersByTimeAsync(0)
    expect(transcribe).not.toHaveBeenCalled()
  })
  it('stops capturing after 8 seconds of audio', async () => {
    const { c } = setup()
    c.press('hold_start')
    for (let i = 0; i < 90; i++) c.sendPcm(Buffer.alloc(3200))
    expect(MAX_PCM_BYTES).toBe(256_000)
    expect(c.sent.filter(m => m.t === 'mic' && !m.on)).toHaveLength(1)
  })
  it('junk transcripts show a retry message and are not handed over', async () => {
    const { c, handled, session } = setup(vi.fn(async () => ({ text: '[BLANK_AUDIO]', durationSec: 1, words: 1 })))
    c.press('hold_start')
    c.sendPcm(Buffer.alloc(3200))
    c.press('hold_end')
    await vi.advanceTimersByTimeAsync(0)
    expect(handled).toHaveLength(0)
    expect(session.view).toEqual({ v: 'message', text: "Didn't catch that. Hold and try again." })
  })
  it('a too-short press shows the retry message without running whisper', async () => {
    const { c, transcribe, session } = setup()
    c.press('hold_start')
    c.press('hold_end')
    await vi.advanceTimersByTimeAsync(0)
    expect(transcribe).not.toHaveBeenCalled()
    expect(session.view.v).toBe('message')
  })
})
