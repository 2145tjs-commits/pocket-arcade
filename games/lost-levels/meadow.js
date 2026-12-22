// Level 94, the look of it: photographed skies, a sun that casts shadows, scanned siding, tiles and ground, and thick grass.
// The grass has no list of blades anywhere: each one is worked out on the graphics card from its number and the tile it
// stands in, so hundreds of thousands cost no memory and stay exactly where they were as you walk.
import * as THREE from './vendor/three.module.js';
import { WEAR } from './wear.js';
import { HILL_GLSL, hillH as fieldHill } from './motion.js';
import { GIU, GI_PARS } from './gi.js';
const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const TAU = Math.PI * 2, V3 = (a) => new THREE.Vector3(...a);
// measured from the photographs: where the sun is, the colour of the horizon, and the light from the whole sky
const SKY = { day: { sun: [0.595, 47.9], hor: [0.647, 0.695, 0.844], sky: [0.521, 0.619, 0.913] }, dusk: { sun: [0.6042, 2.4], hor: [0.86, 0.68, 0.47], sky: [0.438, 0.403, 0.498] }, night: { sun: [0.6243, 30], hor: [0.050, 0.064, 0.090], sky: [0.037, 0.043, 0.055] } };
const url = (f) => new URL('./textures/field/' + f + '.webp', import.meta.url).href, loader = new THREE.TextureLoader();
export const FU = { fT: { value: 0 }, fSun: { value: new THREE.Vector3(0, 1, 0) }, fSunV: { value: new THREE.Vector3(0, 1, 0) }, fSunC: { value: new THREE.Color(1, 1, 1) }, fN: { value: 0 }, fPlayer: { value: new THREE.Vector3() }, fCam: { value: new THREE.Vector3() }, fMix: { value: new THREE.Vector3(1, 0, 0) }, fDay: { value: null }, fDusk: { value: null }, fNight: { value: null }, fHomes: { value: Array.from({ length: 8 }, () => new THREE.Vector4(1e6, 1e6, 1, 0)) } };
const TX = {};
function maps() {
  if (TX.ok) return TX; TX.ok = true;
  const t = (f, srgb, rep = true) => { const x = loader.load(url(f)); if (srgb) x.colorSpace = THREE.SRGBColorSpace; if (rep) { x.wrapS = x.wrapT = THREE.RepeatWrapping; x.anisotropy = 8; } else { x.wrapS = THREE.RepeatWrapping; x.generateMipmaps = false; x.minFilter = THREE.LinearFilter; } return x; };
  for (const k of ['siding', 'tiles', 'ground', 'wallin', 'floorin', 'doorin']) { TX[k] = t(k + '_c', true); TX[k + 'N'] = t(k + '_n', false); }
  FU.fDay.value = t('sky_day', false, false); FU.fDusk.value = t('sky_dusk', false, false); FU.fNight.value = t('sky_night', false, false);
  return TX;
}
export const fieldMaps = maps;
const SKY_GLSL = `
uniform sampler2D fDay, fDusk, fNight; uniform vec3 fMix;
vec3 fSky(vec3 d) { float el = degrees(asin(clamp(d.y, -1.0, 1.0))); vec2 p = vec2(atan(d.z, d.x) / 6.2831853 + 0.5, clamp(1.0 - (90.0 - el) / 97.2, 0.004, 0.996)); vec3 c = vec3(0.0);
  if (fMix.x > 0.001) { vec3 s = textureLod(fDay, p, 0.0).rgb; c += s * s * 8.0 * fMix.x; } if (fMix.y > 0.001) { vec3 s = textureLod(fDusk, p, 0.0).rgb; c += s * s * 8.0 * fMix.y; } if (fMix.z > 0.001) { vec3 s = textureLod(fNight, p, 0.0).rgb; c += s * s * fMix.z; } return c; }`;
// what grows where: x how lush, y how dry. The blades and the ground under them read the same map, so the far hills match the near grass
const GROW = `
uniform sampler2D wearN;
vec2 grow(vec2 p) { vec4 a = textureLod(wearN, p * 0.0061, 0.0), b = textureLod(wearN, p * 0.031 + 0.37, 0.0); return vec2(smoothstep(0.30, 0.72, a.r * 0.6 + b.g * 0.4), smoothstep(0.42, 0.70, a.g * 0.62 + b.r * 0.38)); }
vec3 growCol(vec2 g, float h) { vec3 fresh = mix(vec3(0.062, 0.125, 0.020), vec3(0.120, 0.185, 0.034), h), olive = mix(vec3(0.125, 0.150, 0.040), vec3(0.200, 0.205, 0.066), h), straw = mix(vec3(0.27, 0.215, 0.095), vec3(0.40, 0.33, 0.165), h);
  vec3 c = mix(fresh, olive, clamp(g.y * 1.25, 0.0, 1.0)); return mix(c, straw, step(0.93 - 0.42 * g.y, fract(h * 7.31)) * 0.85); }
`;

