// Detailed weapon models for Stormfall. Each gun is built from shaped parts (side profiles extruded with bevels, rounded
// boxes and cylinders), merged by material so a gun costs only a few draw calls. The parts that move during firing and
// reloading (magazine, slide / bolt / charging handle, pump, rocket) are kept separate and named.
// A gun's origin is where the right hand grips it; it points along -z with +y up. Points for the hands and parts are in
// gun.userData.pts as [x, y, z] in that frame.
import * as THREE from './vendor/three.module.js';
import { mergeGeometries } from './vendor/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from './vendor/geometries/RoundedBoxGeometry.js';

const S = (o) => new THREE.MeshStandardMaterial(o);
const MAT = {
  metal: S({ color: 0x3a3e45, metalness: 0.75, roughness: 0.36 }),
  dark: S({ color: 0x1c1e22, metalness: 0.6, roughness: 0.42 }),
  poly: S({ color: 0x24272c, metalness: 0.05, roughness: 0.7 }),
  rubber: S({ color: 0x121315, roughness: 0.92 }),
  olive: S({ color: 0x4d5836, metalness: 0.1, roughness: 0.62 }),
  glass: S({ color: 0x0d2233, metalness: 0.9, roughness: 0.06, transparent: true, opacity: 0.72 }),
  brass: S({ color: 0xc9a24a, metalness: 0.9, roughness: 0.28 }),
  shell: S({ color: 0xa4231d, roughness: 0.5 }),
  red: new THREE.MeshBasicMaterial({ color: 0xff2a2a }),
  warhead: S({ color: 0x59604a, metalness: 0.3, roughness: 0.5 }),
};
const accCache = new Map();
function accent(hex) {
  let m = accCache.get(hex);
  if (!m) { const c = new THREE.Color(hex); m = S({ color: c, metalness: 0.35, roughness: 0.42, emissive: c.clone().multiplyScalar(0.12) }); accCache.set(hex, m); }
  return m;
}

/* ---------- shape helpers: f = forward (towards the muzzle), y = up, x = right ---------- */
const _m4 = new THREE.Matrix4(), _e = new THREE.Euler();
function prep(geo) { const g = geo.index ? geo.toNonIndexed() : geo; g.clearGroups(); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); return g; }
// a side profile [[f, y], ...] extruded to `w` across
function ext(pts, w, bevel = 0.003, holes = null) {
  const sh = new THREE.Shape(pts.map(([f, y]) => new THREE.Vector2(f, y)));
  if (holes) for (const h of holes) sh.holes.push(new THREE.Path(h.map(([f, y]) => new THREE.Vector2(f, y))));
  const b = Math.min(bevel, w * 0.3);
  const g = new THREE.ExtrudeGeometry(sh, { depth: Math.max(0.0005, w - 2 * b), bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: 10 });
  g.translate(0, 0, -(w - 2 * b) / 2); g.rotateY(Math.PI / 2); // profile x (forward) -> -z, extrusion -> x
  return g;
}
const rbox = (w, h, l, r = 0.004) => new RoundedBoxGeometry(w, h, l, 2, Math.min(r, w / 2.2, h / 2.2, l / 2.2));
// a cylinder along the gun's length: rF at the front end, rB at the back
const cyl = (rF, rB, len, seg = 16) => { const g = new THREE.CylinderGeometry(rF, rB, len, seg); g.rotateX(-Math.PI / 2); return g; };
const ring = (r, t, seg = 18) => { const g = new THREE.TorusGeometry(r, t, 6, seg); return g; }; // in the x-y plane, around the barrel axis

class Parts {
  constructor() { this.by = new Map(); }
  // place geometry at (f, y, x) with an optional rotation
  add(geo, mat, f = 0, y = 0, x = 0, rx = 0, ry = 0, rz = 0) {
    const g = prep(geo.clone());
    if (rx || ry || rz) g.applyMatrix4(_m4.makeRotationFromEuler(_e.set(rx, ry, rz)));
    g.translate(x, y, -f);
    if (!this.by.has(mat)) this.by.set(mat, []);
    this.by.get(mat).push(g); return this;
  }
  group(name) {
    const grp = new THREE.Group(); if (name) grp.name = name;
    for (const [mat, list] of this.by) { const m = new THREE.Mesh(mergeGeometries(list, false), mat); m.castShadow = true; grp.add(m); }
    return grp;
  }
}
// a row of little boxes (rail teeth, slide serrations, vent slots)
function row(P, mat, n, f0, f1, y, x, w, h, l) { for (let i = 0; i < n; i++) P.add(rbox(w, h, l, 0.0008), mat, f0 + (f1 - f0) * (n === 1 ? 0.5 : i / (n - 1)), y, x); }
function rail(P, f0, f1, y, w = 0.022) { P.add(rbox(w, 0.006, f1 - f0, 0.001), MAT.dark, (f0 + f1) / 2, y); row(P, MAT.dark, Math.floor((f1 - f0) / 0.011), f0 + 0.004, f1 - 0.004, y + 0.005, 0, w + 0.002, 0.004, 0.005); }
function triggerGroup(P, f, y, size = 1) { // guard ring and the trigger blade
  P.add(ext([[f - 0.005 * size, y], [f + 0.062 * size, y], [f + 0.06 * size, y - 0.04 * size], [f + 0.03 * size, y - 0.046 * size], [f - 0.005 * size, y - 0.044 * size]], 0.012, 0.002,
    [[[f + 0.002 * size, y - 0.006 * size], [f + 0.053 * size, y - 0.006 * size], [f + 0.05 * size, y - 0.034 * size], [f + 0.03 * size, y - 0.039 * size], [f + 0.003 * size, y - 0.037 * size]]]), MAT.dark);
  P.add(ext([[f + 0.026 * size, y], [f + 0.033 * size, y], [f + 0.03 * size, y - 0.018 * size], [f + 0.022 * size, y - 0.028 * size], [f + 0.02 * size, y - 0.024 * size], [f + 0.026 * size, y - 0.014 * size]], 0.006, 0.001), MAT.metal);
}
const opticLens = (P, f, y, r) => { const g = new THREE.CircleGeometry(r, 18); g.rotateY(0); P.add(g, MAT.glass, f, y); const g2 = new THREE.CircleGeometry(r, 18); g2.rotateY(Math.PI); P.add(g2, MAT.glass, f, y); };

