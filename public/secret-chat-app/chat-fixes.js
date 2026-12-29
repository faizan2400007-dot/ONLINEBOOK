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
  const vv = window.visualViewport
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
    return realFetch.apply(this, arguments)
  }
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
    steps.splice(0, steps.length - 25)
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
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !call) reconnect() })
  const connect = () => {
    if (channel && !ready && Date.now() - (downSince || joined) > (call ? 5000 : 12000)) return reconnect()
    if (channel || !token || !window.supabase) return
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
    line.subscribe((status, err) => { if (line !== channel) return; ready = status === 'SUBSCRIBED'; downSince = ready ? 0 : downSince || Date.now(); why = ready ? '' : err?.message || status; note('line ' + (ready ? 'ready' : why)) })
  }
  const lib = document.createElement('script')
  lib.src = LIB
  document.head.appendChild(lib)
  setInterval(connect, 1000)

  // ---- Screen ----
  const css = document.createElement('style')
  css.textContent = `.vc{position:fixed;inset:0;z-index:99999;background:radial-gradient(120% 80% at 50% 0,#5a1c33,#0b0508 70%);color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:calc(env(safe-area-inset-top) + 56px) 16px calc(env(safe-area-inset-bottom) + 36px);font:16px -apple-system,sans-serif;animation:vc-in .25s ease}
@keyframes vc-in{from{opacity:0;transform:scale(1.04)}}@keyframes vc-pulse{0%{box-shadow:0 0 0 0 #ff5c8d88}100%{box-shadow:0 0 0 34px #ff5c8d00}}
.vc-head{position:relative;z-index:3;text-align:center;text-shadow:0 1px 8px #000a}.vc h2{font-size:28px;margin:14px 0 6px}.vc p{opacity:.8;margin:0}
.vc-face{width:112px;height:112px;margin:0 auto;border-radius:50%;display:grid;place-items:center;font-size:44px;font-weight:600;background:linear-gradient(160deg,#ff7aa2,#c2255c);text-shadow:none}
.vc:not(.live) .vc-face{animation:vc-pulse 1.6s infinite}.vc.video .vc-face,.vc.video.live .vc-face{display:none}
.vc-row{position:relative;z-index:3;display:flex;flex-wrap:wrap;justify-content:center;gap:14px;max-width:420px}
.vc-btn{width:66px;border:0;background:none;color:#fff;font-size:12px;padding:0;display:flex;flex-direction:column;align-items:center;gap:6px;text-shadow:0 1px 4px #000}
.vc-btn i{width:60px;height:60px;border-radius:50%;display:grid;place-items:center;background:#ffffff2b;-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);transition:transform .12s,background .2s}
.vc-btn:active i{transform:scale(.92)}.vc-btn[data-on] i{background:#fff;color:#222}.vc-btn.red i{background:#e5383b}.vc-btn.green i{background:#2fb457}.vc-btn *,.vc-pick button *{pointer-events:none}.vc-pick{flex-basis:100%;display:flex;flex-direction:column;gap:6px;max-width:240px;margin:0 auto}.vc-pick button{display:flex;align-items:center;gap:10px;border:0;border-radius:14px;padding:13px 16px;background:#000a;color:#fff;font-size:15px}.vc-pick button[data-on]{background:#fff;color:#222}
.vc-media{position:absolute;inset:0;background:#000}.vc-media video{width:100%;height:100%;object-fit:cover}
.vc-media video.self{position:absolute;right:14px;top:calc(env(safe-area-inset-top) + 14px);width:110px;border-radius:16px;z-index:3}
.vc-media video.self[data-front]{transform:scaleX(-1)}
.vc.video:not(.live) .vc-media video.self{inset:0;width:100%;height:100%;object-fit:cover;border-radius:0}
.vc.video.live .vc-head{align-self:flex-start;text-align:left}.vc.video.live h2{margin-top:0}
.vc-glow{position:absolute;inset:0;z-index:2;pointer-events:none;opacity:0;transition:opacity .35s ease;background:radial-gradient(ellipse 75% 62% at 50% 45%,#fff4e200 52%,#fff4e2b8 78%,#fff8ee 100%);box-shadow:inset 0 0 60px 22px #fff6e8}
.vc.flash .vc-glow{opacity:1}`
  document.head.appendChild(css)

  const ICONS = {
    mute: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
    earpiece: '<path d="M7 3h10v18H7zM10 6h4"/>',
    bluetooth: '<path d="M7 7l10 10-5 4V3l5 4L7 17"/>',
    loud: '<path d="M4 9v6h4l5 4V5L8 9zM17 7v10M21 5v14"/>',
    wired: '<path d="M4 15v-3a8 8 0 0 1 16 0v3M4 14h3v6H4zM17 14h3v6h-3z"/>',
    speaker: '<path d="M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12"/>',
    camera: '<rect x="3" y="6" width="12" height="12" rx="2"/><path d="M15 10l6-3v10l-6-3"/>',
    flip: '<path d="M4 9a8 8 0 0 1 14-3l2 2M20 4v4h-4M20 15a8 8 0 0 1-14 3l-2-2M4 20v-4h4"/>',
    flash: '<path d="M13 2L4 14h6l-1 8 9-12h-6z"/>',
    phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
    end: '<path d="M3 15c5-6 13-6 18 0l-3 3-3-2v-3c-2-.7-4-.7-6 0v3l-3 2z"/>',
  }
  const icon = kind => ICONS[kind] ? kind : kind === 'auto' ? 'phone' : 'speaker'
  const label = (c, kind) => NAMES[kind] || (c.routes?.find(r => r.kind === kind)?.name || 'Device').replace(/[<>&"]/g, '').slice(0, 24)
  const show = () => {
    const c = call
    if (!c) return
    if (!c.ui) {
      c.ui = document.createElement('div')
      c.ui.innerHTML = '<div class="vc-media"><video autoplay playsinline muted></video></div><div class="vc-glow"></div><div class="vc-head"></div><div class="vc-row"></div>'
      if (!c.video) c.ui.firstChild.style.display = 'none'
      document.body.appendChild(c.ui)
    }
    c.ui.className = 'vc' + (c.video ? ' video' : '') + (c.flash && !c.back ? ' flash' : '') + (c.since ? ' live' : '')
    const [media, , head, row] = c.ui.children
    const name = nameOf(c.peer).replace(/[<>&]/g, '')
    head.innerHTML = `<div class="vc-face">${[...name][0] || ''}</div><h2>${name}</h2><p class="vc-status"></p>`
    const btn = (a, label, icon, on, cls = '') => `<button class="vc-btn ${cls}" data-a="${a}"${on ? ' data-on' : ''}><i><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">${ICONS[icon]}</svg></i>${label}</button>`
    row.innerHTML = c.state === 'incoming' ? btn('decline', 'Decline', 'end', 0, 'red') + btn('accept', 'Accept', 'phone', 0, 'green')
      : (c.silent ? btn('hear', 'Tap to hear', 'speaker', 0, 'green') : '') + btn('mute', 'Mute', 'mute', c.muted) +
        (c.route ? btn('output', label(c, c.route), icon(c.route), c.picker) : '') +
        (c.video ? btn('camera', 'Camera off', 'camera', c.camOff) + btn('flip', 'Flip', 'flip') + (c.back ? '' : btn('flash', 'Flash', 'flash', c.flash)) : '') +
        btn('end', 'End', 'end', 0, 'red')
    if (c.picker && c.routes && c.state !== 'incoming') row.insertAdjacentHTML('afterbegin', '<div class="vc-pick">' + c.routes.map(r =>
      `<button data-route="${r.kind.replace(/"/g, '&quot;')}"${r.kind === c.route ? ' data-on' : ''}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">${ICONS[icon(r.kind)]}</svg>${label(c, r.kind)}${r.kind === c.route ? ' ✓' : ''}</button>`).join('') + '</div>')
    if (c.view && !c.view.isConnected) media.appendChild(c.view)
    c.ui.onclick = e => {
      const a = e.target.dataset.a
      if (a === 'accept') accept().catch(fail)
      if (a === 'decline') { send('decline'); finish() }
      if (a === 'end') { send('end'); finish() }
      if (a === 'hear') c.audio?.play().then(() => { c.silent = false; show() }).catch(() => {})
      if (a === 'mute') { c.muted = !c.muted; c.mic?.getAudioTracks().forEach(t => { t.enabled = !c.muted }); show() }
      if (a === 'output') { c.picker = !c.picker; show() }
      if (e.target.dataset.route) { c.picker = false; route(c, e.target.dataset.route); show() }
      if (a === 'camera') { c.camOff = !c.camOff; c.raw?.getVideoTracks().forEach(t => { t.enabled = !c.camOff }); show() }
      if (a === 'flip') flip().then(show).catch(() => {})
      if (a === 'flash') { c.flash = !c.flash; show() }
    }
    tick()
  }
  const tick = () => {
    const c = call, el = c?.ui?.querySelector('.vc-status')
    if (!el) return
    const s = c.since ? Math.floor((Date.now() - c.since) / 1000) : 0
    el.textContent = c.lost ? 'Reconnecting…' : c.since ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
      : c.state === 'incoming' ? (c.video ? 'Video call' : 'Voice call') : c.linked ? 'Connecting audio…' : c.state === 'calling' ? (c.rang ? 'Ringing…' : 'Waiting for them to open the chat…') : 'Connecting…'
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
    if (!c.pc || c.pc.connectionState !== 'connected') return
    let got = 0, sent = 0, heard = 0, said = 0, frames = 0
    ;(await c.pc.getStats()).forEach(r => {
      if (r.type === 'inbound-rtp' && r.kind === 'audio') { got = r.packetsReceived; heard = r.totalAudioEnergy || 0 }
      if (r.type === 'outbound-rtp' && r.kind === 'audio') sent = r.packetsSent
      if (r.type === 'media-source' && r.kind === 'audio') said = r.totalAudioEnergy || 0
      if (r.type === 'inbound-rtp' && r.kind === 'video') frames = r.framesDecoded
    })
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
  // The new microphone is opened before the old one is closed, so a failure changes nothing.
  const switchMic = async (c, id) => {
    const fresh = await navigator.mediaDevices.getUserMedia({ audio: { ...AUDIO, deviceId: { exact: id } } })
    const track = fresh.getAudioTracks()[0]
    const used = track.getSettings?.().deviceId
    try {
      if (call !== c) throw new Error('ended')
      if (used && used !== id) throw new Error('other device')
      track.enabled = !c.muted
      await c.pc?.getSenders().find(x => x.track?.kind === 'audio')?.replaceTrack(track)
    } catch (e) { track.stop(); throw e }
    c.raw.getAudioTracks().forEach(t => { c.raw.removeTrack(t); t.stop() })
    c.raw.addTrack(track)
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
    const gone = c.route !== 'auto' && !list.some(r => r.kind === c.route)
    const dead = c.raw?.getAudioTracks()[0]?.readyState === 'ended'
    if (gone || dead) {
      const next = gone ? best(list) : c.route
      if (next && list.find(r => r.kind === next)?.how) await route(c, next)
      else { c.route = 'auto'; await c.audio.setSinkId?.('').catch(() => {}) }
      // A removed headset can end the microphone; never leave the call without one.
      const mic = c.raw?.getAudioTracks()[0]
      if (call === c && (!mic || mic.readyState === 'ended')) await replaceDeadMic(c).catch(() => note('mic lost'))
    }
    if (changed && call === c) show()
  }
  const replaceDeadMic = async c => {
    const track = (await navigator.mediaDevices.getUserMedia({ audio: AUDIO })).getAudioTracks()[0]
    if (call !== c) return track.stop()
    track.enabled = !c.muted
    await c.pc?.getSenders().find(x => x.track?.kind === 'audio' || !x.track)?.replaceTrack(track)
    c.raw.getAudioTracks().forEach(t => c.raw.removeTrack(t))
    c.raw.addTrack(track)
  }

  const open = async () => {
    const c = call
    try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record' } catch {}
    const raw = await getMedia(c.video)
    if (call !== c) { raw.getTracks().forEach(t => t.stop()); throw new Error('ended') }
    c.raw = raw
    c.mic = raw
    c.routes = await findRoutes(c).catch(() => [])
    await route(c, best(c.routes))
    if (call !== c) throw new Error('ended')
    c.watch = () => checkRoutes(c).catch(() => {})
    c.routeTimer = setInterval(c.watch, 2000)
    navigator.mediaDevices.addEventListener?.('devicechange', c.watch)
    if (c.video) preview(c)
  }

  const flip = async () => {
    const c = call
    if (!c?.video || !c.raw || c.flipping) return
    c.flipping = true
    const use = async back => {
      const s = await navigator.mediaDevices.getUserMedia({ video: CAMERA(back ? 'environment' : 'user') })
      const track = s.getVideoTracks()[0]
      if (call !== c) return track.stop()
      track.enabled = !c.camOff
      c.raw.addTrack(track)
      c.back = back
      await c.pc?.getSenders().find(x => x.track?.kind === 'video' || x === c.videoSender)?.replaceTrack(track)
      preview(c)
    }
    try {
      // Phones allow one open camera at a time, so stop the old one first.
      c.videoSender = c.pc?.getSenders().find(x => x.track?.kind === 'video')
      c.raw.getVideoTracks().forEach(t => { t.stop(); c.raw.removeTrack(t) })
      await use(!c.back).catch(() => use(c.back))
    } finally { c.flipping = false }
  }

  const create = (id, peer, state, video) => {
    call = { id, peer, state, video, queue: [], started: Date.now() }
    call.timer = setInterval(() => {
      const c = call
      if (!c) return
      tick()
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

  const finish = () => {
    const c = call
    if (!c) return
    call = null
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
    // After a connected call, go straight to the home screen.
    if (c.since) document.querySelector('[data-testid="chat-back-btn"]')?.click()
  }
  const fail = err => {
    if (!call || err?.message === 'ended') return
    note('error ' + err?.name + ' ' + err?.message)
    const denied = err?.name === 'NotAllowedError'
    send('end'); finish()
    alert(denied ? 'Please allow the microphone and camera to make calls.' : err?.name === 'NotFoundError' ? 'No microphone or camera was found on this phone.' : err?.name === 'NotReadableError' ? 'The microphone or camera is being used by another app. Close it and try again.' : !navigator.mediaDevices ? 'This browser does not support calls.' : `The call could not connect. (${err?.name}: ${err?.message})`)
  }
  window.addEventListener('pagehide', () => { if (call) { send('end'); finish() } })

  const onSignal = async m => {
    const mine = me()
    if (m.from === mine) {
      // Answered or declined on another device of mine.
      if (call?.id === m.id && call.state === 'incoming' && (m.type === 'accept' || m.type === 'decline')) finish()
      return
    }
    if (m.type === 'ring') {
      if (call?.id === m.id) return
      // Both pressed call at once: one side answers the other.
      if (call?.state === 'calling' && mine === 'habiba') finish()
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
    if (m.type === 'offer' && c.pc) {
      if (c.pc.remoteDescription?.sdp === m.sdp.sdp) resend('answer')
      else {
        await c.pc.setRemoteDescription(m.sdp)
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
