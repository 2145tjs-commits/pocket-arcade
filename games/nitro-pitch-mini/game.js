// Nitro Pitch Mini — an original top-down car-soccer game with several modes and online play.
"use strict";

let inPopup = false;
try {
  if (chrome.extension.getViews({ type: "popup" }).includes(window)) { inPopup = true; document.documentElement.classList.add("popup"); }
} catch { /* not running as an extension */ }

const $ = (id) => document.getElementById(id);
const canvas = $("view");
let ctx = canvas.getContext("2d");
const W = 480, H = 600;
const dpr = Math.min(window.devicePixelRatio || 1, 2);
canvas.width = W * dpr; canvas.height = H * dpr;

// Vertical pitch: orange defends the top, blue defends the bottom.
const FL = 30, FR = 450, FT = 62, FB = 548, CX = 240, CY = 305, GD = 24, CAR_R = 16;
const BLUE = "#3d9bff", ORANGE = "#ff8f2e", TEAM_COLOR = [BLUE, ORANGE];
const HOOP_Y = [FT + 72, FB - 72];   // ring each team shoots at: blue → top, orange → bottom
const HOOP_R = 26;

const MODES = {
  classic: { name: "Classic", desc: "Standard car soccer. Most goals in 2 minutes wins.",
    goalW: 150, ballR: 11, friction: 0.55, bounce: 0.85, maxBall: 720, grip: 9, field: "#12343c", field2: "#0f2c33", line: "rgba(216,246,255,0.75)", stripes: true },
  hoops: { name: "Hoops", desc: "No goals. Knock the ball through the ring in the other half.",
    hoops: true, ballR: 12, friction: 0.7, bounce: 0.8, maxBall: 680, grip: 9, field: "#4a3320", field2: "#3b2817", line: "rgba(255,236,210,0.7)" },
  ice: { name: "Ice Hockey", desc: "Slippery rink, a sliding puck and narrow goals.",
    goalW: 116, ballR: 10, friction: 0.12, bounce: 0.92, maxBall: 760, grip: 1.6, puck: true, field: "#e3f0f7", field2: "#cfe3ee", line: "rgba(200,40,60,0.55)" },
  homing: { name: "Homing Ball", desc: "After every touch the ball flies itself at the other goal, faster each hit.",
    goalW: 170, ballR: 11, friction: 0, bounce: 0.95, maxBall: 640, grip: 9, homing: true, field: "#2d1836", field2: "#24122c", line: "rgba(255,205,240,0.7)", stripes: true },
  powers: { name: "Power-Ups", desc: "Random powers every few seconds: punch, freeze, magnet and spikes.",
    goalW: 150, ballR: 11, friction: 0.55, bounce: 0.85, maxBall: 760, grip: 9, powers: true, field: "#183a2e", field2: "#133126", line: "rgba(210,255,235,0.7)", stripes: true },
};
const POWER_NAMES = { punch: "Punch", freeze: "Freeze", magnet: "Magnet", spikes: "Spikes" };
const POWER_KEYS = Object.keys(POWER_NAMES);

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const r2 = (v) => Math.round(v * 100) / 100;

// ---------- state ----------
let level = 1, modeKey = "classic", teamSize = 1, M = MODES.classic, muted = false, paused = false;
let phase = "menu", phaseT = 0, clock = 120, overtime = false, lastScorer = 0, shakeT = 0;
let GL = CX - 75, GR = CX + 75;
let myIdx = 0, flip = false;           // which car is mine, and whether my view is turned around (online guest)
const score = [0, 0];
const ball = { x: CX, y: CY, vx: 0, vy: 0, spin: 0, r: 11, homeTeam: null, homeSpeed: 0, stuckTo: null };
let cars = [];
const pads = [[72, 108], [408, 108], [72, 502], [408, 502], [62, CY], [418, CY]].map(([x, y]) => ({ x, y, cd: 0 }));
const sparks = [], rings = [], trail = [];
const pointer = { x: CX, y: CY };
const keys = new Set();
let powerSeq = 0;

// ---------- controls (rebindable, saved between sessions) ----------
const DEFAULT_CONTROLS = {
  mode: "pointer", go: "KeyF", boost: "Space", power: "KeyE",
  up: "KeyW", down: "KeyS", left: "KeyA", right: "KeyD", pause: "KeyP", mute: "KeyM",
};
const ACTIONS = [
  ["go", "Drive toward pointer", "pointer"],
  ["up", "Forward", "keys"], ["down", "Reverse", "keys"], ["left", "Turn left", "keys"], ["right", "Turn right", "keys"],
  ["boost", "Boost", ""], ["power", "Use power-up", ""], ["pause", "Pause", ""], ["mute", "Mute", ""],
];
const controls = { ...DEFAULT_CONTROLS };
try { Object.assign(controls, JSON.parse(localStorage.getItem("npm-controls") || "{}")); } catch { /* storage unavailable */ }
function saveControls() { try { localStorage.setItem("npm-controls", JSON.stringify(controls)); } catch { /* ignore */ } }
const held = (action) => keys.has(controls[action]);
const activeActions = () => ACTIONS.filter(([, , m]) => !m || m === controls.mode);
let capturing = null;

function keyName(code) {
  const named = {
    Space: "Space", ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→",
    Mouse0: "Left click", Mouse1: "Middle click", Mouse2: "Right click", Mouse3: "Mouse back", Mouse4: "Mouse forward",
    ShiftLeft: "Left Shift", ShiftRight: "Right Shift", ControlLeft: "Left Ctrl", ControlRight: "Right Ctrl",
    AltLeft: "Left Alt", AltRight: "Right Alt", Enter: "Enter", Tab: "Tab", Backspace: "Backspace", CapsLock: "Caps Lock",
  };
  if (!code) return "—";
  if (named[code]) return named[code];
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  if (code.startsWith("Numpad")) return "Num " + code.slice(6);
  return code;
}

function hintText() {
  const k = (a) => keyName(controls[a]);
  const compact = [controls.up, controls.left, controls.down, controls.right].every((c) => c.startsWith("Key") || c.startsWith("Arrow"));
  const drive = controls.mode === "pointer"
    ? `${k("go")}: drive to pointer`
    : `${[k("up"), k("left"), k("down"), k("right")].join(compact ? "" : " ")}: drive`;
  const power = modeKey === "powers" ? `  ·  ${k("power")}: power-up` : "";
  return `${drive}  ·  ${k("boost")}: boost${power}  ·  ${k("pause")} pause  ·  ${k("mute")} ${muted ? "unmute" : "mute"}`;
}

function renderControls() {
  document.querySelectorAll("[data-mode]").forEach((b) => b.classList.toggle("on", b.dataset.mode === controls.mode));
  const list = $("bindList");
  list.innerHTML = "";
  for (const [action, label] of activeActions()) {
    const row = document.createElement("div"); row.className = "bindrow";
    const name = document.createElement("span"); name.textContent = label;
    const btn = document.createElement("button");
    btn.textContent = capturing === action ? "Press a key or click…" : keyName(controls[action]);
    btn.classList.toggle("wait", capturing === action);
    btn.addEventListener("click", () => { capturing = capturing === action ? null : action; renderControls(); });
    row.append(name, btn); list.append(row);
  }
  $("keyhint").textContent = hintText();
  canvas.style.cursor = controls.mode === "pointer" ? "none" : "default";
}

function finishCapture(code) {
  const action = capturing; capturing = null;
  if (code !== "Escape" && action) {
    for (const [a] of activeActions()) if (a !== action && controls[a] === code) controls[a] = controls[action];
    controls[action] = code;
    saveControls();
  }
  renderControls();
}

// ---------- match setup ----------
function makeCar(team, human) {
  return {
    team, human, remote: false, x: 0, y: 0, vx: 0, vy: 0, a: 0, tx: 0, ty: 0, ta: 0,
    boost: 50, boosting: false, cap: 1, turn: 6.5, color: TEAM_COLOR[team],
    power: null, powerCd: 3 + Math.random() * 3, magnetT: 0, spikesT: 0, frozenT: 0, aiPowerT: 0,
    look: human ? { ...garage } : randomLook(),
  };
}

function setupCars() {
  const online = net.connected;
  cars = [makeCar(0, true)];
  for (let i = 1; i < teamSize; i++) cars.push(Object.assign(makeCar(0, false), { cap: 0.9, turn: 5.5 }));
  for (let i = 0; i < teamSize; i++) {
    const c = makeCar(1, false);
    if (online && i === 0) { c.remote = true; c.look = net.remoteLook || randomLook(); }   // the online friend drives this one
    else if (online) Object.assign(c, { cap: 0.9, turn: 5.5 });     // CPU teammate for the friend
    else Object.assign(c, { cap: [0.66, 0.84, 1][level], turn: [3.4, 5, 6.5][level] });
    cars.push(c);
  }
}

const KICKOFF = { 1: [[0, 110]], 2: [[-70, 100], [70, 170]], 3: [[0, 110], [-115, 160], [115, 160]] };
function kickoff() {
  Object.assign(ball, { x: CX, y: CY, vx: 0, vy: 0, homeTeam: null, homeSpeed: 260, stuckTo: null });
  trail.length = 0;
  for (const team of [0, 1]) {
    const mates = cars.filter((c) => c.team === team);
    mates.forEach((c, i) => {
      const [dx, dy] = KICKOFF[mates.length][i];
      c.x = CX + (team === 0 ? dx : -dx); c.y = team === 0 ? FB - dy : FT + dy;
      c.a = team === 0 ? -Math.PI / 2 : Math.PI / 2;
      Object.assign(c, { vx: 0, vy: 0, boost: 50, boosting: false, magnetT: 0, spikesT: 0, frozenT: 0 });
    });
  }
  for (const p of pads) p.cd = 0;
  phase = "countdown"; phaseT = 3;
}

