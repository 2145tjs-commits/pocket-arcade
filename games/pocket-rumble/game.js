// Pocket Rumble — an original top-down arena shooter: five heroes, two modes, bots, trophies and unlocks.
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

// ---------- heroes (all original) ----------
const HEROES = {
  rex: { name: "Rex", role: "Close-range blaster", blurb: "A punk kid with a scatter-blaster. Devastating up close.", unlock: 0,
    hp: 3800, speed: 180,
    attack: { name: "Scatter Blaster", kind: "spread", pellets: 5, spread: 0.55, range: 300, speed: 900, dmg: 260, reload: 1.4, r: 6, color: "#ffb347" },
    alt: { name: "Slug Shot", note: "One heavy slug that shoves them back", kind: "bolt", range: 380, speed: 1050, dmg: 1050, reload: 1.6, r: 9, knock: 200, color: "#ff8a3d" },
    super: { name: "Big Bang", kind: "spread", pellets: 9, spread: 0.75, range: 340, speed: 950, dmg: 340, r: 7, color: "#ff6a2b", breakWalls: true, knock: 260, cost: 4200 } },
  nova: { name: "Nova", role: "Long-range sharpshooter", blurb: "A space ranger with a laser bow. Hits hard from far away.", unlock: 0,
    hp: 2700, speed: 170,
    attack: { name: "Laser Bow", kind: "bolt", range: 560, speed: 1300, dmg: 950, reload: 1.6, r: 6, color: "#5ff7ff" },
    alt: { name: "Volley Bow", note: "Three lighter arrows in a tight fan", kind: "spread", pellets: 3, spread: 0.2, range: 500, speed: 1350, dmg: 400, reload: 1.5, r: 5, color: "#9ffcff" },
    super: { name: "Starlance", kind: "bolt", range: 720, speed: 1800, dmg: 1700, r: 13, pierce: true, color: "#ffffff", cost: 3200 } },
  gumbo: { name: "Gumbo", role: "Heavy brawler", blurb: "A friendly stone golem. Huge health, huge punches.", unlock: 300,
    hp: 6200, speed: 165,
    attack: { name: "Stone Fists", kind: "punch", range: 115, arc: 1.3, dmg: 1250, reload: 1.2 },
    alt: { name: "Boulder Toss", note: "Lob a rock over walls that bursts on landing", kind: "lob", range: 320, dmg: 1050, radius: 70, reload: 1.6, color: "#a9acb6", flight: 0.55 },
    super: { name: "Rock Drop", kind: "leap", range: 380, dmg: 1500, radius: 115, stun: 0.9, breakWalls: true, cost: 4000 } },
  pippa: { name: "Pippa", role: "Bubble thrower", blurb: "A young witch whose bubble bombs fly over walls.", unlock: 500,
    hp: 2600, speed: 170,
    attack: { name: "Bubble Bombs", kind: "lob", range: 400, dmg: 1100, radius: 65, reload: 1.5, color: "#c77dff", flight: 0.6 },
    alt: { name: "Fizz Wand", note: "Quick pairs of bubbles fired straight ahead", kind: "twin", range: 380, speed: 950, dmg: 430, reload: 1.0, r: 7, color: "#e3c8ff" },
    super: { name: "Bubble Storm", kind: "zone", range: 420, radius: 140, dps: 700, slow: 0.5, dur: 4, cost: 3600 } },
  zip: { name: "Zip", role: "Speedy skirmisher", blurb: "A zippy little robot with twin blasters and a damaging dash.", unlock: 800,
    hp: 3000, speed: 198,
    attack: { name: "Twin Blasters", kind: "twin", range: 420, speed: 1200, dmg: 440, reload: 1.0, r: 5, color: "#7cc8ff" },
    alt: { name: "Spark Scatter", note: "A short burst of four sparks, great up close", kind: "spread", pellets: 4, spread: 0.42, range: 250, speed: 1100, dmg: 330, reload: 1.1, r: 5, color: "#a8f0ff" },
    super: { name: "Overdrive", kind: "dash", range: 330, dmg: 950, cost: 3000 } },
};
const HERO_IDS = Object.keys(HEROES);
const BOT_NAMES = ["Sprocket", "Mabel", "Tofu", "Ziggy", "Kaz", "Nori", "Bramble", "Pixel", "Duke", "Lulu", "Fizz", "Rocco", "Juniper", "Taco", "Wren", "Biscuit"];

// ---------- bot difficulty ----------
const DIFFS = [
  { name: "Easy", aim: 0.5, delay: 0.9, lead: 0.2, sight: 420, superChance: 0.01, dmg: 0.7, speed: 0.85, react: 0.8, coins: 0.75 },
  { name: "Normal", aim: 0.24, delay: 0.5, lead: 0.6, sight: 540, superChance: 0.04, dmg: 0.9, speed: 0.95, react: 0.45, coins: 1 },
  { name: "Hard", aim: 0.12, delay: 0.3, lead: 0.85, sight: 640, superChance: 0.25, dmg: 1, speed: 1, react: 0.25, coins: 1.25 },
  { name: "Expert", aim: 0.05, delay: 0.15, lead: 1, sight: 720, superChance: 1, dmg: 1.15, speed: 1.05, react: 0.1, coins: 1.5 },
];

// ---------- save ----------
const save = { trophies: 0, coins: 0, unlocked: ["rex", "nova"], selected: "rex", wins: 0, difficulty: 1, mapCrystal: "random", mapShowdown: "random", mapBanner: "random", mapTotem: "random", weapons: {} };
try { Object.assign(save, JSON.parse(localStorage.getItem("pocket-rumble") || "{}")); } catch { /* storage unavailable */ }
function persist() { try { localStorage.setItem("pocket-rumble", JSON.stringify(save)); } catch { /* ignore */ } }

// ---------- maps ----------
const T = 44;
const FLOOR = 0, WALL = 1, BUSH = 2, WATER = 3, CRATE = 4;
let map = null;
// Each map is a list of rectangles for one corner; four-way symmetry keeps both sides fair.
const MAPS = {
  crystal: {
    "Amethyst Hollow": { theme: "meadow", rects: [["B", 3, 2, 3, 2], ["W", 3, 5, 3, 1], ["W", 8, 7, 1, 3], ["B", 0, 8, 3, 3], ["W", 5, 11, 3, 1], ["B", 4, 12, 3, 2], ["~", 0, 14, 2, 3], ["W", 9, 11, 3, 1], ["B", 8, 4, 5, 1], ["W", 13, 9, 1, 1]] },
    "Twin Rivers": { theme: "river", rects: [["~", 0, 9, 6, 1], ["~", 8, 9, 2, 1], ["W", 2, 5, 2, 2], ["B", 5, 3, 3, 2], ["W", 7, 12, 2, 1], ["B", 0, 12, 4, 2], ["B", 9, 6, 3, 2], ["W", 4, 14, 1, 3], ["~", 9, 14, 3, 3]] },
    "Bramble Maze": { theme: "jungle", rects: [["B", 0, 4, 4, 2], ["B", 6, 2, 2, 4], ["B", 2, 8, 6, 2], ["B", 9, 6, 3, 3], ["B", 0, 12, 3, 4], ["B", 5, 12, 3, 2], ["W", 4, 6, 1, 1], ["W", 8, 10, 2, 1], ["W", 6, 15, 1, 1], ["W", 9, 13, 3, 1]] },
  },
  showdown: {
    "Dune Ring": { theme: "desert", seeded: 2468, rects: [["~", 15, 6, 4, 2], ["C", 6, 6, 1, 1], ["C", 11, 3, 1, 1], ["C", 3, 12, 1, 1], ["C", 9, 10, 1, 1], ["C", 15, 11, 1, 1]] },
    "Lakeside": { theme: "lake", rects: [["~", 13, 13, 4, 2], ["~", 13, 15, 2, 2], ["B", 10, 10, 3, 2], ["B", 4, 4, 4, 3], ["W", 9, 4, 1, 4], ["W", 3, 10, 4, 1], ["B", 1, 14, 3, 4], ["B", 7, 14, 2, 2],
      ["C", 6, 8, 1, 1], ["C", 12, 6, 1, 1], ["C", 2, 3, 1, 1], ["C", 8, 12, 1, 1], ["C", 16, 9, 1, 1], ["W", 15, 3, 1, 3], ["B", 12, 1, 3, 2]] },
    "Crate Canyon": { theme: "canyon", rects: [["W", 4, 3, 1, 8], ["W", 4, 13, 6, 1], ["W", 9, 6, 6, 1], ["W", 12, 9, 1, 5], ["B", 6, 8, 3, 3], ["B", 1, 1, 2, 2], ["B", 14, 14, 2, 2], ["B", 7, 2, 4, 2],
      ["C", 6, 4, 1, 1], ["C", 2, 9, 1, 1], ["C", 10, 11, 1, 1], ["C", 15, 4, 1, 1], ["C", 8, 15, 1, 1], ["C", 14, 11, 1, 1]] },
  },
};
const THEMES = {
  meadow: { a: "#9fd27a", b: "#94c66f", top: "#c98f6f", side: "#a0705a", bush: ["#2f8a3e", "#3fae50"] },
  river: { a: "#a7d8a0", b: "#9bcc94", top: "#b9a37f", side: "#8f7a5a", bush: ["#2f8a3e", "#45b35a"] },
  jungle: { a: "#7fbf6a", b: "#73b25f", top: "#8f7a9e", side: "#6c5a7a", bush: ["#1f6e3a", "#2f9150"] },
  desert: { a: "#c9b27a", b: "#bfa66d", top: "#9e7a52", side: "#7a5a3a", bush: ["#5f8a3a", "#78a84a"] },
  lake: { a: "#b8d39a", b: "#adc88f", top: "#8e9aa8", side: "#6a7684", bush: ["#2f7a4a", "#3f9a5e"] },
  canyon: { a: "#d9a27a", b: "#cf966d", top: "#b0603e", side: "#86452a", bush: ["#6a8a3a", "#84a64a"] },
};
const CODE = { B: 2, W: 1, "~": 3, C: 4 };
function buildMap(mode, name) {
  const W = mode === "crystal" ? 21 : 34, H = mode === "crystal" ? 31 : 34;
  const t = new Uint8Array(W * H), crateHp = new Map();
  const set = (x, y, v) => { if (x >= 0 && y >= 0 && x < W && y < H) t[y * W + x] = v; };
  const rect = (v, x, y, w, h) => {
    for (const [mx, my] of [[x, y], [W - x - w, y], [x, H - y - h], [W - x - w, H - y - h]])
      for (let yy = my; yy < my + h; yy++) for (let xx = mx; xx < mx + w; xx++) set(xx, yy, v);
  };
  const def = MAPS[mode][name];
  if (def.seeded) {
    const r = rng(def.seeded);
    for (let k = 0; k < 16; k++) {
      const v = r() < 0.5 ? WALL : BUSH, x = 2 + Math.floor(r() * 13), y = 2 + Math.floor(r() * 13);
      const w = v === WALL ? 1 + Math.floor(r() * 3) : 2 + Math.floor(r() * 3), h = v === WALL ? 1 + Math.floor(r() * 2) : 2 + Math.floor(r() * 2);
      if (Math.hypot(x - 17, y - 17) < 4) continue;
      rect(v, x, y, w, h);
    }
  }
  for (const [c, x, y, w, h] of def.rects) rect(CODE[c], x, y, w, h);
  if (mode === "crystal") { for (let y = 0; y < 3; y++) for (let x = 7; x < 14; x++) { set(x, y, FLOOR); set(x, H - 1 - y, FLOOR); } for (let y = 14; y < 17; y++) for (let x = 9; x < 12; x++) set(x, y, FLOOR); }
  for (let k = 0; k < W * H; k++) if (t[k] === CRATE) crateHp.set(k, 2400);
  map = { W, H, t, crateHp, pw: W * T, ph: H * T, mode, name, theme: THEMES[def.theme] };
}
const isTeamMode = (m = mode) => m === "crystal" || m === "banner" || m === "totem";
const layoutOf = (m) => (m === "showdown" ? "showdown" : "crystal");
function chooseMap(m) {
  const pickName = { crystal: save.mapCrystal, showdown: save.mapShowdown, banner: save.mapBanner, totem: save.mapTotem }[m], L = MAPS[layoutOf(m)];
  return L[pickName] ? pickName : pick(Object.keys(L));
}
// Banner Run: each team has a banner at its base; carry theirs back to yours. Totem Hold: keep the totem to yourselves.
let banners = [], caps = [0, 0], totem = { x: 0, y: 0, r: 95, meter: [0, 0], owner: -1, contested: false };
const BANNER_CAPS = 3, TOTEM_GOAL = 100;
const tileAt = (x, y) => {
  const tx = Math.floor(x / T), ty = Math.floor(y / T);
  if (tx < 0 || ty < 0 || tx >= map.W || ty >= map.H) return WALL;
  return map.t[ty * map.W + tx];
};
const blocksMove = (v) => v === WALL || v === WATER || v === CRATE;
const blocksShot = (v) => v === WALL || v === CRATE;
function resolve(o, r) {
  const x0 = Math.floor((o.x - r) / T), x1 = Math.floor((o.x + r) / T), y0 = Math.floor((o.y - r) / T), y1 = Math.floor((o.y + r) / T);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
    const v = tx < 0 || ty < 0 || tx >= map.W || ty >= map.H ? WALL : map.t[ty * map.W + tx];
    if (!blocksMove(v)) continue;
    const px = clamp(o.x, tx * T, tx * T + T), py = clamp(o.y, ty * T, ty * T + T);
    let dx = o.x - px, dy = o.y - py, d = Math.hypot(dx, dy);
    if (d >= r) continue;
    if (d < 0.01) { dx = o.x - (tx * T + T / 2); dy = o.y - (ty * T + T / 2); d = Math.hypot(dx, dy) || 1; o.x = tx * T + T / 2 + (dx / d) * (T / 2 + r); o.y = ty * T + T / 2 + (dy / d) * (T / 2 + r); continue; }
    o.x = px + (dx / d) * r; o.y = py + (dy / d) * r;
  }
}
function clearShot(ax, ay, bx, by) {
  const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 12);
  for (let k = 1; k < n; k++) if (blocksShot(tileAt(ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n))) return false;
  return true;
}
function breakTile(x, y) {
  const tx = Math.floor(x / T), ty = Math.floor(y / T);
  if (tx <= 0 || ty <= 0 || tx >= map.W - 1 || ty >= map.H - 1) return;
  const k = ty * map.W + tx;
  if (map.t[k] === WALL || map.t[k] === BUSH) { map.t[k] = FLOOR; burst(tx * T + T / 2, ty * T + T / 2, "#b08b6a", 10); }
}

