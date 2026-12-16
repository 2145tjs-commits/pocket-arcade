// Stormfall's soldiers: a rigged character driven by Mixamo motion capture (idle, walk, run, jump), with both arms
// solved onto the weapon every frame (two-bone IK), so the hands stay on the grip and fore-end and can travel to the
// magazine, a belt pouch, the bolt or the pump. Reloads, shots (kick, slide, flash, ejected cases) and weapon swaps are
// animated here, per weapon. Positions use metres; the character faces -z.
import * as THREE from './vendor/three.module.js';
import { clone as cloneSkinned } from '../lost-levels/vendor/utils/SkeletonUtils.js';
import { casingMesh } from './guns.js';

const bk = (n) => n.replace(/[^A-Za-z0-9_]/g, '');
const B = (n) => 'mixamorig' + n;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (t) => t * t * (3 - 2 * t);
const ramp = (u, a, b) => smooth(clamp((u - a) / (b - a), 0, 1));
const win = (u, a, b, c, d) => ramp(u, a, b) * (1 - ramp(u, c, d)); // rises a..b, falls c..d

/* ---------- clips: keep rotations only, and turn the hips track to suit this skeleton ---------- */
const parentWorldQ = (root, name) => { root.updateMatrixWorld(true); const n = root.getObjectByName(name); const q = new THREE.Quaternion(); if (n && n.parent) n.parent.getWorldQuaternion(q); return q; };
export function prepClips(clips, src) {
  const out = {}, qt = parentWorldQ(src, 'mixamorigHips');
  for (const [k, v] of Object.entries(clips)) {
    if (!v || !v.clip) continue;
    const fix = qt.clone().invert().multiply(parentWorldQ(v.scene, 'mixamorigHips'));
    const tracks = v.clip.tracks.filter((t) => t.name.endsWith('.quaternion')).map((t) => {
      if (!t.name.startsWith('mixamorigHips.')) return t;
      const vals = t.values.slice(), q = new THREE.Quaternion();
      for (let i = 0; i < vals.length; i += 4) { q.fromArray(vals, i); q.premultiply(fix); q.toArray(vals, i); }
      return new THREE.QuaternionKeyframeTrack(t.name, t.times, vals);
    });
    out[k] = new THREE.AnimationClip(k, v.clip.duration, tracks);
  }
  return out;
}

/* ---------- skins: the armour plates, the cloth, the stripes and the visor repainted, with optional patterns ---------- */
// a: armour, b: cloth, c: stripes, v: visor, pat: 0 plain, 1 camo, 2 tiger stripes, 3 digital camo, 4 two-tone split; p1/p2: pattern colours
export const SKINS = {
  ranger:   { name: 'Ranger',        a: '#d9b48c', b: '#4b5a36', c: '#b02a22', v: '#5a6e7a' },
  volt:     { name: 'Volt',          a: '#ffd21f', b: '#1d1d24', c: '#00b8ff', v: '#1a1a1a' },
  coral:    { name: 'Coral',         a: '#ff7d6b', b: '#2a4a7a', c: '#ffffff', v: '#7fd8ff' },
  midnight: { name: 'Midnight',      a: '#3a3550', b: '#15151f', c: '#a855f7', v: '#c08cff' },
  frost:    { name: 'Frost',         a: '#eef4fa', b: '#8fa6bd', c: '#3ab8ff', v: '#9fe2ff' },
  ember:    { name: 'Ember',         a: '#c0392b', b: '#2b2b2b', c: '#ff9f1a', v: '#ffb347' },
  woodland: { name: 'Woodland Camo', a: '#6b7a44', b: '#3a3324', c: '#2a2a20', v: '#3a4a3a', pat: 1, p1: '#4a5530', p2: '#2e2a1e' },
  desert:   { name: 'Desert Camo',   a: '#d6c08e', b: '#8a7350', c: '#6a4a2a', v: '#c8a060', pat: 1, p1: '#b89868', p2: '#8a6a44' },
  urban:    { name: 'Urban Camo',    a: '#9aa0a8', b: '#2e3238', c: '#e8e8e8', v: '#40505c', pat: 3, p1: '#6c727a', p2: '#3e4248' },
  tiger:    { name: 'Tiger',         a: '#f08a1c', b: '#1a1a1a', c: '#ffffff', v: '#2a2a2a', pat: 2, p1: '#1a1410', p2: '#1a1410' },
  arctic:   { name: 'Arctic Camo',   a: '#f2f5f8', b: '#d8dee4', c: '#2a3a4a', v: '#6a8aa0', pat: 3, p1: '#c8d0d8', p2: '#8e9aa6' },
  toxic:    { name: 'Toxic',         a: '#8cff2e', b: '#111511', c: '#111511', v: '#c8ff40' },
  cobalt:   { name: 'Cobalt',        a: '#2f6fd8', b: '#4a4e56', c: '#ff8a1c', v: '#ffb060' },
  gold:     { name: 'Gold Rush',     a: '#e8b83a', b: '#2a2416', c: '#ffffff', v: '#ffd970' },
  sakura:   { name: 'Sakura',        a: '#ffb7cf', b: '#f4f0ee', c: '#e0507a', v: '#ff8fb0' },
  jester:   { name: 'Jester',        a: '#7b2fd0', b: '#1d1d24', c: '#38e070', v: '#38e070', pat: 4, p1: '#38e070', p2: '#38e070' },
  phantom:  { name: 'Phantom',       a: '#1c1e22', b: '#0e0f12', c: '#ff2d55', v: '#ff2d55' },
  marine:   { name: 'Marine',        a: '#2ea8a0', b: '#1f3c52', c: '#ffd34a', v: '#ffd34a' },
};
export const BOT_SKINS = Object.keys(SKINS);
const SKIN_GLSL = `
  {
    vec3 lc = diffuseColor.rgb, sc = pow(max(lc, vec3(0.0)), vec3(1.0 / 2.2));
    float mx = max(sc.r, max(sc.g, sc.b)), mn = min(sc.r, min(sc.g, sc.b)), dl = mx - mn, sat = mx > 0.0 ? dl / mx : 0.0, h = 0.0;
    if (dl > 1e-4) { if (mx == sc.r) h = mod((sc.g - sc.b) / dl, 6.0); else if (mx == sc.g) h = (sc.b - sc.r) / dl + 2.0; else h = (sc.r - sc.g) / dl + 4.0; }
    h *= 60.0;
    float armor = smoothstep(0.36, 0.5, mx) * step(6.0, h) * (1.0 - smoothstep(48.0, 60.0, h)) * smoothstep(0.1, 0.2, sat) * (1.0 - smoothstep(0.72, 0.86, sat));
    float cloth = step(55.0, h) * (1.0 - step(160.0, h)) * smoothstep(0.08, 0.16, sat) * (1.0 - smoothstep(0.45, 0.6, mx)) * smoothstep(0.08, 0.14, mx);
    float stripe = (1.0 - step(14.0, h) + step(340.0, h)) * smoothstep(0.42, 0.6, sat) * smoothstep(0.22, 0.36, mx);
    float lm = dot(lc, vec3(0.2126, 0.7152, 0.0722));
    vec3 A = uSkinA;
    if (uSkinPat > 0.5) {
      vec2 q = vMapUv * 11.0;
      float n;
      if (uSkinPat > 3.5) n = step(0.5, fract(vMapUv.x * 3.0)) * 0.8 + 0.1;
      else if (uSkinPat > 2.5) { vec2 g = floor(vMapUv * 90.0); n = 0.6 * skinNoise(g * 0.11) + 0.4 * skinNoise(g * 0.37 + 7.0); }
      else if (uSkinPat > 1.5) n = 0.5 + 0.5 * sin(vMapUv.x * 70.0 + 4.0 * skinNoise(q * 0.7) + 2.0 * skinNoise(q * 2.3));
      else n = 0.65 * skinNoise(q) + 0.35 * skinNoise(q * 2.7 + 3.1);
      if (uSkinPat > 1.5 && uSkinPat < 2.5) A = mix(uSkinA, uSkinP1, smoothstep(0.78, 0.84, n));
      else A = mix(mix(uSkinA, uSkinP1, smoothstep(0.46, 0.5, n)), uSkinP2, smoothstep(0.62, 0.66, n));
    }
    lc = mix(lc, A * clamp(lm / 0.46, 0.25, 1.35), armor);
    lc = mix(lc, uSkinB * clamp(lm / 0.065, 0.3, 1.6), cloth * (1.0 - armor));
    lc = mix(lc, uSkinC * clamp(lm / 0.09, 0.4, 1.4), stripe * (1.0 - armor));
    diffuseColor.rgb = lc;
  }`;
