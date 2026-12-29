import {
  ArrowDownRightIcon,
  ArrowUpRightIcon,
  } from '@phosphor-icons/react'
import { motion, useReducedMotion } from 'motion/react'
import { describeSound } from '@/lib/plain'
import type { SoundMastery } from '@/lib/types'
import { cn } from '@/lib/utils'
import { useUI } from '@/store/ui'

const STATUS: Record<SoundMastery['status'], { label: string; tone: string }> = {
  needs_work: { label: 'Needs practice', tone: 'text-bad' },
  getting_there: { label: 'Getting there', tone: 'text-warn' },
  solid: { label: 'Got it', tone: 'text-good' },
  new: { label: 'Just started', tone: 'text-muted-foreground' },
}

/**
 * Every sound you have tried a few times: how often you get it right, how often you have tried it,
 * and whether it is getting better. Written in plain words: the sound is named by its spelling
 * and an example word, never by its phonetic symbol (that is one tap away in the sound guide).
 */
export function SoundMasteryGrid({ sounds }: { sounds: SoundMastery[] }) {
  const openPhoneme = useUI((s) => s.openPhoneme)
  const reduce = useReducedMotion()
  return (
    <>
      <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {sounds.map((s, index) => {
          const status = STATUS[s.status]
          const { spelled, word } = describeSound(s)
          // Rounded down on purpose: 89.7% must not read "90%" next to a sound that is "Got it" at 90%.
          const percent = Math.floor(s.clean_rate * 100 + 1e-9)
          return (
            <motion.li
              key={s.phoneme}
              initial={reduce ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: Math.min(0.5, index * 0.04), type: 'spring', stiffness: 300, damping: 26 }}
            >
              <motion.button
                type="button"
                onClick={() => openPhoneme(s.phoneme)}
                whileTap={{ scale: 0.98 }}
                title={`${s.attempts} ${s.attempts === 1 ? 'try' : 'tries'}. Tap to see how to make the ${spelled} sound`}
                className="flex h-full w-full flex-col gap-3 rounded-2xl bg-fill p-4 text-left outline-none transition-colors hover:bg-fill-strong focus-visible:ring-2 focus-visible:ring-primary"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-baseline gap-2">
                    <span className="text-[26px] leading-none font-semibold tracking-[-0.025em]">{spelled}</span>
                    {word && <span className="truncate text-[13px] text-muted-foreground">as in {word}</span>}
                  </span>
                  {s.trend === 'improving' && (
                    <span className="flex shrink-0 items-center gap-0.5 text-[11px] font-medium text-good">
                      <ArrowUpRightIcon size={14} weight="bold" /> Improving
                    </span>
                  )}
                  {s.trend === 'slipping' && (
                    <span className="flex shrink-0 items-center gap-0.5 text-[11px] font-medium text-bad">
                      <ArrowDownRightIcon size={14} weight="bold" /> Slipping
                    </span>
                  )}
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-fill-strong" aria-hidden>
                  <motion.div
                    className={cn(
                      'h-full w-full origin-left rounded-full',
                      s.status === 'solid' ? 'bg-good' : s.status === 'needs_work' ? 'bg-bad' : 'bg-warn',
                    )}
                    initial={reduce ? false : { scaleX: 0 }}
                    animate={{ scaleX: percent / 100 }}
                    transition={{ delay: Math.min(0.5, index * 0.04) + 0.15, duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                  />
                </div>
                <div className="mt-auto flex items-baseline justify-between gap-2 text-[13px]">
                  <span className={cn('font-medium', status.tone)}>{status.label}</span>
                  <span className="text-muted-foreground tabular-nums">{percent}%</span>
                </div>
              </motion.button>
            </motion.li>
          )
        })}
      </ul>
      <p className="mt-4 text-[13px] text-pretty text-subtle">
        The bar shows how often you say each sound correctly. The sounds that need the most practice are at the top. Tap one to see how to
        make it.
      </p>
    </>
  )
}