// ---------- match state ----------
let brawlers = [], shots = [], zones = [], crystals = [], cubes = [], parts = [], numbers = [], feed = [];
let mode = "crystal", player = null, timeLeft = 0, matchT = 0, running = false, mineT = 0, countdown = 0, countTeam = -1;
let gasR = 0, gasMax = 0, shake = 0, resultShown = false, rankOrder = [];
const cam = { x: 0, y: 0 };
const mouse = { x: VW / 2, y: VH / 2, down: false, right: false };
const keys = new Set();

function makeBrawler(hero, team, x, y, isPlayer, name) {
  const H = HEROES[hero], alt = isPlayer ? save.weapons[hero] === 1 : Math.random() < 0.5;
  return { hero, H, atk: alt && H.alt ? H.alt : H.attack, team, x, y, sx: x, sy: y, hp: H.hp, maxHp: H.hp, ammo: 3, cd: 0, superCharge: 0, aim: team === 0 ? -Math.PI / 2 : Math.PI / 2,
    vx: 0, vy: 0, alive: true, respawnT: 0, isPlayer, name, crystals: 0, cubes: 0, dmgMult: 1, lastHurt: -9, lastAttack: -9, revealT: 0,
    stunT: 0, slow: 1, leap: null, dash: null, twinFlip: 1, think: 0, strafe: Math.random() < 0.5 ? 1 : -1, strafeT: 0, kills: 0, aimErr: 0,
    spd: isPlayer ? 1 : DIFFS[save.difficulty].speed, baseDmg: isPlayer ? 1 : DIFFS[save.difficulty].dmg, seenT: 0, lastTarget: null };
}

function startMatch(m) {
  mode = m; buildMap(layoutOf(m), chooseMap(m)); map.mode = m;
  banners = []; caps = [0, 0]; Object.assign(totem, { x: map.pw / 2, y: map.ph / 2, meter: [0, 0], owner: -1, contested: false });
  if (m === "banner") for (const t of [0, 1]) { const hy = t === 0 ? map.ph - 1.6 * T : 1.6 * T; banners.push({ team: t, hx: map.pw / 2, hy, x: map.pw / 2, y: hy, state: "home", carrier: null, dropT: 0 }); }
  brawlers = []; shots = []; zones = []; crystals = []; cubes = []; parts = []; numbers = []; feed = []; rankOrder = [];
  matchT = 0; countdown = 0; countTeam = -1; mineT = 3; shake = 0; resultShown = false;
  const names = [...BOT_NAMES].sort(() => Math.random() - 0.5);
  const botHero = () => pick(HERO_IDS);
  if (isTeamMode(m)) {
    timeLeft = 150;
    const cx = map.pw / 2;
    const spots = [[-70, 0], [0, 30], [70, 0]];
    spots.forEach(([dx, dy], k) => {
      brawlers.push(makeBrawler(k === 1 ? save.selected : botHero(), 0, cx + dx, map.ph - 2.5 * T + dy, k === 1, k === 1 ? "You" : names.pop()));
      brawlers.push(makeBrawler(botHero(), 1, cx - dx, 2.5 * T - dy, false, names.pop()));
    });
  } else {
    timeLeft = 0;
    gasMax = Math.hypot(map.pw, map.ph) / 2 + 40; gasR = gasMax;
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 0.3, x = map.pw / 2 + Math.cos(a) * map.pw * 0.38, y = map.ph / 2 + Math.sin(a) * map.ph * 0.38;
      const b = makeBrawler(k === 0 ? save.selected : botHero(), k, x, y, k === 0, k === 0 ? "You" : names.pop());
      resolve(b, 22); brawlers.push(b);
    }
  }
  player = brawlers.find((b) => b.isPlayer);
  cam.x = player.x; cam.y = player.y;
  running = true;
  hideAll();
  say({ crystal: "CRYSTAL RUSH", showdown: "LAST STAND", banner: "BANNER RUN", totem: "TOTEM HOLD" }[m], `${map.name} · ${DIFFS[save.difficulty].name} bots`, "#ffd84f", 2.6);
  tone(523, 0.12, "triangle", 0.1); setTimeout(() => tone(784, 0.18, "triangle", 0.1), 120);
}

// ---------- combat ----------
function attack(b, angle, aimDist, isSuper) {
  const def = isSuper ? b.H.super : b.atk;
  b.aim = angle; b.lastAttack = matchT; b.lastShot = matchT; b.revealT = 1.2; if (isSuper) b.lastSuper = matchT;
  const cs = Math.cos(angle), sn = Math.sin(angle), mult = b.dmgMult * b.baseDmg;
  const bullet = (a, extra = {}) => shots.push({ x: b.x + Math.cos(a) * 22, y: b.y + Math.sin(a) * 22, vx: Math.cos(a) * def.speed, vy: Math.sin(a) * def.speed,
    range: def.range, trav: 0, dmg: def.dmg * mult, owner: b, team: b.team, r: def.r || 6, color: def.color, pierce: !!def.pierce, breakWalls: !!def.breakWalls,
    knock: def.knock || 0, hit: new Set(), super: isSuper, ...extra });
  switch (def.kind) {
    case "spread":
      for (let k = 0; k < def.pellets; k++) bullet(angle - def.spread / 2 + (def.spread * k) / (def.pellets - 1) + (Math.random() - 0.5) * 0.04);
      tone(isSuper ? 120 : 180, 0.12, "sawtooth", isSuper ? 0.12 : 0.06, 60); break;
    case "bolt": bullet(angle); tone(isSuper ? 1600 : 1200, 0.12, "square", 0.05, isSuper ? 300 : 600); break;
    case "twin":
      b.twinFlip *= -1;
      bullet(angle, { x: b.x + cs * 20 - sn * 9 * b.twinFlip, y: b.y + sn * 20 + cs * 9 * b.twinFlip });
      { const first = shots[shots.length - 1];
        setTimeout(() => { if (b.alive && running) shots.push({ ...first, x: b.x + cs * 20 + sn * 9 * b.twinFlip, y: b.y + sn * 20 - cs * 9 * b.twinFlip, hit: new Set(), trav: 0 }); }, 90); }
      tone(900, 0.06, "square", 0.04, 500); break;
    case "punch": {
      for (const o of brawlers) if (o.alive && o.team !== b.team && dist(o, b) < def.range + 22 && Math.abs(wrap(Math.atan2(o.y - b.y, o.x - b.x) - angle)) < def.arc / 2) hurt(o, def.dmg * mult, b, cs * 180, sn * 180);
      for (let k = 0; k < 3; k++) { const px = b.x + cs * (40 + k * 30), py = b.y + sn * (40 + k * 30); if (tileAt(px, py) === CRATE) hitCrate(px, py, def.dmg * mult, b); }
      parts.push({ kind: "swipe", x: b.x, y: b.y, a: angle, r: def.range, arc: def.arc, t: 0.18, life: 0.18 });
      tone(90, 0.12, "square", 0.1, 50); break;
    }
    case "lob": {
      const d = Math.min(Math.max(aimDist, 60), def.range);
      shots.push({ lob: true, x: b.x, y: b.y, ox: b.x, oy: b.y, tx: b.x + cs * d, ty: b.y + sn * d, t: 0, flight: def.flight, dmg: def.dmg * mult, radius: def.radius, owner: b, team: b.team, color: def.color });
      tone(500, 0.15, "sine", 0.06, 800); break;
    }
    case "leap": {
      const d = Math.min(Math.max(aimDist, 80), def.range);
      b.leap = { sx: b.x, sy: b.y, tx: b.x + cs * d, ty: b.y + sn * d, t: 0, dur: 0.55, def, mult };
      tone(200, 0.4, "triangle", 0.08, 500); break;
    }
    case "zone": {
      const d = Math.min(aimDist, def.range);
      zones.push({ x: b.x + cs * d, y: b.y + sn * d, r: def.radius, dps: def.dps * mult, slow: def.slow, t: def.dur, life: def.dur, owner: b, team: b.team });
      tone(300, 0.6, "sine", 0.08, 150); break;
    }
    case "dash": b.dash = { a: angle, t: 0.26, speed: def.range / 0.26, dmg: def.dmg * mult, hit: new Set() }; tone(700, 0.3, "sawtooth", 0.06, 1500); break;
  }
}

function hurt(o, dmg, src, kx = 0, ky = 0) {
  if (!o.alive || (o.dash && o.dash.t > 0)) return;
  dmg = Math.round(dmg);
  o.hp -= dmg; o.lastHurt = matchT; o.revealT = Math.max(o.revealT, 0.8);
  o.vx += kx; o.vy += ky;
  if (src) { src.superCharge = Math.min(1, src.superCharge + dmg / src.H.super.cost); src.lastAttack = matchT; }
  numbers.push({ x: o.x + (Math.random() - 0.5) * 20, y: o.y - 34, text: String(dmg), t: 0.8, color: src === player ? "#ffffff" : o === player ? "#ff6b6b" : "#ffd27a" });
  burst(o.x, o.y, "#ffffff", 4);
  if (o === player) shake = Math.max(shake, 0.18);
  if (o.hp <= 0) die(o, src);
}

function die(o, src) {
  o.alive = false; o.hp = 0; o.leap = null; o.dash = null;
  burst(o.x, o.y, o.team === player.team ? "#4fa3ff" : "#ff5c5c", 26);
  tone(150, 0.4, "sawtooth", 0.1, 50);
  if (src) src.kills++;
  feed.unshift({ text: `${src ? src.name : "The gas"} ⚔ ${o.name}`, t: 4, mine: src === player || o === player });
  if (feed.length > 4) feed.pop();
  if (isTeamMode()) {
    for (let k = 0; k < o.crystals; k++) spawnCrystal(o.x, o.y);
    o.crystals = 0; o.respawnT = 4;
    for (const bn of banners) if (bn.carrier === o) { bn.carrier = null; bn.state = "dropped"; bn.x = o.x; bn.y = o.y; bn.dropT = 8; say("BANNER DROPPED", "", bn.team === player.team ? "#4fa3ff" : "#ff8a5b", 1.2); }
  } else {
    for (let k = 0; k < Math.max(1, o.cubes); k++) cubes.push({ x: o.x + (Math.random() - 0.5) * 40, y: o.y + (Math.random() - 0.5) * 40 });
    rankOrder.unshift(o);
  }
}

function hitCrate(x, y, dmg, src) {
  const tx = Math.floor(x / T), ty = Math.floor(y / T), k = ty * map.W + tx;
  if (map.t[k] !== CRATE) return;
  const hp = map.crateHp.get(k) - dmg;
  if (src) src.superCharge = Math.min(1, src.superCharge + dmg / src.H.super.cost / 2);
  if (hp <= 0) { map.t[k] = FLOOR; map.crateHp.delete(k); cubes.push({ x: tx * T + T / 2, y: ty * T + T / 2 }); burst(tx * T + T / 2, ty * T + T / 2, "#c8913a", 18); tone(220, 0.2, "square", 0.08, 80); }
  else map.crateHp.set(k, hp);
}

function explode(x, y, radius, dmg, src, team) {
  for (const o of brawlers) if (o.alive && o.team !== team && Math.hypot(o.x - x, o.y - y) < radius + 18) hurt(o, dmg, src);
  for (let a = 0; a < 6.28; a += 0.9) { const px = x + Math.cos(a) * radius * 0.6, py = y + Math.sin(a) * radius * 0.6; if (tileAt(px, py) === CRATE) hitCrate(px, py, dmg * 0.5, src); }
  parts.push({ kind: "ring", x, y, r: radius, t: 0.3, life: 0.3, color: "#e0b0ff" });
  burst(x, y, "#e0b0ff", 14);
}

