import { TULIP_VIDEO_URL } from './config'

/**
 * While the visitor is still typing the passcode, quietly fetch the tulip video
 * (≈4 MB) so it starts instantly after unlock. Skipped on data-saver. The blob is
 * released as soon as the experience ends (or the chat closes without unlocking).
 */
let url: string | null = null
let started = false

export function prefetchTulip() {
  if (started) return
  started = true
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
  if (conn?.saveData) return
  fetch(TULIP_VIDEO_URL)
    .then((r) => (r.ok ? r.blob() : null))
    .then((b) => {
      if (b && started) url = URL.createObjectURL(b)
    })
    .catch(() => {})
}

export const getTulipUrl = () => url

export function releaseTulip() {
  if (url) URL.revokeObjectURL(url)
  url = null
  started = false
}
