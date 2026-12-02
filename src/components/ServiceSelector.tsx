'use client'

import {
  Activity,
  ArrowUpRight,
  Baby,
  Check,
  FileText,
  Heart,
  Info,
  MoreHorizontal,
  Stethoscope,
  Syringe,
} from 'lucide-react'
import { LABORATORY_SERVICES } from '@/constants/services'

const SERVICE_ICONS: Record<string, React.ReactNode> = {
  'animal-bite': <Activity className="w-6 h-6" />,
  consultation: <Stethoscope className="w-6 h-6" />,
  'surgical-minor': <MoreHorizontal className="w-6 h-6" />,
  immunization: <Syringe className="w-6 h-6" />,
  prenatal: <Baby className="w-6 h-6" />,
  'health-certificate': <FileText className="w-6 h-6" />,
  'tb-consultation': <Stethoscope className="w-6 h-6" />,
  dental: <MoreHorizontal className="w-6 h-6" />,
  'family-planning': <Heart className="w-6 h-6" />,
  'social-hygiene': <Activity className="w-6 h-6" />,
  'drug-testing': <FileText className="w-6 h-6" />,
  'medical-certificate': <FileText className="w-6 h-6" />,
}

interface ServiceOption {
  id: string
  name: string
  icon: React.ReactNode
  dailySlots: number
  requiresTimeSlot?: boolean
  description?: string
  externalLink?: string
}

const serviceOptions: ServiceOption[] = LABORATORY_SERVICES.map(service => ({
  id: service.id,
  name: service.name,
  icon: SERVICE_ICONS[service.id] ?? <MoreHorizontal className="w-6 h-6" />,
  dailySlots: service.dailySlots,
  requiresTimeSlot: service.requiresTimeSlot,
  description: service.description,
  externalLink: service.externalUrl,
}))

const SERVICE_NOTES: Record<string, string> = {
  immunization: 'Under 5 years old only and Wednesday only.',
  'medical-certificate': 'Only afternoon.',
}

type AppointmentTimeSlot = 'AM' | 'PM'

interface ServiceSelectorProps {
  selectedService: string | null
  onServiceSelect: (serviceId: string) => void
  selectedDate?: string | null
  currentBookings?: { [key: string]: number }
  serviceCapacities?: { [key: string]: number }
  serviceStates?: Record<string, { isActive: boolean; isExternal: boolean }> | null
  selectedTime?: AppointmentTimeSlot | null
  onTimeSelect?: (timeSlot: AppointmentTimeSlot) => void
  availabilityLoading?: boolean
}