/* ---------- the guns. Each returns { body: Parts, moving parts, pts, hand } in design coordinates ---------- */
function assaultRifle(A) {
  const P = new Parts();
  // lower and upper receiver
  P.add(ext([[-0.06, 0.04], [0.17, 0.04], [0.175, 0.088], [-0.065, 0.088]], 0.032, 0.004), MAT.metal);
  P.add(ext([[-0.072, 0.088], [0.195, 0.088], [0.195, 0.135], [0.02, 0.137], [-0.072, 0.135]], 0.036, 0.004), MAT.metal);
  P.add(rbox(0.04, 0.05, 0.075, 0.006), MAT.metal, 0.135, 0.02); // magazine well, flared
  P.add(rbox(0.006, 0.026, 0.07, 0.002), MAT.dark, 0.065, 0.112, 0.019); // ejection port
  P.add(cyl(0.007, 0.007, 0.02, 10), MAT.dark, -0.025, 0.11, 0.024, 0, 0.6, 0); // forward assist
  P.add(rbox(0.008, 0.012, 0.012, 0.002), MAT.dark, 0.11, 0.06, 0.02); // mag release
  P.add(rbox(0.004, 0.02, 0.03, 0.001), A, 0.03, 0.065, 0.018); // a rarity-coloured panel on the receiver
  rail(P, -0.072, 0.48, 0.14);
  triggerGroup(P, 0.02, 0.04);
  // pistol grip
  P.add(ext([[0.008, 0.045], [-0.03, 0.045], [-0.058, -0.075], [-0.022, -0.084], [0.01, -0.062], [0.016, 0.02]], 0.03, 0.005), MAT.poly);
  row(P, MAT.rubber, 5, -0.045, -0.015, -0.01, -0.016, 0.003, 0.05, 0.006);
  // stock: buffer tube and an adjustable stock with a rubber pad and a cheek piece
  P.add(cyl(0.016, 0.016, 0.2, 14), MAT.dark, -0.17, 0.112);
  P.add(ext([[-0.18, 0.135], [-0.31, 0.14], [-0.315, 0.012], [-0.282, 0.016], [-0.22, 0.08], [-0.18, 0.09]], 0.042, 0.006), MAT.poly);
  P.add(rbox(0.046, 0.13, 0.016, 0.004), MAT.rubber, -0.322, 0.077);
  P.add(rbox(0.004, 0.03, 0.06, 0.001), A, -0.255, 0.11, 0.022);
  // handguard: octagonal tube with vents and coloured covers, then the barrel, gas block and muzzle brake
  P.add(cyl(0.034, 0.034, 0.29, 8), MAT.metal, 0.34, 0.105, 0, 0, 0, Math.PI / 8);
  for (const sd of [-1, 1]) { row(P, MAT.dark, 6, 0.22, 0.46, 0.105, sd * 0.032, 0.006, 0.01, 0.022); P.add(rbox(0.006, 0.018, 0.07, 0.003), A, 0.29, 0.085, sd * 0.03); P.add(rbox(0.006, 0.018, 0.07, 0.003), A, 0.41, 0.085, sd * 0.03); }
  P.add(cyl(0.011, 0.011, 0.2, 12), MAT.dark, 0.58, 0.105);
  P.add(rbox(0.026, 0.03, 0.022, 0.003), MAT.dark, 0.5, 0.105);
  P.add(cyl(0.017, 0.017, 0.055, 12), MAT.dark, 0.705, 0.105);
  for (const k of [0, 1, 2]) for (const sd of [-1, 1]) P.add(rbox(0.006, 0.01, 0.007, 0.001), MAT.rubber, 0.69 + k * 0.014, 0.105, sd * 0.015);
  P.add(rbox(0.008, 0.03, 0.01, 0.002), MAT.dark, 0.465, 0.158); // folded front sight
  // red-dot sight
  P.add(rbox(0.03, 0.012, 0.06, 0.002), MAT.dark, 0.05, 0.152);
  P.add(cyl(0.022, 0.022, 0.07, 16), MAT.dark, 0.05, 0.181);
  P.add(ring(0.022, 0.004), A, 0.087, 0.181); P.add(rbox(0.012, 0.012, 0.016, 0.003), MAT.dark, 0.05, 0.206); P.add(rbox(0.012, 0.016, 0.012, 0.003), MAT.dark, 0.05, 0.181, 0.026);
  opticLens(P, 0.085, 0.181, 0.018); opticLens(P, 0.015, 0.181, 0.018);
  P.add(new THREE.SphereGeometry(0.0016, 6, 4), MAT.red, 0.05, 0.181);
  // moving parts: the magazine (curved, with ribs and a coloured base) and the charging handle
  const MG = new Parts();
  MG.add(ext([[-0.031, 0.025], [0.031, 0.025], [0.037, -0.06], [0.054, -0.14], [0.074, -0.2], [0.014, -0.214], [-0.006, -0.15], [-0.02, -0.07]], 0.027, 0.003), MAT.dark);
  MG.add(ext([[0.012, -0.207], [0.078, -0.192], [0.082, -0.21], [0.014, -0.226]], 0.031, 0.002), A);
  for (let k = 0; k < 4; k++) MG.add(rbox(0.029, 0.004, 0.05, 0.001), MAT.metal, 0.01 + k * 0.008, -0.05 - k * 0.03);
  const CH = new Parts();
  CH.add(rbox(0.012, 0.01, 0.05, 0.002), MAT.dark, 0.0, 0.0); CH.add(rbox(0.05, 0.01, 0.012, 0.003), MAT.dark, -0.025, 0.0);
  return { P, parts: { mag: [MG, [0.135, 0.02]], handle: [CH, [-0.065, 0.128]] }, hand: [-0.02, -0.012],
    pts: { fore: [0.36, 0.066, 0], well: [0.135, 0.0], handle: [-0.09, 0.128, 0], butt: [-0.32, 0.09], muzzle: [0.735, 0.105], eject: [0.065, 0.112, 0.02], sight: [0.05, 0.181] } };
}

