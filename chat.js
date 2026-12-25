// Pocket Arcade chat: a small live chat box on the home page and inside every game (one room for all of them).
// Messages travel over public Nostr chat relays and a public ntfy.sh topic (secure WebSockets on port 443), so it works on
// networks that block peer-to-peer connections. There is no server of ours and no moderator behind it, so every browser
// checks everything it receives: signature, shape, size, age and rate. Nothing connects until someone agrees to join.
(function chat() {
  const inGame = /\/games\/[^/]+\//.test(location.pathname);
  if (!inGame && !document.body.classList.contains('big')) return; // not in the extension popup
  const MAX_LEN = 200, KEEP = 60, GAP = 1500; // characters per message, messages kept, ms between messages
  const store = { get: (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage off */ } } };

  // ---- tidy up text: hidden characters, links, private details, bad words ----
  const tidy = (s, n) => String(typeof s === 'string' ? s : '').normalize('NFKC')
    .replace(/[\u0000-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\uffff]/g, ' ') // control, zero-width and text-direction tricks
    .replace(/(\p{M}{2})\p{M}+/gu, '$1').replace(/\s+/g, ' ').trim().slice(0, n);
  const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' };
  const ANYWHERE = /fuck|bitch|cunt|pussy|asshole|n[i]gg(?:a|er)|faggot|whore|rapist/g; // never part of an ordinary word
  const WHOLE = /(?<![a-z])(?:shit\w*|bullshit|dick(?:s|head\w*)?|cock(?:s|sucker\w*)?|fags?|retard(?:s|ed)?|sluts?|tits|porn\w*|nudes?|kys|rape[ds]?|nazis?)(?![a-z])/g; // only as words, so "Dickens" is fine
  const mask = (s) => {
    const flat = [...s.toLowerCase()].map((c) => LEET[c] || c); if (flat.length !== s.length) return s.replace(ANYWHERE, (m) => '*'.repeat(m.length));
    const t = flat.join(''), out = [...s]; for (const re of [ANYWHERE, WHOLE]) for (const m of t.matchAll(re)) for (let k = 0; k < m[0].length; k++) out[m.index + k] = '*';
    return out.join('');
  };
  const LINK = /\b(?:https?:\/\/|www\.)\S+|\b[\w-]+(?:\.[\w-]+)*\.(?:com|net|org|gg|io|xyz|ly|co|me|tv|app|dev|link|site|ru|info)(?:\/\S*)?\b/gi;
  const EMAIL = /[\w.+-]+\s*(?:@|\(at\)|\[at\])\s*[\w-]+\s*(?:\.|\(dot\)|\[dot\])\s*\w{2,}/i, PHONE = /(?:\+?\d[\s().-]{0,2}){7,}/;
  const STREET = /\b\d{1,5}\s+(?:[a-z]+\s+){1,3}(?:street|st|avenue|ave|road|rd|lane|ln|drive|dr|court|ct|boulevard|blvd|way)\b/i;
  const SAYS = /\b(?:my (?:real |full |last )?name(?: is|'s)|i (?:live|go to school) (?:at|on|in)|my (?:address|school|phone|number|password) is|i'?m \d{1,2} (?:years|yrs|yo\b))/i;
  const privateIn = (s) => EMAIL.test(s) ? 'an email address' : PHONE.test(s) ? 'a phone number' : STREET.test(s) ? 'a street address' : SAYS.test(s) ? 'personal details' : '';
  const clean = (s, n) => { s = tidy(s, n); if (EMAIL.test(s) || PHONE.test(s) || STREET.test(s)) return '[hidden: looked like private information]'; return mask(s.replace(LINK, '[link removed]')); };
  const RESERVED = /admin|moderator|\bmod\b|owner|staff|official|pocket ?arcade|system/i;
  const cleanName = (s) => { s = tidy(s, 16); return !s || privateIn(s) || RESERVED.test(s) ? 'Player' : mask(s.replace(LINK, '')).trim() || 'Player'; };
  const NICK = [['Neon', 'Turbo', 'Pixel', 'Lucky', 'Frosty', 'Cosmic', 'Salty', 'Rapid', 'Mellow', 'Sunny'], ['Gator', 'Comet', 'Otter', 'Rocket', 'Panda', 'Falcon', 'Taco', 'Wizard', 'Shark', 'Moose']];
  const nick = () => NICK.map((l) => l[Math.floor(Math.random() * l.length)]).join('') + Math.floor(10 + Math.random() * 90);

  // ---- the box ----
  const box = document.createElement('aside');
  box.id = 'chat'; box.setAttribute('aria-label', 'Chat');
  box.innerHTML = `
    <button class="chatTab" type="button"><span class="chatDot"></span><span class="chatTitle">Chat</span><span class="chatCount"></span><span class="chatBadge" hidden></span></button>
    <div class="chatPanel" hidden>
      <div class="chatHead"><b>Chat</b><span class="chatStatus">connecting…</span><button type="button" class="chatMin" aria-label="Close chat">✕</button></div>
      <ol class="chatLog" aria-live="polite"></ol>
      <form class="chatName" autocomplete="off">
        <div class="chatWarn" tabindex="-1"><b>Before you join</b>
          <p>This chat is <b>public</b>. Anyone can read it, and copies can stay online after it clears here.</p>
          <p>Never share your real name, age, school, address, phone number, email, photos or passwords. Don't agree to meet anyone.</p>
          <p>Nobody moderates it live. Use Block and Report on a message, and tell an adult you trust if something feels wrong.</p></div>
        <label>Made-up nickname, not your real name<span class="chatRow"><input maxlength="16" aria-label="Made-up nickname"><button type="button" class="chatDice" title="Pick another nickname" aria-label="Pick another nickname">↻</button></span></label>
        <p class="chatErr" role="alert" hidden></p>
        <button class="chatJoin">I understand, join</button><button type="button" class="chatCancel" hidden>Cancel</button></form>
      <form class="chatSend" autocomplete="off" hidden><input maxlength="${MAX_LEN}" placeholder="Say something…" aria-label="Message"><button>Send</button></form>
      <p class="chatNote" hidden><b>Public chat.</b> Never share private information. <button type="button" class="chatRename">Change name</button><button type="button" class="chatRules">Safety info</button><button type="button" class="chatUnblock" hidden></button></p>
    </div>`;
  if (inGame) {
    box.className = 'inGame'; const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = '../../shared/chat.css'; document.head.appendChild(css);
    box.hidden = true; css.onload = () => { box.hidden = false; place(); };
  }
  document.body.appendChild(box);
  const $ = (s) => box.querySelector(s);
  const tab = $('.chatTab'), panel = $('.chatPanel'), log = $('.chatLog'), statusEl = $('.chatStatus'), countEl = $('.chatCount'), badge = $('.chatBadge');
  const nameForm = $('.chatName'), sendForm = $('.chatSend');
  box.addEventListener('keydown', (e) => e.stopPropagation()); // typing here mustn't drive the game menu
  const OK = 'pa-chat-ok-3'; // set once someone has read the safety note; nothing connects before that
  let agreed = store.get(OK, '') === '1', name = agreed ? cleanName(store.get('pa-chat-name', '')) : '';
  let unread = 0, isOpen = !inGame && store.get('pa-chat-open', '0') === '1'; // games always start with it closed
  const note = $('.chatNote'), nameIn = nameForm.querySelector('input'), sendIn = sendForm.querySelector('input');
  const setOpen = (v, focus) => {
    if (v && editing) { editing = ''; showForms(); }
    isOpen = v; panel.hidden = !v; tab.hidden = v; if (!inGame) store.set('pa-chat-open', v ? '1' : '0'); else place();
    if (v) { unread = 0; badge.hidden = true; log.scrollTop = log.scrollHeight; if (inGame) moreHistory(); if (focus) (name ? sendIn : $('.chatWarn')).focus({ preventScroll: true }); }
  };
  tab.onclick = () => setOpen(true, true);
  $('.chatMin').onclick = () => { setOpen(false); if (inGame) document.activeElement?.blur?.(); else tab.focus(); };
  // ---- living inside a game: typing must not drive it, and the box must not cover its buttons ----
  function place() {
    if (!inGame) return; const v = window.visualViewport, vh = v ? v.height : innerHeight; box.style.setProperty('--chatH', vh + 'px'); // stay above a phone's keyboard
    const lift = v ? Math.max(0, innerHeight - v.height - v.offsetTop) : 0, a = document.querySelector('a[href$="index.html"], a[href$="arcade.html"]'), r = a && a.getBoundingClientRect();
    const beside = !isOpen && r && r.width > 4 && r.left < 60 && r.bottom > innerHeight - 60; // sit next to the Arcade button when there is one
    box.style.left = (beside ? r.right + 8 : 10) + 'px'; box.style.bottom = (beside ? Math.max(6, innerHeight - r.bottom) : 10) + lift + 'px';
  }
  if (inGame) {
    setInterval(() => { if (!isOpen && !document.hidden) place(); }, 1000); // some games hide their Arcade button while you play
    const kbd = document.createElement('kbd'); kbd.textContent = '`'; kbd.title = 'Press ` (above Tab) to chat'; $('.chatTitle').after(kbd);
    const down = new Map(), typing = (el) => !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);
    const openHere = () => { // let go of any held keys first, or you would keep walking while you type
      for (const [code, key] of down) document.body.dispatchEvent(new KeyboardEvent('keyup', { code, key, bubbles: true })); down.clear();
      if (document.pointerLockElement) document.exitPointerLock(); setOpen(true, true);
    };
    tab.onclick = openHere;
    // this file loads before the game's own, so it hears every key first and keeps the ones meant for chat
    addEventListener('keydown', (e) => {
      if (box.contains(document.activeElement) && isOpen) { e.stopImmediatePropagation(); if (e.key === 'Escape' || e.code === 'Backquote') { e.preventDefault(); $('.chatMin').click(); } return; }
      if (e.code === 'Backquote' && e.isTrusted && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !typing(document.activeElement)) { e.preventDefault(); e.stopImmediatePropagation(); openHere(); return; }
      if (e.isTrusted) down.set(e.code, e.key);
    }, true);
    addEventListener('keypress', (e) => { if (isOpen && box.contains(document.activeElement)) e.stopImmediatePropagation(); }, true);
    addEventListener('keyup', (e) => down.delete(e.code), true);
    for (const t of ['pointerdown', 'mousedown', 'click', 'dblclick', 'contextmenu', 'wheel', 'touchstart', 'touchmove']) box.addEventListener(t, (e) => e.stopPropagation(), { passive: true });
    addEventListener('pointerdown', (e) => { if (isOpen && !box.contains(e.target)) { document.activeElement?.blur?.(); if (e.target.tagName === 'CANVAS') setOpen(false); } }, true); // back to the game: click it
    addEventListener('resize', place); window.visualViewport?.addEventListener('resize', place); addEventListener('load', place); setTimeout(place, 1500);
  }
  let editing = '', renamedAt = 0; // '' chatting, 'name' changing nickname, 'rules' re-reading the safety note
  const err = $('.chatErr'), oops = (t) => { err.textContent = t; err.hidden = !t; };
  const showForms = () => {
    const form = !name || !!editing; nameForm.hidden = !form; sendForm.hidden = note.hidden = log.hidden = form; oops('');
    $('.chatWarn').hidden = editing === 'name'; $('.chatCancel').hidden = !editing; $('.chatJoin').textContent = editing ? 'Save name' : 'I understand, join';
    if (form) nameIn.value = name || tidy(store.get('pa-chat-name', ''), 16) || nick(); if (!name) status('not joined');
    $('.chatRename').title = name ? `You are ${name}` : '';
  };
  const edit = (m) => { editing = m; showForms(); if (m === 'name') { nameIn.focus({ preventScroll: true }); nameIn.select(); } else if (!m) { log.scrollTop = log.scrollHeight; sendIn.focus({ preventScroll: true }); } };
  $('.chatRename').onclick = () => edit('name'); $('.chatCancel').onclick = () => edit('');
  addEventListener('storage', (e) => { if (e.key === 'pa-chat-name' && name && e.newValue) { name = cleanName(e.newValue); if (!editing) showForms(); } }); // changed in another tab
  $('.chatDice').onclick = () => { nameIn.value = nick(); };
  $('.chatRules').onclick = () => edit('rules');
  nameForm.onsubmit = (e) => {
    e.preventDefault(); const raw = tidy(nameIn.value, 16), next = cleanName(raw), was = name;
    if (!raw || next !== raw) { oops(privateIn(raw) ? 'That looks like private information. Pick a made-up nickname.' : 'You can’t use that name. Try another one.'); nameIn.focus(); return; }
    if (was && next !== was && Date.now() - renamedAt < 20000) { oops('You just changed it. Wait a few seconds.'); return; }
    name = next; store.set('pa-chat-name', name); store.set(OK, '1'); agreed = true; edit('');
    if (!was) { if (isLive()) say('join'); else go(); } else if (next !== was) { renamedAt = Date.now(); say('name'); }
  };

  const hue = (s) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
  const fmt = (ts) => { const d = new Date(ts); return `${((d.getHours() + 11) % 12) + 1}:${String(d.getMinutes()).padStart(2, '0')}`; };
  let history = []; // what this browser has seen (the last 12 hours from ntfy, then live)
  const SET = (k) => { try { const a = JSON.parse(store.get(k, '[]')); return new Set(Array.isArray(a) ? a.filter((x) => typeof x === 'string').slice(-300) : []); } catch { return new Set(); } };
  const blocked = SET('pa-chat-blocked'), reported = SET('pa-chat-reported'), flags = new Map(); // message id -> the people who reported it
  const HIDE_AT = 3; // reports from this many different people fold a message away for everyone
  const showBlocked = () => { const b = $('.chatUnblock'); b.hidden = !blocked.size; b.textContent = `Unblock all (${blocked.size})`; };
  const redraw = () => { log.textContent = ''; for (const m of history) draw(m, true); log.scrollTop = log.scrollHeight; showBlocked(); };
  const block = (m) => { blocked.add(m.pk); store.set('pa-chat-blocked', JSON.stringify([...blocked])); redraw(); };
  $('.chatUnblock').onclick = () => { blocked.clear(); store.set('pa-chat-blocked', '[]'); redraw(); };
  const report = (m) => { if (!reported.has(m.id)) { reported.add(m.id); store.set('pa-chat-reported', JSON.stringify([...reported].slice(-300))); say('rep', m.id); } block(m); status('reported and blocked'); };
  const draw = (m, quiet) => {
    if (blocked.has(m.pk)) return;
    const li = document.createElement('li');
    if (m.k === 'sys') { li.className = 'sys'; li.textContent = m.x; }
    else {
      const who = document.createElement('b'); who.textContent = m.n; who.style.color = `hsl(${hue(m.pk)} 70% 65%)`;
      const id = document.createElement('i'); id.textContent = '#' + m.pk.slice(0, 4); id.title = 'Two people can pick the same name, but never the same tag';
      const t = document.createElement('time'); t.textContent = fmt(m.ts);
      const txt = document.createElement('span'); txt.textContent = m.x;
      li.append(who, id, txt, t);
      if ((flags.get(m.id)?.size || 0) >= HIDE_AT) { txt.textContent = ''; const s = document.createElement('button'); s.type = 'button'; s.className = 'chatFold'; s.textContent = 'Hidden after reports. Show'; s.onclick = () => { txt.textContent = m.x; }; txt.append(s); }
      if (m.pk !== pk) { const acts = document.createElement('span'); acts.className = 'chatActs'; for (const [label, f] of [['Block', block], ['Report', report]]) { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.setAttribute('aria-label', `${label} ${m.n}`); b.onclick = () => f(m); acts.append(b); } li.append(acts); }
    }
    const atEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
    log.appendChild(li); while (log.children.length > KEEP) log.firstChild.remove();
    if (atEnd || m.pk === pk) log.scrollTop = log.scrollHeight;
    if (!quiet && !isOpen && m.k !== 'sys') { unread++; badge.textContent = unread > 9 ? '9+' : unread; badge.hidden = false; }
  };
  const addMsg = (m) => {
    if (history.some((h) => h.id === m.id)) return; const late = history.length && m.ts < history[history.length - 1].ts;
    history.push(m); history.sort((a, b) => a.ts - b.ts); if (history.length > KEEP) history.shift(); late ? redraw() : draw(m);
  };
  const setCount = (n) => { countEl.textContent = n ? `${n} here` : ''; statusEl.textContent = n ? `${n} here` : statusEl.textContent; box.classList.toggle('live', n > 0); };
  const status = (s) => { statusEl.textContent = s; };

  // ---- the room ----
  // Main road: Nostr public chat relays (NIP-28 channel messages, signed with a throwaway key kept in this browser).
  // Second road: a public ntfy.sh topic carrying the same signed event. Duplicates are dropped by event id.
  // Both are plain secure WebSockets on port 443, so no peer-to-peer connection is needed.
  // BIP340 Schnorr over secp256k1 with BigInt (enough to sign and check Nostr events)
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
    const mul = (k, at = [Gx, Gy, 1n]) => { let R = [0n, 1n, 0n], Q = at; while (k > 0n) { if (k & 1n) R = add(R, Q); Q = dbl(Q); k >>= 1n; } return R; };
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
    const pow = (b, e) => { let r = 1n; b = md(b); while (e > 0n) { if (e & 1n) r = md(r * b); b = md(b * b); e >>= 1n; } return r; };
    async function verify(sig, msg, pk) {
      const x = num(pk), r = num(sig.slice(0, 32)), s = num(sig.slice(32)); if (x >= P || r >= P || s >= N) return false;
      const c = md(x * x * x + 7n), y0 = pow(c, (P + 1n) / 4n); if (md(y0 * y0) !== c) return false; const y = y0 & 1n ? P - y0 : y0;
      const e = md(num(await tagged('BIP0340/challenge', b32(r), pk, msg)), N), R = add(mul(s), mul(md(-e, N), [x, y, 1n])); if (!R[2]) return false;
      const [rx, ry] = aff(R); return rx === r && !(ry & 1n);
    }
    return { pub, sign, verify, sha, hex, unhex };
  })();
  const RELAYS = ['wss://relay.damus.io', 'wss://relay.primal.net', 'wss://relay.snort.social', 'wss://nos.lol'];
  const TOPIC = 'pocket-arcade-tgs-chat-v3', NTFY = 'https://ntfy.sh/' + TOPIC;
  const HOURS = 12, ACTIVE = 15 * 60 * 1000; // history window; someone counts as "here" for 15 min after they speak or join
  const html = document.documentElement;
  let stopped = false, started = false, lastSent = 0, ntfyId = '', chan = null, keyHex = store.get('pa-chat-key', '');
  if (!/^[0-9a-f]{64}$/.test(keyHex)) { keyHex = SCH.hex(crypto.getRandomValues(new Uint8Array(32))); store.set('pa-chat-key', keyHex); }
  const sk = SCH.unhex(keyHex), pk = SCH.hex(SCH.pub(sk));
  const enc = new TextEncoder();
  const ready = SCH.sha(enc.encode(TOPIC)).then((h) => { chan = SCH.hex(h); });
  const seenAt = new Map();
  const roads = new Map(); // url -> { ws, up }
  const isLive = () => [...roads.values()].some((r) => r.up);
  const recount = () => {
    const now = Date.now(); let n = 0; for (const [k, t] of seenAt) { if (now - t < ACTIVE) n++; else seenAt.delete(k); }
    const live = isLive(); setCount(live ? n : 0); box.classList.toggle('live', live);
    if (live && !n) status('online'); else if (!live) status(!name ? 'not joined' : started ? 'reconnecting…' : 'connecting…');
  };
  setInterval(recount, 30000);
  // Everything that arrives goes through here. A message has to be a small, well-formed event for this room, recent,
  // correctly signed by the key it claims, and within the speed limits, or it is dropped without a trace.
  const HEX = (s, n) => typeof s === 'string' && s.length === n && /^[0-9a-f]+$/.test(s);
  const known = new Set(), rate = new Map(), lastText = new Map(); let queue = [], working = false;
  const idOf = async (ev) => SCH.hex(await SCH.sha(enc.encode(JSON.stringify([0, ev.pubkey, ev.created_at, ev.kind, ev.tags, ev.content]))));
  const allowed = (key, ts) => { // each person: 6 in 15 s and 40 in the whole window; everyone together: 30 in 15 s
    for (const [k, max] of [[key, 6], ['all', 30]]) { const l = (rate.get(k) || []).filter((t) => Math.abs(ts - t) < 15000); if (l.length >= max) return false; }
    const n = rate.get('n' + key) || 0; if (n >= 40) return false; rate.set('n' + key, n + 1);
    for (const k of [key, 'all']) { const l = rate.get(k) || []; l.push(ts); rate.set(k, l.slice(-200)); } return true;
  };
  function take(ev) {
    if (!ev || typeof ev !== 'object' || ev.kind !== 42 || !HEX(ev.id, 64) || !HEX(ev.pubkey, 64) || !HEX(ev.sig, 128) || !Number.isInteger(ev.created_at)) return;
    if (typeof ev.content !== 'string' || ev.content.length > 1200 || !Array.isArray(ev.tags) || ev.tags.length > 8 || !ev.tags.some((t) => Array.isArray(t) && t[0] === 'e' && t[1] === chan)) return;
    if (known.has(ev.id) || queue.length > 300) return; const ts = ev.created_at * 1000, now = Date.now(); if (ts > now + 120e3 || now - ts > HOURS * 3600e3) return;
    known.add(ev.id); if (known.size > 2000) known.delete(known.values().next().value); queue.push(ev); work();
  }
  async function work() { // checking signatures is slow maths, so take them one at a time and let the page breathe
    if (working) return; working = true;
    while (queue.length) { const ev = queue.shift(); try { if (!blocked.has(ev.pubkey) && await idOf(ev) === ev.id && (ev.pubkey === pk || await SCH.verify(SCH.unhex(ev.sig), SCH.unhex(ev.id), SCH.unhex(ev.pubkey)))) accept(ev); } catch { /* not a real event */ } await new Promise((r) => setTimeout(r, 0)); }
    working = false;
  }
  const names = new Map();
  function accept(ev) {
    let d; try { d = JSON.parse(ev.content); } catch { return; }
    if (!d || typeof d !== 'object' || d.v !== 3) return;
    const ts = Math.min(Date.now(), ev.created_at * 1000), key = ev.pubkey, n = cleanName(d.n); if (!allowed(key, ts)) return;
    if (d.k === 'rep') { if (!HEX(d.t, 64)) return; const f = flags.get(d.t) || new Set(); f.add(key); flags.set(d.t, f); if (flags.size > 500) flags.delete(flags.keys().next().value); if (f.size === HIDE_AT) redraw(); return; }
    seenAt.set(key, Math.max(seenAt.get(key) || 0, ts));
    const old = names.get(key); if (!old || ts >= old.ts) names.set(key, { n, ts }); // what this person was last called
    if (d.k === 'name') { if (!old || old.n !== n) addMsg({ id: ev.id, pk: key, k: 'sys', x: `${old && old.ts <= ts ? old.n : '#' + key.slice(0, 4)} is now ${n}`, ts }); }
    else if (d.k === 'join') { if (key !== pk) addMsg({ id: ev.id, pk: key, k: 'sys', x: `${n} joined`, ts }); }
    else { const x = clean(d.x, MAX_LEN), was = lastText.get(key); if (!x || (was && was.x === x && Math.abs(ts - was.ts) < 30000)) return; lastText.set(key, { x, ts }); addMsg({ id: ev.id, pk: key, n, x, ts }); }
    recount();
  }
  const nostrEvent = async (content) => {
    await ready;
    const ev = { pubkey: pk, created_at: Math.floor(Date.now() / 1000), kind: 42, tags: [['e', chan, '', 'root'], ['expiration', String(Math.floor(Date.now() / 1000) + HOURS * 3600)]], content }; // relays that support it delete the message after the 12 hours
    ev.id = SCH.hex(await SCH.sha(enc.encode(JSON.stringify([0, ev.pubkey, ev.created_at, ev.kind, ev.tags, ev.content]))));
    ev.sig = SCH.hex(await SCH.sign(SCH.unhex(ev.id), sk, crypto.getRandomValues(new Uint8Array(32))));
    return ev;
  };
  const post = async (body) => {
    let sent = 0, ev; try { ev = await nostrEvent(JSON.stringify(body)); } catch { return false; }
    take(ev); // show it straight away
    for (const [u, r] of roads) if (u !== 'ntfy' && r.up) { try { r.ws.send(JSON.stringify(['EVENT', ev])); sent++; } catch { /* closing */ } }
    try { if ((await fetch(NTFY, { method: 'POST', body: JSON.stringify(ev) })).ok) sent++; } catch { /* that road is down */ }
    return sent > 0;
  };
  const say = (what, text) => {
    if (!name) return;
    if (what === 'join') { const k = 'pa-chat-joined', last = +store.get(k, '0'); if (Date.now() - last < ACTIVE) return; store.set(k, String(Date.now())); }
    post(what === 'msg' ? { v: 3, n: name, x: text } : what === 'rep' ? { v: 3, n: name, k: 'rep', t: text } : { v: 3, n: name, k: what }).then((ok) => { if (!ok) status('couldn’t send, try again'); });
  };
  const sentAt = []; let lastSaid = '';
  const nope = (why) => { status(why); box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake'); };
  sendForm.onsubmit = (e) => {
    e.preventDefault();
    const raw = tidy(sendIn.value, MAX_LEN), text = clean(raw, MAX_LEN), now = Date.now(), bad = privateIn(raw);
    if (!text) return;
    if (bad) { nope(`not sent: that looks like ${bad}`); return; } // keep private things off a public chat, even by accident
    while (sentAt.length && now - sentAt[0] > 30000) sentAt.shift();
    if (now - lastSent < GAP || sentAt.length >= 8) { nope('slow down a little'); return; }
    if (text === lastSaid && now - lastSent < 30000) { nope('you just said that'); return; }
    if (!isLive()) { nope('not connected yet…'); return; }
    lastSent = now; sentAt.push(now); lastSaid = text; sendIn.value = ''; say('msg', text);
  };
  let joinedOnce = false;
  const upNow = (r) => { r.up = true; r.fails = 0; recount(); if (!joinedOnce) { joinedOnce = true; say('join'); } };
  function road(url, open, onmsg) { // one WebSocket that keeps itself connected
    const r = roads.get(url) || { up: false, fails: 0 }; roads.set(url, r);
    if (stopped) return;
    let ws; try { ws = r.ws = new WebSocket(open()); } catch { r.fails++; setTimeout(() => road(url, open, onmsg), 5000); return; }
    const guard = setTimeout(() => { if (!r.up) ws.close(); }, 9000);
    ws.onopen = () => { if (url !== 'ntfy') { ws.send(JSON.stringify(['REQ', 'pa', { kinds: [42], '#e': [chan], since: since(), limit: 80 }])); upNow(r); } };
    ws.onmessage = (e) => { if (typeof e.data === 'string' && e.data.length < 16384) onmsg(e.data, r); };
    ws.onclose = () => {
      clearTimeout(guard); if (r.ws !== ws) return;
      r.up = false; r.fails++; recount();
      if (!stopped) setTimeout(() => road(url, open, onmsg), Math.min(60000, 1500 * 2 ** Math.min(r.fails, 5)) * (0.7 + Math.random() * 0.6));
    };
  }
  // checking a backlog of signatures would make a running game stutter, so in a game only new messages come in until chat is opened
  var wantAll = !inGame; const since = () => Math.floor(Date.now() / 1000) - (wantAll ? HOURS * 3600 : 5);
  function moreHistory() {
    if (wantAll) return; wantAll = true; if (!started) return;
    for (const [u, r] of roads) if (u !== 'ntfy' && r.up) try { r.ws.send(JSON.stringify(['REQ', 'pa', { kinds: [42], '#e': [chan], since: since(), limit: 80 }])); } catch { /* closing */ }
    fetch(NTFY + '/json?poll=1&since=' + HOURS + 'h').then((r) => r.text()).then((t) => { for (const l of t.split('\n').slice(-150)) try { const ev = JSON.parse(l); if (ev.event === 'message') take(JSON.parse(ev.message)); } catch { /* not ours */ } }).catch(() => {});
  }
  function connect() {
    started = true; status('connecting…');
    ready.then(() => {
      for (const u of RELAYS) road(u, () => u, (data) => { let m; try { m = JSON.parse(data); } catch { return; } if (Array.isArray(m) && m[0] === 'EVENT') take(m[2]); });
      road('ntfy', () => NTFY.replace('https:', 'wss:') + '/ws?since=' + (ntfyId || (wantAll ? HOURS + 'h' : Math.floor(Date.now() / 1000))), (data, r) => {
        let ev; try { ev = JSON.parse(data); } catch { return; } if (!ev) return;
        if (ev.event === 'open') upNow(r);
        else if (ev.event === 'message' && typeof ev.message === 'string') { if (ev.id) ntfyId = ev.id; let inner; try { inner = JSON.parse(ev.message); } catch { return; } take(inner); }
      });
    });
  }

  // connect once the arcade is unlocked and the visitor has agreed to join
  showForms(); setOpen(isOpen); showBlocked();
  const go = () => { if (go.done || !agreed || (!inGame && !html.classList.contains('open'))) return; go.done = true; connect(); };
  if (inGame || html.classList.contains('open')) go();
  else new MutationObserver((_, o) => { if (html.classList.contains('open')) { o.disconnect(); go(); } }).observe(html, { attributes: true, attributeFilter: ['class'] });
  addEventListener('pagehide', () => { stopped = true; for (const r of roads.values()) try { r.ws && r.ws.close(); } catch { /* gone */ } });
  window.__chat = { take, clean, cleanName, privateIn, get chan() { return chan; }, get history() { return history; }, get open() { return isLive(); }, get roads() { return Object.fromEntries([...roads].map(([u, r]) => [u, r.up])); } };
})();
