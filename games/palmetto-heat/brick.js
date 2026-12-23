// Detailed brick for Port Solace. Two 2048 px maps hold 3 m of wall (relief + height, then tone + mortar + crevices); the
// shader lays them across every building in world space, gives each brick its own colour, adds weathering, real depth up
// close, and builds the windows' frames, stone sills and brick lintels.
import * as THREE from "./vendor/three.module.js";
const U = { bkNrm: { value: null }, bkDet: { value: null }, bkOn: { value: 0 }, bkDepth: { value: 1 } };
{ let n = 0; const L = new THREE.TextureLoader(), get = (f) => { const t = L.load("./textures/" + f, () => { if (++n === 2) U.bkOn.value = 1; }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; }; U.bkNrm.value = get("brick_n.jpg"); U.bkDet.value = get("brick_d.jpg"); }
export const brickDepth = (on) => { U.bkDepth.value = on ? 1 : 0; };
export const NATURAL = ["#a4523c", "#96452f", "#b0654a", "#8a4a3a", "#7c4436", "#b98262", "#c39a72", "#6f4a42", "#a85a3a", "#8f6350"];

const COMMON = `
uniform sampler2D bkNrm, bkDet; uniform float bkOn, bkDepth; varying vec3 vBkP, vBkN;
float bkH(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float bkV(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(bkH(i), bkH(i + vec2(1, 0)), f.x), mix(bkH(i + vec2(0, 1)), bkH(i + vec2(1, 1)), f.x), f.y); }
float bkF(vec2 p){ return bkV(p) * .55 + bkV(p * 2.13 + 7.1) * .3 + bkV(p * 4.7 + 3.3) * .15; }
// steps the view ray into the mortar so bricks stand proud of it up close
vec2 bkPar(vec2 uv, vec3 vt, vec2 gx, vec2 gy, float amt){
  vec2 d = vt.xy / max(vt.z, .22) * .0062 * amt / 12.; float h = 1., s; for (int i = 0; i < 12; i++) { s = textureGrad(bkNrm, uv, gx, gy).b; if (s >= h) break; h -= 1. / 12.; uv -= d; } return uv; }
`;
const VERT = (sh, brickAttr) => { sh.vertexShader = sh.vertexShader.replace("#include <common>", `#include <common>\nvarying vec3 vBkP, vBkN;${brickAttr ? "attribute float aBrick; flat varying float vBrick, vSeed;" : ""}`).replace("#include <begin_vertex>", `#include <begin_vertex>\nvBkP = (modelMatrix * vec4(position, 1.)).xyz; vBkN = normal;${brickAttr ? "vBrick = aBrick; vSeed = fract(dot(color.rgb, vec3(13.71, 37.13, 71.97)));" : ""}`); };

export function brickWalls(mat) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U); VERT(sh, true);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\nflat varying float vBrick, vSeed;${COMMON}\nvec3 bkNW; float bkR; float bkGlass;`)
      .replace("#include <map_fragment>", "").replace("#include <color_fragment>", `
      bkNW = normalize(vBkN); bkR = roughness; bkGlass = 0.;
      vec3 T = vec3(bkNW.z, 0., -bkNW.x); float side = step(abs(bkNW.y), .5), along = dot(vBkP, T), hy = vBkP.y; vec3 base = vColor.rgb, col = base;
      vec3 toCam = cameraPosition - vBkP; float far = length(toCam);
      if (side > .5 && vBrick > .5 && bkOn > .5) {
        vec2 uv = vec2(along, hy) / 3., gx = dFdx(uv), gy = dFdy(uv), id0 = uv * vec2(14., 40.);
        if (far < 16. && bkDepth > .5) { vec3 v = toCam / far; uv = bkPar(uv, vec3(dot(v, T), v.y, dot(v, bkNW)), gx, gy, smoothstep(16., 9., far)); }
        vec3 n = textureGrad(bkNrm, uv, gx, gy).rgb, d = textureGrad(bkDet, uv, gx, gy).rgb; float mortar = d.g, painted = step(1.5, vBrick);
        // every brick in the city has its own shade: most close to the wall's colour, some orange, some burnt nearly black
        float r = floor(uv.y * 40.), c = floor(uv.x * 14. - .5 * mod(r + 1., 2.)); vec2 id = vec2(c, r + floor(dot(bkNW.xz, vec2(37., 71.)))); float h1 = bkH(id * .137 + 1.7), h2 = bkH(id * .211 + 9.2), h3 = bkH(id * .317 + 4.4);
        float seen = 1. - smoothstep(.35, 1.1, max(length(fwidth(id0)), .0)); // far away the shades blend together
        vec3 tint = mix(vec3(.66, .62, .64), vec3(1.3, 1.2, 1.12), h1); tint *= mix(vec3(1.), vec3(1.16, .92, .74), step(.8, h2)); tint *= mix(1., .42, step(.93, h3)); tint = mix(vec3(.93, .89, .87), tint, seen);
        float big = bkF(vec2(along, hy) * .33), pat = bkF(vec2(along, hy) * vec2(1.3, 1.7) + 11.);
        vec3 raw = base * tint * (.62 + d.r * 1.2), mort = mix(vec3(.43, .4, .35), vec3(.3, .27, .23), vSeed) * (.45 + d.r * .8);
        vec3 natural = mix(raw, mort, mortar);
        // painted brick: a coat over everything, worn through to the clay on the edges and in patches
        float worn = smoothstep(.6, .68, pat * .75 + (1. - d.r) * .34 + (n.b - .6) * .12) * (1. - .75 * mortar); vec3 coat = base * (.8 + d.r * .3) * mix(1., .88, mortar) * mix(.95, 1.05, h1 * seen); coat = mix(coat, vec3(.36, .15, .095) * tint * (.5 + d.r), worn);
        col = mix(natural, coat, painted);
        // weather: damp and moss at the pavement, soot, rain streaks, white salt bloom
        float wet = smoothstep(1.3, 0., hy + pat * 1.1 - .35); col *= 1. - wet * .42; col = mix(col, vec3(.09, .13, .05), wet * mortar * .55 * step(.5, pat)); col *= mix(.72, 1.1, smoothstep(.25, .7, big));
        float streak = bkF(vec2(along * 3.1, hy * .16 + 5.)); col *= 1. - .3 * smoothstep(.58, .8, streak); col = mix(col, vec3(.62, .6, .56), .3 * smoothstep(.66, .84, bkF(vec2(along, hy) * .8 + 31.)) * (1. - painted) * d.r);
        float deep = mix(1., d.b, .85); col *= deep * deep * .55 + .45 * deep;
        vec2 t = (n.rg - .5) * 2.; bkNW = normalize(bkNW * sqrt(max(.05, 1. - dot(t, t))) + T * t.x * 1.15 + vec3(0., t.y * 1.15, 0.)); bkR = mix(mix(.86, .97, mortar), mix(.6, .9, worn), painted) - wet * .18;
      } else if (side > .5) col *= .93 + .1 * bkF(vec2(along, hy) * 2.);
      // windows: four to a repeat of the facade map. Frame, sash bars, glass with curtains, a stone sill and a brick lintel
      vec2 w4 = vMapUv * 4., ce = fract(w4), aa = fwidth(w4) * .75 + 1e-4; vec2 wid = floor(w4);
      if (side > .5 && (vMapUv.x != .01 || vMapUv.y != .01)) {
        #define BX(a, b, v, e) (smoothstep(a - e, a + e, v) * (1. - smoothstep(b - e, b + e, v)))
        float win = BX(.1875, .8125, ce.x, aa.x) * BX(.25, .78, ce.y, aa.y), glass = BX(.222, .778, ce.x, aa.x) * BX(.292, .738, ce.y, aa.y);
        float bars = max(BX(.488, .512, ce.x, aa.x), BX(.505, .533, ce.y, aa.y)); glass *= 1. - bars;
        float sill = BX(.145, .855, ce.x, aa.x) * BX(.196, .25, ce.y, aa.y), lin = BX(.15, .85, ce.x, aa.x) * BX(.78, .875, ce.y, aa.y), under = BX(.15, .85, ce.x, .02) * BX(.1, .196, ce.y, .02) * smoothstep(.1, .196, ce.y);
        col *= 1. - under * .45; float st = bkF(vec2(along, hy) * 9.); vec3 stone = vec3(.5, .46, .39) * (.72 + st * .5);
        float sl = abs(fract((ce.x - .15) * 20.) - .5); vec3 sold = vBrick > .5 ? mix(vec3(.36, .33, .29), base * mix(.68, 1.15, bkH(vec2(floor((ce.x - .15) * 20.), wid.x + wid.y * 7.))), 1. - smoothstep(.4, .45, sl) * (1. - smoothstep(.1, .5, aa.x * 20.))) : stone;
        col = mix(col, stone * (.8 + .5 * smoothstep(.196, .24, ce.y)), sill); col = mix(col, sold, lin);
        float wh = bkH(wid * .31 + vSeed * 40.); vec3 fr = mix(vec3(.62, .6, .55), vec3(.05, .06, .065), step(.55, fract(vSeed * 7.3))); col = mix(col, fr * (.55 + .45 * smoothstep(.0, .05, .8 - ce.y)), win);
        vec3 room = vec3(.018, .024, .034); float cur = step(.45, wh) * max(1. - smoothstep(.0, .012, abs(ce.x - .5) - .278 + .09 + .05 * wh) , 0.); cur = step(.45, wh) * (1. - BX(.31 + .05 * wh, .69 - .05 * wh, ce.x, aa.x)); room = mix(room, vec3(.3, .27, .22) * (.7 + .3 * sin(ce.x * 190.) * (1. - smoothstep(.02, .06, aa.x))), cur * .8); float blind = step(.72, wh) * step(.74 - .3 * bkH(wid + 3.1), ce.y); room = mix(room, vec3(.36, .34, .3), blind * .8);
        room *= .45 + .55 * smoothstep(.76, .66, ce.y); col = mix(col, room, glass); bkGlass = glass; bkR = mix(bkR, .82, max(win, max(sill, lin))); bkR = mix(bkR, .08, glass);
        vec3 flatN = normalize(vBkN); float m = max(win, max(sill, lin)); bkNW = normalize(mix(bkNW, flatN, m)); bkNW = normalize(bkNW + vec3(0., 1., 0.) * sill * smoothstep(.225, .25, ce.y) * .9 - vec3(0., 1., 0.) * sill * (1. - smoothstep(.196, .21, ce.y)) * .9);
        bkGlass *= 1. - .55 * max(cur, blind);
      }
      diffuseColor.rgb = col;`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = bkR;")
      .replace("#include <normal_fragment_maps>", "normal = normalize((viewMatrix * vec4(bkNW, 0.)).xyz);")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n totalEmissiveRadiance *= bkGlass;");
  };
  mat.customProgramCacheKey = () => "ph-brick-walls"; return mat;
}
// spray paint takes on the shape of the bricks under it, and thins out in the joints
export function onBrick(mat) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U); VERT(sh, false);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\n${COMMON}\nvec3 bkNW;`).replace("#include <color_fragment>", `#include <color_fragment>
      bkNW = normalize(vBkN); if (bkOn > .5) { vec3 T = vec3(bkNW.z, 0., -bkNW.x); vec2 uv = vec2(dot(vBkP, T), vBkP.y) / 3.; vec3 n = texture2D(bkNrm, uv).rgb, d = texture2D(bkDet, uv).rgb; vec2 t = (n.rg - .5) * 2.;
        diffuseColor.rgb *= (.72 + d.r * .42) * mix(1., d.b, .8); diffuseColor.a *= 1. - .3 * d.g - .35 * smoothstep(.45, .1, d.r) * (1. - d.g); bkNW = normalize(bkNW + T * t.x + vec3(0., t.y, 0.)); }`)
      .replace("#include <normal_fragment_maps>", "normal = normalize((viewMatrix * vec4(bkNW, 0.)).xyz);");
  };
  mat.customProgramCacheKey = () => "ph-brick-art"; return mat;
}
