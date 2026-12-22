// The houses of Level 94 you can walk into. Some of the field's houses stand level, a size larger, with a door left open in the
// blank wall: inside is a room with boards, beams and somebody's furniture. Daylight gets in only through the three windows and
// the door, and that is worked out for every point in the room; after dark, a few still have a lamp burning.
import * as THREE from './vendor/three.module.js';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';
import { WEAR } from './wear.js';
import { FU, fieldMaps, homeShellMaterial } from './meadow.js';
export const S = 2.18, HX = 0.926 * S, HZ = 1.0 * S, IX = HX - 0.07, IZ = HZ - 0.07, FLOOR = 0.089 * S + 0.02, CEIL = 1.165 * S, DW = 0.46, DH = 2.06;
const WIN = [[-0.8, -0.36], [-0.215, 0.224], [0.369, 0.808]].map((a) => a.map((v) => v * S)), WY = [0.219 * S, 0.802 * S], h = (x, z, k) => { const v = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453; return v - Math.floor(v); };
// [model, u, v, turn, size, height off the floor, half-width, half-depth of what you bump into]; the room is 3.9 m across, 4.2 m deep, door at +v
const P = Math.PI, ROOMS = [
  { lamp: [-0.75, 0.62, -1.72], put: [['old_bed_frame', -1.42, -0.95, 0, 1, 0, 0.45, 1.0], ['painted_wooden_nightstand', -0.72, -1.78, 0, 0.9, 0, 0.23, 0.23], ['vintage_oil_lamp', -0.75, -1.76, 0.4, 0.55, 0.56], ['painted_wooden_cabinet', 1.6, -0.6, -P / 2, 1, 0, 0.3, 0.6], ['painted_wooden_chair_01', 1.35, 0.75, -2.0, 1, 0, 0.22, 0.22], ['vintage_suitcase', 1.5, 1.62, -0.7, 1.25, 0.44], ['hanging_picture_frame_01', 1.955, -0.6, -P / 2, 0.8, 1.72], ['hanging_picture_frame_01', -1.955, 0.7, P / 2, 0.7, 1.5]] },
  { lamp: [0.1, 0.82, -0.25], put: [['electric_stove', -1.6, -0.75, P / 2, 1, 0, 0.32, 0.27], ['brass_pot_01', -1.62, -0.85, 1, 0.9, 0.86], ['painted_wooden_cabinet', -1.62, 0.55, P / 2, 1, 0, 0.3, 0.6], ['round_wooden_table_01', 0.1, -0.35, 0.3, 0.76, 0, 0.42, 0.42], ['vintage_oil_lamp', 0.1, -0.3, 1.2, 0.55, 0.76], ['painted_wooden_chair_01', 0.95, -0.5, -1.4, 1, 0, 0.22, 0.22], ['painted_wooden_chair_01', -0.35, -1.25, 0.3, 1, 0, 0.22, 0.22], ['painted_wooden_chair_01', 0.9, 0.75, 2.4, 1, 0, 0.22, 0.22], ['side_table_01', 1.62, -1.5, -P / 2, 1, 0, 0.24, 0.28], ['hanging_picture_frame_01', 1.955, 0.3, -P / 2, 0.8, 1.55]] },
  { lamp: [1.55, 0.78, 0.65], put: [['Sofa_01', -1.52, -0.35, P / 2, 1, 0, 0.34, 0.8], ['ArmChair_01', -0.95, 1.3, 2.5, 0.92, 0, 0.36, 0.34], ['side_table_01', 1.6, -0.55, -P / 2, 1.05, 0, 0.24, 0.28], ['Television_01', 1.6, -0.55, -P / 2, 0.95, 0.575], ['wooden_bookshelf_worn', 0.95, -1.76, 0, 0.92, 0, 0.62, 0.26], ['painted_wooden_nightstand', 1.65, 0.65, -P / 2, 0.95, 0, 0.23, 0.23], ['vintage_oil_lamp', 1.6, 0.65, 2, 0.55, 0.59], ['vintage_grandfather_clock_01', -1.7, -1.75, P / 4, 0.98, 0, 0.26, 0.26], ['hanging_picture_frame_01', -1.955, -0.35, P / 2, 1, 1.6]] },
];
export const HOME_LIGHT = `
// how much of the sky a point in the room can see through its three windows and its door, plus what bounces about inside
float homeSky(vec3 p, vec3 n) { float a = 0.0;
  for (int i = 0; i < 4; i++) { vec3 c = i == 3 ? vec3(0.0, 1.2, ${IZ.toFixed(2)}) : vec3(${WIN.map((w) => ((w[0] + w[1]) / 2).toFixed(3)).join(', ').replace(/^(.*), (.*), (.*)$/, 'i == 0 ? $1 : i == 1 ? $2 : $3')}, ${((WY[0] + WY[1]) / 2).toFixed(3)}, ${(-IZ).toFixed(2)}); float A = i == 3 ? 1.9 : 1.2; vec3 d = c - p; float r2 = dot(d, d) + 0.02; d *= inversesqrt(r2);
    a += A * (0.18 + 0.82 * max(0.0, dot(n, d))) * max(0.0, d.z * (i == 3 ? 1.0 : -1.0)) / (3.1416 * r2 + A); }
  return a * 5.0 + 0.32 + 0.22 * max(0.0, 1.0 - p.y * 0.3) * max(0.0, 0.6 - n.y); }
vec3 homeLamp(vec3 p, vec3 n, vec4 l) { vec3 d = l.xyz - p; float r2 = dot(d, d); return vec3(1.0, 0.52, 0.19) * l.w * fN * fN * (0.25 + 0.75 * max(0.0, dot(n, d * inversesqrt(r2 + 1e-4)))) / (r2 + 0.2) * 0.62; }
`;
// light for anything standing in a room: vHL is where it is in the room, vHNl which way it faces there
const LIT = '#include <lights_fragment_end>\n{ vec3 hn = normalize(vHNl) * (gl_FrontFacing ? 1.0 : -1.0); reflectedLight.indirectDiffuse *= homeSky(vHL, hn); reflectedLight.indirectSpecular *= 0.3; reflectedLight.indirectDiffuse += diffuseColor.rgb * homeLamp(vHL, hn, vHLamp); }';

