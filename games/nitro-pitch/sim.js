// Nitro Pitch: car-soccer physics.
// Units are metres and seconds. Cars have full 3D orientation, drive on the floor, curved walls and ceiling,
// jump, double jump, dodge-flip, air roll and boost through the air.
import * as THREE from './vendor/three.module.js';

// ---------- arena ----------
// A rounded box: vertical corners rounded with radius RC, floor and ceiling edges rounded with radius RE.
export const F = { W: 40.96, L: 51.2, H: 20.44, RC: 11.5, RE: 2.56, GW: 15.6, GH: 11.24, GD: 11, R: 1.62 }; // goal mouth: 9.6x the ball's diameter wide and 3.5x tall, as in RL // ball radius: its diameter is about 1.49x the car's length
// ---------- cars: Rocket League's six hitbox types, with their wheels ----------
// RocketSim's car configs in Unreal units (x forward, y side, z up): box size [length, width, height], where the box sits
// relative to the car's origin [forward, up], and each axle's wheels [radius, suspension rest length, forward, side, up].
const RL_CARS = {
  octane: { box: [120.507, 86.6994, 38.6591], off: [13.8757, 20.755], front: [12.5, 38.755, 51.25, 25.9, 20.755], back: [15, 37.055, -33.75, 29.5, 20.755] },
  dominus: { box: [130.427, 85.7799, 33.8], off: [9, 15.75], front: [12, 33.95, 50.3, 31.1, 15.75], back: [13.5, 33.85, -34.75, 33, 15.75] },
  plank: { box: [131.32, 87.1704, 31.8944], off: [9.00857, 12.0942], front: [12.5, 31.9242, 49.97, 27.8, 12.0942], back: [17, 27.9242, -35.43, 20.28, 12.0942] },
  breakout: { box: [133.992, 83.021, 32.8], off: [12.5, 11.75], front: [13.5, 29.7, 51.5, 26.67, 11.75], back: [15, 29.666, -35.75, 35, 11.75] },
  hybrid: { box: [129.519, 84.6879, 36.6591], off: [13.8757, 20.755], front: [12.5, 38.755, 51.25, 25.9, 20.755], back: [15, 37.055, -34.75, 29.5, 20.755] },
  merc: { box: [123.22, 79.2103, 44.1591], off: [11.3757, 21.505], front: [15, 39.505, 51.25, 25.9, 21.505], back: [15, 39.505, -33.75, 29.5, 21.505] },
};
export const CAR_STYLE_HITBOX = ['octane', 'breakout', 'merc', 'hybrid', 'plank', 'octane', 'dominus']; // Octane, Coupe, Pickup, Sedan, Fastback, Fennec, Dominus
export const CAR_LENGTHS = [2.18, 2.18, 2.18, 2.18, 2.18, 2.2, 2.35]; // in-game length of each car style's model
// Each model's body at its in-game size [length, width including the wheels, height], measured from the models.
const MODEL_DIMS = [[2.18, 1.133, 0.955], [2.18, 0.895, 0.645], [2.18, 0.964, 0.783], [2.18, 0.835, 0.62], [2.18, 0.821, 0.66], [2.2, 1.037, 0.834], [2.35, 1.388, 0.739]];
// The box hugs the model the way RL's boxes hug its cars: 91.7% of the body's length, as wide as the wheels, and from just
// above the wheel hubs (35% of the height) to the roof. The car turns about `pos`, `oz` behind the box's centre (RL's
// centre-of-mass offset for that type), and the four wheels sit where that RL type has them, at its front and rear sizes.
// In car space x is the side, y is up and z is forward; a wheel's bottom touches the ground when the car is at rest.
function rlHitbox(type, dims) {
  const t = RL_CARS[type], [len, wid, ht] = dims, k = (len * 0.917) / t.box[0], side = wid / (t.box[1] * k), rest = 0.66 * ht;
  const wheels = [];
  for (const [w, front] of [[t.front, true], [t.back, false]]) for (const sd of [-1, 1]) {
    const r = Math.min(w[0] * k, 0.3 * ht);
    wheels.push({ x: sd * Math.min(w[3] * k * side, wid / 2 - r * 0.35), z: w[2] * k, r, y: r - rest, front });
  }
  return { type, hx: wid / 2, hy: 0.31 * ht, hz: (len * 0.917) / 2, oz: t.off[0] * k, rest, wheels };
}
export const HITBOXES = CAR_STYLE_HITBOX.map((t, i) => rlHitbox(t, MODEL_DIMS[i]));
export const CAR = HITBOXES[0];

const GRAV = 6.5;
const BR = F.R - 0.9275; // bot height/reach thresholds were tuned for the old 0.9275 ball
const MAX_SPEED = 23, SUPERSONIC = 22, THROTTLE_MAX = 14.1;
const BOOST_ACC = 9.92, BOOST_USE = 33.3, AIR_THROTTLE = 0.667;
const BRAKE = 35, COAST = 5.25;
const JUMP_IMPULSE = 2.92, JUMP_HOLD = 14.58, JUMP_HOLD_TIME = 0.2, FLIP_WINDOW = 1.25;
const DODGE_IMPULSE = 5.0, FLIP_RATE = 10.2, FLIP_TIME = 0.62;
const TORQUE = { pitch: 12.46, yaw: 9.11, roll: 38.34 }, MAX_SPIN = 5.5;
const BALL_MAX = 60, BALL_DRAG = 0.0305, BALL_BOUNCE = 0.6, BALL_MASS = 30, CAR_MASS = 180;
const STEER_CURVE = [[0, 0.69], [5, 0.398], [10, 0.235], [15, 0.1375], [17.5, 0.11], [23, 0.088]];
const THROTTLE_CURVE = [[0, 16], [14, 1.6], [14.1, 0]];
const lerpTable = (t, x) => {
  if (x <= t[0][0]) return t[0][1];
  for (let i = 1; i < t.length; i++) if (x <= t[i][0]) { const [x0, y0] = t[i - 1], [x1, y1] = t[i]; return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0); }
  return t[t.length - 1][1];
};

