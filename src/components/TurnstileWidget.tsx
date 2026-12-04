'use client'

import { useEffect, useRef, useState } from 'react'
import { TURNSTILE_ACTION } from '@/constants/turnstile'

/**
 * Cloudflare Turnstile widget for the public booking form.
 *
 * The secret key never reaches the browser: the token produced here is
 * exchanged for a verification on the server. The site key is public and may
 * be supplied by the server component at runtime so a deployment cannot end up
 * with a widget-bearing runtime and a prebuilt client bundle that has no key.
 */

const DEFAULT_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() ?? ''
const SCRIPT_ID = 'cf-turnstile-script'
const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

export type TurnstileStatus = 'idle' | 'ready' | 'expired' | 'error'

interface TurnstileApi {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string
      action?: string
      callback: (token: string) => void
      'expired-callback': () => void
      'error-callback': () => void
      theme?: 'light' | 'dark' | 'auto'
      size?: 'normal' | 'compact' | 'flexible'
    }
  ) => string
  remove: (widgetId?: string) => void
  reset: (widgetId?: string) => void
}

declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

interface TurnstileWidgetProps {
  onToken: (token: string | null) => void
  onStatus?: (status: TurnstileStatus) => void
  siteKey?: string
  resetKey?: number
}

export default function TurnstileWidget({
  onToken,
  onStatus,
  siteKey,
  resetKey = 0,
}: TurnstileWidgetProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const widgetIdRef = useRef<string | null>(null)
  const lastResetKeyRef = useRef(resetKey)
  const onTokenRef = useRef(onToken)
  const onStatusRef = useRef(onStatus)
  const statusRef = useRef<TurnstileStatus>('idle')
  const [failed, setFailed] = useState(false)

  const resolvedSiteKey = (siteKey ?? DEFAULT_SITE_KEY).trim()

  useEffect(() => {
    onTokenRef.current = onToken
  }, [onToken])

  useEffect(() => {
    onStatusRef.current = onStatus
  }, [onStatus])

  useEffect(() => {
    if (!resolvedSiteKey || !containerRef.current) return

    let cancelled = false

    const updateStatus = (status: TurnstileStatus) => {
      statusRef.current = status
      onStatusRef.current?.(status)
    }

    const resetWidget = () => {
      const widgetId = widgetIdRef.current
      if (!widgetId || !window.turnstile) return false

      try {
        window.turnstile.reset(widgetId)
        updateStatus('idle')
        setFailed(false)
        return true
      } catch {
        setFailed(true)
        updateStatus('error')
        onTokenRef.current(null)
        return false
      }
    }

    const render = () => {
      if (cancelled || !containerRef.current) return
      if (!window.turnstile) {
        // The script loaded but the API is unavailable, for example because a
        // content security policy blocked it. Surface it instead of leaving
        // the patient with an empty widget.
        setFailed(true)
        updateStatus('error')
        return
      }
      if (widgetIdRef.current) return
      widgetIdRef.current = window.turnstile.render(containerRef.current, {
        sitekey: resolvedSiteKey,
        action: TURNSTILE_ACTION,
        callback: token => {
          setFailed(false)
          updateStatus('ready')
          onTokenRef.current(token)
        },
        'expired-callback': () => {
          // A Turnstile token is single-use and short-lived. Clear it before
          // the patient can submit it again, show the expiry state, and ask
          // the widget for a fresh challenge.
          onTokenRef.current(null)
          updateStatus('expired')
          resetWidget()
        },
        'error-callback': () => {
          setFailed(true)
          updateStatus('error')
          onTokenRef.current(null)
        },
        theme: 'light',
        size: 'flexible',
      })
    }

    const existing = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null
    if (existing) {
      if (window.turnstile) render()
      else existing.addEventListener('load', render, { once: true })
    } else {
      const script = document.createElement('script')
      script.id = SCRIPT_ID
      script.src = SCRIPT_SRC
      script.async = true
      script.defer = true
      script.addEventListener('load', render, { once: true })
      script.addEventListener(
        'error',
        () => {
          setFailed(true)
          updateStatus('error')
          onTokenRef.current(null)
        },
        { once: true }
      )
      document.head.appendChild(script)
    }

    return () => {
      cancelled = true
      if (window.turnstile && widgetIdRef.current) {
        try {
          window.turnstile.remove(widgetIdRef.current)
        } catch {
          // The widget is already gone.
        }
        widgetIdRef.current = null
      }
      // Do not leave a token behind when the widget is unmounted or its site
      // key changes.
      onTokenRef.current(null)
      statusRef.current = 'idle'
    }
  }, [resolvedSiteKey])

  useEffect(() => {
    if (lastResetKeyRef.current === resetKey) return
    lastResetKeyRef.current = resetKey
    onTokenRef.current(null)
    statusRef.current = 'idle'
    onStatusRef.current?.('idle')

    const widgetId = widgetIdRef.current
    if (!widgetId || !window.turnstile) return

    try {
      window.turnstile.reset(widgetId)
      queueMicrotask(() => setFailed(false))
    } catch {
      queueMicrotask(() => setFailed(true))
      statusRef.current = 'error'
      onStatusRef.current?.('error')
      onTokenRef.current(null)
    }
  }, [resetKey])

  if (!resolvedSiteKey) return null

  return (
    <div className="space-y-2">
      <div ref={containerRef} aria-label="Human verification" />
      {failed ? (
        <p className="text-xs font-medium text-red-700">
          Human verification could not be loaded. Please refresh the page and try again.
        </p>
      ) : null}
    </div>
  )
}
