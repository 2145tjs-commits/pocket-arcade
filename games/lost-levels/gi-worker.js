// Bounced light for the Backrooms, traced for real. Every probe in a grid round the player fires rays through the level's
// cells (walls, doorways, pillars, floors, ceilings); where a ray lands, the lamps that can see that spot light it, the
// surface's own colour tints it, and part goes on to the probe. Repeating that over the grid gives several bounces.
// Each probe keeps six directions of light (an ambient cube), so the shader can light bumps from the side the light is on.
let S = null, P = null, busy = null;
const h16 = new Uint16Array(1), f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
function half(v) { f32[0] = v < 0 ? 0 : v > 60000 ? 60000 : v; const x = u32[0], e = ((x >> 23) & 255) - 112; return e <= 0 ? 0 : (e << 10) | ((x >> 13) & 1023); }
const mod = (a, n) => ((a % n) + n) % n;
const hit = { t: 0, n: 0, s: 0, x: 0, y: 0, z: 0 }; // n: 0 +x, 1 -x, 2 +y, 3 -y, 4 +z, 5 -z; s: 0 wall, 1 floor, 2 ceiling
function land(t, n, s, ox, oy, oz, dx, dy, dz) { hit.t = t; hit.n = n; hit.s = s; hit.x = ox + dx * t; hit.y = oy + dy * t; hit.z = oz + dz * t; return true; }
// walk a ray through the cells; true (and `hit`) when something solid is in the way before maxT
function trace(ox, oy, oz, dx, dy, dz, maxT) {
  const { cs, M, ci, cj, wE, wN, door, pil, flo, cei } = S;
  let i = Math.floor(ox / cs), j = Math.floor(oz / cs), t = 0;
  const si = dx > 0 ? 1 : -1, sj = dz > 0 ? 1 : -1;
  let tx = dx ? ((si > 0 ? i + 1 : i) * cs - ox) / dx : 1e9, tz = dz ? ((sj > 0 ? j + 1 : j) * cs - oz) / dz : 1e9;
  const ex = dx ? cs / Math.abs(dx) : 1e9, ez = dz ? cs / Math.abs(dz) : 1e9;
  for (let g = 0; g < 64; g++) {
    const a = i - ci, b = j - cj; if (a < 1 || b < 1 || a >= M - 1 || b >= M - 1) return false;
    const c = b * M + a, end = Math.min(tx, tz, maxT), p = pil[c];
    let best = 1e9, bn = 0, bs = 0;
    if (p > 0) { // a square pillar in the middle of the cell
      const mx = (i + 0.5) * cs, mz = (j + 0.5) * cs;
      const x1 = dx ? (mx - si * p - ox) / dx : (Math.abs(ox - mx) < p ? -1e9 : 1e9), x2 = dx ? (mx + si * p - ox) / dx : (Math.abs(ox - mx) < p ? 1e9 : -1e9);
      const z1 = dz ? (mz - sj * p - oz) / dz : (Math.abs(oz - mz) < p ? -1e9 : 1e9), z2 = dz ? (mz + sj * p - oz) / dz : (Math.abs(oz - mz) < p ? 1e9 : -1e9);
      const q = Math.max(x1, z1); if (q > 1e-4 && q < Math.min(x2, z2)) { best = q; bn = x1 > z1 ? (si > 0 ? 1 : 0) : (sj > 0 ? 5 : 4); }
    }
    if (dy < 0) { const q = (flo[c] - oy) / dy; if (q > 0 && q < best) { best = q; bn = 2; bs = 1; } } else if (dy > 0) { const q = (cei[c] - oy) / dy; if (q > 0 && q < best) { best = q; bn = 3; bs = 2; } }
    if (best <= end) return land(best, bn, bs, ox, oy, oz, dx, dy, dz);
    if (end >= maxT) return false;
    t = end; const y = oy + dy * t; let w, n, c2, u;
    if (tx < tz) { const e = si > 0 ? c : c - 1; w = wE[e]; n = si > 0 ? 1 : 0; c2 = c + si; if (w === 2) { u = oz + dz * t - j * cs; if (u > door[e * 6] && u < door[e * 6 + 1] && y < door[e * 6 + 2]) w = 0; } i += si; tx += ex; }
    else { const e = sj > 0 ? c : c - M; w = wN[e]; n = sj > 0 ? 5 : 4; c2 = c + sj * M; if (w === 2) { u = ox + dx * t - i * cs; if (u > door[e * 6 + 3] && u < door[e * 6 + 4] && y < door[e * 6 + 5]) w = 0; } j += sj; tz += ez; }
    if (w || y < flo[c2] || y > cei[c2]) return land(t, n, 0, ox, oy, oz, dx, dy, dz);
  }
  return false;
}
const NX_ = [1, -1, 0, 0, 0, 0], NY_ = [0, 0, 1, -1, 0, 0], NZ_ = [0, 0, 0, 0, 1, -1], out = [0, 0, 0];
function direct(x, y, z, n) { // the lamps this spot can see
  const { cs, M, ci, cj, ls, lc, lamp, reach } = S, a = Math.floor(x / cs) - ci, b = Math.floor(z / cs) - cj; let r = 0, g = 0, bl = 0;
  for (let q = Math.max(0, b - reach); q <= Math.min(M - 1, b + reach); q++) for (let p = Math.max(0, a - reach); p <= Math.min(M - 1, a + reach); p++) {
    const c = q * M + p; for (let k = ls[c], e = k + lc[c]; k < e; k++) {
      const o = k * 10, dx = lamp[o] - x, dy = lamp[o + 1] - y, dz = lamp[o + 2] - z, d2 = dx * dx + dy * dy + dz * dz, R = lamp[o + 4]; if (d2 > R * R) continue;
      const d = Math.sqrt(d2) || 1e-3, cos = (dx * NX_[n] + dy * NY_[n] + dz * NZ_[n]) / d; if (cos <= 0.01) continue;
      if (!lamp[o + 9] && trace(x, y, z, dx / d, dy / d, dz / d, d - 0.06)) continue;
      let f = 1 - d / R; f = f * f * (3 - 2 * f); const q0 = d / lamp[o + 5], v = lamp[o + 3] / (1 + q0 * q0) * f * cos;
      r += v * lamp[o + 6]; g += v * lamp[o + 7]; bl += v * lamp[o + 8];
    }
  }
  out[0] = r; out[1] = g; out[2] = bl;
}
function setup(m) { // a new level: the probe grid and its fixed fan of ray directions
  const { NC, NY, rays } = m, W = NC * 2, n = W * W * NY;
  P = { NC, W, NY, n, rays, dir: new Float32Array(rays * 3), wt: new Float32Array(rays * 6), id: new Int32Array(n * 2).fill(1 << 30), idx: new Int32Array(n * rays), rad: new Float32Array(n * rays * 3), alb: new Float32Array(n * rays * 3), nid: new Uint8Array(n * rays), vol: new Float32Array(n * 18) };
  const sum = new Float32Array(6);
  for (let k = 0; k < rays; k++) { // evenly spread over the sphere
    const y = 1 - (2 * (k + 0.5)) / rays, r = Math.sqrt(1 - y * y), a = k * 2.399963 + 0.37, x = Math.cos(a) * r, z = Math.sin(a) * r; P.dir.set([x, y, z], k * 3);
    for (let f = 0; f < 6; f++) { const w = Math.max(0, x * NX_[f] + y * NY_[f] + z * NZ_[f]); P.wt[k * 6 + f] = w; sum[f] += w; }
  }
  for (let k = 0; k < rays * 6; k++) P.wt[k] /= sum[k % 6];
}
function probeOne(px, pz, h) {
  const { cs, M, ci, cj, y0, dy, pil, alb } = S, { W, NY, rays } = P, s = cs / 2, slot = (mod(pz, W) * W + mod(px, W)) * NY + h;
  let x = (px + 0.5) * s, z = (pz + 0.5) * s; const y = y0 + h * dy, i = Math.floor(px / 2), j = Math.floor(pz / 2), c = (j - cj) * M + i - ci, p = pil[c];
  if (p > cs / 4 - 0.12) { const q = Math.min(p + 0.12, cs / 2 - 0.2), mx = (i + 0.5) * cs, mz = (j + 0.5) * cs; x = mx + (x > mx ? q : -q); z = mz + (z > mz ? q : -q); }
  for (let k = 0; k < rays; k++) {
    const o = slot * rays + k, dx = P.dir[k * 3], dyy = P.dir[k * 3 + 1], dz = P.dir[k * 3 + 2];
    if (!trace(x, y, z, dx, dyy, dz, S.maxT)) { P.idx[o] = -1; P.rad[o * 3] = P.rad[o * 3 + 1] = P.rad[o * 3 + 2] = 0; continue; }
    const n = hit.n, sf = hit.s, hx = hit.x + NX_[n] * 0.03, hy = hit.y + NY_[n] * 0.03, hz = hit.z + NZ_[n] * 0.03;
    const qx = Math.floor(hx / s), qz = Math.floor(hz / s), qh = Math.max(0, Math.min(NY - 1, Math.round((hy - y0) / dy)));
    P.idx[o] = (mod(qz, W) * W + mod(qx, W)) * NY + qh; P.nid[o] = n;
    direct(hx, hy, hz, n);
    const deep = hy < -2 ? 0 : 1; // nothing comes back out of a pit
    for (let q = 0; q < 3; q++) { const A = alb[sf * 3 + q] * deep; P.alb[o * 3 + q] = A; P.rad[o * 3 + q] = A * out[q]; }
  }
  P.id[slot * 2] = px; P.id[slot * 2 + 1] = pz; return slot;
}
function gather(bounces) { // light passing from surface to probe to surface again
  const { n, rays, idx, rad, alb, nid, wt } = P;
  for (let b = 0; b < bounces; b++) {
    const v = P.vol, nv = new Float32Array(v.length);
    for (let p = 0; p < n; p++) { const o0 = p * rays, q = p * 18;
      for (let k = 0; k < rays; k++) { const o = o0 + k, i = idx[o]; if (i < 0) continue;
        const e = i * 18 + nid[o] * 3, o3 = o * 3, r = rad[o3] + alb[o3] * v[e], g = rad[o3 + 1] + alb[o3 + 1] * v[e + 1], bl = rad[o3 + 2] + alb[o3 + 2] * v[e + 2], w0 = k * 6;
        for (let f = 0; f < 6; f++) { const w = wt[w0 + f]; if (w > 0) { nv[q + f * 3] += r * w; nv[q + f * 3 + 1] += g * w; nv[q + f * 3 + 2] += bl * w; } } } }
    P.vol = nv;
  }
}
function send(gen, ms) {
  const { W, NY, vol } = P, H = NY * 6, tex = new Uint16Array(W * H * W * 4), amb = [0, 0, 0]; let c = 0;
  for (let z = 0; z < W; z++) for (let f = 0; f < 6; f++) for (let h = 0; h < NY; h++) for (let x = 0; x < W; x++) {
    const s = ((z * W + x) * NY + h) * 18 + f * 3, d = ((z * H + f * NY + h) * W + x) * 4;
    tex[d] = half(vol[s]); tex[d + 1] = half(vol[s + 1]); tex[d + 2] = half(vol[s + 2]); tex[d + 3] = 15360; amb[0] += vol[s]; amb[1] += vol[s + 1]; amb[2] += vol[s + 2]; c++;
  }
  postMessage({ gen, tex, amb: amb.map((v) => v / c), ms }, [tex.buffer]);
}
onmessage = (e) => {
  const m = e.data, t0 = performance.now();
  if (m.setup) setup(m.setup);
  S = m.scene; if (m.full) P.id.fill(1 << 30);
  const { pi0, pj0 } = S, { W, NY } = P;
  for (let b = 0; b < W; b++) for (let a = 0; a < W; a++) { const px = pi0 + a, pz = pj0 + b, slot = (mod(pz, W) * W + mod(px, W)) * NY;
    if (P.id[slot * 2] !== px || P.id[slot * 2 + 1] !== pz) for (let h = 0; h < NY; h++) { const s = probeOne(px, pz, h); P.vol.fill(0, s * 18, s * 18 + 18); } }
  gather(m.setup || m.full ? 6 : 3);
  send(m.gen, performance.now() - t0);
};
