import {
  CaretUpDownIcon,
  DotsThreeCircleIcon,
  GearSixIcon,
  MagnifyingGlassIcon,
  MoonIcon,
  SignInIcon,
  SunIcon,
  UserCircleIcon,
  UserIcon,
} from '@phosphor-icons/react'
import { useProfileSync } from '@/hooks/useProfileSync'
import { LegalLinks } from '@/components/site/LegalLinks'
import { AnimatePresence, motion } from 'motion/react'
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { Navigate, NavLink, useLocation, useNavigate, useOutlet } from 'react-router'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Kbd } from '@/components/ui/kbd'
import { Skeleton } from '@/components/ui/skeleton'
import { useHeadlineReveal } from '@/lib/gsap'
import { useAccount, useAnalytics } from '@/lib/queries'
import { cn, initials } from '@/lib/utils'
import { applyTheme, useSettings } from '@/store/settings'
import { useUI } from '@/store/ui'
import { Background } from './Background'
import { HealthPill } from './HealthPill'
import { Logo, LogoMark } from './Logo'
import { NAV } from './nav'
import { Icon3D } from '@/components/ui/icon-3d'

// Overlays aren't needed for first paint; load them on demand.
const CommandMenu = lazy(() => import('./CommandMenu').then((m) => ({ default: m.CommandMenu })))
const VoiceAgent = lazy(() => import('@/components/voice/VoiceAgent').then((m) => ({ default: m.VoiceAgent })))
const ChatLauncher = lazy(() => import('@/components/coach/ChatLauncher').then((m) => ({ default: m.ChatLauncher })))
const MicCheckDialog = lazy(() => import('@/components/practice/MicCheck').then((m) => ({ default: m.MicCheckDialog })))
const SettingsDialog = lazy(() => import('./SettingsDialog').then((m) => ({ default: m.SettingsDialog })))
const OnboardingDialog = lazy(() => import('./OnboardingDialog').then((m) => ({ default: m.OnboardingDialog })))
const PhonemeSheet = lazy(() => import('@/components/tutor/PhonemeSheet').then((m) => ({ default: m.PhonemeSheet })))

