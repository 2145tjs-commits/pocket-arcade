// The hunting grounds: terrain, trees, rocks, buildings, hiding spots and everything bullets and boots can hit.
import { MB, FL, FOL, FLAT, clamp, lerp, smooth, rng, v } from './geo.js';
export const SEA_Y = 20, GN = 321, CELL = 2, HALF = 320, ARENA = 150;

export const MAPS = {
  fernhollow: { name: 'Fernhollow', blurb: 'Green summer valley, a pond and an old barn', seed: 1207, layers: [0, 1, 2, 5], tint: [[1, 1, 1], [1, 1, 1], [1, 1, 1], [1, 1, 1]],
    grassA: [.30, .42, .13], grassB: [.46, .50, .19], tall: .55, pine: .35, birch: .25, oak: .4, leaf: [[.42, .58, .24], [.34, .52, .2], [.5, .6, .26]], pineT: [.3, .46, .26], bush: [.36, .52, .22], amp: 13, water: true, fern: true, flower: 1,
    sun: .7, clouds: .42, rain: 0, wet: 0, pal: [.36, .42, .17] },
  copperwood: { name: 'Copper Wood', blurb: 'Late autumn forest, thick leaf litter, low sun', seed: 4411, layers: [1, 1, 2, 5], tint: [[1.18, 1, .85], [1, 1, 1], [.95, .92, .88], [1, 1, 1]],
    grassA: [.46, .33, .14], grassB: [.58, .44, .2], tall: .42, pine: .22, birch: .38, oak: .4, leaf: [[.82, .4, .12], [.86, .56, .16], [.68, .24, .1]], pineT: [.32, .42, .22], bush: [.66, .36, .14], amp: 16, water: true, fern: true, flower: 0,
    sun: .44, clouds: .44, rain: 0, wet: .25, pal: [.44, .29, .15] },
  drysteppe: { name: 'Drysteppe', blurb: 'Tall golden grass, red rock and long sight lines', seed: 9050, layers: [3, 3, 2, 5], tint: [[1, 1, 1], [.86, .84, .8], [1.32, 1.02, .8], [1.1, 1, .88]],
    grassA: [.62, .5, .24], grassB: [.76, .64, .36], tall: .85, pine: 0, birch: .0, oak: .16, leaf: [[.5, .52, .24], [.58, .54, .26], [.46, .5, .22]], pineT: [.4, .46, .26], bush: [.56, .5, .26], amp: 10, water: true, fern: false, flower: 0,
    sun: .95, clouds: .3, rain: 0, wet: 0, pal: [.62, .5, .28] },
  whitepass: { name: 'Whitepass', blurb: 'Snowed-in pines under the peaks', seed: 7321, layers: [4, 1, 2, 5], tint: [[1, 1, 1], [.95, .97, 1.05], [.95, 1, 1.08], [1.1, 1.12, 1.18]],
    grassA: [.62, .56, .44], grassB: [.78, .74, .66], tall: .2, pine: 1, birch: .0, oak: 0, leaf: [[.6, .6, .6]], pineT: [.4, .52, .4], bush: [.62, .56, .48], amp: 18, water: false, fern: false, flower: 0, snow: true,
    sun: .5, clouds: .5, rain: 0, wet: 0, pal: [.8, .84, .9] },
  // --- biomes made for the suits the first four had no home for ---
  // oakS/birchS: what grows in the oak and birch places; bushS: what the bushes are; gmix: how far the ground takes the grass colour; sparse: little grass
  murkwater: { name: 'Murkwater', blurb: 'Foggy swamp, mangroves and still pools', seed: 3318, layers: [14, 14, 2, 14], tint: [[1, 1, 1], [.8, .78, .8], [.6, .62, .5], [.72, .66, .6]],
    grassA: [.24, .3, .13], grassB: [.36, .38, .19], tall: .8, pine: .06, birch: .24, oak: .6, oakS: 'mangrove', birchS: 'dead', leaf: [[.3, .38, .18], [.26, .34, .18], [.38, .42, .22]], pineT: [.26, .34, .2], bush: [.28, .36, .16], amp: 6, water: true, wet_: 1, fern: true, flower: 0, gmix: .25,
    sun: .42, clouds: .62, rain: 0, wet: .35, fog: 3.2, exposure: 2, pal: [.28, .31, .18] },
  greystone: { name: 'Greystone', blurb: 'Misty granite moor, drizzle and boulders', seed: 5127, layers: [15, 15, 15, 5], tint: [[.98, .93, .84], [.8, .78, .72], [.86, .84, .78], [1.15, 1.12, 1.08]],
    grassA: [.5, .53, .44], grassB: [.64, .64, .56], tall: .45, pine: .3, birch: .12, oak: 0, birchS: 'dead', leaf: [[.5, .55, .45]], pineT: [.36, .44, .4], bush: [.62, .62, .54], amp: 20, water: true, fern: false, flower: 0, gmix: .1, sparse: .55, rocks: 210,
    sun: .6, clouds: .6, rain: .22, wet: .45, fog: 1.3, pal: [.57, .57, .5] },
  sundune: { name: 'Sundune', blurb: 'Golden dunes, cactus and a palm oasis', seed: 8086, layers: [10, 10, 2, 10], tint: [[1.03, 1, .93], [.94, .9, .84], [1.62, 1.22, .8], [.9, .86, .8]],
    grassA: [.72, .62, .34], grassB: [.88, .76, .46], tall: .35, pine: 0, birch: .1, oak: .1, oakS: 'palm', birchS: 'cactus', leaf: [[.5, .6, .26]], pineT: [.4, .46, .26], bush: [.72, .64, .36], amp: 17, water: true, fern: false, flower: 0, gmix: .06, sparse: .8, moss: 0, odd: true,
    sun: 1.0, clouds: .22, rain: 0, wet: 0, pal: [.84, .69, .44] },
  cinderfall: { name: 'Cinderfall', blurb: 'Black ash, burnt trees and glowing cracks', seed: 6661, layers: [12, 13, 12, 13], tint: [[1, 1, 1], [1, 1, 1], [1.15, 1.02, 1], [1, 1, 1]],
    grassA: [.2, .17, .16], grassB: [.34, .24, .19], tall: .45, pine: 0, birch: .3, oak: .35, oakS: 'dead', birchS: 'dead', leaf: [[.24, .2, .2]], pineT: [.2, .2, .2], bush: [.3, .2, .17], bark: [.2, .18, .18], bushS: 'thorn', amp: 18, water: false, fern: false, flower: 0, gmix: .1, sparse: .5, moss: 0, odd: true,
    sun: .34, clouds: .6, rain: 0, wet: 0, fog: 1.4, exposure: 2.1, glow: 1, pal: [.27, .22, .2] },
  moonglow: { name: 'Moonglow', blurb: 'Night forest lit by giant mushrooms', seed: 2442, layers: [16, 16, 2, 16], tint: [[1.1, 1.08, 1.12], [.85, .85, 1.02], [.8, 1.02, 1.15], [.72, .85, .95]],
    grassA: [.16, .42, .44], grassB: [.36, .52, .64], tall: .6, pine: .4, birch: .05, oak: .3, oakS: 'mush', birchS: 'mush', leaf: [[.3, .5, .6]], pineT: [.22, .42, .46], bush: [.26, .5, .56], bushS: 'shroom', amp: 14, water: true, fern: true, flower: 0, gmix: .15, moss: 0, odd: true,
    sun: .75, exposure: 1.9, night: true, clouds: .3, rain: 0, wet: .2, glow: 1, pal: [.27, .47, .5] },
  lowtide: { name: 'Low Tide', blurb: 'The sea went out and left the reef behind', seed: 1919, layers: [10, 10, 2, 10], tint: [[1.06, .92, 1.08], [1.08, .74, .94], [1.5, 1.02, 1], [.95, .85, 1.05]],
    grassA: [.8, .46, .44], grassB: [.9, .62, .5], tall: .22, bushN: 1300, open: .3, pine: 0, birch: .34, oak: .07, oakS: 'palm', birchS: 'coral', leaf: [[.42, .6, .34]], pineT: [.4, .46, .3], bush: [.88, .46, .46], bushS: 'coral', amp: 8, water: true, wet_: 1, fern: false, flower: 0, gmix: .22, sparse: .45, moss: 0, odd: true,
    sun: .55, clouds: .4, rain: 0, wet: .5, pal: [.84, .57, .5] },
  bloomfield: { name: 'Bloomfield', blurb: 'Wildflowers as far as the scope can see', seed: 4040, layers: [17, 17, 2, 5], tint: [[1.06, 1.1, 1.04], [1.12, 1.12, 1.1], [1, 1, .95], [1.1, 1.05, .95]],
    grassA: [.42, .6, .24], grassB: [.66, .7, .38], tall: .9, pine: 0, birch: .3, oak: .12, leaf: [[.5, .66, .28], [.62, .7, .34]], pineT: [.3, .46, .26], bush: [.56, .62, .34], amp: 11, water: true, fern: true, flower: 16, gmix: .3, thin: true,
    sun: .85, clouds: .36, rain: 0, wet: 0, pal: [.54, .64, .36] },
  petalvale: { name: 'Petal Vale', blurb: 'Cherry blossom drifts, pink all the way down', seed: 7007, layers: [11, 11, 2, 5], tint: [[1.34, 1.14, 1.12], [1.36, 1.04, 1.08], [1.2, 1.02, 1.02], [1.25, 1.08, 1]],
    grassA: [.84, .56, .58], grassB: [.98, .74, .74], tall: .4, pine: 0, birch: .12, oak: .32, leaf: [[1, .47, .47], [1, .69, .66], [1, .37, .4]], pineT: [.4, .5, .4], bush: [1, .5, .56], amp: 14, water: true, fern: false, flower: .6, gmix: .15, moss: 0, sparse: .3, odd: true,
    sun: .95, clouds: .3, rain: 0, wet: 0, exposure: 1.65, pal: [.88, .69, .74] },
};
// trunk radius, height that stops bullets, crown [radius, from, to] that blocks the view
const SHAPE = { mangrove: { r: .4, h: 5, c: [3.2, 3.2, 9] }, dead: { r: .24, h: 5 }, palm: { r: .19, h: 7, c: [2.4, 6.6, 9] }, cactus: { r: .34, h: 3 }, mush: { r: .42, h: 4.6, c: [2.6, 4.1, 6.4], k: .06 }, coral: { r: .4, h: 1.6, c: [1.3, .3, 3], k: .4 } };
export const MAP_IDS = Object.keys(MAPS);

