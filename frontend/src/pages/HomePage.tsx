import { ArrowRightIcon } from '@phosphor-icons/react'
import { motion, useMotionValue, useReducedMotion, useScroll, useTransform, type Variants } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import confident from '@/assets/home/confident.webp'
import featureListen from '@/assets/home/feature-listen.webp'
import interviewPhoto from '@/assets/home/hero-interview.webp'
import interviewPhotoLarge from '@/assets/home/hero-interview-2400.webp'
import interviewPhotoSmall from '@/assets/home/hero-interview-800.webp'
import struggleCall from '@/assets/home/struggle-call.webp'
import struggleLaptop from '@/assets/home/struggle-laptop.webp'
import struggleWords from '@/assets/home/struggle-words.webp'
import { InterviewDemo, ListenDemo, ProgressDemo, TipDemo, TranscriptDemo } from '@/components/home/demos'
import { HeroDemo } from '@/components/home/HeroDemo'
import { DriftPhoto, EASE_OUT, FocusHeadline, Reveal, RevealGroup } from '@/components/home/motion'
import { VoiceField } from '@/components/home/VoiceField'
import { LogoMark } from '@/components/layout/Logo'
import { scrollToHash, SiteFooter } from '@/components/site/SiteFooter'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useSettings } from '@/store/settings'

// Arrow nudges toward where the button goes, only on devices that really hover.
const ARROW = 'transition-transform duration-200 ease-out [@media(hover:hover)_and_(pointer:fine)]:group-hover/button:translate-x-1'
const CTA = 'h-13 gap-2 px-7 text-[17px]'
const HEADER_HEIGHT = 56

const SECTIONS = [
  { id: 'features', label: 'Features' },
  { id: 'interview', label: 'Interviews' },
  { id: 'how', label: 'How it works' },
]

/** In-page links glide to their section, unless the visitor prefers reduced motion. */
function scrollToSection(event: React.MouseEvent<HTMLAnchorElement>) {
  const hash = event.currentTarget.getAttribute('href') ?? ''
  if (!scrollToHash(hash)) return
  event.preventDefault()
  history.replaceState(null, '', hash)
}

/** The section in the middle of the screen, for the bar's current link. */
function useCurrentSection() {
  const [current, setCurrent] = useState<string | null>(null)
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries)
          setCurrent((was) => (isIntersecting ? target.id : was === target.id ? null : was))
      },
      { rootMargin: '-50% 0px -50% 0px' },
    )
    for (const { id } of SECTIONS) {
      const section = document.getElementById(id)
      if (section) observer.observe(section)
    }
    return () => observer.disconnect()
  }, [])
  return current
}

