'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  Download,
  Filter,
  LogOut,
  Printer,
  QrCode,
  Scan,
  Search,
  Settings2,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react'
import { Html5QrcodeScanner } from 'html5-qrcode'
import type {
  AdminAppointment,
  AdminAppointmentDetail,
  AppointmentStatus,
} from '@/types/appointment'
import ServiceManager from './ServiceManager'
import SiteQRPoster from './SiteQRPoster'
import { useRouter } from 'next/navigation'
import { BACOLOD_HEALTH_FACILITIES } from '@/constants/facilities'
import { buildCsvDocument } from '@/lib/csv'

interface AdminDashboardProps {
  adminUsername: string
  adminRole: 'admin' | 'superadmin'
}

const STATUS_OPTIONS: AppointmentStatus[] = [
  'scheduled',
  'confirmed',
  'completed',
  'cancelled',
  'no_show',
]

const STATUS_LABELS: Record<AppointmentStatus, string> = {
  scheduled: 'Scheduled',
  confirmed: 'Confirmed',
  completed: 'Completed',
  cancelled: 'Cancelled',
  no_show: 'No show',
}

const STATUS_BADGES: Record<AppointmentStatus, string> = {
  scheduled: 'bg-slate-100 text-slate-700',
  confirmed: 'bg-sky-100 text-sky-800',
  completed: 'bg-emerald-100 text-emerald-800',
  cancelled: 'bg-red-100 text-red-800',
  no_show: 'bg-amber-100 text-amber-800',
}

const STATUS_DOTS: Record<AppointmentStatus, string> = {
  scheduled: 'bg-slate-400',
  confirmed: 'bg-sky-600',
  completed: 'bg-emerald-700',
  cancelled: 'bg-red-600',
  no_show: 'bg-amber-500',
}

function readCookieValue(name: string): string | null {
  const prefix = `${name}=`
  const row = document.cookie.split('; ').find(item => item.startsWith(prefix))
  return row ? decodeURIComponent(row.slice(prefix.length)) : null
}

function getCsrfToken(): string | null {
  return readCookieValue('__Host-cho_csrf') ?? readCookieValue('cho_csrf')
}

