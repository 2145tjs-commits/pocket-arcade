import {device} from '../../shared/software.js';
import {landscape,scenic} from '../../shared/terrain.js';
// Nitro Pitch: rendering, cameras, input (keyboard, mouse, controllers), sound, HUD and menus.
import * as THREE from './vendor/three.module.js';
import { F, CAR, CAR_LENGTHS, createGame, step, arenaSD, BOT_NAMES, botStyle } from './sim.js';
import { Peer, Signal, makeCode, cleanCode, roomId } from './net.js';
import { buildCar, buildBall, loadCars, CAR_STYLES } from './cars.js';
import * as Quests from './quests.js';
import { EffectComposer } from './vendor/postprocessing/EffectComposer.js';
import { RenderPass } from './vendor/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './vendor/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './vendor/postprocessing/OutputPass.js';
import { RoomEnvironment } from './vendor/environments/RoomEnvironment.js';

const $ = (id) => document.getElementById(id);
const TEAM = [0x2f8cff, 0xff8a1f], TEAM_CSS = ['#4aa3ff', '#ff9a3d'], TEAM_NAME = ['Blue', 'Orange'];
const TINT = [0x6fb6ff, 0xffa64d], FLAME = [0x8fe3ff, 0xffd27a];
try { if (chrome.extension.getViews({ type: 'popup' }).includes(window)) document.documentElement.classList.add('popup'); } catch { /* not an extension page */ }

const SAVE_KEY = 'nitro-pitch-3';
const settings = { carsV: 2, styles: [0, 0], fov: 105, dist: 1, ballCam: true, shake: true, replays: true, mode: '1v1', diff: 1, minutes: 5, netName: '', netSize: 2, garage: [{}, {}], map: 'rotate', mapIdx: 0 };
try { const saved = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}'); if (saved.carsV !== 2) delete saved.styles; delete saved.carsV; Object.assign(settings, saved); } catch { /* fresh */ }
if (!Array.isArray(settings.garage)) settings.garage = [{}, {}]; while (settings.garage.length < 2) settings.garage.push({});
const persist = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(settings)); } catch { /* blocked */ } };

/* ================= renderer and scene ================= */
const canvas = $('view'), hud = $('hud'), hctx = hud.getContext('2d');
const renderer = device({ canvas, antialias: true, powerPreference: 'high-performance' },'pitch');
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.88;
renderer.setScissorTest(true);
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x8796a6, 180, 620);
const hemi = new THREE.HemisphereLight(0xdcebff, 0x3a5a34, 3.5); scene.add(hemi); // kept low so the overhead light's shadows read clearly
const sun = new THREE.DirectionalLight(0xfff6e8, 4.3); sun.position.set(0, 120, 0); scene.add(sun); scene.add(sun.target);
// reflections: a soft studio-like environment the car paint, ball and floor reflect (three.js RoomEnvironment, open source)
// reflections go on the cars, ball and goals only: on the pitch they filled in every shadow
let envTex; if(!renderer.software){ const pm = new THREE.PMREMGenerator(renderer); envTex = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose(); }
function applyEnv(obj, k = 0.55) { obj.traverse((o) => { if (!o.isMesh) return; for (const m of [].concat(o.material)) if (m.isMeshStandardMaterial && !m.envMap && !m.userData.noEnv) { m.envMap = envTex; m.envMapIntensity = k; m.needsUpdate = true; } }); }
// real shadows from the stadium light under the cars and ball
// the light is straight overhead, so every shadow sits exactly under what casts it (the ball's shadow marks where it is above the pitch)
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const SHADOW_RES = Math.min(4096, renderer.capabilities.maxTextureSize);
sun.castShadow = true; sun.shadow.mapSize.set(SHADOW_RES, SHADOW_RES); sun.shadow.bias = -0.0002; sun.shadow.normalBias = 0.02; sun.shadow.radius = 1.5;
sun.shadow.camera.up.set(0, 0, -1); // looking straight down, so "up" for the shadow camera is along the pitch
Object.assign(sun.shadow.camera, { left: -44, right: 44, top: 64, bottom: -64, near: 96, far: 124 }); sun.shadow.camera.updateProjectionMatrix();

function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  return t;
}

/* ================= arenas ================= */
// Nitro Pitch's own arenas. The pitch, walls and goals are identical everywhere (physics never changes); each arena
// has its own sky, lighting, pitch surface, stands, roof and weather. Matches rotate through them.
const MAPS = {
  stadium: { name: 'Nitro Stadium', sub: 'Day', sky: { stops: [[0, '#1d4f91'], [0.32, '#3f74b0'], [0.47, '#7fa3c4'], [0.5, '#aebfcd'], [0.56, '#98a7b3'], [1, '#4d5862']], clouds: 'rgba(235,240,248,0.26)' },
    fog: [0x8796a6, 180, 620], hemi: [0xdcebff, 0x3a5a34, 3.5], sun: [0xfff6e8, 4.3], exp: 0.88, lowSun: { deg: 35.5, dir: [0.83, 0.56] },
    floor: 'grass', turf: ['#1f6c23', 'rgba(190,255,140,0.11)', 'rgba(0,30,0,0.20)'], ramp: [0xffffff, 0x86bcff, 0xffb27a], glass: [0xd8f0ff, 0x0d1a30, 0.24], trim: 0xeaf6ff,
    seats: [0x2b3448, 0x323c52, 0x173f7a, 0x8a3f12], riser: 0x1a2030, roof: 0x8d97a3, steel: 0x5d6875, lamp: 0xfffbf0, ceil: [0x9fb3c6, 0.14], roofStyle: 'arches' },
  night: { name: 'Nitro Stadium', sub: 'Night', sky: { stops: [[0, '#05060f'], [0.3, '#151a3a'], [0.44, '#3a2f63'], [0.49, '#a2577a'], [0.5, '#e6896a'], [0.53, '#4a2a4a'], [1, '#07070c']], clouds: 'rgba(70,80,130,0.35)', stars: 700 },
    fog: [0x1a1830, 170, 600], hemi: [0x8ea8ff, 0x1c2a22, 1.7], sun: [0xf4f6ff, 5.6], exp: 0.95, lowSun: null, beams: [0x58b4ff, 0xff9a4a, 0xffffff],
    floor: 'grass', turf: ['#1c6a28', 'rgba(170,255,170,0.10)', 'rgba(0,25,10,0.22)'], ramp: [0xd8dde6, 0x6aa8ff, 0xff9a5a], glass: [0xb8d4ff, 0x10204a, 0.2], trim: 0xffffff,
    seats: [0x1b2236, 0x222a40, 0x133a7a, 0x7a3510], riser: 0x10141f, roof: 0x4a5260, steel: 0x3a4250, lamp: 0xffffff, ceil: [0x6a7fa0, 0.08], roofStyle: 'arches' },
  hall: { name: 'Spotlight Hall', sub: 'Indoor', sky: null, fog: [0x070812, 130, 420], hemi: [0x7a88d8, 0x1a1428, 1.35], sun: [0xf0f2ff, 5.4], exp: 1.0, lowSun: null,
    beams: [0x4a7dff, 0x9a5cff, 0xff8a3a, 0x3ad0ff], gobos: true,
    floor: 'grass', turf: ['#1d6127', 'rgba(150,255,180,0.09)', 'rgba(0,20,20,0.25)'], ramp: [0xb8c0d0, 0x5a8cff, 0xff8a4a], glass: [0xa8c0ff, 0x1a1040, 0.18], trim: 0xd8e4ff,
    seats: [0x1a1a2a, 0x222236, 0x1a2f66, 0x66301a], riser: 0x0c0c14, roof: 0x16161e, steel: 0x2a2c36, lamp: 0xeef2ff, ceil: [0x404860, 0.05], roofStyle: 'hall' },
  dome: { name: 'Abyss Dome', sub: 'Undersea', sky: { stops: [[0, '#0a5a8a'], [0.25, '#06406a'], [0.45, '#03284a'], [0.5, '#021d36'], [1, '#010a14']], rays: true },
    fog: [0x05304e, 70, 330], hemi: [0x6fc8ff, 0x0a2030, 2.2], sun: [0xbfe6ff, 4.6], exp: 0.95, lowSun: null, weather: 'bubbles',
    floor: 'hex', ramp: [0x8a96a8, 0x4aa8ff, 0xff9a4a], glass: [0x7fe0ff, 0x053048, 0.16], trim: 0x7fe8ff,
    seats: [0x14283c, 0x18304a, 0x12407a, 0x6a3a1a], riser: 0x0a1622, roof: 0x9a5a2c, steel: 0xb8692e, lamp: 0xffb46a, ceil: [0x7fd0ff, 0.06], roofStyle: 'dome' },
  dusk: { name: 'Sunset Bay', sub: 'Dusk', sky: { stops: [[0, '#1c2a5c'], [0.3, '#5e4a8a'], [0.42, '#d8707c'], [0.48, '#ffb06a'], [0.5, '#ffd89a'], [0.55, '#9a6a58'], [1, '#2e2222']], clouds: 'rgba(255,180,150,0.32)' },
    fog: [0xb07a6a, 170, 600], hemi: [0xffcfb0, 0x4a3a28, 3.0], sun: [0xffd0a0, 4.0], exp: 0.9, lowSun: { deg: 24, dir: [-0.9, 0.42] },
    floor: 'grass', turf: ['#2a6a20', 'rgba(255,230,150,0.10)', 'rgba(20,20,0,0.20)'], ramp: [0xf2e2cf, 0x86bcff, 0xffb27a], glass: [0xffe2c8, 0x2a1408, 0.22], trim: 0xfff0d8,
    seats: [0x4a3030, 0x563834, 0x24407a, 0x8a4418], riser: 0x2a1a18, roof: 0xc8a888, steel: 0x6a5040, lamp: 0xffe2b0, ceil: [0xd6a888, 0.1], roofStyle: 'arches' },
  frost: { name: 'Frostpeak', sub: 'Snow', sky: { stops: [[0, '#7c90a6'], [0.38, '#b2c0ce'], [0.49, '#e2e9f0'], [0.5, '#eef3f7'], [0.56, '#cdd6de'], [1, '#8c97a2']], clouds: 'rgba(255,255,255,0.4)' },
    fog: [0xc8d3dd, 110, 470], hemi: [0xeef4ff, 0x7a8a90, 3.4], sun: [0xf4f8ff, 3.3], exp: 0.88, lowSun: null, weather: 'snow',
    floor: 'grass', turf: ['#3a7350', 'rgba(235,250,255,0.17)', 'rgba(20,40,40,0.16)'], frost: true, ramp: [0xf4f8fc, 0x9cc8ff, 0xffc29a], glass: [0xeaf6ff, 0x1a2a3a, 0.26], trim: 0xf4fbff,
    seats: [0xc4ced8, 0xb2bdc8, 0x5a86c8, 0xc87a4a], riser: 0x8a96a3, roof: 0xe9eef3, steel: 0x9aa6b2, lamp: 0xf4f8ff, ceil: [0xdde7f0, 0.12], roofStyle: 'arches' },
};
const MAP_ORDER = ['stadium', 'night', 'hall', 'dome', 'dusk', 'frost'];
let MAP = MAPS.stadium, mapId = 'stadium';
let arenaRoot = new THREE.Group(); scene.add(arenaRoot);
const arenaTick = []; // per-frame animation of the current arena: searchlights, weather
const mapName = (id) => { const m = MAPS[id]; return m ? (m.sub && id !== 'stadium' && m.name === 'Nitro Stadium' ? `${m.name} (${m.sub})` : m.name) : id; };
function applyMapLights() {
  hemi.color.setHex(MAP.hemi[0]); hemi.groundColor.setHex(MAP.hemi[1]); hemi.intensity = MAP.hemi[2];
  sun.color.setHex(MAP.sun[0]); sun.intensity = MAP.sun[1];
  scene.fog.color.setHex(MAP.fog[0]); scene.fog.near = MAP.fog[1]; scene.fog.far = MAP.fog[2];
  renderer.toneMappingExposure = MAP.exp;
}
// light beams: long additive cones (searchlights in the stands, moving stage lights indoors)
const beamMat = (color) => new THREE.ShaderMaterial({
  uniforms: { c: { value: new THREE.Color(color) } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  vertexShader: 'varying float vY; varying vec3 vN, vV; void main(){ vY = uv.y; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
  fragmentShader: 'uniform vec3 c; varying float vY; varying vec3 vN, vV; void main(){ float edge = pow(abs(dot(vN, vV)), 1.6); gl_FragColor = vec4(c * 0.22 * pow(vY, 1.6) * edge, 1.0); }',
});
function addBeams(list, colors) {
  const geo = new THREE.CylinderGeometry(0.35, 7, 90, 24, 1, true); geo.translate(0, -45, 0); // tip at the origin, opening downward along -y
  list.forEach(([x, y, z, aim, phase], i) => {
    const pivot = new THREE.Group(); pivot.position.set(x, y, z);
    const cone = new THREE.Mesh(geo, beamMat(colors[i % colors.length])); cone.renderOrder = 6; pivot.add(cone);
    arenaRoot.add(pivot);
    arenaTick.push((dt, t) => { const a = aim(t + phase); pivot.rotation.set(a[0], a[1], 0, 'YXZ'); });
  });
}
function addWeather(kind) {
  const N = kind === 'snow' ? 2600 : 900, pos = new Float32Array(N * 3), spd = new Float32Array(N);
  const R = [120, 70, 150];
  for (let i = 0; i < N; i++) { pos[i * 3] = (Math.random() - 0.5) * 2 * R[0]; pos[i * 3 + 1] = Math.random() * R[1]; pos[i * 3 + 2] = (Math.random() - 0.5) * 2 * R[2]; spd[i] = 0.6 + Math.random() * 0.8; }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const tex = canvasTex(64, 64, (g, w, h) => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    if (kind === 'snow') { gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); }
    else { gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.7, 'rgba(200,240,255,0.15)'); gr.addColorStop(0.86, 'rgba(220,250,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); }
    g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ map: tex, size: kind === 'snow' ? 0.32 : 0.45, transparent: true, depthWrite: false, opacity: kind === 'snow' ? 0.9 : 0.7 }));
  pts.frustumCulled = false; arenaRoot.add(pts);
  arenaTick.push((dt, t) => {
    for (let i = 0; i < N; i++) {
      const k = i * 3;
      if (kind === 'snow') { pos[k + 1] -= dt * 2.2 * spd[i]; pos[k] += Math.sin(t * 0.7 + i) * dt * 0.6; pos[k + 2] += Math.cos(t * 0.5 + i * 1.3) * dt * 0.5; if (pos[k + 1] < 0) pos[k + 1] += R[1]; }
      else { pos[k + 1] += dt * 1.6 * spd[i]; pos[k] += Math.sin(t * 2 + i) * dt * 0.4; if (pos[k + 1] > R[1]) pos[k + 1] -= R[1]; }
    }
    geo.attributes.position.needsUpdate = true;
  });
}
function disposeTree(o) {
  o.traverse((n) => {
    if (n.geometry) n.geometry.dispose();
    if (n.material) for (const m of [].concat(n.material)) { for (const k of ['map', 'normalMap', 'bumpMap', 'emissiveMap', 'alphaMap']) if (m[k] && !m[k].userData.keep) m[k].dispose(); m.dispose(); }
  });
}

/* ---------- sky ---------- */
// each arena's sky dome: daytime clouds, a starry night, an ocean seen from below, or a dark hall ceiling
function buildSky() {
  const S = MAP.sky;
  const tex = canvasTex(512, 1024, (g, w, h) => {
    const stops = S ? S.stops : [[0, '#020308'], [0.5, '#06070d'], [1, '#020205']];
    const gr = g.createLinearGradient(0, 0, 0, h); for (const [o, c] of stops) gr.addColorStop(o, c); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    if (S && S.stars) for (let k = 0; k < S.stars; k++) { const y = Math.random() * h * 0.46, a = 0.3 + Math.random() * 0.7; g.fillStyle = `rgba(255,255,255,${a * (1 - y / (h * 0.5))})`; const r = Math.random() < 0.08 ? 1.6 : 0.8; g.fillRect(Math.random() * w, y, r, r); }
    if (S && S.clouds) for (let k = 0; k < 80; k++) { const x = Math.random() * w, y = h * (0.12 + Math.random() * 0.34), rx = 30 + Math.random() * 110, ry = 5 + Math.random() * 14; const cg = g.createRadialGradient(x, y, 0, x, y, rx); cg.addColorStop(0, S.clouds); cg.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = cg; g.save(); g.translate(x, y); g.scale(1, ry / rx); g.beginPath(); g.arc(0, 0, rx, 0, 7); g.fill(); g.restore(); }
    if (S && S.rays) { // sunlight from the surface, far above, falling through the water
      for (let k = 0; k < 40; k++) { const x = Math.random() * w, wd = 6 + Math.random() * 30; const rg = g.createLinearGradient(0, 0, 0, h * 0.5); rg.addColorStop(0, 'rgba(170,235,255,0.22)'); rg.addColorStop(1, 'rgba(170,235,255,0)'); g.fillStyle = rg; g.save(); g.translate(x, 0); g.transform(1, 0, (Math.random() - 0.5) * 0.4, 1, 0, 0); g.fillRect(-wd / 2, 0, wd, h * 0.5); g.restore(); }
      for (let k = 0; k < 160; k++) { g.fillStyle = 'rgba(190,240,255,0.25)'; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h * 0.08, 6 + Math.random() * 20, 1 + Math.random() * 2, 0, 0, 7); g.fill(); }
    }
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false }));
  arenaRoot.add(sky);
}

/* ---------- stadium shadow ----------
   The overhead light keeps every car and ball shadow straight underneath (so you can read where the ball is),
   but the stadium itself throws a big low-sun shadow across one side of the pitch, worked out from the roof edge
   and the roof arches and stored as a mask at floor level. A point at height y looks the mask up shifted away
   from the sun by y / tan(sun height), so it also falls on the walls, the cars and the ball as they drive through it. */
const STAD_D = new THREE.Vector2(0.83, 0.56).normalize(); // horizontal direction toward the low sun
let STAD_K = 1 / Math.tan(THREE.MathUtils.degToRad(35.5)); // horizontal run per unit of height (set per arena)
const shadeU = { stadMask: { value: null }, stadD: { value: STAD_D }, stadK: { value: STAD_K } };
const STAD_GLSL = `
  { vec2 sp = vStadW.xz - stadD * max(vStadW.y, 0.0) * stadK;
    float lit = texture2D(stadMask, vec2((sp.x + 96.0) / 192.0, (sp.y + 120.0) / 240.0)).r;
    reflectedLight.directDiffuse *= lit; reflectedLight.directSpecular *= lit;
    reflectedLight.indirectDiffuse *= mix(vec3(0.5, 0.56, 0.68), vec3(1.0), lit); reflectedLight.indirectSpecular *= mix(0.6, 1.0, lit); }`;
function stadiumShade(m) {
  if (!m || !m.isMaterial || m.userData.stad || !('onBeforeCompile' in m)) return; m.userData.stad = true;
  const old = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.customProgramCacheKey = () => key + 'stad';
  m.onBeforeCompile = (sh, r) => {
    old.call(m, sh, r);
    Object.assign(sh.uniforms, shadeU);
    sh.vertexShader = 'varying vec3 vStadW;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
    #ifdef USE_INSTANCING
      vStadW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
    #else
      vStadW = (modelMatrix * vec4(transformed, 1.0)).xyz;
    #endif`);
    sh.fragmentShader = 'uniform sampler2D stadMask; uniform vec2 stadD; uniform float stadK; varying vec3 vStadW;\n' + sh.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>' + STAD_GLSL);
  };
  m.needsUpdate = true;
}
const _shellV = new THREE.Vector3();
const shadeTree = (o) => o.traverse((n) => { if (n.material) (Array.isArray(n.material) ? n.material : [n.material]).forEach(stadiumShade); });
function bakeStadiumShadow({ per, off, oEdge, yEdge, arches }) {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 1280;
  const g = cv.getContext('2d'), s = cv.width / 192, X = (x) => (x + 96) * s, Y = (z) => (z + 120) * s;
  g.fillStyle = MAP.lowSun ? '#000' : '#fff'; g.fillRect(0, 0, cv.width, cv.height);
  if (MAP.lowSun) { STAD_D.set(MAP.lowSun.dir[0], MAP.lowSun.dir[1]).normalize(); STAD_K = 1 / Math.tan(THREE.MathUtils.degToRad(MAP.lowSun.deg)); shadeU.stadK.value = STAD_K; }
  if (MAP.lowSun) {
  // lit = sunlight that gets in past the inner edge of the roof canopy
  const sx = -STAD_D.x * yEdge * STAD_K, sz = -STAD_D.y * yEdge * STAD_K;
  g.filter = `blur(${(0.9 * s).toFixed(1)}px)`; g.fillStyle = '#fff'; g.beginPath();
  per.forEach((p, i) => { const o = oEdge(p); g[i ? 'lineTo' : 'moveTo'](X(p.x + p.gx * o + sx), Y(p.z + p.gz * o + sz)); }); g.closePath(); g.fill();
  // the roof arches throw thin curved bands
  g.filter = `blur(${(0.35 * s).toFixed(1)}px)`; g.strokeStyle = '#000'; g.lineCap = 'round';
  for (const { pts, w } of arches) { g.lineWidth = w * s; g.beginPath(); pts.forEach((v, i) => g[i ? 'lineTo' : 'moveTo'](X(v.x - STAD_D.x * v.y * STAD_K), Y(v.z - STAD_D.y * v.y * STAD_K))); g.stroke(); }
  g.filter = 'none';
  }
  if (shadeU.stadMask.value) shadeU.stadMask.value.dispose();
  const t = new THREE.CanvasTexture(cv); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
  shadeU.stadMask.value = t;
}
// until the arena is built, everything counts as lit
{ const c = document.createElement('canvas'); c.width = c.height = 2; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 2, 2); const t = new THREE.CanvasTexture(c); t.flipY = false; shadeU.stadMask.value = t; }