function spawnCrystal(x, y) {
  const a = Math.random() * Math.PI * 2, s = 90 + Math.random() * 90;
  crystals.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0.6 });
}

function burst(x, y, color, n) {
  for (let k = 0; k < n; k++) { const a = Math.random() * 6.28, s = 40 + Math.random() * 160; parts.push({ kind: "dot", x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0.5, life: 0.5, color, s: 2 + Math.random() * 3 }); }
}

// ---------- visibility ----------
const inBush = (b) => tileAt(b.x, b.y) === BUSH;
function visibleTo(viewer, o) {
  if (o.team === viewer.team) return true;
  if (!inBush(o)) return true;
  return o.revealT > 0 || dist(viewer, o) < 95;
}

// ---------- bots ----------
function steer(b, gx, gy) {
  const goal = Math.atan2(gy - b.y, gx - b.x);
  let best = goal, bestScore = -Infinity;
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    let score = Math.cos(a - goal);
    for (const d of [26, 48]) { const v = tileAt(b.x + Math.cos(a) * d, b.y + Math.sin(a) * d); if (blocksMove(v)) score -= d === 26 ? 3 : 1.2; }
    if (mode === "showdown" && Math.hypot(b.x + Math.cos(a) * 40 - map.pw / 2, b.y + Math.sin(a) * 40 - map.ph / 2) > gasR - 30) score -= 1.5;
    if (score > bestScore) { bestScore = score; best = a; }
  }
  return best;
}

function botUpdate(b, dt) {
  const D = DIFFS[save.difficulty];
  const enemies = brawlers.filter((o) => o.alive && o.team !== b.team && visibleTo(b, o));
  let target = null, td = D.sight;
  for (const o of enemies) { const d = dist(o, b); if (d < td) { td = d; target = o; } }
  const def = b.atk;
  const range = def.kind === "punch" ? def.range : def.range * 0.9;
  let gx = b.x, gy = b.y, wantMove = true;
  b.strafeT -= dt; if (b.strafeT <= 0) { b.strafe *= -1; b.strafeT = 0.6 + Math.random() * 1.2; }
  const lowHp = b.hp < b.maxHp * 0.3;

  if (mode === "banner") {
    const mine = banners[b.team], theirs = banners[1 - b.team], role = brawlers.indexOf(b) % 3; // one of each team guards, two go raiding
    if (theirs.carrier === b) { gx = mine.hx + b.strafe * 30; gy = mine.hy; }
    else if (mine.carrier) { gx = mine.carrier.x; gy = mine.carrier.y; }
    else if (mine.state === "dropped") { gx = mine.x; gy = mine.y; }
    else if (target && td < 380) { gx = target.x; gy = target.y; }
    else if (role === 0) { gx = mine.hx + b.strafe * 90; gy = mine.hy + (b.team === 0 ? -100 : 100); }
    else if (theirs.carrier) { gx = theirs.carrier.x + b.strafe * 50; gy = theirs.carrier.y; }
    else { gx = theirs.x; gy = theirs.y; }
  } else if (mode === "totem") {
    const onIt = Math.hypot(b.x - totem.x, b.y - totem.y) < totem.r * 0.8;
    if (target && td < 420 && (onIt || td < 220)) { gx = target.x; gy = target.y; }
    else { gx = totem.x + b.strafe * 45; gy = totem.y + (b.team === 0 ? 30 : -30); if (onIt && !target) wantMove = Math.random() < 0.3; }
  } else if (mode === "crystal") {
    const myTeam = brawlers.filter((o) => o.team === b.team).reduce((s, o) => s + o.crystals, 0);
    const home = { x: map.pw / 2, y: b.team === 0 ? map.ph - 3 * T : 3 * T };
    if ((b.crystals >= 3 && myTeam >= 8) || (lowHp && b.crystals > 0)) { gx = home.x + b.strafe * 60; gy = home.y; }
    else if (target && td < 520) { gx = target.x; gy = target.y; }
    else {
      let c = null, cd = 1e9;
      for (const k of crystals) { const d = dist(k, b); if (d < cd) { cd = d; c = k; } }
      if (c) { gx = c.x; gy = c.y; } else { gx = map.pw / 2 + b.strafe * 80; gy = map.ph / 2 + (b.team === 0 ? 90 : -90); }
    }
  } else {
    const cdx = map.pw / 2 - b.x, cdy = map.ph / 2 - b.y, fromC = Math.hypot(cdx, cdy);
    if (fromC > gasR - 90) { gx = map.pw / 2; gy = map.ph / 2; }
    else if (target && td < 560 && !(lowHp && td > 250)) { gx = target.x; gy = target.y; }
    else {
      let c = null, cd = 1e9;
      for (const k of cubes) { const d = dist(k, b); if (d < cd) { cd = d; c = k; } }
      if (c && cd < 600) { gx = c.x; gy = c.y; }
      else {
        let crate = null; cd = 1e9;
        for (let k = 0; k < map.t.length; k++) if (map.t[k] === CRATE) { const x = (k % map.W) * T + T / 2, y = Math.floor(k / map.W) * T + T / 2, d = Math.hypot(x - b.x, y - b.y); if (d < cd) { cd = d; crate = { x, y }; } }
        if (crate) {
          gx = crate.x; gy = crate.y;
          if (cd < range && b.ammo >= 1 && b.cd <= 0 && clearShot(b.x, b.y, crate.x, crate.y) || cd < 90 && b.ammo >= 1 && b.cd <= 0) { b.cd = 0.5; b.ammo -= 1; attack(b, Math.atan2(crate.y - b.y, crate.x - b.x), cd, false); }
          if (cd < range * 0.6) wantMove = false;
        } else { gx = map.pw / 2; gy = map.ph / 2; }
      }
    }
  }

  if (target) {
    // keep a comfortable distance and circle the target
    const ideal = def.kind === "punch" ? 30 : def.kind === "spread" ? 150 : range * 0.7;
    if (Math.abs(gx - target.x) < 1 && Math.abs(gy - target.y) < 1) {
      const a = Math.atan2(b.y - target.y, b.x - target.x);
      const d = td > ideal + 40 ? ideal : td < ideal - 60 ? ideal + 80 : td;
      gx = target.x + Math.cos(a + b.strafe * 0.6) * d; gy = target.y + Math.sin(a + b.strafe * 0.6) * d;
    }
    const canSee = clearShot(b.x, b.y, target.x, target.y) || def.kind === "lob";
    const eff = def.kind === "punch" ? def.range + 20 : def.range;
    // a moment to react when a new target shows up
    if (b.lastTarget !== target) { b.lastTarget = target; b.seenT = 0; }
    b.seenT += dt;
    if (canSee && td < eff && b.ammo >= 1 && b.cd <= 0 && b.seenT > D.react) {
      const travel = def.speed ? td / def.speed : 0.5;
      const err = (Math.random() - 0.5) * 2 * D.aim;
      const a = Math.atan2(target.y + target.vy * travel * D.lead - b.y, target.x + target.vx * travel * D.lead - b.x) + err;
      b.cd = 0.3 + D.delay * (0.6 + Math.random() * 0.8); b.ammo -= 1;
      attack(b, a, td, false);
    }
    const sdef = b.H.super;
    if (b.superCharge >= 1 && canSee && td < (sdef.range || 300) * 0.85 && b.seenT > D.react && Math.random() < D.superChance) {
      b.superCharge = 0; attack(b, Math.atan2(target.y - b.y, target.x - b.x) + (Math.random() - 0.5) * D.aim, td, true);
    }
  }
  if (wantMove && Math.hypot(gx - b.x, gy - b.y) > 12) { const a = steer(b, gx, gy); return [Math.cos(a), Math.sin(a)]; }
  return [0, 0];
}

