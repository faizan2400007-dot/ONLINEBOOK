// Online dot + last-active line in the chat header.
// Reads the heartbeat the app already writes to push_presence.
(() => {
  const URL_ = 'https://thcorbmxxnverahxtvox.supabase.co/rest/v1/rpc/get_chat_presence'
  const KEY = 'sb_publishable_Dc14G2ScgyzgEZw-5GjAIA_00aXfi41'
  const EVERY_MS = 1000
  let state = null, who = null, fetchedAt = 0, busy = false

  const css = document.createElement('style')
  css.textContent = `
    .ig-profile{position:relative;gap:8px;padding-left:0;padding-right:0}
    .ig-profile-text{flex:1}
    [data-testid="chat-header"] .ig-header-row:has(.ig-profile){gap:4px}
    .ig-header-row:has(.ig-profile) .ig-hbtn{width:34px;height:34px}
    .ig-header-row:has(.ig-profile) .ig-hbtn svg{width:18px;height:18px}
    .ig-header-row:has(.ig-profile) [data-testid="chat-back-btn"]{width:38px;height:38px}
    .ig-header-row:has(.ig-profile) [data-testid="chat-back-btn"] svg{width:22px;height:22px}
    .ig-profile[data-presence] .ig-profile-user{display:none}
    .pr-status{display:block;font-size:11.5px;letter-spacing:-.01em;line-height:16px;opacity:.65;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:left}
    .pr-dot{position:absolute;width:11px;height:11px;border-radius:50%;background:#31c45d;border:2px solid #fff;pointer-events:none}`
  document.head.appendChild(css)

  function label(iso) {
    const mins = Math.floor((Date.now() - new Date(iso)) / 60000)
    if (mins < 1) return 'Last active just now'
    if (mins < 60) return `Last active ${mins} ${mins === 1 ? 'min' : 'mins'} ago`
    const hrs = Math.floor(mins / 60)
    if (hrs < 24) return `Last active ${hrs} ${hrs === 1 ? 'hr' : 'hrs'} ago`
    const days = Math.floor(hrs / 24)
    return `Last active ${days} ${days === 1 ? 'day' : 'days'} ago`
  }

  // Own 1-second heartbeat, so silence is noticed quickly by the other phone.
  let sid
  try { sid = localStorage.getItem('pr-sid') } catch {}
  if (!sid) {
    sid = 'pr-' + Math.random().toString(36).slice(2, 12)
    try { localStorage.setItem('pr-sid', sid) } catch {}
  }
  function beat(active) {
    const other = document.querySelector('.ig-profile .ig-avatar')?.dataset.who || who
    if (!other || !navigator.onLine) return
    fetch(URL_.replace('get_chat_presence', 'set_push_presence'), {
      method: 'POST', keepalive: true,
      headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_session_id: sid, p_persona: other === 'faizan' ? 'habiba' : 'faizan', p_foreground: active }),
    }).catch(() => {})
  }
  const here = () => document.visibilityState === 'visible' && document.hasFocus() && !!document.querySelector('.ig-profile')

  function render() {
    const btn = document.querySelector('.ig-profile')
    if (!btn) return
    const avatar = btn.querySelector('.ig-avatar')
    const text = btn.querySelector('.ig-profile-text')
    if (!avatar || !text) return
    let line = btn.querySelector('.pr-status')
    let dot = btn.querySelector('.pr-dot')
    // Never show a stale "Online": hide everything if we stopped hearing back.
    if (!state || avatar.dataset.who !== who || !navigator.onLine || Date.now() - fetchedAt > 4000) {
      line?.remove(); dot?.remove(); btn.removeAttribute('data-presence')
      return
    }
    const value = state.online ? 'Online' : state.last_seen ? label(state.last_seen) : ''
    if (!value) return
    if (!line) { line = document.createElement('span'); line.className = 'pr-status'; text.appendChild(line) }
    if (line.textContent !== value) line.textContent = value
    if (!btn.hasAttribute('data-presence')) btn.setAttribute('data-presence', '')
    if (state.online) {
      if (!dot) { dot = document.createElement('span'); dot.className = 'pr-dot'; btn.appendChild(dot) }
      dot.style.left = `${avatar.offsetLeft + avatar.offsetWidth - 10}px`
      dot.style.top = `${avatar.offsetTop + avatar.offsetHeight - 10}px`
    } else dot?.remove()
  }

  async function check() {
    const avatar = document.querySelector('.ig-profile .ig-avatar')
    if (!avatar || document.visibilityState !== 'visible' || busy) return
    const person = avatar.dataset.who
    busy = true
    who = who ?? person
    try {
      const res = await fetch(URL_, {
        method: 'POST', cache: 'no-store', signal: AbortSignal.timeout?.(4000),
        headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_persona: person }),
      })
      if (!res.ok) return
      state = await res.json(); who = person; fetchedAt = Date.now()
    } catch { /* offline: retry on the next tick */ }
    finally { busy = false }
    render()
  }

  // Check as soon as the header appears or switches person.
  let shown = null
  new MutationObserver(() => {
    const p = document.querySelector('.ig-profile .ig-avatar')
    if (p !== shown) { shown = p; if (p) { render(); check() } }
  }).observe(document.body, { childList: true, subtree: true })
  setInterval(() => { if (here()) beat(true); render(); check() }, EVERY_MS)
  for (const e of ['blur', 'pagehide']) window.addEventListener(e, () => beat(false))
  document.addEventListener('visibilitychange', () => beat(here()))
  for (const e of ['focus', 'online']) window.addEventListener(e, () => beat(here()))
  window.addEventListener('offline', render)
  for (const e of ['focus', 'online', 'pageshow']) window.addEventListener(e, check)
  document.addEventListener('visibilitychange', check)
})()
