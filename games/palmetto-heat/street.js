// Street furniture you can bump into, and the rubbish around it: solid lamp posts and trash cans that a fast car knocks
// flat, chain-link gates across alleys, iron fences and gates round the mansions, and litter that cars and feet stir up.
import * as THREE from "./vendor/three.module.js";
import { mergeGeometries } from "../stormfall/vendor/utils/BufferGeometryUtils.js";
const rng = (s) => () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const B = 60, SW = 2.6, UP = new THREE.Vector3(0, 1, 0);
const tex = (w, h, draw, repeat) => { const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d")); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
const tint = (g, c) => { g = g.index ? g.toNonIndexed() : g; const k = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([k.r, k.g, k.b], i * 3); g.setAttribute("color", new THREE.BufferAttribute(a, 3)); return g; };
const bx = (w, h, d, x, y, z, c) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return tint(g, c); };
const cyl = (a, b, h, n, x, y, z, c) => { const g = new THREE.CylinderGeometry(a, b, h, n); g.translate(x, y, z); return tint(g, c); };

// eight kinds of flat rubbish
const CELLS = [[0.52, 0.4], [0.2, 0.28], [0.26, 0.26], [0.4, 0.4], [0.2, 0.28], [0.62, 0.5], [0.6, 0.6], [0.34, 0.3]];
function litterAtlas(g) {
  const r = rng(9), at = (k, f) => { g.save(); g.translate((k % 4) * 256, Math.floor(k / 4) * 256); g.beginPath(); g.rect(2, 2, 252, 252); g.clip(); f(); g.restore(); };
  const torn = (c, m = 14) => { g.fillStyle = c; g.beginPath(); for (const [x0, y0, x1, y1] of [[m, m, 256 - m, m], [256 - m, m, 256 - m, 256 - m], [256 - m, 256 - m, m, 256 - m], [m, 256 - m, m, m]]) for (let k = 0; k < 9; k++) g.lineTo(x0 + ((x1 - x0) * k) / 9 + (r() - 0.5) * 9, y0 + ((y1 - y0) * k) / 9 + (r() - 0.5) * 9); g.fill(); };
  const creases = (n) => { for (let k = 0; k < n; k++) { const x = r() * 256, y = r() * 256, a = r() * 6; for (const [o, c] of [[0, "rgba(0,0,0,0.2)"], [2, "rgba(255,255,255,0.3)"]]) { g.strokeStyle = c; g.lineWidth = 2; g.beginPath(); g.moveTo(x + o, y + o); g.lineTo(x + o + Math.cos(a) * 130, y + o + Math.sin(a) * 130); g.stroke(); } } g.globalCompositeOperation = "source-atop"; for (let k = 0; k < 5; k++) { const x = r() * 256, y = r() * 256, G = g.createRadialGradient(x, y, 2, x, y, 60); G.addColorStop(0, "rgba(70,50,25,0.35)"); G.addColorStop(1, "rgba(70,50,25,0)"); g.fillStyle = G; g.fillRect(0, 0, 256, 256); } g.globalCompositeOperation = "source-over"; };
  at(0, () => { torn("#ddd8c8"); g.fillStyle = "#1c1c1c"; g.font = "900 27px Georgia, serif"; g.textAlign = "center"; g.fillText("SOLACE SUN", 128, 50); g.fillRect(28, 58, 200, 3); g.fillStyle = "#777"; g.fillRect(30, 70, 92, 70); g.fillStyle = "#555"; for (let y = 72; y < 232; y += 8) { if (y > 145) g.fillRect(30, y, 86 + r() * 8, 3); g.fillRect(134, y, 84 + r() * 10, 3); } creases(5); });
  at(1, () => { torn("#f4c531", 16); g.fillStyle = "#c22a52"; g.font = "900 40px sans-serif"; g.textAlign = "center"; g.fillText("GATOR", 128, 80); g.fillText("FEST", 128, 122); g.fillStyle = "#222"; g.font = "700 18px sans-serif"; g.fillText("LIVE BANDS · AIRBOATS", 128, 160); for (let k = 0; k < 4; k++) g.fillRect(56, 178 + k * 12, 144, 4); creases(6); });
  at(2, () => { g.save(); g.translate(128, 128); g.rotate(0.3); g.translate(-128, -128); torn("#efe6d2", 34); g.fillStyle = "#e2492f"; for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) if ((x + y) % 2) g.fillRect(40 + x * 36, 40 + y * 36, 34, 34); creases(9); g.restore(); });
  at(3, () => { g.fillStyle = "#b98a57"; g.fillRect(16, 16, 224, 224); g.fillStyle = "#e9dcc3"; g.fillRect(26, 26, 204, 204); g.fillStyle = "#c93a28"; g.font = "900 46px sans-serif"; g.textAlign = "center"; g.fillText("PIZZA", 128, 118); g.beginPath(); g.moveTo(128, 200); g.lineTo(90, 138); g.lineTo(166, 138); g.fill(); g.fillStyle = "#f3c04b"; g.beginPath(); g.arc(120, 154, 7, 0, 7); g.arc(138, 162, 6, 0, 7); g.fill(); creases(3); });
  at(4, () => { torn("#2d6fd6", 20); g.fillStyle = "#ffd84f"; g.beginPath(); g.ellipse(128, 118, 78, 44, -0.2, 0, 7); g.fill(); g.fillStyle = "#c22a2a"; g.font = "italic 900 38px sans-serif"; g.textAlign = "center"; g.fillText("CRUNZ", 128, 130); g.fillStyle = "rgba(255,255,255,0.5)"; g.fillRect(22, 22, 212, 9); g.fillRect(22, 226, 212, 9); creases(12); });
  at(5, () => { torn("#a57c4f", 12); g.strokeStyle = "rgba(70,45,20,0.5)"; g.lineWidth = 1.5; for (let x = 16; x < 244; x += 7) { g.beginPath(); g.moveTo(x, 14); g.lineTo(x, 242); g.stroke(); } g.fillStyle = "rgba(230,215,180,0.75)"; g.fillRect(12, 116, 232, 24); creases(4); });
  at(6, () => { for (let k = 0; k < 26; k++) { g.save(); g.translate(30 + r() * 196, 30 + r() * 196); g.rotate(r() * 6); g.fillStyle = ["#7a6a2c", "#8c5a24", "#5d6b2a", "#a1762f", "#4f4a22"][Math.floor(r() * 5)]; g.beginPath(); g.ellipse(0, 0, 15 + r() * 9, 4 + r() * 4, 0, 0, 7); g.fill(); g.restore(); } });
  at(7, () => { g.fillStyle = "rgba(235,240,242,0.82)"; g.beginPath(); for (let k = 0; k < 22; k++) { const a = (k / 22) * 6.283, d = 78 + r() * 38; g.lineTo(128 + Math.cos(a) * d, 128 + Math.sin(a) * d * 0.85); } g.fill(); g.fillStyle = "#d8322e"; g.font = "900 26px sans-serif"; g.textAlign = "center"; g.fillText("THANK YOU", 128, 122); g.fillText("THANK YOU", 128, 150); creases(12); });
}

