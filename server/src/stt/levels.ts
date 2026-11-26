/** Root-mean-square level of PCM s16le, 0..1. */
export function rms(pcm: Buffer): number {
  const n = Math.floor(pcm.length / 2)
  if (n === 0) return 0
  let sum = 0
  for (let i = 0; i < n; i++) {
    const v = pcm.readInt16LE(i * 2) / 32768
    sum += v * v
  }
  return Math.sqrt(sum / n)
}
