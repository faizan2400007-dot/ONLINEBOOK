// Online dot + last-active line in the chat header, pushed live from Cloudflare.
(() => {
  const LIVE = 'wss://chat-presence.faizmus30.workers.dev'
  let state = null, who = null, all = null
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

  function render() {
    const btn = document.querySelector('.ig-profile')
    if (!btn) return
    const avatar = btn.querySelector('.ig-avatar')
    const text = btn.querySelector('.ig-profile-text')
    if (!avatar || !text) return
    let line = btn.querySelector('.pr-status')
    let dot = btn.querySelector('.pr-dot')
    // Never show a stale "Online": hide everything if we stopped hearing back.
    if (!state || avatar.dataset.who !== who || !navigator.onLine) {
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

  const here = () => document.visibilityState === 'visible' && !!document.querySelector('.ig-profile')
  let ws = null, heard = 0, sentHere = null, tried = 0
  const pick = () => {
    who = document.querySelector('.ig-profile .ig-avatar')?.dataset.who || who
    state = all?.[who] || null
    render()
  }
  const drop = () => { const old = ws; ws = null; all = null; sentHere = null; try { old?.close() } catch {} pick() }
  function tell() {
    if (ws?.readyState !== 1 || sentHere === null || sentHere === here()) return
    sentHere = here()
    ws.send(JSON.stringify({ here: sentHere }))
  }
  function connect() {
    const other = document.querySelector('.ig-profile .ig-avatar')?.dataset.who
    const token = window.chatToken?.()
    if (ws || !other || !token || !here() || !navigator.onLine || Date.now() - tried < 1000) return
    tried = heard = Date.now()
    const sock = ws = new WebSocket(LIVE)
    sock.onopen = () => { sentHere = here(); sock.send(JSON.stringify({ token, who: other === 'faizan' ? 'habiba' : 'faizan', here: sentHere })) }
    sock.onmessage = e => {
      if (ws !== sock) return
      heard = Date.now()
      if (e.data !== 'o') { all = JSON.parse(e.data); pick() }
    }
    sock.onclose = () => { if (ws === sock) drop() }
  }

  // Check as soon as the header appears or switches person.
  let shown = null
  new MutationObserver(() => {
    const p = document.querySelector('.ig-profile .ig-avatar')
    if (p !== shown) { shown = p; if (p) connect(); tell(); pick() }
  }).observe(document.body, { childList: true, subtree: true })
  // A tiny ping each second notices a lost signal on either phone.
  setInterval(() => {
    if (ws && Date.now() - heard > 3500) drop()
    connect(); tell()
    if (ws?.readyState === 1 && here()) ws.send('p')
    render()
  }, 1000)
  // Connect the moment the login is ready, without waiting for the next ping.
  setInterval(connect, 200)
  for (const e of ['pagehide', 'offline']) window.addEventListener(e, drop)
  document.addEventListener('visibilitychange', () => { tell(); connect() })
  for (const e of ['focus', 'online', 'pageshow']) window.addEventListener(e, () => { tell(); connect() })
})()
