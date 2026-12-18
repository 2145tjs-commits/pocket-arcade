// Procedural creatures drawn in bulk. Each design is one InstancedMesh: one draw call however many of them run.
// The body is built once from tapered tubes and lumpy blobs; every vertex belongs to one of twelve bones, and the
// vertex shader poses the bones itself (forward kinematics from a per-instance gait phase), so dozens of them can
// each run, crawl, vault and twitch on their own clock without any per-creature work on the CPU beyond a matrix.
//
// Bones: 0 pelvis, 1 chest, 2 head, 3 jaw, 4/5 left upper arm/forearm, 6/7 right, 8/9 left thigh/shin, 10/11 right.
// Models face +Z with their feet on y = 0. Everything here is an original design.

const PARENT = [-1, 0, 1, 2, 1, 4, 1, 6, 0, 8, 0, 10];

function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hash3 = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };

// a growing mesh: positions, colours and a bone per vertex
class Geo {
  constructor() { this.p = []; this.c = []; this.b = []; this.i = []; this.v = 0; }
  vert(x, y, z, col, bone) { this.p.push(x, y, z); this.c.push(col[0], col[1], col[2]); this.b.push(bone); return this.v++; }
  tri(a, b, c) { this.i.push(a, b, c); }
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const lerp = (a, b, t) => a + (b - a) * t;
const shade = (col, k) => [col[0] * k, col[1] * k, col[2] * k];

// A tapered limb from a to b, capped at both ends, with lumpy skin and (optionally) dark tips: nails, toes, rags
function tube(G, bone, a, b, r0, r1, col, o = {}) {
  const seg = o.seg || 8, rings = o.rings || 6, noise = o.noise ?? 0.1, bulge = o.bulge || 0, seed = o.seed || 0;
  const d = norm(sub(b, a)), ref = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], e1 = norm(cross(d, ref)), e2 = cross(d, e1);
  const base = G.v, len = Math.hypot(...sub(b, a));
  const tipCol = o.tip || col;
  for (let k = 0; k <= rings; k++) {
    const t = k / rings, c = add(a, mul(sub(b, a), t)), r = lerp(r0, r1, t) * (1 + bulge * Math.sin(Math.PI * t));
    for (let m = 0; m < seg; m++) {
      const th = (m / seg) * Math.PI * 2, dir = add(mul(e1, Math.cos(th)), mul(e2, Math.sin(th)));
      const n = (hash3(k * 3.1 + seed, m * 1.7, seed * 0.3) - 0.5) * noise;
      const ragged = o.hem && k === rings ? -(hash3(m, seed, 9) * o.hem) : 0; // a torn hem: some panels hang lower
      const p = add(add(c, mul(dir, r * (1 + n))), mul(d, ragged * len));
      const kk = (0.86 + n * 1.2) * (o.dark ? 1 - o.dark * Math.abs(t - 0.5) * 2 : 1);
      G.vert(p[0], p[1], p[2], shade(t > 0.82 ? [lerp(col[0], tipCol[0], (t - 0.82) / 0.18), lerp(col[1], tipCol[1], (t - 0.82) / 0.18), lerp(col[2], tipCol[2], (t - 0.82) / 0.18)] : col, kk), bone);
    }
  }
  for (let k = 0; k < rings; k++) for (let m = 0; m < seg; m++) {
    const a0 = base + k * seg + m, a1 = base + k * seg + ((m + 1) % seg), b0 = a0 + seg, b1 = a1 + seg;
    G.tri(a0, b0, a1); G.tri(a1, b0, b1);
  }
  if (!o.open) {
    const ca = add(a, mul(d, -r0 * 0.7)), cb = add(b, mul(d, r1 * 0.7));
    const ia = G.vert(ca[0], ca[1], ca[2], shade(col, 0.8), bone), ib = G.vert(cb[0], cb[1], cb[2], shade(tipCol, 0.8), bone);
    for (let m = 0; m < seg; m++) { const m1 = (m + 1) % seg; G.tri(ia, base + m1, base + m); G.tri(ib, base + rings * seg + m, base + rings * seg + m1); }
  }
}
// An ellipsoid with lumps, and dents (eye sockets, a nose cavity, ribs) shaded dark where they sink
function blob(G, bone, c, rx, ry, rz, col, o = {}) {
  const la = o.lat || 10, lo = o.lon || 14, base = G.v, seed = o.seed || 0, dents = o.dents || [];
  for (let a = 0; a <= la; a++) {
    const th = (a / la) * Math.PI, sy = Math.cos(th), sr = Math.sin(th);
    for (let b = 0; b < lo; b++) {
      const ph = (b / lo) * Math.PI * 2, nx = sr * Math.sin(ph), ny = sy, nz = sr * Math.cos(ph);
      let k = 1 + (hash3(a + seed, b * 1.3, seed) - 0.5) * (o.noise ?? 0.08), dark = 0;
      if (o.ribs && nz > -0.2 && ny > -0.55 && ny < 0.75) { const g = 0.5 + 0.5 * Math.sin(ny * 26); k -= o.ribs * 0.06 * g * (0.4 + 0.6 * Math.max(0, nz)); dark = Math.max(dark, o.ribs * g * 0.35); }
      let p = [c[0] + nx * rx * k, c[1] + ny * ry * k, c[2] + nz * rz * k];
      for (const dn of dents) {
        const dd = Math.hypot(p[0] - dn.c[0], p[1] - dn.c[1], p[2] - dn.c[2]);
        if (dd < dn.r) { const f = (1 - dd / dn.r) ** 2; p = sub(p, mul(norm([nx, ny, nz]), dn.d * f)); dark = Math.max(dark, f * (dn.k ?? 0.9)); }
      }
      if (o.stretch) p[2] += o.stretch * Math.max(0, nz) * (1 - Math.abs(ny));
      G.vert(p[0], p[1], p[2], shade(col, (0.9 + (hash3(a, b, seed + 3) - 0.5) * 0.18) * (1 - dark)), bone);
    }
  }
  for (let a = 0; a < la; a++) for (let b = 0; b < lo; b++) {
    const a0 = base + a * lo + b, a1 = base + a * lo + ((b + 1) % lo), b0 = a0 + lo, b1 = a1 + lo;
    G.tri(a0, b0, a1); G.tri(a1, b0, b1);
  }
}
// a row of small teeth along an arc, pointing up (lower jaw) or down (upper)
function teeth(G, bone, cx, cy, cz, w, depth, n, up, len, col) {
  for (let k = 0; k < n; k++) {
    const u = (k / (n - 1)) * 2 - 1, x = cx + u * w, z = cz - u * u * depth, l = len * (0.7 + 0.6 * hash3(k, cx * 9, up ? 1 : 2));
    tube(G, bone, [x, cy, z], [x, cy + (up ? l : -l), z + 0.003], 0.0055, 0.0005, col, { seg: 4, rings: 1, noise: 0 });
  }
}

