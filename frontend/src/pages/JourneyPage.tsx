import {
  CheckCircleIcon,
  CrownIcon,
  FireIcon,
  LockSimpleIcon,
  MapTrifoldIcon,
  MedalIcon,
  MicrophoneIcon,
  RocketLaunchIcon,
  SparkleIcon,
  StarIcon,
  TargetIcon,
  TrophyIcon,
  type Icon,
} from '@phosphor-icons/react'
import { motion, useReducedMotion } from 'motion/react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { EmptyState, LinkBand, Panel, SectionLabel, Segmented } from '@/components/common'
import { SignInActions } from '@/components/auth/SignInGate'
import { PageHeader } from '@/components/layout/AppShell'
import { SpeakChip } from '@/components/tutor/SpeakButton'
import { Button } from '@/components/ui/button'
import { CountUp, ScoreRing } from '@/components/ui/score-ring'
import { Skeleton } from '@/components/ui/skeleton'
import { describeSound } from '@/lib/plain'
import { useHealth, useJourney } from '@/lib/queries'
import { useVoiceUI } from '@/store/voice'
import type { Badge, Journey, PathUnit } from '@/lib/types'
import { cn } from '@/lib/utils'
import { usePractice } from '@/store/practice'
import { useSettings } from '@/store/settings'

const BADGE_ICONS: Record<string, Icon> = {
  microphone: MicrophoneIcon,
  rocket: RocketLaunchIcon,
  medal: MedalIcon,
  trophy: TrophyIcon,
  star: StarIcon,
  sparkle: SparkleIcon,
  fire: FireIcon,
  crown: CrownIcon,
  check: CheckCircleIcon,
  target: TargetIcon,
}

const STATUS_TEXT: Record<PathUnit['status'], string> = {
  mastered: 'Got it',
  practising: 'Practising',
  started: 'Started',
  new: 'Not started',
}

/** Today's goal and the level it feeds, in one card: the two numbers that move when you practise. */
function TodayCard({ journey }: { journey: Journey }) {
  const goal = useSettings((s) => s.dailyGoal)
  const setGoal = useSettings((s) => s.setDailyGoal)
  const reduce = useReducedMotion()
  const { done, target, met, progress } = journey.goal
  const { xp } = journey
  return (
    <Panel className="progress-item p-6">
      <SectionLabel
        action={
          <Segmented<string>
            layoutId="daily-goal"
            size="sm"
            value={String(goal)}
            onChange={(v) => setGoal(Number(v))}
            options={['3', '5', '10'].map((v) => ({ value: v, label: v }))}
          />
        }
      >
        Today&rsquo;s goal
      </SectionLabel>
      <div className="flex items-center gap-5">
        <ScoreRing value={Math.round(progress * 100)} size={96} stroke={10}>
          <span className="text-[21px] font-semibold tabular-nums">
            <CountUp value={done} />
            <span className="text-subtle">/{target}</span>
          </span>
        </ScoreRing>
        <div className="min-w-0 flex-1">
          <div className="text-[17px] font-semibold tracking-[-0.015em]">{met ? 'Goal reached' : `${target - done} more to go`}</div>
          <p className="mt-1 text-[14px] leading-snug text-pretty text-muted-foreground">
            {met ? 'Well done. Every extra try still counts.' : 'A phrase, a word or a coach session: each try counts.'}
          </p>
          {journey.streak_days > 0 && (
            <p className="mt-2 flex items-center gap-1.5 text-[14px] font-medium">
              <FireIcon size={16} weight="fill" className="text-[#ff9500]" />
              {journey.streak_days} {journey.streak_days === 1 ? 'day' : 'days'} in a row
            </p>
          )}
        </div>
      </div>
      <div className="mt-6 border-t border-border pt-5">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-[15px] font-semibold">Level {xp.level}</span>
          <span className="text-[13px] text-muted-foreground tabular-nums">{xp.xp} points</span>
        </div>
        <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-fill-strong">
          <motion.div
            className="h-full origin-left rounded-full bg-primary"
            initial={reduce ? false : { transform: 'scaleX(0)' }}
            animate={{ transform: `scaleX(${xp.progress})` }}
            transition={{ duration: 0.8, ease: [0.23, 1, 0.32, 1] }}
          />
        </div>
        <p className="mt-2 text-[13px] text-subtle tabular-nums">
          {xp.next_level_at - xp.xp} points to level {xp.level + 1}
        </p>
      </div>
    </Panel>
  )
}

