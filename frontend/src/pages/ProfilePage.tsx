import { CalendarBlankIcon, KeyIcon, SignInIcon, SignOutIcon, TrashIcon, UserCirclePlusIcon, } from '@phosphor-icons/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { Pill, } from '@/components/common'
import { StorageNotice } from '@/components/auth/StorageNotice'
import { PageHeader } from '@/components/layout/AppShell'
import { LegalLinks } from '@/components/site/LegalLinks'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { api, ApiError } from '@/lib/api'
import type { AccountProfile } from '@/lib/types'
import { optimistic } from '@/lib/optimistic'
import { MIN_PASSWORD } from '@/lib/passwords'
import { keys, useAccount, useAnalytics } from '@/lib/queries'
import { initials } from '@/lib/utils'
import { useSettings } from '@/store/settings'

const NAME_RE = /^[\p{L}\p{N}_ .'-]{1,40}$/u

function errorText(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Something went wrong. Try again.'
}

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <dt className="text-[13px] text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-[26px] leading-none font-semibold tracking-[-0.025em] tabular-nums">{value}</dd>
    </div>
  )
}

/** One group of settings: what it is on the left, the controls on the right. */
function Card({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="grid gap-x-10 gap-y-5 p-6 sm:p-8 lg:grid-cols-[260px_minmax(0,1fr)]">
      <div>
        <h2 className="text-[18px] font-semibold tracking-[-0.018em]">{title}</h2>
        {description && <p className="mt-1.5 text-[14px] leading-relaxed text-pretty text-muted-foreground">{description}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  )
}

function Hero({
  name,
  handle,
  email,
  guest,
  since,
}: {
  name: string
  handle?: string
  email?: string | null
  guest: boolean
  since?: string | null
}) {
  return (
    <section className="surface flex flex-wrap items-center gap-5 p-6 sm:p-8">
      <div className="grid size-[72px] shrink-0 place-items-center rounded-full bg-primary-solid text-[26px] font-semibold text-white">
        {name ? initials(name) : '?'}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="headline truncate text-[30px] sm:text-[36px]">{name || 'Guest'}</h2>
          <Pill tone={guest ? 'neutral' : 'primary'}>{guest ? 'Guest' : 'Account'}</Pill>
        </div>
        <div className="mt-1 text-[15px] text-muted-foreground">
          {handle && <span className="text-subtle">@{handle} · </span>}
          {email ?? 'Progress is saved in this browser only'}
        </div>
        {since && (
          <div className="mt-1 flex items-center gap-1.5 text-xs text-subtle">
            <CalendarBlankIcon size={14} /> Member since{' '}
            {new Date(since).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })}
          </div>
        )}
      </div>
    </section>
  )
}

function GuestPrompt() {
  return (
    <section className="surface flex flex-col gap-5 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
      <div>
        <h3 className="text-[17px] font-semibold">Keep your progress on every device</h3>
        <p className="mt-1.5 max-w-lg text-[14px] leading-relaxed text-muted-foreground">
          An account lets you open your history, streaks and drills on any browser. Your current practice history is kept when
          you sign up.
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">
        <Button asChild size="lg">
          <Link to="/signup">
            <UserCirclePlusIcon weight="bold" /> Create account
          </Link>
        </Button>
        <Button asChild size="lg" variant="secondary">
          <Link to="/login">
            <SignInIcon weight="bold" /> Sign in
          </Link>
        </Button>
      </div>
    </section>
  )
}

