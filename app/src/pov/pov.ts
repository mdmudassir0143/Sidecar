import type { ScreenModel } from '@sidecar/shared'
import { mirrorHtml } from '../companion/mirror'
import './pov.css'

/** Deterministic pseudo-random numbers so the scene is identical on every load. */
function rand(seed: number) {
  let s = seed
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646
}

/** An evening street, out of focus: what the wearer sees behind the display. Drawn in code. */
export function sceneSvg(): string {
  const r = rand(7)
  const bokeh = Array.from({ length: 70 }, () => {
    const warm = r() > 0.35
    const x = r() * 1600
    const y = 300 + r() * 520
    const rad = 3 + r() * r() * 26
    const color = warm ? `hsl(${32 + r() * 14} 92% ${58 + r() * 14}%)` : `hsl(${190 + r() * 30} 70% ${62 + r() * 12}%)`
    return `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${rad.toFixed(0)}" fill="${color}" opacity="${(0.12 + r() * 0.38).toFixed(2)}"/>`
  }).join('')
  const towers = Array.from({ length: 14 }, (_, i) => {
    const w = 80 + r() * 120
    const x = i * 118 - 40 + r() * 30
    const h = 220 + r() * 380
    const windows = Array.from({ length: 10 }, () => {
      const wx = x + 10 + r() * (w - 24)
      const wy = 900 - h + 20 + r() * (h - 60)
      return r() > 0.45 ? `<rect x="${wx.toFixed(0)}" y="${wy.toFixed(0)}" width="10" height="14" fill="hsl(40 80% 70%)" opacity="${(0.25 + r() * 0.5).toFixed(2)}"/>` : ''
    }).join('')
    return `<rect x="${x.toFixed(0)}" y="${(900 - h).toFixed(0)}" width="${w.toFixed(0)}" height="${h.toFixed(0)}" fill="hsl(${200 + r() * 20} 30% ${10 + r() * 8}%)"/>${windows}`
  }).join('')
  return `<svg class="pov-scene" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b1622"/><stop offset="0.55" stop-color="#1c2a3a"/><stop offset="1" stop-color="#3a2f2a"/></linearGradient>
      <linearGradient id="road" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#191d22"/><stop offset="1" stop-color="#07090b"/></linearGradient>
    </defs>
    <rect width="1600" height="900" fill="url(#sky)"/>${towers}
    <path d="M0 900 L640 610 L960 610 L1600 900 Z" fill="url(#road)"/>
    <g>${bokeh}</g>
  </svg>`
}

interface Lens { x: number; y: number; w: number; h: number; rx: number; hud: { cx: number; cy: number; w: number } }

/**
 * Two lens layouts in SVG units. Binocular: both eyes side by side, each display nudged toward the nose
 * (the two images fuse into one in front of you). Mono: one eye, for narrow frames.
 */
type Eyes = 'both' | 'one' | 'tall'
const LAYOUTS: Record<Eyes, { vb: [number, number]; align: string; lenses: Lens[] }> = {
  both: {
    vb: [1600, 900],
    align: 'xMidYMid slice',
    lenses: [
      { x: 36, y: 70, w: 744, h: 740, rx: 300, hud: { cx: 408, cy: 440, w: 500 } },
      { x: 820, y: 70, w: 744, h: 740, rx: 300, hud: { cx: 1192, cy: 440, w: 500 } },
    ],
  },
  one: {
    vb: [1000, 820],
    align: 'xMidYMid slice',
    lenses: [{ x: 50, y: 40, w: 900, h: 740, rx: 300, hud: { cx: 500, cy: 410, w: 700 } }],
  },
  tall: {
    vb: [900, 1200],
    align: 'xMidYMin slice',
    lenses: [{ x: 40, y: 60, w: 820, h: 760, rx: 300, hud: { cx: 450, cy: 440, w: 720 } }],
  },
}

let uid = 0