// ---------- update ----------
function update(dt) {
  matchT += dt;
  shake = Math.max(0, shake - dt);
  if (msg.t > 0) msg.t -= dt;
  for (const f of feed) f.t -= dt;
  feed = feed.filter((f) => f.t > 0);

  // player aim in world coordinates
  const wmx = mouse.x - VW / 2 + cam.x, wmy = mouse.y - VH / 2 + cam.y;
  for (const b of brawlers) {
    if (!b.alive) {
      if (isTeamMode()) { b.respawnT -= dt; if (b.respawnT <= 0) Object.assign(b, { alive: true, hp: b.maxHp, x: b.sx, y: b.sy, ammo: 3, vx: 0, vy: 0, stunT: 0 }); }
      continue;
    }
    b.cd -= dt; b.revealT = Math.max(0, b.revealT - dt); b.stunT = Math.max(0, b.stunT - dt);
    b.ammo = Math.min(3, b.ammo + dt / b.atk.reload);
    if (matchT - b.lastHurt > 3 && matchT - b.lastAttack > 3 && b.hp < b.maxHp) b.hp = Math.min(b.maxHp, b.hp + b.maxHp * 0.13 * dt);
    b.slow = 1;
    for (const z of zones) if (z.team !== b.team && Math.hypot(b.x - z.x, b.y - z.y) < z.r) { b.slow = z.slow; hurt(b, z.dps * dt, z.owner); if (!b.alive) break; }
    if (!b.alive) continue;
    if (mode === "showdown" && Math.hypot(b.x - map.pw / 2, b.y - map.ph / 2) > gasR) { b.gasT = (b.gasT || 0) + dt; if (b.gasT > 0.5) { b.gasT = 0; hurt(b, 450, null); if (!b.alive) continue; } }

    if (b.leap) {
      const L = b.leap; L.t += dt; const k = Math.min(1, L.t / L.dur);
      b.x = L.sx + (L.tx - L.sx) * k; b.y = L.sy + (L.ty - L.sy) * k; b.hop = Math.sin(k * Math.PI) * 50;
      if (k >= 1) {
        resolve(b, 22); b.hop = 0;
        for (const o of brawlers) if (o.alive && o.team !== b.team && dist(o, b) < L.def.radius + 18) { hurt(o, L.def.dmg * L.mult, b); o.stunT = L.def.stun; }
        for (let a = 0; a < 6.28; a += 0.5) for (const rr of [30, 70, 100]) { breakTile(b.x + Math.cos(a) * rr, b.y + Math.sin(a) * rr); if (tileAt(b.x + Math.cos(a) * rr, b.y + Math.sin(a) * rr) === CRATE) hitCrate(b.x + Math.cos(a) * rr, b.y + Math.sin(a) * rr, 1500, b); }
        parts.push({ kind: "ring", x: b.x, y: b.y, r: L.def.radius, t: 0.4, life: 0.4, color: "#d9c6a5" });
        shake = Math.max(shake, dist(b, player) < 400 ? 0.35 : 0); tone(60, 0.5, "sawtooth", 0.15, 30);
        b.leap = null;
      }
      continue;
    }
    if (b.dash && b.dash.t > 0) {
      const D = b.dash; D.t -= dt;
      b.x += Math.cos(D.a) * D.speed * dt; b.y += Math.sin(D.a) * D.speed * dt; resolve(b, 20);
      for (const o of brawlers) if (o.alive && o.team !== b.team && !D.hit.has(o) && dist(o, b) < 44) { D.hit.add(o); hurt(o, D.dmg, b, Math.cos(D.a) * 200, Math.sin(D.a) * 200); }
      parts.push({ kind: "dot", x: b.x, y: b.y, vx: 0, vy: 0, t: 0.3, life: 0.3, color: "#7cc8ff", s: 8 });
      continue;
    }

    let mx = 0, my = 0;
    if (b.stunT > 0) { /* stunned */ }
    else if (b.isPlayer) {
      mx = (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) - (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0);
      my = (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0) - (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0);
      const m = Math.hypot(mx, my); if (m) { mx /= m; my /= m; }
      b.aim = Math.atan2(wmy - b.y, wmx - b.x);
      const aimDist = Math.hypot(wmx - b.x, wmy - b.y);
      if (mouse.down && b.ammo >= 1 && b.cd <= 0) { b.ammo -= 1; b.cd = 0.32; attack(b, b.aim, aimDist, false); }
      if (superPressed && b.superCharge >= 1) { b.superCharge = 0; attack(b, b.aim, aimDist, true); }
    } else [mx, my] = botUpdate(b, dt);
    superPressed = false;
    const sp = b.H.speed * b.slow * b.spd * (banners.some((bn) => bn.carrier === b) ? 0.88 : 1);
    b.vx += (mx * sp - b.vx) * Math.min(1, 12 * dt); b.vy += (my * sp - b.vy) * Math.min(1, 12 * dt);
    b.x += b.vx * dt; resolve(b, 20); b.y += b.vy * dt; resolve(b, 20);
  }
  // brawlers push each other apart
  for (let i = 0; i < brawlers.length; i++) for (let j = i + 1; j < brawlers.length; j++) {
    const a = brawlers[i], c = brawlers[j];
    if (!a.alive || !c.alive || a.leap || c.leap) continue;
    const d = dist(a, c);
    if (d < 38 && d > 0.01) { const push = (38 - d) / 2, nx = (c.x - a.x) / d, ny = (c.y - a.y) / d; a.x -= nx * push; a.y -= ny * push; c.x += nx * push; c.y += ny * push; }
  }

  // shots
  for (let k = shots.length - 1; k >= 0; k--) {
    const s = shots[k];
    if (s.lob) {
      s.t += dt; const f = Math.min(1, s.t / s.flight);
      s.x = s.ox + (s.tx - s.ox) * f; s.y = s.oy + (s.ty - s.oy) * f; s.h = Math.sin(f * Math.PI) * 70;
      if (f >= 1) { explode(s.tx, s.ty, s.radius, s.dmg, s.owner, s.team); shots.splice(k, 1); tone(400, 0.15, "sine", 0.06, 200); }
      continue;
    }
    const step = Math.hypot(s.vx, s.vy) * dt;
    s.x += s.vx * dt; s.y += s.vy * dt; s.trav += step;
    let dead = s.trav > s.range;
    const v = tileAt(s.x, s.y);
    if (blocksShot(v)) {
      if (v === CRATE) hitCrate(s.x, s.y, s.dmg, s.owner);
      if (s.breakWalls) breakTile(s.x, s.y);
      if (!s.pierce || v === CRATE || !s.breakWalls) { if (!(s.pierce && v === WALL && s.breakWalls)) dead = true; }
      burst(s.x, s.y, "#cccccc", 2);
    }
    if (!dead) for (const o of brawlers) {
      if (!o.alive || o.team === s.team || s.hit.has(o) || o.leap) continue;
      if (Math.hypot(o.x - s.x, o.y - s.y) < 20 + s.r) {
        s.hit.add(o);
        const n = Math.hypot(s.vx, s.vy) || 1;
        hurt(o, s.dmg, s.owner, (s.vx / n) * s.knock, (s.vy / n) * s.knock);
        if (!s.pierce) { dead = true; break; }
      }
    }
    if (dead) shots.splice(k, 1);
  }
  for (let k = zones.length - 1; k >= 0; k--) { zones[k].t -= dt; if (zones[k].t <= 0) zones.splice(k, 1); }

  // pickups
  for (const c of crystals) {
    if (c.t > 0) { c.t -= dt; c.x += c.vx * dt; c.y += c.vy * dt; c.vx *= Math.exp(-3 * dt); c.vy *= Math.exp(-3 * dt); c.vx = c.vx || 0; resolve(Object.assign(c, { vx: c.vx, vy: c.vy }), 10); continue; }
  }
  for (let k = crystals.length - 1; k >= 0; k--) {
    const c = crystals[k]; if (c.t > 0.3) continue;
    for (const b of brawlers) if (b.alive && dist(b, c) < 28) { b.crystals++; crystals.splice(k, 1); if (b === player) tone(1300, 0.08, "triangle", 0.08); break; }
  }
  for (let k = cubes.length - 1; k >= 0; k--) {
    const c = cubes[k];
    for (const b of brawlers) if (b.alive && dist(b, c) < 28) {
      b.cubes++; b.maxHp += 400; b.hp += 400; b.dmgMult += 0.1; cubes.splice(k, 1);
      if (b === player) { tone(880, 0.1, "triangle", 0.1); setTimeout(() => tone(1320, 0.12, "triangle", 0.1), 80); }
      break;
    }
  }
  for (let k = parts.length - 1; k >= 0; k--) { const p = parts[k]; p.t -= dt; if (p.vx !== undefined) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.9; p.vy *= 0.9; } if (p.t <= 0) parts.splice(k, 1); }
  for (let k = numbers.length - 1; k >= 0; k--) { const n = numbers[k]; n.t -= dt; n.y -= 40 * dt; if (n.t <= 0) numbers.splice(k, 1); }

  // mode rules
  if (mode === "banner") {
    timeLeft -= dt;
    for (const bn of banners) {
      if (bn.carrier) { bn.x = bn.carrier.x; bn.y = bn.carrier.y - 4; bn.carrier.revealT = Math.max(bn.carrier.revealT, 0.3);
        const home = banners[bn.carrier.team];
        if (Math.hypot(bn.carrier.x - home.hx, bn.carrier.y - home.hy) < 46) { // captured
          caps[bn.carrier.team]++; const t = bn.carrier.team; bn.carrier = null; bn.state = "home"; bn.x = bn.hx; bn.y = bn.hy;
          say(t === player.team ? "CAPTURED!" : "THEY CAPTURED", `${caps[0]} – ${caps[1]}`, t === player.team ? "#4fa3ff" : "#ff5c5c", 1.8);
          burst(home.hx, home.hy, t === 0 ? "#4fa3ff" : "#ff5c5c", 40); tone(t === player.team ? 880 : 260, 0.3, "triangle", 0.1);
          if (caps[t] >= BANNER_CAPS) return endMatch(t === player.team ? "win" : "loss");
        }
        continue;
      }
      if (bn.state === "dropped") { bn.dropT -= dt; if (bn.dropT <= 0) { bn.state = "home"; bn.x = bn.hx; bn.y = bn.hy; } }
      for (const o of brawlers) {
        if (!o.alive || Math.hypot(o.x - bn.x, o.y - bn.y) > 28) continue;
        if (o.team !== bn.team && !banners.some((q) => q.carrier === o)) { bn.carrier = o; bn.state = "carried"; tone(660, 0.12, "square", 0.06); if (o.team === player.team) say("YOU HAVE THEIR BANNER", "Carry it home!", "#ffd84f", 1.4); else say("THEY TOOK YOUR BANNER", "", "#ff5c5c", 1.2); break; }
        if (o.team === bn.team && bn.state === "dropped") { bn.state = "home"; bn.x = bn.hx; bn.y = bn.hy; tone(520, 0.1, "triangle", 0.06); break; }
      }
    }
    if (timeLeft <= 0) return endMatch(caps[player.team] > caps[1 - player.team] ? "win" : caps[player.team] < caps[1 - player.team] ? "loss" : "draw");
  } else if (mode === "totem") {
    timeLeft -= dt;
    const n = [0, 0]; for (const b of brawlers) if (b.alive && Math.hypot(b.x - totem.x, b.y - totem.y) < totem.r) n[b.team]++;
    totem.contested = n[0] > 0 && n[1] > 0; totem.owner = totem.contested ? -1 : n[0] ? 0 : n[1] ? 1 : -1;
    if (totem.owner >= 0) { const before = Math.floor(totem.meter[totem.owner] / 10); totem.meter[totem.owner] = Math.min(TOTEM_GOAL, totem.meter[totem.owner] + dt * (2.3 + 0.9 * (n[totem.owner] - 1)));
      if (Math.floor(totem.meter[totem.owner] / 10) !== before) tone(totem.owner === player.team ? 700 : 300, 0.06, "square", 0.04);
      if (totem.meter[totem.owner] >= TOTEM_GOAL) return endMatch(totem.owner === player.team ? "win" : "loss"); }
    if (timeLeft <= 0) { const a = totem.meter[player.team], c = totem.meter[1 - player.team]; return endMatch(a > c + 0.5 ? "win" : c > a + 0.5 ? "loss" : "draw"); }
  } else if (mode === "crystal") {
    mineT -= dt;
    if (mineT <= 0) { mineT = 6; spawnCrystal(map.pw / 2, map.ph / 2); }
    timeLeft -= dt;
    const tot = [0, 1].map((t) => brawlers.filter((b) => b.team === t).reduce((s, b) => s + b.crystals, 0));
    const leader = tot[0] >= 10 && tot[0] > tot[1] ? 0 : tot[1] >= 10 && tot[1] > tot[0] ? 1 : -1;
    if (leader !== countTeam) { countTeam = leader; countdown = 15; }
    if (leader >= 0) {
      const before = Math.ceil(countdown); countdown -= dt;
      if (Math.ceil(countdown) !== before) tone(leader === 0 ? 660 : 330, 0.1, "square", 0.06);
      if (countdown <= 0) return endMatch(leader === 0 ? "win" : "loss");
    }
    if (timeLeft <= 0) return endMatch(tot[0] > tot[1] ? "win" : tot[1] > tot[0] ? "loss" : "draw");
  } else {
    if (matchT > 20) gasR = Math.max(110, gasMax - (matchT - 20) * ((gasMax - 110) / 110));
    const alive = brawlers.filter((b) => b.alive);
    if (!player.alive || alive.length <= 1) return endMatch(player.alive ? "rank1" : "rank" + (alive.length + 1));
  }
  // camera
  cam.x += (player.x - cam.x) * Math.min(1, 8 * dt); cam.y += (player.y - cam.y) * Math.min(1, 8 * dt);
  cam.x = clamp(cam.x, Math.min(VW / 2, map.pw / 2), Math.max(map.pw - VW / 2, map.pw / 2));
  cam.y = clamp(cam.y, Math.min(VH / 2, map.ph / 2), Math.max(map.ph - VH / 2, map.ph / 2));
}
let superPressed = false;

function endMatch(result) {
  running = false;
  let trophies = 0, coins = 0, title = "", color = "";
  if (result === "win") { trophies = 8; coins = 40; title = "VICTORY!"; color = "#ffd84f"; save.wins++; }
  else if (result === "loss") { trophies = -4; coins = 15; title = "DEFEAT"; color = "#ff6b6b"; }
  else if (result === "draw") { coins = 20; title = "DRAW"; color = "#cfe0f5"; }
  else {
    const rank = parseInt(result.slice(4), 10);
    trophies = [10, 7, 4, 0, -2, -4][rank - 1]; coins = [60, 45, 30, 20, 12, 8][rank - 1];
    title = rank === 1 ? "WINNER!" : `RANK #${rank}`; color = rank === 1 ? "#ffd84f" : rank <= 3 ? "#7cf7a8" : "#ff9f6b";
    if (rank === 1) save.wins++;
  }
  coins = Math.round(coins * DIFFS[save.difficulty].coins);
  save.trophies = Math.max(0, save.trophies + trophies); save.coins += coins; persist();
  const r = $("result");
  r.querySelector("h2").textContent = title; r.querySelector("h2").style.color = color;
  $("rewards").innerHTML = `<span>🏆 ${trophies >= 0 ? "+" : ""}${trophies}</span><span>🪙 +${coins}</span><span>⚔ ${player.kills} KO${player.kills === 1 ? "" : "s"}</span>`;
  setTimeout(() => { hideAll(); r.hidden = false; tone(result === "loss" ? 220 : 660, 0.3, "triangle", 0.1); }, 900);
}

// ---------- drawing ----------
function rr(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function circle(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); }
const msg = { text: "", sub: "", color: "#fff", t: 0 };
function say(text, sub, color, t) { Object.assign(msg, { text, sub, color, t }); }