/* ---------------- one body, from proportions ---------------- */
function humanoid(o) {
  const G = new Geo(), H = o.H, k = H / 1.8, g = o.girth, sk = o.skin, seg = o.mobile ? 7 : 10, rg = o.mobile ? 4 : 7;
  const hipY = 0.53 * H * (o.leg || 1), hipX = 0.085 * k * (o.hip || 1) * g;
  const waistY = hipY + 0.06 * H, chestY = hipY + 0.27 * H * (o.torso || 1), shY = hipY + 0.33 * H * (o.torso || 1), neckY = shY + 0.035 * H, headY = neckY + 0.09 * H * (o.neck || 1);
  const shX = 0.19 * k * (o.shoulder || 1), ua = 0.19 * H * (o.arm || 1), fa = 0.18 * H * (o.arm || 1), th = hipY * 0.5;
  const hd = o.head || [1, 1, 1], hr = [0.085 * k * hd[0], 0.11 * k * hd[1], 0.1 * k * hd[2]];
  const piv = [[0, hipY, 0], [0, waistY, 0], [0, neckY, 0.01 * k], [0, headY - 0.035 * k, 0.025 * k],
    [shX, shY, 0], [shX + 0.02 * k, shY - ua, 0], [-shX, shY, 0], [-shX - 0.02 * k, shY - ua, 0],
    [hipX, hipY, 0], [hipX * 1.05, hipY - th, 0.015 * k], [-hipX, hipY, 0], [-hipX * 1.05, hipY - th, 0.015 * k]];
  const wound = [0.32, 0.06, 0.05], nail = [0.16, 0.13, 0.1], bone_ = [0.86, 0.82, 0.7];
  // torso
  blob(G, 0, [0, hipY + 0.02 * k, -0.005], 0.14 * k * g, 0.1 * k, 0.1 * k * g, sk, { seed: 1, lat: rg + 2, lon: seg + 4 });
  tube(G, 1, [0, waistY - 0.03 * k, 0], [0, chestY - 0.06 * k, 0.012 * k], 0.088 * k * g * (o.belly || 1), 0.115 * k * g, sk, { seg: seg + 2, rings: rg, noise: 0.12, seed: 2 });
  blob(G, 1, [0, chestY, 0.012 * k], 0.152 * k * g * (o.chestW || 1), 0.165 * k, 0.11 * k * g, sk, { seed: 3, ribs: o.ribs || 0, lat: rg + 4, lon: seg + 6 });
  tube(G, 1, [-shX, shY, -0.01 * k], [shX, shY, -0.01 * k], 0.045 * k * g, 0.045 * k * g, sk, { seg, rings: 4, noise: 0.15, seed: 4 });
  if (o.spine) for (let s = 0; s < 6; s++) blob(G, 1, [0, waistY + s * 0.065 * k, -0.095 * k * g], 0.018 * k, 0.02 * k, 0.022 * k, shade(sk, 0.95), { lat: 4, lon: 6, seed: 40 + s }); // the spine shows through
  // head: a skull with deep sockets and a split mouth; the lower jaw hangs on its own bone
  const hz = 0.015 * k, front = hz + hr[2];
  const eyeY = headY + 0.012 * k, eyeX = 0.034 * k * hd[0];
  tube(G, 2, [0, neckY - 0.03 * k, 0], [0, headY - 0.05 * k, 0.02 * k], 0.042 * k * g * (o.neckW || 1), 0.036 * k * (o.neckW || 1), sk, { seg, rings: 3, noise: 0.15, seed: 5 });
  blob(G, 2, [0, headY, hz], hr[0], hr[1], hr[2], sk, { seed: 6, lat: o.mobile ? 10 : 16, lon: o.mobile ? 14 : 20, stretch: o.snout || 0, noise: 0.06,
    dents: [{ c: [eyeX, eyeY, front - 0.012 * k], r: 0.04 * k, d: 0.034 * k, k: 0.99 }, { c: [-eyeX, eyeY, front - 0.012 * k], r: 0.04 * k, d: 0.034 * k, k: 0.99 },
      { c: [0, headY - 0.03 * k, front - 0.006 * k], r: 0.018 * k, d: 0.016 * k, k: 0.9 }, { c: [0, headY - 0.06 * k, front - 0.02 * k], r: 0.05 * k, d: 0.03 * k, k: 0.95 },
      { c: [0.055 * k * hd[0], headY - 0.035 * k, front - 0.03 * k], r: 0.03 * k, d: 0.012 * k, k: 0.4 }, { c: [-0.055 * k * hd[0], headY - 0.035 * k, front - 0.03 * k], r: 0.03 * k, d: 0.012 * k, k: 0.4 }] });
  blob(G, 2, [0, headY - 0.055 * k, hz + 0.045 * k], 0.045 * k, 0.03 * k, 0.05 * k, [0.05, 0.02, 0.02], { seed: 7, lat: 6, lon: 10 }); // the mouth's dark inside
  teeth(G, 2, 0, headY - 0.045 * k, front - 0.028 * k, 0.032 * k, 0.03 * k, o.mobile ? 6 : 9, false, 0.02 * k * (o.fangs || 1), bone_);
  blob(G, 3, [0, headY - 0.075 * k, hz + 0.035 * k], 0.058 * k * hd[0], 0.03 * k, 0.065 * k, shade(sk, 0.92), { seed: 8, lat: 6, lon: 10 });
  teeth(G, 3, 0, headY - 0.06 * k, front - 0.03 * k, 0.03 * k, 0.03 * k, o.mobile ? 6 : 9, true, 0.018 * k * (o.fangs || 1), bone_);
  if (o.hair) for (let s = 0; s < (o.mobile ? 5 : 9); s++) { const a = (s / 8) * 2.6 - 1.3, hx = Math.sin(a) * hr[0] * 0.9, hzz = hz - Math.cos(a) * hr[2] * 0.4; tube(G, 2, [hx, headY + hr[1] * 0.6, hzz], [hx * 1.25, headY - hr[1] * (0.6 + hash3(s, 1, 2) * 1.4), hzz - 0.03 * k], 0.012 * k, 0.004 * k, o.hair, { seg: 4, rings: 3, noise: 0.3, open: false }); }
  // arms, hands and long fingers
  for (const side of [1, -1]) {
    const ub = side > 0 ? 4 : 6, fb = side > 0 ? 5 : 7, sx = shX * side, ex = (shX + 0.02 * k) * side, wx = (shX + 0.03 * k) * side;
    const el = [ex, shY - ua, 0], wr = [wx, shY - ua - fa, 0.02 * k];
    const aw = o.armW || 1;
    blob(G, ub, [sx, shY, 0], 0.056 * k * g * aw, 0.058 * k * g * aw, 0.054 * k * g * aw, sk, { lat: 7, lon: 9, seed: 9 + side, noise: 0.05 });
    tube(G, ub, [sx, shY, 0], el, 0.046 * k * g * aw, 0.035 * k * g * aw, sk, { seg, rings: rg, noise: 0.05, seed: 10 + side, bulge: o.muscle || 0.1 });
    blob(G, fb, el, 0.04 * k * g * aw, 0.04 * k * g * aw, 0.04 * k * g * aw, shade(sk, 0.92), { lat: 6, lon: 9, seed: 12 + side, noise: 0.05 });
    tube(G, fb, [el[0], el[1] + 0.012 * k, el[2]], wr, 0.036 * k * g * aw, 0.025 * k * g * aw, sk, { seg, rings: rg, noise: 0.05, seed: 14 + side, bulge: 0.12 });
    const hy = wr[1] - 0.04 * k, fl = 0.1 * H * (o.fingers || 1);
    blob(G, fb, [wx, hy, 0.025 * k], 0.022 * k * g, 0.045 * k, 0.02 * k * (o.handW || 1), shade(sk, 0.95), { lat: 5, lon: 8, seed: 16 + side });
    const nf = o.mobile ? 3 : 4;
    for (let f = 0; f < nf; f++) {
      const fz = 0.025 * k + (f / (nf - 1) - 0.5) * 0.035 * k, curl = (o.claw || 0.3) * 0.05 * k;
      tube(G, fb, [wx, hy - 0.035 * k, fz], [wx + side * 0.004, hy - 0.035 * k - fl * (0.85 + 0.15 * Math.sin(f * 2.1)), fz + curl], 0.0085 * k, 0.0035 * k, sk, { seg: 4, rings: 3, noise: 0.1, tip: nail, seed: 20 + f });
    }
    tube(G, fb, [wx, hy, 0.045 * k], [wx - side * 0.01, hy - fl * 0.5, 0.06 * k], 0.009 * k, 0.004 * k, sk, { seg: 4, rings: 2, tip: nail, seed: 25 });
    if (o.top) tube(G, ub, [sx, shY + 0.01 * k, 0], [lerp(sx, ex, 0.45), lerp(shY, shY - ua, 0.45), 0], 0.06 * k * g, 0.054 * k * g, o.top, { seg, rings: 2, noise: 0.18, seed: 30 + side, hem: 0.25 });
    // legs
    const tb = side > 0 ? 8 : 10, sb = side > 0 ? 9 : 11, hx = hipX * side, kx = hipX * 1.05 * side, kn = [kx, hipY - th, 0.015 * k];
    const lw = o.legW || 1;
    blob(G, tb, [hx, hipY, 0], 0.078 * k * g * lw, 0.07 * k * g * lw, 0.075 * k * g * lw, sk, { lat: 7, lon: 9, seed: 31 + side, noise: 0.05 });
    tube(G, tb, [hx, hipY + 0.02 * k, 0], kn, 0.072 * k * g * lw, 0.05 * k * g * lw, sk, { seg, rings: rg, noise: 0.05, seed: 32 + side, bulge: 0.14 });
    blob(G, sb, kn, 0.056 * k * g * lw, 0.058 * k * lw, 0.058 * k * g * lw, shade(sk, 0.92), { lat: 6, lon: 9, seed: 34 + side, noise: 0.05 });
    tube(G, sb, [kn[0], kn[1] + 0.015 * k, kn[2]], [kx, 0.07 * k, -0.01 * k], 0.05 * k * g * lw, 0.032 * k * g, sk, { seg, rings: rg, noise: 0.05, seed: 36 + side, bulge: 0.16 });
    blob(G, sb, [kx, 0.06 * k, -0.012 * k], 0.04 * k * g, 0.035 * k, 0.045 * k * g, shade(sk, 0.9), { lat: 5, lon: 8, seed: 37 + side, noise: 0.05 });
    tube(G, sb, [kx, 0.045 * k, -0.035 * k], [kx, 0.028 * k, 0.15 * k * (o.foot || 1)], 0.036 * k, 0.026 * k, sk, { seg, rings: 3, noise: 0.15, tip: shade(sk, 0.6), seed: 38 + side });
    if (o.pants) { tube(G, tb, [hx, hipY + 0.05 * k, 0], kn, 0.085 * k * g, 0.066 * k * g, o.pants, { seg, rings: 3, noise: 0.2, seed: 50 + side, open: true });
      tube(G, sb, kn, [kx, hipY * 0.2, 0.005], 0.064 * k * g, 0.058 * k * g, o.pants, { seg, rings: 3, noise: 0.22, seed: 52 + side, open: true, hem: 0.3 }); }
  }
  // clothes: a hospital gown or a scrubs top over the chest; a skirt of gown over the hips
  if (o.gown || o.top) {
    const cl = o.gown || o.top;
    tube(G, 1, [0, shY + 0.015 * k, -0.005], [0, waistY - 0.02 * k, 0.01 * k], 0.162 * k * g * (o.chestW || 1), 0.13 * k * g, cl, { seg: seg + 4, rings: rg, noise: 0.14, seed: 60, open: true, dark: 0.15 });
    if (o.gown) tube(G, 0, [0, waistY + 0.01 * k, 0.005], [0, hipY - 0.24 * k, -0.01 * k], 0.15 * k * g, 0.2 * k * g, cl, { seg: seg + 4, rings: 3, noise: 0.2, seed: 61, open: true, hem: 0.45, dark: 0.1 });
  }
  if (o.toon) { // a cartoon face: two tall white eyes with black pupils too far apart, and a grin stitched shut
    for (const sx of [1, -1]) {
      blob(G, 2, [sx * 0.042 * k * hd[0], eyeY + 0.01 * k, front - 0.004 * k], 0.03 * k, 0.046 * k, 0.016 * k, [0.96, 0.95, 0.9], { lat: 8, lon: 10, seed: 80 + sx, noise: 0.02 });
      blob(G, 2, [sx * 0.04 * k * hd[0], eyeY + 0.002 * k, front + 0.011 * k], 0.012 * k, 0.019 * k, 0.006 * k, [0.02, 0.02, 0.02], { lat: 6, lon: 8, seed: 82 + sx, noise: 0 });
    }
    for (let q = 0; q < 9; q++) { const u = (q / 8) * 2 - 1, x = u * 0.055 * k * hd[0], y = headY - 0.045 * k + u * u * 0.018 * k, z = front - 0.012 * k - u * u * 0.025 * k;
      tube(G, 2, [x, y - 0.008 * k, z], [x, y + 0.008 * k, z + 0.002], 0.003 * k, 0.003 * k, [0.92, 0.9, 0.84], { seg: 4, rings: 1, noise: 0 }); }
    tube(G, 2, [-0.058 * k * hd[0], headY - 0.03 * k, front - 0.03 * k], [0.058 * k * hd[0], headY - 0.03 * k, front - 0.03 * k], 0.004 * k, 0.004 * k, [0.1, 0.02, 0.02], { seg: 4, rings: 6, noise: 0, bulge: -2.5 });
  }
  if (o.gloves) for (const side of [1, -1]) { const fb = side > 0 ? 5 : 7, wx = (shX + 0.03 * k) * side, wy = shY - ua - fa;
    blob(G, fb, [wx, wy - 0.03 * k, 0.02 * k], 0.05 * k, 0.065 * k, 0.04 * k, o.gloves, { lat: 7, lon: 9, seed: 90 + side, noise: 0.04 });
    tube(G, fb, [wx, wy + 0.02 * k, 0.02 * k], [wx, wy - 0.01 * k, 0.02 * k], 0.045 * k, 0.05 * k, o.gloves, { seg: 8, rings: 1, noise: 0.05 }); }
  if (o.crown) { const cy = headY + hr[1] * 0.78; tube(G, 2, [0, cy, hz], [0, cy + 0.05 * k, hz], hr[0] * 0.75, hr[0] * 0.8, o.crown, { seg: 14, rings: 1, noise: 0, open: true });
    for (let q = 0; q < 7; q++) { const a = (q / 7) * Math.PI * 2; tube(G, 2, [Math.sin(a) * hr[0] * 0.78, cy + 0.05 * k, hz + Math.cos(a) * hr[0] * 0.78], [Math.sin(a) * hr[0] * 0.82, cy + 0.13 * k, hz + Math.cos(a) * hr[0] * 0.82], 0.016 * k, 0.003 * k, o.crown, { seg: 4, rings: 1, noise: 0 }); } }
  if (o.wounds) for (let w = 0; w < o.wounds; w++) { const yy = lerp(waistY, shY, hash3(w, 3, 4)), side = hash3(w, 5, 6) < 0.5 ? -1 : 1; blob(G, 1, [side * 0.07 * k * g, yy, 0.09 * k * g], 0.03 * k, 0.04 * k, 0.012 * k, wound, { lat: 4, lon: 6, seed: 70 + w }); }

  return { G, piv };
}

