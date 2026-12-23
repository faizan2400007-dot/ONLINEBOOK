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

// Private voice calls.
;(() => {
  const SB = 'https://thcorbmxxnverahxtvox.supabase.co'
  const PUB = 'sb_publishable_N_i2Pi0HLWBykTIS1RI1KA_lhA4jJSR'
  const TURN = 'https://call-turn.faizmus30.workers.dev'
  const LIB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.58.0/dist/umd/supabase.js'
  let token = null, client = null, channel = null, ready = false, call = null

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

  const connect = () => {
    if (channel || !token || !window.supabase) return
    client = window.supabase.createClient(SB, PUB, {
      accessToken: async () => token,
    })
    client.realtime.setAuth(token)
    channel = client.channel('calls', { config: { private: true, broadcast: { self: false } } })
    channel.on('broadcast', { event: 's' }, ({ payload }) => onSignal(payload).catch(fail))
    channel.subscribe(status => { ready = status === 'SUBSCRIBED' })
  }
  const lib = document.createElement('script')
  lib.src = LIB
  document.head.appendChild(lib)
  setInterval(connect, 1000)

  // ---- Screen ----
  const css = document.createElement('style')
  css.textContent = `.vc{position:fixed;inset:0;z-index:99999;background:linear-gradient(#3a1020,#0b0508);color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:calc(env(safe-area-inset-top) + 70px) 20px calc(env(safe-area-inset-bottom) + 50px);font:16px -apple-system,sans-serif}
.vc h2{font-size:30px;margin:0 0 8px;text-align:center}.vc p{opacity:.75;margin:0;text-align:center}
.vc-row{display:flex;gap:28px}.vc button{width:76px;height:76px;border-radius:50%;border:0;background:#ffffff26;color:#fff;font-size:13px}
.vc button[data-on]{background:#fff;color:#222}.vc .red{background:#e5383b}.vc .green{background:#2fb457}`
  document.head.appendChild(css)

  const show = () => {
    const c = call
    if (!c) return
    if (!c.ui) { c.ui = document.createElement('div'); c.ui.className = 'vc'; document.body.appendChild(c.ui) }
    const name = c.peer === 'habiba' ? 'Habiba' : 'Faizan'
    c.ui.innerHTML = `<div><h2>${name}</h2><p class="vc-status"></p></div><div class="vc-row">${
      c.state === 'incoming'
        ? '<button class="red" data-a="decline">Decline</button><button class="green" data-a="accept">Accept</button>'
        : `<button data-a="mute"${c.muted ? ' data-on' : ''}>Mute</button><button data-a="speaker"${c.speaker ? ' data-on' : ''}>Speaker</button><button class="red" data-a="end">End</button>`}</div>`
    c.ui.onclick = e => {
      const a = e.target.dataset.a
      if (a === 'accept') accept().catch(fail)
      if (a === 'decline') { send('decline'); finish() }
      if (a === 'end') { send('end'); finish() }
      if (a === 'mute') { c.muted = !c.muted; c.mic?.getAudioTracks().forEach(t => { t.enabled = !c.muted }); show() }
      if (a === 'speaker') speaker().catch(() => {})
    }
    tick()
  }
  const tick = () => {
    const c = call, el = c?.ui?.querySelector('.vc-status')
    if (!el) return
    const s = c.since ? Math.floor((Date.now() - c.since) / 1000) : 0
    el.textContent = c.lost ? 'Reconnecting…' : c.since ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
      : c.state === 'incoming' ? 'Voice call' : c.state === 'calling' ? 'Calling…' : 'Connecting…'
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
  const getMic = () => navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
  })
  const create = (id, peer, state) => {
    call = { id, peer, state, queue: [], started: Date.now() }
    call.timer = setInterval(() => {
      const c = call
      if (!c) return
      tick()
      if (c.state === 'calling') send('ring')
      if ((c.state === 'calling' || c.state === 'incoming') && ++c.rings % 2 === 0) beep()
      if (!c.since && Date.now() - c.started > 60000) { send('end'); finish() }
      if (c.lost && Date.now() - c.lost > 30000) { send('end'); finish() }
      else if (c.lost && c.caller && Date.now() - c.tried > 6000) offer(true).catch(() => {})
    }, 1000)
    call.rings = 0
    navigator.wakeLock?.request('screen').then(l => { if (call?.id === id) call.lock = l; else l.release() }).catch(() => {})
  }

  const start = async () => {
    if (call) return
    if (!ready) return alert('Call is still connecting. Try again in a moment.')
    const from = me()
    create(crypto.randomUUID(), from === 'faizan' ? 'habiba' : 'faizan', 'calling')
    const id = call.id
    call.caller = true
    show()
    const mic = await getMic()
    if (call?.id !== id) return mic.getTracks().forEach(t => t.stop())
    call.mic = mic
    send('ring')
    // A chat message so the other phone gets a notification and call history.
    realFetch(SB + '/rest/v1/chat_messages', {
      method: 'POST',
      headers: { apikey: PUB, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '📞 Voice call', sender: from, timestamp: Date.now(), type: 'text' }),
    }).catch(() => {})
  }

  const peer = async () => {
    const c = call
    let ice = [{ urls: 'stun:stun.cloudflare.com:3478' }]
    try {
      const r = await realFetch(TURN, { method: 'POST', headers: { Authorization: 'Bearer ' + token } })
      if (r.ok) ice = [].concat((await r.json()).iceServers)
    } catch {}
    if (call !== c) throw new Error('ended')
    const pc = new RTCPeerConnection({ iceServers: ice })
    c.pc = pc
    c.mic.getTracks().forEach(t => pc.addTrack(t, c.mic))
    // Send spare copies of the audio (RED) so lost packets are less audible.
    try {
      const codecs = RTCRtpSender.getCapabilities('audio').codecs
      const rank = x => /red$/i.test(x.mimeType) ? 0 : /opus$/i.test(x.mimeType) ? 1 : 2
      pc.getTransceivers()[0].setCodecPreferences([...codecs].sort((a, b) => rank(a) - rank(b)))
    } catch {}
    pc.onicecandidate = e => e.candidate && send('ice', { candidate: e.candidate.toJSON() })
    pc.ontrack = e => {
      c.audio ||= Object.assign(new Audio(), { autoplay: true })
      c.remote = e.streams[0]
      c.audio.srcObject = c.remote
      c.audio.play().catch(() => c.ui?.addEventListener('click', () => c.audio.play(), { once: true }))
    }
    pc.onconnectionstatechange = () => {
      if (call !== c) return
      if (pc.connectionState === 'connected') { c.since ||= Date.now(); c.lost = 0; c.state = 'live' }
      if (['disconnected', 'failed'].includes(pc.connectionState)) { c.lost ||= Date.now(); c.tried = Date.now() - 4000 }
      tick()
    }
    return pc
  }
  // Higher voice bitrate with error correction.
  const hd = d => ({ type: d.type, sdp: d.sdp.replace(/useinbandfec=1/g, 'useinbandfec=1;maxaveragebitrate=64000;usedtx=0') })

  const offer = async restart => {
    const c = call
    c.tried = Date.now()
    const o = await c.pc.createOffer({ iceRestart: !!restart })
    await c.pc.setLocalDescription(o)
    send('offer', { sdp: hd(o) })
  }

  const accept = async () => {
    const c = call
    c.state = 'connecting'
    audioCtx()
    show()
    c.mic = await getMic()
    if (call !== c) return c.mic.getTracks().forEach(t => t.stop())
    await peer()
    send('accept')
  }

  const speaker = async () => {
    const c = call
    if (!c?.audio) return
    c.speaker = !c.speaker
    const outs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audiooutput')
    const named = outs.find(d => /speaker/i.test(d.label))
    if (c.audio.setSinkId && named) await c.audio.setSinkId(c.speaker ? named.deviceId : '')
    else if (c.speaker) {
      // iPhone does not let a website pick the output, so make the voice louder.
      const a = audioCtx()
      await a.resume()
      if (a.state === 'running' && c.remote) {
        c.boost = a.createMediaStreamSource(c.remote)
        const g = a.createGain(), limit = a.createDynamicsCompressor()
        g.gain.value = 2.2
        c.boost.connect(g).connect(limit).connect(a.destination)
        c.audio.muted = true
      }
    } else { c.boost?.disconnect(); c.audio.muted = false }
    show()
  }

  const finish = () => {
    const c = call
    if (!c) return
    call = null
    clearInterval(c.timer)
    c.pc?.close()
    c.mic?.getTracks().forEach(t => t.stop())
    c.boost?.disconnect()
    if (c.audio) c.audio.srcObject = null
    c.lock?.release().catch(() => {})
    c.ui?.remove()
    // After a connected call, go straight to the home screen.
    if (c.since) document.querySelector('[data-testid="chat-back-btn"]')?.click()
  }
  const fail = err => {
    if (!call || err?.message === 'ended') return
    const denied = err?.name === 'NotAllowedError'
    send('end'); finish()
    alert(denied ? 'Please allow the microphone to make calls.' : 'The call could not connect. Please try again.')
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
      create(m.id, m.from, 'incoming')
      show(); beep()
      return
    }
    const c = call
    if (!c || c.id !== m.id) return
    if (m.type === 'accept' && c.state === 'calling' && c.mic) { c.state = 'connecting'; show(); await peer(); await offer() }
    if (m.type === 'offer' && c.pc) {
      await c.pc.setRemoteDescription(m.sdp)
      const a = await c.pc.createAnswer()
      await c.pc.setLocalDescription(a)
      send('answer', { sdp: hd(a) })
    }
    if (m.type === 'answer' && c.pc) await c.pc.setRemoteDescription(m.sdp)
    if (m.type === 'ice') c.queue.push(m.candidate)
    if (c.pc?.remoteDescription) for (const x of c.queue.splice(0)) await c.pc.addIceCandidate(x).catch(() => {})
    if (m.type === 'decline' || m.type === 'busy' || m.type === 'end') finish()
  }

  // ---- Button in the + menu ----
  new MutationObserver(() => {
    const menu = document.querySelector('.ig-plus')
    if (!menu || menu.querySelector('[data-testid="voice-call"]')) return
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'ig-plus-item'
    b.dataset.testid = 'voice-call'
    b.innerHTML = '<span class="ig-plus-icon"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/></svg></span><span class="ig-plus-label">Voice call</span>'
    b.onclick = () => { document.querySelector('.ig-plus-scrim')?.click(); audioCtx(); start().catch(fail) }
    menu.appendChild(b)
  }).observe(document.body, { childList: true, subtree: true })
})()
