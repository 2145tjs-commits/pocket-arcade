// Level 94: Motion. The field Theo and Emery sent, and nothing else: its hills, its grass, and its own houses standing crooked
// all over them, from the first step to the horizon. By day it is quiet. When the sun goes down figures stand on the hilltops,
// and then they come down. The way out is one of the houses (the archive: certain houses lead to other levels): its door
// stands open on light. The town, the castle and the music that used to be here are gone.
import { createHorde } from './horde.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t, TAU = Math.PI * 2;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const h2 = (x, y, s = 0) => { const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };

// the land: the field's own heightmap, 1.3 m a sample, mirrored past its edges so the hills never end, and lowered to 60%
const FLAT_R = 5, HILLS_R = 24; // level ground just where you wake up
export const FIELD = { n: 0, x0: 0, z0: 0, step: 1, data: null, houses: [], S: 0.6 };
export const fieldLoaded = fetch(new URL('./models/level94_field.json', import.meta.url)).then((r) => (r.ok ? r.json() : null)).then((j) => {
  if (!j) return;
  const raw = Uint8Array.from(atob(j.h16), (c) => c.charCodeAt(0)), u16 = new Uint16Array(raw.buffer, 0, j.n * j.n), d = new Float32Array(j.n * j.n);
  for (let k = 0; k < d.length; k++) d[k] = (u16[k] / 65535) * j.hmax * FIELD.S;
  Object.assign(FIELD, { n: j.n, x0: j.x0, z0: j.z0, step: j.step, data: d, houses: j.houses || [] });
}).catch((e) => console.warn('Level 94 field unavailable', e));
const fMir = (g, n) => { const p = 2 * (n - 1); g = ((g % p) + p) % p; return g > n - 1 ? p - g : g; };
function fieldH(x, z) {
  const F = FIELD, n = F.n, D = F.data, gx = fMir((x - F.x0) / F.step, n), gz = fMir((z - F.z0) / F.step, n);
  const i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j, i1 = Math.min(i + 1, n - 1), j1 = Math.min(j + 1, n - 1);
  return (D[j * n + i] * (1 - fx) + D[j * n + i1] * fx) * (1 - fz) + (D[j1 * n + i] * (1 - fx) + D[j1 * n + i1] * fx) * fz;
}
export function hillH(x, z) {
  const r = Math.hypot(x, z), k = sstep(FLAT_R, HILLS_R, r);
  if (k <= 0) return 0;
  if (FIELD.data) return fieldH(x, z) * k;
  const h = 4.2 + 3.2 * Math.sin(x * 0.043 + 1.3) * Math.cos(z * 0.037 - 0.4) + 2.4 * Math.sin(x * 0.021 - z * 0.029 + 2.1) + 1.3 * Math.sin(x * 0.083 + z * 0.061);
  return Math.max(0, h) * k;
}
export const HILL_GLSL = `
uniform sampler2D fieldTex; uniform vec4 fieldP;
float fMir(float g, float n){ float p = 2.0 * (n - 1.0); g = mod(g, p); return g > n - 1.0 ? p - g : g; }
float fAt(int i, int j){ return texelFetch(fieldTex, ivec2(i, j), 0).r; }
float hillH(vec2 p){
  float r = length(p), k = smoothstep(${FLAT_R.toFixed(1)}, ${HILLS_R.toFixed(1)}, r);
  if (k <= 0.0) return 0.0;
  if (fieldP.w > 1.0) { // the field's hills, sampled exactly as hillH() does it in JS
    float n = fieldP.w, gx = fMir((p.x - fieldP.x) / fieldP.z, n), gz = fMir((p.y - fieldP.y) / fieldP.z, n);
    int i = int(floor(gx)), j = int(floor(gz)), N1 = int(n) - 1, i1 = min(i + 1, N1), j1 = min(j + 1, N1);
    float fx = gx - float(i), fz = gz - float(j);
    float hf = mix(mix(fAt(i, j), fAt(i1, j), fx), mix(fAt(i, j1), fAt(i1, j1), fx), fz);
    return hf * k;
  }
  float h = 4.2 + 3.2 * sin(p.x * 0.043 + 1.3) * cos(p.y * 0.037 - 0.4) + 2.4 * sin(p.x * 0.021 - p.y * 0.029 + 2.1) + 1.3 * sin(p.x * 0.083 + p.y * 0.061);
  return max(0.0, h) * k;
}
`;
export function createMotion(G) {
  const { THREE } = G, cs = 6;
  const U = { fieldTex: { value: null }, fieldP: { value: new THREE.Vector4(0, 0, 1, 0) } };
  fieldLoaded.then(() => { const F = FIELD; if (!F.data) return;
    const t = new THREE.DataTexture(F.data, F.n, F.n, THREE.RedFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
    U.fieldTex.value = t; U.fieldP.value.set(F.x0, F.z0, F.step, F.n); });
  const M = { built: false, group: null, C: { x: 0, z: 0 }, round: new Map(), anims: [], night: 0 };

  /* ================= the field ================= */
  let ground = null, terrain = null; const terr = { cx: 1e9, cz: 1e9 };
  function groundMat() {
    if (ground) return ground;
    const t = new THREE.TextureLoader().load(new URL('./textures/l94_grass.jpg', import.meta.url).href); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.repeat.set(90, 90);
    return (ground = new THREE.MeshStandardMaterial({ color: 0xf0fff0, roughness: 1, map: t, normalMap: G.TX.grassN || null })); // the field's grass
  }
  function buildTerrain() {
    const S = 360, N = G.mobile ? 90 : 150, g = new THREE.PlaneGeometry(S, S, N, N); g.rotateX(-Math.PI / 2);
    terrain = new THREE.Mesh(g, groundMat()); terrain.receiveShadow = true; terrain.userData.base = Float32Array.from(g.attributes.position.array); M.group.add(terrain); terr.cx = 1e9;
  }
  function updateTerrain(px, pz) {
    const step = 18, cx = Math.round(px / step) * step, cz = Math.round(pz / step) * step;
    if (cx === terr.cx && cz === terr.cz) return; terr.cx = cx; terr.cz = cz;
    const p = terrain.geometry.attributes.position, b = terrain.userData.base;
    for (let k = 0; k < p.count; k++) { const x = b[k * 3] + cx, z = b[k * 3 + 2] + cz; p.setXYZ(k, x, hillH(x, z) - 0.03, z); }
    p.needsUpdate = true; terrain.geometry.computeVertexNormals(); terrain.geometry.computeBoundingSphere();
  }
  const solid = (o) => { const key = Math.floor(o.x / cs) + ',' + Math.floor(o.z / cs); let a = M.round.get(key); if (!a) M.round.set(key, (a = [])); a.push(o); };
  // hundreds of the field's own house, exactly where the field has them. One instanced mesh per material; each is a round obstacle.
  function buildFieldHouses() {
    const src = G.fieldHouse; if (!src || !FIELD.houses.length) return;
    const keep = FIELD.houses.filter((h, k) => Math.hypot(h[0] - 3, h[1] - 3) > 6 && Math.hypot(h[0] - M.C.x, h[1] - M.C.z) > 9 && (!G.mobile || k % 2 === 0));
    const parts = []; src.updateMatrixWorld(true); src.traverse((o) => { if (o.isMesh) parts.push(o); });
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), g = new THREE.Group();
    for (const part of parts) {
      const c = part.material.color ? part.material.color.clone() : new THREE.Color(0xffffff), dark = c.r + c.g + c.b < 0.1;
      const mat = dark ? new THREE.MeshStandardMaterial({ color: 0x0d0d14, roughness: 0.25 }) : new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 }); // the field's own colours: pale walls, white trim, brick-red roofs
      const geo = part.geometry.clone(); geo.applyMatrix4(part.matrixWorld);
      const im = new THREE.InstancedMesh(geo, mat, keep.length); im.castShadow = !G.mobile; im.receiveShadow = true;
      keep.forEach((h, k) => { p.set(h[0], hillH(h[0], h[1]) + h[2], h[1]); q.set(h[3], h[4], h[5], h[6]); sc.setScalar(h[7]); im.setMatrixAt(k, m4.compose(p, q, sc)); });
      im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); g.add(im);
    }
    M.group.add(g); M.fieldHouses = g;
    for (const h of keep) { solid({ x: h[0], z: h[1], r: 1.75 * h[7] / 1.68, y1: hillH(h[0], h[1]) + h[2] + 4.5 * h[7] / 1.68 }); }
  }
  // the way out: one of the field's houses, standing straight, its door open on warm light and facing where you woke up
  function buildExitHouse() {
    const src = G.fieldHouse, x = M.C.x, z = M.C.z, y = hillH(x, z), face = Math.atan2(-x, -z), g = new THREE.Group(); g.position.set(x, y - 0.25, z); g.rotation.y = face;
    if (src) { const h = src.clone(true); h.scale.setScalar(1.68); h.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; const c = o.material.color, dark = c && c.r + c.g + c.b < 0.1; o.material = dark ? new THREE.MeshStandardMaterial({ color: 0x0d0d14, roughness: 0.25 }) : new THREE.MeshStandardMaterial({ color: c ? c.clone() : 0xffffff, roughness: 0.85 }); } }); g.add(h); }
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 2.05), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.4, 2.1), toneMapped: false })); glow.position.set(0, 1.27, 1.9); g.add(glow);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.3, 0.08), new THREE.MeshStandardMaterial({ color: 0xf4f0e6, roughness: 0.8 })); frame.position.set(0, 1.27, 1.87); g.add(frame);
    const pl = new THREE.PointLight(0xffe8c8, 6, 10, 1.6); pl.position.set(0, 1.6, 2.6); g.add(pl);
    M.group.add(g); M.exitHouse = g;
    solid({ x, z, r: 1.75, y1: y + 5 });
  }
  function setup(exitCell) {
    M.round = new Map(); M.C = { x: (exitCell.i + 0.5) * cs, z: (exitCell.j + 0.5) * cs }; // M.C: the house that leads out
    if (M.group) { G.scene.remove(M.group); M.group.traverse((o) => { o.geometry?.dispose?.(); }); }
    M.group = new THREE.Group(); G.scene.add(M.group);
    buildTerrain(); buildFieldHouses(); buildExitHouse(); updateTerrain(G.player.x, G.player.z);
    ensureAnims(); M.anims = []; M.built = true;
  }
  function hide(on) { if (M.group) M.group.visible = !!on; if (HM) HM.group.visible = !!on; }
  const floor = (x, z) => hillH(x, z);
  function collide(x, z, r, y) {
    const i = Math.floor(x / cs), j = Math.floor(z / cs);
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { const a = M.round.get((i + di) + ',' + (j + dj)); if (!a) continue;
      for (const b of a) { const dx = x - b.x, dz = z - b.z, d = Math.hypot(dx, dz), m = b.r + r; if (d < m && y < b.y1 && d > 1e-4) { x = b.x + dx / d * m; z = b.z + dz / d * m; } } }
    return [x, z];
  }
  // a house between two points hides one from the other
  function clear(ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, seen = new Set(), n = Math.ceil(Math.sqrt(l2) / 3) || 1;
    for (let s = 0; s <= n; s++) { const i = Math.floor((ax + dx * s / n) / cs), j = Math.floor((az + dz * s / n) / cs);
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { const k = (i + di) + ',' + (j + dj); if (seen.has(k)) continue; seen.add(k); const a = M.round.get(k); if (!a) continue;
        for (const b of a) { const t = clamp(((b.x - ax) * dx + (b.z - az) * dz) / l2, 0, 1); if (Math.hypot(ax + dx * t - b.x, az + dz * t - b.z) < b.r * 0.8) return false; } } }
    return true;
  }

  /* ================= the Animations ================= */
  let HM = null; const S = { step: 0, watch: false, wind: null };
  function ensureAnims() { if (HM) return; HM = createHorde(THREE, { max: 12, mobile: G.mobile, designs: ['animation', 'king'] }); G.scene.add(HM.group); }
  function hillSpot(k) { const p = G.player, a = (k / 7) * TAU + 0.4, r = 60 + (k % 3) * 9; let best = null; for (let q = 0; q < 8; q++) { const aa = a + (q - 4) * 0.06, x = p.x + Math.cos(aa) * r, z = p.z + Math.sin(aa) * r, y = hillH(x, z); if (!best || y > best[2]) best = [x, z, y]; } return collide(best[0], best[1], 0.4, best[2]); }
  function updateAnims(n, live) {
    const p = G.player;
    // dusk: they're standing on the hilltops, looking at you
    if (n > 0.35 && !M.anims.length) { for (let k = 0; k < (G.mobile ? 4 : 6); k++) { const [x, z] = hillSpot(k); M.anims.push({ x, z, face: Math.atan2(p.x - x, p.z - z), ph: Math.random() * TAU, state: 'watch', seed: Math.random(), lastSeen: null }); } S.watch = true; }
    if (n < 0.2 && M.anims.length) M.anims = [];
    if (!live || !M.tick) return; // they only move on the frame: twelve times a second
    const step = 1 / 12;
    for (const a of M.anims) {
      if (a.state === 'watch') { if (n > 0.92) a.state = 'hunt'; else continue; }
      const d = Math.hypot(p.x - a.x, p.z - a.z), sees = d < (p.crouch ? 15 : 34) && clear(a.x, a.z, p.x, p.z);
      if (sees) { a.lastSeen = [p.x, p.z]; G.meet && G.meet('animation'); }
      let tx, tz;
      if (sees || (a.lastSeen && Math.hypot(a.lastSeen[0] - a.x, a.lastSeen[1] - a.z) > 1)) [tx, tz] = sees ? [p.x, p.z] : a.lastSeen;
      else { // they can't see you, but they know roughly where you are: each picks a spot near you and walks there
        a.wpT = (a.wpT || 0) - step;
        if (!a.wp || a.wpT <= 0 || Math.hypot(a.wp[0] - a.x, a.wp[1] - a.z) < 1.5) { const r = p.crouch ? 14 + a.seed * 10 : 4 + a.seed * 8, an = Math.random() * TAU; a.wp = [p.x + Math.cos(an) * r, p.z + Math.sin(an) * r]; a.wpT = 6 + Math.random() * 4; }
        a.lastSeen = null; [tx, tz] = a.wp; }
      const dx = tx - a.x, dz = tz - a.z, dl = Math.hypot(dx, dz), sp = (sees ? 3.7 : 2.3) * step;
      if (dl > 0.05) { const m = Math.min(sp, dl); let nx = a.x + dx / dl * m, nz = a.z + dz / dl * m; const [cx, cz] = collide(nx, nz, 0.4, hillH(nx, nz));
        if (cx !== nx || cz !== nz) { const side = a.seed < 0.5 ? 1 : -1; [nx, nz] = collide(cx - dz / dl * m * side, cz + dx / dl * m * side, 0.4, hillH(cx, cz)); if (Math.random() < 0.02) a.lastSeen = null; } // round the side of a house, not into it
        a.x = nx; a.z = nz; a.face = Math.atan2(dx, dz); a.ph += sp * 2.8; if (Math.random() < 0.35) S.step = Math.max(S.step, clamp(1 - d / 30, 0, 1)); }
      if (d < 0.95) { G.die('animation'); break; }
    }
  }
  function drawAnims() {
    if (!HM) return; HM.begin(); const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), Y = new THREE.Vector3(0, 1, 0);
    for (const a of M.anims) { q.setFromAxisAngle(Y, a.face); m.compose(new THREE.Vector3(a.x, hillH(a.x, a.z), a.z), q, s); const w = a.state === 'watch';
      HM.add(0, m, [w ? 0 : a.ph, 0, 0, 0.6], [a.seed, w ? 0 : 0.35, Math.sin(a.seed * 9) * 0.3, 0.4], [1, 1, 1]); }
    HM.end(G.time(), 12);
  }

  /* ================= sound: wind over the grass, and footsteps in it ================= */
  function sound(n, live) {
    const au = G.audio(); if (!au) return; const { AC, master, noiseBuf } = au, now = AC.currentTime;
    if (!S.wind) { const src = AC.createBufferSource(), lo = AC.createBiquadFilter(), hi = AC.createBiquadFilter(), g = AC.createGain(); src.buffer = noiseBuf; src.loop = true; src.playbackRate.value = 0.6; lo.type = 'lowpass'; lo.frequency.value = 300; hi.type = 'highpass'; hi.frequency.value = 70; g.gain.value = 0; src.connect(lo).connect(hi).connect(g).connect(master); src.start(); S.wind = { lo, g }; }
    const t = G.time(), gust = 0.5 + 0.5 * Math.sin(t * 0.37) * Math.sin(t * 0.13 + 1.7); // slow gusts
    S.wind.g.gain.setTargetAtTime(live ? 0.035 + 0.05 * gust : 0, now, live ? 0.6 : 0.1); S.wind.lo.frequency.setTargetAtTime(lerp(210, 460, gust) * (1 - 0.3 * n), now, 0.8);
    if (S.step) { G.rec('grass', { vol: 0.5 * S.step, rate: 0.7 + Math.random() * 0.12 }); S.step = 0; }
    if (S.watch) { S.watch = false; G.rec('whisper', { vol: 0.3, rate: 0.7 }); }
  }

  let tickAcc = 0;
  function update(dt, n, state) {
    if (!M.built) return; const live = state === 'play'; M.night = n;
    tickAcc += dt; M.tick = false; if (tickAcc >= 1 / 12) { tickAcc %= 1 / 12; M.tick = true; }
    updateTerrain(G.player.x, G.player.z); updateAnims(n, live); drawAnims(); sound(n, live);
  }
  function stop() { M.anims = []; if (HM) { HM.begin(); HM.end(0); } const au = G.audio(); if (S.wind && au) S.wind.g.gain.setTargetAtTime(0, au.AC.currentTime, 0.05); }
  function exitPos() { const d = Math.hypot(M.C.x, M.C.z) || 1, x = M.C.x - (M.C.x / d) * 2.05, z = M.C.z - (M.C.z / d) * 2.05; return { x, y: hillH(x, z), z, door: true }; } // just inside the open door
  return { M, U, setup, hide, update, stop, floor, collide, clear, exitPos, GLSL: HILL_GLSL, hillH };
}