function smg(A) {
  const P = new Parts();
  P.add(ext([[-0.06, 0.04], [0.25, 0.04], [0.265, 0.07], [0.26, 0.128], [0.0, 0.135], [-0.06, 0.128]], 0.044, 0.006), MAT.poly);
  P.add(rbox(0.006, 0.024, 0.05, 0.002), MAT.dark, 0.08, 0.1, 0.023);
  for (const sd of [-1, 1]) P.add(rbox(0.004, 0.03, 0.12, 0.002), A, 0.15, 0.085, sd * 0.023);
  rail(P, -0.05, 0.25, 0.138, 0.02);
  triggerGroup(P, 0.01, 0.04, 0.95);
  P.add(ext([[0.006, 0.045], [-0.028, 0.045], [-0.05, -0.07], [-0.017, -0.078], [0.008, -0.058], [0.012, 0.02]], 0.03, 0.005), MAT.poly);
  P.add(rbox(0.036, 0.02, 0.06, 0.004), MAT.dark, 0.1, 0.03); // magazine well
  // barrel shroud and a suppressor with coloured rings
  P.add(cyl(0.021, 0.021, 0.1, 14), MAT.dark, 0.31, 0.092);
  P.add(cyl(0.024, 0.024, 0.17, 16), MAT.metal, 0.445, 0.092);
  for (const f of [0.38, 0.52]) P.add(ring(0.024, 0.003), A, f, 0.092);
  // vertical foregrip
  P.add(cyl(0.015, 0.015, 0.012, 12), MAT.dark, 0.2, 0.035, 0, Math.PI / 2, 0, 0);
  P.add(new THREE.CylinderGeometry(0.014, 0.016, 0.09, 12), MAT.poly, 0.2, -0.015);
  for (let k = 0; k < 4; k++) P.add(new THREE.TorusGeometry(0.0155, 0.0022, 5, 14).rotateX(Math.PI / 2), MAT.rubber, 0.2, -0.045 + k * 0.018);
  // holographic sight: a window frame on a base
  P.add(rbox(0.036, 0.012, 0.06, 0.003), MAT.dark, 0.07, 0.146);
  for (const sd of [-1, 1]) P.add(rbox(0.005, 0.04, 0.05, 0.002), MAT.dark, 0.07, 0.172, sd * 0.017);
  P.add(rbox(0.04, 0.006, 0.05, 0.002), A, 0.07, 0.194);
  const lens = new THREE.PlaneGeometry(0.03, 0.032); P.add(lens, MAT.glass, 0.09, 0.172); P.add(lens.clone().rotateY(Math.PI), MAT.glass, 0.09, 0.172);
  P.add(new THREE.SphereGeometry(0.0015, 6, 4), MAT.red, 0.09, 0.172);
  // folding wire stock
  for (const sd of [-1, 1]) { P.add(rbox(0.006, 0.006, 0.2, 0.002), MAT.dark, -0.16, 0.115, sd * 0.016); P.add(rbox(0.006, 0.006, 0.2, 0.002), MAT.dark, -0.16, 0.04, sd * 0.016, -0.32, 0, 0); }
  P.add(rbox(0.04, 0.1, 0.014, 0.004), MAT.rubber, -0.265, 0.085);
  const MG = new Parts();
  MG.add(ext([[-0.025, 0.02], [0.025, 0.02], [0.03, -0.17], [-0.02, -0.17]], 0.026, 0.003), MAT.dark);
  MG.add(rbox(0.03, 0.012, 0.056, 0.003), A, 0.005, -0.172);
  const CH = new Parts();
  for (const sd of [-1, 1]) CH.add(rbox(0.012, 0.01, 0.014, 0.003), MAT.dark, 0, 0, sd * 0.027);
  return { P, parts: { mag: [MG, [0.1, 0.03]], handle: [CH, [-0.04, 0.12]] }, hand: [-0.018, -0.012],
    pts: { fore: [0.2, -0.02, 0], well: [0.1, 0.0], handle: [-0.04, 0.12, -0.03], butt: [-0.27, 0.085], muzzle: [0.53, 0.092], eject: [0.08, 0.1, 0.02], sight: [0.07, 0.172] } };
}

