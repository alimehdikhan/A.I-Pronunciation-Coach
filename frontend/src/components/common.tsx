import { ArrowRightIcon } from '@phosphor-icons/react'
import { motion } from 'motion/react'
import { ToggleGroup } from 'radix-ui'
import type { HTMLAttributes, ReactNode } from 'react'
import { Link } from 'react-router'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

/** Elevated content surface (a white card on light, a lit near-black one on dark). */
export function Panel({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('surface', className)} {...props} />
}

/** The heading of a card or a section inside one, with room for a control on the right. */
export function SectionLabel({ children, action, className }: { children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    // Wraps rather than squeezing: on a phone a wide action (a segmented control, a button) moves under the title.
    <div className={cn('mb-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-3', className)}>
      <h2 className="text-[18px] leading-snug font-semibold tracking-[-0.018em]">{children}</h2>
      {action}
    </div>
  )
}

/** A quiet way through to a related page: a line of text and an arrow, never louder than the page it sits on. */
export function LinkBand({ to, title, children, className }: { to: string; title: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Link
      to={to}
      className={cn(
        'surface group flex items-center gap-4 px-5 py-4 outline-none transition-transform duration-150 ease-out focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.99] sm:px-6',
        className,
      )}
    >
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold">{title}</span>
        <span className="mt-0.5 block text-[14px] text-pretty text-muted-foreground">{children}</span>
      </span>
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-fill text-primary transition-[background-color,transform] duration-200 ease-out [@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-x-0.5 [@media(hover:hover)_and_(pointer:fine)]:group-hover:bg-fill-strong">
        <ArrowRightIcon size={16} weight="bold" />
      </span>
    </Link>
  )
}

const pillTones = {
  neutral: 'bg-fill text-muted-foreground',
  primary: 'bg-primary-soft text-primary',
  good: 'bg-good-soft text-good',
  warn: 'bg-warn-soft text-warn',
  bad: 'bg-bad-soft text-bad',
  extra: 'bg-extra-soft text-extra',
}

export type PillTone = keyof typeof pillTones

export function Pill({ tone = 'neutral', className, ...props }: HTMLAttributes<HTMLSpanElement> & { tone?: PillTone }) {
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-xs font-medium whitespace-nowrap [&_svg]:size-3.5',
        pillTones[tone],
        className,
      )}
      {...props}
    />
  )
}

/** Tooltip shorthand. */
export function Tip({ content, children, side = 'top' }: { content: ReactNode; children: ReactNode; side?: 'top' | 'bottom' | 'left' | 'right' }) {
  if (!content) return <>{children}</>
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side={side} sideOffset={6}>
        {content}
      </TooltipContent>
    </Tooltip>
  )
}

/** iOS-style segmented control with a sliding thumb. */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  size = 'md',
  className,
  layoutId,
}: {
  value: T
  onChange: (value: T) => void
  options: { value: T; label: ReactNode; icon?: ReactNode }[]
  size?: 'sm' | 'md'
  className?: string
  layoutId: string
}) {
  return (
    <ToggleGroup.Root
      type="single"
      value={value}
      onValueChange={(v) => v && onChange(v as T)}
      // Never wider than its container: on a phone it scrolls sideways instead of widening the page.
      className={cn('relative inline-flex max-w-full overflow-x-auto rounded-[10px] bg-fill p-[3px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden', className)}
    >
      {options.map((option) => {
        const active = option.value === value
        return (
          <ToggleGroup.Item
            key={option.value}
            value={option.value}
            className={cn(
              // Phones get tighter padding and text-only labels (the icons are decorative), so the common cases fit.
              'relative z-10 inline-flex flex-1 items-center justify-center gap-1.5 rounded-[8px] font-medium whitespace-nowrap outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/50 [&_svg]:size-4 max-sm:[&_svg]:hidden',
              size === 'sm' ? 'h-7 px-2 text-xs sm:px-3' : 'h-8 px-2.5 text-[13px] sm:px-4',
              active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                className="absolute inset-0 -z-10 rounded-[8px] bg-card shadow-[0_1px_3px_rgb(0_0_0/0.12),0_1px_1px_rgb(0_0_0/0.04)] dark:bg-[#3b3d44]"
                transition={{ type: 'spring', bounce: 0.15, duration: 0.4 }}
              />
            )}
            {option.icon}
            {option.label}
          </ToggleGroup.Item>
        )
      })}
    </ToggleGroup.Root>
  )
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon: ReactNode
  title: string
  description?: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-16 text-center', className)}>
      <div className="mb-5 grid size-16 place-items-center rounded-2xl bg-fill text-primary has-[img]:size-20 has-[img]:bg-transparent [&_svg]:size-8">{icon}</div>
      <h3 className="text-[17px] font-semibold tracking-tight">{title}</h3>
      {description && <p className="mt-1.5 max-w-sm text-[15px] text-muted-foreground">{description}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  )
}

export function StatusDot({ className, pulse }: { className?: string; pulse?: boolean }) {
  return (
    <span className="relative flex size-2">
      {pulse && <span className={cn('absolute inset-0 animate-ping rounded-full opacity-60', className)} />}
      <span className={cn('relative size-2 rounded-full', className)} />
    </span>
  )
}
