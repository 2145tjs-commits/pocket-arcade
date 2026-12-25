// Scope Wars: one-shot sniper free-for-all where everybody wears a ghillie suit.
/* global M4 */
import { Gfx, loadArt, PRESETS } from './gfx.js';
import { World, MAPS, MAP_IDS, ARENA, SEA_Y } from './world.js';
import { SUITS, suitById, RIFLES, rifleById, SCOPES, scopeOf, RARITY, pose, poseArms, slashAt, hitSniper, eyeH } from './kit.js';
import { GRAV, Brain, NAMES, exposure, wrap, yawR, yawTo } from './bots.js';
import { clamp, lerp, smooth, v } from './geo.js';
import * as snd from './sound.js';
import { drawMap } from './map.js';
import { Peer, Signal, makeCode, cleanCode } from '../nitro-pitch/net.js';

const $ = (id) => document.getElementById(id), KEY = 'scopewars.save', roomId = (c) => 'scopewars-v1-' + c, MAX = 8, TIME = 480, G = GRAV;
const fin = (x, lo, hi, d = 0) => Number.isFinite(x) ? clamp(x, lo, hi) : d;
const cleanName = (s) => { s = String(s ?? '').slice(0, 40); try { if (window.__chat) return window.__chat.cleanName(s).slice(0, 14) || 'Player'; } catch { /* chat is off */ } return s.replace(/[^\w .-]/g, '').trim().slice(0, 14) || 'Player'; };

// ---------- save ----------
const save = { gold: 0, suits: ['ditch', 'haybale'], suit: 'ditch', guns: ['marten'], gun: 'marten', sight: '', kills: 0, deaths: 0, heads: 0, far: 0, streak: 0, wins: 0, feathers: {}, map: 'fernhollow', q: '', sens: 1, scope: 1, fov: 75, vol: .8, hold: true, name: '' };
try { const s = JSON.parse(localStorage.getItem(KEY) || '{}'); for (const k of Object.keys(save)) if (typeof s[k] === typeof save[k] && s[k] !== null && Array.isArray(s[k]) === Array.isArray(save[k])) save[k] = s[k]; } catch { /* no storage */ }
for (const k of ['gold', 'kills', 'deaths', 'heads', 'far', 'streak', 'wins']) save[k] = Math.max(0, Math.round(fin(save[k], 0, 1e9)));
save.suits = [...new Set(['ditch', 'haybale', ...save.suits.filter((i) => SUITS.some((s) => s.id === i))])]; save.guns = [...new Set(['marten', ...save.guns.filter((i) => RIFLES.some((s) => s.id === i))])];
if (!SCOPES.some((s) => s.id === save.sight && save.guns.includes(s.gun))) save.sight = ''; if (!save.suits.includes(save.suit)) save.suit = 'ditch'; if (!save.guns.includes(save.gun)) save.gun = 'marten'; if (!MAPS[save.map]) save.map = 'fernhollow'; if (!PRESETS[save.q]) save.q = window.__touch ? 'low' : 'medium';
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* no storage */ } };
const feathers = (m) => Array.isArray(save.feathers[m]) ? save.feathers[m] : [];
const progress = (u) => u.k.startsWith('f:') ? feathers(u.k.slice(2)).length : save[u.k] || 0;
function unlocks() { let any = false; for (const s of SUITS) if (typeof s.cost === 'object' && !save.suits.includes(s.id) && progress(s.cost) >= s.cost.n) { save.suits.push(s.id); any = true; popup(`New ghillie: ${s.name}`, 'h'); snd.fx('win', { v: .7 }); } if (any) persist(); }

// ---------- state ----------
let gfx, world, S, mapId = '', now = 0, mode = 'menu', view = 'play', acts = [], me = null, bullets = [], bits = [], glows = [], pings = 0, killcam = null, match = null, third = false, preview = null, ripples = [], slowT = 0, frameN = 0;
const cam = { yaw: 0, pitch: 0, ads: 0, zoom: 4, kick: 0, breath: 4, hold: false, sway: [0, 0], bob: 0, land: 0, bolt: 0 }, keys = new Set();
const NET = { role: 'solo', peers: [], host: null, sig: null, code: '', id: 0, sendT: 0, nid: 1 };
const isAuth = () => NET.role !== 'guest';

class Act {
  constructor(id, name, suit, gun, sight, kind) { Object.assign(this, { id, name, kind, pos: [0, 30, 0], vel: [0, 0, 0], yaw: 0, pitch: 0, s: 0, st: 0, ph: 0, mv: 0, aim: 0, kick: 0, alive: false, respawn: 0, kills: 0, deaths: 0, streak: 0, best: 0, cool: 0, reload: 0, cloak: 0, safe: 0, vy: 0, ground: true, bones: new Float32Array(176), j: null, jt: -1, expo: 1, blend: 0, hist: [], blade: false, slash: 0, kcool: 0 }); this.kit(suit, gun, sight); }
  kit(suit, gun, sight) { this.suit = suitById(suit); this.gun = rifleById(gun); this.sight = scopeOf(sight, gun); this.quiet = !!this.gun.quiet; this.ammo = this.gun.mag; this.avg = this.suit.pal.reduce((a, c) => v.add(a, v.mul(c, .2)), [0, 0, 0]); }
  joints() { if (this.jt !== now) { this.jt = now; this.j = pose({ pos: this.pos, yaw: this.yaw, pitch: this.pitch, s: this.s, ph: this.ph, mv: this.mv, aim: this.aim, kick: this.kick, blade: this.blade || this.slash > 0, sl: this.slash > 0 ? 1 - this.slash / SLASH : 0 }, (x, z) => world.height(x, z), this.bones); } return this.j; }
  spawn(x, z) { this.pos = [x, world.height(x, z), z]; this.pos[1] = world.collide(this.pos, .35, 1.7); this.vel = [0, 0, 0]; this.vy = 0; this.alive = true; this.ammo = this.gun.mag; this.cool = this.reload = 0; this.safe = 1.6; this.s = this.st = 0; this.cloak = 0; this.slash = this.kcool = 0; this.blade = false; this.streak = 0; this.shotT = this.loudT = undefined; this.yaw = Math.atan2(x, z); this.pitch = 0; this.hist = []; if (this.brain) this.brain.reset(); }
}
function match01(suitAvg, g) { return clamp(1 - Math.max(0, v.dist(suitAvg, g) - .09) / .36); }
function blendOf(a) { const g = world.groundColor(a.pos[0], a.pos[2]), c = world.cover(a.pos[0], a.pos[2]); return match01(a.avg, c > .4 ? v.lerp(g, world.def.pal, .7) : g); }

// ---------- shared movement ----------
function move(a, dt, wish, jump) { // wish: [x,z] world velocity
  const W = world, st = a.st; a.s += clamp(st - a.s, -dt * 3.4, dt * 3.4); const tall = a.s > 1.4 ? .55 : a.s > .4 ? 1.15 : 1.75, r = a.s > 1.4 ? .42 : .32;
  const wet = SEA_Y - W.height(a.pos[0], a.pos[2]); if (wet > .15 && a.st === 2) a.st = 1; const slow = wet > .1 ? clamp(1 - wet * .7, .3) : 1, k = 1 - Math.exp(-dt * (a.ground ? 11 : 1.6));
  a.vel[0] += (wish[0] * slow - a.vel[0]) * k; a.vel[2] += (wish[1] * slow - a.vel[2]) * k; if (jump && a.ground && a.s < .5) { a.vy = 4.7; a.ground = false; }
  const px = a.pos[0], pz = a.pos[2], n = Math.max(1, Math.ceil(Math.hypot(a.vel[0], a.vel[2]) * dt / .15)); let g = a.pos[1];
  for (let i = 0; i < n; i++) { a.pos[0] += a.vel[0] * dt / n; a.pos[2] += a.vel[2] * dt / n; const R = Math.hypot(a.pos[0], a.pos[2]); if (R > ARENA) { a.pos[0] *= ARENA / R; a.pos[2] *= ARENA / R; } if (SEA_Y - W.height(a.pos[0], a.pos[2]) > 1.05) { a.pos[0] = px; a.pos[2] = pz; } g = W.collide(a.pos, r, tall); }
  if (a.ground && a.pos[1] - g > .75) a.ground = false; if (a.ground) { a.pos[1] += (g - a.pos[1]) * (1 - Math.exp(-dt * 18)); a.vy = 0; } else { a.vy -= 13 * dt; a.pos[1] += a.vy * dt; if (a.pos[1] <= g) { a.pos[1] = g; a.ground = true; a.landed = -a.vy; a.vy = 0; } }
  const sp = Math.hypot(a.pos[0] - px, a.pos[2] - pz) / Math.max(dt, 1e-4); a.vel[1] = a.vy; anim(a, dt, sp);
}
function anim(a, dt, sp) { a.slash = Math.max(0, a.slash - dt); a.kcool = Math.max(0, a.kcool - dt); const full = a.s > 1.4 ? .95 : a.s > .4 ? 2.1 : 4.2; a.mv += (clamp(sp / full, 0, 1.4) - a.mv) * (1 - Math.exp(-dt * 9)); const o = a.ph; a.ph += sp * dt * (a.s > 1.4 ? 3.6 : a.s > .4 ? 2.6 : 1.9); a.kick = Math.max(0, a.kick - dt * 5); if (sp > .4 && a.ground && Math.floor(o / Math.PI) !== Math.floor(a.ph / Math.PI)) footstep(a); }
function footstep(a) { const p = eyePos(), d = a === me ? 0 : v.dist(a.pos, p), loud = a.s > 1.4 ? .25 : a.s > .4 ? .4 : a.sprint ? 1.6 : 1; if (a.cloak > 0 || d > 34) return; snd.step((a === me ? .7 : 1.7) * loud * clamp(1 - d / 34), world.splatAt(a.pos[0], a.pos[2])[1] > .5 || a.pos[1] > world.height(a.pos[0], a.pos[2]) + .1, a === me ? 0 : panOf(a.pos)); const y = world.height(a.pos[0], a.pos[2]); if (y < SEA_Y - .05) ripples.push([a.pos[0], a.pos[2], now, .8]); }
const eyePos = () => camPos;
const panOf = (p) => { const d = v.sub(p, camPos), L = Math.hypot(d[0], d[2]) || 1, r = yawR(cam.yaw); return (d[0] * r[0] + d[2] * r[2]) / L; };