function HomeHeader({ scrolled, overHero }: { scrolled: boolean; overHero: boolean }) {
  // Someone who already signed in or practised here goes straight back to the app.
  const returning = useSettings((s) => !!s.accountEmail)
  const current = useCurrentSection()
  return (
    <header data-scrolled={scrolled} className={cn('home-header fixed inset-x-0 top-0 z-30 text-foreground', overHero && 'dark')}>
      <div className="home-container flex h-14 items-center justify-between gap-3">
        <Link
          to="/"
          aria-label="Vocaly AI, home"
          className="flex items-center gap-2.5 rounded-sm text-[17px] font-semibold focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
        >
          <LogoMark />
          <span className="hidden sm:inline">Vocaly AI</span>
        </Link>
        <nav aria-label="Page" className="type-caption hidden items-center gap-8 text-muted-foreground md:flex">
          {SECTIONS.map(({ id, label }) => (
            <a key={id} href={`#${id}`} onClick={scrollToSection} aria-current={current === id ? 'location' : undefined} className="home-link">
              {label}
            </a>
          ))}
          <Link to="/help" className="home-link">
            Help
          </Link>
          <Link to="/about" className="home-link">
            About
          </Link>
        </nav>
        <div className="flex items-center gap-2">
          {returning ? (
            <Button asChild size="sm">
              <Link to="/practice">
                Open the app <ArrowRightIcon weight="bold" className={ARROW} />
              </Link>
            </Button>
          ) : (
            <>
              <Button asChild variant="ghost" size="sm">
                <Link to="/login">Sign in</Link>
              </Button>
              <Button asChild size="sm">
                <Link to="/signup">Start free</Link>
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  )
}

const HEADLINE = 'Speak English that people understand.'

/** The promise on the left, the product keeping it on the right, and one voice running behind both. */
function Hero({ ref }: { ref: React.RefObject<HTMLElement | null> }) {
  const reduce = !!useReducedMotion()
  // Shared by the demo, which sets them, and the voice field, which draws them.
  const clear = useMotionValue(0)
  const level = useMotionValue(0)
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] })
  const lift = useTransform(scrollYProgress, [0, 1], ['translateY(0px)', 'translateY(-90px)'])
  const sink = useTransform(scrollYProgress, [0, 1], ['translateY(0px)', 'translateY(140px)'])

  const word: Variants = reduce
    ? { hidden: { opacity: 0 }, shown: { opacity: 1, transition: { duration: 0.4 } } }
    : {
        hidden: { transform: 'translateY(105%)' },
        shown: { transform: 'translateY(0%)', transition: { duration: 1, ease: EASE_OUT } },
      }
  const block: Variants = {
    hidden: { opacity: 0, transform: reduce ? 'none' : 'translateY(20px)' },
    shown: { opacity: 1, transform: reduce ? 'none' : 'translateY(0px)', transition: { duration: 0.8, ease: EASE_OUT } },
  }

  return (
    <section ref={ref} aria-labelledby="hero-title" className="dark relative isolate overflow-hidden bg-black text-white">
      <motion.div style={reduce ? undefined : { transform: sink }} className="absolute inset-0 -z-10">
        <VoiceField clear={clear} level={level} still={reduce} className="absolute inset-0" />
      </motion.div>
      {/* The field settles into the page below instead of being cut off by it. */}
      <div aria-hidden className="absolute inset-x-0 bottom-0 -z-10 h-56 bg-gradient-to-t from-black to-transparent" />
      <motion.div
        initial="hidden"
        animate="shown"
        transition={{ delayChildren: 0.1, staggerChildren: 0.07 }}
        className="home-grid min-h-[100svh] content-center items-center gap-y-12 pt-28 pb-16 lg:pt-24"
      >
        <div className="col-span-full lg:col-span-7">
          <h1 id="hero-title" aria-label={HEADLINE} className="type-hero">
            {HEADLINE.split(' ').map((text, i) => (
              <span key={i} aria-hidden>
                <span className="hero-word">
                  <motion.span variants={word} className="inline-block">
                    {text}
                  </motion.span>
                </span>{' '}
              </span>
            ))}
          </h1>
          <motion.p variants={block} className="type-lead mt-7 max-w-xl text-pretty text-white/80">
            The coach listens to every sound you say, shows you what a listener hears, and trains you until it comes out right. For job
            interviews, IELTS, calls and presentations.
          </motion.p>
          <motion.div variants={block} className="mt-9 flex flex-wrap items-center gap-x-7 gap-y-4">
            <Button asChild size="lg" className={CTA}>
              <Link to="/signup">
                Start free <ArrowRightIcon weight="bold" className={ARROW} />
              </Link>
            </Button>
            <a href="#how" onClick={scrollToSection} className="home-link home-link-underlined font-medium text-white">
              See how it works
            </a>
          </motion.div>
        </div>
        <motion.div variants={block} className="col-span-full md:col-span-8 md:col-start-3 lg:col-span-5 lg:col-start-8">
          <motion.div style={reduce ? undefined : { transform: lift }}>
            <HeroDemo clear={clear} level={level} still={reduce} />
          </motion.div>
        </motion.div>
      </motion.div>
    </section>
  )
}

function Struggle({ src, alt, quote, note, className, imgClassName }: (typeof STRUGGLES)[number]) {
  return (
    <Reveal photo className={cn('relative', className)}>
      <figure className="group relative size-full overflow-hidden rounded-[28px]">
        {/* Black and white: the accent is the only colour that asks for anything here. */}
        <DriftPhoto src={src} alt={alt} className="size-full" imgClassName={cn('grayscale', imgClassName)} />
        <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/50 to-transparent p-6 pt-28 text-white md:p-8 md:pt-32">
          <div className="type-heading text-balance">{quote}</div>
          <div className="mt-1 text-white/80">{note}</div>
        </figcaption>
      </figure>
    </Reveal>
  )
}

