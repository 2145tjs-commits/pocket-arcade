// Extra looks for Lost Levels: a final pass that smooths jagged edges, sharpens and color grades each level,
// soft light beams under the ceiling lights, dust floating in the air, and a flashlight beam pattern.
import * as THREE from './vendor/three.module.js';
import { GIU, WEAR, HAZE_PARS } from './wear.js';

/* ---------- the final pass: FXAA, then a light sharpen, then the level's color grade ---------- */
export const GradeShader = {
  uniforms: {
    tDiffuse: { value: null }, texel: { value: new THREE.Vector2(1 / 1024, 1 / 768) }, aa: { value: 1 }, sharp: { value: 0.55 },
    lift: { value: new THREE.Vector3() }, gamma: { value: new THREE.Vector3(1, 1, 1) }, gain: { value: new THREE.Vector3(1, 1, 1) },
    shadowTint: { value: new THREE.Vector3() }, highTint: { value: new THREE.Vector3() }, sat: { value: 1 }, contrast: { value: 1 }, film: { value: 1 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 texel; uniform float aa, sharp, sat, contrast, film;
    uniform vec3 lift, gamma, gain, shadowTint, highTint; varying vec2 vUv;
    float lum(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
    vec3 fxaa(vec2 uv){
      vec3 nw = texture2D(tDiffuse, uv + vec2(-1.0, -1.0) * texel).rgb, ne = texture2D(tDiffuse, uv + vec2(1.0, -1.0) * texel).rgb;
      vec3 sw = texture2D(tDiffuse, uv + vec2(-1.0, 1.0) * texel).rgb, se = texture2D(tDiffuse, uv + vec2(1.0, 1.0) * texel).rgb;
      vec3 m = texture2D(tDiffuse, uv).rgb;
      float lnw = lum(nw), lne = lum(ne), lsw = lum(sw), lse = lum(se), lm = lum(m);
      float lmin = min(lm, min(min(lnw, lne), min(lsw, lse))), lmax = max(lm, max(max(lnw, lne), max(lsw, lse)));
      vec2 dir = vec2(-((lnw + lne) - (lsw + lse)), ((lnw + lsw) - (lne + lse)));
      float red = max((lnw + lne + lsw + lse) * 0.03125, 0.0078125);
      dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + red), -8.0, 8.0) * texel;
      vec3 a = 0.5 * (texture2D(tDiffuse, uv - dir * 0.1667).rgb + texture2D(tDiffuse, uv + dir * 0.1667).rgb);
      vec3 b = a * 0.5 + 0.25 * (texture2D(tDiffuse, uv - dir * 0.5).rgb + texture2D(tDiffuse, uv + dir * 0.5).rgb);
      float lb = lum(b);
      return (lb < lmin || lb > lmax) ? a : b;
    }
    void main(){
      vec3 col = aa > 0.5 ? fxaa(vUv) : texture2D(tDiffuse, vUv).rgb;
      if (sharp > 0.0) { // unsharp mask from the four neighbours
        vec3 blur = 0.25 * (texture2D(tDiffuse, vUv + vec2(texel.x, 0.0)).rgb + texture2D(tDiffuse, vUv - vec2(texel.x, 0.0)).rgb
                          + texture2D(tDiffuse, vUv + vec2(0.0, texel.y)).rgb + texture2D(tDiffuse, vUv - vec2(0.0, texel.y)).rgb);
        col += (col - blur) * sharp;
      }
      col = max(col, 0.0);
      if (film > 0.0) { // No Diving's print: deep shadows, bright highlights, fuller colour
        vec3 f = pow(col, vec3(2.2)); f = max(mix(vec3(dot(f, vec3(0.2126, 0.7152, 0.0722))), f, 1.18), 0.0); f = pow(f, vec3(1.36)) * 1.75; col = mix(col, pow(f, vec3(1.0 / 2.2)), film); }
      col = pow(col, 1.0 / gamma) * gain + lift * (1.0 - col);
      float l = lum(col);
      col += shadowTint * (1.0 - smoothstep(0.0, 0.45, l)) + highTint * smoothstep(0.45, 1.0, l);
      col = mix(vec3(l), col, sat);
      col = (col - 0.5) * contrast + 0.5;
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }`,
};
// one look per level
const GRADES = [
  { lift: [0.004, 0.004, 0.004], gamma: [1.0, 1.0, 1.0], gain: [1.0, 1.01, 1.02], shadowTint: [-0.004, 0.004, 0.002], highTint: [0.008, 0.006, -0.01], sat: 0.72, contrast: 1.03 }, // Level 0: sickly, warm yellow
  { lift: [0.004, 0.004, 0.004], gamma: [0.98, 1.0, 1.03], gain: [0.96, 1.0, 1.04], shadowTint: [-0.008, 0.004, 0.014], highTint: [0.0, 0.004, 0.01], sat: 0.82, contrast: 1.03 }, // Level 1: cold concrete
  { lift: [0.004, 0.004, 0.004], gamma: [1.02, 1.04, 1.08], gain: [1.0, 1.05, 1.12], shadowTint: [-0.01, 0.0, 0.012], highTint: [0.02, 0.008, -0.015], sat: 0.62, contrast: 1.03 }, // Level 2: rust with teal shadows
  { lift: [0.004, 0.004, 0.004], gamma: [1.06, 1.06, 1.03], gain: [1.0, 1.03, 1.03], shadowTint: [-0.006, 0.006, 0.012], highTint: [0.0, 0.004, 0.006], sat: 1.0, contrast: 1.02 }, // Level 3: clean chlorine blue
  { lift: [0.004, 0.004, 0.004], gamma: [0.98, 0.98, 1.0], gain: [1.05, 1.02, 0.96], shadowTint: [0.004, -0.004, 0.012], highTint: [0.02, 0.012, -0.01], sat: 1.2, contrast: 1.02 }, // Level 94: saturated plasticine
  { lift: [0.004, 0.004, 0.004], gamma: [0.985, 0.97, 0.98], gain: [1.02, 1.01, 0.92], shadowTint: [-0.006, 0.008, -0.004], highTint: [0.012, 0.008, -0.012], sat: 0.8, contrast: 1.03 }, // Level 0.1: damp, green-gold
  { lift: [0.004, 0.004, 0.004], gamma: [0.98, 1.0, 0.98], gain: [1.02, 1.01, 1.0], shadowTint: [0.008, -0.004, 0.01], highTint: [0.014, 0.004, 0.006], sat: 0.86, contrast: 1.02 }, // Level Fun: candy colours gone stale
  { lift: [0.004, 0.004, 0.004], gamma: [0.96, 1.02, 1.04], gain: [1.08, 0.94, 0.92], shadowTint: [0.01, -0.006, -0.004], highTint: [0.02, -0.006, -0.01], sat: 1.0, contrast: 1.04 }, // Level !: alarm red
  { lift: [0.004, 0.004, 0.004], gamma: [1.04, 1.03, 1.0], gain: [1.02, 1.01, 0.98], shadowTint: [-0.006, 0.008, 0.012], highTint: [0.0, 0.01, 0.014], sat: 0.78, contrast: 1.02 }, // Level 4: tired office fluorescents
  { lift: [0.004, 0.004, 0.004], gamma: [1.02, 1.0, 0.98], gain: [1.02, 1.0, 0.95], shadowTint: [0.0, 0.0, 0.006], highTint: [0.012, 0.008, -0.01], sat: 0.9, contrast: 1.04 }, // Level 6: lights out
];
export function setGrade(pass, lv) {
  const g = GRADES[lv] || GRADES[0], u = pass.uniforms;
  for (const k of ['lift', 'gamma', 'gain', 'shadowTint', 'highTint']) u[k].value.set(...g[k]);
  u.sat.value = g.sat; u.contrast.value = g.contrast;
}

/* ---------- soft beams of light under the ceiling lights ---------- */
const beamGeoCache = new Map();
export function beamGeometry(rTop, rBot, h, flat) {
  const key = [rTop, rBot, h, flat].join(','); let g = beamGeoCache.get(key); if (g) return g;
  g = new THREE.CylinderGeometry(rTop, rBot, h, 24, 1, true);
  if (flat) g.scale(1, 1, flat); // stretched for long strip lights
  g.translate(0, -h / 2, 0);
  beamGeoCache.set(key, g); return g;
}
export function beamMaterial(color, strength) {
  return new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(color) }, level: { value: 1 }, strength: { value: strength }, fogDist: { value: 30 } },
    vertexShader: `varying float vH; varying vec3 vN; varying vec3 vV; varying float vD;
      void main(){ vH = uv.y; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vD = -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 color; uniform float level, strength, fogDist; varying float vH; varying vec3 vN; varying vec3 vV; varying float vD;
      void main(){
        float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.6);      // fades at the silhouette, so there are no hard edges
        float fall = vH * vH;                                               // brightest at the lamp, gone by the floor
        float near = smoothstep(0.4, 2.2, vD), far = 1.0 - smoothstep(fogDist * 0.5, fogDist, vD); // no beam in your face, none through the fog
        gl_FragColor = vec4(color * edge * fall * near * far * strength * level, 1.0);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false, fog: false,
  });
}

