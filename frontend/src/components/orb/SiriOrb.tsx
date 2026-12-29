'use client'

import {
  forwardRef,
  memo,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type CSSProperties,
} from 'react'
import { Mesh, NoBlending, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, Vector4, WebGLRenderer } from 'three'
import { fragmentShader, vertexShader } from './shaders'
import { ORB_STILL } from './still'

/**
 * Siri-inspired glass orb rendered with Three.js and GLSL.
 *
 * The orb only visualises audio; the host app owns recording/playback and
 * feeds intensity in one of three ways (highest priority first):
 *   1. `getAudioFrame` — polled every animation frame, no React re-renders
 *   2. the imperative handle: `ref.current.setAudio(level, bands)`
 *   3. the `audioLevel` / `frequencyBands` props
 *
 * States follow Siri on iOS 27. `idle` rests as one white-hot sliver of light
 * across the middle, rocking slowly. `listening` and `speaking` open it into
 * prismatic ribbons that cross and twist with the audio, and the orb swells
 * slightly with the voice (speaking is brighter). `thinking` shrinks the orb and
 * gathers the light into a drop, which breaks into a ring of circling dots.
 *
 * The glass is black above and clear below on light and dark pages alike, as
 * Siri's is; only the shadow, the spill of light and the tint follow the theme.
 *
 * @example
 * <SiriOrb size={240} theme="auto" state={speaking ? 'speaking' : 'listening'} audioLevel={level} />
 */

export type OrbState = 'idle' | 'listening' | 'thinking' | 'speaking'
export type OrbTheme = 'auto' | 'light' | 'dark'

export interface AudioFrame {
  /** Normalised intensity, 0..1. */
  level: number
  /** Optional frequency magnitudes (any length), each 0..1. Reduced to 4 bands. */
  bands?: ArrayLike<number>
}

export interface SiriOrbProps {
  /** Sphere diameter: pixels, or any CSS length (e.g. "min(60vw, 320px)"). */
  size?: number | string
  theme?: OrbTheme
  state?: OrbState
  /** Normalised audio intensity, 0..1. */
  audioLevel?: number
  /** Optional frequency magnitudes, each 0..1. */
  frequencyBands?: ArrayLike<number>
  /** Per-frame audio source; avoids re-rendering React for every audio sample. */
  getAudioFrame?: () => AudioFrame | null | undefined
  /** Outer glow strength, 0 (none) to ~2. Default 1. */
  glowIntensity?: number
  className?: string
  style?: CSSProperties
  /** Accessible label. The orb is decorative (aria-hidden) when omitted. */
  label?: string
}

export interface SiriOrbHandle {
  /** Push the latest audio intensity (0..1) and optional bands. */
  setAudio: (level: number, bands?: ArrayLike<number>) => void
}

// The canvas extends past the sphere on every side so the glow can fall off softly.
const HALO = 0.2
const SPHERE_RADIUS = 1 / (1 + 2 * HALO)

const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)

/** Averages any number of magnitudes into four bands (accepts 0..1 or 0..255). */
function toBands(values: ArrayLike<number> | undefined, out: number[]): number[] {
  if (!values || values.length === 0) {
    out.fill(0)
    return out
  }
  let max = 0
  for (let i = 0; i < values.length; i++) max = Math.max(max, values[i])
  const scale = max > 1.5 ? 1 / 255 : 1
  for (let b = 0; b < 4; b++) {
    const start = Math.floor((b / 4) * values.length)
    const end = Math.max(start + 1, Math.floor(((b + 1) / 4) * values.length))
    let sum = 0
    for (let i = start; i < end && i < values.length; i++) sum += values[i]
    out[b] = clamp01((sum / (end - start)) * scale)
  }
  return out
}

function pageIsDark(): boolean {
  const root = document.documentElement
  if (root.classList.contains('dark') || root.dataset.theme === 'dark') return true
  if (root.classList.contains('light') || root.dataset.theme === 'light') return false
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

function webglAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas')
    return !!(canvas.getContext('webgl2') || canvas.getContext('webgl'))
  } catch {
    return false
  }
}