// Signed distance from a point to the arena surface (positive inside) with the inward surface normal.
const _n = new THREE.Vector3();
function arenaPart(p, out) {
  const { W, L, H, RC, RE } = F;
  const ax = Math.abs(p.x), az = Math.abs(p.z), qx = ax - (W - RC), qz = az - (L - RC);
  let sd, gx, gz;
  if (qx > 0 && qz > 0) { const len = Math.hypot(qx, qz); sd = len - RC; gx = qx / len; gz = qz / len; }
  else if (qx > qz) { sd = qx - RC; gx = 1; gz = 0; } else { sd = qz - RC; gx = 0; gz = 1; }
  gx *= Math.sign(p.x) || 1; gz *= Math.sign(p.z) || 1;
  const u = -sd, b1 = p.y, b2 = H - p.y;
  let d, nu, ny;
  if (u < RE && b1 < RE) { const a = RE - u, b = RE - b1, len = Math.hypot(a, b) || 1e-6; d = RE - len; nu = a / len; ny = b / len; }
  else if (u < RE && b2 < RE) { const a = RE - u, b = RE - b2, len = Math.hypot(a, b) || 1e-6; d = RE - len; nu = a / len; ny = -b / len; }
  else if (u <= b1 && u <= b2) { d = u; nu = 1; ny = 0; }
  else if (b1 <= b2) { d = b1; nu = 0; ny = 1; } else { d = b2; nu = 0; ny = -1; }
  out.set(-gx * nu, ny, -gz * nu);
  return d;
}
function goalPart(p, sz, out) {
  const E = 4, cz = sz * (F.L + F.GD / 2 - E / 2), hz = (F.GD + E) / 2;
  const dx = F.GW - Math.abs(p.x), dy0 = p.y, dy1 = F.GH - p.y, dz = hz - Math.abs(p.z - cz);
  let d = dx; out.set(-Math.sign(p.x) || 1, 0, 0);
  if (dy0 < d) { d = dy0; out.set(0, 1, 0); }
  if (dy1 < d) { d = dy1; out.set(0, -1, 0); }
  if (dz < d) { d = dz; out.set(0, 0, -Math.sign(p.z - cz) || 1); }
  return d;
}
const _g1 = new THREE.Vector3(), _g2 = new THREE.Vector3();
export function arenaSD(p, outN) {
  let d = arenaPart(p, outN);
  if (Math.abs(p.z) > F.L - 6) {
    const sz = Math.sign(p.z), dg = goalPart(p, sz, _g1);
    if (dg > d) { d = dg; outN.copy(_g1); }
  }
  return d;
}

// ---------- layout ----------
const BIG_PADS = [[-30.72, -40.96], [30.72, -40.96], [-35.84, 0], [35.84, 0], [-30.72, 40.96], [30.72, 40.96]];
const SMALL_HALF = [[0, -42.4], [-17.92, -41.84], [17.92, -41.84], [-9.4, -33.08], [9.4, -33.08], [0, -28.16], [-35.84, -24.84], [35.84, -24.84], [-17.88, -23], [17.88, -23], [-20.48, -10.36], [0, -10.24], [20.48, -10.36]];
const SMALL_PADS = [...SMALL_HALF, [-10.24, 0], [10.24, 0], ...SMALL_HALF.map(([x, z]) => [x, -z])];
const KICKOFFS = [[-20.48, -25.6], [20.48, -25.6], [-2.56, -38.4], [2.56, -38.4], [0, -46.08]];
const RESPAWNS = [[-23.04, -46.08], [-26.88, -46.08], [23.04, -46.08], [26.88, -46.08]];
export const BOT_NAMES = ['Sprocket', 'Nova', 'Turbo', 'Pixel', 'Comet', 'Blitz', 'Echo', 'Rocco', 'Juno', 'Vex', 'Dash', 'Orbit'];
const AI_LEVELS = [
  { name: 'Easy', speed: 0.72, boost: false, dodge: 0, aerial: false, react: 0.35, minBoost: 101, err: 2.5 },
  { name: 'Normal', speed: 0.9, boost: true, dodge: 0.35, aerial: false, react: 0.2, minBoost: 20, err: 1.2 },
  { name: 'Hard', speed: 1, boost: true, dodge: 0.8, aerial: true, react: 0.1, minBoost: 0, err: 0.5 },
  { name: 'Expert', speed: 1, boost: true, dodge: 1, aerial: true, react: 0.04, minBoost: 0, err: 0.15 },
];

const V = () => new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0), FWD = new THREE.Vector3(0, 0, 1);

function makeCar(id, team, name, human, style) {
  return {
    id, team, name, human, style, hb: HITBOXES[style] || CAR, pos: V(), vel: V(), q: new THREE.Quaternion(), ang: V(),
    onGround: true, rightT: 0, rightN: UP.clone(), upsideT: 0, normal: UP.clone(), boost: 33.3, jumped: false, dodged: false, jumpHoldT: 0, flipWindow: 0, canFlip: false,
    flipT: 0, noGroundT: 0, demoT: 0, lastHit: -9, prevJump: false, upsideT: 0, supersonic: false, boosting: false,
    stats: { score: 0, goals: 0, assists: 0, saves: 0, shots: 0, demos: 0 },
    ai: { t: 0, seq: null, seqT: 0, target: null, lastPlan: -9 },
  };
}

// roster (online): the exact cars in id order, [{ team, name, human, style, pid }], so every player builds the same match
// bots mostly drive the Octane, sometimes one of the other four
export const botStyle = () => { const r = Math.random(); return r < 0.35 ? 0 : r < 0.57 ? 5 : r < 0.79 ? 6 : 1 + Math.floor(Math.random() * 4); };
export function createGame({ mode = '1v1', difficulty = 1, minutes = 5, humans = 1, styles = [0, 2], freeplay = false, unlimited = false, roster = null } = {}) {
  const per = freeplay ? 0 : mode === '3v3' ? 3 : mode === '2v2' ? 2 : 1;
  const g = {
    mode, difficulty, freeplay, unlimited, time: 0, clock: minutes * 60, overtime: false, score: [0, 0], state: 'countdown', stateT: 3,
    ball: { pos: V(), vel: V(), ang: V(), lastTouch: null, touches: [], shotOn: -1 }, cars: [], pads: [], events: [], winner: -1, mvp: null, endPending: false,
  };
  let names = [...BOT_NAMES].sort(() => Math.random() - 0.5), id = 0;
  if (roster) for (const r of roster) { const c = makeCar(id++, r.team, r.name, !!r.human, r.style); c.pid = r.pid ?? null; g.cars.push(c); }
  else if (freeplay) g.cars.push(makeCar(id++, 0, 'You', true, styles[0]));
  else {
    for (let team = 0; team < 2; team++) for (let k = 0; k < per; k++) {
      const human = (team === 0 && k === 0) || (humans === 2 && team === 1 && k === 0);
      const name = human ? (team === 0 ? 'Player 1' : 'Player 2') : names.pop();
      g.cars.push(makeCar(id++, team, name, human, human ? styles[team] : botStyle()));
    }
  }
  for (const [x, z] of BIG_PADS) g.pads.push({ x, z, big: true, t: 0 });
  for (const [x, z] of SMALL_PADS) g.pads.push({ x, z, big: false, t: 0 });
  kickoff(g);
  return g;
}