/* ---------- arena ---------- */
const { W, L, H, RC, RE, GW, GH, GD, R } = F;
const WALL_TOP = 4.2; // the solid metal ramp runs up to here; glass above
const BIG_TEX = renderer.capabilities.maxTextureSize >= 4096 && !renderer.software;
const LOW_DETAIL = !!renderer.software;
function perimeter() {
  // points around the rounded rectangle at the wall, with outward normals; extra points at the goal posts
  const pts = [], add = (x, z, gx, gz, end) => pts.push({ x, z, gx, gz, end });
  const straight = (x0, z0, x1, z1, gx, gz, end, extra = []) => {
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(2, Math.ceil(len / 2));
    const ts = new Set(); for (let i = 0; i < n; i++) ts.add(i / n);
    for (const e of extra) { const t = Math.abs(x1 - x0) > 0.01 ? (e - x0) / (x1 - x0) : 0; if (t > 0 && t < 1) ts.add(t); }
    [...ts].sort((a, b) => a - b).forEach((t) => add(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, gx, gz, end));
  };
  const arc = (cx, cz, a0) => { for (let i = 0; i < 18; i++) { const a = a0 + (i / 18) * (Math.PI / 2); add(cx + Math.cos(a) * RC, cz + Math.sin(a) * RC, Math.cos(a), Math.sin(a), false); } };
  straight(W, -(L - RC), W, L - RC, 1, 0, false); arc(W - RC, L - RC, 0);
  straight(W - RC, L, -(W - RC), L, 0, 1, true, [GW, -GW]); arc(-(W - RC), L - RC, Math.PI / 2);
  straight(-W, L - RC, -W, -(L - RC), -1, 0, false); arc(-(W - RC), -(L - RC), Math.PI);
  straight(-(W - RC), -L, W - RC, -L, 0, -1, true, [-GW, GW]); arc(W - RC, -(L - RC), Math.PI * 1.5);
  return pts;
}
function profile() {
  const p = [];
  for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI / 2; p.push([RE - RE * Math.sin(a), RE - RE * Math.cos(a)]); }
  const ys = [...new Set([WALL_TOP, GH, 10, 14, H - RE])].filter((y) => y > RE + 0.1 && y <= H - RE).sort((a, b) => a - b);
  for (const y of ys) p.push([0, y]);
  for (let i = 1; i <= 10; i++) { const a = (i / 10) * Math.PI / 2; p.push([RE - RE * Math.cos(a), H - RE + RE * Math.sin(a)]); }
  return p;
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const teamMix = (z, k = 1) => { const t = Math.max(-1, Math.min(1, z / L)); return { team: t < 0 ? 0 : 1, f: Math.min(1, Math.abs(t) * k) }; };

