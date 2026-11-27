import { coin as coinOf, type MirrorData, type ScreenModel } from '@sidecar/shared'
import '@fontsource/instrument-sans/400.css'
import '@fontsource/instrument-sans/500.css'
import { eventCard, eventHtml, marketCard, marketHtml, PriceTrail } from './cards'
import './g2view.css'

/**
 * Wearing G2: a real place behind Even's frame, the live display in each lens.
 *
 * Everything is laid out on one 1600x900 stage so the frame, the lens openings and the displays always line up.
 * The photo is drawn twice at the same place on screen: blurred behind everything (your peripheral vision), and
 * near-sharp inside the lens openings (cut with a mask made from the frame itself).
 */
export type Scene = 'cafe' | 'street' | 'train' | 'office'

export const SCENES: Record<Scene, { label: string; src: string; w: number; h: number; eye: number }> = {
  cafe: { label: 'Café', src: '/pov/cafe-alt.jpg', w: 1920, h: 2891, eye: 0.3 },
  street: { label: 'Street', src: '/pov/night-street-alt.jpg', w: 1920, h: 2400, eye: 0.8 },
  train: { label: 'Train', src: '/pov/train-alt.jpg', w: 1920, h: 1273, eye: 0.5 },
  office: { label: 'Office', src: '/pov/idea-window.jpg', w: 1920, h: 1280, eye: 0.5 },
}
/** Photos: Unsplash License. Café by Clifford, street by Filip Mroz, train by Bo Kim, office by Mateusz Zatorski. */

const W = 1600, H = 900
/** The frame image on the stage, and its lens centres (in the image's own pixels). */
const FRAME = { src: '/pov/g2-frame.png', mask: '/pov/g2-lens-mask.png', w: 2080, h: 1136, s: 0.95, x: -188, y: -88 }
const LENS = { cx: [509.5, 1568].map(c => FRAME.x + c * FRAME.s), cy: FRAME.y + 566 * FRAME.s, rx: 345 * FRAME.s, ry: 332 * FRAME.s }
/** Where the cards sit on the stage: top edge, and centred on each lens. */
const CARD_TOP = 0.33 * H

export interface G2View {
  el: HTMLElement
  show(s: ScreenModel): void
  /** Live desk data: prices, holdings, open orders and alerts for the market card. */
  mirror(d: MirrorData): void
  /** A short status line in the left lens, above the card (time and context). Null hides it. */
  setStatus(text: string | null): void
  /** Clears the price line, e.g. to replay a story from the start. */
  resetMarket(): void
  /** A fixed time for the card headers instead of the real clock (the landing page tells a story at 14:47). */
  setClock(text: string | null): void
  scene(): Scene
  setScene(s: Scene): void
}

let uid = 0

export interface G2ViewOptions {
  /** 'frame': on wide screens, shrink so the whole frame shows (the landing page). Default: the lenses fill the width (Wear). */
  fit?: 'lenses' | 'frame'
}

