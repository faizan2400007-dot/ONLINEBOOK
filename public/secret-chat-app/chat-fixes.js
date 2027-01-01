// Typing bubble in view, keyboard stays open after Send.
(() => {
  const box = () => document.querySelector('.ig-root textarea')
  const scroller = () => document.querySelector('[data-testid="chat-scroller"]')

  // 1. Show the typing bubble if you are at the bottom of the chat.
  let atBottom = true, wasTyping = false
  document.addEventListener('scroll', e => {
    const s = e.target
    if (s === scroller()) atBottom = s.scrollHeight - s.scrollTop - s.clientHeight < 120
  }, true)
  const toEnd = () => { const s = scroller(); if (s) s.scrollTop = s.scrollHeight }

  // Caps on by default. Typing a small letter keeps that one message in small letters.
  let lower = false
  const applyCaps = () => {
    const t = box()
    if (!t) return
    if (!t.value) lower = false // sent or cleared: back to caps
    const mode = lower ? 'off' : 'characters'
    if (t.getAttribute('autocapitalize') !== mode) t.setAttribute('autocapitalize', mode)
  }
  document.addEventListener('focusin', applyCaps)
  document.addEventListener('input', e => {
    if (e.target !== box()) return
    if (/^[a-z]$/.test(e.data || '')) lower = true
    applyCaps()
  }, true)

  new MutationObserver(() => {
    applyCaps()
    const typing = !!document.querySelector('[data-testid="typing-indicator"]')
    if (typing && !wasTyping && atBottom) {
      requestAnimationFrame(toEnd)
      setTimeout(toEnd, 120)
    }
    wasTyping = typing
  }).observe(document.body, { childList: true, subtree: true })

  // 3. Keyboard open: fit the chat into the visible area, so the message box stays above the keyboard.
  let vv = window.visualViewport
  try { if (window.parent !== window && window.parent.visualViewport) vv = window.parent.visualViewport } catch {}
  const style = document.createElement('style')
  style.textContent = 'html.kb-open .ig-root{top:var(--kb-top)!important;bottom:auto!important;height:var(--kb-height)!important}' +
    'html.kb-open .ig-composer-wrap{padding-bottom:8px!important}'
  document.head.appendChild(style)
  const fit = () => {
    const root = document.documentElement, t = box()
    const open = !!vv && !!t && document.activeElement === t
    const stick = atBottom
    if (open) {
      root.style.setProperty('--kb-top', vv.offsetTop + 'px')
      root.style.setProperty('--kb-height', vv.height + 'px')
    }
    root.classList.toggle('kb-open', open)
    if (stick) requestAnimationFrame(toEnd)
  }
  // iOS can move the screen late and without an event, so check a few times.
  const settle = () => [0, 60, 180, 350, 600].forEach(ms => setTimeout(fit, ms))
  vv?.addEventListener('resize', fit)
  vv?.addEventListener('scroll', fit)
  window.addEventListener('pagehide', () => { vv?.removeEventListener('resize', fit); vv?.removeEventListener('scroll', fit) })
  document.addEventListener('focusin', settle)
  document.addEventListener('focusout', settle) // the keyboard's tick arrow ends here
  document.addEventListener('click', e => { if (e.target.closest?.('.ig-send')) settle() }, true)

  // 4. Touching messages (double tap to like, swipe to reply, scroll) keeps the keyboard open.
  document.addEventListener('mousedown', e => {
    if (document.activeElement === box() && scroller()?.contains(e.target)) e.preventDefault()
  }, true)

  // 5. The iPhone vibration trick clicks a hidden switch, which closes the keyboard. Skip it while typing.
  const labelClick = HTMLElement.prototype.click
  HTMLLabelElement.prototype.click = function () {
    if (this.querySelector('input[switch]') && document.activeElement === box()) return
    return labelClick.call(this)
  }

  // 2. Tapping Send must not take focus from the message box.
  const sendBtn = e => e.target.closest?.('.ig-send')
  document.addEventListener('touchend', e => {
    const b = sendBtn(e)
    if (!b || !e.cancelable) return
    e.preventDefault()
    b.click()
    setTimeout(applyCaps)
    if (document.activeElement !== box()) box()?.focus({ preventScroll: true })
  }, { capture: true, passive: false })
  document.addEventListener('mousedown', e => { if (sendBtn(e)) e.preventDefault() }, true)
})()

