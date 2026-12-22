// Palmetto Heat nature: a cloud sky, distant hills, wind-blown grass, real palms and swamp cypress.
// Everything is built in code (canvas textures and generated meshes), so nothing extra is downloaded.
import * as THREE from "./vendor/three.module.js";

const NOISE = `
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<OCT;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p+vec2(17.1,9.2);a*=.5;}return s;}
`;

function noFlip(sh) { sh.fragmentShader = sh.fragmentShader.replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\n  normal = normalize( vNormal );"); }
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// ---------------------------------------------------------------- sky
export function makeSky(scene, sunDir) {
  const mat = new THREE.ShaderMaterial({
    fog: false, depthWrite: false, side: THREE.BackSide,
    defines: { OCT: 5 },
    uniforms: {
      uZenith: { value: new THREE.Color(0x2f74cf) }, uHorizon: { value: new THREE.Color(0x8fcaff) },
      uSunDir: { value: sunDir.clone() }, uSunCol: { value: new THREE.Color(1, 0.95, 0.85) },
      uNight: { value: 0 }, uDusk: { value: 0 }, uTime: { value: 0 }, uCover: { value: 0.5 },
    },
    vertexShader: `varying vec3 vDir;
      void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.); gl_Position = p; gl_Position.z = p.w * 0.99999; }`,
    fragmentShader: `varying vec3 vDir;
      uniform vec3 uZenith,uHorizon,uSunDir,uSunCol; uniform float uNight,uDusk,uTime,uCover;
      ${NOISE}
      void main(){
        vec3 d = normalize(vDir); float y = max(d.y, 0.);
        vec3 col = mix(uHorizon, uZenith, pow(y, 0.5));
        float sd = max(dot(d, uSunDir), 0.);
        float day = 1. - uNight;
        col += uSunCol * (pow(sd, 900.) * 30. + pow(sd, 60.) * 0.35 + pow(sd, 6.) * 0.12) * day;
        // stars and a moon at night
        float sn = smoothstep(0.45, 0.85, uNight);
        if (sn > 0. && d.y > 0.) {
          vec2 g = floor(d.xz / (d.y + 0.3) * 260.); float st = step(0.9975, h21(g));
          col += vec3(st) * sn * smoothstep(0., 0.25, d.y) * (0.6 + 0.4 * sin(uTime * 3. + h21(g + 3.) * 40.));
          float md = max(dot(d, normalize(vec3(-uSunDir.x, uSunDir.y, -uSunDir.z))), 0.);
          col += vec3(0.85, 0.9, 1.) * (smoothstep(0.9993, 0.9996, md) * 1.4 + pow(md, 200.) * 0.25) * sn;
        }
        // two layers of drifting cumulus, lit from the sun side
        if (d.y > 0.) {
          vec2 uv = d.xz / (d.y + 0.08) * 0.9 + uTime * vec2(0.0035, 0.0018);
          vec2 tS = uSunDir.xz * 0.06;
          float n = fbm(uv * 1.4), n2 = fbm(uv * 1.4 + tS);
          float c = smoothstep(uCover, uCover + 0.3, n);
          float shade = clamp(0.62 + (n - n2) * 5., 0.25, 1.15);
          vec3 base = mix(vec3(0.55, 0.6, 0.7), vec3(1.0), shade);
          base = mix(base, base * vec3(1.0, 0.66, 0.5) + vec3(0.12, 0.03, 0.0), uDusk * 0.85);
          base *= mix(1.0, 0.09, uNight);
          base += uSunCol * pow(sd, 14.) * (1. - c) * 0.9 * day; // bright edges toward the sun
          float far = smoothstep(0.0, 0.22, d.y);
          col = mix(col, base, c * far * 0.96);
          // thin high cirrus
          float ci = vn(vec2(uv.x * 0.6, uv.y * 4.) + uTime * 0.002) * vn(uv * 2.3);
          col = mix(col, mix(vec3(1.), base, 0.3), smoothstep(0.35, 0.7, ci) * 0.35 * far * (1. - c));
        }
        col = mix(uHorizon, col, smoothstep(-0.02, 0.07, d.y)); // haze where the sky meets the sea
        gl_FragColor = vec4(col, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(500, 48, 24), mat);
  mesh.renderOrder = -10; mesh.frustumCulled = false; mesh.userData.noShadow = true;
  scene.add(mesh);

  // far hills and mountains across the water to the west, plus a few low keys elsewhere
  const r = rng(4242), pos = [], col = [];
  const ridge = (rad, hMax, a0, a1, seed, shade) => {
    const N = 160, rr = rng(seed);
    const ph = [rr() * 9, rr() * 9, rr() * 9];
    for (let k = 0; k < N; k++) {
      const t0 = k / N, t1 = (k + 1) / N;
      const pts = [t0, t1].map((t) => {
        const a = a0 + (a1 - a0) * t, edge = Math.sin(Math.PI * t);
        const h = hMax * edge * (0.45 + 0.3 * Math.sin(a * 7 + ph[0]) + 0.18 * Math.sin(a * 19 + ph[1]) + 0.07 * Math.sin(a * 53 + ph[2]));
        return [Math.cos(a) * rad, Math.max(0.5, h), Math.sin(a) * rad];
      });
      const [p0, p1] = pts;
      pos.push(p0[0], -4, p0[2], p1[0], -4, p1[2], p1[0], p1[1], p1[2], p0[0], -4, p0[2], p1[0], p1[1], p1[2], p0[0], p0[1], p0[2]);
      for (const yy of [0, 0, 1, 0, 1, 1]) col.push(shade, yy, 0);
    }
  };
  ridge(470, 70, Math.PI * 0.62, Math.PI * 1.38, 11, 0.0); // tall mainland range behind
  ridge(430, 34, Math.PI * 0.7, Math.PI * 1.32, 12, 0.45); // nearer wooded hills
  ridge(445, 12, -0.5, 0.25, 13, 0.8); // a low key out to the east
  ridge(455, 16, Math.PI * 1.55, Math.PI * 1.75, 14, 0.7);
  void r;
  const hg = new THREE.BufferGeometry();
  hg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  hg.setAttribute("aInfo", new THREE.Float32BufferAttribute(col, 3));
  const hmat = new THREE.ShaderMaterial({
    fog: false, depthWrite: false,
    defines: { OCT: 4 },
    uniforms: { uHorizon: mat.uniforms.uHorizon, uNight: mat.uniforms.uNight, uDusk: mat.uniforms.uDusk, uSunDir: mat.uniforms.uSunDir },
    vertexShader: `attribute vec3 aInfo; varying vec3 vInfo; varying vec3 vP;
      void main(){ vInfo = aInfo; vP = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.); gl_Position = p; gl_Position.z = p.w * 0.99998; }`,
    fragmentShader: `varying vec3 vInfo; varying vec3 vP; uniform vec3 uHorizon,uSunDir; uniform float uNight,uDusk;
      ${NOISE}
      void main(){
        float shade = vInfo.x, h = vInfo.y;
        vec3 rock = mix(vec3(0.17,0.25,0.2), vec3(0.32,0.38,0.42), smoothstep(30., 70., vP.y));
        float tex = fbm(vec2(atan(vP.z, vP.x) * 90., vP.y * 0.15));
        rock *= 0.75 + tex * 0.5;
        float lit = 0.6 + 0.4 * max(0., dot(normalize(vec3(vP.x, 0., vP.z)), -uSunDir));
        rock *= lit;
        rock = mix(rock, rock * vec3(1.2, 0.8, 0.7), uDusk * 0.6);
        rock *= mix(1., 0.25, uNight);
        float haze = mix(0.55, 0.85, shade) - h * 0.12;
        gl_FragColor = vec4(mix(rock, uHorizon, clamp(haze, 0., 1.)), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const hills = new THREE.Mesh(hg, hmat); hills.renderOrder = -9; hills.frustumCulled = false; hills.userData.noShadow = true;
  scene.add(hills);

  const zen = { day: new THREE.Color(0x2c6fd0), dusk: new THREE.Color(0x3b4c8e), night: new THREE.Color(0x03020b) };
  return {
    set lowDetail(v) { mat.defines.OCT = v ? 3 : 5; mat.needsUpdate = true; },
    update(cam, t, horizon, night, dusk, sunColor) {
      mesh.position.copy(cam); hills.position.set(cam.x, 0, cam.z);
      const u = mat.uniforms;
      u.uTime.value = t; u.uNight.value = night; u.uDusk.value = dusk; u.uHorizon.value.copy(horizon);
      u.uZenith.value.copy(zen.day).lerp(zen.night, night).lerp(zen.dusk, dusk * 0.6);
      u.uSunCol.value.copy(sunColor);
      u.uCover.value = 0.48 + 0.06 * Math.sin(t * 0.01);
    },
  };
}

// ---------------------------------------------------------------- wind
export const wind = { time: { value: 0 }, push: { value: new THREE.Vector3(0, 0, -99) }, cam: { value: new THREE.Vector3() } };

// ---------------------------------------------------------------- grass
// Blades are built in 10 m tiles around the camera, only where the ground is painted green.
export function makeGrass(scene, { kindAt, colorAt }) {
  const T = 10;
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const uRad = { value: 40 };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = wind.time; sh.uniforms.uPush = wind.push; sh.uniforms.uCam = wind.cam; sh.uniforms.uRad = uRad;
    noFlip(sh);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 aWind; uniform float uTime, uRad; uniform vec3 uPush, uCam;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        { vec2 root = aWind.xy; float k = aWind.z * aWind.z, hgt = aWind.w;
          float fade = smoothstep(uRad, uRad - 9., distance(root, uCam.xz));
          transformed.y *= fade;
          float w = sin(uTime * 1.9 + root.x * 0.23 + root.y * 0.17) * 0.55 + sin(uTime * 3.7 + root.x * 0.9 - root.y * 0.6) * 0.18
                  + 0.7 * sin(uTime * 0.55 + root.x * 0.035 + root.y * 0.02);
          transformed.xz += vec2(0.8, 0.45) * (w + 0.6) * k * hgt * 0.28;
          vec2 dp = root - uPush.xy; float dl = length(dp);
          float pu = smoothstep(uPush.z, uPush.z * 0.3, dl);
          transformed.xz += (dp / max(dl, 0.05)) * pu * k * hgt * 0.9; transformed.y -= pu * k * hgt * 0.45; }`);
  };
  mat.customProgramCacheKey = () => "ph-grass";

  const tiles = new Map();
  let density = 6;
  function build(ti, tj) {
    const r = rng((ti * 73856093) ^ (tj * 19349663)), x0 = ti * T, z0 = tj * T;
    const n = Math.round(T * T * density);
    const P = [], C = [], W = [], I = [];
    let v = 0;
    for (let k = 0; k < n; k++) {
      const x = x0 + r() * T, z = z0 + r() * T, kind = kindAt(x, z);
      if (!kind) continue;
      const marsh = kind === 2;
      const h = marsh ? 0.55 + r() * 0.95 : 0.2 + r() * 0.3, wdt = marsh ? 0.022 + r() * 0.012 : 0.016 + r() * 0.014;
      const a = r() * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      const lean = (r() - 0.5) * 0.25 * h, lx = Math.cos(a + 1.57) * lean, lz = Math.sin(a + 1.57) * lean;
      // natural greens: the painted ground colour pulled toward real turf, with dry and yellow blades mixed in
      const gc0 = colorAt(x, z), vary = 0.75 + r() * 0.45, dry = r() < 0.12 ? 0.5 + r() * 0.5 : r() * 0.15;
      const gc = [gc0[0] * 0.4 + 0.045, gc0[1] * 0.4 + 0.11, gc0[2] * 0.25 + 0.012];
      const base = [gc[0] * 0.35 * vary, gc[1] * 0.42 * vary, gc[2] * 0.3 * vary];
      const tip = marsh ? [0.28 + dry * 0.25, 0.27 + dry * 0.12, 0.09] : [(gc[0] * 1.3 + dry * 0.2) * vary, (gc[1] * 1.35 + dry * 0.08) * vary, gc[2] * 0.9 * vary];
      const segs = [[0, 1], [0.35, 0.8], [0.7, 0.5], [1, 0]];
      for (const [t, wf] of segs) {
        const ox = lx * t * t, oz = lz * t * t, yy = t * h;
        const c = [base[0] + (tip[0] - base[0]) * t, base[1] + (tip[1] - base[1]) * t, base[2] + (tip[2] - base[2]) * t];
        if (wf > 0) {
          P.push(x + ox - ca * wdt * wf, yy, z + oz - sa * wdt * wf, x + ox + ca * wdt * wf, yy, z + oz + sa * wdt * wf);
          C.push(...c, ...c); W.push(x, z, t, h, x, z, t, h);
        } else { P.push(x + ox, yy, z + oz); C.push(...c); W.push(x, z, t, h); }
      }
      // indices for 3 quads tapering to a point: verts v..v+6
      I.push(v, v + 1, v + 2, v + 1, v + 3, v + 2, v + 2, v + 3, v + 4, v + 3, v + 5, v + 4, v + 4, v + 5, v + 6);
      v += 7;
    }
    if (!v) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3));
    g.setAttribute("aWind", new THREE.Float32BufferAttribute(W, 4));
    const N = new Float32Array(v * 3); for (let k = 0; k < v; k++) N[k * 3 + 1] = 1;
    g.setAttribute("normal", new THREE.BufferAttribute(N, 3));
    g.setIndex(I);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(x0 + T / 2, 0.6, z0 + T / 2), T * 0.75 + 1);
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix();
    return m;
  }
  let enabled = true;
  return {
    setLevel(level) { // 0 off, 1 light, 2 full
      const d = [0, 5, 13][level] || 0, rad = [0, 24, 36][level] || 0;
      enabled = level > 0; uRad.value = rad;
      if (d !== density) { density = d; for (const [, m] of tiles) if (m) { scene.remove(m); m.geometry.dispose(); } tiles.clear(); }
      for (const [, m] of tiles) if (m) m.visible = enabled;
    },
    update(cx, cz) {
      if (!enabled) return;
      const rad = uRad.value, ci = Math.floor(cx / T), cj = Math.floor(cz / T), span = Math.ceil(rad / T) + 1;
      const want = [];
      for (let di = -span; di <= span; di++) for (let dj = -span; dj <= span; dj++) {
        const i = ci + di, j = cj + dj, d = Math.hypot((i + 0.5) * T - cx, (j + 0.5) * T - cz);
        if (d < rad + T && !tiles.has(i + "," + j)) want.push([d, i, j]);
      }
      want.sort((a, b) => a[0] - b[0]);
      for (let k = 0; k < Math.min(4, want.length); k++) { const [, i, j] = want[k], m = build(i, j); tiles.set(i + "," + j, m); if (m) scene.add(m); }
      for (const [key, m] of tiles) {
        const [i, j] = key.split(",").map(Number);
        if (Math.hypot((i + 0.5) * T - cx, (j + 0.5) * T - cz) > rad + T * 2.5) { if (m) { scene.remove(m); m.geometry.dispose(); } tiles.delete(key); }
      }
    },
  };
}

// ---------------------------------------------------------------- textures
function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const frondTex = () => canvasTex(128, 512, (g, w, h) => {
  // a palm frond seen from above: a stalk up the middle and leaflets sweeping out toward the tip (tip at the top)
  g.clearRect(0, 0, w, h);
  g.fillStyle = "#fff"; g.fillRect(0, h - 14, w, 14); // solid strip at the base: stalk and coconuts sample here
  const r = rng(77);
  for (let y = h - 20; y > 8; y -= 3) {
    const t = 1 - y / h;
    for (const s of [-1, 1]) {
      const len = (w / 2 - 4) * (0.55 + 0.45 * Math.sin(Math.min(1, t * 1.25) * Math.PI)) * (0.85 + r() * 0.15);
      const l = 175 + r() * 80;
      g.strokeStyle = `rgb(${l * 0.82 | 0},${l | 0},${l * 0.7 | 0})`; g.lineWidth = 2.2 + r() * 1.2;
      g.beginPath(); g.moveTo(w / 2, y); g.quadraticCurveTo(w / 2 + s * len * 0.5, y - 6, w / 2 + s * len, y - 22 - r() * 8); g.stroke();
    }
  }
  g.strokeStyle = "#e6e2b8"; g.lineWidth = 4; g.beginPath(); g.moveTo(w / 2, h); g.lineTo(w / 2, 4); g.stroke();
});
const barkTex = () => {
  const t = canvasTex(64, 256, (g, w, h) => {
    const r = rng(5);
    g.fillStyle = "#8a7a63"; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 6 + r() * 5) {
      g.fillStyle = `rgba(60,48,36,${0.35 + r() * 0.3})`; g.fillRect(0, y, w, 1.5 + r() * 1.5);
      g.fillStyle = `rgba(200,185,160,${0.15 + r() * 0.15})`; g.fillRect(0, y + 2.5, w, 1);
    }
    for (let k = 0; k < 400; k++) { g.fillStyle = `rgba(${r() < 0.5 ? "40,30,20" : "180,170,150"},${r() * 0.15})`; g.fillRect(r() * w, r() * h, 1 + r() * 3, 1); }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
};
const cypressBarkTex = () => {
  const t = canvasTex(64, 256, (g, w, h) => {
    const r = rng(9);
    g.fillStyle = "#6e5a4a"; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 3 + r() * 4) { g.fillStyle = `rgba(${r() < 0.5 ? "40,30,25" : "150,130,115"},${0.3 + r() * 0.3})`; g.fillRect(x, 0, 1 + r() * 1.5, h); }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
};
const needleTex = () => canvasTex(256, 256, (g, w, h) => {
  // feathery cypress sprays
  const r = rng(31);
  for (let k = 0; k < 70; k++) {
    const cx = w / 2 + (r() - 0.5) * w * 0.6, cy = h / 2 + (r() - 0.5) * h * 0.6, a = r() * 6.28, L = 30 + r() * 45;
    const l = 150 + r() * 90;
    g.strokeStyle = `rgb(${l * 0.6 | 0},${l * 0.85 | 0},${l * 0.45 | 0})`;
    g.lineWidth = 1.4; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * L, cy + Math.sin(a) * L); g.stroke();
    g.lineWidth = 1.1;
    for (let s = 0.15; s < 1; s += 0.08) {
      const px = cx + Math.cos(a) * L * s, py = cy + Math.sin(a) * L * s, ll = 7 * (1 - s * 0.6);
      for (const sd of [-1, 1]) { g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(a + sd * 1.1) * ll, py + Math.sin(a + sd * 1.1) * ll); g.stroke(); }
    }
  }
});
const mossTex = () => canvasTex(128, 256, (g, w, h) => {
  // Spanish moss: grey-green strands hanging down
  const r = rng(13);
  for (let k = 0; k < 90; k++) {
    const x = 8 + r() * (w - 16), L = h * (0.3 + r() * 0.65), l = 150 + r() * 70;
    g.strokeStyle = `rgba(${l * 0.86 | 0},${l * 0.92 | 0},${l * 0.8 | 0},0.95)`; g.lineWidth = 1 + r();
    g.beginPath(); g.moveTo(x, 0); let xx = x;
    for (let y = 0; y < L; y += 8) { xx += (r() - 0.5) * 4; g.lineTo(xx, y); }
    g.stroke();
  }
});

// sway shader shared by palm fronds, trunks and cypress foliage (attribute aSway: 0 at the root, 1 at the tips)
function addSway(mat, key, amount) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = wind.time;
    if (mat.side === THREE.DoubleSide) noFlip(sh);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aSway; uniform float uTime;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        { vec3 ip = vec3(0.);
          #ifdef USE_INSTANCING
            ip = instanceMatrix[3].xyz;
          #endif
          float ph = ip.x * 0.13 + ip.z * 0.09;
          float s = sin(uTime * 1.3 + ph) * 0.6 + sin(uTime * 2.9 + ph * 2.1 + position.x) * 0.25 + 0.35;
          transformed.x += s * aSway * ${amount.toFixed(3)};
          transformed.z += s * aSway * ${(amount * 0.55).toFixed(3)};
          transformed.y -= abs(s) * aSway * ${(amount * 0.25).toFixed(3)}; }`);
  };
  mat.customProgramCacheKey = () => key;
}

// ---------------------------------------------------------------- palms
function palmModel(seed) {
  const r = rng(seed);
  const H = 7.5 + r() * 3.5, lean = 0.6 + r() * 2.2, la = r() * Math.PI * 2;
  const top = new THREE.Vector3(Math.cos(la) * lean, H, Math.sin(la) * lean);
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0), new THREE.Vector3(top.x * 0.15, H * 0.33, top.z * 0.15),
    new THREE.Vector3(top.x * 0.5, H * 0.68, top.z * 0.5), top]);
  // trunk: rings along the curve, wider at the foot, with knobbly growth rings
  const RS = 9, LS = 22, tp = [], tu = [], tn = [], ts = [], ti = [];
  for (let i = 0; i <= LS; i++) {
    const t = i / LS, p = curve.getPointAt(t), tan = curve.getTangentAt(t);
    const ax = new THREE.Vector3(1, 0, 0); const b = new THREE.Vector3().crossVectors(tan, ax).normalize(), n = new THREE.Vector3().crossVectors(b, tan).normalize();
    const rad = (0.42 - 0.2 * t + (t < 0.06 ? (0.06 - t) * 4 : 0)) * (1 + 0.05 * Math.sin(t * H * 6.5));
    for (let k = 0; k <= RS; k++) {
      const a = (k / RS) * Math.PI * 2, nx = n.x * Math.cos(a) + b.x * Math.sin(a), ny = n.y * Math.cos(a) + b.y * Math.sin(a), nz = n.z * Math.cos(a) + b.z * Math.sin(a);
      tp.push(p.x + nx * rad, p.y + ny * rad, p.z + nz * rad); tn.push(nx, ny, nz); tu.push(k / RS, t * H / 1.6); ts.push(t * t * 0.35);
    }
  }
  for (let i = 0; i < LS; i++) for (let k = 0; k < RS; k++) { const a = i * (RS + 1) + k, b2 = a + RS + 1; ti.push(a, b2, a + 1, a + 1, b2, b2 + 1); }
  const trunk = new THREE.BufferGeometry();
  trunk.setAttribute("position", new THREE.Float32BufferAttribute(tp, 3)); trunk.setAttribute("normal", new THREE.Float32BufferAttribute(tn, 3));
  trunk.setAttribute("uv", new THREE.Float32BufferAttribute(tu, 2)); trunk.setAttribute("aSway", new THREE.Float32BufferAttribute(ts, 1)); trunk.setIndex(ti);

  // fronds: V-folded strips arching out from the crown and drooping under their own weight
  const fp = [], fn = [], fu = [], fc = [], fs = [], fi = [];
  let v = 0;
  const NF = 13 + Math.floor(r() * 6), SEG = 10;
  for (let f = 0; f < NF; f++) {
    const az = (f / NF) * Math.PI * 2 + r() * 0.4, dead = f < NF && r() < 0.14;
    const L = (dead ? 3.0 : 3.9) + r() * 1.3, up = dead ? -0.9 - r() * 0.5 : 0.2 + r() * 0.75, wMax = 0.85 + r() * 0.3;
    const dx = Math.cos(az), dz = Math.sin(az), px = -dz, pz = dx;
    let x = top.x, y = top.y + 0.15, z = top.z, el = up;
    const col = dead ? [0.55 + r() * 0.1, 0.43, 0.25] : [0.33 + r() * 0.12, 0.56 + r() * 0.12, 0.2 + r() * 0.06];
    for (let s = 0; s <= SEG; s++) {
      const t = s / SEG, wid = wMax * Math.sin(Math.min(1, t * 1.4 + 0.08) * Math.PI) * (t < 0.08 ? t / 0.08 * 0.3 : 1);
      const fold = wid * 0.35;
      // left edge, spine, right edge
      const pts = [[x - px * wid, y - fold, z - pz * wid], [x, y, z], [x + px * wid, y - fold, z + pz * wid]];
      pts.forEach(([X, Y, Z], k) => {
        fp.push(X, Y, Z); fu.push(k / 2, t * 0.97 + 0.0); fc.push(...col); fs.push(t * t * 0.55 + 0.12);
        const ny = 1, nx = (k - 1) * -px * 0.5, nz = (k - 1) * -pz * 0.5; const l = Math.hypot(nx, ny, nz); fn.push(nx / l, ny / l, nz / l);
      });
      const step = L / SEG; x += dx * Math.cos(el) * step; z += dz * Math.cos(el) * step; y += Math.sin(el) * step; el -= (dead ? 0.13 : 0.2 + t * 0.1);
    }
    for (let s = 0; s < SEG; s++) { const a = v + s * 3; fi.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5); }
    v += (SEG + 1) * 3;
  }
  // coconuts: little spheres under the crown, mapped to the solid strip of the frond texture
  const nuts = 2 + Math.floor(r() * 4);
  for (let k = 0; k < nuts; k++) {
    const s = new THREE.SphereGeometry(0.16 + r() * 0.04, 7, 5), a = r() * 6.28;
    s.translate(top.x + Math.cos(a) * 0.32, top.y - 0.25 - r() * 0.2, top.z + Math.sin(a) * 0.32);
    const P = s.attributes.position, N = s.attributes.normal, base = v, c = r() < 0.5 ? [0.36, 0.26, 0.14] : [0.45, 0.5, 0.2];
    for (let q = 0; q < P.count; q++) { fp.push(P.getX(q), P.getY(q), P.getZ(q)); fn.push(N.getX(q), N.getY(q), N.getZ(q)); fu.push(0.5, 0.01); fc.push(...c); fs.push(0.12); }
    const ix = s.index.array; for (let q = 0; q < ix.length; q++) fi.push(base + ix[q]);
    v += P.count;
  }
  const fr = new THREE.BufferGeometry();
  fr.setAttribute("position", new THREE.Float32BufferAttribute(fp, 3)); fr.setAttribute("normal", new THREE.Float32BufferAttribute(fn, 3));
  fr.setAttribute("uv", new THREE.Float32BufferAttribute(fu, 2)); fr.setAttribute("color", new THREE.Float32BufferAttribute(fc, 3));
  fr.setAttribute("aSway", new THREE.Float32BufferAttribute(fs, 1)); fr.setIndex(fi);
  return { trunk, fr, H };
}

