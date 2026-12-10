// Neon Bay Nights — an original top-down open-city driving game.
"use strict";

let inPopup = false;
try {
  if (chrome.extension.getViews({ type: "popup" }).includes(window)) { inPopup = true; document.documentElement.classList.add("popup"); }
} catch { /* not running as an extension */ }

const $ = (id) => document.getElementById(id);
const canvas = $("view"), ctx = canvas.getContext("2d");
const VW = 800, VH = 600, dpr = Math.min(window.devicePixelRatio || 1, 2);
canvas.width = VW * dpr; canvas.height = VH * dpr;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const pick = (arr, r = Math.random) => arr[Math.floor(r() * arr.length)];
function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- world layout ----------
// Roads run along x = i*B (i = 0..8) and y = j*B (j = 0..10). East of the city: beach, then ocean.
const B = 320, R = 84, SW = 14, COLS = 8, ROWS = 10;
const CITY_W = COLS * B, CITY_H = ROWS * B;
const BEACH_X = CITY_W + R / 2, SHORE_X = 2900, WALL_X = 2915;
const MIN_X = -R / 2, MIN_Y = -R / 2, MAX_Y = CITY_H + R / 2;
const ROOF = ["#5b4a6b", "#3f5a73", "#6b4a56", "#4a6b5e", "#6b5f4a", "#55566e", "#3e4a5c", "#704e6e", "#4f6470"];
const NEON = ["#ff4fd8", "#3ff7ff", "#ffd84f", "#9d6bff", "#4fff9d", "#ff8a4f"];

const blocks = [];
const beachPalms = [];
(function buildCity() {
  const r = rng(1985);
  for (let i = 0; i < COLS; i++) {
    blocks[i] = [];
    for (let j = 0; j < ROWS; j++) {
      const x0 = i * B + R / 2, y0 = j * B + R / 2, S = B - R;
      const lot = { x: x0 + SW, y: y0 + SW, w: S - 2 * SW, h: S - 2 * SW };
      let type = r() < 0.13 ? "park" : "city";
      if (i === 1 && j === 1) type = "police";
      if (i === 5 && j === 6) type = "spray";
      const b = { i, j, x0, y0, S, lot, type, buildings: [], palms: [] };
      const building = (x, y, w, h, color, trim, label) => {
        const ac = [];
        const n = 1 + Math.floor(r() * 3);
        for (let k = 0; k < n; k++) ac.push([x + 10 + r() * (w - 30), y + 10 + r() * (h - 30)]);
        b.buildings.push({ x, y, w, h, color, trim, label, ac });
      };
      if (type === "park") {
        for (let k = 0; k < 6; k++) b.palms.push([lot.x + 20 + r() * (lot.w - 40), lot.y + 20 + r() * (lot.h - 40), r() * 6]);
        if (r() < 0.5) b.pond = { x: lot.x + lot.w / 2, y: lot.y + lot.h / 2, rx: 40 + r() * 20, ry: 25 + r() * 15 };
      } else if (type === "police") {
        building(lot.x + lot.w * 0.4, lot.y + 10, lot.w * 0.6 - 10, lot.h - 20, "#2c3e66", "#3f8cff", "POLICE");
      } else if (type === "spray") {
        building(lot.x + lot.w * 0.5, lot.y + 10, lot.w * 0.5 - 10, lot.h - 20, "#5a3d6b", "#ff4fd8", "SPRAY SHACK");
        b.pad = { x: lot.x + 8, y: lot.y + lot.h / 2 - 42, w: lot.w * 0.5 - 20, h: 84 };
      } else {
        const g = 12, s = r();
        const rects = [];
        if (s < 0.3) rects.push([lot.x, lot.y, lot.w, lot.h]);
        else if (s < 0.65) {
          const k = 0.35 + r() * 0.3;
          if (r() < 0.5) rects.push([lot.x, lot.y, lot.w * k, lot.h], [lot.x + lot.w * k, lot.y, lot.w * (1 - k), lot.h]);
          else rects.push([lot.x, lot.y, lot.w, lot.h * k], [lot.x, lot.y + lot.h * k, lot.w, lot.h * (1 - k)]);
        } else {
          const kx = 0.4 + r() * 0.2, ky = 0.4 + r() * 0.2;
          rects.push([lot.x, lot.y, lot.w * kx, lot.h * ky], [lot.x + lot.w * kx, lot.y, lot.w * (1 - kx), lot.h * ky],
            [lot.x, lot.y + lot.h * ky, lot.w * kx, lot.h * (1 - ky)], [lot.x + lot.w * kx, lot.y + lot.h * ky, lot.w * (1 - kx), lot.h * (1 - ky)]);
        }
        for (const [x, y, w, h] of rects) building(x + g / 2, y + g / 2, w - g, h - g, pick(ROOF, r), r() < 0.45 ? pick(NEON, r) : null);
      }
      blocks[i][j] = b;
    }
  }
  for (let y = 80; y < CITY_H; y += 150 + r() * 90) beachPalms.push([BEACH_X + 40 + r() * 220, y, r() * 6]);
})();

function solidsNear(x, y) {
  const i = Math.floor(x / B), j = Math.floor(y / B), out = [];
  for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
    const b = blocks[i + di] && blocks[i + di][j + dj];
    if (b) for (const s of b.buildings) out.push(s);
  }
  return out;
}
const insideSolid = (x, y) => solidsNear(x, y).some((s) => x > s.x && x < s.x + s.w && y > s.y && y < s.y + s.h);
function clearLine(ax, ay, bx, by) {
  const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 30);
  for (let k = 1; k < n; k++) if (insideSolid(ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n)) return false;
  return true;
}

// Push a circle out of buildings and the world edges. Returns the impact speed.
function collide(o, r, e) {
  let hit = 0;
  for (const s of solidsNear(o.x, o.y)) {
    let px = clamp(o.x, s.x, s.x + s.w), py = clamp(o.y, s.y, s.y + s.h);
    let dx = o.x - px, dy = o.y - py, d = Math.hypot(dx, dy);
    if (d >= r) continue;
    if (d < 0.01) {
      const L = o.x - s.x, Rr = s.x + s.w - o.x, T = o.y - s.y, Bt = s.y + s.h - o.y, m = Math.min(L, Rr, T, Bt);
      if (m === L) { dx = -1; dy = 0; px = s.x; } else if (m === Rr) { dx = 1; dy = 0; px = s.x + s.w; }
      else if (m === T) { dx = 0; dy = -1; py = s.y; } else { dx = 0; dy = 1; py = s.y + s.h; }
    } else { dx /= d; dy /= d; }
    o.x = px + dx * r; o.y = py + dy * r;
    const vn = o.vx * dx + o.vy * dy;
    if (vn < 0) { o.vx -= (1 + e) * vn * dx; o.vy -= (1 + e) * vn * dy; hit = Math.max(hit, -vn); }
  }
  if (o.x < MIN_X + r) { o.x = MIN_X + r; hit = Math.max(hit, -o.vx); o.vx = Math.abs(o.vx) * e; }
  if (o.x > WALL_X - r) { o.x = WALL_X - r; hit = Math.max(hit, o.vx); o.vx = -Math.abs(o.vx) * e; if (Math.random() < 0.3) splash(o.x + r, o.y); }
  if (o.y < MIN_Y + r) { o.y = MIN_Y + r; hit = Math.max(hit, -o.vy); o.vy = Math.abs(o.vy) * e; }
  if (o.y > MAX_Y - r) { o.y = MAX_Y - r; hit = Math.max(hit, o.vy); o.vy = -Math.abs(o.vy) * e; }
  return hit;
}

// A spot on the sidewalk at the corner of intersection (i, j).
function corner(i, j, sx, sy) { return { x: i * B + sx * (R / 2 + 7), y: j * B + sy * (R / 2 + 7) }; }

// ---------- vehicles ----------
const KINDS = {
  sport: { name: "Vapor GT", len: 36, wid: 18, maxV: 440, acc: 340, turn: 2.9, colors: ["#ff3b8d", "#ffffff", "#22d3ee", "#f5d90a", "#a855f7"] },
  sedan: { name: "Cruiser", len: 38, wid: 19, maxV: 330, acc: 240, turn: 2.5, colors: ["#7b8a9c", "#c0392b", "#2e86de", "#e8e1d0", "#16a085", "#6c5ce7", "#d35400"] },
  van: { name: "Beach Van", len: 44, wid: 22, maxV: 260, acc: 180, turn: 2.0, colors: ["#f0e6d2", "#e17055", "#00b894", "#74b9ff"] },
  taxi: { name: "Cab", len: 38, wid: 19, maxV: 340, acc: 250, turn: 2.5, colors: ["#ffcc00"] },
  police: { name: "Patrol Car", len: 38, wid: 19, maxV: 400, acc: 330, turn: 2.8, colors: ["#f5f5f5"] },
};
const vehicles = [], peds = [], particles = [], skids = [];

function makeVehicle(kind, x, y, a, driver) {
  const K = KINDS[kind];
  const v = { kind, K, x, y, a, vx: 0, vy: 0, sp: 0, driver, color: pick(K.colors), hp: 100, wrecked: false, burnT: 0,
    node: null, stun: 0, stuck: 0, revT: 0, mode: driver === "cop" ? "traffic" : "traffic", r: (K.len + K.wid) / 4 + 1, crashCd: 0 };
  vehicles.push(v);
  return v;
}
const NODE_MAX_I = COLS, NODE_MAX_J = ROWS;
function dirsFrom(i, j) {
  return [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => i + dx >= 0 && i + dx <= NODE_MAX_I && j + dy >= 0 && j + dy <= NODE_MAX_J);
}
// Lane point where a car heading (dx, dy) meets intersection (i, j); traffic keeps right.
const lanePoint = (n) => ({ x: n.i * B + -n.dy * (R / 4), y: n.j * B + n.dx * (R / 4) });

