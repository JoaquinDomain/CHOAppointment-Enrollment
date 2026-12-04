'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import Image from 'next/image'
import { AlertTriangle, ArrowRight, CheckCircle } from 'lucide-react'
import DatePicker from './DatePicker'
import ServiceSelector from './ServiceSelector'
import EnrollmentModal, { type EnrollmentData } from './EnrollmentModal'
import { QRCodeCanvas as QRCode } from 'qrcode.react'
import {
  formatServiceRestrictionMessage,
  getServiceDefinition,
  getServiceName,
  getServiceDateRestriction,
} from '@/constants/services'
import PrivacyPolicyLink from '@/components/PrivacyPolicyLink'
import TurnstileWidget, { type TurnstileStatus } from '@/components/TurnstileWidget'
import { scrollFieldIntoView } from '@/lib/formErrorFocus'

const HERO_IMAGES = [
  '/hero/hero-01-health-center.jpg',
  '/hero/hero-02-facade.jpg',
  '/hero/hero-03-session.jpg',
  '/hero/hero-04-campaign.jpg',
] as const

const HERO_INTERVAL_MS = 4000
const HERO_TRANSITION_MS = 1500

function wednesdaysInMonth(year: number, month: number): string[] {
  const daysInMonth = new Date(year, month, 0).getDate()
  const dates: string[] = []
  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = new Date(year, month - 1, day)
    if (date.getDay() !== 3) continue
    dates.push(
      `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    )
  }
  return dates
}

export interface AppointmentFormProps {
  turnstileEnabled?: boolean
  turnstileSiteKey?: string
}

export default function AppointmentForm({
  turnstileEnabled,
  turnstileSiteKey,
}: AppointmentFormProps = {}) {
  const turnstileActive =
    turnstileEnabled ?? Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim())
  const turnstileKey =
    turnstileSiteKey ?? process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? ''
  const [step, setStep] = useState(1)
  const [selectedDate, setSelectedDate] = useState<string | null>(null)
  const [selectedService, setSelectedService] = useState<string | null>(null)
  const [selectedTime, setSelectedTime] = useState<'AM' | 'PM' | null>(null)
  const [showConfirmation, setShowConfirmation] = useState(false)
  const [appointmentId, setAppointmentId] = useState<string | null>(null)
  const [qrUrl, setQrUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [currentBookings, setCurrentBookings] = useState<{ [key: string]: number }>({})
  const [serviceCapacities, setServiceCapacities] = useState<{ [key: string]: number }>({})
  const [disabledImmunizationDates, setDisabledImmunizationDates] = useState<Set<string>>(
    () => new Set()
  )
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const now = new Date()
    return { year: now.getFullYear(), month: now.getMonth() + 1 }
  })
  const [serviceStates, setServiceStates] = useState<Record<
    string,
    { isActive: boolean; isExternal: boolean }
  > | null>(null)
  const [loadedDate, setLoadedDate] = useState<string | null>(null)
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null)
  const [turnstileHint, setTurnstileHint] = useState<string | null>(null)
  const [turnstileResetKey, setTurnstileResetKey] = useState(0)
  const submittingRef = useRef(false)
  const handleTurnstileStatus = useCallback((status: TurnstileStatus) => {
    if (status === 'ready') {
      setTurnstileHint(null)
    } else if (status === 'expired') {
      setTurnstileHint(
        'Your verification expired. Please complete the human verification check again.'
      )
    } else if (status === 'error') {
      setTurnstileHint(
        'Human verification could not be loaded. Please refresh the page and try again.'
      )
    }
  }, [])
  const [heroIndex, setHeroIndex] = useState(0)
  const [heroPrev, setHeroPrev] = useState<number | null>(null)
  const [heroPaused, setHeroPaused] = useState(false)
  const heroIndexRef = useRef(0)

  useEffect(() => {
    if (typeof window === 'undefined') return
    const reduceMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduceMotion || heroPaused) return

    const timer = window.setInterval(() => {
      const current = heroIndexRef.current
      const next = (current + 1) % HERO_IMAGES.length
      heroIndexRef.current = next
      setHeroPrev(current)
      setHeroIndex(next)
    }, HERO_INTERVAL_MS)

    return () => window.clearInterval(timer)
  }, [heroPaused])

  // Enrollment data (single source of truth for patient info)
  const [enrollmentData, setEnrollmentData] = useState<EnrollmentData | null>(null)

  useEffect(() => {
    if (!selectedDate) return

    const controller = new AbortController()
    fetch(`/api/availability?date=${encodeURIComponent(selectedDate)}`, {
      signal: controller.signal,
    })
      .then(async response => {
        const payload = await response.json().catch(() => null)
        if (!response.ok) {
          throw new Error(payload?.error || 'Unable to load availability')
        }
        const bookings: { [key: string]: number } = {}
        const capacities: { [key: string]: number } = {}
        const states: Record<string, { isActive: boolean; isExternal: boolean }> = {}
        for (const service of payload.services ?? []) {
          bookings[service.id] = Number(service.booked ?? 0)
          capacities[service.id] = Number(service.capacity ?? 0)
          states[service.id] = {
            isActive: service.is_active !== false,
            isExternal: Boolean(service.external_url),
          }
        }
        setCurrentBookings(bookings)
        setServiceCapacities(capacities)
        setServiceStates(states)
        setSelectedService(current => {
          if (!current) return current
          const state = states[current]
          const definition = getServiceDefinition(current)
          const capacity = capacities[current] ?? definition?.dailySlots ?? 0
          const active = state ? state.isActive : true
          return !active || bookings[current] >= capacity ? null : current
        })
      })
      .catch(fetchError => {
        if (fetchError instanceof DOMException && fetchError.name === 'AbortError') return
        setCurrentBookings({})
        setServiceCapacities({})
        setServiceStates(null)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadedDate(selectedDate)
      })

    return () => controller.abort()
  }, [selectedDate])

  const availabilityLoading = selectedDate !== null && loadedDate !== selectedDate

  useEffect(() => {
    if (selectedService !== 'immunization') return

    const controller = new AbortController()
    const dates = wednesdaysInMonth(calendarMonth.year, calendarMonth.month)

    const loadBookedWednesdays = async () => {
      const results = await Promise.all(
        dates.map(async date => {
          try {
            const response = await fetch(
              `/api/availability?date=${encodeURIComponent(date)}`,
              { signal: controller.signal }
            )
            if (!response.ok) return null
            const payload = await response.json().catch(() => null)
            const immunization = (payload?.services ?? []).find(
              (service: { id?: string }) => service.id === 'immunization'
            )
            if (!immunization) return null
            return Number(immunization.booked) >= Number(immunization.capacity)
              ? date
              : null
          } catch {
            return null
          }
        })
      )

      if (!controller.signal.aborted) {
        setDisabledImmunizationDates(
          new Set(results.filter((date): date is string => Boolean(date)))
        )
      }
    }

    void loadBookedWednesdays()
    return () => controller.abort()
  }, [selectedService, calendarMonth.year, calendarMonth.month])

  const handleCalendarMonthChange = useCallback((year: number, month: number) => {
    setCalendarMonth(current =>
      current.year === year && current.month === month ? current : { year, month }
    )
  }, [])

  const validateStep1 = (): string | null => {
    if (!selectedDate) {
      setError('Please select an appointment date')
      return '#appointment-date'
    }
    if (!selectedService) {
      setError('Please select a service')
      return '#service-selector button[aria-pressed]:not([disabled])'
    }
    const restriction = getServiceDateRestriction(selectedService, selectedDate)
    if (restriction) {
      setError(formatServiceRestrictionMessage(restriction))
      return '#appointment-calendar'
    }
    const selectedDefinition = getServiceDefinition(selectedService)
    const capacity =
      serviceCapacities[selectedService] ?? selectedDefinition?.dailySlots ?? 0
    const booked = currentBookings[selectedService] ?? 0
    if (capacity > 0 && booked >= capacity) {
      setError(
        `${selectedDefinition?.name ?? 'The selected service'} is fully booked for this date. Please choose another date.`
      )
      return '#appointment-calendar'
    }
    if (selectedService === 'prenatal' && !selectedTime) {
      setError('Please select an AM or PM time slot for Pre-Natal Checkup')
      return '#prenatal-time-slot button:not([disabled])'
    }
    setError(null)
    return null
  }

  const focusStepOneControl = (selector: string) => {
    window.setTimeout(() => {
      const control =
        document.querySelector<HTMLElement>(selector) ??
        document.querySelector<HTMLElement>('#service-selector')

      if (!control) return
      scrollFieldIntoView(control)
      control.focus({ preventScroll: true })
    }, 0)
  }

  const handleDateSelect = (date: string) => {
    setSelectedDate(date)
    setError(null)
  }

  const handleNext = () => {
    if (step !== 1) return
    const invalidSelector = validateStep1()
    if (invalidSelector) {
      focusStepOneControl(invalidSelector)
      return
    }
    setStep(2)
  }

  const handleEnrollmentSave = async (data: EnrollmentData): Promise<boolean> => {
    setEnrollmentData(data)
    return submitAppointmentWithData(data)
  }

  const handleEnrollmentClose = () => {
    setStep(1)
    setError(null)
    setTurnstileHint(null)
  }

  const submitAppointmentWithData = async (data: EnrollmentData): Promise<boolean> => {
    if (submittingRef.current) return false
    if (!selectedService || !selectedDate) {
      setError('Please complete the date and service selection first')
      setStep(1)
      return false
    }

    if (turnstileActive && !turnstileToken) {
      setTurnstileHint('Please complete the human verification check before submitting.')
      setError('Please complete the human verification check before submitting.')
      return false
    }

    submittingRef.current = true
    setError(null)

    try {
      const appointmentData = {
        first_name: data.firstName,
        middle_name: data.middleName,
        last_name: data.lastName,
        suffix: data.suffix,
        birthdate: data.birthdate,
        gender: data.gender,
        civil_status: data.civilStatus || undefined,
        residential_address: data.residentialAddress,
        contact_number: data.contactNumber,
        spouse_name: data.spouseName || undefined,
        mothers_maiden_name: data.mothersMaidenName || undefined,
        employment_status: data.employmentStatus || undefined,
        primary_care_benefit_member: data.primaryCareBenefitMember,
        consulting_facility: data.consultingFacility,
        yakap_registered: data.yakapRegistered,
        yakap_facility: data.yakapFacility || undefined,
        service_type: selectedService,
        appointment_date: selectedDate,
        appointment_time:
          selectedService === 'prenatal' ? selectedTime ?? undefined : undefined,
        philhealth_member: data.philhealthMember,
        philhealth_number: data.philhealthNumber || undefined,
        philhealth_status: data.philhealthStatus || undefined,
        facility_household_number: data.facilityHouseholdNumber || undefined,
        pwd: data.pwd,
        data_privacy_consent: data.dataPrivacyConsent,
        ...(turnstileToken ? { turnstile_token: turnstileToken } : {}),
      }

      const response = await fetch('/api/appointments', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(appointmentData),
      })

      const result = await response.json().catch(() => null)
      if (!response.ok) {
        const apiError = new Error(
          result?.error || 'Failed to create appointment'
        ) as Error & { code?: string }
        apiError.code = typeof result?.code === 'string' ? result.code : undefined
        throw apiError
      }

      // A Turnstile token is single-use. Drop the reference immediately after
      // a successful exchange so a later render can never submit it again.
      setTurnstileToken(null)
      setAppointmentId(result.public_id || null)
      setQrUrl(result.qr_url || null)
      setShowConfirmation(true)
      return true
    } catch (err) {
      const code = (err as Error & { code?: string }).code
      setTurnstileToken(null)
      setTurnstileResetKey(key => key + 1)
      if (
        code === 'TURNSTILE_RETRY_REQUIRED' ||
        code === 'TURNSTILE_REQUIRED' ||
        code === 'TURNSTILE_FAILED'
      ) {
        setTurnstileHint(
          code === 'TURNSTILE_RETRY_REQUIRED'
            ? 'Your verification expired or was already used. Please complete the verification again.'
            : 'Please complete the human verification check again.'
        )
      }
      setError(err instanceof Error ? err.message : 'Failed to create appointment')
      return false
    } finally {
      submittingRef.current = false
    }
  }

  const formatLongDate = (ds: string) =>
    new Date(`${ds}T00:00:00`).toLocaleDateString('en-US', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    })

  const handleDownloadQR = () => {
    const canvas = document.querySelector('#appt-qr canvas') as HTMLCanvasElement | null
    if (!canvas || !appointmentId) return
    const a = document.createElement('a')
    a.href = canvas.toDataURL('image/png')
    a.download = `CHO-appointment-${appointmentId}.png`
    a.click()
  }

  const resetForm = () => {
    setStep(1)
    setSelectedDate(null)
    setSelectedService(null)
    setSelectedTime(null)
    setEnrollmentData(null)
    setShowConfirmation(false)
    setAppointmentId(null)
    setQrUrl(null)
    setCurrentBookings({})
    setServiceCapacities({})
    setServiceStates(null)
    setLoadedDate(null)
    setTurnstileToken(null)
    setTurnstileHint(null)
    setError(null)
  }

  if (showConfirmation && appointmentId) {
    return (
      <div className="min-h-screen px-4 py-10 sm:px-6 lg:px-8">
        <div className="cho-animate-in mx-auto max-w-2xl">
          <div className="overflow-hidden rounded-3xl border border-emerald-100 bg-white shadow-2xl shadow-emerald-900/10">
            <div className="bg-gradient-to-r from-emerald-700 via-emerald-600 to-teal-600 px-8 pb-6 pt-8 text-center text-white">
              <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-white/15 ring-1 ring-white/30 backdrop-blur">
                <CheckCircle className="h-8 w-8" />
              </div>
              <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Appointment confirmed</h1>
              <p className="mt-1 text-sm font-medium text-emerald-50">
                Your laboratory schedule has been recorded successfully.
              </p>
            </div>
            <div className="p-6 sm:p-8">
              <div className="mb-6 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 text-left">
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-700">
                  What&apos;s next
                </p>
                <p className="mt-1 text-[15px] font-semibold leading-relaxed text-emerald-950">
                  Please proceed to Step 1: Triage at the City Health Office, or present this QR code.
                </p>
                <p className="mt-2 text-sm text-emerald-800">
                  Appointment ID:{' '}
                  <span className="rounded-md bg-white px-2 py-0.5 font-mono font-bold text-emerald-950 ring-1 ring-emerald-200">
                    {appointmentId}
                  </span>
                </p>
              </div>

              <div className="mb-5 grid grid-cols-1 gap-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-left sm:grid-cols-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">Date</p>
                  <p className="mt-0.5 text-sm font-bold text-slate-900">
                    {selectedDate ? formatLongDate(selectedDate) : '—'}
                    {selectedService === 'prenatal' && selectedTime ? ` · ${selectedTime}` : ''}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">Service</p>
                  <p className="mt-0.5 text-sm font-bold text-slate-900">
                    {selectedService ? getServiceName(selectedService) : '—'}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">Facility</p>
                  <p className="mt-0.5 text-sm font-bold text-slate-900">{enrollmentData?.consultingFacility || '—'}</p>
                </div>
              </div>

              <div className="mb-4 flex justify-center">
                <div id="appt-qr" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <QRCode
                    value={qrUrl ?? appointmentId}
                    size={200}
                    level="H"
                    includeMargin={true}
                  />
                </div>
              </div>

              <p className="mb-4 text-center text-sm text-slate-500">
                Show this QR code to the staff when you arrive at the health office.
              </p>

              <p className="mb-6 text-center text-xs leading-relaxed text-slate-500">
                The City Health Office publishes how your personal and health information is
                collected, used, stored, and protected.{' '}
                <PrivacyPolicyLink className="text-xs" />
              </p>

              <div className="flex flex-col gap-2.5 sm:flex-row">
                <button
                  onClick={handleDownloadQR}
                  className="flex-1 rounded-xl border-2 border-emerald-600 px-8 py-3 font-semibold text-emerald-700 transition hover:bg-emerald-50 active:bg-emerald-100"
                >
                  Download QR
                </button>
                <button
                  onClick={resetForm}
                  className="flex-[2] rounded-xl bg-emerald-600 px-8 py-3.5 font-semibold text-white shadow-lg shadow-emerald-600/25 transition-all hover:-translate-y-px hover:bg-emerald-700 hover:shadow-xl active:translate-y-0"
                >
                  Book another appointment
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen px-4 py-8 sm:px-6 sm:py-12">
      <div className="mx-auto max-w-5xl">
        {/* Official masthead */}
        <div
          className="cho-animate-in relative mb-8 overflow-hidden rounded-lg border border-emerald-700/60 bg-emerald-900 text-center text-white"
          onMouseEnter={() => setHeroPaused(true)}
          onMouseLeave={() => setHeroPaused(false)}
          onFocusCapture={() => setHeroPaused(true)}
          onBlurCapture={event => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
              setHeroPaused(false)
            }
          }}
        >
          <div aria-hidden className="absolute inset-0">
            {HERO_IMAGES.map((src, index) => {
              const isActive = index === heroIndex
              const isLeaving = index === heroPrev

              return (
                <div
                  key={src}
                  className={`absolute inset-0 transition-[transform,opacity] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                    isActive ? 'z-10 opacity-100' : 'z-0 opacity-0'
                  }`}
                  style={{
                    transform: isActive
                      ? 'translateX(0)'
                      : isLeaving
                        ? 'translateX(100%)'
                        : 'translateX(-100%)',
                    transitionDuration: `${HERO_TRANSITION_MS}ms`,
                  }}
                >
                  <Image
                    src={src}
                    alt=""
                    fill
                    priority={index === 0}
                    loading="eager"
                    sizes="(max-width: 1024px) 100vw, 1024px"
                    quality={75}
                    className="scale-105 object-cover blur-[2px]"
                  />
                </div>
              )
            })}
            <div className="absolute inset-0 bg-emerald-950/60" />
            <div className="absolute inset-0 bg-gradient-to-r from-emerald-950/60 via-emerald-900/30 to-emerald-900/20" />
          </div>
          <div className="relative z-10 px-6 py-8 sm:px-10 sm:py-10">
            <p className="hero-text-shadow text-xs font-semibold uppercase tracking-[0.18em] text-emerald-50 sm:text-sm">
              City Health Office · Bacolod City
            </p>
            <h1 className="hero-text-outline mx-auto mt-3 max-w-4xl text-balance text-3xl font-bold leading-[1.15] tracking-[0.01em] text-white sm:text-5xl">
              BACOLOD CITY HEALTH APPOINTMENT SYSTEM
            </h1>
            <p className="hero-text-shadow mx-auto mt-3 max-w-xl text-pretty text-base leading-7 text-white sm:text-lg">
              Book a consultation, laboratory test, or health certificate at a city health
              facility.
            </p>
            <div className="hero-text-shadow mx-auto mt-5 flex max-w-lg flex-col items-center gap-1 border-t border-white/30 pt-3 text-sm text-white sm:flex-row sm:justify-center sm:gap-3 sm:text-base">
              <span className="font-semibold">Mon – Fri only</span>
              <span aria-hidden className="hidden h-3 w-px bg-white/40 sm:block" />
              <span>8:00 AM onwards</span>
              <span aria-hidden className="hidden h-3 w-px bg-white/40 sm:block" />
              <span>PH holidays excluded</span>
            </div>
          </div>
        </div>

        {/* Progress Steps */}
        <div className="cho-animate-in cho-animate-in-1 mb-6 border-y border-slate-300/70 py-3">
          <ol className="flex items-center gap-3">
            <li className="flex items-center gap-2">
              {step === 2 ? (
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  title="Back to Date & Service"
                  className="flex items-center gap-2 rounded-sm transition hover:opacity-75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-800 text-[11px] font-semibold text-white">
                    1
                  </span>
                  <span className="text-sm font-medium text-slate-900 underline decoration-emerald-300 decoration-1 underline-offset-4">
                    Date & service
                  </span>
                </button>
              ) : (
                <>
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-800 text-[11px] font-semibold text-white">
                    1
                  </span>
                  <span className="text-sm font-medium text-slate-900">Date & service</span>
                </>
              )}
            </li>
            <li
              aria-hidden
              className={`h-px min-w-8 flex-1 transition-colors ${step >= 2 ? 'bg-emerald-800' : 'bg-slate-300'}`}
            />
            <li className="flex items-center gap-2">
              <span
                className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-semibold ${
                  step >= 2
                    ? 'bg-emerald-800 text-white'
                    : 'border border-slate-300 text-slate-500'
                }`}
              >
                2
              </span>
              <span className={`text-sm ${step >= 2 ? 'font-medium text-slate-900' : 'text-slate-500'}`}>
                Patient record
              </span>
            </li>
          </ol>
        </div>

        {/* Main Form Card */}
        <div className="cho-animate-in cho-animate-in-2 rounded-2xl border border-slate-300/70 bg-white p-5 sm:p-8">
          {/* Error Message */}
          {error && (
            <div
              role="alert"
              className="mb-6 flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4"
            >
              <AlertTriangle className="mt-0.5 h-5 w-5 flex-shrink-0 text-red-600" />
              <p className="text-sm font-medium text-red-800">{error}</p>
            </div>
          )}

          {/* Step 1: Date and Service Selection */}
          {step === 1 && (
            <div className="space-y-8">
              <DatePicker 
                selectedDate={selectedDate}
                onDateSelect={handleDateSelect}
                serviceId={selectedService}
                disabledDates={
                  selectedService === 'immunization' ? disabledImmunizationDates : undefined
                }
                onMonthChange={handleCalendarMonthChange}
              />
              
              <ServiceSelector
                selectedService={selectedService}
                onServiceSelect={service => {
                  const restriction = selectedDate
                    ? getServiceDateRestriction(service, selectedDate)
                    : null
                  setSelectedService(service)
                  setSelectedTime(null)
                  setError(restriction ? formatServiceRestrictionMessage(restriction) : null)
                  if (restriction) setSelectedDate(null)
                }}
                selectedDate={selectedDate}
                currentBookings={currentBookings}
                serviceCapacities={serviceCapacities}
                serviceStates={serviceStates}
                selectedTime={selectedTime}
                onTimeSelect={setSelectedTime}
                availabilityLoading={availabilityLoading}
              />

              <div className="flex flex-col gap-3 border-t border-slate-100 pt-6 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <p className="text-center text-xs font-medium text-slate-500 text-balance">
                    Slots refresh per date · weekends closed · bring a valid ID.
                  </p>
                </div>
                <button
                  onClick={handleNext}
                  disabled={availabilityLoading}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-800 px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Continue
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </button>
              </div>
            </div>
          )}

          {/* Step 2: Patient Enrollment */}
          {step === 2 && (
            <div className="space-y-5">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 sm:p-5">
                <h3 className="text-sm font-semibold text-slate-900">
                  Step 2 · Patient enrollment record
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-[13px]">
                  Complete the record below. Saving submits your {selectedService ?? 'selected service'} booking for {selectedDate ?? 'your chosen date'}.
                </p>
              </div>
              <EnrollmentModal
                isOpen={true}
                inline={true}
                onClose={handleEnrollmentClose}
                onSave={handleEnrollmentSave}
                initialData={enrollmentData ?? undefined}
                selectedService={selectedService}
                submitDisabled={turnstileActive && !turnstileToken}
                turnstileHint={turnstileHint}
                turnstileWidget={
                  <TurnstileWidget
                    onToken={setTurnstileToken}
                    onStatus={handleTurnstileStatus}
                    siteKey={turnstileKey}
                    resetKey={turnstileResetKey}
                  />
                }
              />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