// ---------------------------------------------------------------- swamp cypress
function cypressModel(seed) {
  const r = rng(seed);
  const H = 11 + r() * 5;
  // trunk: strongly buttressed foot tapering to a narrow top
  const trunk = new THREE.CylinderGeometry(0.16, 0.5, H, 9, 12, true); trunk.translate(0, H / 2, 0);
  const P = trunk.attributes.position, sw = [];
  for (let k = 0; k < P.count; k++) {
    const y = P.getY(k), t = y / H, x = P.getX(k), z = P.getZ(k), a = Math.atan2(z, x);
    const flare = 1 + Math.max(0, 0.22 - t) * 4.2 * (0.7 + 0.3 * Math.sin(a * 5));
    P.setXYZ(k, x * flare + Math.sin(t * 3 + seed) * 0.25 * t, y, z * flare); sw.push(t * t * 0.2);
  }
  trunk.computeVertexNormals(); trunk.setAttribute("aSway", new THREE.Float32BufferAttribute(sw, 1));
  const uv = trunk.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setY(k, uv.getY(k) * H / 3);
  // foliage: clusters of crossed leaf cards in tiers, plus moss hanging off the branches
  const leaf = [], moss = [];
  const card = (list, cx, cy, cz, sx, sy, rot, tilt, sway) => {
    const g = new THREE.PlaneGeometry(sx, sy); g.rotateX(tilt); g.rotateY(rot); g.translate(cx, cy, cz);
    g.setAttribute("aSway", new THREE.Float32BufferAttribute(new Array(4).fill(sway), 1)); list.push(g);
  };
  const tiers = 5 + Math.floor(r() * 3);
  for (let k = 0; k < tiers; k++) {
    const t = 0.45 + (k / tiers) * 0.55, y = H * t, reach = (1 - t) * 4.2 + 1.2;
    const arms = 3 + Math.floor(r() * 2);
    for (let a = 0; a < arms; a++) {
      const az = r() * 6.28, d = reach * (0.5 + r() * 0.5), cx = Math.cos(az) * d, cz = Math.sin(az) * d, sz = 2 + r() * 1.6;
      for (let q = 0; q < 3; q++) card(leaf, cx, y + (r() - 0.5) * 0.6, cz, sz * 1.3, sz, (q / 3) * Math.PI + r(), -Math.PI / 2 + (r() - 0.5) * 0.9, 0.25 + t * 0.3);
      if (r() < 0.65) card(moss, cx * 0.8, y - 1.1, cz * 0.8, 1 + r() * 0.6, 2.2 + r() * 1.2, az, 0, 0.45);
    }
  }
  const merge = (list) => {
    const n = list.reduce((s, g) => s + g.attributes.position.count, 0), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uvs = new Float32Array(n * 2), sw2 = new Float32Array(n), idx = [];
    let o = 0;
    for (const g of list) {
      pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); uvs.set(g.attributes.uv.array, o * 2); sw2.set(g.attributes.aSway.array, o);
      for (const i of g.index.array) idx.push(i + o); o += g.attributes.position.count;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(uvs, 2)); g.setAttribute("aSway", new THREE.BufferAttribute(sw2, 1)); g.setIndex(idx);
    // light the leaf cards as a rounded canopy rather than flat cards
    const N2 = g.attributes.normal, P2 = g.attributes.position;
    for (let k = 0; k < N2.count; k++) { const x = P2.getX(k), y = P2.getY(k) - H * 0.7, z = P2.getZ(k), l = Math.hypot(x, y, z) || 1; N2.setXYZ(k, x / l * 0.6, 0.6 + y / l * 0.4, z / l * 0.6); }
    return g;
  };
  return { trunk, leaf: merge(leaf), moss: merge(moss), H };
}

