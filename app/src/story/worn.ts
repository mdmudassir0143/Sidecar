import { sceneSvg } from '../pov/pov'

/**
 * What you see wearing the G2: the street out of focus, the sage frame close to your eyes,
 * and the display as green light floating in the middle of each lens. Drawn in one SVG so the
 * text always sits in the lens, at any size.
 */
const W = 1600, H = 900
const LENSES = [{ cx: 455, cy: 430 }, { cx: 1145, cy: 430 }]
const LW = 640, LH = 600

/** The G2's panto shape: a flatter brow, a full round bottom. */
function lensPath(cx: number, cy: number, inset = 0) {
  const w = LW / 2 - inset, h = LH / 2 - inset
  const top = cy - h, bot = cy + h, l = cx - w, r = cx + w
  return `M ${l} ${cy - h * 0.25}
    C ${l} ${top + h * 0.05}, ${cx - w * 0.55} ${top}, ${cx} ${top}
    C ${cx + w * 0.55} ${top}, ${r} ${top + h * 0.05}, ${r} ${cy - h * 0.25}
    C ${r} ${cy + h * 0.6}, ${cx + w * 0.6} ${bot}, ${cx} ${bot}
    C ${cx - w * 0.6} ${bot}, ${l} ${cy + h * 0.6}, ${l} ${cy - h * 0.25} Z`
}

function hud(cx: number, cy: number) {
  return `<g class="worn-hud" transform="translate(${cx} ${cy - 40})" text-anchor="middle">
    <text y="-58" class="worn-sm">Rule hit · ETH below 3,100</text>
    <text y="0" class="worn-lg">Close 0.5 ETH?</text>
    <text y="48" class="worn-md">now 3,098.0 · about $1,549</text>
    <g transform="translate(0 92)">
      <rect x="-110" y="-4" width="220" height="4" rx="2" class="worn-track"/>
      <rect x="-110" y="-4" width="220" height="4" rx="2" class="worn-bar" data-worn-bar/>
    </g>
    <text y="132" class="worn-sm"><tspan>tap = now · swipe = skip · </tspan><tspan data-worn-secs>8</tspan><tspan>s</tspan></text>
  </g>`
}

export function createWorn(): HTMLElement {
  const el = document.createElement('div')
  el.className = 'worn'
  el.setAttribute('role', 'img')
  el.setAttribute('aria-label', 'Wearing the G2 on an evening street. Both lenses show: rule hit, ETH below 3,100, close 0.5 ETH? Tap now or swipe to skip.')
  const holes = LENSES.map(l => `<path d="${lensPath(l.cx, l.cy)}" fill="black"/>`).join('')
  const rims = LENSES.map(l => `
    <path d="${lensPath(l.cx, l.cy, -18)}" fill="none" stroke="#3f4c42" stroke-width="52" filter="url(#worn-near)"/>
    <path d="${lensPath(l.cx, l.cy, 6)}" fill="none" stroke="#a9b8ab" stroke-opacity="0.35" stroke-width="2.5" filter="url(#worn-edge)"/>
    <path d="${lensPath(l.cx, l.cy, 20)}" fill="url(#worn-glass)"/>`).join('')
  el.innerHTML = `${sceneSvg()}
  <svg class="worn-frame" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <mask id="worn-holes"><rect width="${W}" height="${H}" fill="white"/>${holes}</mask>
      <filter id="worn-near" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="4"/></filter>
      <filter id="worn-far" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="22"/></filter>
      <filter id="worn-edge"><feGaussianBlur stdDeviation="1.5"/></filter>
      <filter id="worn-glow" x="-20%" y="-60%" width="140%" height="220%">
        <feGaussianBlur in="SourceGraphic" stdDeviation="6" result="b"/>
        <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
      </filter>
      <linearGradient id="worn-glass" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#d8ecff" stop-opacity="0.08"/><stop offset="0.3" stop-color="#d8ecff" stop-opacity="0"/>
        <stop offset="1" stop-color="#8df07c" stop-opacity="0.04"/>
      </linearGradient>
      <radialGradient id="worn-vig" cx="0.5" cy="0.48" r="0.7"><stop offset="0.55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.55"/></radialGradient>
    </defs>
    <rect width="${W}" height="${H}" fill="url(#worn-vig)"/>
    <rect width="${W}" height="${H}" fill="#0b0f0c" opacity="0.94" mask="url(#worn-holes)" filter="url(#worn-far)"/>
    ${rims}
    <path d="M 760 250 Q 800 226 840 250 L 846 300 Q 800 282 754 300 Z" fill="#3f4c42" filter="url(#worn-near)"/>
    <path d="M 742 610 q 14 70 4 120" stroke="#cfd8d0" stroke-opacity="0.18" stroke-width="18" stroke-linecap="round" fill="none" filter="url(#worn-near)"/>
    <path d="M 858 610 q -14 70 -4 120" stroke="#cfd8d0" stroke-opacity="0.18" stroke-width="18" stroke-linecap="round" fill="none" filter="url(#worn-near)"/>
    <g filter="url(#worn-glow)">${LENSES.map(l => hud(l.cx, l.cy)).join('')}</g>
  </svg>`

  // The countdown runs from 10 to 0 and starts again, the way a real decision card counts.
  const secs = [...el.querySelectorAll<SVGTSpanElement>('[data-worn-secs]')]
  const bars = [...el.querySelectorAll<SVGRectElement>('[data-worn-bar]')]
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  const draw = (left: number) => {
    secs.forEach(s => (s.textContent = String(Math.ceil(left))))
    bars.forEach(b => b.setAttribute('width', String(Math.max(0, 220 * (left / 10)))))
  }
  if (reduce) draw(8)
  else {
    const t0 = performance.now()
    const loop = (t: number) => {
      draw(10 - (((t - t0) / 1000) % 10))
      requestAnimationFrame(loop)
    }
    requestAnimationFrame(loop)
  }
  return el
}
