import type { ScreenModel } from '@sidecar/shared'
import { mirrorHtml } from '../companion/mirror'
import './pov.css'

/** Deterministic pseudo-random numbers so the scene is identical on every load. */
function rand(seed: number) {
  let s = seed
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646
}

/** An evening street, out of focus: what the wearer sees behind the HUD. Drawn, not photographed. */
function sceneSvg(): string {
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
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#0b1622"/><stop offset="0.55" stop-color="#1c2a3a"/><stop offset="1" stop-color="#3a2f2a"/>
      </linearGradient>
      <linearGradient id="road" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#191d22"/><stop offset="1" stop-color="#07090b"/>
      </linearGradient>
    </defs>
    <rect width="1600" height="900" fill="url(#sky)"/>
    ${towers}
    <path d="M0 900 L640 610 L960 610 L1600 900 Z" fill="url(#road)"/>
    <g class="pov-bokeh">${bokeh}</g>
  </svg>`
}

/** Inside of the G2 frame as seen while wearing it: two rounded lenses, rims, nose bridge, dark periphery. */
const FRAME = `<svg class="pov-frame" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <defs>
    <mask id="pov-lenses">
      <rect width="1600" height="900" fill="white"/>
      <rect x="10" y="60" width="790" height="760" rx="330" fill="black"/>
      <rect x="800" y="60" width="790" height="760" rx="330" fill="black"/>
    </mask>
    <radialGradient id="pov-vignette" cx="0.5" cy="0.48" r="0.75">
      <stop offset="0.55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.55"/>
    </radialGradient>
    <filter id="pov-soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="22"/></filter>
  </defs>
  <rect width="1600" height="900" fill="url(#pov-vignette)"/>
  <rect width="1600" height="900" fill="#040506" mask="url(#pov-lenses)" filter="url(#pov-soft)"/>
  <rect x="10" y="60" width="790" height="760" rx="330" fill="none" stroke="#101316" stroke-opacity="0.85" stroke-width="40" filter="url(#pov-soft)"/>
  <rect x="800" y="60" width="790" height="760" rx="330" fill="none" stroke="#101316" stroke-opacity="0.85" stroke-width="40" filter="url(#pov-soft)"/>
  <rect x="36" y="84" width="738" height="712" rx="306" fill="none" stroke="rgba(255,255,255,0.06)" stroke-width="2"/>
  <rect x="826" y="84" width="738" height="712" rx="306" fill="none" stroke="rgba(255,255,255,0.06)" stroke-width="2"/>
  <path d="M776 230 Q800 214 824 230 L824 330 Q800 316 776 330 Z" fill="#0b0d0f" opacity="0.85" filter="url(#pov-soft)"/>
  <path d="M690 900 Q800 770 910 900 Z" fill="#050607" opacity="0.8" filter="url(#pov-soft)"/>
</svg>`

export interface Pov {
  el: HTMLElement
  show(s: ScreenModel): void
}

/** The wearer's view: the world, the G2 frame, and the green display floating in front. */
export function createPov(label = 'What you see wearing the glasses'): Pov {
  const el = document.createElement('div')
  el.className = 'pov'
  el.setAttribute('role', 'img')
  el.setAttribute('aria-label', label)
  el.innerHTML = `${sceneSvg()}${FRAME}<div class="pov-hud"><div class="pov-hud-inner"></div></div>`
  const hud = el.querySelector<HTMLElement>('.pov-hud')!
  const inner = el.querySelector<HTMLElement>('.pov-hud-inner')!
  new ResizeObserver(() => inner.style.setProperty('--k', String(hud.clientWidth / 576))).observe(hud)
  return {
    el,
    show: s => {
      if (s.layout === 'exit') return
      inner.innerHTML = mirrorHtml(s)
    },
  }
}
