/**
 * The glasses seen from the front, on a table, both displays lit: the left lens shows the time and the
 * price, the right lens the rule that just fired. Drawn in code (SVG), warm out-of-focus room behind.
 */
function rand(seed: number) {
  let s = seed
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646
}

export interface ShotText {
  time: string
  date: string
  price: string
  rule: string[]
}

export function glassesShot(t: ShotText): string {
  const r = rand(11)
  const bokeh = Array.from({ length: 34 }, () => {
    const x = r() * 1000
    const y = 60 + r() * 520
    const rad = 14 + r() * 60
    const hue = 22 + r() * 22
    return `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${rad.toFixed(0)}" fill="hsl(${hue} 90% ${55 + r() * 15}%)" opacity="${(0.08 + r() * 0.3).toFixed(2)}"/>`
  }).join('')

  // Two lenses: rounded panto shapes, centres 300 and 700, y 560.
  const lens = (cx: number) => `M${cx - 150} ${560 - 60} C${cx - 150} ${560 - 135} ${cx - 95} ${560 - 140} ${cx} ${560 - 140} C${cx + 95} ${560 - 140} ${cx + 152} ${560 - 132} ${cx + 152} ${560 - 52} C${cx + 152} ${560 + 70} ${cx + 92} ${560 + 128} ${cx} ${560 + 128} C${cx - 95} ${560 + 128} ${cx - 150} ${560 + 72} ${cx - 150} ${560 - 60} Z`
  const L = lens(300)
  const R = lens(700)

  const green = '#a4f096'
  const line = (x: number, y: number, size: number, text: string, op = 1, weight = 500) =>
    `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${green}" opacity="${op}" filter="url(#glow)">${text}</text>`

  return `<svg class="shot" viewBox="0 0 1000 1140" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Even G2 glasses on a table with both displays lit: the time and the ETH price in the left lens, a rule that fired in the right lens">
  <defs>
    <linearGradient id="room" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#1b1712"/><stop offset="0.45" stop-color="#3a2a1b"/><stop offset="0.62" stop-color="#4d3520"/><stop offset="1" stop-color="#140f0b"/>
    </linearGradient>
    <linearGradient id="table" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#2c3236"/><stop offset="0.25" stop-color="#1d2225"/><stop offset="1" stop-color="#0c0e10"/>
    </linearGradient>
    <linearGradient id="glass" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#d8ecff" stop-opacity="0.16"/><stop offset="0.35" stop-color="#d8ecff" stop-opacity="0.03"/>
      <stop offset="0.7" stop-color="#9bea8f" stop-opacity="0.04"/><stop offset="1" stop-color="#d8ecff" stop-opacity="0.12"/>
    </linearGradient>
    <linearGradient id="rim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a4146"/><stop offset="0.5" stop-color="#15191c"/><stop offset="1" stop-color="#0b0d0f"/></linearGradient>
    <filter id="blurRoom"><feGaussianBlur stdDeviation="14"/></filter>
    <filter id="soft"><feGaussianBlur stdDeviation="18"/></filter>
    <filter id="glow" x="-20%" y="-40%" width="140%" height="180%">
      <feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <clipPath id="clipL"><path d="${L}"/></clipPath>
    <clipPath id="clipR"><path d="${R}"/></clipPath>
  </defs>

  <rect width="1000" height="1140" fill="url(#room)"/>
  <g filter="url(#blurRoom)">
    <rect x="0" y="120" width="1000" height="60" fill="#f2a64a" opacity="0.32"/>
    <rect x="80" y="260" width="240" height="170" rx="16" fill="#0f0c0a" opacity="0.5"/>
    <rect x="650" y="230" width="300" height="210" rx="16" fill="#0f0c0a" opacity="0.45"/>
    ${bokeh}
  </g>

  <path d="M0 690 L1000 650 L1000 1140 L0 1140 Z" fill="url(#table)"/>
  <path d="M0 690 L1000 650" stroke="#5b646b" stroke-width="3" opacity="0.6"/>
  <g opacity="0.12" stroke="#000">${Array.from({ length: 14 }, (_, i) => `<path d="M0 ${720 + i * 30} L1000 ${684 + i * 32}" stroke-width="1"/>`).join('')}</g>
  <ellipse cx="500" cy="728" rx="420" ry="34" fill="#000" opacity="0.6" filter="url(#soft)"/>

  <!-- temples, receding to the table -->
  <path d="M152 520 C120 560 80 640 46 700" stroke="#121518" stroke-width="16" fill="none" stroke-linecap="round"/>
  <path d="M848 516 C886 560 924 640 960 698" stroke="#121518" stroke-width="16" fill="none" stroke-linecap="round"/>
  <rect x="138" y="500" width="22" height="34" rx="6" fill="#b98760"/>
  <rect x="840" y="496" width="22" height="34" rx="6" fill="#b98760"/>

  <!-- glass, then the displays inside each lens -->
  <path d="${L}" fill="#0d1418" opacity="0.55"/>
  <path d="${R}" fill="#0d1418" opacity="0.55"/>
  <g clip-path="url(#clipL)">
    ${line(214, 470, 20, t.date, 0.8, 400)}
    <text x="300" y="565" font-size="96" font-weight="500" text-anchor="middle" fill="${green}" filter="url(#glow)" letter-spacing="-2">${t.time}</text>
    ${line(214, 626, 22, t.price, 0.9, 400)}
  </g>
  <g clip-path="url(#clipR)">
    ${t.rule.map((l, i) => line(610, 478 + i * 42, i === 0 ? 20 : i === 1 ? 32 : 26, l, i === 0 ? 0.75 : 1, i === 1 ? 500 : 400)).join('')}
    <rect x="610" y="618" width="150" height="6" rx="3" fill="${green}" opacity="0.25"/>
    <rect x="610" y="618" width="120" height="6" rx="3" fill="${green}" filter="url(#glow)"/>
  </g>
  <path d="${L}" fill="url(#glass)"/>
  <path d="${R}" fill="url(#glass)"/>

  <!-- frame on top -->
  <path d="${L}" fill="none" stroke="url(#rim)" stroke-width="16"/>
  <path d="${R}" fill="none" stroke="url(#rim)" stroke-width="16"/>
  <path d="${L}" fill="none" stroke="#ffffff" stroke-opacity="0.12" stroke-width="2" transform="translate(0 -5)"/>
  <path d="${R}" fill="none" stroke="#ffffff" stroke-opacity="0.12" stroke-width="2" transform="translate(0 -5)"/>
  <path d="M452 486 C470 462 530 462 548 486" stroke="url(#rim)" stroke-width="15" fill="none" stroke-linecap="round"/>
  <path d="M426 590 C440 560 462 548 478 540 M574 540 C590 548 612 560 626 590" stroke="#2a2f33" stroke-width="5" fill="none" stroke-linecap="round" opacity="0.8"/>
</svg>`
}
