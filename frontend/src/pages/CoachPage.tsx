import { Icon3D } from '@/components/ui/icon-3d'
import { useSoundName } from '@/lib/soundNames'
import { ArrowClockwiseIcon, ArrowLeftIcon, ArrowRightIcon, CheckCircleIcon, QuestionIcon, TrendDownIcon, TrendUpIcon, XCircleIcon } from '@phosphor-icons/react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { EmptyState, Pill, SectionLabel } from '@/components/common'
import { PageHeader } from '@/components/layout/AppShell'
import { MicDisc } from '@/components/practice/MicDisc'
import { SignInActions } from '@/components/auth/SignInGate'
import { PracticeWriter } from '@/components/coach/PracticeWriter'
import { ListenDrill } from '@/components/drills/ListenDrill'
import { SpeakChip } from '@/components/tutor/SpeakButton'
import { TalkButton } from '@/components/voice/TalkButton'
import { useSpeaker } from '@/lib/speech'
import { describeSound } from '@/lib/plain'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useRecorder, type Recording } from '@/hooks/useRecorder'
import { api, ApiError } from '@/lib/api'
import { errorLine } from '@/lib/errors'
import { keys, useCoachPlan } from '@/lib/queries'
import type { CoachPlan, EvaluationResult, SessionStep, SoundMastery } from '@/lib/types'
import { cn } from '@/lib/utils'
import { useSettings } from '@/store/settings'

// ---- outcomes ---------------------------------------------------------------

interface Outcome {
  /** true: the focus sound was clean; false: it slipped; null: it could not be judged (word not heard). */
  ok: boolean | null
  heard: string
  /** What the sound turned into, when it slipped. */
  became: string | null
}

/** Was the focus sound clean in this recording? */
function focusOutcome(result: EvaluationResult, phoneme: string): Outcome {
  const heard = result.transcription.trim()
  const detailed = result.words.flatMap((w) => (w.phonemes ?? []).filter((p) => p.phoneme === phoneme))
  if (detailed.length) {
    // Like the saved history, only a "fix" slip counts as a miss; a borderline one does not.
    const bad = detailed.find((p) => p.flagged && p.tier !== 'check')
    return { ok: !bad, heard, became: bad?.alternative ?? null }
  }
  const ops = result.words.flatMap((w) => w.alignment.filter((op) => op.expected === phoneme && op.op !== 'insert'))
  if (ops.length) {
    const bad = ops.find((op) => op.op !== 'equal' && op.tier !== 'check')
    return { ok: !bad, heard, became: bad ? bad.actual || null : null }
  }
  return { ok: null, heard, became: null }
}

function verdict(before: number | null, rate: number): 'baseline' | 'better' | 'worse' | 'same' {
  if (before === null) return 'baseline'
  if (rate >= before + 0.15) return 'better'
  if (rate <= before - 0.15) return 'worse'
  return 'same'
}

// ---- small pieces -----------------------------------------------------------

const TREND = {
  improving: { icon: <TrendUpIcon weight="bold" />, label: 'Improving', tone: 'good' as const },
  slipping: { icon: <TrendDownIcon weight="bold" />, label: 'Slipping', tone: 'bad' as const },
  steady: { icon: null, label: 'Steady', tone: 'neutral' as const },
  new: { icon: null, label: 'New', tone: 'neutral' as const },
}

/** One sound in the learner's list: how it is spelled, a word that has it, and how often it comes out right. */
function SoundRow({ sound }: { sound: SoundMastery }) {
  const { spelled, word } = describeSound(sound)
  // Rounded down so 89.7% never reads "90%" beside a sound that is "solid" at 90%.
  const pct = Math.floor(sound.clean_rate * 100 + 1e-9)
  const bar = sound.status === 'solid' ? 'bg-good' : sound.status === 'needs_work' ? 'bg-bad' : 'bg-warn'
  return (
    <li className="grid grid-cols-[2.25rem_1fr_auto] items-center gap-x-3 py-2.5" title={`Right ${sound.clean} of ${sound.attempts} times`}>
      <span className="text-[20px] leading-none font-semibold tracking-[-0.02em]">{spelled}</span>
      <span className="min-w-0">
        <span className="block truncate text-[13px] text-muted-foreground">{word ? `as in ${word}` : 'sound'}</span>
        <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-fill-strong" aria-hidden>
          <span className={cn('block h-full origin-left rounded-full', bar)} style={{ transform: `scaleX(${pct / 100})` }} />
        </span>
      </span>
      <span className="w-10 text-right text-[14px] font-semibold tabular-nums">{sound.status === 'new' ? 'New' : `${pct}%`}</span>
    </li>
  )
}