function useThemeSync() {
  const theme = useSettings((s) => s.theme)
  useEffect(() => {
    applyTheme(theme)
    if (theme !== 'system') return
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => applyTheme('system')
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [theme])
}

/** Keeps this browser's signed-in state in step with the server (e.g. after a password change elsewhere). */
function useAccountSync() {
  const { data, isFetching } = useAccount()
  const accountEmail = useSettings((s) => s.accountEmail)
  const displayName = useSettings((s) => s.displayName)
  const username = useSettings((s) => s.username)
  const signIn = useSettings((s) => s.signIn)
  const signOut = useSettings((s) => s.signOut)
  useEffect(() => {
    // Cached data is only a guess while a refetch is under way (e.g. right after signing in).
    if (!data || isFetching) return
    if (data.account && (accountEmail !== data.email || displayName !== data.display_name || username !== data.username))
      signIn({ username: data.username, displayName: data.display_name, email: data.email })
    else if (!data.account && accountEmail) signOut()
  }, [data, isFetching, accountEmail, displayName, username, signIn, signOut])
}

function useCommandShortcut() {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        const ui = useUI.getState()
        ui.setCommandOpen(!ui.commandOpen)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}

function useIsDark() {
  const theme = useSettings((s) => s.theme)
  return theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
}

function ThemeButton({ className }: { className?: string }) {
  const setTheme = useSettings((s) => s.setTheme)
  const isDark = useIsDark()
  return (
    <button
      onClick={() => setTheme(isDark ? 'light' : 'dark')}
      className={cn(
        'grid size-8 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-fill hover:text-foreground',
        className,
      )}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
    >
      {isDark ? <SunIcon size={17} weight="bold" /> : <MoonIcon size={17} weight="bold" />}
    </button>
  )
}

const isMac = /Mac|iPhone|iPad/.test(navigator.userAgent)

/** The streak, with the last seven days as dots so a gap is easy to see. */
function StreakCard() {
  const username = useSettings((s) => s.username)
  const { data } = useAnalytics(username)
  if (!username) return null
  const streak = data?.streak_days ?? 0
  const week = (data?.daily_activity ?? []).slice(-7)
  return (
    <NavLink
      to="/progress"
      className="mx-3 block rounded-xl bg-fill p-3.5 outline-none transition-colors hover:bg-fill-strong focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      <div className="flex items-center gap-2">
        <Icon3D name="fire" size={22} className={streak ? undefined : 'opacity-50 grayscale'} />
        <span className="text-[14px] font-semibold tabular-nums">
          {streak} {streak === 1 ? 'day' : 'days'}
        </span>
        <span className="ml-auto text-xs text-subtle tabular-nums">{data ? `${data.sessions_this_week} this week` : ''}</span>
      </div>
      {week.length === 7 && (
        <div className="mt-3 grid grid-cols-7 text-center" aria-hidden>
          {week.map((day) => (
            <span key={day.date} className="flex flex-col items-center gap-1.5">
              <span className={cn('size-2 rounded-full', day.count ? 'bg-[#ff9500]' : 'bg-fill-strong')} />
              <span className="text-[10px] leading-none text-subtle">
                {new Date(`${day.date}T00:00:00`).toLocaleDateString(undefined, { weekday: 'narrow' })}
              </span>
            </span>
          ))}
        </div>
      )}
    </NavLink>
  )
}

function ProfileMenu() {
  const username = useSettings((s) => s.displayName || s.username)
  const accountEmail = useSettings((s) => s.accountEmail)
  const setSettingsOpen = useUI((s) => s.setSettingsOpen)
  const navigate = useNavigate()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="flex w-full items-center gap-2.5 rounded-xl p-2 text-left transition-colors outline-none hover:bg-fill focus-visible:ring-2 focus-visible:ring-ring/50">
          <div className="grid size-8 shrink-0 place-items-center rounded-full bg-gradient-to-b from-[#a1a1a6] to-[#6e6e73] text-[11px] font-semibold text-white">
            {username ? initials(username) : <UserIcon size={16} weight="bold" />}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-medium">{username || 'Guest'}</div>
            <div className="truncate text-[11px] text-subtle">
              {accountEmail ?? (username ? 'Progress saved in this browser' : 'Not saving progress')}
            </div>
          </div>
          <CaretUpDownIcon size={14} className="text-subtle" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-56">
        <DropdownMenuItem onSelect={() => navigate('/profile')}>
          <UserCircleIcon /> Profile
        </DropdownMenuItem>
        {!accountEmail && (
          <DropdownMenuItem onSelect={() => navigate('/login')}>
            <SignInIcon /> Sign in or create account
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={() => setSettingsOpen(true)}>
          <GearSixIcon /> Settings
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function Sidebar() {
  const setCommandOpen = useUI((s) => s.setCommandOpen)
  return (
    <aside className="material fixed inset-y-0 left-0 z-30 hidden w-[248px] flex-col border-r border-border lg:flex">
      <div className="flex h-14 items-center justify-between pr-3 pl-5">
        <Logo />
      </div>

      <div className="px-3 pt-1">
        <button
          onClick={() => setCommandOpen(true)}
          className="flex h-8 w-full items-center gap-2 rounded-[9px] bg-fill px-2.5 text-[13px] text-subtle transition-colors hover:bg-fill-strong"
        >
          <MagnifyingGlassIcon size={14} weight="bold" />
          <span className="flex-1 text-left">Search</span>
          <Kbd>{isMac ? '⌘K' : 'Ctrl K'}</Kbd>
        </button>
      </div>

      <nav className="mt-5 flex flex-col gap-0.5 px-3">
        {NAV.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.to === '/practice'}>
            {({ isActive }) => (
              <div
                className={cn(
                  'relative flex h-8 items-center gap-2.5 rounded-[9px] px-2.5 text-[13px] font-medium transition-colors',
                  isActive ? 'text-foreground' : 'text-muted-foreground hover:bg-fill hover:text-foreground',
                )}
              >
                {isActive && (
                  <motion.div
                    layoutId="nav-active"
                    className="absolute inset-0 rounded-[9px] bg-fill-strong"
                    transition={{ type: 'spring', bounce: 0.12, duration: 0.45 }}
                  />
                )}
                <Icon3D name={item.icon} className="relative -mx-px" />
                <span className="relative">{item.label}</span>
              </div>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="mt-auto flex flex-col gap-2 pb-3">
        <StreakCard />
        <LegalLinks className="px-3" />
        <div className="flex items-center justify-between px-3 pt-1">
          <HealthPill />
          <ThemeButton />
        </div>
        <div className="px-1.5">
          <ProfileMenu />
        </div>
      </div>
    </aside>
  )
}

function MobileHeader() {
  const setCommandOpen = useUI((s) => s.setCommandOpen)
  const setSettingsOpen = useUI((s) => s.setSettingsOpen)
  const username = useSettings((s) => s.displayName || s.username)
  const accountEmail = useSettings((s) => s.accountEmail)
  return (
    <header className="material sticky top-0 z-30 flex h-12 items-center justify-between border-b border-border px-4 lg:hidden">
      <div className="flex items-center gap-2">
        <LogoMark className="size-7" />
        <span className="text-[15px] font-semibold tracking-tight">Vocaly AI</span>
      </div>
      <div className="flex items-center">
        <button
          onClick={() => setCommandOpen(true)}
          className="grid size-8 place-items-center rounded-full text-muted-foreground"
          aria-label="Search"
        >
          <MagnifyingGlassIcon size={18} weight="bold" />
        </button>
        <ThemeButton />
        <button
          onClick={() => setSettingsOpen(true)}
          className="grid size-8 place-items-center rounded-full text-muted-foreground"
          aria-label="Settings"
        >
          <GearSixIcon size={18} weight="bold" />
        </button>
        {accountEmail ? (
          <NavLink
            to="/profile"
            aria-label="Your profile"
            className="ml-1 grid size-8 place-items-center rounded-full bg-gradient-to-b from-[#a1a1a6] to-[#6e6e73] text-[11px] font-semibold text-white"
          >
            {username ? initials(username) : <UserIcon size={16} weight="bold" />}
          </NavLink>
        ) : (
          <NavLink
            to="/login"
            className="ml-1.5 inline-flex h-8 items-center gap-1.5 rounded-full bg-primary px-3 text-[13px] font-semibold text-primary-foreground"
          >
            <SignInIcon size={15} weight="bold" /> Sign in
          </NavLink>
        )}
      </div>
    </header>
  )
}

// Eight tabs leave each one too narrow for a thumb, so a phone shows four and keeps the rest one tap away.
const TABS = ['/practice', '/interview', '/coach', '/journey'].map((to) => NAV.find((item) => item.to === to)!)
const MORE = NAV.filter((item) => !TABS.includes(item))

function TabBar() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const inMore = MORE.some((item) => pathname.startsWith(item.to))
  const tab = 'flex h-[52px] w-full flex-col items-center justify-center gap-0.5 outline-none focus-visible:bg-fill'
  const tone = (active: boolean) => (active ? 'text-primary' : 'text-muted-foreground')
  return (
    <nav aria-label="Main" className="material fixed inset-x-0 bottom-0 z-30 border-t border-border pb-[env(safe-area-inset-bottom)] lg:hidden">
      <div className="mx-auto grid max-w-lg grid-cols-5">
        {TABS.map(({ to, short, icon }) => (
          <NavLink key={to} to={to} end={to === '/practice'} className={tab}>
            {({ isActive }) => (
              <>
                <Icon3D name={icon} size={26} className={cn('transition-opacity duration-150', !isActive && 'opacity-60')} />
                <span className={cn('text-[11px] font-medium', tone(isActive))}>{short}</span>
              </>
            )}
          </NavLink>
        ))}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className={tab}>
              <DotsThreeCircleIcon size={24} weight={inMore ? 'fill' : 'regular'} className={tone(inMore)} />
              <span className={cn('text-[11px] font-medium', tone(inMore))}>More</span>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="end" sideOffset={10} className="w-56">
            {MORE.map((item) => (
              <DropdownMenuItem key={item.to} onSelect={() => navigate(item.to)} className="h-11 gap-3 text-[15px]">
                <Icon3D name={item.icon} size={28} /> {item.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </nav>
  )
}

/** Keeps showing the page it mounted with, so exiting pages animate out intact. */
function FrozenOutlet() {
  const outlet = useOutlet()
  const [frozen] = useState(outlet)
  return frozen
}

function PageFallback() {
  return (
    <div className="space-y-5">
      <Skeleton className="h-12 w-72 rounded-2xl" />
      <Skeleton className="h-80 w-full rounded-3xl" />
    </div>
  )
}

/** Every page of the app needs an account: a signed-out visitor signs in, then comes straight back. */
export function AppShell() {
  useThemeSync()
  const accountEmail = useSettings((s) => s.accountEmail)
  const location = useLocation()
  if (!accountEmail) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />
  return <SignedInShell />
}

function SignedInShell() {
  useAccountSync()
  useProfileSync()
  useCommandShortcut()
  const location = useLocation()

  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [location.pathname])

  return (
    <div className="relative min-h-dvh">
      <Background />
      <Sidebar />
      <MobileHeader />
      <main className="pb-28 lg:pb-16 lg:pl-[248px]">
        <div className="mx-auto w-full max-w-[1200px] px-4 pt-6 sm:px-6 lg:px-12 lg:pt-10">
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.3, ease: [0.25, 0.1, 0.25, 1] }}
            >
              <Suspense fallback={<PageFallback />}>
                <FrozenOutlet />
              </Suspense>
            </motion.div>
          </AnimatePresence>
        </div>
      </main>
      <TabBar />
      <Suspense fallback={null}>
        <CommandMenu />
        <SettingsDialog />
        <MicCheckDialog />
        <OnboardingDialog />
        <PhonemeSheet />
        <ChatLauncher />
        <VoiceAgent />
      </Suspense>
    </div>
  )
}

/** Large Apple-style page title. */
export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  /** The section this page belongs to; shown in the browser tab. */
  eyebrow?: string
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
}) {
  const headline = useRef<HTMLHeadingElement>(null)
  useHeadlineReveal(headline, [typeof title === 'string' ? title : ''])
  // The section name names the browser tab; on the page, the sidebar already says where you are.
  useEffect(() => {
    if (!eyebrow) return
    const previous = document.title
    document.title = `${eyebrow} · Vocaly AI`
    return () => {
      document.title = previous
    }
  }, [eyebrow])
  return (
    <div className="mb-6 sm:mb-9">
      <h1 ref={headline} className="headline text-[32px] text-balance sm:text-[44px]">
        {title}
      </h1>
      {(description || actions) && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-10 gap-y-5">
          {description && (
            <p className="max-w-[34rem] min-w-0 flex-[1_1_20rem] text-[16px] leading-relaxed text-pretty text-muted-foreground">{description}</p>
          )}
          {actions && <div className="flex max-w-full flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
    </div>
  )
}
