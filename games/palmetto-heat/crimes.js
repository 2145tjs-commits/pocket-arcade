// Other people's crimes. Muggers, purse snatchers, car thieves, store robbers, window smashers, rival crews and taggers
// work the city on their own; victims call it in, and the police come for them, not for you.
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), rand = (a, b) => a + Math.random() * (b - a), pick = (a) => a[Math.floor(Math.random() * a.length)];
const wrap = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const CELL = 1.5;

export function makeCrimes(H) {
  const { peds, vehicles, alleys, spawnPed, insideOf, wayTo, collide, solidsNear, treesNear, inWater, sees, hitscan, muzzle, shotSound, note, scene } = H;
  const events = [], free = new Map();
  let nextT = 9, loiterT = 3, last = "";

  // ---------- finding a way on foot: a grid search round buildings, bins and trees ----------
  function open(i, j) {
    const k = i * 100003 + j; let v = free.get(k); if (v !== undefined) return v;
    const x = (i + 0.5) * CELL, z = (j + 0.5) * CELL, m = 0.5; v = !inWater(x, z);
    if (v) for (const s of solidsNear(x, z)) if (x > s.x - m && x < s.x + s.w + m && z > s.z - m && z < s.z + s.d + m) { v = false; break; }
    if (v) for (const t of treesNear(x, z)) if (Math.hypot(t.x - x, t.z - z) < t.r + 0.45) { v = false; break; }
    if (v && H.fenced(x, z, 0.8)) v = false;
    free.set(k, v); return v;
  }
  const cell = (x) => Math.floor(x / CELL), openAt = (x, z) => open(cell(x), cell(z));
  function clear(a, b) { const d = dist(a, b), n = Math.ceil(d / 0.6); for (let k = 2; k < n; k++) if (!openAt(a.x + ((b.x - a.x) * k) / n, a.z + ((b.z - a.z) * k) / n)) return false; return true; }
  function nearOpen(x, z) { const i = cell(x), j = cell(z); for (let r = 0; r < 7; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) if (Math.max(Math.abs(a), Math.abs(b)) === r && open(i + a, j + b)) return [i + a, j + b]; return null; }
  function findPath(a, b) {
    const S = nearOpen(a.x, a.z), G = nearOpen(b.x, b.z); if (!S || !G) return [b];
    const id = (i, j) => i * 100003 + j, cost = new Map([[id(...S), 0]]), from = new Map(), heap = [[0, S[0], S[1]]], goal = id(...G), h = (i, j) => { const x = Math.abs(i - G[0]), z = Math.abs(j - G[1]); return Math.max(x, z) + 0.41 * Math.min(x, z); };
    const up = (n) => { let k = heap.push(n) - 1; while (k) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
    const down = () => { const t = heap[0], e = heap.pop(); if (heap.length) { heap[0] = e; let k = 0; for (;;) { let c = 2 * k + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[k][0] <= heap[c][0]) break; [heap[c], heap[k]] = [heap[k], heap[c]]; k = c; } } return t; };
    let found = false;
    for (let n = 0; heap.length && n < 7000; n++) {
      const [, i, j] = down(), me = id(i, j); if (me === goal) { found = true; break; } const g = cost.get(me);
      for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) { if ((!a && !c) || !open(i + a, j + c) || (a && c && (!open(i + a, j) || !open(i, j + c)))) continue; const t = id(i + a, j + c), w = g + (a && c ? 1.41 : 1); if (w < (cost.get(t) ?? 1e9)) { cost.set(t, w); from.set(t, [me, i, j]); up([w + h(i + a, j + c) * 1.05, i + a, j + c]); } }
    }
    if (!found) return [b];
    const out = [b]; let k = goal; while (from.has(k)) { const [p, i, j] = from.get(k); out.push({ x: (i + 0.5) * CELL, z: (j + 0.5) * CELL }); k = p; } return out.reverse();
  }
  // walk or run somewhere, indoors or out. True once there
  function go(p, T, speed, dt, near = 0.9) {
    const J = p.job, inP = insideOf(p), inT = insideOf(T);
    if (dist(p, T) < near && inP === inT) { p.vx = p.vz = 0; return true; }
    let G = inP || inT ? wayTo(p, T) : T;
    if (!J.thru && inP !== inT) { const e = ((inP || inT).root || inP || inT).portals.find((q) => q.a === -1); if (e && (G === e.in || (inP && G === e.out)) && dist(p, e) < 1.9) { J.thru = G; J.thruT = 2.5; } } // once in a front doorway, carry on through it
    if (J.thru) { J.thruT -= dt; if (dist(p, J.thru) < 0.35 || J.thruT <= 0) J.thru = null; else G = J.thru; }
    if (!inP && !J.thru) {
      J.pt = (J.pt || 0) - dt;
      if (dist(p, G) < 30 && clear(p, G)) J.path = null;
      else { if (!J.path || J.pt <= 0 || !J.goal || dist(J.goal, G) > 4) { J.path = findPath(p, G); J.goal = { x: G.x, z: G.z }; J.pt = 2 + Math.random(); }
        while (J.path.length > 1 && (dist(p, J.path[0]) < 1.1 || clear(p, J.path[1]))) J.path.shift(); G = J.path[0] || G; }
    }
    const want = Math.atan2(G.z - p.z, G.x - p.x); p.a = wrap(p.a + Math.max(-9 * dt, Math.min(9 * dt, wrap(want - p.a))));
    p.vx = Math.cos(want) * speed; p.vz = Math.sin(want) * speed; const x = p.x, z = p.z; p.x += p.vx * dt; p.z += p.vz * dt; collide(p, 0.38, 0);
    J.slow = Math.hypot(p.x - x, p.z - z) < speed * dt * 0.25 ? (J.slow || 0) + dt : 0; if (J.slow > 0.7) { J.path = null; J.pt = 0; J.slow = 0; p.x += (Math.random() - 0.5) * 0.5; p.z += (Math.random() - 0.5) * 0.5; }
    return false;
  }
  const face = (p, T, dt) => { const w = wrap(Math.atan2(T.z - p.z, T.x - p.x) - p.a); p.a = wrap(p.a + Math.max(-10 * dt, Math.min(10 * dt, w))); return Math.abs(w); };
  const still = (p) => { p.vx = p.vz = 0; };
  const alive = (p) => p && p.state !== "dead" && peds.includes(p);
  const wantedMan = (p) => alive(p) && !p.out && p.job && !p.job.gone && !p.job.cuffed; // still up to no good
  const job = (p, role, ev, more) => { p.job = { role, ev, ...more }; p.state = "job"; p.keep = true; p.hands = p.spray = false; return p; };
  function leave(p) { const q = { x: p.x, z: p.z }; H.projectToPerimeter(q); const [x, z] = H.perimeterPoint(q.block, q.s); job(p, "leave", null, { to: { x, z }, block: q.block, s: q.s, t: 0 }); p.keep = false; p.out = true; }
  function drop(p) { const k = peds.indexOf(p); if (k >= 0) { scene.remove(p.mesh); peds.splice(k, 1); } }
  function shoot(p, T, dt) { // aim, wait for a clear line, fire
    still(p); p.aimT = 0.6; const off = face(p, T, dt); if (p.fireCd > 0 || off > 0.25) return;
    const d = dist(p, T); p.fireCd = (p.weapon === "smg" ? 0.22 : 0.9) + Math.random() * 0.7;
    hitscan(p, 1.35, Math.atan2(T.z - p.z, T.x - p.x) + (Math.random() - 0.5) * 0.2, H.WEAPONS[p.weapon].range, p.weapon === "smg" ? 5 : 9, p, T); muzzle(p); shotSound(p.weapon, dist(p, H.playerPos())); H.scare(p, d);
  }

  // ---------- choosing where things happen ----------
  const hidden = (x, z, min = 24) => { const P = H.playerPos(), d = Math.hypot(x - P.x, z - P.z); if (d < min) return false; return d > 60 || !H.onScreen(x, z) || !sees({ x, z, base: 0 }, { x: P.x, z: P.z, base: 0 }); };
  const alleyPoint = (A, t = 0.5, o = 0.5) => { const e = { x: A.x + A.w * (A.v ? o : t), z: A.z + A.d * (A.v ? t : o) }, c = nearOpen(e.x, e.z); return c ? { x: (c[0] + 0.5) * CELL, z: (c[1] + 0.5) * CELL } : e; };
  const alleyNear = (p, max) => { let b = null, bd = max; for (const A of alleys.list) { const d = Math.hypot(A.x + A.w / 2 - p.x, A.z + A.d / 2 - p.z); if (d < bd) { bd = d; b = A; } } return b; };
  function hideout(T, max) { // somewhere nearby to step out from, not in plain view
    const A = alleyNear(T, max + 12); for (let k = 0; k < 10 && A; k++) { const p = alleyPoint(A, rand(0.2, 0.8)); if (hidden(p.x, p.z) && dist(p, T) < max) return p; }
    for (let k = 0; k < 24; k++) { const a = Math.random() * 7, d = rand(9, max), x = T.x + Math.cos(a) * d, z = T.z + Math.sin(a) * d; if (openAt(x, z) && hidden(x, z)) return { x, z }; } return null;
  }
  function crook(at, ev, role, armed, kind = "crook", more = {}) { const p = spawnPed(at.x, at.z, false, kind); p.x = at.x; p.z = at.z; p.crook = true; p.base = 0; if (!armed) p.weapon = null; else if (kind === "crook") p.weapon = "pistol"; if (p.speed < 1) p.speed = 1.4; job(p, role, ev, { t: 0, armed, ...more }); ev.crooks.push(p); return p; }
  const start = (type, name, pos, more) => { const ev = { type, name, pos: { x: pos.x, z: pos.z }, crooks: [], units: [], cops: [], t: 0, loot: 0, live: false, ...more }; events.push(ev); last = type; return ev; };
  function live(ev, wait) { if (ev.live) return; ev.live = true; ev.callT = wait; const P = H.playerPos(); if (dist(ev.pos, P) < 120) note(ev.name + " nearby"); }
  const around = (list, a, b) => { const P = H.playerPos(), l = list.filter((o) => { const d = dist(o, P); return d > a && d < b; }); return l.length ? pick(l) : null; };

  const START = {
    mugging() {
      const V = around(peds.filter((p) => p.kind === "civ" && p.state === "walk" && !p.home && !p.keep && !(p.mesh.userData.city && p.mesh.userData.city.kid) && alleyNear(p, 45)), 16, 85); if (!V) return false;
      const at = hideout(V, 32); if (!at) return false; const armed = Math.random() < 0.55, ev = start("mugging", armed ? "Mugging" : "Purse snatching", V, { victim: V, loot: Math.floor(rand(40, 190)) }); V.keep = true; crook(at, ev, "mugger", armed); return true;
    },
    carjack() {
      const parked = Math.random() < 0.4, V = around(vehicles.filter((v) => !v.wrecked && !v.sunk && !v.target && !v.K.two && v.kind !== "police" && !v.thief && v !== H.starter && (parked ? v.driver === null && v.parked : v.driver === "ai" && v.mode === "traffic" && !v.air)), 18, 85); if (!V) return false;
      const at = hideout(V, 34); if (!at) return false; const ev = start("carjack", parked ? "Car theft" : "Carjacking", V, { car: V, loot: 150 }); crook(at, ev, "jacker", !parked); return true;
    },
    store() {
      const st = around(H.SHOPS.filter((s) => s.cd <= 0 && s.clerk).map((s) => ({ x: s.spot.x, z: s.spot.z, s })), 14, 120); if (!st) return false; const at = hideout(st, 45); if (!at) return false;
      const ev = start("store", "Robbery at " + st.s.name, st, { st: st.s, loot: Math.floor(rand(120, 380)) }); crook(at, ev, "robber", true); return true;
    },
    smash() {
      const V = around(vehicles.filter((v) => v.driver === null && v.parked && !v.wrecked && !v.K.two && !v.smashed && v !== H.starter), 16, 85); if (!V) return false;
      const at = hideout(V, 34); if (!at) return false; const ev = start("smash", "Car break-in", V, { car: V, loot: Math.floor(rand(30, 120)) }); crook(at, ev, "smasher", false); return true;
    },
    shootout() {
      const A = around(alleys.list.filter((a) => a.b.type === "city").map((a) => ({ x: a.x + a.w / 2, z: a.z + a.d / 2, a })), 42, 110); if (!A) return false;
      const ev = start("shootout", "Gang shootout", A, { loot: 120 }); for (const [side, kind] of [[0.04, "gang"], [0.96, "rival"]]) for (let k = 0; k < 3; k++) { const p = alleyPoint(A.a, side + (side < 0.5 ? 1 : -1) * k * 0.05, 0.25 + k * 0.25); crook(p, ev, "fighter", true, kind); } live(ev, 7); return true;
    },
    tagging() {
      const S = around(alleys.spots.filter((s) => !s.used).map((s) => { const [x, z] = s.F.at(s.u + s.w / 2, 1); return { x, z, s }; }), 10, 80); if (!S || !openAt(S.x, S.z)) return false;
      const at = hideout(S, 30); if (!at) return false; S.s.used = true; const ev = start("tagging", "Tagger at work", S, { spot: S.s }); crook(at, ev, "tagger", false); return true;
    },
  };
  function begin(type) { return START[type](); }

  // ---------- police ----------
  function dispatch(ev, dt) {
    if (!ev.live || H.wanted() > 0) return; ev.callT -= dt; if (ev.callT > 0) return;
    ev.units = ev.units.filter((v) => vehicles.includes(v) && !v.wrecked && v.driver !== "player" && (v.mode === "respond" || v.home === ev));
    const T = target(ev); if (!T) return; const want = ev.type === "shootout" || (ev.type === "carjack" && ev.driving) ? 2 : 1;
    if (ev.units.length < want && (ev.sent || 0) < want + 1) {
      let u = null, bd = 190; for (const v of vehicles) if (v.driver === "cop" && v.mode === "traffic" && !v.wrecked) { const d = dist(v, T); if (d < bd) { bd = d; u = v; } }
      if (!u) u = H.spawnTraffic(T, 55, 150, "cop"); if (u) { u.mode = "respond"; u.node = null; u.hunt = T; u.path = null; u.unloaded = false; ev.units.push(u); ev.sent = (ev.sent || 0) + 1; } ev.callT = 3;
    }
    for (const v of ev.units) if (v.mode === "respond") {
      v.hunt = T; if (T.K) continue;
      if (dist(v, T) < 24 && Math.hypot(v.vx, v.vz) < 9 && !v.unloaded) { v.unloaded = true; v.driver = null; v.mode = "traffic"; v.home = ev; H.setDriverMesh(v, null); for (const s of [-1, 1]) { const x = v.x - Math.sin(v.a) * s * 2.4, z = v.z + Math.cos(v.a) * s * 2.4; if (openAt(x, z) || s === 1) { const c = spawnPed(x, z, true); c.x = x; c.z = z; c.a = v.a; job(c, "cop", ev, { car: v, t: 0 }); ev.cops.push(c); } } }
    }
  }
  const target = (ev) => (ev.driving && vehicles.includes(ev.car) ? ev.car : ev.crooks.find(wantedMan) || null);
  function copThink(p, dt) {
    const J = p.job, ev = J.ev; J.t += dt;
    if (H.wanted() > 0 && dist(p, H.playerPos()) < 60) { p.job = null; p.state = "attack"; return; } // you just became the bigger problem
    const mine = J.prisoner; if (mine) { if (!alive(mine)) J.prisoner = null; else { p.aimT = 0; if (mine.job.stage === "walk") { go(p, J.car, 2, dt, 2.6); return; } still(p); face(p, mine, dt); return; } }
    let T = null, bd = 1e9; for (const c of ev.crooks) if (wantedMan(c)) { const d = dist(p, c); if (d < bd) { bd = d; T = c; } }
    if (!T || J.t > 75) { p.aimT = 0; if (ev.crooks.some((c) => alive(c) && c.job?.cuffed)) { still(p); return; } board(p, dt); return; }
    J.seeT = (J.seeT || 0) - dt; if (J.seeT <= 0) { J.seeT = 0.2; J.see = bd < 40 && sees(p, T); }
    const quit = T.job?.stage === "surrender" || T.job?.stage === "beaten", deadly = T.weapon && !quit && (T.state === "attack" || T.shotAt > 0 || T.job?.role === "fighter");
    if (J.see && deadly && bd < 24) { shoot(p, T, dt); return; }
    if (quit && bd < 9 && J.see) p.aimT = 0.4;
    if (bd < 1.5 && J.see && T.state !== "attack") { T.job.stage = "cuffing"; T.job.cuffed = true; T.job.t = 0; T.job.by = p; T.hands = false; T.state = "job"; still(T); still(p); J.prisoner = T; H.cuffs(p); return; }
    go(p, T, bd < 3 ? 5.9 : 5.6, dt, 1.2);
  }
  function board(p, dt) { // back to the patrol car and off
    const v = p.job.car; if (!v || !vehicles.includes(v) || v.wrecked || v.driver === "player" || p.job.t > 130) { leave(p); return; }
    if (!go(p, v, 2.2, dt, 2.8)) return; const ev = p.job.ev, others = ev ? ev.cops.filter((c) => c !== p && alive(c) && c.job && c.job.car === v) : []; drop(p);
    if (!others.length) { v.driver = "cop"; v.mode = "traffic"; v.node = null; v.unloaded = false; v.home = null; H.setDriverMesh(v, "cop"); }
  }

  // ---------- the criminals ----------
  function run(p, why) { const J = p.job; J.stage = "run"; J.t = 0; J.to = null; p.hands = p.spray = false; J.brave = J.armed && Math.random() < 0.5; if (J.ev) J.ev.pos = p; }
  function escapeTo(p) { // as far from trouble as possible, through an alley if there is one
    const bad = threats(p); let best = null, bs = -1e9; for (let k = 0; k < 14; k++) { const a = Math.random() * 7, d = rand(45, 85), A = alleyNear({ x: p.x + Math.cos(a) * d, z: p.z + Math.sin(a) * d }, 40), q = A && k % 2 ? alleyPoint(A, rand(0.1, 0.9)) : { x: p.x + Math.cos(a) * d, z: p.z + Math.sin(a) * d }; if (!openAt(q.x, q.z)) continue; let s = dist(q, p) * 0.3; for (const t of bad) { s += Math.min(120, dist(q, t)); const w = Math.abs(wrap(Math.atan2(t.z - p.z, t.x - p.x) - Math.atan2(q.z - p.z, q.x - p.x))); if (w < 0.9) s -= 60; } if (s > bs) { bs = s; best = q; } } return best || { x: p.x + 30, z: p.z };
  }
  const threats = (p) => { const l = peds.filter((c) => c.kind === "cop" && c.state !== "dead" && dist(c, p) < 90); for (const v of vehicles) if (v.driver === "cop" && dist(v, p) < 110) l.push(v); const P = H.playerPos(); if (dist(P, p) < 30) l.push(P); return l; };
  const armedPlayer = (p, r) => { const P = H.player; return !P.car && dist(P, p) < r && !H.WEAPONS[H.inv.cur].melee && sees(p, P); };

  function crookThink(p, dt) {
    const J = p.job, ev = J.ev, P = H.playerPos(); J.t += dt; p.shotAt = Math.max(0, (p.shotAt || 0) - dt);
    if (J.stage === "cuffing") { still(p); p.cuff = true; if (J.t > 1.6) { J.stage = "walk"; J.t = 0; if (dist(ev.pos, P) < 130) note("Police arrested the " + WHO[ev.type]); ev.arrested = true; } return; }
    if (J.stage === "walk") { const c = J.by, v = alive(c) && c.job ? c.job.car : null; if (!v || !vehicles.includes(v) || v.wrecked || v.driver === "player") { p.cuff = false; J.cuffed = false; run(p); return; } if (go(p, v, 1.8, dt, 2.7) || J.t > 40) { if (c.job) c.job.prisoner = null; J.gone = true; drop(p); } return; }
    if (J.stage === "surrender" || J.stage === "beaten") { still(p); p.hands = J.stage === "surrender"; if (J.t > 22 && !threats(p).some((t) => t !== P)) run(p); return; }
    if (J.stage === "run") {
      const cop = nearestCop(p);
      if (cop && p.hp < 24 && Math.random() < dt * 1.2) { J.stage = "surrender"; J.t = 0; return; }
      if (cop && dist(cop, p) < 7 && Math.random() < dt * (J.armed ? 0.12 : 0.3)) { J.stage = "surrender"; J.t = 0; return; }
      if (cop && J.brave && p.weapon && dist(cop, p) < 20 && Math.floor(J.t * 0.5) % 2 && sees(p, cop)) { p.shotAt = 3; shoot(p, cop, dt); return; }
      if (!J.to || go(p, J.to, J.armed ? 5.0 : 5.3, dt, 2)) J.to = escapeTo(p);
      if (J.t > 14 && !threats(p).some((t) => t !== P && dist(t, p) < 55) && dist(p, P) > 20) { J.gone = true; ev.away = true; if (hidden(p.x, p.z, 45)) drop(p); else leave(p); }
      return;
    }
    if (J.role !== "fighter" && !J.done && armedPlayer(p, 9) && H.player.aimT > 0) { live(ev, 5); if (J.armed && Math.random() < 0.6) { p.state = "attack"; return; } run(p); return; }
    ROLE[J.role](p, J, ev, dt);
  }
  const nearestCop = (p) => { let b = null, bd = 45; for (const c of peds) if (c.kind === "cop" && c.state !== "dead") { const d = dist(c, p); if (d < bd) { bd = d; b = c; } } return b; };
  const WHO = { mugging: "mugger", carjack: "car thief", store: "robber", smash: "thief", shootout: "shooter", tagging: "tagger" };

  const ROLE = {
    mugger(p, J, ev, dt) {
      const V = ev.victim; if (!alive(V) || V.state === "flee" || V.state === "down") { if (J.stage !== "hold") { ev.over = true; J.gone = true; leave(p); return; } }
      if (J.stage !== "hold") {
        const d = dist(p, V); ev.pos = p; if (J.t > 45) { ev.over = true; J.gone = true; leave(p); return; }
        if (J.armed) { if (d < 7 && sees(p, V)) { p.aimT = 0.5; if (V.state === "walk") job(V, "held", ev, { by: p, t: 0 }); } if (go(p, V, d > 8 ? 3.1 : 2.6, dt, 1.7)) { J.stage = "hold"; J.t = 0; live(ev, rand(4, 8)); } }
        else if (go(p, V, d > 12 ? 2.8 : 5.2, dt, 1.0)) { live(ev, rand(3, 7)); H.thud(p); V.job = { role: "victim", ev }; V.state = "down"; V.t = 1.9; V.vx = Math.cos(p.a) * 2.5; V.vz = Math.sin(p.a) * 2.5; J.done = true; run(p); }
        return;
      }
      still(p); p.aimT = 0.5; face(p, V, dt); if (J.t > 5) { J.done = true; if (alive(V)) freeVictim(V, p); run(p); }
    },
    jacker(p, J, ev, dt) {
      const v = ev.car; if (!vehicles.includes(v) || v.wrecked || v.driver === "player" || J.t > 40) { ev.over = true; J.gone = true; leave(p); return; }
      const sx = v.x + Math.sin(v.a) * 1.9, sz = v.z - Math.cos(v.a) * 1.9, side = { x: sx, z: sz }, d = dist(p, v); ev.pos = p; if (d < 16 && v.driver === "ai") { v.stun = Math.max(v.stun, 0.5); if (J.armed) p.aimT = 0.4; }
      if (J.stage !== "pull") { if (go(p, d < 4 ? side : v, d > 9 ? 4.2 : 4.8, dt, d < 4 ? 1.0 : 2.6) && d < 4) { J.stage = "pull"; J.t = 0; live(ev, rand(4, 8)); H.door(v, v.driver === null); } else if (d < 2.7) { J.stage = "pull"; J.t = 0; live(ev, rand(4, 8)); H.door(v, v.driver === null); } return; }
      still(p); face(p, v, dt); p.punchK = 1; if (J.t < 1.3) return;
      if (v.driver === "ai") { const o = spawnPed(side.x, side.z); o.x = side.x + Math.sin(v.a) * 0.8; o.z = side.z - Math.cos(v.a) * 0.8; o.job = { role: "victim", ev }; o.state = "down"; o.t = 1.6; }
      v.driver = "ai"; v.parked = false; v.mode = "flee"; v.node = null; v.stun = 0; v.thief = ev; v.K && H.setDriverMesh(v, "crook"); ev.driving = true; ev.driveT = 0; ev.heat = 0; ev.pos = v; J.gone = true; drop(p);
    },
    robber(p, J, ev, dt) {
      const st = ev.st; if (J.stage !== "hold") { ev.pos = p; if (st.cd > 0 || J.t > 70) { ev.over = true; J.gone = true; leave(p); return; } if (go(p, st.spot, insideOf(p) ? 2.6 : 3.1, dt, 1.0)) { J.stage = "hold"; J.t = 0; st.held = ev; live(ev, rand(4, 7)); H.alarm(p); } return; }
      still(p); p.aimT = 0.5; face(p, st.clerk, dt); if (Math.floor(J.t * 2) !== Math.floor((J.t - dt) * 2)) H.alarm(p); if (J.t > 6) { st.held = null; st.cd = 45; J.done = true; run(p); }
    },
    smasher(p, J, ev, dt) {
      const v = ev.car; if (!vehicles.includes(v) || v.driver || v.wrecked || J.t > 45) { ev.over = true; J.gone = true; leave(p); return; } ev.pos = p;
      if (J.stage !== "hold") { if (go(p, v, 2.6, dt, 2.5)) { J.stage = "hold"; J.t = 0; } return; }
      still(p); face(p, v, dt); p.punchK = 1; if (!v.smashed && J.t > 1) { v.smashed = true; v.alarmT = 14; H.glass(v); live(ev, rand(4, 8)); } if (J.t > 3.6) { J.done = true; run(p); }
    },
    fighter(p, J, ev, dt) {
      let T = null, bd = 1e9; for (const q of ev.crooks) if (q.kind !== p.kind && wantedMan(q) && q.job.stage !== "run") { const d = dist(p, q); if (d < bd) { bd = d; T = q; } }
      const cop = nearestCop(p); if (cop && dist(cop, p) < 26 && sees(p, cop) && Math.random() < 0.6) T = cop; if (!T || ev.t > 34) { run(p); return; }
      J.seeT = (J.seeT || 0) - dt; if (J.seeT <= 0) { J.seeT = 0.25; J.see = sees(p, T); } if (J.see && dist(p, T) < 27) { if (J.dodge > 0) { J.dodge -= dt; go(p, J.dg, 4.4, dt, 0.6); } else { shoot(p, T, dt); if (Math.random() < dt * 0.5) { const q = { x: p.x + rand(-4, 4), z: p.z + rand(-4, 4) }; if (openAt(q.x, q.z)) { J.dg = q; J.dodge = 0.8; } } } } else go(p, T, 4.6, dt, 3);
    },
    tagger(p, J, ev, dt) {
      const S = ev.spot, [x, z] = S.F.at(S.u + S.w * (0.12 + 0.76 * (J.f || 0)), 0.85); ev.pos = p; if (J.stage !== "hold") { if (J.t > 50) { S.used = false; ev.over = true; J.gone = true; leave(p); return; } if (go(p, { x, z }, 2.2, dt, 0.7)) { J.stage = "hold"; J.t = 0; J.art = alleys.start(S); J.f = 0; live(ev, rand(16, 30)); } return; }
      const c = nearestCop(p); if ((c && dist(c, p) < 24 && sees(p, c)) || armedPlayer(p, 6)) { run(p); return; }
      J.f = Math.min(1, J.f + dt / 15); J.art.set(J.f); p.x += (x - p.x) * Math.min(1, dt * 3); p.z += (z - p.z) * Math.min(1, dt * 3); still(p); p.spray = true; p.a = Math.atan2(-S.F.nz, -S.F.nx); H.spray(p, S, J.f, dt); if (J.f >= 1) { p.spray = false; J.done = true; ev.over = true; J.gone = true; leave(p); }
    },
  };
  function freeVictim(V, from) { V.hands = false; V.job = { role: "victim", ev: V.job && V.job.ev }; H.startFlee(V, from, 3.5); }

  // ---------- one person's turn ----------
  function think(p, dt) {
    const J = p.job; if (!J) { leave(p); return; }
    if (J.role === "leave") { J.t += dt; if (go(p, J.to, p.kind === "cop" ? 1.8 : 1.5, dt, 0.5) || J.t > 40) { p.block = J.block; p.s = J.s; p.dir = Math.random() < 0.5 ? 1 : -1; p.state = "walk"; p.job = null; if (!p.speed) p.speed = 1.3; } return; }
    if (J.role === "held") { J.t += dt; still(p); if (!alive(J.by) || J.by.job?.stage === "run" || J.by.state !== "job" || J.t > 25) { freeVictim(p, alive(J.by) ? J.by : { x: p.x + 1, z: p.z }); return; } p.hands = true; face(p, J.by, dt); return; }
    if (J.role === "cop") { copThink(p, dt); return; }
    if (J.role === "victim") { leave(p); return; }
    crookThink(p, dt);
  }
  // knocked over, then up again
  function recover(p) { if (p.job.role === "victim") { H.startFlee(p, { x: p.x - Math.cos(p.a), z: p.z - Math.sin(p.a) }, 2.5); return; } p.state = "job"; if (p.crook && p.beaten) { p.job.stage = "beaten"; p.job.t = 0; } }
  // you stepped in
  function byPlayer(p, dead) {
    const ev = p.job && p.job.ev; if (!ev || p.paid || p.job.gone) return; p.paid = true; live(ev, 5); const last = !ev.crooks.some((q) => alive(q) && q !== p && !q.paid); const cut = ev.type === "shootout" ? 60 : ev.type === "tagging" ? 0 : ev.loot; if (!cut) return;
    H.reward(cut, ev.type === "shootout" ? (last ? "The shooting stops" : "Shooter down") : `You stopped the ${WHO[ev.type]}`, dead);
  }

  function driving(ev, dt) { // a stolen car on the run
    const v = ev.car; if (!vehicles.includes(v)) { ev.driving = false; ev.over = true; return; } ev.driveT += dt; ev.pos = v;
    if (v.driver === "player") { ev.driving = false; ev.over = true; v.thief = null; H.reward(ev.loot, "Stolen car recovered"); return; }
    if (v.wrecked || v.driver !== "ai") { ev.driving = false; ev.over = true; v.thief = null; return; }
    const cop = vehicles.find((c) => c.driver === "cop" && c.mode === "respond" && dist(c, v) < 16); ev.heat = cop ? ev.heat + dt : Math.max(0, ev.heat - dt * 0.3);
    if (ev.heat > 7 || v.hp < 30) { v.driver = null; v.mode = "traffic"; v.thief = null; v.stun = 0; H.setDriverMesh(v, null); ev.driving = false; const x = v.x + Math.sin(v.a) * 2.3, z = v.z - Math.cos(v.a) * 2.3, ok = openAt(x, z), p = crook(ok ? { x, z } : { x: v.x - Math.sin(v.a) * 2.3, z: v.z + Math.cos(v.a) * 2.3 }, ev, "jacker", Math.random() < 0.5); run(p); if (dist(p, H.playerPos()) < 110) note("The car thief is running for it"); return; }
    if (ev.driveT > 80 && !vehicles.some((c) => c.driver === "cop" && dist(c, v) < 110)) { v.mode = "traffic"; v.thief = null; ev.driving = false; ev.over = true; ev.away = true; }
  }
  function close(ev) { for (const v of ev.units) if (vehicles.includes(v) && v.mode === "respond") { v.mode = "traffic"; v.node = null; v.hunt = null; } if (ev.st && ev.st.held === ev) ev.st.held = null; if (ev.victim && ev.victim.job?.role === "held") freeVictim(ev.victim, ev.victim); if (ev.victim) ev.victim.keep = false; }
  function update(dt, busy) {
    const P = H.playerPos();
    for (let k = events.length - 1; k >= 0; k--) {
      const ev = events[k]; ev.t += dt; if (ev.driving) driving(ev, dt); dispatch(ev, dt);
      const left = ev.crooks.some((p) => alive(p) && !p.out && p.job && !p.job.gone), far = dist(ev.pos, P) > 240;
      if (far) { for (const p of [...ev.crooks, ...ev.cops]) if (alive(p)) drop(p); if (ev.driving && vehicles.includes(ev.car)) { ev.car.mode = "traffic"; ev.car.thief = null; } for (const v of ev.units) if (vehicles.includes(v) && v.driver === null) v.home = null; }
      if (far || (!left && !ev.driving) || ev.t > 170) { if (!far && ev.t > 170) for (const p of ev.crooks) if (alive(p) && p.job && !p.job.gone) { p.job.gone = true; leave(p); } if (!far && ev.away && ev.live && !ev.told && dist(ev.pos, P) < 140 && ev.type !== "tagging") { ev.told = true; note("The " + WHO[ev.type] + " got away"); } close(ev); events.splice(k, 1); }
    }
    for (const v of vehicles) if (v.alarmT > 0) { v.alarmT -= dt; H.carAlarm(v); }
    // somebody is always up to something
    nextT -= dt; if (nextT <= 0 && !busy) { nextT = 2; if (events.length < 2) { const order = ["mugging", "mugging", "carjack", "store", "smash", "tagging", "tagging", "shootout"].filter((t) => t !== last).sort(() => Math.random() - 0.5); for (const t of order) if (begin(t)) { nextT = rand(12, 26); break; } } }
    // and a few people just hang about in the alleys
    loiterT -= dt; if (loiterT <= 0) { loiterT = 4; if (peds.filter((p) => p.loiter && p.state === "guard").length < 5) { const A = around(alleys.list.map((a) => ({ x: a.x + a.w / 2, z: a.z + a.d / 2, a })), 35, 130); if (A) { const n = Math.random() < 0.6 ? 2 : 1, q = alleyPoint(A.a, rand(0.2, 0.8), 0.2); if (hidden(q.x, q.z, 35)) for (let k = 0; k < n; k++) { const p = spawnPed(q.x, q.z); p.x = q.x + (k ? (A.a.v ? 0.15 : 1.15) : 0); p.z = q.z + (k ? (A.a.v ? 1.15 : 0.15) : 0); p.a = n > 1 ? Math.atan2((k ? -1 : 1) * (A.a.v ? 1.15 : 0.15), (k ? -1 : 1) * (A.a.v ? 0.15 : 1.15)) : A.a.v ? 0 : Math.PI / 2; p.state = "guard"; p.loiter = true; p.speed = 1.4; } } } }
  }
  return { events, think, recover, byPlayer, leave, begin, update, findPath, openAt, START, reset() { for (const ev of events) for (const p of [...ev.crooks, ...ev.cops]) if (alive(p)) drop(p); for (const ev of events) close(ev); events.length = 0; nextT = 12; } };
}
