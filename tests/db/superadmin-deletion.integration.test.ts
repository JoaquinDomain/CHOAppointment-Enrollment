import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Pool, RowDataPacket } from 'mysql2/promise'
import {
  assertTestDatabaseSafety,
  createTestPool,
  dropTestSchema,
  hasTestDatabase,
  migrateTestDatabase,
  pointApplicationAtTestDatabase,
  resetTestDatabase,
} from './helpers'

const describeDb = hasTestDatabase ? describe : describe.skip

const PASSWORD = 'integration-password-123'
const CONTEXT = {
  ip: '203.0.113.20',
  userAgent: 'vitest-superadmin-deletion-integration',
  requestId: 'deletion-integration-request',
}

type DbModule = typeof import('@/server/db/mysql')
type AuthModule = typeof import('@/server/auth/session')
type PasswordModule = typeof import('@/server/auth/password')
type AdminRepositoryModule = typeof import('@/server/services/mysql-admin-users')
type PatientRepositoryModule = typeof import('@/server/patients/mysql-patients')
type AppointmentRepositoryModule = typeof import('@/server/appointments/mysql-appointments')
type AdminRepository = InstanceType<AdminRepositoryModule['MySqlAdminUserRepository']>

let testPool: Pool
let db: DbModule
let auth: AuthModule
let passwordModule: PasswordModule
let adminRepository: AdminRepository
let patientRepository: InstanceType<PatientRepositoryModule['MySqlPatientRepository']>
let appointmentRepository: InstanceType<AppointmentRepositoryModule['MySqlAppointmentRepository']>
let adminRepositoryModule: AdminRepositoryModule

function audit(adminId: number, username: string) {
  return {
    adminId,
    username,
    ip: CONTEXT.ip,
    userAgent: CONTEXT.userAgent,
    requestId: CONTEXT.requestId,
  }
}

async function insertAdmin(
  username: string,
  role: 'admin' | 'superadmin' = 'admin',
  isActive = true
): Promise<number> {
  const hash = await passwordModule.hashPassword(PASSWORD)
  const result = await db.dbExecute(
    `INSERT INTO administrators (username, password_hash, role, is_active)
     VALUES (?, ?, ?, ?)`,
    [username, hash, role, isActive ? 1 : 0]
  )
  return Number(result.insertId)
}

async function insertPatient(options: {
  firstName?: string
  lastName?: string
  contact?: string
  birthdate?: string
} = {}): Promise<number> {
  const firstName = options.firstName ?? 'Integration'
  const lastName = options.lastName ?? 'Patient'
  const contact = options.contact ?? '09170000000'
  const result = await db.dbExecute(
    `INSERT INTO patients
       (full_name, first_name, middle_name, last_name, suffix, birthdate, gender,
        civil_status, residential_address, contact_number, spouse_name,
        mothers_maiden_name, employment_status, primary_care_benefit_member,
        yakap_registered, yakap_facility, philhealth_member, philhealth_number,
        philhealth_status, facility_household_number, pwd)
     VALUES (?, ?, NULL, ?, NULL, ?, 'Female', 'Single', ?, ?, NULL, NULL,
             NULL, 0, 0, NULL, 0, NULL, NULL, NULL, 0)`,
    [
      `${firstName} ${lastName}`,
      firstName,
      lastName,
      options.birthdate ?? '1990-01-15',
      '123 Integration Street',
      contact,
    ]
  )
  return Number(result.insertId)
}

async function insertAppointment(patientId: number, serviceId = 'consultation'): Promise<number> {
  const publicId = `integration-${patientId}-${Date.now()}`
  const date = '2026-12-15'
  const result = await db.dbExecute(
    `INSERT INTO appointments
       (public_id, patient_id, service_id, appointment_date, appointment_time,
        consulting_facility, status)
     VALUES (?, ?, ?, ?, NULL, 'Main Health Center', 'scheduled')`,
    [publicId, patientId, serviceId, date]
  )
  await db.dbExecute(
    `INSERT INTO service_daily_capacity
       (service_id, appointment_date, capacity, booked_count)
     VALUES (?, ?, 50, 1)
     ON DUPLICATE KEY UPDATE booked_count = booked_count + 1`,
    [serviceId, date]
  )
  return Number(result.insertId)
}

async function scalar(sql: string, params: unknown[] = []): Promise<number> {
  const [rows] = await testPool.query<RowDataPacket[]>(sql, params)
  return Number(rows[0]?.value ?? 0)
}

