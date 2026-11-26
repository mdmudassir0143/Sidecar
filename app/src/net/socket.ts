import type { ClientMsg, ServerMsg } from '@sidecar/shared'

export type Send = (m: ClientMsg | ArrayBuffer) => void

/** WebSocket with backoff (0.5 s → 5 s). `onOpen` runs on every (re)connect so callers can resend `hello`. */
export function connect(url: string, h: { onMsg(m: ServerMsg): void; onOpen(send: Send): void; onStatus?(up: boolean): void }): { send: Send } {
  let ws: WebSocket | null = null
  let delay = 500
  const send: Send = m => {
    if (ws?.readyState !== WebSocket.OPEN) return
    ws.send(m instanceof ArrayBuffer ? m : JSON.stringify(m))
  }
  const open = () => {
    ws = new WebSocket(url)
    ws.binaryType = 'arraybuffer'
    ws.onopen = () => {
      delay = 500
      h.onStatus?.(true)
      h.onOpen(send)
    }
    ws.onmessage = ev => {
      if (typeof ev.data !== 'string') return
      try {
        h.onMsg(JSON.parse(ev.data) as ServerMsg)
      } catch {
        /* ignore malformed */
      }
    }
    ws.onclose = () => {
      h.onStatus?.(false)
      setTimeout(open, delay)
      delay = Math.min(5000, delay * 2)
    }
  }
  open()
  return { send }
}
