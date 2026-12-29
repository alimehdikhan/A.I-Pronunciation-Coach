import { MagnifyingGlassIcon, } from '@phosphor-icons/react'
import { useMemo, useRef, useState } from 'react'
import { EmptyState, Segmented } from '@/components/common'
import { PageHeader } from '@/components/layout/AppShell'
import { DifficultyDots } from '@/components/tutor/PhonemeGuide'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useScrollReveal } from '@/lib/gsap'
import { describeSound, GROUP_PLAIN, voiceText } from '@/lib/plain'
import { useAnalytics, useLearnerOptions, usePhonemes } from '@/lib/queries'
import type { PhonemeSummary } from '@/lib/types'
import { useSettings } from '@/store/settings'
import { useUI } from '@/store/ui'

type Filter = 'all' | PhonemeSummary['category']


function SoundTile({ phoneme, mistakes, onOpen }: { phoneme: PhonemeSummary; mistakes?: number; onOpen: () => void }) {
  const { spelled, word } = describeSound({ label: phoneme.label, phoneme: phoneme.symbol })
  // Consonants are told apart by whether the throat buzzes (think / this); vowels by more example words.
  const second = phoneme.category === 'consonant' ? voiceText(phoneme.voiced) : phoneme.examples.slice(1, 3).join(', ')
  return (
    <button
      type="button"
      onClick={onOpen}
      title={`Tap to see how to make this sound (${phoneme.symbol})`}
      className="sound-tile lift surface flex min-h-[128px] flex-col items-start justify-between gap-4 rounded-2xl p-4 text-left outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      <div className="flex w-full items-start justify-between gap-2">
        <span className="text-[38px] leading-[0.9] font-semibold tracking-[-0.035em]">{spelled}</span>
        {mistakes ? (
          <span className="text-[12px] font-medium whitespace-nowrap text-bad tabular-nums">
            {mistakes} {mistakes === 1 ? 'miss' : 'misses'}
          </span>
        ) : (
          <DifficultyDots level={phoneme.difficulty} />
        )}
      </div>
      <div className="min-w-0">
        <div className="truncate text-[15px] font-semibold tracking-tight">as in {word || phoneme.examples[0]}</div>
        <div className="truncate text-[13px] text-muted-foreground">{second}</div>
      </div>
    </button>
  )
}

/** A family of sounds: what they share on the left, the sounds themselves on the right. */
function Family({
  title,
  hint,
  items,
  mistakes,
  onOpen,
}: {
  title: string
  hint?: string
  items: PhonemeSummary[]
  mistakes: Record<string, number>
  onOpen: (symbol: string) => void
}) {
  return (
    <section className="grid gap-x-8 gap-y-5 py-8 first:pt-0 lg:grid-cols-[210px_minmax(0,1fr)]">
      <div className="lg:sticky lg:top-8 lg:self-start">
        <h2 className="text-[21px] leading-tight font-semibold tracking-[-0.022em] text-balance">{title}</h2>
        {hint && <p className="mt-1.5 max-w-[34ch] text-[14px] leading-relaxed text-pretty text-muted-foreground">{hint}</p>}
      </div>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 xl:grid-cols-6">
        {items.map((p) => (
          <SoundTile key={p.symbol} phoneme={p} mistakes={mistakes[p.symbol]} onOpen={() => onOpen(p.symbol)} />
        ))}
      </div>
    </section>
  )
}

export default function SoundsPage() {
  const { data: phonemes, isLoading } = usePhonemes()
  const username = useSettings((s) => s.username)
  const { data: analytics } = useAnalytics(username)
  const openPhoneme = useUI((s) => s.openPhoneme)
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const scope = useRef<HTMLDivElement>(null)
  const nativeLanguage = useSettings((s) => s.nativeLanguage)
  const { data: options } = useLearnerOptions()
  const forYou = useMemo(() => {
    const symbols = (nativeLanguage && options?.common_sounds[nativeLanguage]) || []
    return symbols.map((s) => (phonemes ?? []).find((p) => p.symbol === s)).filter((p): p is PhonemeSummary => !!p)
  }, [nativeLanguage, options, phonemes])

  const mistakes = useMemo(
    () => Object.fromEntries((analytics?.top_weaknesses ?? []).map((w) => [w.phoneme, w.count])),
    [analytics],
  )

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase()
    const filtered = (phonemes ?? []).filter(
      (p) =>
        (filter === 'all' || p.category === filter) &&
        (!q || [p.symbol, p.label, p.name, ...p.examples].some((field) => field.toLowerCase().includes(q))),
    )
    const map = new Map<string, PhonemeSummary[]>()
    filtered.forEach((p) => map.set(p.group, [...(map.get(p.group) ?? []), p]))
    return [...map.entries()]
  }, [phonemes, filter, query])

  useScrollReveal(scope, '.sound-tile', [groups.length, filter, query, isLoading])

  return (
    <div ref={scope}>
      <PageHeader
        eyebrow="Sound Library"
        title="Every sound in English."
        description="All 41 sounds of American English. Tap one to see how to make it, hear examples, and practise words that sound almost alike."
      />

      <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Segmented<Filter>
          layoutId="sound-filter"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'All' },
            { value: 'consonant', label: 'Consonants' },
            { value: 'vowel', label: 'Vowels' },
            { value: 'diphthong', label: 'Two-part vowels' },
          ]}
        />
        <div className="relative sm:w-64">
          <MagnifyingGlassIcon size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-subtle" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search sounds or words" className="h-9 pl-9" />
        </div>
      </div>

      {isLoading && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {Array.from({ length: 12 }).map((_, i) => (
            <Skeleton key={i} className="h-36 rounded-2xl" />
          ))}
        </div>
      )}

      {!isLoading && groups.length === 0 && (
        <EmptyState icon={<MagnifyingGlassIcon />} title="No sounds match" description="Try a different word or sound." />
      )}

      <div className="divide-y divide-border">
        {filter === 'all' && !query.trim() && forYou.length > 0 && (
          <Family
            title={`Usually hard for ${nativeLanguage} speakers`}
            hint="A good place to start. Tap one to see why."
            items={forYou}
            mistakes={mistakes}
            onOpen={openPhoneme}
          />
        )}
        {groups.map(([group, items]) => (
          <Family
            key={group}
            title={GROUP_PLAIN[group]?.title ?? group}
            hint={GROUP_PLAIN[group]?.hint}
            items={items}
            mistakes={mistakes}
            onOpen={openPhoneme}
          />
        ))}
      </div>
    </div>
  )
}