function newMatch() {
  M = MODES[modeKey];
  const gw = M.goalW || 150; GL = CX - gw / 2; GR = CX + gw / 2;
  ball.r = M.ballR;
  score[0] = score[1] = 0; clock = 120; overtime = false; paused = false;
  sparks.length = 0; rings.length = 0;
  setupCars();
  kickoff();
}

// ---------- physics ----------
function confine(o, r, e) {
  if (o.y < FT || o.y > FB) {
    if (o.x < GL + r) { o.x = GL + r; o.vx = Math.abs(o.vx) * e; }
    if (o.x > GR - r) { o.x = GR - r; o.vx = -Math.abs(o.vx) * e; }
    if (o.y < FT - GD + r) { o.y = FT - GD + r; o.vy = Math.abs(o.vy) * e; }
    if (o.y > FB + GD - r) { o.y = FB + GD - r; o.vy = -Math.abs(o.vy) * e; }
    return;
  }
  if (o.x < FL + r) { o.x = FL + r; o.vx = Math.abs(o.vx) * e; }
  if (o.x > FR - r) { o.x = FR - r; o.vx = -Math.abs(o.vx) * e; }
  const inMouth = !M.hoops && o.x > GL + r && o.x < GR - r;
  if (!inMouth) {
    if (o.y < FT + r) { o.y = FT + r; o.vy = Math.abs(o.vy) * e; }
    if (o.y > FB - r) { o.y = FB - r; o.vy = -Math.abs(o.vy) * e; }
  }
}

function bump(a, b, ra, rb, ma, mb, e) {
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), min = ra + rb;
  if (d >= min || d < 1e-6) return 0;
  const nx = dx / d, ny = dy / d, push = min - d, total = ma + mb;
  a.x -= nx * push * (mb / total); a.y -= ny * push * (mb / total);
  b.x += nx * push * (ma / total); b.y += ny * push * (ma / total);
  const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (vn >= 0) return 0;
  const j = -(1 + e) * vn / (1 / ma + 1 / mb);
  a.vx -= (j / ma) * nx; a.vy -= (j / ma) * ny;
  b.vx += (j / mb) * nx; b.vy += (j / mb) * ny;
  return -vn;
}

// Pointer position in pitch coordinates (the online guest sees the pitch turned around).
const worldPointer = () => (flip ? { x: 2 * CX - pointer.x, y: 2 * CY - pointer.y } : { x: pointer.x, y: pointer.y });
const IDLE = { m: 0, go: false, b: false, u: false, d: false, l: false, r: false, px: CX, py: CY, ps: 0 };
function localInput() {
  const p = worldPointer();
  return { m: controls.mode === "keys" ? 1 : 0, go: held("go"), b: held("boost"), u: held("up"), d: held("down"),
    l: held("left"), r: held("right"), px: r2(p.x), py: r2(p.y), ps: powerSeq };
}

function driveFromInput(car, inp, dt) {
  if (inp.m === 1) {
    const steer = (inp.r ? 1 : 0) - (inp.l ? 1 : 0);
    driveCar(car, steer ? car.a + steer * 4.2 * dt : null, inp.u, inp.b, dt, inp.d && !inp.u);
    return;
  }
  const pd = Math.hypot(inp.px - car.x, inp.py - car.y);
  const want = (inp.go || inp.b) && pd > 14 ? Math.atan2(inp.py - car.y, inp.px - car.x) : null;
  driveCar(car, want, inp.go && pd > 14, inp.b, dt);
}

function driveCar(car, wantAngle, go, boost, dt, rev = false) {
  if (car.frozenT > 0) {
    car.frozenT -= dt; car.boosting = false;
    const k = Math.exp(-6 * dt); car.vx *= k; car.vy *= k;
    car.x += car.vx * dt; car.y += car.vy * dt; confine(car, CAR_R, 0.3);
    return;
  }
  if (wantAngle !== null) {
    const max = car.turn * dt;
    car.a = wrap(car.a + clamp(wrap(wantAngle - car.a), -max, max));
  }
  const cs = Math.cos(car.a), sn = Math.sin(car.a);
  let f = car.vx * cs + car.vy * sn;
  let l = -car.vx * sn + car.vy * cs;
  const f0 = f;
  car.boosting = boost && car.boost > 0;
  if (car.boosting) { car.boost = Math.max(0, car.boost - 38 * dt); f += 900 * dt; }
  else {
    car.boost = Math.min(100, car.boost + 5 * dt);
    if (go) f += 520 * dt;
    else if (rev) f = Math.max(-170, f - 620 * dt);
    else f *= Math.exp(-(M.puck ? 0.6 : 1.8) * dt);
  }
  const maxS = (car.boosting ? 430 : 265) * car.cap;
  if (f > maxS) f = Math.max(maxS, Math.min(f, f0 - 300 * dt));
  l *= Math.exp(-M.grip * dt);
  car.vx = cs * f - sn * l; car.vy = sn * f + cs * l;
  car.x += car.vx * dt; car.y += car.vy * dt;
  confine(car, CAR_R, 0.3);
}

const attackPoint = (team) => (M.hoops ? { x: CX, y: HOOP_Y[team] } : { x: CX, y: team === 0 ? FT - 10 : FB + 10 });
const ownGoalY = (team) => (team === 0 ? FB : FT);

function cpuDrive(car, dt) {
  const lvl = car.team === 1 && !net.connected ? level : 1;
  const mates = cars.filter((c) => c.team === car.team).sort((p, q) => dist(p, ball) - dist(q, ball));
  const rank = mates.indexOf(car);
  const goal = attackPoint(car.team);
  let tx, ty;
  const chasing = rank === 0;

  if (chasing) {
    const dist0 = dist(car, ball);
    const lead = Math.min(0.6, dist0 / 300) * [0.2, 0.6, 1][lvl];
    const px = clamp(ball.x + ball.vx * lead, FL + 10, FR - 10), py = clamp(ball.y + ball.vy * lead, FT + 10, FB - 10);
    let ax = goal.x - px, ay = goal.y - py; const al = Math.hypot(ax, ay) || 1; ax /= al; ay /= al;
    tx = px - ax * (ball.r + 10); ty = py - ay * (ball.r + 10);
    const behind = (px - car.x) * ax + (py - car.y) * ay;
    if (behind < 6) {
      const side = ((car.x - px) * -ay + (car.y - py) * ax) >= 0 ? 1 : -1;
      tx = px - ax * 60 + -ay * side * 48; ty = py - ay * 60 + ax * side * 48;
    } else if (dist0 < 46) { tx = px; ty = py; }
  } else if (rank === 1) {
    const gy = ownGoalY(car.team);
    tx = CX + (ball.x - CX) * 0.5; ty = gy + (ball.y - gy) * 0.35;
  } else {
    tx = CX + (ball.x - CX) * 0.6 + (car.x < CX ? -70 : 70); ty = CY + (ball.y - CY) * 0.5 + (car.team === 0 ? 60 : -60);
  }
  tx = clamp(tx, FL + CAR_R, FR - CAR_R); ty = clamp(ty, FT + CAR_R, FB - CAR_R);
  const d = Math.hypot(tx - car.x, ty - car.y);
  if (!chasing && d < 20) {
    driveCar(car, Math.atan2(ball.y - car.y, ball.x - car.x), false, false, dt);
  } else {
    const want = Math.atan2(ty - car.y, tx - car.x), off = Math.abs(wrap(want - car.a));
    const far = d > (lvl === 2 ? 110 : 190);
    driveCar(car, want, off < 1.9, lvl > 0 && off < 0.25 && far && car.boost > 12 && (chasing || d > 160), dt);
  }

  if (M.powers && car.power) {
    car.aiPowerT += dt;
    const db = dist(car, ball);
    const ballAhead = (goal.x - car.x) * (ball.x - car.x) + (goal.y - car.y) * (ball.y - car.y) > 0;
    const use = car.power === "punch" ? db < 70 && ballAhead
      : car.power === "spikes" ? db < 110
      : car.power === "magnet" ? db < 200 && ballAhead
      : car.aiPowerT > 1.5;
    if (use && car.aiPowerT > 0.4) usePower(car);
  }
}

// ---------- power-ups ----------
function usePower(car) {
  const p = car.power;
  if (!p || car.frozenT > 0) return;
  car.power = null; car.powerCd = 8 + Math.random() * 4; car.aiPowerT = 0;
  if (p === "punch") {
    rings.push({ x: car.x, y: car.y, r: 10, max: 95, t: 0.35, life: 0.35, color: "#ffe14a" });
    const dx = ball.x - car.x, dy = ball.y - car.y, d = Math.hypot(dx, dy) || 1;
    if (d < 95) { ball.stuckTo = null; ball.vx = (dx / d) * 680; ball.vy = (dy / d) * 680; touch(car); }
    tone(110, 0.25, "sawtooth", 0.18, 50);
  } else if (p === "freeze") {
    const foes = cars.filter((c) => c.team !== car.team).sort((a, b) => dist(a, car) - dist(b, car));
    if (foes[0]) { foes[0].frozenT = 1.6; rings.push({ x: foes[0].x, y: foes[0].y, r: 6, max: 40, t: 0.4, life: 0.4, color: "#bfefff" }); }
    tone(1400, 0.3, "sine", 0.1, 500);
  } else if (p === "magnet") {
    car.magnetT = 3; tone(300, 0.4, "triangle", 0.1, 600);
  } else if (p === "spikes") {
    car.spikesT = 4; tone(700, 0.15, "square", 0.08, 900);
  }
}