// integer-hash value noise: the same on every computer, so online players share one world
const ih = (x, y, s) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const vn = (x, y, s) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), w = g * g * (3 - 2 * g); return lerp(lerp(ih(i, j, s), ih(i + 1, j, s), u), lerp(ih(i, j + 1, s), ih(i + 1, j + 1, s), u), w); };
const fbm = (x, y, s, o) => { let a = .5, t = 0; for (let i = 0; i < o; i++) { t += vn(x, y, s + i * 17) * a; x = x * 2.03 + 17.1; y = y * 2.03 + 9.7; a *= .5; } return t / (1 - Math.pow(.5, o)); };

export class World {
  constructor(id, range = false) {
    this.id = id; this.range = range; const M = this.def = MAPS[id], R = this.R = rng(M.seed); this.S = M.seed;
    this.h = new Float32Array(GN * GN); this.splat = new Uint8Array(GN * GN * 4);
    this.cols = []; this.grid = new Map(); this.trees = { pine: [], pineB: [], oak: [], birch: [], bush: [], tuft: [], fern: [], flower: [], rockA: [], rockB: [], rockC: [], dead: [] };
    this.spots = []; this.patches = []; this.crowns = []; this.mb = new MB(16384); this.pads = []; this.feathers = []; this.labels = [];
    this.layout(); this.terrain(); this.build(); this.scatter(); this.deck = range ? this.buildDeck() : null; this.mesh = this.mb.done(); this.mb = null; this.spawns = this.findSpawns(); this.findFeathers();
  }
  // ---- terrain ----
  layout() {
    const R = this.R, a = R() * 6.28; this.lake = this.def.water ? [Math.cos(a) * 58, Math.sin(a) * 58, 30 + R() * 8] : null;
    this.path = []; const pa = a + 1.2 + R() * .6; for (let i = 0; i <= 40; i++) { const t = (i / 40 - .5) * 2; const w = Math.sin(t * 4 + this.S) * 34 + Math.sin(t * 9) * 9; this.path.push([Math.cos(pa) * t * 210 - Math.sin(pa) * w, Math.sin(pa) * t * 210 + Math.cos(pa) * w]); }
    const free = (x, z, r) => Math.hypot(x, z) + r < ARENA - 6 && (!this.lake || Math.hypot(x - this.lake[0], z - this.lake[1]) > this.lake[2] + r + 6) && this.pads.every((p) => Math.hypot(p.x - x, p.z - z) > p.r + r + 14);
    const put = (type, r, rMax = 128) => { for (let k = 0; k < 90; k++) { const t = R() * 6.28, d = Math.sqrt(R()) * rMax, x = Math.cos(t) * d, z = Math.sin(t) * d; if (free(x, z, r)) { this.pads.push({ type, x, z, r, yaw: Math.floor(R() * 8) * Math.PI / 4 + (R() - .5) * .3, y: 0 }); return; } } };
    put('barn', 13, 70); for (let i = 0; i < 3; i++) put('cabin', 7); for (let i = 0; i < 5; i++) put('stand', 4); for (let i = 0; i < 3; i++) put('ruin', 9); for (let i = 0; i < 4; i++) put('logs', 4); for (let i = 0; i < 4; i++) put('hay', 6); for (let i = 0; i < 6; i++) put('boulders', 6); for (let i = 0; i < 3; i++) put('camp', 5);
  }
  pathD(x, z) { let m = 1e9; const P = this.path; for (let i = 0; i + 1 < P.length; i++) { const ax = P[i][0], az = P[i][1], dx = P[i + 1][0] - ax, dz = P[i + 1][1] - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)); m = Math.min(m, Math.hypot(x - ax - dx * t, z - az - dz * t)); } return m; }
  raw(x, z) {
    const M = this.def, S = this.S, r = Math.hypot(x, z);
    let h = SEA_Y + 3.2 + (fbm(x * .011 + 5, z * .011 + 9, S, 4) - .32) * M.amp * 1.9 + (fbm(x * .05, z * .05, S + 50, 3) - .5) * 2.4 + (vn(x * .21, z * .21, S + 90) - .5) * .5;
    const rg = 1 - Math.abs(fbm(x * .009 + 40, z * .009, S + 200, 5) * 2 - 1); const rim = smooth(ARENA - 8, 300, r);
    h += rim * rim * (M.snow ? 95 : 48) * (.45 + rg * 1.1) + smooth(ARENA - 4, ARENA + 34, r) * 7;
    h = Math.max(h, SEA_Y + 1.1); if (M.wet_ && r < 170) h = lerp(h, Math.min(h, SEA_Y - .45 + vn(x * .12, z * .12, S + 31) * .5), smooth(.52, .64, fbm(x * .028 + 7, z * .028, S + 610, 3)) * smooth(170, 140, r));
    if (this.lake) { const d = Math.hypot(x - this.lake[0], z - this.lake[1]) + (vn(x * .06, z * .06, S + 7) - .5) * 14; h = lerp(SEA_Y - 2.6, h, smooth(this.lake[2] * .5, this.lake[2] * 1.45, d)); }
    return h;
  }
  terrain() {
    const M = this.def, S = this.S, H = this.h;
    for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) H[j * GN + i] = this.raw(i * CELL - HALF, j * CELL - HALF);
    for (const p of this.pads) { p.y = this.height(p.x, p.z); }
    for (const p of this.pads) if (!['boulders', 'hay', 'logs', 'camp'].includes(p.type)) this.around(p.x, p.z, p.r + 8, (k, x, z) => { const d = Math.hypot(x - p.x, z - p.z); H[k] = lerp(p.y, H[k], smooth(p.r * .95, p.r + 7, d)); });
    for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) {
      const x = i * CELL - HALF, z = j * CELL - HALF, k = j * GN + i, n = this.normal(x, z), r = Math.hypot(x, z), hh = H[k];
      const pd = r < 260 ? this.pathD(x, z) + (vn(x * .3, z * .3, S + 5) - .5) * 1.6 : 99; let path = 1 - smooth(1.2, 2.8, pd); if (M.water) path = Math.max(path, 1 - smooth(SEA_Y + .3, SEA_Y + 1.1, hh + (vn(x * .4, z * .4, S) - .5) * .5));
      const rock = smooth(.8, .66, n[1] + (vn(x * .15, z * .15, S + 3) - .5) * .12), fz = fbm(x * .017, z * .017, S + 400, 3), litter = smooth(.5, .62, fz) * (M.snow ? .35 : .9);
      let tall = smooth(1 - M.tall * .62, 1 - M.tall * .62 + .13, fbm(x * .024 + 80, z * .024, S + 500, 3) + .12); tall *= (1 - path) * (1 - rock) * (1 - litter * .7);
      for (const p of this.pads) { const d = Math.hypot(x - p.x, z - p.z); if (d < p.r + 2) { const f = 1 - smooth(p.r * .6, p.r + 2, d); tall *= 1 - f; if (p.type === 'cabin' || p.type === 'barn') path = Math.max(path, f * .75); } }
      this.splat.set([litter * (1 - path) * 255, rock * 255, path * 255, clamp(tall) * 255], k * 4);
    }
  }
  around(x, z, r, fn) { const c = (q) => Math.floor((q + HALF) / CELL); for (let j = Math.max(0, c(z - r)); j <= Math.min(GN - 1, c(z + r) + 1); j++) for (let i = Math.max(0, c(x - r)); i <= Math.min(GN - 1, c(x + r) + 1); i++) fn(j * GN + i, i * CELL - HALF, j * CELL - HALF); }
  height(x, z) { // matches the drawn triangles exactly
    const fx = clamp((x + HALF) / CELL, 0, GN - 1.001), fz = clamp((z + HALF) / CELL, 0, GN - 1.001), i = fx | 0, j = fz | 0, u = fx - i, w = fz - j, H = this.h, k = j * GN + i;
    return u + w < 1 ? H[k] + (H[k + 1] - H[k]) * u + (H[k + GN] - H[k]) * w : H[k + GN + 1] + (H[k + GN] - H[k + GN + 1]) * (1 - u) + (H[k + 1] - H[k + GN + 1]) * (1 - w);
  }
  normal(x, z) { const e = CELL; return v.norm([this.height(x - e, z) - this.height(x + e, z), 2 * e, this.height(x, z - e) - this.height(x, z + e)]); }
  splatAt(x, z) { const i = clamp(Math.round((x + HALF) / CELL), 0, GN - 1), j = clamp(Math.round((z + HALF) / CELL), 0, GN - 1), k = (j * GN + i) * 4, s = this.splat; return [s[k] / 255, s[k + 1] / 255, s[k + 2] / 255, s[k + 3] / 255]; }
  // the average colour of the ground (and its grass) at a point: what a ghillie suit has to match
  groundColor(x, z) {
    const M = this.def, [l, r, p, t] = this.splatAt(x, z), T = M.tint, base = [[.33, .4, .2], [.4, .29, .19], [.46, .45, .42], [.62, .51, .33], [.86, .89, .93], [.44, .39, .33], 0, 0, 0, 0, [.82, .67, .43], [.71, .58, .59], [.23, .21, .2], [.24, .17, .15], [.27, .27, .15], [.58, .58, .51], [.19, .38, .4], [.52, .52, .32]];
    const g = (k) => base[M.layers[k]].map((q, i) => q * T[k][i]); let c = v.lerp(g(0), v.mul(v.add(M.grassA, M.grassB), .5), M.gmix ?? (M.snow ? .12 : .6)); c = v.lerp(c, g(1), l * .75); c = v.lerp(c, v.mul(v.add(M.grassA, M.grassB), .5), t * (M.snow || M.sparse ? .5 : .6)); c = v.lerp(c, g(2), r); return v.lerp(c, g(3), p);
  }
  // ---- collision ----
  addCol(c) { // c: {t:'cyl',x,z,r,y0,y1} | {t:'ell',x,y,z,r:[]} | {t:'box',x,y,z,h:[],m:[9 axes],walk}
    const id = this.cols.length; this.cols.push(c); const R = c.t === 'cyl' ? c.r : c.t === 'ell' ? Math.max(c.r[0], c.r[2]) : Math.hypot(...c.h); c.R = R;
    for (let j = Math.floor((c.z - R) / 8); j <= Math.floor((c.z + R) / 8); j++) for (let i = Math.floor((c.x - R) / 8); i <= Math.floor((c.x + R) / 8); i++) { const k = i * 4096 + j; let a = this.grid.get(k); if (!a) this.grid.set(k, a = []); a.push(id); }
  }
  near(x, z) { return this.grid.get(Math.floor(x / 8) * 4096 + Math.floor(z / 8)) || []; }
  // moves a standing/crouching/prone body out of solid things and returns the ground height under it
  collide(p, r, tall, step = .55) {
    let g = this.height(p[0], p[2]);
    for (let it = 0; it < 2; it++) for (const id of this.near(p[0], p[2])) {
      const c = this.cols[id], dx = p[0] - c.x, dz = p[2] - c.z;
      if (c.t === 'cyl') { if (p[1] > c.y1 || p[1] + tall < c.y0) continue; const d = Math.hypot(dx, dz), m = c.r + r; if (d < m && d > 1e-4) { p[0] = c.x + dx / d * m; p[2] = c.z + dz / d * m; } } else if (c.t === 'ell') {
        const q = Math.hypot(dx / (c.r[0]), dz / (c.r[2])); if (q < 1) { const top = c.y + c.r[1] * Math.sqrt(1 - q * q) * .93; if (top - p[1] <= step) { g = Math.max(g, top); continue; } }
        const q2 = Math.hypot(dx / (c.r[0] + r), dz / (c.r[2] + r)); if (q2 < 1 && q2 > 1e-4 && p[1] < c.y + c.r[1] * .9 - step) { p[0] = c.x + dx / q2; p[2] = c.z + dz / q2; }
      } else if (!c.thin) {
        const m = c.m, lx = dx * m[0] + dz * m[2], lz = dx * m[6] + dz * m[8], ex = Math.max(Math.abs(lx) - c.h[0], 0), ez = Math.max(Math.abs(lz) - c.h[2], 0), top = c.y + c.h[1], bot = c.y - c.h[1];
        if (ex * ex + ez * ez >= r * r) continue; if (top - p[1] <= step) { if (ex < r * .6 && ez < r * .6 && top <= p[1] + step) g = Math.max(g, top); continue; } if (p[1] + tall < bot) continue;
        let ox, oz; if (ex || ez) { const d = Math.hypot(ex, ez), k = (r - d) / d; ox = Math.sign(lx) * ex * k; oz = Math.sign(lz) * ez * k; } else { const a = c.h[0] - Math.abs(lx) + r, b = c.h[2] - Math.abs(lz) + r; if (a < b) { ox = Math.sign(lx) * a; oz = 0; } else { ox = 0; oz = Math.sign(lz) * b; } }
        p[0] += ox * m[0] + oz * m[6]; p[2] += ox * m[2] + oz * m[8];
      }
    }
    return Math.max(g, this.height(p[0], p[2]));
  }
  // nearest solid hit along a ray: returns {t, n, kind} or null
  ray(o, d, max) {
    let best = max, n = null, kind = '';
    const seen = new Set(), L = Math.hypot(d[0], d[2]); let t = 0;
    if (L > 1e-5) { // walk the 8 m grid
      let ix = Math.floor(o[0] / 8), iz = Math.floor(o[2] / 8); const sx = d[0] > 0 ? 1 : -1, sz = d[2] > 0 ? 1 : -1, tx = Math.abs(8 / d[0]), tz = Math.abs(8 / d[2]); let nx = ((ix + (sx > 0 ? 1 : 0)) * 8 - o[0]) / d[0], nz = ((iz + (sz > 0 ? 1 : 0)) * 8 - o[2]) / d[2];
      for (let g = 0; g < 120 && t <= best; g++) { for (const id of this.grid.get(ix * 4096 + iz) || []) if (!seen.has(id)) { seen.add(id); test(this.cols[id]); } if (nx < nz) { t = nx; nx += tx; ix += sx; } else { t = nz; nz += tz; iz += sz; } }
    } else for (const id of this.near(o[0], o[2])) test(this.cols[id]);
    function test(c) {
      if (c.t === 'cyl') { const x = o[0] - c.x, z = o[2] - c.z, a = d[0] * d[0] + d[2] * d[2], b = x * d[0] + z * d[2], q = b * b - a * (x * x + z * z - c.r * c.r); if (q < 0 || a < 1e-8) return; const k = (-b - Math.sqrt(q)) / a, y = o[1] + d[1] * k; if (k > 0 && k < best && y > c.y0 && y < c.y1) { best = k; n = v.norm([x + d[0] * k, 0, z + d[2] * k]); kind = 'wood'; } } else if (c.t === 'ell') {
        const e = [(o[0] - c.x) / c.r[0], (o[1] - c.y) / c.r[1], (o[2] - c.z) / c.r[2]], f = [d[0] / c.r[0], d[1] / c.r[1], d[2] / c.r[2]], a = v.dot(f, f), b = v.dot(e, f), q = b * b - a * (v.dot(e, e) - .9); if (q < 0) return; const k = (-b - Math.sqrt(q)) / a; if (k > 0 && k < best) { best = k; n = v.norm([(e[0] + f[0] * k) / c.r[0], (e[1] + f[1] * k) / c.r[1], (e[2] + f[2] * k) / c.r[2]]); kind = 'rock'; }
      } else { const m = c.m, x = o[0] - c.x, y = o[1] - c.y, z = o[2] - c.z; let lo = -1e9, hi = 1e9, ax = 0, sg = 1; for (let i = 0; i < 3; i++) { const e = x * m[i * 3] + y * m[i * 3 + 1] + z * m[i * 3 + 2], f = d[0] * m[i * 3] + d[1] * m[i * 3 + 1] + d[2] * m[i * 3 + 2]; if (Math.abs(f) < 1e-8) { if (Math.abs(e) > c.h[i]) return; continue; } let a = (-c.h[i] - e) / f, b = (c.h[i] - e) / f, s = -1; if (a > b) { [a, b] = [b, a]; s = 1; } if (a > lo) { lo = a; ax = i; sg = s; } if (b < hi) hi = b; if (lo > hi) return; } if (lo > 0 && lo < best) { best = lo; n = [m[ax * 3] * sg, m[ax * 3 + 1] * sg, m[ax * 3 + 2] * sg]; kind = c.kind || 'wood'; } }
    }
    let a = 0, ha = o[1] - this.height(o[0], o[2]);
    for (let q = 0; a < best; q++) { const st = clamp(ha * .6, .7, 5), b = Math.min(best, a + st), hb = o[1] + d[1] * b - this.height(o[0] + d[0] * b, o[2] + d[2] * b); if (hb < 0) { let l = a, h = b; for (let i = 0; i < 9; i++) { const m = (l + h) / 2; o[1] + d[1] * m < this.height(o[0] + d[0] * m, o[2] + d[2] * m) ? h = m : l = m; } best = h; n = this.normal(o[0] + d[0] * h, o[2] + d[2] * h); kind = 'dirt'; break; } if (b >= best) break; a = b; ha = hb; }
    return n ? { t: best, n, kind } : null;
  }
  clear(a, b) { const d = v.sub(b, a), l = v.len(d); return !this.ray(a, v.mul(d, 1 / l), l - .25); }
  // leaves and branches between two points: 1 = nothing in the way, 0 = through the thick of a crown or bush (only its ragged edge lets a little through)
  leaves(a, b) {
    const dx = b[0] - a[0], dz = b[2] - a[2], q = dx * dx + dz * dz || 1, L = Math.sqrt(q); let k = 1;
    for (const c of this.crowns) { const t = ((c.x - a[0]) * dx + (c.z - a[2]) * dz) / q; if (t < 1.2 / L || t > 1 - 1.2 / L) continue; const x = a[0] + dx * t - c.x, z = a[2] + dz * t - c.z; if (x * x + z * z > c.r * c.r) continue; const y = a[1] + (b[1] - a[1]) * t; if (y > c.y0 && y < c.y1) { if (x * x + z * z < c.r * c.r * .64) return 0; k *= c.k; } } return k;
  }
  // how much soft cover (tall grass, bushes) hides a point, 0..1
  cover(x, z) { let c = this.splatAt(x, z)[3] * .55; for (const p of this.patches) { const d = Math.hypot(p.x - x, p.z - z); if (d < p.r) c = Math.max(c, p.c * smooth(p.r, p.r * .55, d)); } return c; }
  // ---- buildings ----
  build() {
    const B = this.mb, M = this.def, R = this.R, GREY = [.5, .5, .5];
    const frame = (p) => { const c = Math.cos(p.yaw), s = Math.sin(p.yaw); return { c, s, x: p.x, y: p.y, z: p.z, w: (a, b, d) => [p.x + a * c + d * s, p.y + b, p.z - a * s + d * c] }; };
    // a solid block in a building's own space; rx/rz tilt it (roofs)
    const blk = (f, c, s, o = {}) => {
      const rx = o.rx || 0, rz = o.rz || 0, ry = o.ry || 0, cx = Math.cos(rx), sx = Math.sin(rx), cz = Math.cos(rz), sz = Math.sin(rz), rotY = (q, a) => [q[0] * Math.cos(a) + q[2] * Math.sin(a), q[1], -q[0] * Math.sin(a) + q[2] * Math.cos(a)];
      const ax = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((q) => { q = [q[0] * cz - q[1] * sz, q[0] * sz + q[1] * cz, q[2]]; q = [q[0], q[1] * cx - q[2] * sx, q[1] * sx + q[2] * cx]; return rotY(rotY(q, ry), Math.atan2(f.s, f.c)); });
      const o3 = f.w(...c); B.xf = new Float32Array([...ax[0], 0, ...ax[1], 0, ...ax[2], 0, ...o3, 1]);
      B.set({ layer: o.layer ?? 6, tint: o.tint || GREY, gloss: o.gloss ?? .08, flags: o.tri ? FL.TRI : 0, sky: o.sky ?? 1, ao: o.ao ?? 1, wind: 0 }).box([0, 0, 0], s, o.uv ?? .5, o.long ?? 1); B.xf = null;
      if (o.solid !== false) this.addCol({ t: 'box', x: o3[0], y: o3[1], z: o3[2], h: [s[0] / 2, s[1] / 2, s[2] / 2], m: [...ax[0], ...ax[1], ...ax[2]], thin: !!(rx || rz) && !o.walk, kind: o.kind || 'wood' });
    };
    this.blk = blk; this.frame = frame;
    const snowTop = (f, c, s, o = {}) => { if (M.snow) blk(f, c, s, { layer: 4, solid: false, uv: .25, ...o }); };
    const spot = (f, a, b, c, q, st) => { const p = f.w(a, b, c); this.spots.push({ x: p[0], y: p[1], z: p[2], q, st }); };
    const wood = [[.5, .47, .44], [.44, .4, .37], [.56, .5, .45]], red = [.62, .3, .24], roofT = M.snow ? [.4, .38, .38] : [.34, .33, .34];
    for (const p of this.pads) {
      const f = frame(p); this.pads.y = p.y;
      if (p.type === 'barn') {
        const W = 11, D = 15, H = 4.4, w = .22, T = red;
        blk(f, [0, -.35, 0], [W + .8, .9, D + .8], { layer: 2, tri: true, kind: 'rock', uv: .3 });
        blk(f, [0, .13, 0], [W, .08, D], { sky: .72, long: 2 });
        for (const s of [-1, 1]) { // long walls with a gap to shoot through
          blk(f, [s * W / 2, .65, 0], [w, 1.2, D], { tint: T }); blk(f, [s * W / 2, 3.3, 0], [w, 2.4, D], { tint: T }); for (let k = -2; k <= 2; k++) blk(f, [s * W / 2, 1.7, k * 3.62], [w, 1, .5], { tint: T });
          for (const e of [-1, 1]) { blk(f, [e * 3.9, H / 2, s * D / 2], [W / 2 - 2.25, H, w], { tint: T }); }
          blk(f, [0, H + .15, s * D / 2], [W, .9, w], { tint: T }); for (let k = 0; k < 5; k++) blk(f, [0, H + .9 + k * .62, s * D / 2], [W - 2 - k * 2.1, .64, w], { tint: T });
          blk(f, [s * W * .27, H + 1.75, 0], [6.9, .16, D + 1.4], { rz: -s * .56, tint: roofT, layer: 6, long: 2 }); snowTop(f, [s * W * .27, H + 1.95, 0], [6.9, .26, D + 1.5], { rz: -s * .56 });
          for (let k = -2; k <= 2; k++) blk(f, [s * 3.1, H / 2, k * 3.4], [.26, H, .26], { tint: wood[1], sky: .75 });
          blk(f, [s * 2.4, .1 + H / 2, D / 2 + .16], [.1, H, .06], { tint: [.8, .78, .74], solid: false });
        }
        blk(f, [0, 2.75, -D / 2 + 2.6], [W - .4, .16, 5], { sky: .7, long: 2 }); for (let k = 0; k < 9; k++) blk(f, [-W / 2 + 1.1, .15 + k * .31, 3.6 - k * .42], [1.4, .31, .46], { sky: .75, long: 0 }); // hay loft + stairs
        blk(f, [-1.4, 3.15, -D / 2 + 4.95], [5.6, .5, .1], { sky: .75, long: 0 }); for (let k = 0; k < 5; k++) this.bale(f, blk, 1.5 + (k % 3) * 1.3, .17 + (k > 2 ? .8 : 0), 1.5 + (k > 2 ? .6 : 0), .3 * k);
        spot(f, -3, 2.85, -D / 2 + 1.2, .8, 1); spot(f, 3, 2.85, -D / 2 + 1.2, .8, 1); spot(f, -W / 2 + .7, .2, 1.8, .7, 0);
        blk(f, [0, 3.6, -D / 2 + .02], [.1, .1, .1], { solid: false }); this.labels.push({ x: p.x, z: p.z, n: 'Barn' });
      } else if (p.type === 'cabin') {
        const W = 6, D = 5, H = 2.7, t = wood[R() * 3 | 0]; blk(f, [0, -.35, 0], [W + .5, .9, D + .5], { layer: 2, tri: true, kind: 'rock', uv: .3 }); blk(f, [0, .13, 0], [W, .08, D], { sky: .7, long: 0 });
        const L = (c, s) => { const n = Math.max(1, Math.round(s[1] / .3)), hh = s[1] / n; for (let k = 0; k < n; k++) blk(f, [c[0], c[1] - s[1] / 2 + hh * (k + .5), c[2]], [s[0], hh * .94, s[2]], { tint: v.mul(t, .86 + .28 * R()), layer: 7, uv: .7, long: s[0] > s[2] ? 0 : 2 }); };
        L([-W / 4 - .5, H / 2, D / 2], [W / 2 - 1, H, .26]); L([W / 4 + .5, H / 2, D / 2], [W / 2 - 1, H, .26]); L([0, H - .2, D / 2], [2, .5, .26]);
        L([0, .5, -D / 2], [W, 1, .26]); L([0, 2.25, -D / 2], [W, .9, .26]); L([-W / 2 + .8, 1.4, -D / 2], [1.6, .8, .26]); L([W / 2 - .8, 1.4, -D / 2], [1.6, .8, .26]);
        for (const s of [-1, 1]) { L([s * W / 2, .5, 0], [.26, 1, D]); L([s * W / 2, 2.25, 0], [.26, .9, D]); L([s * W / 2, 1.4, 1.65], [.26, .8, 1.7]); L([s * W / 2, 1.4, -1.65], [.26, .8, 1.7]); blk(f, [0, H + .95, s * 1.55], [W + 1.2, .14, 3.8], { rx: s * .58, tint: roofT, long: 0 }); snowTop(f, [0, H + 1.13, s * 1.55], [W + 1.25, .24, 3.85], { rx: s * .58 }); for (let k = 0; k < 4; k++) L([s * W / 2, H + .15 + k * .3, 0], [.24, .3, D - .5 - k * 1.25]); }
        blk(f, [-1.9, .5, -1.4], [1.7, .5, .9], { tint: [.42, .46, .5], sky: .6, long: 0 }); blk(f, [2.1, .55, .9], [.9, .8, .9], { tint: wood[2], sky: .6 }); blk(f, [2.2, 2.6, -1.2], [.7, 4.6, .7], { layer: 2, tri: true, kind: 'rock' });
        blk(f, [0, .0, D / 2 + .8], [2.2, .26, 1.3], { long: 0 }); spot(f, 0, .18, -1.7, .75, 1); spot(f, -2.3, .18, 0, .7, 1); this.labels.push({ x: p.x, z: p.z, n: 'Cabin' });
      } else if (p.type === 'stand') {
        const H = 4.2; for (const a of [-1, 1]) for (const b of [-1, 1]) { blk(f, [a * 1.05, H / 2 + .4, b * 1.05], [.17, H + 2.4, .17], { tint: wood[1] }); } blk(f, [0, H, 0], [2.5, .16, 2.5], { long: 0 });
        for (const s of [-1, 1]) { blk(f, [s * 1.18, H + .5, 0], [.08, .75, 2.4], { long: 2 }); blk(f, [0, H + .5, -1.18], [2.4, .75, .08], { long: 0 }); if (s > 0) blk(f, [-.75, H + .5, 1.18], [.85, .75, .08], { long: 0 }); blk(f, [s * 1.05, 2, 0], [.06, .1, 3.4], { rx: .95, solid: false }); }
        blk(f, [0, H + 2.35, 0], [3, .1, 3], { rx: .12, tint: roofT, long: 0 }); snowTop(f, [0, H + 2.5, 0], [3.1, .2, 3.1], { rx: .12 }); for (let k = 0; k < 12; k++) blk(f, [.62, .34 * (k + .6), 1.35 + (11 - k) * .34], [.95, .1, .4], { long: 0 }); for (const s of [-1, 1]) blk(f, [.62 + s * .5, H / 2, 3.2], [.08, .16, 5.9], { rx: -.79, solid: false, long: 2 });
        for (let k = 0; k < 26; k++) { const s = k % 3; const a = (R() - .5) * 2.3; const q = s === 0 ? f.w(a, H + .86, -1.22) : f.w(s === 1 ? 1.22 : -1.22, H + .86, a); B.set({ layer: FOL + (M.snow ? 0 : 1), tint: v.mul(M.bush, .8 + R() * .4), flags: FL.SSS, gloss: .05 }).card(q, [(R() - .5) * .3, -.75, (R() - .5) * .3], [Math.cos(p.yaw + (s ? 1.57 : 0)) * .32, 0, -Math.sin(p.yaw + (s ? 1.57 : 0)) * .32], 0, { w1: .5, ao0: 1 }); }
        spot(f, -.2, H + .1, -.3, .85, 1); this.labels.push({ x: p.x, z: p.z, n: 'Stand' });
      } else if (p.type === 'ruin') {
        for (let s = 0; s < 4; s++) { const n = 7; for (let k = 0; k < n; k++) { if (R() < .25) continue; const u = (k - 3) * 1.55, h = .5 + R() * R() * 2.6, a = s & 1 ? [s === 1 ? 5.4 : -5.4, h / 2 - .1, u] : [u, h / 2 - .1, s ? 5.4 : -5.4]; blk(f, a, s & 1 ? [.6, h, 1.58] : [1.58, h, .6], { layer: 2, tri: true, kind: 'rock', ry: (R() - .5) * .08, uv: .4, tint: v.mul([.52, .5, .46], .9 + R() * .25) }); snowTop(f, [a[0], h - .03, a[2]], s & 1 ? [.64, .14, 1.6] : [1.6, .14, .64]); } }
        for (let k = 0; k < 10; k++) { const a = (R() - .5) * 9, b = (R() - .5) * 9, s = .25 + R() * .5; blk(f, [a, s * .3, b], [s * 1.3, s, s], { layer: 2, tri: true, kind: 'rock', ry: R() * 3 }); } spot(f, 4.4, .02, 2, .7, 1); spot(f, -4.4, .02, -2, .7, 1); spot(f, 1, .02, -4.5, .7, 2);
      } else if (p.type === 'logs') {
        for (const [a, b] of [[-.62, .3], [0, .3], [.62, .3], [-.31, .84], [.31, .84], [0, 1.36]]) { const A = f.w(a, b, -1.9 + R() * .3), C = f.w(a, b, 1.9 + R() * .3), y = this.height(p.x, p.z) - p.y; A[1] += y; C[1] += y; const d = v.norm(v.sub(C, A)), X = v.norm(v.cross([0, 1, 0], d)); B.set({ layer: 7, tint: [.52, .47, .42], flags: 0, gloss: .05, wind: 0, sky: 1, ao: .95 }).loft([{ p: A, r: .3 }, { p: C, r: .29 }], 9, { X, uvs: [1.6, .5] }); }
        blk(f, [0, .6, 0], [1.8, 1.5, 3.8], { solid: true, layer: 7, ghost: 1, sky: .1, ao: .1 }); this.mb.n -= 24; this.mb.idx.length -= 36; spot(f, 1.5, 0, 0, .55, 2); spot(f, -1.5, 0, 0, .55, 2);
      } else if (p.type === 'hay') {
        for (let k = 0; k < 4; k++) { const a = (R() - .5) * 9, b = (R() - .5) * 9, q = f.w(a, 0, b), g = this.height(q[0], q[2]) - p.y; this.bale(f, blk, a, g - .05, b, R() * 3); if (k === 1) this.bale(f, blk, a + .1, g + .75, b, R() * .4); if (k < 2) spot(f, a + 1.2, g, b, .5, 2); }
      } else if (p.type === 'boulders') {
        for (let k = 0; k < 6; k++) { const a = (R() - .5) * 9, b = (R() - .5) * 9, q = f.w(a, 0, b), s = k < 2 ? 1.5 + R() * 1.4 : .5 + R() * .8; this.rock(q[0], q[2], s, R); if (k < 2) { const e = R() * 6.28; this.spots.push({ x: q[0] + Math.cos(e) * (s + .7), z: q[2] + Math.sin(e) * (s + .7), q: .6, st: 2 }); } }
      } else if (p.type === 'camp') {
        const q = (a, b) => { const w = f.w(a, 0, b); return this.height(w[0], w[2]) - p.y; }; const tc = M.snow ? [.46, .42, .34] : [.3, .33, .24];
        for (const s of [-1, 1]) blk(f, [s * .72, q(0, 0) + .72, 0], [1.95, .05, 2.7], { rz: -s * .85, layer: 9, uv: 1, tint: tc }); for (const e of [-1, 1]) blk(f, [0, q(0, 0) + .8, e * 1.35], [.07, 1.6, .07], { solid: false });
        blk(f, [2.2, q(2.2, .6) + .32, .6], [.8, .7, .6], { ry: .4, tint: [.4, .44, .34] }); blk(f, [2.4, q(2.4, -.6) + .22, -.7], [.6, .5, .6], { ry: -.3, tint: [.52, .46, .4] }); for (let k = 0; k < 8; k++) { const e = k / 8 * 6.28, a = -2.2 + Math.cos(e) * .5, b = Math.sin(e) * .5; blk(f, [a, q(a, b) + .06, b], [.24, .2, .2], { ry: e, layer: 2, tri: true, solid: false }); } spot(f, 0, 0, -2.2, .5, 2);
      }
    }
    // a rail fence along part of the path
    const P = this.path; for (let i = 6; i < 34; i++) { if ((i >> 2) % 3 === 0) continue; const a = P[i], b = P[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), n = Math.round(L / 2.6), nx = -dz / L * 3.6, nz = dx / L * 3.6; for (let k = 0; k < n; k++) { const x = a[0] + dx * k / n + nx, z = a[1] + dz * k / n + nz, x2 = a[0] + dx * (k + 1) / n + nx, z2 = a[1] + dz * (k + 1) / n + nz, y = this.height(x, z), y2 = this.height(x2, z2); if (y < SEA_Y + .4 || y2 < SEA_Y + .4 || this.pads.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + 3)) continue; const f = { c: 1, s: 0, w: (a, b, d) => [a, b, d] }; blk(f, [x, y + .5, z], [.13, 1.3, .13], { tint: wood[1], ry: R() }); if (R() < .82) for (const h of [.45, .9]) { const yaw = Math.atan2(-(z2 - z), x2 - x), l = Math.hypot(x2 - x, z2 - z); blk(f, [(x + x2) / 2, (y + y2) / 2 + h, (z + z2) / 2], [Math.hypot(l, y2 - y) + .1, .11, .05], { ry: yaw, rz: Math.atan2(y2 - y, l), tint: wood[0], long: 0, walk: false }); } } }
  }
  bale(f, blk, a, y, b, ry) { blk(f, [a, y + .4, b], [1.5, .8, .85], { ry, layer: 3, uv: .9, tint: [.56, .52, .44] }); for (const s of [-.4, .4]) blk(f, [a + Math.cos(ry) * s, y + .4, b - Math.sin(ry) * s], [.03, .82, .87], { ry, layer: FLAT, tint: [.35, .25, .14], solid: false }); }
  rock(x, z, s, R) { const y = this.height(x, z), k = ['rockA', 'rockB', 'rockC'][R() * 3 | 0], sc = s, yaw = 0; this.trees[k].push([x, y + s * .18, z, sc, yaw, 0, 0, .9 + R() * .2]); this.addCol({ t: 'ell', x, y: y + s * .18, z, r: [s * .93, s * .7, s * .85] }); }
  // ---- plants ----
  scatter() {
    const M = this.def, R = this.R, T = this.trees, S = this.S, wet = SEA_Y + .7;
    const ok = (x, z, r) => this.pathD(x, z) > 2.2 + r && this.height(x, z) > wet && this.pads.every((p) => Math.hypot(p.x - x, p.z - z) > p.r * (p.type === 'boulders' || p.type === 'hay' ? .5 : 1) + r);
    const inst = (k, x, z, s, extra = 1) => T[k].push([x, this.height(x, z) - .06, z, s, R() * 6.28, R(), R(), extra]);
    let placed = [];
    for (let k = 0; k < 5200; k++) {
      const a = R() * 6.28, d = Math.sqrt(R()) * 296, x = Math.cos(a) * d, z = Math.sin(a) * d, inside = d < ARENA + 4, f = fbm(x * .017, z * .017, S + 400, 3), dens = inside ? smooth(.44, .66, f) * .55 + (M.open || .035) : .5 * (M.pine + M.birch + M.oak); if (R() > dens * (id(M) ? .35 : 1) * (M.odd && M.pine + M.birch + M.oak < .3 ? .4 : 1)) continue;
      const n = this.normal(x, z); if (n[1] < .72 || !ok(x, z, 2)) continue; if (placed.some((p) => Math.abs(p[0] - x) < 4 && Math.hypot(p[0] - x, p[1] - z) < (inside ? 3.4 : 5))) continue; placed.push([x, z]);
      const q = R() * (M.pine + M.birch + M.oak), s = .8 + R() * .5; let kind = q < M.pine ? (R() < .5 ? 'pine' : 'pineB') : q < M.pine + M.birch ? 'birch' : 'oak'; if (!M.snow && !M.odd && this.height(x, z) > SEA_Y + 40) kind = 'pine'; inst(kind, x, z, s);
      if (inside || this.range) { const sh = M[kind + 'S'], ds = SHAPE[sh], r = (ds ? ds.r : { pine: .26, pineB: .3, birch: .17, oak: .36 }[kind]) * s, y = this.height(x, z); this.addCol({ t: 'cyl', x, z, r, y0: y - 1, y1: y + (ds ? ds.h : 6) * s }); const cr = ds ? ds.c : { pine: [2.1, 1.6, 14], pineB: [2.1, 1.2, 10], birch: [1.9, 4.6, 11], oak: [3.3, 3.6, 10] }[kind]; if (cr) this.crowns.push({ x, z, r: cr[0] * s, y0: y + cr[1] * s, y1: y + cr[2] * s, k: ds && ds.k || .3 }); if (kind !== 'birch' && d < ARENA - 8) { const e = R() * 6.28; this.spots.push({ x: x + Math.cos(e) * .9, z: z + Math.sin(e) * .9, q: .4, st: 1 }); } }
    }
    function id(m) { return m.name === 'Drysteppe' || !!m.thin; }
    for (let k = 0; k < (M.bushN || 420); k++) { const a = R() * 6.28, d = Math.sqrt(R()) * (ARENA + 20), x = Math.cos(a) * d, z = Math.sin(a) * d; if (!ok(x, z, 1.4)) continue; const s = .75 + R() * .6; inst(M.snow && R() < .5 ? 'dead' : 'bush', x, z, s); if (d < ARENA - 5) { this.patches.push({ x, z, r: 1.7 * s, c: .8 }); this.crowns.push({ x, z, r: 1.05 * s, y0: this.height(x, z) - 1, y1: this.height(x, z) + 1.25 * s, k: .35 }); this.spots.push({ x: x + (R() - .5), z: z + (R() - .5), q: .75, st: R() < .5 ? 1 : 2 }); } }
    // patches of tall grass big enough to lie in
    const np = 34 + M.tall * 80; for (let k = 0; k < np; k++) { const a = R() * 6.28, d = Math.sqrt(R()) * (ARENA - 4), x = Math.cos(a) * d, z = Math.sin(a) * d, r = 2.4 + R() * 4; if (!ok(x, z, 1)) continue; this.patches.push({ x, z, r: r + .6, c: .85 }); this.spots.push({ x, z, q: .9, st: 2 }); const n = Math.round(r * r * 1.7); for (let i = 0; i < n; i++) { const e = R() * 6.28, q = Math.sqrt(R()) * r, px = x + Math.cos(e) * q, pz = z + Math.sin(e) * q; if (this.height(px, pz) > SEA_Y + .3 && ok(px, pz, -1)) inst('tuft', px, pz, (.72 + R() * .5) * (1.1 - q / r * .35)); } }
    if (M.fern) for (let k = 0; k < 520; k++) { const a = R() * 6.28, d = Math.sqrt(R()) * ARENA, x = Math.cos(a) * d, z = Math.sin(a) * d; if (fbm(x * .017, z * .017, S + 400, 3) > .5 && ok(x, z, .5)) inst('fern', x, z, .7 + R() * .6); }
    if (M.flower) for (let k = 0; k < 420 * M.flower; k++) { const a = R() * 6.28, d = Math.sqrt(R()) * ARENA, x = Math.cos(a) * d, z = Math.sin(a) * d; if (this.splatAt(x, z)[3] < .6 && ok(x, z, .3)) inst('flower', x, z, .7 + R() * .5); }
    for (let k = 0; k < (M.rocks || 90); k++) { const a = R() * 6.28, d = Math.sqrt(R()) * 210, x = Math.cos(a) * d, z = Math.sin(a) * d; if (ok(x, z, 1.5)) { const s = .3 + R() * R() * 2.2; this.rock(x, z, s, R); if (s > 1.2 && d < ARENA - 6) { const e = R() * 6.28; this.spots.push({ x: x + Math.cos(e) * (s + .6), z: z + Math.sin(e) * (s + .6), q: .6, st: 2 }); } } }
    this.spots = this.spots.filter((s) => Math.hypot(s.x, s.z) < ARENA - 5 && this.height(s.x, s.z) > SEA_Y + .3).map((s) => { const p = [s.x, s.y ?? this.height(s.x, s.z), s.z]; const y = this.collide(p, .35, 1, .3); return { ...s, x: p[0], z: p[2], y: s.y ?? y }; });
  }
  // the practice range's shooting deck: tries many places and keeps the one that sees the most ground
  buildDeck() {
    const q = rng(this.S + 77), M = this.def, H = 5.4, N = 40; let best = null, bs = -1;
    for (let k = 0; k < 400 && (k < 50 || !best); k++) {
      const t = q() * 6.283, r = 55 + q() * 65, x = Math.cos(t) * r, z = Math.sin(t) * r; if (this.height(x, z) < SEA_Y + .6 || this.pads.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + 8) || this.cols.some((c) => Math.hypot(c.x - x, c.z - z) < c.R + 5.5) || this.crowns.some((c) => c.y1 - c.y0 > 3 && Math.hypot(c.x - x, c.z - z) < c.r + 5)) continue;
      let y = 0; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) y = Math.max(y, this.height(x + i * 2, z + j * 2)); y += H; const eye = [x, y + 1.6, z], see = new Float32Array(N);
      for (let i = 0; i < N; i++) for (const d of [35, 60, 90, 125, 165, 210, 260]) { const a = i / N * 6.2832, px = x - Math.sin(a) * d, pz = z - Math.cos(a) * d, g = this.height(px, pz); if (Math.hypot(px, pz) > (d > 170 ? 250 : ARENA - 5) || g < SEA_Y + .1) continue; const p = [px, g + 1, pz]; if (this.clear(eye, p)) see[i] += this.leaves(eye, p); }
      for (let i = 0; i < N; i++) { let s = 0; for (let j = -7; j <= 7; j++) s += see[(i + j + N) % N]; if (s > bs) { bs = s; best = { x, z, y, yaw: i / N * 6.2832 }; } }
    }
    const D = best, f = this.frame({ x: D.x, y: D.y, z: D.z, yaw: D.yaw }), b = this.blk, w = [.52, .45, .37], dk = [.4, .34, .28], W = 8, L = 4.6; D.c = f.c; D.s = f.s; D.w = W / 2 - .4; D.d = L / 2 - .38;
    b(f, [0, -.12, 0], [W, .24, L], { tint: dk, long: 0 }); for (let k = 0; k < 16; k++) b(f, [-W / 2 + .25 + k * .5, .012, 0], [.46, .05, L + .1], { tint: v.mul(w, .84 + q() * .34), long: 2, solid: false });
    for (const i of [-1, 0, 1]) for (const j of [-1, 1]) { const X = i * (W / 2 - .2), Z = j * (L / 2 - .2), p = f.w(X, 0, Z), len = D.y - this.height(p[0], p[2]) + .6; b(f, [X, -len / 2 - .1, Z], [.26, len, .26], { tint: dk, long: 1 }); if (i) b(f, [X, .36, Z], [.13, .72, .13], { tint: dk, solid: false, long: 1 }); }
    for (const j of [-1, 1]) { b(f, [0, .72, j * (L / 2 - .2)], [W, .09, .13], { tint: w, solid: false, long: 0 }); for (const i of [-1, 1]) for (const k of [-1, 1]) b(f, [i * (W / 4 - .05), -2, j * (L / 2 - .2)], [4.6, .13, .08], { rz: k * .62, tint: dk, solid: false, long: 0 }); }
    for (const i of [-1, 1]) { b(f, [i * (W / 2 - .2), .72, 0], [.13, .09, L], { tint: w, solid: false, long: 2 }); for (const k of [-1, 1]) b(f, [i * (W / 2 - .2), -2, 0], [.08, .13, 4.8], { rx: k * .5, tint: dk, solid: false, long: 2 }); }
    b(f, [2.7, .3, 1.5], [1.1, .55, .7], { tint: [.36, .4, .26], solid: false, long: 0 }); b(f, [2.7, .6, 1.5], [1.16, .07, .76], { tint: [.28, .31, .2], solid: false, long: 0 }); if (M.snow) for (const j of [-1, 1]) b(f, [0, .79, j * (L / 2 - .2)], [W, .06, .15], { layer: 4, solid: false, uv: .25 });
    this.labels.push({ x: D.x, z: D.z, n: 'Range' }); return D;
  }
  findSpawns() { const o = []; for (let k = 0; k < 900 && o.length < 40; k++) { const a = this.R() * 6.28, d = 40 + this.R() * 96, x = Math.cos(a) * d, z = Math.sin(a) * d; if (this.height(x, z) < SEA_Y + .5 || this.normal(x, z)[1] < .86 || this.crowns.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + 1.6)) continue; const p = [x, this.height(x, z), z]; this.collide(p, .6, 1.7, .1); if (Math.hypot(p[0] - x, p[2] - z) > .01 || o.some((q) => Math.hypot(q[0] - x, q[2] - z) < 13)) continue; o.push([x, z]); } return o; }
  // ten hidden feathers per map; finding them all unlocks that map's secret suit
  findFeathers() {
    const R = rng(this.S + 77), hi = this.spots.filter((s) => s.y > this.height(s.x, s.z) + 1.5), out = []; const far = (p, d) => out.every((q) => Math.hypot(q[0] - p[0], q[2] - p[2]) > d);
    for (const s of hi) if (out.length < 4 && far([s.x, 0, s.z], 20)) out.push([s.x + .5, s.y + .5, s.z + .3]);
    for (let k = 0; k < 3000 && out.length < 10; k++) { const s = this.spots[R() * this.spots.length | 0], p = [s.x, s.y + .55, s.z]; if (far(p, 34) && Math.hypot(p[0], p[2]) > 25) out.push(p); } this.feathers = out;
  }
}

