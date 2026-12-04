import { NotFoundError } from '@/server/errors'
import { isValidRecordId, parseDeletionReason } from '@/server/utils/deletion'
import type {
  PatientDeletionAuditContext,
  PatientDeletionResult,
  PatientRepository,
} from './patient.repository'

export class PatientService {
  constructor(private readonly repository: PatientRepository) {}

  async deletePatient(
    id: string,
    body: Record<string, unknown>,
    audit: PatientDeletionAuditContext
  ): Promise<PatientDeletionResult> {
    if (!isValidRecordId(id)) {
      throw new NotFoundError('Patient record not found')
    }

    const reason = parseDeletionReason(body)
    return this.repository.deletePatient(id, reason, audit)
  }
}