/* ---------------- the cast ---------------- */
export const DESIGNS = {
  // a patient who never stopped running: gaunt, ribs showing, the gown in strips, arms too long
  sprinter: { H: 1.86, girth: 0.78, ribs: 1, spine: true, arm: 1.12, fingers: 1.45, claw: 0.6, skin: [0.7, 0.66, 0.6], gown: [0.56, 0.64, 0.68], wounds: 2,
    style: [0.95, 1.15, 0.85, 0.34], style2: [1, 0.1, 0, 0] },
  // long thin limbs on all fours; it climbs the walls and the ceiling
  crawler: { H: 1.72, girth: 0.72, ribs: 0.7, spine: true, arm: 1.38, leg: 1.0, fingers: 1.9, claw: 1, head: [0.9, 0.95, 1.35], snout: 0.03, skin: [0.6, 0.58, 0.46], hair: [0.08, 0.07, 0.06],
    style: [0.7, 1.0, 0.7, 0.5], style2: [1, 0.14, 0, 1] },
  // something big under a ripped orderly's uniform: a small head sunk between huge shoulders
  brute: { H: 2.02, girth: 1.65, shoulder: 1.55, chestW: 1.15, belly: 1.2, head: [0.85, 0.85, 0.9], neckW: 1.6, arm: 1.18, armW: 1.45, legW: 1.3, muscle: 0.3, handW: 1.5, fingers: 1.1, fangs: 1.6, skin: [0.5, 0.42, 0.4], pants: [0.24, 0.27, 0.3], wounds: 3,
    style: [0.72, 0.9, 0.55, 0.42], style2: [1, 0.16, 0, 0] },
  // still in scrubs, the head lolled over onto one shoulder
  twitcher: { H: 1.76, girth: 1.0, skin: [0.72, 0.62, 0.55], top: [0.22, 0.46, 0.46], pants: [0.2, 0.42, 0.42], fingers: 1.1, hair: [0.12, 0.08, 0.05], wounds: 1,
    style: [0.9, 1.05, 0.9, 0.12], style2: [1, 0.08, 0, 0] },
  // Level 94: an Animation. Grey rubber-hose limbs in faded overalls, cream gloves, a big round head with a fixed grin
  animation: { H: 1.9, girth: 0.82, head: [1.75, 1.6, 1.6], neck: 0.7, arm: 1.2, fingers: 0.6, foot: 1.7, skin: [0.17, 0.17, 0.19], top: [0.33, 0.47, 0.5], pants: [0.3, 0.44, 0.48], gloves: [0.94, 0.9, 0.78], toon: true, fangs: 0.01,
    style: [1.0, 1.25, 1.1, 0.05], style2: [1, 0.12, -0.1, 0] },
  // its King: twice the size, a gold crown, a red robe
  king: { H: 2.0, girth: 1.0, head: [1.7, 1.55, 1.55], neck: 0.7, arm: 1.15, fingers: 0.7, foot: 1.5, skin: [0.15, 0.14, 0.16], gown: [0.55, 0.08, 0.1], gloves: [0.95, 0.88, 0.7], toon: true, crown: [1.0, 0.78, 0.2], fangs: 0.01,
    style: [0.7, 0.9, 0.5, 0.1], style2: [1, 0.15, -0.15, 0] },
  // child-sized, the knees bent the wrong way, the head too big; the fastest of them
  skitter: { H: 1.22, girth: 0.72, head: [1.3, 1.25, 1.25], arm: 1.3, fingers: 1.7, claw: 1, ribs: 0.8, skin: [0.36, 0.34, 0.33], foot: 1.2,
    style: [1.05, 1.2, 0.6, 0.55], style2: [-1, 0.3, 0, 0] },
};

