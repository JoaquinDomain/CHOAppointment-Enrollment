'use client'

import { useState, useEffect, useRef, type ReactNode } from 'react'
import { X, FileText, User, Shield, AlertCircle, MapPin } from 'lucide-react'
import { BACOLOD_HEALTH_FACILITIES, BACOLOD_YAKAP_FACILITIES } from '@/constants/facilities'
import { validateEnrollment } from '@/lib/enrollmentValidation'
import { focusFirstInvalidField } from '@/lib/formErrorFocus'
import PrintHeader from '@/components/PrintHeader'
import PrivacyPolicyLink from '@/components/PrivacyPolicyLink'

const SERVICE_OPTIONS = [
  { id: 'animal-bite', name: 'Animal Bite Treatment' },
  { id: 'consultation', name: 'Medical Consultation' },
  { id: 'surgical-minor', name: 'Minor Surgery' },
  { id: 'immunization', name: 'Immunization' },
  { id: 'prenatal', name: 'Pre-Natal Checkup' },
  { id: 'health-certificate', name: 'Health Certificate' },
  { id: 'tb-consultation', name: 'TB Consultation' },
  { id: 'dental', name: 'Dental Services' },
  { id: 'family-planning', name: 'Family Planning' },
  { id: 'social-hygiene', name: 'Social Hygiene Clinic' },
  { id: 'drug-testing', name: 'Drug Testing' },
  { id: 'medical-certificate', name: 'Medical Certificate' }
]

const getServiceName = (serviceKey?: string | null): string => {
  if (!serviceKey) return ''
  const found = SERVICE_OPTIONS.find(
    s => s.id === serviceKey || s.name.toLowerCase() === serviceKey.toLowerCase()
  )
  return found ? found.name : serviceKey
}

/**
 * Original control classes. The printable ITR uses the same component with
 * `printOnly`, so that path must keep the exact classes it had before the
 * interactive validation work. Do not change these strings.
 */
const PRINT_CONTROL_CLASS =
  'w-full px-3 py-2 border border-slate-300 rounded-lg text-sm shadow-sm transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 focus:outline-none'
const PRINT_CONTROL_CLASS_WHITE =
  'w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white shadow-sm transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 focus:outline-none'

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null

  return (
    <p id={id} className="mt-1 flex items-start gap-1 text-xs font-semibold text-red-700">
      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
      <span>
        <span className="sr-only">Error: </span>
        {message}
      </span>
    </p>
  )
}

export interface EnrollmentData {
  // Demographics
  lastName: string
  firstName: string
  middleName: string
  suffix: string
  birthdate: string
  age: number
  gender: string
  civilStatus: string
  residentialAddress: string
  contactNumber: string
  spouseName: string
  mothersMaidenName: string
  employmentStatus: string
  primaryCareBenefitMember: boolean

  // Program & Coverage
  philhealthMember: boolean
  philhealthNumber: string
  philhealthStatus: string
  facilityHouseholdNumber: string
  pwd: boolean
  yakapRegistered: boolean
  yakapFacility: string

  // Health Facility
  consultingFacility: string
  selectedService?: string

  // Clinical Information (print-only, dynamically populated)
  chiefComplaint1?: string
  chiefComplaint2?: string

  // Consent
  dataPrivacyConsent: boolean
}

interface EnrollmentModalProps {
  isOpen: boolean
  onClose: () => void
  onSave: (data: EnrollmentData) => boolean | Promise<boolean>
  initialData?: Partial<EnrollmentData>
  inline?: boolean
  selectedService?: string | null
  printOnly?: boolean
  turnstileWidget?: ReactNode
  turnstileHint?: string | null
  submitDisabled?: boolean
}

