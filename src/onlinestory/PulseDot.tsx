import { useEffect, useState } from 'react'
import { useChatOpen } from './chat-store'

const EVERY_MS = 8000

/** Tiny blinking dot beside the brand. Purely decorative: it cannot be tapped. */
export function PulseDot() {
  const [on, setOn] = useState(false)
  const chatOpen = useChatOpen()

  useEffect(() => {
    if (chatOpen) {
      setOn(false)
      return
    }
    let alive = true
    let latest = 0
    const check = async () => {
      if (document.visibilityState !== 'visible') return
      const mine = ++latest
      try {
        const res = await fetch('/api/pulse', { cache: 'no-store' })
        if (!res.ok) return // keep the last known state on a network hiccup
        const data = (await res.json()) as { on?: boolean }
        if (alive && mine === latest) setOn(data.on === true)
      } catch {
        /* offline: try again on the next tick */
      }
    }
    // A short delay on mount lets the "seen" mark land right after leaving the chat.
    const first = window.setTimeout(check, 700)
    const timer = window.setInterval(check, EVERY_MS)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('focus', check)
    window.addEventListener('online', check)
    return () => {
      alive = false
      window.clearTimeout(first)
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('focus', check)
      window.removeEventListener('online', check)
    }
  }, [chatOpen])

  return on ? <span className="pulse-dot" aria-hidden="true" /> : null
}
