// Pinned messages, appearance studio (glass, colours, wallpaper photo) and heart effects.
;(() => {
  const SB = 'https://thcorbmxxnverahxtvox.supabase.co'
  const PUB = 'sb_publishable_Dc14G2ScgyzgEZw-5GjAIA_00aXfi41'
  const $ = s => document.querySelector(s)
  const make = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls || '', textContent: text || '' })
  const style = () => document.head.appendChild(document.createElement('style'))
  const local = (k, v) => { if (v === undefined) { try { return JSON.parse(localStorage.getItem(k)) } catch { return null } } localStorage.setItem(k, JSON.stringify(v)) }

  // ---- shared settings (both phones) ----
  const api = async (query, init = {}) => {
    const token = await window.chatSession?.()
    if (!token) throw new Error('signed out')
    const res = await fetch(SB + '/rest/v1/chat_settings' + query, { ...init, headers: { apikey: PUB, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', ...init.headers } })
    if (!res.ok) throw new Error('save ' + res.status)
    return init.method ? null : res.json()
  }
  const read = async key => (await api('?key=eq.' + key + '&select=value'))[0]?.value
  const write = (key, value) => api('?on_conflict=key', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify({ key, value, updated_at: new Date().toISOString() }) })

  style().textContent = `
.cp-pin{position:absolute;z-index:25;left:10px;right:10px;display:flex;align-items:center;gap:10px;padding:9px 12px;border-radius:18px;color:var(--ig-fg);font:13px var(--ig-font);text-align:left;border:1px solid #ffffff2e;background:linear-gradient(135deg,#ffffff26,#ffffff0d);-webkit-backdrop-filter:blur(22px) saturate(1.8);backdrop-filter:blur(22px) saturate(1.8);box-shadow:0 8px 24px #0006,inset 0 1px 0 #ffffff40;animation:cp-drop .35s cubic-bezier(.34,1.56,.64,1)}
.cp-pin b{display:block;font-size:11px;opacity:.7}.cp-pin span{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.cp-pin i{flex:1;min-width:0;font-style:normal}.cp-pin u{text-decoration:none;padding:4px 6px;opacity:.75}
@keyframes cp-drop{from{opacity:0;translate:0 -14px;scale:.96}}
:root[data-cp-glass] :is(.ig-hbtn,.ig-lp-menu,.ig-lp-emojis,.ig-plus,.ig-bar){background:linear-gradient(135deg,#ffffff24,#ffffff0a)!important;border:1px solid #ffffff30!important;-webkit-backdrop-filter:blur(20px) saturate(1.9)!important;backdrop-filter:blur(20px) saturate(1.9)!important;box-shadow:0 8px 28px #0005,inset 0 1px 0 #ffffff45,inset 0 -1px 0 #ffffff12!important}
:root[data-cp-glass] .ig-row[data-side=in] .ig-bubble{background:linear-gradient(135deg,#ffffff2b,#ffffff12)!important;box-shadow:inset 0 1px 0 #ffffff33}
:root[data-cp-glass] .ig-row[data-side=out] .ig-bubble{box-shadow:inset 0 1px 0 #ffffff59,inset 0 -6px 14px #0000001f,0 3px 12px #0003}
.ig-voice[data-playing=true] .ig-wave-bar[data-on]{animation:cp-wave .7s ease-in-out infinite alternate}
.ig-voice .ig-wave-bar:nth-child(3n)[data-on]{animation-delay:-.25s}.ig-voice .ig-wave-bar:nth-child(3n+1)[data-on]{animation-delay:-.5s}
@keyframes cp-wave{to{scale:1 .55}}
.ig-voice-speed{border:0;border-radius:10px;min-width:32px;padding:3px 5px;font:700 11px var(--ig-font);color:inherit;background:#ffffff30;flex-shrink:0}
.cp-dim{position:fixed;inset:0;z-index:98000;background:#0006;display:flex;align-items:flex-end;justify-content:center}
.cp-sheet{width:100%;max-width:480px;max-height:78%;overflow:auto;padding:18px 16px calc(env(safe-area-inset-bottom) + 18px);border-radius:28px 28px 0 0;color:#fff;font:14px var(--ig-font);background:#1c1c22cc;-webkit-backdrop-filter:blur(30px) saturate(1.8);backdrop-filter:blur(30px) saturate(1.8);border-top:1px solid #ffffff33;animation:cp-up .35s cubic-bezier(.22,.9,.32,1)}
@keyframes cp-up{from{translate:0 100%}}
.cp-sheet h3{margin:0 0 4px;font-size:18px}.cp-sheet h4{margin:16px 0 8px;font-size:12px;opacity:.65;text-transform:uppercase}
.cp-row{display:flex;flex-wrap:wrap;gap:10px}.cp-sheet button{border:0;color:#fff;background:#ffffff1c;border-radius:14px;padding:11px 14px;font:inherit;cursor:pointer}
.cp-sheet button.cp-dot{width:44px;height:44px;border-radius:50%;padding:0;border:2px solid #ffffff40}.cp-sheet button[data-on]{outline:3px solid #fff;outline-offset:1px}
.cp-float{position:fixed;z-index:97000;pointer-events:none;font-size:30px;animation:cp-float 1.5s ease-out forwards}
@keyframes cp-float{0%{opacity:0;scale:.3}15%{opacity:1;scale:1.25}100%{opacity:0;translate:var(--dx) -46vh;rotate:var(--r);scale:.9}}
@media (prefers-reduced-motion:reduce){.cp-pin,.cp-sheet{animation:none}.cp-float{display:none}.ig-voice .ig-wave-bar{animation:none!important}}`

  // ---- appearance ----
  const LOOKS = { default: null, rose: ['#ff5f8f', '#ff2d78'], sunset: ['#ff9a5a', '#ff3d77'], violet: ['#a26bff', '#5b5bff'], ocean: ['#2fc6ff', '#2a6bff'], mint: ['#2fd9a4', '#0e9f8a'], gold: ['#f7c35f', '#e0822f'], night: ['#4a4a5e', '#23232f'], insta: ['#feda75', '#d62976', '#4f5bd5'], love: ['#ff4fa3', '#e0338c'] }
  // Our own glossy-heart wallpaper, drawn here so nothing needs downloading.
  const heart = (x, y, s, r, o) => `<g transform='translate(${x} ${y}) rotate(${r}) scale(${s})' opacity='${o}'><path d='M0 30C-50-5-55-45-27-52C-12-55-2-45 0-36C2-45 12-55 27-52C55-45 50-5 0 30Z' fill='url(%23h)'/><ellipse cx='-27' cy='-36' rx='11' ry='7' transform='rotate(-35 -27 -36)' fill='white' opacity='.22'/></g>`
  const LOVE = `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 390 780' preserveAspectRatio='xMidYMid slice'><defs><radialGradient id='h' cx='35%25' cy='25%25' r='90%25'><stop offset='0' stop-color='%23d457cf'/><stop offset='1' stop-color='%23671a78'/></radialGradient><linearGradient id='b' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='%231d0324'/><stop offset='.3' stop-color='%236d1a6e'/><stop offset='.72' stop-color='%23521463'/><stop offset='1' stop-color='%231e042c'/></linearGradient></defs><rect width='390' height='780' fill='url(%23b)'/>${heart(45, 250, 2.3, -18, .85)}${heart(150, 320, .9, 16, .9)}${heart(70, 470, 3.1, 12, .7)}${heart(330, 160, 1.2, 20, .45)}${heart(320, 590, 2.6, -14, .6)}${heart(130, 670, 1.1, -24, .75)}</svg>")`
  const paint = style()
  let look = { glass: true, colour: 'love', wall: 'love', ...local('cp-look') }
  const apply = () => {
    document.documentElement.toggleAttribute('data-cp-glass', look.glass)
    const c = LOOKS[look.colour]
    let css = ''
    if (c) css += `:root,.ig-app,.ig-chat{--ig-out-paint:linear-gradient(160deg,${c.join(',')})!important;--ig-out-fg:#fff!important;--ig-accent:${c[c.length - 1]}!important;--ig-blue:${c[c.length - 1]}!important}`
    if (/^https:\/\/media\.onlinestory\.site\/[\w\-./%]+$/.test(look.wall || '')) css += `.ig-wallpaper{background:#000 url("${look.wall}") center/cover!important}.ig-wallpaper>*{visibility:hidden}`
    const love = look.wall === 'love'
    if (love) css += `.ig-wallpaper{background:${LOVE} center/cover!important}.ig-wallpaper>*{visibility:hidden}
.ig-app{--ig-bg:#1d0324}
:root .ig-app .ig-bar{background:#2c0d36e6!important;border-color:#ffffff1f!important}.ig-cam{background:#ec2f86!important;color:#fff!important}
.ig-row[data-side=in] .ig-bubble{background:#5a2266e6!important;color:#fff!important}`
    css += `.ig-input:focus,.ig-input:focus-visible{outline:0!important;box-shadow:none!important}`
    paint.textContent = css
    const colour = love ? '#1d0324' : '#000000'
    paint.textContent += `html,body,#root{background:${colour}!important}`
    frame(colour)
  }
  // Colour the page around the chat too, so no light strip shows by the clock or keyboard.
  let was = null
  const frame = colour => {
    try {
      const doc = window.parent.document
      if (window.parent === window) return
      let meta = doc.querySelector('meta[name=theme-color]')
      was ||= { html: doc.documentElement.style.background, body: doc.body.style.background, theme: meta?.content }
      doc.documentElement.style.background = doc.body.style.background = colour
      let css = doc.getElementById('cp-frame')
      if (!css) { css = doc.createElement('style'); css.id = 'cp-frame'; doc.head.appendChild(css) }
      css.textContent = `.secret-chat-shell,.secret-chat-frame{background:${colour}!important}`
      if (meta) meta.content = colour
    } catch {}
  }
  addEventListener('pagehide', () => {
    try {
      const doc = window.parent.document, meta = doc.querySelector('meta[name=theme-color]')
      doc.getElementById('cp-frame')?.remove()
      if (!was) return
      doc.documentElement.style.background = was.html; doc.body.style.background = was.body
      if (meta && was.theme) meta.content = was.theme
    } catch {}
  })
  const save = change => {
    Object.assign(look, change); local('cp-look', look); apply()
    write('cp_look', look).catch(() => alert('Saved on this phone, but could not share it. Check the internet.'))
  }

  const studio = () => {
    const dim = make('div', 'cp-dim'), sheet = make('div', 'cp-sheet')
    dim.onclick = e => { if (e.target === dim) dim.remove() }
    const draw = () => {
      sheet.textContent = ''
      sheet.append(make('h3', '', 'Appearance Studio'), make('div', '', 'Changes show on both phones.'))
      const section = title => { const row = make('div', 'cp-row'); sheet.append(make('h4', '', title), row); return row }
      const button = (row, text, on, act, cls) => { const b = make('button', cls, text); if (on) b.setAttribute('data-on', ''); b.onclick = act; row.appendChild(b); return b }
      const glass = section('Style')
      button(glass, 'Liquid glass', look.glass, () => { save({ glass: true }); draw() })
      button(glass, 'Classic', !look.glass, () => { save({ glass: false }); draw() })
      button(glass, '💜 Love theme', look.wall === 'love', () => { save({ glass: true, colour: 'love', wall: 'love' }); draw() })
      const colours = section('Bubble colour')
      for (const [name, c] of Object.entries(LOOKS)) {
        const b = button(colours, c ? '' : 'Theme', look.colour === name, () => { save({ colour: name }); draw() }, c ? 'cp-dot' : '')
        b.title = name
        if (c) b.style.background = `linear-gradient(160deg,${c.join(',')})`
      }
      const wall = section('Wallpaper photo')
      const pick = Object.assign(make('input'), { type: 'file', accept: 'image/*', hidden: true })
      pick.onchange = async () => {
        const file = pick.files[0]
        if (!file) return
        try {
          const out = await window.chatMedia.prepare(file, 'small', async () => null)
          const who = localStorage.getItem('hb_chat_sender') === 'habiba' ? 'habiba' : 'faizan'
          const key = `image/${who}/wall-${Date.now()}.jpg`
          const done = await window.chatMedia.upload(key, out.blob, 'image/jpeg', window.chatSession)
          if (done.error) throw new Error(done.error.message)
          save({ wall: 'https://media.onlinestory.site/chat-media/' + key }); draw()
        } catch { alert('Could not set that photo.') }
      }
      button(wall, 'Choose photo', false, () => pick.click())
      button(wall, 'Use theme wallpaper', !look.wall, () => { save({ wall: null }); draw() })
      wall.appendChild(pick)
      const end = section('')
      button(end, 'Reset to original', false, () => { save({ glass: false, colour: 'default', wall: null }); draw() })
      button(end, 'Done', false, () => dim.remove())
    }
    draw(); dim.appendChild(sheet); document.body.appendChild(dim)
  }

  // ---- pinned messages ----
  const marks = style()
  let pins = local('cp-pins') || [], shown = 0, held = null
  const clean = s => String(s || '').replace(/["\\\n]/g, '')
  const banner = () => {
    marks.textContent = pins.map(p => `[data-testid="msg-${clean(p.id)}"] .ig-bubble-col::before{content:"📌 Pinned";font-size:10px;opacity:.75;display:block;padding:0 4px 2px}`).join('')
    const head = $('[data-testid=chat-header]'), old = $('.cp-pin')
    if (!pins.length || !head) return old?.remove()
    shown %= pins.length
    const p = pins[shown], top = head.offsetTop + head.offsetHeight + 4 + 'px'
    const sign = p.id + '|' + pins.length + '|' + top
    if (old?.dataset.sign === sign) return
    old?.remove()
    const bar = make('div', 'cp-pin'), body = make('i'), off = make('u', '', '✕')
    bar.dataset.sign = sign; bar.style.top = top
    body.append(make('b', '', `Pinned message${pins.length > 1 ? ` ${shown + 1} of ${pins.length}` : ''}`), make('span', '', p.text))
    bar.append(make('div', '', '📌'), body, off)
    body.onclick = () => { window.chatJump?.(p.id); if (pins.length > 1) { shown++; setTimeout(banner, 400) } }
    off.onclick = () => toggle(p.id)
    head.parentElement.appendChild(bar)
  }
  const toggle = async (id, text) => {
    try {
      // Start from the saved list so the other phone's pins are not overwritten.
      const now = (await read('cp_pins').catch(() => null))?.list || []
      const list = now.some(p => p.id === id) ? now.filter(p => p.id !== id) : [{ id, text }, ...now].slice(0, 20)
      await write('cp_pins', { list })
      pins = list; local('cp-pins', pins); shown = 0; banner()
    } catch { alert('Could not save the pin. Check the internet.') }
  }
  const sync = async () => {
    if (document.hidden || !$('[data-testid=chat-header]')) return
    try {
      pins = (await read('cp_pins'))?.list || []
      local('cp-pins', pins)
      const shared = await read('cp_look')
      if (shared) { look = { ...look, ...shared }; local('cp-look', look); apply() }
      banner()
    } catch {}
  }

  document.addEventListener('pointerdown', e => {
    const row = e.target.closest?.('[data-testid^="msg-"]')
    if (row) {
      const bubble = row.querySelector('.ig-bubble')?.cloneNode(true)
      bubble?.querySelectorAll('time').forEach(t => t.remove())
      const text = row.querySelector('[data-testid=voice-bubble]') ? '🎤 Voice message' : row.querySelector('video,[data-testid=chat-video-bubble]') ? '🎬 Video' : row.querySelector('[data-testid=chat-photo],[data-testid=chat-media-group]') ? '📷 Photo' : bubble?.textContent.trim().slice(0, 90) || 'Sticker'
      held = { id: row.dataset.testid.slice(4), text }
    }
  }, true)

  // ---- additions to the app's own menus ----
  const extras = () => {
    const menu = $('[data-testid=action-menu]')
    if (menu && held && !menu.querySelector('[data-testid=menu-pin]')) {
      const item = menu.querySelector('[data-testid^=menu-]')
      const pinned = pins.some(p => p.id === held.id), target = held
      const b = item ? item.cloneNode(false) : make('button')
      b.removeAttribute('style'); b.type = 'button'; b.dataset.testid = 'menu-pin'
      b.append(make('span', '', pinned ? 'Unpin' : 'Pin'), make('span', '', '📌'))
      b.onclick = () => { toggle(target.id, target.text); $('.ig-lp-backdrop')?.click() }
      menu.appendChild(b)
      // Keep the taller menu on screen.
      const box = menu.getBoundingClientRect(), over = box.top + menu.offsetHeight - innerHeight + 8
      if (over > 0) menu.style.marginTop = -over + 'px'
    }
    const plus = $('[data-testid=plus-menu]')
    if (plus && !plus.querySelector('[data-testid=plus-studio]')) {
      const sample = plus.querySelector('.ig-plus-item')
      const b = make('button', sample?.className || 'ig-plus-item')
      b.type = 'button'; b.dataset.testid = 'plus-studio'
      b.append(make('span', 'ig-plus-icon', '✨'), make('span', 'ig-plus-label', 'Studio'))
      b.onclick = () => { studio(); $('.ig-plus-scrim')?.click() }
      ;(sample?.parentElement || plus).appendChild(b)
    }
  }

  // ---- hearts ----
  const burst = (x, y, emoji, n) => {
    for (let i = 0; i < n; i++) {
      const h = make('div', 'cp-float', emoji)
      h.style.cssText = `left:${x - 15 + (Math.random() - .5) * 70}px;top:${y - 20}px;animation-delay:${i * 60}ms;opacity:0;--dx:${(Math.random() - .5) * 150}px;--r:${(Math.random() - .5) * 60}deg`
      document.body.appendChild(h)
      setTimeout(() => h.remove(), 1600 + i * 60)
    }
  }
  // Sending a love emoji, or tapping a big one, showers the screen with it.
  const LOVED = /❤️|💋|😘|🥰|💗|💖|💕|😍|🥂/u
  const shower = emoji => { for (let i = 0; i < 3; i++) setTimeout(() => burst(innerWidth * (.2 + i * .3), innerHeight * .75, emoji, 5), i * 120) }
  const sending = () => { const found = $('[data-testid=chat-input]')?.value.match(LOVED); if (found) shower(found[0]) }
  document.addEventListener('pointerdown', e => { if (e.target.closest?.('.ig-send,[data-testid=composer-send]')) sending() }, true)
  document.addEventListener('click', e => { const found = e.target.closest?.('.ig-bare')?.textContent.match(LOVED); if (found) shower(found[0]) }, true)
  let tap = { t: 0 }
  document.addEventListener('pointerup', e => {
    const b = e.target.closest?.('.ig-bubble,.ig-bare')
    if (!b) return
    const now = Date.now()
    if (tap.b === b && now - tap.t < 300) { burst(e.clientX, e.clientY, '❤️', 7); tap = { t: 0 } } else tap = { b, t: now }
  }, true)

  let queued = false
  new MutationObserver(() => {
    if (queued) return
    queued = true
    requestAnimationFrame(() => {
      queued = false
      extras()
      if (pins.length ? !$('.cp-pin') : $('.cp-pin')) banner()
    })
  }).observe(document.body, { childList: true, subtree: true })
  apply()
  // The chat appears only after the lock screen, so look often at first, then rarely.
  let first = false
  setInterval(() => { if (!first && $('[data-testid=chat-header]')) { first = true; sync() } }, 700)
  setInterval(sync, 30000)
  document.addEventListener('visibilitychange', sync)
})()