// ---------------------------------------------------------------- the forest
// trees: [{x, z, kind: "palm" | "cypress"}]. Returns colliders and a per-frame update that culls far trees.
export function makeTrees(scene, trees) {
  const VAR = 6;
  const barkMat = new THREE.MeshStandardMaterial({ map: barkTex(), roughness: 0.95 });
  const frondMat = new THREE.MeshStandardMaterial({ map: frondTex(), vertexColors: true, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.75 });
  const cBarkMat = new THREE.MeshStandardMaterial({ map: cypressBarkTex(), roughness: 0.95 });
  const needleMat = new THREE.MeshStandardMaterial({ map: needleTex(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.8, color: 0x8fae6a });
  const mossMat = new THREE.MeshStandardMaterial({ map: mossTex(), alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.9, color: 0xbcc4ae });
  addSway(barkMat, "ph-bark", 0.35); addSway(frondMat, "ph-frond", 0.55); addSway(cBarkMat, "ph-cbark", 0.3); addSway(needleMat, "ph-needle", 0.45); addSway(mossMat, "ph-moss", 0.7);

  const groups = []; // {meshes:[...], items:[{x,z,m}]}
  const palmV = [], cypV = [];
  for (let k = 0; k < VAR; k++) { const p = palmModel(101 + k * 17); palmV.push({ meshes: [[p.trunk, barkMat], [p.fr, frondMat]], items: [] }); }
  for (let k = 0; k < 3; k++) { const c = cypressModel(301 + k * 29); cypV.push({ meshes: [[c.trunk, cBarkMat], [c.leaf, needleMat], [c.moss, mossMat]], items: [] }); }
  const colliders = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sv = new THREE.Vector3(), pv = new THREE.Vector3();
  const r = rng(2024);
  for (const t of trees) {
    const cyp = t.kind === "cypress", list = cyp ? cypV : palmV, grp = list[Math.floor(r() * list.length)];
    const s = cyp ? 0.85 + r() * 0.4 : 0.85 + r() * 0.3;
    e.set(0, r() * Math.PI * 2, 0); q.setFromEuler(e); sv.set(s, s, s); pv.set(t.x, 0, t.z);
    grp.items.push({ x: t.x, z: t.z, m: new THREE.Matrix4().compose(pv, q, sv) });
    colliders.push({ x: t.x, z: t.z, r: (cyp ? 0.75 : 0.42) * s });
  }
  for (const grp of [...palmV, ...cypV]) {
    grp.inst = grp.meshes.map(([geo, mat]) => {
      const im = new THREE.InstancedMesh(geo, mat, Math.max(1, grp.items.length));
      im.count = 0; im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; scene.add(im); return im;
    });
  }
  let tick = 0;
  return {
    colliders,
    update(cx, cz, viewDist, force) {
      if (!force && (tick++ % 20)) return;
      const d2 = viewDist * viewDist;
      for (const grp of [...palmV, ...cypV]) {
        let n = 0;
        for (const it of grp.items) {
          const dx = it.x - cx, dz = it.z - cz;
          if (dx * dx + dz * dz > d2) continue;
          for (const im of grp.inst) im.setMatrixAt(n, it.m);
          n++;
        }
        for (const im of grp.inst) { im.count = n; im.instanceMatrix.needsUpdate = true; }
      }
    },
  };
}