function shotgun(A) {
  const P = new Parts();
  P.add(ext([[-0.05, 0.04], [0.2, 0.04], [0.2, 0.125], [0.02, 0.13], [-0.05, 0.12]], 0.042, 0.006), MAT.metal);
  P.add(rbox(0.006, 0.026, 0.06, 0.002), MAT.dark, 0.1, 0.1, 0.021); // ejection port
  P.add(rbox(0.03, 0.006, 0.09, 0.002), MAT.dark, 0.1, 0.039); // loading port
  P.add(rbox(0.004, 0.035, 0.14, 0.002), A, 0.07, 0.085, -0.021);
  triggerGroup(P, 0.01, 0.04);
  // stock with integrated grip, coloured inlay and a thick pad
  P.add(ext([[0.0, 0.1], [-0.05, 0.12], [-0.37, 0.1], [-0.375, -0.03], [-0.33, -0.028], [-0.12, 0.035], [-0.06, -0.075], [-0.022, -0.082], [0.006, -0.06], [0.012, 0.04]], 0.04, 0.007), MAT.poly);
  P.add(rbox(0.044, 0.135, 0.022, 0.006), MAT.rubber, -0.385, 0.035);
  P.add(rbox(0.004, 0.03, 0.12, 0.002), A, -0.22, 0.07, 0.02);
  // barrel with a vented heat shield, magazine tube and cap, bead sight
  P.add(cyl(0.015, 0.015, 0.56, 14), MAT.dark, 0.48, 0.105);
  P.add(ext([[0.24, 0.112], [0.6, 0.112], [0.6, 0.128], [0.24, 0.132]], 0.034, 0.004, Array.from({ length: 6 }, (_, k) => { const f = 0.28 + k * 0.05; return [[f, 0.118], [f + 0.025, 0.118], [f + 0.025, 0.124], [f, 0.124]]; })), MAT.metal);
  P.add(cyl(0.013, 0.013, 0.48, 14), MAT.dark, 0.44, 0.068);
  P.add(cyl(0.016, 0.016, 0.03, 14), A, 0.69, 0.068);
  P.add(rbox(0.024, 0.06, 0.016, 0.004), MAT.metal, 0.69, 0.085);
  P.add(new THREE.SphereGeometry(0.004, 8, 6), MAT.brass, 0.75, 0.124);
  // pump (moves), ribbed
  const PU = new Parts();
  PU.add(cyl(0.024, 0.024, 0.15, 12), MAT.poly, 0, 0);
  for (let k = 0; k < 7; k++) PU.add(new THREE.TorusGeometry(0.0245, 0.003, 5, 14), MAT.rubber, -0.055 + k * 0.018, 0);
  PU.add(rbox(0.004, 0.012, 0.1, 0.002), A, 0, 0.0, 0.024);
  // a shell, for loading and ejecting
  const SH = new Parts(); SH.add(cyl(0.0095, 0.0095, 0.052, 10), MAT.shell, 0.006, 0); SH.add(cyl(0.0102, 0.0102, 0.014, 10), MAT.brass, -0.026, 0);
  return { P, parts: { pump: [PU, [0.42, 0.066]] }, extra: { shell: SH }, hand: [-0.035, -0.015],
    pts: { fore: [0.42, 0.04, 0], well: [0.1, 0.03], butt: [-0.39, 0.05], muzzle: [0.76, 0.105], eject: [0.1, 0.1, 0.02], sight: [0.0, 0.14] } };
}

function sniper(A) {
  const P = new Parts();
  P.add(cyl(0.024, 0.024, 0.27, 16), MAT.metal, 0.08, 0.1);
  P.add(rbox(0.006, 0.02, 0.07, 0.002), MAT.dark, 0.1, 0.113, 0.02);
  // chassis: long forend, thumb-hole grip, adjustable stock and a cheek riser
  P.add(ext([[0.58, 0.085], [0.58, 0.05], [0.22, 0.04], [0.06, 0.04], [0.02, 0.04], [0.012, -0.06], [-0.022, -0.082], [-0.06, -0.074], [-0.07, 0.02], [-0.42, 0.04], [-0.43, -0.06], [-0.39, -0.062], [-0.19, 0.0], [-0.1, 0.05], [-0.08, 0.09], [0.4, 0.09]], 0.05, 0.006,
    [[[-0.12, 0.03], [-0.36, 0.035], [-0.36, -0.01], [-0.2, 0.0]]]), MAT.poly);
  P.add(rbox(0.054, 0.14, 0.02, 0.006), MAT.rubber, -0.44, 0.0);
  P.add(rbox(0.04, 0.03, 0.16, 0.008), MAT.poly, -0.25, 0.055);
  for (const sd of [-1, 1]) { P.add(rbox(0.004, 0.025, 0.25, 0.002), A, 0.35, 0.068, sd * 0.026); P.add(rbox(0.004, 0.02, 0.14, 0.002), A, -0.25, 0.04, sd * 0.026); }
  triggerGroup(P, 0.02, 0.04);
  // heavy fluted barrel and a muzzle brake
  P.add(cyl(0.013, 0.017, 0.72, 16), MAT.dark, 0.57, 0.1);
  for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; P.add(rbox(0.004, 0.004, 0.36, 0.001), MAT.metal, 0.52, 0.1 + Math.sin(a) * 0.0155, Math.cos(a) * 0.0155); }
  P.add(rbox(0.036, 0.03, 0.08, 0.005), MAT.dark, 0.96, 0.1);
  for (const k of [0, 1, 2]) for (const sd of [-1, 1]) P.add(rbox(0.006, 0.022, 0.012, 0.001), MAT.rubber, 0.935 + k * 0.022, 0.1, sd * 0.017);
  // scope on two rings, with turrets and lenses
  rail(P, -0.07, 0.22, 0.126, 0.02);
  for (const f of [0.0, 0.17]) { P.add(rbox(0.03, 0.04, 0.022, 0.004), MAT.dark, f, 0.15); P.add(ring(0.019, 0.005), MAT.dark, f, 0.178); }
  P.add(cyl(0.017, 0.017, 0.3, 16), MAT.dark, 0.08, 0.178);
  P.add(cyl(0.028, 0.017, 0.1, 18), MAT.dark, 0.275, 0.178);
  P.add(cyl(0.017, 0.023, 0.07, 16), MAT.dark, -0.105, 0.178);
  P.add(ring(0.028, 0.004), A, 0.325, 0.178); P.add(ring(0.023, 0.003), A, -0.14, 0.178);
  P.add(new THREE.CylinderGeometry(0.011, 0.011, 0.024, 14), MAT.metal, 0.085, 0.204); P.add(new THREE.CylinderGeometry(0.011, 0.011, 0.024, 14).rotateZ(Math.PI / 2), MAT.metal, 0.085, 0.178, 0.026);
  opticLens(P, 0.325, 0.178, 0.025); opticLens(P, -0.14, 0.178, 0.02);
  // folded bipod
  for (const sd of [-1, 1]) P.add(cyl(0.005, 0.005, 0.2, 8), MAT.dark, 0.44, 0.035, sd * 0.012);
  P.add(rbox(0.036, 0.016, 0.03, 0.004), MAT.dark, 0.55, 0.038);
  // bolt (moves): body with a handle sticking out to the right and a knob
  const BO = new Parts();
  BO.add(cyl(0.012, 0.012, 0.06, 12), MAT.metal, 0, 0);
  BO.add(cyl(0.005, 0.005, 0.05, 8), MAT.metal, -0.01, -0.012, 0.025, 0, -Math.PI / 2, 0);
  BO.add(new THREE.SphereGeometry(0.011, 12, 8), MAT.dark, -0.01, -0.016, 0.05);
  const RD = new Parts(); RD.add(cyl(0.004, 0.006, 0.025, 8), MAT.brass, 0.03, 0); RD.add(cyl(0.0065, 0.0065, 0.055, 10), MAT.brass, -0.01, 0); // one round
  return { P, parts: { bolt: [BO, [-0.06, 0.1]] }, extra: { round: RD }, hand: [-0.03, -0.02],
    pts: { fore: [0.42, 0.04, 0], well: [0.1, 0.12, 0.02], handle: [-0.07, 0.084, 0.05], butt: [-0.44, 0.06], muzzle: [1.0, 0.1], eject: [0.1, 0.115, 0.02], sight: [-0.14, 0.178] } };
}