function applySkin(m, sk) {
  const u = { uSkinA: { value: new THREE.Color(sk.a) }, uSkinB: { value: new THREE.Color(sk.b) }, uSkinC: { value: new THREE.Color(sk.c) },
    uSkinP1: { value: new THREE.Color(sk.p1 || sk.a) }, uSkinP2: { value: new THREE.Color(sk.p2 || sk.a) }, uSkinPat: { value: sk.pat || 0 } };
  m.color.setRGB(1, 1, 1);
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = 'uniform vec3 uSkinA, uSkinB, uSkinC, uSkinP1, uSkinP2; uniform float uSkinPat;\nfloat skinHash(vec2 p){return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);}\nfloat skinNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(skinHash(i),skinHash(i+vec2(1,0)),f.x),mix(skinHash(i+vec2(0,1)),skinHash(i+vec2(1,1)),f.x),f.y);}\n'
      + sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n#ifdef USE_MAP' + SKIN_GLSL + '\n#endif');
  };
  m.customProgramCacheKey = () => 'stormfallSkin';
}

/* ---------- building one soldier ---------- */
export function buildSoldier(src, clips, { height = 1.85, tint = null, tintK = 0.14, skin = null } = {}) {
  const root = new THREE.Group();
  const s = cloneSkinned(src), bones = {}, mats = [];
  s.traverse((o) => {
    if (o.isBone) bones[bk(o.name)] = o;
    if (o.isMesh) {
      o.frustumCulled = false; o.castShadow = true; o.receiveShadow = true;
      const m = o.material = o.material.clone(); mats.push(m);
      const sk = skin && SKINS[skin];
      if (/visor/i.test(m.name)) { m.metalness = 0.85; m.roughness = 0.12; if (sk) m.color.set(sk.v).lerp(new THREE.Color(1, 1, 1), 0.25); }
      else { m.roughness = 0.72; m.metalness = 0.05; if (sk) { applySkin(m, sk); if (skin === 'gold') { m.metalness = 0.55; m.roughness = 0.35; } } else if (tint) m.color.copy(new THREE.Color(1, 1, 1).lerp(new THREE.Color(tint), tintK)); }
    }
  });
  s.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(s), k = height / (box.max.y - box.min.y);
  s.scale.multiplyScalar(k); s.updateMatrixWorld(true);
  const b2 = new THREE.Box3().setFromObject(s), hp = new THREE.Vector3(); (bones.mixamorigHips || s).getWorldPosition(hp);
  s.position.x -= hp.x; s.position.z -= hp.z; s.position.y -= b2.min.y;
  const pivot = new THREE.Group(); pivot.rotation.y = Math.PI; pivot.add(s); root.add(pivot); // the model faces +z; players face -z
  root.updateMatrixWorld(true);
  const inv = new THREE.Quaternion(); s.getWorldQuaternion(inv).invert();
  const rest = {};
  for (const [n, bn] of Object.entries(bones)) { const wq = new THREE.Quaternion(); bn.getWorldQuaternion(wq); rest[n] = { q: bn.quaternion.clone(), mq: inv.clone().multiply(wq) }; }
  const mixer = new THREE.AnimationMixer(s), acts = {};
  for (const n of ['idle', 'walk', 'run', 'jump']) if (clips[n]) { const a = mixer.clipAction(clips[n]); a.play(); a.setEffectiveWeight(n === 'idle' ? 1 : 0); acts[n] = a; }
  const R = { root, model: s, pivot, bones, rest, mixer, acts, height, mats, low: 0, cr: 0, land: 0, airT: 0, lean: 0, fw: 0, sjw: 0, dive: 0, bank: 0, emo: 0, gun: null, gunId: null, holder: new THREE.Group(), held: 'pick', equipT: 1, shotAt: -9, lastShot: -9, lowReady: 0, jumpW: 0, rocketGone: false, ejected: -9, dropped: false, flash: null };
  return R;
}

