import type { CSSProperties } from 'react'

/** The orb at rest in plain CSS: shown while Three.js loads, and when WebGL is unavailable. */
export const ORB_STILL: CSSProperties = {
  background: [
    'radial-gradient(ellipse 30% 2.4% at 50% 51.5%, #fff 0 35%, rgb(255 255 255 / 0) 100%)',
    'radial-gradient(ellipse 42% 9% at 50% 50%, rgb(255 214 170 / 0.5), rgb(255 214 170 / 0) 100%)',
    'radial-gradient(ellipse 42% 12% at 50% 54%, rgb(150 200 255 / 0.5), rgb(150 200 255 / 0) 100%)',
    'linear-gradient(#020204 52%, rgb(2 2 4 / 0.12) 82%)',
  ].join(', '),
  boxShadow: 'inset 0 0 0 1px rgb(200 212 240 / 0.26), inset 0 -10px 18px -12px rgb(210 222 255 / 0.6), 0 10px 26px -8px rgb(20 30 60 / 0.3)',
}
