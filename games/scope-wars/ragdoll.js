// A falling sniper: sixteen points joined by sticks, dropped into the world with the push of the shot.
import { v, mat, clamp } from './geo.js';
import { BONES, setBone } from './kit.js';
// 0 pelvis 1 waist 2 neck 3 crown · 4 shoulder 5 elbow 6 wrist (left) · 7 8 9 (right) · 10 hip 11 knee 12 ankle (left) · 13 14 15 (right)
const STICKS = [[0, 1], [1, 2], [2, 3], [4, 5], [5, 6], [7, 8], [8, 9], [10, 11], [11, 12], [13, 14], [14, 15], // bones
  [4, 7], [2, 4], [2, 7], [1, 4], [1, 7], [10, 13], [0, 10], [0, 13], [1, 10], [1, 13], [4, 13], [7, 10], [0, 2]]; // keep the trunk in shape
// joints can only fold so far: [a, b, closest they may get]
const LIMITS = [[10, 12, .4], [13, 15, .4], [4, 6, .24], [7, 9, .24], [3, 4, .27], [3, 7, .27], [3, 1, .48], [11, 14, .17], [12, 15, .16], [11, 1, .3], [14, 1, .3], [6, 1, .2], [9, 1, .2], [5, 8, .3]];
const RAD = [.14, .15, .13, .13, .09, .06, .06, .09, .06, .06, .11, .08, .08, .11, .08, .08];
export class Ragdoll {
  constructor(bones, gun, vel, push, head, info) {
    Object.assign(this, info); this.t = 0; this.bones = new Float32Array(BONES * 16); this.still = 0;
    const o = (i) => [bones[i * 16 + 12], bones[i * 16 + 13], bones[i * 16 + 14]], tip = (i, l) => v.mad(o(i), [bones[i * 16 + 4], bones[i * 16 + 5], bones[i * 16 + 6]], l);
    this.p = [o(0), o(1), o(2), tip(2, .28), o(3), o(4), tip(4, .27), o(5), o(6), tip(6, .27), o(7), o(8), tip(8, .45), o(9), o(10), tip(10, .45)];
    this.rest = STICKS.map(([a, b]) => v.dist(this.p[a], this.p[b])); const L = Math.random() < .5 ? 1 : -1, side = [-push[2], 0, push[0]];
    // the shot hits high, so the top goes first; the legs lag behind and the body twists
    this.w = this.p.map((q, i) => { const hi = i === 3 ? (head ? 9.5 : 5) : i === 2 || i === 4 || i === 7 ? 6 : i === 1 ? 5 : i === 0 ? 3.9 : i === 5 || i === 6 || i === 8 || i === 9 ? 4 : i === 11 || i === 14 ? 1.2 : i === 10 || i === 13 ? 3.6 : .2, tw = (i === 4 ? 1 : i === 7 ? -1 : 0) * L * 1.5; return v.add(v.add(vel, v.mul(push, hi)), v.add(v.mul(side, tw + (Math.random() - .5) * .6), [0, i < 10 ? 1.7 + Math.random() * .6 : i === 11 || i === 14 ? 1 : .2, 0])); });
    this.old = this.p.map((q, i) => v.mad(q, this.w[i], -1 / 90)); this.acc = 0;
    this.g = [[gun[12], gun[13], gun[14]], v.mad([gun[12], gun[13], gun[14]], [gun[8], gun[9], gun[10]], info.len)]; const gv = v.add(vel, v.add(v.mul(push, 1.6), [side[0] * L, 1.9, side[2] * L])); this.go = [v.mad(this.g[0], gv, -1 / 90), v.mad(this.g[1], v.add(gv, [0, 1.6, 0]), -1 / 90)]; this.roll = 0; this.solve();
  }
  ground(W, p, o, r, hard) { // floor, walls, trees and rocks
    const y = p[1]; p[1] -= r; const g = W.collide(p, r, .05, .35); p[1] = y; if (y < g + r) { p[1] = g + r; const k = hard ? .5 : .72; o[0] = p[0] - (p[0] - o[0]) * (1 - k); o[2] = p[2] - (p[2] - o[2]) * (1 - k); o[1] = p[1] + (p[1] - o[1]) * .12 * (o[1] > p[1] ? 1 : 0); return true; } return false;
  }
  step(dt, W) {
    this.t += dt; if (this.still > 45) return; this.acc = Math.min(this.acc + dt, .1); const h = 1 / 90;
    while (this.acc >= h) {
      this.acc -= h; const P = this.p, O = this.old; let mv = 0;
      const fall = (p, o, damp) => { const n = [p[0] + (p[0] - o[0]) * damp, p[1] + (p[1] - o[1]) * damp - 11 * h * h, p[2] + (p[2] - o[2]) * damp]; const d = v.sub(n, p), l = v.len(d); o[0] = p[0]; o[1] = p[1]; o[2] = p[2]; const k = l > .16 ? .16 / l : 1; p[0] += d[0] * k; p[1] += d[1] * k; p[2] += d[2] * k; return l; };
      for (let i = 0; i < 16; i++) mv = Math.max(mv, fall(P[i], O[i], .992));
      for (let it = 0; it < 9; it++) {
        STICKS.forEach(([a, b], i) => this.pull(P[a], P[b], this.rest[i], 1)); for (const [a, b, m] of LIMITS) if (v.dist(P[a], P[b]) < m) this.pull(P[a], P[b], m, .6);
      }
      let down = 0; for (let i = 0; i < 16; i++) if (this.ground(W, P[i], O[i], RAD[i], i > 9)) down++; if (down > 3 && !this.thud) { this.thud = true; if (this.onThud) this.onThud(P[1]); }
      const G = this.g; for (let i = 0; i < 2; i++) fall(G[i], this.go[i], .996); for (let it = 0; it < 4; it++) this.pull(G[0], G[1], this.len, 1); for (let i = 0; i < 2; i++) this.ground(W, G[i], this.go[i], .035, true); this.roll = Math.min(1.45, this.roll + h * 3.2);
      this.still = mv < .0016 && this.t > 1.2 ? this.still + 1 : 0;
    }
    this.solve();
  }
  pull(a, b, L, k) { const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], d = Math.hypot(x, y, z) || 1e-5, q = (d - L) / d * .5 * k; a[0] += x * q; a[1] += y * q; a[2] += z * q; b[0] -= x * q; b[1] -= y * q; b[2] -= z * q; }
  solve() {
    const P = this.p, B = this.bones, lf = v.norm(v.sub(P[4], P[7])), up = v.norm(v.sub(P[2], P[1])), f = v.norm(v.cross(lf, up)), lh = v.norm(v.sub(P[10], P[13])), uh = v.norm(v.sub(P[1], P[0])), fh = v.norm(v.cross(lh, uh));
    const safe = (a, b, z) => { const y = v.norm(v.sub(b, a)); return Math.abs(v.dot(y, z)) > .96 ? v.cross(y, lf) : z; }, set = (i, a, b, z) => setBone(B, i, P[a], P[b], safe(P[a], P[b], z));
    set(0, 0, 1, fh); set(1, 1, 2, f); set(2, 2, 3, f); set(3, 4, 5, f); set(4, 5, 6, f); set(5, 7, 8, f); set(6, 8, 9, f); set(7, 10, 11, fh); set(8, 11, 12, fh); set(9, 13, 14, fh); set(10, 14, 15, fh);
    const z = v.norm(v.sub(this.g[1], this.g[0])); let x = v.cross([0, 1, 0], z); x = v.len(x) < .05 ? [1, 0, 0] : v.norm(x); let y = v.cross(z, x); const c = Math.cos(this.roll), s = Math.sin(this.roll), x2 = v.add(v.mul(x, c), v.mul(y, s)); y = v.cross(z, x2); this.gun = mat(x2, y, z, this.g[0]);
  }
  get center() { return this.p[1]; }
}
export const LIFE = 7.5; export const fade = (t, L = LIFE) => clamp((L - t) / .9);