export function createG2View(label = 'What you see wearing the glasses', initial: Scene = 'train', opts: G2ViewOptions = {}): G2View {
  const id = ++uid
  const el = document.createElement('div')
  el.className = 'g2v'
  el.setAttribute('role', 'img')
  el.setAttribute('aria-label', label)
  const pct = (v: number, of: number) => `${((v / of) * 100).toFixed(3)}%`
  el.innerHTML = `
    <div class="g2v-back"></div>
    <div class="g2v-stage">
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" overflow="visible" aria-hidden="true">
        <defs>
          <mask id="g2v-lens-${id}" maskUnits="userSpaceOnUse" x="-2000" y="-2000" width="${W + 4000}" height="${H + 4000}">
            <image href="${FRAME.mask}" x="${FRAME.x}" y="${FRAME.y}" width="${FRAME.w * FRAME.s}" height="${FRAME.h * FRAME.s}" preserveAspectRatio="none"/>
          </mask>
          <filter id="g2v-focus-${id}" x="-2%" y="-2%" width="104%" height="104%"><feGaussianBlur stdDeviation="1.7"/>
            <feComponentTransfer><feFuncR type="linear" slope="0.9"/><feFuncG type="linear" slope="0.9"/><feFuncB type="linear" slope="0.9"/></feComponentTransfer></filter>
          <filter id="g2v-worn-${id}" x="-2%" y="-2%" width="104%" height="104%"><feGaussianBlur stdDeviation="1.3"/>
            <feComponentTransfer><feFuncR type="linear" slope="0.62"/><feFuncG type="linear" slope="0.62"/><feFuncB type="linear" slope="0.62"/></feComponentTransfer></filter>
          <linearGradient id="g2v-glass-${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.08"/><stop offset="0.28" stop-color="#fff" stop-opacity="0"/>
            <stop offset="0.8" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity="0.04"/></linearGradient>
        </defs>
        <g mask="url(#g2v-lens-${id})"><image class="g2v-world" preserveAspectRatio="none" filter="url(#g2v-focus-${id})"/>
          <rect x="-2000" y="-2000" width="${W + 4000}" height="${H + 4000}" fill="url(#g2v-glass-${id})"/></g>
        <image href="${FRAME.src}" x="${FRAME.x}" y="${FRAME.y}" width="${FRAME.w * FRAME.s}" height="${FRAME.h * FRAME.s}" filter="url(#g2v-worn-${id})"/>
      </svg>
      ${LENS.cx.map(cx => `<div class="g2v-glow" style="left:${pct(cx, W)};top:${pct(LENS.cy - 20, H)}"></div>`).join('')}
      <div class="g2v-status" style="left:${pct(LENS.cx[0], W)};top:${pct(CARD_TOP - 46, H)}" hidden></div>
      ${LENS.cx.map((cx, i) => `<div class="g2v-card" data-card="${i ? 'market' : 'event'}" style="left:${pct(cx, W)};top:${pct(CARD_TOP, H)}"></div>`).join('')}
    </div>
    <p class="pov-hint">Click = tap · scroll or ↑ ↓ = swipe · Backspace = back · Esc to take them off</p>`

  const back = el.querySelector<HTMLElement>('.g2v-back')!
  const stage = el.querySelector<HTMLElement>('.g2v-stage')!
  const world = el.querySelector<SVGImageElement>('.g2v-world')!
  let scene: Scene = initial
  let current: ScreenModel | null = null
  let data: MirrorData | null = null
  let lastCoin: string | null = null
  let trail = new PriceTrail()
  let fixedClock: string | null = null
  /** The largest countdown seen for each headline, so the bar shows how much time is left. */
  const timerMax = new Map<string, number>()
  const leftCard = el.querySelector<HTMLElement>('[data-card=event]')!
  const rightCard = el.querySelector<HTMLElement>('[data-card=market]')!
  const clock = () => fixedClock ?? new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

  const paint = () => {
    if (!current) return
    const c = eventCard(current)
    let frac = 1
    if (c.timer) {
      const max = Math.max(timerMax.get(c.lg) ?? 0, c.timer.left)
      timerMax.set(c.lg, max)
      frac = max ? c.timer.left / max : 0
    }
    leftCard.innerHTML = eventHtml(c, frac, clock())
    // Right lens: the coin on screen, else the last one shown, else the first holding.
    const coin = c.coin ?? lastCoin ?? (data?.positions[0] ? coinOf(data.positions[0].symbol) : null)
    if (c.coin) lastCoin = c.coin
    const level = Number((`${c.kick} ${c.lg}`.match(/\b(?:below|above|at|hits|touches)\s+([\d,]+(?:\.\d+)?)/i)?.[1] ?? '').replace(/,/g, '')) || undefined
    const m = coin && data ? marketCard(coin, data, trail) : null
    rightCard.innerHTML = m ? marketHtml(m, level) : ''
  }

  /**
   * Wide (worn, full screen): the whole frame across the width. Narrow (the desk panel): close on the left lens,
   * so its display is big enough to read. The photo covers the view; the lens copy uses the same screen placement.
   */
  const layout = () => {
    const vw = el.clientWidth, vh = el.clientHeight
    if (!vw || !vh) return
    let s: number, ox: number, oy: number
    if (opts.fit === 'frame' && vw / vh >= 1.2) {
      // The frame across the full width, its outer edges just at the sides, as when you're wearing it.
      s = vw / (FRAME.w * FRAME.s * 0.97)
      ox = (vw - W * s) / 2
      oy = (vh - H * s) / 2
    } else if (vw / vh >= 1.5) {
      s = vw / W
      ox = 0
      oy = (vh - H * s) / 2
    } else {
      s = Math.min((0.94 * vh) / (2 * LENS.ry), (0.94 * vw) / (2 * LENS.rx))
      ox = vw / 2 - LENS.cx[0] * s
      oy = vh / 2 - LENS.cy * s
    }
    Object.assign(stage.style, { left: `${ox}px`, top: `${oy}px`, width: `${W * s}px`, height: `${H * s}px` })
    stage.style.setProperty('--u', `${s}px`)

    const p = SCENES[scene]
    const sc = Math.max(vw / p.w, vh / p.h) * 1.04
    const iw = p.w * sc, ih = p.h * sc, x = (vw - iw) / 2, y = (vh - ih) * p.eye
    Object.assign(back.style, { backgroundImage: `url('${p.src}')`, backgroundSize: `${iw}px ${ih}px`, backgroundPosition: `${x}px ${y}px` })
    world.setAttribute('href', p.src)
    world.setAttribute('x', String((x - ox) / s))
    world.setAttribute('y', String((y - oy) / s))
    world.setAttribute('width', String(iw / s))
    world.setAttribute('height', String(ih / s))
  }
  new ResizeObserver(layout).observe(el)

  const setScene = (next: Scene) => {
    scene = next
    el.dataset.scene = next
    el.setAttribute('aria-label', `${label}, ${SCENES[next].label.toLowerCase()}`)
    layout()
    // Picking a scene usually goes full screen in the same click: lay out again once the new size has landed,
    // since the resize can settle back to a size the observer already saw.
    requestAnimationFrame(layout)
  }
  setScene(initial)

  return {
    el,
    show: s => {
      if (s.layout === 'exit') return
      current = s
      paint()
    },
    mirror: d => {
      data = d
      const now = Date.now()
      for (const p of d.positions) trail.add(p.symbol, p.markPrice, now)
      paint()
    },
    setStatus: text => {
      const st = el.querySelector<HTMLElement>('.g2v-status')!
      st.hidden = !text
      st.textContent = text ?? ''
    },
    resetMarket: () => {
      trail = new PriceTrail()
      timerMax.clear()
    },
    setClock: text => {
      fixedClock = text
      paint()
    },
    scene: () => scene,
    setScene,
  }
}
