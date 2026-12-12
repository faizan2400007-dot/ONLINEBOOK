import { useSyncExternalStore } from 'react'

/**
 * Private chat visibility lives ONLY in memory — never in the URL, router state,
 * storage or history. A reload, a restored tab, a shared link or the browser's
 * back/forward buttons can therefore never bring the chat up; it can only be
 * opened by typing the secret phrase into the search box.
 */
let open = false
let pushedEntry = false
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export function isChatOpen() {
  return open
}

export function openChat() {
  if (open) return
  open = true
  try {
    // One extra history entry with the SAME url, so the browser/hardware back
    // button closes the chat (and lands on the page you were on) instead of
    // leaving the site. No chat URL is ever written to history.
    window.history.pushState({ __chatGuard: true }, '', window.location.href)
    pushedEntry = true
  } catch {
    pushedEntry = false
  }
  emit()
}

/** Close the chat and go straight back to the page underneath. */
export function closeChat() {
  if (!open) return
  open = false
  emit()
  if (pushedEntry) {
    pushedEntry = false
    try {
      window.history.back()
    } catch {
      /* ignore */
    }
  }
}

/** Close without touching history (used by popstate / pageshow handlers). */
export function forceCloseChat() {
  pushedEntry = false
  if (!open) return
  open = false
  emit()
}

export function useChatOpen() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => open,
    () => false,
  )
}
