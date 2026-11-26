// Scripted demo for the video (spec §13). Voice lines are spoken by macOS `say` and sent to the server
// exactly like the glasses' push-to-talk; taps are sent as inputs. Run the server and the simulator first.
//
//   npx tsx scripts/demo.ts            # full run
//   npx tsx scripts/demo.ts --step 3   # start from a step
//
// The tilt line is played louder and faster on purpose: it stands in for a trader shouting.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import WebSocket from 'ws'
import type { InputKind, ServerMsg } from '@sidecar/shared'

const URL = process.env.SIDECAR_WS ?? 'ws://localhost:8787/ws'
const startAt = Number(process.argv[process.argv.indexOf('--step') + 1] || 1)
const dir = mkdtempSync(join(tmpdir(), 'sidecar-demo-'))
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

let screen = ''
let price = 0
const ws = new WebSocket(URL)
await new Promise<void>((res, rej) => { ws.once('open', () => res()); ws.once('error', rej) })
ws.send(JSON.stringify({ t: 'hello', client: 'mirror' }))
ws.on('message', d => {
  const m = JSON.parse(String(d)) as ServerMsg
  if (m.t === 'screen') screen = m.screen.layout
  if (m.t === 'mirror') price = m.data.positions.find(p => p.symbol === 'ETHUSDT')?.markPrice ?? price
})

const tap = async (i: InputKind = 'tap', wait = 1200) => {
  ws.send(JSON.stringify({ t: 'input', input: i, source: 'ring' }))
  await sleep(wait)
}

/** Speaks `text` into the server as push-to-talk. gain > 1 and a high rate imitate shouting. */
async function speak(text: string, opts: { rate?: number; gain?: number } = {}) {
  const aiff = join(dir, 'line.aiff')
  const wav = join(dir, 'line.wav')
  execFileSync('say', ['-r', String(opts.rate ?? 175), '-o', aiff, text])
  execFileSync('afconvert', ['-f', 'WAVE', '-d', 'LEI16@16000', '-c', '1', aiff, wav])
  const buf = readFileSync(wav)
  const pcm = Buffer.from(buf.subarray(buf.indexOf('data') + 8))
  if (opts.gain) {
    for (let i = 0; i + 1 < pcm.length; i += 2) pcm.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(pcm.readInt16LE(i) * opts.gain!))), i)
  }
  console.log(`  says: "${text}"`)
  ws.send(JSON.stringify({ t: 'input', input: 'hold_start', source: 'ring' }))
  for (let i = 0; i < pcm.length; i += 3200) {
    ws.send(pcm.subarray(i, i + 3200))
    await sleep(100) // real time, like the glasses
  }
  ws.send(JSON.stringify({ t: 'input', input: 'hold_end', source: 'ring' }))
  await waitFor(l => l !== 'thinking' && l !== 'listening', 15_000)
}

async function waitFor(ok: (layout: string) => boolean, ms: number) {
  const end = Date.now() + ms
  while (Date.now() < end && !ok(screen)) await sleep(150)
}

const steps: [string, () => Promise<void>][] = [
  ['Open a position by voice', async () => {
    await speak('buy zero point one ethereum')
    await sleep(1500)
    await tap() // confirm → 3 s grace
    await sleep(4500)
  }],
  ['Step away: arm a rule', async () => {
    const level = Math.ceil(price + 3) // just above the price, so it fires on the next tick
    await speak(`away one hour, close ethereum below ${level}`)
    await sleep(2000)
    await tap() // arm
    await waitFor(l => l === 'decision', 20_000)
  }],
  ['It fires: one tap', async () => {
    await sleep(3000)
    await tap() // do it now
    await sleep(4500)
  }],
  ['In a meeting: trim by voice', async () => {
    await speak('buy zero point one ethereum')
    await tap()
    await sleep(4500)
    await speak('trim ethereum by half')
    await sleep(1500)
    await tap()
    await sleep(4500)
  }],
  ['Tilt', async () => {
    for (const line of ['close solana', 'status', 'never mind']) await speak(line) // calm baseline
    await speak('come on come on, double it, buy two ethereum', { rate: 340, gain: 2.4 })
    await sleep(4000)
    await tap('down')
  }],
  ['Flatten everything', async () => {
    await tap('double', 2000)
    await tap() // flatten → 3 s grace
    await sleep(5000)
  }],
]

for (const [i, [name, run]] of steps.entries()) {
  if (i + 1 < startAt) continue
  console.log(`${i + 1}. ${name}`)
  await run()
}
console.log('Done.')
ws.close()
