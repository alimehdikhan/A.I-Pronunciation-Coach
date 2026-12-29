import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { LogoMark } from '@/components/layout/Logo'
import { LegalLinks } from '@/components/site/LegalLinks'
import { AuthCoach, type CoachAct } from './AuthCoach'

/**
 * Every signed-out page (sign in, create account, reset a password): one form on a blue stage, with the coach
 * looking over the top of it.
 */
export function AuthLayout({
  title,
  intro,
  coach,
  note,
  children,
}: {
  title: string
  intro?: ReactNode
  coach: CoachAct
  /** A line under the form. */
  note?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="relative isolate flex min-h-dvh flex-col overflow-hidden bg-[linear-gradient(180deg,#3d9bff_0%,#1273ee_46%,#0a57cf_100%)] dark:bg-[linear-gradient(180deg,#123f94_0%,#0a2357_44%,#050d22_100%)]">
      <header className="px-5 pt-5 sm:px-8 sm:pt-7">
        <Link
          to="/"
          aria-label="Vocaly AI home"
          className="inline-flex items-center gap-2.5 rounded-lg text-white outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-4 focus-visible:ring-offset-[#1273ee]"
        >
          <span className="grid size-9 place-items-center rounded-[11px] bg-white">
            <LogoMark className="size-6" />
          </span>
          <span className="text-[17px] font-semibold tracking-[-0.02em]">Vocaly AI</span>
        </Link>
      </header>

      <div className="mx-auto flex w-full max-w-[476px] flex-1 flex-col justify-center px-4 pt-8 pb-8">
        <AuthCoach {...coach} />
        <main className="relative z-10 rounded-[28px] bg-card p-6 pt-9 shadow-[0_40px_80px_-32px_rgb(2_16_60/0.6)] sm:p-9 sm:pt-10 dark:bg-[#111318] dark:ring-1 dark:ring-white/10">
          <h1 className="headline text-[32px] text-balance sm:text-[36px]">{title}</h1>
          {intro && <p className="mt-2 text-[16px] leading-relaxed text-pretty text-muted-foreground">{intro}</p>}
          <div className="mt-7">{children}</div>
        </main>
        <div className="mt-6 flex flex-col items-center gap-2 text-center">
          <LegalLinks className="justify-center gap-x-5 text-[13px] text-white/85 [&_a:hover]:text-white" />
          {note && <p className="text-[13px] leading-relaxed text-pretty text-white/75">{note}</p>}
        </div>
      </div>
    </div>
  )
}