// Hero art: drawn with shapes, facing the viewer, weapon pointing along the aim.
function drawHero(c, id, x, y, aim, scale = 1, hop = 0, st) {
  if (window.PRHeroArt) { PRHeroArt.draw(c, id, x, y, aim, scale, hop, st); return; } // the cel-shaded cartoon fighters (heroart.js)
  c.save(); c.translate(x, y - hop); c.scale(scale, scale);
  const left = Math.cos(aim) < 0;
  const ball = (px, py, r, col) => { c.fillStyle = col; c.beginPath(); c.arc(px, py, r, 0, Math.PI * 2); c.fill(); };
  const weapon = (len, w, col, tip) => { c.save(); c.rotate(aim); c.fillStyle = col; c.beginPath(); c.roundRect(4, -w / 2, len, w, 3); c.fill(); if (tip) { c.fillStyle = tip; c.fillRect(4 + len - 4, -w / 2, 4, w); } c.restore(); };
  const eyes = (ex, ey, gap, r, col = "#1a1a1a") => { const lx = left ? -2 : 2; ball(ex - gap + lx, ey, r, col); ball(ex + gap + lx, ey, r, col); };
  if (id === "rex") {
    if (!left) weapon(26, 9, "#3a3f4a", "#ff8a3d");
    c.fillStyle = "#2f8f4e"; c.beginPath(); c.roundRect(-13, -2, 26, 22, 8); c.fill();
    c.fillStyle = "#1f6b38"; c.fillRect(-2, -2, 4, 22);
    ball(0, -12, 13, "#f1c27d");
    c.fillStyle = "#ff7a1a"; c.beginPath();
    for (let k = -2; k <= 2; k++) { c.moveTo(k * 6 - 5, -19); c.lineTo(k * 6, -33 + Math.abs(k) * 3); c.lineTo(k * 6 + 5, -19); }
    c.fill(); c.fillRect(-12, -24, 24, 6);
    eyes(0, -12, 5, 2.2);
    c.strokeStyle = "#7a3b1a"; c.lineWidth = 1.6; c.beginPath(); c.arc(left ? -1 : 1, -8, 4, 0.2, Math.PI - 0.2); c.stroke();
    if (left) weapon(26, 9, "#3a3f4a", "#ff8a3d");
  } else if (id === "nova") {
    c.fillStyle = "#e8f1f8"; c.beginPath(); c.roundRect(-12, -2, 24, 22, 8); c.fill();
    c.fillStyle = "#24c4d6"; c.fillRect(-12, 6, 24, 4);
    ball(0, -12, 14, "#ffffff");
    c.fillStyle = "#13202e"; c.beginPath(); c.ellipse(left ? -2 : 2, -11, 10, 7, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = "rgba(95,247,255,0.8)"; c.beginPath(); c.ellipse(left ? -5 : 5, -13, 3, 2, 0, 0, Math.PI * 2); c.fill();
    ball(0, -27, 3, "#24c4d6"); c.fillStyle = "#24c4d6"; c.fillRect(-1, -26, 2, 4);
    c.save(); c.rotate(aim); c.strokeStyle = "#5ff7ff"; c.lineWidth = 3; c.beginPath(); c.arc(14, 0, 14, -1.2, 1.2); c.stroke();
    c.strokeStyle = "rgba(255,255,255,0.8)"; c.lineWidth = 1; c.beginPath(); c.moveTo(14 + Math.cos(-1.2) * 14, Math.sin(-1.2) * 14); c.lineTo(14 + Math.cos(1.2) * 14, Math.sin(1.2) * 14); c.stroke(); c.restore();
  } else if (id === "gumbo") {
    ball(0, 2, 22, "#8c8f99"); ball(-8, -6, 7, "#9da0aa"); ball(9, 10, 6, "#7b7e88");
    ball(-12, 12, 4, "#6f9e5a"); ball(10, -10, 3.5, "#6f9e5a");
    eyes(0, -4, 7, 3.4, "#ffd84f");
    c.fillStyle = "#555861"; c.fillRect(-6, 6, 12, 3);
    const fx = Math.cos(aim) * 24, fy = Math.sin(aim) * 24;
    ball(fx, fy + 4, 9, "#9da0aa"); ball(-fx * 0.6, 10, 8, "#8c8f99");
  } else if (id === "pippa") {
    c.fillStyle = "#7b3fa0"; c.beginPath(); c.moveTo(-15, 22); c.lineTo(15, 22); c.lineTo(9, -2); c.lineTo(-9, -2); c.closePath(); c.fill();
    ball(0, -11, 12, "#ffdbac");
    c.fillStyle = "#e0463a"; for (const [px, py] of [[-12, -8], [12, -8], [-11, -2], [11, -2]]) ball(px, py, 5, "#e0463a");
    eyes(0, -11, 4.5, 2);
    c.fillStyle = "#5a2a7a"; c.beginPath(); c.moveTo(-17, -18); c.lineTo(17, -18); c.lineTo(left ? -8 : 8, -44); c.closePath(); c.fill();
    c.fillStyle = "#ffd84f"; c.fillRect(-12, -22, 24, 4);
    c.save(); c.rotate(aim); c.strokeStyle = "#8b5a2b"; c.lineWidth = 3; c.beginPath(); c.moveTo(6, 0); c.lineTo(26, 0); c.stroke();
    c.fillStyle = "rgba(200,140,255,0.7)"; c.beginPath(); c.arc(30, 0, 6, 0, 7); c.fill(); c.restore();
  } else if (id === "zip") {
    weapon(16, 7, "#4a5566", "#7cc8ff");
    ball(0, 2, 17, "#c9d3dc"); ball(0, 2, 13, "#dde5ec");
    c.fillStyle = "#1b2a3a"; c.beginPath(); c.roundRect(-11, -8, 22, 12, 6); c.fill();
    ball(left ? -3 : 3, -2, 4.5, "#7cc8ff"); ball(left ? -4 : 4, -3, 1.6, "#ffffff");
    c.strokeStyle = "#8a96a3"; c.lineWidth = 2; c.beginPath(); c.moveTo(0, -15); c.lineTo(0, -26); c.stroke(); ball(0, -27, 3.5, "#ff4f5a");
    ball(-16, 8, 4, "#8a96a3"); ball(16, 8, 4, "#8a96a3");
  }
  c.restore();
}

function drawMap() {
  const x0 = Math.max(0, Math.floor((cam.x - VW / 2) / T)), x1 = Math.min(map.W - 1, Math.floor((cam.x + VW / 2) / T));
  const y0 = Math.max(0, Math.floor((cam.y - VH / 2) / T)), y1 = Math.min(map.H - 1, Math.floor((cam.y + VH / 2) / T));
  const showdown = mode === "showdown", th = map.theme;
  const floorA = th.a, floorB = th.b;
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) { ctx.fillStyle = (tx + ty) % 2 ? floorA : floorB; ctx.fillRect(tx * T, ty * T, T, T); }
  StudioArt.surface(ctx,'sand',x0*T,y0*T,(x1-x0+1)*T,(y1-y0+1)*T);
  if(ArcQuality.q>0){
    for(let ty=y0;ty<=y1;ty++)for(let tx=x0;tx<=x1;tx++){
      if((tx*17+ty*23)%5)continue;
      const x=tx*T+T*.5,y=ty*T+T*.5;
      ctx.save();ctx.translate(x,y);ctx.rotate(Math.sin(matchT*1.8+ty)*.22);
      for(let i=-2;i<=2;i++){ctx.fillStyle=i%2?'#1e474836':'#fffcc44a';ctx.beginPath();ctx.ellipse(i*2,0,1.3,4+Math.sin(tx+i),i*.5,0,7);ctx.fill()}
      ctx.restore()
    }
  }
  if (!showdown) {
    ctx.fillStyle = "rgba(61,155,255,0.14)"; ctx.fillRect(0, map.ph - 4 * T, map.pw, 4 * T);
    ctx.fillStyle = "rgba(255,92,92,0.14)"; ctx.fillRect(0, 0, map.pw, 4 * T);
    if (mode === "totem") { // the totem: a carved stone post in a glowing ring that takes the holding team's colour
      const tc = totem.owner === 0 ? "79,163,255" : totem.owner === 1 ? "255,92,92" : totem.contested ? "255,216,79" : "255,255,255";
      ctx.fillStyle = `rgba(${tc},0.14)`; circle(totem.x, totem.y, totem.r); ctx.fill();
      ctx.setLineDash([12, 8]); ctx.lineDashOffset = -matchT * 30; ctx.strokeStyle = `rgba(${tc},0.85)`; ctx.lineWidth = 4; circle(totem.x, totem.y, totem.r); ctx.stroke(); ctx.setLineDash([]);
    }
    if (mode === "banner") for (const bn of banners) { // each base: a round pad marking where the banner stands
      const col = bn.team === 0 ? "79,163,255" : "255,92,92";
      ctx.fillStyle = `rgba(${col},0.22)`; circle(bn.hx, bn.hy, 46); ctx.fill(); ctx.strokeStyle = `rgba(${col},0.8)`; ctx.lineWidth = 3; circle(bn.hx, bn.hy, 46); ctx.stroke();
    }
    if (mode !== "crystal") { /* no crystal mine */ } else {
    // crystal mine
    const mx = map.pw / 2, my = map.ph / 2;
    ctx.fillStyle = "#5b4a6b"; circle(mx, my, 30); ctx.fill(); ctx.fillStyle = "#3a2e45"; circle(mx, my, 20); ctx.fill();
    ctx.fillStyle = "#c77dff"; for (let k = 0; k < 5; k++) { const a = k * 1.256 + matchT * 0.5; circle(mx + Math.cos(a) * 24, my + Math.sin(a) * 24, 4); ctx.fill(); }
    }
  }
  const t = performance.now() / 1000;
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
    const v = map.t[ty * map.W + tx], x = tx * T, y = ty * T;
    if (v === WATER) { const lagoon=ctx.createLinearGradient(x,y,x,y+T);lagoon.addColorStop(0,'#2394c1');lagoon.addColorStop(.76,'#41c4cc');lagoon.addColorStop(1,'#6cded7');ctx.fillStyle=lagoon;ctx.fillRect(x,y,T,T);
    for(let i=0;i<ArcQuality.q*2;i++){ctx.fillStyle='#c8ffff70';ctx.fillRect(x+T*.42+Math.sin(t*1.4+i*34+ty)*.33*T,y+(i+.5)*T/(ArcQuality.q*2),5,1)} ctx.strokeStyle = "rgba(255,255,255,0.35)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x + 22 + Math.sin(t + tx) * 6, y + 22, 8, 3.6, 5.8); ctx.stroke(); }
  }
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
    const v = map.t[ty * map.W + tx], x = tx * T, y = ty * T;
    if (v === WALL) {
      if(ArcQuality.q)StudioArt.pool(ctx,x+T*.69,y+T*.96,T*.97,T*.64,'#1122399e');
      ctx.fillStyle = th.side; ctx.fillRect(x, y + 8, T, T - 8 + 6);
      if(ArcQuality.q>1)StudioArt.polished(ctx,x,y+8,T,T-2);
      ctx.fillStyle = th.top; rr(x + 1, y - 6, T - 2, T, 6); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.12)"; ctx.fillRect(x + 6, y - 2, T - 12, 4);
    } else if (v === CRATE) {
      const hp = (map.crateHp.get(ty * map.W + tx) || 0) / 2400;
      ctx.fillStyle = "#8a5a2b"; ctx.fillRect(x + 3, y + 3, T - 6, T - 6);
      ctx.strokeStyle = "#5a3a1a"; ctx.lineWidth = 3; ctx.strokeRect(x + 4, y + 4, T - 8, T - 8);
      ctx.beginPath(); ctx.moveTo(x + 6, y + 6); ctx.lineTo(x + T - 6, y + T - 6); ctx.moveTo(x + T - 6, y + 6); ctx.lineTo(x + 6, y + T - 6); ctx.stroke();
      ctx.fillStyle = "#7cf7a8"; ctx.fillRect(x + 6, y - 6, (T - 12) * hp, 4);
    }
  }
}
// Bushes: every bush tile gets its own plant, grown once from a seed (its map and position) and cached as a sprite.
// Neighbouring bushes lean their leaves into each other so a patch reads as one thicket, not a stamp.
function shadeHex(hex, dl, dh = 0, ds = 0) { // shift a colour's lightness/hue/saturation
  const n = parseInt(hex.slice(1), 16); let r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0, sat = 0, l = (mx + mn) / 2;
  if (mx !== mn) { const d = mx - mn; sat = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; }
  h = (h + dh / 360 + 1) % 1; sat = clamp(sat + ds, 0, 1); l = clamp(l + dl, 0, 1);
  return `hsl(${(h * 360).toFixed(0)},${(sat * 100).toFixed(0)}%,${(l * 100).toFixed(0)}%)`;
}
function bushSprite(tx, ty) {
  const seed = ((map.name || "").split("").reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) | 0, 7) ^ (tx * 73856093) ^ (ty * 19349663)) | 0;
  const r = rng(seed), th = map.theme, PAD = 16, S = T + PAD * 2, K = 2;
  const cv = document.createElement("canvas"); cv.width = cv.height = S * K; const g = cv.getContext("2d"); g.scale(K, K); g.translate(PAD, PAD);
  const isB = (x, y) => x >= 0 && y >= 0 && x < map.W && y < map.H && map.t[y * map.W + x] === BUSH;
  const nb = { l: isB(tx - 1, ty), r: isB(tx + 1, ty), u: isB(tx, ty - 1), d: isB(tx, ty + 1) };
  const dry = th === THEMES.desert || th === THEMES.canyon, wet = th === THEMES.lake || th === THEMES.river, lush = th === THEMES.jungle;
  const kinds = dry ? ["leafy", "dry", "dry", "big"] : lush ? ["leafy", "fern", "fern", "big"] : wet ? ["leafy", "reed", "big", "leafy"] : ["leafy", "leafy", "big", "fern"];
  const kind = kinds[Math.floor(r() * kinds.length)];
  const dl = (r() - 0.5) * 0.12, dh = (r() - 0.5) * 18, ds = (r() - 0.5) * 0.15;
  const base = shadeHex(th.bush[0], dl, dh + (kind === "dry" ? 18 : 0), ds - (kind === "dry" ? 0.15 : 0));
  const top = shadeHex(th.bush[1], dl + 0.02, dh + (kind === "dry" ? 18 : 0), ds - (kind === "dry" ? 0.15 : 0));
  const dark = shadeHex(th.bush[0], dl - 0.16, dh, ds), hi = shadeHex(th.bush[1], dl + 0.16, dh - 6, ds);
  // the lobes: a random clump, pushed out toward neighbouring bushes so patches join up
  const lobes = [], n = (kind === "big" ? 4 : 5) + Math.floor(r() * 3);
  for (let k = 0; k < n; k++) {
    let x = 8 + r() * (T - 16), y = 10 + r() * (T - 18), rad = (kind === "big" ? 13 : 10) + r() * 6;
    if (k === 0) { x = T / 2 + (r() - 0.5) * 6; y = T / 2 + (r() - 0.5) * 6; rad += 3; }
    lobes.push([x, y, rad]);
  }
  if (nb.l) lobes.push([2 + r() * 4, T * (0.3 + r() * 0.4), 11 + r() * 4]); if (nb.r) lobes.push([T - 2 - r() * 4, T * (0.3 + r() * 0.4), 11 + r() * 4]);
  if (nb.u) lobes.push([T * (0.3 + r() * 0.4), 2 + r() * 4, 11 + r() * 4]); if (nb.d) lobes.push([T * (0.3 + r() * 0.4), T - 4 - r() * 3, 11 + r() * 4]);
  lobes.sort((a, b) => a[1] - b[1]);
  // ground shadow, then an outline pass, then each lobe cel-shaded (darker underside, light cap top-left)
  g.fillStyle = "rgba(20,30,10,0.22)"; g.beginPath(); g.ellipse(T / 2 + 3, T - 2, T * 0.55, 9, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = shadeHex(th.bush[0], dl - 0.24, dh, ds); for (const [x, y, rad] of lobes) { g.beginPath(); g.arc(x, y, rad + 1.8, 0, Math.PI * 2); g.fill(); }
  for (const [x, y, rad] of lobes) {
    g.fillStyle = base; g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
    g.save(); g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.clip();
    g.fillStyle = dark; g.beginPath(); g.arc(x + rad * 0.35, y + rad * 0.45, rad * 0.95, 0, Math.PI * 2); g.fill();
    g.fillStyle = base; g.beginPath(); g.arc(x - rad * 0.12, y - rad * 0.12, rad * 0.86, 0, Math.PI * 2); g.fill();
    g.fillStyle = top; g.beginPath(); g.arc(x - rad * 0.3, y - rad * 0.35, rad * 0.55, 0, Math.PI * 2); g.fill();
    g.restore();
  }
  // leaf marks scattered over it, each pointing its own way
  const leaves = 10 + Math.floor(r() * 10);
  for (let k = 0; k < leaves; k++) {
    const [x, y, rad] = lobes[Math.floor(r() * lobes.length)], a = r() * Math.PI * 2, d = r() * rad * 0.8, lx = x + Math.cos(a) * d, ly = y + Math.sin(a) * d;
    g.save(); g.translate(lx, ly); g.rotate(r() * Math.PI * 2);
    if (kind === "fern" || kind === "reed") { g.strokeStyle = r() < 0.5 ? hi : dark; g.lineWidth = 1.4; g.beginPath(); g.moveTo(-5, 0); g.quadraticCurveTo(0, -2.5, 6, 0); g.stroke(); }
    else { g.fillStyle = r() < 0.55 ? hi : dark; g.beginPath(); g.ellipse(0, 0, 3.2 + r() * 1.5, 1.4, 0, 0, Math.PI * 2); g.fill(); }
    g.restore();
  }
  // what makes it this bush: dry twigs, tall reeds or fern fronds poking out
  if (kind === "dry") {
    g.strokeStyle = "#7a5a3a"; g.lineWidth = 1.3;
    for (let k = 0; k < 4 + Math.floor(r() * 3); k++) { const x = 8 + r() * (T - 16), y = 6 + r() * (T - 14), a = -Math.PI / 2 + (r() - 0.5) * 1.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 9, y + Math.sin(a) * 9); g.lineTo(x + Math.cos(a) * 9 + 3, y + Math.sin(a) * 9 - 3); g.stroke(); }
  } else if (kind === "reed" || kind === "fern") {
    for (let k = 0; k < 5 + Math.floor(r() * 4); k++) { const x = 6 + r() * (T - 12), y = 8 + r() * (T - 14), h = 10 + r() * 10, bend = (r() - 0.5) * 8;
      g.strokeStyle = shadeHex(th.bush[0], dl - 0.08, dh, ds); g.lineWidth = 2.6; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + bend * 0.4, y - h * 0.6, x + bend, y - h); g.stroke();
      g.strokeStyle = hi; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + bend * 0.4, y - h * 0.6, x + bend, y - h); g.stroke();
      if (kind === "reed" && r() < 0.5) { g.fillStyle = "#7a5230"; g.beginPath(); g.ellipse(x + bend, y - h - 2, 1.6, 3.4, bend * 0.03, 0, Math.PI * 2); g.fill(); } }
  }
  return { cv, S, PAD, ph: r() * 6.28, amp: 0.02 + r() * 0.025 };
}
function drawBushes() {
  const x0 = Math.max(0, Math.floor((cam.x - VW / 2) / T)), x1 = Math.min(map.W - 1, Math.floor((cam.x + VW / 2) / T));
  const y0 = Math.max(0, Math.floor((cam.y - VH / 2) / T)), y1 = Math.min(map.H - 1, Math.floor((cam.y + VH / 2) / T));
  const pin = player.alive && inBush(player), now = performance.now() / 1000;
  if (!map.bushArt) map.bushArt = new Map();
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
    const k = ty * map.W + tx; if (map.t[k] !== BUSH) continue;
    let art = map.bushArt.get(k); if (!art) { art = bushSprite(tx, ty); map.bushArt.set(k, art); }
    const x = tx * T, y = ty * T, cx = x + T / 2, near = pin && Math.hypot(player.x - cx, player.y - (y + T / 2)) < 110;
    // it rustles harder when someone is pushing through it
    let rustle = 0; for (const b of brawlers) if (b.alive && Math.abs(b.x - cx) < T * 0.7 && Math.abs(b.y - (y + T / 2)) < T * 0.7) rustle = Math.max(rustle, Math.min(1, Math.hypot(b.vx || 0, b.vy || 0) / 150));
    const sway = Math.sin(now * 1.4 + art.ph) * art.amp + Math.sin(now * 14 + art.ph) * 0.07 * rustle;
    ctx.globalAlpha = near ? 0.45 : 1;
    ctx.save(); ctx.translate(cx, y + T); ctx.rotate(sway); ctx.drawImage(art.cv, -T / 2 - art.PAD, -T - art.PAD, art.S, art.S); ctx.restore();
    ctx.globalAlpha = 1;
  }
}

