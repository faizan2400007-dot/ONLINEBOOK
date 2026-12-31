// Sending photos and videos: quality choice, progress bar, upload in pieces, and gallery delete.
;(() => {
  const MEDIA = 'https://media.onlinestory.site/chat-media/'
  const SB = 'https://thcorbmxxnverahxtvox.supabase.co'
  const PUB = 'sb_publishable_Dc14G2ScgyzgEZw-5GjAIA_00aXfi41'
  const LIB = 'https://cdn.jsdelivr.net/npm/mediabunny@1.66.7/dist/bundles/mediabunny.min.mjs'
  const PART = 8 * 1024 * 1024
  const rows = new WeakMap()
  const mb = n => (n / 1048576).toFixed(n < 10485760 ? 1 : 0) + ' MB'
  const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls || '', textContent: text || '' })

  const css = el('style')
  css.textContent = `.cm-box{position:fixed;left:10px;right:10px;top:calc(env(safe-area-inset-top) + 64px);z-index:99000;display:flex;flex-direction:column;gap:8px;font:14px -apple-system,Roboto,sans-serif;pointer-events:none}
.cm-row{pointer-events:auto;background:#1f1f22f2;color:#fff;border-radius:14px;padding:10px 12px;box-shadow:0 6px 20px #0005}
.cm-row span{display:block;margin-bottom:6px}.cm-row i{display:block;height:6px;border-radius:3px;background:#fff3;overflow:hidden}.cm-row b{display:block;height:100%;width:0;background:#ff4d7a;transition:width .2s}
.cm-row button,.cm-sheet button{border:0;border-radius:12px;font:inherit;cursor:pointer}.cm-row button{margin:8px 8px 0 0;padding:7px 14px;background:#fff;color:#222}
.cm-dim{position:fixed;inset:0;z-index:99001;background:#0008;display:flex;align-items:flex-end;font:15px -apple-system,Roboto,sans-serif}
.cm-sheet{width:100%;background:#1f1f22;color:#fff;border-radius:20px 20px 0 0;padding:16px 16px calc(env(safe-area-inset-bottom) + 16px);display:flex;flex-direction:column;gap:10px}
.cm-sheet button{padding:14px;text-align:left;background:#ffffff17;color:#fff}.cm-sheet small{display:block;opacity:.65;margin-top:3px}.cm-sheet button.cancel{text-align:center;background:none}`
  document.head.appendChild(css)

  // ---- progress rows ----
  let box
  const row = title => {
    if (!box?.isConnected) document.body.appendChild(box = el('div', 'cm-box'))
    const div = el('div', 'cm-row'), text = el('span'), track = el('i'), fill = el('b')
    track.appendChild(fill); div.append(text, track); box.appendChild(div)
    let lock = null
    navigator.wakeLock?.request('screen').then(l => { lock = l }).catch(() => {})
    return {
      div,
      set: (label, part) => { text.textContent = `${title}: ${label} ${Math.floor(part * 100)}%`; fill.style.width = part * 100 + '%' },
      say: label => { text.textContent = `${title}: ${label}` },
      done: () => { lock?.release().catch(() => {}); div.remove() },
    }
  }
  // Shows buttons on a row and waits for the person to tap one.
  const choose = (r, message, choices) => new Promise(resolve => {
    r.say(message)
    const buttons = choices.map(([label, value]) => {
      const b = el('button', '', label)
      b.onclick = () => { buttons.forEach(x => x.remove()); resolve(value) }
      r.div.appendChild(b)
      return b
    })
  })

  const isFast = () => localStorage.getItem('cm-fast') !== '0'

  // ---- quality choice ----
  const ask = files => new Promise(resolve => {
    const total = files.reduce((n, f) => n + f.size, 0)
    const dim = el('div', 'cm-dim'), sheet = el('div', 'cm-sheet')
    const close = v => { dim.remove(); resolve(v) }
    const option = (title, note, value, cls) => {
      const b = el('button', cls, title)
      if (note) b.appendChild(el('small', '', note))
      b.onclick = () => close(value)
      sheet.appendChild(b)
    }
    sheet.appendChild(el('div', '', `Send ${files.length > 1 ? files.length + ' items' : files[0].type.startsWith('video') ? 'video' : 'photo'} (${mb(total)})`))
    const fast = el('button', '')
    const paint = () => { fast.textContent = isFast() ? '⚡ Fast upload: ON' : '⚡ Fast upload: OFF'; fast.appendChild(el('small', '', 'Sends several pieces at once. Faster on many connections; uses more of your data speed.')) }
    fast.onclick = () => { localStorage.setItem('cm-fast', isFast() ? '0' : '1'); paint() }
    paint()
    sheet.appendChild(fast)
    option('Full quality', 'The original file. Uses more data; some videos may not play on every phone.', 'full')
    option('Smaller size', 'Faster to send and plays on more phones.', 'small')
    option('Cancel', '', null, 'cancel')
    dim.onclick = e => { if (e.target === dim) close(null) }
    dim.appendChild(sheet); document.body.appendChild(dim)
  })

  // ---- preparing ----
  const picture = (file, longest, quality) => new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image()
    img.onload = () => {
      const k = Math.min(1, longest / Math.max(img.naturalWidth, img.naturalHeight))
      const c = Object.assign(document.createElement('canvas'), { width: Math.round(img.naturalWidth * k), height: Math.round(img.naturalHeight * k) })
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
      URL.revokeObjectURL(url)
      c.toBlob(blob => blob ? resolve({ blob, w: c.width, h: c.height }) : reject(new Error('picture')), 'image/jpeg', quality)
    }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('picture')) }
    img.src = url
  })
  // Re-encodes to 720p MP4, reading the file in pieces so large videos do not fill memory.
  const smaller = async (file, info, report) => {
    const M = await import(LIB)
    const input = new M.Input({ source: new M.BlobSource(file), formats: M.ALL_FORMATS })
    const output = new M.Output({ format: new M.Mp4OutputFormat({ fastStart: 'in-memory' }), target: new M.BufferTarget() })
    const wide = (info?.width || 0) >= (info?.height || 0)
    const long = Math.min(1280, Math.max(info?.width || 1280, info?.height || 1280))
    const size = long - (long % 2)
    const job = await M.Conversion.init({ input, output, video: { ...(wide ? { width: size } : { height: size }), codec: 'avc', bitrate: 2_000_000, forceTranscode: true } })
    // Never send a video that silently lost its sound or picture.
    if (!job.isValid || job.discardedTracks.some(d => d.track.type !== 'subtitle' && d.reason !== 'discarded_by_user')) throw new Error('cannot convert')
    job.onProgress = report
    await job.execute()
    const blob = new Blob([output.target.buffer], { type: 'video/mp4' })
    const k = info?.width ? Math.min(1, size / Math.max(info.width, info.height)) : 1
    return { blob, w: info?.width ? Math.round(info.width * k) : null, h: info?.height ? Math.round(info.height * k) : null }
  }
  const prepare = async (file, quality, probe) => {
    const video = file.type.startsWith('video'), r = row(video ? 'Video' : 'Photo')
    r.set('preparing', 0)
    let info = null, out = null
    try {
      if (video) info = await probe(file).catch(() => null)
      const heic = /hei[cf]/i.test(file.type + file.name)
      if (video && quality === 'small') {
        out = await smaller(file, info, p => r.set('compressing', p)).catch(async e => {
          console.warn('[chat] compress', e)
          return await choose(r, 'This phone could not make it smaller.', [['Send original', 'original'], ['Cancel', null]])
        })
        if (!out) { r.done(); return null }
        if (out === 'original' || out.blob.size >= file.size) out = null
      } else if (!video && !/gif/.test(file.type) && (quality === 'small' || heic)) {
        out = await picture(file, quality === 'small' ? 1600 : 12000, quality === 'small' ? 0.8 : 0.95).catch(() => null)
      }
      if (!out) {
        const size = video ? { w: info?.width, h: info?.height } : await createImageBitmap(file).then(b => ({ w: b.width, h: b.height })).catch(() => ({}))
        out = { blob: file, ...size }
      }
    } catch (e) { r.done(); throw e }
    rows.set(out.blob, r)
    return { blob: out.blob, w: out.w || null, h: out.h || null, d: info?.durationMs ?? null }
  }

  // ---- uploading ----
  const send = (method, url, body, token, type, progress) => new Promise((resolve, reject) => {
    const x = new XMLHttpRequest()
    x.open(method, url)
    x.setRequestHeader('authorization', 'Bearer ' + token)
    if (type) x.setRequestHeader('content-type', type)
    let idle
    const watch = () => { clearTimeout(idle); idle = setTimeout(() => x.abort(), 90000) }
    x.upload.onprogress = e => { watch(); progress?.(e.loaded) }
    x.onabort = () => reject(new Error('connection'))
    x.onloadend = () => clearTimeout(idle)
    watch()
    x.onload = () => x.status < 300 ? resolve(x.responseText) : reject(new Error('server ' + x.status))
    x.onerror = () => reject(new Error('connection'))
    x.send(body)
  })
  const visible = () => document.hidden ? new Promise(r => document.addEventListener('visibilitychange', r, { once: true })) : null
  // Each step is retried; after that the person can retry from where it stopped.
  const attempt = async (r, job) => {
    for (;;) {
      for (let i = 0; i < 5; i++) {
        await visible()
        try { return await job() } catch (e) {
          if (/server (401|409|413)/.test(e.message) && i > 1) break
          await new Promise(ok => setTimeout(ok, 1000 * 2 ** i))
        }
      }
      if (!r) throw new Error('cancelled')
      r.asking ||= choose(r, 'Sending paused. Check the internet.', [['Retry', true], ['Cancel', false]]).finally(() => { r.asking = null })
      if (!await r.asking) throw new Error('cancelled')
    }
  }
  const upload = async (key, body, type, getToken) => {
    const r = rows.get(body) || (/^(file|image|video)\//.test(key) && body.size > PART ? row(key.startsWith('video') ? 'Video' : 'File') : null)
    const url = MEDIA + key.split('/').map(encodeURIComponent).join('/')
    const show = sent => r?.set(`sending ${mb(sent)} of ${mb(body.size)},`, Math.min(1, sent / body.size))
    try {
      show(0)
      if (body.size <= PART) {
        let tries = 0
        await attempt(r, async () => send('PUT', url, body, await getToken(), type, show).catch(e => {
          // "Already exists" on a second try means the first one arrived and only the reply was lost.
          if (e.message === 'server 409' && tries) return ''
          tries++
          throw e
        }))
      } else {
        const { uploadId } = JSON.parse(await attempt(r, async () => send('POST', url + '?action=create&size=' + body.size, null, await getToken(), type)))
        const parts = [], sent = [], count = Math.ceil(body.size / PART)
        let next = 0, failed = null
        const worker = async () => {
          while (next < count && !failed) {
            const i = next++, piece = body.slice(i * PART, (i + 1) * PART)
            const loaded = n => { sent[i] = n; show(sent.reduce((a, b) => a + (b || 0), 0)) }
            try {
              parts[i] = JSON.parse(await attempt(r, async () => send('PUT', `${url}?part=${i + 1}&uploadId=${encodeURIComponent(uploadId)}`, piece, await getToken(), null, loaded)))
              loaded(piece.size)
            } catch (e) { failed = e }
          }
        }
        await Promise.all(Array.from({ length: Math.min(isFast() ? 4 : 1, count) }, worker))
        if (failed) throw failed
        await attempt(r, async () => send('POST', `${url}?action=complete&uploadId=${encodeURIComponent(uploadId)}`, JSON.stringify(parts), await getToken(), 'application/json'))
      }
      return { error: null }
    } catch (e) {
      return { error: { message: e.message } }
    } finally { r?.done() }
  }

  // ---- delete from the gallery (shown on Faizan's phone only) ----
  const tail = u => String(u || '').split('?')[0].split('/chat-media/')[1] || u
  const remove = async url => {
    if (!confirm('Delete this for both of you? This cannot be undone.')) return false
    try {
      const token = await window.chatSession()
      const head = { apikey: PUB, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Prefer: 'return=representation' }
      const call = async (path, method, body) => {
        const res = await fetch(SB + '/rest/v1/chat_messages?' + path, { method: method || 'GET', headers: head, body: body && JSON.stringify(body) })
        if (!res.ok) throw new Error('database ' + res.status)
        return res.json()
      }
      const key = tail(url), like = encodeURIComponent('*' + key + '*')
      const found = await call(`select=id,type,media_url,file_name&or=(media_url.like.${like},file_name.like.${like})`)
      if (!found.length) throw new Error('not found')
      for (const m of found) {
        let items = []
        try { items = m.type === 'image' ? JSON.parse(m.file_name) : [] } catch {}
        const left = Array.isArray(items) ? items.filter(i => tail(i.url) !== key) : []
        // Only ever touch a message that really holds this file.
        if (tail(m.media_url) !== key && !(Array.isArray(items) && items.some(i => tail(i.url) === key))) continue
        const one = 'id=eq.' + m.id
        if (!left.length) {
          if (!(await call(one, 'DELETE')).length) throw new Error('not allowed')
          continue
        }
        const f = left[0], single = left.length === 1
        const change = { media_url: f.url, media_width: f.w, media_height: f.h, file_name: single ? null : JSON.stringify(left), file_size: single ? null : left.length, ...(single ? { mime_type: null, type: f.t === 'v' ? 'video' : 'image', duration_ms: f.d ?? null } : {}) }
        if (!(await call(one, 'PATCH', change)).length) throw new Error('not allowed')
      }
      const auth = { apikey: PUB, Authorization: 'Bearer ' + token }
      if (url.startsWith(MEDIA)) await fetch(url.split('?')[0], { method: 'DELETE', headers: auth })
      else if (url.startsWith(SB)) await fetch(SB + '/storage/v1/object/chat-media/' + key, { method: 'DELETE', headers: auth })
      dispatchEvent(new CustomEvent('media-deleted', { detail: url }))
      return true
    } catch (e) {
      alert('Could not delete it. ' + e.message)
      return false
    }
  }
  const canDelete = type => (type === 'image' || type === 'video') && localStorage.getItem('hb_chat_sender') === 'faizan'

  window.chatMedia = { ask, prepare, upload, remove, canDelete }
})()
