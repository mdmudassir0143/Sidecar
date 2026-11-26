/** Averages `input` (at `inRate`) down to 16 kHz and encodes s16le. */
export function toPcm16k(input: Float32Array, inRate: number): ArrayBuffer {
  const ratio = inRate / 16000
  const n = Math.floor(input.length / ratio)
  const out = new DataView(new ArrayBuffer(n * 2))
  for (let i = 0; i < n; i++) {
    const start = Math.floor(i * ratio)
    const end = Math.max(start + 1, Math.floor((i + 1) * ratio))
    let sum = 0
    for (let j = start; j < end; j++) sum += input[j]
    const v = Math.max(-1, Math.min(1, sum / (end - start)))
    out.setInt16(i * 2, v < 0 ? Math.round(v * 32768) : Math.round(v * 32767), true)
  }
  return out.buffer
}

/** Desktop push-to-talk: streams the browser mic as 16 kHz PCM while open. */
export class BrowserMic {
  private ctx: AudioContext | null = null
  private stream: MediaStream | null = null
  private node: ScriptProcessorNode | null = null

  constructor(private onPcm: (b: ArrayBuffer) => void) {}

  async start(): Promise<void> {
    if (this.ctx) return
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } })
    this.ctx = new AudioContext()
    const src = this.ctx.createMediaStreamSource(this.stream)
    // ScriptProcessor is deprecated but needs no extra module file; fine for a dev/demo path.
    this.node = this.ctx.createScriptProcessor(4096, 1, 1)
    this.node.onaudioprocess = e => this.onPcm(toPcm16k(e.inputBuffer.getChannelData(0), this.ctx!.sampleRate))
    src.connect(this.node)
    this.node.connect(this.ctx.destination)
  }

  stop(): void {
    this.node?.disconnect()
    this.stream?.getTracks().forEach(t => t.stop())
    void this.ctx?.close()
    this.ctx = null
    this.node = null
    this.stream = null
  }
}
