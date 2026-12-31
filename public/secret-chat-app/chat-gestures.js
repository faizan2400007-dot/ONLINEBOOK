// Hold a message, slide to an emoji or action, let go. Also the viewer fit and small reaction animation.
;(() => {
  const css = document.createElement('style')
  css.textContent = `.ig-viewer-slide{grid-template:100%/100%;min-height:0;box-sizing:border-box;padding:calc(env(safe-area-inset-top) + 64px) 0 calc(env(safe-area-inset-bottom) + 48px)}
.ig-viewer-slide img,.ig-viewer-slide video{width:100%;height:100%;min-height:0;object-fit:contain}
.ig-sent-time{text-align:right;line-height:1.35}.ig-sent-time::before{content:attr(data-day);display:block;white-space:nowrap;opacity:.75}
.ig-lp-emoji{transition:scale .2s cubic-bezier(.34,1.56,.64,1),translate .2s cubic-bezier(.34,1.56,.64,1),background-color .15s}
.ig-lp-emoji.hs-on{scale:1.7;translate:0 -16px;z-index:2}
.ig-lp-menu button{transition:scale .18s cubic-bezier(.34,1.56,.64,1),background-color .12s}
.ig-lp-menu button.hs-on{scale:1.04;background:#ffffff2b}
.ig-lp,.ig-lp *{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
.ig-react-item{animation:hs-pop .45s cubic-bezier(.34,1.56,.64,1) both}
@keyframes hs-pop{0%{scale:.2;translate:0 8px;opacity:0}60%{scale:1.35;translate:0 -5px;opacity:1}100%{scale:1;translate:0 0}}
@media (prefers-reduced-motion:reduce){.ig-lp-emoji,.ig-lp-menu button{transition:none}.ig-react-item{animation:none}}`
  document.head.appendChild(css)

  const menu = () => document.querySelector('[data-testid="long-press-overlay"]')
  let press = null

  const select = el => {
    if (press.on === el) return
    press.on?.classList.remove('hs-on')
    press.on = el
    if (el) { el.classList.add('hs-on'); navigator.vibrate?.(8) }
  }
  const under = (x, y) => {
    const hit = document.elementFromPoint(x, y)?.closest('[data-testid="action-menu"] button, [data-testid="reaction-bar"] button')
    if (hit) return hit
    // Sliding sideways near the emoji row counts too; the finger need not cover the emoji.
    const bar = document.querySelector('[data-testid="reaction-bar"]')
    const r = bar?.getBoundingClientRect()
    if (!r || y < r.top - 70 || y > r.bottom + 55 || x < r.left - 20 || x > r.right + 20) return null
    let best = null, gap = Infinity
    for (const b of bar.querySelectorAll('button')) {
      const c = b.getBoundingClientRect(), d = Math.abs(c.left + c.width / 2 - x)
      if (d < gap) { gap = d; best = b }
    }
    return best
  }
  const begin = (x, y) => { press?.on?.classList.remove('hs-on'); press = menu() ? null : { x, y, on: null, moved: false } }
  const move = (x, y) => {
    if (!press || !menu()) return false
    press.moved ||= Math.hypot(x - press.x, y - press.y) > 14
    if (press.moved) select(under(x, y))
    return true
  }
  const end = run => {
    const target = run && press?.on
    press?.on?.classList.remove('hs-on')
    press = null
    // Let the app finish handling the release before acting on the choice.
    if (target?.isConnected) setTimeout(() => target.click(), 0)
    return !!target
  }

  // Touch events keep arriving on the element first touched, even with the menu drawn over it.
  document.addEventListener('touchstart', e => {
    if (e.touches.length !== 1) return end(false)
    const t = e.touches[0], from = e.target
    begin(t.clientX, t.clientY)
    if (!press) return
    const onMove = ev => {
      if (ev.touches.length !== 1) return end(false)
      const p = ev.touches[0]
      if (move(p.clientX, p.clientY) && ev.cancelable) ev.preventDefault()
    }
    const done = ev => {
      from.removeEventListener('touchmove', onMove); from.removeEventListener('touchend', done); from.removeEventListener('touchcancel', done)
      const held = !!menu()
      if (end(ev.type === 'touchend') && ev.cancelable) ev.preventDefault()
      else if (held && ev.cancelable) ev.preventDefault()
    }
    from.addEventListener('touchmove', onMove, { passive: false })
    from.addEventListener('touchend', done, { passive: false })
    from.addEventListener('touchcancel', done)
  }, { capture: true, passive: true })

  addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button === 0) begin(e.clientX, e.clientY) }, true)
  addEventListener('pointermove', e => {
    if (!press || !menu()) return
    // While the menu is up, the same finger must not also start a swipe-to-reply underneath.
    e.stopPropagation()
    if (e.pointerType === 'mouse') move(e.clientX, e.clientY)
  }, true)
  addEventListener('pointerup', e => { if (e.pointerType === 'mouse') end(true) }, true)
  addEventListener('blur', () => end(false))
})()
