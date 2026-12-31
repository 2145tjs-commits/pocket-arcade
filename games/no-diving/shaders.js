// Every shader in the place. Rooms are lit in their own space: each has its own sun, which is part of what is wrong with them.
const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler3D; precision highp sampler2DShadow; precision highp sampler2DArray;
const float PI = 3.14159265; const vec3 SUN = normalize(vec3(0.80, 0.47, 0.36)), SUNE = vec3(26.5, 17.2, 9.0);
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 hash2(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
`;
export const FULL_VS = `#version 300 es
out vec2 uv; void main() { uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0); }`;
export const ROOM_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec2 aL; layout(location=3) in float aM; layout(location=4) in vec3 aT;
uniform mat4 uM, uVP; out vec3 vP, vN, vT, vW; out vec2 vL; flat out int vM;
void main() { vP = aP; vN = aN; vT = aT; vL = aL; vM = int(aM + 0.5); vec4 w = uM * vec4(aP, 1.0); vW = w.xyz; gl_Position = uVP * w; }`;
export const DEPTH_FS = `#version 300 es
precision highp float; void main() {}`;
export const SUN_VS = `#version 300 es
layout(location=0) in vec3 aP; uniform mat4 uVP; void main() { gl_Position = uVP * vec4(aP, 1.0); }`;
export const FLAT_FS = `#version 300 es
precision highp float; out vec4 o; void main() { o = vec4(0.0); }`;
// what a room needs to know about itself, and the haze hanging in it
const ROOM = `
uniform vec3 uCam, uBox, uFog; uniform float uBase, uLow, uS, uF, uWater, uTime, uSeed, uHasSun, uFrame;
uniform sampler3D tProbe; uniform sampler2DShadow tSun; uniform mat4 uSunM; uniform sampler2D tN;
float sunAt(vec3 P) { if (uHasSun < 0.5) return 0.0; vec4 q = uSunM * vec4(P, 1.0); vec3 s = q.xyz * 0.5 + 0.5; if (any(lessThan(s.xy, vec2(0.001))) || any(greaterThan(s.xy, vec2(0.999)))) return 0.0; return texture(tSun, vec3(s.xy, s.z - 0.00025)); }
vec3 air(vec3 P, out vec3 f) { vec3 q = (P - vec3(0.0, uLow, 0.0)) / vec3(uBox.x, uBox.y - uLow, uBox.z); vec3 n = vec3(textureSize(tProbe, 0)); n.x *= 0.5; q = (clamp(q, 0.0, 1.0) * (n - 1.0) + 0.5) / n;
  vec3 s = texture(tProbe, vec3(q.x * 0.5, q.yz)).rgb; f = texture(tProbe, vec3(q.x * 0.5 + 0.5, q.yz)).rgb; f *= f * 2.0; return s * s * 4.0; }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p + 5.588238 * mod(uFrame, 64.0), vec2(0.06711056, 0.00583715)))); }
// light scattered toward the eye by the damp air between a and b (rgb), and how much gets through (a)
vec4 haze(vec3 a, vec3 b) {
  vec3 d = b - a; float L = length(d); if (L < 0.01) return vec4(0.0, 0.0, 0.0, 1.0); d /= L;
  float sg = uFog.x, j = ign(gl_FragCoord.xy), T = 1.0; vec3 acc = vec3(0.0); float c = dot(d, SUN), g = 0.62, ph = (1.0 - g * g) / (4.0 * PI * pow(1.0 + g * g - 2.0 * g * c, 1.5));
  int N = uHasSun > 0.5 ? STEPS : 3; float dt = L / float(N); if (L < 0.08) return vec4(0.0, 0.0, 0.0, 1.0);
  for (int i = 0; i < N; i++) { vec3 p = a + d * min((float(i) + j) * dt, L - 0.07), f, s = air(p, f); float w = 0.75 + 0.5 * texture(tN, p.xz * 0.07 + vec2(uTime * 0.006, p.y * 0.1)).r, st = exp(-sg * w * dt);
    vec3 e = s * uS + f * uF; if (uHasSun > 0.5) e += SUNE * ph * 0.95 * sunAt(p); acc += T * (1.0 - st) * e; T *= st; }
  return vec4(acc, T);
}
`;
export const SURF_FS = HEAD + '#define STEPS 9\n' + ROOM + `
in vec3 vP, vN, vT, vW; in vec2 vL; flat in int vM; layout(location=0) out vec4 o;
uniform sampler2D tS, tF, tD, tRefl, tInk; uniform samplerCube tEnv; uniform sampler2DArray tScan, tScanN;
uniform int uDoors, uInks; uniform vec3 uDC[4], uDX[4], uDL[4]; uniform vec2 uDH[4]; uniform vec4 uInk[4]; uniform vec4 uTorch, uTorchDir, uVpl; uniform vec4 uFoot[2];
uniform vec2 uRes; uniform float uPlain, uReflY, uClip, uEnvK, uFlood, uDirt;
float nz(vec2 p) { return texture(tN, p).r; }
vec3 sky(vec3 d) { // late sun over trees, seen through filthy wired glass
  float y = d.y, k = pow(1.0 - clamp(y, 0.0, 1.0), 3.0); vec3 c = mix(vec3(0.62, 0.92, 1.55), vec3(1.75, 1.62, 1.35), k) * 1.15; float a = atan(d.z, d.x);
  float tree = 0.10 + 0.16 * nz(vec2(a * 0.35, 0.3)) + 0.07 * nz(vec2(a * 1.7, 0.7)); vec3 leaf = mix(vec3(0.05, 0.075, 0.025), vec3(0.55, 0.55, 0.16), pow(texture(tN, vec2(a * 2.2, y * 2.4)).b, 2.0));
  c = mix(leaf, c, smoothstep(tree - 0.03, tree + 0.03, y)); c = mix(c, vec3(0.22, 0.25, 0.10), smoothstep(0.02, -0.1, y));
  float m = max(0.0, dot(d, SUN)); return c + vec3(2.4, 1.7, 0.9) * (pow(m, 24.0) + 7.0 * pow(m, 420.0)) ; }
float rectLight(vec3 P, vec3 N, vec3 C, vec3 X, vec2 h) { // how much of the view from P is a lit doorway (exact for a rectangle)
  vec3 Y = vec3(0.0, h.y, 0.0), a = normalize(C - X * h.x - Y - P), b = normalize(C + X * h.x - Y - P), c = normalize(C + X * h.x + Y - P), d = normalize(C - X * h.x + Y - P);
  vec3 s = normalize(cross(a, b) + 1e-6) * acos(clamp(dot(a, b), -0.9999, 0.9999)) + normalize(cross(b, c) + 1e-6) * acos(clamp(dot(b, c), -0.9999, 0.9999)) + normalize(cross(c, d) + 1e-6) * acos(clamp(dot(c, d), -0.9999, 0.9999)) + normalize(cross(d, a) + 1e-6) * acos(clamp(dot(d, a), -0.9999, 0.9999));
  float l = length(s) / (2.0 * PI); if (l < 1e-5) return 0.0; vec3 m = normalize(C - P); float side = sign(dot(s, m)); float cs = dot(N, s * side) / (l * 2.0 * PI); return l * max(0.0, cs * 0.92 + 0.08 * smoothstep(-0.2, 0.2, cs)); }
float ripple(vec2 p, float t) { vec2 w = vec2(nz(p * 0.13 + t * 0.011), nz(p.yx * 0.13 - t * 0.009)) - 0.5; float a = nz(p * 0.21 + w * 0.35 + t * 0.013), b = nz(p.yx * 0.27 - w * 0.4 - t * 0.017); return pow(max(0.0, 1.0 - abs(a - b) * 5.5), 7.0); }
struct Mat { vec3 a; vec3 n; float r, m, f0, wet; };
void tiles(vec2 uv, float s, float gw, vec3 base, vec3 grout, float miss, inout Mat M, out vec2 nt, out float gone) {
  vec2 g = uv / s, w2 = fwidth(g), id = floor(g), f = fract(g) - 0.5; float w = max(w2.x, w2.y), far = smoothstep(0.22, 0.8, w); vec2 h = hash2(id + uSeed), h3 = hash2(id * 1.7 + 9.1);
  float d = 0.5 - max(abs(f.x), abs(f.y)), q = 1.0 - smoothstep(gw, gw + w * 1.1 + 0.012, d), clus = nz(id * 0.021 + uSeed * 0.13) ; q = mix(q, gw * 4.0, far);
  float hole = nz(id * 0.047 + uSeed * 0.21); gone = max(step(0.985 + (1.0 - miss * 9.0) * 0.02, h.x) * step(0.5, clus), step(0.655 - miss * 0.5 + h.x * 0.07, hole)) * (1.0 - far); // tiles let go in patches, with the odd one gone on its own
  vec3 c = base * (0.88 + 0.2 * h.y) * mix(vec3(1.0), vec3(1.04, 1.0, 0.92), h3.x); c = mix(c, base * vec3(0.80, 0.92, 0.86), step(0.988, h3.y));
  float cr = smoothstep(0.012 + w * 0.05, 0.0, abs(nz(uv * 0.9 + h * 0.3) - 0.5)) * step(0.985, h.x + (clus - 0.5) * 0.5) * (1.0 - far); // a crack runs across this one
  M.a = mix(c, grout, q); M.a = mix(M.a, vec3(0.05), cr * 0.75); M.r = mix(0.11 + 0.14 * h3.x, 0.88, q); M.r = mix(M.r, 0.8, cr); M.f0 = 0.045;
  vec2 e = vec2(abs(f.x) > abs(f.y) ? sign(f.x) : 0.0, abs(f.x) > abs(f.y) ? 0.0 : sign(f.y)); nt = (h - 0.5) * 0.026 + e * smoothstep(gw + 0.05, gw, d) * (1.0 - smoothstep(gw, gw * 0.4, d)) * 0.55 * (1.0 - far);
  nt += (texture(tN, uv * 1.3 + h).rg - 0.5) * 0.02 * (1.0 - far);
  if (gone > 0.5) { float k = nz(uv * 3.1), edge = smoothstep(0.06, 0.0, d); M.a = mix(vec3(0.42, 0.39, 0.34), vec3(0.25, 0.225, 0.19), k) * (1.0 - 0.55 * edge); M.r = 0.95; nt = (texture(tN, uv * 2.7).rg - 0.5) * 0.9 + e * edge * 0.8; } }
void scan(vec2 uv, float k, float s, inout Mat M, out vec2 nt) { vec3 q = vec3(uv / s, k), c = texture(tScan, q).rgb, n = texture(tScanN, q).rgb; M.a = c * c; nt = (n.rg - 0.5) * 2.0; M.r = n.b; M.f0 = 0.04; }
void main() {
  if (uClip > -90.0 && vW.y < uClip) discard;
  vec3 P = vP, N = normalize(vN), T = normalize(vT), B = cross(N, T), V = normalize(uCam - P), aN = abs(N); float dist = length(uCam - P); int m = vM;
  if (dot(N, V) < 0.0 && m < 20) { N = -N; }
  if (m == 20) { // a pane: the day outside, through grime
    vec3 d = -V; vec2 uv = aN.y > 0.5 ? P.xz : P.zy; float g = nz(uv * 0.31) * 0.6 + nz(uv * 1.7) * 0.4, edge = 0.0; vec3 c = sky(normalize(d + (texture(tN, uv * 2.0).rgb - 0.5) * 0.09)) * mix(4.2, 1.5, smoothstep(0.42, 0.68, g));
    c = mix(c, vec3(7.5, 6.3, 4.3) * (0.5 + 0.9 * pow(max(0.0, dot(d, SUN)), 3.0)), 0.30 + 0.3 * smoothstep(0.4, 0.7, g)); vec2 wr = abs(fract(uv / 0.05) - 0.5); c *= 1.0 - 0.35 * smoothstep(0.47, 0.5, max(wr.x, wr.y)) * smoothstep(9.0, 3.0, dist);
    vec4 h = haze(uCam, P); o = vec4(c * uS * h.a + h.rgb, dist); return; }
  if (m == 7 || m == 12 || m == 15) { vec3 e = m == 7 ? vec3(8.4, 8.3, 5.3) * uF : m == 12 ? vec3(26.0, 13.0, 4.2) * (0.8 + 0.2 * sin(uTime * 9.0) * sin(uTime * 5.3)) * 0.5 : vec3(1.5, 2.7, 2.35) * uF * (0.75 + 0.5 * nz(P.xy * 0.3));
    if (m == 7) { vec2 q = abs(N.y) > 0.5 ? P.xz : P.xy; e *= 0.72 + 0.28 * nz(q * 1.9); } vec4 h = haze(uCam, P); vec3 c = e * h.a + h.rgb; if (uWater > -90.0 && P.y < uWater) { float t = (uWater - P.y) / max(0.12, V.y); c *= exp(-vec3(0.42, 0.10, 0.09) * min(t, 14.0)); } o = vec4(min(c, 40.0), dist); return; }
  vec2 uv = aN.y > 0.55 ? P.xz : aN.x > aN.z ? P.zy : P.xy; Mat M; M.m = 0.0; M.wet = 0.0; M.f0 = 0.04; vec2 nt = vec2(0.0); float gone = 0.0; bool tiled = false, flat_ = aN.y > 0.9;
  if (m == 0) { tiles(uv, 0.15, 0.012, vec3(0.74, 0.735, 0.68), vec3(0.40, 0.37, 0.31), 0.045 * uDirt, M, nt, gone); tiled = true; }
  else if (m == 1) { float dk = hash(floor(uv / 0.075) * 3.3 + 1.0); tiles(uv, 0.075, 0.03, mix(vec3(0.50, 0.68, 0.67), vec3(0.34, 0.55, 0.58), dk * 0.8), vec3(0.47, 0.50, 0.46), 0.04 * uDirt, M, nt, gone); tiled = true; }
  else if (m == 2) { tiles(uv, 0.10, 0.021, vec3(0.56, 0.50, 0.41), vec3(0.24, 0.215, 0.18), 0.035 * uDirt, M, nt, gone); M.r = max(M.r, 0.34); if (gone < 0.5) nt += (texture(tN, uv * 9.0).rg - 0.5) * 0.12; tiled = true; }
  else if (m == 10 || m == 9 || m == 8) { M.a = m != 8 ? vec3(0.035) : mix(vec3(0.30, 0.20, 0.11), vec3(0.14, 0.10, 0.065), nz(vec2(uv.x * 0.4, uv.y * 7.0))); M.r = m != 8 ? 0.7 : 0.62; nt = (texture(tN, uv * vec2(1.0, 8.0)).rg - 0.5) * 0.25; if (m == 10) { tiles(uv, 0.075, 0.03, vec3(0.05, 0.065, 0.08), vec3(0.35, 0.36, 0.33), 0.02, M, nt, gone); } }
  else if (m == 3) { scan(uv, 0.0, 2.6, M, nt); float bd = abs(fract(uv.y / 0.21) - 0.5), bw = fwidth(uv.y / 0.21); if (!flat_) { float l = smoothstep(0.475 - bw, 0.5, bd) * smoothstep(0.5, 0.15, bw); M.a *= 1.0 - 0.24 * l; nt.y += l * 0.3 * sign(fract(uv.y / 0.21) - 0.5); M.a *= 0.92 + 0.13 * hash(vec2(floor(uv.y / 0.21), floor(uv.x / 3.1))); } M.a = mix(M.a, vec3(lum(M.a)) * vec3(1.02, 1.0, 0.95), 0.65) * 1.7; }
  else if (m == 4 || m == 11) { scan(uv, 1.0, m == 11 ? 0.7 : 2.8, M, nt); if (m == 11) { M.a = mix(vec3(0.20, 0.19, 0.17), vec3(0.32, 0.29, 0.24), nz(uv * 1.1)); M.r = 0.95; nt *= 2.0; } else { float p = nz(uv * 0.17 + uSeed) * 0.65 + nz(uv * 0.9) * 0.35, pe = smoothstep(0.56, 0.565, p); vec3 c2 = vec3(0.34, 0.31, 0.27); M.a = mix(M.a * 1.02, c2, pe * uDirt); nt += vec2(dFdx(p), dFdy(p)) * 0.0 + (pe * (1.0 - pe)) * 3.0; M.a *= 1.0 - 0.45 * smoothstep(0.02, 0.0, abs(p - 0.562)); M.r = 0.88; } }
  else if (m == 5) { scan(uv, 2.0, 0.8, M, nt); M.r = clamp(M.r, 0.45, 1.0); M.m = 0.25; }
  else if (m == 6) { float rs = nz(uv * 0.8 + P.y * 0.21) * 0.6 + nz(uv * 3.3) * 0.4, k = smoothstep(0.50, 0.60, rs + 0.09 * uDirt); Mat R = M; vec2 n2; scan(uv, 2.0, 0.5, R, n2); M.a = mix(vec3(0.56, 0.56, 0.54), R.a, k); M.m = mix(1.0, 0.15, k); M.r = mix(0.24 + 0.2 * rs, 0.85, k); nt = n2 * k; }
  else { float k = smoothstep(0.53, 0.60, nz(uv * 0.6 + P.y * 0.17) * 0.62 + nz(uv * 3.7) * 0.38); Mat R = M; vec2 n2; scan(uv, 2.0, 0.7, R, n2); M.a = mix(m == 14 ? vec3(0.42, 0.42, 0.37) : vec3(0.20, 0.33, 0.33) * (0.85 + 0.3 * nz(uv * 0.4)), R.a, k); M.r = mix(0.42, 0.9, k); nt = n2 * k + (texture(tN, uv * 1.4).rg - 0.5) * 0.08; }
  // twenty years of damp: mould where light and air don't reach, lime running down from every joint, a tide line where water stood
  if (m != 10 && m != 14) {
    vec3 af, as = air(P + N * 0.2, af); float dry = smoothstep(0.0, 0.5, lum(as) * uS), hf = P.y - uBase, a1 = nz(uv * 0.055 + uSeed * 0.31), a2 = nz(uv * 0.31 + 3.7), a3 = nz(uv * 1.9), hi = texture(tN, uv * 3.3).b;
    float bias = flat_ ? 0.0 : 0.30 * exp(-max(0.0, hf) * 2.2) + 0.24 * exp(-max(0.0, uBox.y - P.y) * 1.3), mo = a1 * 0.5 + a2 * 0.32 + a3 * 0.18 + bias * 0.55 - dry * 0.05;
    float mould = smoothstep(0.60, 0.74, mo + (uDirt - 1.0) * 0.05) * smoothstep(0.30, 0.62, hi + 0.3 * smoothstep(0.7, 0.85, mo)); float gr = tiled && gone < 0.5 ? smoothstep(0.5, 0.9, M.r) : 0.6; mould *= mix(0.55, 1.0, gr);
    M.a = mix(M.a, vec3(0.022, 0.025, 0.018), mould * 0.9); M.r = mix(M.r, 0.92, mould);
    float film = smoothstep(0.42, 0.7, a1 * 0.4 + a2 * 0.6); M.a *= mix(vec3(1.0), vec3(0.80, 0.74, 0.60), film * 0.55 * uDirt); M.r = mix(M.r, min(1.0, M.r + 0.24), film * 0.7); // a dull skin of grime over the glaze
    if (!flat_ && aN.y < 0.5) { float st = texture(tN, vec2(uv.x * 0.37 + uSeed * 0.17, uv.y * 0.022)).r * 0.6 + texture(tN, vec2(uv.x * 1.9, uv.y * 0.05)).r * 0.4, lime = smoothstep(0.575, 0.66, st) * smoothstep(0.35, 0.6, a2 + 0.12), run = smoothstep(0.60, 0.68, texture(tN, vec2(uv.x * 0.61 + 0.37, uv.y * 0.017 + uSeed)).r) * smoothstep(0.4, 0.6, a1 + 0.05);
      M.a = mix(M.a, vec3(0.80, 0.77, 0.69), lime * (m == 3 ? 0.24 : m > 7 ? 0.08 : 0.5)); M.r = mix(M.r, 0.8, lime * 0.8); M.a = mix(M.a, M.a * vec3(0.62, 0.36, 0.17), run * 0.75);
      float tide = uFlood > -90.0 ? uFlood : -0.35, k = P.y - tide - (a2 - 0.5) * 0.08; if (P.y < tide + 0.6 && uLow < -0.3) { M.a = mix(M.a, vec3(0.30, 0.29, 0.15) * (0.6 + 0.7 * a3), smoothstep(0.26, 0.03, k) * smoothstep(-0.25, 0.0, k) * 0.7); M.r = mix(M.r, 0.55, smoothstep(0.2, 0.0, k)); } }
    if (flat_ && P.y < 1.0) { float pd = nz(P.xz * 0.043 + uSeed * 0.7) * 0.62 + nz(P.xz * 0.19) * 0.38, puddle = smoothstep(0.525, 0.56, pd + (tiled ? (M.r > 0.8 ? 0.012 : 0.0) : 0.0)), damp = smoothstep(0.43, 0.56, pd); if (uWater > -90.0 && P.y < uWater) { puddle = 0.0; damp = 1.0; }
      float silt = smoothstep(0.47, 0.66, nz(P.xz * 0.11 + 5.0) * 0.6 + a3 * 0.4); M.a = mix(M.a, vec3(0.17, 0.145, 0.10) * (0.7 + 0.6 * hi), silt * 0.7 * uDirt); M.r = mix(M.r, 0.93, silt * 0.7);
      M.a *= 1.0 - 0.45 * damp; M.r = mix(M.r, M.r * 0.55, damp); M.r = mix(M.r, 0.035, puddle); nt *= 1.0 - 0.96 * puddle; M.f0 = mix(M.f0, 0.024, puddle); M.wet = puddle; M.m *= 1.0 - puddle; }
  }
  for (int i = 0; i < uInks; i++) { vec4 k = uInk[i]; vec3 C, X; if (k.x < 0.5) { C = vec3(0.0, k.z, k.y); X = vec3(0, 0, -1); } else if (k.x < 1.5) { C = vec3(uBox.x, k.z, k.y); X = vec3(0, 0, 1); } else if (k.x < 2.5) { C = vec3(k.y, k.z, 0.0); X = vec3(1, 0, 0); } else { C = vec3(k.y, k.z, uBox.z); X = vec3(-1, 0, 0); }
    vec3 d = P - C; if (abs(dot(d, cross(X, vec3(0, 1, 0)))) > 0.02) continue; vec2 q = vec2(dot(d, X) / 1.6, d.y / 0.8); if (any(greaterThan(abs(q), vec2(0.5)))) continue; q = q + 0.5; float c = mod(k.w, 2.0), r = floor(k.w / 2.0); vec4 ink = texture(tInk, vec2((c + q.x) * 0.5, 1.0 - (r + 1.0 - q.y) / 8.0)); float wear = smoothstep(0.25, 0.5, nz(uv * 1.4 + k.w) + 0.12); M.a = mix(M.a, ink.rgb * ink.rgb, ink.a * wear * 0.9); M.r = mix(M.r, 0.6, ink.a * wear); }
  vec3 U = aN.y > 0.55 ? vec3(1, 0, 0) : aN.x > aN.z ? vec3(0, 0, 1) : vec3(1, 0, 0), W = aN.y > 0.55 ? vec3(0, 0, 1) : vec3(0, 1, 0); float sm = mix(1.0, 0.25, smoothstep(6.0, 30.0, dist)); vec3 n = normalize(N - (U * nt.x + W * nt.y) * sm);
  // baked light, turned toward where it mostly comes from so grout, chips and grain catch it
  vec3 ls = texture(tS, vL).rgb, lf = texture(tF, vL).rgb; vec2 ld = (texture(tD, vL).rg * 2.0 - 1.0) * 2.0; ls *= ls * 4.0; lf *= lf * 2.0;
  float resp = clamp(dot(n, N) + dot(n, T) * ld.x * 1.5 + dot(n, B) * ld.y * 1.5, 0.25, 2.0); vec3 E = (ls * uS + lf * uF) * resp;
  for (int i = 0; i < uDoors; i++) E += uDL[i] * rectLight(P + N * 0.01, n, uDC[i], uDX[i], uDH[i]);
  for (int i = 0; i < 2; i++) { vec3 d = uFoot[i].xyz - P; float l = length(d); if (l < 0.6 && uFoot[i].w > 0.0) E *= 1.0 - uFoot[i].w * clamp(dot(N, d) / l, 0.0, 1.0) * 0.034 / (l * l + 0.02); }
  float under = uWater > -90.0 ? max(0.0, uWater - P.y) : 0.0, nl = dot(n, SUN), sh = 0.0;
  if (uHasSun > 0.5 && dot(N, SUN) > 0.0) { vec3 so = P + N * 0.034; float a = ign(gl_FragCoord.xy) * 6.283; vec3 t1 = normalize(cross(SUN, vec3(0, 1, 0))), t2 = cross(SUN, t1); for (int i = 0; i < 4; i++) { float an = a + float(i) * 1.571, r = 0.012 + 0.016 * float(i & 1); sh += sunAt(so + (t1 * cos(an) + t2 * sin(an)) * r); } sh *= 0.25; if (abs(P.y - uBox.y) < 0.06) sh = 0.0;
    if (under > 0.0) { float c = ripple(P.xz + SUN.xz * under / SUN.y * 0.6, uTime * 1.3); sh *= 0.45 + 2.6 * c * smoothstep(0.0, 0.25, under); } }
  vec3 sunE = SUNE / PI * sh * 0.85; E += sunE * max(0.0, nl);
  if (uWater > -90.0 && uHasSun > 0.5 && P.y > uWater + 0.02 && uPlain < 0.5) { // sunlight thrown back up by the moving water, focused into ribbons
    vec3 md = vec3(SUN.x, -SUN.y, SUN.z); float t = (P.y - uWater) / SUN.y; vec3 q = P + md * t; float c = max(0.0, dot(n, md)); if (c > 0.0 && t < 16.0) { float l = sunAt(q + vec3(0, 0.03, 0)); if (l > 0.0) { float foc = smoothstep(0.0, 3.5, t); vec2 wob = q.xz; E += SUNE / PI * c * l * (0.03 + 0.16 * mix(0.3, ripple(wob * 0.85, uTime) * 2.4, foc)); } } }
  vec3 tl = vec3(0.0); if (uTorch.w > 0.0) { vec3 d = uTorch.xyz - P; float r2 = dot(d, d), r = sqrt(r2); d /= r; float ca = dot(-d, uTorchDir.xyz), cone = smoothstep(0.86, 0.975, ca) * 0.8 + 0.2 * smoothstep(0.62, 0.9, ca); tl = vec3(1.0, 0.95, 0.86) * uTorch.w * cone / (r2 + 0.12); E += tl * max(0.0, dot(n, d)); vec3 v = uVpl.xyz - P; float q = dot(v, v); E += vec3(1.0, 0.95, 0.86) * uVpl.w * max(0.0, dot(n, v / sqrt(q)) * 0.8 + 0.2) / (q + 0.9); }
  vec3 al = clamp(M.a, 0.0, 0.92), F0 = mix(vec3(M.f0), al, M.m), c = al * (1.0 - M.m) * E;
  float nv = max(0.02, dot(n, V)); vec4 r4 = M.r * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04); float a004 = min(r4.x * r4.x, exp2(-9.28 * nv)) * r4.x + r4.y; vec2 ab = vec2(-1.04, 1.04) * a004 + r4.zw; vec3 sp = F0 * ab.x + ab.y;
  if (uEnvK > 0.0) { vec3 R = reflect(-V, n), bmin = vec3(0.0, uBase, 0.0), t = max((bmin - P) / R, (uBox - P) / R); float k = max(0.05, min(t.x, min(t.y, t.z))); vec3 C = uBox * 0.5; C.y = 1.6; vec3 e = textureLod(tEnv, P + R * k - C, M.r * 6.5).rgb;
    e = mix(e, vec3(lum(e)), 0.0); float vis = clamp(lum(E) / (lum(ls * uS + lf * uF) * 0.0 + max(0.02, lum(e))), 0.12, 1.0); vis = mix(vis, 1.0, 0.45);
    if (flat_ && abs(P.y - uReflY) < 0.09 && uPlain < 0.5) { vec2 s = gl_FragCoord.xy / uRes + n.xz * 0.05; vec4 pr = textureLod(tRefl, s, M.r * 7.0); float kk = smoothstep(0.42, 0.10, M.r); e = mix(e, pr.rgb, kk); vis = mix(vis, 1.0, kk); }
    c += e * sp * vis * uEnvK; }
  if (sh > 0.0 && nl > 0.0) { vec3 H = normalize(V + SUN); float a = max(0.03, M.r * M.r), nh = max(0.0, dot(n, H)), d = nh * nh * (a * a - 1.0) + 1.0; c += sunE * PI * nl * min(40.0, a * a / (PI * d * d)) * (F0 + (1.0 - F0) * pow(1.0 - max(0.0, dot(V, H)), 5.0)) * 0.25 / mix(nv, 1.0, a); }
  if (uTorch.w > 0.0) { vec3 d = normalize(uTorch.xyz - P), H = normalize(V + d); float a = max(0.04, M.r * M.r), nh = max(0.0, dot(n, H)), q = nh * nh * (a * a - 1.0) + 1.0; c += tl * max(0.0, dot(n, d)) * min(20.0, a * a / (q * q)) * F0 * 0.25; }
  if (under > 0.0) { float t = min(under / max(0.10, abs(V.y)), 18.0); vec3 f, s = air(vec3(P.x, uWater + 0.4, P.z), f); vec3 k = exp(-vec3(0.34, 0.085, 0.082) * (t + under)); c = c * k + (s * uS + f * uF) * vec3(0.040, 0.068, 0.058) * (1.0 - exp(-t * 0.28)); }
  vec4 h = haze(uCam, P); c = c * h.a + h.rgb; if (any(isnan(c)) || any(isinf(c))) c = vec3(0.0); o = vec4(min(c, 60.0), dist);
}`;
// a doorway's own film of haze: the air of the near room, laid over whatever is seen through the opening
export const DOORFOG_FS = HEAD + '#define STEPS 7\n' + ROOM + `
in vec3 vP, vN, vT, vW; in vec2 vL; flat in int vM; layout(location=0) out vec4 o; uniform float uClip;
void main() { if (uClip > -90.0 && vW.y < uClip) discard; o = haze(uCam, vP); }`;
export const WATER_FS = HEAD + '#define STEPS 5\n' + ROOM + `
in vec3 vP, vN, vT, vW; in vec2 vL; flat in int vM; layout(location=0) out vec4 o;
uniform sampler2D tCopy, tRefl, tSim; uniform vec2 uRes; uniform vec4 uSim;
void main() {
  vec3 P = vP, V = normalize(uCam - P); float dist = length(uCam - P); vec2 s = gl_FragCoord.xy / uRes, q = (vW.xz - uSim.xy) / uSim.z + 0.5, g = vec2(0.0), e = vec2(1.0 / 256.0, 0.0);
  if (all(greaterThan(q, vec2(0.01))) && all(lessThan(q, vec2(0.99)))) { float k = smoothstep(0.5, 0.42, max(abs(q.x - 0.5), abs(q.y - 0.5))); g = vec2(texture(tSim, q + e.xy).r - texture(tSim, q - e.xy).r, texture(tSim, q + e.yx).r - texture(tSim, q - e.yx).r) * k * 5.0; }
  float t = uTime; vec2 w = (texture(tN, P.xz * 0.055 + t * 0.004).rg - 0.5) + (texture(tN, P.zx * 0.14 - t * 0.007).rg - 0.5) * 0.5; g += w * 0.022;
  vec3 n = normalize(vec3(-g.x, 1.0, -g.y)); float under = V.y < 0.0 ? 1.0 : 0.0; float nv = clamp(abs(dot(n, V)), 0.0, 1.0), F = 0.02 + 0.98 * pow(1.0 - nv, 5.0);
  vec2 off = n.xz * vec2(1.0, -1.0) * 0.11 / (1.0 + dist * 0.18); vec4 bg = texture(tCopy, s + off * 0.8); if (bg.a < dist) bg = texture(tCopy, s); vec3 rf = textureLod(tRefl, s + off * 1.2, 0.0).rgb;
  float scum = smoothstep(0.60, 0.72, texture(tN, P.xz * 0.09 + 0.4 * w).r * 0.65 + texture(tN, P.xz * 0.6 + t * 0.002).r * 0.35); // a skin of dust in the still corners
  vec3 c = mix(bg.rgb, rf, F); vec3 af, as = air(P + vec3(0, 0.3, 0), af); c = mix(c, (as * uS + af * uF) * vec3(0.34, 0.31, 0.22), scum * 0.33);
  if (uHasSun > 0.5) { float l = sunAt(P + vec3(0, 0.02, 0)); vec3 H = normalize(V + SUN); c += SUNE * l * pow(max(0.0, dot(n, H)), 1800.0) * 14.0; }
  if (any(isnan(c))) c = vec3(0.0); o = vec4(min(c, 60.0), dist);
}`;
export const SIM_FS = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D t; uniform vec2 uShift; uniform vec4 uDrop[4]; uniform float uCell;
void main() { vec2 e = vec2(1.0 / 256.0, 0.0), u = uv + uShift; vec4 c = texture(t, u); if (any(lessThan(u, vec2(0.0))) || any(greaterThan(u, vec2(1.0)))) c = vec4(0.0);
  float a = (texture(t, u + e.xy).r + texture(t, u - e.xy).r + texture(t, u + e.yx).r + texture(t, u - e.yx).r) * 0.25, v = c.g + (a - c.r) * 0.9; v *= 0.991; float h = (c.r + v) * 0.998;
  for (int i = 0; i < 4; i++) { float d = length((uv - uDrop[i].xy) * uCell); h += uDrop[i].w * exp(-d * d / (uDrop[i].z * uDrop[i].z)); } vec2 b = smoothstep(vec2(0.0), vec2(0.04), uv) * smoothstep(vec2(1.0), vec2(0.96), uv); o = vec4(vec2(h, v) * b.x * b.y, 0.0, 1.0); }`;
// your own legs
export const BODY_VS = `#version 300 es
precision highp float; layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec2 aL; uniform mat4 uB, uM, uVP; out vec3 vP, vN, vW, vO; out vec2 vL;
void main() { vec4 l = uB * vec4(aP, 1.0); vP = l.xyz; vO = aP; vN = mat3(uB) * aN; vL = aL; vec4 w = uM * l; vW = w.xyz; gl_Position = uVP * w; }`;
export const BODY_FS = HEAD + '#define STEPS 2\n' + ROOM + `
in vec3 vP, vN, vW, vO; in vec2 vL; layout(location=0) out vec4 o; uniform float uKind, uClip, uWetTo, uJaw; uniform vec4 uTorch, uTorchDir;
void main() { if (uClip > -90.0 && vW.y < uClip) discard; vec3 P = vP, N = normalize(vN), V = normalize(uCam - P); vec2 t = vL * (uKind < 0.5 ? vec2(9.0, 7.0) : vec2(5.0)); float a = texture(tN, t * 0.35).r, b = texture(tN, t * 3.0).b;
  vec3 c = uKind < 0.5 ? mix(vec3(0.030, 0.036, 0.045), vec3(0.055, 0.062, 0.07), a) * (0.75 + 0.5 * b) : uKind < 1.5 ? 0.0 * a + mix(vec3(0.020, 0.017, 0.014), vec3(0.06, 0.05, 0.038), smoothstep(0.45, 0.7, a))   : mix(vec3(0.045, 0.047, 0.040), vec3(0.075, 0.075, 0.062), a) * (0.8 + 0.4 * b); float r = uKind < 0.5 || uKind > 1.5 ? 0.9 : 0.45; N = normalize(N + (texture(tN, t * 0.5).rgb - 0.5) * (uKind < 0.5 ? 0.55 : 0.25));
  float dk = 1.0; if (uKind > 2.5) { // the Grinner: bark-like hide, yellowed teeth, and a flat stump of a head
    vec2 bt = uKind > 4.5 ? vec2(atan(vO.x, vO.z) * 1.6, vO.y * 2.2) : vec2(vL.x * 2.0, vL.y * 0.7); float n1 = texture(tN, bt * vec2(1.0, 0.35)).r, n2 = texture(tN, bt * 4.0).b, n3 = texture(tN, bt * vec2(6.0, 1.2)).g;
    c = mix(vec3(0.036, 0.03, 0.026), vec3(0.095, 0.078, 0.066), n1) * (0.55 + 0.7 * n2) * (0.75 + 0.5 * smoothstep(0.3, 0.7, n3)); r = 0.8; N = normalize(N + (texture(tN, bt * 2.5).rgb - 0.5) * 0.9);
    if (uKind < 4.5 && uKind > 3.5) { c = vec3(0.30, 0.26, 0.18) * (0.7 + 0.4 * n2); r = 0.35; }
    if (uKind > 4.5) { float rr = length(vO.xz), th = atan(vO.x, vO.z);
      if (vO.y > 0.238 && rr > 0.18) { c *= 0.7; N = normalize(N + (texture(tN, vO.xz * 9.0 + vO.y * 3.0).rgb - 0.5) * 1.2); }
      if (vO.y > 0.271 && rr < 0.205) { float h1 = texture(tN, vO.xz * 1.4 + 0.31).r, h2 = texture(tN, vO.xz * 3.3 + 0.7).g, h3 = texture(tN, vO.xz * 7.0).r; float hole = max(max(smoothstep(0.6, 0.64, h1), smoothstep(0.64, 0.67, h2)), smoothstep(0.7, 0.72, h3));
        c = mix(vec3(0.10, 0.075, 0.06) * (0.6 + 0.6 * n2), vec3(0.0), hole); dk = 1.0 - hole * 0.96; c *= 1.0 - 0.6 * smoothstep(0.5, 0.6, max(h1, h2)); }
      if (rr > 0.19 && vO.y < 0.24 && abs(th) < 1.3) { float q = th / 1.25, cy = 0.085 + 0.05 * q * q, w = 1.0 - (th / 1.32) * (th / 1.32), hf = 0.026 * w + 0.004; if (vO.y < cy + hf && vO.y > cy - hf - uJaw * w) { c = vec3(0.014, 0.004, 0.003); r = 0.3; dk = 0.25; } } } }
  if (P.y < uWetTo) { c *= 0.5; r = 0.25; } vec3 f, s = air(P + N * 0.25, f), up, f2; up = air(P + N * 0.9, f2); vec3 E = (s + up) * 0.5 * uS + (f + f2) * 0.5 * uF; E *= 0.75 + 0.35 * N.y; float sh = sunAt(P + SUN * 0.05); E += SUNE / PI * sh * max(0.0, dot(N, SUN)); if (uTorch.w > 0.0) { vec3 d = uTorch.xyz - P; float q = dot(d, d); d /= sqrt(q); E += uTorch.w * smoothstep(0.62, 0.95, dot(-d, uTorchDir.xyz)) * max(0.0, dot(N, d)) / (q + 0.3); }
  float F = 0.04 + 0.5 * (1.0 - r) * pow(1.0 - max(0.0, dot(N, V)), 5.0); vec3 k = c * E + E * F * 0.6; if (uWater > -90.0 && P.y < uWater) { float d = (uWater - P.y) / max(0.12, V.y); k = k * exp(-vec3(0.34, 0.085, 0.082) * d * 1.5) + E * vec3(0.040, 0.068, 0.058) * (1.0 - exp(-d * 0.28)); } o = vec4(k * dk, length(uCam - P)); }`;
export const TAA_FS = HEAD + `
in vec2 uv; out vec4 o; uniform sampler2D tCur, tHist; uniform mat4 uInv, uPrev; uniform vec3 uEye; uniform vec2 uPx, uJit; uniform float uCut;
vec3 T(vec3 c) { return c / (1.0 + lum(c)); } vec3 I(vec3 c) { return c / max(1e-4, 1.0 - lum(c)); }
vec4 hist(vec2 u) { vec2 s = 1.0 / uPx, p = u * s, c = floor(p - 0.5) + 0.5, f = p - c, w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f), w12 = w1 + w2, a = (c - 1.0) * uPx, b = (c + w2 / w12) * uPx, d = (c + 2.0) * uPx;
  vec4 r = texture(tHist, vec2(b.x, a.y)) * w12.x * w0.y + texture(tHist, vec2(a.x, b.y)) * w0.x * w12.y + texture(tHist, b) * w12.x * w12.y + texture(tHist, vec2(d.x, b.y)) * w3.x * w12.y + texture(tHist, vec2(b.x, d.y)) * w12.x * w3.y; float w = w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y; return max(r / w, 0.0); }