function touch(car) {
  if (M.homing) {
    ball.homeSpeed = ball.homeTeam === null ? 280 : Math.min(M.maxBall, ball.homeSpeed + 45);
    ball.homeTeam = car.team;
  }
}

function updatePowers(dt) {
  for (const c of cars) {
    if (!c.power) { c.powerCd -= dt; if (c.powerCd <= 0) c.power = POWER_KEYS[Math.floor(Math.random() * POWER_KEYS.length)]; }
    if (c.magnetT > 0) {
      c.magnetT -= dt;
      const dx = c.x - ball.x, dy = c.y - ball.y, d = Math.hypot(dx, dy);
      if (d < 230 && d > 1 && !ball.stuckTo) { ball.vx += (dx / d) * 900 * dt; ball.vy += (dy / d) * 900 * dt; }
    }
    if (c.spikesT > 0) {
      c.spikesT -= dt;
      if (!ball.stuckTo && c.frozenT <= 0 && dist(c, ball) < CAR_R + ball.r + 4) { ball.stuckTo = c; touch(c); }
    }
  }
  const s = ball.stuckTo;
  if (s) {
    const cs = Math.cos(s.a), sn = Math.sin(s.a);
    if (s.spikesT <= 0 || s.frozenT > 0) {
      ball.stuckTo = null; ball.vx = s.vx + cs * 220; ball.vy = s.vy + sn * 220;
    } else {
      ball.x = s.x + cs * (CAR_R + ball.r + 1); ball.y = s.y + sn * (CAR_R + ball.r + 1); ball.vx = s.vx; ball.vy = s.vy;
    }
  }
}

// ---------- main step (runs on the host, or offline) ----------
function step(dt) {
  if (phase === "countdown") {
    const before = Math.ceil(phaseT); phaseT -= dt;
    if (phaseT > 0 && Math.ceil(phaseT) !== before) tone(440, 0.1, "square", 0.06);
    if (phaseT <= 0) { phase = "play"; tone(880, 0.25, "square", 0.07); }
    return;
  }
  if (phase === "goal") {
    phaseT -= dt;
    if (phaseT <= 0) { if (overtime) return endMatch(); kickoff(); return; }
  } else if (phase === "play" && !overtime) {
    clock -= dt;
    if (clock <= 0) {
      clock = 0;
      if (score[0] === score[1]) { overtime = true; tone(220, 0.5, "sawtooth", 0.07, 440); }
      else return endMatch();
    }
  }

  for (const c of cars) {
    if (c.human) driveFromInput(c, localInput(), dt);
    else if (c.remote) {
      const inp = net.remoteInput || IDLE;
      if (inp.ps !== net.lastPs) { net.lastPs = inp.ps; if (M.powers) usePower(c); }
      driveFromInput(c, inp, dt);
    } else cpuDrive(c, dt);
  }
  for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) bump(cars[i], cars[j], CAR_R, CAR_R, 1, 1, 0.4);
  if (M.powers) updatePowers(dt);

  if (!ball.stuckTo) {
    ball.x += ball.vx * dt; ball.y += ball.vy * dt;
    const k = Math.exp(-M.friction * dt); ball.vx *= k; ball.vy *= k;
    if (M.homing && ball.homeTeam !== null) {
      const tp = attackPoint(ball.homeTeam);
      let ang = Math.atan2(ball.vy, ball.vx), sp = Math.hypot(ball.vx, ball.vy);
      ang += clamp(wrap(Math.atan2(tp.y - ball.y, tp.x - ball.x) - ang), -2.2 * dt, 2.2 * dt);
      sp += (ball.homeSpeed - sp) * Math.min(1, 2.5 * dt);
      ball.vx = Math.cos(ang) * sp; ball.vy = Math.sin(ang) * sp;
    }
    for (const c of cars) {
      const hit = bump(c, ball, CAR_R, ball.r, 6, 1, M.puck ? 0.6 : 0.75);
      if (hit > 20) touch(c);
      if (hit > 60) hitSound(hit);
    }
    const sp = Math.hypot(ball.vx, ball.vy);
    if (sp > M.maxBall) { ball.vx *= M.maxBall / sp; ball.vy *= M.maxBall / sp; }
    confine(ball, ball.r, M.bounce);
  }
  for (const c of cars) confine(c, CAR_R, 0.3);

  for (const p of pads) {
    if (p.cd > 0) { p.cd -= dt; continue; }
    for (const c of cars) {
      if (c.boost < 100 && Math.hypot(c.x - p.x, c.y - p.y) < CAR_R + 12) {
        c.boost = Math.min(100, c.boost + 35); p.cd = 6; if (c === cars[myIdx]) tone(660, 0.1, "square", 0.05, 1200); break;
      }
    }
  }

  if (phase === "play") {
    let scorer = -1;
    if (M.hoops) { for (const t of [0, 1]) if (Math.hypot(ball.x - CX, ball.y - HOOP_Y[t]) < HOOP_R - ball.r * 0.4) scorer = t; }
    else if (ball.y < FT - ball.r) scorer = 0;
    else if (ball.y > FB + ball.r) scorer = 1;
    if (scorer >= 0) {
      lastScorer = scorer; score[scorer]++;
      phase = "goal"; phaseT = 1.8; ball.stuckTo = null;
      celebrate(scorer, ball.x, ball.y);
    }
  }
}

function celebrate(team, x, y) {
  shakeT = 0.45;
  rings.push({ x, y, r: 10, max: 170, t: 0.7, life: 0.7, color: TEAM_COLOR[team] });
  for (let i = 0; i < 70; i++) {
    const a = Math.random() * Math.PI * 2, s = 80 + Math.random() * 320;
    sparks.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0.8 + Math.random() * 0.6, life: 1.4, s: 2 + Math.random() * 3,
      color: Math.random() < 0.7 ? TEAM_COLOR[team] : "#ffe14a", drag: 2.2 });
  }
  [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.28, "triangle", 0.14), i * 100));
}
function hitSound(hit) { tone(130 + Math.min(1, hit / 500) * 140, 0.15, "triangle", 0.08 + Math.min(1, hit / 500) * 0.2, 60); }

// Visual effects that run on every screen, host or guest.
function updateEffects(dt) {
  shakeT = Math.max(0, shakeT - dt);
  for (const c of cars) {
    if (c.boosting && Math.random() < 0.7) {
      const cs = Math.cos(c.a), sn = Math.sin(c.a);
      sparks.push({ x: c.x - cs * 18, y: c.y - sn * 18, vx: -cs * 70 + (Math.random() - 0.5) * 70, vy: -sn * 70 + (Math.random() - 0.5) * 70,
        t: 0.35, life: 0.35, s: 3, color: trailColor(c) });
    }
  }
  for (let i = sparks.length - 1; i >= 0; i--) {
    const s = sparks[i]; s.t -= dt; s.x += s.vx * dt; s.y += s.vy * dt;
    if (s.drag) { const k = Math.exp(-s.drag * dt); s.vx *= k; s.vy *= k; }
    if (s.t <= 0) sparks.splice(i, 1);
  }
  for (let i = rings.length - 1; i >= 0; i--) { rings[i].t -= dt; if (rings[i].t <= 0) rings.splice(i, 1); }
  ball.spin += (Math.hypot(ball.vx, ball.vy) / ball.r) * dt * 0.5;
  trail.push({ x: ball.x, y: ball.y });
  if (trail.length > 12) trail.shift();
}

function endMatch() {
  phase = "over";
  const mine = cars[myIdx] ? cars[myIdx].team : 0;
  const won = score[mine] > score[1 - mine];
  const r = $("result");
  const team = teamSize > 1;
  const names = net.connected
    ? [team ? "Your team wins" : "You win", team ? "Their team wins" : "Your friend wins"]
    : [team ? "Your team wins" : "You win", team ? "Orange team wins" : "CPU wins"];
  r.textContent = `${won ? names[0] : names[1]} ${Math.max(...score)}–${Math.min(...score)}`;
  r.style.color = won ? TEAM_COLOR[mine] : TEAM_COLOR[1 - mine];
  r.hidden = false;
  $("play").textContent = "PLAY AGAIN";
  showMenu();
}

// ---------- online play (peer to peer, codes swapped by hand) ----------
const RTC_CONFIG = { iceServers: [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }, { urls: ["stun:stun.cloudflare.com:3478"] }, { urls: ["turn:free.expressturn.com:3478?transport=udp", "turn:free.expressturn.com:3478?transport=tcp"], username: "000000002112854984", credential: "ny2gr+cls2startyeJXeey0rdDc=" }] };
fetch("/api/ice", { cache: "no-store" }).then((r) => r.ok ? r.json() : null).then((j) => { if (j && Array.isArray(j.iceServers) && j.iceServers.length) RTC_CONFIG.iceServers = j.iceServers.concat(RTC_CONFIG.iceServers); }).catch(() => {});
const net = { remoteLook: null, role: null, pc: null, ctl: null, st: null, ws: null, viaRelay: false, connected: false, remoteInput: null, lastPs: 0, sendT: 0, lastSeen: 0 };

