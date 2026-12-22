// The game's side of the bounced light: it describes the cells round the player to gi-worker.js, uploads what comes back as a
// 3D texture that wraps round the world, and gives every material the few lines of shader that read it.
import * as THREE from './vendor/three.module.js';
const empty = new THREE.Data3DTexture(new Uint8Array(4), 1, 1, 1); empty.needsUpdate = true;
const noWalls = new THREE.DataTexture(new Uint8Array(4), 1, 1); noWalls.needsUpdate = true;
export const GIU = { giTex: { value: empty }, giWall: { value: noWalls }, giK: { value: 0 }, giDim: { value: new THREE.Vector4(1, 3, 1, 1) }, giY: { value: new THREE.Vector2(0.3, 1) }, giAmb: { value: new THREE.Color(0, 0, 0) }, giCtr: { value: new THREE.Vector3() }, giMin: { value: new THREE.Vector3() } };
export const GI_PARS = `
precision highp sampler3D;
uniform sampler3D giTex; uniform sampler2D giWall; uniform float giK; uniform vec4 giDim; uniform vec2 giY; uniform vec3 giAmb, giCtr, giMin;
// giDim: probes across, probe layers, cells across, cell size
vec3 giLobe(vec3 q, float lobe) { return texture(giTex, vec3(q.x, (lobe * giDim.y + q.y) / (giDim.y * 6.0), q.z)).rgb; }
// where to read the grid for a point: never from the far side of a wall, except through a doorway
vec3 giCoord(vec3 P) {
  float cs = giDim.w; vec2 c = floor(P.xz / cs), l = P.xz - c * cs;
  vec4 w = texelFetch(giWall, ivec2(mod(c, giDim.z)), 0);
  vec2 off = abs(l.yx - 0.5 * cs), open = 1.0 - smoothstep(vec2(0.42), vec2(0.8), off); // x: how far through an east or west doorway, y: a north or south one
  vec4 k = step(0.75, w) + step(0.25, w) * step(w, vec4(0.75)) * (1.0 - open.xxyy);
  l.x = mix(l.x, min(l.x, 0.75 * cs), k.x); l.x = mix(l.x, max(l.x, 0.25 * cs), k.y);
  l.y = mix(l.y, min(l.y, 0.75 * cs), k.z); l.y = mix(l.y, max(l.y, 0.25 * cs), k.w);
  vec2 xz = (c * cs + l) / (cs * giDim.z);
  return vec3(xz.x, clamp((P.y - giY.x) / giY.y + 0.5, 0.5, giDim.y - 0.5), xz.y);
}
vec3 giCube(vec3 q, vec3 n) { vec3 w = n * n; return w.x * giLobe(q, n.x > 0.0 ? 0.0 : 1.0) + w.y * giLobe(q, n.y > 0.0 ? 2.0 : 3.0) + w.z * giLobe(q, n.z > 0.0 ? 4.0 : 5.0); }
`;
// diffuse light from the bumped normal, and a soft sheen from the mirrored direction for tile, metal and wet floors
export const GI_LIGHT = `
if (giK > 0.0) {
  vec3 giN = inverseTransformDirection(nonPerturbedNormal, viewMatrix), giB = inverseTransformDirection(normal, viewMatrix);
  float giF = smoothstep(giCtr.z * 0.8, giCtr.z, max(abs(vWP.x - giCtr.x), abs(vWP.z - giCtr.y)));
  vec3 giQ = giCoord(vWP + giN * 0.06), giE = mix(giCube(giQ, giB), giAmb, giF) + giMin;
  reflectedLight.indirectDiffuse += diffuseColor.rgb * (1.0 - metalnessFactor) * giE * giK * bakeK;
  vec3 giR = reflect(-geometryViewDir, normal); giR = inverseTransformDirection(giR, viewMatrix);
  vec3 giS = mix(giCube(giQ, normalize(mix(giR, giB, material.roughness * 0.6))), giAmb, giF) + vColor.rgb * 0.3;
  reflectedLight.indirectSpecular += giS * EnvironmentBRDF(normal, geometryViewDir, material.specularColor, material.specularF90, material.roughness) * giK * bakeK;
}
`;
export function createGI(G) {
  const st = { on: false, ready: false, gen: 0, worker: null, wait: false, again: false, key: '', ms: 0, NC: 0 };
  let tex = null, walls = null;
  function boot() {
    if (st.worker || !G.supported) return !!st.worker;
    try { st.worker = new Worker(new URL('./gi-worker.js', import.meta.url)); } catch { return false; }
    st.worker.onerror = (e) => { console.warn('Bounce light stopped', e.message); st.on = false; st.dead = true; GIU.giK.value = 0; };
    st.worker.onmessage = ({ data }) => {
      st.wait = false; if (data.gen !== st.gen) { if (st.again) { st.again = false; push(false); } return; }
      const W = st.NC * 2, H = 18;
      if (!tex || tex.image.width !== W) { tex?.dispose(); tex = new THREE.Data3DTexture(data.tex, W, H, W); tex.format = THREE.RGBAFormat; tex.type = THREE.HalfFloatType; tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.wrapS = tex.wrapR = THREE.RepeatWrapping; tex.unpackAlignment = 1; GIU.giTex.value = tex; }
      else tex.image.data = data.tex;
      tex.needsUpdate = true; walls.image.data.set(st.wallData); walls.needsUpdate = true;
      GIU.giAmb.value.setRGB(...data.amb); GIU.giCtr.value.set(st.cx, st.cz, st.NC * st.cs / 2 - st.cs); st.ms = data.ms; st.ready = true;
      if (st.again) { st.again = false; push(false); }
    };
    return true;
  }
  function describe(ci0, cj0, M) { // everything a ray can hit, or a lamp that can light it, in M x M cells
    const cs = G.cs(), n = M * M, wE = new Uint8Array(n), wN = new Uint8Array(n), door = new Float32Array(n * 6), pil = new Float32Array(n), flo = new Float32Array(n), cei = new Float32Array(n), ls = new Int32Array(n), lc = new Int32Array(n), lamp = [];
    for (let b = 0; b < M; b++) for (let a = 0; a < M; a++) {
      const c = b * M + a, i = ci0 + a, j = cj0 + b; pil[c] = G.pillar(i, j);
      for (const k of [0, 1]) { const A = k ? wN : wE; if (G.edge(k, i, j)) A[c] = 1; else { const d = G.door(k, i, j); if (d) { A[c] = 2; door.set([d.o0, d.o1, d.h], c * 6 + k * 3); } } }
      const y = G.heights(i, j); flo[c] = y[0]; cei[c] = y[1]; ls[c] = lamp.length / 10;
      for (const l of G.lamps(i, j)) if (!l.bounce) lamp.push(l.x, l.y, l.z, l.I, l.R, l.r0, l.col[0], l.col[1], l.col[2], l.noLos ? 1 : 0);
      lc[c] = lamp.length / 10 - ls[c];
    }
    return { cs, M, ci: ci0, cj: cj0, wE, wN, door, pil, flo, cei, ls, lc, lamp: new Float32Array(lamp) };
  }
  function push(full, fresh) {
    if (st.wait && !fresh) { st.again = true; st.full = st.full || full; return; }
    const cs = G.cs(), NC = st.NC, [i, j] = st.cell, reach = Math.ceil(G.reach() / cs), pad = Math.ceil(st.maxT / cs) + 1 + reach, ci = i - NC / 2, cj = j - NC / 2;
    const scene = describe(ci - pad, cj - pad, NC + pad * 2); Object.assign(scene, { reach, maxT: st.maxT, y0: st.y0, dy: st.dy, alb: G.albedo(), pi0: ci * 2, pj0: cj * 2 });
    st.cs = cs; st.cx = i * cs; st.cz = j * cs; st.gen++; st.wait = true;
    const wd = st.wallData = new Uint8Array(NC * NC * 4), M = scene.M, val = [0, 255, 128];
    for (let b = 0; b < NC; b++) for (let a = 0; a < NC; a++) { const c = (b + pad) * M + a + pad, wx = ((ci + a) % NC + NC) % NC, wz = ((cj + b) % NC + NC) % NC; wd.set([val[scene.wE[c]] + (G.sky && G.sky(ci + a, cj + b) ? (scene.wE[c] === 1 ? -12 : 12) : 0), val[scene.wE[c - 1]], val[scene.wN[c]], val[scene.wN[c - M]]], (wz * NC + wx) * 4); }
    st.worker.postMessage({ gen: st.gen, full: full || st.full, setup: fresh ? { NC, NY: 3, rays: G.mobile ? 48 : 96 } : null, scene }); st.full = false;
  }
  return {
    st,
    begin(on) { // at the start of a level
      st.on = on && !st.dead && boot(); st.ready = false; GIU.giK.value = 0; st.again = false; if (!st.on) return;
      const cs = G.cs(), wh = G.wh(); st.NC = Math.min(28, 2 * Math.round((G.mobile ? 26 : 36) / cs)); st.maxT = 13; st.y0 = 0.32; st.dy = (wh - 0.64) / 2;
      GIU.giDim.value.set(st.NC * 2, 3, st.NC, cs); GIU.giY.value.set(st.y0, st.dy);
      walls?.dispose(); walls = new THREE.DataTexture(new Uint8Array(st.NC * st.NC * 4), st.NC, st.NC); GIU.giWall.value = walls;
      GIU.giMin.value.set(...G.floorLight()); st.gain = G.gain(); st.cell = G.cell(); push(true, true);
    },
    update(dt) { // follow the player; fade in when the first light arrives
      if (!st.on) return; if (st.ready) GIU.giK.value += (st.gain - GIU.giK.value) * (1 - Math.exp(-dt * 6));
      const [i, j] = G.cell(); if (Math.abs(i - st.cell[0]) > 1 || Math.abs(j - st.cell[1]) > 1) { st.cell = [i, j]; push(false); }
    },
    relight() { if (st.on) push(true); }, // a switch was thrown
  };
}
