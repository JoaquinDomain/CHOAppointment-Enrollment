import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { ForbiddenError, NotFoundError, UnauthorizedError } from '@/server/errors'
import type { AdminSession } from '@/server/auth/session'

const { requireAdminSession, assertCsrfToken, getPatientService, service } = vi.hoisted(() => {
  const service = {
    deletePatient: vi.fn(),
  }
  return {
    requireAdminSession: vi.fn(),
    assertCsrfToken: vi.fn(),
    getPatientService: vi.fn(() => service),
    service,
  }
})

vi.mock('@/server/auth/session', async importOriginal => {
  const actual = await importOriginal<typeof import('@/server/auth/session')>()
  return {
    ...actual,
    requireAdminSession,
    assertCsrfToken,
  }
})

vi.mock('@/server/security/rate-limit', () => ({
  consumeRateLimit: vi.fn(async () => ({
    allowed: true,
    limit: 10,
    remaining: 9,
    retryAfterSeconds: 60,
  })),
}))

vi.mock('@/server/patients', () => ({
  getPatientService,
}))

import { DELETE as deletePatient } from '@/app/api/admin/patients/[id]/route'

function request(id = '7', body: unknown = { reason: 'duplicate record' }): NextRequest {
  return new NextRequest(`https://example.test/api/admin/patients/${id}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

function session(role: 'admin' | 'superadmin'): AdminSession {
  return {
    sessionId: 1,
    adminId: 3,
    username: 'cho.super',
    role,
    expiresAt: new Date(Date.now() + 60_000),
  }
}

const context = { params: Promise.resolve({ id: '7' }) }

beforeEach(() => {
  requireAdminSession.mockReset()
  assertCsrfToken.mockReset()
  getPatientService.mockClear()
  service.deletePatient.mockReset()
})

describe('patient deletion authorization', () => {
  it('rejects an unauthenticated request', async () => {
    requireAdminSession.mockRejectedValue(new UnauthorizedError())

    const response = await deletePatient(request(), context)

    expect(response.status).toBe(401)
    expect(service.deletePatient).not.toHaveBeenCalled()
  })

  it('rejects a regular administrator', async () => {
    requireAdminSession.mockResolvedValue(session('admin'))

    const response = await deletePatient(request(), context)

    expect(response.status).toBe(403)
    expect(service.deletePatient).not.toHaveBeenCalled()
  })

  it('rejects a request whose session role cannot be trusted', async () => {
    requireAdminSession.mockRejectedValue(new ForbiddenError())

    const response = await deletePatient(request(), context)

    expect(response.status).toBe(403)
    expect(service.deletePatient).not.toHaveBeenCalled()
  })

  it('deletes a patient for an authenticated Super Admin', async () => {
    requireAdminSession.mockResolvedValue(session('superadmin'))
    service.deletePatient.mockResolvedValue({ patientId: 7, appointmentCount: 2 })

    const response = await deletePatient(request(), context)

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({
      deleted: true,
      patient_id: 7,
      appointments_preserved: 2,
    })
    expect(service.deletePatient).toHaveBeenCalledWith(
      '7',
      { reason: 'duplicate record' },
      expect.objectContaining({
        adminId: 3,
        username: 'cho.super',
        requestId: expect.any(String),
      })
    )
  })

  it('returns 404 when the patient is missing', async () => {
    requireAdminSession.mockResolvedValue(session('superadmin'))
    service.deletePatient.mockRejectedValue(new NotFoundError('Patient record not found'))

    const response = await deletePatient(request('999'), {
      params: Promise.resolve({ id: '999' }),
    })

    expect(response.status).toBe(404)
  })
})