/** `fit`: when the view is narrower than the layout, both lenses still show (letterboxed) instead of being cropped. */
function frameSvg(mode: Eyes, id: number, fit = false): string {
  const { vb, lenses } = LAYOUTS[mode]
  const align = fit ? 'xMidYMid meet' : LAYOUTS[mode].align
  const [W, H] = vb
  // The dark inside of the frame reaches past the viewBox, so a letterboxed fit has no bright edges.
  const far = `x="-${W}" y="-${H}" width="${W * 3}" height="${H * 3}"`
  const holes = lenses.map(l => `<rect x="${l.x}" y="${l.y}" width="${l.w}" height="${l.h}" rx="${l.rx}" fill="black"/>`).join('')
  const rims = lenses
    .map(
      l => `<rect x="${l.x}" y="${l.y}" width="${l.w}" height="${l.h}" rx="${l.rx}" fill="none" stroke="#101316" stroke-opacity="0.9" stroke-width="44" filter="url(#soft-${id})"/>
      <rect x="${l.x + 14}" y="${l.y + 14}" width="${l.w - 28}" height="${l.h - 28}" rx="${l.rx - 14}" fill="url(#glare-${id})"/>`,
    )
    .join('')
  const bridge = mode === 'both'
    ? `<path d="M772 250 Q800 232 828 250 L828 360 Q800 344 772 360 Z" fill="#0b0d0f" opacity="0.9" filter="url(#soft-${id})"/>
       <path d="M700 ${H} Q800 780 900 ${H} Z" fill="#050607" opacity="0.85" filter="url(#soft-${id})"/>`
    : ''
  return `<svg class="pov-frame" viewBox="0 0 ${W} ${H}" preserveAspectRatio="${align}" overflow="visible" aria-hidden="true">
    <defs>
      <mask id="holes-${id}" maskUnits="userSpaceOnUse" ${far}><rect ${far} fill="white"/>${holes}</mask>
      <filter id="soft-${id}" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="20"/></filter>
      <radialGradient id="vig-${id}" cx="0.5" cy="0.45" r="0.75"><stop offset="0.6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.5"/></radialGradient>
      <linearGradient id="glare-${id}" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#cfe9ff" stop-opacity="0.07"/><stop offset="0.28" stop-color="#cfe9ff" stop-opacity="0"/>
        <stop offset="0.8" stop-color="#9bea8f" stop-opacity="0"/><stop offset="1" stop-color="#9bea8f" stop-opacity="0.05"/>
      </linearGradient>
    </defs>
    <rect width="${W}" height="${H}" fill="url(#vig-${id})"/>
    <rect ${far} fill="#040506" mask="url(#holes-${id})" filter="url(#soft-${id})"/>
    ${rims}${bridge}
  </svg>`
}

export interface Pov {
  el: HTMLElement
  show(s: ScreenModel): void
}

/**
 * The wearer's view: the street, the inside of the G2 frame, and the display projected into each lens.
 * Wide frames (1.6:1 and up) show both eyes; narrower frames show one lens, a tall one on a phone.
 */
export function createPov(label = 'What you see wearing the glasses'): Pov {
  const id = ++uid
  const el = document.createElement('div')
  el.className = 'pov'
  el.setAttribute('role', 'img')
  el.setAttribute('aria-label', label)
  let current: ScreenModel | null = null
  let mode: Eyes | null = null
  let fit = false

  const paint = () => {
    if (!current) return
    const html = mirrorHtml(current)
    el.querySelectorAll<HTMLElement>('[data-hud]').forEach(h => (h.innerHTML = html))
  }
  /** Places each eye's display where its lens is, using the same crop maths as the SVG's preserveAspectRatio. */
  const place = () => {
    if (!mode) return
    const { vb, align, lenses } = LAYOUTS[mode]
    const W = el.clientWidth, H = el.clientHeight
    const s = fit ? Math.min(W / vb[0], H / vb[1]) : Math.max(W / vb[0], H / vb[1])
    const ax = fit || align.startsWith('xMid') ? 0.5 : 0
    const ay = fit || align.includes('YMid') ? 0.5 : 0
    const ox = (W - vb[0] * s) * ax, oy = (H - vb[1] * s) * ay
    el.querySelectorAll<HTMLElement>('[data-hud]').forEach((h, i) => {
      const l = lenses[i]
      const k = (l.hud.w / 576) * s
      h.style.left = `${ox + (l.hud.cx - l.hud.w / 2) * s}px`
      h.style.top = `${oy + (l.hud.cy - (288 * l.hud.w) / 576 / 2) * s}px`
      h.style.transform = `scale(${k})`
    })
  }
  const layout = () => {
    const w = el.clientWidth || 1600
    const h = el.clientHeight || 900
    const r = w / h
    // Wearing them (the companion's Wear mode) is always both eyes, fitted if the screen is narrow.
    const worn = el.classList.contains('wearing')
    const next: Eyes = worn || r >= 1.6 ? 'both' : r >= 0.9 ? 'one' : 'tall'
    const nextFit = worn && r < 1600 / 900
    if (next !== mode || nextFit !== fit) {
      mode = next
      fit = nextFit
      el.dataset.eyes = next
      el.innerHTML = `${sceneSvg()}${frameSvg(next, id, fit)}${LAYOUTS[next].lenses.map(() => '<div class="pov-hud" data-hud></div>').join('')}<p class="pov-hint">Click = tap · scroll or ↑ ↓ = swipe · Backspace = back · Esc to take them off</p>`
      paint()
    }
    place()
  }
  new ResizeObserver(layout).observe(el)
  el.addEventListener('pointermove', e => {
    const b = el.getBoundingClientRect()
    el.style.setProperty('--look-x', (((e.clientX - b.left) / b.width) * 2 - 1).toFixed(3))
    el.style.setProperty('--look-y', (((e.clientY - b.top) / b.height) * 2 - 1).toFixed(3))
  })
  layout()

  return {
    el,
    show: s => {
      if (s.layout === 'exit') return
      current = s
      paint()
    },
  }
}
