import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { lazy, Suspense, useState } from 'react'
import { CoachFace } from '@/components/coach/CoachFace'
import { cn } from '@/lib/utils'

const Coach3D = lazy(() => import('@/components/coach/Coach3D'))

const SIZE = 168
const RINGS = [300, 460, 660, 900, 1180, 1500]

export interface CoachAct {
  /** Where its eyes go, from -1 to 1 each way: along the text being typed. */
  look?: { x: number; y: number } | null
  /** A password is being typed: it ducks behind the form. `peek` when the password is shown. */
  shy?: 'shut' | 'peek' | null
  /** What it says. */
  say: string
}

/** One of the coach's hands, holding on to the top edge of the form. */
function Hand({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'absolute -top-3 z-20 h-[27px] w-[38px] rounded-[50%] bg-[radial-gradient(circle_at_38%_26%,#ffffff,#eef0f6_58%,#c6ccda)]',
        'shadow-[0_5px_9px_-3px_rgb(10_30_80/0.45)]',
        className,
      )}
    />
  )
}

/**
 * The 3D coach peeking over the top of the sign-in form. It watches what is typed, ducks when it is a
 * password, and has a word to say. Decorative: everything that matters is also said in the form.
 */
export function AuthCoach({ look = null, shy = null, say }: CoachAct) {
  const reduce = !!useReducedMotion()
  const [shown, setShown] = useState(false)
  const [failed, setFailed] = useState(false)
  const live = shown && !failed
  const duck = shy === 'shut' ? 0.42 : shy === 'peek' ? 0.16 : 0
  return (
    <div aria-hidden className="pointer-events-none relative h-[132px] select-none">
      {/* Its voice, spreading out behind the form. */}
      <div className="absolute top-[84px] left-[108px] -z-10">
        {RINGS.map((ring, i) => (
          <motion.span
            key={ring}
            className="absolute rounded-full border-[1.5px] border-white"
            style={{ width: ring, height: ring, left: -ring / 2, top: -ring / 2 }}
            initial={{ opacity: 0.2 - i * 0.026 }}
            animate={reduce ? undefined : { opacity: [0.2 - i * 0.026, 0.42 - i * 0.05, 0.2 - i * 0.026] }}
            transition={{ duration: 4.8, delay: i * 0.45, repeat: Infinity, ease: 'easeInOut' }}
          />
        ))}
      </div>

      <motion.div
        className="absolute top-0 left-6"
        style={{ width: SIZE, height: SIZE }}
        initial={reduce ? false : { transform: 'translateY(90%)' }}
        animate={{ transform: `translateY(${duck * 100}%)` }}
        transition={reduce ? { duration: 0 } : { type: 'spring', duration: 0.55, bounce: 0.22 }}
      >
        <CoachFace size={SIZE} className={cn('absolute inset-0 transition-opacity duration-300', live && 'opacity-0')} />
        {!failed && (
          <Suspense fallback={null}>
            <span className={cn('grid place-items-center transition-opacity duration-300', live ? 'opacity-100' : 'opacity-0')}>
              <Coach3D size={SIZE} still={reduce} look={look} shy={shy} onReady={() => setShown(true)} onFail={() => setFailed(true)} />
            </span>
          </Suspense>
        )}
      </motion.div>

      <div className="absolute top-5 left-[204px]">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.p
            key={say}
            initial={{ opacity: 0, transform: reduce ? 'none' : 'scale(0.92) translateY(6px)' }}
            animate={{ opacity: 1, transform: 'scale(1) translateY(0px)' }}
            exit={{ opacity: 0, transition: { duration: 0.1 } }}
            transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
            className="relative w-max max-w-[min(190px,calc(100vw-250px))] origin-bottom-left rounded-[18px] rounded-bl-[5px] bg-white px-4 py-2.5 text-[15px] leading-snug font-medium text-balance text-[#1d1d1f] shadow-[0_12px_30px_-12px_rgb(3_20_70/0.5)]"
          >
            {say}
          </motion.p>
        </AnimatePresence>
      </div>

      <Hand className="top-auto -bottom-3 left-[20px] -rotate-6" />
      <Hand className="top-auto -bottom-3 left-[158px] rotate-6" />
    </div>
  )
}