async function packCode(desc) {
  const json = JSON.stringify({ t: desc.type, s: desc.sdp });
  const zipped = new Blob([json]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  const bytes = new Uint8Array(await new Response(zipped).arrayBuffer());
  let bin = ""; for (const b of bytes) bin += String.fromCharCode(b);
  return "NPM1." + btoa(bin);
}
async function unpackCode(code) {
  code = code.trim().replace(/\s+/g, "");
  if (!code.startsWith("NPM1.")) throw new Error("not a Nitro Pitch code");
  const bytes = Uint8Array.from(atob(code.slice(5)), (c) => c.charCodeAt(0));
  const text = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
  const o = JSON.parse(text);
  return { type: o.t, sdp: o.s };
}
function gathered(pc) {
  return new Promise((res) => {
    if (pc.iceGatheringState === "complete") return res();
    const t = setTimeout(res, 4000);
    pc.addEventListener("icegatheringstatechange", () => { if (pc.iceGatheringState === "complete") { clearTimeout(t); res(); } });
  });
}
function netStatus(text) { $("netStatus").textContent = text; }

// Last resort when the network blocks WebRTC entirely: a few seconds after the codes are swapped, both sides
// join the same room on the arcade's WebSocket relay (wss on port 443, see relay/), named from the two
// connection fingerprints, and the match runs through that.
let RELAY_URL = null;
const RELAY_READY = fetch("/shared/relay.json", { cache: "no-store" }).then((r) => r.ok ? r.json() : null).then((j) => { RELAY_URL = j && j.url ? String(j.url).replace(/\/+$/, "") : ""; }).catch(() => { RELAY_URL = ""; });
const fpOf = (sdp) => ((sdp || "").match(/a=fingerprint:\S+ (\S+)/) || [])[1] || "";
function relayLater(pc, offerSdp, answerSdp) {
  setTimeout(async () => {
    if (net.pc !== pc || net.connected) return;
    await RELAY_READY; if (!RELAY_URL || net.pc !== pc || net.connected) return;
    const b = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("pa|" + fpOf(offerSdp) + "|" + fpOf(answerSdp))));
    const key = Array.from(b.slice(0, 16), (x) => x.toString(16).padStart(2, "0")).join("");
    let ws; try { ws = new WebSocket(RELAY_URL.replace(/^http/, "ws") + "/r/" + key); } catch { return; }
    net.ws = ws;
    ws.onmessage = (e) => {
      const d = String(e.data);
      if (d === "_up") {
        if (net.connected || net.pc !== pc) return;
        net.viaRelay = true;
        for (const ch of [net.ctl, net.st]) if (ch) { ch.onopen = ch.onclose = ch.onmessage = null; }
        pc.onconnectionstatechange = null; try { pc.close(); } catch { /* ignore */ }
        const fake = (l) => ({ readyState: "open", send: (t) => { if (ws.readyState === 1) ws.send(l + t); }, close() {} });
        net.ctl = fake("c"); net.st = fake("s");
        onConnected(); return;
      }
      if (!net.viaRelay) return;
      if (d === "_down") { lostConnection(); return; }
      takeMsg(d.slice(1), d[0] === "c" ? onCtl : onState);
    };
    ws.onclose = () => { if (net.viaRelay && net.ws === ws) lostConnection(); };
  }, 4000);
}

function newPeer(role) {
  closeNet();
  const pc = new RTCPeerConnection(RTC_CONFIG);
  net.pc = pc; net.role = role; net.lastPs = 0; net.remoteInput = null;
  net.ctl = pc.createDataChannel("ctl", { negotiated: true, id: 0 });
  net.st = pc.createDataChannel("st", { negotiated: true, id: 1, ordered: false, maxRetransmits: 0 });
  net.ctl.onopen = onConnected;
  net.ctl.onclose = () => lostConnection();
  net.ctl.onmessage = (e) => takeMsg(e.data, onCtl);
  net.st.onmessage = (e) => takeMsg(e.data, onState);
  pc.onconnectionstatechange = () => { if (pc.connectionState === "failed") lostConnection(); };
  return pc;
}

function closeNet() {
  try { net.ctl && net.ctl.close(); } catch { /* ignore */ }
  try { net.pc && net.pc.close(); } catch { /* ignore */ }
  const ws = net.ws; net.ws = null; try { ws && ws.close(); } catch { /* ignore */ }
  Object.assign(net, { role: null, pc: null, ctl: null, st: null, connected: false, remoteInput: null, viaRelay: false });
}

async function hostGame() {
  $("hostBox").hidden = false; $("joinBox").hidden = true;
  $("hostCode").value = ""; $("hostReply").value = "";
  netStatus("Making your code…");
  const pc = newPeer("host");
  await pc.setLocalDescription(await pc.createOffer());
  await gathered(pc);
  $("hostCode").value = await packCode(pc.localDescription);
  netStatus("Send the code to your friend, then paste their reply code.");
}
async function hostConnect() {
  if (!net.pc || net.role !== "host") return netStatus("Press Host a game first.");
  try { const pc = net.pc, ans = await unpackCode($("hostReply").value); await pc.setRemoteDescription(ans); netStatus("Connecting…"); relayLater(pc, pc.localDescription.sdp, ans.sdp); }
  catch { netStatus("That reply code didn't work. Check you copied all of it."); }
}
async function joinMake() {
  const code = $("joinCode").value;
  if (!code.trim()) return netStatus("Paste the host's code first.");
  const pc = newPeer("guest");
  try {
    await pc.setRemoteDescription(await unpackCode(code));
    await pc.setLocalDescription(await pc.createAnswer());
    netStatus("Making your reply code…");
    await gathered(pc);
    $("joinReply").value = await packCode(pc.localDescription);
    relayLater(pc, pc.remoteDescription.sdp, pc.localDescription.sdp);
    netStatus("Send this reply code back to the host. You'll connect once they paste it.");
  } catch { netStatus("That code didn't work. Check you copied all of it."); closeNet(); }
}

function onConnected() {
  net.connected = true; net.lastSeen = performance.now();
  $("online").hidden = true;
  $("result").hidden = true;
  if (net.role === "guest") { myIdx = -1; flip = true; sendCtl({ k: "look", look: garage }); }
  showMenu();
  tone(660, 0.12, "triangle", 0.1); setTimeout(() => tone(990, 0.15, "triangle", 0.1), 120);
}

function lostConnection() {
  if (!net.role) return;
  const was = net.connected;
  closeNet();
  myIdx = 0; flip = false;
  if (was) {
    phase = "menu";
    const r = $("result"); r.textContent = "Connection lost"; r.style.color = "#ff6b6b"; r.hidden = false;
    setupCars(); kickoff(); phase = "menu";
    showMenu();
  } else netStatus("Couldn't connect. Try new codes, or a different network.");
}

function sendCtl(msg) { if (net.ctl && net.ctl.readyState === "open") net.ctl.send(JSON.stringify(msg)); }
function sendSt(msg) { if (net.st && net.st.readyState === "open") net.st.send(JSON.stringify(msg)); }

// a malformed message from the other player is dropped instead of breaking the match
function takeMsg(raw, to) {
  if (typeof raw !== "string" || raw.length > 65536) return;
  let m; try { m = JSON.parse(raw); } catch { return; }
  if (!m || typeof m !== "object" || Array.isArray(m)) return;
  try { to(m); } catch (e) { console.warn("Ignored a bad message", e); }
}
function onCtl(msg) {
  net.lastSeen = performance.now();
  if (net.role === "host" && msg.k === "look") { net.remoteLook = cleanLook(msg.look); return; }
  if (net.role === "guest" && msg.k === "start") {
    modeKey = msg.mode; teamSize = msg.size;
    newMatch();
    (msg.looks || []).forEach((l, i) => { if (cars[i]) cars[i].look = cleanLook(l); });
    myIdx = msg.me; flip = true;
    for (const c of cars) { c.tx = c.x; c.ty = c.y; c.ta = c.a; }
    $("overlay").hidden = true;
    if (!audio) { try { audio = new AudioContext(); } catch { audio = null; } }
  }
}

function snapshot() {
  return {
    k: "s", ph: phase, pt: r2(phaseT), cl: r2(clock), ot: overtime, sc: score, ls: lastScorer,
    b: [r2(ball.x), r2(ball.y), r2(ball.vx), r2(ball.vy), ball.homeTeam === null ? -1 : ball.homeTeam],
    c: cars.map((c) => [r2(c.x), r2(c.y), Math.round(c.a * 1000) / 1000, Math.round(c.boost), c.boosting ? 1 : 0,
      r2(c.frozenT), r2(c.spikesT), r2(c.magnetT), c.power ? POWER_KEYS.indexOf(c.power) : -1, r2(c.powerCd)]),
    p: pads.map((p) => (p.cd > 0 ? 1 : 0)),
  };
}

function onState(msg) {
  net.lastSeen = performance.now();
  if (net.role === "host" && msg.k === "i") { const n = (v) => (Number.isFinite(v) ? v : 0); net.remoteInput = { ...msg, px: n(msg.px), py: n(msg.py) }; return; }
  if (net.role !== "guest" || msg.k !== "s" || msg.c.length !== cars.length) return;
  const prevPhase = phase, prevGoals = score[0] + score[1], prevCount = Math.ceil(phaseT);
  phase = msg.ph; phaseT = msg.pt; clock = msg.cl; overtime = msg.ot; lastScorer = msg.ls;
  score[0] = msg.sc[0]; score[1] = msg.sc[1];
  const [bx, by, bvx, bvy, bh] = msg.b;
  if (Math.hypot(bx - ball.x, by - ball.y) > 80) { ball.x = bx; ball.y = by; trail.length = 0; }
  ball.tx = bx; ball.ty = by; ball.vx = bvx; ball.vy = bvy; ball.homeTeam = bh < 0 ? null : bh;
  msg.c.forEach((v, i) => {
    const c = cars[i];
    if (Math.hypot(v[0] - c.x, v[1] - c.y) > 120) { c.x = v[0]; c.y = v[1]; c.a = v[2]; }
    c.tx = v[0]; c.ty = v[1]; c.ta = v[2]; c.boost = v[3]; c.boosting = !!v[4];
    c.frozenT = v[5]; c.spikesT = v[6]; c.magnetT = v[7]; c.power = v[8] < 0 ? null : POWER_KEYS[v[8]]; c.powerCd = v[9];
  });
  msg.p.forEach((u, i) => { pads[i].cd = u; });
  if (score[0] + score[1] > prevGoals) celebrate(lastScorer, ball.x, ball.y);
  if (phase === "countdown" && phaseT > 0 && Math.ceil(phaseT) !== prevCount) tone(440, 0.1, "square", 0.06);
  if (prevPhase === "countdown" && phase === "play") tone(880, 0.25, "square", 0.07);
  if (phase === "over" && prevPhase !== "over") endMatch();
}

