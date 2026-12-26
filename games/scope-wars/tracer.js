// The glowing streak your own bullet leaves, and the flash at the muzzle.
import { clamp, lerp, smooth } from './geo.js';
const h = (i) => { const t = Math.sin(i * 127.1) * 43758.5453; return t - Math.floor(t); };
// colour from the tail (0) to the front (1): dark ember, orange, yellow, white hot
const HEAT = [[0, 120, 38, 10], [.3, 226, 92, 24], [.55, 255, 158, 44], [.78, 255, 222, 92], [.92, 255, 250, 222], [1, 255, 255, 255]];
const heat = (u) => { let i = 1; while (i < HEAT.length - 1 && HEAT[i][0] < u) i++; const a = HEAT[i - 1], b = HEAT[i], t = clamp((u - a[0]) / (b[0] - a[0])); return [1, 2, 3].map((k) => lerp(a[k], b[k], t) | 0).join(','); };
// pts: [x, y] from the gun to the front, in pixels; tail: how much of it has burned out; w: half width at its thickest
export function streak(c, pts, al, tail, w) {
  const P = [], L = [0]; for (const p of pts) { const q = P[P.length - 1]; if (!q) P.push(p); else { const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d < 1.5) continue; const n = Math.ceil(d / 9); for (let i = 1; i <= n; i++) { P.push([lerp(q[0], p[0], i / n), lerp(q[1], p[1], i / n)]); L.push(L[L.length - 1] + d / n); } } }
  const len = L[L.length - 1]; if (P.length < 2) return; const U = L.map((l) => (l / len - tail) / (1 - tail)), wide = (u) => w * Math.pow(clamp(u), .75) * (1 - smooth(.86, 1, u) * .9);
  c.save(); c.lineCap = 'round'; for (const [k, a] of [[5.5, .07], [3.6, .13], [2.3, .26], [1, 1]]) for (let i = 1; i < P.length; i++) { const u = (U[i] + U[i - 1]) / 2; if (u <= 0) continue; c.strokeStyle = `rgba(${k > 1 ? '255,150,40' : heat(u)},${(al * a * smooth(0, .4, u)).toFixed(3)})`; c.lineWidth = Math.max(.8, wide(u) * 2 * k); c.lineCap = k > 1 ? 'butt' : 'round'; c.beginPath(); c.moveTo(P[i - 1][0], P[i - 1][1]); c.lineTo(P[i][0], P[i][1]); c.stroke(); }
  c.restore();
}
// k: 0..1 through the flash, s: size in pixels, seed: changes the spikes each shot
export function flash(c, x, y, k, s, seed) {
  const al = 1 - k * k; c.save(); c.translate(x, y); c.globalCompositeOperation = 'lighter'; const R = s * (1 + k * .5), g = c.createRadialGradient(0, 0, 0, 0, 0, R); g.addColorStop(0, `rgba(255,250,220,${al})`); g.addColorStop(.18, `rgba(255,206,96,${.85 * al})`); g.addColorStop(.5, `rgba(255,130,30,${.28 * al})`); g.addColorStop(1, 'rgba(255,90,10,0)'); c.fillStyle = g; c.fillRect(-R, -R, R * 2, R * 2);
  for (let i = 0; i < 11; i++) { const a = i / 11 * 6.283 + h(seed + i) * .5, L = R * (.45 + h(seed + i * 3.1) * .75), w = R * .055; c.fillStyle = `rgba(255,${215 + h(i) * 35 | 0},140,${al})`; c.beginPath(); c.moveTo(Math.cos(a) * L, Math.sin(a) * L); c.lineTo(-Math.sin(a) * w, Math.cos(a) * w); c.lineTo(Math.sin(a) * w, -Math.cos(a) * w); c.fill(); }
  c.restore();
}
// where the path is sampled: closer together near the gun
export function* steps(D) { for (let d = 0; d < D; d += clamp(d * .05, .1, 5)) yield d; yield D; }
