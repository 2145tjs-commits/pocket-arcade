// Water for the Poolrooms: the surface layer is simulated with MLS-MPM (moving least squares material point method).
// A sheet of fluid particles covers the water in a 24 m window that follows the player. Every step the particles splat their
// mass and momentum onto a grid (with the affine/APIC term), the grid applies pressure from how squeezed the fluid is and
// stops at walls and columns, and the particles read their new velocity back. Where particles bunch up the surface rises,
// where they spread out it dips: that height field bends the water's normals in the materials. Stepping in, wading and the
// giant moving shove the particles, so wakes and waves come from the fluid itself.
import * as THREE from './vendor/three.module.js';

export function createWater(scene, { isWater }) {
  const MN = 96, DX = 0.25, MSIZE = MN * DX;            // 96 x 96 grid cells of 25 cm = 24 m across
  const PPC = 4, MAXP = MN * MN * PPC;                   // four particles per water cell
  const STEP = 1 / 60;
  const E = 26, PVOL = 1 / PPC, PMASS = PVOL;            // stiffness (sets the wave speed, about 1.4 m/s) and per-particle volume/mass
  // particles, in grid units (one unit = one cell) relative to the window origin
  const px = new Float32Array(MAXP), pz = new Float32Array(MAXP), vx = new Float32Array(MAXP), vz = new Float32Array(MAXP);
  const c00 = new Float32Array(MAXP), c01 = new Float32Array(MAXP), c10 = new Float32Array(MAXP), c11 = new Float32Array(MAXP), J = new Float32Array(MAXP);
  let np = 0;
  const gm = new Float32Array(MN * MN), gvx = new Float32Array(MN * MN), gvz = new Float32Array(MN * MN);
  const mask = new Uint8Array(MN * MN), height = new Float32Array(MN * MN), smoothH = new Float32Array(MN * MN), calmMass = new Float32Array(MN * MN);
  const texData = new Uint8Array(MN * MN * 4);
  const rippleTex = new THREE.DataTexture(texData, MN, MN, THREE.RGBAFormat);
  rippleTex.magFilter = THREE.LinearFilter; rippleTex.minFilter = THREE.LinearFilter; rippleTex.needsUpdate = true;
  const uniforms = { rippleTex: { value: rippleTex }, rippleOrigin: { value: new THREE.Vector2(-1e5, -1e5) }, rippleSize: { value: MSIZE } };
  let ox = -1e5, oz = -1e5, acc = 0, maskDirty = true;
  const pending = [];

  function rebuildMask() {
    for (let j = 0; j < MN; j++) for (let i = 0; i < MN; i++) mask[j * MN + i] = i > 1 && j > 1 && i < MN - 2 && j < MN - 2 && isWater(ox + (i + 0.5) * DX, oz + (j + 0.5) * DX) ? 1 : 0;
    maskDirty = false;
    // what each cell's mass is when the water is perfectly still (cells beside walls get less), so still water reads as flat
    calmMass.fill(0);
    for (let j = 0; j < MN; j++) for (let i = 0; i < MN; i++) {
      if (!mask[j * MN + i]) continue;
      for (let n = 0; n < PPC; n++) {
        const x = i + 0.25 + 0.5 * (n & 1), z = j + 0.25 + 0.5 * (n >> 1), bi = Math.floor(x - 0.5), bj = Math.floor(z - 0.5), fx = x - bi, fz = z - bj;
        const ax = [0.5 * (1.5 - fx) ** 2, 0.75 - (fx - 1) ** 2, 0.5 * (fx - 0.5) ** 2], az = [0.5 * (1.5 - fz) ** 2, 0.75 - (fz - 1) ** 2, 0.5 * (fz - 0.5) ** 2];
        for (let b = 0; b < 3; b++) for (let a = 0; a < 3; a++) { const gi = bi + a, gj = bj + b; if (gi >= 0 && gj >= 0 && gi < MN && gj < MN) calmMass[gj * MN + gi] += ax[a] * az[b] * PMASS; }
      }
    }
  }
  // fill every water cell that has no particles (keeps the sheet whole as the window slides)
  function seed() {
    const count = new Uint8Array(MN * MN);
    for (let p = 0; p < np; p++) { const i = px[p] | 0, j = pz[p] | 0; if (i >= 0 && j >= 0 && i < MN && j < MN) count[j * MN + i]++; }
    for (let j = 0; j < MN; j++) for (let i = 0; i < MN; i++) {
      const k = j * MN + i; if (!mask[k]) continue;
      for (let n = count[k]; n < PPC && np < MAXP; n++) {
        px[np] = i + 0.25 + 0.5 * (n & 1) + (Math.random() - 0.5) * 0.1; pz[np] = j + 0.25 + 0.5 * (n >> 1) + (Math.random() - 0.5) * 0.1; // an even 2x2 layout per cell
        vx[np] = vz[np] = c00[np] = c01[np] = c10[np] = c11[np] = 0; J[np] = 1; np++;
      }
    }
  }
  function removeParticle(p) {
    np--; if (p === np) return;
    px[p] = px[np]; pz[p] = pz[np]; vx[p] = vx[np]; vz[p] = vz[np]; c00[p] = c00[np]; c01[p] = c01[np]; c10[p] = c10[np]; c11[p] = c11[np]; J[p] = J[np];
  }
  // slide the window with the player in whole cells; particles keep their world position
  function follow(cx, cz) {
    const nox = Math.round((cx - MSIZE / 2) / DX) * DX, noz = Math.round((cz - MSIZE / 2) / DX) * DX;
    if (Math.abs(nox - ox) < 3 && Math.abs(noz - oz) < 3 && !maskDirty) return;
    const di = (nox - ox) / DX, dj = (noz - oz) / DX, far = Math.abs(di) > MN || Math.abs(dj) > MN;
    ox = nox; oz = noz; uniforms.rippleOrigin.value.set(ox, oz);
    rebuildMask();
    if (far) np = 0;
    for (let p = np - 1; p >= 0; p--) {
      px[p] -= di; pz[p] -= dj;
      const i = px[p] | 0, j = pz[p] | 0;
      if (i < 0 || j < 0 || i >= MN || j >= MN || !mask[j * MN + i]) removeParticle(p);
    }
    seed();
  }
  const wx = [0, 0, 0], wz = [0, 0, 0];
  function step() {
    gm.fill(0); gvx.fill(0); gvz.fill(0);
    const dt = STEP;
    // particles to grid
    for (let p = 0; p < np; p++) {
      const x = px[p], z = pz[p], bi = Math.floor(x - 0.5), bj = Math.floor(z - 0.5), fx = x - bi, fz = z - bj;
      wx[0] = 0.5 * (1.5 - fx) ** 2; wx[1] = 0.75 - (fx - 1) ** 2; wx[2] = 0.5 * (fx - 0.5) ** 2;
      wz[0] = 0.5 * (1.5 - fz) ** 2; wz[1] = 0.75 - (fz - 1) ** 2; wz[2] = 0.5 * (fz - 0.5) ** 2;
      const stress = -dt * 4 * E * PVOL * (J[p] - 1);
      const a00 = stress + PMASS * c00[p], a01 = PMASS * c01[p], a10 = PMASS * c10[p], a11 = stress + PMASS * c11[p];
      const mvx = PMASS * vx[p], mvz = PMASS * vz[p];
      for (let b = 0; b < 3; b++) {
        const gj = bj + b; if (gj < 0 || gj >= MN) continue; const dz = b - fz;
        for (let a = 0; a < 3; a++) {
          const gi = bi + a; if (gi < 0 || gi >= MN) continue; const dxp = a - fx, w = wx[a] * wz[b], k = gj * MN + gi;
          gvx[k] += w * (mvx + a00 * dxp + a01 * dz); gvz[k] += w * (mvz + a10 * dxp + a11 * dz); gm[k] += w * PMASS;
        }
      }
    }
    // grid: momentum to velocity; walls and columns stop the flow into them
    for (let j = 0; j < MN; j++) for (let i = 0; i < MN; i++) {
      const k = j * MN + i, m = gm[k]; if (m <= 0) continue;
      let ux = gvx[k] / m, uz = gvz[k] / m;
      if (!mask[k]) { ux = uz = 0; }
      else {
        if ((!mask[k - 1] && ux < 0) || (!mask[k + 1] && ux > 0)) ux = 0;
        if ((!mask[k - MN] && uz < 0) || (!mask[k + MN] && uz > 0)) uz = 0;
      }
      gvx[k] = ux * 0.993; gvz[k] = uz * 0.993; // water loses a little energy every step, so waves die down
    }
    // grid to particles (velocity and the affine matrix), then move
    for (let p = 0; p < np; p++) {
      const x = px[p], z = pz[p], bi = Math.floor(x - 0.5), bj = Math.floor(z - 0.5), fx = x - bi, fz = z - bj;
      wx[0] = 0.5 * (1.5 - fx) ** 2; wx[1] = 0.75 - (fx - 1) ** 2; wx[2] = 0.5 * (fx - 0.5) ** 2;
      wz[0] = 0.5 * (1.5 - fz) ** 2; wz[1] = 0.75 - (fz - 1) ** 2; wz[2] = 0.5 * (fz - 0.5) ** 2;
      let nvx = 0, nvz = 0, n00 = 0, n01 = 0, n10 = 0, n11 = 0, rho = 0;
      for (let b = 0; b < 3; b++) {
        const gj = bj + b; if (gj < 0 || gj >= MN) continue; const dz = b - fz;
        for (let a = 0; a < 3; a++) {
          const gi = bi + a; if (gi < 0 || gi >= MN) continue; const dxp = a - fx, w = wx[a] * wz[b], k = gj * MN + gi, ux = gvx[k], uz = gvz[k];
          nvx += w * ux; nvz += w * uz; if (calmMass[k] > 0) rho += w * gm[k] / calmMass[k]; else rho += w;
          n00 += 4 * w * ux * dxp; n01 += 4 * w * ux * dz; n10 += 4 * w * uz * dxp; n11 += 4 * w * uz * dz;
        }
      }
      vx[p] = nvx; vz[p] = nvz; c00[p] = n00; c01[p] = n01; c10[p] = n10; c11[p] = n11;
      let nx = x + dt * nvx, nz = z + dt * nvz; // velocities are in cells per second
      // keep particles out of walls: bounce back into the cell they came from
      const ci = nx | 0, cj = nz | 0;
      if (ci < 1 || cj < 1 || ci >= MN - 1 || cj >= MN - 1 || !mask[cj * MN + ci]) { vx[p] *= -0.3; vz[p] *= -0.3; nx = x; nz = z; }
      px[p] = nx; pz[p] = nz;
      J[p] = Math.min(1.6, Math.max(0.5, J[p] * (1 + dt * (n00 + n11))));
      if (rho > 0.2) J[p] += (1 / rho - J[p]) * 0.25; // pressure follows how crowded the particles really are, which keeps them evenly spread
    }
  }
  // the surface: water stands higher where the particles are squeezed together, lower where they spread apart
  function writeTexture() {
    for (let k = 0; k < MN * MN; k++) height[k] = mask[k] && calmMass[k] > 0 ? (gm[k] / calmMass[k] - 1) : 0;
    for (let pass = 0; pass < 2; pass++) {
      const src = pass ? smoothH.slice() : height;
      for (let j = 1; j < MN - 1; j++) for (let i = 1; i < MN - 1; i++) {
        const k = j * MN + i; if (!mask[k]) { smoothH[k] = 0; continue; }
        let s = src[k] * 2, w = 2;
        for (const o of [-1, 1, -MN, MN]) if (mask[k + o]) { s += src[k + o]; w++; }
        smoothH[k] = s / w;
      }
    }
    for (let j = 0; j < MN; j++) for (let i = 0; i < MN; i++) {
      const k = j * MN + i, o = k * 4;
      if (!mask[k] || i === 0 || j === 0 || i === MN - 1 || j === MN - 1) { texData[o] = 128; texData[o + 1] = 128; texData[o + 2] = 128; texData[o + 3] = 255; continue; }
      const hl = mask[k - 1] ? smoothH[k - 1] : smoothH[k], hr = mask[k + 1] ? smoothH[k + 1] : smoothH[k], hd = mask[k - MN] ? smoothH[k - MN] : smoothH[k], hu = mask[k + MN] ? smoothH[k + MN] : smoothH[k];
      const sx = (hl - hr) * 1.6, sz = (hd - hu) * 1.6, h = smoothH[k] * 1.4;
      texData[o] = 128 + Math.max(-127, Math.min(127, sx * 127)); texData[o + 1] = 128 + Math.max(-127, Math.min(127, sz * 127));
      texData[o + 2] = 128 + Math.max(-127, Math.min(127, h * 127)); texData[o + 3] = 255;
    }
    rippleTex.needsUpdate = true;
  }
  // a disturbance: shove the particles outward from a point (the fluid then rushes back in and the waves spread)
  function ripple(x, z, amp, radius = 0.4) {
    const ci = (x - ox) / DX, cj = (z - oz) / DX, rr = Math.max(1.2, radius / DX), r2 = rr * rr, kick = amp * 220;
    for (let p = 0; p < np; p++) {
      const dx = px[p] - ci, dz = pz[p] - cj, d2 = dx * dx + dz * dz; if (d2 > r2 || d2 < 1e-6) continue;
      const d = Math.sqrt(d2), f = kick * (0.5 + 0.5 * Math.cos(Math.PI * d / rr)) / Math.max(d, 0.35);
      vx[p] += dx * f; vz[p] += dz * f;
    }
  }
  // a bigger disturbance (stepping in, the giant surfacing)
  function splash(x, y, z, size = 1, speed = 2) { ripple(x, z, Math.min(0.4, 0.04 + (size / 600) * speed * 0.35), 0.4 + Math.min(1, size / 400)); }
  // the water materials read the surface texture: normals bend with the waves, and the crests catch the light
  function patch(mat, strength = 1) {
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uniforms, { rippleStrength: { value: strength } });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRipW;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvRipW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRipW;\nuniform sampler2D rippleTex;\nuniform vec2 rippleOrigin;\nuniform float rippleSize;\nuniform float rippleStrength;')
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
        }`);
    };
    mat.customProgramCacheKey = () => 'mpm-surface-1';
    mat.needsUpdate = true;
  }

  function update(dt, cx, cz, active) {
    if (!active) return;
    follow(cx, cz);
    for (let i = pending.length - 1; i >= 0; i--) { const p = pending[i]; p.t -= dt; if (p.t <= 0) { ripple(p.x, p.z, p.amp, p.rad); pending.splice(i, 1); } }
    acc += Math.min(dt, 0.1);
    let n = 0; while (acc >= STEP && n < 2) { step(); acc -= STEP; n++; }
    if (acc > STEP * 2) acc = 0;
    writeTexture();
  }
  function reset() { np = 0; pending.length = 0; maskDirty = true; ox = oz = -1e5; }
  return { patch, ripple, splash, update, reset, get count() { return np; }, get __tex() { return texData; } };
}
