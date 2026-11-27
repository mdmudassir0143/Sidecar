import type { ScreenModel } from '@sidecar/shared'

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** The lens as HTML, in the G2's own 576×288 pixel space. Same ScreenModel the glasses get. */
export function mirrorHtml(s: ScreenModel): string {
  return s.boxes
    .map(b => {
      const style = [
        `left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px`,
        `border-width:${b.border}px`,
        `border-radius:${b.radius}px`,
        `padding:${b.padding}px`,
        `--edge:${(b.borderColor / 15).toFixed(2)}`,
      ].join(';')
      const body = b.kind === 'text'
        ? esc(b.content)
        : `<ul>${b.items.map((it, i) => `<li${i === 0 ? ' class="sel"' : ''}>${esc(it)}</li>`).join('')}</ul>`
      return `<div class="box" style="${style}">${body}</div>`
    })
    .join('')
}

export function renderMirror(el: HTMLElement, s: ScreenModel): void {
  el.innerHTML = mirrorHtml(s)
}

/** A scaled lens: draws in G2 pixels (576×288) and fits its frame's width. */
export function createLens(label = 'What the glasses show'): { frame: HTMLElement; show(s: ScreenModel): void } {
  const frame = document.createElement('div')
  frame.className = 'lens'
  const inner = document.createElement('div')
  inner.className = 'lens-inner'
  inner.setAttribute('role', 'img')
  inner.setAttribute('aria-label', label)
  frame.append(inner)
  // An inner margin keeps the display's own boxes clear of the lens's rounded edge.
  new ResizeObserver(() => {
    const w = frame.clientWidth, h = frame.clientHeight || w / 2
    const pad = Math.round(Math.min(w, h * 2) * 0.035)
    const k = Math.min((w - 2 * pad) / 576, (h - 2 * pad) / 288)
    inner.style.setProperty('--k', String(k))
    inner.style.left = `${(w - 576 * k) / 2}px`
    inner.style.top = `${(h - 288 * k) / 2}px`
  }).observe(frame)
  return { frame, show: s => renderMirror(inner, s) }
}
