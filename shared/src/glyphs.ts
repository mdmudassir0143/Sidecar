// Verified in the simulator (docs/notes/simulator-spike.md). ▓ ░ ✓ ✕ ⏸ do NOT render.
export const G = {
  up: '▲',
  down: '▼',
  full: '█',
  empty: '▒',
  dot: '●',
  ring: '○',
  sep: '·',
  minus: '−',
} as const

export const ALLOWED_GLYPHS: string = Object.values(G).join('') + '—±≥≤€→│■□'