const STRUGGLES = [
  {
    src: struggleCall,
    alt: 'A worried woman listening on a phone call',
    quote: 'The call you keep putting off.',
    note: 'In case they don’t understand you.',
    className: 'col-span-full aspect-[4/5] md:col-span-5 md:row-span-2 md:aspect-auto md:h-full',
    imgClassName: 'object-[50%_30%]',
  },
  {
    src: struggleLaptop,
    alt: 'A man at his laptop holding his head in frustration',
    quote: '“Sorry, could you say that again?”',
    note: 'On every call.',
    className: 'col-span-full aspect-[4/3] md:col-span-7 md:aspect-[16/10]',
    imgClassName: 'object-[50%_35%]',
  },
  {
    src: struggleWords,
    alt: 'A young man with his hand over his face, lost for words',
    quote: 'You know the answer.',
    note: 'The words come out wrong.',
    className: 'col-span-full aspect-[4/3] md:col-span-7 md:aspect-[16/10]',
    imgClassName: 'object-[50%_30%]',
  },
]

/** The interview photo opens to the full width of the screen as it arrives. */
function InterviewScene() {
  const ref = useRef<HTMLDivElement>(null)
  const reduce = useReducedMotion()
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 0.95', 'start 0.1'] })
  const clipPath = useTransform(scrollYProgress, [0, 1], ['inset(9% 7% 9% 7% round 28px)', 'inset(0% 0% 0% 0% round 0px)'])
  const transform = useTransform(scrollYProgress, [0, 1], ['scale(1.18)', 'scale(1)'])
  return (
    <motion.div
      ref={ref}
      style={reduce ? undefined : { clipPath }}
      className="dark relative isolate flex h-[100svh] min-h-[560px] flex-col justify-end overflow-hidden bg-black text-white"
    >
      {/* Mirrored so the speaker sits on the right and the words sit beside him, never on his face. */}
      <div className="absolute inset-0 -z-10 -scale-x-100">
        <motion.img
          src={interviewPhoto}
          srcSet={`${interviewPhotoSmall} 800w, ${interviewPhoto} 1600w, ${interviewPhotoLarge} 2400w`}
          sizes="100vw"
          width={2400}
          height={1654}
          alt="A young man in a job interview, hands clasped, listening carefully to the interviewer"
          loading="lazy"
          decoding="async"
          style={reduce ? undefined : { transform }}
          className="size-full object-cover object-[38%_30%]"
        />
      </div>
      <div
        aria-hidden
        className="absolute inset-0 -z-10 bg-[linear-gradient(to_top,rgb(0_0_0/0.9)_0%,rgb(0_0_0/0.55)_38%,rgb(0_0_0/0)_70%)]"
      />
      <div className="home-grid pb-[14svh]">
        <h2 className="type-display col-span-full text-balance max-md:px-5 md:col-span-9 lg:col-span-8">Rehearse the interview before it’s real.</h2>
      </div>
    </motion.div>
  )
}

const STEPS = [
  { title: 'Speak.', text: 'A sentence, an interview question or an everyday situation. Just talk, the way you would.' },
  { title: 'See what a listener hears.', text: 'Every word and sound is checked, and the coach picks the one thing worth changing first.' },
  { title: 'Practise the fix.', text: 'Drills, listening practice and a short guided session on the sound that matters most.' },
]

function Step({ title, text }: (typeof STEPS)[number]) {
  const ref = useRef<HTMLLIElement>(null)
  const reduce = useReducedMotion()
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 0.85', 'start 0.55'] })
  const opacity = useTransform(scrollYProgress, [0, 1], [0.3, 1])
  return (
    <motion.li ref={ref} style={reduce ? undefined : { opacity }}>
      <h3 className="type-subtitle">{title}</h3>
      <p className="type-lead mt-3 max-w-lg text-muted-foreground">{text}</p>
    </motion.li>
  )
}

