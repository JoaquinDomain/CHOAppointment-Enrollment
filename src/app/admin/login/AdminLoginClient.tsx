'use client'

import { useState } from 'react'
import Image from 'next/image'
import { AlertCircle, Eye, EyeOff, Lock, User } from 'lucide-react'
import { useRouter } from 'next/navigation'
import PrivacyPolicyLink from '@/components/PrivacyPolicyLink'

export default function AdminLogin() {
  const router = useRouter()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      const response = await fetch('/api/admin/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ username, password }),
      })

      const data = await response.json().catch(() => null)
      if (!response.ok) {
        setError(data?.error || 'Login failed')
        setPassword('')
        return
      }

      router.replace('/admin')
      router.refresh()
    } catch {
      setError('An error occurred during login')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="mx-auto grid min-h-[70vh] max-w-5xl items-start gap-10 px-4 py-10 sm:px-6 lg:grid-cols-[0.9fr_1.1fr] lg:py-16">
      <aside className="hidden rounded-2xl bg-emerald-950 p-8 text-emerald-50 lg:flex lg:flex-col lg:gap-10">
        <div>
          <Image
            src="/cho-seal.png"
            alt=""
            width={52}
            height={52}
            className="h-12 w-12 rounded-full bg-white object-contain p-0.5 ring-1 ring-white/20"
          />
          <p className="mt-8 text-xs font-medium text-emerald-200">
            City Health Office · Bacolod City
          </p>
          <p className="mt-2 text-2xl font-semibold leading-tight">Administration portal</p>
          <p className="mt-4 max-w-xs text-sm leading-6 text-emerald-100/75">
            Manage appointments, verify patient records, and keep the day moving.
          </p>
        </div>
        <div className="border-t border-white/15 pt-4 text-xs leading-5 text-emerald-100/70">
          <p className="font-medium text-emerald-50">Authorized personnel only</p>
          <p className="mt-2">Access to patient records is recorded in the audit log.</p>
        </div>
      </aside>

      <section className="mx-auto w-full max-w-md">
        <div className="mb-8">
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-emerald-900 lg:hidden">
            CHO Bacolod
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950 lg:mt-0">
            Admin login
          </h1>
          <p className="mt-1 text-sm leading-6 text-slate-500">
            Use your CHO administrator account.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-6 flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
            <p className="text-sm font-medium text-red-800">{error}</p>
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-5">
          <div>
            <label htmlFor="username" className="cho-label">
              Username
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="username"
                type="text"
                value={username}
                onChange={e => setUsername(e.target.value)}
                required
                autoComplete="username"
                className="cho-input !pl-10"
              />
            </div>
          </div>

          <div>
            <label htmlFor="password" className="cho-label">
              Password
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={e => setPassword(e.target.value)}
                required
                autoComplete="current-password"
                className="cho-input !pl-10 !pr-11"
              />
              <button
                type="button"
                onClick={() => setShowPassword(value => !value)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-emerald-800 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        <div className="mt-6 border-t border-slate-200 pt-4 text-xs leading-5 text-slate-500">
          <p>Contact your system administrator if you need access.</p>
          <p className="mt-2">
            Staff access is logged. <PrivacyPolicyLink variant="muted" className="text-xs" />
          </p>
        </div>
      </section>
    </div>
  )
}
