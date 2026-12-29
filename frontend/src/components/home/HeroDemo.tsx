import { ArrowClockwiseIcon, CheckIcon, MicrophoneIcon } from '@phosphor-icons/react'
import { animate, AnimatePresence, motion, useInView, useMotionValue, useMotionValueEvent, type MotionValue } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { EASE_OUT } from './motion'

type Take = 1 | 2
type Phase = 'speaking' | 'result'

/** Each word and when it is said, as a share of the recording. */
const WORDS = [
  { word: 'Thank', at: 0.04 },
  { word: 'you', at: 0.2 },
  { word: 'for', at: 0.32 },
  { word: 'meeting', at: 0.44 },
  { word: 'with', at: 0.6 },
  { word: 'me', at: 0.72 },
  { word: 'today.', at: 0.82 },
]
const SPEAK_SECONDS = 2.6
const READ_MS = 3600

// The two recordings as bar heights (0–1), computed once: the first uneven, the second full and steady.
const BARS = 52
const FLAGGED = 9 // the bars under “Thank”
const syllables = (i: number) => 0.25 + 0.75 * Math.abs(Math.sin((i / BARS) * Math.PI * 7 + 0.35))
const RECORDINGS: Record<Take, number[]> = {
  1: Array.from({ length: BARS }, (_, i) => Math.max(0.08, syllables(i) * (0.25 + 0.6 * Math.abs(Math.sin(i * 2.3) * Math.cos(i * 0.7))))),
  2: Array.from({ length: BARS }, (_, i) => Math.max(0.12, syllables(i) * (0.78 + 0.22 * Math.sin(i * 1.9)))),
}

const RESULTS: Record<Take, { title: string; detail: string; score: string }> = {
  1: {
    title: 'They heard “tank”',
    detail: 'Put the tip of your tongue between your teeth for “th”, then let the air flow.',
    score: '6 of 7 words came through',
  },
  2: { title: 'They heard “thank”', detail: 'That’s it. Every word was easy to follow.', score: '7 of 7 words came through' },
}

/**
 * The product in ten seconds: a sentence is said, one word slips, the coach explains it, and the second try
 * comes through. It plays once by itself; after that the visitor is in charge. The voice field behind it
 * follows along through `clear` and `level`.
 */