function placeCar(c, x, z, faceX, faceZ) {
  c.pos.set(x, c.hb.rest, z); c.vel.set(0, 0, 0); c.ang.set(0, 0, 0);
  c.q.setFromAxisAngle(UP, Math.atan2(faceX - x, faceZ - z));
  c.rightT = 0; c.upsideT = 0; c.onGround = true; c.normal.copy(UP); c.jumped = c.dodged = false; c.flipT = 0; c.jumpHoldT = 0; c.canFlip = false; c.landT = 0; c.spinYaw = 0;
}
function kickoff(g) {
  const b = g.ball; b.exploded = false; b.pos.set(0, F.R, 0); b.vel.set(0, 0, 0); b.ang.set(0, 0, 0); b.lastTouch = null; b.touches = []; b.shotOn = -1;
  if (g.freeplay) { const c = g.cars[0]; placeCar(c, 0, -30, 0, 0); c.boost = 100; g.state = 'play'; return; }
  const per = g.cars.length / 2, idx = [0, 1, 2, 3, 4].sort(() => Math.random() - 0.5).slice(0, per).sort((a, b) => a - b);
  for (let team = 0; team < 2; team++) {
    const mine = g.cars.filter((c) => c.team === team);
    mine.forEach((c, k) => { const [x, z] = KICKOFFS[idx[k]], s = team === 0 ? 1 : -1; placeCar(c, x * s, z * s, 0, 0); c.boost = 33.3; c.demoT = 0; });
  }
  for (const p of g.pads) p.t = 0;
  g.state = 'countdown'; g.stateT = 3; g.events.push({ type: 'countdown' });
}

// ---------- main step ----------
export const NO_INPUT = { throttle: 0, steer: 0, pitch: 0, yaw: 0, roll: 0, jump: false, boost: false, slide: false };
export function step(g, dt, inputs) {
  g.events.length = 0;
  if (g.state === 'ended') return;
  if (g.state === 'countdown') {
    const before = Math.ceil(g.stateT); g.stateT -= dt;
    if (Math.ceil(g.stateT) !== before && g.stateT > 0) g.events.push({ type: 'tick', n: Math.ceil(g.stateT) });
    if (g.stateT <= 0) { g.state = 'play'; g.events.push({ type: 'go' }); }
    return;
  }
  g.time += dt;
  if (g.state === 'goal') { g.stateT -= dt; if (g.stateT <= 0) { if (g.endPending) endMatch(g); else kickoff(g); return; } }
  if (g.state === 'play' && !g.freeplay) {
    if (g.overtime) g.clock += dt;
    else if (g.clock > 0) { g.clock = Math.max(0, g.clock - dt); if (g.clock === 0 && g.score[0] === g.score[1]) { g.overtime = true; g.events.push({ type: 'overtime' }); } }
  }
  for (const c of g.cars) {
    let inp = inputs[c.id] || (c.human ? NO_INPUT : aiInput(g, c, dt));
    if (g.state === 'goal' && !c.human) inp = NO_INPUT;
    updateCar(g, c, inp, dt);
  }
  for (let i = 0; i < g.cars.length; i++) for (let j = i + 1; j < g.cars.length; j++) carVsCar(g, g.cars[i], g.cars[j]);
  updatePads(g, dt);
  if (g.state !== 'goal' || g.ball.exploded !== true) {
    ballStep(g.ball, dt, g);
    for (const c of g.cars) if (c.demoT <= 0) ballVsCar(g, c);
  }
  if (g.state === 'play') checkGoal(g);
  // when time is up and someone is ahead, the match ends as soon as the ball touches the floor
  if (g.state === 'play' && !g.freeplay && !g.overtime && g.clock === 0 && g.score[0] !== g.score[1] && g.ball.pos.y < F.R + 0.08) endMatch(g);
}

