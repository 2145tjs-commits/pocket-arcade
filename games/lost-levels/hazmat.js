// The hazmat suit player model: other survivors in online games, and your own body when you look down.
// The rig is a standard humanoid one with no animations, so walking, crouching and holding the light are posed in code.
import * as THREE from './vendor/three.module.js';
import { clone as cloneSkinned } from './vendor/utils/SkeletonUtils.js';

const bk = (n) => n.replace(/[^A-Za-z0-9_]/g, '');
const B = (n) => 'mixamorig' + n;
const HOLD_X = 1;
export const SUIT_H = 1.08; // the game's scale: eyes at 0.95

export function buildHazmat(src, { local = false } = {}) {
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
      if (m.map && m.name !== 'suit_nbc_glass') { m.emissiveMap = m.map; m.emissive = new THREE.Color(0, 0, 0); m.userData.ambientLit = true; } // the rooms' light is baked, so the suit gets matching ambient light
      if (local && (m.name === 'suit_nbc_glass' || m.name === 'suit_nbc_gasmask')) o.visible = false; // your own visor and mask would sit in front of the camera
      o.userData.noShadow = local; // your own body would block the flashlight
    }
  });
  s.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(s), k = SUIT_H / (box.max.y - box.min.y);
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
  g.userData.hazmat = true;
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
export function poseHazmat(m, o) {
  const R = m.rig; if (!R) return;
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
    } else {
      turn(R, side + 'Arm', swing, 0, -sd * 1.22);
      turn(R, side + 'ForeArm', 0, -sd * (0.25 + Math.max(0, swing * sd) * 0.6), 0);
      turn(R, side + 'Hand', 0, 0, sd * 0.1);
    }
  }
  // your own body: fold the head away so it never covers the camera
  const h = R.bones[bk(B('Head'))]; if (h && h.userData.hide) h.scale.setScalar(0.001);
}
// where the hand holding the light is (for putting the light there)
// tint the suit with the room's light (called when a level starts)
export function setSuitAmbient(m, color, k) { m.traverse((o) => { if (o.isMesh && o.material.userData.ambientLit) o.material.emissive.copy(color).multiplyScalar(k); }); }
export function handPos(m, out) { const hb = m.rig && m.rig.bones[bk(B('RightHand'))]; if (!hb) return null; return hb.getWorldPosition(out); }
