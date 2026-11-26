import { describe, expect, it } from 'vitest'
import type { ScreenModel, TextBox } from '@sidecar/shared'
import { planUpdate } from '../src/lens/apply'

const t = (id: number, name: string, content: string): TextBox => ({ kind: 'text', id, name, x: 0, y: 0, w: 10, h: 10, border: 0, borderColor: 0, radius: 0, padding: 0, content, capture: id === 1 })
const screen = (layout: string, a: string, b: string): ScreenModel => ({ layout, boxes: [t(1, 'main', a), t(9, 'hint', b)] })

describe('planUpdate', () => {
  it('creates on the first screen', () => {
    expect(planUpdate(null, screen('desk', 'a', 'b')).op).toBe('create')
  })
  it('upgrades only the changed text box when the layout is the same', () => {
    const r = planUpdate(screen('desk', 'a', 'b'), screen('desk', 'a2', 'b'))
    expect(r).toEqual({ op: 'upgrade', texts: [{ id: 1, name: 'main', content: 'a2' }] })
  })
  it('rebuilds when the layout changes', () => {
    expect(planUpdate(screen('desk', 'a', 'b'), screen('confirm', 'a', 'b')).op).toBe('rebuild')
  })
  it('rebuilds when list items change', () => {
    const list = (items: string[]): ScreenModel => ({ layout: 'actions', boxes: [{ kind: 'list', id: 1, name: 'acts', x: 0, y: 0, w: 10, h: 10, border: 0, borderColor: 0, radius: 0, padding: 0, capture: true, items }] })
    expect(planUpdate(list(['a']), list(['b'])).op).toBe('rebuild')
    expect(planUpdate(list(['a']), list(['a'])).op).toBe('none')
  })
  it('does nothing for an identical screen', () => {
    expect(planUpdate(screen('desk', 'a', 'b'), screen('desk', 'a', 'b'))).toEqual({ op: 'none' })
  })
})
