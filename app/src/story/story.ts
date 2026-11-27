import { renderScreen } from '@sidecar/shared'
import { createLens } from '../companion/mirror'
import { createPov } from '../pov/pov'
import { frames, ideaFrames, ideaPositions, type Frame } from './fixtures'
import { createG2View } from '../pov/g2view'
import { eventCard, eventHtml } from '../pov/cards'
import '@fontsource/geist-sans/400.css'
import '@fontsource/geist-sans/500.css'
import '@fontsource/geist-sans/600.css'
// The lens itself still draws in the G2's own face.
import '@fontsource/instrument-sans/400.css'
import '@fontsource/instrument-sans/500.css'
import '../lens-only.css'
import './story.css'

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches

// The lens and the view through the glasses are drawn by the same renderScreen the G2 uses.
// The marketing page shows the product, not the dev setup: drop the "testnet" line real confirm cards carry.
const screen = (f: Frame) => {
  const s = renderScreen(f.view, f.ctx)
  return { ...s, boxes: s.boxes.map(b => (b.kind === 'text' ? { ...b, content: b.content.replace(/\n?testnet$/m, '') } : b)) }
}

document.querySelectorAll<HTMLElement>('[data-pov]').forEach(slot => {
  const pov = createPov('Wearing the glasses on an evening street: both lenses show a rule that fired')
  slot.append(pov.el)
  pov.show(screen(frames[slot.dataset.pov as keyof typeof frames]))
})

// The idea: the same worn view as the desk's Wear mode. Calm, then the rule fires, then done.
const ideaSlot = document.querySelector<HTMLElement>('[data-idea-view]')
const ideaView = ideaSlot ? createG2View('Wearing the glasses: the lenses show your ETH, then a rule that fires, then the sale', 'office', { fit: 'frame' }) : null
if (ideaSlot && ideaView) {
  ideaSlot.append(ideaView.el)
  ideaView.el.classList.add('wearing')
}
/** ETH drifting down through the 3,100 level; the calm moment shows only the part above it. */
// Pinned so both lenses agree: 3,112.0 in the calm moment, 3,098.0 when the rule fires.
const IDEA_PRICES = Array.from({ length: 41 }, (_, i) => (i === 40 ? 3098 : i === 26 ? 3112 : 3140 - i * 1.05 + Math.sin(i * 1.3) * 3))
function feedIdeaPrices(upTo: number) {
  if (!ideaView) return
  ideaView.resetMarket()
  for (const price of IDEA_PRICES.slice(0, upTo)) {
    ideaView.mirror({ positions: ideaPositions.map(p => ({ ...p, markPrice: price })), rules: [], log: [], tilt: { score: 0, lockedUntil: null, history: [] }, chain: 'idle', connected: { bybit: true, telegram: true }, mode: 'testnet' })
  }
}
const IDEA_TIME = [['14:02', 'In a meeting · 1 rule armed'], ['14:47', 'Rule hit'], ['14:47', 'Done, back to the meeting']]
let ideaBeat = -1
function showIdea(beat: number) {
  if (beat === ideaBeat || !ideaView) return
  ideaBeat = beat
  ideaView.setClock(IDEA_TIME[beat][0])
  feedIdeaPrices(beat === 0 ? 27 : IDEA_PRICES.length)
  ideaView.show(screen(ideaFrames[beat]))
  ideaView.setStatus(`${IDEA_TIME[beat][0]} · ${IDEA_TIME[beat][1]}`)
}
showIdea(0)

// Lens cards drawn the way the worn view draws them, from the real lens screen.
document.querySelectorAll<HTMLElement>('[data-lens-card]').forEach(slot => {
  const card = document.createElement('div')
  card.className = 'g2v-card'
  card.innerHTML = eventHtml(eventCard(screen(frames[slot.dataset.lensCard as keyof typeof frames])), 1, '14:47')
  slot.append(card)
})

document.querySelectorAll<HTMLElement>('[data-lens]').forEach(slot => {
  const lens = createLens()
  slot.append(lens.frame)
  lens.show(screen(frames[slot.dataset.lens as keyof typeof frames]))
})

// Split headings into words: the hero enters word by word, the close brightens word by word.
function splitWords(el: HTMLElement) {
  const words = (el.textContent ?? '').trim().split(/\s+/)
  el.setAttribute('aria-label', words.join(' '))
  el.innerHTML = words.map((w, n) => `<span class="w" aria-hidden="true" style="--n:${n}">${w}</span>`).join(' ')
  return [...el.querySelectorAll<HTMLElement>('.w')]
}
document.querySelectorAll<HTMLElement>('[data-split]').forEach(splitWords)
const closeWords = [...document.querySelectorAll<HTMLElement>('[data-words]')].flatMap(splitWords)