// ---------- shooting ----------
function shootFrom(a, dir, o) {
  a.shotT = now; if (!a.quiet) { a.loudT = now; a.loudP = [...a.pos]; } a.kick = 1; a.ammo--; a.cool = a.gun.bolt; const start = o || [a.pos[0], a.pos[1] + eyeH(a.s), a.pos[2]]; addBullet(a, start, dir); if (a.cloak > 0) a.cloak = Math.min(a.cloak, .4);
  if (isAuth()) for (const b of acts) if (b.brain && b !== a && b.alive) b.brain.hear(a.pos, a.quiet ? 28 : 190);
}
function addBullet(a, o, dir) {
  const own = a === me, d = v.dist(o, camPos); snd.shot(d, own ? 0 : panOf(a.pos), a.quiet, own); const V = v.mul(dir, a.gun.ms);
  let vis = [...o]; const j = a.joints(), m = own && !third ? v.add(o, v.add(v.mul(yawR(a.yaw), .09), [0, -.09, 0])) : j.muzzle(gfx.rifles[a.gun.id].muzzle); vis = own && cam.ads > .8 ? v.add(o, [0, -.05, 0]) : v.mad(m, dir, own && !third ? 1.1 : 0);
  bullets.push({ p: [...o], v: V, a, t: 0, vis, path: [vis], near: own }); if (!a.quiet && !(own && cam.ads > .5)) { glows.push({ p: vis, t: .06, r: .55, c: [1, .72, .32] }); for (let i = 0; i < 5; i++) bits.push({ p: [...vis], v: v.add(v.mul(dir, 2 + Math.random() * 3), [Math.random() - .5, .4 + Math.random() * .5, Math.random() - .5]), t: .7 + Math.random() * .5, k: 2, s: .14 + i * .05, c: [.75, .74, .7], g: -.3 }); }
}
function stepBullets(dt) {
  for (const b of bullets) {
    const n = Math.max(1, Math.ceil(dt / .012)), h = dt / n; for (let i = 0; i < n && !b.end; i++) {
      const v0 = b.v, d = v.norm(v0), L = v.len(v0) * h; b.t += h; const hitW = world.ray(b.p, d, L); let far = hitW ? hitW.t : L, who = null, res = null;
      if (b.a.alive || b.t < 3) for (const a of acts) { if (a === b.a || !a.alive) continue; const q = v.sub([a.pos[0], a.pos[1] + .8, a.pos[2]], b.p), k = clamp(v.dot(q, d), 0, far); if (v.len(v.sub(q, v.mul(d, k))) > 2.6) continue; const r = hitSniper(a.joints(), b.p, d, far); if (r) { far = r.t; who = a; res = r; } }
      if (!b.near) { const q = v.sub(camPos, b.p), k = clamp(v.dot(q, d), 0, L), m = v.len(v.sub(q, v.mul(d, k))); if (m < 5 && b.a !== me) { b.near = true; snd.crack(panOf(b.p)); } }
      const e = v.mad(b.p, d, far); b.dist = (b.dist || 0) + far;
      if (who) { b.end = e; hitSomeone(b.a, who, res.head, b.dist, e); } else if (hitW) { impact(e, hitW); if (b.a.gun.pierce && hitW.kind === 'wood' && (b.pier = (b.pier || 0) + 1) <= b.a.gun.pierce) { b.p = v.mad(e, d, .04); b.v = [v0[0], v0[1] - G * h, v0[2]]; continue; } b.end = e; if (b.a === me && me.gun.mark) for (const a of acts) if (a !== me && a.alive && v.dist(a.pos, e) < me.gun.mark) a.mark = 4; } else if (e[1] < SEA_Y && world.lake && b.p[1] >= SEA_Y) { ripples.push([e[0], e[2], now, 1.6]); for (let q = 0; q < 8; q++) bits.push({ p: [e[0], SEA_Y, e[2]], v: [(Math.random() - .5) * 1.4, 2 + Math.random() * 3, (Math.random() - .5) * 1.4], t: .7, k: 2, s: .07, c: [.85, .9, .95], g: 9 }); snd.fx('splash', { v: clamp(1 - v.dist(e, camPos) / 60) * .5 }); }
      b.p = e; b.v = [v0[0], v0[1] - G * h, v0[2]]; if (b.t > 2.2 || Math.hypot(e[0], e[2]) > 315) b.end = b.end || e;
    }
    b.path.push(b.end || [...b.p]);
  }
  bullets = bullets.filter((b) => { if (b.end) { trails.push({ path: b.path, t: .9, own: b.a === me }); return false; } return true; });
}
let trails = [];
function impact(p, h) { const c = h.kind === 'rock' ? [.6, .58, .54] : h.kind === 'wood' ? [.55, .42, .28] : world.groundColor(p[0], p[2]), n = h.n || [0, 1, 0]; for (let i = 0; i < 9; i++) bits.push({ p: v.mad(p, n, .04), v: v.add(v.mul(n, 1 + Math.random() * 3), [(Math.random() - .5) * 2.4, Math.random() * 1.5, (Math.random() - .5) * 2.4]), t: .5 + Math.random() * .5, k: i < 4 ? 2 : 0, s: i < 4 ? .12 : .025, c, g: i < 4 ? 1 : 9 }); snd.thud(v.dist(p, camPos), panOf(p)); }
function hitSomeone(killer, victim, head, dist, at) { // only the shooter's own computer decides (the host for bots), then the host checks it
  if (victim.safe > 0) return; const mine = killer === me || (isAuth() && killer.kind === 'bot'); if (!mine) return; if (isAuth()) kill(victim, killer, head, dist, 'shot'); else NET.host.send({ t: 'hit', v: victim.id, h: head ? 1 : 0, d: Math.round(dist), p: at.map((x) => +x.toFixed(2)) });
}
const SLASH = .46;
function slash(a) { if (!a.alive || a.kcool > 0) return; a.slash = SLASH; a.kcool = .62; a.slashHit = false; a.reload = 0; const d = a === me ? 0 : v.dist(a.pos, camPos); if (d < 25) snd.fx('swing', { v: .9 * (1 - d / 25), pan: a === me ? 0 : panOf(a.pos) }); if (a === me) { const f = [-Math.sin(a.yaw), -Math.cos(a.yaw)], k = a.s > 1.4 ? 1.5 : 5.5; a.vel[0] += f[0] * k; a.vel[2] += f[1] * k; cam.aimOn = false; } }
// while the blade is moving, anyone close in front of you gets hit
function slashHits(a) {
  const k = 1 - a.slash / SLASH; if (a.slash <= 0 || a.slashHit || k < .12 || k > .62) return; const o = [a.pos[0], a.pos[1] + eyeH(a.s) * .85, a.pos[2]], d = [-Math.sin(a.yaw) * Math.cos(a.pitch), Math.sin(a.pitch), -Math.cos(a.yaw) * Math.cos(a.pitch)];
  for (const b of acts) { if (b === a || !b.alive || b.safe > 0) continue; const j = b.joints(); let L = 9, q = null; for (const p of [j.head, j.neck, j.waist, j.pel]) { const e = v.sub(p, o), l = v.len(e); if (l < L) { L = l; q = e; } } const flat = Math.hypot(q[0], q[2]) || 1; if (L > 3 || (L > .9 && (q[0] * -Math.sin(a.yaw) + q[2] * -Math.cos(a.yaw)) / flat < .5) || !world.clear(o, v.add(o, v.mul(q, .8)))) continue; a.slashHit = true; snd.fx('punch', { v: .8 }); if (isAuth()) kill(b, a, false, L, 'knife'); else NET.host.send({ t: 'knife', v: b.id }); return; }
  if (k > .3) { const h = world.ray([a.pos[0], a.pos[1] + eyeH(a.s), a.pos[2]], d, 1.7); if (h) { a.slashHit = true; impact(v.mad([a.pos[0], a.pos[1] + eyeH(a.s), a.pos[2]], d, h.t), h); } }
}
function hold(blade) { if (!me.alive || me.blade === blade) return; me.blade = blade; me.reload = 0; cam.aimOn = false; cam.raise = 0; snd.fx(blade ? 'whoosh' : 'card', { v: .5, dur: .15 }); }

