import { CheckIcon, EarIcon, SpeakerHighIcon } from '@phosphor-icons/react'
import { AnimatePresence, motion, useMotionValueEvent, useReducedMotion, useScroll, useTransform } from 'motion/react'
import { useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { EASE_OUT } from './motion'

/* Product UI, drawn the way the app draws it, in one colour: the accent marks the thing to work on. */

interface DemoWord {
  word: string
  verdict: 'fix' | 'check' | 'clear'
  title: string
  detail: string
}

const clearWord = (word: string): DemoWord => ({
  word,
  verdict: 'clear',
  title: 'Came through clearly',
  detail: 'Every sound in this word was easy to follow. Nothing to do here.',
})

const SENTENCE: DemoWord[] = [
  clearWord('I'),
  {
    word: 'think',
    verdict: 'fix',
    title: 'Fix this: “th” said as “s”',
    detail: 'A listener heard “sink”. Rest the tip of your tongue between your teeth and let the air flow.',
  },
  clearWord('the'),
  clearWord('weather'),
  clearWord('will'),
  clearWord('be'),
  {
    word: 'very',
    verdict: 'check',
    title: 'Worth checking: “v”',
    detail: 'This may have come out as a “w”. The coach isn’t sure, so it says so.',
  },
  clearWord('warm'),
]

export function TranscriptDemo() {
  const [selected, setSelected] = useState(1)
  const current = SENTENCE[selected]
  return (
    <div>
      <div role="group" aria-label="Example sentence: choose a word to see what the coach heard" className="type-title -mx-2 flex flex-wrap gap-y-1 sm:-mx-3">
        {SENTENCE.map(({ word, verdict }, i) => (
          <button
            key={word}
            type="button"
            aria-pressed={i === selected}
            onClick={() => setSelected(i)}
            className={cn(
              'demo-word relative rounded-2xl px-2 pb-1 outline-none focus-visible:ring-2 focus-visible:ring-primary sm:px-3',
              verdict === 'fix' && 'text-primary',
            )}
          >
            {i === selected && (
              <motion.span
                layoutId="demo-word"
                aria-hidden
                className={cn('absolute inset-0 rounded-2xl', verdict === 'fix' ? 'bg-primary-soft' : 'bg-fill-strong')}
                transition={{ type: 'spring', duration: 0.45, bounce: 0.15 }}
              />
            )}
            <span className={cn('relative', verdict === 'check' && 'underline decoration-dashed decoration-2 underline-offset-[0.18em]')}>{word}</span>
          </button>
        ))}
      </div>
      <div className="mt-8 grid gap-6 border-t border-border pt-6 md:mt-12 md:grid-cols-2 md:gap-12">
        <div aria-live="polite" className="min-h-[7.5rem] md:min-h-[6rem]">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={selected}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.12, ease: EASE_OUT }}
            >
              <p className="font-semibold">{current.title}</p>
              <p className="mt-1 max-w-md text-muted-foreground">{current.detail}</p>
            </motion.div>
          </AnimatePresence>
        </div>
        <p className="flex items-start gap-3">
          <EarIcon size={24} weight="fill" className="mt-0.5 shrink-0 text-muted-foreground" />
          <span>
            <span className="text-muted-foreground">Would a listener understand you?</span>
            <br />
            <b className="font-semibold">Mostly</b>, 7 of 8 words came through.
          </span>
        </p>
      </div>
    </div>
  )
}

export function ListenDemo() {
  return (
    <div>
      <div className="type-caption mb-3 flex items-center justify-between text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <SpeakerHighIcon size={16} weight="fill" /> Emma, British
        </span>
        <span className="tabular-nums">7 of 20</span>
      </div>
      <div className="type-lead grid grid-cols-2 gap-3 text-center font-semibold">
        <div className="flex items-center justify-center gap-2 rounded-2xl border-2 border-primary bg-primary-soft py-5">
          think <CheckIcon size={20} weight="bold" className="text-primary" aria-label="Correct" />
        </div>
        <div className="rounded-2xl border-2 border-border py-5 text-muted-foreground">sink</div>
      </div>
    </div>
  )
}

export function TipDemo() {
  return (
    <div>
      <div className="type-caption text-muted-foreground">Tip in Hindi for “very”</div>
      <p lang="hi" className="type-heading mt-3 leading-[1.5]! font-medium! tracking-normal!">
        ऊपर के दाँत निचले होंठ पर हल्के से टिकाएँ और गूँज के साथ बोलें।
      </p>
    </div>
  )
}

// Bar heights (0–1) for the before/after waveforms: computed once, so the picture never changes between renders.
// Day 1 is hesitant and uneven; day 30 is steady and full.
const BARS = 64
const WAVE_BEFORE = Array.from({ length: BARS }, (_, i) => 0.06 + 0.6 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.31)) ** 1.6)
const WAVE_AFTER = Array.from({ length: BARS }, (_, i) => 0.34 + 0.64 * Math.abs(Math.sin(i * 0.41 + 0.4)))

