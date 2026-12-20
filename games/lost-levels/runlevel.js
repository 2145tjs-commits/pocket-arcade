// Level ! — Run For Your Life.
// About ten kilometres of hospital corridor, streamed a chunk at a time like every other level: long straights broken by
// sharp dog-leg turns. The alarm starts the moment you arrive; a few seconds later the footsteps start, and then the
// doors behind you burst and they come. Every cell is generated from the level seed, so the same run rebuilds the same
// way after a respawn. Fire doors every ~340 m are checkpoints: pass one and it swings shut behind you, and the horde has
// to batter it down.
import { createHorde } from './horde.js';

const mulberry = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;

// which creatures, how many of each in a hundred, and how they run
const CAST = [
  { d: 0, w: 34, vmax: 6.2, stride: 2.05, reach: [0.4, 1], tw: 0.25, tilt: 0.15, crawl: 0 }, // sprinter
  { d: 1, w: 20, vmax: 5.9, stride: 1.55, reach: [0, 0.2], tw: 0.35, tilt: 0.1, crawl: 1, climbs: true }, // crawler
  { d: 2, w: 10, vmax: 5.4, stride: 2.3, reach: [0.2, 0.6], tw: 0.15, tilt: 0.1, crawl: 0 }, // brute
  { d: 3, w: 21, vmax: 5.8, stride: 1.95, reach: [0, 0.5], tw: 1, tilt: 0.95, crawl: 0 }, // twitcher
  { d: 4, w: 15, vmax: 6.7, stride: 1.25, reach: [0.3, 0.9], tw: 0.6, tilt: 0.3, crawl: 0, climbs: true }, // skitter
];