const hexTex = canvasTex(256, 222, (g, w, h) => {
  g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 2.5;
  const r = 37, dx = r * 1.5 * 2, dy = r * Math.sqrt(3);
  const hex = (cx, cy) => { g.beginPath(); for (let k = 0; k < 6; k++) { const a = (Math.PI / 3) * k; g[k ? 'lineTo' : 'moveTo'](cx + r * Math.cos(a), cy + r * Math.sin(a)); } g.closePath(); g.stroke(); };
  for (let x = -dx; x < w + dx; x += dx) for (let y = -dy; y < h + dy; y += dy) { hex(x, y); hex(x + dx / 2, y + dy / 2); }
}, true);
// brushed metal panels for the curved ramp and the goal frames
const panelTex = canvasTex(512, 512, (g, w, h) => {
  g.fillStyle = '#9aa3ad'; g.fillRect(0, 0, w, h);
  for (let k = 0; k < 2600; k++) { const y = Math.random() * h, v = 140 + Math.random() * 40 | 0; g.fillStyle = `rgba(${v},${v + 4},${v + 10},0.18)`; g.fillRect(0, y, w, 1); }
  for (let y = 0; y < h; y += 128) { const gr = g.createLinearGradient(0, y, 0, y + 128); gr.addColorStop(0, 'rgba(255,255,255,0.10)'); gr.addColorStop(1, 'rgba(0,0,0,0.10)'); g.fillStyle = gr; g.fillRect(0, y, w, 128); g.fillStyle = 'rgba(40,46,56,0.8)'; g.fillRect(0, y, w, 3); g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(0, y + 3, w, 1); }
  for (let x = 0; x < w; x += 256) for (let y = 0; y < h; y += 128) { const o = (y / 128) % 2 ? 128 : 0; g.fillStyle = 'rgba(40,46,56,0.75)'; g.fillRect((x + o) % w, y, 3, 128); g.fillStyle = 'rgba(30,34,40,0.6)'; for (const [bx, by] of [[10, 12], [10, 116], [246, 12], [246, 116]]) { g.beginPath(); g.arc((x + o + bx) % w, y + by, 3, 0, 7); g.fill(); } }
}, true);
// the sideline LED boards and the big screens
function ledTex(w, h, words) {
  return canvasTex(w, h, (g) => {
    const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, '#0b2a5c'); gr.addColorStop(0.5, '#101628'); gr.addColorStop(1, '#5c2a0b'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const cell = w / words.length; let fs = h * 0.6; g.font = `900 italic ${fs}px system-ui`;
    const widest = Math.max(...words.map((t) => g.measureText(t).width)); if (widest > cell * 0.72) fs *= cell * 0.72 / widest;
    g.font = `900 italic ${fs}px system-ui`; g.textBaseline = 'middle'; g.textAlign = 'center';
    words.forEach((t, i) => { const cx = (i + 0.5) * cell; g.fillStyle = i % 2 ? '#ffb45a' : '#7cc4ff'; g.shadowColor = g.fillStyle; g.shadowBlur = fs * 0.25; g.fillText(t, cx, h * 0.53); });
    g.shadowBlur = 0;
    for (let i = 0; i <= words.length; i++) { const cx = i * cell, a = Math.min(h * 0.3, fs * 0.5); g.fillStyle = 'rgba(255,255,255,0.75)'; g.beginPath(); g.moveTo(cx - a * 0.4, h / 2 - a); g.lineTo(cx + a * 0.3, h / 2); g.lineTo(cx - a * 0.4, h / 2 + a); g.lineTo(cx - a * 0.1, h / 2); g.closePath(); g.fill(); }
    const px = Math.max(2, h / 32 | 0); g.fillStyle = 'rgba(0,0,0,0.28)'; for (let x = 0; x < w; x += px) g.fillRect(x, 0, 1, h); for (let y = 0; y < h; y += px) g.fillRect(0, y, w, 1);
  }, true);
}
// strip mesh along the perimeter: prof is a list of [outward offset, height]; colorAt(p, j) gives a vertex colour
function ring(per, prof, mat, colorAt, uScale = 6, vScale = 6, skip = null) {
  const M = per.length, K = prof.length, pos = [], col = [], uv = [], idx = [];
  let acc = 0; const along = per.map((p, i) => { if (i) acc += Math.hypot(p.x - per[i - 1].x, p.z - per[i - 1].z); return acc; });
  const num = (d) => (typeof d === 'function' ? 0 : d); // offsets given as functions vary per point; the strip's height is what counts for v
  let pacc = 0; const up = prof.map((q, j) => { if (j) pacc += Math.hypot(num(q[0]) - num(prof[j - 1][0]), q[1] - prof[j - 1][1]); return pacc; });
  for (let i = 0; i <= M; i++) for (let j = 0; j < K; j++) {
    const p = per[i % M], [d, y] = prof[j], o = typeof d === 'function' ? d(p) : d;
    pos.push(p.x + p.gx * o, y, p.z + p.gz * o);
    const c = colorAt ? colorAt(p, j) : null; col.push(c ? c.r : 1, c ? c.g : 1, c ? c.b : 1);
    uv.push((i === M ? acc + Math.hypot(per[0].x - per[M - 1].x, per[0].z - per[M - 1].z) : along[i]) / uScale, up[j] / vScale);
  }
  for (let i = 0; i < M; i++) { if (skip && skip(per[i], per[(i + 1) % M])) continue; for (let j = 0; j < K - 1; j++) { const v0 = i * K + j, v1 = (i + 1) * K + j; idx.push(v0, v1, v1 + 1, v0, v1 + 1, v0 + 1); } }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx); geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat); arenaRoot.add(mesh); return mesh;
}
function buildArena() {
  const per = perimeter(), prof = profile(), M = per.length, K = prof.length;
  const cB = new THREE.Color(TEAM[0]), cO = new THREE.Color(TEAM[1]), tmp = new THREE.Color();
  // ----- walls: a solid brushed-metal ramp from the floor up to WALL_TOP, glass above -----
  const jTop = prof.findIndex((q) => q[0] === 0 && q[1] >= WALL_TOP - 1e-6);
  const wallGeo = (j0, j1, colorFn) => {
    const pos = [], col = [], uv = [], idx = [];
    let acc = 0; const along = per.map((p, i) => { if (i) acc += Math.hypot(p.x - per[i - 1].x, p.z - per[i - 1].z); return acc; });
    let pacc = 0; const up = prof.map((q, j) => { if (j) pacc += Math.hypot(q[0] - prof[j - 1][0], q[1] - prof[j - 1][1]); return pacc; });
    const KK = j1 - j0 + 1;
    for (let i = 0; i < M; i++) for (let j = j0; j <= j1; j++) {
      const p = per[i], [u, y] = prof[j];
      pos.push(p.x - p.gx * u, y, p.z - p.gz * u);
      const c = colorFn(p, y); col.push(c.r, c.g, c.b); uv.push(along[i] / 6, up[j] / 6);
    }
    for (let i = 0; i < M; i++) {
      const i2 = (i + 1) % M;
      for (let j = j0; j < j1; j++) {
        const a = per[i], b = per[i2];
        if (a.end && b.end && Math.abs((a.x + b.x) / 2) < GW && prof[j + 1][1] <= GH + 0.01) continue; // goal mouth
        const v0 = i * KK + (j - j0), v1 = i2 * KK + (j - j0);
        idx.push(v0, v1, v1 + 1, v0, v1 + 1, v0 + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx); geo.computeVertexNormals(); return geo;
  };
  const white = new THREE.Color(1, 1, 1);
  // the ramp: neutral metal along the sides, warming to the team colour toward each end
  const rampGeo = wallGeo(0, jTop, (p) => { const { team, f } = teamMix(p.z, 1.05); return tmp.set(MAP.ramp[0]).lerp(new THREE.Color(team ? MAP.ramp[2] : MAP.ramp[1]), smooth(0.35, 1, f) * 0.75); });
  const rampMat = new THREE.MeshStandardMaterial({ map: panelTex, vertexColors: true, roughness: 0.42, metalness: 0.45, side: THREE.DoubleSide });
  stadiumShade(rampMat);
  const ramp = new THREE.Mesh(rampGeo, rampMat); ramp.receiveShadow = true; arenaRoot.add(ramp);
  const glassGeo = wallGeo(jTop, K - 1, (p) => { const { team, f } = teamMix(p.z, 1.2); return tmp.set(MAP.glass[0]).lerp(team ? cO : cB, f); });
  const glass = new THREE.Mesh(glassGeo, new THREE.MeshStandardMaterial({ vertexColors: true, map: hexTex, transparent: true, opacity: MAP.glass[2], roughness: 0.08, metalness: 0.2, side: THREE.DoubleSide, depthWrite: false, emissive: MAP.glass[1], emissiveIntensity: 0.3 }));
  glass.renderOrder = 2; arenaRoot.add(glass);
  // glowing LED trim along the top of the ramp, blue at the blue end through white to orange
  const trimCol = (p) => { const { team, f } = teamMix(p.z, 1.3); return tmp.set(MAP.trim).lerp(team ? cO : cB, smooth(0.05, 0.6, f)).multiplyScalar(1.6); };
  const mouth = (p, q) => p.end && q.end && Math.abs((p.x + q.x) / 2) < GW;
  ring(per, [[-0.02, WALL_TOP - 0.05], [-0.02, WALL_TOP + 0.32]], new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false }), trimCol, 6, 6, mouth);
  // thinner trim where the floor meets the ramp
  ring(per, [[-RE + 0.02, 0.025], [-RE - 0.5, 0.025]], new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85, side: THREE.DoubleSide, toneMapped: false }), (p) => trimCol(p).multiplyScalar(0.8), 6, 6, mouth);
  // ceiling seam
  { const pts = per.map((p) => new THREE.Vector3(p.x, H - RE, p.z)); pts.push(pts[0].clone()); arenaRoot.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xcfe8ff, transparent: true, opacity: 0.6 }))); }
  // glass mullions: slim metal posts holding the glass panels
  {
    const posts = [], perLen = []; let acc = 0;
    per.forEach((p, i) => { if (i) acc += Math.hypot(p.x - per[i - 1].x, p.z - per[i - 1].z); perLen.push(acc); });
    let next = 0; per.forEach((p, i) => { if (perLen[i] >= next) { next = perLen[i] + 7.5; if (!(p.end && Math.abs(p.x) < GW + 1.2)) posts.push(p); } });
    const ph = H - RE - WALL_TOP, postGeo = new THREE.BoxGeometry(0.22, ph, 0.22);
    const pm = new THREE.InstancedMesh(postGeo, new THREE.MeshStandardMaterial({ color: 0xc9d2dc, roughness: 0.35, metalness: 0.7 }), posts.length);
    const m4 = new THREE.Matrix4(); posts.forEach((p, i) => { m4.makeTranslation(p.x + p.gx * 0.12, WALL_TOP + ph / 2, p.z + p.gz * 0.12); pm.setMatrixAt(i, m4); });
    arenaRoot.add(pm);
  }

  // ----- the pitch -----
  const shape = new THREE.Shape(), hx = W - RE, hz = L - RE, r = RC - RE;
  shape.moveTo(-hx + r, -hz); shape.lineTo(hx - r, -hz); shape.quadraticCurveTo(hx, -hz, hx, -hz + r); shape.lineTo(hx, hz - r); shape.quadraticCurveTo(hx, hz, hx - r, hz);
  shape.lineTo(-hx + r, hz); shape.quadraticCurveTo(-hx, hz, -hx, hz - r); shape.lineTo(-hx, -hz + r); shape.quadraticCurveTo(-hx, -hz, -hx + r, -hz);
  const fgeo = new THREE.ShapeGeometry(shape, 24); fgeo.rotateX(-Math.PI / 2);
  const fp = fgeo.attributes.position, fuv = fgeo.attributes.uv;
  for (let i = 0; i < fp.count; i++) fuv.setXY(i, (fp.getX(i) + W) / (2 * W), 1 - (fp.getZ(i) + L) / (2 * L));
  const FW = BIG_TEX ? 2048 : 1024, FH = FW * 1.25;
  const floorTex = canvasTex(FW, FH, (g, w, h) => {
    const s = w / (2 * W), X = (x) => (x + W) * s, Z = (z) => (L + z) * s, TC = ['10,80,235', '240,95,0'];
    // turf: bright green with strong mowing bands across the pitch and a faint lengthwise check
    if (MAP.floor === 'hex') { // undersea: dark metal hex tiles with glowing seams
      g.fillStyle = '#142233'; g.fillRect(0, 0, w, h);
      const r = 1.6 * s, dx = r * 1.5, dy = r * Math.sqrt(3);
      for (let x = -r, i = 0; x < w + r; x += dx, i++) for (let y = (i % 2 ? dy / 2 : 0) - dy; y < h + dy; y += dy) {
        g.beginPath(); for (let k = 0; k < 6; k++) { const an = (Math.PI / 3) * k; g[k ? 'lineTo' : 'moveTo'](x + r * 0.94 * Math.cos(an), y + r * 0.94 * Math.sin(an)); } g.closePath();
        const v = 30 + Math.random() * 14; g.fillStyle = `rgb(${v * 0.6 | 0},${v * 0.9 | 0},${v * 1.25 | 0})`; g.fill(); g.strokeStyle = 'rgba(90,190,255,0.35)'; g.lineWidth = 0.08 * s; g.stroke();
      }
    } else {
    g.fillStyle = MAP.turf[0]; g.fillRect(0, 0, w, h);
    const band = 4.27 * s; for (let k = 0; k * band < h; k++) { g.fillStyle = k % 2 ? MAP.turf[1] : MAP.turf[2]; g.fillRect(0, k * band, w, band + 1); }
    if (MAP.frost) for (let k = 0; k < 60000; k++) { g.fillStyle = `rgba(240,250,255,${0.08 + Math.random() * 0.22})`; g.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5); }
    }
    const lane = 5.12 * s; for (let k = 0; k * lane < w; k++) if (k % 2) { g.fillStyle = 'rgba(255,255,220,0.035)'; g.fillRect(k * lane, 0, lane, h); }
    const vg = g.createRadialGradient(w / 2, h / 2, w * 0.15, w / 2, h / 2, h * 0.72); vg.addColorStop(0, 'rgba(255,255,210,0.05)'); vg.addColorStop(1, 'rgba(0,25,0,0.16)'); g.fillStyle = vg; g.fillRect(0, 0, w, h);
    const line = (wd = 0.2, a = 0.92) => { g.strokeStyle = `rgba(248,250,244,${a})`; g.lineWidth = wd * s; };
    for (const sz of [-1, 1]) {
      const team = sz < 0 ? 0 : 1, c = TC[team];
      // big chevron fields in both corners of each half: team-coloured diagonal bands pointing at the goal
      for (const sx of [-1, 1]) {
        const x0 = sx * (GW + 6), x1 = sx * (W - RE - 1.2), zA = sz * 12, zB = sz * (L - RE - 1.2);
        const poly = [[x0, zB], [x0, zA + sz * 9], [x0 + (x1 - x0) * 0.25, zA], [x1, zA], [x1, zB - sz * (RC - RE) * 0.6], [x1 - sx * (RC - RE) * 0.6, zB]];
        g.save(); g.beginPath(); poly.forEach(([x, z], i) => g[i ? 'lineTo' : 'moveTo'](X(x), Z(z))); g.closePath(); g.clip();
        g.fillStyle = `rgba(${c},0.16)`; g.fillRect(0, 0, w, h);
        const step = 3.2 * s, thick = 1.5 * s, ang = sx * sz * Math.PI / 4;
        g.translate(X(x0), Z(zA)); g.rotate(ang); g.fillStyle = `rgba(${c},0.92)`;
        for (let k = -40; k < 40; k++) g.fillRect(-w, k * step, 2 * w, thick);
        g.restore();
        g.save(); line(0.18, 0.75); g.beginPath(); poly.forEach(([x, z], i) => g[i ? 'lineTo' : 'moveTo'](X(x), Z(z))); g.closePath(); g.stroke(); g.restore();
        // boost lane along the sideline: team-coloured strip with arrows pointing upfield
        const lx = sx * (W - RE - 2.6), za = sz * 3, zb = sz * 10;
        g.fillStyle = `rgba(${c},0.75)`; g.fillRect(X(lx) - 0.7 * s, Math.min(Z(za), Z(zb)), 1.4 * s, Math.abs(Z(zb) - Z(za)));
        g.fillStyle = 'rgba(255,255,255,0.55)'; for (let k = 0; k < 3; k++) { const zz = Z(sz * (4 + k * 2.2)), dir = -sz; g.beginPath(); g.moveTo(X(lx) - 0.5 * s, zz - dir * 0.3 * s); g.lineTo(X(lx), zz + dir * 0.35 * s); g.lineTo(X(lx) + 0.5 * s, zz - dir * 0.3 * s); g.closePath(); g.fill(); }
      }
      // penalty box: lightly tinted with the team colour
      const zl = Z(sz * (L - RE)), zb = Z(sz * (L - RE - 14));
      g.fillStyle = `rgba(${c},0.12)`; g.fillRect(X(-GW - 6), Math.min(zl, zb), (2 * GW + 12) * s, Math.abs(zb - zl));
      line(); g.strokeRect(X(-GW - 6), Math.min(zl, zb), (2 * GW + 12) * s, Math.abs(zb - zl));
      const z6 = Z(sz * (L - RE - 5.5)); g.strokeRect(X(-GW - 1.5), Math.min(zl, z6), (2 * GW + 3) * s, Math.abs(z6 - zl));
      g.beginPath(); g.arc(w / 2, zb, 7 * s, sz > 0 ? Math.PI : 0, sz > 0 ? 2 * Math.PI : Math.PI); g.stroke();
      // goal line in the team colour
      g.strokeStyle = `rgba(${c},0.95)`; g.lineWidth = 0.35 * s; g.beginPath(); g.moveTo(X(-GW), zl); g.lineTo(X(GW), zl); g.stroke();
      // centre circle half
      g.save(); g.beginPath(); g.arc(w / 2, h / 2, 9.15 * s, sz > 0 ? 0 : Math.PI, sz > 0 ? Math.PI : 2 * Math.PI); g.arc(w / 2, h / 2, 5.2 * s, sz > 0 ? Math.PI : 2 * Math.PI, sz > 0 ? 0 : Math.PI, true); g.closePath();
      g.fillStyle = `rgba(${c},0.85)`; g.fill(); g.restore();
    }
    // halfway line, centre circle and the centre emblem: a white roundel with a boost-flame wing either side
    line(0.24); g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
    line(); g.beginPath(); g.arc(w / 2, h / 2, 9.15 * s, 0, 7); g.stroke(); g.beginPath(); g.arc(w / 2, h / 2, 5.2 * s, 0, 7); g.stroke();
    g.fillStyle = 'rgba(14,22,40,0.55)'; g.beginPath(); g.arc(w / 2, h / 2, 5.2 * s, 0, 7); g.fill();
    g.save(); g.translate(w / 2, h / 2);
    for (const sx of [-1, 1]) { g.fillStyle = sx < 0 ? 'rgba(90,170,255,0.95)' : 'rgba(255,160,70,0.95)'; g.beginPath(); g.moveTo(sx * 1.3 * s, -1.4 * s); g.quadraticCurveTo(sx * 3.4 * s, -1.6 * s, sx * 4.4 * s, -0.2 * s); g.quadraticCurveTo(sx * 3.0 * s, -0.4 * s, sx * 2.3 * s, 0.9 * s); g.quadraticCurveTo(sx * 1.9 * s, 0.1 * s, sx * 1.3 * s, 1.0 * s); g.closePath(); g.fill(); }
    g.fillStyle = 'rgba(250,252,255,0.95)'; g.beginPath(); g.arc(0, 0, 1.55 * s, 0, 7); g.fill();
    g.strokeStyle = 'rgba(20,30,50,0.8)'; g.lineWidth = 0.16 * s; for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(0, 0, 1.55 * s, k * 2.09 + 0.4, k * 2.09 + 1.4); g.stroke(); }
    g.beginPath(); g.arc(0, 0, 0.55 * s, 0, 7); g.stroke();
    g.restore();
    g.font = `900 italic ${1.5 * s}px system-ui`; g.textAlign = 'center'; g.fillStyle = 'rgba(255,255,255,0.85)'; g.fillText('NITRO PITCH', w / 2, h / 2 + 4.1 * s);
    // outer touchline
    line(0.22); const ix = W - RE - 0.4, iz = L - RE - 0.4, rr = RC - RE - 0.4;
    g.beginPath(); g.moveTo(X(-ix + rr), Z(-iz)); g.lineTo(X(ix - rr), Z(-iz)); g.quadraticCurveTo(X(ix), Z(-iz), X(ix), Z(-iz + rr)); g.lineTo(X(ix), Z(iz - rr)); g.quadraticCurveTo(X(ix), Z(iz), X(ix - rr), Z(iz));
    g.lineTo(X(-ix + rr), Z(iz)); g.quadraticCurveTo(X(-ix), Z(iz), X(-ix), Z(iz - rr)); g.lineTo(X(-ix), Z(-iz + rr)); g.quadraticCurveTo(X(-ix), Z(-iz), X(-ix + rr), Z(-iz)); g.stroke();
  });
  floorTex.anisotropy = renderer.capabilities.getMaxAnisotropy?.() || 8;
  // real turf: a tile of thousands of mown blades (colour + matching normal map), a softer clump layer on top,
  // and close to the camera a few stacked "shells" of blades so the grass has actual depth
  const { GT, grassTex, nrmTex, clumpTex, tile } = buildArena.grass ||= (() => {
  const GT = 1.2; // metres per grass tile
  const blades = []; for (let k = 0; k < 26000; k++) blades.push({ x: Math.random(), y: Math.random(), l: 0.006 + Math.random() * 0.012, a: -Math.PI / 2 + (Math.random() - 0.5) * 1.1, w: 1.2 + Math.random() * 1.6, v: Math.random(), hue: Math.random() });
  const drawBlades = (g, n, colour) => {
    for (const b of blades) {
      const x0 = b.x * n, y0 = b.y * n, l = b.l / GT * n, x1 = x0 + Math.cos(b.a) * l, y1 = y0 + Math.sin(b.a) * l;
      for (const ox of [0, -n, n]) for (const oy of [0, -n, n]) {
        if (x0 + ox < -l || x0 + ox > n + l || y0 + oy < -l || y0 + oy > n + l) continue;
        const gr = g.createLinearGradient(x0 + ox, y0 + oy, x1 + ox, y1 + oy); colour(gr, b); g.strokeStyle = gr; g.lineWidth = b.w;
        g.beginPath(); g.moveTo(x0 + ox, y0 + oy); g.lineTo(x1 + ox, y1 + oy); g.stroke();
      }
    }
  };
  const GN = LOW_DETAIL ? 512 : 1024;
  // colour, as a multiplier around 0.5 (the painted pitch underneath supplies the green and the markings)
  const grassCol = document.createElement('canvas'); grassCol.width = grassCol.height = GN;
  { const g = grassCol.getContext('2d'); g.lineCap = 'round'; g.fillStyle = 'rgb(70,64,50)'; g.fillRect(0, 0, GN, GN);
    drawBlades(g, GN, (gr, b) => { const v = 95 + b.v * 70, warm = b.hue < 0.15 ? 18 : 0, cool = b.hue > 0.85 ? 12 : 0;
      gr.addColorStop(0, `rgb(${v * 0.82 + warm | 0},${v * 0.86 | 0},${v * 0.74 + cool | 0})`); gr.addColorStop(1, `rgb(${(v + 60) * 0.98 + warm | 0},${v + 62 | 0},${(v + 40) * 0.8 + cool | 0})`); }); }
  // height of each blade, turned into a normal map so the sun catches the grain
  const grassHt = document.createElement('canvas'); grassHt.width = grassHt.height = GN;
  { const g = grassHt.getContext('2d'); g.lineCap = 'round'; g.fillStyle = '#000'; g.fillRect(0, 0, GN, GN);
    drawBlades(g, GN, (gr, b) => { const v = 90 + b.v * 120; gr.addColorStop(0, `rgb(${v * 0.4 | 0},0,0)`); gr.addColorStop(1, `rgb(${v | 0},0,0)`); }); }
  const grassNrm = (() => {
    const src = grassHt.getContext('2d').getImageData(0, 0, GN, GN).data, out = document.createElement('canvas'); out.width = out.height = GN;
    const og = out.getContext('2d'), img = og.createImageData(GN, GN), d = img.data, hAt = (x, y) => src[(((y + GN) % GN) * GN + ((x + GN) % GN)) * 4] / 255;
    for (let y = 0; y < GN; y++) for (let x = 0; x < GN; x++) {
      const dx = (hAt(x + 1, y) - hAt(x - 1, y)) * 2.2, dy = (hAt(x, y + 1) - hAt(x, y - 1)) * 2.2, il = 1 / Math.hypot(dx, dy, 1), i = (y * GN + x) * 4;
      d[i] = (-dx * il * 0.5 + 0.5) * 255; d[i + 1] = (dy * il * 0.5 + 0.5) * 255; d[i + 2] = (il * 0.5 + 0.5) * 255; d[i + 3] = 255;
    }
    og.putImageData(img, 0, 0); return out;
  })();
  const tile = (cv, linear) => { const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = renderer.capabilities.getMaxAnisotropy?.() || 8; if (linear) t.colorSpace = THREE.NoColorSpace; return t; };
  const grassTex = tile(grassCol, true), nrmTex = tile(grassNrm, true);
  nrmTex.repeat.set(2 * W / GT, 2 * L / GT);
  // big soft clumps: some patches a touch lusher, some a touch drier
  const clumpTex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = 'rgb(128,128,128)'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 260; k++) { const x = Math.random() * w, y = Math.random() * h, r = 6 + Math.random() * 26, dry = Math.random() < 0.4;
      for (const ox of [0, -w, w]) for (const oy of [0, -h, h]) { const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        gr.addColorStop(0, dry ? 'rgba(170,150,95,0.22)' : 'rgba(70,95,60,0.22)'); gr.addColorStop(1, 'rgba(128,128,128,0)'); g.fillStyle = gr; g.fillRect(x + ox - r, y + oy - r, 2 * r, 2 * r); } }
  }, true);
  clumpTex.colorSpace = THREE.NoColorSpace;
  for (const t of [grassTex, nrmTex, clumpTex]) t.userData.keep = true;
  return { GT, grassTex, nrmTex, clumpTex, tile };
  })();
  // shared GLSL: grass colour at a world position, and the soft darkening where the pitch runs into the walls
  const TURF_GLSL = `
    uniform sampler2D tGrass, tClump;
    vec3 grassAt(vec2 w) {
      vec3 a = texture2D(tGrass, w / ${GT.toFixed(2)}).rgb, b = texture2D(tGrass, vec2(w.y, -w.x) / 4.7 + 0.31).rgb, c = texture2D(tClump, w / 22.0).rgb;
      return (a * 2.0) * (0.8 + b * 0.4) * (c * 2.0);
    }
    float wallAO(vec2 w) {
      vec2 q = abs(w) - vec2(${(W - RC).toFixed(3)}, ${(L - RC).toFixed(3)});
      float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - ${(RC - RE).toFixed(3)};
      return mix(0.62, 1.0, smoothstep(0.0, 6.5, -d));
    }
`;
  const hexFloor = MAP.floor === 'hex';
  const turf = hexFloor ? new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.32, metalness: 0.45, envMapIntensity: 0.7 }) : new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.92, metalness: 0, envMapIntensity: 0.05, normalMap: nrmTex, normalScale: new THREE.Vector2(0.9, 0.9) });
  if (!hexFloor) turf.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { tGrass: { value: grassTex }, tClump: { value: clumpTex } });
    sh.vertexShader = 'varying vec3 vTurfW;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvTurfW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'varying vec3 vTurfW;\n' + TURF_GLSL + sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n\tdiffuseColor.rgb *= grassAt(vTurfW.xz) * wallAO(vTurfW.xz);');
  };
  if (!hexFloor) { landscape(turf, 'pitch'); turf.userData.noEnv = true; } stadiumShade(turf);
  const floor = new THREE.Mesh(fgeo, turf); floor.receiveShadow = true; arenaRoot.add(floor);
  // grass shells: stacked layers a few centimetres apart, each keeping only the blades tall enough to reach it.
  // They follow the camera and fade out by ~30 m, where the flat turf already reads the same.
  if (!LOW_DETAIL && !hexFloor) {
    const SH = 8, HT = 0.07, SN = 512;
    const dens = document.createElement('canvas'); dens.width = dens.height = SN;
    { const g = dens.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, SN, SN);
      for (let k = 0; k < 15000; k++) { const x = Math.random() * SN, y = Math.random() * SN, r = 1.4 + Math.random() * 2.2, v = 150 + Math.random() * 105 | 0;
        for (const ox of [0, -SN, SN]) for (const oy of [0, -SN, SN]) { const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r); gr.addColorStop(0, `rgb(${v},${v},${v})`); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x + ox - r, y + oy - r, 2 * r, 2 * r); } } }
    const densTex = tile(dens, true);
    const patch = new THREE.PlaneGeometry(70, 70, 1, 1); patch.rotateX(-Math.PI / 2);
    const shells = new THREE.Group(); shells.name = 'grassShells';
    for (let i = 0; i < SH; i++) {
      const f = (i + 1) / SH;
      const m = new THREE.MeshLambertMaterial({ map: floorTex });
      m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, { tGrass: { value: grassTex }, tClump: { value: clumpTex }, tDens: { value: densTex } });
        sh.vertexShader = 'varying vec3 vTurfW;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvTurfW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
        sh.fragmentShader = 'varying vec3 vTurfW; uniform sampler2D tDens;\n' + TURF_GLSL + sh.fragmentShader
          .replace('#include <map_fragment>', `
            vec2 pw = vTurfW.xz;
            vec2 pq = abs(pw) - vec2(${(W - RC).toFixed(3)}, ${(L - RC).toFixed(3)});
            if (length(max(pq, 0.0)) + min(max(pq.x, pq.y), 0.0) - ${(RC - RE).toFixed(3)} > -0.05) discard;
            float far = length(vViewPosition);
            float dn = texture2D(tDens, pw / 0.45).r * (0.75 + 0.5 * texture2D(tClump, pw / 9.0).r);
            float need = ${f.toFixed(3)} + smoothstep(14.0, 30.0, far) * 1.2;
            if (dn < need) discard;
            vec4 sampledDiffuseColor = texture2D(map, vec2((pw.x + ${W.toFixed(3)}) / ${(2 * W).toFixed(3)}, 1.0 - (pw.y + ${L.toFixed(3)}) / ${(2 * L).toFixed(3)}));
            diffuseColor *= sampledDiffuseColor;
            diffuseColor.rgb *= grassAt(pw) * wallAO(pw) * mix(0.62, 1.12, ${f.toFixed(3)}) * vec3(${(1 + f * 0.04).toFixed(3)}, 1.0, ${(1 - f * 0.08).toFixed(3)});`);
      };
      m.customProgramCacheKey = () => 'shell' + i;
      stadiumShade(m);
      const s = new THREE.Mesh(patch, m); s.position.y = HT * f; s.receiveShadow = true; s.frustumCulled = false; s.renderOrder = -1;
      s.onBeforeRender = (r, sc, cam) => {
        _shellV.set(0, 0, -1).applyQuaternion(cam.quaternion); _shellV.y = 0; if (_shellV.lengthSq() > 1e-4) _shellV.normalize();
        s.position.set(cam.position.x + _shellV.x * 26, HT * f, cam.position.z + _shellV.z * 26); s.updateMatrixWorld(); s.modelViewMatrix.multiplyMatrices(cam.matrixWorldInverse, s.matrixWorld); s.normalMatrix.getNormalMatrix(s.modelViewMatrix);
      };
      shells.add(s);
    }
    arenaRoot.add(shells);
  }
  // ceiling: clear glass with a light steel lattice
  const latTex = canvasTex(256, 256, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(220,230,240,0.9)'; g.lineWidth = 4; g.strokeRect(0, 0, w, h); g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, 0); g.lineTo(w, h); g.moveTo(w, 0); g.lineTo(0, h); g.stroke(); }, true);
  latTex.repeat.set(16, 20);
  const cgeo = new THREE.ShapeGeometry(shape, 24); cgeo.rotateX(Math.PI / 2); cgeo.translate(0, H, 0);
  const cuv = cgeo.attributes.uv, cpos = cgeo.attributes.position; for (let i = 0; i < cpos.count; i++) cuv.setXY(i, (cpos.getX(i) + W) / (2 * W), (cpos.getZ(i) + L) / (2 * L));
  const ceil = new THREE.Mesh(cgeo, new THREE.MeshBasicMaterial({ color: MAP.ceil[0], map: latTex, transparent: true, opacity: MAP.ceil[1], side: THREE.DoubleSide, depthWrite: false })); ceil.renderOrder = 3; arenaRoot.add(ceil);

  // ----- goals: a heavy rounded metal frame around the mouth with a glowing team-colour inner trim -----
  const netTex = canvasTex(128, 128, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = 3; for (let k = 0; k <= w; k += 16) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, h); g.stroke(); g.beginPath(); g.moveTo(0, k); g.lineTo(w, k); g.stroke(); } }, true);
  const uShape = (ow, oh, iw, ih, rad) => {
    const s = new THREE.Shape(); s.moveTo(-ow, 0); s.lineTo(-ow, oh - rad); s.quadraticCurveTo(-ow, oh, -ow + rad, oh); s.lineTo(ow - rad, oh); s.quadraticCurveTo(ow, oh, ow, oh - rad); s.lineTo(ow, 0);
    s.lineTo(iw, 0); s.lineTo(iw, ih - rad * 0.4); s.quadraticCurveTo(iw, ih, iw - rad * 0.4, ih); s.lineTo(-iw + rad * 0.4, ih); s.quadraticCurveTo(-iw, ih, -iw, ih - rad * 0.4); s.lineTo(-iw, 0); s.closePath(); return s;
  };
  const frameGeo = new THREE.ExtrudeGeometry(uShape(GW + 2.2, GH + 2.4, GW, GH, 1.8), { depth: 1.6, bevelEnabled: true, bevelThickness: 0.25, bevelSize: 0.25, bevelSegments: 3, curveSegments: 10 });
  const trimGeo = new THREE.ExtrudeGeometry(uShape(GW + 0.32, GH + 0.32, GW, GH, 1.0), { depth: 0.3, bevelEnabled: false, curveSegments: 10 });
  for (const sz of [-1, 1]) {
    const team = sz < 0 ? 0 : 1, color = TEAM[team], grp = new THREE.Group();
    const netMat = (rx, ry) => { const t = netTex.clone(); t.needsUpdate = true; t.repeat.set(rx, ry); return new THREE.MeshBasicMaterial({ map: t, color, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }); };
    // glowing back wall of the goal
    const backTex = canvasTex(256, 128, (g, w, h) => { const gr = g.createLinearGradient(0, h, 0, 0); gr.addColorStop(0, '#ffffff'); gr.addColorStop(1, '#202020'); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(0,0,0,0.55)'; for (let x = 0; x < w; x += 16) g.fillRect(x, 0, 3, h); });
    const back = new THREE.Mesh(new THREE.PlaneGeometry(2 * GW, GH), new THREE.MeshBasicMaterial({ map: backTex, color: new THREE.Color(color).multiplyScalar(1.3), side: THREE.DoubleSide, toneMapped: false })); back.position.set(0, GH / 2, sz * (L + GD)); if (sz > 0) back.rotation.y = Math.PI; grp.add(back);
    const backNet = new THREE.Mesh(new THREE.PlaneGeometry(2 * GW, GH), netMat(9, 3)); backNet.position.set(0, GH / 2, sz * (L + GD - 0.6)); grp.add(backNet);
    for (const sx of [-1, 1]) { const side = new THREE.Mesh(new THREE.PlaneGeometry(GD, GH), netMat(4, 3)); side.rotation.y = Math.PI / 2; side.position.set(sx * GW, GH / 2, sz * (L + GD / 2)); grp.add(side); }
    const roof = new THREE.Mesh(new THREE.PlaneGeometry(2 * GW, GD), netMat(9, 4)); roof.rotation.x = Math.PI / 2; roof.position.set(0, GH, sz * (L + GD / 2)); grp.add(roof);
    const gfloor = new THREE.Mesh(new THREE.PlaneGeometry(2 * GW, GD + RE), new THREE.MeshStandardMaterial({ color: 0x173a2a, emissive: color, emissiveIntensity: 0.18 }));
    gfloor.receiveShadow = true; gfloor.material.userData.noEnv = true; gfloor.rotation.x = -Math.PI / 2; gfloor.position.set(0, 0.004, sz * (L + (GD - RE) / 2)); grp.add(gfloor);
    const fmat = new THREE.MeshStandardMaterial({ map: panelTex, color: 0xd5dbe2, roughness: 0.3, metalness: 0.65 }); stadiumShade(fmat);
    const frame = new THREE.Mesh(frameGeo, fmat); frame.castShadow = true; frame.receiveShadow = true;
    const trim = new THREE.Mesh(trimGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.5), toneMapped: false }));
    // the frame sits flush with the end wall and runs back over the goal
    const face = new THREE.Group(); face.add(frame, trim); frame.position.z = 0.25; trim.position.z = -0.08;
    face.position.set(0, 0, sz * (L - 0.06)); if (sz < 0) face.rotation.y = Math.PI; grp.add(face);
    // a canopy over the goal, matching the frame
    const hood = new THREE.Mesh(new THREE.BoxGeometry(2 * GW + 4.4, 0.8, GD), fmat); hood.position.set(0, GH + 2.0, sz * (L + GD / 2 + 0.9)); hood.castShadow = true; grp.add(hood);
    const glow = new THREE.PointLight(color, 60, 30, 2); glow.position.set(0, GH * 0.6, sz * (L + GD * 0.6)); grp.add(glow);
    arenaRoot.add(grp);
  }

  // ----- stands: a stepped seating bowl all the way round, packed with fans -----
  const TIERS = 18, base = 1.6, tread = 1.6, rise = 1.15, balcony = 9;
  const off = (p) => base + (p.end ? (GD + 1.5) * smooth(GW + 9, GW + 2, Math.abs(p.x)) : 0);
  const tierD = [], tierY = []; { let d = 0, y = 0.8; for (let t = 0; t < TIERS; t++) { y += t === balcony ? 2.4 : rise; tierD.push(d); tierY.push(y); d += tread; } }
  const seatCol = (p, t) => { const { team, f } = teamMix(p.z, 1.15); const s = smooth(0.45, 0.9, f); return tmp.set(t % 2 ? MAP.seats[0] : MAP.seats[1]).lerp(new THREE.Color(team ? MAP.seats[3] : MAP.seats[2]), s); };
  {
    // each tier: a riser (vertical face) and a tread (flat step), as separate strips so the colours stay crisp
    const standMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
    let prevY = -0.5;
    for (let t = 0; t < TIERS; t++) {
      const d0 = tierD[t], y0 = prevY, y1 = tierY[t];
      ring(per, [[(p) => off(p) + d0, y0], [(p) => off(p) + d0, y1]], standMat, () => tmp.set(t === balcony ? 0x0c0e16 : MAP.riser));
      ring(per, [[(p) => off(p) + d0, y1], [(p) => off(p) + d0 + tread, y1]], standMat, (p) => seatCol(p, t));
      prevY = y1;
    }
    // back wall and the roof canopy over the top rows, with a strip of floodlights on its edge
    const dTop = tierD[TIERS - 1] + tread, yTop = tierY[TIERS - 1];
    ring(per, [[(p) => off(p) + dTop, yTop], [(p) => off(p) + dTop, yTop + 7]], standMat, () => tmp.set(0x1c2333));
    const roofMat = new THREE.MeshStandardMaterial({ color: MAP.roof, roughness: 0.5, metalness: 0.6, side: THREE.DoubleSide });
    ring(per, [[(p) => off(p) + dTop * 0.45, yTop + 6.2], [(p) => off(p) + dTop + 1, yTop + 7.4]], roofMat, null);
    ring(per, [[(p) => off(p) + dTop * 0.45 - 0.05, yTop + 5.7], [(p) => off(p) + dTop * 0.45 - 0.05, yTop + 6.2]], new THREE.MeshBasicMaterial({ color: 0xfff4dc, side: THREE.DoubleSide, toneMapped: false }), null);
    // LED advertising band along the balcony front
    const led = ledTex(2048, 64, ['NITRO PITCH', 'FLIP RESET', 'NITRO PITCH', 'AERIAL']);
    led.repeat.set(1, 1);
    ring(per, [[(p) => off(p) + tierD[balcony] - 0.06, tierY[balcony - 1] + 0.25], [(p) => off(p) + tierD[balcony] - 0.06, tierY[balcony] - 0.15]], new THREE.MeshBasicMaterial({ map: led, side: THREE.DoubleSide, toneMapped: false }), null, 52, 2.0);
    // the crowd: bodies and heads as two instanced meshes sharing the same seats
    const seats = [];
    for (let t = 0; t < TIERS; t++) {
      let acc = 0, next = 0;
      for (let i = 0; i < M; i++) {
        const p = per[i], q = per[(i + 1) % M];
        const o = off(p) + tierD[t] + tread * 0.55, o2 = off(q) + tierD[t] + tread * 0.55;
        const ax = p.x + p.gx * o, az = p.z + p.gz * o, bx = q.x + q.gx * o2, bz = q.z + q.gz * o2, seg = Math.hypot(bx - ax, bz - az);
        while (next < acc + seg) { const f = (next - acc) / seg; if (Math.random() < 0.86) seats.push({ x: ax + (bx - ax) * f, z: az + (bz - az) * f, y: tierY[t], face: Math.atan2(-(p.gx + q.gx), -(p.gz + q.gz)), p }); next += 0.85 + Math.random() * 0.2; }
        acc += seg;
      }
    }
    const keep = LOW_DETAIL ? 0.18 : 1; const fans = seats.filter(() => Math.random() < keep);
    const bodyGeo = new THREE.BoxGeometry(0.5, 0.62, 0.32); bodyGeo.translate(0, 0.42, 0);
    const headGeo = new THREE.IcosahedronGeometry(0.15, 0); headGeo.translate(0, 0.9, 0);
    const bodies = new THREE.InstancedMesh(bodyGeo, new THREE.MeshStandardMaterial({ roughness: 0.8 }), fans.length);
    const heads = new THREE.InstancedMesh(headGeo, new THREE.MeshStandardMaterial({ roughness: 0.7 }), fans.length);
    const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), s4 = new THREE.Vector3(), v4 = new THREE.Vector3(), cc = new THREE.Color(), up4 = new THREE.Vector3(0, 1, 0);
    const skins = [0xf1c9a5, 0xe0ac69, 0xc68642, 0x8d5524, 0x5c3a21, 0xffdbac];
    fans.forEach((f, i) => {
      const k = 0.9 + Math.random() * 0.25; s4.set(k, k * (0.9 + Math.random() * 0.2), k); q4.setFromAxisAngle(up4, f.face + (Math.random() - 0.5) * 0.5);
      m4.compose(v4.set(f.x, f.y, f.z), q4, s4); bodies.setMatrixAt(i, m4); heads.setMatrixAt(i, m4);
      const { team, f: tf } = teamMix(f.z, 1.1), r = Math.random();
      if (r < 0.35 + tf * 0.45) cc.set(TEAM[team]).offsetHSL(0, -0.1 + Math.random() * 0.1, -0.08 + Math.random() * 0.16);
      else if (r < 0.75) cc.setHSL(Math.random(), 0.55, 0.35 + Math.random() * 0.3); else cc.setHSL(0, 0, 0.15 + Math.random() * 0.75);
      bodies.setColorAt(i, cc); heads.setColorAt(i, cc.set(skins[Math.random() * skins.length | 0]));
    });
    arenaRoot.add(bodies, heads);
    // big screens above each end
    for (const sz of [-1, 1]) {
      const scr = new THREE.Group(), tex = ledTex(1024, 256, ['NITRO PITCH']); tex.wrapS = THREE.ClampToEdgeWrapping;
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(26, 6.5), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
      const box = new THREE.Mesh(new THREE.BoxGeometry(27.2, 7.6, 1.2), new THREE.MeshStandardMaterial({ color: 0x1b2130, roughness: 0.6, metalness: 0.5 }));
      panel.position.z = 0.62; scr.add(box, panel); scr.position.set(0, yTop + 13, sz * (L + base + GD + 1.5 + dTop * 0.6)); scr.lookAt(0, 6, 0); arenaRoot.add(scr);
    }
  }

  // ----- the roof: steel arches over the pitch carrying rows of floodlights -----
  const archShadow = [];
  if (MAP.roofStyle === 'arches') {
    const steel = new THREE.MeshStandardMaterial({ color: MAP.steel, roughness: 0.45, metalness: 0.75 });
    const lamp = new THREE.MeshBasicMaterial({ color: MAP.lamp, toneMapped: false });
    const spanX = W + base + tierD[TIERS - 1] + 2, lampGeo = new THREE.BoxGeometry(1.6, 0.25, 0.9);
    const lamps = []; const lampMesh = new THREE.InstancedMesh(lampGeo, lamp, 7 * 13);
    for (let a = 0; a < 7; a++) {
      const z = -54 + a * 18, top = tierY[TIERS - 1] + 20, foot = tierY[TIERS - 1] + 6.8;
      const pts = []; for (let k = 0; k <= 32; k++) { const t = k / 32, x = -spanX + 2 * spanX * t; pts.push(new THREE.Vector3(x, foot + (top - foot) * Math.sin(Math.PI * t), z)); }
      const arch = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.55, 8), steel); arenaRoot.add(arch); archShadow.push({ pts, w: 1.1 });
      const chord = pts.map((v) => v.clone().setY(v.y - 1.6)); arenaRoot.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(chord), 48, 0.25, 6), steel)); archShadow.push({ pts: chord, w: 0.5 });
      for (let k = 0; k < 13; k++) { const t = 0.2 + k * 0.05, x = -spanX + 2 * spanX * t; lamps.push([x, foot + (top - foot) * Math.sin(Math.PI * t) - 2.0, z]); }
    }
    const m4 = new THREE.Matrix4(); lamps.forEach(([x, y, z], i) => { m4.makeTranslation(x, y, z); lampMesh.setMatrixAt(i, m4); }); lampMesh.count = lamps.length; arenaRoot.add(lampMesh);
    // floodlight glare: a soft additive glow on every lamp (bloom picks these up too)
    const glowTex = canvasTex(128, 128, (g, w, h) => { const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); gr.addColorStop(0, 'rgba(255,250,235,1)'); gr.addColorStop(0.18, 'rgba(255,240,210,.55)'); gr.addColorStop(0.5, 'rgba(255,225,180,.12)'); gr.addColorStop(1, 'rgba(255,220,170,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }, true);
    const gp = new Float32Array(lamps.length * 3); lamps.forEach(([x, y, z], i) => gp.set([x, y - 0.3, z], i * 3));
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.BufferAttribute(gp, 3));
    const glare = new THREE.Points(gg, new THREE.PointsMaterial({ map: glowTex, size: 7, sizeAttenuation: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, color: 0xfff3dc, toneMapped: false }));
    glare.frustumCulled = false; glare.renderOrder = 5; arenaRoot.add(glare);
  }
  // ----- what's overhead depends on the arena -----
  const yTopS = tierY[TIERS - 1], dTopS = tierD[TIERS - 1] + tread;
  if (MAP.roofStyle === 'hall') {
    // an indoor hall: dark ceiling, a steel truss grid and moving stage lights
    const ceilH = yTopS + 16, cw = W + base + dTopS + 30, cl = L + base + GD + dTopS + 30;
    const roofM = new THREE.Mesh(new THREE.BoxGeometry(2 * cw, 1, 2 * cl), new THREE.MeshStandardMaterial({ color: 0x07070b, roughness: 0.9 })); roofM.position.y = ceilH + 0.5; arenaRoot.add(roofM);
    const wallsM = new THREE.Mesh(new THREE.BoxGeometry(2 * cw, ceilH + 2, 2 * cl), new THREE.MeshStandardMaterial({ color: 0x0a0a12, roughness: 0.95, side: THREE.BackSide })); wallsM.position.y = ceilH / 2; arenaRoot.add(wallsM);
    const truss = new THREE.MeshStandardMaterial({ color: 0x2a2c36, roughness: 0.4, metalness: 0.8 });
    const bars = []; for (let x = -W - 10; x <= W + 10; x += 12) bars.push([x, 0, 0.6, 0.6, 2 * L + 20]); for (let z = -L - 10; z <= L + 10; z += 14) bars.push([0, z, 2 * W + 20, 0.6, 0.6]);
    const bm = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), truss, bars.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3();
    bars.forEach(([x, z, sx, sy, sz2], i) => { m4.compose(ps.set(x, ceilH - 3, z), q, sc.set(sx, sy, sz2)); bm.setMatrixAt(i, m4); }); arenaRoot.add(bm);
    // rows of small lamps on the truss (they glow; the bloom picks them up)
    const lamps = []; for (let x = -W; x <= W; x += 12) for (let z = -L; z <= L; z += 9) lamps.push([x, ceilH - 3.6, z]);
    const lampMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.35, 0.5, 0.6, 10), new THREE.MeshBasicMaterial({ color: MAP.lamp, toneMapped: false }), lamps.length);
    lamps.forEach(([x, y, z], i) => { m4.makeTranslation(x, y, z); lampMesh.setMatrixAt(i, m4); }); arenaRoot.add(lampMesh);
    // moving stage beams from the truss, sweeping across the pitch
    const list = []; for (let i = 0; i < 10; i++) { const x = (i % 5 - 2) * (W * 0.42), z = (i < 5 ? -1 : 1) * L * 0.55; list.push([x, ceilH - 4, z, (t) => [Math.sin(t * 0.5) * 0.45, Math.cos(t * 0.37) * 0.6], i * 0.9]); }
    addBeams(list, MAP.beams);
    // patterned light patches drifting over the pitch, like the projectors at a live event
    if (MAP.gobos) {
      const gobo = canvasTex(256, 256, (g, w, h) => { g.clearRect(0, 0, w, h); for (let x = 0; x < 4; x++) for (let y = 0; y < 4; y++) { const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.globalAlpha = 0.85; g.fillRect(x * 64 + 8, y * 64 + 8, 48, 48); } g.globalCompositeOperation = 'destination-in'; const rg = g.createRadialGradient(w / 2, h / 2, w * 0.2, w / 2, h / 2, w / 2); rg.addColorStop(0, 'rgba(0,0,0,1)'); rg.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = rg; g.fillRect(0, 0, w, h); });
      for (let i = 0; i < 6; i++) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.MeshBasicMaterial({ map: gobo, color: MAP.beams[i % MAP.beams.length], transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
        m.rotation.x = -Math.PI / 2; m.position.y = 0.06; m.renderOrder = 4; arenaRoot.add(m);
        arenaTick.push((dt, t) => { m.position.x = Math.sin(t * 0.13 + i * 1.7) * (W - 12); m.position.z = Math.cos(t * 0.11 + i * 2.3) * (L - 14); m.rotation.z = t * 0.2 + i; });
      }
    }
  } else if (MAP.roofStyle === 'dome') {
    // an undersea dome: copper ribs meeting at a crown, a thin glass shell, kelp and glowing coral outside
    const a = W + base + dTopS + 6, b = L + base + GD + dTopS + 6, foot = yTopS + 4, apex = yTopS + 34;
    const copper = new THREE.MeshStandardMaterial({ color: MAP.steel, roughness: 0.35, metalness: 0.85, emissive: 0x2a1004, emissiveIntensity: 0.4 });
    const lampsD = [];
    for (let k = 0; k < 12; k++) {
      const th = (k / 12) * Math.PI * 2, pts = [];
      for (let s = 0; s <= 24; s++) { const u = (s / 24) * Math.PI / 2; pts.push(new THREE.Vector3(a * Math.cos(th) * Math.cos(u), foot + (apex - foot) * Math.sin(u), b * Math.sin(th) * Math.cos(u))); }
      arenaRoot.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.75, 8), copper));
      for (const s of [6, 12, 18]) lampsD.push(pts[s]);
    }
    for (const s of [0, 0.38, 0.7, 0.92]) { const u = s * Math.PI / 2, pts = []; for (let k = 0; k <= 64; k++) { const th = (k / 64) * Math.PI * 2; pts.push(new THREE.Vector3(a * Math.cos(th) * Math.cos(u), foot + (apex - foot) * Math.sin(u), b * Math.sin(th) * Math.cos(u))); }
      arenaRoot.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 128, s ? 0.5 : 1.0, 8, true), copper)); }
    const shell = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x7fe0ff, transparent: true, opacity: 0.07, roughness: 0.05, metalness: 0.3, side: THREE.DoubleSide, depthWrite: false }));
    shell.scale.set(a, apex - foot, b); shell.position.y = foot; shell.renderOrder = 3; arenaRoot.add(shell);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(6, 8, 1.6, 32), copper); crown.position.y = apex; arenaRoot.add(crown);
    const lampMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.6, 12, 8), new THREE.MeshBasicMaterial({ color: MAP.lamp, toneMapped: false }), lampsD.length), m4 = new THREE.Matrix4();
    lampsD.forEach((v, i) => { m4.makeTranslation(v.x, v.y - 0.8, v.z); lampMesh.setMatrixAt(i, m4); }); arenaRoot.add(lampMesh);
    // kelp forest and glowing coral beyond the glass
    const kelpGeo = new THREE.CylinderGeometry(0.25, 0.6, 1, 6, 8); kelpGeo.translate(0, 0.5, 0);
    const kelpN = 140, kelp = new THREE.InstancedMesh(kelpGeo, new THREE.MeshStandardMaterial({ color: 0x1f6a4a, roughness: 0.8, emissive: 0x0a3a2a, emissiveIntensity: 0.5 }), kelpN);
    const tips = [], q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3(), e = new THREE.Euler();
    for (let i = 0; i < kelpN; i++) { const th = Math.random() * Math.PI * 2, r = 1.08 + Math.random() * 0.5, x = a * r * Math.cos(th), z = b * r * Math.sin(th), hgt = 14 + Math.random() * 30;
      m4.compose(ps.set(x, -2, z), q.setFromEuler(e.set((Math.random() - 0.5) * 0.2, 0, (Math.random() - 0.5) * 0.2)), sc.set(1, hgt, 1)); kelp.setMatrixAt(i, m4); if (i % 2) tips.push([x, hgt - 2, z]); }
    arenaRoot.add(kelp);
    const coral = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.2, 0), new THREE.MeshBasicMaterial({ toneMapped: false }), tips.length), cc = new THREE.Color();
    tips.forEach(([x, y, z], i) => { m4.makeTranslation(x, y, z); coral.setMatrixAt(i, m4); coral.setColorAt(i, cc.setHSL(0.45 + Math.random() * 0.4, 1, 0.55)); }); arenaRoot.add(coral);
    // a few big slow fish circling outside the dome
    const fishGeo = new THREE.SphereGeometry(1, 16, 10); fishGeo.scale(4.5, 1.4, 1.2);
    for (let i = 0; i < 5; i++) {
      const fish = new THREE.Mesh(fishGeo, new THREE.MeshStandardMaterial({ color: 0x0c2433, roughness: 0.6 })), r = 1.25 + i * 0.08, hgt = foot + 6 + i * 4, sp = 0.05 + i * 0.012;
      arenaRoot.add(fish); arenaTick.push((dt, t) => { const th = t * sp + i * 1.3; fish.position.set(a * r * Math.cos(th), hgt + Math.sin(t * 0.3 + i) * 2, b * r * Math.sin(th)); fish.rotation.y = -th; });
    }
  }
  if (MAP.beams && MAP.roofStyle !== 'hall') { // searchlights from the top of the stands, sweeping the sky
    const list = []; for (const sz of [-1, 1]) for (const sx of [-1, 1]) for (let k = 0; k < 2; k++) list.push([sx * (W + base + dTopS * 0.7), yTopS + 7, sz * (L * 0.35 + k * L * 0.45), (t) => [Math.PI + Math.sin(t * 0.4) * 0.5, sx * 0.4 + Math.cos(t * 0.3) * 0.5], sz + k * 2 + sx]);
    addBeams(list, MAP.beams);
  }
  if (MAP.weather) addWeather(MAP.weather);

  bakeStadiumShadow({ per, oEdge: (p) => off(p) + (tierD[TIERS - 1] + tread) * 0.45, yEdge: tierY[TIERS - 1] + 6.2, arches: archShadow });
}
function buildMap() { applyMapLights(); buildSky(); buildArena(); arenaRoot.children.forEach((o) => { if (o.isGroup) applyEnv(o); }); }
buildMap();

