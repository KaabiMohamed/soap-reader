import { describe, expect, it } from 'vitest'
import { parseQnameKey, qnameKey } from '../src/shared/model'

describe('qnameKey', () => {
  it('round-trips a QName', () => {
    const q = { ns: 'http://example.com/calc', local: 'Add' }
    expect(parseQnameKey(qnameKey(q))).toEqual(q)
  })

  it('handles empty namespace', () => {
    expect(qnameKey({ ns: '', local: 'Foo' })).toBe('{}Foo')
    expect(parseQnameKey('{}Foo')).toEqual({ ns: '', local: 'Foo' })
  })
})