function spawnTraffic(near, minD, maxD, driver = "ai") {
  for (let tries = 0; tries < 20; tries++) {
    const i = Math.floor(Math.random() * (NODE_MAX_I + 1)), j = Math.floor(Math.random() * (NODE_MAX_J + 1));
    const c = { x: i * B, y: j * B }, d = dist(c, near);
    if (d < minD || d > maxD) continue;
    const [dx, dy] = pick(dirsFrom(i, j));
    const start = lanePoint({ i, j, dx, dy });
    if (vehicles.some((v) => dist(v, start) < 60)) continue;
    const kind = driver === "cop" ? "police" : pick(["sedan", "sedan", "sedan", "taxi", "van", "sport"]);
    const v = makeVehicle(kind, start.x + dx * 30, start.y + dy * 30, Math.atan2(dy, dx), driver);
    v.node = { i: i + dx, j: j + dy, dx, dy };
    v.sp = 80;
    return v;
  }
  return null;
}

function spawnParked() {
  const r = rng(77);
  for (let k = 0; k < 34; k++) {
    const vertical = r() < 0.5;
    const i = Math.floor(r() * (COLS + 1)), j = Math.floor(r() * ROWS);
    const side = r() < 0.5 ? -1 : 1;
    let x, y, a;
    if (vertical) { x = i * B + side * (R / 2 - 11); y = j * B + R / 2 + 40 + r() * (B - R - 80); a = side > 0 ? Math.PI / 2 : -Math.PI / 2; }
    else { const ii = Math.min(i, COLS - 1); x = ii * B + R / 2 + 40 + r() * (B - R - 80); y = j * B + side * (R / 2 - 11); a = side > 0 ? 0 : Math.PI; }
    if (x < 0 || y < 0) continue;
    const v = makeVehicle(pick(["sedan", "sedan", "sport", "van", "taxi"], r), x, y, a, null);
    v.parked = true;
  }
}

// ---------- player & game state ----------
const SPAWN = { x: CITY_W + R / 2 + 30, y: 5 * B + 20 };
const STATION = corner(1, 2, 1, -1);
const player = { x: SPAWN.x, y: SPAWN.y, a: Math.PI, vx: 0, vy: 0, car: null, downT: 0, walk: 0 };
let money = 0, wanted = 0, wantedCool = 0, bustT = 0, tapes = [], bestRace = 0;
let mission = null, sprayCd = 0, dayT = 70, paused = false, started = false, crimeCd = 0, shake = 0;
const cam = { x: player.x, y: player.y, z: 1 };
const message = { text: "", sub: "", color: "#fff", t: 0 };
let toast = { text: "", t: 0 };
try {
  const s = JSON.parse(localStorage.getItem("nbn-save") || "{}");
  money = s.money || 0; tapes = s.tapes || []; bestRace = s.best || 0;
} catch { /* storage unavailable */ }
function save() { try { localStorage.setItem("nbn-save", JSON.stringify({ money, tapes, best: bestRace })); } catch { /* ignore */ } }
function say(text, sub = "", color = "#ffe14a", t = 2.6) { Object.assign(message, { text, sub, color, t }); }
function note(text) { toast = { text, t: 2.2 }; }
const playerPos = () => (player.car ? player.car : player);
const playerSpeed = () => (player.car ? Math.hypot(player.car.vx, player.car.vy) : Math.hypot(player.vx, player.vy));

const JOBS = [
  { type: "delivery", name: "Pizza Run", ...corner(3, 4, 1, 1) },
  { type: "delivery", name: "Courier Job", ...corner(6, 2, -1, 1) },
  { type: "delivery", name: "Ice Cream Drop", ...corner(2, 8, 1, -1) },
  { type: "race", name: "Street Race", ...corner(4, 7, -1, -1) },
  { type: "race", name: "Coast Sprint", ...corner(8, 3, -1, 1) },
];
const TAPES = (() => {
  const r = rng(4242), out = [];
  while (out.length < 12) {
    const p = corner(Math.floor(r() * 9), Math.floor(r() * 11), r() < 0.5 ? -1 : 1, r() < 0.5 ? -1 : 1);
    if (p.x > 0 && p.y > 0 && p.x < CITY_W && p.y < CITY_H && !out.some((q) => dist(p, q) < 300)) out.push({ ...p, id: out.length });
  }
  return out;
})();
const SPRAY = blocks[5][6].pad;

function crime(n) {
  if (crimeCd > 0 && n < 2) return;
  crimeCd = 1.2;
  const before = Math.floor(wanted);
  wanted = Math.min(5, wanted + n);
  wantedCool = 0;
  for (const v of vehicles) if (v.driver === "cop" && dist(v, playerPos()) < 900) v.mode = "chase";
  if (Math.floor(wanted) > before) tone(880, 0.15, "square", 0.06);
}

// ---------- input ----------
const keys = new Set();
const key = (...codes) => codes.some((c) => keys.has(c));
window.addEventListener("keydown", (e) => {
  if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (!started) return;
  if (e.code === "KeyP" || e.code === "Escape") { paused = !paused; $("pause").hidden = !paused; }
  if (paused) return;
  if (e.code === "KeyE" || e.code === "KeyF" || e.code === "Enter") useVehicle();
  if (e.code === "KeyR") { station = (station + 1) % STATIONS.length; note(`📻 ${STATIONS[station].name}`); music.next = 0; }
  if (e.code === "KeyH" && player.car) horn();
  if (e.code === "KeyM") muted = !muted, setVolumes();
});
window.addEventListener("keyup", (e) => keys.delete(e.code));
window.addEventListener("blur", () => keys.clear());

function useVehicle() {
  if (player.downT > 0) return;
  if (player.car) {
    const v = player.car, cs = Math.cos(v.a), sn = Math.sin(v.a);
    for (const side of [-1, 1]) {
      const x = v.x + sn * side * 24, y = v.y - cs * side * 24;
      if (!insideSolid(x, y) && x < WALL_X - 10) { player.x = x; player.y = y; break; }
    }
    player.vx = player.vy = 0; v.driver = null; player.car = null;
    return;
  }
  let best = null, bd = 46;
  for (const v of vehicles) { const d = dist(v, player); if (!v.wrecked && d < bd) { bd = d; best = v; } }
  if (!best) return;
  if (best.driver === "ai" || best.driver === "cop") {
    const cs = Math.cos(best.a), sn = Math.sin(best.a);
    const p = spawnPed(best.x + sn * 22, best.y - cs * 22, best.driver === "cop");
    p.state = "flee"; p.t = 3; p.fx = sn; p.fy = -cs;
    if (best.driver === "cop") crime(2);
    else if (vehicles.some((v) => v.driver === "cop" && dist(v, best) < 450)) crime(1);
  }
  best.driver = "player"; best.mode = "player"; best.parked = false; best.stun = 0;
  player.car = best;
  note(best.K.name);
}

// ---------- AI ----------
function blockedAhead(v) {
  const cs = Math.cos(v.a), sn = Math.sin(v.a);
  const check = (o) => {
    const dx = o.x - v.x, dy = o.y - v.y, ahead = dx * cs + dy * sn, side = Math.abs(-dx * sn + dy * cs);
    return ahead > 0 && ahead < 62 && side < 17;
  };
  for (const o of vehicles) if (o !== v && Math.abs(o.x - v.x) < 70 && Math.abs(o.y - v.y) < 70 && check(o)) return true;
  if (!player.car && check(player)) return true;
  return false;
}

function aiSteer(v, tx, ty, goal, dt) {
  if (v.revT > 0) {                         // backing out of a jam
    v.revT -= dt; v.sp = -130; v.a = wrap(v.a + 2.2 * dt);
  } else {
    const diff = wrap(Math.atan2(ty - v.y, tx - v.x) - v.a);
    v.a = wrap(v.a + clamp(diff, -v.K.turn * 1.3 * dt, v.K.turn * 1.3 * dt));
    if (v.stun > 0) { v.stun -= dt; goal = 0; }
    if (Math.abs(diff) > 0.6) goal *= 0.45;
    v.sp += clamp(goal - v.sp, -420 * dt, v.K.acc * dt);
    const moving = Math.hypot(v.vx, v.vy);
    if (goal > 60 && moving < 22) { v.stuck += dt; if (v.stuck > 1.1) { v.stuck = 0; v.revT = 0.7; } } else v.stuck = 0;
  }
  const k = 1 - Math.exp(-6 * dt);
  v.vx += (Math.cos(v.a) * v.sp - v.vx) * k; v.vy += (Math.sin(v.a) * v.sp - v.vy) * k;
}

function trafficDrive(v, dt) {
  if (!v.node) {                             // rejoin the road grid at the nearest intersection
    const i = clamp(Math.round(v.x / B), 0, NODE_MAX_I), j = clamp(Math.round(v.y / B), 0, NODE_MAX_J);
    const [dx, dy] = pick(dirsFrom(i, j));
    v.node = { i, j, dx, dy };
  }
  const t = lanePoint(v.node);
  if (Math.hypot(t.x - v.x, t.y - v.y) < 28) {
    const n = v.node, opts = dirsFrom(n.i, n.j).filter(([dx, dy]) => !(dx === -n.dx && dy === -n.dy));
    const [dx, dy] = opts.length ? pick(opts) : [-n.dx, -n.dy];
    v.node = { i: n.i + dx, j: n.j + dy, dx, dy };
  }
  const goal = blockedAhead(v) ? 0 : v.kind === "sport" || v.kind === "taxi" ? 170 : 145;
  const tt = lanePoint(v.node);
  aiSteer(v, tt.x, tt.y, goal, dt);
}