export default function EnrollmentModal({
  isOpen,
  onClose,
  onSave,
  initialData,
  inline = false,
  selectedService,
  printOnly = false,
  turnstileWidget,
  turnstileHint,
  submitDisabled = false,
}: EnrollmentModalProps) {
  const [formData, setFormData] = useState<EnrollmentData>({
    lastName: '',
    firstName: '',
    middleName: '',
    suffix: '',
    birthdate: '',
    age: 0,
    gender: '',
    civilStatus: '',
    residentialAddress: '',
    contactNumber: '',
    spouseName: '',
    mothersMaidenName: '',
    employmentStatus: '',
    primaryCareBenefitMember: false,

    philhealthMember: false,
    philhealthNumber: '',
    philhealthStatus: '',
    facilityHouseholdNumber: '',
    pwd: false,
    yakapRegistered: false,
    yakapFacility: '',

    consultingFacility: '',
    selectedService: initialData?.selectedService ?? selectedService ?? undefined,

    chiefComplaint1: '',
    chiefComplaint2: '',

    dataPrivacyConsent: false,
    ...initialData,
  })

  const [printTimestamp, setPrintTimestamp] = useState('')
  const [saving, setSaving] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [submitAttempt, setSubmitAttempt] = useState(0)
  const formRef = useRef<HTMLFormElement>(null)
  const pendingFocusRef = useRef(false)
  const submittingRef = useRef(false)
  const [previousInitialData, setPreviousInitialData] = useState(initialData)
  const [previousSelectedService, setPreviousSelectedService] = useState(selectedService)

  if (initialData !== previousInitialData) {
    setPreviousInitialData(initialData)
    if (initialData) {
      setFormData(prev => ({ ...prev, ...initialData }))
    }
  }

  if (selectedService !== previousSelectedService) {
    setPreviousSelectedService(selectedService)
    if (selectedService) {
      setFormData(prev =>
        prev.selectedService === selectedService
          ? prev
          : { ...prev, selectedService }
      )
    }
  }

  useEffect(() => {
    const handleBeforePrint = () => {
      setPrintTimestamp(new Date().toLocaleString())
    }
    window.addEventListener('beforeprint', handleBeforePrint)
    return () => window.removeEventListener('beforeprint', handleBeforePrint)
  }, [])

  useEffect(() => {
    if (!pendingFocusRef.current) return
    pendingFocusRef.current = false
    if (formRef.current) focusFirstInvalidField(formRef.current)
  }, [submitAttempt])

  const clearFieldError = (name: string) => {
    setFieldErrors(prev => {
      if (!(name in prev)) return prev
      const next = { ...prev }
      delete next[name]
      return next
    })
  }

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value, type } = e.target
    const checked = type === 'checkbox' ? (e.target as HTMLInputElement).checked : undefined

    setFormData(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }))

    clearFieldError(name)

    if (name === 'philhealthMember' && checked === false) {
      clearFieldError('philhealthNumber')
      clearFieldError('philhealthStatus')
      clearFieldError('facilityHouseholdNumber')
    }
    if (name === 'yakapRegistered' && checked === false) {
      clearFieldError('yakapFacility')
    }
  }

  const handleBirthdateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const birthdate = e.target.value
    const age = calculateAgeFromDOB(birthdate)
    setFormData(prev => ({
      ...prev,
      birthdate,
      age
    }))
    clearFieldError('birthdate')
  }

  const calculateAgeFromDOB = (birthdate: string): number => {
    if (!birthdate) return 0
    const birth = new Date(birthdate)
    const today = new Date()
    let age = today.getFullYear() - birth.getFullYear()
    const monthDiff = today.getMonth() - birth.getMonth()
    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
      age--
    }
    return age
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (saving || printOnly || submittingRef.current || submitDisabled) return

    const errors = validateEnrollment(formData)
    if (errors.length > 0) {
      const nextErrors: Record<string, string> = {}
      for (const error of errors) {
        if (!(error.field in nextErrors)) nextErrors[error.field] = error.message
      }
      setFieldErrors(nextErrors)
      pendingFocusRef.current = true
      setSubmitAttempt(attempt => attempt + 1)
      return
    }

    setFieldErrors({})
    submittingRef.current = true
    setSaving(true)
    try {
      const saved = await onSave(formData)
      if (saved) onClose()
    } finally {
      submittingRef.current = false
      setSaving(false)
    }
  }

  const handlePrint = () => {
    window.print()
  }

  const handleClose = () => {
    onClose()
  }

  const fieldId = (name: string) => `enrollment-${name}`
  const errorId = (name: string) => `${fieldId(name)}-error`
  const printControlClass = (name: string) =>
    name === 'philhealthNumber' || name === 'philhealthStatus' || name === 'yakapFacility'
      ? PRINT_CONTROL_CLASS_WHITE
      : PRINT_CONTROL_CLASS
  const controlClass = (name: string) => {
    // Preserve the printable ITR exactly: no validation classes, no bg-white
    // on fields that did not have it before.
    if (printOnly) return printControlClass(name)

    return [
      'w-full px-3 py-2 border rounded-lg text-sm shadow-sm transition focus:outline-none',
      fieldErrors[name]
        ? 'border-red-500 bg-red-50/50 focus:border-red-500 focus:ring-2 focus:ring-red-200'
        : 'border-slate-300 bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200',
    ].join(' ')
  }

  if (!isOpen) return null

  const formContent = (
    <div className={`bg-white overflow-hidden ${printOnly ? '' : 'print:hidden'} ${inline ? 'rounded-xl border border-slate-200 shadow-sm' : 'rounded-lg shadow-lg max-w-4xl w-full max-h-[95vh] overflow-y-auto'}`}>
      {/* Header */}
      <div className="bg-emerald-600 px-4 sm:px-6 py-3 sm:py-4 flex items-center justify-between no-print">
        <div className="flex items-center gap-2 sm:gap-3">
          <FileText className="w-5 h-5 sm:w-6 sm:h-6 text-white" />
          <div>
            <h2 className="text-base sm:text-lg font-semibold text-white">Patient Enrollment Record / ITR</h2>
            <p className="text-emerald-100 text-xs sm:text-sm">Individual Treatment Record</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {printOnly && (
            <button
              onClick={handlePrint}
              className="rounded-xl bg-white px-4 py-2 text-sm font-bold text-emerald-700 shadow-sm transition hover:bg-emerald-50"
              type="button"
            >
              Print ITR
            </button>
          )}
          {!inline && (
            <button
              onClick={handleClose}
              className="p-2 hover:bg-emerald-700 rounded transition-colors text-white"
              type="button"
            >
              <X className="w-5 h-5 sm:w-6 sm:h-6" />
            </button>
          )}
        </div>
      </div>

      {/* Printable Form */}
      <div id="enrollment-form" className="p-4 sm:p-6">
        {/* Print Header - Only visible when printing */}
        <PrintHeader />
        {/* Print-only document banner — hidden on screen */}
        <div className="print-form-banner" aria-hidden="true">
          <div className="print-form-banner-title">Patient Enrollment Record&nbsp;&nbsp;/&nbsp;&nbsp;Individual Treatment Record (ITR)</div>
          <div className="print-form-banner-meta">
            <span>Date: {printTimestamp || '___________'}</span>
            <span>Record No.: ___________</span>
            <span>Facility: {formData.consultingFacility || '___________'}</span>
          </div>
        </div>

        <form
          ref={formRef}
          onSubmit={handleSubmit}
          noValidate={printOnly ? undefined : true}
          className="space-y-3 sm:space-y-4"
          inert={printOnly ? true : undefined}
        >
          {!printOnly && Object.keys(fieldErrors).length > 0 && (
            <div
              role="alert"
              className="no-print flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <div>
                <p className="font-bold">Please correct the highlighted fields.</p>
                <p className="mt-0.5 text-xs font-medium">{Object.values(fieldErrors)[0]}</p>
              </div>
            </div>
          )}

          {/* Section 1: Patient Demographics */}
          <div className="space-y-2 sm:space-y-3">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-200">
              <User className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-600" />
              <h3 className="text-sm sm:text-base font-semibold text-slate-800">Patient Demographics</h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-3">
              <div>
                <label htmlFor={fieldId('lastName')} className="block text-[13px] font-semibold text-slate-700 mb-1.5">Last Name *</label>
                <input
                  type="text"
                  name="lastName"
                  id={fieldId('lastName')}
                  value={formData.lastName}
                  onChange={handleInputChange}
                  required
                  aria-invalid={fieldErrors.lastName ? true : undefined}
                  aria-describedby={fieldErrors.lastName ? errorId('lastName') : undefined}
                  className={controlClass('lastName')}
                />
                <FieldError id={errorId('lastName')} message={fieldErrors.lastName} />
              </div>
              <div>
                <label htmlFor={fieldId('firstName')} className="block text-[13px] font-semibold text-slate-700 mb-1.5">First Name *</label>
                <input
                  type="text"
                  name="firstName"
                  id={fieldId('firstName')}
                  value={formData.firstName}
                  onChange={handleInputChange}
                  required
                  aria-invalid={fieldErrors.firstName ? true : undefined}
                  aria-describedby={fieldErrors.firstName ? errorId('firstName') : undefined}
                  className={controlClass('firstName')}
                />
                <FieldError id={errorId('firstName')} message={fieldErrors.firstName} />
              </div>
              <div>
                <label htmlFor={fieldId('middleName')} className="block text-[13px] font-semibold text-slate-700 mb-1.5">Middle Name</label>
                <input
                  type="text"
                  name="middleName"
                  id={fieldId('middleName')}
                  value={formData.middleName}
                  onChange={handleInputChange}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm shadow-sm transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
              <div>
                <label htmlFor={fieldId('suffix')} className="block text-[13px] font-semibold text-slate-700 mb-1.5">Suffix</label>
                <select
                  name="suffix"
                  id={fieldId('suffix')}
                  value={formData.suffix}
                  onChange={handleInputChange}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm shadow-sm transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 focus:outline-none"
                >
                  <option value="">None</option>
                  <option value="Jr.">Jr.</option>
                  <option value="Sr.">Sr.</option>
                  <option value="II">II</option>
                  <option value="III">III</option>
                  <option value="IV">IV</option>
                </select>
              </div>
              <div>
                <label htmlFor={fieldId('birthdate')} className="block text-[13px] font-semibold text-slate-700 mb-1.5">Birthdate *</label>
                <input
                  type="date"
                  name="birthdate"
                  id={fieldId('birthdate')}
                  value={formData.birthdate}
                  onChange={handleBirthdateChange}
                  required
                  aria-invalid={fieldErrors.birthdate ? true : undefined}
                  aria-describedby={fieldErrors.birthdate ? errorId('birthdate') : undefined}
                  className={controlClass('birthdate')}
                />
                <FieldError id={errorId('birthdate')} message={fieldErrors.birthdate} />
              </div>
              <div>
                <label htmlFor={fieldId('age')} className="block text-[13px] font-semibold text-slate-700 mb-1.5">Age</label>
                <input
                  type="number"
                  name="age"
                  id={fieldId('age')}
                  value={formData.age}
                  onChange={handleInputChange}
                  readOnly
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-slate-100 text-sm shadow-sm"
                />
              </div>
              <div>
                <label htmlFor={fieldId('gender')} className="block text-[13px] font-semibold text-slate-700 mb-1.5">Gender *</label>
                <select
                  name="gender"
                  id={fieldId('gender')}
                  value={formData.gender}
                  onChange={handleInputChange}
                  required
                  aria-invalid={fieldErrors.gender ? true : undefined}
                  aria-describedby={fieldErrors.gender ? errorId('gender') : undefined}
                  className={controlClass('gender')}
                >
                  <option value="">Select</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                </select>
                <FieldError id={errorId('gender')} message={fieldErrors.gender} />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-3">
              <div>
                <label htmlFor={fieldId('civilStatus')} className="block text-[13px] font-semibold text-slate-700 mb-1.5">Civil Status</label>
                <select
                  name="civilStatus"
                  id={fieldId('civilStatus')}
                  value={formData.civilStatus}
                  onChange={handleInputChange}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm shadow-sm transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 focus:outline-none"
                >
                  <option value="">Select</option>
                  <option value="Single">Single</option>
                  <option value="Married">Married</option>
                  <option value="Widowed">Widowed</option>
                  <option value="Separated">Separated</option>
                </select>
              </div>
              <div>
                <label htmlFor={fieldId('employmentStatus')} className="block text-[13px] font-semibold text-slate-700 mb-1.5">Employment Status</label>
                <select
                  name="employmentStatus"
                  id={fieldId('employmentStatus')}
                  value={formData.employmentStatus}
                  onChange={handleInputChange}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm shadow-sm transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 focus:outline-none"
                >
                  <option value="">Select</option>
                  <option value="Employed">Employed</option>
                  <option value="Unemployed">Unemployed</option>
                  <option value="Self-Employed">Self-Employed</option>
                  <option value="Student">Student</option>
                  <option value="Retired">Retired</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-3">
              <div>
                <label htmlFor={fieldId('spouseName')} className="block text-[13px] font-semibold text-slate-700 mb-1.5">Spouse Name (if applicable)</label>
                <input
                  type="text"
                  name="spouseName"
                  id={fieldId('spouseName')}
                  value={formData.spouseName}
                  onChange={handleInputChange}
                  placeholder="Enter spouse name"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm shadow-sm transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor={fieldId('mothersMaidenName')} className="block text-[13px] font-semibold text-slate-700 mb-1.5">Mother&apos;s Maiden Name</label>
                <input
                  type="text"
                  name="mothersMaidenName"
                  id={fieldId('mothersMaidenName')}
                  value={formData.mothersMaidenName}
                  onChange={handleInputChange}
                  placeholder="Enter mother's maiden name"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm shadow-sm transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-3">
              <div className="sm:col-span-2">
                <label htmlFor={fieldId('residentialAddress')} className="block text-[13px] font-semibold text-slate-700 mb-1.5">Residential Address *</label>
                <input
                  type="text"
                  name="residentialAddress"
                  id={fieldId('residentialAddress')}
                  value={formData.residentialAddress}
                  onChange={handleInputChange}
                  required
                  aria-invalid={fieldErrors.residentialAddress ? true : undefined}
                  aria-describedby={fieldErrors.residentialAddress ? errorId('residentialAddress') : undefined}
                  className={controlClass('residentialAddress')}
                />
                <FieldError id={errorId('residentialAddress')} message={fieldErrors.residentialAddress} />
              </div>
              <div>
                <label htmlFor={fieldId('contactNumber')} className="block text-[13px] font-semibold text-slate-700 mb-1.5">Contact Number *</label>
                <input
                  type="tel"
                  name="contactNumber"
                  id={fieldId('contactNumber')}
                  value={formData.contactNumber}
                  onChange={handleInputChange}
                  required
                  autoComplete="tel"
                  inputMode="tel"
                  aria-invalid={fieldErrors.contactNumber ? true : undefined}
                  aria-describedby={fieldErrors.contactNumber ? errorId('contactNumber') : undefined}
                  className={controlClass('contactNumber')}
                />
                <FieldError id={errorId('contactNumber')} message={fieldErrors.contactNumber} />
              </div>
            </div>
          </div>

          {/* Section 2: Program & Coverage */}
          <div className="space-y-2">
            <div className="flex items-center gap-2 pb-1 border-b border-slate-200">
              <Shield className="w-4 h-4 text-emerald-600" />
              <h3 className="text-xs font-semibold text-slate-800">Program & Coverage</h3>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  name="primaryCareBenefitMember"
                  checked={formData.primaryCareBenefitMember}
                  onChange={handleInputChange}
                  className="w-4 h-4 rounded accent-emerald-600"
                />
                <span className="text-slate-700 font-medium">PCB Member</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  name="philhealthMember"
                  checked={formData.philhealthMember}
                  onChange={handleInputChange}
                  className="w-4 h-4 rounded accent-emerald-600"
                />
                <span className="text-slate-700 font-medium">PhilHealth Member</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  name="pwd"
                  checked={formData.pwd}
                  onChange={handleInputChange}
                  className="w-4 h-4 rounded accent-emerald-600"
                />
                <span className="text-slate-700 font-medium">PWD</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  name="yakapRegistered"
                  checked={formData.yakapRegistered}
                  onChange={handleInputChange}
                  className="w-4 h-4 rounded accent-emerald-600"
                />
                <span className="text-slate-700 font-medium">YAKAP Registered</span>
              </label>
            </div>

            {/* Conditional PhilHealth Fields */}
            {formData.philhealthMember && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-3 p-2.5 bg-slate-50 border border-slate-200 rounded mt-2">
                <div>
                  <label htmlFor={fieldId('philhealthNumber')} className="block text-[13px] font-semibold text-slate-700 mb-1.5">PhilHealth Number (PIN)</label>
                  <input
                    type="text"
                    name="philhealthNumber"
                    id={fieldId('philhealthNumber')}
                    value={formData.philhealthNumber}
                    onChange={handleInputChange}
                    placeholder="Enter PhilHealth PIN"
                    inputMode="numeric"
                    aria-invalid={fieldErrors.philhealthNumber ? true : undefined}
                    aria-describedby={fieldErrors.philhealthNumber ? errorId('philhealthNumber') : undefined}
                    className={controlClass('philhealthNumber')}
                  />
                  <FieldError id={errorId('philhealthNumber')} message={fieldErrors.philhealthNumber} />
                </div>
                <div>
                  <label htmlFor={fieldId('philhealthStatus')} className="block text-[13px] font-semibold text-slate-700 mb-1.5">PhilHealth Category / Status</label>
                  <select
                    name="philhealthStatus"
                    id={fieldId('philhealthStatus')}
                    value={formData.philhealthStatus}
                    onChange={handleInputChange}
                    aria-invalid={fieldErrors.philhealthStatus ? true : undefined}
                    aria-describedby={fieldErrors.philhealthStatus ? errorId('philhealthStatus') : undefined}
                    className={controlClass('philhealthStatus')}
                  >
                    <option value="">Select Category</option>
                    <option value="MEMBER">MEMBER</option>
                    <option value="DEPENDENT">DEPENDENT</option>
                  </select>
                  <FieldError id={errorId('philhealthStatus')} message={fieldErrors.philhealthStatus} />
                </div>
                <div>
                  <label htmlFor={fieldId('facilityHouseholdNumber')} className="block text-[13px] font-semibold text-slate-700 mb-1.5">Facility Household Number</label>
                  <input
                    type="text"
                    name="facilityHouseholdNumber"
                    id={fieldId('facilityHouseholdNumber')}
                    value={formData.facilityHouseholdNumber}
                    onChange={handleInputChange}
                    placeholder="Enter Household No."
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white shadow-sm transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 focus:outline-none"
                  />
                </div>
              </div>
            )}

            {/* Conditional YAKAP Fields */}
            {formData.yakapRegistered && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-3 p-2.5 bg-slate-50 border border-slate-200 rounded mt-2">
                <div>
                  <label htmlFor={fieldId('yakapFacility')} className="block text-[13px] font-semibold text-slate-700 mb-1.5">YAKAP Facility</label>
                  <select
                    name="yakapFacility"
                    id={fieldId('yakapFacility')}
                    value={formData.yakapFacility}
                    onChange={handleInputChange}
                    aria-invalid={fieldErrors.yakapFacility ? true : undefined}
                    aria-describedby={fieldErrors.yakapFacility ? errorId('yakapFacility') : undefined}
                    className={controlClass('yakapFacility')}
                  >
                    <option value="">Select Facility</option>
                    {BACOLOD_YAKAP_FACILITIES.map(facility => (
                      <option key={facility} value={facility}>
                        {facility}
                      </option>
                    ))}
                  </select>
                  <FieldError id={errorId('yakapFacility')} message={fieldErrors.yakapFacility} />
                </div>
              </div>
            )}
          </div>

          {/* Section 3: Health Facility & Service Requested */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 pb-1 border-b border-slate-200">
              <MapPin className="w-4 h-4 text-emerald-600" />
              <h3 className="text-xs font-semibold text-slate-800">Health Facility & Service Requested</h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-3">
              <div>
                <label htmlFor={fieldId('consultingFacility')} className="block text-[13px] font-semibold text-slate-700 mb-1.5">Health Facility *</label>
                <select
                  name="consultingFacility"
                  id={fieldId('consultingFacility')}
                  value={formData.consultingFacility}
                  onChange={handleInputChange}
                  required
                  aria-invalid={fieldErrors.consultingFacility ? true : undefined}
                  aria-describedby={fieldErrors.consultingFacility ? errorId('consultingFacility') : undefined}
                  className={controlClass('consultingFacility')}
                >
                  <option value="">Select Facility</option>
                  {BACOLOD_HEALTH_FACILITIES.map(facility => (
                    <option key={facility} value={facility}>
                      {facility}
                    </option>
                  ))}
                </select>
                <FieldError id={errorId('consultingFacility')} message={fieldErrors.consultingFacility} />
              </div>

              <div>
                <label htmlFor={fieldId('requestedService')} className="block text-[13px] font-semibold text-slate-700 mb-1.5">Requested Service / Type of Service *</label>
                <input
                  type="text"
                  id={fieldId('requestedService')}
                  readOnly
                  value={getServiceName(formData.selectedService || selectedService) || 'No Service Selected'}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-slate-50 font-semibold text-slate-800 shadow-sm"
                />
              </div>
            </div>

            {/* Service Selection Checklist */}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Service Requested Checklist</label>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 text-xs">
                {SERVICE_OPTIONS.map(service => {
                  const activeKey = formData.selectedService || selectedService || ''
                  const activeName = getServiceName(activeKey)
                  const isSelected =
                    activeKey === service.id ||
                    activeName.toLowerCase() === service.name.toLowerCase()

                  return (
                    <div
                      key={service.id}
                      className={`flex items-center gap-1.5 p-1.5 rounded border ${
                        isSelected
                          ? 'border-emerald-600 bg-emerald-50 text-emerald-950 font-bold'
                          : 'border-slate-200 bg-white text-slate-700'
                      }`}
                    >
                      <span
                        className={`print-service-checkbox inline-flex items-center justify-center w-3.5 h-3.5 border rounded-2xs text-[10px] leading-none ${
                          isSelected
                            ? 'border-emerald-700 bg-emerald-600 text-white font-bold'
                            : 'border-slate-400 bg-white'
                        }`}
                      >
                        {isSelected ? '✓' : ''}
                      </span>
                      <span className="text-xs leading-tight">{service.name}</span>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>

          {/* Section 4: Data Privacy Consent */}
          <div className="space-y-2">
            <div className="flex items-center gap-2 pb-1 border-b border-slate-200">
              <AlertCircle className="w-4 h-4 text-emerald-600" />
              <h3 className="text-xs font-semibold text-slate-800">Section II: Data Privacy Consent (Pahintulot ng Pasyente)</h3>
            </div>
            <div className="consent-text space-y-1.5 text-xs text-slate-600 leading-relaxed">
              <p>
                Aking nabasa at naintindihan ang Impormasyon ng Pasyente matapos ako&apos;y bigyang-kaalaman ng mga nilalaman nito. Sa isang pag-uusap kasama ang kinatawan ng CHO/BHS, ako ay binigyang-paunawa nang mahusay tungkol sa kakayahan at kahalagahan ng Integrated Clinic Information System (iClinicSys/YAKAP). Lahat ng aking mga katanungan sa panahon ng pag-uusap ay nasagot ng sapat at ako ay binigyang ng sapat na oras upang magpasya nito.
              </p>
              <p>
                Higit pa rito, pinapayagan ko ang CHO/BHS upang i-encode ang mga impormasyon patungkol sa akin at ang mga nakolektang impormasyon tungkol sa mga sintomas ng aking sakit at konsultasyong kaugnay dito para sa nasabing information system.
              </p>
              <p>
                Nais kong malaman at maipaalam sa aking direktang kapamilya ang aking mga medikal na resulta. Gayundin, maari kong kanselahin ang aking pahintulot sa CHO/BHS anumang oras na walang ibinibigay na dahilan at walang kinalaman sa anumang kawalan para sa aking medikal na pagpapagamot.
              </p>
            </div>
            <div className="flex items-center gap-2 pt-1">
              <input
                type="checkbox"
                name="dataPrivacyConsent"
                id="dataPrivacyConsent"
                checked={formData.dataPrivacyConsent}
                onChange={handleInputChange}
                required
                aria-invalid={fieldErrors.dataPrivacyConsent ? true : undefined}
                aria-describedby={fieldErrors.dataPrivacyConsent ? errorId('dataPrivacyConsent') : undefined}
                className={
                  fieldErrors.dataPrivacyConsent
                    ? 'w-4 h-4 accent-emerald-600 outline outline-2 outline-offset-2 outline-red-500'
                    : 'w-4 h-4 accent-emerald-600'
                }
              />
              <label htmlFor="dataPrivacyConsent" className="text-sm font-medium text-slate-700">
                I accept the Data Privacy Consent *
              </label>
            </div>
            <FieldError id={errorId('dataPrivacyConsent')} message={fieldErrors.dataPrivacyConsent} />
            <p className="no-print pt-1 text-xs leading-relaxed text-slate-600">
              The City Health Office publishes its full privacy notice, including how your
              personal and health information is collected, used, stored, and protected.{' '}
              <PrivacyPolicyLink className="text-xs" />
            </p>
            {/* Print-order: Signatures Block terminates Page 1 directly below Section II consent.
                Web UI unchanged: .print-only-clinical-info stays display:none on screen. */}
            <div className="signature-row-compact signature-page1-end">
              <div className="signature-col-compact">
                <div className="signature-line-compact"></div>
                <div className="signature-label-compact">Patient Sig / Date</div>
              </div>
              <div className="signature-col-compact">
                <div className="signature-line-compact"></div>
                <div className="signature-label-compact">CHO/BHS Rep Sig / Date</div>
              </div>
            </div>
            {!printOnly && turnstileWidget ? (
              <div className="no-print flex w-full flex-col items-center gap-1 pt-3">
                <div className="w-full max-w-sm">{turnstileWidget}</div>
                {turnstileHint ? (
                  <p
                    role="status"
                    className="w-full max-w-sm text-center text-xs font-medium text-amber-700"
                  >
                    {turnstileHint}
                  </p>
                ) : null}
              </div>
            ) : null}
            {/* Print-only Clinical Information — hidden on screen, rendered only in print.
                PAGE 2: two copies displayed side by side (left/right).
                Page 1 ends at signatures above.
                Web UI layout, styles, and components above remain 100% untouched. */}
            <div className="print-clinical-container" aria-hidden="true">
              <div className="print-only-clinical-info print-page-2 print-left">
                <div className="print-clinical-title">Clinical Information</div>
                <div className="print-cc-block">
                  <div className="print-cc-label">Chief Complaint</div>
                  <div className="print-cc-line">{[formData.chiefComplaint1, formData.chiefComplaint2].filter(Boolean).join(' / ') || ''}&nbsp;</div>
                  <div className="print-cc-line">&nbsp;</div>
                  <div className="print-cc-line">&nbsp;</div>
                  <div className="print-cc-line">&nbsp;</div>
                  <div className="print-cc-line">&nbsp;</div>
                  <div className="print-cc-line">&nbsp;</div>
                </div>
                <div className="print-vs-block">
                  <div className="print-vs-row print-vs-row-4">
                    <div className="print-vs-cell"><span className="print-vs-label">PR</span><span className="print-vs-line">&nbsp;</span></div>
                    <div className="print-vs-cell"><span className="print-vs-label">CR</span><span className="print-vs-line">&nbsp;</span></div>
                    <div className="print-vs-cell"><span className="print-vs-label">BP</span><span className="print-vs-line">&nbsp;</span></div>
                    <div className="print-vs-cell"><span className="print-vs-label">RR</span><span className="print-vs-line">&nbsp;</span></div>
                  </div>
                  <div className="print-vs-row print-vs-row-1">
                    <div className="print-vs-cell"><span className="print-vs-label">O2 Sat</span><span className="print-vs-line">&nbsp;</span></div>
                  </div>
                  <div className="print-vs-row print-vs-row-3">
                    <div className="print-vs-cell"><span className="print-vs-label">Height</span><span className="print-vs-line">&nbsp;</span></div>
                    <div className="print-vs-cell"><span className="print-vs-label">Weight</span><span className="print-vs-line">&nbsp;</span></div>
                    <div className="print-vs-cell"><span className="print-vs-label">Waist</span><span className="print-vs-line">&nbsp;</span></div>
                  </div>
                  <div className="print-vs-row print-vs-row-2">
                    <div className="print-vs-cell"><span className="print-vs-label">Temp</span><span className="print-vs-line">&nbsp;</span></div>
                    <div className="print-vs-cell"><span className="print-vs-label">BMI</span><span className="print-vs-line">&nbsp;</span></div>
                  </div>
                  <div className="print-vs-row print-vs-row-2">
                    <div className="print-vs-cell"><span className="print-vs-label">Pain Scale</span><span className="print-vs-line">&nbsp;</span></div>
                    <div className="print-vs-cell"><span className="print-vs-label">GCS</span><span className="print-vs-line">&nbsp;</span></div>
                  </div>
                </div>
                <div className="print-soap-box">
                  <div className="print-cc-label">S</div>
                  <div className="print-blank-area print-blank-soap">&nbsp;</div>
                  <div className="print-cc-label">O</div>
                  <div className="print-blank-area print-blank-labs">&nbsp;</div>
                  <div className="print-cc-label">A</div>
                  <div className="print-blank-area print-blank-rx">&nbsp;</div>
                  <div className="print-cc-label">DIAGNOSIS</div>
                  <div className="print-blank-area print-blank-diagnosis">&nbsp;</div>
                  <div className="print-physician-row">
                    <div className="print-physician-col">
                      <div className="print-physician-line"></div>
                      <div className="print-physician-label">P</div>
                    </div>
                    <div className="print-physician-col print-physician-date">
                      <div className="print-physician-line"></div>
                      <div className="print-physician-label">Date</div>
                    </div>
                  </div>
                </div>
              </div>
              {/* Duplicate copy — same fields, side by side on Page 2 */}
              <div className="print-only-clinical-info print-duplicate print-right">
                <div className="print-clinical-title">Clinical Information</div>
                <div className="print-cc-block">
                  <div className="print-cc-label">Chief Complaint</div>
                  <div className="print-cc-line">{[formData.chiefComplaint1, formData.chiefComplaint2].filter(Boolean).join(' / ') || ''}&nbsp;</div>
                  <div className="print-cc-line">&nbsp;</div>
                  <div className="print-cc-line">&nbsp;</div>
                  <div className="print-cc-line">&nbsp;</div>
                  <div className="print-cc-line">&nbsp;</div>
                  <div className="print-cc-line">&nbsp;</div>
                </div>
                <div className="print-vs-block">
                  <div className="print-vs-row print-vs-row-4">
                    <div className="print-vs-cell"><span className="print-vs-label">PR</span><span className="print-vs-line">&nbsp;</span></div>
                    <div className="print-vs-cell"><span className="print-vs-label">CR</span><span className="print-vs-line">&nbsp;</span></div>
                    <div className="print-vs-cell"><span className="print-vs-label">BP</span><span className="print-vs-line">&nbsp;</span></div>
                    <div className="print-vs-cell"><span className="print-vs-label">RR</span><span className="print-vs-line">&nbsp;</span></div>
                  </div>
                  <div className="print-vs-row print-vs-row-1">
                    <div className="print-vs-cell"><span className="print-vs-label">O2 Sat</span><span className="print-vs-line">&nbsp;</span></div>
                  </div>
                  <div className="print-vs-row print-vs-row-3">
                    <div className="print-vs-cell"><span className="print-vs-label">Height</span><span className="print-vs-line">&nbsp;</span></div>
                    <div className="print-vs-cell"><span className="print-vs-label">Weight</span><span className="print-vs-line">&nbsp;</span></div>
                    <div className="print-vs-cell"><span className="print-vs-label">Waist</span><span className="print-vs-line">&nbsp;</span></div>
                  </div>
                  <div className="print-vs-row print-vs-row-2">
                    <div className="print-vs-cell"><span className="print-vs-label">Temp</span><span className="print-vs-line">&nbsp;</span></div>
                    <div className="print-vs-cell"><span className="print-vs-label">BMI</span><span className="print-vs-line">&nbsp;</span></div>
                  </div>
                  <div className="print-vs-row print-vs-row-2">
                    <div className="print-vs-cell"><span className="print-vs-label">Pain Scale</span><span className="print-vs-line">&nbsp;</span></div>
                    <div className="print-vs-cell"><span className="print-vs-label">GCS</span><span className="print-vs-line">&nbsp;</span></div>
                  </div>
                </div>
                <div className="print-soap-box">
                  <div className="print-cc-label">S</div>
                  <div className="print-blank-area print-blank-soap">&nbsp;</div>
                  <div className="print-cc-label">O</div>
                  <div className="print-blank-area print-blank-labs">&nbsp;</div>
                  <div className="print-cc-label">A</div>
                  <div className="print-blank-area print-blank-rx">&nbsp;</div>
                  <div className="print-cc-label">DIAGNOSIS</div>
                  <div className="print-blank-area print-blank-diagnosis">&nbsp;</div>
                  <div className="print-physician-row">
                    <div className="print-physician-col">
                      <div className="print-physician-line"></div>
                      <div className="print-physician-label">P</div>
                    </div>
                    <div className="print-physician-col print-physician-date">
                      <div className="print-physician-line"></div>
                      <div className="print-physician-label">Date</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            {/* Print-only document footer — hidden on screen, fixed at page bottom in print */}
            <div className="print-doc-footer" aria-hidden="true">
              <span>City Health Office &bull; Bacolod City &bull; Patient Enrollment Record / ITR</span>
              <span className="print-doc-pageno">Page&nbsp;<span className="pgnum"></span></span>
            </div>
          </div>

          {/* NOTE: Full ClinicalInformationSection web component is intentionally not
              rendered on screen here to preserve the web UI layout 100%.
              Only the print-only block above (.print-only-clinical-info.print-page-2)
              is emitted in print, forced onto PAGE 2 for a 2-page A4 layout. */}

          {/* Action Buttons */}
          {!printOnly && (
            <div className="flex gap-2.5 pt-3 border-t border-slate-200 no-print">
              <button
                type="button"
                onClick={handleClose}
                className="flex-1 px-3 py-2.5 bg-slate-100 text-slate-700 rounded-xl text-sm font-semibold transition hover:bg-slate-200 active:bg-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || submitDisabled}
                className="flex-[2] px-3 py-2.5 bg-emerald-600 text-white rounded-xl text-sm font-bold shadow-md shadow-emerald-600/25 transition hover:bg-emerald-700 active:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {saving ? 'Booking…' : 'Save & Book Appointment'}
              </button>
            </div>
          )}
        </form>
      </div>

      <style jsx global>{`
        .signature-row-compact {
          display: flex;
          justify-content: space-between;
          gap: 15px;
          margin-top: 8px;
        }
        .signature-col-compact {
          width: 48%;
          text-align: center;
        }
        .signature-line-compact {
          border-bottom: 1px solid #000;
          margin-bottom: 2px;
          height: 20px;
        }
        .signature-label-compact {
          font-size: 7pt;
          font-weight: 600;
          color: #0f172a;
        }
        /* Print-only elements — strictly hidden on screen/web.
           Zero impact on web UI layout, margins, fonts, or positioning. */
        .print-only-clinical-info,
        .print-clinical-divider,
        .print-clinical-container,
        .print-form-banner,
        .print-doc-footer {
          display: none !important;
        }
        @media print {
          @page {
            size: A4 portrait;
            margin: 10mm 8mm 12mm 8mm;
          }
          
          body {
            background: #fff !important;
            color: #000 !important;
            font-size: 12px;
            line-height: 1.3;
          }

          .consent-text {
            font-size: 8.5pt !important;
            line-height: 1.35 !important;
            margin-bottom: 1.5mm !important;
            border: 1px solid #000 !important;
            padding: 1.2mm 1.5mm !important;
            text-align: justify !important;
          }

          .consent-text p {
            margin: 0 0 1mm !important;
          }

          .consent-text p:last-child {
            margin-bottom: 0 !important;
          }
          
          body * {
            visibility: hidden;
          }

          /* Entrance animations retain translateY(0) via fill-mode, which
             turns ancestor cards into containing blocks for the
             absolutely-positioned form — anchoring it mid-page and leaving
             the top half of page 1 blank. Kill all transforms/animations
             in print (screen UI unchanged). */
          *, *::before, *::after {
            animation: none !important;
            transform: none !important;
          }
          
          #enrollment-form, #enrollment-form * {
            visibility: visible;
          }

          /* Document banner — official record title + meta strip */
          .print-form-banner {
            display: block !important;
            text-align: center !important;
            border-top: 2.5px solid #000 !important;
            border-bottom: 1px solid #000 !important;
            padding: 1.5mm 0 !important;
            margin: 0 0 2mm !important;
          }

          .print-form-banner-title {
            font-size: 12px !important;
            font-weight: 800 !important;
            letter-spacing: 0.06em !important;
            text-transform: uppercase !important;
            color: #000 !important;
            line-height: 1.4 !important;
          }

          .print-form-banner-meta {
            display: flex !important;
            justify-content: space-between !important;
            gap: 6mm !important;
            margin-top: 2mm !important;
            font-size: 11px !important;
            font-weight: 600 !important;
            color: #000 !important;
          }

          /* Fixed footer on every printed page */
          .print-doc-footer {
            display: flex !important;
            justify-content: space-between !important;
            align-items: center !important;
            position: fixed !important;
            bottom: 0 !important;
            left: 0 !important;
            width: 100% !important;
            border-top: 1px solid #000 !important;
            padding: 1.5mm 8mm !important;
            font-size: 8.5px !important;
            font-weight: 600 !important;
            letter-spacing: 0.04em !important;
            color: #000 !important;
            background: #fff !important;
          }

          .print-doc-footer .pgnum::after {
            content: counter(page) !important;
          }

          /* Hide decorative web icons in print for a clean official look */
          #enrollment-form svg {
            display: none !important;
          }
          
          #enrollment-form {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            max-height: none !important;
            height: auto !important;
            overflow: visible !important;
            page-break-inside: auto;
            margin: 0 !important;
            padding: 0 2mm !important;
            box-sizing: border-box !important;
            line-height: 1.25;
            font-size: 12px;
            zoom: 1;
          }

          /* Kill modal overlay centering/clipping in print — this is what
             leaves the big blank space above the form on page 1.
             Screen UI unchanged (print-only overrides). */
          .fixed.inset-0 {
            position: static !important;
            display: block !important;
            padding: 0 !important;
            margin: 0 !important;
            background: transparent !important;
            backdrop-filter: none !important;
            -webkit-backdrop-filter: none !important;
          }

          div[class*="max-h-"] {
            max-height: none !important;
          }

          div[class*="overflow-y-auto"],
          div[class*="overflow-hidden"] {
            overflow: visible !important;
          }

          #enrollment-form form {
            line-height: 1.3;
          }

          #enrollment-form .space-y-2 > *,
          #enrollment-form .space-y-3 > *,
          #enrollment-form .space-y-4 > * {
            margin-bottom: 1.2mm !important;
            font-size: 12px;
            line-height: 1.25;
            padding: 1mm 0;
          }

          /* Page 1 ends at Patient / CHO-BHS signatures.
             Single forced break on signatures only — clinical container
             uses auto to avoid a blank middle page. */
          .signature-row-compact {
            margin-top: 3mm !important;
            gap: 8px !important;
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }

          .signature-page1-end {
            break-after: page !important;
            page-break-after: always !important;
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }

          .signature-line-compact {
            height: 24px !important;
            margin-bottom: 2mm !important;
          }

          .signature-label-compact {
            font-size: 10pt !important;
          }

          .signature-terminator {
            break-after: avoid;
            page-break-after: avoid;
            break-inside: avoid;
            page-break-inside: avoid;
          }
          
          .no-print {
            display: none !important;
          }
          
          .print-only {
            display: block !important;
          }

          /* Full Clinical Information — PAGE 2 ONLY.
             Two copies displayed side by side (left/right) on Page 2.
             Vertically expanded to fill the full available page height.
             break-before is auto because .signature-page1-end already
             forces the page break — avoids a blank middle page. */
          .print-clinical-container {
            display: flex !important;
            gap: 8mm !important;
            break-before: auto !important;
            page-break-before: auto !important;
            break-inside: avoid !important;
            page-break-inside: avoid !important;
            min-height: 225mm !important;
            align-items: stretch !important;
          }

          .print-only-clinical-info {
            display: flex !important;
            flex-direction: column !important;
            font-size: 13px !important;
            line-height: 1.4 !important;
            padding: 1.5mm 0 !important;
            margin: 0 !important;
            break-inside: avoid;
            page-break-inside: avoid;
            flex: 1 !important;
            min-width: 0 !important;
            min-height: 225mm !important;
          }

          .print-only-clinical-info.print-left {
            break-before: auto !important;
            page-break-before: auto !important;
          }

          .print-only-clinical-info.print-right {
            break-before: auto !important;
            page-break-before: auto !important;
          }

          .print-clinical-divider {
            display: none !important;
          }

          .print-only-clinical-info .print-clinical-title {
            font-size: 16px !important;
            line-height: 1.3 !important;
            margin: 0 0 1.5mm !important;
            padding: 1mm 2mm !important;
            font-weight: 800 !important;
            text-transform: uppercase !important;
            letter-spacing: 0.08em !important;
            color: #000 !important;
            background: #e8e8e8 !important;
            border-top: 2px solid #000 !important;
            border-bottom: 1px solid #000 !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }

          .print-only-clinical-info .print-cc-block {
            margin: 0 0 1.5mm !important;
            padding: 0 !important;
          }

          .print-only-clinical-info .print-vs-block {
            border: 1px solid #000 !important;
            padding: 1mm 2mm !important;
            margin: 0 0 1mm !important;
          }

          .print-only-clinical-info .print-soap-box {
            border: 1px solid #000 !important;
            padding: 1mm 2mm !important;
            margin: 0 0 1mm !important;
            flex: 1 !important;
            display: flex !important;
            flex-direction: column !important;
          }

          .print-only-clinical-info .print-soap-block,
          .print-only-clinical-info .print-labs-block,
          .print-only-clinical-info .print-rx-block,
          .print-only-clinical-info .print-diagnosis-block,
          .print-only-clinical-info .print-plan-block {
            border: 1px solid #000 !important;
            padding: 1mm 2mm !important;
            margin: 0 0 1mm !important;
            flex: 1 !important;
            display: flex !important;
            flex-direction: column !important;
            justify-content: space-evenly !important;
          }

          .print-only-clinical-info .print-soap-block .print-write-line:last-child,
          .print-only-clinical-info .print-labs-block .print-write-line:last-child,
          .print-only-clinical-info .print-rx-block .print-write-line:last-child,
          .print-only-clinical-info .print-diagnosis-block .print-write-line:last-child,
          .print-only-clinical-info .print-plan-block .print-write-line:last-child {
            margin-bottom: 0 !important;
          }

          /* Blank clinical boxes (no ruled lines) — spacers preserve the
             original box heights so layout is unchanged. */
          .print-only-clinical-info .print-blank-area {
            border: none !important;
            flex: 1 !important;
            color: #000 !important;
          }

          .print-only-clinical-info .print-blank-soap {
            min-height: 42mm !important;
          }

          .print-only-clinical-info .print-blank-labs,
          .print-only-clinical-info .print-blank-rx {
            min-height: 37mm !important;
          }

          .print-only-clinical-info .print-blank-diagnosis {
            min-height: 31mm !important;
          }

          .print-only-clinical-info .print-blank-plan {
            min-height: 18mm !important;
          }



          .print-only-clinical-info .print-cc-label {
            font-size: 13.5px !important;
            line-height: 1.3 !important;
            padding: 0 !important;
            margin: 0 0 1.5mm !important;
            font-weight: 800 !important;
            text-transform: uppercase !important;
            letter-spacing: 0.06em !important;
            color: #000 !important;
          }

          .print-only-clinical-info .print-cc-line,
          .print-only-clinical-info .print-write-line {
            font-size: 13px !important;
            line-height: 1.4 !important;
            font-weight: 700 !important;
            padding: 0 !important;
            margin: 0 0 0.8mm !important;
            border-bottom: 1px solid #000 !important;
            min-height: 4mm !important;
            flex: 1 !important;
            color: #000 !important;
          }

          .print-only-clinical-info .print-vs-row {
            display: flex !important;
            gap: 4px !important;
            margin: 0 0 1mm !important;
            font-size: 13px !important;
            line-height: 1.4 !important;
            padding: 0 !important;
          }

          .print-only-clinical-info .print-vs-row-2 {
            display: flex !important;
            gap: 4px !important;
            margin: 0 0 1mm !important;
            font-size: 13px !important;
            line-height: 1.4 !important;
            padding: 0 !important;
          }

          .print-only-clinical-info .print-vs-cell {
            flex: 1 !important;
            display: flex !important;
            align-items: flex-end !important;
            gap: 3px !important;
          }

          .print-only-clinical-info .print-vs-label {
            font-size: 13px !important;
            line-height: 1.5 !important;
            font-weight: 600 !important;
            color: #000 !important;
            white-space: nowrap !important;
          }

          .print-only-clinical-info .print-vs-line {
            flex: 1 !important;
            border-bottom: 1px solid #000 !important;
            min-height: 7mm !important;
          }

          .print-only-clinical-info .print-physician-row {
            display: flex !important;
            justify-content: space-between !important;
            gap: 6px !important;
            margin-top: auto !important;
            padding-top: 2mm !important;
            font-size: 13px !important;
            line-height: 1.5 !important;
            padding-bottom: 1mm !important;
          }

          .print-only-clinical-info .print-physician-col {
            width: 48% !important;
            text-align: center !important;
          }

          /* P label left-aligns with S / O / A / DIAGNOSIS labels
             (row now lives inside the box, so no extra inset needed) */
          .print-only-clinical-info .print-physician-col:not(.print-physician-date) {
            text-align: left !important;
          }

          .print-only-clinical-info .print-physician-col.print-physician-date {
            width: 30% !important;
            margin-left: auto !important;
          }

          .print-only-clinical-info .print-physician-line {
            border-bottom: 1px solid #000 !important;
            margin-bottom: 2mm !important;
            height: 18px !important;
          }

          .print-only-clinical-info .print-physician-label {
            font-size: 13.5px !important;
            line-height: 1.3 !important;
            font-weight: 800 !important;
            text-transform: uppercase !important;
            letter-spacing: 0.06em !important;
            color: #000 !important;
          }
          
          input, select, textarea {
            border: none !important;
            border-bottom: 1px solid #000 !important;
            border-radius: 0 !important;
            background: transparent !important;
            padding: 0 0 0.5mm !important;
            font-size: 12px !important;
            font-weight: 700 !important;
            line-height: 1.3 !important;
            min-height: 5mm !important;
            color: #000 !important;
            box-shadow: none !important;
            outline: none !important;
            -webkit-appearance: none !important;
            -moz-appearance: none !important;
            appearance: none !important;
          }

          input::placeholder, textarea::placeholder {
            font-weight: 700 !important;
            color: #000 !important;
            opacity: 1 !important;
          }
          
          select {
            background-image: none !important;
          }
          
          /* Program & Coverage checkboxes — printable box, ✓ only when selected */
          input[type="checkbox"] {
            display: inline-block !important;
            -webkit-appearance: none !important;
            -moz-appearance: none !important;
            appearance: none !important;
            width: 4.5mm !important;
            height: 4.5mm !important;
            min-height: 0 !important;
            margin: 0 !important;
            padding: 0 !important;
            border: 1.5px solid #000 !important;
            border-radius: 0.5mm !important;
            background: transparent !important;
            position: relative !important;
            flex-shrink: 0 !important;
            box-shadow: none !important;
            outline: none !important;
          }

          input[type="checkbox"]:checked::after {
            content: '✓' !important;
            position: absolute !important;
            inset: 0 !important;
            display: flex !important;
            align-items: center !important;
            justify-content: center !important;
            font-size: 13px !important;
            font-weight: 800 !important;
            line-height: 1 !important;
            color: #000 !important;
          }

          .print-service-checkbox {
            border: 1px solid #000 !important;
            color: #000 !important;
            background: transparent !important;
            display: inline-flex !important;
          }
          
          .border-slate-200, .border-slate-300 {
            border-color: #000 !important;
          }
          
          .text-slate-600, .text-slate-700, .text-slate-800, .text-slate-900 {
            color: #000 !important;
          }
          
          .bg-slate-100, .bg-amber-50 {
            background: transparent !important;
          }
          
          .space-y-2 {
            gap: 1.5mm !important;
          }
          
          .space-y-3 {
            gap: 1.8mm !important;
          }
          
          .space-y-4 {
            gap: 1.8mm !important;
          }

          #enrollment-form .grid {
            gap: 1.2mm !important;
          }

          #enrollment-form h3 {
            margin-bottom: 1.2mm !important;
            padding: 1mm 2mm !important;
            line-height: 1.25 !important;
            font-size: 12px !important;
            font-weight: 800 !important;
            text-transform: uppercase !important;
            letter-spacing: 0.08em !important;
            color: #000 !important;
            background: #e8e8e8 !important;
            border-top: 2px solid #000 !important;
            border-bottom: 1px solid #000 !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }

          #enrollment-form label {
            line-height: 1.25 !important;
            font-size: 10px !important;
            font-weight: 700 !important;
            text-transform: uppercase !important;
            letter-spacing: 0.05em !important;
            margin-bottom: 0.5mm !important;
            color: #000 !important;
          }

          /* Service checklist — clean official boxes */
          #enrollment-form .grid > div[class*="rounded"] {
            padding: 1.2mm 2mm !important;
            border: 1px solid #000 !important;
            border-radius: 1mm !important;
          }

          #enrollment-form .grid > div[class*="rounded"] span:first-child {
            border: 1.2px solid #000 !important;
          }

          #enrollment-form .grid span:last-child {
            font-size: 10px !important;
            font-weight: 600 !important;
            text-transform: none !important;
            letter-spacing: normal !important;
            line-height: 1.3 !important;
          }

          #enrollment-form .mb-1,
          #enrollment-form .mb-1\.5 {
            margin-bottom: 1mm !important;
          }

          #enrollment-form .pb-1,
          #enrollment-form .pb-2 {
            padding-bottom: 1mm !important;
          }

          #enrollment-form .pt-1,
          #enrollment-form .pt-2 {
            padding-top: 1mm !important;
          }

          #enrollment-form .p-2,
          #enrollment-form .p-2\.5 {
            padding: 1.5mm !important;
          }
        }
        
        @media (max-width: 640px) {
          #enrollment-form {
            padding: 8px;
          }
        }
      `}</style>
    </div>
  )

  if (inline) {
    return formContent
  }

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-2 sm:p-4">
      {formContent}
    </div>
  )
}
