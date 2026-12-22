// Typing bubble in view, keyboard stays open after Send.
(() => {
  const box = () => document.querySelector('.ig-root textarea')
  const scroller = () => document.querySelector('[data-testid="chat-scroller"]')

  // 1. Show the typing bubble if you are at the bottom of the chat.
  let atBottom = true, wasTyping = false
  document.addEventListener('scroll', e => {
    const s = e.target
    if (s === scroller()) atBottom = s.scrollHeight - s.scrollTop - s.clientHeight < 120
  }, true)
  const toEnd = () => { const s = scroller(); if (s) s.scrollTop = s.scrollHeight }

  // Caps on by default. Typing a small letter keeps that one message in small letters.
  let lower = false
  const applyCaps = () => {
    const t = box()
    if (!t) return
    if (!t.value) lower = false // sent or cleared: back to caps
    const mode = lower ? 'off' : 'characters'
    if (t.getAttribute('autocapitalize') !== mode) t.setAttribute('autocapitalize', mode)
  }
  document.addEventListener('focusin', applyCaps)
  document.addEventListener('input', e => {
    if (e.target !== box()) return
    if (/^[a-z]$/.test(e.data || '')) lower = true
    applyCaps()
  }, true)

  new MutationObserver(() => {
    applyCaps()
    const typing = !!document.querySelector('[data-testid="typing-indicator"]')
    if (typing && !wasTyping && atBottom) {
      requestAnimationFrame(toEnd)
      setTimeout(toEnd, 120)
    }
    wasTyping = typing
  }).observe(document.body, { childList: true, subtree: true })

  // 3. Scrolling up to older messages (finger drags down) closes the keyboard.
  let startY = null
  document.addEventListener('touchstart', e => {
    startY = scroller()?.contains(e.target) ? e.touches[0].clientY : null
  }, { capture: true, passive: true })
  document.addEventListener('touchmove', e => {
    if (startY === null || e.touches[0].clientY - startY < 40) return
    startY = null
    if (document.activeElement === box()) box().blur()
  }, { capture: true, passive: true })

  // 2. Tapping Send must not take focus from the message box.
  const sendBtn = e => e.target.closest?.('.ig-send')
  document.addEventListener('touchend', e => {
    const b = sendBtn(e)
    if (!b || !e.cancelable) return
    e.preventDefault()
    b.click()
    setTimeout(applyCaps)
    if (document.activeElement !== box()) box()?.focus({ preventScroll: true })
  }, { capture: true, passive: false })
  document.addEventListener('mousedown', e => { if (sendBtn(e)) e.preventDefault() }, true)
})()
