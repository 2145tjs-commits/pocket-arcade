// The Level 1 monster: the Skin Stealer model, moving with Mixamo animations retargeted onto its own skeleton.
// Its rig is laid out like a person (hips, spine, neck, head, arms, legs), so each Mixamo bone's movement is copied onto the
// matching bone. The copy is done in world space (how much each bone turned from its rest pose), so the two skeletons don't
// need matching bone axes or proportions.
import * as THREE from './vendor/three.module.js';
import { clone as cloneSkinned } from './vendor/utils/SkeletonUtils.js';

const MAP = {
  Hips: 'Bone', Spine: 'Bone048', Spine1: 'Bone047', Neck: 'Bone001', Head: 'Bone002',
  LeftArm: 'Bone011', LeftForeArm: 'Bone012', LeftHand: 'Bone013', RightArm: 'Bone029', RightForeArm: 'Bone030', RightHand: 'Bone031',
  LeftUpLeg: 'Bone003', LeftLeg: 'Bone004', LeftFoot: 'Bone005', LeftToeBase: 'Bone006', RightUpLeg: 'Bone007', RightLeg: 'Bone008', RightFoot: 'Bone009', RightToeBase: 'Bone010',
};
const bones = (root) => { const b = {}; root.traverse((o) => { if (o.isBone) b[o.name.replace(/[^A-Za-z0-9_]/g, '')] = o; }); return b; };

// suitSrc: the hazmat scene (a Mixamo skeleton); clips: its Mixamo clips (already stood upright). Returns clips for the Skin Stealer.
export function retargetClips(skinSrc, suitSrc, clips, opts = {}) {
  const src = cloneSkinned(suitSrc), tgt = cloneSkinned(skinSrc);
  const sb = bones(src), tb = bones(tgt);
  src.updateMatrixWorld(true); tgt.updateMatrixWorld(true);
  const restS = {}, restT = {}, restLocal = {};
  for (const [m, t] of Object.entries(MAP)) {
    const s = sb['mixamorig' + m], b = tb[t]; if (!s || !b) continue;
    restS[m] = s.getWorldQuaternion(new THREE.Quaternion()); restT[t] = b.getWorldQuaternion(new THREE.Quaternion());
  }
  const order = []; tgt.traverse((o) => { if (o.isBone) { order.push(o); restLocal[o.name] = o.quaternion.clone(); } }); // parents come before children
  const tName = {}; for (const [m, t] of Object.entries(MAP)) tName[t] = m;
  const mixer = new THREE.AnimationMixer(src), out = {};
  const qw = new THREE.Quaternion(), qd = new THREE.Quaternion(), qp = new THREE.Quaternion();
  for (const [k, clip] of Object.entries(clips)) {
    if (!clip) continue;
    mixer.stopAllAction(); const act = mixer.clipAction(clip); act.reset().play();
    const fps = opts.fps || 20, dur = Math.min(clip.duration, opts.maxLen || 8), n = Math.max(2, Math.round(dur * fps) + 1);
    const times = new Float32Array(n), vals = {};
    for (const b of order) if (tName[b.name.replace(/[^A-Za-z0-9_]/g, '')]) vals[b.name] = new Float32Array(n * 4);
    for (let f = 0; f < n; f++) {
      const t = (f / (n - 1)) * dur; times[f] = t;
      mixer.setTime(t); src.updateMatrixWorld(true);
      for (const b of order) b.quaternion.copy(restLocal[b.name]);
      tgt.updateMatrixWorld(true);
      for (const b of order) {
        const key = b.name.replace(/[^A-Za-z0-9_]/g, ''), m = tName[key];
        if (m && restS[m]) {
          sb['mixamorig' + m].getWorldQuaternion(qw);
          qd.copy(qw).multiply(qp.copy(restS[m]).invert());           // how far the Mixamo bone turned from its rest pose, in world space
          qw.copy(qd).multiply(restT[key]);                            // the same turn applied to this bone's rest pose
          b.parent.getWorldQuaternion(qp); b.quaternion.copy(qp.invert().multiply(qw));
          b.updateMatrixWorld(true);
          b.quaternion.toArray(vals[b.name], f * 4);
        }
      }
    }
    const tracks = Object.entries(vals).map(([name, v]) => new THREE.QuaternionKeyframeTrack(name + '.quaternion', times, v));
    out[k] = new THREE.AnimationClip('skin-' + k, dur, tracks);
    act.stop();
  }
  return out;
}

export function buildSkinStealer(skinSrc, clips) {
  const g = new THREE.Group(); g.name = 'skinstealer';
  const s = cloneSkinned(skinSrc);
  const black = new THREE.MeshBasicMaterial({ color: 0x000000 }); // a solid black shape: no skin texture, no shine
  s.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = true; o.material = black; } });
  s.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(s);
  s.position.set(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
  const pivot = new THREE.Group(); pivot.rotation.y = Math.PI; pivot.add(s); g.add(pivot); // the model faces +z; monsters here face -z
  const b = bones(s);
  g.rig = { head: b.Bone002 || pivot, body: pivot, bones: b, root: s, pivot };
  g.mixer = new THREE.AnimationMixer(s); g.acts = {};
  for (const [k, c] of Object.entries(clips)) { const a = g.mixer.clipAction(c); a.play(); a.setEffectiveWeight(k === 'idle' ? 1 : 0); g.acts[k] = a; }
  g.userData = { kind: 'sitter', skin: true, height: box.max.y - box.min.y, pad: 0.1 };
  return g;
}

const _q = new THREE.Quaternion(), _ax = new THREE.Vector3();
// o: { amp (0 standing .. 1 running), chase, sit, lunge, lookYaw, lookPitch, dt }
const smooth01 = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
// o: { vel (how fast it is really moving, m/s), amp, chase, sit, lunge, lookYaw, lookPitch, dt }
// The walk and run play at the speed that matches its stride, so its feet keep up with the floor instead of running on the spot.
export function poseSkinStealer(m, o) {
  const A = m.acts, dt = Math.min(0.1, o.dt || 1 / 60), sit = Math.min(1, o.sit || 0);
  const H = m.userData.height * (m.scale.x || 1), size = H / 1.8;          // how much bigger than a person it is
  const v = o.vel !== undefined ? o.vel + (o.lunge || 0) * 3 : ((o.amp || 0) + (o.chase || 0) * 0.5) * 4;
  const wIdle = 1 - smooth01(v / 0.7), wRun = smooth01((v - 2.4 * size) / (1.2 * size)), wWalk = Math.max(0, 1 - wIdle - wRun);
  if (A.idle) A.idle.setEffectiveWeight(wIdle * (1 - sit));
  if (A.walk) { A.walk.setEffectiveWeight(wWalk * (1 - sit)); A.walk.timeScale = Math.min(2.2, Math.max(0.35, v / (1.35 * size))); }
  if (A.run) { A.run.setEffectiveWeight(wRun * (1 - sit)); A.run.timeScale = Math.min(2, Math.max(0.45, v / (3.6 * size))); }
  if (A.cidle) A.cidle.setEffectiveWeight(sit);
  m.mixer.update(dt);
  m.rig.pivot.position.y = -sit * m.userData.height * 0.32;
  // turn the head toward what it is looking at, on top of the animation
  const h = m.rig.head; if (h && h.isBone && (o.lookYaw || o.lookPitch)) {
    h.quaternion.premultiply(_q.setFromAxisAngle(_ax.set(0, 1, 0), (o.lookYaw || 0) * 0.8));
    h.quaternion.premultiply(_q.setFromAxisAngle(_ax.set(1, 0, 0), -(o.lookPitch || 0) * 0.6));
  }
}
