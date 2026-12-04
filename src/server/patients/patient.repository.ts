export interface PatientDeletionAuditContext {
  adminId: number
  username: string
  ip: string
  userAgent: string
  requestId: string
}

export interface PatientDeletionResult {
  patientId: number
  appointmentCount: number
}

export interface PatientRepository {
  deletePatient(
    id: string,
    reason: string,
    audit: PatientDeletionAuditContext
  ): Promise<PatientDeletionResult>
}