function drawBrawler(b) {
  const ally = b.team === player.team, hidden = inBush(b) && b.revealT <= 0;
  if(ArcQuality.q>0)StudioArt.pool(ctx,b.x+2,b.y+20,38,16,ally?'#34baff91':'#ff554780');
  ctx.globalAlpha = ally && hidden ? 0.55 : 1;
  ctx.fillStyle = "rgba(0,0,0,0.25)"; ctx.beginPath(); ctx.ellipse(b.x, b.y + 20, 20, 8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = b === player ? "#7cf7a8" : ally ? "#4fa3ff" : "#ff5c5c"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(b.x, b.y + 20, 22, 9, 0, 0, Math.PI * 2); ctx.stroke();
  drawHero(ctx, b.hero, b.x, b.y, b.aim, 1, b.hop || 0, { t: matchT + (b.sx || 0) * 0.01, moving: Math.hypot(b.vx || 0, b.vy || 0) > 25, vx: b.vx || 0, attack: matchT - (b.lastShot ?? -9), hurt: matchT - b.lastHurt, super: matchT - (b.lastSuper ?? -9) });
  if (b.stunT > 0) { ctx.fillStyle = "#ffe14a"; for (let k = 0; k < 3; k++) { const a = matchT * 6 + k * 2.1; circle(b.x + Math.cos(a) * 16, b.y - 44 + Math.sin(a) * 4, 3); ctx.fill(); } }
  if (b.dash && b.dash.t > 0) { ctx.strokeStyle = "rgba(124,200,255,0.8)"; ctx.lineWidth = 3; circle(b.x, b.y, 26); ctx.stroke(); }
  // name, health, gems
  const w = 54, y = b.y - 52 - (b.hop || 0);
  ctx.fillStyle = "rgba(0,0,0,0.55)"; rr(b.x - w / 2 - 2, y - 2, w + 4, 10, 4); ctx.fill();
  ctx.fillStyle = b === player ? "#7cf7a8" : ally ? "#4fa3ff" : "#ff5c5c"; rr(b.x - w / 2, y, w * Math.max(0, b.hp / b.maxHp), 6, 3); ctx.fill();
  ctx.font = "800 11px 'Trebuchet MS', sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
  ctx.lineWidth = 3; ctx.strokeStyle = "rgba(0,0,0,0.7)"; ctx.strokeText(b.name, b.x, y - 5); ctx.fillStyle = "#fff"; ctx.fillText(b.name, b.x, y - 5);
  if (mode === "crystal" && b.crystals > 0) { ctx.fillStyle = "#c77dff"; ctx.fillText(`◆ ${b.crystals}`, b.x + 40, y + 6); }
  if (mode === "showdown" && b.cubes > 0) { ctx.fillStyle = "#7cf7a8"; ctx.fillText(`■ ${b.cubes}`, b.x + 40, y + 6); }
  if (b === player) {
    for (let k = 0; k < 3; k++) {
      ctx.fillStyle = "rgba(0,0,0,0.5)"; rr(b.x - 27 + k * 18, b.y + 32, 16, 6, 3); ctx.fill();
      ctx.fillStyle = "#ffa43a"; rr(b.x - 27 + k * 18, b.y + 32, 16 * clamp(b.ammo - k, 0, 1), 6, 3); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function drawAim() {
  if (!player.alive || player.leap) return;
  const def = player.atk, a = player.aim, wmx = mouse.x - VW / 2 + cam.x, wmy = mouse.y - VH / 2 + cam.y;
  ctx.save(); ctx.translate(player.x, player.y); ctx.rotate(a);
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  if (def.kind === "spread") { ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, def.range, -def.spread / 2, def.spread / 2); ctx.closePath(); ctx.fill(); }
  else if (def.kind === "punch") { ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, def.range, -def.arc / 2, def.arc / 2); ctx.closePath(); ctx.fill(); }
  else if (def.kind === "lob") { ctx.restore(); ctx.save(); const d = Math.min(Math.hypot(wmx - player.x, wmy - player.y), def.range); circle(player.x + Math.cos(a) * d, player.y + Math.sin(a) * d, def.radius); ctx.fill(); }
  else { ctx.fillRect(0, -6, def.range, 12); }
  ctx.restore();
  if (player.superCharge >= 1) { ctx.strokeStyle = "rgba(255,216,79,0.8)"; ctx.lineWidth = 3; ctx.setLineDash([6, 6]); circle(player.x, player.y + 20, 30); ctx.stroke(); ctx.setLineDash([]); }
}

function drawWorld() {
  ctx.save();
  const sx = shake > 0 ? (Math.random() - 0.5) * 10 * shake : 0, sy = shake > 0 ? (Math.random() - 0.5) * 10 * shake : 0;
  ctx.translate(VW / 2 - cam.x + sx, VH / 2 - cam.y + sy);
  ctx.fillStyle = "#2a2f45"; ctx.fillRect(cam.x - VW, cam.y - VH, VW * 2, VH * 2);
  drawMap();
  for (const z of zones) {
    ctx.fillStyle = `rgba(199,125,255,${0.18 + 0.1 * Math.sin(matchT * 8)})`; circle(z.x, z.y, z.r); ctx.fill();
    ctx.strokeStyle = "rgba(225,180,255,0.7)"; ctx.lineWidth = 2; circle(z.x, z.y, z.r); ctx.stroke();
    for (let k = 0; k < 6; k++) { const a = matchT * 2 + k; ctx.fillStyle = "rgba(240,210,255,0.6)"; circle(z.x + Math.cos(a) * z.r * 0.6, z.y + Math.sin(a * 1.3) * z.r * 0.6, 6); ctx.fill(); }
  }
  for (const c of crystals) {
    ctx.save(); ctx.translate(c.x, c.y + Math.sin(matchT * 4 + c.x) * 2);
    ctx.fillStyle = "#c77dff"; ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(8, 0); ctx.lineTo(0, 11); ctx.lineTo(-8, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#f0d8ff"; ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(3, -2); ctx.lineTo(-3, -2); ctx.closePath(); ctx.fill(); ctx.restore();
  }
  for (const c of cubes) {
    ctx.fillStyle = "#3fbf6f"; rr(c.x - 10, c.y - 10, 20, 20, 4); ctx.fill(); ctx.fillStyle = "#9dffc2"; rr(c.x - 6, c.y - 8, 12, 6, 2); ctx.fill();
  }
  drawAim();
  const drawTotem = () => { // a carved two-headed stone totem; its eyes and gem take the colour of whoever holds it
    const X = totem.x, Y = totem.y, col = totem.owner === 0 ? "#4fa3ff" : totem.owner === 1 ? "#ff5c5c" : totem.contested ? "#ffd84f" : "#d8d2c4";
    const lit = totem.owner >= 0 || (totem.contested && Math.sin(matchT * 18) > 0), ink = "#2a2230", stone = "#a39a8f", side = "#7c7369", top = "#c4bcb0";
    ctx.fillStyle = "rgba(0,0,0,0.28)"; ctx.beginPath(); ctx.ellipse(X + 4, Y + 18, 30, 10, 0, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 2.5; ctx.strokeStyle = ink; ctx.lineJoin = "round";
    ctx.fillStyle = side; ctx.beginPath(); ctx.ellipse(X, Y + 12, 27, 10, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); // plinth
    ctx.fillStyle = top; ctx.beginPath(); ctx.ellipse(X, Y + 8, 25, 8, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    const block = (y0, y1, w, wings) => {
      if (wings) for (const sd of [-1, 1]) { ctx.fillStyle = sd < 0 ? stone : side; ctx.beginPath(); ctx.moveTo(X + sd * w, y0 + 4); ctx.lineTo(X + sd * (w + 15), y0 - 4); ctx.lineTo(X + sd * (w + 11), y0 + 10); ctx.lineTo(X + sd * w, y0 + 16); ctx.closePath(); ctx.fill(); ctx.stroke(); }
      ctx.fillStyle = stone; rr(X - w, y0, w * 2, y1 - y0, 5); ctx.fill();
      ctx.save(); rr(X - w, y0, w * 2, y1 - y0, 5); ctx.clip(); ctx.fillStyle = side; ctx.fillRect(X + w * 0.45, y0, w, y1 - y0); ctx.fillStyle = "rgba(255,255,255,0.18)"; ctx.fillRect(X - w, y0, w * 2, 3); ctx.restore();
      rr(X - w, y0, w * 2, y1 - y0, 5); ctx.stroke();
      const ey = y0 + (y1 - y0) * 0.36, mw = w * 0.55; // carved brow, glowing eyes and a toothy mouth
      ctx.strokeStyle = "#5a5149"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(X - w + 4, ey - 6); ctx.lineTo(X - 2, ey - 2); ctx.moveTo(X + 2, ey - 2); ctx.lineTo(X + w - 4, ey - 6); ctx.stroke();
      ctx.save(); if (lit) { ctx.shadowColor = col; ctx.shadowBlur = 12 + Math.sin(matchT * 5) * 3; } ctx.fillStyle = lit ? col : "#3a3236";
      for (const sd of [-1, 1]) { ctx.beginPath(); ctx.ellipse(X + sd * w * 0.42, ey + 1, 3.6, 2.6, 0, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
      const my = y0 + (y1 - y0) * 0.7; ctx.fillStyle = "#3a3236"; rr(X - mw, my - 3.5, mw * 2, 7, 2.5); ctx.fill();
      ctx.fillStyle = "#e9e3d6"; for (let k = 0; k < 4; k++) ctx.fillRect(X - mw + 1.5 + k * (mw * 2 - 3) / 4, my - 3.5, (mw * 2 - 3) / 4 - 1.5, 3);
      ctx.strokeStyle = ink; ctx.lineWidth = 2.5;
    };
    block(Y - 22, Y + 8, 16, false);
    block(Y - 50, Y - 22, 14, true);
    const gy = Y - 64 + Math.sin(matchT * 2.4) * 3; // the floating gem
    ctx.save(); if (lit) { ctx.shadowColor = col; ctx.shadowBlur = 16; }
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(X, gy - 9); ctx.lineTo(X + 7, gy); ctx.lineTo(X, gy + 9); ctx.lineTo(X - 7, gy); ctx.closePath(); ctx.fill(); ctx.restore();
    ctx.strokeStyle = ink; ctx.lineWidth = 2; ctx.stroke(); ctx.fillStyle = "rgba(255,255,255,0.55)"; ctx.beginPath(); ctx.moveTo(X, gy - 9); ctx.lineTo(X - 7, gy); ctx.lineTo(X - 1, gy); ctx.closePath(); ctx.fill();
  };
  const drawBanner = (bn, x, base, topY) => { // a pole with a swallow-tail banner in the team colour
    const col = bn.team === 0 ? "#4fa3ff" : "#ff5c5c", wv = Math.sin(matchT * 6 + bn.team) * 3, y = topY + 34;
    ctx.strokeStyle = "#2a1f18"; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x, base); ctx.lineTo(x, topY); ctx.stroke();
    ctx.strokeStyle = "#d9c7a8"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, base); ctx.lineTo(x, topY); ctx.stroke();
    ctx.fillStyle = col; ctx.strokeStyle = "#1c1428"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x + 1, y - 33); ctx.quadraticCurveTo(x + 16, y - 33 + wv, x + 30, y - 31 + wv); ctx.lineTo(x + 22, y - 23 + wv * 0.6); ctx.lineTo(x + 30, y - 15 + wv); ctx.quadraticCurveTo(x + 16, y - 17 + wv, x + 1, y - 15); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#ffffff"; circle(x + 12, y - 24 + wv * 0.5, 3.4); ctx.fill();
    ctx.fillStyle = "#ffd84f"; circle(x, topY - 2, 3.2); ctx.fill();
  };
  for (const bn of banners) { // banners standing on the ground; carried ones are drawn over their carrier below
    if (bn.carrier) continue;
    ctx.fillStyle = "rgba(0,0,0,0.25)"; ctx.beginPath(); ctx.ellipse(bn.x, bn.y + 16, 12, 5, 0, 0, Math.PI * 2); ctx.fill();
    drawBanner(bn, bn.x, bn.y + 16, bn.y - 34);
    if (bn.state === "dropped") { ctx.fillStyle = "#fff"; ctx.font = "800 11px 'Trebuchet MS', sans-serif"; ctx.textAlign = "center"; ctx.fillText(Math.ceil(bn.dropT) + "s", bn.x, bn.y + 30); }
  }
  const order = brawlers.filter((b) => b.alive && visibleTo(player, b)).sort((a, b) => a.y - b.y);
  let totemDone = mode !== "totem"; // the post is depth-sorted with the fighters so it never hides behind whoever stands on it
  for (const b of order) { if (!totemDone && b.y > totem.y + 4) { drawTotem(); totemDone = true; } drawBrawler(b); }
  if (!totemDone) drawTotem();
  for (const bn of banners) if (bn.carrier && bn.carrier.alive && visibleTo(player, bn.carrier)) { const c = bn.carrier, h = c.hop || 0; drawBanner(bn, c.x - 34, c.y + 6 - h, c.y - 94 - h); }
  for (const s of shots) {
    if (s.lob) {
      const danger = s.team !== player.team;
      ctx.fillStyle = danger ? "rgba(255,59,59,0.22)" : "rgba(79,163,255,0.18)"; circle(s.tx, s.ty, s.radius); ctx.fill();
      ctx.strokeStyle = danger ? "#ff3b3b" : "#4fa3ff"; ctx.lineWidth = 3; ctx.setLineDash([8, 6]); circle(s.tx, s.ty, s.radius); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = "rgba(0,0,0,0.3)"; circle(s.x, s.y, 9); ctx.fill();
      ctx.save(); ctx.shadowColor = "#c77dff"; ctx.shadowBlur = 14; ctx.fillStyle = "#c77dff"; circle(s.x, s.y - s.h, 12); ctx.fill(); ctx.restore();
      ctx.strokeStyle = danger ? "#ff3b3b" : "#4fa3ff"; ctx.lineWidth = 3; circle(s.x, s.y - s.h, 13); ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,0.8)"; circle(s.x - 4, s.y - s.h - 4, 4); ctx.fill();
      continue;
    }
    const mine = s.team === player.team, rim = s.owner === player ? "#7cf7a8" : mine ? "#4fa3ff" : "#ff3b3b";
    const n = Math.hypot(s.vx, s.vy) || 1, tl = Math.min(s.trav, s.super ? 70 : 46), tx = s.x - (s.vx / n) * tl, ty = s.y - (s.vy / n) * tl;
    const r = s.r + 3;
    if (!Number.isFinite(tx + ty + s.x + s.y)) continue;
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(10,10,25,0.55)"; ctx.lineWidth = r * 2 + 4; ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(s.x, s.y); ctx.stroke();
    const g = ctx.createLinearGradient(tx, ty, s.x, s.y); g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(1, s.color);
    ctx.strokeStyle = g; ctx.lineWidth = r * 2; ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(s.x, s.y); ctx.stroke();
    ctx.save(); ctx.shadowColor = s.color; ctx.shadowBlur = 16;
    ctx.fillStyle = s.color; circle(s.x, s.y, r + 1); ctx.fill(); ctx.restore();
    ctx.strokeStyle = rim; ctx.lineWidth = 3; circle(s.x, s.y, r + 1.5); ctx.stroke();
    ctx.fillStyle = "#ffffff"; circle(s.x, s.y, r * 0.5); ctx.fill();
  }
  drawBushes();
  for (const p of parts) {
    const k = p.t / p.life;
    if (p.kind === "dot") { ctx.globalAlpha = k; ctx.fillStyle = p.color; circle(p.x, p.y, p.s); ctx.fill(); }
    else if (p.kind === "ring") { ctx.globalAlpha = k; ctx.strokeStyle = p.color; ctx.lineWidth = 4; circle(p.x, p.y, p.r * (1.2 - k * 0.6)); ctx.stroke(); }
    else if (p.kind === "swipe") { ctx.globalAlpha = k * 0.85; ctx.fillStyle = "#fff6d0"; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.arc(p.x, p.y, p.r, p.a - p.arc / 2, p.a + p.arc / 2); ctx.closePath(); ctx.fill(); }
  }
  ctx.globalAlpha = 1;
  if (mode === "showdown") {
    ctx.save(); ctx.beginPath(); ctx.rect(cam.x - VW, cam.y - VH, VW * 2, VH * 2); ctx.arc(map.pw / 2, map.ph / 2, gasR, 0, Math.PI * 2, true);
    ctx.fillStyle = "rgba(60,200,90,0.35)"; ctx.fill("evenodd"); ctx.restore();
    ctx.strokeStyle = "rgba(120,255,150,0.8)"; ctx.lineWidth = 4; circle(map.pw / 2, map.ph / 2, gasR); ctx.stroke();
  }
  ctx.font = "900 15px 'Trebuchet MS', sans-serif"; ctx.textAlign = "center";
  for (const n of numbers) { ctx.globalAlpha = Math.min(1, n.t * 2); ctx.lineWidth = 3; ctx.strokeStyle = "rgba(0,0,0,0.7)"; ctx.strokeText(n.text, n.x, n.y); ctx.fillStyle = n.color; ctx.fillText(n.text, n.x, n.y); }
  ctx.globalAlpha = 1;
  ctx.restore();
}

function drawHud() {
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  if (mode === "crystal") {
    const tot = [0, 1].map((t) => brawlers.filter((b) => b.team === t).reduce((s, b) => s + b.crystals, 0));
    ctx.fillStyle = "rgba(10,12,30,0.7)"; rr(VW / 2 - 150, 8, 300, 46, 14); ctx.fill();
    ctx.font = "900 26px 'Trebuchet MS', sans-serif";
    ctx.fillStyle = "#4fa3ff"; ctx.fillText(`◆ ${tot[0]}`, VW / 2 - 90, 32);
    ctx.fillStyle = "#ff5c5c"; ctx.fillText(`${tot[1]} ◆`, VW / 2 + 90, 32);
    const t = Math.max(0, Math.ceil(timeLeft));
    ctx.fillStyle = "#fff"; ctx.font = "800 17px 'Trebuchet MS', sans-serif"; ctx.fillText(`${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`, VW / 2, 32);
    if (countTeam >= 0) {
      ctx.font = "900 34px 'Trebuchet MS', sans-serif"; ctx.lineWidth = 6; ctx.strokeStyle = "rgba(0,0,0,0.6)";
      const s = `${countTeam === 0 ? "YOUR TEAM" : "ENEMIES"} WIN IN ${Math.ceil(countdown)}`;
      ctx.strokeText(s, VW / 2, 86); ctx.fillStyle = countTeam === 0 ? "#4fa3ff" : "#ff5c5c"; ctx.fillText(s, VW / 2, 86);
    }
  } else if (mode === "banner" || mode === "totem") {
    const outlined = (txt, x, y) => { ctx.save(); ctx.lineWidth = 5; ctx.strokeStyle = "rgba(14,10,30,0.85)"; ctx.lineJoin = "round"; ctx.strokeText(txt, x, y); ctx.restore(); ctx.fillText(txt, x, y); };
    const t = Math.max(0, Math.ceil(timeLeft)), clock = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
    ctx.fillStyle = "rgba(10,12,30,0.7)"; rr(VW / 2 - 170, 8, 340, 50, 14); ctx.fill();
    if (mode === "banner") {
      ctx.font = "900 24px 'Trebuchet MS', sans-serif";
      ctx.fillStyle = "#4fa3ff"; ctx.fillText(`⚑ ${caps[0]}`, VW / 2 - 100, 33); ctx.fillStyle = "#ff5c5c"; ctx.fillText(`${caps[1]} ⚑`, VW / 2 + 100, 33);
      ctx.fillStyle = "#fff"; ctx.font = "800 15px 'Trebuchet MS', sans-serif"; ctx.fillText(clock, VW / 2, 26); ctx.font = "700 11px 'Trebuchet MS', sans-serif"; ctx.fillText(`first to ${BANNER_CAPS}`, VW / 2, 44);
      const carried = banners[1 - player.team].carrier;
      if (carried && carried.team === player.team) { ctx.font = "900 18px 'Trebuchet MS', sans-serif"; ctx.fillStyle = "#ffd84f"; outlined(carried === player ? "You have their banner: get it home!" : `${carried.name} has their banner: cover them!`, VW / 2, 80); }
      else if (banners[player.team].carrier) { ctx.font = "900 18px 'Trebuchet MS', sans-serif"; ctx.fillStyle = "#ff8a5b"; outlined("They have your banner: stop them!", VW / 2, 80); }
    } else {
      for (const tm of [0, 1]) { const x0 = tm === 0 ? VW / 2 - 160 : VW / 2 + 40, w = 120, k = totem.meter[tm] / TOTEM_GOAL;
        ctx.fillStyle = "rgba(255,255,255,0.15)"; rr(x0, 22, w, 14, 7); ctx.fill(); ctx.fillStyle = tm === 0 ? "#4fa3ff" : "#ff5c5c"; rr(tm === 0 ? x0 + w * (1 - k) : x0, 22, w * k, 14, 7); ctx.fill();
        ctx.fillStyle = "#fff"; ctx.font = "800 11px 'Trebuchet MS', sans-serif"; ctx.fillText(`${Math.floor(totem.meter[tm])}%`, x0 + w / 2, 47); }
      ctx.fillStyle = "#fff"; ctx.font = "800 15px 'Trebuchet MS', sans-serif"; ctx.fillText(clock, VW / 2, 30);
      const st = totem.contested ? "CONTESTED" : totem.owner === player.team ? "YOUR TEAM HOLDS IT" : totem.owner >= 0 ? "THEY HOLD IT" : "";
      if (st) { ctx.font = "900 17px 'Trebuchet MS', sans-serif"; ctx.fillStyle = totem.contested ? "#ffd84f" : totem.owner === player.team ? "#4fa3ff" : "#ff5c5c"; outlined(st, VW / 2, 80); }
    }
  } else {
    const alive = brawlers.filter((b) => b.alive).length;
    ctx.fillStyle = "rgba(10,12,30,0.7)"; rr(VW / 2 - 110, 8, 220, 40, 14); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.font = "900 20px 'Trebuchet MS', sans-serif"; ctx.fillText(`👤 ${alive} left   ■ ${player.cubes}`, VW / 2, 28);
  }
  // super button
  const sx = VW - 70, sy = VH - 70, ch = player.superCharge;
  ctx.fillStyle = "rgba(10,12,30,0.7)"; circle(sx, sy, 44); ctx.fill();
  ctx.strokeStyle = ch >= 1 ? "#ffd84f" : "rgba(255,216,79,0.5)"; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.arc(sx, sy, 38, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ch); ctx.stroke();
  ctx.fillStyle = ch >= 1 ? "#ffd84f" : "rgba(255,255,255,0.6)"; ctx.font = "900 13px 'Trebuchet MS', sans-serif"; ctx.fillText("SUPER", sx, sy - 6);
  ctx.font = "700 10px 'Trebuchet MS', sans-serif"; ctx.fillText(ch >= 1 ? "Right click / E" : `${Math.floor(ch * 100)}%`, sx, sy + 10);
  ctx.textAlign = "left"; ctx.font = "800 13px 'Trebuchet MS', sans-serif"; ctx.fillStyle = "#fff";
  ctx.fillText(`${player.H.name} · ${player.atk.name} · ${player.H.super.name}`, 14, VH - 20);
  ctx.fillStyle = "rgba(255,255,255,0.6)"; ctx.font = "12px 'Trebuchet MS', sans-serif";
  ctx.fillText("WASD move · mouse aim · click attack · right click / E super · Esc menu", 14, VH - 40);
  // kill feed
  ctx.textAlign = "right"; ctx.font = "800 12px 'Trebuchet MS', sans-serif";
  feed.forEach((f, k) => { ctx.fillStyle = "rgba(10,12,30,0.65)"; const w = ctx.measureText(f.text).width + 16; rr(VW - 12 - w, 62 + k * 22, w, 18, 6); ctx.fill(); ctx.fillStyle = f.mine ? "#ffd84f" : "#fff"; ctx.fillText(f.text, VW - 20, 72 + k * 22); });
  if (!player.alive && isTeamMode()) {
    ctx.textAlign = "center"; ctx.font = "900 28px 'Trebuchet MS', sans-serif"; ctx.lineWidth = 6; ctx.strokeStyle = "rgba(0,0,0,0.6)";
    const s = `Respawning in ${Math.ceil(player.respawnT)}…`; ctx.strokeText(s, VW / 2, VH / 2); ctx.fillStyle = "#fff"; ctx.fillText(s, VW / 2, VH / 2);
  }
  if (msg.t > 0) {
    ctx.globalAlpha = Math.min(1, msg.t * 2); ctx.textAlign = "center";
    ctx.font = "italic 900 50px 'Trebuchet MS', sans-serif"; ctx.lineWidth = 8; ctx.strokeStyle = "rgba(20,10,40,0.8)";
    ctx.strokeText(msg.text, VW / 2, VH / 2 - 60); ctx.fillStyle = msg.color; ctx.fillText(msg.text, VW / 2, VH / 2 - 60);
    ctx.font = "800 18px 'Trebuchet MS', sans-serif"; ctx.lineWidth = 5; ctx.strokeText(msg.sub, VW / 2, VH / 2 - 22); ctx.fillStyle = "#fff"; ctx.fillText(msg.sub, VW / 2, VH / 2 - 22);
    ctx.globalAlpha = 1;
  }
  // crosshair
  ctx.strokeStyle = "rgba(255,255,255,0.9)"; ctx.lineWidth = 2; circle(mouse.x, mouse.y, 9); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(mouse.x - 14, mouse.y); ctx.lineTo(mouse.x - 5, mouse.y); ctx.moveTo(mouse.x + 5, mouse.y); ctx.lineTo(mouse.x + 14, mouse.y);
  ctx.moveTo(mouse.x, mouse.y - 14); ctx.lineTo(mouse.x, mouse.y - 5); ctx.moveTo(mouse.x, mouse.y + 5); ctx.lineTo(mouse.x, mouse.y + 14); ctx.stroke();
}

// ---------- sound ----------
let audio = null, muted = false;
function tone(freq, dur, type, vol, slideTo) { // shared engine voice: click-free, warmer, filtered
  if (!audio || muted) return;
  if (audio.state === 'suspended') audio.resume();
  window.SFXEngine.tone(audio, null, freq, dur, type, vol, slideTo);
}

// ---------- menus ----------
function hideAll() { for (const id of ["home", "heroes", "result", "pause"]) $(id).hidden = true; }
function heroCard(id, size) {
  const c = document.createElement("canvas"); c.width = size * 2; c.height = size * 2; c.style.width = c.style.height = size + "px";
  const g = c.getContext("2d"); g.scale(2, 2);
  const grd = g.createRadialGradient(size / 2, size * 0.45, 4, size / 2, size / 2, size * 0.7); grd.addColorStop(0, "#5b6bd6"); grd.addColorStop(1, "#1e2350");
  g.fillStyle = grd; g.fillRect(0, 0, size, size);
  drawHero(g, id, size / 2, size * 0.6, -0.3, size / 70, 0, { t: 1.3, mood: "happy" });
  return c;
}
function renderOptions() {
  document.querySelectorAll("[data-diff]").forEach((b) => b.classList.toggle("on", Number(b.dataset.diff) === save.difficulty));
  $("diffFill").style.width = `${((save.difficulty + 1) / DIFFS.length) * 100}%`;
  $("diffFill").style.background = ["#7cf7a8", "#ffd84f", "#ff9f1c", "#ff3b3b"][save.difficulty];
  $("diffNote").textContent = `${DIFFS[save.difficulty].name} bots · coin rewards ×${DIFFS[save.difficulty].coins}`;
  for (const [id, m, key] of [["mapCrystal", "crystal", "mapCrystal"], ["mapShowdown", "showdown", "mapShowdown"], ["mapBanner", "crystal", "mapBanner"], ["mapTotem", "crystal", "mapTotem"]]) {
    const sel = $(id);
    if (!sel.options.length) {
      sel.add(new Option("Random map", "random"));
      for (const n of Object.keys(MAPS[m])) sel.add(new Option(n, n));
      sel.onchange = () => { save[key] = sel.value; persist(); };
    }
    sel.value = save[key];
  }
}
document.querySelectorAll("[data-diff]").forEach((b) => b.addEventListener("click", () => { save.difficulty = Number(b.dataset.diff); persist(); renderOptions(); }));
function showHome() {
  hideAll();
  renderOptions();
  $("trophies").textContent = save.trophies; $("coins").textContent = save.coins;
  const H = HEROES[save.selected];
  const slot = $("homeHero"); slot.innerHTML = ""; slot.append(heroCard(save.selected, 150));
  $("homeName").textContent = H.name; $("homeRole").textContent = `${(save.weapons[save.selected] === 1 && H.alt ? H.alt : H.attack).name} · Super: ${H.super.name}`;
  $("home").hidden = false;
}
function showHeroes() {
  hideAll();
  const grid = $("heroGrid"); grid.innerHTML = "";
  for (const id of HERO_IDS) {
    const H = HEROES[id], owned = save.unlocked.includes(id);
    const card = document.createElement("div"); card.className = "card" + (save.selected === id ? " on" : "") + (owned ? "" : " locked");
    card.append(heroCard(id, 96));
    const info = document.createElement("div"); info.className = "info";
    info.innerHTML = `<b>${H.name}</b><span>${H.role}</span><small>${H.blurb}</small><small>❤ ${H.hp} · ⚡ ${H.super.name}</small>`;
    if (owned && H.alt) { // two weapons: tap to choose
      const wr = document.createElement("div"); wr.className = "weap";
      [H.attack, H.alt].forEach((w, i) => { const wb = document.createElement("button"); wb.textContent = w.name; wb.title = i ? w.note : "The classic"; if ((save.weapons[id] | 0) === i) wb.className = "on";
        wb.onclick = () => { save.weapons[id] = i; persist(); tone(i ? 720 : 600, 0.08, "square", 0.05); showHeroes(); }; wr.append(wb); });
      info.append(wr);
    }
    const btn = document.createElement("button");
    if (owned) { btn.textContent = save.selected === id ? "Selected" : "Select"; btn.onclick = () => { save.selected = id; persist(); showHeroes(); }; }
    else { btn.textContent = `Unlock 🪙 ${H.unlock}`; btn.disabled = save.coins < H.unlock; btn.onclick = () => { if (save.coins >= H.unlock) { save.coins -= H.unlock; save.unlocked.push(id); save.selected = id; persist(); tone(880, 0.2, "triangle", 0.1); showHeroes(); } }; }
    info.append(btn); card.append(info); grid.append(card);
  }
  $("heroCoins").textContent = save.coins;
  $("heroes").hidden = false;
}

// ---------- input ----------
function canvasPos(e) { const r = canvas.getBoundingClientRect(); mouse.x = ((e.clientX - r.left) / r.width) * VW; mouse.y = ((e.clientY - r.top) / r.height) * VH; }
window.addEventListener("mousemove", canvasPos);
canvas.addEventListener("mousedown", (e) => { canvasPos(e); if (e.button === 0) mouse.down = true; if (e.button === 2) superPressed = true; });
window.addEventListener("mouseup", (e) => { if (e.button === 0) mouse.down = false; });
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
window.addEventListener("keydown", (e) => {
  if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  if (e.repeat) return;
  if ((e.code === "KeyE" || e.code === "Space") && running) superPressed = true;
  if (e.code === "KeyM") muted = !muted;
  if ((e.code === "Escape" || e.code === "KeyP") && running) { paused = !paused; $("pause").hidden = !paused; }
});
window.addEventListener("keyup", (e) => keys.delete(e.code));
window.addEventListener("blur", () => { keys.clear(); mouse.down = false; });
let paused = false;
function ensureAudio() { if (!audio) { try { audio = new AudioContext(); } catch { audio = null; } } }
$("playCrystal").onclick = () => { ensureAudio(); startMatch("crystal"); };
$("playShowdown").onclick = () => { ensureAudio(); startMatch("showdown"); };
$("playBanner").onclick = () => { ensureAudio(); startMatch("banner"); };
$("playTotem").onclick = () => { ensureAudio(); startMatch("totem"); };
$("openHeroes").onclick = showHeroes;
$("closeHeroes").onclick = showHome;
$("again").onclick = () => { ensureAudio(); startMatch(mode); };
$("toHome").onclick = showHome;
$("resume").onclick = () => { paused = false; $("pause").hidden = true; };
$("quit").onclick = () => { paused = false; running = false; showHome(); };

// ---------- loop ----------
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.033, (now - last) / 1000); last = now;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (running && !paused) update(dt);
  if (map && player) { drawWorld(); if (running || !$("result").hidden) drawHud(); }
  else { const g = ctx.createLinearGradient(0, 0, 0, VH); g.addColorStop(0, "#3b2a8a"); g.addColorStop(1, "#ff6f91"); ctx.fillStyle = g; ctx.fillRect(0, 0, VW, VH); }
}
showHome();
requestAnimationFrame(frame);

// Small hooks so the game can be checked automatically.
window.__state = () => ({ running, mode, matchT, alive: brawlers.filter((b) => b.alive).length, player: player && { hp: player.hp, alive: player.alive, crystals: player.crystals, kills: player.kills, superCharge: player.superCharge },
  crystals: crystals.length, gasR, save: { ...save } });
window.__debug = { get brawlers() { return brawlers; }, get player() { return player; }, endMatch, startMatch };

ArcQuality.bind(null,()=>{document.body.dataset.visual=String(ArcQuality.q);},true);
