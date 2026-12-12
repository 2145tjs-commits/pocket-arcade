// Odd One Out: a 2D top-down social-deduction game. Crew do tasks; one or more "odd ones out" take people out in secret.
// Solo with bots, or online with friends by game code (the host's browser runs the game, everyone else mirrors it).
import { MAPS, buildMap, isFloor, roomName } from './maps.js';
import { Peer, Signal, makeCode, cleanCode, roomId } from './net.js';

const $ = (id) => document.getElementById(id);
const COLORS = [['Red', '#e8433f'], ['Blue', '#3a6df0'], ['Green', '#2fb350'], ['Pink', '#f06bc4'], ['Orange', '#f39a2b'], ['Yellow', '#f2dc3a'],
  ['Black', '#3b3f4a'], ['White', '#e8edf5'], ['Purple', '#8b55e0'], ['Brown', '#8a5a36'], ['Cyan', '#3fd6e0'], ['Lime', '#9be34a']];
const BOT_NAMES = ['Pip', 'Nova', 'Moss', 'Rook', 'Zed', 'Kiki', 'Bolt', 'Juno', 'Taffy', 'Grim', 'Echo', 'Fizz', 'Waffles', 'Dot'];
const K = { PR: 0.34, SPEED: 4.4, KILL_R: 1.6, USE_R: 1.45, REPORT_R: 2.4, VIS: 6.5, VIS_IMP: 8.5, VIS_DARK: 2.4, VIS_GHOST: 40,
  KILL_CD: 18, KILL_CD0: 12, SAB_CD: 35, SAB_T: 40, MEET: 60, EJECT: 5.5, REVEAL: 4, TASKS: 5, STEP: 1 / 30, BUTTON_R: 2.2 };

/* ---------------- settings ---------------- */
const SAVE_KEY = 'odd-one-out';
const save = Object.assign({ name: '', color: 1, map: 0, count: 8, imps: 1 }, (() => { try { return JSON.parse(localStorage.getItem(SAVE_KEY) || '{}'); } catch { return {}; } })());
const persist = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* storage blocked */ } };
const myName = () => (save.name || '').trim().slice(0, 12) || 'Player';

/* ---------------- sound ---------------- */
let AC = null;
function tone(f, d = 0.08, type = 'square', v = 0.05, delay = 0) {
  try {
    AC = AC || new AudioContext(); const t = AC.currentTime + delay, o = AC.createOscillator(), g = AC.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0008, t + d);
    o.connect(g).connect(AC.destination); o.start(t); o.stop(t + d + 0.02);
  } catch { /* audio unavailable */ }
}
const sfx = {
  task: () => [660, 880, 1320].forEach((f, i) => tone(f, 0.1, 'triangle', 0.06, i * 0.07)),
  kill: () => { tone(120, 0.35, 'sawtooth', 0.12); tone(70, 0.5, 'square', 0.08, 0.05); },
  alarm: () => [0, 0.32, 0.64].forEach((d) => { tone(740, 0.15, 'square', 0.07, d); tone(520, 0.15, 'square', 0.07, d + 0.16); }),
  vote: () => tone(440, 0.06, 'square', 0.05),
  vent: () => tone(180, 0.12, 'triangle', 0.08),
  lights: () => { tone(300, 0.3, 'sawtooth', 0.06); tone(200, 0.4, 'sawtooth', 0.05, 0.2); },
  win: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.18, 'triangle', 0.07, i * 0.12)),
  lose: () => [392, 330, 262].forEach((f, i) => tone(f, 0.25, 'sawtooth', 0.05, i * 0.18)),
};

/* ---------------- state ---------------- */
// G is the game. On the host (or solo) it is the real thing; on a guest it is a mirror filled in from the host.
let G = null, me = null;
const NET = { role: 'off', myId: 0, peers: [], host: null, sig: null, code: '', lobby: [], answered: new Set(), joining: false, sendT: 0, posT: 0 };
const auth = () => NET.role !== 'guest'; // does this browser run the game?

function newPlayer(id, name, color, bot) {
  return { id, name, color, x: 0, y: 0, dir: 1, moving: false, walk: 0, alive: true, imp: false, tasks: [], killCd: K.KILL_CD0, sabCd: 15,
    emLeft: 1, inVent: false, ventId: -1, voted: null, bot: bot ? botState() : null, tx: 0, ty: 0 };
}

function startGame(mapIdx, roster, impCount) {
  const map = buildMap(MAPS[mapIdx]);
  G = { mapIdx, map, players: roster.map((r) => newPlayer(r.id, r.name, r.color, r.bot)), bodies: [], phase: 'reveal', phaseT: K.REVEAL, t: 0,
    lightsOut: false, lightsT: 0, taskDone: 0, taskTotal: 0, meeting: null, winner: null, chat: [], log: [] };
  const n = G.players.length;
  G.players.forEach((p, i) => { const a = (i / n) * Math.PI * 2; p.x = map.spawn.x + Math.cos(a) * 1.8; p.y = map.spawn.y + Math.sin(a) * 1.4; p.tx = p.x; p.ty = p.y; });
  const order = G.players.map((p) => p.id).sort(() => Math.random() - 0.5);
  const imps = Math.max(1, Math.min(impCount, Math.floor((n - 1) / 3) || 1));
  order.slice(0, imps).forEach((id) => { player(id).imp = true; });
  for (const p of G.players) {
    const ids = map.tasks.map((t) => t.id).sort(() => Math.random() - 0.5).slice(0, K.TASKS);
    p.tasks = ids.map((tid) => ({ tid, done: false }));
    if (!p.imp) G.taskTotal += p.tasks.length;
    if (p.bot) p.bot.order = [...p.tasks];
  }
  fieldCache.clear(); prerenderMap();
}
const player = (id) => G && G.players.find((p) => p.id === id);
const crewAlive = () => G.players.filter((p) => p.alive && !p.imp).length;
const impsAlive = () => G.players.filter((p) => p.alive && p.imp).length;

/* ---------------- geometry ---------------- */
const free = (x, y) => isFloor(G.map, x - K.PR, y - K.PR) && isFloor(G.map, x + K.PR, y - K.PR) && isFloor(G.map, x - K.PR, y + K.PR) && isFloor(G.map, x + K.PR, y + K.PR);
function los(ax, ay, bx, by) {
  const d = Math.hypot(bx - ax, by - ay), n = Math.ceil(d / 0.15);
  for (let k = 1; k < n; k++) { const t = k / n; if (!isFloor(G.map, ax + (bx - ax) * t, ay + (by - ay) * t)) return false; }
  return true;
}
const visR = (p) => (!p.alive ? K.VIS_GHOST : p.imp ? K.VIS_IMP : G.lightsOut ? K.VIS_DARK : K.VIS);
function sees(v, x, y) { if (!v.alive) return true; const d = Math.hypot(x - v.x, y - v.y); return d <= visR(v) && los(v.x, v.y, x, y); }
function moveP(p, ix, iy, dt) {
  const l = Math.hypot(ix, iy); p.moving = l > 0.01;
  if (!p.moving) return;
  const sp = K.SPEED * (p.alive ? 1 : 1.25) * dt, dx = (ix / l) * sp, dy = (iy / l) * sp;
  if (dx) p.dir = dx > 0 ? 1 : -1;
  p.walk += dt * 9;
  if (!p.alive) { const nx = p.x + dx, ny = p.y + dy; if (nx > 1 && nx < G.map.W - 1) p.x = nx; if (ny > 1 && ny < G.map.H - 1) p.y = ny; return; }
  if (free(p.x + dx, p.y)) p.x += dx; else if (free(p.x + dx * 0.4, p.y)) p.x += dx * 0.4;
  if (free(p.x, p.y + dy)) p.y += dy; else if (free(p.x, p.y + dy * 0.4)) p.y += dy * 0.4;
}

/* ---------------- path finding for bots ---------------- */
const fieldCache = new Map();
function field(tx, ty) {
  const m = G.map, ti = Math.floor(tx), tj = Math.floor(ty), key = tj * m.W + ti;
  let f = fieldCache.get(key); if (f) return f;
  f = new Int16Array(m.W * m.H).fill(-1); f[key] = 0; const q = [key];
  for (let h = 0; h < q.length; h++) {
    const k = q[h], i = k % m.W, j = (k / m.W) | 0;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = (j + b) * m.W + i + a; if (m.grid[n] && f[n] < 0) { f[n] = f[k] + 1; q.push(n); } }
  }
  fieldCache.set(key, f); return f;
}
function steer(p, tx, ty) { // the direction to walk to get to (tx, ty)
  const d = Math.hypot(tx - p.x, ty - p.y);
  if (d < 0.25) return [0, 0];
  if (!p.alive || (d < 3 && los(p.x, p.y, tx, ty))) return [tx - p.x, ty - p.y];
  const m = G.map, f = field(tx, ty), i = Math.floor(p.x), j = Math.floor(p.y);
  let best = null, bv = 1e9;
  for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const n = (j + b) * m.W + i + a; if (!m.grid[n] || f[n] < 0) continue;
    if (a && b && (!m.grid[j * m.W + i + a] || !m.grid[(j + b) * m.W + i])) continue; // no corner cutting
    const v = f[n] + (a && b ? 0.4 : 0); if (v < bv) { bv = v; best = [a, b]; }
  }
  if (!best) return [tx - p.x, ty - p.y];
  return [i + best[0] + 0.5 - p.x, j + best[1] + 0.5 - p.y];
}