function PathCard({ journey }: { journey: Journey }) {
  const navigate = useNavigate()
  const [all, setAll] = useState(false)
  const reduce = useReducedMotion()
  const { units, current, mastered, total } = journey.path
  const currentIndex = Math.max(0, units.findIndex((u) => u.phoneme === current))
  const shown = all ? units : units.slice(0, Math.max(6, currentIndex + 3))

  return (
    <Panel className="progress-item p-6 sm:p-8">
      <SectionLabel
        action={
          <span className="text-[13px] text-muted-foreground tabular-nums">
            {mastered} of {total} sounds mastered
          </span>
        }
      >
        Your learning path
      </SectionLabel>
      <ol>
        {shown.map((unit, index) => {
          const { spelled, word } = describeSound(unit)
          const isCurrent = unit.phoneme === current
          const isMastered = unit.status === 'mastered'
          const percent = unit.clean_rate === null ? 0 : Math.floor(unit.clean_rate * 100 + 1e-9)
          return (
            <motion.li
              key={unit.phoneme}
              initial={reduce ? false : { opacity: 0, transform: 'translateY(8px)' }}
              animate={{ opacity: 1, transform: 'translateY(0px)' }}
              transition={{ delay: Math.min(0.4, index * 0.04), duration: 0.3, ease: [0.23, 1, 0.32, 1] }}
              className="relative flex items-center gap-4 pb-3 last:pb-0"
            >
              {/* The line that joins the stops; it turns green once a stop is behind you. */}
              {index < shown.length - 1 && (
                <span aria-hidden className={cn('absolute top-6 bottom-0 left-[27px] -mb-6 w-0.5', isMastered ? 'bg-good/60' : 'bg-fill-strong')} />
              )}
              <span
                className={cn(
                  'relative grid size-14 shrink-0 place-items-center rounded-full bg-card text-[21px] font-semibold tracking-[-0.02em]',
                  isMastered
                    ? 'text-good shadow-[inset_0_0_0_2px_var(--good)]'
                    : isCurrent
                      ? 'bg-primary-solid text-white shadow-[0_0_0_5px_var(--primary-soft)]'
                      : unit.status === 'new'
                        ? 'text-muted-foreground shadow-[inset_0_0_0_2px_var(--border-strong)]'
                        : 'text-foreground shadow-[inset_0_0_0_2px_var(--warn)]',
                )}
              >
                {spelled}
                {isMastered && <CheckCircleIcon size={20} weight="fill" className="absolute -right-1 -bottom-1 rounded-full bg-card" />}
              </span>
              <div className={cn('flex min-w-0 flex-1 items-center gap-3 rounded-2xl px-4 py-3', isCurrent && 'bg-primary-soft')}>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[17px] font-semibold tracking-[-0.015em]">{word || spelled}</div>
                  <div className="mt-0.5 text-[14px] text-muted-foreground tabular-nums">
                    {STATUS_TEXT[unit.status]}
                    {unit.clean_rate !== null && `, right ${percent}% of the time`}
                  </div>
                </div>
                <Button
                  size={isCurrent ? 'lg' : 'sm'}
                  variant={isCurrent ? 'default' : 'ghost'}
                  className={isCurrent ? 'px-5' : 'text-muted-foreground'}
                  onClick={() => navigate(`/coach?focus=${encodeURIComponent(unit.phoneme)}`)}
                >
                  {isCurrent ? 'Start' : isMastered ? 'Refresh' : 'Practise'}
                </Button>
              </div>
            </motion.li>
          )
        })}
      </ol>
      {units.length > shown.length && (
        <Button variant="ghost" className="mt-3 w-full text-muted-foreground" onClick={() => setAll(true)}>
          Show all {total} sounds
        </Button>
      )}
    </Panel>
  )
}

function ReviewCard({ journey }: { journey: Journey }) {
  const navigate = useNavigate()
  const setTarget = usePractice((s) => s.setTarget)
  return (
    <Panel className="progress-item p-6 sm:p-8">
      <SectionLabel>Time to review</SectionLabel>
      <p className="-mt-2 mb-4 max-w-[60ch] text-[14px] leading-relaxed text-muted-foreground">
        Words you keep missing, back for another go now that you have had a rest. Practising them again a little later is what makes
        them stick.
      </p>
      <ul className="space-y-2">
        {journey.review.map((item) => (
          <li key={item.word} className="flex items-center gap-3 rounded-2xl bg-fill p-3">
            <span className="min-w-0 flex-1">
              <span className="text-[16px] font-semibold">{item.word}</span>
              <span className="ml-2 text-xs text-subtle">
                missed {item.misses} of {item.tries} times
              </span>
            </span>
            <SpeakChip text={item.word} rate={0.8}>
              Hear it
            </SpeakChip>
            <Button
              size="sm"
              onClick={() => {
                setTarget({ text: item.word, source: 'custom' })
                navigate('/practice')
              }}
            >
              Practise
            </Button>
          </li>
        ))}
      </ul>
    </Panel>
  )
}

