// City People: skinned, animated townsfolk for Neon Bay's sidewalks.
// Characters and animations are from "City People FREE" by Denys Almaral (see CREDITS.txt), converted to
// glTF characters plus one packed animation library (int16 quaternions, baked at 15-30 fps).
import * as THREE from './vendor/three.module.js';
import { GLTFLoader } from '../lost-levels/vendor/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from '../lost-levels/vendor/utils/SkeletonUtils.js';

const BASE = 'models/people/';
// weight: how often each character turns up on the street
const CHARS = [
  { f: 'casual_Male_G', sex: 'm', w: 3 }, { f: 'casual_Female_G', sex: 'f', w: 3 },
  { f: 'casual_Male_K', sex: 'm', w: 3 }, { f: 'casual_Female_K', sex: 'f', w: 3 },
  { f: 'elder_Female_A', sex: 'f', w: 1.2, slow: true }, { f: 'little_boy_B', sex: 'm', w: 0.8, kid: true },
  { f: 'Doctor_Male_B', sex: 'm', w: 1 }, { f: 'tradesperson_man', sex: 'm', w: 1 }, { f: 'worker_Male_constructor_B', sex: 'm', w: 1 },
];
const CIV_PALETTES = ['people_pal', ...Array.from({ length: 21 }, (_, i) => `people_pal_s${i + 1}`)];
const PALETTES = [...CIV_PALETTES, 'people_pal_cop', 'people_pal_gang']; // uniforms: police navy, gang green
// natural ground speed of each walk cycle (m/s) so feet don't slide when the game sets a speed
const GAIT = { walk: 1.45, slow: 0.95, phonewalk: 1.05, jog: 2.9, run: 4.6 };
const IDLES = { m: ['idle_m1', 'idle_m2', 'phone', 'selfcheck'], f: ['idle_f1', 'idle_f2', 'phone', 'selfcheck'] };
const FUN = ['dance_afro', 'dance_hype', 'dance_river', 'warmup'];