/* ---------------- bots ---------------- */
function botState() { return { goal: null, mode: 'idle', wait: 0, cur: null, order: [], mem: {}, witness: {}, seeT: 0, think: 0, voteAt: 0, said: 0, ventPlan: 0, target: null, huntT: 0 }; }
function randomRoomSpot(p) { const r = G.map.rooms[Math.floor(Math.random() * G.map.rooms.length)]; return { x: r.x + 1 + Math.random() * (r.w - 2), y: r.y + 1 + Math.random() * (r.h - 2) }; }
function botTick(p, dt) {
  const b = p.bot; let ix = 0, iy = 0;
  if (p.inVent) { // an odd one out hiding in a vent: hop once, then climb out
    b.wait -= dt; if (b.wait <= 0) { if (b.ventPlan > 0) { b.ventPlan--; act(p, 'vent'); b.wait = 0.8; } else act(p, 'use'); }
    return;
  }
  // remember who it saw where (used for suspicion in meetings)
  b.seeT -= dt;
  if (b.seeT <= 0 && p.alive) { b.seeT = 0.4; for (const o of G.players) if (o !== p && o.alive && !o.inVent && sees(p, o.x, o.y)) b.mem[o.id] = { x: o.x, y: o.y, t: G.t }; }
  const go = (x, y) => { [ix, iy] = steer(p, x, y); };
  if (p.imp && p.alive) {
    // hunting: only when nobody else would see it happen
    if (b.mode !== 'hunt' && b.mode !== 'flee' && p.killCd <= 0) { // anyone alone and close enough?
      const targets = G.players.filter((o) => o.alive && !o.imp && !o.inVent && sees(p, o.x, o.y) && Math.hypot(o.x - p.x, o.y - p.y) < 6);
      for (const tg of targets.sort((a, c) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(c.x - p.x, c.y - p.y))) {
        const witnesses = G.players.filter((o) => o.alive && !o.imp && o !== tg && (Math.hypot(o.x - p.x, o.y - p.y) < K.VIS + 1 && los(o.x, o.y, p.x, p.y) || Math.hypot(o.x - tg.x, o.y - tg.y) < K.VIS + 1 && los(o.x, o.y, tg.x, tg.y)));
        if (!witnesses.length) { b.mode = 'hunt'; b.target = tg.id; b.huntT = 6; break; }
      }
    }
    if (p.killCd <= 0 && (b.mode === 'idle' || b.mode === 'task' || b.mode === 'wander' || b.mode === 'stalk')) {
      b.huntT -= dt;
      if (b.mode !== 'stalk' || b.huntT <= 0 || !player(b.target)?.alive) {
        const crew = G.players.filter((o) => o.alive && !o.imp); const tg = crew[Math.floor(Math.random() * crew.length)];
        if (tg) { b.mode = 'stalk'; b.target = tg.id; b.huntT = 12; }
      }
      const tg = player(b.target); if (tg) { const d = Math.hypot(tg.x - p.x, tg.y - p.y); if (d > 3) go(tg.x, tg.y); }
    }
    if (b.mode === 'hunt') {
      const tg = player(b.target); b.huntT -= dt;
      if (!tg || !tg.alive || b.huntT <= 0 || p.killCd > 0) b.mode = 'idle';
      else {
        go(tg.x, tg.y);
        if (Math.hypot(tg.x - p.x, tg.y - p.y) < K.KILL_R - 0.2) {
          const witnesses = G.players.filter((o) => o.alive && !o.imp && o !== tg && Math.hypot(o.x - p.x, o.y - p.y) < K.VIS && los(o.x, o.y, p.x, p.y));
          if (witnesses.length && Math.random() < 0.85) b.mode = 'idle'; else { act(p, 'kill'); b.mode = 'flee'; b.goal = randomRoomSpot(p); b.wait = 0; b.ventPlan = 1; }
        }
      }
    }
    if (b.mode === 'flee') {
      if (b.fleeVent === undefined) { const vs = G.map.vents.filter((v2) => Math.hypot(v2.x - p.x, v2.y - p.y) < 9).sort((a, c) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(c.x - p.x, c.y - p.y)); b.fleeVent = vs[0] && Math.random() < 0.75 ? vs[0].id : -1; }
      const v = b.fleeVent >= 0 ? G.map.vents[b.fleeVent] : null;
      if (v && b.ventPlan > 0) { go(v.x, v.y); if (Math.hypot(v.x - p.x, v.y - p.y) < 0.9) { act(p, 'vent'); b.wait = 1; b.fleeVent = undefined; } }
      else { b.ventPlan = 0; go(b.goal.x, b.goal.y); if (Math.hypot(b.goal.x - p.x, b.goal.y - p.y) < 0.6) { b.mode = 'idle'; b.fleeVent = undefined; } }
    }
    if (p.sabCd <= 0 && !G.lightsOut && Math.random() < dt * 0.04) act(p, 'sab');
  }
  if (p.alive && !p.imp && b.mode !== 'report') {
    const body = G.bodies.find((bd) => sees(p, bd.x, bd.y));
    if (body) { b.mode = 'report'; b.goal = { x: body.x, y: body.y }; }
    else if (G.lightsOut && b.mode !== 'fix') {
      const fixers = G.players.filter((o) => o.alive && !o.imp && o.bot).sort((a, c) => Math.hypot(a.x - G.map.lights.x, a.y - G.map.lights.y) - Math.hypot(c.x - G.map.lights.x, c.y - G.map.lights.y));
      if (fixers[0] === p) { b.mode = 'fix'; b.goal = { x: G.map.lights.x, y: G.map.lights.y + 0.6 }; }
    }
  }
  if (b.mode === 'report') {
    go(b.goal.x, b.goal.y);
    if (Math.hypot(b.goal.x - p.x, b.goal.y - p.y) < K.REPORT_R - 0.5) { act(p, 'report'); b.mode = 'idle'; }
  } else if (b.mode === 'fix') {
    if (!G.lightsOut) b.mode = 'idle';
    else { go(b.goal.x, b.goal.y); if (Math.hypot(G.map.lights.x - p.x, G.map.lights.y - p.y) < K.USE_R - 0.2) act(p, 'use'); }
  } else if (b.mode === 'idle' || b.mode === 'task' || b.mode === 'wander') {
    // tasks (odd ones out fake theirs): walk there, stand a while, finish
    if (b.mode === 'idle') {
      b.cur = b.order.find((t) => !t.done && !t.fake) || null;
      if (b.cur && Math.random() < 0.7) { const t = G.map.tasks[b.cur.tid]; b.goal = { x: t.x, y: t.y + 0.5 }; b.mode = 'task'; b.wait = 9 + Math.random() * 6; }
      else { b.goal = randomRoomSpot(p); b.mode = 'wander'; b.wait = 1 + Math.random() * 3; }
    }
    const d = Math.hypot(b.goal.x - p.x, b.goal.y - p.y);
    if (d > 0.4) go(b.goal.x, b.goal.y);
    else {
      b.wait -= dt;
      if (b.wait <= 0) {
        if (b.mode === 'task' && b.cur) { if (p.imp) b.cur.fake = true; else act(p, 'task', b.cur.tid); }
        if (p.imp && b.order.every((t) => t.fake)) b.order.forEach((t) => { t.fake = false; });
        b.mode = 'idle';
      }
    }
  }
  moveP(p, ix, iy, dt);
}
// in meetings bots talk and vote
const LINES = {
  where: ['Where?', 'Where was the body?', 'who called?', 'Where was everyone?'],
  alibi: (p) => [`I was in ${roomName(G.map, p.x, p.y)} doing tasks`, `I was in ${roomName(G.map, p.x, p.y)}`, 'I was doing tasks', 'not me, I was busy'],
  skip: ['skip, no info', 'I have nothing, skip', 'skip for now', "let's skip"],
  sus: (n) => [`${n} is acting weird`, `${n} was near the body`, `I saw ${n} close by`, `kinda sus on ${n}`],
  saw: (n) => [`I SAW ${n} DO IT`, `${n}! it was ${n}!`, `vote ${n}, I watched it happen`],
  defend: ['what? no', "it wasn't me", 'I was doing tasks!', 'self vote if you want, but you are wrong'],
};
const pick = (a) => a[Math.floor(Math.random() * a.length)];
function botMeeting(p, dt) {
  const b = p.bot, M = G.meeting; if (!p.alive) return;
  b.think -= dt;
  if (b.said < 2 && b.think <= 0) {
    b.think = 3 + Math.random() * 6;
    const killer = Object.keys(b.witness).map(Number).map(player).find((o) => o && o.alive);
    let line;
    if (!p.imp && killer) line = pick(LINES.saw(killer.name));
    else if (b.said === 0) line = Math.random() < 0.5 ? pick(LINES.where) : pick(LINES.alibi(p));
    else { const s = suspectFor(p); line = s && Math.random() < 0.6 ? pick(LINES.sus(s.name)) : pick(LINES.skip); }
    if (Object.values(M.votes).filter((v) => v === p.id).length >= 2) line = pick(LINES.defend);
    chat(p, line); b.said++;
  }
  if (p.voted === null && M.t <= b.voteAt) act(p, 'vote', chooseVote(p));
}
function suspectFor(p) {
  const M = G.meeting, b = p.bot;
  if (M.body) { // who did it see close to the body shortly before?
    const near = Object.entries(b.mem).map(([id, s]) => ({ o: player(+id), s })).filter(({ o, s }) => o && o.alive && o !== p && G.t - s.t < 40 && Math.hypot(s.x - M.body.x, s.y - M.body.y) < 9);
    near.sort((a, c) => Math.hypot(a.s.x - M.body.x, a.s.y - M.body.y) - Math.hypot(c.s.x - M.body.x, c.s.y - M.body.y));
    if (near[0]) return near[0].o;
  }
  return null;
}
function chooseVote(p) {
  const b = p.bot, M = G.meeting, alive = G.players.filter((o) => o.alive && o !== p);
  const tally = {}; for (const v of Object.values(M.votes)) if (v !== 'skip') tally[v] = (tally[v] || 0) + 1;
  const top = Object.entries(tally).sort((a, c) => c[1] - a[1])[0];
  if (p.imp) {
    if (top && !player(+top[0]).imp && top[1] >= 1 && Math.random() < 0.8) return +top[0];
    const crew = alive.filter((o) => !o.imp);
    return Math.random() < 0.55 || !crew.length ? 'skip' : pick(crew).id;
  }
  const killer = Object.keys(b.witness).map(Number).map(player).find((o) => o && o.alive);
  if (killer) return killer.id;
  const s = suspectFor(p);
  if (s && Math.random() < 0.75) return s.id;
  if (top && top[1] >= 2 && player(+top[0]) !== p && Math.random() < 0.7) return +top[0];
  return 'skip';
}