// ---------- cars ----------
const _f = V(), _u = V(), _r = V(), _t = V(), _t2 = V(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const _wp = V(), _wn = V(), _wn2 = V();
function axes(c) { _f.copy(FWD).applyQuaternion(c.q); _u.copy(UP).applyQuaternion(c.q); _r.crossVectors(_f, _u); }
// ---------- the whole car collides with the arena: hitbox corners, edges and faces, and the four wheels ----------
const BODY_PTS = [];
for (const sx of [-1, 0, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 0, 1]) BODY_PTS.push([sx, sy, sz]); // corners, edge and face midpoints, top and bottom
for (const sx of [-1, 1]) for (const sz of [-1, 1]) BODY_PTS.push([sx, 0, sz]); // the four vertical edges, halfway up
BODY_PTS.push([0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0]); // the nose, tail and side faces
const _bp = V(), _bnA = V(), _br = V(), _bv = V(), _bt = V();
function contact(c, p, rad) { // a point (or a sphere of radius rad) on the car against the arena: push out, bounce a little, turn away
  const sd = arenaSD(p, _bnA) - rad; if (sd >= 0) return false;
  c.pos.addScaledVector(_bnA, -sd); p.addScaledVector(_bnA, -sd);
  _br.subVectors(p, c.pos); _bv.copy(c.ang).cross(_br).add(c.vel); // how fast this point of the car moves
  const vn = _bv.dot(_bnA);
  if (vn < 0) {
    c.vel.addScaledVector(_bnA, -vn * 1.12);
    if (!c.onGround) { _bt.crossVectors(_br, _bnA); c.ang.addScaledVector(_bt, (-vn * 0.85) / Math.max(0.6, _br.lengthSq())); } // a dug-in nose pitches back up
    _bt.copy(_bv).addScaledVector(_bnA, -vn); c.vel.addScaledVector(_bt, -0.08); // a little scrape
  }
  return true;
}
function bodyVsArena(c, dt) {
  if (c.demoT > 0) return;
  const hb = c.hb; let hit = false;
  for (const [sx, sy, sz] of BODY_PTS) { _bp.set(sx * hb.hx, sy * hb.hy, hb.oz + sz * hb.hz).applyQuaternion(c.q).add(c.pos); if (contact(c, _bp, 0)) hit = true; }
  if (!c.onGround) for (const w of hb.wheels) { _bp.set(w.x, w.y, w.z).applyQuaternion(c.q).add(c.pos); if (contact(c, _bp, w.r)) hit = true; }
  if (hit && c.ang.length() > MAX_SPIN) c.ang.setLength(MAX_SPIN);
  if (hit && !c.onGround) { _bt.copy(c.vel).addScaledVector(_bnA, -c.vel.dot(_bnA)); c.vel.addScaledVector(_bt, -Math.min(1, 2.5 * dt)); c.ang.multiplyScalar(1 - Math.min(1, 1.5 * dt)); } // scraping along on the body slows you down
  c.bodyHit = hit;
}
function updateCar(g, c, inp, dt) {
  if (c.demoT > 0) {
    c.demoT -= dt;
    if (c.demoT <= 0) { const s = c.team === 0 ? 1 : -1, [x, z] = RESPAWNS[Math.floor(Math.random() * 4)]; placeCar(c, x * s, z * s, x * s, 0); c.boost = 33.3; g.events.push({ type: 'respawn', car: c }); }
    return;
  }
  const jumpEdge = inp.jump && !c.prevJump; c.prevJump = inp.jump;
  axes(c);
  const boosting = inp.boost && (c.boost > 0 || g.unlimited);
  c.boosting = boosting;
  if (boosting && !g.unlimited) c.boost = Math.max(0, c.boost - BOOST_USE * dt);
  c.noGroundT -= dt; c.landT = Math.max(0, (c.landT || 0) - dt);

  if (c.onGround) {
    const n = c.normal;
    const vf = c.vel.dot(_f);
    let acc = 0;
    if (boosting) acc = BOOST_ACC + (vf < THROTTLE_MAX ? lerpTable(THROTTLE_CURVE, Math.abs(vf)) : 0);
    else if (inp.throttle * vf < -0.1) acc = -Math.sign(vf) * BRAKE;
    else if (Math.abs(inp.throttle) > 0.02) acc = Math.abs(vf) < THROTTLE_MAX ? inp.throttle * lerpTable(THROTTLE_CURVE, Math.abs(vf)) : 0;
    else acc = -Math.sign(vf) * Math.min(COAST, Math.abs(vf) / dt);
    c.vel.addScaledVector(_f, acc * dt);
    // steering follows real turning circles that widen with speed
    c.spinYaw = (c.spinYaw || 0) * Math.exp(-5 * dt);
    const yawRate = -inp.steer * lerpTable(STEER_CURVE, Math.abs(vf)) * vf * (inp.slide ? 1.25 : 1) + c.spinYaw;
    _q.setFromAxisAngle(n, yawRate * dt); c.q.premultiply(_q); axes(c);
    const grip = inp.slide ? 2.2 : 15 - 13 * Math.min(1, c.landT / 0.45) ** 1.5; // grip comes back over ~0.45 s after landing, so you slide out of a flip
    const lat = c.vel.dot(_r); c.vel.addScaledVector(_r, -lat * (1 - Math.exp(-grip * dt)));
    c.ang.copy(n).multiplyScalar(yawRate);
    // gravity, and a sticky pull toward the surface (stronger on walls and ceiling while you drive)
    c.vel.y -= GRAV * dt;
    const sticky = n.y > 0.7 ? 3.25 : 3.25 + (Math.abs(inp.throttle) > 0.1 || boosting ? 7.5 : 0);
    c.vel.addScaledVector(n, -sticky * dt);
    if (jumpEdge) {
      c.vel.addScaledVector(_u, JUMP_IMPULSE); c.onGround = false; c.noGroundT = 0.12; c.jumped = true; c.dodged = false; c.jumpHoldT = JUMP_HOLD_TIME; c.flipWindow = FLIP_WINDOW; c.canFlip = true;
      g.events.push({ type: 'jump', car: c });
    }
  } else {
    // in the air
    const flipping = c.flipT > 0;
    c.vel.y -= GRAV * dt * (flipping && c.flipT > FLIP_TIME - 0.15 ? 0 : 1);
    if (c.jumpHoldT > 0) { if (inp.jump) c.vel.addScaledVector(_u, JUMP_HOLD * dt); c.jumpHoldT = inp.jump ? c.jumpHoldT - dt : 0; }
    c.flipWindow -= dt;
    if (jumpEdge && c.canFlip && !c.dodged && c.flipWindow > 0) {
      const dx = inp.yaw, dz = inp.pitch;
      if (Math.abs(dx) + Math.abs(dz) > 0.5) {
        // dodge: a burst of speed and a fast flip in the stick direction
        const l = Math.hypot(dx, dz), ux = dx / l, uz = dz / l;
        _t.set(_f.x, 0, _f.z); if (_t.lengthSq() < 0.01) _t.set(0, 0, 1); _t.normalize();
        _t2.set(-_t.z, 0, _t.x);
        // forward and back flips give a steady burst; side flips get stronger the faster you're already going
        const spd = Math.min(1, Math.hypot(c.vel.x, c.vel.z) / MAX_SPEED), back = uz < 0 ? 1.07 : 1;
        c.vel.addScaledVector(_t, uz * DODGE_IMPULSE * back).addScaledVector(_t2, ux * DODGE_IMPULSE * (1 + 0.9 * spd));
        c.vel.y = Math.max(0, c.vel.y * 0.2);
        c.ang.copy(_r).multiplyScalar(-uz * FLIP_RATE).addScaledVector(_f, ux * FLIP_RATE);
        c.flipT = FLIP_TIME; c.flipUz = uz; c.flipCancel = false; g.events.push({ type: 'dodge', car: c, dir: uz > 0.5 ? 'front' : uz < -0.5 ? 'back' : 'side' });
      } else { c.vel.addScaledVector(_u, JUMP_IMPULSE); g.events.push({ type: 'jump', car: c }); }
      c.dodged = true;
    }
    if (c.flipT > 0) {
      c.flipT -= dt;
      // flip cancel: pull the stick the opposite way partway through a front/back flip to stop the somersault (half-flips, cancels)
      if (!c.flipCancel && c.flipT < FLIP_TIME - 0.08 && Math.abs(c.flipUz || 0) > 0.4 && inp.pitch * c.flipUz < -0.5) {
        c.flipCancel = true; const wp = c.ang.dot(_r); c.ang.addScaledVector(_r, -wp * 0.92);
      }
      // ease the spin out over the last moment instead of stopping dead
      if (c.flipT < 0.12) c.ang.multiplyScalar(Math.pow(0.35, dt / 0.12));
      if (c.flipT <= 0) c.flipT = 0;
    }
    else {
      // air control: pitch, yaw and roll; holding slide turns yaw input into roll
      let pitch = inp.pitch, yaw = inp.yaw, roll = inp.roll;
      if (inp.slide) { roll = Math.max(-1, Math.min(1, roll + yaw)); yaw = 0; }
      const wp = c.ang.dot(_r), wy = c.ang.dot(_u), wr = c.ang.dot(_f);
      if (c.lying) { pitch *= 0.25; yaw *= 0.25; roll *= 0.25; }
      if (c.rightT > 0) pitch = yaw = roll = 0; // the self-righting turn isn't fought by the stick // on your roof or side next to the floor: the stick barely turns the car, so you can't spin it like a wheel
      c.ang.addScaledVector(_r, (-TORQUE.pitch * pitch - 2.75 * (1 - Math.abs(pitch)) * wp) * dt);
      c.ang.addScaledVector(_u, (-TORQUE.yaw * yaw - 1.9 * (1 - Math.abs(yaw)) * wy) * dt);
      c.ang.addScaledVector(_f, (TORQUE.roll * roll - 2.8 * wr) * dt);
      if (c.ang.length() > MAX_SPIN) c.ang.setLength(MAX_SPIN);
    }
    if (boosting) c.vel.addScaledVector(_f, BOOST_ACC * dt);
    else c.vel.addScaledVector(_f, AIR_THROTTLE * inp.throttle * dt);
  }
  if (c.vel.length() > MAX_SPEED) c.vel.setLength(MAX_SPEED);
  c.supersonic = c.vel.length() >= SUPERSONIC;
  // integrate position and rotation
  c.pos.addScaledVector(c.vel, dt);
  const w = c.ang.length();
  if (w > 1e-6 && !c.onGround) { _q.setFromAxisAngle(_t.copy(c.ang).divideScalar(w), w * dt); c.q.premultiply(_q).normalize(); }
  // surfaces
  const d = arenaSD(c.pos, _n);
  axes(c);
  const wheelsDown = _u.dot(_n) > 0.55;
  // wheels: each one looks for the surface straight below it; like RL, the car is on the ground when 3 or more touch
  const reach = c.hb.rest + (c.onGround ? 0.35 : 0.08); let touching = 0; _wn.set(0, 0, 0);
  c.wheelOn = c.wheelOn || [false, false, false, false];
  c.hb.wheels.forEach((w, i) => {
    _wp.set(w.x, 0, w.z).applyQuaternion(c.q).add(c.pos);
    const sd = arenaSD(_wp, _wn2), down = Math.max(0.3, _u.dot(_wn2));
    const on = wheelsDown && sd / down < reach && _u.dot(_wn2) > 0.55;
    c.wheelOn[i] = on; if (on) { touching++; _wn.add(_wn2); }
  });
  c.wheelsTouching = touching;
  if (touching) _wn.normalize(); else _wn.copy(_n);
  if (wheelsDown && _n.y > -0.3 && c.noGroundT <= 0 && touching >= 3 && d < reach && (c.onGround || c.vel.dot(_n) < 3)) {
    if (!c.onGround) { c.jumped = c.dodged = false; c.flipT = 0; c.canFlip = false; c.spinYaw = Math.max(-4, Math.min(4, c.ang.dot(_n))); c.ang.set(0, 0, 0); c.landT = 0.45; g.events.push({ type: 'land', car: c }); }
    c.onGround = true; c.normal.copy(_n);
    c.pos.addScaledVector(_n, c.hb.rest - d);
    _q2.setFromUnitVectors(_u, _wn); _q.identity().slerp(_q2, 1 - Math.exp(-(c.landT > 0.2 ? 12 : 28) * dt)); c.q.premultiply(_q).normalize(); // settle onto what the wheels are on
    const vn = c.vel.dot(_n); if (vn < 0) c.vel.addScaledVector(_n, -vn);
    // the ceiling only holds you while you drive
    if (_n.y < -0.7 && Math.abs(inp.throttle) < 0.1 && !boosting) { c.onGround = false; c.noGroundT = 0.2; }
    c.upsideT = 0; c.lowAirT = 0; c.lying = false; c.rightT = 0;
  } else {
    if (c.onGround) { c.onGround = false; if (!c.jumped) { c.canFlip = true; c.flipWindow = FLIP_WINDOW; } }
    const lie = c.hb.hy + 0.08;
    if (d < lie) {
      c.pos.addScaledVector(_n, lie - d);
      const vn = c.vel.dot(_n); if (vn < 0) c.vel.addScaledVector(_n, -1.25 * vn);
      c.ang.multiplyScalar(0.9);
    }
    // lying on the side or roof: scrape to a stop, then jump (or wait a moment) to flip back onto the wheels
    const resting = c.bodyHit && c.vel.length() < 3 && !c.onGround && (c.wheelsTouching || 0) < 3; // propped on the nose, tail or a corner
    // close to the floor or a wall and not landed (tumbling, or spinning on the roof): count how long, however the car turns
    const nearG = d < c.hb.hx + 1.2 && c.vel.dot(_n) < 3 && c.flipT <= 0 && _n.y > 0.7 && !boosting && c.vel.length() < 14; // the floor only, not boosting: wall plays and low aerials are left alone
    c.lowAirT = nearG ? (c.lowAirT || 0) + dt : 0;
    c.lying = d < c.hb.hx + 0.35 && !wheelsDown && _n.y > -0.3;
    const tumbling = c.lowAirT > 0.4 && _u.dot(_n) < 0.5;
    if (((!wheelsDown && _n.y > -0.3 && d < c.hb.hx + 0.15) || resting || tumbling) && c.rightT <= 0) {
      const vn = c.vel.dot(_n); _t.copy(c.vel).addScaledVector(_n, -vn); c.vel.addScaledVector(_t, -Math.min(1, 2.5 * dt));
      c.upsideT += dt;
      if (jumpEdge || tumbling || c.upsideT > (c.human ? 0.35 : 0.3)) {
        c.vel.addScaledVector(_n, 3.0); c.rightT = 1.0; c.rightAge = 0; c.lowAirT = 0; // held upright until the wheels are down c.rightN.copy(_n); c.noGroundT = 0.08; c.upsideT = 0; c.canFlip = false; c.ang.set(0, 0, 0);
        g.events.push({ type: 'jump', car: c });
      }
    } else if ((wheelsDown && !c.bodyHit) || d > c.hb.hx + 0.4) c.upsideT = 0;
  }
  bodyVsArena(c, dt);
  // self-righting spin after the pop
  if (c.rightT > 0) {
    c.rightT -= dt; c.rightAge = (c.rightAge || 0) + dt; axes(c);
    if (c.rightT <= 0 && !c.onGround && c.rightAge < 2.5) c.rightT = 0.02; // keep holding it upright until it lands (with a time limit)
    _q2.setFromUnitVectors(_u, c.rightN); _q.identity().slerp(_q2, 1 - Math.exp(-16 * dt)); c.q.premultiply(_q).normalize(); c.ang.multiplyScalar(0.7);
  }
}

// a car's hitbox as a centre, three axes and half sizes
const _boxA = { c: V(), ax: [V(), V(), V()], h: [0, 0, 0] }, _boxB = { c: V(), ax: [V(), V(), V()], h: [0, 0, 0] }, _sat = V(), _d = V();
function carBox(c, o) {
  o.ax[0].set(1, 0, 0).applyQuaternion(c.q); o.ax[1].set(0, 1, 0).applyQuaternion(c.q); o.ax[2].set(0, 0, 1).applyQuaternion(c.q);
  o.c.copy(c.pos).addScaledVector(o.ax[2], c.hb.oz); o.h[0] = c.hb.hx; o.h[1] = c.hb.hy; o.h[2] = c.hb.hz; return o;
}
// separating axis test between two boxes: returns how deep they overlap (out = push direction from A to B), or -1
function boxOverlap(A, B, out) {
  _d.subVectors(B.c, A.c); let best = Infinity;
  const tryAxis = (L) => {
    const l2 = L.lengthSq(); if (l2 < 1e-8) return true; L.divideScalar(Math.sqrt(l2));
    let ra = 0, rb = 0; for (let i = 0; i < 3; i++) { ra += A.h[i] * Math.abs(A.ax[i].dot(L)); rb += B.h[i] * Math.abs(B.ax[i].dot(L)); }
    const dist = _d.dot(L), o = ra + rb - Math.abs(dist); if (o <= 0) return false;
    if (o < best) { best = o; out.copy(L).multiplyScalar(dist < 0 ? -1 : 1); } return true;
  };
  for (let i = 0; i < 3; i++) { if (!tryAxis(_sat.copy(A.ax[i]))) return -1; if (!tryAxis(_sat.copy(B.ax[i]))) return -1; }
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (!tryAxis(_sat.crossVectors(A.ax[i], B.ax[j]))) return -1;
  return best;
}
function carVsCar(g, a, b) {
  if (a.demoT > 0 || b.demoT > 0) return;
  if (a.pos.distanceToSquared(b.pos) > 9) return; // nowhere near
  const pen = boxOverlap(carBox(a, _boxA), carBox(b, _boxB), _t);
  if (pen < 0) return;
  const va = a.vel.dot(_t), vb = b.vel.dot(_t);
  if (a.team !== b.team) {
    if (a.supersonic && va > 0.6 * a.vel.length()) { demolish(g, b, a); return; }
    if (b.supersonic && -vb > 0.6 * b.vel.length()) { demolish(g, a, b); return; }
  }
  const approach = va - vb;
  a.pos.addScaledVector(_t, -pen / 2); b.pos.addScaledVector(_t, pen / 2);
  if (approach > 0) {
    a.vel.addScaledVector(_t, -approach * 0.65); b.vel.addScaledVector(_t, approach * 0.65);
    const hitter = va > -vb ? b : a; if (approach > 6) { hitter.vel.y += approach * 0.18; hitter.onGround = false; hitter.noGroundT = 0.1; }
    // only real impacts make a bump (not two cars pushing against each other)
    if (approach > 1.2 && g.time - Math.max(a.bumpT || -9, b.bumpT || -9) > 0.3) { a.bumpT = b.bumpT = g.time; g.events.push({ type: 'bump', pos: a.pos.clone().lerp(b.pos, 0.5), power: Math.min(1, approach / 20) }); }
  }
}
function demolish(g, victim, by) {
  victim.demoT = 3; by.stats.demos++; by.stats.score += 25;
  g.events.push({ type: 'demo', pos: victim.pos.clone(), car: victim, by });
}

function updatePads(g, dt) {
  for (const p of g.pads) {
    if (p.t > 0) { p.t -= dt; continue; }
    const r = p.big ? 2.08 : 1.44;
    for (const c of g.cars) {
      if (c.demoT > 0 || c.boost >= 100 || c.pos.y > 1.7) continue;
      if ((c.pos.x - p.x) ** 2 + (c.pos.z - p.z) ** 2 < r * r) { c.boost = Math.min(100, c.boost + (p.big ? 100 : 12)); p.t = p.big ? 10 : 4; g.events.push({ type: 'pad', big: p.big, car: c }); break; }
    }
  }
}

// ---------- ball ----------
const _bn = V();
export function ballStep(b, dt, g) {
  b.vel.y -= GRAV * dt;
  b.vel.multiplyScalar(1 - BALL_DRAG * dt);
  if (b.vel.length() > BALL_MAX) b.vel.setLength(BALL_MAX);
  b.pos.addScaledVector(b.vel, dt);
  const d = arenaSD(b.pos, _bn);
  if (d < F.R) {
    b.pos.addScaledVector(_bn, F.R - d);
    const vn = b.vel.dot(_bn);
    if (vn < 0) {
      _t.copy(b.vel).addScaledVector(_bn, -vn); // sliding along the surface
      if (vn < -0.6) {
        b.vel.copy(_t).multiplyScalar(0.9).addScaledVector(_bn, -vn * BALL_BOUNCE);
        if (g && vn < -3) g.events.push({ type: 'bounce', power: Math.min(1, -vn / 25) });
      } else { b.vel.copy(_t).multiplyScalar(1 - 0.15 * dt); }
      _t2.crossVectors(_bn, _t).divideScalar(F.R); b.ang.lerp(_t2, 0.5);
    }
  }
  if (b.ang.length() > 6) b.ang.setLength(6);
}
function predictBall(g, t) {
  const b = { pos: g.ball.pos.clone(), vel: g.ball.vel.clone(), ang: g.ball.ang.clone() };
  const steps = Math.ceil(t / (1 / 30));
  for (let i = 0; i < steps; i++) ballStep(b, 1 / 30, null);
  return b.pos;
}

const _loc = V(), _cl = V(), _cp = V(), _rel = V(), _dir = V(), _qi = new THREE.Quaternion();
function ballVsCar(g, c) {
  const b = g.ball;
  _qi.copy(c.q).invert();
  const hb = c.hb; _cp.set(0, 0, hb.oz).applyQuaternion(c.q).add(c.pos); // the box's centre
  _loc.subVectors(b.pos, _cp).applyQuaternion(_qi);
  _cl.set(Math.max(-hb.hx, Math.min(hb.hx, _loc.x)), Math.max(-hb.hy, Math.min(hb.hy, _loc.y)), Math.max(-hb.hz, Math.min(hb.hz, _loc.z)));
  _t.subVectors(_loc, _cl); let dist = _t.length();
  if (dist >= F.R) return;
  if (dist < 1e-5) { _t.set(0, 1, 0); dist = 0; } else _t.divideScalar(dist);
  _bn.copy(_t).applyQuaternion(c.q);
  b.pos.addScaledVector(_bn, F.R - dist);
  _cp.add(_t2.copy(_cl).applyQuaternion(c.q)); // the contact point on the box
  _rel.copy(c.ang).cross(_t2.subVectors(_cp, c.pos)).add(c.vel); // car surface velocity at the contact point
  _rel.subVectors(b.vel, _rel);
  const vn = _rel.dot(_bn);
  if (vn >= 0) return;
  const j = -vn / (1 / BALL_MASS + 1 / CAR_MASS);
  b.vel.addScaledVector(_bn, j / BALL_MASS); c.vel.addScaledVector(_bn, -j / CAR_MASS);
  // an extra push straight out from the car so hits feel punchy and controllable
  if (g.time - c.lastHit > 0.06) {
    const s = Math.min(46, _rel.length());
    const k = s < 5 ? 0.65 : s < 23 ? 0.65 - 0.1 * (s - 5) / 18 : 0.55 - 0.25 * Math.min(1, (s - 23) / 23);
    axes(c);
    _dir.subVectors(b.pos, c.pos); _dir.y *= 0.35; _dir.normalize();
    _dir.addScaledVector(_f, -0.35 * _dir.dot(_f)).normalize();
    b.vel.addScaledVector(_dir, s * k);
    if (b.vel.length() > BALL_MAX) b.vel.setLength(BALL_MAX);
    c.lastHit = g.time;
    registerTouch(g, c);
    g.events.push({ type: 'hit', pos: b.pos.clone(), power: Math.min(1, s / 30), car: c });
  }
  b.ang.addScaledVector(_t2.crossVectors(_bn, _rel), 0.3 / F.R);
}
function headingIntoGoal(g, team) {
  // will the ball reach the goal that `team` defends within about two seconds?
  const sz = team === 0 ? -1 : 1, b = g.ball;
  if (Math.sign(b.vel.z) !== sz || Math.abs(b.vel.z) < 6) return false;
  const p = predictBall(g, 2.2);
  return Math.abs(p.z) > F.L - 1 && Math.sign(p.z) === sz && Math.abs(p.x) < F.GW + 1 && p.y < F.GH + 1;
}
function registerTouch(g, c) {
  const b = g.ball;
  if (b.shotOn === c.team) { c.stats.saves++; c.stats.score += 50; g.events.push({ type: 'save', car: c }); b.shotOn = -1; }
  b.lastTouch = c; b.touches.push({ car: c, t: g.time }); if (b.touches.length > 8) b.touches.shift();
  c.stats.score += 2;
  if (headingIntoGoal(g, 1 - c.team)) { c.stats.shots++; c.stats.score += 20; b.shotOn = 1 - c.team; }
  else if (b.shotOn !== 1 - c.team) b.shotOn = -1;
}

function checkGoal(g) {
  const b = g.ball;
  if (Math.abs(b.pos.z) < F.L + F.R) return;
  const team = b.pos.z > 0 ? 0 : 1; // blue attacks +z
  g.score[team]++;
  const last = b.lastTouch, scorer = last && last.team === team ? last : null;
  if (scorer) { scorer.stats.goals++; scorer.stats.score += 100; }
  const assist = [...b.touches].reverse().find((t) => t.car.team === team && t.car !== scorer && g.time - t.t < 5);
  if (assist && scorer) { assist.car.stats.assists++; assist.car.stats.score += 50; }
  const speed = b.vel.length();
  g.events.push({ type: 'goal', team, scorer, assist: assist ? assist.car : null, speed, pos: b.pos.clone() });
  // the goal explosion shoves nearby cars
  for (const c of g.cars) { if (c.demoT > 0) continue; _t.subVectors(c.pos, b.pos); const d = _t.length(); if (d < 14) { c.vel.addScaledVector(_t.normalize(), (14 - d) * 1.4); c.vel.y += (14 - d) * 0.5; c.onGround = false; c.noGroundT = 0.2; } }
  b.vel.set(0, 0, 0); b.pos.set(0, -50, 0); b.exploded = true;
  g.state = 'goal'; g.stateT = g.replays ? 10 : 3;
  if (g.overtime || (g.clock === 0 && g.score[0] !== g.score[1])) g.endPending = true;
}
function endMatch(g) {
  g.state = 'ended';
  g.winner = g.score[0] > g.score[1] ? 0 : g.score[1] > g.score[0] ? 1 : -1;
  const pool = g.cars.filter((c) => c.team === g.winner);
  g.mvp = (pool.length ? pool : g.cars).reduce((a, c) => (c.stats.score > a.stats.score ? c : a));
  g.events.push({ type: 'end', winner: g.winner });
}

// ---------- bots ----------
const _a = V(), _b = V();
function steerTo(c, tx, tz, inp, D, opts = {}) {
  axes(c);
  _a.set(tx - c.pos.x, 0, tz - c.pos.z);
  const dist = Math.hypot(_a.x, _a.z);
  // on a wall, head back down toward the floor first
  if (c.normal.y < 0.7) { _a.set(0, -1, 0).addScaledVector(c.normal, c.normal.y); _a.addScaledVector(_t.set(tx - c.pos.x, 0, tz - c.pos.z).normalize(), 0.6); }
  const fz = _a.dot(_f), fx = _a.dot(_r);
  const ang = Math.atan2(fx, fz);
  inp.steer = Math.max(-1, Math.min(1, ang * 3));
  inp.throttle = D.speed * (opts.slow && dist < 6 ? 0.4 : 1);
  if (Math.abs(ang) > 1.9 && dist < 8 && c.vel.length() < 6) { inp.throttle = -1; inp.steer = -inp.steer; }
  inp.slide = Math.abs(ang) > 1.3 && c.vel.length() > 8;
  inp.boost = D.boost && Math.abs(ang) < 0.3 && dist > (opts.boostDist ?? 7) && c.boost > D.minBoost && !c.supersonic;
  if (c.normal.y < 0.7) { inp.boost = false; inp.slide = false; inp.throttle = c.normal.y < -0.4 ? 0 : 1; }
  return { dist, ang };
}
function airAim(c, target, inp, kp = 4) {
  // point the car's nose at a direction using air controls
  axes(c);
  _a.copy(target).sub(c.pos).normalize();
  _b.crossVectors(_f, _a); // rotation axis needed
  const ep = _b.dot(_r), ey = _b.dot(_u), er = 0;
  const wp = c.ang.dot(_r), wy = c.ang.dot(_u), wr = c.ang.dot(_f);
  inp.pitch = Math.max(-1, Math.min(1, -(ep * kp - wp * 0.6)));
  inp.yaw = Math.max(-1, Math.min(1, -(ey * kp - wy * 0.6)));
  // keep the roof roughly up
  inp.roll = Math.max(-1, Math.min(1, _r.y * 2 - wr * 0.3 + er));
  return _f.dot(_a);
}
function recover(c, inp) {
  axes(c);
  const want = _a.set(c.vel.x, 0, c.vel.z); if (want.lengthSq() < 1) want.set(_f.x, 0, _f.z); want.normalize();
  _b.crossVectors(_u, UP);
  const wp = c.ang.dot(_r), wr = c.ang.dot(_f), wy = c.ang.dot(_u);
  inp.pitch = Math.max(-1, Math.min(1, -(_b.dot(_r) * 4 - wp * 0.6) + -(_f.y) * 0));
  inp.roll = Math.max(-1, Math.min(1, _b.dot(_f) * 4 - wr * 0.5));
  const e = _t.crossVectors(_f, want).dot(_u);
  inp.yaw = Math.max(-1, Math.min(1, -(e * 3 - wy * 0.5)));
}
export function aiInput(g, c, dt) {
  const D = AI_LEVELS[g.difficulty] || AI_LEVELS[1], A = c.ai, inp = { ...NO_INPUT };
  if (c.demoT > 0) return inp;
  const b = g.ball, atk = c.team === 0 ? 1 : -1, ownZ = -atk * F.L;
  // jump and flip sequences
  if (A.seq) {
    A.seqT += dt; const s = A.seq;
    if (s === 'flip') { inp.throttle = 1; inp.boost = D.boost && c.boost > 10 && A.seqT < 0.1; inp.jump = A.seqT < 0.06 || (A.seqT > 0.13 && A.seqT < 0.2); if (A.seqT > 0.13) inp.pitch = 1; if (A.seqT > 0.18) { inp.yaw = A.flipSide || 0; } if (A.seqT > 1.2 || (c.onGround && A.seqT > 0.3)) A.seq = null; return inp; }
    if (s === 'jumpshot') { inp.jump = A.seqT < 0.2; if (A.seqT > 0.26 && A.seqT < 0.33 && b.pos.distanceTo(c.pos) < 3.6) { inp.jump = true; inp.pitch = 1; } if (!c.onGround && A.seqT > 0.33) recover(c, inp); if (A.seqT > 1.6 || (c.onGround && A.seqT > 0.4)) A.seq = null; return inp; }
    if (s === 'aerial') {
      inp.jump = A.seqT < 0.2 || (A.seqT > 0.26 && A.seqT < 0.3);
      const target = predictBall(g, Math.max(0.2, b.pos.distanceTo(c.pos) / 18));
      const facing = airAim(c, target, inp, 5);
      inp.boost = c.boost > 0 && facing > 0.8;
      if (A.seqT > 3 || (c.onGround && A.seqT > 0.5) || b.pos.y < 2 + BR) A.seq = null;
      return inp;
    }
  }
  if (!c.onGround) { recover(c, inp); inp.throttle = 1; return inp; }
  // re-plan a few times a second (slower bots react later)
  if (g.time - A.lastPlan > D.react || !A.target) {
    A.lastPlan = g.time;
    const team = g.cars.filter((o) => o.team === c.team && o.demoT <= 0);
    const eta = (o) => o.pos.distanceTo(b.pos) + (Math.sign(b.pos.z - o.pos.z) !== atk ? 12 : 0) - o.vel.dot(_t.subVectors(b.pos, o.pos).normalize()) * 0.4;
    team.sort((p, q) => eta(p) - eta(q));
    A.role = team.indexOf(c) === 0 ? 'attack' : team.indexOf(c) === 1 ? 'support' : 'defend';
    if (g.state === 'play' && b.pos.x === 0 && b.pos.z === 0 && b.vel.lengthSq() === 0) A.role = team.indexOf(c) === 0 ? 'kickoff' : 'boost';
    A.err = (Math.random() - 0.5) * D.err;
  }
  const dist = c.pos.distanceTo(b.pos);
  if (A.role === 'kickoff') {
    const r = steerTo(c, 0, -atk * 0.6, inp, D, { boostDist: 0 }); inp.boost = D.boost || r.dist > 20;
    if (r.dist < 4.8 && D.dodge > 0 && Math.abs(r.ang) < 0.25) { A.seq = 'flip'; A.seqT = 0; A.flipSide = 0; }
    return inp;
  }
  if (A.role === 'boost' && c.boost < 60) {
    let best = null, bd = 1e9; for (const p of g.pads) { if (!p.big || p.t > 0 || Math.sign(p.z) === atk) continue; const d2 = Math.hypot(p.x - c.pos.x, p.z - c.pos.z); if (d2 < bd) { bd = d2; best = p; } }
    if (best) { steerTo(c, best.x, best.z, inp, D); return inp; }
  }
  if (A.role === 'defend' || (A.role === 'support' && Math.abs(b.pos.z - ownZ) > 30)) {
    const tz = A.role === 'defend' ? ownZ + atk * 6 : b.pos.z - atk * 18, tx = A.role === 'defend' ? b.pos.x * 0.3 : b.pos.x * 0.5;
    const r = steerTo(c, tx, tz, inp, D, { slow: true });
    if (r.dist < 4) { inp.throttle = 0; inp.boost = false; }
    if (c.boost < 40 && A.role === 'support') { for (const p of g.pads) if (!p.t && Math.hypot(p.x - c.pos.x, p.z - c.pos.z) < 12) { steerTo(c, p.x, p.z, inp, D); break; } }
    return inp;
  }
  // attacker: line up behind the ball toward the opponent goal
  const tLead = Math.min(2, dist / Math.max(10, c.vel.length() + 4));
  const p = predictBall(g, tLead);
  const gx = 0 + A.err, gz = atk * (F.L + 3);
  _a.set(gx - p.x, 0, gz - p.z).normalize();
  const behind = Math.sign(p.z - c.pos.z) === atk || Math.abs(p.z - c.pos.z) < 2;
  let tx, tz;
  if (!behind && Math.abs(p.z - ownZ) < Math.abs(c.pos.z - ownZ)) {
    // wrong side of the ball: loop back around toward our own goal
    tx = p.x + Math.sign(c.pos.x - p.x || 1) * 7; tz = p.z - atk * 8;
  } else { const off = Math.min(2.6, Math.max(0, (dist - 3) * 0.35)); tx = p.x - _a.x * off; tz = p.z - _a.z * off; }
  const r = steerTo(c, tx, tz, inp, D, { boostDist: 5 });
  // shots: jump for bouncing balls, flip into low ones, fly to high ones
  const ahead = r.ang !== undefined && Math.abs(Math.atan2(_t.subVectors(b.pos, c.pos).dot(_r), _t.dot(_f))) < 0.35;
  if (dist < 3.4 + BR && b.pos.y > 1.4 + BR && b.pos.y < 3.0 + BR && ahead) { A.seq = 'jumpshot'; A.seqT = 0; }
  else if (dist < 3.0 + BR && b.pos.y < 1.5 + BR && ahead && c.vel.length() > 7 && Math.random() < D.dodge * dt * 30) { A.seq = 'flip'; A.seqT = 0; A.flipSide = 0; }
  else if (D.aerial && b.pos.y > 4.5 + BR && b.pos.y < 14 && Math.hypot(b.pos.x - c.pos.x, b.pos.z - c.pos.z) < b.pos.y * 1.3 + 2 && c.boost > 35 && ahead && b.vel.y > -6) { A.seq = 'aerial'; A.seqT = 0; }
  return inp;
}
