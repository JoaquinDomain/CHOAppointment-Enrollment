import type { PatientRepository } from './patient.repository'
import { MySqlPatientRepository } from './mysql-patients'
import { PatientService } from './patient.service'

export type {
  PatientDeletionAuditContext,
  PatientDeletionResult,
  PatientRepository,
} from './patient.repository'
export { PatientService } from './patient.service'

let cachedRepository: PatientRepository | null = null

export function getPatientRepository(): PatientRepository {
  if (!cachedRepository) {
    cachedRepository = new MySqlPatientRepository()
  }
  return cachedRepository
}

export function getPatientService(): PatientService {
  return new PatientService(getPatientRepository())
}
