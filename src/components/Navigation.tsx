'use client'

import Image from 'next/image'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

export default function Navigation() {
  const pathname = usePathname()
  const isHome = pathname === '/'
  const isAdmin = pathname?.startsWith('/admin')
  const isWideAdmin = pathname === '/admin' || pathname?.startsWith('/admin/users')

  const linkClass = (active: boolean) =>
    [
      'border-b-2 pb-0.5 text-sm transition-colors',
      active
        ? 'border-emerald-800 font-semibold text-emerald-900'
        : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900',
    ].join(' ')

  return (
    <header className="sticky top-0 z-40 border-b border-slate-300/70 bg-[#fbfaf6]/95 backdrop-blur">
      <div
        className={`mx-auto flex items-center justify-between gap-4 px-4 py-3 sm:px-6 ${
          isWideAdmin ? 'max-w-[1800px]' : 'max-w-5xl'
        }`}
      >
        <Link href="/" className="flex min-w-0 items-center gap-3">
          <Image
            src="/cho-seal.png"
            alt=""
            width={40}
            height={40}
            className="h-10 w-10 shrink-0 rounded-full object-contain ring-1 ring-slate-900/10"
            priority
          />
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-sm font-semibold tracking-tight text-slate-950">
              CHO Bacolod
            </span>
            <span className="hidden truncate text-[11px] text-slate-500 sm:block">
              City Health Appointment System
            </span>
          </span>
        </Link>

        <nav className="flex shrink-0 items-center gap-4 sm:gap-6" aria-label="Primary">
          <Link href="/" aria-current={isHome ? 'page' : undefined} className={linkClass(isHome)}>
            Book appointment
          </Link>
          {isAdmin && (
            <Link
              href="/admin/login"
              aria-current={isAdmin ? 'page' : undefined}
              className={linkClass(isAdmin)}
            >
              Admin
            </Link>
          )}
        </nav>
      </div>
    </header>
  )
}