/* ---------------- the rules (run by the host / solo player) ---------------- */
function act(p, a, v) {
  if (!G || !p) return;
  if (G.phase === 'meeting') {
    if (a === 'vote' && p.alive && p.voted === null && (v === 'skip' || (player(v) && player(v).alive))) {
      p.voted = v; G.meeting.votes[p.id] = v; emitAll({ e: 'voted', id: p.id }); maybeEndVote();
    }
    return;
  }
  if (G.phase !== 'play') return;
  if (a === 'task') {
    const t = p.tasks.find((x) => x.tid === v && !x.done), spot = G.map.tasks[v];
    if (!t || p.imp || Math.hypot(spot.x - p.x, spot.y - p.y) > K.USE_R + 1) return;
    t.done = true; G.taskDone++; emitTo(p, { e: 'taskok', tid: v, done: G.taskDone }); checkWin(); return;
  }
  if (!p.alive) return;
  if (a === 'kill' && p.imp && p.killCd <= 0 && !p.inVent) {
    const vic = G.players.filter((o) => o.alive && !o.imp && Math.hypot(o.x - p.x, o.y - p.y) <= K.KILL_R && los(p.x, p.y, o.x, o.y))
      .sort((x, y) => Math.hypot(x.x - p.x, x.y - p.y) - Math.hypot(y.x - p.x, y.y - p.y))[0];
    if (!vic) return;
    // anyone (bots) who could see it happen remembers
    for (const o of G.players) if (o.bot && o.alive && !o.imp && o !== vic && sees(o, p.x, p.y)) o.bot.witness[p.id] = true;
    G.log.push('kill'); vic.alive = false; G.bodies.push({ pid: vic.id, x: vic.x, y: vic.y, color: vic.color });
    p.x = vic.x; p.y = vic.y; p.killCd = K.KILL_CD;
    emitTo(vic, { e: 'killed', by: p.id }); emitTo(p, { e: 'tp', x: p.x, y: p.y, kill: true });
    checkWin(); return;
  }
  if (a === 'report') {
    const body = G.bodies.find((bd) => Math.hypot(bd.x - p.x, bd.y - p.y) <= K.REPORT_R && los(p.x, p.y, bd.x, bd.y));
    if (body) startMeeting(p, body); return;
  }
  if (a === 'vent' && p.imp) {
    if (p.inVent) { const cur = G.map.vents[p.ventId], grp = G.map.vents.filter((x) => x.group === cur.group), nx = grp[(grp.indexOf(cur) + 1) % grp.length]; p.ventId = nx.id; p.x = nx.x; p.y = nx.y; emitTo(p, { e: 'tp', x: p.x, y: p.y }); emitAll({ e: 'vent', x: cur.x, y: cur.y }); return; }
    const vent = G.map.vents.find((x) => Math.hypot(x.x - p.x, x.y - p.y) < K.USE_R);
    if (vent) { p.inVent = true; p.ventId = vent.id; p.x = vent.x; p.y = vent.y; p.moving = false; emitTo(p, { e: 'tp', x: p.x, y: p.y }); emitAll({ e: 'vent', x: vent.x, y: vent.y }); }
    return;
  }
  if (a === 'sab' && p.imp && p.sabCd <= 0 && !G.lightsOut) { G.lightsOut = true; G.lightsT = K.SAB_T; G.players.filter((o) => o.imp).forEach((o) => { o.sabCd = K.SAB_CD; }); emitAll({ e: 'lights', on: false }); return; }
  if (a === 'use') {
    if (p.inVent) { const vt = G.map.vents[p.ventId]; p.inVent = false; p.x = vt.x; p.y = vt.y + 0.05; emitAll({ e: 'vent', x: vt.x, y: vt.y }); return; }
    const L = G.map.lights;
    if (G.lightsOut && Math.hypot(L.x - p.x, L.y - p.y) < K.USE_R + 0.3) { G.lightsOut = false; emitAll({ e: 'lights', on: true }); return; }
    const B = G.map.button;
    if (Math.hypot(B.x - p.x, B.y - p.y) < K.BUTTON_R && p.emLeft > 0 && !G.lightsOut) { p.emLeft--; startMeeting(p, null); }
  }
}
function startMeeting(caller, body) {
  G.phase = 'meeting'; G.phaseT = K.MEET;
  const victim = body ? player(body.pid) : null;
  G.meeting = { caller: caller.id, body: body ? { x: body.x, y: body.y, pid: body.pid } : null, votes: {}, t: K.MEET };
  for (const p of G.players) { p.voted = null; p.inVent = false; p.moving = false; if (p.bot) { p.bot.think = 1 + Math.random() * 4; p.bot.said = 0; p.bot.voteAt = K.MEET - (8 + Math.random() * 30); } }
  G.chat = [];
  emitAll({ e: 'meeting', caller: caller.id, body: !!body, victim: victim ? victim.id : null, dead: G.players.filter((p) => !p.alive).map((p) => p.id) });
}
function maybeEndVote() { if (G.players.every((p) => !p.alive || p.voted !== null)) G.phaseT = Math.min(G.phaseT, 2.5); }
function tallyVotes() {
  const M = G.meeting, counts = {};
  for (const v of Object.values(M.votes)) counts[v] = (counts[v] || 0) + 1;
  const ranked = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  let out = null;
  if (ranked.length && ranked[0][0] !== 'skip' && (!ranked[1] || ranked[1][1] < ranked[0][1])) out = player(+ranked[0][0]);
  if (out) out.alive = false;
  G.log.push(out ? (out.imp ? 'eject-odd' : 'eject-crew') : 'skip');
  G.phase = 'eject'; G.phaseT = K.EJECT;
  emitAll({ e: 'result', votes: M.votes, out: out ? out.id : null, wasImp: out ? out.imp : false, left: impsAlive() });
}
function afterEject() {
  G.bodies = []; G.meeting = null; G.lightsOut = false;
  const n = G.players.length;
  G.players.forEach((p, i) => {
    const a = (i / n) * Math.PI * 2; p.x = G.map.spawn.x + Math.cos(a) * 1.8; p.y = G.map.spawn.y + Math.sin(a) * 1.4;
    if (p.imp) p.killCd = K.KILL_CD; if (p.bot) { p.bot.mode = 'idle'; p.bot.witness = {}; p.bot.mem = {}; }
    emitTo(p, { e: 'tp', x: p.x, y: p.y });
  });
  G.phase = 'play';
  checkWin();
}
function checkWin() {
  if (!G || G.winner) return;
  let w = null;
  if (impsAlive() === 0) w = 'crew'; else if (impsAlive() >= crewAlive()) w = 'imp'; else if (G.taskDone >= G.taskTotal) w = 'crew';
  if (!w) return;
  G.winner = w; G.phase = 'over';
  emitAll({ e: 'over', winner: w, imps: G.players.filter((p) => p.imp).map((p) => p.id) });
}
function chat(p, text) {
  if (!G || G.phase !== 'meeting' || !p.alive) return;
  text = String(text).slice(0, 80); if (!text.trim()) return;
  emitAll({ e: 'chat', from: p.id, text });
}
function tick(dt) {
  G.t += dt;
  if (G.phase === 'reveal') { G.phaseT -= dt; if (G.phaseT <= 0) G.phase = 'play'; return; }
  if (G.phase === 'play') {
    for (const p of G.players) {
      if (p.imp && p.alive && !p.inVent) p.killCd = Math.max(0, p.killCd - dt);
      if (p.imp) p.sabCd = Math.max(0, p.sabCd - dt);
      if (p.bot) botTick(p, dt);
    }
    if (G.lightsOut) { G.lightsT -= dt; if (G.lightsT <= 0) { G.lightsOut = false; emitAll({ e: 'lights', on: true }); } }
    return;
  }
  if (G.phase === 'meeting') {
    G.phaseT -= dt; G.meeting.t = G.phaseT;
    for (const p of G.players) if (p.bot) botMeeting(p, dt);
    if (G.phaseT <= 0) tallyVotes();
    return;
  }
  if (G.phase === 'eject') { G.phaseT -= dt; if (G.phaseT <= 0) afterEject(); }
}

/* ---------------- events: the host tells each player what they should know ---------------- */
function emitTo(p, ev) {
  if (!p) return;
  if (p.id === NET.myId && me && G) onEvent(ev);
  const peer = NET.peers.find((e) => e.id === p.id); if (peer) peer.peer.send({ t: 'ev', ev });
}
function emitAll(ev) { if (me) onEvent(ev); for (const e of NET.peers) e.peer.send({ t: 'ev', ev }); }

/* ---------------- what this screen does with events ---------------- */
let alertT = 0;
function flash(text, s = 2.5) { $('alert').textContent = text; $('alert').hidden = false; alertT = s; }
function onEvent(ev) {
  switch (ev.e) {
    case 'taskok': { const t = me.tasks.find((x) => x.tid === ev.tid); if (t) t.done = true; G.taskDone = ev.done; sfx.task(); break; }
    case 'killed': me.alive = false; sfx.kill(); closeTask(); showBanner('YOU WERE TAKEN OUT', `${player(ev.by)?.name || 'Someone'} got you. You're a ghost now: finish your tasks to help the crew.`, [ev.by], 3.2); break;
    case 'tp': me.x = ev.x; me.y = ev.y; if (ev.kill) sfx.kill(); break;
    case 'vent': if (me && sees(me, ev.x, ev.y)) sfx.vent(); break;
    case 'lights': if (!ev.on) { sfx.lights(); if (!me.imp) flash('The lights are out! Fix them at the panel.', 4); } else flash('Lights fixed', 1.5); G.lightsOut = !ev.on; break;
    case 'meeting': sfx.alarm(); closeTask(); G.phase = 'meeting'; G.chat = []; G.phaseT = K.MEET;
      for (const p of G.players) { if (p !== me || auth()) p.voted = auth() ? p.voted : null; if (ev.dead.includes(p.id)) p.alive = false; }
      if (!auth()) me.voted = null;
      openMeeting(ev); break;
    case 'voted': { const p = player(ev.id); if (p) p.voted = p.voted ?? 'x'; sfx.vote(); renderVotes(); break; }
    case 'chat': G.chat.push(ev); renderChat(); tone(900, 0.03, 'sine', 0.03); break;
    case 'result': closeMeeting(); showResult(ev); break;
    case 'over': endScreen(ev); break;
  }
}

