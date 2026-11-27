import { renderScreen } from '@sidecar/shared'
import { createLens } from '../companion/mirror'
import { createPov } from '../pov/pov'
import { glassesShot } from '../pov/shot'
import { frames, type Frame } from './fixtures'
import '@fontsource/instrument-sans/400.css'
import '@fontsource/instrument-sans/500.css'
import '../lens-only.css'
import './story.css'

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches

// Every lens on this page is drawn by the same renderScreen the glasses use.
const screen = (f: Frame) => renderScreen(f.view, f.ctx)

// Hero: the glasses from the front, a different display in each lens.
const shot = document.querySelector<HTMLElement>('[data-shot]')
if (shot) {
  shot.innerHTML = glassesShot({
    date: 'Thu 27 Nov',
    time: '14:02',
    price: 'ETH 3,098  ▼0.8%',
    rule: ['Rule hit', 'ETH < 3,100', 'SELL 0.5 ETH', 'tap to send · 8s'],
  })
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
