// What makes the levels look used: twenty years of damp worked into every wall, floor and ceiling, sun through the
// Poolrooms' skylights, and air that catches the light. The method comes from No Diving, fitted to an endless map:
// everything is worked out from the world position, so it needs no extra textures per level and never repeats in step.
import * as THREE from './vendor/three.module.js';
import { GIU, GI_PARS } from './gi.js';
const SUN = new THREE.Vector3(0.42, 0.80, 0.30).normalize();
const blank = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1); blank.needsUpdate = true;
export const WEAR = {
  wearN: { value: blank }, wearK: { value: new THREE.Vector4(1, 1, 1, 1) }, wearP: { value: new THREE.Vector4(1, 1, 0, 0) }, wearRun: { value: new THREE.Color(0.62, 0.36, 0.17) },
  wearY: { value: new THREE.Vector4(0, 3, 0, 0) }, wearSun: { value: new THREE.Color(0, 0, 0) }, wearT: { value: 0 },
};
// what each level has been through. dirt, mould, streaks, standing water; peeling, sun; haze (per metre) and how brightly it glows
const LOOK = {
  0: { k: [1.0, 0.8, 0.9, 0.55], peel: 1, haze: [0.018, 0.75], run: [0.66, 0.44, 0.22] },
  5: { k: [1.2, 1.2, 1.0, 0.7], peel: 1.25, haze: [0.030, 1.0], run: [0.52, 0.46, 0.20] },
  1: { k: [1.1, 0.8, 1.0, 1.0], peel: 0, haze: [0.018, 0.75], run: [0.62, 0.40, 0.22] },
  2: { k: [1.1, 0.7, 1.1, 1.3], peel: 0, haze: [0.045, 1.0], run: [0.55, 0.28, 0.12] },
  3: { k: [1.0, 0.9, 1.0, 1.0], peel: 0, haze: [0.010, 0.42], run: [0.62, 0.36, 0.17], sun: [34, 26, 16] },
  8: { k: [0.9, 0.7, 0.8, 0.5], peel: 0.8, haze: [0.014, 0.75], run: [0.66, 0.46, 0.26] },
  9: { k: [1.1, 1.0, 1.0, 0.6], peel: 1.1, haze: [0.02, 1.0], run: [0.6, 0.4, 0.2] },
  6: { k: [0.9, 0.6, 0.8, 0.45], peel: 0.85, haze: [0.018, 0.75], run: [0.66, 0.42, 0.30] },
  7: { k: [1.3, 1.7, 1.2, 1.0], peel: 1.25, haze: [0.026, 1.0], run: [0.5, 0.26, 0.16] },
  4: { k: [0.35, 0, 0.3, 0], peel: 0, haze: [0, 0], run: [0.7, 0.5, 0.3] },
};
export function setWear(lid, L, on = true) {
  const w = LOOK[lid] || LOOK[0], k = on ? 1 : 0;
  WEAR.wearK.value.set(...w.k).multiplyScalar(k); WEAR.wearP.value.set(w.peel * k, 0, w.haze[0], w.haze[1]); WEAR.wearRun.value.setRGB(...w.run);
  WEAR.wearY.value.set(0, L.wh, 0, 0); WEAR.wearSun.value.setRGB(...(w.sun || [0, 0, 0]));
}
export function bootWear() { // r and g: two sets of soft clouds, b: fine grain; tiles in both directions
  if (WEAR.wearN.value !== blank) return;
  const n = 512, d = new Uint8Array(n * n * 4), R = (s) => { let q = s; return () => (q = (q * 16807) % 2147483647) / 2147483647; }, mix = (a, b, t) => a + (b - a) * t;
  [[11, 7, 4, 0.55], [501, 7, 4, 0.55], [907, 4, 64, 0.8]].forEach(([seed, oct, per0, gain], ch) => {
    const o = new Float32Array(n * n); let amp = 1;
    for (let k = 0, per = per0; k < oct && per <= n; k++, per *= 2, amp *= gain) {
      const r = R(seed + k * 77 + 3), g = new Float32Array(per * per).map(() => r()), s = per / n;
      for (let y = 0; y < n; y++) { const v = y * s, j = Math.floor(v), fy = v - j, wy = fy * fy * (3 - 2 * fy), j0 = (j % per) * per, j1 = ((j + 1) % per) * per;
        for (let x = 0; x < n; x++) { const u = x * s, i = Math.floor(u), fx = u - i, wx = fx * fx * (3 - 2 * fx), i1 = (i + 1) % per; o[y * n + x] += amp * mix(mix(g[j0 + i], g[j0 + i1], wx), mix(g[j1 + i], g[j1 + i1], wx), wy); } }
    }
    let m = 0, v = 0; for (const x of o) m += x; m /= o.length; for (const x of o) v += (x - m) ** 2; v = Math.sqrt(v / o.length);
    for (let i = 0; i < o.length; i++) d[i * 4 + ch] = Math.max(0, Math.min(1, 0.5 + (o[i] - m) / v * 0.13)) * 255;
  });
  for (let i = 3; i < d.length; i += 4) d[i] = 255;
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; WEAR.wearN.value = t;
}
// which surface a material is: it decides what the damp does to it
export const KIND = { wallpaper: 1, partyWall: 1, officeWall: 1, hospital: 1, concrete: 2, floorConcrete: 2, metal: 3, grate: 3, rust: 3, rustCeil: 3, rustPlate: 3, tile: 4, ceiling: 5, carpet: 6, partyCarpet: 6, officeCarpet: 6, hospitalFloor: 7, moss: 8, grass: 8, clay: 8, roof: 8 };