/* ---------------- drawing ---------------- */
const cv = $('view'), ctx = cv.getContext('2d');
let VW = 0, VH = 0, DPR = 1, TS = 40;
function resize() { DPR = Math.min(2, window.devicePixelRatio || 1); VW = innerWidth; VH = innerHeight; cv.width = VW * DPR; cv.height = VH * DPR; TS = Math.max(26, Math.min(64, Math.min(VW, VH) / 15)); }
addEventListener('resize', resize); resize();
const PX = 32; // pixels per tile on the pre-drawn map
let mapCv = null, miniCv = null;
function shade(hex, k) { const n = parseInt(hex.slice(1), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255; r = Math.max(0, Math.min(255, r * k)); g = Math.max(0, Math.min(255, g * k)); b = Math.max(0, Math.min(255, b * k)); return `rgb(${r | 0},${g | 0},${b | 0})`; }
function prerenderMap() {
  const m = G.map, th = m.theme; mapCv = document.createElement('canvas'); mapCv.width = m.W * PX; mapCv.height = m.H * PX;
  const c = mapCv.getContext('2d'); c.fillStyle = th.bg; c.fillRect(0, 0, mapCv.width, mapCv.height);
  const fl = (i, j) => i >= 0 && j >= 0 && i < m.W && j < m.H && m.grid[j * m.W + i];
  for (let j = 0; j < m.H; j++) for (let i = 0; i < m.W; i++) {
    if (fl(i, j)) {
      const room = m.roomAt[j * m.W + i] >= 0;
      c.fillStyle = room ? ((i + j) % 2 ? th.floor : th.floor2) : shade(th.floor2, 0.82); c.fillRect(i * PX, j * PX, PX, PX);
      if(ArcQuality.q){
        const x=i*PX,y=j*PX;
        StudioArt.polished(c,x+1,y+1,PX-2,PX-2);
        c.fillStyle='#02131966';c.fillRect(x+2,y+PX-3,PX-4,1);
        if(!fl(i,j-1)){c.fillStyle='#09112963';c.fillRect(x,y,PX,6);c.fillStyle='#9dfcff';c.fillRect(x+PX*.25,y,PX*.5,1.5)}
        if(ArcQuality.q>=2)for(const dx of [3,PX-5])for(const dy of [3,PX-5]){c.fillStyle='#04132295';c.fillRect(x+dx,y+dy,2,2);c.fillStyle='#d6ffff78';c.fillRect(x+dx,y+dy+1,2,1)}
        if(ArcQuality.q>2&&((i*7+j*5)%5===2))for(let v=0;v<ArcQuality.q;v++){c.fillStyle='#080f2355';c.fillRect(x+PX*.21,y+PX*.33+v*3,PX*.59,1.3)}
      }
      c.strokeStyle = th.line; c.globalAlpha = 0.25; c.strokeRect(i * PX + 0.5, j * PX + 0.5, PX - 1, PX - 1); c.globalAlpha = 1;
    } else {
      let near = false; for (let b = -1; b <= 1 && !near; b++) for (let a = -1; a <= 1; a++) if (fl(i + a, j + b)) { near = true; break; }
      if (!near) continue;
      c.fillStyle = th.wall; c.fillRect(i * PX, j * PX, PX, PX);
      if (fl(i, j + 1)) { c.fillStyle = th.wallTop; c.fillRect(i * PX, j * PX + PX * 0.35, PX, PX * 0.65); c.fillStyle = shade(th.wallTop, 1.25); c.fillRect(i * PX, j * PX + PX * 0.35, PX, 3); }
    }
  }
  for (const pr of m.props) drawProp(c, pr, th);
  for (const v of m.vents) { const x = v.x * PX, y = v.y * PX; c.fillStyle = '#1b1f26'; c.fillRect(x - 13, y - 9, 26, 18); c.strokeStyle = '#6b7380'; c.lineWidth = 2; c.strokeRect(x - 13, y - 9, 26, 18); for (let k = -8; k <= 8; k += 5) { c.beginPath(); c.moveTo(x + k, y - 7); c.lineTo(x + k, y + 7); c.stroke(); } }
  for (const t of m.tasks) { const x = t.x * PX, y = t.y * PX; c.fillStyle = shade(th.wall, 1.6); c.fillRect(x - 12, y - 14, 24, 22); c.fillStyle = th.accent; c.globalAlpha = 0.85; c.fillRect(x - 8, y - 10, 16, 9); c.globalAlpha = 1; c.fillStyle = '#111'; c.fillRect(x - 8, y + 2, 16, 3); }
  const L = m.lights; c.fillStyle = '#2a2d33'; c.fillRect(L.x * PX - 14, L.y * PX - 16, 28, 28); c.fillStyle = '#ffd400'; c.beginPath(); c.moveTo(L.x * PX + 2, L.y * PX - 12); c.lineTo(L.x * PX - 6, L.y * PX + 1); c.lineTo(L.x * PX, L.y * PX + 1); c.lineTo(L.x * PX - 3, L.y * PX + 10); c.lineTo(L.x * PX + 7, L.y * PX - 3); c.lineTo(L.x * PX + 1, L.y * PX - 3); c.closePath(); c.fill();
  const B = m.button; c.fillStyle = shade(th.wall, 1.4); c.beginPath(); c.ellipse(B.x * PX, B.y * PX, 44, 32, 0, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#7a0d0d'; c.beginPath(); c.arc(B.x * PX, B.y * PX + 3, 15, 0, Math.PI * 2); c.fill(); c.fillStyle = '#e8312f'; c.beginPath(); c.arc(B.x * PX, B.y * PX, 13, 0, Math.PI * 2); c.fill();
  c.font = 'bold 13px system-ui'; c.textAlign = 'center'; c.fillStyle = 'rgba(255,255,255,.35)';
  for (const r of m.rooms) c.fillText(r.name.toUpperCase(), r.cx * PX, (r.y + 0.9) * PX);
  // minimap
  miniCv = document.createElement('canvas'); miniCv.width = m.W * 4; miniCv.height = m.H * 4; const mc = miniCv.getContext('2d');
  for (let j = 0; j < m.H; j++) for (let i = 0; i < m.W; i++) if (fl(i, j)) { mc.fillStyle = m.roomAt[j * m.W + i] >= 0 ? th.floor : shade(th.floor2, 0.8); mc.fillRect(i * 4, j * 4, 4, 4); }
}
function drawProp(c, pr, th) {
  const x = pr.x * PX, y = pr.y * PX, r = pr.r;
  c.save(); c.translate(x, y);
  switch (pr.type) {
    case 'crate': case 'box': c.fillStyle = pr.type === 'box' ? '#9b7d45' : '#7a5a34'; c.fillRect(-12, -12, 24, 24); c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = 2; c.strokeRect(-12, -12, 24, 24); c.beginPath(); c.moveTo(-12, -12); c.lineTo(12, 12); c.stroke(); break;
    case 'barrel': case 'tank': c.fillStyle = pr.type === 'tank' ? '#3e7f8c' : '#6b2f2f'; c.beginPath(); c.arc(0, 0, 12, 0, Math.PI * 2); c.fill(); c.strokeStyle = 'rgba(255,255,255,.25)'; c.beginPath(); c.arc(0, 0, 8, 0, Math.PI * 2); c.stroke(); break;
    case 'kelp': c.strokeStyle = '#2f8f5a'; c.lineWidth = 4; for (let k = -1; k <= 1; k++) { c.beginPath(); c.moveTo(k * 6, 12); c.quadraticCurveTo(k * 6 + 8 * (r - 0.5), -2, k * 6 - 4, -16); c.stroke(); } break;
    case 'porthole': c.fillStyle = '#7f8c93'; c.beginPath(); c.arc(0, 0, 13, 0, Math.PI * 2); c.fill(); c.fillStyle = '#0a3550'; c.beginPath(); c.arc(0, 0, 9, 0, Math.PI * 2); c.fill(); c.fillStyle = 'rgba(120,220,255,.35)'; c.beginPath(); c.arc(-3, -3, 3, 0, Math.PI * 2); c.fill(); break;
    case 'pipe': c.fillStyle = '#6a7880'; c.fillRect(-18, -5, 36, 10); c.fillStyle = '#4b575e'; c.fillRect(-6, -7, 6, 14); break;
    case 'candle': c.fillStyle = '#efe4c8'; c.fillRect(-3, -6, 6, 14); c.fillStyle = 'rgba(255,190,80,.35)'; c.beginPath(); c.arc(0, -9, 9, 0, Math.PI * 2); c.fill(); c.fillStyle = '#ffcf4a'; c.beginPath(); c.arc(0, -9, 3, 0, Math.PI * 2); c.fill(); break;
    case 'rug': c.fillStyle = '#7d2230'; c.fillRect(-28, -18, 56, 36); c.strokeStyle = '#d8a54a'; c.lineWidth = 2; c.strokeRect(-24, -14, 48, 28); break;
    case 'chair': c.fillStyle = shade(th.wallTop, 1.1); c.fillRect(-9, -9, 18, 18); c.fillStyle = shade(th.wallTop, 0.7); c.fillRect(-9, -13, 18, 5); break;
    case 'painting': c.fillStyle = '#c9a24a'; c.fillRect(-14, -11, 28, 22); c.fillStyle = '#334'; c.fillRect(-10, -7, 20, 14); c.fillStyle = '#d8c3a0'; c.beginPath(); c.arc(0, -1, 4, 0, Math.PI * 2); c.fill(); break;
    case 'clock': c.fillStyle = '#4a2c1f'; c.fillRect(-8, -16, 16, 32); c.fillStyle = '#e8dcc0'; c.beginPath(); c.arc(0, -7, 6, 0, Math.PI * 2); c.fill(); break;
    case 'puddle': c.fillStyle = 'rgba(80,90,60,.45)'; c.beginPath(); c.ellipse(0, 0, 20, 11, r, 0, Math.PI * 2); c.fill(); break;
    case 'stain': c.fillStyle = 'rgba(90,70,20,.35)'; c.beginPath(); c.ellipse(0, 0, 14, 9, r * 3, 0, Math.PI * 2); c.fill(); break;
    case 'lamp': c.fillStyle = 'rgba(255,250,200,.25)'; c.beginPath(); c.arc(0, 0, 16, 0, Math.PI * 2); c.fill(); c.fillStyle = '#fffbe0'; c.fillRect(-10, -3, 20, 6); break;
    case 'gear': c.fillStyle = '#7d8590'; c.beginPath(); for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2, rr = k % 2 ? 14 : 10; c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } c.closePath(); c.fill(); c.fillStyle = th.floor; c.beginPath(); c.arc(0, 0, 4, 0, Math.PI * 2); c.fill(); break;
    case 'conveyor': c.fillStyle = '#2b2f35'; c.fillRect(-30, -9, 60, 18); c.strokeStyle = '#555c66'; c.lineWidth = 2; for (let k = -26; k < 30; k += 8) { c.beginPath(); c.moveTo(k, -9); c.lineTo(k + 4, 9); c.stroke(); } break;
    case 'hazard': for (let k = 0; k < 6; k++) { c.fillStyle = k % 2 ? '#1d1d1d' : '#f2b705'; c.fillRect(-24 + k * 8, -5, 8, 10); } break;
  }
  c.restore();
}
/* ---------------- the players: little robots drawn in layers (legs, far arm, body, head, near arm) ---------------- */
function rr(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }
function drawBlob(c, x, y, s, col, o = {}) {
  const hex = COLORS[col][1], dark = shade(hex, 0.6), light = shade(hex, 1.3), ink = 'rgba(14,16,22,.9)', metal = '#8d96a3', metalD = '#5a626e';
  const lw = Math.max(1.2, s * 0.028), d = o.dir || 1, t = performance.now() / 1000;
  c.save(); c.translate(x, y); c.globalAlpha = o.alpha ?? 1; c.lineJoin = 'round'; c.lineCap = 'round';
  const fillOut = (fill) => { c.fillStyle = fill; c.fill(); c.strokeStyle = ink; c.lineWidth = lw; c.stroke(); };
  const bodyGrad = (x0, y0, x1, y1) => { const g = c.createLinearGradient(x0 * s, y0 * s, x1 * s, y1 * s); g.addColorStop(0, light); g.addColorStop(0.45, hex); g.addColorStop(1, dark); return g; };
  const screen = (x0, y0, w, h, eyes) => { // dark glass face with glowing eyes
    rr(c, x0 * s, y0 * s, w * s, h * s, 0.08 * s); fillOut('#101820');
    c.save(); c.clip();
    c.fillStyle = 'rgba(90,220,255,.07)'; for (let k = 0; k < 6; k++) c.fillRect(x0 * s, (y0 + (k + 0.5) * h / 6) * s, w * s, Math.max(1, s * 0.012)); // scan lines
    if(ArcQuality.q>0){
      StudioArt.pool(c,(x0+w*.64)*s,(y0+h*.19)*s,w*s,h*s,'#51cbff92');
      c.fillStyle='#ddffff30';c.fillRect((x0+(.45+.35*Math.sin(t*1.2))*w)*s,y0*s,s*.024,s*h)
    }
    eyes(); c.fillStyle = 'rgba(255,255,255,.16)'; c.beginPath(); c.moveTo(x0 * s, y0 * s); c.lineTo((x0 + w * 0.45) * s, y0 * s); c.lineTo((x0 + w * 0.2) * s, (y0 + h) * s); c.lineTo(x0 * s, (y0 + h) * s); c.fill(); // glare
    c.restore();
  };
  const bolt = (bx, by, r = 0.022) => { c.fillStyle = metal; c.beginPath(); c.arc(bx * s, by * s, r * s, 0, 7); c.fill(); c.fillStyle = 'rgba(255,255,255,.5)'; c.beginPath(); c.arc((bx - r * 0.3) * s, (by - r * 0.3) * s, r * 0.4 * s, 0, 7); c.fill(); };

  if (o.dead) { // knocked apart: the body on its side, the head rolled off with X eyes, a loose bolt
    c.save(); c.rotate(-0.12);
    for (const lx of [0.3, 0.42]) { rr(c, lx * s, 0.12 * s, 0.16 * s, 0.07 * s, 0.03 * s); fillOut(metalD); }
    rr(c, -0.3 * s, 0.02 * s, 0.6 * s, 0.3 * s, 0.09 * s); fillOut(bodyGrad(0, 0.02, 0, 0.32));
    rr(c, -0.16 * s, 0.08 * s, 0.32 * s, 0.17 * s, 0.04 * s); fillOut(shade(hex, 1.12));
    c.fillStyle = '#ff4a3a'; c.beginPath(); c.arc(-0.06 * s, 0.165 * s, 0.03 * s, 0, 7); c.fill();
    c.restore();
    c.save(); c.translate(-0.4 * s, -0.08 * s); c.rotate(-0.5);
    rr(c, -0.24 * s, -0.17 * s, 0.48 * s, 0.34 * s, 0.1 * s); fillOut(bodyGrad(0, -0.17, 0, 0.17));
    screen(-0.18, -0.11, 0.36, 0.22, () => { c.strokeStyle = '#ff5a4a'; c.lineWidth = Math.max(1.5, s * 0.03); for (const ex of [-0.08, 0.08]) { c.beginPath(); c.moveTo((ex - 0.035) * s, -0.035 * s); c.lineTo((ex + 0.035) * s, 0.035 * s); c.moveTo((ex + 0.035) * s, -0.035 * s); c.lineTo((ex - 0.035) * s, 0.035 * s); c.stroke(); } });
    c.restore();
    c.strokeStyle = metal; c.lineWidth = lw; c.beginPath(); for (let k = 0; k < 4; k++) { c.moveTo(0.36 * s, (-0.08 + k * 0.035) * s); c.lineTo(0.46 * s, (-0.06 + k * 0.035) * s); } c.stroke(); // a sprung coil
    bolt(0.1, -0.12, 0.03);
    c.restore(); return;
  }

  const walk = o.moving ? o.walk : 0, sw = o.moving ? Math.sin(walk) : 0, bob = o.moving ? Math.abs(Math.cos(walk)) * s * 0.035 : Math.sin(t * 2 + col) * s * 0.008;
  // legs and feet
  if (!o.ghost) for (const side of [-1, 1]) {
    const k = side * sw, fx = side * 0.12 + k * 0.07, lift = Math.max(0, -k) * 0.05;
    c.strokeStyle = ink; c.lineWidth = s * 0.085; c.beginPath(); c.moveTo(side * 0.11 * s, 0.22 * s - bob); c.lineTo(fx * s, (0.4 - lift) * s); c.stroke();
    c.strokeStyle = metalD; c.lineWidth = s * 0.05; c.stroke();
    rr(c, (fx - 0.085 + d * 0.02) * s, (0.38 - lift) * s, 0.17 * s, 0.085 * s, 0.04 * s); fillOut(dark);
  }
  c.translate(0, -bob);
  const arm = (side, near) => { // shoulder joint, arm, a little clamp hand
    const swing = -side * sw * 0.09 * (near ? 1 : 0.8), hx = side * 0.34 + swing * d * 0.4, hy = 0.19 + Math.abs(swing) * 0.3;
    c.strokeStyle = ink; c.lineWidth = s * 0.075; c.beginPath(); c.moveTo(side * 0.25 * s, -0.02 * s); c.quadraticCurveTo(side * 0.36 * s, 0.05 * s, hx * s, hy * s); c.stroke();
    c.strokeStyle = near ? metal : metalD; c.lineWidth = s * 0.042; c.stroke();
    c.fillStyle = near ? metal : metalD; c.strokeStyle = ink; c.lineWidth = lw; c.beginPath(); c.arc(hx * s, (hy + 0.02) * s, 0.045 * s, 0.2 * Math.PI, 1.8 * Math.PI); c.fill(); c.stroke();
    c.beginPath(); c.arc(side * 0.25 * s, -0.02 * s, 0.055 * s, 0, 7); fillOut(near ? hex : dark);
  };
  if (!o.ghost) arm(-d, false);
  // body
  if (o.ghost) { c.beginPath(); c.moveTo(-0.26 * s, -0.1 * s); c.lineTo(0.26 * s, -0.1 * s); c.lineTo(0.26 * s, 0.3 * s); for (let k = 1; k <= 6; k++) c.lineTo((0.26 - (k / 6) * 0.52) * s, (0.3 + (k % 2 ? 0.07 : 0) + Math.sin(t * 4 + k) * 0.02) * s); c.closePath(); fillOut(bodyGrad(-0.26, -0.1, 0.26, 0.3)); }
  else { rr(c, -0.26 * s, -0.11 * s, 0.52 * s, 0.37 * s, 0.1 * s); fillOut(bodyGrad(-0.26, -0.11, 0.26, 0.26)); }
  rr(c, (-0.15 + d * 0.025) * s, -0.04 * s, 0.3 * s, 0.2 * s, 0.045 * s); fillOut(shade(hex, 1.12)); // chest panel
  const lit = 0.5 + 0.5 * Math.sin(t * 3 + col);
  c.fillStyle = `rgba(110,255,170,${0.45 + lit * 0.55})`; c.beginPath(); c.arc((-0.07 + d * 0.025) * s, 0.02 * s, 0.028 * s, 0, 7); c.fill();
  c.fillStyle = '#ffd34d'; c.beginPath(); c.arc((0 + d * 0.025) * s, 0.02 * s, 0.022 * s, 0, 7); c.fill();
  c.fillStyle = 'rgba(14,16,22,.55)'; for (let k = 0; k < 3; k++) c.fillRect((-0.09 + d * 0.025) * s, (0.07 + k * 0.03) * s, 0.18 * s, Math.max(1, 0.012 * s)); // vent slots
  bolt(-0.2, -0.05); bolt(0.2, -0.05); bolt(-0.2, 0.2); bolt(0.2, 0.2);
  // neck and head
  rr(c, -0.07 * s, -0.17 * s, 0.14 * s, 0.08 * s, 0.02 * s); fillOut(metalD);
  for (const side of [-1, 1]) { c.beginPath(); c.arc(side * 0.35 * s, -0.37 * s, 0.06 * s, 0, 7); fillOut(dark); bolt(side * 0.35, -0.37, 0.025); } // ear discs
  rr(c, -0.34 * s, -0.62 * s, 0.68 * s, 0.48 * s, 0.14 * s); fillOut(bodyGrad(-0.34, -0.62, 0.34, -0.14));
  c.fillStyle = 'rgba(255,255,255,.28)'; rr(c, -0.26 * s, -0.6 * s, 0.34 * s, 0.05 * s, 0.025 * s); c.fill(); // top shine
  const blink = ((t * 0.7 + col * 0.37) % 4) < 0.12, fx = d * 0.035;
  screen(-0.27 + fx, -0.54, 0.54, 0.32, () => {
    c.shadowColor = '#5ff2ff'; c.shadowBlur = s * 0.12; c.fillStyle = o.ghost ? '#c9f4ff' : '#6ff3ff';
    for (const ex of [-0.1, 0.1]) { const ecx = (ex + fx + d * 0.04) * s, ecy = -0.38 * s; if (blink) c.fillRect(ecx - 0.05 * s, ecy, 0.1 * s, Math.max(1.5, 0.02 * s)); else { rr(c, ecx - 0.04 * s, ecy - 0.065 * s, 0.08 * s, 0.13 * s, 0.04 * s); c.fill(); } }
    c.shadowBlur = 0;
    if (o.moving) { c.fillStyle = '#6ff3ff'; rr(c, (-0.04 + fx + d * 0.04) * s, -0.28 * s, 0.08 * s, 0.018 * s, 0.01 * s); c.fill(); }
  });
  if (!o.ghost) arm(d, true);
  // antenna (unless the map gives a hat)
  const hat = o.hat;
  if (hat !== 'antenna' && hat !== 'tophat' && hat !== 'hardhat') {
    const wob = Math.sin(t * 5 + col) * (o.moving ? 0.03 : 0.01);
    c.strokeStyle = ink; c.lineWidth = s * 0.04; c.beginPath(); c.moveTo(0.1 * s, -0.6 * s); c.quadraticCurveTo(0.12 * s, -0.72 * s, (0.14 + wob) * s, -0.79 * s); c.stroke();
    c.strokeStyle = metal; c.lineWidth = s * 0.02; c.stroke();
    c.shadowColor = hex; c.shadowBlur = s * 0.15; c.beginPath(); c.arc((0.14 + wob) * s, -0.8 * s, 0.045 * s, 0, 7); fillOut(light); c.shadowBlur = 0;
  }
  // the map's hat, sitting on top of the head
  c.translate(0, -0.165 * s);
  if (hat === 'tophat') { c.fillStyle = '#16161a'; c.fillRect(-0.3 * s, -0.47 * s, 0.6 * s, 0.07 * s); c.fillRect(-0.18 * s, -0.78 * s, 0.36 * s, 0.33 * s); c.fillStyle = '#7a1f2b'; c.fillRect(-0.18 * s, -0.55 * s, 0.36 * s, 0.06 * s); }
  else if (hat === 'hardhat') { c.fillStyle = '#f2c31b'; c.beginPath(); c.arc(0, -0.36 * s, 0.3 * s, Math.PI, 0); c.fill(); c.fillRect(-0.36 * s, -0.38 * s, 0.72 * s, 0.06 * s); c.fillStyle = '#fffbd0'; c.beginPath(); c.arc(0, -0.5 * s, 0.07 * s, 0, Math.PI * 2); c.fill(); }
  else if (hat === 'antenna') { c.strokeStyle = '#888'; c.lineWidth = Math.max(1.5, 0.04 * s); c.beginPath(); c.moveTo(0, -0.42 * s); c.lineTo(0.06 * s, -0.7 * s); c.stroke(); c.fillStyle = '#ff5a3c'; c.beginPath(); c.arc(0.06 * s, -0.72 * s, 0.07 * s, 0, Math.PI * 2); c.fill(); }
  else if (hat === 'bowl') { c.translate(0, 0.18 * s); c.strokeStyle = 'rgba(200,240,255,.7)'; c.lineWidth = Math.max(1.5, 0.04 * s); c.fillStyle = 'rgba(160,220,255,.18)'; c.beginPath(); c.arc(0, -0.3 * s, 0.5 * s, 0, Math.PI * 2); c.fill(); c.stroke(); c.fillStyle = 'rgba(255,255,255,.55)'; c.beginPath(); c.ellipse(-0.25 * s, -0.55 * s, 0.08 * s, 0.04 * s, -0.6, 0, Math.PI * 2); c.fill(); }
  c.restore();
}
function blobIcon(col, size = 34, dead = false) { const c = document.createElement('canvas'); c.width = c.height = size; drawBlob(c.getContext('2d'), size / 2, size * (dead ? 0.55 : 0.6), size * (dead ? 0.8 : 0.7), col, { dead, hat: G ? G.map.hat : null }); return c; }

let visPoly = [];
function computeVision(p) {
  const R = visR(p), out = [], n = 220;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2, dx = Math.cos(a), dy = Math.sin(a); let d = 0.3;
    while (d < R && isFloor(G.map, p.x + dx * d, p.y + dy * d)) d += 0.08;
    out.push([p.x + dx * Math.min(R, d + 0.35), p.y + dy * Math.min(R, d + 0.35)]);
  }
  return out;
}
const darkCv = document.createElement('canvas');
function render() {
  const c = ctx; c.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (!G || !me || !mapCv) { c.fillStyle = '#05070a'; c.fillRect(0, 0, VW, VH); return; }
  const m = G.map, s = TS, camX = me.x - VW / 2 / s, camY = me.y - VH / 2 / s, sc = s / PX;
  c.fillStyle = m.theme.bg; c.fillRect(0, 0, VW, VH);
  c.drawImage(mapCv, camX * PX, camY * PX, VW / sc, VH / sc, 0, 0, VW, VH);
  const toS = (x, y) => [(x - camX) * s, (y - camY) * s];
  if(ArcQuality.q>1){
   const t=performance.now()*.001;
   for(let j=Math.max(0,Math.floor(camY));j<Math.min(m.H,camY+VH/s);j++)for(let i=Math.max(0,Math.floor(camX));i<Math.min(m.W,camX+VW/s);i++){
    if(m.grid[j*m.W+i]&&!m.grid[(j-1)*m.W+i]&&i%3===0){
      let [x,y]=toS(i+.5,j);StudioArt.pool(c,x,y,s*1.54,s*.92,'#6cf4ff38');
      if(ArcQuality.q===4)StudioArt.pool(c,x,y+Math.sin(t+i)*4,s*.67,s*.33,'#bffeff58');
    }
   }
  }
  // my tasks glow
  const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 300);
  if (!me.imp) for (const t of me.tasks) if (!t.done) { const sp = m.tasks[t.tid], [x, y] = toS(sp.x, sp.y); c.strokeStyle = `rgba(255,214,51,${0.5 + pulse * 0.5})`; c.lineWidth = 3; c.strokeRect(x - s * 0.45, y - s * 0.5, s * 0.9, s * 0.8); }
  if (G.lightsOut) { const [x, y] = toS(m.lights.x, m.lights.y); c.strokeStyle = `rgba(255,80,60,${0.5 + pulse * 0.5})`; c.lineWidth = 3; c.strokeRect(x - s * 0.5, y - s * 0.55, s, s * 0.9); }
  // bodies and players, back to front
  const things = [];
  for (const b of G.bodies) things.push({ y: b.y - 0.2, draw: () => { const [x, y] = toS(b.x, b.y); drawBlob(c, x, y, s, b.color, { dead: true }); } });
  for (const p of G.players) {
    if (p !== me && (p.inVent || (!p.alive && me.alive))) continue;
    const vis = p === me || sees(me, p.x, p.y);
    if (!vis) continue;
    things.push({ y: p.y, draw: () => {
      const [x, y] = toS(p.x, p.y);
      if (p === me && me.inVent) { c.fillStyle = 'rgba(0,0,0,.45)'; c.beginPath(); c.arc(x, y, s * 0.4, 0, Math.PI * 2); c.fill(); return; }
      c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.ellipse(x, y + s * 0.45, s * 0.38, s * 0.12, 0, 0, Math.PI * 2); c.fill();
      drawBlob(c, x, y, s, p.color, { dir: p.dir, moving: p.moving, walk: p.walk, hat: m.hat, ghost: !p.alive, alpha: p.alive ? 1 : 0.5 });
      c.font = `700 ${Math.max(11, s * 0.3)}px system-ui`; c.textAlign = 'center'; c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,.7)';
      c.fillStyle = me.imp && p.imp ? '#ff5a5a' : '#fff'; c.strokeText(p.name, x, y - s * 0.95); c.fillText(p.name, x, y - s * 0.95);
    } });
  }
  things.sort((a, b) => a.y - b.y).forEach((t) => t.draw());
  // darkness: everything outside what I can see
  if (me.alive) {
    if (darkCv.width !== cv.width || darkCv.height !== cv.height) { darkCv.width = cv.width; darkCv.height = cv.height; }
    const d = darkCv.getContext('2d'); d.setTransform(DPR, 0, 0, DPR, 0, 0); d.globalCompositeOperation = 'source-over'; d.clearRect(0, 0, VW, VH);
    d.fillStyle = m.theme.dark; d.globalAlpha = 0.93; d.fillRect(0, 0, VW, VH); d.globalAlpha = 1;
    d.globalCompositeOperation = 'destination-out';
    const [cx, cy] = toS(me.x, me.y), R = visR(me) * s, gr = d.createRadialGradient(cx, cy, R * 0.55, cx, cy, R);
    gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); d.fillStyle = gr;
    d.beginPath(); visPoly.forEach(([x, y], i) => { const [px, py] = toS(x, y); if (i) d.lineTo(px, py); else d.moveTo(px, py); }); d.closePath(); d.fill();
    c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(darkCv, 0, 0); c.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
}
function drawMini() {
  const mc = $('mini'), c = mc.getContext('2d'), m = G.map, k = Math.min(mc.width / (m.W * 4), mc.height / (m.H * 4));
  c.clearRect(0, 0, mc.width, mc.height); c.save(); c.scale(k, k); c.drawImage(miniCv, 0, 0);
  if (!me.imp) for (const t of me.tasks) if (!t.done) { const sp = m.tasks[t.tid]; c.fillStyle = '#ffd633'; c.fillRect(sp.x * 4 - 4, sp.y * 4 - 4, 8, 8); }
  if (G.lightsOut) { c.fillStyle = '#ff5040'; c.fillRect(m.lights.x * 4 - 5, m.lights.y * 4 - 5, 10, 10); }
  c.fillStyle = '#e8312f'; c.beginPath(); c.arc(m.button.x * 4, m.button.y * 4, 5, 0, Math.PI * 2); c.fill();
  c.fillStyle = COLORS[me.color][1]; c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.arc(me.x * 4, me.y * 4, 8, 0, Math.PI * 2); c.fill(); c.stroke();
  c.restore();
}