// Private voice and video calls.
;(() => {
  const SB = 'https://thcorbmxxnverahxtvox.supabase.co'
  const PUB = 'sb_publishable_Dc14G2ScgyzgEZw-5GjAIA_00aXfi41'
  const TURN = 'https://call-turn.faizmus30.workers.dev'
  const LIB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.58.0/dist/umd/supabase.js'
  let downSince = 0, queue = Promise.resolve()
  let token = null, client = null, channel = null, ready = false, call = null, why = '', starting = false

  window.chatToken = () => token
  // Reuse the chat's own login: note the token it sends to the database.
  const realFetch = window.fetch
  window.fetch = function (input, init) {
    try {
      const h = new Headers(init?.headers || input?.headers || {})
      const t = (h.get('authorization') || '').replace(/^Bearer /, '')
      if (t.startsWith('eyJ')) {
        const p = JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
        if (String(p.app_metadata?.chat_access) === 'true') { token = t; client?.realtime.setAuth(t) }
      }
    } catch {}
    const reply = realFetch.apply(this, arguments)
    if (String(input?.url || input).includes('/auth/v1/token')) reply.then(r => r.clone().json()).then(j => use(j.access_token)).catch(() => {})
    return reply
  }
  const claims = t => { try { return JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) } catch { return {} } }
  const use = t => { if (t && String(claims(t).app_metadata?.chat_access) === 'true') { token = t; client?.realtime.setAuth(t) } }
  const stale = () => claims(token).exp * 1000 < Date.now() + 5000
  const me = () => localStorage.getItem('hb_chat_sender')
  const send = (type, data = {}) =>
    channel?.send({ type: 'broadcast', event: 's', payload: { ...data, type, from: me(), id: data.id || call?.id } })

  let names = {}, joined = 0
  const nameOf = who => names[who] || (who === 'habiba' ? 'Habiba' : 'Faizan')
  const rest = (path, init = {}) => realFetch(SB + '/rest/v1/' + path, { ...init,
    headers: { apikey: PUB, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', ...init.headers } })
  const loadNames = () => rest('chat_settings?key=eq.names&select=value').then(r => r.json()).then(r => { if (r[0]) { names = r[0].value; show() } }).catch(() => {})
  // Short call log (no message text, no pictures) so faults can be traced.
  const steps = []
  const note = step => {
    steps.push(new Date().toISOString().slice(11, 19) + ' ' + step)
    steps.splice(0, steps.length - 60)
    if (token && me()) rest('chat_settings?on_conflict=key', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' },
      body: JSON.stringify({ key: 'call_log_' + me(), value: steps, updated_at: new Date().toISOString() }) }).catch(() => {})
  }
  const reconnect = () => {
    if (channel) client.removeChannel(channel)
    client?.realtime.disconnect()
    channel = client = null
    ready = false
    downSince = 0
    connect()
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return
    if (!call) return reconnect()
    resume(call)
  })
  // Back from another app: keep the same call, and give a dropped link time to recover.
  const resume = c => {
    if (c.lost) { c.lost = Date.now(); c.tried = 0 }
    connect()
    if (c.linked) setTimeout(() => { if (call === c) send('check') }, 1500)
    c.gotAt = c.sentAt = c.healthAt = Date.now()
    try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record' } catch {}
    // Some phones leave the player "playing" but silent after an interruption: attach the sound again.
    if (c.audio?.srcObject) { const sound = c.audio.srcObject; c.audio.srcObject = null; c.audio.srcObject = sound; play(c) }
    if (c.speaker) ctx?.resume().catch(() => {})
    c.ui?.querySelectorAll('video').forEach(v => v.play().catch(() => {}))
    c.watch?.()
    if (c.myCam && c.raw && c.raw.getVideoTracks()[0]?.readyState !== 'live') { c.myCam = false; camera().catch(() => show()) }
    show()
  }
  const connect = () => {
    if (channel && !ready && Date.now() - (downSince || joined) > (call ? 5000 : 12000)) return reconnect()
    if (channel || !token || stale() || !window.supabase) return
    joined = Date.now()
    loadNames()
    client = window.supabase.createClient(SB, PUB, {
      accessToken: async () => token,
    })
    client.realtime.setAuth(token)
    channel = client.channel('calls', { config: { private: true, broadcast: { self: false } } })
    const line = channel
    // One signal at a time, so offer, answer and candidates cannot overlap.
    line.on('broadcast', { event: 's' }, ({ payload }) => { queue = queue.then(() => onSignal(payload)).catch(fail) })
    line.subscribe((status, err) => { if (line !== channel) return; ready = status === 'SUBSCRIBED'; downSince = ready ? 0 : downSince || Date.now(); why = ready ? '' : err?.message || status; if (!ready && why !== 'CLOSED') note('line ' + why) })
  }
  const lib = document.createElement('script')
  lib.src = LIB
  document.head.appendChild(lib)
  setInterval(connect, 1000)

  // ---- Screen ----
  const CALL_BG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAA8AAAAcCAIAAAAx9nIoAAABtElEQVR4nJXQQW4kVwwDUJJSVdtAECSHzjXmELlbxt31v8gseuxMVoMmtNCCeBDEv7/9FYrVZKmKLKglVbUkVaOOVgEA0H/+8XsgqahCFdVSS2IdVVXV1WdVqU+olIAkiSB4riJLEkXx/+k9pmNJamYUPqdqAggAh2RmCApfCX6ZfqwdgmoS2any51RVqQyIpESl9GvwZ/vaK5AZcgdtsKurq7q6+u14M6+IBwv0i/bj2gMGArSxEwLo7rPrPN9m8k5IEhv9qv39WoMkdOTQRpJWned52/BA7NJRPfSr9n1dTiUZ8xrvydO+rb3GBtVHn6v3rY5X7YnHmPFjY635WGP7gM7zfNrHcZz7du7dMy/aYA32Gq/lfx7r/hjvkLztH1ffbo/397U9fvknKtBlzDV+XPvjsdfagNYeh8dxXNe+X/O+ZvarNqRgJtzj+9of97XWAJgZqb9f67drP+O8+pOqIm1wba9r7mtf10Zk4+i91t7bM2M746YIEkAAJ3bsIB7ruTtJkCRJk1/tfLUTjDOOP3s/txHAiIMnZmOS8X9qnMRNiZ+XPL1xMrHt8Y9LDCRA/gVZ2IqJdZ6OYgAAAABJRU5ErkJggg=='
  const EVA_PHOTO = 'data:image/jpeg;base64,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'
  const css = document.createElement('style')
  // --u is one pixel of the 1031x1920 reference design.
  css.textContent = `.vc{--u:min(.097vw,.0521vh);--u:min(.097vw,.0521dvh);position:fixed;inset:0;z-index:99999;overflow:hidden;background:#8d8a80 url(${CALL_BG}) center/100% 100% no-repeat;image-rendering:pixelated;animation:vc-in .18s ease-out;color:#fff;font-family:-apple-system,Roboto,"Helvetica Neue",sans-serif}
.vc-head{position:absolute;left:0;right:0;top:max(8.75%,env(safe-area-inset-top));z-index:3;text-align:center;pointer-events:none}
.vc-face{width:calc(276*var(--u));height:calc(276*var(--u));margin:0 auto;border-radius:50%;overflow:hidden;display:grid;place-items:center;font-size:calc(110*var(--u));background:#8b8276}
.vc-face img{width:100%;height:100%;object-fit:cover;image-rendering:auto}
.vc h2{margin:calc(52*var(--u)) 0 0;font-size:calc(46*var(--u));line-height:1.2;font-weight:400}
.vc p{margin:0;font-size:calc(45*var(--u));line-height:1.25}
.vc-dots{position:absolute;right:calc(52*var(--u));top:calc(env(safe-area-inset-top) + 8px);z-index:4;display:flex;gap:calc(7*var(--u));padding:8px;background:none;border:0}
.vc-dots b{width:max(4px,calc(9*var(--u)));height:max(4px,calc(9*var(--u)));border-radius:50%;background:#fff;pointer-events:none}
.vc-bar{position:absolute;left:50%;transform:translateX(-50%);bottom:max(calc(67*var(--u)),env(safe-area-inset-bottom));z-index:3;width:calc(951*var(--u));height:calc(170*var(--u));border-radius:calc(85*var(--u));background:rgba(38,38,38,.76)}
.vc-bar button{position:absolute;top:50%;width:calc(150*var(--u));height:calc(150*var(--u));min-width:44px;min-height:44px;transform:translate(-50%,-50%);display:grid;place-items:center;border:0;padding:0;background:none;color:#fff}
.vc-bar button svg{width:calc(72*var(--u));height:calc(72*var(--u))}
.vc-bar button.red{width:calc(111*var(--u));height:calc(111*var(--u));border-radius:50%;background:#ff3040}
.vc-bar button.red svg{width:calc(74*var(--u));height:calc(74*var(--u))}
@keyframes vc-in{from{opacity:0}}
.vc button *{pointer-events:none}
.vc.incoming .vc-head>*{pointer-events:auto;cursor:pointer}
.vc-over{position:absolute;left:0;right:0;bottom:calc(max(calc(67*var(--u)),env(safe-area-inset-bottom)) + 190*var(--u));z-index:4;display:flex;flex-direction:column;align-items:center;gap:8px}
.vc-over button{display:flex;align-items:center;gap:10px;min-width:190px;border:0;border-radius:22px;padding:13px 18px;background:rgba(38,38,38,.86);color:#fff;font-size:15px}
.vc-over button.green{justify-content:center;background:#2fb457}.vc-over button[data-on]{background:#fff;color:#222}
.vc-media{position:absolute;inset:0;background:#000}.vc-media video{width:100%;height:100%;object-fit:cover;image-rendering:auto}
.vc-media video.self{position:absolute;right:14px;top:calc(env(safe-area-inset-top) + 48px);width:110px;height:auto;border-radius:16px;z-index:3}
.vc-media video.self[data-front]{transform:scaleX(-1)}
.vc:not(.video) .vc-media{display:none}.vc.video .vc-face{display:none}.vc.video .vc-head{text-align:left;left:18px;top:calc(env(safe-area-inset-top) + 14px);text-shadow:0 1px 6px #000}.vc.video h2{margin-top:0}
.vc.video:not(.theirs) .vc-media video:not(.self){display:none}
.vc.video:not(.theirs) .vc-media video.self{inset:0;width:100%;height:100%;border-radius:0}
.vc-glow{position:absolute;inset:0;z-index:2;pointer-events:none;opacity:0;transition:opacity .35s ease;background:radial-gradient(ellipse 75% 62% at 50% 45%,#fff4e200 52%,#fff4e2b8 78%,#fff8ee 100%);box-shadow:inset 0 0 60px 22px #fff6e8}
.vc.flash .vc-glow{opacity:1}`
  document.head.appendChild(css)

  const ICONS = {
    mute: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M6 11a6 6 0 0 0 12 0M12 17v4M9 21h6"/>',
    muteOff: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M6 11a6 6 0 0 0 12 0M12 17v4M9 21h6M3 3l18 18"/>',
    quiet: '<path d="M3 9v6h4l5 4V5L7 9zM16 9a4 4 0 0 1 0 6M19 6.500a8 8 0 0 1 0 11M3 3l18 18"/>',
    camera: '<rect x="2.5" y="6" width="13" height="12" rx="3"/><path d="M15.500 10.500L21 7v10l-5.500-3.500"/>',
    cameraOff: '<rect x="2.5" y="6" width="13" height="12" rx="3"/><path d="M15.500 10.500L21 7v10l-5.500-3.500M3 3l18 18"/>',
    hang: '<path fill="currentColor" stroke="none" d="M12 8C7.500 8 3.800 9.500 2 11.800c-.7.9-.5 2.700.3 3.600.5.600 1.200.6 2 .3l2.800-1c.8-.3 1.100-.9 1.100-1.700v-1.300c2.400-.8 5.200-.8 7.600 0V13c0 .8.3 1.400 1.100 1.700l2.8 1c.8.300 1.500.3 2-.3.800-.9 1-2.700.3-3.600C20.200 9.500 16.500 8 12 8z"/>',
    earpiece: '<path d="M7 3h10v18H7zM10 6h4"/>',
    bluetooth: '<path d="M7 7l10 10-5 4V3l5 4L7 17"/>',
    loud: '<path d="M4 9v6h4l5 4V5L8 9zM17 7v10M21 5v14"/>',
    wired: '<path d="M4 15v-3a8 8 0 0 1 16 0v3M4 14h3v6H4zM17 14h3v6h-3z"/>',
    speaker: '<path d="M3 9v6h4l5 4V5L7 9zM16 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11"/>',
    flip: '<path d="M4 9a8 8 0 0 1 14-3l2 2M20 4v4h-4M20 15a8 8 0 0 1-14 3l-2-2M4 20v-4h4"/>',
    flash: '<path d="M13 2L4 14h6l-1 8 9-12h-6z"/>',
    phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
    end: '<path d="M3 15c5-6 13-6 18 0l-3 3-3-2v-3c-2-.7-4-.7-6 0v3l-3 2z"/>',
  }
  const icon = kind => ICONS[kind] ? kind : kind === 'auto' ? 'phone' : 'speaker'
  const label = (c, kind) => NAMES[kind] || (c.routes?.find(r => r.kind === kind)?.name || 'Device').replace(/[<>&"]/g, '').slice(0, 24)
  const svg = (name, size) => `<svg viewBox="0 0 24 24" ${size ? `width="${size}" height="${size}" ` : ''}fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round">${ICONS[name]}</svg>`
  // On Habiba's phone the other side of a call is shown as Eva. This changes only what is drawn.
  const person = c => c.peer === 'faizan' ? { name: '𝓔𝓿𝓪', photo: EVA_PHOTO } : { name: nameOf(c.peer).replace(/[<>&]/g, ''), photo: '' }
  const paint = (el, html) => { if (el.painted !== html) { el.painted = html; el.innerHTML = html } }
  const show = () => {
    const c = call
    if (!c) return
    if (!c.ui) {
      c.ui = document.createElement('div')
      c.ui.innerHTML = '<div class="vc-media"><video autoplay playsinline muted></video></div><div class="vc-glow"></div><div class="vc-head"></div><button class="vc-dots" data-a="more" aria-label="More"><b></b><b></b><b></b></button><div class="vc-over"></div><div class="vc-bar"></div>'
      const { name, photo } = person(c)
      c.ui.children[2].innerHTML = `<div class="vc-face">${photo ? `<img alt="" src="${photo}">` : [...name][0] || ''}</div><h2>${name}</h2><p class="vc-status"></p>`
      c.ui.className = 'vc'
      document.body.appendChild(c.ui)
      guard()
    }
    const video = c.myCam || c.theirCam
    c.ui.className = 'vc' + (c.state === 'incoming' ? ' incoming' : '') + (video ? ' video' : '') + (c.theirCam && c.since ? ' theirs' : '') + (c.flash && !c.back && c.myCam ? ' flash' : '') + (c.since ? ' live' : '')
    const [media, , , , over, bar] = c.ui.children
    const btn = (a, x, name, label, cls = '') => `<button class="${cls}" data-a="${a}" aria-label="${label}" style="left:${x / 951 * 100}%">${svg(name)}</button>`
    const out = c.route === 'speaker' || c.route === 'loud' ? 'speaker' : c.route === 'bluetooth' || c.route === 'wired' ? c.route : 'quiet'
    paint(bar, btn('camera', 85, c.myCam ? 'camera' : 'cameraOff', c.myCam ? 'Turn camera off' : 'Turn camera on') +
      btn('mute', 346, c.muted ? 'muteOff' : 'mute', c.muted ? 'Unmute' : 'Mute') +
      btn('output', 605, out, 'Audio output') + btn('end', 865, 'hang', 'End call', 'red'))
    const row = (attr, name, text, on, cls = '') => `<button class="${cls}" ${attr}${on ? ' data-on' : ''}>${svg(name, 20)}${text}</button>`
    let extra = c.state === 'incoming' ? row('data-a="accept"', 'phone', 'Accept', 0, 'green') : c.silent ? row('data-a="hear"', 'speaker', 'Tap to hear', 0, 'green') : ''
    if (c.picker && c.routes) extra += c.routes.map(r => row(`data-route="${r.kind.replace(/"/g, '&quot;')}"`, icon(r.kind), label(c, r.kind) + (r.kind === c.route ? ' ✓' : ''), r.kind === c.route)).join('')
    if (c.more) extra += c.myCam ? row('data-a="flip"', 'flip', 'Flip camera') + (c.back ? '' : row('data-a="flash"', 'flash', 'Flash', c.flash)) : row('', 'camera', 'Turn the camera on for more')
    paint(over, extra)
    // The saved name can arrive after the screen opens.
    const title = c.ui.querySelector('h2'), { name } = person(c)
    if (title.textContent !== name) title.innerHTML = name
    if (c.view && !c.view.isConnected) media.appendChild(c.view)
    if (c.view) c.view.style.display = c.myCam ? '' : 'none'
    c.ui.onclick = e => {
      const a = e.target.dataset.a || (c.state === 'incoming' && c.peer === 'faizan' && e.target.closest('.vc-head') ? 'accept' : '')
      if (a === 'accept' && c.state === 'incoming') accept().catch(fail)
      if (a === 'end') { send(c.state === 'incoming' ? 'decline' : 'end'); finish() }
      if (a === 'hear') c.audio?.play().then(() => { c.silent = false; show() }).catch(() => {})
      if (a === 'mute') { c.muted = !c.muted; c.mic?.getAudioTracks().forEach(t => { t.enabled = !c.muted }); show() }
      if (a === 'output') { c.picker = !c.picker; c.more = false; show() }
      if (a === 'more') { c.more = !c.more; c.picker = false; show() }
      if (e.target.dataset.route) { c.picker = false; route(c, e.target.dataset.route); show() }
      if (a === 'camera') camera().catch(() => { note('camera failed'); show() })
      if (a === 'flip') { c.more = false; flip().then(show).catch(() => {}) }
      if (a === 'flash') { c.flash = !c.flash; c.more = false; show() }
    }
    tick()
  }
  const tick = () => {
    const c = call, el = c?.ui?.querySelector('.vc-status')
    if (!el) return
    const s = c.since ? Math.floor((Date.now() - c.since) / 1000) : 0
    el.textContent = c.lost || c.stalled ? 'Reconnecting…' : c.since ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
      : c.state === 'incoming' ? 'Ringing…' : c.linked ? 'Connecting audio…' : c.state === 'calling' ? (c.rang ? 'Ringing…' : 'Waiting for them to open the chat…') : 'Connecting…'
  }

  // While a call is on, the chat behind it cannot be reached.
  const guarded = []
  const guard = () => {
    document.activeElement?.blur?.()
    for (const el of document.body.children) if (!el.classList.contains('vc') && el.tagName !== 'AUDIO' && !el.inert) { el.inert = true; el.style.visibility = 'hidden'; guarded.push(el) }
  }
  const unguard = () => guarded.splice(0).forEach(el => { el.inert = false; el.style.visibility = '' })
  // The website asks this so that its back gesture does not drop a call.
  window.onCall = () => !!call
  const goHome = () => {
    const back = document.querySelector('[data-testid="chat-back-btn"]')
    if (back) back.click()
    else if (window.top !== window) window.top.location.replace('/')
  }

  // ---- Ringing ----
  let ctx = null
  const audioCtx = () => { ctx ||= new (window.AudioContext || window.webkitAudioContext)(); ctx.resume().catch(() => {}); return ctx }
  document.addEventListener('touchend', () => audioCtx(), { once: true, capture: true })
  const beep = () => {
    try {
      const a = audioCtx(), o = a.createOscillator(), g = a.createGain()
      o.frequency.value = call?.state === 'incoming' ? 660 : 440
      g.gain.value = 0.12
      o.connect(g).connect(a.destination)
      o.start(); o.stop(a.currentTime + 0.7)
      if (call?.state === 'incoming') navigator.vibrate?.(500)
    } catch {}
  }

  // ---- Call ----
  const AUDIO = { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
  const CAMERA = facing => ({ facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } })
  const getMedia = async video => {
    const want = { audio: AUDIO, video: video ? CAMERA('user') : false }
    try { return await navigator.mediaDevices.getUserMedia(want) } catch (e) {
      if (e?.name === 'NotAllowedError') throw e
      await new Promise(r => setTimeout(r, 400))
      return navigator.mediaDevices.getUserMedia({ audio: true, video: video ? { facingMode: 'user' } : false })
    }
  }

  // Own preview shows the raw camera; the same track is what gets sent.
  const preview = c => {
    c.view ||= Object.assign(document.createElement('video'), { muted: true, autoplay: true, playsInline: true, className: 'self' })
    c.view.srcObject = new MediaStream(c.raw.getVideoTracks())
    if (c.back) delete c.view.dataset.front
    else c.view.dataset.front = ''
    show()
    c.view.play().catch(() => {})
  }

  const primeAudio = c => {
    c.audio = document.createElement('audio')
    c.audio.autoplay = true
    c.audio.setAttribute('playsinline', '')
    document.body.appendChild(c.audio)
    c.remote = new MediaStream()
    c.audio.srcObject = c.remote
    c.audio.play().catch(() => {})
  }
  const play = c => c.audio.play().then(() => { if (c.silent) { c.silent = false; show() } })
    .catch(e => { if (e.name !== 'AbortError') { c.silent = true; note('playback blocked ' + e.name); show() } })

  // Relay details are fetched early so answering is quick.
  let iceCache = null, iceAt = 0
  const getIce = () => {
    if (iceCache && Date.now() - iceAt < 3600000) return iceCache
    iceAt = Date.now()
    return iceCache = realFetch(TURN, { method: 'POST', headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout?.(5000) })
      .then(async r => { if (!r.ok) throw new Error('relay ' + r.status); return [].concat((await r.json()).iceServers) })
      .catch(e => { note('no relay: ' + e.message); iceCache = null; return [{ urls: 'stun:stun.cloudflare.com:3478' }] })
  }

  // "Connected" is only shown once sound data is really arriving.
  const watch = async c => {
    if (!c.pc || !c.linked) return
    let got = 0, sent = 0, heard = 0, said = 0, frames = 0
    ;(await c.pc.getStats()).forEach(r => {
      if (r.type === 'inbound-rtp' && r.kind === 'audio') { got = r.packetsReceived; heard = r.totalAudioEnergy || 0 }
      if (r.type === 'outbound-rtp' && r.kind === 'audio') sent = r.packetsSent
      if (r.type === 'media-source' && r.kind === 'audio') said = r.totalAudioEnergy || 0
      if (r.type === 'inbound-rtp' && r.kind === 'video') frames = r.framesDecoded
    })
    if (call !== c) return
    health(c, got, sent)
    if (call !== c) return
    if (got > 0 && !c.since) { c.since = Date.now(); c.state = 'live'; note('audio arriving'); show() }
    if (++c.checks === 4 || c.checks === 15) note(`sent ${sent} got ${got} mic ${said.toFixed(4)} heard ${heard.toFixed(4)} video ${frames} player ${c.audio.paused ? 'paused' : 'playing'}`)
  }

  // ---- Where the other voice plays ----
  const NAMES = { earpiece: 'Earpiece', speaker: 'Speaker', loud: 'Louder', bluetooth: 'Bluetooth', wired: 'Headphones', auto: 'Phone auto' }
  const kindOf = label => /bluetooth|airpods|buds/i.test(label) ? 'bluetooth' : /earpiece|receiver/i.test(label) ? 'earpiece'
    : /wired|headphone|headset/i.test(label) ? 'wired' : /speaker/i.test(label) ? 'speaker' : ''
  const findRoutes = async c => {
    const all = await navigator.mediaDevices.enumerateDevices()
    const real = kind => all.filter(d => d.kind === kind && d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications')
    // Android Chrome has no output choice. The call device (sound and mic together) follows the microphone picked.
    const mics = real('audioinput')
    if (mics.some(d => /speakerphone|earpiece/i.test(d.label)))
      return mics.map(d => ({ kind: kindOf(d.label), id: d.deviceId, how: 'android' })).filter(r => r.kind)
    // Real output selection, where the browser has it. Unrecognised devices keep their own name.
    const outs = c.audio.setSinkId ? real('audiooutput').filter(d => d.label) : []
    if (outs.length) return [{ kind: 'auto', id: '', how: 'sink' },
      ...outs.map(d => ({ kind: kindOf(d.label) || 'out:' + d.deviceId, id: d.deviceId, how: 'sink', name: d.label }))]
    // Otherwise (iPhone) the system owns the route. "Louder" only raises volume.
    return [{ kind: 'auto' }, { kind: 'loud', how: 'boost' }]
  }
  const audioSender = c => c.pc?.getTransceivers().find(t => t.receiver.track.kind === 'audio')?.sender
  const sentPackets = async c => {
    let n = 0
    ;(await c.pc.getStats()).forEach(r => { if (r.type === 'outbound-rtp' && r.kind === 'audio') n = r.packetsSent })
    return n
  }
  const wait = ms => new Promise(r => setTimeout(r, ms))
  // New microphone first, then proof that it works, and only then is the old one closed.
  const swapMic = async (c, audio, id) => {
    const fresh = await navigator.mediaDevices.getUserMedia({ audio })
    const track = fresh.getAudioTracks()[0]
    const old = c.raw.getAudioTracks()[0]
    const sender = audioSender(c)
    try {
      if (call !== c) throw new Error('ended')
      const used = track.getSettings?.().deviceId
      if (id && used && used !== id) throw new Error('other device')
      track.enabled = !c.muted
      await sender?.replaceTrack(track)
      const before = sender && c.linked ? await sentPackets(c) : null
      await wait(900)
      if (track.readyState !== 'live' || track.muted) throw new Error('new microphone is silent')
      if (before !== null && !document.hidden && await sentPackets(c) <= before) throw new Error('new microphone is not sending')
    } catch (e) {
      if (old?.readyState === 'live') await sender?.replaceTrack(old).catch(() => {})
      track.stop()
      throw e
    }
    if (call !== c) return track.stop()
    c.raw.getAudioTracks().forEach(t => { c.raw.removeTrack(t); if (t !== track) t.stop() })
    c.raw.addTrack(track)
    c.sentAt = Date.now()
    play(c)
  }
  const switchMic = (c, id) => swapMic(c, { ...AUDIO, deviceId: { exact: id } }, id)
  // Used when the microphone was ended or silenced, for example after leaving the app.
  const repairMic = async (c, why) => {
    if (call !== c || !c.raw || c.routing || document.hidden || Date.now() - (c.repairedAt || 0) < 5000) return
    c.routing = true
    c.repairedAt = Date.now()
    note('repairing mic: ' + why)
    const id = c.routes?.find(r => r.kind === c.route && r.how === 'android')?.id
    try { await (id ? switchMic(c, id).catch(() => swapMic(c, AUDIO)) : swapMic(c, AUDIO)); note('mic repaired') }
    catch (e) { note('mic repair failed ' + (e?.name || '') + ' ' + e?.message) }
    finally { c.routing = false; if (call === c) show() }
  }
  const route = async (c, kind) => {
    const r = c.routes?.find(x => x.kind === kind)
    if (!r || c.routing) return
    c.routing = true
    try {
      if (r.how === 'android') await switchMic(c, r.id)
      if (r.how === 'sink') await c.audio.setSinkId(r.id)
      if (r.how === 'boost' ? !c.speaker : c.speaker) await speaker()
      c.route = r.how === 'boost' && !c.speaker ? 'auto' : kind
      note('audio route ' + c.route.split(':')[0] + ' ' + (r.how || ''))
    } catch (e) {
      // Keep showing what was really in use.
      c.route ||= 'auto'
      note('audio route failed ' + (e?.name || '') + ' ' + kind.split(':')[0])
    } finally { c.routing = false; if (call === c) show() }
  }
  const best = list => ['bluetooth', 'wired', 'earpiece', 'auto'].find(k => list.some(r => r.kind === k))
  // Notices headphones being connected or removed. Only a lost route changes by itself.
  const checkRoutes = async c => {
    if (call !== c || !c.routes || c.routing) return
    const list = await findRoutes(c)
    const key = l => l.map(r => r.kind + r.id).join()
    const changed = key(c.routes) !== key(list)
    c.routes = list
    c.missed = c.route !== 'auto' && !list.some(r => r.kind === c.route) ? (c.missed || 0) + 1 : 0
    const gone = c.missed >= 2
    const dead = c.raw?.getAudioTracks()[0]?.readyState === 'ended'
    if (gone || dead) {
      const next = gone ? best(list) : c.route
      if (next && list.find(r => r.kind === next)?.how) await route(c, next)
      else { c.route = 'auto'; await c.audio.setSinkId?.('').catch(() => {}) }
    }
    if (changed && call === c) show()
  }
  // ---- Keeps sound flowing both ways; "connected" is never shown over silence ----
  const health = (c, got, sent) => {
    const now = Date.now()
    // Time spent frozen in the background does not count.
    if (now - (c.healthAt || 0) > 5000) c.gotAt = c.sentAt = now
    c.healthAt = now
    if (got > (c.got || 0)) c.gotAt = now
    if (sent > (c.sent || 0)) c.sentAt = now
    c.got = got
    c.sent = sent
    if (!c.since) return
    const mic = c.raw?.getAudioTracks()[0]
    c.micBad = !mic || mic.readyState === 'ended' || mic.muted ? (c.micBad || 0) + 1 : 0
    if (c.micBad >= 2) repairMic(c, mic?.readyState === 'ended' ? 'ended' : 'silenced')
    else if (now - c.sentAt > 4000) repairMic(c, 'not sending')
    if (!document.hidden && c.audio.paused) play(c)
    if (c.speaker && ctx?.state !== 'running') ctx.resume().catch(() => {})
    const quiet = now - c.gotAt
    if (quiet < 4000) { if (c.stalled) { c.stalled = false; note('sound back'); tick() } return }
    if (!c.stalled) { c.stalled = true; note('no sound arriving'); tick() }
    if (now - (c.helpAt || 0) < 5000) return
    c.helpAt = now
    play(c)
    send('repair', { restart: quiet > 9000 })
    if (quiet > 9000 && c.caller && c.pc.signalingState === 'stable') offer(true).catch(() => {})
  }

  const open = async () => {
    const c = call
    try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record' } catch {}
    const raw = await getMedia(c.myCam)
    if (call !== c) { raw.getTracks().forEach(t => t.stop()); throw new Error('ended') }
    c.raw = raw
    c.mic = raw
    c.routes = await findRoutes(c).catch(() => [])
    await route(c, best(c.routes))
    if (call !== c) throw new Error('ended')
    c.watch = () => checkRoutes(c).catch(() => {})
    c.routeTimer = setInterval(c.watch, 2000)
    navigator.mediaDevices.addEventListener?.('devicechange', c.watch)
    if (c.myCam) preview(c)
  }

  const flip = async () => {
    const c = call
    if (!c?.myCam || !c.raw || c.flipping) return
    c.flipping = true
    const use = async back => {
      const s = await navigator.mediaDevices.getUserMedia({ video: CAMERA(back ? 'environment' : 'user') })
      const track = s.getVideoTracks()[0]
      if (call !== c) return track.stop()
      track.enabled = !c.camOff
      c.raw.addTrack(track)
      c.back = back
      await videoSender(c)?.replaceTrack(track)
      preview(c)
    }
    try {
      // Phones allow one open camera at a time, so stop the old one first.
      c.raw.getVideoTracks().forEach(t => { t.stop(); c.raw.removeTrack(t) })
      await use(!c.back).catch(() => use(c.back))
    } finally { c.flipping = false }
  }

  const videoSender = c => c.pc?.getTransceivers().find(t => t.receiver.track.kind === 'video')?.sender
  const camera = async () => {
    const c = call
    if (!c || c.flipping) return
    c.myCam = !c.myCam
    if (!c.raw) return show() // not answered yet: remembered for answering
    c.flipping = true
    try {
      if (c.myCam) {
        const track = (await navigator.mediaDevices.getUserMedia({ video: CAMERA(c.back ? 'environment' : 'user') })).getVideoTracks()[0]
        if (call !== c) return track.stop()
        c.raw.getVideoTracks().forEach(t => { c.raw.removeTrack(t); t.stop() })
        c.raw.addTrack(track)
        await videoSender(c)?.replaceTrack(track)
        preview(c)
      } else {
        await videoSender(c)?.replaceTrack(null)
        c.raw.getVideoTracks().forEach(t => { c.raw.removeTrack(t); t.stop() })
      }
    } catch (e) { c.myCam = !c.myCam; throw e }
    finally { c.flipping = false }
    send('cam', { on: c.myCam })
    show()
  }

  const create = (id, peer, state, video) => {
    call = { id, peer, state, video, myCam: !!video, theirCam: !!video, queue: [], started: Date.now() }
    call.timer = setInterval(() => {
      const c = call
      if (!c) return
      if (c.lost && Date.now() - c.beatAt > 5000) c.lost = Date.now()
      c.beatAt = Date.now()
      tick()
      if (c.linked && c.raw && ++c.beat % 3 === 0) send('cam', { on: c.myCam })
      watch(c).catch(() => {})
      if (c.state === 'calling') send('ring', { video: c.video })
      if ((c.state === 'calling' || c.state === 'incoming') && ++c.rings % 2 === 0) beep()
      if (!c.since && Date.now() - c.started > 120000) { send('end'); finish() }
      if (c.lost && Date.now() - c.lost > 30000) { send('end'); finish() }
      else if (c.pc && c.caller && c.pc.signalingState === 'have-local-offer') { if (Date.now() - c.tried > 3000) resend('offer') }
      else if (c.pc && c.caller && c.lost && Date.now() - c.tried > 6000) offer(true).catch(() => {})
      if (c.pc && !c.caller && !c.pc.remoteDescription) send('accept')
    }, 1000)
    call.rings = 0
    call.beat = 0
    call.checks = 0
    getIce()
    navigator.wakeLock?.request('screen').then(l => { if (call?.id === id) call.lock = l; else l.release() }).catch(() => {})
  }

  const start = async video => {
    if (call || starting) return
    starting = true
    for (let i = 0; i < 32 && !ready; i++) { connect(); await new Promise(r => setTimeout(r, 250)) }
    starting = false
    if (call) return
    if (!ready) return alert(`Call line did not connect. (${!window.supabase ? 'library not loaded' : !token ? 'no chat login seen' : why || 'timed out'})`)
    const from = me()
    create(crypto.randomUUID(), from === 'faizan' ? 'habiba' : 'faizan', 'calling', video)
    const id = call.id
    call.caller = true
    primeAudio(call)
    show()
    note('calling, video ' + !!video)
    await open()
    if (call?.id !== id) return
    send('ring', { video })
    // A chat message so the other phone gets a notification and call history.
    realFetch(SB + '/rest/v1/chat_messages', {
      method: 'POST',
      headers: { apikey: PUB, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: video ? '📹 Video call, open the chat to answer' : '📞 Voice call, open the chat to answer', sender: from, timestamp: Date.now(), type: 'text' }),
    }).catch(() => {})
  }

  const peer = async () => {
    const c = call
    const ice = await getIce()
    if (call !== c) throw new Error('ended')
    const pc = new RTCPeerConnection({ iceServers: ice, bundlePolicy: 'max-bundle' })
    c.pc = pc
    c.mic.getTracks().forEach(t => pc.addTrack(t, c.mic))
    // The caller always reserves a video line, so a camera can be turned on later without reconnecting.
    if (c.caller && !c.mic.getVideoTracks().length) pc.addTransceiver('video', { direction: 'sendrecv', streams: [c.mic] })
    pc.onicecandidate = e => e.candidate && send('ice', { candidate: e.candidate.toJSON() })
    pc.ontrack = e => {
      c.remote.addTrack(e.track)
      if (e.track.kind === 'audio') {
        c.audio.srcObject = new MediaStream([e.track])
        e.track.onunmute = () => play(c)
        play(c)
      } else {
        const v = c.ui.querySelector('video:not(.self)')
        v.srcObject = new MediaStream([e.track])
        v.play().catch(() => {})
      }
    }
    pc.onconnectionstatechange = () => {
      if (call !== c) return
      note('link ' + pc.connectionState)
      if (pc.connectionState === 'connected') { c.linked = true; c.lost = 0; play(c); if (!c.speaker) ctx?.suspend().catch(() => {}) }
      if (['disconnected', 'failed'].includes(pc.connectionState)) { c.lost ||= Date.now(); c.tried = Date.now() - 4000 }
      tick()
    }
    return pc
  }
  // The stored description includes the candidates found so far.
  const resend = type => {
    const d = call?.pc?.localDescription
    if (d?.type !== type) return
    call.tried = Date.now()
    send(type, { sdp: { type, sdp: d.sdp } })
  }
  const offer = async restart => {
    const c = call
    c.tried = Date.now()
    const o = await c.pc.createOffer({ iceRestart: !!restart })
    await c.pc.setLocalDescription(o)
    send('offer', { sdp: { type: o.type, sdp: o.sdp } })
  }

  const accept = async () => {
    const c = call
    c.state = 'connecting'
    primeAudio(c)
    show()
    await open()
    await peer()
    send('accept')
  }

  // Speaker: play the other voice through Web Audio, louder, on the phone's loudspeaker.
  const speaker = async () => {
    const c = call
    if (!c?.audio?.srcObject?.getAudioTracks().length) return
    c.speaker = !c.speaker
    show()
    if (c.speaker) {
      const a = audioCtx()
      await a.resume()
      if (call !== c || !c.speaker) return
      if (a.state !== 'running') { c.speaker = false; show(); return }
      const gain = a.createGain(), limit = a.createDynamicsCompressor()
      gain.gain.value = 3
      c.boost = a.createMediaStreamSource(c.audio.srcObject)
      c.boost.connect(gain).connect(limit).connect(a.destination)
      c.boostEnd = limit
      c.audio.muted = true
    } else {
      c.boost?.disconnect()
      c.boostEnd?.disconnect()
      c.audio.muted = false
    }
    note('speaker ' + (c.speaker ? 'on' : 'off'))
  }

  const ended = new Set()
  const finish = (stay) => {
    const c = call
    if (!c) return
    call = null
    ended.add(c.id)
    clearInterval(c.timer)
    c.pc?.close()
    clearInterval(c.routeTimer)
    navigator.mediaDevices?.removeEventListener?.('devicechange', c.watch)
    c.mic?.getTracks().forEach(t => t.stop())
    c.raw?.getTracks().forEach(t => t.stop())
    cancelAnimationFrame(c.raf)
    c.boost?.disconnect()
    c.boostEnd?.disconnect()
    if (c.audio) { c.audio.srcObject = null; c.audio.remove() }
    try { if (navigator.audioSession) navigator.audioSession.type = 'auto' } catch {}
    ctx?.suspend().catch(() => {})
    if (!c.since) note('ended before audio, ' + c.state)
    c.lock?.release().catch(() => {})
    c.ui?.remove()
    unguard()
    // Whenever a call ends, show the home screen, never the chat.
    if (!stay) goHome()
  }
  const fail = err => {
    if (!call || err?.message === 'ended') return
    note('error ' + err?.name + ' ' + err?.message)
    const denied = err?.name === 'NotAllowedError'
    send('end'); finish(true)
    setTimeout(goHome)
    alert(denied ? 'Please allow the microphone and camera to make calls.' : err?.name === 'NotFoundError' ? 'No microphone or camera was found on this phone.' : err?.name === 'NotReadableError' ? 'The microphone or camera is being used by another app. Close it and try again.' : !navigator.mediaDevices ? 'This browser does not support calls.' : `The call could not connect. (${err?.name}: ${err?.message})`)
  }
  // Switching apps must not end a call; only really closing the page does.
  window.addEventListener('pagehide', e => { if (call && !e.persisted) { send('end'); finish(true) } })
  try { navigator.mediaSession?.setActionHandler('hangup', () => { if (call) { send('end'); finish() } }) } catch {}

  const onSignal = async m => {
    const mine = me()
    if (m.from === mine) {
      // Answered or declined on another device of mine.
      if (call?.id === m.id && call.state === 'incoming' && (m.type === 'accept' || m.type === 'decline')) finish(true)
      return
    }
    // Only a phone that really had this call, and has ended it, answers.
    if (m.type === 'check' && ended.has(m.id)) return send('end', { id: m.id })
    if (m.type === 'ring') {
      if (call?.id === m.id) return
      // Both pressed call at once: one side answers the other.
      if (call?.state === 'calling' && mine === 'habiba') finish(true)
      if (call) return send('busy', { id: m.id })
      create(m.id, m.from, 'incoming', m.video)
      show(); beep()
      send('ringing')
      note('incoming ring')
      return
    }
    const c = call
    if (!c || c.id !== m.id) return
    if (m.type === 'ringing' && !c.rang) { c.rang = true; note('other phone is ringing'); tick() }
    if (m.type === 'accept' && c.state === 'calling' && c.mic) { c.state = 'connecting'; show(); await peer(); await offer() }
    if (m.type === 'cam' && c.theirCam !== !!m.on) { c.theirCam = !!m.on; show() }
    if (m.type === 'repair') {
      // The other phone hears nothing from this one.
      repairMic(c, 'other phone hears nothing')
      if (m.restart && c.caller && c.pc?.signalingState === 'stable') offer(true).catch(() => {})
    }
    if (m.type === 'offer' && c.pc) {
      if (c.pc.remoteDescription?.sdp === m.sdp.sdp) resend('answer')
      else {
        await c.pc.setRemoteDescription(m.sdp)
        const vt = c.pc.getTransceivers().find(t => t.receiver.track.kind === 'video')
        if (vt) vt.direction = 'sendrecv'
        const a = await c.pc.createAnswer()
        await c.pc.setLocalDescription(a)
        send('answer', { sdp: { type: a.type, sdp: a.sdp } })
      }
    }
    if (m.type === 'answer' && c.pc?.signalingState === 'have-local-offer') await c.pc.setRemoteDescription(m.sdp)
    if (m.type === 'ice') c.queue.push(m.candidate)
    if (c.pc?.remoteDescription) for (const x of c.queue.splice(0)) await c.pc.addIceCandidate(x).catch(() => {})
    if (m.type === 'decline' || m.type === 'busy' || m.type === 'end') finish()
  }

  // ---- Buttons in the + menu ----
  const PHONE = '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>'
  const CAM = '<rect x="3" y="6" width="12" height="12" rx="2"/><path d="M15 10l6-3v10l-6-3"/>'
  new MutationObserver(() => {
    const menu = document.querySelector('.ig-plus')
    if (!menu || menu.querySelector('[data-testid="voice-call"]')) return
    for (const [id, label, icon, video] of [['voice-call', 'Voice call', PHONE, false], ['video-call', 'Video call', CAM, true]]) {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'ig-plus-item'
      b.dataset.testid = id
      b.innerHTML = `<span class="ig-plus-icon"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round">${icon}</svg></span><span class="ig-plus-label">${label}</span>`
      b.onclick = () => { document.querySelector('.ig-plus-scrim')?.click(); audioCtx(); start(video).catch(fail) }
      menu.appendChild(b)
    }
  }).observe(document.body, { childList: true, subtree: true })
})()

// "Us" themes: the same sticker wallpaper, in the same places, on new backgrounds.
;(async () => {
  const app = await import('/secret-chat-app/assets/index-pushfix1.js')
  const themes = app.g, groups = app._
  if (!Array.isArray(themes) || !Array.isArray(groups) || themes.some(t => t.group === 'Us')) return
  const pic = 'https://thcorbmxxnverahxtvox.supabase.co/storage/v1/object/public/chat-media/sticker/custom/h-cb054fb368ae74713ad3b21b91c8c856.png'
  const tile = (shape, color) => `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120' fill='none' stroke='${color}' stroke-width='2' stroke-linecap='round'>${shape}</svg>`)}")`
  const heart = (x, y) => `<path transform='translate(${x} ${y})' d='M20 34C6 24 0 17 2 9C5 0 17 1 20 9C23 1 35 0 38 9C40 17 34 24 20 34Z'/>`
  const spark = (x, y) => `<path transform='translate(${x} ${y})' d='M8 0v5M8 11v5M0 8h5M11 8h5'/>`
  const hearts = c => tile(heart(12, 14) + spark(58, 8) + heart(68, 72) + spark(20, 84), c)
  const stars = c => tile(spark(14, 18) + spark(72, 40) + spark(34, 86) + `<circle cx='96' cy='100' r='2'/><circle cx='60' cy='12' r='1.5'/>`, c)
  const flowers = c => tile(`<g transform='translate(30 30)'><circle r='5'/><circle cy='-11' r='6'/><circle cy='11' r='6'/><circle cx='-11' r='6'/><circle cx='11' r='6'/></g><g transform='translate(90 88) scale(.7)'><circle r='5'/><circle cy='-11' r='6'/><circle cy='11' r='6'/><circle cx='-11' r='6'/><circle cx='11' r='6'/></g>`, c)
  const make = (id, name, pattern, from, to, out, dark) => ({
    id: 'us-' + id, name, group: 'Us', mode: dark ? undefined : 'light', wallpaper: pic,
    bg: `${pattern ? pattern + ' repeat, ' : ''}linear-gradient(180deg, ${from} 0%, ${to} 100%)`,
    inBg: dark ? '#2b2530' : '#ffffff', outBg: out, accent: out,
  })
  // I Heart You with the sticker sitting inside each heart.
  const heartStyle = document.createElement('style')
  heartStyle.textContent = '.ig-wallpaper img[src$="#heart"]{box-sizing:border-box;aspect-ratio:1;object-fit:contain;padding:4% 7% 6% 3.5%;background:url(/secret-chat-app/wallpapers/iheart.png) center/contain no-repeat}'
  document.head.appendChild(heartStyle)
  const base = themes.find(t => t.id === 'iheartyou')
  if (base) themes.push({ ...base, id: 'us-iheart', name: 'I Heart Us', group: 'Us', wallpaper: pic + '#heart' })
  themes.push(
    make('hearts', 'Us · Hearts', hearts('#a3243b'), '#fffdf9', '#fbe6e2', '#d61f3c'),
    make('pink', 'Us · Pink Love', hearts('#ffffff'), '#ffc2d6', '#ff8fb1', '#e0356f'),
    make('flowers', 'Us · Flowers', flowers('#d9779b'), '#fff7ee', '#ffe3ec', '#c84b7a'),
    make('sky', 'Us · Sky', stars('#ffffff'), '#bfe3ff', '#e9f6ff', '#2f7fd6'),
    make('lilac', 'Us · Lilac', hearts('#9b7ad6'), '#f6f0ff', '#e4d6ff', '#7c5cff'),
    make('mint', 'Us · Mint', flowers('#4f9f78'), '#f3fff8', '#d3f2e2', '#238a5c'),
    make('night', 'Us · Starry Night', stars('#f6d98b'), '#0b1030', '#241a4a', '#6c5ce7', true),
    make('wine', 'Us · Red Velvet', hearts('#8f2a40'), '#2a0610', '#120207', '#d61f3c', true),
  )
  groups.unshift('Us')
})().catch(() => {})