function copDrive(v, dt) {
  const P = playerPos(), d = dist(v, P);
  let tx, ty;
  if (d < 260 || clearLine(v.x, v.y, P.x, P.y)) {
    const lead = Math.min(0.5, d / 600);
    tx = P.x + (P.vx || 0) * lead; ty = P.y + (P.vy || 0) * lead;
  } else {
    const ci = clamp(Math.round(v.x / B), 0, NODE_MAX_I), cj = clamp(Math.round(v.y / B), 0, NODE_MAX_J);
    const pi = clamp(Math.round(P.x / B), 0, NODE_MAX_I), pj = clamp(Math.round(P.y / B), 0, NODE_MAX_J);
    if (Math.hypot(v.x - ci * B, v.y - cj * B) > 50) { tx = ci * B; ty = cj * B; }
    else if (Math.abs(pi - ci) >= Math.abs(pj - cj) && pi !== ci) { tx = (ci + Math.sign(pi - ci)) * B; ty = cj * B; }
    else { tx = ci * B; ty = (cj + Math.sign(pj - cj)) * B; }
  }
  aiSteer(v, tx, ty, v.K.maxV * (0.72 + 0.05 * wanted), dt);
}

function drivePlayer(v, dt) {
  const K = v.K, up = key("KeyW", "ArrowUp"), dn = key("KeyS", "ArrowDown"), lf = key("KeyA", "ArrowLeft"), rt = key("KeyD", "ArrowRight"), hb = key("Space");
  const cs = Math.cos(v.a), sn = Math.sin(v.a);
  let f = v.vx * cs + v.vy * sn, l = -v.vx * sn + v.vy * cs;
  const sand = v.x > BEACH_X;
  const maxV = K.maxV * (sand ? 0.55 : 1) * (v.hp < 25 ? 0.7 : 1);
  if (up) f += (f < 0 ? K.acc * 2 : K.acc) * dt;
  else if (dn) f -= (f > 20 ? K.acc * 2.2 : K.acc * 0.7) * dt;
  else f *= Math.exp(-(sand ? 2 : 0.7) * dt);
  if (f > maxV) f = maxV + (f - maxV) * Math.exp(-3 * dt);
  if (f < -150) f = -150;
  const steer = (rt ? 1 : 0) - (lf ? 1 : 0);
  v.a = wrap(v.a + steer * K.turn * dt * clamp(f / 110, -1, 1) * (hb ? 1.3 : 1));
  l *= Math.exp(-(hb ? 1.4 : 9) * dt);
  if (hb) f *= Math.exp(-0.9 * dt);
  const c2 = Math.cos(v.a), s2 = Math.sin(v.a);
  v.vx = c2 * f - s2 * l; v.vy = s2 * f + c2 * l; v.sp = f;
  if ((Math.abs(l) > 70 || (dn && f > 120)) && skids.length < 400) {
    for (const side of [-1, 1]) skids.push({ x: v.x - c2 * 12 + s2 * side * 8, y: v.y - s2 * 12 - c2 * side * 8, t: 6 });
  }
}

// ---------- pedestrians ----------
const SHIRTS = ["#ff6b6b", "#feca57", "#48dbfb", "#ff9ff3", "#1dd1a1", "#f368e0", "#54a0ff", "#ffffff", "#ff9f43"];
const SKIN = ["#f1c27d", "#e0ac69", "#c68642", "#8d5524", "#ffdbac"];
function perimeterPoint(b, s) {
  const x0 = b.x0 + 7, y0 = b.y0 + 7, L = b.S - 14;
  s = ((s % (4 * L)) + 4 * L) % (4 * L);
  if (s < L) return [x0 + s, y0, 0];
  if (s < 2 * L) return [x0 + L, y0 + s - L, Math.PI / 2];
  if (s < 3 * L) return [x0 + L - (s - 2 * L), y0 + L, Math.PI];
  return [x0, y0 + L - (s - 3 * L), -Math.PI / 2];
}
function projectToPerimeter(p) {
  const i = clamp(Math.floor(p.x / B), 0, COLS - 1), j = clamp(Math.floor(p.y / B), 0, ROWS - 1), b = blocks[i][j];
  const x0 = b.x0 + 7, y0 = b.y0 + 7, L = b.S - 14;
  const cx = clamp(p.x, x0, x0 + L), cy = clamp(p.y, y0, y0 + L);
  const dTop = Math.abs(cy - y0), dRight = Math.abs(cx - (x0 + L)), dBot = Math.abs(cy - (y0 + L)), dLeft = Math.abs(cx - x0);
  const m = Math.min(dTop, dRight, dBot, dLeft);
  p.block = b;
  p.s = m === dTop ? cx - x0 : m === dRight ? L + (cy - y0) : m === dBot ? 2 * L + (x0 + L - cx) : 3 * L + (y0 + L - cy);
}
function spawnPed(x, y, cop = false) {
  const p = { x, y, a: 0, vx: 0, vy: 0, state: "walk", t: 0, dir: Math.random() < 0.5 ? 1 : -1, speed: 28 + Math.random() * 18,
    shirt: cop ? "#2c4f9e" : pick(SHIRTS), skin: pick(SKIN), hair: pick(["#2d1b0e", "#6b3e1f", "#e8c26b", "#111", "#b5651d"]), walk: Math.random() * 6, cop };
  projectToPerimeter(p);
  peds.push(p);
  return p;
}
function managePeds() {
  const P = playerPos();
  for (let k = peds.length - 1; k >= 0; k--) if (dist(peds[k], P) > 1300) peds.splice(k, 1);
  let guard = 0;
  while (peds.length < 34 && guard++ < 10) {
    const i = clamp(Math.floor(P.x / B) + Math.floor(Math.random() * 7) - 3, 0, COLS - 1);
    const j = clamp(Math.floor(P.y / B) + Math.floor(Math.random() * 7) - 3, 0, ROWS - 1);
    const b = blocks[i][j], s = Math.random() * 4 * (b.S - 14), [x, y] = perimeterPoint(b, s);
    if (Math.hypot(x - P.x, y - P.y) < 480) continue;
    const p = spawnPed(x, y); p.block = b; p.s = s;
  }
}
function updatePeds(dt) {
  const pv = player.car, threat = pv && Math.hypot(pv.vx, pv.vy) > 110 ? pv : null;
  for (const p of peds) {
    p.walk += dt * (p.state === "flee" ? 14 : 8);
    if (p.state === "walk") {
      p.s += p.dir * p.speed * dt;
      const [x, y, a] = perimeterPoint(p.block, p.s);
      p.x = x; p.y = y; p.a = p.dir > 0 ? a : a + Math.PI;
      if (threat && dist(p, threat) < 95) { p.state = "flee"; p.t = 2.2; const d = dist(p, threat) || 1; p.fx = (p.x - threat.x) / d; p.fy = (p.y - threat.y) / d; }
    } else if (p.state === "flee") {
      p.vx = p.fx * 100; p.vy = p.fy * 100; p.a = Math.atan2(p.fy, p.fx);
      p.x += p.vx * dt; p.y += p.vy * dt; collide(p, 6, 0);
      p.t -= dt; if (p.t <= 0) { p.state = "walk"; projectToPerimeter(p); }
    } else if (p.state === "down") {
      p.x += p.vx * dt; p.y += p.vy * dt; const k = Math.exp(-4 * dt); p.vx *= k; p.vy *= k; collide(p, 6, 0.3);
      p.t -= dt; if (p.t <= 0) { p.state = "flee"; p.t = 2; p.fx = Math.cos(p.a); p.fy = Math.sin(p.a); }
    }
    if (p.state !== "down") {
      for (const v of vehicles) {
        const sp = Math.hypot(v.vx, v.vy);
        if (sp > 70 && Math.abs(v.x - p.x) < 30 && Math.abs(v.y - p.y) < 30 && dist(v, p) < v.r + 6) {
          p.state = "down"; p.t = 3; p.vx = v.vx * 0.6; p.vy = v.vy * 0.6; p.a = Math.atan2(v.vy, v.vx);
          tone(160, 0.12, "triangle", 0.12, 80);
          if (v === player.car) crime(p.cop ? 2 : 1);
          break;
        }
      }
    }
  }
}

// ---------- traffic & police management ----------
let copSpawnT = 0;
function manageVehicles(dt) {
  const P = playerPos();
  for (let k = vehicles.length - 1; k >= 0; k--) {
    const v = vehicles[k];
    if (v === player.car || v.parked) continue;
    const far = dist(v, P);
    if ((v.driver === "ai" || v.wrecked || v.driver === null) && far > 1500) vehicles.splice(k, 1);
    else if (v.driver === "cop" && v.mode !== "chase" && far > 1500) vehicles.splice(k, 1);
  }
  const traffic = vehicles.filter((v) => v.driver === "ai").length;
  if (traffic < 16) { const v = spawnTraffic(P, 550, 1100); if (v && Math.random() < 0.08) { v.driver = "cop"; v.kind = "police"; v.K = KINDS.police; v.color = "#f5f5f5"; } }
  const chasers = vehicles.filter((v) => v.driver === "cop" && v.mode === "chase").length;
  const want = wanted > 0 ? Math.min(6, Math.ceil(wanted) + 1) : 0;
  copSpawnT -= dt;
  if (chasers < want && copSpawnT <= 0) {
    const v = spawnTraffic(P, 600, 950, "cop");
    if (v) { v.mode = "chase"; copSpawnT = 1.6; }
  }
}

