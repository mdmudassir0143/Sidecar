import { describe, expect, it } from 'vitest'
import { eventToInput } from '../src/lens/input'

describe('eventToInput', () => {
  it('reads a sysEvent without eventType as a tap', () => {
    expect(eventToInput({ sysEvent: { eventSource: 1 } })).toEqual({ t: 'input', input: 'tap', source: 'glasses_r' })
  })
  it('ignores audio-only envelopes', () => {
    expect(eventToInput({ audioEvent: { audioPcm: new Uint8Array(4) } })).toBeNull()
  })
  it('maps double click', () => {
    expect(eventToInput({ sysEvent: { eventType: 3, eventSource: 3 } })).toEqual({ t: 'input', input: 'double', source: 'glasses_l' })
  })
  it('maps long press from the ring to hold_start', () => {
    expect(eventToInput({ sysEvent: { eventType: 9, eventSource: 2 } })).toEqual({ t: 'input', input: 'hold_start', source: 'ring' })
  })
  it('maps long press release to hold_end', () => {
    expect(eventToInput({ sysEvent: { eventType: 10 } })).toEqual({ t: 'input', input: 'hold_end', source: 'unknown' })
  })
  it('maps text scroll events to up and down', () => {
    expect(eventToInput({ textEvent: { eventType: 2 } })?.input).toBe('down')
    expect(eventToInput({ textEvent: { eventType: 1 } })?.input).toBe('up')
  })
  it('passes the selected list index on a list tap', () => {
    expect(eventToInput({ listEvent: { currentSelectItemIndex: 2 } })).toEqual({ t: 'input', input: 'tap', source: 'unknown', index: 2 })
  })
  it('ignores lifecycle events', () => {
    expect(eventToInput({ sysEvent: { eventType: 4 } })).toBeNull()
  })
  it('ignores an empty envelope', () => {
    expect(eventToInput({})).toBeNull()
  })
})
