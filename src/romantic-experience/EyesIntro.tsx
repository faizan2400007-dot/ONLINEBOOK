import { useEffect, useRef, type CSSProperties } from 'react'
import { EYES as D } from './eyes-data'
import './eyes-intro.css'

/**
 * 👁 EYES INTRO — plays once, before the tulips (see ROLLBACK.md).
 * A React port of the standalone ASCII-eyes player: the frames are pre-computed by
 * make_ascii_eyes.py, so this only replays them on a canvas. When the 13 seconds are up
 * (the picture dissolves on its own at the end) it calls onDone and the stage fades away.
 * Anything going wrong (old browser, bad data) simply calls onDone: the tulips still come.
 */

const COLS = D.cols
const ROWS = D.rows
const CELLS = COLS * ROWS
const N = D.frames
const DUR = 13 // seconds; the frames play forward and back to fill it
const INTRO = D.intro
const OUTRO = 0.75 // seconds of gentle dissolve at the end
const W_FLICKER = 0.07 // how long a cell "decodes" before it settles
const W_FLASH = 0.1 // how long an iris cell flares up
const CAP_START = 0.2 // the caption sits under the eyes from the start
const CAP_TIME = 1.2

/** zlib → per-frame cell codes (level 0-9, +10 when the cell is part of an iris). */
async function decodeFrames(): Promise<Uint8Array[] | null> {
  if (typeof DecompressionStream === 'undefined') return null
  const bin = atob(D.z)
  const raw = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) raw[i] = bin.charCodeAt(i)
  const stream = new Blob([raw.buffer as ArrayBuffer]).stream().pipeThrough(new DecompressionStream('deflate'))
  const buf = new Uint8Array(await new Response(stream).arrayBuffer())
  if (buf.length !== N * CELLS * 2) return null
  const level = new Uint8Array(CELLS)
  const frames: Uint8Array[] = []
  for (let f = 0; f < N; f++) {
    const a = new Uint8Array(CELLS)
    for (let i = 0; i < CELLS; i++) {
      level[i] = (level[i] + buf[f * CELLS + i]) & 255
      a[i] = level[i] + (buf[N * CELLS + f * CELLS + i] ? 10 : 0)
    }
    frames.push(a)
  }
  return frames
}

