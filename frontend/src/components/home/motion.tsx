import { motion, useReducedMotion, useScroll, useTransform, type MotionValue, type Variants } from 'motion/react'
import { useRef, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

// Strong ease-out: starts fast so the page feels responsive, settles without overshoot.
export const EASE_OUT = [0.23, 1, 0.32, 1] as const

const RISE: Variants = {
  hidden: { opacity: 0, transform: 'translateY(24px)' },
  shown: { opacity: 1, transform: 'translateY(0px)', transition: { duration: 0.8, ease: EASE_OUT } },
}
const FADE: Variants = {
  hidden: { opacity: 0 },
  shown: { opacity: 1, transition: { duration: 0.4, ease: 'easeOut' } },
}
/** Photos open upward from their lower edge instead of rising like text does. */
const UNVEIL: Variants = {
  hidden: { clipPath: 'inset(35% 0% 0% 0% round 28px)', opacity: 0 },
  shown: { clipPath: 'inset(0% 0% 0% 0% round 28px)', opacity: 1, transition: { duration: 1.1, ease: EASE_OUT } },
}

/** Its <Reveal> children come in one after another, once, when the group scrolls into view. */
export function RevealGroup({ children, className, stagger = 0.08 }: { children: ReactNode; className?: string; stagger?: number }) {
  return (
    <motion.div
      className={className}
      initial="hidden"
      whileInView="shown"
      viewport={{ once: true, margin: '0px 0px -15% 0px' }}
      transition={{ staggerChildren: stagger }}
    >
      {children}
    </motion.div>
  )
}

export function Reveal({ children, className, photo = false }: { children: ReactNode; className?: string; photo?: boolean }) {
  const reduce = useReducedMotion()
  return (
    <motion.div className={className} variants={reduce ? FADE : photo ? UNVEIL : RISE}>
      {children}
    </motion.div>
  )
}

function FocusWord({ word, progress, from, to }: { word: string; progress: MotionValue<number>; from: number; to: number }) {
  const opacity = useTransform(progress, [from, to], [0.22, 1])
  const filter = useTransform(progress, [from, to], ['blur(7px)', 'blur(0px)'])
  return <motion.span style={{ opacity, filter }}>{word}</motion.span>
}

/** A headline that comes into focus word by word with the scroll: unclear first, then understood. */
export function FocusHeadline({ text, className }: { text: string; className?: string }) {
  const ref = useRef<HTMLHeadingElement>(null)
  const reduce = useReducedMotion()
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 0.92', 'end 0.55'] })
  const words = text.split(' ')
  return (
    <h2 ref={ref} className={className}>
      {reduce
        ? text
        : words.map((word, i) => {
            const from = (i / words.length) * 0.75
            return (
              <span key={i}>
                <FocusWord word={word} progress={scrollYProgress} from={from} to={from + 0.25} />
                {i < words.length - 1 && ' '}
              </span>
            )
          })}
    </h2>
  )
}

/** A photo that drifts a little slower than the page. The wrapper sets the size. */
export function DriftPhoto({ src, alt, className, imgClassName }: { src: string; alt: string; className?: string; imgClassName?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const reduce = useReducedMotion()
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] })
  const transform = useTransform(scrollYProgress, [0, 1], ['scale(1.14) translateY(-5%)', 'scale(1.14) translateY(5%)'])
  return (
    <div ref={ref} className={cn('overflow-hidden bg-fill', className)}>
      <motion.img
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        style={reduce ? undefined : { transform }}
        className={cn('size-full object-cover', imgClassName)}
      />
    </div>
  )
}