const SiriOrbImpl = forwardRef<SiriOrbHandle, SiriOrbProps>(function SiriOrb(
  {
    size = 240,
    theme = 'auto',
    state = 'idle',
    audioLevel = 0,
    frequencyBands,
    getAudioFrame,
    glowIntensity = 1,
    className,
    style,
    label,
  },
  ref,
) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [fallback, setFallback] = useState(false)

  // Latest props, read by the render loop without restarting it.
  const props = useRef({ state, audioLevel, frequencyBands, getAudioFrame, glowIntensity })
  const pushed = useRef<{ level: number; bands?: ArrayLike<number>; at: number } | null>(null)
  const themeRef = useRef(theme)
  const darkTarget = useRef(0)
  const refreshTheme = useRef<() => void>(() => undefined)

  useEffect(() => {
    props.current = { state, audioLevel, frequencyBands, getAudioFrame, glowIntensity }
  })

  useEffect(() => {
    themeRef.current = theme
    refreshTheme.current()
  }, [theme])

  useImperativeHandle(ref, () => ({
    setAudio: (level, bands) => {
      pushed.current = { level, bands, at: performance.now() }
    },
  }))

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    if (!webglAvailable()) {
      setFallback(true)
      return
    }

    let renderer: WebGLRenderer
    try {
      renderer = new WebGLRenderer({ alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: 'default' })
    } catch {
      setFallback(true)
      return
    }
    renderer.setClearColor(0x000000, 0)
    const canvas = renderer.domElement
    canvas.setAttribute('aria-hidden', 'true')
    Object.assign(canvas.style, {
      position: 'absolute',
      left: `${-HALO * 100}%`,
      top: `${-HALO * 100}%`,
      width: `${(1 + 2 * HALO) * 100}%`,
      height: `${(1 + 2 * HALO) * 100}%`,
      pointerEvents: 'none',
      display: 'block',
    } satisfies Partial<CSSStyleDeclaration>)
    container.appendChild(canvas)

    const uniforms = {
      uTime: { value: 0 },
      uLevel: { value: 0 },
      uEnergy: { value: 0 },
      uBands: { value: new Vector4(0, 0, 0, 0) },
      uDark: { value: 0 },
      uGlow: { value: props.current.glowIntensity },
      uPx: { value: 0.01 },
      uRadius: { value: SPHERE_RADIUS },
      uThinking: { value: 0 },
      uSpin: { value: 0 },
      uIntro: { value: 0 },
    }
    const material = new ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: NoBlending,
      premultipliedAlpha: true,
    })
    const geometry = new PlaneGeometry(2, 2)
    const quad = new Mesh(geometry, material)
    quad.frustumCulled = false // positioned in clip space by the vertex shader
    const scene = new Scene()
    scene.add(quad)
    const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1)

    // --- Sizing -----------------------------------------------------------
    const resize = () => {
      const cssSize = container.clientWidth * (1 + 2 * HALO)
      if (cssSize <= 0) return
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      renderer.setPixelRatio(dpr)
      renderer.setSize(cssSize, cssSize, false)
      uniforms.uPx.value = 2 / (cssSize * dpr)
    }
    resize()
    const resizeObserver = new ResizeObserver(resize)
    resizeObserver.observe(container)

    // --- Theme: follows the page (class/data-theme/OS) unless overridden ------
    const updateTheme = () => {
      const mode = themeRef.current
      darkTarget.current = mode === 'dark' ? 1 : mode === 'light' ? 0 : pageIsDark() ? 1 : 0
    }
    updateTheme()
    uniforms.uDark.value = darkTarget.current // no fade on first paint
    refreshTheme.current = updateTheme
    const themeObserver = new MutationObserver(updateTheme)
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme'] })
    const colorScheme = window.matchMedia('(prefers-color-scheme: dark)')
    colorScheme.addEventListener('change', updateTheme)

    // --- Motion preferences -------------------------------------------------
    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    let reducedMotion = reducedMotionQuery.matches
    const onReducedMotion = () => {
      reducedMotion = reducedMotionQuery.matches
    }
    reducedMotionQuery.addEventListener('change', onReducedMotion)

    // --- Render loop --------------------------------------------------------
    const rawBands = [0, 0, 0, 0]
    let level = 0
    let kick = 0 // the light flares open for a moment as the orb wakes
    let swell = reducedMotionQuery.matches ? 1 : 0.72 // it arrives like a drop: small, then full
    let swellSpeed = 0
    let energy = 0
    let clock = Math.random() * 100
    let last = performance.now()
    let frame = 0
    let running = false
    let visible = true
    let previousState = props.current.state

    const readAudio = (): { level: number; bands?: ArrayLike<number> } => {
      const p = props.current
      const frameData = p.getAudioFrame?.()
      if (frameData) return frameData
      const push = pushed.current
      if (push && performance.now() - push.at < 500) return push
      return { level: p.audioLevel, bands: p.frequencyBands }
    }

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const p = props.current

      let target: number
      let energyTarget = 0
      let bandsSource: ArrayLike<number> | undefined
      if (p.state === 'idle') {
        // A slow breath, so it is never quite still.
        target = 0.03 + 0.03 * Math.sin(clock * 0.8)
      } else if (p.state === 'thinking') {
        target = 0
      } else {
        const audio = readAudio()
        target = clamp01(audio.level)
        bandsSource = audio.bands
        energyTarget = p.state === 'speaking' ? target : target * 0.35
        // Quiet speech should still open the ribbons; the louder half adds the rest.
        target = Math.max(Math.pow(target, 0.72), 0.05)
      }
      if (reducedMotion) target = Math.min(target, 0.3)

      // Attack/release smoothing (frame-rate independent).
      const attack = 1 - Math.exp(-dt * 16)
      const release = 1 - Math.exp(-dt * 4)
      level += (target - level) * (target > level ? attack : release)
      energy += (energyTarget - energy) * (energyTarget > energy ? attack : release)
      toBands(bandsSource, rawBands)
      const b = uniforms.uBands.value
      b.set(
        b.x + (rawBands[0] - b.x) * (rawBands[0] > b.x ? attack : release),
        b.y + (rawBands[1] - b.y) * (rawBands[1] > b.y ? attack : release),
        b.z + (rawBands[2] - b.z) * (rawBands[2] > b.z ? attack : release),
        b.w + (rawBands[3] - b.w) * (rawBands[3] > b.w ? attack : release),
      )

      const active = p.state === 'listening' || p.state === 'speaking'
      const wasActive = previousState === 'listening' || previousState === 'speaking'
      if (active && !wasActive && !reducedMotion) kick = 0.55
      previousState = p.state
      kick *= Math.exp(-dt * 2.6)

      const ease = (rate: number) => 1 - Math.exp(-dt * rate)
      uniforms.uThinking.value += ((p.state === 'thinking' ? 1 : 0) - uniforms.uThinking.value) * ease(p.state === 'thinking' ? 4.5 : 7)
      uniforms.uSpin.value += dt * (reducedMotion ? -1 : -4.2)
      uniforms.uIntro.value = reducedMotion ? 1 : Math.min(1, uniforms.uIntro.value + dt / 0.9)

      // A spring sets the size: it lands with a little give, swells with the voice and draws in to think.
      const size = p.state === 'thinking' ? 0.84 : active && !reducedMotion ? 1 + 0.05 * level + 0.012 * Math.sin(clock * 2.2) : 1
      if (reducedMotion) {
        swell = size
      } else {
        swellSpeed += ((size - swell) * 190 - swellSpeed * 17) * dt
        swell += swellSpeed * dt
      }
      uniforms.uRadius.value = SPHERE_RADIUS * Math.min(1.12, swell)

      // Slow in silence; a louder voice moves the ribbons faster.
      const base = p.state === 'idle' ? 0.7 : p.state === 'thinking' ? 0.8 : 1.1 + level * 1.7
      const tempo = base * (reducedMotion ? 0.25 : 1)
      clock += dt * tempo
      uniforms.uTime.value = clock
      uniforms.uLevel.value = Math.min(1, level + kick * (1 - level))
      uniforms.uEnergy.value = energy
      uniforms.uGlow.value = Math.max(0, p.glowIntensity)
      uniforms.uDark.value += (darkTarget.current - uniforms.uDark.value) * (1 - Math.exp(-dt * 5))

      renderer.render(scene, camera)
      frame = requestAnimationFrame(render)
    }

    const start = () => {
      if (running || !visible || document.hidden) return
      running = true
      last = performance.now()
      frame = requestAnimationFrame(render)
    }
    const stop = () => {
      running = false
      cancelAnimationFrame(frame)
    }

    // Pause when off screen or in a background tab.
    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      if (visible) start()
      else stop()
    })
    intersection.observe(container)
    const onVisibility = () => (document.hidden ? stop() : start())
    document.addEventListener('visibilitychange', onVisibility)
    const onContextLost = (event: Event) => {
      event.preventDefault()
      stop()
    }
    const onContextRestored = () => start()
    canvas.addEventListener('webglcontextlost', onContextLost)
    canvas.addEventListener('webglcontextrestored', onContextRestored)
    start()

    return () => {
      refreshTheme.current = () => undefined
      stop()
      intersection.disconnect()
      resizeObserver.disconnect()
      themeObserver.disconnect()
      colorScheme.removeEventListener('change', updateTheme)
      reducedMotionQuery.removeEventListener('change', onReducedMotion)
      document.removeEventListener('visibilitychange', onVisibility)
      canvas.removeEventListener('webglcontextlost', onContextLost)
      canvas.removeEventListener('webglcontextrestored', onContextRestored)
      geometry.dispose()
      material.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      canvas.remove()
    }
  }, [])

  const dimension = typeof size === 'number' ? `${size}px` : size

  return (
    <div
      ref={containerRef}
      className={className}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      style={{
        position: 'relative',
        width: dimension,
        height: dimension,
        aspectRatio: '1 / 1',
        flexShrink: 0,
        isolation: 'isolate',
        ...style,
      }}
    >
      {fallback && (
        // Without WebGL: the same drop, standing still.
        <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', ...ORB_STILL }} />
      )}
    </div>
  )
})

export const SiriOrb = memo(SiriOrbImpl)
