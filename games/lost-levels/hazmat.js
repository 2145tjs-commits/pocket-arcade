// The hazmat suit player model: other survivors in online games, and your own body when you look down.
// The rig is a standard humanoid one with no animations, so walking, crouching and holding the light are posed in code.
import * as THREE from './vendor/three.module.js';
import { clone as cloneSkinned } from './vendor/utils/SkeletonUtils.js';

const bk = (n) => n.replace(/[^A-Za-z0-9_]/g, '');
const B = (n) => 'mixamorig' + n;
const HOLD_X = 1, CURL = 1, THUMB = 1;
const JUMP_FROM = 0.6, JUMP_RATE = 0.95; // seconds into the Jumping clip where the feet leave the floor, and how fast to play through the air
const lerp1 = (a, b, t) => a + (b - a) * t;
export const SUIT_H = 1.08; // the game's scale: eyes at 0.95

export function buildHazmat(src, { local = false, height = SUIT_H, tint = null } = {}) {
  const g = new THREE.Group();
  const s = cloneSkinned(src);
  const bones = {};
  s.traverse((o) => {
    if (o.isBone) bones[bk(o.name)] = o;
    if (o.isMesh) {
      o.frustumCulled = false;
      const m = o.material = o.material.clone();
      if (m.name === 'suit_nbc_glass') { m.transparent = true; m.opacity = 0.55; m.roughness = 0.04; m.metalness = 0.6; m.color.setRGB(0.04, 0.05, 0.05); m.depthWrite = false; }
      else { m.roughness = m.name === 'suit_nbc_gasmask' ? 0.45 : 0.62; m.metalness = 0; m.transparent = false; m.alphaTest = 0; }
      if (m.map && m.name !== 'suit_nbc_glass') {
        m.emissiveMap = m.map; m.emissive = new THREE.Color(0, 0, 0); m.userData.ambientLit = true;
        m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\t{ vec3 wn = normalize((vec4(normal, 0.0) * viewMatrix).xyz); totalEmissiveRadiance *= 0.25 + 0.75 * smoothstep(-0.6, 0.9, wn.y); }'); };
        m.customProgramCacheKey = () => 'suit-sky-1';
      } // the rooms' light is baked, so the suit gets matching ambient light
      if (tint && m.name === 'suit_nbc_body') m.color.set(tint);
      if (local && (m.name === 'suit_nbc_glass' || m.name === 'suit_nbc_gasmask')) o.visible = false; // your own visor and mask would sit in front of the camera
      o.userData.noShadow = local; // your own body would block the flashlight
    }
  });
  s.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(s), k = height / (box.max.y - box.min.y);
  s.scale.setScalar(k); s.updateMatrixWorld(true);
  const b2 = new THREE.Box3().setFromObject(s);
  // centre on the hips, not the box (the T-pose arms and the tank on its back would pull the box off-centre)
  const hp = new THREE.Vector3(); (bones[bk(B('Hips'))] || s).getWorldPosition(hp);
  s.position.set(-hp.x, -b2.min.y, -hp.z);
  const pivot = new THREE.Group(); pivot.rotation.y = Math.PI; pivot.add(s); // the model faces +z, avatars here face -z
  g.add(pivot);
  s.updateMatrixWorld(true);
  const inv = new THREE.Quaternion(); s.getWorldQuaternion(inv).invert();
  const rest = {};
  for (const [n, bn] of Object.entries(bones)) { const wq = new THREE.Quaternion(); bn.getWorldQuaternion(wq); rest[n] = { q: bn.quaternion.clone(), mq: inv.clone().multiply(wq) }; }
  g.rig = { bones, rest, pivot, root: s };
  if (local) { const h = bones[bk(B('Head'))]; if (h) h.userData.hide = true; }
  g.userData.hazmat = true; g.userData.height = height;
  return g;
}

const _ax = new THREE.Vector3(), _q = new THREE.Quaternion(), _qi = new THREE.Quaternion();
// set a bone back to rest, then turn it about the model's axes: x runs across the shoulders, y is up, z points forward
function turn(R, name, rx, ry, rz) {
  const n = bk(B(name)), bn = R.bones[n]; if (!bn) return; const rs = R.rest[n];
  bn.quaternion.copy(rs.q); _qi.copy(rs.mq).invert();
  for (const [ang, x, y, z] of [[ry, 0, 1, 0], [rz, 0, 0, 1], [rx, 1, 0, 0]]) {
    if (!ang) continue; _ax.set(x, y, z).applyQuaternion(_qi); bn.quaternion.multiply(_q.setFromAxisAngle(_ax, ang));
  }
}