export default function EyesIntro({ onDone }: { onDone: () => void }) {
  const hostRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const capRef = useRef<HTMLParagraphElement>(null)
  const dustRef = useRef<HTMLDivElement>(null)
  const doneRef = useRef(onDone)
  doneRef.current = onDone

  useEffect(() => {
    const host = hostRef.current
    const canvas = canvasRef.current
    const cap = capRef.current
    const dust = dustRef.current
    const ctx = canvas?.getContext('2d')
    if (!host || !canvas || !cap || !dust || !ctx) {
      doneRef.current()
      return
    }

    let cancelled = false
    let raf = 0
    let resizeTimer = 0
    const cleanups: (() => void)[] = []

    const run = (frames: Uint8Array[]) => {
      /* when each character appears / disappears: ripples out from the middle, iris cells come last */
      const appear = new Float32Array(CELLS)
      const gone = new Float32Array(CELLS)
      const irisCell = new Uint8Array(CELLS)
      let seed = 7
      const rnd = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
        return seed / 4294967296
      }
      for (let q = 0; q < N; q += 3) for (let z = 0; z < CELLS; z++) if (frames[q][z] >= 10) irisCell[z] = 1
      for (let j = 0; j < CELLS; j++) {
        const cx = (j % COLS) / COLS - 0.5
        const cy = (Math.floor(j / COLS) / ROWS - 0.5) * 0.55
        const dist = Math.min(1, Math.sqrt(cx * cx + cy * cy) / 0.55)
        appear[j] = irisCell[j] ? 0.76 + 0.2 * rnd() : (0.55 * rnd() + 0.45 * dist) * 0.72
        gone[j] = rnd()
      }

      const prev = new Uint8Array(CELLS)
      let cw = 3
      let ch = 6
      let atlas: HTMLCanvasElement | null = null

      /* canvas + pre-drawn glyphs at the screen's real pixel size (crisp, cheap to draw) */
      const layout = () => {
        const dpr = Math.min(window.devicePixelRatio || 1, 3)
        const cssW = host.clientWidth || 360
        cw = Math.max(3, Math.round((cssW * dpr) / COLS))
        ch = Math.round(cw / D.aspect)
        canvas.width = COLS * cw
        canvas.height = ROWS * ch
        atlas = document.createElement('canvas')
        atlas.width = cw * 20
        atlas.height = ch
        const g = atlas.getContext('2d')
        if (!g) return
        g.font = `${Math.round(ch * 0.9)}px Consolas, Menlo, 'DejaVu Sans Mono', 'Roboto Mono', 'Droid Sans Mono', monospace`
        g.textAlign = 'center'
        g.textBaseline = 'middle'
        for (let code = 1; code < 20; code++) {
          const lvl = code % 10
          if (!lvl) continue
          // each cell is shaded by the picture's own light, so the eyes read clearly on a phone
          const light = Math.pow(lvl / 9, 1.25)
          const dark = [22, 14, 36]
          const bright = code === 19 ? [255, 250, 240] : code >= 10 ? [168, 232, 190] : [255, 226, 208]
          const tone = (boost: number) => `rgb(${dark.map((d, n) => Math.round(Math.min(255, d + (bright[n] - d) * light * boost))).join(',')})`
          g.fillStyle = tone(1)
          g.fillRect(code * cw, 0, cw, ch)
          g.fillStyle = tone(1.3) // a faint character on top keeps the code-art look
          g.fillText(D.ramp.charAt(lvl), code * cw + cw / 2, ch / 2 + 1)
        }
        prev.fill(255) // force a full redraw
      }

      const draw = (frameIdx: number, t: number) => {
        if (!atlas) return
        const cur = frames[frameIdx]
        const reveal = t / INTRO
        const intro = reveal < 1 + W_FLICKER
        const out = t > DUR - OUTRO ? (t - (DUR - OUTRO)) / OUTRO : -1
        const tick28 = (t * 28) | 0 // new random symbols ~28 times/second
        for (let i = 0; i < CELLS; i++) {
          let c = cur[i]
          if (intro) {
            const r = reveal - appear[i]
            if (r < 0) c = 0
            else if (c) {
              if (c >= 10) {
                if (r < W_FLASH) c = 19 // iris flares white-hot, then settles
              } else if (r < W_FLICKER) c = 2 + ((((i * 73856093) ^ (tick28 * 19349663)) >>> 0) % 7) // decode flicker
            }
          }
          if (out >= 0 && gone[i] < out) c = 0 // dissolve away at the end
          if (c === prev[i]) continue // unchanged -> skip (this keeps it light)
          prev[i] = c
          const x = (i % COLS) * cw
          const y = Math.floor(i / COLS) * ch
          ctx.clearRect(x, y, cw, ch)
          if (c) ctx.drawImage(atlas, c * cw, 0, cw, ch, x, y, cw, ch)
        }
      }

      /* caption: letters rise in one by one after the eyes have drawn in */
      const letters = Array.from(cap.children) as HTMLElement[]
      let shown = 0
      const showCaption = (t: number) => {
        const n = t < CAP_START ? 0 : Math.min(letters.length, Math.ceil(((t - CAP_START) / CAP_TIME) * letters.length))
        if (n !== shown) {
          for (let i = 0; i < letters.length; i++) letters[i].className = i < n ? 'on' : ''
          cap.classList.toggle('done', n === letters.length)
          cap.classList.toggle('go', n > 0 && n < letters.length)
          shown = n
        }
        const fade = t > DUR - OUTRO - 0.05 // fade everything out with the dissolve
        cap.style.opacity = fade ? '0' : '1'
        const lit = t > INTRO * 0.74 && !fade
        if (lit !== host.classList.contains('lit')) host.classList.toggle('lit', lit)
      }

      /* playback follows the clock: a slow phone skips frames instead of falling behind */
      let start = 0
      let holdSince = 0
      let finished = false
      const onVis = () => {
        if (document.hidden) {
          if (!holdSince) holdSince = performance.now()
        } else if (holdSince) {
          if (start) start += performance.now() - holdSince
          holdSince = 0
        }
      }
      document.addEventListener('visibilitychange', onVis)
      cleanups.push(() => document.removeEventListener('visibilitychange', onVis))

      const tick = (now: number) => {
        raf = requestAnimationFrame(tick)
        if (holdSince) return
        if (!start) start = now
        const t = (now - start) / 1000
        if (t >= DUR) {
          if (finished) return
          finished = true
          cancelAnimationFrame(raf)
          draw(N - 1, DUR - 0.001) // everything has dissolved
          showCaption(DUR)
          doneRef.current()
          return
        }
        showCaption(t)
        const k = Math.floor(t * D.fps) % (2 * N - 2) // ping-pong, so there is no jump
        draw(k < N ? k : 2 * N - 2 - k, t)
      }

      const onResize = () => {
        clearTimeout(resizeTimer)
        resizeTimer = window.setTimeout(layout, 150)
      }
      window.addEventListener('resize', onResize)
      cleanups.push(() => window.removeEventListener('resize', onResize))

      /* a few specks of light drifting up the page (CSS only) */
      const nd = window.innerWidth < 700 ? 14 : 24
      for (let d = 0; d < nd; d++) {
        const el = document.createElement('i')
        const sz = 1.5 + Math.random() * 2.5
        el.style.cssText =
          `left:${Math.random() * 100}%;width:${sz}px;height:${sz}px;` +
          `--dx:${(Math.random() - 0.5) * 90}px;animation-duration:${11 + Math.random() * 12}s;` +
          `animation-delay:-${Math.random() * 20}s`
        dust.appendChild(el)
      }
      cleanups.push(() => dust.replaceChildren())

      layout()
      raf = requestAnimationFrame(tick)
    }

    decodeFrames()
      .then((frames) => {
        if (cancelled) return
        if (!frames) doneRef.current()
        else run(frames)
      })
      .catch(() => {
        if (!cancelled) doneRef.current()
      })

    return () => {
      cancelled = true
      cancelAnimationFrame(raf)
      clearTimeout(resizeTimer)
      cleanups.forEach((fn) => fn())
    }
  }, [])

  const vars = {
    '--ey-iris': (D.iris as readonly number[]).join(','),
    '--ey-ink': `rgb(${(D.ink as readonly number[]).join(',')})`,
  } as CSSProperties

  return (
    <div className="rx-eyes" style={vars}>
      <div className="rx-eyes-dust" ref={dustRef} aria-hidden="true" />
      <div className="rx-eyes-stage">
        <div className="rx-eyes-art" ref={hostRef} role="img" aria-label="Animated ASCII art of a pair of eyes">
          {D.eyes.map((p, i) => (
            <div key={i} className="rx-eyes-glow" style={{ left: `${p[0]}%`, top: `${p[1]}%` }} />
          ))}
          <canvas ref={canvasRef} />
        </div>
        <p className="rx-eyes-cap" ref={capRef} aria-label={D.caption}>
          {Array.from(D.caption).map((chr, n) => (
            <span key={n} style={{ '--i': n } as CSSProperties}>
              {chr}
            </span>
          ))}
        </p>
        <div className="rx-eyes-msg">
          <p style={{ animationDelay: '1s' }}>YOO HABIBAAA WASSUPP 😎.</p>
          <p style={{ animationDelay: '2s' }}>JUST WANTED TO TELL YOU SORRY BROO LOVE YOU FROM DEEP OF MY HEART BE A GOOD BABY AND FORGIVE NOWW😌😛.</p>
          <p style={{ animationDelay: '4s' }}>WARNA I WONT DANCE AAPKE SATH BAAD ME😛🤭💋💋💋.</p>
          <p style={{ animationDelay: '5.5s' }}>ALRIGHT BRO SEE YOU SOON💋💋.</p>
        </div>
      </div>
    </div>
  )
}