/* ---------------- input ---------------- */
const keys = new Set();
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  keys.add(e.code);
  if (!G || !me) return;
  if (e.code === 'Escape' && !$('task').hidden) { closeTask(); return; }
  if (G.phase !== 'play' || !$('task').hidden) return;
  if (e.code === 'KeyE' || e.code === 'Space') { e.preventDefault(); useKey(); }
  else if (e.code === 'KeyR') request('report');
  else if (e.code === 'KeyQ') request('kill');
  else if (e.code === 'KeyV') request('vent');
  else if (e.code === 'KeyX') request('sab');
  else if (e.code === 'KeyM') { $('mini').hidden = !$('mini').hidden; }
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
function inputVec() {
  let x = 0, y = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) y--; if (keys.has('KeyS') || keys.has('ArrowDown')) y++;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) x--; if (keys.has('KeyD') || keys.has('ArrowRight')) x++;
  return [x, y];
}
function request(a, v) { if (NET.role === 'guest') NET.host.send({ t: 'a', a, v }); else act(me, a, v); }
// what E does right now
function useTarget() {
  if (!G || !me || G.phase !== 'play') return null;
  if (me.inVent) return { kind: 'exit' };
  const m = G.map;
  if (me.alive && G.lightsOut && Math.hypot(m.lights.x - me.x, m.lights.y - me.y) < K.USE_R + 0.3) return { kind: 'fix' };
  if (!me.imp) for (const t of me.tasks) if (!t.done) { const sp = m.tasks[t.tid]; if (Math.hypot(sp.x - me.x, sp.y - me.y) < K.USE_R) return { kind: 'task', task: sp }; }
  if (me.alive && Math.hypot(m.button.x - me.x, m.button.y - me.y) < K.BUTTON_R) return me.emLeft > 0 && !G.lightsOut ? { kind: 'button' } : { kind: 'nobutton' };
  return null;
}
function useKey() {
  const u = useTarget(); if (!u) return;
  if (u.kind === 'task') openTask(u.task);
  else if (u.kind !== 'nobutton') { request('use'); if (u.kind === 'button' && NET.role === 'guest') me.emLeft = 0; }
}
$('bUse').onclick = useKey; $('bReport').onclick = () => request('report'); $('bKill').onclick = () => request('kill');
$('bVent').onclick = () => request('vent'); $('bSab').onclick = () => request('sab');

