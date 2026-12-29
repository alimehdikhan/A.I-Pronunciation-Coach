import { CheckCircleIcon, MicrophoneIcon, PauseIcon, PlayIcon, SpinnerGapIcon, StopIcon, TrashIcon } from '@phosphor-icons/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { Panel, Segmented, SectionLabel } from '@/components/common'
import { Day30 } from '@/components/progress/Day30'
import { PageHeader } from '@/components/layout/AppShell'
import { Button } from '@/components/ui/button'
import { Kbd } from '@/components/ui/kbd'
import { Skeleton } from '@/components/ui/skeleton'
import { useHotkeys } from '@/hooks/useHotkeys'
import { useRecorder, type Recording } from '@/hooks/useRecorder'
import { api } from '@/lib/api'
import { audioEngine } from '@/lib/audioEngine'
import type { BaselineStatus } from '@/lib/types'
import { cn, scoreTone, toneText } from '@/lib/utils'
import { useSettings } from '@/store/settings'

const dateText = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '')

/** Plays one stored recording (fetched with the profile key, so it never sits at a public URL). */
function PlayStored({ username, id, label }: { username: string; id: number; label: string }) {
  const [playing, setPlaying] = useState(false)
  const audio = useRef<HTMLAudioElement | null>(null)
  useEffect(() => () => audio.current?.pause(), [])
  const toggle = async () => {
    if (playing) {
      audio.current?.pause()
      return
    }
    try {
      audioEngine.stop()
      const blob = await api.baselineAudio(username, id)
      const url = URL.createObjectURL(blob)
      const element = new Audio(url)
      audio.current = element
      element.onended = element.onpause = () => {
        setPlaying(false)
        URL.revokeObjectURL(url)
      }
      setPlaying(true)
      await element.play()
    } catch {
      setPlaying(false)
      toast.error('Could not play that recording.')
    }
  }
  return (
    <Button variant="secondary" size="sm" onClick={() => void toggle()} aria-label={`${playing ? 'Pause' : 'Play'} ${label}`}>
      {playing ? <PauseIcon weight="fill" /> : <PlayIcon weight="fill" />} {label}
    </Button>
  )
}

function Comparison({ status, username }: { status: BaselineStatus; username: string }) {
  const done = status.rounds.filter((r) => r.complete)
  if (!done.length) return null
  const first = done[0]
  const latest = done[done.length - 1]
  const compare = latest.round !== first.round
  return (
    <Panel className="p-6 sm:p-8">
      <SectionLabel>{compare ? 'Then and now' : 'Your baseline'}</SectionLabel>
      <div className="mb-4 flex flex-wrap gap-3 text-[14px] text-muted-foreground">
        <span>
          Baseline {dateText(first.finished_at)}: <b className="text-foreground">{first.average ?? '—'}</b>
        </span>
        {compare && (
          <span>
            Latest {dateText(latest.finished_at)}: <b className="text-foreground">{latest.average ?? '—'}</b>
          </span>
        )}
      </div>
      <ul className="space-y-3">
        {status.sentences.map((sentence, i) => {
          const before = first.sentences[String(i)]
          const after = compare ? latest.sentences[String(i)] : undefined
          return (
            <li key={sentence} className="rounded-2xl bg-fill p-4">
              <div className="text-[15px] font-medium">{sentence}</div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {[
                  { take: before, label: 'Before' },
                  ...(after ? [{ take: after, label: 'Now' }] : []),
                ].map(({ take, label }) => (
                  <div key={label} className="flex items-center justify-between gap-3 rounded-xl bg-card px-3 py-2">
                    <span className="text-[13px] text-muted-foreground">
                      {label} ·{' '}
                      <b className={cn('tabular-nums', toneText[scoreTone(take?.score ?? null)])}>{take?.score != null ? Math.round(take.score) : '—'}</b>
                    </span>
                    {take?.has_audio ? <PlayStored username={username} id={take.id} label={label} /> : <span className="text-[12px] text-subtle">audio deleted</span>}
                  </div>
                ))}
              </div>
            </li>
          )
        })}
      </ul>
    </Panel>
  )
}