function pistol(A) {
  const P = new Parts();
  // frame with a rail, trigger guard and an angled grip with coloured panels
  P.add(ext([[-0.03, 0.0], [0.16, 0.0], [0.16, 0.028], [-0.03, 0.03]], 0.026, 0.004), MAT.poly);
  row(P, MAT.dark, 4, 0.1, 0.15, -0.003, 0, 0.024, 0.004, 0.006);
  triggerGroup(P, 0.0, 0.002, 0.8);
  P.add(ext([[0.012, 0.005], [-0.03, 0.005], [-0.052, -0.1], [-0.012, -0.104], [0.008, -0.03]], 0.03, 0.005), MAT.poly);
  for (const sd of [-1, 1]) P.add(ext([[0.0, -0.012], [-0.026, -0.012], [-0.042, -0.085], [-0.016, -0.088]], 0.004, 0.001), A, 0, 0, sd * 0.015);
  P.add(rbox(0.008, 0.012, 0.01, 0.002), MAT.dark, -0.038, 0.035); // hammer
  P.add(cyl(0.008, 0.008, 0.012, 10), MAT.dark, 0.17, 0.047); // barrel tip
  // slide (moves): serrations, ejection port, sights
  const SL = new Parts();
  SL.add(ext([[-0.035, 0.0], [0.17, 0.0], [0.17, 0.028], [0.16, 0.035], [-0.03, 0.035], [-0.035, 0.03]], 0.028, 0.003), MAT.metal);
  for (const sd of [-1, 1]) { row(SL, MAT.dark, 6, -0.03, -0.005, 0.016, sd * 0.0145, 0.002, 0.02, 0.003); row(SL, MAT.dark, 4, 0.13, 0.15, 0.016, sd * 0.0145, 0.002, 0.018, 0.003); }
  SL.add(rbox(0.004, 0.014, 0.04, 0.001), MAT.dark, 0.05, 0.022, 0.0145);
  SL.add(rbox(0.006, 0.008, 0.006, 0.001), MAT.dark, 0.16, 0.039); SL.add(rbox(0.022, 0.009, 0.008, 0.002), MAT.dark, -0.025, 0.039);
  SL.add(rbox(0.024, 0.003, 0.06, 0.001), A, 0.07, 0.035);
  const MG = new Parts();
  MG.add(ext([[0.015, 0.09], [-0.012, 0.09], [-0.012, 0.0], [0.015, 0.0]], 0.022, 0.002), MAT.dark, 0, 0, 0, 0, 0, 0);
  MG.add(rbox(0.032, 0.01, 0.046, 0.003), A, 0.0, -0.004);
  return { P, parts: { slide: [SL, [0, 0.03]], mag: [MG, [-0.03, -0.1]] }, hand: [-0.02, -0.045], magTilt: -0.22,
    pts: { fore: [-0.025, -0.055, -0.03], well: [-0.03, -0.1], handle: [-0.02, 0.05, 0], butt: [-0.05, -0.03], muzzle: [0.18, 0.047], eject: [0.05, 0.055, 0.018], sight: [-0.02, 0.075] } };
}

