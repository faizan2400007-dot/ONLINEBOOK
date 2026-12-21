import { PETAL_PATH } from './rose'
import type { PerfProfile } from './perf'

/**
 * One canvas, one rAF loop, pooled typed arrays, pre-rendered sprites.
 * - No DOM particles. No per-frame allocation.
 * - The loop sleeps by itself when nothing is alive and ambient is off.
 * - Pauses when the tab is hidden; adapts (fewer particles) if frames run slow.
 */
const CAP = 260
const SPARK = 0
const PETAL = 1

const PETAL_COLORS: [string, string][] = [
  ['#ffd3de', '#f06b92'],
  ['#ff9db8', '#c8275a'],
  ['#ffc2d1', '#e0476f'],
]

function makeSprite(size: number, draw: (c: CanvasRenderingContext2D, s: number) => void) {
  const cv = document.createElement('canvas')
  cv.width = cv.height = size
  const c = cv.getContext('2d')!
  draw(c, size)
  return cv
}

export class ParticleLayer {
  private ctx: CanvasRenderingContext2D
  private w = 0
  private h = 0
  private dpr: number
  private raf = 0
  private running = false
  private last = 0
  private acc = 0
  private quality = 1
  private slow = 0
  private ambient = 0 // 0..1
  private destroyed = false

  // struct-of-arrays pool
  private alive = new Uint8Array(CAP)
  private kind = new Uint8Array(CAP)
  private sprite = new Uint8Array(CAP)
  private amb = new Uint8Array(CAP)
  private x = new Float32Array(CAP)
  private y = new Float32Array(CAP)
  private vx = new Float32Array(CAP)
  private vy = new Float32Array(CAP)
  private rot = new Float32Array(CAP)
  private vr = new Float32Array(CAP)
  private size = new Float32Array(CAP)
  private age = new Float32Array(CAP)
  private life = new Float32Array(CAP)
  private ph = new Float32Array(CAP)

  private sparkSprites: HTMLCanvasElement[]
  private petalSprites: HTMLCanvasElement[]
  private onResize = () => this.resize()
  private onVis = () => {
    if (document.hidden) this.halt()
    else this.kick()
  }

