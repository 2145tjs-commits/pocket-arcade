// LOST LEVELS: an original first-person Backrooms-style horror game.
// Procedurally assembled environments, original material atlases and the arcade's rigged characters.
import {roomBus} from './ambience.js';
import {roomMirror} from './optics.js';
import {plates,surfaceMaps} from './surfaces.js';
import * as THREE from './vendor/three.module.js';
import { Peer, NET_MAX, Signal, makeCode, cleanCode, roomId } from './net.js';
import { EffectComposer } from './vendor/postprocessing/EffectComposer.js';
import { RenderPass } from './vendor/postprocessing/RenderPass.js';
import { ShaderPass } from './vendor/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from './vendor/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './vendor/postprocessing/OutputPass.js';
import { SMAAPass } from './vendor/postprocessing/SMAAPass.js';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';
import { createWater } from './water.js';
import { createCRT } from './crt.js';
import { createRunLevel } from './runlevel.js';
import { createMotion, fieldLoaded } from './motion.js';
import { GradeShader, createDust, setGrade, beamGeometry, beamMaterial, flashlightCookie, AOShader, shareLight } from './fx.js';
import { clone as cloneSkinned } from './vendor/utils/SkeletonUtils.js';
import { createCanvasRenderer } from './fallback.js';
const loadingStatus=document.getElementById('status');
const assets=['hound.glb', 'partygoer.glb', 'soda.glb', 'ration.glb', 'monstr_black.glb', 'spider.glb', 'hazmat.glb', 'skinstealer.glb', 'almond_water.glb', 'flashlight.glb', 'anim_idle.glb', 'anim_walk.glb', 'anim_run.glb', 'anim_cidle.glb', 'anim_cwalk.glb', 'anim_jump.glb', 'l94_house.glb'];
let loaded=0;
const files = new Map(assets.map(name=>[name,new GLTFLoader().loadAsync('models/'+name).catch(err=>{
  console.warn('Skipping unavailable model',name,err);return null;
}).finally(()=>{loadingStatus.textContent='Loading footage   '+ Math.round(++loaded*100/assets.length)+'%';})]));
const model = (name)=>files.get(name).then(g=>g?.scene||null);
const monstrGeo = await model('monstr_black.glb'); // the rigged scene
// Level 3's swimmer: Emery's Bloop model (rigged; bent in code to swim)
import { buildHazmat, poseHazmat, handPos, setSuitAmbient, setBodyMode, makeArmOnly, poseArm, shoulderPos, setSuitClips, getSuitClips } from './hazmat.js';
import { retargetClips, buildSkinStealer, poseSkinStealer } from './skinstealer.js';
import { buildSpider, poseSpider } from './spider.js';
import { createGI, GIU, GI_PARS, GI_LIGHT } from './gi.js';
import { WEAR, KIND, WEAR_PARS, WEAR_SURFACE, WEAR_SUN, setWear, bootWear } from './wear.js';
import { createProps } from './props.js';
import { buildHound, poseHound } from './hound.js';
const hazmatScene = await model('hazmat.glb'); // the player model
{ // Mixamo animations for the suit
  const ld = (f) => files.get(f).then(g => g && ({clip:g.animations[0],scene:g.scene}));
  const [idle, walk, run, cidle, cwalk, jump] = await Promise.all([ld('anim_idle.glb'), ld('anim_walk.glb'), ld('anim_run.glb'), ld('anim_cidle.glb'), ld('anim_cwalk.glb'), ld('anim_jump.glb')]);
  if (hazmatScene) setSuitClips({ idle, walk, run, cidle, cwalk, jump }, hazmatScene);
}
// Level 1's monster: the Skin-Stealer (Entity 10), with the Mixamo moves copied onto its skeleton
const skinScene = await model('skinstealer.glb');
let skinClips = null;
if (skinScene && hazmatScene && getSuitClips()) { const c = getSuitClips(); skinClips = retargetClips(skinScene, hazmatScene, { idle: c.idle, walk: c.walk, run: c.run, cidle: c.cidle }); }
// Level 94's hills: the field Theo and Emery sent (heightmap and house placements, then its house model)
await fieldLoaded;
const fieldHouse = await model('l94_house.glb');
// Level 94's monster: the spider Theo made
const spiderScene = await model('spider.glb');
const houndScene = await model('hound.glb'); // Level 1's other hunter (Entity 8)
const bottleScene = await model('almond_water.glb');
// our own label for the almond water bottle: white with a teal band, plain lettering and a drawn almond
const bottleTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d');
  g.fillStyle = '#d8dcdc'; g.fillRect(0, 0, 1024, 512);           // top half of the texture: the bare bottle and cap
  g.fillStyle = '#f4f2ea'; g.fillRect(0, 512, 1024, 512);         // bottom half: the label, wrapped round the bottle
  g.fillStyle = '#2f8f8a'; g.fillRect(0, 640, 1024, 120); g.fillStyle = '#1f5f5c'; g.fillRect(0, 760, 1024, 8);
  for (const x0 of [180, 690]) {
    g.fillStyle = '#ffffff'; g.font = '700 54px Arial, sans-serif'; g.textAlign = 'center'; g.fillText('ALMOND WATER', x0, 718);
    g.fillStyle = '#3a3a34'; g.font = '600 26px Arial, sans-serif'; g.fillText('BOTTLED ON LEVEL 0', x0, 820);
    g.font = '400 20px Arial, sans-serif'; g.fillStyle = '#6a6a60'; g.fillText('drink when your thoughts slide', x0, 860);
    g.fillStyle = '#b07a46'; g.beginPath(); g.ellipse(x0, 590, 22, 34, 0.5, 0, 7); g.fill(); g.strokeStyle = '#7a5230'; g.lineWidth = 3; g.beginPath(); g.moveTo(x0 - 10, 570); g.quadraticCurveTo(x0 + 2, 590, x0 + 8, 616); g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 4; return t;
})();
const flashScene = await model('flashlight.glb');
// the new levels' models: the Partygoer (Level Fun), six soda cans and a Royal Ration (Object 16)
const partyScene = await model('partygoer.glb'), sodaScene = await model('soda.glb'), rationScene = await model('ration.glb');
const bloopScene = null; // Level 37 has no creature (the archive lists none)

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

/* ================= settings and save ================= */
const SAVE_KEY = 'lost-levels-1';
const save = { level: -1, notes: [], water: 0, batteries: 0, elapsed: 0, best: 0, sens: 1, fov: 67, quality: 1, camcorder: false, bob: true, volume: 0.8, brightness:1, calm:matchMedia("(prefers-reduced-motion:reduce)").matches, minimal:false };
try { Object.assign(save, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); } catch { /* fresh */ }
if (!save.camV) { save.camcorder = true; save.camV = 1; }
if ((save.camV || 0) < 3) { save.camMode = 2; save.camV = 3; save.camcorder = false; } // the photoreal update starts everyone on the Bodycam; V or Settings brings the VHS tape back
if (save.camMode == null) save.camMode = save.camcorder ? 3 : 1;
for (const k of ['shake', 'mblur', 'distort']) if (save[k] == null) save[k] = true; // the camcorder look is now on by default (V or Settings turns it off)
// Only solo play may advance the local run. Old saves without a checkpoint still load by level.
let networkSession = false;
function persist(capture = state === 'play') {
  if (networkSession || online()) return;
  if (capture && !DEV.on && save.level === LID && player.mind > 0) {
    const { x,z,yaw,pitch,mind,battery,light,stamina } = player;
    save.checkpoint = {level:LID,seed,exit:[exitCell.i,exitCell.j],picked:[...picked],
      x,z,yaw,pitch,mind,battery,light,stamina,levelTime};
  }
  try {localStorage.setItem(SAVE_KEY, JSON.stringify(save));}
  catch {if (state==='play') toast('Saving unavailable in this browser');}
}

/* ================= renderer and post effects ================= */
const canvas = $('view'), hud = $('hud'), hctx = hud.getContext('2d');
const context = canvas.getContext('webgl2',{alpha:false,antialias:false,powerPreference:'high-performance'});
const software = !context;
// Device tier, decided once. Phones and tablets (the iPad included, which says it is a Mac) get the cheaper path:
// textures at 512, at most six real lights and no lamp shadow maps (the baked room light carries Level 0 without them),
// no mirror pass, and a resolution that follows the frame time. Desktops keep everything and run at the display's rate.
const TIER = (() => {
  const ua = navigator.userAgent, iPadOS = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1, ios = /iPhone|iPad|iPod/.test(ua) || iPadOS;
  const mem = navigator.deviceMemory || (ios ? 3 : 8), mobile = ios || /Android/.test(ua) || mem <= 4 || matchMedia('(pointer: coarse)').matches;
  return { mobile, ios, name: mobile ? (ios ? 'iPad/iOS' : 'mobile') : 'desktop', texSize: mobile ? 512 : 1024, lights: mobile ? 6 : 10, lampShadows: mobile ? 0 : 4, mirror: !mobile, minScale: mobile ? 0.6 : 0.72 };
})();
if(!software && !matchMedia('(pointer: coarse)').matches){
  try{if(JSON.parse(localStorage.getItem(SAVE_KEY)||'{}')?.quality==null)save.quality=2;}catch{}
}
const renderer = software ? createCanvasRenderer(canvas) : new THREE.WebGLRenderer({ canvas,context,antialias:false,powerPreference:'high-performance' });
renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = 1.2; // AgX: film-like highlight roll-off without ACES's oversaturated yellows
const scene = new THREE.Scene();
const dust=software ? null : createDust(scene,620,12);
function updateDust(time){
  if(!dust)return;
  dust.points.visible=ArcQuality.particles && LV!==3 && !L.outdoor && state==='play'; // indoor dust only: against Level 94's bright sky it reads as a glowing dome
  if(!dust.points.visible)return;
  const u=dust.material.uniforms;
  u.cam.value.copy(camera.position);
  u.time.value=time;
  u.color.value.set(L.light);
  u.amount.value=(player.light ? .11 : .025)*(LV===0?1:.8);
  u.px.value=renderer.getPixelRatio()*.44;
  u.roomHeight.value=L.wh;
}

// Level 3's water: ripples on the surface and MLS-MPM splashes (water.js). Waves pass under the walkways but not through the columns.
const water = createWater(scene, {
  quality: () => save.quality,
  isWater: (x, z) => {
    if (LV !== 3) return false;
    const i = Math.floor(x / L.cs), j = Math.floor(z / L.cs);
    if (poolCell(i, j)) return true;
    if (!abyss(i, j)) return false;
    if (mod(i, 4) === 2 && mod(j, 4) === 2 && Math.abs(x - (i + 0.5) * L.cs) < 1.6 && Math.abs(z - (j + 0.5) * L.cs) < 1.6) return false;
    return true;
  },
});
const wet = { was: false, lx: 0, lz: 0, dripT: 0 };
const camera = new THREE.PerspectiveCamera(save.fov, 1, 0.05, 320);
scene.add(camera);
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
// ambient occlusion reads the depth the scene was drawn with
for (const rt of [composer.renderTarget1, composer.renderTarget2]) { rt.depthTexture = new THREE.DepthTexture(); rt.depthTexture.type = THREE.UnsignedIntType; }
const history=new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,depthBuffer:false});
let temporalFrame=0,canReuse=false;
const aoPass = new ShaderPass(AOShader); shareLight(aoPass);
aoPass.render = function (rdr, writeBuffer, readBuffer) {
  this.uniforms.tDiffuse.value = readBuffer.texture; this.uniforms.tDepth.value = readBuffer.depthTexture;
  this.uniforms.proj.value.copy(camera.projectionMatrix); this.uniforms.projInv.value.copy(camera.projectionMatrixInverse);
  const u=this.uniforms, temporal=save.quality===4&&!save.calm;
  if(temporal&&(history.width!==readBuffer.width||history.height!==readBuffer.height)){
    history.setSize(readBuffer.width,readBuffer.height);canReuse=false;
  }
  u.temporal.value=temporal&&canReuse?1:0;
  u.lastFrame.value=u.temporal.value?history.texture:null;
  u.world.value.copy(camera.matrixWorld);
  u.reflectFloor.value=ArcQuality.reflections&&save.quality>=3&&(LV===1||LV===2||LV===3)?(LV===2?.14:.22):0;
  u.puddleK.value=ArcQuality.reflections&&(LV===2||L.run)?1:0;
  u.mist.value=ArcQuality.volumetrics?1:0;
  u.clock104.value=performance.now()*.001;
  u.lamp104.value.set(...lightPool[0].position.toArray(),0);
  u.lamp104.value.w=lightPool[0].intensity>0?1:0;
  this._fsQuad.material = this.material;
  if (this.renderToScreen) { rdr.setRenderTarget(null); this._fsQuad.render(rdr); } else { rdr.setRenderTarget(writeBuffer); if (this.clear) rdr.clear(); this._fsQuad.render(rdr); }
  if(temporal){
    u.previous.value.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    rdr.initRenderTarget(history);rdr.copyTextureToTexture(writeBuffer.texture,history.texture);
  }
  canReuse=temporal;
};
composer.addPass(aoPass);
const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.16, 0.45, 0.95); // only real highlights glow
composer.addPass(bloom);
const FilmShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, grain: { value: 0.05 }, vig: { value: 0.55 }, ab: { value: 0.002 }, vhs: { value: 0 }, lensK: { value: 0.056 }, mblur: { value: new THREE.Vector2() }, shutter: { value: 0 }, sensor: { value: 0 }, night: { value: 0 }, stat: { value: 0 }, fade: { value: 0 }, fadeColor: { value: new THREE.Color(0, 0, 0) }, warp: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float time, grain, vig, ab, vhs, night, stat, fade, warp, lensK, shutter, sensor; uniform vec2 mblur; uniform vec3 fadeColor; varying vec2 vUv;
    float rnd(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)) + time*7.13) * 43758.5453); }
    float h1(float n){ return fract(sin(n * 91.345) * 47453.5453); }
    const mat3 toYIQ = mat3(0.299, 0.596, 0.211, 0.587, -0.274, -0.523, 0.114, -0.322, 0.312);
    const mat3 toRGB = mat3(1.0, 1.0, 1.0, 0.956, -0.272, -1.106, 0.621, -0.647, 1.703);
    void main(){
      vec2 lens=vUv-.5;
      // camcorder: a wide, cheap lens bulges the middle out
      vec2 uv=.5+lens*(1.+(lensK+.12*vhs)*(dot(lens,lens)-.5));
      uv.x += shutter * (uv.y - 0.5); // rolling shutter: the sensor reads top to bottom, so fast pans lean
      uv += warp * 0.006 * vec2(sin(uv.y*18.0 + time*2.3), cos(uv.x*15.0 + time*1.7));
      float tape = 0.0;
      if (vhs > 0.0) {
        float line = floor(uv.y * 240.0), fr = floor(time * 24.0);
        // per-line jitter and a slow sideways wobble
        uv.x += (rnd(vec2(line, fr)) - 0.5) * 0.0022 * vhs + sin(uv.y * 30.0 + time * 2.0) * 0.0007 * vhs;
        // a tracking band rolls down the picture now and then
        float by = fract(time * 0.055), on = step(0.82, h1(floor(time * 0.055))), dy = uv.y - (1.0 - by);
        tape = on * exp(-dy * dy * 2500.0);
        uv.x += tape * (rnd(vec2(line, fr + 3.0)) - 0.5) * 0.035;
        // head-switching noise along the bottom edge
        float hs = smoothstep(0.035, 0.0, uv.y);
        uv.x += hs * (rnd(vec2(line, fr + 9.0)) * 0.03 + 0.012);
        tape = max(tape, hs * 0.6);
      }
      vec2 c = uv - 0.5; float r2 = dot(c, c);
      vec2 d = c * (ab + vhs * 0.0045) * (0.5 + r2 * 3.0);
      vec3 col = vec3(texture2D(tDiffuse, uv + d).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - d).b);
      if (dot(mblur, mblur) > 1e-7) { // motion blur along how the camera turned this frame
        vec3 acc = col; for (int i = 1; i <= 5; i++) { float k = float(i) / 5.0 - 0.5; acc += texture2D(tDiffuse, uv + mblur * k).rgb; } col = acc / 6.0;
      }
      if (vhs > 0.0) {
        vec2 px = 1.0 / vec2(textureSize(tDiffuse, 0));
        // tape colour: sharp brightness, smeared colour (the chroma bleeds sideways), with an edge-enhancement halo
        vec3 yiq = toYIQ * col, sm = vec3(0.0), bl = vec3(0.0);
        for (int i = -4; i <= 4; i++) { vec3 t = texture2D(tDiffuse, uv + vec2(float(i) * 2.2 * px.x - 2.0 * px.x, 0.0)).rgb; sm += toYIQ * t; if (i > -2 && i < 2) bl += t; }
        sm /= 9.0; bl /= 3.0;
        float y = yiq.x + (yiq.x - dot(bl, vec3(0.299, 0.587, 0.114))) * 0.9;
        col = toRGB * vec3(y, sm.y * 0.85, sm.z * 0.85);
        // camcorder exposure: lifted blacks, rolled-off whites, a slight green-yellow cast
        col = col * 0.92 + 0.035;
        col = col / (1.0 + max(col - 0.85, 0.0) * 1.6);
        col *= vec3(1.0, 1.03, 0.9);
        col = mix(col, vec3(dot(col, vec3(0.3, 0.59, 0.11))), 0.12);
        // interlaced scanlines and the tracking band's snow
        col *= 0.9 + 0.1 * sin((uv.y / px.y) * 3.14159);
        col = mix(col, vec3(rnd(uv * vec2(300.0, 900.0) + time)), clamp(tape, 0.0, 1.0) * 0.55);
        col += (vec3(rnd(uv * 600.0 + 1.0), rnd(uv * 600.0 + 2.0), rnd(uv * 600.0 + 3.0)) - 0.5) * 0.035; // chroma noise
      }
      if (night > 0.0) { // NightShot: the sensor cranked all the way up, phosphor green, with heavy noise in the shadows
        float l = dot(col, vec3(0.299, 0.587, 0.114));
        float b = 1.0 - exp(-l * 3.2);
        b += (rnd(uv * 700.0 + 7.0) - 0.5) * 0.16 * (1.0 - b);
        vec3 nv = vec3(0.32, 1.0, 0.42) * b + vec3(0.0, 0.03, 0.01);
        col = mix(col, nv, night);
      }
      col *= 1.0 - (vig + vhs * 0.18) * smoothstep(0.12, 0.62, r2 * 1.7);
      float lm = sqrt(max(0.,dot(col,vec3(.299,.587,.114))));
      col += (rnd(uv * 1000.0) - 0.5) * grain * mix(0.12 + 0.85 * lm, 1.1 - 0.9 * lm, sensor); // film grain lives in the lights, a digital sensor's noise in the shadows
      col = mix(col, vec3(rnd(uv * 400.0 + time)), stat);
      col = mix(col, fadeColor, fade);
      col = vec3(col.r < 32.0 ? max(col.r, 0.0) : (col.r >= 32.0 ? 32.0 : 0.0), col.g < 32.0 ? max(col.g, 0.0) : (col.g >= 32.0 ? 32.0 : 0.0), col.b < 32.0 ? max(col.b, 0.0) : (col.b >= 32.0 ? 32.0 : 0.0)); // never pass NaN on
      gl_FragColor = vec4(col, 1.0);
    }`,
};
const film = new ShaderPass(FilmShader); composer.addPass(film);
const smaa = new SMAAPass(); smaa.enabled = false; composer.addPass(smaa); // Ultra: SMAA anti-aliasing (three.js, open source) // edge smoothing, sharpening and each level's color grade
composer.addPass(new OutputPass());
const grade = new ShaderPass(GradeShader); composer.addPass(grade);
renderer.shadowMap.type = THREE.PCFShadowMap;
let shadowsOn = false, lampShadows = false;
function setShadows(on) { // Real-time light shadows supplement the baked room light.
  if (on === shadowsOn) return; shadowsOn = on;
  renderer.shadowMap.enabled = on; flashlight.castShadow = on; flashlight.map = on ? (flashlight.map || flashlightCookie()) : null;
  scene.traverse((o) => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; });
}
let shadowSweepT = 0;
function shadowSweep() { // monsters and props join the shadow pass as they appear
  scene.traverse((o) => {
    if (!o.isMesh || o.userData.noShadow) return;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!m || m.transparent || m.isMeshBasicMaterial || m.isShaderMaterial) return;
    o.receiveShadow = true; if (!o.userData.floorLike) o.castShadow = true;
  });
}
const DYN = { s: 1, t: 0, ok: 0, base: 1 };
function dynResolution(now) {
  if (state !== 'play' || ArcQuality.dynamic === false || software) return;
  if (now - DYN.t < 1500) return; DYN.t = now;
  let sum = 0, n = 0, low = []; const R = PERF.ring;
  for (let k = 0; k < 90; k++) { const v = R[(PERF.n - 1 - k + 2400) % 240]; if (v > 0 && v < 250) { sum += v; n++; } }
  if (n < 60) return;
  const avg = sum / n; PERF.avgMs = avg;
  // the display's frame time: the quickest frames we see, settled over time (16.7 ms at 60 Hz, 6.1 ms at 165 Hz)
  let best = 1e9; for (let k = 0; k < 90; k++) { const v = R[(PERF.n - 1 - k + 2400) % 240]; if (v > 2 && v < best) best = v; }
  PERF.refresh = PERF.refresh ? Math.min(PERF.refresh * 1.002, Math.max(best, 5.9)) : Math.max(best, 5.9);
  const target = PERF.refresh * 1.12; let s = DYN.s;
  if (avg > target) { s = Math.max(TIER.minScale, s - (avg > target * 1.5 ? 0.12 : 0.06)); DYN.ok = 0; }
  else if (avg < PERF.refresh * 1.04 && ++DYN.ok >= 2 && s < 1) { s = Math.min(1, s + 0.05); DYN.ok = 0; }
  if (Math.abs(s - DYN.s) > 0.01) { DYN.s = s; setRes(); }
}
function setRes() { renderer.setPixelRatio(DYN.base * DYN.s); composer.setPixelRatio(renderer.getPixelRatio()); resize(); }
function applyQuality() {
  const q = save.quality;canReuse=false;
  reliefDepth.value=ArcQuality.textures&&q>=3?(q===4?.006:.0035):0;
  for(const m of Object.values(MAT))if(m?.normalScale&&m!==MAT.water&&m!==MAT.deep){
    m.userData.scale??=m.normalScale.clone();m.normalScale.copy(m.userData.scale).multiplyScalar(ArcQuality.textures?1:0);
  }
  DYN.base = Math.min(2.35,(ArcQuality.scale||100)*.01*[.7,1,Math.max(1.06,Math.min(devicePixelRatio,1.5)),Math.max(1.25,Math.min(devicePixelRatio,1.8)),Math.max(1.5,Math.min(devicePixelRatio,2))][q]);
  renderer.setPixelRatio(DYN.base * DYN.s);
  composer.setPixelRatio(renderer.getPixelRatio());
  bloom.enabled = ArcQuality.lighting;
  grade.uniforms.aa.value = q > 0 && q < 3 ? 1 : 0; grade.uniforms.sharp.value = q === 0 ? 0.35 : q === 1 ? 0.35 : q === 2 ? 0.4 : 0.3;
  smaa.enabled = q===3||q===4&&(save.calm||!ArcQuality.lighting);
  { const fs = TIER.mobile ? 512 : q >= 3 ? 2048 : 1024; flashlight.shadow.mapSize.set(fs, fs); } if (flashlight.shadow.map) { flashlight.shadow.map.dispose(); flashlight.shadow.map = null; }
  for (const pl of lightPool) { const sz = q >= 3 ? 1024 : 512; if (pl.shadow.mapSize.x !== sz) { pl.shadow.mapSize.set(sz, sz); if (pl.shadow.map) { pl.shadow.map.dispose(); pl.shadow.map = null; } } }
  aoPass.uniforms.bounce.value = q >= 3 ? 1.3 : 1.1; if (!software) setWear(LID, L, q > 0); // Low leaves the grime out
  setShadows(!software && ArcQuality.shadows); lampShadows = !software && ArcQuality.shadows;
  aoPass.enabled = ArcQuality.lighting; aoPass.material.defines.LOW = q === 1 ? 1 : 0; aoPass.material.defines.ULTRA = q >= 3 ? 1 : 0; aoPass.material.needsUpdate = true;
  resize();
}
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false); composer.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  const dpi=Math.min(devicePixelRatio,2); hud.width=w*dpi; hud.height=h*dpi; hctx.setTransform(dpi,0,0,dpi,0,0);
  const pr = renderer.getPixelRatio(); grade.uniforms.texel.value.set(1 / (w * pr), 1 / (h * pr));
}
addEventListener('resize', resize);

/* ================= procedural textures ================= */
function cnv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function tex(c, srgb = true) { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; }
function ihash(x, y, s) { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, y, s, period) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const w = (a, b) => ihash(((a % period) + period) % period, ((b % period) + period) % period, s);
  return lerp(lerp(w(xi, yi), w(xi + 1, yi), u), lerp(w(xi, yi + 1), w(xi + 1, yi + 1), u), v);
}
function fbm(x, y, s, period, oct = 4) { let a = 0, amp = 0.5, f = 1; for (let o = 0; o < oct; o++) { a += vnoise(x * f, y * f, s + o, period * f) * amp; amp *= 0.5; f *= 2; } return a; }
// draw per-pixel: fn(x, y) returns [r, g, b, height]
function pixels(size, fn) {
  const c = cnv(size, size), h = cnv(size, size), g = c.getContext('2d'), gh = h.getContext('2d');
  const id = g.createImageData(size, size), hd = gh.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const [r, gg, b, ht] = fn(x, y), o = (y * size + x) * 4;
    id.data[o] = r; id.data[o + 1] = gg; id.data[o + 2] = b; id.data[o + 3] = 255;
    const hv = clamp(ht * 255, 0, 255); hd.data[o] = hd.data[o + 1] = hd.data[o + 2] = hv; hd.data[o + 3] = 255;
  }
  g.putImageData(id, 0, 0); gh.putImageData(hd, 0, 0);
  return { color: c, height: h };
}
function normalMap(hc, strength = 2) {
  const s = hc.width, src = hc.getContext('2d').getImageData(0, 0, s, s).data, out = cnv(s, s), g = out.getContext('2d'), id = g.createImageData(s, s);
  const H = (x, y) => src[((((y + s) % s) * s + ((x + s) % s)) * 4)] / 255;
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const dx = (H(x + 1, y) - H(x - 1, y)) * strength, dy = (H(x, y + 1) - H(x, y - 1)) * strength;
    const l = Math.hypot(dx, dy, 1), o = (y * s + x) * 4;
    id.data[o] = (-dx / l * 0.5 + 0.5) * 255; id.data[o + 1] = (dy / l * 0.5 + 0.5) * 255; id.data[o + 2] = (1 / l * 0.5 + 0.5) * 255; id.data[o + 3] = 255;
  }
  g.putImageData(id, 0, 0); return out;
}
function stains(c, n, color, minR, maxR, seed, yBias = 0) {
  const g = c.getContext('2d'), s = c.width;
  for (let k = 0; k < n; k++) {
    const x = ihash(k, 1, seed) * s, y = clamp(ihash(k, 2, seed) + yBias, 0, 1) * s, r = lerp(minR, maxR, ihash(k, 3, seed)) * s;
    for (const ox of [-s, 0, s]) for (const oy of [-s, 0, s]) {
      const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      gr.addColorStop(0, color.replace('A', String(0.18 + ihash(k, 4, seed) * 0.15))); gr.addColorStop(0.7, color.replace('A', '0.06')); gr.addColorStop(1, color.replace('A', '0'));
      g.fillStyle = gr; g.beginPath(); g.ellipse(x + ox, y + oy, r, r * (0.6 + ihash(k, 5, seed)), 0, 0, 7); g.fill();
    }
  }
}
const TX = {};
let WORDS = {};
function buildTextures(images) {
  let p; if(!images[0]){
  // Level 0: chevron-striped yellow wallpaper, damp carpet, ceiling tiles
  p = pixels(512, (x, y) => {
    const n = fbm(x / 64, y / 64, 3, 8), cx = x % 128;
    const band = (v, lo, hi) => clamp(Math.min(v - lo, hi - v) / 0.8 + 0.5, 0, 1); // 1 inside [lo, hi], with a soft one-pixel edge
    let ink = Math.max(band(cx, 2, 5), band(cx, 23, 26)); // two thin rules
    if (cx > 5 && cx < 23) { // between them, a chain of small chevrons pointing down
      const lx = cx - 14.5, d = (15 - (y % 16)) - Math.abs(lx) * 0.9;
      ink = Math.max(ink, band(d, 0, 4.5) * band(Math.abs(lx), -9, 7.5));
    }
    if (cx > 28) { // and in the wide stripe, big double chevrons pointing up
      const lx = cx - 78, ly = (y + 40) % 256;
      for (const off of [0, 26]) ink = Math.max(ink, band(ly - off - Math.abs(lx) * 0.95 - 40, 0, 15) * band(Math.abs(lx), -9, 30));
    }
    const seam = cx < 2 ? 0.87 : 1;
    const k = (0.885 + n*0.16 + (ihash(x,y,37)-.5)*.084 + .023*Math.cos(x*Math.PI)) * seam;
    return [(224 - 32 * ink) * k, (199 - 34 * ink) * k, (102 - 24 * ink) * k, 0.5 + ink * 0.14 + n * 0.08];
  });
  stains(p.color, 7, 'rgba(110,80,30,A)', 0.04, 0.16, 11, 0.25);
  TX.wallpaper = tex(p.color); TX.wallpaperN = tex(normalMap(p.height, 1.6), false);
  p = pixels(512, (x, y) => {
    const fiber = ihash(x, y, 5), n = fbm(x / 48, y / 48, 9, 10.67), damp = fbm(x / 160, y / 160, 21, 3.2);
    const k = 0.70 + fiber * 0.30 + n * 0.18 + Math.sin(y*2.094)*.039 - smooth((damp - 0.55) * 4) * 0.25;
    return [159 * k, 133 * k, 75 * k, fiber * 0.6 + n * 0.4];
  });
  stains(p.color, 13, 'rgba(74,55,18,A)', 0.025, 0.11, 67, 0.42);
  TX.carpet = tex(p.color); TX.carpetN = tex(normalMap(p.height, 3), false);
  p = pixels(512, (x, y) => {
    const gx = x % 256, gy = y % 256, groove = gx < 4 || gy < 4 ? 1 : 0, pore = ihash(x, y, 8) > 0.985 ? 1 : 0, n = fbm(x / 32, y / 32, 4, 16);
    const k = 0.9 + n * 0.08 - groove * 0.42 - pore * 0.2 - .06*ihash(x>>8,y>>8,188);
    return [222 * k, 216 * k, 192 * k, 0.7 - groove * 0.6 - pore * 0.3];
  });
  stains(p.color, 4, 'rgba(140,105,45,A)', 0.05, 0.12, 31);
  TX.ceiling = tex(p.color); TX.ceilingN = tex(normalMap(p.height, 2), false);
  // Level 1: concrete and wet concrete floor
  p = pixels(512, (x, y) => {
    const n = fbm(x / 40, y / 40, 41, 12.8, 5), speck = ihash(x, y, 42) > 0.97 ? -0.1 : 0;
    const crack = Math.abs(fbm(x / 90, y / 90, 43, 5.69) - 0.5) < 0.006 ? -0.25 : 0;
    const k = 0.74 + n * 0.35 + speck + crack;
    return [128 * k, 130 * k, 132 * k, n + crack];
  });
  stains(p.color, 6, 'rgba(40,35,30,A)', 0.05, 0.2, 44, 0.3);
  TX.concrete = tex(p.color); TX.concreteN = tex(normalMap(p.height, 2.5), false);
  }
  const wetMask = (x, y) => smooth((fbm(x / 120, y / 120, 51, 4.27) - 0.55) * 6);
  p = pixels(512, (x, y) => { const n = fbm(x / 30, y / 30, 52, 17.07, 5), w = wetMask(x, y), k = (0.6 + n * 0.3) * (1 - w * 0.35); return [105 * k, 106 * k, 108 * k, n]; });
  TX.floorConcrete = tex(p.color); TX.floorConcreteN = tex(normalMap(p.height, 2), false);
  { const r = pixels(256, (x, y) => { const w = wetMask(x * 2, y * 2); const v = 230 - w * 215; return [v, v, v, 0]; }); TX.floorConcreteR = tex(r.color, false); }
  // Level 2: rusted metal panels and grating
  p = pixels(512, (x, y) => {
    const px = x % 128, py = y % 256, seam = px < 3 || py < 3 ? 1 : 0, rivet = (Math.hypot(px - 10, (py % 64) - 10) < 3.5 || Math.hypot(px - 118, (py % 64) - 10) < 3.5) ? 1 : 0;
    const rust = fbm(x / 50, y / 50, 61, 10.24, 5), streak = fbm(x / 6, y / 140, 62, 85.3, 2);
    const k = 0.62 + rust * 0.25 - seam * 0.2 + rivet * 0.25;
    const rr = smooth((rust - 0.45) * 3) * 0.6 + streak * 0.2;
    return [lerp(92, 120, rr) * k * 1.4, lerp(96, 62, rr) * k * 1.3, lerp(100, 40, rr) * k * 1.2, 0.5 - seam * 0.4 + rivet * 0.4 + rust * 0.1];
  });
  TX.metal = tex(p.color); TX.metalN = tex(normalMap(p.height, 3), false);
  // Level 2's walls, rusted right through: bolted steel panels gone orange-brown, flaking to dark pits, streaked where water ran down
  p = pixels(512, (x, y) => {
    const px = x % 128, py = y % 256, seam = px < 3 || py < 3 ? 1 : 0, rivet = (Math.hypot(px - 10, (py % 64) - 10) < 3.5 || Math.hypot(px - 118, (py % 64) - 10) < 3.5) ? 1 : 0;
    const rust = fbm(x / 32, y / 32, 61, 16, 5), flake = fbm(x / 8, y / 8, 64, 64, 3), streak = fbm(x / 4, y / 128, 62, 128, 2);
    const cov = smooth((rust - 0.22) * 2.4), deep = smooth((flake - 0.56) * 4) * cov, drip = smooth((streak - 0.5) * 3) * cov;
    let r = lerp(86, 146, cov), g = lerp(88, 72, cov), b = lerp(90, 34, cov);
    r = lerp(r, 62, deep); g = lerp(g, 30, deep); b = lerp(b, 16, deep);
    r = lerp(r, 92, drip * 0.55); g = lerp(g, 42, drip * 0.55); b = lerp(b, 20, drip * 0.55);
    const k = 0.8 - seam * 0.32 + rivet * 0.18;
    return [r * k * 1.15, g * k * 1.1, b * k * 1.05, 0.5 - seam * 0.4 + rivet * 0.4 + flake * 0.15 - deep * 0.25];
  });
  TX.rust = tex(p.color); TX.rustN = tex(normalMap(p.height, 3), false);
  // and its floor: rusted diamond tread plate, the raised bars rubbed back toward bare steel where feet go
  p = pixels(512, (x, y) => {
    const cx = (x % 32) - 16, cy = (y % 32) - 16, alt = (Math.floor(x / 32) + Math.floor(y / 32)) & 1;
    const u = alt ? (cx + cy) * 0.707 : (cx - cy) * 0.707, v = alt ? (cx - cy) * 0.707 : (cx + cy) * 0.707;
    const lug = Math.exp(-((u / 9) ** 2) - ((v / 2.2) ** 2)), plate = (x % 256) < 2 || (y % 256) < 2 ? 1 : 0;
    const rust = fbm(x / 32, y / 32, 71, 16, 5), flake = fbm(x / 8, y / 8, 72, 64, 3);
    const cov = smooth((rust - 0.25) * 2.4), deep = smooth((flake - 0.55) * 4) * cov, wear = lug * 0.4 * (1 - cov * 0.55);
    let r = lerp(84, 132, cov), g = lerp(84, 64, cov), b = lerp(86, 30, cov);
    r = lerp(r, 56, deep); g = lerp(g, 27, deep); b = lerp(b, 14, deep);
    r = lerp(r, 118, wear); g = lerp(g, 112, wear); b = lerp(b, 104, wear);
    const k = 0.8 - plate * 0.35;
    return [r * k, g * k, b * k, 0.35 + lug * 0.5 - plate * 0.3 - deep * 0.15];
  });
  TX.rustPlate = tex(p.color); TX.rustPlateN = tex(normalMap(p.height, 3), false);
  p = pixels(256, (x, y) => { const bar = (x % 32) < 6 || (y % 32) < 6 ? 1 : 0, n = fbm(x / 20, y / 20, 63, 12.8); const k = bar ? 0.75 + n * 0.2 : 0.18; return [80 * k * 1.3, 72 * k * 1.2, 60 * k, bar * 0.9]; });
  TX.grate = tex(p.color); TX.grateN = tex(normalMap(p.height, 4), false);
  // Level 3: white tiles
  p = pixels(512, (x, y) => {
    const tx = x % 64, ty = y % 64, grout = tx < 3 || ty < 3 ? 1 : 0, tile = ihash(Math.floor(x / 64), Math.floor(y / 64), 71), n = fbm(x / 64, y / 64, 72, 8) * 0.05;
    const k = grout ? 0.78 : 0.95 + tile * 0.04 + n;
    return [236 * k, 242 * k, 244 * k, grout ? 0.2 : 0.8];
  });
  TX.tile = tex(p.color); TX.tileN = tex(normalMap(p.height, 3), false);
  // Level 94: plasticine. Pastel clay siding with thumb smudges, lumpy grass, red shingles
  p = pixels(512, (x, y) => {
    const board = Math.floor(y / 64), by = y % 64, groove = by < 4 ? 1 : 0, n = fbm(x / 34, y / 34, 81, 15.06, 4), thumb = fbm(x / 9, y / 9, 82, 56.9, 2);
    const k = 0.9 + n * 0.14 + (thumb - 0.5) * 0.06 - groove * 0.22 + (ihash(board, 0, 83) - 0.5) * 0.05;
    return [246 * k, 226 * k, 196 * k, 0.6 - groove * 0.5 + n * 0.2 + thumb * 0.08];
  });
  TX.clay = tex(p.color); TX.clayN = tex(normalMap(p.height, 2.2), false);
  p = pixels(512, (x, y) => {
    const n = fbm(x / 40, y / 40, 84, 12.8, 4), tuft = fbm(x / 7, y / 7, 85, 73.1, 2), dot = ihash(x >> 3, y >> 3, 86) > 0.992 ? 1 : 0;
    const k = 0.82 + n * 0.3 + (tuft - 0.5) * 0.22;
    return dot ? [250, 238, 120, 0.9] : [92 * k, 168 * k, 70 * k, n * 0.6 + tuft * 0.4];
  });
  TX.grass = tex(p.color); TX.grassN = tex(normalMap(p.height, 2.6), false);
  p = pixels(256, (x, y) => {
    const row = Math.floor(y / 32), off = row % 2 ? 16 : 0, sx = (x + off) % 32, sy = y % 32, edge = sy > 26 ? 1 : 0, gap = sx < 2 ? 1 : 0, n = fbm(x / 20, y / 20, 87, 12.8, 3);
    const k = 0.85 + n * 0.2 - edge * 0.3 - gap * 0.25 + (ihash(Math.floor((x + off) / 32), row, 88) - 0.5) * 0.1;
    return [196 * k, 70 * k, 58 * k, 0.6 - edge * 0.5 - gap * 0.4];
  });
  TX.roof = tex(p.color); TX.roofN = tex(normalMap(p.height, 3), false);
  { const c = cnv(128, 128), g = c.getContext('2d');
    g.fillStyle = '#5a3b22'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#fff'; g.fillRect(10, 10, 108, 108);
    g.fillStyle = '#5a3b22'; g.fillRect(60, 10, 8, 108); g.fillRect(10, 60, 108, 8);
    g.fillStyle = 'rgba(214,72,82,.85)'; g.beginPath(); g.moveTo(10, 10); g.quadraticCurveTo(30, 60, 14, 118); g.lineTo(10, 118); g.fill(); g.beginPath(); g.moveTo(118, 10); g.quadraticCurveTo(98, 60, 114, 118); g.lineTo(118, 118); g.fill();
    TX.window = tex(c); }
  // water ripples
  p = pixels(256, (x, y) => { const n = fbm(x / 24, y / 24, 81, 10.67, 4); return [n * 255, n * 255, n * 255, n]; });
  TX.waterN = tex(normalMap(p.height, 5), false);
  // the Underlot's paint: hazard stripes for the pillar bases, stencilled bay numbers, worn floor lines (yellow above, white below)
  { const c = cnv(256, 64), g = c.getContext('2d'), im = g.createImageData(256, 64);
    for (let y = 0; y < 64; y++) for (let x = 0; x < 256; x++) {
      const st = ((x + y) % 64) < 32, wear = fbm(x / 40, y / 22, 811, 7, 4), chip = ihash(x >> 1, y >> 1, 812) < 0.04 + Math.max(0, 0.3 - y / 64) * 0.5;
      const dirt = 0.7 + 0.3 * fbm(x / 13, y / 13, 813, 20, 3), k = (y * 256 + x) * 4;
      let col = st ? [214, 166, 18] : [26, 25, 23]; if (chip || wear < 0.32) col = [118, 116, 110];
      im.data[k] = col[0] * dirt; im.data[k + 1] = col[1] * dirt; im.data[k + 2] = col[2] * dirt; im.data[k + 3] = 255;
    }
    g.putImageData(im, 0, 0); TX.hazard = tex(c); }
  { const c = cnv(512, 512), g = c.getContext('2d'); g.fillStyle = 'rgba(0,0,0,0)'; g.fillRect(0, 0, 512, 512);
    g.font = '700 64px "Arial Narrow", "Helvetica Neue", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const rows = 'ABCDEFGH';
    for (let k = 0; k < 16; k++) { const x = (k % 4) * 128 + 64, y = Math.floor(k / 4) * 128 + 64; g.fillStyle = 'rgba(236,232,220,0.9)'; g.fillText(rows[k % 8] + '-' + String(3 + k * 7 % 40).padStart(2, '0'), x, y); }
    const d = g.getImageData(0, 0, 512, 512); // stencil bridges and paint wear
    for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) { const k = (y * 512 + x) * 4; const w = fbm(x / 30, y / 18, 821, 17, 3); if ((x % 128) % 37 < 3 && (y % 128) > 50 && (y % 128) < 78) d.data[k + 3] = 0; d.data[k + 3] *= clamp((w - 0.28) * 3, 0, 1); }
    g.putImageData(d, 0, 0); TX.stencil = tex(c); }
  { const c = cnv(256, 128), g = c.getContext('2d'), im = g.createImageData(256, 128);
    for (let y = 0; y < 128; y++) for (let x = 0; x < 256; x++) {
      const k = (y * 256 + x) * 4, w = fbm(x / 34, y / 9, 831, 8, 4), tyre = vnoise(x / 6, y / 50, 832, 43);
      const a = clamp((w - 0.3) * 3.2, 0, 1) * (0.55 + 0.45 * tyre) * (ihash(x, y, 833) < 0.08 ? 0.3 : 1);
      const col = y < 64 ? [205, 160, 30] : [214, 214, 206];
      im.data[k] = col[0]; im.data[k + 1] = col[1]; im.data[k + 2] = col[2]; im.data[k + 3] = 255 * a;
    }
    g.putImageData(im, 0, 0); TX.lane = tex(c); }
  { // dust fanned out from a broken wall: dense at the break (v = 0), thinning and breaking up away from it
    const c = cnv(256, 256), g = c.getContext('2d'), im = g.createImageData(256, 256);
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      const u = x / 255, v = y / 255, k = (y * 256 + x) * 4, edge = Math.min(u, 1 - u) * 2, n1 = fbm(x / 22, y / 22, 851, 12, 4), grit = ihash(x, y, 852);
      const a = Math.max(0, (1 - v) ** 1.6 * Math.min(1, edge * 2.2) * (0.35 + 0.9 * n1) + (grit > 0.985 ? 0.5 : 0) * (1 - v));
      im.data[k] = 226; im.data[k + 1] = 220; im.data[k + 2] = 206; im.data[k + 3] = 255 * Math.min(0.85, a);
    }
    g.putImageData(im, 0, 0); TX.dust = tex(c); }
  // light panel: a prismatic acrylic lens with three fluorescent tubes behind it. The tubes show as soft bright bands, the lens's
  // pyramids as a fine sparkle, and the end caps and the reflector between the tubes are dimmer. One tube end has gone grey.
  { const W = 256, H = 128, c = cnv(W, H), g = c.getContext('2d'), im = g.createImageData(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const v = y / H, u = x / W; let tube = 0;
      for (const tv of [0.22, 0.5, 0.78]) tube += Math.exp(-((v - tv) ** 2) / 0.0045);
      const ends = Math.min(1, Math.min(u, 1 - u) / 0.05), aged = 1 - 0.28 * Math.exp(-((u - 0.06) ** 2) / 0.002) * Math.exp(-((v - 0.78) ** 2) / 0.006);
      const prism = 0.94 + 0.06 * ((x + y) % 4 < 2 ? 1 : 0) * ((x - y + 256) % 4 < 2 ? 1 : 0);
      const l = (0.74 + 0.26 * Math.min(1, tube)) * (0.82 + 0.18 * ends) * aged * prism, k = (y * W + x) * 4;
      im.data[k] = 255 * l; im.data[k + 1] = 252 * l; im.data[k + 2] = 238 * l; im.data[k + 3] = 255;
    }
    g.putImageData(im, 0, 0); TX.panel = tex(c); }
  // a sketched arrow: each line gone over a few times with a thin marker, never quite on top of itself, and hatching in the head
  { const c = cnv(512, 160), g = c.getContext('2d'); g.lineCap = 'round'; g.lineJoin = 'round';
    let sd = 7; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647); // fixed seed: every arrow is the same sketch
    const ink = (a) => `rgba(130,24,18,${a})`;
    // one pass: a slightly bowed line whose ends overshoot or fall short a little, like a quick hand
    const pass = (x0, y0, x1, y1, w, a) => {
      const j = () => (rnd() - 0.5) * 7, ox = (x1 - x0), oy = (y1 - y0), L = Math.hypot(ox, oy) || 1, s0 = (rnd() - 0.4) * 14 / L, s1 = 1 + (rnd() - 0.4) * 16 / L;
      const ax = x0 + ox * s0 + j(), ay = y0 + oy * s0 + j(), bx = x0 + ox * s1 + j(), by = y0 + oy * s1 + j(), bow = (rnd() - 0.5) * 10;
      g.strokeStyle = ink(a); g.lineWidth = w; g.beginPath(); g.moveTo(ax, ay);
      g.quadraticCurveTo((ax + bx) / 2 - oy / L * bow, (ay + by) / 2 + ox / L * bow, bx, by); g.stroke();
    };
    const line = (x0, y0, x1, y1, n = 4) => { for (let k = 0; k < n; k++) pass(x0, y0, x1, y1, k === 0 ? 4.5 : 2 + rnd() * 2, k === 0 ? 0.85 : 0.4 + rnd() * 0.35); };
    const TIPX = 478, MY = 80, BX = 330, BH = 62;
    line(36, MY + 3, TIPX - 6, MY, 5);                 // the shaft
    line(TIPX, MY, BX, MY - BH); line(TIPX, MY, BX, MY + BH); // the two barbs
    line(BX, MY - BH, BX + 22, MY - 4, 2); line(BX, MY + BH, BX + 22, MY + 4, 2); // the inner edges, lighter
    for (let k = 0; k < 11; k++) { // hatching across the head, short diagonal ticks
      const f = 0.12 + k * 0.075, x = BX + (TIPX - BX) * f, hh = BH * (1 - f) * 0.85;
      pass(x - 10, MY - hh, x + 10, MY + hh, 1.6, 0.45);
    }
    for (let k = 0; k < 7; k++) { const x = 60 + k * 36 + rnd() * 10; pass(x, MY + 14, x + 16, MY - 12, 1.2, 0.22); } // a few loose ticks along the shaft
    TX.arrow = tex(c); }
  // ---- the new levels' surfaces
  { // Level Fun: party wallpaper (pastel stripes, little balloons and confetti), and a dark carpet full of confetti
    const P = [[255, 154, 196], [140, 206, 255], [255, 226, 120], [150, 232, 190], [205, 165, 255]];
    let p = pixels(512, (x, y) => {
      const st = Math.floor(x / 32) % 4, n = fbm(x / 80, y / 80, 41, 6.4), k = 0.9 + n * 0.12 + (ihash(x, y, 43) - 0.5) * 0.05;
      let c = st === 0 ? P[(Math.floor(x / 128)) % 5] : [252, 240, 226];
      const bx = (x % 128) - 80, by = (y % 128) - 60 - ((x >> 7) & 1) * 40, br = Math.hypot(bx / 13, by / 16);
      if (br < 1) c = P[(ihash(x >> 7, y >> 7, 44) * 5) | 0].map((v) => v * (0.85 + 0.15 * (1 - br)));
      if (Math.abs(bx + Math.sin(by * 0.2) * 1.5) < 0.8 && by > 15 && by < 44) c = [120, 110, 120];
      if (ihash(x >> 2, y >> 2, 45) > 0.985) c = P[(ihash(x >> 2, y >> 2, 46) * 5) | 0];
      return [c[0] * k, c[1] * k, c[2] * k, 0.45 + (st === 0 ? 0.08 : 0) + n * 0.1 + (br < 1 ? 0.2 : 0)];
    });
    stains(p.color, 5, 'rgba(120,70,60,A)', 0.03, 0.12, 47, 0.3);
    TX.partyWall = tex(p.color); TX.partyWallN = tex(normalMap(p.height, 1.4), false);
    p = pixels(512, (x, y) => {
      const fiber = ihash(x, y, 48), n = fbm(x / 40, y / 40, 49, 12.8), k = 0.55 + fiber * 0.3 + n * 0.2;
      let c = [74 * k, 40 * k, 92 * k];
      if (ihash(x >> 1, y >> 1, 50) > 0.982) { const q = P[(ihash(x >> 1, y >> 1, 51) * 5) | 0]; c = [q[0] * 0.9, q[1] * 0.9, q[2] * 0.9]; }
      return [c[0], c[1], c[2], fiber * 0.6 + n * 0.4];
    });
    TX.partyCarpet = tex(p.color); TX.partyCarpetN = tex(normalMap(p.height, 3), false);
  }
  { // Level !: painted hospital block walls (pale green over a darker band) and speckled linoleum
    let p = pixels(512, (x, y) => {
      const row = Math.floor(y / 32), bx = (x + (row & 1) * 64) % 128, mortar = (y % 32) < 2 || bx < 2 ? 1 : 0;
      const low = y > 384, n = fbm(x / 70, y / 70, 52, 7.3), k = 0.92 + n * 0.1 + (ihash(x, y, 53) - 0.5) * 0.04 - mortar * 0.1;
      const c = low ? [118, 150, 132] : y > 376 ? [70, 76, 74] : [208, 222, 210];
      return [c[0] * k, c[1] * k, c[2] * k, 0.55 - mortar * 0.3 + n * 0.08];
    });
    stains(p.color, 9, 'rgba(90,60,40,A)', 0.02, 0.09, 54, 0.6);
    TX.hospital = tex(p.color); TX.hospitalN = tex(normalMap(p.height, 1.6), false);
    p = pixels(512, (x, y) => {
      const tx = Math.floor(x / 128), ty = Math.floor(y / 128), seam = x % 128 < 2 || y % 128 < 2 ? 1 : 0, alt = (tx + ty) & 1;
      const sp = ihash(x, y, 55), k = 0.92 + (sp > 0.92 ? -0.25 : 0) + (sp < 0.04 ? 0.1 : 0) + fbm(x / 60, y / 60, 56, 8.5) * 0.08 - seam * 0.35;
      const c = alt ? [214, 208, 192] : [176, 182, 178];
      return [c[0] * k, c[1] * k, c[2] * k, 0.6 - seam * 0.5];
    });
    TX.hospitalFloor = tex(p.color); TX.hospitalFloorN = tex(normalMap(p.height, 1.2), false);
  }
  { // Level 4: scuffed office drywall and blue-grey carpet tiles laid in alternating directions
    let p = pixels(512, (x, y) => {
      const n = fbm(x / 90, y / 90, 57, 5.7), fine = ihash(x, y, 58), k = 0.9 + n * 0.12 + (fine - 0.5) * 0.035;
      const rail = y > 300 && y < 312 ? 1 : 0, low = y >= 312;
      const c = rail ? [128, 124, 114] : low ? [168, 166, 156] : [204, 200, 186];
      return [c[0] * k, c[1] * k, c[2] * k, 0.5 + n * 0.12 + rail * 0.25];
    });
    stains(p.color, 7, 'rgba(110,96,70,A)', 0.02, 0.1, 59, 0.5);
    TX.officeWall = tex(p.color); TX.officeWallN = tex(normalMap(p.height, 1.2), false);
    p = pixels(512, (x, y) => {
      const tx = Math.floor(x / 128), ty = Math.floor(y / 128), seam = x % 128 < 1 || y % 128 < 1 ? 1 : 0, alt = (tx + ty) & 1;
      const rib = Math.sin((alt ? x : y) * 1.6) * 0.5 + 0.5, fiber = ihash(x, y, 60), n = fbm(x / 50, y / 50, 61, 10.2);
      const k = 0.62 + rib * 0.12 + fiber * 0.2 + n * 0.16 - seam * 0.2 + (ihash(tx, ty, 62) - 0.5) * 0.06;
      return [92 * k, 102 * k, 116 * k, rib * 0.4 + fiber * 0.35 + n * 0.25];
    });
    stains(p.color, 6, 'rgba(60,50,40,A)', 0.03, 0.12, 63, 0);
    TX.officeCarpet = tex(p.color); TX.officeCarpetN = tex(normalMap(p.height, 2.6), false);
  }
  { // Level 0.1: moss from the overgrown-rooms pack
    const ld = new THREE.TextureLoader(), wrap = (t, srgb) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
    TX.moss = wrap(ld.load('textures/moss.jpg'), true); TX.mossN = wrap(ld.load('textures/moss_n.jpg'), false);
    TX.plants = wrap(ld.load('textures/plants.webp'), true); TX.bush = wrap(ld.load('textures/bush.webp'), true);
  }
  // wall writing: how to get out of each level, plus a few scrawls
  WORDS = {
    0: ['FOLLOW THE RED ARROWS', 'ARROWS -> LEVEL 1', 'THE EXIT FLICKERS', 'WALK INTO THE STATIC', 'LOOK FOR "OUT"', 'PICK ONE WAY. STAY ON IT'],
    1: ['FIND THE GREEN SIGN', 'BLACK DOOR = WAY DOWN', 'FOLLOW THE ARROWS'],
    2: ['CLIMB THE LIT LADDER', 'THE WAY OUT IS UP', 'ARROWS -> LADDER'],
    3: ['SWIM FOR THE LIGHT', 'THE WHITE DOORWAY'],
    4: ['GO TO THE CASTLE', 'INSIDE BEFORE DARK', 'THE HOUSES ARE SAFE', 'SMILE FOR THE CAMERA', 'IT MOVES WHEN YOU BLINK'],
    5: ['THE LIGHTS GO OUT', 'KEEP MOVING IN THE DARK', 'THE IVY HIDES THE ARROWS', 'FOLLOW THE ARROWS', 'IT GROWS BACK'],
    6: ['=)', 'JOIN THE PARTY =)', "DON'T FORGET TO SMILE", 'HAPPY BIRTHDAY =)', 'THE EXIT IS NOT FUN', 'STAY FOR CAKE'],
    7: ['RUN FOR YOUR LIFE', 'RUN', "DON'T STOP", "DON'T LOOK BACK", 'KEEP RUNNING', 'IT IS RIGHT BEHIND YOU'],
    8: ['CLOCK OUT', 'THE COOLERS STILL WORK', 'MEETING IN ROOM 4B', 'EXIT -> STAIRWELL', 'NOBODY CAME BACK FROM LUNCH', 'FOLLOW THE ARROWS'],
    9: ["DON'T SMILE BACK", 'LIGHT OFF WHEN THEY GRIN', 'FOLLOW THE GLOW', 'THE DOOR IS LIT', 'NIGHTSHOT', 'THEY LOVE THE LIGHT'],
    f: ['KEEP WALKING', "DON'T STOP", 'IT HEARS THE LIGHTS', 'NOT ALONE', 'how long has it been'],
  };
  const GROUPS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 'f'], inkOf = {};
  { let n = 0; for (const k of GROUPS) { for (let q = 0; q < WORDS[k].length; q++) inkOf[n + q] = k; WORDS[k] = { from: n, len: WORDS[k].length, list: WORDS[k] }; n += WORDS[k].length; } }
  const PARTY_INK = ['rgba(220,40,120,0.95)', 'rgba(30,120,220,0.95)', 'rgba(230,150,0,0.95)', 'rgba(30,160,90,0.95)', 'rgba(140,60,210,0.95)'];
  TX.words = [].concat(...GROUPS.map((k) => WORDS[k].list)).map((w, wi) => {
    const grp = inkOf[wi], ink = grp === 9 ? 'rgba(236,232,214,0.93)' : grp === 7 ? 'rgba(150,8,8,0.96)' : grp === 6 ? PARTY_INK[wi % 5] : 'rgba(32,24,20,0.92)';
    const c = cnv(768, 160), g = c.getContext('2d'); let px = 88; g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
    do { g.font = `bold italic ${px}px "Segoe Print", "Comic Sans MS", cursive`; px -= 2; } while (g.measureText(w).width > 736 && px > 22);
    g.save(); g.translate(384, 80); g.rotate(-0.035); g.fillText(w, 0, 0); g.restore(); return tex(c);
  });
  { const c = cnv(256, 128), g = c.getContext('2d'); g.fillStyle = 'rgba(165,25,18,0.92)'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold italic 78px "Segoe Print", "Comic Sans MS", cursive'; g.save(); g.translate(128, 46); g.rotate(-0.05); g.fillText('OUT', 0, 0); g.restore();
    g.lineWidth = 11; g.lineCap = 'round'; g.strokeStyle = 'rgba(165,25,18,0.92)'; g.fillStyle = 'rgba(165,25,18,0.92)';
    g.beginPath(); g.moveTo(128, 78); g.lineTo(128, 104); g.stroke();
    g.beginPath(); g.moveTo(128, 122); g.lineTo(104, 92); g.lineTo(152, 92); g.closePath(); g.fill(); TX.exitTag = tex(c); }
  // note paper
  { const c = cnv(128, 160), g = c.getContext('2d'); g.fillStyle = '#efe8d2'; g.fillRect(0, 0, 128, 160); g.strokeStyle = 'rgba(80,90,140,0.35)'; for (let y = 24; y < 160; y += 12) { g.beginPath(); g.moveTo(8, y); g.lineTo(120, y); g.stroke(); } g.strokeStyle = 'rgba(30,30,40,0.7)'; g.lineWidth = 1.5; for (let y = 22; y < 150; y += 12) { g.beginPath(); g.moveTo(12, y); for (let x = 12; x < 112; x += 6) g.lineTo(x, y + Math.sin(x * 0.7 + y) * 2); g.stroke(); } TX.note = tex(c); }
  // glitch static
  { const c = cnv(128, 128), g = c.getContext('2d'), id = g.createImageData(128, 128); for (let i = 0; i < id.data.length; i += 4) { const v = Math.random() * 255; id.data[i] = v * 0.9; id.data[i + 1] = v; id.data[i + 2] = v * 0.8; id.data[i + 3] = 255; } g.putImageData(id, 0, 0); TX.static = tex(c); }
}

/* ================= levels ================= */
const NOTES = [
  'Day... I stopped counting. The lights never turn off. I walked four thousand steps in one direction and the hum never changed pitch. Someone painted red arrows on the walls. I\'m going to trust them.',
  'The bottles of almond water are the only thing here that tastes real. Drink one when your thoughts start to slide. You\'ll know what I mean when it happens.',
  'There is something tall that walks where the lights flicker. The people who filmed it call it Bacteria. Others call it the Howler. It doesn\'t run unless it sees you. Break its line of sight. Never stare at it for long. The rooms that won\'t stay solid lead down.',
  'Below the yellow there\'s a garage with no cars, and puddles that never dry. Something tall sits down here in the dark and listens, sandy-skinned, with one pale eye. A Skin-Stealer. It doesn\'t care about your light, only your noise. I found batteries in the old crates. Save your light for when you really need it.',
  'Look for the green sign. I\'ve seen it twice. Both times I was too scared to walk through.',
  'The pipes knock when it\'s close. It\'s a Faceling: a person in a hooded coat, except there is no face inside the hood. It only moves when you look away. Some say turn your light off and stay still. Some say run. I still don\'t know which is right.',
  'Every level, the way out is UP or THROUGH. There\'s a ladder somewhere in this maze. Follow the old arrows, they haven\'t lied yet.',
  'The pools here are warm and shallow, except one. There is a hall where the water has no bottom and the ceiling is lost in the light. Stay on the walkways. Nothing lives here, which is somehow worse. If you fall in, swim for the edge fast: the deep water pulls you under. The door home is in the light on the far side.',,
  'The yellow rooms go soft here. Moss on the floor, ivy over the wallpaper, bulbs instead of tubes. Every so often every light dies at once. Don\'t stop walking when it happens. The arrows are under the leaves.',
  'Someone is throwing a party and everyone is invited. Balloons, streamers, a music box playing somewhere. If you see a yellow face smiling at you, it is not a guest. It is a Partygoer. Do not let it give you the balloon.',
  'It is a hospital hallway and it does not end for a long time. The lights went red and something came through the door behind me. Do not stop. Do not look back. Drink every can you pass, they keep your legs going.',
  'Everyone left in the middle of a workday. Coffee still in the mugs, monitors still on. The water coolers pour almond water if you stand at them. Nothing hunts here. This is the safest place I have found. Rest, drink, then keep going.',
  'No lights on this level. None. My torch died the moment I came through, and the camera\'s lamp with it. Nothing lives down here, I think, but you hear things anyway. Feel along the walls. Somewhere there is a door that smells of the sea. Walk toward the waves.'
];
// The things that hunt you, under the names the Backrooms archives give them (Wikidot entity numbers where there is one).
// Level 0's Bacteria is Kane Pixels' creature; Level 1's is the Skin-Stealer; Level 2's hooded one is a Faceling (no face);
// Level 4, Level 6 and the Poolrooms have none, as the archive says; Level 94's giant spider is one of the Animations, which take many shapes.
const ENTITIES = {
  bacteria: { name: 'Bacteria', tag: 'Level 0  ·  also called the Howler', line: 'Tall, thin and black. It walks where the lights flicker, and only runs once it has seen you.' },
  skinstealer: { name: 'Skin-Stealer', tag: 'Entity 10', line: 'Tall and sandy-skinned, with one pale staring eye. It sits in the dark of Level 1 and listens for you, and wears the skin of the people it catches.' },
  hound: { name: 'Hound', tag: 'Entity 8', line: 'Long black hair over a human face, running on all fours. Stare straight at it and it loses its nerve, but not for long.' },
  faceling: { name: 'Faceling', tag: 'Entity 9', line: 'A person in a long hooded coat, until you see there is no face inside the hood. It only moves while you are not looking.' },
  deathmoth: { name: 'Deathmoth', tag: 'Entity 4', line: 'The small males gather round Level 2\'s lamps. Harmless, but they come to any light, yours included.' },
  smiler: { name: 'Smiler', tag: 'Entity 3', line: 'A grin and two eyes in the dark. It comes for you the moment your light touches it.' },
  partygoer: { name: 'Partygoer', tag: 'Entity 67', line: 'Yellow skin and a carved smile. It wants you to join the party =)' },
  animation: { name: 'Animation', tag: 'Entity 32', line: 'Level 94\'s night shift. They take many shapes, and hunt anything that isn\'t animated.' },
  horde: { name: 'The Horde', tag: 'Level !', line: 'Everything in Level ! runs. Nobody who turned around to count them came back.' },
};
// which of them a death belongs to ('caught' is whatever this level's creature is)
function entityOfMesh(m) { const u = m && m.userData; if (!u) return null; return u.party ? 'partygoer' : u.spider ? 'animation' : u.hound ? 'hound' : u.skin ? 'skinstealer' : u.kind === 'hood' ? 'faceling' : u.kind === 'sitter' ? null : 'bacteria'; }
function entityOf(reason) {
  if (reason === 'caught') return entityOfMesh((DEATH && state === 'dying' && DEATH.m) || creatureMesh);
  return { smiler: 'smiler', animation: 'animation', horde: 'horde' }[reason] || null;
}
let metCard = null; // the first time something hunts you, its name comes up on the tape like a caption
function meet(id, quiet = false) {
  if (!id || !ENTITIES[id] || online()) return;
  if (!Array.isArray(save.met)) save.met = [];
  if (save.met.includes(id)) return;
  save.met.push(id); if (!quiet) metCard = { id, t0: 0 }; persist(false);
}
const LEVELS = [
  { name: 'LEVEL 0', sub: 'The Lobby', cs: 3.6, wh: 2.85, fog: 0xcdbd78, fogD: 0.017, hemi: [0xfff4cf, 0x8a7a45, 1.1], amb: 0.38, light: 0xfff1c8, lightI: 3.6, lightD: 10,
    bake: { amb: 0.05, I: 3.05, r0: 1.63, R: 8.65, col: [1, 0.904, 0.68] }, darkT: 0.63, wall: 'wallpaper', floor: 'carpet', ceil: 'ceiling', trim: 0x6b5330, exitDist: 20, spawn: 55, speed: 3.7, notes: [0, 1, 2], surface: 'carpet', hum: 1, water: 0.012, battery: 0.004, dark: false },
  { name: 'LEVEL 1', sub: 'Habitable Zone', cs: 5, wh: 4.2, fog: 0x2a2f35, fogD: 0.026, hemi: [0xb0c0d0, 0x3a3f46, 0.85], amb: 0.24, light: 0xdfe8ff, lightI: 10, lightD: 22,
    bake: { amb: 0.008, I: 2.4, r0: 2.6, R: 15, col: [0.93, 0.96, 1] }, darkT: 0.58, wall: 'concrete', floor: 'floorConcrete', ceil: 'concrete', trim: 0x3a3c40, exitDist: 15, spawn: 40, speed: 4.1, notes: [3, 4], surface: 'concrete', hum: 0.6, water: 0.01, battery: 0.016, dark: false },
  // Level 2: long, dim maintenance tunnels of rusted steel, pipes running along the ceiling (overhead: how far the
  // lowest of them hangs below it), hot orange lamps
  { name: 'LEVEL 2', sub: 'Pipe Dreams', cs: 2.5, wh: 2.7, overhead: 0.3, fog: 0x4a3322, fogD: 0.042, hemi: [0xb07a55, 0x4a321e, 1.15], amb: 0.32, light: 0xff9a4a, lightI: 3.8, lightD: 14,
    bake: { amb: 0.004, I: 1.8, r0: 1.5, R: 9, col: [1, 0.62, 0.32] }, darkT: 0.54, wall: 'rust', floor: 'rustPlate', ceil: 'rustCeil', trim: 0x2a1c12, exitDist: 22, spawn: 28, speed: 4.3, notes: [5, 6], surface: 'metal', hum: 0.25, water: 0.012, battery: 0.02, dark: true },
  { name: 'LEVEL 37', sub: 'The Poolrooms', cs: 4, wh: 3.4, fog: 0xd8f0f4, fogD: 0.022, hemi: [0xe8fbff, 0xa8dce6, 0.7], amb: 0.18, light: 0xf2fbff, lightI: 1.5, lightD: 10,
    bake: { amb: 0.02, I: 0.40, r0: 3, R: 9, col: [1, 0.98, 0.88] }, darkT: 0.8, wall: 'tile', floor: 'tile', ceil: 'tile', trim: 0xd0dde0, exitDist: 16, spawn: 1e9, speed: 0, notes: [7], surface: 'tile', hum: 0, water: 0, battery: 0, dark: false },
  // Level 94: outdoors. Grass hills and a little clay town under a blue sky, a castle floating over the way out.
  // Everything looks hand-made and moves on twos, like stop motion. Safe by day; after sunset an Animation comes out.
  { name: 'LEVEL 94', sub: 'Motion', cs: 6, wh: 3.0, fog: 0xcfe6ff, fogD: 0.0062, hemi: [0xdff0ff, 0x6f9a52, 18], amb: 0.5, light: 0xfff4d6, lightI: 0, lightD: 10,
    bake: { amb: 0.42, I: 0, r0: 1, R: 1, col: [1, 0.97, 0.92] }, darkT: 9, wall: 'clay', floor: 'grass', ceil: 'clay', trim: 0x8a5a36, exitDist: 15, spawn: 1e9, hint: 'One of the houses on the hills leads out: its door stands open on light. After dark, hide indoors.', speed: 4.6, notes: [], surface: 'grass', hum: 0, water: 0.012, battery: 0.008, dark: false, outdoor: true },
  // Level 0.1: the yellow rooms gone to seed. Moss underfoot, grass and ivy up the walls, warm bulbs instead of tubes, and now and then every light dies at once
  { name: 'LEVEL 0.1', sub: 'Overgrowth', base: 0, cs: 3.6, wh: 2.85, fog: 0xa9b06a, fogD: 0.028, hemi: [0xfff0c8, 0x6a7a3a, 1.05], amb: 0.34, light: 0xffc98a, lightI: 3.8, lightD: 11,
    bake: { amb: 0.07, I: 3.3, r0: 1.4, R: 8.8, col: [1, 0.84, 0.58] }, darkT: 0.62, wall: 'wallpaper', floor: 'moss', ceil: 'ceiling', trim: 0x5a4a28, exitDist: 20, spawn: 60, speed: 3.7, notes: [8], surface: 'grass', hum: 0.55, water: 0.016, battery: 0.014, soda: 0.008, ration: 0.002, dark: false, words: 5, grade: 5, hint: 'The lights go out. Keep moving.' },
  // Level Fun =): party rooms. Streamers, balloons, confetti in the carpet, a music box somewhere, and a Partygoer who wants you to join in
  { name: 'LEVEL FUN', sub: 'Fun =)', base: 0, cs: 3.8, wh: 3.0, fog: 0xd9a9c2, fogD: 0.024, hemi: [0xfff0f6, 0x8a5070, 1.1], amb: 0.38, light: 0xfff2ea, lightI: 3.6, lightD: 10,
    bake: { amb: 0.06, I: 3.1, r0: 1.6, R: 8.8, col: [1, 0.93, 0.96] }, darkT: 0.66, wall: 'partyWall', floor: 'partyCarpet', ceil: 'ceiling', trim: 0x7a3a5a, exitDist: 20, spawn: 22, speed: 3.95, notes: [9], surface: 'carpet', hum: 0.7, water: 0.012, battery: 0.012, soda: 0.016, ration: 0.002, dark: false, words: 6, grade: 6, hint: "Don't join the party." },
  // Level ! (Run For Your Life!): one endless hospital hallway under red lights, and something right behind you. Sodas keep you running
  { name: 'LEVEL !', sub: 'Run For Your Life!', base: 0, cs: 3.4, wh: 3.0, fog: 0x4a0a08, fogD: 0.03, hemi: [0xff8a7a, 0x3a0a08, 0.9], amb: 0.3, light: 0xff3a24, lightI: 4.2, lightD: 11,
    bake: { amb: 0.05, I: 3.2, r0: 1.5, R: 8.5, col: [1, 0.22, 0.16] }, darkT: 9, wall: 'hospital', floor: 'hospitalFloor', ceil: 'ceiling', trim: 0x8a8f8a, exitDist: 56, spawn: 1e9, speed: 4.25, notes: [10], surface: 'concrete', hum: 0.4, water: 0, battery: 0, soda: 0, ration: 0, dark: false, words: 7, grade: 7, run: true, hint: "RUN. Jump, slide (crouch at a sprint), weave. Grab what you can." },
  // Level 4: the Abandoned Office. Cubicles under dead fluorescent panels, monitors still on, water coolers that pour almond water
  { name: 'LEVEL 4', sub: 'Abandoned Office', base: 0, office: true, cs: 3.8, wh: 2.9, fog: 0xb7bdb0, fogD: 0.025, hemi: [0xf2f6ff, 0x6c7064, 1.05], amb: 0.34, light: 0xf2f6ff, lightI: 3.4, lightD: 10,
    bake: { amb: 0.05, I: 2.95, r0: 1.6, R: 8.6, col: [0.94, 0.97, 1] }, darkT: 0.6, wall: 'officeWall', floor: 'officeCarpet', ceil: 'ceiling', trim: 0x4a4c50, exitDist: 20, spawn: 1e9, speed: 3.8, notes: [11], surface: 'carpet', hum: 0.85, water: 0.008, battery: 0.008, soda: 0.01, ration: 0.002, dark: false, words: 8, grade: 8, smilers: 0, hint: 'The safest place in the Backrooms. Find the elevator. The coolers pour almond water.' },
  // Level 6: Lights Out. Nothing is lit but the way out. Smilers live in the dark: never put your light on a grin
  { name: 'LEVEL 6', sub: 'Lights Out', base: 0, lightsOut: true, cs: 2.6, wh: 2.85, fog: 0x0a0907, fogD: 0.05, hemi: [0x40382a, 0x0a0806, 0.6], amb: 0.05, light: 0xfff1c8, lightI: 3.6, lightD: 10,
    bake: { amb: 0.004, I: 3.05, r0: 1.63, R: 8.65, col: [1, 0.904, 0.68] }, darkT: -9, wall: 'wallpaper', floor: 'carpet', ceil: 'ceiling', trim: 0x3a2e1c, exitDist: 16, spawn: 1e9, speed: 3.7, notes: [12], surface: 'carpet', hum: 0, water: 0.016, battery: 0.03, soda: 0.006, ration: 0.002, dark: true, words: 9, grade: 9, smilers: 0, darkDrain: 0.3, hint: 'No light works here. Follow the sound of the sea to a door.' },
];
// the order you play them in: 0, 0.1, 1, 2, 3 (the Poolrooms), 4 (the Office), 6 (Lights Out), Fun, Run, and 94
const ORDER = [0, 5, 1, 2, 3, 8, 9, 6, 7, 4];
const nextOf = (id) => { const k = ORDER.indexOf(id); return k >= 0 && k < ORDER.length - 1 ? ORDER[k + 1] : null; };
let LV = 0, LID = 0, L = LEVELS[0], seed = 1; // LID: which level this is; LV: whose rules it runs on (L.base)
const NET = { role: 'off', peers: [], host: null, myId: 0, nextId: 1, monsterId: -1, players: new Map(), sendT: 0, roundOver: false, monPick: 'rand', name: '' };
const online = () => NET.role !== 'off';
const iAmMonster = () => online() && NET.monsterId === NET.myId;
function chash(k, i, j) { return ihash(i * 7 + k * 101, j * 13 - k * 57, seed * 31 + LID * 977 + k); }
function cnoise(x, z, k) { return vnoise(x, z, seed * 17 + LID * 5 + k, 1e6); }
let exitCell = { i: 40, j: 0 };
const nearStart = (i, j) => Math.abs(i) <= 1 && Math.abs(j) <= 1;
const nearExit = (i, j) => Math.abs(i - exitCell.i) <= 1 && Math.abs(j - exitCell.j) <= 1;
// kind 0: wall on the east side of cell (i, j); kind 1: wall on the north side (+z)
const edgeCache = new Map();
function edge(kind, i, j) {
  const key = ((i + 40000) * 80000 + (j + 40000)) * 2 + kind;
  let v = edgeCache.get(key);
  if (v === undefined) { v = closetEdge(kind, i, j) ? true : edgeRaw(kind, i, j) && (LV === 4 || L.run || !forcedOpen(kind, i, j)); /* Level 94: open fields; houses keep all their walls */ edgeCache.set(key, v); }
  return v;
}
// No sealed rooms: the map is cut into BLK x BLK blocks. Inside each block, walls are knocked out (fewest possible, picked by hash)
// until every cell can reach every other; each block also keeps at least one doorway to its east and north neighbours.
// Connected blocks that all touch their neighbours make one connected map, however far you walk.
const BLK = 6, blockCache = new Map();
const fdiv = (a) => Math.floor(a / BLK);
function forcedOpen(kind, i, j) {
  const bi = fdiv(i), bj = fdiv(j); // the edge belongs to the block holding its west/south cell
  return blockOpens(bi, bj).has(((i - bi * BLK) * BLK + (j - bj * BLK)) * 2 + kind);
}
function blockOpens(bi, bj) {
  const key = (bi + 20000) * 40000 + (bj + 20000);
  let set = blockCache.get(key); if (set) return set;
  set = new Set();
  const i0 = bi * BLK, j0 = bj * BLK, id = (a, b) => a * BLK + b, par = Array.from({ length: BLK * BLK }, (_, k) => k);
  const find = (k) => { while (par[k] !== k) k = par[k] = par[par[k]]; return k; };
  const walls = [];
  for (let a = 0; a < BLK; a++) for (let b = 0; b < BLK; b++) {
    if (a < BLK - 1) { if (closetEdge(0, i0 + a, j0 + b)) { /* sealed: the closet stays its own room */ } else if (edgeRaw(0, i0 + a, j0 + b)) walls.push([chash(71, i0 + a, j0 + b), 0, a, b]); else par[find(id(a, b))] = find(id(a + 1, b)); }
    if (b < BLK - 1) { if (closetEdge(1, i0 + a, j0 + b)) { } else if (edgeRaw(1, i0 + a, j0 + b)) walls.push([chash(72, i0 + a, j0 + b), 1, a, b]); else par[find(id(a, b))] = find(id(a, b + 1)); }
  }
  walls.sort((x, y) => x[0] - y[0]);
  for (const [, kind, a, b] of walls) {
    const p = find(id(a, b)), q = find(kind === 0 ? id(a + 1, b) : id(a, b + 1));
    if (p !== q) { par[p] = q; set.add(id(a, b) * 2 + kind); }
  }
  // doorways to the next block east (kind 0 on the last column) and north (kind 1 on the last row)
  for (const kind of [0, 1]) {
    let anyOpen = false;
    for (let k = 0; k < BLK; k++) { const a = kind === 0 ? BLK - 1 : k, b = kind === 0 ? k : BLK - 1; if (!edgeRaw(kind, i0 + a, j0 + b)) { anyOpen = true; break; } }
    if (!anyOpen) { const k = Math.floor(chash(73 + kind, bi, bj) * BLK) % BLK; set.add(id(kind === 0 ? BLK - 1 : k, kind === 0 ? k : BLK - 1) * 2 + kind); }
  }
  blockCache.set(key, set); return set;
}
function edgeRaw(kind, i, j) {
  if (L.run) return RUNL.wall(kind, i, j); // Level !: solid everywhere except between consecutive cells of the route
  if (nearStart(i, j) && nearStart(kind === 0 ? i + 1 : i, kind === 1 ? j + 1 : j)) return false;
  if (nearExit(i, j) || nearExit(kind === 0 ? i + 1 : i, kind === 1 ? j + 1 : j)) return false;
  if (closetEdge(kind, i, j)) return true;
  { const ni = kind === 0 ? i + 1 : i, nj = kind === 1 ? j + 1 : j, A = inBig(i, j), Bb = inBig(ni, nj);
    if (A || Bb) { if (A && Bb && fdiv(i) === fdiv(ni) && fdiv(j) === fdiv(nj)) return false; return chash(90 + kind, i, j) < 0.7; } } // a hall: open inside, walled round with gaps
  if (LV === 0) return lobbyEdge(kind, i, j);
  if (LV === 1 && rackEdge(kind, i, j)) return true; // a row of warehouse racking stands along this line
  if (LV === 2 && boilerEdge(kind, i, j) !== null) return boilerEdge(kind, i, j);
  if (LV === 2 && zone2(i, j) === 1 && zone2(kind === 0 ? i + 1 : i, kind === 1 ? j + 1 : j) === 1) { // long tunnels with the odd junction
    if ((kind === 1) === tunAlongX(i, j)) return chash(76 + kind, i, j) > 0.14; return chash(78 + kind, i, j) < 0.03; }
  if (LV === 1) return chash(kind + 1, kind === 0 ? i : Math.floor(i / 4), kind === 0 ? Math.floor(j / 4) : j) < 0.09 || chash(kind + 7, i, j) < 0.05;
  if (LV === 4) return house(i, j) || house(kind === 0 ? i + 1 : i, kind === 1 ? j + 1 : j);
  if (LV === 2) { const north = chash(9, i, j) < 0.5, chosen = kind === 1 ? north : !north; return !(chosen || chash(11 + kind, i, j) < 0.32); }
  if (abyss(i, j) || abyss(kind === 0 ? i + 1 : i, kind === 1 ? j + 1 : j)) return false;
  return poolEdge(kind, i, j);
}
// ---- the yellow levels (0, 0.1, Fun, the office, Lights Out): three kinds of place by region. Long hallways (a room wide,
// with doorways off them), rooms (3x3 cells, 2x2 in the office, a doorway or two in each side), and the old random maze of
// part-walls between them. The office is all rooms ("no long hallways; doors lead into other offices"); Lights Out is all
// tight hallways. Doorways are real door-sized gaps in a wall, with a lintel over them.
const Z0MEMO = new Map();
function zone0(i, j) { // 1 hallways, 2 maze, 3 rooms
  if (L.office) return 3; if (L.lightsOut) return 1;
  const k = i * 65536 + j; let z = Z0MEMO.get(k); if (z !== undefined) return z;
  const n = cnoise(i * 0.05, j * 0.05, 27); z = n < 0.34 ? 1 : n > 0.64 ? 3 : 2; Z0MEMO.set(k, z); return z;
}
const hallAlongX = (i, j) => cnoise(i * 0.04 + 11, j * 0.04 + 23, 28) > 0.5;
const roomN = () => (L.office ? 2 : 3);
const roomGap = (kind, line, s) => chash(62 + kind, line, s) < (L.office ? 0.06 : 0.12); // two rooms knocked into one
function lobbyEdge(kind, i, j) {
  const ni = kind === 0 ? i + 1 : i, nj = kind === 1 ? j + 1 : j, a = zone0(i, j), b = zone0(ni, nj);
  if (a !== b) return chash(56 + kind, i, j) > 0.5;
  if (a === 2) { const d = 0.16 + 0.26 * smooth((cnoise(i * 0.09, j * 0.09, 1) - 0.3) * 2.5);
    return chash(kind + 1, kind === 0 ? i : Math.floor(i / 3), kind === 0 ? Math.floor(j / 3) : j) < d * 0.7 || chash(kind + 7, i, j) < d * 0.35; }
  if (a === 1) { if ((kind === 1) === hallAlongX(i, j)) return chash(58 + kind, i, j) > (L.lightsOut ? 0.12 : 0.16); return chash(60 + kind, i, j) < 0.04; }
  const R = roomN(); if (kind === 0 ? mod(i, R) !== R - 1 : mod(j, R) !== R - 1) return false;
  const s = kind === 0 ? Math.floor(j / R) : Math.floor(i / R), line = kind === 0 ? i : j, at = kind === 0 ? mod(j, R) : mod(i, R);
  if (roomGap(kind, line, s)) return false;
  const d1 = Math.floor(chash(64 + kind, line, s) * R), d2 = chash(66 + kind, line, s) < 0.3 ? Math.floor(chash(68 + kind, line, s) * R) : -1;
  return at !== d1 && at !== d2;
}
// a doorway: { o0, o1 } along the edge from its start, and h, the lintel's height. Near the middle of the edge, so a route
// from room to room (cell centre to cell centre) always passes through it
function portal(kind, i, j) {
  if (LV !== 0 || L.run || edge(kind, i, j)) return null;
  const ni = kind === 0 ? i + 1 : i, nj = kind === 1 ? j + 1 : j;
  if (nearStart(i, j) || nearStart(ni, nj) || nearExit(i, j) || nearExit(ni, nj) || inBig(i, j) || inBig(ni, nj) || closet(i, j) || closet(ni, nj)) return null;
  const a = zone0(i, j), b = zone0(ni, nj); let door = false;
  if (a !== b) door = chash(70 + kind, i, j) < 0.5;
  else if (a === 1) door = (kind === 1) === hallAlongX(i, j);
  else if (a === 3) { const R = roomN(); door = (kind === 0 ? mod(i, R) === R - 1 : mod(j, R) === R - 1) && !roomGap(kind, kind === 0 ? i : j, kind === 0 ? Math.floor(j / R) : Math.floor(i / R)); }
  if (!door) return null;
  const cs = L.cs, w = L.office ? 1.0 : 1.15, c = cs / 2 + (chash(72 + kind, i, j) - 0.5) * 0.5;
  return { o0: c - w / 2, o1: c + w / 2, h: L.office ? 2.1 : 2.2 };
}
// ---- Level 1: in places the parking levels give way to a warehouse: rows of pallet racking along x, a gap every fourth bay
const warehouse = (i, j) => LV === 1 && !inBig(i, j) && cnoise(i * 0.06, j * 0.06, 31) > 0.58;
const rackEdge = (kind, i, j) => LV === 1 && kind === 1 && mod(i, 4) !== 0 && warehouse(i, j) && warehouse(i, j + 1) && !nearStart(i, j) && !nearStart(i, j + 1) && !nearExit(i, j) && !nearExit(i, j + 1);
// ---- Level 2: long tunnels in places, and now and then a boiler room: a 3x3 room round one big boiler, two ways in
const zone2 = (i, j) => (cnoise(i * 0.07, j * 0.07, 33) < 0.4 ? 1 : 2);
const tunAlongX = (i, j) => cnoise(i * 0.05 - 7, j * 0.05 + 31, 34) > 0.5;
function boilerRoom(i, j) { const bi = Math.floor(i / 3), bj = Math.floor(j / 3); if (LV !== 2 || (Math.abs(bi) <= 1 && Math.abs(bj) <= 1)) return false; if (bi === Math.floor(exitCell.i / 3) && bj === Math.floor(exitCell.j / 3)) return false; return chash(80, bi, bj) < 0.11; }
const boilerCenter = (i, j) => boilerRoom(i, j) && mod(i, 3) === 1 && mod(j, 3) === 1;
function boilerEdge(kind, i, j) { // null where it isn't a boiler room's edge; else whether there's a wall
  const ni = kind === 0 ? i + 1 : i, nj = kind === 1 ? j + 1 : j, A = boilerRoom(i, j), Bb = boilerRoom(ni, nj);
  if (!A && !Bb) return null;
  if (A && Bb && Math.floor(i / 3) === Math.floor(ni / 3) && Math.floor(j / 3) === Math.floor(nj / 3)) return false; // inside the room
  const along = kind === 0 ? mod(j, 3) : mod(i, 3), side = kind === 0 ? (A ? 0 : 1) : (A ? 2 : 3), bi = Math.floor((A ? i : ni) / 3), bj = Math.floor((A ? j : nj) / 3);
  return !(along === 1 && chash(82 + side, bi, bj) < 0.55) && !(along === Math.floor(chash(86 + side, bi, bj) * 3) && chash(90 + side, bi, bj) < 0.35);
}
// developer mode: Q opens a code pad; the right code lets you fly and pass through walls
const DEV = { on: false, code: '', lit: false };
let devBeacon = null;
function makeBeacon() { // a green column you can see through every wall, with a turning marker at head height
  const g = new THREE.Group();
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 2.4, 1.1), transparent: true, opacity: 0.6, depthTest: false, depthWrite: false, fog: false, toneMapped: false });
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 60, 10, 1, true), m); col.position.y = 20; col.renderOrder = 999; g.add(col);
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.32), m); gem.position.y = 1.5; gem.renderOrder = 999; g.add(gem);
  scene.add(g); return g;
}
let exitField = null;
function buildExitField() {
  const m = 34, i0 = Math.min(0, exitCell.i) - m, j0 = Math.min(0, exitCell.j) - m, i1 = Math.max(0, exitCell.i) + m, j1 = Math.max(0, exitCell.j) + m;
  const w = i1 - i0 + 1, h = j1 - j0 + 1, d = new Int16Array(w * h).fill(-1), q = new Int32Array(w * h);
  let qh = 0, qt = 0; const at = (i, j) => (j - j0) * w + (i - i0);
  d[at(exitCell.i, exitCell.j)] = 0; q[qt++] = at(exitCell.i, exitCell.j);
  while (qh < qt) {
    const k = q[qh++], i = (k % w) + i0, j = Math.floor(k / w) + j0;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ni = i + di, nj = j + dj; if (ni < i0 || ni > i1 || nj < j0 || nj > j1) continue;
      const nk = at(ni, nj); if (d[nk] >= 0 || !open(i, j, di, dj)) continue;
      d[nk] = d[k] + 1; q[qt++] = nk;
    }
  }
  exitField = { i0, j0, i1, j1, w, d };
}
function exitSteps(i, j) { if (L.run) return RUNL.stepsLeft(i, j); const F = exitField; if (!F || i < F.i0 || i > F.i1 || j < F.j0 || j > F.j1) return -1; return F.d[(j - F.j0) * F.w + (i - F.i0)]; }
// an arrow only goes where the way out really heads toward the exit: a straight-line direction within ~65 degrees of it
const towardExit = (i, j, di, dj) => { const ex = exitCell.i - i, ez = exitCell.j - j, d = Math.hypot(ex, ez) || 1; return (ex * di + ez * dj) / d > 0.42; };
// walls only: what sight and light pass through (a pit doesn't block either)
const openW = (i, j, di, dj) => (di === 1 ? !edge(0, i, j) : di === -1 ? !edge(0, i - 1, j) : dj === 1 ? !edge(1, i, j) : !edge(1, i, j - 1));
// walking: routes never step into a pit
const open = (i, j, di, dj) => !bigPit(i + di, j + dj) && openW(i, j, di, dj);
function pillar(i, j) {
  if (bigPit(i, j) || closet(i, j)) return 0;
  if (LV === 0 && inBig(i, j)) { const a = blkA(i), b = blkA(j); return (a === 1 || a === 4) && (b === 1 || b === 4) && !bigPit(i, j) ? 0.42 : 0; }
  if (L.run) return 0; // Level !'s obstacles are its own (runlevel.js)
  if (nearStart(i, j) || nearExit(i, j)) return 0;
  if (LV === 0) return chash(20, i, j) < 0.035 ? 0.32 : 0;
  if (LV === 4) return MOTION.tree(i, j); // a lollipop tree in a garden
  if (LV === 1) return ((i & 1) === 0 && (j & 1) === 0) ? 0.5 : 0;
  if (LV === 2) return boilerCenter(i, j) ? 0.85 : 0; // a boiler
  if (LV === 3) { if (abyss(i, j)) return mod(i, 4) === 2 && mod(j, 4) === 2 ? 1.6 : 0; const z = poolZone(i, j); return z === 3 ? (mod(i, 2) === 0 && mod(j, 2) === 0 ? 0.34 : 0) : z === 2 && chash(20, i, j) < 0.03 ? 0.4 : 0; }
  return 0;
}
// pitfalls: a hole in one corner of some rooms on Levels 0 and 1, clear of the paths through the middle of the room
// Giant rooms: now and then a whole 6x6 block of cells is one open hall, walled round with a few ways in, and a
// pitfall gaping in the middle of it, two cells across or more. Pitfalls are only ever here, with a walkway all round.
const MAPMEMO = { big: new Map(), closet: new Map() };
function bigBlock(bi, bj) {
  const mk = bi * 65536 + bj; let mv = MAPMEMO.big.get(mk); if (mv !== undefined) return mv; mv = bigBlockRaw(bi, bj); MAPMEMO.big.set(mk, mv); return mv;
}
function bigBlockRaw(bi, bj) {
  if (!(LV === 0 || LV === 1) || L.run || L.office) return false;
  if (Math.abs(bi) <= 1 && Math.abs(bj) <= 1) return false; // never around where you wake up
  if (bi === fdiv(exitCell.i) && bj === fdiv(exitCell.j)) return false;
  return chash(96, bi, bj) < 0.24;
}
const inBig = (i, j) => bigBlock(fdiv(i), fdiv(j));
const blkA = (i) => i - fdiv(i) * BLK;
function bigPit(i, j) {
  if (!inBig(i, j)) return false;
  const a = blkA(i), b = blkA(j), shape = Math.floor(chash(97, fdiv(i), fdiv(j)) * 3);
  return shape === 0 ? a >= 2 && a <= 3 && b >= 2 && b <= 3 // two by two
    : shape === 1 ? a >= 1 && a <= 4 && b >= 2 && b <= 3      // a long trench
    : a >= 2 && a <= 3 && b >= 1 && b <= 4;
}
function pitCell(i, j) {
  if (!bigPit(i, j)) return null;
  const cs = L.cs; return { x0: i * cs, z0: j * cs, x1: (i + 1) * cs, z1: (j + 1) * cs, giant: true };
}
// Little rooms: a sealed closet behind a wall, its only way in a hole torn at the foot of one wall. You have to crouch to
// get through, so nothing that hunts you can follow. Rare, never next to each other, and always something left inside.
function closet(i, j) {
  const mk = i * 65536 + j; let mv = MAPMEMO.closet.get(mk); if (mv !== undefined) return mv; mv = closetRaw(i, j); MAPMEMO.closet.set(mk, mv); return mv;
}
function closetRaw(i, j) {
  if (!(LV === 0 || LV === 1 || LV === 2) || L.run || L.office) return false;
  const a = blkA(i), b = blkA(j);
  if (!(a === 1 || a === 3) || !(b === 1 || b === 3) || inBig(i, j) || nearStart(i, j) || nearExit(i, j) || Math.hypot(i, j) < 3) return false;
  return chash(162, i, j) < (LV === 2 ? 0.07 : 0.09);
}
const closetDoor = (i, j) => Math.floor(chash(163, i, j) * 4); // 0 east, 1 west, 2 north, 3 south
function closetEdge(kind, i, j) { const ni = kind === 0 ? i + 1 : i, nj = kind === 1 ? j + 1 : j; return closet(i, j) || closet(ni, nj); }
function inPit(x, z, shrink = 0) { const p = pitCell(Math.floor(x / L.cs), Math.floor(z / L.cs)); return !!p && x > p.x0 + shrink && x < p.x1 - shrink && z > p.z0 + shrink && z < p.z1 - shrink; }
// crawl holes: a low gap at the foot of some walls, only big enough to get through crouched (the creature can't follow)
let HOLE_W = 0.95, HOLE_H = 1.0; // Level 94 widens these into doorways
function crawlHole(kind, i, j) {
  if (LV === 4) return edge(kind, i, j) && doorEdge(kind, i, j);
  if (LV === 3 || L.run) return false;
  // the only crawl holes are the ways into the little rooms
  if (closet(i, j)) return kind === 0 ? closetDoor(i, j) === 0 : closetDoor(i, j) === 2;
  if (kind === 0 && closet(i + 1, j)) return closetDoor(i + 1, j) === 1;
  if (kind === 1 && closet(i, j + 1)) return closetDoor(i, j + 1) === 3;
  return false;
}
function inHole(x, z) {
  if (LV === 4) return false; // Level 94's doorways are tall enough to walk through
  const cs = L.cs, t = (LV === 2 ? 0.16 : 0.11) + 0.19, ci = Math.floor(x / cs), cj = Math.floor(z / cs), hw = HOLE_W / 2;
  for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
    if (crawlHole(0, i, j) && Math.abs(x - (i + 1) * cs) < t && Math.abs(z - (j + 0.5) * cs) < hw) return true;
    if (crawlHole(1, i, j) && Math.abs(z - (j + 1) * cs) < t && Math.abs(x - (i + 0.5) * cs) < hw) return true;
  }
  return false;
}
// Level 94: little clay houses, denser in the town patches, each with one doorway (a gap you walk through) and a roof
function house(i, j) {
  if (LV === 4) return MOTION.isHouse(i, j);
  if (LV !== 4 || (Math.abs(i) <= 1 && Math.abs(j) <= 1) || nearExit(i, j)) return false;
  const town = smooth((cnoise(i * 0.11, j * 0.11, 5) - 0.42) * 4);
  return chash(150, i, j) < 0.04 + town * 0.3;
}
const houseDoor = (i, j) => (LV === 4 ? MOTION.houseDoor(i, j) : Math.floor(chash(151, i, j) * 4)); // 0 east, 1 west, 2 north, 3 south
function doorEdge(kind, i, j) {
  if (kind === 0) return (house(i, j) && houseDoor(i, j) === 0) || (house(i + 1, j) && houseDoor(i + 1, j) === 1);
  return (house(i, j) && houseDoor(i, j) === 2) || (house(i, j + 1) && houseDoor(i, j + 1) === 3);
}
// ---- Level 37's layout. Three kinds of place, by region: long tiled corridors (a room wide, walled along both sides, with the
// odd arched doorway through), rooms (3x3 cells each, an arched doorway in each side, now and then two run together), and
// halls (open, held up by a grid of square columns, with big pools). Pools have tiled steps down into them; many floors carry
// a skin of lukewarm water; some hall ceilings open onto bright light. Memoised: these are asked about every frame.
const POOLMEMO = { zone: new Map(), cell: new Map(), steps: new Map() };
function poolZone(i, j) { // 1 corridors, 2 rooms, 3 hall
  const k = i * 65536 + j; let z = POOLMEMO.zone.get(k); if (z !== undefined) return z;
  const n = cnoise(i * 0.06, j * 0.06, 21); z = n < 0.36 ? 1 : n > 0.64 ? 3 : 2; POOLMEMO.zone.set(k, z); return z;
}
const corrAlongX = (i, j) => cnoise(i * 0.035 + 40, j * 0.035 - 17, 22) > 0.5;
function poolEdge(kind, i, j) {
  const ni = kind === 0 ? i + 1 : i, nj = kind === 1 ? j + 1 : j, a = poolZone(i, j), b = poolZone(ni, nj);
  if (a !== b) return chash(36 + kind, i, j) > 0.55; // where two kinds of place meet: a wall with plenty of ways through
  if (a === 3) return false; // a hall is open
  if (a === 1) { // corridors: a wall between neighbouring corridors with a doorway now and then; across a corridor, almost always open
    if ((kind === 1) === corrAlongX(i, j)) return chash(38 + kind, i, j) > 0.17;
    return chash(40 + kind, i, j) < 0.03;
  }
  if (kind === 0 ? mod(i, 3) !== 2 : mod(j, 3) !== 2) return false; // inside a room
  const s = kind === 0 ? Math.floor(j / 3) : Math.floor(i / 3), line = kind === 0 ? i : j, at = kind === 0 ? mod(j, 3) : mod(i, 3);
  if (chash(42 + kind, line, s) < 0.14) return false; // knocked through: two rooms as one
  const d1 = Math.floor(chash(44 + kind, line, s) * 3), d2 = chash(46 + kind, line, s) < 0.3 ? Math.floor(chash(48 + kind, line, s) * 3) : -1;
  return at !== d1 && at !== d2;
}
// a doorway in Level 37 gets an arch (square jambs either side, a round arch over it, tiled wall above to the ceiling)
const ARCH = { side: 0.95, spring: 1.75, n: 14 }; // a 2.1 m opening whose round top peaks at 2.8 m, with tiled wall above it
function archEdge(kind, i, j) {
  if (LV !== 3 || edge(kind, i, j)) return false;
  const ni = kind === 0 ? i + 1 : i, nj = kind === 1 ? j + 1 : j;
  if (abyss(i, j) || abyss(ni, nj) || nearStart(i, j) || nearStart(ni, nj) || nearExit(i, j) || nearExit(ni, nj)) return false;
  const a = poolZone(i, j); if (a !== poolZone(ni, nj) || a === 3) return false;
  if (a === 1) return (kind === 1) === corrAlongX(i, j);
  if (kind === 0 ? mod(i, 3) !== 2 : mod(j, 3) !== 2) return false;
  return chash(42 + kind, kind === 0 ? i : j, kind === 0 ? Math.floor(j / 3) : Math.floor(i / 3)) >= 0.14; // a doorway, not a knocked-through gap
}
function poolCell(i, j) {
  if (LV !== 3) return false;
  const k = i * 65536 + j; let v = POOLMEMO.cell.get(k); if (v !== undefined) return v;
  v = !nearStart(i, j) && !nearExit(i, j) && !abyss(i, j) && (() => { const z = poolZone(i, j), n = cnoise(i * 0.16, j * 0.16, 9); return z === 3 ? n > 0.46 && !(mod(i, 2) === 0 && mod(j, 2) === 0) : z === 2 ? n > 0.62 : false; })();
  POOLMEMO.cell.set(k, v); return v;
}
// lukewarm water over the tiles, ankle deep: most of the corridors and patches elsewhere
function flooded(i, j) { return LV === 3 && !abyss(i, j) && !poolCell(i, j) && !nearExit(i, j) && (poolZone(i, j) === 1 ? cnoise(i * 0.1, j * 0.1, 25) > 0.32 : cnoise(i * 0.09, j * 0.09, 25) > 0.6); }
// tiled steps down into a pool, from one side that has floor (and no wall) beside it: -1, or 0 +x, 1 -x, 2 +z, 3 -z
const PSTEP = [[1, 0], [-1, 0], [0, 1], [0, -1]];
function poolSteps(i, j) {
  if (!poolCell(i, j)) return -1;
  const k = i * 65536 + j; let v = POOLMEMO.steps.get(k); if (v !== undefined) return v;
  v = -1; const o = Math.floor(chash(50, i, j) * 4);
  for (let q = 0; q < 4 && v < 0; q++) { const d = (o + q) % 4, [di, dj] = PSTEP[d], ni = i + di, nj = j + dj;
    if (poolCell(ni, nj) || abyss(ni, nj)) continue;
    if (!edge(di !== 0 ? 0 : 1, di === -1 ? i - 1 : i, dj === -1 ? j - 1 : j)) v = d; }
  POOLMEMO.steps.set(k, v); return v;
}
function stepDepth(x, z, i, j, d) { const cs = L.cs, lx = x - i * cs, lz = z - j * cs, u = d === 0 ? cs - lx : d === 1 ? lx : d === 2 ? cs - lz : lz; return u < 0.45 ? -0.3 : u < 0.9 ? -0.6 : -0.9; }
// a skylight: some ceilings in the halls open onto a wide square of bright light
const skylight = (i, j) => LV === 3 && !abyss(i, j) && poolZone(i, j) === 3 && mod(i, 2) === 1 && mod(j, 2) === 1 && chash(52, i, j) < 0.55;
function floorAt(x, z) { if (LV === 4) return MOTION.floor(x, z); const i = Math.floor(x / L.cs), j = Math.floor(z / L.cs); if (abyss(i, j)) return onBridge(x, z) ? 0 : -0.78; if (!poolCell(i, j)) return 0; const d = poolSteps(i, j); return d < 0 ? -0.9 : stepDepth(x, z, i, j, d); }
const _uw = new THREE.Color(), _df = new THREE.Color();
function darkFog(hall) { if (L.outdoor) return _df.copy(OUT.fog).clone(); return _df.set(L.fog).multiplyScalar(hall ? 0.16 : LV === 3 ? 0.16 : 0.07).clone(); }
function darkZone(i, j) { return Math.hypot(i, j) > 3 && cnoise(i * 0.065 + 40, j * 0.065 - 17, 77) > L.darkT; }
// light switches and breakers override whether a fixture is lit; the chunk is rebuilt so its baked light follows
const LSW = new Map();
function lightIn(i, j) { if (closet(i, j)) return { off: false, flicker: chash(164, i, j) < 0.5 }; const r = lightInRaw(i, j), k = i + ',' + j; return r && LSW.has(k) ? { ...r, off: LSW.get(k) } : r; }
function rebuildCells(cells) {
  const ks = new Set(cells.map(([i, j]) => `${Math.floor(i / N)},${Math.floor(j / N)}`));
  for (const k of ks) { const c = chunks.get(k); if (!c) continue; disposeChunk(c); const [x, z] = k.split(',').map(Number); chunks.set(k, buildChunk(x, z)); }
  refreshLists(); GI.relight();
}
function lightInRaw(i, j) {
  if (L.lightsOut) return null; // the archive: no light source works on Level 6, not even the way out
  if (darkZone(i, j)) return null;
  if (L.office) return chash(31, i, j) < (nearStart(i, j) ? 0.85 : 0.62) ? { off: chash(32, i, j) < 0.13, flicker: chash(33, i, j) < 0.14 } : null; // a lot of dead and dying panels
  if (LV === 4) return null; // daylight, no lamps
  if (L.run) return RUNL.light(i, j);
  if (LV!==3 && i===0 && j===0) return {off:false,flicker:false};
  if (LID === 5) return chash(31, i, j) < 0.6 ? { off: chash(32, i, j) < 0.08, flicker: chash(33, i, j) < 0.12 } : null; // fewer, warmer bulbs
  if (LV === 0) return chash(31,i,j)<(nearStart(i,j) ? .81:.59+cnoise(i*.27,j*.27,89)*.3) ? { off: chash(32, i, j) < 0.04, flicker: chash(33, i, j) < 0.07 } : null;
  if (LV === 1) return ((i & 1) || (j & 1)) && chash(31, i, j) < 0.55 ? { off: chash(32, i, j) < 0.1, flicker: chash(33, i, j) < 0.12 } : null;
  if (LV === 2 && boilerRoom(i, j)) return mod(i, 3) !== 1 && mod(j, 3) !== 1 ? { off: false, flicker: chash(33, i, j) < 0.3 } : null; // a lamp in each corner of a boiler room
  if (LV === 2) return chash(31, i, j) < 0.3 ? { off: chash(32, i, j) < 0.08, flicker: chash(33, i, j) < 0.25 } : null;
  return { off: false, flicker: false };
}

/* ================= materials ================= */
const MAT = {};
const reliefDepth={value:0};
const LAMP_U = { lampA: { value: new THREE.Vector4(0, -99, 0, 0) }, lampB: { value: new THREE.Vector4(0, -99, 0, 0) }, bakeK: { value: 1 } };
let bakedMat = null; // the room-light patch, for props and anything else that stands in a room
function buildMaterials() {
  const kindOf = (map) => { for (const k in KIND) if (map && TX[k] === map) return KIND[k]; return 0; }; if (!software) bootWear();
  const baked = bakedMat = (m) => {
    const wk = software ? 0 : kindOf(m.map);
    m.onBeforeCompile = (sh) => {
      sh.uniforms.lampA = LAMP_U.lampA; sh.uniforms.lampB = LAMP_U.lampB; sh.uniforms.bakeK = LAMP_U.bakeK; Object.assign(sh.uniforms, GIU); if (wk) Object.assign(sh.uniforms, WEAR);
      sh.vertexShader = 'varying vec3 vWP;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n#ifdef USE_INSTANCING\n\tvWP = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;\n#else\n\tvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;\n#endif');
      sh.fragmentShader = 'uniform vec4 lampA, lampB; uniform float bakeK; varying vec3 vWP;\n' + GI_PARS + sh.fragmentShader.replace('#include <color_fragment>', '').replace('#include <lights_fragment_end>',
        '#include <lights_fragment_end>\n\tfloat handA = lampA.w * (1.0 - smoothstep(0.5, 5.5, distance(vWP.xz, lampA.xz)));\n\tfloat handB = lampB.w * (1.0 - smoothstep(0.5, 5.5, distance(vWP.xz, lampB.xz)));\n\treflectedLight.indirectDiffuse += diffuseColor.rgb * vColor.rgb * bakeK * (1.0 - 0.62 * max(handA, handB));\n' + GI_LIGHT + (wk ? WEAR_SUN : ''));
      if (wk) sh.fragmentShader = '#define WK ' + wk + '\n' + sh.fragmentShader.replace('void main() {', WEAR_PARS + '\nvoid main() {').replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + WEAR_SURFACE);
    };
    if(m.map?.relief){
      const {raw,s}=m.map.relief;
      const atlas=new THREE.DataTexture(raw,s,s);
      atlas.wrapS=atlas.wrapT=THREE.RepeatWrapping;atlas.generateMipmaps=true;atlas.minFilter=THREE.LinearMipmapLinearFilter;atlas.magFilter=THREE.LinearFilter;atlas.anisotropy=8;atlas.needsUpdate=true;
      m.aoMap=m.roughnessMap=m.metalnessMap=atlas;
      if(m.map===TX.cabinet||m.map===TX.louver)m.metalness=.5;
      const bake=m.onBeforeCompile;
      m.onBeforeCompile=sh=>{
        bake(sh);sh.uniforms.reliefDepth=reliefDepth;
        sh.fragmentShader='uniform float reliefDepth;\n'+sh.fragmentShader.replace('#include <map_fragment>',`
         vec2 uv104=vMapUv,dx104=dFdx(vMapUv),dy104=dFdy(vMapUv);
         vec3 dX104=dFdx(-vViewPosition),dY104=dFdy(-vViewPosition);
         vec3 direction104=normalize(vViewPosition);
         if(reliefDepth>0.&&length(vViewPosition)<8.){
           vec3 n104=normalize(cross(dX104,dY104));
           vec3 T104=cross(dY104,n104),B104=cross(n104,dX104);
           vec2 travel104=(dx104*dot(T104,direction104)+dy104*dot(B104,direction104))/max(dot(dX104,T104),.00000001);
           vec2 step104=travel104*reliefDepth/(10.*max(.24,dot(n104,direction104)));
           for(int i104=0;i104<10;i104++){
             if(float(i104)*.1>=1.-textureGrad(roughnessMap,uv104,dx104,dy104).a)break;
             uv104-=step104;
           }
         }
         diffuseColor*=textureGrad(map,uv104,dx104,dy104);
         #define vNormalMapUv uv104
         #define vRoughnessMapUv uv104
         `);
      };
      m.customProgramCacheKey=()=>'relief-106-' + wk;
    }else m.customProgramCacheKey = () => 'baked-light-6-' + wk; return m;
  };
  const std = (map, normal, opt = {}) => baked(new THREE.MeshStandardMaterial({ map, normalMap: normal||null, vertexColors: true, roughness: 0.92, metalness: 0, ...opt }));
  MAT.wallpaper = std(TX.wallpaper, TX.wallpaperN, { normalScale: new THREE.Vector2(0.45, 0.45), roughness: 0.62 }); // printed vinyl paper: faint relief, a soft sheen
  MAT.carpet = std(TX.carpet, TX.carpetN, { roughness: 1, normalScale: new THREE.Vector2(0.9, 0.9) });
  MAT.ceiling = std(TX.ceiling, TX.ceilingN, { roughness: 0.78 });
  MAT.concrete = std(TX.concrete, TX.concreteN, { roughness: 0.95 });
  MAT.floorConcrete = std(TX.floorConcrete, TX.floorConcreteN, { roughnessMap: TX.floorConcreteR, aoMap: TX.floorConcreteAO || null, aoMapIntensity: 0.8, roughness: 1, metalness: 0.05 });
  MAT.metal = std(TX.metal, TX.metalN, { roughness: 0.7, metalness: 0.45 });
  MAT.grate = std(TX.grate, TX.grateN, { roughness: 0.6, metalness: 0.5 });
  MAT.rust = std(TX.rust, TX.rustN, { roughness: 0.82, metalness: 0.3 });
  MAT.rustCeil = std(TX.rustCeil || TX.rust, TX.rustCeilN || TX.rustN, { roughness: 0.86, metalness: 0.25 });
  MAT.rustPlate = std(TX.rustPlate, TX.rustPlateN, { roughness: 0.76, metalness: 0.35 });
  MAT.tile = std(TX.tile, TX.tileN, { roughness: 0.25, metalness: 0.05 });
  for (const t of new Set([MAT.tile.map, MAT.tile.normalMap, MAT.tile.roughnessMap, MAT.tile.aoMap])) if (t) t.repeat.set(0.5, 0.5); // tiles about 13 cm across
  MAT.clay = std(TX.clay, TX.clayN, { roughness: 0.9, normalScale: new THREE.Vector2(0.7, 0.7) });
  MAT.grass = std(TX.grass, TX.grassN, { roughness: 1, normalScale: new THREE.Vector2(0.9, 0.9) });
  MAT.roof = std(TX.roof, TX.roofN, { roughness: 0.85 });
  MAT.partyWall = std(TX.partyWall, TX.partyWallN, { roughness: 0.6, normalScale: new THREE.Vector2(0.6, 0.6) });
  MAT.partyCarpet = std(TX.partyCarpet, TX.partyCarpetN, { roughness: 1, normalScale: new THREE.Vector2(0.9, 0.9) });
  MAT.hospital = std(TX.hospital, TX.hospitalN, { roughness: 0.5, normalScale: new THREE.Vector2(0.7, 0.7) });
  MAT.hospitalFloor = std(TX.hospitalFloor, TX.hospitalFloorN, { roughness: 0.32, metalness: 0.05 });
  MAT.moss = std(TX.moss, TX.mossN, { roughness: 1, normalScale: new THREE.Vector2(1.1, 1.1) });
  // Level 0.1's plants: cut-out cards from the overgrown-rooms pack, lit by the same baked light as the rooms
  MAT.plant = baked(new THREE.MeshStandardMaterial({ map: TX.plants, color: new THREE.Color(1.9, 1.9, 1.6), vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.9 }));
  MAT.bush = baked(new THREE.MeshStandardMaterial({ map: TX.bush, color: new THREE.Color(1.7, 1.7, 1.5), vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1 }));
  // Level Fun's streamers and balloons
  MAT.party = [0xff5aa8, 0x4ab0ff, 0xffd23a, 0x5fe0a0, 0xb07aff].map((c) => baked(new THREE.MeshStandardMaterial({ color: c, vertexColors: true, roughness: 0.55, side: THREE.DoubleSide })));
  // Level 4: the office
  MAT.officeWall = std(TX.officeWall, TX.officeWallN, { roughness: 0.75, normalScale: new THREE.Vector2(0.6, 0.6) });
  MAT.officeCarpet = std(TX.officeCarpet, TX.officeCarpetN, { roughness: 1, normalScale: new THREE.Vector2(0.9, 0.9) });
  // partition fabric, desk laminate, black plastic, beige steel, cooler-jug blue, paper
  MAT.office = [[0x7d8794, 0.95, 0], [0xa88d68, 0.45, 0], [0x24262a, 0.4, 0.1], [0xc4bea9, 0.5, 0.35], [0x6fb0e0, 0.15, 0], [0xe6e2d6, 0.9, 0]]
    .map(([c, r, m], k) => baked(new THREE.MeshStandardMaterial({ color: c, vertexColors: true, roughness: r, metalness: m, side: k === 5 ? THREE.DoubleSide : THREE.FrontSide })));
  MAT.screen = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.34, 0.5, 0.62), toneMapped: false });
  // Level !: hospital fittings
  MAT.steel = baked(new THREE.MeshStandardMaterial({ color: 0xb8bcc0, vertexColors: true, roughness: 0.35, metalness: 0.7 }));
  MAT.sheet = baked(new THREE.MeshStandardMaterial({ color: 0xe8ece8, vertexColors: true, roughness: 0.85 }));
  MAT.door = baked(new THREE.MeshStandardMaterial({ color: 0x6a8a84, vertexColors: true, roughness: 0.55, metalness: 0.2 }));
  MAT.bark = baked(new THREE.MeshStandardMaterial({ color: 0x8a5a36, roughness: 0.9, vertexColors: true, flatShading: true }));
  MAT.leaf = baked(new THREE.MeshStandardMaterial({ color: 0x5fb34a, roughness: 0.85, vertexColors: true, flatShading: true }));
  MAT.paint = baked(new THREE.MeshStandardMaterial({ color: 0xf6f0e4, roughness: 0.7, vertexColors: true, flatShading: true }));
  MAT.glow = new THREE.MeshBasicMaterial({ color: 0xfff1c0, toneMapped: false });
  MAT.win = new THREE.MeshBasicMaterial({ map: TX.window, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide });
  MAT.trim = baked(new THREE.MeshStandardMaterial({ map:TX.trim||null,vertexColors: true, roughness: 0.57 }));
  for(const key of ['cabinet','louver','outlet'])MAT[key]=std(TX[key]||null,TX[key+'N']||null,{roughness:key==='outlet' ? .39:.64,side:THREE.DoubleSide});
  MAT.leak=std(TX.leak,null,{transparent:true,depthWrite:false,roughness:.65,polygonOffset:true,polygonOffsetFactor:-1});
  MAT.pipe = baked(new THREE.MeshStandardMaterial({ color: 0x8a7a6a, roughness: 0.55, metalness: 0.3, vertexColors: true }));
  MAT.hazard = baked(new THREE.MeshStandardMaterial({ map: TX.hazard, roughness: 0.62, vertexColors: true }));
  MAT.dust = baked(new THREE.MeshStandardMaterial({ map: TX.dust, roughness: 1, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, vertexColors: true }));
  MAT.stencil = baked(new THREE.MeshStandardMaterial({ map: TX.stencil, roughness: 0.8, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, vertexColors: true }));
  MAT.lane = baked(new THREE.MeshStandardMaterial({ map: TX.lane, roughness: 0.55, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, vertexColors: true }));
  MAT.tbar = baked(new THREE.MeshStandardMaterial({ color: 0xe2dccb, roughness: 0.42, metalness: 0.25, vertexColors: true })); // painted steel ceiling grid and light frames
  MAT.light = new THREE.MeshBasicMaterial({ map: TX.panel, vertexColors: true, toneMapped: false });
  MAT.arrow = baked(new THREE.MeshStandardMaterial({ map: TX.arrow, transparent: true, depthWrite: false, roughness: 0.95, vertexColors: true, side: THREE.FrontSide, polygonOffset: true, polygonOffsetFactor: -2 }));
  MAT.exitTag = new THREE.MeshBasicMaterial({ map: TX.exitTag, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide });
  MAT.words = TX.words.map((t) => new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  MAT.deep = new THREE.MeshStandardMaterial({ color: 0x3aa6b8, transparent: true, opacity: 0.2, roughness: 0.04, metalness: 0.35, normalMap: TX.waterN, normalScale: new THREE.Vector2(0.5, 0.5), depthWrite: false });
  MAT.water = new THREE.MeshStandardMaterial({ color: 0x4fae9c, transparent: true, opacity: 0.42, roughness: 0.05, metalness: 0.4, normalMap: TX.waterN, normalScale: new THREE.Vector2(0.4, 0.4), depthWrite: false });
  water.patch(MAT.deep, 1); water.patch(MAT.water, 0.8);
  runMaterials(baked); motionMaterials(baked);
}
// Level 94's town: painted wood, enamel, chrome, old cars' paint, cobbles, almond water
function motionMaterials(baked) {
  const cv = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };
  const S = (o) => baked(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, ...o }));
  TX.road = cv(256, 256, (g, w, h) => { g.fillStyle = '#9a8566'; g.fillRect(0, 0, w, h); for (let k = 0; k < 160; k++) { const x = Math.random() * w, y = Math.random() * h, r = 8 + Math.random() * 14, v = 105 + Math.random() * 45 | 0; g.fillStyle = `rgba(${v + 8},${v},${v - 14},0.6)`; g.beginPath(); g.ellipse(x, y, r, r * 0.8, Math.random() * 3, 0, 6.3); g.fill(); g.strokeStyle = 'rgba(40,30,20,0.35)'; g.stroke(); } });
  TX.milk = cv(512, 192, (g, w, h) => { g.fillStyle = '#f4f1e8'; g.fillRect(0, 0, w, h); g.fillStyle = '#2d5a8a'; g.fillRect(0, 128, w, 18); g.font = 'bold 64px Georgia'; g.textAlign = 'center'; g.fillText('ALMOND MILK', w / 2, 92); g.font = 'italic 24px Georgia'; g.fillText('fresh every morning', w / 2, 180); });
  TX.rug = cv(256, 256, (g, w, h) => { g.fillStyle = '#7a2a2a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#d8b46a'; g.lineWidth = 10; g.strokeRect(18, 18, w - 36, h - 36); g.lineWidth = 4; g.strokeRect(44, 44, w - 88, h - 88); g.fillStyle = '#2a3a5a'; g.beginPath(); g.ellipse(w / 2, h / 2, 50, 70, 0, 0, 6.3); g.fill(); });
  TX.books = cv(256, 128, (g, w, h) => { for (let x = 0; x < w;) { const bw = 10 + Math.random() * 16; g.fillStyle = ['#6a2a2a', '#2a4a6a', '#3a5a2a', '#7a6a3a', '#4a2a5a'][Math.floor(Math.random() * 5)]; g.fillRect(x, 10 + Math.random() * 20, bw - 2, h); x += bw; } });
  MAT.road = S({ map: TX.road, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2 });
  MAT.white = S({ color: 0xf2f0ea, roughness: 0.7 }); MAT.iron = S({ color: 0x2b2b2e, roughness: 0.55, metalness: 0.5 }); MAT.chrome = S({ color: 0xd8dde2, roughness: 0.18, metalness: 1 });
  MAT.paint = [0x6e1f24, 0x1a1a1c, 0xe8dcb8, 0x2f4f36].map((c) => S({ color: c, roughness: 0.32, metalness: 0.25 }));
  MAT.carGlass = S({ color: 0x1b2228, roughness: 0.08, metalness: 0.3 }); MAT.tyre = S({ color: 0x161616, roughness: 0.9 }); MAT.milk = S({ map: TX.milk, roughness: 0.5 }); MAT.crate = S({ map: TX.veneer, color: 0xb08850 });
  MAT.pole = S({ color: 0x3a2a1e, roughness: 0.9 }); MAT.horn = S({ color: 0x8a8f94, roughness: 0.35, metalness: 0.7, side: THREE.DoubleSide }); MAT.stone = S({ map: TX.clay, color: 0xd0cabc, roughness: 0.9 });
  MAT.almond = S({ color: 0xf3e9d2, roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.9 }); MAT.rug = S({ map: TX.rug, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 });
  MAT.enamel = S({ color: 0xeae4d0, roughness: 0.3 }); MAT.wood = S({ map: TX.veneer, color: 0xc89a6a, roughness: 0.65 }); MAT.sheetW = S({ color: 0xf0eee8, roughness: 0.95 }); MAT.quilt = S({ map: TX.cloth, color: 0xd88a9a, roughness: 0.95 });
  MAT.mirror = S({ color: 0xaab4bc, roughness: 0.05, metalness: 1 }); MAT.speakerCloth = S({ color: 0x6a5a40, roughness: 1 }); MAT.shade = S({ color: 0xf0dcb0, roughness: 0.8 }); MAT.books = S({ map: TX.books, roughness: 0.9 });
  MAT.plank = S({ map: TX.veneer, color: 0xb08860, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 });
}
// Level !: a lit EXIT sign, red emergency lenses, vinyl and rubber, curtains, door veneer, wet floors, blood
function runMaterials(baked) {
  const cv = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  TX.exitSign = cv(256, 96, (g, w, h) => { g.fillStyle = '#f4f1ea'; g.fillRect(0, 0, w, h); g.fillStyle = '#d0140c'; g.font = 'bold 74px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('EXIT', w / 2, h / 2 + 4); g.strokeStyle = '#d0140c'; g.lineWidth = 5; g.strokeRect(8, 8, w - 16, h - 16); });
  TX.veneer = cv(256, 512, (g, w, h) => { g.fillStyle = '#9a7650'; g.fillRect(0, 0, w, h); for (let k = 0; k < 140; k++) { const x = Math.random() * w; g.strokeStyle = `rgba(${60 + Math.random() * 40},${40 + Math.random() * 25},${20 + Math.random() * 15},${0.08 + Math.random() * 0.15})`; g.lineWidth = 1 + Math.random() * 3; g.beginPath(); g.moveTo(x, 0); for (let y = 0; y <= h; y += 32) g.lineTo(x + Math.sin(y * 0.02 + k) * 6, y); g.stroke(); } });
  TX.cloth = cv(256, 256, (g, w, h) => { g.fillStyle = '#7fa6a0'; g.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 32) { g.fillStyle = 'rgba(255,255,255,0.1)'; g.fillRect(x, 0, 14, h); } for (let k = 0; k < 2000; k++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.06})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); } });
  const splat = (col, n, rough) => cv(256, 256, (g, w, h) => { g.fillStyle = col; for (let k = 0; k < n; k++) { const a = Math.random() * 6.28, d = Math.random() ** 1.6 * 100, r = 6 + Math.random() * (rough ? 26 : 40); g.globalAlpha = 0.25 + Math.random() * 0.5; g.beginPath(); g.arc(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, r, 0, 6.28); g.fill(); } });
  TX.spill = splat('#ffffff', 60, false); TX.blood = splat('#ffffff', 90, true);
  MAT.exitSign = new THREE.MeshBasicMaterial({ map: TX.exitSign, color: new THREE.Color(1.7, 1.6, 1.55), toneMapped: false });
  MAT.redLamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 0.2, 0.12), vertexColors: true, toneMapped: false });
  MAT.rubber = baked(new THREE.MeshStandardMaterial({ color: 0x3a3c3e, roughness: 0.6, vertexColors: true }));
  MAT.cloth = baked(new THREE.MeshStandardMaterial({ map: TX.cloth, roughness: 0.95, vertexColors: true, side: THREE.DoubleSide }));
  MAT.veneer = baked(new THREE.MeshStandardMaterial({ map: TX.veneer, roughness: 0.6, vertexColors: true }));
  MAT.spill = baked(new THREE.MeshStandardMaterial({ map: TX.spill, color: 0x2c2a24, transparent: true, opacity: 0.8, roughness: 0.04, metalness: 0.2, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, vertexColors: true }));
  MAT.blood = baked(new THREE.MeshStandardMaterial({ map: TX.blood, color: 0x4a0806, transparent: true, opacity: 0.9, roughness: 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, vertexColors: true }));
  MAT.paintR = baked(new THREE.MeshStandardMaterial({ color: 0x9c1e18, roughness: 0.45, metalness: 0.2, vertexColors: true }));
  MAT.green = baked(new THREE.MeshStandardMaterial({ color: 0x2f6b3a, roughness: 0.35, metalness: 0.4, vertexColors: true }));
  MAT.yellow = baked(new THREE.MeshStandardMaterial({ color: 0xe8c21a, roughness: 0.4, vertexColors: true, side: THREE.DoubleSide }));
}

/* ================= geometry builder ================= */
class Builder {
  // Indexed quads (4 vertices, 6 indices) pushed without building any temporary arrays: a chunk is tens of thousands
  // of quads, so this is where most of the build time and garbage used to go.
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.h = []; this.i = []; this.v = 0; }
  quad(a, b, c, d, n, uv, col, hint) { // a b c d counter-clockwise seen from the front; hint = the room centre this surface belongs to
    const nx = n[0], ny = n[1], nz = n[2], hx = hint ? hint[0] : NaN, hz = hint ? hint[1] : NaN, v = this.v;
    this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]);
    this.n.push(nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz);
    this.u.push(uv[0][0], uv[0][1], uv[1][0], uv[1][1], uv[2][0], uv[2][1], uv[3][0], uv[3][1]);
    const c0 = col[0], c1 = col[1], c2 = col[2], c3 = col[3];
    this.c.push(c0, c0, c0, c1, c1, c1, c2, c2, c2, c3, c3, c3);
    this.h.push(hx, hz, hx, hz, hx, hz, hx, hz);
    this.i.push(v, v + 1, v + 2, v, v + 2, v + 3); this.v = v + 4;
  }
  // multiply each vertex by the light that actually reaches it (walls cast shadows). Vertices that sit at the same
  // spot facing the same way share one answer; the key is packed into a number so the lookup allocates nothing.
  bake(fn) { const g = this.bakeGen(fn); while (!g.next().done); }
  *bakeGen(fn) {
    const memo = new Map(), P = this.p, Nn = this.n, H = this.h, C = this.c;
    for (let v = 0, nv = this.v; v < nv; v++) {
      if ((v & 2047) === 2047) yield 0;
      let x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
      const nx = Nn[v * 3], ny = Nn[v * 3 + 1], nz = Nn[v * 3 + 2], hx = H[v * 2], hz = H[v * 2 + 1];
      if (hx === hx) { const dx = hx - x, dz = hz - z, l = Math.hypot(dx, dz) || 1; x += (dx / l) * 0.06; z += (dz / l) * 0.06; }
      else { x += nx * 0.06; z += nz * 0.06; }
      const key = ((Math.round(x * 50) + 524288) * 1048576 + (Math.round(z * 50) + 524288)) * 4096 + (Math.round(y * 50) + 2048);
      const nk = (Math.round((nx + 1) * 40) * 81 + Math.round((ny + 1) * 40)) * 81 + Math.round((nz + 1) * 40);
      let bucket = memo.get(key), c = null;
      if (bucket) for (let k = 0; k < bucket.length; k += 2) if (bucket[k] === nk) { c = bucket[k + 1]; break; }
      if (!c) { c = fn(x, y, z, nx, ny, nz); if (bucket) bucket.push(nk, c); else memo.set(key, [nk, c]); }
      C[v * 3] *= c[0]; C[v * 3 + 1] *= c[1]; C[v * 3 + 2] *= c[2];
    }
  }
  geo() {
    if (!this.v) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.n), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.u), 2)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.c), 3));
    g.setIndex(new THREE.BufferAttribute(this.v > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i), 1));
    this.p = this.n = this.u = this.c = this.h = this.i = null; // the arrays are copied into the geometry; let them go
    return g;
  }
}
// a vertical wall face split into bands so it darkens near the floor and ceiling (cheap ambient occlusion)
function wallFace(b, x0, z0, x1, z1, nx, nz, y0, y1, ts) {
  const ys = [y0, y0 + 0.16, y0 + 0.55, y1 - 0.3, y1], cs = [0.55, 0.78, 0.96, 0.96, 0.8];
  const len = Math.hypot(x1 - x0, z1 - z0), along0 = nx !== 0 ? z0 : x0, dir = (nx !== 0 ? z1 - z0 : x1 - x0) / (len || 1);
  const segs = len > 1.2 ? (LV===0?4:3) : 1;
  for (let sg = 0; sg < segs; sg++) {
    const ta = sg / segs, tb = (sg + 1) / segs;
    const ax = lerp(x0, x1, ta), az = lerp(z0, z1, ta), bx = lerp(x0, x1, tb), bz = lerp(z0, z1, tb);
    const uoff=LV===0?ihash(Math.floor((nx!==0?x0:z0)*14),nx,nz)*.7:0;
    const ua = (along0 + dir * len * ta) / ts+uoff, ub = (along0 + dir * len * tb) / ts+uoff;
    for (let k = 0; k < 4; k++) {
      const ya = ys[k], yb = ys[k + 1];
      b.quad([ax, ya, az], [bx, ya, bz], [bx, yb, bz], [ax, yb, az], [nx, 0, nz], [[ua, ya / ts], [ub, ya / ts], [ub, yb / ts], [ua, yb / ts]], [cs[k], cs[k], cs[k + 1], cs[k + 1]]);
    }
  }
}
function wallBox(b, x0, z0, x1, z1, y0, y1, ts) {
  // x0 < x1, z0 < z1; four vertical faces with outward normals
  wallFace(b, x1, z0, x0, z0, 0, -1, y0, y1, ts); // -z face
  wallFace(b, x0, z1, x1, z1, 0, 1, y0, y1, ts);  // +z face
  wallFace(b, x0, z0, x0, z1, -1, 0, y0, y1, ts); // -x face
  wallFace(b, x1, z1, x1, z0, 1, 0, y0, y1, ts);  // +x face
}
// a doorway through a wall (see portal): wall either side, a lintel over the gap, baseboards; in the office a painted frame
function doorWall(B, kind, line, a0, a1, t, wh, ts, P) {
  const o0 = a0 + P.o0, o1 = a0 + P.o1, h = P.h, X = (u, o) => (kind === 0 ? [line + o, u] : [u, line + o]);
  const box = (ua, ub, y0, y1, bucket = B.wall, th = t) => { const [p, q] = X(ua, -th), [r, w] = X(ub, th); wallBox(bucket, Math.min(p, r), Math.min(q, w), Math.max(p, r), Math.max(q, w), y0, y1, ts); };
  box(a0 - t, o0, 0, wh); box(o1, a1 + t, 0, wh); box(o0, o1, h, wh);
  const [ax, az] = X(o0, -t), [bx, bz] = X(o1, t); quadN(B.wall, [[ax, h, az], [bx, h, az], [bx, h, bz], [ax, h, bz]], [0, -1, 0], [[0, 0], [1, 0], [1, 0.2], [0, 0.2]], [0.5, 0.5, 0.5, 0.5]);
  for (const [ua, ub] of [[a0 - t, o0], [o1, a1 + t]]) for (const sd of [-1, 1]) { const [p, q] = X(ua, sd * t), [r, w] = X(ub, sd * (t + 0.02)); trimBox(B.trim, Math.min(p, r), Math.min(q, w), Math.max(p, r), Math.max(q, w), 0.12); }
  if (L.office) for (const sd of [-1, 1]) { // the door frame, both faces
    for (const u of [o0 - 0.06, o1]) { const [p, q] = X(u, sd * t), [r, w] = X(u + 0.06, sd * (t + 0.025)); wallBox(B.off1, Math.min(p, r), Math.min(q, w), Math.max(p, r), Math.max(q, w), 0, h + 0.06, ts); }
    const [p, q] = X(o0 - 0.06, sd * t), [r, w] = X(o1 + 0.06, sd * (t + 0.025)); wallBox(B.off1, Math.min(p, r), Math.min(q, w), Math.max(p, r), Math.max(q, w), h, h + 0.06, ts);
  }
}
// Level 1: a run of pallet racking along a cell edge (the edge counts as a wall): yellow beams on teal uprights, three
// levels of decking, and boxes, crates and shrink-wrapped pallets on them
function rackRow(B, x0, x1, z, i, j) {
  const d = 0.55, top = 3.6, lv = [0.12, 1.3, 2.5];
  for (const x of [x0 + 0.06, (x0 + x1) / 2]) for (const s of [-1, 1]) box3(B.door, x - 0.045, 0, z + s * d - 0.045, x + 0.045, top, z + s * d + 0.045, 0.85);
  for (const y of [...lv, top - 0.1]) for (const s of [-1, 1]) box3(B.yellow, x0, y, z + s * d - 0.03, x1, y + 0.11, z + s * d + 0.03, 0.9);
  for (const y of lv) box3(B.steel, x0, y + 0.11, z - d, x1, y + 0.13, z + d, 0.7);
  for (let b = 0; b < 2; b++) for (let k = 0; k < 3; k++) {
    const r = chash(200 + b * 3 + k, i, j), xa = x0 + 0.2 + b * (x1 - x0) / 2, xb = xa + (x1 - x0) / 2 - 0.4, y = lv[k] + 0.13, cap = (k < 2 ? lv[k + 1] : top - 0.1) - y - 0.08;
    if (r < 0.3) { let x = xa; while (x < xb - 0.3) { const w = 0.35 + chash(210 + Math.floor(x * 7), i, j) * 0.35, hh = Math.min(cap, 0.3 + chash(220 + Math.floor(x * 7), i, j) * 0.5); box3(B.off1, x, y, z - d + 0.1, Math.min(x + w, xb), y + hh, z + d - 0.1, 0.8); if (hh < cap - 0.35 && chash(230 + Math.floor(x * 7), i, j) < 0.5) box3(B.off1, x + 0.05, y + hh, z - d + 0.2, Math.min(x + w, xb) - 0.05, y + hh + 0.3, z + d - 0.2, 0.75); x += w + 0.04; } }
    else if (r < 0.55) box3(B.sheet, xa + 0.15, y, z - d + 0.12, xb - 0.15, y + Math.min(cap, 1.0), z + d - 0.12, 0.85); // a shrink-wrapped pallet
    else if (r < 0.7) for (let q = 0; q < 2; q++) box3(B.crate, xa + 0.1 + q * 1.0, y, z - 0.4, xa + 0.95 + q * 1.0, y + Math.min(cap, 0.7), z + 0.4, 0.85);
  }
}
// Level 2: a boiler, floor to near the ceiling, with a domed top, a flue and pipes to the ceiling, a gauge and a valve wheel
function boiler(B, x, z, wh, i, j) {
  const R = 0.8, H = Math.min(2.1, wh - 0.5);
  cylinder(B.pipe, x, 0, z, x, H, z, R, 0.75);
  for (let k = 0; k < 9; k++) { const a = H + R * 0.55 * Math.sin((k / 9) * Math.PI / 2), b = H + R * 0.55 * Math.sin(((k + 1) / 9) * Math.PI / 2), rr = R * Math.cos(((k + 0.5) / 9) * Math.PI / 2); cylinder(B.pipe, x, a, z, x, b, z, rr, 0.72); } // the domed top
  for (const y of [0.25, H - 0.2]) cylinder(B.steel, x, y, z, x, y + 0.06, z, R + 0.03, 0.8); // bands
  cylinder(B.pipe, x, H + R * 0.5, z, x, wh, z, 0.16, 0.6); // flue
  for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0]]) if (chash(96 + dx + 2 * dz, i, j) < 0.7) { cylinder(B.pipe, x + dx * R * 0.6, H * 0.7, z + dz * R * 0.6, x + dx * (R + 0.5), H * 0.7, z + dz * (R + 0.5), 0.07, 0.6); cylinder(B.pipe, x + dx * (R + 0.5), H * 0.7, z + dz * (R + 0.5), x + dx * (R + 0.5), wh, z + dz * (R + 0.5), 0.07, 0.6); }
  cylinder(B.steel, x, 1.45, z + R, x, 1.45, z + R + 0.08, 0.13, 0.95); // the gauge
  cylinder(B.steel, x + R + 0.05, 1.0, z, x + R + 0.12, 1.0, z, 0.2, 0.6); // the valve wheel
}
// Level 2: a steel door set in a tunnel wall, on one face, mostly locked (it's decoration)
function tunnelDoor(B, kind, i, j, x0, z0, x1, z1, t) {
  const side = chash(98 + kind, i, j) < 0.5 ? -1 : 1, c = kind === 0 ? (z0 + z1) / 2 : (x0 + x1) / 2, line = kind === 0 ? x1 : z1, f = line + side * (t + 0.02), w = 0.45;
  const bx = (ua, ub, y0, y1, o0, o1, bucket, k) => kind === 0 ? box3(bucket, Math.min(line + side * o0, line + side * o1), y0, ua, Math.max(line + side * o0, line + side * o1), y1, ub, k) : box3(bucket, ua, y0, Math.min(line + side * o0, line + side * o1), ub, y1, Math.max(line + side * o0, line + side * o1), k);
  bx(c - w - 0.07, c + w + 0.07, 0, 2.08, t, t + 0.03, B.pipe, 0.55); // frame
  bx(c - w, c + w, 0.02, 2.0, t, t + 0.05, B.door, 0.8); // the door
  bx(c + w - 0.18, c + w - 0.08, 0.98, 1.06, t + 0.05, t + 0.1, B.steel, 0.95); // handle
}
// Level 37: tiled steps down into a pool from side d (see PSTEP): risers facing into the pool, treads between them
function poolStepsGeo(B, d, x0, z0, x1, z1, ts) {
  const alongZ = d < 2, E = d === 0 ? x1 : d === 1 ? x0 : d === 2 ? z1 : z0, s = d === 0 || d === 2 ? -1 : 1, A0 = alongZ ? z0 : x0, A1 = alongZ ? z1 : x1;
  const P = (u, y, a) => (alongZ ? [E + s * u, y, a] : [a, y, E + s * u]), n = alongZ ? [s, 0, 0] : [0, 0, s];
  const uvR = (ya, yb) => [[A0 / ts, ya / ts], [A1 / ts, ya / ts], [A1 / ts, yb / ts], [A0 / ts, yb / ts]];
  for (const [u, ya, yb] of [[0, -0.3, 0], [0.45, -0.6, -0.3], [0.9, -0.9, -0.6]]) quadN(B.floor, [P(u, ya, A0), P(u, ya, A1), P(u, yb, A1), P(u, yb, A0)], n, uvR(ya, yb), [0.7, 0.7, 0.85, 0.85]);
  for (const [u0, u1, y] of [[0, 0.45, -0.3], [0.45, 0.9, -0.6]]) quadN(B.floor, [P(u0, y, A0), P(u0, y, A1), P(u1, y, A1), P(u1, y, A0)], [0, 1, 0], [[u0 / ts, A0 / ts], [u0 / ts, A1 / ts], [u1 / ts, A1 / ts], [u1 / ts, A0 / ts]], [0.92, 0.92, 0.88, 0.88]);
}
// Level 37: an arched doorway through a tiled wall. kind 0: the wall at x = line, from z = a0 to a1; kind 1: at z = line, from x = a0 to a1
function archWall(B, kind, line, a0, a1, t, wh, ts) {
  const o0 = a0 + ARCH.side, o1 = a1 - ARCH.side, R = (o1 - o0) / 2, mid = (o0 + o1) / 2, sp = ARCH.spring, N = ARCH.n;
  if (kind === 0) { wallBox(B.wall, line - t, a0 - t, line + t, o0, 0, wh, ts); wallBox(B.wall, line - t, o1, line + t, a1 + t, 0, wh, ts); }
  else { wallBox(B.wall, a0 - t, line - t, o0, line + t, 0, wh, ts); wallBox(B.wall, o1, line - t, a1 + t, line + t, 0, wh, ts); }
  const P = (u, y, o) => (kind === 0 ? [line + o, y, u] : [u, y, line + o]), nrm = (s) => (kind === 0 ? [s, 0, 0] : [0, 0, s]);
  const yAt = (u) => sp + Math.sqrt(Math.max(0, R * R - (u - mid) ** 2));
  for (let k = 0; k < N; k++) {
    const ua = o0 + (2 * R * k) / N, ub = o0 + (2 * R * (k + 1)) / N, ya = yAt(ua), yb = yAt(ub), uv = [[ua / ts, ya / ts], [ub / ts, yb / ts], [ub / ts, wh / ts], [ua / ts, wh / ts]];
    for (const sd of [-1, 1]) quadN(B.wall, [P(ua, ya, sd * t), P(ub, yb, sd * t), P(ub, wh, sd * t), P(ua, wh, sd * t)], nrm(sd), uv, [0.9, 0.9, 0.95, 0.95]);
    const uc = (ua + ub) / 2, yc = yAt(uc), nu = (mid - uc) / R, ny = (sp - yc) / R; // the soffit faces the arch's centre
    quadN(B.wall, [P(ua, ya, -t), P(ub, yb, -t), P(ub, yb, t), P(ua, ya, t)], kind === 0 ? [0, ny, nu] : [nu, ny, 0], [[ua / ts, 0], [ub / ts, 0], [ub / ts, (2 * t) / ts], [ua / ts, (2 * t) / ts]], [0.72, 0.72, 0.72, 0.72]);
  }
}
function quadN(b, P, n, uv, c) {
  const ux = P[1][0] - P[0][0], uy = P[1][1] - P[0][1], uz = P[1][2] - P[0][2], vx = P[2][0] - P[0][0], vy = P[2][1] - P[0][1], vz = P[2][2] - P[0][2];
  const d = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2];
  if (d >= 0) b.quad(P[0], P[1], P[2], P[3], n, uv, c); else b.quad(P[3], P[2], P[1], P[0], n, [uv[3], uv[2], uv[1], uv[0]], [c[3], c[2], c[1], c[0]]);
}
// A crawl hole torn through a wall, not cut. Built as rings out from the break:
//   the wall face (paper on Level 0) -> the paper's lifted, torn edge with a dark gap under it -> a band of bare core
//   where the paper has come away -> the broken core itself, rough through the wall's thickness.
// The outline is smooth noise (unrelated frequencies plus a few narrow tears), sampled finely, so it never repeats and
// has no straight runs. On Level 0, flaps of paper curl off the edge on both faces and frayed strips hang from the top.
// The floor under the hole is left clean (the chunks and pale dust fan read as a spill and crumbs).
// kind 0: the wall is the plane x = X; kind 1: the plane z = X. sA..sB is the wall's length, m the hole's middle.
function ripHole(B, kind, X, sA, sB, m, t, wh, ts, i, j) {
  const P = (s_, y, d) => (kind === 0 ? [X + d, y, s_] : [s_, y, X + d]), N = (ns, ny, nd) => (kind === 0 ? [nd, ny, ns] : [ns, ny, nd]);
  const h = (k) => chash(k, i, j), paper = LV === 0 && L.wall === 'wallpaper', core = B.ceil, W = HOLE_W / 2 + 0.27, Ht = HOLE_H + 0.27;
  // solid wall either side of the torn patch, and above it
  if (kind === 0) { wallBox(B.wall, X - t, sA, X + t, m - W, 0, wh, ts); wallBox(B.wall, X - t, m + W, X + t, sB, 0, wh, ts); flatFace(B.wall, X - t, m - W, X - t, m + W, -1, 0, Ht, wh, ts); flatFace(B.wall, X + t, m + W, X + t, m - W, 1, 0, Ht, wh, ts); }
  else { wallBox(B.wall, sA, X - t, m - W, X + t, 0, wh, ts); wallBox(B.wall, m + W, X - t, sB, X + t, 0, wh, ts); flatFace(B.wall, m + W, X - t, m - W, X - t, 0, -1, Ht, wh, ts); flatFace(B.wall, m - W, X + t, m + W, X + t, 0, 1, Ht, wh, ts); }
  if (LV <= 1) { // the skirting board stops at the patch
    if (kind === 0) for (const [a, b] of [[sA, m - W], [m + W, sB]]) { trimBox(B.trim, X - t - 0.02, a, X - t, b, 0.12); trimBox(B.trim, X + t, a, X + t + 0.02, b, 0.12); }
    else for (const [a, b] of [[sA, m - W], [m + W, sB]]) { trimBox(B.trim, a, X - t - 0.02, b, X - t, 0.12); trimBox(B.trim, a, X + t, b, X + t + 0.02, 0.12); }
  }
  // a smooth, non-repeating wobble: unrelated frequencies with random phases, plus a few narrow tears
  const wob = (seed, th, amp) => {
    let v = 0; const F = [2.3, 4.1, 6.7, 10.9, 17.3, 27.1], A = [0.5, 0.33, 0.22, 0.14, 0.08, 0.05];
    for (let k = 0; k < 6; k++) v += A[k] * Math.sin(F[k] * (1 + h(seed + k) * 0.4) * th + h(seed + 10 + k) * 6.283);
    for (let k = 0; k < 4; k++) { const c = 0.25 + h(seed + 20 + k) * 2.64, w = 0.025 + h(seed + 30 + k) * 0.06, a = (h(seed + 40 + k) - 0.35) * 2.4; v += a * Math.exp(-((th - c) ** 2) / (w * w)); }
    return v * amp;
  };
  // sample the arch by angle, finely, with the patch's two top corners as samples too
  const thc = Math.atan2(Ht, W), ths = [];
  for (let k = 0; k <= 60; k++) ths.push(Math.PI * (1 - k / 60));
  ths.push(Math.PI - thc, thc); ths.sort((x, y) => y - x);
  const n = ths.length - 1, rect = [], coreL = [], paperL = { '-1': [], '1': [] }, ray = [];
  for (let k = 0; k <= n; k++) {
    const th = ths[k], c = Math.cos(th), sn = Math.max(0, Math.sin(th)), dir = [c, sn];
    const tt = Math.min(Math.abs(c) > 1e-4 ? W / Math.abs(c) : 1e9, sn > 1e-4 ? Ht / sn : 1e9);
    rect.push(k === 0 ? [m - W, 0] : k === n ? [m + W, 0] : [m + c * tt, Math.min(Ht, sn * tt)]);
    const ex = Math.sign(c) * Math.abs(c) ** 0.6, ey = sn ** 0.6, floorEase = Math.min(1, sn * 4 + 0.15);
    const rx = HOLE_W / 2 + 0.05 + wob(510, th, 0.075) * floorEase, ry = HOLE_H + 0.035 + wob(560, th, 0.05);
    let cp = [m + ex * rx, k === 0 || k === n ? 0 : Math.max(0.02, ey * ry)];
    { // keep the break inside its patch, and never narrower than the crawl opening it has to let you through
      const r0 = Math.hypot(cp[0] - m, cp[1]) || 1, ux0 = (cp[0] - m) / r0, uy0 = cp[1] / r0;
      const rr = Math.hypot(rect.at(-1)[0] - m, rect.at(-1)[1]), base = Math.hypot(ex * (HOLE_W / 2), ey * HOLE_H);
      const r1 = Math.min(rr - 0.06, Math.max(base * 0.97, r0)); cp = [m + ux0 * r1, k === 0 || k === n ? 0 : uy0 * r1]; }
    coreL.push(cp);
    const rl = Math.hypot(cp[0] - m, cp[1]) || 1, ux = (cp[0] - m) / rl, uy = cp[1] / rl; ray.push([ux, uy]);
    for (const sd of [-1, 1]) { // the paper comes away further back than the core broke: 1.5 to 7 cm, differently on each face
      const back = paper ? 0.015 + Math.max(0, 0.03 + wob(sd > 0 ? 610 : 660, th, 0.045)) : 0.004;
      const lim = Math.hypot(rect[k][0] - m, rect[k][1]) - rl - 0.02;
      const b = Math.max(0.003, Math.min(back, lim));
      paperL[sd].push([cp[0] + ux * b, k === 0 || k === n ? 0 : cp[1] + uy * b]);
    }
  }
  const wuv = (q) => [q[0] / ts, q[1] / ts], cuv = (q, d) => [(q[0] - m) * 0.08 + 0.12 + d * 0.2, q[1] * 0.08 + 0.04]; // a small patch of the core texture, never across a tile seam
  const lift = paper ? 0.004 : 0;
  for (const sd of [-1, 1]) {
    const PL = paperL[sd], d = sd * t, nn = N(0, 0, sd);
    for (let k = 0; k < n; k++) {
      const o0 = rect[k], o1 = rect[k + 1], p0 = PL[k], p1 = PL[k + 1], c0 = coreL[k], c1 = coreL[k + 1];
      // the wall face, lifting a few millimetres at the torn edge where the paper lets go
      quadN(B.wall, [P(o0[0], o0[1], d), P(o1[0], o1[1], d), P(p1[0], p1[1], d + sd * lift), P(p0[0], p0[1], d + sd * lift)], nn, [wuv(o0), wuv(o1), wuv(p1), wuv(p0)], [0.86, 0.86, 0.78, 0.78]);
      if (paper) { // the paper's own torn edge, standing off the core: the dark gap
        const e0 = P(p0[0], p0[1], d + sd * lift), e1 = P(p1[0], p1[1], d + sd * lift), f0 = P(p0[0], p0[1], d - sd * 0.0006), f1 = P(p1[0], p1[1], d - sd * 0.0006);
        quadN(B.pipe, [e0, e1, f1, f0], N(-ray[k][0], -ray[k][1], 0), [[0, 0], [0.05, 0], [0.05, 0.05], [0, 0.05]], [0.05, 0.05, 0.03, 0.03]);
      }
      // bare core where the paper has gone: in shadow right under the paper's edge, paler towards the break
      const dc = d - sd * 0.0006, de = d - sd * 0.004;
      quadN(core, [P(p0[0], p0[1], dc), P(p1[0], p1[1], dc), P(c1[0], c1[1], de), P(c0[0], c0[1], de)], nn, [cuv(p0, sd), cuv(p1, sd), cuv(c1, sd), cuv(c0, sd)], [0.34, 0.34, 0.72, 0.72]);
    }
  }
  // the break through the wall's thickness, bulging a little irregularly in the middle
  for (let k = 0; k < n; k++) {
    const c0 = coreL[k], c1 = coreL[k + 1], r0 = ray[k], r1 = ray[k + 1], te = t - 0.004;
    const b0 = wob(710, ths[k], 0.014), b1 = wob(710, ths[k + 1], 0.014);
    const mid0 = [c0[0] + r0[0] * b0, c0[1] + r0[1] * b0], mid1 = [c1[0] + r1[0] * b1, c1[1] + r1[1] * b1];
    const nr = N(-(r0[0] + r1[0]) / 2, -(r0[1] + r1[1]) / 2, 0);
    for (const [da, db, A, Bq] of [[-te, -te * 0.15, c0, mid0], [-te * 0.15, te, mid0, c0]]) {
      const A1 = A === c0 ? c1 : mid1, B1 = Bq === c0 ? c1 : mid1;
      quadN(core, [P(A[0], A[1], da), P(A1[0], A1[1], da), P(B1[0], B1[1], db), P(Bq[0], Bq[1], db)], nr, [cuv(A, 0), cuv(A1, 0), [cuv(B1, 0)[0], cuv(B1, 0)[1] + 0.012], [cuv(Bq, 0)[0], cuv(Bq, 0)[1] + 0.012]], [0.55, 0.55, 0.62, 0.62]);
    }
  }
  if (paper) for (const sd of [-1, 1]) {
    const PL = paperL[sd], base = sd > 0 ? 800 : 900;
    // flaps peeling off the edge and curling away from the wall, printed side out, backing underneath
    const flaps = 3 + (h(base) * 3 | 0);
    for (let f = 0; f < flaps; f++) {
      const k0 = 6 + Math.floor(h(base + 1 + f) * (n - 16)), span = 2 + Math.floor(h(base + 11 + f) * 3), k1 = Math.min(n - 4, k0 + span);
      const len = 0.05 + h(base + 21 + f) * 0.09, curl = 1.1 + h(base + 31 + f) * 1.7, R = len / curl, segs = 6;
      for (let q = 0; q < segs; q++) {
        const a0 = (q / segs) * curl, a1 = ((q + 1) / segs) * curl, taper0 = 1 - 0.35 * (q / segs), taper1 = 1 - 0.35 * ((q + 1) / segs);
        const pt = (k, a, tp) => { const pp = PL[k], r = ray[k], mid = (k0 + k1) / 2, shrink = (k - mid) * (1 - tp) * 0.5, kk = Math.round(mid + (k - mid) * tp + shrink * 0); const q2 = PL[Math.max(0, Math.min(n, kk))];
          return [q2[0] - r[0] * R * Math.sin(a), q2[1] - r[1] * R * Math.sin(a), sd * (t + lift + R * (1 - Math.cos(a)))]; };
        const A0 = pt(k0, a0, taper0), A1 = pt(k1, a0, taper0), B0 = pt(k0, a1, taper1), B1 = pt(k1, a1, taper1);
        const am = (a0 + a1) / 2, nrm = N(-ray[k0][0] * Math.sin(am) * 0.7, -ray[k0][1] * Math.sin(am) * 0.7, sd * Math.cos(am));
        const uv0 = wuv(PL[k0]), uv1 = wuv(PL[k1]), dv = (len / segs) / ts;
        quadN(B.wall, [P(A0[0], A0[1], A0[2]), P(A1[0], A1[1], A1[2]), P(B1[0], B1[1], B1[2]), P(B0[0], B0[1], B0[2])], nrm, [[uv0[0], uv0[1] - q * dv], [uv1[0], uv1[1] - q * dv], [uv1[0], uv1[1] - (q + 1) * dv], [uv0[0], uv0[1] - (q + 1) * dv]], [0.9, 0.9, 0.85, 0.85]);
        const off = -0.0012, bk = (v) => P(v[0] - (kind === 0 ? 0 : 0), v[1], v[2] - sd * off * -1);
        const nb = [-nrm[0], -nrm[1], -nrm[2]], sh = (v) => { const o = 0.0012; return P(v[0], v[1], v[2] - sd * o * Math.cos(am)); };
        quadN(core, [sh(A0), sh(A1), sh(B1), sh(B0)], nb, [[0.1, 0.1], [0.13, 0.1], [0.13, 0.13], [0.1, 0.13]], [0.62, 0.62, 0.5, 0.5]); // the paper's pale backing
      }
    }
    // frayed strips hanging down from the top of the tear
    const strips = 2 + (h(base + 50) * 3 | 0);
    for (let f = 0; f < strips; f++) {
      const k = Math.floor(n * (0.3 + h(base + 51 + f) * 0.4)), top = PL[k], w = 0.008 + h(base + 61 + f) * 0.014, len = 0.06 + h(base + 71 + f) * 0.14, sway = (h(base + 81 + f) - 0.5) * 0.03;
      let y0 = top[1], prev = null;
      for (let q = 0; q <= 4; q++) {
        const u = q / 4, y = y0 - len * u, s0 = top[0] + sway * u * u, dd = sd * (t + lift + 0.004 + u * u * 0.025), ww = w * (1 - u * 0.6);
        const cur = [[s0 - ww, y, dd], [s0 + ww, y, dd]];
        if (prev) {
          const nrm = N(0, 0.15, sd), uvA = [top[0] / ts, (y + len / 4) / ts], uvB = [top[0] / ts, y / ts];
          quadN(B.wall, [P(...prev[0]), P(...prev[1]), P(...cur[1]), P(...cur[0])], nrm, [uvA, [uvA[0] + 0.02, uvA[1]], [uvB[0] + 0.02, uvB[1]], uvB], [0.85, 0.85, 0.8, 0.8]);
          const back = (v) => [v[0], v[1], v[2] - sd * 0.001];
          quadN(core, [P(...back(prev[0])), P(...back(prev[1])), P(...back(cur[1])), P(...back(cur[0]))], N(0, 0.15, -sd), [[0.1, 0.1], [0.12, 0.1], [0.12, 0.12], [0.1, 0.12]], [0.55, 0.55, 0.5, 0.5]);
        }
        prev = cur;
      }
    }
  }
}
function flatFace(b, ax, az, bx, bz, nx, nz, y0, y1, ts, k = 0.85) {
  const ua = (nx !== 0 ? az : ax) / ts, ub = (nx !== 0 ? bz : bx) / ts;
  b.quad([ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az], [nx, 0, nz], [[ua, y0 / ts], [ub, y0 / ts], [ub, y1 / ts], [ua, y1 / ts]], [k, k, k, k]);
}
function trimBox(b, x0, z0, x1, z1, h) {
  const c = [0.44, 0.44, 1.08, 1.08], uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
  b.quad([x1, 0, z0], [x0, 0, z0], [x0, h, z0], [x1, h, z0], [0, 0, -1], uv, c);
  b.quad([x0, 0, z1], [x1, 0, z1], [x1, h, z1], [x0, h, z1], [0, 0, 1], uv, c);
  b.quad([x0, 0, z0], [x0, 0, z1], [x0, h, z1], [x0, h, z0], [-1, 0, 0], uv, c);
  b.quad([x1, 0, z1], [x1, 0, z0], [x1, h, z0], [x1, h, z1], [1, 0, 0], uv, c);
  b.quad([x0, h, z0], [x0, h, z1], [x1, h, z1], [x1, h, z0], [0, 1, 0], uv, c);
}
function cylinder(b, ax, ay, az, bx, by, bz, r, col = 0.9) {
  const dir = new THREE.Vector3(bx - ax, by - ay, bz - az), len = dir.length(); dir.normalize();
  const up = Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0), u = new THREE.Vector3().crossVectors(dir, up).normalize(), v = new THREE.Vector3().crossVectors(u, dir);
  const seg = 8;
  for (let s = 0; s < seg; s++) {
    const a0 = (s / seg) * Math.PI * 2, a1 = ((s + 1) / seg) * Math.PI * 2;
    const n0 = u.clone().multiplyScalar(Math.cos(a0)).addScaledVector(v, Math.sin(a0)), n1 = u.clone().multiplyScalar(Math.cos(a1)).addScaledVector(v, Math.sin(a1));
    const p = (n, t) => [ax + dir.x * t * len + n.x * r, ay + dir.y * t * len + n.y * r, az + dir.z * t * len + n.z * r];
    const nm = n0.clone().add(n1).normalize();
    b.quad(p(n0, 0), p(n1, 0), p(n1, 1), p(n0, 1), [nm.x, nm.y, nm.z], [[0, 0], [1, 0], [1, len], [0, len]], [col, col, col, col]);
  }
}

// Detail geometry is deterministic per wall. Boxes, plates and piping share each
// chunk's existing draw batches; none of these occupy walkable cells.
const FULL_UV=[[0,0],[1,0],[1,1],[0,1]];
// a closed box between two corners (x0 < x1 and so on), all faces outward
function box3(b, x0, y0, z0, x1, y1, z1, k = 0.9) {
  const c = [k, k, k, k];
  b.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], FULL_UV, c);
  b.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], FULL_UV, c);
  b.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], FULL_UV, c);
  b.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], FULL_UV, c);
  b.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], FULL_UV, c);
  b.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], FULL_UV, c);
}
// an egg-shaped balloon (stretched sphere)
function balloon(b, cx, cy, cz, r) {
  const S = 8, R = 6, pt = (a, t) => { const st = Math.sin(t), y = Math.cos(t); return [cx + Math.cos(a) * st * r, cy + y * r * (y < 0 ? 1.25 : 1.1), cz + Math.sin(a) * st * r]; };
  for (let q = 0; q < R; q++) for (let p = 0; p < S; p++) {
    const a0 = p / S * 6.2832, a1 = (p + 1) / S * 6.2832, t0 = q / R * Math.PI, t1 = (q + 1) / R * Math.PI;
    const A = pt(a0, t0), Bq = pt(a1, t0), C = pt(a1, t1), D = pt(a0, t1), n = [Math.cos(a0) * Math.sin((t0 + t1) / 2), Math.cos((t0 + t1) / 2), Math.sin(a0) * Math.sin((t0 + t1) / 2)];
    b.quad(D, C, Bq, A, n, FULL_UV, [0.8, 0.8, 1, 1]);
  }
}
// cards of the plant atlas: 0 a big tuft, 1 a small tuft, 2 flowers, 3 ivy (the atlas is 2 x 2)
const PLANT_UV = [[0, 0.5], [0.5, 0.5], [0, 0], [0.5, 0]];
function plantCard(b, x, z, ang, w, h, cell, y0 = 0) {
  const [u, v] = PLANT_UV[cell], ax = Math.cos(ang) * w / 2, az = Math.sin(ang) * w / 2, uv = [[u, v], [u + 0.5, v], [u + 0.5, v + 0.5], [u, v + 0.5]];
  b.quad([x - ax, y0, z - az], [x + ax, y0, z + az], [x + ax, y0 + h, z + az], [x - ax, y0 + h, z - az], [-az, 0, ax], uv, [0.55, 0.55, 1, 1]);
}
function tuft(b, x, z, w, h, cell, rot) { plantCard(b, x, z, rot, w, h, cell); plantCard(b, x, z, rot + Math.PI / 2, w, h, cell); }
// Level 0.1: grass along the foot of the walls, ivy climbing them, tufts and leafy patches across the moss
function overgrow(B, i, j, x0, z0, x1, z1, wE, wW, wN, wS, t, wh) {
  const h = (k) => chash(200 + k, i, j), cs = x1 - x0;
  const sides = [[wE, x1 - t - 0.1, null, 0], [wW, x0 + t + 0.1, null, 1], [wN, null, z1 - t - 0.1, 2], [wS, null, z0 + t + 0.1, 3]];
  for (const [has, wx, wz, k] of sides) {
    if (!has) continue;
    const n = 1 + Math.floor(h(k) * 4);
    for (let q = 0; q < n; q++) {
      const a = 0.15 + h(10 + k * 7 + q) * 0.7, x = wx ?? x0 + a * cs, z = wz ?? z0 + a * cs;
      tuft(B.plant, x, z, 0.7 + h(40 + q + k * 5) * 0.6, 0.45 + h(50 + q + k * 5) * 0.55, h(60 + q) < 0.75 ? 0 : 1, h(70 + q) * 3);
    }
    if (h(80 + k) < 0.42) { // ivy up the wallpaper, flush with the wall
      const a = 0.2 + h(90 + k) * 0.6, w = 1.0 + h(95 + k) * 0.8, hh = 1.2 + h(98 + k) * (wh - 1.3), off = 0.02;
      if (wx != null) { const sx = k === 0 ? -1 : 1, x = wx + 0.1 * (k === 0 ? 1 : -1) + sx * off, z = z0 + a * cs; plantCard(B.plant, x, z, Math.PI / 2, w, hh, 3); }
      else { const z = wz + 0.1 * (k === 2 ? 1 : -1) + (k === 2 ? -off : off), x = x0 + a * cs; plantCard(B.plant, x, z, 0, w, hh, 3); }
    }
  }
  for (let q = 0; q < 3; q++) if (h(110 + q) < 0.55) tuft(B.plant, x0 + cs * (0.2 + h(120 + q) * 0.6), z0 + cs * (0.2 + h(130 + q) * 0.6), 0.5 + h(140 + q) * 0.5, 0.3 + h(150 + q) * 0.4, h(160 + q) < 0.2 ? 2 : 1, h(170 + q) * 3);
  if (h(180) < 0.3) { // a leafy patch spreading over the moss
    const r = 0.6 + h(181) * 0.6, x = x0 + cs * (0.3 + h(182) * 0.4), z = z0 + cs * (0.3 + h(183) * 0.4), a = h(184) * 6.28, ca = Math.cos(a) * r, sa = Math.sin(a) * r, y = 0.015;
    B.bush.quad([x - ca + sa, y, z - sa - ca], [x + ca + sa, y, z + sa - ca], [x + ca - sa, y, z + sa + ca], [x - ca - sa, y, z - sa + ca], [0, 1, 0], FULL_UV, [0.9, 0.9, 0.9, 0.9]);
  }
}
// Level Fun: streamers swagged along the tops of the walls, balloons bunched under the ceiling, presents on the floor
function partyDecor(B, i, j, x0, z0, x1, z1, wE, wW, wN, wS, t, wh) {
  const h = (k) => chash(300 + k, i, j), cs = x1 - x0, col = (k) => B['party' + (Math.floor(h(k) * 5) % 5)];
  const sides = [[wE, 'x', x1 - t - 0.03, -1], [wW, 'x', x0 + t + 0.03, 1], [wN, 'z', z1 - t - 0.03, -1], [wS, 'z', z0 + t + 0.03, 1]];
  sides.forEach(([has, ax, at, nrm], k) => {
    if (!has || h(k) > 0.62) return;
    const b = col(10 + k), seg = 12, sag = 0.25 + h(20 + k) * 0.2;
    for (const [u0, u1] of [[0.04, 0.5], [0.5, 0.96]]) for (let q = 0; q < seg; q++) {
      const ua = u0 + (u1 - u0) * q / seg, ub = u0 + (u1 - u0) * (q + 1) / seg;
      const ya = wh - 0.12 - sag * Math.sin(Math.PI * (ua - u0) / (u1 - u0)), yb = wh - 0.12 - sag * Math.sin(Math.PI * (ub - u0) / (u1 - u0)), w = 0.05;
      const P = (u, y) => ax === 'x' ? [at, y, z0 + u * cs] : [x0 + u * cs, y, at], n = ax === 'x' ? [nrm, 0, 0] : [0, 0, nrm];
      const A = P(ua, ya - w), Bv = P(ub, yb - w), C = P(ub, yb + w), D = P(ua, ya + w);
      if ((ax === 'x') === (nrm > 0)) b.quad(A, Bv, C, D, n, FULL_UV, [0.9, 0.9, 1, 1]); else b.quad(Bv, A, D, C, n, FULL_UV, [0.9, 0.9, 1, 1]);
    }
  });
  if (h(40) < 0.32) { // a bunch of balloons floating against the ceiling, strings hanging down
    const n = 2 + Math.floor(h(41) * 3), bx = x0 + cs * (0.25 + h(42) * 0.5), bz = z0 + cs * (0.25 + h(43) * 0.5);
    for (let q = 0; q < n; q++) {
      const r = 0.17 + h(50 + q) * 0.05, x = bx + (h(60 + q) - 0.5) * 0.55, z = bz + (h(70 + q) - 0.5) * 0.55, y = wh - r * 1.25 - 0.03;
      balloon(col(80 + q), x, y, z, r); cylinder(B.pipe, x, y - r * 1.25, z, bx + (h(90 + q) - 0.5) * 0.2, 1.0 + h(95 + q) * 0.4, bz, 0.004, 0.6);
    }
  }
  if (h(100) < 0.12) { // a present
    const s = 0.22 + h(101) * 0.18, x = x0 + cs * (0.2 + h(102) * 0.6), z = z0 + cs * (0.2 + h(103) * 0.6), a = col(104), r = col(105);
    box3(a, x - s, 0, z - s, x + s, s * 1.5, z + s, 0.95);
    box3(r, x - s - 0.005, 0, z - 0.03, x + s + 0.005, s * 1.5 + 0.005, z + 0.03, 1); box3(r, x - 0.03, 0, z - s - 0.005, x + 0.03, s * 1.5 + 0.005, z + s + 0.005, 1);
  }
  if (h(110) < 0.18) { // a lone balloon on the carpet, as if someone let go of it
    const x = x0 + cs * (0.2 + h(111) * 0.6), z = z0 + cs * (0.2 + h(112) * 0.6), r = 0.18; balloon(col(113), x, r * 1.25, z, r);
  }
}
// Level 4: the office, mostly empty (white walls, blue-grey carpet). The odd room holds a cubicle in one corner (partitions, a desk, a monitor, a chair), more hold a water cooler
// or a filing cabinet against a wall. Everything stays out of the middle of the room and away from the crawl holes,
// so the routes between rooms (and the thing that walks them) are never blocked.
const officeCache = new Map();
function officeLayout(i, j) {
  const key = (i + 40000) * 80000 + (j + 40000);
  let o = officeCache.get(key); if (o) return o;
  o = { cube: null, desk: null, sofa: null, cooler: null, cabinet: null, boxes: [] };
  if (L.office && !nearStart(i, j) && !nearExit(i, j) && !pillar(i, j) && !pitCell(i, j)) {
    const cs = L.cs, x0 = i * cs, z0 = j * cs, x1 = x0 + cs, z1 = z0 + cs, q = Math.floor(chash(401, i, j) * 4), sx = q & 1, sz = q >> 1;
    const X = (l) => (sx ? x1 - l : x0 + l), Z = (l) => (sz ? z1 - l : z0 + l);
    const box = (a, b, c, d) => [Math.min(X(a), X(c)), Math.min(Z(b), Z(d)), Math.max(X(a), X(c)), Math.max(Z(b), Z(d))];
    const r = chash(400, i, j);
    const ws = [[edge(0, i, j), 0], [edge(0, i - 1, j), 1], [edge(1, i, j), 2], [edge(1, i, j - 1), 3]].filter((w) => w[0]).map((w) => w[1]);
    const against = (hw, hd) => { const d = ws[Math.floor(chash(404, i, j) * ws.length) % ws.length], w = cs / 2 - 0.11 - hd, u = (chash(405, i, j) - 0.5) * 0.5, mx = x0 + cs / 2, mz = z0 + cs / 2, v = d < 2 ? { x: mx + (d ? -w : w), z: mz + u, d } : { x: mx + u, z: mz + (d === 2 ? w : -w), d }; const [a, b] = d < 2 ? [hd, hw] : [hw, hd]; o.boxes.push([v.x - a, v.z - b, v.x + a, v.z + b]); return v; };
    if (!software && ws.length && r < 0.2) o.desk = against(0.95, 0.51); // Theo and Emery's desk, chair, cooler and sofa (props.js)
    else if (!software && ws.length && r > 0.94) o.sofa = against(0.8, 0.62);
    else if (r < 0.12) { // the archive's Level 4 is mostly empty offices: only the odd cubicle is left
      const S = 1.3, n = 0.14, pt = 0.05;
      o.cube = { X, Z, box, S, n, pt, sx, sz };
      o.boxes.push(box(n, n, n + pt, n + S), box(n, n, n + S, n + pt), box(n + S - pt, n, n + S, n + S * 0.5), box(n + pt, n + pt, n + pt + 0.64, n + S - 0.04));
    } else if (r < 0.36) {
      o.cooler = { x: X(0.32), z: Z(0.32), d: sx ? 0 : 1 };
      o.boxes.push([o.cooler.x - 0.2, o.cooler.z - 0.2, o.cooler.x + 0.2, o.cooler.z + 0.2]);
    } else if (r < 0.72) {
      const t = 0.11, side = [[edge(0, i, j), 0], [edge(0, i - 1, j), 1], [edge(1, i, j), 2], [edge(1, i, j - 1), 3]].filter((w) => w[0]);
      if (side.length) {
        const w = side[Math.floor(chash(402, i, j) * side.length) % side.length][1], u = 0.55 + chash(403, i, j) * (cs - 1.6), d = 0.5, hw = 0.25;
        const b = w === 0 ? [x1 - t - d, z0 + u - hw, x1 - t, z0 + u + hw] : w === 1 ? [x0 + t, z0 + u - hw, x0 + t + d, z0 + u + hw] : w === 2 ? [x0 + u - hw, z1 - t - d, x0 + u + hw, z1 - t] : [x0 + u - hw, z0 + t, x0 + u + hw, z0 + t + d];
        o.cabinet = { b, w }; o.boxes.push(b);
      }
    }
  }
  officeCache.set(key, o); return o;
}
const officeBoxes = (i, j) => officeLayout(i, j).boxes;
function officeDecor(B, i, j, x0, z0, x1, z1, wE, wW, wN, wS, t, wh, items) {
  const o = officeLayout(i, j), h = (k) => chash(420 + k, i, j), cs = x1 - x0;
  const bx = (b, a, y0, c, y1, mat, k = 0.9) => { const [p, q, r, s] = b; box3(mat, p, y0, q, r, y1, s, k); };
  if (o.cube) {
    const { box, S, n, pt, X, Z } = o.cube, ph = 1.38, dx = n + pt, mz = n + S / 2;
    bx(box(n, n, n + pt, n + S), 0, 0, 0, ph, B.off0); bx(box(n, n, n + S, n + pt), 0, 0, 0, ph, B.off0); bx(box(n + S - pt, n, n + S, n + S * 0.5), 0, 0, 0, ph, B.off0);
    for (const b of [box(n - 0.01, n - 0.01, n + pt + 0.01, n + S), box(n, n - 0.01, n + S + 0.01, n + pt + 0.01)]) bx(b, 0, ph, 0, ph + 0.03, B.off3, 0.8); // aluminium caps
    bx(box(dx, dx, dx + 0.64, n + S - 0.04), 0, 0.72, 0, 0.75, B.off1); // desk top
    bx(box(dx + 0.58, dx, dx + 0.6, n + S - 0.04), 0, 0.08, 0, 0.72, B.off1, 0.6); // modesty panel
    bx(box(dx + 0.1, mz - 0.03, dx + 0.16, mz + 0.03), 0, 0.75, 0, 0.86, B.off2); // monitor stand
    bx(box(dx + 0.08, mz - 0.26, dx + 0.14, mz + 0.26), 0, 0.84, 0, 1.17, B.off2); // monitor
    const on = h(0) < 0.55; bx(box(dx + 0.14, mz - 0.235, dx + 0.145, mz + 0.235), 0, 0.865, 0, 1.15, on ? B.screen : B.off2, 0.5);
    bx(box(dx + 0.3, mz - 0.2, dx + 0.45, mz + 0.2), 0, 0.75, 0, 0.77, B.off2, 0.7); // keyboard
    bx(box(dx + 0.05, n + S - 0.32, dx + 0.45, n + S - 0.12), 0, 0, 0, 0.42, B.off3, 0.7); // the computer under the desk
    if (h(1) < 0.7) bx(box(dx + 0.22, mz + 0.34, dx + 0.3, mz + 0.42), 0, 0.75, 0, 0.85, B.off5); // a mug
    if (h(2) < 0.6) bx(box(dx + 0.15, mz - 0.55, dx + 0.45, mz - 0.33), 0, 0.75, 0, 0.77, B.off5, 1); // paperwork
    // the chair, pushed back and turned a little, as if someone just stood up
    const cx = X(dx + 0.98 + h(3) * 0.2), cz = Z(mz + (h(4) - 0.5) * 0.3), a = (h(5) - 0.5) * 1.2, ca = Math.cos(a), sa = Math.sin(a);
    box3(B.off2, cx - 0.23, 0.44, cz - 0.23, cx + 0.23, 0.5, cz + 0.23);
    const bxp = cx + (o.cube.sx ? -1 : 1) * 0.22 * ca, bzp = cz + 0.22 * sa;
    box3(B.off2, bxp - 0.04, 0.52, bzp - 0.2, bxp + 0.04, 0.98, bzp + 0.2);
    cylinder(B.off3, cx, 0.08, cz, cx, 0.44, cz, 0.025, 0.8);
    for (let k = 0; k < 5; k++) { const ang = k * 1.2566 + a; cylinder(B.off2, cx, 0.06, cz, cx + Math.cos(ang) * 0.28, 0.03, cz + Math.sin(ang) * 0.28, 0.02, 0.7); }
  }
  if (o.cooler && software) {
    const { x, z } = o.cooler;
    box3(B.off3, x - 0.17, 0, z - 0.17, x + 0.17, 0.95, z + 0.17);
    box3(B.off2, x - 0.07, 0.62, z - 0.18, x + 0.07, 0.7, z - 0.16, 0.7); // taps
    cylinder(B.off4, x, 0.95, z, x, 1.4, z, 0.15, 1); cylinder(B.off4, x, 1.4, z, x, 1.47, z, 0.06, 1);
    const key = `${LID}:${i}:${j}:cooler`;
    if (!picked.has(key)) items.push(makeItem('water', x, 0, z + (z > z0 + cs / 2 ? -0.42 : 0.42), key));
  }
  if (o.cabinet) {
    const [a, b, c, d] = o.cabinet.b, w = o.cabinet.w;
    box3(B.off3, a, 0, b, c, 1.32, d);
    for (let k = 0; k < 4; k++) { const y = 0.12 + k * 0.31; // drawer handles on the front face
      if (w === 0) box3(B.off2, a - 0.02, y + 0.18, (b + d) / 2 - 0.07, a, y + 0.21, (b + d) / 2 + 0.07);
      else if (w === 1) box3(B.off2, c, y + 0.18, (b + d) / 2 - 0.07, c + 0.02, y + 0.21, (b + d) / 2 + 0.07);
      else if (w === 2) box3(B.off2, (a + c) / 2 - 0.07, y + 0.18, b - 0.02, (a + c) / 2 + 0.07, y + 0.21, b);
      else box3(B.off2, (a + c) / 2 - 0.07, y + 0.18, d, (a + c) / 2 + 0.07, y + 0.21, d + 0.02);
    }
  }
  // loose paper on the carpet
  const np = h(10) < 0.45 ? 1 + Math.floor(h(11) * 4) : 0;
  for (let k = 0; k < np; k++) {
    const px = x0 + cs * (0.15 + h(20 + k) * 0.7), pz = z0 + cs * (0.15 + h(30 + k) * 0.7), ang = h(40 + k) * 6.28, ca = Math.cos(ang) * 0.15, sa = Math.sin(ang) * 0.15, y = 0.006 + k * 0.001;
    B.off5.quad([px - ca + sa * 1.3, y, pz - sa - ca * 1.3], [px + ca + sa * 1.3, y, pz + sa - ca * 1.3], [px + ca - sa * 1.3, y, pz + sa + ca * 1.3], [px - ca - sa * 1.3, y, pz - sa + ca * 1.3], [0, 1, 0], FULL_UV, [0.85, 0.85, 0.85, 0.85]);
  }
}
// Level !: hospital handrails on both walls, and a closed door every other bay (they never open)
function hallwayDecor(B, i, x0, z0, x1, z1, t, wh) {
  for (const [z, nz] of [[z0 + t + 0.07, 1], [z1 - t - 0.07, -1]]) {
    cylinder(B.steel, x0, 0.92, z, x1, 0.92, z, 0.025, 0.85);
    const bz = z - nz * 0.04; box3(B.steel, x0 + 0.4, 0.86, Math.min(z, bz) - 0.01, x0 + 0.45, 0.94, Math.max(z, bz) + 0.01);
  }
  if (i >= 1 && i % 2 === 1) {
    const side = Math.floor(i / 2) % 2 ? 1 : -1, zf = side > 0 ? z1 - t : z0 + t, d = 0.04, xm = x0 + (x1 - x0) / 2;
    const za = side > 0 ? zf - d : zf, zb = side > 0 ? zf : zf + d;
    box3(B.door, xm - 0.55, 0, za, xm + 0.55, 2.15, zb, 0.85);                       // the door
    box3(B.steel, xm - 0.65, 0, Math.min(za, zb) - 0.01, xm - 0.55, 2.25, Math.max(za, zb) + 0.01); // frame
    box3(B.steel, xm + 0.55, 0, Math.min(za, zb) - 0.01, xm + 0.65, 2.25, Math.max(za, zb) + 0.01);
    box3(B.steel, xm - 0.65, 2.15, Math.min(za, zb) - 0.01, xm + 0.65, 2.25, Math.max(za, zb) + 0.01);
    const wz = side > 0 ? za - 0.003 : zb + 0.003; box3(B.pipe, xm - 0.18, 1.35, Math.min(wz, wz + side * -0.004), xm + 0.18, 1.85, Math.max(wz, wz + side * -0.004), 0.1); // its little dark window
    cylinder(B.steel, xm + 0.38, 1.0, side > 0 ? za - 0.06 : zb + 0.06, xm + 0.38, 1.0, side > 0 ? za : zb, 0.03, 0.9);  // handle
  }
}
// Level !: what's been left in the hallway. Beds, carts and piles of chairs, each about a metre square
function junkPile(B, i, mx, mz, pr) {
  const kind = Math.floor(chash(210, i, 0) * 3), r = pr * 0.96;
  if (kind === 0) { // a hospital bed shoved across the hall
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { cylinder(B.steel, mx + sx * (r - 0.06), 0.08, mz + sz * (r - 0.06), mx + sx * (r - 0.06), 0.5, mz + sz * (r - 0.06), 0.025, 0.8); box3(B.pipe, mx + sx * (r - 0.06) - 0.05, 0, mz + sz * (r - 0.06) - 0.03, mx + sx * (r - 0.06) + 0.05, 0.1, mz + sz * (r - 0.06) + 0.03, 0.3); }
    box3(B.steel, mx - r, 0.48, mz - r, mx + r, 0.55, mz + r, 0.8);
    box3(B.sheet, mx - r + 0.03, 0.55, mz - r + 0.03, mx + r - 0.03, 0.72, mz + r - 0.03, 0.95);
    box3(B.sheet, mx - r + 0.08, 0.72, mz - 0.25, mx - r + 0.45, 0.8, mz + 0.25, 1); // pillow
    box3(B.steel, mx - r, 0.5, mz - r, mx - r + 0.05, 1.15, mz + r, 0.8); // headboard
  } else if (kind === 1) { // a steel cart with drawers
    box3(B.steel, mx - r * 0.9, 0.12, mz - r * 0.7, mx + r * 0.9, 0.95, mz + r * 0.7, 0.85);
    for (let q = 0; q < 3; q++) box3(B.pipe, mx - r * 0.85, 0.25 + q * 0.23, mz + r * 0.7, mx + r * 0.85, 0.27 + q * 0.23, mz + r * 0.71, 0.3);
    box3(B.steel, mx - r, 0.95, mz - r * 0.8, mx + r, 0.99, mz + r * 0.8, 1);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box3(B.pipe, mx + sx * r * 0.8 - 0.05, 0, mz + sz * r * 0.6 - 0.05, mx + sx * r * 0.8 + 0.05, 0.12, mz + sz * r * 0.6 + 0.05, 0.25);
  } else { // waiting-room chairs, piled up
    for (let q = 0; q < 3; q++) {
      const ox = (chash(220 + q, i, 0) - 0.5) * 0.4, oz = (chash(230 + q, i, 0) - 0.5) * 0.4, y = q * 0.42, s = 0.24;
      box3(B.door, mx + ox - s, y + 0.4, mz + oz - s, mx + ox + s, y + 0.45, mz + oz + s, 0.8);
      box3(B.door, mx + ox - s, y + 0.45, mz + oz + s - 0.04, mx + ox + s, y + 0.85, mz + oz + s, 0.8);
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) cylinder(B.steel, mx + ox + sx * (s - 0.03), y, mz + oz + sz * (s - 0.03), mx + ox + sx * (s - 0.03), y + 0.4, mz + oz + sz * (s - 0.03), 0.015, 0.8);
    }
  }
}
const fill4=x=>[x,x,x,x];
function utilityWall(B,axis,i,j,cs,t,wh,items){
  const h=k=>chash(k+axis*81,i,j);
  const side=h(165)<.5?-1:1;
  const nx=axis===0?side:0,nz=axis===1?side:0;
  const x=axis===0?(i+1)*cs:(i+.5)*cs,z=axis===1?(j+1)*cs:(j+.5)*cs;
  const pt=(u,y,d)=>[x+nz*u+nx*(t+d),y,z-nx*u+nz*(t+d)];
  const face=(bucket,u,y,w,r,d,k)=>bucket.quad(pt(u-w/2,y-r/2,d),pt(u+w/2,y-r/2,d),pt(u+w/2,y+r/2,d),pt(u-w/2,y+r/2,d),[nx,0,nz],FULL_UV,fill4(k));
  function plate(mat,u,y,w,r,d){
    face(B.pipe,u+.002,y-.005,w+.011,r+.012,.004,.19);
    for(const a of [-1,1]){
      const b=u+w*a/2,c=y-r/2,e=y+r/2;
      B.pipe.quad(pt(b,c,.001),pt(b,c,d),pt(b,e,d),pt(b,e,.001),[a*nz,0,-a*nx],FULL_UV,fill4(.63));
    }
    B.pipe.quad(pt(u-w/2,y+r/2,d),pt(u+w/2,y+r/2,d),pt(u+w/2,y+r/2,0),pt(u-w/2,y+r/2,0),[0,1,0],FULL_UV,fill4(1));
    face(B[mat],u,y,w,r,d,1);
  }
  const u=cs*(.29+h(167)*.07)*(h(166)>.5?1:-1),r=h(168);
  if(LV===0 && r<.49)plate('outlet',u,.34,.104,.161,.012);
  if((LV===0&&r>.938)||(LV===1&&r>.68)||(LV===2&&r>.88)){
    const y=1.37,sz=LV===0 ? .34:LV===2 ? .46:.57;
    plate('cabinet',u,y,sz,sz*1.24,.079);
    if(items){const c=pt(u+sz*.32,y,.079);items.push(makeItem('breaker',c[0],y,c[2],'brk'+axis+'_'+i+'_'+j,Math.atan2(nx,nz)));} // the breaker can be thrown (E)
    const end=wh-.04;
    for(const k of [-.075,.075]){
      const a=pt(u+k,y+sz*.62,.044),b=pt(u+k,end,.044);
      cylinder(B.pipe,...a,...b,.019,1.35);
      for(let v=y+sz*.62+.08;v<end;v+=.62)cylinder(B.pipe,...pt(u+k,v,.044),...pt(u+k,v+.033,.044),.029,.4);
    }
  }
  if(LV===0&&r>.65&&r<.78)plate('louver',u,wh-.35,.56,.26,.023);
  if(LV===0&&!L.lightsOut&&items&&h(175)<.13&&!(r>.938)){ // a light switch for this room, by the opening
    const su=-u*.85,sy=1.22,c=pt(su,sy,.012);
    face(B.tbar,su,sy,.075,.118,.008,.95);
    for(const a of [-1,1])B.tbar.quad(pt(su+a*.0375,sy-.059,.001),pt(su+a*.0375,sy-.059,.008),pt(su+a*.0375,sy+.059,.008),pt(su+a*.0375,sy+.059,.001),[a*nz,0,-a*nx],FULL_UV,fill4(.7));
    items.push(makeItem('switch',c[0],sy,c[2],'sw'+axis+'_'+i+'_'+j,Math.atan2(nx,nz)));
    items[items.length-1].cell=[axis===0?i+(nx>0?1:0):i,axis===1?j+(nz>0?1:0):j];
  }
  if(LV===0&&L.wall==='wallpaper'&&h(171)<.2){ // a strip of wallpaper (one 53 cm roll) letting go from the top: bare drywall behind it, the strip curling out and over
    const pu=-u*.6+(h(172)-.5)*.6,w=.53,len=.55+h(173)*.9,ya=wh-.06-len,top=wh-.06;
    face(B.ceil,pu,ya+len/2,w,len,.0015,.62);
    const seg=7,curl=.35+h(174)*.4,P=s=>{const a=s*Math.PI*curl;return[ya+Math.sin(a)*len/(Math.PI*curl)*1.0,(1-Math.cos(a))*len/(Math.PI*curl)*.9+.003];};
    for(let k=0;k<seg;k++){
      const [y0,d0]=P(k/seg),[y1,d1]=P((k+1)/seg),v0=k/seg*len/1.15,v1=(k+1)/seg*len/1.15,uw=w/1.15;
      B.wall.quad(pt(pu-w/2,y0,d0),pt(pu+w/2,y0,d0),pt(pu+w/2,y1,d1),pt(pu-w/2,y1,d1),[nx,0,nz],[[0,v0],[uw,v0],[uw,v1],[0,v1]],fill4(.95-k*.03)); // printed side
      B.ceil.quad(pt(pu+w/2,y0,d0-.002),pt(pu-w/2,y0,d0-.002),pt(pu-w/2,y1,d1-.002),pt(pu+w/2,y1,d1-.002),[-nx,0,-nz],[[0,0],[.22,0],[.22,.06],[0,.06]],fill4(.45)); // paper backing
    }
  }
  if(LV===1&&h(160)>.7) {
    const u0=cs*.25;
    for(let k=0;k<2;k++)cylinder(B.pipe,...pt(-u0*2,wh-.31-k*.18,.09),...pt(u0*2,wh-.31-k*.18,.09),.057,1.24-k*.5);
  }
  if(LV===2 && h(161)>.5){
    const y=wh-.42;
    cylinder(B.pipe,...pt(-cs/2,y,.09),...pt(cs/2,y,.09),.045,.82);
    for(const u of [-.68,.68])cylinder(B.pipe,...pt(u-.04,y,.09),...pt(u+.04,y,.09),.056,1.38);
  }
  if(LV===0 && h(170)<.31)face(B.leak,(h(171)-.5)*1.5,wh*.5,1.6+h(173)*.9,wh-.02,.0065,1);
}
// where a cell's ceiling is missing a tile (the same place ceilingDetails hangs the fallen one)
function ceilHole(i,j,x0,z0){ return chash(120,i,j)<.09 ? {x:x0+.9,z:z0+(chash(127,i,j)<.5 ? .9:2.7)} : null; }
// the suspended ceiling's T-bar grid: 24 mm painted steel on a 600 mm module, hanging just below the tiles.
// Each cell lays the lines on its own west and south edges and between, so neighbours never double up; a light fixture interrupts it.
function ceilingGrid(B,i,j,x0,z0,wh,li,cs){
  // one long bar per grid line, broken only by the light fixture (its own frame carries on the line). Just the bottom
  // face: the 11 mm sides can't be seen from the floor, and leaving them out keeps the grid to about 30 triangles a cell.
  const W=.012,y=wh-.013,n=Math.round(cs/.6),x1=x0+cs,z1=z0+cs,c=[.95,.95,.95,.95];
  const lx0=x0+1.2,lx1=x0+2.4,lz0=z0+1.8,lz1=z0+2.4;
  const run=(a,b,fixed,alongX)=>{ // a..b along the bar, at the fixed coordinate across it
    const P=(u,v)=>alongX?[u,y,v]:[v,y,u];
    B.tbar.quad(P(a,fixed-W),P(b,fixed-W),P(b,fixed+W),P(a,fixed+W),[0,-1,0],FULL_UV,c);
  };
  const seg=(a,b,fixed,alongX,lo,hi,inside)=>{ if(inside&&b>lo&&a<hi){ if(lo>a)run(a,lo,fixed,alongX); if(b>hi)run(hi,b,fixed,alongX); } else run(a,b,fixed,alongX); };
  for(let k=0;k<n;k++){
    const zz=z0+k*.6; seg(x0,x1,zz,true,lx0,lx1,li&&zz>lz0+.01&&zz<lz1-.01);   // lines across x
    const xx=x0+k*.6; seg(z0,z1,xx,false,lz0,lz1,li&&xx>lx0+.01&&xx<lx1-.01);  // lines across z
  }
}
// The Underlot is a parking structure: each pillar wears a chipped hazard band and a stencilled bay number,
// downstand beams run between the pillar lines, and worn paint marks the aisles and bays on the floor
function underlotPillar(B,i,j,mx,mz,pr,wh){
  const e=pr+.012,x0=mx-e,x1=mx+e,z0=mz-e,z1=mz+e,h=1.05,per=2*e/1; // hazard stripes run around the column, about 0.5 m a repeat
  const c=[.55,.55,1,1];
  B.hazard.quad([x1,0,z0],[x0,0,z0],[x0,h,z0],[x1,h,z0],[0,0,-1],[[0,0],[per,0],[per,h/.25],[0,h/.25]],c);
  B.hazard.quad([x0,0,z1],[x1,0,z1],[x1,h,z1],[x0,h,z1],[0,0,1],[[0,0],[per,0],[per,h/.25],[0,h/.25]],c);
  B.hazard.quad([x0,0,z0],[x0,0,z1],[x0,h,z1],[x0,h,z0],[-1,0,0],[[0,0],[per,0],[per,h/.25],[0,h/.25]],c);
  B.hazard.quad([x1,0,z1],[x1,0,z0],[x1,h,z0],[x1,h,z1],[1,0,0],[[0,0],[per,0],[per,h/.25],[0,h/.25]],c);
  B.hazard.quad([x0,h,z0],[x0,h,z1],[x1,h,z1],[x1,h,z0],[0,1,0],FULL_UV,fill4(.8));
  const n=Math.floor(chash(140,i,j)*16),u0=(n%4)/4,v0=1-(Math.floor(n/4)+1)/4,uv=[[u0+.01,v0+.06],[u0+.24,v0+.06],[u0+.24,v0+.19],[u0+.01,v0+.19]],y0=2.05,y1=2.45,f=e+.002;
  B.stencil.quad([mx+.42,y0,mz-f],[mx-.42,y0,mz-f],[mx-.42,y1,mz-f],[mx+.42,y1,mz-f],[0,0,-1],uv,fill4(1));
  B.stencil.quad([mx-.42,y0,mz+f],[mx+.42,y0,mz+f],[mx+.42,y1,mz+f],[mx-.42,y1,mz+f],[0,0,1],uv,fill4(1));
  B.stencil.quad([mx-f,y0,mz-.42],[mx-f,y0,mz+.42],[mx-f,y1,mz+.42],[mx-f,y1,mz-.42],[-1,0,0],uv,fill4(1));
  B.stencil.quad([mx+f,y0,mz+.42],[mx+f,y0,mz-.42],[mx+f,y1,mz-.42],[mx+f,y1,mz+.42],[1,0,0],uv,fill4(1));
}
function underlotDecor(B,i,j,x0,z0,x1,z1,wE,wW,wN,wS,t,wh){
  const mx=(x0+x1)/2,mz=(z0+z1)/2,bw=.17,bd=.34,yb=wh-bd,ts=4;
  const beam=(ax,az,bx,bz)=>{ // a downstand beam: two sides and a soffit, in the ceiling's concrete
    B.ceil.quad([ax,yb,az],[bx,yb,az],[bx,yb,bz],[ax,yb,bz],[0,-1,0],[[ax/ts,az/ts],[bx/ts,az/ts],[bx/ts,bz/ts],[ax/ts,bz/ts]],[.8,.8,.8,.8]);
    if(bz-az<bx-ax){ B.ceil.quad([bx,yb,az],[ax,yb,az],[ax,wh,az],[bx,wh,az],[0,0,-1],[[bx/ts,0],[ax/ts,0],[ax/ts,bd/ts],[bx/ts,bd/ts]],[.85,.85,.5,.5]); B.ceil.quad([ax,yb,bz],[bx,yb,bz],[bx,wh,bz],[ax,wh,bz],[0,0,1],[[ax/ts,0],[bx/ts,0],[bx/ts,bd/ts],[ax/ts,bd/ts]],[.85,.85,.5,.5]); }
    else { B.ceil.quad([ax,yb,az],[ax,yb,bz],[ax,wh,bz],[ax,wh,az],[-1,0,0],[[az/ts,0],[bz/ts,0],[bz/ts,bd/ts],[az/ts,bd/ts]],[.85,.85,.5,.5]); B.ceil.quad([bx,yb,bz],[bx,yb,az],[bx,wh,az],[bx,wh,bz],[1,0,0],[[bz/ts,0],[az/ts,0],[az/ts,bd/ts],[bz/ts,bd/ts]],[.85,.85,.5,.5]); }
  };
  if(!(j&1))beam(x0,mz-bw,x1,mz+bw);
  if(!(i&1))beam(mx-bw,z0,mx+bw,z1);
  // floor paint: a dashed yellow line down the aisles, white bay lines off the pillar rows
  const y=.004,lane=(ax,az,bx,bz,white)=>{const v0=white?.04:.54,v1=white?.46:.96;B.lane.quad([ax,y,bz],[bx,y,bz],[bx,y,az],[ax,y,az],[0,1,0],[[0,v0],[(bx-ax+bz-az)/2.4,v0],[(bx-ax+bz-az)/2.4,v1],[0,v1]],fill4(1));};
  if(j&1){ for(let k=0;k<2;k++){const a=x0+.4+k*2.5;lane(a,mz-.06,a+1.6,mz+.06,false);} }
  if(warehouse(i,j)) return; // the warehouse floor has no parking bays
  if(!(j&1)&&chash(141,i,j)<.8){ for(const xx of [x0+.05,mx+.05]) for(const s of [-1,1]){const za=s<0?mz-2.35:mz+.75,zb=za+1.6;lane(xx-.06,za,xx+.06,zb,true);} }
}
function ceilingDetails(B,i,j,x0,z0,wh,hole) {
  const r=chash(120,i,j);
  if(hole){ // the void above a missing tile: the slab, a flex duct and a sheet-metal trunk, a hanger wire, in the dark
    const {x,z}=hole,h=.3,top=wh+.62,k=.16,kk=.3;
    B.pipe.quad([x-h,top,z-h],[x+h,top,z-h],[x+h,top,z+h],[x-h,top,z+h],[0,-1,0],FULL_UV,[k*.6,k*.6,k*.6,k*.6]);
    B.ceil.quad([x-h,wh,z-h],[x+h,wh,z-h],[x+h,top,z-h],[x-h,top,z-h],[0,0,1],[[0,0],[.25,0],[.25,.25],[0,.25]],[kk,kk,k*.5,k*.5]);
    B.ceil.quad([x+h,wh,z+h],[x-h,wh,z+h],[x-h,top,z+h],[x+h,top,z+h],[0,0,-1],[[0,0],[.25,0],[.25,.25],[0,.25]],[kk,kk,k*.5,k*.5]);
    B.ceil.quad([x-h,wh,z+h],[x-h,wh,z-h],[x-h,top,z-h],[x-h,top,z+h],[1,0,0],[[0,0],[.25,0],[.25,.25],[0,.25]],[kk,kk,k*.5,k*.5]);
    B.ceil.quad([x+h,wh,z-h],[x+h,wh,z+h],[x+h,top,z+h],[x+h,top,z-h],[-1,0,0],[[0,0],[.25,0],[.25,.25],[0,.25]],[kk,kk,k*.5,k*.5]);
    const sag=chash(128,i,j)*.08;
    for(let s=0;s<6;s++){const t0=s/6,t1=(s+1)/6,yy=t=>wh+.36-sag*4*t*(1-t);cylinder(B.pipe,x-h+t0*2*h,yy(t0),z-.05,x-h+t1*2*h,yy(t1),z-.05,.12,.26);}
    box3(B.pipe,x-h,wh+.44,z+.1,x+h,wh+.58,z+.28,.22);
    cylinder(B.pipe,x+.18,wh+.02,z+.05,x+.18,top,z+.05,.003,.4);
  }
  const x=x0+.9,z=z0+(chash(127,i,j)<.5 ? .9:2.7);
  const plate=(bucket,w,d,y,k)=>bucket.quad([x-w,y,z-d],[x+w,y,z-d],[x+w,y,z+d],[x-w,y,z+d],[0,-1,0],FULL_UV,fill4(k));
  if(r>.34)return;
  if(r>.09){plate(B.pipe,.307,.307,wh-.01,.34);plate(B.louver,.29,.29,wh-.015,1.27);return;}
  // A fallen acoustic tile and the loose lead underneath it.
  const y=wh-.024,drop=.12+chash(121,i,j)*.27;
  B.ceil.quad([x-.28,y,z-.28],[x+.28,y,z-.28],[x+.28,y-drop,z+.11],[x-.28,y-drop,z+.11],
    [0,-.89,-.46],[[.01,.01],[.24,.01],[.24,.24],[.01,.24]],[.29,.35,.88,.95]);
  cylinder(B.pipe,x-.28,y-drop,z+.11,x+.28,y-drop,z+.11,.008,.64);
  if(r<.065) {
    const cable=t=>[x-.22+.45*t,wh-.026-(drop+.21)*4*t*(1-t),z+.20+.035*Math.sin(3.14*t)];
    for(let k=0;k<9;k++)cylinder(B.pipe,...cable(k/9),...cable((k+1)/9),.007,.065);
  }
}
function dampDecal(){
  const c=cnv(512,512),g=c.getContext('2d'),data=g.createImageData(512,512);
  for(let x=0;x<512;x++){
    const dx=x/512,falloff=Math.max(0,1-4*(dx-.5)**2);
    const streak=vnoise(x*.13,0,473,100)**6;
    for(let y=0;y<512;y++){
      const ny=y/512,noise=fbm(x/108,y/118,509,7,4);
      const front=.33*falloff*falloff+.15*(noise-.5)+.07*streak-ny;
      const bottom=ny-1+.23*falloff*noise;
      const wet=smooth(Math.max(front,bottom)*36);
      const rim=Math.max(0,1-Math.abs(Math.max(front,bottom))*188);
      const a=(wet*(.23+noise*.23)+rim*.45+.31*streak*Math.max(0,.9-ny))*falloff;
      const k=(y*512+x)*4;
      data.data[k]=74;data.data[k+1]=48;data.data[k+2]=15;
      data.data[k+3]=Math.round(255*a*(.86+.34*ihash(x,y,467)));
    }
  }
  g.putImageData(data,0,0);return tex(c);
}

/* ================= baked lighting ================= */
// light bounced off the floor (k: how much comes back) and the walls' color that tints the light filling the room
const BOUNCE = [
  { k: 0.43, floor: [0.75, 0.62, 0.32], wall: [1.0, 0.92, 0.55], fill: 0.14 },
  { k: 0.35, floor: [0.6, 0.62, 0.64], wall: [0.7, 0.74, 0.78], fill: 0.1 },
  { k: 0.4, floor: [0.55, 0.32, 0.16], wall: [0.7, 0.42, 0.24], fill: 0.12 },
  { k: 0.45, floor: [0.85, 0.95, 0.97], wall: [0.85, 0.95, 0.97], fill: 0.15 },
  { k: 0, floor: [1, 1, 1], wall: [1, 1, 1], fill: 0 },
];
function lightsForBake(i, j) {
  if (L.run) return RUNL.bakeLights(i, j);
  const cs = L.cs, P = L.bake, cx = (i + 0.5) * cs, cz = (j + 0.5) * cs;
  if (abyss(i, j)) return mod(i, 3) === 0 && mod(j, 3) === 0 ? [{ x: cx, y: HIGH - 0.3, z: cz, I: 1.1, R: 32, r0: 11, noLos: true, col: P.col }] : [];
  const li = lightIn(i, j); if (!li || li.off) return [];
  const v = LV===0 ? ((i===0&&j===0)?1.21:.49+1.04*chash(37,i,j)) : .55+.9*chash(37,i,j), warm = (chash(38, i, j) - 0.5) * 0.16;
  const lamp = { x: cx, y: (LV === 1 ? L.wh - 0.45 : L.wh - 0.05), z: cz+(LV===0 ? .3:0), I: P.I * v * (li.flicker ? 0.6 : 1) * (skylight(i, j) ? 1.7 : 1), R: P.R, r0: P.r0, col: [P.col[0] * (1 + warm), P.col[1], P.col[2] * (1 - warm)] };
  const fa = BOUNCE[LV].floor, bounce = { x: cx, y: 0.04, z: cz, I: lamp.I * BOUNCE[LV].k, R: P.R * 0.8, r0: P.r0 * 1.6, col: [lamp.col[0] * fa[0], lamp.col[1] * fa[1], lamp.col[2] * fa[2]], bounce: true };
  return [lamp, bounce];
}
const RUN_BOUNCE = { k: 0.3, floor: [0.7, 0.7, 0.7], wall: [0.85, 0.86, 0.86], fill: 0.1 };
function makeBaker(i0, j0, full = !GI.st.on) { // full: with the old estimate of bounced light added in; otherwise only what comes straight from the lamps (gi.js traces the rest)
  const BO = L.run ? RUN_BOUNCE : BOUNCE[LV];
  const cs = L.cs, P = L.bake, m = Math.ceil(Math.max(P.R, LV === 3 ? 38 : 0) / cs) + 1, bucket = new Map();
  for (let i = i0 - m; i < i0 + N + m; i++) for (let j = j0 - m; j < j0 + N + m; j++) { const ls = lightsForBake(i, j); if (ls.length) bucket.set(i * 100003 + j, ls); }
  const mm = Math.ceil(Math.max(P.R, LV === 3 ? 38 : 0) / cs);
  let holes = false; for (let i = i0 - 2; i < i0 + N + 2 && !holes; i++) for (let j = j0 - 2; j < j0 + N + 2; j++) if (closet(i, j)) { holes = true; break; } // only bother with the 3D test near a torn hole
  return (px, py, pz, nx, ny, nz) => {
    const am = full ? P.amb : 0; let r = am * P.col[0], g = am * P.col[1], b = am * P.col[2], fr = 0, fg = 0, fb = 0;
    const ci = Math.floor(px / cs), cj = Math.floor(pz / cs);
    for (let i = ci - mm; i <= ci + mm; i++) for (let j = cj - mm; j <= cj + mm; j++) {
      const ls = bucket.get(i * 100003 + j); if (!ls) continue;
      for (const l of ls) {
        const dx = l.x - px, dy = l.y - py, dz = l.z - pz, d = Math.hypot(dx, dy, dz);
        if (d > l.R) continue;
        if (l.bounce && !full) continue;
        const wrap = !full ? Math.max(0, (dx * nx + dy * ny + dz * nz) / (d || 1)) : (LV===0 ? .145:.3)+(LV===0 ? .855:.7)*Math.max(0, (dx * nx + dy * ny + dz * nz) / (d || 1));
        if (!l.noLos && !losFast(px, pz, l.x, l.z) && !(holes && py < HOLE_H && losBake(px, py, pz, l.x, l.y, l.z))) continue;
        if (l.bounce && ny > 0.5) continue; // the floor doesn't light itself
        const k = (l.I / (1 + (d / l.r0) * (d / l.r0))) * smooth(1 - d / l.R) * wrap;
        r += k * l.col[0]; g += k * l.col[1]; b += k * l.col[2];
        if (!l.bounce && full) { const f = k * BO.fill; fr += f * BO.wall[0]; fg += f * BO.wall[1]; fb += f * BO.wall[2]; }
      }
    }
    // light that has bounced off the walls fills in the room, tinted their color; corners get less of everything
    const ao = full ? cornerShade(px, py, pz, nx, ny, nz) : 1;
    r = (r + fr) * ao; g = (g + fg) * ao; b = (b + fb) * ao;
    const face=ny>.85?1:ny<-.85?-1:0;
    // A moving person sees actual light pools. Keep the ceiling darker than the
    // paper below it. Water stains on the carpet follow the room, not the tile UV.
    let scale=1;
    if(LV===0){
      const blot=face===1?cnoise(px*.45,pz*.45,276):.5;
      const patch=1-.39*smooth((blot-.53)*4);
      scale=(face===-1 ? .64:face===1?1.09:.90)*patch;
    }
    return [Math.min(r*scale, 2.0), Math.min(g*scale, 2.0), Math.min(b*scale, 2.0)];
  };
}
// darker where walls meet each other, the floor and the ceiling (light has fewer ways to reach a corner)
function cornerShade(px, py, pz, nx, ny, nz) {
  if (LV === 3 && py < -0.2) return 1;
  const cs = L.cs, t = LV === 2 ? 0.16 : 0.11, ci = Math.floor(px / cs), cj = Math.floor(pz / cs);
  let near = 99;
  const walls = [];
  if (edge(0, ci, cj)) walls.push(Math.abs((ci + 1) * cs - t - px)); if (edge(0, ci - 1, cj)) walls.push(Math.abs(px - (ci * cs + t)));
  if (edge(1, ci, cj)) walls.push(Math.abs((cj + 1) * cs - t - pz)); if (edge(1, ci, cj - 1)) walls.push(Math.abs(pz - (cj * cs + t)));
  let k = 1;
  for (const d of walls) { if (d > 0.02) { k *= .62 + .38 * smooth(d / 1.02); near = Math.min(near, d); } } // a wall the vertex isn't on
  const toFloor = py - floorAt(px, pz), toCeil = L.wh - py;
  if (Math.abs(ny) < 0.5) { k *= 0.78 + 0.22 * smooth(toFloor / 0.7); k *= .64 + .36 * smooth(toCeil / .58); } // walls: darker at the bottom and top edge
  return k;
}


/* ================= Level 94: the clay town ================= */
const _va = new THREE.Vector3(), _vb = new THREE.Vector3(), _vn = new THREE.Vector3();
// a flat quad (or a triangle, with the last two corners equal), turned to face along hint, textured from its own plane
function face(b, P, hint, ts = 1.4, uvo = null) {
  const [p0, p1, p2] = P;
  _va.set(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]); _vb.set(p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]); _vn.crossVectors(_va, _vb).normalize();
  let Q = P, U = uvo;
  if (_vn.x * hint[0] + _vn.y * hint[1] + _vn.z * hint[2] < 0) { Q = [P[0], P[3], P[2], P[1]]; _vn.negate(); if (uvo) U = [uvo[0], uvo[3], uvo[2], uvo[1]]; }
  const ax = Math.abs(_vn.x), ay = Math.abs(_vn.y), az = Math.abs(_vn.z);
  if (!U) U = Q.map((p) => ay > 0.7 ? [p[0] / ts, p[2] / ts] : ax > az ? [p[2] / ts, p[1] / ts] : [p[0] / ts, p[1] / ts]);
  b.quad(Q[0], Q[1], Q[2], Q[3], [_vn.x, _vn.y, _vn.z], U, [1, 1, 1, 1]);
}
// a lumpy ball of plasticine (the same corner always gets the same bump, so there are no cracks)
function blob(b, cx, cy, cz, rx, ry, rz, k, detail = 1) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position;
  const v = (n) => { const x = p.getX(n), y = p.getY(n), z = p.getZ(n), w = 1 + (ihash(Math.round(x * 40) + k, Math.round(y * 40) * 3 + Math.round(z * 40) * 7, 97) - 0.5) * 0.24; return [cx + x * rx * w, cy + y * ry * w, cz + z * rz * w]; };
  for (let n = 0; n < p.count; n += 3) {
    const a = v(n), c = v(n + 1), d = v(n + 2);
    _va.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]); _vb.set(d[0] - a[0], d[1] - a[1], d[2] - a[2]); _vn.crossVectors(_va, _vb).normalize();
    b.quad(a, c, d, d, [_vn.x, _vn.y, _vn.z], [[0, 0], [1, 0], [1, 1], [1, 1]], [1, 1, 1, 1]);
  }
  g.dispose();
}
function tree94(B, x, z, i, j) {
  const h = 1.6 + chash(159, i, j) * 0.6;
  cylinder(B.bark, x, 0, z, x, h, z, 0.17, 1);
  blob(B.leaf, x, h + 0.85, z, 1.25, 1.05, 1.25, i * 31 + j);
  blob(B.leaf, x + 0.55, h + 0.3, z + 0.35, 0.75, 0.6, 0.75, i * 17 + j * 3);
}
const WIN_UV = [[0, 0], [1, 0], [1, 1], [0, 1]];
function town94(B, i, j, x0, z0, x1, z1, t, wh, pr) {
  const cs = L.cs, xm = (x0 + x1) / 2, zm = (z0 + z1) / 2;
  if (house(i, j)) {
    // a gable roof with an overhang, the two triangle ends filled in with siding
    const rh = 1.5 + chash(152, i, j) * 0.6, o = 0.35, eave = wh - 0.08;
    if (chash(153, i, j) < 0.5) {
      face(B.roof, [[x0 - o, eave, z1 + o], [x1 + o, eave, z1 + o], [x1 + o, wh + rh, zm], [x0 - o, wh + rh, zm]], [0, 1, 1]);
      face(B.roof, [[x1 + o, eave, z0 - o], [x0 - o, eave, z0 - o], [x0 - o, wh + rh, zm], [x1 + o, wh + rh, zm]], [0, 1, -1]);
      for (const [x, sx] of [[x1 + t, 1], [x0 - t, -1]]) face(B.wall, [[x, wh, z0 - t], [x, wh, z1 + t], [x, wh + rh, zm], [x, wh + rh, zm]], [sx, 0, 0]);
    } else {
      face(B.roof, [[x1 + o, eave, z0 - o], [x1 + o, eave, z1 + o], [xm, wh + rh, z1 + o], [xm, wh + rh, z0 - o]], [1, 1, 0]);
      face(B.roof, [[x0 - o, eave, z1 + o], [x0 - o, eave, z0 - o], [xm, wh + rh, z0 - o], [xm, wh + rh, z1 + o]], [-1, 1, 0]);
      for (const [z, sz] of [[z1 + t, 1], [z0 - t, -1]]) face(B.wall, [[x0 - t, wh, z], [x1 + t, wh, z], [xm, wh + rh, z], [xm, wh + rh, z]], [0, 0, sz]);
    }
    // a window on the outside of each wall that isn't the doorway or shared with the house next door (they light up at night)
    const door = houseDoor(i, j);
    for (const [side, ni, nj] of [[0, 1, 0], [1, -1, 0], [2, 0, 1], [3, 0, -1]]) {
      if (side === door || house(i + ni, j + nj)) continue;
      const w = 0.6, y0 = 1.15, y1 = 2.1, e = t + 0.025;
      if (ni) { const x = ni > 0 ? x1 + e : x0 - e; face(B.win, [[x, y0, zm - w], [x, y0, zm + w], [x, y1, zm + w], [x, y1, zm - w]], [ni, 0, 0], 1, WIN_UV); }
      else { const z = nj > 0 ? z1 + e : z0 - e; face(B.win, [[xm - w, y0, z], [xm + w, y0, z], [xm + w, y1, z], [xm - w, y1, z]], [0, 0, nj], 1, WIN_UV); }
    }
    return;
  }
  if (pr) { tree94(B, xm, zm, i, j); return; }
  const r = chash(156, i, j);
  if (r < 0.12) { // bushes
    const bx = x0 + 0.9 + chash(157, i, j) * (cs - 1.8), bz = z0 + 0.9 + chash(158, i, j) * (cs - 1.8);
    blob(B.leaf, bx, 0.3, bz, 0.62, 0.45, 0.62, i * 7 + j); blob(B.leaf, bx + 0.45, 0.24, bz + 0.25, 0.42, 0.34, 0.42, i * 7 + j + 3);
  } else if (r < 0.17) { // a street lamp, lit after dark
    const lx = x0 + 0.5, lz = z0 + 0.5;
    cylinder(B.paint, lx, 0, lz, lx, 3.1, lz, 0.06, 0.35); blob(B.glow, lx, 3.28, lz, 0.22, 0.24, 0.22, 5, 1);
  } else if (r < 0.23) { // a picket fence along the south side of the cell
    const z = z0 + 0.3;
    for (let x = x0 + 0.35; x < x1 - 0.25; x += 0.34) cylinder(B.paint, x, 0, z, x, 0.85, z, 0.045, 1);
    cylinder(B.paint, x0 + 0.3, 0.35, z, x1 - 0.3, 0.35, z, 0.035, 0.95); cylinder(B.paint, x0 + 0.3, 0.68, z, x1 - 0.3, 0.68, z, 0.035, 0.95);
  } else if (r < 0.26) { // a mailbox
    cylinder(B.bark, xm + 1.4, 0, zm + 1.4, xm + 1.4, 1.0, zm + 1.4, 0.05, 1); blob(B.roof, xm + 1.4, 1.12, zm + 1.4, 0.18, 0.15, 0.3, 3, 1);
  } else if (r < 0.33) { // a patch of flowers
    for (let k = 0; k < 7; k++) { const fx = xm - 1.2 + chash(160 + k, i, j) * 2.4, fz = zm - 1.2 + chash(167 + k, i, j) * 2.4; cylinder(B.leaf, fx, 0, fz, fx, 0.36, fz, 0.016, 1); blob(k % 2 ? B.roof : B.paint, fx, 0.42, fz, 0.09, 0.07, 0.09, k, 0); }
  }
}

/* ================= chunks ================= */
const N = 8; // cells per chunk side
const chunks = new Map();
let worldGroup = new THREE.Group(); scene.add(worldGroup);
// light beam size per level: top radius, bottom radius, height, squash (strip lights are long and thin)
const BEAM = [{ rt: 0.45, rb: 1.5, h: 2.5, flat: 0.6, s: 0.07 }, { rt: 1.0, rb: 2.2, h: 3.4, flat: 0.32, s: 0.09 }, { rt: 0.09, rb: 0.9, h: 1.35, flat: 1, s: 0.1 }, { rt: 1.6, rb: 2.6, h: 7, flat: 0.55, s: 0.035 }, { rt: 0.5, rb: 1.5, h: 2.5, flat: 0.6, s: 0.05 }];
let lightList = [], itemList = [], picked = new Set(), exitObj = null;
function buildChunk(cx, cz) { const g = buildChunkGen(cx, cz); let r; do r = g.next(); while (!r.done); return r.value; }
function* buildChunkGen(cx, cz) {
  const cs = L.cs, wh = L.wh, t = LV === 2 ? 0.16 : 0.11, ts = LV === 1 ? 4 : LV === 2 ? 2 : LV === 3 ? 1.6 : LV === 4 ? 1.4 : L.wall === 'wallpaper' ? 1.15 : 2.45; // wallpaper at its real print size: stripes about 17 cm wide
  const B = { road: new Builder(), white: new Builder(), iron: new Builder(), chrome: new Builder(), paint0: new Builder(), paint1: new Builder(), paint2: new Builder(), paint3: new Builder(), glass: new Builder(), tyre: new Builder(), milk: new Builder(), crate: new Builder(), pole: new Builder(), horn: new Builder(), stone: new Builder(), almond: new Builder(), rug: new Builder(), enamel: new Builder(), wood: new Builder(), sheetW: new Builder(), quilt: new Builder(), mirror: new Builder(), shade: new Builder(), books: new Builder(), plank: new Builder(), sign: new Builder(), red: new Builder(), rubber: new Builder(), cloth: new Builder(), veneer: new Builder(), spill: new Builder(), blood: new Builder(), paintR: new Builder(), green: new Builder(), yellow: new Builder(), plant: new Builder(), bush: new Builder(), steel: new Builder(), sheet: new Builder(), door: new Builder(), party0: new Builder(), party1: new Builder(), party2: new Builder(), party3: new Builder(), party4: new Builder(), off0: new Builder(), off1: new Builder(), off2: new Builder(), off3: new Builder(), off4: new Builder(), off5: new Builder(), screen: new Builder(), outlet:new Builder(), louver:new Builder(), tbar:new Builder(), hazard:new Builder(), stencil:new Builder(), lane:new Builder(), dust:new Builder(), cabinet:new Builder(), leak:new Builder(), roof: new Builder(), bark: new Builder(), leaf: new Builder(), paint: new Builder(), win: new Builder(), glow: new Builder(), wall: new Builder(), floor: new Builder(), ceil: new Builder(), trim: new Builder(), light: new Builder(), pipe: new Builder(), arrow: new Builder(), water: new Builder(), deep: new Builder() };
  const words = [];
  const grp = new THREE.Group(), lights = [], items = [];
  const i0 = cx * N, j0 = cz * N;
  for (let i = i0; i < i0 + N; i++) { yield 0; for (let j = j0; j < j0 + N; j++) { // pauses after each row of cells when built a slice at a time
    if (abyss(i, j)) { buildAbyssCell(B, i, j, i * cs, j * cs, (i + 1) * cs, (j + 1) * cs, lights); continue; }
    if (L.run && !RUNL.isPath(i, j)) { runOuterWalls(B, i, j, t, ts, cs, wh); continue; } // Level !: the solid round the route only shows the faces that look into it
    const x0 = i * cs, z0 = j * cs, x1 = x0 + cs, z1 = z0 + cs, pool = poolCell(i, j), fy = pool ? -0.9 : 0;
    // floor with darker edges where walls meet it
    const wE = edge(0, i, j), wW = edge(0, i - 1, j), wN = edge(1, i, j), wS = edge(1, i, j - 1);
    const pit = pitCell(i, j);
    const xs = [x0, x0 + 0.38, (x0+x1)/2, x1 - 0.38, x1], zs = [z0, z0 + 0.38, (z0+z1)/2, z1 - 0.38, z1];
    const hole = LV === 0 ? ceilHole(i, j, x0, z0) : null; // a missing ceiling tile: cut out, so you see up into the void above
    if (hole) { for (const v of [hole.x - 0.3, hole.x + 0.3]) if (!xs.includes(v)) xs.push(v); for (const v of [hole.z - 0.3, hole.z + 0.3]) if (!zs.includes(v)) zs.push(v); xs.sort((a, b) => a - b); zs.sort((a, b) => a - b); }
    if (pit) { for (const v of [pit.x0, pit.x1]) if (!xs.includes(v)) xs.push(v); for (const v of [pit.z0, pit.z1]) if (!zs.includes(v)) zs.push(v); xs.sort((a, b) => a - b); zs.sort((a, b) => a - b); }
    const nx_ = xs.length - 1, nz_ = zs.length - 1;
    const onPit = (a, c) => pit && xs[a] >= pit.x0 && xs[a] <= pit.x1 && zs[c] >= pit.z0 && zs[c] <= pit.z1;
    const shade = (a, c) => { let s = 1; if (a === 0 && wW) s = 0.6; if (a === nx_ && wE) s = 0.6; if (c === 0 && wS) s = Math.min(s, 0.6); if (c === nz_ && wN) s = Math.min(s, 0.6); if (onPit(a, c)) s = Math.min(s, 0.45); return s; };
    const fts = LV === 0 ? 1.6 : LV === 2 ? 1 : ts;
    for (let a = 0; a < nx_; a++) for (let c = 0; c < nz_; c++) {
      const xa = xs[a], xb = xs[a + 1], za = zs[c], zb = zs[c + 1];
      if (!(pit && xa >= pit.x0 && xb <= pit.x1 && za >= pit.z0 && zb <= pit.z1))
      B.floor.quad([xa, fy, zb], [xb, fy, zb], [xb, fy, za], [xa, fy, za], [0, 1, 0], [[xa / fts, zb / fts], [xb / fts, zb / fts], [xb / fts, za / fts], [xa / fts, za / fts]], [shade(a, c + 1), shade(a + 1, c + 1), shade(a + 1, c), shade(a, c)], [x0 + cs / 2, z0 + cs / 2]);
      const cts = LV === 0 ? 2.4 : ts;
      const inHole = hole && xa >= hole.x - 0.301 && xb <= hole.x + 0.301 && za >= hole.z - 0.301 && zb <= hole.z + 0.301;
      if ((LV !== 4 || house(i, j)) && !inHole) B.ceil.quad([xa, wh, za], [xb, wh, za], [xb, wh, zb], [xa, wh, zb], [0, -1, 0], [[xa / cts, za / cts], [xb / cts, za / cts], [xb / cts, zb / cts], [xa / cts, zb / cts]], [shade(a, c) * 0.9 + 0.05, shade(a + 1, c) * 0.9 + 0.05, shade(a + 1, c + 1) * 0.9 + 0.05, shade(a, c + 1) * 0.9 + 0.05], [x0 + cs / 2, z0 + cs / 2]);
    }
    if (pool) {
      // pool walls and water surface
      const sd = poolSteps(i, j);
      for (const [ni, nj, ax, az, bx, bz, nx, nz] of [[1, 0, x1, z0, x1, z1, -1, 0], [-1, 0, x0, z1, x0, z0, 1, 0], [0, 1, x1, z1, x0, z1, 0, -1], [0, -1, x0, z0, x1, z0, 0, 1]]) {
        if (poolCell(i + ni, j + nj)) continue;
        if ((ni === 1 ? 0 : ni === -1 ? 1 : nj === 1 ? 2 : 3) === sd) poolStepsGeo(B, sd, x0, z0, x1, z1, ts); else wallFace(B.floor, ax, az, bx, bz, nx, nz, -0.9, 0, ts);
      }
      B.water.quad([x0, -0.15, z1], [x1, -0.15, z1], [x1, -0.15, z0], [x0, -0.15, z0], [0, 1, 0], [[x0 / 6, z1 / 6], [x1 / 6, z1 / 6], [x1 / 6, z0 / 6], [x0 / 6, z0 / 6]], [1, 1, 1, 1]);
    }
    // walls on the east and north sides of this cell (each edge belongs to exactly one cell)
    if (pit) { // the shaft: dark sides dropping away, and nothing at the bottom you can see
      const { x0: P0, z0: Q0, x1: P1, z1: Q1 } = pit, D = pit.giant ? -26 : -6, sh = pit.giant ? (y) => 0.42 * Math.max(0, 1 + y / 7) ** 1.6 : (y) => 0.35 * Math.max(0, 1 + y / 2.2); // a giant shaft's walls stay visible a long way down before the dark takes them
      const side = (ax, az, bx, bz, nx, nz) => {
        if (pit.giant && pitCell(i - (nx > 0 ? 1 : 0) + (nx < 0 ? 1 : 0), j - (nz > 0 ? 1 : 0) + (nz < 0 ? 1 : 0))) return; /* open onto the next pit cell */
        // the broken floor: the slab's cut face catches the light, then the shaft drops away into the dark
        B.ceil.quad([ax, -0.26, az], [bx, -0.26, bz], [bx, 0, bz], [ax, 0, az], [nx, 0, nz], [[ax / 2 + az / 2, 0], [bx / 2 + bz / 2, 0], [bx / 2 + bz / 2, 0.13], [ax / 2 + az / 2, 0.13]], [0.5, 0.5, 0.75, 0.75]);
        for (const [ya, yb] of (pit.giant ? [[D, -7], [-7, -4.5], [-4.5, -2.6], [-2.6, -1.2], [-1.2, -0.26]] : [[D, -2.2], [-2.2, -0.7], [-0.7, -0.26]])) B.trim.quad([ax, ya, az], [bx, ya, bz], [bx, yb, bz], [ax, yb, az], [nx, 0, nz], [[0, 0], [1, 0], [1, 1], [0, 1]], [sh(ya), sh(ya), sh(yb), sh(yb)]);
        if (pit.giant) { // the floor covering torn off ragged at the lip, a little of it hanging over
          const len = Math.hypot(bx - ax, bz - az), segs = Math.max(2, Math.round(len / 0.45));
          for (let k = 0; k < segs; k++) { const t0 = k / segs, t1 = (k + 1) / segs, o = 0.03 + chash(470 + k, i + (nx | 0) * 7, j + (nz | 0) * 7) * 0.09, dr = 0.02 + o * 0.4;
            const p0 = [ax + (bx - ax) * t0, az + (bz - az) * t0], p1 = [ax + (bx - ax) * t1, az + (bz - az) * t1];
            quadN(B.floor, [[p0[0], 0.003, p0[1]], [p1[0], 0.003, p1[1]], [p1[0] + nx * o, -dr, p1[1] + nz * o], [p0[0] + nx * o, -dr, p0[1] + nz * o]], [0, 1, 0], [[p0[0] / 1.6, p0[1] / 1.6], [p1[0] / 1.6, p1[1] / 1.6], [(p1[0] + nx * o) / 1.6, (p1[1] + nz * o) / 1.6], [(p0[0] + nx * o) / 1.6, (p0[1] + nz * o) / 1.6]], [0.8, 0.8, 0.45, 0.45]); }
        }
      };
      side(P0, Q0, P1, Q0, 0, 1); side(P1, Q1, P0, Q1, 0, -1); side(P0, Q1, P0, Q0, 1, 0); side(P1, Q0, P1, Q1, -1, 0);
      B.trim.quad([P0, D, Q1], [P1, D, Q1], [P1, D, Q0], [P0, D, Q0], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], [0, 0, 0, 0]);
    }
    if (flooded(i, j)) B.water.quad([x0, 0.055, z1], [x1, 0.055, z1], [x1, 0.055, z0], [x0, 0.055, z0], [0, 1, 0], [[x0 / 6, z1 / 6], [x1 / 6, z1 / 6], [x1 / 6, z0 / 6], [x0 / 6, z0 / 6]], [1, 1, 1, 1]);
    // walls on the east and north sides; some have a crawl hole at the foot, with a lintel above it and rubble around it
    const hw = HOLE_W / 2;
    if (wE) {
      if (crawlHole(0, i, j) && LV !== 4) ripHole(B, 0, x1, z0 - t, z1 + t, z0 + cs / 2, t, wh, ts, i, j);
      else if (crawlHole(0, i, j)) {
        const zm = z0 + cs / 2;
        wallBox(B.wall, x1 - t, z0 - t, x1 + t, zm - hw, 0, wh, ts); wallBox(B.wall, x1 - t, zm + hw, x1 + t, z1 + t, 0, wh, ts);
        flatFace(B.wall, x1 - t, zm - hw, x1 - t, zm + hw, -1, 0, HOLE_H, wh, ts); flatFace(B.wall, x1 + t, zm + hw, x1 + t, zm - hw, 1, 0, HOLE_H, wh, ts);
        B.wall.quad([x1 - t, HOLE_H, zm - hw], [x1 + t, HOLE_H, zm - hw], [x1 + t, HOLE_H, zm + hw], [x1 - t, HOLE_H, zm + hw], [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], [0.45, 0.45, 0.45, 0.45]);
        if (LV <= 1) for (const [za, zb] of [[z0 - t, zm - hw], [zm + hw, z1 + t]]) { trimBox(B.trim, x1 - t - 0.02, za, x1 - t, zb, 0.12); trimBox(B.trim, x1 + t, za, x1 + t + 0.02, zb, 0.12); }
        for (let k = 0; k < 4; k++) { const rx = x1 + (chash(160 + k, i, j) - 0.5) * 0.9, rz = zm + (k < 2 ? -1 : 1) * (hw + 0.05 + chash(165 + k, i, j) * 0.2), r = 0.03 + chash(170 + k, i, j) * 0.05; trimBox(B.trim, rx - r, rz - r, rx + r, rz + r, r * 1.2); }
      } else { wallBox(B.wall, x1 - t, z0 - t, x1 + t, z1 + t, 0, wh, ts); if (LV <= 1) { trimBox(B.trim, x1 - t - 0.02, z0 - t, x1 - t, z1 + t, 0.12); trimBox(B.trim, x1 + t, z0 - t, x1 + t + 0.02, z1 + t, 0.12); } }
    }
    if (!wE && archEdge(0, i, j)) archWall(B, 0, x1, z0, z1, t, wh, ts);
    if (!wN && archEdge(1, i, j)) archWall(B, 1, z1, x0, x1, t, wh, ts);
    if (wN && rackEdge(1, i, j)) rackRow(B, x0, x1, z1, i, j);
    else if (wN) {
      if (crawlHole(1, i, j) && LV !== 4) ripHole(B, 1, z1, x0 - t, x1 + t, x0 + cs / 2, t, wh, ts, i, j);
      else if (crawlHole(1, i, j)) {
        const xm = x0 + cs / 2;
        wallBox(B.wall, x0 - t, z1 - t, xm - hw, z1 + t, 0, wh, ts); wallBox(B.wall, xm + hw, z1 - t, x1 + t, z1 + t, 0, wh, ts);
        flatFace(B.wall, xm + hw, z1 - t, xm - hw, z1 - t, 0, -1, HOLE_H, wh, ts); flatFace(B.wall, xm - hw, z1 + t, xm + hw, z1 + t, 0, 1, HOLE_H, wh, ts);
        B.wall.quad([xm - hw, HOLE_H, z1 - t], [xm + hw, HOLE_H, z1 - t], [xm + hw, HOLE_H, z1 + t], [xm - hw, HOLE_H, z1 + t], [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], [0.45, 0.45, 0.45, 0.45]);
        if (LV <= 1) for (const [xa, xb] of [[x0 - t, xm - hw], [xm + hw, x1 + t]]) { trimBox(B.trim, xa, z1 - t - 0.02, xb, z1 - t, 0.12); trimBox(B.trim, xa, z1 + t, xb, z1 + t + 0.02, 0.12); }
        for (let k = 0; k < 4; k++) { const rz = z1 + (chash(160 + k, i, j) - 0.5) * 0.9, rx = xm + (k < 2 ? -1 : 1) * (hw + 0.05 + chash(165 + k, i, j) * 0.2), r = 0.03 + chash(170 + k, i, j) * 0.05; trimBox(B.trim, rx - r, rz - r, rx + r, rz + r, r * 1.2); }
      } else { wallBox(B.wall, x0 - t, z1 - t, x1 + t, z1 + t, 0, wh, ts); if (LV <= 1) { trimBox(B.trim, x0 - t, z1 - t - 0.02, x1 + t, z1 - t, 0.12); trimBox(B.trim, x0 - t, z1 + t, x1 + t, z1 + t + 0.02, 0.12); } }
    }
    if (LV === 2) {
      if(wE && chash(40,i,j)<.7)for(const offset of [.24,cs-.24]){
        const x=x1-t-.12,y=wh-.25;
        cylinder(B.pipe,x,y,z0+offset-.03,x,y,z0+offset+.03,.095,1.64);
        cylinder(B.pipe,x,y,z0+offset+.034,x,y,z0+offset+.044,.099,.28);
      }
      if (wE && chash(40, i, j) < 0.7) cylinder(B.pipe, x1 - t - 0.12, wh - 0.25, z0, x1 - t - 0.12, wh - 0.25, z1, 0.08);
      if (wN && chash(41, i, j) < 0.7) cylinder(B.pipe, x0, wh - 0.35, z1 - t - 0.14, x1, wh - 0.35, z1 - t - 0.14, 0.11, 0.8);
      if (chash(42, i, j) < 0.15) cylinder(B.pipe, x0 + 0.3, 0, z0 + 0.3, x0 + 0.3, wh, z0 + 0.3, 0.07, 0.7);
      // pipes under the ceiling, so you walk beneath them: long runs along x that pass through the walls, and short ones
      // bridging walled tunnels wall to wall. they rest just above the wall pipes, and none hangs lower than L.overhead
      // below the ceiling (the monster is sized to fit under that). built in pieces so the baked lamp light reaches the middle
      const gap = 0.025, rMax = (L.overhead - gap) / 2, cuts = [[0, cs / 2], [cs / 2, cs]];
      const pipeX = (o, r, col) => { for (const [a, b] of cuts) cylinder(B.pipe, x0 + a, wh - gap - r, z0 + o, x0 + b, wh - gap - r, z0 + o, r, col); };
      const pipeZ = (o, r, col) => { for (const [a, b] of cuts) cylinder(B.pipe, x0 + o, wh - gap - r, z0 + a, x0 + o, wh - gap - r, z0 + b, r, col); };
      const exitHere = i === exitCell.i && j === exitCell.j;
      if (!exitHere && chash(47, 0, j) < 0.4 && chash(48, Math.floor(i / 4), j) < 0.75) {
        const o = (chash(45, 0, j) < 0.5 ? 0.24 : 0.76) * cs;
        pipeX(o, rMax - chash(44, 0, j) * 0.015, 0.75);
        if (chash(46, 0, j) < 0.45) pipeX(o + (o < cs / 2 ? 0.19 : -0.19), 0.042, 0.6);
      } else if (!exitHere && chash(43, i, j) < 0.6) {
        const o = (chash(45, i, j) < 0.5 ? 0.24 : 0.76) * cs, r = rMax - chash(44, i, j) * 0.015;
        if (wW && wE) pipeX(o, r, 0.75); else if (wS && wN) pipeZ(o, r, 0.75);
      }
    }
    const pr = pillar(i, j);
    if (LV === 4) { town94(B, i, j, x0, z0, x1, z1, t, wh, pr); MOTION.decor(B, i, j); }
    else if (pr && L.run) junkPile(B, i, x0 + cs / 2, z0 + cs / 2, pr);
    else if (pr && LV === 2) boiler(B, x0 + cs / 2, z0 + cs / 2, wh, i, j);
    else if (pr) { const mx = x0 + cs / 2, mz = z0 + cs / 2; wallBox(B.wall, mx - pr, mz - pr, mx + pr, mz + pr, fy, wh, ts);
      if (LV === 0)trimBox(B.trim,mx-pr-.019,mz-pr-.019,mx+pr+.019,mz+pr+.019,.12);
      if (LV === 1) underlotPillar(B, i, j, mx, mz, pr, wh); }
    if(LV===1)underlotDecor(B,i,j,x0,z0,x1,z1,wE,wW,wN,wS,t,wh);
    if(LV===0){ceilingDetails(B,i,j,x0,z0,wh,hole);ceilingGrid(B,i,j,x0,z0,wh,lightIn(i,j),cs);}
    if(LV!==3 && LV!==4 && !L.run) {
      if(wE)utilityWall(B,0,i,j,cs,t,wh,items);
      if(wN && !rackEdge(1,i,j))utilityWall(B,1,i,j,cs,t,wh,items);
    }
    if (LV === 0 && !L.run) { // doorways
      if (!wE) { const P = portal(0, i, j); if (P) doorWall(B, 0, x1, z0, z1, t, wh, ts, P); }
      if (!wN) { const P = portal(1, i, j); if (P) doorWall(B, 1, z1, x0, x1, t, wh, ts, P); }
    }
    if (LV === 2) for (const [kind, has] of [[0, wE], [1, wN]]) if (has && chash(94 + kind, i, j) < 0.07 && !crawlHole(kind, i, j)) tunnelDoor(B, kind, i, j, x0, z0, x1, z1, t);
    if (LID === 5) overgrow(B, i, j, x0, z0, x1, z1, wE, wW, wN, wS, t, wh);
    if (LID === 6) partyDecor(B, i, j, x0, z0, x1, z1, wE, wW, wN, wS, t, wh);
    if (L.office) officeDecor(B, i, j, x0, z0, x1, z1, wE, wW, wN, wS, t, wh, items);
    if (L.run) { const ri = []; RUNL.decor(B, i, j, lights, ri, picked, grp); for (const d of ri) items.push(makeItem(d.type, d.x, 0, d.z, d.key)); }
    // ceiling lights
    const li = lightIn(i, j);
    if (li) {
      const bulb = LID === 5, mx = x0 + cs / 2, mz = z0 + cs / 2 + (LV===0 && !bulb ? .3:0), hw = bulb ? 0.09 : LV === 1 ? 1.1 : LV === 2 ? 0.12 : skylight(i, j) ? 1.3 : 0.6, hd = bulb ? 0.09 : LV === 1 ? 0.12 : LV === 2 ? 0.12 : skylight(i, j) ? 1.3 : 0.3, ly = bulb ? wh - 0.55 : LV === 1 ? wh - 0.45 : wh - 0.015;
      if (bulb) { cylinder(B.pipe, mx, ly + 0.05, mz, mx, wh, mz, 0.008, 0.3); trimBox(B.pipe, mx - 0.05, mz - 0.05, mx + 0.05, mz + 0.05, 0); }
      if(LV===0 && !bulb) {
        const a=hw+.035,b=hd+.035,y=ly+.005;
        B.tbar.quad([mx-a,y,mz-b],[mx+a,y,mz-b],[mx+a,y,mz+b],[mx-a,y,mz+b],[0,-1,0],
          [[0,0],[1,0],[1,1],[0,1]],[.62,.62,.62,.62]);
        // the door frame's lip stands a little proud of the lens
        for (const [ax, az, bx, bz, nx, nz] of [[mx - a, mz - b, mx + a, mz - b, 0, -1], [mx + a, mz + b, mx - a, mz + b, 0, 1], [mx - a, mz + b, mx - a, mz - b, -1, 0], [mx + a, mz - b, mx + a, mz + b, 1, 0]])
          B.tbar.quad([ax, y - 0.022, az], [bx, y - 0.022, bz], [bx, y, bz], [ax, y, az], [nx, 0, nz], FULL_UV, [.7, .7, .5, .5]);
      }
      const start = B.light.c.length;
      const k = li.off ? 0.05 : 1;
      B.light.quad([mx - hw, ly, mz - hd], [mx + hw, ly, mz - hd], [mx + hw, ly, mz + hd], [mx - hw, ly, mz + hd], [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], [k, k, k, k]);
      if (LV === 1) { cylinder(B.pipe, mx - 0.8, ly, mz, mx - 0.8, wh, mz, 0.015, 0.5); cylinder(B.pipe, mx + 0.8, ly, mz, mx + 0.8, wh, mz, 0.015, 0.5); }
      lights.push({ i, j, x: mx, y: ly - 0.1, z: mz, off: li.off, flicker: li.flicker, start, count: 4, phase: chash(34, i, j) * 100, level: k });
    }
    // the same arrow painted on the floor, pointing along the shortest way out (needs two straight steps that way)
    if (LV !== 3 && !L.run && !pool && chash(60, i, j) < (LV === 2 ? 0.035 : LV === 1 ? 0.06 : 0.05) && Math.hypot(exitCell.i - i, exitCell.j - j) > 3) {
      const d0 = exitSteps(i, j);
      if (d0 > 2) for (const [di, dj] of chash(61, i, j) < 0.5 ? [[1, 0], [0, 1], [-1, 0], [0, -1]] : [[0, -1], [-1, 0], [0, 1], [1, 0]]) {
        if (!open(i, j, di, dj) || exitSteps(i + di, j + dj) !== d0 - 1 || !towardExit(i, j, di, dj)) continue;
        if (!open(i + di, j + dj, di, dj) || exitSteps(i + 2 * di, j + 2 * dj) !== d0 - 2) continue; // the route keeps going that way, not a quick turn back
        const cxp = x0 + cs / 2, czp = z0 + cs / 2, y = 0.014, hw = Math.min(1.25, cs * 0.34), hh = hw * 0.31;
        const px = dj, pz = -di; // across the arrow, picked so the quad faces up
        B.arrow.quad([cxp - di * hw - px * hh, y, czp - dj * hw - pz * hh], [cxp + di * hw - px * hh, y, czp + dj * hw - pz * hh],
          [cxp + di * hw + px * hh, y, czp + dj * hw + pz * hh], [cxp - di * hw + px * hh, y, czp - dj * hw + pz * hh], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], [1, 1, 1, 1]);
        break;
      }
    }
    // red arrows that point toward the exit, and scrawled words
    const toExit = (ax, az) => [(exitCell.i + 0.5) * cs - ax, (exitCell.j + 0.5) * cs - az];
    for (const [kind, has] of [[0, wE], [1, wN]]) {
      if (!has || LV === 3 || crawlHole(kind, i, j) || rackEdge(kind, i, j)) continue;
      const r = chash(50 + kind, i, j);
      const dExit = Math.hypot(exitCell.i - i, exitCell.j - j);
      if (r < (LV === 2 ? 0.018 : LV === 1 ? 0.08 : 0.045) && dExit > 4) { // tighter mazes have more walls to paint on, so fewer chances each
        const wx = kind === 0 ? x1 : x0 + cs / 2, wz = kind === 0 ? z0 + cs / 2 : z1, tx = kind === 0 ? 0 : 1, tz = kind === 0 ? 1 : 0;
        // paint it on whichever face has a clear run along the wall that really leads toward the way out (two straight steps, both on a shortest route)
        let pick = null;
        for (const sideTry of chash(52, i, j) < 0.5 ? [-1, 1] : [1, -1]) {
          const ci = kind === 0 && sideTry > 0 ? i + 1 : i, cj = kind === 1 && sideTry > 0 ? j + 1 : j, d0 = exitSteps(ci, cj);
          if (d0 <= 2) continue;
          for (const sTry of [-1, 1]) {
            const di = tx * sTry, dj = tz * sTry;
            if (towardExit(ci, cj, di, dj) && open(ci, cj, di, dj) && exitSteps(ci + di, cj + dj) === d0 - 1 && open(ci + di, cj + dj, di, dj) && exitSteps(ci + 2 * di, cj + 2 * dj) === d0 - 2) { pick = [sideTry, sTry]; break; }
          }
          if (pick) break;
        }
        if (!pick) continue;
        const [side, s] = pick, off = t + 0.012, nx = kind === 0 ? side : 0, nz = kind === 1 ? side : 0;
        const cxp = wx + nx * off, czp = wz + nz * off, y = LV === 2 ? wh - 0.9 + chash(53, i, j) * 0.1 : 1.15 + chash(53, i, j) * 0.35, hw = 0.92, hh = 0.29; // level 2's low pipes would cover anything higher
        // wind the quad so its face points out of the wall: the horizontal edge runs along the normal turned a quarter turn
        const ax = nz, az = -nx;
        const p0 = [cxp - ax * hw, y - hh, czp - az * hw], p1 = [cxp + ax * hw, y - hh, czp + az * hw];
        const p2 = [cxp + ax * hw, y + hh, czp + az * hw], p3 = [cxp - ax * hw, y + hh, czp - az * hw];
        // the drawing points toward rising u, so flip the uvs when the way out is the other way along the wall
        const sameWay = ax * (tx * s) + az * (tz * s) > 0;
        const uv = sameWay ? [[0, 0], [1, 0], [1, 1], [0, 1]] : [[1, 0], [0, 0], [0, 1], [1, 1]];
        B.arrow.quad(p0, p1, p2, p3, [nx, 0, nz], uv, [1, 1, 1, 1]);
      } else if (r > (L.run ? 0.9 : LID === 6 ? 0.9 : 0.962)) {
        const side = chash(54, i, j) < 0.5 ? -1 : 1, nx = kind === 0 ? side : 0, nz = kind === 1 ? side : 0, wx = kind === 0 ? x1 : x0 + cs / 2, wz = kind === 0 ? z0 + cs / 2 : z1;
        // most signs tell you how to get out of this level; the rest are old scrawls
        const pool = chash(56, i, j) < (dExit < 12 ? 0.9 : 0.65) || L.words >= 6 ? WORDS[L.words ?? LV] : WORDS.f;
        const idx = pool.from + Math.floor(chash(55, i, j) * pool.len);
        const m = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.42), MAT.words[idx]);
        m.position.set(wx + nx * (t + 0.013), LV === 2 ? wh - 0.7 : 1.3, wz + nz * (t + 0.013)); m.rotation.y = Math.atan2(nx, nz); words.push(m);
      }
    }
    // supplies on the floor
    let hx = x0 + cs * (0.25 + chash(60, i, j) * 0.5), hz = z0 + cs * (0.25 + chash(61, i, j) * 0.5);
    if (pit && hx > pit.x0 - 0.3 && hx < pit.x1 + 0.3 && hz > pit.z0 - 0.3 && hz < pit.z1 + 0.3) { hx = x0 + cs / 2; hz = z0 + cs / 2; }
    if (L.office && officeBoxes(i, j).some(([a, b, c, d]) => hx > a - 0.3 && hx < c + 0.3 && hz > b - 0.3 && hz < d + 0.3)) { hx = x0 + cs / 2; hz = z0 + cs / 2; }
    const key = `${LID}:${i}:${j}`;
    if (L.run) { /* its cans, bars and bottles come from runlevel.js */ }
    else if (closet(i, j) && !picked.has(key)) { const r = chash(165, i, j), x = x0 + cs * 0.5, z = z0 + cs * 0.5; items.push(makeItem(r < 0.45 ? 'water' : r < 0.8 ? 'battery' : 'ration', x, 0, z, key)); }
    else if (!pool && !pit && !nearStart(i, j) && !picked.has(key)) {
      const r = chash(62, i, j), sw = L.soda ?? 0.006, rw = L.ration ?? 0.0012;
      if (r < L.water) items.push(makeItem('water', hx, floorAt(hx, hz), hz, key));
      else if (r < L.water + L.battery) items.push(makeItem('battery', hx, floorAt(hx, hz), hz, key));
      else if (r < L.water + L.battery + sw) items.push(makeItem('soda', hx, floorAt(hx, hz), hz, key));
      else if (r < L.water + L.battery + sw + rw) items.push(makeItem('ration', hx, floorAt(hx, hz), hz, key));
    }
  } }
  // notes are placed along the way to the exit
  L.notes.forEach((n, k) => {
    const f = LV === 3 ? 0.18 : (k + 1) / (L.notes.length + 1), rc = L.run ? RUNL.cellAt(f * 0.4) : null, ni = rc ? rc[0] : Math.round(exitCell.i * f), nj = rc ? rc[1] : Math.round(exitCell.j * f) + (k % 2 ? 1 : -1);
    if (ni >= i0 && ni < i0 + N && nj >= j0 && nj < j0 + N && !save.notes.includes(n) && !picked.has('note' + n)) items.push(makeItem('note', (ni + 0.5) * cs, floorAt((ni + 0.5) * cs, (nj + 0.5) * cs), (nj + 0.5) * cs, 'note' + n, n));
  });
  const baker = makeBaker(i0, j0);
  if (L.run) for (const k of ['rubber', 'cloth', 'veneer', 'spill', 'blood', 'paintR', 'green', 'yellow']) if (B[k].v) yield* B[k].bakeGen(baker);
  if (LV === 4) for (const k of ['road', 'white', 'iron', 'chrome', 'paint0', 'paint1', 'paint2', 'paint3', 'glass', 'tyre', 'milk', 'crate', 'pole', 'horn', 'stone', 'almond', 'rug', 'enamel', 'wood', 'sheetW', 'quilt', 'mirror', 'shade', 'books', 'plank', 'cloth']) if (B[k].v) yield* B[k].bakeGen(baker);
  for (const k of ['floor', 'ceil', 'wall', 'trim', 'pipe', 'arrow', 'roof', 'bark', 'leaf', 'paint','louver','cabinet','outlet','leak','tbar','hazard','stencil','lane','dust','plant','bush','steel','sheet','door','party0','party1','party2','party3','party4','off0','off1','off2','off3','off4','off5']) if (B[k].v) yield* B[k].bakeGen(baker);
  const add = (b, m, cast) => { const g = b.geo(); if (g) { const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.castShadow = !!cast; mesh.userData.floorLike = !cast; mesh.userData.staticRoom = true; grp.add(mesh); return mesh; } return null; };
  add(B.wall, MAT[L.wall], true); add(B.floor, MAT[L.floor]); add(B.ceil, MAT[L.ceil]);
  add(B.trim, MAT.trim, true); add(B.tbar, MAT.tbar); add(B.hazard, MAT.hazard, true); add(B.lane, MAT.lane); add(B.stencil, MAT.stencil); add(B.dust, MAT.dust);
  add(B.roof, MAT.roof, true); add(B.bark, MAT.bark, true); add(B.leaf, MAT.leaf, true); add(B.paint, MAT.paint, true); add(B.win, MAT.win); add(B.glow, MAT.glow);
  for(const k of ['outlet','louver','cabinet','leak'])add(B[k],MAT[k],k==='cabinet');
  add(B.plant, MAT.plant); add(B.bush, MAT.bush); add(B.steel, MAT.steel, true); add(B.sheet, MAT.sheet, true); add(B.door, MAT.door, true);
  for (let k = 0; k < 5; k++) add(B['party' + k], MAT.party[k], true);
  for (let k = 0; k < 6; k++) add(B['off' + k], MAT.office[k], k !== 5); add(B.screen, MAT.screen);
  add(B.pipe, MAT.pipe, true); add(B.arrow, MAT.arrow); add(B.water, MAT.water); add(B.deep, MAT.deep);
  if (LV === 4) { add(B.road, MAT.road); add(B.white, MAT.white, true); add(B.iron, MAT.iron, true); add(B.chrome, MAT.chrome, true); for (let k = 0; k < 4; k++) add(B['paint' + k], MAT.paint[k], true); add(B.glass, MAT.carGlass); add(B.tyre, MAT.tyre, true); add(B.milk, MAT.milk, true); add(B.crate, MAT.crate, true);
    add(B.pole, MAT.pole, true); add(B.horn, MAT.horn, true); add(B.stone, MAT.stone, true); add(B.almond, MAT.almond); add(B.rug, MAT.rug); add(B.enamel, MAT.enamel, true); add(B.wood, MAT.wood, true); add(B.sheetW, MAT.sheetW, true); add(B.quilt, MAT.quilt, true); add(B.mirror, MAT.mirror); add(B.shade, MAT.shade); add(B.books, MAT.books); add(B.plank, MAT.plank); add(B.cloth, MAT.cloth || MAT.quilt, true); }
  if (LV === 1) { add(B.yellow, MAT.yellow, true); add(B.crate, MAT.crate, true); }
  if (L.run) { add(B.sign, MAT.exitSign); add(B.red, MAT.redLamp); add(B.rubber, MAT.rubber, true); add(B.cloth, MAT.cloth, true); add(B.veneer, MAT.veneer, true); add(B.spill, MAT.spill); add(B.blood, MAT.blood); add(B.paintR, MAT.paintR, true); add(B.green, MAT.green, true); add(B.yellow, MAT.yellow, true); }
  const lightMesh = add(B.light, MAT.light);
  for (const w of words) grp.add(w);
  for (const it of items) grp.add(it.mesh);
  if (exitCell.i >= i0 && exitCell.i < i0 + N && exitCell.j >= j0 && exitCell.j < j0 + N) grp.add(buildExit());
  worldGroup.add(grp);
  for (const l of lights) {
    if (l.red) continue; // Level !'s wall lamps: no ceiling beam
    l.mesh = lightMesh;
    if (!software) { // a soft beam of light under each lamp
      const bm = beamMaterial(L.light, BEAM[LV].s), bd = BEAM[LV];
      const beam = new THREE.Mesh(beamGeometry(bd.rt, bd.rb, bd.h, bd.flat), bm); beam.position.set(l.x, l.y + 0.08, l.z); beam.renderOrder = 4; beam.userData.noShadow = true;
      bm.uniforms.level.value = l.level; bm.uniforms.fogDist.value = Math.min(45, 1.6 / L.fogD); l.beam = beam; grp.add(beam);
    }
  }
  // Two slices of indirect irradiance per cell, rebuilt with each generated chunk.
  const probes=new Float32Array(N*N*6), roomBaker=GI.st.on?makeBaker(i0,j0,true):baker;
  for(let z=0;z<N;z++)for(let x=0;x<N;x++)for(let h=0;h<2;h++){
    const px=(i0+x+.5)*cs,pz=(j0+z+.5)*cs;
    probes.set(roomBaker(px,h?1.86:.59,pz,0,h?-.45:.68,0),((z*N+x)*2+h)*3);
  }
  const chunk = { grp, lights, items, probes, i0, j0, N, baker };
  if (!software) PROPS.dress(chunk);
  return chunk;
}
function disposeChunk(c) {
  PROPS.strip(c);
  worldGroup.remove(c.grp);
  if(exitObj && exitObj.parent===c.grp)exitObj=null;
  for(const l of c.lights)l.beam?.material.dispose();
  for(const obj of c.grp.children){
    if(obj.userData.staticRoom || obj.material && MAT.words.includes(obj.material))obj.geometry?.dispose();
  }
}
const JOBS = new Map();
function updateChunks(px, pz, budget = 2) {
  const size = N * L.cs, R = software && LV!==3 ? 1 : Math.max(2, Math.ceil(52 / size)), ccx = Math.floor(px / size), ccz = Math.floor(pz / size);
  const want = new Set();
  const order = [];
  for (let dx = -R; dx <= R; dx++) for (let dz = -R; dz <= R; dz++) { const k = `${ccx + dx},${ccz + dz}`; want.add(k); if (!chunks.has(k)) order.push([(ccx+dx+.5-px/size)**2+(ccz+dz+.5-pz/size)**2, ccx + dx, ccz + dz, k]); }
  order.sort((a, b) => a[0] - b[0]);
  let changed = false;
  for (const k of [...JOBS.keys()]) if (!want.has(k)) JOBS.delete(k); // walked away before it was finished
  const here = `${ccx},${ccz}`;
  for (const [, x, z, k] of order) {
    if (k === here || budget === Infinity) { JOBS.delete(k); const b0 = performance.now(); chunks.set(k, buildChunk(x, z)); PERF.build = performance.now() - b0; changed = true; continue; }
    if (!JOBS.has(k) && JOBS.size < 2) JOBS.set(k, { g: buildChunkGen(x, z), ms: 0 });
  }
  // spend a slice of this frame on the queued builds: a fraction of the frame time, so 165 Hz and 60 Hz both hold
  const avg = PERF.avgMs || 16.7, slice = clamp(avg * (TIER.mobile ? 0.2 : 0.3), 1.5, 5), t0 = performance.now();
  for (const [k, job] of JOBS) {
    while (performance.now() - t0 < slice) { const s0 = performance.now(), r = job.g.next(); job.ms += performance.now() - s0; if (r.done) { chunks.set(k, r.value); JOBS.delete(k); changed = true; PERF.build = job.ms; break; } }
    if (performance.now() - t0 >= slice) break;
  }
  PERF.buildMax = Math.max(PERF.buildMax, performance.now() - t0);
  for (const [k, c] of chunks) if (!want.has(k)) { disposeChunk(c); chunks.delete(k); changed = true; }
  if (changed || itemsDirty) { refreshLists(); itemsDirty = false; }
}
let itemsDirty = false;
function refreshLists() {
  lightList = []; itemList = [];
  for (const c of chunks.values()) { lightList.push(...c.lights); itemList.push(...c.items.filter((it) => !it.taken)); }
}

/* ================= items and exits ================= */
const itemGeo = { water: new THREE.CylinderGeometry(0.045, 0.05, 0.24, 12), cap: new THREE.CylinderGeometry(0.025, 0.025, 0.04, 10), battery: new THREE.CylinderGeometry(0.018, 0.018, 0.07, 10), note: new THREE.PlaneGeometry(0.22, 0.28) };
const itemMat = {
  water: new THREE.MeshStandardMaterial({ color: 0xcfeef8, transparent: true, opacity: 0.75, roughness: 0.1, metalness: 0.1 }), cap: new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.4 }),
  label: new THREE.MeshStandardMaterial({ color: 0x3f7fbf, roughness: 0.6 }), battery: new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.4, metalness: 0.6 }), batteryTop: new THREE.MeshStandardMaterial({ color: 0xc7862f, roughness: 0.3, metalness: 0.9 }),
  note: null,
};
function makeItem(type, x, y, z, key, note) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ihash(Math.floor(x * 10), Math.floor(z * 10), 3) * 6.28;
  if (type === 'switch') { // a rocker toggle on a painted plate
    g.rotation.y = note; itemMat.rocker = itemMat.rocker || new THREE.MeshStandardMaterial({ color: 0xeae4d2, roughness: 0.4 });
    const pivot = new THREE.Group(); pivot.position.z = 0.002; g.add(pivot);
    const tog = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.034, 0.012), itemMat.rocker); tog.position.z = 0.006; tog.castShadow = true; pivot.add(tog);
    const sw = { type, mesh: g, key, note, x, y, z, taken: false, pivot }; switchModel(sw); return sw;
  }
  if (type === 'breaker') { // the panel's main switch: a red lever on a dark boss, hinged so it can be thrown down and back up
    g.rotation.y = note; itemMat.lever = itemMat.lever || new THREE.MeshStandardMaterial({ color: 0x9a1d14, roughness: 0.5, metalness: 0.2 }); itemMat.boss = itemMat.boss || new THREE.MeshStandardMaterial({ color: 0x1c1c1e, roughness: 0.6, metalness: 0.4 });
    const boss = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 12), itemMat.boss); boss.rotation.x = Math.PI / 2; boss.position.z = 0.015; g.add(boss);
    const pivot = new THREE.Group(); pivot.position.z = 0.03; pivot.rotation.x = -0.5; g.add(pivot);
    const lever = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.13, 0.022), itemMat.lever); lever.position.y = 0.06; lever.castShadow = true; pivot.add(lever);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 8), itemMat.lever); knob.position.y = 0.13; pivot.add(knob);
    return { type, mesh: g, key, note, x, y, z, taken: false, pivot, thrown: 0 };
  }
  if (type === 'water' && bottleScene) { // an almond water bottle
    itemMat.bottle = itemMat.bottle || new THREE.MeshStandardMaterial({ map: bottleTex, emissiveMap: bottleTex, emissive: new THREE.Color(0.32, 0.3, 0.26), roughness: 0.35, metalness: 0 });
    const b = bottleScene.clone(true), box = new THREE.Box3().setFromObject(b), sz = box.getSize(new THREE.Vector3()), k = 0.27 / sz.y;
    b.scale.setScalar(k); b.position.y = -box.min.y * k; b.traverse((o) => { if (o.isMesh) { o.material = itemMat.bottle; o.castShadow = true; } }); g.add(b);
  }
  else if ((type === 'soda' && sodaScene) || (type === 'ration' && rationScene)) {
    let src;
    if (type === 'soda') { const cans = sodaScene.children.filter((o) => o.isMesh || o.children.length); src = cans[Math.floor(ihash(Math.floor(x * 10), Math.floor(z * 10), 9) * cans.length)] || sodaScene; }
    else src = rationScene;
    const b = src.clone(true); b.position.set(0, 0, 0); b.rotation.set(0, 0, 0); b.scale.set(1, 1, 1);
    const wrap = new THREE.Group(); wrap.add(b);
    const box = new THREE.Box3().setFromObject(wrap), sz = box.getSize(new THREE.Vector3()), k = type === 'soda' ? 0.122 / sz.y : 0.17 / Math.max(sz.x, sz.z);
    wrap.scale.setScalar(k); wrap.position.set(-(box.min.x + box.max.x) / 2 * k, -box.min.y * k, -(box.min.z + box.max.z) / 2 * k);
    wrap.traverse((o) => { if (o.isMesh) o.castShadow = true; }); g.add(wrap);
  }
  else if (type === 'water') { const b = new THREE.Mesh(itemGeo.water, itemMat.water); b.position.y = 0.12; g.add(b); const c = new THREE.Mesh(itemGeo.cap, itemMat.cap); c.position.y = 0.26; g.add(c); const lb = new THREE.Mesh(new THREE.CylinderGeometry(0.051, 0.051, 0.07, 12), itemMat.label); lb.position.y = 0.12; g.add(lb); }
  else if (type === 'bar') { // a foil-wrapped energy bar, crimped at the ends
    itemMat.bar = itemMat.bar || new THREE.MeshStandardMaterial({ map: (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#c8cdd2'; x.fillRect(0, 0, 256, 64); x.fillStyle = '#1d5fa8'; x.fillRect(30, 8, 196, 48); x.fillStyle = '#fff'; x.font = 'bold 26px Arial'; x.fillText('ENERGY', 70, 42); x.fillStyle = '#f2b51c'; x.fillRect(30, 8, 22, 48); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })(), roughness: 0.3, metalness: 0.55 });
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.018, 0.042), itemMat.bar); b.position.y = 0.009; b.castShadow = true; g.add(b);
    for (const e of [-1, 1]) { const cr = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.006, 0.046), itemMat.bar); cr.position.set(e * 0.071, 0.009, 0); g.add(cr); }
  }
  else if (type === 'battery') { for (let k = 0; k < 2; k++) { const b = new THREE.Mesh(itemGeo.battery, itemMat.battery); b.rotation.z = Math.PI / 2; b.position.set(0, 0.02, k * 0.045); g.add(b); const tp = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.02, 10), itemMat.batteryTop); tp.rotation.z = Math.PI / 2; tp.position.set(0.04, 0.02, k * 0.045); g.add(tp); } }
  else { itemMat.note = itemMat.note || new THREE.MeshStandardMaterial({ map: TX.note, roughness: 0.9, side: THREE.DoubleSide }); const p = new THREE.Mesh(itemGeo.note, itemMat.note); p.rotation.x = -Math.PI / 2; p.position.y = 0.006; g.add(p); }
  return { type, mesh: g, key, note, x, y, z, taken: false };
}
function buildExit() {
  if (L.run) { const g = RUNL.buildExit(); exitObj = g; return g; } // Level !: double doors open on daylight at the end of the last stretch
  if (LV === 4) { // Level 94: the open door of a house on the hills (the house and its light are built by motion.js)
    const e = MOTION.exitPos(), g = new THREE.Group(); g.position.set(e.x, e.y, e.z); exitObj = g; return g; }
  const cs = L.cs, x = (exitCell.i + 0.5) * cs, z = (exitCell.j + 0.5) * cs, g = new THREE.Group(); g.position.set(x, 0, z);
  if (L.lightsOut) { // Level 6: a door you find by the sound of the sea behind it (the archive: Level 6's doors open on Level 7)
    const wood = new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 0.8 }), frame = new THREE.MeshStandardMaterial({ color: 0x1e1812, roughness: 0.9 });
    const d = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.1, 0.08), wood); d.position.y = 1.05; g.add(d);
    for (const sx of [-0.56, 0.56]) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.2, 0.16), frame); f.position.set(sx, 1.1, 0); g.add(f); }
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.1, 0.16), frame); top.position.y = 2.2; g.add(top);
    g.userData.sea = true; exitObj = g; return g;
  }
  if (LV === 0) {
    // a piece of wall that won't stay solid
    const m = new THREE.MeshBasicMaterial({ map: TX.static, color: 0xd8c878, transparent: true, opacity: 0.85 });
    const slab = new THREE.Mesh(new THREE.BoxGeometry(2.2, L.wh, 0.22), m); slab.position.y = L.wh / 2; g.add(slab);
    const wall = new THREE.Mesh(new THREE.BoxGeometry(2.4, L.wh, 0.2), MAT.wallpaper.clone()); wall.material.vertexColors = false; wall.material.transparent = true; wall.material.opacity = 0.5; wall.position.y = L.wh / 2; g.add(wall);
    g.userData.glitch = [m, wall.material];
    for (const sz of [-1, 1]) { // "OUT" sprayed on both faces, with an arrow down at the soft patch
      const tag = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.5), MAT.exitTag);
      tag.position.set(0, L.wh - 0.52, sz * 0.13); tag.rotation.y = sz > 0 ? 0 : Math.PI; g.add(tag);
    }
    if (L.office && !software) { slab.visible = wall.visible = false; g.userData.lift = true; delete g.userData.glitch; for (const o of g.children) o.visible = false; dressExit(g); } // the office's way out is its elevator
  } else if (LV === 1) {
    const frameM = new THREE.MeshStandardMaterial({ color: 0x55585e, roughness: 0.6, metalness: 0.5 });
    const wall = new THREE.Mesh(new THREE.BoxGeometry(3, L.wh, 0.3), MAT.concrete.clone()); wall.material.vertexColors = false; wall.position.y = L.wh / 2; g.add(wall);
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.1, 0.32), new THREE.MeshBasicMaterial({ color: 0x050505 })); door.position.set(0, 1.05, 0.02); g.add(door);
    for (const sx of [-0.55, 0.55]) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.2, 0.36), frameM); f.position.set(sx, 1.1, 0); g.add(f); }
    const sign = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.24, 0.06), new THREE.MeshBasicMaterial({ color: 0x29ff6a, toneMapped: false })); sign.position.set(0, 2.45, 0.2); g.add(sign);
    const sl = new THREE.PointLight(0x29ff6a, 4, 8, 2); sl.position.set(0, 2.3, 0.8); g.add(sl);
  } else if (LV === 2) {
    const rungM = new THREE.MeshStandardMaterial({ color: 0x8a8a80, roughness: 0.5, metalness: 0.8 });
    for (const sx of [-0.25, 0.25]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, L.wh, 8), rungM); r.position.set(sx, L.wh / 2, 0); g.add(r); }
    for (let y = 0.3; y < L.wh; y += 0.32) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 8), rungM); r.rotation.z = Math.PI / 2; r.position.set(0, y, 0); g.add(r); }
    const hatch = new THREE.Mesh(new THREE.CircleGeometry(0.5, 20), new THREE.MeshBasicMaterial({ color: 0xfff3d0, toneMapped: false })); hatch.rotation.x = Math.PI / 2; hatch.position.y = L.wh - 0.01; g.add(hatch);
    const hl = new THREE.PointLight(0xfff0c8, 8, 9, 2); hl.position.y = L.wh - 0.5; g.add(hl);
  } else if (LV === 4) {
    const wood = new THREE.MeshStandardMaterial({ color: 0x9a6434, roughness: 0.8, flatShading: true });
    const glow = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.2, 0.06), new THREE.MeshBasicMaterial({ color: 0xfff2c0, toneMapped: false })); glow.position.y = 1.1; g.add(glow);
    for (const sx of [-0.66, 0.66]) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.45, 0.24), wood); f.position.set(sx, 1.22, 0); g.add(f); }
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.18, 0.26), wood); top.position.y = 2.42; g.add(top);
    const step = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.12, 0.7), wood); step.position.y = 0.06; g.add(step);
    const hl = new THREE.PointLight(0xffe2a0, 10, 12, 2); hl.position.set(0, 1.4, 0.8); g.add(hl);
  } else {
    const glow = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.2, 0.08), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false })); glow.position.y = 1.1; g.add(glow);
    const fm = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 });
    for (const sx of [-0.62, 0.62]) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.35, 0.2), fm); f.position.set(sx, 1.17, 0); g.add(f); }
    const hl = new THREE.PointLight(0xffffff, 10, 12, 2); hl.position.set(0, 1.4, 0.6); g.add(hl);
    g.position.y = -0.78; // standing in the deep water: wade off the walkway to reach it
    const under = new THREE.PointLight(0xbff6ff, 8, 14, 2); under.position.set(0, -1.5, 0); g.add(under);
    const halo = new THREE.Mesh(new THREE.CircleGeometry(1.6, 28), new THREE.MeshBasicMaterial({ color: 0xdffcff, transparent: true, opacity: 0.22, depthWrite: false, toneMapped: false }));
    halo.rotation.x = -Math.PI / 2; halo.position.y = 0.64; g.add(halo);
  }
  exitObj = g;
  return g;
}

/* ================= the deep hall and the giant ================= */
const HIGH = 24, DEEP = -40;
const mod = (a, n) => ((a % n) + n) % n;
function hallCenterCell() { return [exitCell.i, exitCell.j]; } // the deep hall surrounds the way out
function abyss(i, j) {
  if (LV !== 3) return false;
  if (Math.hypot(i, j) < 3.6) return false;
  const [mi, mj] = hallCenterCell();
  return Math.hypot(i - mi, j - mj) < 9 + 2.5 * cnoise(i * 0.11, j * 0.11, 13);
}
function onBridge(x, z) {
  const cs = L.cs, i = Math.floor(x / cs), j = Math.floor(z / cs), cx = (i + 0.5) * cs, cz = (j + 0.5) * cs;
  return (mod(i, 4) === 0 && Math.abs(x - cx) < 0.7) || (mod(j, 4) === 0 && Math.abs(z - cz) < 0.7);
}
function buildAbyssCell(B, i, j, x0, z0, x1, z1, lights) {
  const cs = L.cs, wh = L.wh, uv = (a, b) => [[a[0] / 1.6, a[1] / 1.6], [b[0] / 1.6, a[1] / 1.6], [b[0] / 1.6, b[1] / 1.6], [a[0] / 1.6, b[1] / 1.6]];
  B.floor.quad([x0, DEEP, z1], [x1, DEEP, z1], [x1, DEEP, z0], [x0, DEEP, z0], [0, 1, 0], uv([x0, z1], [x1, z0]), [0.05, 0.05, 0.05, 0.05]);
  B.ceil.quad([x0, HIGH, z0], [x1, HIGH, z0], [x1, HIGH, z1], [x0, HIGH, z1], [0, -1, 0], uv([x0, z0], [x1, z1]), [0.8, 0.8, 0.8, 0.8]);
  B.deep.quad([x0, -0.15, z1], [x1, -0.15, z1], [x1, -0.15, z0], [x0, -0.15, z0], [0, 1, 0], [[x0 / 8, z1 / 8], [x1 / 8, z1 / 8], [x1 / 8, z0 / 8], [x0 / 8, z0 / 8]], [1, 1, 1, 1]);
  // where the hall meets ordinary rooms: a tiled wall dropping into the dark below, and a cliff of wall rising to the far ceiling
  const ys = [DEEP, -22, -9, -2.5, 0], cs2 = [0.03, 0.1, 0.35, 0.8, 0.95];
  for (const [di, dj, ax, az, bx, bz, nx, nz] of [[1, 0, x1, z0, x1, z1, -1, 0], [-1, 0, x0, z1, x0, z0, 1, 0], [0, 1, x1, z1, x0, z1, 0, -1], [0, -1, x0, z0, x1, z0, 0, 1]]) {
    if (abyss(i + di, j + dj)) continue;
    for (let k = 0; k < 4; k++) {
      const ya = ys[k], yb = ys[k + 1], ua = (nx !== 0 ? az : ax) / 1.6, ub = (nx !== 0 ? bz : bx) / 1.6;
      B.wall.quad([ax, ya, az], [bx, ya, bz], [bx, yb, bz], [ax, yb, az], [nx, 0, nz], [[ua, ya / 1.6], [ub, ya / 1.6], [ub, yb / 1.6], [ua, yb / 1.6]], [cs2[k], cs2[k], cs2[k + 1], cs2[k + 1]]);
    }
    wallFace(B.wall, ax, az, bx, bz, nx, nz, wh, HIGH, 1.6);
  }
  // narrow walkways over the deep water
  const strip = (alongZ) => {
    const c = alongZ ? x0 + cs / 2 : z0 + cs / 2, a = c - 0.7, b = c + 0.7, d = -0.35;
    if (alongZ) {
      B.floor.quad([a, 0, z1], [b, 0, z1], [b, 0, z0], [a, 0, z0], [0, 1, 0], uv([a, z1], [b, z0]), [0.9, 0.9, 0.9, 0.9]);
      B.wall.quad([a, d, z0], [a, d, z1], [a, 0, z1], [a, 0, z0], [-1, 0, 0], [[0, 0], [1, 0], [1, 0.2], [0, 0.2]], [0.6, 0.6, 0.8, 0.8]);
      B.wall.quad([b, d, z1], [b, d, z0], [b, 0, z0], [b, 0, z1], [1, 0, 0], [[0, 0], [1, 0], [1, 0.2], [0, 0.2]], [0.6, 0.6, 0.8, 0.8]);
      B.ceil.quad([a, d, z0], [b, d, z0], [b, d, z1], [a, d, z1], [0, -1, 0], uv([a, z0], [b, z1]), [0.3, 0.3, 0.3, 0.3]);
    } else {
      B.floor.quad([x0, 0, b], [x1, 0, b], [x1, 0, a], [x0, 0, a], [0, 1, 0], uv([x0, b], [x1, a]), [0.9, 0.9, 0.9, 0.9]);
      B.wall.quad([x1, d, a], [x0, d, a], [x0, 0, a], [x1, 0, a], [0, 0, -1], [[0, 0], [1, 0], [1, 0.2], [0, 0.2]], [0.6, 0.6, 0.8, 0.8]);
      B.wall.quad([x0, d, b], [x1, d, b], [x1, 0, b], [x0, 0, b], [0, 0, 1], [[0, 0], [1, 0], [1, 0.2], [0, 0.2]], [0.6, 0.6, 0.8, 0.8]);
      B.ceil.quad([x0, d, a], [x1, d, a], [x1, d, b], [x0, d, b], [0, -1, 0], uv([x0, a], [x1, b]), [0.3, 0.3, 0.3, 0.3]);
    }
  };
  if (mod(i, 4) === 0) strip(true);
  if (mod(j, 4) === 0) strip(false);
  // colossal columns that vanish into the depths
  if (mod(i, 4) === 2 && mod(j, 4) === 2) { const mx = x0 + cs / 2, mz = z0 + cs / 2, r = 1.6; wallBox(B.wall, mx - r, mz - r, mx + r, mz + r, DEEP, HIGH, 1.6); }
  // big lights far overhead
  if (mod(i, 3) === 0 && mod(j, 3) === 0) {
    const mx = x0 + cs / 2, mz = z0 + cs / 2, start = B.light.c.length;
    B.light.quad([mx - 2.2, HIGH - 0.02, mz - 1.1], [mx + 2.2, HIGH - 0.02, mz - 1.1], [mx + 2.2, HIGH - 0.02, mz + 1.1], [mx - 2.2, HIGH - 0.02, mz + 1.1], [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], [1, 1, 1, 1]);
    lights.push({ x: mx, y: 4, z: mz, off: false, flicker: chash(36, i, j) < 0.1, start, count: 4, phase: chash(34, i, j) * 100, level: 1 });
  }
}
// the Bloop (model by Emery's pick, used as it came): a huge dark whale-like thing with a gaping jaw that never leaves the deep
// water. A chain of points trails behind its mouth; the model's own skeleton is bent so the body swims: a slow up-and-down beat
// that grows toward the tail fluke, a bend into its turns, and the side fins rowing.
const BLOOP_LEN = 40; // metres, mouth to tail
let SEG = BLOOP_LEN / 15; // spacing of the trailing path points
const giant = { group: null, model: null, segs: [], head: new THREE.Vector3(), vel: new THREE.Vector3(5, 0, 0), target: new THREE.Vector3(), t: 0, mode: 'drift', moanT: 6, seen: false, near: 99, wetT: 0, rig: null, phase: 0, yawRate: 0, lastYaw: 0, mouthR: 6 };
const BLOOP_SPINE = ['n21', 'n22', 'n23', 'n24', 'n25', 'n26', 'n27', 'n28', 'n29', 'n30'], BLOOP_FLUKE2 = ['n32', 'n33', 'n34', 'n35'];
const BLOOP_FIN_L = ['n40', 'n41', 'n42', 'n43'], BLOOP_FIN_R = ['n45', 'n46', 'n47', 'n48'];
function buildGiant() {
  const g = new THREE.Group();
  for (let k = 0; k < 16; k++) giant.segs.push({ g: new THREE.Object3D(), pos: new THREE.Vector3() }); // the trailing path (not drawn)
  if (!bloopScene) { g.visible = false; scene.add(g); giant.group = g; return; }
  const src = cloneSkinned(bloopScene), bones = {};
  src.traverse((o) => { if (o.isMesh) o.frustumCulled = false; if (o.isBone) bones[bk(o.name)] = o; });
  src.updateMatrixWorld(true);
  // which way does it face? from the middle of the spine toward the head
  const pHead = new THREE.Vector3(), pMid = new THREE.Vector3();
  (bones.n38 || bones.n37 || bones.n20).getWorldPosition(pHead); (bones.n25 || bones.n24).getWorldPosition(pMid);
  const fwd = pHead.clone().sub(pMid); fwd.y = 0; fwd.normalize();
  const box = new THREE.Box3().setFromObject(src), size = box.getSize(new THREE.Vector3());
  const len = Math.max(size.x, size.z), k = BLOOP_LEN / len;
  const pivot = new THREE.Group(); pivot.add(src); pivot.scale.setScalar(k);
  pivot.rotation.y = Math.atan2(fwd.x, fwd.z) * -1; // turn its nose to +z
  const inner = new THREE.Group(); inner.add(pivot); g.add(inner);
  inner.updateMatrixWorld(true);
  const b2 = new THREE.Box3().setFromObject(pivot);
  pivot.position.set(-(b2.min.x + b2.max.x) / 2, -(b2.min.y + b2.max.y) / 2, -b2.max.z); // mouth at the group's origin, body trailing behind
  giant.mouthR = 7.2; // its jaw is about 8 m across; the tail fluke is much wider, so don't measure the whole model
  // rest pose of each bone, and its turn relative to the model root, so bends can be given about the model's own axes
  src.updateMatrixWorld(true); const inv = new THREE.Quaternion(); src.getWorldQuaternion(inv).invert();
  const rest = {};
  for (const [n, bn] of Object.entries(bones)) { const wq = new THREE.Quaternion(); bn.getWorldQuaternion(wq); rest[n] = { q: bn.quaternion.clone(), mq: inv.clone().multiply(wq) }; }
  const up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3().crossVectors(up, fwd).normalize(); // in the model's own frame
  giant.rig = { bones, rest, up, side, fwd };
  giant.model = inner;
  // the top of its head (highest skin point in the front few metres) is where the lure grows from
  inner.updateMatrixWorld(true);
  const top = new THREE.Vector3(0, 0, -3), v = new THREE.Vector3(); let best = -1e9;
  src.traverse((o) => { if (!o.isSkinnedMesh || !/body/i.test(o.name)) return; const pa = o.geometry.attributes.position;
    for (let i = 0; i < pa.count; i += 3) { o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld); inner.worldToLocal(v); if (v.z > -9 && v.z < -2 && Math.abs(v.x) < 1.5 && v.y > best) { best = v.y; top.copy(v); } } });
  const hb = new THREE.Vector3(); (bones.n37 || bones.n20).getWorldPosition(hb); inner.worldToLocal(hb);
  giant.lureOffset = top.clone().sub(hb); giant.headBone = bones.n37 || bones.n20;
  buildLure(inner, top);
  g.visible = false; scene.add(g); giant.group = g;
}
// the lure: a jointed stalk rising from the head and arching forward, with a glowing lamp at the tip
const LURE_N = 8, LURE_SEG = 0.62, lureBase = [-0.22, -0.08, 0.02, 0.1, 0.16, 0.22, 0.3, 0.38];
function buildLure(inner, at) {
  const root = new THREE.Group(); root.position.copy(at); inner.add(root);
  const stalkM = new THREE.MeshStandardMaterial({ color: 0x1b2230, roughness: 0.55 });
  const joints = []; let parent = root;
  for (let k = 0; k < LURE_N; k++) {
    const j = new THREE.Group(); j.position.y = k ? LURE_SEG : 0; parent.add(j);
    const r0 = lerp(0.24, 0.07, k / LURE_N), r1 = lerp(0.24, 0.07, (k + 1) / LURE_N);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, LURE_SEG * 1.04, 8), stalkM); m.position.y = LURE_SEG / 2; j.add(m);
    joints.push(j); parent = j;
  }
  const tip = new THREE.Group(); tip.position.y = LURE_SEG; parent.add(tip);
  const bulbM = new THREE.MeshBasicMaterial({ color: 0xfff0b8, toneMapped: false });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.4, 18, 14), bulbM); bulb.position.y = 0.32; tip.add(bulb);
  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.58, 18, 14), new THREE.MeshStandardMaterial({ color: 0x9fb0a8, transparent: true, opacity: 0.28, roughness: 0.15, depthWrite: false }));
  shell.position.y = 0.32; tip.add(shell);
  const hc = document.createElement('canvas'); hc.width = hc.height = 64; const hg = hc.getContext('2d'), gr = hg.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,240,190,0.9)'); gr.addColorStop(0.3, 'rgba(255,220,150,0.35)'); gr.addColorStop(1, 'rgba(255,200,120,0)'); hg.fillStyle = gr; hg.fillRect(0, 0, 64, 64);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(hc), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  halo.scale.setScalar(4); halo.position.y = 0.32; tip.add(halo);
  const light = new THREE.PointLight(0xffe7a8, 12, 24, 2); light.position.y = 0.32; tip.add(light);
  giant.lure = { root, joints, tip, bulbM, halo, light, warm: new THREE.Color(0xfff0b8), hot: new THREE.Color(0xfff0b8), c: new THREE.Color(), heat: 0 };
}
const _ba = new THREE.Vector3(), _bq = new THREE.Quaternion(), _bqi = new THREE.Quaternion();
function bendBone(name, turns) { // turns: [[axis in model space, angle], ...]
  const R = giant.rig, bn = R.bones[name]; if (!bn) return; const rs = R.rest[name];
  bn.quaternion.copy(rs.q); _bqi.copy(rs.mq).invert();
  for (const [ax, ang] of turns) { if (!ang) continue; _ba.copy(ax).applyQuaternion(_bqi); bn.quaternion.multiply(_bq.setFromAxisAngle(_ba, ang)); }
}
const _bLook = new THREE.Vector3(), _bMat = new THREE.Matrix4(), _bQ = new THREE.Quaternion();
function animateLamprey(dt) { // (name kept: called from updateGiant) - places and poses the Bloop
  if (!giant.model || !giant.rig) return;
  const R = giant.rig, sp = giant.vel.length();
  // place it: mouth on the head point, turning smoothly to face where it swims
  giant.model.position.copy(giant.head);
  if (sp > 0.05) {
    _bLook.copy(giant.head).add(giant.vel);
    _bMat.lookAt(_bLook, giant.head, THREE.Object3D.DEFAULT_UP); _bQ.setFromRotationMatrix(_bMat);
    _bQ.multiply(_bq.setFromAxisAngle(_ba.set(0, 0, 1), clamp(giant.yawRate * 0.35, -0.45, 0.45))); // roll into the turn
    // (eye ahead of the target, so the matrix's +z - the mouth - points along the swim)
    giant.model.quaternion.slerp(_bQ, 1 - Math.exp(-3 * dt));
  }
  const yaw = Math.atan2(giant.vel.x, giant.vel.z); let dy = yaw - giant.lastYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); giant.lastYaw = yaw;
  giant.yawRate += ((dt > 0 ? dy / dt : 0) - giant.yawRate) * (1 - Math.exp(-4 * dt));
  // swim: the beat speeds up with speed; its strength grows down the body
  giant.phase += dt * (1.1 + sp * 0.22);
  const beat = 0.07 + Math.min(0.1, sp * 0.008), bend = clamp(-giant.yawRate * 0.12, -0.25, 0.25);
  BLOOP_SPINE.forEach((n, i) => {
    const f = (i + 1) / BLOOP_SPINE.length;
    bendBone(n, [[R.side, Math.sin(giant.phase - i * 0.55) * beat * (0.25 + f * 1.4)], [R.up, bend * (1 - f * 0.4)]]);
  });
  BLOOP_FLUKE2.forEach((n, i) => bendBone(n, [[R.side, Math.sin(giant.phase - (6 + i) * 0.55) * beat * 1.4]]));
  const row = Math.sin(giant.phase * 0.8) * 0.18;
  BLOOP_FIN_L.forEach((n, i) => bendBone(n, [[R.fwd, row * (i ? 0.5 : 1)]]));
  BLOOP_FIN_R.forEach((n, i) => bendBone(n, [[R.fwd, -row * (i ? 0.5 : 1)]]));
  // jaw (its resting pose gapes wide; turning the head bone closes it): slow chomps at rest, wide open on the hunt, a snap when it bites
  const t = giant.phase, hunting = giant.mode === 'hunt';
  giant.snapT = Math.max(0, (giant.snapT || 0) - dt);
  const jawGoal = giant.snapT > 0 ? 0.55 : hunting ? (giant.near < 25 ? 0 : 0.12) : 0.3 + Math.sin(t * 0.55) * 0.12;
  giant.jaw = (giant.jaw ?? 0.3) + (jawGoal - (giant.jaw ?? 0.3)) * (1 - Math.exp(-(giant.snapT > 0 ? 25 : 3) * dt));
  bendBone('n37', [[R.side, giant.jaw]]);
  // the lure: rides the head, sways, trails back when it speeds up; the lamp pulses, faster when it hunts
  const L2 = giant.lure; if (!L2) return;
  giant.headBone.getWorldPosition(_bLook); giant.model.worldToLocal(_bLook); L2.root.position.copy(_bLook).add(giant.lureOffset);
  const ck = giant.clock = (giant.clock || 0) + dt;
  L2.joints.forEach((j, k) => {
    const f = k / LURE_N;
    j.rotation.x = lureBase[k] + Math.sin(ck * 1.4 - k * 0.5) * 0.045 - sp * 0.01 * f;
    j.rotation.z = Math.sin(ck * 0.95 - k * 0.45) * 0.055 - clamp(giant.yawRate, -1, 1) * 0.09 * f;
  });
  L2.heat += ((hunting ? 1 : 0) - L2.heat) * (1 - Math.exp(-1.5 * dt));
  const pulse = 0.82 + Math.sin(ck * (2.2 + L2.heat * 5)) * 0.12 + (Math.random() < 0.02 ? -0.35 : 0);
  L2.c.copy(L2.warm).lerp(L2.hot, L2.heat); L2.bulbM.color.copy(L2.c).multiplyScalar(pulse * 1.3); L2.halo.material.color.copy(L2.c);
  L2.light.color.copy(L2.c); L2.light.intensity = (12 + L2.heat * 10) * pulse; L2.halo.scale.setScalar(3.6 + pulse * 1.2);
  // where the stalk cuts the water it leaves a wake
  if (giant.group.visible) {
    let prevY = null; const wp = _bLook;
    for (const j of L2.joints) { j.getWorldPosition(wp); if (prevY !== null && prevY < -0.15 && wp.y >= -0.15) { water.ripple(wp.x, wp.z, Math.min(0.025, 0.004 + sp * dt * 0.02), 0.5); break; } prevY = wp.y; }
  }
}
function resetGiant() {
  if (!giant.group) buildGiant();
  const [mi, mj] = hallCenterCell(), cx = (mi + 0.5) * L.cs, cz = (mj + 0.5) * L.cs;
  giant.head.set(cx + 20, -8, cz); giant.vel.set(0, 0, 5); giant.t = 0; giant.mode = 'drift'; giant.wetT = 0;
  giant.segs.forEach((s, k) => s.pos.set(cx + 20, -8, cz - k * SEG));
  giant.group.visible = false; // the archive: Level 37 has no entities
}
const _gd = new THREE.Vector3(), _gt = new THREE.Vector3();
function updateGiant(dt) {
  if (LV !== 3 || !giant.group) return;
  { // the pits have no bottom: stay in the deep water too long and it takes you down (no creature down there)
    const [pi, pj] = cellOf(player.x, player.z), deep = abyss(pi, pj) && !onBridge(player.x, player.z) && player.y < -0.5;
    giant.wetT = deep ? (giant.wetT || 0) + dt : 0;
    if (deep && giant.wetT > 0.4 && giant.wetT - dt <= 0.4) toast('The water has no bottom. Get out.', 2.2);
    if (deep && giant.wetT > 3.2 && state === 'play') die('deep');
    return;
  }
  const [mi, mj] = hallCenterCell(), cx = (mi + 0.5) * L.cs, cz = (mj + 0.5) * L.cs, R = 7.5 * L.cs;
  const [pi, pj] = cellOf(player.x, player.z), inHall = abyss(pi, pj), inWater = inHall && !onBridge(player.x, player.z) && player.y < -0.5;
  giant.t -= dt;
  giant.wetT = inWater ? (giant.wetT || 0) + dt : 0;
  if (inWater && giant.wetT > 1.2 && state === 'play') { giant.mode = 'hunt'; giant.target.set(player.x, -6, player.z); } // a moment's grace before it notices you in the water
  else if (giant.mode === 'hunt' || giant.t <= 0 || giant.head.distanceTo(giant.target) < 6) {
    giant.t = 9 + Math.random() * 10;
    if (inHall && Math.random() < 0.55) { giant.mode = 'pass'; giant.target.set(player.x + (Math.random() - 0.5) * 16, -6.2 - Math.random() * 3, player.z + (Math.random() - 0.5) * 16); }
    else { giant.mode = 'drift'; const a = Math.random() * Math.PI * 2, r = Math.random() * R * 0.8; giant.target.set(cx + Math.cos(a) * r, -7 - Math.random() * 10, cz + Math.sin(a) * r); } // it keeps to where the light still reaches
  }
  const speed = giant.mode === 'hunt' ? 12 : giant.mode === 'pass' ? 7 : 5;
  _gd.subVectors(giant.target, giant.head); const dl = _gd.length(); if (dl > 0.01) _gd.multiplyScalar(speed / dl);
  giant.vel.lerp(_gd, 1 - Math.exp(-(giant.mode === 'hunt' ? 1.4 : 0.45) * dt));
  giant.head.addScaledVector(giant.vel, dt);
  // it never leaves the hall or breaches the surface
  const hx = giant.head.x - cx, hz = giant.head.z - cz, hd = Math.hypot(hx, hz);
  if (hd > R) { giant.head.x = cx + (hx / hd) * R; giant.head.z = cz + (hz / hd) * R; giant.vel.x -= (hx / hd) * 2; giant.vel.z -= (hz / hd) * 2; }
  giant.head.y = clamp(giant.head.y, -36, -6); // its back stays just under the surface
  // the body follows the head like a chain
  giant.segs[0].pos.copy(giant.head);
  for (let k = 1; k < giant.segs.length; k++) { const a = giant.segs[k - 1].pos, b = giant.segs[k].pos; _gt.subVectors(b, a); const l = _gt.length(); if (l > SEG) b.copy(a).addScaledVector(_gt, SEG / l); }
  const t = performance.now() / 1000;
  giant.segs.forEach((s, k) => {
    s.g.position.copy(s.pos); s.g.position.y += Math.sin(t * 0.8 - k * 0.5) * 0.4;
    if (k === 0) s.g.lookAt(_gt.copy(s.pos).add(giant.vel)); else s.g.lookAt(giant.segs[k - 1].pos);
  });
  // how close is it, and can you see it?
  let near = 1e9; for (const s of giant.segs) near = Math.min(near, Math.hypot(s.pos.x - player.x, s.pos.z - player.z) + Math.max(0, -s.pos.y - 2) * 0.6);
  giant.near = near;
  const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd);
  _gt.subVectors(giant.segs[2].pos, camera.position); const gd = _gt.length();
  giant.seen = gd < 80 && _gt.normalize().dot(fwd) > 0.55 && giant.segs[2].pos.y > -24;
  if (near < 22 && giant.head.y > -9) camShake = Math.max(camShake, (1 - near / 22) * 0.6);
  giant.moanT -= dt;
  if (giant.moanT <= 0 && near < 110) { giant.moanT = 14 + Math.random() * 18; sfxMoan(near); }
  animateLamprey(dt);
  if (giant.head.y > -7.6) { // its wake
    const sp = giant.vel.length(), fx = giant.vel.x / (sp || 1), fz = giant.vel.z / (sp || 1);
    water.ripple(giant.head.x + fx * 3, giant.head.z + fz * 3, Math.min(0.03, sp * dt * 0.05) * (1 + (giant.head.y + 7.6) * 0.5), 2.2);
    if (giant.head.y > -6.3 && Math.random() < dt * 5) water.splash(giant.head.x + fx * 3.5, -0.15, giant.head.z + fz * 3.5, 70, 3 + sp * 0.15, 0.9);
  }
  if (inWater && giant.head.distanceTo(_gt.set(player.x, -0.8, player.z)) < giant.mouthR && state === 'play') { giant.snapT = 0.6; water.splash(player.x, -0.15, player.z, 400, 6, 1.2); water.ripple(player.x, player.z, 0.4, 2.5); }
  if (inWater && giant.head.distanceTo(_gt.set(player.x, -0.8, player.z)) < giant.mouthR && state === 'play') die('deep');
}
function sfxMoan(dist) {
  if (!AC) return;
  const v = clamp(1 - dist / 120, 0.08, 1);
  if (rec('moan', { vol: 1.3 * v, rate: 0.9, pan: Math.random() * 1.2 - 0.6, freq: 1800 * v + 300, vary: 0.08 })) { tone(38, 4.5, 'sine', 0.12 * v, 26); return; }
  tone(38, 4.5, 'sawtooth', 0.25 * v, 26); tone(76, 4, 'sine', 0.12 * v, 52);
  setTimeout(() => tone(140, 3, 'triangle', 0.04 * v, 95), 900);
  burstNoise(4, 160, 0.3 * v, 'lowpass', 1);
}
let camShake = 0, nightshot = false;
const HH = {}; // the handheld camera's state
const camMode = () => (save.camMode ?? (save.camcorder ? 3 : 1)); // 0 Clean, 1 Cinematic, 2 Bodycam, 3 VHS, 4 VHS bodycam (a chest camera recording to tape)

/* ================= the creature ================= */
const creature = { mesh: null, x: 0, z: 0, active: false, state: 'idle', path: [], repath: 0, lastSeen: null, lostT: 0, spawnT: 0, walkT: 0, seen: false, footT: 0 };
let catcher = null; // the creature that reached you
/* ================= the tall one ================= */
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wrapPi = (a) => ((((a + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;
// a smooth tube along a path, its radius easing between the given values, capped round at both ends
function taperTube(pts, radii, radial = 12, perSpan = 6, flat = 1) {
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const n = Math.max(2, (pts.length - 1) * perSpan), fr = curve.computeFrenetFrames(n, false);
  const rad = (t) => { const f = t * (radii.length - 1), i = Math.min(radii.length - 2, Math.floor(f)), u = f - i, e = u * u * (3 - 2 * u); return radii[i] + (radii[i + 1] - radii[i]) * e; };
  const pos = [], nor = [], uv = [], idx = [], row = radial + 1;
  for (let k = 0; k <= n; k++) {
    const t = k / n, c = curve.getPointAt(t), N = fr.normals[k], B = fr.binormals[k], r = rad(t);
    for (let a = 0; a <= radial; a++) {
      const th = (a / radial) * Math.PI * 2, cs = Math.cos(th), sn = Math.sin(th);
      pos.push(c.x + (N.x * cs + B.x * sn * flat) * r, c.y + (N.y * cs + B.y * sn * flat) * r, c.z + (N.z * cs + B.z * sn * flat) * r);
      const nx = N.x * cs + B.x * sn / flat, ny = N.y * cs + B.y * sn / flat, nz = N.z * cs + B.z * sn / flat, l = Math.hypot(nx, ny, nz) || 1;
      nor.push(nx / l, ny / l, nz / l); uv.push(a / radial, t * (pts.length - 1));
    }
  }
  for (let k = 0; k < n; k++) for (let a = 0; a < radial; a++) { const p0 = k * row + a, p1 = p0 + 1, p2 = p0 + row, p3 = p2 + 1; idx.push(p0, p1, p2, p1, p3, p2); }
  for (const [k, dir] of [[0, -1], [n, 1]]) {
    const t = k / n, c = curve.getPointAt(t), T = curve.getTangentAt(t), r = rad(t), pole = pos.length / 3;
    pos.push(c.x + T.x * r * 0.8 * dir, c.y + T.y * r * 0.8 * dir, c.z + T.z * r * 0.8 * dir); nor.push(T.x * dir, T.y * dir, T.z * dir); uv.push(0.5, t);
    for (let a = 0; a < radial; a++) { const v0 = k * row + a, v1 = v0 + 1; if (dir > 0) idx.push(pole, v0, v1); else idx.push(pole, v1, v0); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); return g;
}
// one continuous torso: narrow pelvis, a waist you could close a hand around, ribs, spine and shoulder blades
function torsoGeo() {
  const prof = [[0.002, 1.3], [0.078, 1.322], [0.12, 1.37], [0.135, 1.44], [0.128, 1.51], [0.104, 1.58], [0.087, 1.65], [0.091, 1.72], [0.112, 1.79], [0.137, 1.87], [0.15, 1.95], [0.153, 2.02], [0.147, 2.08], [0.131, 2.14], [0.1, 2.19], [0.06, 2.226], [0.002, 2.236]];
  const pts = new THREE.SplineCurve(prof.map(([r, y]) => new THREE.Vector2(r, y))).getPoints(60);
  const g = new THREE.LatheGeometry(pts, 40, Math.PI); // the seam runs down the spine
  const P = g.attributes.position;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), r = Math.hypot(x, z); if (r < 1e-4) continue;
    const ang = Math.atan2(x, z), front = Math.cos(ang), side = Math.abs(Math.sin(ang));
    let d = 0;
    if (y > 1.76 && y < 2.12) d += 0.0088 * Math.pow(Math.abs(Math.sin((y - 1.76) * Math.PI / 0.052)), 5) * sstep(0.1, 0.55, side) * (front > -0.5 ? 1 : 0.3) * sstep(1.76, 1.83, y) * (1 - sstep(2.05, 2.12, y));
    if (front > 0.2) d -= 0.013 * front * Math.exp(-(((y - 1.66) / 0.06) ** 2));
    if (front < -0.86 && y > 1.42 && y < 2.2) d += 0.009 * Math.pow(Math.abs(Math.sin((y - 1.4) * Math.PI / 0.046)), 4);
    if (front < -0.05) d += 0.017 * Math.exp(-(((y - 2.0) / 0.075) ** 2)) * Math.exp(-(((side - 0.58) / 0.24) ** 2));
    if (front > 0) d += 0.012 * Math.exp(-(((y - 1.45) / 0.04) ** 2)) * Math.exp(-(((side - 0.72) / 0.2) ** 2));
    const k = (r + d) / r; P.setXYZ(i, x * k, y, z * k * 0.68);
  }
  g.computeVertexNormals(); g.translate(0, -1.42, 0);
  return g;
}
// a long narrow skull: deep sockets, a hard brow, hollow cheeks, a small chin and the faint seam of a mouth
function headGeo() {
  const g = new THREE.SphereGeometry(0.12, 44, 32); g.rotateY(-Math.PI / 2);
  const P = g.attributes.position;
  const bump = (x, y, z, cx, cy, cz, r) => Math.exp(-(((x - cx) ** 2) + ((y - cy) ** 2) + ((z - cz) ** 2)) / (r * r));
  for (let i = 0; i < P.count; i++) {
    const ux = P.getX(i) / 0.12, uy = P.getY(i) / 0.12, uz = P.getZ(i) / 0.12, chin = sstep(0.15, -0.95, uy);
    const x = ux * 0.12 * 0.74 * (1 - 0.4 * chin * chin), y = uy * 0.12 * 1.3, z = uz * 0.12 * 0.92 * (1 - 0.1 * chin) * (uz < 0 ? 1.07 : 1);
    let push = 0;
    for (const sd of [-1, 1]) { push -= 0.03 * bump(x, y, z, sd * 0.04, 0.03, 0.1, 0.033); push -= 0.013 * bump(x, y, z, sd * 0.054, -0.04, 0.083, 0.04); }
    push += 0.011 * bump(x, y, z, 0, 0.066, 0.104, 0.048);
    push -= 0.004 * Math.exp(-(((y + 0.086) / 0.0055) ** 2)) * sstep(0.042, 0, Math.abs(x)) * (uz > 0.5 ? 1 : 0);
    const len = Math.hypot(x, y, z) || 1;
    P.setXYZ(i, x + (x / len) * push, y + (y / len) * push, z + (z / len) * push);
  }
  g.computeVertexNormals(); return g;
}
// one smooth piece: a round bottom where the face is, and dead-straight sides running up into a sharp point
const CH = { a: 0.13, b: 0.17, c: -0.02, H: 1.05, eyeY: -0.03, eyeX: 0.05 };
const chR = (y) => CH.a * Math.sqrt(Math.max(0, 1 - ((y - CH.c) / CH.b) ** 2));
function coneHeadGeo() {
  // find where a straight line from the tip just touches the round bottom, so the sides run into it without a seam
  let y0 = CH.c, best = 1e9;
  for (let k = 0; k <= 400; k++) {
    const y = CH.c + CH.b * 0.98 * k / 400, q = Math.sqrt(Math.max(1e-9, 1 - ((y - CH.c) / CH.b) ** 2));
    const d = Math.abs(-CH.a * (y - CH.c) / (CH.b * CH.b * q) + chR(y) / (CH.H - y)); if (d < best) { best = d; y0 = y; }
  }
  const prof = [], r0 = chR(y0);
  for (let k = 0; k <= 48; k++) { const y = (CH.c - CH.b) + (y0 - (CH.c - CH.b)) * k / 48; prof.push(new THREE.Vector2(Math.max(0.0005, chR(y)), y)); }
  for (let k = 1; k <= 48; k++) { const t = k / 48; prof.push(new THREE.Vector2(Math.max(0.0005, r0 * (1 - t)), y0 + (CH.H - y0) * t)); }
  const g = new THREE.LatheGeometry(prof, 96, Math.PI);
  const P = g.attributes.position, col = new Float32Array(P.count * 3);
  for (let i = 0; i < P.count; i++) {
    let x = P.getX(i), z = P.getZ(i); const y = P.getY(i), r = Math.hypot(x, z) || 1e-6, front = z / r;
    let push = 0, dark = 0;
    for (const sd of [-1, 1]) { // an almond-shaped hole for each eye, with steep sides
      const ex = (x - sd * CH.eyeX) / 0.031, ey = (y - CH.eyeY - 0.002 * (1 - (x - sd * CH.eyeX) ** 2 / 0.001)) / 0.0125, q = ex * ex + ey * ey, m = Math.exp(-(q * q)) * (front > 0.3 ? 1 : 0);
      push -= 0.036 * m; dark = Math.max(dark, sstep(0.05, 0.6, m));
    }
    if (y > CH.c + 0.02) push -= 0.0028 * Math.max(0, Math.sin((y - CH.c) * 78)) ** 3 * clamp((y - CH.c - 0.02) / 0.08, 0, 1) * (1 - y / CH.H); // faint growth rings up the cone
    const k = (r + push) / r; x *= k; z *= k; P.setXYZ(i, x, y, z);
    // pencil grey, shaded darker down one side and over the lower face, so the mouth is lost in shadow
    const v = 0.032 * (0.6 + 0.4 * clamp(0.5 + 0.5 * x / r, 0, 1)) * (1 - 0.6 * dark);
    col[i * 3] = v; col[i * 3 + 1] = v * 0.98; col[i * 3 + 2] = v * 0.95;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals(); return g;
}
let TALL_SKIN = null;
function tallSkin() { // leathery skin: blotches, creases around the limbs, and raised veins (shared by both monsters)
  if (!TALL_SKIN) {
    const vn = (x, y, pp, sd) => { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
      const H = (a, b) => chash(sd, ((a % pp) + pp) % pp, ((b % pp) + pp) % pp);
      return lerp(lerp(H(xi, yi), H(xi + 1, yi), sx), lerp(H(xi, yi + 1), H(xi + 1, yi + 1), sx), sy); };
    const px = pixels(128, (x, y) => {
      const u = x / 128, v = y / 128;
      const f = vn(u * 6, v * 6, 6, 901) * 0.5 + vn(u * 12, v * 12, 12, 902) * 0.3 + vn(u * 24, v * 24, 24, 903) * 0.2;
      const crease = Math.pow(Math.abs(Math.sin((v * 14 + vn(u * 3, v * 3, 3, 904) * 2.5) * Math.PI)), 10);
      const vein = Math.pow(1 - Math.abs(vn(u * 5, v * 5, 5, 905) * 2 - 1), 14);
      return [10, 10, 10, clamp(0.5 + (f - 0.5) * 0.6 - crease * 0.3 + vein * 0.35, 0, 1)];
    });
    TALL_SKIN = tex(normalMap(px.height, 3.2), false); TALL_SKIN.wrapS = TALL_SKIN.wrapT = THREE.RepeatWrapping; TALL_SKIN.repeat.set(2, 3);
  }
  return TALL_SKIN;
}
function buildCreature(o = {}) {
  const LS = o.legScale || 1, AS = o.armScale || 1, TK = o.thick || 1, hipY = 0.06 + 1.3 * LS;
  tallSkin();
  const skin = new THREE.MeshPhysicalMaterial({ color: 0x060606, roughness: 0.78, metalness: 0, specularIntensity: 0.12, sheen: 0.75, clearcoat: o.head === 'cone' ? 0.32 : 0, clearcoatRoughness: 0.5, sheenColor: new THREE.Color(0x14181b), sheenRoughness: 0.6, normalMap: TALL_SKIN, normalScale: new THREE.Vector2(0.65, 0.65) });
  const claw = new THREE.MeshPhysicalMaterial({ color: 0x0c0b0a, roughness: 0.38, metalness: 0, specularIntensity: 0.5, clearcoat: 0.4, clearcoatRoughness: 0.35 });
  const eyeM = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.7, 2.8, 2.7), toneMapped: false });
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const mesh = (geo, mat, parent) => { const m = new THREE.Mesh(geo, mat); parent.add(m); return m; };
  const grp = (name, parent, x, y, z) => { const o = new THREE.Group(); o.name = name; o.position.set(x, y, z); parent.add(o); return o; };
  const g = new THREE.Group(); g.name = o.kind || 'tall';
  // legs hang from the root so the body can fold forward over them
  for (const [S, sd] of [['L', -1], ['R', 1]]) {
    const hip = grp('hip' + S, g, sd * 0.1, hipY, 0);
    mesh(taperTube([V(0, 0.03, 0), V(sd * 0.005, -0.3, 0.012), V(0, -0.6, 0.008), V(0, -0.64, 0.02)], [0.082, 0.07, 0.054, 0.06], 14, 6).scale(TK, LS, TK), skin, hip);
    const knee = grp('knee' + S, hip, 0, -0.64 * LS, 0);
    mesh(taperTube([V(0, 0.02, 0.012), V(0, -0.3, -0.004), V(0, -0.6, -0.01), V(0, -0.655, 0)], [0.058, 0.046, 0.032, 0.036], 12, 6).scale(TK, LS, TK), skin, knee);
    const ankle = grp('ankle' + S, knee, 0, -0.66 * LS, 0);
    mesh(taperTube([V(0, 0.02, -0.035), V(0, -0.02, 0.04), V(0, -0.045, 0.15)], [0.034, 0.036, 0.026], 12, 5, 0.62), skin, ankle);
    for (let k = 0; k < 3; k++) { // long splayed toes ending in claws
      const ox = (k - 1) * 0.024;
      mesh(taperTube([V(ox, -0.045, 0.14), V(ox * 1.3, -0.055, 0.21), V(ox * 1.5, -0.06, 0.25)], [0.013, 0.011, 0.008], 8, 4), skin, ankle);
      mesh(taperTube([V(ox * 1.5, -0.058, 0.245), V(ox * 1.55, -0.066, 0.285)], [0.0075, 0.0008], 6, 3), claw, ankle);
    }
  }
  const spine = grp('spine', g, 0, hipY + 0.06, 0);
  mesh(torsoGeo(), skin, spine);
  for (const sd of [-1, 1]) {
    mesh(taperTube([V(sd * 0.02, 0.775, 0.083), V(sd * 0.11, 0.765, 0.07), V(sd * 0.2, 0.72, 0.028)], [0.011, 0.013, 0.012], 8, 5), skin, spine); // collarbone
    mesh(taperTube([V(sd * 0.034, 0.95, 0.045), V(sd * 0.022, 0.86, 0.07), V(sd * 0.012, 0.79, 0.082)], [0.008, 0.01, 0.007], 8, 5), skin, spine); // a cord down the neck
  }
  const neck = grp('neck', spine, 0, 0.78, 0.012);
  mesh(taperTube([V(0, -0.02, 0), V(0, 0.08, 0.022), V(0, 0.17, 0.05)], [0.056, 0.042, 0.038], 12, 5), skin, neck);
  const head = grp('head', neck, 0, 0.17, 0.05);
  if (o.head === 'cone') { // a pale face that glows faintly; the black of the head runs up into the point
    const hm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, emissive: 0x000000, emissiveIntensity: 0 });
    hm.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance *= vColor.rgb;'); };
    hm.customProgramCacheKey = () => 'cone-head-1';
    const hd = mesh(coneHeadGeo(), hm, head); hd.position.set(0, 0.13, 0.012);
    const sclM = new THREE.MeshStandardMaterial({ color: 0xd9d3c6, roughness: 0.35, emissive: 0xd9d3c6, emissiveIntensity: 0.42 });
    const irisM = new THREE.MeshBasicMaterial({ color: 0x30281f }), pupM = new THREE.MeshBasicMaterial({ color: 0x040404 }), hiM = new THREE.MeshBasicMaterial({ color: 0xf4f4f0 });
    for (const sd of [-1, 1]) {
      const eg = new THREE.Group(); eg.name = sd < 0 ? 'eyeL' : 'eyeR';
      const rr = chR(CH.eyeY); eg.position.set(sd * CH.eyeX, CH.eyeY + 0.005, Math.sqrt(rr * rr - CH.eyeX * CH.eyeX) - 0.024); hd.add(eg); // set a little high, so the upper lid covers the top of it
      eg.add(new THREE.Mesh(new THREE.SphereGeometry(0.025, 20, 16), sclM));
      const iris = new THREE.Mesh(new THREE.CircleGeometry(0.0115, 24), irisM); iris.position.z = 0.0241; eg.add(iris);
      const pup = new THREE.Mesh(new THREE.CircleGeometry(0.0055, 18), pupM); pup.position.z = 0.0245; eg.add(pup);
      const hi = new THREE.Mesh(new THREE.CircleGeometry(0.002, 8), hiM); hi.position.set(0.004, 0.004, 0.0248); eg.add(hi);
      eg.userData.pupil = pup; eg.userData.iris = iris;
    }
    // a mouth below the eyes: shut it is just a crease; when it screams it splits wide, ringed with thin teeth
    const my = CH.eyeY - 0.072, mz = chR(my), mouth = new THREE.Group(); mouth.name = 'mouth'; mouth.position.set(0, my, mz + 0.004); hd.add(mouth);
    const gum = new THREE.MeshStandardMaterial({ color: 0x2a0709, roughness: 0.4, emissive: 0x2a0508, emissiveIntensity: 1 });
    const cav = new THREE.Mesh(new THREE.SphereGeometry(0.034, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x020001, side: THREE.DoubleSide }));
    cav.rotation.x = -Math.PI / 2; cav.scale.set(1, 0.6, 1); mouth.add(cav);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.006, 8, 28), gum); mouth.add(lip);
    const toothM = new THREE.MeshStandardMaterial({ color: 0xcfc6ad, roughness: 0.35, emissive: 0x2a261c, emissiveIntensity: 1 });
    for (let k = 0; k < 14; k++) { const a = (k / 14) * Math.PI * 2, tooth = new THREE.Mesh(new THREE.ConeGeometry(0.0035, 0.016 + 0.006 * Math.abs(Math.sin(k * 2.3)), 5), toothM);
      tooth.position.set(Math.cos(a) * 0.031, Math.sin(a) * 0.031, 0.002); tooth.rotation.z = a + Math.PI / 2; mouth.add(tooth); }
    mouth.scale.set(0.9, 0.04, 0.5);
    const face = new THREE.Object3D(); face.name = 'face'; face.position.set(0, CH.eyeY - 0.03, chR(CH.eyeY) + 0.02); hd.add(face);
  } else {
    const skull = mesh(headGeo(), skin, head); skull.position.set(0, 0.13, 0.012);
    for (const sd of [-1, 1]) { const e = mesh(new THREE.SphereGeometry(0.017, 14, 12), eyeM, skull); e.scale.set(1.05, 0.8, 0.55); e.rotation.z = -sd * 0.3; e.position.set(sd * 0.04, 0.03, 0.084); }
  }
  // arms hang past the knees and end in four long jointed fingers and a thumb; the palms face the thighs
  for (const [S, sd] of [['L', -1], ['R', 1]]) {
    const sh = grp('sh' + S, spine, sd * 0.225, 0.71, 0.01);
    mesh(taperTube([V(0, 0.03, 0), V(sd * 0.004, -0.34, 0.006), V(0, -0.65, 0), V(0, -0.685, -0.012)], [0.068, 0.055, 0.04, 0.047], 12, 6).scale(TK, AS, TK), skin, sh);
    const el = grp('el' + S, sh, 0, -0.685 * AS, 0);
    mesh(taperTube([V(0, 0.015, -0.012), V(0, -0.36, 0.004), V(0, -0.69, 0), V(0, -0.72, 0)], [0.044, 0.036, 0.024, 0.027], 12, 6, 0.85).scale(TK, AS, TK), skin, el);
    const wr = grp('wr' + S, el, 0, -0.72 * AS, 0);
    const palm = mesh(new THREE.SphereGeometry(0.042, 14, 12), skin, wr); palm.scale.set(0.5, 1.25, 0.95); palm.position.y = -0.045;
    for (let f = 0; f < 4; f++) {
      const L1 = [0.1, 0.112, 0.108, 0.09][f], L2 = L1 * 0.82, L3 = L1 * 0.68;
      let q = grp(`f${S}${f}_1`, wr, -sd * 0.004, -0.088, (f - 1.5) * 0.021); q.rotation.x = (f - 1.5) * 0.09;
      mesh(taperTube([V(0, 0.006, 0), V(0, -L1 * 0.2, 0), V(0, -L1, 0)], [0.0125, 0.011, 0.0095], 8, 4), skin, q);
      q = grp(`f${S}${f}_2`, q, 0, -L1, 0);
      mesh(taperTube([V(0, 0.004, 0), V(0, -L2 * 0.2, 0), V(0, -L2, 0)], [0.0105, 0.0092, 0.008], 8, 4), skin, q);
      q = grp(`f${S}${f}_3`, q, 0, -L2, 0);
      mesh(taperTube([V(0, 0.003, 0), V(0, -L3, 0)], [0.0085, 0.0068], 8, 4), skin, q);
      mesh(taperTube([V(0, -L3 + 0.004, 0), V(-sd * 0.004, -L3 - 0.03, 0), V(-sd * 0.012, -L3 - 0.062, 0)], [0.0068, 0.0042, 0.0006], 6, 4), claw, q);
    }
    let th = grp(`f${S}4_1`, wr, -sd * 0.012, -0.05, 0.034); th.rotation.set(-0.5, 0, -sd * 0.25);
    mesh(taperTube([V(0, 0, 0), V(0, -0.075, 0)], [0.012, 0.0095], 8, 4), skin, th);
    th = grp(`f${S}4_2`, th, 0, -0.075, 0);
    mesh(taperTube([V(0, 0, 0), V(0, -0.06, 0)], [0.0095, 0.0075], 8, 4), skin, th);
    mesh(taperTube([V(0, -0.056, 0), V(0, -0.1, 0.006)], [0.0072, 0.0006], 6, 4), claw, th);
  }
  g.rig = rigOf(g); g.userData = { kind: o.kind || 'tall', hipY, spineY: hipY + 0.06, tilt: o.tilt || 0 };
  if (o.kind) { g.updateMatrixWorld(true); g.userData.height = new THREE.Box3().setFromObject(g).max.y; g.userData.pad = 0.15; }
  g.visible = false; scene.add(g);
  return g;
}
// the named joints of a tall one (works on clones too, since names are copied and references are not)
function rigOf(g) {
  const n = (k) => g.getObjectByName(k);
  const R = { root: g, spine: n('spine'), neck: n('neck'), head: n('head'), eyes: [n('eyeL'), n('eyeR')].filter(Boolean), mouth: n('mouth'), face: n('face'), st: { tw: 0, twT: 2 + Math.random() * 3, twDir: 1 } };
  for (const S of ['L', 'R']) {
    for (const j of ['hip', 'knee', 'ankle', 'sh', 'el', 'wr']) R[j + S] = n(j + S);
    R['f' + S] = [0, 1, 2, 3, 4].map((f) => [1, 2, 3].map((j) => n(`f${S}${f}_${j}`)).filter(Boolean));
  }
  return R;
}
// pose it: a long loping walk, arms dangling a beat behind the stride; folding forward and clenching when it hunts
function poseTall(R, o) {
  const phase = o.phase || 0, amp = o.amp || 0, chase = o.chase || 0, t = o.t || 0, dt = o.dt || 0.016, lunge = o.lunge || 0, st = R.st;
  for (const [S, sd, off] of [['L', -1, 0], ['R', 1, Math.PI]]) {
    const sn = Math.sin(phase + off), cs = Math.cos(phase + off), hip = R['hip' + S], knee = R['knee' + S], ankle = R['ankle' + S];
    hip.rotation.x = -sn * (0.46 + chase * 0.14) * amp - 0.03 - chase * 0.12;
    knee.rotation.x = Math.max(0, cs) * (0.8 + chase * 0.35) * amp + 0.07 + chase * 0.14;
    ankle.rotation.x = -(hip.rotation.x + knee.rotation.x) * 0.75 + Math.max(0, -cs) * 0.25 * amp;
    hip.rotation.z = -sd * 0.025; hip.position.y = R.root.userData.hipY || 1.36;
  }
  const breath = Math.sin(t * 1.6) * 0.012;
  R.spine.position.y = (R.root.userData.spineY || 1.42) - Math.abs(Math.sin(phase)) * 0.03 * amp;
  R.spine.rotation.x = 0.1 + chase * 0.36 + breath + lunge * 0.25;
  R.spine.rotation.z = Math.sin(phase) * 0.03 * amp + Math.sin(t * 0.55) * 0.015 * (1 - amp);
  R.spine.rotation.y = Math.sin(phase) * 0.06 * amp;
  for (const [S, sd, off] of [['L', -1, Math.PI], ['R', 1, 0]]) {
    const sh = R['sh' + S], el = R['el' + S], wr = R['wr' + S], sw = Math.sin(phase + off - 0.55);
    sh.rotation.x = sw * (0.3 + chase * 0.3) * amp - chase * 0.2 - lunge * 1.25 + breath * 2;
    sh.rotation.z = -sd * (0.1 + chase * 0.08 + lunge * 0.15) - sd * Math.sin(t * 1.6) * 0.01;
    el.rotation.x = -(0.16 + chase * 0.3 + lunge * 0.25) - (0.5 + 0.5 * Math.sin(phase + off - 1.3)) * 0.18 * amp;
    el.rotation.z = sd * 0.12;
    wr.rotation.x = -0.08 + Math.sin(phase + off - 1.7) * 0.16 * amp - lunge * 0.2;
    R['f' + S].forEach((joints, f) => {
      const tw = Math.pow(Math.max(0, Math.sin(t * 3.1 + f * 1.9 + sd)), 18) * 0.5;
      const curl = 0.16 + chase * 0.32 + lunge * 0.4 + tw;
      joints.forEach((j, k) => { if (f < 4) j.rotation.z = -sd * curl * (k === 0 ? 0.6 : 1); });
    });
  }
  // the head follows what it is looking at, and every so often snaps into a sharp tilt
  st.twT -= dt;
  if (st.twT <= 0) { st.twT = (chase > 0.5 ? 1.2 : 2.5) + Math.random() * 3.5; st.tw = 1; st.twDir = Math.random() < 0.5 ? -1 : 1; }
  st.tw = Math.max(0, st.tw - dt * 2.4);
  const twist = (st.tw > 0.75 ? 1 : st.tw / 0.75) * st.twDir;
  const ly = o.lookYaw || 0, lp = o.lookPitch || 0;
  R.neck.rotation.set(-R.spine.rotation.x * 0.45 + lp * 0.35, ly * 0.4, 0);
  R.head.rotation.set(-R.spine.rotation.x * 0.35 + lp * 0.65, ly * 0.6, twist * 0.42 + Math.sin(t * 0.7) * 0.05);
  // the eyes in their holes glance slowly about, now and then darting
  if (R.eyes) for (const ey of R.eyes) ey.rotation.set(0.12 * Math.sin(t * 0.6), 0.32 * Math.sin(t * 0.4) + 0.15 * Math.sin(t * 1.7), 0);
  const tilt = R.root.userData.tilt || 0; // its head lolls over to one side, always
  R.head.rotation.z += tilt; R.neck.rotation.z += tilt * 0.3;
  // sitting on the floor: knees jutting up to the sides, long arms reaching forward to the floor, the head up and watching
  const sit = o.sit || 0;
  if (sit > 0) {
    const e = sit * sit * (3 - 2 * sit), hipY0 = R.root.userData.hipY || 1.36, drop = (hipY0 - 0.2) * e;
    for (const [S, sd] of [['L', -1], ['R', 1]]) {
      const hip = R['hip' + S], knee = R['knee' + S], ankle = R['ankle' + S], sh = R['sh' + S], el = R['el' + S], wr = R['wr' + S];
      hip.position.y = hipY0 - drop;
      hip.rotation.x = lerp(hip.rotation.x, -2.7, e); hip.rotation.z = lerp(hip.rotation.z, sd * 0.24, e);
      knee.rotation.x = lerp(knee.rotation.x, 2.55, e); ankle.rotation.x = -(hip.rotation.x + knee.rotation.x);
      sh.rotation.x = lerp(sh.rotation.x, -1.75, e); sh.rotation.z = lerp(sh.rotation.z, sd * 0.2, e);
      el.rotation.x = lerp(el.rotation.x, 1.45, e); el.rotation.z = lerp(el.rotation.z, 0, e);
      wr.rotation.x = lerp(wr.rotation.x, 0.15, e);
    }
    R.spine.position.y -= drop; R.spine.rotation.x = lerp(R.spine.rotation.x, 0.25, e); R.spine.rotation.y *= 1 - e; R.spine.rotation.z *= 1 - e;
    R.neck.rotation.x = lerp(R.neck.rotation.x, -0.3 + lp * 0.35, e); R.head.rotation.x = lerp(R.head.rotation.x, -0.25 + lp * 0.6, e);
  }
  // the attack: the lolling head snaps upright to face you, both arms come up and open wide, the fingers splay,
  // the eyes widen with the pupils shrinking to pins, and the mouth splits open and stays open
  const atk = o.attack || 0, scr = o.scream || 0, jk = o.jerk || 0;
  if (atk > 0) {
    R.head.rotation.z -= tilt * atk; R.neck.rotation.z -= tilt * 0.3 * atk;
    R.head.rotation.x = lerp(R.head.rotation.x, -0.12 + lp * 0.5, atk); R.head.rotation.y *= 1 - atk;
    for (const [S, sd] of [['L', -1], ['R', 1]]) {
      const sh = R['sh' + S], el = R['el' + S], wr = R['wr' + S];
      sh.rotation.x = lerp(sh.rotation.x, -1.3 + Math.sin(t * 9 + sd) * 0.04, atk); sh.rotation.z = lerp(sh.rotation.z, -sd * 1.05, atk);
      el.rotation.x = lerp(el.rotation.x, -0.55, atk); el.rotation.z = lerp(el.rotation.z, sd * 0.15, atk); wr.rotation.x = lerp(wr.rotation.x, 0.35, atk);
      R['f' + S].forEach((joints, f) => joints.forEach((j, k) => { if (f < 4) j.rotation.z = lerp(j.rotation.z, sd * 0.15 * (k === 0 ? 1 : 0.3) + (jk > 0.5 ? -sd * 0.6 : 0), atk); }));
    }
  }
  if (jk > 0) { R.head.rotation.z += (Math.random() - 0.5) * 0.25 * jk; R.head.rotation.x += (Math.random() - 0.5) * 0.12 * jk; }
  if (R.mouth) { const open = Math.max(scr, Math.pow(Math.max(0, Math.sin(t * 0.37 + 1)), 40) * 0.15); R.mouth.scale.set(1.0 + 0.35 * open, 0.04 + 1.25 * open * (1 + Math.sin(t * 31) * 0.05 * open), 0.5 + 0.5 * open); }
  if (R.eyes) for (const ey of R.eyes) { ey.scale.setScalar(1 + 0.28 * atk); const pu = ey.userData.pupil; if (pu) pu.scale.setScalar(1 - 0.6 * atk); if (atk > 0) ey.rotation.set(0, 0, 0); }
}
/* ================= the hooded one (Level 2) ================= */
// a long, sagging, worried face: inner brows raised, droopy dark eyes over heavy bags, a long nose, the mouth hanging open and turned down
function hoodFaceGeo() {
  const R0 = 0.1, g = new THREE.SphereGeometry(R0, 128, 96); g.rotateY(-Math.PI / 2);
  const P = g.attributes.position, col = new Float32Array(P.count * 3);
  const G = (x, y, z, cx, cy, cz, sx, sy, sz) => Math.exp(-(((x - cx) / sx) ** 2 + ((y - cy) / sy) ** 2 + ((z - cz) / sz) ** 2));
  const segD = (px, py, ax, ay, bx, by) => { const vx = bx - ax, vy = by - ay, t = clamp(((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy), 0, 1); return Math.hypot(px - ax - vx * t, py - ay - vy * t); };
  for (let i = 0; i < P.count; i++) {
    const ux = P.getX(i) / R0, uy = P.getY(i) / R0, uz = P.getZ(i) / R0, chin = sstep(0.1, -0.95, uy), front = Math.max(0, uz), fm = uz > 0.35 ? 1 : 0;
    const x = ux * R0 * 0.72 * (1 - 0.26 * chin * chin), y = uy * R0 * 1.45, z = uz * R0 * 0.86 * (uz < 0 ? 1.05 : 1);
    let push = 0, dark = 0, red = 0, eye = 0, gapK = 0;
    // a long nose with a heavy tip
    push += 0.032 * G(x, y, z, 0, -0.025, 0.09, 0.011, 0.042, 0.05) * front + 0.014 * G(x, y, z, 0, -0.062, 0.09, 0.017, 0.013, 0.05) * front;
    red += G(x, y, z, 0, -0.064, 0.09, 0.016, 0.012, 0.05) * front * 0.5;
    for (const sd of [-1, 1]) {
      const ex = x - sd * 0.033, out = sd * ex;
      // deep sockets, darkening to a reddish brown-black
      const so = G(x, y, z, sd * 0.033, 0.022, 0.08, 0.026, 0.019, 0.05); push -= 0.02 * so; dark = Math.max(dark, sstep(0.2, 0.85, so) * 0.85);
      // a narrow, drooping eye: the outer corner sags lower than the inner
      const yc = 0.021 - 0.2 * out, slit = Math.exp(-((ex / 0.0145) ** 2) - (((y - yc) / 0.0045) ** 2)) * fm; eye = Math.max(eye, slit);
      // heavy bags below, with a dark crease under each
      push += 0.0045 * G(x, y, z, sd * 0.034, 0.004, 0.08, 0.017, 0.0065, 0.05) * front;
      dark = Math.max(dark, Math.exp(-((ex / 0.018) ** 2) - (((y + 0.006) / 0.0028) ** 2)) * fm * 0.6);
      // worried brows: raised at the inner end, falling away outward
      const bd = segD(x, y, sd * 0.011, 0.066, sd * 0.057, 0.043); push += 0.0055 * Math.exp(-((bd / 0.006) ** 2)) * fm;
      // hollow, sagging cheeks and deep lines from the nose down past the mouth
      push -= 0.009 * G(x, y, z, sd * 0.05, -0.045, 0.07, 0.02, 0.03, 0.05);
      const nd = segD(x, y, sd * 0.017, -0.05, sd * 0.034, -0.112); const fold = Math.exp(-((nd / 0.0035) ** 2)) * fm; push -= 0.003 * fold; dark = Math.max(dark, fold * 0.45);
      push -= 0.008 * G(x, y, z, sd * 0.06, 0.04, 0.05, 0.02, 0.03, 0.04); // sunken temples
      const nos = G(x, y, z, sd * 0.009, -0.07, 0.09, 0.005, 0.004, 0.05) * front; dark = Math.max(dark, nos);
    }
    // the mouth hangs open in a down-turned oval, a fuller lower lip beneath it
    const my = -0.1 - 1.6 * x * x, gap = clamp(1 - (x / 0.019) ** 2 - ((y - my) / 0.0062) ** 2, 0, 1) * fm; gapK = sstep(0, 0.35, gap); push -= 0.012 * gap;
    push += 0.0045 * G(x, y, z, 0, my - 0.011, 0.075, 0.022, 0.006, 0.04) * front;
    red += G(x, y, z, 0, my - 0.011, 0.075, 0.022, 0.006, 0.04) * front * 0.35;
    // a long chin
    push += 0.006 * G(x, y, z, 0, -0.13, 0.07, 0.02, 0.016, 0.05) * front;
    // wrinkles: across the forehead, bowing up between the raised brows, and fanning from the eyes
    let wr = 0;
    if (uz > 0.25) {
      const yy = y - 0.014 * Math.exp(-((x / 0.028) ** 2));
      wr += Math.sin(yy * Math.PI / 0.0072) * sstep(0.06, 0.082, yy) * (1 - sstep(0.118, 0.138, yy)) * sstep(0.06, 0.02, Math.abs(x));
      for (const sd of [-1, 1]) { const ex = x - sd * 0.058, ey = y - 0.018, rr = Math.hypot(ex, ey); if (rr < 0.026 && sd * x > 0.045) wr += Math.sin(Math.atan2(ey, ex) * 13) * 0.6 * (1 - rr / 0.026); }
    }
    push += wr * 0.0019;
    const len = Math.hypot(x, y, z) || 1;
    P.setXYZ(i, x + (x / len) * push, y + (y / len) * push, z + (z / len) * push);
    // warm peach-yellow skin, shading darker and more orange toward the edges of the face
    const edge = 1 - 0.5 * sstep(0.5, 0.95, 1 - uz);
    let r = 0.8 * edge, gg = 0.56 * edge * edge, b = 0.33 * edge * edge;
    r = lerp(r, 0.95, red * 0.5); gg = lerp(gg, 0.42, red * 0.4); b = lerp(b, 0.3, red * 0.4);
    r = lerp(r, 0.16, dark); gg = lerp(gg, 0.045, dark); b = lerp(b, 0.035, dark);
    r = lerp(r, 0.03, eye); gg = lerp(gg, 0.012, eye); b = lerp(b, 0.01, eye);
    r = lerp(r, 0.04, gapK); gg = lerp(gg, 0.01, gapK); b = lerp(b, 0.01, gapK);
    const cr = clamp(-wr, 0, 1) * 0.42, dim = 0.55;
    col[i * 3] = r * (1 - cr) * dim; col[i * 3 + 1] = gg * (1 - cr) * dim; col[i * 3 + 2] = b * (1 - cr) * dim;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals(); return g;
}
// the hood: a deep dark hollow round the face, one long sharp point straight up and another jutting to the right
function hoodShellGeo() {
  const R0 = 0.2, g = new THREE.SphereGeometry(R0, 64, 48); g.rotateY(-Math.PI / 2);
  const P = g.attributes.position;
  for (let i = 0; i < P.count; i++) {
    const ux = P.getX(i) / R0, uy = P.getY(i) / R0, uz = P.getZ(i) / R0;
    let x = ux * R0 * 0.95, y = uy * R0 * 1.15, z = uz * R0;
    z -= sstep(0.5, 0.82, uz) * Math.exp(-((ux / 0.7) ** 2) - (((uy + 0.06) / 0.9) ** 2)) * 0.27;
    const pu = Math.pow(Math.max(0, uy), 6); y += pu * 0.44; z -= pu * 0.08;
    const pr = Math.pow(Math.max(0, ux * 0.9 + uy * 0.3 - uz * 0.1), 7); x += pr * 0.42; y += pr * 0.1;
    if (uy < -0.3) { const f = sstep(-0.3, -1, uy); x *= 1 + f * 0.35; z *= 1 + f * 0.2; y -= f * 0.06; }
    P.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals(); return g;
}
// the robe: falls to the floor in heavy folds, its hem ragged and uneven
function robeGeo() {
  const prof = [[0.43, 0], [0.42, 0.08], [0.38, 0.4], [0.33, 0.8], [0.29, 1.15], [0.27, 1.38], [0.25, 1.5], [0.19, 1.6], [0.1, 1.68], [0.06, 1.72]];
  const g = new THREE.LatheGeometry(new THREE.SplineCurve(prof.map(([r, y]) => new THREE.Vector2(r, y))).getPoints(48), 48, Math.PI);
  const P = g.attributes.position;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), r = Math.hypot(x, z); if (r < 1e-4) continue;
    const ang = Math.atan2(x, z), fold = Math.sin(ang * 9 + Math.sin(ang * 3) * 1.5) * 0.024 * (1 - sstep(0.2, 1.4, y)) + Math.sin(ang * 17) * 0.006, k = (r + fold) / r;
    const hem = y < 0.05 ? (Math.sin(ang * 5) * 0.025 + Math.sin(ang * 11) * 0.012) * (1 - y / 0.05) : 0;
    P.setXYZ(i, x * k, Math.max(0.005, y + hem), z * k * 0.8);
  }
  g.computeVertexNormals(); return g;
}
function buildHooded() {
  const cloth = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.96, side: THREE.DoubleSide });
  const hoodM = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.96 });
  // the face gives off a faint light of its own, so it hangs pale in the dark of the hood (the sockets and eyes stay dark)
  const faceM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.84, emissive: 0xffe6c8, emissiveIntensity: 0.45 });
  faceM.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance *= vColor.rgb;'); };
  faceM.customProgramCacheKey = () => 'hood-face-1';
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const g = new THREE.Group(); g.name = 'hooded';
  const body = new THREE.Group(); body.name = 'hbody'; g.add(body);
  body.add(new THREE.Mesh(robeGeo(), cloth));
  for (const sd of [-1, 1]) body.add(new THREE.Mesh(taperTube([V(sd * 0.22, 1.5, 0), V(sd * 0.29, 1.1, 0.03), V(sd * 0.33, 0.72, 0.07)], [0.07, 0.08, 0.115], 12, 6), cloth)); // long sleeves
  const neck = new THREE.Group(); neck.name = 'hneck'; neck.position.set(0, 1.66, 0.01); body.add(neck);
  const head = new THREE.Group(); head.name = 'head'; head.position.set(0, 0.12, 0.02); neck.add(head);
  const shell = new THREE.Mesh(hoodShellGeo(), hoodM); shell.position.set(0, 0.06, -0.02); head.add(shell);
  // a Faceling (the archive's Entity 9): a person-shaped thing in clothes for the level, with no face at all, just smooth pale skin
  const blank = new THREE.SphereGeometry(0.1, 48, 32); blank.scale(0.72, 1.45, 0.86);
  const face = new THREE.Mesh(blank, new THREE.MeshStandardMaterial({ color: 0xd9c9b8, roughness: 0.7, emissive: 0xffe6c8, emissiveIntensity: 0.16 })); face.position.set(0, -0.01, 0.05); face.scale.setScalar(1.2); head.add(face);
  const box = new THREE.Box3().setFromObject(g);
  g.userData = { kind: 'hood', height: box.max.y, pad: 0.05 }; // it stands with its hood almost scraping the low ceiling
  g.rig = hoodRigOf(g); g.visible = false; scene.add(g);
  return g;
}
function hoodRigOf(g) { return { root: g, body: g.getObjectByName('hbody'), neck: g.getObjectByName('hneck'), head: g.getObjectByName('head'), st: { tw: 0, twT: 3, twDir: 1 } }; }
// it glides with a slow sway, leaning in as it comes; held perfectly still while you look at it, head slowly tilting
function poseHood(R, o) {
  const t = o.t || 0, dt = o.dt || 0.016, amp = o.amp || 0, chase = o.chase || 0, mv = o.still ? 0 : 1, st = R.st;
  R.body.position.y = 0.012 + mv * Math.sin(t * 1.4) * 0.012;
  R.body.rotation.x = mv * (amp * 0.12 + chase * 0.06 + Math.sin(t * 0.9) * 0.01) + (o.lunge ? 0.2 : 0);
  R.body.rotation.z = mv * Math.sin(t * 0.7) * 0.025;
  st.twT -= dt;
  if (st.twT <= 0) { st.twT = 2 + Math.random() * 4; st.tw = 1; st.twDir = Math.random() < 0.5 ? -1 : 1; }
  st.tw = Math.max(0, st.tw - dt * 0.5);
  const ly = o.lookYaw || 0, lp = o.lookPitch || 0;
  R.neck.rotation.set(-R.body.rotation.x * 0.6 + lp * 0.3, ly * 0.45, 0);
  R.head.rotation.set(lp * 0.6, ly * 0.55, Math.sin(st.tw * Math.PI) * 0.35 * st.twDir + (o.still ? 0.12 : 0));
}
// the black model: a rigged mesh whose bones are driven in code (walk, hunt, look, sit)
const MB = { hip: ['Bone', 'Bone.001', 'Bone.002', 'Bone.003'], head: 'Bone.006', armL: ['Bone.004', 'Bone.007', 'Bone.008'], armR: ['Bone.005', 'Bone.012', 'Bone.013'],
  handL: ['Bone.009', 'Bone.010', 'Bone.011'], handR: ['Bone.014', 'Bone.015', 'Bone.016'], legL: ['Bone.019', 'Bone.020'], legR: ['Bone.017', 'Bone.018'] };
const bk = (n) => n.replace(/[^A-Za-z0-9_]/g, ''); // the glTF loader drops the dots from bone names
function buildMonstr(kind = 'tall') {
  const g = new THREE.Group(); g.name = kind;
  // wet, oily black: veined leathery skin under a thin clearcoat, with a dull red sheen where the light grazes it
  const src = cloneSkinned(monstrGeo), mat = new THREE.MeshPhysicalMaterial({
    color:0x0c090a,roughness:.5,metalness:0,clearcoat:.5,clearcoatRoughness:.34,sheen:.42,sheenColor:new THREE.Color(0x4a2424),sheenRoughness:.45,
    normalMap:tallSkin(),normalScale:new THREE.Vector2(.5,.5),side:THREE.DoubleSide
  });
  const bones = {}; let skinned = null;
  src.traverse((o) => { if (o.isMesh) { o.material = mat; o.frustumCulled = false; if (o.isSkinnedMesh) skinned = o; } if (o.isBone) bones[bk(o.name)] = o; });
  src.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(src);
  src.position.set(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
  const pivot = new THREE.Group(); pivot.rotation.y = -Math.PI / 2; pivot.add(src); // the model faces +x; the game's forward is +z
  const body = new THREE.Group(); body.add(pivot); g.add(body);
  // remember each bone's rest rotation and its orientation in model space, so turns can be given about model axes
  src.updateMatrixWorld(true); const inv = new THREE.Quaternion(); src.getWorldQuaternion(inv).invert();
  const rest = {};
  for (const [n, bn] of Object.entries(bones)) { const wq = new THREE.Quaternion(); bn.getWorldQuaternion(wq); rest[n] = { q: bn.quaternion.clone(), mq: inv.clone().multiply(wq) }; }
  g.rig = { body, bones, rest, head: bones[bk(MB.head)] || body, st: { tw: 0, twT: 2, twDir: 1, tx: 0, ty: 0 } };
  // eyeshine: two pin-points of light set into the front of its wide head, and a face point for the scare to frame
  g.updateMatrixWorld(true);
  if (skinned && g.rig.head !== body) {
    const hb = skinned.skeleton.bones.indexOf(g.rig.head), Pq = skinned.geometry.attributes.position, SI = skinned.geometry.attributes.skinIndex, SW = skinned.geometry.attributes.skinWeight, v = new THREE.Vector3();
    const pts = []; let y0 = 1e9, y1 = -1e9;
    for (let i = 0; i < Pq.count; i += 3) { let w = 0; for (let k = 0; k < 4; k++) if (SI.getComponent(i, k) === hb) w += SW.getComponent(i, k);
      if (w > 0.5) { skinned.getVertexPosition(i, v); v.applyMatrix4(skinned.matrixWorld); pts.push(v.x, v.y, v.z); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); } }
    const ey = y0 + (y1 - y0) * 0.5, eyeM = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 1.7, 1.25), toneMapped: false });
    const front = (x) => { let z = -1e9; for (let k = 0; k < pts.length; k += 3) if (Math.abs(pts[k] - x) < 0.035 && Math.abs(pts[k + 1] - ey) < 0.045) z = Math.max(z, pts[k + 2]); return z; };
    for (const sd of [-1, 1]) { const z = front(sd * 0.1); if (z < -1e8) continue;
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.013, 10, 8), eyeM); e.scale.set(1.3, 0.75, 0.6); e.position.copy(g.rig.head.worldToLocal(new THREE.Vector3(sd * 0.1, ey, z + 0.002))); g.rig.head.add(e); }
    const face = new THREE.Object3D(); face.position.copy(g.rig.head.worldToLocal(new THREE.Vector3(0, ey, (front(0) > -1e8 ? front(0) : 0.15) + 0.02))); g.rig.head.add(face); g.rig.face = face;
  }
  g.userData = { kind, glb: true, height: box.max.y - box.min.y, pad: 0.1 };
  g.visible = false; scene.add(g); return g;
}
const _ax = new THREE.Vector3(), _q = new THREE.Quaternion(), _qi = new THREE.Quaternion();
// set a bone to rest, then turn it by the given angles about the model's X (lean forward/back), Y (turn) and Z (side) axes
function turnBone(R, name, rx, ry, rz) {
  name = bk(name); const bn = R.bones[name]; if (!bn) return; const rs = R.rest[name];
  bn.quaternion.copy(rs.q); _qi.copy(rs.mq).invert();
  for (const [ang, x, y, z] of [[ry, 0, 1, 0], [rz, 0, 0, 1], [rx, 1, 0, 0]]) {
    if (!ang) continue; _ax.set(x, y, z).applyQuaternion(_qi); bn.quaternion.multiply(_q.setFromAxisAngle(_ax, ang));
  }
}
// model space: +x is the way it faces, z runs across its shoulders. "Swing" a limb forward = a turn about z.
function poseMonstr(m, o) {
  const R = m.rig; if (!R || !R.bones) return;
  const t = o.t || 0, amp = o.amp || 0, ch = o.chase || 0, sit = o.sit || 0, ph = o.phase || 0, still = o.still ? 1 : 0;
  const ly = o.lookYaw || 0, lp = o.lookPitch || 0, s = Math.sin(ph), c = Math.cos(ph), breathe = Math.sin(t * 1.3) * 0.03;
  // legs: a long stride, knees folding as each foot comes forward; sitting folds them right up
  for (const [leg, sd] of [[MB.legL, 1], [MB.legR, -1]]) {
    const sw = s * sd * 0.32 * amp, lift = Math.max(0, Math.cos(ph) * sd) * 0.45 * amp;
    turnBone(R, leg[0], 0, 0, -sw - lift * 0.4 - sit * 1.45);
    turnBone(R, leg[1], 0, 0, lift + sit * 1.9);
  }
  // spine: hunched over when it hunts, swaying side to side with each step
  const lean = 0.12 * ch + 0.18 * sit + breathe;
  MB.hip.forEach((n, k) => turnBone(R, n, Math.sin(ph) * 0.05 * amp * (k === 0 ? 1 : 0.5), ly * 0.08, -lean * (k ? 0.6 : 0.3)));
  // every so often the head snaps to a new angle and holds it, sharper and more often when it hunts
  const st = R.st || (R.st = { tw: 0, twT: 2, twDir: 1, tx: 0, ty: 0 }), dt = o.dt || 1 / 60;
  st.twT -= dt; if (st.twT <= 0) { st.twT = (ch > 0.5 ? 0.7 : 2.2) + Math.random() * 2.5; st.tx = (Math.random() - 0.5) * 0.5; st.ty = (Math.random() - 0.5) * 0.6; }
  st.tw = lerp(st.tw, 1, Math.min(1, dt * 30)); const tw = ch * 0.6 + 0.4;
  const atk = o.attack || 0, scr = o.scream || 0, jk = o.jerk || 0, shake = atk > 0 ? Math.sin(t * 43) * 0.05 * scr + (Math.random() - 0.5) * 0.08 * jk : 0;
  turnBone(R, MB.head, Math.sin(t * 0.37) * 0.06 + (still ? 0.25 : 0) + st.tx * tw * (1 - atk) + shake, ly * 0.7 + st.ty * tw * (1 - atk) + shake * 0.6, -lp * 0.8 + 0.1 * ch - 0.3 * scr + 0.25 * jk);
  // arms: hanging and swinging opposite the legs; reaching forward when it hunts
  for (const [arm, hand, sd] of [[MB.armL, MB.handL, 1], [MB.armR, MB.handR, -1]]) {
    const sw = -s * sd * 0.18 * amp, reach = 0.9 * ch + 0.45 * atk - 0.2 * jk;
    turnBone(R, arm[0], 0, 0, 0);
    turnBone(R, arm[1], sd * (0.08 * ch + 0.55 * atk * (1 - jk)), 0, -(sw + reach) + Math.sin(t * 0.9 + sd) * 0.04 + Math.sin(t * 17 + sd) * 0.03 * scr);
    turnBone(R, arm[2], 0, 0, -0.35 * ch - 0.5 * atk + Math.sin(t * 1.1 + sd) * 0.05);
    const curl = (0.25 + 0.7 * ch + Math.sin(t * 3 + sd) * 0.08 * (1 - ch)) * (1 - 0.8 * atk) + jk * 1.1 + Math.pow(Math.max(0, Math.sin(t * 2.3 + sd * 1.7)), 12) * 0.5 * ch;
    hand.forEach((n, k) => turnBone(R, n, 0, 0, -curl * (k === 1 ? 1 : 0.8)));
  }
  // the whole body bobs with the stride and drops when it sits
  R.body.position.y = Math.abs(c) * 0.04 * amp - 0.05 * amp - sit * 0.5 * (m.userData.height / 2.6); // a little lower mid-stride so the feet stay down
  R.body.rotation.set(0.22 * atk + 0.12 * jk, 0, Math.sin(t * 5) * 0.03 * scr);
}
// Level Fun's Partygoer: the rigged model from the pack (no animation of its own), walked and posed here,
// holding its red balloon by the string
function buildPartygoer(src) {
  const root = new THREE.Group(), body = cloneSkinned(src); let bal = null;
  body.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; if (/aloon/i.test(o.name)) bal = o; } });
  root.add(body); root.updateMatrixWorld(true);
  const box = new THREE.Box3(); body.traverse((o) => { if (o.isMesh && o !== bal) box.expandByObject(o); });
  const k = 2.12 / (box.max.y - box.min.y);
  body.scale.multiplyScalar(k); root.updateMatrixWorld(true);
  const balScale = new THREE.Vector3(1, 1, 1), balQ = new THREE.Quaternion();
  if (bal) { bal.getWorldScale(balScale); bal.getWorldQuaternion(balQ); bal.parent.remove(bal); }
  const b2 = new THREE.Box3().setFromObject(body); body.position.y -= b2.min.y; body.position.x -= (b2.min.x + b2.max.x) / 2; body.position.z -= (b2.min.z + b2.max.z) / 2;
  root.updateMatrixWorld(true);
  const bones = {}; body.traverse((o) => { if (o.isBone) bones[o.name.replace(/^CC_Base_/, '')] = o; });
  const rest = new Map(); for (const bn of Object.values(bones)) rest.set(bn, bn.quaternion.clone());
  let balG = null;
  if (bal) { // the balloon hangs from its string; remember where the bottom of the string is
    balG = new THREE.Group(); const inner = bal; inner.position.set(0, 0, 0); inner.quaternion.copy(balQ); inner.scale.copy(balScale);
    balG.add(inner); inner.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(inner);
    inner.position.set(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2); inner.castShadow = true; root.add(balG);
  }
  root.rig = { bones, rest, balG, head: bones.Head || body };
  root.userData = { kind: 'party', party: true, height: 2.12, pad: 0.15 };
  return root;
}
const _pq0 = new THREE.Quaternion(), _pq1 = new THREE.Quaternion(), _pq2 = new THREE.Quaternion(), _pax = new THREE.Vector3(), _pfw = new THREE.Vector3(), _pup = new THREE.Vector3(0, 1, 0), _phand = new THREE.Vector3();
function pgSpin(bn, axis, ang) { // turn a bone about a world axis
  if (!bn || !ang) return;
  bn.getWorldQuaternion(_pq1); _pq1.premultiply(_pq0.setFromAxisAngle(axis, ang));
  bn.parent.getWorldQuaternion(_pq2); bn.quaternion.copy(_pq2.invert().multiply(_pq1)); bn.updateMatrixWorld(true);
}
function posePartygoer(m, o) {
  const R = m.rig, B = R.bones; for (const [bn, q] of R.rest) bn.quaternion.copy(q);
  const a = clamp(o.amp || 0, 0, 1), ch = o.chase || 0, ph = (o.phase || 0) * 1.2, sn = Math.sin(ph), cs = Math.cos(ph), t = o.t || 0;
  m.position.y += Math.abs(sn) * 0.045 * a; m.updateMatrixWorld(true);
  _pax.set(1, 0, 0).applyQuaternion(m.quaternion); _pfw.set(0, 0, 1).applyQuaternion(m.quaternion);
  // hunched, leaning in harder when it chases; the head lolls to one side and turns to watch you
  pgSpin(B.Spine01, _pax, 0.08 + ch * 0.22 + sn * 0.02 * a); pgSpin(B.Spine02, _pax, 0.05 + ch * 0.12);
  pgSpin(B.NeckTwist01, _pup, (o.lookYaw || 0) * 0.45); pgSpin(B.Head, _pup, (o.lookYaw || 0) * 0.35);
  pgSpin(B.Head, _pfw, 0.28 + Math.sin(t * 0.7) * 0.08); pgSpin(B.Head, _pax, -(o.lookPitch || 0) * 0.5);
  // a stiff, long-legged walk
  pgSpin(B.L_Thigh, _pax, -sn * 0.5 * a); pgSpin(B.R_Thigh, _pax, sn * 0.5 * a);
  pgSpin(B.L_Calf, _pax, Math.max(0, cs) * 0.75 * a); pgSpin(B.R_Calf, _pax, Math.max(0, -cs) * 0.75 * a);
  // arms hang long at its sides and barely swing; reaching out when it's close behind you
  pgSpin(B.L_Upperarm, _pfw, -0.55); pgSpin(B.R_Upperarm, _pfw, 0.55);
  pgSpin(B.L_Upperarm, _pax, sn * 0.22 * a - ch * 0.5); pgSpin(B.R_Upperarm, _pax, -sn * 0.22 * a - ch * 0.15);
  pgSpin(B.L_Forearm, _pax, -0.25 - ch * 0.4); pgSpin(B.R_Forearm, _pax, -0.35);
  if (R.balG && B.R_Hand) { // the balloon string in its right hand, bobbing a little
    B.R_Hand.getWorldPosition(_phand); m.worldToLocal(_phand);
    R.balG.position.copy(_phand).add(_pax.set(0, -0.02, 0)); R.balG.rotation.set(Math.sin(t * 1.3) * 0.08, 0, Math.sin(t * 0.9) * 0.1 + sn * 0.05 * a);
  }
}
// any monster: pose it, and size it to the room
function poseMonster(m, o) {
  if (m.userData.party) return posePartygoer(m, o);
  if (m.userData.hound) return poseHound(m, o);
  if (m.userData.skin) { const now = performance.now(), dt = m.userData.lastT ? (now - m.userData.lastT) / 1000 : 1 / 60; m.userData.lastT = now; return poseSkinStealer(m, { ...o, dt }); }
  if (m.userData.spider) return poseSpider(m, o);
  if (m.userData.glb) return poseMonstr(m, o);
  if (m.userData.kind === 'hood') poseHood(m.rig || (m.rig = hoodRigOf(m)), o);
  else poseTall(m.rig || (m.rig = rigOf(m)), o);
}
const GIANT = 7.8; // Level 94's spider is massive: about 16 m tall, it steps over the houses
const monsterScale = (m) => L.outdoor ? (m.userData.spider ? GIANT : 1.12) : Math.min(1, (L.wh - (L.overhead || 0) - (m.userData.pad || 0.25)) / (m.userData.height || 2.72), (m.userData.maxH || 1e9) / (m.userData.height || 2.72)); // fits under the ceiling and anything hanging from it
const cellOf = (x, z) => [Math.floor(x / L.cs), Math.floor(z / L.cs)];
function losFast(ax, az, bx, bz) {
  const cs = L.cs; let i = Math.floor(ax / cs), j = Math.floor(az / cs); const ti = Math.floor(bx / cs), tj = Math.floor(bz / cs);
  const dx = bx - ax, dz = bz - az, si = Math.sign(dx), sj = Math.sign(dz);
  let tMaxX = si > 0 ? ((i + 1) * cs - ax) / dx : si < 0 ? (i * cs - ax) / dx : Infinity;
  let tMaxZ = sj > 0 ? ((j + 1) * cs - az) / dz : sj < 0 ? (j * cs - az) / dz : Infinity;
  const tdX = si ? cs / Math.abs(dx) : Infinity, tdZ = sj ? cs / Math.abs(dz) : Infinity;
  for (let guard = 0; (i !== ti || j !== tj) && guard < 80; guard++) {
    if (tMaxX < tMaxZ) { if (!openW(i, j, si, 0)) return false; i += si; tMaxX += tdX; }
    else { if (!openW(i, j, 0, sj)) return false; j += sj; tMaxZ += tdZ; }
  }
  return true;
}
// The same walk for baked light, in 3D: where it crosses a wall with a torn hole in it, low enough and inside the
// opening, the light goes through, so a lit closet spills a pool out across the floor beyond its hole.
function losBake(ax, ay, az, bx, by, bz) {
  const cs = L.cs; let i = Math.floor(ax / cs), j = Math.floor(az / cs); const ti = Math.floor(bx / cs), tj = Math.floor(bz / cs);
  const dx = bx - ax, dz = bz - az, si = Math.sign(dx), sj = Math.sign(dz);
  let tMaxX = si > 0 ? ((i + 1) * cs - ax) / dx : si < 0 ? (i * cs - ax) / dx : Infinity;
  let tMaxZ = sj > 0 ? ((j + 1) * cs - az) / dz : sj < 0 ? (j * cs - az) / dz : Infinity;
  const tdX = si ? cs / Math.abs(dx) : Infinity, tdZ = sj ? cs / Math.abs(dz) : Infinity;
  for (let guard = 0; (i !== ti || j !== tj) && guard < 80; guard++) {
    if (tMaxX < tMaxZ) {
      if (!openW(i, j, si, 0)) { const t = tMaxX, ei = si > 0 ? i : i - 1, z = az + dz * t, y = ay + (by - ay) * t;
        if (!(crawlHole(0, ei, j) && Math.abs(z - (j + 0.5) * cs) < HOLE_W / 2 && y < HOLE_H)) return false; }
      i += si; tMaxX += tdX;
    } else {
      if (!openW(i, j, 0, sj)) { const t = tMaxZ, ej = sj > 0 ? j : j - 1, x = ax + dx * t, y = ay + (by - ay) * t;
        if (!(crawlHole(1, i, ej) && Math.abs(x - (i + 0.5) * cs) < HOLE_W / 2 && y < HOLE_H)) return false; }
      j += sj; tMaxZ += tdZ;
    }
  }
  return true;
}
function los(ax, az, bx, bz) { return losFast(ax, az, bx, bz); }
function losOld(ax, az, bx, bz) {
  const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 0.3);
  let [pi, pj] = cellOf(ax, az);
  for (let s = 1; s <= n; s++) {
    const t = s / n, [ci, cj] = cellOf(ax + (bx - ax) * t, az + (bz - az) * t);
    if (ci !== pi || cj !== pj) {
      const di = Math.sign(ci - pi), dj = Math.sign(cj - pj);
      if (di && dj) { if (!((openW(pi, pj, di, 0) && openW(pi + di, pj, 0, dj)) || (openW(pi, pj, 0, dj) && openW(pi, pj + dj, di, 0)))) return false; }
      else if (!openW(pi, pj, di, dj)) return false;
      pi = ci; pj = cj;
    }
  }
  return true;
}
function bfs(si, sj, ti, tj, R = 30) {
  if (si === ti && sj === tj) return [];
  const key = (i, j) => `${i},${j}`, prev = new Map([[key(si, sj), null]]), q = [[si, sj]];
  for (let h = 0; h < q.length && h < 4000; h++) {
    const [i, j] = q[h];
    if (i === ti && j === tj) break;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ni = i + di, nj = j + dj, k = key(ni, nj);
      if (prev.has(k) || Math.abs(ni - si) > R || Math.abs(nj - sj) > R || !open(i, j, di, dj)) continue;
      prev.set(k, [i, j]); q.push([ni, nj]);
    }
  }
  if (!prev.has(key(ti, tj))) return null;
  const path = []; let c = [ti, tj];
  while (c && !(c[0] === si && c[1] === sj)) { path.unshift(c); c = prev.get(key(c[0], c[1])); }
  return path;
}
function spawnCreature(c = creature) {
  for (let tries = 0; tries < 40; tries++) {
    const giant = c.mesh && c.mesh.userData.spider && L.outdoor;
    const a = Math.random() * Math.PI * 2, d = giant ? 70 + Math.random() * 20 : 28 + Math.random() * 16, x = player.x + Math.cos(a) * d, z = player.z + Math.sin(a) * d;
    const [i, j] = cellOf(x, z);
    if (poolCell(i, j) || (!giant && los(player.x, player.z, (i + 0.5) * L.cs, (j + 0.5) * L.cs))) continue;
    c.x = (i + 0.5) * L.cs; c.z = (j + 0.5) * L.cs; c.active = true; c.state = 'wander'; c.path = []; c.mesh.visible = true;
    return;
  }
}
function updateCreature(dt, c = creature) {
  if (online()) { c.active = false; c.mesh.visible = false; c.seen = false; return; }
  if (!c.active) {
    if (L.run && levelTime > c.spawnT) { // through the back wall, right behind you
      Object.assign(c, { x: -0.5 * L.cs, z: 0.5 * L.cs, active: true, state: 'chase', path: [], repath: 0, lastSeen: { x: player.x, z: player.z }, lostT: 0, amp: 0, chaseK: 1 });
      c.mesh.visible = true; c.mesh.rotation.y = Math.PI / 2; sfxChase(); burstNoise(0.8, 260, 0.7, 'lowpass', 1); camShake = Math.max(camShake, 0.6); toast('RUN');
      return;
    }
    if (L.spawn < 1e8 && levelTime > c.spawnT) spawnCreature(c); return;
  }
  const dx = player.x - c.x, dz = player.z - c.z, dist = Math.hypot(dx, dz);
  const hooded = c.mesh.userData.kind === 'hood', listens = c.mesh.userData.kind === 'sitter', giant = !!c.mesh.userData.spider && !!L.outdoor;
  // the hooded one only moves while you are not looking at it, and only if there is light enough to see it by
  // a Hound that is stared down stops and snarls until its nerve comes back (the archive: it won't work for long)
  const hound = !!c.mesh.userData.hound;
  if (hound) { c.nerve ??= 3.2; c.cowed = c.seen && c.state === 'chase' && dist < 13 && dist > 1.6 && c.nerve > 0 && !c.brave; if (c.cowed) { c.nerve -= dt; if (c.nerve <= 0) { c.brave = 9; sfxChase(); } } else if (c.brave > 0) { c.brave -= dt; if (c.brave <= 0) { c.brave = 0; c.nerve = 3.2; } } else c.nerve = Math.min(3.2, c.nerve + dt * 0.4); }
  const watched = (hound && c.cowed) || hooded && c.seen && (nearestLight(c.x, c.z) < 7 || (player.light && dist < 18) || dist < 4);
  // can it see you? darkness and crouching make you harder to spot
  const lit = player.light || nearestLight(player.x, player.z) < 6;
  const range = (lit ? 26 : 12) * (player.crouch ? 0.55 : 1);
  if (c.state === 'seated' || c.state === 'rising') { // sitting on the floor, head turning to follow you, until you get close or make a noise
    const k = monsterScale(c.mesh); c.mesh.scale.setScalar(k); c.mesh.position.set(c.x, floorAt(c.x, c.z), c.z);
    const ly = clamp(wrapPi(Math.atan2(dx, dz) - c.mesh.rotation.y), -1.3, 1.3), lp = clamp(Math.atan2(1.2 * k - (player.y + player.h), Math.max(0.5, dist)), -0.6, 0.6);
    if (c.state === 'seated') {
      if (dist < 4.5 || dist < (player.noise || 0) * (los(c.x, c.z, player.x, player.z) ? 1 : 0.65)) { c.state = 'rising'; c.riseT = 0; sfxChase(); }
    } else {
      c.riseT += dt; c.sit = 1 - sstep(0, 2.4, c.riseT);
      c.mesh.rotation.y = lerpAngle(c.mesh.rotation.y, Math.atan2(dx, dz), 1 - Math.exp(-1.5 * dt));
      if (c.riseT >= 2.4) { meet(entityOfMesh(c.mesh)); c.state = 'chase'; c.sit = 0; c.lastSeen = { x: player.x, z: player.z }; c.lostT = 0; c.repath = 0; }
    }
    poseMonster(c.mesh, { phase: 0, amp: 0, t: levelTime, dt, lookYaw: ly, lookPitch: lp, sit: c.sit });
    const toC = new THREE.Vector3(c.x - camera.position.x, 0.9 - camera.position.y, c.z - camera.position.z), fwd = new THREE.Vector3(); camera.getWorldDirection(fwd);
    c.seen = dist < 40 && toC.normalize().dot(fwd) > 0.75 && los(player.x, player.z, c.x, c.z);
    return;
  }
  // the long-legged one doesn't care about your light: it hears you (walls muffle you a little)
  // the giant looks down over the rooftops: hiding behind a house doesn't help, only distance and crouching do
  const sees = L.run ? true : giant ? dist < (lit ? 75 : 55) * (player.crouch ? 0.6 : 1) : listens ? dist < (player.noise || 0) * (los(c.x, c.z, player.x, player.z) ? 1 : 0.65) : dist < range && los(c.x, c.z, player.x, player.z);
  if (sees) { if (c.state !== 'chase') { c.state = 'chase'; sfxChase(); meet(entityOfMesh(c.mesh)); } c.lastSeen = { x: player.x, z: player.z }; c.lostT = 0; }
  else if (c.state === 'chase') { c.lostT += dt; if (c.lostT > 6) { c.state = 'search'; } }
  if (c.state === 'search' && c.lastSeen && Math.hypot(c.lastSeen.x - c.x, c.lastSeen.z - c.z) < 1) { c.state = 'wander'; c.lastSeen = null; }
  // too far away: quietly reposition somewhere closer, out of sight
  if (dist > (giant ? 120 : 48) && c.state === 'wander') { spawnCreature(c); return; }
  c.repath -= dt;
  if (giant) c.repath = 1; // it walks straight over everything, so it never needs a path
  else if (c.repath <= 0) {
    c.repath = c.state === 'chase' ? 0.35 : 1.2;
    const [ci, cj] = cellOf(c.x, c.z);
    let target;
    if (c.state === 'chase' || c.state === 'search') { const t = c.state === 'chase' ? player : c.lastSeen; target = cellOf(t.x, t.z); }
    else if (!c.path.length) { const spread = dist > 22 ? 0.9 : 2.2, a = Math.atan2(dz, dx) + (Math.random() - 0.5) * spread, r = 4 + Math.floor(Math.random() * 6); target = [ci + Math.round(Math.cos(a) * r), cj + Math.round(Math.sin(a) * r)]; }
    if (target) { const p = bfs(ci, cj, target[0], target[1]); if (p) c.path = p; else if (c.state !== 'chase') c.path = []; }
  }
  const speed = (c.state === 'chase' ? L.speed * (giant ? 1.08 : 1) : c.state === 'search' ? L.speed * 0.8 : giant ? 2.4 : 1.3) * (c.mesh.userData.speedK || 1);
  const ox = c.x, oz = c.z; // to measure how fast it really moved this frame
  let tx, tz;
  if (giant) { // straight at you when it has seen you; otherwise it prowls in wide circles that close in
    if (c.state === 'chase') { tx = player.x; tz = player.z; }
    else if (c.state === 'search' && c.lastSeen) { tx = c.lastSeen.x; tz = c.lastSeen.z; }
    else { const a = Math.atan2(c.z - player.z, c.x - player.x) + 0.35, r = Math.max(30, dist * 0.9); tx = player.x + Math.cos(a) * r; tz = player.z + Math.sin(a) * r; }
  }
  else if (c.state === 'chase' && sees && dist < L.cs * 1.2) { tx = player.x; tz = player.z; }
  else if (c.path.length) { tx = (c.path[0][0] + 0.5) * L.cs; tz = (c.path[0][1] + 0.5) * L.cs; if (Math.hypot(tx - c.x, tz - c.z) < 0.3) c.path.shift(); }
  if (watched) c.mesh.rotation.y = lerpAngle(c.mesh.rotation.y, Math.atan2(dx, dz), 1 - Math.exp(-2 * dt));
  else if (tx !== undefined) {
    const mx = tx - c.x, mz = tz - c.z, l = Math.hypot(mx, mz);
    if (l > 0.01) { c.x += (mx / l) * Math.min(l, speed * dt); c.z += (mz / l) * Math.min(l, speed * dt); c.walkT += speed * dt * 1.6; c.mesh.rotation.y = lerpAngle(c.mesh.rotation.y, Math.atan2(mx, mz), 1 - Math.exp(-8 * dt)); }
    c.footT -= dt;
    c.nearT = (c.nearT ?? 1) - dt;
    if (c.nearT <= 0) { c.nearT = 1.3 + Math.random() * 1.2; if (!giant && !hooded && c.state === 'chase' && dist < 10) sfxCreatureNear(dist, Math.atan2(c.z - player.z, c.x - player.x), c.mesh && c.mesh.rig && c.mesh.rig.mouth ? 'cone' : 'tall'); }
    if (c.footT <= 0) { c.footT = 0.9 / Math.max(1, speed) * (giant ? 2.6 : 1.6); if (giant) sfxGiantStep(dist, Math.atan2(c.z - player.z, c.x - player.x)); else if (!hooded) sfxCreatureStep(dist, Math.atan2(c.z - player.z, c.x - player.x)); }
  }
  c.realV = lerp(c.realV || 0, Math.hypot(c.x - ox, c.z - oz) / Math.max(dt, 1e-4), 1 - Math.exp(-8 * dt)); // its legs follow this, so it never runs on the spot
  // animate: a long loping walk; folding forward and clenching its hands when it hunts
  c.amp = lerp(c.amp || 0, tx !== undefined && !watched ? Math.min(1, speed / 2.4 + 0.35) : 0, 1 - Math.exp(-5 * dt));
  c.chaseK = lerp(c.chaseK || 0, c.state === 'chase' ? 1 : 0, 1 - Math.exp(-3 * dt));
  const k = monsterScale(c.mesh); c.mesh.scale.setScalar(k);
  let ly = Math.sin(levelTime * 0.5) * 0.7, lp = 0;
  if (c.state === 'chase' || (dist < 14 && sees)) { ly = clamp(wrapPi(Math.atan2(dx, dz) - c.mesh.rotation.y), -1.25, 1.25); lp = clamp(Math.atan2((hooded ? 1.8 : listens ? 3.0 : 2.45) * k - (player.y + player.h), Math.max(0.5, dist)), -0.4, 0.9); }
  if (!L.outdoor || motionTick) { // on Level 94 it moves on twos, like stop motion
    c.mesh.position.set(c.x, floorAt(c.x, c.z), c.z);
    poseMonster(c.mesh, { phase: c.walkT, amp: c.amp, chase: c.chaseK, t: levelTime, dt: L.outdoor ? 1 / 12 : dt, lookYaw: ly, lookPitch: lp, still: watched, vel: c.realV, snarl: hound ? (c.snarl = lerp(c.snarl || 0, watched ? 1 : 0, 1 - Math.exp(-6 * dt))) : 0 });
  }
  // does the player see it? (it unsettles you to look)
  const toC = new THREE.Vector3(c.x - camera.position.x, (giant ? 9 : 1.6) - camera.position.y, c.z - camera.position.z), fwd = new THREE.Vector3(); camera.getWorldDirection(fwd);
  c.seen = giant ? dist < 110 && toC.normalize().dot(fwd) > 0.55 : dist < 40 && toC.normalize().dot(fwd) > 0.75 && los(player.x, player.z, c.x, c.z);
  if (giant && dist < 3.4) { catcher = c.mesh; die('caught'); }
  else if (!giant && dist < 0.85 && Math.abs(player.y - floorAt(c.x, c.z)) < 1.6) { catcher = c.mesh; die('caught'); }
}
const lerpAngle = (a, b, t) => { let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI; if (d < -Math.PI) d += Math.PI * 2; return a + d * t; };

/* ================= props, bounced light, moths ================= */
const PROPS = createProps({ L: () => L, LID: () => LID, LV: () => LV, chash, mod, edge, floorAt, pillar, nearStart, nearExit, abyss, closet, poolCell, poolSteps, pit: pitCell, crawl: crawlHole, rack: rackEdge, boiler: boilerRoom, warehouse, office: officeLayout, baked: (m) => bakedMat(m),
  fieldBusy: (i, j) => { const M = MOTION.M; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (M.round?.get((i + a) + ',' + (j + b))?.some((o) => !o.prop)) return true; return MOTION.isHouse(i, j) || !!MOTION.tree(i, j) || Math.hypot((i + 0.5) * L.cs - M.C.x, (j + 0.5) * L.cs - M.C.z) < 10; },
  fieldSolid: (x, z, r, h) => { const M = MOTION.M, k = Math.floor(x / L.cs) + ',' + Math.floor(z / L.cs); let a = M.round.get(k); if (!a) M.round.set(k, (a = [])); a.push({ x, z, r, y1: floorAt(x, z) + h, prop: true }); } });
let surfAlb = null, surfKey = '';
function surfaceAlbedo() { // the average colour of this level's walls, floor and ceiling, read off their own textures
  if (surfKey === String(LID)) return surfAlb; surfKey = String(LID); surfAlb = new Float32Array(9); const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d', { willReadFrequently: true });
  [L.wall, L.floor, L.ceil].forEach((n, k) => { let v = BOUNCE[LV].wall.map((q) => q * 0.6); try { g.drawImage(MAT[n].map.image, 0, 0, 16, 16); const d = g.getImageData(0, 0, 16, 16).data, s = [0, 0, 0]; for (let q = 0; q < d.length; q += 4) for (let e = 0; e < 3; e++) s[e] += (d[q + e] / 255) ** 2.2; const m = MAT[n].color; v = [s[0] / 256 * m.r, s[1] / 256 * m.g, s[2] / 256 * m.b]; } catch { /* keep the estimate */ } const lum = v[0] * 0.3 + v[1] * 0.59 + v[2] * 0.11; for (let e = 0; e < 3; e++) surfAlb[k * 3 + e] = clamp(lerp(v[e], lum, 0.4) * 1.15 + 0.03, 0, 0.85); }); // the scans are deeply coloured: eased back, or a few bounces turn the room orange
  return surfAlb;
}
const GI = createGI({ supported: !software && typeof Worker !== 'undefined', mobile: TIER.mobile, cs: () => L.cs, wh: () => L.wh, floorLight: () => (L.run ? [0.03, 0.006, 0.005] : LV === 1 ? [0.02, 0.022, 0.026] : LV === 2 ? [0.075, 0.047, 0.028] : [0.028, 0.026, 0.02]), gain: () => (L.run ? 0.4 : LV === 1 ? 1.9 : LV === 2 ? 2.6 : LV === 3 ? 1.25 : L.office ? 2.1 : LID === 6 ? 0.95 : 1.25), cell: () => cellOf(player.x, player.z), edge, reach: () => (LV === 3 ? 12 : L.bake.R), albedo: surfaceAlbedo,
  sky: (i, j) => skylight(i, j) && !!lightIn(i, j) && !lightIn(i, j).off, pillar: (i, j) => pillar(i, j), lamps: (i, j) => lightsForBake(i, j).filter((l) => !(l.R > 20)), // the deep hall's far floods stay with the vertex bake
  heights: (i, j) => (abyss(i, j) ? [-0.15, HIGH] : poolCell(i, j) ? [-0.9, L.wh] : pitCell(i, j) ? [-5, L.wh] : [0, L.wh]),
  door: (k, i, j) => { if (LV === 0) return portal(k, i, j); if (LV === 3 && archEdge(k, i, j)) return { o0: ARCH.side, o1: L.cs - ARCH.side, h: 2.5 }; return null; } });
function dressExit(g = exitObj) { if (!g || !g.userData.lift || g.userData.done) return; const a = PROPS.mesh('elevator'); if (!a) return; g.userData.done = true;
  for (const r of [0, Math.PI]) { const m = r ? PROPS.mesh('elevator') : a; m.rotation.y = r; m.position.z = r ? -0.13 : 0.13; g.add(m); m.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.onBeforeCompile = () => {}; o.material.customProgramCacheKey = () => 'lift'; } }); const pl = new THREE.PointLight(0xfff0d8, 3, 6, 1.8); pl.position.set(0, 2.3, r ? -1.3 : 1.3); g.add(pl); } }
function switchModel(it) { if (it.flip) return; const m = PROPS.mesh('switch'); if (!m) return; m.position.z = 0.012; m.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.onBeforeCompile = () => {}; o.material.customProgramCacheKey = () => 'lift'; } }); it.pivot.visible = false; it.mesh.add(m); it.flip = m; if (it.cell && LSW.get(it.cell[0] + ',' + it.cell[1])) m.rotation.z = Math.PI; }
// Level 2's male Deathmoths (Entity 4): small, harmless, and drawn to light. They circle the lamps, and come to your torch when you light it.
const MOTHS = { im: null, list: [], t: 0 }, _mm = new THREE.Matrix4(), _mq = new THREE.Quaternion(), _me = new THREE.Euler(), _mp = new THREE.Vector3(), _ms = new THREE.Vector3();
function clearMoths() { if (MOTHS.im) for (const m of MOTHS.im) m.visible = false; MOTHS.list.length = 0; }
function updateMoths(dt) {
  if (LV !== 2 || software || state !== 'play') { if (MOTHS.im) for (const m of MOTHS.im) m.visible = false; return; }
  const src = PROPS.lib.get('deathmoth'); if (!src) return; const MAX = 14;
  if (!MOTHS.im) MOTHS.im = src.map(({ g, m }) => { const wing = m.clone(); wing.side = THREE.DoubleSide; wing.emissive = new THREE.Color(0.16, 0.12, 0.08); wing.emissiveMap = wing.map; wing.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position; float fl = instanceMatrix[3].x * 7.0 + instanceMatrix[3].z * 5.0; float ax = abs(position.x); transformed.y += max(0.0, ax - 0.06) * sin(uFlap + fl) * 1.1; transformed.x *= 1.0 - 0.25 * abs(sin(uFlap + fl));').replace('void main() {', 'uniform float uFlap;\nvoid main() {'); sh.uniforms.uFlap = MOTHS.flap; }; wing.customProgramCacheKey = () => 'moth'; const im = new THREE.InstancedMesh(g, wing, MAX); im.frustumCulled = false; im.userData.noShadow = true; scene.add(im); return im; });
  MOTHS.flap.value += dt * 46; MOTHS.t -= dt;
  if (MOTHS.t <= 0) { MOTHS.t = 1.2; MOTHS.list = MOTHS.list.filter((m) => Math.hypot(m.x - player.x, m.z - player.z) < 24); // lamps near you gather a few
    for (const l of lightList) { if (MOTHS.list.length >= MAX) break; const d = Math.hypot(l.x - player.x, l.z - player.z); if (l.off || d > 20 || chash(440, l.i ?? Math.floor(l.x), l.j ?? Math.floor(l.z)) > 0.45 || MOTHS.list.some((m) => m.l === l)) continue; for (let k = 0; k < 2 && MOTHS.list.length < MAX; k++) MOTHS.list.push({ l, x: l.x, y: l.y - 0.5, z: l.z, a: Math.random() * 6.28, r: 0.35 + Math.random() * 0.5, w: 2.2 + Math.random() * 2, s: 0.3 + Math.random() * 0.05, ph: Math.random() * 9 }); } }
  camera.getWorldDirection(_mp); const fx = _mp.x, fy = _mp.y, fz = _mp.z; let n = 0, close = 0;
  for (const m of MOTHS.list) { m.a += m.w * dt; const d = Math.hypot(m.x - player.x, m.z - player.z), lure = player.light && d < 11 && los(m.x, m.z, player.x, player.z);
    const cx = lure ? camera.position.x + fx * 1.7 : m.l.x, cy = lure ? camera.position.y + fy * 1.7 : m.l.y - 0.45, cz = lure ? camera.position.z + fz * 1.7 : m.l.z, rr = m.r * (lure ? 0.8 : 1);
    const tx = cx + Math.cos(m.a) * rr + Math.sin(m.ph + m.a * 2.7) * 0.12, ty = Math.min(L.wh - 0.25, cy + Math.sin(m.a * 1.7 + m.ph) * 0.22), tz = cz + Math.sin(m.a) * rr, k = Math.min(1, dt * (lure ? 2.4 : 4)), ox = m.x, oz = m.z; if (lure && d < 3) close++;
    m.x += clamp((tx - m.x) * k, -4 * dt, 4 * dt); m.y += (ty - m.y) * k; m.z += clamp((tz - m.z) * k, -4 * dt, 4 * dt); if (Math.hypot(m.x - ox, m.z - oz) > 1e-4) m.yaw = lerpAngle(m.yaw || 0, Math.atan2(m.x - ox, m.z - oz), Math.min(1, dt * 8));
    _mm.compose(_mp.set(m.x, m.y, m.z), _mq.setFromEuler(_me.set(-0.35, m.yaw || 0, 0, 'YXZ')), _ms.setScalar(m.s)); for (const im of MOTHS.im) im.setMatrixAt(n, _mm); n++; }
  for (const im of MOTHS.im) { im.count = n; im.visible = n > 0; im.instanceMatrix.needsUpdate = true; }
  if (close && !(MOTHS.told > levelTime)) { MOTHS.told = levelTime + 40; meet('deathmoth'); }
}
MOTHS.flap = { value: 0 };

/* ================= player ================= */
// Level 94: hills, town, fields, castle and the Animations (motion.js)
const MOTION = createMotion({ THREE, get scene() { return scene; }, get TX() { return TX; }, get fieldHouse() { return fieldHouse; }, chash, box3, cylinder, quadN: (b, P, n, uv, c) => quadN(b, P, n, uv || FULL_UV, c || [1, 1, 1, 1]), nearExit: (i, j) => nearExit(i, j),
  seed: () => seed, get player() { return player; }, mobile: TIER.mobile, time: () => levelTime, toast: (t, d) => toast(t, d), die: (r) => die(r), meet: (id) => meet(id), rec: (g, o) => rec(g, o), los: (a, b, c, d) => losFast(a, b, c, d), bfs: (a, b, c, d, R) => bfs(a, b, c, d, R),
  audio: () => (AC && master && acoustics && noiseBuf ? { AC, master, send: acoustics.send, noiseBuf } : null) });
// Level !: the route, its obstacles and the horde (runlevel.js, horde.js)
const RUNL = createRunLevel({ THREE, scene, MAT, L: () => L, chash, box3, cylinder, quadN, ceilHole, toast: (t, d) => toast(t, d), die: (r) => die(r), meet: (id) => meet(id), rec: (g, o) => rec(g, o), play: (n, o) => play(n, o),
  shake: (v) => { camShake = Math.max(camShake, v); }, time: () => levelTime, graceOver: () => levelTime >= graceT, get player() { return player; }, mobile: TIER.mobile,
  audio: () => (AC && master && acoustics && noiseBuf ? { AC, master, send: acoustics.send, noiseBuf } : null) });
// the solid round Level !'s route: only the wall faces that look into the corridor are built
function runOuterWalls(B, i, j, t, ts, cs, wh) {
  const x0 = i * cs, z0 = j * cs, x1 = x0 + cs, z1 = z0 + cs;
  if (RUNL.isPath(i + 1, j)) { if (RUNL.idx(i + 1, j) === 0) RUNL.startWall(B, x1, z0, z1, t, wh, ts); else { wallBox(B.wall, x1 - t, z0 - t, x1 + t, z1 + t, 0, wh, ts); trimBox(B.trim, x1 + t, z0 - t, x1 + t + 0.02, z1 + t, 0.12); } }
  if (RUNL.isPath(i, j + 1)) { wallBox(B.wall, x0 - t, z1 - t, x1 + t, z1 + t, 0, wh, ts); trimBox(B.trim, x0 - t, z1 + t, x1 + t, z1 + t + 0.02, 0.12); }
}
const player = { x: 0, z: 0, y: 0, vx: 0, vz: 0, yaw: 0, pitch: 0, stamina: 100, mind: 100, battery: 100, light: false, crouch: false, h: 0.95, bobT: 0, stepT: 0, dead: false };
const flashlight = new THREE.SpotLight(0xfff2d8, 0, 32, 0.45, 0.45, 1.1);
// NightShot: the camcorder's infra-red lamp. invisible to the eye (and to the smiles), the tape sees it as a soft green flood
const irLight = new THREE.SpotLight(0xffffff, 0, 24, 0.95, 0.7, 1.4); irLight.position.set(0, 0, 0); camera.add(irLight); camera.add(irLight.target); irLight.target.position.set(0, -0.1, -1);
flashlight.position.set(0.12, -0.14, -0.5); flashlight.shadow.mapSize.set(1024, 1024); flashlight.shadow.bias = -0.0004; flashlight.shadow.normalBias = 0.03; flashlight.shadow.camera.near = 0.1; flashlight.shadow.camera.far = 32; camera.add(flashlight); camera.add(flashlight.target); flashlight.target.position.set(0.1, -0.15, -1);
let myBody = null; const BODY_YAW = 0; const suitAmbient = new THREE.Color(1, 1, 1), _sa = new THREE.Color(), SUIT_AMB = [0.42, 0.26, 0.22, 0.34, 0.5];
if (hazmatScene) { myBody = buildHazmat(hazmatScene, { local: true }); myBody.visible = false; scene.add(myBody); }
// the flashlight you hold: in first person it sits low on the right of the view, in third person it is in the suit's hand.
// the beam comes out of its lens, so it bobs and sways with it
const flashVM = new THREE.Group(); camera.add(flashVM);
let flashModel = null; const FL_LEN = 0.16;
if (flashScene) {
  flashModel = flashScene.clone(true);
  const box = new THREE.Box3().setFromObject(flashModel), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  const k = FL_LEN / size.x; flashModel.position.copy(c).multiplyScalar(-k); flashModel.scale.setScalar(k);
  const turn = new THREE.Group(); turn.rotation.y = -Math.PI / 2; turn.add(flashModel); // the lens points along -x in the file; forward here is -z
  flashModel = turn;
  flashModel.traverse((o) => {
    if (!o.isMesh) return; o.userData.noShadow = true; o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false;
    const m = o.material = o.material.clone();
    if (m.name === 'Black' || m.name === 'Btn axis') { m.metalness = 0.1; m.roughness = 0.42; m.color.setRGB(0.16, 0.16, 0.17); }
    if (m.name === 'Number' || m.name === 'Label' || m.name === 'Rubber' || m.name === 'Tape') { m.metalness = Math.min(m.metalness, 0.2); m.roughness = Math.max(m.roughness, 0.4); }
    if (!m.userData.lamp && m.name !== 'Glass') { m.emissive = m.color.clone().multiplyScalar(0.45); if (m.map) m.emissiveMap = m.map; } // the room's light reaches it too (that light is baked into the walls, not real lamps)
    if (m.name === 'Glass') { m.transparent = true; m.opacity = 0.35; m.depthWrite = false; }
    if (m.name === 'lamps' || m.name === 'Middle') { m.emissive = new THREE.Color(1, 0.95, 0.82); m.emissiveIntensity = 0; m.userData.lamp = true; }
    m.envMapIntensity = 0.3;
  });
  flashVM.add(flashModel);
}
// your gloved right arm in first person, holding the flashlight
let armVM = null; const armOff = new THREE.Vector3();
if (hazmatScene) {
  armVM = buildHazmat(hazmatScene); makeArmOnly(armVM); camera.add(armVM); poseArm(armVM, 1, 0);
  camera.updateMatrixWorld(true); armVM.updateMatrixWorld(true);
  const sp = shoulderPos(armVM, new THREE.Vector3()); camera.worldToLocal(sp); armOff.copy(sp); // where its shoulder sits, to line it up below and right of the eyes
}
const ARM_AT = new THREE.Vector3(0.21, -0.15, -0.05); // where your right shoulder is, seen from your eyes
const FV = { base: new THREE.Vector3(0.15, -0.16, -0.3), lag: new THREE.Vector2(), lastYaw: 0, lastPitch: 0, kick: 0, raise: 0, lens: new THREE.Vector3(), aim: new THREE.Vector3() };
const _hw = new THREE.Vector3(), _cq = new THREE.Quaternion();
function updateFlashModel(dt, moving, third, mon) {
  const p = player, on = p.light && p.battery > 0;
  if (!flashModel || mon || p.dead) { flashVM.visible = false; if (armVM) armVM.visible = false; flashlight.position.set(0.12, -0.14, -0.5); flashlight.target.position.set(0.1, -0.15, -1); return; }
  flashVM.visible = true;
  flashModel.traverse((o) => { if (o.isMesh && o.material.userData.lamp) o.material.emissiveIntensity = on ? 3 : 0; });
  FV.kick = Math.max(0, FV.kick - dt * 5);
  FV.raise = lerp(FV.raise, on ? 1 : 0, 1 - Math.exp(-7 * dt));
  if (armVM) armVM.visible = !third;
  if (third && myBody && handPos(myBody, _hw)) {
    // in the suit's right hand, pointing where you look
    camera.worldToLocal(flashVM.position.copy(_hw));
    flashVM.quaternion.identity();
    flashVM.position.addScaledVector(_hw.set(0, 0, -1), 0.05);
  } else {
    // first person: bob with your steps, lag behind fast turns, kick when clicked, drop when off, pull in near walls
    const dyaw = wrapPi(p.yaw - FV.lastYaw), dpitch = p.pitch - FV.lastPitch; FV.lastYaw = p.yaw; FV.lastPitch = p.pitch;
    FV.lag.x = lerp(FV.lag.x, clamp(dyaw / Math.max(dt, 1e-3) * 0.012, -0.08, 0.08), 1 - Math.exp(-10 * dt));
    FV.lag.y = lerp(FV.lag.y, clamp(dpitch / Math.max(dt, 1e-3) * 0.012, -0.06, 0.06), 1 - Math.exp(-10 * dt));
    const k = save.bob?Math.min(1, moving / 3.5):0, bobX = Math.cos(p.bobT) * 0.012 * k, bobY = -Math.abs(Math.sin(p.bobT)) * 0.01 * k;
    const near = !losFast(p.x, p.z, p.x - Math.sin(p.yaw) * 0.55, p.z - Math.cos(p.yaw) * 0.55) ? 1 : 0;
    FV.pull = lerp(FV.pull || 0, near, 1 - Math.exp(-10 * dt));
    const idle = save.bob?Math.sin(levelTime*1.8)*.003:0;
    const ox = bobX + FV.lag.x * 0.4, oy = bobY + idle - (1 - FV.raise) * 0.07 - FV.lag.y * 0.3, oz = FV.kick * 0.025 + FV.pull * 0.12;
    const rx = -(1 - FV.raise) * 0.35 + FV.lag.y * 1.2 + FV.kick * 0.12 + FV.pull * 0.35, ry = FV.lag.x * 1.5, rz = -FV.lag.x * 0.8;
    if (armVM) {
      // the shoulder sits low and to the right of the eyes; the whole arm sways and bobs, the flashlight rides in its hand
      armVM.visible = true; poseArm(armVM, FV.raise, levelTime);
      armVM.rotation.set(rx, ry, rz);
      armVM.position.set(ARM_AT.x + ox, ARM_AT.y + oy, ARM_AT.z + oz).sub(_hw.copy(armOff).applyEuler(armVM.rotation));
      armVM.updateMatrixWorld(true);
      handPos(armVM, _hw); camera.worldToLocal(flashVM.position.copy(_hw));
      flashVM.rotation.set(rx, ry + 0.04, rz);
      flashVM.position.add(_hw.set(-0.006, -0.026, -0.1).applyEuler(flashVM.rotation)); // sits in the palm, lens forward
    } else {
      flashVM.position.set(FV.base.x + ox, FV.base.y + oy, FV.base.z + oz);
      flashVM.rotation.set(rx, ry + 0.06, rz);
    }
  }
  // the beam leaves the lens and follows the flashlight's aim (in third person, where you look)
  FV.lens.set(0, 0, -FL_LEN / 2 - 0.01).applyEuler(flashVM.rotation).add(flashVM.position);
  flashlight.position.copy(FV.lens);
  if (third) flashlight.target.position.set(FV.lens.x * 0.2, FV.lens.y * 0.2, -6);
  else flashlight.target.position.copy(FV.aim.set(-.055,-.02,-4).applyEuler(flashVM.rotation).add(FV.lens));
}
const lightPool = [];
for (let k = 0; k < 10; k++) { const pl = new THREE.PointLight(0xfff1c8, 0, 10, 1.6); pl.shadow.mapSize.set(512, 512); pl.shadow.bias = -0.002; pl.shadow.normalBias = 0.04; pl.shadow.camera.near = 0.05; scene.add(pl); lightPool.push(pl); }
let hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.5), ambient = new THREE.AmbientLight(0xffffff, 0.1);
scene.add(hemi, ambient);
function nearestLight(x,z){
  let best=1e18;
  for(const l of lightList)if(!l.off)best=Math.min(best,(l.x-x)**2+(l.z-z)**2);
  return Math.sqrt(best);
}
const keys = new Set();
let locked = false, mouseDX = 0, mouseDY = 0;
function collide(px, pz, r, crawl = false) {
  const cs = L.cs, t = (LV === 2 ? 0.16 : 0.11) + r, [ci, cj] = cellOf(px, pz);
  const boxes = [];
  for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
    const hw = HOLE_W / 2;
    if (edge(0, i, j)) { const X = (i + 1) * cs, zm = (j + 0.5) * cs;
      if (crawlHole(0, i, j)) { boxes.push([X - t, j * cs - t, X + t, zm - hw + r], [X - t, zm + hw - r, X + t, (j + 1) * cs + t]); if (!crawl && LV !== 4) boxes.push([X - t, zm - hw, X + t, zm + hw]); }
      else boxes.push([X - t, j * cs - t, X + t, (j + 1) * cs + t]); }
    if (edge(1, i, j)) { const Z = (j + 1) * cs, xm = (i + 0.5) * cs;
      if (crawlHole(1, i, j)) { boxes.push([i * cs - t, Z - t, xm - hw + r, Z + t], [xm + hw - r, Z - t, (i + 1) * cs + t, Z + t]); if (!crawl && LV !== 4) boxes.push([xm - hw, Z - t, xm + hw, Z + t]); }
      else boxes.push([i * cs - t, Z - t, (i + 1) * cs + t, Z + t]); }
    const pr = pillar(i, j); if (pr) { const mx = (i + 0.5) * cs, mz = (j + 0.5) * cs; boxes.push([mx - pr - r, mz - pr - r, mx + pr + r, mz + pr + r]); }
    if (L.office) for (const [a, b, c, d] of officeBoxes(i, j)) boxes.push([a - r, b - r, c + r, d + r]);
    if (LV === 0 && !L.run) for (const kind of [0, 1]) { const P = portal(kind, i, j); if (!P) continue; // the wall either side of a doorway
      if (kind === 0) { const X = (i + 1) * cs; boxes.push([X - t, j * cs - t, X + t, j * cs + P.o0 + r], [X - t, j * cs + P.o1 - r, X + t, (j + 1) * cs + t]); }
      else { const Z = (j + 1) * cs; boxes.push([i * cs - t, Z - t, i * cs + P.o0 + r, Z + t], [i * cs + P.o1 - r, Z - t, (i + 1) * cs + t, Z + t]); } }
    if (!software) for (const q of PROPS.boxes(i, j)) boxes.push([q.x - q.b[0] - r, q.z - q.b[1] - r, q.x + q.b[0] + r, q.z + q.b[1] + r]); // crates, drums, chairs
    if (LV === 1 && rackEdge(1, i, j)) { const Z = (j + 1) * cs; boxes.push([i * cs - r, Z - 0.6 - r, (i + 1) * cs + r, Z + 0.6 + r]); } // racking is deep
    if (LV === 3) { // the jambs either side of an arched doorway
      if (archEdge(0, i, j)) { const X = (i + 1) * cs; boxes.push([X - t, j * cs - t, X + t, j * cs + ARCH.side + r], [X - t, (j + 1) * cs - ARCH.side - r, X + t, (j + 1) * cs + t]); }
      if (archEdge(1, i, j)) { const Z = (j + 1) * cs; boxes.push([i * cs - t, Z - t, i * cs + ARCH.side + r, Z + t], [(i + 1) * cs - ARCH.side - r, Z - t, (i + 1) * cs + t, Z + t]); }
    }
  }
  if (exitObj && LV === 1) { const ex = exitObj.position.x, ez = exitObj.position.z; boxes.push([ex - 1.5 - r, ez - 0.15 - r, ex + 1.5 + r, ez + 0.15 + r]); }
  for (const [x0, z0, x1, z1] of boxes) {
    if (px > x0 && px < x1 && pz > z0 && pz < z1) {
      const dl = px - x0, dr = x1 - px, db = pz - z0, df = z1 - pz, m = Math.min(dl, dr, db, df);
      if (m === dl) px = x0; else if (m === dr) px = x1; else if (m === db) pz = z0; else pz = z1;
    }
  }
  return [px, pz];
}
let pitFade = 0;
function sfxFall() { tone(300, 1.2, 'sine', 0.12, 40); burstNoise(1.3, 700, 0.3, 'lowpass', 1); }
// falling down a pit: drop, black out, then wake up somewhere else on the same level with a shaken mind
function fallStep(p, dt) {
  const F = p.fall; F.t += dt; F.v += 9.8 * dt; F.y -= F.v * dt;
  const pit = pitCell(Math.floor(p.x / L.cs), Math.floor(p.z / L.cs));
  if (pit) { p.x = clamp(p.x, pit.x0 + 0.15, pit.x1 - 0.15); p.z = clamp(p.z, pit.z0 + 0.15, pit.z1 - 0.15); }
  p.vx = p.vz = 0; p.pitch = lerp(p.pitch, -0.9, 1 - Math.exp(-2 * dt));
  pitFade = clamp((F.t - 0.3) / 0.5, 0, 1);
  if (myBody) myBody.visible = false;
  camera.position.set(p.x, p.y + p.h + F.y, p.z); camera.rotation.set(p.pitch, p.yaw, Math.sin(F.t * 9) * 0.05, 'YXZ');
  if (F.t < 1.3) return;
  // wake up 7 to 14 rooms away, somewhere solid
  const [ci, cj] = cellOf(p.x, p.z);
  let dest = null;
  for (let k = 0; k < 60 && !dest; k++) {
    const a = chash(180 + k, ci, cj) * Math.PI * 2, d = 7 + chash(190 + k, ci, cj) * 7, i = ci + Math.round(Math.cos(a) * d), j = cj + Math.round(Math.sin(a) * d);
    if (!pitCell(i, j) && !abyss(i, j) && !poolCell(i, j) && !nearExit(i, j) && !pillar(i, j)) dest = [i, j];
  }
  if (!dest) dest = [0, 0];
  p.x = (dest[0] + 0.5) * L.cs; p.z = (dest[1] + 0.5) * L.cs; p.y = 0; p.fall = null; p.pitch = 0.2; p.jy = 0;
  updateChunks(p.x, p.z, Infinity);
  tone(70, 0.5, 'sine', 0.5, 30); burstNoise(0.4, 300, 0.5, 'lowpass', 1); camShake = Math.max(camShake, 0.8);
  if (!DEV.on) { p.mind = Math.max(0, p.mind - 25); if (p.mind <= 0) { die('mind'); return; } }
  toast('You fell through the floor... and woke up somewhere else.', 3.5);
}
function updatePlayer(dt) {
  const p = player;
  if (freeLook && !locked) { const ex = freeMX < 0.1 ? -(0.1 - freeMX) : freeMX > 0.9 ? freeMX - 0.9 : 0; mouseDX += ex * 9000 * dt; }
  mouseDX+=(Number(keys.has('ArrowRight'))-Number(keys.has('ArrowLeft')))*820*dt;
  mouseDY+=(Number(keys.has('ArrowDown'))-Number(keys.has('ArrowUp')))*600*dt;
  p.yaw -= mouseDX * 0.0022 * save.sens; p.pitch = clamp(p.pitch - mouseDY * 0.0022 * save.sens, -1.45, 1.45); mouseDX = mouseDY = 0;
  const f = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0), s = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
  if (p.fall) { fallStep(p, dt); return; }
  pitFade = Math.max(0, pitFade - dt * 0.9);
  const crouchKey = keys.has('ControlLeft') || keys.has('KeyC');
  p.crouch = crouchKey || (!DEV.on && inHole(p.x, p.z)) || (L.run && !DEV.on && RUNL.underLow(p.x, p.z)); // no standing up inside a crawl hole, or under the wreckage on Level !
  // Level !: crouch at a sprint and you slide, low and fast, under what's come down
  if (L.run && !DEV.on) {
    if (crouchKey && !p.crouchWas && Math.hypot(p.vx, p.vz) > 3.6 && !p.jumping && !(p.slideT > 0)) { p.slideT = 0.8; p.slideV = Math.max(5.6, Math.hypot(p.vx, p.vz) + 0.6); rec('paper', { vol: 0.3, rate: 0.6, wet: false }); burstNoise(0.45, 900, 0.06, 'bandpass', 0.8); }
    p.crouchWas = crouchKey; if (p.slideT > 0) { p.slideT -= dt; p.crouch = true; }
    p.tripT = Math.max(0, (p.tripT || 0) - dt); p.slipT = Math.max(0, (p.slipT || 0) - dt); p.softT = Math.max(0, (p.softT || 0) - dt);
  }
  const inWater = !DEV.on && floorAt(p.x, p.z) < -0.5;
  const wantSprint = keys.has('ShiftLeft') && f > 0 && !p.crouch && p.stamina > 0;
  const mon = iAmMonster();
  let speed = mon ? (wantSprint ? 6.2 : 3.9) : p.crouch ? 1.2 : wantSprint ? (L.run ? 5.2 : 4.8) : 2.5; if (inWater) speed *= 0.6;
  if (LV === 4 && MOTION.inPit(p.x, p.z, p.y)) speed *= 0.55; // wading through the balls
  if (L.run && !DEV.on) { if (p.slideT > 0) speed = 1.2 + (p.slideV - 1.2) * clamp(p.slideT / 0.8, 0, 1) ** 0.7; if (p.tripT > 0) speed *= 0.35; if (p.softT > 0) speed *= 0.78; }
  const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
  let mx = fx * f + rx * s, mz = fz * f + rz * s; const ml = Math.hypot(mx, mz); if (ml > 0) { mx /= ml; mz /= ml; }
  const k = 1 - Math.exp(-(L.run && (p.slipT > 0 || p.slideT > 0) ? 2.2 : 10) * dt); // on a wet floor or in a slide you go where you were already going
  if (L.run && p.slideT > 0 && ml === 0) { mx = -Math.sin(p.yaw); mz = -Math.cos(p.yaw); }
  p.vx += (mx * speed - p.vx) * k; p.vz += (mz * speed - p.vz) * k;
  if (DEV.on) { // fly the way you look and pass straight through walls: Space up, C down, Shift fast
    const fsp = keys.has('ShiftLeft') ? 40 : 14, up = (keys.has('Space') ? 1 : 0) - (keys.has('KeyC') || keys.has('ControlLeft') ? 1 : 0), cp = Math.cos(p.pitch), sp = Math.sin(p.pitch);
    p.vx = (fx * cp * f + rx * s) * fsp; p.vz = (fz * cp * f + rz * s) * fsp;
    p.x += p.vx * dt; p.z += p.vz * dt; p.y = clamp(p.y + ((sp * f + up) * fsp) * dt, -60, 60); p.crouch = false;
  } else {
    [p.x, p.z] = collide(p.x + p.vx * dt, p.z + p.vz * dt, 0.2, !mon && p.crouch && p.h < 1.05);
    if (LV === 4) [p.x, p.z] = MOTION.collide(p.x, p.z, 0.22, p.y);
    if (L.run) { // the hall's wreckage: go round, over or under it
      [p.x, p.z] = RUNL.collide(p.x, p.z, 0.22, p.jy || 0, p.h + 0.12);
      const h = RUNL.hit;
      if (h.trip && !(p.tripT > 0) && state === 'play') { p.tripT = 0.55; camShake = Math.max(camShake, 0.45); p.pitch = Math.min(1.2, p.pitch + 0.12); rec('metal', { vol: 0.45, rate: 0.7 + Math.random() * 0.3 }); sfxStep(L.surface, true, false); p.stamina = Math.max(0, p.stamina - 6); }
      if (h.soft && !(p.softT > 0)) { p.softT = 0.35; rec('paper', { vol: 0.45, rate: 0.55 + Math.random() * 0.2, wet: false }); }
      if (h.slip && Math.hypot(p.vx, p.vz) > 3) { if (!(p.slipT > 0)) burstNoise(0.3, 2400, 0.05, 'bandpass', 1.5); p.slipT = 0.5; }
    }
  }
  if (!DEV.on && !mon && !p.jumping && state === 'play' && inPit(p.x, p.z, 0.12)) { p.fall = { t: 0, v: 0, y: 0 }; sfxFall(); camShake = Math.max(camShake, 0.4); }
  const moving = Math.hypot(p.vx, p.vz);
  // how far away you can be heard: running carries a long way, creeping hardly at all
  p.noise = DEV.on ? 0 : p.crouch ? (moving > 0.3 ? 2.5 : 1) : moving > 3.6 ? 28 : moving > 0.6 ? 10 : 2;
  if (p.noiseKick > 0) { p.noiseKick -= dt; p.noise = Math.max(p.noise, 26); } // a loud action (a breaker thrown) carries
  p.noiseShow = lerp(p.noiseShow || 0, p.noise, 1 - Math.exp(-6 * dt));
  if ((p.sugarT || 0) > 0) p.sugarT -= dt;
  if (wantSprint && moving > 3) p.stamina = Math.max(0, p.stamina - (L.run ? 1.7 : 20) * ((p.sugarT || 0) > 0 ? 0.45 : 1) * dt); else p.stamina = Math.min(100, p.stamina + (moving < 0.5 ? 18 : 11) * dt);
  if (!DEV.on) p.y = lerp(p.y, floorAt(p.x, p.z), 1 - Math.exp(-8 * dt));
  // jumping (Space): a short hop; landing makes a little noise
  if (!DEV.on) {
    if (keys.has('Space') && !p.jumping && !mon && !p.crouch && !inWater && (p.jumpCd || 0) <= 0) { p.jumping = true; p.jv = L.run ? 3.5 : 3.1; p.jumpT = 0; p.stamina = Math.max(0, p.stamina - (L.run ? 3 : 8)); }
    p.jumpCd = Math.max(0, (p.jumpCd || 0) - dt);
    if (p.jumping) { p.jumpT += dt; p.jv -= 11 * dt; p.jy = (p.jy || 0) + p.jv * dt; if (p.jy <= 0) { p.jy = 0; p.jumping = false; p.jumpCd = 0.25; p.heel=.066; sfxStep(L.surface, true, false); p.noise = Math.max(p.noise, 12); } }
  } else p.jy = 0;
  const standing=1.57;
  p.h=lerp(p.h,mon?2.3:p.crouch?standing*(L.run&&p.slideT>0?.52:.613):standing,1-Math.exp(-(L.run&&p.slideT>0?16:10)*dt));
  // head bob and footsteps
  p.bobT += moving * dt * (wantSprint ? 2.7 : 3.45);
  p.stepT += moving * dt;
  if (!DEV.on && p.stepT > (wantSprint ? 1.16 : .91)) { p.stepT = 0; sfxStep(inWater || flooded(...cellOf(p.x, p.z)) ? 'water' : L.surface, wantSprint, p.crouch); if (inWater && LV === 3) { const fx = -Math.sin(p.yaw) * 0.35, fz = -Math.cos(p.yaw) * 0.35; water.splash(p.x + fx, -0.15, p.z + fz, wantSprint ? 60 : 30, wantSprint ? 2.4 : 1.7); water.ripple(p.x + fx, p.z + fz, wantSprint ? 0.07 : 0.045, 0.6); } }
  const gait=clamp(moving/3.1,0,1), bobOn=save.bob&&!DEV.on,phase=p.bobT;
  p.heel=(p.heel||0)*Math.exp(-10*dt);
  const breath=Math.sin(levelTime*1.8)*.0033+Math.sin(levelTime*3.6)*.0008;
  const stepY=.022*Math.sin(phase*2-.42)+.005*Math.cos(phase*4);
  const bob=bobOn?stepY*gait+breath-p.heel:0;
  const sway=bobOn?Math.sin(phase)*gait*.022:0;
  p.roll=lerp(p.roll||0,bobOn?clamp(-(p.vx*rx+p.vz*rz)*.006,-.018,.018)+sway*.3:0,1-Math.exp(-6*dt));
  const nod=bobOn?Math.cos(phase*2)*gait*.0028+breath*.55-p.heel*.19:0;
  const eyeY=Math.min(LV===4?1e9:mon?L.wh-.12:L.wh-(L.overhead||0)-.08,p.y+(p.jy||0)+p.h+bob); // Level 94 has hills and a castle 27 m up: no ceiling cap there
  camera.position.set(p.x+rx*sway,DEV.on?p.y+p.h:eyeY,p.z+rz*sway);
  camera.rotation.set(p.pitch+nod,p.yaw,p.roll,'YXZ');
  { // handheld: the camera is carried by someone, not mounted. A slow drift, a roll when you turn quickly, more when you run
    const dYaw = wrapPi(p.yaw - (HH.lastYaw ?? p.yaw)), dPitch = p.pitch - (HH.lastPitch ?? p.pitch); HH.lastYaw = p.yaw; HH.lastPitch = p.pitch; HH.dYaw = dYaw; HH.dPitch = dPitch; HH.rate = dYaw / Math.max(dt, 1 / 60);
    HH.yawV = lerp(HH.yawV || 0, dYaw / Math.max(dt, 1e-3), 1 - Math.exp(-14 * dt)); HH.pitchV = lerp(HH.pitchV || 0, dPitch / Math.max(dt, 1e-3), 1 - Math.exp(-14 * dt));
    const m = camMode();
    if (m === 4 && save.shake !== false && !DEV.on && !save.calm && !mon) {
      // Strapped to the chest: every stride twists the torso and swings the camera left and right, each footfall jolts it
      // down, and when you turn it follows a beat behind your eyes and overshoots. Running doubles all of it.
      const run = wantSprint && moving > 3 ? 1 : 0, gk = gait * (save.bob ? 1 : 0.35), ph = p.bobT, T = (HH.t = (HH.t || 0) + dt);
      const fp = (ph * 2) % (Math.PI * 2), jolt = Math.exp(-fp * 3.2) * gk; // the moment a foot lands, every half stride
      const twist = Math.sin(ph) * (0.045 + 0.06 * run) * gk, rollS = Math.sin(ph + 0.55) * (0.04 + 0.05 * run) * gk, lat = Math.sin(ph) * (0.04 + 0.035 * run) * gk;
      const bounce = (-Math.cos(ph * 2) * (0.018 + 0.026 * run) - jolt * (0.02 + 0.03 * run)) * gk;
      HH.chYaw = HH.chYaw == null ? p.yaw : HH.chYaw; HH.chYawV = HH.chYawV || 0;
      const err = wrapPi(p.yaw - HH.chYaw); HH.chYawV += (err * 140 - HH.chYawV * 15) * dt; HH.chYaw += HH.chYawV * dt; // a spring: lags, then swings past
      HH.chPitch = lerp(HH.chPitch ?? p.pitch, p.pitch, 1 - Math.exp(-16 * dt));
      HH.roll = lerp(HH.roll || 0, clamp(-HH.yawV * 0.016, -0.09, 0.09), 1 - Math.exp(-5 * dt));
      const amp = 0.002 + gk * 0.003 + run * 0.004;
      camera.position.x += rx * lat; camera.position.z += rz * lat; camera.position.y += bounce - 0.14; // chest height
      {
      camera.rotation.y = HH.chYaw + twist + (Math.sin(T * 0.53 + 0.4) + 0.5 * Math.sin(T * 1.37 + 2.2)) * amp;
      camera.rotation.x = HH.chPitch + jolt * (0.025 + 0.03 * run) + Math.abs(Math.sin(ph)) * 0.012 * gk + (Math.sin(T * 0.71) + 0.6 * Math.sin(T * 1.13 + 1.7) + 0.3 * Math.sin(T * 2.9)) * amp;
      camera.rotation.z = rollS + HH.roll + (Math.random() - 0.5) * jolt * 0.02;
      }
    } else if (m > 0 && save.shake !== false && !DEV.on && !save.calm) { HH.chYaw = null; HH.chPitch = null;
      const hk = m === 2 ? 1.7 : 1, T = (HH.t = (HH.t || 0) + dt);
      HH.roll = lerp(HH.roll || 0, clamp(-HH.yawV * 0.011 * hk, -0.055, 0.055), 1 - Math.exp(-4.5 * dt));
      const amp = (0.0014 + gait * 0.0022 + (wantSprint && moving > 3 ? 0.0032 : 0)) * hk;
      camera.rotation.x += (Math.sin(T * 0.71) + 0.6 * Math.sin(T * 1.13 + 1.7) + 0.3 * Math.sin(T * 2.9)) * amp;
      camera.rotation.y += (Math.sin(T * 0.53 + 0.4) + 0.5 * Math.sin(T * 1.37 + 2.2)) * amp;
      camera.rotation.z += HH.roll + Math.sin(T * 0.9) * amp * 0.6;
    }
  }
  if (window.__camHold) { const h = window.__camHold; camera.position.set(h.x, h.y, h.z); camera.rotation.set(h.pitch, h.yaw, 0, 'YXZ'); }
  // third person: pull the camera back over the right shoulder, stopping short of walls and the ceiling
  const third = save.third && !mon && !p.dead && !window.__camHold && state === 'play';
  if (third) {
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), rxs = Math.cos(p.yaw), rzs = -Math.sin(p.yaw), cp = Math.cos(p.pitch);
    const hx = p.x + rxs * 0.34, hz = p.z + rzs * 0.34, hy = p.y + (p.jy || 0) + p.h + 0.08;
    let dist = 2.23;
    for (let k = 0; k < 12 && dist > 0.2; k++) { const tx = hx - fx * cp * (dist + 0.15), tz = hz - fz * cp * (dist + 0.15); if (losFast(p.x, p.z, tx, tz)) break; dist *= 0.82; }
    camera.position.set(hx - fx * cp * dist, Math.min(LV === 4 ? 1e9 : L.wh - 0.12, hy - Math.sin(p.pitch) * dist), hz - fz * cp * dist);
  }
  // your own suit: drawn in third person; in first person it is invisible but still casts your shadow
  if (myBody) {
    myBody.visible = !mon && !p.dead && !window.__camHold && third; // first person: no body
    // keep it with you even while hidden: a suit left standing at the world's origin turned up in shots looking that way at spawn
    myBody.position.set(p.x + Math.sin(p.yaw) * 0.175, p.y + (p.jy || 0), p.z + Math.cos(p.yaw) * 0.175); myBody.rotation.y = p.yaw + BODY_YAW;
    if (myBody.visible) {
      setBodyMode(myBody, third ? 'third' : 'first');
      myBody.scale.setScalar(standing/.95);
      const back = third ? 0 : 0.175; // in first person, stand a little behind your eyes so looking down shows your chest and feet
      myBody.position.set(p.x + Math.sin(p.yaw) * back, p.y + (p.jy || 0), p.z + Math.cos(p.yaw) * back);
      myBody.rotation.y = p.yaw + BODY_YAW;
      myBody.userData.walk = (myBody.userData.walk || 0) + moving * dt * 2.1;
      myBody.userData.amp = lerp(myBody.userData.amp || 0, Math.min(1, moving / 5.2), 1 - Math.exp(-8 * dt));
      poseHazmat(myBody, { phase: myBody.userData.walk, amp: myBody.userData.amp, crouch: smooth((standing-p.h)/(standing*.387)), light: p.light, pitch: p.pitch * 0.6, t: levelTime, dt, jumpT: p.jumping ? p.jumpT : -1 });
    }
  }
  updateFlashModel(dt, moving, third, mon);
  const targetFov = (camMode() === 4 ? Math.max(save.fov, 84) : save.fov) + (wantSprint && moving > 4 && save.bob ? 3.5 : 0); // the bodycam's lens is a wide one
  camera.fov = lerp(camera.fov, targetFov, 1 - Math.exp(-6 * dt)); camera.updateProjectionMatrix();
  // flashlight battery
  if (mon) p.light = false;
  if (L.lightsOut && (p.light || nightshot)) { p.light = false; nightshot = false; } // nothing makes light on Level 6
  if (DEV.on) { p.battery = 100; p.mind = 100; }
  if (p.light && !DEV.on) { p.battery = Math.max(0, p.battery - 1.1 * dt); if (p.battery === 0) { p.light = false; sfxClick(); } }
  if (nightshot && !DEV.on) { p.battery = Math.max(0, p.battery - 0.45 * dt); if (p.battery === 0) { nightshot = false; sfxClick(); toast('NightShot: battery dead'); } }
  irLight.intensity = nightshot ? 9 : 0;
  // without the bounce-light pass (Low and Medium), the torch carries the light it would have bounced, so dark levels never go black
  { // how far the torch is thrown before it hits a wall: up close it would blow the picture out, so it eases off (a camera would stop down)
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw); let d = 4;
    for (let k = 1; k <= 16; k++) { const r = k * 0.25, x = p.x + fx * r, z = p.z + fz * r, q = collide(x, z, 0.05); if (Math.abs(q[0] - x) + Math.abs(q[1] - z) > 1e-3) { d = r; break; } }
    p.torchD = lerp(p.torchD ?? d, d, 1 - Math.exp(-10 * dt)); }
  flashlight.intensity = p.light ? 55 * clamp((p.torchD / 2.4) ** 1.3, 0.28, 1) * (aoPass.enabled ? 1 : L.dark ? 1.35 : 1.15) * (p.battery < 15 && !save.calm ? (Math.random() < 0.08 ? 0.2 : 0.8) : 1) : 0;
  // the mind slowly wears down; darkness and the creature make it worse
  const dark = !p.light && nearestLight(p.x, p.z) > (LV === 1 ? 12 : LV === 2 ? 8 : 7.5);
  let drain = mon || DEV.on ? 0 : LV === 3 ? (giant.seen ? 2.6 : giant.near < 30 ? 1 : abyss(...cellOf(p.x, p.z)) ? 0.2 : -0.5) : 0.12 + (dark ? (L.darkDrain ?? 0.55) : 0) + (creature.seen ? 3.5 : 0) + (creature.active && Math.hypot(creature.x - p.x, creature.z - p.z) < 12 ? 1.2 : 0);
  p.mind = clamp(p.mind - drain * dt, 0, 100);
  if (p.mind <= 0) die('mind');
  // interaction target
  interactTarget = null; let best = 1.9;
  const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd);
  for (const it of itemList) {
    if (it.taken) continue;
    const d = Math.hypot(it.x - p.x, it.z - p.z);
    if ((it.type === 'soda' || (L.run && (it.type === 'water' || it.type === 'bar'))) && d < 0.8 && !mon) { interactTarget = it; interact(); interactTarget = null; continue; } // run over a can to grab it
    if (d > best) continue;
    const to = new THREE.Vector3(it.x - camera.position.x, it.y + 0.1 - camera.position.y, it.z - camera.position.z).normalize();
    if (to.dot(fwd) > .71 && losFast(p.x,p.z,it.x,it.z)) { best = d; interactTarget = it; }
  }
  // reached the way out?
  if (exitObj && Math.hypot(exitObj.position.x - p.x, exitObj.position.z - p.z) < (LV === 1 ? 1.1 : LV === 4 ? 1.3 : 0.9) && (LV !== 4 || Math.abs(p.y - exitObj.position.y) < 2.5) && state === 'play') nextLevel();
}
let interactTarget = null;
// Throwing a breaker resets the circuit: dead and flickering tubes nearby come back for a while, and the lights that died
// around you come back at once. It is loud: anything listening hears the clunk.
function throwBreaker(it) {
  if (levelTime < (it.cool || 0)) return; it.cool = levelTime + 1.2; it.anim = 0;
  const n = { lit: 0 };
  const relit = [];
  for (const l of lightList) if ((l.x - it.x) ** 2 + (l.z - it.z) ** 2 < 24 * 24) { if (l.off || l.flicker) n.lit++; if (l.off && l.i != null) { LSW.set(l.i + ',' + l.j, false); relit.push([l.i, l.j]); } l.fixed = levelTime + 120; l.dirOff = 0; }
  if (relit.length) rebuildCells(relit);
  if (DIR.ev && DIR.ev.kind === 'cascade') { DIR_EVENTS.cascade.stop(DIR.ev); DIR.ev = null; DIR.next = levelTime + 30; }
  rec('metal', { vol: 0.55, rate: 0.5 }); rec('click', { vol: 0.6, rate: 0.55 }); tone(60, 0.6, 'sawtooth', 0.03, 120);
  player.noiseKick = 1; camShake = Math.max(camShake, 0.15);
  toast(n.lit ? 'Breaker reset. The lights hum back on' : 'Breaker thrown. Nothing changes, but it was loud');
}
// A wall switch turns the room's lights (its own cell and the cells around it) off, or back on.
function flipSwitch(it) {
  if (levelTime < (it.cool || 0)) return; it.cool = levelTime + 0.4;
  const [ci, cj] = it.cell || cellOf(it.x, it.z), cells = [];
  for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { const li = lightInRaw(ci + di, cj + dj); if (li) cells.push([ci + di, cj + dj, li]); }
  const anyOn = cells.some(([i, j]) => { const l = lightIn(i, j); return l && !l.off; });
  for (const [i, j] of cells) LSW.set(i + ',' + j, anyOn);
  if (it.flip) it.flip.rotation.z = anyOn ? Math.PI : 0;
  rec('click', { vol: 0.5, rate: 1.4, wet: false });
  if (!anyOn) setTimeout(() => rec('click', { vol: 0.2, rate: 0.9 }), 120); // the tubes' starters ticking
  rebuildCells(cells.map(([i, j]) => [i, j]));
  toast(cells.length ? (anyOn ? 'Lights off' : 'Lights on') : 'The switch clicks. Nothing on this circuit');
}
function interact() {
  const it = interactTarget; if (!it || it.taken) return;
  if (it.type === 'breaker') { throwBreaker(it); return; }
  if (it.type === 'switch') { flipSwitch(it); return; }
  interactTarget=null;
  it.taken = true; it.mesh.visible = false; picked.add(it.key); itemsDirty = true;
  if (it.type === 'water' && L.run) { player.stamina = Math.min(100, player.stamina + 40); player.mind = Math.min(100, player.mind + 20); toast('Almond water. You drink it on the run'); sfxPickup('water'); }
  else if (it.type === 'bar') { player.stamina = Math.min(100, player.stamina + 50); player.sugarT = Math.max(player.sugarT || 0, 10); toast('Energy bar'); sfxPickup('battery'); }
  else if (it.type === 'water') { save.water++; toast('Picked up almond water  [Q to drink]'); sfxPickup('water'); }
  else if (it.type === 'soda') { player.stamina = 100; player.sugarT = 20; toast('Soda. Sugar rush: your stamina lasts longer'); sfxCan(); }
  else if (it.type === 'ration') { player.mind = 100; player.stamina = 100; toast('A Royal Ration. The best thing you have ever tasted'); sfxPickup('water'); }
  else if (it.type === 'battery') { if (player.battery < 70) { player.battery = Math.min(100, player.battery + 55); toast('Flashlight recharged'); } else { save.batteries++; toast('Picked up batteries  [R to swap]'); } sfxPickup('battery'); }
  else { if (!save.notes.includes(it.note)) save.notes.push(it.note); showNote(it.note); sfxPaper(); }
  persist(true);
}

/* ================= audio ================= */
let acoustics=null,footSide=1;
let sirenNode = null, musicT = 0, musicI = 0, AC = null, master = null, noiseBuf = null, humNodes = null, droneNodes = null, exitTone = null, camNodes = null, SAMPLES = {};
// recorded-style sounds, synthesised once into buffers: paper, a plastic bottle, liquid, metal clicks, tape hiss
function makeSamples() {
  const sr = AC.sampleRate, buf = (sec, fill) => { const b = AC.createBuffer(1, Math.floor(sr * sec), sr), d = b.getChannelData(0); fill(d, sr); return b; };
  const crackle = (d, sr, rate, decay, tone) => { // sparse crisp clicks, each a tiny ringing burst
    let lp = 0;
    for (let i = 0; i < d.length; i++) {
      const env = Math.min(1, i / (sr * 0.02)) * Math.max(0, 1 - i / d.length) ** 0.6;
      if (Math.random() < rate / sr) { const a = (0.4 + Math.random() * 0.6) * env, len = Math.floor(sr * decay * (0.5 + Math.random())); for (let k = 0; k < len && i + k < d.length; k++) d[i + k] += (Math.random() * 2 - 1) * a * Math.exp(-k / (len * 0.25)); }
      lp += (d[i] - lp) * tone; d[i] = d[i] - lp * 0.6;
    }
  };
  SAMPLES.paper = buf(0.7, (d, sr) => crackle(d, sr, 900, 0.004, 0.35));
  SAMPLES.plastic = buf(0.45, (d, sr) => crackle(d, sr, 260, 0.007, 0.15));
  SAMPLES.slosh = buf(0.9, (d, sr) => { let a = 0, b = 0; for (let i = 0; i < d.length; i++) { const t = i / sr, w = Math.random() * 2 - 1; a += (w - a) * 0.06; b += (a - b) * 0.2; d[i] = b * 4 * (0.5 + 0.5 * Math.sin(t * 22 + Math.sin(t * 9) * 3)) * Math.sin(Math.PI * t / 0.9); } });
  SAMPLES.gulp = buf(0.32, (d, sr) => { for (let i = 0; i < d.length; i++) { const t = i / sr, f = 240 - t * 380; d[i] = Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 14) * 0.8 + (Math.random() * 2 - 1) * Math.exp(-t * 30) * 0.15; } });
  SAMPLES.metal = buf(0.5, (d, sr) => { for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = (Math.sin(2 * Math.PI * 2380 * t) * 0.5 + Math.sin(2 * Math.PI * 3710 * t) * 0.3 + Math.sin(2 * Math.PI * 5230 * t) * 0.2) * Math.exp(-t * 18) + (Math.random() * 2 - 1) * Math.exp(-t * 300) * 0.6; } });
  SAMPLES.hiss = buf(2, (d) => { for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (Math.random() < 0.0004 ? 3 : 1); });
}
// ---------- real recordings: CC0 sound effects from Freesound (credits in sfx/CREDITS.txt) ----------
// Each sound below tries its recordings first and falls back to the old synthesized version until they have loaded.
const REC_GROUPS = { carpet: 6, concrete: 5, stone: 4, metal: 5, water: 4, grass: 3, giant: 4, heart: 1, moan: 1, sting: 2, jumpscare: 1, scream: 2, giggle: 5, powerdown: 1, click: 1, paper: 1, bottle: 2, canopen: 1, drink: 1, swallow: 1, boom: 1, whisper: 2, groan: 1, drip: 1, hum: 1, buzz: 1, ambience: 1, whispers: 1 };
const REC = {}, recLast = {};
function loadRec() {
  for (const [g, n] of Object.entries(REC_GROUPS)) for (let i = 0; i < n; i++) {
    fetch('sfx/' + g + (n > 1 ? i : '') + '.mp3').then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
      .then((b) => AC.decodeAudioData(b)).then((buf) => { (REC[g] = REC[g] || [])[i] = buf; if (g === 'hum' || g === 'buzz' || g === 'ambience') startRecLoops(); })
      .catch((e) => { console.warn('sfx', g, i, e && e.message || e); /* keep the synthesized version */ });
  }
}
function rec(g, { vol = 0.5, rate = 1, pan = 0, at = 0, wet = true, freq = 0, type = 'lowpass', q = 0.7, vary = 0.05 } = {}) {
  const list = REC[g] && REC[g].filter(Boolean); if (!AC || !list || !list.length || vol <= 0.002) return false;
  let k = Math.floor(Math.random() * list.length); if (list.length > 2 && k === recLast[g]) k = (k + 1) % list.length; recLast[g] = k; // never the same step twice in a row
  const s = AC.createBufferSource(); s.buffer = list[k]; s.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * vary);
  const gn = AC.createGain(); gn.gain.value = vol; const p = AC.createStereoPanner(); p.pan.value = clamp(pan, -1, 1);
  let n = s; if (freq) { const f = AC.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; n.connect(f); n = f; }
  n.connect(gn).connect(p).connect(master); if (wet) p.connect(acoustics.send); s.start(AC.currentTime + Math.max(0, at));
  return true;
}
const recLoops = {};
window.__sfxDebug = { REC, recLoops, state: () => ({ ac: AC && AC.state, amb: !!(humNodes && humNodes.amb) }), fire: () => { for (const s of ['carpet', 'concrete', 'metal', 'water', 'grass', 'tile']) sfxStep(s, false, false); sfxStep('carpet', true, false); sfxStep('carpet', false, true); sfxCreatureStep(10, 0.5); sfxGiantStep(30, 1); sfxMoan(20); sfxChase(); sfxJumpscare(); sfxSmilerRush(0.3); sfxWhisper(); sfxPickup('battery'); sfxPickup('water'); sfxCan(); sfxBlackout(); sfxPaper(); sfxClick(); sfxDrink(); for (let i = 0; i < 6; i++) sfxDistant(); } };
function startRecLoops() { // the real fluorescent hum and ballast buzz replace most of the synthesized hum; a recorded room tone sits under it
  if (!AC || !humNodes) return;
  const loopInto = (g, dest, vol, lp = 0) => { if (recLoops[g] || !REC[g] || !REC[g][0]) return; const s = AC.createBufferSource(); s.buffer = REC[g][0]; s.loop = true; const gn = AC.createGain(); gn.gain.value = vol; let n = s; if (lp) { const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; f.Q.value = 0.5; n.connect(f); n = f; } n.connect(gn).connect(dest); s.start(AC.currentTime, Math.random() * s.buffer.duration * 0.9); recLoops[g] = gn; };
  loopInto('hum', humNodes.hg, 0.45, 1400); loopInto('buzz', humNodes.hg, 0.08, 2400); // a low, soft hum with a quiet ballast buzz on top
  if (recLoops.hum) humNodes.hsyn.gain.setTargetAtTime(0.25, AC.currentTime, 0.5);
  if (!humNodes.amb) { humNodes.amb = AC.createGain(); humNodes.amb.gain.value = 0; humNodes.amb.connect(master); }
  loopInto('ambience', humNodes.amb, 1);
}
function play(name, { vol = 0.3, rate = 1, pan = 0, at = 0, freq = 0, type = 'lowpass', q = 0.7, wet = true } = {}) {
  if (!AC || !SAMPLES[name]) return;
  const s = AC.createBufferSource(); s.buffer = SAMPLES[name]; s.playbackRate.value = rate;
  const g = AC.createGain(); g.gain.value = vol; const p = AC.createStereoPanner(); p.pan.value = clamp(pan, -1, 1);
  let n = s; if (freq) { const f = AC.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; n.connect(f); n = f; }
  n.connect(g).connect(p).connect(master); if (wet) p.connect(acoustics.send); s.start(AC.currentTime + at);
}
function ensureAudio() {
  if (AC) { if (AC.state === 'suspended') AC.resume(); return; }
  try { AC = new AudioContext(); } catch { return; }
  master = AC.createGain(); master.gain.value = save.volume; const limiter=AC.createDynamicsCompressor();
  limiter.threshold.value=-9;limiter.ratio.value=5;limiter.attack.value=.004;limiter.release.value=.18;
  limiter.connect(AC.destination);acoustics=roomBus(AC,master);
  // the camcorder's microphone: band-limited, a little crunchy, with tape wow and flutter and a bed of hiss
  const dry=AC.createGain(); master.connect(dry).connect(limiter);
  const wow=AC.createDelay(0.05); wow.delayTime.value=0.012;
  const wl=AC.createOscillator(); wl.frequency.value=0.55; const wlg=AC.createGain(); wlg.gain.value=0.0011; wl.connect(wlg).connect(wow.delayTime); wl.start();
  const fl=AC.createOscillator(); fl.frequency.value=7.3; const flg=AC.createGain(); flg.gain.value=0.00012; fl.connect(flg).connect(wow.delayTime); fl.start();
  const hp=AC.createBiquadFilter(); hp.type='highpass'; hp.frequency.value=140; const lp=AC.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=6200; lp.Q.value=0.9;
  const mid=AC.createBiquadFilter(); mid.type='peaking'; mid.frequency.value=1700; mid.gain.value=4; mid.Q.value=0.8;
  const sat=AC.createWaveShaper(); { const n=1024,cv=new Float32Array(n); for(let i=0;i<n;i++){const x=i/(n-1)*2-1; cv[i]=Math.tanh(x*1.8)/Math.tanh(1.8);} sat.curve=cv; }
  const cam=AC.createGain(); cam.gain.value=0; master.connect(wow).connect(hp).connect(mid).connect(lp).connect(sat).connect(cam).connect(limiter);
  const hissSrc=AC.createBufferSource(); hissSrc.loop=true; const hissF=AC.createBiquadFilter(); hissF.type='highpass'; hissF.frequency.value=3800; const hiss=AC.createGain(); hiss.gain.value=0;
  camNodes={dry,cam,hiss};
  // Level !'s siren: two tones swept up and down, slightly apart, through a tinny speaker
  { const sg = AC.createGain(); sg.gain.value = 0; const bp = AC.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1100; bp.Q.value = 0.8; sg.connect(bp).connect(master); bp.connect(acoustics.send);
    const sw = AC.createOscillator(); sw.frequency.value = 0.42; const swg = AC.createGain(); swg.gain.value = 170; sw.connect(swg); sw.start();
    for (const [f0, ty] of [[760, 'square'], [771, 'sawtooth']]) { const o = AC.createOscillator(); o.type = ty; o.frequency.value = f0; swg.connect(o.frequency); const og = AC.createGain(); og.gain.value = 0.5; o.connect(og).connect(sg); o.start(); }
    sirenNode = sg; }
  makeSamples(); setTimeout(loadRec, 0);
  hissSrc.buffer=SAMPLES.hiss; hissSrc.connect(hissF).connect(hiss).connect(limiter); hissSrc.start();
  noiseBuf = AC.createBuffer(1, AC.sampleRate * 3, AC.sampleRate); const d = noiseBuf.getChannelData(0);
  let b = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b = (b + 0.02 * w) / 1.02; d[i] = w * 0.5 + b * 3; }
  // fluorescent hum: mains hum plus a buzzing ballast
  const hg = AC.createGain(); hg.gain.value = 0; hg.connect(master); const hsyn = AC.createGain(); hsyn.connect(hg);
  const oscs = [120, 240, 360, 600].map((f, k) => { const o = AC.createOscillator(); o.type = k === 3 ? 'sawtooth' : 'sine'; o.frequency.value = f; const g = AC.createGain(); g.gain.value = [0.5, 0.25, 0.12, 0.03][k]; o.connect(g).connect(hsyn); o.start(); return o; });
  const lfo = AC.createOscillator(); lfo.frequency.value = 0.13; const lg = AC.createGain(); lg.gain.value = 0.006; lfo.connect(lg).connect(hg.gain); lfo.start();
  // room tone
  const rt = AC.createBufferSource(); rt.buffer = noiseBuf; rt.loop = true; const rf = AC.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = 400; const rg = AC.createGain(); rg.gain.value = 0; rt.connect(rf).connect(rg).connect(master); rt.start();
  humNodes = { hg, rg, oscs, rf, hsyn };
  // creature drone
  const dg = AC.createGain(); dg.gain.value = 0; const pan = AC.createStereoPanner(); dg.connect(pan).connect(master);
  for (const f of [41, 43.5, 61]) { const o = AC.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; const flt = AC.createBiquadFilter(); flt.type = 'lowpass'; flt.frequency.value = 180; o.connect(flt).connect(dg); o.start(); }
  droneNodes = { dg, pan };
  // a faint tone that grows louder near the way out
  const eg = AC.createGain(); eg.gain.value = 0; const ep = AC.createStereoPanner(); eg.connect(ep).connect(master);
  for (const f of [220, 330.5]) { const o = AC.createOscillator(); o.type = 'sine'; o.frequency.value = f; o.connect(eg); o.start(); }
  exitTone = { eg, ep };
  // Level 6: waves breaking somewhere behind a door (filtered noise, swelling and falling every few seconds)
  { const src = AC.createBufferSource(); src.buffer = noiseBuf; src.loop = true; const lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700; lp.Q.value = 0.3;
    const swell = AC.createGain(); swell.gain.value = 0.55; const lfo = AC.createOscillator(); lfo.frequency.value = 0.11; const depth = AC.createGain(); depth.gain.value = 0.45; lfo.connect(depth).connect(swell.gain);
    const sg = AC.createGain(); sg.gain.value = 0; const sp = AC.createStereoPanner(); src.connect(lp).connect(swell).connect(sg).connect(sp).connect(master); src.start(); lfo.start(); exitTone.sea = { sg, sp }; }
}
let llBus = null; // one input that feeds both the dry mix and the room acoustics
function bus() { if (!llBus) { llBus = AC.createGain(); llBus.connect(master); llBus.connect(acoustics.send); } return llBus; }
function burstNoise(dur, freq, vol, type = 'lowpass', q = 0.7, panV = 0) {
  if (!AC) return;
  if (window.SFXEngine) { window.SFXEngine.noise(AC, bus(), dur, freq, vol, type, q, 0, clamp(panV, -1, 1)); return; }
  const s = AC.createBufferSource(); s.buffer = noiseBuf; const f = AC.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = AC.createGain(), t = AC.currentTime, p = AC.createStereoPanner(); p.pan.value = clamp(panV, -1, 1);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  s.connect(f).connect(g).connect(p).connect(master);p.connect(acoustics.send); s.start(t, Math.random() * 2); s.stop(t + dur + 0.05);
}
function tone(freq, dur, type, vol, to, panV = 0) {
  if (!AC) return;
  if (window.SFXEngine) { window.SFXEngine.tone(AC, bus(), freq, dur, type, vol, to, 0, clamp(panV, -1, 1)); return; }
  const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime, p = AC.createStereoPanner(); p.pan.value = panV;
  o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur); o.connect(g).connect(p).connect(master);p.connect(acoustics.send); o.start(t); o.stop(t + dur + 0.05);
}
const STEP_REC = { carpet: 'carpet', concrete: 'concrete', metal: 'metal', water: 'water', grass: 'grass' };
function sfxStep(surface, run, crouch) {
  const v=(run?1:crouch ? .35:.68)*(.89+Math.random()*.22);
  const pan=(footSide*=-1)*.14,hz=95+Math.random()*17;
  if (rec(STEP_REC[surface] || 'stone', { vol: (surface === 'carpet' ? 0.75 : 0.5) * v, rate: run ? 1.05 : crouch ? 0.93 : 1, pan, vary: 0.06, freq: crouch ? 2400 : 0 })) {
    tone(62 + Math.random() * 10, 0.09, 'sine', 0.06 * v, 42, pan); // your weight landing
    if (run) { burstNoise(0.13, 1500 + Math.random() * 600, 0.03 * v, 'bandpass', 0.8, -pan); if (Math.random() < 0.5) burstNoise(0.05, 4200, 0.012 * v, 'bandpass', 3, -pan); } // the suit and the kit on it
    return;
  }
  tone(hz,.145,'sine',.052*v,44,pan);
  const room=LV;
  setTimeout(()=>{
    if(room!==LV||state!=='play')return;
    burstNoise(run ? .095:.15,1200+Math.random()*1150,.025*v,'bandpass',.75,pan);
    burstNoise(.082,350+Math.random()*90,.082*v,'lowpass',.82,pan);
  },run?52:79);
  if(surface==='grass'){ burstNoise(0.11, 900, 0.2 * v, 'bandpass', 0.8, pan); burstNoise(0.07, 3200, 0.03 * v, 'bandpass', 2, pan); }
  else if(surface==='carpet'){
    burstNoise(.145,260+Math.random()*85,.19*v,'lowpass',.8,pan);
    burstNoise(.135,1750,.027*v,'bandpass',1.41,pan);
  }
  else if (surface === 'concrete') { burstNoise(0.07, 1400, 0.3 * v, 'bandpass', 1.2); tone(160, 0.05, 'sine', 0.05 * v, 90); }
  else if (surface === 'metal') { burstNoise(0.06, 2200, 0.22 * v, 'bandpass', 3); tone(420 + Math.random() * 80, 0.18, 'triangle', 0.04 * v, 300); }
  else if (surface === 'water') { burstNoise(0.25, 900, 0.3 * v, 'bandpass', 0.8); burstNoise(0.35, 2600, 0.08 * v, 'highpass'); }
  else { burstNoise(0.06, 2600, 0.22 * v, 'bandpass', 2); }
}
function sfxCreatureStep(dist, ang) {
  const v = clamp(1 - dist / 45, 0, 1); if (v <= 0) return;
  const rel = Math.sin(ang + player.yaw + Math.PI / 2);
  if (rec(LV === 3 ? 'water' : LV === 2 ? 'metal' : 'concrete', { vol: 1.1 * v * v, rate: 0.6, pan: -rel * 0.8, freq: 1400, vary: 0.08 })) {
    rec('giant', { vol: 0.3 * v * v, rate: 1.6, pan: -rel * 0.8, vary: 0.1 });
    if (LV === 2 && Math.random() < 0.4) tone(700 + Math.random() * 200, 0.4, 'triangle', 0.05 * v, 500, -rel);
    return;
  }
  burstNoise(0.22, 120, 0.7 * v * v, 'lowpass', 1, -rel * 0.8); tone(55, 0.25, 'sine', 0.25 * v * v, 35, -rel * 0.8);
  if (LV === 2 && Math.random() < 0.4) tone(700 + Math.random() * 200, 0.4, 'triangle', 0.05 * v, 500, -rel); // the pipes knock
}
// a held, swelling chord with a filter that opens: used for the chase stinger and the jumpscare
function swell(freqs, dur, vol, { from = 300, to = 2400, type = 'sawtooth', vib = 5, attack = 0.04 } = {}) {
  if (!AC) return;
  const t = AC.currentTime, f = AC.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 2; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + dur * 0.4); f.frequency.exponentialRampToValueAtTime(from, t + dur);
  const g = AC.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  f.connect(g).connect(master); g.connect(acoustics.send);
  const lfo = AC.createOscillator(); lfo.frequency.value = vib; lfo.start(t); lfo.stop(t + dur + 0.1);
  for (const fr of freqs) { const o = AC.createOscillator(); o.type = type; o.frequency.value = fr; const lg = AC.createGain(); lg.gain.value = fr * 0.012; lfo.connect(lg).connect(o.frequency); o.connect(f); o.start(t); o.stop(t + dur + 0.1); }
}
function sfxChase() { // a low brass stab, a scrape that rises, and your own pulse jumping
  if (!AC) return;
  if (rec('sting', { vol: 0.75, wet: false, vary: 0 })) { [0.2, 0.62, 1.0, 1.36].forEach((d, i) => rec('heart', { vol: 0.9 - i * 0.12, at: d, wet: false, vary: 0.02 })); return; }
  swell([55, 55.7, 82.4, 110.6], 2.2, 0.16, { from: 160, to: 1400, vib: 3 });
  const t = AC.currentTime, s = AC.createBufferSource(); s.buffer = noiseBuf; const f = AC.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 6; f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(3600, t + 1.4);
  const g = AC.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 1.2); g.gain.exponentialRampToValueAtTime(0.0008, t + 1.6); s.connect(f).connect(g).connect(master); s.start(t, Math.random()); s.stop(t + 1.7);
  [0, 0.42, 0.8].forEach((d) => setTimeout(() => { tone(58, 0.14, 'sine', 0.3, 40); setTimeout(() => tone(52, 0.12, 'sine', 0.2, 38), 150); }, d * 1000));
}
function sfxPickup(kind) {
  if (kind === 'battery' ? rec('click', { vol: 0.5, rate: 0.8 }) && (play('metal', { vol: 0.1, rate: 1.1, at: 0.05 }), true) : rec('bottle', { vol: 0.55 })) return;
  if (kind === 'battery') { play('metal', { vol: 0.16, rate: 1 }); play('metal', { vol: 0.12, rate: 1.18, at: 0.09 }); burstNoise(0.06, 3000, 0.05, 'bandpass', 3); return; }
  play('plastic', { vol: 0.32, rate: 0.9 + Math.random() * 0.2 }); play('slosh', { vol: 0.22, at: 0.05, rate: 1.1, freq: 1400 }); burstNoise(0.03, 2200, 0.08, 'bandpass', 5);
}
function sfxCan() { if (rec('canopen', { vol: 0.7 })) { rec('swallow', { vol: 0.55, at: 0.7 }); rec('swallow', { vol: 0.45, at: 1.15 }); return; } burstNoise(0.05, 2400, 0.12, 'bandpass', 3); setTimeout(() => { burstNoise(0.45, 5200, 0.1, 'highpass', 0.7); play('slosh', { vol: 0.14, rate: 1.6, freq: 2200, type: 'highpass' }); }, 60); for (let k = 0; k < 2; k++) play('gulp', { vol: 0.24, rate: 1.05, at: 0.5 + k * 0.32, wet: false }); }
function sfxBlackout() { if (!AC) return; if (rec('powerdown', { vol: 0.9, rate: 0.85 })) { rec('click', { vol: 0.4, rate: 0.7 }); tone(120, 0.5, 'sawtooth', 0.025, 40); return; } burstNoise(0.12, 900, 0.25, 'lowpass', 1); tone(120, 0.5, 'sawtooth', 0.04, 40); setTimeout(() => burstNoise(0.6, 140, 0.18, 'lowpass', 1), 80); }
function sfxPaper() { if (rec('paper', { vol: 0.6, rate: 0.95 })) return; play('paper', { vol: 0.34, rate: 0.85 + Math.random() * 0.3 }); play('paper', { vol: 0.16, rate: 1.3, at: 0.22 }); }
function sfxClick() { if (rec('click', { vol: 0.5, wet: false })) return; burstNoise(0.03, 3000, 0.15, 'bandpass', 4); }
function sfxDrink() { // the cap, the bottle, three gulps and a breath
  if (rec('drink', { vol: 0.75, wet: false })) { rec('bottle', { vol: 0.3, rate: 1.1 }); rec('swallow', { vol: 0.5, at: 2.0, wet: false }); setTimeout(() => burstNoise(0.5, 700, 0.05, 'bandpass', 0.7), 2600); return; }
  burstNoise(0.04, 2600, 0.1, 'bandpass', 4); play('plastic', { vol: 0.2, rate: 1.2, at: 0.05 });
  for (let k = 0; k < 3; k++) { play('gulp', { vol: 0.32, rate: 0.9 + Math.random() * 0.15, at: 0.35 + k * 0.38, wet: false }); play('slosh', { vol: 0.12, rate: 1.4, at: 0.33 + k * 0.38, freq: 900 }); }
  setTimeout(() => burstNoise(0.5, 700, 0.05, 'bandpass', 0.7), 1650);
}
function sfxDistant() {
  if (!AC) return;
  const r = Math.random(), pan = Math.random() * 2 - 1;
  if (LV === 3 && rec('drip', { vol: 0.35, pan, rate: 0.85 + Math.random() * 0.4 })) { rec('drip', { vol: 0.15, pan: -pan, at: 0.45, rate: 0.9 }); return; }
  if (LV !== 3 && r < 0.25 && rec('groan', { vol: 0.32, pan, rate: 0.55 + Math.random() * 0.25, freq: 1200 })) return;
  if (LV !== 3 && r < 0.45 && rec('boom', { vol: 0.28, pan, rate: 0.7, freq: 500 })) return;
  if (LV !== 3 && r < 0.7) { let ok = false; for (let k = 0; k < 4; k++) ok = rec(LV === 2 ? 'metal' : 'concrete', { vol: 0.12, pan, at: k * 0.48, freq: 700, rate: 0.85 }) || ok; if (ok) return; }
  if (r < 0.82 && rec('whispers', { vol: 0.07, pan, freq: 2600, type: 'bandpass', q: 0.8 })) return;
  if (LV===3) {
    // Short, pitched drops followed by softer returns from the far tiled wall.
    for(let i=0;i<4;i++)setTimeout(()=>{if(state==='play' && LV===3)tone(730,.15,'sine',.038*Math.pow(.54,i),1180,pan*(i%2?-1:1));},i*155);
    return;
  }
  if (LV===2 && r<.48) { burstNoise(2.8,2150,.046,'bandpass',2,pan); tone(146,.8,'triangle',.024,93,pan);return; }
  if (LV===1 && r<.38) { tone(62,2.3,'triangle',.05,40,pan);burstNoise(1.6,137,.07,'lowpass',1,pan);return; }
  if (r < 0.3) burstNoise(0.6, 200, 0.12, 'lowpass', 1, pan); // a far-off thud
  else if (r < 0.55) { for (let k = 0; k < 4; k++) setTimeout(() => burstNoise(0.08, 500, 0.04, 'lowpass', 1, pan), k * 420); } // footsteps somewhere else
  else if (r < 0.75) tone(300 + Math.random() * 200, 1.4, 'triangle', 0.025, 180, pan); // metal groan
  else burstNoise(1.5, 1200, 0.03, 'bandpass', 6, pan); // a whisper of air
}
function sfxJumpscare() { // an impact, a screech with a voice-like formant, a dissonant string cluster and a burst of tape static
  if (!AC) return;
  if (rec('jumpscare', { vol: 0.95, wet: false, vary: 0 })) { rec('scream', { vol: state === 'dying' && deathReason === 'caught' ? 0.3 : 0.8, rate: 0.92, vary: 0.06 }); tone(46, 1.4, 'sine', 0.45, 24); play('hiss', { vol: 0.2, wet: false, freq: 2000, type: 'highpass' }); return; }
  tone(46, 1.4, 'sine', 0.55, 24); burstNoise(0.9, 140, 0.7, 'lowpass', 1);
  const t = AC.currentTime, o = AC.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(520, t); o.frequency.exponentialRampToValueAtTime(980, t + 0.25); o.frequency.exponentialRampToValueAtTime(380, t + 1.3);
  const v = AC.createOscillator(); v.frequency.value = 23; const vg = AC.createGain(); vg.gain.value = 40; v.connect(vg).connect(o.frequency);
  const g = AC.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0008, t + 1.4);
  for (const [fr, qq] of [[900, 6], [2600, 8], [3900, 10]]) { const f = AC.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = fr; f.Q.value = qq; o.connect(f).connect(g); }
  g.connect(master); o.start(t); v.start(t); o.stop(t + 1.5); v.stop(t + 1.5);
  swell([233, 247, 311, 330, 466], 1.8, 0.09, { from: 1800, to: 4200, vib: 9, attack: 0.01 });
  burstNoise(0.7, 3000, 0.35, 'bandpass', 0.4); play('hiss', { vol: 0.25, wet: false, freq: 2000, type: 'highpass' });
}
// the thing's own voice while it holds you: the tall one roars low and wet, the cone-head shrieks high and clicks
function sfxScareVoice(kind) {
  if (!AC) return;
  if (kind === 'cone') {
    rec('scream', { vol: 0.75, rate: 1.22, wet: true, vary: 0.03 }); rec('giggle', { vol: 0.25, rate: 0.8, at: 0.4 });
    for (let k = 0; k < 14; k++) setTimeout(() => { burstNoise(0.018, 2600 + Math.random() * 900, 0.22, 'bandpass', 6, (Math.random() - 0.5) * 0.3); }, 60 + k * (55 + Math.random() * 25)); // fast tongue clicks
    swell([622, 659, 698, 932], 1.5, 0.05, { from: 1500, to: 5200, vib: 14, attack: 0.02 });
  } else {
    rec('scream', { vol: 0.8, rate: 0.56, wet: true, vary: 0.02 }); rec('scream', { vol: 0.45, rate: 0.5, at: 0.06, vary: 0.02 }); rec('groan', { vol: 0.6, rate: 0.7, at: 0.2 });
    swell([41, 43.6, 61.7, 82.4], 1.7, 0.2, { from: 120, to: 900, vib: 23, attack: 0.03 }); // a throat-rattle under the roar
    burstNoise(1.4, 240, 0.25, 'lowpass', 2);
  }
}
function sfxCameraFall() { // knocked out of your hands: a whoosh, the motor groaning to a stop
  if (!AC) return;
  burstNoise(0.35, 900, 0.18, 'bandpass', 0.7); tone(240, 0.55, 'sawtooth', 0.05, 30); tone(120, 0.6, 'sine', 0.08, 24);
}
// close behind you: the tall one breathes, wet and slow; the cone-head clicks, listening for you
function sfxCreatureNear(dist, ang, kind) {
  const v = clamp(1 - dist / 10, 0, 1); if (v <= 0 || !AC) return;
  const pan = -Math.sin(ang + player.yaw + Math.PI / 2) * 0.8;
  if (kind === 'cone') { const n = 3 + Math.floor(Math.random() * 4); for (let k = 0; k < n; k++) setTimeout(() => burstNoise(0.016, 2400 + Math.random() * 700, 0.16 * v, 'bandpass', 7, pan), k * (70 + Math.random() * 40)); }
  else { if (!rec('groan', { vol: 0.45 * v * v, rate: 0.55 + Math.random() * 0.1, pan, freq: 900, vary: 0.05 })) burstNoise(1.1, 320, 0.2 * v * v, 'lowpass', 1.5, pan); burstNoise(0.9, 700, 0.06 * v, 'bandpass', 0.6, pan); }
}
function sfxGiantStep(dist, ang) { // Level 94's giant: each footfall is a deep boom you feel through the ground
  if (!AC) return;
  const v = clamp(1 - dist / 140, 0, 1); if (v <= 0) return;
  const rel = Math.sin(ang + player.yaw + Math.PI / 2) * 0.7;
  if (rec('giant', { vol: 1.4 * v * v, rate: 0.8, pan: -rel, vary: 0.06 })) { tone(36, 1.1, 'sine', 0.4 * v * v, 22, -rel); camShake = Math.max(camShake, v * v * 0.9); return; }
  tone(36, 1.1, 'sine', 0.7 * v * v, 22, -rel); burstNoise(0.9, 90, 0.9 * v * v, 'lowpass', 1.2, -rel);
  burstNoise(0.35, 1400, 0.06 * v, 'bandpass', 1, -rel); // the grass and dirt it kicks up
  if (Math.random() < 0.35) setTimeout(() => burstNoise(0.18, 2600, 0.05 * v, 'bandpass', 3, -rel), 120); // something rattles
  camShake = Math.max(camShake, v * v * 0.9);
}
// ---------- Smilers: a grin and two eyes in the dark. they hang back while you leave them alone, and come for you the moment
// your flashlight lands on them (or you walk right up to one). on Lights Out they are everywhere; elsewhere one turns up now and then in the dark patches.
const SMILE = { list: [], t: 8, tex: null, geo: null };
function smileTexture() {
  const c = cnv(256, 160), g = c.getContext('2d');
  const glow = (x, y, rx, ry) => { const gr = g.createRadialGradient(x, y, 0, x, y, rx * 2.2); gr.addColorStop(0, 'rgba(255,255,240,0.55)'); gr.addColorStop(1, 'rgba(255,255,240,0)'); g.fillStyle = gr; g.fillRect(x - rx * 2.4, y - ry * 3, rx * 4.8, ry * 6); g.fillStyle = '#fffef4'; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 6.283); g.fill(); };
  glow(84, 44, 15, 8); glow(172, 44, 15, 8);
  g.fillStyle = 'rgba(0,0,0,1)'; for (const x of [84, 172]) { g.beginPath(); g.ellipse(x, 45, 4, 6, 0, 0, 6.283); g.fill(); }
  // the grin: a wide crescent full of teeth
  g.save(); g.beginPath(); g.moveTo(24, 92); g.quadraticCurveTo(128, 178, 232, 92); g.quadraticCurveTo(128, 136, 24, 92); g.closePath(); g.clip();
  const gr = g.createLinearGradient(0, 92, 0, 150); gr.addColorStop(0, '#fffef6'); gr.addColorStop(1, '#d8d6c8'); g.fillStyle = gr; g.fillRect(0, 80, 256, 80);
  g.fillStyle = '#000'; for (let k = 0; k <= 22; k++) { const x = 26 + k * 9.4; g.fillRect(x, 80, 1.6, 80); }
  g.fillRect(0, 117 + 0, 256, 2.2); g.restore();
  g.shadowColor = 'rgba(255,255,230,0.8)'; g.shadowBlur = 14; g.strokeStyle = 'rgba(255,255,240,0.35)'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(24, 92); g.quadraticCurveTo(128, 178, 232, 92); g.stroke();
  const t = tex(c); return t;
}
function smilerRate() { return online() || state !== 'play' ? 0 : L.smilers ?? (LV === 1 || LV === 2 ? 0.22 : 0); }
function clearSmilers() { for (const sm of SMILE.list) scene.remove(sm.mesh); SMILE.list.length = 0; SMILE.t = 6 + Math.random() * 6; }
function spawnSmiler() {
  if (!SMILE.tex) { SMILE.tex = smileTexture(); SMILE.geo = new THREE.PlaneGeometry(1.45, 0.9); }
  const cs = L.cs;
  for (let tries = 0; tries < 14; tries++) {
    const a = player.yaw + (Math.random() - 0.5) * 2.6, d = 8 + Math.random() * 10;
    const ci = Math.floor((player.x - Math.sin(a) * d) / cs), cj = Math.floor((player.z - Math.cos(a) * d) / cs);
    const x = (ci + 0.25 + Math.random() * 0.5) * cs, z = (cj + 0.25 + Math.random() * 0.5) * cs;
    if (pillar(ci, cj) || pitCell(ci, cj) || poolCell(ci, cj) || abyss(ci, cj) || nearExit(ci, cj)) continue;
    if (nearestLight(x, z) < 6.5 || !los(player.x, player.z, x, z)) continue;
    if (SMILE.list.some((o) => Math.hypot(o.x - x, o.z - z) < 4)) continue;
    const mat = new THREE.MeshBasicMaterial({ map: SMILE.tex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false, color: new THREE.Color(1.6, 1.6, 1.5) });
    const mesh = new THREE.Mesh(SMILE.geo, mat); mesh.renderOrder = 6; mesh.userData.noShadow = true;
    const y = 1.45 + Math.random() * 0.55; mesh.position.set(x, y, z); scene.add(mesh);
    SMILE.list.push({ mesh, x, z, y, state: 'lurk', anger: 0, t: 0, unseen: 0, path: null, repath: 0, phase: Math.random() * 6 });
    if (AC) { const ang = Math.atan2(x - player.x, z - player.z) - player.yaw; tone(1900 + Math.random() * 400, 0.5, 'sine', 0.012, 2600, -Math.sin(ang)); setTimeout(() => sfxWhisper(), 200); }
    return true;
  }
  return false;
}
function toggleNightshot() {
  if (L.lightsOut) { sfxClick(); toast('NightShot won\'t work down here', 1.6); return; }
  if (!nightshot && player.battery <= 0) { sfxClick(); toast('No battery for NightShot'); return; }
  nightshot = !nightshot; if (AC) { tone(nightshot ? 2900 : 1600, 0.08, 'square', 0.03); burstNoise(0.3, 5200, 0.05, 'highpass', 1); }
  toast(nightshot ? 'NightShot on (N)' : 'NightShot off', 1.4);
}
function sfxSmilerRush(pan) { // a wet click, a rising giggle-screech and a low drop under it
  if (rec('giggle', { vol: 0.85, rate: 0.82, pan, vary: 0.1 })) { rec('scream', { vol: 0.35, rate: 1.25, pan, at: 0.35 }); tone(120, 1.1, 'sine', 0.18, 45); return; }
  burstNoise(0.06, 2600, 0.25, 'bandpass', 6, pan); tone(700, 0.9, 'sawtooth', 0.09, 2400, pan); setTimeout(() => tone(1150, 0.7, 'square', 0.05, 2900, pan), 120);
  tone(120, 1.1, 'sine', 0.22, 45); burstNoise(1.0, 3400, 0.16, 'bandpass', 3, pan);
}
const _sf = new THREE.Vector3();
function updateSmilers(dt, t) {
  const rate = smilerRate();
  if (!rate) { if (SMILE.list.length) clearSmilers(); return; }
  const p = player, dark = nearestLight(p.x, p.z) > 6, max = L.lightsOut ? 3 : 1;
  SMILE.t -= dt * rate * (dark ? 1 : 0.15);
  if (SMILE.t <= 0) { SMILE.t = (L.lightsOut ? 9 : 30) + Math.random() * (L.lightsOut ? 10 : 35); if (SMILE.list.length < max && dark) spawnSmiler(); }
  camera.getWorldDirection(_sf);
  for (const sm of SMILE.list) {
    const dx = sm.x - p.x, dz = sm.z - p.z, dist = Math.hypot(dx, dz), seen = los(p.x, p.z, sm.x, sm.z);
    const toward = (dx * _sf.x + (sm.y - camera.position.y) * _sf.y + dz * _sf.z) / Math.max(0.01, Math.hypot(dx, sm.y - camera.position.y, dz));
    const lit = p.light && seen && toward > 0.93 && dist < 20, looking = seen && toward > 0.95;
    sm.t += dt; const m = sm.mesh.material;
    if (sm.state === 'lurk') {
      m.opacity = Math.min(1, m.opacity + dt * 0.8);
      sm.anger = clamp(sm.anger + (lit ? dt * 1.5 : looking ? dt * 0.25 : -dt * 0.3), 0, 2);
      if (looking && !DEV.on) p.mind = Math.max(0, p.mind - dt * 1.4);
      sm.unseen = looking ? 0 : sm.unseen + dt;
      if (sm.anger >= 1 || dist < 3.2) { meet('smiler'); sm.state = 'rush'; sm.t = 0; sfxSmilerRush(clamp(-Math.sin(Math.atan2(dx, dz) - p.yaw), -1, 1)); camShake = Math.max(camShake, 0.35); }
      else if ((sm.unseen > 14 && dist > 9) || nearestLight(sm.x, sm.z) < 4 || dist > 34) sm.state = 'fade';
      sm.mesh.position.y = sm.y + Math.sin(t * 0.7 + sm.phase) * 0.03;
    } else if (sm.state === 'rush') {
      // straight at you while it can see you, otherwise along the rooms
      let tx = p.x, tz = p.z;
      if (!seen) {
        if ((sm.repath -= dt) <= 0 || !sm.path) { sm.repath = 0.5; const [si, sj] = cellOf(sm.x, sm.z), [ti, tj] = cellOf(p.x, p.z); sm.path = bfs(si, sj, ti, tj, 14) || []; }
        if (sm.path && sm.path.length) { const [ni, nj] = sm.path[0]; tx = (ni + 0.5) * L.cs; tz = (nj + 0.5) * L.cs; }
      }
      const ex = tx - sm.x, ez = tz - sm.z, el = Math.hypot(ex, ez) || 1, sp = 7.6 * Math.min(1, 0.4 + sm.t * 1.5);
      sm.x += ex / el * sp * dt; sm.z += ez / el * sp * dt;
      sm.mesh.position.set(sm.x, lerp(sm.mesh.position.y, camera.position.y, dt * 3), sm.z);
      m.opacity = 0.75 + Math.random() * 0.25; sm.mesh.scale.setScalar(1 + sm.t * 0.35);
      if (dist < 0.85) { // it reaches you
        sfxJumpscare(); camShake = Math.max(camShake, 1.1); SMILE.hit = 0.5; sm.state = 'gone';
        if (!DEV.on) { p.mind = Math.max(0, p.mind - (L.lightsOut ? 48 : 40)); if (p.mind <= 0) die('smiler'); else toast('IT SMILED AT YOU', 2.4); }
      } else if (sm.t > 5.5) sm.state = 'fade';
    } else if (sm.state === 'fade') { m.opacity -= dt * 1.2; if (m.opacity <= 0) sm.state = 'gone'; }
    sm.mesh.quaternion.copy(camera.quaternion);
  }
  for (const sm of SMILE.list) if (sm.state === 'gone') scene.remove(sm.mesh);
  SMILE.list = SMILE.list.filter((sm) => sm.state !== 'gone');
  SMILE.hit = Math.max(0, (SMILE.hit || 0) - dt);
}
function sfxWhisper() { if (rec('whisper', { vol: 0.28, pan: Math.random() * 2 - 1, rate: 0.9, vary: 0.12 })) return; burstNoise(0.9, 2400 + Math.random() * 1500, 0.04, 'bandpass', 8, Math.random() * 2 - 1); }
let heartT = 0, distantT = 8, whisperT = 5;
function updateAudio(dt) {
  if (!AC) return;
  const t = AC.currentTime;
  const nl = nearestLight(player.x, player.z), near = clamp(1 - nl / 9, 0, 1);
  humNodes.hg.gain.setTargetAtTime(state === 'play' || state === 'menu' ? L.hum * (0.03 + near * 0.05) : 0, t, 0.2);
  humNodes.rg.gain.setTargetAtTime(state === 'play' ? (LV === 3 ? 0.06 : LV === 2 ? 0.08 : 0.04) : 0.02, t, 0.3);
  humNodes.rf.frequency.setTargetAtTime(LV === 3 ? 900 : LV === 2 ? 180 : 380, t, 0.5);
  if (humNodes.amb) humNodes.amb.gain.setTargetAtTime(state === 'play' ? L.hum * 0.12 : 0, t, 0.4);
  const c = creature, cd = c.active ? Math.hypot(c.x - player.x, c.z - player.z) : 99;
  droneNodes.dg.gain.setTargetAtTime(state === 'play' ? clamp(1 - cd / 30, 0, 1) * 0.12 + (c.state === 'chase' ? 0.05 : 0) : 0, t, 0.3);
  droneNodes.pan.pan.setTargetAtTime(c.active ? clamp(-Math.sin(Math.atan2(c.z - player.z, c.x - player.x) + player.yaw + Math.PI / 2), -1, 1) * 0.8 : 0, t, 0.2);
  if (!exitObj) exitTone.eg.gain.setTargetAtTime(0,t,.18);
  if (exitTone.sea) { const sea = exitObj && exitObj.userData.sea, ed = sea ? Math.hypot(exitObj.position.x - player.x, exitObj.position.z - player.z) : 99, k = sea && state === 'play' ? 0.012 + Math.pow(clamp(1 - ed / 60, 0, 1), 1.6) * 0.16 : 0;
    exitTone.sea.sg.gain.setTargetAtTime(k, t, 0.4); if (sea) exitTone.sea.sp.pan.setTargetAtTime(clamp(-Math.sin(Math.atan2(exitObj.position.z - player.z, exitObj.position.x - player.x) + player.yaw + Math.PI / 2), -1, 1) * 0.85, t, 0.2); }
  if (exitObj) { const ed = Math.hypot(exitObj.position.x - player.x, exitObj.position.z - player.z); exitTone.eg.gain.setTargetAtTime(state === 'play' ? clamp(1 - ed / 40, 0, 1) * 0.02 : 0, t, 0.5); exitTone.ep.pan.setTargetAtTime(clamp(-Math.sin(Math.atan2(exitObj.position.z - player.z, exitObj.position.x - player.x) + player.yaw + Math.PI / 2), -1, 1), t, 0.3); }
  if (camNodes) { const on = save.camcorder ? 1 : 0; camNodes.cam.gain.setTargetAtTime(on * 0.95, t, 0.08); camNodes.dry.gain.setTargetAtTime(1 - on, t, 0.08); camNodes.hiss.gain.setTargetAtTime(on * 0.011 * save.volume, t, 0.2); }
  if (sirenNode) sirenNode.gain.setTargetAtTime(state === 'play' && L.run ? RUNL.sirenLevel() : 0, t, 0.3);
  if (humNodes && LID === 5) humNodes.hg.gain.setTargetAtTime(blackout.t > 0 ? 0 : L.hum * (0.03 + near * 0.05), t, 0.05);
  if (state !== 'play') return;
  // Level Fun: a music box somewhere in the rooms, a little out of tune
  if (LID === 6 && (musicT -= dt) <= 0) {
    const TUNE = [0, 4, 7, 12, 11, 7, 9, 7, 4, 5, 4, 2, 0, null, null, 7, 9, 11, 12, 7, 4, 2, 4, 0, null, null, null, null];
    const n = TUNE[musicI++ % TUNE.length]; musicT = 0.34;
    if (n != null) { const f = 523.25 * Math.pow(2, n / 12) * (1 + Math.sin(levelTime * 0.37) * 0.012), pan = Math.sin(levelTime * 0.05) * 0.7; tone(f, 1.2, 'triangle', 0.02, f * 0.995, pan); tone(f * 2.01, 0.5, 'sine', 0.006, f * 2, pan); }
  }
  // a failing fluorescent tube nearby sometimes crackles and buzzes
  if (L.hum && near > 0.35 && Math.random() < dt * 0.12 * near) { const pn = (Math.random() - 0.5) * 0.6; for (let k = 0; k < 3 + Math.floor(Math.random() * 4); k++) setTimeout(() => { tone(120, 0.06, 'sawtooth', 0.025 * near, 118, pn); burstNoise(0.03, 4200, 0.04 * near, 'bandpass', 3, pn); }, k * (40 + Math.random() * 70)); }
  if(player.stamina<62 && t>(player.breatheAt||0)){
    const wind=1-player.stamina/100;
    burstNoise(.83,660,.028*wind,'bandpass',.62,.06);
    player.breatheAt=t+1.18+(1-wind)*1.45;
  }
  // heartbeat when frightened
  const fear = Math.max(clamp(1 - cd / 18, 0, 1), clamp((40 - player.mind) / 40, 0, 1));
  heartT -= dt;
  if (fear > 0.2 && heartT <= 0) { heartT = lerp(1.0, 0.42, fear); tone(52, 0.12, 'sine', 0.35 * fear, 40); setTimeout(() => tone(48, 0.1, 'sine', 0.25 * fear, 38), 160); }
  distantT -= dt; if (distantT <= 0) { distantT = 9 + Math.random() * 16; sfxDistant(); }
  whisperT -= dt; if (player.mind < 45 && whisperT <= 0) { whisperT = 2 + Math.random() * 5; sfxWhisper(); }
}


/* ================= Level 94: sky, sun, far hills, the floating castle ================= */
let motionTick = true;
const OUT = { group: null, castle: null, fog: new THREE.Color(0xcfe6ff), night: 0, told: false, tick: 0, clouds: [],
  dayTop: new THREE.Color(0x4f9dff), dayBot: new THREE.Color(0xd2ebff), nightTop: new THREE.Color(0x070b26), nightBot: new THREE.Color(0x2a2452) };
function buildOutdoors() {
  const g = new THREE.Group(); g.visible = false; scene.add(g); OUT.group = g;
  const skyMat = new THREE.ShaderMaterial({ uniforms: { top: { value: OUT.dayTop.clone() }, bot: { value: OUT.dayBot.clone() } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 top, bot; varying vec3 vP; void main(){ float k = smoothstep(-0.02, 0.5, vP.y); gl_FragColor = vec4(mix(bot, top, k), 1.0); }',
    side: THREE.BackSide, depthWrite: false, fog: false });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(285, 32, 16), skyMat)  /* inside the camera's 320 m far plane, or the middle of the sky gets clipped away */; sky.renderOrder = -10; sky.userData.noShadow = true; g.add(sky); OUT.skyMat = skyMat;
  // puffy clouds and a soft sun
  const puff = cnv(256, 128), pg = puff.getContext('2d');
  for (let k = 0; k < 9; k++) { const x = 40 + k * 22 + Math.random() * 10, y = 70 + Math.sin(k) * 14, r = 26 + Math.random() * 20; const gr = pg.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.7, 'rgba(255,255,255,.95)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); pg.fillStyle = gr; pg.beginPath(); pg.arc(x, y, r, 0, 7); pg.fill(); }
  const puffT = new THREE.CanvasTexture(puff); puffT.colorSpace = THREE.SRGBColorSpace;
  for (let k = 0; k < 20; k++) {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffT, fog: false, depthWrite: false, transparent: true, toneMapped: false }));
    const a = (k / 20) * Math.PI * 2 + Math.random() * 0.3, d = 150 + Math.random() * 95, sc = 36 + Math.random() * 40;
    m.scale.set(sc, sc / 2, 1); m.position.set(Math.cos(a) * d, 50 + Math.random() * 45, Math.sin(a) * d); g.add(m); OUT.clouds.push(m);
  }
  const sunC = cnv(128, 128), sg = sunC.getContext('2d'), gr = sg.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,252,230,1)'); gr.addColorStop(0.3, 'rgba(255,240,190,.95)'); gr.addColorStop(1, 'rgba(255,220,150,0)'); sg.fillStyle = gr; sg.fillRect(0, 0, 128, 128);
  const sunT = new THREE.CanvasTexture(sunC); sunT.colorSpace = THREE.SRGBColorSpace;
  OUT.sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunT, fog: false, depthWrite: false, transparent: true, toneMapped: false }));
  OUT.sunSprite.scale.set(55, 55, 1); OUT.sunSprite.position.set(-135, 150, -160); g.add(OUT.sunSprite);
  OUT.sun = new THREE.DirectionalLight(0xfff0d2, 2.3); OUT.sun.position.set(-60, 90, -70); g.add(OUT.sun, OUT.sun.target);
  // rolling hills all the way round, always on the horizon
  const hillM = new THREE.MeshLambertMaterial({ color: 0x6aae4e });
  for (let k = 0; k < 22; k++) {
    const a = (k / 22) * Math.PI * 2 + Math.random() * 0.2, d = 150 + Math.random() * 55, h = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), hillM);
    h.scale.set(32 + Math.random() * 26, 11 + Math.random() * 15, 32 + Math.random() * 26); h.position.set(Math.cos(a) * d, -1, Math.sin(a) * d); g.add(h);
  }
  // grass out to the horizon, under the rooms that are built
  const gt = TX.grass.clone(); gt.needsUpdate = true; gt.wrapS = gt.wrapT = THREE.RepeatWrapping; gt.repeat.set(160, 160);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(700, 48), new THREE.MeshLambertMaterial({ map: gt, polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 4 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; g.add(ground); OUT.groundTex = gt;
  // the castle, floating over the way out on a hill you can see through
  const c = new THREE.Group(); c.visible = false; scene.add(c); OUT.castle = c;
  const lam = (col) => new THREE.MeshLambertMaterial({ color: col, flatShading: true, fog: false });
  const rock = new THREE.Mesh(new THREE.ConeGeometry(11, 14, 9), lam(0x8a6a4a)); rock.rotation.x = Math.PI; rock.position.y = 27; c.add(rock);
  const lawn = new THREE.Mesh(new THREE.CylinderGeometry(11.4, 11, 1.4, 9), lam(0x6fbf55)); lawn.position.y = 34.6; c.add(lawn);
  const keep = new THREE.Mesh(new THREE.BoxGeometry(8, 7, 8), lam(0xf4c6d2)); keep.position.y = 38.8; c.add(keep);
  for (let k = 0; k < 16; k++) { const side = k >> 2, t = (k % 4) / 3 - 0.5, m = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.1, 1.1), lam(0xf4c6d2)); const along = t * 6.4; m.position.set(side < 2 ? along : (side === 2 ? -4 : 4), 42.8, side < 2 ? (side === 0 ? -4 : 4) : along); c.add(m); }
  const winM = lam(0x3a3050);
  for (const [x, z, ry] of [[0, 4.02, 0], [0, -4.02, 0], [4.02, 0, Math.PI / 2], [-4.02, 0, Math.PI / 2]]) for (const dx of [-2, 2]) { const w = new THREE.Mesh(new THREE.BoxGeometry(1, 1.6, 0.1), winM); w.position.set(x + (ry ? 0 : dx), 39.5, z + (ry ? dx : 0)); w.rotation.y = ry; c.add(w); }
  for (const [x, z] of [[-4.4, -4.4], [4.4, -4.4], [-4.4, 4.4], [4.4, 4.4]]) {
    const tw = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.7, 11, 10), lam(0xe6d6f8)); tw.position.set(x, 40.5, z); c.add(tw);
    const rf = new THREE.Mesh(new THREE.ConeGeometry(2.1, 4.2, 10), lam(0xe0525e)); rf.position.set(x, 48.1, z); c.add(rf);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2, 6), lam(0x444444)); pole.position.set(x, 51.1, z); c.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.8), new THREE.MeshLambertMaterial({ color: 0xffd23f, side: THREE.DoubleSide, fog: false })); flag.position.set(x + 0.7, 51.6, z); c.add(flag);
  }
  const main = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.5, 15, 12), lam(0xfff0c8)); main.position.y = 45; c.add(main);
  const mr = new THREE.Mesh(new THREE.ConeGeometry(3.1, 6.5, 12), lam(0x5a7bd8)); mr.position.y = 55.7; c.add(mr);
  const hill = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: 0xeaf6ff, transparent: true, opacity: 0.13, roughness: 0.08, depthWrite: false, fog: false, side: THREE.DoubleSide }));
  hill.scale.set(13, 21, 13); c.add(hill);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1.3, 27, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xffe9a0, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide, toneMapped: false }));
  beam.position.y = 13.5; c.add(beam);
  c.traverse((o) => { o.userData.noShadow = true; });
}
// the day runs out: after about a minute and a half the sky goes to dusk, then night, and the windows light up
function updateOutdoors(dt) {
  const n = OUT.night = smooth(clamp((levelTime - 150) / 30, 0, 1));
  OUT.group.position.set(player.x, 0, player.z);
  OUT.skyMat.uniforms.top.value.copy(OUT.dayTop).lerp(OUT.nightTop, n); OUT.skyMat.uniforms.bot.value.copy(OUT.dayBot).lerp(OUT.nightBot, n);
  OUT.fog.copy(OUT.dayBot).lerp(OUT.nightBot, n);
  if (!DEV.on) { hemi.intensity = lerp(0.9, 0.14, n); LAMP_U.bakeK.value = lerp(1, 0.16, n); }
  OUT.sun.intensity = lerp(2.3, 0.22, n); OUT.sun.color.setRGB(1, lerp(0.94, 0.82, n), lerp(0.82, 1.25, n));
  renderer.toneMappingExposure = lerp(1.0, 0.85, n);
  MAT.win.color.setRGB(lerp(0.6, 2.4, n), lerp(0.66, 1.8, n), lerp(0.78, 0.85, n));
  MAT.glow.color.setRGB(lerp(0.95, 2.8, n), lerp(0.92, 2.2, n), lerp(0.82, 1.1, n));
  for (const cl of OUT.clouds) cl.material.opacity = lerp(0.95, 0.18, n);
  OUT.sunSprite.material.opacity = 1 - n;
  if (n > 0.04 && !OUT.told) { OUT.told = true; toast('The sun is going down. The Animations come out at night.', 4); }
  if (OUT.castle) OUT.castle.visible = false; // the castle you can walk into replaces the old one
  if (LV === 4) MOTION.update(dt, n, state);
  // stop motion: the clay "boils" and things move 12 times a second
  OUT.tick += dt; motionTick = false;
  if (OUT.tick >= 1 / 12) { OUT.tick %= 1 / 12; motionTick = true; for (const m of [MAT.grass, MAT.clay, MAT.roof]) m.map.offset.set((Math.random() - 0.5) * 0.006, (Math.random() - 0.5) * 0.006); }
}
// big cartoon eyes and a grin, so the black figure reads as one of Level 94's Animations
function toonFace(m) {
  const f = new THREE.Group(), h = m.userData.height || 2.6, white = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }), black = new THREE.MeshBasicMaterial({ color: 0x000000 });
  for (const sx of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(h * 0.05, 16, 12), white); e.scale.set(1, 1.3, 0.6); e.position.set(sx * h * 0.055, h * 0.9, h * 0.07); f.add(e);
    const p = new THREE.Mesh(new THREE.SphereGeometry(h * 0.022, 12, 8), black); p.position.set(sx * h * 0.05, h * 0.895, h * 0.1); f.add(p);
  }
  const grin = new THREE.Mesh(new THREE.TorusGeometry(h * 0.06, h * 0.008, 6, 24, Math.PI), white); grin.rotation.z = Math.PI; grin.position.set(0, h * 0.82, h * 0.08); f.add(grin);
  f.visible = false; m.add(f); m.userData.face = f;
}


/* ================= Level 94: grass that moves ================= */
// About 40,000 real blades in a patch that follows you. They sway in the wind (slow swells, quick flutter and gusts),
// part around your legs as you walk through, and shrink into the painted ground in the distance.
// The blades repeat in 4 m tiles, so when the patch re-centres they stay exactly where they were.
const GRASS = { mesh: null, cx: 1e9, cz: 1e9, TILE: 4, PER: 330, HALF: 7, U: { gTime: { value: 0 }, gPlayer: { value: new THREE.Vector3() }, gCam: { value: new THREE.Vector3() }, gNight: { value: 0 } } };
function buildGrass() {
  const rows = 4, pos = [], idx = [];
  for (let r = 0; r <= rows; r++) { const t = r / rows, w = 0.032 * (1 - t * 0.92); pos.push(-w, t, 0, w, t, 0); }
  for (let r = 0; r < rows; r++) { const a = r * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
  const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, GRASS.U, MOTION.U);
    sh.vertexShader = 'uniform float gTime, gNight; uniform vec3 gPlayer, gCam; varying float vT; varying vec3 vGC;\n' + MOTION.GLSL + '\n' + sh.vertexShader
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
      .replace('#include <project_vertex>', `
        vec4 wb = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        vec4 wp = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
        float hh = hillH(wb.xz); wb.y += hh; wp.y += hh;                        // up and over the hills
        wp.y = wb.y + (wp.y - wb.y) * townBlade(wb.xz);                          // none on the streets
        float H = length(instanceMatrix[1].xyz), t = position.y, k = t * t;
        float h1 = fract(sin(dot(wb.xz, vec2(12.9898, 78.233))) * 43758.5453);
        // wind: a slow swell rolling across the field, a quicker flutter, and gusts
        float swell = sin(gTime * 0.9 - wb.x * 0.12 - wb.z * 0.07);
        float gust = smoothstep(0.3, 1.0, sin(gTime * 0.37 - wb.x * 0.045 + wb.z * 0.02));
        float flutter = sin(gTime * 4.3 + h1 * 6.283 + wb.x * 1.3) * 0.08;
        vec2 bend = vec2(0.85, 0.5) * (0.1 + 0.14 * swell + 0.32 * gust) + vec2(flutter, flutter * 0.6);
        // parted by your legs: pushed away from where you stand
        vec2 d = wb.xz - gPlayer.xz; float dl = length(d);
        bend += (d / max(dl, 0.001)) * (1.0 - smoothstep(0.15, 1.2, dl)) * 1.1;
        float bl = length(bend); if (bl > 1.25) bend *= 1.25 / bl;
        wp.xz += bend * k * H;
        wp.y -= dot(bend, bend) * k * H * 0.3;                  // bending keeps the blade's length
        float fade = 1.0 - smoothstep(20.0, 29.0, distance(wb.xz, gCam.xz));
        wp.y = wb.y + (wp.y - wb.y) * fade;                      // far blades sink into the painted grass
        vT = t;
        vGC = mix(vec3(0.16, 0.42, 0.09), vec3(0.38, 0.62, 0.14), h1);
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;`);
    sh.fragmentShader = 'varying float vT; varying vec3 vGC;\n' + sh.fragmentShader
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;') // both sides of a blade catch the sky light
      .replace('#include <color_fragment>', 'diffuseColor.rgb = vGC * (0.45 + 0.75 * vT) + vec3(0.06, 0.05, 0.0) * vT * vT;');
  };
  mat.customProgramCacheKey = () => 'grass-2';
  const max = (2 * GRASS.HALF + 1) ** 2 * GRASS.PER;
  const m = new THREE.InstancedMesh(geo, mat, max); m.frustumCulled = false; m.count = 0; m.visible = false; m.userData.noShadow = true;
  // one 4 m tile of blade spots, repeated
  GRASS.spots = Array.from({ length: GRASS.PER }, (_, k) => [ihash(k, 1, 301) * GRASS.TILE, ihash(k, 2, 302) * GRASS.TILE]);
  scene.add(m); GRASS.mesh = m;
}
// no grass inside houses, in their walls, or up a tree trunk
function grassBlocked(x, z) {
  const cs = L.cs, i = Math.floor(x / cs), j = Math.floor(z / cs), fx = x - i * cs, fz = z - j * cs;
  if (house(i, j)) return true;
  const m = 0.3;
  if ((fx < m && house(i - 1, j)) || (fx > cs - m && house(i + 1, j)) || (fz < m && house(i, j - 1)) || (fz > cs - m && house(i, j + 1))) return true;
  const pr = pillar(i, j); if (pr && Math.hypot(fx - cs / 2, fz - cs / 2) < 0.35) return true;
  if (i === exitCell.i && j === exitCell.j && Math.hypot(fx - cs / 2, fz - cs / 2) < 1.2) return true;
  return false;
}
function placeGrass(px, pz) {
  const T = GRASS.TILE, cx = Math.round(px / T) * T, cz = Math.round(pz / T) * T;
  GRASS.cx = cx; GRASS.cz = cz;
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), sc = new THREE.Vector3();
  let n = 0;
  for (let a = -GRASS.HALF; a <= GRASS.HALF; a++) for (let b = -GRASS.HALF; b <= GRASS.HALF; b++) {
    const ox = cx + a * T - T / 2, oz = cz + b * T - T / 2;
    for (let k = 0; k < GRASS.PER; k++) {
      const x = ox + GRASS.spots[k][0], z = oz + GRASS.spots[k][1];
      if (grassBlocked(x, z)) continue;
      const r1 = ihash(Math.floor(x * 97), Math.floor(z * 97), 303), lush = 0.6 + 0.6 * cnoise(x * 0.08, z * 0.08, 304);
      const h = (0.28 + r1 * 0.32) * lush;
      q.setFromAxisAngle(up, ihash(Math.floor(x * 53), Math.floor(z * 53), 305) * Math.PI);
      M.compose(v.set(x, 0, z), q, sc.set(1, h, 1)); GRASS.mesh.setMatrixAt(n++, M);
    }
  }
  GRASS.mesh.count = n; GRASS.mesh.instanceMatrix.needsUpdate = true;
}
function updateGrass(dt) {
  if (!GRASS.mesh) return;
  GRASS.U.gTime.value += dt; GRASS.U.gPlayer.value.set(player.x, 0, player.z); GRASS.U.gCam.value.copy(camera.position);
  if (Math.abs(player.x - GRASS.cx) > GRASS.TILE || Math.abs(player.z - GRASS.cz) > GRASS.TILE) placeGrass(player.x, player.z);
}

/* ================= game flow ================= */
let state = 'menu', levelTime = 0, transT = 0, deathReason = '', toastMsg = null, titleT = 0, startEl = 0;
let seatTheSitter = false;
const houndC = { mesh: null, x: 0, z: 0, active: false, state: 'idle', path: [], repath: 0, walkT: 0, footT: 0, lostT: 0, spawnT: 1e9, seen: false }; // Level 1's Hound
let creatureMesh = null, tallMesh = null, hoodMesh = null, sitterMesh = null, spiderMesh = null, partyMesh = null;
function toast(t, dur = 2.2) { toastMsg = { t, until: performance.now() + dur * 1000 }; }
function setupLevel(n, keepInventory = true, netSeed = 0, netExit = null, cp = null) {
  canReuse=false;water.reset(); wet.was = false;
  LID = n; L = LEVELS[n]; LV = L.base ?? n;
  if(!software&&save.quality>0){
    const next=LEVELS[nextOf(n)];
    const queue=next?[...new Set([next.wall,next.floor,next.ceil].flatMap(k=>[MAT[k]?.map,MAT[k]?.normalMap,MAT[k]?.aoMap]))].filter(Boolean):[];
    const defer=window.requestIdleCallback?.bind(window)||((fn)=>setTimeout(fn,120));
    function preload(){
      if(n!==LV||!queue.length||save.quality===0)return;
      renderer.initTexture(queue.shift());if(queue.length)defer(preload)
    }
    if(queue.length)defer(preload);
  }
  HOLE_W = L.outdoor ? 1.3 : 0.95; HOLE_H = L.outdoor ? 2.25 : 1.0; LAMP_U.bakeK.value = 1; motionTick = true;
  if (L.outdoor && !OUT.group) buildOutdoors();
  if (L.outdoor && !GRASS.mesh && !software) buildGrass();
  acoustics?.set(LV); seed = netSeed || Math.floor(Math.random() * 1e6) + 1;
  for (const c of chunks.values()) disposeChunk(c);
  chunks.clear(); JOBS.clear(); LSW.clear(); MAPMEMO.big.clear(); MAPMEMO.closet.clear(); Z0MEMO.clear(); POOLMEMO.zone.clear(); POOLMEMO.cell.clear(); POOLMEMO.steps.clear(); picked = new Set(cp?.picked || []); exitObj = null; edgeCache.clear(); blockCache.clear(); officeCache.clear();
  if (netExit) exitCell = { i: netExit[0], j: netExit[1] };
  else if (L.run) exitCell = { i: L.exitDist, j: 0 };
  else { const a = Math.random() * Math.PI * 2, d = L.exitDist + Math.floor(Math.random() * 5); exitCell = { i: Math.round(Math.cos(a) * d), j: Math.round(Math.sin(a) * d) }; }
  if (L.run) { RUNL.setup(seed, !!cp?.respawn); exitCell = RUNL.exitCell(); } else RUNL.stop();
  if (LV === 4) { const keepCp = !!cp?.respawn && MOTION.M.cp; MOTION.setup(exitCell); MOTION.M.cp = keepCp; } else { MOTION.hide(false); MOTION.stop(); }
  if (LV === 3 && !netExit) exitCell = { i: Math.round(exitCell.i / 4) * 4 + 1, j: Math.round(exitCell.j / 4) * 4 + 1 }; // Level 3: in open water, one cell off two walkways
  MAPMEMO.big.clear(); MAPMEMO.closet.clear(); // halls and closets depend on where the exit is
  POOLMEMO.zone.clear(); POOLMEMO.cell.clear(); POOLMEMO.steps.clear(); // so do Level 37's pools and steps
  if (LV !== 3 && !L.run) buildExitField(); else exitField = null;
  scene.fog = new THREE.FogExp2(darkFog(), L.fogD); scene.background = darkFog();
  hemi.color.set(L.hemi[0]); hemi.groundColor.set(L.hemi[1]); hemi.intensity = L.hemi[2] * 0.05; ambient.intensity = 0.01; ambient.color.set(L.light);
  for (const pl of lightPool) { pl.color.set(L.light); pl.distance = L.lightD * 0.6; }
  MAT.trim.color.set(L.trim);
  MAT.light.color.setRGB(LV===2?3.8:3.4,LV===2?1.63:3.32,LV===2 ? .69:2.9); // Level 2: hot orange lamps over rusted steel
  if (L.run) MAT.light.color.setRGB(3.0, 3.15, 3.4); else if (LID === 5) MAT.light.color.setRGB(3.6, 2.5, 1.35); else if (LID === 6) MAT.light.color.setRGB(3.5, 3.2, 3.25); else if (L.office) MAT.light.color.setRGB(3.2, 3.35, 3.5); // level 2's bulbs hang right over your head, so they glow less
  bloom.strength = LV===3 ? .1:LV===2 ? .2:.16; bloom.radius=.45; bloom.threshold=1.1;
  setGrade(grade, L.grade ?? LV); if (!software) setWear(LID, L, save.quality > 0);
  suitAmbient.set(L.hemi[0]).lerp(_sa.set(L.light), 0.5); if (myBody) setSuitAmbient(myBody, suitAmbient, SUIT_AMB[LV]); if (armVM) setSuitAmbient(armVM, suitAmbient, SUIT_AMB[LV]);
  renderer.toneMappingExposure = LV === 3 ? 0.72 : LV === 0 || L.outdoor ? 1.0 : 1.15; // the Poolrooms' white tile washed everything out
  Object.assign(player, { x: L.cs / 2, z: L.cs / 2, y: 0, vx: 0, vz: 0, yaw: Math.random() * 6.28, pitch: 0, stamina: 100, mind: keepInventory ? Math.max(player.mind, 70) : 100, light: false, dead: false });
  if (LV === 3) player.mind = Math.max(player.mind, 80);
  Object.assign(player,{jumping:false,jy:0,jumpCd:0,h:1.57,crouch:false,fall:null}); pitFade = 0;
  if(cp && !cp.retry) {
    for (const k of ['x','z','yaw','pitch','battery','mind','stamina']) if(Number.isFinite(cp[k]))player[k]=cp[k];
    player.y=floorAt(player.x,player.z);player.light=!!cp.light && player.battery>0;
  } else if(!online() && LV!==3) {
    // Wake up facing a way forward instead of the nearest wall.
    const choices=[[0,-1],[1,0],[0,1],[-1,0]].filter(([x,z])=>open(0,0,x,z));
    // Among routes to the exit, choose one with room for the first stride.
    function view([x,z]){
      let depth=1;
      while(depth<5 && !pillar(x*depth,z*depth) && open(x*depth,z*depth,x,z))depth++;
      const d=exitSteps(x,z);
      return depth+(d>=0 && d<exitSteps(0,0)?6:0);
    }
    choices.sort((a,b)=>view(b)-view(a));
    if(choices.length)player.yaw=Math.atan2(-choices[0][0],-choices[0][1])+.136;
  }
  if (L.run) { const sp = RUNL.spawn(); player.x = sp.x; player.z = sp.z; player.yaw = sp.yaw; player.pitch = 0; }
  if (LV === 4 && MOTION.M.cp) { const sp = MOTION.gateSpawn(); player.x = sp.x; player.z = sp.z; player.y = sp.y; player.yaw = sp.yaw; player.pitch = 0; } // caught in the castle: back at its gate // down the hall, away from what's coming (or just past the last fire door)
  FV.lastYaw=player.yaw;FV.lastPitch=player.pitch;FV.lag.set(0,0);player.roll=player.heel=0;
  if (hallMesh) hallMesh.visible=false;
  clearSmilers(); nightshot = false; irLight.intensity = 0;
  interactTarget=null;toastMsg=null; keys.clear();mouseDX=mouseDY=0;
  distantT=6+Math.random()*5; blackout.t = 0; blackout.next = 20 + Math.random() * 20; dirReset(); musicT = 3; musicI = 0;
  seatTheSitter = LV === 1 && !online();
  if (!tallMesh) tallMesh = monstrGeo ? buildMonstr('tall') : buildCreature();
  if (LV === 2 && !hoodMesh) hoodMesh = buildHooded();
  if (LV === 1 && !sitterMesh) { // Level 1's entity: the Skin-Stealer, sitting in the dark and listening (the cone-head is only a fallback if its model can't load)
    if (skinScene && skinClips) { sitterMesh = buildSkinStealer(skinScene, skinClips, { kind: 'sitter', pad: 0.1 }); sitterMesh.userData.maxH = 2.55; sitterMesh.visible = false; scene.add(sitterMesh); }
    else sitterMesh = buildCreature({ kind: 'sitter', legScale: 1.4, armScale: 1.2, thick: 1.22, head: 'cone', tilt: 0.6 }); }
  if (LV === 4 && !spiderMesh && spiderScene) { spiderMesh = buildSpider(spiderScene); scene.add(spiderMesh); }
  if (LID === 6 && !partyMesh && partyScene) { partyMesh = buildPartygoer(partyScene); scene.add(partyMesh); }
  if (LV === 1 && !houndC.mesh && houndScene) { houndC.mesh = buildHound(houndScene); scene.add(houndC.mesh); }
  for (const mm of [tallMesh, hoodMesh, sitterMesh, spiderMesh, partyMesh, houndC.mesh]) if (mm) mm.visible = false;
  Object.assign(houndC, { active: false, state: 'idle', path: [], spawnT: 70 + Math.random() * 40, lastSeen: null, nerve: 3.2, brave: 0, seen: false });
  creatureMesh = LID === 6 && partyMesh ? partyMesh : LV === 2 ? hoodMesh : LV === 1 ? sitterMesh : LV === 4 && spiderMesh ? spiderMesh : tallMesh;
  Object.assign(creature, { mesh: creatureMesh, active: false, state: 'idle', path: [], spawnT: online() ? 1e9 : L.spawn * (0.8 + Math.random() * 0.4), lastSeen: null });
  creatureMesh.visible = false;
  if (seatTheSitter) { // the first time you meet it on Level 1, it is sitting on the floor, eight rooms along the way out
    let i = 0, j = 0;
    for (let n = 0; n < 8; n++) { const d = exitSteps(i, j); let best = null; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (open(i, j, di, dj) && exitSteps(i + di, j + dj) === d - 1) { best = [i + di, j + dj]; break; } if (!best) break; [i, j] = best; }
    const c = creature; c.x = (i + 0.5) * L.cs; c.z = (j + 0.5) * L.cs; c.active = true; c.state = 'seated'; c.sit = 1; c.path = []; c.repath = 1;
    creatureMesh.rotation.y = Math.atan2(player.x - c.x, player.z - c.z); creatureMesh.visible = true;
  }
  if (!networkSession && !online()) save.reached = Math.max(save.reached || 0, ORDER.indexOf(n));
  levelTime = cp?.retry ? 0 : cp?.levelTime || 0; graceT = cp?.respawn ? 4 : 0; fadeLen = cp?.respawn ? 0.2 : 1; camShake = 0; DEATH = null;
  if (GRASS.mesh) { GRASS.mesh.visible = !!L.outdoor; GRASS.cx = GRASS.cz = 1e9; }
  if (OUT.group) { OUT.group.visible = OUT.castle.visible = !!L.outdoor; OUT.told = false; OUT.tick = 0; if (L.outdoor) { OUT.castle.position.set((exitCell.i + 0.5) * L.cs, 0, (exitCell.j + 0.5) * L.cs); updateOutdoors(0); } }
  if (tallMesh) { if (!tallMesh.userData.face) toonFace(tallMesh); tallMesh.userData.face.visible = !!L.outdoor; }
  PROPS.reset(); clearMoths();
  GI.begin(!software && ArcQuality.lighting && !L.outdoor && !L.lightsOut);
  if (!software) { const lid = LID; PROPS.need(lid, () => { if (LID !== lid) return; for (const c of chunks.values()) PROPS.dress(c); dressExit(); for (const it of itemList) if (it.type === 'switch') switchModel(it); }); }
  updateChunks(player.x, player.z, Infinity); // the level loads whole
  if (LV === 3) resetGiant(); else if (giant.group) giant.group.visible = false;
  titleT = cp?.respawn ? 0 : 4.5; HUDF.infoUntil = performance.now() + 8500; // the level line shows once the title card has gone
  if (!online()) {save.level = n;persist(true);}
}
function newGame() { save.notes = []; save.water = 1; save.batteries = 0; save.elapsed = 0; player.battery = 100; player.mind = 100; beginLevel(0, false); }
function continueGame() { player.mind=100;player.battery = 100; beginLevel(Math.max(0, save.level), true, save.checkpoint); }
function beginLevel(n, keep, cp=null) {
  if(cp?.level!==n || !cp?.seed || !Array.isArray(cp?.exit)) cp=null;
  ensureAudio(); setupLevel(n,keep,cp?.seed,cp?.exit,cp);
  document.body.classList.remove('titleScreen');
  state = 'play'; $('menu').hidden = true; $('pause').hidden = true;
  lock();
}
function nextLevel() {
  if (online()) return; // reaching the exit is reported by the host
  if (state !== 'play') return;
  state = 'transition'; transT = 0;
  burstNoise(1.6, 600, 0.4, 'bandpass', 0.4); tone(70, 1.6, 'sawtooth', 0.15, 30);
}
function openDevPad() {
  if (online()) { toast('Dev codes are off in online games'); return; }
  state = 'devpad'; DEV.code = ''; $('devPad').hidden = false; $('devMsg').textContent = 'Type the 4-digit code  -  Esc to close'; $('devMsg').className = 'dim'; drawDevPad();
}
// dev: P drops this level's monster a couple of rooms in front of you, facing you
function devSpawnMonster() {
  if (online()) { toast('Not in online games'); return; }
  if (LV === 3) {
    if (!giant.group) return;
    const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
    giant.head.set(player.x + fx * 30, -6, player.z + fz * 30); giant.vel.set(-fx * 5, 0, -fz * 5);
    giant.segs.forEach((sg, k) => sg.pos.set(giant.head.x + fx * k * SEG, -6, giant.head.z + fz * k * SEG));
    giant.mode = 'pass'; giant.t = 14; giant.target.set(player.x + fx * 6, -6, player.z + fz * 6);
    sfxClick(); toast('Called up the Bloop'); return;
  }
  const c = creature; if (!c.mesh) return;
  const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
  let spot = null;
  for (const d of [2.2, 1.6, 3, 1.2, 4]) { const [i, j] = cellOf(player.x + fx * L.cs * d, player.z + fz * L.cs * d); if (!poolCell(i, j)) { spot = [i, j]; break; } }
  if (!spot) spot = cellOf(player.x, player.z);
  c.x = (spot[0] + 0.5) * L.cs; c.z = (spot[1] + 0.5) * L.cs;
  Object.assign(c, { active: true, state: 'wander', path: [], repath: 0, sit: 0, lastSeen: null, lostT: 0, amp: 0, chaseK: 0 });
  c.mesh.visible = true; c.mesh.rotation.y = Math.atan2(player.x - c.x, player.z - c.z);
  sfxClick(); { const e = ENTITIES[entityOf('caught')]; toast('Spawned: ' + (e ? e.name : 'the monster')); }
}
function drawDevPad() { [...$('devDigits').children].forEach((el, k) => { el.textContent = DEV.code[k] ? '•' : ''; el.classList.toggle('on', k < DEV.code.length); }); }
function closeDevPad() { $('devPad').hidden = true; state = 'play'; DEV.code = ''; lock(); }
function submitDevCode() {
  if (state !== 'devpad') return;
  if (DEV.code === '2145') {
    DEV.on = !DEV.on; sfxClick();
    closeDevPad(); toast(DEV.on ? 'DEV MODE ON  -  fly and go through walls' : 'Dev mode off');
  } else {
    $('devMsg').textContent = 'WRONG CODE'; $('devMsg').className = 'bad'; $('devDigits').classList.add('shake');
    setTimeout(() => { $('devDigits').classList.remove('shake'); DEV.code = ''; drawDevPad(); if (state === 'devpad') { $('devMsg').textContent = 'Type the 4-digit code  -  Esc to close'; $('devMsg').className = 'dim'; } }, 650);
  }
}
let goToTitleRef = null;
let DEATH = null, duckT = 0, graceT = 0, fadeLen = 1;
const DIE_LEN = 0.8; // from being caught to standing back at the checkpoint
function scareHit() { sfxJumpscare(); tone(36, 0.9, 'sine', 0.5, 22); camShake = Math.max(camShake, 1.3); }
// the camera's last seconds: it stays on the thing for the whole scare (rocked back, shaking in your hands),
// and only then is it knocked out of your hands, landing on its side on the floor as the picture fades out
function deathCamera(dt) {
  const D = DEATH; if (!D || !D.drop) return;
  const u = transT, A = D.hold, eye = D.y, floorY = floorAt(D.x, D.z) + 0.16;
  let y = eye, pitch = D.pitch, roll = D.roll, yaw = D.yaw, back = 0;
  if (u < A) {
    const k = smooth(clamp(u / 0.3, 0, 1)), sh = (u < 0.35 ? 0.03 : 0.014) * (u > A - 0.35 && u < A - 0.2 ? 2.4 : 1);
    back = 0.12 * k; pitch = D.pitch + 0.09 * k + (Math.random() - 0.5) * sh; roll = D.roll + D.side * 0.06 * k + (Math.random() - 0.5) * sh; yaw = D.yaw + (Math.random() - 0.5) * sh;
  } else {
    const k = clamp((u - A) / 0.42, 0, 1), f = k * k; back = 0.12 + 0.3 * k; y = lerp(eye, floorY, f); pitch = lerp(D.pitch + 0.09, -0.05, f); roll = lerp(D.roll + D.side * 0.06, D.side * 1.42, f); yaw = D.yaw + D.side * 0.35 * f;
    if (!D.falling) { D.falling = true; sfxCameraFall(); }
    if (k >= 1 && !D.landed) { D.landed = true; camShake = Math.max(camShake, 0.5); rec('metal', { vol: 0.45, rate: 1.35, wet: false }); rec('click', { vol: 0.5, rate: 0.75, wet: false }); }
    if (D.landed) { const b = Math.max(0, 1 - (u - A - 0.42) / 0.25); y += Math.abs(Math.sin((u - A - 0.42) * 22)) * 0.05 * b; }
  }
  camera.position.set(D.x + Math.sin(D.yaw) * back, y, D.z + Math.cos(D.yaw) * back);
  camera.rotation.set(pitch, yaw, roll, 'YXZ');
}
// The thing that caught you plays its whole attack in front of the lens: it lunges in, holds you, shakes,
// screams in your face and gives one last jerk at the glass. Then (deathCamera) the camera falls and the picture goes.
const _jh = new THREE.Vector3(), _jt = new THREE.Vector3();
function scareAnim(dt) {
  const D = DEATH, m = DEATH && DEATH.m || creatureMesh; if (!D || !D.drop || deathReason !== 'caught' || !m || m.userData.spider) return;
  const u = transT, A = D.hold, f = D.f;
  const inK = smooth(clamp((u - 0.05) / 0.3, 0, 1)), jerk = clamp(1 - Math.abs(u - (A - 0.28)) / 0.12, 0, 1);
  const dist = lerp(1.2, m.userData.glb ? 0.62 : 0.5, inK) - 0.2 * jerk + Math.sin(u * 2.1) * 0.02;
  const shake = u > 0.32 ? (Math.random() - 0.5) * 0.018 + Math.sin(u * 47) * 0.006 : 0;
  poseMonster(m, { chase: 1, lunge: inK, attack: inK, scream: clamp((u - 0.3) / 0.15, 0, 1), jerk, t: D.t0 + u, phase: u * 3, lookPitch: 0.1 + jerk * 0.15 });
  m.updateMatrixWorld(true); (m.rig.face || m.rig.head).getWorldPosition(_jh);
  _jt.set(D.x + f.x * dist + f.z * shake, D.y + (m.userData.glb ? -0.06 : 0.04) + shake * 0.6 - jerk * 0.03, D.z + f.z * dist - f.x * shake);
  m.position.add(_jt.sub(_jh)); m.rotation.z = shake * 2.2; m.visible = true;
  if (jerk > 0.9 && !D.jerked) { D.jerked = true; if (!rec('jumpscare', { vol: 0.6, rate: 0.82, wet: false })) burstNoise(0.5, 200, 0.6, 'lowpass', 1); tone(40, 0.8, 'sine', 0.5, 22); camShake = Math.max(camShake, 1.1); flashT = Math.max(flashT, 0.18); }
  if (u > 0.3 && !D.voiced) { D.voiced = true; sfxScareVoice(m.rig && m.rig.mouth ? 'cone' : 'tall'); }
}
// Straight back to this level's start (or the last checkpoint), with no screens and no title card. Your mind,
// light and stamina are restored, the thing that caught you is reset, and nothing can catch you for four seconds.
function respawn() {
  player.mind = 100; player.battery = Math.max(player.battery, 60); player.stamina = 100;
  beginLevel(LID, true, { level: LID, seed, exit: [exitCell.i, exitCell.j], picked: [...picked], retry: true, respawn: true });
}
function die(reason) {
  if (online()) return; // the host decides who gets taken
  if (DEV.on) return; // dev mode: nothing can kill you
  if (state !== 'play') return;
  if (levelTime < graceT) return; // just respawned: a moment to get your bearings
  state = 'dying'; transT = 0; deathReason = reason;
  const cm = reason === 'caught' && catcher ? catcher : creatureMesh; catcher = null;
  // the scare is staged around whatever caught you; its model, pose and animation are left exactly as they are
  DEATH = { drop: (reason === 'caught' || reason === 'smiler') && !save.calm, x: camera.position.x, y: camera.position.y, z: camera.position.z,
    yaw: camera.rotation.y, pitch: camera.rotation.x, roll: camera.rotation.z, side: Math.random() < 0.5 ? -1 : 1, landed: false, dead: false, t0: levelTime, f: new THREE.Vector3(), m: cm };
  camera.getWorldDirection(DEATH.f); DEATH.f.y = 0; DEATH.f.normalize();
  // the whole scare plays before the camera goes: long for the things that grab you, short for a smiler's rush
  DEATH.hold = !DEATH.drop ? 0 : reason === 'smiler' ? 0.9 : cm && cm.userData.spider ? 1.6 : 1.9;
  DEATH.len = DEATH.drop ? DEATH.hold + 0.62 : DIE_LEN;
  DEATH.who = entityOf(reason); // then the tape holds on black with its name: longer the first time it gets you
  if (DEATH.who) { const first = !(save.met || []).includes(DEATH.who) || !(save.killedBy || []).includes(DEATH.who); meet(DEATH.who, true);
    if (!Array.isArray(save.killedBy)) save.killedBy = []; if (!save.killedBy.includes(DEATH.who)) save.killedBy.push(DEATH.who);
    DEATH.cardAt = DEATH.len; DEATH.len += first ? 2.8 : 1.5; metCard = null; }
  duckT = 0.075; // 75 ms of nothing before it hits
  if (reason === 'deep') { tone(38, 2.2, 'sine', 0.3, 24); burstNoise(2.4, 260, 0.5, 'lowpass', 0.8); } // going under: muffled, no scream
  if (reason === 'caught' && cm && cm.userData.spider) { // the giant rears up right over you
    setTimeout(scareHit, 75); sfxGiantStep(0, 0); camShake = 1.6; const m = cm, f = new THREE.Vector3(); camera.getWorldDirection(f); f.y = 0; f.normalize();
    m.position.set(camera.position.x + f.x * 9, floorAt(camera.position.x, camera.position.z), camera.position.z + f.z * 9); m.rotation.y = Math.atan2(-f.x, -f.z);
    poseSpider(m, { phase: levelTime * 2, amp: 0.6, t: levelTime, lunge: 1 }); m.userData.scareY = m.position.y; m.visible = true; }
  else if (reason === 'caught') { setTimeout(scareHit, 75); const m = cm; const f = new THREE.Vector3(); camera.getWorldDirection(f); m.position.set(camera.position.x + f.x * 0.7, camera.position.y - 2.3, camera.position.z + f.z * 0.7); m.rotation.y = Math.atan2(-f.x, -f.z);
    poseMonster(m, { chase: 1, lunge: 1, t: levelTime, lookPitch: 0.1 }); m.updateMatrixWorld(true); const hp = new THREE.Vector3(); m.rig.head.getWorldPosition(hp); m.position.add(new THREE.Vector3(camera.position.x + f.x * 0.42, camera.position.y - 0.16, camera.position.z + f.z * 0.42).sub(hp)); m.userData.scareY = m.position.y;
    m.visible = true; }
  else { burstNoise(2, 2000, 0.4, 'bandpass', 0.5); }
}
function showNote(n) { $('noteText').textContent = NOTES[n]; $('noteNum').textContent = `Note ${n + 1} of ${NOTES.length}`; $('note').hidden = false; state = 'note'; unlock(); }
function closeNote() { $('note').hidden = true; state = 'play'; lock(); }
function showJournal() {
  $('journalList').innerHTML = save.notes.length ? [...save.notes].sort((a, b) => a - b).map((n) => `<div class="jn"><b>Note ${n + 1}</b><p>${NOTES[n]}</p></div>`).join('') : '<p class="dim">No notes found yet. Look on the floors.</p>';
  const met = (Array.isArray(save.met) ? save.met : []).filter((k) => ENTITIES[k]), esc = (t) => t.replace(/[&<>"']/g, (ch) => '&#' + ch.charCodeAt(0) + ';');
  if (met.length) $('journalList').innerHTML += '<h3 class="jh">Entities</h3>' + met.map((k) => { const e = ENTITIES[k]; return `<div class="jn"><b>${esc(e.name)}</b> <span class="dim">${esc(e.tag)}</span><p>${esc(e.line)}</p></div>`; }).join('');
  $('journalInv').textContent = `Almond water: ${save.water}    Spare batteries: ${save.batteries}    Notes: ${save.notes.length}/${NOTES.length}    Entities: ${met.length}`;
  $('journal').hidden = false; state = 'journal'; unlock();
}
function ending() {
  state = 'ending';
  const total = save.elapsed;
  if (!save.best || total < save.best) save.best = total;
  save.level = -1; delete save.checkpoint; persist(false);
  transT = 0; unlock();
}
const fmt = (s) => { s = Math.floor(s); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? h + ':' : '') + String(m).padStart(2, '0') + ':' + String(x).padStart(2, '0'); };

/* ================= input ================= */

// popup fallback: if the browser will not lock the mouse (e.g. inside the toolbar popup), look by moving it;
// keep the cursor near the left/right edge to keep turning
let freeLook = false, freeMX = 0.5, freeMY = 0.5, freeLast = { x: 0, y: 0, ok: false };
document.addEventListener('pointerlockerror', () => { freeLook = true; });
addEventListener('mousemove', (e) => { freeMX = e.clientX / innerWidth; freeMY = e.clientY / innerHeight; });
addEventListener('mouseleave', () => { freeMX = 0.5; });
function syncMenuFooter() { const t = document.querySelector('#menu footer .tape span'); if (t) t.textContent = ['CLEAN', 'CINEMATIC', 'BODYCAM', 'VHS', 'VHS BODYCAM'][camMode()]; const v = document.querySelector('#menu .version'); if (v) v.textContent = 'V' + GAME_VER; }
const GAME_VER = '6.22';
function pauseSolo() {
  if(state!=='play' || online())return;
  persist(true); keys.clear();mouseDX=mouseDY=0;
  state='paused';$('pause').hidden=false;unlock();syncSettings();
  $('pause').querySelector('details').open=false;
  $('where').textContent=L.name+'  /  '+L.sub;
  $('pauseStats').innerHTML=[['On this level',fmt(levelTime)],['Total',fmt(save.elapsed)],['Notes',save.notes.length+' / '+NOTES.length],['Almond water',save.water],['Spare cells',save.batteries],['Camera',['Clean','Cinematic','Bodycam','VHS'][camMode()]]].map(([a,b])=>`<div><span>${a}</span><b>${b}</b></div>`).join('');
  $('resume').focus();
}
function lock() { freeMX=.5;keys.clear();mouseDX=mouseDY=0;if(window.__touchLook)return; try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => { freeLook = true; }); } catch { freeLook = true; } }
function unlock() { keys.clear();mouseDX=mouseDY=0; if (document.pointerLockElement) document.exitPointerLock(); }
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === canvas;
  if(!locked)pauseSolo(); else freeLook=false;
});
addEventListener('mousemove', (e) => { if (state==='play' && (locked || window.__touchLook || freeLook)) { mouseDX += e.movementX; mouseDY += e.movementY; } });
addEventListener('pointerdown', () => { if (state === 'dying' && DEATH && DEATH.cardAt !== undefined && transT > DEATH.cardAt + 0.4) transT = DEATH.len; }); // a tap or click skips the name card
canvas.addEventListener('click', () => { ensureAudio(); if (state === 'play' && !locked) lock(); });
addEventListener('keydown', (e) => {
  if (state === 'dying' && DEATH && DEATH.cardAt !== undefined && transT > DEATH.cardAt + 0.4 && !e.repeat) { transT = DEATH.len; return; } // skip the name card
  if(state==='menu'){
    if(e.code==='Escape' && !$('online').hidden)$('onlineClose').click();
    return;
  }
  if (state==='paused') {
    if (!e.repeat && ['Escape','KeyP'].includes(e.code)) $('resume').click();
    return;
  }
  if (['Tab','Space','ControlLeft','ArrowRight','ArrowLeft','ArrowUp','ArrowDown'].includes(e.code) && ['play','journal','note'].includes(state)) e.preventDefault();
  if (e.repeat) return;
  if(state==='play' && (e.code==='Escape'||(e.code==='KeyP'&&!DEV.on)) && !online()) {e.preventDefault();pauseSolo();return;}
  if(state==='play')keys.add(e.code);ensureAudio();
  if (state === 'note' && (e.code === 'KeyE' || e.code === 'Escape' || e.code === 'Space')) { closeNote(); return; }
  if (state === 'journal' && (e.code === 'Tab' || e.code === 'Escape')) { $('journal').hidden = true; state = 'play'; lock(); return; }
  if (state === 'devpad') {
    if (e.code === 'Escape' || e.code === 'KeyG') { closeDevPad(); return; }
    if (e.code === 'Backspace') { DEV.code = DEV.code.slice(0, -1); drawDevPad(); return; }
    const dg = /^(?:Digit|Numpad)(\d)$/.exec(e.code);
    if (dg && DEV.code.length < 4) { DEV.code += dg[1]; drawDevPad(); if (DEV.code.length === 4) setTimeout(submitDevCode, 200); }
    return;
  }
  if (state !== 'play') return;
  if (e.code === 'KeyE') interact();
  else if (e.code === 'KeyF' && L.lightsOut) { sfxClick(); toast('Nothing makes light down here', 1.6); }
  else if (e.code === 'KeyF') { FV.kick = 1; if (player.battery > 0) { player.light = !player.light; sfxClick(); } else { sfxClick(); toast('The flashlight is dead'); } }
  else if (e.code === 'KeyT') { save.third = !save.third; persist(); toast(save.third ? 'Third person (T)' : 'First person (T)'); }
  else if (e.code === 'KeyG') openDevPad();
  else if (e.code === 'KeyP' && DEV.on) devSpawnMonster();
  else if (e.code === 'KeyQ') { if (save.water > 0 && player.mind < 100) { save.water--; player.mind = Math.min(100, player.mind + 35); sfxDrink(); toast('Your thoughts settle'); } else if (!save.water) toast('No water left'); else toast('Your mind is clear'); }
  else if (e.code === 'KeyR') { if(player.battery>=99) toast('Battery is full'); else if (save.batteries > 0) { save.batteries--; player.battery = 100; sfxClick(); toast('Fresh batteries'); } else toast('No spare batteries'); }
  else if (e.code === 'Tab') showJournal();
  else if (e.code === 'KeyN') toggleNightshot();
  else if (e.code === 'KeyV') { save.camMode = (camMode() + 1) % 5; save.camcorder = save.camMode >= 3; toast(['CLEAN', 'CINEMATIC', 'BODYCAM', 'VHS', 'VHS BODYCAM'][save.camMode] + ' CAMERA'); HUDF.infoUntil = performance.now() + 3500; syncSettings(); persist(); if (AC) { tone(2350, 0.07, 'square', 0.03); setTimeout(() => tone(save.camcorder ? 3130 : 1760, 0.09, 'square', 0.03), 90); if (save.camcorder) burstNoise(0.5, 180, 0.06, 'lowpass', 2); } }
  if(e.code==='KeyQ' || e.code==='KeyR')persist();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur',()=>{ keys.clear(); pauseSolo(); });
document.addEventListener('visibilitychange',()=>{ if(document.hidden)pauseSolo(); });
addEventListener('pagehide',()=>{if(state==='play')persist(true);});

/* ================= HUD ================= */
const ACCENT = '#ffd04e';
for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
document.addEventListener('touchmove', (e) => { if (e.touches.length > 1 || !e.target.closest('dialog,.panel,.paper,.optbox')) e.preventDefault(); }, { passive: false });
const HUDF = { t: 0, vit: 0, sup: 0, info: 0, noise: 0, prompt: 0, ptext: '', snapM: 100, snapB: 100, light: null, sig: '', vitUntil: 0, supUntil: 0, infoUntil: 0, noiseUntil: 0 };
const SAFE = { l: 0, r: 0, t: 0, b: 0 };
function measureSafe() { const d = document.createElement('div'); d.style.cssText = 'position:fixed;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)'; document.body.appendChild(d); const c = getComputedStyle(d); SAFE.t = parseFloat(c.paddingTop) || 0; SAFE.r = parseFloat(c.paddingRight) || 0; SAFE.b = parseFloat(c.paddingBottom) || 0; SAFE.l = parseFloat(c.paddingLeft) || 0; d.remove(); }
addEventListener('resize', measureSafe); addEventListener('orientationchange', measureSafe); setTimeout(measureSafe, 0);
function drawHUD() {
  const g = hctx, W = innerWidth, H = innerHeight; g.clearRect(0, 0, W, H);
  if (state === 'menu') return;
  const now = performance.now();
  if(save.fps && state==='play'){
    if(now-(PERF.shown||0)>500){ PERF.shown=now; let sum=0,n=0,worst=0,us=0; const R=PERF.ring;
      for(let k=0;k<120;k++){const v=R[(PERF.n-1-k+2400)%240]; if(v>0&&v<1000){sum+=v;n++;if(v>worst)worst=v;} us+=PERF.upd[(PERF.n-1-k+2400)%240];}
      PERF.line1=n?`${Math.round(1000/(sum/n))} fps   ${(sum/n).toFixed(1)} ms   worst ${worst.toFixed(1)}`:'';
      PERF.line2=`update ${(us/120).toFixed(1)} ms · ${PERF.calls} draws · ${Math.round(PERF.tris/1000)}k tris · res ${Math.round(renderer.getPixelRatio()*100)/100}x · ${TIER.name}`; }
    const top=window.__touch?84:12; g.save(); g.font='600 12px "Courier New",monospace'; g.textAlign='right'; g.textBaseline='top';
    const w=Math.max(g.measureText(PERF.line1||'').width,g.measureText(PERF.line2||'').width)+20;
    g.fillStyle='rgba(8,7,5,.72)'; g.fillRect(W-w-12,top,w,40); g.fillStyle='#fff7e6'; g.fillText(PERF.line1||'',W-22,top+7); g.fillStyle='#fff7e6aa'; g.fillText(PERF.line2||'',W-22,top+22); g.restore();
  }
  g.font = '600 15px "Courier New", monospace'; g.textBaseline = 'middle';
  if (DEV.on) {
    g.textAlign = 'center'; g.fillStyle = 'rgba(120,255,160,0.9)'; g.fillText('DEV MODE  -  WASD + Space / C to fly  -  Shift fast  -  P spawn monster', W / 2, online() ? 48 : 26);
    const dx = (exitCell.i + 0.5) * L.cs - player.x, dz = (exitCell.j + 0.5) * L.cs - player.z, fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw), rx = Math.cos(player.yaw), rz = -Math.sin(player.yaw);
    const rel = Math.atan2(rx * dx + rz * dz, fx * dx + fz * dz);
    g.save(); g.translate(W / 2, 64); g.rotate(rel); g.beginPath(); g.moveTo(0, -15); g.lineTo(11, 11); g.lineTo(0, 5); g.lineTo(-11, 11); g.closePath(); g.fill(); g.restore();
    g.fillText(`EXIT  ${Math.round(Math.hypot(dx, dz))} m`, W / 2, 94); g.textAlign = 'left';
  }
  if (online()) { // who is left, and how close the nearest survivor is when you are hunting
    const ps = [...NET.players.values()], left = ps.filter((q) => !q.monster && !q.dead && !q.escaped).length;
    const out = ps.filter((q) => q.escaped).length, tot = ps.filter((q) => !q.monster).length;
    g.textAlign = 'center'; g.fillStyle = iAmMonster() ? 'rgba(255,120,110,0.9)' : 'rgba(230,222,196,0.85)';
    let line = iAmMonster() ? `${left} still running` : NET.spectate ? 'WATCHING' : 'FIND THE WAY OUT';
    if (iAmMonster()) {
      let nd = 1e9; for (const q of ps) if (!q.monster && !q.dead && !q.escaped) nd = Math.min(nd, Math.hypot(q.x - player.x, q.z - player.z));
      if (nd < 1e9) line += nd < 8 ? '  -  VERY CLOSE' : nd < 18 ? '  -  close' : '';
    } else line += `   (${out}/${tot} out)`;
    g.fillText(line, W / 2, 26); g.textAlign = 'left';
  }
  if (((save.camcorder && camMode() !== 4) || nightshot) && !window.__touch) { // camcorder viewfinder: REC and the tape counter, the battery, the date stamp
    const m = Math.max(22, Math.round(Math.min(W, H) * 0.045)), l = 44, jit = state === 'play' && Math.random() < 0.025 ? (Math.random() - 0.5) * 5 : 0;
    const F = (px) => `700 ${px}px "VT323", "Lucida Console", "Courier New", monospace`, sz = Math.round(clamp(H / 30, 17, 26));
    g.save(); g.translate(jit, 0); g.shadowColor = 'rgba(0,0,0,0.7)'; g.shadowOffsetX = 2; g.shadowOffsetY = 2;
    g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 3;
    for (const [x, y, sx, sy] of [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]]) { g.beginPath(); g.moveTo(x, y + sy * l); g.lineTo(x, y); g.lineTo(x + sx * l, y); g.stroke(); }
    // ● REC 0:03:47
    const ty = m + 16 + sz * 0.5; g.textBaseline = 'middle';
    g.fillStyle = Math.floor(now / 650) % 2 ? '#ff2a2a' : 'rgba(255,42,42,0.25)'; g.beginPath(); g.arc(m + 24, ty, sz * 0.32, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.font = F(sz); g.textAlign = 'left'; g.fillText('REC', m + 24 + sz * 0.6, ty);
    const e = Math.floor(save.elapsed), cnt = `${Math.floor(e / 3600)}:${String(Math.floor(e / 60) % 60).padStart(2, '0')}:${String(e % 60).padStart(2, '0')}`;
    g.fillText(cnt, m + 24 + sz * 3.0, ty);
    if (nightshot) { g.fillStyle = '#9dff9a'; g.textAlign = 'center'; g.fillText('NIGHTSHOT', W / 2, ty); g.textAlign = 'left'; g.fillStyle = '#fff'; }
    // the battery shows the flashlight's charge; it blinks when low
    const bat = clamp(player.battery ?? 100, 0, 100), bw = sz * 2.1, bh = sz * 0.95, bx = W - m - 22 - bw, by = ty - bh / 2, low = bat < 20;
    if (!low || Math.floor(now / 400) % 2) {
      g.strokeStyle = low ? '#ff4a3a' : '#fff'; g.lineWidth = 2.5; g.strokeRect(bx, by, bw, bh); g.fillStyle = g.strokeStyle; g.fillRect(bx + bw, by + bh * 0.3, 4, bh * 0.4);
      const bars = Math.ceil(bat / 25); for (let k = 0; k < bars; k++) g.fillRect(bx + 4 + k * (bw - 8) / 4, by + 4, (bw - 8) / 4 - 3, bh - 8);
    }
    g.textAlign = 'right'; g.fillStyle = '#fff'; g.fillText('SP', bx - 14, ty);
    // date and time stamp, bottom left; the level, bottom right
    const d = new Date(), hr = d.getHours(), mo = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'][d.getMonth()];
    g.textAlign = 'left'; g.font = F(Math.round(sz * 0.9));
    g.fillText(`${hr < 12 ? 'AM' : 'PM'} ${(hr % 12) || 12}:${String(d.getMinutes()).padStart(2, '0')}`, m + 20, H - m - 22 - sz * 1.1);
    g.fillText(`${mo}. ${String(d.getDate()).padStart(2, '0')} ${d.getFullYear()}`, m + 20, H - m - 22);
    g.textAlign = 'right'; g.fillText(String(L.name || '').toUpperCase(), W - m - 20, H - m - 22);
    g.restore(); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  }
  else if ((camMode() === 2 || camMode() === 4) && !window.__touch) { // body camera: a burnt-in UTC stamp and the unit number, nothing else
    const sz = Math.round(clamp(H / 34, 14, 22)), m = Math.max(16, Math.round(H * 0.03)), d = new Date();
    const pad = (v) => String(v).padStart(2, '0');
    g.save(); g.font = `700 ${sz}px "VT323", "Lucida Console", "Courier New", monospace`; g.textBaseline = 'top'; g.textAlign = 'right';
    g.shadowColor = 'rgba(0,0,0,0.8)'; g.shadowOffsetX = 1; g.shadowOffsetY = 1; g.fillStyle = 'rgba(255,255,255,0.9)';
    g.fillText(`${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}Z`, W - m, m);
    g.fillText(`BWC-0451  ${L.name}`, W - m, m + sz * 1.15);
    if (Math.floor(now / 1000) % 2) { g.fillStyle = '#ff3b30'; g.beginPath(); g.arc(W - m - sz * 0.4, m + sz * 2.75, sz * 0.28, 0, 7); g.fill(); }
    if (camMode() === 4) { // dubbed to tape: PLAY and the tape counter, top left, a little crooked
      const e = Math.floor(save.elapsed), jit = Math.random() < 0.03 ? (Math.random() - 0.5) * 4 : 0; g.textAlign = 'left'; g.fillStyle = 'rgba(255,255,255,0.92)'; g.font = `700 ${Math.round(sz * 1.25)}px "VT323", "Lucida Console", monospace`;
      g.fillText('PLAY \u25B6', m + jit, m); g.font = `700 ${sz}px "VT323", "Lucida Console", monospace`; g.fillText(`SP  ${Math.floor(e / 3600)}:${pad(Math.floor(e / 60) % 60)}:${pad(e % 60)}`, m + jit, m + sz * 1.45);
    }
    g.restore();
  }
  // ---- redesigned HUD: slim vitals bottom-left, items bottom-right, a prompt pill, a thin stamina line
  const UI = 'Bahnschrift, "DIN Alternate", "Roboto Condensed", "Arial Narrow", "Segoe UI", sans-serif';
  const pill = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  if (state === 'play') {
    g.fillStyle = interactTarget ? '#fff' : 'rgba(255,255,255,0.4)'; g.beginPath(); g.arc(W / 2, H / 2, interactTarget ? 3 : 1.8, 0, 7); g.fill();
    if (HUDF.prompt > 0.01 && HUDF.ptext) {
      const n = HUDF.ptext; g.save(); g.globalAlpha = HUDF.prompt;
      g.font = `600 15px ${UI}`; const tw = g.measureText(n).width + 50, px = W / 2 - tw / 2, py = H / 2 + 34;
      g.fillStyle = 'rgba(0,0,0,0.55)'; pill(px, py, tw, 30, 15); g.fill(); g.strokeStyle = 'rgba(255,255,255,0.18)'; g.stroke();
      g.fillStyle = ACCENT; pill(px + 6, py + 5, 20, 20, 4); g.fill(); g.fillStyle = '#17140a'; g.font = `700 13px ${UI}`; g.textAlign = 'center'; g.fillText(window.__touch?'USE':'E', px + 16, py + 15.5,19);
      g.fillStyle = '#fff'; g.font = `600 15px ${UI}`; g.textAlign = 'left'; g.fillText(n, px + 34, py + 15.5); g.restore();
    }
  }
  const touch=window.__touch,compact=touch||W<680;
  { // Show only what is needed. Vitals come up when they change, run low, or the torch is switched; supplies when a
    // count changes or one of them would help; the level line for a few seconds after arriving or changing camera.
    const F = HUDF, dtH = Math.min(0.1, (now - (F.t || now)) / 1000); F.t = now;
    if (Math.abs(player.mind - F.snapM) > 4 || Math.abs(player.battery - F.snapB) > 8 || player.light !== F.light) { F.vitUntil = now + 3500; F.snapM = player.mind; F.snapB = player.battery; F.light = player.light; }
    const sig = save.water + '|' + save.batteries + '|' + save.notes.length; if (sig !== F.sig) { if (F.sig) F.supUntil = now + 4000; F.sig = sig; }
    const nv = clamp((player.noiseShow || 0) / 28, 0, 1); if (nv > 0.2) F.noiseUntil = now + 2000;
    const play = state === 'play' && !iAmMonster(), low = player.mind < (save.minimal ? 30 : 70) || player.battery < (save.minimal ? 15 : 30);
    const want = { vit: play && (low || now < F.vitUntil || keys.has('Tab')), sup: play && !save.minimal && (now < F.supUntil || keys.has('Tab') || (player.mind < 50 && save.water > 0) || (player.battery < 20 && save.batteries > 0)),
      info: play && !save.minimal && titleT <= 0 && now < F.infoUntil, noise: play && LV === 1 && now < F.noiseUntil, prompt: state === 'play' && !!interactTarget };
    for (const k in want) F[k] += ((want[k] ? 1 : 0) - F[k]) * Math.min(1, dtH * 9);
    if (interactTarget) F.ptext = { switch: 'Flip the light switch', breaker: 'Throw the breaker', water: 'Pick up almond water', battery: 'Pick up batteries', note: 'Read note', soda: 'Drink the soda', ration: 'Eat the Royal Ration' }[interactTarget.type] || F.ptext;
  }
  if(!iAmMonster() && state==='play'){
    const vw=compact?Math.min(144,W*.38):192, left=(compact?16:34)+SAFE.l;
    const base=touch?58+SAFE.t:H-(save.camcorder?122:34)-SAFE.b;
    g.save();
    if(!touch && !save.camcorder && !save.minimal){
      const edge=g.createLinearGradient(0,H-115,0,H);
      edge.addColorStop(0,'#08060000');edge.addColorStop(1,'#070400ad');g.fillStyle=edge;g.fillRect(0,H-115,W,115);
    }
    g.shadowColor='#000';g.shadowBlur=5;g.shadowOffsetY=1;
    const blink=Math.floor(now/420)%2===0, mono=(sz)=>'700 '+sz+'px "Courier New",monospace';
    function vital(y,v,col,label,sub){ // a label, a reading, and a bar cut into ten cells
      const low=col===ACCENT;
      g.textAlign='left';g.font=mono(compact?10:12);g.fillStyle='#fff7e6cc';g.fillText(label,left,y-11);
      g.textAlign='right';g.fillStyle=low&&!blink?'#fff7e6':col;g.fillText(sub,left+vw,y-11);
      const n=10,gap=2,cw=(vw-gap*(n-1))/n,f=clamp(v/100,0,1)*n;
      for(let k=0;k<n;k++){g.fillStyle='#0008';g.fillRect(left+k*(cw+gap),y,cw,5);const a=clamp(f-k,0,1);if(a>0){g.fillStyle=col;g.globalAlpha=a<1?.55:1;g.fillRect(left+k*(cw+gap),y,cw*a,5);g.globalAlpha=1;}}
    }
    function torch(y){ // a battery with five cells and the torch's state beside it
      const v=player.battery,low=v<15,col=ACCENT,bw=compact?26:32,bh=compact?12:14,x=left,yy=y-bh+2;
      g.strokeStyle='#fff7e6cc';g.lineWidth=1.5;g.strokeRect(x+.5,yy+.5,bw,bh);g.fillStyle='#fff7e6cc';g.fillRect(x+bw+1,yy+bh*.3,3,bh*.4);
      const cells=Math.ceil(v/20);for(let k=0;k<5;k++){g.fillStyle=k<cells&&(!low||blink)?col:'#0008';g.fillRect(x+3+k*(bw-4)/5,yy+3,(bw-4)/5-1.5,bh-5);}
      g.textAlign='left';g.font=mono(compact?10:12);g.fillStyle='#fff7e6cc';g.fillText('TORCH',x+bw+10,y-1);
      const st=player.light?'ON':'OFF',sx=x+bw+10+g.measureText('TORCH ').width;
      g.fillStyle=player.light?col:'#fff7e680';g.fillText(st,sx,y-1);
      g.textAlign='right';g.fillStyle=low&&!blink?'#fff7e6':col;g.fillText(Math.round(v)+'%',left+vw,y-1);
      if(!touch){g.font=mono(compact?9:10);g.fillStyle='#fff7e680';g.textAlign='left';g.fillText('F',sx+g.measureText(st+'  ').width,y-1);}
    }
    if(HUDF.vit>0.01){ g.globalAlpha=HUDF.vit;
      vital(base,player.mind,player.mind<30?ACCENT:'#eee9d7','MIND',player.mind<30?'SLIPPING '+Math.round(player.mind)+'%':Math.round(player.mind)+'%');
      torch(base-34); g.globalAlpha=1;
    }
    if(HUDF.info>0.01&&camMode()<2){ g.globalAlpha=HUDF.info;
      g.textAlign='left';g.font=mono(11);g.fillStyle='#fff7e699';g.fillText((L.name+'  ·  '+L.sub).toUpperCase(),left,30+SAFE.t);
      g.fillStyle='#fff7e655';g.fillText(['CLEAN','CINEMATIC','BODYCAM','VHS','VHS BODYCAM'][camMode()]+' CAMERA'+(touch?'':'  ·  V'),left,46+SAFE.t); g.globalAlpha=1;
    }
    if(LV===1&&HUDF.noise>0.01){ g.globalAlpha=HUDF.noise;
      const nv=clamp((player.noiseShow||0)/28,0,1);
      vital(touch?base+29:base-62,nv*100,nv>.5?ACCENT:'#eee9d7','NOISE',nv>.5?'LOUD':nv>.2?'WALKING':'QUIET'); g.globalAlpha=1;
    }
    if(HUDF.sup>0.01 && (!save.camcorder||touch)){ g.globalAlpha=HUDF.sup;
      let x=W-(touch?70:compact?16:34)-SAFE.r, y=touch?24+SAFE.t:H-48-SAFE.b;
      const items=[[save.water,'Water','Q'],[save.batteries,'Cells','R'],[save.notes.length+'/'+NOTES.length,'Notes','TAB']];
      for(const [n,name,key] of items.reverse()){ // a small tile per supply: the count, what it is, and its key
        const width=compact?Math.min(50,(W-vw-(touch?92:40))/3):88, tx=x-width+6, ty=y-24, tw=width-12, th=compact?40:50;
        if(!compact){g.fillStyle='#0006';pill(tx,ty,tw,th,6);g.fill();g.strokeStyle=(n===0||n==='0')?'#ffffff14':'#ffda7540';g.lineWidth=1;g.stroke();}
        g.textAlign='center';g.fillStyle=(n===0||n==='0')?'#fff9ea70':'#fff9ea';g.font='600 '+(compact?14:20)+'px system-ui';
        g.fillText(String(n),x-width/2,y);
        g.font=mono(compact?10:11);const lab=name.toUpperCase(),kk=compact||touch?'':'  '+key,lw=g.measureText(lab+kk).width,lx=x-width/2-lw/2;
        g.textAlign='left';g.fillStyle='#ffdfa1cc';g.fillText(lab,lx,y+16);if(kk){g.fillStyle='#ffda75';g.fillText(kk,lx+g.measureText(lab).width,y+16);}
        x-=width;
      }
      g.globalAlpha=1;
    }
    g.restore();
  }
  if (player.stamina < 99) { const a = Math.min(1, (100 - player.stamina) / 20); g.fillStyle = `rgba(255,255,255,${0.12 * a})`; pill(W / 2 - 90, H - 22, 180, 3, 1.5); g.fill(); g.fillStyle = `rgba(255,255,255,${0.7 * a})`; pill(W / 2 - 90, H - 22, 180 * player.stamina / 100, 3, 1.5); g.fill(); }
  if (toastMsg && toastMsg.until > now) {
    const a = Math.min(1, (toastMsg.until - now) / 400); g.font = `600 16px ${UI}`; const tw = g.measureText(toastMsg.t).width + 36;
    g.fillStyle = `rgba(0,0,0,${0.5 * a})`; pill(W / 2 - tw / 2, H * 0.72 - 17, tw, 34, 17); g.fill();
    g.textAlign = 'center'; g.fillStyle = `rgba(255,255,255,${a})`; g.fillText(toastMsg.t, W / 2, H * 0.72,W-24); g.textAlign = 'left';
  }
  if(titleT>0 && !DEV.on && !online() && state==='play'){
    const cy=Math.max(window.__touch?111:75,H*.215);
    g.save();g.globalAlpha=clamp(Math.min(titleT,.01+(4.5-titleT)*1.4),0,1);
    const haze=g.createRadialGradient(0,0,10,0,0,250);haze.addColorStop(0,'#0806019e');haze.addColorStop(1,'#08060100');
    g.save();g.translate(W/2,cy);g.scale(1,.46);g.fillStyle=haze;g.fillRect(-250,-250,500,500);g.restore();
    g.shadowBlur=5;g.shadowColor='#100b04';g.shadowOffsetY=2;g.textAlign='center';
    g.font='bold 13px "Courier New",monospace';g.fillStyle='#ffda79';g.fillText(L.name.split('').join(' '),W/2,cy-33);
    g.font=Math.min(48,W*.11)+'px Tape,sans-serif';g.fillStyle='#fffbed';g.fillText(L.sub.toUpperCase(),W/2,cy+3);
    g.font='600 14px system-ui';g.fillText(L.hint||['Follow the red arrows.','Keep quiet. It hears you.','Find the ladder under a lit hatch.','Stay on the walkways.','Reach the castle before dark.'][LV],W/2,cy+39);
    g.restore();
  }
  if (metCard && state === 'play' && !online()) { // a caption the first time something hunts you
    if (titleT > 0) metCard.t0 = now; else if (!metCard.t0) metCard.t0 = now;
    const e = ENTITIES[metCard.id], u = (now - metCard.t0) / 1000;
    if (!e || u > 3.6) metCard = null;
    else if (titleT <= 0) {
      const cy = Math.max(window.__touch ? 111 : 75, H * .215);
      g.save(); g.globalAlpha = clamp(Math.min(u / 0.25, (3.6 - u) / 0.6), 0, 1); g.textAlign = 'center'; g.shadowBlur = 6; g.shadowColor = '#000'; g.shadowOffsetY = 2;
      g.font = 'bold 13px "Courier New",monospace'; g.fillStyle = '#ffda79'; g.fillText(e.tag.toUpperCase(), W / 2, cy - 28);
      g.font = Math.min(44, W * .1) + 'px Tape,sans-serif'; g.fillStyle = '#fffbed'; g.fillText(e.name.toUpperCase(), W / 2, cy + 4, W - 32);
      g.restore();
    }
  }
  if (state === 'dying' && DEATH && DEATH.who && DEATH.cardAt !== undefined && transT > DEATH.cardAt) { // held on black: what got you
    const e = ENTITIES[DEATH.who], u = transT - DEATH.cardAt, left = DEATH.len - transT, a = clamp(Math.min(u / 0.3, left / 0.35), 0, 1), cy = H * 0.45;
    g.save(); g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.globalAlpha = a; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold 13px "Courier New",monospace'; g.fillStyle = '#fff7e6aa'; g.fillText('CAUGHT BY'.split('').join(' '), W / 2, cy - 54);
    g.font = Math.min(64, W * .13) + 'px Tape,sans-serif'; g.fillStyle = '#fffbed'; g.fillText(e.name.toUpperCase(), W / 2, cy - 8, W - 32);
    g.font = 'bold 14px "Courier New",monospace'; g.fillStyle = '#ffda79'; g.fillText(e.tag.toUpperCase(), W / 2, cy + 36, W - 32);
    g.font = `500 15px ${UI}`; g.fillStyle = '#fff7e6cc'; g.fillText(e.line, W / 2, cy + 68, W - 40);
    if (u > 0.4) { g.font = 'bold 11px "Courier New",monospace'; g.fillStyle = '#fff7e655'; g.fillText(window.__touch ? 'TAP TO CONTINUE' : 'PRESS ANY KEY', W / 2, H - 40 - (SAFE.b || 0)); }
    g.restore();
  }
  if (!locked && !freeLook && !window.__touchLook && state==='play' && titleT<=0) {
    g.textAlign='center';g.fillStyle='#fff';g.font='600 14px system-ui';g.fillText('Click to look around',W/2,H*.26);g.textAlign='left';
  }

}

/* ================= main loop ================= */
let fps=0,framesCount=0,frameMark=0,lastTapeFrame=-1, last = performance.now(), hallT = 3, hallMesh = null;
const probeMix=new THREE.Color(),ambientAtPlayer=new THREE.Color(.24,.21,.18);
function sampleLightField(x,y,z){
  const u=x/L.cs-.5,v=z/L.cs-.5,i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j,h=clamp((y-.59)/1.27,0,1);
  let r=0,g=0,bl=0;
  for(let n=0;n<4;n++){
    const ix=i+(n&1),iz=j+(n>>1),cx=Math.floor(ix/N),cz=Math.floor(iz/N);
    const values=chunks.get(cx+','+cz)?.probes;
    if(!values)continue;
    const addr=((iz-cz*N)*N+ix-cx*N)*6,w=(n&1?a:1-a)*(n>1?b:1-b);
    r+=w*lerp(values[addr],values[addr+3],h);
    g+=w*lerp(values[addr+1],values[addr+4],h);
    bl+=w*lerp(values[addr+2],values[addr+5],h);
  }
  probeMix.setRGB(.045+r,.044+g,.052+bl);
  ambientAtPlayer.lerp(probeMix,.24);
  const scale=ArcQuality.lighting?clamp(.42+ambientAtPlayer.g,.42,1.18):1;
  if(!software){
    const hue=ArcQuality.lighting?probeMix.copy(suitAmbient).lerp(ambientAtPlayer,.42):suitAmbient;
    if(myBody)setSuitAmbient(myBody,hue,SUIT_AMB[LV]*scale);
    if(armVM)setSuitAmbient(armVM,hue,SUIT_AMB[LV]*scale);
  }
  renderer.roomAmbient=scale;
}
/* ================= horror director ================= */
// Paces the scares. Quiet builds tension and an event spends it; never two at once, never while something is chasing you,
// never in Calm mode, never in online games (the other player is the scare there). Each event is staged in the world,
// heard from where it happens, and goes away on its own.
const DIR = { next: 40, ev: null, mains: 1, skipped: false, count: 0, fig: null, last: '' };
function dirReset() { DIR.next = 30 + Math.random() * 25; DIR.ev = null; DIR.mains = 1; DIR.skipped = false; DIR.count = 0; if (DIR.fig) DIR.fig.visible = false; for (const l of lightList) l.dirOff = 0; }
// where a sound sits for the listener: pan by direction, quieter with distance, and muffled when walls are in the way
function spatial(x, z) {
  const dx = x - player.x, dz = z - player.z, d = Math.hypot(dx, dz), open = losFast(player.x, player.z, x, z);
  return { pan: clamp(-Math.sin(Math.atan2(dx, dz) - player.yaw), -1, 1) * 0.9, vol: 1 / (1 + d / 7), freq: open ? 0 : 520 + 2400 / (1 + d / 4), type: 'lowpass', d, open };
}
function recAt(g, x, z, o = {}) { const S = spatial(x, z); return rec(g, { ...o, vol: (o.vol ?? 0.5) * S.vol, pan: S.pan, freq: S.freq || o.freq || 0, type: 'lowpass' }); }
const facing = (x, z) => { const dx = x - player.x, dz = z - player.z, d = Math.hypot(dx, dz) || 1; return (-Math.sin(player.yaw) * dx - Math.cos(player.yaw) * dz) / d; };
function openSpot(x, z) { const q = collide(x, z, 0.35); return Math.hypot(q[0] - x, q[1] - z) < 0.01 && !pitCell(...cellOf(x, z)) && !closet(...cellOf(x, z)); }
function dirFigure() { // a plain dark shape of a person: no face, no detail, never one of the level's monsters
  if (DIR.fig) return DIR.fig;
  const m = new THREE.MeshBasicMaterial({ color: 0x040404 }), g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 1.05, 4, 10), m); body.position.y = 0.95; body.scale.set(1, 1, 0.62); g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), m); head.position.y = 1.78; g.add(head);
  for (const s of [-1, 1]) { const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.62, 3, 6), m); arm.position.set(s * 0.26, 1.15, 0); arm.rotation.z = s * 0.06; g.add(arm); }
  g.visible = false; scene.add(g); return (DIR.fig = g);
}
const DIR_EVENTS = {
  steps: { w: () => 1.2, start(e) { e.n = 6 + Math.floor(Math.random() * 5); e.k = 0; e.dist = 7.5; e.wait = 0.4; e.dx = Math.sin(player.yaw); e.dz = Math.cos(player.yaw); } , // they come from where your back was
    tick(e, dt) { // footsteps keep pace behind you, coming closer, and stop the moment you turn round
      if (e.flash != null) { e.flash += dt; if (e.flash > 0.16) { DIR.fig.visible = false; return true; } return false; }
      const bx = player.x + e.dx * e.dist, bz = player.z + e.dz * e.dist;
      if (facing(bx, bz) > 0.35) { // you turned round
        if (e.k >= 3 && Math.random() < 0.4 && openSpot(e.lx ?? bx, e.lz ?? bz)) { const f = dirFigure(), fx = e.lx ?? bx, fz = e.lz ?? bz; f.position.set(fx, floorAt(fx, fz), fz); f.rotation.y = Math.atan2(player.x - fx, player.z - fz); f.visible = true; e.flash = 0; rec('sting', { vol: 0.85, wet: false }); camShake = Math.max(camShake, 0.6); scareFlash(0.25); return false; }
        return true;
      }
      e.lx = bx; e.lz = bz;
      if ((e.wait -= dt) > 0) return false;
      e.wait = 0.52 + Math.random() * 0.08; e.dist = Math.max(3.2, e.dist - 0.45);
      recAt(REC[L.surface] ? L.surface : 'concrete', bx, bz, { vol: 0.75, rate: 0.9 + Math.random() * 0.08 });
      return ++e.k >= e.n;
    } },
  slam: { w: () => 1, start(e) { const a = Math.random() * 6.28, d = 14 + Math.random() * 12; e.x = player.x + Math.sin(a) * d; e.z = player.z + Math.cos(a) * d; e.t = 0;
      recAt('boom', e.x, e.z, { vol: 0.8, rate: 1.35 }); recAt('metal', e.x, e.z, { vol: 0.3, rate: 0.55 }); camShake = Math.max(camShake, 0.12); },
    tick(e, dt) { return (e.t += dt) > 1; } },
  cascade: { w: () => (L.dark || L.outdoor || LV === 3 || LID === 9 ? 0 : 1.4), start(e) { // the lights in front die one after another, towards you, then everything dims
      const ahead = lightList.filter((l) => !l.off && (l.x - player.x) ** 2 + (l.z - player.z) ** 2 < 900 && facing(l.x, l.z) > 0.15).sort((a, b) => ((b.x - player.x) ** 2 + (b.z - player.z) ** 2) - ((a.x - player.x) ** 2 + (a.z - player.z) ** 2));
      e.list = ahead.slice(0, 8); e.t = 0; e.hold = 4 + Math.random() * 3; if (!e.list.length) e.done = true; },
    tick(e, dt) {
      e.t += dt; const step = 0.42, all = e.list.length * step;
      e.list.forEach((l, k) => { if (e.t > k * step && !l.dirOff) { l.dirOff = 1; recAt('click', l.x, l.z, { vol: 0.5, rate: 0.6 + Math.random() * 0.2 }); } });
      if (e.t > all && !e.dimmed) { e.dimmed = true; sfxBlackout();
        const fx = player.x - Math.sin(player.yaw) * 2.6, fz = player.z - Math.cos(player.yaw) * 2.6;
        if (Math.random() < 0.4 && losFast(player.x, player.z, fx, fz) && openSpot(fx, fz)) { const f = dirFigure(); f.position.set(fx, floorAt(fx, fz), fz); f.rotation.y = Math.atan2(player.x - fx, player.z - fz); f.visible = true; e.figT = 0.22; setTimeout(() => rec('sting', { vol: 0.6, wet: false }), 40); } }
      if (e.figT > 0 && (e.figT -= dt) <= 0) DIR.fig.visible = false;
      DIR.mains = e.t < all ? 1 - 0.5 * (e.t / all) : e.t < all + e.hold ? 0.32 : e.t < all + e.hold + 1 ? (Math.sin(e.t * 47) > 0 ? 1 : 0.3) : 1;
      if (e.t > all + e.hold + 1 || e.done) { for (const l of e.list) l.dirOff = 0; DIR.mains = 1; return true; }
      return false;
    }, stop(e) { for (const l of e.list || []) l.dirOff = 0; DIR.mains = 1; } },
  figure: { w: () => (L.run || L.outdoor ? 0 : 0.9), start(e) { // someone standing at the end of a long sightline
      const fig = dirFigure(); e.t = 0; e.done = true;
      for (const off of [0, 0.22, -0.22, 0.4, -0.4]) for (let d = 24; d >= 12; d -= 2) {
        const a = player.yaw + off, x = player.x - Math.sin(a) * d, z = player.z - Math.cos(a) * d;
        if (losFast(player.x, player.z, x, z) && openSpot(x, z)) { fig.position.set(x, floorAt(x, z), z); fig.rotation.y = Math.atan2(player.x - x, player.z - z); fig.visible = true; e.done = false; e.look = 0; return; }
      } },
    tick(e, dt) { const f = DIR.fig; e.t += dt;
      const d = Math.hypot(f.position.x - player.x, f.position.z - player.z), look = facing(f.position.x, f.position.z);
      if (look > 0.985 && player.light) e.look += dt;
      if (e.rush != null) { // it comes for you, fast, and is gone a pace away
        e.rush += dt; const k = Math.min(1, e.rush / 0.32), sx = e.rx0 + (player.x - e.rx0) * k * 0.85, sz = e.rz0 + (player.z - e.rz0) * k * 0.85;
        f.position.set(sx, floorAt(sx, sz), sz); f.rotation.y = Math.atan2(player.x - sx, player.z - sz);
        if (k >= 1) { f.visible = false; scareFlash(0.35); return true; } return false;
      }
      if (!e.done && e.look > 0.3 && Math.random() < 0.45) { e.rush = 0; e.rx0 = f.position.x; e.rz0 = f.position.z; rec('sting', { vol: 0.75, wet: false }); burstNoise(0.35, 1800, 0.25, 'bandpass', 0.6); camShake = Math.max(camShake, 0.5); return false; }
      if (e.done || d < 9 || e.t > 4 || e.look > 0.3) { if (!e.done && look > 0.9 && Math.random() < 0.35) rec('whisper', { vol: 0.12, pan: (Math.random() - 0.5) * 1.6 }); f.visible = false; return true; }
      return false; }, stop() { if (DIR.fig) DIR.fig.visible = false; } },
  phone: { w: () => (L.office || LV === 0 ? 0.7 : 0.2), start(e) { const a = Math.random() * 6.28, d = 12 + Math.random() * 14; e.x = player.x + Math.sin(a) * d; e.z = player.z + Math.cos(a) * d; e.rings = 3 + Math.floor(Math.random() * 3); e.k = 0; e.wait = 0; },
    tick(e, dt) { // an old desk phone ringing somewhere; it stops halfway through a ring
      if ((e.wait -= dt) > 0) return false;
      if (e.k >= e.rings) return true;
      const S = spatial(e.x, e.z), last = e.k === e.rings - 1, len = last ? 0.7 : 1.6;
      phoneRing(len, 0.05 * S.vol, S.pan, S.freq); e.k++; e.wait = len + 2.4; return false;
    } },
  whisper: { w: () => (player.mind < 75 ? 0.8 : 0.15), start(e) { e.t = 0; rec('whisper', { vol: 0.22, pan: Math.random() < 0.5 ? -0.95 : 0.95, wet: false }); }, tick(e, dt) { return (e.t += dt) > 2; } },
  skip: { w: () => (DIR.skipped || L.run || L.outdoor || LV === 3 || online() ? 0 : 0.35), start(e) { // the tape skips, and you are somewhere you were not
      e.t = 0; e.done = true; const [ci, cj] = cellOf(player.x, player.z), here = exitSteps(ci, cj); if (here < 6) return;
      const cand = [];
      for (let di = -3; di <= 3; di++) for (let dj = -3; dj <= 3; dj++) { if (Math.abs(di) + Math.abs(dj) < 2) continue; const s = exitSteps(ci + di, cj + dj); if (s >= here - 1 && s <= here + 2 && !pillar(ci + di, cj + dj) && !pitCell(ci + di, cj + dj)) cand.push([ci + di, cj + dj]); }
      if (!cand.length) return;
      const [ti, tj] = cand[Math.floor(Math.random() * cand.length)], x = (ti + 0.5) * L.cs, z = (tj + 0.5) * L.cs;
      if (!openSpot(x, z)) return;
      e.to = [x, z]; e.done = false; DIR.skipped = true; },
    tick(e, dt) { e.t += dt;
      if (e.done) return true;
      if (e.t > 0.18 && e.to) { player.x = e.to[0]; player.z = e.to[1]; e.to = null; rec('click', { vol: 0.35, rate: 1.6, wet: false }); }
      return e.t > 0.5; } },
};
let flashT = 0;
function scareFlash(k) { flashT = Math.max(flashT, k); }
function phoneRing(len, vol, pan, freq) {
  if (!AC) return; const t = AC.currentTime, g = AC.createGain(), am = AC.createGain(), lfo = AC.createOscillator(), lp = AC.createBiquadFilter(), pn = AC.createStereoPanner();
  lp.type = 'lowpass'; lp.frequency.value = freq || 5000; pn.pan.value = pan;
  for (const f of [440, 480]) { const o = AC.createOscillator(); o.type = 'square'; o.frequency.value = f * 2.1; o.connect(am); o.start(t); o.stop(t + len); }
  lfo.frequency.value = 20; lfo.connect(am.gain); am.gain.value = 0.5; lfo.start(t); lfo.stop(t + len);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.setValueAtTime(vol, t + len - 0.02); g.gain.linearRampToValueAtTime(0, t + len);
  am.connect(lp).connect(g).connect(pn).connect(master); if (acoustics) pn.connect(acoustics.send);
}
function directorUpdate(dt) {
  for (const it of itemList) if (it.type === 'breaker' && it.anim != null) { it.anim += dt; const u = it.anim; it.pivot.rotation.x = u < 0.15 ? -0.5 + (u / 0.15) * 1.9 : u < 0.6 ? 1.4 : Math.max(-0.5, 1.4 - (u - 0.6) * 4); if (u > 1.2) it.anim = null; }
  if (save.calm || online() || state !== 'play' || DEV.on) { if (DIR.ev) { DIR_EVENTS[DIR.ev.kind].stop?.(DIR.ev); DIR.ev = null; } DIR.mains = 1; return; }
  if (DIR.ev) { const E = DIR_EVENTS[DIR.ev.kind]; if (E.tick(DIR.ev, dt)) { E.stop?.(DIR.ev); DIR.ev = null; DIR.next = levelTime + 28 + Math.random() * 40 - Math.min(15, DIR.count * 2); } return; }
  const chased = creature.active && (creature.state === 'chase' || creature.state === 'rising');
  if (levelTime < DIR.next || chased) { if (chased) DIR.next = Math.max(DIR.next, levelTime + 12); return; }
  const kinds = Object.keys(DIR_EVENTS).filter((k) => k !== DIR.last), ws = kinds.map((k) => DIR_EVENTS[k].w()), tot = ws.reduce((a, b) => a + b, 0);
  let r = Math.random() * tot, kind = kinds[0]; for (let k = 0; k < kinds.length; k++) if ((r -= ws[k]) <= 0) { kind = kinds[k]; break; }
  directorFire(kind);
}
function directorFire(kind) { const e = { kind }; DIR_EVENTS[kind].start(e); DIR.ev = e; DIR.last = kind; DIR.count++; }
const blackout = { t: 0, len: 1, next: 25 };
const _near = [], _cand = [], _candD = [], _pairs = Array.from({ length: 16 }, () => [0, null]), _touched = new Set();
function lightsUpdate(t) {
  sampleLightField(player.x,1.34,player.z);
  // move the pool of real lights to the nearest working fixtures and run the flicker
  // nearest working fixtures in sight, picked without building or sorting a fresh list every frame
  const near=_near; near.length=0;
  if(!software){
    let n=0;
    for(const l of lightList){
      const d2=(l.x-player.x)**2+(l.z-player.z)**2;
      if((!l.off||l.fixed>levelTime)&&!l.dirOff&&d2<676){_cand[n]=l;_candD[n]=d2;n++;}
    }
    const want=Math.min(lightPool.length,TIER.lights);
    while(near.length<want){
      let bi=-1,bd=1e9; for(let k=0;k<n;k++)if(_cand[k]&&_candD[k]<bd){bd=_candD[k];bi=k;}
      if(bi<0)break; const l=_cand[bi]; _cand[bi]=null;
      if(losFast(player.x,player.z,l.x,l.z)){const pr=_pairs[near.length];pr[0]=bd;pr[1]=l;near.push(pr);}
    }
    for(let k=0;k<n;k++)_cand[k]=null;
  }
  const cd = creature.active ? creature : null;
  const touched = _touched; touched.clear();
  // Level 0.1: every so often every bulb dies at once for a few seconds (it stutters back on)
  let mains = 1;
  if (LID === 5 && state === 'play' && !save.calm) {
    if (blackout.t <= 0 && levelTime > blackout.next) { blackout.t = 5 + Math.random() * 4; blackout.len = blackout.t; blackout.next = levelTime + blackout.t + 35 + Math.random() * 35; sfxBlackout(); }
    if (blackout.t > 0) { blackout.t -= 1 / 60; const u = 1 - blackout.t / blackout.len; mains = u < 0.06 || u > 0.9 ? (Math.sin(t * 40) > 0 ? 1 : 0.05) : 0.02; }
  }
  LAMP_U.bakeK.value = (LID === 5 ? Math.max(0.05, mains) : L.outdoor ? LAMP_U.bakeK.value : 1) * (L.outdoor ? 1 : DIR.mains);
  // Level !: the red lights pulse with the siren
  const siren = L.run && !save.calm ? 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(t * 3.4)) : 1;
  for (const l of lightList) {
    const dead = l.off && !(l.fixed > levelTime);
    const sir = L.run && !l.red ? 1 : siren;
    let lv = (dead ? 0.05 : l.dirOff ? 0.03 : 1) * mains * sir;
    const nearC = cd && (cd.x-l.x)**2+(cd.z-l.z)**2<196;
    if (!dead && !l.dirOff && !save.calm && mains > 0.5 && ((l.flicker && !(l.fixed > levelTime)) || nearC)) { const s = Math.sin(t * 23 + l.phase) + Math.sin(t * 7.1 + l.phase * 2); lv = (s > (nearC ? 0.2 : 1.3) ? 0.08 : 1) * sir; if (nearC && Math.random() < 0.02) lv = 0; }
    if (Math.abs(lv - l.level) > 0.01 && l.mesh) { const col = l.mesh.geometry.attributes.color; for (let k = l.start / 3; k < l.start / 3 + l.count; k++) col.setXYZ(k, lv, lv, lv); touched.add(col); l.level = lv; }
    if (l.beam) {l.beam.visible=ArcQuality.volumetrics&&lv>.1&&(l.x-camera.position.x)**2+(l.z-camera.position.z)**2<(save.quality>1?1056:540);l.beam.material.uniforms.level.value = lv * lv;}
  }
  for (const c of touched) c.needsUpdate = true;
  lightPool.forEach((pl, k) => {
    const sh = lampShadows && shadowsOn && k < Math.min(TIER.lampShadows, save.quality >= 3 ? 4 : 2); if (pl.castShadow !== sh) pl.castShadow = sh;
    const e = near[k], U = k === 0 ? LAMP_U.lampA : k === 1 ? LAMP_U.lampB : null; // (lamps 3 and 4 add shadows on Ultra without taking over the baked light)
    if (!e) { pl.intensity = 0; if (U) U.value.w = 0; return; }
    const l = e[1]; pl.position.set(l.x, l.y - 0.05, l.z);
    if (L.run) { if (l.col) pl.color.setRGB(l.col[0], l.col[1], l.col[2]); else pl.color.setRGB(0.78, 0.86, 0.95); }
    if (U) { if (Math.hypot(U.value.x - l.x, U.value.z - l.z) > 0.1) { U.value.set(l.x, l.y, l.z, 0); } U.value.w = sh ? Math.min(1, U.value.w + 0.05) * l.level : 0; }
    // a shadow-casting lamp takes over most of the light around it from the baked light, so its shadows are strong
    pl.intensity = L.lightI * 0.35 * l.level * (l.pk || 1) * (sh ? 1 + 4.2 * (U ? U.value.w : 0) : 1);
    pl.distance=L.lightD*(sh ? .75:.60);
  });
}
// What a frame costs, kept in fixed rings so measuring allocates nothing: the real interval between frames, the
// time spent updating the game and submitting the render, draw calls and triangles, and the slowest chunk build.
const PERF = { ring: new Float32Array(240), upd: new Float32Array(240), sub: new Float32Array(240), n: 0, calls: 0, tris: 0, build: 0, buildMax: 0, prev: 0 };
renderer.info.autoReset = false;
function frame(now) {
  if (duckT > 0) { duckT -= Math.min(0.05, (now - (PERF.prev || now)) / 1000); if (master) master.gain.value = save.volume * (duckT > 0 ? 0.04 : 1); } // the beat of dead air before a hit
  if (PERF.prev) { const k = PERF.n++ % 240; PERF.ring[k] = now - PERF.prev; } PERF.prev = now; renderer.info.reset(); const pf0 = performance.now();
  $('arc-visual').hidden=state==='play';dynResolution(now);
  requestAnimationFrame(frame);
  const dt = Math.min(software ? .095 : .05, (now - last) / 1000); last = now;
  if(save.fps && state==='play'){
    framesCount++;
    if(now-frameMark>700){fps=Math.round(framesCount*1000/(now-frameMark));framesCount=0;frameMark=now;}
  }else{framesCount=0;frameMark=now;}
  const t = now / 1000;
  document.body.classList.toggle('playing',state==='play');
  if(state==='menu'){
    crt.update(dt, t); crt.render(); hctx.clearRect(0, 0, innerWidth, innerHeight);
    const frames=Math.floor(t*24);
    if (frames!==lastTapeFrame) {
      lastTapeFrame=frames;
      $('tc').textContent=[Math.floor(t/3600)%100,Math.floor(t/60)%60,Math.floor(t)%60,frames%24].map(n=>String(n).padStart(2,'0')).join(':');
    }
    return;
  }
  if (L.run && !online() && (state === 'play' || state === 'dying')) RUNL.update(dt, levelTime, state);
  if (state==='paused' || state==='journal' || state==='note' || state==='devpad') {
    if(online())netTick(dt);updateAudio(dt);return;
  }
  if (state==='play') {
    levelTime += dt; save.elapsed += dt;
    updatePlayer(dt); updateCreature(dt); if (houndC.mesh && LV === 1 && state === 'play') updateCreature(dt, houndC); updateMoths(dt); GI.update(dt); updateGiant(dt); netTick(dt); stirWater(dt);
    if (camShake > 0 && !save.calm && save.shake !== false) { camera.position.x += (Math.random() - 0.5) * camShake * 0.08; camera.position.y += (Math.random() - 0.5) * camShake * 0.05; camShake = Math.max(0, camShake - dt * 1.5); }
    const under = LV === 3 && camera.position.y < -0.15;
    const hallNow = LV === 3 && abyss(...cellOf(player.x, player.z));
    scene.fog.color.copy(under ? _uw.set(0x06222a) : darkFog(hallNow)); scene.fog.density = lerp(scene.fog.density, under ? 0.09 : hallNow ? 0.009 : L.fogD, under ? 1 : 1 - Math.exp(-1.5 * dt));
    if (DEV.on) { // dev: every room lit, the gloom thinned out
      scene.fog.color.set(L.fog).multiplyScalar(0.8); scene.fog.density = L.fogD * 0.25; scene.background.copy(scene.fog.color);
      ambient.intensity = 0.95; hemi.intensity = 0.55; DEV.lit = true;
    } else if (DEV.lit) { DEV.lit = false; ambient.intensity = 0.01; hemi.intensity = L.hemi[2] * 0.05; scene.background.copy(darkFog(hallNow)); }
    if (L.outdoor && OUT.group) { updateOutdoors(dt); updateGrass(dt); }
    if (DEV.on && !devBeacon) devBeacon = makeBeacon();
    if (devBeacon) {
      devBeacon.visible = DEV.on; devBeacon.position.set((exitCell.i + 0.5) * L.cs, 0, (exitCell.j + 0.5) * L.cs);
      const bs = Math.max(1, Math.hypot(devBeacon.position.x - player.x, devBeacon.position.z - player.z) / 16); // stays a readable size however far away
      devBeacon.children[0].scale.set(bs, 1, bs); devBeacon.children[1].scale.setScalar(bs); devBeacon.children[1].rotation.y += dt * 2;
    } updateChunks(player.x, player.z, 1);
    titleT = Math.max(0, titleT - dt);
    updateSmilers(dt, t); directorUpdate(dt);
    // hallucinations when the mind is fraying: a dark figure that is gone when you look again
    hallT -= dt;
    if (player.mind < 35 && hallT <= 0 && LV !== 3) {
      hallT = 6 + Math.random() * 8;
      if (!hallMesh || hallMesh.userData.kind !== creatureMesh.userData.kind) { if (hallMesh) scene.remove(hallMesh); if (creatureMesh.userData.glb) hallMesh = buildMonstr(creatureMesh.userData.kind); else { hallMesh = creatureMesh.clone(); hallMesh.rig = null; scene.add(hallMesh); } }
      const a = player.yaw + Math.PI / 2 * (Math.random() < 0.5 ? 1 : -1) * (0.8 + Math.random() * 0.4), d = 9 + Math.random() * 8;
      hallMesh.position.set(player.x - Math.sin(a) * d, floorAt(player.x, player.z), player.z - Math.cos(a) * d); hallMesh.visible = true; hallMesh.userData.until = t + 0.6;
      hallMesh.rotation.y = Math.atan2(player.x - hallMesh.position.x, player.z - hallMesh.position.z); hallMesh.scale.setScalar(monsterScale(hallMesh)); poseMonster(hallMesh, { t, lookPitch: 0.2, still: true });
    }
    if (hallMesh && hallMesh.visible && t > hallMesh.userData.until) hallMesh.visible = false;
    if (save.elapsed % 10 < dt && state==='play') persist();
  } else if (state === 'transition') {
    transT += dt;
    if (transT > 1.6 && transT - dt <= 1.6) { { const nx = nextOf(LID); if (nx == null) ending(); else setupLevel(nx, true); } }
    if (transT > 2.6 && state === 'transition') state = 'play';
  } else if (state === 'dying') {
    transT += dt; deathCamera(dt); scareAnim(dt);
    const dm = DEATH && DEATH.m || creatureMesh;
    if (deathReason === 'caught' && dm.userData.spider) { poseSpider(dm, { phase: (DEATH.t0 + transT) * 2, amp: 0.6, t: DEATH.t0 + transT, lunge: 1 }); }
    if (deathReason === 'caught' && dm.userData.scareY !== undefined) dm.position.y = lerp(dm.position.y, dm.userData.scareY, 0.2);
    if (transT > (DEATH && DEATH.len || DIE_LEN)) respawn();
  }
  if (state === 'ending') { transT += dt; if (transT > 1.1) goToTitleRef?.(); } // the tape gives out; back at the terminal
  if(state==='roundend' || state==='dead'){updateAudio(dt);return;}
  if (MAT.water) TX.waterN.offset.set(t * 0.02, t * 0.013);
  if (exitObj && exitObj.userData.glitch && !save.calm) { const [m, w] = exitObj.userData.glitch; TX.static.offset.set(Math.random(), Math.random()); m.opacity = 0.5 + Math.random() * 0.4; w.opacity = Math.random() < 0.1 ? 0.1 : 0.55; }
  lightsUpdate(t);
  updateAudio(dt);
  // screen effects
  const fear = creature.active ? clamp(1 - Math.hypot(creature.x - player.x, creature.z - player.z) / 20, 0, 1) : 0;
  const frayed = clamp((50 - player.mind) / 50, 0, 1);
  // Exposure follows the brightest visible pools, adapting more slowly when the lights go out.
  const nl=nearestLight(player.x,player.z);
  if (L.outdoor) grade.uniforms.film.value = .8;
  if (!L.outdoor) { // Level 94 sets its own exposure as the day turns to night (updateOutdoors)
    const baseEV=L.run ? .66 : LID===5 ? 1.0 : [.97,1.24,1.9,.8][LV] ?? 1.15; // levels past the Poolrooms had no entry here (NaN exposure)
    const gloom=smooth((nl-2.25)/6.4), targetEV=baseEV*(1+gloom*(L.lightsOut?.38:.95))*(player.light ? .885:1);
    grade.uniforms.film.value=lerp(grade.uniforms.film.value,1-.72*Math.max(gloom,LV===2?.35:0),1-Math.exp(-dt*1.5)); // away from the lamps the camera opens up and stops deepening the shadows
    renderer.toneMappingExposure=lerp(renderer.toneMappingExposure,targetEV,1-Math.exp(-dt*(targetEV>renderer.toneMappingExposure?1.05:3.7)));
  }
  film.uniforms.time.value = t; WEAR.wearT.value = t % 3600;
  film.uniforms.grain.value = (LV === 4 ? 0.02 : 0) + 0.018 + frayed * 0.05 + fear * 0.04 + (save.camcorder ? 0.03 : 0);
  film.uniforms.ab.value = 0.00095 + frayed * 0.006 + fear * 0.004;
  film.uniforms.warp.value = frayed * 0.8 + (creature.seen ? 0.6 : 0);
  film.uniforms.vhs.value = camMode() >= 3 || nightshot ? 1 : 0;
  film.uniforms.night.value = lerp(film.uniforms.night.value, nightshot && state === 'play' ? 1 : 0, 1 - Math.exp(-dt * 10));
  film.uniforms.vig.value = 0.5 + frayed * 0.35;
  { // camera modes: 0 Clean, 1 Cinematic, 2 Bodycam, 3 VHS (the camcorder); distortion and motion blur can be switched off on their own
    const m = camMode(), dist = save.distort !== false, U = film.uniforms;
    U.lensK.value = !dist ? 0 : [0, 0.03, 0.2, 0.056, 0.24][m];
    U.sensor.value = m === 1 || m === 2 || m === 4 ? 1 : 0;
    if (m === 0) { U.grain.value = 0.006; U.ab.value = 0; U.vig.value = 0.18 + frayed * 0.2; }
    else if (m === 1) { U.grain.value *= 0.75; U.ab.value *= 0.55; U.vig.value *= 0.85; }
    else if (m === 2) { U.grain.value *= 1.15; U.ab.value *= 1.2; U.vig.value = 0.62 + frayed * 0.3; }
    else if (m === 4) { U.grain.value *= 1.35; U.ab.value = U.ab.value * 1.6 + 0.0012; U.vig.value = 0.7 + frayed * 0.3; }
    const hf = camera.fov * Math.PI / 180;
    U.shutter.value = dist && m > 0 ? clamp((HH.rate || 0) * (m === 2 || m === 4 ? 0.03 : 0.016) / (hf * camera.aspect), -0.04, 0.04) : 0; // ~16-30 ms sensor readout
    const sh = save.mblur !== false && m > 0 ? 0.5 : 0; // a 180-degree shutter: the picture smears across half of this frame's turn
    U.mblur.value.set(clamp(sh * (HH.dYaw || 0) / (hf * camera.aspect), -0.04, 0.04), clamp(-sh * (HH.dPitch || 0) / hf, -0.04, 0.04));
  }
  let fade = 0, stat = 0;
  if (state === 'transition') { stat = Math.min(1, transT / 1.2) * (transT < 1.8 ? 1 : Math.max(0, 1 - (transT - 1.8) / 0.8)); fade = transT < 1.6 ? transT / 1.6 : Math.max(0, 1 - (transT - 1.6) / 1); film.uniforms.fadeColor.value.set(LV === 3 ? 0xffffff : 0x000000); }
  if (state === 'dying' && DEATH && DEATH.drop) { // a one-frame flash as it hits, the picture tearing, then the tape giving out
    const u = transT, A = DEATH.hold; stat = (u > 0.08 && u < 0.2 ? 0.6 : 0) + (u > 0.2 && u < A ? 0.02 + Math.random() * 0.04 : 0) + clamp((u - A) / 0.3, 0, 1) * 0.85;
    fade = u < 0.075 ? 1 : clamp((u - A - 0.08) / 0.45, 0, 1); film.uniforms.fadeColor.value.set(0x000000); // the hit cuts to black for a frame, never white; the fade waits for the whole scare
    film.uniforms.ab.value += clamp(1 - Math.abs(u - 0.15) / 0.25, 0, 1) * 0.03; film.uniforms.warp.value += clamp(1 - Math.abs(u - 0.15) / 0.3, 0, 1) * 2;
  }
  else if (state === 'dying') { stat = clamp((transT - 0.3) / 0.3, 0, 1); fade = clamp((transT - 0.62) / 0.15, 0, 1); film.uniforms.fadeColor.value.set(0x000000); }
  if (state === 'ending') { stat = clamp(transT / 0.4, 0, 1); fade = clamp((transT - 0.5) / 0.4, 0, 1); film.uniforms.fadeColor.value.set(0x000000); }
  if (state === 'play' && levelTime < fadeLen) { fade = 1 - levelTime / fadeLen; film.uniforms.fadeColor.value.set(0x000000); }
  if (state === 'play' && creature.active && creature.seen && creature.mesh && creature.mesh.userData.kind === 'hood') { const near = clamp(1 - Math.hypot(creature.x - player.x, creature.z - player.z) / 10, 0, 1); stat = Math.max(stat, near * 0.3); film.uniforms.grain.value += near * 0.12; film.uniforms.ab.value += near * 0.01; }
  if (flashT > 0) { flashT -= dt; stat = Math.max(stat, flashT * 1.6); film.uniforms.ab.value += flashT * 0.04; film.uniforms.warp.value += flashT * 3; }
  if (DIR.ev && DIR.ev.kind === 'skip' && !DIR.ev.done) stat = Math.max(stat, Math.sin(Math.min(1, DIR.ev.t / 0.5) * Math.PI) * 0.9);
  if (save.calm) { film.uniforms.warp.value=0;film.uniforms.grain.value=.012;film.uniforms.ab.value=.001;stat=0; }
  fade = Math.max(fade, pitFade);
  film.uniforms.fade.value = fade; film.uniforms.stat.value = stat;
  if (shadowsOn && (shadowSweepT -= dt) <= 0) { shadowSweepT = 1.5; shadowSweep(); }
  if(software)renderer.draw(scene,camera,player,save,LV,fade,stat,t,MAT,flashlight,myBody,renderer.roomAmbient);
  else {
    updateDust(t);
    camera.updateMatrixWorld();wetMirror(LV,ArcQuality.reflections&&TIER.mirror?Math.max(1,save.quality):0,t,[flashVM,armVM,dust.points]);
    const jitter=save.quality===4&&aoPass.enabled&&!save.calm;
    if(jitter){
     let n=temporalFrame++%8;
     camera.projectionMatrix.elements[8]=([.5,.25,.75,.125,.625,.375,.875,.0625][n]-.5)*2/canvas.width;
     camera.projectionMatrix.elements[9]=([.333,.667,.111,.444,.778,.222,.556,.889][n]-.5)*2/canvas.height;
     camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    }
    const pr0 = performance.now(); PERF.upd[(PERF.n - 1 + 240) % 240] = pr0 - pf0;
    composer.render(dt);if(jitter)camera.updateProjectionMatrix();
    PERF.sub[(PERF.n - 1 + 240) % 240] = performance.now() - pr0; PERF.calls = renderer.info.render.calls; PERF.tris = renderer.info.render.triangles;
  }
  drawHUD();
}

/* ================= menus ================= */
function syncSettings(){ syncMenuFooter();
  document.body.classList.toggle('calm',!!save.calm);
  canvas.style.filter=save.brightness===1?'none':'brightness('+save.brightness+')';
  $('audio').classList.toggle('silent',!save.volume);
  $('audio').title=save.volume?'Mute audio':'Unmute audio';
  $('audio').setAttribute('aria-label',$('audio').title);
  for(const el of document.querySelectorAll('[data-k]')){
    const k=el.dataset.k,v=save[k];
    if(el.type==='checkbox')el.checked=!!v;
    else {
      el.value=v;
      if(el.type==='range')el.previousElementSibling.value=k==='sens'?v.toFixed(1)+'×':k==='fov'?v+'°':Math.round(v*100)+'%';
    }
  }
  if(master)master.gain.value=save.volume;
}
function setupMenus(){
  function refreshTitle(){
  const valid=Number.isInteger(save.level)&&!!LEVELS[save.level];
  $('continue').hidden=!valid;
  if(valid)$('continue').querySelector('small').textContent=LEVELS[save.level].name;
  $('best').textContent=save.best?'BEST '+fmt(save.best):'';
  $('newGame').onclick=()=>{if(valid)$('replace').showModal();else newGame();};
  }
  refreshTitle();
  goToTitleRef=goToTitle;
  function goToTitle(){
    RUNL.stop(); MOTION.stop();
    if (devBeacon)devBeacon.visible=false;
    if (hallMesh) hallMesh.visible=false;
    state='menu'; unlock();DEV.on=false;
    $('menu').hidden=false; $('pause').hidden=true;
    document.body.classList.add('titleScreen');document.body.classList.remove('playing');
    hctx.clearRect(0,0,innerWidth,innerHeight);refreshTitle();syncSettings();
    crt.show();
  }
  $('replaceRun').onclick=()=>{$('replace').close();newGame();};
  $('continue').onclick=continueGame;
  document.querySelectorAll('[data-pop]').forEach(el=>el.onclick=()=>$(el.dataset.pop).showModal());
  document.querySelectorAll('[data-close]').forEach(el=>el.onclick=()=>el.closest('dialog').close());
  $('full').hidden=!document.fullscreenEnabled;
  $('full').onclick=async()=>{
    try {if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}
    catch{$('full').hidden=true;}
  };
  document.addEventListener('fullscreenchange',()=>{
    $('full').title=document.fullscreenElement?'Exit fullscreen':'Fullscreen';
    $('full').setAttribute('aria-label',$('full').title);
  });
  $('audio').onclick=()=>{
    if(save.volume){save.lastVol=save.volume;save.volume=0;}else save.volume=save.lastVol||.8;
    ensureAudio();syncSettings();persist(false);if(save.volume)sfxClick();
  };
  $('resume').onclick=()=>{ $('pause').hidden=true;state='play';ensureAudio();lock(); };
  $('quit').onclick=()=>{persist(false);goToTitle();};
  $('noteClose').onclick=closeNote;
  $('journalClose').onclick=()=>{$('journal').hidden=true;state='play';lock();};
  const slider=(label,k,min,max,step)=>'<label>'+label+'<output></output><input type="range" data-k="'+k+'" min="'+min+'" max="'+max+'" step="'+step+'"></label>';
  const toggle=(label,k)=>'<label class="chk"><input type="checkbox" data-k="'+k+'">'+label+'</label>';
  for(const box of document.querySelectorAll('.optbox')){
    box.innerHTML=slider('Look sensitivity','sens',.3,3,.1)+slider('Field of view','fov',60,100,1)+
      slider('Brightness','brightness',.6,1.8,.05)+slider('Volume','volume',0,1,.05)+
      '<label>Graphics<select data-k="quality"><option value="0">Low</option><option value="1">Medium</option><option value="2">High</option><option value="3">Ultra</option><option value="4">Cinematic</option></select></label>'+
      (software?'<div class="dim">Using software rendering. Lower quality improves speed.</div>':'')+
      '<label>Camera<select data-k="camMode"><option value="0">Clean</option><option value="1">Cinematic</option><option value="2">Bodycam</option><option value="3">VHS camcorder</option><option value="4">VHS bodycam</option></select></label>'+
      toggle('Camera shake','shake')+toggle('Head bob','bob')+toggle('Motion blur','mblur')+toggle('Lens distortion','distort')+toggle('Reduced flicker','calm')+toggle('Minimal HUD','minimal')+toggle('Show frame rate','fps');
    box.oninput=e=>{
      const k=e.target.dataset.k;if(!k)return;
      save[k]=e.target.type==='checkbox'?e.target.checked:+e.target.value;
      if(k==='quality')ArcQuality.preset(save.quality);
      if(k==='camMode')save.camcorder=save.camMode>=3;
      if(k==='fov'){camera.fov=save.fov;camera.updateProjectionMatrix();}
      syncSettings();persist(false);
    };
  }
  syncSettings();
}
loadingStatus.textContent='Developing film…';
await new Promise(resolve=>setTimeout(resolve,25));
const images=await plates;
buildTextures(images);
surfaceMaps(TX,images,{cnv,tex,normalMap,ihash,software,size:TIER.texSize});
TX.leak=dampDecal();
buildMaterials();
const wetMirror=software?null:roomMirror(renderer,scene,camera,MAT);
let prevScale=1;
ArcQuality.bind(save.quality,auto=>{
  save.quality=ArcQuality.q;
  if(auto){
    if(!software){renderer.setPixelRatio(renderer.getPixelRatio()*ArcQuality.getScale()/prevScale);composer.setPixelRatio(renderer.getPixelRatio())}
    resize()
  }else{applyQuality();syncSettings()}
  prevScale=ArcQuality.getScale();
});
setupMenus();
$('loading').hidden=true;
document.querySelector('.menuList').hidden=false;
/* ================= the title: a research terminal on a desk ================= */
// What each level's file says in the archive (its class follows the wiki's survival difficulty where it gives one).
const ARCHIVE = {
  0: ['CLASS 1', ['MONO-YELLOW OFFICE ROOMS,', 'DAMP CARPET, 60HZ HUM.', 'FEW ENTITIES. STAY CALM.']],
  5: ['CLASS 2', ['LEVEL 0 RECLAIMED BY MOSS', 'AND DAMP. LIGHTS FAIL', 'TOGETHER, OFTEN.']],
  1: ['CLASS 1', ['CONCRETE PARKING LEVELS,', 'PUDDLES, STRIP LIGHTS.', 'SOMETHING SITS AND WAITS.']],
  2: ['CLASS 2', ['NARROW MAINTENANCE TUNNELS', 'OF PIPE AND HEAT.', 'MIND THE STEAM.']],
  3: ['CLASS 1', ['TILED POOL HALLS, WARM', 'WATER, NO SOUND.', 'DO NOT SWIM DEEP.']],
  8: ['CLASS 1', ['AN ABANDONED OFFICE FLOOR.', 'CUBICLES, DEAD PHONES,', 'VENDING MACHINES.']],
  9: ['CLASS 4', ['NO LIGHTS. NONE.', 'THE GRIN SEES LIGHT.', 'USE THE NIGHTSHOT.']],
  6: ['CLASS 5', ['A PARTY THAT NEVER ENDS.', 'BALLOONS, CAKE, GUESTS.', 'DO NOT ACCEPT AN INVITE.']],
  7: ['CLASS 5', ['A 10 KM HOSPITAL CORRIDOR.', 'RED LIGHT. AN ALARM.', 'RUN. DO NOT STOP.']],
  4: ['CLASS 3', ['1930S TOWN, ENDLESS HILLS,', 'A CASTLE ON A GLASS HILL.', 'SAFE BY DAY. NOT AT NIGHT.']],
};
if (save.reached == null) save.reached = Math.max(0, ORDER.indexOf(save.level));
let crtAC = null, crtHum = null;
const crtSound = {
  ctx() { try { ensureAudio(); } catch {} return AC; },
  key() { const a = this.ctx(); if (!a || !save.volume) return; const t = a.currentTime, n = a.createBufferSource(), b = a.createBuffer(1, a.sampleRate * 0.05, a.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (a.sampleRate * 0.004)) + (i < 40 ? 0.8 : 0) * Math.sin(i * 0.9); n.buffer = b; const f = a.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2600 + Math.random() * 1400; f.Q.value = 1.2; const g = a.createGain(); g.gain.value = 0.35 * save.volume; n.connect(f).connect(g).connect(a.destination); n.start(t); },
  deny() { const a = this.ctx(); if (!a || !save.volume) return; const o = a.createOscillator(), g = a.createGain(); o.type = 'square'; o.frequency.value = 220; g.gain.setValueAtTime(0.05 * save.volume, a.currentTime); g.gain.setValueAtTime(0, a.currentTime + 0.18); o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + 0.2); },
  on() { const a = this.ctx(); if (!a) return; if (a.state === 'suspended') a.resume?.(); this.hum(true); const t = a.currentTime, o = a.createOscillator(), g = a.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(70, t); o.frequency.exponentialRampToValueAtTime(30, t + 0.5); g.gain.setValueAtTime(0.25 * save.volume, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.6); o.connect(g).connect(a.destination); o.start(t); o.stop(t + 0.65); },
  off() { const a = this.ctx(); if (!a) return; const t = a.currentTime, o = a.createOscillator(), g = a.createGain(); o.frequency.setValueAtTime(900, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.4); g.gain.setValueAtTime(0.06 * save.volume, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.45); o.connect(g).connect(a.destination); o.start(t); o.stop(t + 0.5); this.hum(false); },
  hum(on) { // the tube's mains hum, its faint line whine and the fan in the case
    const a = this.ctx(); if (!a) return;
    if (!crtHum && on) { const g = a.createGain(); g.gain.value = 0; g.connect(a.destination);
      const h1 = a.createOscillator(); h1.frequency.value = 60; const h2 = a.createOscillator(); h2.frequency.value = 120; h2.type = 'triangle'; const wh = a.createOscillator(); wh.frequency.value = 15734; const wg = a.createGain(); wg.gain.value = 0.004;
      const nb = a.createBuffer(1, a.sampleRate * 2, a.sampleRate), d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const fan = a.createBufferSource(); fan.buffer = nb; fan.loop = true; const ff = a.createBiquadFilter(); ff.type = 'lowpass'; ff.frequency.value = 500; const fg = a.createGain(); fg.gain.value = 0.05;
      const hg = a.createGain(); hg.gain.value = 0.05; h1.connect(hg); h2.connect(hg); hg.connect(g); wh.connect(wg).connect(g); fan.connect(ff).connect(fg).connect(g); h1.start(); h2.start(); wh.start(); fan.start(); crtHum = g; }
    if (crtHum) crtHum.gain.setTargetAtTime(on ? 0.5 * save.volume : 0, a.currentTime, 0.25);
  },
};
const crt = await createCRT({ renderer, TX, sound: crtSound, cheap: TIER.mobile, actions: {
  hasContinue: () => Number.isInteger(save.level) && !!LEVELS[save.level],
  continueLabel: () => LEVELS[save.level]?.name || '',
  continueGame: () => { crtSound.hum(false); continueGame(); },
  newGame: () => { crtSound.hum(false); newGame(); },
  startLevel: (lid) => { crtSound.hum(false); player.mind = 100; player.battery = 100; save.water = Math.max(save.water, 1); beginLevel(lid, true); },
  levels: () => ORDER.map((lid, k) => ({ lid, num: LEVELS[lid].name, name: LEVELS[lid].sub.toUpperCase(), unlocked: k <= (save.reached || 0) || !!save.best, cls: ARCHIVE[lid][0], env: ARCHIVE[lid][1] })),
  settings: () => [...document.querySelectorAll('#options .optbox [data-k]')].map((el) => ({
    label: (el.closest('label')?.firstChild?.textContent || el.dataset.k).trim(),
    value: () => el.type === 'checkbox' ? (el.checked ? 'ON' : 'OFF') : el.tagName === 'SELECT' ? el.options[el.selectedIndex].text : (el.previousElementSibling?.value || el.value),
    change: (d) => { if (el.type === 'checkbox') el.checked = !el.checked; else if (el.tagName === 'SELECT') el.selectedIndex = (el.selectedIndex + d + el.options.length) % el.options.length; else el.value = Math.min(+el.max, Math.max(+el.min, +el.value + d * (+el.step || 0.1) * ((+el.max - +el.min) / (+el.step || 0.1) > 30 ? 5 : 1))); el.dispatchEvent(new Event('input', { bubbles: true })); },
  })),
  controls: () => [...document.querySelectorAll('#help table tr')].map((tr) => [tr.cells[0].textContent, tr.cells[1].textContent]),
  online: () => { $('onlineBtn').click(); },
  arcade: () => { location.href = '../../index.html'; },
  best: () => (save.best ? fmt(save.best) : ''),
} });
window.__crt = crt;
crt.show();
addEventListener('keydown', (e) => { if (state !== 'menu' || !$('online').hidden || document.querySelector('dialog[open]')) return; if (crt.onKey(e)) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
for (const [ev, type] of [['pointermove', 'move'], ['pointerdown', 'down']]) canvas.addEventListener(ev, (e) => { if (state === 'menu' && $('online').hidden) { ensureAudio(); crt.onPointer(type, e.clientX, e.clientY); } });
requestAnimationFrame(frame);
/* ================= online: be the monster ================= */
const $$ = (id) => document.getElementById(id);
function netStatus(el, m) { const e = $$(el); if (e) e.textContent = m; }

// a small survivor figure, seen by everyone else
function buildAvatar() {
  if (hazmatScene) {
    const g = buildHazmat(hazmatScene); setSuitAmbient(g, suitAmbient, SUIT_AMB[LV]);
    const torch = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), new THREE.MeshBasicMaterial({ color: 0xfff3cf, toneMapped: false })); torch.visible = false; scene.add(torch);
    const lamp = new THREE.SpotLight(0xfff1c8, 0, 18, 0.5, 0.5, 1.2); scene.add(lamp, lamp.target);
    g.userData = { hazmat: true, torch, lamp, walk: 0, px: 0, pz: 0, amp: 0 };
    return g;
  }
  const g = new THREE.Group();
  const cloth = new THREE.MeshStandardMaterial({ color: 0x3b4152, roughness: 0.9 });
  const skinM = new THREE.MeshStandardMaterial({ color: 0xa8806a, roughness: 0.85 });
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.26, 4, 8), cloth); torso.position.y = 0.72; g.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), skinM); head.position.y = 0.98; head.scale.set(0.9, 1.05, 0.95); g.add(head);
  const legs = [], arms = [];
  for (const sd of [-1, 1]) {
    const hip = new THREE.Group(); hip.position.set(sd * 0.07, 0.52, 0); g.add(hip);
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.36, 4, 7), cloth); leg.position.y = -0.24; hip.add(leg); legs.push(hip);
    const sh = new THREE.Group(); sh.position.set(sd * 0.15, 0.86, 0); g.add(sh);
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.32, 4, 7), cloth); arm.position.y = -0.2; sh.add(arm); arms.push(sh);
  }
  const torch = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), new THREE.MeshBasicMaterial({ color: 0xfff3cf, toneMapped: false }));
  torch.position.set(0.15, 0.82, -0.18); torch.visible = false; g.add(torch);
  const lamp = new THREE.PointLight(0xfff1c8, 0, 9, 1.8); lamp.position.copy(torch.position); g.add(lamp);
  g.userData = { legs, arms, torch, lamp, walk: 0, px: 0, pz: 0 };
  return g;
}
function avatarFor(pl) {
  const want = pl.monster ? 'mon' : 'sur';
  if (pl.mesh && pl.kind === want) return pl.mesh;
  if (pl.mesh) { scene.remove(pl.mesh); pl.mesh = null; }
  pl.kind = want;
  if (want === 'mon') {
    const glb = !!tallMesh.userData.glb; if (glb) pl.mesh = buildMonstr('tall'); else { pl.mesh = tallMesh.clone(); pl.mesh.rig = rigOf(pl.mesh); }
    pl.mesh.userData = { walk: 0, px: 0, pz: 0, mon: true, amp: 0, glb, height: tallMesh.userData.height, pad: 0.1 };
  } else pl.mesh = buildAvatar();
  pl.mesh.visible = false; scene.add(pl.mesh);
  return pl.mesh;
}
function drawAvatars(dt) {
  for (const pl of NET.players.values()) {
    if (pl.id === NET.myId) continue;
    const m = avatarFor(pl);
    const show = !pl.escaped && !(pl.dead && !pl.monster);
    m.visible = show; if (!show) continue;
    const u = m.userData;
    m.position.set(lerp(m.position.x, pl.x, 0.35), pl.monster ? floorAt(pl.x, pl.z) : lerp(m.position.y, pl.y, 0.35), lerp(m.position.z, pl.z, 0.35));
    m.rotation.y = lerpAngle(m.rotation.y, pl.yaw + Math.PI, 0.35);
    if (pl.monster) m.scale.setScalar(monsterScale(m));
    else m.scale.setScalar((1.57/.95)*(pl.crouch ? .68:1));
    const moved = Math.hypot(pl.x - u.px, pl.z - u.pz); u.px = pl.x; u.pz = pl.z;
    u.walk += moved * (u.mon ? 2.2 : 3.4); const sw = Math.sin(u.walk);
    if (u.legs && u.legs[0]) {
      const la = u.mon ? 0.62 : 0.6, aa = u.mon ? 0.2 : 0.45;
      u.legs[0].rotation.x = sw * la; u.legs[1].rotation.x = -sw * la;
      u.arms[0].rotation.x = -sw * aa; u.arms[1].rotation.x = sw * aa;
    }
    if (u.hazmat) {
      u.amp = lerp(u.amp, Math.min(1, moved / Math.max(dt, 1e-3) / 2.6), 1 - Math.exp(-6 * dt));
      poseHazmat(m, { phase: u.walk * 0.55, amp: u.amp, crouch: pl.crouch ? 1 : 0, light: !!pl.light, pitch: pl.pitch || 0, t: levelTime, dt });
      m.scale.setScalar(1.57/.95); m.updateMatrixWorld(true);
      u.torch.visible = !!pl.light; u.lamp.intensity = pl.light ? 14 : 0;
      if (pl.light && handPos(m, u.torch.position)) { u.lamp.position.copy(u.torch.position); u.lamp.target.position.set(u.torch.position.x - Math.sin(pl.yaw) * 4, u.torch.position.y + Math.sin(pl.pitch || 0) * 4, u.torch.position.z - Math.cos(pl.yaw) * 4); }
    } else if (u.torch) { u.torch.visible = !!pl.light; u.lamp.intensity = pl.light ? 7 : 0; }
    if (u.mon && m.rig) { u.amp = lerp(u.amp || 0, Math.min(1, moved / Math.max(dt, 1e-3) / 2.4), 1 - Math.exp(-6 * dt)); (u.glb ? poseMonstr : (mm, o) => poseTall(mm.rig, o))(m, { phase: u.walk, amp: u.amp, chase: u.amp > 0.75 ? 1 : 0, t: levelTime, dt }); }
  }
}
function clearAvatars() { for (const pl of NET.players.values()) if (pl.mesh) { scene.remove(pl.mesh); if (pl.mesh.userData.torch) scene.remove(pl.mesh.userData.torch, pl.mesh.userData.lamp, pl.mesh.userData.lamp.target); pl.mesh = null; } }

function rosterText() {
  const out = [];
  for (const pl of [...NET.players.values()].sort((a, b) => a.id - b.id)) {
    const you = pl.id === NET.myId ? ' (you)' : '';
    out.push(`${pl.name}${you}${pl.monster ? ' - BACTERIA' : pl.escaped ? ' - got out' : pl.dead ? ' - caught' : ''}`);
  }
  return out.join('\n');
}
function refreshLobby() {
  const list = [...NET.players.values()].sort((a, b) => a.id - b.id);
  const namesFor = (me) => list.map((p) => p.name + (p.id === me ? ' (you)' : p.id === 0 ? ' (host)' : ''));
  $$('lobbyList').textContent = 'In the lobby: ' + namesFor(NET.myId).join(', ');
  if (NET.role === 'host') for (const e of NET.peers) e.peer.send({ t: 'lobby', names: namesFor(e.id) }); // each friend sees "(you)" on their own name
}
function addPlayer(id, name) { if (!NET.players.has(id)) NET.players.set(id, { id, name, x: 0, y: 0, z: 0, yaw: 0, light: false, crouch: false, dead: false, escaped: false, monster: false, mesh: null, kind: '' }); return NET.players.get(id); }

// ---- host ----
function hostPeer() {
  NET.role = 'host'; NET.myId = 0; addPlayer(0, NET.name || 'Host');
  const peer = new Peer(), entry = { peer, id: NET.nextId++, name: 'Friend' };
  peer.onopen = () => { NET.peers.push(entry); addPlayer(entry.id, entry.name); peer.send({ t: 'welcome', id: entry.id }); const s = `Connected (${NET.peers.length}/${NET_MAX}).`; netStatus('hostStatus', s); netStatus('roomStatus', `${NET.peers.length} friend${NET.peers.length > 1 ? 's' : ''} joined. Start when everyone's in.`); refreshLobby(); };
  peer.onclose = () => { NET.peers = NET.peers.filter((e) => e !== entry); const pl = NET.players.get(entry.id); if (pl && pl.mesh) scene.remove(pl.mesh); NET.players.delete(entry.id); refreshLobby(); };
  peer.onmsg = (m) => hostMsg(entry, m);
  return peer;
}
// one-code rooms: claim a code on the broker, answer every friend who knocks
async function hostRoom() {
  if (NET.sig) return;
  const attempt={};NET.sig=attempt;
  for (let tries = 0; tries < 4; tries++) {
    const code = makeCode(), sig = new Signal(roomId(code));
    try { await sig.open(); } catch (e) { sig.close(); if(NET.sig!==attempt)return; if (e.message === 'taken') continue; break; }
    if(NET.sig!==attempt||NET.role!=='host'){sig.close();return;}
    NET.sig = sig; NET.code = code; $$('roomCode').textContent = code;
    netStatus('roomStatus', 'Waiting for friends to join...');
    sig.onmsg = async (m) => {
      if (m.type !== 'OFFER' || !m.payload || !m.payload.ll) return;
      if (NET.peers.length >= NET_MAX) { sig.to(m.src, 'ANSWER', { ll: 1, full: 1 }); return; }
      if (NET.answered && NET.answered.has(m.src)) return; // a resend of an offer we already answered
      (NET.answered || (NET.answered = new Set())).add(m.src);
      netStatus('roomStatus', 'A friend is connecting...');
      try {
        const peer = hostPeer(), oc = peer.onclose;
        peer.onclose = () => { oc(); if (!peer.opened) netStatus('roomStatus', "A friend couldn't connect. Ask them to press JOIN again."); };
        sig.to(m.src, 'ANSWER', { ll: 1, sdp: await peer.answerRaw(m.payload.sdp) });
      } catch { netStatus('roomStatus', 'A join attempt failed. Ask them to try again.'); }
    };
    sig.onclose = () => { if (NET.sig === sig) { NET.sig = null; if (NET.role === 'host' && !$$('online').hidden) netStatus('roomStatus', 'Lost the code server. Use the long codes below.'); } };
    return;
  }
  NET.sig = null; $$('roomCode').textContent = '-----';
  netStatus('roomStatus', "Couldn't reach the code server. Use the long codes below.");
}
async function joinRoom() {
  const code = cleanCode($$('joinCode').value); $$('joinCode').value = code;
  if (code.length !== 5) { netStatus('joinRoomStatus', 'Codes are 5 letters/numbers.'); return; }
  if (NET.joining) return; NET.joining = true; $$('joinRoom').disabled = true;
  const fail = (msg) => { clearTimeout(resend); netStatus('joinRoomStatus', msg); NET.joining = false; $$('joinRoom').disabled = false; try { sig.close(); } catch { /* */ } if (NET.host && !NET.host.opened) { NET.host.close(); NET.host = null; } clearTimeout(to); };
  netStatus('joinRoomStatus', 'Finding the game...');
  const sig = new Signal('lostlevels-v1-g' + Math.random().toString(36).slice(2, 12)); let to = 0, heard = false, resend = 0;
  try { await sig.open(); } catch { fail("Couldn't reach the code server. Use the long codes below."); return; }
  NET.role = 'guest'; NET.players.clear();
  const peer = new Peer(); NET.host = peer;
  peer.onopen = () => { clearTimeout(to); sig.close(); NET.joining = false; netStatus('joinRoomStatus', 'Connected! Waiting for the host to start.'); peer.send({ t: 'hello', name: NET.name || 'Player' }); };
  peer.onclose = () => { if (NET.role === 'guest' && peer.opened) { alert('Lost the connection to the host.'); location.reload(); } };
  peer.onmsg = (m) => { guestMsg(m); if (m.t === 'lobby') netStatus('joinRoomStatus', 'In the lobby: ' + m.names.join(', ')); };
  sig.onmsg = async (m) => {
    if (m.type === 'EXPIRE') fail('No game with that code. Check it with the host.');
    else if (m.type === 'ANSWER' && m.payload && m.payload.ll) {
      if (m.payload.full) fail('That game is full.');
      else if (m.payload.busy) fail('That game already started. Wait for the round to end.');
      else if (!heard) { heard = true; netStatus('joinRoomStatus', 'Found the game! Connecting...'); try { await peer.acceptAnswerRaw(m.payload.sdp); } catch { fail('Could not connect. Try again.'); } }
    }
  };
  let offer; try { offer = await peer.offerRaw(); } catch { fail('Could not connect. Check your internet.'); return; }
  sig.to(roomId(code), 'OFFER', { ll: 1, sdp: offer });
  netStatus('joinRoomStatus', 'Knocking on the game...');
  resend = setTimeout(() => { if (!heard && NET.joining) sig.to(roomId(code), 'OFFER', { ll: 1, sdp: offer }); }, 6000);
  peer.onclose = ((oc) => () => { if (!peer.opened && NET.joining) fail("Found the game but couldn't connect. Press JOIN to try again, or use the long codes."); else oc(); })(peer.onclose);
  to = setTimeout(() => { if (peer.opened) return; fail(heard ? "Found the game but couldn't connect. Press JOIN to try again, or use the long codes." : 'The host didn\'t answer. Check the code, and make sure the host still has the PLAY ONLINE screen open.'); }, 25000);
}
async function hostAccept() {
  if (NET.peers.length >= NET_MAX) { netStatus('hostStatus', 'The lobby is full.'); return; }
  const peer = hostPeer();
  try { $$('hostOut').value = await peer.acceptOffer($$('hostIn').value); }
  catch (err) { netStatus('hostStatus', 'That join code did not work. Ask them to make a new one.'); return; }
  netStatus('hostStatus', 'Reply code ready - send it back to them.');
  $$('hostIn').value = '';
}
function hostMsg(entry, m) {
  if (m.t === 'hello') { entry.name = (m.name || 'Friend').slice(0, 14); const pl = addPlayer(entry.id, entry.name); pl.name = entry.name; refreshLobby(); }
  else if (m.t === 'in') { const pl = NET.players.get(entry.id); if (pl) Object.assign(pl, { x: m.x, y: m.y, z: m.z, yaw: m.yaw, light: !!m.li, crouch: !!m.cr, got: true }); }
}
function hostStart() {
  const ids = [...NET.players.keys()];
  if (ids.length < 2) { netStatus('hostStatus', 'You need at least one friend connected.'); return; }
  NET.monsterId = NET.monPick === 'me' ? 0 : ids[Math.floor(Math.random() * ids.length)];
  const sd = Math.floor(Math.random() * 1e6) + 1;
  const a = Math.random() * Math.PI * 2, d = LEVELS[0].exitDist + Math.floor(Math.random() * 10);
  const ex = [Math.round(Math.cos(a) * d), Math.round(Math.sin(a) * d)];
  for (const pl of NET.players.values()) { pl.dead = false; pl.escaped = false; pl.got = false; pl.monster = pl.id === NET.monsterId; }
  const roster = [...NET.players.values()].map((p) => ({ id: p.id, name: p.name }));
  for (const e of NET.peers) e.peer.send({ t: 'start', seed: sd, ex, mon: NET.monsterId, roster });
  NET.roundOver = false;
  beginOnlineRound(sd, ex);
}
function hostRoundTick(dt) {
  const me = NET.players.get(NET.myId); if (me) Object.assign(me, { x: player.x, y: player.y, z: player.z, yaw: player.yaw, light: player.light, crouch: player.crouch, got: true });
  NET.graceT = Math.max(0, (NET.graceT || 0) - dt);
  const mon = NET.players.get(NET.monsterId);
  if (mon && mon.got && !NET.graceT && !NET.roundOver) {
    for (const pl of NET.players.values()) {
      if (pl.monster || pl.dead || pl.escaped || !pl.got) continue;
      if (Math.hypot(pl.x - mon.x, pl.z - mon.z) < 1.2 && Math.abs(pl.y - mon.y) < 2.5) { pl.dead = true; broadcast({ t: 'ev', k: 'caught', id: pl.id }); if (pl.id === NET.myId) caughtLocal(); }
      else if (Math.hypot(pl.x - (exitCell.i + 0.5) * L.cs, pl.z - (exitCell.j + 0.5) * L.cs) < 1.1) { pl.escaped = true; broadcast({ t: 'ev', k: 'escaped', id: pl.id }); if (pl.id === NET.myId) escapedLocal(); }
    }
    const alive = [...NET.players.values()].filter((p) => !p.monster && !p.dead && !p.escaped);
    if (!alive.length) { NET.roundOver = true; const res = [...NET.players.values()].map((p) => ({ id: p.id, name: p.name, dead: p.dead, escaped: p.escaped, monster: p.monster })); broadcast({ t: 'over', res }); showRoundEnd(res); }
  }
  NET.sendT -= dt;
  if (NET.sendT <= 0) {
    NET.sendT = 1 / 15;
    const a = [...NET.players.values()].map((p) => [p.id, r2(p.x), r2(p.y), r2(p.z), r2(p.yaw), p.light ? 1 : 0, p.crouch ? 1 : 0, p.dead ? 1 : 0, p.escaped ? 1 : 0]);
    for (const e of NET.peers) e.peer.send({ t: 'st', a }, true);
  }
}
function broadcast(m) { for (const e of NET.peers) e.peer.send(m); }
const r2 = (v) => Math.round(v * 100) / 100;

// ---- guest ----
async function joinMake() {
  NET.role = 'guest'; NET.players.clear();
  const peer = new Peer(); NET.host = peer;
  try { $$('joinOut').value = await peer.createOffer(); netStatus('joinStatus', 'Send this code to the host, then paste their reply.'); }
  catch (err) { netStatus('joinStatus', 'Could not make a code. Check your connection.'); return; }
  peer.onopen = () => { netStatus('joinStatus', 'Connected! Waiting for the host to start.'); peer.send({ t: 'hello', name: NET.name || 'Player' }); };
  peer.onclose = () => { if (NET.role === 'guest') { alert('Lost the connection to the host.'); location.reload(); } };
  peer.onmsg = guestMsg;
}
function guestMsg(m) {
  if (m.t === 'welcome') NET.myId = m.id;
  else if (m.t === 'lobby') netStatus('joinStatus', 'In the lobby: ' + m.names.join(', '));
  else if (m.t === 'start') {
    NET.players.clear(); NET.monsterId = m.mon;
    for (const r of m.roster) { const pl = addPlayer(r.id, r.name); pl.monster = r.id === m.mon; }
    NET.roundOver = false; beginOnlineRound(m.seed, m.ex);
  } else if (m.t === 'st') {
    for (const [id, x, y, z, yaw, li, cr, dd, es] of m.a) {
      const pl = NET.players.get(id) || addPlayer(id, 'Player');
      if (id === NET.myId) { pl.dead = !!dd; pl.escaped = !!es; continue; }
      Object.assign(pl, { x, y, z, yaw, light: !!li, crouch: !!cr, dead: !!dd, escaped: !!es });
    }
  } else if (m.t === 'ev') {
    const pl = NET.players.get(m.id); if (pl) { if (m.k === 'caught') pl.dead = true; else pl.escaped = true; }
    if (m.id === NET.myId) { if (m.k === 'caught') caughtLocal(); else escapedLocal(); }
    else toast(`${pl ? pl.name : 'Someone'} ${m.k === 'caught' ? 'was taken' : 'got out'}`);
  } else if (m.t === 'over') { NET.roundOver = true; showRoundEnd(m.res); }
}
function guestTick(dt) {
  NET.sendT -= dt;
  if (NET.sendT <= 0 && NET.host) {
    NET.sendT = 1 / 15;
    NET.host.send({ t: 'in', x: r2(player.x), y: r2(player.y + (player.jy || 0)), z: r2(player.z), yaw: r2(player.yaw), li: player.light ? 1 : 0, cr: player.crouch ? 1 : 0 }, true);
  }
}

// ---- round flow ----
function beginOnlineRound(sd, ex) {
  networkSession=true; document.body.classList.remove('titleScreen');
  save.elapsed=0;save.notes=[];ensureAudio(); clearAvatars();
  $$('online').hidden = true; $$('roundEnd').hidden = true; $$('menu').hidden = true;
  setupLevel(0, false, sd, ex);
  save.water = 1; save.batteries = 1; player.battery = 100; player.mind = 100;
  // the monster starts out in the rooms, well away from where the survivors wake up
  if (iAmMonster()) { player.x = (exitCell.i + 0.5) * L.cs * 0.55; player.z = (exitCell.j + 0.5) * L.cs * 0.55; }
  NET.graceT = 2.5;
  for (const pl of NET.players.values()) { pl.got = false; pl.x = player.x; pl.y = 0; pl.z = player.z; if (pl.mesh) pl.mesh.position.set(pl.x, 0, pl.z); }
  state = 'play'; NET.spectate = false;
  toast(iAmMonster() ? 'You are Bacteria. Hunt them.' : 'Find the way out before it finds you.');
  lock();
}
function caughtLocal() { if (NET.spectate) return; NET.spectate = true; sfxJumpscare(); camShake = 1.2; toast('It has you.'); }
function escapedLocal() { if (NET.spectate) return; NET.spectate = true; toast('You made it out.'); }
function showRoundEnd(res) {
  const me = res.find((r) => r.id === NET.myId) || {};
  const got = res.filter((r) => r.escaped).length, tot = res.filter((r) => !r.monster).length;
  $$('reTitle').textContent = me.monster ? (got ? 'THEY GOT AWAY' : 'YOU TOOK THEM ALL') : me.escaped ? 'YOU GOT OUT' : 'TAKEN';
  $$('reSub').textContent = `${got} of ${tot} found the way out.`;
  $$('reList').textContent = res.map((r) => `${r.name}${r.id === NET.myId ? ' (you)' : ''} - ${r.monster ? 'Bacteria' : r.escaped ? 'escaped' : 'caught'}`).join('\n');
  $$('reAgain').textContent = NET.role === 'host' ? 'NEXT ROUND' : 'Waiting for the host...';
  $$('reAgain').disabled = NET.role !== 'host';
  $$('journal').hidden=$$('note').hidden=true; $$('roundEnd').hidden = false; state = 'roundend'; unlock();
}
function netTick(dt) {
  if (!online()) return;
  if (NET.role === 'host') hostRoundTick(dt); else guestTick(dt);
  drawAvatars(dt);
  // once you are out of the round you drift above where you fell and watch
  if (NET.spectate) { camera.position.y = player.y + 2.2; }
}
function leaveOnline() {
  NET.role='off';
  for (const e of NET.peers) e.peer.close(); if (NET.host) NET.host.close(); if (NET.sig && NET.sig.close) NET.sig.close();
  clearAvatars(); NET.role = 'off'; NET.peers = []; NET.host = null; NET.players.clear(); NET.monsterId = -1; NET.spectate = false;
  $$('roundEnd').hidden = true; $$('online').hidden = true; location.reload();
}
{
  const tab = (h) => { $$('hostBox').classList.toggle('hidden', !h); $$('joinBox').classList.toggle('hidden', h); if (h) { NET.role = 'host'; NET.myId = 0; addPlayer(0, NET.name || 'Host'); refreshLobby(); hostRoom(); } else setTimeout(() => $$('joinCode').focus(), 0); };
  $$('onlineBtn').onclick = () => { $$('online').hidden = false; $$('menu').hidden = true; $$('playerName').focus(); };
  $$('onlineClose').onclick = () => {
    if(online()||NET.sig||NET.host) {leaveOnline();return;}
    $$('online').hidden=true;$$('menu').hidden=false;$$('onlineBtn').focus();
  };
  function chooseRoom(host){
    if(NET.joining)return;
    NET.name=$$('playerName').value.trim().slice(0,14)||'Player';
    $$('tabHost').classList.toggle('selected',host);
    $$('tabJoin').classList.toggle('selected',!host);
    if(!host && NET.role==='host'){
      if(NET.sig?.close)NET.sig.close(); NET.sig=null;NET.code=null;
      for(const e of NET.peers)e.peer.close();NET.peers=[];NET.players.clear();NET.role='off';
    }
    if(host && NET.role==='guest'){ NET.role='off';if(NET.host)NET.host.close();NET.host=null; if(NET.sig?.close)NET.sig.close();NET.sig=null;NET.role='off';}
    if(host && NET.role==='host')return;
    if(host){$$('roomCode').textContent='.....';netStatus('roomStatus','Making a game code…');}
    tab(host);
  }
  $$('playerName').oninput=()=>{
    NET.name=$$('playerName').value.trim()||'Player';
    if(NET.role==='host'&&NET.players.has(0)){NET.players.get(0).name=NET.name;refreshLobby();}
  };
  $$('tabHost').onclick=()=>chooseRoom(true);
  $$('tabJoin').onclick=()=>chooseRoom(false);
  $$('hostAccept').onclick = hostAccept;
  $$('roomCopy').onclick = async () => {
    if(!NET.code)return;
    try{await navigator.clipboard.writeText(NET.code);$$('roomCopy').textContent='COPIED';setTimeout(()=>$$('roomCopy').textContent='COPY',1600);}
    catch{netStatus('roomStatus','Select the code to copy it.');}
  };
  $$('joinRoom').onclick = joinRoom;
  $$('joinCode').oninput = (e) => { e.target.value = cleanCode(e.target.value); };
  $$('joinCode').onkeydown = (e) => { if (e.key === 'Enter') joinRoom(); if(e.key!=='Escape')e.stopPropagation(); };
  $$('hostCopy').onclick = () => navigator.clipboard.writeText($$('hostOut').value);
  $$('hostStart').onclick = hostStart;
  $$('monPick').onchange = (e) => { NET.monPick = e.target.value; };
  $$('joinMake').onclick = joinMake;
  $$('joinCopy').onclick = () => navigator.clipboard.writeText($$('joinOut').value);
  $$('joinGo').onclick = async () => { if (!NET.host) { netStatus('joinStatus', 'Make your join code first.'); return; } try { await NET.host.acceptAnswer($$('joinIn').value); netStatus('joinStatus', 'Connecting...'); } catch { netStatus('joinStatus', 'That reply code did not work.'); } };
  $$('reAgain').onclick = () => { if (NET.role === 'host') hostStart(); };
  $$('reQuit').onclick = leaveOnline;
}

window.__bk = { ending, setTransT: (v) => { transT = v; }, get graceT() { return graceT; }, get levelTime() { return levelTime; }, get state() { return state; }, pauseSolo, PERF, get chunkCount() { return chunks.size; }, die, get transT() { return transT; }, DIR, directorFire, get itemList() { return itemList; }, get interactTarget() { return interactTarget; }, interact, creature, devSpawnMonster, pitCell, crawlHole, inHole, collide, edge, composer, OUT, setLevelTime: (t) => { levelTime = t; }, get exitCell() { return exitCell; }, get state() { return state; }, get tallMesh() { return tallMesh; }, get pitFade() { return pitFade; }, renderer, lightPool, LAMP_U, get myBody() { return myBody; }, get armVM() { return armVM; }, flashVM, armOff, camera, water, get sitterMesh() { return sitterMesh; }, poseMonster, get hoodMesh() { return hoodMesh; }, DEV, save, exitSteps, poseTall, rigOf, get creatureMesh() { return creatureMesh; }, NET, MAT, nearestLight, get seed() { return seed; }, lightIn, open, edge, scene, losFast, giant, abyss, onBridge, get hall() { return hallCenterCell(); }, get exitCell() { return exitCell; }, get cs() { return L.cs; }, get state() { return state; }, player, creature, get LV() { return LV; }, get levelTime() { return levelTime; }, get exit() { return exitObj; }, newGame, setupLevel, get items() { return itemList; }, interact, keys, die, nextLevel, LEVELS, get lights() { return lightList.length; }, chunks };

// stir the Poolrooms water: a wake behind you as you wade, a big splash when you drop in, and drips from the ceiling far above
function stirWater(dt) {
  if(software)return;
  const on = LV === 3;
  if (on) {
    const inW = !DEV.on && floorAt(player.x, player.z) < -0.5;
    const moved = Math.hypot(player.x - wet.lx, player.z - wet.lz);
    if (inW && !wet.was) { water.splash(player.x, -0.15, player.z, 260, 4.2, 1); water.ripple(player.x, player.z, 0.25, 1.4); }
    if (inW && moved > 0.001) water.ripple(player.x, player.z, Math.min(0.02, moved * 0.03), 0.55);
    wet.was = inW; wet.lx = player.x; wet.lz = player.z;
    wet.dripT -= dt;
    if (wet.dripT <= 0) {
      wet.dripT = 0.25 + Math.random() * 0.7;
      const a = Math.random() * Math.PI * 2, d = 2 + Math.random() * 14, x = player.x + Math.cos(a) * d, z = player.z + Math.sin(a) * d;
      water.ripple(x, z, 0.05 + Math.random() * 0.05, 0.25); if (d < 7) water.splash(x, -0.15, z, 5, 1.3, 0.3);
    }
  }
  water.update(dt, player.x, player.z, on);
}
// for automated checks: jump levels and poke the creature
window.__debug = { RUNL, MOTION, poseMonster, get creatureMesh() { return creatureMesh; }, setTime: (v) => { levelTime = v; }, get levelTime() { return levelTime; }, beginLevel, GI, GIU, WEAR, GIsky: (i, j) => skylight(i, j) && !!lightIn(i, j) && !lightIn(i, j).off, PROPS, lightIn, noTitle: () => { titleT = 0; }, get alb() { return [...(surfAlb || [])]; }, houndC, MOTHS, chash, ceilHole, bigBlock, bigPit, closet, closetDoor, crawlHole, exitSteps, fdiv, BLK, get cs() { return L.cs; }, spawnCreature, creature, player, save, scene, MAT, get exitObj() { return exitObj; }, get exitCell() { return exitCell; }, devSpawnMonster, officeLayout, spawnSmiler, SMILE, get LV() { return LV; }, get state() { return state; }, ENTITIES, entityOf, entityOfMesh, meet, die, zone0, portal, rackEdge, warehouse, boilerCenter, zone2, poolZone, archEdge, poolSteps, poolCell, flooded, skylight, edge, floorAt, get DEATH() { return DEATH; }, get transT() { return transT; }, get metCard() { return metCard; } };