// ---------- rules (host or solo) ----------
function kill(vic, by, head, dist, how) {
  if (!vic.alive || !match || match.over) return; const e = { v: vic.id, k: by.id, h: head ? 1 : 0, d: Math.round(dist), w: how === 'knife' ? 1 : 0 }; broadcast({ t: 'k', ...e }); onKill(e);
  if (match.goal && by.kills >= match.goal) endMatch();
}
function onKill(e) {
  const vic = byId(e.v), by = byId(e.k); if (!vic || !by) return; vic.alive = false; vic.respawn = 3.6; vic.deaths++; by.kills++; by.streak++; by.best = Math.max(by.best, by.streak); const lost = vic.streak; vic.streak = 0; burst(vic);
  feed(`${esc(by.name)} ${e.w ? 'knifed' : e.h ? 'headshot' : 'got'} ${esc(vic.name)}${e.w ? '' : ` · ${e.d} m`}`, by === me || vic === me);
  if (by === me) {
    const gn = me.gun; let g = 25 + Math.floor(e.d / 4 * (gn.far && e.d > 100 ? gn.far : 1)) + (e.h ? 15 : 0); if (gn.loot && !e.w) { g = Math.round(g * gn.loot); me.ammo = gn.mag; me.reload = 0; } const parts = [`${e.d} m`]; if (e.h) parts.push('headshot'); if (e.w) { g += 35; parts[0] = 'knife'; } const st = me.streak, bon = { 3: 25, 5: 60, 8: 120, 10: 200 }[st]; if (me.golden) g *= 2;
    popup(e.w ? 'Got them up close' : e.h ? 'Headshot' : 'Got them', 'h'); popup(`+${g} gold · ${parts.join(' · ')}`, 'g'); if (bon) { g += bon; popup(`${st} in a row, +${bon} gold`, 'g'); } if (lost >= 3) { g += 30; popup(`Ended a ${lost} streak, +30 gold`, 'g'); }
    save.gold += g; match.earned += g; save.kills++; if (e.h) save.heads++; if (!e.w) save.far = Math.max(save.far, e.d); save.streak = Math.max(save.streak, st); const rw = { 3: 'spot', 5: 'ghost', 8: 'gold' }[st]; if (rw) { me.reward = rw; tip({ spot: 'Spotter ready: G marks everyone for 6 seconds', ghost: 'Ghost ready: G fades you out for 12 seconds', gold: 'Golden rounds ready: G doubles your gold until you drop' }[rw], 5); snd.fx('powerup', { v: .6 }); }
    const el = $('hit'); el.className = ''; void el.offsetWidth; el.className = 'on' + (e.h ? ' head' : ''); snd.fx('chime', { v: .55, notes: e.h ? [880, 1319, 1760] : [784, 1175], gap: .06 }); persist(); unlocks();
  }
  if (vic === me) { save.deaths++; persist(); me.reward = null; me.golden = false; cam.ads = 0; cam.aimOn = false; killcam = { by, t: 0, p: [...camPos], yaw: cam.yaw, pitch: cam.pitch }; $('deadBy').textContent = by.name; $('deadD').textContent = `${e.w ? 'with a knife' : `${e.d} m away${e.h ? ', headshot' : ''}`} · wearing ${by.suit.name}`; snd.fx('thud', { v: 1 }); }
}
function burst(a) { const c = v.add(a.pos, [0, a.s > 1.4 ? .3 : .9, 0]); for (let i = 0; i < 80; i++) { const d = [Math.random() - .5, Math.random() * .9, Math.random() - .5]; bits.push({ p: v.add(c, [d[0] * .7, (Math.random() - .5) * (a.s > 1.4 ? .3 : 1.5), d[2] * .7]), v: v.mul(d, 2 + Math.random() * 3), t: 1.6 + Math.random() * 1.8, k: 0, s: .035 + Math.random() * .05, c: a.suit.pal[Math.random() * 5 | 0], g: 2.2, spin: Math.random() * 9 }); } for (let i = 0; i < 6; i++) bits.push({ p: [...c], v: [(Math.random() - .5) * 3, Math.random() * 1.5, (Math.random() - .5) * 3], t: .5, k: 2, s: .13, c: v.mul(a.avg, 1.1), g: -.1 }); }
const byId = (id) => acts.find((a) => a.id === id);
function bestSpawn(who) { let b = null, bs = -1e9; const live = acts.filter((a) => a.alive && a !== who); for (let i = 0; i < 7; i++) { const s = world.spawns[Math.random() * world.spawns.length | 0], p = [s[0], world.height(s[0], s[1]) + 1.2, s[1]]; let q = Math.random() * 18; for (const a of live) { const d = Math.hypot(a.pos[0] - s[0], a.pos[2] - s[1]); q -= Math.max(0, 75 - d) * .7; if (d < 110 && q > bs - 30 && world.clear(p, [a.pos[0], a.pos[1] + 1, a.pos[2]])) q -= 26; } if (q > bs) { bs = q; b = s; } } return b; }
function doSpawn(a) { const s = bestSpawn(a); a.spawn(s[0], s[1]); if (a.kind === 'bot' && Math.random() < .3) a.st = 1; broadcast({ t: 'sp', id: a.id, x: s[0], z: s[1] }); if (a === me) onMySpawn(); }
function onMySpawn() { killcam = null; cam.yaw = me.yaw; cam.pitch = 0; cam.ads = 0; cam.aimOn = false; cam.raise = 1; me.golden = false; me.reward = null; if (me.next) { me.kit(...me.next); me.next = null; } const L = world; tip(match.tipped ? '' : `${L.def.name}: you're in ${me.suit.name}. Get low, stay still, and match the ground.`, 6); match.tipped = true; }
function endMatch() { if (match.over) return; broadcast({ t: 'end' }); finish(); }
function finish() {
  match.over = true; preview = null; $('menu').hidden = true; const r = ranked(), won = r[0] === me; if (won) { save.wins++; save.gold += 100; match.earned += 100; } persist(); unlock(); $('hud').hidden = true; $('scope').hidden = true; $('board').hidden = true; $('pause').hidden = true; $('end').hidden = false; mode = 'end';
  $('endT').textContent = won ? 'Top of the hill' : `${r[0].name} takes it`; $('endS').textContent = `You came ${ordinal(r.indexOf(me) + 1)} and earned ${match.earned} gold${won ? ', including 100 for the win' : ''}.`; table($('endL'), r); $('again').textContent = NET.role === 'guest' ? 'Wait for the host' : 'Hunt again'; $('again').disabled = NET.role === 'guest'; snd.fx(won ? 'bigwin' : 'lose', { v: .6 });
}
const ordinal = (n) => n + (['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th'), ranked = () => [...acts].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function table(el, r) { el.innerHTML = '<tr><th></th><th>Sniper</th><th>Out</th><th>Deaths</th><th>Best streak</th></tr>' + r.map((a, i) => `<tr class="${a === me ? 'me' : ''}"><td>${i + 1}</td><td>${esc(a.name)} <small>${esc(a.suit.name)}</small></td><td>${a.kills}</td><td>${a.deaths}</td><td>${a.best}</td></tr>`).join(''); }

// ---------- starting matches ----------
const tick0 = () => new Promise((r) => setTimeout(r, 30));
async function loadMap(id) { if (mapId === id) return; $('load').classList.remove('out'); $('loadT').textContent = `Hiking out to ${MAPS[id].name}…`; await tick0(); await tick0(); mapId = id; world = new World(id); gfx.setWorld(world); quality(); bullets = []; trails = []; bits = []; glows = []; ripples = []; frameN = 0; }
function quality() { S = { ...PRESETS[save.q], cover: world.def.clouds, fog: world.def.fog || 1, exposure: world.def.exposure || 1.4, dyn: 1 }; gfx.compileAll(S); }
const loaded = () => $('load').classList.add('out');
let botSeq = 0; const pickBotSuit = () => { const good = SUITS.filter((s) => s.rar !== 'secret'); let b = good[Math.random() * good.length | 0]; for (let i = 0; i < 3; i++) { const c = good[Math.random() * good.length | 0]; if (v.dist(avgOf(c), world.def.pal) < v.dist(avgOf(b), world.def.pal)) b = c; } return b.id; };
const avgOf = (s) => s.pal.reduce((a, c) => v.add(a, v.mul(c, .2)), [0, 0, 0]);
function addBot() { const used = new Set(acts.map((a) => a.name)), n = NAMES.filter((x) => !used.has(x)), a = new Act(100 + botSeq++, n[Math.random() * n.length | 0] || 'Bot', pickBotSuit(), RIFLES[Math.random() * RIFLES.length | 0].id, '', 'bot'); a.brain = new Brain(a, world, match.diff); acts.push(a); return a; }
const info = (a) => [a.id, a.name, a.suit.id, a.gun.id, a.kind === 'bot' ? 1 : 0, a.kills, a.deaths, a.best, a.sight.id];
async function startMatch(o) { // solo or host
  await loadMap(o.map); acts = []; match = { map: o.map, goal: o.goal, diff: o.diff, bots: o.bots, t: TIME, over: false, earned: 0 }; me = new Act(0, myName(), save.suit, save.gun, save.sight, 'me'); acts.push(me);
  for (const p of NET.peers) if (p.ok) { const a = new Act(p.id, p.name, p.suit, p.gun, p.sight, 'net'); acts.push(a); } fillBots(); for (const p of NET.peers) if (p.ok) sendStart(p); begin(); for (const a of acts) doSpawn(a);
}
function fillBots() { const want = Math.max(0, match.bots - acts.filter((a) => a.kind === 'net').length); let have = acts.filter((a) => a.kind === 'bot'); while (have.length < want) { have.push(addBot()); } while (have.length > want) { const b = have.pop(); acts = acts.filter((a) => a !== b); broadcast({ t: 'l', id: b.id }); } }
const sendStart = (p) => p.peer.send({ t: 'start', id: p.id, map: match.map, goal: match.goal, tm: Math.round(match.t), a: acts.map(info), s: acts.filter((a) => a.alive).map((a) => [a.id, +a.pos[0].toFixed(2), +a.pos[2].toFixed(2)]) });
function begin() { bullets = []; trails = []; bits = []; glows = []; pings = 0; mode = 'play'; third = false; bigMap = false; preview = null; $('menu').hidden = true; $('end').hidden = true; $('pause').hidden = true; $('hud').hidden = false; $('arcadeLink').hidden = true; $('feed').textContent = ''; $('pops').textContent = ''; loaded(); lock(); }
async function toMenu() { leaveNet(); mode = 'menu'; match = null; me = null; acts = []; unlock(); $('hud').hidden = $('end').hidden = $('pause').hidden = $('scope').hidden = $('board').hidden = true; $('menu').hidden = false; $('arcadeLink').hidden = false; await loadMap(save.map); stage(); tab('play'); loaded(); }

// ---------- menu scene ----------
function stage() { // stand the player's sniper somewhere with a view
  let best = null, bs = -1; for (const s of world.spawns.slice(0, 14)) for (let i = 0; i < 10; i++) { const y = i * .628, o = [s[0], world.height(s[0], s[1]) + 1.7, s[1]], d = [-Math.sin(y), .0, -Math.cos(y)], h = world.ray(o, d, 160), c = world.ray(o, v.mul(d, -1), 6); const sun = world.def.sun, side = d[0] * .6 + d[2] * .8; const q = (h ? h.t : 160) - (c ? 200 : 0) - side * 50; if (q > bs) { bs = q; best = [s, y]; } }
  const a = new Act(-1, '', save.suit, save.gun, save.sight, 'show'); a.spawn(...best[0]); a.alive = true; preview = { a, yaw: best[1], t: 0, spin: 0, z: 0 }; a.yaw = best[1] + Math.PI - .5; a.aim = 0;
}
function tab(t) { view = t; for (const b of $('tabs').children) b.classList.toggle('on', b.dataset.t === t); for (const id of ['play', 'lobby', 'suits', 'guns', 'opts']) $('t-' + id).hidden = id !== t; $('menu').classList.toggle('see', t === 'suits' || t === 'guns'); $('menu').hidden = false; if (t === 'suits') drawSuits(); if (t === 'guns') drawGuns(); if (t === 'play') drawMaps(); if (t === 'opts') fillOpts(); $('gold').textContent = save.gold.toLocaleString(); }
function drawMaps() { $('maps').textContent = ''; for (const id of MAP_IDS) { const M = MAPS[id], b = document.createElement('button'); b.className = 'map' + (save.map === id ? ' on' : ''); b.innerHTML = `<i style="background-image:url(maps/${id}.jpg)"></i><span><b>${M.name}<small>${feathers(id).length}/10<u> feathers</u></small></b>${M.blurb}</span>`; b.onclick = () => pickMap(id); b.dataset.id = id; $('maps').append(b); } }
async function pickMap(id) { if (busy) return; save.map = id; persist(); busy = true; const L = $('maps').scrollLeft; drawMaps(); $('maps').scrollLeft = L; snd.wake(); snd.fx('click', { v: .6 }); await loadMap(id); stage(); loaded(); busy = false; if (NET.role === 'host') lobbyChanged(); }
let busy = false, picked = save.suit;
const swatch = (s, c) => { const x = c.getContext('2d'), n = c.width = c.height = 96, h = (k) => { const t = Math.sin(k * 127.1 + s.name.length * 311.7) * 43758.5453; return t - Math.floor(t); }, css = (q, m) => `rgb(${q.map((z) => clamp(z * m) * 255 | 0).join(',')})`; x.fillStyle = css(s.pal[0], .32); x.fillRect(0, 0, n, n); for (let i = 0; i < 330; i++) { const py = -14 + i / 330 * n * 1.15, px = h(i) * n * 1.1 - 5, L = (s.len * 95 + 8) * (.6 + h(i + .3) * .8), w = Math.max(1.5, s.wid * 190), sw = (h(i + .7) - .5) * L * (.5 + s.curl), up = s.g > .1 ? -1 : 1, pal = s.pal[h(i + .9) * 5 | 0]; x.fillStyle = x.strokeStyle = css(pal, .62 + .55 * h(i + .5)); x.beginPath(); if (s.sh === 1) { x.ellipse(px, py, w * 1.1, L * .45, sw * .05, 0, 7); x.fill(); } else { x.lineWidth = s.sh === 2 ? Math.max(1.2, w * .8) : w; x.moveTo(px, py); x.quadraticCurveTo(px + sw * .2, py + L * .5 * up, px + sw, py + L * up); x.stroke(); } } };
function drawSuits() {
  if (!$('suits').childElementCount) for (const s of SUITS) { const b = document.createElement('button'), c = document.createElement('canvas'); b.className = 'suit'; b.dataset.id = s.id; b.style.setProperty('--r', RARITY[s.rar].c); const l = document.createElement('span'); l.textContent = s.name; b.append(c, l, document.createElement('em')); swatch(s, c); b.onclick = () => { picked = s.id; if (save.suits.includes(s.id)) wear(s.id); drawSuits(); snd.wake(); snd.fx('card', { v: .6 }); }; $('suits').append(b); }
  for (const b of $('suits').children) { const s = suitById(b.dataset.id), own = save.suits.includes(s.id), em = b.querySelector('em'); b.className = 'suit' + (own ? '' : ' no') + (picked === s.id ? ' on' : '') + (save.suit === s.id ? ' worn' : ''); em.textContent = save.suit === s.id ? 'Worn' : own ? '' : typeof s.cost === 'object' ? 'Earn' : s.cost; em.hidden = own && save.suit !== s.id; }
  const s = suitById(picked), own = save.suits.includes(s.id), I = $('suitInfo'); I.style.setProperty('--r', RARITY[s.rar].c); const av = avgOf(s), fit = MAP_IDS.map((m) => [m, match01(av, MAPS[m].pal)]).sort((a, b) => b[1] - a[1]).slice(0, 4), bl = fit.map(([m, q]) => `<button data-m="${m}" title="Hunt in ${MAPS[m].name} next">${MAPS[m].name}<div class="bar"><i style="width:${Math.round(q * 100)}%"></i></div></button>`).join('');
  I.innerHTML = `<h2>${s.name}</h2><span class="rar">${RARITY[s.rar].n} · ${save.suits.length}/${SUITS.length} collected</span><p>${esc(s.d)}</p><div class="blend">${bl}</div>`; for (const b of I.querySelectorAll('[data-m]')) { b.disabled = !!match; b.classList.toggle('on', save.map === b.dataset.m); b.onclick = () => pickMap(b.dataset.m).then(() => { if (preview) preview.a.kit(picked, save.gun, save.sight); drawSuits(); }); }
  if (!own) { if (typeof s.cost === 'object') { const p = document.createElement('p'); p.textContent = `${s.cost.t} (${Math.min(progress(s.cost), s.cost.n)}/${s.cost.n})`; I.append(p); } else { const b = document.createElement('button'); b.className = 'big'; const short = s.cost - save.gold; b.textContent = short > 0 ? `${s.cost} gold · ${short} more to go` : `Buy for ${s.cost} gold`; b.disabled = short > 0; b.onclick = () => { save.gold -= s.cost; save.suits.push(s.id); wear(s.id); snd.fx('win', { v: .6 }); persist(); $('gold').textContent = save.gold.toLocaleString(); drawSuits(); }; I.append(b); } }
  if (preview) { preview.a.suit = s; }
}
function wear(id) { save.suit = id; persist(); loadout(); }
function loadout() { if (match && me) { if (me.alive) me.next = [save.suit, save.gun, save.sight]; else me.kit(save.suit, save.gun, save.sight); $('pNote').textContent = me.alive ? 'You will change when you next respawn.' : ''; if (NET.role === 'guest') NET.host.send({ t: 'kit', s: save.suit, g: save.gun, x: save.sight }); else broadcast({ t: 'kit', id: 0, s: save.suit, g: save.gun, x: save.sight }); } else if (NET.role === 'guest' && NET.host) NET.host.send({ t: 'kit', s: save.suit, g: save.gun, x: save.sight }); }
let kind = 'gun';
function drawGuns() {
  const T = $('guns'), top = T.parentElement.scrollTop; T.textContent = ''; const bar = (x) => `<div class="bar"><i style="width:${Math.round(clamp(x, .04) * 100)}%"></i></div>`, G_ = kind === 'gun', list = G_ ? RIFLES : SCOPES, cur = G_ ? save.gun : scopeOf(save.sight, save.gun).id; for (const b of document.querySelectorAll('.pick button')) b.classList.toggle('on', b.dataset.k === kind);
  const use = (r) => { if (G_) { save.gun = r.id; save.sight = ''; } else save.sight = r.id; persist(); loadout(); if (preview) preview.a.kit(save.suit, save.gun, save.sight); drawGuns(); snd.bolt(); };
  for (const r of list) {
    const own = save.guns.includes(G_ ? r.id : r.gun), on = cur === r.id, d = document.createElement('div'); d.className = 'gun' + (on ? ' on' : '');
    d.innerHTML = `<h2>${r.name}</h2><span class="sp">${r.sp}</span><p>${r.d}${G_ ? ` Comes with the ${scopeOf('', r.id).name} scope (${scopeOf('', r.id).sp.toLowerCase()}).` : ''}</p>` + (G_ ? `<dl><dt>Bullet speed</dt><dd>${bar((r.ms - 270) / 490)}</dd><dt>Drop at 150 m</dt><dd>${(G / 2 * (150 / r.ms) ** 2).toFixed(1)} m</dd><dt>Fire rate</dt><dd>${bar(1.15 - r.bolt / 2)}</dd><dt>Steadiness</dt><dd>${bar(1.75 - r.sway)}</dd><dt>Magazine</dt><dd>${r.mag} rounds</dd></dl>` : `<dl><dt>Zoom</dt><dd>${r.zoom[0]}× to ${r.zoom[1]}×</dd><dt>Speed</dt><dd>${bar(1.1 - r.ads * 2.6)}</dd></dl>`); const b = document.createElement('button');
    if (own) { b.textContent = on ? 'Equipped' : 'Equip'; b.disabled = on; b.onclick = () => use(r); } else if (!G_) { b.textContent = `Comes with the ${rifleById(r.gun).name}`; b.disabled = true; } else { const sh = r.cost - save.gold; b.className = 'big'; b.textContent = sh > 0 ? `${r.cost} gold · ${sh} more to go` : `Buy for ${r.cost} gold`; b.disabled = sh > 0; b.onclick = () => { save.gold -= r.cost; save.guns.push(r.id); $('gold').textContent = save.gold.toLocaleString(); use(r); }; } d.append(b); T.append(d);
  } T.parentElement.scrollTop = top;
}
document.querySelector('.pick').onclick = (e) => { if (e.target.dataset.k) { kind = e.target.dataset.k; $('t-guns').scrollTop = 0; drawGuns(); } };
function fillOpts() { $('oName').value = save.name; $('oQ').value = save.q; $('oSens').value = save.sens; $('oScope').value = save.scope; $('oFov').value = save.fov; $('oVol').value = save.vol; $('oHold').checked = save.hold; }
const myName = () => cleanName(save.name || 'Player');

// ---------- small HUD helpers ----------
let tipT = 0; const tip = (t, s = 3) => { $('tip').textContent = t; tipT = t ? s : 0; };
function popup(t, c) { const d = document.createElement('div'); d.className = c; d.textContent = t; $('pops').append(d); setTimeout(() => d.remove(), 2400); while ($('pops').childElementCount > 5) $('pops').firstChild.remove(); }
function feed(h, mine) { const d = document.createElement('div'); d.innerHTML = h; if (mine) d.className = 'me'; $('feed').append(d); setTimeout(() => d.remove(), 6000); while ($('feed').childElementCount > 5) $('feed').firstChild.remove(); }

// ---------- input ----------
const cv = $('view'), locked = () => document.pointerLockElement === cv || window.__touch || freeLook; let freeLook = false, ignore = 0;
function lock() { if (window.__touch) return; snd.wake(); try { const p = cv.requestPointerLock(); if (p && p.catch) p.catch(() => { freeLook = true; }); } catch { freeLook = true; } }
function unlock() { freeLook = false; keys.clear(); if (document.pointerLockElement) document.exitPointerLock(); }
document.addEventListener('pointerlockchange', () => { ignore = 2; if (document.pointerLockElement !== cv && mode === 'play' && !window.__touch && !typing()) pauseOn(); });
const typing = () => { const e = document.activeElement; return !!e && (e.tagName === 'INPUT' || e.tagName === 'TEXTAREA' || e.isContentEditable || (e.shadowRoot && e.shadowRoot.activeElement)); };
function pauseOn() { if (mode !== 'play') return; mode = 'pause'; keys.clear(); cam.aimOn = false; cam.fire = false; $('pause').hidden = false; $('pNote').textContent = NET.role === 'solo' ? '' : 'The hunt goes on while you are here.'; $('pauseT').textContent = NET.role === 'solo' ? 'Paused' : 'Menu'; freeLook = false; if (document.pointerLockElement) document.exitPointerLock(); }
function resume() { $('hud').hidden = !match || match.over; $('pause').hidden = true; $('menu').hidden = true; $('arcadeLink').hidden = true; preview = null; mode = match && !match.over ? 'play' : mode; lock(); }
addEventListener('mousemove', (e) => {
  if (mode !== 'play' || !locked() || !me) return; if (ignore > 0) { ignore--; return; } let dx = e.movementX || 0, dy = e.movementY || 0; if (Math.abs(dx) > 400 || Math.abs(dy) > 400) return; if (!me.alive) return;
  const k = .0021 * save.sens * (cam.ads > .5 ? save.scope / cam.zoom * 1.15 : 1); cam.yaw = wrap(cam.yaw - dx * k); cam.pitch = clamp(cam.pitch - dy * k, -1.45, 1.45);
});
cv.addEventListener('mousedown', (e) => { snd.wake(); if (mode !== 'play') return; if (!locked()) { lock(); return; } if (e.button === 0) cam.fire = true; if (e.button === 2) cam.aimOn = save.hold ? true : !cam.aimOn; });
addEventListener('mouseup', (e) => { if (e.button === 0) cam.fire = false; if (e.button === 2 && save.hold) cam.aimOn = false; });
addEventListener('contextmenu', (e) => { if (mode === 'play' || e.target === cv) e.preventDefault(); });
addEventListener('wheel', (e) => { if (mode === 'play' && cam.ads > .3 && me) zoomBy(e.deltaY < 0 ? 1.2 : 1 / 1.2); }, { passive: true });
const zoomBy = (k) => { cam.zoom = clamp(cam.zoom * k, ...me.sight.zoom); };
addEventListener('keydown', (e) => {
  if (typing()) return; if (e.code === 'Tab' && match) { e.preventDefault(); if (mode === 'play') { table($('boardL'), ranked()); $('board').hidden = false; } return; }
  if (e.code === 'Escape' && (window.__touch || freeLook)) { if (mode === 'play') pauseOn(); else if (mode === 'pause') resume(); return; } if (mode !== 'play' || !me) return; if (['Space', 'ArrowUp', 'ArrowDown', 'ControlLeft'].includes(e.code)) e.preventDefault(); if (e.repeat) return; keys.add(e.code); if (!me.alive) return;
  switch (e.code) {
    case 'KeyC': case 'ControlLeft': me.st = me.st === 1 ? 0 : 1; break; case 'KeyZ': me.st = me.st === 2 ? 0 : 2; break; case 'KeyX': me.st = (me.st + 1) % 3; break; case 'KeyR': reload(); break; case 'KeyF': slash(me); break; case 'Digit1': hold(false); break; case 'Digit2': hold(true); break; case 'KeyQ': hold(!me.blade); break; case 'KeyG': useReward(); break; case 'KeyM': bigMap = !bigMap; break; case 'KeyV': third = !third; break;
    case 'KeyJ': cam.fire = true; break; case 'KeyK': cam.aimOn = !cam.aimOn; break; case 'KeyL': cam.zoom = cam.zoom > me.sight.zoom[1] * .95 ? me.sight.zoom[0] : clamp(cam.zoom * 1.5, ...me.sight.zoom); break;
  }
});
addEventListener('keyup', (e) => { keys.delete(e.code); if (e.code === 'Tab') $('board').hidden = true; if (e.code === 'KeyJ') cam.fire = false; }); addEventListener('blur', () => { keys.clear(); cam.fire = false; });
function reload() { if (me.blade || me.slash > 0 || me.reload > 0 || me.ammo >= me.gun.mag || me.cool > .2) return; me.reload = me.gun.reload; snd.reload(me.gun.reload); }
function useReward() { const r = me.reward; if (!r) return; me.reward = null; snd.fx('powerup', { v: .8 }); if (r === 'spot') { pings = 6; tip('Everyone is marked', 2); } if (r === 'ghost') { me.cloak = 12; tip('You are nearly invisible. A shot gives you away.', 3); } if (r === 'gold') { me.golden = true; tip('Double gold until you drop', 3); } }

// ---------- me ----------
function playerTick(dt) {
  const a = me, on = mode === 'play' && !typing(); a.safe = Math.max(0, a.safe - dt); a.cloak = Math.max(0, a.cloak - dt); if (!a.alive) return;
  const k = (c) => on && keys.has(c) ? 1 : 0, f = k('KeyW') + k('ArrowUp') - k('KeyS') - k('ArrowDown'), r = k('KeyD') + k('ArrowRight') - k('KeyA') - k('ArrowLeft'), L = Math.hypot(f, r) || 1; const scoping = cam.ads > .2; a.sprint = !!(k('ShiftLeft') && f > 0 && !scoping && a.st === 0);
  if (k('ShiftLeft') && !scoping && f > 0 && a.st === 1) a.st = 0; const sp = (a.st === 2 ? .95 : a.st === 1 ? 2.1 : a.sprint ? 6.5 : 4.1) * (scoping ? .5 : 1) * (a.blade ? 1.14 : a.gun.run || 1), sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw); move(a, dt, [(-sy * f + cy * r) / L * sp, (-cy * f - sy * r) / L * sp], !!k('Space')); if (k('Space') && a.st > 0) { a.st = 0; keys.delete('Space'); }
  if (a.landed) { cam.land = Math.min(.25, a.landed * .03); if (a.landed > 2) snd.step(1.2, false); a.landed = 0; }
  a.yaw = cam.yaw; a.pitch = cam.pitch; slashHits(a); if (cam.aimOn && a.blade) { hold(false); cam.aimOn = true; } const want = cam.aimOn && a.reload <= 0 && !a.blade && a.slash <= 0 && on ? 1 : 0; cam.ads = clamp(cam.ads + (want ? dt : -dt) / a.sight.ads); a.aim = Math.max(cam.ads, clamp(a.aim - dt * 2)); a.scoped = cam.ads > .85; cam.zoom = clamp(cam.zoom, ...a.sight.zoom);
  // sway and breath
  cam.hold = scoping && !!k('ShiftLeft') && cam.breath > 0; cam.breath = clamp(cam.breath + (cam.hold ? -dt / (a.sight.lungs || 1) : dt * .6), 0, 4); if (cam.hold && Math.floor(cam.breath / .8) !== Math.floor((cam.breath + dt) / .8)) snd.heart(); if (cam.breath <= 0) cam.wind = 1.5; cam.wind = Math.max(0, (cam.wind || 0) - dt);
  const am = .0052 * a.gun.sway * (a.sight.sway || 1) * [1, .58, .26][a.st] * (cam.hold ? .08 : 1) * (1 + a.mv * 2.2) * (cam.wind ? 1.8 : 1), t = now; cam.swA = (cam.swA ?? am) + (am - (cam.swA ?? am)) * (1 - Math.exp(-dt * 5)); cam.sway = [(Math.sin(t * 1.1) + .6 * Math.sin(t * 2.33 + 1)) * cam.swA, (Math.sin(t * 1.63 + 2) + .55 * Math.sin(t * 2.9)) * cam.swA * .8]; cam.kick *= Math.exp(-dt * 7);
  // rifle
  if (a.cool > 0) { a.cool -= dt; if (!a.gun.auto && a.cool > 0) cam.bolt = a.gun.bolt > .6 ? smooth(a.gun.bolt - .15, a.gun.bolt - .4, a.cool) * smooth(.12, .4, a.cool) : 0; else cam.bolt = 0; } if (a.reload > 0) { a.reload -= dt; if (a.reload <= 0) a.ammo = a.gun.mag; }
  if (cam.fire && on && a.blade) { cam.fire = false; slash(a); } else if (cam.fire && on && a.slash <= 0) { if (a.ammo <= 0) { cam.fire = false; snd.dry(); reload(); } else if (a.cool <= 0 && a.reload <= 0) { cam.fire = false; const d = lookDir(), sc = cam.ads > .85, e = sc ? 0 : (a.gun.hip || .035) * (1 + a.mv); const dir = v.norm(v.add(d, [(Math.random() - .5) * e, (Math.random() - .5) * e, (Math.random() - .5) * e])), o = [a.pos[0], a.pos[1] + eyeH(a.s), a.pos[2]]; if (NET.role === 'guest') NET.host.send({ t: 'shot', o: o.map(R2), d: dir.map(R4) }); else broadcast({ t: 'shot', id: 0, o: o.map(R2), d: dir.map(R4) }); shootFrom(a, dir, o); cam.kick = 1; cam.pitch = Math.min(1.45, cam.pitch + .012 * (sc && a.sight.calm || 1) / (sc ? Math.sqrt(cam.zoom) : 1) * (a.gun.auto ? 1.5 : 1)); if (!a.gun.auto) snd.bolt(.32); if (a.ammo <= 0) setTimeout(() => { if (me === a && a.alive) reload(); }, 500); } }
  // feathers
  const F = feathers(mapId); world.feathers.forEach((p, i) => { if (!F.includes(i) && Math.hypot(p[0] - a.pos[0], p[2] - a.pos[2]) < 1.5 && Math.abs(p[1] - a.pos[1] - .8) < 1.8) { save.feathers[mapId] = [...F, i]; save.gold += 40; match.earned += 40; popup(`Feather ${F.length + 1} of 10, +40 gold`, 'g'); snd.fx('pickup', { v: 1 }); persist(); unlocks(); } });
}
const R2 = (x) => +x.toFixed(2), R4 = (x) => +x.toFixed(5);
const lookDir = () => { const y = cam.yaw + (cam.ads > .5 ? cam.sway[0] : 0), p = clamp(cam.pitch + (cam.ads > .5 ? cam.sway[1] : 0), -1.5, 1.5); return [-Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p)]; };