describeDb('Super Admin deletion integration', () => {
  beforeAll(async () => {
    assertTestDatabaseSafety()
    pointApplicationAtTestDatabase()

    testPool = createTestPool()
    await dropTestSchema(testPool)
    await migrateTestDatabase()

    db = await import('@/server/db/mysql')
    auth = await import('@/server/auth/session')
    passwordModule = await import('@/server/auth/password')
    adminRepositoryModule = await import('@/server/services/mysql-admin-users')
    const patientRepositoryModule = await import('@/server/patients/mysql-patients')
    const appointmentRepositoryModule = await import('@/server/appointments/mysql-appointments')

    adminRepository = new adminRepositoryModule.MySqlAdminUserRepository()
    patientRepository = new patientRepositoryModule.MySqlPatientRepository()
    appointmentRepository = new appointmentRepositoryModule.MySqlAppointmentRepository()
  })

  beforeEach(async () => {
    await resetTestDatabase(testPool)
  })

  afterAll(async () => {
    if (db) await db.closeDatabasePool()
    if (testPool) await testPool.end()
  })

  it('creates the 0004 deletion schema', async () => {
    const [columns] = await testPool.query<RowDataPacket[]>(
      `SELECT table_name, column_name
         FROM information_schema.columns
        WHERE table_schema = DATABASE()
          AND ((table_name = 'patients' AND column_name IN
                ('deleted_at', 'deleted_by', 'deletion_reason'))
            OR (table_name = 'administrators' AND column_name IN
                ('deleted_at', 'deleted_by', 'deletion_reason')))`
    )
    expect(columns).toHaveLength(6)

    const [indexes] = await testPool.query<RowDataPacket[]>(
      `SELECT table_name, index_name
         FROM information_schema.statistics
        WHERE table_schema = DATABASE()
          AND index_name IN ('idx_patients_deleted_at', 'idx_administrators_deleted_at')`
    )
    expect(indexes).toHaveLength(2)
  })

  it('deletes an administrator, revokes sessions, and blocks later login', async () => {
    const actorId = await insertAdmin('delete-actor', 'superadmin')
    const targetId = await insertAdmin('delete-target', 'admin')
    const signedIn = await auth.authenticateAdmin('delete-target', PASSWORD, CONTEXT)

    await adminRepository.delete(String(targetId), 'former employee', audit(actorId, 'delete-actor'))

    const [targets] = await testPool.query<RowDataPacket[]>(
      `SELECT is_active, password_hash, deleted_at, deleted_by, deletion_reason
         FROM administrators
        WHERE id = ?`,
      [targetId]
    )
    expect(targets[0]).toMatchObject({
      is_active: 0,
      password_hash: 'deleted',
      deleted_by: actorId,
      deletion_reason: 'former employee',
    })
    expect(targets[0]?.deleted_at).not.toBeNull()

    expect(
      await scalar(
        `SELECT COUNT(*) AS value FROM admin_sessions
          WHERE admin_id = ? AND revoked_at IS NOT NULL`,
        [targetId]
      )
    ).toBe(1)

    await expect(
      auth.authenticateAdmin('delete-target', PASSWORD, CONTEXT)
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
    expect(await auth.validateAdminSession(signedIn.token)).toBeNull()
    expect((await adminRepository.list()).some(user => user.id === targetId)).toBe(false)

    expect(
      await scalar(
        `SELECT COUNT(*) AS value FROM audit_logs
          WHERE action = 'admin.user.deleted' AND entity_id = ?`,
        [String(targetId)]
      )
    ).toBe(1)
  })

  it('rejects self-deletion and the last active Super Admin deletion', async () => {
    const actorId = await insertAdmin('self-actor', 'superadmin')
    await expect(
      adminRepository.delete(String(actorId), 'test', audit(actorId, 'self-actor'))
    ).rejects.toMatchObject({ code: 'SELF_DELETION' })

    // Remove the first Super Admin from the active count before testing the
    // last-active guard, otherwise the actor itself is still a second active
    // Super Admin and deletion is legitimately allowed.
    await db.dbExecute('UPDATE administrators SET is_active = 0 WHERE id = ?', [actorId])

    const regularActorId = await insertAdmin('regular-actor', 'admin')
    const lastSuperId = await insertAdmin('last-super', 'superadmin')
    await expect(
      adminRepository.delete(String(lastSuperId), 'test', audit(regularActorId, 'regular-actor'))
    ).rejects.toMatchObject({ code: 'LAST_SUPER_ADMIN' })
  })

  it('does not let concurrent deletions remove every active Super Admin', async () => {
    const aId = await insertAdmin('concurrent-a', 'superadmin')
    const bId = await insertAdmin('concurrent-b', 'superadmin')
    const secondPool = createTestPool(2)

    const secondRepository = new adminRepositoryModule.MySqlAdminUserRepository(operation =>
      db.withTransactionOnPool(secondPool, operation, { retries: 0 })
    )

    try {
      await Promise.allSettled([
        adminRepository.delete(String(bId), 'concurrent test', audit(aId, 'concurrent-a')),
        secondRepository.delete(String(aId), 'concurrent test', audit(bId, 'concurrent-b')),
      ])

      const active = await scalar(
        `SELECT COUNT(*) AS value FROM administrators
          WHERE role = 'superadmin' AND is_active = 1 AND deleted_at IS NULL`
      )
      expect(active).toBeGreaterThanOrEqual(1)
    } finally {
      await secondPool.end()
    }
  })

  it('anonymises a patient and preserves/cancels linked appointments correctly', async () => {
    const actorId = await insertAdmin('patient-actor', 'superadmin')
    const patientId = await insertPatient()
    const appointmentId = await insertAppointment(patientId)

    await patientRepository.deletePatient(
      String(patientId),
      'duplicate record',
      audit(actorId, 'patient-actor')
    )

    const [patients] = await testPool.query<RowDataPacket[]>(
      `SELECT full_name, first_name, last_name, contact_number, deleted_at,
              deleted_by, deletion_reason
         FROM patients WHERE id = ?`,
      [patientId]
    )
    expect(patients[0]).toMatchObject({
      full_name: `Deleted patient #${patientId}`,
      first_name: 'Deleted',
      last_name: `Patient-${patientId}`,
      contact_number: 'deleted',
      deleted_by: actorId,
      deletion_reason: 'duplicate record',
    })
    expect(patients[0]?.deleted_at).not.toBeNull()

    const [appointments] = await testPool.query<RowDataPacket[]>(
      'SELECT status FROM appointments WHERE id = ?',
      [appointmentId]
    )
    expect(appointments[0]?.status).toBe('cancelled')

    expect(
      await scalar(
        `SELECT COUNT(*) AS value FROM appointment_status_history
          WHERE appointment_id = ? AND to_status = 'cancelled'`,
        [appointmentId]
      )
    ).toBe(1)

    expect(
      await scalar(
        `SELECT booked_count AS value FROM service_daily_capacity
          WHERE service_id = 'consultation' AND appointment_date = '2026-12-15'`
      )
    ).toBe(0)

    const visible = await appointmentRepository.listForAdmin({
      search: null,
      facility: null,
      status: null,
      date: null,
      limit: 100,
    })
    expect(visible).toEqual([])

    expect(
      await scalar(
        `SELECT COUNT(*) AS value FROM audit_logs
          WHERE action = 'admin.patient.deleted' AND entity_id = ?`,
        [String(patientId)]
      )
    ).toBe(1)

    await expect(
      patientRepository.deletePatient(
        String(patientId),
        'duplicate record',
        audit(actorId, 'patient-actor')
      )
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('rolls back patient anonymisation when a uniqueness conflict aborts the transaction', async () => {
    const actorId = await insertAdmin('rollback-actor', 'superadmin')
    const patientId = await insertPatient({ firstName: 'Rollback', lastName: 'Target' })
    const appointmentId = await insertAppointment(patientId)

    // Pre-create the exact anonymised identity the update would write. The
    // patient update must fail on the existing unique key, and the cancellation
    // and audit work must roll back with it.
    await insertPatient({
      firstName: 'Deleted',
      lastName: `Patient-${patientId}`,
      contact: 'deleted',
      birthdate: '1900-01-01',
    })

    await expect(
      patientRepository.deletePatient(
        String(patientId),
        'rollback test',
        audit(actorId, 'rollback-actor')
      )
    ).rejects.toBeTruthy()

    const [patients] = await testPool.query<RowDataPacket[]>(
      'SELECT full_name, deleted_at FROM patients WHERE id = ?',
      [patientId]
    )
    expect(patients[0]).toMatchObject({ full_name: 'Rollback Target' })
    expect(patients[0]?.deleted_at).toBeNull()

    const [appointments] = await testPool.query<RowDataPacket[]>(
      'SELECT status FROM appointments WHERE id = ?',
      [appointmentId]
    )
    expect(appointments[0]?.status).toBe('scheduled')

    expect(
      await scalar(
        `SELECT COUNT(*) AS value FROM audit_logs
          WHERE action = 'admin.patient.deleted' AND entity_id = ?`,
        [String(patientId)]
      )
    ).toBe(0)
  })
})
