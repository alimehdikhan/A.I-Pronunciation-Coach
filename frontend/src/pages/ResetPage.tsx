import { ArrowRightIcon, CheckCircleIcon, EnvelopeSimpleIcon } from '@phosphor-icons/react'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import type { CoachAct } from '@/components/auth/AuthCoach'
import { AuthLayout } from '@/components/auth/AuthLayout'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/api'
import { MIN_PASSWORD } from '@/lib/passwords'
import { useHealth } from '@/lib/queries'

function Shell({ title, intro, coach, children }: { title: string; intro?: string; coach: CoachAct; children: React.ReactNode }) {
  return (
    <AuthLayout title={title} intro={intro} coach={coach}>
      {children}
      <p className="mt-6 text-center text-[15px] text-muted-foreground">
        <Link to="/login" className="font-semibold text-primary hover:underline">
          Back to sign in
        </Link>
      </p>
    </AuthLayout>
  )
}

/** "Forgot password?": asks for the email and sends a single-use link (only when the server can send email). */
export function ForgotPage() {
  const { data: health } = useHealth()
  const [email, setEmail] = useState('')
  const send = useMutation({ mutationFn: () => api.forgotPassword(email.trim()), meta: { silent: true } })
  if (health && !health.password_reset) {
    return (
      <Shell title="Password reset." coach={{ say: 'Sorry about this.' }}>
        <p className="rounded-2xl bg-fill p-5 text-[15px] leading-relaxed">This server can't send email, so passwords can't be reset here.</p>
      </Shell>
    )
  }
  return (
    <Shell title="Reset your password." intro="Enter your account’s email and we’ll send a link to choose a new one." coach={{ say: send.isSuccess ? 'Check your inbox!' : 'It happens to everyone.' }}>
      {send.isSuccess ? (
        <div className="flex gap-3 rounded-2xl bg-fill p-5 text-[15px] leading-relaxed" role="status">
          <EnvelopeSimpleIcon size={22} weight="fill" className="mt-0.5 shrink-0 text-primary" />
          {send.data.detail}
        </div>
      ) : (
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault()
            if (email.trim()) send.mutate()
          }}
        >
          <label className="mb-2 block text-[14px] font-medium" htmlFor="forgot-email">
            Your account's email
          </label>
          <Input id="forgot-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="h-[52px] rounded-xl px-4 text-[16px] md:text-[16px]" />
          {send.error && <p className="text-[13px] text-bad">{send.error instanceof Error ? send.error.message : 'Could not send.'}</p>}
          <Button type="submit" size="lg" className="h-[52px] w-full text-[16px] font-semibold" disabled={!email.trim() || send.isPending}>
            {send.isPending ? 'Sending…' : 'Send reset link'} <ArrowRightIcon weight="bold" />
          </Button>
        </form>
      )}
    </Shell>
  )
}

/** The page a reset email links to: choose a new password. */
export function ResetPage() {
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  const [password, setPassword] = useState('')
  const [typing, setTyping] = useState(false)
  const reset = useMutation({ mutationFn: () => api.resetPassword(token, password), meta: { silent: true } })
  return (
    <Shell title="Choose a new password." coach={{ say: reset.isSuccess ? 'All set!' : typing ? 'I’m not looking!' : 'Pick a good one.', shy: typing && !reset.isSuccess ? 'shut' : null }}>
      {reset.isSuccess ? (
        <div className="flex gap-3 rounded-2xl bg-fill p-5 text-[15px] leading-relaxed" role="status">
          <CheckCircleIcon size={22} weight="fill" className="mt-0.5 shrink-0 text-good" />
          Your password was changed, and every device was signed out. Sign in with the new password.
        </div>
      ) : (
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault()
            if (password) reset.mutate()
          }}
        >
          <label className="mb-2 block text-[14px] font-medium" htmlFor="new-password">
            New password (at least {MIN_PASSWORD} characters)
          </label>
          <Input
            id="new-password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onFocus={() => setTyping(true)}
            onBlur={() => setTyping(false)}
            maxLength={128}
            className="h-[52px] rounded-xl px-4 text-[16px] md:text-[16px]"
          />
          {!token && <p className="text-[13px] text-bad">This link is missing its code. Open the link from the email again.</p>}
          {reset.error && <p className="text-[13px] text-bad">{reset.error instanceof Error ? reset.error.message : 'Could not reset.'}</p>}
          <Button type="submit" size="lg" className="h-[52px] w-full text-[16px] font-semibold" disabled={!token || password.length < MIN_PASSWORD || reset.isPending}>
            {reset.isPending ? 'Saving…' : 'Set new password'} <ArrowRightIcon weight="bold" />
          </Button>
        </form>
      )}
    </Shell>
  )
}
