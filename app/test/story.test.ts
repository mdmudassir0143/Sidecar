import { describe, expect, it } from 'vitest'
import { renderScreen } from '@sidecar/shared'
import { hero, steps } from '../src/story/fixtures'

const text = (f: { view: Parameters<typeof renderScreen>[0]; ctx: Parameters<typeof renderScreen>[1] }) =>
  renderScreen(f.view, f.ctx).boxes.map(b => (b.kind === 'text' ? b.content : b.items.join('\n'))).join('\n')

describe('story fixtures', () => {
  it('hero is the desk while away', () => {
    expect(text(hero)).toContain('AWAY 47m')
  })
  it('has four steps in order, each rendered by the real lens renderer', () => {
    expect(steps.map(s => s.title)).toEqual(['Step away', 'It fires', 'One tap', 'Tilt lock'])
    expect(text(steps[0].frame)).toContain('close ETH below 3,100.0')
    expect(text(steps[1].frame)).toContain('RULE  ETH below 3,100.0, now 3,098.0')
    expect(text(steps[2].frame)).toContain('Filled')
    expect(text(steps[3].frame)).toContain('TILT LOCK  9:58')
  })
})
