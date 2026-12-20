// Level 94 — Motion. A stop-motion children's programme gone wrong: smooth saturated hills under a deep blue sky, a little
// 1930s town with picket fences, lamp posts, old cars, milk vans, an Almond Water fountain and loudspeaker poles playing
// cheerful music. Furniture sits out in the fields; rooms stand on the hills with walls missing; houses stand crooked all over
// the hills. By day it's safe. When the sun goes down the music stops, the windows light up, figures stand on the hills, and the
// Animations come into town. The way out is one of the houses out on the hills (the archive: certain houses lead to other
// levels): its door stands open on light. There is no castle.
import { createHorde } from './horde.js';
import { mergeGeometries } from './vendor/utils/BufferGeometryUtils.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t, TAU = Math.PI * 2;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const h2 = (x, y, s = 0) => { const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };

// the land: flat where the town is; beyond it, the Hills of Level 94 from the field Theo and Emery sent (its heightmap,
// 1.3 m a sample, mirrored past its edges so the hills never end, and lowered to 60%), flattened again under the castle's mountain
export const TOWN_R = 46, HILLS_R = 78, CAS_IN = 40, CAS_OUT = 72;
export const FIELD = { n: 0, x0: 0, z0: 0, step: 1, data: null, houses: [], S: 0.6 };
const CAS = { x: 1e9, z: 1e9 };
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
  const r = Math.hypot(x, z), k = sstep(TOWN_R, HILLS_R, r);
  if (k <= 0) return 0;
  if (FIELD.data) return fieldH(x, z) * k * sstep(CAS_IN, CAS_OUT, Math.hypot(x - CAS.x, z - CAS.z));
  const h = 4.2 + 3.2 * Math.sin(x * 0.043 + 1.3) * Math.cos(z * 0.037 - 0.4) + 2.4 * Math.sin(x * 0.021 - z * 0.029 + 2.1) + 1.3 * Math.sin(x * 0.083 + z * 0.061);
  return Math.max(0, h) * k;
}
export const HILL_GLSL = `
uniform sampler2D fieldTex; uniform vec4 fieldP; uniform vec3 casP;
float fMir(float g, float n){ float p = 2.0 * (n - 1.0); g = mod(g, p); return g > n - 1.0 ? p - g : g; }
float fAt(int i, int j){ return texelFetch(fieldTex, ivec2(i, j), 0).r; }
float hillH(vec2 p){
  float r = length(p), k = smoothstep(${TOWN_R.toFixed(1)}, ${HILLS_R.toFixed(1)}, r);
  if (k <= 0.0) return 0.0;
  if (fieldP.w > 1.0) { // the field's hills, sampled exactly as hillH() does it in JS
    float n = fieldP.w, gx = fMir((p.x - fieldP.x) / fieldP.z, n), gz = fMir((p.y - fieldP.y) / fieldP.z, n);
    int i = int(floor(gx)), j = int(floor(gz)), N1 = int(n) - 1, i1 = min(i + 1, N1), j1 = min(j + 1, N1);
    float fx = gx - float(i), fz = gz - float(j);
    float hf = mix(mix(fAt(i, j), fAt(i1, j), fx), mix(fAt(i, j1), fAt(i1, j1), fx), fz);
    return hf * k * smoothstep(${CAS_IN.toFixed(1)}, ${CAS_OUT.toFixed(1)}, length(p - casP.xy));
  }
  float h = 4.2 + 3.2 * sin(p.x * 0.043 + 1.3) * cos(p.y * 0.037 - 0.4) + 2.4 * sin(p.x * 0.021 - p.y * 0.029 + 2.1) + 1.3 * sin(p.x * 0.083 + p.y * 0.061);
  return max(0.0, h) * k;
}
// no blades on the streets or inside the houses
float townBlade(vec2 p){
  vec2 c = floor(p / 6.0);
  if (abs(c.x) > 7.0 || abs(c.y) > 7.0) return 1.0;
  if (abs(c.x) <= 1.0 && abs(c.y) <= 1.0) return 0.0;
  if (mod(c.x, 4.0) == 0.0 || mod(c.y, 4.0) == 0.0) return 0.0;
  return 1.0;
}`;

