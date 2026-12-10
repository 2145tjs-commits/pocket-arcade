// Water for the Poolrooms: surface ripples.
// A wave-equation height field over a 40 m window that follows the player. Its slopes go into a small texture that the water
// materials read: the surface normals bend with the waves and the ring edges catch the light, so rings spread out from every
// disturbance, bounce off walls and columns, cross each other and fade.
import * as THREE from './vendor/three.module.js';

export function createWater(scene, { isWater }) {
  const RN = 160, RC = 0.25, RSIZE = RN * RC;           // 160 x 160 cells of 25 cm = 40 m across
  let prev = new Float32Array(RN * RN), cur = new Float32Array(RN * RN), next = new Float32Array(RN * RN);
  const mask = new Uint8Array(RN * RN);                  // 1 where there is water to ripple
  const texData = new Uint8Array(RN * RN * 4);
  const rippleTex = new THREE.DataTexture(texData, RN, RN, THREE.RGBAFormat);
  rippleTex.magFilter = THREE.LinearFilter; rippleTex.minFilter = THREE.LinearFilter; rippleTex.needsUpdate = true;
  const uniforms = { rippleTex: { value: rippleTex }, rippleOrigin: { value: new THREE.Vector2(-1e5, -1e5) }, rippleSize: { value: RSIZE } };
  let ox = -1e5, oz = -1e5, acc = 0, maskDirty = true;
  const STEP = 1 / 60;
  const C2 = (2.4 * STEP / RC) ** 2;                      // ripples travel about 2.4 m/s
  const DAMP = 0.992;
  const pending = [];                                    // delayed rings (bursts that ring out a few times)

  function rebuildMask() {
    for (let j = 0; j < RN; j++) for (let i = 0; i < RN; i++) mask[j * RN + i] = isWater(ox + (i + 0.5) * RC, oz + (j + 0.5) * RC) ? 1 : 0;
    maskDirty = false;
  }
  // keep the window centred on the player, sliding the waves along with it in whole cells
  function follow(px, pz) {
    const nox = Math.round((px - RSIZE / 2) / RC) * RC, noz = Math.round((pz - RSIZE / 2) / RC) * RC;
    if (Math.abs(nox - ox) < 4 && Math.abs(noz - oz) < 4 && !maskDirty) return;
    const di = Math.round((nox - ox) / RC), dj = Math.round((noz - oz) / RC);
    for (const arr of [prev, cur]) {
      const copy = arr.slice(); arr.fill(0);
      if (Math.abs(di) < RN && Math.abs(dj) < RN) for (let j = 0; j < RN; j++) { const sj = j + dj; if (sj < 0 || sj >= RN) continue; for (let i = 0; i < RN; i++) { const si = i + di; if (si >= 0 && si < RN) arr[j * RN + i] = copy[sj * RN + si]; } }
    }
    ox = nox; oz = noz; uniforms.rippleOrigin.value.set(ox, oz);
    rebuildMask();
  }
  function step() {
    for (let j = 1; j < RN - 1; j++) {
      const row = j * RN;
      for (let i = 1; i < RN - 1; i++) {
        const k = row + i;
        if (!mask[k]) { next[k] = 0; continue; }
        // a wall next door acts as a mirror (use our own height for it), so rings bounce back off walls and columns
        const c = cur[k], l = mask[k - 1] ? cur[k - 1] : c, r = mask[k + 1] ? cur[k + 1] : c, d = mask[k - RN] ? cur[k - RN] : c, u = mask[k + RN] ? cur[k + RN] : c;
        next[k] = (2 * c - prev[k] + C2 * (l + r + d + u - 4 * c)) * DAMP;
      }
    }
    const t = prev; prev = cur; cur = next; next = t;
  }
  function writeTexture() {
    for (let j = 0; j < RN; j++) for (let i = 0; i < RN; i++) {
      const k = j * RN + i, o = k * 4;
      if (!mask[k] || i === 0 || j === 0 || i === RN - 1 || j === RN - 1) { texData[o] = 128; texData[o + 1] = 128; texData[o + 2] = 128; texData[o + 3] = 255; continue; }
      const sx = (cur[k - 1] - cur[k + 1]) * 9, sz = (cur[k - RN] - cur[k + RN]) * 9, h = cur[k] * 6;
      texData[o] = 128 + Math.max(-127, Math.min(127, sx * 127)); texData[o + 1] = 128 + Math.max(-127, Math.min(127, sz * 127));
      texData[o + 2] = 128 + Math.max(-127, Math.min(127, h * 127)); texData[o + 3] = 255;
    }
    rippleTex.needsUpdate = true;
  }
  // push the surface down in a soft round dent; the water springs back and the dent spreads out as rings
  function ripple(x, z, amp, radius = 0.4) {
    const ci = (x - ox) / RC, cj = (z - oz) / RC, rr = Math.max(1, radius / RC), r2 = rr * rr;
    const i0 = Math.max(1, Math.floor(ci - rr)), i1 = Math.min(RN - 2, Math.ceil(ci + rr)), j0 = Math.max(1, Math.floor(cj - rr)), j1 = Math.min(RN - 2, Math.ceil(cj + rr));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const d2 = (i - ci) ** 2 + (j - cj) ** 2; if (d2 > r2) continue;
      const k = j * RN + i; if (mask[k]) cur[k] -= amp * (0.5 + 0.5 * Math.cos(Math.PI * Math.sqrt(d2 / r2)));
    }
  }
  // a bigger disturbance (stepping in, the Bloop surfacing): one strong dent
  function splash(x, y, z, size = 1, speed = 2) { ripple(x, z, Math.min(0.4, 0.04 + (size / 600) * speed * 0.35), 0.4 + Math.min(1, size / 400)); }
  // the water materials read the ripple texture: normals bend with the waves, and the steep edges of each ring catch the light
  function patch(mat, strength = 1) {
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uniforms, { rippleStrength: { value: strength } });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRipW;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvRipW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRipW;\nuniform sampler2D rippleTex;\nuniform vec2 rippleOrigin;\nuniform float rippleSize;\nuniform float rippleStrength;\nfloat ripEdge = 0.0;')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec2 ruv = (vRipW.xz - rippleOrigin) / rippleSize;
          if (ruv.x > 0.0 && ruv.x < 1.0 && ruv.y > 0.0 && ruv.y < 1.0) {
            vec4 rt = texture2D(rippleTex, ruv);
            float edge = smoothstep(0.0, 0.08, min(min(ruv.x, ruv.y), min(1.0 - ruv.x, 1.0 - ruv.y)));
            vec2 rn = (rt.rg - 0.5) * 2.0 * rippleStrength * edge;
            normal = normalize(normal + (viewMatrix * vec4(rn.x, 0.0, rn.y, 0.0)).xyz * 2.6);
            float crest = (rt.b - 0.5) * 2.0 * edge;
            diffuseColor.rgb += vec3(0.24, 0.3, 0.32) * max(crest, 0.0) * rippleStrength;
            diffuseColor.a = clamp(diffuseColor.a + abs(crest) * 0.25 + length(rn) * 0.15, 0.0, 1.0);
          }
        }`)
        ;
    };
    mat.customProgramCacheKey = () => 'ripples-1';
    mat.needsUpdate = true;
  }

  function update(dt, cx, cz, active) {
    if (!active) return;
    follow(cx, cz);
    for (let i = pending.length - 1; i >= 0; i--) { const p = pending[i]; p.t -= dt; if (p.t <= 0) { ripple(p.x, p.z, p.amp, p.rad); pending.splice(i, 1); } }
    acc += Math.min(dt, 0.1);
    let n = 0; while (acc >= STEP && n < 3) { step(); acc -= STEP; n++; }
    if (acc > STEP * 2) acc = 0;
    writeTexture();
  }
  function reset() { prev.fill(0); cur.fill(0); next.fill(0); pending.length = 0; maskDirty = true; ox = oz = -1e5; }
  return { patch, ripple, splash, update, reset, get count() { return 0; } };
}