function updateWanted(dt) {
  crimeCd = Math.max(0, crimeCd - dt);
  const P = playerPos();
  if (wanted > 0) {
    const seen = vehicles.some((v) => v.driver === "cop" && v.mode === "chase" && dist(v, P) < 480);
    if (seen) wantedCool = 0;
    else {
      wantedCool += dt;
      if (wantedCool > 9) {
        wanted = Math.max(0, Math.ceil(wanted) - 1); wantedCool = 0;
        if (wanted === 0) { for (const v of vehicles) if (v.driver === "cop") { v.mode = "traffic"; v.node = null; } note("You lost the cops"); }
      }
    }
    // busted: a cop right next to you while you're nearly stopped
    const close = vehicles.some((v) => v.driver === "cop" && v.mode === "chase" && dist(v, P) < (player.car ? 48 : 40));
    if (close && playerSpeed() < 55) bustT += dt; else bustT = Math.max(0, bustT - dt);
    if (bustT > 1.6) busted();
  } else bustT = 0;
}

function busted() {
  bustT = 0; wanted = 0; mission = null;
  const fine = Math.min(money, 100); money -= fine; save();
  say("BUSTED", fine ? `-$${fine} fine` : "Let off with a warning", "#ff5f5f", 3);
  for (let k = vehicles.length - 1; k >= 0; k--) if (vehicles[k].driver === "cop") vehicles.splice(k, 1);
  if (player.car) { player.car.driver = null; player.car = null; }
  Object.assign(player, { x: STATION.x, y: STATION.y, vx: 0, vy: 0, downT: 0 });
  cam.x = player.x; cam.y = player.y;
}

// ---------- missions ----------
function updateMissions(dt) {
  const P = playerPos(), car = player.car;
  sprayCd = Math.max(0, sprayCd - dt);
  if (!mission && car) {
    for (const j of JOBS) {
      if (dist(P, j) < 42 && Math.hypot(car.vx, car.vy) < 170) {
        if (j.type === "delivery") {
          let dest;
          for (let tries = 0; tries < 40; tries++) {
            dest = corner(1 + Math.floor(Math.random() * 7), 1 + Math.floor(Math.random() * 9), Math.random() < 0.5 ? -1 : 1, Math.random() < 0.5 ? -1 : 1);
            if (dist(dest, j) > 900) break;
          }
          mission = { type: "delivery", name: j.name, dest, t: dist(dest, j) / 165 + 12, from: j };
          say(j.name.toUpperCase(), "Get the package to the marker before time runs out", "#4fff9d");
        } else {
          const cps = [];
          let i = clamp(Math.round(P.x / B), 0, NODE_MAX_I), jj = clamp(Math.round(P.y / B), 0, NODE_MAX_J), pdx = 0, pdy = 0, total = 0, prev = { x: P.x, y: P.y };
          for (let n = 0; n < 9; n++) {
            const opts = dirsFrom(i, jj).filter(([dx, dy]) => !(dx === -pdx && dy === -pdy));
            const [dx, dy] = pick(opts);
            const steps = 1 + Math.floor(Math.random() * 2);
            for (let s = 0; s < steps && i + dx >= 0 && i + dx <= NODE_MAX_I && jj + dy >= 0 && jj + dy <= NODE_MAX_J; s++) { i += dx; jj += dy; }
            pdx = dx; pdy = dy;
            const cp = { x: i * B, y: jj * B }; total += dist(prev, cp); prev = cp; cps.push(cp);
          }
          mission = { type: "race", name: j.name, cps, idx: 0, t: total / 250 + 10, start: performance.now(), from: j };
          say(j.name.toUpperCase(), "Hit every checkpoint before the clock runs out", "#3ff7ff");
        }
        tone(660, 0.15, "triangle", 0.1); setTimeout(() => tone(990, 0.2, "triangle", 0.1), 130);
        break;
      }
    }
  }
  if (mission) {
    mission.t -= dt;
    if (mission.type === "delivery" && car && dist(P, mission.dest) < 50) {
      const pay = 120 + Math.floor(mission.t) * 6;
      money += pay; save(); say("DELIVERED", `+$${pay}`, "#4fff9d"); cash(); mission = null;
    } else if (mission.type === "race" && dist(P, mission.cps[mission.idx]) < 60) {
      mission.idx++; tone(1200, 0.08, "square", 0.07);
      if (mission.idx >= mission.cps.length) {
        const time = (performance.now() - mission.start) / 1000;
        const pay = 400 + Math.floor(mission.t) * 12;
        const record = !bestRace || time < bestRace;
        if (record) bestRace = time;
        money += pay; save(); say(record ? "NEW RECORD!" : "RACE WON", `${time.toFixed(1)}s  ·  +$${pay}`, "#3ff7ff"); cash(); mission = null;
      }
    }
    if (mission && mission.t <= 0) { say("MISSION FAILED", "Out of time", "#ff5f5f"); mission = null; }
  }
  for (const t of TAPES) {
    if (!tapes.includes(t.id) && dist(P, t) < 30) {
      tapes.push(t.id); money += 50; save(); cash();
      say("CASSETTE FOUND", `${tapes.length} of ${TAPES.length}  ·  +$50`, "#ff4fd8");
    }
  }
  if (car && sprayCd <= 0 && car.x > SPRAY.x && car.x < SPRAY.x + SPRAY.w && car.y > SPRAY.y && car.y < SPRAY.y + SPRAY.h) {
    sprayCd = 4;
    if (wanted > 0 || car.hp < 100) {
      const cost = wanted > 0 ? 250 : 60;
      if (money >= cost) {
        money -= cost; save();
        car.hp = 100; car.color = pick(car.K.colors.length > 1 ? car.K.colors : ["#ff3b8d", "#22d3ee", "#a855f7"]);
        if (wanted > 0) { wanted = 0; for (const v of vehicles) if (v.driver === "cop") { v.mode = "traffic"; v.node = null; } }
        say("FRESH PAINT", `Fixed up${cost === 250 ? " and the heat is off" : ""}  ·  -$${cost}`, "#ff4fd8");
      } else note(`Spray Shack: you need $${cost}`);
    }
  }
}

// ---------- particles ----------
function splash(x, y) { for (let k = 0; k < 4; k++) particles.push({ x, y, vx: (Math.random() - 0.3) * 80, vy: (Math.random() - 0.5) * 80, t: 0.6, life: 0.6, s: 3, color: "#bdf4ff" }); }
function smoke(x, y, dark) { particles.push({ x, y, vx: (Math.random() - 0.5) * 20, vy: (Math.random() - 0.5) * 20 - 10, t: 1.2, life: 1.2, s: 5 + Math.random() * 4, color: dark ? "#222" : "#999", grow: true }); }
function fire(x, y) { particles.push({ x: x + (Math.random() - 0.5) * 14, y: y + (Math.random() - 0.5) * 10, vx: 0, vy: -20, t: 0.5, life: 0.5, s: 4, color: pick(["#ff5a1f", "#ffb02a", "#ffe14a"]) }); }

// ---------- main update ----------
function update(dt) {
  dayT += dt;
  shake = Math.max(0, shake - dt);
  if (message.t > 0) message.t -= dt;
  if (toast.t > 0) toast.t -= dt;

  // player on foot
  if (!player.car) {
    if (player.downT > 0) { player.downT -= dt; player.vx *= Math.exp(-5 * dt); player.vy *= Math.exp(-5 * dt); }
    else {
      const mx = (key("KeyD", "ArrowRight") ? 1 : 0) - (key("KeyA", "ArrowLeft") ? 1 : 0);
      const my = (key("KeyS", "ArrowDown") ? 1 : 0) - (key("KeyW", "ArrowUp") ? 1 : 0);
      const sp = key("ShiftLeft", "ShiftRight") ? 210 : 130, m = Math.hypot(mx, my);
      if (m) { player.vx = (mx / m) * sp; player.vy = (my / m) * sp; player.a = Math.atan2(my, mx); player.walk += dt * (sp / 15); }
      else { player.vx = 0; player.vy = 0; }
    }
    player.x += player.vx * dt; player.y += player.vy * dt;
    collide(player, 7, 0);
  }

  for (const v of vehicles) {
    if (v.wrecked) {
      v.vx *= Math.exp(-2 * dt); v.vy *= Math.exp(-2 * dt);
      if (v.burnT > 0) { v.burnT -= dt; if (Math.random() < 0.6) fire(v.x, v.y); if (Math.random() < 0.3) smoke(v.x, v.y, true); }
    } else if (v === player.car) drivePlayer(v, dt);
    else if (v.driver === "cop" && v.mode === "chase") copDrive(v, dt);
    else if (v.driver === "ai" || v.driver === "cop") trafficDrive(v, dt);
    else { v.vx *= Math.exp(-2.5 * dt); v.vy *= Math.exp(-2.5 * dt); }
    v.x += v.vx * dt; v.y += v.vy * dt;
    const hit = collide(v, v.r, 0.25);
    v.crashCd = Math.max(0, v.crashCd - dt);
    if (hit > 140 && !v.wrecked) damage(v, (hit - 140) * 0.12, hit);
    if (v.hp < 35 && !v.wrecked && Math.random() < 0.25) smoke(v.x, v.y, v.hp < 15);
  }
  // vehicle-vehicle bumps
  for (let a = 0; a < vehicles.length; a++) {
    const p = vehicles[a];
    for (let b = a + 1; b < vehicles.length; b++) {
      const q = vehicles[b];
      const dx = q.x - p.x, dy = q.y - p.y, min = p.r + q.r;
      if (Math.abs(dx) > min || Math.abs(dy) > min) continue;
      const d = Math.hypot(dx, dy);
      if (d >= min || d < 0.01) continue;
      const nx = dx / d, ny = dy / d, push = (min - d) / 2;
      p.x -= nx * push; p.y -= ny * push; q.x += nx * push; q.y += ny * push;
      const vn = (q.vx - p.vx) * nx + (q.vy - p.vy) * ny;
      if (vn < 0) {
        const j = -(1 + 0.3) * vn / 2;
        p.vx -= nx * j; p.vy -= ny * j; q.vx += nx * j; q.vy += ny * j;
        if (p !== player.car) p.stun = 0.5; if (q !== player.car) q.stun = 0.5;
        if (-vn > 150) { damage(p, (-vn - 150) * 0.08, -vn); damage(q, (-vn - 150) * 0.08, -vn); }
        const pc = player.car;
        if (pc && (p === pc || q === pc) && -vn > 120) { const other = p === pc ? q : p; if (other.driver === "cop") crime(1); }
      }
    }
    // cars knock over the player on foot
    if (!player.car && player.downT <= 0 && Math.hypot(p.vx, p.vy) > 90 && dist(p, player) < p.r + 7) {
      player.downT = 1.4; player.vx = p.vx * 0.6; player.vy = p.vy * 0.6; tone(140, 0.15, "triangle", 0.12, 70);
    }
  }
  if (!player.car && player.downT <= 0) for (const v of vehicles) {
    const d = dist(v, player);
    if (d < v.r + 7 && d > 0.01) { const nx = (player.x - v.x) / d, ny = (player.y - v.y) / d; player.x = v.x + nx * (v.r + 7); player.y = v.y + ny * (v.r + 7); }
  }

  managePeds(); updatePeds(dt);
  manageVehicles(dt);
  updateWanted(dt);
  updateMissions(dt);

  for (let k = particles.length - 1; k >= 0; k--) {
    const p = particles[k]; p.t -= dt; p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.grow) p.s += dt * 8;
    if (p.t <= 0) particles.splice(k, 1);
  }
  for (let k = skids.length - 1; k >= 0; k--) { skids[k].t -= dt; if (skids[k].t <= 0) skids.splice(k, 1); }

  // camera: zooms out as you speed up
  const P = playerPos(), sp = playerSpeed();
  const lead = player.car ? 0.35 : 0;
  cam.x += (P.x + (P.vx || 0) * lead - cam.x) * Math.min(1, 6 * dt);
  cam.y += (P.y + (P.vy || 0) * lead - cam.y) * Math.min(1, 6 * dt);
  const zTarget = player.car ? 1.05 - Math.min(sp / 440, 1) * 0.35 : 1.25;
  cam.z += (zTarget - cam.z) * Math.min(1, 2 * dt);
  updateSounds();
}