export default function ServiceSelector({
  selectedService,
  onServiceSelect,
  selectedDate,
  currentBookings = {},
  serviceCapacities = {},
  serviceStates = null,
  selectedTime = null,
  onTimeSelect,
  availabilityLoading = false,
}: ServiceSelectorProps) {
  const capacityFor = (service: ServiceOption) =>
    serviceCapacities[service.id] ?? service.dailySlots

  const isDisabledByAdmin = (service: ServiceOption) => {
    if (!serviceStates) return false
    const state = serviceStates[service.id]
    return state ? !state.isActive : false
  }

  const isSlotAvailable = (service: ServiceOption) => {
    if (isDisabledByAdmin(service)) return false
    if (service.externalLink) return true
    if (!selectedDate) return true

    const currentBookingsCount = currentBookings[service.id] || 0
    return currentBookingsCount < capacityFor(service)
  }

  const getRemainingSlots = (service: ServiceOption) => {
    if (service.externalLink) return null
    const currentBookingsCount = currentBookings[service.id] || 0
    return Math.max(0, capacityFor(service) - currentBookingsCount)
  }

  const handleServiceClick = (service: ServiceOption) => {
    if (service.externalLink) {
      window.open(service.externalLink, '_blank')
      return
    }
    onServiceSelect(service.id)
  }

  return (
    <div id="service-selector" tabIndex={-1} className="space-y-4 focus:outline-none">
      <div className="flex items-end justify-between gap-4 border-b border-slate-200 pb-3">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-slate-900">Select service</h2>
          <p className="mt-1 text-sm leading-6 text-slate-500">Availability follows your chosen date.</p>
        </div>
        {selectedDate && (
          <p className="shrink-0 text-xs text-slate-500">
            {availabilityLoading
              ? 'Checking availability…'
              : `${Object.values(currentBookings).reduce((a, b) => a + b, 0)} booked`}
          </p>
        )}
      </div>
      
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
        {serviceOptions.map((service) => {
          const isSelected = selectedService === service.id
          const isAvailable = isSlotAvailable(service)
          const remainingSlots = getRemainingSlots(service)
          const serviceNote = SERVICE_NOTES[service.id]
          const noteId = `${service.id}-note`
          
          return (
            <div key={service.id} className="flex flex-col">
            <button
              type="button"
              onClick={() => isAvailable && handleServiceClick(service)}
              disabled={!isAvailable}
              aria-pressed={isSelected}
              aria-describedby={
                isSelected && serviceNote ? noteId : undefined
              }
              aria-label={`${service.name}${remainingSlots !== null ? `, ${remainingSlots} slots left` : ''}`}
              className={`
                group relative flex h-full w-full flex-col rounded-xl border p-4 text-left transition-colors
                focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2
                disabled:cursor-not-allowed
                ${isSelected
                  ? 'border-emerald-800 bg-emerald-50/50 ring-1 ring-emerald-800/20'
                  : isAvailable
                    ? 'cursor-pointer border-slate-200 bg-white hover:border-emerald-700/60 hover:bg-slate-50'
                    : 'cursor-not-allowed border-slate-200 bg-slate-50 opacity-60'
                }
              `}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <span
                    aria-hidden
                    className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg [&_svg]:h-5 [&_svg]:w-5 ${
                      isSelected ? 'bg-emerald-700 text-white' : 'bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    {service.icon}
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold leading-5 text-slate-900">{service.name}</h3>
                    {service.description && (
                      <p className="mt-1 text-xs leading-5 text-slate-500">{service.description}</p>
                    )}
                  </div>
                </div>
                
                {isSelected && (
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-800" aria-hidden />
                )}
              </div>

              <div className="mt-auto pt-4">
                {remainingSlots !== null ? (
                  <div className="flex items-center justify-between gap-3 border-t border-slate-200 pt-3">
                    <span className="text-xs text-slate-500">
                      Daily limit <span className="font-medium text-slate-700">{capacityFor(service)}</span>
                    </span>
                    <span
                      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
                        remainingSlots > 10
                          ? 'bg-emerald-100 text-emerald-800'
                          : remainingSlots > 5
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-red-100 text-red-800'
                      }`}
                    >
                      {remainingSlots} slots
                    </span>
                  </div>
                ) : service.externalLink ? (
                  <div className="flex items-center gap-1.5 border-t border-slate-200 pt-3 text-xs font-medium text-emerald-800">
                    Open in new tab
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
                  </div>
                ) : (
                  <div className="border-t border-slate-200 pt-3 text-xs text-slate-500">
                    Check availability
                  </div>
                )}
              </div>

              {/* Unavailable Overlay */}
              {!isAvailable && (
                <div aria-hidden className="absolute inset-0 flex items-center justify-center rounded-xl bg-white/80">
                  <span className="px-3 text-center text-sm font-medium text-slate-600">
                    {isDisabledByAdmin(service)
                      ? 'Currently unavailable'
                      : capacityFor(service) === 0
                        ? 'Not available online'
                        : 'Fully booked'}
                  </span>
                </div>
              )}
            </button>

            {isSelected && serviceNote && (
              <div
                id={noteId}
                role="status"
                aria-live="polite"
                className="mt-2 flex items-start gap-2 border-l-2 border-emerald-800 bg-emerald-50/50 px-3 py-2 text-xs text-emerald-950"
              >
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                <p>{serviceNote}</p>
              </div>
            )}
            </div>
          )
        })}
      </div>

      {/* Time Slot Selection for Pre-Natal */}
      {selectedService === 'prenatal' && (
        <div id="prenatal-time-slot" className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
          <h3 className="mb-2 text-sm font-semibold text-slate-900">Select time slot</h3>
          <div className="flex gap-3">
            {(['AM', 'PM'] as const).map(slot => (
              <button
                key={slot}
                type="button"
                onClick={() => onTimeSelect?.(slot)}
                aria-pressed={selectedTime === slot}
                className={`rounded-lg border px-4 py-2 text-sm font-medium transition-colors ${
                  selectedTime === slot
                    ? 'border-emerald-800 bg-emerald-800 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:border-emerald-700 hover:text-emerald-900'
                }`}
              >
                {slot === 'AM' ? 'Morning (AM)' : 'Afternoon (PM)'}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}