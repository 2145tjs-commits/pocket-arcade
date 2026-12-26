// The practice range: you stand on a deck, and snipers who never shoot back stand, crouch in bushes or run around in front of it.
import { clamp, v } from './geo.js';
import { ARENA, SEA_Y } from './world.js';
import { eyeH } from './kit.js';
import { wrap, yawTo } from './bots.js';
export const KINDS = { mix: 'A bit of everything', stand: 'Stand still', bush: 'Crouch in bushes', run: 'Run around' };
export const DISTS = { mix: [25, 125, 'Mixed, some really far'], near: [22, 55, 'Close, 20 to 55 m'], mid: [55, 100, 'Medium, 55 to 100 m'], far: [100, 165, 'Far, 100 to 165 m'], max: [170, 300, 'Really far, 170 to 300 m'] };
const CYCLE = ['stand', 'bush', 'run'], ARC = 1.13; // half the width of the firing lane, in radians

export class Range {
  constructor(W) { this.W = W; this.D = W.deck; this.eye = [this.D.x, this.D.y + 1.6, this.D.z]; }
  // keeps the shooter on the boards
  hold(p) { const D = this.D, dx = p[0] - D.x, dz = p[2] - D.z, a = clamp(dx * D.c - dz * D.s, -D.w, D.w), b = clamp(dx * D.s + dz * D.c, -D.d, D.d); p[0] = D.x + a * D.c + b * D.s; p[2] = D.z - a * D.s + b * D.c; }
  dist(x, z) { return Math.hypot(x - this.D.x, z - this.D.z); }
  // nothing leafy between the deck and a point. The drawn trees are wider than what stops a bullet, so this is stricter than World.leaves
  open(q, bushes) {
    if (!this.green) { this.green = []; const T = this.W.trees; for (const [k, r, h, soft] of [['pine', 3, 17], ['pineB', 3.2, 13], ['oak', 4.6, 12], ['birch', 3, 13], ['bush', 1.7, 1.9, 1], ['dead', 1.5, 1.8, 1], ['rockA', 1.3, 1.6], ['rockB', 1.3, 1.6], ['rockC', 1.3, 1.6]]) for (const t of T[k]) this.green.push([t[0], t[2], r * t[3], t[1] + h * t[3], soft]); }
    const e = this.eye, dx = q[0] - e[0], dz = q[2] - e[2], l2 = dx * dx + dz * dz || 1; for (const g of this.green) { if (g[4] && !bushes) continue; const t = clamp(((g[0] - e[0]) * dx + (g[1] - e[2]) * dz) / l2), x = e[0] + dx * t - g[0], z = e[2] + dz * t - g[1]; if (x * x + z * z < g[2] * g[2] && e[1] + (q[1] - e[1]) * t < g[3]) return false; } return true;
  }
  // dry, in the lane, not inside anything, and in plain view of the deck
  ok(x, z, tall, lo, hi, thick = .5, open = 0) { // open: 1 no trees in the way, 2 no bushes either
    const W = this.W, d = this.dist(x, z), g = W.height(x, z); if (d < lo || d > hi || Math.hypot(x, z) > (hi > 200 ? 252 : ARENA - 5) || (hi > 200 && W.normal(x, z)[1] < .74) || g < SEA_Y + .1 || Math.abs(wrap(yawTo([x - this.D.x, 0, z - this.D.z]) - this.D.yaw)) > ARC) return false;
    const p = [x, g, z]; W.collide(p, .4, 1.7, .2); if (Math.hypot(p[0] - x, p[2] - z) > .02) return false; const q = [x, g + tall, z]; return W.clear(this.eye, q) && W.leaves(this.eye, q) > thick && (!open || this.open(q, open > 1));
  }
  spot(kind, dist, taken) {
    const W = this.W, [lo, hi] = DISTS[dist] || DISTS.mix, bush = [...W.trees.bush, ...W.trees.dead], apart = (x, z) => taken.every((p) => Math.hypot(p[0] - x, p[2] - z) > 5);
    for (let k = 0; k < 460; k++) { // loosen the distance if this map has nothing that far out
      const w = k < 260 ? 0 : (k - 260) / 200, l = lo * (1 - w * .5), h = hi + (302 - hi) * w * .5; let x, z;
      if (kind === 'bush' && k < 380 && bush.length) { const b = bush[Math.random() * bush.length | 0], d = this.dist(b[0], b[2]); if (d < l || d > h) continue; const t = Math.random() < .5 ? 1 : -1, dx = (this.D.x - b[0]) / d, dz = (this.D.z - b[2]) / d; x = b[0] + dx * .25 * b[3] - dz * t * .75 * b[3]; z = b[2] + dz * .25 * b[3] + dx * t * .75 * b[3]; } else { const y = this.D.yaw + (Math.random() * 2 - 1) * ARC, d = l + Math.random() * (h - l); x = this.D.x - Math.sin(y) * d; z = this.D.z - Math.cos(y) * d; }
      if (apart(x, z) && this.ok(x, z, kind === 'bush' ? .75 : 1.1, l, h, .5, k > 370 ? 0 : kind === 'bush' ? 1 : 2)) return [x, z];
    }
    const s = W.spawns[0]; return [s[0], s[1]];
  }
  // somewhere to run to that keeps the runner in sight
  leg(p, dist) {
    const W = this.W, [lo, hi] = DISTS[dist] || DISTS.mix; for (let k = 0; k < 24; k++) {
      const a = Math.random() * 6.283, L = 9 + Math.random() * 20, x = p[0] + Math.cos(a) * L, z = p[2] + Math.sin(a) * L; if (!this.ok(x, z, 1.1, Math.max(18, lo - 12), hi + 15, .5, k < 16 ? 2 : 1)) continue; let good = true;
      for (const t of [.33, .66]) { const mx = p[0] + (x - p[0]) * t, mz = p[2] + (z - p[2]) * t; if (!this.ok(mx, mz, 1.1, 15, Math.max(240, hi + 15), .3)) { good = false; break; } } if (good && W.clear([p[0], W.height(p[0], p[2]) + .9, p[2]], [x, W.height(x, z) + .9, z])) return [x, z];
    } return null;
  }
}
// what a practice sniper has instead of a brain
export class Dummy {
  constructor(a, range, kind, dist, i) { this.a = a; this.range = range; this.kind = kind; this.dist = dist; this.i = i; this.j = i; this.seen = new Map(); this.mode = 'dummy'; this.does = this.next(); }
  next() { return this.kind === 'mix' ? CYCLE[this.i++ % 3] : this.kind; }
  reset() { this.goal = null; this.t = 0; this.stuck = 0; this.last = [...this.a.pos]; }
  hear() { /* deaf on purpose */ }
  place(taken) { const a = this.a; this.does = this.next(); const j = this.j++; this.at = this.dist === 'mix' && (j + Math.floor(j / 3)) % 3 === 2 ? 'max' : this.dist; a.reach = 256; if (this.at === 'max' && this.does === 'bush') this.does = 'stand'; const s = this.range.spot(this.does, this.at, taken); a.spawn(s[0], s[1]); a.safe = 0; a.st = a.s = this.does === 'bush' ? 1 : 0; this.look = a.yaw = Math.random() * 6.283; this.fast = Math.random() < .6; }
  tick(dt) {
    const a = this.a; a.aim = 0; a.scoped = false; a.wish = null; a.sprint = false; a.pitch *= 1 - Math.min(1, dt * 3); this.t -= dt;
    if (this.does !== 'run') { if (this.t <= 0) { this.t = 2 + Math.random() * 4; this.look += (Math.random() - .5) * 1.6; } a.yaw += wrap(this.look - a.yaw) * (1 - Math.exp(-dt * 1.5)); return; }
    this.stuck += dt; if (this.stuck > .7) { if (this.goal && v.dist(a.pos, this.last) < .6) this.goal = null; this.last = [...a.pos]; this.stuck = 0; }
    if (!this.goal && this.t <= 0) { this.goal = this.range.leg(a.pos, this.at); this.t = .25; this.fast = Math.random() < .6; }
    if (!this.goal) return; const dx = this.goal[0] - a.pos[0], dz = this.goal[1] - a.pos[2]; if (Math.hypot(dx, dz) < 1) { this.goal = null; this.t = 0; return; }
    a.wish = yawTo([dx, 0, dz]); a.sprint = this.fast; a.yaw += wrap(a.wish - a.yaw) * (1 - Math.exp(-dt * 8));
  }
}
// where a missed bullet went, seen from the shooter: "0.6 m low"
export function missText(m) {
  if (!m || m.d > 6) return 'Missed'; const a = m.a, ax = Math.abs(m.side), ay = Math.abs(m.up), sp = Math.hypot(a.vel[0], a.vel[2]), n = (x) => `${Math.max(.1, x).toFixed(1)} m`; const parts = [];
  if (ay > .25 && ay >= ax * .5) parts.push(`${n(ay)} ${m.up > 0 ? 'high' : 'low'}`);
  if (ax > .2 && ax >= ay * .5) { const run = a.vel[0] * m.r[0] + a.vel[2] * m.r[2]; parts.push(`${n(ax)} ${sp > 1.5 && Math.abs(run) > 1 ? (Math.sign(run) === Math.sign(m.side) ? 'ahead' : 'behind') : m.side > 0 ? 'right' : 'left'}`); }
  return parts.length ? 'Missed ' + parts.join(', ') : 'So close';
}
export const chest = (a) => [a.pos[0], a.pos[1] + eyeH(a.s) * .75, a.pos[2]];
