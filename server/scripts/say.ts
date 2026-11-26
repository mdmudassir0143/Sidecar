// Dev helper: speaks a WAV file (16 kHz mono s16le) into the server as push-to-talk, like the glasses do.
// Usage: npx tsx scripts/say.ts path/to/file.wav
import { readFileSync } from 'node:fs'
import WebSocket from 'ws'

const wav = readFileSync(process.argv[2])
const pcm = wav.subarray(wav.indexOf('data') + 8)
const ws = new WebSocket('ws://localhost:8787/ws')
ws.on('open', async () => {
  ws.send(JSON.stringify({ t: 'hello', client: 'mirror' }))
  ws.send(JSON.stringify({ t: 'input', input: 'hold_start', source: 'mirror' }))
  for (let i = 0; i < pcm.length; i += 3200) {
    ws.send(pcm.subarray(i, i + 3200))
    await new Promise(r => setTimeout(r, 20))
  }
  ws.send(JSON.stringify({ t: 'input', input: 'hold_end', source: 'mirror' }))
  setTimeout(() => ws.close(), 500)
})