// ---------- network ----------
function broadcast(m, fast) { if (NET.role === 'host') for (const p of NET.peers) if (p.ok) p.peer.send(m, fast); }
function leaveNet() { for (const p of NET.peers) { try { p.peer.close(); } catch { /* gone */ } } if (NET.host) { const h = NET.host; NET.host = null; try { h.close(); } catch { /* gone */ } } if (NET.sig && NET.sig.close) NET.sig.close(); Object.assign(NET, { role: 'solo', peers: [], sig: null, code: '', id: 0 }); }
const opts = () => ({ map: save.map, bots: +$('oBots').value, diff: $('oDiff').value, goal: +$('oGoal').value });
function lobby(host) { tab('lobby'); $('hostBox').hidden = !host; $('joinBox').hidden = host; $('lobbyGo').hidden = !host; $('lobby').textContent = ''; }
function drawLobby(list) { const u = $('lobby'); u.textContent = ''; for (const [n, s] of list) { const l = document.createElement('li'), a = document.createElement('span'), b = document.createElement('small'); a.textContent = n; b.textContent = s; l.append(a, b); u.append(l); } }
function lobbyChanged() { if (NET.role !== 'host') return; const l = [[myName() + ' (host)', suitById(save.suit).name], ...NET.peers.filter((p) => p.ok).map((p) => [p.name, suitById(p.suit).name])]; drawLobby(l); for (const p of NET.peers) if (p.ok) p.peer.send({ t: 'lobby', l, m: MAPS[save.map].name }); }
async function hostRoom() {
  NET.role = 'host'; lobby(true); $('code').textContent = '-----'; $('roomMsg').textContent = 'Opening a room…'; lobbyChanged();
  for (let i = 0; i < 4; i++) {
    const code = makeCode(), sig = new Signal(roomId(code)); NET.sig = sig; try { await sig.open(); } catch (e) { sig.close(); if (NET.sig !== sig) return; if (e.message === 'taken') continue; break; } if (NET.role !== 'host' || NET.sig !== sig) { sig.close(); return; }
    NET.code = code; $('code').textContent = code; $('roomMsg').textContent = 'Read this code to your friends. Click it to copy. They can join mid-hunt too.'; const done = new Set();
    sig.onmsg = async (m) => { if (m.type !== 'OFFER' || !m.payload || !m.payload.ll || done.has(m.src)) return; done.add(m.src); if (NET.peers.length >= MAX - 1) { sig.to(m.src, 'ANSWER', { ll: 1, full: 1 }); return; } try { const p = hostPeer(); sig.to(m.src, 'ANSWER', { ll: 1, sdp: await p.answerRaw(m.payload.sdp) }); } catch { /* that attempt failed; they can try again */ } };
    sig.onclose = () => { if (NET.sig === sig) { NET.sig = null; $('roomMsg').textContent = 'The code stopped working, so nobody new can join. Players already here are fine.'; } }; return;
  }
  NET.sig = null; $('roomMsg').textContent = 'Could not reach the code server. Check your internet, leave, and host again.';
}
function hostPeer() {
  const peer = new Peer(), p = { id: NET.nid++, peer, ok: false, name: '', suit: 'ditch', gun: 'marten', sight: '', lastShot: 0, shots: 0 }; NET.peers.push(p); setTimeout(() => { if (!p.ok) { NET.peers = NET.peers.filter((q) => q !== p); try { peer.close(); } catch { /* gone */ } } }, 40000);
  peer.onclose = () => { if (!NET.peers.includes(p)) return; NET.peers = NET.peers.filter((q) => q !== p); if (match && p.ok) { acts = acts.filter((a) => a.id !== p.id); broadcast({ t: 'l', id: p.id }); feed(`${esc(p.name)} left`); if (!match.over) { const n = acts.length; fillBots(); for (const b of acts.slice(n)) { broadcast({ t: 'j', a: info(b) }); doSpawn(b); } } } else lobbyChanged(); };
  peer.onmsg = (m) => fromGuest(p, m); return peer;
}
const okSight = (s) => SCOPES.some((q) => q.id === s) ? s : '', okSuit = (s) => SUITS.some((q) => q.id === s) ? s : 'ditch', okGun = (s) => RIFLES.some((q) => q.id === s) ? s : 'marten';
function fromGuest(p, m) {
  if (m.t === 'hello') { if (p.ok) return; p.ok = true; let n = cleanName(m.n); const used = [myName(), ...NET.peers.filter((q) => q !== p && q.ok).map((q) => q.name)]; if (used.includes(n)) n = n.slice(0, 11) + ' ' + (p.id + 1); p.name = n; p.suit = okSuit(m.s); p.gun = okGun(m.g); p.sight = okSight(m.x); if (match && !match.over) { const a = new Act(p.id, p.name, p.suit, p.gun, p.sight, 'net'); acts.push(a); fillBots(); broadcast({ t: 'j', a: info(a) }); sendStart(p); doSpawn(a); feed(`${esc(a.name)} joined`); } else lobbyChanged(); return; }
  if (!p.ok) return; if (m.t === 'kit') { p.suit = okSuit(m.s); p.gun = okGun(m.g); p.sight = okSight(m.x); const a = byId(p.id); if (a) { if (a.alive) a.next = [p.suit, p.gun, p.sight]; else a.kit(p.suit, p.gun, p.sight); broadcast({ t: 'kit', id: p.id, s: p.suit, g: p.gun, x: p.sight }); } else lobbyChanged(); return; }
  const a = match && !match.over && byId(p.id); if (!a || !a.alive) return;
  if (m.t === 'p') { netState(a, m.a); } else if (m.t === 'shot') {
    const o = vec(m.o), d = vec(m.d); if (!o || !d || Math.abs(v.len(d) - 1) > .05 || v.dist(o, a.pos) > 8 || now - p.lastShot < a.gun.bolt * .7) return; p.lastShot = now; p.shots = 1; p.ray = { o, d }; for (const q of NET.peers) if (q !== p && q.ok) q.peer.send({ t: 'shot', id: p.id, o: o.map(R2), d: d.map(R4) }); shootFrom(a, d, o); a.ammo = 9;
  } else if (m.t === 'hit') { // believable? right after a shot, and the shot really went past the victim
    const b = byId(m.v), at = vec(m.p); if (!p.shots || !b || b === a || !b.alive || b.safe > 0 || !at || now - p.lastShot > 3) return; const { o, d } = p.ray, q = v.sub(at, o), k = v.dot(q, d), off = v.sub(v.add(q, [0, G / 2 * (k / a.gun.ms) ** 2, 0]), v.mul(d, k)); if (k < 0 || v.len(off) > 1.2 + k * .02) return; if (!b.hist.concat([b.pos]).some((h) => Math.hypot(h[0] - at[0], h[2] - at[2]) < 2.6 && Math.abs(h[1] + .8 - at[1]) < 2.6)) return; p.shots = 0; kill(b, a, m.h === 1, v.dist(o, at), 'shot');
  } else if (m.t === 'knife') { const b = byId(m.v); if (!b || b === a || !b.alive || b.safe > 0 || now - (p.lastKnife || -9) < .5 || v.dist(a.pos, b.pos) > 5.5 || !world.clear([a.pos[0], a.pos[1] + eyeH(a.s), a.pos[2]], [b.pos[0], b.pos[1] + eyeH(b.s) * .7, b.pos[2]])) return; p.lastKnife = now; kill(b, a, false, v.dist(a.pos, b.pos), 'knife'); }
}
const vec = (q) => Array.isArray(q) && q.length === 3 && q.every((x) => Number.isFinite(x) && Math.abs(x) < 2000) ? q : null;
const packState = (a) => [R2(a.pos[0]), R2(a.pos[1]), R2(a.pos[2]), +a.yaw.toFixed(3), +a.pitch.toFixed(3), +a.s.toFixed(2), +a.aim.toFixed(1), (a.alive ? 1 : 0) | (a.cloak > 0 ? 2 : 0) | (a.scoped ? 4 : 0) | (a.sprint ? 8 : 0) | (a.blade ? 16 : 0) | (a.slash > .1 ? 32 : 0)];
function netState(a, q) { if (!Array.isArray(q) || q.length < 8 || !q.slice(0, 8).every(Number.isFinite)) return; a.to = { p: [clamp(q[0], -ARENA - 1, ARENA + 1), clamp(q[1], -10, 140), clamp(q[2], -ARENA - 1, ARENA + 1)], y: wrap(clamp(q[3], -20, 20)), i: clamp(q[4], -1.6, 1.6), s: clamp(q[5], 0, 2), aim: clamp(q[6]), f: q[7] | 0, t: now }; if (a.alive && v.dist(a.to.p, a.pos) > 12) a.pos = [...a.to.p]; }
function follow(a, dt) { const q = a.to; if (!q) return; const k = 1 - Math.exp(-dt * 13), o = [...a.pos]; a.pos = v.lerp(a.pos, q.p, k); a.yaw += wrap(q.y - a.yaw) * k; a.pitch += (q.i - a.pitch) * k; a.s += (q.s - a.s) * k; a.st = Math.round(q.s); a.aim += (q.aim - a.aim) * k; a.cloak = q.f & 2 ? 1 : 0; a.scoped = !!(q.f & 4); a.sprint = !!(q.f & 8); a.blade = !!(q.f & 16); if (q.f & 32) { if (!a.sl32) slash(Object.assign(a, { kcool: 0 })); a.sl32 = true; } else a.sl32 = false; a.ground = true; const e = Math.max(dt, .001); a.vel = v.lerp(a.vel, v.mul(v.sub(a.pos, o), 1 / e), .2); anim(a, dt, Math.hypot(a.pos[0] - o[0], a.pos[2] - o[2]) / e); }
let joining = null;
async function joinRoom() {
  const code = cleanCode($('codeIn').value); $('codeIn').value = code; const msg = (t) => { $('joinMsg').textContent = t; }; if (code.length !== 5) { msg('Codes are five letters or numbers.'); return; } if (joining || NET.host) return;
  const J = joining = {}; $('joinGo').disabled = true; let to = 0, again = 0, heard = false; const sig = new Signal('scopewars-v1-g' + Math.random().toString(36).slice(2, 12)); NET.sig = sig; let peer = null; const stop = (t) => { if (joining !== J) return; clearTimeout(to); clearTimeout(again); joining = null; $('joinGo').disabled = false; sig.close(); if (t) { msg(t); if (peer && !peer.opened) { NET.host = null; NET.role = 'solo'; try { peer.close(); } catch { /* gone */ } } } };
  msg('Looking for the room…'); try { await sig.open(); } catch { stop('Could not reach the code server. Check your internet and try again.'); return; } if (joining !== J) return; peer = NET.host = new Peer(); NET.role = 'guest';
  peer.onopen = () => { stop(); msg('You are in. Waiting for the host to start.'); peer.send({ t: 'hello', n: myName(), s: save.suit, g: save.gun, x: save.sight }); }; peer.onclose = () => { if (NET.host !== peer) return; if (peer.opened) { toMenu().then(() => { $('playNote').textContent = 'The host closed the room.'; }); } else stop('Found the room but could not connect. Try Join again.'); }; peer.onmsg = (m) => { try { fromHost(m); } catch (e) { console.warn('Ignored a bad message', e); } };
  sig.onmsg = async (m) => { if (m.type === 'EXPIRE') stop('No room with that code. Check it with the host.'); else if (m.type === 'ANSWER' && m.payload && m.payload.ll) { if (m.payload.full) stop('That room is full.'); else if (!heard) { heard = true; msg('Found it. Connecting…'); try { await peer.acceptAnswerRaw(m.payload.sdp); } catch { stop('Could not connect. Try again.'); } } } };
  let offer; try { offer = await peer.offerRaw(); } catch { stop('Could not connect. Check your internet.'); return; } if (joining !== J) return; sig.to(roomId(code), 'OFFER', { ll: 1, sdp: offer }); again = setTimeout(() => { if (!heard && joining === J) sig.to(roomId(code), 'OFFER', { ll: 1, sdp: offer }); }, 6000); to = setTimeout(() => { if (!peer.opened) stop('No answer. Check the code, and that the host still has the room open.'); }, 26000);
}
const mkAct = (q, mine) => { if (!Array.isArray(q) || !Number.isInteger(q[0])) return null; const a = new Act(q[0], cleanName(q[1]), okSuit(q[2]), okGun(q[3]), okSight(q[8]), mine ? 'me' : 'net'); a.kills = fin(q[5], 0, 9999) | 0; a.deaths = fin(q[6], 0, 9999) | 0; a.best = fin(q[7], 0, 9999) | 0; return a; };
async function fromHost(m) {
  if (m.t === 'lobby' && Array.isArray(m.l)) { if (match && match.over) return; drawLobby(m.l.slice(0, MAX).filter(Array.isArray).map((q) => [String(q[0]).slice(0, 24), String(q[1]).slice(0, 24)])); $('joinMsg').textContent = `You are in. Next hunt: ${String(m.m).slice(0, 20)}. The host starts it.`; return; }
  if (m.t === 'start') { if (!MAPS[m.map] || !Array.isArray(m.a)) return; NET.wait = []; $('menu').hidden = true; await loadMap(m.map); NET.id = m.id; match = { map: m.map, goal: fin(m.goal, 0, 999), t: fin(m.tm, 0, TIME, TIME), over: false, earned: 0 }; acts = m.a.slice(0, 20).map((q) => mkAct(q, Array.isArray(q) && q[0] === m.id)).filter(Boolean); me = byId(m.id); if (!me) return; me.kit(save.suit, save.gun, save.sight); me.name = myName(); for (const s of Array.isArray(m.s) ? m.s : []) if (Array.isArray(s)) { const a = byId(s[0]); if (a) a.spawn(fin(s[1], -ARENA, ARENA), fin(s[2], -ARENA, ARENA)); } begin(); onMySpawn(); const w = NET.wait; NET.wait = null; for (const q of w) fromHost(q); return; }
  if (NET.wait) { if (NET.wait.length < 200 && m.t !== 's') NET.wait.push(m); return; } if (!match || !me) return; const a = m.id !== undefined ? byId(m.id) : null;
  if (m.t === 's' && Array.isArray(m.a)) { match.t = fin(m.tm, 0, TIME); for (const q of m.a.slice(0, 20)) if (Array.isArray(q)) { const b = byId(q[0]); if (b && b !== me) netState(b, q.slice(1)); } } else if (m.t === 'shot' && a && a !== me) { const o = vec(m.o), d = vec(m.d); if (o && d) { a.ammo = 9; shootFrom(a, v.norm(d), o); } } else if (m.t === 'k') { if (byId(m.v) && byId(m.v).alive) onKill({ v: m.v, k: m.k, h: m.h ? 1 : 0, d: fin(m.d, 0, 999), w: m.w ? 1 : 0 }); } else if (m.t === 'sp' && a) { a.spawn(fin(m.x, -ARENA, ARENA), fin(m.z, -ARENA, ARENA)); a.to = null; if (a.next && a !== me) { a.kit(...a.next); a.next = null; } if (a === me) onMySpawn(); } else if (m.t === 'j') { const b = mkAct(m.a); if (b && !byId(b.id) && acts.length < 20) { acts.push(b); if (b.kind === 'net' && !m.a[4]) feed(`${esc(b.name)} joined`); } } else if (m.t === 'l') { acts = acts.filter((b) => b.id !== m.id || b === me); } else if (m.t === 'kit' && a && a !== me) { a.next = [okSuit(m.s), okGun(m.g), okSight(m.x)]; if (!a.alive) { a.kit(...a.next); a.next = null; } } else if (m.t === 'end') { if (!match.over) finish(); }
}