export function createRunLevel(G) {
  const { THREE } = G;
  const R = {
    seed: -1, cells: [], key: new Map(), din: [], dout: [], corner: [], s0: null, total: 0, wards: [], fakes: new Set(),
    cp: -1, obstCache: new Map(), doorState: new Map(), doorObjs: new Map(), beacons: new Map(), leaks: new Map(),
  };
  const T = 0.11; // wall half-thickness, as the game builds them
  const cs = () => G.L().cs, wh = () => G.L().wh, W = () => cs() / 2 - T;
  const kOf = (i, j) => { const v = R.key.get((i + 50000) * 100000 + (j + 50000)); return v === undefined ? -1 : v; };

  /* ================= the route ================= */
  function buildPath(seed) {
    if (R.seed === seed && R.cells.length) return;
    R.seed = seed; R.cells = []; FR.length = 0; R.key.clear(); R.obstCache.clear(); R.doorState.clear(); R.fakes.clear(); R.leaks.clear();
    const rnd = mulberry(seed * 9301 + 77), cells = R.cells;
    let i = -4, j = 0; const push = () => { R.key.set((i + 50000) * 100000 + (j + 50000), cells.length); cells.push([i, j]); };
    push(); while (i < 44) { i++; push(); }
    const TARGET = 2950; // ~10 km at 3.4 m a cell
    while (cells.length < TARGET) {
      const dj = rnd() < 0.5 ? 1 : -1, n = 2 + Math.floor(rnd() * 3);
      for (let k = 0; k < n; k++) { j += dj; push(); }
      const len = 20 + Math.floor(rnd() * 44);
      for (let k = 0; k < len && cells.length < TARGET; k++) { i++; push(); }
    }
    for (let k = 0; k < 6; k++) { i++; push(); } // the last stretch is straight, to the doors out
    const n = cells.length; R.din = new Array(n); R.dout = new Array(n); R.corner = new Uint8Array(n); R.s0 = new Float64Array(n + 1);
    for (let k = 0; k < n; k++) {
      R.din[k] = k ? [cells[k][0] - cells[k - 1][0], cells[k][1] - cells[k - 1][1]] : [1, 0];
      R.dout[k] = k < n - 1 ? [cells[k + 1][0] - cells[k][0], cells[k + 1][1] - cells[k][1]] : [1, 0];
      R.corner[k] = R.din[k][0] !== R.dout[k][0] || R.din[k][1] !== R.dout[k][1] ? 1 : 0;
    }
    const c = cs();
    for (let k = 0; k < n; k++) R.s0[k + 1] = R.s0[k] + (R.corner[k] ? (Math.PI / 4) * c : c);
    R.total = R.s0[n];
    // fire doors: about every hundred cells, on a straight with no turn within three cells either side
    R.wards = [];
    for (let w = 100; w < n - 20; w += 100) { let k = w; while (k < n - 20 && !straightRun(k, 3)) k++; if (k < n - 20) R.wards.push(k); }
    // a locked "EXIT" in the wall straight ahead at some turns: the way on is round the corner
    for (let k = 50; k < n - 10; k++) if (R.corner[k] && R.din[k][0] === 1 && G.chash(311, cells[k][0], cells[k][1]) < 0.55) R.fakes.add(k);
  }
  const straightRun = (k, m) => { for (let q = k - m; q <= k + m; q++) if (q < 0 || q >= R.cells.length || R.corner[q]) return false; return true; };
  const wardAt = (k) => R.wards.indexOf(k);
  const nearWard = (k, m) => R.wards.some((w) => Math.abs(w - k) <= m);

  // the frame of a cell: entry point, direction along it (T) and the normal to its left (N)
  const FR = [];
  function frame(k) { return FR[k] || (FR[k] = frameNew(k)); }
  function frameNew(k) {
    const [i, j] = R.cells[k], c = cs(), din = R.din[k], dout = R.dout[k];
    const cx = (i + 0.5) * c, cz = (j + 0.5) * c, tx = din[0], tz = din[1];
    return { k, i, j, cx, cz, tx, tz, nx: -tz, nz: tx, ex: cx - tx * c / 2, ez: cz - tz * c / 2, corner: R.corner[k], ox: dout[0], oz: dout[1] };
  }
  const L2W = (C, a, u, y) => [C.ex + C.tx * a + C.nx * u, y, C.ez + C.tz * a + C.nz * u];
  // a point on the centreline, s metres along, u metres to the left; with the tangent there
  const _pp = { x: 0, z: 0, tx: 1, tz: 0, k: 0 };
  function findK(s) { let lo = 0, hi = R.cells.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (R.s0[m] <= s) lo = m; else hi = m - 1; } return lo; }
  function posAt(s, u, out = _pp) {
    const n = R.cells.length, c = cs();
    if (s <= 0) { const F = frame(0); out.x = F.ex + F.tx * s + F.nx * u; out.z = F.ez + F.tz * s + F.nz * u; out.tx = F.tx; out.tz = F.tz; out.k = 0; return out; }
    if (s >= R.total) { const F = frame(n - 1); const a = c + (s - R.total); out.x = F.ex + F.tx * a + F.nx * u; out.z = F.ez + F.tz * a + F.nz * u; out.tx = F.tx; out.tz = F.tz; out.k = n - 1; return out; }
    const k = findK(s), t = s - R.s0[k], F = frame(k);
    if (!F.corner) { out.x = F.ex + F.tx * t + F.nx * u; out.z = F.ez + F.tz * t + F.nz * u; out.tx = F.tx; out.tz = F.tz; out.k = k; return out; }
    const r = c / 2, th = t / r, ox = F.ex + F.ox * r, oz = F.ez + F.oz * r, co = Math.cos(th), si = Math.sin(th);
    const px = ox - F.ox * r * co + F.tx * r * si, pz = oz - F.oz * r * co + F.tz * r * si;
    const tx = F.ox * si + F.tx * co, tz = F.oz * si + F.tz * co;
    out.x = px - tz * u; out.z = pz + tx * u; out.tx = tx; out.tz = tz; out.k = k; return out;
  }
  // where a world point sits along the route: s and u
  function project(x, z) {
    const c = cs(); let i = Math.floor(x / c), j = Math.floor(z / c), k = kOf(i, j);
    if (k < 0) { let bd = 1e9; for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { const q = kOf(i + di, j + dj); if (q >= 0) { const d = Math.hypot((i + di + 0.5) * c - x, (j + dj + 0.5) * c - z); if (d < bd) { bd = d; k = q; } } } }
    if (k < 0) return { s: 0, u: 0, k: 0 };
    const F = frame(k);
    if (!F.corner) { const dx = x - F.ex, dz = z - F.ez; return { s: R.s0[k] + clamp(dx * F.tx + dz * F.tz, 0, c), u: dx * F.nx + dz * F.nz, k }; }
    const r = c / 2, ox = F.ex + F.ox * r, oz = F.ez + F.oz * r, vx = x - ox, vz = z - oz;
    const th = clamp(Math.atan2(vx * F.tx + vz * F.tz, -(vx * F.ox + vz * F.oz)), 0, Math.PI / 2), p = posAt(R.s0[k] + th * r, 0, {});
    return { s: R.s0[k] + th * r, u: (x - p.x) * -p.tz + (z - p.z) * p.tx, k };
  }

  /* ================= walls and light ================= */
  function wall(kind, i, j) { const a = kOf(i, j), b = kind === 0 ? kOf(i + 1, j) : kOf(i, j + 1); return !(a >= 0 && b >= 0 && Math.abs(a - b) === 1); }
  // ceiling tubes: most still work, some are dead, plenty flicker
  function light(i, j) {
    const k = kOf(i, j); if (k < 0) return null;
    if (G.chash(33, i, j) > 0.62 && k > 6) return null;
    return { off: k > 6 && G.chash(32, i, j) < 0.2, flicker: G.chash(34, i, j) < 0.3 };
  }
  const RED = [1, 0.1, 0.06], TUBE = [0.78, 0.86, 0.95];
  const lampSide = (k) => (k & 2 ? 1 : -1);
  const hasLamp = (k) => !R.corner[k] && (k & 1) === 0;
  const hasBeacon = (k) => !R.corner[k] && k % 4 === 2;
  // the lights baked into the walls and floor: tubes (white), emergency lamps and beacons (red)
  function bakeLights(i, j) {
    const k = kOf(i, j); if (k < 0) return [];
    const out = [], F = frame(k), c = cs(), h = wh(), li = light(i, j);
    if (li && !li.off) {
      const I = li.flicker ? 0.9 : 1.6, x = F.cx, z = F.cz + 0.3;
      out.push({ x, y: h - 0.05, z, I, R: 8, r0: 1.5, col: TUBE }, { x, y: 0.04, z, I: I * 0.28, R: 6.5, r0: 2.4, col: [0.55, 0.57, 0.6], bounce: true });
    }
    if (hasLamp(k)) { const s = lampSide(k), p = L2W(F, c / 2, s * (W() - 0.22), 2.36); out.push({ x: p[0], y: p[1], z: p[2], I: 2.3, R: 8.5, r0: 1.1, col: RED }); }
    if (hasBeacon(k)) { const p = L2W(F, c - 0.4, 0, h - 0.2); out.push({ x: p[0], y: p[1], z: p[2], I: 1.2, R: 9, r0: 1.5, col: RED }); }
    if (R.fakes.has(k)) { const p = L2W(F, c - 0.5, 0, 2.6); out.push({ x: p[0], y: p[1], z: p[2], I: 1.4, R: 6, r0: 1, col: [1, 0.55, 0.5] }); }
    return out;
  }

  /* ================= obstacles ================= */
  // Each straight cell may hold one obstacle across the hall, plus clutter along the walls. Modes:
  //   block: you can't pass through it (go round); trip: low enough to jump (you stumble if you don't);
  //   low: hangs to 1.1-1.2 m (crouch or slide under); soft: curtains you push through; slip: a wet floor.
  // Every obstacle leaves a way past: a lane at least 0.95 m wide, a jump of 0.42 m or less, or a duck under 1.12 m.
  const TYPES = ['bed', 'wheelchair', 'cart', 'cabinet', 'stretcher', 'ceiling', 'wires', 'barricade', 'door', 'curtain', 'spill', 'equipment'];
  function obst(k) {
    let o = R.obstCache.get(k); if (o) return o;
    o = genObst(k); R.obstCache.set(k, o); if (R.obstCache.size > 600) R.obstCache.delete(R.obstCache.keys().next().value); return o;
  }
  function genObst(k) {
    const out = [], n = R.cells.length; if (k < 0 || k >= n) return out;
    const [i, j] = R.cells[k], h = (q) => G.chash(300 + q, i, j), Wd = W(), c = cs();
    if (R.corner[k]) return out;
    // clutter along the walls (props): equipment against the wall, never more than half a metre out
    for (const s of [1, -1]) {
      const r = h(s > 0 ? 40 : 41); if (r > 0.34 || k < 6) continue;
      const doorA = doorAt(k, s), a0 = doorA < c / 2 ? 2.15 : 0.35, a1 = a0 + 0.9;
      out.push({ type: r < 0.1 ? 'iv' : r < 0.18 ? 'monitor' : r < 0.25 ? 'oxygen' : 'hamper', mode: 'block', prop: true, s, a0, a1, u0: s > 0 ? Wd - 0.48 : -Wd, u1: s > 0 ? Wd : -Wd + 0.48, y0: 0, y1: 1.4 });
    }
    if (k < 10 || k > n - 6 || R.corner[k - 1] || R.corner[k + 1] || nearWard(k, 4) || R.fakes.has(k + 1) || R.fakes.has(k - 1)) return out;
    const inten = clamp(k / (n * 0.8), 0, 1), p = 0.34 + 0.3 * inten;
    if (h(0) > p) return out;
    const r = h(1), s = h(2) < 0.5 ? -1 : 1;
    // later on, more of the hall has come down
    const wts = [10, 7, 7, 8, 7, 4 + 8 * inten, 5 + 5 * inten, 4 + 7 * inten, 5, 5, 6, 6];
    let tot = wts.reduce((a, b) => a + b), pick = r * tot, ty = 0; while (pick > wts[ty]) { pick -= wts[ty]; ty++; }
    const type = TYPES[ty], uc = (h(3) - 0.5) * 1.6;
    for (const q of out) if (q.prop && type !== 'spill' && type !== 'curtain') { q.a0 = q.a0 < 1 ? 0.3 : 2.5; q.a1 = q.a0 + 0.6; } // keep wall clutter clear of the main obstacle's lane
    const B = (mode, a0, a1, u0, u1, y0, y1) => out.push({ type, mode, s, uc, a0, a1, u0: Math.min(u0, u1), u1: Math.max(u0, u1), y0, y1 });
    switch (type) {
      case 'bed': B('block', 0.6, 2.8, s * 0.25, s * Wd, 0, 1.0); break;
      case 'wheelchair': B('block', 1.22, 1.98, uc - 0.42, uc + 0.42, 0, 0.66); break;
      case 'cart': B('block', 1.25, 2.25, s * 0.55, s * 1.25, 0, 0.62); break;
      case 'cabinet': B('trip', 1.4, 1.86, -Wd, Wd, 0, 0.4); break;
      case 'stretcher': B('trip', 1.5, 2.05, -Wd, Wd, 0, 0.36); break;
      case 'ceiling': B('low', 1.6, 2.35, -Wd, Wd, 1.13, 3.2); break;
      case 'wires': B('low', 1.45, 1.85, -Wd, Wd, 1.2, 3.2); break;
      case 'barricade': B('block', 1.1, 2.1, -s * 0.52, s * Wd, 0, 1.4); break;
      case 'door': B('block', 0.75, 1.9, s * 0.7, s * Wd, 0, 2.1); break;
      case 'curtain': B('soft', 1.62, 1.78, -Wd, Wd, 0.3, 3.0); break;
      case 'spill': B('slip', 0.9, 2.5, uc - 0.65, uc + 0.65, 0, 0.05); break;
      case 'equipment': B('block', 1.0, 2.3, s * 0.78, s * Wd, 0, 1.6); break;
    }
    return out;
  }
  // world-space boxes of a cell's obstacles
  function obstBoxes(k) {
    const F = frame(k), list = obst(k), out = [];
    for (const o of list) { const p = L2W(F, o.a0, o.u0, 0), q = L2W(F, o.a1, o.u1, 0); out.push({ o, x0: Math.min(p[0], q[0]), x1: Math.max(p[0], q[0]), z0: Math.min(p[2], q[2]), z1: Math.max(p[2], q[2]) }); }
    return out;
  }
  const doorAt = (k, s) => (G.chash(s > 0 ? 330 : 331, R.cells[k][0], R.cells[k][1]) < 0.5 ? 0.95 : 2.45);

  /* ================= player collision ================= */
  // returns the corrected position and what was touched: trip/soft/slip; feet = how high the feet are, top = head height
  const hit = { trip: null, soft: false, slip: false, low: false };
  function collide(px, pz, r, feet, top) {
    hit.trip = null; hit.soft = false; hit.slip = false; hit.low = false;
    const pr = project(px, pz);
    for (let k = pr.k - 1; k <= pr.k + 1; k++) {
      if (k < 0 || k >= R.cells.length) continue;
      for (const b of obstBoxes(k)) {
        const o = b.o, inside = px > b.x0 - r && px < b.x1 + r && pz > b.z0 - r && pz < b.z1 + r;
        if (!inside) continue;
        if (o.mode === 'trip') { if (feet < o.y1 - 0.03) hit.trip = o; continue; }
        if (o.mode === 'soft') { hit.soft = true; continue; }
        if (o.mode === 'slip') { if (px > b.x0 && px < b.x1 && pz > b.z0 && pz < b.z1) hit.slip = true; continue; }
        if (o.mode === 'low') { if (feet + top <= o.y0) { hit.low = true; continue; } }
        else if (feet >= o.y1 - 0.02) continue;
        const x0 = b.x0 - r, x1 = b.x1 + r, z0 = b.z0 - r, z1 = b.z1 + r, dl = px - x0, dr = x1 - px, db = pz - z0, df = z1 - pz, m = Math.min(dl, dr, db, df);
        if (m === dl) px = x0; else if (m === dr) px = x1; else if (m === db) pz = z0; else pz = z1;
      }
      // a fire door that has shut
      const w = wardAt(k); if (w >= 0) { const st = R.doorState.get(k); if (st && st.ang < 0.6) { const F = frame(k), p = L2W(F, cs() / 2 - 0.04, -W(), 0), q = L2W(F, cs() / 2 + 0.04, W(), 0);
        const x0 = Math.min(p[0], q[0]) - r, x1 = Math.max(p[0], q[0]) + r, z0 = Math.min(p[2], q[2]) - r, z1 = Math.max(p[2], q[2]) + r;
        if (px > x0 && px < x1 && pz > z0 && pz < z1) { const dl = px - x0, dr = x1 - px, db = pz - z0, df = z1 - pz, m = Math.min(dl, dr, db, df); if (m === dl) px = x0; else if (m === dr) px = x1; else if (m === db) pz = z0; else pz = z1; } } }
    }
    return [px, pz];
  }
  // standing up under something low? (you stay down until you're clear)
  function underLow(px, pz) {
    const pr = project(px, pz);
    for (let k = pr.k - 1; k <= pr.k + 1; k++) { if (k < 0 || k >= R.cells.length) continue; for (const b of obstBoxes(k)) if (b.o.mode === 'low' && px > b.x0 - 0.15 && px < b.x1 + 0.15 && pz > b.z0 - 0.15 && pz < b.z1 + 0.15) return true; }
    return false;
  }

  /* ================= building a cell ================= */
  const H_ = {}; // the game's geometry helpers, bound in decor()
  function lbox(b, C, a0, a1, u0, u1, y0, y1, k = 0.9) { const p = L2W(C, a0, u0, 0), q = L2W(C, a1, u1, 0); G.box3(b, Math.min(p[0], q[0]), y0, Math.min(p[2], q[2]), Math.max(p[0], q[0]), y1, Math.max(p[2], q[2]), k); }
  function lcyl(b, C, a0, u0, y0, a1, u1, y1, r, k = 0.9) { const p = L2W(C, a0, u0, y0), q = L2W(C, a1, u1, y1); G.cylinder(b, p[0], p[1], p[2], q[0], q[1], q[2], r, k); }
  // a quad given by four local points and a local normal (along, left, up); turned to face its normal
  function lquad(b, C, P, n, uv = [[0, 0], [1, 0], [1, 1], [0, 1]], k = 0.9) {
    const wp = P.map((q) => L2W(C, q[0], q[1], q[2])), wn = [C.tx * n[0] + C.nx * n[1], n[2], C.tz * n[0] + C.nz * n[1]];
    G.quadN(b, wp, wn, uv, typeof k === 'number' ? [k, k, k, k] : k);
  }
  // a flat irregular decal on the floor (spills, blood, dust): a fan of quads round a centre
  function floorDecal(b, C, a, u, ra, ru, seed, y = 0.006, k = 1) {
    const n = 12, pts = [];
    for (let q = 0; q < n; q++) { const th = (q / n) * TAU, rr = 0.65 + 0.35 * G.chash(seed + q, C.i, C.j) + 0.15 * Math.sin(th * 3 + seed); pts.push([a + Math.cos(th) * ra * rr, u + Math.sin(th) * ru * rr, y]); }
    for (let q = 0; q < n; q++) { const A = [a, u, y], P1 = pts[q], P2 = pts[(q + 1) % n];
      lquad(b, C, [A, P1, P2, P2], [0, 0, 1], [[0.5, 0.5], [0.5 + (P1[0] - a) / (ra * 2.6), 0.5 + (P1[1] - u) / (ru * 2.6)], [0.5 + (P2[0] - a) / (ra * 2.6), 0.5 + (P2[1] - u) / (ru * 2.6)], [0.5 + (P2[0] - a) / (ra * 2.6), 0.5 + (P2[1] - u) / (ru * 2.6)]], k); }
  }
  // a wall-mounted decal (stains, smears, claw marks), u = the wall's side
  function wallDecal(b, C, a, y, w, hgt, s, k = 1) {
    const u = s * (W() - 0.006);
    lquad(b, C, [[a - w / 2, u, y - hgt / 2], [a + w / 2, u, y - hgt / 2], [a + w / 2, u, y + hgt / 2], [a - w / 2, u, y + hgt / 2]], [0, -s, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], k);
  }

  // B: the chunk's builders; i, j the cell
  function decor(B, i, j, lightsOut, items, picked, grp) {
    const k = kOf(i, j); if (k < 0) return;
    const C = frame(k), c = cs(), h = wh(), Wd = W(), hs = (q) => G.chash(400 + q, i, j), n = R.cells.length, inten = clamp(k / (n * 0.8), 0, 1);
    // handrails on every wall of the cell, broken where a door is
    const sides = C.corner ? [] : [1, -1];
    for (const s of sides) {
      const da = doorAt(k, s), u = s * (Wd - 0.075), runs = [[0, da - 0.62], [da + 0.62, c]];
      for (const [a0, a1] of runs) { if (a1 - a0 < 0.2) continue; lcyl(B.steel, C, a0, u, 0.92, a1, u, 0.92, 0.024, 0.85);
        for (const ab of [a0 + 0.12, a1 - 0.12]) lbox(B.steel, C, ab - 0.025, ab + 0.025, s * (Wd - 0.075), s * Wd, 0.88, 0.92, 0.7); }
      // a vinyl bumper strip below the rail
      lbox(B.rubber, C, 0, c, s * (Wd - 0.012), s * Wd, 0.28, 0.36, 0.7);
    }
    if (C.corner) { // corner rails on the two outer walls (the walls on the far side of the turn)
      for (const [dx, dz] of [[C.tx, C.tz], [-C.ox, -C.oz]]) {
        const ux = -dz, uz = dx, ex = C.cx + dx * (c / 2 - T - 0.075), ez = C.cz + dz * (c / 2 - T - 0.075);
        G.cylinder(B.steel, ex - ux * (c / 2 - 0.2), 0.92, ez - uz * (c / 2 - 0.2), ex + ux * (c / 2 - 0.2), 0.92, ez + uz * (c / 2 - 0.2), 0.024, 0.85);
      }
    }
    // doors along both walls: veneer leaves in painted steel frames, a narrow wired window, a kick plate and a number
    for (const s of (wardAt(k) >= 0 ? [] : sides)) {
      const da = doorAt(k, s), u0 = s * Wd, u1 = s * (Wd - 0.04), hd = 2.12, broken = G.chash(332, i, j * 3 + s) < 0.06 + 0.1 * inten;
      lbox(B.sheet, C, da - 0.6, da - 0.54, s * (Wd - 0.06), u0, 0, hd + 0.08, 0.8); lbox(B.sheet, C, da + 0.54, da + 0.6, s * (Wd - 0.06), u0, 0, hd + 0.08, 0.8);
      lbox(B.sheet, C, da - 0.6, da + 0.6, s * (Wd - 0.06), u0, hd, hd + 0.08, 0.8);
      if (broken) { // the leaf is gone: the room behind is dark, a couple of boards nailed across
        lbox(B.rubber, C, da - 0.54, da + 0.54, s * (Wd - 0.005), u0, 0, hd, 0.12);
        for (const [y, tl] of [[0.7, 0.08], [1.45, -0.1]]) lquad(B.veneer, C, [[da - 0.62, s * (Wd - 0.07), y - 0.07 - tl], [da + 0.62, s * (Wd - 0.07), y - 0.07 + tl], [da + 0.62, s * (Wd - 0.07), y + 0.07 + tl], [da - 0.62, s * (Wd - 0.07), y + 0.07 - tl]], [0, -s, 0], [[0, 0], [2, 0], [2, 0.25], [0, 0.25]], 0.7);
      } else {
        lbox(B.veneer, C, da - 0.53, da + 0.53, u1, u0, 0.01, hd, 0.95);
        lbox(B.rubber, C, da + 0.18, da + 0.32, s * (Wd - 0.045), u1, 1.3, 1.9, 0.18); // the vision panel
        lbox(B.steel, C, da - 0.52, da + 0.52, s * (Wd - 0.047), u1, 0.02, 0.27, 0.75); // kick plate
        lcyl(B.steel, C, da - 0.42, s * (Wd - 0.1), 1.02, da - 0.3, s * (Wd - 0.1), 1.02, 0.014, 0.95);
        lcyl(B.steel, C, da - 0.42, s * (Wd - 0.04), 1.02, da - 0.42, s * (Wd - 0.1), 1.02, 0.012, 0.9);
      }
      lbox(B.sheet, C, da + 0.68, da + 0.9, s * (Wd - 0.015), u0, 1.55, 1.68, 0.95); lbox(B.rubber, C, da + 0.71, da + 0.87, s * (Wd - 0.017), s * (Wd - 0.014), 1.58, 1.65, 0.3); // room number plate
    }
    // red emergency lamps on alternate walls; tube fittings come from the game's own ceiling code
    if (hasLamp(k)) {
      const s = lampSide(k), a = c / 2;
      lbox(B.sheet, C, a - 0.17, a + 0.17, s * (Wd - 0.09), s * Wd, 2.28, 2.46, 0.8);
      lbox(B.red, C, a - 0.14, a + 0.14, s * (Wd - 0.105), s * (Wd - 0.09), 2.3, 2.44, 1);
      const p = L2W(C, a, s * (Wd - 0.22), 2.36);
      lightsOut.push({ x: p[0], y: p[1], z: p[2], off: false, flicker: false, start: 0, count: 0, phase: G.chash(34, i, j) * 100, level: 1, red: true, col: [1, 0.09, 0.05], pk: 1.25, mesh: null });
    }
    // a rotating beacon on the ceiling
    if (hasBeacon(k)) {
      const a = c - 0.4; lcyl(B.steel, C, a, 0, h - 0.06, a, 0, h, 0.11, 0.6);
      for (let q = 0; q < 6; q++) { const y0 = h - 0.06 - q * 0.022, y1 = y0 - 0.022, r0 = 0.085 * Math.cos((q / 6) * 1.3), r1 = 0.085 * Math.cos(((q + 1) / 6) * 1.3);
        for (let m = 0; m < 10; m++) { const t0 = (m / 10) * TAU, t1 = ((m + 1) / 10) * TAU;
          lquad(B.red, C, [[a + Math.cos(t0) * r0, Math.sin(t0) * r0, y0], [a + Math.cos(t1) * r0, Math.sin(t1) * r0, y0], [a + Math.cos(t1) * r1, Math.sin(t1) * r1, y1], [a + Math.cos(t0) * r1, Math.sin(t0) * r1, y1]], [Math.cos((t0 + t1) / 2), Math.sin((t0 + t1) / 2), -0.4], undefined, 0.7); } }
      const p = L2W(C, a, 0, h - 0.13); R.beacons.set(k, { x: p[0], y: p[1], z: p[2], ph: G.chash(35, i, j) * TAU });
    }
    // EXIT signs hang every third cell, lit, facing both ways along the hall
    if (!C.corner && k % 3 === 0) {
      const a = 0.42, u0 = -0.33, u1 = 0.33, y0 = h - 0.5, y1 = h - 0.27;
      lcyl(B.steel, C, a, -0.24, y1, a, -0.24, h, 0.008, 0.8); lcyl(B.steel, C, a, 0.24, y1, a, 0.24, h, 0.008, 0.8);
      lbox(B.sheet, C, a - 0.03, a + 0.03, u0 - 0.02, u1 + 0.02, y0 - 0.02, y1 + 0.02, 0.85);
      lquad(B.sign, C, [[a + 0.031, u1, y0], [a + 0.031, u0, y0], [a + 0.031, u0, y1], [a + 0.031, u1, y1]], [1, 0, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], 1);
      lquad(B.sign, C, [[a - 0.031, u0, y0], [a - 0.031, u1, y0], [a - 0.031, u1, y1], [a - 0.031, u0, y1]], [-1, 0, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], 1);
    }
    // pipes along the top of one wall in long runs; some leak, staining the wall and pooling on the floor
    const run = Math.floor(k / 11), pipeOn = G.chash(340, run, 7) < 0.55, ps = G.chash(341, run, 7) < 0.5 ? 1 : -1;
    if (pipeOn && !C.corner) {
      const u = ps * (Wd - 0.13), y = h - 0.16; lcyl(B.pipe, C, 0, u, y, c, u, y, 0.055, 0.85); lcyl(B.pipe, C, 0, u + -ps * 0.13, y + 0.05, c, u - ps * 0.13, y + 0.05, 0.03, 0.7);
      for (const a of [0.6, 2.3]) lbox(B.steel, C, a - 0.02, a + 0.02, u - 0.07, ps * Wd, y + 0.05, h, 0.6);
      lcyl(B.pipe, C, 1.6, u, y, 1.64, u, y, 0.068, 1.1); // a coupling
      if (hs(5) < 0.14 + 0.1 * inten) { wallDecal(B.leak, C, 1.6, h * 0.55, 0.9 + hs(6) * 0.6, h * 0.9, ps, 1); floorDecal(B.spill, C, 1.6, ps * (Wd - 0.55), 0.7, 0.45, 50, 0.004, 1); R.leaks.set(k, L2W(C, 1.6, u, y - 0.06)); }
    }
    // a conduit tray on the other wall, broken open here and there
    if (!C.corner && G.chash(342, run, 3) < 0.45) { const u = -ps * (Wd - 0.07), y = h - 0.32; lbox(B.steel, C, 0, c, u - 0.03, u + 0.03, y, y + 0.05, 0.55);
      if (hs(7) < 0.25) for (let q = 0; q < 3; q++) { const a = 0.8 + q * 0.5 + hs(8 + q) * 0.3, dr = 0.5 + hs(11 + q) * 0.9; lcyl(B.rubber, C, a, u, y, a + 0.15, u + ps * 0.08, y - dr * 0.6, 0.009, 0.5); lcyl(B.rubber, C, a + 0.15, u + ps * 0.08, y - dr * 0.6, a + 0.05, u + ps * 0.12, y - dr, 0.009, 0.5); } }
    // the ceiling's missing tiles: cables spilling out of the void above
    const hole = G.ceilHole(i, j, i * c, j * c);
    if (hole) for (let q = 0; q < 4; q++) {
      const x0 = hole.x + (hs(20 + q) - 0.5) * 0.4, z0 = hole.z + (hs(24 + q) - 0.5) * 0.4, drop = 0.4 + hs(28 + q) * 0.9, sx = (hs(32 + q) - 0.5) * 0.5, sz = (hs(36 + q) - 0.5) * 0.5;
      G.cylinder(B.rubber, x0, h + 0.1, z0, x0 + sx * 0.5, h - drop * 0.6, z0 + sz * 0.5, 0.008, 0.45); G.cylinder(B.rubber, x0 + sx * 0.5, h - drop * 0.6, z0 + sz * 0.5, x0 + sx, h - drop, z0 + sz, 0.008, 0.45);
    }
    // damage that grows the further you get: smears, claw marks, blood on the floor
    if (!C.corner && hs(40) < 0.12 + 0.35 * inten) { const s = hs(41) < 0.5 ? 1 : -1; wallDecal(B.blood, C, 0.6 + hs(42) * 2.2, 0.9 + hs(43) * 0.8, 0.5 + hs(44) * 0.8, 0.35 + hs(45) * 0.7, s, 0.9); }
    if (!C.corner && hs(46) < 0.08 + 0.3 * inten) floorDecal(B.blood, C, 0.5 + hs(47) * 2.4, (hs(48) - 0.5) * 2, 0.35 + hs(49) * 0.5, 0.25 + hs(50) * 0.4, 70, 0.005, 0.85);
    if (!C.corner && hs(51) < 0.2) floorDecal(B.dust, C, 0.5 + hs(52) * 2.4, (hs(53) - 0.5) * 2.2, 0.5 + hs(54) * 0.5, 0.4 + hs(55) * 0.4, 80, 0.003, 0.9);
    // the obstacles themselves
    for (const o of obst(k)) buildObstacle(B, C, o, k);
    // a locked EXIT in the wall straight ahead of a turn: the real way on is round the corner
    if (R.fakes.has(k)) fakeExit(B, C);
    // the start: the double doors they come through
    if (k === 0) grp.add(doorPair(C, 0.02, true));
    // fire doors: checkpoints
    const w = wardAt(k);
    if (w >= 0) {
      const a = c / 2; lbox(B.wall, C, a - 0.1, a + 0.1, -Wd, Wd, 2.5, h, 0.85); lbox(B.trim, C, a - 0.11, a + 0.11, -Wd, Wd, 2.44, 2.5, 0.8);
      for (const s of [1, -1]) lbox(B.trim, C, a - 0.11, a + 0.11, s * (Wd - 0.08), s * Wd, 0, 2.5, 0.8);
      grp.add(doorPair(C, a, false, k));
      grp.add(wardPlaque(C, w));
    }
    // something to keep you going: an energy bar, a can, a bottle of almond water
    if (k > 8 && k < n - 4 && k % 13 === 7 && !C.corner) {
      const blocked = obst(k).some((o) => !o.prop && o.mode !== 'slip' && o.mode !== 'soft');
      if (!blocked) { const r = hs(60), type = r < 0.42 ? 'bar' : r < 0.76 ? 'soda' : 'water', key = 'run:' + k; if (!picked.has(key)) { const p = L2W(C, 1.0 + hs(61) * 1.4, (hs(62) - 0.5) * 1.6, 0); items.push({ type, x: p[0], z: p[2], key }); } }
    }
  }

  function buildObstacle(B, C, o, k) {
    const Wd = W(), s = o.s, hs = (q) => G.chash(500 + q, C.i, C.j);
    switch (o.type) {
      case 'iv': { // a drip stand: a five-leg base, a pole, hooks and a bag
        const a = (o.a0 + o.a1) / 2, u = s * (Wd - 0.3);
        for (let q = 0; q < 5; q++) { const t = (q / 5) * TAU; lcyl(B.steel, C, a, u, 0.06, a + Math.cos(t) * 0.25, u + Math.sin(t) * 0.25, 0.04, 0.012, 0.8); }
        lcyl(B.steel, C, a, u, 0.05, a, u, 1.95, 0.012, 0.9); lcyl(B.steel, C, a - 0.14, u, 1.92, a + 0.14, u, 1.92, 0.008, 0.9);
        lbox(B.sheet, C, a - 0.11, a - 0.03, u - 0.03, u + 0.03, 1.6, 1.85, 1); lcyl(B.rubber, C, a - 0.07, u, 1.6, a + 0.05, u + 0.05, 0.9, 0.004, 0.6);
        break; }
      case 'monitor': { // a vitals monitor on a rolling stand, its screen dark
        const a = (o.a0 + o.a1) / 2, u = s * (Wd - 0.3);
        for (let q = 0; q < 5; q++) { const t = (q / 5) * TAU + 0.3; lcyl(B.steel, C, a, u, 0.07, a + Math.cos(t) * 0.28, u + Math.sin(t) * 0.28, 0.05, 0.014, 0.8); }
        lcyl(B.steel, C, a, u, 0.06, a, u, 1.15, 0.02, 0.85); lbox(B.rubber, C, a - 0.18, a + 0.18, u - 0.1, u + 0.06, 1.15, 1.45, 0.5); lbox(B.screen, C, a - 0.15, a + 0.15, u + 0.06, u + 0.065, 1.18, 1.42, 1);
        break; }
      case 'oxygen': { // green cylinders in a little cart
        const a = (o.a0 + o.a1) / 2, u = s * (Wd - 0.25);
        for (const q of [-0.12, 0.12]) { lcyl(B.green, C, a + q, u, 0.05, a + q, u, 0.95, 0.09, 0.9); lcyl(B.steel, C, a + q, u, 0.95, a + q, u, 1.05, 0.03, 0.9); }
        lbox(B.steel, C, a - 0.25, a + 0.25, u - 0.12, u + 0.12, 0.02, 0.06, 0.6);
        break; }
      case 'hamper': { // a linen hamper, sheets spilling out
        const a = (o.a0 + o.a1) / 2, u = s * (Wd - 0.28);
        for (const [da, du] of [[-0.25, -0.18], [0.25, -0.18], [-0.25, 0.18], [0.25, 0.18]]) lcyl(B.steel, C, a + da, u + du, 0.05, a + da, u + du, 0.95, 0.012, 0.8);
        lbox(B.cloth, C, a - 0.24, a + 0.24, u - 0.17, u + 0.17, 0.45, 0.92, 0.85); lbox(B.sheet, C, a - 0.2, a + 0.3, u - 0.14, u + 0.2, 0.9, 1.0, 0.95);
        floorDecal(B.sheet, C, a + 0.5, u - s * 0.15, 0.35, 0.2, 90, 0.008, 0.85);
        break; }
      case 'bed': { // a bed tipped onto its side against the wall: the mattress faces you, the wheels point at the wall
        const um = s * 0.36, uf = s * 0.5;
        lbox(B.sheet, C, 0.72, 2.66, s * 0.27, um, 0.06, 0.93, 0.92); lbox(B.cloth, C, 0.8, 1.7, s * 0.26, s * 0.27, 0.1, 0.85, 0.85);
        lbox(B.steel, C, 0.66, 2.72, um, uf, 0.02, 0.98, 0.8);
        for (const y of [0.08, 0.9]) lcyl(B.steel, C, 0.66, uf + s * 0.02, y, 2.72, uf + s * 0.02, y, 0.022, 0.9);
        for (const a of [0.8, 2.6]) for (const y of [0.18, 0.82]) { lcyl(B.steel, C, a, uf, y, a, s * 1.05, y, 0.022, 0.85); lbox(B.rubber, C, a - 0.05, a + 0.05, s * 1.05, s * 1.15, y - 0.06, y + 0.06, 0.4); }
        for (const a of [0.6, 2.72]) lbox(B.door, C, a, a + 0.08, s * 0.28, s * 1.2, 0.0, 0.96, 0.85);
        lbox(B.sheet, C, 0.25, 0.75, -s * 0.2, s * 0.15, 0, 0.14, 1); // the pillow, flung clear
        floorDecal(B.cloth, C, 2.9, s * 0.4, 0.4, 0.5, 91, 0.009, 0.8);
        break; }
      case 'wheelchair': { // over on its side: one wheel on the floor, one up in the air, the seat sling hanging
        const a = 1.6, u = o.uc;
        for (const [y, kk] of [[0.03, 0.4], [0.58, 0.5]]) for (let q = 0; q < 12; q++) { const t0 = (q / 12) * TAU, t1 = ((q + 1) / 12) * TAU; lcyl(B.rubber, C, a + Math.cos(t0) * 0.3, u + Math.sin(t0) * 0.3, y, a + Math.cos(t1) * 0.3, u + Math.sin(t1) * 0.3, y, 0.022, kk); }
        for (const y of [0.03, 0.58]) for (let q = 0; q < 6; q++) { const t = (q / 6) * TAU; lcyl(B.steel, C, a, u, y, a + Math.cos(t) * 0.28, u + Math.sin(t) * 0.28, y, 0.005, 0.9); }
        for (const [da, du] of [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]]) lcyl(B.steel, C, a + da, u + du, 0.05, a + da, u + du, 0.56, 0.013, 0.85);
        lbox(B.rubber, C, a - 0.2, a + 0.2, u - 0.24, u - 0.2, 0.1, 0.55, 0.45); lbox(B.rubber, C, a + 0.2, a + 0.24, u - 0.2, u + 0.25, 0.1, 0.55, 0.45);
        lcyl(B.steel, C, a - 0.25, u + 0.22, 0.3, a - 0.6, u + 0.3, 0.22, 0.012, 0.85); // a footrest sticking out
        break; }
      case 'cart': { // the crash cart, on its back, drawers sprung open, everything everywhere
        const a = 1.75, u = s * 0.9;
        lbox(B.paintR, C, a - 0.48, a + 0.48, u - 0.3, u + 0.3, 0.02, 0.56, 0.85);
        for (let q = 0; q < 4; q++) { const a0 = a - 0.42 + q * 0.22; lbox(B.paintR, C, a0, a0 + 0.2, u - 0.27, u + 0.27, 0.56, 0.6 + (q === 1 ? 0.18 : 0), 0.75); lbox(B.steel, C, a0 + 0.04, a0 + 0.16, u - 0.06, u + 0.06, 0.6, 0.63 + (q === 1 ? 0.18 : 0), 0.95); }
        for (const [da, du] of [[-0.42, -0.25], [0.42, -0.25], [-0.42, 0.25], [0.42, 0.25]]) lbox(B.rubber, C, a + da - 0.04, a + da + 0.04, u + du - 0.04, u + du + 0.04, 0.56, 0.68, 0.4);
        for (let q = 0; q < 9; q++) { const sa = a - 0.9 + hs(q) * 1.6, su = u - s * (0.4 + hs(q + 9) * 0.6), r = 0.03 + hs(q + 18) * 0.03;
          if (q % 3) lbox(q % 2 ? B.sheet : B.steel, C, sa - r, sa + r, su - r * 0.7, su + r * 0.7, 0, r * 1.2, 0.9); else lcyl(B.sheet, C, sa, su, 0.025, sa + 0.12, su + 0.03, 0.025, 0.022, 0.95); }
        lcyl(B.steel, C, a + 0.3, u - 0.2, 0.56, a + 0.3, u - 0.2, 0.95, 0.01, 0.8); // the bracket for the defibrillator, bent
        break; }
      case 'cabinet': { // a tall steel cabinet fallen flat across the hall: low enough to hurdle
        lbox(B.steel, C, 1.42, 1.84, -1.42, 1.42, 0, 0.38, 0.72); lbox(B.rubber, C, 1.84, 1.845, -1.4, 1.4, 0.18, 0.2, 0.4);
        for (const u of [-0.7, 0, 0.7]) lbox(B.rubber, C, 1.43, 1.83, u - 0.005, u + 0.005, 0.38, 0.381, 0.35);
        lquad(B.steel, C, [[1.84, 0.02, 0.01], [1.84, 0.68, 0.01], [2.5, 0.68, 0.06], [2.5, 0.02, 0.06]], [0, 0, 1], undefined, 0.6); // a door sprung open
        for (let q = 0; q < 10; q++) { const a = 0.9 + hs(q) * 2.3, u = (hs(q + 10) - 0.5) * 2.8, th = hs(q + 20) * TAU, cc = Math.cos(th) * 0.15, sn = Math.sin(th) * 0.11;
          lquad(B.sheet, C, [[a - cc + sn, u - sn - cc, 0.007 + q * 0.0004], [a + cc + sn, u + sn - cc, 0.007 + q * 0.0004], [a + cc - sn, u + sn + cc, 0.007 + q * 0.0004], [a - cc - sn, u - sn + cc, 0.007 + q * 0.0004]], [0, 0, 1], undefined, 0.95); }
        break; }
      case 'stretcher': { // a trolley collapsed flat across the hall, its legs folded under it
        lbox(B.sheet, C, 1.56, 2.0, -1.05, 1.05, 0.14, 0.3, 0.92); lbox(B.cloth, C, 1.58, 1.98, -0.6, 0.4, 0.3, 0.32, 0.85);
        for (const a of [1.54, 2.02]) lcyl(B.steel, C, a, -1.25, 0.24, a, 1.25, 0.24, 0.02, 0.9);
        for (const u of [-0.9, 0.9]) for (const a of [1.54, 2.02]) lcyl(B.steel, C, a, u, 0.24, a + (a < 1.8 ? -0.3 : 0.3), u * 1.12, 0.02, 0.015, 0.8);
        lcyl(B.steel, C, 1.2, -Wd + 0.1, 0.04, 2.3, Wd - 0.2, 0.34, 0.013, 0.9); // an IV pole fallen across it
        break; }
      case 'ceiling': { // a run of suspended ceiling has come down: tiles and grid hanging in a slope to shoulder height
        const aTop = 0.75, aLow = 2.3, yLow = 1.14, h = wh(), slope = (a) => h - (h - yLow) * (a - aTop) / (aLow - aTop);
        for (let q = 0; q < 5; q++) { const u0 = -Wd + q * (2 * Wd / 5) + 0.01, u1 = u0 + 2 * Wd / 5 - 0.02, a0 = aTop + 0.02, a1 = aLow - hs(q) * 0.15, tw = (hs(q + 5) - 0.5) * 0.12;
          lquad(B.ceil, C, [[a0, u0, slope(a0) - 0.02], [a1, u0, slope(a1) + tw], [a1, u1, slope(a1) - tw], [a0, u1, slope(a0) - 0.02]], [0.5, 0, 1], [[0, 0], [2.5, 0], [2.5, 1], [0, 1]], 0.75);
          lquad(B.ceil, C, [[a0, u1, slope(a0) - 0.04], [a1, u1, slope(a1) - tw - 0.02], [a1, u0, slope(a1) + tw - 0.02], [a0, u0, slope(a0) - 0.04]], [-0.5, 0, -1], [[0, 0], [2.5, 0], [2.5, 1], [0, 1]], 0.45); }
        for (const u of [-Wd + 0.02, -0.64, 0, 0.64, Wd - 0.02]) lcyl(B.tbar, C, aTop, u, h - 0.03, aLow, u, yLow - 0.03, 0.012, 0.8);
        for (let q = 0; q < 6; q++) { const u = -1.3 + q * 0.52 + hs(q + 12) * 0.1, dy = 0.3 + hs(q + 18) * 0.5; lcyl(B.rubber, C, 1.2 + q * 0.12, u, h, 1.45 + q * 0.12, u + 0.05, h - 0.8 - dy, 0.009, 0.5); }
        for (let q = 0; q < 12; q++) { const a = 2.2 + hs(q + 24) * 1.0, u = (hs(q + 36) - 0.5) * 2.8, r = 0.04 + hs(q + 48) * 0.09; lbox(B.ceil, C, a - r, a + r, u - r * 0.8, u + r * 0.8, 0, r * 0.35, 0.7); }
        floorDecal(B.dust, C, 2.6, 0, 0.8, 1.2, 93, 0.004, 0.9);
        break; }
      case 'wires': { // cables down across the hall in sagging loops, a fluorescent fitting hanging off them
        const h = wh();
        for (let q = 0; q < 5; q++) { const a = 1.5 + q * 0.07, low = 1.22 + q * 0.06, pts = []; for (let m = 0; m <= 8; m++) { const u = -Wd + (2 * Wd * m) / 8, f = 1 - ((m / 8) * 2 - 1) ** 2; pts.push([a, u, h - 0.05 - (h - 0.05 - low) * f]); }
          for (let m = 0; m < 8; m++) lcyl(B.rubber, C, pts[m][0], pts[m][1], pts[m][2], pts[m + 1][0], pts[m + 1][1], pts[m + 1][2], 0.011, 0.45 + q * 0.05); }
        lquad(B.tbar, C, [[1.55, -0.3, h - 0.05], [1.75, -0.3, h - 0.05], [1.75, 0.95, 1.4], [1.55, 0.95, 1.4]], [0, -0.5, -1], undefined, 0.8);
        lquad(B.sheet, C, [[1.57, -0.28, h - 0.08], [1.73, -0.28, h - 0.08], [1.73, 0.93, 1.37], [1.57, 0.93, 1.37]], [0, -0.5, -1], undefined, 0.9);
        break; }
      case 'barricade': { // tables and chairs piled up across most of the hall: there's a gap at one side
        const u0 = -s * 0.52, u1 = s * Wd;
        lbox(B.veneer, C, 1.15, 1.2, u0, u1, 0.05, 0.78, 0.8); for (const u of [u0 + s * 0.1, u1 - s * 0.1]) lcyl(B.steel, C, 1.2, u, 0.4, 1.85, u, 0.4, 0.02, 0.85);
        for (let q = 0; q < 6; q++) { const a = 1.35 + hs(q) * 0.6, u = lerp(u0, u1, 0.1 + hs(q + 6) * 0.8), y = (q % 3) * 0.38, sz = 0.23;
          lbox(B.door, C, a - sz, a + sz, u - sz, u + sz, y + 0.38, y + 0.43, 0.8); lbox(B.door, C, a - sz, a - sz + 0.04, u - sz, u + sz, y + 0.43, y + 0.82, 0.8);
          for (const [da, du] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) lcyl(B.steel, C, a + da * (sz - 0.03), u + du * (sz - 0.03), y, a + da * (sz - 0.03), u + du * (sz - 0.03), y + 0.38, 0.012, 0.8); }
        lquad(B.sheet, C, [[1.9, u0 + s * 0.1, 0], [1.9, u1, 0], [1.6, u1, 1.4], [1.6, u0 + s * 0.1, 1.4]], [1, 0, 0.3], undefined, 0.85); // a mattress propped against it
        break; }
      case 'door': { // a door torn off its hinges, leaning against the wall
        const ub = s * 0.72, ut = s * (Wd - 0.03);
        lquad(B.veneer, C, [[0.8, ub, 0], [1.85, ub, 0], [1.85, ut, 2.05], [0.8, ut, 2.05]], [0, -s, 0.45], [[0, 0], [1, 0], [1, 1], [0, 1]], 0.85);
        lquad(B.veneer, C, [[1.85, ub + s * 0.045, 0], [0.8, ub + s * 0.045, 0], [0.8, ut + s * 0.02, 2.05], [1.85, ut + s * 0.02, 2.05]], [0, s, -0.45], [[0, 0], [1, 0], [1, 1], [0, 1]], 0.4);
        lbox(B.steel, C, 0.85, 1.8, ub, ub + s * 0.04, 0, 0.2, 0.7);
        for (let q = 0; q < 6; q++) { const a = 0.6 + hs(q) * 1.6, u = s * (0.3 + hs(q + 6) * 0.4), r = 0.02 + hs(q + 12) * 0.05; lbox(B.veneer, C, a - r * 2, a + r * 2, u - r, u + r, 0, 0.02, 0.6); }
        break; }
      case 'curtain': { // a privacy curtain on a ceiling track, drawn right across: you push through it
        const h = wh(), a = 1.7; lcyl(B.steel, C, a, -Wd, h - 0.08, a, Wd, h - 0.08, 0.015, 0.85);
        const n = 22; for (let q = 0; q < n; q++) { const u0 = -Wd + (2 * Wd * q) / n, u1 = u0 + 2 * Wd / n, d0 = (q % 2 ? 0.05 : -0.05), d1 = (q % 2 ? -0.05 : 0.05), bot = 0.32 + hs(q) * 0.08;
          lquad(B.cloth, C, [[a + d0, u0, bot], [a + d1, u1, bot], [a + d1, u1, h - 0.1], [a + d0, u0, h - 0.1]], [q % 2 ? 1 : -1, 0, 0], [[u0, 0], [u1, 0], [u1, 2], [u0, 2]], 0.9); }
        break; }
      case 'spill': floorDecal(B.spill, C, 1.7, o.uc, 0.85, 0.62, 60 + (hs(1) * 20 | 0), 0.005, 1); if (hs(2) < 0.5) { const a = 1.0, u = o.uc + 0.5; lquad(B.yellow, C, [[a, u - 0.15, 0], [a, u + 0.15, 0], [a + 0.08, u + 0.12, 0.62], [a + 0.08, u - 0.12, 0.62]], [-1, 0, 0.12], undefined, 1); lquad(B.yellow, C, [[a + 0.32, u + 0.15, 0], [a + 0.32, u - 0.15, 0], [a + 0.08, u - 0.12, 0.62], [a + 0.08, u + 0.12, 0.62]], [1, 0, 0.4], undefined, 1); } break;
      case 'equipment': { // a drip stand and a monitor stand down together in a tangle
        lcyl(B.steel, C, 1.0, s * 0.8, 0.05, 2.2, s * (Wd - 0.1), 0.7, 0.014, 0.9);
        lbox(B.rubber, C, 1.7, 2.1, s * 0.85, s * 1.25, 0.0, 0.32, 0.5); lbox(B.screen, C, 1.72, 2.08, s * 0.849, s * 0.851, 0.03, 0.29, 0.4);
        lcyl(B.steel, C, 1.2, s * 1.4, 1.55, 1.9, s * 0.9, 0.05, 0.016, 0.85);
        for (let q = 0; q < 5; q++) { const t = (q / 5) * TAU; lcyl(B.steel, C, 1.25, s * 1.3, 1.5, 1.25 + Math.cos(t) * 0.22, s * 1.3 + Math.sin(t) * 0.2, 1.4 + Math.sin(t) * 0.15, 0.012, 0.8); }
        lbox(B.sheet, C, 1.3, 1.6, s * 0.95, s * 1.1, 0, 0.04, 0.95);
        break; }
    }
  }

  // a locked double door marked EXIT, on the wall ahead of a turn: the chains are new
  function fakeExit(B, C) {
    const c = cs(), a = c - T, h = wh();
    lbox(B.steel, C, a - 0.06, a, -0.95, 0.95, 0, 2.3, 0.85);
    for (const u of [-0.47, 0.47]) { lbox(B.paintR, C, a - 0.05, a - 0.01, u - 0.45, u + 0.45, 0.02, 2.2, 0.75); lbox(B.rubber, C, a - 0.055, a - 0.05, u - 0.15, u + 0.15, 1.3, 1.85, 0.2); lcyl(B.steel, C, a - 0.12, u - 0.38, 1.0, a - 0.12, u + 0.38, 1.0, 0.018, 1); }
    for (let q = 0; q < 9; q++) { const u = -0.4 + q * 0.1; lcyl(B.steel, C, a - 0.14, u, 1.0 + Math.sin(q) * 0.03, a - 0.14, u + 0.1, 1.0 + Math.sin(q + 1) * 0.03, 0.012, 1.1); }
    lbox(B.steel, C, a - 0.2, a - 0.13, -0.05, 0.05, 0.86, 0.98, 0.8);
    lbox(B.sheet, C, a - 0.06, a, -0.36, 0.36, 2.42, 2.72, 0.85); lquad(B.sign, C, [[a - 0.061, 0.33, 2.45], [a - 0.061, -0.33, 2.45], [a - 0.061, -0.33, 2.69], [a - 0.061, 0.33, 2.69]], [-1, 0, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], 1);
  }

  function startWall(B, x, z0, z1, t, h, ts) {
    G.box3(B.wall, x - t, 2.34, z0 - t, x + t, h, z1 + t, 0.85); G.box3(B.trim, x + t, 2.28, z0 + t, x + t + 0.04, 2.34, z1 - t, 0.8);
    const L0 = x - t - 5;
    G.box3(B.rubber, L0, -0.05, z0 + t, x - t, 0.0, z1 - t, 0.06); G.box3(B.rubber, L0, 2.34, z0 + t, x - t, 2.4, z1 - t, 0.04);
    G.box3(B.rubber, L0, 0, z0 - t, x - t, 2.34, z0 + t, 0.05); G.box3(B.rubber, L0, 0, z1 - t, x - t, 2.34, z1 + t, 0.05); G.box3(B.rubber, L0 - 0.1, 0, z0, L0, 2.4, z1, 0.02);
  }
  /* ================= doors, plaques, the exit ================= */
  let doorMats = null;
  function doorMat() {
    if (doorMats) return doorMats;
    doorMats = { leaf: new THREE.MeshStandardMaterial({ color: 0x7c3024, roughness: 0.55, metalness: 0.25 }), glass: new THREE.MeshStandardMaterial({ color: 0x0a0c0e, roughness: 0.08, metalness: 0.6 }),
      bar: new THREE.MeshStandardMaterial({ color: 0xb8bcc0, roughness: 0.3, metalness: 0.85 }), grey: new THREE.MeshStandardMaterial({ color: 0x6f7470, roughness: 0.5, metalness: 0.3 }) };
    return doorMats;
  }
  // two leaves hinged on the walls; `start`: the plain grey doors at the start of the hall, otherwise red fire doors
  function doorPair(C, a, start, k = -1) {
    const g = new THREE.Group(), M = doorMat(), Wd = W(), wLeaf = Wd - 0.02, hgt = start ? 2.3 : 2.42;
    const p = L2W(C, a, 0, 0); g.position.set(p[0], 0, p[2]); g.rotation.y = Math.atan2(C.tx, C.tz);
    // rotation.y = atan2(tx, tz) turns local +z down the hall and local +x to -N: so local -x is the left wall
    const leaves = [];
    for (const side of [1, -1]) { // side +1: hinged on the left wall, -1 on the right; both swing open the way you're running
      const hinge = new THREE.Group(); hinge.position.set(-side * Wd, 0, 0); g.add(hinge);
      const lf = new THREE.Mesh(new THREE.BoxGeometry(wLeaf, hgt, 0.05), start ? M.grey : M.leaf); lf.position.set(side * wLeaf / 2, hgt / 2, 0); lf.castShadow = true; hinge.add(lf);
      const gl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.75, 0.056), M.glass); gl.position.set(side * (wLeaf * 0.55), 1.55, 0); hinge.add(gl);
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, wLeaf * 0.75, 8), M.bar); bar.rotation.z = Math.PI / 2; bar.position.set(side * wLeaf * 0.5, 1.02, 0.07); hinge.add(bar);
      const bar2 = bar.clone(); bar2.position.z = -0.07; hinge.add(bar2);
      leaves.push({ hinge, side });
    }
    g.userData.runDoor = { k, leaves, start, g };
    if (start) R.startDoor = g.userData.runDoor; else R.doorObjs.set(k, g.userData.runDoor);
    return g;
  }
  const plaqueTex = new Map();
  function wardPlaque(C, w) {
    let t = plaqueTex.get(w);
    if (!t) { const cv = document.createElement('canvas'); cv.width = 512; cv.height = 192; const g = cv.getContext('2d');
      g.fillStyle = '#e8ece6'; g.fillRect(0, 0, 512, 192); g.fillStyle = '#1d3b5a'; g.fillRect(0, 0, 512, 54); g.fillStyle = '#fff'; g.font = 'bold 34px Arial'; g.fillText('FIRE DOOR  ·  KEEP CLOSED', 22, 39);
      g.fillStyle = '#1b1b1b'; g.font = 'bold 72px Arial'; g.fillText('WARD ' + String.fromCharCode(65 + (w % 26)) + (w + 1), 22, 128);
      g.font = '28px Arial'; g.fillStyle = '#444'; const left = Math.max(0, (R.total - R.s0[R.wards[w]]) / 1000); g.fillText('EXIT  ' + left.toFixed(1) + ' km  →', 22, 172);
      t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; plaqueTex.set(w, t); }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.34), new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }));
    const p = L2W(C, cs() / 2 - 0.4, W() - 0.01, 1.7); m.position.set(p[0], p[1], p[2]); m.rotation.y = Math.atan2(-C.nx, -C.nz); return m;
  }
  // the real way out: double doors standing open on daylight, at the end of the last stretch
  function buildExit(exitObjHook) {
    const n = R.cells.length, C = frame(n - 1), c = cs(), g = new THREE.Group();
    const p = L2W(C, c - T - 0.02, 0, 0); g.position.set(p[0], 0, p[2]); g.rotation.y = Math.atan2(C.tx, C.tz) + Math.PI;
    const day = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.4), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 3.1, 2.8), toneMapped: false })); day.position.set(0, 1.2, -0.01); day.rotation.y = Math.PI; g.add(day);
    const M = doorMat();
    for (const sd of [1, -1]) { const lf = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.35, 0.05), M.grey); lf.position.set(sd * 1.05, 1.18, 0.5); lf.rotation.y = sd * 1.35; g.add(lf);
      const fr = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.5, 0.2), M.bar); fr.position.set(sd * 1.1, 1.25, 0); g.add(fr); }
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.12, 0.2), M.bar); top.position.set(0, 2.46, 0); g.add(top);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.25), G.MAT.exitSign); sign.position.set(0, 2.72, 0.06); sign.rotation.y = Math.PI; g.add(sign);
    const sl = new THREE.PointLight(0xfff2dc, 9, 11, 1.6); sl.position.set(0, 1.4, 1.2); g.add(sl);
    return g;
  }

  /* ================= sound ================= */
  const A = { on: false, nextAlarm: 0, nextPA: 0, nextScream: 0, nextStep: 0, nextHeart: 0, nextBreath: 0, nextCrash: 0, crowd: null, pa: 0 };
  function audio() { return G.audio(); }
  function ensureNodes() {
    const au = audio(); if (!au || A.crowd) return au;
    const { AC, master, send, noiseBuf } = au;
    // the alarm: a harsh pulsed tone through a ceiling speaker
    const ag = AC.createGain(); ag.gain.value = 0; const abp = AC.createBiquadFilter(); abp.type = 'bandpass'; abp.frequency.value = 1300; abp.Q.value = 0.8;
    const sh = AC.createWaveShaper(); { const cv = new Float32Array(512); for (let q = 0; q < 512; q++) { const x = (q / 511) * 2 - 1; cv[q] = Math.tanh(x * 3); } sh.curve = cv; }
    const gate = AC.createGain(); gate.gain.value = 0; const o1 = AC.createOscillator(); o1.type = 'square'; o1.frequency.value = 940; const o2 = AC.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = 947;
    o1.connect(gate); o2.connect(gate); gate.connect(sh).connect(abp).connect(ag).connect(master); ag.connect(send); o1.start(); o2.start();
    // the crowd: low thudding (feet) and a higher scrabbling layer, both jittered every frame into a granular mass
    const mk = (f, q, type = 'bandpass') => { const src = AC.createBufferSource(); src.buffer = noiseBuf; src.loop = true; const bf = AC.createBiquadFilter(); bf.type = type; bf.frequency.value = f; bf.Q.value = q; const g = AC.createGain(); g.gain.value = 0; const pn = AC.createStereoPanner(); src.connect(bf).connect(g).connect(pn).connect(master); g.connect(send); src.start(0, Math.random() * 2); return { g, pn, bf }; };
    A.crowd = { low: mk(170, 0.8), high: mk(2300, 1.2), roar: mk(520, 0.6) };
    A.alarm = { ag, gate }; A.on = true; A.nextAlarm = AC.currentTime + 0.05;
    return au;
  }
  // a short burst of filtered noise, dry (your own breathing) or wet
  function noiseHit(au, dur, f, q, vol, pan = 0, wet = false, type = 'bandpass') {
    const { AC, master, send, noiseBuf } = au, t = AC.currentTime, src = AC.createBufferSource(); src.buffer = noiseBuf; const bf = AC.createBiquadFilter(); bf.type = type; bf.frequency.value = f; bf.Q.value = q;
    const g = AC.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + dur * 0.25); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    const pn = AC.createStereoPanner(); pn.pan.value = clamp(pan, -1, 1); src.connect(bf).connect(g).connect(pn).connect(master); if (wet) pn.connect(send); src.start(t, Math.random() * 2); src.stop(t + dur + 0.05);
  }
  // a scream that isn't on file: a sawtooth that cracks and slides, through a vowel-ish band
  function screech(au, vol, pan, dist) {
    const { AC, master, send } = au, t = AC.currentTime, o = AC.createOscillator(); o.type = 'sawtooth';
    const f0 = 420 + Math.random() * 500; o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f0 * (1.3 + Math.random() * 0.5), t + 0.12); o.frequency.exponentialRampToValueAtTime(f0 * 0.55, t + 0.9);
    const vib = AC.createOscillator(); vib.frequency.value = 7 + Math.random() * 6; const vg = AC.createGain(); vg.gain.value = 25; vib.connect(vg).connect(o.frequency);
    const bf = AC.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.value = 1100 + Math.random() * 900; bf.Q.value = 2.2; const lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 7000 / (1 + dist * 0.12);
    const g = AC.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.95);
    const pn = AC.createStereoPanner(); pn.pan.value = clamp(pan, -1, 1);
    o.connect(bf).connect(lp).connect(g).connect(pn).connect(master); pn.connect(send); o.start(t); vib.start(t); o.stop(t + 1); vib.stop(t + 1);
  }
  // the PA: a three-note chime, then an announcement nobody can make out
  function announce(au) {
    const { AC, master, send } = au, t0 = AC.currentTime;
    const spk = AC.createBiquadFilter(); spk.type = 'bandpass'; spk.frequency.value = 1500; spk.Q.value = 0.5;
    const sh = AC.createWaveShaper(); { const cv = new Float32Array(256); for (let q = 0; q < 256; q++) { const x = (q / 255) * 2 - 1; cv[q] = Math.tanh(x * 2.2); } sh.curve = cv; }
    const echo = AC.createDelay(1); echo.delayTime.value = 0.21; const fb = AC.createGain(); fb.gain.value = 0.38; echo.connect(fb).connect(echo);
    const out = AC.createGain(); out.gain.value = 0.16; spk.connect(sh).connect(out).connect(master); out.connect(send); out.connect(echo); echo.connect(master);
    [784, 659, 523].forEach((f, q) => { for (const [m, v] of [[1, 0.5], [2.01, 0.18], [3.02, 0.07]]) { const o = AC.createOscillator(); o.frequency.value = f * m; const g = AC.createGain(), t = t0 + q * 0.42; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0005, t + 1.1); o.connect(g).connect(spk); o.start(t); o.stop(t + 1.2); } });
    const vs = t0 + 1.5, dur = 3.4 + Math.random() * 1.5, src = AC.createOscillator(); src.type = 'sawtooth'; src.frequency.setValueAtTime(118, vs);
    const f1 = AC.createBiquadFilter(), f2 = AC.createBiquadFilter(); f1.type = f2.type = 'bandpass'; f1.Q.value = 6; f2.Q.value = 8;
    const env = AC.createGain(); env.gain.value = 0; src.connect(f1).connect(env); src.connect(f2).connect(env); env.connect(spk);
    const V = [[730, 1090], [270, 2290], [300, 870], [530, 1840], [660, 1720], [440, 1020], [390, 1990]];
    for (let t = vs; t < vs + dur; ) { const syl = 0.11 + Math.random() * 0.14, v = V[(Math.random() * V.length) | 0], pause = Math.random() < 0.12 ? 0.25 : 0;
      f1.frequency.setTargetAtTime(v[0], t, 0.02); f2.frequency.setTargetAtTime(v[1], t, 0.02); src.frequency.setTargetAtTime(108 + Math.random() * 40, t, 0.05);
      env.gain.setTargetAtTime(0.9, t, 0.015); env.gain.setTargetAtTime(0.05, t + syl * 0.75, 0.03); t += syl + pause; }
    env.gain.setTargetAtTime(0, vs + dur, 0.05); src.start(vs); src.stop(vs + dur + 0.3);
    A.pa = t0 + 1.5 + dur; // the alarm drops back while it talks
  }
  function scheduleAlarm(au) {
    const { AC } = au, now = AC.currentTime, g = A.alarm.gate.gain;
    while (A.nextAlarm < now + 0.6) { const t = A.nextAlarm; for (let q = 0; q < 3; q++) { const b = t + q * 0.25; g.setValueAtTime(1, b); g.setValueAtTime(0, b + 0.16); } A.nextAlarm = t + 1.55; }
  }

  /* ================= the horde ================= */
  const HD = { mesh: null, members: [], active: false, t: 0, gate: 0, vp: 0, sPrev: 0, gap: 18, esc: 0, burst: false, startS: 0, frontS: -1e9, nearN: 0, nearD: 99, dirPan: 0 };
  const _m = new THREE.Matrix4(), _X = new THREE.Vector3(), _Y = new THREE.Vector3(), _Z = new THREE.Vector3(), _P = new THREE.Vector3(), _a4 = [0, 0, 0, 0], _v4 = [0, 0, 0, 0];
  function ensureHorde() {
    if (HD.mesh) return;
    HD.mesh = createHorde(THREE, { max: G.mobile ? 26 : 60, mobile: G.mobile, designs: ['sprinter', 'crawler', 'brute', 'twitcher', 'skitter'] }); G.scene.add(HD.mesh.group);
  }
  function spawnHorde(sDoor) {
    ensureHorde(); HD.members = []; const N = G.mobile ? 30 : 64, rnd = mulberry(Math.floor(sDoor * 13) + 5);
    const tot = CAST.reduce((a, b) => a + b.w, 0);
    for (let q = 0; q < N; q++) {
      let r = rnd() * tot, ci = 0; while (r > CAST[ci].w) { r -= CAST[ci].w; ci++; } const cdef = CAST[ci];
      HD.members.push({ c: cdef, d: cdef.d, s: sDoor - 2 - rnd() * 26 - (q < 6 ? 0 : rnd() * 10), u: (rnd() - 0.5) * 2.4, lane: (rnd() - 0.5) * 2.4, v: 0, ph: rnd() * TAU,
        surf: 0, side: rnd() < 0.5 ? 1 : -1, lift: 0, wy: 1.0 + rnd() * 1.2, cr: cdef.crawl, va: 0, seed: rnd(), reach: lerp(cdef.reach[0], cdef.reach[1], rnd()),
        tilt: (rnd() - 0.5) * 2 * cdef.tilt, tw: cdef.tw, sc: 0.92 + rnd() * 0.18, tint: [0.88 + rnd() * 0.2, 0.86 + rnd() * 0.18, 0.86 + rnd() * 0.16], off: rnd() * rnd() * 16,
        vmax: cdef.vmax * (0.95 + rnd() * 0.1), jaw: 0.4 + rnd() * 0.6, wallT: 2 + rnd() * 6, vaultT: 0, hitK: -1 });
    }
    HD.t = 0; HD.active = true; HD.burst = false; HD.startS = sDoor; HD.gate = sDoor;
  }
  // what a member meets ahead of it: steer to a free lane, vault, or get down
  function avoid(m, dt) {
    const p = posAt(m.s + 1.2, 0, {}), k = p.k; let lane = m.lane, vault = 0, duck = 0;
    for (let q = k; q <= k + 1 && q < R.cells.length; q++) {
      const list = obst(q), sStart = R.s0[q];
      for (const o of list) {
        const a0 = sStart + o.a0, a1 = sStart + o.a1;
        if (m.s + 1.6 < a0 || m.s - 0.4 > a1) continue;
        if (o.mode === 'block') { // pick the nearer free side of it
          if (lane + 0.35 > o.u0 && lane - 0.35 < o.u1) { const lo = o.u0 - 0.4, hi = o.u1 + 0.4; lane = (lane - o.u0 < o.u1 - lane ? lo : hi); if (lane < -W() + 0.3 || lane > W() - 0.3) lane = lane < 0 ? hi : lo; }
          if (m.s > a0 - 0.3 && m.s < a1 + 0.3 && m.u + 0.3 > o.u0 && m.u - 0.3 < o.u1) { m.u = m.u - o.u0 < o.u1 - m.u ? o.u0 - 0.3 : o.u1 + 0.3; m.v *= 0.9; }
        } else if (o.mode === 'trip' && m.s > a0 - 0.6 && m.s < a1 + 0.6) vault = Math.max(vault, Math.sin(clamp((m.s - (a0 - 0.6)) / (a1 - a0 + 1.2), 0, 1) * Math.PI) * (o.y1 + 0.1));
        else if (o.mode === 'low' && m.s > a0 - 0.9 && m.s < a1 + 0.5) duck = 1;
        if (o.mode === 'trip' && m.hitK !== q && m.s > a0 && m.s < a1) { m.hitK = q; if (Math.random() < 0.35) A.crashQ = Math.max(A.crashQ || 0, 1); }
      }
    }
    return { lane: clamp(lane, -W() + 0.3, W() - 0.3), vault, duck };
  }
  function updateHorde(dt, ps, pu, state) {
    if (!HD.active) return;
    const c = cs(), h = wh(), Wd = W();
    HD.t += dt;
    const live = state === 'play';
    // the pace: never slower than a fast jog, always pulling up to a gap that shrinks the further in you are
    HD.esc = clamp(R.s0[Math.min(R.cells.length - 1, project(G.player.x, G.player.z).k)] / R.total, 0, 1) + (R.cp >= 0 ? (R.cp + 1) * 0.04 : 0);
    const gapT = lerp(16, 8, clamp(HD.t / 40, 0, 1)) - HD.esc * 4, vBase = 4.5 + HD.esc * 0.6;
    // the door ahead of them: held shut until they batter it down
    const door = R.doorState.get(HD.gateK);
    let frontS = -1e9, nearN = 0, nearD = 99, panSum = 0, panN = 0;
    const order = HD.members;
    order.sort((a, b) => b.s - a.s);
    for (let q = 0; q < order.length; q++) {
      const m = order[q];
      if (live) {
        const target = ps - gapT - m.off;
        let vd = Math.max(vBase * (m.c.d === 2 ? 0.95 : 1), HD.vp + 1.1 * (target - m.s));
        if (ps - m.s < 5) vd = m.vmax; // close enough to lunge
        vd = Math.min(vd, m.vmax * (1 + HD.esc * 0.08));
        m.v += clamp(vd - m.v, -7 * dt, 5 * dt);
        let ns = m.s + m.v * dt;
        // held by a shut door: they pile up behind it
        if (door && door.state !== 'burst' && door.state !== 'open' && ns > door.s - 0.45 - q * 0.02 && m.s < door.s) { ns = Math.min(ns, door.s - 0.45 - (q % 6) * 0.25); m.v = 0; door.press = (door.press || 0) + dt; }
        if (!HD.burst && ns > HD.startS - 0.4) { ns = Math.min(ns, HD.startS - 0.4 - (q % 5) * 0.3); m.v = 0; HD.press = (HD.press || 0) + dt; }
        // no overtaking through each other: keep a little room behind whoever's just ahead on the same footing
        if (q > 0) { const a = order[q - 1]; if (a.surf === m.surf && Math.abs(a.u - m.u) < 0.5 && ns > a.s - 0.55) { ns = Math.max(m.s, a.s - 0.55); m.lane += (m.u < a.u ? -1 : 1) * 0.6 * dt * 4; } }
        m.s = ns;
        const av = avoid(m, dt);
        if (m.surf === 0) { m.lane = lerp(m.lane, av.lane, 1 - Math.exp(-3 * dt)); m.u += clamp(m.lane - m.u, -2.2 * dt, 2.2 * dt); }
        m.va = lerp(m.va, av.vault > 0 ? 1 : 0, 1 - Math.exp(-12 * dt)); m.vy = av.vault;
        m.cr = lerp(m.cr, av.duck || m.c.crawl ? 1 : 0, 1 - Math.exp(-8 * dt));
        // climbers go up the walls and over the ceiling, and drop back down
        if (m.c.climbs) {
          m.wallT -= dt;
          if (m.wallT <= 0) { m.wallT = 2.5 + Math.random() * 5; const straight = !R.corner[posAt(m.s, 0, {}).k]; m.surfWant = straight ? (m.surf === 0 ? (Math.random() < 0.7 ? 1 : 0) : m.surf === 1 ? (Math.random() < 0.4 ? 2 : 0) : 1) : 0; }
          if (m.surfWant !== undefined && m.surfWant !== m.surf) { m.lift += dt * 2.6; if (m.lift >= 1) { m.prevSurf = m.surf; m.surf = m.surfWant; m.lift = 0; } }
        }
        m.ph += m.v * dt * TAU / (m.c.stride * m.sc);
        m.jaw = clamp(m.jaw + (Math.random() - 0.5) * dt * 3, 0.3, 1);
      }
      frontS = Math.max(frontS, m.s);
      const d = ps - m.s;
      if (d > -2 && d < 30) { nearN++; nearD = Math.min(nearD, Math.max(0, d)); }
      if (d > -2 && d < 25) { panSum += m.s; panN++; }
    }
    HD.frontS = frontS; HD.nearN = nearN; HD.nearD = nearD; HD.panS = panN ? panSum / panN : frontS;
    // the start doors burst open once the first of them reaches them
    if (!HD.burst && (HD.press || 0) > (R.cp >= 0 ? 0.01 : 0.6)) { HD.burst = true; HD.press = 0; G.meet && G.meet('horde'); if (R.startDoor && R.cp < 0) R.startDoor.burstT = 0; A.boom = 1; }
    if (door && door.state === 'shut' && (door.press || 0) > 1.6) { door.state = 'burst'; door.vel = 9; A.boom = 1; }
    if (door && door.state === 'shut' && (door.press || 0) > 0) { door.bangT = (door.bangT || 0) - dt; if (door.bangT <= 0) { door.bangT = 0.28 + Math.random() * 0.35; door.shake = 1; A.bang = 1; } }
    // catch: within reach of any of them
    if (live && G.graceOver()) for (const m of order) {
      const d = ps - m.s; if (d > 1.2) break;
      if (d < -0.8) continue;
      const mu = m.surf === 1 ? m.side * Wd : m.u, my = m.surf === 0 ? 0 : m.surf === 1 ? m.wy - 0.6 : h - 1.3;
      if (Math.abs(mu - pu) < 0.75 && my < 1.9) { G.die('horde'); break; }
    }
  }
  // instance matrices for everything near enough to see
  function drawHorde(ps, t) {
    if (!HD.mesh) return;
    const H = HD.mesh; H.begin();
    if (HD.active) {
      const h = wh(), Wd = W();
      for (const m of HD.members) {
        if (m.s < ps - 85 || m.s > ps + 20) continue;
        if (m.s < HD.startS - 1.2 && !HD.burst) continue; // still behind the start doors
        const P = posAt(m.s, 0, _pp);
        const frameFor = (surf) => {
          if (surf === 0) return { ux: 0, uy: 1, uz: 0, x: P.x - P.tz * m.u, y: m.vy || 0, z: P.z + P.tx * m.u };
          if (surf === 1) { const nx = -P.tz * m.side, nz = P.tx * m.side; return { ux: -nx, uy: 0, uz: -nz, x: P.x + nx * (Wd - 0.02), y: m.wy, z: P.z + nz * (Wd - 0.02) }; }
          return { ux: 0, uy: -1, uz: 0, x: P.x - P.tz * clamp(m.u, -0.9, 0.9), y: h - 0.02, z: P.z + P.tx * clamp(m.u, -0.9, 0.9) };
        };
        let F = frameFor(m.surf);
        if (m.lift > 0 && m.surfWant !== undefined && m.surfWant !== m.surf) { const F2 = frameFor(m.surfWant), f = m.lift * m.lift * (3 - 2 * m.lift);
          F = { ux: lerp(F.ux, F2.ux, f), uy: lerp(F.uy, F2.uy, f), uz: lerp(F.uz, F2.uz, f), x: lerp(F.x, F2.x, f), y: lerp(F.y, F2.y, f), z: lerp(F.z, F2.z, f) }; }
        _Y.set(F.ux, F.uy, F.uz).normalize(); _Z.set(P.tx, 0, P.tz); _Z.addScaledVector(_Y, -_Z.dot(_Y)).normalize(); _X.crossVectors(_Y, _Z);
        _m.makeBasis(_X, _Y, _Z); _m.scale(_P.set(m.sc, m.sc, m.sc)); _m.setPosition(F.x, F.y, F.z);
        const close = clamp(1 - (ps - m.s) / 4, 0, 1);
        _a4[0] = m.ph; _a4[1] = m.surf ? 1 : m.cr; _a4[2] = m.va; _a4[3] = Math.max(m.jaw, close);
        _v4[0] = m.seed; _v4[1] = Math.max(m.reach, close); _v4[2] = m.tilt; _v4[3] = m.tw;
        H.add(m.d, _m, _a4, _v4, m.tint);
      }
    }
    H.end(t, 0);
  }

  /* ================= doors over time ================= */
  function updateDoors(dt, ps) {
    for (const [k, st] of R.doorState) {
      if (st.state === 'open') { st.ang = lerp(st.ang, 1.52, 1 - Math.exp(-6 * dt));
        // you're through and nothing's right behind you: it swings shut
        if (ps > st.s + 3.5 && HD.frontS < st.s - 5) { st.state = 'closing'; A.slam = 1; } }
      else if (st.state === 'closing') { st.ang = Math.max(0, st.ang - dt * 3.2); if (st.ang <= 0) { st.state = 'shut'; A.slamHit = 1; HD.gateK = k; } }
      else if (st.state === 'shut') { st.shake = Math.max(0, (st.shake || 0) - dt * 6); }
      else if (st.state === 'burst') { st.vel = Math.max(0, st.vel - dt * 10); st.ang = Math.min(1.75, st.ang + st.vel * dt); }
    }
    for (const [k, d] of R.doorObjs) {
      if (d.g.parent?.parent) d.att = true; else if (d.att) { R.doorObjs.delete(k); continue; } // its chunk has gone
      const st = R.doorState.get(k); if (!st) continue;
      const sh = st.state === 'shut' ? Math.sin(G.time() * 70) * 0.04 * (st.shake || 0) : 0;
      for (const L of d.leaves) L.hinge.rotation.y = -L.side * (st.ang + sh);
    }
    if (R.startDoor) { const d = R.startDoor; if (d.g.parent?.parent) d.att = true; if (d.att && !d.g.parent?.parent) R.startDoor = null;
      else { if (d.burstT !== undefined) d.burstT += dt; const ang = d.burstT === undefined ? (HD.active && !HD.burst ? Math.sin(G.time() * 50) * 0.02 * clamp(HD.t - 3, 0, 1) : 0) : Math.min(1.7, d.burstT * 9);
        for (const L of d.leaves) L.hinge.rotation.y = -L.side * ang; } }
  }

  /* ================= beacons ================= */
  let beams = null, spots = [];
  function ensureBeams() {
    if (beams) return;
    const geo = new THREE.CylinderGeometry(0.03, 0.75, 3.2, 18, 1, true); geo.translate(0, -1.6, 0); geo.rotateX(-Math.PI / 2); // apex at the origin, opening along +z
    const cv = document.createElement('canvas'); cv.width = 4; cv.height = 64; const g = cv.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.7, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,1)'); g.fillStyle = gr; g.fillRect(0, 0, 4, 64);
    const am = new THREE.CanvasTexture(cv);
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.09, 0.04), alphaMap: am, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: true });
    beams = new THREE.InstancedMesh(geo, mat, 24); beams.count = 0; beams.frustumCulled = false; beams.renderOrder = 5; G.scene.add(beams);
    for (let q = 0; q < (G.mobile ? 1 : 2); q++) { const sp = new THREE.SpotLight(0xff2214, 0, 13, 0.5, 0.65, 1.3); sp.castShadow = false; G.scene.add(sp); G.scene.add(sp.target); spots.push(sp); }
  }
  const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s1 = new THREE.Vector3(1, 1, 1), _bp = new THREE.Vector3(), _bm = new THREE.Matrix4();
  function updateBeacons(t, on) {
    ensureBeams(); let n = 0; const px = G.player.x, pz = G.player.z, near = [];
    if (on) for (const [k, b] of R.beacons) {
      const d2 = (b.x - px) ** 2 + (b.z - pz) ** 2; if (d2 > 45 * 45) { if (d2 > 160 * 160) R.beacons.delete(k); continue; }
      near.push([d2, b]);
      const ang = t * 6.2 + b.ph;
      for (const off of [0, Math.PI]) { if (n >= 24) break; _e.set(-0.22, ang + off, 0, 'YXZ'); _q.setFromEuler(_e); _bm.compose(_bp.set(b.x, b.y, b.z), _q, _s1); beams.setMatrixAt(n++, _bm); }
    }
    beams.count = n; beams.instanceMatrix.needsUpdate = true; beams.visible = n > 0;
    near.sort((a, b) => a[0] - b[0]);
    spots.forEach((sp, q) => { const e = near[q]; if (!e) { sp.intensity = 0; return; } const b = e[1], ang = t * 6.2 + b.ph; sp.position.set(b.x, b.y, b.z);
      sp.target.position.set(b.x + Math.sin(ang) * 4, b.y - 0.9, b.z + Math.cos(ang) * 4); sp.intensity = 34; });
  }

  /* ================= per frame ================= */
  const ST = { t: 0, chaseT: 0, ps: 0, pu: 0, active: false, tripCd: 0, softCd: 0, lastK: 0, toldWard: -1 };
  function setup(seed, respawn) {
    buildPath(seed);
    if (!respawn) R.cp = -1;
    R.doorState.clear(); R.beacons.clear(); R.startDoor = null;
    for (let w = 0; w < R.wards.length; w++) { const k = R.wards[w]; R.doorState.set(k, { s: R.s0[k] + cs() / 2, state: w <= R.cp ? 'shut' : 'open', ang: w <= R.cp ? 0 : 1.52 }); }
    const sDoor = R.cp >= 0 ? R.s0[R.wards[R.cp]] + cs() / 2 : 0;
    HD.gateK = R.cp >= 0 ? R.wards[R.cp] : -1; spawnHorde(sDoor); HD.burst = R.cp >= 0; // at a fire door they have to break it first
    ST.chaseT = 0; ST.active = true; ST.toldWard = R.cp; A.nextPA = 0; HD.vp = 0; HD.sPrev = -1;
  }
  function spawn() {
    const k = R.cp >= 0 ? R.wards[R.cp] + 2 : 4, F = frame(k);
    return { x: F.cx, z: F.cz, yaw: Math.atan2(-F.tx, -F.tz) };
  }
  function stop() { ST.active = false; HD.active = false; if (HD.mesh) { HD.mesh.begin(); HD.mesh.end(0); } if (beams) beams.count = 0; for (const sp of spots) sp.intensity = 0; const au = audio(); if (au && A.crowd) { const t = au.AC.currentTime; for (const k of ['low', 'high', 'roar']) A.crowd[k].g.gain.setTargetAtTime(0, t, 0.1); A.alarm.ag.gain.setTargetAtTime(0, t, 0.1); } }
  function update(dt, t, state) {
    if (!ST.active) return;
    const pp = project(G.player.x, G.player.z); ST.ps = pp.s; ST.pu = pp.u;
    if (HD.sPrev < 0) HD.sPrev = pp.s;
    if (state === 'play') { ST.chaseT += dt; HD.vp = lerp(HD.vp, clamp((pp.s - HD.sPrev) / Math.max(dt, 1e-3), 0, 8), 1 - Math.exp(-1.5 * dt)); }
    HD.sPrev = pp.s;
    // checkpoints: the fire door you've just come through
    for (let w = R.cp + 1; w < R.wards.length; w++) { if (pp.k >= R.wards[w] + 1) { R.cp = w; if (ST.toldWard < w) { ST.toldWard = w; G.toast('WARD ' + String.fromCharCode(65 + (w % 26)) + (w + 1) + '  ·  ' + ((R.total - pp.s) / 1000).toFixed(1) + ' km to the exit', 3); } } else break; }
    if (state === 'play' && ST.chaseT > 2.2) updateHorde(dt, pp.s, pp.u, state); else if (HD.active && state !== 'play') updateHorde(0, pp.s, pp.u, state);
    updateDoors(dt, pp.s); drawHorde(pp.s, t); updateBeacons(t, true);
    sound(dt, t, state, pp);
  }
  function sound(dt, t, state, pp) {
    const au = ensureNodes(); if (!au) return;
    const { AC } = au, now = AC.currentTime, play = state === 'play';
    scheduleAlarm(au);
    const paDuck = now < A.pa ? 0.3 : 1;
    A.alarm.ag.gain.setTargetAtTime(play || state === 'dying' ? 0.085 * paDuck : 0, now, 0.15);
    if (play && ST.chaseT > 0.6 && now > A.nextPA) { if (A.nextPA) announce(au); A.nextPA = now + (A.nextPA ? 38 + Math.random() * 30 : 0.4); }
    // which way they are: the mean position of the ones close behind, against where you're facing
    const P = posAt(HD.panS || 0, 0, {}), dx = P.x - G.player.x, dz = P.z - G.player.z, yaw = G.player.yaw, rx = Math.cos(yaw), rz = -Math.sin(yaw), fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const dl = Math.hypot(dx, dz) || 1, pan = clamp((dx * rx + dz * rz) / dl, -1, 1) * 0.85, behind = (dx * fx + dz * fz) / dl < 0;
    // before they're through the doors you only hear them, far off and muffled; then all of it
    const gap = Math.max(0.5, pp.s - HD.frontS), started = ST.chaseT > 2.2, close = clamp(1 - gap / 40, 0, 1), dens = clamp(HD.nearN / 18, 0, 1);
    const crowdK = !play || !started ? 0 : (HD.burst ? 1 : 0.45) * (0.25 + 0.75 * close);
    for (const [k, base, j] of [['low', 0.32, 0.9], ['high', 0.07, 1.4], ['roar', 0.1, 0.6]]) { const cn = A.crowd[k]; cn.g.gain.setTargetAtTime(crowdK * base * (0.4 + 0.6 * dens) * (1 - j * 0.5 + Math.random() * j), now, 0.025); cn.pn.pan.setTargetAtTime(pan, now, 0.1); }
    A.crowd.low.bf.frequency.setTargetAtTime(140 + 120 * close, now, 0.2); A.crowd.high.bf.frequency.setTargetAtTime(behind ? 1700 : 2600, now, 0.2);
    if (!play) return;
    // footsteps you can pick out, from the nearest of them
    if (started && HD.burst && gap < 26 && now > A.nextStep) { A.nextStep = now + 0.05 + 0.25 * (1 - close) + Math.random() * 0.08; G.rec('concrete', { vol: 0.12 + 0.5 * close, rate: 0.8 + Math.random() * 0.45, pan: pan + (Math.random() - 0.5) * 0.4, freq: 900 + 5000 * close, vary: 0.15 }); }
    // screams, more of them and louder the closer they get, overlapping
    if (started && now > A.nextScream) { A.nextScream = now + (0.35 + 2.4 * (1 - close)) * (0.5 + Math.random()); const v = (HD.burst ? 0.18 + 0.55 * close : 0.08);
      if (Math.random() < 0.55) G.rec('scream', { vol: v, rate: 0.7 + Math.random() * 0.6, pan: pan + (Math.random() - 0.5) * 0.5, freq: 1500 + 7000 * close, vary: 0.1 }) || screech(au, v * 0.5, pan, gap);
      else screech(au, v * 0.45, pan + (Math.random() - 0.5) * 0.4, gap); }
    // metal: something knocked flying when they vault the junk, and now and then far behind
    if (A.crashQ) { A.crashQ = 0; G.play('metal', { vol: 0.12 + 0.35 * close, rate: 0.55 + Math.random() * 0.6, pan }); G.rec('metal', { vol: 0.1 + 0.3 * close, rate: 0.6 + Math.random() * 0.4, pan }); }
    if (started && now > A.nextCrash) { A.nextCrash = now + 4 + Math.random() * 7; G.play('metal', { vol: 0.08, rate: 0.4 + Math.random() * 0.3, pan: pan * 0.5, freq: 900 }); noiseHit(au, 0.6, 260, 0.6, 0.12, pan, true, 'lowpass'); }
    if (A.boom) { A.boom = 0; G.rec('boom', { vol: 0.7, rate: 0.9, pan }); G.play('metal', { vol: 0.5, rate: 0.45, pan }); noiseHit(au, 0.9, 200, 0.5, 0.5, pan, true, 'lowpass'); G.shake(0.5); }
    if (A.bang) { A.bang = 0; noiseHit(au, 0.35, 150, 0.6, 0.35 + 0.3 * close, pan, true, 'lowpass'); G.play('metal', { vol: 0.25, rate: 0.5 + Math.random() * 0.2, pan }); }
    if (A.slam) { A.slam = 0; noiseHit(au, 0.25, 600, 0.6, 0.05, 0, true); }
    if (A.slamHit) { A.slamHit = 0; G.rec('boom', { vol: 0.35, rate: 1.3 }); G.play('metal', { vol: 0.25, rate: 0.7 }); }
    // your own body: a heart going faster as they close, breath when you sprint
    if (started && now > A.nextHeart) { A.nextHeart = now + lerp(0.9, 0.38, close); G.rec('heart', { vol: 0.15 + 0.6 * close, wet: false, vary: 0.02 }); }
    const sprint = G.player.stamina < 99 && Math.hypot(G.player.vx, G.player.vz) > 3.5;
    if (sprint && now > A.nextBreath) { const tired = 1 - G.player.stamina / 100; A.nextBreath = now + lerp(0.62, 0.36, tired); noiseHit(au, 0.22, 1300 + Math.random() * 300, 1.4, 0.03 + 0.07 * tired); noiseHit(au, 0.3, 700, 1.1, 0.02 + 0.05 * tired); }
    // a leaking pipe dripping as you pass it
    for (const [k, p] of R.leaks) { if (Math.abs(k - pp.k) > 1) continue; if (Math.random() < dt * 3) G.rec('drip', { vol: 0.25, rate: 0.9 + Math.random() * 0.3 }); }
  }

  return {
    R, buildPath, setup, spawn, stop, update, startWall, idx: kOf, isPath: (i, j) => kOf(i, j) >= 0, wall, light, bakeLights, decor, collide, hit, underLow, buildExit,
    exitCell: () => { const c = R.cells[R.cells.length - 1]; return { i: c[0], j: c[1] }; },
    stepsLeft: (i, j) => { const k = kOf(i, j); return k < 0 ? -1 : R.cells.length - 1 - k; },
    cellAt: (f) => R.cells[clamp(Math.round(f * (R.cells.length - 1)), 0, R.cells.length - 1)],
    sirenLevel: () => (ST.active ? 0.03 : 0),
    get active() { return ST.active; }, get gap() { return ST.ps - HD.frontS; }, get members() { return HD.members; }, HD, ST, frame, posAt, project, obst,
  };
}