function launcher(A) {
  const P = new Parts();
  P.add(cyl(0.062, 0.062, 1.0, 22), MAT.olive, 0.05, 0.1);
  P.add(cyl(0.062, 0.085, 0.1, 22), MAT.olive, -0.5, 0.1);
  P.add(ring(0.064, 0.008, 24), MAT.dark, 0.55, 0.1); P.add(ring(0.084, 0.006, 24), MAT.dark, -0.55, 0.1);
  for (const f of [0.38, 0.42, -0.3, -0.26]) P.add(ring(0.063, 0.005, 24), A, f, 0.1);
  // grips, trigger housing, shoulder pad and a boxy sight on the left
  P.add(ext([[0.008, 0.045], [-0.03, 0.045], [-0.052, -0.07], [-0.016, -0.078], [0.01, -0.06], [0.014, 0.02]], 0.032, 0.005), MAT.poly);
  P.add(rbox(0.04, 0.04, 0.12, 0.006), MAT.dark, 0.02, 0.05);
  triggerGroup(P, 0.02, 0.04);
  P.add(new THREE.CylinderGeometry(0.016, 0.018, 0.1, 12), MAT.poly, 0.22, -0.005);
  P.add(rbox(0.07, 0.03, 0.2, 0.01), MAT.rubber, -0.12, 0.04);
  P.add(rbox(0.04, 0.05, 0.1, 0.006), MAT.dark, 0.0, 0.14, -0.075); P.add(rbox(0.004, 0.03, 0.06, 0.002), A, 0.0, 0.14, -0.096);
  const lens = new THREE.CircleGeometry(0.016, 14); P.add(lens, MAT.glass, 0.051, 0.145, -0.075); P.add(lens.clone().rotateY(Math.PI), MAT.glass, -0.051, 0.145, -0.075);
  // the rocket (moves): warhead with a nose cone and fins, its body slides into the tube
  const RK = new Parts();
  RK.add(cyl(0.004, 0.05, 0.11, 18), MAT.warhead, 0.155, 0); RK.add(cyl(0.05, 0.05, 0.1, 18), MAT.warhead, 0.05, 0);
  RK.add(ring(0.05, 0.005), A, 0.09, 0); RK.add(cyl(0.022, 0.022, 0.3, 12), MAT.dark, -0.15, 0);
  for (let k = 0; k < 4; k++) RK.add(rbox(0.004, 0.05, 0.06, 0.001), MAT.dark, -0.27, Math.sin(k * Math.PI / 2) * 0.02, Math.cos(k * Math.PI / 2) * 0.02, 0, 0, k * Math.PI / 2);
  return { P, parts: { rocket: [RK, [0.55, 0.1]] }, hand: [-0.02, -0.012],
    pts: { fore: [0.22, -0.05, 0], well: [0.62, 0.1], butt: [-0.12, 0.02], muzzle: [0.56, 0.1], sight: [0.0, 0.145, -0.075] } };
}

// Three more, built on the same parts: a long-barrelled marksman rifle with a mid-range scope, a light machine gun with
// a box magazine and a folded bipod, and a heavy hand cannon with a ported barrel.
function marksman(A) {
  const spec = assaultRifle(A), P = spec.P;
  P.add(cyl(0.012, 0.012, 0.22, 12), MAT.dark, 0.8, 0.105); // longer barrel
  P.add(cyl(0.02, 0.02, 0.07, 12), MAT.dark, 0.93, 0.105); for (const sd of [-1, 1]) P.add(rbox(0.004, 0.012, 0.03, 0.001), MAT.rubber, 0.93, 0.105, sd * 0.019);
  // a 4x scope on tall rings above the red dot's rail
  for (const f of [-0.02, 0.12]) P.add(rbox(0.03, 0.05, 0.016, 0.004), MAT.dark, f, 0.17);
  P.add(cyl(0.019, 0.019, 0.24, 16), MAT.dark, 0.05, 0.215); P.add(cyl(0.028, 0.019, 0.07, 16), MAT.dark, 0.2, 0.215); P.add(cyl(0.019, 0.024, 0.05, 16), MAT.dark, -0.09, 0.215);
  P.add(ring(0.02, 0.004), A, 0.11, 0.215); opticLens(P, 0.235, 0.215, 0.026); opticLens(P, -0.115, 0.215, 0.022);
  P.add(cyl(0.008, 0.008, 0.02, 10), MAT.dark, 0.05, 0.24); P.add(cyl(0.008, 0.008, 0.02, 10), MAT.dark, 0.05, 0.215, 0.026, Math.PI / 2, 0, 0);
  return { ...spec, pts: { ...spec.pts, muzzle: [0.97, 0.105], sight: [0.05, 0.215] } };
}
function lightMG(A) {
  const spec = assaultRifle(A), P = spec.P;
  P.add(cyl(0.04, 0.04, 0.3, 10), MAT.dark, 0.34, 0.105, 0, 0, 0, Math.PI / 10); // heavy ventilated shroud over the handguard
  for (let k = 0; k < 6; k++) P.add(rbox(0.082, 0.012, 0.018, 0.002), MAT.metal, 0.22 + k * 0.045, 0.105);
  P.add(cyl(0.014, 0.014, 0.26, 12), MAT.dark, 0.62, 0.105); P.add(cyl(0.022, 0.018, 0.08, 12), MAT.dark, 0.78, 0.105);
  P.add(rbox(0.012, 0.03, 0.05, 0.003), MAT.dark, 0.06, 0.15); P.add(rbox(0.016, 0.014, 0.03, 0.004), A, 0.06, 0.17); // carry handle
  for (const sd of [-1, 1]) P.add(cyl(0.005, 0.005, 0.24, 8), MAT.dark, 0.6, 0.075, sd * 0.012); // folded bipod legs under the barrel
  P.add(rbox(0.03, 0.02, 0.03, 0.004), MAT.dark, 0.48, 0.08);
  // the magazine becomes a box with a coloured lid; it still drops out and goes back in when you reload
  const MG = new Parts();
  MG.add(rbox(0.07, 0.11, 0.1, 0.008), MAT.olive, 0.0, -0.045); MG.add(rbox(0.072, 0.012, 0.102, 0.004), A, 0.0, 0.012);
  for (let k = 0; k < 3; k++) MG.add(rbox(0.074, 0.006, 0.006, 0.001), MAT.dark, -0.03 + k * 0.03, -0.045);
  return { ...spec, parts: { ...spec.parts, mag: [MG, [0.135, 0.02]] }, pts: { ...spec.pts, muzzle: [0.82, 0.105] } };
}
function handCannon(A) {
  const spec = pistol(A), P = spec.P;
  P.add(cyl(0.011, 0.011, 0.12, 12), MAT.metal, 0.22, 0.047); P.add(rbox(0.024, 0.022, 0.05, 0.004), MAT.dark, 0.27, 0.047); // long barrel and a ported compensator
  for (const sd of [-1, 1]) P.add(rbox(0.002, 0.008, 0.014, 0.001), MAT.rubber, 0.275, 0.054, sd * 0.012);
  P.add(rbox(0.03, 0.02, 0.07, 0.004), MAT.dark, 0.08, 0.065); P.add(rbox(0.031, 0.004, 0.06, 0.001), A, 0.08, 0.076); // top rib
  return { ...spec, pts: { ...spec.pts, muzzle: [0.3, 0.047] } };
}
const BUILDERS = { ar: assaultRifle, smg, shotgun, sniper, pistol, rocket: launcher, dmr: marksman, lmg: lightMG, hcannon: handCannon };
const SCALE = { ar: 0.92, smg: 0.92, shotgun: 0.92, sniper: 0.92, pistol: 1, rocket: 1, dmr: 0.92, lmg: 0.94, hcannon: 1.08 };
// the new guns move like the ones they're built on (reloads, recoil, cases)
export const FAMILY = { dmr: 'ar', lmg: 'ar', hcannon: 'pistol' };
const templates = new Map();
// convert design coordinates (f, y, x) relative to the hand into the gun's frame
const toGun = (p, hand, s) => [(p[2] || 0) * s, (p[1] - hand[1]) * s, -(p[0] - hand[0]) * s];