function damage(v, amount, impact) {
  if (v.wrecked) return;
  v.hp -= amount;
  if (v.crashCd <= 0 && (v === player.car || dist(v, playerPos()) < 400)) { tone(90, 0.18, "sawtooth", Math.min(0.25, impact / 1500), 40); v.crashCd = 0.3; }
  if (v === player.car && impact > 180) shake = 0.25;
  if (v.hp <= 0) {
    v.hp = 0; v.wrecked = true; v.burnT = 4; v.driver = v === player.car ? "player" : v.driver;
    for (let k = 0; k < 20; k++) fire(v.x, v.y);
    tone(70, 0.6, "sawtooth", 0.25, 30);
    if (v === player.car) { useVehicle(); say("WRECKED", "Find another ride", "#ff8a4f"); }
    else if (v.driver === "ai" || v.driver === "cop") {
      const p = spawnPed(v.x + 20, v.y, v.driver === "cop"); p.state = "flee"; p.t = 3; p.fx = 1; p.fy = 0;
      v.driver = null;
    }
  }
}

// ---------- sound & radio (all generated in the browser) ----------
let audio = null, master = null, musicGain = null, sfxGain = null, engine = null, siren = null, noiseBuf = null, muted = false;
const STATIONS = [
  { name: "Radio off" },
  { name: "Neon 88 FM", bpm: 112, kind: "arp" },
  { name: "Sunset Drive", bpm: 90, kind: "pad" },
  { name: "Bay Bass Radio", bpm: 124, kind: "bass" },
];
let station = 1;
const music = { next: 0, step: 0 };

function initAudio() {
  if (audio) return;
  try { audio = new AudioContext(); } catch { return; }
  master = audio.createGain(); master.connect(audio.destination);
  musicGain = audio.createGain(); musicGain.gain.value = 0.16; musicGain.connect(master);
  sfxGain = audio.createGain(); sfxGain.gain.value = 1; sfxGain.connect(master);
  noiseBuf = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let k = 0; k < d.length; k++) d[k] = Math.random() * 2 - 1;
  const eo = audio.createOscillator(), eg = audio.createGain(), ef = audio.createBiquadFilter();
  eo.type = "sawtooth"; ef.type = "lowpass"; ef.frequency.value = 500; eg.gain.value = 0;
  eo.connect(ef).connect(eg).connect(sfxGain); eo.start(); engine = { o: eo, g: eg };
  const so = audio.createOscillator(), sg = audio.createGain();
  so.type = "square"; sg.gain.value = 0; so.connect(sg).connect(sfxGain); so.start(); siren = { o: so, g: sg };
  setVolumes();
  setInterval(scheduleMusic, 25);
}
function setVolumes() { if (master) master.gain.value = muted ? 0 : 0.9; }
function tone(freq, dur, type, vol, slideTo) {
  if (!audio) return;
  const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(sfxGain); o.start(t); o.stop(t + dur + 0.02);
}
function horn() { tone(392, 0.35, "square", 0.08); tone(494, 0.35, "square", 0.06); }
function cash() { [784, 988, 1319].forEach((f, k) => setTimeout(() => tone(f, 0.12, "triangle", 0.12), k * 70)); }

function updateSounds() {
  if (!audio) return;
  const t = audio.currentTime, car = player.car;
  const sp = car ? Math.abs(car.sp) : 0;
  engine.o.frequency.setTargetAtTime(car ? 45 + sp * 0.32 : 40, t, 0.08);
  engine.g.gain.setTargetAtTime(car && !car.wrecked ? 0.05 + Math.min(sp / 440, 1) * 0.05 : 0, t, 0.1);
  const P = playerPos();
  let near = 9999;
  for (const v of vehicles) if (v.driver === "cop" && v.mode === "chase") near = Math.min(near, dist(v, P));
  const on = near < 700;
  siren.o.frequency.setTargetAtTime(Math.sin(t * 7) > 0 ? 960 : 720, t, 0.02);
  siren.g.gain.setTargetAtTime(on ? 0.025 * (1 - near / 700) : 0, t, 0.1);
}

const CHORDS = [[0, 3, 7], [-4, 0, 3], [3, 7, 10], [-2, 2, 5]];   // Am  F  C  G (in semitones from A)
const freq = (semi, base = 220) => base * Math.pow(2, semi / 12);
function synth(f, t, dur, vol, type = "sawtooth", cutoff = 2200, attack = 0.008) {
  const o = audio.createOscillator(), g = audio.createGain(), fl = audio.createBiquadFilter();
  o.type = type; o.frequency.value = f; fl.type = "lowpass"; fl.frequency.value = cutoff;
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(fl).connect(g).connect(musicGain); o.start(t); o.stop(t + dur + 0.05);
}
function drum(kind, t, vol = 1) {
  if (kind === "kick") {
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.16);
    g.gain.setValueAtTime(0.9 * vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    o.connect(g).connect(musicGain); o.start(t); o.stop(t + 0.25);
    return;
  }
  const s = audio.createBufferSource(), f = audio.createBiquadFilter(), g = audio.createGain();
  s.buffer = noiseBuf;
  const hat = kind === "hat" || kind === "open";
  f.type = hat ? "highpass" : "bandpass"; f.frequency.value = hat ? 7000 : 1700;
  const dur = kind === "open" ? 0.18 : hat ? 0.04 : 0.14;
  g.gain.setValueAtTime((hat ? 0.18 : 0.5) * vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f).connect(g).connect(musicGain); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
}
function scheduleMusic() {
  if (!audio || paused || !started) return;
  const st = STATIONS[station];
  const playing = player.car && st.kind;
  musicGain.gain.setTargetAtTime(playing ? 0.16 : 0, audio.currentTime, 0.2);
  if (!playing) return;
  const stepLen = 60 / st.bpm / 4;
  if (music.next < audio.currentTime) music.next = audio.currentTime + 0.05;
  while (music.next < audio.currentTime + 0.12) {
    playStep(st.kind, music.step, music.next, stepLen);
    music.next += stepLen; music.step++;
  }
}
function playStep(kind, s, t, len) {
  const bar = Math.floor(s / 16) % 4, k = s % 16, ch = CHORDS[bar], root = ch[0];
  if (kind === "arp") {
    if (k % 4 === 0) drum("kick", t);
    if (k === 4 || k === 12) drum("snare", t);
    if (k % 2 === 1) drum("hat", t, 0.8);
    if (k % 2 === 0) synth(freq(root, 55), t, len * 1.8, 0.35, "square", 600);
    const pattern = [ch[0], ch[1], ch[2], ch[0] + 12, ch[2], ch[1]];
    synth(freq(pattern[k % 6] + (Math.floor(k / 8) ? 12 : 0)), t, len * 1.6, 0.12, "sawtooth", 2600);
  } else if (kind === "pad") {
    if (k === 0) for (const n of ch) { synth(freq(n), t, len * 16, 0.06, "sawtooth", 1200, 0.4); synth(freq(n) * 1.006, t, len * 16, 0.05, "sawtooth", 1200, 0.4); }
    if (k === 0 || k === 10) drum("kick", t, 0.9);
    if (k === 4 || k === 12) drum("snare", t, 0.7);
    if (k % 2 === 0) drum("hat", t, 0.6);
    if (k === 0 || k === 6 || k === 8) synth(freq(root, 55), t, len * 3, 0.3, "triangle", 500);
    if (k === 14 && bar % 2) synth(freq(ch[2] + 12), t, len * 4, 0.08, "triangle", 3000);
  } else {
    if (k % 4 === 0) drum("kick", t);
    if (k === 4 || k === 12) drum("snare", t, 0.9);
    if (k % 4 === 2) drum("open", t, 0.7);
    synth(freq(root + (k % 2 ? 12 : 0), 55), t, len * 0.9, 0.3, "sawtooth", 900);
    if (k % 3 === 0) synth(freq(ch[(k / 3) % 3 | 0] + 12), t, len * 0.8, 0.07, "square", 3000);
  }
}