  constructor(private canvas: HTMLCanvasElement, private perf: PerfProfile) {
    this.ctx = canvas.getContext('2d', { alpha: true })!
    this.dpr = perf.dpr
    this.sparkSprites = [
      makeSprite(48, (c, s) => {
        const g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2)
        g.addColorStop(0, 'rgba(255,248,225,1)')
        g.addColorStop(0.25, 'rgba(255,214,140,.85)')
        g.addColorStop(1, 'rgba(255,170,120,0)')
        c.fillStyle = g
        c.fillRect(0, 0, s, s)
      }),
      makeSprite(48, (c, s) => {
        const g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2)
        g.addColorStop(0, 'rgba(255,240,246,1)')
        g.addColorStop(0.3, 'rgba(255,150,190,.8)')
        g.addColorStop(1, 'rgba(255,110,160,0)')
        c.fillStyle = g
        c.fillRect(0, 0, s, s)
      }),
      makeSprite(48, (c, s) => {
        // four-point twinkle
        const m = s / 2
        c.fillStyle = 'rgba(255,236,190,.95)'
        c.beginPath()
        c.moveTo(m, 1)
        c.quadraticCurveTo(m + 2, m - 2, s - 1, m)
        c.quadraticCurveTo(m + 2, m + 2, m, s - 1)
        c.quadraticCurveTo(m - 2, m + 2, 1, m)
        c.quadraticCurveTo(m - 2, m - 2, m, 1)
        c.fill()
      }),
    ]
    const path = new Path2D(PETAL_PATH)
    this.petalSprites = PETAL_COLORS.map(([a, b]) =>
      makeSprite(56, (c, s) => {
        c.translate(s / 2, s / 2)
        c.scale(s * 0.36, s * 0.42)
        const g = c.createLinearGradient(0, -1, 0, 1)
        g.addColorStop(0, a)
        g.addColorStop(1, b)
        c.fillStyle = g
        c.fill(path)
        c.globalAlpha = 0.35
        c.strokeStyle = '#fff'
        c.lineWidth = 0.05
        c.beginPath()
        c.moveTo(0, -0.8)
        c.quadraticCurveTo(0.1, 0, 0, 0.9)
        c.stroke()
      }),
    )
    this.resize()
    window.addEventListener('resize', this.onResize)
    document.addEventListener('visibilitychange', this.onVis)
  }

  private resize() {
    const r = this.canvas.getBoundingClientRect()
    this.w = Math.max(1, r.width)
    this.h = Math.max(1, r.height)
    this.canvas.width = Math.round(this.w * this.dpr)
    this.canvas.height = Math.round(this.h * this.dpr)
  }

  private free(): number {
    for (let i = 0; i < CAP; i++) if (!this.alive[i]) return i
    return -1
  }

  private spawnSpark(x: number, y: number, vx: number, vy: number, size: number, life: number, amb = 0) {
    const i = this.free()
    if (i < 0) return
    this.alive[i] = 1
    this.kind[i] = SPARK
    this.sprite[i] = Math.random() < 0.3 ? 2 : Math.random() < 0.5 ? 1 : 0
    this.amb[i] = amb
    this.x[i] = x
    this.y[i] = y
    this.vx[i] = vx
    this.vy[i] = vy
    this.rot[i] = Math.random() * 6.28
    this.vr[i] = (Math.random() - 0.5) * 2
    this.size[i] = size
    this.age[i] = 0
    this.life[i] = life
    this.ph[i] = Math.random() * 6.28
  }

  private spawnPetal(x: number, y: number, vx: number, vy: number, size: number, life: number, amb = 0) {
    const i = this.free()
    if (i < 0) return
    this.alive[i] = 1
    this.kind[i] = PETAL
    this.sprite[i] = (Math.random() * 3) | 0
    this.amb[i] = amb
    this.x[i] = x
    this.y[i] = y
    this.vx[i] = vx
    this.vy[i] = vy
    this.rot[i] = Math.random() * 6.28
    this.vr[i] = (Math.random() - 0.5) * 3
    this.size[i] = size
    this.age[i] = 0
    this.life[i] = life
    this.ph[i] = Math.random() * 6.28
  }

  /** Magical burst of sparkles + petals radiating from (x,y) in CSS px. */
  burst(x: number, y: number) {
    if (this.perf.reducedMotion) return
    const q = this.quality
    const ns = Math.round(this.perf.burstSparkles * q)
    const np = Math.round(this.perf.burstPetals * q)
    for (let i = 0; i < ns; i++) {
      const a = Math.random() * 6.283
      const sp = 70 + Math.random() * 300
      this.spawnSpark(x, y, Math.cos(a) * sp, Math.sin(a) * sp - 30, 10 + Math.random() * 22, 0.9 + Math.random() * 1.2)
    }
    for (let i = 0; i < np; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 3.4
      const sp = 90 + Math.random() * 280
      this.spawnPetal(x, y, Math.cos(a) * sp, Math.sin(a) * sp, 12 + Math.random() * 14, 2.2 + Math.random() * 1.6)
    }
    this.kick()
  }

  /** 0 = off, 1 = full ambient drifting petals + twinkles. */
  setAmbient(level: number) {
    this.ambient = this.perf.reducedMotion ? 0 : level
    if (level > 0) this.kick()
  }

  private ambientTick(dt: number) {
    if (this.ambient <= 0) return
    const q = this.quality * this.ambient
    const wantP = Math.round(this.perf.ambientPetals * q)
    const wantS = Math.round(this.perf.ambientSparkles * q)
    let p = 0
    let s = 0
    for (let i = 0; i < CAP; i++) if (this.alive[i] && this.amb[i]) {
        if (this.kind[i] === PETAL) p++
        else s++
      }
    this.acc += dt
    if (this.acc < 0.12) return
    this.acc = 0
    if (p < wantP) {
      const side = Math.random()
      this.spawnPetal(
        side * this.w,
        -20,
        (Math.random() - 0.5) * 18,
        24 + Math.random() * 30,
        10 + Math.random() * 10,
        (this.h + 60) / 30 + 4,
        1,
      )
    }
    if (s < wantS) {
      this.spawnSpark(Math.random() * this.w, Math.random() * this.h, 0, -4 - Math.random() * 6, 7 + Math.random() * 11, 2.2 + Math.random() * 2.4, 1)
    }
  }

  start() {
    this.kick()
  }

  private kick() {
    if (this.running || this.destroyed || document.hidden) return
    this.running = true
    this.last = performance.now()
    this.raf = requestAnimationFrame(this.frame)
  }

  private halt() {
    this.running = false
    cancelAnimationFrame(this.raf)
  }

  private frame = (now: number) => {
    if (!this.running) return
    const minStep = 1000 / this.perf.maxFps - 1
    const raw = now - this.last
    if (raw < minStep) {
      this.raf = requestAnimationFrame(this.frame)
      return
    }
    const dt = Math.min(raw, 50) / 1000
    this.last = now
    // adaptive quality: sustained slow frames → fewer particles
    if (raw > 1000 / this.perf.maxFps * 1.7) {
      if (++this.slow > 40 && this.quality > 0.4) {
        this.quality *= 0.7
        this.slow = 0
      }
    } else if (this.slow > 0) this.slow--

    this.ambientTick(dt)
    const alive = this.step(dt)
    this.draw()
    if (alive === 0 && this.ambient <= 0) {
      this.running = false
      return
    }
    this.raf = requestAnimationFrame(this.frame)
  }

  private step(dt: number): number {
    let n = 0
    for (let i = 0; i < CAP; i++) {
      if (!this.alive[i]) continue
      this.age[i] += dt
      if (this.age[i] >= this.life[i] || this.y[i] > this.h + 40) {
        this.alive[i] = 0
        continue
      }
      n++
      if (this.kind[i] === SPARK) {
        if (!this.amb[i]) {
          const drag = Math.exp(-2.2 * dt)
          this.vx[i] *= drag
          this.vy[i] = this.vy[i] * drag + 26 * dt
        }
      } else {
        // petals flutter: sideways sway + slow fall, burst petals decelerate
        const t = this.age[i]
        if (this.amb[i]) {
          this.vx[i] += Math.sin(t * 1.6 + this.ph[i]) * 20 * dt
        } else {
          const drag = Math.exp(-1.4 * dt)
          this.vx[i] = this.vx[i] * drag + Math.sin(t * 3 + this.ph[i]) * 26 * dt
          this.vy[i] = this.vy[i] * drag + 55 * dt
        }
      }
      this.x[i] += this.vx[i] * dt
      this.y[i] += this.vy[i] * dt
      this.rot[i] += this.vr[i] * dt
    }
    return n
  }

  private draw() {
    const c = this.ctx
    const k = this.dpr
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.clearRect(0, 0, this.canvas.width, this.canvas.height)
    // petals (normal blending)
    c.globalCompositeOperation = 'source-over'
    for (let i = 0; i < CAP; i++) {
      if (!this.alive[i] || this.kind[i] !== PETAL) continue
      const t = this.age[i] / this.life[i]
      const a = Math.min(1, t * 8) * Math.min(1, (1 - t) * 3) * (this.amb[i] ? 0.8 : 1)
      const flip = Math.cos(this.age[i] * 3 + this.ph[i])
      const s = this.size[i] / 28
      const cr = Math.cos(this.rot[i])
      const sr = Math.sin(this.rot[i])
      c.globalAlpha = a
      c.setTransform(cr * s * k, sr * s * k, -sr * s * flip * k, cr * s * flip * k, this.x[i] * k, this.y[i] * k)
      c.drawImage(this.petalSprites[this.sprite[i]], -28, -28)
    }
    // sparkles (additive)
    c.globalCompositeOperation = 'lighter'
    for (let i = 0; i < CAP; i++) {
      if (!this.alive[i] || this.kind[i] !== SPARK) continue
      const t = this.age[i] / this.life[i]
      const tw = this.amb[i] ? 0.55 + 0.45 * Math.sin(this.age[i] * 3 + this.ph[i]) : 1
      const a = Math.min(1, t * 10) * (1 - t) * tw * (this.amb[i] ? 0.8 : 1)
      const s = (this.size[i] / 24) * (this.amb[i] ? 1 : 1 - t * 0.5)
      const cr = Math.cos(this.rot[i]) * s * k
      const sr = Math.sin(this.rot[i]) * s * k
      c.globalAlpha = a
      c.setTransform(cr, sr, -sr, cr, this.x[i] * k, this.y[i] * k)
      c.drawImage(this.sparkSprites[this.sprite[i]], -24, -24)
    }
    c.globalAlpha = 1
    c.globalCompositeOperation = 'source-over'
  }

  destroy() {
    this.destroyed = true
    this.halt()
    window.removeEventListener('resize', this.onResize)
    document.removeEventListener('visibilitychange', this.onVis)
    for (const s of [...this.sparkSprites, ...this.petalSprites]) s.width = s.height = 0
    this.canvas.width = this.canvas.height = 0
  }
}
