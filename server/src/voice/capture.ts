import type { Session } from '../session'
import { pcmToWav } from '../stt/wav'
import { rms } from '../stt/levels'
import { isJunk, type Transcript } from '../stt/whisper'

export const MAX_PCM_BYTES = 256_000 // 8 s of 16 kHz s16le
const MIN_PCM_BYTES = 3_200 // 0.1 s
export const RETRY = "Didn't catch that. Hold and try again."

export interface Utterance extends Transcript { rms: number }

export interface VoiceDeps {
  transcribe(wav: Buffer): Promise<Transcript>
  onUtterance(u: Utterance): Promise<void>
}

/** Push-to-talk: hold opens the mic, audio is buffered, release transcribes it. */
export function wireVoice(session: Session, d: VoiceDeps): void {
  let chunks: Buffer[] | null = null
  let bytes = 0

  const micOff = () => session.toHolder({ t: 'mic', on: false })

  session.onPcm = b => {
    if (!chunks || bytes >= MAX_PCM_BYTES) return
    const room = MAX_PCM_BYTES - bytes
    chunks.push(b.length > room ? b.subarray(0, room) : b)
    bytes += Math.min(b.length, room)
    if (bytes >= MAX_PCM_BYTES) micOff()
  }

  session.onHold = phase => {
    if (phase === 'start') {
      if (session.view.v === 'grace') return // the cancel tap must stay reachable
      chunks = []
      bytes = 0
      session.setChain('hear')
      session.toHolder({ t: 'mic', on: true })
      session.show({ v: 'listening', startedAt: Date.now() })
      return
    }
    if (!chunks) return
    const pcm = Buffer.concat(chunks)
    chunks = null
    micOff()
    void finish(pcm)
  }

  async function finish(pcm: Buffer) {
    if (pcm.length < MIN_PCM_BYTES) {
      session.setChain('idle')
      return session.show({ v: 'message', text: RETRY })
    }
    session.show({ v: 'thinking', text: '...' })
    let t: Transcript
    try {
      t = await d.transcribe(pcmToWav(pcm))
    } catch (e) {
      session.setChain('rejected')
      return session.show({ v: 'message', text: `Speech recognition failed: ${(e as Error).message.slice(0, 120)}` })
    }
    if (isJunk(t.text)) {
      session.setChain('idle')
      return session.show({ v: 'message', text: RETRY })
    }
    session.setChain('parse')
    session.show({ v: 'thinking', text: t.text })
    await d.onUtterance({ ...t, rms: rms(pcm) })
  }
}
