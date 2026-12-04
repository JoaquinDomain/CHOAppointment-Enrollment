import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NotFoundError, ValidationError } from '@/server/errors'
import { PatientService } from '@/server/patients/patient.service'

const AUDIT = {
  adminId: 1,
  username: 'cho.super',
  ip: '203.0.113.10',
  userAgent: 'vitest',
  requestId: 'req-patient-delete',
}

const repository = {
  deletePatient: vi.fn(),
}

beforeEach(() => {
  repository.deletePatient.mockReset()
})

describe('patient deletion service', () => {
  it('rejects a malformed patient id before touching the repository', async () => {
    await expect(
      new PatientService(repository).deletePatient('../etc/passwd', { reason: 'duplicate record' }, AUDIT)
    ).rejects.toBeInstanceOf(NotFoundError)
    expect(repository.deletePatient).not.toHaveBeenCalled()
  })

  it('rejects a missing or invalid deletion reason', async () => {
    await expect(
      new PatientService(repository).deletePatient('7', {}, AUDIT)
    ).rejects.toBeInstanceOf(ValidationError)
    expect(repository.deletePatient).not.toHaveBeenCalled()
  })

  it('passes the trimmed reason and authenticated actor to the repository', async () => {
    repository.deletePatient.mockResolvedValue({ patientId: 7, appointmentCount: 2 })

    const result = await new PatientService(repository).deletePatient(
      '7',
      { reason: '  duplicate record  ' },
      AUDIT
    )

    expect(result).toEqual({ patientId: 7, appointmentCount: 2 })
    expect(repository.deletePatient).toHaveBeenCalledWith(
      '7',
      'duplicate record',
      AUDIT
    )
  })
})
