import { describe, expect, it, vi } from 'vitest'
import type { ScreenModel } from '@sidecar/shared'

vi.mock('@evenrealities/even_hub_sdk', () => {
  class Box { constructor(public props: Record<string, unknown>) {} }
  return {
    CreateStartUpPageContainer: Box, RebuildPageContainer: Box, TextContainerProperty: Box,
    TextContainerUpgrade: Box, ListContainerProperty: Box, ListItemContainerProperty: Box,
  }
})
const { LensDriver } = await import('../src/lens/driver')

const screen = (layout: string, content = 'x'): ScreenModel => ({
  layout,
  boxes: [{ kind: 'text', id: 1, name: 'main', x: 0, y: 0, w: 10, h: 10, border: 0, borderColor: 0, radius: 0, padding: 0, content, capture: true }],
})

function fakeBridge(over: Partial<Record<string, unknown>> = {}) {
  return {
    createStartUpPageContainer: vi.fn(async () => 0),
    rebuildPageContainer: vi.fn(async () => true),
    textContainerUpgrade: vi.fn(async () => true),
    shutDownPageContainer: vi.fn(async () => true),
    ...over,
  }
}

describe('LensDriver', () => {
  it('rebuilds when create fails because the page already exists after a reload', async () => {
    const b = fakeBridge({ createStartUpPageContainer: vi.fn(async () => 1) })
    const d = new LensDriver(b as never)
    d.apply(screen('desk'))
    await d.idle()
    expect(b.rebuildPageContainer).toHaveBeenCalledTimes(1)
  })
  it('keeps applying screens when one SDK call never resolves', async () => {
    vi.useFakeTimers()
    const b = fakeBridge({ rebuildPageContainer: vi.fn().mockReturnValueOnce(new Promise(() => {})).mockResolvedValue(true) })
    const d = new LensDriver(b as never)
    d.apply(screen('desk'))
    d.apply(screen('confirm'))
    d.apply(screen('result'))
    await vi.advanceTimersByTimeAsync(5000)
    await d.idle()
    expect(b.rebuildPageContainer).toHaveBeenCalledTimes(2)
    vi.useRealTimers()
  })
  it('re-sends the full screen after a failed call instead of an upgrade', async () => {
    const b = fakeBridge({ rebuildPageContainer: vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true) })
    const d = new LensDriver(b as never)
    d.apply(screen('desk', 'a'))
    d.apply(screen('confirm', 'b'))
    d.apply(screen('confirm', 'c'))
    await d.idle()
    expect(b.textContainerUpgrade).not.toHaveBeenCalled()
    expect(b.rebuildPageContainer).toHaveBeenCalledTimes(2)
  })
})
