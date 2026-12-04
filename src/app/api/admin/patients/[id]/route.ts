import type { NextRequest } from 'next/server'
import {
  assertCsrfToken,
  requireAdminRole,
  requireAdminSession,
} from '@/server/auth/session'
import {
  assertTrustedOrigin,
  getClientIp,
  getRequestId,
  getUserAgent,
  readJsonBody,
} from '@/server/http/request'
import { errorResponse, jsonResponse } from '@/server/http/responses'
import { getPatientService } from '@/server/patients'
import { consumeRateLimit } from '@/server/security/rate-limit'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

interface RouteContext {
  params: Promise<{ id: string }>
}

export async function DELETE(request: NextRequest, context: RouteContext): Promise<Response> {
  const requestId = getRequestId(request)
  const route = 'DELETE /api/admin/patients/[id]'

  try {
    assertTrustedOrigin(request)
    const session = await requireAdminSession()
    requireAdminRole(session, ['superadmin'])
    assertCsrfToken(request)
    const ip = getClientIp(request)
    await consumeRateLimit('admin.patients.delete', String(session.adminId), 10, 60)

    const body = await readJsonBody(request, 4 * 1024)
    const { id } = await context.params

    const result = await getPatientService().deletePatient(id, body, {
      adminId: session.adminId,
      username: session.username,
      ip,
      userAgent: getUserAgent(request),
      requestId,
    })

    return jsonResponse({
      deleted: true,
      patient_id: result.patientId,
      appointments_preserved: result.appointmentCount,
    })
  } catch (error) {
    return errorResponse(error, { requestId, route })
  }
}
