import { describe, expect, it } from 'vitest'
import { ValidationError } from '@/server/errors'
import {
  isValidRecordId,
  parseDeletionReason,
} from '@/server/utils/deletion'

describe('deletion input validation', () => {
  it('accepts a positive numeric record identifier only', () => {
    expect(isValidRecordId('1')).toBe(true)
    expect(isValidRecordId('9007199254740991')).toBe(true)
    expect(isValidRecordId('0')).toBe(false)
    expect(isValidRecordId('01')).toBe(false)
    expect(isValidRecordId('../etc/passwd')).toBe(false)
    expect(isValidRecordId(7)).toBe(false)
  })

  it('trims and returns an acceptable reason', () => {
    expect(parseDeletionReason({ reason: '  duplicate record  ' })).toBe(
      'duplicate record'
    )
  })

  it.each([
    {},
    { reason: '' },
    { reason: '     ' },
    { reason: 'oops' },
    { reason: 'x'.repeat(501) },
    { reason: 123 },
    { reason: 'duplicate record', extra: true },
  ])('rejects an invalid reason: %s', body => {
    expect(() => parseDeletionReason(body as Record<string, unknown>)).toThrow(
      ValidationError
    )
  })
})
