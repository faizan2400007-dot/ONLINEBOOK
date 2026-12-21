import { Component, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { TULIP_POSTER_URL, TULIP_VIDEO_URL } from './config'
import { LETTER } from './letter'
import { detectPerf, type PerfProfile } from './perf'
import { ParticleLayer } from './particles'
import { getTulipUrl, releaseTulip } from './prefetch'
import { PALETTES, roseHeadSVG, roseInline, roseSpriteSVG, toDataUrl } from './rose'
import './romantic.css'

/**
 * ❤️ TEMPORARY ROMANTIC EXPERIENCE (isolated; see ROLLBACK.md)
 * Stage order: tulips (video) → roses (pick one) → petal (tap one) → letter → back to the chat.
 * The chat itself is already unlocked underneath; finishing simply fades this layer away.
 */
type Stage = 'tulips' | 'roses' | 'petal' | 'letter'

const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms))

export class RxBoundary extends Component<{ onCrash: () => void; children: ReactNode }, { bad: boolean }> {
  state = { bad: false }
  static getDerivedStateFromError() {
    return { bad: true }
  }
  componentDidCatch() {
    this.props.onCrash() // never trap her: on any failure, drop straight into the chat
  }
  render() {
    return this.state.bad ? null : this.props.children
  }
}