/* ---------- ball ---------- */
const ballTex = canvasTex(1024, 512, (g, w, h) => {
  g.fillStyle = '#e9eef3'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#1fd1b8'; g.lineWidth = 10;
  for (let k = 0; k < 3; k++) { g.beginPath(); for (let x = 0; x <= w; x += 8) { const y = h / 2 + Math.sin((x / w) * Math.PI * 2 * 2 + k * 2.1) * h * 0.28; g[x ? 'lineTo' : 'moveTo'](x, y); } g.stroke(); }
  g.fillStyle = '#2a3340';
  for (let k = 0; k < 18; k++) { const x = (k % 6) * (w / 6) + (k > 5 ? w / 12 : 0), y = h * (k < 6 ? 0.18 : k < 12 ? 0.5 : 0.82); g.beginPath(); for (let a = 0; a < 6; a++) { const t = (a / 6) * Math.PI * 2; g[a ? 'lineTo' : 'moveTo'](x + Math.cos(t) * 26, y + Math.sin(t) * 26 * 1.6); } g.closePath(); g.fill(); }
});
const ballMesh = new THREE.Mesh(new THREE.SphereGeometry(R, 40, 24), new THREE.MeshStandardMaterial({ map: ballTex, roughness: 0.35, metalness: 0.1, emissive: 0x16303a, emissiveIntensity: 0.6 })); stadiumShade(ballMesh.material);
applyEnv(ballMesh); ballMesh.castShadow = true; ballMesh.traverse((o) => { if (o.isMesh && !o.material.transparent) o.castShadow = true; });
scene.add(ballMesh);
const ballLight = new THREE.PointLight(0x9ff6ff, 0.8, 3.5, 2); // just a faint rim glow: a strong one lit up the ball's own shadow scene.add(ballLight);
function blob(r, op = 0.5) { const m = new THREE.Mesh(new THREE.CircleGeometry(r, 24), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: op, depthWrite: false })); m.rotation.x = -Math.PI / 2; return m; }
const ballShadow = blob(R * 1.05, 0.55); scene.add(ballShadow);

