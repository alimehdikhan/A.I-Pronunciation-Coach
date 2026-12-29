import { useMotionValue, useReducedMotion } from 'motion/react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { HeroDemo } from '@/components/home/HeroDemo'
import { VoiceField } from '@/components/home/VoiceField'
import { LogoMark } from '@/components/layout/Logo'

/**
 * Every signed-out page (sign in, create account, reset a password): the form on one side, and on the other the
 * coach at work, the same live example as the home page. On a phone the example gives way to a band of the voice field.
 */
export function AuthLayout({ title, intro, children }: { title: string; intro?: ReactNode; children: ReactNode }) {
  const still = !!useReducedMotion()
  const clear = useMotionValue(0)
  const level = useMotionValue(0)
  return (
    <div className="min-h-dvh bg-background lg:grid lg:grid-cols-[minmax(0,1.12fr)_minmax(0,1fr)]">
      <aside className="dark relative m-2.5 h-44 overflow-hidden rounded-3xl bg-black text-white sm:h-56 lg:sticky lg:top-3 lg:m-3 lg:mr-0 lg:h-[calc(100dvh-1.5rem)] lg:rounded-[32px]">
        <VoiceField clear={clear} level={level} still={still} className="absolute inset-0" />
        <div aria-hidden className="pointer-events-none absolute inset-0 rounded-[inherit] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.1)]" />
        <div className="relative flex h-full flex-col p-5 lg:p-10 xl:p-12">
          <Link
            to="/"
            aria-label="Vocaly AI home"
            className="flex items-center gap-2.5 self-start rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:ring-offset-4 focus-visible:ring-offset-black"
          >
            <LogoMark className="size-9" />
            <span className="text-[17px] font-semibold tracking-[-0.02em]">Vocaly AI</span>
          </Link>
          <div className="mt-[clamp(1.5rem,7vh,5rem)] pb-8 max-lg:hidden">
            <p className="type-subtitle">Say it. See every sound.</p>
            <p className="type-body mt-3 max-w-[38ch] text-pretty text-white/70 [@media(max-height:52rem)]:hidden">
              The coach listens to every sound you say and shows you what a listener hears.
            </p>
          </div>
          <div className="mt-auto w-full max-w-[34rem] max-lg:hidden [@media(max-height:46rem)]:hidden">
            <HeroDemo clear={clear} level={level} still={still} />
          </div>
        </div>
      </aside>

      <div className="flex items-center justify-center px-5 pt-8 pb-12 sm:px-8 lg:py-12">
        <main className="w-full max-w-[400px]">
          <h1 className="headline text-[36px] text-balance sm:text-[42px]">{title}</h1>
          {intro && <p className="mt-3 text-[16px] leading-relaxed text-pretty text-muted-foreground">{intro}</p>}
          <div className="mt-8">{children}</div>
        </main>
      </div>
    </div>
  )
}
