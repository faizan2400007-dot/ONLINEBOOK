import { useCallback, useEffect, useRef, useState } from 'react'
import { closeChat, forceCloseChat, useChatOpen } from './chat-store'
// Freezes the book site's animations while the chat is open (see the file for details).
import '../onlinestory-chat-perf.css'

/**
 * Full-screen private chat. Mounted globally, rendered only while open, and
 * torn down completely on close so nothing of the chat survives in memory
 * (the gate session lives only inside the iframe's JS heap → it re-locks).
 */
export function SecretChatOverlay() {
  const open = useChatOpen()
  const [loaded, setLoaded] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const frameRef = useRef<HTMLIFrameElement | null>(null)

  // Browser / hardware back, forward and restored-from-cache pages must never
  // reveal the chat. Back closes it; forward and bfcache restores keep it shut.
  useEffect(() => {
    const onPop = () => {
      // A back swipe during a call must not tear the call down.
      try {
        if ((frameRef.current?.contentWindow as (Window & { onCall?: () => boolean }) | null | undefined)?.onCall?.()) {
          window.history.pushState({ __chatGuard: true }, '', window.location.href)
          return
        }
      } catch {
        /* frame unavailable */
      }
      forceCloseChat()
    }
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) forceCloseChat()
    }
    window.addEventListener('popstate', onPop)
    window.addEventListener('pageshow', onShow)
    return () => {
      window.removeEventListener('popstate', onPop)
      window.removeEventListener('pageshow', onShow)
    }
  }, [])

  useEffect(() => {
    if (!open) {
      setLoaded(false)
      setLeaving(false)
      return
    }
    const prev = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    return () => {
      document.documentElement.style.overflow = prev
    }
  }, [open])

  const leave = useCallback(() => {
    setLeaving(true)
    window.setTimeout(() => closeChat(), 220)
  }, [])

  // While Habiba is actually looking at the unlocked chat, mark it as seen so
  // the header dot stays off. The lock screen and a hidden tab do not count.
  useEffect(() => {
    if (!open) return
    let viewing = false
    const send = () => void fetch('/api/pulse', { method: 'POST', keepalive: true }).catch(() => {})
    const tick = () => {
      // A hidden tab does no work at all.
      if (document.visibilityState !== 'visible') {
        viewing = false
        return
      }
      try {
        const composer = frameRef.current?.contentDocument?.querySelector('[data-testid="chat-composer"]')
        viewing = !!composer && localStorage.getItem('hb_chat_sender') !== 'faizan'
        if (viewing) send()
      } catch {
        viewing = false // storage or frame unavailable
      }
    }
    const timer = window.setInterval(tick, 2000)
    return () => {
      window.clearInterval(timer)
      // leaving the chat: one last mark (the frame is already gone by now)
      if (viewing && document.visibilityState === 'visible') send()
    }
  }, [open])

  // The chat's own header arrow ("Back to lock screen") should leave the chat
  // entirely and land on the home screen. The iframe is same-origin, so we
  // intercept that click in the capture phase.
  const onFrameLoad = useCallback(() => {
    setLoaded(true)
    try {
      const doc = frameRef.current?.contentDocument
      if (!doc) return
      doc.addEventListener(
        'click',
        (ev) => {
          const t = ev.target as Element | null
          if (t?.closest?.('[data-testid="chat-back-btn"]')) {
            ev.preventDefault()
            ev.stopPropagation()
            leave()
          }
        },
        true,
      )
    } catch {
      /* cross-origin should never happen here */
    }
  }, [leave])

  if (!open) return null

  return (
    <div className={`secret-chat-shell ${loaded ? 'is-loaded' : ''} ${leaving ? 'is-leaving' : ''}`} role="dialog" aria-label="." style={{ animation: 'none' }}>
      <div className="secret-chat-loader" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <iframe
        ref={frameRef}
        title="."
        src="/secret-chat-app/index.html"
        className="secret-chat-frame"
        style={{ transition: 'none' }}
        referrerPolicy="no-referrer"
        allow="camera; microphone; autoplay; clipboard-write; fullscreen; notifications; geolocation"
        onLoad={onFrameLoad}
      />
    </div>
  )
}
