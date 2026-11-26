import { waitForEvenAppBridge, type EvenAppBridge } from '@evenrealities/even_hub_sdk'
import type { InputKind } from '@sidecar/shared'
import { connect } from './net/socket'
import { LensDriver } from './lens/driver'
import { eventToInput } from './lens/input'
import { BrowserMic } from './net/browserMic'
import { mountCompanion } from './companion/companion'
import './companion/companion.css'

const WS = (import.meta.env.VITE_SERVER as string | undefined) ?? 'ws://localhost:8787/ws'
const HTTP = WS.replace(/^ws/, 'http').replace(/\/ws$/, '')

const timeout = (ms: number) => new Promise<null>(r => setTimeout(() => r(null), ms))
const bridge: EvenAppBridge | null = await Promise.race([waitForEvenAppBridge(), timeout(1500)])
const lens = bridge ? new LensDriver(bridge) : null

// Without glasses, the browser mic is push-to-talk.
const mic = bridge ? null : new BrowserMic(buf => sock.send(buf))
const send = (input: InputKind) => sock.send({ t: 'input', input, source: 'mirror' })
const holdStart = () => {
  send('hold_start')
  void mic?.start().catch(err => console.error('[mic]', err))
}
const holdEnd = () => {
  mic?.stop()
  send('hold_end')
}

const ui = mountCompanion(document.getElementById('app')!, {
  hasGlasses: !!bridge,
  input: send,
  holdStart,
  holdEnd,
  unlock: async word => {
    const r = await fetch(`${HTTP}/tilt/unlock`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ confirm: word }) })
    return r.ok ? null : ((await r.json()) as { error: string }).error
  },
})

const sock = connect(WS, {
  onOpen: s => s({ t: 'hello', client: lens ? 'lens' : 'mirror' }),
  onStatus: up => ui.setLive(up),
  onMsg: m => {
    if (m.t === 'screen') {
      lens?.apply(m.screen)
      ui.onScreen(m.screen)
    } else if (m.t === 'mirror') {
      ui.onMirror(m.data)
    } else if (m.t === 'mic' && bridge) {
      void bridge.audioControl(m.on)
    }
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

// Keyboard for desktop demos.
const keys: Record<string, InputKind> = { Enter: 'tap', Backspace: 'double', ArrowUp: 'up', ArrowDown: 'down' }
const typing = (e: KeyboardEvent) => e.target instanceof HTMLInputElement
window.addEventListener('keydown', e => {
  if (e.repeat || typing(e)) return
  if (e.key === ' ') holdStart()
  else if (keys[e.key]) send(keys[e.key])
  else return
  e.preventDefault()
})
window.addEventListener('keyup', e => {
  if (e.key === ' ' && !typing(e)) holdEnd()
})
