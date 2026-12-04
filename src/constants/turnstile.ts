/**
 * Shared, client-safe configuration for the Cloudflare Turnstile human
 * verification used on the public booking form.
 *
 * The action binds a verification token to the booking flow. Cloudflare echoes
 * it back in the verification response, so the server can refuse a token that
 * was issued for a different purpose.
 */
export const TURNSTILE_ACTION = 'appointment'

/**
 * Error codes and patient-facing messages shared by the API and the booking
 * form. Keeping these together prevents the browser and server from drifting
 * apart when the retry flow changes.
 */
export const TURNSTILE_ERROR_CODE = {
  REQUIRED: 'TURNSTILE_REQUIRED',
  RETRY_REQUIRED: 'TURNSTILE_RETRY_REQUIRED',
  FAILED: 'TURNSTILE_FAILED',
  UNAVAILABLE: 'VERIFICATION_UNAVAILABLE',
} as const

export const TURNSTILE_MESSAGE = {
  REQUIRED: 'Please complete the human verification check and try again.',
  RETRY_REQUIRED:
    'Your verification expired or was already used. Please complete the verification again.',
  FAILED: 'Human verification failed. Please try again.',
  UNAVAILABLE:
    'Human verification is temporarily unavailable. Please try again later.',
} as const
