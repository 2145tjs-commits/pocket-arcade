// Pocket Arcade chat: a small live chat box in the corner of the home page.
// There's no chat server of our own. Everyone online meets in one PeerJS room:
// the first person to arrive quietly hosts it and relays messages to everyone else,
// and if the host leaves, someone else takes over. Messages are kept only while someone is online.
(function chat() {
  if (!document.body.classList.contains('big')) return; // full arcade page only, not the extension popup
  const ROOM = 'pocket-arcade-2145tgs-chat-room-v1';
  const MAX_LEN = 200, KEEP = 60, GAP = 800; // characters per message, messages kept, ms between messages
  const PEER_OPTS = {
    debug: 0,
    config: { iceServers: [
      { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
      { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' },
    ] },
    ...(window.__chatServer || {}), // tests point this at a local PeerJS server
  };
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
      <p class="chatNote">Be nice. No links. Messages vanish when everyone leaves.</p>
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
  let history = []; // what this browser has seen; becomes the room's history if it ends up hosting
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
  const setCount = (n) => { countEl.textContent = n ? `${n} online` : ''; statusEl.textContent = n ? `${n} online` : statusEl.textContent; box.classList.toggle('live', n > 0); };
  const status = (s) => { statusEl.textContent = s; };

  // ---- the room ----
  let peer = null, hosting = false, hostConn = null, retryT = 0, lastSent = 0;
  const guests = new Map(); // host only: peer id -> { c, name, last }
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const broadcast = (d) => { for (const g of guests.values()) if (g.c.open) g.c.send(d); };
  const roomCount = () => 1 + [...guests.values()].filter((g) => g.c.open).length;
  const present = (n) => { for (let i = history.length - 1; i >= 0; i--) { const m = history[i]; if (m.k === 'sys' && m.who === n) return m.ev === 'in'; } return false; };
  const hostPost = (from, text, kind, ev, who) => { // host: validate, store, send to everyone
    const m = kind === 'sys' ? { id: newId(), k: 'sys', x: clean(text, 80), ts: Date.now(), ev, who } : { id: newId(), n: cleanName(from), x: clean(text, MAX_LEN), ts: Date.now() };
    if (!m.x) return;
    addMsg(m); broadcast({ t: 'msg', m });
  };
  const say = (what, text) => {
    if (what === 'join' && !name) return;
    if (hosting) { if (what === 'msg') hostPost(name, text); else if (what === 'join' && !present(name)) hostPost('', `${name} joined`, 'sys', 'in', name); }
    else if (hostConn && hostConn.open) hostConn.send(what === 'msg' ? { t: 'msg', x: text, n: name } : { t: 'hi', n: name });
  };
  sendForm.onsubmit = (e) => {
    e.preventDefault();
    const inp = sendForm.querySelector('input'), text = clean(inp.value, MAX_LEN);
    if (!text) return;
    if (Date.now() - lastSent < GAP) { box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake'); return; }
    if (!hosting && !(hostConn && hostConn.open)) { status('not connected yet…'); return; }
    lastSent = Date.now(); inp.value = ''; say('msg', text);
  };

  const reconnect = (ms) => { clearTimeout(retryT); retryT = setTimeout(start, ms); };
  const teardown = () => { hosting = false; hostConn = null; guests.clear(); if (peer) { try { peer.destroy(); } catch { /* already gone */ } } peer = null; };

  function start() { // try to become the host; if the room already has one, join it instead
    teardown(); status('connecting…');
    if (!window.Peer) { status('chat unavailable'); return; }
    const p = peer = new window.Peer(ROOM, PEER_OPTS);
    p.on('open', () => { hosting = true; status('online'); setCount(1); if (name && !present(name)) hostPost('', `${name} joined`, 'sys', 'in', name); });
    p.on('connection', (c) => {
      c.on('open', () => { guests.set(c.peer, { c, name: '', last: 0 }); c.send({ t: 'hist', m: history }); broadcast({ t: 'count', n: roomCount() }); setCount(roomCount()); });
      c.on('data', (d) => {
        const g = guests.get(c.peer); if (!g || !d || typeof d !== 'object') return;
        if (d.t === 'hi') { g.name = cleanName(d.n); if (!present(g.name)) hostPost('', `${g.name} joined`, 'sys', 'in', g.name); }
        else if (d.t === 'msg') { const now = Date.now(); if (now - g.last < GAP - 100) return; g.last = now; g.name = cleanName(d.n || g.name); hostPost(g.name, d.x); }
      });
      const gone = () => { const g = guests.get(c.peer); if (!g) return; guests.delete(c.peer); if (g.name && ![...guests.values()].some((o) => o.name === g.name)) hostPost('', `${g.name} left`, 'sys', 'out', g.name); broadcast({ t: 'count', n: roomCount() }); setCount(roomCount()); };
      c.on('close', gone); c.on('error', gone);
    });
    p.on('error', (e) => {
      if (p !== peer) return;
      if (e.type === 'unavailable-id') join();
      else if (e.type === 'peer-unavailable') reconnect(300 + Math.random() * 1200); // the host vanished: race to take over
      else { status('offline, retrying…'); setCount(0); reconnect(4000 + Math.random() * 3000); }
    });
    p.on('disconnected', () => { if (p === peer && hosting) { try { p.reconnect(); } catch { reconnect(3000); } } });
  }
  function join() {
    teardown(); status('joining…');
    const p = peer = new window.Peer(PEER_OPTS);
    p.on('open', () => {
      const c = hostConn = p.connect(ROOM, { reliable: true });
      const fail = setTimeout(() => { if (!c.open) reconnect(500 + Math.random() * 1500); }, 9000);
      c.on('open', () => { clearTimeout(fail); status('online'); if (name) c.send({ t: 'hi', n: name }); });
      c.on('data', (d) => {
        if (!d || typeof d !== 'object') return;
        if (d.t === 'hist' && Array.isArray(d.m)) setHistory(d.m);
        else if (d.t === 'msg' && d.m) addMsg(d.m);
        else if (d.t === 'count') setCount(d.n | 0);
      });
      const lost = () => { if (p !== peer) return; status('reconnecting…'); setCount(0); reconnect(300 + Math.random() * 1500); };
      c.on('close', lost); c.on('error', lost);
    });
    p.on('error', (e) => { if (p !== peer) return; if (e.type === 'peer-unavailable') reconnect(300 + Math.random() * 1200); else { status('offline, retrying…'); reconnect(4000 + Math.random() * 3000); } });
  }

  // wait until the arcade is unlocked, then connect
  showForms(); setOpen(isOpen);
  const go = () => { if (go.done) return; go.done = true; start(); };
  const html = document.documentElement;
  if (html.classList.contains('open')) go();
  else new MutationObserver((_, o) => { if (html.classList.contains('open')) { o.disconnect(); go(); } }).observe(html, { attributes: true, attributeFilter: ['class'] });
  addEventListener('pagehide', teardown);
  window.__chat = { get hosting() { return hosting; }, get history() { return history; }, get open() { return !!(hostConn && hostConn.open) || hosting; } };
})();