/* ---------------- task mini-games ---------------- */
let taskOpen = null;
function closeTask() { $('task').hidden = true; taskOpen = null; if (holdTimer) { clearInterval(holdTimer); holdTimer = 0; } }
let holdTimer = 0;
function finishTask() { const t = taskOpen; closeTask(); if (t) request('task', t.id); }
function openTask(t) {
  taskOpen = t; $('task').hidden = false; $('taskTitle').textContent = t.label; const body = $('taskBody'); body.innerHTML = '';
  if (t.kind === 'wires') {
    const cols = ['#e8433f', '#3a6df0', '#f2dc3a', '#f06bc4'], right = [...cols].sort(() => Math.random() - 0.5);
    body.innerHTML = '<div class="wires"><svg></svg><div class="col l"></div><div class="col r"></div></div><p class="small">Click a wire on the left, then the same color on the right.</p>';
    const L = body.querySelector('.l'), Rr = body.querySelector('.r'), svg = body.querySelector('svg'); let sel = null, ok = 0;
    cols.forEach((c) => { const b = document.createElement('button'); b.style.background = c; b.onclick = () => { if (b.classList.contains('ok')) return; L.querySelectorAll('button').forEach((x) => x.classList.remove('sel')); b.classList.add('sel'); sel = { c, b }; }; L.appendChild(b); });
    right.forEach((c) => { const b = document.createElement('button'); b.style.background = c; b.onclick = () => {
      if (!sel || b.classList.contains('ok')) return;
      if (sel.c !== c) { tone(160, 0.08, 'square', 0.05); return; }
      const box = body.querySelector('.wires').getBoundingClientRect(), a = sel.b.getBoundingClientRect(), z = b.getBoundingClientRect();
      svg.insertAdjacentHTML('beforeend', `<line x1="${a.right - box.left}" y1="${a.top + a.height / 2 - box.top}" x2="${z.left - box.left}" y2="${z.top + z.height / 2 - box.top}" stroke="${c}" stroke-width="8" stroke-linecap="round"/>`);
      sel.b.classList.add('ok'); b.classList.add('ok'); sel.b.classList.remove('sel'); sel = null; ok++; tone(500 + ok * 120, 0.06, 'triangle', 0.05);
      if (ok === 4) setTimeout(finishTask, 300);
    }; Rr.appendChild(b); });
  } else if (t.kind === 'code') {
    const code = String(1000 + Math.floor(Math.random() * 9000));
    body.innerHTML = `<div class="note">${code}</div><div class="screen"></div><div class="pad"></div>`;
    const scr = body.querySelector('.screen'), pad = body.querySelector('.pad'); let typed = '';
    const press = (k) => { if (k === 'C') typed = ''; else if (k === 'OK') { if (typed === code) { finishTask(); return; } typed = ''; tone(160, 0.1, 'square', 0.05); } else if (typed.length < 4) typed += k; scr.textContent = typed; tone(700, 0.03, 'square', 0.03); };
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', 'OK'].forEach((k) => { const b = document.createElement('button'); b.textContent = k; b.onclick = () => press(k); pad.appendChild(b); });
    taskOpen.keys = (e) => { if (/^Digit\d$/.test(e.code)) press(e.code.slice(5)); else if (e.code === 'Enter') press('OK'); else if (e.code === 'Backspace') press('C'); };
  } else if (t.kind === 'hold') {
    body.innerHTML = '<button class="holdBtn">HOLD</button><div class="meter"><i></i></div><p class="small">Hold the button (or E) until the scan finishes.</p>';
    const btn = body.querySelector('.holdBtn'), bar = body.querySelector('.meter i'); let prog = 0, held = false;
    const set = (h) => { held = h; };
    btn.onpointerdown = () => set(true); btn.onpointerup = btn.onpointerleave = () => set(false);
    holdTimer = setInterval(() => { if (held || keys.has('KeyE')) prog += 0.025; else prog = Math.max(0, prog - 0.01); bar.style.width = `${Math.min(100, prog * 100)}%`; if (prog >= 1) finishTask(); }, 50);
  } else {
    body.innerHTML = '<div class="align"><div class="zone"></div><div class="mark"></div></div><div class="hits">○○○</div><p class="small">Click (or press E) when the white line is inside the green zone. 3 times.</p>';
    const zone = body.querySelector('.zone'), mark = body.querySelector('.mark'), hits = body.querySelector('.hits'); let n = 0, pos = 0, dir = 1, zx = 0;
    const newZone = () => { zx = 15 + Math.random() * 55; zone.style.left = `${zx}%`; zone.style.width = '16%'; };
    newZone();
    holdTimer = setInterval(() => { pos += dir * (1.6 + n * 0.5); if (pos > 98 || pos < 0) dir = -dir; mark.style.left = `${pos}%`; }, 16);
    const hit = () => { if (pos >= zx && pos <= zx + 16) { n++; tone(600 + n * 150, 0.07, 'triangle', 0.05); hits.textContent = '●'.repeat(n) + '○'.repeat(3 - n); if (n >= 3) finishTask(); else newZone(); } else { tone(160, 0.08, 'square', 0.05); } };
    body.querySelector('.align').onclick = hit; taskOpen.keys = (e) => { if (e.code === 'KeyE' || e.code === 'Space') { e.preventDefault(); hit(); } };
  }
}
addEventListener('keydown', (e) => { if (taskOpen && taskOpen.keys && !e.repeat) taskOpen.keys(e); }, true);

/* ---------------- meetings ---------------- */
let meetEv = null;
function openMeeting(ev) {
  meetEv = ev; $('meeting').hidden = false;
  const caller = player(ev.caller);
  $('meetTitle').textContent = ev.body ? 'BODY REPORTED' : 'EMERGENCY MEETING';
  $('meetSub').textContent = ev.body ? `${caller.name} found ${player(ev.victim)?.name || 'someone'}.` : `${caller.name} pressed the button.`;
  $('chatLog').innerHTML = ''; $('chatIn').disabled = !me.alive; $('skipVote').disabled = !me.alive;
  renderVotes();
}
function closeMeeting() { $('meeting').hidden = true; meetEv = null; }
function renderVotes() {
  if (!meetEv) return;
  const g = $('voteGrid'); g.innerHTML = '';
  for (const p of G.players) {
    const d = document.createElement('div'); d.className = 'vcard' + (p.alive ? '' : ' dead') + (p === me ? ' me' : '');
    d.appendChild(blobIcon(p.color, 34, !p.alive));
    const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = p.name + (p.id === meetEv.caller ? ' 📣' : ''); d.appendChild(nm);
    if (p.voted !== null && p.alive) { const v = document.createElement('span'); v.className = 'tagv'; v.textContent = 'VOTED'; d.appendChild(v); }
    if (me.alive && me.voted === null && p.alive && G.phase === 'meeting') {
      const b = document.createElement('button'); b.textContent = 'Vote'; b.onclick = () => castVote(p.id); d.appendChild(b);
    }
    g.appendChild(d);
  }
  $('skipVote').disabled = !me.alive || me.voted !== null;
}
function castVote(v) { if (me.voted !== null || !me.alive) return; if (NET.role === 'guest') { me.voted = v; NET.host.send({ t: 'a', a: 'vote', v }); } else act(me, 'vote', v); renderVotes(); }
$('skipVote').onclick = () => castVote('skip');
function renderChat() {
  const log = $('chatLog'); log.innerHTML = '';
  for (const m of G.chat) { const p = player(m.from); if (!p) continue; const row = document.createElement('p'); const b = document.createElement('b'); b.style.color = COLORS[p.color][1]; b.textContent = p.name + ':'; row.appendChild(b); row.appendChild(document.createTextNode(' ' + m.text)); log.appendChild(row); }
  log.scrollTop = log.scrollHeight;
}
$('chatForm').onsubmit = (e) => { e.preventDefault(); const t = $('chatIn').value.trim(); if (!t) return; $('chatIn').value = ''; if (NET.role === 'guest') NET.host.send({ t: 'chat', text: t }); else chat(me, t); };

