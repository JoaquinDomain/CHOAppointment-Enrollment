import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const { getAppointmentService, consumeRateLimit } = vi.hoisted(() => ({
  getAppointmentService: vi.fn(),
  consumeRateLimit: vi.fn(async () => ({ allowed: true, limit: 10, remaining: 9, retryAfterSeconds: 60 })),
}))

vi.mock('@/server/appointments', async () => {
  const actual = await vi.importActual<typeof import('@/server/appointments')>('@/server/appointments')
  return { ...actual, getAppointmentService }
})

vi.mock('@/server/security/rate-limit', () => ({ consumeRateLimit }))

import { POST } from '@/app/api/appointments/route'

function request(body: unknown): NextRequest {
  return new NextRequest('https://example.test/api/appointments', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'https://example.test',
      'Sec-Fetch-Site': 'same-origin',
    },
    body: JSON.stringify(body),
  })
}

beforeEach(() => {
  process.env.TURNSTILE_ENABLED = 'true'
  process.env.TURNSTILE_SECRET_KEY = 'test-secret-key'
  process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = 'test-site-key'
  process.env.APP_URL = 'https://example.test'
  process.env.APP_SECRET = 'test-secret-that-is-longer-than-thirty-two-characters'
  getAppointmentService.mockReset()
  consumeRateLimit.mockClear()
})

describe('public appointment verification gate', () => {
  it('rejects a missing token without creating an appointment', async () => {
    const create = vi.fn(async () => ({ public_id: 'APT-1' }))
    getAppointmentService.mockReturnValue({ create })

    const response = await POST(request({
      first_name: 'Ada',
      last_name: 'Lovelace',
      service_type: 'consultation',
      appointment_date: '2026-12-09',
      data_privacy_consent: true,
    }))

    expect(response.status).toBe(400)
    await expect(response.json()).resolves.toMatchObject({
      code: 'TURNSTILE_REQUIRED',
      error: 'Please complete the human verification check and try again.',
    })
    expect(create).not.toHaveBeenCalled()
  })

  it('creates an appointment only after a valid verification', async () => {
    const create = vi.fn(async () => ({ public_id: 'APT-1' }))
    getAppointmentService.mockReturnValue({ create })
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ success: true, action: 'appointment' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    )
    vi.stubGlobal('fetch', fetchMock)

    const response = await POST(
      request({
        first_name: 'Ada',
        last_name: 'Lovelace',
        service_type: 'consultation',
        appointment_date: '2026-12-09',
        data_privacy_consent: true,
        turnstile_token: 'valid-token',
      })
    )

    expect(response.status).toBe(201)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(create).toHaveBeenCalledTimes(1)
    expect((create.mock.calls[0] as unknown as [Record<string, unknown>])[0]).toMatchObject({
      turnstile_token: 'valid-token',
    })
    vi.unstubAllGlobals()
  })
})
