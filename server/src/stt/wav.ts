/** Wraps raw PCM s16le mono in a WAV container. */
export function pcmToWav(pcm: Buffer, sampleRate = 16000): Buffer {
  const h = Buffer.alloc(44)
  h.write('RIFF', 0)
  h.writeUInt32LE(36 + pcm.length, 4)
  h.write('WAVE', 8)
  h.write('fmt ', 12)
  h.writeUInt32LE(16, 16) // fmt chunk size
  h.writeUInt16LE(1, 20) // PCM
  h.writeUInt16LE(1, 22) // mono
  h.writeUInt32LE(sampleRate, 24)
  h.writeUInt32LE(sampleRate * 2, 28) // byte rate
  h.writeUInt16LE(2, 32) // block align
  h.writeUInt16LE(16, 34) // bits
  h.write('data', 36)
  h.writeUInt32LE(pcm.length, 40)
  return Buffer.concat([h, pcm])
}

/** Seconds of audio in a WAV buffer (reads the byte rate and the data chunk size). */
export function wavDuration(wav: Buffer): number {
  const byteRate = wav.readUInt32LE(28)
  let off = 12
  while (off + 8 <= wav.length) {
    const id = wav.subarray(off, off + 4).toString()
    const size = wav.readUInt32LE(off + 4)
    if (id === 'data') return size / byteRate
    off += 8 + size + (size % 2)
  }
  return 0
}