const COMMON = `
uniform sampler2D wearN; uniform vec4 wearK, wearP, wearY; uniform vec3 wearRun, wearSun; uniform float wearT;
const vec3 SUNV = vec3(${SUN.toArray().map((v) => v.toFixed(5)).join(', ')});
float wnz(vec2 p) { return texture(wearN, p).r; }
float wHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 wHash2(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
// standing water on a floor: x puddle, y the damp round it
vec2 wPuddle(vec2 p) { float d = wnz(p * 0.043 + 0.31) * 0.62 + wnz(p * 0.19) * 0.38 - (1.0 - wearK.w) * 0.09; return vec2(smoothstep(0.545, 0.572, d), smoothstep(0.44, 0.57, d)); }
vec4 wCell(vec2 c) { return texelFetch(giWall, ivec2(mod(c, giDim.z)), 0); }
float wFlag(float v) { return v < 0.25 ? step(0.02, v) : v < 0.75 ? step(0.525, v) : step(v, 0.975); }
// is this point in the sun? follow it up to the ceiling, see whether there is a skylight there, and whether a wall is in the way
float wSunAt(vec3 P) {
  float cs = giDim.w, t = (wearY.y - P.y) / SUNV.y; if (t < 0.0) return 0.0;
  vec2 q = P.xz + SUNV.xz * t, c1 = floor(q / cs), l = abs(q - (c1 + 0.5) * cs); float m = max(l.x, l.y); if (m > 1.3) return 0.0;
  if (wFlag(wCell(c1).x) < 0.5) return 0.0;
  float s = 1.0 - smoothstep(1.22 - 0.012 * t, 1.24 + 0.012 * t, m); vec2 b = abs(l - 0.42 * step(0.21, l) - 0.42 * step(0.63, l) - 0.42 * step(1.05, l)); s *= smoothstep(0.02 - 0.004 * t, 0.034 + 0.008 * t, min(b.x, b.y)); // the glazing bars
  vec2 c0 = floor(P.xz / cs), dc = c1 - c0; if (max(abs(dc.x), abs(dc.y)) > 1.5) return 0.0;
  if (dc.x != 0.0) { float bx = max(c0.x, c1.x) * cs, k = (bx - P.x) / (SUNV.x); vec4 w = wCell(vec2(min(c0.x, c1.x), floor((P.z + SUNV.z * k) / cs))); if (w.x > 0.75 || (w.x > 0.25 && P.y + SUNV.y * k > 2.4)) return 0.0; }
  if (dc.y != 0.0) { float bz = max(c0.y, c1.y) * cs, k = (bz - P.z) / (SUNV.z); vec4 w = wCell(vec2(floor((P.x + SUNV.x * k) / cs), min(c0.y, c1.y))); if (w.z > 0.75 || (w.z > 0.25 && P.y + SUNV.y * k > 2.4)) return 0.0; }
  return s;
}
float wRipple(vec2 p, float t) { vec2 w = vec2(wnz(p * 0.13 + t * 0.011), wnz(p.yx * 0.13 - t * 0.009)) - 0.5; float a = wnz(p * 0.21 + w * 0.35 + t * 0.013), b = wnz(p.yx * 0.27 - w * 0.4 - t * 0.017); return pow(max(0.0, 1.0 - abs(a - b) * 5.5), 7.0); }
`;
export const WEAR_PARS = COMMON + `
float wGone = 0.0, wWet = 0.0;
void wTiles(vec2 uv, float s, float gw, vec3 base, vec3 grout, float miss, inout vec3 A, inout float R, out vec2 nt) {
  vec2 g = uv / s, w2 = fwidth(g), id = floor(g), f = fract(g) - 0.5; float w = max(w2.x, w2.y), far = smoothstep(0.22, 0.8, w); vec2 h = wHash2(id), h3 = wHash2(id * 1.7 + 9.1);
  float d = 0.5 - max(abs(f.x), abs(f.y)), q = 1.0 - smoothstep(gw, gw + w * 1.1 + 0.012, d), clus = textureLod(wearN, id * 0.021, 0.0).r; q = mix(q, gw * 4.0, far);
  float hole = textureLod(wearN, id * 0.047, 0.0).r; wGone = max(step(0.985 + (1.0 - miss * 9.0) * 0.02, h.x) * step(0.5, clus), step(0.655 - miss * 0.5 + h.x * 0.07, hole)) * (1.0 - far);
  vec3 c = base * (0.88 + 0.2 * h.y) * mix(vec3(1.0), vec3(1.04, 1.0, 0.92), h3.x); c = mix(c, base * vec3(0.80, 0.92, 0.86), step(0.988, h3.y));
  float cr = smoothstep(0.012 + w * 0.05, 0.0, abs(textureLod(wearN, uv * 0.9 + h * 0.3, 0.0).r - 0.5)) * step(0.985, h.x + (clus - 0.5) * 0.5) * (1.0 - far);
  A = mix(c, grout, q); A = mix(A, vec3(0.05), cr * 0.75); R = mix(0.11 + 0.14 * h3.x, 0.88, q); R = mix(R, 0.8, cr);
  vec2 e = vec2(abs(f.x) > abs(f.y) ? sign(f.x) : 0.0, abs(f.x) > abs(f.y) ? 0.0 : sign(f.y)); nt = (h - 0.5) * 0.026 + e * smoothstep(gw + 0.05, gw, d) * (1.0 - smoothstep(gw, gw * 0.4, d)) * 0.55 * (1.0 - far);
  if (wGone > 0.5) { float k = wnz(uv * 3.1), edge = smoothstep(0.06, 0.0, d); A = mix(vec3(0.42, 0.39, 0.34), vec3(0.25, 0.225, 0.19), k) * (1.0 - 0.55 * edge); R = 0.95; nt = (texture(wearN, uv * 2.7).rg - 0.5) * 0.9 + e * edge * 0.8; }
}
`;
// goes in after the normal map, before any light is added up
export const WEAR_SURFACE = `
if (wearK.x > 0.0) {
  vec3 wP = vWP, wN = inverseTransformDirection(nonPerturbedNormal, viewMatrix), wA = abs(wN); bool wFlat = wA.y > 0.7, wUp = wN.y > 0.7;
  vec2 uv = wFlat ? wP.xz : wA.x > wA.z ? wP.zy + vec2(wN.x > 0.0 ? 37.35 : 71.25, 0.0) : wP.xy + vec2(wN.z > 0.0 ? 0.0 : 113.4, 0.0), nt = vec2(0.0); vec3 A = diffuseColor.rgb; float R = roughnessFactor, dirt = wearK.x;
  float a1 = wnz(uv * 0.055), a2 = wnz(uv * 0.31 + 0.7), a3 = wnz(uv * 1.9), hi = texture(wearN, uv * 3.3).b, hf = wP.y - wearY.x, ht = wearY.y - wP.y;
  float top = exp(-max(0.0, ht) * 1.3), foot = exp(-max(0.0, hf) * 2.2);
  #if WK == 4
    if (wP.y < -0.02 && (wUp || hf < -0.02)) { float dk = wHash(floor(uv / 0.075) * 3.3 + 1.0); wTiles(uv, 0.075, 0.03, mix(vec3(0.50, 0.68, 0.67), vec3(0.34, 0.55, 0.58), dk * 0.8), vec3(0.47, 0.50, 0.46), 0.035 * dirt, A, R, nt); }
    else if (wN.y < -0.7) { float pp = wnz(uv * 0.17) * 0.65 + wnz(uv * 0.9) * 0.35, pe = smoothstep(0.60, 0.606, pp); A = mix(vec3(0.62, 0.60, 0.53) * (0.8 + 0.4 * a2), mix(vec3(0.36, 0.33, 0.28), vec3(0.24, 0.21, 0.17), hi), pe) * (1.0 - 0.5 * smoothstep(0.014, 0.0, abs(pp - 0.603))); R = 0.9; nt = (texture(wearN, uv * 2.7).rg - 0.5) * (0.15 + 0.6 * pe); }
    else wTiles(uv, 0.15, 0.012, wUp ? vec3(0.62, 0.60, 0.54) : vec3(0.76, 0.755, 0.70), vec3(0.40, 0.37, 0.31), 0.04 * dirt, A, R, nt);
    if (wUp) R = max(R, 0.24);
  #endif
  #if WK == 1 // paper and paint let go from the top and from the foot, where the water gets in
    float pp = wnz(uv * 0.17) * 0.55 + wnz(uv * 0.9 + 0.4) * 0.33 + a3 * 0.12 + 0.05 * top + 0.035 * foot, th = 0.665 - 0.055 * wearP.x, pe = wFlat || wearP.x <= 0.0 ? 0.0 : smoothstep(th, th + 0.006, pp);
    vec3 under = mix(vec3(0.42, 0.385, 0.33), vec3(0.27, 0.245, 0.205), wnz(uv * 0.8)) * (0.86 + 0.28 * hi);
    A = mix(A, under, pe); R = mix(R, 0.93, pe); A *= 1.0 - 0.55 * smoothstep(0.012, 0.0, abs(pp - th)) * step(0.001, wearP.x) * (wFlat ? 0.0 : 1.0); nt += (texture(wearN, uv * 2.7).rg - 0.5) * 0.55 * pe;
  #endif
  // how the whole surface has faded and yellowed, in patches
  #if WK == 8
    A *= mix(1.0, 0.72 + 0.56 * (a1 * 0.5 + a2 * 0.5), dirt);
  #else
    #if WK != 4
    A *= 0.80 + 0.40 * (a1 * 0.45 + a2 * 0.55);
    #endif
    float film = smoothstep(0.42, 0.7, a1 * 0.4 + a2 * 0.6); A *= mix(vec3(1.0), vec3(0.80, 0.74, 0.60), film * 0.55 * dirt); R = mix(R, min(1.0, R + 0.24), film * 0.7);
    float bias = wFlat ? 0.0 : 0.30 * foot + 0.24 * top, mo = a1 * 0.5 + a2 * 0.32 + a3 * 0.18 + bias * 0.55 + (wearK.y - 1.0) * 0.07;
    float mould = smoothstep(0.60, 0.74, mo) * smoothstep(0.30, 0.62, hi + 0.3 * smoothstep(0.7, 0.85, mo)) * step(0.01, wearK.y);
    A = mix(A, vec3(0.022, 0.025, 0.018), mould * 0.86); R = mix(R, 0.92, mould);
    if (wA.y < 0.5) {
      float st = texture(wearN, vec2(uv.x * 0.37, uv.y * 0.022)).r * 0.6 + texture(wearN, vec2(uv.x * 1.9, uv.y * 0.05)).r * 0.4, run = smoothstep(0.54, 0.72, texture(wearN, vec2(uv.x * 0.61 + 0.37, uv.y * 0.017)).r) * smoothstep(0.46, 0.62, a1 + 0.03);
      #if WK == 4 || WK == 2
      float lime = smoothstep(0.575, 0.66, st) * smoothstep(0.35, 0.6, a2 + 0.12); A = mix(A, vec3(0.80, 0.77, 0.69), lime * (WK == 4 ? 0.45 : 0.16)); R = mix(R, 0.8, lime * 0.8);
      #else
      A *= 1.0 - 0.40 * smoothstep(0.54, 0.68, st) * wearK.z * smoothstep(0.46, 0.62, a1 * 0.7 + a2 * 0.3 + 0.05 * top);
      #endif
      A = mix(A, A * wearRun, run * 0.75 * wearK.z);
      float lv = 0.10 + 0.55 * wnz(vec2(uv.x * 0.21, 0.37)) * wearK.w + 0.12 * (a2 - 0.5), k = hf - lv, dampW = smoothstep(0.10, -0.04, k) * step(0.0, hf); // damp climbs from the floor and leaves its own high-water mark
      A *= 1.0 - 0.34 * dampW; A = mix(A, A * vec3(0.62, 0.50, 0.32), smoothstep(0.05, 0.0, abs(k - 0.03)) * 0.6 * step(0.0, hf)); R = mix(R, R * 0.7, dampW);
      #if WK == 4
      float kt = hf + 0.12 - (a2 - 0.5) * 0.08; A = mix(A, vec3(0.30, 0.29, 0.15) * (0.6 + 0.7 * a3), smoothstep(0.30, 0.03, kt) * smoothstep(-0.25, 0.0, kt) * 0.6 * smoothstep(0.35, 0.6, a1 + 0.12)); // scum at the waterline
      #endif
    }
    #if WK == 5 || WK == 4
    if (wN.y < -0.7) { float v = wnz(uv * 0.083 + 0.5) * 0.7 + a2 * 0.3, rg = smoothstep(0.545, 0.60, v), ed = smoothstep(0.035, 0.0, abs(v - 0.56)); A = mix(A, A * vec3(0.72, 0.56, 0.34), rg * 0.75 * wearK.z); A *= 1.0 - 0.38 * ed * wearK.z; } // tea-brown rings where the roof drips
    #endif
    if (wUp) {
      vec2 pd = hf < -0.05 ? vec2(0.0, 1.0) : hf > 0.6 ? vec2(0.0) : wPuddle(wP.xz); float silt = smoothstep(0.47, 0.66, wnz(uv * 0.11 + 0.2) * 0.6 + a3 * 0.4);
      #if WK == 6 // carpet holds the water: no mirror, just a dark, sodden patch with a faint shine
        A *= 1.0 - 0.52 * pd.y; R = mix(R, 0.62, pd.x); A = mix(A, vec3(0.13, 0.105, 0.065) * (0.7 + 0.6 * hi), silt * 0.42 * dirt);
        float trod = smoothstep(0.45, 0.6, wnz(uv * 0.027 + 0.6)); A *= 1.0 - 0.2 * trod;
      #else
        A = mix(A, vec3(0.17, 0.145, 0.10) * (0.7 + 0.6 * hi), silt * (hf < -0.05 ? 0.3 : WK == 3 ? 0.22 : 0.6) * dirt); R = mix(R, 0.93, silt * 0.7);
        A *= 1.0 - 0.45 * pd.y; R = mix(R, R * 0.6, pd.y); R = mix(R, 0.045, pd.x); wWet = pd.x; normal = normalize(mix(normal, nonPerturbedNormal, pd.x * 0.95)); nt *= 1.0 - 0.96 * pd.x; metalnessFactor *= 1.0 - pd.x;
      #endif
    }
  #endif
  diffuseColor.rgb = A; roughnessFactor = clamp(R, WK == 3 ? (wWet > 0.5 ? 0.05 : 0.5) : 0.04, 1.0);
  #if WK == 4
  normal = nonPerturbedNormal;
  #endif
  vec3 wT = wFlat ? vec3(1.0, 0.0, 0.0) : wA.x > wA.z ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0), wB = wFlat ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
  normal = normalize(normal + (viewMatrix * vec4(wT * nt.x + wB * nt.y, 0.0)).xyz);
}
`;
// sunlight itself, and the light moving water throws back up
export const WEAR_SUN = `
#if WK == 4
if (giK > 0.0 && wearSun.x > 0.0) {
  vec3 wNg = inverseTransformDirection(nonPerturbedNormal, viewMatrix), wNb = inverseTransformDirection(normal, viewMatrix); float nl = max(0.0, dot(wNb, SUNV)) * step(0.0, dot(wNg, SUNV));
  if (nl > 0.0) { float s = wSunAt(vWP + wNg * 0.03); vec3 e = wearSun * s * nl; if (vWP.y < -0.12) e *= vec3(0.45, 0.88, 0.85) * (0.45 + 2.4 * wRipple(vWP.xz * 1.6, wearT * 2.2));
    reflectedLight.directDiffuse += diffuseColor.rgb * RECIPROCAL_PI * e;
    vec3 hv = normalize(SUNV + inverseTransformDirection(geometryViewDir, viewMatrix)); float a = max(0.03, roughnessFactor * roughnessFactor), nh = max(0.0, dot(wNb, hv)), dd = nh * nh * (a * a - 1.0) + 1.0; reflectedLight.directSpecular += e * min(12.0, 0.04 * a * a / (12.566 * dd * dd)); }
  if (wNg.y < 0.5 && vWP.y > -0.1) { float up = wNg.y < -0.7 ? 1.0 : exp(-max(0.0, vWP.y) * 0.8) * 0.8; vec2 cu = wNg.y < -0.7 ? vWP.xz : abs(wNg.x) > 0.5 ? vWP.zy : vWP.xy; reflectedLight.indirectDiffuse += diffuseColor.rgb * giLobe(giCoord(vWP + wNg * 0.06), 3.0) * giK * up * (wRipple(cu * 1.25, wearT * 1.7) * 1.9 - 0.12); }
}
#endif
`;
// the haze between the eye and a surface: light from the same bounced-light grid the rooms use, so it glows by the lamps and goes dark round corners
export const HAZE_PARS = GI_PARS + COMMON + `
vec4 wHaze(vec3 a, vec3 b, float j) {
  vec3 d = b - a; float L = length(d); if (L < 0.05 || giK <= 0.0 || wearP.z <= 0.0) return vec4(0.0, 0.0, 0.0, 1.0); d /= L; float Lm = min(L, 26.0), T = 1.0; vec3 acc = vec3(0.0);
  float c = dot(d, SUNV), g = 0.6, ph = (1.0 - g * g) / (12.566 * pow(1.0 + g * g - 2.0 * g * c, 1.5));
  #if LOW == 1
  const int N = 7;
  #elif ULTRA == 1
  const int N = 18;
  #else
  const int N = 12;
  #endif
  for (int i = 0; i < N; i++) {
    float u0 = float(i) / float(N), u1 = float(i + 1) / float(N); u0 *= u0; u1 *= u1; float ds = (u1 - u0) * Lm; vec3 p = a + d * min(mix(u0, u1, j) * Lm, L - 0.05);
    float edge = smoothstep(giCtr.z * 0.8, giCtr.z, max(abs(p.x - giCtr.x), abs(p.z - giCtr.y))), w = 0.55 + 0.9 * wnz(p.xz * 0.09 + vec2(wearT * 0.008, p.y * 0.13)), st = exp(-wearP.z * w * ds);
    vec3 q = giCoord(p), e = mix((giLobe(q, 2.0) + giLobe(q, 3.0) + giLobe(q, d.x > 0.0 ? 1.0 : 0.0) + giLobe(q, d.z > 0.0 ? 5.0 : 4.0)) * 0.25, giAmb, edge) * giK * wearP.w;
    if (wearSun.x > 0.0) e += wearSun * ph * 1.5 * wSunAt(p);
    acc += T * (1.0 - st) * e; T *= st;
  }
  return vec4(acc, T);
}
`;
export { GIU };
