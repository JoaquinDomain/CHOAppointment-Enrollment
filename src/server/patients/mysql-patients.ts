import type { RowDataPacket, ResultSetHeader } from 'mysql2/promise'
import { insertAuditLog } from '@/server/auth/audit'
import { executeOn, withTransaction } from '@/server/db/mysql'
import { NotFoundError } from '@/server/errors'
import type {
  PatientDeletionAuditContext,
  PatientDeletionResult,
  PatientRepository,
} from './patient.repository'

interface PatientRow extends RowDataPacket {
  id: number | string
  deleted_at: string | null
}

interface CountRow extends RowDataPacket {
  count: number | string
}

interface ActiveAppointmentRow extends RowDataPacket {
  id: number | string
  service_id: string
  appointment_date: string
  status: string
}

export class MySqlPatientRepository implements PatientRepository {
  async deletePatient(
    id: string,
    reason: string,
    audit: PatientDeletionAuditContext
  ): Promise<PatientDeletionResult> {
    const patientId = Number(id)

    return withTransaction(async connection => {
      const patientRows = await executeOn<PatientRow[]>(
        connection,
        `SELECT id, deleted_at
           FROM patients
          WHERE id = ?
          LIMIT 1
          FOR UPDATE`,
        [patientId]
      )
      const patient = patientRows[0]
      if (!patient || patient.deleted_at !== null) {
        throw new NotFoundError('Patient record not found')
      }

      const countRows = await executeOn<CountRow[]>(
        connection,
        `SELECT COUNT(*) AS count
           FROM appointments
          WHERE patient_id = ?`,
        [patientId]
      )
      const appointmentCount = Number(countRows[0]?.count ?? 0)

      // A deletion must not leave hidden active bookings consuming slots. Close
      // scheduled/confirmed appointments through the same capacity and history
      // rules used by the dashboard; completed/cancelled/no-show rows stay as
      // historical records.
      const activeRows = await executeOn<ActiveAppointmentRow[]>(
        connection,
        `SELECT id, service_id, appointment_date, status
           FROM appointments
          WHERE patient_id = ?
            AND status IN ('scheduled', 'confirmed')
          FOR UPDATE`,
        [patientId]
      )
      for (const appointment of activeRows) {
        await executeOn<ResultSetHeader>(
          connection,
          `UPDATE service_daily_capacity
              SET booked_count = IF(booked_count > 0, booked_count - 1, 0)
            WHERE service_id = ?
              AND appointment_date = ?`,
          [appointment.service_id, appointment.appointment_date]
        )
        await executeOn<ResultSetHeader>(
          connection,
          `UPDATE appointments
              SET status = 'cancelled'
            WHERE id = ?`,
          [appointment.id]
        )
        await executeOn<ResultSetHeader>(
          connection,
          `INSERT INTO appointment_status_history
             (appointment_id, from_status, to_status, changed_by_admin_id, reason)
           VALUES (?, ?, 'cancelled', ?, 'Patient record deleted by Super Admin')`,
          [appointment.id, appointment.status, audit.adminId]
        )
      }

      // Keep the patient row and every appointment, consent record, status
      // history entry, and audit entry. Only direct identifiers are replaced so
      // historical and legally required records remain referentially intact.
      const update = await executeOn<ResultSetHeader>(
        connection,
        `UPDATE patients
            SET full_name = CONCAT('Deleted patient #', id),
                first_name = 'Deleted',
                middle_name = NULL,
                last_name = CONCAT('Patient-', id),
                suffix = NULL,
                birthdate = '1900-01-01',
                gender = 'Not specified',
                civil_status = NULL,
                residential_address = 'Removed',
                contact_number = 'deleted',
                spouse_name = NULL,
                mothers_maiden_name = NULL,
                employment_status = NULL,
                primary_care_benefit_member = 0,
                yakap_registered = 0,
                yakap_facility = NULL,
                philhealth_member = 0,
                philhealth_number = NULL,
                philhealth_status = NULL,
                facility_household_number = NULL,
                pwd = 0,
                deleted_at = UTC_TIMESTAMP(),
                deleted_by = ?,
                deletion_reason = ?
          WHERE id = ?
            AND deleted_at IS NULL`,
        [audit.adminId, reason, patientId]
      )

      if (update.affectedRows !== 1) {
        throw new NotFoundError('Patient record not found')
      }

      await insertAuditLog(connection, {
        actorType: 'admin',
        actorId: audit.adminId,
        action: 'admin.patient.deleted',
        entityType: 'patient',
        entityId: String(patientId),
        ip: audit.ip,
        userAgent: audit.userAgent,
        requestId: audit.requestId,
        metadata: {
          target_patient_id: patientId,
          actor_username: audit.username,
          appointment_count: appointmentCount,
          cancelled_appointments: activeRows.length,
          deletion_reason: reason,
          result: 'anonymized',
        },
      })

      return { patientId, appointmentCount }
    })
  }
}
