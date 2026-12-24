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
  let token = null, client = null, channel = null, ready = false, call = null, why = '', starting = false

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
    connect()
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !call) reconnect() })
  const connect = () => {
    if (channel && !ready && !call && Date.now() - joined > 12000) return reconnect()
    if (channel || !token || !window.supabase) return
    joined = Date.now()
    loadNames()
    loadFinder()
    client = window.supabase.createClient(SB, PUB, {
      accessToken: async () => token,
    })
    client.realtime.setAuth(token)
    channel = client.channel('calls', { config: { private: true, broadcast: { self: false } } })
    channel.on('broadcast', { event: 's' }, ({ payload }) => onSignal(payload).catch(fail))
    channel.subscribe((status, err) => { ready = status === 'SUBSCRIBED'; why = ready ? '' : err?.message || status; note('line ' + (ready ? 'ready' : why)) })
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
.vc-btn:active i{transform:scale(.92)}.vc-btn[data-on] i{background:#fff;color:#222}.vc-btn.red i{background:#e5383b}.vc-btn.green i{background:#2fb457}.vc-btn *{pointer-events:none}
.vc-media{position:absolute;inset:0;background:#000}.vc-media video{width:100%;height:100%;object-fit:cover}
.vc-media canvas{position:absolute;right:14px;top:calc(env(safe-area-inset-top) + 14px);width:110px;border-radius:16px;z-index:3}
.vc-media canvas[data-front]{transform:scaleX(-1)}
.vc.video:not(.live) .vc-media canvas{inset:0;width:100%;height:100%;object-fit:cover;border-radius:0}
.vc.video.live .vc-head{align-self:flex-start;text-align:left}.vc.video.live h2{margin-top:0}
.vc-glow{position:absolute;inset:0;z-index:2;pointer-events:none;opacity:0;transition:opacity .35s ease;background:radial-gradient(ellipse 75% 62% at 50% 45%,#fff4e200 52%,#fff4e2b8 78%,#fff8ee 100%);box-shadow:inset 0 0 60px 22px #fff6e8}
.vc.flash .vc-glow{opacity:1}`
  document.head.appendChild(css)

  const ICONS = {
    mute: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
    speaker: '<path d="M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12"/>',
    camera: '<rect x="3" y="6" width="12" height="12" rx="2"/><path d="M15 10l6-3v10l-6-3"/>',
    flip: '<path d="M4 9a8 8 0 0 1 14-3l2 2M20 4v4h-4M20 15a8 8 0 0 1-14 3l-2-2M4 20v-4h4"/>',
    flash: '<path d="M13 2L4 14h6l-1 8 9-12h-6z"/>',
    phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
    end: '<path d="M3 15c5-6 13-6 18 0l-3 3-3-2v-3c-2-.7-4-.7-6 0v3l-3 2z"/>',
  }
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
        btn('speaker', 'Speaker', 'speaker', c.speaker) +
        (c.video ? btn('camera', 'Camera off', 'camera', c.camOff) + btn('flip', 'Flip', 'flip') + (c.back ? '' : btn('flash', 'Flash', 'flash', c.flash)) : '') +
        btn('end', 'End', 'end', 0, 'red')
    if (c.view && !c.view.isConnected) media.appendChild(c.view)
    c.ui.onclick = e => {
      const a = e.target.dataset.a
      if (a === 'accept') accept().catch(fail)
      if (a === 'decline') { send('decline'); finish() }
      if (a === 'end') { send('end'); finish() }
      if (a === 'hear') c.audio?.play().then(() => { c.silent = false; show() }).catch(() => {})
      if (a === 'mute') { c.muted = !c.muted; c.mic?.getAudioTracks().forEach(t => { t.enabled = !c.muted }); show() }
      if (a === 'speaker') speaker().catch(() => {})
      if (a === 'camera') { c.camOff = !c.camOff; show() }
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

  // ---- Camera frames ----
  const VISION = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14'
  const MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'
  let finder = null
  const loadFinder = () => finder ||= (async () => {
    const v = await import(VISION + '/vision_bundle.mjs')
    const files = await v.FilesetResolver.forVisionTasks(VISION + '/wasm')
    return v.FaceLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: MODEL, delegate: 'CPU' }, runningMode: 'VIDEO', numFaces: 2 })
  })().catch(() => { finder = null; return null })

  const VERT = 'attribute vec2 p;varying vec2 v;void main(){v=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}'
  const FRAG = `precision highp float;varying vec2 v;uniform sampler2D t;uniform vec2 size;uniform vec4 c[2],d[2];uniform float light;
  void main(){
    vec2 px=v*size;
    for(int i=0;i<2;i++){
      float k=d[i].z; if(k<=0.) continue;
      vec2 down=d[i].xy, side=vec2(down.y,-down.x), q=px-c[i].xy;
      float x=dot(q,side), y=dot(q,down), r=x*x/(c[i].z*c[i].z)+y*y/(c[i].w*c[i].w);
      if(r<1.) px+=side*x*k*(1.-smoothstep(.3,1.,r));
    }
    vec3 col=texture2D(t,px/size).rgb;
    gl_FragColor=vec4(1.-pow(1.-col,vec3(light)),1.);
  }`

  // Draws the camera into a canvas; that canvas is both the small self view and what is sent.
  const studio = async (stream) => {
    const c = call
    const video = Object.assign(document.createElement('video'), { muted: true, playsInline: true, srcObject: new MediaStream(stream.getVideoTracks()) })
    await video.play()
    let found = null
    loadFinder().then(f => { found = f; note(f ? 'camera tools ready' : 'camera tools failed') })
    const view = document.createElement('canvas')
    view.width = video.videoWidth; view.height = video.videoHeight
    view.dataset.front = ''
    const gl = view.getContext('webgl')
    const pr = gl.createProgram()
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
      const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh); gl.attachShader(pr, sh)
    }
    gl.linkProgram(pr); gl.useProgram(pr)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
    const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    const U = n => gl.getUniformLocation(pr, n)
    let faces = [], last = 0
    const shape = (w, h) => {
      const out = found.detectForVideo(video, performance.now()).faceLandmarks || []
      const next = out.map(m => {
        const P = i => [m[i].x * w, m[i].y * h], dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
        const top = P(168), base = P(2), len = dist(top, base) || 1, half = dist(P(129), P(358)) / 2
        const down = [(base[0] - top[0]) / len, (base[1] - top[1]) / len]
        const l = dist(P(4), P(234)), r = dist(P(4), P(454))
        const turn = Math.abs(l - r) / (l + r)
        const n = { x: top[0] + (base[0] - top[0]) * 0.7, y: top[1] + (base[1] - top[1]) * 0.7, rx: half * 1.9, ry: len * 0.85, dx: down[0], dy: down[1],
          k: 0.087 * Math.max(0, Math.min(1, 1 - (turn - 0.25) / 0.3)) }
        const old = faces.find(f => Math.hypot(f.x - n.x, f.y - n.y) < n.rx * 3)
        if (!old) { n.k *= 0.3; return n }
        // Calm jitter when still; follow at once when the phone or head moves.
        const a = Math.min(1, 0.45 + Math.hypot(n.x - old.x, n.y - old.y) / n.rx * 4)
        for (const key of ['x', 'y', 'rx', 'ry', 'dx', 'dy']) n[key] = old[key] + (n[key] - old[key]) * a
        n.k = old.k + (n.k - old.k) * 0.3
        return n
      })
      faces = next
    }
    const draw = now => {
      if (call !== c) return video.srcObject = null
      c.raf = requestAnimationFrame(draw)
      if (now - last < 30 || video.readyState < 2) return
      last = now
      const w = video.videoWidth, h = video.videoHeight
      if (view.width !== w || view.height !== h) { view.width = w; view.height = h; faces = [] }
      try { if (found) { shape(w, h); if (faces.length && !c.seen) { c.seen = 1; note('face found') } } }
      catch (e) { faces = []; if (!c.shapeError) { c.shapeError = 1; note('frame error ' + e.message) } }
      const cs = new Float32Array(8), ds = new Float32Array(8)
      faces.slice(0, 2).forEach((f, i) => { cs.set([f.x, f.y, f.rx, f.ry], i * 4); ds.set([f.dx, f.dy, f.k, 0], i * 4) })
      gl.viewport(0, 0, w, h)
      gl.uniform2f(U('size'), w, h); gl.uniform4fv(U('c[0]'), cs); gl.uniform4fv(U('d[0]'), ds)
      gl.uniform1f(U('light'), 1.12)
      if (c.camOff) { gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); return }
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, video)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    }
    c.view = view
    c.source = video
    show()
    draw(performance.now())
    return new MediaStream([...stream.getAudioTracks(), ...view.captureStream(30).getVideoTracks()])
  }

  const primeAudio = c => {
    c.audio = document.createElement('audio')
    c.audio.autoplay = true
    c.audio.setAttribute('playsinline', '')
    document.body.appendChild(c.audio)
    c.remote = new MediaStream()
    c.audio.srcObject = c.remote
    c.audio.play().catch(() => {})
    navigator.mediaDevices.enumerateDevices().then(all => { c.outputs = c.audio.setSinkId && all.find(d => d.kind === 'audiooutput' && /speaker/i.test(d.label))?.deviceId }).catch(() => {})
  }
  const play = c => c.audio.play().then(() => { if (c.silent) { c.silent = false; show() } })
    .catch(e => { if (e.name !== 'AbortError') { c.silent = true; note('playback blocked ' + e.name); show() } })

  // Relay details are fetched early so answering is quick.
  let iceCache = null, iceAt = 0
  const getIce = () => {
    if (iceCache && Date.now() - iceAt < 3600000) return iceCache
    iceAt = Date.now()
    return iceCache = realFetch(TURN, { method: 'POST', headers: { Authorization: 'Bearer ' + token } })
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

  const open = async () => {
    const c = call
    const raw = await getMedia(c.video)
    if (call !== c) { raw.getTracks().forEach(t => t.stop()); throw new Error('ended') }
    c.raw = raw
    c.mic = c.video ? await studio(raw) : raw
    if (call !== c) throw new Error('ended')
  }

  const flip = async () => {
    const c = call
    if (!c?.source || c.flipping) return
    c.flipping = true
    const facing = c.back ? 'user' : 'environment'
    try {
      c.raw.getVideoTracks().forEach(t => { t.stop(); c.raw.removeTrack(t) })
      const s = await navigator.mediaDevices.getUserMedia({ video: CAMERA(facing) })
      if (call !== c) return s.getTracks().forEach(t => t.stop())
      c.raw.addTrack(s.getVideoTracks()[0])
      c.back = !c.back
      c.source.srcObject = s
      await c.source.play()
      if (c.back) delete c.view.dataset.front
      else c.view.dataset.front = ''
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
      else if (c.lost && c.caller && Date.now() - c.tried > 6000) offer(true).catch(() => {})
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
        const v = c.ui.querySelector('video')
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
    alert(denied ? 'Please allow the microphone and camera to make calls.' : `The call could not connect. (${err?.name}: ${err?.message})`)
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
      if (m.video) loadFinder()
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
      await c.pc.setRemoteDescription(m.sdp)
      const a = await c.pc.createAnswer()
      await c.pc.setLocalDescription(a)
      send('answer', { sdp: { type: a.type, sdp: a.sdp } })
    }
    if (m.type === 'answer' && c.pc) await c.pc.setRemoteDescription(m.sdp)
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
    loadFinder()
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