/* ---------- particles (one draw call) ---------- */
const PMAX = 4000, pPos = new Float32Array(PMAX * 3), pCol = new Float32Array(PMAX * 3), pSize = new Float32Array(PMAX), pAlpha = new Float32Array(PMAX);
const pGeo = new THREE.BufferGeometry();
pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3)); pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3)); pGeo.setAttribute('size', new THREE.BufferAttribute(pSize, 1)); pGeo.setAttribute('alpha', new THREE.BufferAttribute(pAlpha, 1));
const pMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: 'attribute float size; attribute float alpha; attribute vec3 color; varying vec3 vC; varying float vA; void main(){ vC=color; vA=alpha; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=size*(320.0/-mv.z); gl_Position=projectionMatrix*mv; }',
  fragmentShader: 'varying vec3 vC; varying float vA; void main(){ float d=length(gl_PointCoord-0.5); if(d>0.5) discard; gl_FragColor=vec4(vC, vA*(1.0-d*2.0)); }',
});
const points = new THREE.Points(pGeo, pMat); points.frustumCulled = false; scene.add(points);
const parts = [];
const _pc = new THREE.Color();
function emit(x, y, z, vx, vy, vz, color, size, life, grav = 0, drag = 1.5) {
  if (parts.length >= PMAX) parts.shift();
  _pc.set(color); parts.push({ x, y, z, vx, vy, vz, r: _pc.r, g: _pc.g, b: _pc.b, size, life, max: life, grav, drag });
}
function burst(p, color, n, speed, size, life, grav = 4) {
  for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, u = Math.random() * 2 - 1, s = Math.sqrt(1 - u * u), v = speed * (0.4 + Math.random() * 0.6); emit(p.x, p.y, p.z, Math.cos(a) * s * v, u * v, Math.sin(a) * s * v, color, size * (0.6 + Math.random() * 0.8), life * (0.6 + Math.random() * 0.6), grav); }
}
function updateShockwaves(dt) {
  for (let i = shockwaves.length - 1; i >= 0; i--) {
    const s = shockwaves[i]; s.t += dt;
    if (!s.mesh) { s.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.MeshBasicMaterial({ color: s.col, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending })); s.mesh.position.copy(s.p); scene.add(s.mesh); }
    s.mesh.scale.setScalar(1 + s.t * 28); s.mesh.material.opacity = Math.max(0, 0.5 - s.t * 0.6);
    if (s.t > 0.9) { scene.remove(s.mesh); shockwaves.splice(i, 1); }
  }
}
function updateParticles(dt) {
  let n = 0;
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i]; p.life -= dt;
    if (p.life <= 0) { parts.splice(i, 1); continue; }
    const k = Math.exp(-p.drag * dt); p.vx *= k; p.vy = p.vy * k - p.grav * dt; p.vz *= k;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
  }
  for (const p of parts) { const f = p.life / p.max; pPos[n * 3] = p.x; pPos[n * 3 + 1] = p.y; pPos[n * 3 + 2] = p.z; pCol[n * 3] = p.r; pCol[n * 3 + 1] = p.g; pCol[n * 3 + 2] = p.b; pSize[n] = p.size * (0.5 + f * 0.5); pAlpha[n] = Math.min(1, f * 1.5); n++; }
  pGeo.setDrawRange(0, n);
  for (const k of ['position', 'color', 'size', 'alpha']) pGeo.attributes[k].needsUpdate = true;
}
const shockwaves = [];
/* ---------- goal explosions (Nitro Pitch's own; the scorer's garage pick plays when they score) ---------- */
const fxTimers = [];
const later = (sec, fn) => fxTimers.push({ t: sec, fn });
function tickFx(dt) { for (let i = fxTimers.length - 1; i >= 0; i--) { const f = fxTimers[i]; f.t -= dt; if (f.t <= 0) { fxTimers.splice(i, 1); f.fn(); } } }
const _ex = new THREE.Vector3();
function bolt(from, to, color) { // a jagged line of sparks between two points
  const n = Math.max(6, Math.round(from.distanceTo(to) / 0.35));
  for (let i = 0; i <= n; i++) { const f = i / n, j = Math.sin(f * Math.PI) * 1.6; emit(from.x + (to.x - from.x) * f + (Math.random() - 0.5) * j, from.y + (to.y - from.y) * f + (Math.random() - 0.5) * j * 0.4, from.z + (to.z - from.z) * f + (Math.random() - 0.5) * j, 0, 0, 0, color, 0.55, 0.32 + Math.random() * 0.15, 0, 0); }
}
function goalExplosion(id, pos, team) {
  const col = TEAM[team], p = pos.clone();
  if (id === 'confetti') {
    const cs = [0xff4fa3, 0xffd34d, 0x36b3ff, 0x5bd12a, 0xffffff, 0xff7a00, col];
    for (let i = 0; i < 420; i++) { const a = Math.random() * Math.PI * 2, v = 6 + Math.random() * 16; emit(p.x, p.y, p.z, Math.cos(a) * v, 8 + Math.random() * 14, Math.sin(a) * v, cs[i % cs.length], 0.55, 2.6 + Math.random(), 9, 1.4); }
    burst(p, 0xffffff, 60, 14, 0.6, 0.6, 0);
  } else if (id === 'supernova') {
    burst(p, 0xffffff, 140, 6, 1.6, 0.5, 0); shockwaves.push({ p: p.clone(), t: 0, col: 0xffffff });
    later(0.18, () => { burst(p, col, 320, 34, 1.0, 1.6, 0); shockwaves.push({ p: p.clone(), t: 0, col }); });
    later(0.4, () => burst(p, 0xffd34d, 160, 22, 0.7, 2.2, 1));
  } else if (id === 'firework') {
    burst(p, col, 80, 10, 0.8, 0.8, 2);
    const cs = [0xff3b5c, 0x36b3ff, 0xffd34d, 0x5bd12a, 0xff4fa3];
    for (let k = 0; k < 5; k++) {
      const vx = (Math.random() - 0.5) * 14, vz = (Math.random() - 0.5) * 6 - Math.sign(p.z) * 8, vy = 20 + Math.random() * 6, T = 0.7 + k * 0.12;
      for (let s = 0; s < 14; s++) later(s * T / 14, () => emit(p.x + vx * s * T / 14, p.y + vy * s * T / 14, p.z + vz * s * T / 14, 0, -1, 0, 0xffe7b0, 0.45, 0.5, 0, 0));
      later(T, () => { _ex.set(p.x + vx * T, p.y + vy * T, p.z + vz * T); burst(_ex, cs[k], 150, 16, 0.75, 1.6, 3); burst(_ex, 0xffffff, 30, 8, 0.5, 0.7, 2); });
    }
  } else if (id === 'thunder') {
    for (let k = 0; k < 4; k++) later(k * 0.09, () => { const top = _ex.set(p.x + (Math.random() - 0.5) * 6, F.H - 1, p.z + (Math.random() - 0.5) * 4).clone(); bolt(top, p, k % 2 ? 0xbfe6ff : 0xffffff); });
    burst(p, 0x9fd8ff, 220, 24, 0.8, 1.0, 1); shockwaves.push({ p: p.clone(), t: 0, col: 0x9fd8ff });
    later(0.35, () => { for (let k = 0; k < 6; k++) { const a = Math.random() * Math.PI * 2; bolt(p, _ex.set(p.x + Math.cos(a) * 7, Math.max(0.3, p.y + (Math.random() - 0.3) * 5), p.z + Math.sin(a) * 7).clone(), 0xd8f0ff); } });
  } else if (id === 'blackhole') {
    for (let i = 0; i < 360; i++) { const a = Math.random() * Math.PI * 2, u = Math.random() * 2 - 1, s = Math.sqrt(1 - u * u), r = 7 + Math.random() * 3; emit(p.x + Math.cos(a) * s * r, p.y + u * r * 0.6, p.z + Math.sin(a) * s * r, -Math.cos(a) * s * r * 1.6, -u * r, -Math.sin(a) * s * r * 1.6, i % 3 ? 0x8a3dff : 0xff4fd8, 0.6, 0.65, 0, 0.2); }
    burst(p, 0x1a0b33, 40, 1, 2.4, 0.9, 0);
    later(0.7, () => { burst(p, 0xb98cff, 300, 30, 0.9, 1.4, 0); burst(p, 0xffffff, 80, 18, 0.6, 0.8, 0); shockwaves.push({ p: p.clone(), t: 0, col: 0x8a3dff }); });
  } else if (id === 'fountain') {
    const n = 26; for (let k = 0; k < n; k++) later(k * 0.05, () => { for (let i = 0; i < 16; i++) emit(p.x + (Math.random() - 0.5) * 0.8, Math.max(0.2, p.y - 0.8), p.z + (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 6, 16 + Math.random() * 8, (Math.random() - 0.5) * 6, i % 4 ? 0x5fd2ff : 0xffffff, 0.55, 1.8, 16, 0.4); });
    burst(p, col, 120, 16, 0.8, 1.0, 2);
  } else if (id === 'pixel') {
    const cs = [col, 0xffffff, 0xffd34d];
    for (let x = -4; x <= 4; x++) for (let y = -3; y <= 3; y++) { if (Math.random() < 0.3) continue; later(Math.random() * 0.25, () => emit(p.x + x * 0.7, p.y + y * 0.7, p.z, x * 2.2, y * 2.2 + 3, (Math.random() - 0.5) * 4, cs[(x + y + 9) % 3], 0.9, 1.4, 3, 0.6)); }
    shockwaves.push({ p: p.clone(), t: 0, col });
  } else { // classic
    burst(p, col, 260, 26, 0.9, 1.6, 2); burst(p, 0xffffff, 80, 18, 0.5, 1.0, 2);
    shockwaves.push({ p: p.clone(), t: 0, col });
  }
}

/* ---------- boost trails: each boost has its own particles behind the car ---------- */
const _bt = new THREE.Vector3();
function boostTrail(style, at, back, vel, teamCol, t) {
  const r = (k) => (Math.random() - 0.5) * k;
  switch (style) {
    case 'sparkle': for (let i = 0; i < 2; i++) emit(at.x + r(0.5), at.y + r(0.4), at.z + r(0.5), back.x * 3 + r(2), back.y * 3 + r(2), back.z * 3 + r(2), Math.random() < 0.5 ? 0xffe27a : 0xffffff, 0.3 + Math.random() * 0.25, 0.9, -0.5, 2.5); break;
    case 'bubbles': if (Math.random() < 0.7) emit(at.x + r(0.4), at.y, at.z + r(0.4), back.x * 2 + r(1), 1.6 + Math.random(), back.z * 2 + r(1), 0x9fe8ff, 0.5 + Math.random() * 0.4, 1.4, -1.2, 1.2); break;
    case 'comet': for (let i = 0; i < 3; i++) emit(at.x + r(0.15), at.y + r(0.15), at.z + r(0.15), back.x * 2 + vel.x * 0.15, back.y * 2 + vel.y * 0.15, back.z * 2 + vel.z * 0.15, i ? 0x9fd8ff : 0xffffff, 0.7, 1.1, 0, 1.5); break;
    case 'embers': for (let i = 0; i < 3; i++) emit(at.x + r(0.3), at.y + r(0.2), at.z + r(0.3), back.x * 6 + r(3), 2 + Math.random() * 3, back.z * 6 + r(3), Math.random() < 0.5 ? 0xff7a1f : 0xffc04d, 0.22 + Math.random() * 0.15, 0.8, 9, 1); break;
    case 'lightning': if (Math.random() < 0.5) { _bt.copy(at).addScaledVector(back, 1.2 + Math.random()); _bt.x += r(1.2); _bt.y += r(0.8); _bt.z += r(1.2); bolt(at, _bt, 0xbfe6ff); } emit(at.x, at.y, at.z, back.x * 6, back.y * 6, back.z * 6, 0x6fc8ff, 0.5, 0.25, 0, 3); break;
    case 'smoke': for (let i = 0; i < 2; i++) emit(at.x + r(0.3), at.y + r(0.3), at.z + r(0.3), back.x * 3 + r(1), 0.6 + r(0.6), back.z * 3 + r(1), 0x3c4048, 0.9 + Math.random() * 0.5, 1.2, -0.4, 1.8); break;
    case 'prism': for (let i = 0; i < 3; i++) { _pc.setHSL((t * 0.6 + i * 0.08) % 1, 1, 0.6); emit(at.x + r(0.2), at.y + r(0.15), at.z + r(0.2), back.x * 8 + vel.x * 0.6, back.y * 8 + vel.y * 0.6, back.z * 8 + vel.z * 0.6, _pc.getHex(), 0.45, 0.4, 0, 3); } break;
    default: for (let i = 0; i < 3; i++) emit(at.x + r(0.2), at.y + r(0.15), at.z + r(0.2), back.x * 8 + vel.x * 0.6, back.y * 8 + vel.y * 0.6, back.z * 8 + vel.z * 0.6, teamCol, 0.45, 0.35, 0, 3);
  }
}


/* ---------- cars ---------- */
await loadCars();
// the ball model rides inside the physics ball's mesh; the plain sphere stays as its stand-in for picking and shadows
{ const bm = buildBall(R); bm.traverse((o) => { if (o.isMesh) stadiumShade(o.material); }); applyEnv(bm); ballMesh.add(bm); ballMesh.material.visible = false; }
// Reflections from the real stadium: a cube photo of the finished arena (stands, floodlights, LED boards, sky) taken from
// above the centre spot, blurred for rough surfaces. Car paint, glass, metal and the ball reflect this instead of a studio.
let envIsStadium = false;
function captureStadiumEnv() {
  if (!envTex) return;
  const rt = new THREE.WebGLCubeRenderTarget(256), cc = new THREE.CubeCamera(0.5, 900, rt);
  cc.position.set(0, 9, 0); ballMesh.visible = false; cc.update(renderer, scene); ballMesh.visible = true;
  const pm = new THREE.PMREMGenerator(renderer), stad = pm.fromCubemap(rt.texture).texture; pm.dispose(); rt.dispose();
  const old = envTex; envTex = stad;
  scene.traverse((o) => { if (o.material) for (const m of [].concat(o.material)) if (m.envMap === old) { m.envMap = stad; m.needsUpdate = true; } });
  if (scene.environment === old) scene.environment = stad;
  if (envIsStadium) old.dispose(); envIsStadium = true;
}
captureStadiumEnv();
// switch arena: tear the old one down and build the new one (cars, ball and particles stay)
function setMap(id) {
  if (!MAPS[id] || id === mapId) return;
  scene.remove(arenaRoot); disposeTree(arenaRoot);
  arenaRoot = new THREE.Group(); scene.add(arenaRoot); arenaTick.length = 0;
  MAP = MAPS[id]; mapId = id; buildMap(); captureStadiumEnv();
}
// which arena the next match is in: the one picked in the menu, or the next one in the rotation
function nextMap(peek = false) {
  if (settings.map && settings.map !== 'rotate' && MAPS[settings.map]) return settings.map;
  const i = (settings.mapIdx || 0) % MAP_ORDER.length;
  if (!peek) { settings.mapIdx = i + 1; persist(); }
  return MAP_ORDER[i];
}
let carViews = [];
function bodyBox(model) {
  const fl = model.userData.flame, parent = fl && fl.parent; if (parent) parent.remove(fl);
  const box = new THREE.Box3().setFromObject(model); if (parent) parent.add(fl); return box;
}
function makeCarView(car) {
  const outer = new THREE.Group();
  const look = car.look || null, boost = look && BOOSTS.find((b) => b.id === look.boost);
  const model = buildCar(TINT[car.team], boost && boost.color != null ? boost.color : FLAME[car.team], car.style, look);
  if (boost && boost.id === 'prism') model.userData.prism = true;
  const box = bodyBox(model), len = box.max.z - box.min.z, k = (CAR_LENGTHS[car.style] || 2.18) / len;
  model.scale.setScalar(k); model.position.y = -car.hb.rest - box.min.y * k + 0.02; model.position.z = car.hb.oz - ((box.max.z + box.min.z) / 2) * k; // the body sits in its hitbox
  outer.add(model);
  // hitbox overlay (Settings > Show hitboxes, or H): the box and the four wheels, like RL's training view
  const hb = car.hb, hbox = new THREE.Group(), lineMat = new THREE.LineBasicMaterial({ color: 0xc6ff4a, transparent: true, opacity: 0.95, depthTest: false });
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(hb.hx * 2, hb.hy * 2, hb.hz * 2)), lineMat); edges.position.z = hb.oz; edges.renderOrder = 20; hbox.add(edges);
  const wheelRings = hb.wheels.map((w) => {
    const pts = []; for (let i = 0; i <= 32; i++) { const a = (i / 32) * Math.PI * 2; pts.push(new THREE.Vector3(0, Math.sin(a) * w.r, Math.cos(a) * w.r)); }
    const ring = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x5dff8a, transparent: true, opacity: 0.95, depthTest: false }));
    const hub = new THREE.Mesh(new THREE.CircleGeometry(w.r * 0.18, 12), new THREE.MeshBasicMaterial({ color: 0x5dff8a, transparent: true, opacity: 0.8, depthTest: false, side: THREE.DoubleSide }));
    hub.rotation.y = Math.PI / 2; ring.add(hub);
    ring.position.set(w.x, w.y, w.z); ring.renderOrder = 21; hbox.add(ring); return ring;
  });
  hbox.visible = false; outer.add(hbox);
  const shadow = blob(0.6, 0.48); shadow.scale.set(0.95, 1.5, 1); scene.add(shadow);
  // name tag
  const tc = document.createElement('canvas'); tc.width = 256; tc.height = 64; const g = tc.getContext('2d');
  g.font = '800 30px system-ui'; g.textAlign = 'center'; g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,.7)'; g.strokeText(car.name, 128, 42); g.fillStyle = TEAM_CSS[car.team]; g.fillText(car.name, 128, 42);
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(tc), depthTest: false, transparent: true })); tag.scale.set(2.4, 0.6, 1); tag.renderOrder = 10; scene.add(tag);
  scene.add(outer);
  applyEnv(model); shadeTree(model);
  model.traverse((o) => { if (o.isMesh && o !== model.userData.flame && !o.material.transparent) o.castShadow = true; });
  return { car, outer, model, shadow, tag, flame: model.userData.flame, hbox, wheelRings };
}
function rebuildCars() { for (const v of carViews) { scene.remove(v.outer, v.shadow, v.tag); } carViews = game.cars.map(makeCarView); }

/* ---------- boost pads ---------- */
let padViews = [];
function buildPads() {
  for (const p of padViews) scene.remove(p.g);
  padViews = game.pads.map((p) => {
    const g = new THREE.Group(); g.position.set(p.x, 0, p.z);
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x333a48, emissive: 0xffb733, emissiveIntensity: 0.9 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(p.big ? 1.6 : 0.9, p.big ? 1.8 : 1.0, 0.12, 6), baseMat); base.position.y = 0.06; base.receiveShadow = true; g.add(base);
    let orb = null;
    if (p.big) { orb = new THREE.Mesh(new THREE.SphereGeometry(0.75, 20, 14), new THREE.MeshBasicMaterial({ color: 0xffc94a, transparent: true, opacity: 0.9 })); orb.position.y = 1.3; g.add(orb); }
    else { orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.28), new THREE.MeshBasicMaterial({ color: 0xffe28a })); orb.position.y = 0.5; g.add(orb); }
    scene.add(g);
    return { p, g, orb, baseMat };
  });
}

/* ================= cameras ================= */
const views = [0, 1].map(() => ({ cam: new THREE.PerspectiveCamera(80, 1, 0.05, 1200), ballCam: settings.ballCam, pos: new THREE.Vector3(), look: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0), ready: false, shake: 0, car: null, rect: [0, 0, 1, 1] }));
const _cv = new THREE.Vector3(), _cd = new THREE.Vector3(), _cl = new THREE.Vector3(), _cf = new THREE.Vector3(), _cn = new THREE.Vector3();
const _cu = new THREE.Vector3(), _ct = new THREE.Vector3();
const _kv = new THREE.Vector3(), _kn = new THREE.Vector3();
function keepCarVisible(p, target) {
  // walk from the car towards the camera; stop just before anything solid
  const len = p.distanceTo(target); if (len < 1e-3) return;
  let safe = 0;
  for (let k = 1; k <= 16; k++) {
    const t = k / 16; _kv.lerpVectors(target, p, t);
    if (arenaSD(_kv, _kn) < 0.3) break; safe = t;
  }
  if (safe < 1) p.lerpVectors(target, p, Math.max(safe, 0.15));
  const d = arenaSD(p, _kn); if (d < 0.3) p.addScaledVector(_kn, 0.3 - d);
}
function updateCamera(view, dt) {
  const car = view.car, b = game.ball, cam = view.cam;
  const dist = 3.0 * settings.dist, height = 1.2 * settings.dist;
  _cf.set(0, 0, 1).applyQuaternion(car.q);
  if (car.demoT > 0) { cam.position.lerp(_cv.set(car.pos.x, 6, car.pos.z - 8), 1 - Math.exp(-3 * dt)); cam.lookAt(b.pos); return; }
  // the camera rides on whatever surface the car is driving on (floor, wall or ceiling)
  const upTarget = car.onGround && car.normal.y > -0.3 ? car.normal : _cu.set(0, 1, 0);
  view.up.lerp(upTarget, 1 - Math.exp(-6 * dt)).normalize();
  const up = view.up;
  const flat = (v) => v.addScaledVector(up, -v.dot(up));
  if (view.ballCam && !b.exploded) {
    flat(_cd.subVectors(b.pos, car.pos)); const hd = _cd.length();
    if (hd < 0.5) flat(_cd.copy(_cf)); _cd.normalize();
    const dy = _ct.subVectors(b.pos, car.pos).dot(up), pitch = Math.max(-0.35, Math.min(0.9, Math.atan2(dy, Math.max(hd, 2))));
    _cv.copy(car.pos).addScaledVector(_cd, -dist).addScaledVector(up, height);
    _cl.copy(car.pos).addScaledVector(_cd, 4).addScaledVector(up, 0.75 + Math.tan(pitch) * 4);
  } else {
    flat(_cd.copy(_cf)); if (_cd.lengthSq() < 0.05) flat(_cd.copy(car.vel)); if (_cd.lengthSq() < 0.05) _cd.set(0, 0, 1); _cd.normalize();
    _cv.copy(car.pos).addScaledVector(_cd, -dist).addScaledVector(up, height);
    _cl.copy(car.pos).addScaledVector(_cd, 4).addScaledVector(up, 0.75);
  }
  // keep the camera inside the arena
  const d = arenaSD(_cv, _cn); if (d < 0.6) _cv.addScaledVector(_cn, 0.6 - d);
  if (!view.ready) { view.pos.copy(_cv); view.look.copy(_cl); view.ready = true; }
  view.pos.lerp(_cv, 1 - Math.exp(-14 * dt)); view.look.lerp(_cl, 1 - Math.exp(-16 * dt));
  cam.position.copy(view.pos);
  if (view.shake > 0 && settings.shake) { const s = view.shake * 0.25; cam.position.x += (Math.random() - 0.5) * s; cam.position.y += (Math.random() - 0.5) * s; view.shake = Math.max(0, view.shake - dt * 2.5); }
  keepCarVisible(cam.position, car.pos);
  cam.up.copy(view.up); cam.lookAt(view.look);
  const aspect = view.rect[2] / view.rect[3], hf = THREE.MathUtils.degToRad(settings.fov + (car.supersonic ? 4 : 0));
  cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(hf / 2) / aspect)); cam.aspect = aspect; cam.updateProjectionMatrix();
}