function NamesForm({ username, displayName }: { username: string; displayName: string }) {
  const queryClient = useQueryClient()
  const signIn = useSettings((s) => s.signIn)
  const email = useSettings((s) => s.accountEmail) ?? ''
  const [shown, setShown] = useState(displayName)
  const [handle, setHandle] = useState(username)
  useEffect(() => setShown(displayName), [displayName])
  useEffect(() => setHandle(username), [username])

  const shownValid = NAME_RE.test(shown.trim())
  const handleValid = NAME_RE.test(handle.trim())
  const changed = shown.trim() !== displayName || handle.trim() !== username

  // A display name shows everywhere at once and is put back if saving fails. A username may turn out to be
  // taken, and history is looked up under it, so that one waits for the server.
  const instant = optimistic<AccountProfile>(queryClient, keys.account, (old) =>
    old.account && handle.trim() === username ? { ...old, display_name: shown.trim() } : old,
  )
  const save = useMutation({
    onMutate: async () => {
      const context = await instant.onMutate()
      if (handle.trim() === username) signIn({ username, displayName: shown.trim(), email })
      return context
    },
    onError: (error, _vars, context) => {
      instant.onError(error, undefined, context)
      signIn({ username, displayName, email })
    },
    mutationFn: () =>
      api.rename({
        ...(shown.trim() !== displayName ? { display_name: shown.trim() } : {}),
        ...(handle.trim() !== username ? { username: handle.trim() } : {}),
      }),
    meta: { silent: true },
    onSuccess: (profile) => {
      signIn({ username: profile.username, displayName: profile.display_name, email: profile.email || email })
      void queryClient.invalidateQueries()
      toast.success('Profile updated')
    },
  })

  return (
    <form
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        if (shownValid && handleValid && changed) save.mutate()
      }}
      className="space-y-4"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1.5 block text-[13px] font-medium text-muted-foreground">Display name</span>
          <Input
            value={shown}
            onChange={(e) => setShown(e.target.value)}
            maxLength={40}
            aria-invalid={!shownValid}
            className="h-11 rounded-xl text-[15px]"
          />
          <span className="mt-1.5 block text-xs text-subtle">Shown in the app. Other people can use the same name.</span>
        </label>
        <label className="block">
          <span className="mb-1.5 block text-[13px] font-medium text-muted-foreground">Username</span>
          <Input
            value={handle}
            onChange={(e) => setHandle(e.target.value)}
            maxLength={40}
            autoCapitalize="none"
            aria-invalid={!handleValid}
            className="h-11 rounded-xl text-[15px]"
          />
          <span className="mt-1.5 block text-xs text-subtle">Unique. Your practice history is stored under it.</span>
        </label>
      </div>
      {save.error && <p className="text-xs text-bad">{errorText(save.error)}</p>}
      <Button
        type="submit"
        size="lg"
        variant="secondary"
        disabled={!shownValid || !handleValid || !changed || save.isPending}
        className="h-11"
      >
        Save changes
      </Button>
    </form>
  )
}

/** Change the password, or (for an account made with Google) add one. */
function PasswordForm({ googleOnly }: { googleOnly: boolean }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const queryClient = useQueryClient()
  const change = useMutation({
    mutationFn: () => api.changePassword({ current_password: current, new_password: next }),
    meta: { silent: true },
    onSuccess: () => {
      setCurrent('')
      setNext('')
      void queryClient.invalidateQueries({ queryKey: keys.account })
      toast.success(googleOnly ? 'Password added. You can now sign in with it too.' : 'Password changed. Your other devices were signed out.')
    },
  })
  const ready = (googleOnly || current.length > 0) && next.length >= MIN_PASSWORD

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (ready) change.mutate()
      }}
      className="grid gap-3 sm:grid-cols-2"
    >
      {!googleOnly && (
        <Input
          type="password"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          placeholder="Current password"
          autoComplete="current-password"
          aria-label="Current password"
          className="h-11 rounded-xl text-[15px]"
        />
      )}
      <Input
        type="password"
        value={next}
        onChange={(e) => setNext(e.target.value)}
        placeholder={`New password (${MIN_PASSWORD}+ characters)`}
        autoComplete="new-password"
        aria-label="New password"
        className="h-11 rounded-xl text-[15px]"
      />
      <div className="sm:col-span-2">
        {change.error && <p className="mb-3 text-xs text-bad">{errorText(change.error)}</p>}
        <Button type="submit" size="lg" variant="secondary" disabled={!ready || change.isPending} className="h-11">
          <KeyIcon weight="bold" /> {googleOnly ? 'Add a password' : 'Change password'}
        </Button>
      </div>
    </form>
  )
}

