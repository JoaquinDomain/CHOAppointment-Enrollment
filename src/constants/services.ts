export interface ServiceSchedulingRule {
  /** JavaScript weekday numbers: 0 = Sunday, 1 = Monday, ... 6 = Saturday. */
  allowedWeekdays: readonly number[]
  errorCode: string
  errorMessage: string
  /** Optional user-facing next step appended by the calendar UI. */
  errorHelp?: string
}

export interface LaboratoryServiceDefinition {
  id: string
  name: string
  dailySlots: number
  requiresTimeSlot: boolean
  description: string
  externalUrl?: string
  schedulingRule?: ServiceSchedulingRule
}

export const LABORATORY_SERVICES: readonly LaboratoryServiceDefinition[] = [
  {
    id: 'animal-bite',
    name: 'Animal Bite Treatment',
    dailySlots: 150,
    requiresTimeSlot: false,
    description: 'Post-exposure prophylaxis for animal bites',
  },
  {
    id: 'consultation',
    name: 'Medical Consultation',
    dailySlots: 50,
    requiresTimeSlot: false,
    description: 'General medical and pediatric consultation',
  },
  {
    id: 'surgical-minor',
    name: 'Minor Surgery',
    dailySlots: 10,
    requiresTimeSlot: false,
    description: 'Minor surgical procedures',
  },
  {
    id: 'immunization',
    name: 'Immunization',
    dailySlots: 30,
    requiresTimeSlot: false,
    description: 'Vaccination services',
    schedulingRule: {
      allowedWeekdays: [3],
      errorCode: 'IMMUNIZATION_WEDNESDAY_ONLY',
      errorMessage: 'Immunization appointments are available on Wednesdays only.',
      errorHelp: 'Please select a Wednesday.',
    },
  },
  {
    id: 'prenatal',
    name: 'Pre-Natal Checkup',
    dailySlots: 30,
    requiresTimeSlot: true,
    description: '30 slots daily; choose AM or PM',
  },
  {
    id: 'health-certificate',
    name: 'Health Certificate',
    dailySlots: 0,
    requiresTimeSlot: false,
    description: 'Issued through the ENVI System',
    externalUrl: process.env.NEXT_PUBLIC_ENVI_URL?.trim() || undefined,
  },
  {
    id: 'tb-consultation',
    name: 'TB Consultation',
    dailySlots: 20,
    requiresTimeSlot: false,
    description: 'Tuberculosis screening and consultation',
  },
  {
    id: 'dental',
    name: 'Dental Services',
    dailySlots: 25,
    requiresTimeSlot: false,
    description: 'Dental checkup and procedures',
  },
  {
    id: 'family-planning',
    name: 'Family Planning',
    dailySlots: 15,
    requiresTimeSlot: false,
    description: 'Reproductive health services',
  },
  {
    id: 'social-hygiene',
    name: 'Social Hygiene Clinic',
    dailySlots: 20,
    requiresTimeSlot: false,
    description: 'STD/HIV screening and treatment',
  },
  {
    id: 'drug-testing',
    name: 'Drug Testing',
    dailySlots: 15,
    requiresTimeSlot: false,
    description: 'Drug screening services',
  },
  {
    id: 'medical-certificate',
    name: 'Medical Certificate',
    dailySlots: 30,
    requiresTimeSlot: false,
    description: 'Medical certificate issuance',
  },
] as const

export const BOOKABLE_SERVICES = LABORATORY_SERVICES.filter(service => !service.externalUrl)

export function getServiceDefinition(serviceId: string): LaboratoryServiceDefinition | undefined {
  return LABORATORY_SERVICES.find(service => service.id === serviceId)
}

export function getServiceName(serviceId: string): string {
  return getServiceDefinition(serviceId)?.name ?? serviceId
}

export function isBookableService(serviceId: string): boolean {
  const service = getServiceDefinition(serviceId)
  return Boolean(service && !service.externalUrl && service.dailySlots > 0)
}

export function getServiceSchedulingRule(
  serviceId: string
): ServiceSchedulingRule | undefined {
  return getServiceDefinition(serviceId)?.schedulingRule
}

/**
 * Returns the service-specific restriction for an ISO calendar date, or null
 * when the date is allowed. This intentionally does not apply global weekday
 * rules; a service without a schedulingRule keeps the existing behaviour.
 */
export function getServiceDateRestriction(
  serviceId: string,
  isoDate: string
): ServiceSchedulingRule | null {
  const rule = getServiceSchedulingRule(serviceId)
  if (!rule) return null

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate)
  if (!match) return null

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(Date.UTC(year, month - 1, day))
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null
  }

  return rule.allowedWeekdays.includes(date.getUTCDay()) ? null : rule
}

export function isServiceDateAllowed(serviceId: string, isoDate: string): boolean {
  return getServiceDateRestriction(serviceId, isoDate) === null
}

export function formatServiceRestrictionMessage(
  rule: ServiceSchedulingRule
): string {
  return rule.errorHelp ? `${rule.errorMessage} ${rule.errorHelp}` : rule.errorMessage
}

export const APPOINTMENT_TIME_SLOTS = ['AM', 'PM'] as const
export type AppointmentTimeSlot = (typeof APPOINTMENT_TIME_SLOTS)[number]

export function isAppointmentTimeSlot(value: unknown): value is AppointmentTimeSlot {
  return value === 'AM' || value === 'PM'
}