/* ---------- dust floating around you ---------- */
export function createDust(scene, count = 700, box = 16) {
  const pos = new Float32Array(count * 3), seed = new Float32Array(count);
  for (let k = 0; k < count; k++) { pos[k * 3] = Math.random() * box; pos[k * 3 + 1] = Math.random() * box; pos[k * 3 + 2] = Math.random() * box; seed[k] = Math.random(); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const m = new THREE.ShaderMaterial({
    uniforms: { cam: { value: new THREE.Vector3() }, time: { value: 0 }, box: { value: box }, color: { value: new THREE.Color(0xfff1c8) }, amount: { value: 0.5 }, px: { value: 1 }, roomHeight: { value: 3 }, floorY: { value: 0 } },
    vertexShader: `attribute float seed; uniform vec3 cam; uniform float time, box, px, roomHeight, floorY; varying float vA;
      void main(){
        vec3 p = position + vec3(sin(time * 0.13 + seed * 40.0), sin(time * 0.07 + seed * 17.0) - time * 0.03, cos(time * 0.11 + seed * 23.0)) * 0.6;
        p = cam + mod(p - cam + box * 0.5, box) - box * 0.5;                // the box of dust follows you around
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float d = -mv.z;
        vA = smoothstep(0.25, 1.2, d) * (1.0 - smoothstep(box * 0.25, box * 0.5, d)) * (0.5 + 0.5 * sin(time * (0.6 + seed) + seed * 50.0));
        vA *= step(floorY, p.y) * step(p.y, roomHeight);                         // only in the room, not inside the floor or ceiling
        gl_PointSize = px * (2.0 + seed * 3.0) * 6.0 / max(d, 0.3);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform vec3 color; uniform float amount; varying float vA;
      void main(){ vec2 c = gl_PointCoord - 0.5; float a = (1.0 - smoothstep(0.0, 0.5, length(c))); gl_FragColor = vec4(color * a * vA * amount, 1.0); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
  });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 5; scene.add(pts);
  return { points: pts, material: m };
}

/* ---------- the flashlight's beam pattern: a hot centre, a bright ring and a soft spill ---------- */
export function flashlightCookie() {
  const s = 256, c = document.createElement('canvas'); c.width = c.height = s;
  const g = c.getContext('2d'), id = g.createImageData(s, s);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const dx = (x - s / 2) / (s / 2), dy = (y - s / 2) / (s / 2), r = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
    let v = 0.35 * Math.max(0, 1 - r) ** 0.6;                         // spill
    v += 0.9 * Math.exp(-((r - 0.0) ** 2) / 0.035);                    // hot centre
    v += 0.35 * Math.exp(-((r - 0.33) ** 2) / 0.002);                  // reflector ring
    v += 0.12 * Math.exp(-((r - 0.62) ** 2) / 0.006);                  // faint outer ring
    v *= 0.94 + 0.06 * Math.sin(a * 7 + r * 20);                       // the reflector is not quite perfect
    v *= 1 - Math.min(1, Math.max(0, (r - 0.85) / 0.15));
    const o = (y * s + x) * 4, k = Math.min(255, v * 255);
    id.data[o] = k; id.data[o + 1] = k * 0.97; id.data[o + 2] = k * 0.9; id.data[o + 3] = 255;
  }
  g.putImageData(id, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/* ---------- ambient occlusion from the depth buffer: corners, where walls meet the floor, under pipes, around bodies ---------- */
export const shareLight = (pass) => { for (const set of [GIU, WEAR]) for (const k in set) pass.uniforms[k] = set[k]; }; // the haze reads the same light the rooms do
export const AOShader = {
  uniforms: {
    tDiffuse: { value: null }, tDepth: { value: null },reflectFloor:{value:0},puddleK:{value:0},mist:{value:0},lamp104:{value:new THREE.Vector4()},clock104:{value:0},lastFrame:{value:null},previous:{value:new THREE.Matrix4()},world:{value:new THREE.Matrix4()},temporal:{value:0}, proj: { value: new THREE.Matrix4() }, projInv: { value: new THREE.Matrix4() },
    radius: { value: 0.55 }, strength: { value: 1.1 }, maxDist: { value: 22 }, time: { value: 0 }, bounce: { value: 1.1 }, giRadius: { value: 2.4 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `#ifndef LOW
    #define LOW 0
    #endif
    #ifndef ULTRA
    #define ULTRA 0
    #endif
    uniform sampler2D tDiffuse, tDepth, lastFrame; uniform mat4 previous,world; uniform float temporal,reflectFloor,puddleK,mist,clock104; uniform vec4 lamp104; uniform mat4 proj, projInv; uniform float radius, strength, maxDist, time, bounce, giRadius; varying vec2 vUv;
    ${HAZE_PARS}
    float wIgn(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
    vec3 viewPos(vec2 uv){ float d = texture2D(tDepth, uv).x; vec4 v = projInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return v.xyz / v.w; }
    #if defined(LOW) && LOW == 1
    #define GI_N 4
    #elif defined(ULTRA) && ULTRA == 1
    #define GI_N 20
    #else
    #define GI_N 12
    #endif
    float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
    // NaN fails every comparison, so it becomes 0; Inf and runaway highlights are capped. One bad pixel must never
    // reach the history buffer, or it is fed back in frame after frame and the bloom turns it into a white flash.
    vec3 fin(vec3 c){ return vec3(c.r < 64.0 ? max(c.r, 0.0) : (c.r >= 64.0 ? 64.0 : 0.0), c.g < 64.0 ? max(c.g, 0.0) : (c.g >= 64.0 ? 64.0 : 0.0), c.b < 64.0 ? max(c.b, 0.0) : (c.b >= 64.0 ? 64.0 : 0.0)); }
    void main(){
      vec4 col = texture2D(tDiffuse, vUv); col.rgb = fin(col.rgb);
      float d = texture2D(tDepth, vUv).x;
      if (d >= 0.9999) { gl_FragColor = col; return; }
      vec3 P = viewPos(vUv);
      float dist = -P.z;
      if (dist > maxDist) { vec4 hz = mist > 0.0 ? wHaze(world[3].xyz, (world * vec4(P, 1.0)).xyz, wIgn(gl_FragCoord.xy)) : vec4(0.0, 0.0, 0.0, 1.0); gl_FragColor = vec4(fin(col.rgb * hz.a + hz.rgb), 1.0); return; }
      vec3 Nc = cross(dFdx(P), dFdy(P)); float Nl = dot(Nc, Nc);
      vec3 N = Nl > 1e-14 ? Nc * inversesqrt(Nl) : vec3(0.0, 0.0, 1.0); // a flat or broken derivative would normalize to NaN
      vec3 up = abs(N.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
      vec3 T = normalize(cross(up, N)), Bt = cross(N, T);
      float rot = hash(gl_FragCoord.xy) * 6.2832, occ = 0.0;
      #ifdef LOW
      const int S = LOW == 1 ? 6 : (ULTRA == 1 ? 20 : 12);
      #else
      const int S = 12;
      #endif
      for (int i = 0; i < S; i++) {
        float fi = (float(i) + 0.5) / float(S);
        float a = float(i) * 2.39996 + rot, rr = sqrt(fi), z = sqrt(1.0 - fi);
        vec3 h = vec3(cos(a) * rr, sin(a) * rr, z);                     // a point in the hemisphere above the surface
        float scale = mix(0.15, 1.0, fi * fi);
        vec3 Sv = P + (T * h.x + Bt * h.y + N * h.z) * radius * scale;
        vec4 q = proj * vec4(Sv, 1.0); vec2 suv = q.xy / q.w * 0.5 + 0.5;
        if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) continue;
        float sz = viewPos(suv).z;
        float range = smoothstep(0.0, 1.0, radius / max(abs(P.z - sz), 1e-4));
        occ += (sz >= Sv.z + 0.02 ? 1.0 : 0.0) * range;
      }
      // light bounce: nearby lit surfaces facing this point spill their color onto it (a screen-space take on global illumination)
      vec3 gi = vec3(0.0); float gw = 0.0;
      for (int i = 0; i < GI_N; i++) {
        float fi = (float(i) + 0.5) / float(GI_N), a = float(i) * 2.39996 + rot * 1.7, rr = sqrt(fi), z = sqrt(1.0 - fi);
        vec3 h = vec3(cos(a) * rr, sin(a) * rr, z);
        vec3 Sv = P + (T * h.x + Bt * h.y + N * h.z) * giRadius * mix(0.3, 1.0, fi);
        vec4 q = proj * vec4(Sv, 1.0); vec2 suv = q.xy / q.w * 0.5 + 0.5;
        if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) continue;
        vec3 Q = viewPos(suv), L = Q - P; float ld = length(L);
        if (ld < 0.05 || ld > giRadius * 1.5) continue;
        vec3 Ld = L / ld;
        vec3 Nq = normalize(cross(dFdx(Q), dFdy(Q)));
        float w = max(dot(N, Ld), 0.0) * max(dot(Nq, -Ld), 0.25) / (1.0 + ld * ld * 0.6);
        gi += texture2D(tDiffuse, suv).rgb * w; gw += 1.0;
      }
      if (gw > 0.0) gi /= gw;
      float ao = 1.0 - (occ / float(S)) * strength;
      ao = mix(1.0, clamp(ao, 0.0, 1.0), 1.0 - smoothstep(maxDist * 0.6, maxDist, dist));
      float fadeGI = 1.0 - smoothstep(maxDist * 0.6, maxDist, dist);
      vec3 lit=col.rgb * ao + gi * bounce * fadeGI * (0.4 + 0.6 * ao);
      vec3 Pw=(world*vec4(P,1.)).xyz;
      vec3 Nw=mat3(world)*N;
      // Ray march visible reflected surroundings along the view-space depth field.
      float pud=puddleK>0.?puddleK*wPuddle(Pw.xz).x:0.;
      if((reflectFloor>.0||pud>.02)&&Nw.y>.87&&abs(Pw.y)<.115&&dist<14.){
        vec3 D=reflect(normalize(P),N);
        vec3 q104=P+N*.048;
        for(int k=0;k<22;k++){
          float stepLength=.082+float(k)*.038;
          q104+=D*stepLength;
          vec4 clip104=proj*vec4(q104,1.);
          if(clip104.w<=.0)break;
          vec2 st=clip104.xy/clip104.w*.5+.5;
          if(any(lessThan(st,vec2(.001)))||any(greaterThan(st,vec2(.999))))break;
          float zHit=viewPos(st).z-q104.z;
          if(zHit>0.&&zHit<stepLength*1.75){
            vec2 edge=min(st,1.-st);
            float fr=pow(clamp(1.-abs(dot(normalize(P),N)),0.,1.),2.);
            float mask=max(reflectFloor*(.17+.83*fr),pud*(.22+.68*fr))*smoothstep(.0,.085,min(edge.x,edge.y));
            lit=mix(lit,texture2D(tDiffuse,st).rgb,mask);break;
          }
        }
      }
      if (mist > 0.0) { vec4 hz = wHaze(world[3].xyz, Pw, fract(wIgn(gl_FragCoord.xy) + temporal * clock104 * 7.3)); lit = lit * hz.a + hz.rgb; }
      if(temporal>.5){
        vec4 hist=previous*world*vec4(P,1.);
        vec2 st=hist.xy/max(.001,hist.w)*.5+.5;
        vec2 stepUV=1./vec2(textureSize(tDiffuse,0));
        vec3 lo=col.rgb,hi=lo;
        for(int i=0;i<4;i++){
          vec2 offset=i<2?vec2(i==0?-1.:1.,0.):vec2(0.,i==2?-1.:1.);
          vec3 tap=texture2D(tDiffuse,vUv+offset*stepUV).rgb;
          lo=min(lo,tap);hi=max(hi,tap);
        }
        if(all(greaterThan(st,vec2(0.)))&&all(lessThan(st,vec2(1.)))){
          vec3 history=clamp(texture2D(lastFrame,st).rgb,lit+lo-col.rgb-.015,lit+hi-col.rgb+.015);
          float velocity=length((vUv-st)/stepUV);
          lit=mix(lit,history,.72/(1.+velocity*.18));
          vec2 trail=clamp((st-vUv)*.15,-stepUV*2.,stepUV*2.);
          lit=mix(lit,texture2D(tDiffuse,vUv+trail).rgb,.08*smoothstep(2.,9.,velocity));
        }
      }
      gl_FragColor=vec4(fin(lit),1.0);
    }`,
};