/* ---------- bone helpers ---------- */
const _ax = new THREE.Vector3(), _q = new THREE.Quaternion(), _qi = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _pq = new THREE.Quaternion();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _e2 = new THREE.Vector3(), _f = new THREE.Vector3(), _g = new THREE.Vector3();
const bone = (R, n) => R.bones[bk(B(n))];
// rest pose, then turns about the model's own axes (x across the shoulders, y up, z forward): used for fingers
function turn(R, name, rx, ry, rz) {
  const n = bk(B(name)), bn = R.bones[n]; if (!bn) return; const rs = R.rest[n];
  bn.quaternion.copy(rs.q); _qi.copy(rs.mq).invert();
  for (const [ang, x, y, z] of [[ry, 0, 1, 0], [rz, 0, 0, 1], [rx, 1, 0, 0]]) { if (!ang) continue; _ax.set(x, y, z).applyQuaternion(_qi); bn.quaternion.multiply(_q.setFromAxisAngle(_ax, ang)); }
}
function curlHand(R, side, k = 1, thumb = 1) {
  const sg = side === 'Right' ? 1 : -1;
  for (const f of ['Index', 'Middle', 'Ring', 'Pinky']) {
    const spread = { Index: -0.08, Middle: 0, Ring: 0.06, Pinky: 0.12 }[f] * sg;
    turn(R, side + 'Hand' + f + '1', 0, spread, sg * 1.0 * k);
    turn(R, side + 'Hand' + f + '2', 0, 0, sg * 1.25 * k);
    turn(R, side + 'Hand' + f + '3', 0, 0, sg * 0.9 * k);
  }
  turn(R, side + 'HandThumb1', 0, sg * 0.5 * thumb, sg * 0.3 * thumb);
  turn(R, side + 'HandThumb2', 0, sg * 0.45 * thumb, 0);
  turn(R, side + 'HandThumb3', 0, sg * 0.4 * thumb, 0);
}
// turn a bone (in world space) so that `fromW` (a point it carries) heads towards `toW`
function aimBone(bn, fromW, toW) {
  bn.getWorldPosition(_a); _b.subVectors(fromW, _a).normalize(); _c.subVectors(toW, _a).normalize();
  if (_b.lengthSq() < 1e-8 || _c.lengthSq() < 1e-8) return;
  _q.setFromUnitVectors(_b, _c); bn.getWorldQuaternion(_q2); _q2.premultiply(_q);
  bn.parent.getWorldQuaternion(_pq); bn.quaternion.copy(_pq.invert().multiply(_q2)); bn.updateMatrixWorld(true);
}
// rotate a bone in world space about an axis
function spinBone(bn, axisW, ang) {
  if (!bn || !ang) return; bn.getWorldQuaternion(_q2); _q2.premultiply(_q.setFromAxisAngle(axisW, ang));
  bn.parent.getWorldQuaternion(_pq); bn.quaternion.copy(_pq.invert().multiply(_q2)); bn.updateMatrixWorld(true);
}
// two-bone IK: shoulder-elbow-wrist reaches `target`, the elbow bending towards `pole`
const _t = new THREE.Vector3(), _el = new THREE.Vector3(), _wr = new THREE.Vector3();
function reach(R, side, target, pole) {
  const up = bone(R, side + 'Arm'), lo = bone(R, side + 'ForeArm'), hd = bone(R, side + 'Hand'); if (!up || !lo || !hd) return;
  up.getWorldPosition(_a); lo.getWorldPosition(_el); hd.getWorldPosition(_wr);
  const l1 = _a.distanceTo(_el), l2 = _el.distanceTo(_wr);
  _d.subVectors(target, _a); const dist = clamp(_d.length(), Math.abs(l1 - l2) + 1e-3, (l1 + l2) * 0.999); _d.normalize();
  const ca = clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1), sa = Math.sqrt(1 - ca * ca);
  _e2.subVectors(pole, _a); _e2.addScaledVector(_d, -_e2.dot(_d)); if (_e2.lengthSq() < 1e-8) _e2.set(0, -1, 0); _e2.normalize();
  _t.copy(_a).addScaledVector(_d, ca * l1).addScaledVector(_e2, sa * l1); // where the elbow goes
  aimBone(up, _el, _t);
  hd.getWorldPosition(_wr); _f.copy(_a).addScaledVector(_d, dist);
  aimBone(lo, _wr, _f);
}
// point the hand's fingers along `dirW`, the palm turned towards `palmW`
const _m3 = new THREE.Matrix4(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
function orientHand(R, side, dirW, palmW) {
  const hd = bone(R, side + 'Hand'), mid = bone(R, side + 'HandMiddle1'), idx = bone(R, side + 'HandIndex1'), pk = bone(R, side + 'HandPinky1'); if (!hd || !mid) return;
  // the hand's current finger direction and palm side, from its child bones
  hd.getWorldPosition(_a); mid.getWorldPosition(_b); _y.subVectors(_b, _a).normalize();
  if (idx && pk) { idx.getWorldPosition(_c); pk.getWorldPosition(_d); _x.subVectors(_c, _d).normalize(); } else _x.set(1, 0, 0);
  _z.crossVectors(_x, _y).normalize(); _x.crossVectors(_y, _z).normalize();
  const cur = new THREE.Quaternion().setFromRotationMatrix(_m3.makeBasis(_x, _y, _z));
  // wanted: fingers along dirW, the palm (which faces _z for the right hand and -_z for the left) towards palmW
  const sg = side === 'Right' ? 1 : -1;
  _y.copy(dirW).normalize(); _z.copy(palmW).multiplyScalar(sg); _z.addScaledVector(_y, -_z.dot(_y)).normalize(); _x.crossVectors(_y, _z).normalize();
  const want = new THREE.Quaternion().setFromRotationMatrix(_m3.makeBasis(_x, _y, _z));
  _q.copy(want).multiply(cur.invert());
  hd.getWorldQuaternion(_q2); _q2.premultiply(_q); hd.parent.getWorldQuaternion(_pq); hd.quaternion.copy(_pq.invert().multiply(_q2)); hd.updateMatrixWorld(true);
}

/* ---------- loose bits: dropped magazines, spent cases ---------- */
const debris = [];
export function spawnDebris(scene, obj, pos, quat, vel, floor, ttl = 3, spin = 8) {
  if (debris.length > 70) { const d = debris.shift(); d.obj.parent && d.obj.parent.remove(d.obj); }
  obj.position.copy(pos); if (quat) obj.quaternion.copy(quat); obj.visible = true; scene.add(obj);
  debris.push({ obj, v: vel.clone(), w: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(spin), floor, t: 0, ttl, s0: obj.scale.x });
}
const _dq = new THREE.Quaternion(), _de = new THREE.Euler();
export function updateDebris(dt) {
  for (let i = debris.length - 1; i >= 0; i--) {
    const d = debris[i], o = d.obj; d.t += dt;
    d.v.y -= 9.8 * dt; o.position.addScaledVector(d.v, dt);
    if (o.position.y < d.floor + 0.01) { o.position.y = d.floor + 0.01; if (d.v.y < 0) d.v.y *= -0.28; d.v.x *= 0.55; d.v.z *= 0.55; d.w.multiplyScalar(0.5); }
    o.quaternion.multiply(_dq.setFromEuler(_de.set(d.w.x * dt, d.w.y * dt, d.w.z * dt)));
    if (d.t > d.ttl - 0.5) o.scale.setScalar(d.s0 * Math.max(0.01, (d.ttl - d.t) / 0.5));
    if (d.t > d.ttl) { o.parent && o.parent.remove(o); debris.splice(i, 1); }
  }
}
export function clearDebris() { for (const d of debris) d.obj.parent && d.obj.parent.remove(d.obj); debris.length = 0; }

/* ---------- muzzle flash ---------- */
let flashTex = null;
export function makeFlash() {
  if (!flashTex) {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,250,220,1)'); gr.addColorStop(0.25, 'rgba(255,200,90,0.9)'); gr.addColorStop(1, 'rgba(255,120,20,0)');
    g.fillStyle = gr; g.beginPath(); for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2, r = k % 2 ? 22 : 64; g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); } g.fill();
    flashTex = new THREE.CanvasTexture(c); flashTex.colorSpace = THREE.SRGBColorSpace;
  }
  const mat = new THREE.MeshBasicMaterial({ map: flashTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const g = new THREE.Group();
  const front = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), mat); g.add(front);
  for (const r of [0, Math.PI / 2]) { const side = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.3), mat); side.rotation.set(Math.PI / 2, 0, r); side.position.z = -0.12; g.add(side); }
  g.visible = false; return g;
}

/* ---------- holding and swapping ---------- */
// kind: 'gun' (with a gun object from buildGun), 'pick', 'heal'
export function setHeld(R, key, gun) {
  if (R.gun) { R.gun.parent && R.gun.parent.remove(R.gun); R.gun = null; }
  R.held = key; R.equipT = 0; R.dropped = false; R.rocketGone = false;
  if (gun) {
    R.gun = gun; R.gunId = gun.userData.id; R.root.parent && R.root.parent.add(gun);
    R.parts = {}; gun.traverse((o) => { if (['mag', 'slide', 'handle', 'pump', 'bolt', 'rocket', 'shell', 'round'].includes(o.name)) R.parts[o.name] = o; });
    R.inner = gun.children[0];
    R.flash = makeFlash(); const mz = gun.userData.pts.muzzle; R.flash.position.fromArray(mz); gun.add(R.flash);
  } else R.gunId = null;
}

