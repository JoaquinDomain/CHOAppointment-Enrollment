export const dynamic = 'force-dynamic'

import AppointmentForm from '@/components/AppointmentForm'

function readBoolean(value: string | undefined): boolean {
  const normalized = value?.trim().toLowerCase()
  return normalized === 'true' || normalized === '1'
}

export default function Home() {
  // NEXT_PUBLIC_* values are normally inlined into the client bundle at build
  // time. Read the environment through an object reference on the server and
  // pass the public site key to the client. This keeps a deployment working
  // when Turnstile is enabled at runtime but the browser bundle was built
  // before the public key was present.
  const runtimeEnv =
    (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {}
  const turnstileEnabled = readBoolean(runtimeEnv['TURNSTILE_ENABLED'])
  const turnstileSiteKey = turnstileEnabled
    ? (runtimeEnv['NEXT_PUBLIC_TURNSTILE_SITE_KEY']?.trim() ?? '')
    : ''

  return (
    <AppointmentForm
      turnstileEnabled={turnstileEnabled}
      turnstileSiteKey={turnstileSiteKey}
    />
  )
}
