import type { MotionValue } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { fragmentShader, vertexShader } from './voiceThreads'

const UNIFORMS = [
  'uSize', 'uPx', 'uTime', 'uClear', 'uLevel', 'uIntro', 'uSpan', 'uCount', 'uCenter', 'uScale', 'uQuiet', 'uPointer', 'uPluck',
] as const

function compile(gl: WebGL2RenderingContext): WebGLProgram | null {
  const program = gl.createProgram()
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertexShader],
    [gl.FRAGMENT_SHADER, fragmentShader],
  ] as const) {
    const shader = gl.createShader(type)
    if (!shader) return null
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program
  if (!gl.isContextLost()) console.error('Voice field:', gl.getProgramInfoLog(program))
  gl.deleteProgram(program)
  return null
}

/** Where the sheet runs, by screen shape. Stacked (phone, tablet) it flows behind the demo; beside it, behind both. */
function layoutFor(width: number, height: number) {
  const stacked = width < 1024
  return {
    center: stacked ? -0.36 : -0.02,
    scale: stacked ? 0.42 : 0.92,
    span: stacked ? 1.1 : Math.min(2, Math.max(1.2, width / height)),
    quiet: stacked ? 0 : 0.88,
    threads: width < 768 ? 80 : 150,
    segments: width < 768 ? 130 : 220,
  }
}

/**
 * The home page's WebGL hero. Plain WebGL 2 rather than three.js: it is one draw call, and first-time visitors
 * would otherwise wait for the whole library. It stops when off screen or in a background tab, holds a still
 * frame when the visitor prefers reduced motion, and leaves a soft light behind when there is no WebGL.
 */
export function VoiceField({
  clear,
  level,
  still,
  className,
}: {
  clear: MotionValue<number>
  level: MotionValue<number>
  still: boolean
  className?: string
}) {
  const hostRef = useRef<HTMLDivElement>(null)
  // A lost graphics context is rebuilt from scratch.
  const [generation, setGeneration] = useState(0)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const canvas = document.createElement('canvas')
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false })
    const program = gl && compile(gl)
    if (!gl || !program) return
    canvas.className = 'absolute inset-0 size-full'
    host.append(canvas)

    const at = Object.fromEntries(UNIFORMS.map((name) => [name, gl.getUniformLocation(program, name)])) as Record<
      (typeof UNIFORMS)[number],
      WebGLUniformLocation | null
    >
    const buffer = gl.createBuffer()
    gl.useProgram(program)
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)

    let layout = layoutFor(1, 1)
    let segments = 0
    let time = 7.2
    let intro = still ? 1 : 0
    let loud = 0
    let last = 0
    let frame = 0
    let visible = false
    let pluck = 0
    let pull = 0
    const pointer = { x: 0, y: 0, toX: 0, toY: 0, seen: false }

    const draw = () => {
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.uniform1f(at.uTime, time)
      gl.uniform1f(at.uClear, clear.get())
      gl.uniform1f(at.uLevel, loud)
      gl.uniform1f(at.uIntro, 1 - (1 - intro) ** 3)
      gl.uniform2f(at.uPointer, pointer.x, pointer.y)
      gl.uniform1f(at.uPluck, pluck)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (segments + 1) * 2, layout.threads + 2)
    }

    const resize = () => {
      const w = host.clientWidth
      const h = host.clientHeight
      if (!w || !h) return
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      layout = layoutFor(w, h)
      if (layout.segments !== segments) {
        segments = layout.segments
        const points = new Float32Array((segments + 1) * 4)
        for (let i = 0; i <= segments; i++) {
          const x = (i / segments) * 2 - 1
          points.set([x, -1, x, 1], i * 4)
        }
        gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW)
      }
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.uniform2f(at.uSize, canvas.width, canvas.height)
      gl.uniform1f(at.uPx, dpr)
      gl.uniform1f(at.uSpan, layout.span)
      gl.uniform1f(at.uCount, layout.threads)
      gl.uniform1f(at.uCenter, layout.center)
      gl.uniform1f(at.uScale, layout.scale)
      gl.uniform1f(at.uQuiet, layout.quiet)
      draw()
    }

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      time += dt
      intro = Math.min(1, intro + dt / 1.6)
      loud += (level.get() - loud) * (1 - Math.exp(-dt * 7))
      // Follows the pointer closely, and lets go slowly.
      const follow = 1 - Math.exp(-dt * 14)
      pointer.x += (pointer.toX - pointer.x) * follow
      pointer.y += (pointer.toY - pointer.y) * follow
      pull *= Math.exp(-dt * 1.6)
      pluck += (pull - pluck) * (1 - Math.exp(-dt * 9))
      draw()
      frame = requestAnimationFrame(tick)
    }
    const stop = () => {
      cancelAnimationFrame(frame)
      frame = 0
    }
    const start = () => {
      if (still || frame || !visible || document.hidden || gl.isContextLost()) return
      last = performance.now()
      frame = requestAnimationFrame(tick)
    }

    const onPointer = (event: PointerEvent) => {
      if (event.pointerType === 'touch' || !visible) return
      const box = host.getBoundingClientRect()
      pointer.toX = ((event.clientX - box.left) / box.width) * 2 - 1
      pointer.toY = 1 - ((event.clientY - box.top) / box.height) * 2
      if (!pointer.seen) {
        pointer.x = pointer.toX
        pointer.y = pointer.toY
        pointer.seen = true
      }
      pull = 1
    }
    const onVisibility = () => (document.hidden ? stop() : start())
    const onLost = (event: Event) => {
      event.preventDefault()
      stop()
    }
    const onRestored = () => setGeneration((n) => n + 1)

    const sizes = new ResizeObserver(resize)
    sizes.observe(host)
    const sight = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      if (visible) start()
      else stop()
    })
    sight.observe(host)
    // A still picture is redrawn only when the demo changes it.
    const unsubscribe = still ? clear.on('change', draw) : undefined
    document.addEventListener('visibilitychange', onVisibility)
    if (!still) window.addEventListener('pointermove', onPointer, { passive: true })
    canvas.addEventListener('webglcontextlost', onLost)
    canvas.addEventListener('webglcontextrestored', onRestored)
    resize()

    return () => {
      stop()
      unsubscribe?.()
      sizes.disconnect()
      sight.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pointermove', onPointer)
      canvas.removeEventListener('webglcontextlost', onLost)
      canvas.removeEventListener('webglcontextrestored', onRestored)
      gl.deleteBuffer(buffer)
      gl.deleteProgram(program)
      gl.getExtension('WEBGL_lose_context')?.loseContext()
      canvas.remove()
    }
  }, [clear, level, still, generation])

  return (
    <div
      ref={hostRef}
      aria-hidden
      className={cn(
        'pointer-events-none overflow-hidden bg-[radial-gradient(60%_70%_at_74%_52%,rgb(0_80_190/0.34),transparent)] max-lg:bg-[radial-gradient(90%_45%_at_50%_70%,rgb(0_80_190/0.34),transparent)]',
        className,
      )}
    />
  )
}