// Guest: glide everything toward the latest positions from the host.
function smoothGuest(dt) {
  const k = 1 - Math.exp(-22 * dt);
  for (const c of cars) {
    c.tx += (c.tx - c.x) * 0; // keep targets as sent
    c.x += (c.tx - c.x) * k; c.y += (c.ty - c.y) * k; c.a = wrap(c.a + wrap(c.ta - c.a) * k);
  }
  if (ball.tx !== undefined) {
    ball.tx += ball.vx * dt; ball.ty += ball.vy * dt;     // keep the ball moving between updates
    ball.x += (ball.tx - ball.x) * k; ball.y += (ball.ty - ball.y) * k;
  }
}

// ---------- sound (generated, no audio files) ----------
let audio = null;
function tone(freq, dur, type, vol, slideTo) { // shared engine voice: click-free, warmer, filtered
  if (!audio || muted) return;
  if (audio.state === 'suspended') audio.resume();
  window.SFXEngine.tone(audio, null, freq, dur, type, vol, slideTo);
}

// ---------- drawing ----------
function rr(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function circle(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); }

function drawBackground() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#0d1526"); g.addColorStop(1, "#070b14");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
}

function drawPitch() {
  // outer glow and border
  ctx.save(); ctx.shadowColor = "rgba(79,214,255,0.35)"; ctx.shadowBlur = 18;
  ctx.fillStyle = M.field; rr(FL - 6, FT - 6, FR - FL + 12, FB - FT + 12, 12); ctx.fill(); ctx.restore();
  ctx.fillStyle = "#0a101c"; rr(FL - 6, FT - 6, FR - FL + 12, FB - FT + 12, 12); ctx.fill();
  ctx.fillStyle = M.field; rr(FL, FT, FR - FL, FB - FT, 8); ctx.fill();
  ctx.save(); rr(FL, FT, FR - FL, FB - FT, 8); ctx.clip();
  if (M.stripes) {
    ctx.fillStyle = M.field2;
    for (let y = FT, i = 0; y < FB; y += 40.5, i++) if (i % 2) ctx.fillRect(FL, y, FR - FL, 40.5);
  } else if (M.hoops) {
    ctx.strokeStyle = "rgba(0,0,0,0.14)"; ctx.lineWidth = 1;
    for (let x = FL + 28; x < FR; x += 28) { ctx.beginPath(); ctx.moveTo(x, FT); ctx.lineTo(x, FB); ctx.stroke(); }
  } else if (M.puck) {
    const g = ctx.createLinearGradient(FL, FT, FR, FB);
    g.addColorStop(0, "rgba(255,255,255,0.5)"); g.addColorStop(0.5, "rgba(255,255,255,0)"); g.addColorStop(1, "rgba(255,255,255,0.35)");
    ctx.fillStyle = g; ctx.fillRect(FL, FT, FR - FL, FB - FT);
  }
  StudioArt.surface(ctx,M.hoops?'oak':M.puck?'ice':'grass',FL,FT,FR-FL,FB-FT);
  if(ArcQuality.q){
   for(let x of [FL,FR])for(let y of [FT,FB])StudioArt.pool(ctx,x,y,280,255,'#daf8ff40');
   const time=performance.now()*.0008;
   for(let x of [FL,FR])for(let i=0;i<ArcQuality.q*4;i++){
     const y=FT+(i+.5)*(FB-FT)/(ArcQuality.q*4);
     ctx.save();ctx.translate(x,y);if(x===FR)ctx.rotate(Math.PI);ctx.rotate(.12*Math.sin(time+i));
     StudioArt.beam(ctx,0,0,135,'#c4e9ff11');ctx.fillStyle='#ecffffa0';ctx.fillRect(0,-4,2,8);ctx.restore();
   }
  }
  ctx.fillStyle = "rgba(255,143,46,0.07)"; ctx.fillRect(FL, FT, FR - FL, CY - FT);
  ctx.fillStyle = "rgba(61,155,255,0.07)"; ctx.fillRect(FL, CY, FR - FL, FB - CY);
  ctx.restore();

  if (!M.hoops) {
    for (const [y, color] of [[FT - GD, ORANGE], [FB, BLUE]]) {
      ctx.save(); ctx.shadowColor = color; ctx.shadowBlur = 16;
      ctx.fillStyle = color + "40"; ctx.fillRect(GL, y, GR - GL, GD);
      ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.strokeRect(GL, y, GR - GL, GD);
      ctx.restore();
      ctx.strokeStyle = color + "66"; ctx.lineWidth = 1;                // net
      for (let x = GL + 10; x < GR; x += 10) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + GD); ctx.stroke(); }
    }
  }
  ctx.strokeStyle = M.line; ctx.lineWidth = 2;
  rr(FL, FT, FR - FL, FB - FT, 8); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(FL, CY); ctx.lineTo(FR, CY); ctx.stroke();
  circle(CX, CY, 52); ctx.stroke();
  ctx.fillStyle = M.line; circle(CX, CY, 4); ctx.fill();
  if (M.hoops) {
    for (const t of [0, 1]) {
      const color = TEAM_COLOR[1 - t], y = HOOP_Y[t];
      circle(CX, y, 62); ctx.strokeStyle = M.line; ctx.lineWidth = 2; ctx.stroke();
      circle(CX, y, HOOP_R); ctx.fillStyle = color + "40"; ctx.fill();
      ctx.save(); ctx.clip(); ctx.strokeStyle = color + "80"; ctx.lineWidth = 1;
      for (let i = -HOOP_R; i <= HOOP_R; i += 8) {
        ctx.beginPath(); ctx.moveTo(CX + i, y - HOOP_R); ctx.lineTo(CX + i, y + HOOP_R); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(CX - HOOP_R, y + i); ctx.lineTo(CX + HOOP_R, y + i); ctx.stroke();
      }
      ctx.restore();
      ctx.save(); ctx.shadowColor = color; ctx.shadowBlur = 14;
      circle(CX, y, HOOP_R); ctx.strokeStyle = color; ctx.lineWidth = 4; ctx.stroke(); ctx.restore();
    }
  } else {
    ctx.strokeRect(CX - 115, FT, 230, 72); ctx.strokeRect(CX - 115, FB - 72, 230, 72);
    ctx.beginPath(); ctx.arc(CX, FT + 72, 30, 0, Math.PI); ctx.stroke();
    ctx.beginPath(); ctx.arc(CX, FB - 72, 30, Math.PI, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = M.field; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(GL + 2, FT); ctx.lineTo(GR - 2, FT); ctx.moveTo(GL + 2, FB); ctx.lineTo(GR - 2, FB); ctx.stroke();
  }
  const pulse = 0.75 + Math.sin(performance.now() / 260) * 0.2;
  for (const p of pads) {
    if (p.cd > 0) { ctx.globalAlpha = 0.2; ctx.fillStyle = "#ffcf2a"; circle(p.x, p.y, 7); ctx.fill(); ctx.globalAlpha = 1; continue; }
    ctx.save(); ctx.shadowColor = "#ffcf2a"; ctx.shadowBlur = 12 * pulse;
    ctx.fillStyle = "#ffd84a"; circle(p.x, p.y, 8); ctx.fill(); ctx.restore();
    ctx.strokeStyle = `rgba(255,216,74,${pulse})`; ctx.lineWidth = 2; circle(p.x, p.y, 13); ctx.stroke();
  }
}

function drawCar(c) {
  if(ArcQuality.q){
   StudioArt.pool(ctx,c.x+2,c.y+5,33,24,'#010318b8');
   ctx.save();ctx.translate(c.x,c.y);ctx.rotate(c.a);
   for(let y of [-7,7])StudioArt.beam(ctx,16,y,61,'#daf8ff5c');
   if(c.boosting){
    for(let j=0;j<ArcQuality.q*5;j++){
     const u=(performance.now()*.0027+j*.618)%1;
     ctx.fillStyle=j%2?'#fff9ab':'#ff8e36';ctx.globalAlpha=1-u;ctx.fillRect(-21-52*u,Math.sin(j*46)*(6+u*9),7-u*4,1.5)
    }
   }
   ctx.restore()
  }
  const mine = c === cars[myIdx];
  if (mine && (teamSize > 1 || net.connected)) {
    ctx.strokeStyle = "rgba(255,255,255,0.8)"; ctx.lineWidth = 2; ctx.setLineDash([6, 5]); circle(c.x, c.y, 26); ctx.stroke(); ctx.setLineDash([]);
  }
  if (c.magnetT > 0) { ctx.strokeStyle = "rgba(190,120,255,0.45)"; ctx.setLineDash([4, 6]); ctx.lineWidth = 2; circle(c.x, c.y, 60 + (c.magnetT * 40) % 30); ctx.stroke(); ctx.setLineDash([]); }
  ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.a);
  ctx.fillStyle = "rgba(0,0,0,0.4)"; rr(-17, -8, 38, 23, 8); ctx.fill();
  if (c.boosting) {
    ctx.save(); ctx.shadowColor = "#ffcf6a"; ctx.shadowBlur = 14;
    ctx.fillStyle = trailColor(c); ctx.beginPath(); ctx.moveTo(-18, -6); ctx.lineTo(-32 - Math.random() * 12, 0); ctx.lineTo(-18, 6); ctx.fill();
    ctx.restore();
  }
  if (c.spikesT > 0) {
    ctx.fillStyle = "#d8dde4";
    for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(18, i * 4 - 2); ctx.lineTo(25, i * 4); ctx.lineTo(18, i * 4 + 2); ctx.fill(); }
  }
  drawBody(c);
  if (c.frozenT > 0) { ctx.fillStyle = "rgba(200,240,255,0.7)"; rr(-20, -12.5, 40, 25, 8); ctx.fill(); }
  ctx.restore();
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v) => clamp(v + amt, 0, 255);
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

