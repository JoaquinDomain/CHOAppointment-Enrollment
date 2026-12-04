import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { ConflictError, NotFoundError, UnauthorizedError } from '@/server/errors'
import type { AdminSession } from '@/server/auth/session'

const { requireAdminSession, assertCsrfToken, getAdminUserService, service } = vi.hoisted(() => {
  const service = {
    delete: vi.fn(),
  }
  return {
    requireAdminSession: vi.fn(),
    assertCsrfToken: vi.fn(),
    getAdminUserService: vi.fn(() => service),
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

vi.mock('@/server/services', () => ({
  getAdminUserService,
}))

import { DELETE as deleteUser } from '@/app/api/admin/users/[id]/route'

function request(id = '2', body: unknown = { reason: 'former employee' }): NextRequest {
  return new NextRequest(`https://example.test/api/admin/users/${id}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

function session(role: 'admin' | 'superadmin'): AdminSession {
  return {
    sessionId: 1,
    adminId: 1,
    username: 'cho.super',
    role,
    expiresAt: new Date(Date.now() + 60_000),
  }
}

const context = { params: Promise.resolve({ id: '2' }) }

beforeEach(() => {
  requireAdminSession.mockReset()
  assertCsrfToken.mockReset()
  getAdminUserService.mockClear()
  service.delete.mockReset()
})

describe('administrator deletion authorization', () => {
  it('rejects an unauthenticated request', async () => {
    requireAdminSession.mockRejectedValue(new UnauthorizedError())

    const response = await deleteUser(request(), context)

    expect(response.status).toBe(401)
    expect(service.delete).not.toHaveBeenCalled()
  })

  it('rejects a regular administrator', async () => {
    requireAdminSession.mockResolvedValue(session('admin'))

    const response = await deleteUser(request(), context)

    expect(response.status).toBe(403)
    expect(service.delete).not.toHaveBeenCalled()
  })

  it('deletes an administrator for a Super Admin', async () => {
    requireAdminSession.mockResolvedValue(session('superadmin'))
    service.delete.mockResolvedValue({ id: 2, username: 'cho.admin', is_active: false })

    const response = await deleteUser(request(), context)

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({
      deleted: true,
      user: { id: 2, username: 'cho.admin', is_active: false },
    })
    expect(service.delete).toHaveBeenCalledWith(
      '2',
      { reason: 'former employee' },
      expect.objectContaining({ adminId: 1, username: 'cho.super' })
    )
  })

  it('returns the conflict when the last Super Admin is protected', async () => {
    requireAdminSession.mockResolvedValue(session('superadmin'))
    service.delete.mockRejectedValue(
      new ConflictError('The last active super administrator cannot be deleted', 'LAST_SUPER_ADMIN')
    )

    const response = await deleteUser(request(), context)

    expect(response.status).toBe(409)
    await expect(response.json()).resolves.toMatchObject({ code: 'LAST_SUPER_ADMIN' })
  })

  it('returns 404 for a missing account', async () => {
    requireAdminSession.mockResolvedValue(session('superadmin'))
    service.delete.mockRejectedValue(new NotFoundError('Administrator not found'))

    const response = await deleteUser(request('999'), {
      params: Promise.resolve({ id: '999' }),
    })

    expect(response.status).toBe(404)
  })
})
