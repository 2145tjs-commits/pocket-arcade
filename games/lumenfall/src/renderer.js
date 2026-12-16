'use strict';
const DROP_VERTS = 12000;
const QUALITY = {
  low:    { renderDist: 6,  resScale: 0.75, shadowRes: 1024, shadowSamples: 8,  shadowRadius: 96,  ssao: false, ssaoSamples: 6,  ssr: true,  ssrSteps: 16, vl: false, vlSteps: 8,  clouds: true, cloudSteps: 10, caustics: false, contact: false, waveIters: 6 },
  medium: { renderDist: 8,  resScale: 1,    shadowRes: 2048, shadowSamples: 12, shadowRadius: 112, ssao: true,  ssaoSamples: 6,  ssr: true,  ssrSteps: 20, vl: true,  vlSteps: 8,  clouds: true, cloudSteps: 12, caustics: true,  contact: true, waveIters: 8 },
  high:   { renderDist: 10, resScale: 1,    shadowRes: 2048, shadowSamples: 16, shadowRadius: 128, ssao: true,  ssaoSamples: 8,  ssr: true,  ssrSteps: 28, vl: true,  vlSteps: 12, clouds: true, cloudSteps: 16, caustics: true,  contact: true, waveIters: 10 },
  ultra:  { renderDist: 12, resScale: 1,    shadowRes: 4096, shadowSamples: 24, shadowRadius: 160, ssao: true,  ssaoSamples: 12, ssr: true,  ssrSteps: 40, vl: true,  vlSteps: 16, clouds: true, cloudSteps: 24, caustics: true,  contact: true, waveIters: 12 },
};

const UNIT = { blockTex: 0, gAlbedo: 1, gNormal: 2, gLight: 3, depth: 4, shadowCmp: 5, shadowRaw: 6, shadowWater: 7, hdr: 8, waterTex: 9, waterDepth: 10, vl: 11, comp: 12, expo: 13, ldr: 14 };
const SAMPLER_NAMES = { uBlockTex: 0, uGAlbedo: 1, uGNormal: 2, uGLight: 3, uDepth: 4, uShadowCmp: 5, uShadowRaw: 6, uShadowWater: 7, uHdr: 8, uWaterTex: 9, uWaterDepth: 10, uVL: 11, uComp: 12, uExpo: 13, uLdr: 14 };

