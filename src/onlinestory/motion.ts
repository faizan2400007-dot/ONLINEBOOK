import { useEffect } from 'react'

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
        register(document)
      })
    })
    mo.observe(document.body, { childList: true, subtree: true })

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
    if (finePointer) {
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