function BadgeTile({ badge, index }: { badge: Badge; index: number }) {
  const IconComp = BADGE_ICONS[badge.icon] ?? StarIcon
  const reduce = useReducedMotion()
  return (
    <motion.li
      initial={reduce ? false : { opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ delay: Math.min(0.5, index * 0.03), type: 'spring', stiffness: 320, damping: 26 }}
      className={cn('flex flex-col items-center gap-2 rounded-2xl p-3 text-center', badge.earned ? 'bg-fill' : 'bg-fill/50')}
      title={badge.text}
    >
      <span
        className={cn(
          'grid size-12 place-items-center rounded-full',
          badge.earned ? 'bg-gradient-to-br from-[#ffd60a] to-[#ff9f0a] text-white' : 'bg-background/60 text-subtle',
        )}
      >
        {badge.earned ? <IconComp size={24} weight="fill" /> : <LockSimpleIcon size={20} weight="fill" />}
      </span>
      <div>
        <div className={cn('text-[13px] font-semibold leading-tight', !badge.earned && 'text-muted-foreground')}>{badge.title}</div>
        <div className="mt-0.5 text-[12px] text-subtle tabular-nums">{badge.earned ? 'Earned' : `${badge.have} of ${badge.need}`}</div>
      </div>
    </motion.li>
  )
}

function TalkCard() {
  const open = useVoiceUI((s) => s.setOpen)
  return (
    <Panel className="progress-item p-6">
      <SectionLabel className="mb-2">Talk to your coach</SectionLabel>
      <p className="text-[14px] leading-relaxed text-pretty text-muted-foreground">
        Have a real conversation. The coach answers out loud and helps with the words you find hard.
      </p>
      <Button size="lg" variant="secondary" className="mt-5 w-full" onClick={() => open(true)}>
        <MicrophoneIcon weight="fill" /> Start talking
      </Button>
    </Panel>
  )
}

/** The whole picture of where you are and what to do next, with the habit loop around it. */
export default function JourneyPage() {
  const username = useSettings((s) => s.username)
  const signedIn = useSettings((s) => !!s.accountEmail)
  const goal = useSettings((s) => s.dailyGoal)
  const { data, isLoading } = useJourney(signedIn ? username : '', goal)
  const { data: health } = useHealth()

  if (!signedIn) {
    return (
      <>
        <PageHeader eyebrow="Journey" title="Your learning journey" description="A path through the sounds, daily goals and badges." />
        <div className="surface">
          <EmptyState
            icon={<MapTrifoldIcon weight="fill" />}
            title="Sign in to start your journey"
            description="Your path, level and goals are saved to your account."
            action={<SignInActions />}
          />
        </div>
      </>
    )
  }

  return (
    <>
      <PageHeader
        eyebrow="Journey"
        title="Your learning journey"
        description="Where you are, what to practise next, and what is worth coming back for."
      />
      {isLoading || !data ? (
        <div className="space-y-5">
          <Skeleton className="h-40 w-full rounded-3xl" />
          <Skeleton className="h-72 w-full rounded-3xl" />
        </div>
      ) : (
        <div className="space-y-5">
          {!data.checkup_done && (
            <LinkBand to="/checkup" title="Take the 2-minute check-up">
              Say six short sentences and the coach will find where to start, and the level that suits you.
            </LinkBand>
          )}
          {/* On a phone today's goal comes first; on a wide screen the path leads and the rest sits beside it. */}
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
            <div className="space-y-5 lg:order-2">
              <TodayCard journey={data} />
              {health?.voice_agent && <TalkCard />}
            </div>
            <div className="space-y-5">
              <PathCard journey={data} />
              {data.review.length > 0 && <ReviewCard journey={data} />}
            </div>
          </div>
          <Panel className="progress-item p-6 sm:p-8">
            <SectionLabel
              action={
                <span className="text-[13px] text-muted-foreground tabular-nums">
                  {data.badges.filter((b) => b.earned).length} of {data.badges.length}
                </span>
              }
            >
              Badges
            </SectionLabel>
            <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
              {[...data.badges].sort((a, b) => Number(b.earned) - Number(a.earned)).map((badge, index) => (
                <BadgeTile key={badge.id} badge={badge} index={index} />
              ))}
            </ul>
          </Panel>
        </div>
      )}
    </>
  )
}