// is a point on the ground inside one of the open houses? 1 inside, and how trodden the grass is by the door
const HOMES = `
uniform vec4 fHomes[8];
vec2 inHome(vec2 p) { vec2 o = vec2(0.0); for (int i = 0; i < 8; i++) { vec2 d = p - fHomes[i].xy; vec2 q = vec2(d.x * fHomes[i].z - d.y * fHomes[i].w, d.x * fHomes[i].w + d.y * fHomes[i].z); if (abs(q.x) < 2.12 && abs(q.y) < 2.28) o.x = 1.0; o.y = max(o.y, (1.0 - smoothstep(0.45, 0.95, abs(q.x))) * step(2.2, q.y) * (1.0 - smoothstep(3.0, 4.6, q.y))); } return o; }`;
/* ---------- sky, sun and shadows ---------- */
export function createSky(scene) {
  maps(); const g = new THREE.Group(); g.visible = false; scene.add(g);
  const m = new THREE.ShaderMaterial({ uniforms: { ...FU }, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: SKY_GLSL + 'uniform vec3 fSun, fSunC; varying vec3 vP; void main(){ vec3 d = normalize(vP); vec3 c = fSky(d); float s = max(0.0, dot(d, fSun)); c += fSunC * (smoothstep(0.99985, 0.99996, s) * 14.0 + pow(s, 900.0) * 0.8) * step(0.0, d.y); float sl = max(c.r, max(c.g, c.b)); c *= sl > 1.3 ? (1.3 + (sl - 1.3) * 0.22) / sl : 1.0; gl_FragColor = vec4(min(c, 14.0), 1.0); }' });
  Object.assign(m.uniforms, FU);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 48, 24), m); sky.renderOrder = -10; sky.userData.noShadow = true; sky.frustumCulled = false; g.add(sky);
  const sun = new THREE.DirectionalLight(0xffffff, 3); g.add(sun, sun.target); sun.shadow.camera.near = 10; sun.shadow.camera.far = 220; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.06;
  const fog = new THREE.Color(), sky2 = new THREE.Color(), tmp = new THREE.Vector3(), a0 = (SKY.day.sun[0] - 0.5) * TAU, R = new THREE.Vector3(), Uv = new THREE.Vector3();
  return { group: g, sun, fog, sky: sky2,
    shadows(on, size, reach) { sun.castShadow = on; if (sun.shadow.mapSize.x !== size) { sun.shadow.mapSize.set(size, size); sun.shadow.map?.dispose(); sun.shadow.map = null; } const c = sun.shadow.camera; c.left = c.bottom = -reach; c.right = c.top = reach; c.updateProjectionMatrix(); this.reach = reach; this.size = size; },
    update(n, px, py, pz) { // n: 0 day, 1 night
      const kd = 1 - ss(0.10, 0.42, n), kn = ss(0.55, 0.92, n), ku = Math.max(0, 1 - kd - kn), sum = kd + kn + ku, w = FU.fMix.value.set(kd / sum, ku / sum, kn / sum);
      const mixC = (c, k) => c.setRGB(SKY.day[k][0] * w.x + SKY.dusk[k][0] * w.y + SKY.night[k][0] * w.z, SKY.day[k][1] * w.x + SKY.dusk[k][1] * w.y + SKY.night[k][1] * w.z, SKY.day[k][2] * w.x + SKY.dusk[k][2] * w.y + SKY.night[k][2] * w.z);
      mixC(fog, 'hor'); mixC(sky2, 'sky');
      const el = (n < 0.69 ? lerp(47.9, 5, ss(0, 0.45, n)) : 42) * Math.PI / 180, a = n < 0.69 ? a0 : a0 + 2.2; // after dark the light is the moon, somewhere else
      const d = FU.fSun.value.set(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el));
      const low = ss(0.05, 0.4, n), day = 1 - ss(0.48, 0.68, n), moon = ss(0.70, 0.92, n);
      sun.color.setRGB(lerp(1, 0.55, moon), lerp(lerp(0.94, 0.52, low), 0.68, moon), lerp(lerp(0.82, 0.22, low), 1, moon)); sun.intensity = lerp(4.6, 4.2, low) * day + 0.80 * moon; FU.fSunC.value.copy(sun.color).multiplyScalar(day);
      // the shadow camera follows in whole texels, or the shadows would crawl as you walk
      const step = 2 * (this.reach || 34) / (this.size || 2048); R.set(-d.z, 0, d.x).normalize(); Uv.crossVectors(d, R); tmp.set(px, py, pz); const r = Math.round(tmp.dot(R) / step) * step - tmp.dot(R), u = Math.round(tmp.dot(Uv) / step) * step - tmp.dot(Uv); tmp.addScaledVector(R, r).addScaledVector(Uv, u);
      sun.target.position.copy(tmp).sub(g.position); sun.position.copy(sun.target.position).addScaledVector(d, 110); FU.fN.value = n;
    } };
}

