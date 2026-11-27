import { waitForEvenAppBridge, type EvenAppBridge } from '@evenrealities/even_hub_sdk'
import type { InputKind } from '@sidecar/shared'
import { connect } from './net/socket'
import { LensDriver } from './lens/driver'
import { eventToInput } from './lens/input'
import { BrowserMic } from './net/browserMic'
import { mountCompanion } from './companion/companion'
import './companion/companion.css'

const BASE = (import.meta.env.VITE_SERVER as string | undefined) ?? 'ws://localhost:8787/ws'
const TOKEN = (import.meta.env.VITE_SIDECAR_TOKEN as string | undefined) ?? ''
const WS = TOKEN ? `${BASE}?token=${encodeURIComponent(TOKEN)}` : BASE
const HTTP = BASE.replace(/^ws/, 'http').replace(/\/ws$/, '')
// Every gesture carries the number of the card it was made on, so a stale tap is dropped by the server.
let seq: number | undefined

const timeout = (ms: number) => new Promise<null>(r => setTimeout(() => r(null), ms))
const found: EvenAppBridge | null = await Promise.race([waitForEvenAppBridge(), timeout(1500)])
// The SDK hands out a bridge in any browser; it only reaches glasses when the Even App (or simulator)
// WebView injects flutter_inappwebview. Without it, this is a desktop browser: wire the on-screen controls.
const bridge = found && (window as { flutter_inappwebview?: unknown }).flutter_inappwebview ? found : null
const lens = bridge ? new LensDriver(bridge) : null

// Without glasses, the browser mic is push-to-talk.
const mic = bridge ? null : new BrowserMic(buf => sock.send(buf))
const send = (input: InputKind) => sock.send({ t: 'input', input, source: 'mirror', seq })
const holdStart = () => {
  send('hold_start')
  void mic?.start().catch(err => console.error('[mic]', err))
}
const holdEnd = () => {
  mic?.stop()
  send('hold_end')
}

/** POSTs to the Sidecar server. Resolves to null on success, or the server's error message. */
async function api(path: string, body: unknown = {}): Promise<string | null> {
  try {
    const r = await fetch(`${HTTP}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(TOKEN ? { 'x-sidecar-token': TOKEN } : {}) }, body: JSON.stringify(body) })
    return r.ok ? null : (((await r.json().catch(() => ({}))) as { error?: string }).error ?? `Server error ${r.status}`)
  } catch {
    return 'Could not reach the Sidecar server'
  }
}

const ui = mountCompanion(document.getElementById('app')!, {
  hasGlasses: !!bridge,
  input: send,
  holdStart,
  holdEnd,
  unlock: word => api('/tilt/unlock', { confirm: word }),
  api,
})

const sock = connect(WS, {
  onOpen: s => s({ t: 'hello', client: lens ? 'lens' : 'mirror' }),
  onStatus: up => ui.setLive(up),
  onMsg: m => {
    if (m.t === 'screen') {
      seq = m.seq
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
    if (msg) sock.send({ ...msg, seq })
  })
}

// Keyboard for desktop demos.
const keys: Record<string, InputKind> = { Enter: 'tap', Backspace: 'double', ArrowUp: 'up', ArrowDown: 'down' }
// Keys typed into the rule form, the unlock box or any field belong to that field, not the glasses.
const typing = (e: KeyboardEvent) => e.target instanceof Element && !!e.target.closest('form, input, select, textarea')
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