function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  needsPassword,
  onConfirm,
  pending,
  error,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: string
  confirmLabel: string
  needsPassword?: boolean
  onConfirm: (password: string) => void
  pending: boolean
  error?: unknown
}) {
  const [password, setPassword] = useState('')
  useEffect(() => {
    if (!open) setPassword('')
  }, [open])
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {needsPassword && (
          <div>
            <Input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Your password"
              autoComplete="current-password"
              aria-label="Your password"
              className="h-11 rounded-xl text-[15px]"
            />
            {error ? <p className="mt-1.5 text-xs text-bad">{errorText(error)}</p> : null}
          </div>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={pending || (needsPassword && !password)}
            onClick={(e) => {
              e.preventDefault() // stay open until the request finishes
              onConfirm(password)
            }}
          >
            {pending ? 'Working…' : confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

export default function ProfilePage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const username = useSettings((s) => s.username)
  const signOutLocal = useSettings((s) => s.signOut)
  const { data: account, isLoading } = useAccount()
  const { data: stats } = useAnalytics(username)
  const [confirm, setConfirm] = useState<'history' | 'account' | null>(null)

  const signedIn = account?.account === true
  const profile = account?.account ? account : null

  const logout = useMutation({
    mutationFn: api.logout,
    meta: { silent: true },
    onSettled: () => {
      signOutLocal()
      void queryClient.invalidateQueries()
      toast.success('Signed out')
      navigate('/', { replace: true })
    },
  })

  const clearHistory = useMutation({
    mutationFn: () => api.resetHistory(username),
    meta: { silent: true },
    onSuccess: (r) => {
      setConfirm(null)
      void queryClient.invalidateQueries()
      toast.success(r.deleted ? `Deleted ${r.deleted} attempts` : 'There was nothing to delete')
    },
  })

  const { data: baseline } = useQuery({
    queryKey: ['baseline', username],
    queryFn: () => api.baselineStatus(username),
    enabled: !!username,
  })
  const removeRecordings = useMutation({
    mutationFn: () => api.deleteBaselineAudio(username),
    onSuccess: (r) => {
      void queryClient.invalidateQueries({ queryKey: ['baseline', username] })
      toast.success(r.deleted ? `Deleted ${r.deleted} recordings. Your scores stay.` : 'There was no stored audio.')
    },
  })

  const { data: shares } = useQuery({
    queryKey: ['shares', username],
    queryFn: () => api.listShares(username),
    enabled: !!username,
  })
  const stopShare = useMutation({
    mutationFn: (id: number) => api.revokeShare(username, id),
    ...optimistic<Awaited<ReturnType<typeof api.listShares>>, number>(queryClient, ['shares', username], (old, id) => ({
      shares: old.shares.map((s) => (s.id === id ? { ...s, active: false } : s)),
    })),
    onSuccess: () => toast.success('The link was stopped and its recording deleted.'),
  })
  const signOutOthers = useMutation({
    mutationFn: api.logoutOthers,
    ...optimistic<AccountProfile>(queryClient, keys.account, (old) => (old.account ? { ...old, devices: 1 } : old)),
    onSuccess: () => toast.success('Your other devices were signed out.'),
  })

  const removeAccount = useMutation({
    mutationFn: (password: string) => api.deleteAccount(password),
    meta: { silent: true },
    onSuccess: () => {
      setConfirm(null)
      signOutLocal()
      void queryClient.invalidateQueries()
      toast.success('Your account was deleted')
      navigate('/', { replace: true })
    },
  })

  return (
    <>
      <PageHeader
        eyebrow="Profile"
        title={signedIn ? 'Your account' : 'Your profile'}
        description={
          signedIn
            ? 'Manage your name, password and the devices signed in to your account.'
            : 'Sign in to manage your account.'
        }
      />

      <div className="space-y-5">
        <StorageNotice />
        {isLoading ? (
          <Skeleton className="h-32 w-full rounded-3xl" />
        ) : (
          <Hero
            name={profile?.display_name ?? username}
            handle={profile?.username}
            email={profile?.email}
            guest={!signedIn}
            since={profile?.member_since}
          />
        )}

        {!isLoading && !signedIn && <GuestPrompt />}

        {username && (
          <dl className="surface grid grid-cols-2 gap-x-6 gap-y-6 p-6 sm:grid-cols-4 sm:px-8 sm:py-7">
            <Stat label="Attempts" value={stats?.total_practice_sessions ?? '—'} />
            <Stat label="Best score" value={stats ? Math.round(stats.best_score) : '—'} />
            <Stat label="Streak" value={stats ? `${stats.streak_days}d` : '—'} />
            <Stat label={signedIn ? 'Devices' : 'Practice days'} value={signedIn ? (profile?.devices ?? '—') : (stats?.practice_days ?? '—')} />
          </dl>
        )}

        <div className="surface divide-y divide-border">
        {signedIn && (
          <>
            <Card title="Names" description="Your display name is what you see in the app. Your username is the unique handle your history is saved under.">
              <NamesForm username={profile!.username} displayName={profile!.display_name} />
            </Card>

            <Card title="Password" description="Changing it signs out every other device.">
              <PasswordForm googleOnly={account?.account === true && !!account.google_only} />
            </Card>

            <Card title="Session">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <p className="text-[14px] text-muted-foreground">Signed in as {profile!.email} on {profile!.devices} {profile!.devices === 1 ? 'device' : 'devices'}.</p>
                <div className="flex flex-wrap gap-2">
                  {profile!.devices > 1 && (
                    <Button variant="secondary" size="lg" className="h-11" onClick={() => signOutOthers.mutate()}>
                      Sign out other devices
                    </Button>
                  )}
                  <Button variant="secondary" size="lg" className="h-11" disabled={logout.isPending} onClick={() => logout.mutate()}>
                    <SignOutIcon weight="bold" /> Sign out of this device
                  </Button>
                </div>
              </div>
            </Card>
          </>
        )}

        {!!shares?.shares.some((s) => s.active) && (
          <Card title="Shared with teachers" description="Links you created for a teacher. Each stops after 7 days; stopping one early deletes its recording. Comments stay on your attempt.">
            <ul className="divide-y divide-border">
              {shares.shares
                .filter((s) => s.active)
                .map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-[14px]">
                    <span>
                      Attempt #{s.record_id} · until {new Date(s.expires_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} ·{' '}
                      {s.comments} {s.comments === 1 ? 'comment' : 'comments'}
                    </span>
                    <Button variant="secondary" size="sm" onClick={() => stopShare.mutate(s.id)}>
                      Stop sharing
                    </Button>
                  </li>
                ))}
            </ul>
          </Card>
        )}

        {username && (
          <Card title="Your data">
            <div className="divide-y divide-border">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-5">
                <div>
                  <div className="text-[15px] font-medium">Delete practice history</div>
                  <div className="text-[13px] text-muted-foreground">Removes every attempt and mock interview, and resets your trends. Your {signedIn ? 'account' : 'name'} stays.</div>
                </div>
                <Button variant="secondary" onClick={() => setConfirm('history')}>
                  <TrashIcon weight="bold" /> Delete history
                </Button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-4 py-5">
                <div>
                  <div className="text-[15px] font-medium">Stored recordings</div>
                  <div className="text-[13px] text-muted-foreground">
                    Your before-and-after recordings{baseline?.stored_audio ? ` (${baseline.stored_audio})` : ''}. Deleting removes the audio and keeps the scores.
                  </div>
                </div>
                <Button variant="secondary" disabled={!baseline?.stored_audio || removeRecordings.isPending} onClick={() => removeRecordings.mutate()}>
                  <TrashIcon weight="bold" /> Delete recordings
                </Button>
              </div>
              {signedIn && (
                <div className="flex flex-wrap items-center justify-between gap-4 pt-5">
                  <div>
                    <div className="text-[15px] font-medium text-bad">Delete account</div>
                    <div className="text-[13px] text-muted-foreground">Permanently removes your account, history and sign-ins. This cannot be undone.</div>
                  </div>
                  <Button variant="destructive" onClick={() => setConfirm('account')}>
                    Delete account
                  </Button>
                </div>
              )}
            </div>
          </Card>
        )}
        </div>
      </div>

      <LegalLinks className="mt-8 justify-center" />

      <ConfirmDialog
        open={confirm === 'history'}
        onOpenChange={(open) => !open && setConfirm(null)}
        title="Delete all practice history?"
        description="Every saved attempt and mock interview is removed and your progress charts start again. This cannot be undone."
        confirmLabel="Delete history"
        onConfirm={() => clearHistory.mutate()}
        pending={clearHistory.isPending}
      />
      <ConfirmDialog
        open={confirm === 'account'}
        onOpenChange={(open) => !open && setConfirm(null)}
        title="Delete your account?"
        description={
          account?.account && account.google_only
            ? 'Your account, practice history, stored recordings and every signed-in device are removed for good.'
            : 'Your account, practice history, stored recordings and every signed-in device are removed for good. Enter your password to confirm.'
        }
        confirmLabel="Delete account"
        needsPassword={!(account?.account && account.google_only)}
        onConfirm={(password) => removeAccount.mutate(password)}
        pending={removeAccount.isPending}
        error={removeAccount.error}
      />
    </>
  )
}
