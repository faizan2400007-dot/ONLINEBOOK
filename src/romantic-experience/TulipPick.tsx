import { useCallback, useEffect, useRef, useState } from 'react'
import { TULIP_POSTER_URL, TULIP_VIDEO_URL } from './config'
import type { ParticleLayer } from './particles'
import type { PerfProfile } from './perf'
import { getTulipUrl } from './prefetch'
import './tulip-pick.css'

/** Tulip heads in the video's last frame (720×1280). */
const HEADS = [[160,222],[305,165],[470,215],[290,290],[418,268],[545,300],[125,385],[238,425],[402,362],[378,478],[545,465],[585,365]]

/** One petal drawn from tiny code text, matching the look of the video. */
function makePetal(base: string, ink: string) {
  const c = document.createElement('canvas')
  c.width = 200
  c.height = 300
  const g = c.getContext('2d')!
  g.beginPath()
  g.moveTo(100, 298)
  g.bezierCurveTo(-10, 250, -5, 80, 100, 4)
  g.bezierCurveTo(205, 80, 210, 250, 100, 298)
  g.clip()
  const fill = g.createLinearGradient(0, 0, 200, 300)
  fill.addColorStop(0, base)
  fill.addColorStop(1, '#5e1228')
  g.fillStyle = fill
  g.fillRect(0, 0, 200, 300)
  g.font = 'bold 11px monospace'
  g.fillStyle = ink
  const code = 'tuliP{}bloom()'
  for (let y = 8, r = 0; y < 300; y += 9, r++)
    for (let x = 0, k = r * 3; x < 200; x += 7, k++) g.fillText(code[k % code.length], x, y)
  g.strokeStyle = 'rgba(255,214,222,.75)'
  g.lineWidth = 7
  g.stroke()
  return c
}

const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t))