export function makeStreet(scene, H) {
  const { blocks, alleys, lamps, solidAt, inWater, addCollider, playerPos, vehicles, peds, sfx, note } = H, r = rng(8086);
  const M = new THREE.Matrix4(), M2 = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(), AX = new THREE.Vector3();

  // ---------- things a car can knock flat ----------
  const breakables = [];
  const post = (x, z, rad, smash, meshes, k, yaw, kind) => { const b = { x, z, r: rad, r0: rad, smash, meshes, k, yaw, kind, fall: 0, vf: 0, dir: 0, ox: 0, oz: 0, vx: 0, vz: 0, down: false, on(v, sp) { b.r = -99; b.down = true; b.vf = 0.8 + sp * 0.1; b.dir = Math.atan2(v.vz, v.vx); const k2 = kind === "can" ? 0.75 : 0.12; b.vx = v.vx * k2; b.vz = v.vz * k2; sfx(kind, x, z, sp); if (kind === "can") spill(b); } }; addCollider(b); breakables.push(b); return b; };
  const pose = (b) => { AX.set(Math.sin(b.dir), 0, -Math.cos(b.dir)); Q.setFromAxisAngle(AX, -b.fall); Q2.setFromAxisAngle(UP, b.yaw); Q.multiply(Q2); M.compose(V.set(b.x + b.ox, b.kind === "can" ? Math.sin(b.fall) * 0.3 : 0.1 * Math.sin(b.fall), b.z + b.oz), Q, S.set(1, 1, 1)); for (const m of b.meshes) { m.setMatrixAt(b.k, M); m.instanceMatrix.needsUpdate = true; } };
  lamps.spots.forEach(([x, z, yaw], k) => post(x, z, 0.15, 10, [lamps.poles, lamps.heads], k, yaw, "lamp"));
  const cans = [];
  for (const b of blocks) { if (b.type === "airport" || b.type === "estate" || b.district === "isle") continue; const n = b.district === "glades" ? 1 : 3, q = r() * 4; for (let k = 0; k < n; k++) { const s = (q + k * 1.37) % 4, t = 9 + r() * (b.S - 18), e = 0.55, [x, z] = s < 1 ? [b.x0 + t, b.z0 + e] : s < 2 ? [b.x0 + b.S - e, b.z0 + t] : s < 3 ? [b.x0 + t, b.z0 + b.S - e] : [b.x0 + e, b.z0 + t]; if (!inWater(x, z)) cans.push([x, z, r() * 6]); } }
  { const parts = [cyl(0.3, 0.25, 0.82, 14, 0, 0.45, 0, "#2f4a3c"), cyl(0.33, 0.33, 0.06, 14, 0, 0.88, 0, "#1d2b24"), cyl(0.27, 0.27, 0.05, 14, 0, 0.04, 0, "#1d2b24")]; for (let k = 0; k < 14; k++) { const a = (k / 14) * 6.283; parts.push(bx(0.03, 0.8, 0.03, Math.cos(a) * 0.29, 0.46, Math.sin(a) * 0.29, "#3f6350")); }
    for (const [x, y, z, s, c] of [[0.05, 0.93, 0.04, 0.17, "#e6e1d3"], [-0.12, 0.94, -0.06, 0.12, "#c23b3b"], [0.1, 0.95, -0.13, 0.1, "#efe9da"], [-0.05, 0.97, 0.13, 0.1, "#3a6fc4"]]) { const g = new THREE.IcosahedronGeometry(s, 1); g.scale(1, 0.75, 1); g.translate(x, y, z); parts.push(tint(g, c)); }
    const m = new THREE.InstancedMesh(mergeGeometries(parts.map((g) => (g.deleteAttribute("uv"), g))), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.2 }), cans.length); m.castShadow = m.receiveShadow = true; m.userData.noShadow = true; m.frustumCulled = false; scene.add(m);
    cans.forEach(([x, z, a], k) => pose(post(x, z, 0.34, 6, [m], k, a, "can"))); }

  // ---------- fences and gates ----------
  const bars = new Map(), gates = [], fixed = [];
  const key = (x, z) => Math.floor(x / B) + "," + Math.floor(z / B);
  const addBar = (s) => { const seen = new Set(); for (const [x, z] of [[s.ax, s.az], [s.bx, s.bz], [(s.ax + s.bx) / 2, (s.az + s.bz) / 2]]) for (const [i, j] of [[-3, -3], [3, 3], [-3, 3], [3, -3]]) { const k = key(x + i, z + j); if (seen.has(k)) continue; seen.add(k); if (!bars.has(k)) bars.set(k, []); bars.get(k).push(s); } if (!s.leaf) fixed.push(s); return s; };
  const wire = new THREE.MeshStandardMaterial({ map: tex(128, 128, (g) => { g.lineWidth = 5; for (const [c, o] of [["#5f676b", 1.5], ["#b9c1c4", 0]]) { g.strokeStyle = c; for (let k = -128; k <= 256; k += 32) { g.beginPath(); g.moveTo(k + o, o); g.lineTo(k + 128 + o, 128 + o); g.moveTo(k + o, 128 + o); g.lineTo(k + 128 + o, o); g.stroke(); } g.lineWidth = 3; } }, true), transparent: true, alphaTest: 0.12, side: THREE.DoubleSide, roughness: 0.45, metalness: 0.5, depthWrite: false });
  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.45 });
  const strip = (g) => { g.deleteAttribute("uv"); return g; };
  const mesh = (parts, mat) => { const m = new THREE.Mesh(mergeGeometries(parts), mat); m.userData.noShadow = true; m.castShadow = m.receiveShadow = true; return m; };
  function chain(len, h, y = 0) { const g = new THREE.PlaneGeometry(len, h), u = g.attributes.uv; for (let k = 0; k < u.count; k++) u.setXY(k, u.getX(k) * len * 3, u.getY(k) * h * 3); g.translate(len / 2, y + h / 2, 0); return g; }
  // one swinging leaf, hinged at its own origin and reaching along +x
  function leafMesh(len, iron) {
    const G = new THREE.Group(), p = [], c = iron ? "#15171a" : "#9aa3a6", h = iron ? 2.3 : 2.15; for (const [x, y, w, t] of [[len / 2, 0.14, len, 0.055], [len / 2, h, len, 0.055], [len / 2, h * 0.52, len, 0.045]]) p.push(strip(bx(w, t, t, x, y, 0, c))); for (const x of [0.03, len - 0.03]) p.push(strip(bx(0.055, h - 0.1, 0.055, x, h / 2 + 0.06, 0, c)));
    if (iron) { for (let x = 0.2; x < len - 0.1; x += 0.17) { const up = 0.25 * Math.sin((x / len) * Math.PI * 0.5); p.push(strip(bx(0.026, h + up, 0.026, x, (h + up) / 2 + 0.1, 0, c)), strip(cyl(0.001, 0.03, 0.12, 5, x, h + up + 0.15, 0, "#c9a64a"))); } } else { p.push(strip(bx(0.2, 0.14, 0.09, len - 0.12, h * 0.52, 0, "#5a3a22"))); const w = new THREE.Mesh(chain(len, h - 0.15, 0.12), wire); w.userData.noShadow = true; G.add(w); }
    G.add(mesh(p, metal)); return G;
  }
  // a gateway centred at x,z whose line runs along angle `a`
  function gateway(x, z, a, width, iron) {
    const ux = Math.cos(a), uz = Math.sin(a), g = { x, z, a, width, iron, open: 0, t: 0, leaves: [], parts: [] };
    for (const s of [-1, 1]) { const hx = x + (ux * width * s) / 2, hz = z + (uz * width * s) / 2, len = width / 2 - 0.03, base = s < 0 ? a : a + Math.PI, m = leafMesh(len, iron); m.position.set(hx, 0, hz); m.rotation.y = -base; scene.add(m); g.leaves.push({ s, hx, hz, len, base, ang: 0, want: 0, broken: false, m, bar: addBar({ leaf: true, g, ax: hx, az: hz, bx: hx + Math.cos(base) * len, bz: hz + Math.sin(base) * len, h: 2.2 }) }); g.leaves[g.leaves.length - 1].bar.l = g.leaves[g.leaves.length - 1]; }
    gates.push(g); return g;
  }
  const nearAlley = (x, z, d) => alleys.colliders.some((c) => Math.hypot(c.x - x, c.z - z) < d);
  { const poles = [], links = [];
    for (const A of alleys.list) {
      if (r() > (A.b.district === "glades" ? 0.25 : 0.42)) continue; const L = A.v ? A.d : A.w; let t = null; for (const f of r() < 0.5 ? [0.16, 0.22, 0.8, 0.86] : [0.84, 0.78, 0.2, 0.14]) { const x = A.v ? A.x + A.w / 2 : A.x + L * f, z = A.v ? A.z + L * f : A.z + A.d / 2; if (!nearAlley(x, z, 4.3)) { t = f; break; } } if (t === null) continue;
      const W = A.v ? A.w : A.d, x = A.v ? A.x + W / 2 : A.x + L * t, z = A.v ? A.z + L * t : A.z + W / 2, a = A.v ? 0 : Math.PI / 2, ux = Math.cos(a), uz = Math.sin(a), gap = 4.3; gateway(x, z, a, gap, false);
      for (const s of [-1, 1]) { const p = (d) => [x + ux * d * s, z + uz * d * s], [ax, az] = p(gap / 2), [bx2, bz2] = p(W / 2); addBar({ ax, az, bx: bx2, bz: bz2, h: 2.4 }); poles.push(strip(cyl(0.05, 0.05, 2.45, 8, ax, 1.22, az, "#8d969a")), strip(cyl(0.065, 0.02, 0.08, 8, ax, 2.48, az, "#aab2b5"))); const g = chain(W / 2 - gap / 2, 2.3); g.rotateY(-(s < 0 ? a + Math.PI : a)); g.translate(ax, 0.05, az); links.push(g); }
    }
    if (poles.length) scene.add(mesh(poles, metal), mesh(links, wire)); }
  for (const b of blocks) if (b.type === "estate") { // low wall, iron railings, stone pillars
    const L = b.lot, e = 0.35, x0 = L.x + e, x1 = L.x + L.w - e, z0 = L.z + e, z1 = L.z + L.d - e, cx = L.x + L.w / 2, G = 5.6, p = [], runs = [[x0, z0, cx - G / 2 - 0.3, z0], [cx + G / 2 + 0.3, z0, x1, z0], [x0, z0, x0, z1], [x1, z0, x1, z1], [x0, z1, x1, z1]];
    for (const [ax, az, bx2, bz2] of runs) { addBar({ ax, az, bx: bx2, bz: bz2, h: 2.4 }); const lx = bx2 - ax, lz = bz2 - az, len = Math.hypot(lx, lz), v = lz > lx; p.push(strip(bx(v ? 0.3 : len, 0.5, v ? len : 0.3, (ax + bx2) / 2, 0.25, (az + bz2) / 2, "#d9d0bd")), strip(bx(v ? 0.38 : len, 0.07, v ? len : 0.38, (ax + bx2) / 2, 0.53, (az + bz2) / 2, "#c3b8a2"))); for (const y of [0.72, 2.0]) p.push(strip(bx(v ? 0.04 : len, 0.045, v ? len : 0.04, (ax + bx2) / 2, y, (az + bz2) / 2, "#15171a")));
      for (let d = 0.2; d < len; d += 0.24) p.push(strip(bx(0.026, 1.7, 0.026, ax + (lx * d) / len, 1.4, az + (lz * d) / len, "#15171a"))); for (let k = 0; k <= Math.floor(len / 6); k++) { const d = (len * k) / Math.max(1, Math.floor(len / 6)), x = ax + (lx * d) / len, z = az + (lz * d) / len; p.push(strip(bx(0.44, 2.3, 0.44, x, 1.15, z, "#d9d0bd")), strip(bx(0.58, 0.12, 0.58, x, 2.34, z, "#c3b8a2"))); addCollider({ x, z, r: 0.3 }); } }
    for (const s of [-1, 1]) { const x = cx + s * (G / 2 + 0.3); p.push(strip(bx(0.62, 2.8, 0.62, x, 1.4, z0, "#e2d9c6")), strip(bx(0.78, 0.14, 0.78, x, 2.86, z0, "#c3b8a2")), strip(cyl(0.16, 0.16, 0.32, 10, x, 3.08, z0, "#fff1c8"))); addCollider({ x, z: z0, r: 0.4 }); }
    scene.add(mesh(p, metal)); gateway(cx, z0, 0, G, true);
  }
  const setLeaf = (l) => { const a = l.base + l.ang * -l.s; l.m.rotation.y = -a; l.bar.bx = l.hx + Math.cos(a) * l.len; l.bar.bz = l.hz + Math.sin(a) * l.len; };
  function swing(g, from, on, auto) { const n = [-Math.sin(g.a), Math.cos(g.a)], sd = (from.x - g.x) * n[0] + (from.z - g.z) * n[1] > 0 ? 1 : -1; if (g.open === (on ? 1 : 0)) { if (on && auto) g.t = 5; return; } g.open = on ? 1 : 0; g.t = auto ? 5 : 0; for (const l of g.leaves) l.want = on ? sd * 1.65 : 0; sfx(on ? "gate" : "gateShut", g.x, g.z, 5); }
  function burst(l, v, sp) { l.broken = true; l.vx = v.vx * 0.7; l.vz = v.vz * 0.7; l.vy = 2 + sp * 0.12; l.y = 0; l.sp = (Math.random() - 0.5) * 8; l.tip = 0; sfx("gateBurst", l.hx, l.hz, sp); }
  // fences and closed gates stop people and cars. Returns how hard the hit was
  function hit(o, rad, e, high) {
    const list = bars.get(key(o.x, o.z)); if (!list) return 0; let out = 0;
    for (const s of list) { const l = s.l; if (high > s.h || (l && (l.broken || Math.abs(l.ang - l.want) > 0.08 || (l.want && o.K)))) continue;
      const lx = s.bx - s.ax, lz = s.bz - s.az, t = Math.max(0, Math.min(1, ((o.x - s.ax) * lx + (o.z - s.az) * lz) / (lx * lx + lz * lz))), px = s.ax + lx * t, pz = s.az + lz * t; let dx = o.x - px, dz = o.z - pz; const d = Math.hypot(dx, dz), m = rad + 0.06; if (d >= m) continue; if (d < 1e-4) { dx = -lz; dz = lx; const q = Math.hypot(dx, dz); dx /= q; dz /= q; } else { dx /= d; dz /= d; }
      const vn = o.vx * dx + o.vz * dz;
      if (l && o.K && !l.want) { if (-vn > 7) { for (const q of s.g.leaves) if (!q.broken && (q === l || -vn > 13)) burst(q, o, -vn); o.vx *= 0.82; o.vz *= 0.82; if (o.sp) o.sp *= 0.82; out = Math.max(out, 13); continue; } if (-vn > 0.6) { swing(s.g, o, true, true); } } // ram it, or nose it open
      o.x = px + dx * m; o.z = pz + dz * m; if (vn < 0) { o.vx -= (1 + e) * vn * dx; o.vz -= (1 + e) * vn * dz; out = Math.max(out, -vn); if (-vn > 2 && !o.K && l) sfx("rattle", o.x, o.z, 2); } }
    return out;
  }
  const fenced = (x, z, m) => { for (const s of bars.get(key(x, z)) || []) { if (s.leaf) continue; const lx = s.bx - s.ax, lz = s.bz - s.az, t = Math.max(0, Math.min(1, ((x - s.ax) * lx + (z - s.az) * lz) / (lx * lx + lz * lz || 1))); if (Math.hypot(x - s.ax - lx * t, z - s.az - lz * t) < m) return true; } return false; };

  // ---------- litter ----------
  const FLAT = 4200, BITS = 700, heap = new Map(), moving = new Set(); let shown = [], here = "";
  const flatGeo = (() => { const g = new THREE.PlaneGeometry(1, 1, 3, 3); g.rotateX(-Math.PI / 2); const p = g.attributes.position; for (let k = 0; k < p.count; k++) p.setY(k, 0.05 * Math.pow(Math.abs(p.getX(k) + p.getZ(k) * 0.6), 2) + 0.03 * Math.abs(Math.sin(p.getX(k) * 7 + p.getZ(k) * 5))); g.computeVertexNormals(); return g; })();
  const cellAttr = new THREE.InstancedBufferAttribute(new Float32Array(FLAT), 1); flatGeo.setAttribute("aCell", cellAttr);
  const flatMat = new THREE.MeshStandardMaterial({ map: tex(1024, 512, litterAtlas), alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.9 });
  flatMat.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float aCell;").replace("#include <uv_vertex>", "#include <uv_vertex>\nvMapUv = (vec2(mod(aCell, 4.), 1. - floor(aCell / 4.)) + uv) / vec2(4., 2.);"); }; flatMat.customProgramCacheKey = () => "ph-litter";
  const inst = (g, m, n) => { const o = new THREE.InstancedMesh(g, m, n); o.count = 0; o.frustumCulled = false; o.userData.noShadow = true; o.receiveShadow = true; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(o); return o; };
  const bitMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.25 }), merge = (l) => mergeGeometries(l.map((g) => strip(g)));
  const lay = (g) => { g.rotateZ(Math.PI / 2); return g; };
  const KIND = [ // cans, bottles, cups and balled-up paper, lying on their sides
    { m: inst(lay(merge([cyl(0.042, 0.042, 0.13, 10, 0, 0, 0, "#c8202c"), cyl(0.043, 0.043, 0.03, 10, 0, 0.01, 0, "#f3f3f3"), cyl(0.036, 0.042, 0.012, 10, 0, 0.07, 0, "#c9ced1")])), bitMat, BITS), y: 0.042, roll: true },
    { m: inst(lay(merge([cyl(0.045, 0.045, 0.19, 10, 0, 0, 0, "#3f7f45"), cyl(0.018, 0.043, 0.08, 10, 0, 0.13, 0, "#3f7f45"), cyl(0.018, 0.018, 0.05, 8, 0, 0.19, 0, "#4c9152"), cyl(0.047, 0.047, 0.08, 10, 0, -0.01, 0, "#e8dfc6")])), bitMat, BITS), y: 0.045, roll: true },
    { m: inst(lay(merge([cyl(0.062, 0.043, 0.17, 12, 0, 0, 0, "#f2efe8"), cyl(0.0585, 0.051, 0.07, 12, 0, 0.005, 0, "#1f9c8f"), cyl(0.066, 0.066, 0.014, 12, 0, 0.09, 0, "#dfe3e6"), cyl(0.006, 0.006, 0.12, 5, 0.02, 0.14, 0, "#e0405a")])), bitMat, BITS), y: 0.06, roll: true },
    { m: inst((() => { const g = new THREE.IcosahedronGeometry(0.075, 1), p = g.attributes.position; for (let k = 0; k < p.count; k++) { const n = 0.8 + 0.25 * Math.abs(Math.sin(p.getX(k) * 91 + p.getY(k) * 57 + p.getZ(k) * 73)); p.setXYZ(k, p.getX(k) * n, p.getY(k) * n, p.getZ(k) * n); } g.computeVertexNormals(); return strip(tint(g, "#e9e4d6")); })(), bitMat, BITS), y: 0.06 },
  ];
  const flat = inst(flatGeo, flatMat, FLAT);
  function put(it) { // write one piece's matrix
    if (it.at < 0) return; const f = it.k < 8, D = f ? CELLS[it.k] : null; Q.setFromAxisAngle(UP, it.a); if (it.tip) { Q2.setFromAxisAngle(AX.set(1, 0, 0), it.tip); Q.multiply(Q2); } M.compose(V.set(it.x, (f ? 0.024 + it.lift : KIND[it.k - 8].y + 0.01) + it.y, it.z), Q, f ? S.set(D[0] * it.s, it.s * 0.8, D[1] * it.s) : S.setScalar(it.s * 1.15)); const m = f ? flat : KIND[it.k - 8].m; m.setMatrixAt(it.at, M); m.instanceMatrix.needsUpdate = true; }
  const piece = (q, x, z, k) => ({ x, z, y: 0, k: k ?? (q() < 0.72 ? Math.floor(q() * 8) : 8 + Math.floor(q() * 4)), a: q() * 6.28, tip: 0, s: 0.95 + q() * 0.55, lift: q() * 0.012, at: -1, vx: 0, vz: 0, vy: 0 });
  function pileOf(b) {
    const id = b.i + "," + b.j; let l = heap.get(id); if (l) return l; l = []; heap.set(id, l); const q = rng(b.i * 7331 + b.j * 191 + 5), amt = { core: 1, downtown: 1, east: 0.65, glades: 0.5, estate: 0.08, airport: 0.08, isle: 0.25 }[b.district] ?? 0.8;
    const add = (x, z, k) => { if (!solidAt(x, z) && !inWater(x, z)) l.push(piece(q, x, z, k)); }, side = (d, t) => { const s = Math.floor(q() * 4); return s === 0 ? [b.x0 + t, b.z0 + d] : s === 1 ? [b.x0 + b.S - d, b.z0 + t] : s === 2 ? [b.x0 + t, b.z0 + b.S - d] : [b.x0 + d, b.z0 + t]; };
    for (let k = 0; k < 78 * amt; k++) { const c = q() * b.S, n = q() < 0.3 ? 3 : 1; for (let j = 0; j < n; j++) { const [x, z] = side(-0.12 - q() * q() * 1.3, c + (q() - 0.5) * n); add(x, z); } } // blown into the gutters
    for (let k = 0; k < 64 * amt; k++) { const [x, z] = side(q() * SW, q() * b.S); add(x, z); }
    for (const [x, z] of cans) if (Math.floor(x / B) === b.i && Math.floor(z / B) === b.j) for (let k = 0; k < 6; k++) { const a = q() * 6.3, d = 0.4 + q() * 0.9; add(x + Math.cos(a) * d, z + Math.sin(a) * d); }
    for (const A of b.alleys || []) for (let k = 0; k < 64 * amt; k++) { const o = q() < 0.7 ? (q() < 0.5 ? q() * 1.1 : 5 - q() * 1.1) : q() * 5, t = q() * (A.v ? A.d : A.w); add(A.x + (A.v ? o : t), A.z + (A.v ? t : o)); }
    if (b.type === "park" && b.district !== "isle") for (let k = 0; k < 16; k++) add(b.lot.x + q() * b.lot.w, b.lot.z + q() * b.lot.d); return l;
  }
  function refill(P) {
    for (const it of shown) it.at = -1; shown = []; const i = Math.floor(P.x / B), j = Math.floor(P.z / B), n = [0, 0, 0, 0, 0], bl = blocks.filter((b) => Math.abs(b.i - i) <= 2 && Math.abs(b.j - j) <= 2).sort((a, b) => Math.hypot(a.i - i, a.j - j) - Math.hypot(b.i - i, b.j - j));
    for (const b of bl) for (const it of pileOf(b)) { const m = it.k < 8 ? 0 : it.k - 7; if (n[m] >= (m ? BITS : FLAT)) continue; it.at = n[m]++; if (!m) cellAttr.setX(it.at, it.k); shown.push(it); put(it); } flat.count = n[0]; for (let k = 0; k < 4; k++) KIND[k].m.count = n[k + 1]; cellAttr.needsUpdate = true;
  }
  const pilesAt = (x, z) => { const s = new Set(); for (const a of [-3, 3]) for (const c of [-3, 3]) { const l = heap.get(key(x + a, z + c)); if (l) s.add(l); } return s; };
  function spill(b) { const l = heap.get(key(b.x, b.z)); if (!l) return; for (let k = 0; k < 9; k++) { const it = piece(Math.random, b.x, b.z); it.vx = b.vx * (0.3 + Math.random() * 0.8) + (Math.random() - 0.5) * 3; it.vz = b.vz * (0.3 + Math.random() * 0.8) + (Math.random() - 0.5) * 3; it.vy = 1 + Math.random() * 2; it.y = 0.4; if (l.length < 600) { l.push(it); moving.add(it); } } here = ""; }
  let stirT = 0, gust = 3, nearGate = null;
  function update(dt) {
    const P = playerPos(), k0 = key(P.x, P.z); if (k0 !== here) { here = k0; refill(P); }
    // cars drag paper along behind them and feet kick cans
    stirT -= dt; if (stirT <= 0) { stirT = 0.05; for (const v of vehicles) { const sp = Math.hypot(v.vx, v.vz); if (sp < 6 || (v.y || 0) > 1 || Math.abs(v.x - P.x) > 75 || Math.abs(v.z - P.z) > 75) continue; for (const l of pilesAt(v.x, v.z)) for (const it of l) { const dx = it.x - v.x, dz = it.z - v.z, d = dx * dx + dz * dz; if (d > 7.5 || it.y > 0.5) continue; const f = (it.k < 8 ? 0.42 : 0.3) * (0.5 + Math.random() * 0.7); it.vx = v.vx * f + dx * 0.9; it.vz = v.vz * f + dz * 0.9; if (it.k < 8) it.vy = 0.8 + Math.random() * Math.min(3, sp * 0.12); moving.add(it); } }
      if (P === H.player && (P.base || 0) < 0.5) { const sp = Math.hypot(P.vx, P.vz); if (sp > 1) for (const l of pilesAt(P.x, P.z)) for (const it of l) if (it.y < 0.2 && Math.abs(it.x - P.x) < 0.42 && Math.abs(it.z - P.z) < 0.42) { const roll = it.k >= 8; it.vx = P.vx * (roll ? 1.25 : 0.35) + (Math.random() - 0.5); it.vz = P.vz * (roll ? 1.25 : 0.35) + (Math.random() - 0.5); if (!roll) it.vy = 0.5; moving.add(it); if (roll && it.k < 10) sfx("clink", it.x, it.z, sp); } } }
    gust -= dt; if (gust <= 0 && shown.length) { gust = 0.6 + Math.random() * 2; const it = shown[Math.floor(Math.random() * shown.length)]; if (it.k < 8 && it.k !== 3 && it.k !== 5) { it.vx = 1.5 + Math.random(); it.vz = 0.6 + Math.random(); it.vy = 0.7; moving.add(it); } } // a bit of sea breeze
    for (const it of moving) { const f = it.k < 8, dr = Math.exp(-(f ? 1.7 : 1.1) * dt), x = it.x, z = it.z; it.x += it.vx * dt; it.z += it.vz * dt; if (solidAt(it.x, it.z) || inWater(it.x, it.z)) { it.x = x; it.z = z; it.vx *= -0.3; it.vz *= -0.3; } it.vx *= dr; it.vz *= dr; it.y += it.vy * dt; it.vy -= (f ? 2.6 : 9) * dt; const sp = Math.hypot(it.vx, it.vz); if (it.y <= 0) { it.y = 0; it.vy = f && sp > 2 ? 0.5 : 0; }
      if (f) { it.a += sp * dt * 1.4; it.tip = it.y > 0.02 ? Math.sin(it.a * 3) * Math.min(0.9, it.y * 1.6) : 0; } else if (KIND[it.k - 8].roll) it.a += wrap(Math.atan2(-it.vz, it.vx) + Math.PI / 2 - it.a) * Math.min(1, dt * 8); else it.a += sp * dt * 5; if (sp < 0.12 && it.y === 0) { it.vx = it.vz = it.vy = it.tip = 0; moving.delete(it); } put(it); }
    // knocked-over posts and cans
    for (const b of breakables) if (b.down) { const end = Math.PI / 2 - (b.kind === "lamp" ? 0.02 : 0); if (b.fall < end) { b.vf += (b.kind === "lamp" ? 3.2 : 9) * Math.sin(b.fall + 0.25) * dt; b.fall += b.vf * dt; if (b.fall >= end) { b.fall = end; if (b.vf > 1.2) { sfx(b.kind === "lamp" ? "lampDown" : "can", b.x, b.z, 8); } b.vf = 0; } b.live = true; } const s = Math.hypot(b.vx, b.vz); if (s > 0.1) { b.ox += b.vx * dt; b.oz += b.vz * dt; const q = Math.exp(-2.4 * dt); b.vx *= q; b.vz *= q; if (solidAt(b.x + b.ox, b.z + b.oz)) b.vx = b.vz = 0; b.live = true; if (b.kind === "can") b.yaw += s * dt * 2; } if (b.live) { b.live = false; pose(b); }
      if (Math.abs(b.x - P.x) > 200 || Math.abs(b.z - P.z) > 200) { b.down = false; b.fall = b.ox = b.oz = b.vx = b.vz = 0; b.r = b.r0; pose(b); } } // the city mends itself once you're away
    nearGate = null; let bd = 2.9;
    for (const g of gates) { const d = Math.hypot(g.x - P.x, g.z - P.z), vis = d < 150; for (const l of g.leaves) l.m.visible = vis && !(l.broken && l.gone); if (d > 170) { if (g.open || g.leaves.some((l) => l.broken)) { g.open = 0; for (const l of g.leaves) { l.broken = l.gone = false; l.ang = l.want = 0; l.m.position.set(l.hx, 0, l.hz); l.m.rotation.set(0, 0, 0); setLeaf(l); } } continue; }
      if (P === H.player && d < bd && (P.base || 0) < 1 && g.leaves.some((l) => !l.broken)) { bd = d; nearGate = g; }
      if (!g.open || g.t > 0) for (const p of peds) if (p.state !== "dead" && p.state !== "down" && Math.abs(p.x - g.x) < 2.6 && Math.abs(p.z - g.z) < 2.6 && Math.hypot(p.vx, p.vz) > 0.6) { swing(g, p, true, true); break; } // people let themselves through
      if (g.open && g.t > 0) { g.t -= dt; if (g.t <= 0) { if (d < 2.6 || vehicles.some((v) => Math.hypot(v.x - g.x, v.z - g.z) < 5)) g.t = 1; else swing(g, g, false); } }
      for (const l of g.leaves) { if (l.broken) { if (l.gone === undefined || !l.rest) { l.vy -= 12 * dt; l.y = Math.max(0.04, l.y + l.vy * dt); l.tip = Math.min(Math.PI / 2, l.tip + dt * 5); const q = Math.exp(-(l.y < 0.06 ? 4 : 0.4) * dt); l.vx *= q; l.vz *= q; const nx = l.m.position.x + l.vx * dt, nz = l.m.position.z + l.vz * dt; if (!solidAt(nx, nz)) { l.m.position.x = nx; l.m.position.z = nz; } l.m.position.y = l.y; l.m.rotation.set(l.tip, l.m.rotation.y + l.sp * dt * (l.y > 0.06 ? 1 : 0), 0, "YXZ"); } continue; } if (Math.abs(l.want - l.ang) > 0.002) { l.ang += (l.want - l.ang) * Math.min(1, dt * 4.5); if (Math.abs(l.want - l.ang) < 0.01) l.ang = l.want; setLeaf(l); } } }
  }
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  for (const g of gates) for (const l of g.leaves) setLeaf(l);
  return { hit, fenced, update, gates, breakables, cans, get litter() { return shown.length; }, get moving() { return moving.size; }, get nearGate() { return nearGate; }, use() { if (!nearGate) return false; swing(nearGate, H.player, !nearGate.open, false); return true; } };
}