function shellGeometry() { // the room's own surfaces, in metres from the middle of the house. part: 0 plaster 1 boards 2 painted trim 3 stone 4 door 5 ceiling
  const pos = [], nor = [], uv = [], part = [];
  const quad = (a, b, c, d, n, p, uvs) => { for (const [v, t] of [[a, 0], [b, 1], [c, 2], [a, 0], [c, 2], [d, 3]]) { pos.push(...v); nor.push(...n); uv.push(...uvs[t]); part.push(p); } };
  const wall = (ax, u0, u1, y0, y1, at, sg, p) => { if (u1 - u0 < 1e-4 || y1 - y0 < 1e-4) return; const V = (u, y) => (ax ? [at, y, u] : [u, y, at]), n = ax ? [sg, 0, 0] : [0, 0, sg], f = (ax ? -1 : 1) * sg > 0, q = [[u0, y0], [u1, y0], [u1, y1], [u0, y1]]; if (!f) q.reverse(); quad(V(...q[0]), V(...q[1]), V(...q[2]), V(...q[3]), n, p, q); };
  const flat = (x0, x1, z0, z1, y, sg, p) => { const q = [[x0, z1], [x1, z1], [x1, z0], [x0, z0]]; if (sg < 0) q.reverse(); quad(...q.map(([x, z]) => [x, y, z]), [0, sg, 0], p, q.map(([x, z]) => [z, x])); };
  const box = (x0, x1, y0, y1, z0, z1, p) => { wall(1, z0, z1, y0, y1, x1, 1, p); wall(1, z0, z1, y0, y1, x0, -1, p); wall(0, x0, x1, y0, y1, z1, 1, p); wall(0, x0, x1, y0, y1, z0, -1, p); flat(x0, x1, z0, z1, y1, 1, p); flat(x0, x1, z0, z1, y0, -1, p); };
  flat(-IX, IX, -IZ, IZ, FLOOR, 1, 1); flat(-IX, IX, -IZ, IZ, CEIL, -1, 5); wall(1, -IZ, IZ, FLOOR, CEIL, -IX, 1, 0); wall(1, -IZ, IZ, FLOOR, CEIL, IX, -1, 0);
  wall(0, -IX, IX, FLOOR, WY[0], -IZ, 1, 0); wall(0, -IX, IX, WY[1], CEIL, -IZ, 1, 0); { let u = -IX; for (const [a, b] of WIN) { wall(0, u, a, WY[0], WY[1], -IZ, 1, 0); u = b; } wall(0, u, IX, WY[0], WY[1], -IZ, 1, 0); }
  const top = FLOOR + DH; wall(0, -IX, -DW, FLOOR, CEIL, IZ, -1, 0); wall(0, DW, IX, FLOOR, CEIL, IZ, -1, 0); wall(0, -DW, DW, top, CEIL, IZ, -1, 0);
  for (const [a, b] of WIN) { box(a - 0.07, b + 0.07, WY[1], WY[1] + 0.07, -IZ, -IZ + 0.025, 2); box(a - 0.1, b + 0.1, WY[0] - 0.045, WY[0], -IZ, -IZ + 0.09, 2); box(a - 0.07, a, WY[0], WY[1], -IZ, -IZ + 0.025, 2); box(b, b + 0.07, WY[0], WY[1], -IZ, -IZ + 0.025, 2); }
  for (const sg of [-1, 1]) { box(sg < 0 ? -DW - 0.09 : DW, sg < 0 ? -DW : DW + 0.09, FLOOR, top, IZ - 0.02, HZ + 0.03, 2); } box(-DW - 0.09, DW + 0.09, top, top + 0.09, IZ - 0.02, HZ + 0.03, 2);
  box(-IX, IX, FLOOR, FLOOR + 0.12, -IZ, -IZ + 0.015, 2); box(-IX, -IX + 0.015, FLOOR, FLOOR + 0.12, -IZ, IZ, 2); box(IX - 0.015, IX, FLOOR, FLOOR + 0.12, -IZ, IZ, 2); box(-IX, -DW - 0.09, FLOOR, FLOOR + 0.12, IZ - 0.015, IZ, 2); box(DW + 0.09, IX, FLOOR, FLOOR + 0.12, IZ - 0.015, IZ, 2);
  for (const z of [-1.3, 0, 1.3]) box(-IX, IX, CEIL - 0.13, CEIL, z - 0.06, z + 0.06, 5);
  box(-DW - 0.01, -DW + 0.035, FLOOR + 0.01, top - 0.01, IZ - 0.9, IZ - 0.02, 4); // the door, swung in against nothing
  box(-0.62, 0.62, FLOOR - 0.75, FLOOR - 0.03, HZ - 0.02, HZ + 0.62, 3); box(-0.62, 0.62, FLOOR - 1.5, FLOOR - 0.2, HZ + 0.6, HZ + 0.98, 3); // two stone steps
  const px = 1.035 * S, pz = 1.118 * S; box(-px, px, -2.2, 0.02, -pz, pz, 3); // the foundation, down into the slope
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('part', new THREE.Float32BufferAttribute(part, 1)); return g;
}
function roomMaterial() {
  const t = fieldMaps(), m = new THREE.MeshStandardMaterial({ roughness: 0.85 });
  m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, { wearN: WEAR.wearN, fN: FU.fN, wC: { value: t.wallin }, wN: { value: t.wallinN }, bC: { value: t.floorin }, bN: { value: t.floorinN }, dC: { value: t.doorin } });
    sh.vertexShader = 'attribute float part; attribute vec4 aLamp; attribute float aRnd; varying vec3 vHL, vHNl; varying vec4 vHLamp; varying vec2 vRU; varying float vPart, vRnd;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvHL = position; vHNl = normal; vHLamp = aLamp; vRU = uv; vPart = part; vRnd = aRnd;');
    sh.fragmentShader = 'uniform sampler2D wearN, wC, wN, bC, bN, dC; uniform float fN; varying vec3 vHL, vHNl; varying vec4 vHLamp; varying vec2 vRU; varying float vPart, vRnd;\n' + HOME_LIGHT + sh.fragmentShader.replace('#include <map_fragment>', `
      int pt = int(vPart + 0.5); vec2 ru = vRU + vRnd * 3.0; float a1 = texture(wearN, ru * 0.11).r, a2 = texture(wearN, ru * 0.43).g, a3 = texture(wearN, ru * 1.9).b; vec3 c, nn; float hr = 0.85; float foot = exp(-max(0.0, vHL.y - ${FLOOR.toFixed(2)}) * 2.2);
      vec3 cw = texture(wC, ru * 0.45).rgb, nw = texture(wN, ru * 0.45).xyz * 2.0 - 1.0, cb = texture(bC, ru * 0.40).rgb, nb = texture(bN, ru * 0.40).xyz * 2.0 - 1.0;
      if (pt == 0) { vec3 tint = vRnd < 0.3 ? vec3(0.80, 0.78, 0.62) : vRnd < 0.55 ? vec3(0.66, 0.74, 0.70) : vRnd < 0.8 ? vec3(0.88, 0.80, 0.70) : vec3(0.70, 0.72, 0.78); c = cw * tint * 1.25 * (0.84 + 0.3 * a1); c = mix(c, c * vec3(0.62, 0.50, 0.32), smoothstep(0.55, 0.66, a1 * 0.6 + a2 * 0.4 + 0.10 * smoothstep(1.7, 2.5, vHL.y)) * 0.7); c = mix(c, vec3(0.03, 0.034, 0.022), smoothstep(0.60, 0.74, a1 * 0.35 + a2 * 0.35 + a3 * 0.3 + 0.14 * foot) * 0.8); nn = nw; }
      else if (pt == 1) { c = cb * mix(vec3(0.95, 0.9, 0.84), vec3(0.7, 0.7, 0.68), smoothstep(0.45, 0.65, a1)); c *= 1.0 - 0.4 * smoothstep(0.5, 0.7, a2); nn = nb; hr = mix(0.5, 0.85, smoothstep(0.4, 0.6, a2)); }
      else if (pt == 5) { c = cb * vec3(0.62, 0.58, 0.52) * (0.8 + 0.4 * a1); nn = nb; }
      else if (pt == 3) { float g = 0.7 + 0.6 * a3 * a1 * 2.0; c = vec3(0.23, 0.225, 0.20) * g; c = mix(c, vec3(0.07, 0.09, 0.03), smoothstep(0.5, 0.65, a2) * 0.8); nn = vec3((a3 - 0.5) * 1.4, (a2 - 0.5), 1.0); }
      else { c = texture(dC, ru * (pt == 4 ? vec2(0.7) : vec2(1.1))).rgb * (pt == 4 ? vec3(0.62, 0.72, 0.70) : vec3(0.95, 0.93, 0.86)); c *= 0.85 + 0.3 * a1; c = mix(c, vec3(0.05, 0.05, 0.035), foot * 0.35 * a2 * 2.0); nn = vec3(0.0, 0.0, 1.0); hr = 0.6; }
      diffuseColor.rgb = c;`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = hr;')
      .replace('#include <normal_fragment_maps>', '{ vec3 pdx = dFdx(-vViewPosition), pdy = dFdy(-vViewPosition); vec2 udx = dFdx(ru), udy = dFdy(ru); vec3 q1 = cross(pdy, normal), q0 = cross(normal, pdx), tt = q1 * udx.x + q0 * udy.x, bb = q1 * udx.y + q0 * udy.y; float s2 = inversesqrt(max(max(dot(tt, tt), dot(bb, bb)), 1e-12)); normal = normalize(normal + (tt * nn.x + bb * nn.y) * s2 * 0.8); }')
      .replace('#include <lights_fragment_end>', LIT.replace('homeSky(vHL, hn)', '(vPart > 2.5 && vPart < 3.5 || vHL.z > ' + (HZ - 0.02).toFixed(2) + ' ? 1.0 : homeSky(vHL, hn))')); };
  m.customProgramCacheKey = () => 'home-room-1'; return m;
}
function furnish(src) { // a scanned thing, lit by the room it stands in
  const m = src.clone(); m.envMapIntensity = 0; m.vertexColors = false;
  m.onBeforeCompile = (sh) => { sh.uniforms.fN = FU.fN;
    sh.vertexShader = 'attribute vec4 aHome, aLamp; varying vec3 vHL, vHNl; varying vec4 vHLamp;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n{ vec3 w = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz - aHome.xyz, n = mat3(instanceMatrix) * normal; float c = cos(aHome.w), s = sin(aHome.w); vHL = vec3(w.x * c - w.z * s, w.y, w.x * s + w.z * c); vHNl = vec3(n.x * c - n.z * s, n.y, n.x * s + n.z * c); vHLamp = aLamp; }');
    sh.fragmentShader = 'uniform float fN; varying vec3 vHL, vHNl; varying vec4 vHLamp;\n' + HOME_LIGHT + sh.fragmentShader.replace('#include <lights_fragment_end>', LIT); };
  m.customProgramCacheKey = () => 'home-thing-1'; return m;
}