/* ---------------- banners ---------------- */
let bannerT = 0;
function showBanner(title, sub, people = [], secs = 0, btns = null, color = '#fff') {
  $('banner').hidden = false; $('bannerTitle').textContent = title; $('bannerTitle').style.color = color; $('bannerSub').textContent = sub;
  const pp = $('bannerPeople'); pp.innerHTML = '';
  for (const id of people) { const p = player(id); if (!p) continue; const f = document.createElement('figure'); f.appendChild(blobIcon(p.color, 64)); const cap = document.createElement('figcaption'); cap.textContent = p.name; f.appendChild(cap); pp.appendChild(f); }
  const bb = $('bannerBtns'); bb.innerHTML = '';
  if (btns) for (const [label, fn, cls] of btns) { const b = document.createElement('button'); b.className = 'big' + (cls ? ' ' + cls : ''); b.textContent = label; b.onclick = fn; bb.appendChild(b); }
  bannerT = secs;
}
function hideBanner() { $('banner').hidden = true; bannerT = 0; }
function showResult(ev) {
  for (const p of G.players) p.voted = null;
  if (ev.out === null) { showBanner('NO ONE WAS THROWN OUT', 'Skipped, or it was a tie.', [], K.EJECT - 0.5); return; }
  const p = player(ev.out); if (p) p.alive = false;
  showBanner(`${p.name.toUpperCase()} WAS THROWN OUT`, ev.wasImp ? `${p.name} was an odd one out. ${ev.left ? `${ev.left} left.` : ''}` : `${p.name} was not the odd one out.`, [ev.out], K.EJECT - 0.5, null, ev.wasImp ? '#ff5a5a' : '#fff');
}
function endScreen(ev) {
  closeTask(); closeMeeting();
  for (const id of ev.imps) { const p = player(id); if (p) p.imp = true; }
  const won = (ev.winner === 'imp') === me.imp; won ? sfx.win() : sfx.lose();
  const btns = [];
  if (NET.role !== 'guest') btns.push(['PLAY AGAIN', () => { hideBanner(); if (NET.role === 'host') hostStart(); else soloStart(); }]);
  btns.push(['MENU', () => { if (NET.role !== 'off') location.reload(); else { hideBanner(); toMenu(); } }, 'alt']);
  showBanner(ev.winner === 'imp' ? 'THE ODD ONES OUT WIN' : 'THE CREW WINS', `${won ? 'You won!' : 'You lost.'} The odd ${ev.imps.length > 1 ? 'ones' : 'one'} out:`, ev.imps, 0, btns, ev.winner === 'imp' ? '#ff5a5a' : '#47d16c');
  if (NET.role === 'guest') $('bannerSub').textContent += ' Waiting for the host...';
}

/* ---------------- HUD ---------------- */
let hudT = 0;
function updateHud(dt) {
  if (!G || !me) return;
  if (alertT > 0) { alertT -= dt; if (alertT <= 0) $('alert').hidden = true; }
  if (bannerT > 0) { bannerT -= dt; if (bannerT <= 0) hideBanner(); }
  hudT -= dt; if (hudT > 0) return; hudT = 0.1;
  $('taskFill').style.width = `${G.taskTotal ? (G.taskDone / G.taskTotal) * 100 : 0}%`;
  const list = $('taskList'); list.innerHTML = '';
  if (me.imp) { const li = document.createElement('li'); li.className = 'fake'; li.textContent = 'Take people out. Fake these tasks:'; list.appendChild(li); }
  if (!me.alive && !me.imp) { const li = document.createElement('li'); li.textContent = "You're a ghost. Keep doing tasks!"; list.appendChild(li); }
  for (const t of me.tasks) { const li = document.createElement('li'); li.textContent = G.map.tasks[t.tid].label; if (t.done) li.className = 'done'; list.appendChild(li); }
  $('roomName').textContent = roomName(G.map, me.x, me.y);
  const u = useTarget(), playing = G.phase === 'play';
  $('bUse').disabled = !playing || !u || u.kind === 'nobutton';
  $('bUse').querySelector('b').textContent = u ? ({ task: 'USE', fix: 'FIX', button: 'MEETING', exit: 'EXIT', nobutton: 'USED' })[u.kind] : 'USE';
  $('bReport').disabled = !playing || !me.alive || !G.bodies.some((b) => Math.hypot(b.x - me.x, b.y - me.y) <= K.REPORT_R && sees(me, b.x, b.y));
  for (const id of ['bKill', 'bVent', 'bSab']) $(id).hidden = !me.imp;
  if (me.imp) {
    const kb = $('bKill'), target = G.players.some((o) => o.alive && !o.imp && o !== me && !o.inVent && Math.hypot(o.x - me.x, o.y - me.y) <= K.KILL_R && los(me.x, me.y, o.x, o.y));
    kb.disabled = !playing || !me.alive || me.killCd > 0 || !target || me.inVent;
    setCd(kb, me.killCd); setCd($('bSab'), me.sabCd);
    $('bSab').disabled = !playing || !me.alive || me.sabCd > 0 || G.lightsOut;
    $('bVent').disabled = !playing || !me.alive || !(me.inVent || G.map.vents.some((v) => Math.hypot(v.x - me.x, v.y - me.y) < K.USE_R));
    $('bVent').querySelector('b').textContent = me.inVent ? 'NEXT' : 'VENT';
  }
  $('hint').textContent = me.imp ? 'WASD move · Q take out · V vent · X lights · E use · R report · M map' : 'WASD move · E use · R report · M map';
  if (!$('mini').hidden) drawMini();
}
function setCd(btn, t) { let el = btn.querySelector('.cd'); if (t > 0.05) { if (!el) { el = document.createElement('span'); el.className = 'cd'; btn.appendChild(el); } el.textContent = Math.ceil(t); } else if (el) el.remove(); }

/* ---------------- main loop ---------------- */
let last = performance.now(), acc = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (G && me) {
    // my own movement is worked out here, on my screen
    if (G.phase === 'play' && $('task').hidden && !me.inVent) { const [ix, iy] = inputVec(); moveP(me, ix, iy, dt); } else me.moving = false;
    if (taskOpen && Math.hypot(taskOpen.x - me.x, taskOpen.y - me.y) > K.USE_R + 0.6) closeTask();
    if (auth()) { acc += dt; let n = 0; while (acc >= K.STEP && n < 6) { tick(K.STEP); acc -= K.STEP; n++; } if (acc > K.STEP * 6) acc = 0; if (NET.role === 'host') hostSend(dt); }
    else guestTick(dt);
    if (G.phase === 'meeting' && meetEv) $('meetTimer').textContent = Math.max(0, Math.ceil(G.phaseT));
    if (me.alive && G.phase !== 'meeting') visPoly = computeVision(me);
    updateHud(dt);
  }
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

/* ---------------- starting a game ---------------- */
function begin(myId) {
  me = player(myId); NET.myId = myId;
  $('menu').hidden = true; $('online').hidden = true; $('hud').hidden = false; $('mini').hidden = false; hideBanner(); closeMeeting(); closeTask();
  const mates = G.players.filter((p) => p.imp && p !== me);
  if (me.imp) showBanner('ODD ONE OUT', mates.length ? 'Take out the crew without being caught. Your partners in crime:' : 'Take out the crew without being caught. Blend in.', [me.id, ...mates.map((p) => p.id)], K.REVEAL - 0.3, null, '#ff5a5a');
  else showBanner('CREW', `There ${G.players.filter((p) => p.imp).length > 1 ? `are ${G.players.filter((p) => p.imp).length} odd ones` : 'is 1 odd one'} out among you. Finish your tasks.`, [me.id], K.REVEAL - 0.3, null, '#5fd3ff');
}
function soloRoster() {
  const total = Math.max(4, Math.min(10, save.count)), used = new Set([save.color]), roster = [{ id: 0, name: myName(), color: save.color, bot: false }];
  const names = [...BOT_NAMES].sort(() => Math.random() - 0.5);
  for (let i = 1; i < total; i++) { let c = 0; while (used.has(c)) c++; used.add(c); roster.push({ id: i, name: names[i], color: c, bot: true }); }
  return roster;
}
function soloStart() { NET.role = 'off'; startGame(save.map, soloRoster(), save.imps); begin(0); }
function toMenu() { G = null; me = null; $('hud').hidden = true; $('menu').hidden = false; buildMenu(); }

/* ---------------- menu ---------------- */
function buildMenu() {
  $('nameIn').value = save.name;
  const cp = $('colorPick'); cp.innerHTML = '';
  COLORS.forEach(([n, hex], i) => { const b = document.createElement('button'); b.style.background = hex; b.title = n; b.className = i === save.color ? 'on' : ''; b.onclick = () => { save.color = i; persist(); buildMenu(); }; cp.appendChild(b); });
  const mp = $('mapPick'); mp.innerHTML = '';
  MAPS.forEach((m, i) => { const b = document.createElement('button'); b.className = i === save.map ? 'on' : ''; b.style.background = `linear-gradient(135deg, ${m.theme.floor}, ${m.theme.wall})`; b.innerHTML = `<b></b><small></small>`; b.querySelector('b').textContent = m.name; b.querySelector('small').textContent = m.blurb; b.onclick = () => { save.map = i; persist(); buildMenu(); }; mp.appendChild(b); });
  const ci = $('countIn'); if (!ci.options.length) for (let n = 4; n <= 10; n++) ci.add(new Option(`${n} players`, n));
  ci.value = save.count; $('impIn').value = save.imps;
}
$('nameIn').oninput = () => { save.name = $('nameIn').value; persist(); };
$('countIn').onchange = () => { save.count = +$('countIn').value; persist(); };
$('impIn').onchange = () => { save.imps = +$('impIn').value; persist(); };
$('soloBtn').onclick = () => { tone(660, 0.06); soloStart(); };
buildMenu();