// ---------- drawing ----------
function rr(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function circle(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); }
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16), f = (v) => clamp(v + amt, 0, 255);
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

function drawPalm(x, y, rot, scale = 1) {
  ctx.fillStyle = "rgba(0,0,0,0.25)"; circle(x + 10, y + 10, 18 * scale); ctx.fill();
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(scale, scale);
  for (let k = 0; k < 7; k++) {
    ctx.rotate((Math.PI * 2) / 7);
    ctx.fillStyle = k % 2 ? "#2f9e5b" : "#3cb96a";
    ctx.beginPath(); ctx.ellipse(11, 0, 12, 4, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = "#8b5a2b"; circle(0, 0, 4); ctx.fill();
  ctx.restore();
}

function drawWorld(view) {
  const t = performance.now() / 1000;
  // ocean
  ctx.fillStyle = "#1677a8"; ctx.fillRect(view.x0, view.y0, view.x1 - view.x0, view.y1 - view.y0);
  ctx.strokeStyle = "rgba(255,255,255,0.18)"; ctx.lineWidth = 2;
  for (let y = Math.floor(view.y0 / 60) * 60; y < view.y1; y += 60) {
    for (let x = Math.max(SHORE_X + 40, Math.floor(view.x0 / 120) * 120); x < view.x1; x += 120) {
      ctx.beginPath(); ctx.arc(x + Math.sin(t + y) * 10, y, 14, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
    }
  }
  // beach and surf line
  ctx.fillStyle = "#f2d59b"; ctx.fillRect(BEACH_X, MIN_Y - 400, SHORE_X - BEACH_X, MAX_Y - MIN_Y + 800);
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.beginPath(); ctx.moveTo(SHORE_X, view.y0);
  for (let y = view.y0; y <= view.y1; y += 20) ctx.lineTo(SHORE_X + 8 + Math.sin(y / 40 + t * 1.5) * 6, y);
  ctx.lineTo(SHORE_X - 4, view.y1); ctx.lineTo(SHORE_X - 4, view.y0); ctx.fill();
  // asphalt
  ctx.fillStyle = "#33313b"; ctx.fillRect(MIN_X, MIN_Y, BEACH_X - MIN_X, MAX_Y - MIN_Y);
  // skid marks
  ctx.fillStyle = "rgba(10,10,12,0.35)";
  for (const s of skids) if (s.x > view.x0 && s.x < view.x1 && s.y > view.y0 && s.y < view.y1) { ctx.globalAlpha = Math.min(1, s.t / 3); ctx.fillRect(s.x - 2, s.y - 2, 4, 4); }
  ctx.globalAlpha = 1;
  // lane markings
  ctx.strokeStyle = "#e8c547"; ctx.lineWidth = 2; ctx.setLineDash([16, 14]);
  for (let i = 0; i <= COLS; i++) {
    const x = i * B; if (x < view.x0 - 50 || x > view.x1 + 50) continue;
    for (let j = 0; j < ROWS; j++) { const y0 = j * B + R / 2 + 6, y1 = (j + 1) * B - R / 2 - 6; if (y1 < view.y0 || y0 > view.y1) continue; ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y1); ctx.stroke(); }
  }
  for (let j = 0; j <= ROWS; j++) {
    const y = j * B; if (y < view.y0 - 50 || y > view.y1 + 50) continue;
    for (let i = 0; i < COLS; i++) { const x0 = i * B + R / 2 + 6, x1 = (i + 1) * B - R / 2 - 6; if (x1 < view.x0 || x0 > view.x1) continue; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke(); }
  }
  ctx.setLineDash([]);
  // blocks
  const i0 = Math.max(0, Math.floor(view.x0 / B) - 1), i1 = Math.min(COLS - 1, Math.floor(view.x1 / B) + 1);
  const j0 = Math.max(0, Math.floor(view.y0 / B) - 1), j1 = Math.min(ROWS - 1, Math.floor(view.y1 / B) + 1);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const b = blocks[i][j];
    ctx.fillStyle = "#cdbba8"; rr(b.x0, b.y0, b.S, b.S, 10); ctx.fill();
    // crosswalk stripes on the corners
    ctx.fillStyle = "rgba(240,240,240,0.55)";
    for (let k = 0; k < 5; k++) { ctx.fillRect(b.x0 + 30 + k * 12, b.y0 - 18, 6, 14); ctx.fillRect(b.x0 - 18, b.y0 + 30 + k * 12, 14, 6); }
    const L = b.lot;
    ctx.fillStyle = b.type === "park" ? "#3f9e5f" : b.type === "police" ? "#40404a" : "#4a4552"; rr(L.x, L.y, L.w, L.h, 6); ctx.fill();
    if (b.pond) { ctx.fillStyle = "#3aa7d6"; ctx.beginPath(); ctx.ellipse(b.pond.x, b.pond.y, b.pond.rx, b.pond.ry, 0, 0, Math.PI * 2); ctx.fill(); }
    if (b.pad) {
      ctx.fillStyle = "rgba(255,79,216,0.18)"; ctx.fillRect(b.pad.x, b.pad.y, b.pad.w, b.pad.h);
      ctx.strokeStyle = "#ff4fd8"; ctx.setLineDash([8, 6]); ctx.lineWidth = 2; ctx.strokeRect(b.pad.x, b.pad.y, b.pad.w, b.pad.h); ctx.setLineDash([]);
    }
    for (const s of b.buildings) {
      ctx.fillStyle = "rgba(0,0,0,0.35)"; ctx.fillRect(s.x + 9, s.y + 9, s.w, s.h);
      ctx.fillStyle = s.color; ctx.fillRect(s.x, s.y, s.w, s.h);
      ctx.fillStyle = shade(s.color.length === 7 ? s.color : "#555555", 18); ctx.fillRect(s.x + 5, s.y + 5, s.w - 10, s.h - 10);
      ctx.fillStyle = "rgba(0,0,0,0.25)"; for (const [ax, ay] of s.ac) ctx.fillRect(ax, ay, 12, 9);
      if (s.trim) {
        ctx.save(); ctx.shadowColor = s.trim; ctx.shadowBlur = 10; ctx.strokeStyle = s.trim; ctx.lineWidth = 2.5;
        ctx.strokeRect(s.x + 2, s.y + 2, s.w - 4, s.h - 4); ctx.restore();
      }
      if (s.label) {
        ctx.save(); ctx.font = "800 15px 'Trebuchet MS', sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.shadowColor = s.trim; ctx.shadowBlur = 12; ctx.fillStyle = s.trim; ctx.fillText(s.label, s.x + s.w / 2, s.y + s.h / 2); ctx.restore();
      }
    }
    for (const [x, y, rot] of b.palms) drawPalm(x, y, rot);
  }
  for (const [x, y, rot] of beachPalms) if (y > view.y0 - 40 && y < view.y1 + 40) drawPalm(x, y, rot, 1.1);
}

function drawVehicle(v) {
  const K = v.K, L = K.len, Wd = K.wid;
  ctx.save(); ctx.translate(v.x, v.y); ctx.rotate(v.a);
  ctx.fillStyle = "rgba(0,0,0,0.35)"; rr(-L / 2 + 4, -Wd / 2 + 5, L, Wd, 6); ctx.fill();
  ctx.fillStyle = "#111";
  for (const sx of [-L / 2 + 5, L / 2 - 13]) for (const sy of [-Wd / 2 - 1.5, Wd / 2 - 2.5]) { rr(sx, sy, 8, 4, 1.5); ctx.fill(); }
  const col = v.wrecked ? "#2b2b2e" : v.color;
  const g = ctx.createLinearGradient(0, -Wd / 2, 0, Wd / 2);
  g.addColorStop(0, shade(col, 40)); g.addColorStop(0.5, col); g.addColorStop(1, shade(col, -45));
  ctx.fillStyle = g; rr(-L / 2, -Wd / 2, L, Wd, v.kind === "van" ? 4 : 7); ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.45)"; ctx.lineWidth = 1; ctx.stroke();
  if (v.kind === "police" && !v.wrecked) { ctx.fillStyle = "#1b1f2a"; ctx.fillRect(-L / 2 + 9, -Wd / 2, 14, Wd); }
  if (v.kind === "sport" && !v.wrecked) { ctx.fillStyle = "rgba(255,255,255,0.75)"; ctx.fillRect(-L / 2, -2.5, L, 2); ctx.fillRect(-L / 2, 1, L, 2); }
  // glass
  ctx.fillStyle = v.wrecked ? "#151515" : "#13202e";
  const front = v.kind === "van" ? L / 2 - 9 : L / 2 - 11;
  ctx.beginPath(); ctx.moveTo(front - 7, -Wd / 2 + 3); ctx.lineTo(front, -Wd / 2 + 4.5); ctx.lineTo(front, Wd / 2 - 4.5); ctx.lineTo(front - 7, Wd / 2 - 3); ctx.closePath(); ctx.fill();
  if (v.kind !== "van") { ctx.beginPath(); ctx.moveTo(-L / 2 + 5, -Wd / 2 + 4); ctx.lineTo(-L / 2 + 10, -Wd / 2 + 3); ctx.lineTo(-L / 2 + 10, Wd / 2 - 3); ctx.lineTo(-L / 2 + 5, Wd / 2 - 4); ctx.closePath(); ctx.fill(); }
  ctx.fillStyle = "rgba(160,220,255,0.3)"; ctx.fillRect(front - 6, -Wd / 2 + 4.5, 4, 4);
  if (v.kind === "taxi" && !v.wrecked) { ctx.fillStyle = "#222"; ctx.fillRect(-4, -5, 8, 10); ctx.fillStyle = "#fff6a8"; ctx.fillRect(-3, -4, 6, 8); }
  if (v.kind === "police" && !v.wrecked) {
    const on = (v.mode === "chase" || v === player.car) && Math.floor(performance.now() / 150) % 2;
    ctx.fillStyle = on ? "#ff2a3d" : "#7a1a22"; ctx.fillRect(-3, -Wd / 2 + 2, 5, Wd / 2 - 2);
    ctx.fillStyle = !on && (v.mode === "chase" || v === player.car) ? "#2a7dff" : "#1a3a7a"; ctx.fillRect(-3, 0, 5, Wd / 2 - 2);
    if (v.mode === "chase") { ctx.fillStyle = on ? "rgba(255,40,60,0.18)" : "rgba(40,120,255,0.18)"; circle(0, 0, 34); ctx.fill(); }
  }
  ctx.fillStyle = "#fff6c8"; ctx.fillRect(L / 2 - 2.5, -Wd / 2 + 2, 2.5, 4); ctx.fillRect(L / 2 - 2.5, Wd / 2 - 6, 2.5, 4);
  ctx.fillStyle = "#ff3048"; ctx.fillRect(-L / 2, -Wd / 2 + 2, 2, 4); ctx.fillRect(-L / 2, Wd / 2 - 6, 2, 4);
  ctx.restore();
}