/* ---------- the ground under the grass ---------- */
export function groundMaterial(field, thin) {
  const t = maps(), m = new THREE.MeshStandardMaterial({ map: t.ground, normalMap: t.groundN, roughness: 0.95, normalScale: new THREE.Vector2(1.1, 1.1) });
  m.onBeforeCompile = (sh) => { sh.uniforms.wearN = WEAR.wearN; sh.uniforms.fCam = FU.fCam; sh.uniforms.fHomes = FU.fHomes; Object.assign(sh.uniforms, field);
    sh.vertexShader = 'varying vec3 vFP;\n' + HILL_GLSL + '\n' + sh.vertexShader.replace('#include <beginnormal_vertex>', 'vec2 gw = (modelMatrix * vec4(position, 1.0)).xz; vec3 objectNormal = normalize(vec3(hillH(gw - vec2(1.0, 0.0)) - hillH(gw + vec2(1.0, 0.0)), 2.0, hillH(gw - vec2(0.0, 1.0)) - hillH(gw + vec2(0.0, 1.0))));').replace('#include <begin_vertex>', 'vec3 transformed = vec3(position.x, hillH(gw) - 0.03, position.z);').replace('#include <project_vertex>', '#include <project_vertex>\nvFP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'varying vec3 vFP; uniform vec3 fCam;\n' + GROW + HOMES + '\n' + sh.fragmentShader.replace('#include <map_fragment>', `
      vec2 ih = inHome(vFP.xz); if (ih.x > 0.5) discard; vec2 fg = grow(vFP.xz); float fd = distance(vFP.xz, fCam.xz), fn = texture(wearN, vFP.xz * 0.23).b, fm = texture(wearN, vFP.xz * 0.071).r; vec3 soil = texture(map, vFP.xz * 0.42).rgb * vec3(0.72, 0.74, 0.55);
      vec3 turf = (growCol(vec2(fg.x, fg.y), 0.45) * 0.86 + vec3(0.012, 0.008, 0.0)) * (0.62 + 0.42 * fn + 0.34 * fm) * mix(0.9, 1.12, fg.x); // the grass as a whole, seen from too far off to tell the blades
      diffuseColor.rgb = mix(soil * 0.55, turf, max(smoothstep(5.0, 46.0, fd) * 0.92 + 0.06, ${thin ? '0.72' : '0.0'})); diffuseColor.rgb = mix(diffuseColor.rgb, soil * vec3(0.62, 0.52, 0.42), ih.y * 0.85);`)
      .replace('#include <normal_fragment_maps>', 'vec2 vNormalMapUvF = vFP.xz * 0.42; vec3 fnm = texture(normalMap, vNormalMapUvF).xyz * 2.0 - 1.0; normal = normalize(normal + (viewMatrix * vec4(fnm.x, 0.0, -fnm.y, 0.0)).xyz * (1.0 - smoothstep(4.0, 30.0, fd)));'); };
  m.customProgramCacheKey = () => 'field-ground-1'; return m;
}

/* ---------- the houses: scanned boards under old paint, clay tiles, grimy trim, real glass ---------- */
export function houseMaterial(name, col, open = null) { // which part of the field's house this is
  const O = open ? 1 : 0, t = maps(), lumC = col ? col.r + col.g + col.b : 1, part = lumC < 0.1 ? 3 : /004/.test(name) || (col && col.r > col.g * 2) ? 2 : /003/.test(name) || lumC > 2 ? 1 : 0;
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: part === 3 ? 0.06 : 0.85, side: THREE.DoubleSide, transparent: !!(open && part === 3), depthWrite: !(open && part === 3) }), key = ['siding', 'siding', 'tiles'][part];
  m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, { wearN: WEAR.wearN, fSun: FU.fSun, fN: FU.fN, fCam: FU.fCam, fMix: FU.fMix }); if (part === 3) for (const k of ['fDay', 'fDusk', 'fNight', 'fMix']) sh.uniforms[k] = FU[k]; else { sh.uniforms.hC = { value: t[key] }; sh.uniforms.hN = { value: t[key + 'N'] }; }
    sh.vertexShader = 'varying vec3 vHP, vHN, vHW, vHV; varying float vHR;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vHP = position; vHN = normal;
      #ifdef USE_INSTANCING
      vHW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz; vHR = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
      #else
      vHW = (modelMatrix * vec4(transformed, 1.0)).xyz; vHR = 0.31;
      #endif
      mat3 hM = mat3(modelMatrix);
      #ifdef USE_INSTANCING
      hM = hM * mat3(instanceMatrix);
      #endif
      vHV = transpose(hM) * (vHW - cameraPosition);`);
    let body;
    if (part === 3) body = `
      vec3 hV = normalize(vHW - cameraPosition), hNn = normalize(inverseTransformDirection(normalize(vNormal), viewMatrix)); if (dot(hNn, hV) > 0.0) hNn = -hNn;
      hNn = normalize(hNn + (texture(wearN, vHP.xy * 0.35 + vHR).rgb - 0.5) * 0.035); vec3 hR = reflect(hV, hNn); float hF = 0.05 + 0.95 * pow(1.0 - max(0.0, dot(-hV, hNn)), 5.0), dirt = texture(wearN, vHP.xy * 0.8 + vHR * 3.0).r;
      vec3 seen = hR.y < 0.0 ? vec3(0.05, 0.07, 0.025) * (fMix.x + fMix.y * 0.6 + fMix.z * 0.03) : fSky(hR); diffuseColor.rgb = mix(vec3(0.012, 0.013, 0.014), vec3(0.16, 0.15, 0.12), smoothstep(0.5, 0.75, dirt) * 0.5);
      // look in: follow the eye through the pane into the room behind it, and see which wall, floor or thing it meets
      vec3 rd = normalize(vHV), ro = vHP; float up = step(1.1, vHP.y), y0 = up > 0.5 ? 1.18 : 0.10, y1 = up > 0.5 ? 2.02 : 1.15, lit = step(0.86, vHR) * smoothstep(0.35, 0.8, fN); vec3 bmin = vec3(-0.90, y0, -0.965), bmax = vec3(0.90, y1, 0.96), room = vec3(0.0);
      if (rd.z > 0.02) { vec3 tt = (mix(bmin, bmax, step(0.0, rd)) - ro) / (rd + vec3(1e-5) * sign(rd + 1e-6)); float tm = min(tt.x, min(tt.y, tt.z)); vec3 hp = ro + rd * tm; int ax = tt.x < tt.y && tt.x < tt.z ? 0 : tt.y < tt.z ? 1 : 2; vec2 q = ax == 0 ? hp.zy : ax == 1 ? hp.xz : hp.xy; float w1 = texture(wearN, q * 0.31 + vHR * 7.0).r, w2 = texture(wearN, q * 1.7 + vHR).g;
        vec3 wallc = vHR < 0.3 ? vec3(0.42, 0.38, 0.25) : vHR < 0.55 ? vec3(0.30, 0.36, 0.33) : vHR < 0.8 ? vec3(0.45, 0.36, 0.28) : vec3(0.30, 0.32, 0.38); vec3 k = ax == 1 ? (rd.y < 0.0 ? vec3(0.23, 0.15, 0.085) * (0.75 + 0.5 * step(0.08, fract(q.x * 7.0))) : vec3(0.26, 0.24, 0.20)) : wallc * (0.92 + 0.12 * step(0.5, fract(q.x * 9.0))); k *= 0.65 + 0.7 * w1; k = mix(k, vec3(0.03), smoothstep(0.62, 0.75, w2) * 0.6);
        float seed = floor(vHR * 97.0) + up * 31.0, tp = (0.62 - ro.z) / rd.z; if (tp < tm) { vec3 fp = ro + rd * tp; float sx = fract(seed * 0.377) * 1.0 - 0.75, wd = 0.28 + 0.3 * fract(seed * 0.613), hg = fract(seed * 0.719) < 0.5 ? 0.38 : 0.78; vec2 e = vec2(abs(fp.x - sx - wd * 0.5) - wd * 0.5, fp.y - y0 - hg); if (e.x < 0.0 && e.y < 0.0) { hp = fp; k = vec3(0.16, 0.095, 0.05) * (0.6 + 0.8 * w1) * (hg > 0.5 ? 0.55 + 0.6 * step(0.12, fract((fp.y - y0) * 5.0)) : 1.0); } } // something against the far wall: a dresser, a bookcase
        float dep = hp.z + 0.965, sky = (0.05 + 0.34 / (1.0 + dep * dep * 3.2)) * (0.55 + 0.45 * smoothstep(1.0, 0.1, abs(hp.x))); room = k * (vec3(0.62, 0.72, 0.95) * (fMix.x * 1.1 + fMix.y * 0.45 + fMix.z * 0.015) * sky * 2.0); vec3 lp = vec3(0.35, y0 + 0.42, 0.25) - hp; room += k * vec3(1.0, 0.52, 0.19) * lit * 0.75 / (dot(lp, lp) * 2.2 + 0.18); }
      float veil = clamp(hF * 1.5 + 0.03, 0.0, 1.0), grime = smoothstep(0.5, 0.75, dirt) * 0.35; vec3 hEm = seen * veil + room * (1.0 - veil) * (1.0 - grime); ${O ? 'if (vHP.y < 1.1) { hEm = seen * veil; diffuseColor.a = clamp(veil + grime * 0.6, 0.0, 1.0); hEm /= max(diffuseColor.a, 0.02); hEm = min(hEm, vec3(3.0)); }' : ''} // one house in seven has a lamp burning, and nobody home`;
    else body = `
      ${O && part === 0 ? 'if (vHP.z > 0.96 && abs(vHP.x) < ' + open.DW.toFixed(4) + ' && vHP.y < ' + open.top.toFixed(4) + ') discard;' : ''}
      vec3 hA = abs(vHN), hP = vHP * 1.68; bool hx = hA.x > hA.z; vec3 hT = hx ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0), hB = vec3(0.0, 1.0, 0.0); float hu = hx ? hP.z : hP.x;
      vec2 huv = ${part === 2 ? 'vec2(hu, hP.y / max(0.35, sqrt(max(0.0, 1.0 - vHN.y * vHN.y))))' : 'vec2(hu + vHR * 5.0, hP.y)'} * ${part === 2 ? '0.62' : part === 1 ? '1.9' : '0.52'}; vec2 hw = vec2(hu, hP.y) + vHR * 17.0;
      vec3 sc = texture(hC, huv).rgb, nn = texture(hN, huv).xyz * 2.0 - 1.0; float sl = dot(sc, vec3(0.3, 0.6, 0.1)), a1 = texture(wearN, hw * 0.10).r, a2 = texture(wearN, hw * 0.47).g, a3 = texture(wearN, hw * 1.9).b, st = texture(wearN, vec2(hw.x * 0.55, hw.y * 0.05)).r; float hr = 0.8; float foot = exp(-max(0.0, hP.y - 0.35) * 1.6);
      ${part === 2 ? `vec3 c = sc * mix(vec3(0.95, 0.9, 0.85), vec3(1.15, 0.92, 0.8), vHR); c = mix(c, vec3(dot(c, vec3(0.33))) * vec3(0.95, 0.95, 0.88), 0.25 * a1); float moss = smoothstep(0.54, 0.70, a1 * 0.6 + a2 * 0.4 + 0.12 * (1.0 - sl * 3.0)); c = mix(c, vec3(0.085, 0.105, 0.035) * (0.6 + 0.9 * a3), moss * 0.8); c = mix(c, vec3(0.40, 0.40, 0.35), smoothstep(0.66, 0.78, a3) * smoothstep(0.5, 0.6, a2) * 0.6); hr = 0.86;`
      : `vec3 paint = ${part === 1 ? 'vec3(0.54, 0.525, 0.47)' : 'vHR < 0.30 ? vec3(0.36, 0.385, 0.33) : vHR < 0.55 ? vec3(0.46, 0.42, 0.32) : vHR < 0.78 ? vec3(0.46, 0.455, 0.42) : vec3(0.28, 0.335, 0.345)'};
        float peel = smoothstep(0.605, 0.62, a1 * 0.24 + a2 * 0.32 + a3 * 0.44 + 0.07 * foot + (0.15 - sl) * 0.5 + ${part === 1 ? '-0.02' : '0.0'}); vec3 c = mix(paint * (0.70 + 1.25 * sl) * (0.93 + 0.14 * a3), mix(sc, vec3(sl), 0.6) * vec3(1.5, 1.45, 1.36), peel); hr = mix(0.55, 0.92, peel);
        c *= 1.0 - 0.38 * smoothstep(0.52, 0.68, st) * smoothstep(0.42, 0.6, a1); c = mix(c, vec3(0.10, 0.105, 0.05) * (0.7 + 0.6 * a3), clamp(foot * (0.35 + 0.9 * a2), 0.0, 0.85)); c *= 1.0 - 0.30 * smoothstep(3.0, 3.45, hP.y) * step(hP.y, 3.6);`}
      diffuseColor.rgb = c;`;
    sh.fragmentShader = 'varying vec3 vHP, vHN, vHW, vHV; varying float vHR; uniform float fN; uniform vec3 fSun; uniform sampler2D wearN;' + (part === 3 ? SKY_GLSL : 'uniform sampler2D hC, hN;') + '\n' + sh.fragmentShader.replace('#include <map_fragment>', body)
      .replace('#include <roughnessmap_fragment>', part === 3 ? '#include <roughnessmap_fragment>' : 'float roughnessFactor = hr;')
      .replace('#include <normal_fragment_maps>', part === 3 ? '' : `{ vec3 pdx = dFdx(-vViewPosition), pdy = dFdy(-vViewPosition); vec2 udx = dFdx(huv), udy = dFdy(huv); vec3 q1 = cross(pdy, normal), q0 = cross(normal, pdx), tt = q1 * udx.x + q0 * udy.x, bb = q1 * udx.y + q0 * udy.y; float sc2 = inversesqrt(max(max(dot(tt, tt), dot(bb, bb)), 1e-12)); normal = normalize(normal + (tt * nn.x + bb * nn.y) * sc2 * ${part === 1 ? '0.35' : '0.9'}); }`)
      .replace('#include <emissivemap_fragment>', part === 3 ? 'totalEmissiveRadiance += hEm;' : ''); };
  m.customProgramCacheKey = () => 'field-house-2-' + part + O; m.userData.part = part; return m;
}
export function homeShellMaterial(name, col, open) { // the outside of a house with its door open: a hole in the wall, and in the wall's shadow
  const mat = houseMaterial(name, col, open), part = mat.userData.part; let depth = null;
  if (part === 0) { depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }); depth.onBeforeCompile = (sh) => { sh.vertexShader = 'varying vec3 vHP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvHP = position;'); sh.fragmentShader = 'varying vec3 vHP;\n' + sh.fragmentShader.replace('#include <map_fragment>', `if (vHP.z > 0.96 && abs(vHP.x) < ${open.DW.toFixed(4)} && vHP.y < ${open.top.toFixed(4)}) discard;`); }; depth.customProgramCacheKey = () => 'home-depth-1'; }
  return { mat, depth, glass: part === 3 };
}

