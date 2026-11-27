import { renderScreen } from '@sidecar/shared'
import { createLens } from '../companion/mirror'
import { createPov } from '../pov/pov'
import { frames, type Frame } from './fixtures'
import '@fontsource/instrument-sans/400.css'
import '@fontsource/instrument-sans/500.css'
import '@fontsource/jetbrains-mono/400.css'
import '@fontsource/jetbrains-mono/500.css'
import '../lens-only.css'
import './story.css'

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches

// Every lens on this page is drawn by the same renderScreen the glasses use.
const screen = (f: Frame) => renderScreen(f.view, f.ctx)

// Hero: leader lines from each lens to the display it shows.
const device = document.querySelector<HTMLElement>('[data-device]')
if (device) {
  const svg = device.querySelector<SVGSVGElement>('.device__leads')!
  const draw = () => {
    const d = device.getBoundingClientRect()
    svg.setAttribute('viewBox', `0 0 ${d.width} ${d.height}`)
    let out = ''
    for (const side of ['l', 'r']) {
      const p = device.querySelector<HTMLElement>(`[data-lens-point="${side}"]`)!.getBoundingClientRect()
      const c = device.querySelector<HTMLElement>(`[data-callout="${side}"]`)!.getBoundingClientRect()
      const x1 = p.left + p.width / 2 - d.left, y1 = p.top + p.height / 2 - d.top
      // The line meets the callout at its nearest horizontal edge, mid-height or at the top.
      const above = c.bottom < p.top
      const x2 = Math.min(Math.max(x1, c.left - d.left + 24), c.right - d.left - 24)
      const y2 = above ? c.bottom - d.top : c.top - d.top
      const ym = above ? y2 + (y1 - y2) * 0.45 : y1 + (y2 - y1) * 0.55
      out += `<path d="M${x1} ${y1} L${x1} ${ym} L${x2} ${ym} L${x2} ${y2}"/>`
    }
    svg.innerHTML = out
  }
  new ResizeObserver(draw).observe(device)
  addEventListener('load', draw)
}

// Live: the clock, and Binance testnet prices from its public stream (no key needed in the browser).
const clock = document.querySelector<HTMLElement>('[data-clock]')
const tickClock = () => {
  if (clock) clock.textContent = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
}
tickClock()
setInterval(tickClock, 15_000)

const fmt = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: n >= 1000 ? 2 : 2, maximumFractionDigits: 2 })
const ruleLevel = document.querySelector<HTMLElement>('[data-rule-level]')
const showPrice = (sym: string, last: number, open: number) => {
  if (!(last > 0)) return
  const ch = open > 0 ? (last - open) / open : 0
  document.querySelectorAll<HTMLElement>(`[data-live-price="${sym}"]`).forEach(el => (el.textContent = fmt(last)))
  document.querySelectorAll<HTMLElement>(`[data-live-change="${sym}"]`).forEach(el => {
    el.textContent = `${ch < 0 ? '▼' : '▲'}${Math.abs(ch * 100).toFixed(2)}%`
    el.className = ch < 0 ? 'down' : 'up'
  })
  // The rule in the right lens sits just above the live ETH price, so the story matches the numbers.
  if (sym === 'ETHUSDT' && ruleLevel) ruleLevel.textContent = fmt(Math.ceil((last + 4) / 5) * 5).replace(/\.00$/, '')
}
// Quiet pairs may not tick for a while: start from the 24 h ticker, then follow the stream.
fetch('https://testnet.binance.vision/api/v3/ticker/24hr?symbols=' + encodeURIComponent('["BTCUSDT","ETHUSDT","SOLUSDT"]'))
  .then(r => r.json())
  .then((rows: { symbol: string; lastPrice: string; openPrice: string }[]) => rows.forEach(r => showPrice(r.symbol, Number(r.lastPrice), Number(r.openPrice))))
  .catch(() => {})
const stream = () => {
  const ws = new WebSocket('wss://stream.testnet.binance.vision/stream?streams=btcusdt@miniTicker/ethusdt@miniTicker/solusdt@miniTicker')
  ws.onmessage = ev => {
    try {
      const d = JSON.parse(String(ev.data)).data as { s: string; c: string; o: string }
      showPrice(d.s, Number(d.c), Number(d.o))
    } catch { /* ignore */ }
  }
  ws.onclose = () => setTimeout(stream, 4000)
}
stream()