/** Records one word or sentence and reports whether the focus sound was clean. */
function Practiser({
  text,
  phoneme,
  username,
  level,
  maxSeconds,
  previous,
  onOutcome,
}: {
  text: string
  phoneme: string
  username: string
  level: 'beginner' | 'intermediate' | 'advanced'
  maxSeconds: number
  previous?: Outcome
  onOutcome: (outcome: Outcome) => void
}) {
  const queryClient = useQueryClient()
  const evaluate = useMutation({
    mutationFn: api.evaluateRecording,
    meta: { silent: true },
    onSuccess: ({ result }) => {
      onOutcome(focusOutcome(result, phoneme))
      void queryClient.invalidateQueries({ queryKey: keys.analytics(username) })
      void queryClient.invalidateQueries({ queryKey: keys.history(username) })
    },
  })
  const onRecorded = useCallback(
    ({ blob, filename }: Recording) => evaluate.mutate({ audio: blob, filename, text, difficulty: level, username }),
    [evaluate, level, text, username],
  )
  const recorder = useRecorder({ maxSeconds, minSeconds: 0.3, onRecorded, onError: (m) => toast.error(m) })
  const recording = recorder.state === 'recording'
  const busy = evaluate.isPending || recorder.state === 'requesting'

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-fill p-3.5">
      <button
        type="button"
        disabled={busy}
        onClick={() => recorder.toggle()}
        aria-label={recording ? 'Stop recording' : `Record “${text}”`}
        className="group shrink-0 rounded-full outline-none transition-transform active:scale-95 focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-50"
      >
        <MicDisc size={44} recording={recording} />
      </button>

      <div className="min-w-0 flex-1">
        <div className="truncate text-[16px] font-semibold">{text}</div>
        <div className="text-xs text-muted-foreground">
          {recording
            ? 'Listening… tap to stop'
            : evaluate.isPending
              ? 'Checking the sound…'
              : evaluate.error
                ? errorLine(evaluate.error)
                : previous
                  ? previous.heard
                    ? `Heard “${previous.heard}”`
                    : 'Nothing heard'
                  : 'Tap the mic and say it'}
        </div>
      </div>

      {previous && !busy && !recording && (
        <span className="flex items-center gap-1.5 text-[13px] font-semibold">
          {previous.ok === true && (
            <>
              <CheckCircleIcon size={20} weight="fill" className="text-good" /> <span className="text-good">Clean</span>
            </>
          )}
          {previous.ok === false && (
            <>
              <XCircleIcon size={20} weight="fill" className="text-bad" />
              <span className="text-bad">{previous.became ? `Came out as /${previous.became}/` : 'Slipped'}</span>
            </>
          )}
          {previous.ok === null && (
            <>
              <QuestionIcon size={20} weight="fill" className="text-warn" /> <span className="text-warn">Not heard clearly</span>
            </>
          )}
        </span>
      )}
      <SpeakChip text={text} rate={0.8}>
        Hear it
      </SpeakChip>
    </div>
  )
}

// ---- the session ----------------------------------------------------------------