/** Three steps on a line that fills as you read down them. */
function Steps() {
  const ref = useRef<HTMLOListElement>(null)
  const reduce = useReducedMotion()
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 0.6', 'end 0.6'] })
  const transform = useTransform(scrollYProgress, (p) => `scaleY(${p})`)
  return (
    <div className="relative col-span-full pl-8 md:col-span-7 md:col-start-6 md:pl-12">
      <div aria-hidden className="absolute inset-y-1 left-0 w-0.5 overflow-hidden rounded-full bg-fill-strong">
        <motion.div style={reduce ? undefined : { transform }} className="size-full origin-top bg-primary" />
      </div>
      <ol ref={ref} className="space-y-16 md:space-y-28">
        {STEPS.map((step) => (
          <Step key={step.title} {...step} />
        ))}
      </ol>
    </div>
  )
}

/** The public home page: who it is for, what it does (shown, not described), and how to start. */
export default function HomePage() {
  const topRef = useRef<HTMLDivElement>(null)
  const heroRef = useRef<HTMLElement>(null)
  const [scrolled, setScrolled] = useState(false)
  // While the bar sits over the hero it uses the dark palette, whatever the app theme.
  const [overHero, setOverHero] = useState(true)
  // Arriving from another page at a section (/#features): open there.
  const { hash } = useLocation()
  useEffect(() => {
    if (hash) requestAnimationFrame(() => scrollToHash(hash, false))
  }, [hash])
  // Observers instead of a scroll listener: nothing runs on scroll frames, and no layout is read.
  useEffect(() => {
    const top = topRef.current
    const hero = heroRef.current
    if (!top || !hero) return
    const topObserver = new IntersectionObserver(([entry]) => setScrolled(!entry.isIntersecting))
    const heroObserver = new IntersectionObserver(([entry]) => setOverHero(entry.isIntersecting), {
      rootMargin: `-${HEADER_HEIGHT}px 0px 0px 0px`,
    })
    topObserver.observe(top)
    heroObserver.observe(hero)
    return () => {
      topObserver.disconnect()
      heroObserver.disconnect()
    }
  }, [])

  return (
    <div className="home type-body relative min-h-dvh overflow-x-clip bg-background">
      <div ref={topRef} aria-hidden className="pointer-events-none absolute top-0 left-0 h-2 w-px" />
      <HomeHeader scrolled={scrolled} overHero={overHero} />

      <main className="relative">
        <Hero ref={heroRef} />

        {/* The problem, told through people. */}
        <section id="why" className="home-section scroll-mt-16">
          <div className="home-grid gap-y-6">
            <FocusHeadline
              text="Knowing English isn’t the same as being understood."
              className="type-display col-span-full text-balance lg:col-span-10"
            />
            <RevealGroup className="col-span-full md:col-span-7 md:col-start-6">
              <Reveal>
                <p className="type-lead text-pretty text-muted-foreground">
                  Most learners don’t need more grammar. They need to know which sounds get in the way, and to hear the difference
                  themselves.
                </p>
              </Reveal>
            </RevealGroup>
          </div>
          <RevealGroup stagger={0.12} className="home-grid mt-14 gap-y-4 md:mt-20 md:gap-y-6">
            {STRUGGLES.map((s) => (
              <Struggle key={s.quote} {...s} />
            ))}
          </RevealGroup>
        </section>

        {/* The product, shown rather than described: one sentence at full size, two supporting points under it. */}
        <section id="features" className="home-section">
          <RevealGroup className="home-grid gap-y-6">
            <Reveal className="col-span-full lg:col-span-9">
              <h2 className="type-display text-balance">See exactly what a listener hears.</h2>
            </Reveal>
            <Reveal className="col-span-full md:col-span-8 lg:col-span-7">
              <p className="type-lead text-pretty text-muted-foreground">
                All 41 English sounds are checked in every word, with scores tuned on 5,000 recordings rated by experts. When the coach is
                sure, it says Fix this. When it isn’t, it says so.
              </p>
            </Reveal>
            <Reveal className="surface col-span-full mt-6 p-6 sm:p-10 md:mt-10 lg:p-14">
              <TranscriptDemo />
            </Reveal>
          </RevealGroup>

          <div className="home-grid mt-4 gap-y-4 md:mt-6">
            <div className="surface col-span-full p-6 sm:p-10 md:col-span-7">
              <h3 className="type-heading">Hear how far you’ve come.</h3>
              <p className="mt-2 mb-10 max-w-md text-pretty text-muted-foreground">
                Record five sentences now and again in a few weeks, then play them side by side.
              </p>
              <ProgressDemo />
            </div>
            <RevealGroup className="surface col-span-full flex flex-col justify-between p-6 sm:p-10 md:col-span-5">
              <Reveal>
                <h3 className="type-heading">In your language.</h3>
                <p className="mt-2 mb-10 text-pretty text-muted-foreground">
                  Sounds that are hard for your first language come first, with tips in Hindi or Urdu.
                </p>
              </Reveal>
              <Reveal>
                <TipDemo />
              </Reveal>
            </RevealGroup>
          </div>
        </section>

        {/* Interview practice, in depth. */}
        <section id="interview">
          <InterviewScene />
          <RevealGroup className="home-grid gap-y-12 pt-16 md:pt-28">
            <Reveal className="col-span-full md:col-span-5">
              <p className="type-lead text-pretty text-muted-foreground">
                A full interview, an HR round, tough questions, a phone screen, a university admission or a student visa interview, for your
                role and experience. The interviewer asks every question aloud and follows up like a real one. Then feedback on what you said
                and how you said it.
              </p>
            </Reveal>
            <Reveal className="col-span-full md:col-span-6 md:col-start-7">
              <InterviewDemo />
            </Reveal>
          </RevealGroup>
        </section>

        {/* Listening, in depth. */}
        <section className="home-section pb-0!">
          <RevealGroup className="home-grid items-center gap-y-10">
            <Reveal photo className="col-span-full md:col-span-7">
              <DriftPhoto
                src={featureListen}
                alt="A man wearing headphones concentrating on his laptop"
                className="aspect-[4/3] rounded-[28px] lg:aspect-[7/6]"
              />
            </Reveal>
            <div className="col-span-full md:col-span-5 lg:col-span-4 lg:col-start-9">
              <Reveal>
                <h2 className="type-subtitle text-balance">Hear the difference first. Then say it.</h2>
              </Reveal>
              <Reveal>
                <p className="mt-4 mb-8 text-pretty text-muted-foreground">
                  It’s hard to say a sound you can’t hear. Short drills play pairs like “think” and “sink” in nine voices, American and
                  British, so your ear is ready for real people, not one recording.
                </p>
              </Reveal>
              <Reveal>
                <ListenDemo />
              </Reveal>
            </div>
          </RevealGroup>
        </section>

        {/* How it works. */}
        <section id="how" className="home-section">
          <div className="home-grid gap-y-12">
            <div className="col-span-full md:col-span-4">
              <h2 className="type-title text-balance md:sticky md:top-28">A few minutes a day.</h2>
            </div>
            <Steps />
          </div>
        </section>

        {/* Closing: a full-width moment. */}
        <section className="home-container pb-24 md:pb-32">
          <div className="dark relative isolate overflow-hidden rounded-[28px] bg-black text-white">
            <DriftPhoto
              src={confident}
              alt="A young woman answering an interview question with confidence"
              className="aspect-[1/2] sm:aspect-square lg:aspect-[16/9]"
              imgClassName="max-sm:object-[18%_50%]"
            />
            <RevealGroup className="absolute inset-0 flex flex-col justify-end bg-[linear-gradient(to_top,rgb(0_0_0/0.94)_0%,rgb(0_0_0/0.7)_40%,rgb(0_0_0/0)_80%)] p-6 pb-10 sm:p-12 lg:p-16">
              <Reveal>
                <h2 className="type-display max-w-4xl text-balance">Walk in ready to be understood.</h2>
              </Reveal>
              <Reveal>
                <p className="type-lead mt-4 max-w-2xl text-pretty text-white/80">
                  Start with a two-minute check-up. The coach finds your trouble sounds and builds your practice around them.
                </p>
              </Reveal>
              <Reveal className="mt-8 flex flex-wrap items-center gap-x-7 gap-y-4">
                <Button asChild size="lg" className={CTA}>
                  <Link to="/signup">
                    Create a free account <ArrowRightIcon weight="bold" className={ARROW} />
                  </Link>
                </Button>
                <Link to="/login" className="home-link home-link-underlined font-medium text-white">
                  Sign in
                </Link>
              </Reveal>
            </RevealGroup>
          </div>
        </section>

        <SiteFooter wide />
      </main>
    </div>
  )
}
