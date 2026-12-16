'use strict';
const SAVE_KEY = 'lumenfall.save.v1', SET_KEY = 'lumenfall.settings.v1';
const DAY_LEN = 1200; // seconds per full day: 10 minutes of daylight, then 10 minutes of night

function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }

const Game = {
  state: 'title', settings: null, keys: {}, mouse: { left: false, right: false, leftEdge: false, rightEdge: false },
  init() {
    this.canvas = document.getElementById('view');
    genTextures();
    this.loadSettings();
    try { this.renderer = new Renderer(this.canvas); this.renderer.compileAll(this.settings); }
    catch (e) { this.fatal(e); return; }
    UI.init(this); this.bindInput(); this.bindMenus(); this.bindOnline();
    this.resize(); window.addEventListener('resize', () => this.resize());
    const save = this.readSave();
    UI.$('btnContinue').hidden = !save;
    if (save) UI.$('continueInfo').textContent = this.saveInfo(save);
    // the title screen shows the real world, rendered live
    this.startWorld(save ? save.seedText : 'lumenfall', null, true);
    UI.show('title');
    this.last = performance.now(); requestAnimationFrame(t => this.frame(t));
    window.addEventListener('beforeunload', () => { if (this.inGame) this.save(); });
    if (window.claude && window.claude.hot && window.claude.hot.snapshot) window.claude.hot.snapshot(() => (this.inGame ? this.saveData() : {}));
  },
  fatal(e) {
    console.error(e); const el = document.getElementById('fatal'); el.hidden = false;
    el.querySelector('pre').textContent = String(e && e.message || e);
  },
  loadSettings() {
    let s = null; try { s = JSON.parse(store(SET_KEY) || 'null'); } catch (e) { }
    this.settings = Object.assign({ preset: 'high', fov: 75, sens: 1, volume: 0.7, fxaa: true, waving: true, exposure: 1 }, QUALITY.high, s || {});
  },
  saveSettings() { store(SET_KEY, JSON.stringify(this.settings)); },
  readSave() { try { return JSON.parse(store(SAVE_KEY) || 'null'); } catch (e) { return null; } },

  // ---------- world lifecycle ----------
  startWorld(seedText, save, demo, opt) {
    opt = opt || {};
    if (this.world) for (const ch of this.world.chunks.values()) this.renderer.freeChunk(ch);
    const seed = /^-?\d+$/.test(seedText) ? parseInt(seedText) : hashString(seedText);
    this.seedText = seedText; this.worldSeed = seed;
    this.dim = (save && save.dim) || opt.dim || 'overworld'; this.dimStore = {};
    if (save && save.dimData) for (const k in save.dimData) this.dimStore[k] = save.dimData[k];
    if (save && this.dim !== 'overworld') this.dimStore.overworld = { edits: save.edits, containers: save.containers || [] };
    const cur = this.dim === 'overworld' ? { edits: save ? save.edits : opt.edits || null, containers: save ? save.containers : null } : (this.dimStore[this.dim] || {});
    this.world = new World(seed, cur.edits || null, this.dim);
    this.portalT = 0; this.portalCool = true; this.arrival = null; this.fireballs = []; this.thrown = []; this.sparks = []; this.clouds = []; this.rockets = [];
    this.endState = { dead: false, hp: 200, crystals: null, gates: 0, egg: false }; this.citiesDone = new Set(); this.dragon = null; this.orbs = []; this.darkT = 0; this.warn = 0; this.enchAt = null; this.structsDone = new Set();
    this.player = new Player(); this.mobs = []; this.drops = []; this.remotes = new Map(); this.sorted = null; this.decay = []; this.decayKeys = new Set(); this.arrows = []; this.tnts = []; this.shake = 0; this.bowDraw = 0; this.villagesDone = new Set(); this.openChest = null; this.tradeWith = null;
    this.mode = (save && save.mode) || opt.mode || 'survival'; this.player.creative = this.mode === 'creative';
    this.time = save ? save.time : opt.time ?? 0.0; this.day = save ? save.day : opt.day || 0;
    this.rain = save ? save.rain : opt.rain || 0; this.rainTarget = save ? save.rainTarget : opt.rainTarget || 0; this.wetness = this.rain;
    this.weatherT = save ? save.weatherT : 300 + Math.random() * 400;
    this.tips = save ? save.tips || {} : {};
    const spawn = save ? save.player.spawn : opt.spawn || this.findSpawn();
    this.player.spawn = spawn;
    if (save) {
      const P = save.player; this.player.pos = P.pos; this.player.yaw = P.yaw; this.player.pitch = P.pitch;
      this.player.health = P.health; this.player.food = P.food; this.player.saturation = P.sat; this.player.selected = P.sel || 0;
      P.inv.forEach((s, i) => { this.player.inv.slots[i] = s; }); this.player.xp = P.xp || 0; this.player.enchSeed = P.enchSeed || 0; this.player.flying = !!P.fly && this.player.creative;
      if (cur.containers) this.world.containers = new Map(cur.containers);
      this.endState = save.end || { dead: !!save.dragonDead, hp: 200, crystals: null, gates: 0, egg: !!save.dragonDead };
      this.citiesDone = new Set(save.cities || []); this.structsDone = new Set(save.structs || []);
      this.villagesDone = new Set(save.villages || []);
      if (save.mobsSaved && this.dim === 'overworld') for (const [x, y, z, prof, home, type] of save.mobsSaved) { const m = new Mob(type || 'villager', [x, y + 0.1, z]); m.prof = prof; m.home = home; this.mobs.push(m); }
      if (save.drops) this.drops = save.drops.map(d => { const o = new ItemDrop(d[0], d[1], d[2] === null ? undefined : d[2], [d[3], d[4], d[5]], [0, 0, 0], 0); o.age = d[6] || 0; return o; });
    } else { this.player.pos = [spawn[0] + 0.5, spawn[1], spawn[2] + 0.5]; this.player.yaw = Math.PI * 0.75; }
    this.demo = !!demo; this.inGame = false; this.spawnReady = !!save;
    this.target = null; this.breakP = 0; this.swing = 0; this.attackCd = 0; this.placeCd = 0; this.mobSpawnT = 0; this.saveT = 0;
    this.eyeSky = 1; this.orbit = 0;
  },
  findSpawn() {
    const w = this.world;
    for (let r = 0; r < 4000; r += 8) for (let a = 0; a < 12; a++) {
      const x = Math.round(Math.cos(a / 12 * 6.283) * r), z = Math.round(Math.sin(a / 12 * 6.283) * r), c = w.column(x, z);
      if (c.h > SEA + 1 && c.h < SEA + 20 && (c.biome === 'plains' || c.biome === 'forest' || c.biome === 'birch' || c.biome === 'flower_forest' || c.biome === 'sunflower_plains' || c.biome === 'meadow' || c.biome === 'taiga' || c.biome === 'savanna') && w.column(x + 24, z).h <= SEA + 2) return [x, c.h + 1, z];
    }
    for (let r = 0; r < 4000; r += 8) { const c = w.column(r, 0); if (c.h > SEA + 1) return [r, c.h + 1, 0]; }
    return [0, WH - 10, 0];
  },
  newGame(seedText, mode) {
    seedText = (seedText || '').trim() || String(Math.floor(Math.random() * 1e9));
    this.startWorld(seedText, null, false, { mode }); this.creativeKit(); this.beginLoading();
  },
  creativeKit() {
    if (!this.player.creative || this.player.inv.slots.some(Boolean)) return;
    [B.GRASS, B.DIRT, B.STONE, B.COBBLE, B.PLANKS, B.LOG, B.GLASS, B.BRICKS, B.TORCH].forEach((id, i) => { this.player.inv.slots[i] = { id, count: 64 }; });
  },
  continueGame() { const s = this.readSave(); if (!s) return; this.startWorld(s.seedText, s, false); this.beginLoading(); },
  beginLoading() { this.state = 'loading'; UI.show('loading'); AUDIO.init(); AUDIO.setVolume(this.settings.volume); },
  enterPlay() {
    const p = this.player;
    if (this.arrival) { this.placeArrival(this.arrival); this.arrival = null; if (this.net && this.net.role === 'host') this.netResync(); }
    if (this.dim === 'end') this.setupEnd();
    if (!this.spawnReady) { const y = this.world.surfaceY(Math.floor(p.pos[0]), Math.floor(p.pos[2])); if (y > 0) p.pos[1] = y + 1; p.spawn = [Math.floor(p.pos[0]), p.pos[1], Math.floor(p.pos[2])]; this.spawnReady = true; }
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); // Space must not press the menu button again
    this.inGame = true; this.demo = false; this.state = 'play'; UI.show(null); UI.renderHotbar(); UI.statKey = ''; this.lockPointer();
    if (this.player.creative) this.showTip('creative', 'Creative mode: double-tap Space to fly (Space up, Shift down). Blocks break instantly. Press E for every block.');
    else if (!this.tips.start) this.showTip('start', 'Hold left mouse on a tree to collect logs. Press E for your inventory and crafting.');
    if (this.net && this.net.role === 'guest') UI.toast('Joined ' + (this.net.hostName || 'the host') + "'s world", 3500);
  },
  save() {
    if (!this.inGame || (this.net && this.net.role === 'guest')) return; // guests play in the host's world
    const data = this.saveData();
    if (store(SAVE_KEY, JSON.stringify(data)) === null) { /* storage unavailable: play continues without saving */ }
  },
  saveData() {
    const p = this.player;
    const ow = this.dim === 'overworld' ? { edits: this.world.serializeEdits(), containers: [...this.world.containers.entries()] } : (this.dimStore.overworld || { edits: null, containers: [] });
    const dimData = {}; for (const k of ['nether', 'end']) { if (k === this.dim) dimData[k] = { edits: this.world.serializeEdits(), containers: [...this.world.containers.entries()] }; else if (this.dimStore[k]) dimData[k] = this.dimStore[k]; }
    return { v: 1, mode: this.mode, dim: this.dim, dimData, end: this.endState || null, cities: [...(this.citiesDone || [])], structs: [...(this.structsDone || [])], seedText: this.seedText, time: this.time, day: this.day, rain: this.rain, rainTarget: this.rainTarget, weatherT: this.weatherT, tips: this.tips,
      player: { pos: p.pos, yaw: p.yaw, pitch: p.pitch, health: p.health, food: p.food, sat: p.saturation, sel: p.selected, inv: p.inv.slots, xp: p.xp || 0, enchSeed: p.enchSeed || 0, spawn: p.spawn, fly: p.flying },
      containers: ow.containers, villages: [...(this.villagesDone || [])],
      mobsSaved: this.dim !== 'overworld' ? [] : this.mobs.filter((m) => (m.type === 'villager' || m.type === 'iron_golem') && !m.dead).map((m) => [m.pos[0], m.pos[1], m.pos[2], m.prof, m.home, m.type]),
      drops: this.drops.slice(-200).map(d => [d.id, d.count, d.dur === undefined ? null : d.dur, +d.pos[0].toFixed(2), +d.pos[1].toFixed(2), +d.pos[2].toFixed(2), Math.round(d.age)]),
      edits: ow.edits };
  },
  quitToTitle() { const wasGuest = this.net && this.net.role === 'guest'; this.save(); if (this.net) this.netClose(); this.inGame = false; this.state = 'title';
    if (wasGuest || this.leftGuest) { this.leftGuest = false; const s = this.readSave(); this.startWorld(s ? s.seedText : 'lumenfall', null, true); } this.state = 'title'; this.demo = true; UI.$('btnContinue').hidden = !this.readSave(); const s = this.readSave(); if (s) UI.$('continueInfo').textContent = this.saveInfo(s); UI.show('title'); },
  saveInfo(s) { return `${s.mode === 'creative' ? 'Creative' : 'Survival'} · day ${s.day + 1} · seed ${s.seedText}`; },
  showTip(key, msg) { if (this.tips[key]) return; this.tips[key] = 1; UI.tip(msg); clearTimeout(this.tipT); this.tipT = setTimeout(() => UI.tip(''), 9000); },

  // ---------- chunk streaming ----------
  updateChunks(budget) {
    const w = this.world, t0 = performance.now(), R = this.settings.renderDist;
    const p = this.inGame || this.state === 'loading' ? this.player.pos : this.camPos || this.player.pos;
    const pcx = Math.floor(p[0] / CS), pcz = Math.floor(p[2] / CS);
    if (!this.sorted || this.sorted.R !== R) {
      const L = []; for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) { const d = Math.hypot(dx, dz); if (d <= R + 0.5) L.push([dx, dz, d]); }
      L.sort((a, b) => a[2] - b[2]); this.sorted = L; this.sorted.R = R;
    }
    if (w.urgent) { const ch = w.urgent; w.urgent = null; this.renderer.setChunkMesh(ch, w.buildMesh(ch)); ch.state = 3; }
    while (w.dirtyQueue.length && performance.now() - t0 < budget) {
      const ch = w.dirtyQueue.shift(); if (!w.chunks.has(ckey(ch.cx, ch.cz))) continue;
      if (ch.needsLight) w.computeLight(ch); this.renderer.setChunkMesh(ch, w.buildMesh(ch)); ch.state = 3;
    }
    const gen = (cx, cz) => { const k = ckey(cx, cz); let c = w.chunks.get(k); if (!c) { c = new Chunk(cx, cz); w.chunks.set(k, c); w.generate(c); } return c; };
    let pending = 0;
    for (const [dx, dz] of this.sorted) {
      if (performance.now() - t0 > budget) { pending++; continue; }
      const cx = pcx + dx, cz = pcz + dz, ch = w.chunks.get(ckey(cx, cz));
      if (ch && ch.state >= 3 && !ch.needsMesh) continue;
      pending++;
      for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) gen(cx + a, cz + b);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const n = w.chunks.get(ckey(cx + a, cz + b)); if (n.state < 2) w.computeLight(n); }
      const c = w.chunks.get(ckey(cx, cz));
      this.renderer.setChunkMesh(c, w.buildMesh(c)); c.state = 3;
    }
    this.pending = pending;
    if (!this.unloadT || performance.now() - this.unloadT > 2000) {
      this.unloadT = performance.now();
      for (const [k, ch] of w.chunks) if (Math.hypot(ch.cx - pcx, ch.cz - pcz) > R + 4) { this.renderer.freeChunk(ch); w.chunks.delete(k); }
    }
    return pending;
  },

  // ---------- input ----------
  bindInput() {
    const c = this.canvas;
    document.addEventListener('keydown', e => {
      if (e.target.tagName === 'INPUT' && e.target.type !== 'range' && e.target.type !== 'checkbox') return;
      this.keys[e.code] = true;
      if (this.state === 'play') {
        if (e.code === 'KeyE') { this.openInventory(); e.preventDefault(); }
        if (/^Digit[1-9]$/.test(e.code)) { this.player.selected = +e.code.slice(5) - 1; this.onSelect(); }
        if (e.code === 'F3') { this.debug = !this.debug; UI.$('debug').hidden = !this.debug; e.preventDefault(); }
        if (e.code === 'F1') { UI.$('hud').classList.toggle('clean'); e.preventDefault(); }
        if (e.code === 'KeyQ') this.dropHeld(e.ctrlKey);
        if (e.code === 'KeyT' && this.net) { this.openChat(); e.preventDefault(); }
        if (e.code === 'Space' && this.player.creative && !e.repeat) { const n = performance.now(); if (n - (this.lastSpace || 0) < 350) { this.player.flying = !this.player.flying; this.lastSpace = 0; if (this.player.flying) this.player.vel[1] = 2; } else this.lastSpace = n; }
        if (e.code === 'ControlLeft' || e.code === 'ControlRight') this.sprintLatch = true;
        if (e.code === 'KeyW') { const n = performance.now(); if (!e.repeat && n - (this.lastW || 0) < 260) this.sprintLatch = true; if (!e.repeat) this.lastW = n; }
      } else if (this.state === 'inventory' && (e.code === 'KeyE' || e.code === 'Escape')) { if (this.tradeWith) this.closeTrade(); else if (this.enchAt) this.closeEnchant(); else this.closeInventory(); e.preventDefault(); }
      else if (this.state === 'pause' && e.code === 'Escape') { this.resume(); }
    });
    document.addEventListener('keyup', e => { this.keys[e.code] = false; if (e.code === 'KeyW') this.sprintLatch = false; });
    c.addEventListener('mousedown', e => {
      AUDIO.init();
      if (this.state !== 'play') return;
      if (!this.pointerLocked && !this.dragLook) { this.lockPointer(); return; }
      if (e.button === 0) { this.mouse.left = true; this.mouse.leftEdge = true; }
      if (e.button === 1) { this.pickBlock(); e.preventDefault(); }
      if (e.button === 2) { this.mouse.right = true; this.mouse.rightEdge = true; this.rightDown = [e.clientX, e.clientY]; this.rightDragged = false; }
    });
    document.addEventListener('mouseup', e => {
      if (e.button === 0) this.mouse.left = false;
      if (e.button === 2) { if (this.mouse.right && this.dragLook && !this.rightDragged) this.rightClickQueued = true; this.mouse.right = false; }
    });
    c.addEventListener('contextmenu', e => e.preventDefault());
    document.addEventListener('mousemove', e => {
      // a missed mouseup (trackpads, app switches) must not leave a button held: trust what the mouse reports right now
      if (!(e.buttons & 1)) this.mouse.left = false;
      if (!(e.buttons & 2) && !this.dragLook) this.mouse.right = false;
      if (this.state !== 'play') return;
      const s = 0.0024 * this.settings.sens;
      if (this.pointerLocked) this.look(e.movementX * s, e.movementY * s);
      else if (this.dragLook && this.mouse.right) { this.look(e.movementX * s * 1.5, e.movementY * s * 1.5); if (Math.abs(e.movementX) + Math.abs(e.movementY) > 2) this.rightDragged = true; }
    });
    c.addEventListener('wheel', e => { if (this.state !== 'play') return; this.player.selected = (this.player.selected + (e.deltaY > 0 ? 1 : 8)) % 9; this.onSelect(); e.preventDefault(); }, { passive: false });
    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === c; if (!this.pointerLocked) this.mouse.left = this.mouse.right = false;
      if (!this.pointerLocked && this.state === 'play' && !this.dragLook) this.pause();
    });
    document.addEventListener('pointerlockerror', () => { this.enableDragLook(); });
    const release = () => { this.mouse.left = this.mouse.right = false; this.keys = {}; };
    window.addEventListener('blur', release); document.addEventListener('visibilitychange', () => { if (document.hidden) release(); });
  },
  enableDragLook() {
    if (this.dragLook) return; this.dragLook = true;
    UI.toast('Mouse capture is blocked here: hold right mouse and drag to look (or use the arrow keys).', 6000);
  },
  lockPointer() {
    if (this.dragLook) return;
    try { const r = this.canvas.requestPointerLock(); if (r && r.catch) r.catch(() => this.enableDragLook()); } catch (e) { this.enableDragLook(); }
  },
  look(dx, dy) { const p = this.player; p.yaw -= dx; p.pitch = clamp(p.pitch - dy, -1.55, 1.55); },
  onSelect() { const s = this.player.held; UI.renderHotbar(); if (s) UI.itemName(ITEMS[s.id].name); },
  pause() { if (this.state !== 'play') return; this.state = 'pause'; this.mouse.left = this.mouse.right = false; UI.show('pause'); this.save(); },
  resume() { this.state = 'play'; UI.show(null); this.lockPointer(); },
  openInventory(station) {
    this.state = 'inventory'; this.mouse.left = this.mouse.right = false;
    this.stations = this.nearStations(); if (station) this.stations.add(station);
    if (document.pointerLockElement) { this.ignoreUnlock = true; document.exitPointerLock(); }
    UI.show('inventory'); UI.renderInventory();
  },
  closeInventory() { if (this.openChest) { this.chestChanged(); this.openChest = null; } UI.closeInventory(); this.state = 'play'; UI.show(null); UI.renderHotbar(); this.lockPointer(); },
  dropHeld(all) {
    const p = this.player, s = p.held; if (!s) return;
    const n = all ? s.count : 1; s.count -= n; if (s.count <= 0) p.inv.slots[p.selected] = null;
    const f = p.forward, e = p.eyePos;
    this.spawnDrop(s.id, n, s.dur, [e[0] + f[0] * 0.4, e[1] - 0.35, e[2] + f[2] * 0.4], [f[0] * 5.5, f[1] * 5.5 + 2, f[2] * 5.5], 1.6, s.ench);
    UI.renderHotbar(); AUDIO.play('swing'); this.swing = 1;
  },
  // creative middle click: put the targeted block in your hand
  pickBlock() {
    const p = this.player, t = this.target; if (!t || !p.creative) return;
    const id = BLOCKS[t.id].drop !== null && ITEMS[t.id] ? t.id : null; if (id === null || !ITEMS[id]) return;
    const i = p.inv.slots.findIndex((q, k) => k < 9 && q && q.id === id);
    if (i >= 0) p.selected = i; else p.inv.slots[p.selected] = { id, count: 64 };
    this.onSelect();
  },
  bindMenus() {
    const $ = UI.$;
    $('btnNew').onclick = () => this.newGame($('seed').value, $('mode').value);
    $('btnContinue').onclick = () => this.continueGame();
    $('btnSettings').onclick = () => this.openSettings('title');
    $('btnHelp').onclick = () => { this.helpFrom = this.state === 'pause' ? 'pause' : 'title'; UI.show('help'); };
    $('btnHelpBack').onclick = () => UI.show(this.helpFrom);
    $('btnResume').onclick = () => this.resume();
    $('btnPauseSettings').onclick = () => this.openSettings('pause');
    $('btnPauseHelp').onclick = () => { this.helpFrom = 'pause'; UI.show('help'); };
    $('btnQuit').onclick = () => this.quitToTitle();
    $('btnRespawn').onclick = () => this.respawn();
    $('btnDeathQuit').onclick = () => { this.player.dead = false; this.respawn(true); this.quitToTitle(); };
    $('btnSettingsBack').onclick = () => { this.saveSettings(); UI.show(this.settingsFrom); };
    $('btnReset').onclick = () => { if ($('btnReset').dataset.armed) { try { localStorage.removeItem(SAVE_KEY); } catch (e) { } $('btnContinue').hidden = true; $('btnReset').textContent = 'Saved world deleted'; } else { $('btnReset').dataset.armed = 1; $('btnReset').textContent = 'Click again to delete the saved world'; } };
    const form = $('settingsForm');
    form.addEventListener('submit', e => e.preventDefault());
    form.addEventListener('input', e => this.applySetting(e.target));
    form.addEventListener('change', e => this.applySetting(e.target));
  },
  openSettings(from) { this.settingsFrom = from; this.fillSettings(); UI.show('settings'); },
  fillSettings() {
    const s = this.settings, f = UI.$('settingsForm');
    for (const el of f.querySelectorAll('[name]')) {
      const v = s[el.name]; if (el.type === 'checkbox') el.checked = !!v; else el.value = v;
      const o = f.querySelector(`output[for="${el.id}"]`); if (o) o.textContent = this.fmt(el.name, v);
    }
  },
  fmt(n, v) { return n === 'renderDist' ? v + ' chunks' : n === 'fov' ? v + '°' : n === 'resScale' ? Math.round(v * 100) + '%' : n === 'volume' ? Math.round(v * 100) + '%' : n === 'shadowRes' ? v + 'px' : (+v).toFixed(2); },
  applySetting(el) {
    const s = this.settings, n = el.name; if (!n) return;
    let v = el.type === 'checkbox' ? el.checked : el.type === 'range' || el.dataset.num ? +el.value : el.value;
    if (n === 'preset') { Object.assign(s, QUALITY[v]); s.preset = v; this.fillSettings(); this.recompile(); this.sorted = null; this.saveSettings(); return; }
    s[n] = v; const o = UI.$('settingsForm').querySelector(`output[for="${el.id}"]`); if (o) o.textContent = this.fmt(n, v);
    if (n === 'volume') AUDIO.setVolume(v);
    if (n === 'renderDist') this.sorted = null;
    if (['ssao', 'ssr', 'vl', 'clouds', 'caustics', 'contact', 'fxaa', 'waving', 'shadowSamples', 'shadowRes', 'exposure'].includes(n)) { s.preset = 'custom'; this.recompile(); }
    this.saveSettings();
  },
  recompile() { try { this.renderer.compileAll(this.settings); } catch (e) { this.fatal(e); } },
  respawn(silent) {
    const p = this.player; p.dead = false; p.health = 20; p.food = 20; p.saturation = 5; p.air = 15; p.vel = [0, 0, 0]; p.inv.clear(); p.burn = 0; p.witherT = 0;
    if (this.dim !== 'overworld') { this.changeDim('overworld', { pos: [p.spawn[0] + 0.5, p.spawn[1], p.spawn[2] + 0.5], portal: false }); return; }
    p.pos = [p.spawn[0] + 0.5, p.spawn[1], p.spawn[2] + 0.5];
    const y = this.world.surfaceY(p.spawn[0], p.spawn[2]); if (y > 0) p.pos[1] = y + 1;
    p.fallStart = null; UI.statKey = '';
    if (!silent) { this.state = 'play'; UI.show(null); UI.renderHotbar(); this.lockPointer(); }
  },
  nearStations() {
    const S = new Set(), p = this.player.pos;
    for (let y = -3; y <= 3; y++) for (let z = -4; z <= 4; z++) for (let x = -4; x <= 4; x++) {
      const id = this.world.getBlock(Math.floor(p[0]) + x, Math.floor(p[1]) + y, Math.floor(p[2]) + z);
      if (id === B.TABLE) S.add('table'); else if (id === B.FURNACE) S.add('furnace');
    }
    return S;
  },
  canCraft(r) { const inv = this.player.inv; if (r.station && !this.stations.has(r.station)) return false; return r.in.every(([id, n]) => inv.count(id) >= n) && inv.canFit(r.out, r.n); },
  craft(r) {
    if (!this.canCraft(r)) return false; const inv = this.player.inv;
    for (const [id, n] of r.in) inv.remove(id, n); inv.add(r.out, r.n);
    if (r.out === B.TABLE) this.showTip('table', 'Place the crafting table with right click, then craft a wooden pickaxe while standing near it.');
    if (ITEMS[r.out].tool === 'pick' && r.out === I.WOOD_PICK) this.showTip('pick', 'Mine stone for better tools. Coal ore gives coal: coal + stick = torches. Nights are dangerous.');
    return true;
  },

  // ---------- gameplay ----------
  gameplay(dt) {
    const p = this.player, w = this.world, k = this.keys;
    const input = {
      fwd: (k.KeyW ? 1 : 0) - (k.KeyS ? 1 : 0), strafe: (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0),
      jump: !!k.Space, sneak: !!(k.ShiftLeft || k.ShiftRight), sprint: !!this.sprintLatch,
    };
    if (k.ArrowLeft) this.look(-dt * 2.2, 0); if (k.ArrowRight) this.look(dt * 2.2, 0);
    if (k.ArrowUp) this.look(0, -dt * 1.6); if (k.ArrowDown) this.look(0, dt * 1.6);
    p.update(w, dt, input);
    if (p.dead) {
      let had = false;
      for (const q of p.inv.slots) if (q) { had = true; this.spawnDrop(q.id, q.count, q.dur, [p.pos[0], p.pos[1] + 1, p.pos[2]], [(Math.random() - 0.5) * 5, 3 + Math.random() * 3, (Math.random() - 0.5) * 5], 1, q.ench); }
      if (p.xp) { const lv = xpLevel(p.xp).level; this.giveXp(Math.min(100, lv * 7), [p.pos[0], p.pos[1] + 0.5, p.pos[2]]); p.xp = 0; }
      p.inv.clear();
      this.state = 'dead'; UI.$('deathMsg').textContent = `You ${p.lastDamage || 'died'}.`; UI.$('deathDays').textContent = `Survived ${this.day + 1} day${this.day ? 's' : ''}.${had ? ' Your items were dropped where you fell.' : ''}`; if (document.pointerLockElement) document.exitPointerLock(); UI.show('death'); this.save(); return; }
    this.portalTick(dt);
    if (this.state !== 'play') return;
    // targeting
    const eye = p.eyePos, fwd = p.forward;
    const hit = w.raycast(eye, fwd, 4.6, false);
    let mobHit = null, mobT = 3.6;
    for (const m of this.mobs) { if (m.dead) continue; const t = m.rayHit(eye, fwd, 3.6); if (t >= 0 && t < mobT && (!hit || t < hit.t)) { mobT = t; mobHit = m; } }
    this.target = hit && !mobHit ? hit : null; this.mobTarget = mobHit;
    this.attackCd = Math.max(0, this.attackCd - dt); this.placeCd = Math.max(0, this.placeCd - dt); this.swing = Math.max(0, this.swing - dt * 3.2);
    const held = p.held, heldItem = held ? ITEMS[held.id] : null;
    // attack / mine
    if (this.mouse.left) {
      if (mobHit && this.mouse.leftEdge && this.attackCd <= 0) {
        const dmg = (heldItem && heldItem.damage ? heldItem.damage : 1) + (this.ench('sharpness') ? 0.5 * this.ench('sharpness') + 0.5 : 0);
        if (this.net && this.net.role === 'guest') { this.netSend({ t: 'hit', m: mobHit.nid, dmg, from: p.pos }); mobHit.hurtT = 0.5; AUDIO.play('hit', mobHit.pos); this.useTool(heldItem && heldItem.tool === 'sword' ? 1 : 2); }
        else if (mobHit.damage(dmg, p.pos)) {
          AUDIO.play('hit', mobHit.pos); this.useTool(heldItem && heldItem.tool === 'sword' ? 1 : 2); p.addExhaustion(0.1);
          const kb = this.ench('knockback'), fa = this.ench('fire_aspect'), f = p.forward;
          if (kb && !mobHit.T.boss) { mobHit.vel[0] += f[0] * 6 * kb; mobHit.vel[2] += f[2] * 6 * kb; mobHit.vel[1] = Math.max(mobHit.vel[1], 4); }
          if (fa) mobHit.fireT = 4 * fa;
          if (mobHit.dead) { this.lootLvl = this.ench('looting'); this.mobDrops(mobHit); this.lootLvl = 0; }
        }
        this.attackCd = 0.4; this.swing = 1;
      } else if (this.target) {
        const t = this.target, key = t.x + ',' + t.y + ',' + t.z;
        if (key !== this.breakKey) { this.breakKey = key; this.breakP = 0; this.digSoundT = 0; }
        const def = BLOCKS[t.id];
        if (p.creative) {
          this.breakCd = (this.breakCd || 0) - dt; if (this.mouse.leftEdge || this.breakCd <= 0) { this.breakCd = 0.3; this.swing = 1; this.breakBlock(t, def, null); }
        } else if (def.hardness !== Infinity) {
          const tool = heldItem && heldItem.tool && heldItem.tool === def.tool ? heldItem : null;
          const eff = tool ? this.ench('efficiency') : 0, time = Math.max(0.05, def.hardness * (tool ? 0.6 / (tool.speed + (eff ? eff * eff + 1 : 0)) : 1));
          this.breakP += dt / time; this.digSoundT -= dt; if (this.digSoundT <= 0) { this.digSoundT = 0.24; AUDIO.dig(def); }
          if (this.swing < 0.3) this.swing = 1;
          if (this.breakP >= 1) this.breakBlock(t, def, tool); 
        }
      } else if (this.mouse.leftEdge) { this.swing = 1; if (!this.deflectFireball()) AUDIO.play('swing'); }
    } else { this.breakP = 0; this.breakKey = null; this.breakCd = 0; }
    this.mouse.leftEdge = false;
    // bow: hold right to draw, release to loose
    if (heldItem && heldItem.ranged) {
      const hasArrow = p.creative || p.inv.count(I.ARROW) > 0;
      if (this.mouse.right && !this.dragLook) {
        if (!hasArrow) { if (this.mouse.rightEdge) UI.toast('No arrows. Craft them: flint + stick at a table.'); }
        else { if (!this.bowDraw) this.bowDraw = 0.001; this.bowDraw = Math.min(1, this.bowDraw + dt); }
      } else if (this.bowDraw > 0 || (this.dragLook && this.rightClickQueued && hasArrow)) {
        const pw = this.dragLook ? 0.8 : this.bowDraw; this.bowDraw = 0; this.rightClickQueued = false;
        if (pw > 0.12) {
          const e = p.eyePos, f = p.forward, sp = 12 + 40 * pw;
          const pwr = this.ench('power'), dmg = Math.round((2 + 7 * pw * pw) * (pwr ? 1 + 0.25 * (pwr + 1) : 1));
          this.fireArrow([e[0] + f[0] * 0.4, e[1] - 0.1 + f[1] * 0.4, e[2] + f[2] * 0.4], [f[0] * sp, f[1] * sp, f[2] * sp], 'player', dmg);
          const la = this.arrows[this.arrows.length - 1]; if (la && la.owner === 'player') { la.punch = this.ench('punch'); la.flame = this.ench('flame'); }
          if (!p.creative && !this.ench('infinity')) p.inv.remove(I.ARROW, 1);
          AUDIO.play('bow'); this.useTool(1); UI.renderHotbar();
        }
      }
      this.mouse.rightEdge = false;
      return;
    }
    this.bowDraw = 0;
    // use / place
    if (this.dragLook) { // right button is also the look button here: use on a short click
      if (this.rightClickQueued) { this.rightClickQueued = false; this.mouse.rightEdge = true; this.placeCd = 0; this.useItem(heldItem); }
    } else if (this.mouse.right && this.placeCd <= 0) this.useItem(heldItem);
    this.mouse.rightEdge = false;
    // tips
    if (!this.tips.log && (p.inv.count(B.LOG) || p.inv.count(B.BIRCH_LOG))) this.showTip('log', 'Press E: turn logs into planks, planks into a crafting table.');
    if (!this.tips.iron && p.inv.count(B.IRON_ORE)) this.showTip('iron', 'Craft a furnace from 8 cobblestone. Iron ore + coal at a furnace = iron ingot.');
  },
  useTool(n) {
    const p = this.player, s = p.held; if (!s || !ITEMS[s.id].dur) return;
    const ub = s.ench && s.ench.unbreaking; if (ub && Math.random() >= 1 / (ub + 1)) return;
    s.dur -= n; if (s.dur <= 0) { p.inv.slots[p.selected] = null; AUDIO.play('break'); UI.toast(ITEMS[s.id].name + ' broke!'); }
    UI.renderHotbar();
  },
  breakBlock(t, def, tool) {
    const w = this.world, p = this.player;
    // water flows into the hole if it touches water
    let fill = B.AIR;
    if (w.getBlock(t.x, t.y + 1, t.z) === B.WATER) fill = B.WATER;
    else { let n = 0; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (w.getBlock(t.x + dx, t.y, t.z + dz) === B.WATER) n++; if (n >= 2 || (n && t.y <= SEA)) fill = B.WATER; }
    const above = w.getBlock(t.x, t.y + 1, t.z), aDef = BLOCKS[above];
    const at = [t.x + 0.5, t.y + 0.3, t.z + 0.5], drops = !p.creative;
    this.setBlockNet(t.x, t.y, t.z, fill);
    if (aDef && (aDef.kind === 'plant' || aDef.kind === 'torch')) { this.setBlockNet(t.x, t.y + 1, t.z, B.AIR); if (aDef.drop !== null && drops) this.spawnDrop(aDef.drop, 1, undefined, [t.x + 0.5, t.y + 1.2, t.z + 0.5]); }
    AUDIO.breakBlock(def);
    if (this.isLog(def.id)) this.queueDecay(t.x, t.y, t.z, 5);
    const heldItem = p.held ? ITEMS[p.held.id] : null;
    const canHarvest = def.tier === 0 || (heldItem && heldItem.tool === 'pick' && heldItem.tier >= def.tier);
    if (!drops) { /* creative: no drops */ }
    else if (def.id === B.GRAVEL && Math.random() < 0.12) this.spawnDrop(I.FLINT, 1, undefined, at);
    else if (def.crop !== undefined) { // wheat: ripe gives wheat and 0-3 seeds, otherwise a seed back
      if (def.crop === 3) { this.spawnDrop(I.WHEAT, 1, undefined, at); this.spawnDrop(I.WHEAT_SEEDS, Math.floor(Math.random() * 4), undefined, at); } else this.spawnDrop(I.WHEAT_SEEDS, 1, undefined, at);
    }
    else if (def.wart !== undefined) this.spawnDrop(I.NETHER_WART, def.wart === 2 ? 2 + Math.floor(Math.random() * 3) : 1, undefined, at);
    else if (def.id === B.TALL_GRASS) { if (Math.random() < 0.125) this.spawnDrop(I.WHEAT_SEEDS, 1, undefined, at); }
    else if (this.ench('silk_touch') && tool && def.hardness !== Infinity && def.id !== B.CHEST && (canHarvest || !def.tier)) this.spawnDrop(def.id, 1, undefined, at);
    else if (def.drop !== null && canHarvest) {
      const r = ORE_DROPS[def.id], ore = def.drop !== def.id && def.tier > 0, fo = ore ? this.ench('fortune') : 0;
      this.spawnDrop(def.drop, (r ? r[0] + Math.floor(Math.random() * (r[1] - r[0] + 1)) : 1) * (fo ? Math.max(1, Math.floor(Math.random() * (fo + 2))) : 1), undefined, at);
    }
    if (drops && !this.ench('silk_touch') && BLOCK_XP[def.id] && (canHarvest || !def.tier)) { const x = BLOCK_XP[def.id]; this.giveXp(x[0] + Math.floor(Math.random() * (x[1] - x[0] + 1)), at); }
    if (def.id === B.CHEST) this.dropChest(t.x, t.y, t.z, at);
    if (def.id === B.SUGAR_CANE) for (let yy = t.y + 1; w.getBlock(t.x, yy, t.z) === B.SUGAR_CANE; yy++) { this.setBlockNet(t.x, yy, t.z, B.AIR); if (drops) this.spawnDrop(B.SUGAR_CANE, 1, undefined, [t.x + 0.5, yy + 0.3, t.z + 0.5]); }
    if (def.id === B.SOUL_SAND) { const up = w.getBlock(t.x, t.y + 1, t.z); if (BLOCKS[up].wart !== undefined) { this.setBlockNet(t.x, t.y + 1, t.z, B.AIR); if (drops) this.spawnDrop(I.NETHER_WART, 1, undefined, at); } }
    if (def.id === B.FARMLAND || def.id === B.SAND || def.id === B.GRASS) { const up = w.getBlock(t.x, t.y + 1, t.z); if (BLOCKS[up].crop !== undefined || up === B.SUGAR_CANE) { this.setBlockNet(t.x, t.y + 1, t.z, B.AIR); if (drops) this.spawnDrop(BLOCKS[up].crop !== undefined ? I.WHEAT_SEEDS : B.SUGAR_CANE, 1, undefined, at); } }
    else if (!canHarvest && def.tier > 0) UI.toast(def.tier >= 2 ? 'Needs a stone pickaxe or better.' : 'Needs a pickaxe.');
    if (drops && def.mat === MAT.LEAVES && Math.random() < 0.06) this.spawnDrop(I.APPLE, 1, undefined, at);
    if (tool && !p.creative) this.useTool(1);
    p.addExhaustion(0.005);
    this.breakP = 0; this.breakKey = null; UI.renderHotbar();
  },
  mobDrops(m) {
    const at = [m.pos[0], m.pos[1] + 0.5, m.pos[2]];
    if (m.exploded) return;
    const some = (id, max) => { const n = Math.floor(Math.random() * (max + 1 + (this.lootLvl || 0))); if (n) this.spawnDrop(id, n, undefined, at); };
    { const x = m.type === 'magma_cube' ? m.size : MOB_XP[m.type]; if (x) this.giveXp(Array.isArray(x) ? x[0] + Math.floor(Math.random() * (x[1] - x[0] + 1)) : x, at); }
    if (m.type === 'husk') some(I.ROTTEN_FLESH, 2);
    else if (m.type === 'stray') { some(I.BONE, 2); some(I.ARROW, 2); }
    else if (m.type === 'pillager') { some(I.ARROW, 2); if (Math.random() < 0.085) this.spawnDrop(I.CROSSBOW, 1, 200 + Math.floor(Math.random() * 200), at); }
    else if (m.type === 'witch') { for (const id of [I.REDSTONE, I.GUNPOWDER, I.SPIDER_EYE, I.STICK, B.GLOWSTONE]) if (Math.random() < 0.3) this.spawnDrop(id, 1 + Math.floor(Math.random() * 2), undefined, at); }
    if (m.type === 'cow' || m.type === 'mooshroom') { this.spawnDrop(I.RAW_BEEF, 1 + Math.floor(Math.random() * (3 + (this.lootLvl || 0))), undefined, at); some(I.LEATHER, 2); }
    else if (m.type === 'wither') { this.spawnDrop(I.NETHER_STAR, 1, undefined, at); UI.toast('The Wither has been defeated!', 4000); }
    else if (m.type === 'warden') this.spawnDrop(B.SCULK_CATALYST, 1, undefined, at);
    if (m.type === 'pig') this.spawnDrop(I.RAW_PORK, 1 + Math.floor(Math.random() * 3), undefined, at);
    else if (m.type === 'zombie') some(I.ROTTEN_FLESH, 2);
    else if (m.type === 'skeleton') { some(I.BONE, 2); some(I.ARROW, 2); if (Math.random() < 0.06) this.spawnDrop(I.BOW, 1, 200 + Math.floor(Math.random() * 150), at); }
    else if (m.type === 'creeper') some(I.GUNPOWDER, 2);
    else if (m.type === 'spider') { some(I.STRING, 2); if (Math.random() < 0.33) this.spawnDrop(I.SPIDER_EYE, 1, undefined, at); }
    else if (m.type === 'zombified_piglin') { some(I.ROTTEN_FLESH, 1); some(I.GOLD_NUGGET, 1); if (Math.random() < 0.025) this.spawnDrop(I.GOLD_INGOT, 1, undefined, at); }
    else if (m.type === 'ghast') { some(I.GHAST_TEAR, 1); some(I.GUNPOWDER, 2); }
    else if (m.type === 'blaze') some(I.BLAZE_ROD, 1);
    else if (m.type === 'enderman') some(I.ENDER_PEARL, 1);
    else if (m.type === 'shulker') { if (Math.random() < 0.5) this.spawnDrop(I.SHULKER_SHELL, 1, undefined, at); }
    else if (m.type === 'wither_skeleton') { if (Math.random() < 0.33) this.spawnDrop(I.COAL, 1, undefined, at); some(I.BONE, 2); if (Math.random() < 0.025) this.spawnDrop(B.WITHER_SKULL, 1, undefined, at); }
    else if (m.type === 'iron_golem') { this.spawnDrop(I.IRON_INGOT, 3 + Math.floor(Math.random() * 3), undefined, at); some(B.FLOWER, 2); }
    else if (m.type === 'magma_cube') {
      if (m.size > 1) { if (Math.random() < 0.25) this.spawnDrop(I.MAGMA_CREAM, 1, undefined, at); const n = 2 + Math.floor(Math.random() * 3); for (let k = 0; k < n; k++) { const c = new Mob('magma_cube', [m.pos[0] + (Math.random() - 0.5) * m.hw, m.pos[1] + 0.3, m.pos[2] + (Math.random() - 0.5) * m.hw]); c.setSize(m.size / 2); this.mobs.push(c); } }
    }
  },
  // ---------- item drops ----------
  spawnDrop(id, count, dur, pos, vel, pickDelay, ench) {
    if (!ITEMS[id] || count <= 0) return;
    if (this.net && this.net.role === 'guest') { this.netSend({ t: 'drop', id, n: count, dur, pos, vel, pd: pickDelay }); return; }
    this.drops.push(new ItemDrop(id, count, dur, pos, vel, pickDelay, ench));
    if (this.drops.length > 400) this.drops.splice(0, this.drops.length - 400);
  },
  updateDrops(dt) {
    const w = this.world, p = this.player;
    for (const d of this.drops) { const ch = w.getChunk(Math.floor(d.pos[0] / CS), Math.floor(d.pos[2] / CS)); if (ch && ch.state >= 2) d.update(w, dt); else d.age += dt; }
    // merge matching stacks lying together
    this.mergeT = (this.mergeT || 0) - dt;
    if (this.mergeT <= 0) {
      this.mergeT = 0.5;
      for (let i = 0; i < this.drops.length; i++) {
        const a = this.drops[i]; if (!a.count || a.dur !== undefined) continue; const max = ITEMS[a.id].stack;
        for (let j = i + 1; j < this.drops.length; j++) {
          const b = this.drops[j]; if (!b.count || b.id !== a.id || b.dur !== undefined || a.count >= max) continue;
          if (Math.abs(a.pos[0] - b.pos[0]) < 1 && Math.abs(a.pos[1] - b.pos[1]) < 0.6 && Math.abs(a.pos[2] - b.pos[2]) < 1) { const k = Math.min(b.count, max - a.count); a.count += k; b.count -= k; a.age = Math.min(a.age, b.age); }
        }
      }
    }
    // pick up: you, and (when hosting) everyone else
    const takers = [];
    if (this.inGame && !p.dead && this.state !== 'dead') takers.push({ pos: p.pos, local: true });
    for (const r of this.remotes.values()) if (r.pos && !r.dead && !r.full) takers.push({ pos: r.pos, r });
    let got = false;
    for (const d of this.drops) {
      if (!d.count || d.pickT > 0) continue;
      for (const tk of takers) {
        const dx = tk.pos[0] - d.pos[0], dy = tk.pos[1] + 0.6 - d.pos[1], dz = tk.pos[2] - d.pos[2], dist = Math.hypot(dx, dy, dz);
        if (dist > 1.8) continue;
        if (tk.local && !p.inv.canFit(d.id, 1)) continue;
        if (dist > 0.75) { const k = Math.min(1, dt * 9 / dist); d.pos[0] += dx * k; d.pos[1] += dy * k; d.pos[2] += dz * k; d.vel = [0, 0, 0]; break; }
        if (tk.local) { const left = p.inv.add(d.id, d.count, d.dur, d.ench); if (left < d.count) got = true; d.count = left; }
        else { this.netGive(tk.r, d); d.count = 0; }
        break;
      }
    }
    if (got) { AUDIO.play('pop'); UI.renderHotbar(); if (this.state === 'inventory') UI.renderInventory(); }
    for (const d of this.drops) if (d.count && w.getBlock(Math.floor(d.pos[0]), Math.floor(d.pos[1] + 0.1), Math.floor(d.pos[2])) === B.LAVA) { d.count = 0; AUDIO.play('lavaPop', d.pos); }
    this.drops = this.drops.filter(d => d.count > 0 && d.age < 300 && d.pos[1] > -30);
  },
  // one textured mini block (or flat item) per drop, spinning and bobbing
  dropMesh(cam) {
    const list = this.drops.filter(d => Math.abs(d.pos[0] - cam[0]) < 48 && Math.abs(d.pos[2] - cam[2]) < 48);
    if (!list.length) return null;
    list.sort((a, b) => Math.hypot(a.pos[0] - cam[0], a.pos[2] - cam[2]) - Math.hypot(b.pos[0] - cam[0], b.pos[2] - cam[2]));
    const buf = new ArrayBuffer(DROP_VERTS * 20), wr = new MeshWriter(buf), ranges = [], t = this.simTime || 0;
    for (const d of list) {
      const it = ITEMS[d.id], b = it.block !== undefined ? BLOCKS[it.block] : null, cube = b && (b.kind === 'cube' || b.kind === 'cutout');
      const copies = d.count > 16 ? 3 : d.count > 1 ? 2 : 1, need = (cube ? 24 : 8) * copies;
      if (wr.n + need > DROP_VERTS) break;
      const start = wr.ind.length, bob = Math.sin(t * 2.4 + d.uid) * 0.06 + 0.08;
      const sc = cube ? 0.26 : 0.42, S = Math.round(d.light[0] * 255), Lb = Math.round(d.light[1] * 255);
      const Rm = M4.model(0, 0, 0, d.spin, 0, 1, 1, 1), rot = [Rm[0], Rm[1], Rm[2], Rm[4], Rm[5], Rm[6], Rm[8], Rm[9], Rm[10]];
      for (let c = 0; c < copies; c++) {
        const o = [c * 0.07, c * 0.06, c * -0.05];
        const M = M4.model(d.pos[0] - cam[0] + o[0], d.pos[1] - cam[1] + sc * 0.5 + bob + o[1], d.pos[2] - cam[2] + o[2], d.spin, 0, sc, sc, sc);
        const put = (lp, face, tile, corner, flags, mat) => { const q = M4.transformPoint(M, lp); wr.vert(q[0], q[1], q[2], face, tile, mat, corner, S, Lb, 255, flags); };
        if (cube) {
          const flags = b.kind === 'cutout' ? 2 : 0;
          for (const Fc of FACES) {
            const tile = TILE[Fc.i === 2 ? b.tiles[0] : Fc.i === 3 ? b.tiles[2] : b.tiles[1]], mat = b.id === B.GRASS && Fc.i === 2 ? MAT.GRASS : b.mat;
            for (const [u, v] of Fc.uv) { const q = Fc.p(u, v); put([q[0] - 0.5, q[1] - 0.5, q[2] - 0.5], Fc.i, tile, u | (v << 1), flags, mat); }
            wr.quad(false);
          }
        } else {
          const tile = TILE[b ? b.tiles[1] : it.icon], mat = b && b.kind === 'torch' ? MAT.TORCH : MAT.GENERIC;
          for (const [face, uvs] of [[4, [[0, 0], [1, 0], [1, 1], [0, 1]]], [5, [[1, 0], [0, 0], [0, 1], [1, 1]]]]) {
            for (const [u, v] of uvs) put([0.5 - u, 0.5 - v, face === 4 ? 0.01 : -0.01], face, tile, u | (v << 1), 2, mat);
            wr.quad(false);
          }
        }
      }
      ranges.push({ start, count: wr.ind.length - start, rot });
    }
    const m = wr.finish(); if (!m) return null;
    return { mesh: { verts: m.verts, indices: new Uint16Array(wr.ind), count: wr.ind.length }, ranges };
  },
  // ---------- leaf decay: leaves that can no longer reach a log fall away, like Minecraft ----------
  isLeaf(id) { return id === B.LEAVES || id === B.BIRCH_LEAVES; },
  isLog(id) { return id === B.LOG || id === B.BIRCH_LOG; },
  placedByPlayer(x, y, z) { const cx = Math.floor(x / CS), cz = Math.floor(z / CS), ed = this.world.edits.get(ckey(cx, cz)); return !!ed && ed.has(idx3(x - cx * CS, y, z - cz * CS)); },
  leafSupported(x, y, z) { // a log within 5 steps through leaves
    const w = this.world, seen = new Set([x + ',' + y + ',' + z]); let front = [[x, y, z]];
    for (let d = 0; d < 5; d++) {
      const next = [];
      for (const [a, b, c] of front) for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
        const nx = a + dx, ny = b + dy, nz = c + dz, k = nx + ',' + ny + ',' + nz; if (seen.has(k)) continue; seen.add(k);
        const ch = w.getChunk(Math.floor(nx / CS), Math.floor(nz / CS)); if (!ch || ch.state < 1) return true; // can't see that far: assume it holds
        const id = w.getBlock(nx, ny, nz); if (this.isLog(id)) return true; if (this.isLeaf(id)) next.push([nx, ny, nz]);
      }
      front = next; if (!front.length) break;
    }
    return false;
  },
  pushDecay(x, y, z, t) { const k = x + ',' + y + ',' + z; this.decayKeys = this.decayKeys || new Set(); if (this.decayKeys.has(k)) return; this.decayKeys.add(k); this.decay.push([x, y, z, t]); },
  queueDecay(x, y, z, r) {
    const w = this.world; this.decay = this.decay || [];
    for (let dy = -r; dy <= r; dy++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++)
      if (this.isLeaf(w.getBlock(x + dx, y + dy, z + dz))) this.pushDecay(x + dx, y + dy, z + dz, 0.4 + Math.random() * 3.5);
  },
  updateDecay(dt) {
    if (this.net && this.net.role === 'guest') return; // the host's world decides
    const w = this.world, p = this.player; this.decay = this.decay || [];
    // now and then look at a few random spots near you, so old floating canopies clean themselves up too
    this.decayScanT = (this.decayScanT || 0) - dt;
    if (this.decayScanT <= 0) {
      this.decayScanT = 0.25;
      for (let k = 0; k < 60; k++) {
        const x = Math.floor(p.pos[0] + (Math.random() - 0.5) * 48), z = Math.floor(p.pos[2] + (Math.random() - 0.5) * 48), y = Math.floor(p.pos[1] + (Math.random() - 0.3) * 30);
        if (y > 0 && y < WH && this.isLeaf(w.getBlock(x, y, z)) && !this.placedByPlayer(x, y, z) && !this.leafSupported(x, y, z)) this.pushDecay(x, y, z, Math.random() * 1.5);
      }
    }
    if (!this.decay.length) return;
    let budget = 6; // each change relights its chunk, so spread the canopy over a few frames
    for (const d of this.decay) d[3] -= dt;
    this.decay = this.decay.filter(([x, y, z, t]) => {
      if (t > 0) return true; if (budget-- <= 0) return true;
      this.decayKeys.delete(x + ',' + y + ',' + z);
      const id = w.getBlock(x, y, z);
      if (!this.isLeaf(id) || this.placedByPlayer(x, y, z) || this.leafSupported(x, y, z)) return false;
      this.setBlockNet(x, y, z, B.AIR);
      if (!p.creative && Math.random() < 0.03) this.spawnDrop(I.APPLE, 1, undefined, [x + 0.5, y + 0.5, z + 0.5], [0, 0, 0], 0.3);
      for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) // the rest of the canopy follows
        if (this.isLeaf(w.getBlock(x + dx, y + dy, z + dz))) this.pushDecay(x + dx, y + dy, z + dz, 0.2 + Math.random() * 1.8);
      return false;
    });
    if (this.decay.length > 4000) { this.decay.length = 4000; this.decayKeys = new Set(this.decay.map((d) => d[0] + ',' + d[1] + ',' + d[2])); }
  },
  // ---------- buckets: scoop up water or lava; pour it out; water poured onto lava makes obsidian ----------
  useBucket(item) {
    const p = this.player, w = this.world, eye = p.eyePos, f = p.forward, hit = w.raycast(eye, f, 5, true);
    if (!hit) return;
    const give = (id) => { if (p.creative) return; p.held.count--; if (!p.held.count) p.inv.slots[p.selected] = null; if (p.inv.add(id, 1)) this.spawnDrop(id, 1, undefined, p.eyePos, null, 1); UI.renderHotbar(); };
    if (item.id === I.BUCKET) {
      if (hit.id === B.WATER || hit.id === B.LAVA) { this.setBlockNet(hit.x, hit.y, hit.z, B.AIR); give(hit.id === B.WATER ? I.WATER_BUCKET : I.LAVA_BUCKET); AUDIO.play('bucket'); this.swing = 1; }
      return;
    }
    const x = hit.x + (hit.id === B.WATER || hit.id === B.LAVA ? 0 : hit.face[0]), y = hit.y + (hit.id === B.WATER || hit.id === B.LAVA ? 0 : hit.face[1]), z = hit.z + (hit.id === B.WATER || hit.id === B.LAVA ? 0 : hit.face[2]);
    const cur = w.getBlock(x, y, z); if (!(cur === B.AIR || cur === B.WATER || cur === B.LAVA || BLOCKS[cur].kind === 'plant')) return;
    let place = item.id === I.WATER_BUCKET ? B.WATER : B.LAVA;
    if (place === B.WATER && this.dim === 'nether') { AUDIO.play('lavaPop', [x, y, z]); UI.toast('The water boils away.'); if (!p.creative) { p.inv.slots[p.selected] = { id: I.BUCKET, count: 1 }; UI.renderHotbar(); } return; }
    const n6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    if (place === B.WATER) { for (const [a, b, c] of n6) if (w.getBlock(x + a, y + b, z + c) === B.LAVA) { this.setBlockNet(x + a, y + b, z + c, B.OBSIDIAN); AUDIO.play('lavaPop', [x, y, z]); } }
    else if (n6.some(([a, b, c]) => w.getBlock(x + a, y + b, z + c) === B.WATER)) { place = B.OBSIDIAN; AUDIO.play('lavaPop', [x, y, z]); }
    if (cur === B.LAVA && place === B.WATER) place = B.OBSIDIAN;
    this.setBlockNet(x, y, z, place); AUDIO.play('bucket'); this.swing = 1;
    if (!p.creative) { p.inv.slots[p.selected] = { id: I.BUCKET, count: 1 }; UI.renderHotbar(); }
  },
  // ---------- chests ----------
  openChestAt(x, y, z) {
    const key = x + ',' + y + ',' + z;
    if (this.net && this.net.role === 'guest') { this.netSend({ t: 'copen', key, x, y, z }); this.openChest = { key, slots: new Array(27).fill(null), wait: true }; }
    else this.openChest = { key, slots: this.world.containerAt(x, y, z) };
    AUDIO.play('chest', [x, y, z]); UI.$('chestTitle').textContent = this.world.lootTags.get(key) === 'mineshaft' ? 'Mineshaft chest' : this.world.lootTags.get(key) === 'village' ? 'Village chest' : 'Chest';
    this.openInventory();
  },
  chestChanged() { const c = this.openChest; if (c && this.net) this.netSend({ t: 'cset', key: c.key, slots: c.slots }); },
  dropChest(x, y, z, at) {
    const key = x + ',' + y + ',' + z, c = this.world.containers.get(key) || (this.world.lootTags.has(key) ? this.world.containerAt(x, y, z) : null);
    if (c) for (const st of c) if (st) this.spawnDrop(st.id, st.count, st.dur, at);
    this.world.containers.delete(key); this.world.lootTags.delete(key);
  },
  // ---------- villagers and trading ----------
  openTrade(v) {
    this.tradeWith = v; this.state = 'inventory'; this.mouse.left = this.mouse.right = false;
    if (document.pointerLockElement) { this.ignoreUnlock = true; document.exitPointerLock(); }
    v.moving = false; v.wanderT = 4; AUDIO.play('villager', v.pos);
    this.renderTrade(); UI.show('trade');
  },
  renderTrade() {
    const v = this.tradeWith, P = PROFESSIONS[v.prof] || PROFESSIONS.farmer, inv = this.player.inv;
    UI.$('tradeTitle').textContent = P.name;
    UI.$('tradeList').innerHTML = P.trades.map(([[gi, gn], [oi, on]], i) => {
      const ok = inv.count(gi) >= gn;
      return `<button class="offer${ok ? '' : ' off'}" data-t="${i}"><img src="${ICON[gi]}" alt="">${gn} ${ITEMS[gi].name}<span class="arrow">→</span><img src="${ICON[oi]}" alt="">${on} ${ITEMS[oi].name}</button>`;
    }).join('');
  },
  doTrade(i) {
    const v = this.tradeWith; if (!v) return; const P = PROFESSIONS[v.prof] || PROFESSIONS.farmer, [[gi, gn], [oi, on]] = P.trades[i], inv = this.player.inv;
    if (inv.count(gi) < gn) { UI.toast(`You need ${gn} ${ITEMS[gi].name}.`); return; }
    inv.remove(gi, gn); const left = inv.add(oi, on, ITEMS[oi].dur || undefined); if (left) this.spawnDrop(oi, left, ITEMS[oi].dur || undefined, this.player.eyePos, null, 1);
    AUDIO.play('trade'); this.renderTrade(); UI.renderHotbar();
  },
  closeTrade() { this.tradeWith = null; this.state = 'play'; UI.show(null); UI.renderHotbar(); this.lockPointer(); },
  spawnVillagers() {
    const p = this.player, w = this.world; this.villagesDone = this.villagesDone || new Set();
    for (const V of w.villagesNear(p.pos[0], p.pos[2])) {
      if (this.villagesDone.has(V.id) || Math.hypot(V.cx - p.pos[0], V.cz - p.pos[2]) > 70) continue;
      const ch = w.getChunk(Math.floor(V.cx / CS), Math.floor(V.cz / CS)); if (!ch || ch.state < 2) continue;
      this.villagesDone.add(V.id);
      for (let k = 0; k < V.people + 1; k++) {
        const x = V.cx + Math.round((Math.random() - 0.5) * 16), z = V.cz + Math.round((Math.random() - 0.5) * 16), y = w.surfaceY(x, z);
        if (y < 0) continue;
        const golem = k === V.people, type = V.abandoned ? 'zombie' : golem ? 'iron_golem' : 'villager'; // one iron golem guards each village
        if (V.abandoned && golem) continue;
        const m = new Mob(type, [x + 0.5, y + 1, z + 0.5]); m.home = [V.cx, V.cz]; if (type === 'villager') m.prof = PROF_LIST[k % PROF_LIST.length]; if (V.abandoned) m.persist = true; this.mobs.push(m);
      }
    }
  },
  // ---------- crops and sugar cane grow on random ticks near you ----------
  growPlants(dt) {
    this.growT = (this.growT || 0) - dt; if (this.growT > 0) return; this.growT = 0.5;
    const w = this.world, p = this.player;
    for (let k = 0; k < 700; k++) { // about Minecraft's random-tick rate: wheat takes ~7 minutes from seed to harvest
      const x = Math.floor(p.pos[0] + (Math.random() - 0.5) * 64), z = Math.floor(p.pos[2] + (Math.random() - 0.5) * 64), y = Math.floor(p.pos[1] + (Math.random() - 0.5) * 16);
      const id = w.getBlock(x, y, z), d = BLOCKS[id]; if (!d) continue;
      if (d.crop !== undefined && d.crop < 3 && Math.random() < 0.35 && (w.getLight(x, y, z) >> 4) >= 9) this.setBlockNet(x, y, z, id + 1);
      else if (d.wart !== undefined && d.wart < 2 && Math.random() < 0.2) this.setBlockNet(x, y, z, id + 1);
      else if (id === B.SUGAR_CANE && w.getBlock(x, y + 1, z) === B.AIR && Math.random() < 0.2) { let hgt = 1; while (w.getBlock(x, y - hgt, z) === B.SUGAR_CANE) hgt++; if (hgt < 3) this.setBlockNet(x, y + 1, z, B.SUGAR_CANE); }
    }
  },
  checkGolem(x, y, z) {
    const w = this.world; if (w.getBlock(x, y - 1, z) !== B.IRON_BLOCK || w.getBlock(x, y - 2, z) !== B.IRON_BLOCK) return;
    for (const [ax, az] of [[1, 0], [0, 1]]) {
      if (w.getBlock(x + ax, y - 1, z + az) === B.IRON_BLOCK && w.getBlock(x - ax, y - 1, z - az) === B.IRON_BLOCK) {
        this.setBlocksNet([[x, y, z, B.AIR], [x, y - 1, z, B.AIR], [x, y - 2, z, B.AIR], [x + ax, y - 1, z + az, B.AIR], [x - ax, y - 1, z - az, B.AIR]]);
        const g = new Mob('iron_golem', [x + 0.5, y - 2, z + 0.5]); g.home = [x, z]; this.mobs.push(g); AUDIO.play('golemHurt', [x, y, z]); UI.toast('An iron golem!'); return;
      }
    }
  },
  alertPiglins(src) { for (const m of this.mobs) if (m.type === 'zombified_piglin' && !m.dead && Math.hypot(m.pos[0] - src.pos[0], m.pos[2] - src.pos[2]) < 16) m.anger = 30; },
  fireball(pos, vel, owner, big) {
    this.fireballs = this.fireballs || []; this.fireballs.push(new Fireball(pos, vel, owner, big));
    AUDIO.play(big ? 'fireballBig' : 'fireball', pos);
  },
  updateFireballs(dt) {
    const w = this.world, p = this.player; this.fireballs = this.fireballs || [];
    for (const f of this.fireballs) {
      f.age += dt; if (f.age > 12) { f.gone = true; continue; }
      if (f.homing) { const h = f.homing, tgt = [h.pos[0] - f.pos[0], h.pos[1] + 1 - f.pos[1], h.pos[2] - f.pos[2]], l = Math.hypot(...tgt) || 1; for (let i = 0; i < 3; i++) f.vel[i] += (tgt[i] / l * 6 - f.vel[i]) * Math.min(1, dt * 2.5); if (h.dead) f.homing = null; }
      const step = [f.vel[0] * dt, f.vel[1] * dt, f.vel[2] * dt], len = Math.hypot(...step), dir = step.map((v) => v / (len || 1)), r = f.big ? 0.5 : 0.15;
      let hit = null, best = len + r;
      const people = [{ e: p, local: true }]; for (const q of this.remotes.values()) if (q.pos && !q.dead) people.push({ e: q });
      for (const q of people) { if (q.local && (p.dead || this.state === 'dead')) continue; if (f.owner === 'player') continue; const tt = Mob.prototype.rayHit.call({ pos: q.e.pos, hw: 0.3 + r, h: 1.8 + r }, f.pos, dir, best); if (tt >= 0 && tt < best) { best = tt; hit = q.e; } }
      for (const m of this.mobs) { if (m.dead || (f.owner === m.type && f.age < 1.5) || (f.owner !== 'player' && m.type === f.owner)) continue; const tt = Mob.prototype.rayHit.call({ pos: m.pos, hw: m.hw + r, h: m.h + r }, f.pos, dir, best); if (tt >= 0 && tt < best) { best = tt; hit = m; } }
      let block = false; for (let d = 0.1; d <= Math.min(best, len); d += 0.1) if (w.isSolid(Math.floor(f.pos[0] + dir[0] * d), Math.floor(f.pos[1] + dir[1] * d), Math.floor(f.pos[2] + dir[2] * d))) { block = true; best = d; hit = null; break; }
      if (hit || block) {
        for (let i = 0; i < 3; i++) f.pos[i] += dir[i] * Math.max(0, best - 0.1);
        f.gone = true;
        if (f.owner === 'ender_dragon') { this.breathCloud([f.pos[0], f.pos[1] - 0.5, f.pos[2]], 6); continue; }
        if (f.owner === 'wither') { if (hit) { if (hit instanceof Mob) { if (hit.damage(8, f.pos) && hit.dead) this.mobDrops(hit); } else { hit.hurt(8, 'was withered by the Wither', null); if (hit === p) p.witherT = 10; } } this.explode(f.pos, f.blue ? 1.5 : 1, f); continue; }
        if (f.owner === 'shulker') { if (hit && !(hit instanceof Mob)) { hit.hurt(4, 'was shot by a shulker', null); if (hit === p) p.levT = 10; } AUDIO.play('shulkerHit', f.pos); continue; }
        if (f.big) { if (hit) { if (hit instanceof Mob) { if (hit.damage(6, f.pos) && hit.dead) this.mobDrops(hit); } else hit.hurt(6, 'was fireballed by a ghast', null); } this.explode(f.pos, 1, f); }
        else if (hit) { if (hit instanceof Mob) { if (hit.damage(5, f.pos) && hit.dead) this.mobDrops(hit); } else { hit.hurt(5, 'was fireballed by a blaze', [dir[0] * 3, 2, dir[2] * 3]); hit.burn = 5; } AUDIO.play('lavaPop', f.pos); }
        continue;
      }
      for (let i = 0; i < 3; i++) f.pos[i] += step[i];
    }
    this.fireballs = this.fireballs.filter((f) => !f.gone);
  },
  // punch a ghast's fireball back where you're looking
  deflectFireball() {
    const p = this.player, e = p.eyePos, d = p.forward;
    for (const f of this.fireballs || []) { if (f.owner === 'shulker') { const t = Mob.prototype.rayHit.call({ pos: [f.pos[0], f.pos[1] - 0.3, f.pos[2]], hw: 0.4, h: 0.6 }, e, d, 4.5); if (t >= 0) { f.gone = true; AUDIO.play('shulkerHit', f.pos); return true; } continue; } if (!f.big) continue; const t = Mob.prototype.rayHit.call({ pos: [f.pos[0], f.pos[1] - 0.6, f.pos[2]], hw: 0.8, h: 1.2 }, e, d, 4.5); if (t >= 0) { const sp = Math.hypot(...f.vel) * 1.3; f.vel = d.map((v) => v * sp); f.owner = 'player'; f.age = 0; AUDIO.play('hit', f.pos); return true; } }
    return false;
  },
  spawnNether(anchors) {
    const w = this.world, cap = this.mobs.filter((m) => !m.dead).length;
    // blaze spawners in fortresses keep topping up blazes nearby
    this.spawnerT = (this.spawnerT || 0) - 1.2;
    if (this.spawnerT <= 0) {
      this.spawnerT = 6 + Math.random() * 6;
      for (const a of anchors) for (const sp of w.spawnersNear(a[0], a[1], a[2], 16)) {
        const near = this.mobs.filter((m) => m.type === 'blaze' && !m.dead && Math.hypot(m.pos[0] - sp[0], m.pos[2] - sp[2]) < 16).length;
        for (let k = 0; k < 1 + Math.floor(Math.random() * 3) && near + k < 6; k++) { const x = sp[0] + (Math.random() - 0.5) * 8, z = sp[2] + (Math.random() - 0.5) * 8; if (!w.isSolid(Math.floor(x), sp[1], Math.floor(z))) this.mobs.push(new Mob('blaze', [x, sp[1], z])); }
      }
    }
    if (cap >= 16 || Math.random() < 0.55) return;
    const a = anchors[Math.floor(Math.random() * anchors.length)];
    for (let tries = 0; tries < 6; tries++) {
      const ang = Math.random() * 6.283, r = 16 + Math.random() * 28, x = Math.floor(a[0] + Math.cos(ang) * r), z = Math.floor(a[2] + Math.sin(ang) * r);
      const ch = w.getChunk(Math.floor(x / CS), Math.floor(z / CS)); if (!ch || ch.state < 2) continue;
      const fort = w.fortressAt(x, a[1], z);
      let y = -1; for (let yy = Math.min(WH - 4, Math.floor(a[1]) + 16); yy > NETHER_LAVA; yy--) if (w.isSolid(x, yy - 1, z) && w.getBlock(x, yy - 1, z) !== B.LAVA && w.getBlock(x, yy, z) === B.AIR && w.getBlock(x, yy + 1, z) === B.AIR) { y = yy; break; }
      if (y < 0) continue;
      const r2 = Math.random();
      if (fort && Math.abs(y - fort.y - 1) < 3) { this.mobs.push(new Mob(r2 < 0.6 ? 'wither_skeleton' : r2 < 0.8 ? 'zombified_piglin' : 'magma_cube', [x + 0.5, y, z + 0.5])); return; }
      if (r2 < 0.18 && this.mobs.filter((m) => m.type === 'ghast' && !m.dead).length < 3) { // ghasts need open air
        let open = true; for (let k = 2; k < 10 && open; k++) if (w.getBlock(x, y + k, z) !== B.AIR) open = false;
        if (open) { this.mobs.push(new Mob('ghast', [x + 0.5, y + 4, z + 0.5])); return; }
      }
      if (r2 < 0.32) { this.mobs.push(new Mob('magma_cube', [x + 0.5, y, z + 0.5])); return; }
      const n = 2 + Math.floor(Math.random() * 3); for (let k = 0; k < n; k++) this.mobs.push(new Mob('zombified_piglin', [x + 0.5 + (k % 2), y, z + 0.5 + (k >> 1)])); // they come in groups
      return;
    }
  },
  fireArrow(pos, vel, owner, dmg) {
    if (owner === 'player' && this.net && this.net.role === 'guest') { this.netSend({ t: 'shoot', pos, vel, dmg }); return; }
    this.arrows.push(new Arrow(pos, vel, owner, dmg));
    if (this.arrows.length > 120) this.arrows.splice(0, this.arrows.length - 120);
  },
  updateArrows(dt) {
    const w = this.world, p = this.player;
    const people = [{ e: p, local: true }]; for (const r of this.remotes.values()) if (r.pos && !r.dead) people.push({ e: r });
    for (const a of this.arrows) {
      a.age += dt;
      if (a.stuck) { // lying in a block: yours can be picked back up
        if (a.owner !== 'mob' && !p.creative && !p.dead && Math.hypot(p.pos[0] - a.pos[0], p.pos[1] + 0.8 - a.pos[1], p.pos[2] - a.pos[2]) < 1.6 && p.inv.canFit(I.ARROW, 1)) { p.inv.add(I.ARROW, 1); AUDIO.play('pop'); UI.renderHotbar(); a.gone = true; }
        if (a.age > 60) a.gone = true; continue;
      }
      a.vel[1] -= 20 * dt; const step = [a.vel[0] * dt, a.vel[1] * dt, a.vel[2] * dt], len = Math.hypot(...step); if (!len) continue;
      const dir = [step[0] / len, step[1] / len, step[2] / len];
      // entities first: whatever the arrow passes through this frame
      let best = len, hitMob = null, hitPerson = null;
      for (const m of this.mobs) { if (m.dead) continue; const tt = m.rayHit(a.pos, dir, best); if (tt >= 0 && tt < best && !(a.owner === 'mob' && m.type === 'skeleton' && a.age < 0.2)) { best = tt; hitMob = m; } }
      if (a.owner === 'mob' || a.age > 0.15) for (const q of people) {
        if (q.local && (p.dead || this.state === 'dead')) continue; if (a.owner === 'player' && q.local) continue;
        const e = q.e, box = { pos: e.pos, hw: 0.3, h: 1.8, rayHit: Mob.prototype.rayHit }; const tt = box.rayHit(a.pos, dir, best);
        if (tt >= 0 && tt < best) { best = tt; hitPerson = q; hitMob = null; }
      }
      // then blocks: stick into the first solid one
      let blockT = -1;
      for (let d = 0.08; d <= best; d += 0.08) { if (w.isSolid(Math.floor(a.pos[0] + dir[0] * d), Math.floor(a.pos[1] + dir[1] * d), Math.floor(a.pos[2] + dir[2] * d))) { blockT = d; break; } }
      if (blockT >= 0) { for (let i = 0; i < 3; i++) a.pos[i] += dir[i] * (blockT - 0.02); a.dir = dir.slice(); a.stuck = true; a.age = 0; AUDIO.play('arrowHit', a.pos); continue; }
      if (hitMob) { this._arrowHit = true; const ok = hitMob.damage(a.dmg, [a.pos[0] - dir[0], a.pos[1], a.pos[2] - dir[2]]); this._arrowHit = false;
        if (ok) { AUDIO.play('arrowHit', a.pos); if (a.flame) hitMob.fireT = 5; if (a.punch && !hitMob.T.boss) { hitMob.vel[0] += dir[0] * 7 * a.punch; hitMob.vel[2] += dir[2] * 7 * a.punch; } if (hitMob.dead) this.mobDrops(hitMob); }
        if (a.owner === 'player') this.vibrate(a.pos, 35); a.gone = true; continue; }
      if (hitPerson && a.slow && hitPerson.local) p.slowT = 30;
      if (hitPerson) { hitPerson.e.hurt(a.dmg, a.owner === 'mob' ? 'was shot by a skeleton' : 'was shot', [dir[0] * 4, 2, dir[2] * 4]); AUDIO.play('arrowHit', a.pos); a.gone = true; continue; }
      for (let i = 0; i < 3; i++) a.pos[i] += step[i];
      const L = w.getLight(Math.floor(a.pos[0]), Math.floor(a.pos[1]), Math.floor(a.pos[2])); a.light = [(L >> 4) / 15, (L & 15) / 15];
      if (a.pos[1] < -10 || a.age > 30) a.gone = true;
    }
    this.arrows = this.arrows.filter((a) => !a.gone);
  },
  primeTNT(x, y, z, fuse) {
    if (this.net && this.net.role === 'guest') { this.netSend({ t: 'prime', x, y, z }); return; }
    this.tnts.push(new PrimedTNT([x + 0.5, y, z + 0.5], fuse));
  },
  updateTNT(dt) {
    for (const tn of this.tnts) { tn.update(this.world, dt); if (tn.fuse <= 0) { tn.gone = true; this.explode([tn.pos[0], tn.pos[1] + 0.5, tn.pos[2]], 4, tn); } }
    this.tnts = this.tnts.filter((tn) => !tn.gone);
  },
  // a creeper or TNT going off: a crater, flying loot, damage and knockback for everyone nearby
  explode(c, power, source) {
    const w = this.world, p = this.player, R = Math.ceil(power), changes = [];
    for (let dy = -R; dy <= R; dy++) for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
      const x = Math.floor(c[0]) + dx, y = Math.floor(c[1]) + dy, z = Math.floor(c[2]) + dz, d = Math.hypot(dx, dy, dz);
      if (d > power - 0.4 + Math.random() * 0.8 || y < 1) continue;
      const id = w.getBlock(x, y, z), def = BLOCKS[id]; if (!id || id === B.WATER || def.hardness === Infinity || def.hardness > 30) continue;
      if (id === B.TNT) { changes.push([x, y, z, B.AIR]); this.tnts.push(new PrimedTNT([x + 0.5, y, z + 0.5], 0.5 + Math.random())); continue; }
      changes.push([x, y, z, B.AIR]);
      if (def.drop !== null && Math.random() < 0.3) this.spawnDrop(def.drop, 1, undefined, [x + 0.5, y + 0.5, z + 0.5], [(Math.random() - 0.5) * 6, 4 + Math.random() * 3, (Math.random() - 0.5) * 6], 0.6);
    }
    this.setBlocksNet(changes);
    const hurt = (e, isPlayer) => {
      const ex = e.pos[0] - c[0], ey = e.pos[1] + 0.9 - c[1], ez = e.pos[2] - c[2], d = Math.hypot(ex, ey, ez), reach = power * 2;
      if (d >= reach) return; const f = 1 - d / reach, kb = [ex / (d || 1) * f * 14, 4 + f * 8, ez / (d || 1) * f * 14];
      const dmg = Math.max(1, Math.round(f * f * power * 6.5));
      if (isPlayer) { e.invuln = 0; e.hurt(dmg, source instanceof Mob ? 'was blown up by a creeper' : 'blew up', kb); }
      else if (e !== source) { e.hurtT = 0; if (e.damage(dmg, null)) { e.vel = kb; if (e.dead) this.mobDrops(e); } }
    };
    if (!p.dead && this.inGame) hurt(p, true);
    for (const r of this.remotes.values()) if (r.pos && !r.dead) hurt(r, true);
    for (const m of this.mobs) if (!m.dead) hurt(m, false);
    for (const d of this.drops) { const dx = d.pos[0] - c[0], dz = d.pos[2] - c[2], dd = Math.hypot(dx, d.pos[1] - c[1], dz); if (dd < power * 1.5) { d.vel = [dx / (dd || 1) * 6, 5, dz / (dd || 1) * 6]; d.onGround = false; } }
    this.boomFx(c, power);
    if (this.net && this.net.role === 'host') this.broadcast({ t: 'boom', c, power });
  },
  boomFx(c, power) {
    AUDIO.play('explode', c);
    const e = this.inGame ? this.player.eyePos : c, d = Math.hypot(e[0] - c[0], e[1] - c[1], e[2] - c[2]);
    this.shake = Math.max(this.shake || 0, Math.max(0, 1.4 - d / (power * 6)));
    const fl = UI.$('flash'); if (fl && d < power * 8) { fl.style.transition = 'none'; fl.style.opacity = Math.min(0.85, 1.2 - d / (power * 7)); requestAnimationFrame(() => { fl.style.transition = 'opacity 0.9s'; fl.style.opacity = 0; }); }
  },
  setBlocksNet(list) {
    if (!list.length) return;
    this.world.setBlocks(list);
    if (this.net) this.netSend({ t: 'bset', l: list });
  },
  setBlockNet(x, y, z, id) {
    this.world.setBlock(x, y, z, id);
    if (this.net) this.netSend({ t: 'set', x, y, z, id });
  },
  useItem(item) {
    const p = this.player, w = this.world, t = this.target;
    // interact with stations
    if (t && !this.keys.ShiftLeft && (t.id === B.TABLE || t.id === B.FURNACE)) { if (this.mouse.rightEdge) this.openInventory(t.id === B.TABLE ? 'table' : 'furnace'); this.placeCd = 0.3; return; }
    if (this.mouse.rightEdge && this.mobTarget && this.mobTarget.type === 'villager' && !this.mobTarget.dead) { this.openTrade(this.mobTarget); return; }
    if (t && t.id === B.CHEST && !this.keys.ShiftLeft) { if (this.mouse.rightEdge) this.openChestAt(t.x, t.y, t.z); this.placeCd = 0.3; return; }
    if (item && (item.id === I.BUCKET || item.id === I.WATER_BUCKET || item.id === I.LAVA_BUCKET)) { if (this.mouse.rightEdge) this.useBucket(item); this.placeCd = 0.3; return; }
    if (item && item.tool === 'hoe' && t) {
      if (this.mouse.rightEdge && (t.id === B.GRASS || t.id === B.DIRT || t.id === B.DIRT_PATH) && w.getBlock(t.x, t.y + 1, t.z) === B.AIR) { this.setBlockNet(t.x, t.y, t.z, B.FARMLAND); AUDIO.dig(BLOCKS[B.DIRT]); this.useTool(1); this.swing = 1; }
      this.placeCd = 0.25; return;
    }
    if (t && t.id === B.ENCHANTING_TABLE && !this.keys.ShiftLeft) { if (this.mouse.rightEdge) this.openEnchant(t); this.placeCd = 0.3; return; }
    if (item && item.id === I.XP_BOTTLE) { if (this.mouse.rightEdge) { const e = p.eyePos, f = p.forward; this.thrown.push(new Thrown('xp', [e[0] + f[0] * 0.5, e[1] + f[1] * 0.5, e[2] + f[2] * 0.5], [f[0] * 14, f[1] * 14 + 3, f[2] * 14])); AUDIO.play('pearlThrow', e); if (!p.creative) { p.held.count--; if (!p.held.count) p.inv.slots[p.selected] = null; } UI.renderHotbar(); this.swing = 1; } this.placeCd = 0.4; return; }
    if (item && this.useSpecial(item, t)) { this.placeCd = Math.max(this.placeCd, 0.25); return; }
    if (item && item.id === I.NETHER_WART) {
      if (this.mouse.rightEdge && t && t.id === B.SOUL_SAND && w.getBlock(t.x, t.y + 1, t.z) === B.AIR) { this.setBlockNet(t.x, t.y + 1, t.z, B.NETHER_WART0); AUDIO.play('place'); if (!p.creative) { p.held.count--; if (!p.held.count) p.inv.slots[p.selected] = null; } UI.renderHotbar(); this.swing = 1; }
      this.placeCd = 0.25; return;
    }
    if (item && item.id === I.WHEAT_SEEDS) {
      if (this.mouse.rightEdge && t && t.id === B.FARMLAND && w.getBlock(t.x, t.y + 1, t.z) === B.AIR) { this.setBlockNet(t.x, t.y + 1, t.z, B.WHEAT0); AUDIO.play('place'); if (!p.creative) { p.held.count--; if (!p.held.count) p.inv.slots[p.selected] = null; } UI.renderHotbar(); this.swing = 1; }
      this.placeCd = 0.25; return;
    }
    if (item && item.food) {
      if (this.mouse.rightEdge || this.placeCd <= 0) {
        if (p.eat(item) || (item.chorus && this.mouse.rightEdge && (AUDIO.play('eat'), true))) { if (item.chorus) this.chorusTeleport(); p.held.count--; if (!p.held.count) p.inv.slots[p.selected] = null; if (item.poison && Math.random() < 0.6) { p.food = Math.max(0, p.food - 2); UI.toast('That did not taste right...'); } UI.renderHotbar(); }
        else if (this.mouse.rightEdge) UI.toast('You are not hungry.');
        this.placeCd = 0.6; this.swing = 1;
      }
      return;
    }
    if (item && item.id === I.FLINT_AND_STEEL) {
      if (t && t.id === B.OBSIDIAN && this.mouse.rightEdge && this.tryLightPortal(t)) { this.useTool(1); this.swing = 1; this.placeCd = 0.3; return; }
      if (t && t.id === B.TNT && this.mouse.rightEdge) { this.setBlockNet(t.x, t.y, t.z, B.AIR); this.primeTNT(t.x, t.y, t.z, 4); AUDIO.play('ignite', [t.x, t.y, t.z]); this.useTool(1); this.swing = 1; }
      else if (t && this.mouse.rightEdge) UI.toast('Light TNT, or the inside of an obsidian portal frame (4 wide, 5 tall).');
      this.placeCd = 0.3; return;
    }
    if (!item || item.block === undefined || !t) return;
    const def = BLOCKS[item.block];
    const tDef = BLOCKS[t.id];
    let x = t.x, y = t.y, z = t.z;
    if (!(tDef.kind === 'plant')) { x += t.face[0]; y += t.face[1]; z += t.face[2]; }
    const cur = w.getBlock(x, y, z);
    if (!(cur === B.AIR || cur === B.WATER || cur === B.TALL_GRASS)) return;
    if (y < 1 || y >= WH) return;
    if (def.id === B.SUGAR_CANE) { // on sand or grass beside water, or on top of more cane
      const below = w.getBlock(x, y - 1, z), wet = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, c]) => w.getBlock(x + a, y - 1, z + c) === B.WATER);
      if (!(below === B.SUGAR_CANE || ((below === B.SAND || below === B.GRASS || below === B.DIRT) && wet))) { UI.toast('Sugar cane needs water right next to the block it stands on.'); return; }
    } else if (def.kind === 'plant' && ![B.GRASS, B.DIRT, B.SNOW, B.FARMLAND].includes(w.getBlock(x, y - 1, z))) return;
    if (def.kind === 'torch' && !w.isSolid(x, y - 1, z) && !t.face[1] && !w.isSolid(t.x, t.y, t.z)) return;
    if (def.solid) {
      const hits = e => x + 1 > e.pos[0] - e.hw && x < e.pos[0] + e.hw && y + 1 > e.pos[1] && y < e.pos[1] + e.h && z + 1 > e.pos[2] - e.hw && z < e.pos[2] + e.hw;
      if (hits(p) || this.mobs.some(m => !m.dead && hits(m))) return;
      for (const r of this.remotes.values()) if (r.pos && !r.dead && hits(r)) return;
    }
    this.setBlockNet(x, y, z, def.id);
    if (def.id === B.CHEST) this.world.containers.set(x + ',' + y + ',' + z, new Array(27).fill(null));
    if (def.id === B.PUMPKIN || def.id === B.JACK_O_LANTERN) this.checkGolem(x, y, z);
    if (def.id === B.WITHER_SKULL && this.checkWither) this.checkWither(x, y, z);
    AUDIO.dig(def); AUDIO.play('place');
    if (!p.creative) { p.held.count--; if (!p.held.count) p.inv.slots[p.selected] = null; }
    this.placeCd = 0.22; this.swing = 1; UI.renderHotbar();
  },
  spawnMobs(dt, isDay) {
    this.mobSpawnT -= dt; if (this.mobSpawnT > 0) return; this.mobSpawnT = 1.2;
    const w = this.world, me = this.player;
    const anchors = [me.pos]; for (const r of this.remotes.values()) if (r.pos && !r.dead) anchors.push(r.pos);
    const near = q => anchors.some(a => Math.hypot(q[0] - a[0], q[2] - a[2]) < 90);
    this.mobs = this.mobs.filter(m => !(m.dead && m.deathT > 1) && (near(m.pos) || m.type === 'villager' || m.type === 'iron_golem' || m.T.boss || (m.persist && m.type !== 'zombie')));
    if (this.dim === 'nether') { this.spawnNether(anchors); return; }
    if (this.dim === 'end') { this.spawnEnd(anchors); return; }
    if (this.dim !== 'overworld') return;
    this.spawnStronghold(anchors);
    this.spawnDungeons(anchors);
    const ap = anchors[Math.floor(Math.random() * anchors.length)], p = { pos: ap };
    { const ch = w.getChunk(Math.floor(ap[0] / CS), Math.floor(ap[2] / CS)); if (!ch || ch.state < 2) return; }
    const pigs = this.mobs.filter(m => m.type === 'pig' || m.type === 'cow' || m.type === 'mooshroom').length, zs = this.mobs.filter(m => m.T.hostile).length;
    const a = Math.random() * 6.283, r = 22 + Math.random() * 26;
    const x = Math.floor(p.pos[0] + Math.cos(a) * r), z = Math.floor(p.pos[2] + Math.sin(a) * r);
    const sy = w.surfaceY(x, z); if (sy < 0) return;
    if (pigs < 8 && isDay && (w.getBlock(x, sy, z) === B.GRASS || w.getBlock(x, sy, z) === B.MYCELIUM) && Math.random() < 0.35) {
      const n = 1 + Math.floor(Math.random() * 3);
      const gb = w.getBlock(x, sy, z), kind = gb === B.MYCELIUM ? 'mooshroom' : Math.random() < 0.5 ? 'pig' : 'cow';
      for (let i = 0; i < n; i++) this.mobs.push(new Mob(kind, [x + 0.5 + Math.random() - 0.5, sy + 1, z + 0.5 + Math.random() - 0.5]));
      return;
    }
    if (zs < (isDay ? 6 : 14)) {
      // try a few heights: surface at night, caves any time
      for (let tries = 0; tries < 6; tries++) {
        const y = tries === 0 ? sy + 1 : 4 + Math.floor(Math.random() * Math.max(1, sy - 4));
        if (!w.isSolid(x, y - 1, z) || w.getBlock(x, y, z) !== B.AIR || w.getBlock(x, y + 1, z) !== B.AIR) continue;
        if (y < DD_TOP && w.deepDark(x, z)) continue;
        const L = w.getLight(x, y, z), sky = L >> 4, blk = L & 15;
        const eff = Math.max(blk, isDay ? sky : sky - 12);
        if (eff <= 4 && anchors.every(a => Math.hypot(x - a[0], y - a[1], z - a[2]) > 20)) {
          const r = Math.random(); let type = r < 0.36 ? 'zombie' : r < 0.6 ? 'skeleton' : r < 0.79 ? 'spider' : r < 0.95 ? 'creeper' : 'enderman';
          if (y >= sy) { const cb = w.column(x, z).B; if (cb.noMobs) break; if (type === 'zombie' && cb.name === 'desert') type = 'husk'; if (type === 'skeleton' && cb.snowy) type = 'stray'; if (cb.name === 'swamp' && Math.random() < 0.08) type = 'witch'; }
          this.mobs.push(new Mob(type, [x + 0.5, y, z + 0.5])); break;
        }
      }
    }
  },
  weather(dt) {
    this.weatherT -= dt;
    if (this.weatherT <= 0) {
      const raining = this.rainTarget > 0;
      this.rainTarget = raining ? 0 : 1; this.weatherT = raining ? 400 + Math.random() * 800 : 120 + Math.random() * 240;
    }
    this.rain += Math.sign(this.rainTarget - this.rain) * Math.min(Math.abs(this.rainTarget - this.rain), dt * 0.05);
    this.wetness += (this.rain > this.wetness ? 0.04 : -0.012) * dt; this.wetness = clamp(this.wetness, 0, 1);
  },

  // ---------- water ripples ----------
  // Returns the y of the water surface an entity is touching, or null.
  waterSurfaceAt(e) {
    const w = this.world, x = Math.floor(e.pos[0]), z = Math.floor(e.pos[2]);
    for (let y = Math.floor(e.pos[1] - 0.3); y <= Math.floor(e.pos[1] + e.h); y++) {
      if (w.getBlock(x, y, z) === B.WATER && w.getBlock(x, y + 1, z) !== B.WATER) {
        const top = y + 0.875; if (top > e.pos[1] - 0.3 && top < e.pos[1] + e.h) return top;
      }
    }
    return null;
  },
  addRipple(x, z, amp, now) {
    const R = this.ripples || (this.ripples = []);
    R.push({ x, z, t: now, amp }); if (R.length > 32) R.shift();
  },
  emitRipples(dt) {
    const now = this.simTime;
    const ents = this.inGame ? [this.player, ...this.mobs] : this.mobs;
    for (const e of ents) {
      if (e.dead) continue;
      const top = this.waterSurfaceAt(e), sp = Math.hypot(e.vel[0], e.vel[2]);
      if (top === null) { e.rippleIn = false; continue; }
      if (!e.rippleIn) { // entering the water: a splash proportional to how hard you hit it
        e.rippleIn = true; const hit = clamp(-e.vel[1] / 8, 0.4, 2.2);
        this.addRipple(e.pos[0], e.pos[2], hit, now); this.addRipple(e.pos[0], e.pos[2], hit * 0.6, now - 0.35);
        e.rippleT = 0.2; continue;
      }
      e.rippleT = (e.rippleT || 0) - dt;
      const moving = sp > 0.4 || Math.abs(e.vel[1]) > 1.2;
      if (e.rippleT <= 0) {
        const lead = moving ? 0.35 : 0; // rings start slightly ahead of the body so the wake trails behind
        this.addRipple(e.pos[0] + e.vel[0] / Math.max(sp, 1) * lead, e.pos[2] + e.vel[2] / Math.max(sp, 1) * lead,
          moving ? clamp(0.35 + sp * 0.12, 0.35, 0.9) : 0.22, now);
        e.rippleT = moving ? clamp(0.32 - sp * 0.03, 0.12, 0.3) : 1.3;
      }
    }
    if (this.ripples) this.ripples = this.ripples.filter(r => now - r.t < 4.5);
  },
  rippleUniforms(cam) {
    const out = []; if (!this.ripples) return out; const now = this.simTime;
    for (const r of this.ripples) {
      const px = r.x - cam[0], pz = r.z - cam[2]; if (px * px + pz * pz > 140 * 140) continue;
      out.push(px, pz, now - r.t, r.amp);
    }
    return out;
  },

  // ---------- held item geometry ----------
  handMesh(F) {
    const p = this.player, s = p.held; if (!s) return null;
    const it = ITEMS[s.id], b = it.block !== undefined ? BLOCKS[it.block] : null;
    const sw = Math.sin(Math.min(1, this.swing) * Math.PI), bob = Math.sin(p.walkDist * 2.2) * 0.02 * (p.onGround ? 1 : 0);
    const cube = b && (b.kind === 'cube' || b.kind === 'cutout');
    const pos = [0.56 - sw * 0.18, -0.5 + bob - sw * 0.12 + Math.abs(bob) * 0.5, -0.82 - sw * 0.12];
    const ry = cube ? 0.78 : -0.35, rx = (cube ? 0.12 : 0.15) - sw * 0.9, sc = cube ? 0.34 : 0.62;
    const Mv = M4.model(pos[0], pos[1], pos[2], ry, rx, sc, sc, sc);
    const Rv = M4.model(0, 0, 0, ry, rx, 1, 1, 1);
    const M = M4.mul(F.invView, Mv), Rm = M4.mul(F.invView, Rv);
    const rot = [Rm[0], Rm[1], Rm[2], Rm[4], Rm[5], Rm[6], Rm[8], Rm[9], Rm[10]];
    const L = this.world.getLight(Math.floor(p.eyePos[0]), Math.floor(p.eyePos[1]), Math.floor(p.eyePos[2]));
    const buf = new ArrayBuffer(24 * 20), wr = new MeshWriter(buf);
    const S = 255, Lb = 0, ao = 255;
    const put = (lp, face, tile, corner, flags) => { const q = M4.transformPoint(M, lp); wr.vert(q[0], q[1], q[2], face, tile, MAT.HAND, corner, S, Lb, ao, flags); };
    if (cube) {
      const flags = b.kind === 'cutout' ? 2 : 0;
      for (const Fc of FACES) {
        const tile = TILE[Fc.i === 2 ? b.tiles[0] : Fc.i === 3 ? b.tiles[2] : b.tiles[1]];
        for (const [u, v] of Fc.uv) { const c = Fc.p(u, v); put([c[0] - 0.5, c[1] - 0.5, c[2] - 0.5], Fc.i, tile, u | (v << 1), flags); }
        wr.quad(false);
      }
    } else {
      const tile = TILE[b ? b.tiles[1] : it.icon];
      for (const [face, uvs] of [[4, [[0, 0], [1, 0], [1, 1], [0, 1]]], [5, [[1, 0], [0, 0], [0, 1], [1, 1]]]]) {
        for (const [u, v] of uvs) put([0.5 - u, 0.5 - v, face === 4 ? 0.01 : -0.01], face, tile, (u) | (v << 1), 2);
        wr.quad(false);
      }
    }
    this.handLight = [(L >> 4) / 15, (L & 15) / 15];
    return { mesh: wr.finish(), rot };
  },
  armMatrix(F) {
    const p = this.player, sw = Math.sin(Math.min(1, this.swing) * Math.PI), bob = Math.sin(p.walkDist * 2.2) * 0.02;
    const Mv = M4.model(0.5 - sw * 0.12, -0.62 + bob - sw * 0.1, -0.55 - sw * 0.15, 0.3, -1.25 - sw * 0.6, 0.2, 0.7, 0.2, 0, 0.5, 0);
    return M4.mul(F.invView, Mv);
  },

  // ---------- frame ----------
  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.max(1, Math.floor(this.canvas.clientWidth * dpr)); this.canvas.height = Math.max(1, Math.floor(this.canvas.clientHeight * dpr));
  },
  frame(t) {
    requestAnimationFrame(tt => this.frame(tt));
    if (!this.world) return;
    const dt = Math.min(0.05, (t - this.last) / 1000); this.last = t;
    const S = this.settings, p = this.player, w = this.world;
    this.fpsAcc = (this.fpsAcc || 0) + dt; this.fpsN = (this.fpsN || 0) + 1; if (this.fpsAcc > 0.5) { this.fps = Math.round(this.fpsN / this.fpsAcc); this.fpsAcc = 0; this.fpsN = 0; }
    // world simulation
    const online = !!(this.net && this.inGame);
    const playing = this.state === 'play' || this.state === 'inventory' || (online && this.state !== 'title' && this.state !== 'loading');
    const sunA = this.time * Math.PI * 2, tilt = -25 * Math.PI / 180;
    const sunDir = [Math.cos(sunA), Math.sin(sunA) * Math.cos(tilt), Math.sin(sunA) * Math.sin(tilt)];
    const isDay = this.dim === 'overworld' && sunDir[1] > 0; // the sun is up for exactly half of DAY_LEN (and never in the Nether or the End)
    if (playing || this.demo) {
      this.time += dt / DAY_LEN * (this.demo ? 6 : 1); if (this.time >= 1) { this.time -= 1; this.day++; }
      this.weather(dt);
    }
    this.simTime = (this.simTime || 0) + ((playing || this.demo) ? dt : 0);
    if (playing || this.demo) this.emitRipples(dt);
    const guest = this.net && this.net.role === 'guest';
    if (this.state === 'play') {
      this.gameplay(dt);
      this.saveT += dt; if (this.saveT > 30) { this.saveT = 0; this.save(); }
      if (!isDay && sunDir[1] < -0.1 && !this.tips.night && !p.creative) this.showTip('night', 'Night has fallen. Zombies spawn in darkness: build a shelter and light it with torches.');
    } else if (online && (this.state === 'pause' || this.state === 'dead' || this.state === 'chat')) { // the world keeps going while friends play
      p.update(w, dt, { fwd: 0, strafe: 0, jump: false, sneak: false, sprint: false });
    }
    if (playing && this.inGame) {
      for (const r of this.remotes.values()) r.update(w, dt);
      if (guest) this.guestMirror(dt);
      else {
        const players = [p, ...[...this.remotes.values()].filter(r => r.pos)];
        for (const m of this.mobs) { const ch = w.getChunk(Math.floor(m.pos[0] / CS), Math.floor(m.pos[2] / CS)); if (m.T.boss || (ch && ch.state >= 2)) m.update(w, dt, players, isDay); }
        this.spawnMobs(dt, isDay);
        this.updateDrops(dt);
        this.updateDecay(dt);
        this.updateArrows(dt);
        this.updateTNT(dt);
        this.updateFireballs(dt);
        this.updateExtra(dt);
        this.updateDeep(dt);
        this.checkTraps(dt);
        if (this.dim !== 'end') this.growPlants(dt);
        this.villageT = (this.villageT || 0) - dt; if (this.villageT <= 0) { this.villageT = 2; if (this.dim === 'overworld') { this.spawnVillagers(); this.spawnOStructs(); } else if (this.dim === 'end') this.spawnCityShulkers(); }
      }
      if (this.net) this.netTick(dt);
      this.updateOrbs(dt);
    }
    // streaming
    const pending = this.updateChunks(this.state === 'loading' ? 45 : 7);
    if (this.state === 'loading') {
      const total = this.sorted.length, done = total - pending;
      UI.$('loadBar').style.width = Math.round(done / total * 100) + '%';
      UI.$('loadText').textContent = `Building terrain ${done} / ${total}`;
      const pc = w.getChunk(Math.floor(p.pos[0] / CS), Math.floor(p.pos[2] / CS));
      if (pending === 0 || (done > Math.min(total, 120) && pc && pc.state >= 3)) this.enterPlay();
    }
    // camera
    let cam, fwd;
    if (this.inGame) {
      cam = p.eyePos; fwd = p.forward; this.shake = Math.max(0, (this.shake || 0) - dt * 1.6);
      if (this.shake > 0) { const k = this.shake * this.shake * 0.25; cam = [cam[0] + (Math.random() - 0.5) * k, cam[1] + (Math.random() - 0.5) * k, cam[2] + (Math.random() - 0.5) * k]; }
    }
    else {
      this.orbit += dt * 0.035; const sp = p.spawn || p.pos;
      const sy = Math.max(w.surfaceY(Math.floor(sp[0]), Math.floor(sp[2])), SEA) + 14;
      cam = [sp[0] + Math.cos(this.orbit) * 26, sy, sp[2] + Math.sin(this.orbit) * 26];
      fwd = V3.norm([sp[0] - cam[0], -9, sp[2] - cam[2]]);
    }
    this.camPos = cam;
    const eyeIn = this.inGame && p.headInWater ? 1 : 0;
    const eL = w.getLight(Math.floor(cam[0]), Math.floor(cam[1]), Math.floor(cam[2]));
    this.eyeSky += ((eL >> 4) / 15 - this.eyeSky) * Math.min(1, dt * 1.5);
    const aspect = this.canvas.width / this.canvas.height, near = 0.05, far = Math.max(S.renderDist * CS * 1.8, 420);
    const view = M4.lookDir(fwd, [0, 1, 0]), proj = M4.perspective((this.inGame && p.sprinting ? S.fov + 6 : S.fov - (this.bowDraw || 0) * 12) * Math.PI / 180, aspect, near, far);
    const heldId = p.held ? p.held.id : 0;
    const F = {
      proj, invProj: M4.invert(proj), view, invView: M4.invert(view), camPos: cam, sunDir,
      lightDir: sunDir[1] > 0 ? sunDir : [-sunDir[0], -sunDir[1], -sunDir[2]], time: performance.now() / 1000 % 3600,
      rain: this.dim === 'overworld' ? this.rain : 0, wetness: this.dim === 'overworld' ? this.wetness : 0, near, far, fogFar: this.dim === 'nether' ? Math.min(S.renderDist * CS, 70) : S.renderDist * CS, dim: this.dim === 'nether' ? 1 : this.dim === 'end' ? 2 : 0, moonPhase: this.day % 8, eyeSky: this.eyeSky,
      eyeInWater: eyeIn, dt, flicker: 0.9 + 0.1 * Math.sin(t * 0.011) * Math.sin(t * 0.0173 + 1.3),
      heldLight: this.inGame && heldId === B.TORCH ? 14 / 15 : 0, handLight: [1, 0],
      ripples: this.rippleUniforms(cam), hurt: this.inGame ? p.hurtFlash : 0, healthLow: this.inGame && p.health <= 6 ? 0.5 + 0.5 * Math.sin(t * 0.006) : 0,
    };
    if (this.inGame && this.target) { const tg = this.target; F.sel = [tg.x - cam[0], tg.y - cam[1], tg.z - cam[2]]; F.breakProgress = this.breakP; }
    const ents = this.mobs.map(m => ({ parts: m.parts(cam), light: m.type === 'blaze' || m.type === 'magma_cube' ? [m.light[0], 1] : m.light, hurt: m.hurtT > 0.25 || m.burnT > 0.7 ? 0.8 : 0 }));
    for (const r of this.remotes.values()) if (r.pos && !r.dead) ents.push({ parts: r.parts(cam), light: r.light, hurt: r.hurtT > 0.25 ? 0.6 : 0 });
    for (const a of this.arrows) if (Math.abs(a.pos[0] - cam[0]) < 80 && Math.abs(a.pos[2] - cam[2]) < 80) ents.push({ parts: a.parts(cam), light: a.light, hurt: 0 });
    for (const tn of this.tnts) ents.push({ parts: tn.parts(cam), light: [Math.max(tn.light[0], 0.6), 1], hurt: 0 });
    for (const f of this.fireballs || []) ents.push({ parts: f.parts(cam), light: [1, 1], hurt: 0 });
    for (const e of this.extraEnts(cam)) ents.push(e);
    for (const e of this.orbEnts(cam)) ents.push(e);
    const dm = this.drops.length ? this.dropMesh(cam) : null;
    this.renderer.setDropMesh(dm && dm.mesh, dm && dm.ranges);
    let hand = null;
    if (this.inGame && this.state !== 'dead') {
      const hm = this.handMesh(F);
      if (hm) { this.renderer.setHandMesh(hm.mesh); hand = { rot: hm.rot, light: this.handLight }; }
      else { this.renderer.setHandMesh(null); const L = w.getLight(Math.floor(cam[0]), Math.floor(cam[1]), Math.floor(cam[2])); hand = { arm: this.armMatrix(F), rot: [1, 0, 0, 0, 1, 0, 0, 0, 1], light: [(L >> 4) / 15, (L & 15) / 15] }; }
      F.handLight = hand.light;
    }
    try { this.renderer.render(w, F, S, ents, hand); } catch (e) { this.fatal(e); this.world = null; return; }
    if (this.remotes.size) this.nameTags(F, cam); else if (this.tagsOn) { UI.$('tags').innerHTML = ''; this.tagsOn = false; }
    // audio
    AUDIO.listener = cam;
    AUDIO.ambient(this.inGame ? this.eyeSky * (0.5 + clamp((cam[1] - SEA) / 40, 0, 1)) : 0.4, this.rain * this.eyeSky, eyeIn);
    // HUD
    if (this.inGame) {
      UI.renderStats();
      const hrs = (this.time * 24 + 6) % 24;
      UI.$('clock').textContent = `Day ${this.day + 1} · ${String(Math.floor(hrs)).padStart(2, '0')}:${String(Math.floor(hrs % 1 * 60)).padStart(2, '0')}`;
      UI.$('crosshair').classList.toggle('hit', !!(this.target || this.mobTarget));
      if (this.debug) {
        const c = this.column || {}; const col = w.column(Math.floor(p.pos[0]), Math.floor(p.pos[2]));
        UI.$('debug').textContent = `${this.fps} fps · ${this.renderer.chunkDraws} chunks drawn · ${w.chunks.size} loaded\nXYZ ${p.pos.map(v => v.toFixed(1)).join(' / ')}\nbiome ${col.biome} · light sky ${eL >> 4} block ${eL & 15}\nmobs ${this.mobs.length} · drops ${this.drops.length} · rain ${this.rain.toFixed(2)} · seed ${this.seedText}`;
      }
    }
  },
};
window.addEventListener('DOMContentLoaded', () => {
  const hot = window.claude && window.claude.hot;
  const start = d => { if (d && d.seedText) store(SAVE_KEY, JSON.stringify(d)); Game.init(); };
  if (hot && hot.ready) hot.ready(start); else start(hot && hot.data ? hot.data : {});
});