// Scroll-driven pieces. Each [data-scroll] section gets --p from 0 to 1 across its pinned run.
const pinned = [...document.querySelectorAll<HTMLElement>('[data-scroll]')]
const hero = document.querySelector<HTMLElement>('[data-hero]')
const stages = hero ? [0, 1, 2].map(i => [...hero.querySelectorAll<HTMLElement>(`[data-stage="${i}"], [data-stage-label="${i}"]`)]) : []
const track = document.querySelector<HTMLElement>('.how__track')
const cards = [...document.querySelectorAll<HTMLElement>('.card')]
const mast = document.querySelector<HTMLElement>('.mast')

function measureTrack() {
  if (!track) return
  const travel = Math.max(0, track.scrollWidth - innerWidth)
  track.style.setProperty('--travel', `${travel}px`)
}

const clamp = (v: number) => Math.min(1, Math.max(0, v))

function progress(el: HTMLElement) {
  const r = el.getBoundingClientRect()
  if (el.classList.contains('close')) return clamp((innerHeight - r.top) / (innerHeight * 0.9))
  const run = r.height - innerHeight
  return run > 0 ? clamp(-r.top / run) : clamp((innerHeight - r.top) / (innerHeight + r.height))
}

let stage = -1
function frame() {
  const doc = document.documentElement
  mast?.style.setProperty('--read', String(clamp(scrollY / (doc.scrollHeight - innerHeight))))
  for (const el of pinned) {
    const p = progress(el)
    el.style.setProperty('--p', p.toFixed(4))
    if (el === hero) {
      const s = p < 0.34 ? 0 : p < 0.67 ? 1 : 2
      if (s !== stage) {
        stage = s
        stages.forEach((els, i) => els.forEach(x => x.classList.toggle('on', i === s)))
      }
    }
    // How it works: which of the three steps is in front, for the rail.
    if (el.id === 'how') el.dataset.step = String(p < 0.3 ? 0 : p < 0.7 ? 1 : 2)
    // The idea: the lenses move on as you scroll, once the view is full screen.
    if (el.id === 'idea') showIdea(p < 0.45 ? 0 : p < 0.78 ? 1 : 2)
    if (el.classList.contains('close')) {
      const lit = Math.round(p * closeWords.length * 1.3)
      closeWords.forEach((w, i) => w.classList.toggle('on', i < lit))
    }
  }
  // Stacked cards: each one shrinks and dims as the next lands on top of it.
  cards.forEach((card, i) => {
    const next = cards[i + 1]
    if (!next) return
    const gap = next.getBoundingClientRect().top - card.getBoundingClientRect().top
    const t = clamp(1 - gap / card.offsetHeight)
    card.style.setProperty('--s', (1 - t * 0.06).toFixed(4))
    card.style.setProperty('--b', (1 - t * 0.18).toFixed(4))
  })
}

if (reduce) {
  showIdea(1)
  stages.forEach(els => els.forEach(x => x.classList.add('on')))
  stages.forEach((els, i) => i && els.forEach(x => x.classList.remove('on')))
  closeWords.forEach(w => w.classList.add('on'))
} else {
  let queued = false
  const tick = () => {
    if (queued) return
    queued = true
    requestAnimationFrame(() => { queued = false; frame() })
  }
  measureTrack()
  frame()
  addEventListener('scroll', tick, { passive: true })
  addEventListener('resize', () => { measureTrack(); tick() })
  addEventListener('load', () => { measureTrack(); tick() })
}

// Figures count up once, when they come into view.
const fmt = new Intl.NumberFormat('en-US')
const counters = new IntersectionObserver(entries => {
  for (const e of entries) {
    if (!e.isIntersecting) continue
    counters.unobserve(e.target)
    const el = e.target as HTMLElement
    const to = Number(el.dataset.count)
    if (reduce || to === 0) { el.textContent = fmt.format(to); continue }
    const t0 = performance.now()
    const step = (t: number) => {
      const k = clamp((t - t0) / 1400)
      el.textContent = fmt.format(Math.round(to * (1 - Math.pow(1 - k, 3))))
      if (k < 1) requestAnimationFrame(step)
    }
    el.textContent = '0'
    requestAnimationFrame(step)
  }
}, { threshold: 0.6 })
document.querySelectorAll<HTMLElement>('[data-count]').forEach(el => counters.observe(el))

// Main buttons lean a little toward the pointer.
if (!reduce && matchMedia('(pointer: fine)').matches) {
  document.querySelectorAll<HTMLElement>('[data-magnet]').forEach(btn => {
    btn.addEventListener('pointermove', e => {
      const r = btn.getBoundingClientRect()
      const x = (e.clientX - r.left - r.width / 2) * 0.18
      const y = (e.clientY - r.top - r.height / 2) * 0.28
      btn.style.transform = `translate(${x}px, ${y}px)`
    })
    btn.addEventListener('pointerleave', () => { btn.style.transform = '' })
  })
}

// The footer's wordmark rises into place once, when the footer comes into view.
const foot = document.querySelector<HTMLElement>('.foot')
if (foot) new IntersectionObserver(([e], o) => { if (e.isIntersecting) { foot.classList.add('in'); o.disconnect() } }, { threshold: 0.25 }).observe(foot)