// ---------- the frame ----------
let camPos = [0, 40, 0], last = 0, acc = 0, slow = 0, fast = 0;
function sim(dt) {
  now += dt; if (match && me) {
    if (!match.over) { match.t = Math.max(0, match.t - dt); if (match.t <= 0 && isAuth()) endMatch(); }
    if (!match) return; playerTick(dt);
    for (const a of acts) {
      if (a !== me) { a.safe = Math.max(0, a.safe - dt); if (a.kind !== 'bot') { if (a.alive) follow(a, dt); } else if (a.alive && !match.over) { a.cool = Math.max(0, a.cool - dt); if (a.reload > 0) { a.reload -= dt; if (a.reload <= 0) a.ammo = a.gun.mag; } slashHits(a); a.brain.tick(dt, acts, { now, stab: slash, fire: (b, d) => { const o = [b.pos[0], b.pos[1] + eyeH(b.s), b.pos[2]]; broadcast({ t: 'shot', id: b.id, o: o.map(R2), d: d.map(R4) }); shootFrom(b, d, o); } }); const sp = a.wish === null || a.wish === undefined ? 0 : a.st === 2 ? .9 : a.st === 1 ? 1.9 : a.sprint ? 5.6 : 3.2; move(a, dt, sp ? [-Math.sin(a.wish) * sp, -Math.cos(a.wish) * sp] : [0, 0], false); } }
      a.mark = Math.max(0, (a.mark || 0) - dt); a.bt = (a.bt || 0) - dt; if (a.bt <= 0) { a.bt = .2; a.blend = blendOf(a); a.expo = exposure(a, world); if (isAuth()) { a.hist.push([...a.pos]); if (a.hist.length > 6) a.hist.shift(); } }
      if (!a.alive && !match.over) { a.respawn -= dt; if (a.next && a.kind !== 'me') { a.kit(...a.next); a.next = null; } if (a.respawn <= 0 && isAuth()) doSpawn(a); }
    }
    stepBullets(dt); pings = Math.max(0, pings - dt);
    NET.sendT -= dt; if (NET.sendT <= 0) { NET.sendT = 1 / 18; if (NET.role === 'host') broadcast({ t: 's', tm: Math.round(match.t), a: acts.filter((a) => a.alive).map((a) => [a.id, ...packState(a)]) }, true); else if (NET.role === 'guest' && NET.host && me.alive) NET.host.send({ t: 'p', a: packState(me) }, true); }
  }
  for (const b of bits) { b.t -= dt; b.v[1] -= b.g * dt; const k = Math.exp(-dt * (b.k === 0 ? 1.6 : 2.2)); b.v[0] *= k; b.v[2] *= k; if (b.k === 0 && b.g < 3) { b.v[1] = Math.max(b.v[1], -1.1); b.v[0] += Math.sin(now * 5 + b.spin) * dt * 1.6; } b.p = v.mad(b.p, b.v, dt); const h = world.height(b.p[0], b.p[2]) + .02; if (b.p[1] < h) { b.p[1] = h; b.v = [0, 0, 0]; } } bits = bits.filter((b) => b.t > 0); if (bits.length > 500) bits.splice(0, bits.length - 500);
  for (const g of glows) g.t -= dt; glows = glows.filter((g) => g.t > 0); for (const t of trails) t.t -= dt; trails = trails.filter((t) => t.t > 0); ripples = ripples.filter((r) => now - r[2] < 4).slice(-32);
}
function render(dt) {
  const w = cv.clientWidth, h = cv.clientHeight, dpr = Math.min(window.devicePixelRatio || 1, save.q === 'ultra' ? 2 : save.q === 'high' ? 1.5 : 1); if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); } if (!cv.width || !cv.height) return;
  let yaw = cam.yaw, pit = cam.pitch, fov = save.fov, zoom = 1, hand = null, showMe = false, offX = 0; const up = [0, 1, 0]; let P;
  if (preview) { const p = preview, a = p.a; p.t += dt; const close = view === 'suits' ? 1 : view === 'guns' ? 1.35 : 0; p.z += (close - p.z) * (1 - Math.exp(-dt * 4)); a.yaw = p.yaw + Math.PI - .55 + Math.sin(p.t * .35) * .35 + p.spin; a.aim += ((view === 'guns' ? 1 : 0) - a.aim) * Math.min(1, dt * 4); a.kick = 0; a.mv = 0; yaw = p.yaw + Math.sin(p.t * .1) * .04; const small = innerWidth < 820, D = lerp(4.3, 2.75, clamp(p.z)) * (small ? 1.35 : 1); fov = 42; const f = [-Math.sin(yaw), 0, -Math.cos(yaw)], r = yawR(yaw), sx = small ? 0 : D * .3; P = v.add(v.mad(v.mad(a.pos, f, -D), r, -sx), [0, small ? .7 : 1.25, 0]); P[1] = Math.max(P[1], world.height(P[0], P[2]) + .4); pit = small ? -.09 : -.035; } else if (me && killcam && !me.alive) {
    const K = killcam; K.t += dt; const b = K.by, t = smooth(.5, 1.5, K.t), y = b.yaw + .5, D = 3.4, t0 = [b.pos[0], b.pos[1] + eyeH(b.s) * .8, b.pos[2]]; let q = v.add(t0, [Math.sin(y) * D, .7, Math.cos(y) * D]); q[1] = Math.max(q[1], world.height(q[0], q[2]) + .4); if (t <= 0) { P = v.add(K.p, [0, K.t * .3, 0]); const d = v.norm(v.sub(t0, P)); yaw = K.yaw + wrap(yawTo(d) - K.yaw) * smooth(0, .5, K.t); pit = lerp(K.pitch, Math.asin(d[1]), smooth(0, .5, K.t)); } else { P = v.lerp(K.p, q, t); const d = v.norm(v.sub(t0, P)); yaw = yawTo(d); pit = Math.asin(clamp(d[1], -1)); }
  } else if (me) {
    const e = eyeH(me.s), ads = cam.ads; cam.land *= Math.exp(-dt * 8); const bobA = me.mv * (me.s > 1.4 ? .4 : 1) * (1 - ads * .8), bx = Math.sin(me.ph) * .018 * bobA, by = Math.abs(Math.sin(me.ph)) * -.03 * bobA; P = v.add(me.pos, [Math.cos(yaw) * bx, e + by - cam.land, -Math.sin(yaw) * bx]); const d = lookDir(); yaw = yawTo(d); pit = Math.asin(clamp(d[1], -1)) + cam.kick * .02 * (ads > .5 && me.sight.calm || 1) / (ads > .5 ? cam.zoom : 1); fov = lerp(save.fov, save.fov * (ads > .5 ? .8 : .85), ads) + (me.sprint ? 4 : 0);
    if (ads > .85) { zoom = cam.zoom; fov = 2 * Math.atan(Math.tan(save.fov * Math.PI / 360) / zoom) * 180 / Math.PI; } else if (third) { showMe = true; const f = [-Math.sin(yaw) * Math.cos(pit), Math.sin(pit), -Math.cos(yaw) * Math.cos(pit)], r = yawR(yaw), head = v.add(me.pos, [0, e + .15, 0]), dir = v.norm(v.add(v.mul(f, -2.7), v.add(v.mul(r, .85), [0, .3, 0]))), hh = world.ray(head, dir, 2.9); P = v.mad(head, dir, hh ? Math.max(.4, hh.t - .25) : 2.8); P[1] = Math.max(P[1], world.height(P[0], P[2]) + .25); }
    if (me.alive && !third && ads <= .85) hand = [ads, e];
  } else P = camPos;
  camPos = P; const f = [-Math.sin(yaw) * Math.cos(pit), Math.sin(pit), -Math.cos(yaw) * Math.cos(pit)], near = zoom > 1 ? .4 : .1, far = 1300, vf = 2 * Math.atan(Math.tan(fov * Math.PI / 360) * (h > w ? 1.15 : 1)), proj = M4.perspective(h > w && !preview ? vf : fov * Math.PI / 180 * (w / h < 1.2 ? 1.1 : 1), w / h, near, far), vw = M4.lookDir(f, up);
  const M = world.def, el = M.sun, moon = v.norm([Math.cos(el) * .6, Math.sin(el), Math.cos(el) * .8]), sun = M.night ? v.mul(moon, -1) : moon; let at = [P[0] + f[0] * S.grassR * .55, P[2] + f[2] * S.grassR * .55], sh = [0, 0, 0];
  if (zoom > 1) { const hit = world.ray(P, f, 300), D = hit ? hit.t : 260; cam.range = cam.range === undefined || Math.abs(cam.range - D) > 12 ? D : lerp(cam.range, D, .3); const k = Math.max(0, cam.range - 14); at = [P[0] + f[0] * k, P[2] + f[2] * k]; const q = Math.min(k, 260); sh = v.mul(f, q); } else cam.range = undefined;
  const sn = []; const put = (a) => { const j = a.joints(); const o = { bones: a.bones, suit: a.suit, vel: a.vel, rifle: a.blade || a.slash > 0 ? 'knife' : a.gun.id, scope: a.sight.id, gun: j.gun, alpha: a.cloak > 0 ? .14 : 1 }; sn.push(o); return o; }; let casters = []; if (preview) put(preview.a); else for (const a of acts) if (a.alive) { if (a === me) { if (showMe) put(a); else { casters = [put(a)]; sn.pop(); } } else if (v.dist(a.pos, P) < 330) put(a); }
  let H = null; if (hand) { const r = yawR(yaw), u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]], a = me, ads = hand[0], rl = a.reload > 0 ? smooth(0, .35, a.gun.reload - a.reload) * smooth(0, .35, a.reload) : 0, kn = 0; const b = Math.sin(a.ph) * a.mv, b2 = Math.abs(Math.cos(a.ph)) * a.mv, run = cam.runK = (cam.runK || 0) + ((a.sprint ? 1 : 0) - (cam.runK || 0)) * Math.min(1, dt * 8);
    const ox = lerp(.115, 0, ads) + b * .012 - run * .03, oy = lerp(-.165, -.0735, ads) - b2 * .012 - cam.land * .3 - rl * .05 - run * .05 + Math.sin(now * 1.3) * .002, oz = lerp(.2, .13, ads) - cam.kick * .07 + 0, py = run * .75 + rl * .35 - cam.bolt * .05, pp = cam.kick * .09 - run * .35 + rl * .28 - cam.bolt * .04, ro = rl * .5 + cam.bolt * .18 + run * .3; let gd = v.norm(v.add(v.add(f, v.mul(r, -Math.sin(py))), v.mul(u, Math.sin(pp)))), gx = v.norm(v.cross(v.add(u, v.mul(r, ro)), gd)), gy = v.cross(gd, gx); let o = v.add(v.add(v.mul(r, ox), v.mul(u, oy)), v.mul(f, oz)); const bl = a.blade || a.slash > 0; cam.raise = Math.min(1, (cam.raise ?? 1) + dt * 4.5); if (cam.was && !bl && cam.raise >= 1) cam.raise = 0; cam.was = bl; if (bl) { const q = slashAt(a.slash > 0 ? 1 - a.slash / SLASH : 0), V3_ = (p) => v.add(v.mul(r, p[0]), v.add(v.mul(u, p[1]), v.mul(f, p[2]))); gd = v.norm(V3_(q.d)); gx = v.norm(v.cross(v.add(u, v.mul(r, .5)), gd)); gy = v.cross(gd, gx); o = V3_([q.p[0] + b * .014, q.p[1] - b2 * .014 - cam.land * .3 + Math.sin(now * 1.3) * .003, q.p[2]]); } o = v.mad(o, u, -.4 * (1 - smooth(0, 1, cam.raise))); const g = new Float32Array([...gx, 0, ...gy, 0, ...gd, 0, ...o, 1]); H = { gun: g, bones: poseArms(g, { r, u, f }, handB, bl ? 0 : cam.bolt, bl ? 0 : rl, bl), suit: a.suit, rifle: bl ? 'knife' : a.gun.id, scope: a.sight.id, vel: v.mul(a.vel, .35), alpha: a.cloak > 0 ? .4 : 1 }; }
  effects(P, f, yaw, zoom);
  const F = { proj, invProj: M4.invert(proj), view: vw, invView: M4.invert(vw), camPos: P, sunDir: sun, lightDir: moon, time: now % 3600, dt: Math.min(dt, .1) * (frameN++ < 6 ? 60 : 1), rain: M.rain, wetness: M.wet, near, far, fogFar: 900, moonPhase: 0, eyeSky: 1, eyeInWater: 0, dim: 0, zoom, shadowAt: sh, grassAt: at, handSky: 1, heat: zoom > 1 && me ? me.sight.heat || 0 : 0, ripples: ripples.flatMap((r) => [r[0] - P[0], r[1] - P[2], now - r[2], r[3]]) };
  gfx.draw(F, S, { snipers: sn, casters, hand: H });
  if (!(match && !match.over && me)) cv.className = ''; else if (!preview) hud(proj, vw, P, zoom);
}
const handB = new Float32Array(176);
function effects(P, f, yaw, zoom) {
  const r = yawR(yaw), u = v.cross(r, f), q = (p, s, k, c, a, s2) => gfx.fx(v.sub(p, P), v.mul(r, s), v.mul(u, s2 || s), k, c, a);
  for (const b of bits) { if (b.k === 3) q(b.p, b.s * (1.4 + Math.sin(b.t * 5)), 1, b.c, clamp(b.t)); else if (b.k === 0) { const a = (b.spin || b.t * 9) + b.t * 5, c = Math.cos(a), s = Math.sin(a), A = [c * b.s, s * b.s * .6, s * b.s], B = [-s * b.s * .6, c * b.s * .6, c * b.s * .6]; gfx.fx(v.sub(b.p, P), A, B, 0, b.c, 1); } else q(b.p, b.s * (1.8 - b.t * .7), 2, b.c, clamp(b.t * .55)); }
  for (const g of glows) q(g.p, g.r * (.7 + Math.random() * .5), 1, g.c, 1);
  const rib = (a, b, w, c, al) => { const A = v.sub(a, P), B = v.sub(b, P), d = v.sub(B, A), L = v.len(d); if (L < .01) return; const m = v.mul(v.add(A, B), .5), s = v.norm(v.cross(d, m)); gfx.fx(m, v.mul(s, w * (1 + v.len(m) * .035 / zoom)), v.mul(d, .5), 3, c, al); };
  for (const b of bullets) { const n = b.path.length; if (n > 1) rib(v.lerp(b.path[n - 2], b.path[n - 1], .35), b.path[n - 1], .012, [1, .8, .45], 1); for (let i = 1; i < n; i++) rib(b.path[i - 1], b.path[i], .008, [.8, .82, .85], .22); }
  for (const t of trails) for (let i = 1; i < t.path.length; i++) rib(t.path[i - 1], t.path[i], .008 + (.9 - t.t) * .02, [.78, .8, .84], t.t * .24);
  if (match && me) { const F = feathers(mapId); world.feathers.forEach((p, i) => { if (F.includes(i) || v.dist(p, P) > 70) return; const a = now * 1.4 + i, y = p[1] + Math.sin(now * 2 + i) * .06, c = [Math.cos(a) * .13, 0, Math.sin(a) * .13]; gfx.fx(v.sub([p[0], y, p[2]], P), c, [.03, .24, 0], 4, [1, .86, .5], 1); }); }
  // lens glint: a scope pointed your way catches the light
  if (me && me.alive) for (const a of acts) { if (a === me || !a.alive || !a.scoped || a.sight.noGlint || a.cloak > 0) continue; const j = a.joints(), s = j.scope, d = v.sub(P, s), L = v.len(d), k = v.dot(v.mul(d, 1 / L), j.aimD); if (k > .975 && L > 18) { const tw = .6 + .4 * Math.sin(now * 7 + a.id); q(v.mad(s, j.aimD, .06), Math.min(1.1, .1 + L * .0055 / Math.sqrt(zoom)) * smooth(.975, .999, k) * tw, 1, [1, .97, .86], 1); } }
}
let hudT = 0;
let bigMap = false;
function hud(proj, vw, P, zoom) {
  const sc = zoom > 1; $('scope').hidden = !sc; $('top').hidden = $('tip').hidden = sc; const hot = sc && me.sight.heat ? 'heat' : ''; if (cv.className !== hot) cv.className = hot; $('cross').hidden = sc || !me.alive || third && false; $('dead').hidden = me.alive; $('hide').hidden = !me.alive; if (!me.alive) $('deadB').style.width = clamp(1 - me.respawn / 3.6) * 100 + '%';
  const L = $('marksL'); if (pings > 0 || acts.some((a) => a.mark > 0)) { const m = M4.mul(proj, vw); let i = 0; for (const a of acts) { if (a === me || !a.alive || !(pings > 0 || a.mark > 0)) continue; const p = [a.pos[0] - P[0], a.pos[1] + eyeH(a.s) + .45 - P[1], a.pos[2] - P[2]], w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]; if (w < .1) continue; const x = (m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w, y = (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w; if (Math.abs(x) > 1 || Math.abs(y) > 1) continue; const d = L.children[i] || L.appendChild(document.createElement('div')); i++; d.style.left = (x * .5 + .5) * 100 + '%'; d.style.top = (.5 - y * .5) * 100 + '%'; d.textContent = `${Math.round(v.len(p))} m`; } while (L.childElementCount > i) L.lastChild.remove(); } else if (L.childElementCount) L.textContent = '';
  if (sc) marks(zoom); compass(); $('map').classList.toggle('big', bigMap); drawMap($('map'), world, me, cam.yaw, acts, pings, now, bigMap);
  if (now - hudT < .12) return; hudT = now; tipT -= .12; if (tipT <= 0) $('tip').textContent = '';
  const t = Math.ceil(match.t); $('clock').textContent = `${t / 60 | 0}:${String(t % 60).padStart(2, '0')}`; $('goalT').textContent = match.goal ? `First to ${match.goal}` : 'Endless hunt'; const r = ranked(), top = r.slice(0, 4); if (!top.includes(me)) top.push(me); $('lead').innerHTML = top.map((a) => `<li class="${a === me ? 'me' : ''}"><b>${a.kills}</b>${esc(a.name)}</li>`).join('');
  const hid = clamp(1 - me.expo * .72); $('hideB').style.width = hid * 100 + '%'; $('hideB').style.background = hid > .7 ? '#8fd14f' : hid > .4 ? '#f2c449' : '#ff7a2f'; $('hideW').textContent = hid > .8 ? 'Part of the scenery' : hid > .6 ? 'Hard to see' : hid > .35 ? 'Visible' : 'Sticking out'; $('hideD').textContent = me.mv > .15 ? 'Moving gives you away' : me.blend < .45 ? 'Your ghillie doesn\'t match this ground' : me.s < .5 ? 'Get lower' : world.cover(me.pos[0], me.pos[2]) < .3 ? 'Find grass or a bush' : '';
  const kn = me.blade; $('gunN').textContent = kn ? 'Click to slash' : me.reload > 0 ? 'Reloading' : me.gun.name; $('ammoN').textContent = kn ? 'Knife' : me.ammo; $('ammoM').textContent = kn ? '' : '/' + me.gun.mag; const R = $('rounds'), rn = kn ? 0 : Math.max(0, me.ammo); if (R.childElementCount !== rn) R.innerHTML = '<i></i>'.repeat(rn); $('slot1').className = kn ? '' : 'on'; $('slot2').className = kn ? 'on' : ''; $('goldH').textContent = save.gold.toLocaleString();
  $('streak').innerHTML = (me.reward ? `<kbd>G</kbd> ${{ spot: 'Spotter', ghost: 'Ghost', gold: 'Golden rounds' }[me.reward]}<br>` : '') + (me.cloak > 0 ? `Ghost ${Math.ceil(me.cloak)}s<br>` : '') + (me.golden ? 'Double gold<br>' : '') + (me.streak > 1 ? `${me.streak} in a row` : '');
  if (sc) { $('zoomN').textContent = `${zoom.toFixed(1)}×`; $('rangeN').textContent = cam.hold ? 'Holding breath' : cam.breath < .1 || cam.wind ? 'Out of breath' : cam.range && cam.range < 259 ? `${Math.round(cam.range)} m` : ''; }
}
const ln = (a, w, c = '#0a0a0a') => `<path fill="none" stroke="${c}" stroke-width="${w}" d="${a}"/>`, tri = '<path fill="#0a0a0a" d="M0-87l-3.2-5.6h6.4zM0 87l-3.2 5.6h6.4zM-87 0l-5.6-3.2v6.4zM87 0l5.6-3.2v6.4z"/>', rim = (w) => `<circle r="86.5" fill="none" stroke="#0a0a0a" stroke-width="${w}"/>`;
const RET = {
  ladder: rim(1.1) + tri + ln('M-80 0H-46M46 0H80M0-80V-46M0 80V52', 1.9) + ln('M-46 0H-22M22 0H46M0-46V-22M-3.5 0H3.5M0-3.5V3.5', .45) + ln('M0 3.5V52', .3),
  ring: rim(1.6) + ln('M-86 0H-20M20 0H86M0 86V20', 1.5) + '<circle r="13" fill="none" stroke="#e4371f" stroke-width=".9"/><circle r="1.1" fill="#e4371f"/>' + ln('M0 3V20', .35),
  chev: rim(.9) + ln('M-86 0H-52M52 0H86M0 86V54', 2.4) + ln('M-4.5 6L0 0L4.5 6', .9, '#e4371f') + ln('M-52 0H-10M10 0H52M0 7V54', .3),
  range: rim(1) + ln('M-86 0H-60M60 0H86M0-86V-60M0 86V60', 1.4) + ln('M-60 0H-6M6 0H60M0-60V-6M0 6V60', .28) + ln('M-14-8V-14H-8M8-14H14V-8M14 8V14H8M-8 14H-14V8', .7, '#ffb020') + '<circle r=".7" fill="#0a0a0a"/>',
  post: rim(1.3) + '<path fill="#0a0a0a" d="M-86-1.7H-30V1.7H-86zM30-1.7H86V1.7H30zM-1.7 86V56L0 53l1.7 3V86z"/>' + ln('M-30 0H30M0-26V53', .4),
  tempo: rim(1.2) + ln('M-86 0H-34M34 0H86M0 86V52', 1.3) + '<circle r="22" fill="none" stroke="#1fc06a" stroke-width="1" stroke-dasharray="26 8.56" stroke-dashoffset="13"/><circle r="1" fill="#1fc06a"/>' + ln('M-34 0H-26M26 0H34M0 3V52', .35),
  heat: `<circle r="86.5" fill="none" stroke="#f4f4ee" stroke-width=".7"/>` + ln('M-40-26V-34H-32M32-34H40V-26M40 26V34H32M-32 34H-40V26', 1, '#f4f4ee') + ln('M-26 0H-4M4 0H26M0-26V-4M0 4V26', .5, '#f4f4ee') + '<circle r=".8" fill="#ff5a2a"/>',
  mil: rim(.8) + ln('M-86 0H-64M64 0H86M0-86V-64M0 86V64', 1.7) + ln('M-64 0H-1.5M1.5 0H64M0-64V-1.5M0 1.5V64', .24) + [-5, -4, -3, -2, -1, 1, 2, 3, 4, 5].map((k) => `<circle cx="${k * 10}" r=".85" fill="#0a0a0a"/>` + (k < 0 ? `<circle cy="${k * 10}" r=".85" fill="#0a0a0a"/>` : '')).join(''),
};
const unitOf = (z) => 100 / (.92 * Math.tan(save.fov * Math.PI / 360) / z), dropAt = (d) => G / 2 * (d / me.gun.ms) ** 2 / d;
let mz = ''; function marks(z) { // the rungs show the true drop for this rifle at this zoom
  const H = $('holdo'); if (me.sight.lead && cam.range && cam.range < 259) { H.removeAttribute('hidden'); H.setAttribute('cy', (dropAt(cam.range) * unitOf(z)).toFixed(2)); } else H.setAttribute('hidden', '');
  const k = [z, me.gun.id, me.sight.id, save.fov].join(); if (mz === k) return; mz = k; $('ret').innerHTML = RET[me.sight.ret]; let o = '', ly = 0, lt = 0; const col = me.sight.heat ? '#f4f4ee' : '#0a0a0a';
  for (const d of [50, 100, 150, 200, 250, 300]) { const y = dropAt(d) * unitOf(z), big = !(d % 100); if (y > 78 || y - ly < 1) continue; const w = big ? 9 : 4.5; o += ln(`M${-w} ${y.toFixed(2)}H${w}`, big ? .5 : .35, col); ly = y; if (y - lt > 3.3) { lt = y; o += `<text x="${w + 1.2}" y="${(y + 1).toFixed(2)}" font-size="3" font-weight="700" fill="${col}">${d}</text>`; } } $('marks').innerHTML = o;
}
const DIRS = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }; let compN = null;
function compass() { const C = $('compass').firstChild; if (!compN) { compN = []; for (let d = 0; d < 360; d += 15) { const s = document.createElement('span'); s.textContent = DIRS[d] || d; if (DIRS[d]) s.className = 'c'; C.append(s); compN.push([d, s]); } } const h = -cam.yaw * 180 / Math.PI, w = $('compass').clientWidth; for (const [d, s] of compN) { let q = ((d - h) % 360 + 540) % 360 - 180; const on = Math.abs(q) < 62; s.style.display = on ? '' : 'none'; if (on) s.style.left = w / 2 + q * w / 110 + 'px'; } }
function frame(t) {
  requestAnimationFrame(frame); let dt = Math.min(.25, (t - last) / 1000 || .016); last = t; if (document.hidden) return; step(dt);
  // keep it smooth: drop the internal resolution a little when the frame rate sags
  if (mode === 'play') { if (dt > 1 / 38) slow += dt; else if (dt < 1 / 56) fast += dt; else { slow *= .98; } if (slow > 1.6) { slow = fast = 0; S.dyn = Math.max(.6, (S.dyn || 1) - .1); } if (fast > 14) { fast = slow = 0; S.dyn = Math.min(1, (S.dyn || 1) + .05); } }
}
// petals, embers, spores and dust hanging in the air around you
function drift(dt) { const k = { petalvale: [[1, .74, .86], 34, 0, .035], cinderfall: [[1, .45, .12], 22, 3, .02], moonglow: [[.4, 1, .88], 16, 3, .022], copperwood: [[.85, .45, .14], 9, 0, .04], bloomfield: [[1, .97, .8], 10, 0, .014], whitepass: [[.95, .97, 1], 60, 0, .016] }[mapId]; if (!k || bits.length > 380 || Math.random() > dt * k[1]) return; const a = Math.random() * 6.283, d = 2 + Math.random() * 16, p = [camPos[0] + Math.cos(a) * d, camPos[1] + (k[2] ? Math.random() * 2 - .8 : 1 + Math.random() * 5), camPos[2] + Math.sin(a) * d]; bits.push({ p, v: [.5, k[2] ? .25 : -.3, .25], t: 4 + Math.random() * 3, k: k[2], s: k[3], c: k[0], g: k[2] ? -.05 : .5, spin: Math.random() * 9 }); }
function step(dt) { const run = !(mode === 'pause' && NET.role === 'solo'); let left = run ? dt : 0; while (left > 1e-4) { const h = Math.min(left, 1 / 30); sim(h); left -= h; if (!world) return; } snd.ambience(dt, !!world.def.snow); drift(dt); render(dt); }