function formatDate(dateString: string): string {
  return new Date(`${dateString}T00:00:00`).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

function formatDateTime(dateString: string): string {
  if (!dateString) return '—'
  const parsed = new Date(`${dateString.replace(' ', 'T')}Z`)
  if (Number.isNaN(parsed.getTime())) return '—'
  return parsed.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function manilaToday(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

export default function AdminDashboard({ adminUsername, adminRole }: AdminDashboardProps) {
  const router = useRouter()
  const [appointments, setAppointments] = useState<AdminAppointment[]>([])
  const [loading, setLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState('')
  const [facilityFilter, setFacilityFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState<'' | AppointmentStatus>('')
  const [selectedAppointment, setSelectedAppointment] = useState<AdminAppointmentDetail | null>(null)
  const detailPanelRef = useRef<HTMLDivElement>(null)
  const selectedAppointmentId = selectedAppointment?.id
  const [detailLoading, setDetailLoading] = useState(false)
  const [showQRScanner, setShowQRScanner] = useState(false)
  const [showQRPoster, setShowQRPoster] = useState(false)
  const [showServiceManager, setShowServiceManager] = useState(false)
  const [scannerError, setScannerError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [actionNotice, setActionNotice] = useState<string | null>(null)
  const [actionLoading, setActionLoading] = useState(false)
  const [deletePatientTarget, setDeletePatientTarget] = useState<AdminAppointment | null>(null)
  const [deletePatientReason, setDeletePatientReason] = useState('')
  const [deletePatientConfirmation, setDeletePatientConfirmation] = useState('')
  const [deletePatientError, setDeletePatientError] = useState<string | null>(null)
  const [deletingPatient, setDeletingPatient] = useState(false)
  const deletePatientReasonRef = useRef<HTMLTextAreaElement>(null)
  const scannerRef = useRef<Html5QrcodeScanner | null>(null)
  const scanLockRef = useRef(false)

  const healthFacilities = BACOLOD_HEALTH_FACILITIES

  const adminFetch = useCallback(
    async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const headers = new Headers(init.headers)
      const method = (init.method ?? 'GET').toUpperCase()
      if (method !== 'GET' && method !== 'HEAD') {
        const csrfToken = getCsrfToken()
        if (csrfToken) headers.set('x-csrf-token', csrfToken)
      }
      const response = await fetch(input, {
        ...init,
        headers,
        credentials: 'same-origin',
      })
      if (response.status === 401) {
        router.replace('/admin/login')
      }
      return response
    },
    [router]
  )

  useEffect(() => {
    const controller = new AbortController()

    const loadAppointments = async () => {
      try {
        const response = await adminFetch('/api/appointments?limit=1000', {
          signal: controller.signal,
        })
        if (!response.ok) {
          const payload = await response.json().catch(() => null)
          throw new Error(payload?.error || 'Failed to fetch appointments')
        }
        const data = (await response.json()) as AdminAppointment[]
        setAppointments(Array.isArray(data) ? data : [])
        setActionError(null)
      } catch (error) {
        if (controller.signal.aborted) return
        setActionError(error instanceof Error ? error.message : 'Failed to load appointments')
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    void loadAppointments()

    return () => controller.abort()
  }, [adminFetch])

  const filteredAppointments = appointments.filter(appointment => {
    const term = searchTerm.trim().toLowerCase()
    const matchesSearch =
      !term ||
      appointment.full_name.toLowerCase().includes(term) ||
      appointment.public_id.toLowerCase().includes(term) ||
      appointment.id.includes(term)
    const matchesFacility =
      !facilityFilter || appointment.consulting_facility === facilityFilter
    const matchesStatus = !statusFilter || appointment.status === statusFilter
    return matchesSearch && matchesFacility && matchesStatus
  })

  useEffect(() => {
    if (!selectedAppointmentId) return

    const panel = detailPanelRef.current
    if (!panel) return

    const reduceMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    panel.scrollIntoView({
      block: 'start',
      behavior: reduceMotion ? 'auto' : 'smooth',
    })
    panel.focus({ preventScroll: true })
  }, [selectedAppointmentId])

  const viewDetails = async (id: string) => {
    setDetailLoading(true)
    setActionError(null)
    try {
      const response = await adminFetch(`/api/admin/appointments/${id}`)
      const payload = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(payload?.error || 'Failed to load appointment details')
      }
      setSelectedAppointment(payload.appointment)
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Failed to load appointment details')
    } finally {
      setDetailLoading(false)
    }
  }

  const stopQRScanner = useCallback(() => {
    if (scannerRef.current) {
      try {
        void scannerRef.current.clear()
      } catch {
        // Scanner already stopped.
      }
      scannerRef.current = null
    }
    scanLockRef.current = false
    setShowQRScanner(false)
    setScannerError(null)
  }, [])

  const handleQRScan = useCallback(
    async (decodedText: string) => {
      if (scanLockRef.current) return
      scanLockRef.current = true
      setScannerError(null)
      try {
        const response = await adminFetch('/api/admin/scan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: decodedText }),
        })
        const payload = await response.json().catch(() => null)
        if (!response.ok) {
          throw new Error(payload?.error || 'Appointment not found for this QR code')
        }
        setSelectedAppointment(payload.appointment)
        stopQRScanner()
      } catch (error) {
        setScannerError(error instanceof Error ? error.message : 'Failed to validate QR code')
        scanLockRef.current = false
      }
    },
    [adminFetch, stopQRScanner]
  )

  useEffect(() => {
    if (!showQRScanner || scannerRef.current) return

    const scanner = new Html5QrcodeScanner(
      'qr-reader',
      { fps: 10, qrbox: { width: 250, height: 250 } },
      false
    )

    scanner.render(
      decodedText => {
        void handleQRScan(decodedText)
      },
      () => {
        // Ignore continuous scan errors.
      }
    )

    scannerRef.current = scanner

    return () => {
      if (scannerRef.current) {
        try {
          void scannerRef.current.clear()
        } catch {
          // Scanner already stopped.
        }
        scannerRef.current = null
      }
    }
  }, [showQRScanner, handleQRScan])

  const startQRScanner = () => {
    scanLockRef.current = false
    setShowQRScanner(true)
    setScannerError(null)
  }

  const handleStatusChange = async (status: AppointmentStatus) => {
    if (!selectedAppointment || actionLoading) return
    setActionLoading(true)
    setActionError(null)
    try {
      const response = await adminFetch(`/api/admin/appointments/${selectedAppointment.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      })
      const payload = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(payload?.error || 'Failed to update appointment status')
      }
      const updated = payload.appointment as AdminAppointmentDetail
      setSelectedAppointment(updated)
      setAppointments(previous =>
        previous.map(appointment => (appointment.id === updated.id ? updated : appointment))
      )
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Failed to update appointment status'
      )
    } finally {
      setActionLoading(false)
    }
  }

  const openDeletePatient = (appointment: AdminAppointment) => {
    setDeletePatientTarget(appointment)
    setDeletePatientReason('')
    setDeletePatientConfirmation('')
    setDeletePatientError(null)
  }

  const closeDeletePatient = () => {
    if (deletingPatient) return
    setDeletePatientTarget(null)
    setDeletePatientReason('')
    setDeletePatientConfirmation('')
    setDeletePatientError(null)
  }

  const performDeletePatient = async () => {
    if (!deletePatientTarget || deletingPatient) return

    const reason = deletePatientReason.trim()
    if (reason.length < 5) {
      setDeletePatientError('Enter a deletion reason of at least 5 characters')
      return
    }
    if (deletePatientConfirmation.trim().toUpperCase() !== 'DELETE') {
      setDeletePatientError('Type DELETE to confirm this patient record deletion')
      return
    }

    const target = deletePatientTarget
    setDeletingPatient(true)
    setDeletePatientError(null)
    try {
      const response = await adminFetch(`/api/admin/patients/${target.patient_id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      })
      const payload = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(payload?.error || 'Failed to delete patient record')
      }

      setAppointments(previous =>
        previous.filter(appointment => appointment.patient_id !== target.patient_id)
      )
      setSelectedAppointment(previous =>
        previous && previous.patient_id === target.patient_id ? null : previous
      )
      setDeletePatientTarget(null)
      setDeletePatientReason('')
      setDeletePatientConfirmation('')
      setDeletePatientError(null)
      setActionError(null)
      setActionNotice(
        `Patient record deleted. ${Number(
          payload?.appointments_preserved ?? 0
        )} appointment record(s) were retained for audit and reporting.`
      )
    } catch (deleteFailure) {
      setDeletePatientError(
        deleteFailure instanceof Error
          ? deleteFailure.message
          : 'Failed to delete patient record'
      )
    } finally {
      setDeletingPatient(false)
    }
  }

  useEffect(() => {
    if (!deletePatientTarget) return
    deletePatientReasonRef.current?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !deletingPatient) {
        setDeletePatientTarget(null)
        setDeletePatientReason('')
        setDeletePatientConfirmation('')
        setDeletePatientError(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [deletePatientTarget, deletingPatient])

  const handleLogout = async () => {
    try {
      const csrfToken = getCsrfToken()
      await fetch('/api/admin/logout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: csrfToken ? { 'x-csrf-token': csrfToken } : undefined,
      })
    } catch {
      // Redirect regardless; the cookie is cleared by the server response when possible.
    } finally {
      router.replace('/admin/login')
      router.refresh()
    }
  }

  const exportToCSV = () => {
    const headers = [
      'Public ID',
      'Patient Name',
      'Age',
      'Appointment Date',
      'Time',
      'Facility',
      'Status',
      'YAKAP Registered',
      'Service Type',
      'Created At',
    ]
    const rows = filteredAppointments.map(appointment => [
      appointment.public_id,
      appointment.full_name,
      appointment.age,
      appointment.appointment_date,
      appointment.appointment_time ?? '',
      appointment.consulting_facility,
      STATUS_LABELS[appointment.status],
      appointment.yakap_registered ? 'Yes' : 'No',
      appointment.service_name,
      appointment.created_at ?? '',
    ])

    const csvContent = buildCsvDocument(headers, rows)

    const blob = new Blob([`\uFEFF${csvContent}`], { type: 'text/csv;charset=utf-8' })
    const url = window.URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `appointments-${manilaToday()}.csv`
    a.click()
    window.URL.revokeObjectURL(url)
  }

  const today = manilaToday()

  return (
    <div className="min-h-screen">
      <div className="border-b border-emerald-900/20 bg-emerald-800 text-white">
        <div className="mx-auto max-w-[1800px] px-4 py-5 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <p className="text-xs font-medium text-emerald-100">
                CHO Bacolod · Operations
              </p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight text-white">
                Admin dashboard
              </h1>
              <p className="mt-1 text-sm text-emerald-50/80">
                Signed in as {adminUsername} ({adminRole}) · Monitor bookings, verify patients,
                and manage daily flow.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {adminRole === 'superadmin' && (
                <a
                  href="/admin/users"
                  className="inline-flex items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-white/20"
                >
                  <ShieldCheck className="h-4 w-4" />
                  Manage administrators
                </a>
              )}
              <button
                onClick={() => setShowServiceManager(true)}
                className="inline-flex items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-white/20"
              >
                <Settings2 className="h-4 w-4" />
                Manage services
              </button>
              <button
                onClick={() => setShowQRPoster(true)}
                className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-emerald-50 transition-colors hover:bg-white/10"
              >
                <QrCode className="h-4 w-4" />
                Site QR poster
              </button>
              <span aria-hidden className="hidden h-5 w-px bg-white/20 sm:block" />
              <button
                onClick={handleLogout}
                className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-emerald-50 transition-colors hover:bg-white/10"
              >
                <LogOut className="h-4 w-4" />
                Logout
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-[1800px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        {actionError && (
          <div className="mb-6 flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-800 shadow-sm">
            <AlertTriangle className="mt-0.5 h-5 w-5 flex-shrink-0" />
            <span>{actionError}</span>
          </div>
        )}

        {actionNotice && (
          <div role="status" className="mb-6 flex items-start justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-800 shadow-sm">
            <span>{actionNotice}</span>
            <button
              type="button"
              onClick={() => setActionNotice(null)}
              className="rounded-lg p-1 transition hover:bg-emerald-100"
              aria-label="Dismiss notification"
            >
              <XCircle className="h-4 w-4" />
            </button>
          </div>
        )}

        {showQRScanner && (
          <div className="cho-animate-in mb-6 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-base font-extrabold tracking-tight text-slate-900">
                <span className="cho-section-icon">
                  <Scan className="h-4 w-4" />
                </span>
                Scan patient QR code
              </h2>
              <button
                onClick={stopQRScanner}
                className="rounded-xl p-2 transition-colors hover:bg-slate-100"
                aria-label="Close scanner"
              >
                <XCircle className="h-5 w-5 text-slate-500" />
              </button>
            </div>

            <div id="qr-reader" className="overflow-hidden rounded-xl" />

            {scannerError && (
              <div className="mt-4 rounded-2xl border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-800">
                {scannerError}
              </div>
            )}
          </div>
        )}

        {detailLoading && (
          <div className="mb-6 rounded-2xl border border-slate-200/80 bg-white p-5 text-sm font-semibold text-slate-600 shadow-sm">
            Loading appointment details…
          </div>
        )}

        {selectedAppointment && (
          <div
            ref={detailPanelRef}
            tabIndex={-1}
            role="region"
            aria-label="Appointment details"
            className="cho-animate-in mb-6 scroll-mt-24 rounded-xl border border-slate-300/70 bg-white p-5 focus:outline-none sm:p-6"
          >
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold tracking-tight text-slate-950">
                Appointment details
              </h2>
              <div className="flex items-center gap-2">
                <a
                  href={`/admin/appointments/${selectedAppointment.id}/print`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-800 px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-900"
                >
                  <Printer className="h-4 w-4" />
                  Print ITR
                </a>
                <button
                  onClick={() => setSelectedAppointment(null)}
                  className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700"
                  aria-label="Dismiss patient details"
                >
                  <XCircle className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div>
                <p className="text-xs text-slate-500">Patient Name</p>
                <p className="font-semibold text-slate-900">{selectedAppointment.full_name}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Public ID</p>
                <p className="break-all font-mono text-sm font-semibold text-slate-900">
                  {selectedAppointment.public_id}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Status</p>
                <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_BADGES[selectedAppointment.status]}`}>
                  <span
                    aria-hidden
                    className={`h-1.5 w-1.5 rounded-full ${STATUS_DOTS[selectedAppointment.status]}`}
                  />
                  {STATUS_LABELS[selectedAppointment.status]}
                </span>
              </div>
              <div>
                <p className="text-xs text-slate-500">Age / Birthdate</p>
                <p className="font-semibold text-slate-900">
                  {selectedAppointment.age} · {selectedAppointment.birthdate ?? '—'}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Appointment</p>
                <p className="font-semibold text-slate-900">
                  {formatDate(selectedAppointment.appointment_date)}
                  {selectedAppointment.appointment_time
                    ? ` · ${selectedAppointment.appointment_time}`
                    : ''}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Facility</p>
                <p className="font-semibold text-slate-900">
                  {selectedAppointment.consulting_facility}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Service</p>
                <p className="font-semibold text-slate-900">
                  {selectedAppointment.service_name}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">YAKAP</p>
                <p className="font-semibold text-slate-900">
                  {selectedAppointment.yakap_registered ? 'Registered' : 'Not registered'}
                  {selectedAppointment.yakap_facility
                    ? ` · ${selectedAppointment.yakap_facility}`
                    : ''}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">PhilHealth</p>
                <p className="font-semibold text-slate-900">
                  {selectedAppointment.philhealth_member
                    ? `${selectedAppointment.philhealth_status ?? ''} · ${
                        selectedAppointment.philhealth_number ?? ''
                      }`
                    : 'Not a member'}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Contact Number</p>
                <p className="font-semibold text-slate-900">
                  {selectedAppointment.contact_number ?? '—'}
                </p>
              </div>
              <div className="md:col-span-2">
                <p className="text-xs text-slate-500">Residential Address</p>
                <p className="font-semibold text-slate-900">
                  {selectedAppointment.residential_address ?? '—'}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">PWD / PCB</p>
                <p className="font-semibold text-slate-900">
                  {selectedAppointment.pwd ? 'PWD' : 'Not PWD'} ·{' '}
                  {selectedAppointment.primary_care_benefit_member ? 'PCB member' : 'No PCB'}
                </p>
              </div>
            </div>

            <div className="mt-5 flex flex-col gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:items-center sm:gap-3">
              <label htmlFor="appointment-status" className="text-sm font-semibold text-slate-700">
                Update status
              </label>
              <select
                id="appointment-status"
                value={selectedAppointment.status}
                onChange={event => void handleStatusChange(event.target.value as AppointmentStatus)}
                disabled={actionLoading}
                className="cho-select max-w-xs"
              >
                {STATUS_OPTIONS.map(status => (
                  <option key={status} value={status}>
                    {STATUS_LABELS[status]}
                  </option>
                ))}
              </select>
              {actionLoading && (
                <span className="text-xs font-semibold text-slate-500">Saving…</span>
              )}
            </div>
          </div>
        )}

        <div className="cho-animate-in mb-6 rounded-xl border border-slate-300/70 bg-white p-4">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative w-full sm:w-72">
                <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search name or ID"
                  value={searchTerm}
                  onChange={event => setSearchTerm(event.target.value)}
                  maxLength={100}
                  className="cho-input !pl-10"
                />
              </div>

              <div className="relative w-full sm:w-60">
                <Filter className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <select
                  value={facilityFilter}
                  onChange={event => setFacilityFilter(event.target.value)}
                  className="cho-select !pl-10 appearance-none pr-9"
                >
                  <option value="">All facilities</option>
                  {healthFacilities.map(facility => (
                    <option key={facility} value={facility}>
                      {facility}
                    </option>
                  ))}
                </select>
              </div>

              <div className="relative w-full sm:w-48">
                <select
                  value={statusFilter}
                  onChange={event =>
                    setStatusFilter(event.target.value as '' | AppointmentStatus)
                  }
                  className="cho-select appearance-none pr-9"
                  aria-label="Filter by status"
                >
                  <option value="">All statuses</option>
                  {STATUS_OPTIONS.map(status => (
                    <option key={status} value={status}>
                      {STATUS_LABELS[status]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex gap-2.5">
              <button
                onClick={startQRScanner}
                className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-900 sm:flex-none"
              >
                <Scan className="h-4 w-4" />
                Scan QR
              </button>
              <button
                onClick={exportToCSV}
                className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:border-slate-400 hover:text-slate-950 sm:flex-none"
              >
                <Download className="h-4 w-4" />
                Export CSV
              </button>
            </div>
          </div>
        </div>

        <div className="mb-6 grid grid-cols-2 gap-px border-y border-slate-300/70 bg-slate-200 sm:grid-cols-4">
          <div className="bg-emerald-50 px-4 py-4 sm:px-5">
            <p className="text-xs text-slate-600">All appointments</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight text-emerald-950">
              {appointments.length}
            </p>
          </div>
          <div className="bg-sky-50 px-4 py-4 sm:px-5">
            <p className="text-xs text-slate-600">Today</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight text-sky-950">
              {appointments.filter(appointment => appointment.appointment_date === today).length}
            </p>
          </div>
          <div className="bg-amber-50 px-4 py-4 sm:px-5">
            <p className="text-xs text-slate-600">YAKAP registered</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight text-amber-950">
              {appointments.filter(appointment => appointment.yakap_registered).length}
            </p>
          </div>
          <div className="bg-violet-50 px-4 py-4 sm:px-5">
            <p className="text-xs text-slate-600">Facilities</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight text-violet-950">
              {new Set(appointments.map(appointment => appointment.consulting_facility)).size}
            </p>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-300/70 bg-white">
          <div className="flex flex-col gap-1 border-b border-slate-200 bg-[#faf9f5] p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <h2 className="text-base font-semibold tracking-tight text-slate-950">
              Patient records
            </h2>
            <p className="text-xs text-slate-500">
              {filteredAppointments.length} shown
            </p>
          </div>

          {loading ? (
            <div className="flex flex-col items-center gap-2 p-12 text-center">
              <span
                className="h-8 w-8 animate-spin rounded-full border-2 border-emerald-200 border-t-emerald-600"
                aria-hidden
              />
              <p className="text-sm font-semibold text-slate-600">Loading appointments…</p>
            </div>
          ) : filteredAppointments.length === 0 ? (
            <div className="p-12 text-center">
              <p className="text-sm font-bold text-slate-800">No appointments found</p>
              <p className="mt-1 text-xs font-medium text-slate-500">
                Try a different name, ID, status, or facility filter.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full table-auto divide-y divide-slate-200/80">
                <thead className="bg-[#faf9f5]">
                  <tr>
                    {['Patient', 'Age', 'Date', 'Facility', 'Status', 'YAKAP', 'Service', 'Booked', 'Actions'].map(
                      header => (
                        <th
                          key={header}
                          className="whitespace-nowrap px-3 py-3 text-left text-xs font-medium text-slate-500"
                        >
                          {header}
                        </th>
                      )
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {filteredAppointments.map(appointment => (
                    <tr key={appointment.id} className="transition-colors hover:bg-slate-50">
                      <td className="px-3 py-4">
                        <div className="flex items-center">
                          <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">
                            {appointment.full_name.charAt(0).toUpperCase()}
                          </div>
                          <div className="ml-3">
                            <button
                              type="button"
                              onClick={() => void viewDetails(appointment.id)}
                              className="text-left text-sm font-semibold tracking-tight text-slate-950 underline-offset-2 hover:text-emerald-800 hover:underline focus-visible:rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2"
                            >
                              {appointment.full_name}
                            </button>
                            <div className="font-mono text-[11px] text-slate-500">
                              {appointment.public_id.slice(0, 8)}…
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-4 text-sm text-slate-900">
                        {appointment.age}
                      </td>
                      <td className="whitespace-nowrap px-3 py-4 text-sm text-slate-900">
                        {formatDate(appointment.appointment_date)}
                        {appointment.appointment_time ? (
                          <span className="ml-1 text-xs text-slate-500">
                            {appointment.appointment_time}
                          </span>
                        ) : null}
                      </td>
                      <td className="min-w-0 px-3 py-4 text-sm text-slate-900 break-words">
                        {appointment.consulting_facility}
                      </td>
                      <td className="whitespace-nowrap px-3 py-4">
                        <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_BADGES[appointment.status]}`}>
                          <span
                            aria-hidden
                            className={`h-1.5 w-1.5 rounded-full ${STATUS_DOTS[appointment.status]}`}
                          />
                          {STATUS_LABELS[appointment.status]}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-4">
                        <span className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                          <span
                            aria-hidden
                            className={`h-1.5 w-1.5 rounded-full ${
                              appointment.yakap_registered ? 'bg-emerald-700' : 'bg-slate-300'
                            }`}
                          />
                          {appointment.yakap_registered ? 'Yes' : 'No'}
                        </span>
                      </td>
                      <td className="min-w-0 px-3 py-4 text-sm text-slate-900 break-words">
                        {appointment.service_name}
                      </td>
                      <td className="whitespace-nowrap px-3 py-4 text-sm text-slate-600">
                        {formatDateTime(appointment.created_at ?? '')}
                      </td>
                      <td className="whitespace-nowrap px-3 py-4 text-sm">
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => void viewDetails(appointment.id)}
                            className="font-medium text-emerald-800 hover:underline"
                          >
                            View details
                          </button>
                          {adminRole === 'superadmin' && appointment.patient_id ? (
                            <button
                              type="button"
                              onClick={() => openDeletePatient(appointment)}
                              className="rounded-md p-1 text-red-700 transition hover:bg-red-50 hover:text-red-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600"
                              aria-label={`Delete patient record for ${appointment.full_name}`}
                              title="Delete patient record"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {deletePatientTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-patient-title"
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-6 py-4">
              <div>
                <h2
                  id="delete-patient-title"
                  className="flex items-center gap-2 text-lg font-extrabold tracking-tight text-slate-900"
                >
                  <Trash2 className="h-5 w-5 text-red-600" />
                  Delete patient record
                </h2>
                <p className="mt-1 text-xs font-medium text-slate-500">
                  This anonymises the patient and hides their appointments from normal records.
                </p>
              </div>
              <button
                type="button"
                onClick={closeDeletePatient}
                disabled={deletingPatient}
                className="rounded-lg p-2 transition hover:bg-slate-100 disabled:opacity-50"
                aria-label="Close delete patient dialog"
              >
                <XCircle className="h-5 w-5 text-slate-500" />
              </button>
            </div>

            <div className="p-6">
              {deletePatientError && (
                <div role="alert" className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-800">
                  <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                  <span>{deletePatientError}</span>
                </div>
              )}

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-xs font-bold uppercase tracking-[0.08em] text-slate-500">
                  Patient to delete
                </p>
                <p className="mt-1 text-sm font-extrabold text-slate-900">
                  {deletePatientTarget.full_name}
                </p>
                <p className="mt-1 font-mono text-[11px] text-slate-500">
                  Appointment {deletePatientTarget.public_id}
                </p>
                <p className="mt-1 text-xs font-semibold text-slate-600">
                  {formatDate(deletePatientTarget.appointment_date)} ·{' '}
                  {deletePatientTarget.service_name} · {deletePatientTarget.consulting_facility}
                </p>
              </div>

              <div className="mt-4">
                <label htmlFor="delete-patient-reason" className="cho-label">
                  Deletion reason <span className="text-red-600">*</span>
                </label>
                <textarea
                  id="delete-patient-reason"
                  required
                  minLength={5}
                  maxLength={500}
                  rows={3}
                  value={deletePatientReason}
                  onChange={event => setDeletePatientReason(event.target.value)}
                  ref={deletePatientReasonRef}
                  className="cho-input resize-y"
                  placeholder="Explain why this patient record is being deleted"
                />
              </div>

              <div className="mt-4">
                <label htmlFor="delete-patient-confirmation" className="cho-label">
                  Type <span className="font-mono font-extrabold text-red-700">DELETE</span> to confirm{' '}
                  <span className="text-red-600">*</span>
                </label>
                <input
                  id="delete-patient-confirmation"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  value={deletePatientConfirmation}
                  onChange={event => setDeletePatientConfirmation(event.target.value)}
                  className="cho-input font-mono uppercase tracking-[0.12em]"
                  placeholder="DELETE"
                  aria-describedby="delete-patient-confirmation-help"
                />
                <p
                  id="delete-patient-confirmation-help"
                  className="mt-1 text-[11px] font-medium text-slate-500"
                >
                  This second confirmation prevents an accidental click from deleting a patient.
                </p>
              </div>

              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-medium leading-relaxed text-amber-900">
                Personal identifiers will be replaced with anonymised values. Existing
                appointments, consent records, status history, and audit records are retained for
                reporting and legal obligations. The record will no longer appear in patient
                searches, and this action cannot be undone from this application.
              </div>

              <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={closeDeletePatient}
                  disabled={deletingPatient}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void performDeletePatient()}
                  disabled={
                    deletingPatient ||
                    deletePatientReason.trim().length < 5 ||
                    deletePatientConfirmation.trim().toUpperCase() !== 'DELETE'
                  }
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-red-700 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Trash2 className="h-4 w-4" />
                  {deletingPatient ? 'Deleting…' : 'Delete patient record'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showQRPoster && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white shadow-2xl">
            <div className="sticky top-0 flex items-center justify-between border-b border-slate-200 bg-white px-6 py-4">
              <h2 className="text-xl font-semibold text-slate-800">Site Access QR Poster</h2>
              <button
                onClick={() => setShowQRPoster(false)}
                className="rounded-lg p-2 transition-colors hover:bg-slate-100"
              >
                <XCircle className="h-5 w-5 text-slate-600" />
              </button>
            </div>
            <div className="p-6">
              <SiteQRPoster printable={false} />
            </div>
          </div>
        </div>
      )}

      {showServiceManager && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl bg-white shadow-2xl">
            <ServiceManager
              adminFetch={adminFetch}
              onClose={() => setShowServiceManager(false)}
            />
          </div>
        </div>
      )}
    </div>
  )
}
