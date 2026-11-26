import { describe, expect, it } from 'vitest'
import { parseClientMsg } from '../src/index'

describe('parseClientMsg', () => {
  it('accepts a valid input message', () => {
    expect(parseClientMsg(JSON.stringify({ t: 'input', input: 'tap', source: 'ring' }))).toEqual({ t: 'input', input: 'tap', source: 'ring' })
  })
  it('accepts hello', () => {
    expect(parseClientMsg('{"t":"hello","client":"lens"}')).toEqual({ t: 'hello', client: 'lens' })
  })
  it('rejects an unknown input kind', () => {
    expect(parseClientMsg(JSON.stringify({ t: 'input', input: 'jump', source: 'ring' }))).toBeNull()
  })
  it('rejects non-JSON', () => {
    expect(parseClientMsg('not json')).toBeNull()
  })
})

describe('parseClientMsg list index', () => {
  it('keeps the selected list index on input', () => {
    expect(parseClientMsg(JSON.stringify({ t: 'input', input: 'tap', source: 'ring', index: 2 }))).toEqual({ t: 'input', input: 'tap', source: 'ring', index: 2 })
  })
})