/* ================= input ================= */
const keys = new Set(); let mouseL = false, mouseR = false;
const GAME_KEYS = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'ShiftLeft', 'ControlLeft', 'Enter', 'Slash']);
addEventListener('keydown', (e) => {
  if (running && GAME_KEYS.has(e.code)) e.preventDefault();
  if (e.repeat) return; keys.add(e.code); ensureAudio();
  if (!running) return;
  if (e.code === 'Escape') togglePause();
  else if (e.code === 'KeyM') muted = !muted;
  else if (e.code === 'KeyC') toggleBallCam(0);
  else if (e.code === 'Quote' || e.code === 'Backslash') toggleBallCam(1);
  else if (e.code === 'KeyR' && game.freeplay) freeplayReset();
  else if (e.code === 'KeyT' && game.freeplay) freeplayToss();
  else if (e.code === 'KeyB' && game.freeplay) { game.unlimited = !game.unlimited; flash(game.unlimited ? 'Unlimited boost ON' : 'Unlimited boost OFF'); }
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); mouseL = mouseR = false; });
canvas.addEventListener('mousedown', (e) => { ensureAudio(); if (e.button === 0) mouseL = true; if (e.button === 2) mouseR = true; });
addEventListener('mouseup', (e) => { if (e.button === 0) mouseL = false; if (e.button === 2) mouseR = false; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
const k = (c) => (keys.has(c) ? 1 : 0);
const dz = (v) => (Math.abs(v) < 0.15 ? 0 : (v - Math.sign(v) * 0.15) / 0.85);
const padPrev = [{}, {}];
function padInput(i) {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  const gp = pads && [...pads].filter(Boolean)[i];
  if (!gp) return null;
  const b = (n) => (gp.buttons[n] ? gp.buttons[n].value || (gp.buttons[n].pressed ? 1 : 0) : 0);
  const edge = (n) => { const on = b(n) > 0.5, was = padPrev[i][n]; padPrev[i][n] = on; return on && !was; };
  if (edge(3)) toggleBallCam(i);
  if (edge(9)) togglePause();
  if (edge(8) && game.freeplay) freeplayReset();
  const sx = dz(gp.axes[0] || 0), sy = dz(gp.axes[1] || 0);
  return { throttle: b(7) - b(6), steer: sx, pitch: -sy, yaw: sx, roll: b(5) - b(4), jump: b(0) > 0.5, boost: b(1) > 0.5, slide: b(2) > 0.5 };
}
function merge(a, b) {
  if (!b) return a; if (!a) return b;
  const pick = (x, y) => (Math.abs(y) > Math.abs(x) ? y : x);
  return { throttle: pick(a.throttle, b.throttle), steer: pick(a.steer, b.steer), pitch: pick(a.pitch, b.pitch), yaw: pick(a.yaw, b.yaw), roll: pick(a.roll, b.roll), jump: a.jump || b.jump, boost: a.boost || b.boost, slide: a.slide || b.slide };
}
function readInputs() {
  const split = humans.length === 2;
  const fwd = k('KeyW') || (!split && k('ArrowUp')), back = k('KeyS') || (!split && k('ArrowDown'));
  const left = k('KeyA') || (!split && k('ArrowLeft')), right = k('KeyD') || (!split && k('ArrowRight'));
  const kb1 = { throttle: fwd - back, steer: right - left, pitch: fwd - back, yaw: right - left, roll: k('KeyE') - k('KeyQ'), jump: !!(k('Space') || mouseR), boost: !!(k('ShiftLeft') || mouseL), slide: !!(k('ControlLeft') || k('KeyX')) };
  const kb2 = { throttle: k('ArrowUp') - k('ArrowDown'), steer: k('ArrowRight') - k('ArrowLeft'), pitch: k('ArrowUp') - k('ArrowDown'), yaw: k('ArrowRight') - k('ArrowLeft'), roll: k('Period') - k('Comma'), jump: !!(k('Enter') || k('Numpad0')), boost: !!k('ShiftRight'), slide: !!(k('Slash') || k('ControlRight')) };
  const out = {};
  if (humans[0]) out[humans[0].id] = merge(kb1, padInput(0));
  if (humans[1]) out[humans[1].id] = merge(kb2, padInput(1));
  return out;
}
function toggleBallCam(i) { const v = views[i]; if (!v) return; v.ballCam = !v.ballCam; if (i === 0) { settings.ballCam = v.ballCam; persist(); } }

/* ================= sound ================= */
let audio = null, muted = false, noiseBuf = null, master = null;
const engines = [];
function ensureAudio() {
  if (audio) { if (audio.state === 'suspended') audio.resume(); return; }
  try { audio = new AudioContext(); } catch { return; }
  master = audio.createGain(); master.gain.value = 0.8; master.connect(audio.destination);
  noiseBuf = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  for (let i = 0; i < 2; i++) {
    const o = audio.createOscillator(); o.type = 'sawtooth'; const f = audio.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500; const gn = audio.createGain(); gn.gain.value = 0;
    o.connect(f).connect(gn).connect(master); o.start();
    const n = audio.createBufferSource(); n.buffer = noiseBuf; n.loop = true; const nf = audio.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 1400; nf.Q.value = 0.7; const ng = audio.createGain(); ng.gain.value = 0;
    n.connect(nf).connect(ng).connect(master); n.start();
    engines.push({ o, f, gn, ng });
  }
  const crowd = audio.createBufferSource(); crowd.buffer = noiseBuf; crowd.loop = true; const cf = audio.createBiquadFilter(); cf.type = 'bandpass'; cf.frequency.value = 600; cf.Q.value = 0.4; const cg = audio.createGain(); cg.gain.value = 0.025;
  crowd.connect(cf).connect(cg).connect(master); crowd.start(); engines.crowd = cg;
}
function tone(freq, dur, type = 'sine', vol = 0.15, to = 0) {
  if (!audio || muted) return;
  window.SFXEngine.tone(audio, master, freq, dur, type, vol, to); // shared engine voice
}
function noise(dur, freq, vol, type = 'lowpass', q = 0.8) {
  if (!audio || muted) return;
  window.SFXEngine.noise(audio, master, dur, freq, vol, type, q); // shared engine noise
}
function cheer(v = 0.3, dur = 2.5) { if (!audio || muted) return; const g = engines.crowd; const t = audio.currentTime; g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(v, t + 0.2); g.gain.linearRampToValueAtTime(0.025, t + dur); }
function ballHit(power, v) { // a rubbery thwack with a hollow ring that gets bigger with the hit
  if (!audio || muted) return; const k = (0.15 + power * 0.85) * v;
  tone(95 + power * 60, 0.18, 'sine', 0.45 * k, 48); noise(0.025, 3400, 0.22 * k, 'bandpass', 1.1); noise(0.09, 700 + power * 900, 0.3 * k, 'lowpass', 0.9);
  tone(410 + power * 80, 0.22, 'sine', 0.06 * k, 360); tone(690 + power * 120, 0.16, 'sine', 0.035 * k, 610);
  if (power > 0.7) noise(0.4, 400, 0.12 * k, 'lowpass', 0.6);
}
function goalHorn() { // stadium air horn: two detuned saws a fourth apart, swelling in
  if (!audio || muted) return;
  for (const [f, g] of [[233, 0.07], [311, 0.06], [234.5, 0.05]]) tone(f, 1.3, 'sawtooth', g, 0);
}
function updateEngines() {
  if (!audio) return;
  humans.forEach((c, i) => {
    const e = engines[i]; if (!e) return; const sp = c.demoT > 0 ? 0 : c.vel.length(), t = audio.currentTime;
    e.o.frequency.setTargetAtTime(45 + sp * 6, t, 0.05); e.f.frequency.setTargetAtTime(300 + sp * 60, t, 0.05);
    e.gn.gain.setTargetAtTime(muted || !running ? 0 : 0.035 + sp * 0.002, t, 0.08);
    e.ng.gain.setTargetAtTime(muted || !running || !c.boosting ? 0 : 0.09, t, 0.04);
  });
}

/* ================= game flow ================= */
let game = null, running = false, paused = false, humans = [], feed = [], banner = null, flashMsg = null;
function flash(t, dur = 1.6) { flashMsg = { t, until: performance.now() + dur * 1000 }; }
function start(mode) {
  const freeplay = mode === 'free', split = mode === 'split';
  settings.mode = mode; persist(); hidePreview(); setMap(nextMap());
  game = createGame({ mode: split ? '1v1' : mode, difficulty: settings.diff, minutes: settings.minutes, humans: split ? 2 : 1, styles: settings.styles, freeplay }); if (!game.freeplay) game.replays = settings.replays !== false;
  humans = game.cars.filter((c) => c.human);
  humans.forEach((c, i) => { c.look = settings.garage[i] || null; });
  views.forEach((v, i) => { v.car = humans[i] || null; v.ready = false; v.ballCam = i === 0 ? settings.ballCam : v.ballCam; });
  rebuildCars(); buildPads(); resetQuestMatch();
  feed = []; banner = null; parts.length = 0;
  $('menu').hidden = true; $('end').hidden = true; $('pause').hidden = true;
  running = true; paused = false; ensureAudio();
  if (freeplay) flash('Free play: R resets, T tosses the ball up, B toggles unlimited boost', 5);
}
function togglePause() { if (!running || !game || game.state === 'ended') return; paused = !paused; $('pause').hidden = !paused; $('restart').hidden = NET.role !== 'off'; }
function freeplayReset() { const c = game.cars[0]; c.pos.set(0, c.hb.rest, -30); c.vel.set(0, 0, 0); c.ang.set(0, 0, 0); c.q.identity(); c.onGround = true; c.normal.set(0, 1, 0); c.boost = 100; const b = game.ball; b.pos.set(0, R, 0); b.vel.set(0, 0, 0); b.ang.set(0, 0, 0); }
function freeplayToss() { const c = game.cars[0], b = game.ball; b.pos.set(c.pos.x + (Math.random() - 0.5) * 10, 3, c.pos.z + 18); b.vel.set((c.pos.x - b.pos.x) * 0.3, 14, -6); }
function handleEvents(evs) {
  for (const e of evs) {
    questEvent(e);
    const near = (p) => { let m = 1e9; for (const v of views) if (v.car) m = Math.min(m, v.cam.position.distanceTo(p)); return Math.max(0.15, 1 - m / 90); };
    if (e.type === 'hit') { const v = near(e.pos); ballHit(e.power, v); burst(e.pos, 0xffffff, 6 + Math.round(e.power * 18), 6 + e.power * 10, 0.25, 0.4, 2); views.forEach((w) => { if (w.car === e.car) w.shake = Math.max(w.shake, e.power * 0.6); }); }
    else if (e.type === 'bounce') { const k = 0.05 + e.power * 0.12; noise(0.05, 700, k, 'lowpass', 1.2); tone(160, 0.1, 'sine', k * 1.2, 95); }
    else if (e.type === 'jump' && mine(e.car)) { noise(0.1, 900, 0.08, 'bandpass', 1); tone(140, 0.1, 'sine', 0.08, 90); noise(0.15, 2400, 0.04, 'highpass', 0.7); }
    else if (e.type === 'dodge') { if (mine(e.car)) { if (audio) window.SFXEngine.fx(audio, master, 'whoosh', { v: 0.55, dur: 0.3 }); noise(0.04, 500, 0.08); } burst(e.car.pos, 0xbfefff, 8, 3, 0.3, 0.35, 0); }
    else if (e.type === 'land' && mine(e.car)) { tone(110, 0.12, 'sine', 0.14, 55); noise(0.08, 450, 0.1, 'lowpass', 0.8); noise(0.03, 3000, 0.03, 'bandpass', 2); }
    else if (e.type === 'pad') { if (mine(e.car) && audio) { if (e.big) { window.SFXEngine.fx(audio, master, 'powerup', { v: 0.7 }); } else window.SFXEngine.fx(audio, master, 'pickup', { v: 0.8 }); } burst(e.car.pos, 0xffc94a, e.big ? 18 : 5, 3, 0.35, 0.5, -1); }
    else if (e.type === 'tick') { if (audio) window.SFXEngine.fx(audio, master, 'countdown', { v: 1.2 }); }
    else if (e.type === 'go') { if (audio) window.SFXEngine.fx(audio, master, 'go', { v: 1.3 }); cheer(0.12, 1.2); }
    else if (e.type === 'countdown') { rebuildPadState(); }
    else if (e.type === 'bump') { const k = 0.12 * e.power + 0.04; tone(90, 0.16, 'sine', k * 1.6, 45); noise(0.1, 700, k * 1.2, 'lowpass', 0.8); noise(0.04, 2600, k * 0.6, 'bandpass', 1.4); }
    else if (e.type === 'demo') {
      burst(e.pos, 0xffb04a, 70, 14, 0.7, 1.0, 3); burst(e.pos, 0x555555, 40, 6, 1.1, 1.6, -1); if (audio) { window.SFXEngine.fx(audio, master, 'explosion', { v: 1.5 }); for (let k = 0; k < 5; k++) noise(0.05, 1500 + Math.random() * 2500, 0.07, 'bandpass', 2); }
      pushFeed(`${e.by.name} demolished ${e.car.name}`, e.by.team);
      views.forEach((w) => { if (w.car === e.car || w.car === e.by) w.shake = 0.8; });
    }
    else if (e.type === 'save') pushFeed(`Save by ${e.car.name}!`, e.car.team);
    else if (e.type === 'goal') {
      const mineGoal = e.scorer && e.scorer.team === e.team, ex = (mineGoal && e.scorer.look && e.scorer.look.explosion) || 'classic';
      goalExplosion(ex, e.pos, e.team);
      if (audio) { window.SFXEngine.fx(audio, master, 'explosion', { v: 1.7 }); window.SFXEngine.fx(audio, master, 'chime', { notes: [523, 659, 784, 1047, 1319], gap: 0.09, v: 1.5, at: 0.3 }); for (const f of [131, 196, 262]) tone(f, 1.2, 'sawtooth', 0.05); goalHorn(); }
      cheer(0.45, 3.5);
      const kmh = Math.round(e.speed * 3.6);
      if (game.replays !== false && !game.freeplay) startReplay(performance.now(), e.scorer ? e.scorer.name : '');
      banner = { title: 'GOAL!', sub: e.scorer ? `${e.scorer.name}${e.assist ? ' · assist ' + e.assist.name : ''}` : 'Own goal', extra: `${kmh} km/h`, team: e.team, until: performance.now() + 2800 };
      views.forEach((w) => (w.shake = 0.9));
    }
    else if (e.type === 'overtime') { banner = { title: 'OVERTIME', sub: 'Next goal wins', team: -1, until: performance.now() + 2500 }; if (audio) { goalHorn(); tone(220, 0.8, 'sawtooth', 0.06, 440); } }
    else if (e.type === 'end') setTimeout(showEnd, 1200);
  }
}
function pushFeed(text, team) { feed.push({ text, team, until: performance.now() + 4500 }); if (feed.length > 4) feed.shift(); }
function rebuildPadState() { /* pads refill at every kickoff; visuals read pad timers each frame */ }
function showEnd() {
  running = false; document.exitPointerLock?.();
  const g = game, you = humans[0];
  const title = g.winner === -1 ? 'DRAW' : humans.length === 2 ? `${TEAM_NAME[g.winner].toUpperCase()} WINS` : g.winner === you.team ? 'VICTORY' : 'DEFEAT';
  $('endTitle').textContent = title; $('endTitle').style.color = g.winner === -1 ? '#fff' : TEAM_CSS[g.winner];
  $('endScore').innerHTML = `<span style="color:${TEAM_CSS[0]}">${g.score[0]}</span> – <span style="color:${TEAM_CSS[1]}">${g.score[1]}</span>`;
  const rows = [0, 1].map((t) => g.cars.filter((c) => c.team === t).sort((a, b) => b.stats.score - a.stats.score).map((c) => `<tr class="t${t}"><td>${c === g.mvp ? '★ ' : ''}${c.name}</td><td>${c.stats.score}</td><td>${c.stats.goals}</td><td>${c.stats.assists}</td><td>${c.stats.saves}</td><td>${c.stats.shots}</td><td>${c.stats.demos}</td></tr>`).join('')).join('');
  $('endTable').innerHTML = `<tr><th>Player</th><th>Score</th><th>Goals</th><th>Assists</th><th>Saves</th><th>Shots</th><th>Demos</th></tr>${rows}`;
  const qr = lastQuestResults; lastQuestResults = [];
  $('endQuests').innerHTML = qr.length ? `<b>Quests complete</b>${qr.map((q) => `<div>${q.kind === 'level' ? '⬆' : '✔'} ${esc(q.name)} <span>${q.xp ? `+${q.xp} XP` : ''}${q.unlock ? `${q.xp ? ' · ' : ''}🎁 ${rewardName(q.unlock)} unlocked` : ''}</span></div>`).join('')}` : '';
  $('end').hidden = false;
}

/* ================= HUD ================= */
const fmt = (s) => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
function text(g, s, x, y, size, color = '#fff', align = 'center', weight = 900) {
  g.font = `${size >= 20 || weight >= 900 ? 'italic ' : ''}${weight} ${size}px Saira, system-ui, Segoe UI, sans-serif`; g.textAlign = align; g.textBaseline = 'middle';
  g.lineWidth = Math.max(3, size / 7); g.strokeStyle = 'rgba(0,0,0,.55)'; g.strokeText(s, x, y); g.fillStyle = color; g.fillText(s, x, y);
}
function drawHUD() {
  const g = hctx, Wc = hud.width, Hc = hud.height, dpr = hud.width / hud.clientWidth;
  g.clearRect(0, 0, Wc, Hc);
  if (!game) return;
  g.save(); g.scale(dpr, dpr);
  const w = hud.clientWidth, h = hud.clientHeight;
  // per-view boost gauge
  views.forEach((v) => {
    if (!v.car) return;
    const [x0, y0, vw, vh] = v.rect, c = v.car, cx = x0 + vw - (window.__touch ? 310 : 74), cy = y0 + vh - 74, rr = 52; // left of the touch buttons on phones
    g.fillStyle = 'rgba(6,10,24,.55)'; g.beginPath(); g.arc(cx, cy, rr - 8, 0, Math.PI * 2); g.fill();
    g.lineWidth = 12; g.strokeStyle = 'rgba(10,14,30,.6)'; g.beginPath(); g.arc(cx, cy, rr, Math.PI * 0.75, Math.PI * 2.25); g.stroke();
    g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,.35)'; for (let k = 0; k <= 10; k++) { const a = Math.PI * 0.75 + Math.PI * 1.5 * (k / 10), r0 = rr + 9, r1 = rr + (k % 5 ? 13 : 17); g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); g.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); g.stroke(); }
    g.lineWidth = 12;
    const frac = game.unlimited ? 1 : c.boost / 100;
    g.strokeStyle = c.supersonic ? '#ffffff' : TEAM_CSS[c.team]; g.shadowColor = TEAM_CSS[c.team]; g.shadowBlur = c.boosting ? 18 : 6;
    g.beginPath(); g.arc(cx, cy, rr, Math.PI * 0.75, Math.PI * 0.75 + Math.PI * 1.5 * frac); g.stroke(); g.shadowBlur = 0;
    text(g, game.unlimited ? '∞' : String(Math.floor(c.boost)), cx, cy - 4, 32, '#fff');
    text(g, 'BOOST', cx, cy + 22, 11, '#cfd8ee', 'center', 800);
    text(g, `${Math.round(c.vel.length() * 3.6)} km/h`, cx, cy + rr + 8, 11, c.supersonic ? '#fff4a8' : '#9fb0d0', 'center', 800);
    if (v.ballCam !== undefined) text(g, v.ballCam ? 'BALL CAM' : 'CAR CAM', x0 + 16, y0 + vh - 18, 12, v.ballCam ? '#8fe3ff' : '#9aa3c0', 'left', 800);
    if (c.demoT > 0) text(g, `Respawning in ${Math.ceil(c.demoT)}…`, x0 + vw / 2, y0 + vh * 0.62, 22, '#ffb04a');
    if (humans.length === 2) text(g, c.name, x0 + 16, y0 + 18, 14, TEAM_CSS[c.team], 'left');
  });
  if (humans.length === 2) { g.fillStyle = '#000'; g.fillRect(0, h / 2 - 2, w, 4); }
  // scoreboard
  if (!game.freeplay) {
    // slanted score bug: blue block, clock, orange block
    const cx = w / 2, y = 34, H2 = 24, sk = 12;
    const para = (x0, x1, fill) => { g.fillStyle = fill; g.beginPath(); g.moveTo(x0 + sk, y - H2); g.lineTo(x1 + sk, y - H2); g.lineTo(x1 - sk, y + H2); g.lineTo(x0 - sk, y + H2); g.closePath(); g.fill(); };
    const grad = (c0, c1) => { const gr = g.createLinearGradient(0, y - H2, 0, y + H2); gr.addColorStop(0, c0); gr.addColorStop(1, c1); return gr; };
    g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 14; para(cx - 78, cx + 78, grad('rgba(22,30,58,.95)', 'rgba(6,10,24,.95)')); g.shadowBlur = 0;
    para(cx - 168, cx - 82, grad('#4aa8ff', '#1257c8')); para(cx + 82, cx + 168, grad('#ffa94a', '#d75a00'));
    g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(cx - 66, y - H2, 132, 2);
    g.fillStyle = TEAM_CSS[0]; g.fillRect(cx - 168, y + H2 + 3, 86, 3); g.fillStyle = TEAM_CSS[1]; g.fillRect(cx + 82, y + H2 + 3, 86, 3);
    text(g, String(game.score[0]), cx - 125, y + 1, 34); text(g, String(game.score[1]), cx + 125, y + 1, 34);
    text(g, game.overtime ? '+' + fmt(game.clock) : fmt(game.clock), cx, y + 1, 28, game.overtime ? '#ffd84f' : game.clock < 30 && game.clock > 0 ? '#ff7a7a' : '#fff');
    if (game.overtime) text(g, 'OVERTIME', cx, y + 40, 12, '#ffd84f', 'center', 900);
    else if (game.clock === 0 && game.state === 'play') text(g, 'BALL MUST HIT THE FLOOR', cx, y + 40, 12, '#ffd84f', 'center', 900);
  } else text(g, 'FREE PLAY', w / 2, 26, 18, '#8fe3ff');
  // feed
  const now = performance.now();
  feed = feed.filter((f) => f.until > now);
  feed.forEach((f, i) => text(g, f.text, w - 20, 80 + i * 24, 15, TEAM_CSS[f.team], 'right', 800));
  // countdown, banners and messages
  if (game.state === 'countdown') { const n = Math.ceil(game.stateT); text(g, String(n), w / 2, h * 0.38, 110, '#fff'); }
  else if (game.state === 'play' && game.time < 0.9 && !game.freeplay && game.ball.vel.lengthSq() === 0) text(g, 'GO!', w / 2, h * 0.38, 96, '#ffd84f');
  if (banner && banner.until > now) {
    const k = Math.min(1, (2800 - (banner.until - now)) / 250);
    text(g, banner.title, w / 2, h * 0.3, 90 * (0.7 + 0.3 * k), banner.team >= 0 ? TEAM_CSS[banner.team] : '#ffd84f');
    if (banner.sub) text(g, banner.sub, w / 2, h * 0.3 + 64, 24, '#fff');
    if (banner.extra) text(g, banner.extra, w / 2, h * 0.3 + 96, 18, '#cfd8ee', 'center', 800);
  }
  if (flashMsg && flashMsg.until > now) text(g, flashMsg.t, w / 2, h - 34, 16, '#fff', 'center', 800);
  if (game.freeplay) text(g, 'R reset · T toss · B unlimited boost · C ball cam · Esc menu', w / 2, 52, 12, '#9fb0d0', 'center', 700);
  g.restore();
}

/* ================= frame loop ================= */
const _m = new THREE.Vector3();
/* ---------- goal replays: the last few seconds are recorded every frame, then played back after a goal ---------- */
const REC = [], REC_KEEP = 7000;
let replay = null;
function recordFrame(now) {
  if (replay && now >= replay.start) return; // don't record the replay itself
  const f = { t: now, b: [...ballMesh.position.toArray(), ...ballMesh.quaternion.toArray()], c: carViews.map((v) => [...v.car.pos.toArray(), ...v.car.q.toArray(), v.car.boosting ? 1 : 0, v.car.demoT <= 0 ? 1 : 0]) };
  REC.push(f); while (REC.length && now - REC[0].t > REC_KEEP) REC.shift();
}
function startReplay(goalT, who) { replay = { goalT, start: goalT + 2700, from: goalT - 4100, dur: 5200, skip: false, who, cam: null }; }
const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _pa = new THREE.Vector3(), _pb = new THREE.Vector3();
function replayActive(now) { return replay && !replay.skip && now >= replay.start && now < replay.start + replay.dur && REC.length > 2; }
function applyReplay(now) {
  const e = now - replay.start, rec = replay.from + (e < 3000 ? e : 3000 + (e - 3000) * 0.5); // normal speed, then slow motion into the goal
  let k = REC.findIndex((f) => f.t >= rec); if (k < 0) k = REC.length - 1; if (k < 1) k = 1;
  const A = REC[k - 1], B = REC[k], u = Math.max(0, Math.min(1, (rec - A.t) / Math.max(1, B.t - A.t)));
  ballMesh.visible = true;
  ballMesh.position.copy(_pa.fromArray(A.b, 0).lerp(_pb.fromArray(B.b, 0), u));
  ballMesh.quaternion.copy(_qa.fromArray(A.b, 3).slerp(_qb.fromArray(B.b, 3), u));
  carViews.forEach((v, i) => {
    const a = A.c[i], b = B.c[i]; if (!a || !b) return;
    v.outer.visible = !!b[8]; v.tag.visible = false;
    v.outer.position.copy(_pa.fromArray(a, 0).lerp(_pb.fromArray(b, 0), u));
    v.outer.quaternion.copy(_qa.fromArray(a, 3).slerp(_qb.fromArray(b, 3), u));
    if (v.flame) v.flame.visible = !!b[7];
  });
  // the camera sits on the pitch side of the ball (never behind the goal or outside the glass) and swings slowly round it
  const bp = ballMesh.position, base = Math.atan2(-bp.x, -bp.z * 1.15), ang = base + Math.sin(e / 2200) * 0.55;
  const want = _pa.set(bp.x + Math.sin(ang) * 11, Math.max(2.4, bp.y + 3.4), bp.z + Math.cos(ang) * 11);
  // keep it inside the arena: push it off the walls, floor curve and ceiling
  for (let i = 0; i < 3; i++) { const d = arenaSD(want, _pb); if (d < 2.2) want.addScaledVector(_pb, 2.2 - d); }
  if (!replay.cam) replay.cam = want.clone(); else replay.cam.lerp(want, 0.12);
  for (const v of views) { if (!v.car) continue; const cam = v.cam; cam.up.set(0, 1, 0); cam.position.copy(replay.cam); cam.lookAt(bp); }
}
addEventListener('keydown', (e) => {
  if (!replay || !replayActive(performance.now())) return;
  if (e.code === 'Space' || e.code === 'Enter' || e.code === 'KeyR') { replay.skip = true; if (game && NET.role !== 'guest') game.stateT = Math.min(game.stateT, 1.4); }
});
addEventListener('keydown', (e) => { // H shows or hides the hitboxes
  if (e.code !== 'KeyH' || e.repeat || /INPUT|TEXTAREA/.test((document.activeElement || {}).tagName || '')) return;
  settings.hitboxes = !settings.hitboxes; persist(); const cb = document.getElementById('hitboxes'); if (cb) cb.checked = settings.hitboxes;
});
function syncScene(dt) {
  const b = game.ball, t = performance.now() / 1000;
  ballMesh.visible = !b.exploded; ballShadow.visible = false; // the real shadow from the overhead light takes its place
  ballMesh.position.copy(b.pos); ballLight.position.copy(b.pos);
  const w = b.ang.length(); if (w > 1e-4) ballMesh.rotateOnWorldAxis(_m.copy(b.ang).divideScalar(w), w * dt);
  ballShadow.position.set(b.pos.x, 0.02, b.pos.z); const sh = Math.max(0.35, 1 - b.pos.y / 18); ballShadow.scale.setScalar(sh); ballShadow.material.opacity = 0.55 * sh;
  for (const v of carViews) {
    const c = v.car, alive = c.demoT <= 0;
    v.outer.visible = alive; v.shadow.visible = false; v.tag.visible = alive && !(humans.length === 1 && c === humans[0]);
    if (!alive) continue;
    v.outer.position.copy(c.pos); v.outer.quaternion.copy(c.q);
    if (v.hbox) { v.hbox.visible = !!settings.hitboxes; if (settings.hitboxes) v.wheelRings.forEach((r, i) => { const on = !c.wheelOn || c.wheelOn[i]; r.material.opacity = on ? 0.95 : 0.3; r.children[0].material.opacity = on ? 0.8 : 0.15; }); }
    v.shadow.position.set(c.pos.x, 0.02, c.pos.z); const s2 = Math.max(0.3, 1 - c.pos.y / 12); v.shadow.material.opacity = 0.4 * s2;
    _m.set(0, 0, 1).applyQuaternion(c.q); v.shadow.rotation.z = Math.atan2(_m.x, _m.z);
    v.tag.position.set(c.pos.x, c.pos.y + 2.0, c.pos.z);
    if (v.flame) { v.flame.visible = c.boosting; v.flame.scale.setScalar(0.8 + Math.random() * 0.4); if (v.model.userData.prism) v.flame.material.color.setHSL((t * 0.6) % 1, 1, 0.6); }
    if (c.boosting) {
      _m.set(0, 0, -0.9).applyQuaternion(c.q).add(c.pos);
      const back = new THREE.Vector3(0, 0, -1).applyQuaternion(c.q);
      const bs = BOOSTS.find((b) => b.id === (c.look && c.look.boost));
      boostTrail(bs && bs.trail, _m, back, c.vel, bs && bs.color != null ? bs.color : c.team ? 0xffa64d : 0x7fd0ff, t);
    }
    if (c.supersonic) for (const side of [-0.38, 0.38]) { _m.set(side, -0.18, -0.72).applyQuaternion(c.q).add(c.pos); emit(_m.x, _m.y, _m.z, 0, 0, 0, 0xffffff, 0.22, 0.25, 0, 0); }
  }
  for (const pv of padViews) {
    const on = pv.p.t <= 0;
    pv.orb.visible = on; pv.baseMat.emissiveIntensity = on ? 0.9 + Math.sin(t * 4 + pv.p.x) * 0.25 : 0.08;
    if (on) { pv.orb.position.y = (pv.p.big ? 1.3 : 0.5) + Math.sin(t * 2 + pv.p.z) * 0.12; pv.orb.rotation.y += dt * 1.5; }
  }
  updateShockwaves(dt);
}
// bloom: bright lights, LED trims, boost and goal explosions glow. One full-screen view only (split screen and the
// software renderer draw straight to the screen).
let composer = null, renderPass = null, bloomPass = null;
if (!renderer.software) {
  composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 0 }));
  renderPass = new RenderPass(scene, views[0].cam); composer.addPass(renderPass);
  bloomPass = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.34, 0.5, 1.0); composer.addPass(bloomPass);
  composer.addPass(new OutputPass());
}
const bloomOn = () => composer && (!window.ArcQuality || window.ArcQuality.q >= 1);
function present(cam, w, h) {
  if (bloomOn()) { renderer.setViewport(0, 0, w, h); renderer.setScissor(0, 0, w, h); renderer.setScissorTest(false); renderPass.camera = cam; composer.render(); renderer.setScissorTest(true); }
  else { renderer.setViewport(0, 0, w, h); renderer.setScissor(0, 0, w, h); renderer.render(scene, cam); }
}
function resize() {
  const w = innerWidth, h = innerHeight, dpr = renderer.getPixelRatio();
  renderer.setSize(w, h, false); hud.width = w * dpr; hud.height = h * dpr;
  if (composer) { composer.setPixelRatio(dpr); composer.setSize(w, h); }
}
addEventListener('resize', resize); resize();
let last = performance.now(), acc = 0;
const STEP = 1 / 120;
function frame(now) {
  { const adt = Math.min(0.05, (now - (frame.lt || now)) / 1000), at = now / 1000; frame.lt = now; for (const f of arenaTick) f(adt, at); }
  { const pf = $('profile'), hid = $('menu').hidden; if (pf.hidden !== hid) pf.hidden = hid; }
  weather104(now,running&&!paused);
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const w = innerWidth, h = innerHeight;
  if (game && running && (!paused || NET.role !== 'off')) { // online matches don't stop for one player's pause menu
    if (NET.role === 'guest') guestTick(dt);
    else {
      acc += dt; const inputs = readInputs(); const evs = [];
      if (NET.role === 'host') for (const [id, inp] of NET.inputs) if (!(id in inputs)) inputs[id] = inp;
      while (acc >= STEP) { step(game, STEP, inputs); evs.push(...game.events); acc -= STEP; }
      handleEvents(evs);
      if (NET.role === 'host') hostTick(dt, evs);
    }
  }
  tickFx(dt); updateParticles(dt);
  updateEngines();
  if (!game) { // menu backdrop: slow orbit of the arena, or the garage car on a turntable
    const a = now / 9000; const cam = views[0].cam;
    if (previewCar && menuTab === 'garage' && !$('menu').hidden) {
      previewCar.rotation.y = now / 2600;
      const pm = previewCar.userData.model; if (pm.userData.flame) { pm.userData.flame.scale.setScalar(0.85 + Math.random() * 0.3); if (pm.userData.prism) pm.userData.flame.material.color.setHSL((now / 1600) % 1, 1, 0.6); }
      // the chosen boost trail streams out behind the spinning car, and explosion previews play out
      if (pm.userData.flame) { pm.userData.flame.getWorldPosition(_m); const back = _gb.set(0, 0, -1).applyQuaternion(previewCar.quaternion); const bs = BOOSTS.find((b) => b.id === (settings.garage[garageSlot] || {}).boost); boostTrail(bs && bs.trail, _m, back, _gz.set(0, 0, 0), bs && bs.color != null ? bs.color : garageSlot ? 0xffa64d : 0x7fd0ff, now / 1000); }
      tickFx(dt); updateParticles(dt); updateShockwaves(dt);
      const wide = w > 900, lx = wide ? -1.25 : 0; // the garage panel sits on the left on wide screens
      cam.position.set(lx, 1.7, -26 + 6.4); cam.lookAt(lx, 0.5, -26); cam.aspect = w / h; cam.fov = 40; cam.updateProjectionMatrix();
    } else { cam.position.set(Math.sin(a) * 60, 26, Math.cos(a) * 70); cam.lookAt(0, 2, 0); cam.aspect = w / h; cam.fov = 55; cam.updateProjectionMatrix(); }
    present(cam, w, h);
    hctx.clearRect(0, 0, hud.width, hud.height); return;
  }
  syncScene(dt);
  recordFrame(now);
  const split = humans.length === 2;
  views.forEach((v, i) => {
    if (!v.car) return;
    v.rect = split ? [0, i === 0 ? 0 : h / 2, w, h / 2] : [0, 0, w, h];
    updateCamera(v, dt);
    if (replayActive(now)) applyReplay(now);
    const [x, y, vw, vh] = v.rect;
    if (!split) { present(v.cam, w, h); return; }
    renderer.setViewport(x, h - y - vh, vw, vh); renderer.setScissor(x, h - y - vh, vw, vh);
    renderer.render(scene, v.cam);
  });
  drawHUD();
  if (replayActive(now)) { // replay badge
    const g = hctx, sc = hud.width / innerWidth; g.save(); g.scale(sc, sc);
    g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(20, 20, replay.who ? 190 + replay.who.length * 9 + 60 : 150, 40); g.fillStyle = '#ff3b3b'; g.beginPath(); g.arc(42, 40, 7, 0, 7); g.fill();
    text(g, 'REPLAY', 104, 41, 18, '#fff', 'center', 900); if (replay.who) text(g, 'Goal by ' + replay.who, 186, 41, 15, '#fff', 'left', 800); text(g, 'Space to skip', innerWidth / 2, innerHeight - 30, 14, 'rgba(255,255,255,0.75)', 'center', 700);
    g.restore();
  }
}
requestAnimationFrame(frame);