export function buildGun(id, rarityColor) {
  const key = id + rarityColor;
  let t = templates.get(key);
  if (!t) {
    const spec = (BUILDERS[id] || assaultRifle)(accent(rarityColor)), s = SCALE[id] || 1, hand = spec.hand;
    t = new THREE.Group(); t.name = 'gun';
    const inner = new THREE.Group(); inner.scale.setScalar(s); inner.position.set(0, -hand[1] * s, hand[0] * s); t.add(inner);
    inner.add(spec.P.group('body'));
    const pts = {};
    for (const [k, p] of Object.entries(spec.pts)) pts[k] = toGun(p, hand, s);
    for (const [name, [parts, at]] of Object.entries(spec.parts)) {
      const g = parts.group(name); g.position.set(0, at[1], -at[0]);
      if (name === 'mag' && spec.magTilt) g.rotation.x = spec.magTilt;
      g.userData.home = [g.position.x, g.position.y, g.position.z]; inner.add(g);
      pts[name + 'Home'] = toGun([at[0], at[1]], hand, s);
    }
    for (const [name, parts] of Object.entries(spec.extra || {})) { const g = parts.group(name); g.visible = false; g.userData.home = [0, 0, 0]; inner.add(g); }
    t.userData = { id: FAMILY[id] || id, model: id, pts, scale: s };
    templates.set(key, t);
  }
  const g = t.clone(true);
  g.userData = JSON.parse(JSON.stringify(t.userData));
  return g;
}
// a spent case for the ejection effect
const caseGeo = {};
export function casingMesh(kind) {
  if (kind === 'shell') { const g = new THREE.Group(); const a = new THREE.Mesh(cyl(0.0095, 0.0095, 0.05, 8), MAT.shell); const b = new THREE.Mesh(cyl(0.0102, 0.0102, 0.013, 8), MAT.brass); b.position.z = 0.03; g.add(a, b); return g; }
  if (!caseGeo[kind]) caseGeo[kind] = kind === 'big' ? cyl(0.005, 0.0065, 0.06, 8) : cyl(0.0045, 0.0055, 0.026, 8);
  return new THREE.Mesh(caseGeo[kind], MAT.brass);
}
export const GUN_MATS = MAT;

/* ---------- the pickaxe: a hickory handle with a rubber grip, a forged steel head with a pick and a chisel blade ----------
   Same layout as before: the handle runs up +y from the hand (y = 0) and the head sits across the top along z. */
