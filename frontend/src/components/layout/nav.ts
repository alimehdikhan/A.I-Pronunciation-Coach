import type { Icon3DName } from '@/components/ui/icon-3d'

export interface NavItem {
  to: string
  label: string
  short: string
  icon: Icon3DName
}

export const NAV: NavItem[] = [
  { to: '/practice', label: 'Practice', short: 'Practice', icon: 'mic' },
  { to: '/interview', label: 'Interview prep', short: 'Interview', icon: 'briefcase' },
  { to: '/speak', label: 'Speak freely', short: 'Speak', icon: 'chat' },
  { to: '/journey', label: 'Journey', short: 'Journey', icon: 'map' },
  { to: '/coach', label: 'Coach', short: 'Coach', icon: 'sparkle' },
  { to: '/drills', label: 'Drills', short: 'Drills', icon: 'target' },
  { to: '/sounds', label: 'Sound Library', short: 'Sounds', icon: 'wave' },
  { to: '/progress', label: 'Progress', short: 'Progress', icon: 'chart' },
]