/* ================= garage: what you drive and how it looks ================= */
// all names here are Nitro Pitch's own; some items are unlocked by season quests
const PAINTS = [
  { id: null, name: 'Team colour' }, { id: '#c81d25', name: 'Crimson' }, { id: '#ff7a00', name: 'Sunburst' }, { id: '#f4d300', name: 'Lemon' },
  { id: '#5bd12a', name: 'Lime' }, { id: '#00a86b', name: 'Jade' }, { id: '#36b3ff', name: 'Sky' }, { id: '#1d4ed8', name: 'Cobalt' },
  { id: '#7b3fe4', name: 'Violet' }, { id: '#ff4fa3', name: 'Bubblegum' }, { id: '#f2f4f7', name: 'Snow' }, { id: '#5a616b', name: 'Slate' }, { id: '#141619', name: 'Onyx' },
];
const FINISHES = [{ id: 'gloss', name: 'Gloss' }, { id: 'matte', name: 'Matte' }, { id: 'metal', name: 'Metallic' }, { id: 'pearl', name: 'Pearl' }, { id: 'mirror', name: 'Mirror' }];
const WHEELS = [
  { id: null, name: 'Stock' }, { id: '#15171a', name: 'Blackout', sw: '#15171a' }, { id: '#c9ced6', name: 'Silver', sw: '#c9ced6' }, { id: '#f4f6f8', name: 'White', sw: '#f4f6f8' },
  { id: 'paint', name: 'Body colour', sw: 'paint' }, { id: 'neon', name: 'Neon', sw: '#2bff88' }, { id: 'gilded', name: 'Gilded', sw: '#ffc94a' },
];
const BOOSTS = [
  { id: null, name: 'Team', color: null }, { id: 'fire', name: 'Fire', color: 0xff5a1f }, { id: 'ice', name: 'Ice', color: 0x9fe8ff }, { id: 'toxic', name: 'Toxic', color: 0x7dff3a },
  { id: 'gold', name: 'Gold', color: 0xffd34d }, { id: 'ghost', name: 'Ghost', color: 0xffffff }, { id: 'plasma', name: 'Plasma', color: 0xb44dff }, { id: 'prism', name: 'Prism', color: 0xff4fa3, trail: 'prism' },
  { id: 'sparkle', name: 'Stardust', color: 0xffe27a, trail: 'sparkle' }, { id: 'bubbles', name: 'Bubbles', color: 0x9fe8ff, trail: 'bubbles' }, { id: 'comet', name: 'Comet', color: 0xcfeaff, trail: 'comet' },
  { id: 'embers', name: 'Embers', color: 0xff8a2a, trail: 'embers' }, { id: 'lightning', name: 'Storm', color: 0x8fd4ff, trail: 'lightning' }, { id: 'smoke', name: 'Smokescreen', color: 0x9aa3ad, trail: 'smoke' },
];
const EXPLOSIONS = [
  { id: 'classic', name: 'Classic', sw: '#ffb04a' }, { id: 'confetti', name: 'Confetti', sw: '#ff4fa3' }, { id: 'fountain', name: 'Geyser', sw: '#5fd2ff' }, { id: 'firework', name: 'Fireworks', sw: '#ff3b5c' },
  { id: 'supernova', name: 'Supernova', sw: '#fff3c4' }, { id: 'pixel', name: 'Pixel Pop', sw: '#5bd12a' }, { id: 'thunder', name: 'Thunderclap', sw: '#9fd8ff' }, { id: 'blackhole', name: 'Event Horizon', sw: '#8a3dff' },
];
const TOPPERS = [{ id: 'none', name: 'None' }, { id: 'party', name: 'Party Hat' }, { id: 'cap', name: 'Cap' }, { id: 'crown', name: 'Crown' }, { id: 'antenna', name: 'Antenna Flag' }, { id: 'halo', name: 'Halo' }, { id: 'fin', name: 'Shark Fin' }];
const SLOT_LIST = { finish: FINISHES, wheels: WHEELS, boost: BOOSTS, topper: TOPPERS, explosion: EXPLOSIONS };
const locked = (slot, id) => Quests.rewardSources(slot, id).length > 0 && !Quests.isUnlocked(slot, id);
// only known, unlocked values survive (a look can arrive from another player online)
function cleanLook(l) {
  if (!l || typeof l !== 'object') return null;
  const out = {};
  if (typeof l.paint === 'string' && PAINTS.some((p) => p.id === l.paint)) out.paint = l.paint;
  for (const [slot, list] of Object.entries(SLOT_LIST)) if (l[slot] != null && list.some((x) => x.id === l[slot])) out[slot] = l[slot];
  return out;
}

/* ---------- quests: count this match's stats for the local player, then record them at the end ---------- */
let qm = null;
function resetQuestMatch() { qm = { goals: 0, assists: 0, saves: 0, demos: 0, aerialGoals: 0, fastGoals: 0, touches: 0, bigPads: 0, flips: 0, airTouch: new Map(), done: false }; }
function questEvent(e) {
  if (!qm || !game || game.freeplay) return;
  const you = humans[0]; if (!you) return;
  if (e.type === 'hit') { qm.airTouch.set(e.car, !e.car.onGround && game.ball.pos.y > 2.4); if (e.car === you) qm.touches++; }
  else if (e.type === 'dodge' && e.car === you) qm.flips++;
  else if (e.type === 'pad' && e.big && e.car === you) qm.bigPads++;
  else if (e.type === 'demo' && e.by === you) qm.demos++;
  else if (e.type === 'save' && e.car === you) qm.saves++;
  else if (e.type === 'goal') {
    if (e.scorer === you && e.team === you.team) { qm.goals++; if (e.speed * 3.6 >= 100) qm.fastGoals++; if (qm.airTouch.get(you)) qm.aerialGoals++; }
    if (e.assist === you) qm.assists++;
  }
  else if (e.type === 'end') finishQuestMatch();
}
let lastQuestResults = [];
function finishQuestMatch() {
  if (!qm || qm.done || !game || game.freeplay) return; qm.done = true;
  const you = humans[0]; if (!you) return;
  const won = game.winner === you.team && humans.length === 1;
  const add = {
    matches: 1, wins: won ? 1 : 0, goals: qm.goals, assists: qm.assists, saves: qm.saves, demos: qm.demos, aerialGoals: qm.aerialGoals, fastGoals: qm.fastGoals,
    touches: qm.touches, bigPads: qm.bigPads, flips: qm.flips, hatTricks: qm.goals >= 3 ? 1 : 0, mvps: game.mvp === you ? 1 : 0,
    cleanSheets: won && game.score[1 - you.team] === 0 ? 1 : 0, overtimeWins: won && game.overtime ? 1 : 0, teamWins: won && game.cars.length > 2 ? 1 : 0,
  };
  lastQuestResults = Quests.record(add);
}

/* ---------- garage preview: the car on a turntable in the middle of the pitch ---------- */
let garageSlot = 0, previewCar = null, previewKey = '';
const _gb = new THREE.Vector3(), _gz = new THREE.Vector3();
function previewLook() { return { style: settings.styles[garageSlot], look: cleanLook(settings.garage[garageSlot]) || {} }; }
function refreshPreview() {
  const { style, look } = previewLook(), key = JSON.stringify([style, look, garageSlot]);
  if (key === previewKey && previewCar) return; previewKey = key;
  if (previewCar) scene.remove(previewCar);
  const team = garageSlot, boost = BOOSTS.find((b) => b.id === look.boost);
  const model = buildCar(TINT[team], boost && boost.color != null ? boost.color : FLAME[team], style, look);
  const box = bodyBox(model), len = box.max.z - box.min.z, k = (CAR_LENGTHS[style] || 2.18) / len;
  model.scale.setScalar(k); model.position.set(0, -box.min.y * k + 0.06, -((box.max.z + box.min.z) / 2) * k);
  previewCar = new THREE.Group(); previewCar.add(model); previewCar.userData.model = model; previewCar.position.set(0, 0, -26); // clear of the ball at centre spot
  if (model.userData.flame) { model.userData.flame.visible = true; if (boost && boost.id === 'prism') model.userData.prism = true; }
  applyEnv(model); shadeTree(model); model.traverse((o) => { if (o.isMesh && o !== model.userData.flame && !o.material.transparent) o.castShadow = true; });
  scene.add(previewCar);
}
// play the chosen goal explosion just behind the garage car
function previewGoal() { const L = settings.garage[garageSlot] || {}; goalExplosion(L.explosion || 'classic', new THREE.Vector3(0, 2.2, -31), garageSlot); }
function hidePreview() { if (previewCar) { scene.remove(previewCar); previewCar = null; previewKey = ''; } }

/* ---------- menu tabs: Play, Garage, Quests ---------- */
let menuTab = 'play';
function renderProfile() {
  const lv = Quests.level(); $('pfLv').textContent = lv.level; $('pfName').textContent = (settings.netName || 'Player').slice(0, 14);
  $('pfXp').textContent = `Level ${lv.level} · ${lv.into} / ${lv.per} XP`; $('pfBar').style.width = Math.round((lv.into / lv.per) * 100) + '%';
}
function renderMaps() {
  const el = $('mapChips'); if (!el) return;
  const cur = settings.map || 'rotate';
  el.innerHTML = `<button class="chip${cur === 'rotate' ? ' on' : ''}" data-map="rotate">⟳ Rotate</button>` + MAP_ORDER.map((id) => `<button class="chip${cur === id ? ' on' : ''}" data-map="${id}">${esc(mapName(id))}</button>`).join('');
  $('mapNext').textContent = `Next match: ${mapName(nextMap(true))}`;
  el.querySelectorAll('[data-map]').forEach((b) => (b.onclick = () => { settings.map = b.dataset.map; persist(); renderMaps(); if (settings.map !== 'rotate') setMap(settings.map); }));
}
function setTab(t) {
  renderProfile(); renderMaps();
  menuTab = t;
  document.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
  for (const id of ['play', 'garage', 'quests']) $('tab-' + id).hidden = id !== t;
  $('menu').classList.toggle('garage-open', t === 'garage');
  if (t === 'garage') { renderGarage(); refreshPreview(); } else hidePreview();
  if (t === 'quests') renderQuests();
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function renderGarage() {
  const L = settings.garage[garageSlot] || (settings.garage[garageSlot] = {});
  const lockNote = (slot, id) => { const src = Quests.rewardSources(slot, id); return src.length ? `Locked. Earn it by ${src.join(' or ')}` : ''; };
  const chips = (slot, list, swatch) => list.map((x) => {
    const lk = x.id != null && x.id !== 'none' && locked(slot, x.id), on = (L[slot] ?? null) === x.id || (slot === 'topper' && !L.topper && x.id === 'none') || (slot === 'finish' && !L.finish && x.id === 'gloss') || (slot === 'explosion' && !L.explosion && x.id === 'classic');
    const sw = swatch ? `<i style="background:${x.sw === 'paint' ? 'linear-gradient(135deg,#888,#eee)' : x.sw || (x.color != null ? '#' + x.color.toString(16).padStart(6, '0') : x.id || TEAM_CSS[garageSlot])}"></i>` : '';
    return `<button class="chip${on ? ' on' : ''}${lk ? ' locked' : ''}" data-slot="${slot}" data-id="${x.id ?? ''}" title="${esc(lk ? lockNote(slot, x.id) : x.name)}" ${lk ? 'disabled' : ''}>${sw}${esc(x.name)}${lk ? ' 🔒' : ''}</button>`;
  }).join('');
  $('garageBody').innerHTML = `
    <div class="row"><span>Body</span><div class="seg">${CAR_STYLES.map((n, i) => `<button class="${settings.styles[garageSlot] === i ? 'on' : ''}" data-body="${i}">${n}</button>`).join('')}</div></div>
    <div class="row"><span>Paint</span><div class="chips">${PAINTS.map((p) => `<button class="chip sw${(L.paint ?? null) === p.id ? ' on' : ''}" data-slot="paint" data-id="${p.id ?? ''}" title="${p.name}"><i style="background:${p.id || TEAM_CSS[garageSlot]}"></i>${p.name}</button>`).join('')}</div></div>
    <div class="row"><span>Finish</span><div class="chips">${chips('finish', FINISHES)}</div></div>
    <div class="row"><span>Wheels</span><div class="chips">${chips('wheels', WHEELS, true)}</div></div>
    <div class="row"><span>Boost</span><div class="chips">${chips('boost', BOOSTS, true)}</div></div>
    <div class="row"><span>Topper</span><div class="chips">${chips('topper', TOPPERS)}</div></div>
    <div class="row"><span>Goal explosion</span><div class="chips">${chips('explosion', EXPLOSIONS, true)}<button class="chip try" id="tryGoal">▶ Preview</button></div></div>`;
  $('garageBody').querySelectorAll('[data-body]').forEach((b) => (b.onclick = () => { settings.styles[garageSlot] = +b.dataset.body; persist(); renderGarage(); refreshPreview(); }));
  $('garageBody').querySelectorAll('[data-slot]').forEach((b) => (b.onclick = () => {
    const slot = b.dataset.slot, id = b.dataset.id === '' ? null : b.dataset.id;
    if (id == null || (slot === 'topper' && id === 'none') || (slot === 'finish' && id === 'gloss') || (slot === 'explosion' && id === 'classic')) delete L[slot]; else L[slot] = id;
    persist(); renderGarage(); refreshPreview();
    if (slot === 'explosion') previewGoal();
  }));
  $('tryGoal').onclick = previewGoal;
  document.querySelectorAll('[data-gslot]').forEach((b) => b.classList.toggle('on', +b.dataset.gslot === garageSlot));
}
const SLOT_WORD = { finish: 'finish', wheels: 'wheels', boost: 'boost', topper: 'topper', explosion: 'goal explosion' };
const rewardName = (u) => esc(`${((SLOT_LIST[u[0]] || []).find((x) => x.id === u[1]) || {}).name || u[1]} ${SLOT_WORD[u[0]] || u[0]}`);
function renderQuests() {
  const lv = Quests.level(), hrs = (ms) => { const h = Math.floor(ms / 3600000); return h >= 24 ? `${Math.floor(h / 24)}d ${h % 24}h` : `${h}h ${Math.floor(ms / 60000) % 60}m`; };
  const card = (kind, q) => {
    const p = Quests.progress(kind, q), pct = Math.round((p.n / q.n) * 100), what = Quests.STAT_LABEL[q.stat] || q.stat;
    const reward = `${q.xp} XP${q.unlock ? ' · 🎁 ' + rewardName(q.unlock) : ''}`;
    return `<div class="quest${p.done ? ' done' : ''}"><div class="qtop"><b>${esc(q.name)}</b><span>${p.done ? '✔ Complete' : `${p.n} / ${q.n}`}</span></div>
      <div class="qdesc">${esc(what)}: ${q.n}</div><div class="bar"><i style="width:${pct}%"></i></div><div class="qrew">${reward}</div></div>`;
  };
  $('questBody').innerHTML = `
    <div class="lvl"><b>Level ${lv.level}</b><div class="bar big"><i style="width:${Math.round((lv.into / lv.per) * 100)}%"></i></div><span>${lv.into} / ${lv.per} XP</span></div>
    ${lv.next ? `<div class="qrew nextlv">Next level reward (level ${lv.next[0]}): 🎁 ${rewardName(lv.next[1])}</div>` : ''}
    <h3>Daily <small>new in ${hrs(Quests.resetIn('daily'))}</small></h3><div class="qgrid">${Quests.dailyQuests().map((q) => card('daily', q)).join('')}</div>
    <h3>Weekly <small>new in ${hrs(Quests.resetIn('weekly'))}</small></h3><div class="qgrid">${Quests.weeklyQuests().map((q) => card('weekly', q)).join('')}</div>
    <h3>Season <small>unlock garage items</small></h3><div class="qgrid">${Quests.SEASON.map((q) => card('season', q)).join('')}</div>
    <p class="note">Quests count matches against bots and online, not free play. Progress is saved when a match ends. Rewards go straight into the Garage.</p>`;
}
function setupTabs() {
  document.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => setTab(b.dataset.tab)));
  document.querySelectorAll('[data-gslot]').forEach((b) => (b.onclick = () => { garageSlot = +b.dataset.gslot; renderGarage(); refreshPreview(); }));
  setTab('play');
}

