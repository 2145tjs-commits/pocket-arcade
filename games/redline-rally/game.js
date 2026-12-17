// Redline Rally: 3D circuit racing against five rivals.
// The track is a closed spline turned into a road, curbs and barriers; cars use simple arcade physics
// (grip that lets go under the handbrake), and the rivals follow a racing line and brake for corners.
import * as THREE from '../stormfall/vendor/three.module.js';
import { GLTFLoader } from '../lost-levels/vendor/loaders/GLTFLoader.js';
import { EffectComposer } from '../stormfall/vendor/postprocessing/EffectComposer.js';
import { RenderPass } from '../stormfall/vendor/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../stormfall/vendor/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../stormfall/vendor/postprocessing/OutputPass.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t;
const wrapPi = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const fmtT = (t) => { if (!isFinite(t)) return '-'; const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s.toFixed(3).padStart(6, '0')}`; };
const ORD = ['1st', '2nd', '3rd', '4th', '5th', '6th'];

/* ---------------- cars ---------------- */
// models: "LowPoly Cars 01" pack supplied by the player (see CREDITS.txt). front: which way the model's nose points
const CARS = [
  { id: 'coupe', name: 'Coupe GT', vmax: 52, acc: 15, grip: 9.5, turn: 1.0, note: '' },
  { id: 'saloon', name: 'Saloon', vmax: 49, acc: 14, grip: 9, turn: 1.0, note: '' },
  { id: 'cruiser', name: 'Cruiser', vmax: 47, acc: 13.5, grip: 8.8, turn: 0.95, note: '' },
  { id: 'brute', name: 'Brute', vmax: 48, acc: 15.5, grip: 10, turn: 0.9, note: 'Heavy: wins every shove' , mass: 1.5 },
  { id: 'ranger', name: 'Ranger 4x4', vmax: 45, acc: 14, grip: 9.8, turn: 0.95, note: '' },
  { id: 'hauler', name: 'Hauler', vmax: 44, acc: 13.5, grip: 9.4, turn: 0.95, note: '' },
  { id: 'tractor', name: 'Tractor', vmax: 17, acc: 6, grip: 13, turn: 1.25, note: 'Good luck.', mass: 2 },
];
const PAINTS = ['factory', '#e0322a', '#1f6fe0', '#f5c518', '#1fa85b', '#f2f2f2', '#1b1d22', '#ff7a1a', '#8a3ad6'];
const store = (() => { try { return JSON.parse(localStorage.getItem('redline-rally') || '{}'); } catch { return {}; } })();
const save = () => { try { localStorage.setItem('redline-rally', JSON.stringify(store)); } catch { /* storage off */ } };
store.car ??= 0; store.paint ??= 0; store.laps ??= 3; store.diff ??= 1; store.best ??= {};

/* ---------------- renderer ---------------- */
const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 900);
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.12, 0.4, 0.98); composer.addPass(bloom);
composer.addPass(new OutputPass());
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); composer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

/* ---------------- textures ---------------- */
const cnv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const tex = (c, rep = true) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); return t; };
function noise(g, w, h, amt, alpha = 1) { const d = g.getImageData(0, 0, w, h); for (let i = 0; i < d.data.length; i += 4) { const n = (Math.random() - 0.5) * amt; d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n; d.data[i + 3] *= alpha; } g.putImageData(d, 0, 0); }
// asphalt across the road: u 0..1 left to right, v along the track (1 unit = 8 m). white edges, a dashed centre line
const roadT = (() => { const c = cnv(512, 512), g = c.getContext('2d'); g.fillStyle = '#3b3e43'; g.fillRect(0, 0, 512, 512); noise(g, 512, 512, 34);
  g.fillStyle = 'rgba(20,20,22,.35)'; g.fillRect(150, 0, 60, 512); g.fillRect(302, 0, 60, 512); // darker racing grooves
  g.fillStyle = '#ecece6'; g.fillRect(14, 0, 12, 512); g.fillRect(486, 0, 12, 512); g.fillRect(251, 0, 10, 220);
  noise(g, 512, 512, 18); return tex(c); })();
const grassT = (() => { const c = cnv(512, 512), g = c.getContext('2d'); g.fillStyle = '#4d8a35'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9000; i++) { g.fillStyle = `hsl(${95 + Math.random() * 25},${40 + Math.random() * 20}%,${26 + Math.random() * 18}%)`; g.fillRect(Math.random() * 512, Math.random() * 512, 2, 3 + Math.random() * 4); }
  for (let k = 0; k < 2; k++) { g.fillStyle = k ? 'rgba(80,150,60,.18)' : 'rgba(30,70,25,.2)'; for (let i = 0; i < 40; i++) { g.beginPath(); g.ellipse(Math.random() * 512, Math.random() * 512, 30 + Math.random() * 60, 20 + Math.random() * 40, 0, 0, 7); g.fill(); } }
  return tex(c); })();
const curbT = (() => { const c = cnv(64, 256), g = c.getContext('2d'); for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? '#f4f4f0' : '#d9231d'; g.fillRect(0, i * 64, 64, 64); } noise(g, 64, 256, 16); return tex(c); })();
const wallT = (() => { const c = cnv(256, 64), g = c.getContext('2d'); g.fillStyle = '#c9ced4'; g.fillRect(0, 0, 256, 64); g.fillStyle = '#9aa1a8'; g.fillRect(0, 18, 256, 6); g.fillRect(0, 40, 256, 6);
  for (let x = 0; x < 256; x += 64) { g.fillStyle = '#1f5fd1'; g.fillRect(x, 0, 32, 10); g.fillStyle = '#f4f4f0'; g.fillRect(x + 32, 0, 32, 10); } noise(g, 256, 64, 14); return tex(c); })();
const checkT = (() => { const c = cnv(128, 32), g = c.getContext('2d'); for (let x = 0; x < 16; x++) for (let y = 0; y < 4; y++) { g.fillStyle = (x + y) % 2 ? '#111' : '#f4f4f4'; g.fillRect(x * 8, y * 8, 8, 8); } const t = tex(c); t.magFilter = THREE.NearestFilter; return t; })();
const crowdT = (() => { const c = cnv(256, 128), g = c.getContext('2d'); g.fillStyle = '#3a3f48'; g.fillRect(0, 0, 256, 128);
  for (let y = 6; y < 128; y += 12) for (let x = 3; x < 256; x += 7) { g.fillStyle = `hsl(${Math.random() * 360},60%,${45 + Math.random() * 25}%)`; g.beginPath(); g.arc(x + Math.random() * 2, y, 2.6, 0, 7); g.fill(); g.fillStyle = '#e0b48c'; g.beginPath(); g.arc(x, y - 4, 1.6, 0, 7); g.fill(); }
  return tex(c); })();
const signT = (() => { const c = cnv(512, 128), g = c.getContext('2d'); g.fillStyle = '#ff4a3d'; g.fillRect(0, 0, 512, 128); g.fillStyle = '#fff'; g.font = '900 italic 78px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('REDLINE', 256, 66); return tex(c, false); })();

/* ---------------- world: sky, light, ground ---------------- */
scene.background = new THREE.Color(0x9ccaf0);
scene.fog = new THREE.Fog(0xb9d7f0, 220, 780);
const sky = new THREE.Mesh(new THREE.SphereGeometry(800, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { top: { value: new THREE.Color(0x3d86e8) }, bot: { value: new THREE.Color(0xcfe4f6) } },
  vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'uniform vec3 top, bot; varying vec3 vP; void main(){ gl_FragColor = vec4(mix(bot, top, smoothstep(0.0, 0.45, vP.y)), 1.0); }' }));
sky.renderOrder = -1; scene.add(sky);
scene.add(new THREE.HemisphereLight(0xdaeaff, 0x4d6b3a, 1.3));
const sun = new THREE.DirectionalLight(0xfff2dc, 2.6); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 200 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target);
const SUN_DIR = new THREE.Vector3(-0.45, 0.8, 0.35).normalize();

/* ---------------- the circuit ---------------- */
const CTRL = [[0, 0], [150, 0], [250, -20], [300, -90], [280, -180], [200, -210], [140, -170], [80, -190], [10, -280], [-100, -300], [-200, -250], [-230, -150], [-170, -90], [-180, -20], [-250, 30], [-260, 120], [-180, 170], [-60, 150], [-20, 80], [-60, 30]];
const curve = new THREE.CatmullRomCurve3(CTRL.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal', 0.5);
const NS = 1400, HW = 7.5, WALL = HW + 6.5; // samples, half road width, barrier distance from the centre line
const T = { px: new Float32Array(NS), pz: new Float32Array(NS), tx: new Float32Array(NS), tz: new Float32Array(NS), nx: new Float32Array(NS), nz: new Float32Array(NS), curv: new Float32Array(NS), line: new Float32Array(NS), s: new Float32Array(NS + 1), len: 0 };
{ const pts = curve.getSpacedPoints(NS);
  for (let i = 0; i < NS; i++) { const a = pts[i], b = pts[(i + 1) % NS]; T.px[i] = a.x; T.pz[i] = a.z; let tx = b.x - a.x, tz = b.z - a.z; const l = Math.hypot(tx, tz) || 1; T.tx[i] = tx / l; T.tz[i] = tz / l; T.nx[i] = -T.tz[i]; T.nz[i] = T.tx[i]; T.s[i + 1] = T.s[i] + l; }
  T.len = T.s[NS];
  for (let i = 0; i < NS; i++) { const p = (i - 6 + NS) % NS, n = (i + 6) % NS; T.curv[i] = wrapPi(Math.atan2(T.tz[n], T.tx[n]) - Math.atan2(T.tz[p], T.tx[p])) / (T.s[i] - T.s[p] + T.s[n] - T.s[i] + (n < i ? T.len : 0) + (p > i ? T.len : 0) || 1); }
  // racing line: smoothed, keep to the inside of each bend
  const raw = Array.from({ length: NS }, (_, i) => clamp(-T.curv[i] * 260, -1, 1) * HW * 0.62);
  for (let i = 0; i < NS; i++) { let a = 0; for (let k = -30; k <= 30; k++) a += raw[(i + k + NS) % NS]; T.line[i] = a / 61; }
}
const SEG = T.len / NS;
function nearest(x, z, hint) { // closest sample, searching around the last one (or everywhere)
  let best = 0, bd = 1e18;
  if (hint >= 0) { for (let k = -40; k <= 40; k++) { const i = (hint + k + NS) % NS, d = (T.px[i] - x) ** 2 + (T.pz[i] - z) ** 2; if (d < bd) { bd = d; best = i; } } }
  else for (let i = 0; i < NS; i++) { const d = (T.px[i] - x) ** 2 + (T.pz[i] - z) ** 2; if (d < bd) { bd = d; best = i; } }
  return best;
}
const lateral = (i, x, z) => (x - T.px[i]) * T.nx[i] + (z - T.pz[i]) * T.nz[i];

function ribbon(off0, off1, y0, y1, mat, vScale, uSpan = [0, 1], filter = null) { // a strip along the track between two lateral offsets
  const pos = [], uv = [], nor = [], idx = [];
  for (let i = 0; i <= NS; i++) {
    const k = i % NS, x = T.px[k], z = T.pz[k], nx = T.nx[k], nz = T.nz[k], v = T.s[i] / vScale;
    pos.push(x + nx * off0, y0, z + nz * off0, x + nx * off1, y1, z + nz * off1); uv.push(uSpan[0], v, uSpan[1], v);
    if (y0 === y1) nor.push(0, 1, 0, 0, 1, 0); else { const sx = Math.sign(off0) || 1; nor.push(-nx * sx, 0, -nz * sx, -nx * sx, 0, -nz * sx); }
    if (i < NS && (!filter || filter(k))) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  const m = new THREE.Mesh(g, mat); m.receiveShadow = true; scene.add(m); return m;
}
const world = (() => {
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), new THREE.MeshStandardMaterial({ map: grassT, roughness: 1 })); grassT.repeat.set(160, 160);
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; ground.receiveShadow = true; scene.add(ground);
  ribbon(HW, -HW, 0.02, 0.02, new THREE.MeshStandardMaterial({ map: roadT, roughness: 0.92 }), 8);
  const curbM = new THREE.MeshStandardMaterial({ map: curbT, roughness: 0.7 }), bend = (k) => Math.abs(T.curv[k]) > 0.0045;
  ribbon(HW + 1.5, HW, 0.06, 0.03, curbM, 4, [0, 1], bend); ribbon(-HW, -HW - 1.5, 0.03, 0.06, curbM, 4, [0, 1], bend);
  // a strip of sand outside the curbs, then the barriers
  const sandM = new THREE.MeshStandardMaterial({ color: 0xc9b48a, roughness: 1 });
  ribbon(WALL - 0.3, HW + 1.5, 0.015, 0.015, sandM, 8, [0, 1], bend); ribbon(-HW - 1.5, -WALL + 0.3, 0.015, 0.015, sandM, 8, [0, 1], bend);
  const wallM = new THREE.MeshStandardMaterial({ map: wallT, roughness: 0.5, metalness: 0.3, side: THREE.DoubleSide });
  for (const sgn of [1, -1]) { const pos = [], uv = [], idx = [];
    for (let i = 0; i <= NS; i++) { const k = i % NS, x = T.px[k] + T.nx[k] * WALL * sgn, z = T.pz[k] + T.nz[k] * WALL * sgn, v = T.s[i] / 6; pos.push(x, 0, z, x, 1.1, z); uv.push(v, 1, v, 0); if (i < NS) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, wallM); m.castShadow = m.receiveShadow = true; scene.add(m); }
  // start / finish: checkered line, grid boxes, a gantry with lights, grandstands
  const s0 = 0, sx = T.px[s0], sz = T.pz[s0], yaw = Math.atan2(T.tx[s0], T.tz[s0]);
  const line = new THREE.Mesh(new THREE.PlaneGeometry(HW * 2, 2), new THREE.MeshStandardMaterial({ map: checkT, roughness: 0.8 })); checkT.repeat.set(2, 1);
  line.rotation.set(-Math.PI / 2, 0, yaw + Math.PI / 2); line.position.set(sx, 0.035, sz); scene.add(line);
  const gantry = new THREE.Group(); gantry.position.set(sx, 0, sz); gantry.rotation.y = yaw; scene.add(gantry);
  const steel = new THREE.MeshStandardMaterial({ color: 0x3a3f47, metalness: 0.6, roughness: 0.4 });
  for (const x of [-HW - 1.5, HW + 1.5]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.6, 7.5, 0.6), steel); p.position.set(x, 3.75, 0); p.castShadow = true; gantry.add(p); }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(HW * 2 + 4, 1.6, 0.7), new THREE.MeshStandardMaterial({ map: signT, roughness: 0.6 })); beam.position.y = 7.3; beam.castShadow = true; gantry.add(beam);
  const lights = [];
  for (let k = 0; k < 5; k++) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 10), new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0xff1a10, emissiveIntensity: 0 })); l.position.set(-2.4 + k * 1.2, 6.2, 0.4); gantry.add(l); lights.push(l); }
  for (const side of [1, -1]) { // grandstands along the main straight
    const g = new THREE.Group(); scene.add(g);
    const i = 40, x = T.px[i] + T.nx[i] * (WALL + 9) * side, z = T.pz[i] + T.nz[i] * (WALL + 9) * side; g.position.set(x, 0, z); g.rotation.y = Math.atan2(T.tx[i], T.tz[i]) + (side > 0 ? -Math.PI / 2 : Math.PI / 2);
    for (let r = 0; r < 6; r++) { const step = new THREE.Mesh(new THREE.BoxGeometry(70, 0.9, 1.6), new THREE.MeshStandardMaterial({ map: crowdT, roughness: 0.9 })); crowdT.repeat.set(6, 1); step.position.set(0, 0.45 + r * 0.9, r * 1.6); step.castShadow = step.receiveShadow = true; g.add(step); }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(72, 0.4, 11), new THREE.MeshStandardMaterial({ color: 0xe8ecef, roughness: 0.5 })); roof.position.set(0, 9.5, 4); roof.castShadow = true; g.add(roof);
    for (const px of [-34, 0, 34]) { const c = new THREE.Mesh(new THREE.BoxGeometry(0.5, 9.5, 0.5), steel); c.position.set(px, 4.75, 9); g.add(c); }
  }
  // trees and boards, never on the track (checked against a coarse grid of the track's samples)
  const grid = new Map(), key = (x, z) => `${Math.floor(x / 20)},${Math.floor(z / 20)}`;
  for (let i = 0; i < NS; i += 2) { const k = key(T.px[i], T.pz[i]); (grid.get(k) || grid.set(k, []).get(k)).push(i); }
  const clear = (x, z, r) => { const gx = Math.floor(x / 20), gz = Math.floor(z / 20); for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (const i of grid.get(`${gx + a},${gz + b}`) || []) if ((T.px[i] - x) ** 2 + (T.pz[i] - z) ** 2 < r * r) return false; return true; };
  const trunkG = new THREE.CylinderGeometry(0.25, 0.35, 3, 6), leafG = new THREE.IcosahedronGeometry(2.6, 0), coneG = new THREE.ConeGeometry(2.4, 7, 7);
  const trunkM = new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 1, flatShading: true }), leafM = new THREE.MeshStandardMaterial({ color: 0x4f8f3a, roughness: 0.9, flatShading: true }), pineM = new THREE.MeshStandardMaterial({ color: 0x2f6b3a, roughness: 0.9, flatShading: true });
  const spots = [];
  for (let n = 0; n < 1400 && spots.length < 520; n++) { const x = -520 + Math.random() * 1040, z = -560 + Math.random() * 960; if (clear(x, z, WALL + 6)) spots.push([x, z, Math.random()]); }
  const trunks = new THREE.InstancedMesh(trunkG, trunkM, spots.length), leaves = new THREE.InstancedMesh(leafG, leafM, spots.length), pines = new THREE.InstancedMesh(coneG, pineM, spots.length);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(); let nl = 0, np = 0;
  spots.forEach(([x, z, r], k) => { const s = 0.8 + r * 0.7; M.compose(v.set(x, 1.5 * s, z), q.identity(), sc.set(s, s, s)); trunks.setMatrixAt(k, M);
    q.setFromEuler(new THREE.Euler(r * 2, r * 5, r * 3)); if (r < 0.55) { M.compose(v.set(x, 4.2 * s, z), q, sc.set(s, s * 0.9, s)); leaves.setMatrixAt(nl++, M); } else { M.compose(v.set(x, 5.5 * s, z), new THREE.Quaternion(), sc.set(s, s, s)); pines.setMatrixAt(np++, M); } });
  leaves.count = nl; pines.count = np;
  for (const m of [trunks, leaves, pines]) { m.castShadow = true; m.receiveShadow = true; scene.add(m); }
  for (let i = 60; i < NS; i += 140) { const side = (i / 140) % 2 ? 1 : -1, d = WALL + 2.5; const b = new THREE.Mesh(new THREE.BoxGeometry(8, 2.2, 0.3), new THREE.MeshStandardMaterial({ map: signT, roughness: 0.6 }));
    b.position.set(T.px[i] + T.nx[i] * d * side, 2.1, T.pz[i] + T.nz[i] * d * side); b.rotation.y = Math.atan2(T.tx[i], T.tz[i]) + Math.PI / 2 * side; b.castShadow = true; scene.add(b);
    for (const o of [-3, 3]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.1, 0.2), steel); p.position.copy(b.position).add(new THREE.Vector3(Math.cos(b.rotation.y) * o, -1.6, -Math.sin(b.rotation.y) * o)); scene.add(p); } }
  // mountains on the horizon
  const mtM = new THREE.MeshStandardMaterial({ color: 0x6f8aa4, roughness: 1, flatShading: true }), snowM = new THREE.MeshStandardMaterial({ color: 0xf2f6fa, roughness: 0.8, flatShading: true });
  for (let k = 0; k < 26; k++) { const a = k / 26 * Math.PI * 2 + Math.random() * 0.15, d = 600 + Math.random() * 120, h = 90 + Math.random() * 130, r = 110 + Math.random() * 90;
    const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 6), mtM); m.position.set(Math.cos(a) * d - 20, h / 2 - 2, Math.sin(a) * d - 80); scene.add(m);
    const s = new THREE.Mesh(new THREE.ConeGeometry(r * 0.3, h * 0.3, 6), snowM); s.position.set(m.position.x, h - h * 0.15 - 2, m.position.z); scene.add(s); }
  return { lights };
})();

/* ---------------- car models ---------------- */
const loader = new GLTFLoader();
const GEO = {};
async function loadCars() {
  await Promise.all(CARS.map(async (c) => { const g = await loader.loadAsync(`models/${c.id}.glb`); let geo = null; g.scene.traverse((o) => { if (o.isMesh && !geo) geo = o.geometry; }); GEO[c.id] = geo; }));
  // the pack's colour palette (Theo sent it): every face of every car picks one colour from this sheet
  CAR_TEX = await new THREE.TextureLoader().loadAsync('models/colors.jpg'); CAR_TEX.colorSpace = THREE.SRGBColorSpace; CAR_TEX.anisotropy = 4;
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const cx = cv.getContext('2d'); cx.drawImage(CAR_TEX.image, 0, 0, 256, 256); PAL = cx.getImageData(0, 0, 256, 256).data;
}
let CAR_TEX = null, PAL = null; const palUV = new Map(), bodyKey = new Map();
// where on the palette a paint colour lives (the closest colour on the sheet)
function paintUV(hex) {
  if (palUV.has(hex)) return palUV.get(hex);
  const c = new THREE.Color(hex), R = c.r * 255, G = c.g * 255, B = c.b * 255; let best = 1e9, bx = 0, by = 0;
  for (let y = 2; y < 254; y += 1) for (let x = 2; x < 254; x += 1) { const i = (y * 256 + x) * 4, d = (PAL[i] - R) ** 2 + (PAL[i + 1] - G) ** 2 + (PAL[i + 2] - B) ** 2; if (d < best) { best = d; bx = x; by = y; } }
  const uv = [(bx + 0.5) / 256, 1 - (by + 0.5) / 256]; palUV.set(hex, uv); return uv;
}
// the car's body colour: the palette spot that covers the most surface (each face uses a single spot)
function bodyOf(id, geo) {
  if (bodyKey.has(id)) return bodyKey.get(id);
  const p = geo.attributes.position, uv = geo.attributes.uv, idx = geo.index, area = new Map(), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  const n = idx ? idx.count : p.count;
  for (let t = 0; t < n; t += 3) {
    const i0 = idx ? idx.getX(t) : t, i1 = idx ? idx.getX(t + 1) : t + 1, i2 = idx ? idx.getX(t + 2) : t + 2;
    A.fromBufferAttribute(p, i0); B.fromBufferAttribute(p, i1).sub(A); C.fromBufferAttribute(p, i2).sub(A);
    const k = Math.round(uv.getX(i0) * 512) + ',' + Math.round(uv.getY(i0) * 512); area.set(k, (area.get(k) || 0) + B.cross(C).length());
  }
  let key = null, m = 0; for (const [k, v] of area) if (v > m) { m = v; key = k; }
  bodyKey.set(id, key); return key;
}
// the colour to show for a racer on the map and results: its paint, or its factory body colour
function shownPaint(r) {
  if (r.paint !== 'factory') return r.paint;
  const [u, v] = bodyOf(r.spec.id, GEO[r.spec.id]).split(',').map((n) => n / 512), x = Math.min(255, Math.floor(u * 256)), y = Math.min(255, Math.floor((1 - v) * 256)), i = (y * 256 + x) * 4;
  return `rgb(${PAL[i]},${PAL[i + 1]},${PAL[i + 2]})`;
}
// 'factory' keeps the colours the car came with; any other paint moves just the body onto that colour
function paintGeometry(id, paintHex) {
  const src = GEO[id]; if (paintHex === 'factory') return src;
  const key = bodyOf(id, src), geo = src.clone(), uv = geo.attributes.uv, [tu, tv] = paintUV(paintHex);
  for (let i = 0; i < uv.count; i++) if (Math.round(uv.getX(i) * 512) + ',' + Math.round(uv.getY(i) * 512) === key) uv.setXY(i, tu, tv);
  uv.needsUpdate = true; return geo;
}
function carMesh(id, paintHex) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(paintGeometry(id, paintHex), new THREE.MeshStandardMaterial({ map: CAR_TEX, roughness: 0.38, metalness: 0.25 }));
  m.castShadow = true; m.receiveShadow = true; g.add(m); // the models already face +z, the way the cars drive
  // a soft dark patch under the car so it sits on the road even outside the sun's shadow
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 5.2), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false })); sh.rotation.x = -Math.PI / 2; sh.position.y = 0.05; g.add(sh);
  return g;
}

/* ---------------- input ---------------- */
const keys = new Set();
addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (state === 'menu') { if (e.code === 'ArrowLeft' || e.code === 'KeyA') pickCar(-1); else if (e.code === 'ArrowRight' || e.code === 'KeyD') pickCar(1); else if (e.code === 'Enter') startRace(); return; }
  if (e.code === 'Escape' && (state === 'race' || state === 'count')) togglePause();
  else if (e.code === 'KeyC' && racing()) camMode = (camMode + 1) % 3;
  else if (e.code === 'KeyR' && state === 'race') resetCar(me);
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
const pad = () => { for (const g of navigator.getGamepads ? navigator.getGamepads() : []) if (g) return g; return null; };
function playerInput() {
  const g = pad(), ax = g ? g.axes[0] : 0;
  const up = keys.has('KeyW') || keys.has('ArrowUp') || (g && g.buttons[7]?.value > 0.2), down = keys.has('KeyS') || keys.has('ArrowDown') || (g && g.buttons[6]?.value > 0.2);
  let steer = (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) - (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0);
  if (Math.abs(ax) > 0.12) steer = -ax;
  return { throttle: up ? (g?.buttons[7]?.value || 1) : 0, brake: down ? (g?.buttons[6]?.value || 1) : 0, steer, hand: keys.has('Space') || !!(g && g.buttons[0]?.pressed) };
}

/* ---------------- sound ---------------- */
let ac = null, master = null;
function audio() {
  if (ac) return; try { ac = new AudioContext(); } catch { return; }
  master = ac.createGain(); master.gain.value = 0.5; master.connect(ac.destination);
}
function engineFor(car) { // two detuned oscillators through a filter, pitched by revs
  if (!ac) return null;
  const o1 = ac.createOscillator(), o2 = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain();
  o1.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; f.frequency.value = 900; g.gain.value = 0;
  f.Q.value = 2.2; // a resonant intake peak that sweeps with revs
  const o3 = ac.createOscillator(); o3.type = 'sine'; const g3 = ac.createGain(); g3.gain.value = 0.9; o3.connect(g3); g3.connect(f); // the low firing pulse
  o1.connect(f); o2.connect(f); f.connect(g); g.connect(master); o1.start(); o2.start(); o3.start();
  return { o1, o2, o3, f, g };
}
let skid = null;
function skidNode() {
  if (!ac || skid) return; const len = ac.sampleRate, buf = ac.createBuffer(1, len, len), d = buf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const s = ac.createBufferSource(); s.buffer = buf; s.loop = true; const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1700; f.Q.value = 2; const g = ac.createGain(); g.gain.value = 0;
  s.connect(f); f.connect(g); g.connect(master); s.start(); skid = g;
}
function thump(v) { // a body hit plus bent-metal ring, bigger with speed
  if (!ac) return; const E = window.SFXEngine, k = Math.min(1.6, v * 0.09);
  E.fx(ac, master, 'thud', { v: k }); E.noise(ac, master, 0.05, 2600, 0.2 * k, 'bandpass', 1.2);
  for (const [f, g] of [[640, 0.05], [1060, 0.035], [1750, 0.02]]) E.tone(ac, master, f * (0.9 + Math.random() * 0.2), 0.3, 'sine', g * k, f * 0.97, 0.01);
}
function beep(f, d = 0.18, v = 0.25) { if (!ac) return; window.SFXEngine.tone(ac, master, f, d, 'square', v); }
const GEARS = [0, 9, 17, 25, 33, 42, 60];
const gearOf = (v, vmax) => { const k = Math.abs(v) / vmax * 52; let g = 1; while (g < 6 && k > GEARS[g]) g++; return g; };
const revsOf = (v, vmax) => { const k = Math.abs(v) / vmax * 52, g = gearOf(v, vmax), lo = GEARS[g - 1], hi = GEARS[g]; return clamp((k - lo) / (hi - lo), 0, 1); };

/* ---------------- skid marks ---------------- */
const SKID_MAX = 1200;
const skidGeo = new THREE.BufferGeometry(); skidGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SKID_MAX * 6 * 3), 3));
const skidMesh = new THREE.Mesh(skidGeo, new THREE.MeshBasicMaterial({ color: 0x0b0b0b, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })); skidMesh.frustumCulled = false; scene.add(skidMesh);
let skidN = 0;
function addSkid(ax, az, bx, bz, w) {
  const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz); if (l < 0.05 || l > 3) return;
  const px = -dz / l * w, pz = dx / l * w, y = 0.04, a = skidGeo.attributes.position.array, o = (skidN % SKID_MAX) * 18;
  a.set([ax - px, y, az - pz, bx - px, y, bz - pz, bx + px, y, bz + pz, ax - px, y, az - pz, bx + px, y, bz + pz, ax + px, y, az + pz], o);
  skidN++; skidGeo.attributes.position.needsUpdate = true; skidGeo.setDrawRange(0, Math.min(skidN, SKID_MAX) * 6);
}

/* ---------------- race state ---------------- */
let state = 'loading', racers = [], me = null, raceT = 0, countT = 0, camMode = 0, laps = 3, diff = 1, results = [];
const racing = () => state === 'race' || state === 'count' || state === 'done';
const NAMES = ['Vex', 'Nova', 'Blitz', 'Rocco', 'Juno', 'Dash', 'Orbit', 'Comet'];
function makeRacer(k, carIdx, paint, human, name) {
  const spec = CARS[carIdx], mesh = carMesh(spec.id, paint); scene.add(mesh);
  // grid: two columns behind the line
  const row = Math.floor(k / 2), col = k % 2 ? 1 : -1, i0 = (NS - 6 - row * 6) % NS;
  const r = { k, spec, mesh, paint, human, name, x: T.px[i0] + T.nx[i0] * col * 3.2, z: T.pz[i0] + T.nz[i0] * col * 3.2, h: Math.atan2(T.tx[i0], T.tz[i0]), vf: 0, vr: 0, steer: 0, yawRate: 0,
    idx: i0, lap: 0, half: false, lapStart: 0, lapTimes: [], best: Infinity, finished: false, finishT: 0, prog: 0, off: 0, slip: 0, lastX: 0, lastZ: 0, stuckT: 0, eng: null,
    skill: human ? 1 : [0.86, 0.94, 1.0][diff] * (0.97 + Math.random() * 0.05), lineBias: (Math.random() - 0.5) * 2.2, rev: 0 };
  r.lastX = r.x; r.lastZ = r.z;
  return r;
}
function startRace() {
  if (state !== 'menu' && state !== 'done') return;
  audio(); skidNode();
  for (const r of racers) { scene.remove(r.mesh); if (r.eng) { r.eng.o1.stop(); r.eng.o2.stop(); r.eng.o3.stop(); } }
  laps = store.laps; diff = store.diff;
  const pool = [0, 1, 2, 3, 4, 5].filter((c) => c !== store.car), paints = PAINTS.filter((_, i) => i !== store.paint);
  racers = [];
  const myGrid = 5; // you start at the back and fight your way up
  const names = [...NAMES].sort(() => Math.random() - 0.5);
  let ai = 0;
  for (let k = 0; k < 6; k++) {
    if (k === myGrid) racers.push(me = makeRacer(k, store.car, PAINTS[store.paint], true, 'You'));
    else { racers.push(makeRacer(k, pool[ai % pool.length], paints[(ai * 3) % paints.length], false, names[ai])); ai++; }
  }
  for (const r of racers) r.eng = engineFor(r);
  skidN = 0; skidGeo.setDrawRange(0, 0);
  raceT = 0; countT = 0; results = []; camMode = 0; camInit = false;
  state = 'count'; $('menu').hidden = true; $('results').hidden = true; $('pause').hidden = true; $('hud').hidden = false;
  $('lapOf').textContent = '/' + laps; $('posOf').textContent = '/' + racers.length;
  $('bestLap').textContent = fmtT(store.best[CARS[store.car].id] ?? Infinity);
}
function resetCar(r) { // back onto the track, facing the right way
  const i = r.idx; r.x = T.px[i] + T.nx[i] * T.line[i] * 0.5; r.z = T.pz[i] + T.nz[i] * T.line[i] * 0.5; r.h = Math.atan2(T.tx[i], T.tz[i]); r.vf = 0; r.vr = 0; r.yawRate = 0; r.stuckT = 0;
}
function togglePause() { if (state === 'paused') { state = pausedFrom; $('pause').hidden = true; } else { pausedFrom = state; state = 'paused'; $('pause').hidden = false; } }
let pausedFrom = 'race';

/* ---------------- physics ---------------- */
function aiInput(r) {
  const la = Math.round(10 + Math.abs(r.vf) * 0.55), ti = (r.idx + la) % NS;
  let off = T.line[ti] + r.lineBias;
  // pass slower cars: step out of the way of whoever is just ahead
  for (const o of racers) { if (o === r) continue; const dx = o.x - r.x, dz = o.z - r.z, fwd = dx * Math.sin(r.h) + dz * Math.cos(r.h); if (fwd > 0 && fwd < 14 && Math.abs(dx * Math.cos(r.h) - dz * Math.sin(r.h)) < 3) { const oo = lateral(o.idx, o.x, o.z); off = oo > 0 ? oo - 4 : oo + 4; } }
  off = clamp(off, -HW + 1.6, HW - 1.6);
  const tx = T.px[ti] + T.nx[ti] * off, tz = T.pz[ti] + T.nz[ti] * off, want = Math.atan2(tx - r.x, tz - r.z), err = wrapPi(want - r.h);
  // how fast can I take what's coming?
  let maxC = 0; for (let k = 0; k < 90; k += 3) maxC = Math.max(maxC, Math.abs(T.curv[(r.idx + Math.round(r.vf * 0.35) + k) % NS]));
  const vTarget = Math.min(r.spec.vmax * r.skill, Math.sqrt((15.5 * r.skill) / Math.max(maxC, 1e-4)));
  // a little catch-up: rivals far behind the leader push harder, rivals far ahead ease off a touch
  const lead = me ? me.prog - r.prog : 0, rubber = clamp(lead / 220, -0.05, 0.08);
  const v = r.vf, tgt = vTarget * (1 + rubber);
  return { throttle: v < tgt ? 1 : 0, brake: v > tgt + 3 ? 1 : 0, steer: clamp(err * 2.4, -1, 1), hand: false };
}
function stepCar(r, inp, dt) {
  const S = r.spec, sin = Math.sin(r.h), cos = Math.cos(r.h);
  if (state !== 'race' || (r.finished && !r.human)) { inp = { throttle: 0, brake: 0, steer: 0, hand: false }; r.vf *= Math.exp(-(r.finished ? 0.8 : 6) * dt); }
  // engine and brakes
  if (inp.throttle > 0) r.vf += S.acc * inp.throttle * (1 - clamp(r.vf / S.vmax, 0, 1) ** 1.6) * dt;
  if (inp.brake > 0) { if (r.vf > 0.5) r.vf -= 32 * inp.brake * dt; else r.vf = Math.max(-11, r.vf - S.acc * 0.55 * inp.brake * dt); }
  r.vf -= r.vf * (0.08 + r.off * 0.9) * dt; if (!inp.throttle && !inp.brake) r.vf -= Math.sign(r.vf) * Math.min(Math.abs(r.vf), 2.2 * dt);
  // steering: the faster you go, the less the wheels turn
  const maxSteer = 0.62 / (1 + Math.abs(r.vf) / 22) * S.turn;
  r.steer = lerp(r.steer, inp.steer * maxSteer, 1 - Math.exp(-10 * dt));
  const grip = S.grip * (inp.hand ? 0.22 : 1) * (r.off ? 0.7 : 1);
  const yawTarget = r.vf * Math.tan(r.steer) / 2.7 * (inp.hand ? 1.35 : 1);
  r.yawRate = lerp(r.yawRate, yawTarget, 1 - Math.exp(-(inp.hand ? 5 : 9) * dt));
  r.h += r.yawRate * dt;
  // sideways speed: the tyres take it away fast unless they're sliding
  r.vr += -r.yawRate * r.vf * dt * 0.35 * (inp.hand ? 1.6 : 1);
  r.vr -= r.vr * Math.min(1, grip * dt);
  r.slip = Math.abs(r.vr) + (inp.hand && Math.abs(r.vf) > 8 ? 4 : 0) + (inp.brake && r.vf > 20 ? 2 : 0);
  if (inp.hand) r.vf -= r.vf * 0.35 * dt;
  const ns = Math.sin(r.h), nc = Math.cos(r.h);
  r.x += (ns * r.vf + nc * r.vr) * dt; r.z += (nc * r.vf - ns * r.vr) * dt;
  // where am I on the track?
  r.idx = nearest(r.x, r.z, r.idx);
  const lat = lateral(r.idx, r.x, r.z);
  r.off = Math.abs(lat) > HW + 1.5 ? 1 : 0;
  if (Math.abs(lat) > WALL - 1.1) { // into the barrier: put back, lose speed, bounce off
    const push = Math.abs(lat) - (WALL - 1.1), sg = Math.sign(lat);
    r.x -= T.nx[r.idx] * push * sg; r.z -= T.nz[r.idx] * push * sg;
    const into = Math.abs(Math.sin(wrapPi(r.h - Math.atan2(T.tx[r.idx], T.tz[r.idx]))));
    if (r.human && Math.abs(r.vf) > 6) { thump(Math.abs(r.vf) * into + 4); shakeT = Math.min(0.5, Math.abs(r.vf) * into * 0.02); }
    r.vf *= 1 - into * 0.6; r.vr = -sg * 2;
    r.h = lerp(r.h, r.h + wrapPi(Math.atan2(T.tx[r.idx], T.tz[r.idx]) - r.h), 0.25);
  }
  // laps: you must reach the far side before the line counts
  const fr = r.idx / NS;
  if (fr > 0.45 && fr < 0.55) r.half = true;
  const crossed = r.prevFr > 0.9 && fr < 0.1, back = r.prevFr < 0.1 && fr > 0.9;
  if (crossed && r.half) { r.half = false; r.lap++; const lt = raceT - r.lapStart; if (r.lap > 0 && r.lapStart >= 0) onLap(r, lt); r.lapStart = raceT; }
  else if (crossed && r.lap === 0 && r.lapStart === 0 && !r.started) { r.started = true; r.lapStart = raceT; }
  if (back && !r.half) r.lap = Math.max(0, r.lap - (r.started ? 0 : 0));
  r.prevFr = fr;
  r.prog = (r.lap + (r.started ? 0 : -1)) * T.len + T.s[r.idx];
  // stuck? (AI drives itself out; you can press R)
  if (!r.human && state === 'race') { r.stuckT = Math.abs(r.vf) < 2 ? r.stuckT + dt : 0; if (r.stuckT > 3) resetCar(r); }
  // skid marks from the rear tyres
  if (r.slip > 3.5 && Math.abs(r.vf) > 5) for (const sx of [-0.8, 0.8]) { const ox = nc * sx, oz = -ns * sx, bx = -ns * 1.5, bz = -nc * 1.5; addSkid(r.lastX + ox + bx, r.lastZ + oz + bz, r.x + ox + bx, r.z + oz + bz, 0.13); }
  r.lastX = r.x; r.lastZ = r.z;
}
function onLap(r, lt) {
  r.lapTimes.push(lt); r.best = Math.min(r.best, lt);
  if (r.human) {
    const id = r.spec.id, rec = store.best[id] ?? Infinity;
    if (lt < rec) { store.best[id] = lt; save(); $('bestLap').textContent = fmtT(lt); flash(r.lap >= laps ? '' : 'LAP RECORD', true); }
    if (r.lap === laps - 1 && laps > 1) flash('FINAL LAP', true); else if (r.lap < laps && lt >= rec) flash(`LAP ${r.lap + 1}`, true);
  }
  if (r.lap >= laps && !r.finished) { r.finished = true; r.finishT = raceT; results.push(r); if (r.human) finishRace(); }
}
const velOf = (r) => { const s = Math.sin(r.h), c = Math.cos(r.h); return [s * r.vf + c * r.vr, c * r.vf - s * r.vr]; };
const addVel = (r, dx, dz) => { const s = Math.sin(r.h), c = Math.cos(r.h); r.vf += dx * s + dz * c; r.vr += dx * c - dz * s; };
function collideCars() {
  for (let a = 0; a < racers.length; a++) for (let b = a + 1; b < racers.length; b++) {
    const A = racers[a], B = racers[b];
    if ((B.x - A.x) ** 2 + (B.z - A.z) ** 2 > 36) continue;
    // each car is two circles (front and back) so the shape fits its length; take the deepest overlap
    let best = null;
    for (const fa of [-1.25, 1.25]) for (const fb of [-1.25, 1.25]) {
      const ax = A.x + Math.sin(A.h) * fa, az = A.z + Math.cos(A.h) * fa, bx = B.x + Math.sin(B.h) * fb, bz = B.z + Math.cos(B.h) * fb;
      const ex = bx - ax, ez = bz - az, e = Math.hypot(ex, ez);
      if (e < 2.05 && e > 1e-4 && (!best || e < best.e)) best = { e, nx: ex / e, nz: ez / e };
    }
    if (!best) continue;
    const { e, nx, nz } = best, ma = A.spec.mass || 1, mb = B.spec.mass || 1, ia = 1 / ma, ib = 1 / mb, ov = 2.05 - e;
    A.x -= nx * ov * ia / (ia + ib); A.z -= nz * ov * ia / (ia + ib); B.x += nx * ov * ib / (ia + ib); B.z += nz * ov * ib / (ia + ib);
    const [vax, vaz] = velOf(A), [vbx, vbz] = velOf(B), rel = (vbx - vax) * nx + (vbz - vaz) * nz;
    if (rel >= 0) continue; // already moving apart
    const j = -(1 + 0.25) * rel / (ia + ib);
    addVel(A, -nx * j * ia, -nz * j * ia); addVel(B, nx * j * ib, nz * j * ib);
    if ((A.human || B.human) && -rel > 3) { thump(-rel * 1.4); shakeT = Math.min(0.4, -rel * 0.03); }
  }
}

/* ---------------- camera ---------------- */
let camInit = false, shakeT = 0;
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
function updateCamera(dt) {
  if (camMode === 9) return; // test hook: a fixed camera for screenshots
  const r = me, s = Math.sin(r.h), c = Math.cos(r.h), sp = Math.abs(r.vf);
  let want, look;
  if (camMode === 0) { want = new THREE.Vector3(r.x - s * 7.4, 2.7 + sp * 0.012, r.z - c * 7.4); look = new THREE.Vector3(r.x + s * 4, 1.1, r.z + c * 4); }
  else if (camMode === 1) { want = new THREE.Vector3(r.x - s * 12, 4.6, r.z - c * 12); look = new THREE.Vector3(r.x + s * 6, 1, r.z + c * 6); }
  else { want = new THREE.Vector3(r.x + s * 0.4, 1.35, r.z + c * 0.4); look = new THREE.Vector3(r.x + s * 20, 1.1, r.z + c * 20); }
  if (!camInit) { camPos.copy(want); camLook.copy(look); camInit = true; }
  const k = camMode === 2 ? 1 : 1 - Math.exp(-7 * dt);
  camPos.lerp(want, k); camLook.lerp(look, camMode === 2 ? 1 : 1 - Math.exp(-12 * dt));
  camera.position.copy(camPos); if (shakeT > 0) { camera.position.x += (Math.random() - 0.5) * shakeT; camera.position.y += (Math.random() - 0.5) * shakeT; shakeT = Math.max(0, shakeT - dt); }
  camera.lookAt(camLook);
  camera.fov = lerp(camera.fov, 68 + sp * 0.28, 1 - Math.exp(-3 * dt)); camera.updateProjectionMatrix();
  sun.position.set(r.x + SUN_DIR.x * 80, SUN_DIR.y * 80, r.z + SUN_DIR.z * 80); sun.target.position.set(r.x, 0, r.z);
}

/* ---------------- HUD ---------------- */
let flashT = 0;
function flash(text, small = false) { const b = $('banner'); b.textContent = text; b.classList.toggle('small', small); b.classList.add('on'); flashT = 1.4; }
const mapC = $('map'), mg = mapC.getContext('2d');
let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9; for (let i = 0; i < NS; i++) { minX = Math.min(minX, T.px[i]); maxX = Math.max(maxX, T.px[i]); minZ = Math.min(minZ, T.pz[i]); maxZ = Math.max(maxZ, T.pz[i]); }
const mapS = 190 / Math.max(maxX - minX, maxZ - minZ), mapX = (x) => 15 + (x - minX) * mapS + (190 - (maxX - minX) * mapS) / 2, mapY = (z) => 15 + (z - minZ) * mapS + (190 - (maxZ - minZ) * mapS) / 2;
function drawMap() {
  mg.clearRect(0, 0, 220, 220); mg.lineJoin = 'round';
  mg.strokeStyle = 'rgba(255,255,255,.85)'; mg.lineWidth = 7; mg.beginPath(); for (let i = 0; i <= NS; i += 4) { const k = i % NS; i ? mg.lineTo(mapX(T.px[k]), mapY(T.pz[k])) : mg.moveTo(mapX(T.px[k]), mapY(T.pz[k])); } mg.stroke();
  mg.strokeStyle = '#3b3e43'; mg.lineWidth = 4; mg.stroke();
  mg.fillStyle = '#fff'; mg.fillRect(mapX(T.px[0]) - 4, mapY(T.pz[0]) - 1.5, 8, 3);
  for (const r of racers) { mg.fillStyle = shownPaint(r); mg.strokeStyle = r.human ? '#fff' : '#000'; mg.lineWidth = 2; mg.beginPath(); mg.arc(mapX(r.x), mapY(r.z), r.human ? 6 : 4.5, 0, 7); mg.fill(); mg.stroke(); }
}
function standings() { return [...racers].sort((a, b) => (a.finished && b.finished ? a.finishT - b.finishT : a.finished ? -1 : b.finished ? 1 : b.prog - a.prog)); }
function updateHud(dt) {
  const st = standings(), pos = st.indexOf(me) + 1;
  $('pos').textContent = pos; $('lap').textContent = Math.min(laps, Math.max(1, me.lap + 1));
  $('time').textContent = fmtT(raceT); $('lapTime').textContent = fmtT(Math.max(0, raceT - (me.started ? me.lapStart : 0)));
  const kmh = Math.round(Math.abs(me.vf) * 3.6 * (me.spec.id === 'tractor' ? 1 : 1)); $('kmh').textContent = kmh;
  $('gear').textContent = me.vf < -0.5 ? 'R' : gearOf(me.vf, me.spec.vmax); $('rev').style.width = (revsOf(me.vf, me.spec.vmax) * 100).toFixed(0) + '%';
  // wrong way: heading against the track for a while
  const along = Math.cos(wrapPi(me.h - Math.atan2(T.tx[me.idx], T.tz[me.idx])));
  wrongT = state === 'race' && along < -0.3 && Math.abs(me.vf) > 3 ? wrongT + dt : 0; $('wrong').hidden = wrongT < 1;
  if (flashT > 0) { flashT -= dt; if (flashT <= 0) $('banner').classList.remove('on'); }
  drawMap();
}
let wrongT = 0;
function finishRace() {
  state = 'done';
  setTimeout(() => {
    // everyone still racing is placed by how far they got
    const rest = standings().filter((r) => !r.finished);
    const order = [...results, ...rest];
    const tb = $('resTable'); tb.innerHTML = '';
    order.forEach((r, i) => { const tr = document.createElement('tr'); if (r.human) tr.className = 'me';
      const togo = laps - r.lap, t = r.finished ? fmtT(r.finishT) : togo <= 1 ? 'on last lap' : `${togo} laps to go`;
      tr.innerHTML = `<td>${ORD[i]}</td><td><span class="sw" style="background:${shownPaint(r)}"></span>${r.name}</td><td>${r.spec.name}</td><td>${t}</td>`; tb.appendChild(tr); });
    const place = order.indexOf(me);
    $('resTitle').textContent = place === 0 ? 'YOU WIN!' : `YOU FINISHED ${ORD[place].toUpperCase()}`;
    $('resRec').textContent = `Best lap ${fmtT(me.best)} · record for the ${me.spec.name}: ${fmtT(store.best[me.spec.id] ?? Infinity)}`;
    $('results').hidden = false;
  }, 1400);
  flash(results[0] === me ? 'WINNER!' : 'FINISH');
}

/* ---------------- garage (menu) ---------------- */
let previewCar = null, turn = 0;
function syncGarage() {
  const c = CARS[store.car];
  $('carName').textContent = c.name; $('carNote').textContent = c.note || '';
  $('stSpeed').style.width = (c.vmax / 52 * 100) + '%'; $('stAcc').style.width = (c.acc / 15.5 * 100) + '%'; $('stGrip').style.width = ((c.grip / 10) * c.turn * 92) + '%';
  document.querySelectorAll('#paints button').forEach((b, i) => b.classList.toggle('on', i === store.paint));
  document.querySelectorAll('#lapsSeg button').forEach((b) => b.classList.toggle('on', +b.dataset.v === store.laps));
  document.querySelectorAll('#diffSeg button').forEach((b) => b.classList.toggle('on', +b.dataset.v === store.diff));
  const rec = store.best[c.id]; $('rec').textContent = rec ? `Lap record in the ${c.name}: ${fmtT(rec)}` : 'No lap record in this car yet';
  if (previewCar) scene.remove(previewCar);
  previewCar = carMesh(c.id, PAINTS[store.paint]); previewCar.position.set(T.px[20] + T.nx[20] * 2, 0, T.pz[20] + T.nz[20] * 2); scene.add(previewCar);
  save();
}
function pickCar(d) { store.car = (store.car + d + CARS.length) % CARS.length; syncGarage(); }
$('prev').onclick = () => pickCar(-1); $('next').onclick = () => pickCar(1);
PAINTS.forEach((p, i) => { const b = document.createElement('button'); b.style.background = p === 'factory' ? 'conic-gradient(#e0322a, #f5c518, #1fa85b, #1f6fe0, #8a3ad6, #e0322a)' : p; b.title = p === 'factory' ? 'Factory colours' : 'Paint'; b.onclick = () => { store.paint = i; syncGarage(); }; $('paints').appendChild(b); });
document.querySelectorAll('#lapsSeg button').forEach((b) => (b.onclick = () => { store.laps = +b.dataset.v; syncGarage(); }));
document.querySelectorAll('#diffSeg button').forEach((b) => (b.onclick = () => { store.diff = +b.dataset.v; syncGarage(); }));
$('go').onclick = startRace; $('again').onclick = startRace;
$('resume').onclick = togglePause;
$('restart').onclick = () => { state = 'menu'; startRace(); };
const toGarage = () => { for (const r of racers) { scene.remove(r.mesh); if (r.eng) { r.eng.g.gain.value = 0; } } racers = []; me = null; state = 'menu'; $('pause').hidden = $('results').hidden = $('hud').hidden = true; $('menu').hidden = false; if (skid) skid.gain.value = 0; syncGarage(); };
$('quit').onclick = toGarage; $('toGarage').onclick = toGarage;

/* ---------------- main loop ---------------- */
let last = performance.now(), acc = 0;
const STEP = 1 / 120;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (previewCar) previewCar.visible = state === 'menu'; // the garage's show car only exists in the garage, never on the track during a race
  if (state === 'menu' && previewCar) { // slow turntable beside the start line
    turn += dt * 0.35; previewCar.rotation.y = turn;
    const p = previewCar.position; camera.position.set(p.x + Math.sin(0.9) * 7.5, 2.2, p.z + Math.cos(0.9) * 7.5); camera.lookAt(p.x - 1.6, 0.8, p.z); camera.fov = 45; camera.updateProjectionMatrix();
    sun.position.set(p.x + SUN_DIR.x * 80, SUN_DIR.y * 80, p.z + SUN_DIR.z * 80); sun.target.position.copy(p);
  }
  if (racing()) {
    if (state === 'count') { countT += dt;
      const n = 3 - Math.floor(countT); const lit = clamp(Math.floor(countT * 5 / 3) + 0, 0, 5);
      world.lights.forEach((l, i) => (l.material.emissiveIntensity = i < lit && countT < 3 ? 3 : 0));
      if (n >= 1 && n <= 3 && Math.floor(countT - dt) !== Math.floor(countT)) { flash(String(n)); window.SFXEngine.fx(ac, master, 'countdown', { v: 1.6 }); }
      if (countT === dt || countT < dt * 1.5) { flash('3'); window.SFXEngine.fx(ac, master, 'countdown', { v: 1.6 }); }
      if (countT >= 3) { state = 'race'; flash('GO!'); window.SFXEngine.fx(ac, master, 'go', { v: 1.8 }); world.lights.forEach((l) => (l.material.emissiveIntensity = 0)); for (const r of racers) { r.started = false; r.lapStart = 0; r.prevFr = r.idx / NS; } }
    }
    if (state === 'race' || state === 'done') raceT += state === 'race' ? dt : dt;
    acc += dt;
    while (acc >= STEP) {
      for (const r of racers) stepCar(r, r.human ? playerInput() : aiInput(r), STEP);
      collideCars(); acc -= STEP;
    }
    for (const r of racers) { r.mesh.position.set(r.x, 0, r.z); r.mesh.rotation.set(0, r.h, 0); r.mesh.children[0].rotation.z = clamp(-r.yawRate * r.vf * 0.0016, -0.05, 0.05); }
    // sound: each engine louder the closer it is to you; tyre squeal from your car
    if (ac) for (const r of racers) if (r.eng) { const d = Math.hypot(r.x - me.x, r.z - me.z), rev = revsOf(r.vf, r.spec.vmax), f = 55 + rev * 150 + gearOf(r.vf, r.spec.vmax) * 6;
      r.eng.o1.frequency.setTargetAtTime(f, ac.currentTime, 0.03); r.eng.o2.frequency.setTargetAtTime(f * 0.501, ac.currentTime, 0.03); r.eng.o3.frequency.setTargetAtTime(f * 0.25, ac.currentTime, 0.03); r.eng.f.frequency.setTargetAtTime(500 + rev * 1600, ac.currentTime, 0.05);
      r.eng.g.gain.setTargetAtTime(state === 'paused' ? 0 : (r.human ? 0.11 : 0.06 / (1 + d * 0.15)), ac.currentTime, 0.05); }
    if (skid) skid.gain.setTargetAtTime(state === 'race' && me.slip > 3.5 && Math.abs(me.vf) > 5 ? Math.min(0.25, me.slip * 0.03) : 0, ac.currentTime, 0.05);
    updateCamera(dt); updateHud(dt);
  } else if (state === 'paused' && ac) { for (const r of racers) if (r.eng) r.eng.g.gain.setTargetAtTime(0, ac.currentTime, 0.05); if (skid) skid.gain.value = 0; }
  sky.position.copy(camera.position);
  composer.render();
}

/* ---------------- start ---------------- */
try { if (chrome.extension.getViews({ type: 'popup' }).includes(window)) document.documentElement.classList.add('popup'); } catch { /* not an extension page */ }
await loadCars();
$('loading').hidden = true; state = 'menu'; syncGarage();
requestAnimationFrame(frame);
// test hook: run the race forward quickly, with an autopilot in your seat
window.__rr = { sim: (sec) => { if (state === 'count') { countT = 3; state = 'race'; for (const r of racers) { r.started = false; r.lapStart = 0; r.prevFr = r.idx / NS; } } for (let n = 0; n < sec / STEP && (state === 'race' || state === 'done'); n++) { raceT += STEP; for (const r of racers) stepCar(r, aiInput(r), STEP); collideCars(); } }, get racers() { return racers; }, get me() { return me; }, get state() { return state; }, T, startRace, keys, scene, camera, setCam: (m) => { camMode = m; }, store };