export function HeroDemo({ clear, level, still }: { clear: MotionValue<number>; level: MotionValue<number>; still: boolean }) {
  const [take, setTake] = useState<Take>(1)
  const [phase, setPhase] = useState<Phase>(still ? 'result' : 'speaking')
  const [spoken, setSpoken] = useState(still ? WORDS.length : 0)
  const progress = useMotionValue(still ? 1 : 0)
  const cardRef = useRef<HTMLDivElement>(null)
  const barsRef = useRef<HTMLDivElement>(null)
  // On a phone the demo sits below the words: it waits until it can be seen.
  const seen = useInView(cardRef, { once: true, amount: 0.5 })
  const cancel = useRef<() => void>(() => undefined)

  const play = useCallback(
    (next: Take, onDone?: () => void) => {
      cancel.current()
      setTake(next)
      if (still) {
        clear.set(next === 2 ? 1 : 0)
        setPhase('result')
        return
      }
      setPhase('speaking')
      setSpoken(0)
      progress.set(0)
      const voice = animate(progress, 1, {
        duration: SPEAK_SECONDS,
        ease: 'linear',
        onComplete: () => {
          level.set(0)
          setPhase('result')
          onDone?.()
        },
      })
      const field = animate(clear, next === 2 ? 1 : 0, { duration: next === 2 ? SPEAK_SECONDS : 0.9, ease: 'easeInOut' })
      cancel.current = () => {
        voice.stop()
        field.stop()
        level.set(0)
      }
    },
    [clear, level, progress, still],
  )

  useEffect(() => {
    if (still || !seen) return
    let timer = 0
    const opening = window.setTimeout(() => {
      play(1, () => {
        timer = window.setTimeout(() => play(2), READ_MS)
        const stopVoice = cancel.current
        cancel.current = () => {
          window.clearTimeout(timer)
          stopVoice()
        }
      })
    }, 900)
    return () => {
      window.clearTimeout(opening)
      window.clearTimeout(timer)
      cancel.current()
    }
  }, [play, seen, still])

  useMotionValueEvent(progress, 'change', (p) => {
    const said = WORDS.filter((w) => p >= w.at).length
    setSpoken((was) => (was === said ? was : said))
    const now = Math.min(BARS - 1, Math.floor(p * BARS))
    if (p < 1) level.set(RECORDINGS[take][now])
    barsRef.current?.style.setProperty('--played', `${100 - p * 100}%`)
  })

  const result = RESULTS[take]
  const done = phase === 'result'
  const slipped = done && take === 1

  return (
    <div ref={cardRef} className="hero-demo rounded-[28px] p-6 sm:p-8">
      <div className="type-caption flex items-center justify-between text-white/60">
        <span className="flex items-center gap-2">
          <span className={cn('grid size-7 place-items-center rounded-full transition-colors duration-200', done ? 'bg-white/10 text-white/70' : 'bg-primary text-white')}>
            <MicrophoneIcon size={15} weight="fill" />
          </span>
          {done ? (take === 1 ? 'First try' : 'Second try') : 'Listening'}
        </span>
        <span>Example</span>
      </div>

      <p className="type-heading mt-6 leading-[1.34]! text-balance">
        {WORDS.map(({ word }, i) => (
          <span key={word}>
            <span className={cn('demo-said', i >= spoken && 'opacity-30', i === 0 && slipped && 'demo-slipped')}>{word}</span>{' '}
          </span>
        ))}
      </p>

      {/* The recording: one row of bars, and the same row in full strength uncovered as it is played. */}
      <div ref={barsRef} aria-hidden className="relative mt-7 h-20 sm:h-24" style={{ ['--played' as string]: still ? '0%' : '100%' }}>
        {[false, true].map((played) => (
          <div
            key={String(played)}
            className={cn('absolute inset-0 flex items-center justify-between', played && '[clip-path:inset(0_var(--played)_0_0)]')}
          >
            {RECORDINGS[take].map((h, i) => (
              <span
                key={i}
                className={cn(
                  'demo-bar h-full w-[3px] rounded-full sm:w-1',
                  !played ? 'bg-white/15' : slipped && i >= FLAGGED ? 'bg-white/45' : take === 1 && !slipped ? 'bg-white' : 'bg-primary',
                )}
                style={{ transform: `scaleY(${h})` }}
              />
            ))}
          </div>
        ))}
      </div>

      <div className="mt-7 min-h-[9.25rem] border-t border-white/10 pt-6 sm:min-h-[8rem]">
        <AnimatePresence mode="wait" initial={false}>
          {done ? (
            <motion.div
              key={take}
              initial={{ opacity: 0, transform: 'translateY(8px)' }}
              animate={{ opacity: 1, transform: 'translateY(0px)' }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3, ease: EASE_OUT }}
            >
              <p className="type-lead flex items-center gap-2 font-semibold">
                {take === 2 && <CheckIcon size={22} weight="bold" className="text-primary" />}
                {result.title}
              </p>
              <p className="mt-1.5 text-white/70">{result.detail}</p>
            </motion.div>
          ) : (
            <motion.p key="listening" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="text-white/60">
              Checking every sound…
            </motion.p>
          )}
        </AnimatePresence>
      </div>

      <div className="mt-4 flex min-h-10 items-center justify-between gap-4">
        <span className={cn('transition-opacity duration-200', done ? 'opacity-100' : 'opacity-0')}>{result.score}</span>
        <button
          type="button"
          onClick={() => play(take === 1 && done ? 2 : 1)}
          className="group/again flex h-10 shrink-0 items-center gap-2 rounded-full bg-white/10 px-4 font-medium transition-[background-color,transform] duration-150 outline-none hover:bg-white/16 focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.97]"
        >
          <ArrowClockwiseIcon size={16} weight="bold" className="transition-transform duration-300 ease-out group-hover/again:rotate-45" />
          {take === 1 && done ? 'Try again' : 'Replay'}
        </button>
      </div>
    </div>
  )
}
