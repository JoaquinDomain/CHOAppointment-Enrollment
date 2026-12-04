import { ValidationError } from '@/server/errors'

export const MIN_DELETION_REASON_LENGTH = 5
export const MAX_DELETION_REASON_LENGTH = 500

const DELETION_FIELDS = new Set(['reason'])

export function isValidRecordId(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9][0-9]{0,19}$/.test(value)
}

/**
 * Reads the mandatory deletion reason from a request body.
 *
 * Keeping the reason validation in one place ensures both record types apply
 * the same minimum length and reject accidental or unexplained deletions.
 */
export function parseDeletionReason(body: Record<string, unknown>): string {
  for (const key of Object.keys(body)) {
    if (!DELETION_FIELDS.has(key)) {
      throw new ValidationError(`Unknown field: ${key}`)
    }
  }

  if (typeof body.reason !== 'string') {
    throw new ValidationError('A deletion reason is required')
  }

  const reason = body.reason.trim()
  if (reason.length < MIN_DELETION_REASON_LENGTH) {
    throw new ValidationError(
      `Deletion reason must be at least ${MIN_DELETION_REASON_LENGTH} characters`
    )
  }
  if (reason.length > MAX_DELETION_REASON_LENGTH) {
    throw new ValidationError(
      `Deletion reason must be at most ${MAX_DELETION_REASON_LENGTH} characters`
    )
  }

  return reason
}