export default function RomanticExperience({ onFinish }: { onFinish: () => void }) {
  const perf = useMemo(detectPerf, [])
  const [stage, setStage] = useState<Stage>('tulips')
  const [leaving, setLeaving] = useState<Stage | null>(null)
  const [pal, setPal] = useState(0)
  const [closing, setClosing] = useState(false)
  const [paused, setPaused] = useState(false)
  const stageRef = useRef<Stage>('tulips')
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
      {show('tulips') && (
        <section className={cls('tulips')}>
          <TulipStage perf={perf} onDone={() => go('roses')} />
        </section>
      )}
      {show('roses') && (
        <section className={cls('roses')}>
          <RoseStage
            perf={perf}
            active={stage === 'roses'}
            onPick={(i) => {
              setPal(i)
              go('petal')
            }}
          />
        </section>
      )}
      {show('petal') && (
        <section className={cls('petal')}>
          <PetalStage pal={pal} active={stage === 'petal'} layer={layer} onDone={() => go('letter')} />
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

/* ───────────────────────── Stage 2 — tulips ───────────────────────── */

function TulipStage({ perf, onDone }: { perf: PerfProfile; onDone: () => void }) {
  const vref = useRef<HTMLVideoElement>(null)
  const [live, setLive] = useState(false)

  useEffect(() => {
    let done = false
    const finish = () => {
      if (!done) {
        done = true
        onDone()
      }
    }
    if (perf.reducedMotion) {
      const t = window.setTimeout(finish, 2200)
      return () => window.clearTimeout(t)
    }
    const v = vref.current!
    v.src = getTulipUrl() ?? TULIP_VIDEO_URL
    const onPlaying = () => setLive(true)
    const onVis = () => (document.hidden ? v.pause() : void v.play().catch(() => {}))
    v.addEventListener('playing', onPlaying)
    v.addEventListener('ended', finish)
    v.addEventListener('error', finish)
    document.addEventListener('visibilitychange', onVis)
    v.play().catch(finish)
    // never get stuck: if it hasn't started in 6s, or runs past 14s, move on
    const stuck = window.setTimeout(() => v.readyState < 3 && v.currentTime === 0 && finish(), 6000)
    const cap = window.setTimeout(finish, 14000)
    return () => {
      window.clearTimeout(stuck)
      window.clearTimeout(cap)
      document.removeEventListener('visibilitychange', onVis)
      v.removeEventListener('playing', onPlaying)
      v.removeEventListener('ended', finish)
      v.removeEventListener('error', finish)
      v.pause()
      v.removeAttribute('src')
      v.load() // release the decoder + buffers
    }
  }, [perf.reducedMotion, onDone])

  if (perf.reducedMotion) return <img className="rx-tulip is-live" src={TULIP_POSTER_URL} alt="" />
  return <video ref={vref} className={`rx-tulip ${live ? 'is-live' : ''}`} muted playsInline preload="auto" aria-hidden="true" />
}

/* ───────────────────────── Stage 3 — pick one rose ───────────────────────── */

const BOUQUET = [
  { ang: -36, stem: 175, pal: 2 },
  { ang: -18, stem: 265, pal: 1 },
  { ang: 0, stem: 340, pal: 0 },
  { ang: 18, stem: 250, pal: 4 },
  { ang: 36, stem: 150, pal: 3 },
]

function RoseStage({ perf, active, onPick }: { perf: PerfProfile; active: boolean; onPick: (palette: number) => void }) {
  const [chosen, setChosen] = useState<number | null>(null)
  const sprites = useMemo(() => BOUQUET.map((b) => toDataUrl(roseSpriteSVG(PALETTES[b.pal], b.stem))), [])
  const heads = useMemo(() => BOUQUET.map((b) => toDataUrl(roseHeadSVG(PALETTES[b.pal]))), [])
  const flier = useRef<HTMLImageElement>(null)
  const area = useRef<HTMLDivElement>(null)

  const pick = async (i: number, hit: HTMLElement) => {
    if (chosen !== null || !active) return
    setChosen(i)
    const root = area.current!.closest('.rx-root')!.getBoundingClientRect()
    const r = hit.getBoundingClientRect()
    const size = (r.width / 88) * 104 // head image box
    const fx = r.left + r.width / 2 - root.left
    const fy = r.top + r.height / 2 - root.top
    const S = Math.min(root.width * 0.86, root.height * 0.58, 460)
    const tx = root.width / 2
    const ty = root.height * 0.56
    // wait a frame so the flier element exists
    await wait(16)
    const el = flier.current
    if (el) {
      el.style.cssText = `left:${fx - size / 2}px;top:${fy - size / 2}px;width:${size}px;height:${size}px;opacity:1`
      const sc = S / size
      const anim = el.animate(
        [
          { transform: 'translate(0,0) scale(1)' },
          { transform: `translate(${(tx - fx) * 0.5}px,${(ty - fy) * 0.5 - 30}px) scale(${1 + (sc - 1) * 0.35})`, offset: 0.45 },
          { transform: `translate(${tx - fx}px,${ty - fy}px) scale(${sc})` },
        ],
        { duration: perf.reducedMotion ? 1 : 950, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' },
      )
      await anim.finished.catch(() => {})
    }
    onPick(BOUQUET[i].pal)
  }

  return (
    <div className={`rx-roses ${chosen !== null ? 'has-chosen' : ''}`} ref={area}>
      <p className="rx-title rx-title-top">
        A little flower for someone who means the world to me.
        <br />
        <span className="rx-title-strong">Pick one rose. 🌹</span>
      </p>
      <div className="rx-bouquet">
        {BOUQUET.map((b, i) => {
          const h = 200 + b.stem
          return (
            <div
              key={i}
              className={`rx-rose ${chosen === i ? 'is-chosen' : ''} ${chosen !== null && chosen !== i ? 'is-dim' : ''}`}
              style={{ '--ang': `${b.ang}deg`, '--sd': `${i * -0.9}s`, '--ratio': h / 200 } as CSSProperties}
            >
              <div className="rx-sway">
                <div className="rx-pop">
                  <div className="rx-glow" />
                  <img className="rx-sprite" src={sprites[i]} alt="" draggable={false} />
                  <button
                    type="button"
                    className="rx-hit"
                    aria-label={`Pick rose ${i + 1}`}
                    style={{ top: `${(100 / h) * 100}%` }}
                    onClick={(e) => pick(i, e.currentTarget)}
                  />
                </div>
              </div>
            </div>
          )
        })}
      </div>
      {chosen !== null && <img ref={flier} className="rx-flier" src={heads[chosen]} alt="" draggable={false} />}
    </div>
  )
}

/* ───────────────────────── Stage 4 — tap one petal ───────────────────────── */

function PetalStage({
  pal,
  active,
  layer,
  onDone,
}: {
  pal: number
  active: boolean
  layer: { current: ParticleLayer | null }
  onDone: () => void
}) {
  const svgRef = useRef<SVGSVGElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const [tapped, setTapped] = useState(false)
  const [hint, setHint] = useState(false)
  const html = useMemo(() => roseInline('c', PALETTES[pal]), [pal])

  useEffect(() => {
    layer.current?.start()
    const t = window.setTimeout(() => setHint(true), 3000)
    return () => window.clearTimeout(t)
  }, [layer])

  const onTap = (e: React.PointerEvent) => {
    if (tapped || !active) return
    const g = (e.target as Element).closest?.('[data-petal]') as SVGGElement | null
    if (!g) return
    setTapped(true)
    setHint(false)
    const svg = svgRef.current!
    const root = box.current!.closest('.rx-root')!.getBoundingClientRect()
    const gr = g.getBoundingClientRect()
    const px = gr.left + gr.width / 2 - root.left
    const py = gr.top + gr.height / 2 - root.top

    const rm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const bb = g.getBBox()
    const ctm = g.getCTM()
    // petal centre in svg user units (accounting for its own placement)
    const cx = bb.x + bb.width / 2 + (ctm ? 0 : 0)
    const cy = bb.y + bb.height / 2
    void cx
    void cy
    const sr = svg.getBoundingClientRect()
    const ux0 = gr.left + gr.width / 2 - (sr.left + sr.width / 2)
    const uy0 = gr.top + gr.height / 2 - (sr.top + sr.height / 2)
    const len = Math.hypot(ux0, uy0) || 1
    const ux = ux0 / len
    const uy = uy0 / len
    const side = ux >= 0 ? 1 : -1

    g.style.transformBox = 'fill-box'
    g.style.transformOrigin = 'center'
    if (!rm) {
      g.animate(
        [
          { transform: 'translate(0px,0px) rotate(0deg) scale(1)', opacity: 1 },
          { transform: `translate(${ux * 9}px,${uy * 9 - 14}px) rotate(${side * -9}deg) scale(1.05)`, opacity: 1, offset: 0.16 },
          { transform: `translate(${ux * 60 + side * 36}px,${uy * 60 - 120}px) rotate(${side * 120}deg) scale(.86)`, opacity: 1, offset: 0.55 },
          { transform: `translate(${ux * 110 + side * 90}px,${-340}px) rotate(${side * 310}deg) scale(.42)`, opacity: 0 },
        ],
        { duration: 2600, easing: 'cubic-bezier(.25,.6,.3,1)', fill: 'forwards' },
      )
      // the rest of the rose scatters softly outward
      svg.querySelectorAll<SVGGElement>('[data-petal]').forEach((p) => {
        if (p === g) return
        const r = p.getBoundingClientRect()
        const dx = r.left + r.width / 2 - (sr.left + sr.width / 2)
        const dy = r.top + r.height / 2 - (sr.top + sr.height / 2)
        const l = Math.hypot(dx, dy) || 1
        p.style.transformBox = 'fill-box'
        p.style.transformOrigin = 'center'
        const k = 0.35 + Math.random() * 0.5
        p.animate(
          [
            { transform: 'translate(0,0) rotate(0deg) scale(1)', opacity: 1 },
            { transform: `translate(${(dx / l) * 70 * k}px,${(dy / l) * 70 * k - 40}px) rotate(${(Math.random() - 0.5) * 80}deg) scale(.8)`, opacity: 0 },
          ],
          { duration: 1500 + Math.random() * 500, delay: 450 + Math.random() * 500, easing: 'cubic-bezier(.3,.5,.4,1)', fill: 'forwards' },
        )
      })
    }
    layer.current?.burst(px, py)
    const root2 = box.current!.parentElement!
    root2.style.setProperty('--fx', `${px}px`)
    root2.style.setProperty('--fy', `${py}px`)
    root2.classList.add('is-burst')
    window.setTimeout(() => layer.current?.burst(px, py - 20), 380)
    window.setTimeout(onDone, rm ? 600 : 3000)
  }

  return (
    <div className={`rx-petalstage ${tapped ? 'is-tapped' : ''}`}>
      <p className="rx-title rx-title-top">Now, gently tap one petal…</p>
      <div className="rx-close" ref={box}>
        <div className="rx-close-halo" />
        <svg
          ref={svgRef}
          className="rx-close-svg"
          viewBox="-100 -100 200 200"
          onPointerDown={onTap}
          aria-label="A rose. Tap one petal."
          dangerouslySetInnerHTML={{ __html: html }}
        />
        {hint && !tapped && <span className="rx-hint" style={{ left: '71%', top: '30%' }} />}
      </div>
      <div className="rx-flare" aria-hidden="true" />
      <div className="rx-ring" aria-hidden="true" />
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