// The right lens counts down from 10, sends, and starts over.
const bar = document.querySelector<HTMLElement>('[data-count-bar]')
const label = document.querySelector<HTMLElement>('[data-count-label]')
if (bar && label && !reduced) {
  let t = 10
  setInterval(() => {
    t = t <= -3 ? 10 : t - 1
    if (t > 0) { bar.style.width = `${t * 10}%`; label.textContent = `tap to send · ${t}s` }
    else { bar.style.width = '0%'; label.textContent = '● filled · order 7d2f91ac' }
  }, 1000)
}

document.querySelectorAll<HTMLElement>('[data-pov]').forEach(slot => {
  const f = frames[slot.dataset.pov as keyof typeof frames]
  const pov = createPov('Wearing the glasses: an order counting down before it is sent')
  slot.append(pov.el)
  pov.show(screen(f))
})

document.querySelectorAll<HTMLElement>('[data-lens]').forEach(slot => {
  const f = frames[slot.dataset.lens as keyof typeof frames]
  const lens = createLens()
  slot.append(lens.frame)
  lens.show(screen(f))
})

// Problem: each word inks in as the statement crosses the middle of the screen, and back on the way up.
const statement = document.querySelector<HTMLElement>('[data-highlight]')
if (statement && !reduced) {
  const wrapWords = (node: Node) => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === Node.TEXT_NODE) {
        const frag = document.createDocumentFragment()
        for (const part of (child.textContent ?? '').split(/(\s+)/)) {
          if (!part) continue
          if (/^\s+$/.test(part)) frag.append(part)
          else {
            const w = document.createElement('span')
            w.className = 'w'
            w.textContent = part
            frag.append(w)
          }
        }
        child.replaceWith(frag)
      } else {
        wrapWords(child)
      }
    }
  }
  wrapWords(statement)
  const words = [...statement.querySelectorAll<HTMLElement>('.w')]
  const update = () => {
    const r = statement.getBoundingClientRect()
    const mid = innerHeight * 0.62
    const p = Math.min(1, Math.max(0, (mid - r.top) / Math.max(1, r.height)))
    const lit = Math.round(p * words.length)
    words.forEach((w, i) => w.classList.toggle('on', i < lit))
  }
  addEventListener('scroll', () => requestAnimationFrame(update), { passive: true })
  update()
}

// Architecture: wires from each input to the server and from the server to each service, with pulses.
const arch = document.querySelector<HTMLElement>('[data-arch]')
if (arch) {
  const svg = arch.querySelector<SVGSVGElement>('.arch__wires')!
  const hub = arch.querySelector<HTMLElement>('[data-arch-hub]')!
  const draw = () => {
    const a = arch.getBoundingClientRect()
    svg.setAttribute('viewBox', `0 0 ${a.width} ${a.height}`)
    if (getComputedStyle(arch).gridTemplateColumns.split(' ').length < 3) {
      svg.innerHTML = ''
      return
    }
    const h = hub.getBoundingClientRect()
    let out = ''
    let i = 0
    const wire = (x1: number, y1: number, x2: number, y2: number) => {
      const mx = (x1 + x2) / 2
      const d = `M${x1} ${y1} C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}`
      out += `<path class="arch__wire" d="${d}"/><path class="arch__pulse" d="${d}" pathLength="100" style="--d:${(i++ * 0.4).toFixed(1)}s"/>`
    }
    arch.querySelectorAll<HTMLElement>('[data-arch-in]').forEach(n => {
      const r = n.getBoundingClientRect()
      wire(r.right - a.left, r.top + r.height / 2 - a.top, h.left - a.left, h.top + h.height / 2 - a.top)
    })
    arch.querySelectorAll<HTMLElement>('[data-arch-out]').forEach(n => {
      const r = n.getBoundingClientRect()
      wire(h.right - a.left, h.top + h.height / 2 - a.top, r.left - a.left, r.top + r.height / 2 - a.top)
    })
    svg.innerHTML = out
  }
  new ResizeObserver(draw).observe(arch)
  // Pulses run three rounds when the diagram comes into view and rest; the pointer starts them again.
  const play = () => {
    arch.classList.remove('is-live')
    void arch.offsetWidth
    arch.classList.add('is-live')
  }
  new IntersectionObserver(([e]) => e.isIntersecting && play(), { threshold: 0.35 }).observe(arch)
  arch.addEventListener('pointerenter', play)
}
