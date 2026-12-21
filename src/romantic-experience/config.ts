/**
 * ❤️ TEMPORARY ROMANTIC EXPERIENCE — feature switches.
 *
 * Set ROMANTIC_EXPERIENCE_ENABLED to `false` (and redeploy) to switch the whole
 * experience off without deleting any file. Full removal steps: see ROLLBACK.md.
 */
export const ROMANTIC_EXPERIENCE_ENABLED = true

/**
 * Test builds only (VITE_RX_PREVIEW=1): start the experience as soon as the chat
 * overlay opens, without needing the passcode. Never set in production builds.
 */
export const PREVIEW_TRIGGER = import.meta.env.VITE_RX_PREVIEW === '1'

export const ASSET_BASE = '/romantic-experience'
export const TULIP_VIDEO_URL = `${ASSET_BASE}/tulip.mp4`
export const TULIP_POSTER_URL = `${ASSET_BASE}/tulip-last.jpg`