export async function loadPeople() {
  const L = new GLTFLoader(), tl = new THREE.TextureLoader();
  const [index, bin] = await Promise.all([fetch(BASE + 'anims.index.json').then((r) => r.json()), fetch(BASE + 'anims.bin').then((r) => r.arrayBuffer())]);
  const chars = await Promise.all(CHARS.map(async (c) => {
    try { const g = await L.loadAsync(BASE + c.f + '.glb'); return { ...c, scene: g.scene }; } catch (e) { console.warn('people', c.f, e); return null; }
  }));
  const ok = chars.filter(Boolean); if (!ok.length) return null;
  const mats = PALETTES.map((n) => {
    const t = tl.load(BASE + 'palettes/' + n + '.png');
    // the converted characters keep FBX-style UVs, so the palettes load with the usual flip
    t.colorSpace = THREE.SRGBColorSpace; t.flipY = true; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.78, metalness: 0 });
  });
  // decode the packed library once into raw arrays; per character, clips keep only the bones that character has
  const bones = index.bones, per = bones.length * 4 + 3, raw = {};
  for (const [name, c] of Object.entries(index.clips)) raw[name] = { ...c, data: new Int16Array(bin, c.off, c.frames * per) };
  const clipCache = new Map();
  function clipsFor(ch) {
    if (clipCache.has(ch.f)) return clipCache.get(ch.f);
    const have = new Set(); ch.scene.traverse((o) => { if (o.isBone) have.add(o.name); });
    const out = {};
    for (const [name, c] of Object.entries(raw)) {
      const n = c.frames, times = new Float32Array(n + 1);
      for (let i = 0; i <= n; i++) times[i] = (i / n) * c.dur;
      const tracks = [];
      bones.forEach((b, j) => {
        if (!have.has(b)) return;
        const v = new Float32Array((n + 1) * 4);
        for (let i = 0; i <= n; i++) { const s = (i % n) * per + j * 4; for (let k = 0; k < 4; k++) v[i * 4 + k] = c.data[s + k] / 32767; }
        tracks.push(new THREE.QuaternionKeyframeTrack(b + '.quaternion', times, v));
      });
      if (have.has('bip_Pelvis')) {
        const v = new Float32Array((n + 1) * 3);
        for (let i = 0; i <= n; i++) { const s = (i % n) * per + bones.length * 4; for (let k = 0; k < 3; k++) v[i * 3 + k] = c.data[s + k] / 100; }
        tracks.push(new THREE.VectorKeyframeTrack('bip_Pelvis.position', times, v));
      }
      out[name] = new THREE.AnimationClip(name, c.dur, tracks);
    }
    clipCache.set(ch.f, out); return out;
  }
  const total = ok.reduce((s, c) => s + c.w, 0);
  const pickChar = () => { let r = Math.random() * total; for (const c of ok) { r -= c.w; if (r <= 0) return c; } return ok[0]; };
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const civMats = () => mats.slice(0, CIV_PALETTES.length);

  // A person: an outer group the game positions (+x forward), an inner body that tips over when knocked down.
  // opts.char / opts.palette pick a specific person (the player); otherwise someone random from the crowd
  function make(opts = {}) {
    const ch = (opts.char && ok.find((c) => c.f === opts.char)) || pickChar(), clips = clipsFor(ch), sex = ch.sex;
    const model = cloneSkinned(ch.scene), mat = opts.palette != null ? mats[PALETTES.indexOf(opts.palette)] || mats[0] : pick(civMats());
    const meshes = [];
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.material = mat; o.castShadow = true; meshes.push(o);
      // bounds from the bind pose, padded for arm swings and dances, so off-screen people are skipped
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      o.boundingSphere = o.geometry.boundingSphere.clone(); o.boundingSphere.radius *= 1.6;
    });
    // something worn on the head (a police cap, a bandana): built from where this character's head is, and
    // fixed to the head bone so it moves with every animation
    if (opts.hat && model.getObjectByName('bip_Head')) {
      const hb = model.getObjectByName('bip_Head'), info = headInfo(ch, model, hb), hat = opts.hat(info);
      if (hat) { model.updateMatrixWorld(true); const M = new THREE.Matrix4().makeTranslation(info.x, info.top, info.z); M.premultiply(new THREE.Matrix4()); 
        const L = hb.matrixWorld.clone().invert().multiply(M); L.decompose(hat.position, hat.quaternion, hat.scale); hb.add(hat); }
    }
    model.rotation.y = Math.PI / 2; // the characters face +z; Neon Bay people face +x
    if (!opts.char) model.scale.multiplyScalar(0.94 + Math.random() * 0.12);
    const body = new THREE.Group(); body.add(model);
    const mixer = new THREE.AnimationMixer(model);
    const style = ch.slow ? 'slow' : pick(['walk', 'walk', 'walk', 'slow', 'phonewalk']);
    const idle = Math.random() < 0.18 ? pick(FUN) : pick(IDLES[sex]);
    const clip = (base) => clips[base + '_' + sex] || clips[base] || clips['walk_' + sex];
    let cur = null, curName = '', acc = 0, skip = 0;
    const bones = {}; model.traverse((o) => { if (o.isBone) bones[o.name] = o; });
    const ctl = {
      kid: !!ch.kid, sex, style, idle, gait: GAIT[style], bones, meshes, shadowOn: true,
      castShadows(on) { if (on === this.shadowOn) return; this.shadowOn = on; for (const m of meshes) m.castShadow = on; },
      play(name, timeScale = 1, fade = 0.25) {
        if (name !== curName) {
          const c = /^(walk|slow|phonewalk|jog|run)$/.test(name) ? clip(name) : clips[name] || clips[idle] || clips['idle_' + sex + '1'];
          const next = mixer.clipAction(c); next.reset().play();
          if (cur) { next.crossFadeFrom(cur, fade, false); next.time = cur.time * (c.duration / Math.max(cur.getClip().duration, 1e-3)) % c.duration; }
          else next.time = Math.random() * c.duration;
          cur = next; curName = name;
        }
        cur.timeScale = timeScale;
      },
      // far-away people animate at a lower rate; it costs the most on crowded streets
      update(dt, far) {
        acc += dt;
        if (far && ++skip % 3) return;
        mixer.update(acc); acc = 0;
      },
    };
    return { body, ctl };
  }
  return { make, count: ok.length, chars: ok.map((c) => c.f) };
}
// where the top and front of a character's head are in its bind pose (model space, facing +z), from the vertices skinned to the head
const HEADS = new Map();
function headInfo(ch, model, hb) {
  if (HEADS.has(ch.f)) return HEADS.get(ch.f);
  model.updateMatrixWorld(true);
  const v = new THREE.Vector3(); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
  model.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    const bi = o.skeleton.bones.indexOf(hb); if (bi < 0) return;
    const P = o.geometry.attributes.position, SI = o.geometry.attributes.skinIndex, SW = o.geometry.attributes.skinWeight;
    for (let i = 0; i < P.count; i++) {
      let w = 0; for (let k = 0; k < 4; k++) if (SI.getComponent(i, k) === bi) w += SW.getComponent(i, k);
      if (w < 0.5) continue;
      o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld);
      x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); z0 = Math.min(z0, v.z); z1 = Math.max(z1, v.z);
    }
  });
  const info = x1 < x0 ? { x: 0, top: 1.7, z: 0, front: 0.1, r: 0.1, h: 0.22 } : { x: (x0 + x1) / 2, top: y1, z: (z0 + z1) / 2, front: z1 - (z0 + z1) / 2, r: Math.max(x1 - x0, z1 - z0) / 2, h: y1 - y0 };
  HEADS.set(ch.f, info); return info;
}