/* ================= menu ================= */
function setupMenu() {
  const seg = (sel, get, set) => document.querySelectorAll(sel).forEach((b) => { b.classList.toggle('on', String(get()) === b.dataset.v); b.onclick = () => { set(b.dataset.v); persist(); document.querySelectorAll(sel).forEach((x) => x.classList.toggle('on', x === b)); }; });
  seg('[data-diff]', () => settings.diff, (v) => (settings.diff = +v));
  seg('[data-min]', () => settings.minutes, (v) => (settings.minutes = +v));
  document.querySelectorAll('[data-mode]').forEach((b) => (b.onclick = () => start(b.dataset.mode)));
  const sl = (id, key, f) => { const el = $(id), out = $(id + 'V'); el.value = settings[key]; out.textContent = f(settings[key]); el.oninput = () => { settings[key] = +el.value; out.textContent = f(settings[key]); persist(); }; };
  sl('fov', 'fov', (v) => v + '°'); sl('dist', 'dist', (v) => v.toFixed(2) + '×');
  $('shake').checked = settings.shake; $('shake').onchange = () => { settings.shake = $('shake').checked; persist(); };
  $('ballcam').checked = settings.ballCam; $('ballcam').onchange = () => { settings.ballCam = $('ballcam').checked; persist(); };
  $('hitboxes').checked = !!settings.hitboxes; $('hitboxes').onchange = () => { settings.hitboxes = $('hitboxes').checked; persist(); };
  $('resume').onclick = togglePause;
  $('restart').onclick = () => { if (NET.role === 'off') start(settings.mode); };
  $('quit').onclick = () => { if (NET.role !== 'off') { leaveOnline(); return; } running = false; game = null; humans = []; for (const v of carViews) scene.remove(v.outer, v.shadow, v.tag); carViews = []; $('pause').hidden = true; $('menu').hidden = false; setTab(menuTab); };
  $('again').onclick = () => { if (NET.role === 'host') hostStartMatch(); else if (NET.role === 'off') start(settings.mode); };
  $('toMenu').onclick = () => $('quit').onclick();
}
setupMenu();
setupTabs();
setupOnline();
window.__np = { scene, sun, renderer, arenaSD, Euler: THREE.Euler, get game() { return game; }, get carViews() { return carViews; }, measureStyles: () => [0, 1, 2, 3, 4, 5, 6].map((st) => { const m = buildCar(0x3388ff, 0xffaa00, st, null), b = bodyBox(m), k = (CAR_LENGTHS[st] || 2.18) / (b.max.z - b.min.z); return { st, len: +((b.max.z - b.min.z) * k).toFixed(3), wid: +((b.max.x - b.min.x) * k).toFixed(3), ht: +((b.max.y - b.min.y) * k).toFixed(3) }; }), get NET() { return NET; }, start, step: (n) => { for (let i = 0; i < n; i++) step(game, STEP, readInputs()); }, views };

/* ================= online =================
   One player hosts: their screen runs the match and streams it to everyone else 30 times a second.
   Friends join with a 5-letter code and send their controls to the host. Bots fill any empty seats. */
const NET = { role: 'off', myId: 0, nextId: 1, peers: [], host: null, sig: null, code: '', players: [], inputs: new Map(), snap: null, snapAt: 0, snapN: -1, sendT: 0, inT: 0, joining: false, answered: new Set() };
function mine(c) { return humans.includes(c); }
const netName = () => (settings.netName || '').trim() || 'Player';
const netMsg = (id, t) => { const el = $(id); if (el) el.textContent = t; };
function broadcast(m, fast) { for (const e of NET.peers) e.peer.send(m, fast); }
function leaveOnline() {
  for (const e of NET.peers) { try { e.peer.close(); } catch { /* gone */ } }
  try { if (NET.host) NET.host.close(); } catch { /* gone */ }
  if (NET.sig && NET.sig.close) NET.sig.close();
  location.reload();
}

// ----- lobby -----
function teamCount(t) { return NET.players.filter((p) => p.team === t).length; }
function lobbySize() { return Math.max(settings.netSize, teamCount(0), teamCount(1), 1); }
function renderLobby(players, size) {
  $('lobby').hidden = false;
  for (const t of [0, 1]) {
    const onTeam = players.filter((p) => p.team === t), ul = $('lobbyT' + t);
    ul.innerHTML = '';
    for (const p of onTeam) { const li = document.createElement('li'); li.textContent = p.name + (p.id === NET.myId ? ' (you)' : p.id === 0 ? ' (host)' : ''); ul.appendChild(li); }
    for (let k = onTeam.length; k < size; k++) { const li = document.createElement('li'); li.className = 'bot'; li.textContent = 'bot'; ul.appendChild(li); }
  }
}
function hostLobbyChanged() {
  const size = lobbySize();
  renderLobby(NET.players, size);
  broadcast({ t: 'lobby', players: NET.players, size });
  if (!NET.code) return;
  const n = NET.peers.length;
  netMsg('roomStatus', n ? `${n} friend${n > 1 ? 's' : ''} joined. Start when everyone's in.` : 'Waiting for friends to join...');
}
function addNetPlayer(id, name, style, look) {
  const team = teamCount(0) <= teamCount(1) ? 0 : 1;
  NET.players.push({ id, name: String(name || '').slice(0, 14) || 'Player', style: Math.max(0, Math.min(CAR_STYLES.length - 1, style | 0)), team, look: cleanLook(look) });
}
function switchTeam(id) {
  const p = NET.players.find((q) => q.id === id); if (!p) return;
  const other = 1 - p.team; if (teamCount(other) >= 3) return;
  p.team = other; hostLobbyChanged();
}

// ----- host -----
const clamp1 = (v) => Math.max(-1, Math.min(1, +v || 0));
const cleanInput = (i) => ({ throttle: clamp1(i.throttle), steer: clamp1(i.steer), pitch: clamp1(i.pitch), yaw: clamp1(i.yaw), roll: clamp1(i.roll), jump: !!i.jump, boost: !!i.boost, slide: !!i.slide });
function hostPeer() {
  const peer = new Peer(), entry = { peer, id: NET.nextId++, carId: null };
  peer.onopen = () => { NET.peers.push(entry); peer.send({ t: 'welcome', id: entry.id }); };
  peer.onclose = () => {
    if (!NET.peers.includes(entry)) return;
    NET.peers = NET.peers.filter((e) => e !== entry); NET.players = NET.players.filter((p) => p.id !== entry.id);
    if (entry.carId != null) NET.inputs.delete(entry.carId);
    if (running && game) { const c = game.cars.find((q) => q.pid === entry.id); if (c) { c.human = false; c.pid = null; pushFeed(`${c.name} left - a bot took over`, c.team); } }
    if (!running) hostLobbyChanged();
  };
  peer.onmsg = (m) => {
    if (m.t === 'hello') { if (NET.players.some((p) => p.id === entry.id)) return; if (NET.players.length >= 6 || running) { peer.send({ t: 'full' }); return; } addNetPlayer(entry.id, m.name, m.style, m.look); hostLobbyChanged(); }
    else if (m.t === 'team') { if (!running) switchTeam(entry.id); }
    else if (m.t === 'i' && entry.carId != null && m.i) NET.inputs.set(entry.carId, cleanInput(m.i));
  };
  return peer;
}
async function hostRoom() {
  NET.role = 'host'; NET.myId = 0;
  if (!NET.players.length) addNetPlayer(0, netName(), settings.styles[0], settings.garage[0]);
  $('netStart').hidden = false; $('netWait').hidden = true;
  hostLobbyChanged();
  if (NET.sig) return;
  NET.sig = 'opening';
  for (let tries = 0; tries < 4; tries++) {
    const code = makeCode(), sig = new Signal(roomId(code));
    try { await sig.open(); } catch (e) { sig.close(); if (e.message === 'taken') continue; break; }
    if (NET.role !== 'host') { sig.close(); NET.sig = null; return; } // switched away while it was opening
    NET.sig = sig; NET.code = code; $('roomCode').textContent = code; hostLobbyChanged();
    sig.onmsg = async (m) => {
      if (m.type !== 'OFFER' || !m.payload || !m.payload.ll || NET.answered.has(m.src)) return;
      NET.answered.add(m.src);
      if (NET.players.length >= 6) { sig.to(m.src, 'ANSWER', { ll: 1, full: 1 }); return; }
      if (running) { sig.to(m.src, 'ANSWER', { ll: 1, busy: 1 }); return; }
      netMsg('roomStatus', 'A friend is connecting...');
      try { const peer = hostPeer(); sig.to(m.src, 'ANSWER', { ll: 1, sdp: await peer.answerRaw(m.payload.sdp) }); } catch { netMsg('roomStatus', 'A join attempt failed. Ask them to try again.'); }
    };
    sig.onclose = () => { if (NET.sig === sig) { NET.sig = null; if (!running) netMsg('roomStatus', 'Lost the code server - friends can no longer join. Go back and host again.'); } };
    return;
  }
  NET.sig = null; $('roomCode').textContent = '-----';
  netMsg('roomStatus', "Couldn't reach the code server. Check your internet and try again.");
}
function hostStartMatch() {
  const size = lobbySize(), names = [...BOT_NAMES].sort(() => Math.random() - 0.5), roster = [];
  for (const t of [0, 1]) {
    const ps = NET.players.filter((p) => p.team === t);
    for (let k = 0; k < size; k++) {
      const p = ps[k];
      roster.push(p ? { team: t, name: p.name, human: true, style: p.style, pid: p.id, look: p.look } : { team: t, name: names.pop(), human: false, style: botStyle(), pid: null });
    }
  }
  for (const e of NET.peers) e.carId = roster.findIndex((r) => r.pid === e.id);
  NET.inputs.clear(); NET.sendT = 0;
  const arena = nextMap(); broadcast({ t: 'start', roster, minutes: settings.minutes, diff: settings.diff, map: arena }); setMap(arena);
  startOnline(roster, settings.minutes, settings.diff);
}
const R3 = (v) => Math.round(v * 1000) / 1000, V3 = (v) => [R3(v.x), R3(v.y), R3(v.z)];
function snapshot() {
  const g = game, b = g.ball;
  return { t: 's', n: ++NET.snapN,
    b: [...V3(b.pos), ...V3(b.vel), ...V3(b.ang), b.exploded ? 1 : 0],
    c: g.cars.map((c) => [...V3(c.pos), R3(c.q.x), R3(c.q.y), R3(c.q.z), R3(c.q.w), ...V3(c.vel), ...V3(c.ang), Math.round(c.boost), (c.onGround ? 1 : 0) | (c.boosting ? 2 : 0) | (c.supersonic ? 4 : 0), R3(c.demoT), ...V3(c.normal)]),
    g: [g.score[0], g.score[1], R3(g.clock), g.overtime ? 1 : 0, g.state, R3(g.stateT)],
    p: g.pads.map((pd) => (pd.t > 0 ? 0 : 1)).join('') };
}
const REF = ['car', 'by', 'scorer', 'assist'];
function serEvent(e) {
  const o = { type: e.type };
  for (const [k, v] of Object.entries(e)) {
    if (k === 'type') continue;
    if (REF.includes(k)) o[k] = v ? v.id : null;
    else if (v && v.isVector3) o[k] = V3(v);
    else if (typeof v !== 'object' || v === null) o[k] = v;
  }
  if (e.type === 'end') { o.winner = game.winner; o.mvp = game.mvp ? game.mvp.id : null; o.stats = game.cars.map((c) => c.stats); }
  return o;
}
function hostTick(dt, evs) {
  if (evs.length) broadcast({ t: 'ev', e: evs.map(serEvent) });
  NET.sendT -= dt;
  if (NET.sendT <= 0) { NET.sendT = 1 / 30; broadcast(snapshot(), true); }
}

// ----- guest -----
async function joinRoom() {
  const code = cleanCode($('joinCode').value); $('joinCode').value = code;
  if (code.length !== 5) { netMsg('joinStatus', 'Codes are 5 letters/numbers.'); return; }
  if (NET.joining || NET.host) return;
  NET.joining = true; $('joinBtn').disabled = true;
  let to = 0, heard = false, resend = 0;
  const sig = new Signal('nitropitch-v1-g' + Math.random().toString(36).slice(2, 12));
  const fail = (msg) => {
    clearTimeout(to); clearTimeout(resend); netMsg('joinStatus', msg); NET.joining = false; $('joinBtn').disabled = false; sig.close();
    if (NET.host && !NET.host.opened) { try { NET.host.close(); } catch { /* */ } NET.host = null; NET.role = 'off'; }
  };
  netMsg('joinStatus', 'Finding the game...');
  try { await sig.open(); } catch { fail("Couldn't reach the code server. Check your internet and try again."); return; }
  NET.role = 'guest';
  const peer = new Peer(); NET.host = peer;
  peer.onopen = () => {
    clearTimeout(to); clearTimeout(resend); sig.close(); NET.joining = false;
    netMsg('joinStatus', 'Connected!'); $('netWait').hidden = false; $('tabHost').disabled = true;
    peer.send({ t: 'hello', name: netName(), style: settings.styles[0], look: settings.garage[0] });
  };
  peer.onclose = () => { if (peer.opened) { alert('Lost the connection to the host.'); location.reload(); } else if (NET.joining) fail("Found the game but couldn't connect. Press Join to try again."); };
  peer.onmsg = guestMsg;
  sig.onmsg = async (m) => {
    if (m.type === 'EXPIRE') fail('No game with that code. Check it with the host.');
    else if (m.type === 'ANSWER' && m.payload && m.payload.ll) {
      if (m.payload.full) fail('That game is full.');
      else if (m.payload.busy) fail('That match already started. Join when it ends.');
      else if (!heard) { heard = true; netMsg('joinStatus', 'Found the game! Connecting...'); try { await peer.acceptAnswerRaw(m.payload.sdp); } catch { fail('Could not connect. Try again.'); } }
    }
  };
  let offer; try { offer = await peer.offerRaw(); } catch { fail('Could not connect. Check your internet.'); return; }
  sig.to(roomId(code), 'OFFER', { ll: 1, sdp: offer });
  netMsg('joinStatus', 'Knocking on the game...');
  resend = setTimeout(() => { if (!heard && NET.joining) sig.to(roomId(code), 'OFFER', { ll: 1, sdp: offer }); }, 6000);
  to = setTimeout(() => { if (!peer.opened) fail(heard ? "Found the game but couldn't connect. Press Join to try again." : "The host didn't answer. Check the code, and make sure the host still has the Online screen open."); }, 25000);
}
function guestMsg(m) {
  if (m.t === 'welcome') NET.myId = m.id;
  else if (m.t === 'full') { alert('That game is full.'); location.reload(); }
  else if (m.t === 'lobby') { NET.players = m.players; renderLobby(m.players, m.size); }
  else if (m.t === 'start') { NET.snap = null; NET.snapN = -1; if (m.map) setMap(m.map); startOnline(m.roster, m.minutes, m.diff); }
  else if (m.t === 's') { if (m.n > NET.snapN) { NET.snapN = m.n; NET.snap = m; NET.snapAt = performance.now(); } }
  else if (m.t === 'ev' && game) {
    const byId = (id) => (id == null ? null : game.cars[id] || null);
    const evs = m.e.map((o) => {
      const e = { ...o };
      for (const k of REF) if (k in o) e[k] = byId(o[k]);
      for (const k of Object.keys(o)) if (Array.isArray(o[k]) && o[k].length === 3 && typeof o[k][0] === 'number') e[k] = new THREE.Vector3(...o[k]);
      if (o.type === 'end') { game.state = 'ended'; game.winner = o.winner; game.mvp = byId(o.mvp); o.stats.forEach((st, i) => { if (game.cars[i]) game.cars[i].stats = st; }); }
      return e;
    }).filter((e) => !('car' in e) || e.car); // drop events about a car we don't have
    handleEvents(evs);
  }
}
const _gq = new THREE.Quaternion(), _gv = new THREE.Vector3();
function guestTick(dt) {
  const S = NET.snap;
  if (S && game) {
    // ease everything toward the host's latest picture, nudged forward by how old that picture is
    const age = Math.min(0.12, (performance.now() - NET.snapAt) / 1000), k = 1 - Math.exp(-20 * dt);
    const ease = (vec, x, y, z, vx, vy, vz) => { _gv.set(x + vx * age, y + vy * age, z + vz * age); if (vec.distanceToSquared(_gv) > 16) vec.copy(_gv); else vec.lerp(_gv, k); };
    const b = game.ball, B = S.b;
    ease(b.pos, B[0], B[1], B[2], B[3], B[4], B[5]); b.vel.set(B[3], B[4], B[5]); b.ang.set(B[6], B[7], B[8]); b.exploded = !!B[9];
    S.c.forEach((a, i) => {
      const c = game.cars[i]; if (!c) return;
      const wasDead = c.demoT > 0;
      c.vel.set(a[7], a[8], a[9]); c.ang.set(a[10], a[11], a[12]); c.boost = a[13];
      c.onGround = !!(a[14] & 1); c.boosting = !!(a[14] & 2); c.supersonic = !!(a[14] & 4); c.demoT = a[15]; c.normal.set(a[16], a[17], a[18]);
      if (wasDead && c.demoT <= 0) c.pos.set(a[0], a[1], a[2]); else ease(c.pos, a[0], a[1], a[2], a[7], a[8], a[9]);
      _gq.set(a[3], a[4], a[5], a[6]); if (c.q.angleTo(_gq) > 1.2) c.q.copy(_gq); else c.q.slerp(_gq, k);
    });
    const G = S.g; game.score[0] = G[0]; game.score[1] = G[1]; game.clock = G[2]; game.overtime = !!G[3]; if (game.state !== 'ended') game.state = G[4]; game.stateT = G[5];
    for (let i = 0; i < game.pads.length; i++) game.pads[i].t = S.p[i] === '1' ? 0 : 1;
  }
  // send my controls to the host about 60 times a second
  NET.inT -= dt;
  if (NET.inT <= 0 && NET.host && humans[0]) { NET.inT = 1 / 60; const i = readInputs()[humans[0].id]; if (i) NET.host.send({ t: 'i', i }, true); }
}

// ----- both: start a match from the roster -----
function startOnline(roster, minutes, diff) {
  hidePreview();
  const size = roster.length / 2;
  if (carViews.length) for (const v of carViews) scene.remove(v.outer, v.shadow, v.tag);
  game = createGame({ mode: `${size}v${size}`, difficulty: diff, minutes, roster }); game.replays = settings.replays !== false;
  if (NET.role === 'guest') for (const c of game.cars) c.human = c.pid === NET.myId; // the host's screen drives every other car
  game.cars.forEach((c, i) => { c.look = cleanLook(roster[i] && roster[i].look); });
  humans = game.cars.filter((c) => c.pid === NET.myId);
  views.forEach((v, i) => { v.car = humans[i] || null; v.ready = false; v.ballCam = i === 0 ? settings.ballCam : v.ballCam; });
  rebuildCars(); buildPads(); resetQuestMatch();
  feed = []; banner = null; parts.length = 0; acc = 0;
  $('menu').hidden = true; $('end').hidden = true; $('pause').hidden = true; $('online').hidden = true;
  $('again').textContent = NET.role === 'host' ? 'Rematch' : 'Waiting for the host...'; $('again').disabled = NET.role !== 'host';
  $('toMenu').textContent = 'Leave online game';
  running = true; paused = false; ensureAudio();
}

// ----- menu wiring -----
function stopHosting() {
  if (NET.sig && NET.sig.close) NET.sig.close();
  NET.sig = null; NET.code = ''; NET.role = 'off'; NET.players = [];
  $('lobby').hidden = true; $('netStart').hidden = true; $('roomCode').textContent = '.....';
}
function setupOnline() {
  const tab = (host) => {
    $('tabHost').classList.toggle('on', host); $('tabJoin').classList.toggle('on', !host);
    $('hostBox').hidden = !host; $('joinBox').hidden = host;
    if (host) hostRoom();
    else { if (NET.role === 'host') stopHosting(); setTimeout(() => $('joinCode').focus(), 0); }
  };
  $('onlineBtn').onclick = () => { $('menu').hidden = true; $('online').hidden = false; $('netName').value = settings.netName; tab(true); };
  $('tabHost').onclick = () => { if (NET.role !== 'guest' && !NET.joining) tab(true); };
  $('tabJoin').onclick = () => { if (NET.role === 'host' && NET.peers.length) { netMsg('roomStatus', 'Friends are in your lobby - go Back to stop hosting first.'); return; } tab(false); };
  $('netName').oninput = () => {
    settings.netName = $('netName').value; persist();
    const me = NET.players.find((p) => p.id === NET.myId);
    if (me && NET.role === 'host') { me.name = netName(); hostLobbyChanged(); }
  };
  $('netName').onkeydown = (e) => e.stopPropagation();
  $('roomCopy').onclick = () => { if (NET.code) navigator.clipboard.writeText(NET.code); };
  $('joinBtn').onclick = joinRoom;
  $('joinCode').oninput = (e) => { e.target.value = cleanCode(e.target.value); };
  $('joinCode').onkeydown = (e) => { if (e.key === 'Enter') joinRoom(); e.stopPropagation(); };
  document.querySelectorAll('[data-size]').forEach((b) => {
    b.classList.toggle('on', String(settings.netSize) === b.dataset.v);
    b.onclick = () => { settings.netSize = +b.dataset.v; persist(); document.querySelectorAll('[data-size]').forEach((x) => x.classList.toggle('on', x === b)); if (NET.role === 'host') hostLobbyChanged(); };
  });
  $('switchTeam').onclick = () => { if (NET.role === 'host') switchTeam(0); else if (NET.host) NET.host.send({ t: 'team' }); };
  $('netStart').onclick = () => { if (NET.role === 'host') hostStartMatch(); };
  $('netBack').onclick = () => {
    if (NET.peers.length || NET.host) { leaveOnline(); return; }
    stopHosting(); $('online').hidden = true; $('menu').hidden = false;
  };
}

const weather104=scenic({renderer,scene,sun,resize,game:'pitch',envMap:()=>envTex}); // resize() sizes the composer itself