function Session({ plan, username }: { plan: CoachPlan; username: string }) {
  const soundName = useSoundName()
  const level = useSettings((s) => s.level)
  const [index, setIndex] = useState(0)
  const [results, setResults] = useState<Record<string, Outcome>>({})
  const step: SessionStep = plan.session[index]
  const focus = plan.focus
  const last = index === plan.session.length - 1
  const { prefetch } = useSpeaker()

  // The session knows every clip it will ask for. Fetch them now, in the order they are needed,
  // so each Listen press finds its audio ready instead of waiting for the voice to render it.
  useEffect(() => {
    plan.session.forEach((s) => (s.pairs ?? []).forEach((pair) => pair.forEach((word) => prefetch(word))))
    focus.words.forEach((word) => prefetch(word, 0.8))
    if (focus.sentence) prefetch(focus.sentence, 0.8)
  }, [plan, focus, prefetch])

  const record = (key: string) => (outcome: Outcome) => setResults((r) => ({ ...r, [key]: outcome }))

  const judged = Object.values(results).filter((o) => o.ok !== null)
  const clean = judged.filter((o) => o.ok).length
  const rate = judged.length ? clean / judged.length : 0
  const before = focus.stats && focus.stats.attempts >= 3 ? focus.stats.clean_rate : null

  return (
    <section className="surface flex flex-col p-6 sm:p-8 lg:min-h-[34rem]">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <SectionLabel className="mb-0">Today&rsquo;s session</SectionLabel>
        <ol className="flex items-center gap-1.5" aria-label="Session progress">
          {plan.session.map((s, i) => (
            <li key={s.kind}>
              <button
                type="button"
                onClick={() => setIndex(i)}
                aria-label={s.title}
                aria-current={i === index}
                className={cn('h-2 rounded-full transition-[width,background-color] duration-200 ease-out', i === index ? 'w-8 bg-primary' : i < index ? 'w-4 bg-primary/50' : 'w-4 bg-fill-strong')}
              />
            </li>
          ))}
        </ol>
      </div>

      <div className="mb-1.5 text-[14px] text-muted-foreground tabular-nums">
        Step {index + 1} of {plan.session.length}
      </div>
      <h3 className="headline text-[28px] sm:text-[34px]">{step.title}</h3>
      <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-muted-foreground">{step.instruction}</p>

      <div className="mt-6 space-y-3">
        {step.kind === 'learn' && (
          <ol className="space-y-2.5">
            {(step.steps ?? []).map((line, i) => (
              <li key={i} className="flex gap-3 text-[15px] leading-relaxed">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-fill-strong text-xs font-semibold tabular-nums">
                  {i + 1}
                </span>
                {line}
              </li>
            ))}
            {(focus.why_wrong || focus.confused_with.length > 0) && (
              <li className="rounded-2xl bg-warn-soft p-4 text-[14px] leading-relaxed">
                {focus.why_wrong || (
                  <>
                    Learners often replace this sound with{' '}
                    <span className="font-semibold">{focus.confused_with.map((c) => soundName(c).text).join(', ')}</span>.
                  </>
                )}
              </li>
            )}
          </ol>
        )}

        {step.kind === 'listen' &&
          (step.pairs ?? []).map(([a, b]) => (
            <div key={a + b} className="flex flex-wrap items-center gap-2">
              <SpeakChip text={a} tone="good">
                {a}
              </SpeakChip>
              <span className="text-xs text-subtle">not</span>
              <SpeakChip text={b}>{b}</SpeakChip>
            </div>
          ))}

        {step.kind === 'discriminate' && step.phoneme && <ListenDrill focus={step.phoneme} trials={step.trials ?? 10} />}

        {step.kind === 'words' &&
          (step.words ?? []).map((word) => (
            <div key={word}>
              <Practiser
                text={word}
                phoneme={focus.phoneme}
                username={username}
                level={level}
                maxSeconds={5}
                previous={results[`w:${word}`]}
                onOutcome={record(`w:${word}`)}
              />
              {(step.your_words ?? []).includes(word) && (
                <div className="mt-1 ml-1 text-[11px] font-medium text-subtle">One of your tricky words</div>
              )}
            </div>
          ))}

        {step.kind === 'sentence' && step.sentence && (
          <Practiser
            text={step.sentence}
            phoneme={focus.phoneme}
            username={username}
            level={level}
            maxSeconds={14}
            previous={results.sentence}
            onOutcome={record('sentence')}
          />
        )}

        {step.kind === 'review' && (
          <div className="space-y-4">
            {judged.length === 0 ? (
              <p className="text-[15px] text-muted-foreground">
                You did not record anything this time. Go back to the word step and say a few, then come back for your review.
              </p>
            ) : (
              <>
                <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
                  <div>
                    <div className="headline text-[44px] tabular-nums">
                      {clean}
                      <span className="text-[26px] text-muted-foreground">/{judged.length}</span>
                    </div>
                    <div className="text-xs text-muted-foreground">
                      times {focus.label || `/${focus.phoneme}/`} came out clean today
                    </div>
                  </div>
                  {before !== null && (
                    <div>
                      <div className="headline text-[44px] text-muted-foreground tabular-nums">{Math.round(before * 100)}%</div>
                      <div className="text-xs text-muted-foreground">your clean rate before today</div>
                    </div>
                  )}
                </div>
                <p className="rounded-2xl bg-fill p-4 text-[15px] leading-relaxed">
                  {
                    {
                      baseline: `That is your starting point for /${focus.phoneme}/: ${Math.round(rate * 100)}% clean. I will measure your next session against it.`,
                      better: `That is clearly better than before (${Math.round(rate * 100)}% against ${Math.round((before ?? 0) * 100)}%). Whatever you changed, keep it.`,
                      same: `About the same as your usual (${Math.round(rate * 100)}%). Go back to the mouth steps and exaggerate the movement on your next session.`,
                      worse: `Lower than your usual today (${Math.round(rate * 100)}% against ${Math.round((before ?? 0) * 100)}%). That happens. Rest, then try again slowly.`,
                    }[verdict(before, rate)]
                  }
                </p>
              </>
            )}
          </div>
        )}
      </div>

      <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-8">
        <Button variant="ghost" className="-ml-3" disabled={index === 0} onClick={() => setIndex(index - 1)}>
          <ArrowLeftIcon weight="bold" /> Back
        </Button>
        {last ? (
          <Button asChild size="lg">
            <Link to="/practice">
              Back to practice <ArrowRightIcon weight="bold" />
            </Link>
          </Button>
        ) : (
          <Button size="lg" onClick={() => setIndex(index + 1)}>
            {step.kind === 'words' || step.kind === 'sentence' ? 'Continue' : 'Next'} <ArrowRightIcon weight="bold" />
          </Button>
        )}
      </div>
    </section>
  )
}

