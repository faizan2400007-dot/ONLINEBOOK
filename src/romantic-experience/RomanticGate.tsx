import { lazy, Suspense, useEffect, useState, type RefObject } from 'react'
import { PREVIEW_TRIGGER, ROMANTIC_EXPERIENCE_ENABLED } from './config'
import { prefetchTulip, releaseTulip } from './prefetch'

/**
 * ❤️ THE SINGLE INTEGRATION POINT (temporary — see ROLLBACK.md).
 *
 * Mounted once inside SecretChatOverlay. It does NOT touch the lockscreen or the
 * chat: it only watches (read-only) for the chat's composer to appear inside the
 * iframe — which only exists once the existing passcode gate has accepted the
 * visitor — and then lays the romantic experience over the already-unlocked chat.
 * When it finishes, it fades away and the original chat is right there.
 */
const loadExperience = () => import('./RomanticExperience')
const Experience = lazy(loadExperience)

let playedThisPageLoad = false

export function RomanticGate({
  frameRef,
  open,
  frameLoaded,
}: {
  frameRef: RefObject<HTMLIFrameElement | null>
  open: boolean
  frameLoaded: boolean
}) {
  const [show, setShow] = useState(false)

  // chat closed → reset (so an unfinished run can start fresh next time) and free the video
  useEffect(() => {
    if (!open) {
      setShow(false)
      releaseTulip()
    }
  }, [open])

  // while the lockscreen is up: warm the code + video so the first stage starts instantly
  useEffect(() => {
    if (!ROMANTIC_EXPERIENCE_ENABLED || !open || !frameLoaded || playedThisPageLoad) return
    const t = window.setTimeout(() => {
      void loadExperience()
      prefetchTulip()
    }, 1200)
    return () => window.clearTimeout(t)
  }, [open, frameLoaded])

  // detect the successful unlock (read-only peek into the same-origin iframe)
  useEffect(() => {
    if (!ROMANTIC_EXPERIENCE_ENABLED || !open || !frameLoaded || playedThisPageLoad || show) return
    if (PREVIEW_TRIGGER) {
      const t = window.setTimeout(() => setShow(true), 900)
      return () => window.clearTimeout(t)
    }
    let obs: MutationObserver | null = null
    let obsDoc: Document | null = null
    let fired = false
    const unlocked = (doc: Document | null | undefined) => !!doc?.querySelector('[data-testid="chat-composer"]')
    const fire = () => {
      if (fired) return
      fired = true
      setShow(true)
    }
    const tick = () => {
      try {
        const doc = frameRef.current?.contentDocument
        if (!doc) return
        if (doc !== obsDoc) {
          obs?.disconnect()
          obsDoc = doc
          obs = new MutationObserver(() => unlocked(doc) && fire())
          obs.observe(doc, { childList: true, subtree: true })
        }
        if (unlocked(doc)) fire()
      } catch {
        /* frame not reachable yet */
      }
    }
    tick()
    const iv = window.setInterval(tick, 300)
    return () => {
      window.clearInterval(iv)
      obs?.disconnect()
    }
  }, [open, frameLoaded, show, frameRef])

  if (!show) return null
  const done = () => {
    playedThisPageLoad = true
    setShow(false)
    releaseTulip()
  }
  return (
    <RxCatch onCrash={done}>
      <Suspense fallback={null}>
        <Experience onFinish={done} />
      </Suspense>
    </RxCatch>
  )
}

// Error boundary lives with the experience bundle's types, but is re-declared lazily here to keep
// the gate chunk tiny: any crash simply reveals the chat.
import { Component, type ReactNode } from 'react'
class RxCatch extends Component<{ onCrash: () => void; children: ReactNode }, { bad: boolean }> {
  state = { bad: false }
  static getDerivedStateFromError() {
    return { bad: true }
  }
  componentDidCatch() {
    this.props.onCrash()
  }
  render() {
    return this.state.bad ? null : this.props.children
  }
}