// ---------- buttons ----------
$('tabs').onclick = (e) => { const t = e.target.dataset && e.target.dataset.t; if (!t) return; snd.wake(); snd.fx('click', { v: .5 }); if (NET.role !== 'solo' && t === 'play') tab('lobby'); else tab(t); };
$('solo').onclick = () => { if (busy) return; busy = true; snd.wake(); NET.role = 'solo'; startMatch(opts()).finally(() => { busy = false; }); }; $('host').onclick = () => { snd.wake(); hostRoom(); }; $('joinT').onclick = () => { snd.wake(); lobby(false); $('codeIn').focus(); }; $('joinGo').onclick = joinRoom; $('codeIn').onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') joinRoom(); };
$('lobbyGo').onclick = () => { if (busy) return; busy = true; startMatch(opts()).finally(() => { busy = false; }); }; $('lobbyX').onclick = () => { joining = null; $('joinGo').disabled = false; leaveNet(); tab('play'); }; $('code').onclick = () => { if (NET.code) navigator.clipboard?.writeText(NET.code).then(() => { $('roomMsg').textContent = 'Copied.'; }).catch(() => {}); };
$('resume').onclick = resume; $('pLeave').onclick = () => toMenu(); $('endX').onclick = () => toMenu(); $('again').onclick = () => { if (busy || NET.role === 'guest') return; busy = true; startMatch({ map: match.map, bots: match.bots, diff: match.diff, goal: match.goal }).finally(() => { busy = false; }); };
const inGame = (t) => { bigMap = false; $('hud').hidden = $('scope').hidden = true; if (me) { const a = new Act(-1, '', save.suit, save.gun, save.sight, 'show'); a.pos = [...me.pos]; a.alive = true; preview = { a, yaw: cam.yaw, t: 0, z: 0, spin: 0 }; } $('pause').hidden = true; tab(t); $('tabs').children[0].textContent = 'Back'; }; $('pLoad').onclick = () => inGame('suits'); $('pOpts').onclick = () => inGame('opts');
const tabs0 = $('tabs').onclick; $('tabs').onclick = (e) => { if (match && !match.over && e.target.dataset.t === 'play') { $('tabs').children[0].textContent = 'Play'; $('menu').hidden = true; $('pause').hidden = false; $('hud').hidden = false; preview = null; return; } $('tabs').children[0].textContent = match && !match.over ? 'Back' : 'Play'; tabs0(e); };
$('oName').oninput = () => { save.name = $('oName').value.slice(0, 14); persist(); }; $('oName').onkeydown = (e) => e.stopPropagation(); $('oQ').onchange = () => { save.q = $('oQ').value; persist(); quality(); };
for (const [id, k] of [['oSens', 'sens'], ['oScope', 'scope'], ['oFov', 'fov'], ['oVol', 'vol']]) $(id).oninput = () => { save[k] = +$(id).value; persist(); if (k === 'vol') snd.setVol(save.vol); }; $('oHold').onchange = () => { save.hold = $('oHold').checked; persist(); };
document.addEventListener('visibilitychange', () => { snd.quietAll(document.hidden); if (document.hidden && NET.role === 'solo') pauseOn(); });
// the host must keep the hunt going for everyone else when its tab is hidden
setInterval(() => { if (document.hidden && NET.role !== 'solo' && match && world) { for (let i = 0; i < 8; i++) sim(1 / 30); } }, 266);

// ---------- go ----------
(async () => {
  try { snd.setVol(save.vol); const art = await loadArt(); gfx = new Gfx(cv, art); await loadMap(save.map); stage(); tab('play'); last = performance.now(); requestAnimationFrame(frame); setTimeout(loaded, 60); } catch (e) { console.error(e); $('loadT').textContent = /WebGL|GPU|color_buffer/i.test(e.message) ? 'Your browser or graphics card can\'t draw this game (it needs WebGL 2). Try Chrome, Edge or Firefox on a computer.' : 'Something went wrong while loading. Reload the page to try again.'; }
})();
cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); $('load').classList.remove('out'); $('loadT').textContent = 'The graphics card dropped the picture. Reload the page to carry on.'; });
window.__sw = { get acts() { return acts; }, get me() { return me; }, get match() { return match; }, get world() { return world; }, get mode() { return mode; }, save, cam, NET, step, sim, startMatch, get S() { return S; }, kill, fromGuest, get bullets() { return bullets; }, get pos() { return camPos; }, set third(x) { third = x; } };
