import { lazy, Suspense } from 'react'
import type { SiriOrbProps } from './SiriOrb'
import { ORB_STILL } from './still'

const SiriOrb = lazy(() => import('./SiriOrb').then((m) => ({ default: m.SiriOrb })))

/** Loads Three.js on demand; a still orb in CSS holds the space meanwhile. */
export function LazySiriOrb(props: SiriOrbProps) {
  const size = props.size ?? 240
  const dimension = typeof size === 'number' ? `${size}px` : size
  return (
    <Suspense
      fallback={<div aria-hidden className={props.className} style={{ width: dimension, height: dimension, borderRadius: '50%', ...ORB_STILL }} />}
    >
      <SiriOrb {...props} />
    </Suspense>
  )
}
