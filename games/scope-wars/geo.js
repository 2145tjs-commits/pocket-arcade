// Mesh building helpers. One vertex layout for every prop, tree, building and rifle (32 bytes):
// position 3f, normal i8x3 + wind amount, uv 2f, info u8x4 (texture layer, ao, sky light, flags), tint u8x4 (rgb, gloss)
export const FL = { SSS: 1, TRI: 2, METAL: 4, EMIS: 8 };
export const FOL = 32, FLAT = 255; // layer >= 32: leaf cut-out texture, 255: plain colour
export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const rng = (seed) => { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
export const v = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  mad: (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len: (a) => Math.hypot(a[0], a[1], a[2]),
  norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
  dist: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
};
// 4x4 column-major from axes + origin
export const mat = (x, y, z, o) => new Float32Array([x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, o[0], o[1], o[2], 1]);
export const hex = (h) => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255];

export class MB {
  constructor(cap = 4096) { this.cap = cap; this.buf = new ArrayBuffer(cap * 32); this._v(); this.n = 0; this.idx = []; this.tint = [.5, .5, .5]; this.gloss = .05; this.layer = FLAT; this.ao = 1; this.sky = 1; this.flags = 0; this.wind = 0; this.xf = null; }
  _v() { this.f = new Float32Array(this.buf); this.i8 = new Int8Array(this.buf); this.u8 = new Uint8Array(this.buf); }
  set(o) { Object.assign(this, o); return this; }
  vert(p, n, u, w, wind, ao) {
    if (this.n >= this.cap) { this.cap *= 2; const b = new ArrayBuffer(this.cap * 32); new Uint8Array(b).set(this.u8); this.buf = b; this._v(); }
    if (this.xf) { const m = this.xf; p = [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]]; n = v.norm([m[0] * n[0] + m[4] * n[1] + m[8] * n[2], m[1] * n[0] + m[5] * n[1] + m[9] * n[2], m[2] * n[0] + m[6] * n[1] + m[10] * n[2]]); }
    const k = this.n * 8, b = this.n * 32; this.f[k] = p[0]; this.f[k + 1] = p[1]; this.f[k + 2] = p[2];
    this.i8[b + 12] = clamp(n[0], -1) * 127; this.i8[b + 13] = clamp(n[1], -1) * 127; this.i8[b + 14] = clamp(n[2], -1) * 127; this.i8[b + 15] = clamp(wind === undefined ? this.wind : wind) * 127;
    this.f[k + 4] = u; this.f[k + 5] = w; this.u8[b + 24] = this.layer; this.u8[b + 25] = clamp(ao === undefined ? this.ao : ao) * 255; this.u8[b + 26] = this.sky * 255; this.u8[b + 27] = this.flags;
    this.u8[b + 28] = clamp(this.tint[0]) * 255; this.u8[b + 29] = clamp(this.tint[1]) * 255; this.u8[b + 30] = clamp(this.tint[2]) * 255; this.u8[b + 31] = this.gloss * 255;
    return this.n++;
  }
  quad(a, b, c, d) { this.idx.push(a, b, c, a, c, d); }
  // rounded box: c centre, s full size, uv scale in repeats per metre; long = axis the plank grain runs along
  box(c, s, uv = 0, long = 1) {
    const [x, y, z] = c, h = [s[0] / 2, s[1] / 2, s[2] / 2], A = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    for (let ax = 0; ax < 3; ax++) for (const sg of [1, -1]) {
      const u = (ax + 1) % 3, w = (ax + 2) % 3, n = v.mul(A[ax], sg), q = [];
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const o = [0, 0, 0]; o[ax] = sg * h[ax]; o[u] = a * h[u] * sg; o[w] = b * h[w];
        const lu = o[u] * uv, lw = o[w] * uv, flip = long === u; q.push(this.vert([x + o[0], y + o[1], z + o[2]], n, flip ? lw : lu, flip ? lu : lw));
      }
      this.quad(...q);
    }
    return this;
  }
  // tube through rings [{p:[x,y,z], r | rx,ry, sq?}], the ring plane is spanned by axes X and Y (defaults world x,y → runs along z)
  loft(rings, seg = 10, { X = [1, 0, 0], Y = [0, 1, 0], caps = true, uvs = [1, 1], wind = null } = {}) {
    const base = this.n, S = (t, e) => Math.sign(t) * Math.pow(Math.abs(t), e); let L = 0;
    rings.forEach((r, i) => {
      const rx = r.rx ?? r.r, ry = r.ry ?? r.r, e = r.sq ? 2 / r.sq : 1; if (i) L += v.dist(r.p, rings[i - 1].p);
      const a = rings[Math.max(0, i - 1)], b = rings[Math.min(rings.length - 1, i + 1)], ax = v.sub(b.p, a.p), dl = v.len(ax) || 1e-3, dr = ((b.rx ?? b.r) - (a.rx ?? a.r) + (b.ry ?? b.r) - (a.ry ?? a.r)) / 2 / dl, T = v.mul(ax, 1 / dl);
      const X2 = r.X || X, Y2 = r.Y || Y;
      for (let k = 0; k <= seg; k++) {
        const t = k / seg * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), cx = S(c, e), sy = S(s, e);
        const n = v.norm(v.sub(v.add(v.mul(X2, S(c, 2 - e) * ry), v.mul(Y2, S(s, 2 - e) * rx)), v.mul(T, dr * Math.max(rx, ry))));
        this.vert(v.add(r.p, v.add(v.mul(X2, cx * rx), v.mul(Y2, sy * ry))), n, k / seg * uvs[0], L * uvs[1], wind ? wind(i / (rings.length - 1)) : undefined);
      }
    });
    const m = seg + 1, fl = v.dot(v.cross(X, Y), v.sub(rings[rings.length - 1].p, rings[0].p)) < 0;
    for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < seg; k++) { const a = base + i * m + k; fl ? this.idx.push(a, a + m, a + 1, a + 1, a + m, a + m + 1) : this.idx.push(a, a + 1, a + m, a + 1, a + m + 1, a + m); }
    if (caps) for (const [i, sg] of [[0, -1], [rings.length - 1, 1]]) {
      const r = rings[i], o = rings[i ? i - 1 : 1], n = v.norm(v.sub(r.p, o.p)), c = this.vert(r.p, n, .5, .5);
      const f = []; for (let k = 0; k <= seg; k++) { const b = (base + i * m + k) * 8; const p = [this.f[b], this.f[b + 1], this.f[b + 2]]; const x = this.xf; this.xf = null; f.push(this.vert(p, x ? v.norm([x[0] * n[0] + x[4] * n[1] + x[8] * n[2], x[1] * n[0] + x[5] * n[1] + x[9] * n[2], x[2] * n[0] + x[6] * n[1] + x[10] * n[2]]) : n, .5, .5)); this.xf = x; }
      for (let k = 0; k < seg; k++) (sg > 0) !== fl ? this.idx.push(c, f[k], f[k + 1]) : this.idx.push(c, f[k + 1], f[k]);
    }
    return this;
  }
  // a leaf card: corner origin o, along vector a (length), across vector b (half width), bent down by sag
  card(o, a, b, sag, { seg = 2, n = null, w0 = 0, w1 = 1, tipNarrow = 1, uv = [0, 1, 0, 1], ao0 = .6, ao1 = 1 } = {}) {
    const base = this.n, nn = n || v.norm(v.cross(b, a));
    for (let i = 0; i <= seg; i++) {
      const t = i / seg, p = v.add(v.mad(o, a, t), [0, -sag * t * t, 0]), k = lerp(1, tipNarrow, t);
      this.vert(v.mad(p, b, -k), nn, lerp(uv[0], uv[1], t), uv[2], lerp(w0, w1, t), lerp(ao0, ao1, t)); this.vert(v.mad(p, b, k), nn, lerp(uv[0], uv[1], t), uv[3], lerp(w0, w1, t), lerp(ao0, ao1, t));
    }
    for (let i = 0; i < seg; i++) this.quad(base + i * 2, base + i * 2 + 1, base + i * 2 + 3, base + i * 2 + 2);
    return this;
  }
  blade(o, dir, h, w, bend, ao0 = .35) {
    const s = [Math.cos(dir), 0, Math.sin(dir)], f = [-s[2], 0, s[0]], base = this.n, n = v.norm([f[0] * .5, .85, f[2] * .5]);
    for (const [t, k] of [[0, 1], [.55, .8]]) for (const g of [-1, 1]) this.vert([o[0] + s[0] * w * k * g + f[0] * bend * t * t, o[1] + h * t, o[2] + s[2] * w * k * g + f[2] * bend * t * t], n, 0, t, t * .8, lerp(ao0, 1, t));
    const e = this.vert([o[0] + f[0] * bend, o[1] + h * .97, o[2] + f[2] * bend], n, 0, 1, 1, 1); this.idx.push(base, base + 1, base + 3, base, base + 3, base + 2, base + 2, base + 3, e);
    return this;
  }
  rock(c, r, seed, bump = .16, N = 14, M = 9) {
    const base = this.n, R = rng(seed), P = Array.from({ length: 7 }, () => [v.norm([R() - .5, R() - .5, R() - .5]), .72 + R() * .3]);
    const at = (a, b) => { const d = [Math.cos(a) * Math.sin(b), Math.cos(b), Math.sin(a) * Math.sin(b)]; let k = 1; for (const [n, l] of P) { const q = v.dot(d, n); if (q > 0.01) k = Math.min(k, l / q); } k = lerp(1, k, .85) + bump * .3 * Math.sin(d[0] * 7 + seed) * Math.sin(d[1] * 6 + d[2] * 8); return [c[0] + d[0] * k * r[0], c[1] + d[1] * k * r[1], c[2] + d[2] * k * r[2]]; };
    for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) { const a = i / N * 6.2832, b = clamp(j / M, .001, .999) * Math.PI, p = at(a, b), e = .12, n = v.norm(v.cross(v.sub(at(a, Math.min(3.141, b + e)), at(a, Math.max(0, b - e))), v.sub(at(a + e, b), at(a - e, b)))); const o = v.dot(n, v.sub(p, c)) < 0 ? v.mul(n, -1) : n; this.vert(p, o, 0, 0, 0, clamp(.5 + (p[1] - c[1]) / r[1] * .6, .35, 1)); }
    for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const a = base + j * (N + 1) + i; this.idx.push(a, a + 1, a + N + 1, a + 1, a + N + 2, a + N + 1); }
    return this;
  }
  done() { return { data: new Uint8Array(this.buf, 0, this.n * 32), idx: this.n > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx), count: this.idx.length }; }
}
