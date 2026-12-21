import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { LETTER } from './letter'
import { detectPerf, type PerfProfile } from './perf'
import EyesIntro from './EyesIntro'
import { ParticleLayer } from './particles'
import { releaseTulip } from './prefetch'
import './romantic.css'
import TulipPick from './TulipPick'

/**
 * ❤️ TEMPORARY ROMANTIC EXPERIENCE (isolated; see ROLLBACK.md)
 * Stage order: eyes (6-second ASCII intro, then it fades away) → tulips (video, pick one, it opens, tap to burst)
 * → letter → back to the chat.
 * The chat itself is already unlocked underneath; finishing simply fades this layer away.
 */
type Stage = 'eyes' | 'tulips' | 'letter'

export default function RomanticExperience({ onFinish }: { onFinish: () => void }) {
  const perf = useMemo(detectPerf, [])
  // the eyes intro is skipped for people who asked their device for reduced motion
  const first: Stage = perf.reducedMotion ? 'tulips' : 'eyes'
  const [stage, setStage] = useState<Stage>(first)
  const [leaving, setLeaving] = useState<Stage | null>(null)
  const [closing, setClosing] = useState(false)
  const [paused, setPaused] = useState(false)
  const stageRef = useRef<Stage>(first)
  const fxCanvas = useRef<HTMLCanvasElement>(null)
  const layer = useRef<ParticleLayer | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!fxCanvas.current) return
    layer.current = new ParticleLayer(fxCanvas.current, perf)
    const onVis = () => setPaused(document.hidden)
    document.addEventListener('visibilitychange', onVis)
    return () => {
      document.removeEventListener('visibilitychange', onVis)
      layer.current?.destroy()
      layer.current = null
      releaseTulip()
    }
  }, [perf])

  const go = useCallback((next: Stage) => {
    setLeaving(stageRef.current)
    stageRef.current = next
    setStage(next)
    window.setTimeout(() => setLeaving((l) => (l && l !== stageRef.current ? null : l)), 1100)
  }, [])

  const finish = useCallback(() => {
    setClosing(true)
    window.setTimeout(onFinish, 700)
  }, [onFinish])

  const show = (s: Stage) => stage === s || leaving === s
  const cls = (s: Stage) => `rx-stage rx-s-${s} ${stage === s ? 'is-active' : 'is-leaving'}`

  return (
    <div
      ref={rootRef}
      className={`rx-root rx-at-${stage} ${paused ? 'rx-paused' : ''} ${closing ? 'is-closing' : ''} ${perf.reducedMotion ? 'rx-reduced' : ''}`}
      data-rx-tier={perf.tier}
      role="presentation"
    >
      <div className="rx-bg" aria-hidden="true" />
      <div className="rx-bg-glow" aria-hidden="true" />
      {show('eyes') && (
        <section className={cls('eyes')}>
          <EyesIntro onDone={() => go('tulips')} />
        </section>
      )}
      {show('tulips') && (
        <section className={cls('tulips')}>
          <TulipPick perf={perf} layer={layer} onDone={() => go('letter')} />
        </section>
      )}
      {show('letter') && (
        <section className={cls('letter')}>
          <LetterStage perf={perf} layer={layer} onFinish={finish} />
        </section>
      )}
      <canvas ref={fxCanvas} className="rx-fx" aria-hidden="true" />
    </div>
  )
}

/* ───────────────────────── Stage 5 — the letter ───────────────────────── */

interface Tok {
  t: string
  i: number
}
type Block = { kind: 'greet' | 'p' | 'close' | 'sign'; toks: (Tok | 'br')[] }

function buildBlocks() {
  const raw: { kind: Block['kind']; text: string }[] = [
    { kind: 'greet', text: LETTER.greeting },
    ...LETTER.paragraphs.map((text) => ({ kind: 'p' as const, text })),
    { kind: 'close', text: LETTER.closing },
    { kind: 'sign', text: LETTER.signature },
  ]
  const total = raw.reduce((n, b) => n + (b.text.trim() ? b.text.trim().split(/\s+/).length : 0), 0)
  const size = Math.max(1, Math.ceil(total / 300))
  let i = 0
  const blocks: Block[] = []
  for (const b of raw) {
    if (!b.text.trim()) continue
    const toks: (Tok | 'br')[] = []
    b.text.split('\n').forEach((line, li) => {
      if (li > 0) toks.push('br')
      const w = line.trim().split(/\s+/).filter(Boolean)
      for (let k = 0; k < w.length; k += size) toks.push({ t: w.slice(k, k + size).join(' '), i: i++ })
    })
    i += 5 // a breath between paragraphs
    blocks.push({ kind: b.kind, toks })
  }
  const step = Math.max(14, Math.min(55, 6500 / Math.max(1, i)))
  return { blocks, units: i, step, fade: size > 1 }
}

type Phase = 'in' | 'seal' | 'open' | 'rise' | 'unfold' | 'write' | 'done'