// ---- page --------------------------------------------------------------------------

export default function CoachPage() {
  const username = useSettings((s) => s.username)
  const signedIn = useSettings((s) => !!s.accountEmail)
  const queryClient = useQueryClient()
  // The learning path sends people here with ?focus=<sound> to work on that exact sound.
  const [params] = useSearchParams()
  const chosen = params.get('focus')
  const { data: plan, isLoading, error, isFetching } = useCoachPlan(signedIn ? username : '', chosen)
  const [round, setRound] = useState(0) // bumps to restart the session with a fresh plan

  const fresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: keys.coachPlan(username, chosen) })
    void queryClient.invalidateQueries({ queryKey: keys.journey(username) })
    setRound((n) => n + 1)
  }, [queryClient, username, chosen])


  if (!signedIn) {
    return (
      <>
        <PageHeader eyebrow="Coach" title="Your coach" description="A short guided session built around the sound you need most." />
        <div className="surface">
          <EmptyState
            icon={<Icon3D name="lock" size={80} />}
            title="Sign in to start coaching"
            description="Your coach remembers every sound you attempt, so it needs an account to learn from."
            action={<SignInActions />}
          />
        </div>
      </>
    )
  }

  return (
    <>
      <PageHeader
        eyebrow="Coach"
        title="Your coach"
        description="One sound, one short session. I pick it from what you actually do."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <TalkButton />
            <Button variant="secondary" onClick={fresh} disabled={isFetching}>
              <ArrowClockwiseIcon weight="bold" /> New session
            </Button>
          </div>
        }
      />

      {isLoading && (
        <div className="space-y-5">
          <Skeleton className="h-44 w-full rounded-3xl" />
          <Skeleton className="h-72 w-full rounded-3xl" />
        </div>
      )}

      {error && !plan && (
        <div className="surface">
          {error instanceof ApiError && error.code === 'profile_locked' ? (
            <EmptyState
              icon={<Icon3D name="lock" size={80} />}
              title="Sign in again to continue"
              description="This browser is no longer signed in to your account. Sign in and your sounds and history will be right here."
              action={<SignInActions />}
            />
          ) : (
            <EmptyState
              icon={<QuestionIcon weight="fill" />}
              title="The coach could not be reached"
              description={error instanceof ApiError ? error.message : 'Check your connection and try again.'}
              action={<Button onClick={fresh}>Try again</Button>}
            />
          )}
        </div>
      )}

      {plan && (
        <div className="space-y-5" key={round}>
          <section className="surface grid items-center gap-x-10 gap-y-5 p-6 sm:grid-cols-[auto_1fr] sm:p-9">
            <span
              aria-hidden
              className="headline min-w-[1.1em] text-[88px] leading-[0.85] text-primary sm:text-center sm:text-[136px]"
            >
              {describeSound({ label: plan.focus.label, phoneme: plan.focus.phoneme }).spelled}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <h2 className="headline text-[26px] sm:text-[32px]">Today: {plan.focus.label || `/${plan.focus.phoneme}/`}</h2>
                {plan.focus.stats && TREND[plan.focus.stats.trend].icon && (
                  <Pill tone={TREND[plan.focus.stats.trend].tone}>
                    {TREND[plan.focus.stats.trend].icon} {TREND[plan.focus.stats.trend].label}
                  </Pill>
                )}
              </div>
              <p className="mt-3 max-w-[62ch] text-[17px] leading-relaxed text-pretty text-muted-foreground">{plan.briefing.text}</p>
              {plan.briefing.source === 'template' && (
                <p className="mt-3 text-[13px] text-subtle">Written from your stats by the built-in coach.</p>
              )}
            </div>
          </section>

          <div className={cn('grid gap-5', plan.mastery.length > 0 && 'lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start')}>
            <Session plan={plan} username={username} key={`${plan.focus.phoneme}-${round}`} />
            {plan.mastery.length > 0 && (
              <section className="surface p-6">
                <SectionLabel className="mb-2">Your sounds</SectionLabel>
                <ul className="divide-y divide-border">
                  {plan.mastery.map((sound) => (
                    <SoundRow key={sound.phoneme} sound={sound} />
                  ))}
                </ul>
                <p className="mt-3 text-[13px] text-pretty text-subtle">How often each one came out right in your recent attempts.</p>
              </section>
            )}
          </div>

          <PracticeWriter username={username} phoneme={plan.focus.phoneme} key={`write-${plan.focus.phoneme}`} />
        </div>
      )}
    </>
  )
}