const VERT_HEAD = `
attribute float bone;
attribute vec4 iAnim; // gait phase, crawl 0..1, vault 0..1, jaw open
attribute vec4 iVar;  // seed, reach 0..1, head tilt, twitchiness
uniform vec3 uPiv[12];
uniform vec4 uStyle, uStyle2;
uniform float uTime, uStep;
float hhs(float n){ return fract(sin(n) * 43758.5453); }
mat3 rX(float a){ float c = cos(a), s = sin(a); return mat3(1., 0., 0., 0., c, s, 0., -s, c); }
mat3 rY(float a){ float c = cos(a), s = sin(a); return mat3(c, 0., -s, 0., 1., 0., s, 0., c); }
mat3 rZ(float a){ float c = cos(a), s = sin(a); return mat3(c, s, 0., -s, c, 0., 0., 0., 1.); }
int parentOf(int b){ if (b == 1 || b == 8 || b == 10) return 0; if (b == 2 || b == 4 || b == 6) return 1; if (b == 3) return 2; if (b == 5) return 4; if (b == 7) return 6; if (b == 9) return 8; if (b == 11) return 10; return -1; }
vec3 boneAng(int b){
  float ph = iAnim.x, cr = iAnim.y, va = iAnim.z, jw = iAnim.w;
  float sd = iVar.x, reach = iVar.y, tilt = iVar.z, tw = iVar.w;
  float stride = uStyle.x, knee = uStyle.y, swing = uStyle.z, hunch = uStyle.w;
  float T = uStep > 0. ? floor(uTime * uStep) / uStep : uTime;
  float slot = floor(T * 5. + sd * 31.), snap = step(0.84, hhs(slot + sd * 7.)) * tw, sR = hhs(slot * 1.3 + sd * 3.) - 0.5;
  vec3 a = vec3(0.);
  if (b == 0) { a.x = mix(0.06 * sin(2. * ph), 1.25, cr) + va * 0.45; a.y = 0.12 * sin(ph) * (1. - cr); a.z = 0.05 * sin(ph) * (1. - cr); }
  else if (b == 1) { a.x = hunch + 0.07 * sin(2. * ph) + cr * 0.1; a.y = -0.2 * sin(ph) * (1. - cr) + 0.1 * sin(ph) * cr; a.z = tilt * 0.12; }
  else if (b == 2) { a.x = -hunch * 0.7 - cr * 1.2 + snap * sR * 0.9 + 0.05 * sin(2. * ph) + uStyle2.z; a.y = snap * sR * 1.4 + 0.12 * sin(T * 1.7 + sd * 9.); a.z = tilt + snap * sR * 0.5; }
  else if (b == 3) { a.x = jw * (0.5 + 0.3 * sin(T * 11. + sd * 13.)); }
  else if (b == 4 || b == 6) {
    float s = b == 4 ? 1. : -1., p = ph + (b == 4 ? 3.14159 : 0.);
    float run = mix(swing * sin(p) - 0.1, -1.3 + 0.28 * sin(p), reach);
    float quad = -1.35 - hunch - 0.55 * sin(p);
    a.x = mix(mix(run, quad, cr), -1.55, va) + snap * sR * 0.6;
    a.z = s * (uStyle2.y + 0.06 * (1. - cr) + reach * 0.12);
  }
  else if (b == 5 || b == 7) { float p = ph + (b == 5 ? 3.14159 : 0.); a.x = mix(mix(-0.4 - 0.55 * (1. - reach) - 0.3 * max(0., sin(p)), -0.25 - 0.35 * max(0., cos(p)), cr), -0.5, va); }
  else if (b == 8 || b == 10) { float p = ph + (b == 10 ? 3.14159 : 0.); a.x = mix(mix(-stride * sin(p) - 0.12, -1.25 - 0.55 * sin(p), cr), -1.6, va); a.z = (b == 8 ? 1. : -1.) * (0.03 + cr * 0.12); }
  else { float p = ph + (b == 11 ? 3.14159 : 0.); a.x = uStyle2.x * mix(mix(knee * (0.25 + 1.25 * max(0., cos(p))), 0.45 + 0.8 * max(0., cos(p)), cr), 2.05, va); }
  return a;
}
void hordePose(inout vec3 p, inout vec3 n){
  int b = int(bone + 0.5);
  for (int k = 0; k < 5; k++) {
    if (b < 0) break;
    vec3 a = boneAng(b);
    mat3 R = rY(a.y) * rX(a.x) * rZ(a.z);
    p = R * (p - uPiv[b]) + uPiv[b]; n = R * n;
    b = parentOf(b);
  }
}
`;

