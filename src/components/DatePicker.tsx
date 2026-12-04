'use client'

import { useEffect, useRef, useState } from 'react'
import { AlertCircle, ChevronLeft, ChevronRight } from 'lucide-react'
import { isHoliday, holidayName, isWeekend } from '@/constants/phHolidays'
import {
  formatServiceRestrictionMessage,
  getServiceDateRestriction,
  getServiceSchedulingRule,
} from '@/constants/services'

interface DatePickerProps {
  selectedDate: string | null
  onDateSelect: (date: string) => void
  minDate?: Date
  maxDate?: Date
  serviceId?: string | null
  /** Dates that are already fully booked and must not be selectable. */
  disabledDates?: ReadonlySet<string>
  onMonthChange?: (year: number, month: number) => void
}

const MAX_DATE = (() => {
  const date = new Date()
  date.setFullYear(date.getFullYear() + 1)
  return date
})()

function toISO(d: Date): string {
  const year = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function parseISO(s: string): Date {
  return new Date(s + 'T00:00:00')
}

export interface CalendarDayStyleState {
  isSelected: boolean
  isToday: boolean
  disabled: boolean
  holiday: boolean
  weekend: boolean
}

const DAY_BASE_CLASS =
  'relative flex h-10 w-full items-center justify-center rounded-md text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-500'

export function getCalendarDayClassName({
  isSelected,
  isToday,
  disabled,
  holiday,
  weekend,
}: CalendarDayStyleState): string {
  if (isSelected) {
    return `${DAY_BASE_CLASS} bg-emerald-600 text-white ring-2 ring-emerald-500 ring-offset-1`
  }

  if (disabled) {
    if (holiday) {
      return `${DAY_BASE_CLASS} bg-amber-50 text-amber-700 line-through decoration-amber-700/50 cursor-not-allowed`
    }
    if (weekend) {
      return `${DAY_BASE_CLASS} bg-slate-50 text-slate-400 cursor-not-allowed`
    }
    return `${DAY_BASE_CLASS} text-slate-300 cursor-not-allowed`
  }

  return `${DAY_BASE_CLASS} border border-slate-200 bg-white text-slate-800 hover:border-emerald-700 hover:bg-emerald-50 hover:text-emerald-900${isToday ? ' font-semibold text-emerald-800' : ''}`
}

export default function DatePicker({
  selectedDate,
  onDateSelect,
  minDate = new Date(),
  maxDate = MAX_DATE,
  serviceId = null,
  disabledDates,
  onMonthChange,
}: DatePickerProps) {
  const [error, setError] = useState<string | null>(null)
  const calendarRef = useRef<HTMLDivElement>(null)
  const serviceRule = serviceId ? getServiceSchedulingRule(serviceId) : undefined
  const [viewMonth, setViewMonth] = useState(() => {
    if (selectedDate) {
      const d = parseISO(selectedDate)
      return new Date(d.getFullYear(), d.getMonth(), 1)
    }
    const t = new Date()
    t.setHours(0, 0, 0, 0)
    return new Date(t.getFullYear(), t.getMonth(), 1)
  })

  const minISO = (() => { const d = new Date(minDate); d.setHours(0,0,0,0); return toISO(d) })()
  const maxISO = toISO(maxDate)
  const todayISO = toISO(new Date())

  const isPastISO = (iso: string) => iso < minISO
  const isBeyondMax = (iso: string) => iso > maxISO
  const isFullyBookedISO = (iso: string) => disabledDates?.has(iso) ?? false
  const isServiceRestrictedISO = (iso: string) =>
    Boolean(serviceId && getServiceDateRestriction(serviceId, iso))
  const isUnavailableISO = (iso: string) => {
    if (isHoliday(iso)) return true
    return isWeekend(parseISO(iso))
  }
  const isVisuallyDisabledISO = (iso: string) =>
    isPastISO(iso) ||
    isBeyondMax(iso) ||
    isUnavailableISO(iso) ||
    isServiceRestrictedISO(iso) ||
    isFullyBookedISO(iso)
  const isNativeDisabledISO = (iso: string) =>
    isPastISO(iso) ||
    isBeyondMax(iso) ||
    (isUnavailableISO(iso) && !isServiceRestrictedISO(iso)) ||
    isFullyBookedISO(iso)

  useEffect(() => {
    onMonthChange?.(viewMonth.getFullYear(), viewMonth.getMonth() + 1)
  }, [viewMonth, onMonthChange])

  const focusCalendar = () => {
    const calendar = calendarRef.current
    if (!calendar) return
    if (typeof calendar.scrollIntoView === 'function') {
      calendar.scrollIntoView({ block: 'center' })
    }
    calendar.focus({ preventScroll: true })
  }

  const formatDisplay = (s: string) =>
    parseISO(s).toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })

  const handleNativeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value
    setError(null)
    if (!v) return
    if (v < minISO) {
      setError('Please select a future date.')
      focusCalendar()
      return
    }
    if (v > maxISO) {
      setError('Please select a date within the allowed range.')
      focusCalendar()
      return
    }
    if (serviceRule && getServiceDateRestriction(serviceId as string, v)) {
      setError(formatServiceRestrictionMessage(serviceRule))
      focusCalendar()
      return
    }
    if (disabledDates?.has(v)) {
      setError('This date is fully booked. Please choose another available Wednesday.')
      focusCalendar()
      return
    }
    if (isHoliday(v)) {
      setError(`Philippine holiday "${holidayName(v)}" — no appointments on this date.`)
      focusCalendar()
      return
    }
    if (isWeekend(parseISO(v))) {
      setError('Saturdays and Sundays are not available for appointments.')
      focusCalendar()
      return
    }
    onDateSelect(v)
  }

  const handleGridPick = (iso: string) => {
    setError(null)
    if (isServiceRestrictedISO(iso) && !isPastISO(iso) && !isBeyondMax(iso)) {
      setError(
        serviceRule
          ? formatServiceRestrictionMessage(serviceRule)
          : 'The selected service is not available on this date.'
      )
      focusCalendar()
      return
    }
    if (isVisuallyDisabledISO(iso)) {
      if (isHoliday(iso)) setError(`Philippine holiday "${holidayName(iso)}" — no appointments on this date.`)
      else if (isWeekend(parseISO(iso))) setError('Saturdays and Sundays are not available for appointments.')
      else if (iso < minISO) setError('Please select a future date.')
      else setError('Date not available.')
      return
    }
    onDateSelect(iso)
  }

  // Build calendar grid for viewMonth
  const year = viewMonth.getFullYear()
  const month = viewMonth.getMonth()
  const firstDow = new Date(year, month, 1).getDay() // 0 Sun
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const monthLabel = viewMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
  const canPrev = toISO(new Date(year, month - 1, 1)) >= minISO.slice(0, 7) + '-01' ? true : new Date(year, month - 1, 1) >= new Date(parseISO(minISO).getFullYear(), parseISO(minISO).getMonth(), 1)
  const canNext = toISO(new Date(year, month + 1, 1)) <= maxISO

  const weekLabels = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']

  return (
    <div className="space-y-4">
      <div className="border-b border-slate-200 pb-3">
        <h2 className="text-base font-semibold tracking-tight text-slate-900">
          Appointment date
        </h2>
        <p className="mt-1 text-sm leading-6 text-slate-500">
          {serviceRule
            ? 'Wednesdays only, 8:00 AM onwards. Philippine holidays excluded.'
            : 'Weekdays, 8:00 AM onwards. Philippine holidays excluded.'}
        </p>
      </div>

      <div className="space-y-3">
        {/* Visual mini calendar — unavailable dates are visibly disabled. */}
        <div className="mt-4">
          <div className="mb-3 flex items-center justify-between">
            <button type="button" onClick={() => setViewMonth(new Date(year, month - 1, 1))} disabled={!canPrev} aria-label="Previous month" className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="text-sm font-medium tracking-tight text-slate-900">{monthLabel}</span>
            <button type="button" onClick={() => setViewMonth(new Date(year, month + 1, 1))} disabled={!canNext} aria-label="Next month" className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30">
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <div
            id="appointment-calendar"
            ref={calendarRef}
            role="group"
            aria-label={
              serviceRule
                ? 'Appointment calendar. Immunization appointments are available on Wednesdays only.'
                : 'Appointment calendar'
            }
            tabIndex={-1}
            className="scroll-mt-24 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
          >
            <div className="grid grid-cols-7 gap-1 text-center">
              {weekLabels.map(w => <span key={w} className="py-1 text-[11px] font-medium text-slate-600">{w}</span>)}
              {Array.from({ length: firstDow }).map((_, i) => <span key={`pad-${i}`} />)}
              {Array.from({ length: daysInMonth }).map((_, i) => {
                const day = i + 1
                const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
                const isSelected = selectedDate === iso
                const isToday = iso === todayISO
                const serviceRestricted = isServiceRestrictedISO(iso)
                const visuallyDisabled = isVisuallyDisabledISO(iso)
                const nativeDisabled = isNativeDisabledISO(iso)
                const holiday = isHoliday(iso)
                const weekend = isWeekend(parseISO(iso))
                const fullyBooked = isFullyBookedISO(iso)
                const title = fullyBooked
                  ? 'Fully booked'
                  : serviceRestricted && !isPastISO(iso) && !isBeyondMax(iso)
                    ? serviceRule?.errorMessage
                    : holiday
                      ? holidayName(iso)
                      : weekend
                        ? 'Weekend — no appointments'
                        : ''
                return (
                  <button
                    key={iso}
                    type="button"
                    onClick={() => handleGridPick(iso)}
                    disabled={nativeDisabled}
                    aria-disabled={visuallyDisabled ? 'true' : undefined}
                    tabIndex={visuallyDisabled ? -1 : undefined}
                    title={title}
                    aria-label={`${iso}${holiday ? ` ${holidayName(iso)}` : ''}${serviceRestricted ? ' service unavailable' : ''}${fullyBooked ? ' fully booked' : ''}${visuallyDisabled ? ' unavailable' : ''}`}
                    aria-current={isToday ? 'date' : undefined}
                    aria-pressed={isSelected}
                    data-selected={isSelected ? 'true' : undefined}
                    data-today={isToday ? 'true' : undefined}
                    data-service-restricted={serviceRestricted ? 'true' : undefined}
                    className={getCalendarDayClassName({ isSelected, isToday, disabled: visuallyDisabled, holiday, weekend })}
                  >
                    {day}
                    {isToday && (
                      <span
                        aria-hidden
                        data-today-indicator
                        className={`pointer-events-none absolute bottom-1 h-1 w-1 rounded-full ${isSelected ? 'bg-white' : 'bg-emerald-600'}`}
                      />
                    )}
                  </button>
                )
              })}
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 border-t border-slate-200 pt-3 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-md bg-slate-50 border border-slate-200" /> Weekend</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-md bg-amber-50 border border-amber-200" /> PH holiday</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-emerald-600" /> Today</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-md bg-emerald-600 ring-2 ring-emerald-500 ring-offset-1" /> Selected</span>
          </div>
        </div>

        {/* Native date input — keyboard and mobile picker fallback */}
        <div>
          <label htmlFor="appointment-date" className="cho-label">Or enter a date directly</label>
          <input
            id="appointment-date"
            type="date"
            value={selectedDate || ''}
            onChange={handleNativeChange}
            min={minISO}
            max={maxISO}
            aria-invalid={error ? 'true' : undefined}
            aria-describedby={error ? 'appointment-date-error' : undefined}
            className={`cho-input text-sm ${error ? '!border-red-300 !shadow-[0_0_0_4px_rgba(239,68,68,0.12)]' : ''}`}
            style={{ color: '#0f172a' }}
          />
        </div>

        {error && (
          <div id="appointment-date-error" role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3">
            <AlertCircle className="mt-0.5 h-5 w-5 flex-shrink-0 text-red-600" />
            <p className="text-sm font-medium text-red-800">{error}</p>
          </div>
        )}

        {selectedDate && !error && (
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 rounded-lg border border-emerald-100 bg-emerald-50/70 px-3 py-2">
            <span className="text-xs text-emerald-800">Selected</span>
            <span className="text-sm font-medium text-emerald-950">{formatDisplay(selectedDate)}</span>
          </div>
        )}

        <div className="border-l-2 border-amber-500 pl-3">
          <p className="text-xs leading-5 text-slate-600 sm:text-sm">
            <strong className="font-medium text-slate-800">Note:</strong>{' '}
            {serviceRule
              ? 'Immunization appointments are available on Wednesdays only (8:00 AM onwards). Other weekdays, weekends, and Philippine holidays are unavailable.'
              : 'Appointments are available Monday–Friday only (8:00 AM onwards). Weekends appear in grey and Philippine holidays in amber; both are unavailable.'}
          </p>
        </div>
      </div>
    </div>
  )
}
