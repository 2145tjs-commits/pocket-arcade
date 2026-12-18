// Motion capture for Neon Bay's people. The Mixamo clips (idle, walk, run, jump) are played once at load on their
// own skeletons and recorded, 30 times a second, as rotations for the 13 parts of a Neon Bay person (hips, torso,
// head, upper and lower arms, thighs, shins, feet) in the person's own layout (+x forward, +y up, +z right).
// At run time a pose is a blend of those recordings, so crowds cost a few quaternion sums each.
import * as THREE from './vendor/three.module.js';
import { GLTFLoader } from '../lost-levels/vendor/loaders/GLTFLoader.js';

export const PARTS = ['hips', 'torso', 'head', 'armL', 'armR', 'foreL', 'foreR', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR'];
const NP = PARTS.length, STRIDE = NP * 4 + 1; // 13 quaternions and the hips' height
const FPS = 30;
const DOWN = new THREE.Vector3(0, -1, 0), FWD = new THREE.Vector3(1, 0, 0);

export async function loadMocap(base = '../lost-levels/models/') {
  const L = new GLTFLoader(), out = {};
  const files = { idle: 'anim_idle.glb', walk: 'anim_walk.glb', run: 'anim_run.glb', jump: 'anim_jump.glb' };
  await Promise.all(Object.entries(files).map(async ([k, f]) => { try { const g = await L.loadAsync(base + f); out[k] = bake(g.scene, g.animations[0]); } catch (e) { console.warn('mocap', k, e); } }));
  if (!out.idle || !out.walk) return null;
  return out;
}

const _v = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion();
function bake(scene, clip) {
  const bones = {}; scene.traverse((o) => { if (o.isBone || o.type === 'Object3D') bones[o.name.replace(/^mixamorig:?/, '')] = o; });
  const P = (n, out) => { const b = bones[n]; if (!b) throw new Error('missing bone ' + n); return b.getWorldPosition(out); };
  // the skeleton's rest pose (before any animation), for the parts whose neutral differs from the Neon Bay rig's
  scene.updateMatrixWorld(true);
  const rest = {}; for (const n of ['Hips', 'Spine1', 'Neck', 'Head', 'HeadTop_End', 'LeftUpLeg', 'RightUpLeg', 'LeftArm', 'RightArm', 'LeftFoot', 'LeftToeBase', 'RightFoot', 'RightToeBase']) if (bones[n]) rest[n] = bones[n].getWorldPosition(new THREE.Vector3());
  const mixer = new THREE.AnimationMixer(scene), act = mixer.clipAction(clip); act.play();
  const dur = clip.duration, n = Math.max(2, Math.round(dur * FPS)), data = new Float32Array(n * STRIDE);
  // the character's own frame, from the first frame: right along the hips, up is up, forward = up x right
  mixer.setTime(0); scene.updateMatrixWorld(true);
  const up = new THREE.Vector3(0, 1, 0), right = P('RightUpLeg', new THREE.Vector3()).sub(P('LeftUpLeg', _a)); right.y = 0; right.normalize();
  const fwd = new THREE.Vector3().crossVectors(up, right).normalize();
  const toMesh = (v, out) => out.set(v.dot(fwd), v.dot(up), v.dot(right)); // world -> person space
  const h0 = P('Hips', _a).y, foot0 = Math.min(P('LeftToeBase', _b).y, P('RightToeBase', _v).y), hipH = h0 - foot0;
  const seg = (from, to) => toMesh(P(to, new THREE.Vector3()).sub(P(from, _a)), new THREE.Vector3()).normalize();
  const basis = (upV, rightV, q) => { // a rotation whose +y is upV and +z is rightV
    const u = upV.clone().normalize(), r = rightV.clone().addScaledVector(u, -rightV.dot(u)).normalize(), f = new THREE.Vector3().crossVectors(u, r);
    return q.setFromRotationMatrix(_m.makeBasis(f, u, r));
  };
  const tmpQ = new THREE.Quaternion();
  const rseg = (from, to) => toMesh(rest[to].clone().sub(rest[from]), new THREE.Vector3()).normalize();
  const restInv = {
    hips: basis(rseg('Hips', 'Spine1'), rseg('LeftUpLeg', 'RightUpLeg'), new THREE.Quaternion()).invert(),
    torso: basis(rseg('Spine1', 'Neck'), rseg('LeftArm', 'RightArm'), new THREE.Quaternion()).invert(),
    head: basis(rseg('Head', rest.HeadTop_End ? 'HeadTop_End' : 'Head'), rseg('LeftArm', 'RightArm'), new THREE.Quaternion()).invert(),
  };
  const restFoot = [rseg('LeftFoot', 'LeftToeBase'), rseg('RightFoot', 'RightToeBase')];
  for (let i = 0; i < n; i++) {
    mixer.setTime((i / n) * dur); scene.updateMatrixWorld(true);
    const o = i * STRIDE;
    const hipsR = seg('LeftUpLeg', 'RightUpLeg'), shR = seg('LeftArm', 'RightArm');
    const put = (k, q) => { data[o + k * 4] = q.x; data[o + k * 4 + 1] = q.y; data[o + k * 4 + 2] = q.z; data[o + k * 4 + 3] = q.w; };
    // hips, torso and head: how far each has turned from the skeleton's rest pose
    put(0, basis(seg('Hips', 'Spine1'), hipsR, tmpQ).multiply(restInv.hips));
    put(1, basis(seg('Spine1', 'Neck'), shR, tmpQ).multiply(restInv.torso));
    put(2, basis(seg('Head', bones.HeadTop_End ? 'HeadTop_End' : 'Head'), shR, tmpQ).multiply(restInv.head));
    const limb = [['LeftArm', 'LeftForeArm'], ['RightArm', 'RightForeArm'], ['LeftForeArm', 'LeftHand'], ['RightForeArm', 'RightHand'], ['LeftUpLeg', 'LeftLeg'], ['RightUpLeg', 'RightLeg'], ['LeftLeg', 'LeftFoot'], ['RightLeg', 'RightFoot']];
    limb.forEach(([a, b], j) => put(3 + j, tmpQ.setFromUnitVectors(DOWN, seg(a, b))));
    // feet: the turn from the rest foot direction, applied to the rig's flat foot
    for (const [k, a, b, j] of [[11, 'LeftFoot', 'LeftToeBase', 0], [12, 'RightFoot', 'RightToeBase', 1]]) put(k, tmpQ.setFromUnitVectors(restFoot[j], seg(a, b)));
    data[o + NP * 4] = (P('Hips', _a).y - h0) / hipH; // hips height, as a share of hip height
  }
  // keep each quaternion in the same hemisphere as the frame before, so blends don't flip
  for (let i = 1; i < n; i++) for (let k = 0; k < NP; k++) {
    const a = (i - 1) * STRIDE + k * 4, b = i * STRIDE + k * 4;
    if (data[a] * data[b] + data[a + 1] * data[b + 1] + data[a + 2] * data[b + 2] + data[a + 3] * data[b + 3] < 0) for (let c = 0; c < 4; c++) data[b + c] = -data[b + c];
  }
  return { dur, n, data };
}

/* ---------- sampling and blending ---------- */
// add clip `c` at time `t` (seconds, looping) with weight w into acc (Float32Array(STRIDE))
export function addClip(acc, c, t, w, loop = true) {
  if (!c || w <= 0) return;
  let u = (t / c.dur) * c.n; if (loop) u = ((u % c.n) + c.n) % c.n; else u = Math.max(0, Math.min(c.n - 1.001, u));
  const i0 = Math.floor(u), i1 = loop ? (i0 + 1) % c.n : Math.min(c.n - 1, i0 + 1), f = u - i0, d = c.data;
  for (let k = 0; k < NP; k++) { // each part: interpolate, keep w >= 0 (all these rotations are near upright), add
    const o0 = i0 * STRIDE + k * 4, o1 = i1 * STRIDE + k * 4;
    const x = d[o0] + (d[o1] - d[o0]) * f, y = d[o0 + 1] + (d[o1 + 1] - d[o0 + 1]) * f, z = d[o0 + 2] + (d[o1 + 2] - d[o0 + 2]) * f, q = d[o0 + 3] + (d[o1 + 3] - d[o0 + 3]) * f;
    const s = q < 0 ? -w : w; acc[k * 4] += x * s; acc[k * 4 + 1] += y * s; acc[k * 4 + 2] += z * s; acc[k * 4 + 3] += q * s;
  }
  const h = NP * 4; acc[h] += (d[i0 * STRIDE + h] + (d[i1 * STRIDE + h] - d[i0 * STRIDE + h]) * f) * w;
}
export const newAcc = () => new Float32Array(STRIDE);
// turn a blended accumulator into the person's joint rotations (each relative to its parent)
const Q = PARTS.map(() => new THREE.Quaternion()), _inv = new THREE.Quaternion();
const PARENT = { hips: null, torso: 'hips', head: 'torso', armL: 'torso', armR: 'torso', foreL: 'armL', foreR: 'armR', thighL: 'hips', thighR: 'hips', shinL: 'thighL', shinR: 'thighR', footL: 'shinL', footR: 'shinR' };
const REST = { footL: new THREE.Quaternion(), footR: new THREE.Quaternion() };
export function solve(acc, out) {
  // out: { hips, torso, head, armL, ... } quaternions to fill (local), plus out.hipsY
  PARTS.forEach((n, k) => { Q[k].set(acc[k * 4], acc[k * 4 + 1], acc[k * 4 + 2], acc[k * 4 + 3]).normalize(); });
  const W = {}; PARTS.forEach((n, k) => (W[n] = Q[k]));
  for (const n of PARTS) {
    const p = PARENT[n];
    if (!p) out[n].copy(W[n]);
    else out[n].copy(_inv.copy(W[p]).invert().multiply(W[n]));
  }
  out.hipsY = acc[NP * 4];
}
