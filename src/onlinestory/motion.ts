import { useEffect } from 'react'
import { isChatOpen, subscribeChat } from './chat-store'

/**
 * OnlineStory motion layer.
 *
 * Progressive enhancement only: the server renders everything visible, and this
 * hook (client-side, after hydration) adds
 *   - staggered scroll-reveal for sections, headings, cards and tiles
 *   - a reading-progress bar + "scrolled" header state
 *   - hero / feature parallax driven by one rAF-throttled scroll listener
 *   - pointer spotlight + subtle depth on book cards
 *   - magnetic pull on primary buttons
 * It writes only CSS custom properties / data attributes and uses the
 * independent `translate` / `scale` properties in CSS, so it never fights the
 * existing `transform`-based hover effects. Everything is skipped for users who
 * prefer reduced motion, and touch devices skip the pointer effects.
 *
 * Performance: every continuous loop (cursor halo, gold dust) stops completely
 * while the secret chat is open or the tab is hidden, and the cursor loop also
 * goes idle by itself once the pointer stops moving.
 */

const REVEAL_SELECTORS = [
  '.section-heading',
  '.eyebrow',
  '.book-grid:not(.library-grid) .book-card',
  '.genre-tile',
  '.feature-story-copy > *',
  '.feature-story-image',
  '.about-copy > *',
  '.about-mark',
  '.about-side-note',
  '.writer-cta > *',
  '.editorial-note > *',
  '.detail-copy > *',
  '.detail-cover',
  '.footer > *',
].join(',')

