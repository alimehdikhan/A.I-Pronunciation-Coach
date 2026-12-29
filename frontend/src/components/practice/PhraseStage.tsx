import { CaretLeftIcon, CaretRightIcon, MagicWandIcon, PencilSimpleIcon, SpinnerGapIcon, SquaresFourIcon } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import type { ReactNode } from 'react'
import { Tip } from '@/components/common'
import { ListenButton } from '@/components/tutor/SpeakButton'
import { Button } from '@/components/ui/button'
import { usePronunciation } from '@/lib/queries'
import type { Phrase } from '@/lib/sentences'
import { SLOW_RATE } from '@/lib/speech'
import { cn } from '@/lib/utils'
import type { Target } from '@/store/practice'
import { useSettings } from '@/store/settings'

const SOURCE_LABEL: Record<Target['source'], string> = {
  library: '',
  custom: 'Your text',
  drill: 'Sound drill',
  word: 'Single word',
}

/** The phrase to say: large type with IPA beneath each word. */
export function PhraseStage({
  target,
  phrase,
  position,
  onPrev,
  onNext,
  onBrowse,
  onSuggest,
  suggesting,
  level,
  children,
}: {
  target: Target
  phrase?: Phrase
  position?: { index: number; total: number }
  onPrev: () => void
  onNext: () => void
  onBrowse: () => void
  /** Ask the coach for a new sentence aimed at the learner's weakest sound. */
  onSuggest?: () => void
  suggesting?: boolean
  /** The level switch, at the head of the stage: it decides which phrases come up. */
  level?: ReactNode
  children?: ReactNode
}) {
  const style = useSettings((s) => s.phoneticStyle)
  const { data: pronunciation } = usePronunciation(target.text)
  const words = target.text.split(/\s+/).filter(Boolean)
  const long = target.text.length > 70

  return (
    <div className="surface relative flex flex-col overflow-hidden lg:min-h-[min(46rem,calc(100dvh-18.5rem))]">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-3 p-4 sm:p-5">
        {level}
        <div className="flex items-center gap-2 max-sm:w-full max-sm:[&>*]:flex-1">
          {onSuggest && (
            <Tip content="A new sentence for your weakest sound">
              <Button variant="secondary" size="sm" onClick={onSuggest} disabled={suggesting}>
                {suggesting ? <SpinnerGapIcon className="animate-spin" /> : <MagicWandIcon weight="bold" />} For me
              </Button>
            </Tip>
          )}
          <Button variant="secondary" size="sm" onClick={onBrowse}>
            <SquaresFourIcon weight="bold" /> All phrases
          </Button>
        </div>
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={target.text}
          initial={{ opacity: 0, y: 10, filter: 'blur(6px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          exit={{ opacity: 0, y: -6, filter: 'blur(4px)' }}
          transition={{ duration: 0.35, ease: [0.25, 0.1, 0.25, 1] }}
          className="flex flex-1 flex-col items-center justify-center px-5 pt-5 pb-2 text-center sm:px-12 sm:pt-8 sm:pb-8"
        >
          <p
            className={cn(
              'mx-auto flex max-w-4xl flex-wrap justify-center gap-x-[0.3em] gap-y-4 font-display font-semibold tracking-[-0.032em]',
              long ? 'text-[26px] leading-[1.12] sm:text-[38px]' : 'text-[32px] leading-[1.08] sm:text-[54px]',
            )}
          >
            {words.map((word, i) => {
              const entry = pronunciation?.words[i]
              const ipa = entry?.ipa
              // Plain letters by default; fall back to the symbols for a word the dictionary cannot spell out.
              const simple = entry?.respelling
              const shown = style === 'ipa' ? (ipa ? `/${ipa}/` : null) : (simple ?? (ipa ? `/${ipa}/` : null))
              const asSymbols = style === 'ipa' || !simple
              return (
                <span key={`${word}-${i}`} className="inline-flex flex-col items-center">
                  <span>{word}</span>
                  {style !== 'off' && (
                    <span
                      className={cn(
                        'mt-1.5 text-[14px] leading-snug font-normal tracking-normal text-muted-foreground transition-opacity sm:text-[17px]',
                        asSymbols && 'ipa',
                        shown ? 'opacity-100' : 'opacity-0',
                      )}
                    >
                      {shown ?? '·'}
                    </span>
                  )}
                </span>
              )
            })}
          </p>
          <div className="mt-6 flex items-center justify-center gap-2 sm:mt-9">
            <Tip content="Previous (←)">
              <Button variant="ghost" size="icon" onClick={onPrev} aria-label="Previous phrase">
                <CaretLeftIcon weight="bold" />
              </Button>
            </Tip>
            <ListenButton text={target.text} speakKey="stage-normal" label="Listen" once={target.source === 'custom'} />
            <ListenButton text={target.text} speakKey="stage-slow" rate={SLOW_RATE} label="Slowly" once={target.source === 'custom'} />
            <Tip content="Next (N)">
              <Button variant="ghost" size="icon" onClick={onNext} aria-label="Next phrase">
                <CaretRightIcon weight="bold" />
              </Button>
            </Tip>
          </div>
          <div className="flex min-h-8 sm:mt-3 items-center justify-center text-[13px] text-subtle tabular-nums">
            {position && target.source === 'library' ? (
              <span>
                {phrase && `${phrase.category}, `}
                {position.index + 1} of {position.total}
              </span>
            ) : (
              <span className="flex items-center gap-1">
                {phrase?.category ?? SOURCE_LABEL[target.source]}
                {target.source === 'custom' && (
                  <Button variant="ghost" size="sm" onClick={onBrowse}>
                    <PencilSimpleIcon weight="bold" /> Edit
                  </Button>
                )}
              </span>
            )}
          </div>
        </motion.div>
      </AnimatePresence>

      {children && <div className="px-5 pb-7 sm:px-7">{children}</div>}
    </div>
  )
}