function drawBall() {
  if(ArcQuality.q>1)StudioArt.pool(ctx,ball.x,ball.y,48,48,"#d4fffd60");
  const r = ball.r;
  const glow = M.homing && ball.homeTeam !== null ? TEAM_COLOR[ball.homeTeam] : M.puck ? "#5b6b80" : "#9ff7e6";
  trail.forEach((p, i) => { ctx.globalAlpha = (i / trail.length) * 0.25; ctx.fillStyle = glow; circle(p.x, p.y, r * (0.5 + i / trail.length / 2)); ctx.fill(); });
  ctx.globalAlpha = 1;
  ctx.fillStyle = "rgba(0,0,0,0.35)"; circle(ball.x + 2, ball.y + 3, r); ctx.fill();
  if (M.homing && ball.homeTeam !== null) { ctx.fillStyle = TEAM_COLOR[ball.homeTeam] + "55"; circle(ball.x, ball.y, r + 7); ctx.fill(); }
  ctx.save(); ctx.translate(ball.x, ball.y); ctx.rotate(ball.spin);
  if (M.puck) {
    ctx.fillStyle = "#14171c"; circle(0, 0, r); ctx.fill();
    ctx.strokeStyle = "#4a5160"; ctx.lineWidth = 2; circle(0, 0, r - 3); ctx.stroke();
  } else if (M.hoops) {
    ctx.fillStyle = "#e8742a"; circle(0, 0, r); ctx.fill();
    ctx.strokeStyle = "#3a1d0c"; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(-r, 0); ctx.lineTo(r, 0); ctx.moveTo(0, -r); ctx.lineTo(0, r); ctx.stroke();
    circle(0, 0, r); ctx.stroke();
  } else {
    const g = ctx.createRadialGradient(-r * 0.35, -r * 0.35, 1, 0, 0, r);
    g.addColorStop(0, "#ffffff"); g.addColorStop(1, "#c9d3dc");
    ctx.fillStyle = g; circle(0, 0, r); ctx.fill();
    ctx.strokeStyle = "#18c7a8"; ctx.lineWidth = 1.6; ctx.beginPath();
    for (let i = 0; i < 3; i++) { const a = (i * Math.PI * 2) / 3; ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    ctx.stroke(); circle(0, 0, r); ctx.stroke();
  }
  ctx.restore();
}

function drawHud() {
  const me = cars[myIdx] || cars[0];
  // score bar
  ctx.fillStyle = "rgba(7,11,22,0.75)"; rr(CX - 10, 4, 240, 30, 15); ctx.fill();
  ctx.strokeStyle = "rgba(79,214,255,0.3)"; ctx.lineWidth = 1; ctx.stroke();
  ctx.textBaseline = "middle"; ctx.textAlign = "center"; ctx.font = "800 24px 'Trebuchet MS', sans-serif";
  ctx.fillStyle = BLUE; ctx.fillText(score[0], CX + 30, 20);
  ctx.fillStyle = ORANGE; ctx.fillText(score[1], CX + 190, 20);
  const t = Math.ceil(clock);
  ctx.fillStyle = "#eaf3ff"; ctx.font = "700 16px 'Trebuchet MS', sans-serif";
  ctx.fillText(overtime ? "OVERTIME" : `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`, CX + 110, 20);
  // boost meter
  ctx.fillStyle = "rgba(234,243,255,0.12)"; rr(FL, 12, 170, 16, 8); ctx.fill();
  const bg = ctx.createLinearGradient(FL, 0, FL + 170, 0); bg.addColorStop(0, "#ffb02a"); bg.addColorStop(1, "#ffe14a");
  ctx.fillStyle = bg; rr(FL, 12, Math.max(0.01, 170 * (me.boost / 100)), 16, 8); ctx.fill();
  ctx.font = "800 10px 'Trebuchet MS', sans-serif"; ctx.lineWidth = 3; ctx.strokeStyle = "rgba(7,11,22,0.85)";
  ctx.strokeText(`BOOST ${Math.round(me.boost)}`, FL + 85, 20.5); ctx.fillStyle = "#fff"; ctx.fillText(`BOOST ${Math.round(me.boost)}`, FL + 85, 20.5);
  if (net.connected) { ctx.fillStyle = "#6dffb0"; ctx.font = "700 10px 'Trebuchet MS', sans-serif"; ctx.fillText("● ONLINE", FL + 30, 42); }

  ctx.font = "12px 'Trebuchet MS', sans-serif"; ctx.fillStyle = "rgba(234,243,255,0.6)";
  if (M.powers) {
    ctx.font = "700 13px 'Trebuchet MS', sans-serif";
    if (me.power) { ctx.fillStyle = "#ffe14a"; ctx.fillText(`POWER: ${POWER_NAMES[me.power].toUpperCase()} — press ${keyName(controls.power)}`, CX, 588); }
    else ctx.fillText(`Next power-up in ${Math.max(0, Math.ceil(me.powerCd))}…`, CX, 588);
  } else ctx.fillText(hintText(), CX, 588, W - 20);

  let msg = "", sub = "", color = "#fff";
  if (paused) msg = "PAUSED";
  else if (phase === "countdown") { msg = String(Math.ceil(phaseT)); sub = M.name; }
  else if (phase === "goal") { msg = M.hoops ? "SCORE!" : "GOAL!"; color = TEAM_COLOR[lastScorer]; }
  if (msg) {
    const pop = phase === "goal" ? 1 + Math.max(0, phaseT - 1.5) * 1.2 : 1;
    ctx.save(); ctx.translate(CX, CY - 90); ctx.scale(pop, pop);
    ctx.font = "800 72px 'Trebuchet MS', sans-serif"; ctx.lineWidth = 8; ctx.strokeStyle = "rgba(7,11,22,0.8)";
    ctx.strokeText(msg, 0, 0); ctx.shadowColor = color; ctx.shadowBlur = 20; ctx.fillStyle = color; ctx.fillText(msg, 0, 0);
    ctx.restore();
    if (sub) {
      ctx.font = "800 20px 'Trebuchet MS', sans-serif"; ctx.lineWidth = 5; ctx.strokeStyle = "rgba(7,11,22,0.8)";
      ctx.strokeText(sub, CX, CY - 40); ctx.fillStyle = "#ffe14a"; ctx.fillText(sub, CX, CY - 40);
    }
  }
}

function draw() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawBackground();
  ctx.save();
  if (shakeT > 0) ctx.translate((Math.random() - 0.5) * 10 * shakeT, (Math.random() - 0.5) * 10 * shakeT);
  if (flip) { ctx.translate(CX, CY); ctx.rotate(Math.PI); ctx.translate(-CX, -CY); }
  drawPitch();
  for (const s of sparks) { ctx.globalAlpha = Math.max(0, Math.min(1, s.t / 0.35)); ctx.fillStyle = s.color; circle(s.x, s.y, s.s || 3); ctx.fill(); }
  ctx.globalAlpha = 1;
  const pointerMode = controls.mode === "pointer";
  const me = cars[myIdx];
  if (pointerMode && me && phase !== "menu" && phase !== "over" && (held("go") || held("boost"))) {
    const p = worldPointer();
    ctx.strokeStyle = TEAM_COLOR[me.team] + "66"; ctx.setLineDash([5, 6]); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(me.x, me.y); ctx.lineTo(p.x, p.y); ctx.stroke(); ctx.setLineDash([]);
  }
  drawBall(); cars.forEach(drawCar);
  for (const g of rings) {
    const k = 1 - g.t / g.life;
    ctx.globalAlpha = Math.max(0, g.t / g.life);
    ctx.strokeStyle = g.color; ctx.lineWidth = 3; circle(g.x, g.y, g.r + (g.max - g.r) * k); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.restore();
  // vignette
  const v = ctx.createRadialGradient(CX, CY, 180, CX, CY, 420);
  v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,0.35)");
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  if (pointerMode && phase !== "menu" && phase !== "over") {
    ctx.strokeStyle = "rgba(255,255,255,0.9)"; ctx.lineWidth = 2; circle(pointer.x, pointer.y, 7); ctx.stroke();
    ctx.fillStyle = "#fff"; circle(pointer.x, pointer.y, 1.8); ctx.fill();
  }
  drawHud();
}