export default function TulipPick({ perf, layer, onDone }: { perf: PerfProfile; layer: { current: ParticleLayer | null }; onDone: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(perf.reducedMotion)
  const [failed, setFailed] = useState(perf.reducedMotion)
  const [from, setFrom] = useState<{ x: number; y: number; h: number } | null>(null)
  const [canBurst, setCanBurst] = useState(false)
  const [burst, setBurst] = useState(false)
  const burstAt = useRef(0)
  const done = useRef(onDone)
  done.current = onDone

  useEffect(() => {
    if (perf.reducedMotion) return
    const v = video.current!
    v.src = getTulipUrl() ?? TULIP_VIDEO_URL
    const end = () => setReady(true)
    const fail = () => {
      setFailed(true)
      setReady(true)
    }
    const resume = () => {
      if (!document.hidden && !v.ended) void v.play().catch(() => {})
    }
    v.addEventListener('ended', end)
    v.addEventListener('error', fail)
    document.addEventListener('visibilitychange', resume)
    v.play().catch(fail)
    const stuck = window.setTimeout(() => v.currentTime === 0 && fail(), 6000)
    const cap = window.setTimeout(() => (v.ended ? end() : fail()), 14000)
    return () => {
      clearTimeout(stuck)
      clearTimeout(cap)
      v.removeEventListener('ended', end)
      v.removeEventListener('error', fail)
      document.removeEventListener('visibilitychange', resume)
      v.pause()
    }
  }, [perf.reducedMotion])

  useEffect(() => {
    if (!from) return
    const c = canvas.current!
    const g = c.getContext('2d')!
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const W = c.clientWidth
    const H = c.clientHeight
    c.width = W * dpr
    c.height = H * dpr
    const outer = makePetal('#e4607c', '#ffb3c1')
    const inner = makePetal('#f07d94', '#ffd3db')
    const len = Math.min(W * 0.44, H * 0.27, 220)
    // closed angle, open angle, sprite
    const petals = [[-13, -78, outer], [13, 78, outer], [-7, -40, inner], [7, 40, inner], [0, 0, inner]] as const
    const bits = Array.from({ length: perf.tier === 'low' ? 60 : 130 }, () => ({
      a: Math.random() * Math.PI * 2,
      v: 60 + Math.random() * W * 0.55,
      s: 9 + Math.random() * 24,
      spin: (Math.random() - 0.5) * 2.4,
    }))
    const start = performance.now()
    let raf = 0
    const draw = (now: number) => {
      const t = perf.reducedMotion ? 3000 : now - start
      const move = ease(t / 1100)
      const open = ease((t - 700) / 1800)
      const b = burstAt.current ? (now - burstAt.current) / 1000 : 0
      // slow motion: fast first push, then a long drift
      const d = 1 - Math.exp(-b / 1.3)
      const fade = 1 - ease((b - 2.4) / 1.8)
      const cx = from.x + (W / 2 - from.x) * move
      const cy = from.y + (H * 0.55 - from.y) * move
      const k = from.h / len + (1 - from.h / len) * move
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      g.clearRect(0, 0, W, H)
      g.globalAlpha = fade
      g.save()
      g.translate(cx, cy + len * 0.45 * k)
      g.scale(k, k)
      if (!b) {
        g.strokeStyle = '#3f7a34'
        g.lineWidth = 9
        g.globalAlpha = move
        g.beginPath()
        g.moveTo(0, -4)
        g.quadraticCurveTo(14, len * 0.4, -4, len * 0.85)
        g.stroke()
        g.globalAlpha = 1
      }
      petals.forEach(([closed, wide, img], i) => {
        const ang = ((closed + (wide - closed) * open) * Math.PI) / 180
        const h = len * (i === 4 ? 1 - open * 0.3 : 1)
        const w = len * (i === 4 ? 0.64 : 0.6)
        g.save()
        const dir = ang + (i === 4 ? Math.PI * 0.5 : Math.sign(wide) * 0.35) * (b ? 1 : 0)
        const far = d * W * (0.35 + i * 0.05)
        g.translate(Math.sin(dir) * far, -Math.cos(dir) * far + b * b * 9)
        g.rotate(ang)
        g.translate(0, -h / 2)
        g.rotate(b ? d * (i % 2 ? 2.6 : -2.6) : 0)
        g.drawImage(img, -w / 2, -h / 2, w, h)
        g.restore()
      })
      g.restore()
      if (b)
        bits.forEach((p) => {
          g.save()
          g.translate(cx + Math.cos(p.a) * p.v * d * 1.5, cy + Math.sin(p.a) * p.v * d * 1.5 + b * b * 12)
          g.rotate(p.a + p.spin * b)
          g.scale(Math.cos(p.spin * b * 2), 1)
          g.drawImage(p.s > 20 ? inner : outer, -p.s / 2, -p.s * 0.75, p.s, p.s * 1.5)
          g.restore()
        })
      if (b < 4.4) raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    const t = window.setTimeout(() => setCanBurst(true), 1600)
    return () => {
      cancelAnimationFrame(raf)
      clearTimeout(t)
    }
  }, [from, perf])

  useEffect(() => {
    if (!burst) return
    const t = window.setTimeout(() => done.current(), 4000)
    return () => clearTimeout(t)
  }, [burst])

  const pick = useCallback((el: HTMLElement) => {
    const r = el.getBoundingClientRect()
    const o = root.current!.getBoundingClientRect()
    setFrom({ x: r.left + r.width / 2 - o.left, y: r.top + r.height / 2 - o.top, h: r.height })
  }, [])

  const pop = () => {
    if (!canBurst || burst) return
    burstAt.current = performance.now()
    setBurst(true)
    const o = canvas.current!
    layer.current?.start()
    layer.current?.burst(o.clientWidth / 2, o.clientHeight * 0.55)
  }

  return (
    <div ref={root} className={`rx-pick ${ready ? 'is-ready' : ''} ${from ? 'has-chosen' : ''}`}>
      {ready && !from && (
        <p className="rx-title rx-title-top">
          A little flower for someone who means the world to me.
          <br />
          <span className="rx-title-strong">Pick one tulip. 🌷</span>
        </p>
      )}
      <div className="rx-frame">
        {failed ? (
          <img className="rx-tulip is-live" src={TULIP_POSTER_URL} alt="" />
        ) : (
          <video ref={video} className="rx-tulip is-live" muted playsInline preload="auto" aria-hidden="true" />
        )}
        {ready && !from && (
          <div className="rx-heads">
            {HEADS.map(([x, y], i) => (
              <button key={i} type="button" aria-label={`Pick tulip ${i + 1}`} style={{ left: `${x / 7.2}%`, top: `${y / 12.8}%` }} onClick={(e) => pick(e.currentTarget)} />
            ))}
          </div>
        )}
      </div>
      {from && <canvas ref={canvas} className="rx-bloom" onPointerDown={pop} role="button" aria-label="Your tulip. Tap to let it burst." />}
      {canBurst && !burst && <p className="rx-again">Tap it once more…</p>}
    </div>
  )
}
