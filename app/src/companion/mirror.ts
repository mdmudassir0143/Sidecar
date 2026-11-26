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
