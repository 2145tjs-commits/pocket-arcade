// Water for the Poolrooms, solved on the graphics card. The surface round you (20 m across, about 2 cm to a cell on High) is a
// height field in which every length of wave travels at the speed it has in real water (gravity, a pool 0.75 m deep, surface
// tension): long ones run ahead and short ones trail, so one drop opens into a whole train of rings. That speed comes from
// pulling each point toward a blend of four blurred copies of the surface, fitted to the real curve to within a few percent.
// Walls, columns and arches turn waves back.
// Everything that touches the water only pushes its surface up or down; every ripple after that is the solver's own.
// The surface then goes to the materials as slope, height and curvature: slope bends the reflections and the view through the
// water, curvature is what focuses light into the bright lines on the pool floor and the ones that swim on the ceiling.
import * as THREE from './vendor/three.module.js';
import { FullScreenQuad } from './vendor/postprocessing/Pass.js';

const SIZE = 20, HOP = 1.25, STEP = 1 / 60, MAXS = 24, SIG = [0.013, 0.032, 0.075, 0.17], MIX = [0.0906, 0.2464, 0.3267, 1.8217], SELF = 0.0636;
const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
export function createWater(scene, { renderer, isWater, walls, quality, mobile }) {
  const uniforms = { rippleTex: { value: null }, rippleOrigin: { value: new THREE.Vector2(-1e5, -1e5) }, rippleSize: { value: SIZE }, rippleOn: { value: 0 }, rippleT: { value: 0 } };
  let N = 0, a = null, b = null, bx = null, by = null, out = null, ox = -1e5, oz = -1e5, acc = 0, time = 0, dirty = true, fsq = null, ok = !!renderer;
  const MN = 400, maskData = new Uint8Array(MN * MN), maskTex = new THREE.DataTexture(maskData, MN, MN, THREE.RedFormat); maskTex.magFilter = maskTex.minFilter = THREE.NearestFilter; maskTex.unpackAlignment = 1;
  const splats = Array.from({ length: MAXS }, () => new THREE.Vector4()), queue = [], shift = new THREE.Vector2();
  const HEAD = 'precision highp float; varying vec2 vUv; uniform sampler2D T, W; uniform float n;\n';
  const mat = (frag, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: HEAD + frag, uniforms: { T: { value: null }, W: { value: maskTex }, n: { value: 1 }, ...u }, depthTest: false, depthWrite: false });
  // the blurs: four widths at once, one direction at a time, counting only water (so a wall hands the wave straight back)
  const blur = (dir) => mat(`uniform sampler2D M; uniform vec2 shift; uniform vec4 sg; uniform int rad; void main(){ ivec2 lim = ivec2(int(n) - 1), p = ivec2(gl_FragCoord.xy) + ivec2(shift); vec4 a = vec4(0.0), w = vec4(0.0);
      for (int i = -rad; i <= rad; i++) { ivec2 q = clamp(p + ivec2(${dir}) * i, ivec2(0), lim); vec4 h = texelFetch(T, q, 0); float m = ${dir === '1, 0' ? 'h.b' : 'texelFetch(M, q, 0).b'}; vec4 g = exp(-0.5 * float(i * i) / sg) * m; a += g * ${dir === '1, 0' ? 'h.r' : 'h'}; w += g; }
      gl_FragColor = a / max(w, vec4(1e-6)); }`, { M: { value: null }, shift: { value: new THREE.Vector2() }, sg: { value: new THREE.Vector4() }, rad: { value: 12 } });
  const bxM = blur('1, 0'), byM = blur('0, 1');
  // one step: the blended surface's curvature is the acceleration
  const stepM = mat(`uniform sampler2D B; uniform vec2 shift; uniform float dt; uniform vec4 S[${MAXS}]; uniform int ns; uniform float size; const vec4 K = vec4(${MIX.join(', ')});
    ivec2 lim; float w(ivec2 p) { return texelFetch(W, clamp(ivec2((vec2(p) + 0.5) / n * ${MN}.0), ivec2(0), ivec2(${MN - 1})), 0).r; }
    float h(ivec2 p, float me) { if (w(p) < 0.5) return me; ivec2 q = clamp(p + ivec2(shift), ivec2(0), lim); return dot(texelFetch(B, q, 0), K) + ${SELF} * texelFetch(T, q, 0).r; }
    void main(){ lim = ivec2(int(n) - 1); ivec2 p = ivec2(gl_FragCoord.xy), q = p + ivec2(shift); if (w(p) < 0.5) { gl_FragColor = vec4(0.0); return; }
      bool fresh = any(lessThan(q, ivec2(0))) || any(greaterThan(q, lim)); vec4 s = fresh ? vec4(0.0) : texelFetch(T, q, 0); float m0 = s.r, m = fresh ? 0.0 : h(p, 0.0), dx = size / n;
      float l = h(p + ivec2(-1, 0), m), r = h(p + ivec2(1, 0), m), d = h(p + ivec2(0, -1), m), u = h(p + ivec2(0, 1), m), dg = h(p + ivec2(-1, -1), m) + h(p + ivec2(1, -1), m) + h(p + ivec2(-1, 1), m) + h(p + ivec2(1, 1), m);
      float lap = fresh ? 0.0 : ((l + r + d + u) * (2.0 / 3.0) + dg / 6.0 - m * (10.0 / 3.0)) / (dx * dx); // nine points, so rings stay round
      vec2 e = min(vUv, 1.0 - vUv); float edge = smoothstep(0.0, 0.07, min(e.x, e.y)), v = (s.g + dt * lap) * mix(0.90, 0.9965, edge), nh = (m0 + dt * v) * mix(0.93, 0.9994, edge);
      vec2 P = vUv * size; for (int i = 0; i < ns; i++) { vec2 g = P - S[i].xy; float R = S[i].z, x = dot(g, g) / (R * R); if (x < 9.0) nh += S[i].w * (1.0 - x) * exp(-x); } // pushed down in the middle, up round it: no water made or lost
      gl_FragColor = vec4(clamp(nh, -0.3, 0.3), clamp(v, -4.0, 4.0), 1.0, 1.0); }`, { B: { value: null }, shift: { value: shift }, dt: { value: STEP }, S: { value: splats }, ns: { value: 0 }, size: { value: SIZE } });
  const lookM = mat(`uniform float size; ivec2 lim; float w(ivec2 p) { return texelFetch(W, clamp(ivec2((vec2(p) + 0.5) / n * ${MN}.0), ivec2(0), ivec2(${MN - 1})), 0).r; } float h(ivec2 p, float me) { return w(p) > 0.5 ? texelFetch(T, clamp(p, ivec2(0), lim), 0).r : me; }
    void main(){ lim = ivec2(int(n) - 1); ivec2 p = ivec2(gl_FragCoord.xy); float m = texelFetch(T, p, 0).r, dx = size / n, l = h(p + ivec2(-1, 0), m), r = h(p + ivec2(1, 0), m), d = h(p + ivec2(0, -1), m), u = h(p + ivec2(0, 1), m);
      gl_FragColor = vec4((r - l) / (2.0 * dx), (u - d) / (2.0 * dx), m, (l + r + d + u - 4.0 * m) / (dx * dx)); }`, { size: { value: SIZE } });
  function alloc() {
    const q = quality ? quality() : 2, want = mobile ? (q >= 2 ? 448 : 320) : q >= 3 ? 1024 : q === 2 ? 800 : q === 1 ? 512 : 320; if (want === N) return; N = want;
    for (const t of [a, b, bx, by, out]) t?.dispose(); const o = { type: THREE.FloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, stencilBuffer: false };
    a = new THREE.WebGLRenderTarget(N, N, o); b = new THREE.WebGLRenderTarget(N, N, o); bx = new THREE.WebGLRenderTarget(N, N, o); by = new THREE.WebGLRenderTarget(N, N, o); out = new THREE.WebGLRenderTarget(N, N, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: false, stencilBuffer: false, anisotropy: 8 });
    const old = renderer.getRenderTarget(); for (const t of [a, b, bx, by, out]) { renderer.setRenderTarget(t); renderer.clear(); } renderer.setRenderTarget(old);
    uniforms.rippleTex.value = out.texture; const cl = SIZE / N; for (const m of [stepM, lookM, bxM, byM]) m.uniforms.n.value = N; for (const m of [bxM, byM]) { m.uniforms.sg.value.set(...SIG.map((v) => Math.max(0.05, (v / cl) ** 2))); m.uniforms.rad.value = Math.min(24, Math.ceil(2.5 * SIG[3] / cl)); } ox = -1e5; fsq = fsq || new FullScreenQuad(stepM);
  }
  function pass(m, src, dst) { m.uniforms.T.value = src.texture; fsq.material = m; renderer.setRenderTarget(dst); fsq.render(renderer); }
  function rebuildMask() { // where there is water, and the walls standing in it
    const d = SIZE / MN; for (let j = 0; j < MN; j += 2) for (let i = 0; i < MN; i += 2) { const v = isWater(ox + (i + 1) * d, oz + (j + 1) * d) ? 255 : 0, k = j * MN + i; maskData[k] = maskData[k + 1] = maskData[k + MN] = maskData[k + MN + 1] = v; }
    if (walls) for (const [x0, z0, x1, z1] of walls(ox, oz, SIZE)) { const i0 = Math.max(0, Math.floor((x0 - ox) / d)), i1 = Math.min(MN - 1, Math.ceil((x1 - ox) / d)), j0 = Math.max(0, Math.floor((z0 - oz) / d)), j1 = Math.min(MN - 1, Math.ceil((z1 - oz) / d)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) maskData[j * MN + i] = 0; }
    maskTex.needsUpdate = true; dirty = false;
  }
  // push the surface: amp in metres (the middle goes down by it), radius in metres
  function push(x, z, radius, amp) { if (queue.length < 96) queue.push([x, z, Math.max(radius, 2.2 * SIZE / (N || 640)), amp]); }
  const ripple = (x, z, amp, radius = 0.4) => push(x, z, radius * 0.55, -Math.min(0.06, amp * 0.13));
  const drop = (x, z, s = 1) => push(x, z, 0.048 + 0.02 * s, -0.034 * s);
  function splash(x, y, z, size = 1, speed = 2) { const k = Math.min(1, size / 300); push(x, z, 0.10 + 0.32 * k, -(0.012 + 0.075 * k) * Math.min(1.4, speed / 3)); push(x, z, 0.07 + 0.10 * k, -0.018 - 0.05 * k); const n = Math.round(3 + 14 * k); for (let q = 0; q < n; q++) { const t = Math.random() * 6.283, d = (0.15 + Math.random() * 0.9) * (0.4 + 1.1 * k); later.push({ t: 0.12 + Math.random() * 0.5, x: x + Math.cos(t) * d, z: z + Math.sin(t) * d, s: 0.25 + Math.random() * 0.6 }); } } // and the drops it throws up come back down
  const later = [];
  // legs moving through it: water heaps up in front and falls away behind, which is what draws the V of a wake
  function wade(x, z, dx, dz) { const d = Math.hypot(dx, dz); if (d < 1e-4) return; const ux = dx / d, uz = dz / d, k = Math.min(0.009, d * 0.17); for (const s of [-0.11, 0.11]) { const lx = x - uz * s, lz = z + ux * s; push(lx + ux * 0.12, lz + uz * 0.12, 0.115, k); push(lx - ux * 0.12, lz - uz * 0.12, 0.115, -k); } }
  function patch(m, strength = 1) {
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uniforms, { rippleStrength: { value: strength } });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRipW;').replace('#include <project_vertex>', '#include <project_vertex>\nvRipW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRipW;\nuniform sampler2D rippleTex;\nuniform vec2 rippleOrigin;\nuniform float rippleSize, rippleStrength, rippleOn, rippleT;')
        .replace('#include <normal_fragment_maps>', `
        vec2 rs; { vec2 ruv = (vRipW.xz - rippleOrigin) / rippleSize, re = min(ruv, 1.0 - ruv); float edge = smoothstep(0.0, 0.08, min(re.x, re.y)) * rippleOn;
          // the pool is never quite still: two slow, crossing swells far too shallow to see except in the reflections
          vec2 p = vRipW.xz; vec2 m1 = texture2D(normalMap, p * 0.23 + rippleT * vec2(0.011, 0.006)).xy - 0.5, m2 = texture2D(normalMap, p.yx * 0.31 - rippleT * vec2(0.008, 0.010)).xy - 0.5; rs = (m1 + m2.yx) * 0.030;
          if (edge > 0.0) { vec4 rt = texture2D(rippleTex, ruv); rs += rt.xy * edge * rippleStrength; }
          vec3 rn = normalize(vec3(-rs.x, 1.0, -rs.y)); normal = normalize((viewMatrix * vec4(rn, 0.0)).xyz) * (gl_FrontFacing ? 1.0 : -1.0); }`);
    };
    m.customProgramCacheKey = () => 'wave-surface-2'; m.needsUpdate = true;
  }
  function update(dt, cx, cz, active) {
    uniforms.rippleOn.value = active && ok && N ? 1 : 0; if (!active || !ok) return; if (!renderer.extensions.has('EXT_color_buffer_float')) { ok = false; return; }
    alloc(); time += dt; uniforms.rippleT.value = time % 5000; const oldT = renderer.getRenderTarget(), auto = renderer.autoClear; renderer.autoClear = false; shift.set(0, 0);
    const wantX = Math.round((cx - SIZE / 2) / HOP) * HOP, wantZ = Math.round((cz - SIZE / 2) / HOP) * HOP, cell = SIZE / N;
    if (wantX !== ox || wantZ !== oz || dirty) { shift.set(Math.round((wantX - ox) / cell), Math.round((wantZ - oz) / cell)); if (Math.abs(shift.x) >= N || Math.abs(shift.y) >= N) shift.set(N * 2, 0); ox = wantX; oz = wantZ; uniforms.rippleOrigin.value.set(ox, oz); rebuildMask(); }
    for (let i = later.length - 1; i >= 0; i--) { const p = later[i]; if ((p.t -= dt) <= 0) { drop(p.x, p.z, p.s); later.splice(i, 1); } }
    acc = Math.min(acc + dt, STEP * 3); let n = Math.floor(acc / STEP); if (shift.x || shift.y) n = Math.max(n, 1); acc = Math.max(0, acc - n * STEP);
    for (let i = 0; i < n; i++) { const take = queue.splice(0, MAXS); take.forEach((q, k) => splats[k].set(q[0] - ox, q[1] - oz, q[2], q[3])); stepM.uniforms.ns.value = take.length; byM.uniforms.M.value = a.texture; pass(bxM, a, bx); pass(byM, bx, by); stepM.uniforms.B.value = by.texture; pass(stepM, a, b); [a, b] = [b, a]; shift.set(0, 0); }
    if (n) pass(lookM, a, out); renderer.setRenderTarget(oldT); renderer.autoClear = auto;
  }
  function reset() { queue.length = later.length = 0; dirty = true; ox = oz = -1e5; }
  return { patch, ripple, drop, splash, wade, update, reset, uniforms, get target() { return out; }, get state() { return a; }, get n() { return N; } };
}