export function useMotion(enabled = true) {
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return
    const root = document.documentElement
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduce) return
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches

    root.classList.add('motion-ready')

    /* ───────── scroll reveal ───────── */
    const seen = new WeakSet<Element>()
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          const el = entry.target as HTMLElement
          io.unobserve(el)
          requestAnimationFrame(() => el.setAttribute('data-reveal', 'in'))
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
    )

    const register = (scope: ParentNode) => {
      const nodes = scope.querySelectorAll<HTMLElement>(REVEAL_SELECTORS)
      nodes.forEach((el) => {
        if (seen.has(el)) return
        seen.add(el)
        // Only animate what is currently below the fold, so nothing that is
        // already on screen flashes out and back in.
        const r = el.getBoundingClientRect()
        if (r.top < window.innerHeight * 0.92 && r.bottom > 0) return
        const siblings = el.parentElement ? Array.from(el.parentElement.children) : []
        const index = Math.max(0, siblings.indexOf(el))
        el.style.setProperty('--reveal-i', String(Math.min(index, 8)))
        el.setAttribute('data-reveal', 'out')
        io.observe(el)
      })
    }
    register(document)

    // Pages are client-rendered and books load asynchronously: pick up new nodes.
    let mutationQueued = false
    const mo = new MutationObserver(() => {
      if (mutationQueued) return
      mutationQueued = true
      requestAnimationFrame(() => {
        mutationQueued = false
        // Nothing to animate while the chat covers the page.
        if (isChatOpen()) return
        register(document)
      })
    })
    mo.observe(document.body, { childList: true, subtree: true })

    const stopDust = finePointer ? startGoldDust() : null

    /* ───────── progress bar ───────── */
    const bar = document.createElement('div')
    bar.className = 'scroll-progress'
    bar.setAttribute('aria-hidden', 'true')
    document.body.appendChild(bar)

    /* ───────── scroll-driven values ───────── */
    let ticking = false
    const onScroll = () => {
      if (ticking) return
      ticking = true
      requestAnimationFrame(() => {
        ticking = false
        const y = window.scrollY
        const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight)
        bar.style.transform = `scaleX(${Math.min(1, y / max)})`
        root.classList.toggle('is-scrolled', y > 24)
        root.style.setProperty('--scroll-y', String(Math.min(y, 1200)))
      })
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll, { passive: true })
    onScroll()

    /* ───────── pointer effects (mouse / trackpad only) ───────── */
    let onMove: ((e: PointerEvent) => void) | null = null
    let onLeave: ((e: PointerEvent) => void) | null = null
    let cleanupFx: (() => void) | null = null
    if (finePointer) {
      cleanupFx = startPointerFx(root)
      onMove = (e: PointerEvent) => {
        const target = e.target as Element | null
        const art = target?.closest?.('.book-card-art') as HTMLElement | null
        if (art) {
          const r = art.getBoundingClientRect()
          const px = (e.clientX - r.left) / r.width
          const py = (e.clientY - r.top) / r.height
          art.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`)
          art.style.setProperty('--my', `${(py * 100).toFixed(1)}%`)
          art.style.setProperty('--dx', ((px - 0.5) * 2).toFixed(3))
          art.style.setProperty('--dy', ((py - 0.5) * 2).toFixed(3))
        }
        const btn = target?.closest?.('.button') as HTMLElement | null
        if (btn) {
          const r = btn.getBoundingClientRect()
          const x = (e.clientX - (r.left + r.width / 2)) / r.width
          const y = (e.clientY - (r.top + r.height / 2)) / r.height
          btn.style.setProperty('--bx', `${(x * 8).toFixed(2)}px`)
          btn.style.setProperty('--by', `${(y * 6).toFixed(2)}px`)
        }
      }
      onLeave = (e: PointerEvent) => {
        const t = e.target as Element | null
        const el = t?.closest?.('.book-card-art, .button') as HTMLElement | null
        if (!el) return
        el.style.removeProperty('--dx')
        el.style.removeProperty('--dy')
        el.style.removeProperty('--bx')
        el.style.removeProperty('--by')
      }
      document.addEventListener('pointermove', onMove, { passive: true })
      document.addEventListener('pointerout', onLeave, { passive: true })
    }

    return () => {
      io.disconnect()
      mo.disconnect()
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      cleanupFx?.()
      stopDust?.()
      if (onMove) document.removeEventListener('pointermove', onMove)
      if (onLeave) document.removeEventListener('pointerout', onLeave)
      bar.remove()
      root.classList.remove('motion-ready', 'is-scrolled')
      root.style.removeProperty('--scroll-y')
      document.querySelectorAll('[data-reveal]').forEach((el) => {
        el.removeAttribute('data-reveal')
        ;(el as HTMLElement).style.removeProperty('--reveal-i')
      })
    }
  }, [enabled])
}


/* ───────────────────────── pointer FX: cursor halo + mouse parallax ───────────────────────── */
function startPointerFx(root: HTMLElement) {
  const dot = document.createElement('div')
  const ring = document.createElement('div')
  dot.className = 'cursor-dot'
  ring.className = 'cursor-ring'
  dot.setAttribute('aria-hidden', 'true')
  ring.setAttribute('aria-hidden', 'true')
  document.body.append(ring, dot)

  let tx = -100, ty = -100 // target
  let rx = -100, ry = -100 // ring (eased)
  let px = 0, py = 0       // parallax (eased)
  let tpx = 0, tpy = 0
  let raf = 0
  let alive = true

  const HOT = 'a, button, [role="button"], input, select, textarea, label, .book-card-art, .genre-tile, .search-chip'

  // The loop only runs when it has something to do: not while the chat is open,
  // not while the tab is hidden, and it parks itself once everything has settled.
  const canRun = () => alive && !document.hidden && !isChatOpen()
  const start = () => {
    if (!raf && canRun()) raf = requestAnimationFrame(tick)
  }
  const stop = () => {
    if (raf) cancelAnimationFrame(raf)
    raf = 0
  }

  const move = (e: PointerEvent) => {
    if (isChatOpen()) return
    tx = e.clientX
    ty = e.clientY
    tpx = (e.clientX / window.innerWidth - 0.5) * 2
    tpy = (e.clientY / window.innerHeight - 0.5) * 2
    root.classList.add('cursor-on')
    const hot = (e.target as Element | null)?.closest?.(HOT)
    root.classList.toggle('cursor-hot', !!hot)
    start()
  }
  const down = () => root.classList.add('cursor-down')
  const up = () => root.classList.remove('cursor-down')
  const out = (e: MouseEvent) => {
    if (!e.relatedTarget) root.classList.remove('cursor-on')
  }

  function tick() {
    raf = 0
    if (!canRun()) return
    rx += (tx - rx) * 0.16
    ry += (ty - ry) * 0.16
    px += (tpx - px) * 0.06
    py += (tpy - py) * 0.06
    dot.style.transform = `translate3d(${tx}px,${ty}px,0)`
    ring.style.transform = `translate3d(${rx}px,${ry}px,0)`
    root.style.setProperty('--px', px.toFixed(3))
    root.style.setProperty('--py', py.toFixed(3))
    const settled =
      Math.abs(tx - rx) < 0.1 &&
      Math.abs(ty - ry) < 0.1 &&
      Math.abs(tpx - px) < 0.001 &&
      Math.abs(tpy - py) < 0.001
    if (!settled) raf = requestAnimationFrame(tick) // otherwise sleep until the next pointer move
  }

  const vis = () => {
    if (document.hidden) stop()
    else start()
  }
  const unsubChat = subscribeChat(() => {
    if (isChatOpen()) stop()
    else start()
  })

  window.addEventListener('pointermove', move, { passive: true })
  window.addEventListener('pointerdown', down, { passive: true })
  window.addEventListener('pointerup', up, { passive: true })
  document.addEventListener('mouseout', out)
  document.addEventListener('visibilitychange', vis)

  return () => {
    alive = false
    stop()
    unsubChat()
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerdown', down)
    window.removeEventListener('pointerup', up)
    document.removeEventListener('mouseout', out)
    document.removeEventListener('visibilitychange', vis)
    dot.remove()
    ring.remove()
    // `chat-open` is owned by chat-store.ts, so it is deliberately not touched here.
    root.classList.remove('cursor-on', 'cursor-hot', 'cursor-down')
    root.style.removeProperty('--px')
    root.style.removeProperty('--py')
  }
}

/* ───────────────────────── gold dust: drifting, twinkling motes that shy from the cursor ───────────────────────── */
function startGoldDust() {
  const canvas = document.createElement('canvas')
  canvas.className = 'gold-dust'
  canvas.setAttribute('aria-hidden', 'true')
  document.body.appendChild(canvas)
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    canvas.remove()
    return () => {}
  }

  type Mote = { x: number; y: number; r: number; vx: number; vy: number; ph: number; sp: number; a: number }
  let w = 0, h = 0
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  let motes: Mote[] = []
  let mx = -999, my = -999
  let raf = 0
  let alive = true

  const spawn = (initial: boolean): Mote => ({
    x: Math.random() * w,
    y: initial ? Math.random() * h : h + 10,
    r: 0.6 + Math.random() * 1.8,
    vx: (Math.random() - 0.5) * 0.18,
    vy: -(0.12 + Math.random() * 0.4),
    ph: Math.random() * Math.PI * 2,
    sp: 0.4 + Math.random() * 1.2,
    a: 0.25 + Math.random() * 0.5,
  })

  const resize = () => {
    w = window.innerWidth
    h = window.innerHeight
    canvas.width = w * dpr
    canvas.height = h * dpr
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const count = Math.round(Math.min(46, Math.max(18, (w * h) / 32000)))
    motes = Array.from({ length: count }, () => spawn(true))
  }
  resize()

  let t0 = performance.now()
  const canRun = () => alive && !document.hidden && !isChatOpen()

  const frame = (now: number) => {
    raf = 0
    if (!canRun()) return
    const dt = Math.min(2.5, (now - t0) / 16.67)
    t0 = now
    ctx.clearRect(0, 0, w, h)
    for (const m of motes) {
      m.ph += 0.02 * m.sp * dt
      m.x += (m.vx + Math.sin(m.ph) * 0.15) * dt
      m.y += m.vy * dt
      const dx = m.x - mx, dy = m.y - my
      const d2 = dx * dx + dy * dy
      if (d2 < 14000) {
        const f = (1 - d2 / 14000) * 1.6
        m.x += (dx / (Math.sqrt(d2) || 1)) * f * dt
        m.y += (dy / (Math.sqrt(d2) || 1)) * f * dt
      }
      if (m.y < -10 || m.x < -10 || m.x > w + 10) Object.assign(m, spawn(false), { x: Math.random() * w })
      const tw = 0.55 + Math.sin(m.ph * 2.2) * 0.45
      const g = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.r * 5)
      g.addColorStop(0, `rgba(240,208,150,${(m.a * tw).toFixed(3)})`)
      g.addColorStop(1, 'rgba(240,208,150,0)')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(m.x, m.y, m.r * 5, 0, Math.PI * 2)
      ctx.fill()
    }
    raf = requestAnimationFrame(frame)
  }

  const start = () => {
    if (raf || !canRun()) return
    t0 = performance.now()
    raf = requestAnimationFrame(frame)
  }
  const stop = () => {
    if (raf) cancelAnimationFrame(raf)
    raf = 0
  }
  start()

  const onMouse = (e: PointerEvent) => {
    mx = e.clientX
    my = e.clientY
  }
  const vis = () => {
    if (document.hidden) stop()
    else start()
  }
  const unsubChat = subscribeChat(() => {
    if (isChatOpen()) {
      stop()
      ctx.clearRect(0, 0, w, h)
    } else {
      start()
    }
  })
  window.addEventListener('pointermove', onMouse, { passive: true })
  window.addEventListener('resize', resize, { passive: true })
  document.addEventListener('visibilitychange', vis)

  return () => {
    alive = false
    stop()
    unsubChat()
    window.removeEventListener('pointermove', onMouse)
    window.removeEventListener('resize', resize)
    document.removeEventListener('visibilitychange', vis)
    canvas.remove()
  }
}
