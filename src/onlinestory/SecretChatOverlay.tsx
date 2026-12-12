import { useCallback, useEffect, useRef, useState } from 'react'
import { closeChat, forceCloseChat, useChatOpen } from './chat-store'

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
    const onPop = () => forceCloseChat()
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
    window.setTimeout(() => closeChat(), 260)
  }, [])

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
    <div className={`secret-chat-shell ${loaded ? 'is-loaded' : ''} ${leaving ? 'is-leaving' : ''}`} role="dialog" aria-label=".">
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
        referrerPolicy="no-referrer"
        allow="camera; microphone; autoplay; clipboard-write; fullscreen; notifications; geolocation"
        onLoad={onFrameLoad}
      />
    </div>
  )
}
