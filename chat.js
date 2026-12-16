// Pocket Arcade chat: a small live chat box in the corner of the home page.
// Messages travel over public Nostr chat relays and a public ntfy.sh topic (secure WebSockets on port 443),
// so it works on networks that block peer-to-peer connections. The last 12 hours show as history.
(function chat() {
  if (!document.body.classList.contains('big')) return; // full arcade page only, not the extension popup
  const MAX_LEN = 200, KEEP = 60, GAP = 1500; // characters per message, messages kept, ms between messages
  const store = { get: (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage off */ } } };

  // ---- tidy up what people type: length, links, a few bad words ----
  const BAD = ['fuck', 'shit', 'bitch', 'cunt', 'dick', 'pussy', 'asshole', 'nigg', 'fag', 'retard', 'whore', 'slut'];
  const clean = (s, n) => {
    s = String(s || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
    s = s.replace(/\b(?:https?:\/\/|www\.)\S+/gi, '[link removed]').replace(/\b\S+\.(?:com|net|org|gg|io|xyz|ly|co|me|tv)(?:\/\S*)?\b/gi, '[link removed]');
    for (const w of BAD) s = s.replace(new RegExp(w + '\\w*', 'gi'), (m) => '*'.repeat(m.length));
    return s;
  };
  const cleanName = (s) => clean(s, 16) || 'Player';

  // ---- the box ----
  const box = document.createElement('aside');
  box.id = 'chat'; box.setAttribute('aria-label', 'Chat');
  box.innerHTML = `
    <button class="chatTab" type="button"><span class="chatDot"></span><span class="chatTitle">Chat</span><span class="chatCount"></span><span class="chatBadge" hidden></span></button>
    <div class="chatPanel" hidden>
      <div class="chatHead"><b>Chat</b><span class="chatStatus">connecting…</span><button type="button" class="chatMin" aria-label="Close chat">✕</button></div>
      <ol class="chatLog" aria-live="polite"></ol>
      <form class="chatName" autocomplete="off"><input maxlength="16" placeholder="Pick a name" aria-label="Your name"><button>Join</button></form>
      <form class="chatSend" autocomplete="off" hidden><input maxlength="${MAX_LEN}" placeholder="Say something…" aria-label="Message"><button>Send</button></form>
      <p class="chatNote">Be nice. No links. Chat is public and clears after 12 hours.</p>
    </div>`;
  document.body.appendChild(box);
  const $ = (s) => box.querySelector(s);
  const tab = $('.chatTab'), panel = $('.chatPanel'), log = $('.chatLog'), statusEl = $('.chatStatus'), countEl = $('.chatCount'), badge = $('.chatBadge');
  const nameForm = $('.chatName'), sendForm = $('.chatSend');
  box.addEventListener('keydown', (e) => e.stopPropagation()); // typing here mustn't drive the game menu
  let name = store.get('pa-chat-name', '');
  let unread = 0, isOpen = store.get('pa-chat-open', '0') === '1';
  const setOpen = (v) => {
    isOpen = v; panel.hidden = !v; tab.hidden = v; store.set('pa-chat-open', v ? '1' : '0');
    if (v) { unread = 0; badge.hidden = true; log.scrollTop = log.scrollHeight; (name ? sendForm : nameForm).querySelector('input').focus(); }
  };
  tab.onclick = () => setOpen(true);
  $('.chatMin').onclick = () => setOpen(false);
  const showForms = () => { nameForm.hidden = !!name; sendForm.hidden = !name; };
  if (name) nameForm.querySelector('input').value = name;
  nameForm.onsubmit = (e) => { e.preventDefault(); name = cleanName(nameForm.querySelector('input').value); store.set('pa-chat-name', name); showForms(); sendForm.querySelector('input').focus(); say('join'); };

  const hue = (s) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
  const fmt = (ts) => { const d = new Date(ts); return `${((d.getHours() + 11) % 12) + 1}:${String(d.getMinutes()).padStart(2, '0')}`; };
  let history = []; // what this browser has seen (the last 12 hours from ntfy, then live)
  const draw = (m) => {
    const li = document.createElement('li');
    if (m.k === 'sys') { li.className = 'sys'; li.textContent = m.x; }
    else {
      const who = document.createElement('b'); who.textContent = m.n; who.style.color = `hsl(${hue(m.n)} 70% 65%)`;
      const t = document.createElement('time'); t.textContent = fmt(m.ts);
      const txt = document.createElement('span'); txt.textContent = m.x;
      li.append(who, txt, t);
    }
    const atEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
    log.appendChild(li); while (log.children.length > KEEP) log.firstChild.remove();
    if (atEnd || m.mine) log.scrollTop = log.scrollHeight;
    if (!isOpen && m.k !== 'sys') { unread++; badge.textContent = unread > 9 ? '9+' : unread; badge.hidden = false; }
  };
  const addMsg = (m) => { if (history.some((h) => h.id === m.id)) return; history.push(m); if (history.length > KEEP) history.shift(); draw(m); };
  const setHistory = (list) => { const seen = new Set(history.map((h) => h.id)); for (const m of list) if (!seen.has(m.id)) { history.push(m); draw(m); } history.sort((a, b) => a.ts - b.ts); history = history.slice(-KEEP); };
  const setCount = (n) => { countEl.textContent = n ? `${n} here` : ''; statusEl.textContent = n ? `${n} here` : statusEl.textContent; box.classList.toggle('live', n > 0); };
  const status = (s) => { statusEl.textContent = s; };

  // ---- the room ----
  // Main road: Nostr public chat relays (NIP-28 channel messages, signed with a throwaway key kept in this browser).
  // Second road: a public ntfy.sh topic. Every message goes down both; duplicates are dropped by message id.
  // Both are plain secure WebSockets on port 443, so no peer-to-peer connection is needed.
  // BIP340 Schnorr over secp256k1 with BigInt (enough to sign Nostr events)
    const SCH = (() => {
    const P = 2n ** 256n - 0x1000003d1n, N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
    const Gx = 0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n, Gy = 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n;
    const md = (a, m = P) => { const r = a % m; return r < 0n ? r + m : r; };
    const inv = (a, m = P) => { let [x, y, u, v] = [md(a, m), m, 1n, 0n]; while (x) { const q = y / x; [x, y, u, v] = [y - q * x, x, v - q * u, u]; } return md(v, m); };
    // Jacobian points [X, Y, Z]
    const dbl = ([X, Y, Z]) => { if (!Y) return [0n, 1n, 0n]; const A = md(X * X), B = md(Y * Y), C = md(B * B), D = md(2n * (md((X + B) ** 2n) - A - C)), E = md(3n * A), F = md(E * E); const X3 = md(F - 2n * D); return [X3, md(E * (D - X3) - 8n * C), md(2n * Y * Z)]; };
    const add = (p, q) => {
      if (!p[2]) return q; if (!q[2]) return p;
      const [X1, Y1, Z1] = p, [X2, Y2, Z2] = q, Z1Z1 = md(Z1 * Z1), Z2Z2 = md(Z2 * Z2);
      const U1 = md(X1 * Z2Z2), U2 = md(X2 * Z1Z1), S1 = md(Y1 * Z2 * Z2Z2), S2 = md(Y2 * Z1 * Z1Z1);
      if (U1 === U2) return S1 === S2 ? dbl(p) : [0n, 1n, 0n];
      const H = md(U2 - U1), I = md(4n * H * H), J = md(H * I), r = md(2n * (S2 - S1)), V = md(U1 * I);
      const X3 = md(r * r - J - 2n * V);
      return [X3, md(r * (V - X3) - 2n * S1 * J), md(((Z1 + Z2) ** 2n - Z1Z1 - Z2Z2) * H)];
    };
    const mul = (k) => { let R = [0n, 1n, 0n], Q = [Gx, Gy, 1n]; while (k > 0n) { if (k & 1n) R = add(R, Q); Q = dbl(Q); k >>= 1n; } return R; };
    const aff = ([X, Y, Z]) => { const zi = inv(Z), z2 = md(zi * zi); return [md(X * z2), md(Y * z2 * zi)]; };
    const hex = (b) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
    const unhex = (h) => new Uint8Array(h.match(/../g).map((x) => parseInt(x, 16)));
    const num = (b) => BigInt('0x' + (hex(b) || '0'));
    const b32 = (n) => unhex(n.toString(16).padStart(64, '0'));
    const cat = (...a) => { const o = new Uint8Array(a.reduce((s, x) => s + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
    const sha = async (b) => new Uint8Array(await crypto.subtle.digest('SHA-256', b));
    const tagged = async (tag, ...m) => { const t = await sha(new TextEncoder().encode(tag)); return sha(cat(t, t, ...m)); };
    const pub = (sk) => b32(aff(mul(num(sk)))[0]);
    async function sign(msg, sk, aux) {
      const d0 = num(sk); const [px, py] = aff(mul(d0)); const d = py & 1n ? N - d0 : d0;
      const t = b32(d ^ num(await tagged('BIP0340/aux', aux)));
      const k0 = md(num(await tagged('BIP0340/nonce', t, b32(px), msg)), N); if (!k0) throw new Error('bad nonce');
      const [rx, ry] = aff(mul(k0)); const k = ry & 1n ? N - k0 : k0;
      const e = md(num(await tagged('BIP0340/challenge', b32(rx), b32(px), msg)), N);
      return cat(b32(rx), b32(md(k + e * d, N)));
    }
    return { pub, sign, sha, hex, unhex };
  })();
  const RELAYS = ['wss://relay.damus.io', 'wss://relay.primal.net', 'wss://relay.snort.social', 'wss://nos.lol'];
  const TOPIC = 'pocket-arcade-tgs-chat-v2', NTFY = 'https://ntfy.sh/' + TOPIC;
  const HOURS = 12, ACTIVE = 15 * 60 * 1000; // history window; someone counts as "here" for 15 min after they speak or join
  let stopped = false, started = false, lastSent = 0, ntfyId = '', chan = null, keyHex = store.get('pa-chat-key', '');
  if (!/^[0-9a-f]{64}$/.test(keyHex)) { keyHex = SCH.hex(crypto.getRandomValues(new Uint8Array(32))); store.set('pa-chat-key', keyHex); }
  const sk = SCH.unhex(keyHex), pk = SCH.hex(SCH.pub(sk));
  const enc = new TextEncoder();
  const ready = SCH.sha(enc.encode(TOPIC)).then((h) => { chan = SCH.hex(h); });
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const seenAt = new Map();
  const roads = new Map(); // url -> { ws, up }
  const isLive = () => [...roads.values()].some((r) => r.up);
  const recount = () => {
    const now = Date.now(); let n = 0; for (const [k, t] of seenAt) { if (now - t < ACTIVE) n++; else seenAt.delete(k); }
    const live = isLive(); setCount(live ? n : 0); box.classList.toggle('live', live);
    if (live && !n) status('online'); else if (!live) status(started ? 'reconnecting…' : 'connecting…');
  };
  setInterval(recount, 30000);
  const take = (raw, tsSec) => { // one message from either road -> a chat line
    let d; try { d = JSON.parse(raw); } catch { return; }
    if (!d || d.v !== 2 || typeof d.id !== 'string') return;
    const ts = Math.min(Date.now(), (tsSec || 0) * 1000 || Date.now()), n = cleanName(d.n);
    if (Date.now() - ts > HOURS * 3600e3) return;
    seenAt.set(n, Math.max(seenAt.get(n) || 0, ts));
    if (d.k === 'join') addMsg({ id: d.id.slice(0, 24), k: 'sys', x: `${n} joined`, ts, ev: 'in', who: n });
    else { const x = clean(d.x, MAX_LEN); if (x) addMsg({ id: d.id.slice(0, 24), n, x, ts, mine: n === name && Date.now() - ts < 5000 }); }
    history.sort((a, b) => a.ts - b.ts);
    recount();
  };
  const nostrEvent = async (content) => {
    await ready;
    const ev = { pubkey: pk, created_at: Math.floor(Date.now() / 1000), kind: 42, tags: [['e', chan, '', 'root']], content };
    ev.id = SCH.hex(await SCH.sha(enc.encode(JSON.stringify([0, ev.pubkey, ev.created_at, ev.kind, ev.tags, ev.content]))));
    ev.sig = SCH.hex(await SCH.sign(SCH.unhex(ev.id), sk, crypto.getRandomValues(new Uint8Array(32))));
    return ev;
  };
  const post = async (body) => {
    const s = JSON.stringify(body); let sent = 0;
    take(s, Date.now() / 1000); // show it straight away
    try { const ev = await nostrEvent(s); for (const [u, r] of roads) if (u !== 'ntfy' && r.up) { try { r.ws.send(JSON.stringify(['EVENT', ev])); sent++; } catch { /* closing */ } } } catch { /* signing failed */ }
    fetch(NTFY, { method: 'POST', body: s }).catch(() => {});
    return sent > 0 || roads.get('ntfy')?.up;
  };
  const say = (what, text) => {
    if (!name) return;
    if (what === 'join') { const k = 'pa-chat-joined', last = +store.get(k, '0'); if (Date.now() - last < ACTIVE) return; store.set(k, String(Date.now())); }
    post(what === 'msg' ? { v: 2, id: newId(), n: name, x: text } : { v: 2, id: newId(), n: name, k: 'join' }).then((ok) => { if (!ok) status('couldn’t send — try again'); });
  };
  sendForm.onsubmit = (e) => {
    e.preventDefault();
    const inp = sendForm.querySelector('input'), text = clean(inp.value, MAX_LEN);
    if (!text) return;
    if (Date.now() - lastSent < GAP) { box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake'); return; }
    if (!isLive()) { status('not connected yet…'); return; }
    lastSent = Date.now(); inp.value = ''; say('msg', text);
  };
  let joinedOnce = false;
  const upNow = (r) => { r.up = true; r.fails = 0; recount(); if (!joinedOnce) { joinedOnce = true; say('join'); } };
  function road(url, open, onmsg) { // one WebSocket that keeps itself connected
    const r = roads.get(url) || { up: false, fails: 0 }; roads.set(url, r);
    if (stopped) return;
    let ws; try { ws = r.ws = new WebSocket(open()); } catch { r.fails++; setTimeout(() => road(url, open, onmsg), 5000); return; }
    const guard = setTimeout(() => { if (!r.up) ws.close(); }, 9000);
    ws.onopen = () => { if (url !== 'ntfy') { ws.send(JSON.stringify(['REQ', 'pa', { kinds: [42], '#e': [chan], since: Math.floor(Date.now() / 1000) - HOURS * 3600, limit: 80 }])); upNow(r); } };
    ws.onmessage = (e) => onmsg(e.data, r);
    ws.onclose = () => {
      clearTimeout(guard); if (r.ws !== ws) return;
      r.up = false; r.fails++; recount();
      if (!stopped) setTimeout(() => road(url, open, onmsg), Math.min(60000, 1500 * 2 ** Math.min(r.fails, 5)) * (0.7 + Math.random() * 0.6));
    };
  }
  function connect() {
    started = true; status('connecting…');
    ready.then(() => {
      for (const u of RELAYS) road(u, () => u, (data) => { let m; try { m = JSON.parse(data); } catch { return; } if (m[0] === 'EVENT' && m[2] && m[2].kind === 42) take(m[2].content, m[2].created_at); });
      road('ntfy', () => NTFY.replace('https:', 'wss:') + '/ws?since=' + (ntfyId || HOURS + 'h'), (data, r) => {
        let ev; try { ev = JSON.parse(data); } catch { return; }
        if (ev.event === 'open') upNow(r);
        else if (ev.event === 'message' && typeof ev.message === 'string') { if (ev.id) ntfyId = ev.id; take(ev.message, ev.time); }
      });
    });
  }

  // wait until the arcade is unlocked, then connect
  showForms(); setOpen(isOpen);
  const go = () => { if (go.done) return; go.done = true; connect(); };
  const html = document.documentElement;
  if (html.classList.contains('open')) go();
  else new MutationObserver((_, o) => { if (html.classList.contains('open')) { o.disconnect(); go(); } }).observe(html, { attributes: true, attributeFilter: ['class'] });
  addEventListener('pagehide', () => { stopped = true; for (const r of roads.values()) try { r.ws && r.ws.close(); } catch { /* gone */ } });
  window.__chat = { get history() { return history; }, get open() { return isLive(); }, get roads() { return Object.fromEntries([...roads].map(([u, r]) => [u, r.up])); } };
})();