export function createMotion(G) {
  const { THREE } = G, cs = 6;
  const U = { fieldTex: { value: null }, fieldP: { value: new THREE.Vector4(0, 0, 1, 0) }, casP: { value: new THREE.Vector3(1e9, 1e9, 0) } };
  fieldLoaded.then(() => { const F = FIELD; if (!F.data) return;
    const t = new THREE.DataTexture(F.data, F.n, F.n, THREE.RedFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
    U.fieldTex.value = t; U.fieldP.value.set(F.x0, F.z0, F.step, F.n); });
  const M = { built: false, group: null, castle: null, C: { x: 0, z: 0, th: 0, s: 0, c: 1 }, cp: false, props: new Map(), hide: [], anims: [], king: null, robots: [], night: 0, inCastle: false, kingT: -1 };

  /* ================= the town plan ================= */
  const inTown = (i, j) => Math.abs(i) <= 7 && Math.abs(j) <= 7;
  const plaza = (i, j) => Math.abs(i) <= 1 && Math.abs(j) <= 1;
  const street = (i, j) => inTown(i, j) && !plaza(i, j) && (((i % 4) + 4) % 4 === 0 || ((j % 4) + 4) % 4 === 0);
  function isHouse(i, j) { return inTown(i, j) && !plaza(i, j) && !street(i, j) && G.chash(150, i, j) < 0.78 && !G.nearExit(i, j); }
  // the door faces a street if there is one next door, otherwise a garden
  function houseDoor(i, j) {
    const opts = [[0, 1, 0], [1, -1, 0], [2, 0, 1], [3, 0, -1]].filter(([, di, dj]) => street(i + di, j + dj) || plaza(i + di, j + dj));
    const pool = opts.length ? opts : [[0, 1, 0], [1, -1, 0], [2, 0, 1], [3, 0, -1]].filter(([, di, dj]) => !isHouse(i + di, j + dj));
    return pool.length ? pool[Math.floor(G.chash(151, i, j) * pool.length)][0] : 0;
  }
  const garden = (i, j) => inTown(i, j) && !plaza(i, j) && !street(i, j) && !isHouse(i, j);
  const tree = (i, j) => (garden(i, j) && G.chash(155, i, j) < 0.55 ? 0.24 : 0);

  /* ================= building a town cell ================= */
  // colliders and hiding places are kept per cell, in world space
  function addProp(i, j, x0, z0, x1, z1, y1 = 3) { const k = i + ',' + j; let a = M.props.get(k); if (!a) M.props.set(k, (a = [])); a.push({ x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1), y1 }); }
  function decor(B, i, j) {
    const k = i + ',' + j; M.props.delete(k);
    const x0 = i * cs, z0 = j * cs, x1 = x0 + cs, z1 = z0 + cs, xm = x0 + cs / 2, zm = z0 + cs / 2, hs = (q) => G.chash(600 + q, i, j);
    if (street(i, j) || plaza(i, j)) {
      // packed dirt and worn cobbles
      G.quadN(B.road, [[x0, 0.012, z1], [x1, 0.012, z1], [x1, 0.012, z0], [x0, 0.012, z0]], [0, 1, 0], [[x0 / 3, z1 / 3], [x1 / 3, z1 / 3], [x1 / 3, z0 / 3], [x0 / 3, z0 / 3]], [1, 1, 1, 1]);
      const ii = ((i % 4) + 4) % 4, jj = ((j % 4) + 4) % 4;
      if (ii === 0 && jj === 0 && !plaza(i, j)) lampPost(B, x0 + 0.6, z0 + 0.6, i, j);
      if (street(i, j) && !(ii === 0 && jj === 0)) {
        const r = hs(1), alongX = jj === 0; // which way the street runs
        if (r < 0.22) car(B, i, j, alongX ? xm : x0 + 1.4, alongX ? z0 + 1.4 : zm, alongX ? 0 : Math.PI / 2, Math.floor(hs(2) * 4));
        else if (r < 0.32) milkTruck(B, i, j, alongX ? xm : x0 + 1.5, alongX ? z0 + 1.5 : zm, alongX ? 0 : Math.PI / 2);
        else if (r < 0.4) speakerPole(B, i, j, alongX ? xm : x0 + 0.4, alongX ? z0 + 0.4 : zm);
      }
      if (i === 0 && j === 1) fountain(B, 3, 9, i, j);
      if (plaza(i, j) && Math.abs(i) === 1 && Math.abs(j) === 1) speakerPole(B, i, j, i > 0 ? x1 - 0.6 : x0 + 0.6, j > 0 ? z1 - 0.6 : z0 + 0.6);
      return;
    }
    if (garden(i, j)) { // a garden behind a white picket fence, a gate onto the street
      fenceAround(B, i, j, -1);
      if (hs(5) < 0.3) { const sx = x0 + 1.5 + hs(6) * 3, sz = z0 + 1.5 + hs(7) * 3; furniture(B, 'bench', sx, sz, hs(8) * TAU, i, j); }
      return;
    }
    if (isHouse(i, j)) { // inside: one room, furnished as a kitchen, a bedroom or a parlour; a floor of boards
      G.quadN(B.plank, [[x0 + 0.1, 0.015, z1 - 0.1], [x1 - 0.1, 0.015, z1 - 0.1], [x1 - 0.1, 0.015, z0 + 0.1], [x0 + 0.1, 0.015, z0 + 0.1]], [0, 1, 0], [[0, 0], [3, 0], [3, 3], [0, 3]], [0.9, 0.9, 0.9, 0.9]);
      fenceAround(B, i, j, houseDoor(i, j));
      const kind = Math.floor(hs(10) * 3), door = houseDoor(i, j);
      // put things against the wall opposite the door and the walls to its sides
      const spots = [[xm, z0 + 0.6, 0], [xm, z1 - 0.6, Math.PI], [x0 + 0.6, zm, Math.PI / 2], [x1 - 0.6, zm, -Math.PI / 2]]; // south, north, west, east walls
      const doorWall = door === 0 ? 3 : door === 1 ? 2 : door === 2 ? 1 : 0, use = [0, 1, 2, 3].filter((q) => q !== doorWall);
      const sets = [['stove', 'icebox', 'table'], ['bed', 'wardrobe', 'dresser'], ['sofa', 'radio', 'wardrobe']][kind];
      sets.forEach((what, q) => { const [sx, sz, ry] = spots[use[q % use.length]]; furniture(B, what, sx, sz, ry, i, j); });
      if (kind === 0) furniture(B, 'chairs', xm, zm, 0, i, j);
      else rug(B, xm, zm, i, j);
    }
  }
  function fenceAround(B, i, j, doorSide) {
    const x0 = i * cs, z0 = j * cs, x1 = x0 + cs, z1 = z0 + cs, o = isHouse(i, j) ? -0.55 : 0.25; // a house's fence stands out in front of its walls
    const sides = [[0, x1 - o, z0 + 0.3, x1 - o, z1 - 0.3, 1, 0], [1, x0 + o, z0 + 0.3, x0 + o, z1 - 0.3, -1, 0], [2, x0 + 0.3, z1 - o, x1 - 0.3, z1 - o, 0, 1], [3, x0 + 0.3, z0 + o, x1 - 0.3, z0 + o, 0, -1]];
    for (const [side, ax, az, bx, bz, nx, nz] of sides) {
      const ni = i + nx, nj = j + nz; if (!(street(ni, nj) || plaza(ni, nj))) continue; // only along the street
      if (isHouse(i, j) && Math.abs(o) > 0) { /* the house's fence sits out on the verge */ }
      const fx = isHouse(i, j) ? ax + nx * 0.9 : ax, fz = isHouse(i, j) ? az + nz * 0.9 : az, gx = isHouse(i, j) ? bx + nx * 0.9 : bx, gz = isHouse(i, j) ? bz + nz * 0.9 : bz;
      const len = Math.hypot(gx - fx, gz - fz), n = Math.round(len / 0.16), gate = side === doorSide || (doorSide === -1 && side === Math.floor(G.chash(612, i, j) * 4));
      for (let q = 0; q <= n; q++) { const t = q / n, x = fx + (gx - fx) * t, z = fz + (gz - fz) * t; if (gate && Math.abs(t - 0.5) < 0.12) continue;
        G.box3(B.white, x - 0.035, 0, z - 0.035, x + 0.035, 0.82, z + 0.035, 0.95); G.quadN(B.white, [[x - 0.035 * (nz ? 1 : 0), 0.82, z - 0.035 * (nx ? 1 : 0)], [x + 0.035 * (nz ? 1 : 0), 0.82, z + 0.035 * (nx ? 1 : 0)], [x, 0.9, z], [x, 0.9, z]], [nx, 0.5, nz], undefined, [1, 1, 1, 1]); }
      for (const y of [0.25, 0.62]) { const segs = gate ? [[0, 0.38], [0.62, 1]] : [[0, 1]]; for (const [a, b] of segs) { const ax2 = fx + (gx - fx) * a, az2 = fz + (gz - fz) * a, bx2 = fx + (gx - fx) * b, bz2 = fz + (gz - fz) * b;
        G.box3(B.white, Math.min(ax2, bx2) - 0.02 - (nx ? 0.015 : 0), y, Math.min(az2, bz2) - 0.02 - (nz ? 0.015 : 0), Math.max(ax2, bx2) + 0.02 + (nx ? 0.015 : 0), y + 0.07, Math.max(az2, bz2) + 0.02 + (nz ? 0.015 : 0), 0.9); } }
    }
  }
  function lampPost(B, x, z, i, j) { // a cast-iron post with a lantern that lights at dusk
    G.cylinder(B.iron, x, 0, z, x, 0.35, z, 0.12, 0.8); G.cylinder(B.iron, x, 0.35, z, x, 3.6, z, 0.05, 0.9);
    G.box3(B.iron, x - 0.2, 3.6, z - 0.2, x + 0.2, 3.66, z + 0.2, 0.8); G.box3(B.glow, x - 0.15, 3.66, z - 0.15, x + 0.15, 4.05, z + 0.15, 1);
    G.quadN(B.iron, [[x - 0.22, 4.05, z - 0.22], [x + 0.22, 4.05, z - 0.22], [x, 4.35, z], [x, 4.35, z]], [0, 0.6, -1], undefined, [0.8, 0.8, 0.8, 0.8]); G.quadN(B.iron, [[x + 0.22, 4.05, z + 0.22], [x - 0.22, 4.05, z + 0.22], [x, 4.35, z], [x, 4.35, z]], [0, 0.6, 1], undefined, [0.8, 0.8, 0.8, 0.8]);
    G.quadN(B.iron, [[x - 0.22, 4.05, z + 0.22], [x - 0.22, 4.05, z - 0.22], [x, 4.35, z], [x, 4.35, z]], [-1, 0.6, 0], undefined, [0.8, 0.8, 0.8, 0.8]); G.quadN(B.iron, [[x + 0.22, 4.05, z - 0.22], [x + 0.22, 4.05, z + 0.22], [x, 4.35, z], [x, 4.35, z]], [1, 0.6, 0], undefined, [0.8, 0.8, 0.8, 0.8]);
    addProp(i, j, x - 0.15, z - 0.15, x + 0.15, z + 0.15);
    M.lamps.push([x, 3.85, z]);
  }
  // an oriented box: centre, half sizes, turned about y
  function obox(b, cx, cy, cz, hx, hy, hz, ry, k = 0.9) {
    const c = Math.cos(ry), s = Math.sin(ry), P = (x, y, z) => [cx + x * c + z * s, cy + y, cz - x * s + z * c], N = (x, y, z) => [x * c + z * s, y, -x * s + z * c];
    const f = (a, b2, c2, d, n) => G.quadN(b, [P(...a), P(...b2), P(...c2), P(...d)], N(...n), undefined, [k, k, k, k]);
    f([hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz], [0, 0, -1]); f([-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz], [0, 0, 1]);
    f([-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz], [-1, 0, 0]); f([hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz], [1, 0, 0]);
    f([-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz], [0, 1, 0]);
  }
  const rot = (x, z, ry) => [x * Math.cos(ry) + z * Math.sin(ry), -x * Math.sin(ry) + z * Math.cos(ry)];
  function wheel(B, x, y, z, ry, r) { const [ax, az] = rot(0.08, 0, ry); G.cylinder(B.tyre, x - ax, y, z - az, x + ax, y, z + az, r, 0.6); G.cylinder(B.chrome, x - ax * 1.15, y, z - az * 1.15, x + ax * 1.15, y, z + az * 1.15, r * 0.45, 1); }
  // a 1930s saloon: long bonnet, flared mudguards on running boards, a tall cab, round lamps, spare wheel on the back
  function car(B, i, j, x, z, ry, colour) {
    const body = B['paint' + colour], P = (a, b, y = 0) => { const [dx, dz] = rot(a, b, ry); return [x + dx, y, z + dz]; };
    const p = (a, b, y) => P(a, b, y);
    let q = p(0, 0.55); obox(body, q[0], 0.75, q[2], 0.8, 0.25, 0.85, ry); q = p(0, -0.35); obox(body, q[0], 1.25, q[2], 0.78, 0.3, 0.95, ry); // body and cab
    q = p(0, 1.75); obox(body, q[0], 0.82, q[2], 0.48, 0.22, 0.7, ry); q = p(0, 2.42); obox(B.chrome, q[0], 0.82, q[2], 0.44, 0.24, 0.05, ry); // bonnet and grille
    q = p(0, -0.35); obox(B.glass, q[0], 1.27, q[2], 0.79, 0.22, 0.9, ry, 0.3);
    for (const s of [1, -1]) { q = p(s * 0.88, 0.3); obox(B.iron, q[0], 0.36, q[2], 0.1, 0.03, 1.4, ry); // running boards
      for (const a of [1.75, -1.15]) { q = p(s * 0.82, a); obox(body, q[0], 0.62, q[2], 0.15, 0.18, 0.45, ry); const w = p(s * 0.82, a); wheel(B, w[0], 0.38, w[2], ry, 0.38); }
      q = p(s * 0.55, 2.35); G.cylinder(B.chrome, q[0], 0.98, q[2], q[0] + 0.001, 0.98, q[2] + 0.001, 0.12, 1); }
    q = p(0, -1.45); const [ax, az] = rot(0, 0.06, ry); G.cylinder(B.tyre, q[0] - ax, 1.0, q[2] - az, q[0] + ax, 1.0, q[2] + az, 0.36, 0.6);
    const a = p(-0.95, -1.6), b2 = p(0.95, 2.5); addProp(i, j, Math.min(a[0], b2[0]), Math.min(a[2], b2[2]), Math.max(a[0], b2[0]), Math.max(a[2], b2[2]));
  }
  function milkTruck(B, i, j, x, z, ry) { // a tall white van, rounded cab, "ALMOND MILK" down its side, crates on the back step
    const P = (a, b) => { const [dx, dz] = rot(a, b, ry); return [x + dx, 0, z + dz]; };
    let q = P(0, -0.4); obox(B.white, q[0], 1.55, q[2], 0.95, 1.05, 1.6, ry); q = P(0, 1.65); obox(B.white, q[0], 1.1, q[2], 0.9, 0.6, 0.55, ry);
    q = P(0, 1.85); obox(B.glass, q[0], 1.55, q[2], 0.85, 0.25, 0.3, ry, 0.3); q = P(0, -0.4);
    for (const s of [1, -1]) { const ps = P(s * 0.962, -0.4); const [nx, nz] = rot(s, 0, ry), [tx, tz] = rot(0, 1, ry);
      G.quadN(B.milk, [[ps[0] - tx * 1.3, 1.1, ps[2] - tz * 1.3], [ps[0] + tx * 1.3, 1.1, ps[2] + tz * 1.3], [ps[0] + tx * 1.3, 2.2, ps[2] + tz * 1.3], [ps[0] - tx * 1.3, 2.2, ps[2] - tz * 1.3]].map((v) => v), [nx, 0, nz], s > 0 ? [[1, 0], [0, 0], [0, 1], [1, 1]] : [[0, 0], [1, 0], [1, 1], [0, 1]], [1, 1, 1, 1]);
      for (const a of [1.5, -1.4]) { const w = P(s * 0.85, a); wheel(B, w[0], 0.42, w[2], ry, 0.42); } }
    for (let c = 0; c < 3; c++) { const cq = P(-0.5 + c * 0.5, -2.25); obox(B.crate, cq[0], 0.2, cq[2], 0.2, 0.2, 0.2, ry); for (let b = 0; b < 4; b++) G.cylinder(B.white, cq[0] - 0.1 + (b % 2) * 0.2, 0.4, cq[2] - 0.1 + (b >> 1) * 0.2, cq[0] - 0.1 + (b % 2) * 0.2, 0.62, cq[2] - 0.1 + (b >> 1) * 0.2, 0.05, 1); }
    const a = P(-1.05, -2.5), b2 = P(1.05, 2.25); addProp(i, j, Math.min(a[0], b2[0]), Math.min(a[2], b2[2]), Math.max(a[0], b2[0]), Math.max(a[2], b2[2]));
  }
  function speakerPole(B, i, j, x, z) { // a creosoted pole with three horn speakers: the music comes from these
    G.cylinder(B.pole, x, 0, z, x, 6.2, z, 0.1, 0.8); G.box3(B.pole, x - 0.6, 5.6, z - 0.05, x + 0.6, 5.7, z + 0.05, 0.7);
    for (let q = 0; q < 3; q++) { const a = (q / 3) * TAU + 0.4, dx = Math.cos(a), dz = Math.sin(a);
      for (let m = 0; m < 10; m++) { const t0 = (m / 10) * TAU, t1 = ((m + 1) / 10) * TAU, ux = -dz, uz = dx, P = (t, r, d) => [x + dx * d + ux * Math.cos(t) * r, 5.95 + Math.sin(t) * r, z + dz * d + uz * Math.cos(t) * r];
        G.quadN(B.horn, [P(t0, 0.05, 0.1), P(t1, 0.05, 0.1), P(t1, 0.28, 0.75), P(t0, 0.28, 0.75)], [ux * Math.cos(t0), Math.sin(t0), uz * Math.cos(t0)], undefined, [0.85, 0.85, 0.85, 0.85]); }
      G.cylinder(B.iron, x, 5.95, z, x + dx * 0.15, 5.95, z + dz * 0.15, 0.07, 0.6); }
    addProp(i, j, x - 0.15, z - 0.15, x + 0.15, z + 0.15); M.speakers.push([x, 5.95, z]);
  }
  function fountain(B, x, z, i, j) { // stone basin, a pedestal and bowl, running with almond water
    const R = 2.1, n = 20;
    for (let q = 0; q < n; q++) { const a0 = (q / n) * TAU, a1 = ((q + 1) / n) * TAU, P = (a, r, y) => [x + Math.cos(a) * r, y, z + Math.sin(a) * r];
      G.quadN(B.stone, [P(a0, R, 0), P(a1, R, 0), P(a1, R, 0.55), P(a0, R, 0.55)], [Math.cos(a0), 0, Math.sin(a0)], undefined, [0.85, 0.85, 0.95, 0.95]);
      G.quadN(B.stone, [P(a0, R, 0.55), P(a1, R, 0.55), P(a1, R - 0.3, 0.55), P(a0, R - 0.3, 0.55)], [0, 1, 0], undefined, [1, 1, 1, 1]);
      G.quadN(B.stone, [P(a1, R - 0.3, 0.55), P(a0, R - 0.3, 0.55), P(a0, R - 0.3, 0.2), P(a1, R - 0.3, 0.2)], [-Math.cos(a0), 0, -Math.sin(a0)], undefined, [0.7, 0.7, 0.6, 0.6]);
      G.quadN(B.almond, [P(a0, R - 0.3, 0.42), P(a1, R - 0.3, 0.42), [x, 0.42, z], [x, 0.42, z]], [0, 1, 0], [[0, 0], [1, 0], [0.5, 0.5], [0.5, 0.5]], [1, 1, 1, 1]);
      G.quadN(B.stone, [P(a0, 0.95, 1.3), P(a1, 0.95, 1.3), P(a1, 0.3, 1.05), P(a0, 0.3, 1.05)], [Math.cos(a0) * 0.4, -1, Math.sin(a0) * 0.4], undefined, [0.7, 0.7, 0.7, 0.7]);
      G.quadN(B.almond, [P(a0, 0.9, 1.28), P(a1, 0.9, 1.28), [x, 1.28, z], [x, 1.28, z]], [0, 1, 0], undefined, [1, 1, 1, 1]); }
    G.cylinder(B.stone, x, 0.4, z, x, 1.1, z, 0.25, 0.9); G.cylinder(B.stone, x, 1.28, z, x, 1.7, z, 0.1, 0.9); G.cylinder(B.almond, x, 1.7, z, x, 1.85, z, 0.07, 1.1);
    addProp(i, j, x - R, z - R, x + R, z + R, 0.55);
    M.fountainAt = [x, z];
  }
  function rug(B, x, z, i, j) { G.quadN(B.rug, [[x - 1.2, 0.02, z + 0.8], [x + 1.2, 0.02, z + 0.8], [x + 1.2, 0.02, z - 0.8], [x - 1.2, 0.02, z - 0.8]], [0, 1, 0], undefined, [1, 1, 1, 1]); }
  // furniture: built from boxes in wood, enamel and cloth; colliders and (for wardrobes) a place to hide
  function furniture(B, what, x, z, ry, i, j, y0 = 0) {
    const P = (a, b) => { const [dx, dz] = rot(a, b, ry); return [x + dx, z + dz]; }, ob = (b, a, bb, y, hx, hy, hz, k) => { const [px, pz] = P(a, bb); obox(b, px, y0 + y, pz, hx, hy, hz, ry, k); };
    let ext = [0.5, 0.5];
    switch (what) {
      case 'stove': ob(B.enamel, 0, 0, 0.45, 0.45, 0.45, 0.32); ob(B.iron, 0, 0.1, 0.92, 0.42, 0.02, 0.25); for (const a of [-0.2, 0.2]) ob(B.iron, a, 0, 0.95, 0.09, 0.01, 0.09); ob(B.enamel, 0, -0.25, 1.15, 0.45, 0.25, 0.06); ext = [0.5, 0.35]; break;
      case 'icebox': ob(B.enamel, 0, 0, 0.85, 0.38, 0.85, 0.32); ob(B.chrome, 0.28, 0.33, 1.1, 0.02, 0.12, 0.01); ob(B.iron, 0, 0.33, 1.2, 0.37, 0.005, 0.005); ext = [0.42, 0.36]; break;
      case 'table': ob(B.wood, 0, 0, 0.74, 0.65, 0.03, 0.45); for (const [a, b] of [[-0.58, -0.38], [0.58, -0.38], [-0.58, 0.38], [0.58, 0.38]]) ob(B.wood, a, b, 0.36, 0.03, 0.36, 0.03); ext = [0.68, 0.48]; break;
      case 'chairs': for (const [a, b, r] of [[-0.9, 0, 0], [0.9, 0, Math.PI]]) { const [px, pz] = P(a, b); furniture(B, 'chair', px, pz, ry + r + Math.PI / 2, i, j, y0); } furniture(B, 'table', x, z, ry, i, j, y0); return;
      case 'chair': ob(B.wood, 0, 0, 0.45, 0.22, 0.03, 0.22); ob(B.wood, 0, -0.2, 0.75, 0.22, 0.28, 0.02); for (const [a, b] of [[-0.19, -0.19], [0.19, -0.19], [-0.19, 0.19], [0.19, 0.19]]) ob(B.wood, a, b, 0.22, 0.02, 0.22, 0.02); ext = [0.25, 0.25]; break;
      case 'bed': ob(B.wood, 0, 0, 0.3, 0.75, 0.12, 1.0); ob(B.sheetW, 0, 0, 0.5, 0.7, 0.1, 0.95); ob(B.sheetW, 0, -0.75, 0.66, 0.4, 0.07, 0.15); ob(B.quilt, 0, 0.25, 0.62, 0.72, 0.04, 0.68); ob(B.wood, 0, -1.0, 0.6, 0.77, 0.6, 0.04); ob(B.wood, 0, 1.0, 0.4, 0.77, 0.4, 0.04); ext = [0.78, 1.02]; break;
      case 'wardrobe': { // tall, with its doors standing open: you can get inside and pull them to
        ob(B.wood, 0, 0, 1.0, 0.6, 0.02, 0.32); ob(B.wood, 0, 0, 0.02, 0.6, 0.02, 0.32); ob(B.wood, -0.58, 0, 1.0, 0.02, 0.98, 0.32); ob(B.wood, 0.58, 0, 1.0, 0.02, 0.98, 0.32); ob(B.wood, 0, -0.3, 1.0, 0.6, 0.98, 0.02); ob(B.wood, 0, 0, 2.0, 0.62, 0.03, 0.34);
        ob(B.wood, -0.78, 0.5, 1.0, 0.22, 0.95, 0.015); ob(B.wood, 0.78, 0.5, 1.0, 0.22, 0.95, 0.015);
        const [px, pz] = P(0, 0); M.hide.push({ x: px, z: pz, r: 0.42, y: y0 });
        for (const [a, b, hx, hz] of [[-0.58, 0, 0.03, 0.34], [0.58, 0, 0.03, 0.34], [0, -0.3, 0.6, 0.03]]) { const [cx, cz] = P(a, b), [ex, ez] = rot(hx, hz, ry); addProp(i, j, cx - Math.abs(ex), cz - Math.abs(ez), cx + Math.abs(ex), cz + Math.abs(ez)); }
        return; }
      case 'dresser': ob(B.wood, 0, 0, 0.45, 0.55, 0.45, 0.25); for (let q = 0; q < 3; q++) ob(B.chrome, 0, 0.26, 0.2 + q * 0.27, 0.08, 0.015, 0.01); ob(B.mirror, 0, -0.18, 1.25, 0.4, 0.35, 0.02); ext = [0.56, 0.27]; break;
      case 'sofa': ob(B.quilt, 0, 0, 0.25, 0.95, 0.2, 0.42); ob(B.quilt, 0, -0.33, 0.62, 0.95, 0.32, 0.1); for (const a of [-0.9, 0.9]) ob(B.quilt, a, 0, 0.5, 0.1, 0.25, 0.42); ext = [1.0, 0.45]; break;
      case 'radio': ob(B.wood, 0, 0, 0.55, 0.32, 0.55, 0.2); ob(B.cloth, 0, 0.205, 0.75, 0.22, 0.22, 0.005); ob(B.chrome, -0.1, 0.205, 0.35, 0.04, 0.04, 0.01); ob(B.chrome, 0.1, 0.205, 0.35, 0.04, 0.04, 0.01); ext = [0.34, 0.22]; break;
      case 'bench': ob(B.wood, 0, 0, 0.45, 0.8, 0.03, 0.2); ob(B.wood, 0, -0.18, 0.75, 0.8, 0.15, 0.02); for (const a of [-0.7, 0.7]) ob(B.iron, a, 0, 0.22, 0.03, 0.22, 0.18); ext = [0.82, 0.22]; break;
      case 'lamp': ob(B.iron, 0, 0, 0.75, 0.02, 0.75, 0.02); ob(B.iron, 0, 0, 0.02, 0.18, 0.02, 0.18); ob(B.shade, 0, 0, 1.55, 0.22, 0.17, 0.22); ext = [0.2, 0.2]; break;
      case 'clock': ob(B.wood, 0, 0, 1.0, 0.26, 1.0, 0.18); ob(B.white, 0, 0.185, 1.6, 0.17, 0.17, 0.005); ext = [0.27, 0.2]; break;
      case 'bath': ob(B.enamel, 0, 0, 0.32, 0.4, 0.28, 0.85); ob(B.almond, 0, 0, 0.5, 0.33, 0.005, 0.78); ext = [0.42, 0.87]; break;
      case 'bookcase': ob(B.wood, 0, 0, 1.0, 0.5, 1.0, 0.16); for (let q = 0; q < 4; q++) ob(B.books, 0, 0.02, 0.3 + q * 0.45, 0.46, 0.17, 0.13); ext = [0.5, 0.17]; break;
    }
    const [cx, cz] = P(0, 0), [ex, ez] = rot(ext[0], ext[1], ry); addProp(i, j, cx - Math.abs(ex), cz - Math.abs(ez), cx + Math.abs(ex), cz + Math.abs(ez));
  }

  /* ================= things built once: land, fields, castle ================= */
  // a little geometry kit: primitives placed in the world, merged by material
  function Kit() { const parts = new Map(); return {
    add(mat, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
      const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
      let g = geo.index ? geo.toNonIndexed() : geo.clone(); g.applyMatrix4(m); if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      if (!parts.has(mat)) parts.set(mat, []); parts.get(mat).push(g);
    },
    build(parent, shadow = true) { for (const [mat, list] of parts) { const g = mergeGeometries(list); const mesh = new THREE.Mesh(g, mat); mesh.castShadow = shadow; mesh.receiveShadow = true; parent.add(mesh); } },
  }; }
  const GEO = {};
  const geo = () => { if (GEO.box) return GEO; GEO.box = new THREE.BoxGeometry(1, 1, 1); GEO.cyl = new THREE.CylinderGeometry(1, 1, 1, 14); GEO.cone = new THREE.ConeGeometry(1, 1, 14); GEO.sph = new THREE.SphereGeometry(1, 16, 10); GEO.hemi = new THREE.SphereGeometry(1, 16, 8, 0, TAU, 0, Math.PI / 2); return GEO; };
  let MATS = null;
  const canvasTex = (w, h, f, rx = 1, ry = 1) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); return t; };
  function mats() {
    if (MATS) return MATS;
    G.check = G.check || canvasTex(128, 128, (g) => { for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) { g.fillStyle = (x + y) % 2 ? '#111' : '#f4f0e6'; g.fillRect(x * 64, y * 64, 64, 64); } });
    G.stripes = G.stripes || canvasTex(256, 256, (g) => { g.fillStyle = '#f2d24a'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#e0403a'; for (let k = -4; k < 8; k++) { g.beginPath(); g.moveTo(k * 64, 0); g.lineTo(k * 64 + 32, 0); g.lineTo(k * 64 + 32 + 256, 256); g.lineTo(k * 64 + 256, 256); g.fill(); } g.fillStyle = '#ffffff'; for (let k = 0; k < 12; k++) { g.beginPath(); g.arc(Math.random() * 256, Math.random() * 256, 6 + Math.random() * 8, 0, 6.3); g.fill(); } }, 2, 1);
    const clay = (col, rough = 0.85, map = null, extra = {}) => { const m = new THREE.MeshStandardMaterial({ color: col, roughness: rough, map: map || G.TX.clay || null, ...extra }); return m; };
    MATS = { pink: clay(0xf2bfc8), lav: clay(0xd9c8f2), cream: clay(0xfff0c8), red: clay(0xe0525e, 0.7, G.TX.roof), blue: clay(0x5a7bd8, 0.7, G.TX.roof), gold: clay(0xe8b83a, 0.35, null, { metalness: 0.6 }), white: clay(0xf4f0e6),
      wood: clay(0x8a5a34, 0.75, G.TX.veneer), iron: clay(0x2c2c30, 0.6), roof: clay(0x9b3b32, 0.8, G.TX.roof), wall: clay(0xe8d8b0), paper: clay(0xd8c49a, 0.9, G.TX.wallpaper || null), plank: clay(0x9a6a40, 0.8, G.TX.veneer),
      green: clay(0x3f8f3a), sofa: clay(0x7a3d52, 0.95), tin: clay(0x9aa4ac, 0.35, null, { metalness: 0.7 }), black: clay(0x161616, 0.6), ball: [0xe8413a, 0x3a7be8, 0xf2c629, 0x44c45a, 0xf28a2a, 0xc04fd8].map((c) => clay(c, 0.4, null)),
      check: new THREE.MeshStandardMaterial({ map: G.check, roughness: 0.4 }), stripes: new THREE.MeshStandardMaterial({ map: G.stripes, roughness: 0.6, emissive: 0x221510, side: THREE.DoubleSide }), studio: clay(0x1c1c22, 0.9), rubber: clay(0xd8463c, 0.95),
      sky: clay(0x8fc8ff, 0.9, null, { emissive: 0x1a2a40 }), throneWall: clay(0x7a1420, 0.8, null, { emissive: 0x200408 }), carpet: clay(0xa0121e, 1), yellow: clay(0xf2d24a, 0.85, null, { emissive: 0x2a2208 }), purple: clay(0x4a2a70, 0.85, null, { emissive: 0x100818 }),
      glass: new THREE.MeshPhysicalMaterial({ color: 0xdff2ff, transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0, depthWrite: false, side: THREE.DoubleSide }),
      path: new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.32, roughness: 0.1, emissive: 0x334455, depthWrite: false }) };
    for (const k of ['pink', 'lav', 'cream', 'red', 'blue', 'gold', 'iron', 'tin', 'black', 'yellow', 'white']) MATS[k].fog = false; // the castle is a landmark: it doesn't fade into the haze
    if (!G.l94grass) { const t = new THREE.TextureLoader().load(new URL('./textures/l94_grass.jpg', import.meta.url).href); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; G.l94grass = t; }
    MATS.ground = new THREE.MeshStandardMaterial({ color: 0xf0fff0, roughness: 1, map: G.l94grass, normalMap: G.TX.grassN || null }); // the field's grass
    return MATS;
  }

  // the hills: a sheet that follows you, lifted by hillH
  let terrain = null, terr = { cx: 1e9, cz: 1e9 };
  function buildTerrain() {
    const S = 360, N = G.mobile ? 90 : 150, g = new THREE.PlaneGeometry(S, S, N, N); g.rotateX(-Math.PI / 2);
    const m = mats().ground.clone(); const tx = m.map ? m.map.clone() : null; if (tx) { tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.repeat.set(90, 90); tx.needsUpdate = true; m.map = tx; } M.groundTex = tx;
    terrain = new THREE.Mesh(g, m); terrain.receiveShadow = true; terrain.userData.base = Float32Array.from(g.attributes.position.array); M.group.add(terrain);
  }
  function updateTerrain(px, pz) {
    const step = 18, cx = Math.round(px / step) * step, cz = Math.round(pz / step) * step;
    if (cx === terr.cx && cz === terr.cz) return; terr.cx = cx; terr.cz = cz;
    const p = terrain.geometry.attributes.position, b = terrain.userData.base;
    for (let k = 0; k < p.count; k++) { const x = b[k * 3] + cx, z = b[k * 3 + 2] + cz; p.setXYZ(k, x, hillH(x, z) - 0.03, z); }
    p.needsUpdate = true; terrain.geometry.computeVertexNormals(); terrain.geometry.computeBoundingSphere();
    if (M.groundTex) M.groundTex.offset.set(0, 0);
  }
  // out in the fields: furniture, rooms with walls missing, small houses, water towers
  function buildFields() {
    const K = Kit(), T = mats(), { box, cyl, cone, sph } = geo(), rnd = ((s) => () => (s = (s * 16807) % 2147483647) / 2147483647)(9301 + (G.seed() % 1000));
    const spot = (rMin, rMax) => { for (let t = 0; t < 40; t++) { const a = rnd() * TAU, r = rMin + rnd() * (rMax - rMin), x = Math.cos(a) * r, z = Math.sin(a) * r; if (Math.hypot(x - M.C.x, z - M.C.z) > 60) return [x, z]; } return [rMin, 0]; };
    // water towers
    for (let q = 0; q < 3; q++) { const [x, z] = spot(120, 190), y = hillH(x, z);
      for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) K.add(T.iron, cyl, x + dx * 0.8, y + 7, z + dz * 0.8, dx * 0.04, 0, -dz * 0.04, 0.18, 14, 0.18);
      K.add(T.tin, cyl, x, y + 16, z, 0, 0, 0, 4, 5, 4); K.add(T.red, cone, x, y + 19.6, z, 0, 0, 0, 4.4, 2.4, 4.4); K.add(T.iron, cyl, x, y + 13.4, z, 0, 0, 0, 4.2, 0.25, 4.2); }
    // furniture standing in the grass as if the room had been taken away from round it
    const sets = ['sofa', 'bed', 'table', 'wardrobe', 'lamp', 'clock', 'bath', 'bookcase', 'radio', 'chair'];
    const fb = { box: (mat, x, y, z, w, h, d, ry = 0) => K.add(mat, box, x, y, z, 0, ry, 0, w, h, d) };
    for (let q = 0; q < 26; q++) { const [x, z] = spot(52, 200), y = hillH(x, z), ry = rnd() * TAU, what = sets[q % sets.length]; fieldThing(K, fb, what, x, y, z, ry); }
    // rooms on the hills with walls missing: a corner of wallpaper, a window frame, a floor, furniture
    for (let q = 0; q < 8; q++) { const [x, z] = spot(60, 170), y = hillH(x, z), ry = rnd() * TAU, c = Math.cos(ry), s = Math.sin(ry), W = (a, b) => [x + a * c + b * s, z - a * s + b * c];
      let p = W(0, 0); K.add(T.plank, box, p[0], y + 0.05, p[1], 0, ry, 0, 4.4, 0.1, 4.4);
      p = W(0, -2.15); K.add(T.paper, box, p[0], y + 1.45, p[1], 0, ry, 0, 4.4, 2.8, 0.12); p = W(-2.15, 0); K.add(T.paper, box, p[0], y + 1.45, p[1], 0, ry, 0, 0.12, 2.8, 4.4);
      p = W(0.6, -2.08); K.add(T.white, box, p[0], y + 1.6, p[1], 0, ry, 0, 1.2, 1.3, 0.06); K.add(T.glassD || T.black, box, p[0], y + 1.6, p[1], 0, ry, 0, 1.05, 1.15, 0.065);
      p = W(-1.2, -2.07); K.add(T.gold, box, p[0], y + 1.7, p[1], 0, ry, 0, 0.7, 0.5, 0.04);
      const w2 = W(0.6, 0.5); fieldThing(K, fb, ['sofa', 'bed', 'table'][q % 3], w2[0], y + 0.1, w2[1], ry); const w3 = W(-1.4, -1.2); fieldThing(K, fb, 'lamp', w3[0], y + 0.1, w3[1], ry); }
    // small houses scattered on the hills (only if the field's own houses couldn't load)
    if (!(G.fieldHouse && FIELD.houses.length)) for (let q = 0; q < 16; q++) { const [x, z] = spot(60, 230), y = hillH(x, z), ry = rnd() * TAU, w = 4 + rnd() * 2;
      K.add(T.wall, box, x, y + 1.6, z, 0, ry, 0, w, 3.4, w); K.add(T.roof, cone, x, y + 4.6, z, 0, ry + Math.PI / 4, 0, w * 0.82, 2.6, w * 0.82);
      for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) { const dx = Math.sin(ry + a) * (w / 2 + 0.01), dz = Math.cos(ry + a) * (w / 2 + 0.01); K.add(T.black, box, x + dx, y + 1.9, z + dz, 0, ry + a, 0, 0.8, 1.0, 0.04); } }
    // lollipop trees dotted over the hills
    for (let q = 0; q < 50; q++) { const [x, z] = spot(52, 240), y = hillH(x, z), s = 0.8 + rnd() * 0.7; K.add(T.wood, cyl, x, y + 1.3 * s, z, 0, 0, 0, 0.18 * s, 2.6 * s, 0.18 * s); K.add(T.green, sph, x, y + 3.2 * s, z, 0, 0, 0, 1.5 * s, 1.4 * s, 1.5 * s); }
    const g = new THREE.Group(); K.build(g); M.group.add(g); M.fields = g;
  }
  // the field's houses: hundreds of the same little house, set down crooked all over the hills, exactly where the field has them
  // (not in the town or round the castle's mountain). One instanced mesh per material; each house is a round obstacle.
  function buildFieldHouses() {
    const src = G.fieldHouse; if (!src || !FIELD.houses.length) return;
    const keep = FIELD.houses.filter((h, k) => Math.hypot(h[0], h[1]) > TOWN_R + 8 && Math.hypot(h[0] - M.C.x, h[1] - M.C.z) > 9 && (!G.mobile || k % 2 === 0));
    const T = mats(), parts = []; src.updateMatrixWorld(true); src.traverse((o) => { if (o.isMesh) parts.push(o); });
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
    for (const h of keep) { const key = Math.floor(h[0] / cs) + ',' + Math.floor(h[1] / cs); let a = M.round.get(key); if (!a) M.round.set(key, (a = [])); a.push({ x: h[0], z: h[1], r: 1.75 * h[7] / 1.68, y1: hillH(h[0], h[1]) + h[2] + 4.5 * h[7] / 1.68 }); }
  }
  // the way out: one of the field's houses, standing straight, its door open on warm light and facing the town
  function buildExitHouse() {
    const src = G.fieldHouse, x = M.C.x, z = M.C.z, y = hillH(x, z), face = Math.atan2(-x, -z), g = new THREE.Group(); g.position.set(x, y - 0.25, z); g.rotation.y = face;
    if (src) { const h = src.clone(true); h.scale.setScalar(1.68); h.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; const c = o.material.color, dark = c && c.r + c.g + c.b < 0.1; o.material = dark ? new THREE.MeshStandardMaterial({ color: 0x0d0d14, roughness: 0.25 }) : new THREE.MeshStandardMaterial({ color: c ? c.clone() : 0xffffff, roughness: 0.85 }); } }); g.add(h); }
    else { const { box } = geo(); const w = new THREE.Mesh(box, mats().wall); w.scale.set(3.8, 3.6, 3.8); w.position.y = 1.8; g.add(w); }
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 2.05), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.4, 2.1), toneMapped: false })); glow.position.set(0, 1.27, 1.9); g.add(glow);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.3, 0.08), new THREE.MeshStandardMaterial({ color: 0xf4f0e6, roughness: 0.8 })); frame.position.set(0, 1.27, 1.87); g.add(frame);
    const pl = new THREE.PointLight(0xffe8c8, 6, 10, 1.6); pl.position.set(0, 1.6, 2.6); g.add(pl);
    M.group.add(g); M.exitHouse = g;
    const key = Math.floor(x / cs) + ',' + Math.floor(z / cs); let a = M.round.get(key); if (!a) M.round.set(key, (a = [])); a.push({ x, z, r: 1.75, y1: y + 5 });
  }
  function fieldThing(K, fb, what, x, y, z, ry) {
    const T = mats(), c = Math.cos(ry), s = Math.sin(ry), W = (a, b) => [x + a * c + b * s, z - a * s + b * c], B = (mat, a, b, yy, w, h, d) => { const p = W(a, b); fb.box(mat, p[0], y + yy, p[1], w, h, d, ry); };
    switch (what) {
      case 'sofa': B(T.sofa, 0, 0, 0.25, 1.9, 0.4, 0.85); B(T.sofa, 0, -0.35, 0.65, 1.9, 0.6, 0.2); B(T.sofa, -0.9, 0, 0.5, 0.2, 0.5, 0.85); B(T.sofa, 0.9, 0, 0.5, 0.2, 0.5, 0.85); break;
      case 'bed': B(T.wood, 0, 0, 0.3, 1.5, 0.25, 2); B(T.white, 0, 0, 0.5, 1.4, 0.2, 1.9); B(T.sofa, 0, 0.3, 0.62, 1.42, 0.06, 1.3); B(T.wood, 0, -1, 0.6, 1.55, 1.2, 0.08); break;
      case 'table': B(T.wood, 0, 0, 0.74, 1.3, 0.06, 0.9); for (const [a, b] of [[-0.58, -0.38], [0.58, -0.38], [-0.58, 0.38], [0.58, 0.38]]) B(T.wood, a, b, 0.36, 0.06, 0.72, 0.06); B(T.white, 0, 0, 0.78, 1.32, 0.01, 0.92); break;
      case 'wardrobe': B(T.wood, 0, 0, 1, 1.2, 2, 0.65); B(T.gold, 0.08, 0.33, 1.05, 0.04, 0.12, 0.02); break;
      case 'lamp': B(T.iron, 0, 0, 0.8, 0.05, 1.6, 0.05); B(T.cream, 0, 0, 1.6, 0.45, 0.35, 0.45); break;
      case 'clock': B(T.wood, 0, 0, 1, 0.5, 2, 0.35); B(T.white, 0, 0.18, 1.6, 0.34, 0.34, 0.02); break;
      case 'bath': B(T.white, 0, 0, 0.32, 0.8, 0.56, 1.7); break;
      case 'bookcase': B(T.wood, 0, 0, 1, 1, 2, 0.32); for (let q = 0; q < 4; q++) B(T.red, 0, 0.03, 0.3 + q * 0.45, 0.9, 0.3, 0.24); break;
      case 'radio': B(T.wood, 0, 0, 0.55, 0.64, 1.1, 0.4); B(T.cream, 0, 0.205, 0.75, 0.44, 0.44, 0.01); break;
      case 'chair': B(T.wood, 0, 0, 0.45, 0.45, 0.06, 0.45); B(T.wood, 0, -0.2, 0.75, 0.45, 0.6, 0.04); break;
    }
  }

  /* ================= the castle ================= */
  // Castle-local coordinates: u across, v away from the town; floor at y = 0 here, 27 m up in the world.
  const CFLOOR = 27, CH = 14, PLAT_R = 17, CONE_R = 46, PLAT_H = 26;
  const ROOMS = [
    { id: 'hall', u0: -2, u1: 2, v0: -14, v1: 0, h: 4.2, wall: 'stripes', floor: 'check', ceil: 'purple' },
    { id: 'pit', u0: -14, u1: -2, v0: -14, v1: 0, h: 6, wall: 'sky', floor: 'rubber', ceil: 'sky' },
    { id: 'play', u0: -14, u1: -2, v0: 0, v1: 14, h: 7, wall: 'yellow', floor: 'rubber', ceil: 'sky' },
    { id: 'studio', u0: -2, u1: 4, v0: 2, v1: 14, h: 5, wall: 'studio', floor: 'plank', ceil: 'studio' },
    { id: 'throne', u0: 4, u1: 14, v0: -14, v1: 14, h: 12, wall: 'throneWall', floor: 'carpet', ceil: 'throneWall' },
  ];
  // openings: on the boundary between rooms (or to outside), as [axis 'u'|'v', at, from, to]
  const DOORS = [['v', -14, -1.4, 1.4], ['u', -2, -9, -6.5], ['v', 0, -9.5, -6.5], ['u', -2, 7, 9.5], ['u', 4, 9, 11.5], ['u', 14, -1.2, 1.2]];
  const EXIT_DOOR = DOORS[5];
  function wallSegs() { // every room's walls as segments, with the door gaps cut out
    const segs = [];
    for (const R of ROOMS) for (const [ax, at, a0, a1] of [['v', R.v0, R.u0, R.u1], ['v', R.v1, R.u0, R.u1], ['u', R.u0, R.v0, R.v1], ['u', R.u1, R.v0, R.v1]]) {
      let parts = [[a0, a1]];
      for (const [dax, dat, d0, d1] of DOORS) if (dax === ax && Math.abs(dat - at) < 0.01) parts = parts.flatMap(([p0, p1]) => (d1 <= p0 || d0 >= p1 ? [[p0, p1]] : [[p0, d0], [d1, p1]].filter(([q0, q1]) => q1 - q0 > 0.01)));
      for (const [p0, p1] of parts) segs.push({ ax, at, p0, p1, R });
    }
    return segs;
  }
  let SEGS = null;
  const toLocal = (x, z) => { const dx = x - M.C.x, dz = z - M.C.z; return [dx * M.C.c - dz * M.C.s, dx * M.C.s + dz * M.C.c]; };
  const toWorld = (u, v) => [M.C.x + u * M.C.c + v * M.C.s, M.C.z - u * M.C.s + v * M.C.c];
  function buildCastle() {
    const T = mats(), { box, cyl, cone, sph, hemi } = geo(), cg = new THREE.Group(); cg.position.set(M.C.x, CFLOOR, M.C.z); cg.rotation.y = M.C.th; M.group.add(cg); M.castle = cg;
    const K = Kit(), KI = Kit();
    // outside: pink walls, crenellations, four lilac towers with red cones and flags, a tall cream keep with a blue spire
    const OW = 14.6;
    for (const [x, z, w, d] of [[0, -OW, 2 * OW, 1.2], [0, OW, 2 * OW, 1.2], [-OW, 0, 1.2, 2 * OW], [OW, 0, 1.2, 2 * OW]]) {
      if (z === -OW) { K.add(T.pink, box, -(OW + 1.5) / 2 - 0.1, CH / 2 - 0.5, z, 0, 0, 0, OW - 1.3, CH + 1, 1.2); K.add(T.pink, box, (OW + 1.5) / 2 + 0.1, CH / 2 - 0.5, z, 0, 0, 0, OW - 1.3, CH + 1, 1.2); K.add(T.pink, box, 0, CH - 4, z, 0, 0, 0, 3.2, 9, 1.2); }
      else K.add(T.pink, box, x, CH / 2 - 0.5, z, 0, 0, 0, w, CH + 1, d);
      const n = Math.round(Math.max(w, d) / 1.6); for (let q = 0; q < n; q++) { const t = (q + 0.5) / n - 0.5; K.add(T.pink, box, w > d ? x + t * w : x, CH + 0.9, w > d ? z : z + t * d, 0, 0, 0, w > d ? 0.8 : 1.3, 1.2, w > d ? 1.3 : 0.8); }
    }
    K.add(T.pink, box, 0, -1.2, 0, 0, 0, 0, 2 * OW + 1, 2.4, 2 * OW + 1); // the underside it floats on
    K.add(T.cream, cone, 0, -6, 0, Math.PI, 0, 0, 13, 9, 13); // and a rocky keel beneath it
    for (const [x, z] of [[-OW, -OW], [OW, -OW], [-OW, OW], [OW, OW]]) { K.add(T.lav, cyl, x, 10, z, 0, 0, 0, 3.4, 24, 3.4); K.add(T.red, cone, x, 25.5, z, 0, 0, 0, 4.2, 7, 4.2); K.add(T.iron, cyl, x, 30, z, 0, 0, 0, 0.08, 3, 0.08); K.add(T.yellow, box, x + 0.75, 30.9, z, 0, 0, 0, 1.4, 0.8, 0.04);
      for (let q = 0; q < 6; q++) { const a = (q / 6) * TAU; K.add(T.black, box, x + Math.sin(a) * 3.41, 12 + (q % 2) * 5, z + Math.cos(a) * 3.41, 0, a, 0, 0.6, 1.2, 0.05); } }
    K.add(T.cream, cyl, 9, 19, 0, 0, 0, 0, 4.5, 14, 4.5); K.add(T.blue, cone, 9, 30, 0, 0, 0, 0, 5.4, 9, 5.4); // the keep stands over the throne room
    K.add(T.gold, sph, 9, 34.8, 0, 0, 0, 0, 0.6, 0.6, 0.6);
    // the gate: an arch with the portcullis drawn up and a glass bridge to the mountain top
    K.add(T.iron, box, 0, 4.6, -OW - 0.4, 0, 0, 0, 3.2, 0.5, 0.2); for (let q = 0; q < 7; q++) K.add(T.iron, box, -1.35 + q * 0.45, 5.2, -OW - 0.4, 0, 0, 0, 0.08, 1.4, 0.08);
    K.add(T.gold, box, 0, 5.6, -OW - 0.62, 0, 0, 0, 2.2, 0.5, 0.06);
    KI.add(T.path, box, 0, -0.55, -OW - 2.6, 0, 0, 0, 3, 0.2, 5);
    // inside: each room's walls (with door gaps), floor and ceiling
    SEGS = wallSegs();
    for (const S of SEGS) {
      const R = S.R, len = S.p1 - S.p0, mid = (S.p0 + S.p1) / 2, mat = T[R.wall], inward = S.ax === 'v' ? (S.at === R.v0 ? 1 : -1) : (S.at === R.u0 ? 1 : -1);
      if (R.id === 'hall') { // the funhouse: the walls swell and sag like something breathing
        const g = new THREE.PlaneGeometry(len, R.h, Math.max(2, Math.round(len * 3)), 10), p = g.attributes.position;
        for (let k = 0; k < p.count; k++) { const a = p.getX(k), y = p.getY(k); p.setZ(k, 0.28 * Math.sin((a + mid) * 0.9 + y * 0.8) * Math.sin((y / R.h) * Math.PI)); }
        g.computeVertexNormals();
        if (S.ax === 'v') KI.add(mat, g, mid, R.h / 2, S.at + inward * 0.05, 0, inward > 0 ? 0 : Math.PI, 0); else KI.add(mat, g, S.at + inward * 0.05, R.h / 2, mid, 0, inward > 0 ? Math.PI / 2 : -Math.PI / 2, 0);
      } else if (S.ax === 'v') KI.add(mat, box, mid, R.h / 2, S.at + inward * 0.06, 0, 0, 0, len, R.h, 0.12); else KI.add(mat, box, S.at + inward * 0.06, R.h / 2, mid, 0, 0, 0, 0.12, R.h, len);
      // over a door, the wall carries on above the opening
    }
    for (const [ax, at, d0, d1] of DOORS) { const R = ROOMS.find((r) => (ax === 'v' ? Math.abs(r.v0 - at) < 0.01 || Math.abs(r.v1 - at) < 0.01 : Math.abs(r.u0 - at) < 0.01 || Math.abs(r.u1 - at) < 0.01)); const top = Math.max(...ROOMS.filter((r) => (ax === 'v' ? (r.v0 === at || r.v1 === at) : (r.u0 === at || r.u1 === at))).map((r) => r.h));
      const mid = (d0 + d1) / 2, w = d1 - d0; if (ax === 'v') KI.add(T.cream, box, mid, (3.3 + top) / 2, at, 0, 0, 0, w, top - 3.3, 0.3); else KI.add(T.cream, box, at, (3.3 + top) / 2, mid, 0, 0, 0, 0.3, top - 3.3, w);
      // a frame round each door, leaning: nothing in here is quite square
      if (ax === 'v') { KI.add(T.gold, box, d0, 1.65, at, 0, 0, 0.06, 0.18, 3.4, 0.34); KI.add(T.gold, box, d1, 1.65, at, 0, 0, -0.04, 0.18, 3.4, 0.34); } else { KI.add(T.gold, box, at, 1.65, d0, 0.05, 0, 0, 0.34, 3.4, 0.18); KI.add(T.gold, box, at, 1.65, d1, -0.06, 0, 0, 0.34, 3.4, 0.18); } }
    for (const R of ROOMS) { const w = R.u1 - R.u0, d = R.v1 - R.v0, cu = (R.u0 + R.u1) / 2, cv = (R.v0 + R.v1) / 2;
      const fl = new THREE.PlaneGeometry(w, d); fl.rotateX(-Math.PI / 2); const uv = fl.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * w / 2, uv.getY(k) * d / 2);
      KI.add(T[R.floor], fl, cu, 0.01, cv); KI.add(T[R.ceil], box, cu, R.h + 0.1, cv, 0, 0, 0, w, 0.2, d); }
    // the rooms' contents
    playRoom(KI, T, geo()); studioRoom(KI, T, geo()); throneRoom(KI, T, geo()); hallRoom(KI, T, geo());
    K.build(cg); KI.build(cg, false);
    ballPit(cg, T);
    // light inside: bright and flat like a set, from lamps you can see
    const lamp = (u, v, y, col, I, d) => { const l = new THREE.PointLight(col, I, d, 1.6); l.position.set(u, y, v); cg.add(l); return l; };
    M.castleLights = [lamp(0, -7, 3.6, 0xfff0d0, 12, 14), lamp(-8, -7, 5, 0xe8f4ff, 14, 16), lamp(-8, 7, 6, 0xfff2b0, 14, 16), lamp(1, 8, 4, 0xffe0b0, 10, 12), lamp(9, 0, 10, 0xffc890, 30, 26)];
    // the glass mountain under it, and steps of brighter glass up its face toward the gate
    const mg = new THREE.Group(); mg.position.set(M.C.x, 0, M.C.z); mg.rotation.y = M.C.th; M.group.add(mg); M.mountain = mg;
    const prof = []; for (let q = 0; q <= 24; q++) { const r = CONE_R - (CONE_R - PLAT_R) * (q / 24); prof.push(new THREE.Vector2(r, coneH(r))); } prof.push(new THREE.Vector2(0, PLAT_H));
    const lathe = new THREE.LatheGeometry(prof, 40); const mm = new THREE.Mesh(lathe, T.glass); mm.renderOrder = 2; mg.add(mm);
    const rim = new THREE.Mesh(new THREE.LatheGeometry(prof, 40), new THREE.MeshBasicMaterial({ color: 0xbfe6ff, wireframe: true, transparent: true, opacity: 0.08, depthWrite: false })); mg.add(rim);
    const SK = Kit(); for (let q = 0; q < 30; q++) { const r = CONE_R - 1 - q * ((CONE_R - PLAT_R) / 30), v = -r; SK.add(T.path, box, 0, coneH(r) + 0.05, v, 0, 0, 0, 2.2, 0.12, 0.9); } SK.build(mg, false);
  }
  const coneH = (r) => (r <= PLAT_R ? PLAT_H : r >= CONE_R ? 0 : PLAT_H * (CONE_R - r) / (CONE_R - PLAT_R));
  function hallRoom(K, T, g) { // mirrors at the far end, balloons on strings, a painted grin over the way in
    for (const v of [-11, -7, -3]) { K.add(T.gold, g.box, -1.85, 1.4, v, 0, 0, 0, 0.1, 2.2, 1.0); K.add(T.tin, g.box, -1.82, 1.4, v, 0, 0, 0, 0.06, 2.0, 0.85); }
    for (let q = 0; q < 6; q++) { const u = -1.2 + (q % 3) * 1.2, v = -12 + Math.floor(q / 3) * 7; K.add(T.ball[q % 6], g.sph, u, 3.4, v, 0, 0, 0, 0.3, 0.38, 0.3); K.add(T.white, g.cyl, u, 2.6, v, 0, 0, 0, 0.005, 1.5, 0.005); }
  }
  function playRoom(K, T, g) { // a slide, a climbing frame, a roundabout and swings, all a size too big
    K.add(T.red, g.box, -11, 1.8, 10, -0.55, 0, 0, 1.0, 0.08, 4.4); for (const s of [-0.5, 0.5]) K.add(T.yellow, g.box, -11 + s, 2.0, 10, -0.55, 0, 0, 0.08, 0.4, 4.4);
    K.add(T.yellow, g.box, -11, 1.75, 12.3, 0, 0, 0, 1.2, 3.5, 0.1); for (let q = 0; q < 7; q++) K.add(T.iron, g.cyl, -11, 0.4 + q * 0.45, 12.6, 0, 0, Math.PI / 2, 0.03, 1.0, 0.03);
    for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) { K.add(T.blue, g.cyl, -7 + a * 0.9, 1.4, 3 + b * 0.9, 0, 0, 0, 0.04, 2.8, 0.04); } for (let y = 0; y < 3; y++) for (let a = 0; a < 4; a++) { K.add(T.blue, g.cyl, -7 + a * 0.9, 0.9 + y * 0.9, 4.35, Math.PI / 2, 0, 0, 0.035, 2.7, 0.035); K.add(T.blue, g.cyl, -5.65, 0.9 + y * 0.9, 3 + a * 0.9, 0, 0, Math.PI / 2, 0.035, 2.7, 0.035); }
    K.add(T.iron, g.box, -6, 4.2, 10.5, 0, 0, 0, 4, 0.15, 0.15); for (const u of [-7.9, -4.1]) K.add(T.iron, g.cyl, u, 2.1, 10.5, 0, 0, 0, 0.06, 4.2, 0.06);
    for (const u of [-7, -5]) { K.add(T.iron, g.cyl, u - 0.2, 2.9, 10.5, 0, 0, 0, 0.01, 2.6, 0.01); K.add(T.iron, g.cyl, u + 0.2, 2.9, 10.5, 0, 0, 0, 0.01, 2.6, 0.01); K.add(T.red, g.box, u, 1.6, 10.5, 0, 0, 0, 0.6, 0.06, 0.3); }
    M.roundabout = { u: -9, v: 3.5 };
  }
  function studioRoom(K, T, g) { // an animation studio: a camera on a tripod, lamps, desks with drawings, and a model of the town under the lens
    K.add(T.wood, g.box, 1, 0.9, 10, 0, 0, 0, 3.6, 0.1, 2.4); for (const [a, b] of [[-0.7, 8.9], [2.7, 8.9], [-0.7, 11.1], [2.7, 11.1]]) K.add(T.wood, g.box, a, 0.45, b, 0, 0, 0, 0.08, 0.9, 0.08);
    for (let q = 0; q < 14; q++) { const u = -0.4 + (q % 5) * 0.65, v = 9.2 + Math.floor(q / 5) * 0.7, s = 0.12 + (q % 3) * 0.03; K.add(T.wall, g.box, u, 0.95 + s / 2, v, 0, q * 0.3, 0, s * 1.2, s, s); K.add(T.roof, g.cone, u, 0.95 + s + s * 0.35, v, 0, q * 0.3 + Math.PI / 4, 0, s * 0.95, s * 0.7, s * 0.95); }
    K.add(T.pink, g.cyl, 2.2, 1.15, 10.6, 0, 0, 0, 0.18, 0.4, 0.18); K.add(T.glass, g.cone, 2.2, 0.98, 10.6, Math.PI, 0, 0, 0.35, 0.12, 0.35); // the castle, tiny, on its glass hill
    for (const [a, b, ry] of [[1, 5.5, 0], [-1, 4.5, 0.6]]) { for (let q = 0; q < 3; q++) { const t = (q / 3) * TAU; K.add(T.iron, g.cyl, a + Math.cos(t) * 0.4, 0.8, b + Math.sin(t) * 0.4, Math.sin(t) * 0.35, 0, -Math.cos(t) * 0.35, 0.025, 1.7, 0.025); } }
    K.add(T.black, g.box, 1, 1.75, 5.5, 0, 0, 0, 0.45, 0.4, 0.7); K.add(T.black, g.cyl, 1, 2.15, 5.3, Math.PI / 2, 0, 0, 0.28, 0.08, 0.28); K.add(T.black, g.cyl, 1, 2.15, 5.85, Math.PI / 2, 0, 0, 0.28, 0.08, 0.28); K.add(T.tin, g.cyl, 1, 1.75, 6.0, Math.PI / 2, 0, 0, 0.12, 0.3, 0.12);
    K.add(T.tin, g.cone, -1, 2.1, 4.5, -0.6, 0.6, 0, 0.35, 0.45, 0.35);
    for (let q = 0; q < 5; q++) K.add(T.white, g.box, 3.92, 2.4, 3 + q * 2, 0, 0, 0, 0.02, 1.2, 1.6); // storyboards pinned along the wall
  }
  function throneRoom(K, T, g) { // the King's hall: a long red carpet, gold pillars, banners, and the throne in front of the way out
    K.add(T.carpet, g.box, 9, 0.03, 0, 0, 0, 0, 2.4, 0.04, 26);
    for (const v of [-11, -6, 6, 11]) for (const u of [5.8, 12.2]) { K.add(T.gold, g.cyl, u, 6, v, 0, 0, 0, 0.45, 12, 0.45); }
    for (const v of [-9, -3, 3, 9]) K.add(T.yellow, g.box, 13.85, 7, v, 0, 0, 0, 0.05, 4, 1.6);
    K.add(T.gold, g.box, 12.3, 0.4, 0, 0, 0, 0, 2.6, 0.8, 4.2); K.add(T.gold, g.box, 13.1, 3.5, 0, 0, 0, 0, 0.6, 6, 3.6); K.add(T.red, g.box, 12.4, 1.25, 0, 0, 0, 0, 1.6, 0.4, 2.6); // throne
    for (const s of [-1, 1]) { K.add(T.gold, g.box, 12.3, 1.9, s * 1.6, 0, 0, 0, 1.6, 1.0, 0.3); K.add(T.gold, g.sph, 13.1, 6.8, s * 1.3, 0, 0, 0, 0.4, 0.4, 0.4); }
    // the way out, behind the throne: a door standing open on white light
    K.add(T.white, g.box, 13.95, 1.6, 0, 0, 0, 0, 0.05, 3.2, 2.4);
  }
  function ballPit(cg, T) { // the pit: thousands of bright plastic balls up to your knees
    const n = G.mobile ? 1400 : 4200, geoB = new THREE.SphereGeometry(0.11, 8, 6), mat = new THREE.MeshStandardMaterial({ roughness: 0.35, vertexColors: false });
    const im = new THREE.InstancedMesh(geoB, mat, n), m4 = new THREE.Matrix4(), col = new THREE.Color(), cols = [0xe8413a, 0x3a7be8, 0xf2c629, 0x44c45a, 0xf28a2a, 0xc04fd8];
    for (let q = 0; q < n; q++) { const u = -13.8 + h2(q, 1) * 11.6, v = -13.8 + h2(q, 2) * 13.6, y = 0.1 + h2(q, 3) * 0.5; m4.setPosition(u, y, v); im.setMatrixAt(q, m4); im.setColorAt(q, col.setHex(cols[q % 6])); }
    im.castShadow = false; im.receiveShadow = true; cg.add(im);
  }
  // castle-local colliders: wall segments, the throne, the play equipment
  const PROPS_C = [[11, -2.2, 14, 2.2], [-11.6, 7.6, -10.4, 12.5], [-7.2, 2.8, -5.5, 4.5], [-8.1, 10.3, -3.9, 10.7], [-1, 8.8, 3, 11.2]];
  function castleCollide(u, v, r) {
    for (const S of SEGS) {
      if (S.ax === 'v') { if (u > S.p0 - r && u < S.p1 + r && Math.abs(v - S.at) < r + 0.12) { if (u < S.p0 || u > S.p1) { const ex = u < S.p0 ? S.p0 : S.p1; const d = Math.hypot(u - ex, v - S.at); if (d < r + 0.12) { const k = (r + 0.12) / (d || 1); u = ex + (u - ex) * k; v = S.at + (v - S.at) * k; } } else v = S.at + Math.sign(v - S.at || 1) * (r + 0.12); } }
      else { if (v > S.p0 - r && v < S.p1 + r && Math.abs(u - S.at) < r + 0.12) { if (v < S.p0 || v > S.p1) { const ey = v < S.p0 ? S.p0 : S.p1; const d = Math.hypot(u - S.at, v - ey); if (d < r + 0.12) { const k = (r + 0.12) / (d || 1); u = S.at + (u - S.at) * k; v = ey + (v - ey) * k; } } else u = S.at + Math.sign(u - S.at || 1) * (r + 0.12); } }
    }
    for (const [a0, b0, a1, b1] of PROPS_C) if (u > a0 - r && u < a1 + r && v > b0 - r && v < b1 + r) { const dl = u - (a0 - r), dr = a1 + r - u, db = v - (b0 - r), df = b1 + r - v, m = Math.min(dl, dr, db, df); if (m === dl) u = a0 - r; else if (m === dr) u = a1 + r; else if (m === db) v = b0 - r; else v = b1 + r; }
    return [u, v];
  }

  /* ================= setup ================= */
  function setup(exitCell) {
    M.lamps = []; M.speakers = []; M.hide = []; M.props.clear(); M.round = new Map(); M.kingT = -1; M.inCastle = false; M.music = 0;
    const cx = (exitCell.i + 0.5) * cs, cz = (exitCell.j + 0.5) * cs, th = Math.atan2(cx, cz);
    M.C = { x: cx, z: cz, th, s: Math.sin(th), c: Math.cos(th) }; CAS.x = CAS.z = 1e9; U.casP.value.set(1e9, 1e9, 0); // M.C: the house that leads out
    if (M.group) { G.scene.remove(M.group); M.group.traverse((o) => { o.geometry?.dispose?.(); }); }
    M.group = new THREE.Group(); G.scene.add(M.group);
    buildTerrain(); buildFields(); buildFieldHouses(); buildExitHouse(); updateTerrain(G.player.x, G.player.z);
    ensureAnims(); M.anims = []; M.robots = []; M.king = null; M.castle = null;
    M.built = true; M.group.visible = true;
  }
  function hide(on) { if (M.group) M.group.visible = !!on; if (HM) HM.group.visible = !!on; }

  /* ================= what's under you ================= */
  function castleMode() { return false; } // there is no castle any more
  function floor(x, z) {
    return hillH(x, z);
  }
  function castleFloorUnused(x, z, y = G.player.y) { // kept for reference: the castle and its glass mountain were removed
    const base = hillH(x, z);
    if (!M.built) return base;
    const r = Math.hypot(x - M.C.x, z - M.C.z); if (r >= CONE_R) return base;
    const [u, v] = toLocal(x, z);
    if (castleMode(y) && Math.abs(u) < 14 && Math.abs(v) < 14) return CFLOOR;
    if (castleMode(y) && Math.abs(u) < 1.6 && v < -14 && v > -19) return lerp(PLAT_H, CFLOOR, clamp((v + 19) / 5, 0, 1)); // the glass bridge up to the gate
    return Math.max(base, coneH(r));
  }
  // collisions on the ground (town things) or up in the castle
  function collide(x, z, r, y) {
    if (M.built && castleMode(y) && Math.hypot(x - M.C.x, z - M.C.z) < 22) {
      let [u, v] = toLocal(x, z);
      if (Math.abs(u) < 15.5 && Math.abs(v) < 15.5) { [u, v] = castleCollide(u, v, r); return toWorld(u, v); }
      return [x, z];
    }
    const i = Math.floor(x / cs), j = Math.floor(z / cs);
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { const a = M.props.get((i + di) + ',' + (j + dj)); if (!a) continue;
      for (const b of a) if (x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r && y < b.y1) { const dl = x - (b.x0 - r), dr = b.x1 + r - x, db = z - (b.z0 - r), df = b.z1 + r - z, m = Math.min(dl, dr, db, df); if (m === dl) x = b.x0 - r; else if (m === dr) x = b.x1 + r; else if (m === db) z = b.z0 - r; else z = b.z1 + r; } }
    if (M.round) for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { const a = M.round.get((i + di) + ',' + (j + dj)); if (!a) continue; // the field's houses
      for (const b of a) { const dx = x - b.x, dz = z - b.z, d = Math.hypot(dx, dz), m = b.r + r; if (d < m && y < b.y1 && d > 1e-4) { x = b.x + dx / d * m; z = b.z + dz / d * m; } } }
    return [x, z];
  }
  const inPit = (x, z, y) => { if (!castleMode(y)) return false; const [u, v] = toLocal(x, z); return u > -14 && u < -2 && v > -14 && v < 0; };
  function hidden() { const p = G.player; for (const h of M.hide) if (Math.hypot(p.x - h.x, p.z - h.z) < h.r) return true; const i = Math.floor(p.x / cs), j = Math.floor(p.z / cs); return isHouse(i, j) && p.crouch; }

  /* ================= the Animations ================= */
  let HM = null;
  function ensureAnims() { if (HM) return; HM = createHorde(THREE, { max: 12, mobile: G.mobile, designs: ['animation', 'king'] }); G.scene.add(HM.group); }
  function hillSpot(k) { const a = (k / 7) * TAU + 0.4, r = 72 + (k % 3) * 9; let best = null; for (let q = 0; q < 8; q++) { const aa = a + (q - 4) * 0.06, x = Math.cos(aa) * r, z = Math.sin(aa) * r, y = hillH(x, z); if (!best || y > best[2]) best = [x, z, y]; } return best; }
  function updateAnims(dt, n, live) {
    const p = G.player;
    // dusk: they're standing on the hilltops, looking at the town
    if (n > 0.35 && !M.anims.length) for (let k = 0; k < (G.mobile ? 4 : 6); k++) { const [x, z] = hillSpot(k); M.anims.push({ x, z, face: Math.atan2(-x, -z), ph: Math.random() * TAU, state: 'watch', t: 0, seed: Math.random(), tx: 0, tz: 0, path: null, pathT: 0, lastSeen: null, step: 0 }); A.watch = 1; }
    if (n < 0.2 && M.anims.length) M.anims = [];
    if (!live) return;
    for (const a of M.anims) {
      a.t += dt; if (!M.tick) continue; // they only move on the frame: twelve times a second
      const step = 1 / 12;
      if (a.state === 'watch') { if (n > 0.92) a.state = 'hunt'; else continue; }
      const d = Math.hypot(p.x - a.x, p.z - a.z), high = castleMode(p.y), sees = !high && !hidden() && d < 34 && G.los(a.x, a.z, p.x, p.z);
      if (sees) { a.lastSeen = [p.x, p.z]; G.meet && G.meet('animation'); }
      let tx, tz;
      if (sees || (a.lastSeen && Math.hypot(a.lastSeen[0] - a.x, a.lastSeen[1] - a.z) > 1)) { [tx, tz] = sees ? [p.x, p.z] : a.lastSeen; }
      else { // they can't see you, but they know roughly where you are: each picks a spot near you and walks there; hiding makes them lose the thread
        a.wpT = (a.wpT || 0) - step;
        if (!a.wp || a.wpT <= 0 || Math.hypot(a.wp[0] - a.x, a.wp[1] - a.z) < 1.5) { const hid = hidden(), r = hid ? 14 + a.seed * 10 : 4 + a.seed * 8, an = Math.random() * TAU;
          a.wp = [p.x + Math.cos(an) * r, p.z + Math.sin(an) * r]; a.wpT = 6 + Math.random() * 4; a.lastSeen = null; }
        [tx, tz] = a.wp; }
      if (high) { const r = Math.hypot(a.x - M.C.x, a.z - M.C.z); if (r < CONE_R + 3) { tx = a.x; tz = a.z; } else { tx = M.C.x + (a.x - M.C.x) / r * (CONE_R + 4); tz = M.C.z + (a.z - M.C.z) / r * (CONE_R + 4); } } // they wait round the foot of the mountain
      // through the town, by its streets: follow a path of cells when the way is walled
      const ci = Math.floor(a.x / cs), cj = Math.floor(a.z / cs), ti = Math.floor(tx / cs), tj = Math.floor(tz / cs);
      if ((inTown(ci, cj) || inTown(ti, tj)) && (ci !== ti || cj !== tj)) { a.pathT -= step; if (!a.path || a.pathT <= 0) { a.path = G.bfs(ci, cj, ti, tj, 16) || null; a.pathT = 0.5; } if (a.path && a.path.length) { const [ni, nj] = a.path[0]; if (ni === ci && nj === cj) a.path.shift(); else { tx = (ni + 0.5) * cs; tz = (nj + 0.5) * cs; } } }
      const dx = tx - a.x, dz = tz - a.z, dl = Math.hypot(dx, dz), sp = (sees ? 3.7 : 2.3) * step;
      if (dl > 0.05) { a.x += (dx / dl) * Math.min(sp, dl); a.z += (dz / dl) * Math.min(sp, dl); a.face = Math.atan2(dx, dz); a.ph += sp * 2.8; a.moved = true; } else a.moved = false;
      if (a.moved && Math.random() < 0.5) A.stepQ = Math.max(A.stepQ || 0, clamp(1 - d / 30, 0, 1));
      if (d < 0.95 && !hidden() && !high) { G.die('animation'); break; }
    }
  }
  function drawAnims() {
    if (!HM) return; HM.begin(); const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
    for (const a of M.anims) { const y = hillH(a.x, a.z); q.setFromAxisAngle(Y, a.face); s.setScalar(1); m.compose(new THREE.Vector3(a.x, y, a.z), q, s);
      HM.add(0, m, [a.state === 'watch' ? 0 : a.ph, 0, 0, 0.6], [a.seed, a.state === 'watch' ? 0 : 0.35, Math.sin(a.seed * 9) * 0.3, 0.4], [1, 1, 1]); }
    if (M.king && M.built) { const K = M.king, [wx, wz] = toWorld(K.u, K.v); q.setFromAxisAngle(Y, M.C.th + K.face); s.setScalar(2.4); m.compose(new THREE.Vector3(wx, CFLOOR + K.y * (1 - K.stand), wz), q, s);
      HM.add(1, m, [K.ph, 0, 1 - K.stand, K.stand ? 0.9 : 0.2], [0.5, K.stand * 0.8, 0.2 * (1 - K.stand), 0.3], [1, 1, 1]); }
    HM.end(G.time(), 12);
  }

  /* ================= robots in the castle ================= */
  function buildRobots() {
    const list = [], T = mats();
    const make = (u, v, route) => {
      const g = new THREE.Group(), body = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.9, 0.55), T.tin), head = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.45, 0.45), T.tin);
      body.position.y = 1.25; head.position.y = 1.95; g.add(body, head);
      for (const s of [-1, 1]) { const eye = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.03, 12), new THREE.MeshBasicMaterial({ color: 0xff3a2a, toneMapped: false })); eye.rotation.x = Math.PI / 2; eye.position.set(s * 0.13, 2.0, 0.23); g.add(eye);
        const arm = new THREE.Group(); arm.position.set(s * 0.5, 1.6, 0); const am = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.8, 8), T.tin); am.position.y = -0.4; arm.add(am); const claw = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.16), T.iron); claw.position.y = -0.85; arm.add(claw); g.add(arm); g.userData['arm' + s] = arm;
        const leg = new THREE.Group(); leg.position.set(s * 0.2, 0.8, 0); const lm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.8, 0.26), T.iron); lm.position.y = -0.4; leg.add(lm); g.add(leg); g.userData['leg' + s] = leg; }
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.4, 6), T.iron); ant.position.y = 2.38; g.add(ant); const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffd040, toneMapped: false })); bulb.position.y = 2.6; g.add(bulb); g.userData.bulb = bulb;
      const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.02, 14), T.gold); dial.rotation.x = Math.PI / 2; dial.position.set(0, 1.3, 0.29); g.add(dial);
      g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      M.castle.add(g); g.position.set(u, 0, v);
      list.push({ g, u, v, route, wi: 0, ph: 0, chase: 0, face: 0 });
    };
    make(-9, 6, [[-9, 6], [-5, 12], [-12, 2]]); make(0.5, 4, [[0.5, 4], [-1, 12], [3, 12]]); make(10, -8, [[10, -8], [10, -3]]); make(10, 8, [[10, 8], [10, 3]]);
    return list;
  }
  function updateRobots(dt, live) {
    if (!M.robots.length) return; const p = G.player, high = castleMode(p.y); let [pu, pv] = toLocal(p.x, p.z);
    for (const R of M.robots) {
      if (!M.tick || !live) continue; const step = 1 / 12;
      const d = Math.hypot(pu - R.u, pv - R.v), inFront = Math.cos(Math.atan2(pu - R.u, pv - R.v) - R.face) > 0.2;
      if (high && d < 6 && (inFront || d < 2.2)) { if (!R.chase) { A.robot = 1; G.meet && G.meet('robot'); } R.chase = 3; } else R.chase = Math.max(0, R.chase - step);
      let tx, tz; if (R.chase > 0 && high) [tx, tz] = [pu, pv]; else { const w = R.route[R.wi]; [tx, tz] = w; if (Math.hypot(tx - R.u, tz - R.v) < 0.4) R.wi = (R.wi + 1) % R.route.length; }
      const dx = tx - R.u, dz = tz - R.v, dl = Math.hypot(dx, dz), sp = (R.chase ? 2.6 : 1.0) * step;
      if (dl > 0.05) { [R.u, R.v] = castleCollide(R.u + (dx / dl) * Math.min(sp, dl), R.v + (dz / dl) * Math.min(sp, dl), 0.45); R.face = Math.atan2(dx, dz); R.ph += sp * 3; }
      R.g.position.set(R.u, 0, R.v); R.g.rotation.y = R.face;
      const sw = Math.sin(R.ph); R.g.userData['leg1'].rotation.x = sw * 0.5; R.g.userData['leg-1'].rotation.x = -sw * 0.5; R.g.userData['arm1'].rotation.x = (R.chase ? -1.3 : -sw * 0.4); R.g.userData['arm-1'].rotation.x = (R.chase ? -1.3 : sw * 0.4);
      R.g.userData.bulb.material.color.setHex(R.chase && Math.floor(G.time() * 6) % 2 ? 0xff2a1a : 0xffd040);
      if (high && d < 0.85) { G.die('robot'); break; }
    }
  }
  function updateKing(dt, live) {
    const K = M.king, p = G.player; if (!K || !castleMode(p.y)) return;
    const [pu, pv] = toLocal(p.x, p.z);
    if (M.kingT < 0 && pu > 4.6 && Math.abs(pv) < 14) { M.kingT = 0; A.king = 1; G.meet && G.meet('king'); G.toast('The King has noticed you. The way out is behind his throne.', 4); }
    if (M.kingT < 0 || !live) return;
    M.kingT += dt; K.stand = clamp((M.kingT - 0.8) / 1.2, 0, 1);
    if (!M.tick || K.stand < 1) return;
    const step = 1 / 12, dx = pu - K.u, dz = pv - K.v, dl = Math.hypot(dx, dz);
    if (dl > 0.1) { const sp = 1.7 * step; [K.u, K.v] = castleCollide(K.u + (dx / dl) * sp, K.v + (dz / dl) * sp, 0.7); K.face = Math.atan2(dx, dz); K.ph += sp * 2.5; if (Math.random() < 0.6) A.kingStep = 1; }
    if (dl < 1.4) G.die('king');
  }

  /* ================= sound: music from the poles by day, clockwork by night ================= */
  const A = { next: 0, bar: 0, on: false, out: null, stopped: false };
  // a bright little tune in F, oom-pah bass under a reedy melody: two phrases that loop
  const MEL = [[65, 0.5], [69, 0.5], [72, 1], [69, 0.5], [72, 0.5], [77, 1], [76, 0.5], [74, 0.5], [72, 0.5], [70, 0.5], [69, 2], [67, 0.5], [69, 0.5], [70, 1], [72, 0.5], [74, 0.5], [76, 1], [77, 0.5], [76, 0.5], [74, 0.5], [72, 0.5], [77, 2]];
  const BASS = [41, 48, 41, 48, 46, 53, 41, 48, 43, 50, 48, 55, 46, 53, 41, 48];
  const f = (m) => 440 * Math.pow(2, (m - 69) / 12);
  function musicNodes(au) {
    if (A.out) return A.out; const { AC, master, send } = au;
    const horn = AC.createBiquadFilter(); horn.type = 'bandpass'; horn.frequency.value = 1300; horn.Q.value = 0.6; const sh = AC.createWaveShaper(); const cv = new Float32Array(256); for (let q = 0; q < 256; q++) { const x = (q / 255) * 2 - 1; cv[q] = Math.tanh(x * 1.8); } sh.curve = cv;
    const g = AC.createGain(); g.gain.value = 0; horn.connect(sh).connect(g).connect(master); g.connect(send); A.out = { in: horn, g }; return A.out;
  }
  function note(au, freq, t, dur, type, vol) { const { AC } = au, o = AC.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t); const vib = AC.createOscillator(); vib.frequency.value = 5.5; const vg = AC.createGain(); vg.gain.value = freq * 0.006; vib.connect(vg).connect(o.frequency);
    const g = AC.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.015); g.gain.setTargetAtTime(vol * 0.6, t + 0.05, 0.1); g.gain.setTargetAtTime(0, t + dur * 0.85, 0.03); o.connect(g).connect(A.out.in); o.start(t); vib.start(t); o.stop(t + dur + 0.2); vib.stop(t + dur + 0.2); }
  function scheduleMusic(au) {
    const { AC } = au, now = AC.currentTime, beat = 0.27;
    if (!A.nextT || A.nextT < now) A.nextT = now + 0.05;
    while (A.nextT < now + 0.5) { const t0 = A.nextT; let t = t0;
      for (const [m, d] of MEL) { note(au, f(m + 12), t, d * beat, 'square', 0.05); note(au, f(m + 24), t, d * beat * 0.6, 'triangle', 0.025); t += d * beat; }
      const tot = t - t0; for (let q = 0; q < BASS.length; q++) { const tb = t0 + q * (tot / BASS.length); note(au, f(BASS[q]), tb, tot / BASS.length * 0.7, 'triangle', 0.09); if (q % 2) note(au, f(BASS[q] + 16), tb, 0.1, 'square', 0.02); }
      A.nextT = t0 + tot; }
  }
  function sound(dt, n, live) {
    const au = G.audio(); if (!au) return; const { AC } = au, now = AC.currentTime, p = G.player;
    const out = musicNodes(au);
    // by day the music carries round the town from the poles; at nightfall it stops dead
    let near = 1e9; for (const s of M.speakers) near = Math.min(near, Math.hypot(s[0] - p.x, s[2] - p.z));
    const day = n < 0.55 && live;
    if (day) { if (A.stopped) { A.stopped = false; A.nextT = 0; } scheduleMusic(au); out.g.gain.setTargetAtTime(clamp(1.2 - near / 60, 0.12, 1) * 0.55, now, 0.2); }
    else if (!A.stopped && n >= 0.55) { A.stopped = true; out.g.gain.cancelScheduledValues(now); out.g.gain.setValueAtTime(out.g.gain.value, now); out.g.gain.linearRampToValueAtTime(0, now + 0.08); // the needle drags off the record
      const src = AC.createBufferSource(); src.buffer = au.noiseBuf; const bf = AC.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.setValueAtTime(3000, now); bf.frequency.exponentialRampToValueAtTime(300, now + 0.35); const g = AC.createGain(); g.gain.setValueAtTime(0.25, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.4); src.connect(bf).connect(g).connect(au.master); src.start(now); src.stop(now + 0.45);
      G.toast('The music stops.', 2.5); }
    else if (!live) out.g.gain.setTargetAtTime(0, now, 0.1);
    // clockwork: each of them ticks as it walks, a heavy wooden step on the frame
    if (A.stepQ) { const v = A.stepQ; A.stepQ = 0; const o = AC.createOscillator(); o.type = 'square'; o.frequency.setValueAtTime(1800 + Math.random() * 600, now); const g = AC.createGain(); g.gain.setValueAtTime(0.04 * v, now); g.gain.exponentialRampToValueAtTime(0.0005, now + 0.03); o.connect(g).connect(au.master); g.connect(au.send); o.start(now); o.stop(now + 0.04); G.rec('concrete', { vol: 0.35 * v, rate: 0.55 + Math.random() * 0.1, freq: 900 }); }
    if (A.watch) { A.watch = 0; G.rec('whisper', { vol: 0.3, rate: 0.7 }); }
    if (A.robot) { A.robot = 0; const o = AC.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(900, now); o.frequency.setValueAtTime(600, now + 0.15); o.frequency.setValueAtTime(900, now + 0.3); const g = AC.createGain(); g.gain.setValueAtTime(0.06, now); g.gain.linearRampToValueAtTime(0, now + 0.45); o.connect(g).connect(au.master); o.start(now); o.stop(now + 0.5); }
    if (A.kingStep) { A.kingStep = 0; G.rec('boom', { vol: 0.3, rate: 0.6 }); }
    if (A.king) { A.king = 0; G.rec('sting', { vol: 0.6, rate: 0.8 }); }
  }

  /* ================= per frame ================= */
  let tickAcc = 0;
  function update(dt, n, state) {
    if (!M.built) return;
    const live = state === 'play'; M.night = n;
    tickAcc += dt; M.tick = false; if (tickAcc >= 1 / 12) { tickAcc %= 1 / 12; M.tick = true; }
    updateTerrain(G.player.x, G.player.z);
    // the castle's lights burn day and night; the lantern glow on the posts comes from the game's night colour
    M.inCastle = castleMode(G.player.y) && Math.hypot(G.player.x - M.C.x, G.player.z - M.C.z) < 20;
    if (M.inCastle && !M.cp) { M.cp = true; G.toast('Inside the castle. If you are caught now, you come back here.', 3.5); }
    updateAnims(dt, n, live); updateRobots(dt, live); updateKing(dt, live); drawAnims();
    sound(dt, n, live);
  }
  function stop() { M.anims = []; if (HM) { HM.begin(); HM.end(0); } if (A.out) { const au = G.audio(); if (au) A.out.g.gain.setTargetAtTime(0, au.AC.currentTime, 0.05); } A.stopped = true; }
  // the way out, in the castle: world position of the door behind the throne
  function exitPos() { const d = Math.hypot(M.C.x, M.C.z) || 1, x = M.C.x - (M.C.x / d) * 2.05, z = M.C.z - (M.C.z / d) * 2.05; return { x, y: hillH(x, z), z, door: true }; } // just inside the open door
  function gateSpawn() { const [x, z] = toWorld(0, -12); return { x, z, y: CFLOOR, yaw: Math.atan2(-(M.C.s * 1), -(M.C.c * 1)) + 0 }; }

  return { M, U, setup, hide, update, stop, isHouse, houseDoor, street, plaza, tree, decor, floor, collide, inPit, hidden, exitPos, gateSpawn, toLocal, toWorld, castleMode, GLSL: HILL_GLSL, hillH };
}