function LetterStage({ perf, layer, onFinish }: { perf: PerfProfile; layer: { current: ParticleLayer | null }; onFinish: () => void }) {
  const data = useMemo(buildBlocks, [])
  const [phase, setPhase] = useState<Phase>(perf.reducedMotion ? 'write' : 'in')
  const [instant, setInstant] = useState(false)
  const envRef = useRef<HTMLDivElement>(null)
  const miniRef = useRef<HTMLDivElement>(null)
  const paperRef = useRef<HTMLDivElement>(null)
  const timers = useRef<number[]>([])
  const anim = useRef<Animation | null>(null)

  const at = (ms: number, fn: () => void) => void timers.current.push(window.setTimeout(fn, ms))

  useEffect(() => {
    layer.current?.setAmbient(perf.reducedMotion ? 0 : 1)
    if (!perf.reducedMotion) {
      at(700, () => setPhase('seal'))
      at(1600, () => setPhase('open'))
      at(2500, () => setPhase('rise'))
      at(3400, () => setPhase('unfold'))
    }
    return () => {
      timers.current.forEach(clearTimeout)
      anim.current?.cancel()
      layer.current?.setAmbient(0)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // unfold: grow the real paper out of the little letter that rose from the envelope
  useEffect(() => {
    if (phase !== 'unfold') return
    const paper = paperRef.current!
    const mini = miniRef.current!
    const m = mini.getBoundingClientRect()
    const p = paper.getBoundingClientRect()
    const a = paper.animate(
      [
        { transform: `translate(${m.left + m.width / 2 - (p.left + p.width / 2)}px,${m.top + m.height / 2 - (p.top + p.height / 2)}px) scale(${m.width / p.width},${m.height / p.height})` },
        { transform: 'none' },
      ],
      { duration: 1100, easing: 'cubic-bezier(.22,.8,.24,1)' },
    )
    anim.current = a
    paper.classList.add('is-on')
    mini.style.visibility = 'hidden'
    at(900, () => setPhase('write'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase])

  useEffect(() => {
    if (phase !== 'write') return
    const total = perf.reducedMotion ? 300 : data.units * data.step + 900
    const t = window.setTimeout(() => setPhase('done'), total)
    timers.current.push(t)
    return () => window.clearTimeout(t)
  }, [phase, data, perf.reducedMotion])

  // tap anywhere to skip ahead (intro → letter, or finish writing instantly)
  const skip = () => {
    if (phase === 'done') return
    if (phase === 'write') {
      if (!instant) {
        setInstant(true)
        at(500, () => setPhase('done'))
      }
      return
    }
    timers.current.forEach(clearTimeout)
    timers.current = []
    anim.current?.cancel()
    paperRef.current?.classList.add('is-on')
    if (miniRef.current) miniRef.current.style.visibility = 'hidden'
    setPhase('write')
  }

  const ready = phase === 'done'
  return (
    <div className={`rx-letter-stage rx-ph-${phase} ${instant ? 'rx-instant' : ''}`} onPointerDown={skip}>
      <div className="rx-light" aria-hidden="true" />
      <div className="rx-env" ref={envRef} aria-hidden="true">
        <div className="rx-env-back" />
        <div className="rx-mini" ref={miniRef} />
        <div className="rx-pk rx-pk-l" />
        <div className="rx-pk rx-pk-r" />
        <div className="rx-pk rx-pk-b" />
        <div className="rx-flap">
          <div className="rx-flap-f" />
          <div className="rx-flap-b" />
        </div>
        <div className="rx-seal">
          <svg viewBox="0 0 24 24" width="55%" height="55%">
            <path d="M12 20.5s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.8a4.3 4.3 0 0 1 7.5 2.7c0 5.4-7.5 10-7.5 10Z" fill="none" stroke="#ffe6c2" strokeWidth="1.6" strokeLinejoin="round" />
          </svg>
        </div>
      </div>

      <div className="rx-paper" ref={paperRef}>
        <div className="rx-creases" />
        <div className={`rx-scroll ${phase === 'write' || phase === 'done' ? 'is-writing' : ''} ${data.fade ? 'rx-fade' : ''}`} style={{ '--step': `${data.step}ms` } as CSSProperties}>
          <div className="rx-body">
            <svg className="rx-orn" viewBox="0 0 60 20" aria-hidden="true">
              <path d="M2 10h20M38 10h20" stroke="#b98a52" strokeWidth=".8" strokeLinecap="round" />
              <path d="M30 16s-8-4.8-8-9.4A4.2 4.2 0 0 1 30 4.4a4.2 4.2 0 0 1 8 2.2c0 4.6-8 9.4-8 9.4Z" fill="#c2365f" />
            </svg>
            {data.blocks.map((b, bi) => {
              const kids = b.toks.map((tk, k) =>
                tk === 'br' ? (
                  <br key={k} />
                ) : (
                  <span key={k}>
                    <span className="rx-w" style={{ '--i': tk.i } as CSSProperties}>
                      {tk.t}
                    </span>{' '}
                  </span>
                ),
              )
              if (b.kind === 'greet') return <h2 key={bi} className="rx-greet">{kids}</h2>
              if (b.kind === 'close') return <p key={bi} className="rx-closing">{kids}</p>
              if (b.kind === 'sign') return <p key={bi} className="rx-sign">{kids}</p>
              return <p key={bi} className="rx-p">{kids}</p>
            })}
          </div>
        </div>
      </div>

      <footer className={`rx-foot ${ready ? 'is-ready' : ''}`}>
        <button type="button" className="rx-go" onClick={onFinish} disabled={!ready} tabIndex={ready ? 0 : -1}>
          <span>Let’s go back to our little world ❤️</span>
        </button>
      </footer>
    </div>
  )
}