function Bars({ heights, className }: { heights: number[]; className?: string }) {
  return (
    <div aria-hidden className={cn('flex items-center justify-between', className)}>
      {heights.map((h, i) => (
        <span
          key={i}
          className={cn('h-full w-[3px] rounded-full bg-current lg:w-1.5', i % 2 === 1 && 'max-md:hidden')}
          style={{ transform: `scaleY(${h})` }}
        />
      ))}
    </div>
  )
}

/** Thirty days of practice under the reader's thumb: the scroll turns the first recording into the last. */
export function ProgressDemo() {
  const ref = useRef<HTMLDivElement>(null)
  const dayRef = useRef<HTMLSpanElement>(null)
  const reduce = useReducedMotion()
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 0.8', 'end 0.55'] })
  const color = useTransform(scrollYProgress, (p) => `color-mix(in oklab, var(--primary) ${Math.round(p * 100)}%, var(--subtle))`)
  useMotionValueEvent(scrollYProgress, 'change', (p) => {
    if (reduce) return
    const bars = ref.current?.querySelectorAll<HTMLElement>('[data-bars] span')
    bars?.forEach((bar, i) => {
      // The change travels along the recording rather than happening everywhere at once.
      const local = Math.min(1, Math.max(0, p * 1.6 - (i / BARS) * 0.6))
      bar.style.transform = `scaleY(${WAVE_BEFORE[i] + (WAVE_AFTER[i] - WAVE_BEFORE[i]) * local})`
    })
    if (dayRef.current) dayRef.current.textContent = String(1 + Math.round(p * 29))
  })
  if (reduce)
    return (
      <div className="space-y-6">
        <div>
          <p className="type-heading">Day 1</p>
          <Bars heights={WAVE_BEFORE} className="mt-3 h-20 text-subtle" />
        </div>
        <div>
          <p className="type-heading">Day 30</p>
          <Bars heights={WAVE_AFTER} className="mt-3 h-20 text-primary" />
        </div>
        <p className="type-caption text-muted-foreground">Illustration</p>
      </div>
    )
  return (
    <div ref={ref}>
      <div className="flex items-baseline justify-between">
        <p className="type-subtitle tabular-nums" aria-label="From day 1 to day 30">
          Day <span ref={dayRef}>1</span>
        </p>
        <p className="type-caption text-muted-foreground">Illustration</p>
      </div>
      <motion.div data-bars style={{ color }}>
        <Bars heights={WAVE_BEFORE} className="mt-6 h-36 md:h-52" />
      </motion.div>
    </div>
  )
}

const RUBRIC = [
  { label: 'Answers the question', value: 5 },
  { label: 'Clear structure', value: 3 },
  { label: 'Specific example', value: 2 },
]

const STAR = [
  { part: 'Situation', done: true },
  { part: 'Task', done: true },
  { part: 'Action', done: true },
  { part: 'Result', done: false },
]

export function InterviewDemo() {
  const reduce = useReducedMotion()
  return (
    <motion.div className="space-y-8" initial="hidden" whileInView="shown" viewport={{ once: true, margin: '0px 0px -25% 0px' }}>
      <p className="type-lead flex items-start gap-3 font-semibold">
        <SpeakerHighIcon size={24} weight="fill" className="mt-0.5 shrink-0 text-muted-foreground" />
        <span className="text-balance">“Tell me about a time you solved a difficult problem at work.”</span>
      </p>
      <div className="space-y-4">
        {RUBRIC.map((row, i) => (
          <div key={row.label} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 sm:grid-cols-[11rem_1fr_auto]">
            <span className="text-muted-foreground">{row.label}</span>
            <span className="h-1.5 overflow-hidden rounded-full bg-fill-strong max-sm:order-3 max-sm:col-span-2">
              <motion.span
                className="block h-full origin-left rounded-full bg-foreground"
                variants={{
                  hidden: { transform: `scaleX(${reduce ? row.value / 5 : 0})` },
                  shown: { transform: `scaleX(${row.value / 5})`, transition: { duration: 0.9, ease: EASE_OUT, delay: 0.15 + i * 0.1 } },
                }}
              />
            </span>
            <span className="tabular-nums">{row.value} of 5</span>
          </div>
        ))}
      </div>
      <div className="border-t border-border pt-6">
        <ul className="flex flex-wrap gap-x-6 gap-y-2">
          {STAR.map(({ part, done }) => (
            <li key={part} className={cn('flex items-center gap-1.5', done ? 'text-muted-foreground' : 'font-semibold text-primary')}>
              {done && <CheckIcon size={16} weight="bold" />} {part}
              {!done && ' is missing'}
            </li>
          ))}
        </ul>
        <p className="mt-3">You didn’t say what happened in the end. Close with the result.</p>
      </div>
    </motion.div>
  )
}