export function createHomes({ hillH, mobile }) {
  const lib = new Map(), CELL = 6; let list = [], grid = new Map(), group = null, meshes = new Map(), lx = 1e9, lz = 1e9, asked = false;
  FU.fHomes = { value: Array.from({ length: 8 }, () => new THREE.Vector4(1e6, 1e6, 1, 0)) };
  function ask() { if (asked) return; asked = true; const L = new GLTFLoader();
    for (const n of new Set(ROOMS.flatMap((r) => r.put.map((p) => p[0])))) L.loadAsync(new URL('./models/home/' + n + '.glb', import.meta.url).href).then((g) => { const out = []; g.scene.updateMatrixWorld(true); g.scene.traverse((o) => { if (o.isMesh) out.push({ g: o.geometry.clone().applyMatrix4(o.matrixWorld), m: furnish(o.material) }); }); lib.set(n, out); lx = 1e9; }, (e) => console.warn('Skipping furniture', n, e.message)); }
  const local = (H, x, z) => { const dx = x - H.x, dz = z - H.z; return [dx * H.c - dz * H.s, dx * H.s + dz * H.c]; }, world = (H, u, v) => [H.x + u * H.c + v * H.s, H.z - u * H.s + v * H.c];
  // which houses are open: the ones that already stand nearly straight, and a few more close to where you wake up
  function choose(houses, ex, ez) {
    list = []; grid = new Map(); const taken = [], rest = [];
    houses.forEach((q) => { const [x, z, , qx, qy, qz, qw] = q, tilt = Math.acos(Math.max(-1, Math.min(1, 1 - 2 * (qx * qx + qz * qz)))) * 180 / Math.PI, d = Math.hypot(x - 3, z - 3), a = Math.atan2(2 * (qx * qz + qw * qy), 1 - 2 * (qx * qx + qy * qy));
      let ok = d > 7 && Math.hypot(x - ex, z - ez) > 8 && (tilt < 15 || (d < 45 && h(x, z, 1) < 0.45));
      if (ok) { let best = null; for (let k = 0; k < 4; k++) { // turn it so the door is on the easiest side of the slope
          const yaw = a + k * Math.PI / 2, c = Math.cos(yaw), s = Math.sin(yaw), at = (u, v) => hillH(x + u * c + v * s, z - u * s + v * c), dy = at(0, HZ + 0.35), lo = Math.min(at(-2, -2), at(2, -2), at(-2, 2), at(2, 2)), hi = Math.max(at(-2, -2), at(2, -2), at(-2, 2), at(2, 2)), cost = (hi - dy) * 1.0 + Math.max(0, dy - lo) * 0.8 + k * 0.05; if (!best || cost < best.cost) best = { cost, yaw, c, s, dy, hi, lo }; }
        if (best.hi - best.dy > 1.0 || best.dy - best.lo > 1.7) ok = false;
        for (const o of houses) if (o !== q && Math.hypot(o[0] - x, o[1] - z) < 5.2) ok = false;
        if (ok) { const r = h(x, z, 2), k = Math.floor(h(x, z, 3) * 3) % 3, H = { x, z, y: best.dy + 0.10 - FLOOR + 0.12, yaw: best.yaw, c: best.c, s: best.s, r, k, lit: h(x, z, 4) < 0.3 ? 1 : 0 }; list.push(H); taken.push(q);
          for (let i = Math.floor((x - 4) / CELL); i <= Math.floor((x + 4) / CELL); i++) for (let j = Math.floor((z - 4) / CELL); j <= Math.floor((z + 4) / CELL); j++) { const key = i + ',' + j; let g = grid.get(key); if (!g) grid.set(key, (g = [])); g.push(H); } } }
      if (!ok) rest.push(q); });
    return rest;
  }
  function build(parent, parts) { // parts: the field house's meshes, for the outside
    ask(); group = new THREE.Group(); parent.add(group); meshes = new Map(); lx = 1e9; const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), sc = new THREE.Vector3(S, S, S), n = list.length; if (!n) return;
    const fill = (im, s) => { list.forEach((H, k) => im.setMatrixAt(k, m4.compose(p.set(H.x, H.y, H.z), q.setFromAxisAngle(Y, H.yaw), s))); im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.receiveShadow = true; group.add(im); };
    for (const o of parts) { const g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld); const { mat, depth, glass } = homeShellMaterial(o.material.name, o.material.color, { DW: (DW + 0.02) / S, top: (FLOOR + DH) / S }), im = new THREE.InstancedMesh(g, mat, n); im.castShadow = !glass; if (glass) { im.userData.noShadow = true; im.renderOrder = 3; } if (depth) im.customDepthMaterial = depth; fill(im, sc); }
    const g = shellGeometry(), lamp = new Float32Array(n * 4), rnd = new Float32Array(n); list.forEach((H, k) => { const l = ROOMS[H.k].lamp; lamp.set([l[0], l[1] + FLOOR + 0.2, l[2], H.lit], k * 4); rnd[k] = H.r; });
    g.setAttribute('aLamp', new THREE.InstancedBufferAttribute(lamp, 4)); g.setAttribute('aRnd', new THREE.InstancedBufferAttribute(rnd, 1)); const im = new THREE.InstancedMesh(g, roomMaterial(), n); im.castShadow = false; im.userData.noShadow = true; fill(im, one);
  }
  const at = (x, z) => { const a = grid.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL)); if (a) for (const H of a) { const [u, v] = local(H, x, z); if (Math.abs(u) < HX && Math.abs(v) < HZ) return H; } return null; };
  function floor(x, z) { const a = grid.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL)); if (!a) return null;
    for (const H of a) { const [u, v] = local(H, x, z); if (Math.abs(u) < HX && Math.abs(v) < HZ) return H.y + FLOOR; if (Math.abs(u) < 0.62 && v >= HZ && v < HZ + 0.98) return Math.max(hillH(x, z), H.y + FLOOR - (v < HZ + 0.62 ? 0.03 : 0.2)); } return null; }
  const WALLS = [[-HX, -HZ, -HX, HZ], [HX, -HZ, HX, HZ], [-HX, -HZ, HX, -HZ], [-HX, HZ, -DW - 0.04, HZ], [DW + 0.04, HZ, HX, HZ]];
  function collide(x, z, r) { const a = grid.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL)); if (!a) return [x, z];
    for (const H of a) { let [u, v] = local(H, x, z); if (Math.abs(u) > HX + 1 || Math.abs(v) > HZ + 1) continue; const R = Math.min(r, 0.36) + 0.06, inside = Math.abs(u) < HX && Math.abs(v) < HZ;
      if (inside) for (const t of ROOMS[H.k].put) { if (!t[6]) continue; const turned = Math.abs(Math.sin(t[3])) > 0.7, bx = t[6], bz = t[7], du = u - t[1], dv = v - t[2], ox = bx + r * 0.8 - Math.abs(du), oz = bz + r * 0.8 - Math.abs(dv); if (ox > 0 && oz > 0) { if (ox < oz) u += Math.sign(du || 1) * ox; else v += Math.sign(dv || 1) * oz; } }
      for (const [u0, v0, u1, v1] of WALLS) { const du = u1 - u0, dv = v1 - v0, k = Math.max(0, Math.min(1, ((u - u0) * du + (v - v0) * dv) / (du * du + dv * dv))), nx = u - u0 - du * k, nz = v - v0 - dv * k, d = Math.hypot(nx, nz); if (d < R && d > 1e-5) { u += nx / d * (R - d); v += nz / d * (R - d); } }
      [x, z] = world(H, u, v); }
    return [x, z]; }
  function blocks(ax, az, bx, bz) { // does a house wall stand between two points? (the door is a gap)
    for (const H of list) { const mx = (ax + bx) / 2 - H.x, mz = (az + bz) / 2 - H.z; if (Math.hypot(mx, mz) > Math.hypot(ax - bx, az - bz) / 2 + 4) continue; const [a, b] = local(H, ax, az), [c, d] = local(H, bx, bz);
      for (const [u0, v0, u1, v1] of WALLS) { const f = (px, pz, qx, qz, rx, rz) => (qx - px) * (rz - pz) - (qz - pz) * (rx - px); if (f(a, b, c, d, u0, v0) * f(a, b, c, d, u1, v1) < 0 && f(u0, v0, u1, v1, a, b) * f(u0, v0, u1, v1, c, d) < 0) return true; } }
    return false; }
  function update(px, pz) { // furniture only for the houses near you; the grass is told to keep out of the nearest eight
    if (Math.hypot(px - lx, pz - lz) < 4 || !group) return; lx = px; lz = pz; const near = list.map((H) => [Math.hypot(H.x - px, H.z - pz), H]).sort((a, b) => a[0] - b[0]);
    FU.fHomes.value.forEach((v, i) => { const H = near[i]?.[1]; if (H) v.set(H.x, H.z, H.c, H.s); else v.set(1e6, 1e6, 1, 0); });
    const by = new Map(); for (const [d, H] of near) { if (d > (mobile ? 22 : 40)) break; for (const t of ROOMS[H.k].put) { let l = by.get(t[0]); if (!l) by.set(t[0], (l = [])); l.push([H, t]); } }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), sc = new THREE.Vector3(), MAX = 48;
    for (const [n, src] of lib) { let ims = meshes.get(n); if (!ims) { ims = src.map(({ g, m }) => { const G = g.clone(); G.setAttribute('aHome', new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4)); G.setAttribute('aLamp', new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4)); const im = new THREE.InstancedMesh(G, m, MAX); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; group.add(im); return im; }); meshes.set(n, ims); }
      const l = (by.get(n) || []).slice(0, MAX); for (const im of ims) { im.count = l.length; im.visible = l.length > 0; const A = im.geometry.attributes.aHome, B = im.geometry.attributes.aLamp;
        l.forEach(([H, t], k) => { const [x, z] = world(H, t[1], t[2]), L = ROOMS[H.k].lamp; m4.compose(p.set(x, H.y + FLOOR + (t[5] || 0), z), q.setFromAxisAngle(Y, H.yaw + t[3]), sc.setScalar(t[4])); im.setMatrixAt(k, m4); A.setXYZW(k, H.x, H.y, H.z, H.yaw); B.setXYZW(k, L[0], L[1] + FLOOR + 0.2, L[2], H.lit); });
        im.instanceMatrix.needsUpdate = A.needsUpdate = B.needsUpdate = true; } }
  }
  return { choose, build, at, floor, collide, blocks, update, get list() { return list; }, world };
}
