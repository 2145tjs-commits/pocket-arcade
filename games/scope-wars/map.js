// The corner map: a picture of the ground baked once per biome, then drawn around you every frame.
// Snipers only show when they give themselves away: a loud shot, or being marked.
import { ARENA, SEA_Y } from './world.js';
const HALF = 170, PX = 3; let pic = null, of = null; // pic covers ±170 m at 3 px per metre
const css = (c, m = 1) => `rgb(${c.map((x) => Math.max(0, Math.min(255, x * m * 255)) | 0).join(',')})`;
function bake(W) {
  const n = HALF, g = document.createElement('canvas'); g.width = g.height = n; const gx = g.getContext('2d'), im = gx.createImageData(n, n), M = W.def, lift = M.pal[0] + M.pal[1] + M.pal[2] < 1.1 ? 1.5 : 1.05;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = i * 2 - HALF + 1, z = j * 2 - HALF + 1, h = W.height(x, z), k = (j * n + i) * 4; let c; if (h < SEA_Y) { const d = Math.min(1, (SEA_Y - h) / 2); c = [.2 - d * .1, .44 - d * .14, .54 - d * .1]; } else { const q = W.normal(x, z), s = (.82 + (q[0] * -.55 + q[2] * -.55) * .9) * lift; c = W.groundColor(x, z).map((v) => v * s); } im.data[k] = c[0] * 255; im.data[k + 1] = c[1] * 255; im.data[k + 2] = c[2] * 255; im.data[k + 3] = 255; }
  gx.putImageData(im, 0, 0); pic = document.createElement('canvas'); pic.width = pic.height = HALF * 2 * PX; const c = pic.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(g, 0, 0, pic.width, pic.height); c.scale(PX, PX); c.translate(HALF, HALF);
  const dot = (x, z, r, f) => { c.fillStyle = f; c.beginPath(); c.arc(x, z, r, 0, 7); c.fill(); };
  for (const p of W.patches) if (p.c > .82) { c.globalAlpha = .3; dot(p.x, p.z, p.r, css(M.grassB, .8 * lift)); } c.globalAlpha = 1;
  for (const k of ['rockA', 'rockB', 'rockC']) for (const t of W.trees[k]) dot(t[0], t[2], t[3] * .9, 'rgba(70,68,64,.85)');
  const col = { pine: M.pineT, pineB: M.pineT, oak: M.oakS === 'dead' ? M.bark || [.4, .34, .28] : M.oakS === 'mush' ? [.2, .42, .8] : M.leaf[0], birch: M.birchS === 'mush' ? [.2, .42, .8] : M.birchS === 'coral' ? M.bush : M.birchS === 'cactus' ? [.3, .42, .22] : M.birchS === 'dead' ? [.4, .34, .28] : M.leaf[1] || M.leaf[0] };
  for (const [k, r] of [['bush', .9], ['birch', M.birchS ? 1 : 1.9], ['oak', M.oakS === 'dead' ? 1.3 : 3], ['pineB', 2.1], ['pine', 2.2]]) for (const t of W.trees[k]) { if (Math.hypot(t[0], t[2]) > HALF * 1.4) continue; const f = k === 'bush' ? M.bush : col[k]; dot(t[0] + .5, t[2] + .5, r * t[3], 'rgba(0,0,0,.28)'); dot(t[0], t[2], r * t[3], css(f, .82)); }
  for (const p of W.pads) { const s = { barn: [11, 15, '#a8452f'], cabin: [7, 6.5, '#8a6a48'], stand: [3.4, 3.4, '#c9b48c'], camp: [3, 3, '#6d7550'] }[p.type]; if (p.type === 'ruin') { c.strokeStyle = 'rgba(225,220,205,.85)'; c.lineWidth = 1; c.save(); c.translate(p.x, p.z); c.rotate(-p.yaw); c.strokeRect(-5.4, -5.4, 10.8, 10.8); c.restore(); } if (!s) continue; c.save(); c.translate(p.x, p.z); c.rotate(-p.yaw); c.fillStyle = 'rgba(0,0,0,.4)'; c.fillRect(-s[0] / 2 + .8, -s[1] / 2 + .8, s[0], s[1]); c.fillStyle = s[2]; c.fillRect(-s[0] / 2, -s[1] / 2, s[0], s[1]); c.strokeStyle = 'rgba(20,16,10,.7)'; c.lineWidth = .5; c.strokeRect(-s[0] / 2, -s[1] / 2, s[0], s[1]); c.beginPath(); c.moveTo(0, -s[1] / 2); c.lineTo(0, s[1] / 2); c.stroke(); c.restore(); }
  of = W;
}
// span: metres from the middle to the edge
export function drawMap(cv, W, me, yaw, acts, pings, now, big) {
  if (of !== W) bake(W); const px = Math.round(cv.clientWidth * Math.min(2, devicePixelRatio || 1)); if (!px) return; if (cv.width !== px) cv.width = cv.height = px;
  const c = cv.getContext('2d'), span = big ? HALF - 8 : 62, cx = big ? 0 : me.pos[0], cz = big ? 0 : me.pos[2], k = px / (span * 2), u = px / cv.clientWidth, X = (x) => (x - cx) * k + px / 2, Z = (z) => (z - cz) * k + px / 2;
  c.fillStyle = css(W.def.pal, .45); c.fillRect(0, 0, px, px); c.drawImage(pic, X(-HALF), Z(-HALF), HALF * 2 * k, HALF * 2 * k);
  // outside the hunting ground
  c.fillStyle = 'rgba(10,12,8,.55)'; c.beginPath(); c.rect(0, 0, px, px); c.moveTo(X(0) + ARENA * k, Z(0)); c.arc(X(0), Z(0), ARENA * k, Math.PI * 2, 0, true); c.fill('evenodd'); c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = 1.5 * u; c.beginPath(); c.arc(X(0), Z(0), ARENA * k, 0, 7); c.stroke();
  if (big) { c.font = `700 ${12 * u}px system-ui,sans-serif`; c.textAlign = 'center'; for (const l of W.labels) { c.lineWidth = 3 * u; c.strokeStyle = 'rgba(0,0,0,.7)'; c.strokeText(l.n, X(l.x), Z(l.z) - 9 * u); c.fillStyle = '#fff'; c.fillText(l.n, X(l.x), Z(l.z) - 9 * u); } }
  const blip = (p, a) => { let x = X(p[0]), z = Z(p[2]); const m = 7 * u, off = x < m || z < m || x > px - m || z > px - m; x = Math.max(m, Math.min(px - m, x)); z = Math.max(m, Math.min(px - m, z)); c.globalAlpha = a; c.fillStyle = '#ff4a2e'; c.strokeStyle = '#2a0800'; c.lineWidth = 1.5 * u; c.beginPath(); c.arc(x, z, (off ? 3.2 : 4.6) * u, 0, 7); c.fill(); c.stroke(); c.globalAlpha = 1; };
  for (const a of acts) { if (a === me || !a.alive) continue; if (pings > 0 || a.mark > 0) blip(a.pos, 1); else if (a.loudT !== undefined && now - a.loudT < 2.5) blip(a.loudP, 1 - (now - a.loudT) / 2.5); }
  // you: the view cone, then the arrow
  if (!me.alive) return; c.save(); c.translate(X(me.pos[0]), Z(me.pos[2])); c.rotate(-yaw); const R = 34 * u, g = c.createRadialGradient(0, 0, 0, 0, 0, R); g.addColorStop(0, 'rgba(255,255,255,.5)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, R, -Math.PI / 2 - .6, -Math.PI / 2 + .6); c.fill();
  c.fillStyle = '#ffd34d'; c.strokeStyle = '#1c1400'; c.lineWidth = 1.6 * u; c.lineJoin = 'round'; c.beginPath(); c.moveTo(0, -8 * u); c.lineTo(5.6 * u, 6 * u); c.lineTo(0, 3 * u); c.lineTo(-5.6 * u, 6 * u); c.closePath(); c.fill(); c.stroke(); c.restore();
}
