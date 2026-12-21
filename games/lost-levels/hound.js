// The Hound (Entity 8): a person-shaped thing built to run on all fours. Its bones have no animation of their own, so the gait is
// worked out here: legs swing in diagonal pairs, feet planted at the speed it is really moving, spine and head carried over them.
import * as THREE from './vendor/three.module.js';
import { clone } from './vendor/utils/SkeletonUtils.js';
// thigh/upper arm, lower, foot. ph: where in the stride this leg is (diagonal pairs move together)
const LEGS = [{ b: ['Bone025', 'Bone026', 'Bone027'], ph: 0, front: 1 }, { b: ['Bone029', 'Bone031', 'Bone032'], ph: 0.5, front: 1 }, { b: ['Bone017', 'Bone018', 'Bone019'], ph: 0, front: 0 }, { b: ['Bone021', 'Bone022', 'Bone023'], ph: 0.5, front: 0 }];
export function buildHound(src) {
  const g = new THREE.Group(), s = clone(src); g.name = 'hound';
  s.traverse((o) => { if (!o.isMesh) return; o.frustumCulled = false; o.castShadow = true; const m = (o.material = o.material.clone()); if (m.name === 'Material') { m.color.setRGB(0.012, 0.01, 0.01); m.roughness = 0.62; m.side = THREE.DoubleSide; } else if (/004|007/.test(m.name)) { m.emissive = new THREE.Color(0.35, 0.33, 0.28); m.roughness = 0.1; } });
  s.updateMatrixWorld(true); const box = new THREE.Box3().setFromObject(s), pivot = new THREE.Group(); s.position.y -= box.min.y; pivot.add(s); g.add(pivot); g.updateMatrixWorld(true);
  const bones = {}, rest = new Map(), q = new THREE.Quaternion();
  s.traverse((o) => { if (!o.isBone) return; const n = o.name.replace(/[^A-Za-z0-9]/g, ''); bones[n] = o; o.parent.getWorldQuaternion(q); const inv = q.clone().invert(); rest.set(o, { q: o.quaternion.clone(), x: new THREE.Vector3(1, 0, 0).applyQuaternion(inv), y: new THREE.Vector3(0, 1, 0).applyQuaternion(inv) }); });
  g.rig = { bones, rest, pivot, head: bones.Bone003 || pivot, body: pivot, st: 0 };
  g.userData = { kind: 'hound', hound: true, height: 1.25, pad: 0.1, speedK: 1.12, low: true };
  return g;
}
const _a = new THREE.Quaternion();
export function poseHound(m, o) {
  const R = m.rig, B = R.bones, v = o.vel !== undefined ? o.vel : (o.amp || 0) * 2, run = Math.min(1, Math.max(0, (v - 1.6) / 2.2)), go = Math.min(1, v / 0.5), t = o.t || 0, lunge = o.lunge || 0, snarl = o.snarl || 0;
  for (const [b, r] of R.rest) b.quaternion.copy(r.q);
  const turn = (n, ax, a) => { const b = B[n]; if (b) b.quaternion.premultiply(_a.setFromAxisAngle(R.rest.get(b)[ax], a)); };
  R.st = (R.st + (o.dt || 1 / 60) * v / (0.95 + run * 0.75)) % 1;
  const sw = (0.34 + run * 0.32) * go;
  for (const L of LEGS) {
    const p = (R.st + L.ph + run * (L.front ? 0.12 : -0.12) + 2) % 1, a = Math.sin(p * 6.2832), lift = Math.max(0, Math.cos(p * 6.2832)) * go; // cos > 0: the leg is off the ground, coming forward
    turn(L.b[0], 'x', -a * sw - (L.front ? snarl * 0.12 : 0) - lunge * (L.front ? 0.9 : -0.3));
    turn(L.b[1], 'x', (L.front ? 0.95 : 0.8) * lift * (0.7 + run * 0.5) + lunge * 0.3); turn(L.b[2], 'x', -0.55 * lift);
  }
  const bob = Math.sin(R.st * 12.566) * 0.022 * go * (1 + run);
  R.pivot.position.y = bob - snarl * 0.07; R.pivot.rotation.x = snarl * 0.07 + Math.sin(R.st * 6.2832) * 0.06 * run - lunge * 0.4;
  turn('Bone001', 'x', Math.sin(R.st * 6.2832 + 0.6) * 0.07 * run + Math.sin(t * 1.7) * 0.012); // breathing, and the back flexing at a run
  turn('Bone002', 'x', -0.12 + snarl * 0.22); turn('Bone003', 'y', Math.max(-0.9, Math.min(0.9, o.lookYaw || 0)) * 0.8); turn('Bone003', 'x', -(o.lookPitch || 0) * 0.6 - lunge * 0.3 + (snarl ? Math.sin(t * 31) * 0.012 : 0));
  turn('Bone005', 'x', 0.1 + (snarl * 0.35 + (o.chase || 0) * 0.3 + Math.max(lunge, o.scream || 0) * 0.6)); // the jaw
}