void main() { vec4 c0 = texture(tCur, uv); vec3 c = T(c0.rgb), lo = c, hi = c, m = vec3(0.0), m2 = vec3(0.0); float near = c0.a;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec4 s = texture(tCur, uv + vec2(x, y) * uPx); vec3 q = T(s.rgb); m += q; m2 += q * q; near = min(near, s.a); }
  m /= 9.0; vec3 sd = sqrt(max(vec3(0.0), m2 / 9.0 - m * m)); lo = m - sd * 1.35; hi = m + sd * 1.35;
  vec4 w = uInv * vec4((uv - uJit) * 2.0 - 1.0, 1.0, 1.0); vec3 d = normalize(w.xyz / w.w - uEye); vec4 p = uPrev * vec4(uEye + d * near, 1.0); vec2 pu = p.xy / p.w * 0.5 + 0.5;
  float k = 0.07; if (uCut > 0.5 || p.w <= 0.0 || any(lessThan(pu, vec2(0.0))) || any(greaterThan(pu, vec2(1.0)))) { o = c0; return; }
  vec3 h = clamp(T(hist(pu).rgb), lo, hi); float mv = length((pu - uv) / uPx); k = mix(0.06, 0.16, clamp(mv / 30.0, 0.0, 1.0)); o = vec4(I(mix(h, c, k)), c0.a); }`;
export const COPY_FS = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D t; void main() { o = texture(t, uv); }`;
export const LUM_FS = HEAD + `in vec2 uv; out vec4 o; uniform sampler2D t; void main() { vec2 e = vec2(0.006, 0.011); vec3 c = (texture(t, uv + e).rgb + texture(t, uv - e).rgb + texture(t, uv + vec2(e.x, -e.y)).rgb + texture(t, uv - vec2(e.x, -e.y)).rgb) * 0.25; vec2 d = uv - 0.5; float w = exp(-dot(d, d) * 3.5); o = vec4(log(max(lum(c), 0.0004)) * w, w, 0.0, 1.0); }`;
export const ADAPT_FS = HEAD + `in vec2 uv; out vec4 o; uniform sampler2D tL, tP; uniform float uDt, uCut; void main() { vec2 l = textureLod(tL, vec2(0.5), 9.0).rg; float a = exp(l.x / max(l.y, 1e-4)), key = 0.29 * pow(clamp(a / 0.20, 0.01, 10.0), 0.26), t = clamp(key / max(a, 0.0008), 0.07, 11.0), p = texture(tP, vec2(0.5)).r; float s = t < p ? 2.4 : 0.75; o = vec4(uCut > 0.5 || !(p > 0.0) ? t : p + (t - p) * (1.0 - exp(-uDt * s)), 0.0, 0.0, 1.0); }`;
export const DOWN_FS = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D t; uniform vec2 uPx; uniform float uFirst;
void main() { vec3 c = texture(t, uv).rgb * 4.0; for (int i = 0; i < 4; i++) c += texture(t, uv + (vec2(i & 1, i >> 1) * 2.0 - 1.0) * uPx).rgb; c /= 8.0; if (uFirst > 0.5) c = min(c, vec3(30.0)); o = vec4(c, 1.0); }`;
export const UP_FS = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D t; uniform vec2 uPx; uniform float uK;
void main() { vec3 c = vec3(0.0); c += texture(t, uv + vec2(-2.0, 0.0) * uPx).rgb + texture(t, uv + vec2(2.0, 0.0) * uPx).rgb + texture(t, uv + vec2(0.0, 2.0) * uPx).rgb + texture(t, uv + vec2(0.0, -2.0) * uPx).rgb; c += 2.0 * (texture(t, uv + uPx).rgb + texture(t, uv - uPx).rgb + texture(t, uv + vec2(uPx.x, -uPx.y)).rgb + texture(t, uv + vec2(-uPx.x, uPx.y)).rgb); o = vec4(c / 12.0 * uK, uK); }`;
// the body camera: a cheap wide lens, a small sensor, and whatever its processor makes of it
export const FINAL_FS = HEAD + `
in vec2 uv; out vec4 o; uniform sampler2D t, tB, tE, tN; uniform vec2 uPx; uniform float uTime, uAsp, uFade, uSmear, uTear; uniform vec2 uMo;
vec3 agx(vec3 v) { const mat3 A = mat3(0.842479062253094, 0.0423282422610123, 0.0423756549057051, 0.0784335999999992, 0.878468636469772, 0.0784336, 0.0792237451477643, 0.0791661274605434, 0.879142973793104), Z = mat3(1.19687900512017, -0.0528968517574562, -0.0529716355144438, -0.0980208811401368, 1.15190312990417, -0.0980434501171241, -0.0990297440797205, -0.0989611768448433, 1.15107367264116);
  v = A * max(v, 1e-6); v = clamp((log2(v) + 12.47393) / 16.5, 0.0, 1.0); vec3 x = v * v, y = x * x; v = 15.5 * y * x - 40.14 * y * v + 31.96 * y - 6.868 * x * v + 0.4298 * x + 0.1191 * v - 0.00232; v = Z * v; return pow(max(v, 0.0), vec3(2.2)); }
vec2 lens(vec2 u, float k) { vec2 c = (u - 0.5) * vec2(uAsp, 1.0); float r = dot(c, c); c *= 1.0 + k * (r - (uAsp * uAsp + 1.0) * 0.25); return c / vec2(uAsp, 1.0) + 0.5; }
vec3 look(vec2 u) { return texture(t, u).rgb; }
void main() {
  float tear = uTear * step(0.985, hash(vec2(floor(uv.y * 40.0), floor(uTime * 24.0)))) * 0.03; vec2 p = uv + vec2(tear, 0.0); vec2 a = lens(p, 0.175), g = lens(p, 0.17), b = lens(p, 0.164); float E = texture(tE, vec2(0.5)).r; vec3 c = vec3(0.0);
  for (int i = 0; i < 4; i++) { vec2 m = uMo * (float(i) / 3.0 - 0.5 + (hash(gl_FragCoord.xy + uTime) - 0.5) * 0.3); c += vec3(look(a + m).r, look(g + m).g, look(b + m).b); } c *= 0.25;
  vec3 bl = vec3(0.0); for (int i = 0; i < 4; i++) bl += look(g + (vec2(i & 1, i >> 1) * 2.0 - 1.0) * uPx * 1.1); c = max(vec3(0.0), c + (c - bl * 0.25) * 0.42); // the camera sharpens everything it sees
  vec3 B = texture(tB, g).rgb; vec2 sm = uv * vec2(uAsp, 1.0); float smudge = texture(tN, sm * 0.33 + 0.2).r * 0.7 + texture(tN, sm * 1.7).r * 0.3; c += B * (0.055 + 0.26 * smoothstep(0.50, 0.72, smudge));
  c *= E; vec2 v = (uv - 0.5) * vec2(uAsp, 1.0) / 1.0; float r2 = dot(v, v); c *= pow(1.0 / (1.0 + r2 * 0.42), 2.0); c *= vec3(1.0, 1.005, 0.965); c = agx(c * 1.75); c = mix(vec3(lum(c)), c, 1.24); c = pow(max(c, 0.0), vec3(1.30)) * 1.30; c = pow(max(c, 0.0), vec3(1.0 / 2.2));
  float nk = clamp(sqrt(E) * 0.012, 0.007, 0.034), l = lum(c); vec2 q = gl_FragCoord.xy; float f = floor(uTime * 30.0); vec3 gn = vec3(hash(q + f * 1.7), hash(q + f * 2.3 + 50.0), hash(q + f * 3.1 + 90.0)) - 0.5; vec3 blot = vec3(hash(floor(q / 3.0) + f), hash(floor(q / 3.0) + f + 7.0), hash(floor(q / 3.0) + f + 13.0)) - 0.5; c += (vec3(lum(gn + 0.0)) * 1.3 + gn * 0.5 + blot * 0.6) * nk * (1.25 - l);
  c = c * 0.985 + 0.008; vec2 ed = smoothstep(vec2(0.0), vec2(0.004), g) * smoothstep(vec2(1.0), vec2(0.996), g); c *= ed.x * ed.y; c *= uFade; o = vec4(c + (hash(q + 3.0) - 0.5) / 255.0, 1.0); }`;