// ---- plant meshes (shared by every map, coloured by the map's palette) ----
export function plantMeshes(M) {
  const out = {}, R = rng(99), W = (n = 2048) => new MB(n), N = (x) => v.norm(x);
  const trunk = (B, h, r0, r1, layer, tint, lean = .04) => B.set({ layer, tint, flags: 0, gloss: .04, wind: 0, ao: .9 }).loft([0, .06, .3, .65, 1].map((t, i) => ({ p: [Math.sin(t * 2) * lean * h, t * h, Math.cos(t * 3) * lean * h * .4], r: i ? lerp(r0, r1, t) : r0 * 1.55 })), 8, { X: [1, 0, 0], Y: [0, 0, 1], uvs: [2, .45], caps: false, wind: (t) => t * t * .25 });
  const pine = (lod, H, wide) => { const B = W(); trunk(B, H, .27, .04, 7, [.5, .46, .42], .012); const tiers = lod ? 8 : 17, layer = FOL + (M.snow ? 4 : 0); for (let i = 0; i < tiers; i++) { const t = i / tiers, y = H * (.14 + .84 * t), L = wide * (1 - t) ** .85 + .28, n = lod ? 4 : Math.round(7 - t * 3), off = R() * 6; for (let k = 0; k < n; k++) { const a = off + k / n * 6.283 + (R() - .5) * .4, l = L * (.82 + R() * .3), d = [Math.cos(a), 0, Math.sin(a)], s = [-d[2], 0, d[0]], hw = l * (lod ? .62 : .46), tilt = (R() - .5) * .5; B.set({ layer, tint: v.mul(M.pineT, (.8 + .4 * R()) * (.8 + .25 * t)), flags: FL.SSS, gloss: .12 }).card([0, y + l * .12, 0], [d[0] * l, l * .06, d[2] * l], [s[0] * hw, tilt * hw, s[2] * hw], l * (.34 + .1 * R()), { seg: lod ? 1 : 2, n: N([d[0] * .55, .8, d[2] * .55]), w0: .05, w1: .45, ao0: .32, ao1: 1 }); if (!lod) B.card([0, y + l * .1, 0], [d[0] * l * .9, l * .02, d[2] * l * .9], [s[0] * .05, hw * .5, s[2] * .05], l * .36, { seg: 2, n: N([d[0] * .7, .6, d[2] * .7]), w0: .05, w1: .45, ao0: .3, ao1: .9 }); } } return B.done(); };
  const leafy = (lod, H, crown, r0, bark, tintB, fol, dens, more) => {
    const B = W(); trunk(B, H * .82, r0, r0 * .35, bark, tintB, .03); if (more) more(B);
    const nb = lod ? 0 : 7; for (let k = 0; k < nb; k++) { const a = k * 2.4 + R(), y = H * (.34 + .4 * k / 7), l = crown * (.7 + .3 * R()), e = [Math.cos(a) * l, y + l * .7, Math.sin(a) * l]; const d = N(v.sub(e, [0, y, 0])), X = N(v.cross([0, 1, 0], d)), Y = v.cross(d, X); B.set({ layer: bark, tint: tintB, flags: 0, ao: .8, wind: .1 }).loft([{ p: [0, y, 0], r: r0 * .4 }, { p: v.lerp([0, y, 0], e, .5), r: r0 * .25 }, { p: e, r: .02 }], 5, { X, Y, uvs: [1, .5], caps: false }); }
    const n = lod ? dens * .3 | 0 : dens, C = [0, H * .7, 0], up = H * .36; for (let k = 0; k < n; k++) { const u = R() * 2 - .75, a = R() * 6.283, q = Math.sqrt(Math.max(0, 1 - u * u * .7)), rad = .55 + .45 * Math.sqrt(R()), lump = 1 + .22 * Math.sin(a * 3 + u * 4), p = [C[0] + Math.cos(a) * q * crown * rad * lump, C[1] + u * up * rad, C[2] + Math.sin(a) * q * crown * rad * lump], o = N(v.sub(p, v.sub(C, [0, up * .5, 0]))), s = (lod ? 1.35 : .82) * (.8 + .45 * R()) * crown * .38; let A = N([R() - .5, R() - .5, R() - .5]); const X = N(v.cross(A, v.lerp(o, [R() - .5, R() - .5, R() - .5], .55))), Y = N(v.cross(A, X)); const t = M.leaf[R() * M.leaf.length | 0], sh = clamp(.45 + rad * .3 + u * .3, .4, 1); B.set({ layer: FOL + fol, tint: v.mul(t, .8 + .4 * R()), flags: FL.SSS, gloss: .16, ao: 1 }); B.card(v.mad(p, X, -s), v.mul(X, s * 2), v.mul(Y, s), 0, { seg: 1, n: o, w0: .35, w1: .55, ao0: sh, ao1: sh }); } return B.done();
  };
  for (const l of [0, 1]) { out['pine' + l] = pine(l, 15, 3.1); out['pineB' + l] = pine(l, 11, 3.0); out['oak' + l] = leafy(l, 9.5, 3.9, .36, 7, [.5, .47, .44], 1, 210); out['birch' + l] = leafy(l, 11, 2.3, .16, 8, [.53, .485, .41], 2, 170); }
  const bark = M.bark || [.5, .46, .42], up = (n) => N([n[0], Math.abs(n[1]) + .2, n[2]]);
  const limb = (B, a, b, r0, r1, sg = 5) => { const d = N(v.sub(b, a)), X = N(v.cross(Math.abs(d[1]) > .95 ? [1, 0, 0] : [0, 1, 0], d)), Y = v.cross(d, X), m = v.add(v.lerp(a, b, .5), [0, -.03 * v.dist(a, b), 0]); B.loft([{ p: a, r: r0 }, { p: m, r: lerp(r0, r1, .5) }, { p: b, r: r1 }], sg, { X, Y, uvs: [1, .5], caps: false }); };
  const SH = {
    dead: (l) => { const B = W(); trunk(B, 6.4, .26, .07, 7, bark, .05); const go = (p, d, L, r, n) => { const e = v.mad(p, d, L); limb(B, p, e, r, r * .5, n > 1 ? 5 : 4); if (n > 0) for (let k = 0; k < (l ? 2 : 3); k++) go(v.lerp(p, e, .45 + .5 * R()), N(v.add(d, [(R() - .5) * 1.7, R() * .7 - .1, (R() - .5) * 1.7])), L * .58, r * .5, n - 1); }; B.set({ layer: 7, tint: bark, flags: 0, ao: .9, wind: .12 }); for (let k = 0; k < 6; k++) { const a = k * 2.4 + R(), y = 2.6 + k * .62; go([0, y, 0], N([Math.cos(a), .55, Math.sin(a)]), 1.9 - k * .16, .1, l ? 1 : 2); } return B.done(); },
    mangrove: (l) => { const m = leafy(l, 8.6, 4, .4, 7, [.42, .38, .33], 2, 170, (B) => { B.set({ layer: 7, tint: [.42, .38, .33], flags: 0, ao: .75, wind: 0 }); for (let k = 0; k < 7; k++) { const a = k * .9 + R() * .4, d = [Math.cos(a), Math.sin(a)], r = 1.1 + R() * .7; limb(B, [d[0] * .2, 1.5 + R() * .5, d[1] * .2], [d[0] * r * .7, .75, d[1] * r * .7], .11, .09); limb(B, [d[0] * r * .7, .75, d[1] * r * .7], [d[0] * r, -.3, d[1] * r], .09, .07); } if (!l) for (let k = 0; k < 46; k++) { const a = R() * 6.283, r = 1 + R() * 2.7, L = .9 + R() * 1.6, e = R() * 3.14; B.set({ layer: FOL + 3, tint: v.mul([.44, .5, .32], .7 + R() * .5), flags: FL.SSS, gloss: .04, ao: 1 }).card([Math.cos(a) * r, 5 + R() * 1.4, Math.sin(a) * r], [0, -L, 0], [Math.cos(e) * .2, 0, Math.sin(e) * .2], 0, { seg: 2, n: N([Math.cos(a), .4, Math.sin(a)]), w0: .1, w1: .8, ao0: .6 }); } }); return m; },
    palm: (l) => { const B = W(), H = 7, top = [.9, H, .25]; B.set({ layer: 7, tint: [.62, .52, .4], flags: 0, gloss: .05, wind: 0, ao: .95 }).loft([0, .08, .3, .6, .85, 1].map((t, i) => ({ p: [.9 * t * t, H * t, .25 * t * t], r: i ? lerp(.17, .12, t) : .3 })), 8, { X: [1, 0, 0], Y: [0, 0, 1], uvs: [1.4, .9], caps: false, wind: (t) => t * t * .2 }); const n = l ? 9 : 17; for (let k = 0; k < n; k++) { const a = k * 2.4, ring = k / n, L = 2.5 + R() * .5, d = [Math.cos(a), 0, Math.sin(a)], rise = lerp(1.5, -.15, ring), hw = .62, s = [-d[2] * hw, 0, d[0] * hw]; for (const g of l ? [0] : [-.5, .5]) B.set({ layer: FOL + 7, tint: v.mul(M.leaf[0], .8 + R() * .4), flags: FL.SSS, gloss: .22, ao: 1 }).card(top, [d[0] * L, rise, d[2] * L], [s[0], g, s[2]], 1.5 + ring, { seg: l ? 2 : 5, n: N([d[0] * .4, .9, d[2] * .4]), w0: .15, w1: .6, ao0: .55 }); } if (!l) { B.set({ layer: FLAT, tint: [.34, .22, .12], flags: 0, gloss: .3, ao: .8 }); for (let k = 0; k < 4; k++) B.rock([top[0] + Math.cos(k * 1.6) * .2, H - .2, top[2] + Math.sin(k * 1.6) * .2], [.13, .15, .13], k, .02, 7, 5); } return B.done(); },
    cactus: (l) => { const B = W(), c = [.3, .42, .22], col = (p, h, r) => { const n = 20, rib = []; for (const [t, q] of [[0, .9], [.1, 1], [.5, 1.04], [.88, .92], [.97, .6], [1, .1]]) rib.push({ p: [p[0], p[1] + h * t, p[2]], r: r * q }); B.set({ layer: FLAT, tint: v.mul(c, .85 + R() * .25), gloss: .2, flags: 0, ao: 1 }).loft(rib, l ? 7 : 12, { X: [1, 0, 0], Y: [0, 0, 1] }); if (!l) for (let k = 0; k < n * 3; k++) { const a = (k % 12) / 12 * 6.283, y = p[1] + h * (.05 + .9 * R()), o = [p[0] + Math.cos(a) * r, y, p[2] + Math.sin(a) * r]; B.set({ tint: [.86, .82, .62] }).blade(o, a + 1.57, .05, .004, .08, 1); } }; col([0, -.1, 0], 3.3, .3); for (let k = 0; k < 3; k++) { const a = k * 2.1 + .4, y = .9 + k * .5, d = [Math.cos(a), Math.sin(a)]; B.set({ layer: FLAT, tint: c, gloss: .2, flags: 0 }); limb(B, [d[0] * .2, y, d[1] * .2], [d[0] * .72, y + .12, d[1] * .72], .16, .17, l ? 5 : 9); col([d[0] * .72, y - .02, d[1] * .72], 1.1 + R() * .5, .17); } return B.done(); },
    mush: (l) => { const B = W(), H = 5, sg = l ? 10 : 22, cap = [[.2, .42, .8], [.46, .28, .78], [.16, .62, .62]][l ? 0 : 0]; B.set({ layer: 8, tint: [.5, .56, .6], flags: 0, gloss: .15, wind: 0, ao: .9 }).loft([0, .08, .4, .8, 1].map((t, i) => ({ p: [Math.sin(t * 2.4) * .3, H * t, 0], r: [.6, .44, .32, .28, .5][i] })), l ? 7 : 12, { X: [1, 0, 0], Y: [0, 0, 1], uvs: [2, .3], caps: false }); const cx = Math.sin(2.4) * .3; B.set({ layer: FLAT, tint: cap, gloss: .4 }).loft([[2.55, 4.5], [2.6, 4.62], [2.35, 5.15], [1.7, 5.75], [.85, 6.12], [.05, 6.22]].map(([r, y]) => ({ p: [cx, y, 0], r })), sg, { X: [1, 0, 0], Y: [0, 0, 1], caps: false }); B.set({ tint: [.08, .56, .47], flags: FL.EMIS, gloss: .1 }).loft([[2.5, 4.52], [1.5, 4.78], [.5, 4.72]].map(([r, y]) => ({ p: [cx, y, 0], r })), sg, { X: [1, 0, 0], Y: [0, 0, 1], caps: false }); if (!l) for (let k = 0; k < 16; k++) { const a = k * 2.4, u = .25 + .7 * Math.sqrt(k / 16), r = 2.45 * u, y = 4.6 + 1.62 * Math.sqrt(1 - u * u * .98); B.set({ tint: [.34, .68, .62], flags: FL.EMIS }).rock([cx + Math.cos(a) * r, y - .02, Math.sin(a) * r], [.13, .05, .13], k, 0, 7, 4); } return B.done(); },
    coral: (l) => { const B = W(), c = M.bush; const go = (p, d, L, r, n) => { const e = v.mad(p, d, L); limb(B, p, e, r, r * .72, l ? 4 : 6); if (n > 0) for (let k = 0; k < 3; k++) go(e, N(v.add(d, [(R() - .5) * 1.5, .25, (R() - .5) * 1.5])), L * .72, r * .7, n - 1); else B.rock(e, [r * .95, r * .95, r * .95], n + 3, 0, 5, 3); }; for (let k = 0; k < 5; k++) { const a = k * 1.26 + R(); B.set({ layer: FLAT, tint: v.mul(k % 2 ? c : [.92, .62, .42], .85 + R() * .3), flags: 0, gloss: .3, ao: .92, wind: 0 }); go([Math.cos(a) * .2, -.1, Math.sin(a) * .2], N([Math.cos(a) * .55, 1, Math.sin(a) * .55]), .95, .16, l ? 0 : 2); } return B.done(); },
  };
  for (const [slot, sh] of [['oak', M.oakS], ['birch', M.birchS]]) if (sh) for (const l of [0, 1]) out[slot + l] = SH[sh](l);
  if (M.bushS) for (const l of [0, 1]) { if (M.bushS === 'coral') { const B = W(), P = [M.bush, [.95, .7, .46], [.72, .4, .62], [.93, .52, .6]]; for (let k = 0; k < (l ? 6 : 9); k++) { const a = k * 2.4, r = .25 + .75 * Math.sqrt(k / 9), p = [Math.cos(a) * r, 0, Math.sin(a) * r], t = v.mul(P[k % 4], .85 + R() * .3); B.set({ layer: FLAT, tint: t, flags: 0, gloss: .3, ao: .9, wind: 0 }); if (k % 3 === 0) B.rock([p[0], .16, p[2]], [.3 + R() * .16, .3 + R() * .14, .3], k, .05, l ? 6 : 12, l ? 4 : 7); else if (k % 3 === 1) for (let i = 0; i < (l ? 3 : 6); i++) { const q = i * (l ? 2.1 : 1.05), e = [p[0] + Math.cos(q) * .28, .6 + R() * .45, p[2] + Math.sin(q) * .28]; limb(B, p, e, .06, .045); B.rock(e, [.055, .055, .055], i, 0, 5, 3); } else for (let i = 0; i < 7; i++) { B.set({ layer: FOL + 3, flags: FL.SSS, tint: v.mul(t, 1.15) }).card([p[0], -.03, p[2]], [(i - 3) * .13, 1.05 - Math.abs(i - 3) * .08, (R() - .5) * .3], [Math.cos(a) * .2, 0, Math.sin(a) * .2], 0, { seg: 2, n: up([Math.cos(a), .4, Math.sin(a)]), w0: 0, w1: .5 }); } } out['bush' + l] = B.done(); } else if (M.bushS === 'shroom') { const B = W(); for (let k = 0; k < (l ? 6 : 11); k++) { const a = k * 2.4, r = .95 * Math.sqrt(k / 11), h = .3 + R() * .75, q = .13 + h * .16, x = Math.cos(a) * r, z = Math.sin(a) * r, O = { X: [1, 0, 0], Y: [0, 0, 1], caps: false }; B.set({ layer: FLAT, tint: [.55, .62, .66], flags: 0, gloss: .2, ao: .85, wind: 0 }).loft([{ p: [x, -.05, z], r: q * .32 }, { p: [x, h, z], r: q * .2 }], 6, O); B.set({ tint: [[.2, .44, .78], [.5, .32, .8], [.14, .6, .6]][k % 3], gloss: .4 }).loft([[1, -.05], [1, .02], [.75, .32], [.35, .5], [.02, .55]].map(([w, y]) => ({ p: [x, h + y * q, z], r: q * w })), l ? 6 : 10, O); B.set({ tint: [.1, .6, .5], flags: FL.EMIS }).loft([[.98, -.05], [.2, .06]].map(([w, y]) => ({ p: [x, h + y * q, z], r: q * w })), l ? 6 : 10, O); } for (let k = 0; k < (l ? 8 : 26); k++) { const a = R() * 6.283, r = Math.sqrt(R()) * 1.1; B.set({ layer: FLAT, flags: FL.SSS, tint: v.mul(v.lerp(M.grassA, M.grassB, R()), 1) }).blade([Math.cos(a) * r, -.05, Math.sin(a) * r], R() * 6.283, .5 + R() * .6, .02, .25); } out['bush' + l] = B.done(); } else if (M.bushS === 'thorn') { const B = W(); B.set({ layer: 7, tint: v.mul(M.bush, 1.1), flags: 0, gloss: .1, ao: .8, wind: 0 }); const go = (p, d, L, r, n) => { const e = v.mad(p, d, L); limb(B, p, e, r, r * .45, 4); if (n > 0) for (let k = 0; k < 3; k++) go(v.lerp(p, e, .4 + .6 * R()), N(v.add(d, [(R() - .5) * 2, (R() - .4) * 1.2, (R() - .5) * 2])), L * .7, r * .5, n - 1); }; for (let k = 0; k < 7; k++) { const a = k * .9; go([Math.cos(a) * .15, -.05, Math.sin(a) * .15], N([Math.cos(a), .75, Math.sin(a)]), .85, .05, l ? 1 : 2); } for (let k = 0; k < (l ? 18 : 70); k++) { const a = R() * 6.283, r = Math.sqrt(R()) * 1.05; B.set({ layer: FLAT, flags: FL.SSS, tint: v.mul(v.lerp(M.grassA, M.grassB, R()), .8 + R() * .5) }).blade([Math.cos(a) * r, -.05, Math.sin(a) * r], R() * 6.283, .35 + R() * .6, .02, .3); } out['bush' + l] = B.done(); } } else { const B = W(); for (let k = 0; k < 46; k++) { const a = R() * 6.283, u = R(), rad = 1.35 * Math.sqrt(1 - u * u * .8) * (.5 + .5 * R()), p = [Math.cos(a) * rad, .15 + u * 1.25, Math.sin(a) * rad], o = N([p[0], p[1] * .8 + .2, p[2]]), s = .42 + .22 * R(), A = N([R() - .5, R() * .6, R() - .5]), X = N(v.cross(A, o)), Y = N(v.cross(A, X)), sh = .4 + u * .6; B.set({ layer: FOL + (M.snow ? 4 : 2), tint: v.mul(M.bush, .75 + .5 * R()), flags: FL.SSS, gloss: .1 }).card(v.mad(p, X, -s), v.mul(X, s * 2), v.mul(Y, s), 0, { seg: 1, n: o, w0: .3, w1: .5, ao0: sh, ao1: sh }); } out.bush = B.done(); }
  { const B = W(); for (let k = 0; k < 6; k++) { const a = k / 6 * 3.14, s = 1.1; B.set({ layer: FOL + 6, tint: [.6, .56, .52], flags: FL.SSS, gloss: .05 }).card([0, -.05, 0], [Math.cos(a * 3) * .2, 1.9, Math.sin(a * 3) * .2], [Math.cos(a) * s, 0, Math.sin(a) * s], 0, { seg: 1, uv: [1, 0, 0, 1], w0: 0, w1: .5 }); } const m = B.done(); // the cut-out grows upward: turn its uv
    const f = new Float32Array(m.data.buffer, 0, m.data.length / 4); for (let i = 0; i < m.data.length / 32; i++) { const u = f[i * 8 + 4], w = f[i * 8 + 5]; f[i * 8 + 4] = w; f[i * 8 + 5] = u; } out.dead = m; }
  { const B = W(); B.set({ layer: FLAT, flags: FL.SSS, gloss: .1 }); for (let k = 0; k < 30; k++) { const a = R() * 6.283, r = Math.sqrt(R()) * .42, h = .75 + R() * .55, c = v.lerp(M.grassA, M.grassB, R()); B.set({ tint: v.mul(c, .8 + .4 * R()) }).blade([Math.cos(a) * r, -.05, Math.sin(a) * r], R() * 6.283, h, .016 + R() * .012, (R() - .3) * .5 * h); if (k % 6 === 0) { const e = R() * 6.28; B.set({ tint: v.mul(M.grassB, 1.12) }).blade([Math.cos(a) * r, h * .7, Math.sin(a) * r], e, h * .55, .03, .12, .9); } } out.tuft = B.done(); }
  { const B = W(); for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283 + R() * .4, l = .75 + .35 * R(), d = [Math.cos(a), 0, Math.sin(a)]; B.set({ layer: FOL + 3, tint: v.mul(M.bush, .85 + .4 * R()), flags: FL.SSS, gloss: .12 }).card([0, .02, 0], [d[0] * l * .8, l * .75, d[2] * l * .8], [-d[2] * l * .3, 0, d[0] * l * .3], l * .5, { seg: 3, n: N([d[0] * .4, .9, d[2] * .4]), w0: 0, w1: .6, ao0: .4 }); } out.fern = B.done(); }
  { const B = W(); for (let k = 0; k < 3; k++) { const a = k * 1.05, s = .32; B.set({ layer: FOL + 5, tint: [.72, .72, .72], flags: FL.SSS, gloss: .05 }).card([0, -.03, 0], [0, .62, 0], [Math.cos(a) * s, 0, Math.sin(a) * s], 0, { seg: 1, uv: [1, 0, 0, 1], n: [0, 1, 0], w0: 0, w1: .7 }); } const m = B.done(), f = new Float32Array(m.data.buffer, 0, m.data.length / 4); for (let i = 0; i < m.data.length / 32; i++) { const u = f[i * 8 + 4], w = f[i * 8 + 5]; f[i * 8 + 4] = w; f[i * 8 + 5] = u; } out.flower = m; }
  ['rockA', 'rockB', 'rockC'].forEach((k, i) => { out[k] = W().set({ layer: 2, tint: v.mul(M.tint[2], .5), flags: FL.TRI, gloss: .14, wind: 0 }).rock([0, 0, 0], [1, .76, .92], 31 + i * 7).done(); });
  return out;
}
