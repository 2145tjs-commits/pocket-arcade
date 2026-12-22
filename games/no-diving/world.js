// Where you are. There is no map: rooms hang off each other by their doorways, are only decided when they come into view, and
// a doorway you have left alone for a while may not lead back to what it led to before.
export const M4 = {
  id: () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
  mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; },
  inv(m) { const o = new Float32Array(16), a = Array.from({ length: 4 }, (_, r) => [m[r], m[4 + r], m[8 + r], m[12 + r], +(r === 0), +(r === 1), +(r === 2), +(r === 3)]); for (let c = 0; c < 4; c++) { let p = c; for (let r = c + 1; r < 4; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r; [a[c], a[p]] = [a[p], a[c]]; const d = a[c][c] || 1e-12; for (let k = 0; k < 8; k++) a[c][k] /= d; for (let r = 0; r < 4; r++) if (r !== c) { const f = a[r][c]; for (let k = 0; k < 8; k++) a[r][k] -= f * a[c][k]; } } for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) o[c * 4 + r] = a[r][4 + c]; return o; },
  pt: (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]],
  dir: (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2], m[1] * p[0] + m[5] * p[1] + m[9] * p[2], m[2] * p[0] + m[6] * p[1] + m[10] * p[2]],
  persp(fy, as, n, f) { const t = 1 / Math.tan(fy / 2); return new Float32Array([t / as, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]); },
  view(e, yaw, pitch, roll) { // looks along -z at yaw 0
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll); let r = [cy, 0, -sy], u = [sy * sp, cp, cy * sp]; const b = [sy * cp, -sp, cy * cp]; const r2 = r.map((v, i) => v * cr + u[i] * sr); u = u.map((v, i) => v * cr - r[i] * sr); r = r2;
    const d = (a) => -(a[0] * e[0] + a[1] * e[1] + a[2] * e[2]); return new Float32Array([r[0], u[0], b[0], 0, r[1], u[1], b[1], 0, r[2], u[2], b[2], 0, d(r), d(u), d(b), 1]); },
  mirrorY: (h) => new Float32Array([1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 2 * h, 0, 1]),
};
export function doorOf(t, i) { // the middle of the opening on its outer plane, which way is out, and which way is along
  const d = t.doors[i], o = 0.2, y = d.k ? 1.25 : 0; return { c: d.s === 0 ? [-o, y, d.u] : d.s === 1 ? [t.W + o, y, d.u] : d.s === 2 ? [d.u, y, -o] : [d.u, y, t.D + o], n: d.s === 0 ? [-1, 0, 0] : d.s === 1 ? [1, 0, 0] : d.s === 2 ? [0, 0, -1] : [0, 0, 1], x: d.s < 2 ? [0, 0, 1] : [1, 0, 0], w: d.k ? 1.2 : 1, h: d.k ? 1 : 2.4, k: d.k };
}
// how likely each kind of room is to follow another: corridors join everything, daylight gets rarer the deeper you go
const NEXT = { hall: { corridor: 5, showers: 2, columns: 2, well: 1 }, basin: { corridor: 5, showers: 2, stair: 1, columns: 1 }, corridor: { corridor: 3.4, showers: 2.4, hall: 1.7, basin: 1.7, columns: 2, lockers: 2.6, stair: 1.7, well: 1.6 }, showers: { corridor: 4, lockers: 3, columns: 1.6, basin: 1 }, stair: { corridor: 5, lockers: 2 }, columns: { corridor: 5, basin: 1.4, well: 1.2, showers: 1.2 }, lockers: { corridor: 4, showers: 3, hall: 0.7, columns: 1 }, well: { corridor: 5, columns: 1.2, stair: 1 } };
export function createWorld(T, seed = 7) {
  let s = seed >>> 0 || 1; const rnd = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  let ids = 0, depth = 0; const W = { changes: 0, nodes: new Set() };
  const pick = (o) => { const e = Object.entries(o); let q = rnd() * e.reduce((a, b) => a + b[1], 0); for (const [k, v] of e) if ((q -= v) <= 0) return k; return e[0][0]; };
  function node(name, from) {
    const t = T[name], n = { id: ++ids, t, name, seed: Math.floor(rnd() * 900) / 10 + 1, mirror: rnd() < 0.5, links: t.doors.map(() => null), M: null, seen: 0, deep: from ? from.deep + 1 : 0, inks: [] };
    // its lamps: most buzz along, some stutter, some have been dead for years. Further in, more of them are
    const q = rnd() - Math.min(0.25, n.deep * 0.02); n.lamp = name === 'stair' ? 0.8 : q < 0.06 ? 0 : q < 0.24 ? 0.4 : 1; n.flick = rnd() < 0.36 ? 1 + rnd() : 0; n.ph = rnd() * 99; n.sun = t.sunny ? 0.8 + rnd() * 0.3 : 1; n.dirt = 0.75 + rnd() * 0.65;
    const k = name === 'lockers' ? 3 : rnd() < 0.55 ? 1 + Math.floor(rnd() * 2) : 0;
    for (let i = 0, tr = 0; i < k && tr < 20; tr++) { const sd = Math.floor(rnd() * 4), L = sd < 2 ? t.D : t.W, u = 1 + rnd() * (L - 2); if (t.doors.some((d) => d.s === sd && Math.abs(d.u - u) < 2.1)) continue; n.inks.push([sd, u, 1.35 + rnd() * 0.35, Math.floor(rnd() * 16)]); i++; }
    W.nodes.add(n); return n;
  }
  function link(a, i) { // decide what is through this opening
    if (a.links[i]) return a.links[i]; const k = a.t.doors[i].k; let name;
    if (k) { const c = Object.keys(T).filter((q) => T[q].doors.some((d) => d.k)); name = c[Math.floor(rnd() * c.length)]; } else { name = pick(NEXT[a.name]); if (a.name === 'corridor' && a.t.doors[i].s >= 2 && rnd() < 0.42) name = 'corridor'; }
    const b = node(name, a), c = T[name].doors.map((d, q) => q).filter((q) => T[name].doors[q].k === k); let j = c[Math.floor(rnd() * c.length)]; if (name === 'corridor' && a.name === 'corridor' && a.t.doors[i].s >= 2) j = rnd() < 0.5 ? 0 : 1; // end to end: it only gets longer
    a.links[i] = { n: b, d: j }; b.links[j] = { n: a, d: i }; return a.links[i];
  }
  const ang = (v) => Math.atan2(v[0], v[2]);
  function place(a, i) { // the matrix that hangs the next room on this doorway
    const l = link(a, i), A = doorOf(a.t, i), B = doorOf(l.n.t, l.d), mir = l.n.mirror ? -1 : 1, nA = M4.dir(a.M, A.n), cA = M4.pt(a.M, A.c), th = Math.round((ang([-nA[0], 0, -nA[2]]) - ang([B.n[0] * mir, 0, B.n[2]])) / (Math.PI / 2)) * Math.PI / 2, c = Math.round(Math.cos(th)), q = Math.round(Math.sin(th));
    const m = new Float32Array([c * mir, 0, -q * mir, 0, 0, 1, 0, 0, q, 0, c, 0, 0, 0, 0, 1]), p = M4.pt(m, B.c); m[12] = cA[0] - p[0]; m[13] = 0; m[14] = cA[2] - p[2]; l.n.M = m; return l;
  }
  W.node = node; W.link = link; W.place = place;
  // called now and then: a doorway nobody has looked through for a while forgets what was behind it
  W.drift = (cur, visible, now) => {
    for (let i = 0; i < cur.links.length; i++) { const l = cur.links[i]; if (!l || cur.t.doors[i].k || visible.has(l.n) || l.fixed) continue; if (now - l.n.seen > 7 && !l.rolled) { l.rolled = true; if (rnd() < 0.30) { if (l.n.links[l.d]?.n === cur) l.n.links[l.d] = null; cur.links[i] = null; W.changes++; } } }
    if (W.nodes.size > 90) { const keep = new Set(), q = [[cur, 0]]; while (q.length) { const [n, d] = q.shift(); if (keep.has(n)) continue; keep.add(n); if (d < 6) for (const l of n.links) if (l) q.push([l.n, d + 1]); } for (const n of W.nodes) if (!keep.has(n)) W.nodes.delete(n); for (const n of keep) n.links.forEach((l, i) => { if (l && !keep.has(l.n)) n.links[i] = null; }); }
  };
  return W;
}
/* ---- solid ground ---- */
export function ground(t, x, z, y, r = 0.13) { let g = t.base; for (const [a, b, c, d, e, f] of t.pits) if (x > a && x < c && z > b && z < d) g = e + (f - e) * (z - b) / (d - b); let best = g; for (const s of t.solids) if (x > s[0] - r && x < s[3] + r && z > s[1 + 1] - r && z < s[5] + r && s[4] <= y + 0.4 && s[4] > best) best = s[4]; return best; }
function blocked(t, x, z, y, h, r) { const g = ground(t, x, z, y); if (g > y + 0.4 || g < y - 1.7) return true; for (const s of t.solids) if (x > s[0] - r && x < s[3] + r && z > s[2] - r && z < s[5] + r && s[4] > y + 0.4 && s[1] < y + h) return true; for (const [a, b, c, d, e, f] of t.pits) { const inside = x > a - r && x < c + r && z > b - r && z < d + r && !(x > a + r && x < c - r && z > b + r && z < d - r); if (inside && y < Math.min(-0.45, 0)) { const gi = x > a && x < c && z > b && z < d; const hi = !gi || x < a + r || x > c - r || z < b + r || z > d - r; if (hi && !t.solids.some((s) => x > s[0] - r && x < s[3] + r && z > s[2] - r && z < s[5] + r && s[4] <= y + 0.4 && s[4] > y - 0.25)) return true; } } return false; }
export function move(t, p, dx, dz, h) { // slide along whatever is in the way
  const r = 0.26, free = (x, z) => { let ok = x > r && x < t.W - r && z > r && z < t.D - r; if (!ok && p[1] > -0.3) for (const d of t.doors) { if (d.k) continue; const u = d.s < 2 ? z : x, out = d.s === 0 ? -x : d.s === 1 ? x - t.W : d.s === 2 ? -z : z - t.D; if (Math.abs(u - d.u) < 0.98 - r && out > -r - 0.05 && out < 0.6) ok = true; } return ok && !blocked(t, Math.min(Math.max(x, 0.01), t.W - 0.01), Math.min(Math.max(z, 0.01), t.D - 0.01), p[1], h, r * 0.85); };
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.08)); for (let i = 0; i < n; i++) { const x = p[0] + dx / n, z = p[2] + dz / n; if (free(x, z)) { p[0] = x; p[2] = z; } else if (free(x, p[2])) p[0] = x; else if (free(p[0], z)) p[2] = z; }
}
export function cast(t, o, d) { // how far a ray gets (room box and solids only: enough to know where the torch lands)
  let T = 40; for (let k = 0; k < 3; k++) { const hi = [t.W, t.H, t.D][k], lo = k === 1 ? t.low : 0; if (d[k] > 1e-5) T = Math.min(T, (hi - o[k]) / d[k]); else if (d[k] < -1e-5) T = Math.min(T, (lo - o[k]) / d[k]); }
  for (const s of t.solids) { let a = 0.02, b = T; for (let k = 0; k < 3 && a < b; k++) { const i = 1 / (d[k] || 1e-9), p = (s[k] - o[k]) * i, q = (s[k + 3] - o[k]) * i; a = Math.max(a, Math.min(p, q)); b = Math.min(b, Math.max(p, q)); } if (a < b && a > 0.02) T = a; } return Math.max(0.1, T);
}
