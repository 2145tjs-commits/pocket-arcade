'use strict';
// Online play. The host's game is the real world: it owns time, weather, mobs and dropped items.
// Friends get the seed plus every block change when they join, then everyone streams their position
// and block edits; the host relays them to the others.
const NAME_KEY = 'lumenfall.name';
const r2 = v => Math.round(v * 100) / 100;

Object.assign(Game, {
  playerName() {
    const el = UI.$('netName');
    let n = ((el && el.value) || store(NAME_KEY) || '').replace(/[<>]/g, '').trim().slice(0, 16);
    if (!n) n = 'Player' + Math.floor(100 + Math.random() * 900);
    store(NAME_KEY, n); if (el) el.value = n; return n;
  },
  netStatus(msg) { this.netMsg = msg; const el = UI.$('netStatus'); if (el) el.textContent = msg; },

  // ---------- hosting ----------
  async openToOnline() {
    if (this.net || !this.inGame) { this.renderNetPanel(); return; }
    const net = this.net = { role: 'host', name: this.playerName(), peers: new Map(), pending: 0, nextId: 1, code: null, sig: null, answered: new Set(), sendT: 0, snapT: 0, timeT: 0 };
    this.netStatus('Getting a code...'); this.renderNetPanel();
    for (let tries = 0; tries < 4; tries++) {
      const code = makeCode(), sig = new Signal(roomId(code));
      try { await sig.open(); } catch (e) { sig.close(); if (this.net !== net) return; if (e.message === 'taken') continue; break; }
      if (this.net !== net) { sig.close(); return; }
      net.sig = sig; net.code = code;
      sig.onmsg = m => this.hostSignal(net, m);
      sig.onclose = () => { if (this.net === net && net.sig === sig) { net.sig = null; this.netStatus('Lost the code server: friends already here keep playing, but new friends cannot join. Close online and open it again for a new code.'); this.renderNetPanel(); } };
      this.netStatus('Friends press "Play online" on the Lumenfall title screen and type this code.');
      this.chatLine('Your world is online. Code: ' + code, 'sys'); this.renderNetPanel();
      return;
    }
    this.net = null; this.netStatus("Couldn't reach the code server. Check your internet and try again."); this.renderNetPanel();
  },
  async hostSignal(net, m) {
    if (this.net !== net || m.type !== 'OFFER' || !m.payload || !m.payload.lf) return;
    if (net.peers.size + net.pending >= NET_MAX) { net.sig.to(m.src, 'ANSWER', { lf: 1, full: 1 }); return; }
    if (net.answered.has(m.src)) return; // a resend of an offer we already answered
    net.answered.add(m.src);
    const g = { id: net.nextId++, name: 'Player', peer: new Peer(), ready: false };
    net.pending++; let counted = true; const done = () => { if (counted) { counted = false; net.pending--; } };
    g.peer.onmsg = msg => { if (this.net === net) this.hostMsg(net, g, msg); };
    g.peer.onopen = () => done();
    g.peer.onclose = () => { done(); if (this.net === net) this.guestLeft(net, g); };
    setTimeout(done, 30000);
    try { net.sig.to(m.src, 'ANSWER', { lf: 1, sdp: await g.peer.answerRaw(m.payload.sdp) }); } catch (e) { done(); }
  },
  broadcast(m, fast, except) { if (!this.net || this.net.role !== 'host') return; for (const g of this.net.peers.values()) if (g.ready && g.id !== except) g.peer.send(m, fast); },
  netSend(m, fast) {
    const net = this.net; if (!net) return;
    if (net.role === 'host') this.broadcast(m, fast); else net.host.send(m, fast);
  },
  roster() { const n = this.net; return [[0, n.name], ...[...n.peers.values()].filter(g => g.ready).map(g => [g.id, g.name])]; },
  hostMsg(net, g, m) {
    if (m.t === 'hello') {
      if (g.ready) return;
      g.name = String(m.name || 'Player').replace(/[<>]/g, '').slice(0, 16) || 'Player'; g.ready = true; net.peers.set(g.id, g);
      const rp = new RemotePlayer(g.id, g.name); rp.onHurt = (a, src, kb) => g.peer.send({ t: 'hurt', a, src, kb });
      this.remotes.set(g.id, rp);
      this.sendWelcome(g, false);
      const roster = this.roster(); this.broadcast({ t: 'roster', l: roster });
      this.broadcast({ t: 'chat', sys: 1, text: g.name + ' joined the world' }, false, g.id);
      this.chatLine(g.name + ' joined the world', 'sys'); this.renderNetPanel();
      return;
    }
    if (!g.ready) return;
    const rp = this.remotes.get(g.id), v3 = a => Array.isArray(a) && a.length === 3 && a.every(q => Number.isFinite(q) && Math.abs(q) < 1e7); // three sane numbers
    const cell = [m.x, m.y, m.z].every(Number.isInteger), stack = q => q === null || q === undefined || (typeof q === 'object' && !!ITEMS[q.id] && Number.isInteger(q.count) && q.count > 0 && q.count <= 64);
    if (m.t === 'p') { if (!rp || !v3(m.p) || !Number.isFinite(m.y)) return; rp.setState(m); m.id = g.id; this.broadcast(m, true, g.id); }
    else if (m.t === 'set') { if (BLOCKS[m.id] && cell) { this.world.applyEdit(m.x, m.y, m.z, m.id); this.broadcast(m, false, g.id); } }
    else if (m.t === 'drop') { if (ITEMS[m.id] && v3(m.pos) && (m.vel === undefined || m.vel === null || v3(m.vel)) && m.n > 0) this.spawnDrop(m.id, Math.min(64, m.n | 0), m.dur === null ? undefined : m.dur, m.pos, m.vel, m.pd); }
    else if (m.t === 'shoot') { if (v3(m.pos) && v3(m.vel) && this.arrows.length < 300) this.arrows.push(new Arrow(m.pos, m.vel, 'remote' + g.id, Math.min(9, +m.dmg || 2))); }
    else if (m.t === 'copen') { if (cell) g.peer.send({ t: 'cdata', key: m.key, slots: this.world.containerAt(m.x, m.y, m.z) }); }
    else if (m.t === 'cset') { if (typeof m.key === 'string' && m.key.length < 48 && Array.isArray(m.slots) && m.slots.length === 27 && m.slots.every(stack)) { this.world.containers.set(m.key, m.slots); if (this.openChest && this.openChest.key === m.key) { this.openChest.slots = m.slots; UI.renderInventory(); } this.broadcast(m, false, g.id); } }
    else if (m.t === 'prime') { if (cell && this.tnts.length < 200) this.primeTNT(m.x, m.y, m.z, 4); }
    else if (m.t === 'hit') {
      const mob = this.mobs.find(x => x.nid === m.m);
      if (mob && mob.damage(Math.min(10, +m.dmg || 1), m.from)) { if (mob.dead) this.mobDrops(mob); }
    } else if (m.t === 'chat') {
      const text = String(m.text || '').slice(0, 160), now = performance.now(); if (!text || now - (g.saidAt || -1e4) < 600) return; g.saidAt = now;
      this.broadcast({ t: 'chat', name: g.name, text }); this.chatLine(text, '', g.name);
    }
  },
  sendWelcome(g, keep) {
    const net = this.net, p = this.player;
    const data = JSON.stringify({ you: g.id, hostName: net.name, seedText: this.seedText, mode: this.mode, dim: this.dim, keep, at: keep ? p.pos : null, time: this.time, day: this.day, rain: this.rain, rainTarget: this.rainTarget, spawn: p.spawn, edits: this.world.serializeEdits() });
    const N = 48000, n = Math.ceil(data.length / N);
    for (let i = 0; i < n; i++) g.peer.send({ t: 'w', i, n, d: data.slice(i * N, (i + 1) * N) });
  },
  // the host changed dimension: bring every friend along, keeping their inventories
  netResync() { const net = this.net; if (!net || net.role !== 'host') return; for (const g of net.peers.values()) if (g.ready) this.sendWelcome(g, true); this.broadcast({ t: 'roster', l: this.roster() }); },
  netSendTo(id, msg) { const g = this.net && this.net.peers.get(id); if (g) g.peer.send(msg); },
  guestLeft(net, g) {
    if (!net.peers.has(g.id)) return;
    net.peers.delete(g.id); this.remotes.delete(g.id);
    this.broadcast({ t: 'roster', l: this.roster() }); this.broadcast({ t: 'chat', sys: 1, text: g.name + ' left' });
    this.chatLine(g.name + ' left', 'sys'); this.renderNetPanel();
  },
  netGive(r, d) {
    const g = this.net && this.net.peers.get(r.id); if (!g) return;
    g.peer.send({ t: 'give', id: d.id, n: d.count, dur: d.dur === undefined ? null : d.dur });
  },

  // ---------- joining ----------
  async joinOnline() {
    const $ = UI.$, code = cleanCode($('joinCode').value); $('joinCode').value = code;
    const say = msg => { $('joinStatus').textContent = msg; };
    if (code.length !== 5) { say('Codes are 5 letters and numbers.'); return; }
    if (this.joining) return; this.joining = true; $('btnJoin').disabled = true; AUDIO.init();
    let to = 0, resend = 0, heard = false;
    const sig = new Signal('lumenfall-v1-g' + Math.random().toString(36).slice(2, 12));
    const net = { role: 'guest', name: this.playerName(), host: new Peer(), parts: [], myId: null, mobMap: new Map(), dropMap: new Map(), sendT: 0 };
    const peer = net.host;
    const fail = msg => { clearTimeout(to); clearTimeout(resend); say(msg); this.joining = false; $('btnJoin').disabled = false; try { sig.close(); } catch (e) { } if (this.net !== net) peer.close(); };
    say('Finding the world...');
    try { await sig.open(); } catch (e) { fail("Couldn't reach the code server. Check your internet and try again."); return; }
    peer.onopen = () => { clearTimeout(to); clearTimeout(resend); sig.close(); this.joining = false; $('btnJoin').disabled = false; this.net = net; say('Connected! Downloading the world...'); peer.send({ t: 'hello', name: net.name }); };
    peer.onmsg = m => { if (this.net === net) this.guestMsg(m); };
    peer.onclose = () => { if (this.net === net) this.netLost('Lost the connection to the host.'); else if (this.joining) fail("Found the world but couldn't connect. Press Join to try again."); };
    sig.onmsg = async m => {
      if (m.type === 'EXPIRE') fail('No world with that code. Check it with your friend: their world has to be open to online.');
      else if (m.type === 'ANSWER' && m.payload && m.payload.lf) {
        if (m.payload.full) fail('That world is full (8 players).');
        else if (!heard) { heard = true; say('Found it! Connecting...'); try { await peer.acceptAnswerRaw(m.payload.sdp); } catch (e) { fail('Could not connect. Try again.'); } }
      }
    };
    let offer; try { offer = await peer.offerRaw(); } catch (e) { fail('Could not connect. Check your internet.'); return; }
    sig.to(roomId(code), 'OFFER', { lf: 1, sdp: offer });
    say('Knocking...');
    resend = setTimeout(() => { if (!heard && this.joining) sig.to(roomId(code), 'OFFER', { lf: 1, sdp: offer }); }, 6000);
    to = setTimeout(() => { if (!peer.opened) fail(heard ? "Found the world but couldn't connect. Press Join to try again." : "The host didn't answer. Check the code, and make sure their world is still open to online."); }, 25000);
  },
  guestMsg(m) {
    const net = this.net;
    if (m.t === 'w') {
      net.parts[m.i] = m.d;
      if (net.parts.filter(x => x !== undefined).length === m.n) {
        let d; try { d = JSON.parse(net.parts.join('')); } catch (e) { this.netLost('The world download failed. Try joining again.'); return; }
        net.parts = []; net.myId = d.you; net.hostName = d.hostName;
        const keep = d.keep && this.player ? { inv: this.player.inv.slots.map((q) => q && Object.assign({}, q)), hp: this.player.health, food: this.player.food, sel: this.player.selected } : null;
        const roster = net.roster;
        this.startWorld(d.seedText, null, false, { mode: d.mode, dim: d.dim, edits: d.edits, spawn: d.spawn, time: d.time, day: d.day, rain: d.rain, rainTarget: d.rainTarget });
        if (keep) { keep.inv.forEach((q, i) => { this.player.inv.slots[i] = q; }); this.player.health = keep.hp; this.player.food = keep.food; this.player.selected = keep.sel; net.roster = roster; }
        if (d.at) { this.player.pos = d.at.slice(); this.spawnReady = true; }
        this.weatherT = 1e9; if (!keep) this.creativeKit(); this.beginLoading();
      }
      return;
    }
    if (!this.world) return;
    if (m.t === 'roster') {
      const ids = new Set();
      for (const [id, name] of m.l) { if (id === net.myId) continue; ids.add(id); if (!this.remotes.has(id)) this.remotes.set(id, new RemotePlayer(id, name)); }
      for (const id of [...this.remotes.keys()]) if (!ids.has(id)) this.remotes.delete(id);
      net.roster = m.l; this.renderNetPanel();
    } else if (m.t === 'p') { const r = this.remotes.get(m.id); if (r && Array.isArray(m.p)) r.setState(m); }
    else if (m.t === 'set') this.world.applyEdit(m.x, m.y, m.z, m.id);
    else if (m.t === 'bset') this.world.setBlocks(m.l);
    else if (m.t === 'boom') this.boomFx(m.c, m.power);
    else if (m.t === 'cdata' || m.t === 'cset') { if (this.openChest && this.openChest.key === m.key) { this.openChest.slots = m.slots; this.openChest.wait = false; UI.renderInventory(); } }
    else if (m.t === 'mobs') { net.mobSnap = m.l; net.arrowSnap = m.a || []; net.tntSnap = m.x || []; this.fireballs = (m.f || []).map(([x, y, z, vx, vy, vz, big]) => new Fireball([x, y, z], [vx, vy, vz], 'host', !!big)); }
    else if (m.t === 'drops') net.dropSnap = m.l;
    else if (m.t === 'give') {
      const p = this.player, left = p.inv.add(m.id, m.n, m.dur === null ? undefined : m.dur);
      if (left) this.spawnDrop(m.id, left, m.dur === null ? undefined : m.dur, [p.pos[0], p.pos[1] + 0.5, p.pos[2]], [0, 2, 0], 2);
      AUDIO.play('pop'); UI.renderHotbar(); if (this.state === 'inventory') UI.renderInventory();
    } else if (m.t === 'hurt') this.player.hurt(m.a, m.src, m.kb);
    else if (m.t === 'xp') this.addXp(this.player, m.n);
    else if (m.t === 'time') {
      let dt = m.time - this.time; if (dt > 0.5) dt -= 1; if (dt < -0.5) dt += 1;
      if (Math.abs(dt) > 0.002 || m.day !== this.day) { this.time = m.time; this.day = m.day; }
      this.rainTarget = m.rainTarget; if (Math.abs(this.rain - m.rain) > 0.1) this.rain = m.rain;
    } else if (m.t === 'chat') this.chatLine(m.text, m.sys ? 'sys' : '', m.name);
    else if (m.t === 'bye') this.netLost('The host closed their world.');
  },
  // guests show the host's mobs and dropped items, smoothed between snapshots
  guestMirror(dt) {
    const net = this.net, w = this.world;
    if (net.mobSnap) {
      const seen = new Set();
      for (const [nid, type, x, y, z, yaw, hurt, dead, fuse, prof, size, charging, angry] of net.mobSnap) {
        seen.add(nid); let m = net.mobMap.get(nid);
        if (!m) { m = new Mob(MOB_LIST[type] || 'zombie', [x, y, z]); m.nid = nid; m.bodyYaw = yaw; net.mobMap.set(nid, m); }
        m.tpos = [x, y, z]; m.tyaw = yaw; m.fuse = fuse || 0; if (prof >= 0) m.prof = PROF_LIST[prof]; if (size && size !== m.size) m.setSize(size); m.charging = !!charging; m.anger = angry ? 1 : 0; if (hurt) m.hurtT = Math.max(m.hurtT, 0.3); if (dead && !m.dead) { m.dead = true; m.deathT = 0; }
      }
      for (const id of [...net.mobMap.keys()]) if (!seen.has(id)) net.mobMap.delete(id);
      net.mobSnap = null;
    }
    this.mobs = [...net.mobMap.values()];
    for (const m of this.mobs) {
      if (!m.tpos) continue;
      const k = 1 - Math.exp(-10 * dt), ox = m.pos[0], oz = m.pos[2];
      if (Math.hypot(m.tpos[0] - m.pos[0], m.tpos[2] - m.pos[2]) > 6) m.pos = m.tpos.slice(); else for (let i = 0; i < 3; i++) m.pos[i] += (m.tpos[i] - m.pos[i]) * k;
      m.vel = [(m.pos[0] - ox) / Math.max(dt, 1e-3), 0, (m.pos[2] - oz) / Math.max(dt, 1e-3)];
      m.walk += Math.hypot(m.vel[0], m.vel[2]) * dt;
      let d = m.tyaw - m.bodyYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); m.bodyYaw += d * Math.min(1, dt * 10);
      m.hurtT = Math.max(0, m.hurtT - dt); if (m.dead) m.deathT += dt;
      const L = w.getLight(Math.floor(m.pos[0]), Math.floor(m.pos[1] + 1.6), Math.floor(m.pos[2])); m.light = [(L >> 4) / 15, (L & 15) / 15];
    }
    if (net.dropSnap) {
      const seen = new Set();
      for (const [uid, id, count, x, y, z] of net.dropSnap) {
        if (!ITEMS[id]) continue; seen.add(uid); let d = net.dropMap.get(uid);
        if (!d) { d = new ItemDrop(id, count, undefined, [x, y, z], [0, 0, 0], 0); d.uid = uid; net.dropMap.set(uid, d); }
        d.count = count; d.tpos = [x, y, z];
      }
      for (const id of [...net.dropMap.keys()]) if (!seen.has(id)) net.dropMap.delete(id);
      net.dropSnap = null;
    }
    this.drops = [...net.dropMap.values()];
    if (net.arrowSnap) { this.arrows = net.arrowSnap.map(([x, y, z, vx, vy, vz]) => { const a = new Arrow([x, y, z], [vx, vy, vz], 'host', 0); if (!vx && !vy && !vz) { a.stuck = true; a.dir = [0, -1, 0]; } return a; }); net.arrowSnap = null; }
    for (const a of this.arrows) if (!a.stuck) for (let i = 0; i < 3; i++) a.pos[i] += a.vel[i] * dt;
    if (net.tntSnap) { this.tnts = net.tntSnap.map(([x, y, z, f]) => new PrimedTNT([x, y, z], f)); net.tntSnap = null; }
    for (const tn of this.tnts) tn.fuse -= dt;
    for (const d of this.drops) {
      d.spin += dt * 1.7; const k = 1 - Math.exp(-12 * dt);
      for (let i = 0; i < 3; i++) d.pos[i] += (d.tpos[i] - d.pos[i]) * k;
      const L = w.getLight(Math.floor(d.pos[0]), Math.floor(d.pos[1] + 0.2), Math.floor(d.pos[2])); d.light = [(L >> 4) / 15, (L & 15) / 15];
    }
  },
  netTick(dt) {
    const net = this.net, p = this.player;
    net.sendT -= dt;
    if (net.sendT <= 0) {
      net.sendT = 1 / 15;
      const st = { t: 'p', p: [r2(p.pos[0]), r2(p.pos[1]), r2(p.pos[2])], y: r2(p.yaw), pi: r2(p.pitch), s: p.sneaking ? 1 : 0, sw: r2(this.swing), d: p.dead || this.state === 'dead' ? 1 : 0, c: p.creative ? 1 : 0, f: p.inv.slots.slice(0, 36).every(Boolean) ? 1 : 0 };
      if (net.role === 'host') { st.id = 0; this.broadcast(st, true); } else net.host.send(st, true);
    }
    if (net.role !== 'host' || !net.peers.size) return;
    net.snapT -= dt;
    if (net.snapT <= 0) {
      net.snapT = 1 / 8;
      this.broadcast({ t: 'mobs', l: this.mobs.map(m => [m.nid, MOB_LIST.indexOf(m.type), r2(m.pos[0]), r2(m.pos[1]), r2(m.pos[2]), r2(m.bodyYaw), m.hurtT > 0.25 || m.burnT > 0.7 ? 1 : 0, m.dead ? 1 : 0, r2(m.fuse), m.prof ? PROF_LIST.indexOf(m.prof) : -1, m.size, m.charging ? 1 : 0, m.anger > 0 ? 1 : 0]),
        f: (this.fireballs || []).map((f) => [r2(f.pos[0]), r2(f.pos[1]), r2(f.pos[2]), r2(f.vel[0]), r2(f.vel[1]), r2(f.vel[2]), f.big ? 1 : 0]),
        a: this.arrows.slice(-60).map(a => a.stuck ? [r2(a.pos[0]), r2(a.pos[1]), r2(a.pos[2]), 0, 0, 0] : [r2(a.pos[0]), r2(a.pos[1]), r2(a.pos[2]), r2(a.vel[0]), r2(a.vel[1]), r2(a.vel[2])]),
        x: this.tnts.map(tn => [r2(tn.pos[0]), r2(tn.pos[1]), r2(tn.pos[2]), r2(tn.fuse)]) }, true);
      this.broadcast({ t: 'drops', l: this.drops.slice(-250).map(d => [d.uid, d.id, d.count, r2(d.pos[0]), r2(d.pos[1]), r2(d.pos[2])]) }, true);
    }
    net.timeT -= dt;
    if (net.timeT <= 0) { net.timeT = 2; this.broadcast({ t: 'time', time: this.time, day: this.day, rain: this.rain, rainTarget: this.rainTarget }); }
  },
  netClose() {
    const net = this.net; if (!net) return; this.net = null;
    if (net.role === 'host') {
      for (const g of net.peers.values()) { g.peer.send({ t: 'bye' }); const pc = g.peer; setTimeout(() => pc.close(), 300); }
      if (net.sig) net.sig.close();
    } else net.host.close();
    this.remotes = new Map(); this.netStatus(''); this.renderNetPanel(); UI.$('tags').innerHTML = '';
  },
  netLost(msg) {
    const wasIn = this.inGame;
    this.netClose();
    if (wasIn) { this.inGame = false; this.leftGuest = true; this.quitToTitle(); UI.$('joinStatus').textContent = msg; UI.show('online'); }
    else UI.$('joinStatus').textContent = msg;
    this.joining = false; UI.$('btnJoin').disabled = false;
  },

  // ---------- UI ----------
  renderNetPanel() {
    const $ = UI.$, net = this.net, box = $('netBox'); if (!box) return;
    const host = net && net.role === 'host', guest = net && net.role === 'guest';
    $('btnHost').hidden = !!net; $('btnHostClose').hidden = !host;
    $('btnQuit').textContent = guest ? 'Leave the world' : 'Save and quit to title';
    box.hidden = !net;
    if (net) {
      $('netCode').textContent = host ? (net.code || '·····') : '';
      $('netCodeRow').hidden = !host;
      const names = host ? this.roster().map(r => r[1]) : (net.roster || []).map(r => r[1]);
      $('netPlayers').textContent = guest ? `In ${net.hostName || 'the host'}'s world · ${names.length} online: ${names.join(', ')}` : `${names.length} online: ${names.join(', ')}`;
      $('netStatus').textContent = host ? this.netMsg || '' : 'Press T to chat.';
    }
    const hud = $('netHud'); hud.hidden = !net;
    if (net) hud.textContent = host ? (net.code ? `Online · code ${net.code} · ${this.roster().length} playing` : 'Online') : `Online · ${(net.roster || []).length || 1} playing`;
  },
  nameTags(F, cam) {
    const box = UI.$('tags'), VP = M4.mul(F.proj, F.view), W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    this.tagsOn = true; const seen = new Set();
    for (const r of this.remotes.values()) {
      let el = box.querySelector(`[data-id="${r.id}"]`);
      if (!el) { el = document.createElement('div'); el.className = 'tag'; el.dataset.id = r.id; el.textContent = r.name; box.appendChild(el); }
      seen.add(String(r.id));
      if (!r.pos || r.dead || !this.inGame) { el.hidden = true; continue; }
      const x = r.pos[0] - cam[0], y = r.pos[1] + 2.15 - (r.sneak ? 0.15 : 0) - cam[1], z = r.pos[2] - cam[2];
      const cx = VP[0] * x + VP[4] * y + VP[8] * z + VP[12], cy = VP[1] * x + VP[5] * y + VP[9] * z + VP[13], cw = VP[3] * x + VP[7] * y + VP[11] * z + VP[15];
      const dist = Math.hypot(x, y, z);
      if (cw <= 0.1 || dist > 72) { el.hidden = true; continue; }
      el.hidden = false; el.style.transform = `translate(${((cx / cw) * 0.5 + 0.5) * W}px,${(0.5 - (cy / cw) * 0.5) * H}px) translate(-50%,-100%)`;
      el.style.opacity = dist > 40 ? 0.55 : 1;
    }
    for (const el of [...box.children]) if (!seen.has(el.dataset.id)) el.remove();
  },
  openChat() {
    if (this.state !== 'play') return;
    this.state = 'chat'; this.mouse.left = this.mouse.right = false;
    const c = UI.$('chatIn'); c.hidden = false; c.value = '';
    if (document.pointerLockElement) document.exitPointerLock();
    setTimeout(() => c.focus(), 0);
  },
  closeChat(send) {
    const c = UI.$('chatIn'), text = c.value.trim().slice(0, 160);
    if (send && text && this.net) {
      if (this.net.role === 'host') { this.broadcast({ t: 'chat', name: this.net.name, text }); this.chatLine(text, '', this.net.name); }
      else this.netSend({ t: 'chat', text });
    }
    c.hidden = true; c.blur(); this.state = 'play'; this.lockPointer();
  },
  chatLine(text, cls, name) {
    const log = UI.$('chatLog'); if (!log) return;
    const el = document.createElement('div'); el.className = 'line ' + (cls || '');
    if (name) { const b = document.createElement('b'); b.textContent = name + ': '; el.appendChild(b); }
    el.appendChild(document.createTextNode(text)); log.appendChild(el);
    while (log.children.length > 8) log.firstChild.remove();
    setTimeout(() => el.classList.add('old'), 12000);
  },
  bindOnline() {
    const $ = UI.$;
    $('netName').value = store(NAME_KEY) || '';
    $('btnOnline').onclick = () => { $('joinStatus').textContent = ''; UI.show('online'); setTimeout(() => $('joinCode').focus(), 0); };
    $('btnOnlineBack').onclick = () => UI.show('title');
    $('btnJoin').onclick = () => this.joinOnline();
    $('joinCode').addEventListener('keydown', e => { if (e.key === 'Enter') this.joinOnline(); });
    $('joinCode').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase(); });
    $('btnHost').onclick = () => this.openToOnline();
    $('btnHostClose').onclick = () => { this.netClose(); this.chatLine('Your world is offline again.', 'sys'); };
    $('btnCopyCode').onclick = () => { const c = this.net && this.net.code; if (!c) return; try { navigator.clipboard.writeText(c).then(() => UI.toast('Code copied'), () => { }); } catch (e) { } };
    const ci = $('chatIn');
    ci.addEventListener('keydown', e => { if (e.key === 'Enter') { this.closeChat(true); e.preventDefault(); } else if (e.key === 'Escape') { this.closeChat(false); e.preventDefault(); } e.stopPropagation(); });
    this.renderNetPanel();
  },
});
