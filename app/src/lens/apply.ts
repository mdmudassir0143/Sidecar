import type { ScreenModel, TextBox } from '@sidecar/shared'

export type Plan =
  | { op: 'create' | 'rebuild'; screen: ScreenModel }
  | { op: 'upgrade'; texts: { id: number; name: string; content: string }[] }
  | { op: 'none' }

/** Smallest SDK operation that turns `prev` into `next` on the glasses. */
export function planUpdate(prev: ScreenModel | null, next: ScreenModel): Plan {
  if (!prev) return { op: 'create', screen: next }
  if (prev.layout !== next.layout || prev.boxes.length !== next.boxes.length) return { op: 'rebuild', screen: next }
  const texts: { id: number; name: string; content: string }[] = []
  for (let i = 0; i < next.boxes.length; i++) {
    const a = prev.boxes[i]
    const b = next.boxes[i]
    if (a.kind !== b.kind || a.name !== b.name) return { op: 'rebuild', screen: next }
    if (b.kind === 'list') {
      if (a.kind === 'list' && a.items.join('\u0000') !== b.items.join('\u0000')) return { op: 'rebuild', screen: next }
    } else if ((a as TextBox).content !== b.content) {
      texts.push({ id: b.id, name: b.name, content: b.content })
    }
  }
  return texts.length ? { op: 'upgrade', texts } : { op: 'none' }
}
