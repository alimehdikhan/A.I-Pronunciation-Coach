import { cn } from '@/lib/utils'

// Rendered from the models in tools/icons-3d, so a page gets the depth without running WebGL for it.
const FILES = import.meta.glob<string>('../../assets/icons3d/*.webp', { eager: true, import: 'default' })

export type Icon3DName =
  | 'mic' | 'briefcase' | 'briefcase-blue' | 'chat' | 'chats' | 'map' | 'sparkle' | 'target' | 'wave' | 'chart'
  | 'idcard' | 'toolbox' | 'fire' | 'phone' | 'cap' | 'plane' | 'clipboard' | 'lock' | 'user' | 'ear'
  | `badge-${string}`

const source = (name: string) => FILES[`../../assets/icons3d/${name}.webp`]

/** One of the app's 3D icons. Decorative: the label beside it carries the meaning. */
export function Icon3D({ name, size = 24, className }: { name: Icon3DName; size?: number; className?: string }) {
  return (
    <img
      src={source(name) ?? source('badge-star')}
      alt=""
      width={size}
      height={size}
      draggable={false}
      decoding="async"
      className={cn('shrink-0 select-none', className)}
      style={{ width: size, height: size }}
    />
  )
}
