import { useEffect, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/secret-chat')({
  component: SecretChatRoute,
})

/**
 * The private chat is the compiled "Our Chat" build (from the CLOUDFARE repo),
 * served from /secret-chat-app/ and mounted here full-screen in an iframe.
 * The iframe keeps its styles, service worker scope and runtime completely
 * separate from the bookstore, so neither can break the other.
 */
function SecretChatRoute() {
  const [mounted, setMounted] = useState(false)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    setMounted(true)
    // Keep the bookstore page from scrolling behind the chat.
    const prev = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    return () => {
      document.documentElement.style.overflow = prev
    }
  }, [])

  return (
    <div className={`secret-chat-shell ${loaded ? 'is-loaded' : ''}`}>
      <div className="secret-chat-loader" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      {mounted ? (
        <iframe
          title="."
          src="/secret-chat-app/index.html"
          className="secret-chat-frame"
          allow="camera; microphone; autoplay; clipboard-write; fullscreen; notifications; geolocation"
          onLoad={() => setLoaded(true)}
        />
      ) : null}
    </div>
  )
}