// o: { phase (walk cycle), amp (0 standing .. 1 running), crouch (0..1), light (holding the flashlight up), pitch (where they look), t }
// Mixamo animations (idle, walk, run) on the suit's rig: only bone rotations are used, so they fit this character's size
let CLIPS = null;
// clips: { name: { clip, scene } }; suitSrc: the suit's scene. The animation files' skeleton sits under a root that is
// turned differently from the suit's, so the hips track is turned by the difference to stand the suit up
const parentWorldQ = (root, name) => { root.updateMatrixWorld(true); const n = root.getObjectByName(name); const q = new THREE.Quaternion(); if (n && n.parent) n.parent.getWorldQuaternion(q); return q; };
export function setSuitClips(clips, suitSrc) {
  CLIPS = {};
  const qt = parentWorldQ(suitSrc, 'mixamorigHips');
  for (const [k, v] of Object.entries(clips)) {
    if (!v || !v.clip) continue;
    const fix = qt.clone().invert().multiply(parentWorldQ(v.scene, 'mixamorigHips'));
    const tracks = v.clip.tracks.filter((t) => t.name.endsWith('.quaternion')).map((t) => { // drop movement and scale: the game moves the body itself
      if (!t.name.startsWith('mixamorigHips.')) return t;
      const vals = t.values.slice(), q = new THREE.Quaternion();
      for (let i = 0; i < vals.length; i += 4) { q.fromArray(vals, i); q.premultiply(fix); q.toArray(vals, i); }
      return new THREE.QuaternionKeyframeTrack(t.name, t.times, vals);
    });
    CLIPS[k] = new THREE.AnimationClip(k, v.clip.duration, tracks);
  }
}
export function getSuitClips() { return CLIPS; }
function ensureMixer(m) {
  if (m.mixer || !CLIPS || !CLIPS.walk) return m.mixer;
  m.mixer = new THREE.AnimationMixer(m.rig.root);
  m.acts = {};
  for (const k of ['idle', 'walk', 'run', 'cidle', 'cwalk', 'jump']) if (CLIPS[k]) { const a = m.mixer.clipAction(CLIPS[k]); a.play(); a.setEffectiveWeight(k === 'idle' ? 1 : 0); m.acts[k] = a; }
  return m.mixer;
}
export function poseHazmat(m, o) {
  const R = m.rig; if (!R) return;
  if (!m.userData.armOnly && ensureMixer(m) && ((o.crouch || 0) < 0.4 || (CLIPS.cidle && CLIPS.cwalk))) { animatedPose(m, o); return; }
  const ph = o.phase || 0, amp = o.amp || 0, cr = o.crouch || 0, t = o.t || 0, s = Math.sin(ph), c = Math.cos(ph);
  const breathe = Math.sin(t * 1.6) * 0.025;
  // hips bob and sway with each step, and drop when crouching
  const hips = R.bones[bk(B('Hips'))];
  if (hips) { turn(R, 'Hips', 0.08 * amp + cr * 0.35, s * 0.12 * amp, 0); }
  turn(R, 'Spine', -0.04 * amp + breathe * 0.4 + cr * 0.25, -s * 0.1 * amp, 0);
  turn(R, 'Spine1', breathe * 0.5, -s * 0.06 * amp, 0);
  turn(R, 'Spine2', -(o.pitch || 0) * 0.15 + breathe * 0.4, 0, 0);
  turn(R, 'Neck', -(o.pitch || 0) * 0.3, 0, 0);
  turn(R, 'Head', -(o.pitch || 0) * 0.45, 0, 0);
  // legs: swing forward and back, the knee folding as the foot passes under the body
  for (const [sd, side] of [[1, 'Left'], [-1, 'Right']]) {
    const sw = s * sd * 0.55 * amp, lift = Math.max(0, -c * sd) * 0.9 * amp;
    turn(R, side + 'UpLeg', -sw - lift * 0.35 - cr * 1.25, 0, 0);
    turn(R, side + 'Leg', lift + cr * 2.0, 0, 0);
    turn(R, side + 'Foot', -lift * 0.3 + sw * 0.25 - cr * 0.7, 0, 0);
  }
  // arms: down from the T-pose to the sides, swinging opposite to the legs; the right one holds the light out in front
  for (const [sd, side] of [[1, 'Left'], [-1, 'Right']]) {
    const holding = side === 'Right' && o.light;
    const swing = s * sd * 0.45 * amp;
    if (holding) {
      turn(R, side + 'Shoulder', 0, 0, 0);
      turn(R, side + 'Arm', 0, HOLD_X * 1.3, -sd * (0.3 - (o.pitch || 0) * 0.9)); // forward and in, aimed where they look
      turn(R, side + 'ForeArm', 0, HOLD_X * 0.35, 0);
      turn(R, side + 'Hand', 0, 0, 0);
      curlRightHand(R);
    } else {
      turn(R, side + 'Arm', swing, 0, -sd * 1.22);
      turn(R, side + 'ForeArm', 0, -sd * (0.25 + Math.max(0, swing * sd) * 0.6), 0);
      turn(R, side + 'Hand', 0, 0, sd * 0.1);
    }
  }
  // your own body: fold the head away so it never covers the camera
  const h = R.bones[bk(B('Head'))]; if (h && h.userData.hide) h.scale.setScalar(0.001);
}
// your own suit: 'first' draws nothing but still casts your shadow; 'third' draws all of it
export function setBodyMode(m, mode) {
  if (m.userData.mode === mode) return; m.userData.mode = mode;
  // first person: the torso and legs stay, the head and arms fold away (your arm in view is drawn on its own)
  const first = mode === 'first';
  m.traverse((o) => {
    if (!o.isMesh) return;
    const mt = o.material, glass = mt.name === 'suit_nbc_glass';
    o.visible = !(first && (glass || mt.name === 'suit_nbc_gasmask'));
    mt.colorWrite = true; mt.depthWrite = !glass;
    o.castShadow = !glass; o.receiveShadow = true; o.userData.noShadow = true;
  });
  for (const n of ['Neck', 'LeftShoulder', 'RightShoulder']) { const bn = m.rig.bones[bk(B(n))]; if (bn) { bn.scale.setScalar(first ? 1e-3 : 1); bn.userData.fold = first; } }
  const h = m.rig.bones[bk(B('Head'))]; if (h) { h.userData.hide = false; h.scale.setScalar(1); }
}
// first person: keep only the right arm. Bones are folded away by scaling them to nothing, and each child that should stay
// gets the opposite scale, so the chain from the hips to the right hand stays full size while everything else collapses
export function makeArmOnly(m) {
  const b = m.rig.bones, S = (n, k) => { const bn = b[bk(B(n))]; if (bn) { bn.scale.setScalar(k); bn.userData.keepScale = k; } };
  S('Hips', 1e-3); S('Spine', 1e3); S('Spine2', 1e-3); S('RightShoulder', 1e3);
  S('LeftUpLeg', 1e-3); S('RightUpLeg', 1e-3); S('LeftShoulder', 1e-3); S('Neck', 1e-3);
  m.userData.armOnly = true;
  m.traverse((o) => { if (o.isMesh) { o.userData.noShadow = true; o.castShadow = false; o.receiveShadow = false; if (o.material.name === 'suit_nbc_glass' || o.material.name === 'suit_nbc_gasmask') o.visible = false; } });
}
// the arm held out holding the light; lift: 0 lowered .. 1 raised
export function poseArm(m, lift, t) {
  const R = m.rig;
  turn(R, 'RightArm', 0, HOLD_X * 1.3, 0.05 - lift * 0.25);
  turn(R, 'RightForeArm', 0, HOLD_X * 0.25, -0.12);
  turn(R, 'RightHand', 0.05 * Math.sin(t * 1.3), 0, 0);
  curlRightHand(R);
  for (const [n, k] of Object.entries(R.bones)) if (k.userData.keepScale) k.scale.setScalar(k.userData.keepScale);
}
// fingers wrapped round the flashlight's grip, thumb across the top
export function curlRightHand(R, k = 1) {
  for (const f of ['Index', 'Middle', 'Ring', 'Pinky']) {
    const spread = { Index: -0.08, Middle: 0, Ring: 0.06, Pinky: 0.12 }[f];
    turn(R, 'RightHand' + f + '1', 0, spread, CURL * 1.0 * k);
    turn(R, 'RightHand' + f + '2', 0, 0, CURL * 1.25 * k);
    turn(R, 'RightHand' + f + '3', 0, 0, CURL * 0.9 * k);
  }
  turn(R, 'RightHandThumb1', 0, THUMB * 0.5 * k, CURL * 0.3 * k);
  turn(R, 'RightHandThumb2', 0, THUMB * 0.45 * k, 0);
  turn(R, 'RightHandThumb3', 0, THUMB * 0.4 * k, 0);
}
export function shoulderPos(m, out) { const sb = m.rig.bones[bk(B('RightArm'))]; return sb ? sb.getWorldPosition(out) : null; }
// blend idle, walk and run by speed, keep the steps in time with how fast they move, then hold the flashlight on top
function animatedPose(m, o) {
  const R = m.rig, amp = Math.min(1, o.amp || 0), dt = Math.min(0.1, o.dt || 1 / 60);
  const A = m.acts, c = (A.cidle && A.cwalk) ? Math.min(1, Math.max(0, o.crouch || 0)) : 0;
  const wIdle = Math.max(0, 1 - amp * 2.2), wRun = Math.max(0, (amp - 0.6) / 0.4), wWalk = Math.max(0, 1 - wIdle - wRun);
  const cMove = Math.min(1, amp * 3); // crouching moves slowly, so even a little speed means the crouch walk
  if (A.idle) A.idle.setEffectiveWeight(wIdle * (1 - c));
  if (A.walk) { A.walk.setEffectiveWeight(wWalk * (1 - c)); A.walk.timeScale = 0.75 + amp * 0.6; }
  if (A.run) { A.run.setEffectiveWeight(wRun * (1 - c)); A.run.timeScale = 0.8 + amp * 0.3; }
  if (A.cidle) A.cidle.setEffectiveWeight(c * (1 - cMove));
  if (A.cwalk) { A.cwalk.setEffectiveWeight(c * cMove); A.cwalk.timeScale = 0.8 + cMove * 0.5; }
  R.pivot.position.y = -(m.userData.height || SUIT_H) * (0.31 * c * (1 - cMove) + 0.04 * c * cMove); // the crouch clips lower the hips, which the game handles here
  // jump: the airborne part of the Jumping clip, squeezed to fit the short hop, faded in over the other moves
  if (A.jump) {
    const j = o.jumpT ?? -1;
    m.jumpW = lerp1(m.jumpW || 0, j >= 0 ? 1 : 0, 1 - Math.exp(-14 * dt));
    if (j >= 0) { A.jump.paused = true; A.jump.time = Math.min(A.jump.getClip().duration, JUMP_FROM + j * JUMP_RATE); }
    A.jump.setEffectiveWeight(m.jumpW);
    for (const k of ['idle', 'walk', 'run', 'cidle', 'cwalk']) if (A[k]) A[k].setEffectiveWeight(A[k].getEffectiveWeight() * (1 - m.jumpW));
  }
  m.mixer.update(dt);
  // look up and down with the head and chest, on top of the animation
  const look = o.pitch || 0;
  for (const [n, k] of [['Spine2', 0.15], ['Neck', 0.3], ['Head', 0.45]]) { const bn = R.bones[bk(B(n))]; if (bn) bn.quaternion.multiply(_q.setFromAxisAngle(_ax.set(1, 0, 0).applyQuaternion(_qi.copy(R.rest[bk(B(n))].mq).invert()), -look * k)); }
  if (o.light) { // the right arm holds the flashlight out
    turn(R, 'RightArm', 0, HOLD_X * 1.3, -(-1) * (0.3 - look * 0.9));
    turn(R, 'RightForeArm', 0, HOLD_X * 0.35, 0);
    turn(R, 'RightHand', 0, 0, 0);
    curlRightHand(R);
  }
  for (const n of ['Neck', 'LeftShoulder', 'RightShoulder']) { const bn = R.bones[bk(B(n))]; if (bn && bn.userData.fold) bn.scale.setScalar(1e-3); }
}
// where the hand holding the light is (for putting the light there)
// tint the suit with the room's light (called when a level starts)
export function setSuitAmbient(m, color, k) { m.traverse((o) => { if (o.isMesh && o.material.userData.ambientLit) o.material.emissive.copy(color).multiplyScalar(k); }); }
export function handPos(m, out) { const hb = m.rig && m.rig.bones[bk(B('RightHand'))]; if (!hb) return null; return hb.getWorldPosition(out); }
