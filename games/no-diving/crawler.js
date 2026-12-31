// THE GRINNER. Something blind came up out of the pools. It has no eyes, so it finds you by what you make it hear:
// running, splashing, a hard landing. It goes room to room by the same doorways you do, and it remembers where it last heard you.
export function createCrawler(X) {
  const { M4, ground, doorOf, vao, loft, basis, lerp, clamp, sound } = X;
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(a[0], a[1], a[2]), norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], up = [0, 1, 0], rnd = (a, b) => a + Math.random() * (b - a);
  const K = 1.4, SH = 0.62 * K, HH = 0.55 * K, TL = 0.66 * K, A1 = 0.5 * K, A2 = 0.56 * K, L1 = 0.54 * K, L2 = 0.56 * K, R0 = 0.34;
  const fat = (b, s) => { for (const i of [0, 1, 2, 8, 9, 10]) b[i] *= s; return b; }, big = (b) => { for (const i of [0, 1, 2, 4, 5, 6, 8, 9, 10]) b[i] *= K; return b; }; // radii and the head grow with it
  const C = { node: null, state: 'off', x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, speed: 0, phase: 0, spawnAt: 45, target: null, shriekT: 0, clickT: 2, raspT: 6, stuckT: 0, jitT: 0, jitA: 0,
    goal: null, goalT: 0, searchT: 0, emerge: 0, jaw: 0, jawT: 0, head: 0, headTo: 0, headT: 0, roll: 0, rollTo: 0, near: -1, kill: null, legs: [], parts: [], grin: [0, 0, 0], mesh: null, lastDist: 14 };

  /* ---- the body: lofted like yours, the head a flat stump with a grin cut round the front ---- */
  const prof = (u, p) => { for (let i = 1; i < p.length; i++) if (u <= p[i][0]) { const k = (u - p[i - 1][0]) / (p[i][0] - p[i - 1][0]); return lerp(p[i - 1][1], p[i][1], k * k * (3 - 2 * k)); } return p[p.length - 1][1]; };
  function limb(r0, r1) { const R = [[0.03, r0 * 0.5, r0 * 0.5]]; for (let i = 0; i <= 16; i++) { const u = i / 16, knob = Math.exp(-((u / 0.12) ** 2)) * 0.3 + Math.exp(-(((u - 1) / 0.1) ** 2)) * 0.35, r = lerp(r0, r1, u) * (1 + knob) * (1 + 0.06 * Math.sin(u * 37)); R.push([-u, r, r * 0.86]); } R.push([-1.03, r1 * 0.5, r1 * 0.5]); return loft(R, 14); }
  function teeth(lower) { // two crooked rows along each lip of the grin, in the head's own space (front is +z)
    let s = lower ? 77 : 33; const rr = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }, v = [], e = [];
    const quad = (p, c) => { let n = norm(cross(sub(p[1], p[0]), sub(p[3], p[0]))); const m = mul(add(add(p[0], p[1]), add(p[2], p[3])), 0.25); if (dot(n, sub(m, c)) < 0) n = mul(n, -1); const b = v.length / 8; for (const q of p) v.push(...q, ...n, 0, 0); e.push(b, b + 1, b + 2, b, b + 2, b + 3); };
    for (let row = 0; row < 2; row++) for (let th = -1.17 + row * 0.034; th <= 1.18; th += 0.068) {
      const q = th / 1.25, cy = 0.085 + 0.05 * q * q, half = 0.026 * (1 - (th / 1.32) ** 2) + 0.004, sc = Math.sqrt(Math.max(0.2, 1 - (th / 1.3) ** 2)), R = 0.233 - row * 0.006;
      const rad = [Math.sin(th), 0, Math.cos(th)], tg = [Math.cos(th), 0, -Math.sin(th)], b = [rad[0] * R, lower ? cy - half - 0.003 : cy + half + 0.003, rad[2] * R];
      const d = norm(add([0, lower ? 1 : -1, 0], add(mul(rad, 0.22 + rr() * 0.25 - row * 0.12), add(mul(tg, (rr() - 0.5) * 0.7), [0, 0, 0]))));
      const L = (half * (0.85 + rr() * 0.5) + 0.004) * (row ? 0.85 : 1), w = (0.0062 + rr() * 0.0026) * (0.7 + 0.3 * sc), dp = 0.004 + rr() * 0.002, tip = rr() < 0.35 ? 0.12 : 0.45;
      const t = norm(sub(tg, mul(d, dot(tg, d)))), n = cross(d, t), T = add(b, mul(d, L)), c = add(b, mul(d, L * 0.5));
      const B = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => add(b, add(mul(t, i * w), mul(n, j * dp)))), P = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => add(T, add(mul(t, i * w * tip), mul(n, j * dp * 0.5))));
      for (let k = 0; k < 4; k++) quad([B[k], B[(k + 1) % 4], P[(k + 1) % 4], P[k]], c); quad(P, c);
    }
    return { v: vao(new Float32Array(v), new Uint32Array(e), [[0, 3, 0], [1, 3, 3], [2, 2, 6]], 8), n: e.length };
  }
  C.build = () => {
    const T = [[0.04, 0.05, 0.04]]; for (let i = 0; i <= 20; i++) { const u = i / 20, w = prof(u, [[0, 0.1], [0.12, 0.13], [0.3, 0.145], [0.55, 0.095], [0.7, 0.082], [0.88, 0.115], [1, 0.07]]), h = prof(u, [[0, 0.075], [0.3, 0.11], [0.6, 0.068], [0.88, 0.085], [1, 0.05]]), rib = u > 0.12 && u < 0.5 ? 1 + 0.07 * Math.max(0, Math.sin(u * 55)) : 1; T.push([-u, w * rib, h * rib, 0.03 * Math.sin(u * Math.PI)]); } T.push([-1.04, 0.03, 0.03]);
    const N = [[0.02, 0.05, 0.05]]; for (let i = 0; i <= 14; i++) { const u = i / 14, r = lerp(0.1, 0.078, u) * (1 + 0.07 * Math.sin(u * 21)); N.push([-u, r, r * 0.9 * (1 + 0.05 * Math.sin(u * 15 + 1))]); } N.push([-1.02, 0.05, 0.05]);
    const H = [[0, 0, 0], [0.004, 0.1, 0.1], [0.015, 0.17, 0.17], [0.035, 0.205, 0.205]]; for (let y = 0.05; y < 0.236; y += 0.012) { const r = 0.226 + 0.003 * Math.sin(y * 170); H.push([y, r, r]); }
    for (const [y, r] of [[0.245, 0.229], [0.255, 0.239], [0.263, 0.237], [0.27, 0.227], [0.274, 0.213], [0.277, 0.19], [0.279, 0.14], [0.281, 0.09], [0.282, 0.04], [0.2825, 0]]) H.push([y, r, r]);
    const hand = [[0.01, 0.02, 0.012]]; for (let i = 0; i <= 10; i++) { const u = i / 10; hand.push([-u, prof(u, [[0, 0.03], [0.35, 0.055], [0.8, 0.045], [1, 0.012]]) * (1 + 0.12 * Math.sin(u * 30)), 0.016]); }
    C.mesh = { torso: loft(T, 22), neck: loft(N, 18), head: loft(H, 48), arm: limb(0.05, 0.036), fore: limb(0.04, 0.026), thigh: limb(0.062, 0.042), shin: limb(0.044, 0.03), hand: loft(hand, 12), teethU: teeth(false), teethL: teeth(true) };
  };

  /* ---- where it can be ---- */
  function free(t, x, z, y) {
    let ok = x > R0 && x < t.W - R0 && z > R0 && z < t.D - R0;
    if (!ok) for (const d of t.doors) { if (d.k) continue; const u = d.s < 2 ? z : x, out = d.s === 0 ? -x : d.s === 1 ? x - t.W : d.s === 2 ? -z : z - t.D; if (Math.abs(u - d.u) < 0.95 - R0 && out > -R0 - 0.05 && out < 0.9) { ok = true; break; } }
    if (!ok) return false;
    for (const s of t.solids) if (x > s[0] - R0 && x < s[3] + R0 && z > s[2] - R0 && z < s[5] + R0 && s[4] > y + 1.0 && s[1] < y + 1.1) return false;
    return true;
  }
  const gnd = (t, x, z, y) => ground(t, clamp(x, 0.02, t.W - 0.02), clamp(z, 0.02, t.D - 0.02), y);
  function spot(t, water) { for (let k = 0; k < 24; k++) { const w = water && t.water.length ? t.water[Math.floor(Math.random() * t.water.length)] : [0, 0, t.W, t.D], x = rnd(w[0] + 0.8, w[2] - 0.8), z = rnd(w[1] + 0.8, w[3] - 0.8), y = gnd(t, x, z, 9); if (free(t, x, z, y)) return [x, y, z]; } return null; }
  function pathTo(goal, maxD) { // fewest doorways from where it is to that room, through rooms that are already decided
    if (!C.node || !goal) return null; if (C.node === goal) return { doors: [], hops: 0, entry: -1 };
    const prev = new Map([[C.node, null]]); let q = [C.node];
    for (let d = 0; d < maxD && q.length; d++) { const nq = []; for (const n of q) n.links.forEach((l, i) => { if (!l || n.t.doors[i].k || prev.has(l.n)) return; prev.set(l.n, { n, i, d: l.d }); nq.push(l.n); });
      if (prev.has(goal)) { const doors = []; let x = goal; const entry = prev.get(goal).d; while (prev.get(x)) { const p = prev.get(x); doors.unshift(p.i); x = p.n; } return { doors, hops: doors.length, entry }; } q = nq; }
    return null;
  }
  function rooms(from, maxD) { const out = [], seen = new Set([from]); let q = [from]; for (let d = 1; d <= maxD && q.length; d++) { const nq = []; for (const n of q) n.links.forEach((l, i) => { if (!l || n.t.doors[i].k || seen.has(l.n)) return; seen.add(l.n); nq.push(l.n); out.push([l.n, d]); }); q = nq; } return out; }
  function resetLegs() { C.legs = [0, 1, 2, 3].map((i) => { const f = ideal(i); return { foot: f, from: f.slice(), to: f.slice(), t: 1 }; }); }
  function place(n, p, yaw) { C.node = n; [C.x, C.y, C.z] = p; C.yaw = yaw; C.vx = C.vz = 0; C.speed = 0; C.goal = null; C.target = null; C.near = -1; resetLegs(); }
  const spawn = (E, water) => spawnIn(E, water, 2) || spawnIn(E, water, 1); // two or more doorways off if it can, else the room next door
  function spawnIn(E, water, min) {
    const all = rooms(E.cur, 5).filter(([n, d]) => d >= min && d <= 4), hid = all.filter(([n]) => !E.vis.has(n)); // out of sight, or rising out of a pool you can see
    let wet = water ? all.filter(([n]) => n.t.water.length) : []; if (!hid.length && !wet.length) return false; const c = hid.length ? hid : wet; if (!water && !hid.length) return false; if (wet.some(([n]) => !E.vis.has(n))) wet = wet.filter(([n]) => !E.vis.has(n)); const [n] = (wet.length ? wet : c)[Math.floor(Math.random() * (wet.length || c.length))]; const p = spot(n.t, wet.length > 0); if (!p) return false;
    place(n, p, rnd(0, 6.28)); if (wet.length) { C.state = 'emerge'; C.emerge = 1; sound('splash', [p[0], p[1], p[2]], 1); } else C.state = 'lurk'; return true;
  }
  C.reset = () => { C.node = null; C.state = 'off'; C.kill = null; C.parts = []; C.spawnAt = rnd(40, 70); C.jaw = 0; C.emerge = 0; };
  C.devSpawn = (E, pl, fw) => { // a few steps in front of you, facing you, already coming
    const t = E.cur.t; for (const d of [4.5, 3.5, 2.6, 1.8]) { const x = clamp(pl[0] + fw[0] * d, 0.6, t.W - 0.6), z = clamp(pl[2] + fw[2] * d, 0.6, t.D - 0.6), y = gnd(t, x, z, pl[1] + 1); if (free(t, x, z, y)) {
      place(E.cur, [x, y, z], Math.atan2(x - pl[0], z - pl[2])); C.state = 'hunt'; C.target = { node: E.cur, p: pl.slice() }; C.emerge = 0; C.kill = null; pose(); return true; } }
    return false;
  };

  /* ---- moving ---- */
  function cross_(i) { // through a doorway into the room behind it, keeping its limbs where they were if both rooms are in view
    const L = C.node.links[i]; if (!L) { C.goal = null; return; } const A = C.node, B = L.n, Dj = doorOf(B.t, L.d);
    let ok = false; if (A.M && B.M) { const R = M4.mul(M4.inv(B.M), A.M), p = M4.pt(R, [C.x, C.y, C.z]); if (Math.hypot(p[0] - Dj.c[0], p[2] - Dj.c[2]) < 1.6) { const f = M4.dir(R, [-Math.sin(C.yaw), 0, -Math.cos(C.yaw)]); [C.x, C.y, C.z] = p; C.yaw = Math.atan2(-f[0], -f[2]); for (const l of C.legs) { l.foot = M4.pt(R, l.foot); l.from = M4.pt(R, l.from); l.to = M4.pt(R, l.to); } ok = true; } }
    C.node = B; if (!ok) { const p = sub(Dj.c, mul(Dj.n, 0.35)); C.x = p[0]; C.z = p[2]; C.y = gnd(B.t, p[0], p[2], C.y + 1); C.yaw = Math.atan2(Dj.n[0], Dj.n[2]); resetLegs(); }
    const v = M4.dir(ok ? M4.mul(M4.inv(B.M), A.M) : M4.id(), [C.vx, 0, C.vz]); C.vx = v[0]; C.vz = v[2]; C.goal = null; C.near = -1;
  }
  function moveTo(p, speed, dt, turn) {
    const t = C.node.t, dx = p[0] - C.x, dz = p[2] - C.z, d = Math.hypot(dx, dz); if (d < 0.05) { C.speed *= 0.8; return d; }
    let want = Math.atan2(-dx, -dz); if (C.jitT > 0) { C.jitT -= dt; want += C.jitA; }
    let dy = ((want - C.yaw + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; C.yaw += clamp(dy, -turn * dt, turn * dt);
    const al = Math.max(0, Math.cos(dy)), sp = speed * (0.35 + 0.65 * al) * Math.min(1, d / 0.4 + 0.3), fx = -Math.sin(C.yaw), fz = -Math.cos(C.yaw), k = 1 - Math.exp(-dt * 7);
    C.vx += (fx * sp - C.vx) * k; C.vz += (fz * sp - C.vz) * k;
    const mx = C.vx * dt, mz = C.vz * dt, n = Math.max(1, Math.ceil(Math.hypot(mx, mz) / 0.08)), x0 = C.x, z0 = C.z;
    for (let i = 0; i < n; i++) { const x = C.x + mx / n, z = C.z + mz / n; if (free(t, x, z, C.y)) { C.x = x; C.z = z; } else if (free(t, x, C.z, C.y)) C.x = x; else if (free(t, C.x, z, C.y)) C.z = z; }
    const got = Math.hypot(C.x - x0, C.z - z0) / dt; C.speed = got;
    if (sp > 0.3 && got < sp * 0.25) { if ((C.stuckT += dt) > 0.45) { C.stuckT = 0; C.jitT = rnd(0.5, 0.9); C.jitA = (Math.random() < 0.5 ? -1 : 1) * rnd(1.1, 1.7); } } else C.stuckT = 0;
    return d;
  }
  function toDoor(i, speed, dt, turn) { // walk to an opening and through it
    const D = doorOf(C.node.t, i), p = add(D.c, mul(D.n, 0.45)); C.near = i; moveTo(p, speed, dt, turn);
    const out = (C.x - D.c[0]) * D.n[0] + (C.z - D.c[2]) * D.n[2], lat = (C.x - D.c[0]) * D.x[0] + (C.z - D.c[2]) * D.x[2]; if (out > -0.05 && Math.abs(lat) < 0.95) cross_(i);
  }
  function wanderGoal(E) {
    const toYou = pathTo(E.cur, 6), r = Math.random(), opts = C.node.t.doors.map((d, i) => i).filter((i) => !C.node.t.doors[i].k && C.node.links[i]);
    if (toYou && toYou.hops > 0 && r < 0.55) return { door: toYou.doors[0] };
    if (opts.length && r < 0.8 && C.node !== E.cur) return { door: opts[Math.floor(Math.random() * opts.length)] };
    const p = spot(C.node.t, false); return p ? { p } : opts.length ? { door: opts[0] } : null;
  }

  /* ---- the body following along ---- */
  const dirs = () => ({ f: [-Math.sin(C.yaw), 0, -Math.cos(C.yaw)], r: [Math.cos(C.yaw), 0, -Math.sin(C.yaw)] });
  function anchors() {
    const { f, r } = dirs(), sp = clamp(C.speed, 0, 2), und = Math.sin(C.phase) * 0.035 * sp, bob = Math.abs(Math.sin(C.phase)) * 0.022 * sp, b = [C.x, C.y, C.z], low = C.state === 'hunt' ? 0.07 : 0;
    const S = add(b, add(mul(f, 0.12 * K), add(mul(r, und), [0, SH + bob - low, 0]))), P = add(b, add(mul(f, -(TL - 0.12 * K)), add(mul(r, -und), [0, HH - low * 0.5, 0])));
    return { f, r, S, P, A: [sub(S, mul(r, 0.13 * K)), add(S, mul(r, 0.13 * K)), sub(P, mul(r, 0.115 * K)), add(P, mul(r, 0.115 * K))] };
  }
  function ideal(i) { const { f, r, A } = anchors(), s = i % 2 ? 1 : -1, fr = i < 2, p = add(A[i], add(mul(r, s * 0.36 * K), add(mul(f, fr ? 0.3 * K : -0.04), [C.vx * 0.24, 0, C.vz * 0.24]))); p[1] = C.node ? gnd(C.node.t, p[0], p[2], C.y + 0.7) : C.y; return p; }
  function legs(dt) {
    const t = C.node.t, sp = C.speed, dur = clamp(0.3 - sp * 0.045, 0.12, 0.3), nb = [[1, 2], [0, 3], [0, 3], [1, 2]];
    C.legs.forEach((L, i) => {
      if (L.t < 1) { L.t = Math.min(1, L.t + dt / dur); const u = L.t, k = u * u * (3 - 2 * u); L.foot = add(L.from, mul(sub(L.to, L.from), k)); L.foot[1] += Math.sin(u * Math.PI) * (0.1 + sp * 0.025); if (L.t === 1) sound('slap', L.to, t.wy > -90 && L.to[1] < t.wy + 0.05 ? 1.5 : 1); return; }
      const id = ideal(i), off = Math.hypot(id[0] - L.foot[0], id[2] - L.foot[2]); if (off > 1.6) { L.foot = id; return; }
      if (off > 0.28 + sp * 0.09 && nb[i].every((j) => C.legs[j].t >= 1)) { L.t = 0; L.from = L.foot.slice(); L.to = id; }
    });
  }
  function ik(h, a, A, B, hint) { const d = sub(a, h), L0 = len(d) || 1e-3, L = Math.min(L0, A + B - 0.01), dn = mul(d, 1 / L0), c = clamp((A * A + L * L - B * B) / (2 * A * L), -1, 1), s = Math.sqrt(1 - c * c); const k = norm(sub(hint, mul(dn, dot(hint, dn)))); return { knee: add(h, add(mul(dn, A * c), mul(k, A * s))), end: add(h, mul(dn, L)) }; }
  const fwdFor = (y, f) => (Math.abs(dot(norm(y), up)) > 0.85 ? f : up);
  function pose(Kp) { // build every part's matrix, in its room's own space
    const { f, r, S, P, A } = anchors(), hunt = C.state === 'hunt' || !!Kp, hy = C.yaw + C.head, fh0 = [-Math.sin(hy), 0, -Math.cos(hy)], rh = [Math.cos(hy), 0, -Math.sin(hy)], parts = [], M = C.mesh;
    const N0 = add(S, add(mul(f, 0.05 * K), [0, 0.06 * K, 0])); let H0, fh = fh0, Yh;
    if (Kp) { fh = mul(Kp.camF, -1); H0 = add(Kp.eye, add(mul(Kp.camF, Kp.d), [0, -0.095 * K + Kp.sh[1], 0])); H0 = add(H0, mul(rh, Kp.sh[0])); Yh = norm(add(up, mul(fh, -0.18))); }
    else { H0 = add(N0, add(mul(fh0, (hunt ? 0.42 : 0.3) * K), [0, (hunt ? 0.25 : 0.38) * K, 0])); Yh = norm(add(up, add(mul(fh0, hunt ? 0.22 : 0.08), mul(rh, C.roll)))); }
    const put = (m, b, k) => parts.push({ m, b, k });
    put(M.torso, fat(basis(S, sub(S, P), up, len(sub(S, P))), K), 3);
    const nk = sub(N0, H0); put(M.neck, fat(basis(N0, nk, fwdFor(nk, f), len(nk) + 0.02), K), 3);
    const hb = big(basis(H0, Yh, fh, 1)); put(M.head, hb, 5); put(M.teethU, hb, 4); put(M.teethL, big(basis(sub(H0, mul(Yh, C.jaw * K)), Yh, fh, 1)), 4);
    C.grin = add(H0, add(mul(Yh, 0.09 * K), mul(norm(sub(fh, mul(Yh, dot(fh, Yh)))), 0.23 * K)));
    C.legs.forEach((L, i) => { const s = i % 2 ? 1 : -1, fr = i < 2, a = A[i], ft = add(L.foot, [0, 0.035, 0]), hint = add(mul(r, s * 0.75), add([0, 0.7, 0], mul(f, fr ? 0.15 : -0.25))), U = fr ? A1 : L1, D = fr ? A2 : L2, j = ik(a, ft, U, D, hint);
      const u1 = sub(a, j.knee), u2 = sub(j.knee, j.end); put(fr ? M.arm : M.thigh, fat(basis(a, u1, fwdFor(u1, f), U), K), 3); put(fr ? M.fore : M.shin, fat(basis(j.knee, u2, fwdFor(u2, f), D), K), 3);
      const hd = norm(add(mul(r, s * 0.6), mul(f, fr ? 0.85 : 0.2))); put(M.hand, fat(basis(j.end, mul(hd, -1), up, (fr ? 0.22 : 0.2) * K), K), 3); });
    const off = C.emerge > 0 ? C.emerge * C.emerge * 1.3 : 0; if (off) for (const p of parts) p.b[13] -= off; if (off) C.grin[1] -= off;
    C.parts = parts;
  }

  /* ---- what it does ---- */
  C.update = (dt, E) => {
    if (!C.mesh) return null;
    if (C.state === 'off') { if (E.playT > C.spawnAt && E.depth >= 1 && !spawn(E, true)) C.spawnAt = E.playT + 5; return null; }
    if (!E.world.nodes.has(C.node)) { C.reset(); C.spawnAt = E.playT + 20; return null; }
    C.shriekT -= dt; const t = C.node.t, same = C.node === E.cur;
    if (C.state === 'emerge') { C.emerge = Math.max(0, C.emerge - dt / 3.2); C.y = gnd(t, C.x, C.z, C.y + 1); if (!C.emerge) C.state = 'lurk'; }
    else {
      // listening: how far the sound has to travel, and how much of it the walls take
      let R = E.noise, d = 99; const pth = same ? null : pathTo(E.cur, 4);
      if (same) d = Math.hypot(E.pl[0] - C.x, E.pl[1] - C.y, E.pl[2] - C.z);
      else if (pth) { const a = doorOf(C.node.t, pth.doors[0]).c, b = doorOf(E.cur.t, pth.entry).c; d = Math.hypot(a[0] - C.x, a[2] - C.z) + 5 * (pth.hops - 1) + Math.hypot(b[0] - E.pl[0], b[2] - E.pl[2]); R *= 0.75 ** pth.hops; }
      C.lastDist = d;
      if ((R > 0 && d < R) || (same && d < 1.3 && !E.dev)) { const was = C.state; C.target = { node: E.cur, p: E.pl.slice() }; C.state = 'hunt'; if (was !== 'hunt' && C.shriekT <= 0) { C.shriekT = 9; sound('shriek', [C.x, C.y + 1, C.z], 1); C.jawT = 1; } }
      if (C.state === 'hunt') {
        const g = C.target; if (!g || !E.world.nodes.has(g.node)) { C.state = 'search'; C.searchT = 7; }
        else if (C.node === g.node) { const close = same && d < 2.6 && !E.dev; if (moveTo(g.p, close ? 4.6 : 3.0, dt, 7) < 0.5) { C.state = 'search'; C.searchT = 7; C.goal = null; } }
        else { const p = pathTo(g.node, 7); if (p) toDoor(p.doors[0], 3.0, dt, 7); else { C.state = 'search'; C.searchT = 7; } }
      } else if (C.state === 'search') {
        if ((C.searchT -= dt) < 0) { C.state = 'lurk'; C.goal = null; }
        else { if (!C.goal || (C.goalT -= dt) < 0) { const a = rnd(0, 6.28), p = [clamp(C.x + Math.sin(a) * 2.5, 0.6, t.W - 0.6), 0, clamp(C.z + Math.cos(a) * 2.5, 0.6, t.D - 0.6)]; C.goal = { p }; C.goalT = rnd(1.5, 2.5); } moveTo(C.goal.p, 0.7, dt, 3); }
      } else { // lurk: drifting through the rooms, always somewhere near you
        if (!pathTo(E.cur, 6) && !spawn(E, false)) { C.reset(); C.spawnAt = E.playT + 15; return null; }
        if (!C.goal || (C.goalT -= dt) < 0) { C.goal = wanderGoal(E); C.goalT = rnd(7, 12); }
        if (C.goal?.door !== undefined) { if (C.node.links[C.goal.door]) toDoor(C.goal.door, 0.9, dt, 3); else C.goal = null; }
        else if (C.goal?.p) { if (moveTo(C.goal.p, 0.85, dt, 3) < 0.5) C.goal = null; }
      }
      if (C.state !== 'hunt') C.near = C.goal?.door ?? -1;
      C.y += (gnd(C.node.t, C.x, C.z, C.y + 1) - C.y) * (1 - Math.exp(-dt * 8));
    }
    C.phase += C.speed * dt * 5.2; legs(dt);
    // the head: blind, it turns its whole face to listen
    if ((C.headT -= dt) < 0) { const h = C.state === 'hunt'; C.headTo = (Math.random() - 0.5) * (h ? 0.3 : 1.4); C.rollTo = (Math.random() - 0.5) * (h ? 0.15 : 0.6); C.headT = rnd(0.3, h ? 0.8 : 1.8); }
    const hk = 1 - Math.exp(-dt * 16); C.head += (C.headTo - C.head) * hk; C.roll += (C.rollTo - C.roll) * hk;
    C.jawT = Math.max(0, C.jawT - dt * 0.8); C.jaw += ((C.jawT > 0 ? 0.03 : C.state === 'hunt' ? 0.008 : 0) + Math.sin(E.playT * 31) * 0.002 * C.jawT - C.jaw) * (1 - Math.exp(-dt * 10));
    if ((C.clickT -= dt) < 0) { C.clickT = C.state === 'hunt' ? rnd(0.45, 0.9) : C.state === 'search' ? rnd(0.7, 1.3) : rnd(1.8, 3.6); sound('click', C.grin, 1); }
    if ((C.raspT -= dt) < 0) { C.raspT = rnd(5, 9); sound('rasp', C.grin, 1); }
    pose();
    if (!E.dev && same && C.state !== 'emerge' && Math.hypot(E.pl[0] - C.x, E.pl[2] - C.z) < 1.0 && Math.abs(E.pl[1] - C.y) < 1.3) return 'caught';
    return null;
  };
  C.killStep = (dt, eye, camF, k) => { // right in front of the camera, lunging in, mouth opening
    if (!C.kill) C.kill = { t: 0 }; const K = C.kill; K.t += dt; const b = add(eye, mul(camF, 1.25 * K));
    C.x = b[0]; C.z = b[2]; C.y = gnd(C.node.t, b[0], b[2], C.y + 1); C.yaw = Math.atan2(camF[0], camF[2]); C.state = 'hunt'; C.speed = 0; C.emerge = 0;
    const u = clamp(K.t / 0.22, 0, 1); C.jaw = lerp(0.01, 0.038, clamp(K.t / 0.35, 0, 1)) + Math.sin(K.t * 47) * 0.003; C.head = 0; C.roll = Math.sin(K.t * 23) * 0.06;
    pose({ eye, camF, d: lerp(1.1, 0.5, u * u * (3 - 2 * u)), sh: [Math.sin(K.t * 61) * 0.012 * k, Math.sin(K.t * 53 + 1) * 0.01 * k] });
  };
  return C;
}