/* ---------- reload and firing scripts, per weapon ---------- */
// left hand targets come as ['g', [x,y,z]] in the gun's frame or ['b', [x,y,z]] in the body's frame (from the hips)
const POUCH = ['b', [-0.17, -0.02, -0.1]], BACK = ['b', [0.16, 0.55, 0.18]], CHEST = ['b', [-0.05, 0.25, -0.2]];
const off = (p, dx, dy, dz) => ['g', [p[0] + dx, p[1] + dy, p[2] + dz]];
export function reloadScript(id, u, P) {
  const r = { L: null, R: null, tilt: [0, 0, 0, 0, 0], mag: 'in', handle: 0, slide: 0, pump: 0, boltUp: 0, boltBack: 0, held: null, rocket: 'in' };
  const fore = ['g', P.fore], well = P.well;
  if (id === 'ar' || id === 'smg') {
    r.L = [[0, fore], [0.1, off(well, 0, -0.03, 0)], [0.22, off(well, -0.02, -0.2, 0)], [0.38, POUCH], [0.48, POUCH], [0.64, off(well, 0, -0.16, 0)], [0.72, off(well, 0, -0.04, 0)], [0.8, off(P.handle, -0.02, 0.02, 0)], [0.86, off(P.handle, -0.02, 0.02, 0.07)], [0.93, fore], [1, fore]];
    r.mag = u < 0.1 ? 'in' : u < 0.22 ? 'hand' : u < 0.48 ? 'gone' : u < 0.72 ? 'hand' : 'in';
    r.handle = ramp(u, 0.8, 0.86) * (1 - ramp(u, 0.865, 0.89));
    const w = win(u, 0.03, 0.12, 0.84, 0.95); r.tilt = [0.22 * w, 0.18 * w, 0.42 * w, -0.05 * w, 0.06 * w];
  } else if (id === 'pistol') {
    r.L = [[0, fore], [0.1, fore], [0.3, POUCH], [0.4, POUCH], [0.58, off(well, 0, -0.12, 0)], [0.66, off(well, 0, -0.02, 0)], [0.76, off(P.handle, -0.01, 0.0, 0.02)], [0.82, off(P.handle, -0.01, 0.0, 0.06)], [0.9, fore], [1, fore]];
    r.mag = u < 0.12 ? 'in' : u < 0.4 ? 'gone' : u < 0.66 ? 'hand' : 'in';
    r.slide = ramp(u, 0.76, 0.82) * (1 - ramp(u, 0.83, 0.85));
    const w = win(u, 0.02, 0.1, 0.86, 0.96); r.tilt = [0.35 * w, 0.2 * w, -0.25 * w, -0.06 * w, 0.12 * w];
  } else if (id === 'shotgun') {
    r.L = [[0, fore]]; for (let k = 0; k < 4; k++) { const a = 0.08 + k * 0.185; r.L.push([a, POUCH], [a + 0.09, off(well, 0, -0.06, 0)], [a + 0.13, off(well, 0, -0.01, 0)], [a + 0.16, off(well, 0, -0.04, 0)]); }
    r.L.push([0.86, fore], [1, fore]);
    for (let k = 0; k < 4; k++) { const a = 0.08 + k * 0.185; if (u > a + 0.02 && u < a + 0.13) r.held = 'shell'; }
    r.pump = ramp(u, 0.88, 0.91) * (1 - ramp(u, 0.92, 0.95));
    const w = win(u, 0.03, 0.1, 0.84, 0.92); r.tilt = [0.12 * w, 0.15 * w, -0.65 * w, -0.06 * w, 0.06 * w];
  } else if (id === 'sniper') {
    r.R = [[0, ['g', [0, 0, 0]]], [0.1, ['h']], [0.6, ['h']], [0.78, ['h']], [0.88, ['g', [0, 0, 0]]], [1, ['g', [0, 0, 0]]]];
    r.boltUp = ramp(u, 0.1, 0.16) * (1 - ramp(u, 0.7, 0.76)); r.boltBack = ramp(u, 0.16, 0.24) * (1 - ramp(u, 0.62, 0.7));
    r.L = [[0, fore], [0.24, fore], [0.36, POUCH], [0.42, POUCH], [0.54, off(P.well, 0.0, 0.06, 0)], [0.6, ['g', P.well]], [0.7, fore], [1, fore]];
    if (u > 0.42 && u < 0.6) r.held = 'round';
    const w = win(u, 0.02, 0.1, 0.85, 0.95); r.tilt = [0.1 * w, 0.1 * w, 0.28 * w, -0.03 * w, 0.05 * w];
  } else if (id === 'rocket') {
    r.L = [[0, fore], [0.15, BACK], [0.3, BACK], [0.5, off(P.well, 0, 0, -0.3)], [0.62, ['g', P.well]], [0.75, fore], [1, fore]];
    r.rocket = u < 0.3 ? 'gone' : u < 0.62 ? 'hand' : 'in';
    const w = win(u, 0.03, 0.15, 0.78, 0.92); r.tilt = [-0.45 * w, 0.1 * w, 0, -0.1 * w, -0.06 * w];
  }
  return r;
}
// after a shot: pump the shotgun, work the sniper's bolt
export function shotScript(id, s) {
  const r = { pump: 0, boltUp: 0, boltBack: 0, R: null, ejectAt: id === 'shotgun' ? 0.4 : id === 'sniper' ? 0.62 : 0 };
  if (id === 'shotgun') { r.pump = ramp(s, 0.2, 0.36) * (1 - ramp(s, 0.42, 0.56)); }
  if (id === 'sniper' && s > 0.25 && s < 1.4) {
    const v = (s - 0.25) / 1.1;
    r.boltUp = ramp(v, 0.18, 0.3) * (1 - ramp(v, 0.66, 0.76)); r.boltBack = ramp(v, 0.3, 0.45) * (1 - ramp(v, 0.52, 0.64));
    r.R = [[0, ['g', [0, 0, 0]]], [0.18, ['h']], [0.76, ['h']], [0.92, ['g', [0, 0, 0]]], [1, ['g', [0, 0, 0]]]]; r.v = v;
  }
  return r;
}
export const KICK = { pistol: [0.045, 0.14], smg: [0.018, 0.04], ar: [0.028, 0.06], shotgun: [0.07, 0.2], sniper: [0.08, 0.16], rocket: [0.05, 0.08] };
export const CASE = { pistol: 'small', smg: 'small', ar: 'small', sniper: 'big', shotgun: 'shell' };