let pickTemplate = null;
function canvasTex(w, h, draw, srgb = true) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }
function woodTex() {
  return canvasTex(128, 512, (g, w, h) => {
    g.fillStyle = '#86674a'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 70; k++) { // long grain lines, wavering a little
      const x0 = Math.random() * w, dark = Math.random() < 0.6;
      g.strokeStyle = dark ? `rgba(70,38,16,${0.15 + Math.random() * 0.3})` : `rgba(220,170,110,${0.1 + Math.random() * 0.2})`; g.lineWidth = 0.6 + Math.random() * 1.6;
      g.beginPath(); for (let y = 0; y <= h; y += 16) g.lineTo(x0 + Math.sin(y * 0.02 + k) * 3 + Math.sin(y * 0.07 + k * 3) * 1.2, y); g.stroke();
    }
    for (let k = 0; k < 5; k++) { const y = Math.random() * h, x = Math.random() * w; g.fillStyle = 'rgba(60,30,12,0.35)'; g.beginPath(); g.ellipse(x, y, 3, 9, 0, 0, 7); g.fill(); } // knots
    for (let k = 0; k < 300; k++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.08})`; g.fillRect(Math.random() * w, Math.random() * h, 1, 3); } // grime
  });
}
function steelRough() { // brushed, scuffed steel: lighter marks are rougher
  return canvasTex(256, 64, (g, w, h) => {
    g.fillStyle = '#6a6a6a'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 400; k++) { const v = 60 + Math.random() * 120 | 0; g.strokeStyle = `rgb(${v},${v},${v})`; g.globalAlpha = 0.25; g.beginPath(); const x = Math.random() * w, y = Math.random() * h; g.moveTo(x, y); g.lineTo(x + 6 + Math.random() * 30, y + (Math.random() - 0.5) * 2); g.stroke(); }
    g.globalAlpha = 1;
  }, false);
}
export function buildPickaxe() {
  if (!pickTemplate) {
    const g = new THREE.Group();
    const wood = S({ map: woodTex(), color: 0xd8cbbb, roughness: 0.62, metalness: 0 });
    const rough = steelRough();
    const steel = S({ color: 0x5d636b, metalness: 0.85, roughness: 0.45, roughnessMap: rough });
    const edge = S({ color: 0xc9ced4, metalness: 0.95, roughness: 0.22 }); // honed edges, worn bright
    const black = S({ color: 0x23262a, metalness: 0.6, roughness: 0.5 });
    const grip = S({ color: 0x1a1b1d, roughness: 0.88 });
    const accentM = S({ color: 0xff8a00, roughness: 0.5, metalness: 0.2 });
    // handle: a lathed shaft, a little thicker at the head and flared at the knob
    const prof = [[0.0, -0.06], [0.024, -0.06], [0.03, -0.045], [0.026, -0.02], [0.02, 0.05], [0.0175, 0.3], [0.019, 0.6], [0.023, 0.8], [0.025, 0.9], [0.0, 0.9]];
    const shaft = new THREE.Mesh(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 18), wood);
    shaft.scale.set(1, 1, 1.35); shaft.castShadow = true; g.add(shaft); // oval, as real handles are
    // rubber grip, wrapped in ridges, with a pommel cap
    const gp = []; for (let k = 0; k <= 24; k++) { const y = -0.04 + k * 0.011; gp.push(new THREE.Vector2(0.0225 + (k % 2 ? 0.0025 : 0) + (k < 3 ? 0.004 : 0), y)); }
    gp.unshift(new THREE.Vector2(0, -0.04)); gp.push(new THREE.Vector2(0, gp[gp.length - 1].y));
    const gr = new THREE.Mesh(new THREE.LatheGeometry(gp, 18), grip); gr.scale.set(1, 1, 1.35); g.add(gr);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.03, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), black); cap.rotation.x = Math.PI; cap.position.y = -0.06; cap.scale.set(1, 0.55, 1.3); g.add(cap);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0255, 0.0255, 0.012, 18), accentM); band.position.y = 0.235; band.scale.z = 1.35; g.add(band);
    // the head: a side profile with a long curved pick at -z and a flared chisel blade at +z, extruded, then tapered
    const H = new THREE.Shape();
    H.moveTo(0, 0.035); // top centre over the socket
    H.quadraticCurveTo(-0.14, 0.04, -0.3, -0.03); // top of the pick, curving down
    H.lineTo(-0.315, -0.045); // the point
    H.quadraticCurveTo(-0.16, -0.005, -0.03, -0.035); // underside back to the socket
    H.lineTo(0.03, -0.035);
    H.quadraticCurveTo(0.12, -0.02, 0.2, -0.075); // underside of the blade
    H.lineTo(0.212, -0.06); H.lineTo(0.205, -0.01); // the chisel edge
    H.quadraticCurveTo(0.12, 0.04, 0.0, 0.035);
    const hg = new THREE.ExtrudeGeometry(H, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2, curveSegments: 18 });
    hg.translate(0, 0, -0.02);
    { // taper: the pick narrows to a point, the blade thins towards its edge but widens across
      const p = hg.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i);
        const k = x < 0 ? 1 - Math.min(1, -x / 0.32) * 0.88 : 1 - Math.min(1, x / 0.21) * 0.55 ;
        const flare = x > 0 ? 1 + Math.pow(Math.min(1, x / 0.21), 2) * 0.9 : 1;
        p.setZ(i, z * k * (x > 0 ? flare * 0.6 : 1));
      }
      hg.computeVertexNormals();
    }
    hg.rotateY(Math.PI / 2); // profile x -> along z (the pick points to +z after this; turn it to face forward)
    hg.rotateY(Math.PI);
    const head = new THREE.Mesh(hg, steel); head.position.y = 0.86; head.castShadow = true; g.add(head);
    // bright worn tips
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.006, 0.05, 8), edge); tip.rotation.x = -Math.PI / 2 - 0.25; tip.position.set(0, 0.86 - 0.035, -0.29); g.add(tip);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.05, 0.006), edge); blade.position.set(0, 0.86 - 0.04, 0.206); blade.rotation.x = -0.12; g.add(blade);
    // the eye/socket collar, a wedge in the top and two rivets each side
    const collar = new THREE.Mesh(new RoundedBoxGeometry(0.06, 0.1, 0.075, 2, 0.008), black); collar.position.y = 0.85; g.add(collar);
    const wedge = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.008, 0.05), black); wedge.position.y = 0.903; g.add(wedge);
    for (const sx of [-1, 1]) for (const z of [-0.02, 0.02]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.006, 10), edge); r.rotation.z = Math.PI / 2; r.position.set(sx * 0.031, 0.85, z); g.add(r); }
    // langets: steel straps running down the handle below the head
    for (const sx of [-1, 1]) { const l = new THREE.Mesh(new RoundedBoxGeometry(0.004, 0.14, 0.022, 2, 0.0015), black); l.position.set(sx * 0.0215, 0.75, 0); g.add(l); for (const y of [0.71, 0.79]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.004, 8), edge); r.rotation.z = Math.PI / 2; r.position.set(sx * 0.024, y, 0); g.add(r); } }
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    pickTemplate = g;
  }
  return pickTemplate.clone(true);
}