const FRAG_HEAD = `
varying vec3 vRest;
float h3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
// blotchy, bruised skin with dark veins under it and grime in the creases
vec3 skinDetail(vec3 p, out float hgt){
  float m = n3(p * 6.0) * 0.6 + n3(p * 13.0) * 0.4;
  float v = 1.0 - abs(n3(p * 15.0 + 3.1) * 2.0 - 1.0); v = smoothstep(0.9, 0.99, v);
  float g = n3(p * 46.0);
  hgt = m * 0.5 + g * 0.35 - v * 0.4;
  vec3 c = mix(vec3(1.06, 0.98, 0.94), vec3(0.78, 0.62, 0.6), smoothstep(0.35, 0.75, m));
  c = mix(c, vec3(0.5, 0.4, 0.5), v * 0.3);
  c = mix(c, vec3(0.55, 0.3, 0.28), smoothstep(0.62, 0.85, n3(p * 3.0 + 7.0)) * 0.45); // bruising
  return c * (0.86 + 0.18 * g);
}
vec3 skinBump(vec3 sp, vec3 n, float hgt, float fd){
  vec3 sx = normalize(dFdx(sp)), sy = normalize(dFdy(sp)); vec2 dh = vec2(dFdx(hgt), dFdy(hgt)) * 1.4;
  vec3 r1 = cross(sy, n), r2 = cross(n, sx); float det = dot(sx, r1) * fd;
  return normalize(abs(det) * n - sign(det) * (dh.x * r1 + dh.y * r2));
}
`;
function makeMaterial(THREE, d, piv, shared) {
  const U = { uPiv: { value: piv.map((p) => new THREE.Vector3(...p)) }, uStyle: { value: new THREE.Vector4(...d.style) }, uStyle2: { value: new THREE.Vector4(...d.style2) }, uTime: shared.uTime, uStep: shared.uStep };
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_HEAD)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvec3 hordeP = vec3(position); hordePose(hordeP, objectNormal);')
      .replace('#include <begin_vertex>', 'vec3 transformed = hordeP;');
    // a wet sheen on the skin: rougher where it's dark (the sockets, the mouth), glossier on the raised parts
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('vec3 transformed = hordeP;', 'vec3 transformed = hordeP; vRest = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG_HEAD)
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat skH; vec3 skC = skinDetail(vRest, skH); diffuseColor.rgb *= skC;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.95, 0.38, clamp(dot(diffuseColor.rgb, vec3(0.9)), 0., 1.));')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = skinBump(-vViewPosition, normal, skH, faceDirection);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(0.11, 0.045, 0.035) * pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0., 1.), 3.0) * diffuseColor.rgb * 2.0;');
  };
  m.customProgramCacheKey = () => 'horde-2';
  return m;
}

