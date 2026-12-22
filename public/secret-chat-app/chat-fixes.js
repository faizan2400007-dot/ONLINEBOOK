// Typing bubble in view, keyboard stays open after Send, caps keyboard remembered.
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

  // 3. Caps: remember how the last sent message was written.
  const KEY = 'chat-caps'
  let caps = false
  try { caps = localStorage.getItem(KEY) === '1' } catch {}
  const applyCaps = () => {
    const t = box(), mode = caps ? 'characters' : 'sentences'
    if (t && t.getAttribute('autocapitalize') !== mode) t.setAttribute('autocapitalize', mode)
  }
  const remember = () => {
    const v = box()?.value || ''
    if (!/[a-z]/i.test(v)) return // emoji or numbers only: keep the last choice
    caps = v === v.toUpperCase()
    try { localStorage.setItem(KEY, caps ? '1' : '0') } catch {}
    applyCaps()
  }

  new MutationObserver(() => {
    applyCaps()
    const typing = !!document.querySelector('[data-testid="typing-indicator"]')
    if (typing && !wasTyping && atBottom) {
      requestAnimationFrame(toEnd)
      setTimeout(toEnd, 120)
    }
    wasTyping = typing
  }).observe(document.body, { childList: true, subtree: true })

  // 2. Tapping Send must not take focus from the message box.
  const sendBtn = e => e.target.closest?.('.ig-send')
  document.addEventListener('touchend', e => {
    const b = sendBtn(e)
    if (!b || !e.cancelable) return
    e.preventDefault()
    b.click()
    box()?.focus({ preventScroll: true })
  }, { capture: true, passive: false })
  document.addEventListener('mousedown', e => { if (sendBtn(e)) e.preventDefault() }, true)
  document.addEventListener('click', e => { if (sendBtn(e)) remember() }, true)
  document.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey && e.target === box()) remember()
  }, true)
  document.addEventListener('focusin', applyCaps)
})()