function drawPerson(p, isPlayer) {
  ctx.save(); ctx.translate(p.x, p.y);
  const down = isPlayer ? player.downT > 0 : p.state === "down";
  if (down) {
    ctx.save(); ctx.rotate(p.a);
    ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.beginPath(); ctx.ellipse(2, 3, 12, 6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#2b2f3a"; ctx.fillRect(-12, -4, 8, 8);
    ctx.fillStyle = p.shirt; rr(-5, -5.5, 11, 11, 4); ctx.fill();
    ctx.fillStyle = p.skin; circle(9, 0, 4.2); ctx.fill();
    ctx.restore();
    const t = performance.now() / 300;
    ctx.fillStyle = "#ffe14a";
    for (let k = 0; k < 3; k++) { const a = t + (k * Math.PI * 2) / 3; circle(Math.cos(a) * 9, -12 + Math.sin(a) * 3, 1.8); ctx.fill(); }
    ctx.restore();
    return;
  }
  ctx.rotate(p.a);
  const swing = Math.sin(p.walk) * 3.5;
  ctx.fillStyle = "rgba(0,0,0,0.3)"; circle(2, 3, 8); ctx.fill();
  ctx.fillStyle = "#2b2f3a"; ctx.fillRect(swing - 2, -4.5, 5, 3); ctx.fillRect(-swing - 2, 1.5, 5, 3);
  ctx.fillStyle = p.shirt; ctx.beginPath(); ctx.ellipse(0, 0, 4.5, 8, 0, 0, Math.PI * 2); ctx.fill();
  if (isPlayer) { ctx.fillStyle = "#ffe6f2"; for (const [x, y] of [[-1, -5], [1, 3], [-2, 1], [1, -2]]) { circle(x, y, 1.1); ctx.fill(); } }
  ctx.fillStyle = p.skin; circle(-swing * 0.4, -8.5, 2.2); ctx.fill(); circle(swing * 0.4, 8.5, 2.2); ctx.fill();
  ctx.fillStyle = p.skin; circle(0.5, 0, 4.2); ctx.fill();
  ctx.fillStyle = p.hair; ctx.beginPath(); ctx.arc(0, 0, 4.4, Math.PI * 0.55, Math.PI * 1.45); ctx.fill();
  if (isPlayer) { ctx.fillStyle = "#111"; ctx.fillRect(3, -3, 1.8, 6); }
  if (p.cop) { ctx.fillStyle = "#1b2a55"; ctx.beginPath(); ctx.arc(0, 0, 4.6, Math.PI * 0.5, Math.PI * 1.5); ctx.fill(); }
  ctx.restore();
}
const playerLook = { shirt: "#ff4f9a", skin: "#e0ac69", hair: "#3a2412" };

function drawMarkers() {
  const t = performance.now() / 1000;
  const ring = (x, y, color, r, label) => {
    const pulse = 1 + Math.sin(t * 4) * 0.12;
    ctx.save(); ctx.shadowColor = color; ctx.shadowBlur = 14;
    ctx.strokeStyle = color; ctx.lineWidth = 3; circle(x, y, r * pulse); ctx.stroke();
    ctx.fillStyle = color + "33"; circle(x, y, r * pulse); ctx.fill();
    if (label) { ctx.font = "800 14px 'Trebuchet MS', sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = color; ctx.fillText(label, x, y); }
    ctx.restore();
  };
  if (!mission) for (const j of JOBS) ring(j.x, j.y, j.type === "race" ? "#3ff7ff" : "#4fff9d", 22, j.type === "race" ? "🏁" : "$");
  if (mission && mission.type === "delivery") ring(mission.dest.x, mission.dest.y, "#ffd84f", 34, "📦");
  if (mission && mission.type === "race") {
    mission.cps.forEach((c, k) => { if (k >= mission.idx && k <= mission.idx + 1) ring(c.x, c.y, k === mission.idx ? "#3ff7ff" : "#3ff7ff66", k === mission.idx ? 44 : 30, k === mission.cps.length - 1 ? "🏁" : String(k + 1)); });
  }
  for (const tp of TAPES) {
    if (tapes.includes(tp.id)) continue;
    ctx.save(); ctx.translate(tp.x, tp.y + Math.sin(t * 3 + tp.id) * 2); ctx.shadowColor = "#ff4fd8"; ctx.shadowBlur = 10;
    ctx.fillStyle = "#ff4fd8"; rr(-9, -6, 18, 12, 2); ctx.fill(); ctx.fillStyle = "#1a1a1a"; circle(-4, 0, 2.2); ctx.fill(); circle(4, 0, 2.2); ctx.fill();
    ctx.restore();
  }
}

// minimap drawn once to an offscreen canvas
const MM = 150, MM_X0 = MIN_X, MM_Y0 = MIN_Y, MM_SCALE = MM / (MAX_Y - MIN_Y);
const minimap = document.createElement("canvas");
(function buildMinimap() {
  minimap.width = MM * 2; minimap.height = MM * 2;
  const m = minimap.getContext("2d"); m.scale(2 * MM_SCALE, 2 * MM_SCALE); m.translate(-MM_X0, -MM_Y0);
  m.fillStyle = "#1677a8"; m.fillRect(MM_X0, MM_Y0, 4000, 4000);
  m.fillStyle = "#f2d59b"; m.fillRect(BEACH_X, MM_Y0, SHORE_X - BEACH_X, 4000);
  m.fillStyle = "#55525e"; m.fillRect(MIN_X, MIN_Y, BEACH_X - MIN_X, MAX_Y - MIN_Y);
  for (const col of blocks) for (const b of col) {
    m.fillStyle = b.type === "park" ? "#3f9e5f" : "#2a2733"; m.fillRect(b.x0, b.y0, b.S, b.S);
    for (const s of b.buildings) { m.fillStyle = s.trim || "#6e6880"; m.fillRect(s.x, s.y, s.w, s.h); }
  }
})();
function toMM(p) { return [VW - MM - 14 + (p.x - MM_X0) * MM_SCALE, 14 + (p.y - MM_Y0) * MM_SCALE]; }

function drawHud() {
  // minimap
  const mx = VW - MM - 14, my = 14;
  ctx.save();
  ctx.fillStyle = "rgba(7,8,18,0.7)"; rr(mx - 4, my - 4, MM + 8, MM + 8, 10); ctx.fill();
  rr(mx, my, MM, MM, 8); ctx.clip();
  ctx.drawImage(minimap, mx, my, MM, MM);
  const dot = (p, color, r = 3) => { const [x, y] = toMM(p); ctx.fillStyle = color; circle(x, y, r); ctx.fill(); };
  if (!mission) for (const j of JOBS) dot(j, j.type === "race" ? "#3ff7ff" : "#4fff9d", 3.5);
  if (mission && mission.type === "delivery") dot(mission.dest, "#ffd84f", 5);
  if (mission && mission.type === "race" && mission.cps[mission.idx]) dot(mission.cps[mission.idx], "#3ff7ff", 5);
  dot({ x: SPRAY.x + SPRAY.w / 2, y: SPRAY.y + SPRAY.h / 2 }, "#ff4fd8", 3.5);
  for (const v of vehicles) if (v.driver === "cop" && v.mode === "chase") dot(v, Math.floor(performance.now() / 200) % 2 ? "#ff2a3d" : "#2a7dff", 2.6);
  const P = playerPos(), [px, py] = toMM(P);
  ctx.translate(px, py); ctx.rotate(player.car ? player.car.a : player.a);
  ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(-4, -4); ctx.lineTo(-2, 0); ctx.lineTo(-4, 4); ctx.closePath(); ctx.fill();
  ctx.restore();
  // wanted stars
  ctx.font = "22px sans-serif"; ctx.textAlign = "right"; ctx.textBaseline = "middle";
  for (let k = 0; k < 5; k++) {
    const lit = k < Math.ceil(wanted), blink = lit && wantedCool > 0 && Math.floor(performance.now() / 250) % 2;
    ctx.fillStyle = lit && !blink ? "#ffd84f" : "rgba(255,255,255,0.18)";
    ctx.fillText("★", VW - 14 - (4 - k) * 24, my + MM + 22);
  }
  // money
  ctx.textAlign = "left"; ctx.font = "800 30px 'Trebuchet MS', sans-serif";
  ctx.lineWidth = 5; ctx.strokeStyle = "rgba(0,0,0,0.6)"; ctx.strokeText(`$${money.toLocaleString()}`, 16, 30);
  ctx.save(); ctx.shadowColor = "#4fff9d"; ctx.shadowBlur = 12; ctx.fillStyle = "#6dffb0"; ctx.fillText(`$${money.toLocaleString()}`, 16, 30); ctx.restore();
  ctx.font = "700 13px 'Trebuchet MS', sans-serif"; ctx.fillStyle = "#ff8fe0"; ctx.fillText(`📼 ${tapes.length}/${TAPES.length}`, 18, 56);
  // vehicle panel
  if (player.car) {
    const v = player.car;
    ctx.fillStyle = "rgba(7,8,18,0.7)"; rr(14, VH - 62, 200, 48, 10); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.font = "800 14px 'Trebuchet MS', sans-serif"; ctx.fillText(v.K.name.toUpperCase(), 26, VH - 46);
    ctx.fillStyle = "rgba(255,255,255,0.15)"; rr(26, VH - 34, 120, 8, 4); ctx.fill();
    ctx.fillStyle = v.hp > 50 ? "#4fff9d" : v.hp > 25 ? "#ffd84f" : "#ff5f5f"; rr(26, VH - 34, 120 * (v.hp / 100), 8, 4); ctx.fill();
    ctx.fillStyle = "#cfe0f5"; ctx.font = "700 12px 'Trebuchet MS', sans-serif"; ctx.fillText(`${Math.round(Math.abs(v.sp) * 0.25)} mph`, 154, VH - 29);
    ctx.fillStyle = "#ff8fe0"; ctx.textAlign = "left"; ctx.fillText(`📻 ${STATIONS[station].name}`, 224, VH - 22);
  }
  // mission
  if (mission) {
    const text = mission.type === "delivery" ? `${mission.name}: deliver the package` : `${mission.name}: checkpoint ${mission.idx + 1}/${mission.cps.length}`;
    ctx.fillStyle = "rgba(7,8,18,0.72)"; rr(VW / 2 - 170, 12, 340, 50, 12); ctx.fill();
    ctx.textAlign = "center"; ctx.fillStyle = "#fff"; ctx.font = "700 14px 'Trebuchet MS', sans-serif"; ctx.fillText(text, VW / 2, 30);
    ctx.font = "800 18px 'Trebuchet MS', sans-serif"; ctx.fillStyle = mission.t < 10 ? "#ff5f5f" : "#ffd84f"; ctx.fillText(`${Math.max(0, mission.t).toFixed(1)}s`, VW / 2, 50);
  }
  // hint
  ctx.textAlign = "right"; ctx.font = "12px 'Trebuchet MS', sans-serif"; ctx.fillStyle = "rgba(255,255,255,0.6)";
  ctx.fillText(player.car ? "WASD drive · Space handbrake · E get out · R radio · H horn · P pause" : "WASD walk · Shift run · E steal / enter car · P pause", VW - 14, VH - 14);
  if (!player.car) {
    let near = null; for (const v of vehicles) if (!v.wrecked && dist(v, player) < 46) near = v;
    if (near) { ctx.textAlign = "center"; ctx.font = "800 14px 'Trebuchet MS', sans-serif"; ctx.fillStyle = "#ffd84f"; ctx.fillText(`E: ${near.driver ? "steal" : "get in"} ${near.K.name}`, VW / 2, VH / 2 + 50); }
  }
  // toast and big message
  if (toast.t > 0) {
    ctx.globalAlpha = Math.min(1, toast.t * 2); ctx.textAlign = "center"; ctx.font = "800 18px 'Trebuchet MS', sans-serif";
    ctx.lineWidth = 4; ctx.strokeStyle = "rgba(0,0,0,0.6)"; ctx.strokeText(toast.text, VW / 2, VH - 90); ctx.fillStyle = "#fff"; ctx.fillText(toast.text, VW / 2, VH - 90);
    ctx.globalAlpha = 1;
  }
  if (message.t > 0) {
    ctx.globalAlpha = Math.min(1, message.t * 2); ctx.textAlign = "center";
    ctx.font = "italic 900 54px 'Trebuchet MS', sans-serif"; ctx.lineWidth = 8; ctx.strokeStyle = "rgba(10,0,30,0.8)";
    ctx.strokeText(message.text, VW / 2, VH / 2 - 70);
    ctx.save(); ctx.shadowColor = message.color; ctx.shadowBlur = 22; ctx.fillStyle = message.color; ctx.fillText(message.text, VW / 2, VH / 2 - 70); ctx.restore();
    if (message.sub) { ctx.font = "800 18px 'Trebuchet MS', sans-serif"; ctx.lineWidth = 5; ctx.strokeText(message.sub, VW / 2, VH / 2 - 30); ctx.fillStyle = "#fff"; ctx.fillText(message.sub, VW / 2, VH / 2 - 30); }
    ctx.globalAlpha = 1;
  }
}

function draw() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const z = cam.z, sx = shake > 0 ? (Math.random() - 0.5) * 8 : 0, sy = shake > 0 ? (Math.random() - 0.5) * 8 : 0;
  const view = { x0: cam.x - VW / 2 / z - 60, x1: cam.x + VW / 2 / z + 60, y0: cam.y - VH / 2 / z - 60, y1: cam.y + VH / 2 / z + 60 };
  ctx.save();
  ctx.translate(VW / 2 + sx, VH / 2 + sy); ctx.scale(z, z); ctx.translate(-cam.x, -cam.y);
  drawWorld(view);
  drawMarkers();
  const visible = (o) => o.x > view.x0 && o.x < view.x1 && o.y > view.y0 && o.y < view.y1;
  for (const p of peds) if (visible(p)) drawPerson(p, false);
  if (!player.car) drawPerson({ ...player, ...playerLook }, true);
  for (const v of vehicles) if (visible(v)) drawVehicle(v);
  for (const p of particles) {
    if (!visible(p)) continue;
    ctx.globalAlpha = Math.max(0, p.t / p.life) * (p.grow ? 0.5 : 1); ctx.fillStyle = p.color; circle(p.x, p.y, p.s); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // day / night: the city glows at night
  const night = 0.5 - 0.5 * Math.cos((dayT / 240) * Math.PI * 2);
  if (night > 0.05) {
    ctx.fillStyle = `rgba(28,8,60,${night * 0.5})`; ctx.fillRect(view.x0, view.y0, view.x1 - view.x0, view.y1 - view.y0);
    ctx.globalCompositeOperation = "lighter";
    for (const v of vehicles) {
      if (!visible(v) || v.wrecked) continue;
      ctx.save(); ctx.translate(v.x, v.y); ctx.rotate(v.a);
      const g = ctx.createLinearGradient(v.K.len / 2, 0, v.K.len / 2 + 110, 0);
      g.addColorStop(0, `rgba(255,240,180,${0.28 * night})`); g.addColorStop(1, "rgba(255,240,180,0)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(v.K.len / 2, -6); ctx.lineTo(v.K.len / 2 + 110, -40); ctx.lineTo(v.K.len / 2 + 110, 40); ctx.lineTo(v.K.len / 2, 6); ctx.fill();
      ctx.restore();
    }
    ctx.globalCompositeOperation = "source-over";
  }
  const dusk = Math.max(0, Math.sin((dayT / 240) * Math.PI * 2)) * 0.12;
  if (dusk > 0.01) { ctx.fillStyle = `rgba(255,110,60,${dusk})`; ctx.fillRect(view.x0, view.y0, view.x1 - view.x0, view.y1 - view.y0); }
  ctx.restore();
  // vignette
  const vg = ctx.createRadialGradient(VW / 2, VH / 2, 250, VW / 2, VH / 2, 560);
  vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(10,0,30,0.45)");
  ctx.fillStyle = vg; ctx.fillRect(0, 0, VW, VH);
  drawHud();
}

// ---------- loop & menu ----------
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (started && !paused) update(dt);
  draw();
}

spawnParked();
const starter = makeVehicle("sport", SPAWN.x - 34, SPAWN.y + 40, -Math.PI / 2, null);
starter.color = "#ff3b8d"; starter.parked = true;
for (let k = 0; k < 14; k++) spawnTraffic(player, 200, 1100);
for (let k = 0; k < 30; k++) managePeds();

$("start").addEventListener("click", () => {
  initAudio();
  started = true;
  $("title").hidden = true;
  say("NEON BAY", "Steal a ride and find some work", "#ff4fd8", 3.5);
});
$("resume").addEventListener("click", () => { paused = false; $("pause").hidden = true; });
requestAnimationFrame(frame);

// Small hook so the game can be checked automatically.
window.__state = () => ({ money, wanted, inCar: !!player.car, x: playerPos().x, y: playerPos().y, sp: playerSpeed(),
  vehicles: vehicles.length, cops: vehicles.filter((v) => v.driver === "cop").length, peds: peds.length, mission: mission && mission.type });
window.__teleport = (x, y) => { const P = playerPos(); P.x = x; P.y = y; cam.x = x; cam.y = y; };