// ---------- garage (looks only: every car handles the same) ----------
function poly(pts) { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); }
const BODIES = {
  comet: { name: "Comet", path: () => rr(-18, -10.5, 36, 21, 7),
    wheels: [[-13, -13.5], [6, -13.5], [-13, 9.5], [6, 9.5]], glass: [[1, -8], [10, -6.5], [10, 6.5], [1, 8]],
    lights: [[15, -8], [15, 4]], tail: [[-18, -8], [-18, 4.5]] },
  stinger: { name: "Stinger", path: () => poly([[23, 0], [10, -9.5], [-14, -11], [-19, -8], [-19, 8], [-14, 11], [10, 9.5]]),
    wheels: [[-14, -14], [4, -13], [-14, 10], [4, 9]], glass: [[-1, -6.5], [8, -4.5], [8, 4.5], [-1, 6.5]],
    lights: [[15, -5], [15, 1]], tail: [[-19, -7], [-19, 3.5]],
    under: () => { ctx.fillStyle = "#1a1f28"; rr(-23, -12.5, 4, 25, 1.5); ctx.fill(); } },
  brick: { name: "Brick", path: () => rr(-20, -12, 40, 24, 3.5),
    wheels: [[-16, -15, 11, 5], [7, -15, 11, 5], [-16, 10, 11, 5], [7, 10, 11, 5]], glass: [[5, -10], [12, -10], [12, 10], [5, 10]],
    lights: [[17, -10], [17, 6]], tail: [[-20, -10], [-20, 6.5]],
    extra: () => { ctx.strokeStyle = "rgba(0,0,0,0.45)"; ctx.lineWidth = 1.2; for (const y of [-6, -2, 2, 6]) { ctx.beginPath(); ctx.moveTo(-16, y); ctx.lineTo(1, y); ctx.stroke(); } } },
  pebble: { name: "Pebble", path: () => { ctx.beginPath(); ctx.ellipse(0, 0, 19, 12, 0, 0, Math.PI * 2); },
    wheels: [[-12, -13], [3, -13], [-12, 8.5], [3, 8.5]], glass: [[0, -8.5], [9, -6], [9, 6], [0, 8.5]],
    lights: [[13, -6], [13, 2]], tail: [[-18.5, -4], [-18.5, 0.5]] },
  wasp: { name: "Wasp", path: () => poly([[22, -2.5], [22, 2.5], [7, 4.5], [3, 9.5], [-13, 9.5], [-18, 6], [-18, -6], [-13, -9.5], [3, -9.5], [7, -4.5]]),
    wheels: [[-16, -15, 9, 5.5], [11, -14, 8, 5], [-16, 9.5, 9, 5.5], [11, 9, 8, 5]], glass: [[-6, -3.5], [2, -2.5], [2, 2.5], [-6, 3.5]],
    lights: [[19, -2]], tail: [[-18, -1.8]],
    under: () => { ctx.fillStyle = "#1a1f28"; rr(18, -12, 4, 24, 1.5); ctx.fill(); rr(-22, -11, 4, 22, 1.5); ctx.fill(); } },
  hauler: { name: "Hauler", path: () => rr(-20, -11, 40, 22, 5),
    wheels: [[-16, -14, 11, 5], [7, -14, 11, 5], [-16, 9, 11, 5], [7, 9, 11, 5]], glass: [[6, -8.5], [12, -7.5], [12, 7.5], [6, 8.5]],
    lights: [[17, -9], [17, 5]], tail: [[-20, -9], [-20, 5.5]],
    extra: () => { ctx.fillStyle = "rgba(0,0,0,0.38)"; rr(-18, -8.5, 17, 17, 2); ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.15)"; ctx.lineWidth = 1; for (const y of [-4, 0, 4]) { ctx.beginPath(); ctx.moveTo(-17, y); ctx.lineTo(-2, y); ctx.stroke(); } } },
};
const DECALS = { none: "None", stripes: "Stripes", chevron: "Chevron", number: "Number", checker: "Checker", bolt: "Bolt" };
const ACCENTS = ["#ffffff", "#14181f", "#ffd23a", "#ff5fa2", "#8dff4a", "#4fe3ff"];
const WHEELS = ["#11151c", "#e9eef3", "#d9a521", "#d8323c", "#2fd0e0"];
const TRAILS = { team: "Team", fire: "Fire", ice: "Ice", toxic: "Toxic", plasma: "Plasma", rainbow: "Rainbow" };
const TRAIL_COLORS = {
  fire: ["#ff5a1f", "#ffb02a", "#ffe14a"], ice: ["#bff4ff", "#6fd8ff", "#ffffff"],
  toxic: ["#9dff3a", "#4dff7a", "#e9ff6a"], plasma: ["#c46bff", "#ff6bd6", "#7a5cff"],
};
const DEFAULT_LOOK = { body: "comet", decal: "stripes", accent: "#ffffff", wheels: "#11151c", trail: "team" };
function cleanLook(l) {
  l = l || {};
  return {
    body: BODIES[l.body] ? l.body : "comet", decal: DECALS[l.decal] ? l.decal : "none",
    accent: ACCENTS.includes(l.accent) ? l.accent : "#ffffff", wheels: WHEELS.includes(l.wheels) ? l.wheels : "#11151c",
    trail: TRAILS[l.trail] ? l.trail : "team",
  };
}
let garage = { ...DEFAULT_LOOK };
try { garage = cleanLook({ ...DEFAULT_LOOK, ...JSON.parse(localStorage.getItem("npm-garage") || "{}") }); } catch { /* storage unavailable */ }
function saveGarage() { try { localStorage.setItem("npm-garage", JSON.stringify(garage)); } catch { /* ignore */ } }
function randomLook() {
  const one = (a) => a[Math.floor(Math.random() * a.length)];
  return { body: one(Object.keys(BODIES)), decal: one(Object.keys(DECALS)), accent: one(ACCENTS), wheels: one(WHEELS), trail: one(Object.keys(TRAILS)) };
}
function trailColor(c) {
  const t = (c.look || DEFAULT_LOOK).trail;
  if (t === "rainbow") return `hsl(${(performance.now() / 4 + Math.random() * 50) % 360},100%,62%)`;
  const list = TRAIL_COLORS[t];
  return list ? list[Math.floor(Math.random() * list.length)] : (Math.random() < 0.5 ? "#ffe9a8" : c.color);
}

function drawDecal(look) {
  ctx.fillStyle = look.accent; ctx.strokeStyle = look.accent;
  switch (look.decal) {
    case "stripes": ctx.fillRect(-30, -4, 60, 2.6); ctx.fillRect(-30, 1.4, 60, 2.6); break;
    case "chevron": ctx.lineWidth = 2.6; for (const x of [-13, -6]) { ctx.beginPath(); ctx.moveTo(x, -9); ctx.lineTo(x + 6, 0); ctx.lineTo(x, 9); ctx.stroke(); } break;
    case "number":
      circle(-8, 0, 5.8); ctx.fill();
      ctx.save(); ctx.translate(-8, 0); ctx.rotate(Math.PI / 2);
      ctx.fillStyle = look.accent === "#14181f" ? "#ffffff" : "#14181f"; ctx.font = "800 8px 'Trebuchet MS', sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("7", 0, 0.6); ctx.restore(); break;
    case "checker": for (let i = 0; i < 6; i++) for (let j = 0; j < 8; j++) if ((i + j) % 2) ctx.fillRect(-21 + i * 3, -12 + j * 3, 3, 3); break;
    case "bolt": poly([[-21, -7], [-6, -1.5], [-9, 2], [9, 8], [-3, 0.5], [0, -2.5]]); ctx.fill(); break;
  }
}

function drawBody(c) {
  const look = c.look || DEFAULT_LOOK, B = BODIES[look.body] || BODIES.comet;
  if (B.under) B.under();
  ctx.fillStyle = look.wheels;
  for (const [x, y, w, h] of B.wheels) { rr(x, y, w || 10, h || 4.5, 2); ctx.fill(); }
  const g = ctx.createLinearGradient(0, -12, 0, 12);
  g.addColorStop(0, shade(c.color, 45)); g.addColorStop(0.5, c.color); g.addColorStop(1, shade(c.color, -50));
  B.path(); ctx.fillStyle = g; ctx.fill();
  ctx.save(); B.path(); ctx.clip(); drawDecal(look); if (B.extra) B.extra(); ctx.restore();
  B.path(); ctx.strokeStyle = "rgba(0,0,0,0.45)"; ctx.lineWidth = 1; ctx.stroke();
  poly(B.glass); ctx.fillStyle = "#0c1826"; ctx.fill();
  const [[x0, y0], [x1, y1]] = B.glass;
  ctx.fillStyle = "rgba(160,220,255,0.35)"; poly([[x0 + 1.5, y0 + 1.5], [x1 - 1.5, y1 + 1.5], [x1 - 1.5, y1 + 4], [x0 + 1.5, y0 + 4]]); ctx.fill();
  ctx.fillStyle = "#fff6c8"; for (const [x, y] of B.lights) ctx.fillRect(x, y, 2.5, 4);
  ctx.fillStyle = "#ff4256"; for (const [x, y] of B.tail) ctx.fillRect(x, y, 1.8, 3.5);
}

const gcan = $("garageView"), gctx = gcan.getContext("2d");
gcan.width = 300 * dpr; gcan.height = 130 * dpr;
let gAngle = -0.6, gTeam = 0;
const gSparks = [];
gcan.addEventListener("click", () => { gTeam = 1 - gTeam; });

function drawGarage(dt) {
  gAngle += dt * 0.7;
  const car = { x: 0, y: 0, a: gAngle, color: TEAM_COLOR[gTeam], look: garage, boosting: true, spikesT: 0, frozenT: 0, magnetT: 0 };
  const cs = Math.cos(gAngle), sn = Math.sin(gAngle);
  for (let i = 0; i < 2; i++) gSparks.push({ x: -cs * 19, y: -sn * 19, vx: -cs * 45 + (Math.random() - 0.5) * 30, vy: -sn * 45 + (Math.random() - 0.5) * 30, t: 0.45, color: trailColor(car) });
  for (let i = gSparks.length - 1; i >= 0; i--) { const s = gSparks[i]; s.t -= dt; s.x += s.vx * dt; s.y += s.vy * dt; if (s.t <= 0) gSparks.splice(i, 1); }
  const saved = ctx; ctx = gctx;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const bg = ctx.createRadialGradient(150, 70, 10, 150, 70, 170);
  bg.addColorStop(0, "#1d3554"); bg.addColorStop(1, "#070b14");
  ctx.fillStyle = bg; ctx.fillRect(0, 0, 300, 130);
  ctx.fillStyle = "rgba(79,214,255,0.12)"; ctx.beginPath(); ctx.ellipse(150, 68, 92, 44, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "rgba(79,214,255,0.35)"; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.translate(150, 66); ctx.scale(2.4, 2.4);
  for (const s of gSparks) { ctx.globalAlpha = Math.max(0, s.t / 0.45); ctx.fillStyle = s.color; circle(s.x, s.y, 1.6); ctx.fill(); }
  ctx.globalAlpha = 1;
  drawCar(car);
  ctx = saved;
}

function renderGarage() {
  const chips = (id, entries, key, swatch) => {
    const box = $(id); box.innerHTML = "";
    for (const [value, label] of entries) {
      const b = document.createElement("button");
      if (swatch) { b.className = "swatch"; b.style.background = value; b.title = label; } else b.textContent = label;
      b.classList.toggle("on", garage[key] === value);
      b.addEventListener("click", () => { garage[key] = value; saveGarage(); renderGarage(); });
      box.append(b);
    }
  };
  chips("gBody", Object.entries(BODIES).map(([k, v]) => [k, v.name]), "body");
  chips("gDecal", Object.entries(DECALS), "decal");
  chips("gAccent", ACCENTS.map((c) => [c, c]), "accent", true);
  chips("gWheels", WHEELS.map((c) => [c, c]), "wheels", true);
  chips("gTrail", Object.entries(TRAILS), "trail");
  $("garageName").textContent = BODIES[garage.body].name.toUpperCase();
}

// ---------- menus ----------
function showMenu() {
  const guest = net.connected && net.role === "guest";
  const ov = $("overlay");
  ov.classList.toggle("guest", guest);
  $("guestWait").hidden = !guest;
  $("netBadge").hidden = !net.connected;
  $("netBadgeText").textContent = guest ? "Online with the host" : "Online with your friend — you pick the mode";
  $("levelRow").hidden = net.connected;
  $("controls").hidden = true; $("online").hidden = true; $("garage").hidden = true;
  ov.hidden = false;
  renderControls();
}

function openOnline() {
  $("overlay").hidden = true; $("online").hidden = false;
  $("onlinePopupNote").hidden = !inPopup;
  $("onlineMain").hidden = inPopup;
  if (!net.role) { $("hostBox").hidden = true; $("joinBox").hidden = true; netStatus(""); }
}

// ---------- input & loop ----------
function movePointer(e) {
  const r = canvas.getBoundingClientRect();
  pointer.x = ((e.clientX - r.left) / r.width) * W; pointer.y = ((e.clientY - r.top) / r.height) * H;
}
window.addEventListener("mousemove", movePointer);
function press(code) {
  keys.add(code);
  if (code === controls.mute) muted = !muted;
  if (code === controls.pause && phase !== "menu" && phase !== "over" && net.role !== "guest") paused = !paused;
  if (code === controls.power && phase === "play" && !paused && M.powers) {
    powerSeq++;
    if (net.role !== "guest") usePower(cars[myIdx]);
  }
}
window.addEventListener("keydown", (e) => {
  if (capturing) { e.preventDefault(); finishCapture(e.code); return; }
  if (e.target.tagName === "TEXTAREA") return;
  if (phase !== "menu" && phase !== "over" && Object.values(controls).includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  press(e.code);
});
window.addEventListener("keyup", (e) => keys.delete(e.code));
canvas.addEventListener("mousedown", (e) => press("Mouse" + e.button));
window.addEventListener("mouseup", (e) => keys.delete("Mouse" + e.button));
canvas.addEventListener("contextmenu", (e) => e.preventDefault());

let swallowClick = false;
window.addEventListener("mousedown", (e) => {
  if (!capturing) return;
  e.preventDefault(); e.stopPropagation();
  swallowClick = true;
  finishCapture("Mouse" + e.button);
}, true);
window.addEventListener("click", (e) => { if (swallowClick) { swallowClick = false; e.stopPropagation(); e.preventDefault(); } }, true);
window.addEventListener("contextmenu", (e) => { if (swallowClick) e.preventDefault(); }, true);
window.addEventListener("blur", () => keys.clear());

function pick(attr, onPick) {
  document.querySelectorAll(`[${attr}]`).forEach((btn) => btn.addEventListener("click", () => {
    document.querySelectorAll(`[${attr}]`).forEach((b) => b.classList.toggle("on", b === btn));
    onPick(btn.getAttribute(attr));
  }));
}
pick("data-level", (v) => { level = Number(v); });
pick("data-size", (v) => { teamSize = Number(v); });
pick("data-game", (v) => { modeKey = v; M = MODES[v]; $("modeDesc").textContent = M.desc; renderControls(); });
pick("data-mode", (v) => { controls.mode = v; capturing = null; saveControls(); renderControls(); });

$("play").addEventListener("click", (e) => {
  if (!audio) { try { audio = new AudioContext(); } catch { audio = null; } }
  movePointer(e);
  $("overlay").hidden = true;
  $("play").blur();
  myIdx = 0; flip = false;
  newMatch();
  if (net.connected) sendCtl({ k: "start", mode: modeKey, size: teamSize, me: cars.findIndex((c) => c.remote), looks: cars.map((c) => c.look) });
});
$("openControls").addEventListener("click", () => { $("overlay").hidden = true; $("controls").hidden = false; renderControls(); });
$("closeControls").addEventListener("click", () => { capturing = null; showMenu(); });
$("resetControls").addEventListener("click", () => { Object.assign(controls, DEFAULT_CONTROLS); capturing = null; saveControls(); renderControls(); });
$("openOnline").addEventListener("click", openOnline);
$("openGarage").addEventListener("click", () => { $("overlay").hidden = true; $("garage").hidden = false; renderGarage(); });
$("closeGarage").addEventListener("click", () => {
  if (cars[0] && !net.connected) cars[0].look = { ...garage };
  if (net.connected && net.role === "guest") sendCtl({ k: "look", look: garage });
  showMenu();
});
$("gRandom").addEventListener("click", () => { garage = randomLook(); saveGarage(); renderGarage(); });
$("closeOnline").addEventListener("click", () => { if (!net.connected) closeNet(); showMenu(); });
$("hostBtn").addEventListener("click", () => { hostGame().catch(() => netStatus("Couldn't start hosting in this browser.")); });
$("joinBtn").addEventListener("click", () => { closeNet(); $("joinBox").hidden = false; $("hostBox").hidden = true; $("joinCode").value = ""; $("joinReply").value = ""; netStatus(""); });
$("hostConnect").addEventListener("click", hostConnect);
$("joinMake").addEventListener("click", joinMake);
$("leaveNet").addEventListener("click", () => { closeNet(); myIdx = 0; flip = false; $("result").hidden = true; setupCars(); kickoff(); phase = "menu"; showMenu(); });
$("openTabOnline").addEventListener("click", () => {
  try { chrome.tabs.create({ url: new URL("game.html#online", location.href).href }); window.close(); } catch { location.hash = "online"; }
});
document.querySelectorAll("[data-copy]").forEach((btn) => btn.addEventListener("click", async () => {
  const box = $(btn.dataset.copy);
  if (!box.value) return;
  try { await navigator.clipboard.writeText(box.value); } catch { box.select(); document.execCommand("copy"); }
  const old = btn.textContent; btn.textContent = "Copied!"; setTimeout(() => { btn.textContent = old; }, 1200);
}));

const STEP = 1 / 120;
let last = performance.now(), acc = 0, inputT = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const playing = phase !== "menu" && phase !== "over";
  if (net.role === "guest" && net.connected) {
    if (playing) smoothGuest(dt);
    inputT += dt;
    if (inputT > 1 / 60) { inputT = 0; sendSt({ k: "i", ...localInput() }); }
  } else {
    acc += dt;
    while (acc >= STEP) { if (!paused && playing) step(STEP); acc -= STEP; }
    if (net.connected && phase !== "menu") {
      net.sendT += dt;
      if (net.sendT > 1 / 30) { net.sendT = 0; sendSt(snapshot()); }
    }
  }
  if (!paused) updateEffects(dt);
  draw();
  if (!$("garage").hidden) drawGarage(dt);
}

$("modeDesc").textContent = M.desc;
renderControls();
setupCars(); kickoff(); phase = "menu";
if (location.hash === "#online") openOnline();
requestAnimationFrame(frame);

// Small hooks so the game can be checked automatically.
window.__state = () => ({ phase, mode: modeKey, score: [...score], clock, role: net.role, connected: net.connected, myIdx,
  cars: cars.map((c) => ({ x: c.x, y: c.y, a: c.a, team: c.team, remote: c.remote, boost: c.boost, boosting: c.boosting, power: c.power })),
  ball: { x: ball.x, y: ball.y } });

ArcQuality.bind(null,()=>{document.body.dataset.visual=String(ArcQuality.q);},true);