// Build every design. Returns the meshes (add `group` to the scene) and a small API to fill instances each frame.
export function createHorde(THREE, { max = 48, mobile = false, designs = Object.keys(DESIGNS) } = {}) {
  const group = new THREE.Group(); group.name = 'horde';
  const shared = { uTime: { value: 0 }, uStep: { value: 0 } };
  const kinds = designs.map((name, di) => {
    const d = DESIGNS[name], { G, piv } = humanoid({ ...d, mobile });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(G.p, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(G.c, 3));
    geo.setAttribute('bone', new THREE.Float32BufferAttribute(G.b, 1)); geo.setIndex(G.i); geo.computeVertexNormals();
    const anim = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4), vari = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
    anim.setUsage(THREE.DynamicDrawUsage); vari.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iAnim', anim); geo.setAttribute('iVar', vari);
    const mat = makeMaterial(THREE, d, piv, shared);
    const mesh = new THREE.InstancedMesh(geo, mat, max); mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.setColorAt(0, new THREE.Color(1, 1, 1)); mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    group.add(mesh);
    return { name, d, mesh, anim, vari, n: 0, H: d.H, verts: G.v };
  });
  const col = new THREE.Color();
  return {
    group, kinds, shared,
    begin() { for (const k of kinds) k.n = 0; },
    // m: Matrix4 (position, facing, size); a: [phase, crawl, vault, jaw]; v: [seed, reach, tilt, twitch]; tint: [r,g,b]
    add(di, m, a, v, tint) {
      const K = kinds[di]; if (!K || K.n >= max) return false;
      const n = K.n++; K.mesh.setMatrixAt(n, m);
      K.anim.array.set(a, n * 4); K.vari.array.set(v, n * 4);
      if (tint) K.mesh.setColorAt(n, col.setRGB(tint[0], tint[1], tint[2]));
      return true;
    },
    end(time, step = 0) {
      shared.uTime.value = time; shared.uStep.value = step;
      for (const K of kinds) { K.mesh.count = K.n; if (K.n) { K.mesh.instanceMatrix.needsUpdate = true; K.anim.needsUpdate = true; K.vari.needsUpdate = true; if (K.mesh.instanceColor) K.mesh.instanceColor.needsUpdate = true; } }
    },
  };
}
