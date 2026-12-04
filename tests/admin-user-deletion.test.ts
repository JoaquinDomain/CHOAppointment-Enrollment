import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ConflictError, NotFoundError, ValidationError } from '@/server/errors'
import { AdminUserService } from '@/server/services/admin-user.service'
import type { AdminUser } from '@/types/admin'

const { executeOn, withTransaction, insertAuditLog } = vi.hoisted(() => ({
  executeOn: vi.fn(),
  withTransaction: vi.fn(),
  insertAuditLog: vi.fn(async () => undefined),
}))

vi.mock('@/server/db/mysql', () => ({
  dbQuery: vi.fn(),
  dbExecute: vi.fn(),
  executeOn,
  withTransaction,
  isDatabaseConnectivityError: () => false,
  isUniqueConstraintError: () => false,
}))

vi.mock('@/server/auth/audit', () => ({
  insertAuditLog,
}))

vi.mock('@/server/auth/password', () => ({
  hashPassword: vi.fn(async (password: string) => `hashed:${password}`),
  MIN_PASSWORD_LENGTH: 12,
  MAX_PASSWORD_LENGTH: 200,
}))

import { MySqlAdminUserRepository } from '@/server/services/mysql-admin-users'

const AUDIT = {
  adminId: 1,
  username: 'cho.super',
  ip: '203.0.113.10',
  userAgent: 'vitest',
  requestId: 'req-admin-delete',
}

function adminRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 2,
    username: 'cho.admin',
    display_name: 'CHO Admin',
    role: 'admin',
    is_active: 1,
    deleted_at: null,
    created_at: '2026-01-01 08:00:00.000000',
    updated_at: '2026-01-01 08:00:00.000000',
    last_login_at: null,
    ...overrides,
  }
}

function arrange(target: ReturnType<typeof adminRow>, activeSuperAdmins: Array<{ id: number }> = []) {
  executeOn.mockImplementation(async (_connection: unknown, sql: string) => {
    const statement = String(sql)
    if (statement.includes('SELECT id') && statement.includes("role = 'superadmin'")) {
      return activeSuperAdmins
    }
    if (statement.includes('FROM administrators') && statement.includes('FOR UPDATE')) {
      return [target]
    }
    if (statement.startsWith('UPDATE admin_sessions')) return { affectedRows: 1 }
    if (statement.startsWith('UPDATE administrators')) return { affectedRows: 1 }
    return { affectedRows: 1 }
  })
  withTransaction.mockImplementation(
    async (operation: (connection: unknown) => Promise<unknown>) => operation({})
  )
}

const repository = new MySqlAdminUserRepository()

beforeEach(() => {
  executeOn.mockReset()
  withTransaction.mockReset()
  insertAuditLog.mockClear()
})

describe('administrator deletion repository', () => {
  it('revokes sessions, soft-deletes the account, and records an audit event', async () => {
    arrange(adminRow())

    const deleted = await repository.delete('2', 'former employee', AUDIT)

    expect(deleted).toEqual(expect.objectContaining({ id: 2, is_active: false }))
    const sessionRevoke = executeOn.mock.calls.find(([, sql]) =>
      String(sql).startsWith('UPDATE admin_sessions')
    )
    expect(sessionRevoke?.[2]).toEqual([2])

    const accountUpdate = executeOn.mock.calls.find(([, sql]) =>
      String(sql).startsWith('UPDATE administrators')
    )
    expect(accountUpdate?.[1]).toContain('deleted_at = UTC_TIMESTAMP()')
    expect(accountUpdate?.[1]).toContain("password_hash = 'deleted'")
    expect(accountUpdate?.[1]).toContain('deleted_by = ?')
    expect(accountUpdate?.[1]).toContain('deletion_reason = ?')
    expect(accountUpdate?.[2]).toEqual([1, 'former employee', 2])

    expect(insertAuditLog).toHaveBeenCalledWith(
      {},
      expect.objectContaining({
        actorType: 'admin',
        actorId: 1,
        action: 'admin.user.deleted',
        entityType: 'administrator',
        entityId: '2',
        metadata: expect.objectContaining({
          target_username: 'cho.admin',
          actor_username: 'cho.super',
          target_administrator_id: 2,
          previous_role: 'admin',
          deletion_reason: 'former employee',
          result: 'deleted',
        }),
      })
    )
    const serialised = JSON.stringify(
      (insertAuditLog.mock.calls[0] as unknown as [unknown, { metadata: unknown }])?.[1]
    )
    expect(serialised).not.toMatch(/password|hash|token/i)
  })

  it('refuses to delete the current account', async () => {
    arrange(adminRow({ id: 1, username: 'cho.super' }))

    await expect(repository.delete('1', 'reason', AUDIT)).rejects.toMatchObject({
      code: 'SELF_DELETION',
    })
    expect(
      executeOn.mock.calls.some(([, sql]) => String(sql).startsWith('UPDATE administrators'))
    ).toBe(false)
  })

  it('refuses to delete the last active Super Admin', async () => {
    arrange(adminRow({ id: 2, role: 'superadmin' }), [{ id: 2 }])

    await expect(repository.delete('2', 'reason', AUDIT)).rejects.toBeInstanceOf(ConflictError)
    expect(
      executeOn.mock.calls.some(([, sql]) => String(sql).startsWith('UPDATE administrators'))
    ).toBe(false)
  })

  it('allows an active Super Admin to be deleted when another remains', async () => {
    arrange(adminRow({ id: 2, role: 'superadmin' }), [{ id: 1 }, { id: 2 }])

    await expect(repository.delete('2', 'handover', AUDIT)).resolves.toEqual(
      expect.objectContaining({ id: 2, is_active: false })
    )
    expect(insertAuditLog).toHaveBeenCalled()
  })

  it('returns not found for a missing or already deleted account', async () => {
    arrange(adminRow({ deleted_at: '2026-12-02 00:00:00' }))

    await expect(repository.delete('2', 'reason', AUDIT)).rejects.toBeInstanceOf(NotFoundError)
    expect(insertAuditLog).not.toHaveBeenCalled()
  })
})

describe('administrator deletion service', () => {
  it('validates the id and reason before touching the repository', async () => {
    const serviceRepository = {
      list: vi.fn(),
      countActiveSuperAdmins: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      listAudit: vi.fn(),
    }
    const service = new AdminUserService(serviceRepository)

    await expect(service.delete('../etc/passwd', { reason: 'reason' }, AUDIT)).rejects.toBeInstanceOf(
      NotFoundError
    )
    await expect(service.delete('2', { reason: 'no' }, AUDIT)).rejects.toBeInstanceOf(
      ValidationError
    )
    expect(serviceRepository.delete).not.toHaveBeenCalled()
  })

  it('passes the validated reason to the repository', async () => {
    const serviceRepository = {
      list: vi.fn(),
      countActiveSuperAdmins: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(async () => ({ id: 2 } as AdminUser)),
      listAudit: vi.fn(),
    }
    const service = new AdminUserService(serviceRepository)

    await expect(service.delete('2', { reason: '  former employee  ' }, AUDIT)).resolves.toEqual({
      id: 2,
    })
    expect(serviceRepository.delete).toHaveBeenCalledWith('2', 'former employee', AUDIT)
  })
})
