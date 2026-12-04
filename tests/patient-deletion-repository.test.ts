import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NotFoundError } from '@/server/errors'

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

import { MySqlPatientRepository } from '@/server/patients/mysql-patients'

const AUDIT = {
  adminId: 1,
  username: 'cho.super',
  ip: '203.0.113.10',
  userAgent: 'vitest',
  requestId: 'req-patient-repository',
}

function arrange(options: {
  patient?: { id: number; deleted_at: string | null } | null
  affectedRows?: number
  active?: Array<{ id: number; service_id: string; appointment_date: string; status: string }>
} = {}) {
  const patient = options.patient === undefined ? { id: 7, deleted_at: null } : options.patient
  executeOn.mockImplementation(async (_connection: unknown, sql: string) => {
    const statement = String(sql)
    if (statement.includes('SELECT id, deleted_at')) {
      return patient ? [patient] : []
    }
    if (statement.includes('COUNT(*) AS count')) return [{ count: 2 }]
    if (statement.includes("status IN ('scheduled', 'confirmed')")) {
      return options.active ?? []
    }
    if (statement.startsWith('UPDATE patients')) {
      return { affectedRows: options.affectedRows ?? 1 }
    }
    return { affectedRows: 1 }
  })
  withTransaction.mockImplementation(
    async (operation: (connection: unknown) => Promise<unknown>) => operation({})
  )
}

beforeEach(() => {
  executeOn.mockReset()
  withTransaction.mockReset()
  insertAuditLog.mockClear()
})

describe('patient deletion repository', () => {
  it('anonymises the patient and preserves related records in one transaction', async () => {
    arrange()

    const result = await new MySqlPatientRepository().deletePatient(
      '7',
      'duplicate record',
      AUDIT
    )

    expect(result).toEqual({ patientId: 7, appointmentCount: 2 })
    const [updateCall] = executeOn.mock.calls.filter(([, sql]) =>
      String(sql).startsWith('UPDATE patients')
    )
    const sql = String(updateCall[1])
    expect(sql).toContain('deleted_at = UTC_TIMESTAMP()')
    expect(sql).toContain('deleted_by = ?')
    expect(sql).toContain('deletion_reason = ?')
    expect(sql).toContain("contact_number = 'deleted'")
    expect(sql).toContain("first_name = 'Deleted'")
    expect(sql).not.toContain('DELETE FROM')
    expect(sql).not.toContain('residential_address = ?')
    expect(updateCall[2]).toEqual([1, 'duplicate record', 7])

    expect(insertAuditLog).toHaveBeenCalledWith(
      {},
      expect.objectContaining({
        actorType: 'admin',
        actorId: 1,
        action: 'admin.patient.deleted',
        entityType: 'patient',
        entityId: '7',
        metadata: expect.objectContaining({
          target_patient_id: 7,
          actor_username: 'cho.super',
          appointment_count: 2,
          deletion_reason: 'duplicate record',
          result: 'anonymized',
        }),
      })
    )
    const metadata = (
      insertAuditLog.mock.calls[0] as unknown as [unknown, { metadata: Record<string, unknown> }]
    )?.[1]?.metadata
    expect(JSON.stringify(metadata)).not.toContain('Juan')
    expect(JSON.stringify(metadata)).not.toContain('0917')
  })

  it('returns not found for a missing patient', async () => {
    arrange({ patient: null })

    await expect(
      new MySqlPatientRepository().deletePatient('7', 'duplicate record', AUDIT)
    ).rejects.toBeInstanceOf(NotFoundError)
    expect(insertAuditLog).not.toHaveBeenCalled()
  })

  it('returns not found for an already deleted patient instead of repeating the operation', async () => {
    arrange({ patient: { id: 7, deleted_at: '2026-12-02 00:00:00' } })

    await expect(
      new MySqlPatientRepository().deletePatient('7', 'duplicate record', AUDIT)
    ).rejects.toBeInstanceOf(NotFoundError)
    expect(insertAuditLog).not.toHaveBeenCalled()
  })

  it('cancels active appointments and releases their daily capacity', async () => {
    arrange({
      active: [
        {
          id: 11,
          service_id: 'consultation',
          appointment_date: '2026-12-10',
          status: 'scheduled',
        },
      ],
    })

    await new MySqlPatientRepository().deletePatient('7', 'duplicate record', AUDIT)

    const cancelUpdate = executeOn.mock.calls.find(
      ([, sql]) => String(sql).includes("SET status = 'cancelled'")
    )
    expect(cancelUpdate?.[2]).toEqual([11])

    const capacityUpdate = executeOn.mock.calls.find(([, sql]) =>
      String(sql).includes('UPDATE service_daily_capacity')
    )
    expect(capacityUpdate?.[2]).toEqual(['consultation', '2026-12-10'])

    const historyInsert = executeOn.mock.calls.find(([, sql]) =>
      String(sql).includes('INSERT INTO appointment_status_history')
    )
    expect(historyInsert?.[2]).toEqual([11, 'scheduled', 1])

    const metadata = (
      insertAuditLog.mock.calls[0] as unknown as [unknown, { metadata: Record<string, unknown> }]
    )?.[1]?.metadata
    expect(metadata.cancelled_appointments).toBe(1)
  })

  it('does not record success when the guarded update changes no row', async () => {
    arrange({ affectedRows: 0 })

    await expect(
      new MySqlPatientRepository().deletePatient('7', 'duplicate record', AUDIT)
    ).rejects.toBeInstanceOf(NotFoundError)
    expect(insertAuditLog).not.toHaveBeenCalled()
  })
})
