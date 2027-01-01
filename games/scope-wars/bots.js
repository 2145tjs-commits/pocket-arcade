// Computer snipers. They creep between hiding spots, watch an arc, and only shoot what they have actually noticed:
// how fast they notice you depends on your suit, the cover you are in, how still you are and how far away.
import { clamp, lerp, v } from './geo.js';
import { ARENA, SEA_Y } from './world.js';
export const GRAV = 24; // bullets drop hard enough that the scope's distance marks matter
import { eyeH } from './kit.js';
export const DIFF = { easy: { see: .55, react: 1.5, err: [.75, .011], n: 'Easy' }, normal: { see: 1, react: .95, err: [.42, .0066], n: 'Normal' }, hard: { see: 1.6, react: .55, err: [.24, .0036], n: 'Hard' } };
export const NAMES = ['Bracken', 'Tully', 'Moss', 'Juniper', 'Fern', 'Hawke', 'Birdie', 'Slate', 'Wick', 'Burr', 'Thistle', 'Oslo', 'Pike', 'Marlow', 'Cricket', 'Dune', 'Sorrel', 'Finch', 'Badger', 'Nettle', 'Quill', 'Rook', 'Sedge', 'Tansy'];
// 0 (invisible) .. 1 (stands out), before distance
export function exposure(a, W) {
  const st = a.s, base = st < 1 ? lerp(1, .62, st) : lerp(.62, .3, st - 1), cov = W.cover(a.pos[0], a.pos[2]) * clamp(.25 + st * .45), low = a.pos[1] - W.height(a.pos[0], a.pos[2]) < .6;
  let e = base * (1 - .52 * (a.blend || 0)) * (1 - .82 * (low ? cov : 0)) * (1 + 1.9 * clamp((a.mv || 0) * (a.sprint ? 1.6 : 1))); if (a.cloak > 0) e *= .12; return Math.min(2.4, e);
}
const wrap = (a) => { while (a > Math.PI) a -= 6.28319; while (a < -Math.PI) a += 6.28319; return a; };
export const yawTo = (d) => Math.atan2(-d[0], -d[2]);
export class Brain {
  constructor(a, W, diff) { this.a = a; this.W = W; this.D = DIFF[diff] || DIFF.normal; this.skill = .8 + Math.random() * .4; this.seen = new Map(); this.vis = new Map(); this.lastAt = new Map(); this.reset(); }
  reset() { this.mode = 'move'; this.goal = null; this.wait = 0; this.t = Math.random() * .3; this.target = null; this.aimT = 0; this.stuck = 0; this.last = [...this.a.pos]; this.miss = 0; this.seen.clear(); this.vis.clear(); this.lastAt.clear(); this.look = Math.random() * 6.28; this.side = 1; this.dodge = 0; }
  pick() { // a hiding spot worth walking to
    const { a, W } = this; let best = null, bs = -1e9; for (let i = 0; i < 26; i++) { const s = W.spots[Math.random() * W.spots.length | 0], d = Math.hypot(s.x - a.pos[0], s.z - a.pos[2]); if (d < 9 || d > 95 || s.y > W.height(s.x, s.z) + 1.1) continue; let wet = false; for (let k = 1; k < 9; k++) if (W.height(lerp(a.pos[0], s.x, k / 9), lerp(a.pos[2], s.z, k / 9)) < SEA_Y + .15) { wet = true; break; } if (wet) continue; const q = s.q * 40 - Math.abs(d - 34) * .5 + Math.random() * 16; if (q > bs) { bs = q; best = s; } } return best;
  }
  hear(p, loud) { const d = v.dist(p, this.a.pos); if (d < loud && this.mode !== 'fire') { this.look = yawTo(v.sub(p, this.a.pos)) + (Math.random() - .5) * .35; this.lookT = 2.5 + Math.random() * 2; } }
  // acts: everyone alive; api: {fire(a, dir)}
  tick(dt, acts, api) {
    const { a, W, D } = this, eye = [a.pos[0], a.pos[1] + eyeH(a.s), a.pos[2]]; this.t -= dt; this.lookT = (this.lookT || 0) - dt;
    if (this.t <= 0) { // look around
      this.t = .22 + Math.random() * .1; let top = null, tv = 0;
      for (const b of acts) {
        if (b === a || !b.alive) continue; const p = [b.pos[0], b.pos[1] + eyeH(b.s) * .72, b.pos[2]], d = v.sub(p, eye), L = v.len(d); let s = this.seen.get(b.id) || 0;
        const off = Math.abs(wrap(yawTo(d) - a.yaw)), hot = b.shotT !== undefined && api.now - b.shotT < 1.3; let g = 0;
        // walls, roofs, rocks, trunks and the thick of a tree or bush all hide you completely
        const lf = L < 210 && (off < .95 || L < 7 || this.target === b) && W.clear(eye, p) ? W.leaves(eye, p) : 0, sees = lf > 0; this.vis.set(b.id, sees);
        if (sees && (off < .95 || L < 7)) { g = b.expo * Math.exp(-L / 85) * (1 - .55 * clamp(off / .95)) * 2.3 + (hot ? (b.quiet ? .12 : .75) : 0) + (L < 9 ? .8 : 0); if (b.marked) g += .35; g *= lf; s += g * D.see * this.skill * .15; }
        if (sees) this.lastAt.set(b.id, [b.pos[0], b.pos[1] + lerp(1.25, .25, clamp(b.s / 2)), b.pos[2]]); else s -= this.target === b ? .14 : .09;
        s = clamp(s, 0, 1.6); this.seen.set(b.id, s); const pri = s - L * .003 + (b.marked ? .6 : 0); if (s > 1 && pri > tv && g > 0) { tv = pri; top = b; }
      }
      if (top && this.mode !== 'fire' && !(api.noReload && a.ammo <= 0)) { this.mode = 'fire'; this.target = top; this.aimT = D.react * (.7 + Math.random() * .7) / this.skill + .25; this.miss = 0; }
    }
    a.aim = clamp(a.aim + (this.mode === 'fire' ? dt * 4 : -dt * 3)); a.scoped = this.mode === 'fire'; let want = 0, wish = null;
    if (this.mode === 'fire') {
      const b = this.target, s = b && b.alive ? this.seen.get(b.id) || 0 : 0, sees = !!(b && this.vis.get(b.id)), last = b && this.lastAt.get(b.id);
      if (s < .35 || !last) { // lost you: watch the place it last saw you for a while
        if (b && b.alive && last) { this.mode = 'watch'; this.wait = 4 + Math.random() * 5; this.st = a.st || 1; this.look = yawTo(v.sub(last, eye)); this.lookT = this.wait; } else this.mode = 'move';
        this.goal = null; this.target = null; } else {
        // aims where you are only while it can see you; otherwise at the last place it saw you, without leading
        const chest = sees ? [b.pos[0], b.pos[1] + (api.head ? eyeH(b.s) - .04 : lerp(1.25, .25, clamp(b.s / 2))), b.pos[2]] : last, L = v.dist(chest, eye), ft = L / a.gun.ms, lead = sees ? v.mad(chest, b.vel, ft) : chest.slice(); lead[1] += GRAV / 2 * ft * ft; const d = v.norm(v.sub(lead, eye)), y = yawTo(d), p = Math.asin(clamp(d[1], -1)); const k = 1 - Math.exp(-dt * 7);
        a.yaw += wrap(y - a.yaw) * k; a.pitch += (p - a.pitch) * k; this.aimT -= dt; this.close = L < 2.5 ? (this.close || 0) + dt : 0; if (this.close > .5 && sees) { this.close = 0; api.stab(a); } want = L > 25 ? (a.s > 1.5 ? 2 : 1) : 0;
        if (sees && this.aimT <= 0 && a.cool <= 0 && a.ammo > 0 && Math.abs(wrap(y - a.yaw)) < .02) {
          const e = (D.err[0] + D.err[1] * L * (1 + v.len(b.vel) * .22)) / this.skill * Math.pow(.7, this.miss) * (.55 + .9 * Math.random()), t = Math.random() * 6.283, r = yawR(a.yaw); const dd = v.norm(v.add(d, v.add(v.mul(r, Math.cos(t) * e / L), [0, Math.sin(t) * e / L, 0]))); api.fire(a, dd); this.miss++; this.aimT = a.gun.bolt + .25 + Math.random() * .7; if (this.miss > 2 && Math.random() < .5) { this.mode = 'move'; this.goal = null; }
        }
      }
      if (api.noReload && a.ammo <= 0 && this.mode === 'fire' && b && b.alive) { this.mode = 'move'; this.knife = b; this.goal = null; }
    } else if (this.mode === 'watch') {
      if (api.noReload && a.ammo <= 0) { this.mode = 'move'; this.goal = null; }
      this.wait -= dt; want = this.st; if (this.lookT <= 0) { this.look += (Math.random() - .5) * 1.7; this.lookT = 1.6 + Math.random() * 3.2; } a.yaw += wrap(this.look - a.yaw) * (1 - Math.exp(-dt * 1.7)); a.pitch += (-.02 - a.pitch) * dt * 2; if (this.wait <= 0) { this.mode = 'move'; this.goal = null; }
    } else {
      const kn = api.noReload && a.ammo <= 0 && this.knife && this.knife.alive ? this.knife : null; if (kn) { this.goal = { x: kn.pos[0], z: kn.pos[2], st: 0, q: 0 }; this.run = true; if (v.dist(kn.pos, a.pos) < 2.3) { this.close = (this.close || 0) + dt; if (this.close > .35) { this.close = 0; api.stab(a); } } }
      if (!this.goal) { this.goal = this.pick(); this.stuck = 0; if (!this.goal) { this.goal = { x: a.pos[0] * .5, z: a.pos[2] * .5, st: 2, q: 0 }; } this.run = Math.random() < .25; }
      const g = this.goal, dx = g.x - a.pos[0], dz = g.z - a.pos[2], d = Math.hypot(dx, dz); if (d < .9) { this.mode = 'watch'; this.wait = 7 + Math.random() * 14; this.st = g.st || (Math.random() < .5 ? 1 : 2); this.look = Math.atan2(a.pos[0], a.pos[2]) + (Math.random() - .5) * 2.2; this.lookT = 2; } else {
        let y = yawTo([dx, 0, dz]); if (this.dodge > 0) { this.dodge -= dt; y += 1.35 * this.side; } wish = y; if (this.lookT <= 0) { a.yaw += wrap(y + Math.sin(api.now * .9 + a.id) * .4 - a.yaw) * (1 - Math.exp(-dt * 5)); } else a.yaw += wrap(this.look - a.yaw) * (1 - Math.exp(-dt * 4)); a.pitch += (0 - a.pitch) * dt * 3; want = d < 7 ? 1 : 0;
        this.stuck += dt; if (this.stuck > .8) { if (v.dist(a.pos, this.last) < .5) { this.dodge = .7 + Math.random() * .5; this.side = Math.random() < .5 ? 1 : -1; this.fails = (this.fails || 0) + 1; if (this.fails > 5) { this.goal = null; this.fails = 0; } } else this.fails = 0; this.last = [...a.pos]; this.stuck = 0; }
      }
    }
    if (a.ammo <= 0 && a.reload <= 0 && !api.noReload) { a.reload = a.gun.reload; } a.st = want; a.wish = wish; a.sprint = !!(wish !== null && this.run && want === 0);
    const R = Math.hypot(a.pos[0], a.pos[2]); if (R > ARENA - 3 && this.mode === 'move') this.goal = { x: a.pos[0] * .6, z: a.pos[2] * .6, st: 1 };
  }
}
export const yawR = (y) => [Math.cos(y), 0, -Math.sin(y)];
export { wrap };
