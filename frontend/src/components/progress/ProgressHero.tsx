import { TrendDownIcon, TrendUpIcon, } from '@phosphor-icons/react'
import { motion, useReducedMotion } from 'motion/react'
import { Panel } from '@/components/common'
import { CountUp, ScoreRing } from '@/components/ui/score-ring'
import { Skeleton } from '@/components/ui/skeleton'
import { useProgressReport } from '@/lib/queries'
import type { Analytics } from '@/lib/types'
import { cn, scoreTone, toneText } from '@/lib/utils'
import { useSettings } from '@/store/settings'

function Fact({ label, value, note }: { label: string; value: React.ReactNode; note?: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[13px] text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-[24px] leading-none font-semibold tracking-[-0.025em] tabular-nums">
        {value}
        {note && <span className="ml-1.5 text-[14px] font-normal tracking-normal text-muted-foreground">{note}</span>}
      </dd>
    </div>
  )
}

/** What matters first: how you are doing, said in a sentence, with the three numbers people ask about. */
export function ProgressHero({ username, analytics }: { username: string; analytics: Analytics }) {
  const language = useSettings((s) => s.nativeLanguage)
  const { data, isLoading } = useProgressReport(username, analytics.total_practice_sessions, language)
  const reduce = useReducedMotion()
  const report = data?.report
  const change = analytics.improvement ? Math.round(analytics.improvement.change) : null
  const average = Math.round(analytics.average_score)

  return (
    <Panel className="progress-item p-6 sm:p-9">
      <div className="grid items-center gap-x-12 gap-y-7 md:grid-cols-[auto_minmax(0,1fr)]">
        <div className="flex flex-col items-center gap-3">
          <ScoreRing value={average} size={176} stroke={15}>
            <span className={cn('headline text-[58px] tabular-nums', toneText[scoreTone(average)])}>
              <CountUp value={average} />
            </span>
          </ScoreRing>
          <span className="text-[14px] text-muted-foreground">Your usual score</span>
        </div>

        <div className="min-w-0">
          {isLoading ? (
            <>
              <Skeleton className="h-8 w-3/4" />
              <Skeleton className="mt-4 h-4 w-full" />
              <Skeleton className="mt-2 h-4 w-2/3" />
            </>
          ) : (
            <motion.div initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
              <h2 className="headline text-[28px] text-balance sm:text-[36px]">
                {report?.headline ?? (change !== null && change > 0 ? `Up ${change} points since you started` : 'Keep going, you are building a habit')}
              </h2>
              {report?.summary && <p className="mt-3 max-w-[62ch] text-[16px] leading-relaxed text-pretty text-muted-foreground">{report.summary}</p>}
            </motion.div>
          )}

          <dl className="mt-7 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-border pt-6 sm:grid-cols-4">
            <Fact label="Best score" value={Math.round(analytics.best_score)} />
            <Fact label="Streak" value={analytics.streak_days} note={analytics.streak_days === 1 ? 'day' : 'days'} />
            <Fact label="This week" value={analytics.sessions_this_week} note={analytics.sessions_this_week === 1 ? 'try' : 'tries'} />
            <Fact
              label="Since you started"
              value={
                change === null ? (
                  '—'
                ) : (
                  <span className={cn('inline-flex items-center gap-1', change > 0 ? 'text-good' : change < 0 ? 'text-warn' : '')}>
                    {change > 0 ? <TrendUpIcon size={20} weight="bold" /> : change < 0 ? <TrendDownIcon size={20} weight="bold" /> : null}
                    {change > 0 ? `+${change}` : change}
                  </span>
                )
              }
            />
          </dl>
        </div>
      </div>
    </Panel>
  )
}
