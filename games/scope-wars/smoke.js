// The smoke your own bullet leaves: soft puffs hung along its path, a copper bullet at the front, and the flash at the muzzle.
import { clamp, lerp, smooth, rng } from './geo.js';
const N = 64; let light = null, dark = null;
function puffs(col) { // eight lumpy puffs, so the trail never looks like a string of beads
  return Array.from({ length: 8 }, (_, s) => { const c = document.createElement('canvas'), x = c.getContext('2d'), r = rng(91 + s * 7); c.width = c.height = N; for (let i = 0; i < 16; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * N * .24, px = N / 2 + Math.cos(a) * d, py = N / 2 + Math.sin(a) * d, R = N * (.1 + r() * .15), g = x.createRadialGradient(px, py, 0, px, py, R); g.addColorStop(0, `rgba(${col},.34)`); g.addColorStop(1, `rgba(${col},0)`); x.fillStyle = g; x.fillRect(0, 0, N, N); } return c; });
}
const h = (i) => { const t = Math.sin(i * 127.1) * 43758.5453; return t - Math.floor(t); };
// at: list of {x, y, r, age} in pixels, gun first
export function smoke(c, at, al) {
  light = light || puffs('246,247,248'); dark = dark || puffs('52,56,62'); let lx = -1e9, ly = 0; const keep = [];
  for (let i = 0; i < at.length; i++) { const p = at[i]; if (Math.hypot(p.x - lx, p.y - ly) < p.r * .28) continue; lx = p.x; ly = p.y; keep.push([p, i]); }
  for (const pass of [0, 1]) for (const [p, i] of keep) { const w = p.r * (.5 + p.age * .5), x = p.x + (h(i) - .5) * w, y = p.y + (h(i + .5) - .5) * w - p.age * p.r * .5, R = p.r * (pass ? 1.7 : 2.1) * (.8 + h(i + .2) * .5); c.globalAlpha = al * p.a * (pass ? 1 : .42) * (1 - p.age * h(i + .35) * .7) * (.55 + .45 * h(i + .6)); c.drawImage((pass ? light : dark)[(h(i + .8) * 8) | 0], x - R, y - R + (pass ? 0 : p.r * .35), R * 2, R * 2); }
  c.globalAlpha = 1;
}
export function bullet(c, x, y, a, L) {
  c.save(); c.translate(x, y); c.rotate(a); const w = L * .2, g = c.createLinearGradient(0, -w, 0, w); g.addColorStop(0, '#ffe2a8'); g.addColorStop(.3, '#d98a48'); g.addColorStop(.7, '#8a4a26'); g.addColorStop(1, '#3a1c10');
  const q = c.createRadialGradient(L * .35, 0, 0, L * .35, 0, L * 1.1); q.addColorStop(0, 'rgba(255,214,130,.55)'); q.addColorStop(1, 'rgba(255,190,90,0)'); c.fillStyle = q; c.fillRect(-L, -L * 1.4, L * 3, L * 2.8);
  c.fillStyle = g; c.beginPath(); c.moveTo(-L * .5, -w * .85); c.lineTo(-L * .3, -w); c.quadraticCurveTo(L * .3, -w, L * .55, 0); c.quadraticCurveTo(L * .3, w, -L * .3, w); c.lineTo(-L * .5, w * .85); c.closePath(); c.fill(); c.restore();
}
// k: 0..1 through the flash, s: size in pixels, seed: changes the spikes each shot
export function flash(c, x, y, k, s, seed) {
  const al = 1 - k * k; c.save(); c.translate(x, y); c.globalCompositeOperation = 'lighter'; const R = s * (1 + k * .5), g = c.createRadialGradient(0, 0, 0, 0, 0, R); g.addColorStop(0, `rgba(255,250,220,${al})`); g.addColorStop(.18, `rgba(255,206,96,${.85 * al})`); g.addColorStop(.5, `rgba(255,130,30,${.28 * al})`); g.addColorStop(1, 'rgba(255,90,10,0)'); c.fillStyle = g; c.fillRect(-R, -R, R * 2, R * 2);
  for (let i = 0; i < 11; i++) { const a = i / 11 * 6.283 + h(seed + i) * .5, L = R * (.45 + h(seed + i * 3.1) * .75), w = R * .055; c.fillStyle = `rgba(255,${215 + h(i) * 35 | 0},140,${al})`; c.beginPath(); c.moveTo(Math.cos(a) * L, Math.sin(a) * L); c.lineTo(-Math.sin(a) * w, Math.cos(a) * w); c.lineTo(Math.sin(a) * w, -Math.cos(a) * w); c.fill(); }
  c.restore();
}
// where the puffs go: closer together near the gun
export function* steps(D) { for (let d = 0; d < D; d += clamp(d * .014, .035, 1.6)) yield d; }
export const width = (d, age) => lerp(.03, .1, smooth(0, 12, d)) * (1 + age * 1.5);