/* ================= online ================= */
const netMsg = (id, t) => { $(id).textContent = t; };
function renderLobby() {
  const ul = $('lobbyList'); ul.innerHTML = '';
  for (const p of NET.lobby) { const li = document.createElement('li'); const i = document.createElement('i'); i.style.background = COLORS[p.color][1]; li.appendChild(i); li.appendChild(document.createTextNode(p.name + (p.id === NET.myId ? ' (you)' : p.id === 0 ? ' (host)' : ''))); ul.appendChild(li); }
  const bots = Math.max(0, save.count - NET.lobby.length);
  if (NET.role === 'host' && bots) { const li = document.createElement('li'); li.textContent = `+ ${bots} bot${bots > 1 ? 's' : ''}`; ul.appendChild(li); }
}
function lobbyChanged() { renderLobby(); for (const e of NET.peers) e.peer.send({ t: 'lobby', lobby: NET.lobby, count: save.count }); const n = NET.peers.length; if (NET.code) netMsg('roomStatus', n ? `${n} friend${n > 1 ? 's' : ''} joined. Press START when ready.` : 'Waiting for friends to join...'); }
function freeColor(want) { const used = new Set(NET.lobby.map((p) => p.color)); if (!used.has(want)) return want; let c = 0; while (used.has(c)) c++; return c; }
function hostPeer() {
  const peer = new Peer(), entry = { peer, id: null };
  peer.onopen = () => { entry.last = performance.now(); entry.id = 1 + Math.max(0, ...NET.lobby.map((p) => p.id), ...NET.peers.map((e) => e.id || 0)); NET.peers.push(entry); peer.send({ t: 'welcome', id: entry.id }); };
  peer.onclose = () => {
    NET.peers = NET.peers.filter((e) => e !== entry); NET.lobby = NET.lobby.filter((p) => p.id !== entry.id);
    const p = G && player(entry.id); if (p && !p.bot) { p.bot = botState(); p.bot.order = [...p.tasks]; p.name += ' (bot)'; }
    if (!G) lobbyChanged();
  };
  peer.onmsg = (m) => {
    entry.last = performance.now();
    if (m.t === 'hello') { if (NET.lobby.length >= 10 || G) { peer.send({ t: 'full' }); return; } NET.lobby.push({ id: entry.id, name: String(m.name || 'Player').slice(0, 12), color: freeColor(m.color | 0) }); lobbyChanged(); return; }
    const p = G && player(entry.id); if (!p) return;
    if (m.t === 'pos') { // trust the guest's own movement, within reason
      if (G.phase !== 'play' || p.inVent) return;
      const d = Math.hypot(m.x - p.x, m.y - p.y);
      if (d < 3 && (!p.alive || isFloor(G.map, m.x, m.y))) { p.x = m.x; p.y = m.y; p.dir = m.dir; p.moving = !!m.mv; if (p.moving) p.walk += 0.6; }
    } else if (m.t === 'a') act(p, m.a, m.v);
    else if (m.t === 'chat') chat(p, m.text);
  };
  return peer;
}
async function hostRoom() {
  NET.role = 'host'; NET.myId = 0;
  if (!NET.lobby.length) NET.lobby.push({ id: 0, name: myName(), color: save.color });
  $('netStart').hidden = false; $('netWait').hidden = true; lobbyChanged();
  if (NET.sig) return;
  NET.sig = 'opening';
  for (let tries = 0; tries < 4; tries++) {
    const code = makeCode(), sig = new Signal(roomId(code));
    try { await sig.open(); } catch (e) { sig.close(); if (e.message === 'taken') continue; break; }
    if (NET.role !== 'host') { sig.close(); NET.sig = null; return; }
    NET.sig = sig; NET.code = code; $('roomCode').textContent = code; lobbyChanged();
    sig.onmsg = async (m) => {
      if (m.type !== 'OFFER' || !m.payload || !m.payload.ll || NET.answered.has(m.src)) return;
      NET.answered.add(m.src);
      if (NET.lobby.length >= 10) { sig.to(m.src, 'ANSWER', { ll: 1, full: 1 }); return; }
      if (G && G.phase !== 'over') { sig.to(m.src, 'ANSWER', { ll: 1, busy: 1 }); return; }
      netMsg('roomStatus', 'A friend is connecting...');
      try { const peer = hostPeer(); sig.to(m.src, 'ANSWER', { ll: 1, sdp: await peer.answerRaw(m.payload.sdp) }); } catch { netMsg('roomStatus', 'A join attempt failed. Ask them to try again.'); }
    };
    sig.onclose = () => { if (NET.sig === sig) { NET.sig = null; if (!G) netMsg('roomStatus', 'Lost the code server - go back and host again.'); } };
    return;
  }
  NET.sig = null; $('roomCode').textContent = '-----'; netMsg('roomStatus', "Couldn't reach the code server. Check your internet and try again.");
}
function hostStart() {
  const names = [...BOT_NAMES].sort(() => Math.random() - 0.5), roster = NET.lobby.map((p) => ({ id: p.id, name: p.name, color: p.color, bot: false }));
  const used = new Set(roster.map((r) => r.color)); let nextId = 100;
  while (roster.length < Math.max(4, save.count)) { let c = 0; while (used.has(c)) c++; used.add(c); roster.push({ id: nextId++, name: names.pop(), color: c, bot: true }); }
  startGame(save.map, roster, save.imps);
  for (const e of NET.peers) {
    const p = player(e.id); if (!p) continue;
    e.peer.send({ t: 'start', mapIdx: save.map, roster, me: e.id, imp: p.imp, mates: p.imp ? G.players.filter((o) => o.imp).map((o) => o.id) : [], tasks: p.tasks.map((t) => t.tid), x: p.x, y: p.y, total: G.taskTotal });
  }
  begin(0);
}
// 15 times a second each guest gets what they're allowed to see
function hostSend(dt) {
  const now = performance.now();
  for (const e of [...NET.peers]) if (e.last && now - e.last > 6000) { e.peer._closed(); e.peer.close(); } // went quiet: they left
  NET.sendT -= dt; if (NET.sendT > 0) return; NET.sendT = 1 / 15;
  for (const e of NET.peers) {
    const v = player(e.id); if (!v) continue;
    const rows = [];
    for (const p of G.players) {
      if (p === v) continue;
      if (!p.alive && v.alive) continue;          // the living don't see ghosts
      if (p.inVent && !v.imp) continue;            // only odd ones out see who's in a vent
      rows.push([p.id, Math.round(p.x * 100) / 100, Math.round(p.y * 100) / 100, p.dir, p.moving ? 1 : 0, (p.alive ? 1 : 0) | (p.inVent ? 2 : 0)]);
    }
    e.peer.send({ t: 's', ph: G.phase, pt: Math.round(G.phaseT * 10) / 10, lo: G.lightsOut ? 1 : 0, td: G.taskDone, tt: G.taskTotal,
      p: rows, b: G.bodies.map((b) => [b.pid, b.x, b.y, b.color]), me: [v.alive ? 1 : 0, v.inVent ? 1 : 0, Math.round(v.killCd * 10) / 10, Math.round(v.sabCd * 10) / 10, v.emLeft] }, true);
  }
}
async function joinRoom() {
  const code = cleanCode($('joinCode').value); $('joinCode').value = code;
  if (code.length !== 5) { netMsg('joinStatus', 'Codes are 5 letters/numbers.'); return; }
  if (NET.joining || NET.host) return;
  NET.joining = true; $('joinBtn').disabled = true;
  let to = 0, heard = false, resend = 0;
  const sig = new Signal('oddoneout-v1-g' + Math.random().toString(36).slice(2, 12));
  const fail = (msg) => { clearTimeout(to); clearTimeout(resend); netMsg('joinStatus', msg); NET.joining = false; $('joinBtn').disabled = false; sig.close(); if (NET.host && !NET.host.opened) { try { NET.host.pc.close(); } catch { /* */ } NET.host = null; NET.role = 'off'; } };
  netMsg('joinStatus', 'Finding the game...');
  try { await sig.open(); } catch { fail("Couldn't reach the code server. Check your internet and try again."); return; }
  NET.role = 'guest';
  const peer = new Peer(); NET.host = peer;
  peer.onopen = () => { clearTimeout(to); clearTimeout(resend); sig.close(); NET.joining = false; netMsg('joinStatus', 'Connected!'); $('netWait').hidden = false; $('tabHost').disabled = true; peer.send({ t: 'hello', name: myName(), color: save.color }); };
  peer.onclose = () => { if (peer.opened) { showBanner('LOST CONNECTION', 'The host left or the connection dropped.', [], 0, [['MENU', () => location.reload()]]); } else if (NET.joining) fail("Found the game but couldn't connect. Press Join to try again."); };
  peer.onmsg = guestMsg;
  sig.onmsg = async (m) => {
    if (m.type === 'EXPIRE') fail('No game with that code. Check it with the host.');
    else if (m.type === 'ANSWER' && m.payload && m.payload.ll) {
      if (m.payload.full) fail('That game is full.');
      else if (m.payload.busy) fail('That game already started. Join when it ends.');
      else if (!heard) { heard = true; netMsg('joinStatus', 'Found the game! Connecting...'); try { await peer.acceptAnswerRaw(m.payload.sdp); } catch { fail('Could not connect. Try again.'); } }
    }
  };
  let offer; try { offer = await peer.offerRaw(); } catch { fail('Could not connect. Check your internet.'); return; }
  sig.to(roomId(code), 'OFFER', { ll: 1, sdp: offer });
  netMsg('joinStatus', 'Knocking on the game...');
  resend = setTimeout(() => { if (!heard && NET.joining) sig.to(roomId(code), 'OFFER', { ll: 1, sdp: offer }); }, 6000);
  to = setTimeout(() => { if (!peer.opened) fail(heard ? "Found the game but couldn't connect. Press Join to try again." : "The host didn't answer. Check the code, and make sure the host still has the online screen open."); }, 25000);
}
function guestMsg(m) {
  if (m.t === 'welcome') { NET.myId = m.id; return; }
  if (m.t === 'full') { netMsg('joinStatus', 'That game is full.'); return; }
  if (m.t === 'lobby') { NET.lobby = m.lobby; renderLobby(); return; }
  if (m.t === 'start') {
    hideBanner();
    startGame(m.mapIdx, m.roster, 1);
    for (const p of G.players) { p.imp = false; p.bot = null; p.tasks = []; }
    const mine = player(m.me); mine.imp = m.imp; mine.tasks = m.tasks.map((tid) => ({ tid, done: false })); mine.x = m.x; mine.y = m.y;
    for (const id of m.mates) { const p = player(id); if (p) p.imp = true; }
    G.taskTotal = m.total; begin(m.me); return;
  }
  if (!G) return;
  if (m.t === 's') {
    G.phase = m.ph; G.phaseT = m.pt; G.lightsOut = !!m.lo; G.taskDone = m.td; G.taskTotal = m.tt;
    const seen = new Set([me.id]);
    for (const [id, x, y, dir, mv, fl] of m.p) { const p = player(id); if (!p) continue; seen.add(id); p.tx = x; p.ty = y; p.dir = dir; p.moving = !!mv; p.alive = !!(fl & 1); p.inVent = !!(fl & 2); p.hiddenFromMe = false; }
    for (const p of G.players) if (!seen.has(p.id)) p.hiddenFromMe = true;
    G.bodies = m.b.map(([pid, x, y, color]) => ({ pid, x, y, color }));
    const [al, iv, kc, sc, em] = m.me; me.alive = !!al; me.inVent = !!iv; me.killCd = kc; me.sabCd = sc; me.emLeft = em;
  } else if (m.t === 'ev') onEvent(m.ev);
}
function guestTick(dt) {
  if (!G) return;
  for (const p of G.players) {
    if (p === me) continue;
    if (p.hiddenFromMe) { p.inVent = p.inVent || p.alive; continue; } // treat as unseen
    const d = Math.hypot(p.tx - p.x, p.ty - p.y); if (d > 4) { p.x = p.tx; p.y = p.ty; } else { const k = 1 - Math.exp(-12 * dt); p.x += (p.tx - p.x) * k; p.y += (p.ty - p.y) * k; }
    if (p.moving) p.walk += dt * 9;
  }
  NET.posT -= dt;
  if (NET.posT <= 0 && NET.host) { NET.posT = 1 / 15; NET.host.send({ t: 'pos', x: Math.round(me.x * 100) / 100, y: Math.round(me.y * 100) / 100, dir: me.dir, mv: me.moving ? 1 : 0 }, true); }
}
function stopHosting() { if (NET.sig && NET.sig.close) NET.sig.close(); NET.sig = null; NET.code = ''; NET.role = 'off'; NET.lobby = []; $('netStart').hidden = true; $('roomCode').textContent = '.....'; renderLobby(); }
function onlineTab(host) {
  $('tabHost').classList.toggle('on', host); $('tabJoin').classList.toggle('on', !host);
  $('hostBox').hidden = !host; $('joinBox').hidden = host;
  if (host) hostRoom(); else { if (NET.role === 'host') stopHosting(); setTimeout(() => $('joinCode').focus(), 0); }
}
$('onlineBtn').onclick = () => { $('menu').hidden = true; $('online').hidden = false; onlineTab(true); };
$('tabHost').onclick = () => { if (NET.role !== 'guest' && !NET.joining) onlineTab(true); };
$('tabJoin').onclick = () => { if (NET.role === 'host' && NET.peers.length) { netMsg('roomStatus', 'Friends are in your lobby - go Back to stop hosting first.'); return; } onlineTab(false); };
$('roomCopy').onclick = () => { if (NET.code) navigator.clipboard.writeText(NET.code).catch(() => {}); };
$('joinBtn').onclick = joinRoom;
$('joinCode').oninput = (e) => { e.target.value = cleanCode(e.target.value); };
$('joinCode').onkeydown = (e) => { if (e.key === 'Enter') joinRoom(); };
$('netStart').onclick = () => { if (NET.role === 'host') hostStart(); };
setInterval(() => { if (NET.role === 'guest' && NET.host && NET.host.opened && !G) NET.host.send({ t: 'ping' }); }, 2000);
setInterval(() => { if (NET.role === 'host' && !G) { const now = performance.now(); for (const e of [...NET.peers]) if (e.last && now - e.last > 8000) { e.peer._closed(); e.peer.close(); } } }, 2000);
$('netBack').onclick = () => { if (NET.peers.length || NET.host) { location.reload(); return; } stopHosting(); $('online').hidden = true; $('menu').hidden = false; };

window.__oo = { save, get G() { return G; }, get me() { return me; }, get NET() { return NET; }, act, tick, soloStart, K, startMeeting, useTarget, request };

ArcQuality.bind(null,()=>{document.body.dataset.visual=String(ArcQuality.q);if(G&&mapCv)prerenderMap();},true);