/* ---------- the per-frame pose ---------- */
const _Q = new THREE.Quaternion(), _Qy = new THREE.Quaternion(), _E = new THREE.Euler(), _gp = new THREE.Vector3(), _sh = new THREE.Vector3(), _hips = new THREE.Vector3();
const _lt = new THREE.Vector3(), _rt = new THREE.Vector3(), _pole = new THREE.Vector3(), _right = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _fw = new THREE.Vector3();
const _tmp = new THREE.Vector3(), _tq = new THREE.Quaternion();
function sampleKeys(keys, u, resolve, out) {
  let i = 0; while (i < keys.length - 1 && keys[i + 1][0] <= u) i++;
  const a = keys[i], b = keys[Math.min(i + 1, keys.length - 1)];
  resolve(a[1], _a); resolve(b[1], _b);
  const k = b[0] > a[0] ? smooth(clamp((u - a[0]) / (b[0] - a[0]), 0, 1)) : 0;
  return out.copy(_a).lerp(_b, k);
}
/* o: { x, y, z, yaw, pitch, dt, t, speed, air, jumpT, sprint, aiming, dead, deadT, reloadU (-1 if not reloading), shotAt, swingK (-1 or 0..1), using, scene } */
export function poseSoldier(R, o) {
  const dt = Math.min(0.1, o.dt), root = R.root, ek = 1 - Math.exp(-6 * dt);
  // which way the legs are going, relative to where the body faces (before the mixer, so the clips can run backwards)
  const yaw = o.yaw, vx = o.vx || 0, vz = o.vz || 0, hsp = Math.hypot(vx, vz);
  const fwv = -vx * Math.sin(yaw) - vz * Math.cos(yaw), sdv = vx * Math.cos(yaw) - vz * Math.sin(yaw);
  const moving = hsp > 0.6 && !o.air && !o.fly && !o.dead;
  let theta = moving ? Math.atan2(sdv, fwv) : 0; const back = moving && Math.abs(theta) > 1.75; if (back) theta -= Math.sign(theta) * Math.PI;
  R.low += (clamp(theta, -1.1, 1.1) - R.low) * (1 - Math.exp(-10 * dt));
  R.cr += ((o.crouch && !o.air ? 1 : 0) - R.cr) * (1 - Math.exp(-12 * dt));
  if (o.air && !o.fly) R.airT += dt; else { if (R.airT > 0.15) R.land = clamp(R.airT * 1.5, 0.35, 1); R.airT = 0; }
  R.land = Math.max(0, R.land - dt * 3.2);
  R.sjw += ((o.air && !o.fly && o.sjump ? 1 : 0) - R.sjw) * (1 - Math.exp(-10 * dt));
  R.emo += ((o.emote ? 1 : 0) - R.emo) * (1 - Math.exp(-8 * dt));
  root.position.set(o.x, o.y, o.z); root.rotation.set(0, o.yaw, 0); root.scale.setScalar(1);
  if (o.dead) return poseDeath(R, o, dt);
  if (R.glow) { for (const m of R.mats) if (m.emissive) m.emissive.setRGB(0, 0, 0); R.glow = false; }
  // body animation: idle / walk / run by speed, the jump clip in the air (skydiving and gliding start from the idle pose)
  const A = R.acts, amp = o.fly ? 0 : clamp(o.speed / 7.5, 0, 1), dir = back ? -1 : 1;
  const wIdle = Math.max(0, 1 - amp * 2.2), wRun = Math.max(0, (amp - 0.6) / 0.4), wWalk = Math.max(0, 1 - wIdle - wRun);
  R.jumpW += ((o.air && !o.fly ? 1 : 0) - R.jumpW) * (1 - Math.exp(-12 * dt));
  if (A.idle) A.idle.setEffectiveWeight(wIdle * (1 - R.jumpW));
  if (A.walk) { A.walk.setEffectiveWeight(wWalk * (1 - R.jumpW)); A.walk.timeScale = dir * (0.75 + amp * 0.6) * (1 - R.cr * 0.3); }
  if (A.run) { A.run.setEffectiveWeight(wRun * (1 - R.jumpW)); A.run.timeScale = dir * (0.8 + amp * 0.3); }
  if (A.jump) { A.jump.setEffectiveWeight(R.jumpW); if (o.air) { A.jump.paused = true; A.jump.time = Math.min(A.jump.getClip().duration, 0.6 + Math.max(0, o.jumpT) * 0.95); } }
  R.mixer.update(dt);
  R.skyK = (R.skyK || 0) + ((o.fly === 'sky' ? 1 : 0) - (R.skyK || 0)) * ek;
  R.glideK = (R.glideK || 0) + ((o.fly === 'glide' ? 1 : 0) - (R.glideK || 0)) * ek;
  if (o.fly) { poseFlying(R, o, dt); return; }
  const bend = Math.max(R.cr, R.land * 0.75, o.mantle ? 0 : 0);
  root.position.y -= 0.37 * bend + (R.emo > 0.01 ? Math.abs(Math.sin(o.t * Math.PI * 2.2)) * 0.06 * R.emo : 0);
  root.updateMatrixWorld(true);

  _Qy.setFromAxisAngle(_up, o.yaw);
  _right.set(1, 0, 0).applyQuaternion(_Qy); _fw.set(0, 0, -1).applyQuaternion(_Qy);
  // legs face the way you move, the chest keeps facing your aim
  spinBone(bone(R, 'Hips'), _up, -R.low);
  for (const [n, k] of [['Spine', 0.35], ['Spine1', 0.3], ['Spine2', 0.35]]) spinBone(bone(R, n), _up, R.low * k);
  // lean into turns and strafes, forward when sprinting or crouched, back when hit
  R.lean += (clamp(-(o.yawRate || 0) * hsp * 0.012 + sdv * 0.012, -0.22, 0.22) - R.lean) * (1 - Math.exp(-8 * dt));
  R.fw += ((o.sprint ? 0.16 : 0) + (back ? -0.05 : 0) + (o.slope || 0) * 0.12 - R.fw) * (1 - Math.exp(-6 * dt));
  spinBone(bone(R, 'Hips'), _fw, R.lean);
  spinBone(bone(R, 'Spine'), _right, -R.fw - bend * 0.32 + (o.flinch || 0) * 0.28);
  spinBone(bone(R, 'Head'), _fw, (o.flinch || 0) * 0.22 * (R.fdir || 1));
  if (o.flinch > 0.95) R.fdir = Math.random() < 0.5 ? -1 : 1;
  // crouching and landing: knees bend, hips sink, feet stay flat
  if (bend > 0.01) for (const sd of ['Left', 'Right']) { spinBone(bone(R, sd + 'UpLeg'), _right, 1.0 * bend); spinBone(bone(R, sd + 'Leg'), _right, -1.9 * bend); spinBone(bone(R, sd + 'Foot'), _right, 0.9 * bend); }
  // a sprint jump tucks the legs and drives forward
  if (R.sjw > 0.01) { spinBone(bone(R, 'RightUpLeg'), _right, 0.95 * R.sjw); spinBone(bone(R, 'LeftUpLeg'), _right, 0.25 * R.sjw); for (const sd of ['Left', 'Right']) spinBone(bone(R, sd + 'Leg'), _right, -1.25 * R.sjw); spinBone(bone(R, 'Spine1'), _right, -0.2 * R.sjw); }
  if (o.mantle) { poseMantle(R, o); return; }
  if (R.emo > 0.05) { poseEmote(R, o); return; }

  const toBody = (p, out) => { bone(R, 'Hips').getWorldPosition(_hips); return out.set(p[0], p[1], p[2]).applyQuaternion(_Qy).add(_hips); };
  const gun = R.gun, armed = !!gun;
  const pitch = clamp(o.pitch || 0, -1.2, 1.2);
  // chest and head follow where they look
  const chestShare = armed ? 0.55 : 0.25;
  for (const [n, k] of [['Spine', 0.3], ['Spine1', 0.3], ['Spine2', 0.4]]) spinBone(bone(R, n), _right, pitch * chestShare * k);
  for (const [n, k] of [['Neck', 0.4], ['Head', 0.6]]) spinBone(bone(R, n), _right, pitch * (1 - chestShare) * k);

  R.equipT = Math.min(1, R.equipT + dt / 0.35);
  R.holder.visible = !armed;
  if (!armed) return poseHands(R, o, pitch);

  const id = R.gunId, P = gun.userData.pts;
  gun.visible = true;
  // where the gun sits: the stock in the right shoulder pocket (the pistol held out in front, the launcher on the shoulder)
  R.lowReady += ((o.sprint && !o.aiming && o.reloadU < 0 ? 1 : 0) - R.lowReady) * (1 - Math.exp(-8 * dt));
  _Q.setFromEuler(_E.set(pitch, o.yaw, 0, 'YXZ'));
  bone(R, 'RightArm').getWorldPosition(_sh);
  const ts = o.t - R.shotAt, rl = o.reloadU >= 0 ? reloadScript(id, o.reloadU, P) : null, ss = !rl && ts >= 0 && ts < 1.6 ? shotScript(id, ts) : null;
  const kick = KICK[id] || KICK.ar, kk = ts >= 0 ? Math.exp(-ts * 16) * (1 - Math.exp(-ts * 90)) : 0;
  const e = 1 - smooth(R.equipT), tl = rl ? rl.tilt : [0, 0, 0, 0, 0], lr = R.lowReady;
  _tq.setFromEuler(_E.set(tl[0] + kick[1] * kk - e * 1.0 - lr * 0.55, tl[1] + lr * 0.45, tl[2], 'YXZ'));
  gun.quaternion.copy(_Q).multiply(_tq);
  if (id === 'pistol') { bone(R, 'Spine2').getWorldPosition(_gp); _gp.add(_tmp.set(0.03, o.aiming ? 0.2 : 0.14, -0.4).applyQuaternion(_Q)); }
  else {
    const pocket = id === 'rocket' ? _tmp.set(-0.01, 0.06, 0.02) : _tmp.set(o.aiming ? -0.08 : -0.06, o.aiming ? -0.02 : -0.045, -0.02);
    _gp.copy(_sh).add(pocket.applyQuaternion(_Q));
    _gp.sub(_tmp.fromArray(P.butt).applyQuaternion(gun.quaternion));
  }
  _gp.add(_tmp.set(0, tl[3] - e * 0.22 - lr * 0.06, tl[4] + kick[0] * kk).applyQuaternion(_Q));
  gun.position.copy(_gp); gun.updateMatrixWorld(true);

  // moving parts
  const pt = R.parts, ho = (n) => pt[n] && pt[n].userData.home;
  const slideBack = (rl ? rl.slide : 0) + (id === 'pistol' && ts >= 0 && ts < 0.12 ? win(ts, 0, 0.025, 0.03, 0.1) : 0);
  if (pt.slide) pt.slide.position.set(ho('slide')[0], ho('slide')[1], ho('slide')[2] + slideBack * 0.035);
  if (pt.handle) pt.handle.position.set(ho('handle')[0], ho('handle')[1], ho('handle')[2] + (rl ? rl.handle : 0) * 0.07);
  const pump = (rl ? rl.pump : 0) + (ss ? ss.pump : 0);
  if (pt.pump) pt.pump.position.set(ho('pump')[0], ho('pump')[1], ho('pump')[2] + pump * 0.09);
  const bUp = rl ? rl.boltUp : ss ? ss.boltUp : 0, bBack = rl ? rl.boltBack : ss ? ss.boltBack : 0;
  if (pt.bolt) { pt.bolt.position.set(ho('bolt')[0], ho('bolt')[1], ho('bolt')[2] + bBack * 0.09); pt.bolt.rotation.z = bUp * 1.2; }
  gun.updateMatrixWorld(true);
  const handlePt = (out) => { // the bolt knob / slide rear, wherever it is now
    out.fromArray(P.handle || [0, 0, 0]);
    if (id === 'sniper') { out.z += bBack * 0.09 * (gun.userData.scale || 1); out.y += bUp * 0.03; out.x -= bUp * 0.02; }
    if (id === 'pistol') out.z += slideBack * 0.035;
    return gun.localToWorld(out);
  };
  const resolve = (spec, out) => spec[0] === 'g' ? gun.localToWorld(out.fromArray(spec[1])) : spec[0] === 'h' ? handlePt(out) : toBody(spec[1], out);

  // hand targets
  if (rl && rl.L) sampleKeys(rl.L, o.reloadU, resolve, _lt); else gun.localToWorld(_lt.fromArray(P.fore));
  if (id === 'shotgun') { const pz = pump * 0.09; if (!rl || o.reloadU > 0.85) _lt.add(_tmp.set(0, 0, pz).applyQuaternion(gun.quaternion)); }
  const rKeys = rl && rl.R ? [rl.R, o.reloadU] : ss && ss.R ? [ss.R, ss.v] : null;
  if (rKeys) sampleKeys(rKeys[0], rKeys[1], resolve, _rt); else gun.localToWorld(_rt.set(0, 0, 0));
  // the wrist sits a little behind and above where the palm grips
  _rt.add(_tmp.set(0.012, 0.03, 0.055).applyQuaternion(gun.quaternion));
  if (!rl || rl.L === null) _lt.add(_tmp.set(-0.02, -0.035, 0.03).applyQuaternion(gun.quaternion));
  else _lt.add(_tmp.set(-0.02, -0.03, 0.03).applyQuaternion(gun.quaternion));

  _pole.copy(_sh).addScaledVector(_up, -0.8).addScaledVector(_right, 0.55).addScaledVector(_fw, -0.25);
  reach(R, 'Right', _rt, _pole);
  bone(R, 'LeftArm').getWorldPosition(_c);
  _pole.copy(_c).addScaledVector(_up, -0.9).addScaledVector(_right, -0.45).addScaledVector(_fw, 0.1);
  reach(R, 'Left', _lt, _pole);
  // hands: right fingers wrap the grip; the left cups the fore-end (or grabs whatever it is carrying)
  orientHand(R, 'Right', _tmp.set(-0.55, -0.45, -0.7).applyQuaternion(gun.quaternion), _c.set(-1, 0, 0).applyQuaternion(gun.quaternion));
  if (!rl) orientHand(R, 'Left', _tmp.set(0.35, 0.2, -0.9).applyQuaternion(gun.quaternion), _c.set(0, 1, 0).applyQuaternion(gun.quaternion));
  curlHand(R, 'Right', id === 'sniper' && (bUp > 0.05 || bBack > 0.05) ? 0.6 : 1);
  curlHand(R, 'Left', rl ? 0.8 : 0.75);

  // things in the left hand: the magazine, a shell, a round, the rocket
  const lh = bone(R, 'LeftHand'), lhw = lh.getWorldPosition(_g).add(_tmp.set(0.0, -0.03, -0.04).applyQuaternion(_Qy));
  const putInHand = (obj) => { obj.visible = true; R.inner.worldToLocal(obj.position.copy(lhw)); };
  if (pt.mag) {
    const st = rl ? rl.mag : 'in';
    if (st === 'in') { pt.mag.visible = true; pt.mag.position.fromArray(ho('mag')); }
    else if (st === 'hand') putInHand(pt.mag);
    else {
      if (!R.dropped && o.scene) { // the empty magazine falls to the ground
        R.dropped = true; const m = pt.mag.clone(); pt.mag.updateMatrixWorld(true); pt.mag.getWorldPosition(_a); pt.mag.getWorldQuaternion(_q2);
        m.scale.setScalar(gun.userData.scale || 1); spawnDebris(o.scene, m, _a, _q2, _tmp.set(0, -0.5, 0).addScaledVector(_fw, 0.3), o.y, 4, 4);
      }
      pt.mag.visible = false;
    }
  }
  if (!rl) R.dropped = false;
  for (const n of ['shell', 'round']) if (pt[n]) { if (rl && rl.held === n) putInHand(pt[n]); else pt[n].visible = false; }
  if (pt.rocket) {
    if (ts >= 0 && ts < 0.2 && !rl) R.rocketGone = true;
    const st = rl ? rl.rocket : R.rocketGone ? 'gone' : 'in';
    if (rl && st === 'in') R.rocketGone = false;
    if (st === 'in') { pt.rocket.visible = true; pt.rocket.position.fromArray(ho('rocket')); }
    else if (st === 'hand') putInHand(pt.rocket); else pt.rocket.visible = false;
  }
  // flash and spent cases
  if (R.flash) { R.flash.visible = ts >= 0 && ts < 0.05; if (R.flash.visible) R.flash.rotation.z = Math.random() * 3; R.flash.scale.setScalar(id === 'shotgun' || id === 'sniper' ? 1.6 : id === 'smg' ? 0.8 : 1.1); }
  const ej = ss ? (id === 'shotgun' ? ts > 0.4 : id === 'sniper' ? ss.v > 0.42 : ts > 0.01) : false;
  if (ej && R.ejected !== R.shotAt && CASE[id] && o.scene) {
    R.ejected = R.shotAt; const c = casingMesh(CASE[id]); gun.localToWorld(_a.fromArray(P.eject || [0.02, 0.1, -0.1]));
    _b.set(1.6 + Math.random(), 1.4 + Math.random() * 0.8, 0.3).applyQuaternion(gun.quaternion);
    spawnDebris(o.scene, c, _a, gun.quaternion, _b, o.y, 1.6, 22);
  }
}
// no gun: the pickaxe or a heal item in the right hand
// skydiving: belly down, back arched, arms and legs spread wide.  gliding: hanging upright from the glider's two bars
const _pv = new THREE.Vector3(), _lp = new THREE.Vector3();
function poseFlying(R, o, dt) {
  const root = R.root, sk = R.skyK, gk = R.glideK, t = o.t, sway = Math.sin(t * 2.1) * 0.04;
  // look down to dive head-first and fast; turning banks the body (and the glider)
  const dk = clamp((-(o.pitch || 0) - 0.15) / 0.7, 0, 1) * (sk > gk ? 1 : 0);
  R.dive += (dk - R.dive) * (1 - Math.exp(-4 * dt));
  R.bank += (clamp(-(o.yawRate || 0) * 0.32, -0.6, 0.6) - R.bank) * (1 - Math.exp(-4 * dt));
  const hs = clamp(Math.hypot(o.vx || 0, o.vz || 0) / 15, 0, 1);
  const tilt = sk * (1.25 + R.dive * 0.42) + gk * (0.1 + sway + hs * 0.12);
  _Qy.setFromAxisAngle(_up, o.yaw); _Q.setFromAxisAngle(_ax.set(1, 0, 0), -tilt);
  _ax.set(0, sk, gk).normalize(); _q.setFromAxisAngle(_ax, R.bank * (sk * 0.9 + gk * 0.75));
  root.quaternion.copy(_Qy).multiply(_Q).multiply(_q);
  // tip the body over about the hips, so the character stays where the game puts it
  _pv.set(0, 1, 0).applyQuaternion(root.quaternion);
  root.position.set(o.x, o.y + 1, o.z).sub(_pv);
  root.updateMatrixWorld(true);
  _right.set(1, 0, 0).applyQuaternion(root.quaternion); _fw.set(0, 0, -1).applyQuaternion(root.quaternion);
  const fl = (k, f) => Math.sin(t * f + k) * (0.6 + hs * 0.6); // wind flutter
  // legs: spread and bent back in freefall (together and straight in a dive), kicking slowly under the glider
  for (const [side, sg, ph] of [['Left', -1, 0], ['Right', 1, 2.1]]) {
    const kick = Math.sin(t * 2.4 + ph) * 0.16;
    spinBone(bone(R, side + 'UpLeg'), _fw, sg * (sk * 0.42 * (1 - R.dive * 0.85) + gk * 0.06));
    spinBone(bone(R, side + 'UpLeg'), _right, sk * 0.25 * (1 - R.dive) + gk * (0.18 + sg * sway * 2 + kick) + sk * fl(ph, 17) * 0.03);
    spinBone(bone(R, side + 'Leg'), _right, -(sk * 0.95 * (1 - R.dive * 0.75) + gk * (0.35 - kick * 0.8)) + sk * fl(ph + 1, 19) * 0.05);
    spinBone(bone(R, side + 'Foot'), _right, sk * 0.4 * R.dive);
  }
  spinBone(bone(R, 'Spine1'), _right, -sk * 0.18 * (1 - R.dive)); spinBone(bone(R, 'Spine'), _fw, R.bank * 0.3 * gk);
  spinBone(bone(R, 'Head'), _right, sk * (0.75 - R.dive * 0.35)); spinBone(bone(R, 'Head'), _up, Math.sin(t * 0.7) * 0.25 * sk);
  // arms: spread with the forearms up in freefall, swept back along the body in a dive, up on the bars when gliding
  for (const [side, sg, ph] of [['Left', -1, 0], ['Right', 1, 1.3]]) {
    if (gk > sk) _lp.set(sg * 0.3 + R.bank * 0.04, 1.66, 0.02);
    else _lp.set(sg * (0.72 - R.dive * 0.42), 1.62 - R.dive * 0.72, 0.22 - R.dive * 0.12 + fl(ph, 23) * 0.012);
    root.localToWorld(_lp);
    bone(R, side + 'Arm').getWorldPosition(_sh);
    _pole.copy(_sh).addScaledVector(_right, sg * 0.6).addScaledVector(_fw, gk > sk ? -0.3 : -0.6 + R.dive * 0.4);
    reach(R, side, _lp, _pole);
    spinBone(bone(R, side + 'Hand'), _fw, sk * fl(ph + 2, 27) * 0.12);
    curlHand(R, side, gk > sk ? 1 : 0.25);
  }
  R.holder.visible = false;
  if (R.gun) R.gun.visible = false;
}
// eliminated: knees buckle, the body pitches over, then it is digitised and beamed up
function poseDeath(R, o, dt) {
  const A = R.acts, T = o.deadT, root = R.root;
  for (const n in A) A[n].setEffectiveWeight(n === 'idle' ? 1 : 0);
  R.mixer.update(dt);
  if (R.dsgn === undefined || T < 0.05) R.dsgn = Math.random() < 0.5 ? -1 : 1;
  const kneel = ramp(T, 0, 0.32), fall = ramp(T, 0.32, 0.9), dig = ramp(T, 1.35, 2.55);
  root.rotation.set(-fall * 1.38, o.yaw, fall * 0.22 * R.dsgn, 'YXZ');
  root.position.y = o.y - kneel * 0.42 * (1 - fall) + fall * 0.06 + dig * dig * 1.6;
  root.scale.set(1 - dig * 0.7, 1 + dig * 0.5, 1 - dig * 0.7);
  root.updateMatrixWorld(true);
  _right.set(1, 0, 0).applyQuaternion(root.quaternion); _fw.set(0, 0, -1).applyQuaternion(root.quaternion);
  for (const [sd, sg] of [['Left', -1], ['Right', 1]]) {
    spinBone(bone(R, sd + 'UpLeg'), _right, 1.25 * kneel * (1 - fall * 0.7) + (sg === R.dsgn ? 0.25 : 0) * fall);
    spinBone(bone(R, sd + 'Leg'), _right, -1.9 * kneel * (1 - fall * 0.55));
    bone(R, sd + 'Arm').getWorldPosition(_sh);
    _lp.set(sg * (0.42 + fall * 0.25), 1.0 - kneel * 0.2 + fall * 0.35, -0.12 - fall * 0.35); root.localToWorld(_lp);
    _pole.copy(_sh).addScaledVector(_right, sg * 0.5).addScaledVector(_up, -0.5);
    reach(R, sd, _lp, _pole); curlHand(R, sd, 0.35);
  }
  spinBone(bone(R, 'Spine'), _right, -0.45 * kneel); spinBone(bone(R, 'Head'), _right, -0.55 * kneel + fall * 0.2); spinBone(bone(R, 'Head'), _up, fall * 0.6 * R.dsgn);
  if (dig > 0) { R.glow = true; const g = Math.min(2.5, dig * 3), f = 0.6 + 0.4 * Math.sin(T * 40); for (const m of R.mats) if (m.emissive) m.emissive.setRGB(0.15 * g * f, 0.75 * g * f, 1.0 * g * f); }
  if (R.gun) R.gun.visible = false; R.holder.visible = false;
}
// climbing onto a ledge: both hands on the edge and a knee up; a sprint vault: one hand down, legs swung through
function poseMantle(R, o) {
  const root = R.root, M = o.mantle, k = M.k !== undefined ? M.k : (o.t * 3.2) % 1;
  if (R.gun) R.gun.visible = false; R.holder.visible = false;
  const top = M.top !== undefined ? clamp(M.top - o.y, 0.1, 2.3) + 0.04 : 0.95;
  if (M.vault) {
    const sw = Math.sin(clamp(k, 0, 1) * Math.PI);
    spinBone(bone(R, 'Hips'), _fw, 0.5 * sw); spinBone(bone(R, 'Spine'), _right, -0.3 * sw);
    for (const sd of ['Left', 'Right']) { spinBone(bone(R, sd + 'UpLeg'), _right, 1.35 * sw); spinBone(bone(R, sd + 'UpLeg'), _fw, 0.45 * sw); spinBone(bone(R, sd + 'Leg'), _right, -1.1 * sw); }
    bone(R, 'LeftArm').getWorldPosition(_sh); _lp.set(-0.22, top, -0.42); root.localToWorld(_lp);
    _pole.copy(_sh).addScaledVector(_right, -0.6).addScaledVector(_fw, -0.3); reach(R, 'Left', _lp, _pole); curlHand(R, 'Left', 0.2);
    bone(R, 'RightArm').getWorldPosition(_sh); _lp.set(0.62, 1.45 + sw * 0.15, -0.05); root.localToWorld(_lp);
    _pole.copy(_sh).addScaledVector(_up, -0.6).addScaledVector(_right, 0.4); reach(R, 'Right', _lp, _pole); curlHand(R, 'Right', 0.5);
    return;
  }
  const up = 1 - ramp(k, 0.55, 1);
  spinBone(bone(R, 'Spine'), _right, -0.5 * up); spinBone(bone(R, 'Head'), _right, 0.35 * up);
  spinBone(bone(R, 'RightUpLeg'), _right, 1.45 * win(k, 0, 0.25, 0.75, 1)); spinBone(bone(R, 'RightLeg'), _right, -1.8 * win(k, 0, 0.25, 0.75, 1));
  spinBone(bone(R, 'LeftUpLeg'), _right, -0.25 * up + 0.9 * win(k, 0.45, 0.7, 0.85, 1)); spinBone(bone(R, 'LeftLeg'), _right, -0.6 * up - 1.2 * win(k, 0.45, 0.7, 0.85, 1));
  for (const [sd, sg] of [['Left', -1], ['Right', 1]]) {
    bone(R, sd + 'Arm').getWorldPosition(_sh); _lp.set(sg * 0.27, Math.max(0.55, top), -0.42 + (1 - up) * 0.15); root.localToWorld(_lp);
    _pole.copy(_sh).addScaledVector(_right, sg * 0.55).addScaledVector(_up, -0.3).addScaledVector(_fw, -0.3); reach(R, sd, _lp, _pole);
    orientHand(R, sd, _fw, _g.copy(_up).negate()); curlHand(R, sd, 0.35);
  }
}
// the victory dance
function poseEmote(R, o) {
  const root = R.root, t = o.t, e = R.emo, b = Math.sin(t * Math.PI * 2.2), s2 = Math.sin(t * Math.PI * 1.1);
  if (R.gun) R.gun.visible = false; R.holder.visible = false;
  spinBone(bone(R, 'Hips'), _fw, s2 * 0.16 * e); spinBone(bone(R, 'Spine1'), _up, s2 * 0.35 * e); spinBone(bone(R, 'Head'), _right, Math.abs(b) * 0.18 * e - 0.05);
  for (const [sd, sg, ph] of [['Left', -1, 0], ['Right', 1, Math.PI]]) {
    const kb = Math.max(0, Math.sin(t * Math.PI * 1.1 + ph)) * 0.5 * e;
    spinBone(bone(R, sd + 'UpLeg'), _right, kb); spinBone(bone(R, sd + 'Leg'), _right, -kb * 1.6);
    const w = Math.sin(t * Math.PI * 1.1 + ph);
    _lp.set(sg * (0.2 + 0.32 * (w * 0.5 + 0.5)) - s2 * 0.18, 1.25 + 0.5 * (w * 0.5 + 0.5), -0.25 + 0.1 * w); root.localToWorld(_lp);
    bone(R, sd + 'Arm').getWorldPosition(_sh); _pole.copy(_sh).addScaledVector(_right, sg * 0.6).addScaledVector(_up, -0.4);
    reach(R, sd, _lp, _pole); curlHand(R, sd, 0.6);
  }
}
function poseHands(R, o, pitch) {
  const hp = (x, y, z, out) => out.set(x, y, z).applyQuaternion(_Qy).add(R.root.position);
  bone(R, 'RightArm').getWorldPosition(_sh);
  let target = null, ang = -0.5;
  if (R.held === 'pick') {
    const k = o.swingK;
    if (k >= 0) { // wind up over the shoulder, then swing down and across
      const up = [0.32, 1.72, 0.12], hit = [0.05, 0.95, -0.62], rest = [0.26, 1.12, -0.32];
      const t1 = clamp(k / 0.35, 0, 1), t2 = clamp((k - 0.35) / 0.25, 0, 1), t3 = clamp((k - 0.6) / 0.4, 0, 1);
      const p = k < 0.35 ? lerp3(rest, up, smooth(t1)) : k < 0.6 ? lerp3(up, hit, t2 * t2) : lerp3(hit, rest, smooth(t3));
      target = hp(p[0], p[1], p[2], _rt); ang = k < 0.35 ? -0.5 + smooth(t1) * 2.0 : k < 0.6 ? 1.5 - t2 * t2 * 3.4 : -1.9 + smooth(t3) * 1.4;
    } else target = hp(0.26, 1.08, -0.3, _rt);
  } else { target = hp(0.16, o.using ? 1.45 : 1.15, o.using ? -0.22 : -0.34, _rt); ang = 0; }
  if (target) {
    _pole.copy(_sh).addScaledVector(_up, -0.8).addScaledVector(_right, 0.5);
    reach(R, 'Right', target, _pole);
    curlHand(R, 'Right', 1);
  }
  const hd = bone(R, 'RightHand'); hd.getWorldPosition(_a);
  R.holder.position.copy(_a); R.holder.rotation.set(R.held === 'pick' ? ang + 1.1 : pitch * 0.5, o.yaw, 0, 'YXZ');
}
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export function noteShot(R, t) { R.shotAt = t; }