/* ---------- grass ---------- */
export function createGrass(scene, { mobile, indoors = false }) { // indoors: Level 0.1, where it has come up through the floor
  const hillH = indoors ? () => 0 : fieldHill;
  const group = new THREE.Group(); group.visible = false; scene.add(group); let bands = [], key = '';
  const blade = (rows) => { const p = [], ix = []; for (let r = 0; r < rows; r++) { const t = r / rows; p.push(-1, t, 0, 1, t, 0); } p.push(0, 1, 0); for (let r = 0; r < rows - 1; r++) { const a = r * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } const a = (rows - 1) * 2; ix.push(a, a + 1, a + 2); const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(p.length), 3)); g.setIndex(ix); return g; };
  function material(b) {
    const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }); b.U = { gA: { value: new THREE.Vector4(b.from, b.to, b.w, b.n) }, gB: { value: new THREE.Vector4(b.tile, b.fadeIn, b.fadeOut, b.h) } };
    m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, FU, b.U, b.field, indoors ? GIU : {}, { wearN: WEAR.wearN });
      sh.vertexShader = 'uniform vec4 gA, gB; uniform float fT; uniform vec3 fPlayer, fCam; varying float vT, vS; varying vec3 vGC, vGW;\n' + (indoors ? 'float hillH(vec2 p) { return 0.0; }\n' : HILL_GLSL) + GROW + HOMES + '\n' + `
        vec2 gh(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }\n` + sh.vertexShader
        .replace('#include <beginnormal_vertex>', `
        vec2 gO = modelMatrix[3].xz; float gi = float(gl_InstanceID); vec2 gc = vec2(mod(gi, gA.w), floor(gi / gA.w)), gs = floor(gO / gB.x + 0.5) * gA.w + gc, r1 = gh(gs + 11.7), r2 = gh(gs * 1.37 + 91.3), r3 = gh(gs * 0.73 + 47.1);
        vec2 b = gO + (gc + r1 * 1.6 - 0.3) / gA.w * gB.x; vec2 gg = grow(b${indoors ? ' * 7.0' : ''});
        // blades grow in tussocks: neighbours lean the same way and share a height
        vec2 tc = b / 0.62, ti = floor(tc), tb = vec2(0.0); float td = 9.0; for (int i = 0; i < 4; i++) { vec2 o = ti + vec2(float(i & 1), float(i >> 1)) - 0.5 + 0.5 * step(0.5, fract(tc)) - 0.5 * step(fract(tc), vec2(0.5)); o = floor(o + 0.25); vec2 q = o + gh(o + 5.1); float dd = distance(q, tc); if (dd < td) { td = dd; tb = q; } }
        vec2 tr = gh(floor(tb * 8.0)); float t = position.y, side = position.x;
        float gd = distance(b, fCam.xz), see = step(gA.x, gd + (r2.x - 0.5) * gB.y) * step(gd + (r2.y - 0.5) * gB.z, gA.y);
        bool stalk = r3.x > 0.965; float H = (0.21 + 0.46 * r1.y) * mix(0.62, 1.5, gg.x) * (0.72 + 0.62 * tr.x) * (1.1 - 0.35 * min(td, 1.0)) * gB.w; if (stalk) H *= 1.75; ${indoors ? 'H *= 0.52 * smoothstep(0.16, 0.62, gg.x) + 0.10;' : ''} vec2 ih = inHome(b); H *= (1.0 - ih.x) * (1.0 - 0.82 * ih.y); H *= see * (1.0 - 0.45 * smoothstep(0.25, 0.0, distance(b, fPlayer.xz)));
        vec2 away = tb * 0.62 - b; float an = tr.y * 6.283 + (r3.y - 0.5) * 3.4; vec2 fdir = normalize(vec2(cos(an), sin(an)) - away * 1.6); float lean = 0.22 + 0.75 * r2.x * r2.x; if (stalk) lean *= 0.45;
        // wind: swells you can watch cross the hill, and a flutter that is each blade's own
        float roll = textureLod(wearN, b * 0.012 - fT * vec2(0.020, 0.012), 0.0).g, gust = smoothstep(0.42, 0.72, roll); vec2 wind = ${indoors ? '0.12 * ' : ''}vec2(0.86, 0.51) * (0.05 + 0.62 * gust) + vec2(0.86, 0.51).yx * sin(fT * (3.1 + 2.0 * r1.x) + r2.y * 6.283 + b.x * 0.9) * (0.035 + 0.09 * gust);
        vec2 pd = b - fPlayer.xz; float pl = length(pd); vec2 bend = fdir * lean + wind + pd / max(pl, 0.001) * (1.0 - smoothstep(0.12, 0.85, pl)) * 1.15; float bl = length(bend); if (bl > 1.35) bend *= 1.35 / bl;
        float wd = gA.z * (0.65 + 0.7 * r3.y) * (stalk ? 0.45 : 1.0) * (1.0 - pow(t, 1.7)) * (0.55 + 0.45 * smoothstep(0.0, 0.25, t)); vec2 sv = vec2(-fdir.y, fdir.x); vec3 toC = normalize(fCam - vec3(b.x, fCam.y - 0.6, b.y)); sv = normalize(sv + vec2(-toC.z, toC.x) * sign(dot(sv, vec2(-toC.z, toC.x)) + 0.001) * 0.45); // never quite edge-on
        vec3 gP = vec3(b.x, hillH(b) - 0.03, b.y); gP.xz += bend * t * t * H + sv * side * wd; gP.y += t * H * (1.0 - 0.32 * dot(bend, bend) * t);
        vec3 tang = normalize(vec3(bend.x * 2.0 * t, 1.0, bend.y * 2.0 * t)), nb = normalize(cross(vec3(sv.x, 0.0, sv.y), tang)); if (dot(nb, toC) < 0.0) nb = -nb;
        vec3 objectNormal = normalize(mix(normalize(nb + vec3(sv.x, 0.0, sv.y) * side * 0.55), vec3(0.0, 1.0, 0.0), 0.48));
        vGW = gP; vT = t; vS = side; vGC = growCol(gg, r2.y) * (0.82 + 0.36 * tr.x); if (stalk) vGC = mix(vec3(0.36, 0.30, 0.15), vec3(0.45, 0.39, 0.23), r1.x) * (0.8 + 0.5 * smoothstep(0.8, 0.9, t));`)
        .replace('#include <begin_vertex>', 'vec3 transformed = gP - modelMatrix[3].xyz;');
      sh.fragmentShader = 'varying float vT, vS; varying vec3 vGC, vGW; uniform vec3 fSunV, fSunC;\n' + (indoors ? GI_PARS : '') + sh.fragmentShader
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
        .replace('#include <color_fragment>', 'float gt = smoothstep(0.0, 0.85, vT); diffuseColor.rgb = vGC * mix(0.30, 1.22, gt) * (1.0 + 0.14 * (1.0 - abs(vS))) + vec3(0.035, 0.028, 0.0) * gt * gt; ')
        .replace('#include <lights_fragment_end>', indoors ? `#include <lights_fragment_end>
        if (giK > 0.0) { vec3 q = giCoord(vGW + vec3(0.0, 0.1, 0.0)); float ed = smoothstep(giCtr.z * 0.8, giCtr.z, max(abs(vGW.x - giCtr.x), abs(vGW.z - giCtr.y))); vec3 e = mix(giLobe(q, 2.0) * 0.65 + (giLobe(q, 0.0) + giLobe(q, 1.0) + giLobe(q, 4.0) + giLobe(q, 5.0)) * 0.0875, giAmb, ed) + giMin; reflectedLight.indirectDiffuse += diffuseColor.rgb * e * giK * 1.9 * mix(0.3, 1.0, gt); }` : `#include <lights_fragment_end>
        { vec3 V = normalize(vViewPosition); float back = pow(max(0.0, dot(-V, fSunV)), 2.0); vec3 lit = reflectedLight.directDiffuse; // the sun shining through a blade, and glancing off it
          reflectedLight.directDiffuse += lit * vec3(1.25, 1.35, 0.55) * (0.22 + 1.9 * back) * gt; float gl = pow(max(0.0, dot(normal, normalize(V + fSunV))), 26.0); reflectedLight.directDiffuse += lit / max(diffuseColor.rgb, vec3(0.02)) * gl * 0.055 * gt; reflectedLight.indirectDiffuse *= mix(0.35, 1.0, gt); }`); };
    m.customProgramCacheKey = () => 'field-grass-4' + (indoors ? 'in' : ''); return m;
  }
  function setup(q, field) { // bands: thick close by, then wider blades set further apart, then tufts to the far slopes
    const k = q + (mobile ? 'm' : ''); if (k === key) return; key = k; for (const b of bands) { for (const m of b.pool) group.remove(m); b.geo.dispose(); b.mat.dispose(); } group.clear();
    const D = mobile ? [0.10, 0.17, 0.28, 0.4, 0.4][q] : [0.3, 0.55, 0.85, 1, 1][q], s = Math.sqrt(D);
    bands = [{ tile: 3, per: 66, rows: 5, from: -9, to: 8.5, fadeIn: 0, fadeOut: 4, w: 0.0075, h: 1 }, { tile: 6, per: 74, rows: 3, from: 7, to: 26, fadeIn: 4, fadeOut: 9, w: 0.016, h: 1.02 }, { tile: 12, per: 66, rows: 2, from: 22, to: mobile ? 48 : 82, fadeIn: 9, fadeOut: 26, w: 0.045, h: 1.08 }];
    if (indoors) { bands[0].to = 6; bands[0].fadeOut = 3; bands[1].from = 5; bands[1].to = 15; bands[1].fadeOut = 6; bands.length = 2; }
    for (const b of bands) { b.n = Math.max(12, Math.round(b.per * s)); b.w /= Math.pow(D, 0.35); b.geo = blade(b.rows); b.geo.instanceCount = b.n * b.n; b.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(b.tile / 2, 0.4, b.tile / 2), b.tile * 0.72 + b.tile * 0.45); b.field = field; b.mat = material(b); b.pool = []; b.cx = 1e9; }
  }
  function place(b, px, pz) {
    const T = b.tile, R = b.to + b.fadeOut / 2, from = Math.max(0, b.from - b.fadeIn / 2), I = Math.ceil(R / T) + 1, ci = Math.floor(px / T), cj = Math.floor(pz / T), m = T * 0.75; let n = 0;
    for (let i = -I; i <= I; i++) for (let j = -I; j <= I; j++) { const x = (ci + i) * T, z = (cj + j) * T, dx = Math.max(x - px, 0, px - x - T), dz = Math.max(z - pz, 0, pz - z - T); if (Math.hypot(dx, dz) > R + m) continue; const fx = Math.max(Math.abs(x - px), Math.abs(x + T - px)), fz = Math.max(Math.abs(z - pz), Math.abs(z + T - pz)); if (Math.hypot(fx, fz) < from - m) continue;
      let o = b.pool[n]; if (!o) { o = new THREE.Mesh(b.geo, b.mat); o.userData.noShadow = true; o.receiveShadow = true; o.matrixAutoUpdate = false; b.pool.push(o); group.add(o); } n++; o.visible = true; o.position.set(x, hillH(x + T / 2, z + T / 2), z); o.updateMatrix(); }
    for (; n < b.pool.length; n++) b.pool[n].visible = false;
  }
  return { group, setup, get blades() { return bands.reduce((s, b) => s + b.pool.filter((o) => o.visible).length * b.n * b.n, 0); }, reset() { for (const b of bands) b.cx = 1e9; },
    update(dt, player, camera) { FU.fT.value += dt; FU.fPlayer.value.set(player.x, 0, player.z); FU.fCam.value.copy(camera.position); FU.fSunV.value.copy(FU.fSun.value).transformDirection(camera.matrixWorldInverse);
      for (const b of bands) { const m = b.tile * 0.5; if (Math.abs(player.x - b.cx) > m || Math.abs(player.z - b.cz) > m) { b.cx = player.x; b.cz = player.z; place(b, player.x, player.z); } } } };
}
