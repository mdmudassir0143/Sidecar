import { waitForEvenAppBridge, type EvenAppBridge } from '@evenrealities/even_hub_sdk'
import type { InputKind, ScreenModel } from '@sidecar/shared'
import { connect } from './net/socket'
import { LensDriver } from './lens/driver'
import { eventToInput } from './lens/input'

const SERVER = (import.meta.env.VITE_SERVER as string | undefined) ?? 'ws://localhost:8787/ws'

const timeout = (ms: number) => new Promise<null>(r => setTimeout(() => r(null), ms))
const bridge: EvenAppBridge | null = await Promise.race([waitForEvenAppBridge(), timeout(1500)])

const lens = bridge ? new LensDriver(bridge) : null
let latest: ScreenModel | null = null
const pre = document.getElementById('app')!

const sock = connect(SERVER, {
  onOpen: send => send({ t: 'hello', client: lens ? 'lens' : 'mirror' }),
  onMsg: m => {
    if (m.t === 'screen') {
      latest = m.screen
      lens?.apply(m.screen)
      pre.textContent = m.screen.boxes.map(b => (b.kind === 'text' ? b.content : b.items.join('\n'))).join('\n\n')
    }
    if (m.t === 'mic' && bridge) void bridge.audioControl(m.on)
  },
})

if (bridge) {
  bridge.onEvenHubEvent(event => {
    const pcm = event.audioEvent?.audioPcm
    if (pcm) {
      sock.send(pcm.slice().buffer as ArrayBuffer)
      return
    }
    const msg = eventToInput(event)
    if (msg) sock.send(msg)
  })
}

// Keyboard: desktop demo and development without glasses.
const keys: Record<string, InputKind> = { Enter: 'tap', Backspace: 'double', ArrowUp: 'up', ArrowDown: 'down' }
window.addEventListener('keydown', e => {
  if (e.repeat) return
  if (e.key === ' ') sock.send({ t: 'input', input: 'hold_start', source: 'mirror' })
  else if (keys[e.key]) sock.send({ t: 'input', input: keys[e.key], source: 'mirror' })
  else return
  e.preventDefault()
})
window.addEventListener('keyup', e => {
  if (e.key === ' ') sock.send({ t: 'input', input: 'hold_end', source: 'mirror' })
})
void latest
