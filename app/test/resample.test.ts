import { describe, expect, it } from 'vitest'
import { toPcm16k } from '../src/net/browserMic'

describe('toPcm16k', () => {
  it('downsamples 48 kHz float audio to 16 kHz s16le', () => {
    const input = new Float32Array(4800).fill(0.5)
    const out = toPcm16k(input, 48000)
    expect(out.byteLength).toBe(1600 * 2)
    expect(new DataView(out).getInt16(0, true)).toBe(Math.round(0.5 * 32767))
  })
  it('clips out-of-range samples', () => {
    const out = new DataView(toPcm16k(new Float32Array([2, -2, 2]), 16000))
    expect(out.getInt16(0, true)).toBe(32767)
    expect(out.getInt16(2, true)).toBe(-32768)
  })
})
