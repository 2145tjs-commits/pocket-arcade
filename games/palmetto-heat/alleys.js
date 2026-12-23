// The alleys behind Port Solace's buildings: cracked asphalt, dumpsters, bin bags, pipes, fire escapes, washing lines and
// lamps, plus graffiti. Every letter and character on the walls is drawn here from scratch with its own stroke alphabet.
import * as THREE from "./vendor/three.module.js";
import { mergeGeometries } from "../stormfall/vendor/utils/BufferGeometryUtils.js";

export const ALLEY = 5; // metres from wall to wall
const rng = (s) => () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (a, r) => a[Math.floor(r() * a.length)];

// ---------- graffiti ----------
// letters as pen strokes on a 4 x 6 grid; fat round strokes make bubble letters, thin ones make tags
const ABC = {
  A: "0,6 1.2,1.5 2,0 2.8,1.5 4,6|0.9,4 3.1,4", B: "0.3,6 0.3,0 2.8,0.1 3.3,1.5 2.4,2.8 0.5,2.9|2.4,2.9 3.9,4.2 3,6 0.3,6", C: "3.8,1 2.2,0 0.4,1.4 0.2,4 1.6,6 3.8,5.2", D: "0.4,6 0.4,0 2.6,0.4 3.9,3 2.6,5.7 0.4,6",
  E: "3.7,0 0.4,0 0.3,3 0.4,6 3.8,6|0.4,3 3,2.9", F: "3.8,0 0.4,0 0.3,6|0.4,2.9 3,2.8", G: "3.7,0.9 2,0 0.3,1.6 0.3,4.4 2,6 3.8,5 3.8,3.3 2.3,3.3", H: "0.3,0 0.3,6|3.7,0 3.7,6|0.3,3 3.7,3",
  I: "2,0 2,6", K: "0.4,0 0.4,6|3.7,0 0.6,3.2 3.9,6", L: "0.4,0 0.3,6 3.8,5.9", M: "0,6 0.4,0 2,3.4 3.6,0 4,6", N: "0.3,6 0.3,0 3.7,6 3.7,0", O: "2,0 0.2,1.4 0.2,4.6 2,6 3.8,4.6 3.8,1.4 2,0",
  P: "0.4,6 0.4,0 2.8,0.1 3.8,1.8 2.7,3.4 0.5,3.5", R: "0.4,6 0.4,0 2.9,0.1 3.6,1.6 2.6,3 0.5,3.1|2,3.1 3.9,6", S: "3.7,0.9 2,0 0.4,1.2 1,2.6 3,3.4 3.7,4.8 2,6 0.2,5.1", T: "0,0 4,0|2,0 2,6",
  U: "0.3,0 0.3,4.4 2,6 3.7,4.4 3.7,0", V: "0,0 2,6 4,0", W: "0,0 0.9,6 2,2.4 3.1,6 4,0", X: "0.1,0 3.9,6|3.9,0 0.1,6", Y: "0,0 2,3 4,0|2,3 2,6", Z: "0.2,0 3.8,0 0.2,6 3.9,6",
};
const STROKES = Object.fromEntries(Object.entries(ABC).map(([k, v]) => [k, v.split("|").map((s) => s.split(" ").map((p) => p.split(",").map(Number)))]));
const SHARP = "AEFHIKLMNTVWXYZ";
function letter(g, ch, sx, sy) {
  g.beginPath();
  for (const s of STROKES[ch] || []) {
    const P = s.map(([x, y]) => [(x - 2) * sx, (y - 3) * sy]);
    g.moveTo(...P[0]);
    if (SHARP.includes(ch) || P.length < 3) { for (const p of P.slice(1)) g.lineTo(...p); continue; }
    for (let k = 1; k < P.length - 1; k++) { const last = k === P.length - 2; g.quadraticCurveTo(...P[k], last ? P[k + 1][0] : (P[k][0] + P[k + 1][0]) / 2, last ? P[k + 1][1] : (P[k][1] + P[k + 1][1]) / 2); }
  }
}
const CW = 512, CH = 256, COLS = 4, ROWS = 8;
const PALS = [["#ff3d8b", "#ffd23f", "#1b0f2e", "#3df0ff"], ["#19d3c5", "#0b4bd8", "#0b1026", "#f7ff5c"], ["#ff8a1f", "#e0183c", "#23070d", "#fff0b8"], ["#9dff4a", "#0f9d58", "#07210f", "#ff5fd2"], ["#c9a2ff", "#5a2be0", "#150a33", "#7dfcff"], ["#f4f4f4", "#9fb3c8", "#15181d", "#ff4d4d"], ["#ffe45c", "#ff6f3c", "#2b1204", "#58e0ff"], ["#7fd8ff", "#ff5fa2", "#1d1030", "#ffffff"]];
const PIECES = ["SALTY", "TIDE", "GATOR", "VOLT", "RUKUS", "KEYZ", "MOJO", "FUZE", "SOLAR", "WAVY", "NITE", "ZESTY", "LOWKEY", "HUSH", "BRINE", "PYRO"], TAGS = ["DEXO", "MIRA", "KOZ", "NOVA", "CRANE OUT", "PS SOUTH", "ZUZU", "FLIP", "OHM", "RIP TIDE"];
function halo(g, r, col, n = 260) { // overspray
  for (let k = 0; k < n; k++) { const a = r() * 7, d = Math.sqrt(r()); g.globalAlpha = 0.05 + r() * 0.18; g.fillStyle = col; const s = 1 + r() * 2.4; g.fillRect(CW / 2 + Math.cos(a) * d * CW * 0.47, CH / 2 + Math.sin(a) * d * CH * 0.44, s, s); }
  g.globalAlpha = 1;
}
function drips(g, r, col, n) { g.strokeStyle = col; g.lineCap = "round"; for (let k = 0; k < n; k++) { const x = 70 + r() * (CW - 140), y = CH * 0.68 + r() * 14, l = 14 + r() * 38; g.lineWidth = 2.5 + r() * 3; g.beginPath(); g.moveTo(x, y); g.lineTo(x, Math.min(CH - 5, y + l)); g.stroke(); } }
function piece(g, word, k, r) {
  const [a, b, dark, hi] = PALS[k % PALS.length], n = word.length, step = (CW - 110) / n, sx = Math.min(24, step / 4.5), sy = 24, lw = Math.min(40, step * 0.44);
  g.lineCap = g.lineJoin = "round";
  { const c = g.createRadialGradient(CW / 2, CH / 2, 20, CW / 2, CH / 2, CW * 0.48); c.addColorStop(0, hi + "aa"); c.addColorStop(0.7, hi + "44"); c.addColorStop(1, hi + "00"); g.save(); g.translate(0, CH * 0.24); g.scale(1, 0.52); g.fillStyle = c; g.fillRect(0, 0, CW, CH); g.restore(); }
  halo(g, r, hi);
  const L = [...word].map((ch, i) => ({ ch, x: 55 + step * (i + 0.5), y: CH / 2 - 4 + Math.sin(i * 1.7 + k) * 9, a: (r() - 0.5) * 0.26, s: 0.92 + r() * 0.2 }));
  const at = (l, f) => { g.save(); g.translate(l.x, l.y); g.rotate(l.a); g.scale(l.s, l.s); f(); g.restore(); };
  for (let d = 15; d >= 0; d--) for (const l of L) at(l, () => { g.translate(d * 0.85, d * 0.75); letter(g, l.ch, sx, sy); g.lineWidth = lw + 13; g.strokeStyle = dark; g.stroke(); }); // the 3-D block behind the word
  drips(g, r, dark, 7);
  for (const l of L) {
    at(l, () => { letter(g, l.ch, sx, sy); g.lineWidth = lw + 13; g.strokeStyle = dark; g.stroke(); });
    at(l, () => { const c = g.createLinearGradient(0, -90, 0, 90); c.addColorStop(0.1, a); c.addColorStop(0.52, a); c.addColorStop(0.62, b); c.addColorStop(1, b); letter(g, l.ch, sx, sy); g.lineWidth = lw; g.strokeStyle = c; g.stroke(); });
    at(l, () => { g.translate(-lw * 0.2, -lw * 0.22); letter(g, l.ch, sx, sy); g.lineWidth = lw * 0.11; g.setLineDash([22, 34, 5, 60]); g.lineDashOffset = r() * 80; g.strokeStyle = "rgba(255,255,255,0.92)"; g.stroke(); });
  }
  for (let q = 0; q < 3; q++) { const x = 40 + r() * (CW - 80), y = 26 + r() * 50, s = 8 + r() * 9; g.fillStyle = "#fff"; g.beginPath(); for (let j = 0; j < 8; j++) { const an = (j * Math.PI) / 4, d = j % 2 ? s * 0.2 : s; g.lineTo(x + Math.cos(an) * d, y + Math.sin(an) * d); } g.fill(); }
}
function tag(g, word, k, r) {
  const col = ["#111418", "#f2f2f2", "#e0183c", "#1546c8", "#0c8f4d", "#ffcf33"][k % 6], n = word.length, step = Math.min(66, (CW - 90) / n), x0 = CW / 2 - (step * n) / 2;
  halo(g, r, col, 90); g.lineCap = g.lineJoin = "round"; g.strokeStyle = col;
  [...word].forEach((ch, i) => { if (ch === " ") return; g.save(); g.translate(x0 + step * (i + 0.5), CH / 2 - 14 + Math.sin(i * 2.1 + k) * 10); g.transform(1, 0, -0.28, 1, 0, 0); g.rotate((r() - 0.5) * 0.3); letter(g, ch, step / 4.6, 15 + r() * 5); g.lineWidth = 9; g.stroke(); g.restore(); });
  g.lineWidth = 8; g.beginPath(); g.moveTo(x0 - 6, CH * 0.74); g.quadraticCurveTo(CW / 2, CH * 0.66, x0 + step * n + 10, CH * 0.71); g.lineTo(x0 + step * n - 14, CH * 0.8); g.stroke(); drips(g, r, col, 3);
}
const CHARS = [
  (g) => { // a grinning gator
    g.fillStyle = "#37b24d"; g.strokeStyle = "#0c2412"; g.lineWidth = 9; g.beginPath(); g.moveTo(90, 120); g.quadraticCurveTo(110, 50, 190, 62); g.quadraticCurveTo(240, 74, 300, 104); g.lineTo(424, 112); g.quadraticCurveTo(452, 132, 424, 150); g.lineTo(300, 158); g.lineTo(424, 172); g.quadraticCurveTo(440, 196, 404, 204); g.lineTo(200, 214); g.quadraticCurveTo(96, 210, 90, 120); g.fill(); g.stroke();
    g.fillStyle = "#fff"; for (let k = 0; k < 7; k++) { g.beginPath(); g.moveTo(306 + k * 17, 153 - k * 0.6); g.lineTo(315 + k * 17, 168); g.lineTo(322 + k * 17, 152 - k * 0.6); g.fill(); }
    g.lineWidth = 7; g.beginPath(); g.arc(196, 74, 26, 0, 7); g.fill(); g.stroke(); g.fillStyle = "#0c2412"; g.beginPath(); g.arc(204, 76, 10, 0, 7); g.fill(); g.beginPath(); g.arc(416, 122, 5, 0, 7); g.fill();
    g.strokeStyle = "#8ce99a"; g.lineWidth = 5; for (let k = 0; k < 4; k++) { g.beginPath(); g.arc(130 + k * 30, 150 + (k % 2) * 16, 9, 3.4, 6); g.stroke(); } },
  (g) => { // a sun with sleepy eyes going into the sea
    for (let k = 0; k < 12; k++) { g.save(); g.translate(256, 130); g.rotate((k * Math.PI) / 6); g.fillStyle = k % 2 ? "#ff6f3c" : "#ffd23f"; g.beginPath(); g.moveTo(-13, -72); g.lineTo(0, -112); g.lineTo(13, -72); g.fill(); g.restore(); }
    g.fillStyle = "#ffb52e"; g.strokeStyle = "#3a1404"; g.lineWidth = 8; g.beginPath(); g.arc(256, 130, 66, 0, 7); g.fill(); g.stroke(); g.lineWidth = 7; g.lineCap = "round"; for (const x of [232, 280]) { g.beginPath(); g.arc(x, 118, 11, 0.2, 2.9); g.stroke(); } g.beginPath(); g.arc(256, 142, 20, 0.4, 2.7); g.stroke();
    g.fillStyle = "#1e88e5"; g.beginPath(); g.moveTo(90, 190); for (let k = 0; k < 6; k++) g.quadraticCurveTo(118 + k * 56, 156, 146 + k * 56, 190); g.lineTo(426, 228); g.lineTo(90, 228); g.fill(); g.strokeStyle = "#e8fbff"; g.lineWidth = 5; g.stroke(); },
  (g) => { // a spray can with a face
    g.save(); g.translate(230, 134); g.rotate(-0.2); g.strokeStyle = "#15101f"; g.lineWidth = 8; g.fillStyle = "#e84393"; g.beginPath(); g.roundRect(-44, -56, 88, 150, 14); g.fill(); g.stroke(); g.fillStyle = "#dfe6ee"; g.beginPath(); g.roundRect(-34, -82, 68, 28, 10); g.fill(); g.stroke(); g.fillStyle = "#15101f"; g.fillRect(-12, -102, 24, 20);
    g.fillStyle = "#fff"; for (const x of [-18, 18]) { g.beginPath(); g.ellipse(x, -8, 13, 19, 0, 0, 7); g.fill(); } g.fillStyle = "#15101f"; for (const x of [-14, 22]) { g.beginPath(); g.arc(x, -4, 7, 0, 7); g.fill(); } g.lineWidth = 6; g.lineCap = "round"; g.beginPath(); g.arc(2, 30, 22, 0.2, 2.8); g.stroke(); g.restore();
    const r = rng(5); for (let k = 0; k < 260; k++) { const t = r(); g.globalAlpha = 0.8 * (1 - t); g.fillStyle = "#3df0ff"; g.fillRect(238 + t * 190, 34 + (r() - 0.5) * t * 110, 4, 4); } g.globalAlpha = 1; },
  (g) => { // two big eyes watching the alley
    for (const x of [170, 342]) { g.fillStyle = "#fff"; g.strokeStyle = "#101010"; g.lineWidth = 9; g.beginPath(); g.moveTo(x - 80, 130); g.quadraticCurveTo(x, 50, x + 80, 130); g.quadraticCurveTo(x, 196, x - 80, 130); g.fill(); g.stroke(); g.fillStyle = "#00a8a8"; g.beginPath(); g.arc(x, 126, 31, 0, 7); g.fill(); g.fillStyle = "#101010"; g.beginPath(); g.arc(x, 126, 15, 0, 7); g.fill(); g.fillStyle = "#fff"; g.beginPath(); g.arc(x + 9, 116, 6, 0, 7); g.fill(); }
    drips(g, rng(3), "#101010", 5); },
  (g) => { // a flamingo in boots
    g.strokeStyle = "#ff6fa5"; g.lineCap = g.lineJoin = "round"; g.lineWidth = 20; g.beginPath(); g.moveTo(232, 128); g.bezierCurveTo(170, 96, 262, 62, 202, 32); g.stroke(); g.fillStyle = "#ff6fa5"; g.beginPath(); g.ellipse(270, 128, 62, 38, -0.2, 0, 7); g.fill(); g.fillStyle = "#e0447f"; g.beginPath(); g.ellipse(290, 124, 40, 18, -0.4, 0, 7); g.fill();
    g.fillStyle = "#1a1016"; g.beginPath(); g.moveTo(196, 22); g.lineTo(158, 50); g.lineTo(200, 46); g.fill(); g.fillStyle = "#fff"; g.beginPath(); g.arc(208, 32, 5, 0, 7); g.fill(); g.strokeStyle = "#1a1016"; g.lineWidth = 7; g.beginPath(); g.moveTo(258, 164); g.lineTo(252, 222); g.moveTo(282, 162); g.lineTo(298, 190); g.lineTo(276, 214); g.stroke(); g.fillStyle = "#ffd23f"; g.beginPath(); g.roundRect(232, 210, 38, 22, 6); g.fill(); g.beginPath(); g.roundRect(262, 204, 34, 20, 6); g.fill(); },
  (g) => { // a cracked heart
    g.fillStyle = "#e0183c"; g.strokeStyle = "#1d0509"; g.lineWidth = 10; g.lineJoin = "round"; g.beginPath(); g.moveTo(256, 220); g.bezierCurveTo(120, 130, 160, 34, 256, 84); g.bezierCurveTo(352, 34, 392, 130, 256, 220); g.fill(); g.stroke(); g.strokeStyle = "#fff"; g.lineWidth = 7; g.beginPath(); g.moveTo(256, 88); g.lineTo(238, 118); g.lineTo(272, 142); g.lineTo(248, 174); g.lineTo(256, 208); g.stroke(); drips(g, rng(8), "#e0183c", 5); },
];
function atlas() {
  const c = document.createElement("canvas"); c.width = CW * COLS; c.height = CH * ROWS; const g = c.getContext("2d");
  for (let k = 0; k < COLS * ROWS; k++) {
    const r = rng(k * 77 + 5); g.save(); g.translate((k % COLS) * CW, Math.floor(k / COLS) * CH); g.beginPath(); g.rect(3, 3, CW - 6, CH - 6); g.clip();
    if (k < 16) piece(g, PIECES[k], k, r); else if (k < 22) CHARS[k - 16](g); else tag(g, TAGS[k - 22], k, r);
    g.globalCompositeOperation = "destination-out"; for (let q = 0; q < 520; q++) { g.globalAlpha = 0.12 + r() * 0.45; g.fillRect(r() * CW, r() * CH, 1 + r() * 4, 1 + r() * 3); } // flaked paint
    g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

// ---------- the alleys ----------
// one wall of a building, as a flat drawing board: u runs left to right as you look at it
function face(s, k) {
  const nx = [0, -1, 0, 1][k], nz = [-1, 0, 1, 0][k], rx = nz, rz = -nx, len = k % 2 ? s.d : s.w, cx = s.x + s.w / 2 + (nx * s.w) / 2, cz = s.z + s.d / 2 + (nz * s.d) / 2;
  return { s, k, nx, nz, rx, rz, len, at: (u, out = 0) => [cx + rx * (u - len / 2) + nx * out, cz + rz * (u - len / 2) + nz * out] };
}
function quad(F, u, y, w, h, cell, out) {
  const g = new THREE.BufferGeometry(), a = F.at(u, out), b = F.at(u + w, out), cx = cell % COLS, cy = Math.floor(cell / COLS), u0 = cx / COLS, u1 = (cx + 1) / COLS, v1 = 1 - cy / ROWS, v0 = 1 - (cy + 1) / ROWS;
  g.setAttribute("position", new THREE.Float32BufferAttribute([a[0], y, a[1], b[0], y, b[1], b[0], y + h, b[1], a[0], y + h, a[1]], 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 2, 3].flatMap(() => [F.nx, 0, F.nz]), 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute([u0, v0, u1, v0, u1, v1, u0, v1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]); return g;
}
export function makeAlleys(scene, blocks) {
  const r = rng(4242), chunks = new Map(), colliders = [], spots = [], list = [], glows = [];
  const chunk = (x, z) => { const k = Math.floor(x / 120) + "," + Math.floor(z / 120); if (!chunks.has(k)) chunks.set(k, { solid: [], shiny: [], art: [], floor: [], brick: [], pud: [], bulb: [], glow: [], x: (Math.floor(x / 120) + 0.5) * 120, z: (Math.floor(z / 120) + 0.5) * 120 }); return chunks.get(k); };
  const col = new THREE.Color();
  const paint = (g, c) => { col.set(c); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let k = 0; k < n; k++) { a[k * 3] = col.r; a[k * 3 + 1] = col.g; a[k * 3 + 2] = col.b; } g.setAttribute("color", new THREE.BufferAttribute(a, 3)); return g; };
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S1 = new THREE.Vector3(1, 1, 1);
  const place = (g, x, y, z, yaw, rx = 0, rz = 0) => g.applyMatrix4(M.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, yaw, rz, "YXZ")), S1));
  // a box against a wall: u along it, `out` from it, both to the box's centre
  const wbox = (C, F, u, out, y, w, d, h, c, tiltU = 0, tiltO = 0, bin = "solid") => { const [x, z] = F.at(u, out); C[bin].push(paint(place(new THREE.BoxGeometry(w, h, d), x, y + h / 2, z, Math.atan2(F.nx, F.nz), tiltO, tiltU), c)); };
  function bag(C, x, z, s) { const g = new THREE.IcosahedronGeometry(s, 2), p = g.attributes.position; for (let k = 0; k < p.count; k++) { const a = p.getX(k), b = p.getY(k), c = p.getZ(k), n = 1 + 0.13 * Math.sin(a * 17 / s * 0.5 + b * 9 / s) * Math.cos(c * 13 / s * 0.6); p.setXYZ(k, a * n, Math.max(-s * 0.62, b * n * 0.82), c * n); } g.computeVertexNormals(); C.shiny.push(paint(place(g, x, s * 0.6, z, r() * 6), pick(["#15171b", "#1b1d22", "#20262b", "#2c3a31"], r)));
    const t = new THREE.ConeGeometry(s * 0.2, s * 0.35, 6); C.shiny.push(paint(place(t.toNonIndexed(), x, s * 1.3, z, 0), "#17191d")); }
  function dumpster(C, F, u) {
    const c = pick(["#2f6b45", "#2c4f7a", "#7a3b2c", "#5b5f3a"], r), dk = "#23272a", o = 0.72;
    wbox(C, F, u, o, 0.16, 2.0, 1.1, 0.92, c); wbox(C, F, u, o, 1.02, 2.1, 1.18, 0.07, "#1f2428"); for (const e of [-0.52, 0.52]) wbox(C, F, u + e, o - 0.02, 1.13, 1.0, 1.1, 0.045, "#2b3136", 0, r() < 0.3 ? -0.55 : 0.05);
    for (let k = -3; k <= 3; k++) wbox(C, F, u + k * 0.31, o + 0.57, 0.2, 0.05, 0.05, 0.8, c); for (const e of [-0.85, 0.85]) { wbox(C, F, u + e, o - 0.35, 0, 0.09, 0.16, 0.16, dk); wbox(C, F, u + e, o + 0.35, 0, 0.09, 0.16, 0.16, dk); } for (const e of [-1.06, 1.06]) wbox(C, F, u + e, o, 0.62, 0.13, 0.8, 0.14, dk);
    for (const e of [-0.55, 0.55]) { const [x, z] = F.at(u + e, o); colliders.push({ x, z, r: 0.6 }); }
    const n = 1 + Math.floor(r() * 3); for (let k = 0; k < n; k++) { const [x, z] = F.at(u + (r() < 0.5 ? -1 : 1) * (1.4 + r() * 0.5), 0.35 + r() * 0.7); bag(C, x, z, 0.24 + r() * 0.14); }
  }
  function escape(C, F, u, h) { // a fire escape: platforms, rails and a zigzag of steps
    const c = pick(["#23282c", "#3a2a22", "#2d3338"], r), w = 3.2, dp = 1.0, top = Math.min(h - 2.2, 20); let k = 0;
    for (let y = 3.75; y < top; y += 3.3, k++) {
      wbox(C, F, u, dp / 2, y, w, dp, 0.06, c); for (const yy of [0.5, 0.95]) { wbox(C, F, u, dp, y + yy, w, 0.035, 0.035, c); for (const e of [-w / 2, w / 2]) wbox(C, F, u + e, dp / 2, y + yy, 0.035, dp, 0.035, c); }
      for (let e = -w / 2; e <= w / 2 + 0.01; e += w / 4) wbox(C, F, u + e, dp, y, 0.04, 0.04, 0.98, c); for (const e of [-1.2, 1.2]) wbox(C, F, u + e, 0.45, y - 0.42, 0.05, 1.05, 0.05, c, 0, -0.72);
      if (y + 3.3 < top) { const L = Math.hypot(2.2, 3.3), t = (k % 2 ? -1 : 1) * Math.atan2(3.3, 2.2); for (const e of [0.42, 0.86]) wbox(C, F, u, e, y + 1.65, L, 0.04, 0.12, c, t); for (let q = 1; q < 11; q++) wbox(C, F, u + (k % 2 ? 1 : -1) * (1.1 - (q / 11) * 2.2) * -1 * -1, 0.64, y + (q / 11) * 3.3, 0.22, 0.44, 0.03, c); }
    }
    if (k) { for (const e of [-0.2, 0.2]) wbox(C, F, u + 1.1 + e, dp - 0.08, 2.0, 0.04, 0.04, 1.8, c); for (let y = 2.1; y < 3.7; y += 0.3) wbox(C, F, u + 1.1, dp - 0.08, y, 0.4, 0.03, 0.03, c); }
  }
  const art = (C, F, u, y, w, h, cell) => C.art.push(quad(F, u, y, w, h, cell, 0.05 + r() * 0.012));
  const paintWall = (C, F, from, to, density, glades) => { // a run of pieces, characters and tags along one wall
    let u = from + 0.3 + r() * 1.5; while (u < to - 1.5) { const big = r() < 0.6, w = big ? 3.4 + r() * 1.4 : 1.3 + r() * 1.1; if (u + w > to) break;
      if (r() < density) art(C, F, u, big ? 0.35 + r() * 0.35 : 0.8 + r() * 1.0, w, big ? Math.min(2.45, w * 0.5) : w * 0.5, big ? Math.floor(r() * 22) : 22 + Math.floor(r() * 10));
      else if (big && w > 3.2 && !glades) spots.push({ F, u, w: 3.6, y: 0.5, h: 1.8, used: false }); u += w + 0.3 + r() * 2.2; } };
  for (const b of blocks) {
    const glades = b.district === "glades";
    for (const A of b.alleys || []) {
      const C = chunk(A.x + A.w / 2, A.z + A.d / 2), L = A.v ? A.d : A.w; list.push(A);
      { const g = new THREE.PlaneGeometry(A.w, A.d); g.rotateX(-Math.PI / 2); g.translate(A.x + A.w / 2, A.y || 0.014, A.z + A.d / 2); const p = g.attributes.position, u = g.attributes.uv; for (let k = 0; k < p.count; k++) A.v ? u.setXY(k, (p.getX(k) - A.x) / ALLEY, p.getZ(k) / ALLEY) : u.setXY(k, (p.getZ(k) - A.z) / ALLEY, p.getX(k) / ALLEY); C.floor.push(g); }
      for (let k = 0, n = glades ? 1 : 2 + Math.floor(r() * 3); k < n; k++) { const g = new THREE.CircleGeometry(1, 20), p = g.attributes.position, a0 = r() * 6; for (let q = 1; q < p.count; q++) { const a = Math.atan2(p.getY(q), p.getX(q)), m = 0.75 + 0.25 * Math.sin(a * 3 + a0) * Math.cos(a * 2 - a0); p.setXY(q, p.getX(q) * m, p.getY(q) * m); } const t = 3 + r() * (L - 6), o = 1.4 + r() * 2.2; g.scale(0.7 + r() * 0.8, 0.5 + r() * 0.5, 1); g.rotateX(-Math.PI / 2); g.rotateY(r() * 6); g.translate(A.x + (A.v ? o : t), 0.02, A.z + (A.v ? t : o)); C.pud.push(g); }
    }
    for (const s of b.buildings) for (let k = 0; k < 4; k++) {
      const F = face(s, k), [mx, mz] = F.at(F.len / 2, 1.2), inAlley = (b.alleys || []).some((A) => mx > A.x && mx < A.x + A.w && mz > A.z && mz < A.z + A.d), P = s.plan;
      if (!inAlley) { // the one street wall without windows is fair game too
        if (P.multi && P.entry && k === (P.entry.side + 1) % 4 && b.type === "city" && r() < 0.5) paintWall(chunk(mx, mz), F, 0.6, F.len - 0.6, b.district === "east" ? 0.35 : 0.6, true); continue; }
      const C = chunk(mx, mz); let u = 1.4;
      { const g = quad(F, 0.02, 0, F.len - 0.04, 3.08, 0, 0.012), q = g.attributes.uv; q.setXY(0, 0, 0); q.setXY(1, F.len / 2, 0); q.setXY(2, F.len / 2, 1.54); q.setXY(3, 0, 1.54); C.brick.push(g); }
      paintWall(C, F, 0.5, F.len - 0.5, glades ? 0.25 : 0.68, glades);
      if (s.h > 9.5 && F.len > 8 && !glades && r() < 0.6) escape(C, F, F.len * (0.3 + r() * 0.4), s.h);
      if (F.len > 6 && r() < (glades ? 0.3 : 0.7)) { u = 2 + r() * (F.len - 4.5); const [x, z] = F.at(u, 0.72); if (!colliders.some((c) => Math.hypot(c.x - x, c.z - z) < 4.6)) dumpster(C, F, u); } // never two across from each other
      if (r() < 0.55) { const q = 1 + r() * (F.len - 2); const [x, z] = F.at(q, 0.45); for (let n = 0; n < 3; n++) bag(C, x + (r() - 0.5) * 0.9 * Math.abs(F.rx) + F.nx * r() * 0.3, z + (r() - 0.5) * 0.9 * Math.abs(F.rz) + F.nz * r() * 0.3, 0.2 + r() * 0.14); }
      if (r() < 0.4) { const q = 1 + r() * (F.len - 2), t = r() * 0.4; wbox(C, F, q, 0.42, 0, 0.62, 0.5, 0.42, "#a57c4f", 0, 0); wbox(C, F, q + 0.1, 0.4, 0.42, 0.5, 0.44, 0.36, "#b88d5c", 0, 0); wbox(C, F, q + 0.72, 0.5, 0, 0.5, 0.5, 0.4, "#94703f", 0, 0); }
      for (let n = 0; n < 2; n++) { const q = 0.5 + r() * (F.len - 1), c = pick(["#6b6f73", "#7d5a43", "#4d5458"], r); wbox(C, F, q, 0.09, 0, 0.12, 0.12, Math.max(2, s.h - 0.4), c); for (let y = 1.2; y < s.h - 1; y += 3) wbox(C, F, q, 0.07, y, 0.2, 0.14, 0.06, "#3f4447"); }
      wbox(C, F, F.len - 1.1, 0.12, 1.1, 0.42, 0.22, 0.62, "#7c8488"); wbox(C, F, F.len - 1.1, 0.24, 1.3, 0.2, 0.03, 0.2, "#2d3236");
      if (s.h > 7 && !glades) for (let y = 4.4; y < s.h - 1.5; y += 3.4) if (r() < 0.4) { const q = 1 + r() * (F.len - 2); wbox(C, F, q, 0.3, y, 0.85, 0.55, 0.55, "#b9bdbf"); wbox(C, F, q, 0.585, y + 0.08, 0.6, 0.03, 0.4, "#3c4246"); }
      if (F.len > 5 && r() < 0.75) { const q = F.len * (0.25 + r() * 0.5), y = 3.35; wbox(C, F, q, 0.28, y, 0.07, 0.56, 0.06, "#2a2e31"); wbox(C, F, q, 0.56, y - 0.12, 0.34, 0.3, 0.13, "#2a2e31"); wbox(C, F, q, 0.56, y - 0.15, 0.24, 0.2, 0.03, "#ffffff", 0, 0, "bulb"); const [x, z] = F.at(q, 1.5), g = new THREE.PlaneGeometry(5.6, 5.6); g.rotateX(-Math.PI / 2); g.translate(x, 0.03, z); C.glow.push(g); }
    }
    // washing lines and cables across the gap
    for (const A of b.alleys || []) if (!glades) { const L = A.v ? A.d : A.w, low = Math.min(...b.buildings.map((s) => s.h)); for (let k = 0; k < 3; k++) { const y = 4.6 + r() * Math.max(0.5, Math.min(low - 5.6, 7)), t = 3 + r() * (L - 6), F = { nx: 0, nz: 1, at: (u, o) => A.v ? [A.x + u, A.z + t + o] : [A.x + t + o, A.z + u] }; if (y > low - 0.5 || (t > L * 0.36 && t < L * 0.66 && b.alleys.length > 1)) continue;
      const C = chunk(A.x + A.w / 2, A.z + A.d / 2), put = (u, yy, w, h, c) => { const [x, z] = F.at(u, 0); C.solid.push(paint(place(new THREE.BoxGeometry(w, h, 0.03), x, yy, z, A.v ? 0 : Math.PI / 2), c)); }; put(ALLEY / 2, y, ALLEY, 0.025, "#d9d4c8"); if (r() < 0.65) for (let u = 0.6; u < ALLEY - 0.6; u += 0.75) if (r() < 0.8) { const h = 0.5 + r() * 0.45; put(u, y - h / 2, 0.42 + r() * 0.2, h, pick(["#e9e4da", "#4f7fb0", "#c9504a", "#e3b84a", "#5d9a72", "#2f3542", "#e79ab4"], r)); } } }
  }
  // materials, one mesh per kind for each part of town
  const T = atlas(), night = { v: 0 };
  const asphalt = (() => { const c = document.createElement("canvas"); c.width = c.height = 512; const g = c.getContext("2d"), q = rng(12); g.fillStyle = "#4a4745"; g.fillRect(0, 0, 512, 512); for (let k = 0; k < 9000; k++) { const v = 45 + q() * 70; g.fillStyle = `rgba(${v},${v},${v * 0.97},0.5)`; g.fillRect(q() * 512, q() * 512, 1 + q() * 2, 1 + q() * 2); }
    for (let k = 0; k < 16; k++) { const x = q() * 512, y = q() * 512, s = 24 + q() * 70, G = g.createRadialGradient(x, y, 2, x, y, s); G.addColorStop(0, `rgba(20,18,16,${0.2 + q() * 0.25})`); G.addColorStop(1, "rgba(20,18,16,0)"); g.fillStyle = G; g.fillRect(x - s, y - s, s * 2, s * 2); }
    for (const x of [0, 470]) { const G = g.createLinearGradient(x ? 512 : 0, 0, x ? 440 : 72, 0); G.addColorStop(0, "rgba(12,10,8,0.65)"); G.addColorStop(1, "rgba(12,10,8,0)"); g.fillStyle = G; g.fillRect(x ? 440 : 0, 0, 72, 512); } g.fillStyle = "#383634"; g.fillRect(244, 0, 24, 512); g.fillStyle = "rgba(0,0,0,0.5)"; for (let y = 0; y < 512; y += 16) g.fillRect(248, y, 16, 5);
    g.strokeStyle = "rgba(15,13,12,0.75)"; g.lineWidth = 1.6; for (let k = 0; k < 9; k++) { let x = q() * 512, y = q() * 512; g.beginPath(); g.moveTo(x, y); for (let j = 0; j < 9; j++) g.lineTo(x += (q() - 0.5) * 60, y += (q() - 0.3) * 40); g.stroke(); } g.fillStyle = "#b9b2a0"; for (let k = 0; k < 14; k++) { g.save(); g.translate(q() * 512, q() * 512); g.rotate(q() * 6); g.fillRect(0, 0, 5 + q() * 9, 4 + q() * 5); g.restore(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; })();
  const glowT = (() => { const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d"), G = g.createRadialGradient(32, 32, 1, 32, 32, 32); G.addColorStop(0, "rgba(255,214,150,0.9)"); G.addColorStop(0.4, "rgba(255,190,110,0.32)"); G.addColorStop(1, "rgba(255,170,90,0)"); g.fillStyle = G; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const brick = (() => { const c = document.createElement("canvas"); c.width = c.height = 512; const g = c.getContext("2d"), q = rng(31), w = 64, h = 512 / 26; // painted brick: shade and mortar only, so the wall keeps its colour
    for (let j = 0; j < 26; j++) for (let i = -1; i < 9; i++) { const x = i * w + (j % 2) * 32, v = q(); g.fillStyle = v < 0.5 ? `rgba(20,12,8,${0.03 + v * 0.3})` : `rgba(255,240,220,${(v - 0.5) * 0.28})`; g.fillRect(x + 1.5, j * h + 1.5, w - 3, h - 3); g.fillStyle = "rgba(255,255,255,0.13)"; g.fillRect(x + 1.5, j * h + 1.5, w - 3, 1.5); g.fillStyle = "rgba(10,6,4,0.36)"; g.fillRect(x - 1.5, j * h, 3, h); }
    g.fillStyle = "rgba(10,6,4,0.36)"; for (let j = 0; j <= 26; j++) g.fillRect(0, j * h - 1.5, 512, 3); for (let k = 0; k < 26; k++) { const x = q() * 512, G = g.createLinearGradient(0, 0, 0, 512); G.addColorStop(0, "rgba(15,10,6,0)"); G.addColorStop(1, `rgba(15,10,6,${0.12 * q()})`); g.fillStyle = G; g.fillRect(x, 0, 6 + q() * 40, 512); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; })();
  const mats = { brick: new THREE.MeshStandardMaterial({ map: brick, transparent: true, depthWrite: false, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), solid: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.15 }), shiny: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32 }), floor: new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }),
    pud: new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: 0.04, metalness: 0.25, transparent: true, opacity: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }),
    art: new THREE.MeshStandardMaterial({ map: T, transparent: true, depthWrite: false, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), bulb: new THREE.MeshBasicMaterial({ color: 0xffd9a0 }), glow: new THREE.MeshBasicMaterial({ map: glowT, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }) };
  for (const C of chunks.values()) {
    C.group = new THREE.Group(); scene.add(C.group);
    for (const k of ["floor", "brick", "pud", "solid", "shiny", "art", "bulb", "glow"]) { if (!C[k].length) continue; const m = new THREE.Mesh(mergeGeometries(C[k].map((g) => (g.index ? g.toNonIndexed() : g))), mats[k]); m.userData.noShadow = true; m.receiveShadow = k !== "bulb" && k !== "glow"; m.castShadow = k === "solid" || k === "shiny"; if (k === "art") m.renderOrder = 1; if (k === "brick") m.renderOrder = -1; C.group.add(m); C[k] = null; }
  }
  const fresh = []; // walls painted while you play
  return { list, colliders, spots, chunks,
    // a new piece going up on a wall; set(0..1) reveals it as it is sprayed
    start(spot) { const cell = Math.floor(Math.random() * 22), g = quad(spot.F, spot.u, spot.y, spot.w, spot.h, cell, 0.055), m = new THREE.Mesh(g, mats.art), p = g.attributes.position, uv = g.attributes.uv, a = spot.F.at(spot.u, 0.055), u0 = (cell % COLS) / COLS; m.receiveShadow = true; m.renderOrder = 1; m.frustumCulled = false; scene.add(m); fresh.push({ m, spot }); if (fresh.length > 24) { const o = fresh.shift(); scene.remove(o.m); o.m.geometry.dispose(); o.spot.used = false; }
      return { set(f) { f = Math.max(0.01, Math.min(1, f)); const b = spot.F.at(spot.u + spot.w * f, 0.055); for (const k of [1, 2]) { p.setX(k, b[0]); p.setZ(k, b[1]); uv.setX(k, u0 + f / COLS); } p.needsUpdate = uv.needsUpdate = true; } }; },
    update(P, n) { mats.bulb.color.setRGB(1, 0.82, 0.55).multiplyScalar(0.55 + n * 2.6); mats.glow.opacity = n * 0.6; for (const C of chunks.values()) C.group.visible = Math.abs(C.x - P.x) < 330 && Math.abs(C.z - P.z) < 330; } };
}
