import { G } from './glyphs'

const withCommas = (n: number, dp: number) =>
  n.toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp })

/** +$42.10, −$212.00, −$5,432 (no cents at ≥ $1,000). */
export function fmtUsd(n: number): string {
  const abs = Math.abs(n)
  const sign = n < 0 ? G.minus : '+'
  return `${sign}$${withCommas(abs, abs >= 1000 ? 0 : 2)}`
}

/** 59,699 · 3,182.4 · 187.42 */
export function fmtPrice(n: number): string {
  if (n >= 10_000) return withCommas(n, 0)
  if (n >= 1_000) return withCommas(n, 1)
  return withCommas(n, 2)
}

/** ▲0.8% / ▼1.2% from a fraction. */
export function fmtPct(fraction: number): string {
  const arrow = fraction < 0 ? G.down : G.up
  return `${arrow}${(Math.abs(fraction) * 100).toFixed(1)}%`
}

/** 0.25, 1, 0.001 — no trailing zeros. */
export function fmtQty(n: number): string {
  return String(Number(n.toFixed(8)))
}

/** m:ss */
export function countdown(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function bar(fraction: number, width = 10): string {
  const f = Math.min(1, Math.max(0, fraction))
  const full = Math.round(f * width)
  return G.full.repeat(full) + G.empty.repeat(width - full)
}

export const coin = (symbol: string) => symbol.replace(/USDT$/, '')
