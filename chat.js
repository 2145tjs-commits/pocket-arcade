// Pocket Arcade chat: a small live chat box in the corner of the home page.
// Messages go through a public ntfy.sh topic over ordinary HTTPS/WebSocket (port 443), so it works on
// networks that block peer-to-peer connections. ntfy keeps the last 12 hours, which becomes the history.
// If a network blocks ntfy.sh itself, sending and polling fall back to the arcade's own /api/chat relay.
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

  // ---- the room: a public ntfy.sh topic (plain HTTPS + WebSocket on port 443, keeps 12 h of messages) ----
  const TOPIC = 'pocket-arcade-tgs-chat-v2', NTFY = 'https://ntfy.sh/' + TOPIC;
  const ACTIVE = 15 * 60 * 1000; // someone counts as "here" for 15 minutes after they last spoke or joined
  let ws = null, pollT = 0, retryT = 0, lastSent = 0, lastId = '', wsFails = 0, live = false, stopped = false;
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const seenAt = new Map(); // name -> last time they spoke or joined
  const recount = () => { const now = Date.now(); let n = 0; for (const [k, t] of seenAt) { if (now - t < ACTIVE) n++; else seenAt.delete(k); } setCount(live ? n : 0); box.classList.toggle('live', live); if (live && !n) status('online'); };
  setInterval(recount, 30000);
  const take = (ev) => { // one ntfy event -> a chat line
    if (!ev || ev.event !== 'message' || typeof ev.message !== 'string') return;
    if (ev.id) lastId = ev.id;
    let d; try { d = JSON.parse(ev.message); } catch { return; }
    if (!d || d.v !== 2 || typeof d.id !== 'string') return;
    const ts = Math.min(Date.now(), (ev.time || 0) * 1000 || Date.now()), n = cleanName(d.n);
    seenAt.set(n, Math.max(seenAt.get(n) || 0, ts));
    if (d.k === 'join') addMsg({ id: d.id.slice(0, 24), k: 'sys', x: `${n} joined`, ts, ev: 'in', who: n });
    else { const x = clean(d.x, MAX_LEN); if (x) addMsg({ id: d.id.slice(0, 24), n, x, ts, mine: n === name && Date.now() - ts < 5000 }); }
    history.sort((a, b) => a.ts - b.ts);
    recount();
  };
  const post = async (body) => { // straight to ntfy; if this network blocks that, through the arcade's own relay
    const s = JSON.stringify(body);
    try { const r = await fetch(NTFY, { method: 'POST', body: s }); if (r.ok) return true; } catch { /* blocked here */ }
    try { const r = await fetch('/api/chat', { method: 'POST', body: s, headers: { 'content-type': 'application/json' } }); return r.ok; } catch { return false; }
  };
  const say = (what, text) => {
    if (!name) return;
    if (what === 'join') { // one "joined" line per visit (not on every page load)
      const k = 'pa-chat-joined', last = +store.get(k, '0');
      if (Date.now() - last < ACTIVE) return;
      store.set(k, String(Date.now()));
    }
    post(what === 'msg' ? { v: 2, id: newId(), n: name, x: text } : { v: 2, id: newId(), n: name, k: 'join' }).then((ok) => { if (!ok) status('couldn’t send — try again'); });
  };
  sendForm.onsubmit = (e) => {
    e.preventDefault();
    const inp = sendForm.querySelector('input'), text = clean(inp.value, MAX_LEN);
    if (!text) return;
    if (Date.now() - lastSent < GAP) { box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake'); return; }
    lastSent = Date.now(); inp.value = ''; say('msg', text);
  };

  const goLive = () => { if (!live) { live = true; status('online'); recount(); say('join'); } };
  async function poll() { // fallback when WebSockets are blocked: ask for new messages every few seconds
    if (stopped) return;
    const q = '/json?poll=1&since=' + (lastId || '12h');
    let txt = null;
    try { const r = await fetch(NTFY + q, { cache: 'no-store' }); if (r.ok) txt = await r.text(); } catch { /* try the relay */ }
    if (txt === null) try { const r = await fetch('/api/chat?since=' + encodeURIComponent(lastId || '12h'), { cache: 'no-store' }); if (r.ok) txt = await r.text(); } catch { /* offline */ }
    if (txt === null) { live = false; status('offline, retrying…'); setCount(0); }
    else { goLive(); for (const line of txt.split('\n')) if (line.trim()) { try { take(JSON.parse(line)); } catch { /* bad line */ } } }
    clearTimeout(pollT); pollT = setTimeout(poll, document.hidden ? 15000 : 4000);
  }
  function connect() {
    if (stopped) return;
    if (wsFails >= 2 || !window.WebSocket) { poll(); return; }
    status('connecting…');
    let opened = false;
    try { ws = new WebSocket(NTFY.replace('https:', 'wss:') + '/ws?since=' + (lastId || '12h')); } catch { wsFails++; connect(); return; }
    const sock = ws;
    const guard = setTimeout(() => { if (!opened) sock.close(); }, 8000);
    sock.onmessage = (e) => { let ev; try { ev = JSON.parse(e.data); } catch { return; } if (ev.event === 'open') { opened = true; wsFails = 0; clearTimeout(guard); goLive(); } else take(ev); };
    sock.onclose = () => {
      clearTimeout(guard); if (sock !== ws || stopped) return;
      if (!opened) wsFails++;
      live = false; setCount(0); status('reconnecting…');
      clearTimeout(retryT); retryT = setTimeout(connect, opened ? 1000 + Math.random() * 2000 : 500);
    };
  }

  // wait until the arcade is unlocked, then connect
  showForms(); setOpen(isOpen);
  const go = () => { if (go.done) return; go.done = true; connect(); };
  const html = document.documentElement;
  if (html.classList.contains('open')) go();
  else new MutationObserver((_, o) => { if (html.classList.contains('open')) { o.disconnect(); go(); } }).observe(html, { attributes: true, attributeFilter: ['class'] });
  addEventListener('pagehide', () => { stopped = true; clearTimeout(pollT); clearTimeout(retryT); if (ws) try { ws.close(); } catch { /* gone */ } });
  window.__chat = { get history() { return history; }, get open() { return live; }, get mode() { return wsFails >= 2 ? 'poll' : 'ws'; } };
})();