class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: true, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    if (!gl) throw new Error('WebGL2 is not available in this browser.');
    this.gl = gl;
    if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('This GPU/browser lacks EXT_color_buffer_float (needed for HDR rendering).');
    gl.getExtension('OES_texture_float_linear');
    this.progs = {}; this.w = 0; this.h = 0; this.chunkDraws = 0;
    this.fsVAO = gl.createVertexArray();
    this.createBlockTexture();
    this.createCube();
    this.handVAO = null;
    this.expoIndex = 0;
  }

  // ---------- resources ----------
  createBlockTexture() {
    const gl = this.gl, n = TEX.layers.length, data = new Uint8Array(16 * 16 * 4 * n);
    TEX.layers.forEach((l, i) => data.set(l, i * 1024));
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + UNIT.blockTex); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, 16, 16, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAX_LEVEL, 3);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
    this.blockTex = t;
  }
  createCube() {
    const gl = this.gl, v = [];
    const F = [[[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]],
               [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]]];
    for (const [n, u, w] of F) {
      const c = (a, b) => [n[0] * 0.5 + u[0] * a + w[0] * b, n[1] * 0.5 + u[1] * a + w[1] * b, n[2] * 0.5 + u[2] * a + w[2] * b];
      const q = [c(-0.5, -0.5), c(0.5, -0.5), c(0.5, 0.5), c(-0.5, 0.5)];
      for (const k of [0, 1, 2, 0, 2, 3]) v.push(...q[k], ...n);
    }
    this.cubeVAO = gl.createVertexArray(); gl.bindVertexArray(this.cubeVAO);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    gl.bindVertexArray(null);
  }
  tex2D(unit, w, h, ifmt, fmt, type, filter, levels = 1) {
    const gl = this.gl, t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, levels, ifmt, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  fbo(colors, depth) {
    const gl = this.gl, f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    colors.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
    if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
    gl.drawBuffers(colors.length ? colors.map((_, i) => gl.COLOR_ATTACHMENT0 + i) : [gl.NONE]);
    if (!colors.length) gl.readBuffer(gl.NONE);
    const st = gl.checkFramebufferStatus(gl.FRAMEBUFFER); if (st !== gl.FRAMEBUFFER_COMPLETE) throw new Error('Framebuffer incomplete: 0x' + st.toString(16));
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); return f;
  }
  freeTargets() {
    const gl = this.gl; if (!this.targets) return;
    for (const t of this.targets.tex) gl.deleteTexture(t); for (const f of this.targets.fbos) gl.deleteFramebuffer(f);
    this.targets = null;
  }
  createTargets(w, h) {
    const gl = this.gl; this.freeTargets();
    const T = {}, tex = [], fbos = [], mk = (...a) => { const t = this.tex2D(...a); tex.push(t); return t; };
    T.gAlbedo = mk(UNIT.gAlbedo, w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.NEAREST);
    T.gNormal = mk(UNIT.gNormal, w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.NEAREST);
    T.gLight = mk(UNIT.gLight, w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.NEAREST);
    T.depth = mk(UNIT.depth, w, h, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, gl.NEAREST);
    T.hdr = mk(UNIT.hdr, w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR);
    T.waterTex = mk(UNIT.waterTex, w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.NEAREST);
    T.waterDepth = mk(UNIT.waterDepth, w, h, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, gl.NEAREST);
    const hw = Math.max(1, w >> 1), hh = Math.max(1, h >> 1);
    T.vl = mk(UNIT.vl, hw, hh, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR);
    this.compLevels = Math.floor(Math.log2(Math.max(w, h))) + 1;
    T.comp = mk(UNIT.comp, w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR, this.compLevels);
    T.ldr = mk(UNIT.ldr, w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
    const F = {};
    F.g = this.fbo([T.gAlbedo, T.gNormal, T.gLight], T.depth); F.hdr = this.fbo([T.hdr]);
    F.water = this.fbo([T.waterTex], T.waterDepth); F.vl = this.fbo([T.vl]); F.comp = this.fbo([T.comp]); F.ldr = this.fbo([T.ldr]);
    fbos.push(...Object.values(F));
    if (!this.expo) {
      this.expo = [0, 1].map(() => this.tex2D(UNIT.expo, 1, 1, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.NEAREST));
      this.expoF = this.expo.map(t => this.fbo([t]));
      for (const f of this.expoF) { gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT); }
    }
    this.targets = { tex, fbos }; this.T = T; this.F = F; this.w = w; this.h = h;
  }
  createShadowTargets(res) {
    const gl = this.gl;
    if (this.shadowTex) { gl.deleteTexture(this.shadowTex); gl.deleteTexture(this.shadowWaterTex); gl.deleteFramebuffer(this.shadowF); gl.deleteFramebuffer(this.shadowWF); }
    this.shadowTex = this.tex2D(UNIT.shadowCmp, res, res, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, gl.NEAREST);
    this.shadowWaterTex = this.tex2D(UNIT.shadowWater, res, res, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, gl.NEAREST);
    this.shadowF = this.fbo([], this.shadowTex); this.shadowWF = this.fbo([], this.shadowWaterTex);
    if (!this.cmpSampler) {
      const s = this.cmpSampler = gl.createSampler();
      gl.samplerParameteri(s, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.samplerParameteri(s, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
      gl.samplerParameteri(s, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.samplerParameteri(s, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.samplerParameteri(s, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.samplerParameteri(s, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const r = this.rawSampler = gl.createSampler();
      gl.samplerParameteri(r, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.samplerParameteri(r, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.samplerParameteri(r, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.samplerParameteri(r, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    this.shadowRes = res;
  }
  bindAllTextures() {
    const gl = this.gl, T = this.T;
    const b = (u, t, target = gl.TEXTURE_2D) => { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(target, t); };
    b(UNIT.blockTex, this.blockTex, gl.TEXTURE_2D_ARRAY);
    b(UNIT.gAlbedo, T.gAlbedo); b(UNIT.gNormal, T.gNormal); b(UNIT.gLight, T.gLight); b(UNIT.depth, T.depth);
    b(UNIT.shadowCmp, this.shadowTex); b(UNIT.shadowRaw, this.shadowTex); b(UNIT.shadowWater, this.shadowWaterTex);
    gl.bindSampler(UNIT.shadowCmp, this.cmpSampler); gl.bindSampler(UNIT.shadowRaw, this.rawSampler); gl.bindSampler(UNIT.shadowWater, this.rawSampler);
    b(UNIT.hdr, T.hdr); b(UNIT.waterTex, T.waterTex); b(UNIT.waterDepth, T.waterDepth); b(UNIT.vl, T.vl); b(UNIT.comp, T.comp); b(UNIT.ldr, T.ldr);
  }

  // ---------- programs ----------
  defines(S) {
    const d = [
      `#define SHADOW_RES ${S.shadowRes}`, `#define SHADOW_SAMPLES ${S.shadowSamples}`, `#define SSAO_SAMPLES ${S.ssaoSamples}`,
      `#define SSR_STEPS ${S.ssrSteps}`, `#define VL_STEPS ${S.vlSteps}`, `#define CLOUD_STEPS ${S.cloudSteps}`, `#define WAVE_ITERS ${S.waveIters}`,
      `#define SUN_SOFTNESS 2.0`, `#define CAUSTIC_STRENGTH 0.85`, `#define WATER_CLARITY 1.0`, `#define WAVE_SPEED 1.0`, `#define WAVE_HEIGHT 1.0`,
      `#define REFRACTION_STRENGTH 1.0`, `#define VL_DENSITY 1.0`, `#define CLOUD_COVERAGE 0.46`, `#define CLOUD_ALT 150.0`, `#define FOG_DENSITY 1.0`,
      `#define AMBIENT_STRENGTH 1.0`, `#define BLOCKLIGHT_STRENGTH 1.0`, `#define EMISSIVE_STRENGTH 5.0`, `#define BLOOM_STRENGTH 0.07`,
      `#define EXPOSURE ${(S.exposure || 1).toFixed(3)}`, `#define SATURATION 1.06`, `#define CONTRAST 1.03`, `#define SHARPENING 0.3`, `#define SEA_LEVEL ${SEA}.0`,
      `#define SHADOWS`, `#define WATER_WAVES`, `#define REFRACTION`, `#define BLOOM`, `#define NORMAL_MAP`,
    ];
    if (S.ssao) d.push('#define SSAO'); if (S.ssr) d.push('#define SSR'); if (S.vl) d.push('#define VOLUMETRIC');
    if (S.clouds) d.push('#define CLOUDS'); if (S.caustics) d.push('#define CAUSTICS'); if (S.contact) d.push('#define CONTACT_SHADOWS');
    if (S.fxaa !== false) d.push('#define FXAA'); if (S.waving !== false) d.push('#define WAVING');
    return d.join('\n') + '\n';
  }
  compileAll(S) {
    const gl = this.gl, D = this.defines(S), full = GLSL.common + GLSL.sky + GLSL.water + GLSL.shadow + GLSL.raytrace + GLSL.clouds;
    const mk = (name, vs, fs) => {
      const old = this.progs[name];
      this.progs[name] = this.program(name, '#version 300 es\n' + D + vs, '#version 300 es\n' + D + fs);
      if (old) gl.deleteProgram(old.p);
    };
    mk('terrainG', GLSL.common + GLSL.terrainVS, GLSL.common + GLSL.terrainGFS);
    mk('terrainS', GLSL.common + GLSL.terrainVS, GLSL.common + GLSL.terrainShadowFS);
    mk('water', GLSL.common + GLSL.terrainVS, GLSL.common + GLSL.water + GLSL.waterFS);
    mk('entityG', GLSL.common + GLSL.entityVS, GLSL.common + GLSL.entityGFS);
    mk('entityS', GLSL.common + GLSL.entityVS, GLSL.common + GLSL.entityShadowFS);
    mk('deferred', full + GLSL.deferredVS, full + GLSL.deferredFS);
    mk('vl', full + GLSL.deferredVS, full + GLSL.vlFS);
    mk('composite', full + GLSL.deferredVS, full + GLSL.compositeFS);
    mk('exposure', GLSL.common + VS_FULL, GLSL.common + GLSL.exposureFS);
    mk('tonemap', GLSL.common + VS_FULL, GLSL.common + GLSL.tonemapFS);
    mk('final', GLSL.common + VS_FULL, GLSL.common + GLSL.finalFS);
  }
  program(name, vsSrc, fsSrc) {
    const gl = this.gl;
    const sh = (type, src) => {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(s), lines = src.split('\n');
        const m = /0:(\d+)/.exec(log); const ln = m ? +m[1] : 0;
        throw new Error(`Shader ${name} (${type === gl.VERTEX_SHADER ? 'vs' : 'fs'}) failed:\n${log}\n${lines.slice(Math.max(0, ln - 3), ln + 2).join('\n')}`);
      }
      return s;
    };
    const p = gl.createProgram(), v = sh(gl.VERTEX_SHADER, vsSrc), f = sh(gl.FRAGMENT_SHADER, fsSrc);
    gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`Link ${name}: ${gl.getProgramInfoLog(p)}`);
    gl.deleteShader(v); gl.deleteShader(f);
    const prog = { p, name, loc: new Map() };
    gl.useProgram(p);
    for (const [n, u] of Object.entries(SAMPLER_NAMES)) { const l = gl.getUniformLocation(p, n); if (l) gl.uniform1i(l, u); }
    return prog;
  }
  L(prog, n) { let l = prog.loc.get(n); if (l === undefined) { l = this.gl.getUniformLocation(prog.p, n); prog.loc.set(n, l); } return l; }
  u1f(p, n, v) { const l = this.L(p, n); if (l) this.gl.uniform1f(l, v); }
  u1i(p, n, v) { const l = this.L(p, n); if (l) this.gl.uniform1i(l, v); }
  u2f(p, n, a, b) { const l = this.L(p, n); if (l) this.gl.uniform2f(l, a, b); }
  u3f(p, n, v) { const l = this.L(p, n); if (l) this.gl.uniform3f(l, v[0], v[1], v[2]); }
  u4fv(p, n, a) { const l = this.L(p, n); if (l) this.gl.uniform4fv(l, a); }
  m4(p, n, m) { const l = this.L(p, n); if (l) this.gl.uniformMatrix4fv(l, false, m); }
  m3(p, n, m) { const l = this.L(p, n); if (l) this.gl.uniformMatrix3fv(l, false, m); }
  use(name, F) {
    const p = this.progs[name], gl = this.gl; gl.useProgram(p.p);
    this.m4(p, 'uProj', F.proj); this.m4(p, 'uInvProj', F.invProj); this.m4(p, 'uView', F.view); this.m4(p, 'uInvView', F.invView);
    this.m4(p, 'uShadowMat', F.shadowMat); this.u3f(p, 'uCamPos', F.camPos); this.u3f(p, 'uSunDir', F.sunDir); this.u3f(p, 'uLightDir', F.lightDir);
    this.u1f(p, 'uTime', F.time); this.u1f(p, 'uRain', F.rain); this.u1f(p, 'uWetness', F.wetness); this.u1f(p, 'uNear', F.near); this.u1f(p, 'uFar', F.far);
    this.u1f(p, 'uFogFar', F.fogFar); this.u1f(p, 'uMoonPhase', F.moonPhase); this.u1f(p, 'uEyeSky', F.eyeSky); this.u1f(p, 'uBlind', 0);
    this.u1f(p, 'uShadowRadius', F.shadowRadius); this.u1i(p, 'uEyeInWater', F.eyeInWater); this.u1i(p, 'uDim', F.dim || 0); this.u2f(p, 'uRes', this.w, this.h);
    return p;
  }

  // ---------- meshes ----------
  uploadMesh(m) {
    if (!m) return null;
    const gl = this.gl, vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, m.verts, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribIPointer(1, 4, gl.UNSIGNED_BYTE, 20, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribIPointer(2, 4, gl.UNSIGNED_BYTE, 20, 16);
    const ibo = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, vbo, ibo, count: m.count, type: m.indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT };
  }
  freeMesh(h) { if (!h) return; const gl = this.gl; gl.deleteVertexArray(h.vao); gl.deleteBuffer(h.vbo); gl.deleteBuffer(h.ibo); }
  setChunkMesh(ch, data) {
    this.freeMesh(ch.mesh); this.freeMesh(ch.water);
    ch.mesh = this.uploadMesh(data.opaque); ch.water = this.uploadMesh(data.water);
  }
  freeChunk(ch) { this.freeMesh(ch.mesh); this.freeMesh(ch.water); ch.mesh = ch.water = null; }

  // dropped items: one dynamic mesh, drawn piece by piece with each item's own rotation
  setDropMesh(m, ranges) {
    const gl = this.gl;
    if (!this.dropVAO) {
      this.dropVAO = gl.createVertexArray(); gl.bindVertexArray(this.dropVAO);
      this.dropVBO = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.dropVBO); gl.bufferData(gl.ARRAY_BUFFER, DROP_VERTS * 20, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribIPointer(1, 4, gl.UNSIGNED_BYTE, 20, 12);
      gl.enableVertexAttribArray(2); gl.vertexAttribIPointer(2, 4, gl.UNSIGNED_BYTE, 20, 16);
      this.dropIBO = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.dropIBO); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, DROP_VERTS * 3, gl.DYNAMIC_DRAW);
      gl.bindVertexArray(null);
    }
    this.dropRanges = m ? ranges : null; if (!m) return;
    gl.bindVertexArray(this.dropVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dropVBO); gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Uint8Array(m.verts));
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.dropIBO); gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, new Uint16Array(m.indices));
    gl.bindVertexArray(null);
  }
  // dynamic held-item mesh (terrain vertex format)
  setHandMesh(m) {
    const gl = this.gl;
    if (!this.handVAO) {
      this.handVAO = gl.createVertexArray(); gl.bindVertexArray(this.handVAO);
      this.handVBO = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.handVBO); gl.bufferData(gl.ARRAY_BUFFER, 24 * 20, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribIPointer(1, 4, gl.UNSIGNED_BYTE, 20, 12);
      gl.enableVertexAttribArray(2); gl.vertexAttribIPointer(2, 4, gl.UNSIGNED_BYTE, 20, 16);
      this.handIBO = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.handIBO); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, 36 * 2, gl.DYNAMIC_DRAW);
      gl.bindVertexArray(null);
    }
    if (!m) { this.handCount = 0; return; }
    gl.bindVertexArray(this.handVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.handVBO); gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Uint8Array(m.verts));
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.handIBO); gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, new Uint16Array(m.indices));
    gl.bindVertexArray(null);
    this.handCount = m.count;
  }

  // ---------- frame ----------
  frustumPlanes(m) {
    const p = [];
    const r = (a, b, c, d) => { const l = Math.hypot(a, b, c); p.push([a / l, b / l, c / l, d / l]); };
    r(m[3] + m[0], m[7] + m[4], m[11] + m[8], m[15] + m[12]); r(m[3] - m[0], m[7] - m[4], m[11] - m[8], m[15] - m[12]);
    r(m[3] + m[1], m[7] + m[5], m[11] + m[9], m[15] + m[13]); r(m[3] - m[1], m[7] - m[5], m[11] - m[9], m[15] - m[13]);
    r(m[3] + m[2], m[7] + m[6], m[11] + m[10], m[15] + m[14]); r(m[3] - m[2], m[7] - m[6], m[11] - m[10], m[15] - m[14]);
    return p;
  }
  boxVisible(planes, x0, y0, z0, x1, y1, z1) {
    for (const [a, b, c, d] of planes) {
      if (a * (a > 0 ? x1 : x0) + b * (b > 0 ? y1 : y0) + c * (c > 0 ? z1 : z0) + d < 0) return false;
    } return true;
  }
  shadowMatrix(S, cam, L) {
    const R = S.shadowRadius, res = S.shadowRes, Vr = M4.lookDir([-L[0], -L[1], -L[2]], Math.abs(L[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0]);
    const lx = Vr[0] * cam[0] + Vr[4] * cam[1] + Vr[8] * cam[2], ly = Vr[1] * cam[0] + Vr[5] * cam[1] + Vr[9] * cam[2];
    const texel = 2 * R / res * 0.15 * 4;
    const T = M4.create(); T[12] = lx - Math.floor(lx / texel) * texel; T[13] = ly - Math.floor(ly / texel) * texel;
    return M4.mul(M4.ortho(-R, R, -R, R, -2 * R, 2 * R), M4.mul(T, Vr));
  }

  render(world, F, S, entities, hand) {
    const gl = this.gl;
    const w = Math.max(1, Math.round(this.canvas.width * S.resScale)), h = Math.max(1, Math.round(this.canvas.height * S.resScale));
    if (w !== this.w || h !== this.h) this.createTargets(w, h);
    if (this.shadowRes !== S.shadowRes) this.createShadowTargets(S.shadowRes);
    this.bindAllTextures();
    F.shadowMat = this.shadowMatrix(S, F.camPos, F.lightDir); F.shadowRadius = S.shadowRadius;
    const cam = F.camPos, planes = this.frustumPlanes(M4.mul(F.proj, F.view));
    const chunks = [];
    for (const ch of world.chunks.values()) if (ch.mesh || ch.water) chunks.push(ch);
    const off = ch => [ch.cx * CS - cam[0], -cam[1], ch.cz * CS - cam[2]];

    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.enable(gl.CULL_FACE); gl.disable(gl.BLEND);
    // ---- shadow maps ----
    const day = F.lightDir[1] > 0.02;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowF); gl.viewport(0, 0, S.shadowRes, S.shadowRes);
    gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); gl.disable(gl.CULL_FACE);
    const R2 = (S.shadowRadius + 24) ** 2;
    const inShadow = ch => { const dx = ch.cx * CS + 8 - cam[0], dz = ch.cz * CS + 8 - cam[2]; return dx * dx + dz * dz < R2; };
    if (day || true) {
      let p = this.use('terrainS', F); this.u1i(p, 'uShadowPass', 1); this.m3(p, 'uHandRot', [1, 0, 0, 0, 1, 0, 0, 0, 1]);
      for (const ch of chunks) if (ch.mesh && inShadow(ch)) { this.u3f(p, 'uChunkOffset', off(ch)); gl.bindVertexArray(ch.mesh.vao); gl.drawElements(gl.TRIANGLES, ch.mesh.count, ch.mesh.type, 0); }
      p = this.use('entityS', F); this.u1i(p, 'uShadowPass', 1); gl.bindVertexArray(this.cubeVAO);
      for (const e of entities) for (const part of e.parts) { this.m4(p, 'uModel', part.m); gl.drawArrays(gl.TRIANGLES, 0, 36); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowWF); gl.clear(gl.DEPTH_BUFFER_BIT);
      p = this.use('terrainS', F); this.u1i(p, 'uShadowPass', 1);
      for (const ch of chunks) if (ch.water && inShadow(ch)) { this.u3f(p, 'uChunkOffset', off(ch)); gl.bindVertexArray(ch.water.vao); gl.drawElements(gl.TRIANGLES, ch.water.count, ch.water.type, 0); }
    }
    gl.enable(gl.CULL_FACE);
    // ---- G-buffer ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.F.g); gl.viewport(0, 0, w, h);
    gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]); gl.clearBufferfv(gl.COLOR, 1, [0, 0, 0, 0]); gl.clearBufferfv(gl.COLOR, 2, [0, 0, 0, 0]); gl.clearBufferfv(gl.DEPTH, 0, [1]);
    let p = this.use('terrainG', F); this.u1i(p, 'uShadowPass', 0); this.u1i(p, 'uHand', 0); this.m3(p, 'uHandRot', [1, 0, 0, 0, 1, 0, 0, 0, 1]);
    this.chunkDraws = 0;
    for (const ch of chunks) {
      if (!ch.mesh) continue;
      const o = off(ch);
      if (!this.boxVisible(planes, o[0], 0 - cam[1], o[2], o[0] + CS, WH - cam[1], o[2] + CS)) continue;
      this.u3f(p, 'uChunkOffset', o); gl.bindVertexArray(ch.mesh.vao); gl.drawElements(gl.TRIANGLES, ch.mesh.count, ch.mesh.type, 0); this.chunkDraws++;
    }
    if (this.dropRanges && this.dropRanges.length) {
      gl.disable(gl.CULL_FACE); this.u3f(p, 'uChunkOffset', [0, 0, 0]); gl.bindVertexArray(this.dropVAO);
      for (const r of this.dropRanges) { this.m3(p, 'uHandRot', r.rot); gl.drawElements(gl.TRIANGLES, r.count, gl.UNSIGNED_SHORT, r.start * 2); }
      this.m3(p, 'uHandRot', [1, 0, 0, 0, 1, 0, 0, 0, 1]); gl.enable(gl.CULL_FACE);
    }
    p = this.use('entityG', F); this.u1i(p, 'uShadowPass', 0); gl.bindVertexArray(this.cubeVAO);
    for (const e of entities) {
      this.u2f(p, 'uEntLight', e.light[0], e.light[1]); this.u1f(p, 'uHurt', e.hurt || 0); this.u1i(p, 'uMat', MAT.ENTITY);
      for (const part of e.parts) {
        this.m4(p, 'uModel', part.m); this.u3f(p, 'uColor', part.color); this.u3f(p, 'uColor2', part.color2 || [0, 0, 0]);
        this.u1i(p, 'uFace', part.face || 0); this.u3f(p, 'uTexScale', part.tex || [8, 8, 8]); this.u1f(p, 'uEmis', part.emis || 0);
        gl.drawArrays(gl.TRIANGLES, 0, 36);
      }
    }
    // ---- held item / arm ----
    if (hand) {
      gl.depthRange(0, 0.01); // hand always in front of the world, and identifiable by depth in later passes
      if (hand.arm) {
        p = this.use('entityG', F); gl.bindVertexArray(this.cubeVAO);
        this.u2f(p, 'uEntLight', hand.light[0], hand.light[1]); this.u1f(p, 'uHurt', 0); this.u1i(p, 'uMat', MAT.HAND); this.u1i(p, 'uFace', 0);
        this.m4(p, 'uModel', hand.arm); this.u3f(p, 'uColor', [0.78, 0.56, 0.42]); this.u3f(p, 'uTexScale', [4, 12, 4]);
        gl.drawArrays(gl.TRIANGLES, 0, 36);
      }
      if (this.handCount) {
        gl.disable(gl.CULL_FACE);
        p = this.use('terrainG', F); this.u1i(p, 'uShadowPass', 0); this.u1i(p, 'uHand', 1); this.u3f(p, 'uChunkOffset', [0, 0, 0]); this.m3(p, 'uHandRot', hand.rot);
        gl.bindVertexArray(this.handVAO); gl.drawElements(gl.TRIANGLES, this.handCount, gl.UNSIGNED_SHORT, 0);
        gl.enable(gl.CULL_FACE);
      }
      gl.depthRange(0, 1);
    }
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    // ---- deferred lighting ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.F.hdr);
    p = this.use('deferred', F);
    this.u3f(p, 'uSel', F.sel || [0, 0, 0]); this.u1f(p, 'uSelOn', F.sel ? 1 : 0); this.u1f(p, 'uBreak', F.breakProgress || 0);
    this.u1f(p, 'uFlicker', F.flicker); this.u1f(p, 'uHeldLight', F.heldLight); this.u2f(p, 'uHandLight', F.handLight[0], F.handLight[1]);
    gl.bindVertexArray(this.fsVAO); gl.drawArrays(gl.TRIANGLES, 0, 3);
    // ---- water (copy opaque depth, then translucent surfaces with depth write) ----
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.F.g); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.F.water);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.F.water); gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    p = this.use('water', F); this.u1i(p, 'uShadowPass', 0); this.m3(p, 'uHandRot', [1, 0, 0, 0, 1, 0, 0, 0, 1]);
    const rip = F.ripples || []; this.u1i(p, 'uRippleCount', rip.length >> 2); if (rip.length) this.u4fv(p, 'uRipples', rip);
    for (const ch of chunks) {
      if (!ch.water) continue; const o = off(ch);
      if (!this.boxVisible(planes, o[0], -cam[1], o[2], o[0] + CS, WH - cam[1], o[2] + CS)) continue;
      this.u3f(p, 'uChunkOffset', o); gl.bindVertexArray(ch.water.vao); gl.drawElements(gl.TRIANGLES, ch.water.count, ch.water.type, 0);
    }
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(this.fsVAO);
    // ---- volumetric light (half res) ----
    if (S.vl) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.F.vl); gl.viewport(0, 0, Math.max(1, w >> 1), Math.max(1, h >> 1));
      this.use('vl', F); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.viewport(0, 0, w, h);
    }
    // ---- composite: water, reflections, fog ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.F.comp); this.use('composite', F); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE0 + UNIT.comp); gl.generateMipmap(gl.TEXTURE_2D);
    // ---- exposure ----
    const prev = this.expoIndex, next = 1 - prev;
    gl.activeTexture(gl.TEXTURE0 + UNIT.expo); gl.bindTexture(gl.TEXTURE_2D, this.expo[prev]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.expoF[next]); gl.viewport(0, 0, 1, 1);
    p = this.use('exposure', F); this.u1f(p, 'uDt', F.dt); this.u1f(p, 'uMaxLod', this.compLevels - 1); gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.expoIndex = next; gl.bindTexture(gl.TEXTURE_2D, this.expo[next]);
    // ---- tonemap ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.F.ldr); gl.viewport(0, 0, w, h);
    p = this.use('tonemap', F); this.u1f(p, 'uHurt', F.hurt || 0); this.u1f(p, 'uHealthLow', F.healthLow || 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
    // ---- final ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    p = this.use('final', F); this.u2f(p, 'uRes', w, h); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }
}