/** The five-sentence before and after. */
function FiveSentences({ tabs }: { tabs: ReactNode }) {
  const username = useSettings((s) => s.username)
  const queryClient = useQueryClient()
  const [consent, setConsent] = useState(false)
  const { data: status, isLoading } = useQuery({
    queryKey: ['baseline', username],
    queryFn: () => api.baselineStatus(username),
    enabled: !!username,
  })
  const current = status?.next
  const round = status?.rounds.find((r) => r.round === current?.round)
  const remaining = status ? status.sentences.map((_, i) => i).filter((i) => !round?.sentences[String(i)]) : []
  const index = remaining[0]

  const record = useMutation({
    mutationFn: (recording: Recording) =>
      api.baselineRecord(username, { audio: recording.blob, filename: recording.filename, sentenceIndex: index!, consent: true }),
    onSuccess: (result) => {
      queryClient.setQueryData(['baseline', username], result.status)
      toast.success(`Saved. Score ${Math.round(result.score ?? 0)}.`)
    },
  })
  const onRecorded = useCallback((r: Recording) => record.mutate(r), [record])
  const recorder = useRecorder({ maxSeconds: 15, onRecorded })
  const recording = recorder.state === 'recording'
  const canRecord = !!current?.due && index !== undefined && (consent || (current?.round ?? 0) > 0 || !!round)
  const toggle = () => {
    if (!canRecord || record.isPending) return
    if (recorder.state === 'idle') audioEngine.stop()
    recorder.toggle()
  }
  useHotkeys({ ' ': toggle })

  const removeAudio = useMutation({
    mutationFn: () => api.deleteBaselineAudio(username),
    onSuccess: (r) => {
      void queryClient.invalidateQueries({ queryKey: ['baseline', username] })
      toast.success(r.deleted ? `Deleted ${r.deleted} recordings. Your scores stay.` : 'There was no stored audio.')
    },
  })

  if (!username) {
    return (
      <>
        <PageHeader eyebrow="Before & after" title="Hear how far you have come." description="Add your name in Settings first, so your recordings can be kept for you." actions={tabs} />
      </>
    )
  }

  return (
    <>
      <PageHeader
        eyebrow="Before & after"
        title="Hear how far you have come."
        description="Record five sentences now, again after two weeks, then every month, and play them side by side."
        actions={tabs}
      />
      <div className="space-y-5">
        {isLoading || !status ? (
          <Skeleton className="h-[27rem] w-full rounded-3xl" />
        ) : (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
            <Panel className="flex flex-col p-6 sm:p-9 lg:min-h-[27rem]">
              {index !== undefined && current?.due ? (
                <>
                  <p className="text-[14px] text-muted-foreground tabular-nums">
                    {current.round === 0 ? 'Baseline' : `Re-recording ${current.round}`}, sentence {status.sentences.length - remaining.length + 1} of{' '}
                    {status.sentences.length}
                  </p>
                  <p className="headline my-auto py-10 text-[32px] text-balance sm:text-[46px]">{status.sentences[index]}</p>
                  {current.round === 0 && !round && (
                    <label className="mb-5 flex cursor-pointer items-start gap-3 rounded-2xl bg-fill p-4 text-[14px] leading-relaxed text-pretty">
                      <input
                        type="checkbox"
                        checked={consent}
                        onChange={(e) => setConsent(e.target.checked)}
                        className="mt-0.5 size-5 shrink-0 accent-[var(--primary-solid)]"
                      />
                      <span className="text-muted-foreground">
                        <b className="text-foreground">Keep these recordings.</b> I agree that the app stores these five recordings (and later
                        re-recordings of the same sentences) so I can hear my progress. Only I can play them, and I can delete them any time from this
                        page or my Profile. Deleting my account deletes them too. (
                        <Link to="/privacy" className="text-primary hover:underline">
                          Privacy Policy
                        </Link>
                        )
                      </span>
                    </label>
                  )}
                  <div>
                    <Button
                      size="lg"
                      className={cn('h-14 px-8 text-[16px] max-sm:w-full', recording && 'bg-bad hover:bg-bad/90')}
                      onClick={toggle}
                      disabled={!canRecord || record.isPending}
                    >
                      {record.isPending ? (
                        <>
                          <SpinnerGapIcon className="motion-safe:animate-spin" /> Saving…
                        </>
                      ) : recording ? (
                        <>
                          <StopIcon weight="fill" /> Stop
                        </>
                      ) : (
                        <>
                          <MicrophoneIcon weight="fill" /> Record this sentence
                        </>
                      )}
                      <Kbd className="ml-1 hidden bg-white/20 text-white sm:inline-flex">Space</Kbd>
                    </Button>
                  </div>
                </>
              ) : (
                <div className="my-auto">
                  <CheckCircleIcon size={44} weight="fill" className="text-good" />
                  <h2 className="headline mt-4 text-[30px] sm:text-[38px]">All done for now.</h2>
                  {current?.due_at && (
                    <p className="mt-3 text-[16px] text-muted-foreground">
                      Your next re-recording is due on <b className="text-foreground">{dateText(current.due_at)}</b>.
                    </p>
                  )}
                </div>
              )}
            </Panel>

            <Panel className="p-6">
              <SectionLabel className="mb-2">Your five sentences</SectionLabel>
              <ol className="divide-y divide-border">
                {status.sentences.map((sentence, i) => {
                  const saved = !remaining.includes(i)
                  const now = i === index && !!current?.due
                  return (
                    <li key={sentence} aria-current={now || undefined} className="flex gap-3 py-3.5 text-[15px] leading-snug">
                      <span className="grid size-6 shrink-0 place-items-center text-[14px] text-subtle tabular-nums">
                        {saved ? <CheckCircleIcon size={20} weight="fill" className="text-good" aria-label="Recorded" /> : i + 1}
                      </span>
                      <span className={cn('pt-0.5 text-pretty', now ? 'font-semibold' : 'text-muted-foreground')}>{sentence}</span>
                    </li>
                  )
                })}
              </ol>
            </Panel>
          </div>
        )}

        {status && <Comparison status={status} username={username} />}

        {!!status?.stored_audio && (
          <Panel className="flex flex-wrap items-center justify-between gap-4 p-6 sm:p-8">
            <div>
              <div className="text-[15px] font-medium">Stored recordings: {status.stored_audio}</div>
              <div className="text-[13px] text-muted-foreground">Delete the audio at any time. Your scores stay.</div>
            </div>
            <Button variant="secondary" onClick={() => removeAudio.mutate()} disabled={removeAudio.isPending}>
              <TrashIcon weight="bold" /> Delete stored audio
            </Button>
          </Panel>
        )}
      </div>
    </>
  )
}

type Mode = 'sentences' | 'interview'

/** Before and after: five read sentences, or one interview answer (Day 1 vs Day 30). */
export default function BaselinePage() {
  const username = useSettings((s) => s.username)
  const [params, setParams] = useSearchParams()
  const mode: Mode = params.get('mode') === 'interview' ? 'interview' : 'sentences'
  const tabs = (
    <Segmented<Mode>
      layoutId="before-after-mode"
      value={mode}
      onChange={(next) => setParams(next === 'interview' ? { mode: next } : {})}
      options={[
        { value: 'sentences', label: 'Five sentences' },
        { value: 'interview', label: 'Interview answer' },
      ]}
    />
  )
  if (mode === 'sentences') return <FiveSentences tabs={tabs} />
  return (
    <>
      <PageHeader
        eyebrow="Before & after"
        title="Day 1 vs Day 30."
        description={
          username
            ? 'Answer one interview question today and again in a month. Hear the two side by side, and make a video of how far you’ve come.'
            : 'Add your name in Settings first, so your recordings can be kept for you.'
        }
        actions={tabs}
      />
      {username && <Day30 />}
    </>
  )
}
