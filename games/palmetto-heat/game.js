import {device} from '../../shared/software.js';
import {landscape,scenic} from '../../shared/terrain.js';
// Palmetto Heat: an original open-world crime game set in Port Solace, a sunny coastal city with swampy glades,
// played as two heroes you can switch between. Built on the arcade's Neon Bay engine with its own city, story and cast.
import * as THREE from "./vendor/three.module.js";
import { EffectComposer } from "./vendor/postprocessing/EffectComposer.js";
import { RenderPass } from "./vendor/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "./vendor/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "./vendor/postprocessing/OutputPass.js";
import { ShaderPass } from "./vendor/postprocessing/ShaderPass.js";
import { RoomEnvironment } from "../nitro-pitch/vendor/environments/RoomEnvironment.js";
import { mergeGeometries } from "../stormfall/vendor/utils/BufferGeometryUtils.js";
import { GradeShader, AOShader, shareLight } from "../lost-levels/fx.js";
import { loadMocap, addClip, newAcc, solve } from "./mocap.js";
import { loadPeople } from "./people.js";
import { makeSky, makeGrass, makeTrees, wind } from "./nature.js";
import { buildGun as buildArcadeGun, casingMesh } from "../stormfall/guns.js";
import { loadGuns, realGun, AK_STYLES } from "./realguns.js";
import { makeAlleys, ALLEY } from "./alleys.js";
import { brickWalls, brickDepth, NATURAL } from "./brick.js";
import { makeStreet } from "./street.js";
import { makeCrimes } from "./crimes.js";
import { planBuilding, makeInteriors, roomOf, nextDoor, support, climb, levelIndex, BODY, GH as CEIL } from "./interiors.js";
import { spawnDebris, updateDebris, makeFlash, reloadScript, shotScript, KICK, CASE } from "../stormfall/soldier.js";
// motion capture for everyone's walk, run, idle and jump (recorded once from the Mixamo clips)
const gunsReady = loadGuns();
const MOCAP = await loadMocap();
let akStyle = "wood";
const buildGun = (id, color) => realGun(id, akStyle) || buildArcadeGun(id, color); // the AK-74 and Glock 19 are real models
const CITY = await loadPeople().catch((e) => { console.warn('people', e); return null; }); // skinned townsfolk (City People)
await gunsReady;

let inPopup = false;
try {
  if (chrome.extension.getViews({ type: "popup" }).includes(window)) { inPopup = true; document.documentElement.classList.add("popup"); }
} catch { /* not running as an extension */ }

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const lerp = (a, b, t) => a + (b - a) * t;
const pick = (arr, r = Math.random) => arr[Math.floor(r() * arr.length)];
function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- world layout (units are roughly metres) ----------
// A bay city: the mainland to the west (the old downtown, with an airport and a downtown tip to the south),
// a small island to the north, a long barrier island to the east with a beach down its ocean side, and a bay
// between them with a few small islands, crossed by four long bridges. Roads still run on a grid
// (x = i*B, z = j*B); only the blocks on land exist, and the bridges join the islands.
const B = 60, R = 16, SW = 2.6;
const COLS = 8, ROWS = 10, CITY_W = COLS * B, CITY_H = ROWS * B; // the old downtown, where the story is set
const I0 = 0, I1 = 15, J0 = -3, J1 = 14; // the whole grid: blocks i in [I0, I1), j in [J0, J1); road nodes up to I1, J1
const LANDB = new Map(); // "i,j" -> district
const addLand = (i0, i1, j0, j1, d) => { for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) LANDB.set(`${i},${j}`, d); };
addLand(0, 7, 0, 9, "core"); addLand(5, 7, 10, 12, "downtown"); addLand(5, 6, 13, 13, "downtown"); addLand(0, 4, 10, 13, "airport");
addLand(1, 3, -3, -2, "glades"); addLand(12, 14, 0, 11, "east"); addLand(13, 14, -1, -1, "east"); addLand(12, 13, 12, 12, "east");
addLand(9, 10, 6, 7, "estate"); addLand(9, 10, 2, 2, "isle");
const landBlock = (i, j) => LANDB.get(`${i},${j}`);
const roadBlock = (i, j) => { const d = landBlock(i, j); return d && d !== "airport" && d !== "isle"; };
// bridges across the bay (horizontal segments i -> i+1 along z = j*B) and to the north island (vertical, x = i*B)
const BRIDGE_H = new Set(), BRIDGE_V = new Set(["2,-1"]);
for (const j of [1, 4, 10]) for (let i = 8; i <= 11; i++) BRIDGE_H.add(`${i},${j}`);
BRIDGE_H.add("8,7"); BRIDGE_H.add("11,7");
const segH = (i, j) => i >= I0 && i < I1 && j >= J0 && j <= J1 && (roadBlock(i, j - 1) || roadBlock(i, j) || BRIDGE_H.has(`${i},${j}`)); // (i,j)-(i+1,j)
const segV = (i, j) => i >= I0 && i <= I1 && j >= J0 && j < J1 && (roadBlock(i - 1, j) || roadBlock(i, j) || BRIDGE_V.has(`${i},${j}`)); // (i,j)-(i,j+1)
const roadEdge = (i, j, dx, dz) => (dx === 1 ? segH(i, j) : dx === -1 ? segH(i - 1, j) : dz === 1 ? segV(i, j) : segV(i, j - 1));
const SEGS = []; // every road piece: { x0, z0, x1, z1, bridge }
for (let i = I0; i <= I1; i++) for (let j = J0; j <= J1; j++) {
  if (segH(i, j)) SEGS.push({ x0: i * B, z0: j * B, x1: (i + 1) * B, z1: j * B, bridge: BRIDGE_H.has(`${i},${j}`) });
  if (segV(i, j)) SEGS.push({ x0: i * B, z0: j * B, x1: i * B, z1: (j + 1) * B, bridge: BRIDGE_V.has(`${i},${j}`) });
}
const BEACH_X = 15 * B + R / 2, SHORE_X = BEACH_X + 88; // the east beach
const MIN_X = -R / 2, MIN_Z = -R / 2, MAX_Z = CITY_H + R / 2;
const LAND = { x0: -100, x1: 1080, z0: -300, z1: 1000 }; // the area the ground texture covers
const SEA = { x0: LAND.x0 - 90, x1: LAND.x1 + 90, z0: LAND.z0 - 90, z1: LAND.z1 + 90 };
const WALL_X = SEA.x1;
const DOCK = { x: 8 * B + R / 2, z: 6, w: 62, d: 66 }; // a concrete dock on the mainland's bay shore
const KEYS = [[735, 872, 26], [795, 846, 17], [615, 772, 14], [565, 905, 20]]; // little sandy keys
const ROOF = ["#d8c2a0", "#a9c4d6", "#e0a98a", "#9fc7b2", "#e6d3a8", "#b9b0d8", "#c8d6e0", "#e8b8a8", "#a8cfc8", "#f0e2c8"];
const PASTEL = ["#f3c6d6", "#bfe6e0", "#f6e2b3", "#cfd6f6", "#f7d1b8", "#d9f0c8", "#e9cdf2"];
const NEON = ["#ff7a59", "#2ee6d6", "#ffd84f", "#ff4f8b", "#7dff6a", "#ffa94f"];
const corner = (i, j, sx, sz) => ({ x: i * B + sx * (R / 2 + 1.3), z: j * B + sz * (R / 2 + 1.3) });

const SPECIAL = {
  "2,1": ["shop", "QUIK STOP", "#4fff9d"], "4,3": ["shop", "CONCH & CO", "#ffd84f"], "6,1": ["shop", "SURF SHOP", "#ff7a59"],
  "1,5": ["shop", "KEY LIME CAFE", "#c6ff6a"], "6,7": ["shop", "GOLD & LOAN", "#ffb02a"], "2,8": ["shop", "GATOR GIFTS", "#3ff7ff"],
  "4,5": ["armory", "ARMORY", "#ff5a3a"], "7,8": ["mygarage", "YOUR GARAGE", "#3ff7ff"],
};
const BLK = new Map(), LAND_LIST = [], blocks = [LAND_LIST];
const blk = (i, j) => BLK.get(`${i},${j}`);
const beachPalms = [];
(function buildCity() {
  const r = rng(1985);
  // the old downtown first, in the same order as always (so it looks the same), then the new districts
  const order = [];
  for (let i = 0; i < COLS; i++) for (let j = 0; j < ROWS; j++) order.push([i, j]);
  for (const k of LANDB.keys()) { const [i, j] = k.split(",").map(Number); if (!(i >= 0 && i < COLS && j >= 0 && j < ROWS)) order.push([i, j]); }
  for (const [i, j] of order) {
    const district = landBlock(i, j);
    const x0 = i * B + R / 2, z0 = j * B + R / 2, S = B - R;
    const lot = { x: x0 + SW, z: z0 + SW, w: S - 2 * SW, d: S - 2 * SW };
    let type = district === "airport" ? "airport" : district === "isle" ? "park" : district === "estate" ? "estate" : r() < (district === "glades" ? 0.6 : 0.13) ? "park" : "city";
    if (i === 1 && j === 1) type = "police";
    if (i === 5 && j === 6) type = "spray";
    if (i === 7 && j === 5) type = "garage";
    if (i === 3 && j === 2) type = "hospital";
    const special = SPECIAL[`${i},${j}`];
    if (special) type = special[0];
    const b = { i, j, x0, z0, S, lot, type, district, buildings: [], palms: [] };
    const centre = district === "downtown" ? 1.25 - (j - 10) * 0.12 : district === "core" ? 1 - Math.hypot(i - 3.5, j - 4.5) / 6 : district === "east" ? 0.25 : 0;
    const add = (x, z, w, d, h, color, trim, label) => b.buildings.push({ x, z, w, d, h, color, trim, label });
    if (type === "park") {
      for (let k = 0; k < (district === "isle" ? 14 : district === "glades" ? 12 : 6); k++) b.palms.push([lot.x + 3 + r() * (lot.w - 6), lot.z + 3 + r() * (lot.d - 6)]);
      if (r() < (district === "glades" ? 0.95 : 0.5)) b.pond = { x: lot.x + lot.w / 2, z: lot.z + lot.d / 2, rx: 7 + r() * 4, rz: 5 + r() * 3 };
    } else if (type === "airport") {
      // the terminal along the north edge, a control tower, the rest is tarmac and runway
      if (j === 10 && i >= 1 && i <= 2) add(lot.x - (i === 2 ? 6 : 0), lot.z + 4, lot.w + 6, 26, 12, "#d6dde6", "#3ff7ff", i === 1 ? "SOLACE INTL" : null);
      if (j === 10 && i === 4) { add(lot.x + 14, lot.z + 8, 9, 9, 30, "#c8d0da", "#ff4fd8", null); add(lot.x + 8, lot.z + 20, 22, 14, 7, "#b9c2cc", null, null); }
      if (j === 12 && i === 0) add(lot.x + 4, lot.z + 2, 30, 26, 11, "#8d99a8", "#ffd84f", "HANGAR");
    } else if (type === "estate") {
      // a waterfront mansion with a pool and palms
      add(lot.x + 6, lot.z + 6, lot.w - 12, lot.d * 0.5, 7 + r() * 4, "#f4efe6", r() < 0.5 ? "#3ff7ff" : "#ff4fd8", null);
      b.pond = { x: lot.x + lot.w / 2, z: lot.z + lot.d * 0.78, rx: 9, rz: 4.5, pool: true };
      for (let k = 0; k < 5; k++) b.palms.push([lot.x + 2 + r() * (lot.w - 4), lot.z + lot.d * 0.62 + r() * (lot.d * 0.34)]);
    } else if (type === "police") {
      add(lot.x + lot.w * 0.4, lot.z + 2, lot.w * 0.6 - 2, lot.d - 4, 11, "#3c5a96", "#3f8cff", "POLICE");
    } else if (type === "hospital") {
      add(lot.x + 2, lot.z + 2, lot.w - 4, lot.d * 0.6, 14, "#d9e6f2", "#4fff9d", "SOLACE MERCY");
    } else if (type === "shop" || type === "armory" || type === "mygarage") {
      // a storefront facing the street to the north, with a walk-up counter and a big neon sign
      const [, name, color] = special, cx = lot.x + lot.w / 2, front = lot.z + 9;
      add(lot.x + 2, front, lot.w - 4, lot.d - 11, type === "shop" ? 7 : 8, type === "armory" ? "#5a4a4a" : type === "mygarage" ? "#3e5a6e" : pick(ROOF, r), color, null);
      b.shop = { kind: type, name, color, cx, front, spot: { x: cx, z: front - 4.2 }, cd: 0, cash: 150 + Math.floor(r() * 300) };
      if (type === "mygarage") b.pad = { x: cx - 5, z: lot.z + 0.5, w: 10, d: 7.5 };
    } else if (type === "spray") {
      add(lot.x + lot.w * 0.5, lot.z + 2, lot.w * 0.5 - 2, lot.d - 4, 8, "#7a4f8f", "#ff4fd8", "RESPRAY HUT");
      b.pad = { x: lot.x + 1.5, z: lot.z + lot.d / 2 - 8, w: lot.w * 0.5 - 4, d: 16 };
    } else if (type === "garage") {
      add(lot.x + 1, lot.z + 2, lot.w * 0.45, lot.d - 4, 9, "#c06a3a", "#ffd84f", "MANGROVE MOTORS");
      b.pad = { x: lot.x + lot.w * 0.5, z: lot.z + lot.d / 2 - 8, w: lot.w * 0.5 - 1.5, d: 16 };
    } else {
      const s = r(), rects = []; b.alleys = []; // alleys run where the lot is split
      const cutX = (x) => b.alleys.push({ b, v: true, x: x - ALLEY / 2, z: lot.z, w: ALLEY, d: lot.d }), cutZ = (z) => b.alleys.push({ b, v: false, x: lot.x, z: z - ALLEY / 2, w: lot.w, d: ALLEY });
      if (s < 0.3) rects.push([lot.x, lot.z, lot.w, lot.d]);
      else if (s < 0.65) {
        const k = 0.35 + r() * 0.3;
        if (r() < 0.5) { rects.push([lot.x, lot.z, lot.w * k, lot.d], [lot.x + lot.w * k, lot.z, lot.w * (1 - k), lot.d]); cutX(lot.x + lot.w * k); }
        else { cutZ(lot.z + lot.d * k); rects.push([lot.x, lot.z, lot.w, lot.d * k], [lot.x, lot.z + lot.d * k, lot.w, lot.d * (1 - k)]); }
      } else {
        const kx = 0.4 + r() * 0.2, kz = 0.4 + r() * 0.2; cutX(lot.x + lot.w * kx); cutZ(lot.z + lot.d * kz); b.alleys[1].y = 0.017;
        rects.push([lot.x, lot.z, lot.w * kx, lot.d * kz], [lot.x + lot.w * kx, lot.z, lot.w * (1 - kx), lot.d * kz],
          [lot.x, lot.z + lot.d * kz, lot.w * kx, lot.d * (1 - kz)], [lot.x + lot.w * kx, lot.z + lot.d * kz, lot.w * (1 - kx), lot.d * (1 - kz)]);
      }
      for (const [x, z, w, d] of rects) {
        // the east island is pastel art-deco hotels, low on the beach side; the north island is houses; downtown is tall
        const h = district === "glades" ? 3.5 + r() * 2.5 : district === "east" ? (i === 14 ? 8 + r() * 10 : 9 + r() * 16) : 7 + r() * (10 + 34 * Math.max(0, centre));
        const col = district === "glades" ? pick(["#7a5c3e", "#8a6d4a", "#6b5a44", "#9a7b58", "#5e6b4a"], r) : district === "east" ? pick(PASTEL, r) : pick(ROOF, r);
        const e = (at, edge) => (Math.abs(at - edge) < 0.01 ? 1 : ALLEY / 2), l = e(x, lot.x), t = e(z, lot.z), rr = e(x + w, lot.x + lot.w), bb = e(z + d, lot.z + lot.d);
        add(x + l, z + t, w - l - rr, d - t - bb, h, col, r() < (district === "east" ? 0.7 : 0.45) ? pick(NEON, r) : null);
      }
    }
    // brick: raw clay on most of the city, painted brick on shops and the pastel beach hotels, plaster and timber elsewhere
    const q = rng(i * 911 + j * 77 + 3);
    if (district !== "glades" && type !== "estate" && type !== "airport" && type !== "hospital" && type !== "park") for (const s of b.buildings) { const k = q(), raw = type === "city" && k < (district === "east" ? 0.25 : 0.72); s.brick = raw ? 1 : 2; if (raw) s.color = pick(NATURAL, q); }
    BLK.set(`${i},${j}`, b); LAND_LIST.push(b);
  }
})();

// ---------- land and water: painted once into a 1 m mask (red = land, green = paved) ----------
// natural shores: sandy and grassy lobes pushed out along every coast, so the islands aren't plain rectangles
const LOBES = [];
(function coast() {
  const r = rng(707);
  for (const b of LAND_LIST) {
    if (b.district === "estate" || b.district === "isle") continue;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (landBlock(b.i + dx, b.j + dz)) continue;
      if (dx === 1 && b.i === 14) continue; // the east side of the barrier island is the long beach
      for (const t of [0.2, 0.55, 0.85]) {
        if (r() < 0.25) continue;
        const along = (t - 0.5) * B, out = B / 2 + R / 2 + 12 + r() * 8, cx = b.i * B + B / 2 + (dx ? dx * out : along), cz = b.j * B + B / 2 + (dz ? dz * out : along);
        const ra = 14 + r() * 22, ro = 7 + r() * 15;
        LOBES.push({ x: cx, z: cz, rx: dx ? ro : ra, rz: dz ? ro : ra, rot: (r() - 0.5) * 0.5, grass: r() < (b.district === "core" && dx === -1 ? 0.25 : 0.6) });
      }
    }
  }
})();
const ROUND = { estate: [[9 * B - R / 2, 6 * B - R / 2, 2 * B + R, 2 * B + R]], isle: [[9 * B - R / 2, 2 * B - R / 2, 2 * B + R, B + R]] };
const shapeLand = (g, grow) => { // every island's outline, grown by `grow` metres
  g.beginPath();
  for (const b of LAND_LIST) { if (ROUND[b.district]) continue; const sh = 12 + grow, i = b.i, j = b.j; g.roundRect(i * B - R / 2 - sh, j * B - R / 2 - sh, B + R + 2 * sh, B + R + 2 * sh, 14 + Math.max(0, grow)); }
  for (const list of Object.values(ROUND)) for (const [x, z, w, d] of list) { const rx = w / 2 + 22 + grow, rz = d / 2 + 22 + grow; g.moveTo(x + w / 2 + rx, z + d / 2); g.ellipse(x + w / 2, z + d / 2, rx, rz, 0, 0, Math.PI * 2); }
  for (const l of LOBES) { const rx = Math.max(1, l.rx + grow), rz = Math.max(1, l.rz + grow); g.moveTo(l.x + rx * Math.cos(l.rot), l.z + rx * Math.sin(l.rot)); g.ellipse(l.x, l.z, rx, rz, l.rot, 0, Math.PI * 2); }
  g.roundRect(BEACH_X - 12 - grow, -B - R / 2 - 16 - grow, SHORE_X - BEACH_X + 12 + 2 * grow, 13 * B + R + 32 + 2 * grow, Math.max(1, 80 + grow)); // the east beach
  g.rect(DOCK.x - 4 - grow, DOCK.z - grow, DOCK.w + 4 + 2 * grow, DOCK.d + 2 * grow);
  for (const [x, z, rad] of KEYS) { g.moveTo(x + rad + grow, z); g.ellipse(x, z, rad + grow, (rad + grow) * 0.7, 0.3, 0, Math.PI * 2); }
};
const shapeRoads = (g, w = R) => { g.beginPath(); for (const sg of SEGS) { if (sg.z0 === sg.z1) g.rect(sg.x0 - w / 2, sg.z0 - w / 2, sg.x1 - sg.x0 + w, w); else g.rect(sg.x0 - w / 2, sg.z0 - w / 2, w, sg.z1 - sg.z0 + w); } };
const MASK = (() => {
  const W = LAND.x1 - LAND.x0, H = LAND.z1 - LAND.z0, c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d"); g.translate(-LAND.x0, -LAND.z0);
  g.fillStyle = "#ff0000"; shapeLand(g, 0); g.fill(); shapeRoads(g, R + 2); g.fill(); // land (bridges count as land)
  g.globalCompositeOperation = "lighter"; g.fillStyle = "#00ff00";
  shapeRoads(g); g.fill();
  for (const b of LAND_LIST) g.fillRect(b.x0, b.z0, b.S, b.S);
  g.fillRect(DOCK.x, DOCK.z, DOCK.w, DOCK.d);
  for (const b of LAND_LIST) if (b.type === "airport") g.fillRect(b.i * B - R / 2, b.j * B - R / 2, B + R, B + R);
  const d = g.getImageData(0, 0, W, H).data, m = new Uint8Array(W * H);
  for (let k = 0; k < W * H; k++) m[k] = (d[k * 4] > 127 ? 1 : 0) | (d[k * 4 + 1] > 127 ? 2 : 0);
  return { W, H, m };
})();
const maskAt = (x, z) => { const ix = Math.floor(x - LAND.x0), iz = Math.floor(z - LAND.z0); return ix < 0 || iz < 0 || ix >= MASK.W || iz >= MASK.H ? 0 : MASK.m[iz * MASK.W + ix]; };
const inWater = (x, z) => !(maskAt(x, z) & 1);
const onSand = (x, z) => maskAt(x, z) === 1;
const nearRoad = (x, z, d) => SEGS.some((sg) => x > Math.min(sg.x0, sg.x1) - d && x < Math.max(sg.x0, sg.x1) + d && z > Math.min(sg.z0, sg.z1) - d && z < Math.max(sg.z0, sg.z1) + d);
(function scatterPalms() {
  const r = rng(4242);
  for (let z = -B; z < 12 * B; z += 22 + r() * 16) beachPalms.push([BEACH_X + 14 + r() * 56, z]); // the east beach
  for (let k = 0, n = 0; k < 4000 && n < 90; k++) {
    const x = LAND.x0 + r() * (LAND.x1 - LAND.x0), z = LAND.z0 + r() * (LAND.z1 - LAND.z0);
    if (!onSand(x, z) || x > BEACH_X - 14 || nearRoad(x, z, R / 2 + 4) || beachPalms.some(([px, pz]) => Math.abs(px - x) + Math.abs(pz - z) < 18)) continue;
    beachPalms.push([x, z]); n++;
  }
})();
const SPRAY = blk(5, 6).pad, GARAGE = blk(7, 5).pad, MYGARAGE = blk(7, 8).pad;
const STORES = blocks.flat().filter((b) => b.shop).map((b) => b.shop);
const SHOPS = STORES.filter((s) => s.kind === "shop"), ARMORY_SHOP = STORES.find((s) => s.kind === "armory"), GARAGE_SHOP = STORES.find((s) => s.kind === "mygarage");
// every building's street-level floor: walls, rooms, doorways and furniture
const PLANS = [];
{ const all = LAND_LIST.flatMap((b) => b.buildings.map((s) => [b, s])), blocked = (x, z) => all.some(([, s]) => x > s.x && x < s.x + s.w && z > s.z && z < s.z + s.d);
  all.forEach(([b, s], k) => { const P = planBuilding(b, s, k, (x, z) => blocked(x, z)); s.plan = P; PLANS.push(P); }); }
// how high somebody is: `base` is the floor under them, `y` is a jump on top of that
const highOf = (o) => (o.base || 0) + (o.K ? 0 : o.y || 0);
const groundAt = (o) => { const s = solidAt(o.x, o.z); return s && s.plan && !o.K ? support(s.plan, o.x, o.z, highOf(o)) : 0; };
const insideOf = (o) => { const s = solidAt(o.x, o.z); if (!s || !s.plan) return null; const b = o.base || 0; return b < 0.5 ? s.plan : s.plan.level(levelIndex(s.plan, b)); };
const wallsAt = (R, Y) => { if (Y < 1.5) return R.walls; const k = levelIndex(R, Y); return k >= R.nf || R.levels[k] ? R.level(k).walls : null; };
// how far a ray gets before a wall stops it. Glass lets bullets and eyes through unless `glass` is set
function rayWalls(ax, az, dx, dz, range, glass = false, tall = 1.4, Y = 0) {
  let best = range; const seen = new Set();
  const slab = (w) => { let t0 = 0, t1 = best; for (const [o, d, a, b] of [[ax, dx, w.x, w.x + w.w], [az, dz, w.z, w.z + w.d]]) { if (Math.abs(d) < 1e-9) { if (o < a || o > b) return -1; continue; } let p = (a - o) / d, q = (b - o) / d; if (p > q) { const k = p; p = q; q = k; } t0 = Math.max(t0, p); t1 = Math.min(t1, q); if (t0 > t1) return -1; } return t0; };
  for (let t = 0; t < range + 30; t += 30) for (const s of solidsNear(ax + dx * Math.min(t, range), az + dz * Math.min(t, range))) { if (seen.has(s)) continue; seen.add(s); if (slab(s) < 0) continue; const list = s.plan && wallsAt(s.plan, Y); if (Y > s.h + 0.3 && !(ax > s.x && ax < s.x + s.w && az > s.z && az < s.z + s.d) && Y > s.h + 4) continue; if (!list) { best = Math.min(best, slab(s)); continue; }
    for (const w of list) { if (w.h < tall || (w.glass && !glass)) continue; const h = slab(w); if (h >= 0 && !(h === 0 && ax > w.x && ax < w.x + w.w && az > w.z && az < w.z + w.d)) best = Math.min(best, h); } }
  return best;
}
const canSee = (ax, az, bx, bz, Y = 0) => { const d = Math.hypot(bx - ax, bz - az); return d < 0.01 || rayWalls(ax, az, (bx - ax) / d, (bz - az) / d, d, false, 1.4, Y) >= d - 0.05; };
// can one person see another? On the same level walls decide; from a roof down to the street, whole buildings do
function sees(p, T) {
  const a = highOf(p), b = highOf(T), A = insideOf(p), B = insideOf(T); if (Math.abs(a - b) < 1.7) return canSee(p.x, p.z, T.x, T.z, a);
  if ((A && A.kind !== "roof") || (B && B.kind !== "roof")) return false; const d = dist(p, T), n = Math.ceil(d / 0.8);
  for (let k = 1; k < n; k++) { const t = k / n, s = solidAt(p.x + (T.x - p.x) * t, p.z + (T.z - p.z) * t); if (s && a + 1.35 + (b + 1.1 - a - 1.35) * t < s.h + 0.35) return false; } return true;
}
// which way to walk to reach someone, going through doors when they are in another room or another building
function wayTo(p, T) {
  const A = insideOf(p), B = insideOf(T); if (A === B) { if (!A) return T; const q = nextDoor(A, roomOf(A, p.x, p.z), roomOf(A, T.x, T.z)); return q ? through(p, q) : T; }
  if (A && (A.k > 0 || (B && B.root === A.root))) { const room = roomOf(A, p.x, p.z); if (A.stairs === undefined) return T; if (room !== A.stairs) { const q = nextDoor(A, room, A.stairs); return q ? through(p, q) : T; } return climb(A, p, !!B && B.root === A.root && B.k > A.k) || T; }
  if (A) { const q = nextDoor(A, roomOf(A, p.x, p.z), -1); return q ? through(p, q) : T; }
  const e = B.root.portals.find((q) => q.a === -1); if (!e) return T; return Math.hypot(p.x - e.out.x, p.z - e.out.z) < 1.3 || Math.hypot(p.x - e.x, p.z - e.z) < 1.4 ? e.in : e.out;
}
function through(p, q) { if (Math.hypot(p.x - q.x, p.z - q.z) > 1.0) return q; if (q.a === -1) return q.out; const d = Math.hypot(q.x - p.x, q.z - p.z) || 1; return { x: q.x + ((q.x - p.x) / d) * 1.4, z: q.z + ((q.z - p.z) / d) * 1.4 }; }
const padCentre = (p) => ({ x: p.x + p.w / 2, z: p.z + p.d / 2 });
const inPad = (o, p) => o.x > p.x && o.x < p.x + p.w && o.z > p.z && o.z < p.z + p.d;

function solidsNear(x, z) {
  const i = Math.floor(x / B), j = Math.floor(z / B), out = [];
  for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
    const b = blk(i + di, j + dj);
    if (b) for (const s of b.buildings) out.push(s);
  }
  return out;
}
const solidAt = (x, z) => solidsNear(x, z).find((s) => x > s.x && x < s.x + s.w && z > s.z && z < s.z + s.d);
function clearLine(ax, az, bx, bz) {
  const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 6);
  for (let k = 1; k < n; k++) if (solidAt(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n)) return false;
  return true;
}
// tree trunks are round colliders, bucketed by city block
const TREE_GRID = new Map();
let forest = null, grass = null, sky = null, street = null, lampRig = null;
function treesNear(x, z) { const out = [], i = Math.floor(x / B), j = Math.floor(z / B); for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { const l = TREE_GRID.get((i + di) + "," + (j + dj)); if (l) out.push(...l); } return out; }
function collide(o, r, e) {
  let hit = 0;
  for (const t of treesNear(o.x, o.z)) {
    if (highOf(o) > 6 || (o.K && (o.y || 0) > 6)) continue;
    let dx = o.x - t.x, dz = o.z - t.z; const d = Math.hypot(dx, dz), m = r + t.r;
    if (d >= m) continue;
    if (d < 1e-4) { dx = 1; dz = 0; } else { dx /= d; dz /= d; }
    if (t.smash && o.K && !o.K.two) { const s = -(o.vx * dx + o.vz * dz); if (s > t.smash) { t.on(o, s); const q = t.r0 > 0.2 ? 0.94 : 0.8; o.vx *= q; o.vz *= q; if (o.sp) o.sp *= q; hit = Math.max(hit, t.r0 > 0.2 ? 0 : 13 + s * 0.12); continue; } } // lamp posts and trash cans give way to a fast car
    o.x = t.x + dx * m; o.z = t.z + dz * m;
    const vn = o.vx * dx + o.vz * dz;
    if (vn < 0) { o.vx -= (1 + e) * vn * dx; o.vz -= (1 + e) * vn * dz; hit = Math.max(hit, -vn); }
  }
  const list = []; for (const s of solidsNear(o.x, o.z)) { if (!s.plan || o.K) { list.push(s); continue; } if (o.x < s.x - 1 || o.x > s.x + s.w + 1 || o.z < s.z - 1 || o.z > s.z + s.d + 1) continue; const hi = highOf(o); if (hi > 2.5 && !(o.x > s.x && o.x < s.x + s.w && o.z > s.z && o.z < s.z + s.d)) { if (hi < s.h - 0.2) list.push(s); continue; } const up = o.y || 0, near = (w) => o.x > w.x - 1 && o.x < w.x + w.w + 1 && o.z > w.z - 1 && o.z < w.z + w.d + 1; for (const w of wallsAt(s.plan, o.base || 0) || []) if (near(w)) if (up < w.h - 0.05 || w.h >= CEIL) list.push(w); }
  const inPlan = !o.K && r < 0.6 && list.length;
  if (inPlan) r = Math.min(r, BODY); // narrower shoulders indoors, so doorways are easy
  for (const s of list) {
    let px = clamp(o.x, s.x, s.x + s.w), pz = clamp(o.z, s.z, s.z + s.d);
    let dx = o.x - px, dz = o.z - pz, d = Math.hypot(dx, dz);
    if (d >= r) continue;
    if (d < 0.001) {
      const L = o.x - s.x, Rr = s.x + s.w - o.x, T = o.z - s.z, Bt = s.z + s.d - o.z, m = Math.min(L, Rr, T, Bt);
      if (m === L) { dx = -1; dz = 0; px = s.x; } else if (m === Rr) { dx = 1; dz = 0; px = s.x + s.w; }
      else if (m === T) { dx = 0; dz = -1; pz = s.z; } else { dx = 0; dz = 1; pz = s.z + s.d; }
    } else { dx /= d; dz /= d; }
    o.x = px + dx * r; o.z = pz + dz * r;
    const vn = o.vx * dx + o.vz * dz;
    if (vn < 0) { o.vx -= (1 + e) * vn * dx; o.vz -= (1 + e) * vn * dz; hit = Math.max(hit, -vn); }
  }
  if (street) hit = Math.max(hit, street.hit(o, r, e, o.K ? o.y || 0 : highOf(o)));
  if (o.x < SEA.x0 + r) { o.x = SEA.x0 + r; hit = Math.max(hit, -o.vx); o.vx = Math.abs(o.vx) * e; }
  if (o.x > SEA.x1 - r) { o.x = SEA.x1 - r; hit = Math.max(hit, o.vx); o.vx = -Math.abs(o.vx) * e; }
  if (o.z < SEA.z0 + r) { o.z = SEA.z0 + r; hit = Math.max(hit, -o.vz); o.vz = Math.abs(o.vz) * e; }
  if (o.z > SEA.z1 - r) { o.z = SEA.z1 - r; hit = Math.max(hit, o.vz); o.vz = -Math.abs(o.vz) * e; }
  return hit;
}

// Stunt ramps on the beaches and in a couple of parks.
const RAMPS = [
  { x: BEACH_X + 40, z: 130, a: -Math.PI / 2 }, { x: BEACH_X + 40, z: 470, a: Math.PI / 2 }, { x: -16, z: 300, a: Math.PI / 2 }, { x: -16, z: 90, a: -Math.PI / 2 },
  { x: 40, z: 760, a: 0 }, { x: 260, z: 760, a: Math.PI }, { x: DOCK.x + 40, z: DOCK.z + 30, a: 0 }, { x: 4 * B, z: 4 * B + 30, a: Math.PI / 2 },
].map((rp) => ({ ...rp, l: 9, w: 5, h: 2.4 }));

// ---------- renderer & scene ----------
const stage = $("stage"), glCanvas = $("view"), hud = $("hud"), hx = hud.getContext("2d");
const renderer = device({ canvas: glCanvas, antialias: true },'bay');
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x87c6ff, 70, 260);
const camera = new THREE.PerspectiveCamera(62, 4 / 3, 0.3, 600);
const hemi = new THREE.HemisphereLight(0xcfe6ff, 0x4a3a50, 1.2);
const sun = new THREE.DirectionalLight(0xffffff, 1.6);
sun.position.set(-120, 200, 80);
scene.add(hemi, sun);
sky = makeSky(scene, new THREE.Vector3(-120, 200, 80).normalize());
// the HUD is laid out 600 units tall and as wide as the window's shape, so it fills any screen without stretching
let HUD_W = 800; const HUD_H = 600, hdpr = Math.min(window.devicePixelRatio || 1, 2);
hud.width = HUD_W * hdpr; hud.height = HUD_H * hdpr;
// sun shadows that follow you around, soft contact shading (AO) and a colour grade, like Stormfall
renderer.shadowMap.type = THREE.PCFShadowMap;
sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05;
Object.assign(sun.shadow.camera, { left: -48, right: 48, top: 48, bottom: -48, near: 20, far: 520 }); sun.shadow.camera.updateProjectionMatrix();
scene.add(sun.target);
const SUN_DIR = new THREE.Vector3(-120, 200, 80).normalize();
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
for (const rt of [composer.renderTarget1, composer.renderTarget2]) { rt.depthTexture = new THREE.DepthTexture(); rt.depthTexture.type = THREE.UnsignedIntType; }
const aoPass = new ShaderPass(AOShader); shareLight(aoPass); // binds every sampler the shared AO shader declares
aoPass.render = function (rdr, writeBuffer, readBuffer) {
  this.uniforms.tDiffuse.value = readBuffer.texture; this.uniforms.tDepth.value = readBuffer.depthTexture;
  this.uniforms.proj.value.copy(camera.projectionMatrix); this.uniforms.projInv.value.copy(camera.projectionMatrixInverse);
  this._fsQuad.material = this.material; rdr.setRenderTarget(this.renderToScreen ? null : writeBuffer); this._fsQuad.render(rdr);
};
aoPass.uniforms.radius.value = 1.2; aoPass.uniforms.strength.value = 0.85; aoPass.uniforms.maxDist.value = 90; aoPass.uniforms.bounce.value = 0.35; aoPass.uniforms.giRadius.value = 3;
aoPass.material.defines.LOW = 1;
composer.addPass(aoPass);
const bloom = new UnrealBloomPass(new THREE.Vector2(800, 600), 0.6, 0.5, 0.75);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const grade = new ShaderPass(GradeShader); composer.addPass(grade);
{ const u = grade.uniforms; u.lift.value.set(0.004, 0.004, 0.012); u.gamma.value.set(1, 1, 1); u.gain.value.set(1.03, 1.0, 0.98); u.shadowTint.value.set(-0.006, 0.0, 0.014); u.highTint.value.set(0.014, 0.004, -0.008); u.sat.value = 1.04; u.contrast.value = 1.06; }
// G cycles the graphics: 2 = shadows + AO + glow, 1 = glow only, 0 = plain
let gfx = (() => { try { const v = +localStorage.getItem("neonbay3d-gfx"); return Number.isFinite(v) && localStorage.getItem("neonbay3d-gfx") !== null ? v : 2; } catch { return 2; } })();
let glowOn = gfx > 0;
function applyGfx() {
  if (grass) grass.setLevel(renderer.software ? 0 : gfx);
  if (sky && sky.low !== (gfx < 2)) { sky.low = gfx < 2; sky.lowDetail = gfx < 2; }
  brickDepth(gfx > 0); glowOn = gfx > 0; aoPass.enabled = gfx > 1; blobMat.visible = gfx <= 1; renderer.shadowMap.enabled = gfx > 1; sun.castShadow = gfx > 1;
  try { localStorage.setItem("neonbay3d-gfx", String(gfx)); } catch { /* storage off */ }
  scene.traverse((o) => { if (o.isMaterial) o.needsUpdate = true; if (o.material) for (const mm of [].concat(o.material)) mm.needsUpdate = true; });
}
function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  renderer.setSize(w, h, false); composer.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  HUD_W = Math.round(HUD_H * w / Math.max(1, h)); hud.width = HUD_W * hdpr; hud.height = HUD_H * hdpr;
}
window.addEventListener("resize", resize);

// Ground texture: the whole bay painted once onto a canvas; where it's clear, the ocean shows through.
const GW = LAND.x1 - LAND.x0, GH = LAND.z1 - LAND.z0;
const GROUND_PX = Math.min(4096, renderer.capabilities.maxTextureSize), GK = GROUND_PX / Math.max(GW, GH);
const groundCanvas = document.createElement("canvas");
groundCanvas.width = Math.round(GW * GK); groundCanvas.height = Math.round(GH * GK);
(function paintGround() {
  const g = groundCanvas.getContext("2d");
  g.scale(GK, GK); g.translate(-LAND.x0, -LAND.z0);
  // sand: wet at the water's edge, dry further in
  g.fillStyle = "#c9b07a"; shapeLand(g, 0); g.fill();
  g.fillStyle = "#e9cf96"; shapeLand(g, -3); g.fill();
  g.fillStyle = "#f2d59b"; shapeLand(g, -7); g.fill();
  g.fillStyle = "#5b9446"; g.beginPath(); for (const l of LOBES) if (l.grass) { g.moveTo(l.x + (l.rx - 4) * Math.cos(l.rot), l.z + (l.rx - 4) * Math.sin(l.rot)); g.ellipse(l.x, l.z, Math.max(1, l.rx - 4), Math.max(1, l.rz - 4), l.rot, 0, Math.PI * 2); } g.fill();
  g.fillStyle = "#66a04c"; for (const l of LOBES) if (l.grass) for (let k = 0; k < 14; k++) { const a = k * 2.4, rr2 = (k % 5) / 6; g.fillRect(l.x + Math.cos(a) * l.rx * rr2 * 0.8, l.z + Math.sin(a) * l.rz * rr2 * 0.8, 1.2, 1.2); }
  // surf: a white line round every shore (strokes drawn on their own layer, with the land's inside cut away)
  const foam = document.createElement("canvas"); foam.width = groundCanvas.width; foam.height = groundCanvas.height;
  const f = foam.getContext("2d"); f.scale(GK, GK); f.translate(-LAND.x0, -LAND.z0);
  f.strokeStyle = "rgba(255,255,255,0.85)"; f.lineWidth = 1.6; shapeLand(f, 0.6); f.stroke();
  f.strokeStyle = "rgba(210,240,250,0.7)"; f.lineWidth = 1; shapeLand(f, 3.2); f.stroke();
  f.globalCompositeOperation = "destination-out"; shapeLand(f, -0.4); f.fill();
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(foam, 0, 0); g.restore();
  // the dock: concrete with plank lines and bollards
  g.fillStyle = "#8d8f94"; g.fillRect(DOCK.x - 4, DOCK.z, DOCK.w + 4, DOCK.d);
  g.fillStyle = "rgba(0,0,0,0.12)"; for (let x = DOCK.x; x < DOCK.x + DOCK.w; x += 3) g.fillRect(x, DOCK.z, 0.25, DOCK.d);
  g.fillStyle = "#e8c547"; g.fillRect(DOCK.x + DOCK.w - 1.2, DOCK.z, 1.2, DOCK.d);
  // roads and bridges
  g.fillStyle = "#36343e"; shapeRoads(g); g.fill();
  for (const sg of SEGS) if (sg.bridge) { // concrete curbs along the bridges
    g.fillStyle = "#b9b3aa";
    if (sg.z0 === sg.z1) { g.fillRect(sg.x0, sg.z0 - R / 2 - 1.2, sg.x1 - sg.x0, 1.4); g.fillRect(sg.x0, sg.z0 + R / 2 - 0.2, sg.x1 - sg.x0, 1.4); }
    else { g.fillRect(sg.x0 - R / 2 - 1.2, sg.z0, 1.4, sg.z1 - sg.z0); g.fillRect(sg.x0 + R / 2 - 0.2, sg.z0, 1.4, sg.z1 - sg.z0); }
  }
  g.strokeStyle = "#e8c547"; g.lineWidth = 0.35; g.setLineDash([3, 2.6]);
  for (const sg of SEGS) { g.beginPath(); if (sg.z0 === sg.z1) { g.moveTo(sg.x0 + R / 2 + 1, sg.z0); g.lineTo(sg.x1 - R / 2 - 1, sg.z0); } else { g.moveTo(sg.x0, sg.z0 + R / 2 + 1); g.lineTo(sg.x0, sg.z1 - R / 2 - 1); } g.stroke(); }
  g.setLineDash([]);
  // the airport: tarmac, a runway with its markings, a taxiway
  g.fillStyle = "#4b4953"; for (const b of LAND_LIST) if (b.type === "airport") g.fillRect(b.i * B - R / 2 + 0.5, b.j * B - R / 2 + 0.5, B + R - 1, B + R - 1);
  { const x0 = 18, x1 = 5 * B - 22, zc = 760, w = 30;
    g.fillStyle = "#2c2b31"; g.fillRect(x0, zc - w / 2, x1 - x0, w);
    g.fillStyle = "#f4f4f4"; g.fillRect(x0, zc - w / 2, x1 - x0, 0.7); g.fillRect(x0, zc + w / 2 - 0.7, x1 - x0, 0.7);
    for (let x = x0 + 30; x < x1 - 30; x += 14) g.fillRect(x, zc - 0.4, 7, 0.8);
    for (const xe of [x0 + 3, x1 - 15]) for (let k = 0; k < 8; k++) g.fillRect(xe, zc - w / 2 + 2.5 + k * 3.3, 12, 1.6);
    g.strokeStyle = "#e8c547"; g.lineWidth = 0.5; g.beginPath(); g.moveTo(x0 + 10, 708); g.lineTo(x1 - 10, 708); g.moveTo(x0 + 30, 708); g.lineTo(x0 + 30, zc - w / 2); g.moveTo(x1 - 30, 708); g.lineTo(x1 - 30, zc - w / 2); g.stroke();
    g.fillStyle = "#e8c547"; g.font = "bold 9px sans-serif"; g.fillText("27", x0 + 18, zc + 3); g.fillText("09", x1 - 26, zc + 3);
  }
  // blocks: sidewalks, lots, parks and pools
  for (const b of LAND_LIST) {
    if (b.type === "airport") continue;
    g.fillStyle = "#b7a998"; g.beginPath(); g.roundRect(b.x0 - 0.3, b.z0 - 0.3, b.S + 0.6, b.S + 0.6, 2); g.fill();
    g.fillStyle = "#d4c6b4"; g.beginPath(); g.roundRect(b.x0, b.z0, b.S, b.S, 2); g.fill();
    g.fillStyle = "rgba(240,240,240,0.7)";
    for (let k = 0; k < 5; k++) { if (segH(b.i, b.j)) g.fillRect(b.x0 + 6 + k * 2.2, b.z0 - 3.4, 1.1, 2.6); if (segV(b.i, b.j)) g.fillRect(b.x0 - 3.4, b.z0 + 6 + k * 2.2, 2.6, 1.1); }
    const L = b.lot;
    g.fillStyle = b.type === "park" ? "#4f8a3c" : b.type === "estate" ? "#5a9442" : "#55505e"; g.fillRect(L.x, L.z, L.w, L.d);
    if (b.type === "park" || b.type === "estate") { g.fillStyle = "#5f9a48"; for (let k = 0; k < 40; k++) g.fillRect(L.x + ((k * 37) % L.w), L.z + ((k * 53) % L.d), 0.6, 0.6); }
    if (b.pond) {
      if (b.pond.pool) { g.fillStyle = "#e9e4da"; g.fillRect(b.pond.x - b.pond.rx - 1.5, b.pond.z - b.pond.rz - 1.5, b.pond.rx * 2 + 3, b.pond.rz * 2 + 3); g.fillStyle = "#38c6e8"; g.fillRect(b.pond.x - b.pond.rx, b.pond.z - b.pond.rz, b.pond.rx * 2, b.pond.rz * 2); }
      else { g.fillStyle = "#4d5f4a"; g.beginPath(); g.ellipse(b.pond.x, b.pond.z, b.pond.rx, b.pond.rz, 0, 0, Math.PI * 2); g.fill(); }
    }
    if (b.pad) {
      const c = b.type === "spray" ? "#ff4fd8" : "#ffd84f";
      g.fillStyle = c + "44"; g.fillRect(b.pad.x, b.pad.z, b.pad.w, b.pad.d);
      g.strokeStyle = c; g.lineWidth = 0.5; g.strokeRect(b.pad.x, b.pad.z, b.pad.w, b.pad.d);
    }
  }
  // the Glades: park lots become marsh with mud, dark standing water and reeds
  { const r = rng(919);
    for (const b of LAND_LIST) if (b.district === "glades" && b.type === "park") {
      const L = b.lot;
      g.save(); g.beginPath(); g.rect(L.x, L.z, L.w, L.d); g.clip();
      g.fillStyle = "#5d7440"; g.fillRect(L.x, L.z, L.w, L.d);
      for (let k = 0; k < 70; k++) { g.fillStyle = r() < 0.55 ? "rgba(74,96,52,0.6)" : "rgba(122,108,70,0.45)"; g.beginPath(); g.ellipse(L.x + r() * L.w, L.z + r() * L.d, 2 + r() * 6, 1.5 + r() * 4, r() * 3, 0, 7); g.fill(); }
      for (let k = 0; k < 10; k++) { g.fillStyle = "rgba(36,58,54,0.92)"; g.beginPath(); g.ellipse(L.x + 4 + r() * (L.w - 8), L.z + 4 + r() * (L.d - 8), 2 + r() * 5, 1.5 + r() * 3, r() * 3, 0, 7); g.fill(); }
      if (b.pond && !b.pond.pool) { g.fillStyle = "#2f5a5e"; g.beginPath(); g.ellipse(b.pond.x, b.pond.z, b.pond.rx, b.pond.rz, 0, 0, Math.PI * 2); g.fill(); }
      g.restore();
    }
  }
  for (const st of STORES) { g.fillStyle = st.color + "30"; g.fillRect(st.cx - 7, st.front - 8, 14, 8); g.strokeStyle = st.color; g.lineWidth = 0.35; g.strokeRect(st.cx - 7, st.front - 8, 14, 8); }
  for (const rp of RAMPS) { g.save(); g.translate(rp.x, rp.z); g.rotate(rp.a); g.fillStyle = "rgba(0,0,0,0.25)"; g.fillRect(-rp.l / 2, -rp.w / 2 + 0.6, rp.l, rp.w); g.restore(); }
})();
// a smaller copy for the minimap and the big map
const mapCanvas = document.createElement("canvas");
{ const k = 1600 / Math.max(GW, GH); mapCanvas.width = Math.round(GW * k); mapCanvas.height = Math.round(GH * k); mapCanvas.getContext("2d").drawImage(groundCanvas, 0, 0, mapCanvas.width, mapCanvas.height); }
// what grows where: a 1 px per metre copy of the ground paint (green = lawn grass, Glades = tall marsh grass)
const GRASS = (() => {
  const W = Math.round(GW), H = Math.round(GH), c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(groundCanvas, 0, 0, W, H);
  return { W, H, d: g.getImageData(0, 0, W, H).data };
})();
const lin = (v) => Math.pow(v / 255, 2.2);
function grassKind(x, z) {
  const ix = Math.floor(x - LAND.x0), iz = Math.floor(z - LAND.z0);
  if (ix < 0 || iz < 0 || ix >= GRASS.W || iz >= GRASS.H) return 0;
  const k = (iz * GRASS.W + ix) * 4, r = GRASS.d[k], gg = GRASS.d[k + 1], b = GRASS.d[k + 2];
  if (GRASS.d[k + 3] < 200 || gg < r + 12 || gg < b + 15) return 0;
  if (solidAt(x, z) || RAMPS.some((rp) => Math.abs(rp.x - x) < 7 && Math.abs(rp.z - z) < 7)) return 0;
  const bl = blk(Math.floor(x / B), Math.floor(z / B));
  return bl && bl.district === "glades" ? 2 : 1;
}
function grassColor(x, z) {
  const ix = Math.floor(x - LAND.x0), iz = Math.floor(z - LAND.z0), k = (iz * GRASS.W + ix) * 4;
  return [lin(GRASS.d[k]), lin(GRASS.d[k + 1]), lin(GRASS.d[k + 2])];
}
const groundTex = new THREE.CanvasTexture(groundCanvas);
groundTex.colorSpace = THREE.SRGBColorSpace;
groundTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
const ground = new THREE.Mesh(new THREE.PlaneGeometry(GW, GH), landscape(new THREE.MeshStandardMaterial({ map: groundTex, alphaTest:.35,roughness:.8 }),'bay'));
ground.rotation.x = -Math.PI / 2; ground.position.set(LAND.x0 + GW / 2, 0, LAND.z0 + GH / 2);
scene.add(ground);
grass = makeGrass(scene, { kindAt: grassKind, colorAt: grassColor });
// the bridges: railings with posts, and piers down into the water
(function buildBridges() {
  const rail = [], post = [], pier = [];
  const railG = new THREE.BoxGeometry(1, 0.12, 0.12), postG = new THREE.BoxGeometry(0.16, 1, 0.16), pierG = new THREE.CylinderGeometry(0.9, 1.1, 1, 10);
  const put = (list, geo, x, y, z, sx, sy, sz, ry = 0) => { const gg = geo.clone(); gg.scale(sx, sy, sz); if (ry) gg.rotateY(ry); gg.translate(x, y, z); list.push(gg); };
  for (const sg of SEGS) if (sg.bridge) {
    const hz = sg.z0 === sg.z1, len = hz ? sg.x1 - sg.x0 : sg.z1 - sg.z0, mx = (sg.x0 + sg.x1) / 2, mz = (sg.z0 + sg.z1) / 2;
    for (const sd of [-1, 1]) {
      const ox = hz ? 0 : sd * (R / 2 + 0.5), oz = hz ? sd * (R / 2 + 0.5) : 0;
      for (const y of [0.55, 1.05]) put(rail, railG, mx + ox, y, mz + oz, hz ? len : 1, 1, hz ? 1 : len, 0);
      for (let t = 0; t <= len; t += 3) { const x = hz ? sg.x0 + t : sg.x0 + ox, z = hz ? sg.z0 + oz : sg.z0 + t; put(post, postG, x, 0.55, z, 1, 1.1, 1); }
      for (let t = 10; t < len; t += 20) { const x = hz ? sg.x0 + t : sg.x0 + ox * 0.6, z = hz ? sg.z0 + oz * 0.6 : sg.z0 + t; put(pier, pierG, x, -2.5, z, 1, 5, 1); }
    }
  }
  const mk = (list, color, metal) => { if (!list.length) return; const m = new THREE.Mesh(mergeGeometries(list), new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: metal })); m.castShadow = true; m.receiveShadow = true; scene.add(m); };
  mk(rail, "#d9dde3", 0.6); mk(post, "#c7ccd3", 0.6); mk(pier, "#a8a39a", 0);
})();
// two airliners parked at the terminal
(function planes() {
  const white = new THREE.MeshStandardMaterial({ color: 0xf2f4f7, roughness: 0.4, metalness: 0.2 }), stripe = new THREE.MeshStandardMaterial({ color: 0xff4fd8, roughness: 0.5 }), dark = new THREE.MeshStandardMaterial({ color: 0x223040, roughness: 0.3, metalness: 0.5 });
  for (const [x, z, a] of [[95, 700, 0.1], [205, 705, -0.12]]) {
    const p = new THREE.Group(); p.position.set(x, 0, z); p.rotation.y = a;
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(1.9, 26, 6, 14), white); body.rotation.z = Math.PI / 2; body.position.y = 3.2; p.add(body);
    const st = new THREE.Mesh(new THREE.CylinderGeometry(1.92, 1.92, 22, 14, 1, true, Math.PI * 0.42, Math.PI * 0.16), stripe); st.rotation.z = Math.PI / 2; st.position.y = 3.2; p.add(st);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(7, 0.35, 32), white); wing.position.set(1, 2.4, 0); p.add(wing);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(4.5, 6, 0.35), stripe); tail.position.set(-13, 6.5, 0); tail.rotation.z = -0.35; p.add(tail);
    const stab = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.25, 11), white); stab.position.set(-13.5, 3.8, 0); p.add(stab);
    for (const sz of [-6, 6]) { const eng = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.8, 3.6, 12), dark); eng.rotation.z = Math.PI / 2; eng.position.set(3, 1.6, sz); p.add(eng); }
    const cock = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.5, 2.2), dark); cock.position.set(14.6, 3.9, 0); p.add(cock);
    for (const gx of [9, -2]) { const gear = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.5, 10), dark); gear.rotation.x = Math.PI / 2; gear.position.set(gx, 0.45, 0); p.add(gear); }
    p.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    scene.add(p);
  }
})();

// Ocean with a drifting wave texture.
const waveCanvas = document.createElement("canvas"); waveCanvas.width = waveCanvas.height = 128;
(function () {
  const g = waveCanvas.getContext("2d"); g.fillStyle = "#1a7fb3"; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = "rgba(255,255,255,0.25)"; g.lineWidth = 3;
  for (let k = 0; k < 6; k++) { g.beginPath(); g.arc(20 + ((k * 47) % 100), 15 + k * 20, 12, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); }
})();
const waveTex = new THREE.CanvasTexture(waveCanvas);
waveTex.wrapS = waveTex.wrapT = THREE.RepeatWrapping; waveTex.repeat.set(120, 120); waveTex.colorSpace = THREE.SRGBColorSpace;
const ocean = new THREE.Mesh(new THREE.PlaneGeometry(4800, 4800), landscape(new THREE.MeshStandardMaterial({map:waveTex,roughness:.23,metalness:.24}),'sea'));
ocean.rotation.x = -Math.PI / 2; ocean.position.set((LAND.x0 + LAND.x1) / 2, -0.15, (LAND.z0 + LAND.z1) / 2);
scene.add(ocean);
// ponds get a real water surface too: rippled and reflective, darker and greener out in the Glades
{ const pondMat = ocean.material.clone(), swampMat = ocean.material.clone(); pondMat.color = new THREE.Color(0x6f9fb0); swampMat.color = new THREE.Color(0x4a6656);
  const disc = new THREE.CircleGeometry(1, 40); disc.rotateX(-Math.PI / 2);
  for (const b of LAND_LIST) if (b.pond && !b.pond.pool) {
    const m = new THREE.Mesh(disc, b.district === "glades" ? swampMat : pondMat);
    m.scale.set(b.pond.rx - 0.9, 1, b.pond.rz - 0.9); m.position.set(b.pond.x, 0.03, b.pond.z); m.userData.noShadow = true; m.receiveShadow = true; scene.add(m);
  } }

// Buildings: every block merged into one mesh, with a repeating window texture that lights up at night.
function windowCanvas(lit) {
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const g = c.getContext("2d"), r = rng(lit ? 9 : 9);
  g.fillStyle = lit ? "#000" : "#e6e6e6"; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    const on = r() < 0.45;
    g.fillStyle = lit ? (on ? pick(["#ffd98a", "#ffe9b8", "#9fe7ff", "#ffb3e6"], r) : "#000") : "#2a3346";
    g.fillRect(x * 64 + 12, y * 64 + 14, 40, 34);
    if (!lit) { g.fillStyle = "rgba(255,255,255,0.18)"; g.fillRect(x * 64 + 12, y * 64 + 14, 40, 6); }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
const trimMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
const lampMat = new THREE.MeshBasicMaterial({ color: 0xffe2a8, toneMapped: false });
const signMats = [];
const buildingMat = brickWalls(new THREE.MeshStandardMaterial({ map: windowCanvas(false), emissiveMap: windowCanvas(true), emissive: 0xffffff,
  emissiveIntensity: 0, vertexColors: true, roughness: 0.85, metalness: 0.05 }));

function mergeBoxes(list, uvMode) {
  const pos = [], nor = [], uv = [], col = [], idx = [], brk = [];
  const c = new THREE.Color();
  for (const b of list) {
    const geo = new THREE.BoxGeometry(b.w, b.h, b.d);
    geo.translate(b.x + b.w / 2, b.y + b.h / 2, b.z + b.d / 2);
    const p = geo.attributes.position, n = geo.attributes.normal, u = geo.attributes.uv, base = pos.length / 3;
    c.set(b.color);
    const skip = b.hollow ? 12 : 0; // a hollow box has no top or bottom
    for (let k = 0; k < p.count; k++) {
      pos.push(p.getX(k), p.getY(k), p.getZ(k)); nor.push(n.getX(k), n.getY(k), n.getZ(k));
      col.push(c.r, c.g, c.b); if (uvMode) brk.push(b.brick || 0);
      const face = Math.floor(k / 4);              // 0 +x, 1 -x, 2 +y, 3 -y, 4 +z, 5 -z
      if (!uvMode || b.plain || face === 2 || face === 3) uv.push(0.01, 0.01);
      else if (face < 2) uv.push(u.getX(k) * Math.max(1, Math.round(b.d / 3.8)) / 4, u.getY(k) * Math.max(1, Math.round(b.h / 3.3)) / 4); // whole windows only
      else uv.push(u.getX(k) * Math.max(1, Math.round(b.w / 3.8)) / 4, u.getY(k) * Math.max(1, Math.round(b.h / 3.3)) / 4);
    }
    for (let k = 0; k < geo.index.count; k++) if (!skip || k < 12 || k >= 24) idx.push(geo.index.getX(k) + base);
    geo.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); if (uvMode) g.setAttribute("aBrick", new THREE.Float32BufferAttribute(brk, 1));
  g.setIndex(idx);
  return g;
}
(function buildMeshes() {
  const boxes = [], trims = [], panes = [];
  for (const col of blocks) for (const b of col) for (const s of b.buildings) {
    boxes.push({ x: s.x, y: CEIL, z: s.z, w: s.w, h: s.h - CEIL, d: s.d, color: s.color, hollow: true, brick: s.brick }, ...s.plan.hut, ...s.plan.cap); boxes.push(...s.plan.outer.map((o) => (o.brick ? { ...o, brick: s.brick } : o)));
    if (s.brick && !s.trim) { // a stepped stone cornice along the top, and a stone band over the ground floor
      const st = pick(["#cfc3ab", "#b9ad98", "#a79c8b", "#d8cfbd"], rng(Math.round(s.x * 7 + s.z * 13))); for (const [y, h, e] of [[s.h - 0.5, 0.2, 0.1], [s.h - 0.3, 0.16, 0.2], [s.h - 0.14, 0.18, 0.32], [3.02, 0.2, 0.09]]) boxes.push({ x: s.x - e, z: s.z - e, w: s.w + 2 * e, d: 0.6 + e, y, h, color: st, plain: true }, { x: s.x - e, z: s.z + s.d - 0.6, w: s.w + 2 * e, d: 0.6 + e, y, h, color: st, plain: true }, { x: s.x - e, z: s.z + 0.6, w: 0.6 + e, d: s.d - 1.2, y, h, color: st, plain: true }, { x: s.x + s.w - 0.6, z: s.z + 0.6, w: 0.6 + e, d: s.d - 1.2, y, h, color: st, plain: true });
    } panes.push(...s.plan.panes);
    if (s.trim) {
      const t = 0.35, y = s.h - 0.2;
      trims.push({ x: s.x - 0.05, y, z: s.z - 0.05, w: s.w + 0.1, h: t, d: t, color: s.trim }, { x: s.x - 0.05, y, z: s.z + s.d - t + 0.05, w: s.w + 0.1, h: t, d: t, color: s.trim },
        { x: s.x - 0.05, y, z: s.z - 0.05, w: t, h: t, d: s.d + 0.1, color: s.trim }, { x: s.x + s.w - t + 0.05, y, z: s.z - 0.05, w: t, h: t, d: s.d + 0.1, color: s.trim });
      trims.push({ x: s.x - 0.08, y: 0, z: s.z - 0.08, w: 0.3, h: s.h, d: 0.3, color: s.trim }, { x: s.x + s.w - 0.22, y: 0, z: s.z + s.d - 0.22, w: 0.3, h: s.h, d: 0.3, color: s.trim });
      if (!s.noCap) {
        const by = 3.1, bt = 0.22;  // a glowing band at street level
        trims.push({ x: s.x - 0.1, y: by, z: s.z - 0.1, w: s.w + 0.2, h: bt, d: bt, color: s.trim }, { x: s.x - 0.1, y: by, z: s.z + s.d - bt + 0.1, w: s.w + 0.2, h: bt, d: bt, color: s.trim },
          { x: s.x - 0.1, y: by, z: s.z - 0.1, w: bt, h: bt, d: s.d + 0.2, color: s.trim }, { x: s.x + s.w - bt + 0.1, y: by, z: s.z - 0.1, w: bt, h: bt, d: s.d + 0.2, color: s.trim });
      }
    }
    if (s.label) {
      const c = document.createElement("canvas"); c.width = 512; c.height = 96;
      const g = c.getContext("2d"); g.font = "900 64px 'Trebuchet MS', sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      g.shadowColor = s.trim; g.shadowBlur = 18; g.fillStyle = s.trim; g.fillText(s.label, 256, 50);
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, fog: false }));
      sp.scale.set(22, 4.1, 1); sp.position.set(s.x + s.w / 2, s.h + 4, s.z + s.d / 2); scene.add(sp);
    }
  }
  scene.add(new THREE.Mesh(mergeBoxes(boxes, true), buildingMat));
  scene.add(new THREE.Mesh(mergeBoxes(trims, false), trimMat));
  { const g = new THREE.Mesh(mergeBoxes(panes, false), new THREE.MeshStandardMaterial({ color: 0x9fc4cf, transparent: true, opacity: 0.26, roughness: 0.05, metalness: 0.3, depthWrite: false })); g.userData.noShadow = true; scene.add(g); }

  // storefronts: awnings, doors and neon signs
  const decor = [];
  for (const st of STORES) {
    decor.push({ x: st.cx - 4, y: 3.4, z: st.front - 2.2, w: 8, h: 0.25, d: 2.3, color: st.color });
    const sign = document.createElement("canvas"); sign.width = 512; sign.height = 128;
    const g = sign.getContext("2d"); g.fillStyle = "#120a1e"; g.fillRect(0, 0, 512, 128);
    g.font = "900 70px 'Trebuchet MS', sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.shadowColor = st.color; g.shadowBlur = 24; g.fillStyle = st.color; g.fillText(st.name, 256, 66); g.shadowBlur = 0;
    g.strokeStyle = st.color; g.lineWidth = 6; g.strokeRect(6, 6, 500, 116);
    const tex = new THREE.CanvasTexture(sign); tex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }); signMats.push(m);
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(9, 2.25), m);
    plane.rotation.y = Math.PI; plane.position.set(st.cx, st.kind === "shop" ? 5.4 : 6.2, st.front - 0.1); scene.add(plane);

  }
  scene.add(new THREE.Mesh(mergeBoxes(decor, false), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 })));

  // street lights on every block corner
  const spots = [];
  for (const col of blocks) for (const b of col) for (const [cx, cz] of [[b.x0 + 0.8, b.z0 + 0.8], [b.x0 + b.S - 0.8, b.z0 + b.S - 0.8]]) spots.push([cx, cz]);
  const poleGeo = new THREE.CylinderGeometry(0.08, 0.11, 6, 6); poleGeo.translate(0, 3, 0);
  const headGeo = new THREE.BoxGeometry(0.9, 0.18, 0.4); headGeo.translate(0.35, 6, 0);
  const poles = new THREE.InstancedMesh(poleGeo, new THREE.MeshStandardMaterial({ color: 0x2b2b33, roughness: 0.6 }), spots.length);
  const heads = new THREE.InstancedMesh(headGeo, lampMat, spots.length);
  const mm = new THREE.Matrix4(), qq = new THREE.Quaternion();
  spots.forEach(([x, z], k) => { qq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-(B / 2 - (z % B)), B / 2 - (x % B))); mm.compose(new THREE.Vector3(x, 0, z), qq, new THREE.Vector3(1, 1, 1)); poles.setMatrixAt(k, mm); heads.setMatrixAt(k, mm); spots[k].push(Math.atan2(-(B / 2 - (z % B)), B / 2 - (x % B))); }); poles.frustumCulled = heads.frustumCulled = false; lampRig = { spots, poles, heads };
  scene.add(poles, heads);

  // ramps
  const stripe = document.createElement("canvas"); stripe.width = 64; stripe.height = 64;
  { const g = stripe.getContext("2d"); g.fillStyle = "#ffcc33"; g.fillRect(0, 0, 64, 64); g.fillStyle = "#222"; for (let k = -64; k < 64; k += 16) { g.beginPath(); g.moveTo(k, 64); g.lineTo(k + 8, 64); g.lineTo(k + 72, 0); g.lineTo(k + 64, 0); g.fill(); } }
  const stripeTex = new THREE.CanvasTexture(stripe); stripeTex.colorSpace = THREE.SRGBColorSpace; stripeTex.wrapS = stripeTex.wrapT = THREE.RepeatWrapping; stripeTex.repeat.set(2, 1);
  for (const rp of RAMPS) {
    const g = new THREE.Group(), slope = Math.atan2(rp.h, rp.l), len = Math.hypot(rp.l, rp.h);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(len, 0.25, rp.w), new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.6 }));
    deck.rotation.z = slope; deck.position.set(0, rp.h / 2, 0); g.add(deck);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.3, rp.h, rp.w), new THREE.MeshStandardMaterial({ color: 0x6b4f2a })); back.position.set(rp.l / 2 - 0.15, rp.h / 2, 0); g.add(back);
    g.position.set(rp.x, 0, rp.z); g.rotation.y = -rp.a; scene.add(g);
  }

  // trees: palms everywhere, bald cypress hung with moss out in the Glades
  const trees = [], tr = rng(5150);
  for (const col of blocks) for (const b of col) {
    const glades = b.district === "glades";
    for (const [x, z] of b.palms) trees.push({ x, z, kind: glades && tr() < 0.6 ? "cypress" : "palm" });
    if (glades && b.lot) for (let k = 0; k < 10; k++) {
      const L = b.lot, x = L.x + 2 + tr() * (L.w - 4), z = L.z + 2 + tr() * (L.d - 4);
      if (solidAt(x, z) || (b.pond && Math.hypot((x - b.pond.x) / (b.pond.rx + 2), (z - b.pond.z) / (b.pond.rz + 2)) < 1)) continue;
      trees.push({ x, z, kind: "cypress" });
    }
  }
  for (const [x, z] of beachPalms) trees.push({ x, z, kind: "palm" });
  forest = makeTrees(scene, trees.filter((t) => !solidAt(t.x, t.z)));
  for (const c of forest.colliders) { const key = Math.floor(c.x / B) + "," + Math.floor(c.z / B); if (!TREE_GRID.has(key)) TREE_GRID.set(key, []); TREE_GRID.get(key).push(c); }
})();
const alleys = makeAlleys(scene, LAND_LIST);
for (const c of alleys.colliders) { const key = Math.floor(c.x / B) + "," + Math.floor(c.z / B); if (!TREE_GRID.has(key)) TREE_GRID.set(key, []); TREE_GRID.get(key).push(c); }

// Soft round shadow under cars and people.
const blobTex = (() => {
  const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d");
  const gr = g.createRadialGradient(32, 32, 4, 32, 32, 32); gr.addColorStop(0, "rgba(0,0,0,0.55)"); gr.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
})();
const blobMat = new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false });
const blobGeo = new THREE.PlaneGeometry(1, 1); blobGeo.rotateX(-Math.PI / 2);
function blob(sx, sz) { const m = new THREE.Mesh(blobGeo, blobMat); m.scale.set(sx, 1, sz); m.position.y = 0.03; return m; }

// ---------- vehicles ----------
const KINDS = {
  sport: { name: "Vapor GT", len: 4.4, wid: 2.0, h: 1.1, maxV: 46, acc: 26, turn: 2.4, colors: ["#ff3b8d", "#ffffff", "#22d3ee", "#f5d90a", "#a855f7"] },
  sedan: { name: "Cruiser", len: 4.6, wid: 2.1, h: 1.45, maxV: 34, acc: 18, turn: 2.1, colors: ["#7b8a9c", "#c0392b", "#2e86de", "#e8e1d0", "#16a085", "#6c5ce7", "#d35400"] },
  van: { name: "Beach Van", len: 5.2, wid: 2.3, h: 2.2, maxV: 27, acc: 13, turn: 1.8, colors: ["#f0e6d2", "#e17055", "#00b894", "#74b9ff"] },
  taxi: { name: "Cab", len: 4.6, wid: 2.1, h: 1.45, maxV: 35, acc: 19, turn: 2.1, colors: ["#ffcc00"] },
  police: { name: "Patrol Car", len: 4.7, wid: 2.1, h: 1.45, maxV: 42, acc: 24, turn: 2.3, colors: ["#f2f2f2"] },
  muscle: { name: "Thunder", len: 4.9, wid: 2.15, h: 1.25, maxV: 45, acc: 28, turn: 2.05, colors: ["#d63031", "#111111", "#fdcb6e", "#0984e3"] },
  super: { name: "Phantom X", len: 4.5, wid: 2.05, h: 1.0, maxV: 57, acc: 34, turn: 2.6, colors: ["#00e5ff", "#ff2d95", "#f5f5f5", "#7bff4f"] },
  bicycle: { name: "BMX Bike", len: 1.8, wid: 0.6, h: 1.0, maxV: 16, acc: 10, turn: 3.0, two: true, pedal: true, seat: 0.95, wheelR: 0.34, colors: ["#ff3b8d", "#22d3ee", "#ffd84f", "#7bff4f", "#f5f5f5"] },
  motorbike: { name: "Sparrow 600", len: 2.2, wid: 0.8, h: 1.1, maxV: 52, acc: 32, turn: 2.8, two: true, seat: 0.88, wheelR: 0.38, colors: ["#d63031", "#111111", "#0984e3", "#fdcb6e", "#a855f7"] },
};
const geoCache = {}, matCache = {};
const box = (w, h, d) => { const k = `b${w},${h},${d}`; return geoCache[k] || (geoCache[k] = new THREE.BoxGeometry(w, h, d)); };
const mat = (color, opts = {}) => {
  const k = color + JSON.stringify(opts);
  return matCache[k] || (matCache[k] = new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.25, ...opts }));
};
const wheelGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.32, 12); wheelGeo.rotateX(Math.PI / 2);
const glassMat = new THREE.MeshStandardMaterial({ color: 0x13202e, roughness: 0.08, metalness: 0.7, transparent: true, opacity: 0.55 });
const wreckMat = new THREE.MeshStandardMaterial({ color: 0x222226, roughness: 0.9 });
const headMat = new THREE.MeshBasicMaterial({ color: 0xfff3c2, toneMapped: false }), tailMat = new THREE.MeshBasicMaterial({ color: 0xff2a3d });
const redOn = new THREE.MeshBasicMaterial({ color: 0xff2a3d }), redOff = new THREE.MeshBasicMaterial({ color: 0x551018 });
const blueOn = new THREE.MeshBasicMaterial({ color: 0x2a7dff }), blueOff = new THREE.MeshBasicMaterial({ color: 0x10204a });

function bikeMesh(kind, color) {
  const K = KINDS[kind], g = new THREE.Group(), lean = new THREE.Group(); g.add(lean);
  const paint = mat(color), dark = mat("#1b1b20", { roughness: 0.6 }), chrome = mat("#c8ced6", { metalness: 0.8, roughness: 0.25 });
  const moto = kind === "motorbike", R = K.wheelR, half = K.len / 2 - R;
  const wGeo = new THREE.TorusGeometry(R, moto ? 0.1 : 0.045, 8, 20);
  const wheels = [half, -half].map((x) => { const w = new THREE.Mesh(wGeo, dark); w.position.set(x, R, 0); lean.add(w); return w; });
  if (moto) {
    for (const x of [half, -half]) { const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.16, 10), chrome); hub.rotation.x = Math.PI / 2; hub.position.set(x, R, 0); lean.add(hub); }
    const tank = new THREE.Mesh(box(0.8, 0.35, 0.42), paint); tank.position.set(0.2, 0.92, 0); lean.add(tank);
    const engine = new THREE.Mesh(box(0.6, 0.4, 0.36), chrome); engine.position.set(0.05, 0.55, 0); lean.add(engine);
    const seatM = new THREE.Mesh(box(0.7, 0.12, 0.34), dark); seatM.position.set(-0.4, 0.86, 0); lean.add(seatM);
    const tailB = new THREE.Mesh(box(0.45, 0.16, 0.3), paint); tailB.position.set(-0.8, 0.85, 0); lean.add(tailB);
    const fork = new THREE.Mesh(box(0.08, 0.7, 0.3), chrome); fork.position.set(half - 0.05, 0.75, 0); fork.rotation.z = 0.35; lean.add(fork);
    const lamp = new THREE.Mesh(box(0.1, 0.16, 0.2), headMat); lamp.position.set(half + 0.12, 0.98, 0); lean.add(lamp);
    const tl = new THREE.Mesh(box(0.06, 0.08, 0.16), tailMat); tl.position.set(-1.03, 0.88, 0); lean.add(tl);
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.9, 8), chrome); pipe.rotation.z = Math.PI / 2 - 0.15; pipe.position.set(-0.5, 0.45, 0.2); lean.add(pipe);
  } else {
    const tube = (x1, y1, x2, y2) => { const len = Math.hypot(x2 - x1, y2 - y1), m = new THREE.Mesh(box(len, 0.06, 0.06), paint); m.position.set((x1 + x2) / 2, (y1 + y2) / 2, 0); m.rotation.z = Math.atan2(y2 - y1, x2 - x1); lean.add(m); };
    tube(-half, R, 0, 0.42); tube(0, 0.42, half - 0.05, 0.85); tube(-half, R, -0.2, 0.85); tube(-0.2, 0.85, half - 0.05, 0.85); tube(0, 0.42, -0.2, 0.85); tube(half, R, half - 0.05, 0.95);
    const seatM = new THREE.Mesh(box(0.28, 0.06, 0.14), dark); seatM.position.set(-0.22, 0.92, 0); lean.add(seatM);
    const crank = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.05, 10), chrome); crank.rotation.x = Math.PI / 2; crank.position.set(0, 0.42, 0); lean.add(crank);
  }
  const bars = new THREE.Mesh(box(0.06, 0.06, moto ? 0.75 : 0.6), dark); bars.position.set(half - (moto ? 0.15 : 0.08), moto ? 1.12 : 1.02, 0); lean.add(bars);
  g.add(blob(K.len * 1.3, 1.0));
  g.userData = { body: moto ? lean.children.find((m) => m.geometry && m.material === paint) : null, lean, seat: lean, wheels, wheelR: R, bike: true };
  return g;
}
// ---------- cars: curved bodies, glass cabins, clear-coated paint, proper wheels ----------
let carEnv = null;
function paintMat(color) { // car paint with a clear coat and its own soft reflections
  const k = "paint" + color; if (matCache[k]) return matCache[k];
  if (!carEnv&&!renderer.software) { const pm = new THREE.PMREMGenerator(renderer); carEnv = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose(); }
  return (matCache[k] = new THREE.MeshPhysicalMaterial({ color, metalness: 0.45, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.07, envMap: carEnv, envMapIntensity: 0.55 }));
}
const trimMatDark = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.55, metalness: 0.3 });
const chromeMat = new THREE.MeshStandardMaterial({ color: 0xc9ced6, roughness: 0.18, metalness: 0.95 });
const tyreMat = new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.92 });
const rimMat = new THREE.MeshStandardMaterial({ color: 0xb9bec6, roughness: 0.3, metalness: 0.9 });
const plateMat = new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.6 });
const CAR_SHAPE = { // where the windscreen starts, the roof runs, the rear glass ends (fractions of length), cabin height (of h)
  sedan: { ws: 0.2, rf: 0.02, rb: -0.24, rg: -0.36, cab: 0.48, nose: 0.1, tail: 0.04 },
  taxi: { ws: 0.2, rf: 0.02, rb: -0.24, rg: -0.36, cab: 0.48, nose: 0.1, tail: 0.04 },
  police: { ws: 0.2, rf: 0.02, rb: -0.24, rg: -0.36, cab: 0.48, nose: 0.1, tail: 0.04 },
  sport: { ws: 0.14, rf: -0.06, rb: -0.2, rg: -0.44, cab: 0.42, nose: 0.16, tail: 0.06 },
  super: { ws: 0.24, rf: -0.03, rb: -0.18, rg: -0.42, cab: 0.4, nose: 0.2, tail: 0.02 },
  muscle: { ws: 0.06, rf: -0.1, rb: -0.28, rg: -0.38, cab: 0.42, nose: 0.06, tail: 0.04 },
  van: { ws: 0.44, rf: 0.36, rb: -0.48, rg: -0.5, cab: 0.52, nose: 0.12, tail: 0.0 },
};
function wheelMesh(R = 0.4, Wt = 0.3) {
  const w = new THREE.Group();
  const prof = [[R * 0.62, -Wt / 2], [R * 0.9, -Wt / 2], [R, -Wt / 2 + 0.05], [R, Wt / 2 - 0.05], [R * 0.9, Wt / 2], [R * 0.62, Wt / 2]].map(([r, y]) => new THREE.Vector2(r, y));
  const tyre = new THREE.Mesh(geoCache["tyre" + R] || (geoCache["tyre" + R] = new THREE.LatheGeometry(prof, 22).rotateX(Math.PI / 2)), tyreMat); w.add(tyre);
  const rim = new THREE.Mesh(geoCache["rim" + R] || (geoCache["rim" + R] = new THREE.CylinderGeometry(R * 0.64, R * 0.64, Wt * 0.8, 18).rotateX(Math.PI / 2)), rimMat); w.add(rim);
  for (const sd of [-1, 1]) {
    const face = new THREE.Group(); face.position.z = sd * Wt * 0.41; w.add(face);
    for (let k = 0; k < 5; k++) { const sp = new THREE.Mesh(box(R * 0.12, R * 0.56, 0.03), chromeMat); sp.rotation.z = (k / 5) * Math.PI * 2; sp.position.set(Math.sin(-sp.rotation.z) * R * 0.3, Math.cos(sp.rotation.z) * R * 0.3, 0); face.add(sp); }
    const hub = new THREE.Mesh(geoCache.hub || (geoCache.hub = new THREE.CylinderGeometry(R * 0.16, R * 0.16, 0.05, 12).rotateX(Math.PI / 2)), trimMatDark); face.add(hub);
    const disc = new THREE.Mesh(geoCache["disc" + R] || (geoCache["disc" + R] = new THREE.CylinderGeometry(R * 0.58, R * 0.58, 0.012, 18).rotateX(Math.PI / 2)), trimMatDark); disc.position.z = -sd * 0.02; face.add(disc);
  }
  return w;
}
function carMesh(kind, color) {
  if (KINDS[kind].two) return bikeMesh(kind, color);
  const K = KINDS[kind], g = new THREE.Group(), L = K.len, Wd = K.wid, H = K.h, C = CAR_SHAPE[kind] || CAR_SHAPE.sedan;
  const paint = paintMat(color), y0 = 0.3, yb = 0.42 + H * 0.5, cabH = H * C.cab, R = 0.4, wx = L * 0.32;
  const key = `car:${kind}`;
  // the lower body: a side profile with wheel arches, extruded and rounded
  if (!geoCache[key]) {
    const sh = new THREE.Shape(), ar = 0.5, ang = Math.asin((y0 - R) / ar);
    sh.moveTo(-L / 2 + 0.1, y0);
    sh.lineTo(-wx - ar * Math.cos(ang), y0); sh.absarc(-wx, R, ar, Math.PI - ang, ang, true);
    sh.lineTo(wx - ar * Math.cos(ang), y0); sh.absarc(wx, R, ar, Math.PI - ang, ang, true);
    sh.lineTo(L / 2 - 0.08, y0);
    sh.quadraticCurveTo(L / 2 + 0.04, y0 + 0.02, L / 2 + 0.03, y0 + 0.16);
    sh.lineTo(L / 2 + 0.02, yb - C.nose - 0.06);
    sh.quadraticCurveTo(L / 2, yb - C.nose + 0.02, L / 2 - 0.2, yb - C.nose * 0.55);
    sh.lineTo(L * C.ws + 0.06, yb);
    sh.lineTo(L * C.rg - 0.02, yb);
    sh.lineTo(-L / 2 + 0.22, yb - C.tail);
    sh.quadraticCurveTo(-L / 2 - 0.02, yb - C.tail, -L / 2 - 0.03, yb - C.tail - 0.14);
    sh.lineTo(-L / 2 - 0.03, y0 + 0.14);
    sh.quadraticCurveTo(-L / 2 - 0.02, y0, -L / 2 + 0.1, y0);
    const bev = 0.07, gb = new THREE.ExtrudeGeometry(sh, { depth: Wd - bev * 2, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 3, curveSegments: 12 });
    gb.translate(0, 0, -(Wd - bev * 2) / 2); geoCache[key] = gb;
    // the cabin: glass all round
    const gl = new THREE.Shape([[L * C.ws, yb], [L * C.rf, yb + cabH], [L * C.rb, yb + cabH], [L * C.rg, yb]].map(([x, y]) => new THREE.Vector2(x, y)));
    const gc = new THREE.ExtrudeGeometry(gl, { depth: Wd * 0.8, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 2 }); gc.translate(0, 0, -Wd * 0.4); geoCache[key + "g"] = gc;
    const rf = new THREE.Shape([[L * C.rf + 0.02, yb + cabH - 0.02], [L * C.rb - 0.02, yb + cabH - 0.02], [L * C.rb - 0.04, yb + cabH + 0.04], [L * C.rf - 0.02, yb + cabH + 0.04]].map(([x, y]) => new THREE.Vector2(x, y)));
    const gr = new THREE.ExtrudeGeometry(rf, { depth: Wd * 0.84, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2 }); gr.translate(0, 0, -Wd * 0.42); geoCache[key + "r"] = gr;
  }
  const body = new THREE.Mesh(geoCache[key], paint); body.userData.paint = true; g.add(body);
  const cab = new THREE.Mesh(geoCache[key + "g"], glassMat); g.add(cab);
  const roof = new THREE.Mesh(geoCache[key + "r"], paint); roof.userData.paint = true; g.add(roof);
  // pillars along the glass edges (A at the windscreen, B in the middle, C at the rear glass)
  const pillar = (x0, y0p, x1, y1p, z, t = 0.07) => { const len = Math.hypot(x1 - x0, y1p - y0p), m = new THREE.Mesh(box(len, t, 0.06), paint); m.position.set((x0 + x1) / 2, (y0p + y1p) / 2, z); m.rotation.z = Math.atan2(y1p - y0p, x1 - x0); m.userData.paint = true; g.add(m); };
  for (const sz of [-1, 1]) {
    const z = sz * (Wd * 0.4 + 0.02);
    pillar(L * C.ws, yb, L * C.rf, yb + cabH, z); pillar(L * C.rg, yb, L * C.rb, yb + cabH, z);
    if (kind !== "super" && kind !== "sport") { const bx = (L * C.rf + L * C.rb) / 2 + 0.05; pillar(bx, yb, bx, yb + cabH, z, 0.08); }
    // door seams, handles, a mirror
    for (const dx of kind === "van" ? [L * 0.2] : [L * C.ws - 0.05, (L * C.rf + L * C.rb) / 2 + 0.05, kind === "sedan" || kind === "taxi" || kind === "police" ? L * C.rg + 0.1 : null]) if (dx !== null) { const sm = new THREE.Mesh(box(0.012, yb - y0 - 0.12, 0.012), trimMatDark); sm.position.set(dx, (yb + y0) / 2 + 0.02, sz * (Wd / 2 + 0.002)); g.add(sm); }
    const hd = new THREE.Mesh(box(0.14, 0.03, 0.03), chromeMat); hd.position.set((L * C.rf + L * C.rb) / 2 + 0.25, yb - 0.1, sz * (Wd / 2 + 0.01)); g.add(hd);
    const mr = new THREE.Mesh(box(0.16, 0.1, 0.12), paint); mr.position.set(L * C.ws - 0.05, yb + 0.12, sz * (Wd / 2 + 0.06)); mr.userData.paint = true; g.add(mr);
    // arch liners
    for (const ax of [-wx, wx]) { const t = new THREE.Mesh(geoCache.arch || (geoCache.arch = new THREE.TorusGeometry(0.47, 0.03, 6, 16, Math.PI)), trimMatDark); t.position.set(ax, R, sz * (Wd / 2 - 0.02)); g.add(t); }
  }
  // wheels: tyres, rims, spokes
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const w = wheelMesh(R, 0.3); w.position.set(sx * wx, R, sz * (Wd / 2 - 0.12)); g.add(w);
    w.rotation.order = "YZX"; w.userData.front = sx > 0; (g.userData.wheels = g.userData.wheels || []).push(w);
  }
  // front: grille, bumper, plate, headlights; back: bumper, plate, tail lights
  const grille = new THREE.Mesh(box(0.05, 0.18, Wd * 0.46), trimMatDark); grille.position.set(L / 2 + 0.03, yb - C.nose - 0.18, 0); g.add(grille);
  for (let k = 0; k < 3; k++) { const sl = new THREE.Mesh(box(0.055, 0.018, Wd * 0.44), chromeMat); sl.position.set(L / 2 + 0.032, yb - C.nose - 0.24 + k * 0.06, 0); g.add(sl); }
  for (const bx of [L / 2 + 0.05, -L / 2 - 0.05]) { const bp = new THREE.Mesh(box(0.12, 0.13, Wd * 0.96), trimMatDark); bp.position.set(bx, y0 + 0.1, 0); g.add(bp); const pl = new THREE.Mesh(box(0.02, 0.11, 0.36), plateMat); pl.position.set(bx + Math.sign(bx) * 0.065, y0 + 0.13, 0); g.add(pl); }
  g.userData.tail = new THREE.MeshBasicMaterial({ color: 0xff2a3d, toneMapped: false });
  for (const sz of [-1, 1]) {
    const hl = new THREE.Mesh(box(0.06, 0.12, 0.42), headMat); hl.position.set(L / 2 + 0.02, yb - C.nose - 0.08, sz * (Wd / 2 - 0.3)); g.add(hl);
    const hr = new THREE.Mesh(box(0.04, 0.16, 0.48), chromeMat); hr.position.set(L / 2 + 0.005, yb - C.nose - 0.08, sz * (Wd / 2 - 0.3)); g.add(hr);
    const tl = new THREE.Mesh(box(0.06, 0.12, 0.46), g.userData.tail); tl.position.set(-L / 2 - 0.03, yb - C.tail - 0.1, sz * (Wd / 2 - 0.3)); g.add(tl);
  }
  if (kind === "sport") for (const sz of [-0.22, 0.22]) { const st = new THREE.Mesh(box(L * 0.42, 0.012, 0.2), paintMat("#ffffff")); st.position.set(L * 0.3, yb + 0.006, sz); g.add(st); }
  if (kind === "police") {
    const doors = new THREE.Mesh(box(L * 0.34, yb - y0 - 0.18, Wd + 0.004), trimMatDark); doors.position.set(-0.1, (yb + y0) / 2 + 0.04, 0); g.add(doors);
    const bar = new THREE.Mesh(box(0.3, 0.06, Wd * 0.8), trimMatDark); bar.position.set((L * C.rf + L * C.rb) / 2, yb + cabH + 0.09, 0); g.add(bar);
    const r = new THREE.Mesh(box(0.28, 0.14, Wd * 0.36), redOff), bl = new THREE.Mesh(box(0.28, 0.14, Wd * 0.36), blueOff);
    r.position.set(bar.position.x, bar.position.y + 0.09, -Wd * 0.19); bl.position.set(bar.position.x, bar.position.y + 0.09, Wd * 0.19);
    g.add(r, bl); g.userData.lights = [r, bl];
  }
  if (kind === "taxi") { const sgn = new THREE.Mesh(box(0.32, 0.24, 0.8), new THREE.MeshBasicMaterial({ color: 0xfff6a8 })); sgn.position.set((L * C.rf + L * C.rb) / 2, yb + cabH + 0.16, 0); g.add(sgn); }
  if (kind === "sport" || kind === "super") {
    const wing = new THREE.Mesh(box(0.34, 0.05, Wd * 0.94), trimMatDark); wing.position.set(-L / 2 + 0.22, yb - C.tail + 0.26, 0); g.add(wing);
    for (const sz of [-1, 1]) { const st = new THREE.Mesh(box(0.08, 0.24, 0.05), trimMatDark); st.position.set(-L / 2 + 0.25, yb - C.tail + 0.12, sz * Wd * 0.34); g.add(st); }
  }
  if (kind === "super") for (const sz of [-1, 1]) { const glow = new THREE.Mesh(box(L * 0.6, 0.04, 0.04), new THREE.MeshBasicMaterial({ color, toneMapped: false })); glow.position.set(0, y0 + 0.04, sz * (Wd / 2 + 0.01)); g.add(glow); }
  if (kind === "muscle") {
    const scoop = new THREE.Mesh(box(0.9, 0.14, 0.62), trimMatDark); scoop.position.set(L * 0.27, yb + 0.05, 0); g.add(scoop);
    for (const sz of [-0.28, 0.28]) { const st = new THREE.Mesh(box(L * 0.44, 0.012, 0.16), trimMatDark); st.position.set(L * 0.28, yb + 0.006, sz); g.add(st); }
  }
  g.add(blob(L * 1.5, Wd * 1.9));
  g.userData.body = body; g.userData.seat = g; g.userData.wheelR = R;
  g.userData.roofY = yb + cabH + 0.04; g.userData.seatX = kind === "van" ? L * 0.12 : -L * 0.1;
  return g;
}

const vehicles = [], peds = [];
function makeVehicle(kind, x, z, a, driver, color) {
  const K = KINDS[kind];
  color = color || pick(K.colors);
  const v = { kind, K, x, z, a, vx: 0, vz: 0, sp: 0, driver, color, hp: 100, maxHp: 100, wrecked: false, burnT: 0,
    node: null, stun: 0, stuck: 0, revT: 0, mode: "traffic", r: (K.len + K.wid) / 4 + 0.15, crashCd: 0, mesh: carMesh(kind, color),
    y: 0, vy: 0, air: false, airT: 0, waterT: 0, sunk: false, sinkT: 0 };
  v.mesh.rotation.order = "YZX";
  v.mesh.traverse((o) => { if (o.isMesh && o.material !== blobMat && !o.material.transparent) o.castShadow = true; });
  scene.add(v.mesh);
  if (driver === "ai") setDriverMesh(v, civLook()); else if (driver === "cop") setDriverMesh(v, copLook());
  vehicles.push(v);
  return v;
}
function removeVehicle(k) { scene.remove(vehicles[k].mesh); vehicles.splice(k, 1); }
function setDriverMesh(v, look) {
  const holder = v.mesh.userData.seat;
  if (v.riderMesh) { v.riderMesh.parent && v.riderMesh.parent.remove(v.riderMesh); v.riderMesh = null; }
  if (!look || !holder) return;
  let m;
  if (CITY) { // the player, police (navy, cap) or anyone from the crowd, seated by IK
    m = cityRider(v.K.two, look === PLAYER_LOOK ? PLAYER_CITY : look.crook ? crookCity() : look.hat === "police" ? copCity() : civCity());
    if (v.K.two) m.position.set(v.kind === "motorbike" ? -0.35 : -0.25, v.K.seat - 0.95, 0);
    else { const sc = Math.min(1, (v.mesh.userData.roofY - 0.55) / 1.12); m.scale.setScalar(sc); m.position.set(v.mesh.userData.seatX - 0.15, 0.55 - 0.92 * sc, -v.K.wid * 0.2); }
    holder.add(m); v.riderMesh = m; m.updateMatrixWorld(true); citySeat(m, v.K.two); return;
  }
  if (v.K.two) {
    m = personMesh(look); m.userData.shadow.visible = false;
    m.position.set(v.kind === "motorbike" ? -0.35 : -0.25, v.K.seat - 0.95, 0);
  } else {
    const sc = Math.min(1, (v.mesh.userData.roofY - 0.55) / (1.12 * (look.h || 1)));
    m = driverBust(look); m.scale.setScalar(sc); m.position.set(v.mesh.userData.seatX - 0.15, 0.55 - 0.92 * (look.h || 1) * sc, -v.K.wid * 0.2);
  }
  holder.add(m); v.riderMesh = m;
}
function wreckLook(v) { v.mesh.traverse((o) => { if (o.isMesh && o.material !== blobMat && o.material !== glassMat) o.material = wreckMat; }); }

// the road network: crossings at (i*B, j*B); a direction is open where a road (or bridge) runs that way
const dirsFrom = (i, j) => [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dz]) => roadEdge(i, j, dx, dz));
const NODES = []; for (let i = I0; i <= I1; i++) for (let j = J0; j <= J1; j++) if (dirsFrom(i, j).length) NODES.push({ i, j });
function nearestNode(x, z) { let best = NODES[0], bd = Infinity; for (const n of NODES) { const d = (n.i * B - x) ** 2 + (n.j * B - z) ** 2; if (d < bd) { bd = d; best = n; } } return best; }
// Lane point where a car heading (dx, dz) reaches intersection (i, j); traffic keeps right.
const lanePoint = (n) => ({ x: n.i * B - n.dz * (R / 4), z: n.j * B + n.dx * (R / 4) });

function spawnTraffic(near, minD, maxD, driver = "ai", kind) {
  for (let tries = 0; tries < 24; tries++) {
    const nd = NODES[Math.floor(Math.random() * NODES.length)], i = nd.i, j = nd.j;
    const d = Math.hypot(i * B - near.x, j * B - near.z);
    if (d < minD || d > maxD) continue;
    const [dx, dz] = pick(dirsFrom(i, j));
    const start = lanePoint({ i, j, dx, dz });
    if (vehicles.some((v) => dist(v, start) < 10)) continue;
    const k = kind || (driver === "cop" ? "police" : pick(["sedan", "sedan", "sedan", "taxi", "van", "sport", "motorbike", "muscle"]));
    const v = makeVehicle(k, start.x + dx * 5, start.z + dz * 5, Math.atan2(dz, dx), driver);
    v.node = { i: i + dx, j: j + dz, dx, dz }; v.sp = 8;
    return v;
  }
  return null;
}
function spawnParked() {
  const r = rng(77);
  const curbs = SEGS.filter((sg) => !sg.bridge);
  for (let k = 0; k < 60; k++) {
    const sg = curbs[Math.floor(r() * curbs.length)], vertical = sg.x0 === sg.x1, side = r() < 0.5 ? -1 : 1;
    let x, z, a;
    if (vertical) { x = sg.x0 + side * (R / 2 - 1.6); z = sg.z0 + R / 2 + 8 + r() * (B - R - 16); a = side > 0 ? Math.PI / 2 : -Math.PI / 2; }
    else { x = sg.x0 + R / 2 + 8 + r() * (B - R - 16); z = sg.z0 + side * (R / 2 - 1.6); a = side > 0 ? 0 : Math.PI; }
    if (inWater(x, z)) continue;
    makeVehicle(pick(["sedan", "sedan", "sport", "van", "taxi", "motorbike"], r), x, z, a, null).parked = true;
  }
  // bikes on the beaches and in the parks
  for (let k = 0; k < 14; k++) {
    let x, z;
    if (k < 8) { const bp = beachPalms[Math.floor(r() * beachPalms.length)]; x = bp[0] + 3; z = bp[1] + 3; }
    else { const parks = blocks.flat().filter((b) => b.type === "park"); const b = parks[k % parks.length]; x = b.lot.x + 3 + r() * (b.lot.w - 6); z = b.lot.z + 3 + r() * (b.lot.d - 6); }
    makeVehicle(k % 3 === 2 ? "motorbike" : "bicycle", x, z, r() * 6, null).parked = true;
  }
}

// ---------- people ----------
const SHIRTS = ["#ff6b6b", "#feca57", "#48dbfb", "#ff9ff3", "#1dd1a1", "#f368e0", "#54a0ff", "#ffffff", "#ff9f43"];
const SKIN = ["#f1c27d", "#e0ac69", "#c68642", "#8d5524", "#ffdbac", "#5c3a21", "#a86b3c"];
// Characters: low-poly people built from parts, each with their own look.
const partCache = {};
function partBox(w, h, d, pivotTop = false) {
  const k = `${w},${h},${d},${pivotTop}`;
  if (!partCache[k]) { const g = new THREE.BoxGeometry(w, h, d); if (pivotTop) g.translate(0, -h / 2, 0); partCache[k] = g; }
  return partCache[k];
}
const headGeo = new THREE.SphereGeometry(0.2, 14, 10), handGeo = new THREE.SphereGeometry(0.075, 8, 6), neckGeo = new THREE.CylinderGeometry(0.08, 0.09, 0.14, 8);
const gunGeo = new THREE.BoxGeometry(0.11, 1, 0.13); gunGeo.translate(0, -0.5, 0);
const gunMat = new THREE.MeshStandardMaterial({ color: 0x1c1c22, roughness: 0.4, metalness: 0.6 });
const batMat = new THREE.MeshStandardMaterial({ color: 0xb07a45, roughness: 0.7 });
const starGeo = new THREE.OctahedronGeometry(0.08), starMat = new THREE.MeshBasicMaterial({ color: 0xffe14a });
const HAIRS = ["#2d1b0e", "#6b3e1f", "#e8c26b", "#111111", "#b5651d", "#d9d9d9", "#a0522d"];
const PANTS = ["#2b2f3a", "#3d5a80", "#c2b280", "#f0f0f0", "#5c4033", "#1f3b2c", "#7a7f87", "#e17055"];
const SHOES = ["#222222", "#f2f2f2", "#b33939", "#2e86de", "#6b4f2a", "#ffd84f"];
const JACKETS = ["#2b2b33", "#f2f2f2", "#8a5cff", "#1e6f8a", "#c0392b", "#16a085"];
const flatMat = (c) => mat(c, { metalness: 0, roughness: 0.85 });
const patternCache = {};
function hawaiiMat(base) {
  if (patternCache[base]) return patternCache[base];
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext("2d"), r = rng(parseInt(base.slice(1), 16));
  g.fillStyle = base; g.fillRect(0, 0, 64, 64);
  for (let k = 0; k < 9; k++) {
    const x = r() * 64, y = r() * 64; g.fillStyle = pick(["#ffffff", "#ffe14a", "#ff6fb5", "#4fe3a0", "#7fd8ff"], r);
    for (let q = 0; q < 5; q++) { const a = (q * Math.PI * 2) / 5; g.beginPath(); g.arc(x + Math.cos(a) * 3.5, y + Math.sin(a) * 3.5, 2.6, 0, 7); g.fill(); }
    g.fillStyle = "#ffcc33"; g.beginPath(); g.arc(x, y, 1.6, 0, 7); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return (patternCache[base] = new THREE.MeshStandardMaterial({ map: t, roughness: 0.85 }));
}
// Faces are painted onto a small canvas: eyes with whites and pupils, brows, a mouth, sometimes lashes, freckles or a beard.
const faceGeo = new THREE.PlaneGeometry(0.34, 0.36), faceCache = {};
function faceMat(L) {
  const fem = ["long", "pony", "bun"].includes(L.hair), beard = !fem && L.beard;
  const key = `${L.skin}|${L.hairColor}|${fem}|${beard}|${L.mood || 0}|${L.freckles ? 1 : 0}`;
  if (faceCache[key]) return faceCache[key];
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext("2d");
  const shade = (hex, k) => { const n = parseInt(hex.slice(1), 16); const f = (v) => Math.max(0, Math.min(255, Math.round(v * k))); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; };
  for (const ex of [20, 44]) {
    g.fillStyle = "#ffffff"; g.beginPath(); g.ellipse(ex, 26, 6.5, 5.5, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#3b2a1a"; g.beginPath(); g.arc(ex + 1, 27, 3.6, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#0d0d0d"; g.beginPath(); g.arc(ex + 1, 27, 2, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#ffffff"; g.beginPath(); g.arc(ex - 0.5, 25.5, 1.1, 0, Math.PI * 2); g.fill();
    g.strokeStyle = L.hairColor || "#2d1b0e"; g.lineWidth = 2.6; g.lineCap = "round";
    g.beginPath(); g.moveTo(ex - 6, 17 + (L.mood === 1 ? (ex < 32 ? -1 : 1) : 0)); g.lineTo(ex + 6, 16 + (L.mood === 1 ? (ex < 32 ? 2 : -2) : 0)); g.stroke();
    if (fem) { g.strokeStyle = "#111"; g.lineWidth = 1.4; for (const dx of [-5, -2, 2]) { g.beginPath(); g.moveTo(ex + dx, 21.5); g.lineTo(ex + dx - 1, 19.5); g.stroke(); } }
  }
  if (L.freckles) { g.fillStyle = shade(L.skin, 0.75); for (const [x, y] of [[14, 36], [18, 38], [46, 36], [50, 38], [16, 40], [48, 40]]) { g.beginPath(); g.arc(x, y, 0.9, 0, 7); g.fill(); } }
  g.fillStyle = "rgba(255,120,120,0.25)"; g.beginPath(); g.ellipse(14, 38, 5, 3, 0, 0, 7); g.ellipse(50, 38, 5, 3, 0, 0, 7); g.fill();
  if (beard) { g.fillStyle = L.hairColor || "#2d1b0e"; g.globalAlpha = 0.85; g.beginPath(); g.moveTo(8, 38); g.quadraticCurveTo(32, 66, 56, 38); g.quadraticCurveTo(32, 54, 8, 38); g.fill(); g.globalAlpha = 1; }
  g.strokeStyle = fem ? "#b0405a" : shade(L.skin, 0.55); g.lineWidth = fem ? 3 : 2.4; g.lineCap = "round";
  g.beginPath();
  if (L.mood === 1) { g.moveTo(25, 47); g.lineTo(39, 46); } else g.arc(32, 41, 8, 0.35, Math.PI - 0.35);
  g.stroke();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return (faceCache[key] = new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2 }));
}
function addHair(body, L) {
  const m = flatMat(L.hairColor || "#2d1b0e");
  const add = (w, h, d, x, y, z, material = m) => { const o = new THREE.Mesh(partBox(w, h, d), material); o.position.set(x, y, z); body.add(o); return o; };
  const ball = (x, y, z, sc) => { const b = new THREE.Mesh(handGeo, m); b.scale.setScalar(sc); b.position.set(x, y, z); body.add(b); };
  switch (L.hair) {
    case "short": add(0.4, 0.12, 0.42, -0.02, 2.08, 0); add(0.12, 0.26, 0.42, -0.17, 1.95, 0); break;
    case "long": add(0.42, 0.12, 0.44, -0.02, 2.08, 0); add(0.12, 0.6, 0.44, -0.19, 1.8, 0); for (const z of [-0.2, 0.2]) add(0.26, 0.44, 0.06, -0.04, 1.86, z); break;
    case "pony": add(0.42, 0.12, 0.44, -0.02, 2.08, 0); add(0.12, 0.26, 0.42, -0.17, 1.95, 0); add(0.1, 0.4, 0.12, -0.28, 1.8, 0); break;
    case "mohawk": add(0.38, 0.17, 0.08, -0.02, 2.15, 0); break;
    case "bun": add(0.4, 0.1, 0.42, -0.02, 2.07, 0); add(0.12, 0.22, 0.42, -0.17, 1.96, 0); ball(-0.12, 2.17, 0, 1.6); break;
    case "curly": for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; ball(-0.03 + Math.cos(a) * 0.12, 2.05, Math.sin(a) * 0.14, 1.5); } ball(-0.03, 2.12, 0, 1.6); break;
    case "slick": add(0.42, 0.08, 0.42, -0.03, 2.08, 0); add(0.14, 0.22, 0.42, -0.18, 1.97, 0); add(0.1, 0.06, 0.4, 0.13, 2.1, 0); break;
  }
  if (L.hat === "cap") { add(0.44, 0.12, 0.46, -0.01, 2.13, 0, flatMat(L.hatColor)); add(0.22, 0.03, 0.38, 0.25, 2.08, 0, flatMat(L.hatColor)); }
  if (L.hat === "bucket") { add(0.42, 0.15, 0.44, -0.01, 2.14, 0, flatMat(L.hatColor)); add(0.58, 0.03, 0.6, -0.01, 2.07, 0, flatMat(L.hatColor)); }
  if (L.hat === "police") { add(0.46, 0.14, 0.46, 0, 2.14, 0, flatMat("#1b2a55")); add(0.16, 0.03, 0.42, 0.25, 2.08, 0, flatMat("#111111")); add(0.02, 0.06, 0.08, 0.235, 2.16, 0, flatMat("#ffd84f")); }
}
// ---- rounded, detailed people: each body segment is one merged mesh with vertex colors ----
const pMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0 });
const PPG = new Map();
const ppGeo = (key, make) => { let g = PPG.get(key); if (!g) { g = make(); PPG.set(key, g); } return g; };
const pSph = (lo) => ppGeo("s" + (lo ? 1 : 0), () => new THREE.SphereGeometry(1, lo ? 10 : 18, lo ? 8 : 12));
const pCap = (r, l) => ppGeo(`c${r},${l}`, () => new THREE.CapsuleGeometry(r, l, 4, 10));
const pCyl = (a, b, h) => ppGeo(`y${a},${b},${h}`, () => new THREE.CylinderGeometry(a, b, h, 12));
const pBox = (w, h, d) => ppGeo(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
const pTor = (r, t, arc) => ppGeo(`t${r},${t},${arc}`, () => new THREE.TorusGeometry(r, t, 6, 18, arc));
const pCone = (r, h) => ppGeo(`k${r},${h}`, () => new THREE.ConeGeometry(r, h, 7));
const pHair = ppGeo("hair", () => new THREE.SphereGeometry(1, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.56));
const ppShade = (hex, k) => { const c = new THREE.Color(hex); c.multiplyScalar(k); return "#" + c.getHexString(); };
// parts are laid out facing -z, then turned so people face +x like the rest of the game
const _ppConv = new THREE.Matrix4().makeRotationY(-Math.PI / 2);
const _ppM = new THREE.Matrix4(), _ppQ = new THREE.Quaternion(), _ppE = new THREE.Euler(), _ppV = new THREE.Vector3(), _ppS = new THREE.Vector3(), _ppC = new THREE.Color();
function ppMerge(list) {
  const done = []; let total = 0;
  for (const p of list) {
    const g = p.g.index ? p.g.toNonIndexed() : p.g.clone();
    const r = p.r || [0, 0, 0], s = p.s || [1, 1, 1], q = p.p || [0, 0, 0];
    _ppE.set(r[0], r[1], r[2]); _ppQ.setFromEuler(_ppE); _ppV.set(q[0], q[1], q[2]); _ppS.set(s[0], s[1], s[2]);
    _ppM.compose(_ppV, _ppQ, _ppS).premultiply(_ppConv); g.applyMatrix4(_ppM);
    done.push([g, p.c]); total += g.attributes.position.count;
  }
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), col = new Float32Array(total * 3);
  let o = 0;
  for (const [g, c] of done) {
    const n = g.attributes.position.count; pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
    _ppC.set(c); for (let i = 0; i < n; i++) { col[(o + i) * 3] = _ppC.r; col[(o + i) * 3 + 1] = _ppC.g; col[(o + i) * 3 + 2] = _ppC.b; }
    o += n; g.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3)); geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.computeBoundingSphere();
  return new THREE.Mesh(geo, pMat);
}
const ppAt = (o, x, y, z) => o.position.set(-z, y, x); // joint offsets use the same -z-forward layout
// A City People townsperson, wrapped with the same extras as personMesh (dizzy stars, soft blob shadow).
// the two heroes: Rosa (starts at Mangrove Motors) and Dex (starts out in the Glades)
const HEROES = [
  { name: "Rosa", color: "#ff7a59", city: { char: "casual_Female_G", palette: "people_pal_s4" } },
  { name: "Dex", color: "#2ee6d6", city: { char: "casual_Male_K", palette: "people_pal_s9" } },
];
let hero = 0;
let PLAYER_CITY = HEROES[0].city; // the body you're in right now (one of the townsfolk models)
function cityPerson(opts) {
  const { body, ctl } = CITY.make(opts), g = new THREE.Group(); g.add(body);
  if (opts && opts !== PLAYER_CITY && !HEROES.some((h) => h.city === opts)) ctl.idle = ctl.sex === "f" ? "idle_f1" : "idle_m1"; // on duty: they stand, they don't dance
  const stars = new THREE.Group(); for (let k = 0; k < 3; k++) stars.add(new THREE.Mesh(starGeo, starMat)); stars.visible = false; g.add(stars);
  g.add(blob(1.2, 1.2)); const shadow = g.children[g.children.length - 1];
  g.userData = { body, stars, shadow, city: ctl };
  if (opts) { // the player's extras: arm bones for the IK that holds and reloads guns, and the bat
    const B = ctl.bones, u = g.userData;
    u.arms = [B.bip_L_UpperArm, B.bip_R_UpperArm]; u.elbows = [B.bip_L_Forearm, B.bip_R_Forearm];
    u.elbows[0].userData.handBone = B.bip_L_Hand; u.elbows[1].userData.handBone = B.bip_R_Hand;
    u.gun = new THREE.Mesh(gunGeo, gunMat); u.gun.visible = false; g.add(u.gun);
  }
  return g;
}
// Everyone in Port Solace is one of the same townsfolk models: police in navy with a peaked cap, the gang in green
// with a yellow bandana, drivers, shop clerks and the story cast picked from the same set.
const ADULTS = ["casual_Male_G", "casual_Female_G", "casual_Male_K", "casual_Female_K", "tradesperson_man", "Doctor_Male_B", "worker_Male_constructor_B"];
const adult = () => pick(CITY && CITY.chars ? ADULTS.filter((c) => CITY.chars.includes(c)) : ADULTS);
function copCap(h) { // navy peaked police cap with a gold badge
  const g = new THREE.Group(), r = Math.max(0.095, h.r * 1.04), navy = new THREE.MeshStandardMaterial({ color: 0x1b2a55, roughness: 0.6 });
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.08, r, 0.075, 18), navy); crown.position.y = -0.012; g.add(crown);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.16, r * 1.08, 0.018, 18), navy); top.position.y = 0.033; g.add(top);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.012, r * 1.012, 0.022, 18, 1, true), new THREE.MeshStandardMaterial({ color: 0x0c0c10, roughness: 0.4 })); band.position.y = -0.036; g.add(band);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.9, r * 0.9, 0.008, 16, 1, false, -Math.PI / 2, Math.PI), new THREE.MeshStandardMaterial({ color: 0x0a0a0d, roughness: 0.25, metalness: 0.2 }));
  brim.scale.set(1, 1, 0.75); brim.position.set(0, -0.046, r * 0.55); brim.rotation.x = 0.12; g.add(brim);
  const badge = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.006), new THREE.MeshStandardMaterial({ color: 0xffcf4a, roughness: 0.3, metalness: 0.8 })); badge.position.set(0, 0.0, r * 1.05); g.add(badge);
  g.position.y = 0.0; g.userData.dy = -0.035; return wear(g, h, -0.03);
}
const rag = (color) => (h) => bandana(h, color);
function mask(h) { // a dark cloth tied over the nose and mouth, and a beanie
  const g = new THREE.Group(), r = Math.max(0.09, h.r * 1.02), m = new THREE.MeshStandardMaterial({ color: 0x17181c, roughness: 0.85, side: THREE.DoubleSide });
  const cap = new THREE.Mesh(new THREE.SphereGeometry(r * 1.1, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), m); cap.scale.y = 0.95; cap.position.y = -h.h * 0.3; g.add(cap);
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.13, r * 1.13, 0.035, 18, 1, true), m); rim.position.y = -h.h * 0.3; g.add(rim);
  const cloth = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.06, r * 0.98, h.h * 0.34, 18, 1, true), m); cloth.position.y = -h.h * 0.76; g.add(cloth);
  return wear(g, h, 0);
}
function bandana(h, color = 0xffd84f) { // a bandana tied round the forehead, knot at the back
  const g = new THREE.Group(), r = Math.max(0.09, h.r * 1.02), y = new THREE.MeshStandardMaterial({ color, roughness: 0.75 });
  const band = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.03, r * 1.06, 0.045, 18, 1, true), y); g.add(band);
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), y); knot.position.set(0, -0.005, -r * 1.05); g.add(knot);
  for (const sd of [-1, 1]) { const tail = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.08, 0.008), y); tail.position.set(sd * 0.02, -0.045, -r * 1.08); tail.rotation.z = sd * 0.25; g.add(tail); }
  return wear(g, h, -h.h * 0.32);
}
function wear(g, h, dy) { const w = new THREE.Group(); g.position.y += dy; w.add(g); return w; }
const copCity = () => ({ char: pick(["casual_Male_G", "casual_Male_K", "casual_Female_G", "casual_Female_K", "tradesperson_man"]), palette: "people_pal_cop", hat: copCap });
const gangCity = () => ({ char: pick(["casual_Male_G", "casual_Male_K", "casual_Female_K", "worker_Male_constructor_B"]), palette: "people_pal_gang", hat: rag(0xffd84f) });
const rivalCity = () => ({ char: pick(["casual_Male_G", "casual_Male_K", "casual_Female_K"]), hat: rag(0xb03cff) });
const crookCity = () => ({ char: pick(["casual_Male_G", "casual_Male_K", "casual_Female_K", "casual_Female_G"]), hat: mask });
const civCity = () => ({ char: adult() });
// anyone sitting in a car or on a bike: legs and arms placed by IK on the bind pose
function cityRider(bike, opts = PLAYER_CITY) {
  const m = cityPerson(opts); m.userData.shadow.visible = false; m.userData.rider = { bike }; return m;
}
const _rv = new THREE.Vector3(), _rw = new THREE.Vector3(), _rp = new THREE.Vector3();
function citySeat(m, bike, pedalT = 0) {
  const u = m.userData, B = u.city.bones, W = (f, up, sd, out) => m.localToWorld(out.set(f, up, sd));
  u.body.rotation.z = bike ? -0.32 : -0.06; m.updateMatrixWorld(true);
  for (const [sd, L] of [[-1, "L"], [1, "R"]]) {
    const th = B[`bip_${L}_Thigh`], ca = B[`bip_${L}_Calf`], ft = B[`bip_${L}_Foot`];
    if (!th || !ca || !ft) continue;
    const ph = pedalT + (sd > 0 ? Math.PI : 0), lift = bike ? Math.sin(ph) * 0.12 : 0;
    th.getWorldPosition(_rp);
    m.worldToLocal(_rv.copy(_rp)); W(_rv.x + 0.44, _rv.y + 0.02 + lift, _rv.z + sd * 0.04, _rw);
    aimGroup(th, ca.getWorldPosition(_rv), _rw);
    ca.getWorldPosition(_rp); m.worldToLocal(_rv.copy(_rp)); W(_rv.x + (bike ? 0.02 : 0.12), _rv.y - 0.42, _rv.z, _rw);
    aimGroup(ca, ft.getWorldPosition(_rv), _rw);
  }
  for (const [k, sd] of [[0, -1], [1, 1]]) {
    const tgt = bike ? W(0.58, 1.1, sd * 0.3, new THREE.Vector3()) : W(0.48, 1.12, sd * 0.19, new THREE.Vector3());
    armReach(u.arms[k], u.elbows[k], tgt, W(-0.1, 0.8, sd * 0.7, _rv));
  }
}
function playerCityAnim(p, u, dt, down, swim, air) {
  const c = u.city, sp = Math.hypot(player.vx, player.vz);
  u.body.rotation.z = -Math.PI / 2 * p.fallK + (swim ? -1.3 : 0) * (1 - p.fallK) + (p.hurtT > 0 ? p.hurtT * 1.4 : 0);
  u.body.position.set(-0.9 * p.fallK, 0.12 * p.fallK - (p.landK || 0) * 0.08 + (swim ? 0.35 : 0), 0);
  if (down) c.play(c.idle, 0, 0.12);
  else if (swim) c.play("jog", 0.7);
  else if (air) c.play("jog", 0.25, 0.12);
  else if (sp > 3.4) c.play("run", sp / 4.6);
  else if (sp > 2.1) c.play("jog", sp / 2.9);
  else if (sp > 0.3) c.play("walk", sp / 1.45);
  else c.play("idle_m1", 1);
  c.update(dt, false);
}
const _pw = new THREE.Vector3(), _pt2 = new THREE.Vector3(), _pq = new THREE.Quaternion(), _pd = new THREE.Vector3();
const PW = (m, f, up, sd, out) => m.localToWorld(out.set(f, up, sd));
function cityFists(u, m) {
  if (!(player.aimT > 0 || player.punchT > 0)) return;
  m.updateMatrixWorld(true);
  const k = player.punchT > 0 ? Math.sin((1 - player.punchT / 0.22) * Math.PI) : 0;
  armReach(u.arms[0], u.elbows[0], PW(m, 0.3, 1.42, -0.1, _pt2), PW(m, -0.1, 0.9, -0.6, _pw));
  armReach(u.arms[1], u.elbows[1], PW(m, 0.27 + k * 0.38, 1.4, 0.12 - k * 0.08, new THREE.Vector3()), PW(m, -0.1, 0.9, 0.6, _pw));
}
function cityBat(u, m) {
  m.updateMatrixWorld(true);
  const swing = player.punchT > 0, k = swing ? 1 - player.punchT / 0.3 : 0, e = smooth01(k);
  const hand = PW(m, lerp(0.05, 0.5, e), lerp(1.42, 1.05, e), lerp(0.28, -0.22, e), new THREE.Vector3());
  armReach(u.arms[1], u.elbows[1], hand, PW(m, -0.2, 0.9, 0.7, _pw));
  armReach(u.arms[0], u.elbows[0], PW(m, lerp(0.12, 0.42, e), lerp(1.3, 1.08, e), lerp(0.12, -0.12, e), _pt2), PW(m, -0.1, 0.9, -0.7, _pw));
  // the bat sits in the right hand, pointing up over the shoulder, then sweeping across the front
  u.elbows[1].userData.handBone.getWorldPosition(_pt2); m.worldToLocal(u.gun.position.copy(_pt2));
  _pd.set(lerp(-0.35, 0.85, e), lerp(1, 0.1, e), lerp(0.15, -0.6, e)).normalize();
  u.gun.quaternion.setFromUnitVectors(_pw.set(0, -1, 0), _pd);
}
function cityPose(p, u, dt, t, down, dead, moving, running, PP) {
  const c = u.city;
  u.body.rotation.z = -Math.PI / 2 * p.fallK + (p.hurtT > 0 ? p.hurtT * 1.4 : 0);
  u.body.position.set(-0.9 * p.fallK, 0.12 * p.fallK, 0);
  if (down || dead) c.play(c.idle, 0, 0.12);
  else if (p.state === "flee" || (running && moving)) c.play("run", 5 / 4.6);
  else if (moving && p.state === "job") c.play(c.style, Math.hypot(p.vx, p.vz) / c.gait);
  else if (moving && p.speed > 0.05) c.play(c.style, p.speed / c.gait);
  else c.play(c.idle, 1);
  const far = Math.hypot(p.x - PP.x, p.z - PP.z), aiming = !!p.weapon && p.aimT > 0 && !down && !dead;
  if (aiming && !(moving && running)) c.play(c.idle, 1, 0.15);
  c.castShadows(far < 28); // nearby people cast real shadows, the rest keep the soft blob
  c.update(dt, far > 45 && !aiming);
  if ((p.hands || p.spray || p.cuff || p.punchK > 0) && !down && !dead && far < 60) { // hands up, spraying, cuffed or pulling at a door
    const m = p.mesh, B = c.bones; if (!u.arms) { u.arms = [B.bip_L_UpperArm, B.bip_R_UpperArm]; u.elbows = [B.bip_L_Forearm, B.bip_R_Forearm]; u.elbows[0].userData.handBone = B.bip_L_Hand; u.elbows[1].userData.handBone = B.bip_R_Hand; }
    m.updateMatrixWorld(true); const sh = Math.sin(t * 22 + p.x) * 0.012;
    if (p.hands) for (const [k, q] of [[0, -1], [1, 1]]) armReach(u.arms[k], u.elbows[k], PW(m, 0.12, 2.0 + sh * q, 0.27 * q, _pt2), PW(m, -0.1, 1.5, 0.7 * q, _pw));
    else if (p.cuff) for (const [k, q] of [[0, -1], [1, 1]]) armReach(u.arms[k], u.elbows[k], PW(m, -0.24, 0.96, 0.05 * q, _pt2), PW(m, -0.35, 1.2, 0.6 * q, _pw));
    else if (p.spray) { armReach(u.arms[1], u.elbows[1], PW(m, 0.5, 1.45 + Math.sin(t * 2.6) * 0.32, 0.12 + Math.sin(t * 4.1) * 0.12, _pt2), PW(m, -0.1, 0.9, 0.6, _pw)); if (!p.can) { p.can = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.17, 10), new THREE.MeshStandardMaterial({ color: 0xff3d8b, roughness: 0.35, metalness: 0.4 })); m.add(p.can); } B.bip_R_Hand.getWorldPosition(_pt3); m.worldToLocal(p.can.position.copy(_pt3)); p.can.position.x += 0.05; p.can.position.y += 0.05; }
    else { const e = Math.abs(Math.sin(t * 7)); armReach(u.arms[1], u.elbows[1], PW(m, 0.25 + e * 0.35, 1.2, 0.12, _pt2), PW(m, -0.2, 0.9, 0.6, _pw)); armReach(u.arms[0], u.elbows[0], PW(m, 0.42, 1.1, -0.18, _pt3), PW(m, -0.2, 0.9, -0.6, _pw)); }
  }
  if (p.can) p.can.visible = !!p.spray; p.punchK = Math.max(0, (p.punchK || 0) - dt * 4);
  if (p.weapon) {
    const m = p.mesh;
    if (aiming) { // a two-handed grip at shoulder height, pointing where they face (they turn to you to shoot)
      m.updateMatrixWorld(true);
      armReach(u.arms[1], u.elbows[1], PW(m, 0.5, 1.36, 0.07, _pt2), PW(m, -0.15, 0.85, 0.7, _pw));
      armReach(u.arms[0], u.elbows[0], PW(m, 0.45, 1.33, -0.03, _pt3), PW(m, -0.15, 0.85, -0.7, _pw));
    }
    pedGunCity(p, m, u, aiming);
  }
  u.stars.visible = down && !dead;
  if (down && !dead) u.stars.children.forEach((s, k) => { const a = t * 4 + (k * Math.PI * 2) / 3; s.position.set(Math.cos(a) * 0.35 + 0.9, 0.7, Math.sin(a) * 0.35); });
}
function personMesh(L) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const st = L.style || "tee", skin = L.skin, shirt = L.shirt, pants = L.pants, shoe = L.shoes || "#222222", hairC = L.hairColor || "#222222", dark = "#1d1d24";
  const mob = st === "mobster", suit = L.suit || "#1c2436", gold = "#e6c15a", goldD = "#a8842c";
  const jacket = st === "jacket" ? L.jacket || ppShade(shirt, 0.6) : mob ? suit : null;
  const longSleeve = st === "jacket" || st === "uniform" || mob, sleeve = st === "jacket" || mob ? jacket : shirt;
  const depth = st === "jacket" ? 0.141 : 0.132;
  // hips
  const hips = new THREE.Group(); hips.position.y = 0.92; body.add(hips);
  const H = [{ g: pSph(), c: pants, p: [0, 0.03, 0], s: [0.2, 0.15, 0.145] }, { g: pCyl(0.2, 0.2, 0.055), c: L.belt || ppShade(pants, 0.8), p: [0, 0.115, 0], s: [1.02, 1, 0.74] }];
  if (L.belt) H.push({ g: pBox(0.07, 0.05, 0.02), c: "#d9b648", p: [0, 0.115, -0.152] });
  for (const sd of [-1, 1]) H.push({ g: pBox(0.08, 0.07, 0.015), c: ppShade(pants, 0.82), p: [sd * 0.12, 0.01, -0.135] });
  hips.add(ppMerge(H));
  // legs: hip > knee > ankle
  const legs = [], knees = [], ankles = [];
  for (const sd of [-1, 1]) {
    const leg = new THREE.Group(); ppAt(leg, sd * 0.1, 0, 0); hips.add(leg);
    leg.add(ppMerge([{ g: pCap(0.088, 0.26), c: pants, p: [0, -0.21, 0] }]));
    const knee = new THREE.Group(); knee.position.y = -0.43; leg.add(knee);
    const KN = [{ g: pCap(0.077, 0.27), c: pants, p: [0, -0.2, 0] }, { g: pCyl(0.083, 0.088, 0.05), c: ppShade(pants, 0.75), p: [0, -0.38, 0] }];
    if (mob) { KN.push({ g: pBox(0.006, 0.4, 0.006), c: ppShade(pants, 1.6), p: [0, -0.18, -0.08] }, { g: pCyl(0.088, 0.09, 0.045), c: ppShade(pants, 1.25), p: [0, -0.37, 0] }); leg.children[0].geometry && leg.add(ppMerge([{ g: pBox(0.006, 0.36, 0.006), c: ppShade(pants, 1.6), p: [0, -0.2, -0.09] }])); }
    knee.add(ppMerge(KN));
    const ankle = new THREE.Group(); ankle.position.y = -0.42; knee.add(ankle);
    if (mob) ankle.add(ppMerge([ // polished two-tone dress shoes: cream with a tan toe cap and heel, thin dark sole
      { g: pSph(), c: shoe, p: [0, -0.01, -0.05], s: [0.082, 0.068, 0.165] },
      { g: pSph(true), c: "#8a5a2b", p: [0, -0.012, -0.15], s: [0.074, 0.058, 0.07] },
      { g: pSph(true), c: "#8a5a2b", p: [0, -0.01, 0.07], s: [0.075, 0.06, 0.05] },
      { g: pBox(0.15, 0.022, 0.32), c: "#1a1410", p: [0, -0.068, -0.05] },
      { g: pBox(0.045, 0.012, 0.06), c: "#1a1410", p: [0, 0.05, -0.07], r: [-0.45, 0, 0] },
    ]));
    else ankle.add(ppMerge([
      { g: pSph(), c: shoe, p: [0, -0.005, -0.045], s: [0.09, 0.075, 0.16] },
      { g: pBox(0.17, 0.03, 0.31), c: "#eeeeee", p: [0, -0.06, -0.045] },
      { g: pBox(0.1, 0.02, 0.07), c: ppShade(shoe, 1.8), p: [0, 0.05, -0.1], r: [-0.4, 0, 0] },
    ]));
    leg.userData.knee = knee; legs.push(leg); knees.push(knee); ankles.push(ankle);
  }
  // torso and clothes
  const torso = new THREE.Group(); torso.position.y = 0.1; hips.add(torso);
  const T = [
    { g: pCap(0.165, 0.24), c: shirt, p: [0, 0.26, 0], s: [1.28, 1, 0.8] },
    { g: pCyl(0.058, 0.064, 0.13), c: skin, p: [0, 0.6, 0] },
  ];
  if (st !== "tank") T.push({ g: pTor(0.072, 0.024, Math.PI * 2), c: ppShade(shirt, 0.82), p: [0, 0.545, 0], r: [Math.PI / 2, 0, 0] });
  if (st === "tee") T.push({ g: pCyl(0.055, 0.055, 0.012), c: ppShade(shirt, 1.7), p: [0, 0.34, -0.133], r: [Math.PI / 2, 0, 0] }, { g: pCyl(0.03, 0.03, 0.014), c: ppShade(shirt, 0.6), p: [0, 0.34, -0.136], r: [Math.PI / 2, 0, 0] });
  if (st === "tank") { for (const sd of [-1, 1]) T.push({ g: pBox(0.07, 0.06, 0.25), c: shirt, p: [sd * 0.12, 0.52, 0] }); T.push({ g: pSph(true), c: skin, p: [0, 0.5, -0.1], s: [0.1, 0.06, 0.04] }); }
  if (st === "hawaii") {
    T.push({ g: pBox(0.09, 0.09, 0.02), c: skin, p: [0, 0.5, -0.131], r: [0, 0, Math.PI / 4] }, { g: pBox(0.012, 0.42, 0.02), c: ppShade(shirt, 0.75), p: [0, 0.26, -0.134] });
    const fl = ["#ffffff", "#ffd84f", "#3ff7ff", "#ff9f1a"];
    [[-0.1, 0.4], [0.12, 0.33], [-0.06, 0.18], [0.09, 0.08], [-0.13, 0.04], [0.05, 0.45]].forEach(([x, y], i) => {
      T.push({ g: pSph(true), c: fl[i % 4], p: [x, y, -0.132], s: [0.035, 0.035, 0.008] }, { g: pSph(true), c: fl[(i + 1) % 4], p: [-x, y + 0.02, 0.132], s: [0.035, 0.035, 0.008] });
      T.push({ g: pSph(true), c: "#2f8f4a", p: [x + 0.035, y - 0.02, -0.131], s: [0.025, 0.012, 0.006] });
    });
  }
  if (st === "jacket") T.push({ g: pCap(0.172, 0.25), c: jacket, p: [0, 0.255, 0.008], s: [1.3, 1, 0.82] }, { g: pBox(0.12, 0.46, 0.02), c: shirt, p: [0, 0.27, -0.142] }, { g: pBox(0.05, 0.16, 0.02), c: ppShade(jacket, 0.8), p: [-0.07, 0.46, -0.143], r: [0, 0, -0.3] }, { g: pBox(0.05, 0.16, 0.02), c: ppShade(jacket, 0.8), p: [0.07, 0.46, -0.143], r: [0, 0, 0.3] });
  if (st === "uniform") {
    T.push({ g: pBox(0.05, 0.06, 0.012), c: "#ffd84f", p: [0.09, 0.38, -0.136] }, { g: pBox(0.06, 0.09, 0.03), c: "#111111", p: [-0.09, 0.4, -0.142] }, { g: pBox(0.035, 0.3, 0.012), c: "#14213d", p: [0, 0.34, -0.135] });
    for (const sd of [-1, 1]) T.push({ g: pBox(0.1, 0.025, 0.12), c: "#14213d", p: [sd * 0.18, 0.53, 0] });
  }
  if (L.acc === "chain") T.push({ g: pTor(0.1, 0.012, Math.PI * 2), c: "#ffd84f", p: [0, 0.5, -0.06], r: [1.2, 0, 0] }, { g: pSph(true), c: "#ffd84f", p: [0, 0.41, -0.13], s: [0.03, 0.03, 0.012] });
  if (mob) {
    const front = (x, depth = 0.143) => -depth * Math.sqrt(Math.max(0, 1 - (x / 0.226) ** 2)); // the jacket's front surface
    T.push({ g: pCap(0.172, 0.25), c: suit, p: [0, 0.255, 0.008], s: [1.31, 1, 0.83] }); // the jacket
    // silk shirt down the open front, with a small gold-and-cream pattern
    T.push({ g: pBox(0.13, 0.44, 0.02), c: shirt, p: [0, 0.27, -0.143] });
    for (let k = 0; k < 26; k++) { const x = ((k * 0.618) % 1 - 0.5) * 0.11, y = 0.07 + ((k * 0.381) % 1) * 0.36; T.push({ g: pSph(true), c: k % 3 ? "#c8a24a" : "#e8d6b0", p: [x, y, -0.154], s: [0.006, 0.009, 0.003], r: [0, 0, k] }); }
    // open collar: skin in a V, collar points spread over the lapels
    T.push({ g: pBox(0.1, 0.1, 0.02), c: skin, p: [0, 0.53, -0.147], r: [0, 0, Math.PI / 4] });
    for (const sd of [-1, 1]) {
      T.push({ g: pBox(0.09, 0.05, 0.012), c: ppShade(shirt, 1.15), p: [sd * 0.075, 0.535, -0.14], r: [0.3, 0, sd * 0.55] }); // collar point
      T.push({ g: pBox(0.055, 0.3, 0.018), c: ppShade(suit, 0.7), p: [sd * 0.085, 0.36, -0.15], r: [0, sd * 0.1, -sd * 0.22] }); // lapel
      T.push({ g: pBox(0.012, 0.3, 0.012), c: ppShade(suit, 1.6), p: [sd * 0.067, 0.355, -0.159], r: [0, 0, -sd * 0.22] }); // lapel edge
    }
    // pinstripes across the jacket front and back
    for (let x = -0.2; x <= 0.2001; x += 0.033) { if (Math.abs(x) < 0.08) continue; T.push({ g: pBox(0.004, 0.42, 0.004), c: "#6d7894", p: [x, 0.26, front(x) - 0.004] }); }
    for (let x = -0.2; x <= 0.2001; x += 0.033) T.push({ g: pBox(0.004, 0.42, 0.004), c: "#6d7894", p: [x, 0.26, -front(x) + 0.02] });
    // buttons, a breast pocket with a gold pocket square, flap pockets
    for (const y of [0.13, 0.05]) T.push({ g: pCyl(0.011, 0.011, 0.01), c: "#0d0d10", p: [0.09, y, -0.146], r: [Math.PI / 2, 0, 0] });
    T.push({ g: pBox(0.07, 0.008, 0.012), c: ppShade(suit, 0.7), p: [-0.13, 0.37, front(-0.13) - 0.004] }, { g: pBox(0.055, 0.04, 0.012), c: gold, p: [-0.13, 0.39, front(-0.13) - 0.006], r: [0, 0, 0.35] });
    for (const sd of [-1, 1]) T.push({ g: pBox(0.09, 0.022, 0.014), c: ppShade(suit, 0.75), p: [sd * 0.14, 0.08, front(sd * 0.14) - 0.004] });
    // the chain: a heavy gold rope round the neck, down the V, and a medallion
    T.push({ g: pTor(0.085, 0.011, Math.PI * 2), c: gold, p: [0, 0.535, -0.04], r: [1.15, 0, 0] });
    for (let k = 0; k < 6; k++) { const t = k / 5; for (const sd of [-1, 1]) T.push({ g: pSph(true), c: k % 2 ? gold : goldD, p: [sd * 0.06 * (1 - t), 0.52 - t * 0.1, -0.135 - t * 0.02], s: [0.012, 0.012, 0.012] }); }
    T.push({ g: pCyl(0.034, 0.034, 0.008), c: gold, p: [0, 0.39, -0.162], r: [Math.PI / 2, 0, 0] }, { g: pCyl(0.024, 0.024, 0.01), c: goldD, p: [0, 0.39, -0.165], r: [Math.PI / 2, 0, 0] }, { g: pSph(true), c: "#f7f0d0", p: [0, 0.39, -0.17], s: [0.01, 0.01, 0.006] });
  }
  torso.add(ppMerge(T));
  // head and face
  const head = new THREE.Group(); head.position.y = 0.66; torso.add(head);
  const mood = L.mood || 0, hs = L.hair || "short";
  const F = [
    { g: pSph(), c: skin, p: [0, 0.07, 0], s: [0.19, 0.215, 0.195] },
    { g: pSph(true), c: skin, p: [0, -0.03, -0.035], s: [0.145, 0.11, 0.15] },
    { g: pSph(true), c: ppShade(skin, 0.9), p: [-0.19, 0.06, 0.01], s: [0.035, 0.055, 0.03] },
    { g: pSph(true), c: ppShade(skin, 0.9), p: [0.19, 0.06, 0.01], s: [0.035, 0.055, 0.03] },
    { g: pSph(true), c: ppShade(skin, 0.92), p: [0, 0.035, -0.19], s: [0.028, 0.04, 0.035] },
  ];
  for (const sd of [-1, 1]) {
    if (L.acc !== "shades") { F.push({ g: pSph(true), c: "#ffffff", p: [sd * 0.07, 0.1, -0.172], s: [0.042, 0.046, 0.025] }); F.push({ g: pSph(true), c: L.eyes || "#3a2414", p: [sd * 0.07, 0.097, -0.19], s: [0.023, 0.028, 0.012] }); }
    F.push({ g: pBox(0.075, mob ? 0.026 : 0.018, 0.02), c: ppShade(hairC, 0.8), p: [sd * 0.072, 0.155, -0.172], r: [0, 0, sd * (mood ? 0.3 : mob ? 0.12 : -0.08)] });
    if (L.freckles) for (const [fx, fy] of [[0.1, 0.03], [0.125, 0.045], [0.115, 0.01]]) F.push({ g: pSph(true), c: ppShade(skin, 0.7), p: [sd * fx, fy, -0.162], s: [0.008, 0.008, 0.004] });
  }
  if (mood) F.push({ g: pBox(0.07, 0.014, 0.012), c: "#5a2420", p: [0, -0.04, -0.187] });
  else F.push({ g: pTor(0.04, 0.01, Math.PI), c: "#6a2a22", p: [0, -0.01, -0.186], r: [0, 0, Math.PI] });
  if (L.beard) F.push({ g: pSph(true), c: hairC, p: [0, -0.075, -0.095], s: [0.13, 0.075, 0.1] }, { g: pBox(0.09, 0.02, 0.02), c: hairC, p: [0, 0.0, -0.19] });
  if (L.acc === "shades") F.push({ g: pBox(0.3, 0.065, 0.03), c: "#050505", p: [0, 0.1, -0.19] }, { g: pBox(0.01, 0.015, 0.17), c: "#050505", p: [-0.17, 0.11, -0.1] }, { g: pBox(0.01, 0.015, 0.17), c: "#050505", p: [0.17, 0.11, -0.1] });
  if (L.mustache) { // a full, groomed mustache over the lip, the ends turned down a little
    F.push({ g: pCap(0.022, 0.07), c: hairC, p: [0, 0.008, -0.193], r: [0, 0, Math.PI / 2], s: [1, 1, 0.8] });
    for (const sd of [-1, 1]) F.push({ g: pCap(0.019, 0.045), c: hairC, p: [sd * 0.058, -0.008, -0.185], r: [0, sd * 0.4, Math.PI / 2 - sd * 0.75], s: [1, 1, 0.8] });
  }
  if (L.stubble) F.push({ g: pSph(true), c: ppShade(skin, 0.78), p: [0, -0.055, -0.04], s: [0.148, 0.09, 0.155] });
  if (L.acc === "aviators") { // gold-rimmed aviators with tinted teardrop lenses
    for (const sd of [-1, 1]) {
      F.push({ g: pSph(true), c: "#3a2a1a", p: [sd * 0.072, 0.092, -0.195], s: [0.052, 0.043, 0.012] });
      F.push({ g: pTor(0.05, 0.005, Math.PI * 2), c: gold, p: [sd * 0.072, 0.092, -0.197], s: [1.05, 0.85, 1] });
      F.push({ g: pBox(0.008, 0.008, 0.14), c: gold, p: [sd * 0.192, 0.105, -0.075] });
      F.push({ g: pSph(true), c: "#c99a5a", p: [sd * 0.088, 0.106, -0.206], s: [0.012, 0.008, 0.003] }); // a glint
    }
    F.push({ g: pBox(0.05, 0.007, 0.008), c: gold, p: [0, 0.122, -0.2] }, { g: pBox(0.03, 0.006, 0.008), c: gold, p: [0, 0.098, -0.205] });
  }
  if (L.acc === "bandana") {
    const bc = L.bandana || "#ffd84f";
    F.push({ g: pSph(true), c: bc, p: [0, -0.035, -0.045], s: [0.16, 0.115, 0.165] }, { g: pCone(0.05, 0.08), c: bc, p: [0, -0.13, -0.17], r: [Math.PI, 0, 0] });
  }
  // hair and hats
  const tilt = hs === "slick" ? 0.9 : 0.7;
  if (hs !== "bald" && !(mob && hs === "slick")) F.push({ g: pHair, c: hs === "mohawk" ? ppShade(hairC, 0.5) : hairC, p: [0, 0.075, 0.005], s: [0.205, 0.235, 0.212], r: [tilt, 0, 0] });
  if (hs === "short" || hs === "curly" || (hs === "slick" && !mob)) for (const sd of [-1, 1]) F.push({ g: pBox(0.03, 0.09, 0.06), c: hairC, p: [sd * 0.185, 0.08, -0.03] });
  if (hs === "long") F.push({ g: pCap(0.14, 0.22), c: hairC, p: [0, -0.08, 0.1], s: [1.35, 1, 0.55] }, { g: pCap(0.04, 0.18), c: hairC, p: [-0.17, -0.04, -0.04] }, { g: pCap(0.04, 0.18), c: hairC, p: [0.17, -0.04, -0.04] });
  if (hs === "pony") F.push({ g: pSph(true), c: L.acc === "chain" ? "#ff4fd8" : ppShade(hairC, 0.7), p: [0, 0.14, 0.2], s: [0.04, 0.04, 0.03] }, { g: pCap(0.05, 0.2), c: hairC, p: [0, 0.0, 0.24], r: [0.35, 0, 0] });
  if (hs === "bun") F.push({ g: pSph(true), c: hairC, p: [0, 0.26, 0.1], s: [0.085, 0.08, 0.085] });
  if (hs === "curly") [[0, 0.27, 0], [-0.1, 0.24, 0.04], [0.1, 0.24, 0.04], [0, 0.22, 0.13], [-0.13, 0.15, 0.1], [0.13, 0.15, 0.1], [-0.08, 0.25, -0.09], [0.08, 0.25, -0.09]].forEach(([x, y, z]) => F.push({ g: pSph(true), c: hairC, p: [x, y, z], s: [0.075, 0.07, 0.075] }));
  if (hs === "mohawk") for (const z of [-0.1, -0.03, 0.05, 0.12, 0.17]) F.push({ g: pCone(0.035, 0.17), c: hairC, p: [0, 0.3 - z * z * 3, z], r: [z * 3, 0, 0] });
  if (hs === "slick" && !mob) F.push({ g: pCap(0.08, 0.12), c: hairC, p: [0, 0.12, 0.16], r: [1.1, 0, 0], s: [1.6, 1, 0.8] });
  if (hs === "slick" && mob) { // combed straight back from a clean hairline, with a shine, short sideburns and a touch of grey
    F.push({ g: pHair, c: hairC, p: [0, 0.085, 0.012], s: [0.212, 0.245, 0.222], r: [0.32, 0, 0] });
    F.push({ g: pSph(true), c: hairC, p: [0, 0.07, 0.12], s: [0.19, 0.17, 0.1] }); // the back, down to the collar
    for (let k = 0; k < 7; k++) F.push({ g: pBox(0.005, 0.005, 0.2), c: ppShade(hairC, 2.6), p: [-0.09 + k * 0.03, 0.3 - Math.abs(k - 3) * 0.014, 0.02], r: [-0.42, 0, 0] });
    for (const sd of [-1, 1]) { F.push({ g: pBox(0.016, 0.1, 0.04), c: hairC, p: [sd * 0.192, 0.05, -0.03] }); F.push({ g: pBox(0.012, 0.045, 0.06), c: "#8d8a86", p: [sd * 0.196, 0.13, -0.01] }); }
  }
  if (L.acc === "bandana") F.push({ g: pTor(0.2, 0.025, Math.PI * 2), c: L.bandana || "#ffd84f", p: [0, 0.15, 0.0], r: [Math.PI / 2 + 0.5, 0, 0] }, { g: pSph(true), c: L.bandana || "#ffd84f", p: [0, 0.12, 0.21], s: [0.04, 0.04, 0.03] });
  const hatC = L.hatColor || "#222222";
  if (L.hat === "cap") F.push({ g: pHair, c: hatC, p: [0, 0.09, 0.005], s: [0.212, 0.23, 0.218], r: [0.55, 0, 0] }, { g: pCyl(0.15, 0.15, 0.02), c: ppShade(hatC, 0.8), p: [0, 0.19, -0.25], s: [1, 1, 0.75] }, { g: pSph(true), c: ppShade(hatC, 0.7), p: [0, 0.31, 0.03], s: [0.025, 0.02, 0.025] });
  if (L.hat === "bucket") F.push({ g: pCyl(0.17, 0.215, 0.16), c: hatC, p: [0, 0.24, 0.0] }, { g: pCyl(0.3, 0.3, 0.02), c: ppShade(hatC, 0.85), p: [0, 0.165, 0.0] });
  if (L.hat === "police") F.push({ g: pCyl(0.215, 0.205, 0.13), c: "#14213d", p: [0, 0.23, 0.0] }, { g: pCyl(0.23, 0.23, 0.035), c: "#1f3466", p: [0, 0.31, 0.0] }, { g: pCyl(0.13, 0.13, 0.02), c: "#0a0a0a", p: [0, 0.17, -0.2], s: [1, 1, 0.7], r: [-0.25, 0, 0] }, { g: pBox(0.05, 0.05, 0.012), c: "#ffd84f", p: [0, 0.25, -0.212] });
  head.add(ppMerge(F));
  // arms: shoulder > elbow > hand
  const arms = [], elbows = [];
  for (const sd of [-1, 1]) {
    const arm = new THREE.Group(); ppAt(arm, sd * 0.255, 0.47, 0); torso.add(arm);
    const up = [{ g: pSph(true), c: st === "tank" ? skin : sleeve, p: [0, -0.01, 0], s: [0.085, 0.088, 0.085] }];
    if (longSleeve) up.push({ g: pCap(0.067, 0.18), c: sleeve, p: [0, -0.15, 0] });
    else if (st === "tank") up.push({ g: pCap(0.064, 0.18), c: skin, p: [0, -0.15, 0] });
    else up.push({ g: pCyl(0.077, 0.072, 0.13), c: shirt, p: [0, -0.07, 0] }, { g: pCap(0.06, 0.15), c: skin, p: [0, -0.17, 0] });
    arm.add(ppMerge(up));
    const elbow = new THREE.Group(); elbow.position.y = -0.29; arm.add(elbow);
    const lo = [{ g: pCap(0.057, 0.15), c: longSleeve ? sleeve : skin, p: [0, -0.12, 0] }];
    if (longSleeve) lo.push({ g: pCyl(0.062, 0.062, 0.04), c: ppShade(sleeve, 0.7), p: [0, -0.22, 0] });
    if (L.acc === "chain" && sd > 0) lo.push({ g: pTor(0.06, 0.012, Math.PI * 2), c: "#ffd84f", p: [0, -0.22, 0], r: [Math.PI / 2, 0, 0] });
    if (mob) {
      lo.push({ g: pCyl(0.061, 0.06, 0.035), c: ppShade(shirt, 1.2), p: [0, -0.245, 0] }, { g: pBox(0.018, 0.018, 0.01), c: gold, p: [sd * 0.062, -0.245, 0], r: [0, Math.PI / 2, 0] }); // cuff and cufflink
      for (let k = 0; k < 7; k++) lo.push({ g: pBox(0.012, 0.004, 0.004), c: "#6d7894", p: [Math.cos(k) * 0.055, -0.12 + (k - 3) * 0.02, -0.03 + Math.sin(k) * 0.02] });
      if (sd < 0) { // the watch: a gold bracelet, a fluted bezel, a deep blue dial with gold hands
        lo.push({ g: pTor(0.05, 0.011, Math.PI * 2), c: gold, p: [0, -0.268, 0], r: [Math.PI / 2, 0, 0] }, { g: pTor(0.05, 0.006, Math.PI * 2), c: goldD, p: [0, -0.276, 0], r: [Math.PI / 2, 0, 0] });
        lo.push({ g: pCyl(0.027, 0.027, 0.016), c: gold, p: [-0.055, -0.27, 0], r: [0, 0, Math.PI / 2] }, { g: pCyl(0.02, 0.02, 0.018), c: "#0d2a5a", p: [-0.057, -0.27, 0], r: [0, 0, Math.PI / 2] });
        for (const [a2, len] of [[0.5, 0.014], [2.2, 0.01]]) lo.push({ g: pBox(0.003, len, 0.003), c: gold, p: [-0.067, -0.27 + Math.cos(a2) * len / 2, Math.sin(a2) * len / 2], r: [a2, 0, 0] });
        for (let k = 0; k < 4; k++) lo.push({ g: pBox(0.004, 0.004, 0.004), c: "#f7f0d0", p: [-0.067, -0.27 + Math.cos(k * Math.PI / 2) * 0.016, Math.sin(k * Math.PI / 2) * 0.016] });
        lo.push({ g: pBox(0.008, 0.01, 0.008), c: gold, p: [-0.05, -0.27, -0.03] }); // the crown
      } else lo.push({ g: pTor(0.013, 0.005, Math.PI * 2), c: gold, p: [-sd * 0.012, -0.335, -0.02], r: [0, Math.PI / 2, 0] }, { g: pSph(true), c: "#d8263a", p: [-sd * 0.012, -0.335, -0.033], s: [0.007, 0.007, 0.005] }); // pinky ring with a ruby
    }
    lo.push({ g: pSph(), c: skin, p: [0, -0.29, -0.005], s: [0.058, 0.072, 0.05] }, { g: pSph(true), c: skin, p: [-sd * 0.04, -0.27, -0.035], s: [0.022, 0.035, 0.022] });
    elbow.add(ppMerge(lo));
    arm.userData.elbow = elbow; arms.push(arm); elbows.push(elbow);
  }
  const gun = new THREE.Mesh(gunGeo, gunMat); gun.position.set(0, -0.3, 0); gun.scale.y = 0.4; gun.visible = false; elbows[1].add(gun);
  body.scale.set(L.w || 1, L.h || 1, L.w || 1);
  const stars = new THREE.Group(); for (let k = 0; k < 3; k++) stars.add(new THREE.Mesh(starGeo, starMat)); stars.visible = false; g.add(stars);
  g.add(blob(1.2, 1.2));
  const shadow = g.children[g.children.length - 1];
  g.userData = { body, legs, arms, stars, gun, knees, elbows, ankles, hips, torso, head, shadow };
  body.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}
// ---------- motion capture and guns in hand ----------
const MO = { hips: new THREE.Quaternion(), torso: new THREE.Quaternion(), head: new THREE.Quaternion(), armL: new THREE.Quaternion(), armR: new THREE.Quaternion(), foreL: new THREE.Quaternion(), foreR: new THREE.Quaternion(), thighL: new THREE.Quaternion(), thighR: new THREE.Quaternion(), shinL: new THREE.Quaternion(), shinR: new THREE.Quaternion(), footL: new THREE.Quaternion(), footR: new THREE.Quaternion(), hipsY: 0 };
const MO_ACC = newAcc();
function mocapPose(p, u, dt, t, isP, moving, running, air, turn, jk, PP) {
  const M = MOCAP, sp = isP ? Math.hypot(player.vx, player.vz) : moving ? (running ? 3.8 : 1.35) : 0;
  const wRun = clamp((sp - 3) / 3, 0, 1), wMove = clamp(sp / 0.9, 0, 1), wWalk = wMove * (1 - wRun), wIdle = 1 - wMove;
  if (p.mph === undefined) { p.mph = Math.random(); p.seed = Math.random() * 20; }
  p.mph = (p.mph + (dt * sp) / (1.35 + wRun * 1.35)) % 1; // one walk cycle (two steps) covers about 1.35 m, a run about 2.7 m
  p.airT = air ? (p.airT || 0) + dt : 0;
  MO_ACC.fill(0);
  if (air && M.jump) addClip(MO_ACC, M.jump, Math.min(M.jump.dur * 0.85, 0.6 + p.airT * 0.95), 1, false);
  else { addClip(MO_ACC, M.idle, t + p.seed, wIdle); addClip(MO_ACC, M.walk, p.mph * M.walk.dur, wWalk); addClip(MO_ACC, M.run || M.walk, p.mph * (M.run || M.walk).dur, wRun); }
  solve(MO_ACC, MO);
  u.body.rotation.z = p.hurtT > 0 ? p.hurtT * 1.4 : 0; u.body.position.set(0, 0, 0);
  const k = Math.min(1, jk * 1.4);
  u.hips.quaternion.slerp(MO.hips, k); u.torso.quaternion.slerp(MO.torso, k); u.head.quaternion.slerp(MO.head, k);
  for (let s2 = 0; s2 < 2; s2++) {
    const L = s2 ? "R" : "L";
    u.arms[s2].quaternion.slerp(MO["arm" + L], k); u.elbows[s2].quaternion.slerp(MO["fore" + L], k);
    u.legs[s2].quaternion.slerp(MO["thigh" + L], k); u.knees[s2].quaternion.slerp(MO["shin" + L], k); u.ankles[s2].quaternion.slerp(MO["foot" + L], k);
  }
  u.hips.position.y = 0.92 * (1 + MO.hipsY) - p.landK * 0.12;
  u.torso.rotateX(clamp(turn * wMove * 0.04, -0.2, 0.2));
  if (!isP && !player.car) { const dx = PP.x - p.x, dz = PP.z - p.z; if (dx * dx + dz * dz < 64) u.head.rotateY(-clamp(wrap(Math.atan2(dz, dx) - p.ra), -1.1, 1.1) * 0.8); }
}
// two-bone IK for a person's arm (shoulder group, elbow group, the hand 0.29 below the elbow)
const _ia = new THREE.Vector3(), _ib = new THREE.Vector3(), _ic = new THREE.Vector3(), _id = new THREE.Vector3(), _ie = new THREE.Vector3(), _if = new THREE.Vector3(), _iq = new THREE.Quaternion(), _iq2 = new THREE.Quaternion(), _ipq = new THREE.Quaternion();
function aimGroup(o, fromW, toW) {
  o.getWorldPosition(_ia); _ib.subVectors(fromW, _ia).normalize(); _ic.subVectors(toW, _ia).normalize();
  _iq.setFromUnitVectors(_ib, _ic); o.getWorldQuaternion(_iq2); _iq2.premultiply(_iq);
  o.parent.getWorldQuaternion(_ipq); o.quaternion.copy(_ipq.invert().multiply(_iq2)); o.updateMatrixWorld(true);
}
const _sh = new THREE.Vector3(), _el = new THREE.Vector3(), _hd = new THREE.Vector3(), _tg = new THREE.Vector3();
const handPos = (lo, out) => lo.userData.handBone ? lo.userData.handBone.getWorldPosition(out) : lo.localToWorld(out.set(0, -0.29, 0));
function armReach(up, lo, target, pole) {
  up.getWorldPosition(_sh); lo.getWorldPosition(_el); handPos(lo, _hd);
  const l1 = _sh.distanceTo(_el), l2 = _el.distanceTo(_hd);
  _id.subVectors(target, _sh); const d = clamp(_id.length(), Math.abs(l1 - l2) + 1e-3, (l1 + l2) * 0.999); _id.normalize();
  const ca = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1), sa = Math.sqrt(1 - ca * ca);
  _ie.subVectors(pole, _sh); _ie.addScaledVector(_id, -_ie.dot(_id)); if (_ie.lengthSq() < 1e-8) _ie.set(0, -1, 0); _ie.normalize();
  _tg.copy(_sh).addScaledVector(_id, ca * l1).addScaledVector(_ie, sa * l1);
  aimGroup(up, _el, _tg);
  handPos(lo, _hd); _if.copy(_sh).addScaledVector(_id, d); aimGroup(lo, _hd, _if);
}
let pgun = null, pgunKey = "", gunClock = 0;
const QBASE = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2); // gun -z -> person +x
function ensureGun(hide) {
  const W = WEAPONS[inv.cur], key = hide || player.car || W.melee ? "" : inv.cur;
  if (key === pgunKey) return; pgunKey = key;
  if (pgun) pgun.obj.parent && pgun.obj.parent.remove(pgun.obj); pgun = null;
  if (!key) return;
  const g = buildGun(GUN_ID[key], "#ff4fd8"), parts = {};
  g.traverse((o) => { if (["mag", "slide", "handle", "pump", "bolt", "rocket", "shell", "round"].includes(o.name)) parts[o.name] = o; });
  const flash = makeFlash(); flash.position.fromArray(g.userData.pts.muzzle); g.add(flash);
  player.mesh.add(g);
  pgun = { obj: g, parts, inner: g.children[0], flash, equipT: 0, shotAt: -9, ejected: -9, dropped: false, rocketGone: false };
}
const _gp = new THREE.Vector3(), _gq = new THREE.Quaternion(), _gE = new THREE.Euler(), _gv = new THREE.Vector3(), _gw = new THREE.Vector3(), _gl = new THREE.Vector3(), _gr = new THREE.Vector3(), _pole = new THREE.Vector3();
const smooth01 = (x) => x * x * (3 - 2 * x);
function posePlayerGun(u, m, dt) {
  const G = pgun, g = G.obj, P = g.userData.pts, id = GUN_ID[inv.cur], t = gunClock;
  G.equipT = Math.min(1, G.equipT + dt / 0.3);
  const ru = player.reload ? Math.min(0.999, player.reload.t / player.reload.dur) : -1;
  const rl = ru >= 0 ? reloadScript(id, ru, P) : null, ts = t - G.shotAt, ss = !rl && ts >= 0 && ts < 1.6 ? shotScript(id, ts) : null;
  m.updateMatrixWorld(true);
  u.arms[1].getWorldPosition(_gw); m.worldToLocal(_gw); // right shoulder, in the person's space
  const kick = KICK[id] || KICK.ar, kk = ts >= 0 ? Math.exp(-ts * 16) * (1 - Math.exp(-ts * 90)) : 0, e = 1 - smooth01(G.equipT), tl = rl ? rl.tilt : [0, 0, 0, 0, 0];
  const run = player.running && !rl ? 1 : 0; G.low = (G.low || 0) + (run - (G.low || 0)) * (1 - Math.exp(-8 * dt));
  _gq.setFromEuler(_gE.set(tl[0] + kick[1] * kk - e * 1.0 - G.low * 0.5, tl[1] + G.low * 0.4, tl[2], "YXZ"));
  g.quaternion.copy(QBASE).multiply(_gq);
  if (id === "pistol") _gp.set(0.42, _gw.y - 0.12, 0.05);
  else {
    _gp.copy(_gw).add(_gv.set(0.03, id === "rocket" ? 0.07 : -0.05, id === "rocket" ? -0.02 : -0.07));
    _gp.sub(_gv.fromArray(P.butt).applyQuaternion(g.quaternion));
  }
  _gp.add(_gv.set(0, tl[3] - e * 0.22 - G.low * 0.06, tl[4] + kick[0] * kk).applyQuaternion(QBASE));
  g.position.copy(_gp); g.updateMatrixWorld(true);
  // moving parts
  const pt = G.parts, ho = (n) => pt[n].userData.home;
  const slideBack = (rl ? rl.slide : 0) + (id === "pistol" && ts >= 0 && ts < 0.12 ? Math.min(1, ts / 0.025) * Math.max(0, 1 - (ts - 0.03) / 0.07) : 0);
  if (pt.slide) pt.slide.position.set(ho("slide")[0], ho("slide")[1], ho("slide")[2] + slideBack * 0.035);
  if (pt.handle) pt.handle.position.set(ho("handle")[0], ho("handle")[1], ho("handle")[2] + (rl ? rl.handle : 0) * 0.07);
  const pump = (rl ? rl.pump : 0) + (ss ? ss.pump : 0);
  if (pt.pump) pt.pump.position.set(ho("pump")[0], ho("pump")[1], ho("pump")[2] + pump * 0.09);
  const bUp = rl ? rl.boltUp : ss ? ss.boltUp : 0, bBack = rl ? rl.boltBack : ss ? ss.boltBack : 0;
  if (pt.bolt) { pt.bolt.position.set(ho("bolt")[0], ho("bolt")[1], ho("bolt")[2] + bBack * 0.09); pt.bolt.rotation.z = bUp * 1.2; }
  g.updateMatrixWorld(true);
  const Lh = u.body.scale.y;
  const resolve = (spec, out) => {
    if (spec[0] === "g") return g.localToWorld(out.fromArray(spec[1]));
    if (spec[0] === "h") { out.fromArray(P.handle || [0, 0, 0]); if (id === "sniper") { out.z += bBack * 0.083; out.y += bUp * 0.03; } if (id === "pistol") out.z += slideBack * 0.035; return g.localToWorld(out); }
    const b = spec[1]; return m.localToWorld(out.set(-b[2], 0.92 * Lh + b[1], b[0])); // soldier body frame -> this person
  };
  const sample = (keys, uu, out) => { let i = 0; while (i < keys.length - 1 && keys[i + 1][0] <= uu) i++; const A = keys[i], B = keys[Math.min(i + 1, keys.length - 1)]; resolve(A[1], _gl); resolve(B[1], _gr); const f = B[0] > A[0] ? smooth01(clamp((uu - A[0]) / (B[0] - A[0]), 0, 1)) : 0; return out.copy(_gl).lerp(_gr, f); };
  const lt = new THREE.Vector3(), rt = new THREE.Vector3();
  if (rl && rl.L) sample(rl.L, ru, lt); else g.localToWorld(lt.fromArray(P.fore));
  if (id === "shotgun" && (!rl || ru > 0.85)) lt.add(_gv.set(0, 0, pump * 0.09).applyQuaternion(g.getWorldQuaternion(_gq)));
  const rk = rl && rl.R ? [rl.R, ru] : ss && ss.R ? [ss.R, ss.v] : null;
  if (rk) sample(rk[0], rk[1], rt); else g.localToWorld(rt.set(0, -0.01, 0.01));
  // elbows bend down and out
  u.arms[1].getWorldPosition(_pole); m.localToWorld(_gv.set(-0.2, 0.6 * Lh, 0.9)); _pole.lerp(_gv, 1).y -= 0.6;
  armReach(u.arms[1], u.elbows[1], rt, _gv.set(_pole.x, _pole.y, _pole.z));
  m.localToWorld(_pole.set(-0.1, 0.5 * Lh, -0.8));
  armReach(u.arms[0], u.elbows[0], lt, _pole);
  // what the left hand carries
  const lw = handPos(u.elbows[0], _gw), putInHand = (o) => { o.visible = true; G.inner.worldToLocal(o.position.copy(lw)); };
  if (pt.mag) {
    const st = rl ? rl.mag : "in";
    if (st === "in") { pt.mag.visible = true; pt.mag.position.fromArray(ho("mag")); }
    else if (st === "hand") putInHand(pt.mag);
    else { if (!G.dropped) { G.dropped = true; const c = pt.mag.clone(), wq = new THREE.Quaternion(); pt.mag.getWorldPosition(_gl); pt.mag.getWorldQuaternion(wq); c.scale.setScalar(g.userData.scale || 1); spawnDebris(scene, c, _gl, wq, _gv.set(0, -0.4, 0), 0, 5, 4); } pt.mag.visible = false; }
  }
  if (!rl) G.dropped = false;
  for (const n of ["shell", "round"]) if (pt[n]) { if (rl && rl.held === n) putInHand(pt[n]); else pt[n].visible = false; }
  if (pt.rocket) {
    if (ts >= 0 && ts < 0.2 && !rl) G.rocketGone = true;
    const st = rl ? rl.rocket : G.rocketGone ? "gone" : "in"; if (rl && st === "in") G.rocketGone = false;
    if (st === "in") { pt.rocket.visible = true; pt.rocket.position.fromArray(ho("rocket")); } else if (st === "hand") putInHand(pt.rocket); else pt.rocket.visible = false;
  }
  G.flash.visible = ts >= 0 && ts < 0.05; if (G.flash.visible) G.flash.rotation.z = Math.random() * 3; G.flash.scale.setScalar(id === "shotgun" || id === "sniper" ? 1.6 : id === "smg" ? 0.8 : 1.1);
  const ej = ss ? (id === "shotgun" ? ts > 0.4 : id === "sniper" ? ss.v > 0.42 : ts > 0.01) : false;
  if (ej && G.ejected !== G.shotAt && CASE[id]) {
    G.ejected = G.shotAt; const c = casingMesh(CASE[id]), wq = g.getWorldQuaternion(new THREE.Quaternion());
    g.localToWorld(_gl.fromArray(P.eject || [0.02, 0.1, -0.1]));
    spawnDebris(scene, c, _gl, wq, _gv.set(1.6 + Math.random(), 1.4 + Math.random() * 0.8, 0.3).applyQuaternion(wq), 0, 1.6, 22);
  }
}
// police and gangs draw a pistol (or SMG) while they aim
const PEDGUN_Q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0)));
const _pt3 = new THREE.Vector3();
function pedGunCity(p, m, u, show) { // the gun sits in the right hand, barrel forward
  if (!show && !p.gunM) return;
  if (!p.gunM) { p.gunM = buildGun(p.weapon === "smg" ? "smg" : "pistol", p.kind === "cop" ? "#4f7cff" : "#3fbf6f"); p.gunM.quaternion.copy(QBASE); m.add(p.gunM); }
  p.gunM.visible = show; if (!show) return;
  u.elbows[1].userData.handBone.getWorldPosition(_pt3); m.worldToLocal(p.gunM.position.copy(_pt3)); p.gunM.position.y += 0.02; p.gunM.position.x += 0.03;
}
function pedGun(p, u, show) {
  if (!show && !p.gunM) return;
  if (!p.gunM) { p.gunM = buildGun(p.weapon === "smg" ? "smg" : "pistol", p.kind === "cop" ? "#4f7cff" : "#3fbf6f"); p.gunM.quaternion.copy(PEDGUN_Q); p.gunM.position.set(0, -0.29, 0); u.elbows[1].add(p.gunM); }
  p.gunM.visible = show;
}
// drivers are full people sitting with their hands on the wheel
function driverBust(L) {
  const m = personMesh(L), u = m.userData;
  u.shadow.visible = false;
  for (let k = 0; k < 2; k++) { u.legs[k].visible = false; u.arms[k].rotation.z = 1.05; u.elbows[k].rotation.z = 0.45; }
  u.head.rotation.y = 0;
  return m;
}
function civLook() {
  const r = Math.random, style = pick(["tee", "tee", "tank", "hawaii", "hawaii", "jacket"]);
  return { skin: pick(SKIN), shirt: pick(SHIRTS), style, jacket: pick(JACKETS), pants: pick(PANTS), shoes: pick(SHOES),
    hair: pick(["short", "short", "long", "pony", "bun", "curly", "bald", "mohawk", "slick"]), hairColor: pick(HAIRS),
    hat: r() < 0.2 ? pick(["cap", "bucket"]) : null, hatColor: pick(["#ff4fd8", "#3ff7ff", "#ffd84f", "#ffffff", "#222222", "#ff8a4f"]),
    acc: r() < 0.25 ? "shades" : r() < 0.1 ? "chain" : null, belt: r() < 0.3 ? "#3b2a1a" : null, w: 0.88 + r() * 0.28, h: 0.92 + r() * 0.14,
    beard: r() < 0.3, freckles: r() < 0.2 };
}
const copLook = () => ({ skin: pick(SKIN), shirt: "#2c4f9e", style: "uniform", pants: "#1b2440", shoes: "#111111", belt: "#111111",
  hair: "short", hairColor: pick(HAIRS), hat: "police", acc: Math.random() < 0.4 ? "shades" : null, w: 1.05, h: 1.02 });
const gangLook = () => ({ skin: pick(SKIN), shirt: "#1e7a46", style: pick(["tank", "tee", "jacket"]), jacket: "#14532d", pants: pick(["#2b2f3a", "#1a1a1a", "#3d3d3d"]),
  shoes: pick(["#f2f2f2", "#111111"]), hair: pick(["short", "bald", "mohawk", "curly"]), hairColor: "#111111", acc: "bandana", bandana: "#ffd84f", mood: 1,
  w: 1 + Math.random() * 0.15, h: 0.98 + Math.random() * 0.08 });
// you: a sharp-dressed boss. Navy pinstripe suit, open burgundy silk shirt, gold chain and medallion,
// a gold watch, a pinky ring, two-tone shoes, gold aviators, slicked-back hair and a full mustache
const PLAYER_LOOK = { mood: 1, skin: "#d9a26a", shirt: "#7a1430", style: "mobster", suit: "#1c2436", pants: "#1c2436", shoes: "#efe8da", belt: "#15110d", hair: "slick", hairColor: "#1b130d", acc: "aviators", mustache: true, stubble: true, w: 1.05, h: 1.03 };
const MARISOL_LOOK = { skin: "#c68642", shirt: "#ff8a4f", style: "tank", pants: "#3d5a80", shoes: "#6b4f2a", belt: "#2b2b2b", hair: "pony", hairColor: "#1a0f08", acc: "chain", w: 0.95, h: 0.99 };
const VANCE_LOOK = { skin: "#f1c27d", shirt: "#6b2fa0", style: "jacket", jacket: "#f2f2f2", pants: "#f2f2f2", shoes: "#111111", hair: "slick", hairColor: "#e8c26b", acc: "shades", w: 1.1, h: 1.07, mood: 1, beard: true };
const MARISOL_FRECKLES = (MARISOL_LOOK.freckles = true);
const PORTRAITS = { Marisol: MARISOL_LOOK, Vance: VANCE_LOOK };
function nameTag(text, color) {
  const c = document.createElement("canvas"); c.width = 256; c.height = 64;
  const g = c.getContext("2d"); g.font = "900 34px 'Trebuchet MS', sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.lineWidth = 6; g.strokeStyle = "rgba(10,0,30,0.85)"; g.strokeText(text, 128, 34); g.fillStyle = color; g.fillText(text, 128, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false })); sp.scale.set(2.6, 0.65, 1); sp.position.y = 2.8;
  return sp;
}
function perimeterPoint(b, s) {
  const x0 = b.x0 + 1.3, z0 = b.z0 + 1.3, L = b.S - 2.6;
  s = ((s % (4 * L)) + 4 * L) % (4 * L);
  if (s < L) return [x0 + s, z0, 0];
  if (s < 2 * L) return [x0 + L, z0 + s - L, Math.PI / 2];
  if (s < 3 * L) return [x0 + L - (s - 2 * L), z0 + L, Math.PI];
  return [x0, z0 + L - (s - 3 * L), -Math.PI / 2];
}
function projectToPerimeter(p) {
  let b = blk(Math.floor(p.x / B), Math.floor(p.z / B));
  if (!b || b.type === "airport") { let bd = Infinity; for (const c of LAND_LIST) { if (c.type === "airport") continue; const d = (c.x0 + c.S / 2 - p.x) ** 2 + (c.z0 + c.S / 2 - p.z) ** 2; if (d < bd) { bd = d; b = c; } } }
  const x0 = b.x0 + 1.3, z0 = b.z0 + 1.3, L = b.S - 2.6, cx = clamp(p.x, x0, x0 + L), cz = clamp(p.z, z0, z0 + L);
  const dT = Math.abs(cz - z0), dR = Math.abs(cx - (x0 + L)), dB = Math.abs(cz - (z0 + L)), dL = Math.abs(cx - x0), m = Math.min(dT, dR, dB, dL);
  p.block = b;
  p.s = m === dT ? cx - x0 : m === dR ? L + (cz - z0) : m === dB ? 2 * L + (x0 + L - cx) : 3 * L + (z0 + L - cz);
}
function spawnPed(x, z, cop = false, kind) {
  kind = kind || (cop ? "cop" : "civ");
  const shirt = kind === "cop" ? "#2c4f9e" : kind === "gang" ? "#1e7a46" : pick(SHIRTS);
  const hat = kind === "cop" ? "#1b2a55" : kind === "gang" ? "#d4a017" : null;
  const p = { x, z, a: 0, vx: 0, vz: 0, state: "walk", t: 0, dir: Math.random() < 0.5 ? 1 : -1, speed: 1.3 + Math.random() * 0.8, walk: Math.random() * 6,
    kind, cop: kind === "cop", hp: kind === "civ" ? 30 : kind === "cop" ? 60 : 50, weapon: null, fireCd: 1 + Math.random(), aimT: 0, keep: false, deadT: 0,
    mesh: CITY ? cityPerson(kind === "cop" ? copCity() : kind === "gang" ? gangCity() : kind === "rival" ? rivalCity() : kind === "crook" ? crookCity() : undefined) : personMesh(kind === "cop" ? copLook() : kind === "gang" ? gangLook() : kind === "rival" ? { ...gangLook(), shirt: "#5b2a86", jacket: "#3a1a5a", hatColor: "#b03cff" } : civLook()) };
  if (p.mesh.userData.city) { // pace each person to their walk cycle; some stop to chat, check their phone or dance
    const c = p.mesh.userData.city;
    p.speed = c.gait * (0.9 + Math.random() * 0.2) * (c.kid ? 0.9 : 1);
    if (Math.random() < 0.2) p.speed = 0;
  }
  if (kind !== "civ") {
    p.weapon = kind === "gang" && Math.random() < 0.35 ? "smg" : "pistol";
    p.mesh.userData.gun.visible = false; // the detailed gun (pedGun) is shown while aiming
  }
  projectToPerimeter(p);
  scene.add(p.mesh); peds.push(p);
  return p;
}
function spawnGang(x, z) { const p = spawnPed(x, z, false, "gang"); p.state = "guard"; p.keep = true; p.a = Math.random() * 6; return p; }
function managePeds() {
  const P = playerPos();
  for (let k = peds.length - 1; k >= 0; k--) { const p = peds[k]; if (!p.keep && !p.home && dist(p, P) > 200) { scene.remove(p.mesh); peds.splice(k, 1); } }
  let civs = peds.filter((p) => p.kind === "civ" && !p.home && p.state !== "dead").length, guard = 0;
  while (civs < 34 && guard++ < 8) {
    const b = blk(Math.floor(P.x / B) + Math.floor(Math.random() * 7) - 3, Math.floor(P.z / B) + Math.floor(Math.random() * 7) - 3);
    if (!b || b.type === "airport") continue;
    const s = Math.random() * 4 * (b.S - 2.6), [x, z] = perimeterPoint(b, s);
    if (Math.hypot(x - P.x, z - P.z) < 70) continue;
    const p = spawnPed(x, z); p.block = b; p.s = s; civs++;
  }
}

// ---------- player & state ----------
const SPAWN = corner(8, 5, 1, 1);
const DEX_HOME = corner(2, -2, 1, 1); // a shack in the Glades
const STATION = corner(1, 2, 1, -1);
const HOSPITAL = corner(3, 2, 1, 1);
const player = { x: SPAWN.x + 4, z: SPAWN.z + 6, a: Math.PI, vx: 0, vz: 0, car: null, downT: 0, walk: 0, hp: 100, punchT: 0, aimT: 0, armor: 0, y: 0, vy: 0, swim: false, hurtT: 0,
  mesh: CITY ? cityPerson(PLAYER_CITY) : personMesh(PLAYER_LOOK) };
scene.add(player.mesh);
let savedExtra = {};
let money = 0, wanted = 0, wantedCool = 0, bustT = 0, tapes = [], storyIdx = 0, bestRace = 0;
let mission = null, side = null, sprayCd = 0, dayT = 610, paused = false, started = false, crimeCd = 0, shake = 0, camMode = 0;
const message = { text: "", sub: "", color: "#fff", t: 0 };
let toast = { text: "", t: 0 }, dialog = { who: "", text: "", t: 0 };
try {
  const s = JSON.parse(localStorage.getItem("palmetto-save") || "{}");
  money = s.money || 0; tapes = s.tapes || []; storyIdx = s.story || 0; bestRace = s.best || 0;
  savedExtra = s;
} catch { /* storage unavailable */ }
function save() {
  const I = insideOf(player), door = I && (I.k > 0 || I.root.nf > 1) && I.root.entry, at = door ? { x: door.x, z: door.z, a: player.a } : { x: player.x, z: player.z, a: player.a }; // upstairs? you wake up at the front door
  try { localStorage.setItem("palmetto-save", JSON.stringify({ hero, heroAt: [hero === 0 ? at : heroAt[0], hero === 1 ? at : heroAt[1]], money, tapes, story: storyIdx, best: bestRace, inv: { has: inv.has, ammo: inv.ammo }, armor: player.armor, garage: garageCars, ak: akStyle })); } catch { /* ignore */ }
}
// Tab: switch hero. The one you leave stays where they were (in or out of a car) and you pick up the other one where they left off.
const heroAt = [null, { x: DEX_HOME.x + 3, z: DEX_HOME.z + 3, a: 0 }];
let switchFx = 0;
function switchHero() {
  if (mission) { note("Finish the mission first"); return; }
  if (side) { note("Finish the job first"); return; }
  if (player.downT > 0) return;
  if (player.car) useVehicle(); // step out; the car stays parked where it is
  if (player.car) return;
  { const I = insideOf(player), e = I && I.k > 0 && I.root.entry; heroAt[hero] = e ? { x: e.x, z: e.z, a: player.a } : { x: player.x, z: player.z, a: player.a }; }
  hero = 1 - hero; const H = HEROES[hero], P = heroAt[hero] || { x: SPAWN.x + 4, z: SPAWN.z + 6, a: Math.PI };
  pgunKey = "__switch"; ensureGun(true);
  scene.remove(player.mesh); PLAYER_CITY = H.city;
  player.mesh = CITY ? cityPerson(PLAYER_CITY) : personMesh(PLAYER_LOOK); scene.add(player.mesh);
  Object.assign(player, { x: P.x, z: P.z, a: P.a, vx: 0, vz: 0, y: 0, vy: 0, base: 0, swim: false });
  if (wanted > 0) { wanted = 0; calmCops(); }
  switchFx = 1; snapCamera(); save();
  say(H.name.toUpperCase(), `Now playing as ${H.name}`, H.color, 2.4);
}
// pick up where you left off: which hero you were and where both of them were standing
if (savedExtra.heroAt) for (const k of [0, 1]) if (savedExtra.heroAt[k] && isFinite(savedExtra.heroAt[k].x) && !inWater(savedExtra.heroAt[k].x, savedExtra.heroAt[k].z)) heroAt[k] = savedExtra.heroAt[k];
if (savedExtra.hero === 1) {
  hero = 1; PLAYER_CITY = HEROES[1].city; scene.remove(player.mesh);
  player.mesh = CITY ? cityPerson(PLAYER_CITY) : personMesh(PLAYER_LOOK); scene.add(player.mesh);
}
if (heroAt[hero]) Object.assign(player, { x: heroAt[hero].x, z: heroAt[hero].z, a: heroAt[hero].a });
function say(text, sub = "", color = "#ffe14a", t = 2.8) { Object.assign(message, { text, sub, color, t }); }
function note(text) { toast = { text, t: 2.2 }; }
function talk(who, text, t = 7) { dialog = { who, text, t }; }
const playerPos = () => (player.car ? player.car : player);
const playerSpeed = () => (player.car ? Math.hypot(player.car.vx, player.car.vz) : Math.hypot(player.vx, player.vz));

function crime(n) {
  if (crimeCd > 0 && n < 2) return;
  crimeCd = 1.2;
  const before = Math.ceil(wanted);
  wanted = Math.min(5, wanted + n); wantedCool = 0;
  for (const v of vehicles) if (v.driver === "cop" && dist(v, playerPos()) < 160) v.mode = "chase";
  if (Math.ceil(wanted) > before) tone(880, 0.15, "square", 0.06);
}

// ---------- input ----------
const keys = new Set();
const key = (...codes) => codes.some((c) => keys.has(c));
window.addEventListener("keydown", (e) => {
  if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Tab"].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (!started) return;
  if (menuOpen) { if (e.code === "Escape" || e.code === "KeyE") closeMenu(); return; }
  if (e.code === "Tab") { e.preventDefault(); if (!mapOpen && !paused) switchHero(); return; }
  if (e.code === "KeyM" || (e.code === "Escape" && mapOpen)) { mapOpen = !mapOpen; return; }
  if (mapOpen) return;
  if (e.code === "KeyP" || e.code === "Escape") { paused = !paused; $("pause").hidden = !paused; }
  if (paused) return;
  if (e.code === "KeyE" || e.code === "KeyF" || e.code === "Enter") { if (!tryInteract()) useVehicle(); }
  if (e.code === "Space" && !player.car && player.y <= 0 && !player.swim && player.downT <= 0) { player.vy = 6.8; window.SFXEngine.fx(audio, sfxGain, "jump", { v: 0.8 }); }
  if (e.code === "KeyG") { gfx = (gfx + 2) % 3; ArcQuality.preset(gfx); note(["Graphics: low", "Graphics: medium (glow)", "Graphics: high (shadows, glow, shading)"][gfx]); }
  if (e.code === "KeyR") { if (!player.car && MAG[inv.cur] && !player.swim) { if (!startReload()) note(magOf(inv.cur) >= MAG[inv.cur] ? "Magazine is full" : "No spare ammo"); } else { station = (station + 1) % STATIONS.length; note(`📻 ${STATIONS[station].name}`); music.next = 0; } }
  if (e.code === "KeyH" && player.car) horn();
  if (e.code === "KeyC") camMode = (camMode + 1) % 2;
  if (e.code === "KeyQ") cycleWeapon(1);
  const n = /^Digit([1-8])$/.exec(e.code);
  if (n) selectWeapon(inv.order[Number(n[1]) - 1]);
  if (e.code === "KeyN") { muted = !muted; setVolumes(); note(muted ? "Sound off" : "Sound on"); }
});
window.addEventListener("keyup", (e) => keys.delete(e.code));
window.addEventListener("blur", () => { keys.clear(); mouseFire = false; });
glCanvas.addEventListener("mousedown", (e) => {
  if (mapOpen) { mapClick(e); return; }
  if (e.button === 0 && started && !menuOpen) mouseFire = true;
});
glCanvas.addEventListener("contextmenu", (e) => { e.preventDefault(); if (mapOpen) { waypoint = null; } });
window.addEventListener("mouseup", (e) => { if (e.button === 0) mouseFire = false; });
glCanvas.addEventListener("wheel", (e) => { if (started && !player.car) { e.preventDefault(); cycleWeapon(e.deltaY > 0 ? 1 : -1); } }, { passive: false });

function useVehicle() {
  if (player.downT > 0) return;
  if (player.car) {
    const v = player.car, cs = Math.cos(v.a), sn = Math.sin(v.a);
    for (const side of [-1, 1]) {
      const x = v.x - sn * side * 2.6, z = v.z + cs * side * 2.6;
      if (!solidAt(x, z) && x < WALL_X - 1) { player.x = x; player.z = z; break; }
    }
    player.vx = player.vz = 0; player.a = v.a; v.driver = null; player.car = null; setDriverMesh(v, null);
    return;
  }
  if (highOf(player) > 1.5) return;
  let best = null, bd = 4.5;
  for (const v of vehicles) { const d = dist(v, player); if (!v.wrecked && d < bd && !v.target) { bd = d; best = v; } }
  if (!best) return;
  if (best.driver === "ai" || best.driver === "cop") {
    const cs = Math.cos(best.a), sn = Math.sin(best.a);
    const p = spawnPed(best.x - sn * 2.4, best.z + cs * 2.4, best.driver === "cop", best.thief ? "crook" : undefined); if (best.thief) { p.crook = true; p.weapon = null; }
    p.state = "flee"; p.t = 3; p.fx = -sn; p.fz = cs;
    if (best.driver === "cop") crime(2);
    else if (!best.thief && vehicles.some((v) => v.driver === "cop" && dist(v, best) < 80)) crime(1);
  }
  best.driver = "player"; best.mode = "player"; best.parked = false; best.stun = 0; best.fallen = false;
  setDriverMesh(best, PLAYER_LOOK);
  player.car = best; player.base = 0; player.y = 0;
  note(best.K.name);
}

// ---------- AI ----------
function blockedAhead(v) {
  const cs = Math.cos(v.a), sn = Math.sin(v.a);
  const check = (o) => { const dx = o.x - v.x, dz = o.z - v.z, ahead = dx * cs + dz * sn, sd = Math.abs(-dx * sn + dz * cs); return ahead > 0 && ahead < 8 && sd < 2.1; };
  for (const o of vehicles) if (o !== v && Math.abs(o.x - v.x) < 10 && Math.abs(o.z - v.z) < 10 && check(o)) return true;
  return !player.car && check(player);
}
function aiSteer(v, tx, tz, goal, dt) {
  if (v.revT > 0) { v.revT -= dt; v.sp = -9; v.a = wrap(v.a + 1.8 * dt); }
  else {
    const diff = wrap(Math.atan2(tz - v.z, tx - v.x) - v.a);
    v.a = wrap(v.a + clamp(diff, -v.K.turn * 1.3 * dt, v.K.turn * 1.3 * dt));
    if (v.stun > 0) { v.stun -= dt; goal = 0; }
    if (Math.abs(diff) > 0.6) goal *= 0.45;
    v.sp += clamp(goal - v.sp, -30 * dt, v.K.acc * dt);
    const moving = Math.hypot(v.vx, v.vz);
    if (goal > 5 && moving < 1.6) { v.stuck += dt; if (v.stuck > 1.1) { v.stuck = 0; v.revT = 0.8; } } else v.stuck = 0;
  }
  const k = 1 - Math.exp(-6 * dt);
  v.vx += (Math.cos(v.a) * v.sp - v.vx) * k; v.vz += (Math.sin(v.a) * v.sp - v.vz) * k;
  v.steer = clamp(wrap(Math.atan2(tz - v.z, tx - v.x) - v.a) * 2, -1, 1); v.braking = goal < v.sp - 2 || v.revT > 0;
}
function trafficDrive(v, dt, speed) {
  if (!v.node) {
    const n0 = nearestNode(v.x, v.z), [dx, dz] = pick(dirsFrom(n0.i, n0.j));
    v.node = { i: n0.i, j: n0.j, dx, dz };
  }
  const t = lanePoint(v.node);
  if (Math.hypot(t.x - v.x, t.z - v.z) < 4.5) {
    const n = v.node, opts = dirsFrom(n.i, n.j).filter(([dx, dz]) => !(dx === -n.dx && dz === -n.dz));
    const [dx, dz] = opts.length ? pick(opts) : [-n.dx, -n.dz];
    v.node = { i: n.i + dx, j: n.j + dz, dx, dz };
  }
  const goal = speed || (blockedAhead(v) ? 0 : v.kind === "sport" || v.kind === "taxi" ? 15 : 12.5);
  const tt = lanePoint(v.node);
  aiSteer(v, tt.x, tt.z, goal, dt);
}
// shortest route along the roads between two crossings (breadth-first; the network is small)
function roadPath(from, to) {
  const key = (n) => n.i * 1000 + n.j, prev = new Map([[key(from), null]]), q = [from];
  while (q.length) {
    const n = q.shift(); if (n.i === to.i && n.j === to.j) break;
    for (const [dx, dz] of dirsFrom(n.i, n.j)) { const m = { i: n.i + dx, j: n.j + dz }, k = key(m); if (!prev.has(k)) { prev.set(k, n); q.push(m); } }
  }
  const path = []; let n = prev.has(key(to)) ? to : from;
  while (n) { path.unshift(n); n = prev.get(key(n)); }
  return path;
}
function copDrive(v, dt) {
  const job = v.mode === "respond", P = job ? v.hunt : playerPos(); if (!P) { v.mode = "traffic"; v.node = null; return; } const d = dist(v, P);
  let tx, tz;
  if (d < 40 || clearLine(v.x, v.z, P.x, P.z)) { const lead = Math.min(0.5, d / 80); tx = P.x + (P.vx || 0) * lead; tz = P.z + (P.vz || 0) * lead; }
  else {
    // follow the roads (and bridges) towards the player, re-planning twice a second
    v.pathT = (v.pathT || 0) - dt;
    if (v.pathT <= 0 || !v.path) { v.pathT = 0.5; v.path = roadPath(nearestNode(v.x, v.z), nearestNode(P.x, P.z)); }
    while (v.path.length > 1 && Math.hypot(v.x - v.path[0].i * B, v.z - v.path[0].j * B) < 9) v.path.shift();
    const nx = v.path[0] || nearestNode(P.x, P.z); tx = nx.i * B; tz = nx.j * B;
  }
  tx = clamp(tx, LAND.x0 + 6, LAND.x1 - 6); tz = clamp(tz, LAND.z0 + 6, LAND.z1 - 6);
  aiSteer(v, tx, tz, (job ? !P.K && d < 15 : !player.car && d < 14) || inWater(P.x, P.z) && d < 30 ? 0 : job ? (P.K && d < 9 ? 20 : v.K.maxV * (d < 40 ? 0.55 : 0.72)) : v.K.maxV * (0.7 + 0.05 * wanted), dt);
}
function drivePlayer(v, dt) {
  if (v.air || v.sunk) { if (v.air) { const steer = (key("KeyD", "ArrowRight") ? 1 : 0) - (key("KeyA", "ArrowLeft") ? 1 : 0); v.a = wrap(v.a + steer * 1.4 * dt); } return; }
  const K = v.K, up = key("KeyW", "ArrowUp"), dn = key("KeyS", "ArrowDown"), lf = key("KeyA", "ArrowLeft"), rt = key("KeyD", "ArrowRight"), hb = key("Space");
  const cs = Math.cos(v.a), sn = Math.sin(v.a);
  let f = v.vx * cs + v.vz * sn, l = -v.vx * sn + v.vz * cs;
  const sand = onSand(v.x, v.z), maxV = K.maxV * (sand ? 0.6 : 1) * (v.hp < 25 ? 0.7 : 1);
  if (up) f += (f < 0 ? K.acc * 2 : K.acc) * dt;
  else if (dn) f -= (f > 2 ? K.acc * 2.2 : K.acc * 0.7) * dt;
  else f *= Math.exp(-(sand ? 1.6 : 0.5) * dt);
  if (f > maxV) f = maxV + (f - maxV) * Math.exp(-3 * dt);
  if (f < -13) f = -13;
  const steer = (rt ? 1 : 0) - (lf ? 1 : 0);
  v.steer = steer; v.braking = dn && f > 2;
  v.a = wrap(v.a + steer * K.turn * dt * clamp(f / 9, -1, 1) * (hb ? 1.35 : 1) * (1 - Math.min(Math.abs(f) / 120, 0.35)));
  l *= Math.exp(-(hb ? 1.3 : 8) * dt);
  if (hb) f *= Math.exp(-0.8 * dt);
  const c2 = Math.cos(v.a), s2 = Math.sin(v.a);
  v.vx = c2 * f - s2 * l; v.vz = s2 * f + c2 * l; v.sp = f; v.slip = Math.abs(l);
}

let panic = null;
function startFlee(p, from, t) { p.state = "flee"; p.t = t; const d = dist(p, from) || 1; p.fx = (p.x - from.x) / d; p.fz = (p.z - from.z) / d; }
function updatePeds(dt) {
  const pv = player.car, threat = pv && Math.hypot(pv.vx, pv.vz) > 9 ? pv : null, T = playerPos();
  if (panic) { panic.t -= dt; if (panic.t <= 0) panic = null; }
  for (let k = peds.length - 1; k >= 0; k--) {
    const p = peds[k];
    if (p.state !== "walk" && p.state !== "guard" && (p.state !== "indoor")) { const g = groundAt(p); p.base = g < (p.base || 0) - 0.7 ? Math.max(g, p.base - 9 * dt) : g; } else if (p.state === "walk") p.base = 0;
    if (p.state === "dead") {
      p.deadT += dt; p.x += p.vx * dt; p.z += p.vz * dt; const kk = Math.exp(-5 * dt); p.vx *= kk; p.vz *= kk;
      if (p.deadT > 9) { scene.remove(p.mesh); peds.splice(k, 1); }
      continue;
    }
    p.walk += dt * (p.state === "walk" ? 7 : 12);
    p.fireCd -= dt; p.aimT = Math.max(0, p.aimT - dt);
    if (p.state === "job") crimes.think(p, dt);
    else if (p.state === "indoor") { const scare = panic && dist(p, panic) < 14 ? panic : null; if (scare) startFlee(p, scare, 2); }
    else if (p.state === "walk" || p.state === "guard") {
      if (p.state === "walk") {
        p.s += p.dir * p.speed * dt;
        const [x, z, a] = perimeterPoint(p.block, p.s);
        p.x = x; p.z = z; p.a = p.dir > 0 ? a : a + Math.PI;
      }
      const scare = threat && dist(p, threat) < 14 ? threat : panic && dist(p, panic) < 32 ? panic : null;
      if (p.kind === "civ" && scare) startFlee(p, scare, 3);
      else if (p.kind === "gang" && !p.crook && dist(p, T) < 22 && sees(p, T)) p.state = "attack";
      else if (p.kind === "cop" && wanted > 0 && dist(p, T) < 50) p.state = "attack";
    } else if (p.state === "flee") {
      p.vx = p.fx * 5; p.vz = p.fz * 5; p.a = Math.atan2(p.fz, p.fx);
      p.x += p.vx * dt; p.z += p.vz * dt; collide(p, 0.4, 0);
      p.t -= dt; if (p.t <= 0) { if (p.home) { p.state = "indoor"; p.vx = p.vz = 0; } else crimes.leave(p); }
    } else if (p.state === "down") {
      p.x += p.vx * dt; p.z += p.vz * dt; const kk = Math.exp(-4 * dt); p.vx *= kk; p.vz *= kk; collide(p, 0.4, 0.3);
      p.t -= dt;
      if (p.t <= 0) { if (p.job) crimes.recover(p); else if (p.kind === "civ") { p.state = "flee"; p.t = 2; p.fx = Math.cos(p.a); p.fz = Math.sin(p.a); } else p.state = "attack"; }
    } else if (p.state === "attack") hostileAI(p, dt);
    if (p.state !== "down" && p.state !== "dead") for (const v of vehicles) {
      const sp = Math.hypot(v.vx, v.vz);
      if (sp > 6 && v.y < 1.2 && !((p.base || 0) > 1) && !v.sunk && Math.abs(v.x - p.x) < 4 && Math.abs(v.z - p.z) < 4 && dist(v, p) < v.r + 0.5) {
        hurtPed(p, sp * 3.5, v === player.car ? "player" : null, v.vx * 0.6, v.vz * 0.6);
        if (p.state !== "dead") { p.state = "down"; p.t = 3; p.vx = v.vx * 0.6; p.vz = v.vz * 0.6; p.a = Math.atan2(v.vz, v.vx); }
        window.SFXEngine.fx(audio, sfxGain, "thud", { v: 1.1 }); window.SFXEngine.fx(audio, sfxGain, "hit", { v: 0.6 });
        break;
      }
    }
  }
}
function hostileAI(p, dt) {
  const T = playerPos(), d = dist(p, T);
  if (p.kind === "cop" && wanted === 0) { startFlee(p, T, 5); return; }
  if (p.job && (d > 45 || player.downT > 0 || (p.job.t += dt) > 40)) { p.state = "job"; p.job.stage = "run"; p.job.t = 0; p.job.to = null; return; }
  if (p.kind === "gang" && d > 80) { p.state = "guard"; return; }
  p.goT = (p.goT || 0) - dt; if (p.goT <= 0 || !p.go) { p.goT = 0.15; p.see = d < 45 && sees(p, T); const same = insideOf(p) === insideOf(T); p.go = same && Math.abs(highOf(p) - highOf(T)) < 0.4 && p.see ? null : wayTo(p, T); }
  const G = p.go || T, want = Math.atan2(G.z - p.z, G.x - p.x), aim = Math.atan2(T.z - p.z, T.x - p.x), seen = p.see && d < 45, face = seen && d < 20 ? aim : want;
  p.a = wrap(p.a + clamp(wrap(face - p.a), -6 * dt, 6 * dt));
  const canShoot = p.weapon && !(p.kind === "cop" && wanted < 2);
  const range = canShoot ? (player.car ? 26 : 20) : 1.3;
  const los = seen;
  if (los && d < range && (canShoot || Math.abs(highOf(p) - highOf(T)) < 1.2)) {
    p.vx = 0; p.vz = 0; if (canShoot) p.aimT = 0.6;
    if (p.fireCd <= 0 && Math.abs(wrap(aim - p.a)) < 0.3) {
      if (canShoot) {
        p.fireCd = (p.weapon === "smg" ? 0.2 : 0.85) + Math.random() * 0.7;
        hitscan(p, 1.35, aim + (Math.random() - 0.5) * 0.24, WEAPONS[p.weapon].range, p.weapon === "smg" ? 5 : 8, p, T);
        muzzle(p); shotSound(p.weapon, d);
      } else if (p.kind !== "cop" && d < 1.3 && !player.car) { p.fireCd = 0.9; hurtPlayer(6); }
    }
  } else {
    p.vx = Math.cos(p.a) * 5.2; p.vz = Math.sin(p.a) * 5.2;
    p.x += p.vx * dt; p.z += p.vz * dt; collide(p, 0.4, 0);
  }
}
const copsNear = (r) => vehicles.some((v) => v.driver === "cop" && dist(v, playerPos()) < r) || peds.some((q) => q.kind === "cop" && q.state !== "dead" && dist(q, playerPos()) < r);
function hurtPed(p, dmg, by, kx = 0, kz = 0) {
  if (p.state === "dead") return;
  p.hp -= dmg; p.hurtT = 0.22;
  if (p.hp <= 0) { killPed(p, by, kx, kz); return; }
  if (by === "player" && p.crook) { // stopping a criminal isn't a crime; armed ones shoot back, the rest run
    const J = p.job, q = J && (J.cuffed || J.stage === "surrender" || J.stage === "beaten"); if (J && !J.cuffed) { if (p.hp < 22) { p.beaten = true; crimes.byPlayer(p, false); } else if (p.state !== "down" && !q) { if (p.weapon) p.state = "attack"; else if (J.role !== "leave") { p.state = "job"; J.stage = "run"; J.t = 0; J.to = null; p.spray = false; } } } else if (!J && p.state !== "down") startFlee(p, playerPos(), 4);
  } else if (by === "player") {
    if (p.kind === "civ") { if (p.state !== "down") startFlee(p, playerPos(), 4); if (copsNear(60)) crime(1); }
    else { if (p.state !== "down") p.state = "attack"; if (p.kind === "cop") crime(1); }
  }
}
function killPed(p, by, kx, kz) {
  p.state = "dead"; p.deadT = 0; p.hp = 0; p.vx = kx; p.vz = kz; p.aimT = 0;
  if (Math.abs(kx) + Math.abs(kz) > 0.1) p.a = Math.atan2(kz, kx);
  window.SFXEngine.fx(audio, sfxGain, "punch", { v: 0.8 });
  panic = { x: p.x, z: p.z, t: 2 };
  if (by !== "player") return;
  if (p.crook) crimes.byPlayer(p, true);
  else if (p.kind === "cop") crime(2);
  else if (p.kind === "civ") crime(1);
  else if (copsNear(60)) crime(1);
  if (p.kind !== "civ" || Math.random() < 0.5) dropCash(p.x, p.z, p.kind === "civ" ? 10 + Math.floor(Math.random() * 30) : 40 + Math.floor(Math.random() * 60), p.base);
}

// ---------- traffic & police ----------
let copSpawnT = 0;
function manageVehicles(dt) {
  const P = playerPos();
  for (let k = vehicles.length - 1; k >= 0; k--) {
    const v = vehicles[k];
    if (v === player.car || v.parked || v.target) continue;
    const far = dist(v, P);
    if (v.sunk && v.sinkT > 6) removeVehicle(k);
    else if ((v.driver === "ai" || v.wrecked || v.driver === null) && far > 230) removeVehicle(k);
    else if (v.driver === "cop" && v.mode !== "chase" && far > 230) removeVehicle(k);
  }
  if (vehicles.filter((v) => v.driver === "ai").length < 16) {
    const v = spawnTraffic(P, 90, 170);
    if (v && !v.K.two && Math.random() < 0.08) { scene.remove(v.mesh); v.riderMesh = null; Object.assign(v, { driver: "cop", kind: "police", K: KINDS.police, color: "#f2f2f2", mesh: carMesh("police", "#f2f2f2") }); v.mesh.rotation.order = "YZX"; scene.add(v.mesh); setDriverMesh(v, copLook()); }
  }
  const chasers = vehicles.filter((v) => v.driver === "cop" && v.mode === "chase").length;
  const want = wanted > 0 ? Math.min(6, Math.ceil(wanted) + 1) : 0;
  copSpawnT -= dt;
  if (chasers < want && copSpawnT <= 0) { const v = spawnTraffic(P, 100, 160, "cop"); if (v) { v.mode = "chase"; copSpawnT = 1.6; } }
}
function updateWanted(dt) {
  crimeCd = Math.max(0, crimeCd - dt);
  const P = playerPos();
  if (wanted > 0) {
    const seen = vehicles.some((v) => v.driver === "cop" && v.mode === "chase" && dist(v, P) < 75) || peds.some((q) => q.kind === "cop" && q.state === "attack" && dist(q, P) < 60);
    if (seen) wantedCool = 0;
    else {
      wantedCool += dt;
      if (wantedCool > 9) {
        wanted = Math.max(0, Math.ceil(wanted) - 1); wantedCool = 0;
        if (wanted === 0) { calmCops(); note("You lost the cops"); }
      }
    }
    const close = vehicles.some((v) => v.driver === "cop" && v.mode === "chase" && dist(v, P) < (player.car ? 5.5 : 4)) ||
      (wanted <= 2 && peds.some((q) => q.kind === "cop" && q.state === "attack" && dist(q, P) < 1.6));
    if (close && playerSpeed() < 5) bustT += dt; else bustT = Math.max(0, bustT - dt);
    if (bustT > 1.6) busted();
  } else bustT = 0;
}
function calmCops() { for (const v of vehicles) if (v.driver === "cop") { v.mode = "traffic"; v.node = null; } }
function busted() {
  bustT = 0; wanted = 0;
  if (mission) failMission("You got busted");
  const fine = Math.min(money, 100); money -= fine; save();
  say("BUSTED", fine ? `-$${fine} fine` : "Let off with a warning", "#ff5f5f", 3);
  for (let k = vehicles.length - 1; k >= 0; k--) if (vehicles[k].driver === "cop") removeVehicle(k);
  removeCopPeds();
  if (player.car) { player.car.driver = null; player.car = null; }
  Object.assign(player, { x: STATION.x, z: STATION.z, vx: 0, vz: 0, downT: 0 });
  snapCamera();
}

// ---------- missions ----------
// The story: Rosa and Dex, working for Pearl at Mangrove Motors, take on Silas Crane, a developer whose crew is squeezing
// the old neighbourhoods. Each mission is for one of the two heroes (Tab switches between them).
const STORY_MARK = padCentre(GARAGE);
const DOCKS = { x: DOCK.x + 24, z: DOCK.z + 22 };
const HIDEOUT = corner(1, 8, 1, 1);
const COAST_ROUTE = [[8, 3], [8, 1], [6, 1], [4, 1], [4, 4], [4, 8], [6, 8], [8, 8], [8, 6]].map(([i, j]) => ({ x: i * B, z: j * B }));
const STORY = [
  { title: "Wheels for Pearl", reward: 200, who: "Pearl", hero: 0,
    brief: "Rosa, honey, welcome back to Port Solace. I need a car on my lot by sundown. Any car. Bring it to Mangrove Motors.",
    start() {}, update(m) { m.obj = player.car ? "Drive it into the yellow pad at Mangrove Motors" : "Get a car (walk up to one and press E)"; m.marks = [STORY_MARK];
      return player.car && inPad(player.car, GARAGE) ? "win" : null; } },
  { title: "Swamp Drop", reward: 400, who: "Pearl", hero: 1,
    brief: "Dex, there's a crate stashed out in the Glades. Get it to the docks before Crane's boys sniff it out.",
    start(m) { m.stage = 0; m.pickup = corner(3, -2, -1, 1); },
    update(m, dt) {
      if (m.stage === 0) { m.obj = "Drive to the parts crate"; m.marks = [m.pickup]; if (player.car && dist(player.car, m.pickup) < 5) { m.stage = 1; m.t = 70; note("Crate loaded!"); tone(990, 0.15, "triangle", 0.1); } }
      else { m.obj = "Deliver the crate to the docks"; m.marks = [DOCKS]; m.t -= dt; if (m.t <= 0) return "Too slow, Vance's crew got there first"; if (player.car && dist(player.car, DOCKS) < 6) return "win"; }
      return null;
    } },
  { title: "Follow the Money", reward: 500, who: "Pearl", hero: 0,
    brief: "Crane's bookkeeper just left the docks in a black sedan. Stay on him, Rosa, and don't lose him.",
    start(m) { const v = spawnTraffic(playerPos(), 30, 90, "ai", "sedan"); if (v) { v.target = true; v.color = "#151515"; scene.remove(v.mesh); v.riderMesh = null; v.mesh = carMesh("sedan", "#151515"); v.mesh.rotation.order = "YZX"; scene.add(v.mesh); setDriverMesh(v, gangLook()); } m.car = v; m.t = 45; m.lost = 0; },
    update(m, dt) {
      if (!m.car) return "The courier slipped away";
      if (m.car.wrecked) return "You wrecked the courier";
      m.obj = "Follow the black courier car"; m.marks = [m.car]; m.timerLabel = "left";
      const d = dist(m.car, playerPos());
      m.lost = d > 85 ? m.lost + dt : 0; m.warn = m.lost > 0;
      if (m.lost > 5) return "You lost the courier";
      m.t -= dt;
      if (m.t <= 0) { m.car.target = false; m.car.driver = "ai"; return "win"; }
      return null;
    }, after: "He led you straight to Crane's place on the west side." },
  { title: "Hot Tip", reward: 600, who: "Pearl", hero: 1,
    brief: "Crane called the cops on you, Dex. Shake them off. The Respray Hut will help if you've got $250.",
    start() { crime(3); },
    update(m) { m.obj = "Lose the cops"; m.marks = []; return wanted === 0 ? "win" : null; } },
  { title: "Getaway Practice", reward: 800, who: "Pearl", hero: 0,
    brief: "When this goes down we'll need a getaway. Run the route, Rosa: every checkpoint, against the clock.",
    start(m) { m.idx = 0; m.t = 80; },
    update(m, dt) {
      m.obj = player.car ? `Checkpoint ${m.idx + 1} of ${COAST_ROUTE.length}` : "Get a car and go!";
      m.marks = COAST_ROUTE.slice(m.idx, m.idx + 2); m.race = true;
      m.t -= dt; if (m.t <= 0) return "Out of time";
      if (player.car && dist(player.car, COAST_ROUTE[m.idx]) < 9) { m.idx++; tone(1200, 0.08, "square", 0.07); if (m.idx >= COAST_ROUTE.length) return "win"; }
      return null;
    } },
  { title: "Dockside", reward: 1200, who: "Pearl", hero: 1,
    brief: "Crane's crew has taken the docks. Gear up at the Armory if you need to, Dex, then clear them out.",
    start(m) { m.gang = [[0, 0], [6, 4], [-5, 6], [8, -5], [-7, -4], [2, 9], [-3, -8]].map(([dx, dz]) => spawnGang(DOCKS.x + dx, DOCKS.z + dz)); },
    update(m) {
      const left = m.gang.filter((g) => g.state !== "dead").length;
      m.obj = `Take out Vance's crew at the docks (${left} left)`; m.marks = left ? [DOCKS] : [];
      return left === 0 ? "win" : null;
    } },
  { title: "Crane's Last Ride", reward: 2000, who: "Pearl", hero: 0,
    brief: "This ends today. Crane's armoured GT is parked at his place. Wreck it, Rosa, then come home to Mangrove Motors.",
    start(m) { m.stage = 0; const v = makeVehicle("sport", HIDEOUT.x, HIDEOUT.z, 0, null, "#121212"); v.hp = v.maxHp = 260; v.target = true; v.boss = true; m.car = v;
      m.guards = [[4, 3], [-3, 5], [5, -4]].map(([dx, dz]) => spawnGang(HIDEOUT.x + dx, HIDEOUT.z + dz)); },
    update(m) {
      const v = m.car;
      if (m.stage === 0) {
        m.obj = `Wreck Vance's GT (${Math.max(0, Math.round((v.hp / v.maxHp) * 100))}%)`; m.marks = [v];
        if (v.driver === null && dist(v, playerPos()) < 35) { v.driver = "ai"; v.mode = "flee"; setDriverMesh(v, VANCE_LOOK); note("Crane is getting away!"); talk("Crane", "You think you can take MY town? Catch me if you can!", 4); }
        if (v.wrecked) { m.stage = 1; crime(2); say("CRANE IS DONE", "Now get out of there", "#ff8a4f"); }
      } else { m.obj = "Get back to Mangrove Motors"; m.marks = [STORY_MARK]; if (inPad(playerPos(), GARAGE)) return "win"; }
      return null;
    }, after: "Port Solace is ours again. Jobs and races are open around town, for both of you." },
];
const SIDE_JOBS = [
  { type: "delivery", name: "Pizza Run", ...corner(3, 4, 1, 1) },
  { type: "delivery", name: "Courier Job", ...corner(6, 2, -1, 1) },
  { type: "race", name: "Street Race", ...corner(4, 7, -1, -1) },
];
const TAPES = (() => {
  const r = rng(4242), out = [];
  while (out.length < 12) {
    const p = corner(Math.floor(r() * 9), Math.floor(r() * 11), r() < 0.5 ? -1 : 1, r() < 0.5 ? -1 : 1);
    if (!inWater(p.x, p.z) && !out.some((q) => dist(p, q) < 60)) out.push({ ...p, id: out.length });
  }
  return out;
})();

function startStory() {
  const def = STORY[storyIdx];
  mission = { def, t: 0, obj: "", marks: [] };
  def.start(mission);
  say(def.title.toUpperCase(), `Mission ${storyIdx + 1} of ${STORY.length}`, "#ff4fd8", 3);
  talk(def.who, def.brief);
  tone(660, 0.15, "triangle", 0.1); setTimeout(() => tone(990, 0.2, "triangle", 0.1), 130);
}
function failMission(why) {
  if (!mission) return;
  cleanupMission();
  say("MISSION FAILED", why, "#ff5f5f", 3);
  mission = null;
}
function cleanupMission() {
  if (mission) for (const g of (mission.gang || []).concat(mission.guards || [])) { g.keep = false; if (g.state === "attack") g.state = "guard"; }
  if (mission && mission.car && !mission.car.wrecked) { mission.car.target = false; if (mission.car.boss) { const k = vehicles.indexOf(mission.car); if (k >= 0) removeVehicle(k); } }
}
function updateMissions(dt) {
  const P = playerPos(), car = player.car;
  sprayCd = Math.max(0, sprayCd - dt);
  if (!mission && !side && storyIdx < STORY.length && dist(P, STORY_MARK) < 6 && playerSpeed() < 10) {
    const want = STORY[storyIdx].hero;
    if (want === undefined || want === hero) startStory();
    else if (!updateMissions.told) { updateMissions.told = true; note(`This job is for ${HEROES[want].name}. Press Tab to switch.`); }
  } else updateMissions.told = false;
  if (mission) {
    const res = mission.def.update(mission, dt);
    if (res === "win") {
      const def = mission.def;
      cleanupMission();
      money += def.reward; storyIdx++; save(); cash();
      say("MISSION PASSED", `+$${def.reward}`, "#4fff9d", 3.5);
      if (def.after) talk("Pearl", def.after, 6);
      if (storyIdx === STORY.length) setTimeout(() => say("THE END", "...for now. Free roam unlocked.", "#ff4fd8", 4), 3600);
      mission = null;
    } else if (res) failMission(res);
  }
  // side jobs once the story is done
  if (storyIdx >= STORY.length && !side && car) {
    for (const j of SIDE_JOBS) if (dist(P, j) < 5 && playerSpeed() < 14) {
      if (j.type === "delivery") {
        let dest;
        for (let k = 0; k < 40; k++) { dest = corner(1 + Math.floor(Math.random() * 7), 1 + Math.floor(Math.random() * 9), Math.random() < 0.5 ? -1 : 1, Math.random() < 0.5 ? -1 : 1); if (dist(dest, j) > 170) break; }
        side = { type: "delivery", name: j.name, dest, t: dist(dest, j) / 14 + 12 };
      } else {
        const n0 = nearestNode(P.x, P.z), cps = []; let i = n0.i, jj = n0.j, pdx = 0, pdz = 0, total = 0, prev = { x: P.x, z: P.z };
        for (let n = 0; n < 8; n++) {
          const opts = dirsFrom(i, jj).filter(([a, b]) => !(a === -pdx && b === -pdz)), [dx, dz] = opts.length ? pick(opts) : [-pdx, -pdz];
          i += dx; jj += dz; pdx = dx; pdz = dz;
          const cp = { x: i * B, z: jj * B }; total += dist(prev, cp); prev = cp; cps.push(cp);
        }
        side = { type: "race", name: j.name, cps, idx: 0, t: total / 22 + 8, start: performance.now() };
      }
      say(j.name.toUpperCase(), j.type === "race" ? "Hit every checkpoint" : "Deliver before time runs out", "#3ff7ff");
      break;
    }
  }
  if (side) {
    side.t -= dt;
    if (side.type === "delivery" && car && dist(P, side.dest) < 6) { const pay = 120 + Math.floor(side.t) * 6; money += pay; save(); cash(); say("DELIVERED", `+$${pay}`, "#4fff9d"); side = null; }
    else if (side && side.type === "race" && dist(P, side.cps[side.idx]) < 9) {
      side.idx++; tone(1200, 0.08, "square", 0.07);
      if (side.idx >= side.cps.length) {
        const time = (performance.now() - side.start) / 1000, pay = 400 + Math.floor(side.t) * 12, rec = !bestRace || time < bestRace;
        if (rec) bestRace = time; money += pay; save(); cash(); say(rec ? "NEW RECORD!" : "RACE WON", `${time.toFixed(1)}s · +$${pay}`, "#3ff7ff"); side = null;
      }
    }
    if (side && side.t <= 0) { say("JOB FAILED", "Out of time", "#ff5f5f"); side = null; }
  }
  for (const t of TAPES) if (!tapes.includes(t.id) && dist(P, t) < 3.5) { tapes.push(t.id); money += 50; save(); cash(); say("GATOR TOKEN", `${tapes.length} of ${TAPES.length} · +$50`, "#ff4fd8"); }
  if (car && sprayCd <= 0 && inPad(car, SPRAY)) {
    sprayCd = 4;
    if (wanted > 0 || car.hp < car.maxHp) {
      const cost = wanted > 0 ? 250 : 60;
      if (money >= cost) {
        money -= cost; save(); car.hp = car.maxHp;
        const c = pick(["#ff3b8d", "#22d3ee", "#a855f7", "#f5d90a", "#16a085", "#ff8a4f"]);
        car.color = c; car.mesh.traverse((o) => { if (o.userData.paint) o.material = paintMat(c); }); if (car.mesh.userData.body && !car.mesh.userData.body.userData.paint) car.mesh.userData.body.material = mat(c);
        if (wanted > 0) { wanted = 0; calmCops(); }
        say("FRESH PAINT", `Fixed up${cost === 250 ? " and the heat is off" : ""} · -$${cost}`, "#ff4fd8");
      } else note(`Respray Hut: you need $${cost}`);
    }
  }
}

// ---------- story characters in the world ----------
const marisol = { x: GARAGE.x + GARAGE.w - 1.5, z: GARAGE.z + 1.5, a: Math.PI, mesh: CITY ? cityPerson({ char: "casual_Female_K", palette: "people_pal_s6" }) : personMesh(MARISOL_LOOK) };
marisol.mesh.add(nameTag("Pearl", "#ff8fe0")); scene.add(marisol.mesh);
const vance = { x: 0, z: 0, a: 0, mesh: CITY ? cityPerson({ char: "Doctor_Male_B", palette: "people_pal_s4" }) : personMesh(VANCE_LOOK) };
vance.mesh.add(nameTag("Crane", "#ffd84f")); vance.mesh.visible = false; scene.add(vance.mesh);

// ---------- markers & particles ----------
const markers = [];
const beamGeo = new THREE.CylinderGeometry(1, 1, 60, 24, 1, true); beamGeo.translate(0, 30, 0);
const ringGeo = new THREE.RingGeometry(0.8, 1, 32); ringGeo.rotateX(-Math.PI / 2);
function getMarker(k) {
  if (!markers[k]) {
    const g = new THREE.Group();
    const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }));
    const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, depthWrite: false }));
    ring.position.y = 0.06; g.add(beam, ring); g.userData = { beam, ring }; scene.add(g); markers[k] = g;
  }
  return markers[k];
}
const tapeMeshes = TAPES.map((t) => {
  const m = new THREE.Mesh(box(0.9, 0.12, 0.6), new THREE.MeshBasicMaterial({ color: 0xff4fd8 }));
  m.position.set(t.x, 1.1, t.z); scene.add(m); return m;
});
const particles = [];
const dotTex = (() => {
  const c = document.createElement("canvas"); c.width = c.height = 32; const g = c.getContext("2d");
  const gr = g.createRadialGradient(16, 16, 2, 16, 16, 16); gr.addColorStop(0, "#fff"); gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c);
})();
function puff(x, y, z, color, size, life, vy = 1, additive = false) {
  if (particles.length > 160) return;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dotTex, color, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }));
  s.position.set(x, y, z); s.scale.setScalar(size); scene.add(s);
  particles.push({ s, t: life, life, vy, vx: (Math.random() - 0.5) * 1.5, vz: (Math.random() - 0.5) * 1.5, grow: !additive });
}

// ---------- combat ----------
const WEAPONS = {
  fists: { name: "Fists", short: "Fists", dmg: 16, range: 1.9, rate: 0.42, melee: true },
  bat: { name: "Bat", short: "Bat", dmg: 34, range: 2.4, rate: 0.55, melee: true },
  rifle: { name: "AK-74", short: "AK-74", dmg: 22, range: 55, rate: 0.11, spread: 0.035, pellets: 1, pickup: 90, auto: true, two: true },
  sniper: { name: "Sniper", short: "Sniper", dmg: 140, range: 100, rate: 1.25, spread: 0.002, pellets: 1, pickup: 10, two: true, cone: 0.22 },
  launcher: { name: "Launcher", short: "Launch", dmg: 130, range: 70, rate: 1.4, pickup: 5, rocket: true, two: true },
  pistol: { name: "Glock 19", short: "Glock", dmg: 26, range: 42, rate: 0.3, spread: 0.025, pellets: 1, pickup: 36 },
  smg: { name: "SMG", dmg: 13, range: 34, rate: 0.085, spread: 0.07, pellets: 1, pickup: 120, auto: true },
  shotgun: { name: "Shotgun", short: "Shotgun", dmg: 13, range: 18, rate: 0.85, spread: 0.2, pellets: 7, pickup: 16, two: true },
};
// guns now have magazines: R reloads on foot (it still changes the radio in a car)
const GUN_ID = { pistol: "pistol", smg: "smg", shotgun: "shotgun", rifle: "ar", sniper: "sniper", launcher: "rocket" };
const MAG = { pistol: 12, smg: 30, shotgun: 6, rifle: 30, sniper: 5, launcher: 1 };
const RELOAD = { pistol: 1.4, smg: 1.9, shotgun: 2.8, rifle: 2.1, sniper: 2.5, launcher: 2.6 };
const inv = { order: ["fists", "bat", "pistol", "smg", "shotgun", "rifle", "sniper", "launcher"], has: { fists: true, pistol: true }, mag: {},
  ammo: { pistol: 36, smg: 0, shotgun: 0, rifle: 0, sniper: 0, launcher: 0 }, cur: "fists" };
if (savedExtra.inv) { Object.assign(inv.has, savedExtra.inv.has); Object.assign(inv.ammo, savedExtra.inv.ammo); }
player.armor = savedExtra.armor || 0; if (AK_STYLES[savedExtra.ak]) akStyle = savedExtra.ak;
const garageCars = Array.isArray(savedExtra.garage) ? savedExtra.garage.slice(0, 4) : [];
let fireCd = 0, firePrev = false, mouseFire = false, aimTarget = null, hitFlash = 0;
function cycleWeapon(dir = 1) {
  const owned = inv.order.filter((w) => inv.has[w]);
  inv.cur = owned[(owned.indexOf(inv.cur) + dir + owned.length) % owned.length];
  note(`${WEAPONS[inv.cur].name}${inv.cur === "fists" ? "" : ` · ${inv.ammo[inv.cur]} ammo`}`);
}
function selectWeapon(w) { if (w && inv.has[w]) { inv.cur = w; player.reload = null; note(WEAPONS[w].name); } }
const magOf = (w) => Math.min(inv.mag[w] ?? MAG[w] ?? 0, inv.ammo[w] || 0);
function startReload() {
  const w = inv.cur; if (!MAG[w] || player.reload || player.car || player.swim) return false;
  if (magOf(w) >= MAG[w] || (inv.ammo[w] || 0) <= magOf(w)) return false;
  player.reload = { w, t: 0, dur: RELOAD[w] }; reloadSound(RELOAD[w]); return true;
}

const tracers = [];
const tracerMat = new THREE.LineBasicMaterial({ color: 0xfff0a0, transparent: true, opacity: 0.9 });
function tracer(x1, y1, z1, x2, y2, z2) {
  const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x1, y1, z1), new THREE.Vector3(x2, y2, z2)]);
  const l = new THREE.Line(g, tracerMat); scene.add(l); tracers.push({ l, t: 0.06 });
}
function muzzle(src) { puff(src.x + Math.cos(src.a) * 1.05, highOf(src) + 1.38, src.z + Math.sin(src.a) * 1.05, 0xffd27a, 0.8, 0.07, 0, true); }
function shotSound(kind, d) { // layered gunshot: crack, body, punch, action, and a city echo that grows with distance
  if (!audio) return;
  const E = window.SFXEngine, f = Math.max(0.12, 1 - d / 80), far = 1 - f;
  const body = kind === "shotgun" ? [0.26, 900, 85] : kind === "smg" ? [0.07, 2300, 190] : kind === "rifle" ? [0.14, 1500, 130] : [0.11, 1900, 160];
  E.noise(audio, sfxGain, 0.02, 6500, 0.45 * f * (1 - far * 0.7), "highpass", 0.7);
  E.noise(audio, sfxGain, body[0], body[1] * (1 - far * 0.45), 0.55 * f, "lowpass", 0.8);
  E.tone(audio, sfxGain, body[2] * 1.8, body[0] * 1.2, "sine", 0.4 * f, body[2] * 0.45);
  E.noise(audio, sfxGain, 0.01, 4200, 0.12 * f, "bandpass", 4, 0.005);
  E.noise(audio, sfxGain, 0.7 + far * 0.6, 520, 0.1 * (0.5 + far) * Math.max(0.3, f), "lowpass", 0.6, 0.04);
}

// Instant-hit shot: stops at the first building, person or car in its path.
function hitscan(src, y, angle, range, dmg, by, goal = null) {
  const dx = Math.cos(angle), dz = Math.sin(angle), ox = src.x + dx * 0.7, oz = src.z + dz * 0.7;
  let hitT = range, hit = null, kind = null;
  const Y = highOf(src), slope = goal && Math.abs(highOf(goal) - Y) > 1.7, tY = slope ? highOf(goal) : Y, level = (o) => Math.abs((o.K ? o.y || 0 : highOf(o)) - tY) < 1.7; y += Y;
  hitT = slope ? Math.min(range, dist(src, goal) + 3) : rayWalls(src.x, src.z, dx, dz, range + 0.7, false, 1.4, Y) - 0.7; if (hitT < 0.02) { puff(src.x + dx * 0.4, y, src.z + dz * 0.4, 0xcccccc, 0.4, 0.35, 0.6); return; }
  // hitboxes that match the models: people are a body-width circle, vehicles are their real rotated rectangle
  const test = (o, r, k) => {
    const rx = o.x - ox, rz = o.z - oz, t = rx * dx + rz * dz;
    if (t > 0 && t < hitT && Math.abs(rx * dz - rz * dx) < r) { hit = o; hitT = t; kind = k; }
  };
  const testCar = (v) => {
    const fx = Math.cos(v.a), fz = Math.sin(v.a), rx = ox - v.x, rz = oz - v.z; // the shot in the car's own space
    const lo = [rx * fx + rz * fz, -rx * fz + rz * fx], ld = [dx * fx + dz * fz, -dx * fz + dz * fx], half = [v.K.len / 2, v.K.wid / 2];
    let a = 0, b = hitT;
    for (let i = 0; i < 2; i++) {
      if (Math.abs(ld[i]) < 1e-9) { if (Math.abs(lo[i]) > half[i]) return; continue; }
      let t0 = (-half[i] - lo[i]) / ld[i], t1 = (half[i] - lo[i]) / ld[i]; if (t0 > t1) { const q = t0; t0 = t1; t1 = q; }
      a = Math.max(a, t0); b = Math.min(b, t1); if (a > b) return;
    }
    if (a > 0 && a < hitT) { hit = v; hitT = a; kind = "car"; }
  };
  for (const p of peds) if (p !== src && p.state !== "dead" && level(p) && !(by !== "player" && by.kind === p.kind)) test(p, 0.34, "ped");
  if (by !== "player" && !player.car && level(player)) test(player, 0.34, "player");
  for (const v of vehicles) if (!(by === "player" && v === player.car) && !v.sunk && level(v)) testCar(v);
  const ex = ox + dx * hitT, ez = oz + dz * hitT;
  const ey = slope ? tY + (kind ? 1.1 : 0.1) : kind === "ped" || kind === "player" ? Y + 1.2 : y; tracer(ox, y, oz, ex, ey, ez);
  if (kind === "ped") hurtPed(hit, dmg, by === "player" ? "player" : null, dx * 3, dz * 3);
  else if (kind === "player") hurtPlayer(dmg);
  else if (kind === "car") {
    hit.lastHitBy = by === "player" ? "player" : null;
    damage(hit, dmg * 0.45, 0);
    if (by === "player" && hit.driver === "cop") crime(1);
    if (hit === player.car) hitFlash = Math.max(hitFlash, 0.15);
    puff(ex, ey, ez, 0xffe9a8, 0.35, 0.12, 0, true);
  } else if (!kind) puff(ex, ey, ez, 0xcccccc, 0.4, 0.35, 0.6);
}

function playerAttack() {
  const W = WEAPONS[inv.cur];
  if (player.swim) return;
  fireCd = W.rate; player.aimT = 0.5;
  if (W.melee) {
    player.punchT = inv.cur === "bat" ? 0.3 : 0.22; window.SFXEngine.fx(audio, sfxGain, "swing", { v: inv.cur === "bat" ? 1.1 : 0.7 });
    let best = null, bd = W.range;
    for (const p of peds) {
      if (p.state === "dead") continue;
      const d = dist(p, player) + (Math.abs(highOf(p) - highOf(player)) > 1.4 ? 99 : 0), ang = Math.abs(wrap(Math.atan2(p.z - player.z, p.x - player.x) - player.a));
      if (d < bd && ang < 1) { bd = d; best = p; }
    }
    if (best) {
      const a = Math.atan2(best.z - player.z, best.x - player.x);
      hurtPed(best, W.dmg, "player", Math.cos(a) * 3, Math.sin(a) * 3);
      if (best.state !== "dead" && best.hp < 22) { best.state = "down"; best.t = 2.2; best.a = a; best.vx = Math.cos(a) * 3; best.vz = Math.sin(a) * 3; }
      window.SFXEngine.fx(audio, sfxGain, inv.cur === "bat" ? "thud" : "punch", { v: 1.2 });
    }
    return;
  }
  if (player.reload) return;
  if (inv.ammo[inv.cur] <= 0) { window.SFXEngine.noise(audio, sfxGain, 0.012, 3200, 0.2, "bandpass", 4); window.SFXEngine.tone(audio, sfxGain, 1100, 0.025, "triangle", 0.04); note("Out of ammo · press Q to switch"); fireCd = 0.3; return; }
  if (magOf(inv.cur) <= 0) { startReload(); fireCd = 0.2; return; }
  inv.ammo[inv.cur]--; inv.mag[inv.cur] = magOf(inv.cur) - 1; if (pgun) pgun.shotAt = gunClock;
  const base = aimTarget ? Math.atan2(aimTarget.z - player.z, aimTarget.x - player.x) : player.a;
  if (aimTarget) player.a = base;
  if (W.rocket) spawnRocket(player, base, "player");
  else for (let k = 0; k < W.pellets; k++) hitscan(player, 1.35, base + (Math.random() - 0.5) * 2 * W.spread, W.range, W.dmg, "player", aimTarget);
  muzzle(player); shotSound(inv.cur, 0);
  panic = { x: player.x, z: player.z, t: 2.5 };
  if (copsNear(55)) crime(1);
}

function hurtPlayer(dmg) {
  if (player.car) { damage(player.car, dmg * 0.5, 0); hitFlash = Math.max(hitFlash, 0.15); return; }
  if (player.hp <= 0) return;
  if (player.armor > 0) { const soak = Math.min(player.armor, dmg * 0.75); player.armor -= soak; dmg -= soak; }
  player.hp -= dmg; hitFlash = 0.4; player.hurtT = 0.22;
  window.SFXEngine.fx(audio, sfxGain, "punch", { v: 1 }); window.SFXEngine.tone(audio, sfxGain, 210, 0.16, "sawtooth", 0.04, 140, 0.02);
  if (player.hp <= 0) playerDown();
}
function removeCopPeds() { for (let k = peds.length - 1; k >= 0; k--) if (peds[k].kind === "cop") { scene.remove(peds[k].mesh); peds.splice(k, 1); } }
function playerDown() {
  player.hp = 0;
  if (mission) failMission("You went down");
  side = null;
  const fee = Math.min(money, 100); money -= fee; save();
  say("YOU'RE DOWN", `Patched up at Bay General${fee ? ` · -$${fee}` : ""}`, "#ff5f5f", 3.5);
  wanted = 0; calmCops(); removeCopPeds();
  for (const p of peds) if (p.kind === "gang" && p.state === "attack") p.state = "guard";
  for (const w of ["smg", "shotgun", "rifle", "sniper", "launcher"]) { inv.has[w] = false; inv.ammo[w] = 0; }
  inv.ammo.pistol = Math.max(inv.ammo.pistol, 24); player.armor = 0; player.swim = false; player.y = 0;
  if (!inv.has[inv.cur]) inv.cur = "pistol";
  Object.assign(player, { x: HOSPITAL.x, z: HOSPITAL.z, vx: 0, vz: 0, hp: 100, downT: 0 });
  snapCamera();
}

function explode(v, spareDriver) { explodeAt(v.x, v.z, v.lastHitBy, spareDriver, v); }
function explodeAt(x, z, by, spare = false, skip = null, Y = 0) {
  const close = (o) => Math.abs((o.K ? o.y || 0 : highOf(o)) - Y) < 3;
  for (let k = 0; k < 26; k++) puff(x + (Math.random() - 0.5) * 3, Y + 0.6 + Math.random() * 2, z + (Math.random() - 0.5) * 3, pick([0xff5a1f, 0xffb02a, 0xffe14a]), 3, 0.8, 5, true);
  for (let k = 0; k < 8; k++) puff(x + (Math.random() - 0.5) * 3, Y + 1.5, z + (Math.random() - 0.5) * 3, 0x333333, 2.4, 2, 3);
  const P = playerPos();
  if (Math.hypot(x - P.x, z - P.z) < 35) shake = Math.max(shake, 0.5);
  window.SFXEngine.fx(audio, sfxGain, "explosion", { v: 1.7 }); for (let k = 0; k < 6; k++) window.SFXEngine.noise(audio, sfxGain, 0.05, 1500 + Math.random() * 3000, 0.08, "bandpass", 2, 0.2 + k * 0.08 + Math.random() * 0.05);
  panic = { x, z, t: 3 };
  for (const p of peds) if (p.state !== "dead" && close(p) && Math.hypot(p.x - x, p.z - z) < 7) { const a = Math.atan2(p.z - z, p.x - x); hurtPed(p, 70, by, Math.cos(a) * 9, Math.sin(a) * 9); }
  if (!spare && !player.car && close(player) && Math.hypot(player.x - x, player.z - z) < 6.5) hurtPlayer(35);
  for (const o of vehicles) if (o !== skip && !o.wrecked && close(o) && Math.hypot(o.x - x, o.z - z) < 7) { o.lastHitBy = by; damage(o, 40, 0); }
}
const rockets = [];
const rocketGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.8, 8); rocketGeo.rotateZ(Math.PI / 2);
const rocketMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, toneMapped: false });
function spawnRocket(src, angle, by) {
  const m = new THREE.Mesh(rocketGeo, rocketMat);
  const r = { x: src.x + Math.cos(angle) * 1.3, z: src.z + Math.sin(angle) * 1.3, a: angle, t: 0, by, mesh: m, h: highOf(src) + 1.4, vh: 0 };
  if (by === "player" && aimTarget) r.vh = ((highOf(aimTarget) + 1 - r.h) / Math.max(4, dist(aimTarget, src))) * 44; else if (r.h > 4) r.vh = -r.h * 0.55;
  m.position.set(r.x, r.h, r.z); m.rotation.y = -angle; scene.add(m); rockets.push(r);
  window.SFXEngine.fx(audio, sfxGain, "whoosh", { v: 1, dur: 0.7 }); window.SFXEngine.tone(audio, sfxGain, 120, 0.3, "sine", 0.35, 45); window.SFXEngine.noise(audio, sfxGain, 0.35, 800, 0.3, "lowpass", 0.7);
}
function updateRockets(dt) {
  for (let k = rockets.length - 1; k >= 0; k--) {
    const r = rockets[k]; r.t += dt;
    r.h += r.vh * dt; const above = r.h > 3 && !solidAt(r.x + Math.cos(r.a) * 44 * dt, r.z + Math.sin(r.a) * 44 * dt), over = solidAt(r.x, r.z), wall = r.h < 0.15 || (over && r.h > over.h ? r.h < over.h + 0.5 : !above && rayWalls(r.x, r.z, Math.cos(r.a), Math.sin(r.a), 44 * dt, true, 1.4, Math.max(0, r.h - 1.4)) < 44 * dt - 1e-4);
    r.x += Math.cos(r.a) * 44 * dt; r.z += Math.sin(r.a) * 44 * dt;
    r.mesh.position.set(r.x, r.h, r.z);
    if (Math.random() < 0.8) puff(r.x - Math.cos(r.a), r.h, r.z - Math.sin(r.a), 0xbbbbbb, 0.7, 0.6, 0.5);
    let hit = r.t > 70 / 44 || wall || inWater(r.x, r.z);
    if (!hit) for (const p of peds) if (p.state !== "dead" && Math.abs(highOf(p) + 1 - r.h) < 1.6 && Math.hypot(p.x - r.x, p.z - r.z) < 0.9) { hit = true; break; }
    if (!hit) for (const v of vehicles) if (v !== player.car && r.h < 2.6 && Math.hypot(v.x - r.x, v.z - r.z) < v.r) { hit = true; break; }
    if (hit) { explodeAt(r.x, r.z, r.by, false, null, Math.max(0, r.h - 1.4)); scene.remove(r.mesh); rockets.splice(k, 1); }
  }
}

// Armed cops jump out of their cars when you're on foot with stars.
function deployCops() {
  if (player.car || wanted < 1) return;
  if (peds.filter((p) => p.kind === "cop" && p.state !== "dead").length >= 1 + Math.ceil(wanted)) return;
  for (const v of vehicles) {
    if (v.driver !== "cop" || v.mode !== "chase" || v.unloaded) continue;
    if (dist(v, player) < 26 && Math.hypot(v.vx, v.vz) < 9) {
      v.unloaded = true; v.driver = null; v.mode = "traffic"; setDriverMesh(v, null);
      for (const s of [-1, 1]) {
        const x = v.x - Math.sin(v.a) * s * 2.4, z = v.z + Math.cos(v.a) * s * 2.4;
        if (!solidAt(x, z)) spawnPed(x, z, true).state = "attack";
      }
      break;
    }
  }
}

function updateCombat(dt) {
  fireCd -= dt; hitFlash = Math.max(0, hitFlash - dt); player.punchT = Math.max(0, player.punchT - dt); player.aimT = Math.max(0, player.aimT - dt);
  aimTarget = null;
  if (!player.car && inv.cur !== "fists") {
    const W = WEAPONS[inv.cur]; let best = Infinity;
    for (const p of peds) {
      if (p.state === "dead") continue;
      const d = dist(p, player); if (d > W.range) continue;
      const ang = Math.abs(wrap(Math.atan2(p.z - player.z, p.x - player.x) - player.a)); if (ang > (W.cone || 0.5)) continue;
      const score = ang * 25 + d - (p.state === "attack" ? 20 : 0);
      if (score < best && sees(player, p)) { best = score; aimTarget = p; }
    }
  }
  const fireHeld = key("KeyJ") || mouseFire;
  updateRockets(dt);
  if (player.reload) { player.reload.t += dt; if (player.reload.w !== inv.cur || player.car) player.reload = null; else if (player.reload.t >= player.reload.dur) { inv.mag[inv.cur] = Math.min(MAG[inv.cur], inv.ammo[inv.cur]); player.reload = null; tone(880, 0.04, "square", 0.04); } }
  if (!player.car && player.downT <= 0 && player.hp > 0 && fireHeld && fireCd <= 0 && (WEAPONS[inv.cur].auto || !firePrev)) playerAttack();
  firePrev = fireHeld;
  deployCops();
  for (let k = tracers.length - 1; k >= 0; k--) { tracers[k].t -= dt; if (tracers[k].t <= 0) { scene.remove(tracers[k].l); tracers[k].l.geometry.dispose(); tracers.splice(k, 1); } }
}

// ---------- pickups ----------
const pickups = [];
function pickupMesh(type) {
  if (type === "health") { const g = new THREE.Group(), m = new THREE.MeshBasicMaterial({ color: 0x4fff9d }); g.add(new THREE.Mesh(box(0.25, 0.8, 0.25), m), new THREE.Mesh(box(0.8, 0.25, 0.25), m)); return g; }
  if (type === "cash") return new THREE.Mesh(box(0.6, 0.08, 0.35), new THREE.MeshBasicMaterial({ color: 0x6dffb0 }));
  if (type === "armor") { const g = new THREE.Group(), m = new THREE.MeshBasicMaterial({ color: 0x4fa3ff }); g.add(new THREE.Mesh(box(0.7, 0.8, 0.25), m)); return g; }
  const color = { pistol: 0xffd84f, smg: 0x3ff7ff, shotgun: 0xff8a4f, bat: 0xc8915a, rifle: 0x9dff6b, sniper: 0xb388ff, launcher: 0xff5a3a }[type], m = new THREE.MeshBasicMaterial({ color });
  const len = { shotgun: 1.2, smg: 0.9, rifle: 1.3, sniper: 1.6, launcher: 1.3, bat: 1.3 }[type] || 0.6;
  const g = new THREE.Group(), barrel = new THREE.Mesh(box(len, type === "launcher" ? 0.35 : 0.18, type === "launcher" ? 0.35 : 0.18), m), grip = new THREE.Mesh(box(0.18, 0.4, 0.15), m);
  grip.position.set(-0.15, -0.22, 0); g.add(barrel, grip);
  return g;
}
function addPickup(type, p, amount, respawn = true) {
  const mesh = pickupMesh(type); mesh.position.set(p.x, 0.9, p.z); scene.add(mesh);
  pickups.push({ base: p.base || 0, type, x: p.x, z: p.z, amount, cd: 0, mesh, respawn });
}
function dropCash(x, z, amount, base = 0) { addPickup("cash", { x, z, base }, amount, false); }
[corner(2, 3, 1, 1), corner(5, 1, -1, 1), corner(6, 8, 1, -1), corner(1, 6, 1, 1), corner(8, 7, -1, 1), corner(3, 2, 1, -1)].forEach((p) => addPickup("health", p, 40));
[[corner(4, 5, -1, -1), "pistol"], [corner(7, 2, 1, 1), "pistol"], [corner(2, 9, 1, -1), "smg"], [corner(6, 4, -1, -1), "smg"], [corner(1, 4, -1, 1), "shotgun"], [corner(5, 9, 1, 1), "shotgun"]]
  .forEach(([p, w]) => addPickup(w, p, WEAPONS[w].pickup));
[[corner(3, 5, 1, 1), "rifle"], [corner(7, 9, -1, -1), "sniper"], [corner(1, 9, 1, -1), "launcher"], [corner(5, 4, 1, 1), "bat"], [corner(0, 3, 1, 1), "bat"]]
  .forEach(([p, w]) => addPickup(w, p, WEAPONS[w].pickup || 0));
[corner(6, 5, -1, 1), corner(2, 6, 1, 1), corner(8, 2, -1, 1)].forEach((p) => addPickup("armor", p, 50));
function updatePickups(dt) {
  const t = performance.now() / 1000;
  for (let k = pickups.length - 1; k >= 0; k--) {
    const p = pickups[k];
    if (p.cd > 0) { p.cd -= dt; p.mesh.visible = p.cd <= 0; continue; }
    p.mesh.rotation.y = t * 2 + k; p.mesh.position.y = p.base + 0.9 + Math.sin(t * 3 + k) * 0.15;
    const who = p.type === "cash" ? playerPos() : player;
    if (Math.abs(highOf(who) - p.base) > 1.6 || (p.type !== "cash" && player.car) || dist(who, p) > (player.car ? 3 : 1.6)) continue;
    if (p.type === "health") { if (player.hp >= 100) continue; player.hp = Math.min(100, player.hp + p.amount); note("+ Health"); }
    else if (p.type === "armor") { if (player.armor >= 100) continue; player.armor = Math.min(100, player.armor + p.amount); note("+ Armor"); save(); }
    else if (p.type === "cash") { money += p.amount; save(); note(`+$${p.amount}`); }
    else {
      const fresh = !inv.has[p.type]; inv.has[p.type] = true;
      if (!WEAPONS[p.type].melee) inv.ammo[p.type] = (inv.ammo[p.type] || 0) + p.amount;
      if (fresh) inv.cur = p.type;
      note(WEAPONS[p.type].melee ? `Picked up a ${WEAPONS[p.type].name}` : `${WEAPONS[p.type].name} +${p.amount} ammo`); save();
    }
    tone(880, 0.08, "triangle", 0.1); setTimeout(() => tone(1320, 0.1, "triangle", 0.1), 70);
    if (p.respawn) { p.cd = 40; p.mesh.visible = false; } else { scene.remove(p.mesh); pickups.splice(k, 1); }
  }
}

// ---------- stores you can rob, the armory and your garage ----------
const clerks = STORES.filter((st) => st.clerk).map((st) => {
  const m = CITY ? cityPerson(civCity()) : personMesh({ ...civLook(), style: "tee", shirt: st.color, hat: "cap", hatColor: "#ffffff", acc: null });
  m.position.set(st.clerk.x, 0.03, st.clerk.z); m.rotation.y = st.clerkYaw; scene.add(m);
  return { st, mesh: m };
});
let robbing = null, nearStore = null, menuOpen = false, mapOpen = false, waypoint = null;
function updateStores(dt) {
  for (const st of SHOPS) st.cd = Math.max(0, st.cd - dt);
  nearStore = null;
  if (player.car) { if (inPad(player.car, MYGARAGE)) nearStore = GARAGE_SHOP; robbing = null; return; }
  if (highOf(player) < 1.5) for (const st of STORES) if (Math.hypot(player.x - st.spot.x, player.z - st.spot.z) < (st.kind === "mygarage" ? 6 : 3.8)) nearStore = st;
  const armed = !WEAPONS[inv.cur].melee && !player.swim;
  if (nearStore && nearStore.kind === "shop" && armed && nearStore.cd <= 0 && !nearStore.held) {
    if (!robbing || robbing.st !== nearStore) { robbing = { st: nearStore, t: 0 }; tone(880, 0.3, "square", 0.05, 440); }
    robbing.t += dt;
    player.a = Math.atan2(nearStore.clerk.z - player.z, nearStore.clerk.x - player.x); player.aimT = 0.5;
    if (robbing.t > 1.5 && !robbing.alarm) { robbing.alarm = true; crime(1); }
    if (robbing.t >= 5) {
      const take = nearStore.cash + Math.floor(Math.random() * 120);
      money += take; save(); cash(); crime(2);
      say("STORE ROBBED", `${nearStore.name} · +$${take}`, "#4fff9d", 2.8);
      nearStore.cd = 120; robbing = null;
    }
  } else robbing = null;
  if (waypoint && Math.hypot(playerPos().x - waypoint.x, playerPos().z - waypoint.z) < 10) { waypoint = null; note("You've arrived"); }
}
// things to use inside: beds, fridges, hospital beds, tills and drawers
let nearUse = null, indoors = null, indoorT = 0;
const USE_TEXT = { bed: "E: sleep and heal up", fridge: "E: grab something to eat", heal: "E: get patched up ($50)", till: "E: empty the till", lift: "E: take the elevator", stash: "E: open the stash", loot: "E: search the drawers" };
function findUse() {
  nearUse = null; if (player.car || player.downT > 0) { indoors = null; return; }
  const was = indoors; indoors = insideOf(player); if (indoors && was !== indoors) { const n = indoors.kind === "roof" ? "Rooftop" : indoors.k ? `Floor ${indoors.k + 1}` : { flats: "Apartments", mixed: "Arcade building", hotel: "Hotel", home: "Home", office: "Offices", cafe: "Cafe", bar: "Bar", laundry: "Laundromat", police: "Police station", hospital: "Solace Mercy", terminal: "Airport terminal", hangar: "Hangar", workshop: "Workshop", mansion: "Mansion", armory: "Armory" }[indoors.kind]; note(indoors.b.shop && !indoors.k ? indoors.b.shop.name : n || "Inside"); }
  if (!indoors) return; let bd = 1.7; for (const u of indoors.uses) { if (u.done) continue; const d = Math.hypot(u.x - player.x, u.z - player.z); if (d < bd) { bd = d; nearUse = u; } }
}
function doUse(u) {
  if (u.kind === "bed") { if (wanted > 0) { note("Not with the cops outside"); return; } player.hp = 100; dayT += 300; switchFx = 1; note("You slept and feel better"); save(); return; }
  if (u.kind === "fridge") { if (player.hp >= 100) { note("You're not hungry"); return; } player.hp = Math.min(100, player.hp + 30); u.done = true; note("Ate a sandwich: +30 health"); tone(520, 0.1, "triangle", 0.08); return; }
  if (u.kind === "heal") { if (player.hp >= 100) { note("You're in good shape"); return; } if (buy(50)) { player.hp = 100; note("All patched up"); } return; }
  if (u.kind === "lift") { openLift(); return; }
  if (u.kind === "stash") { u.done = true; const n = 150 + Math.floor(Math.random() * 250); money += n; for (const w of ["pistol", "rifle", "smg"]) if (inv.has[w]) inv.ammo[w] += 30; cash(); save(); note(`Rooftop stash: +$${n} and ammo`); return; }
  const take = u.kind === "till" ? 60 + Math.floor(Math.random() * 90) : 10 + Math.floor(Math.random() * 60); u.done = true; money += take; cash(); save(); note(`${u.kind === "till" ? "Emptied the till" : "Found cash"}: +$${take}`);
  const seen = peds.some((p) => p.state !== "dead" && p.home && dist(p, player) < 14 && sees(p, player)); if (u.kind === "till" || seen) { crime(u.kind === "till" ? 1 : 1); panic = { x: player.x, z: player.z, t: 2 }; }
}
function openLift() {
  const R = indoors.root, here = indoors.k; openMenu("ELEVATOR", "#ffb35a", (list) => { const go = (k) => () => { closeMenu(); const [x, z] = R.core.at(1.35, 1.2); Object.assign(player, { x, z, lx: x, lz: z, vx: 0, vz: 0, y: 0, vy: 0, base: R.bases[k], a: -R.core.yaw + 0 }); switchFx = 0.7; snapCamera(); tone(880, 0.15, "sine", 0.1); setTimeout(() => tone(660, 0.3, "sine", 0.1), 160); };
    const all = [...Array(R.nf + 1).keys()].reverse(); for (let i = 0; i < all.length; i += 4) row(list, i ? "" : "Pick a floor", i ? "" : `You're on ${here === R.nf ? "the roof" : `floor ${here + 1}`}`, all.slice(i, i + 4).map((k) => [k === R.nf ? "Roof" : k ? `Floor ${k + 1}` : "Lobby", go(k), k === here])); });
}
function tryInteract() {
  if (player.car) {
    if (nearStore === GARAGE_SHOP && Math.hypot(player.car.vx, player.car.vz) < 8) { storeCar(); return true; }
    return false;
  }
  if (nearUse) { doUse(nearUse); return true; }
  if (nearStore === ARMORY_SHOP) { openArmory(); return true; }
  if (nearStore === GARAGE_SHOP) { openGarage(); return true; }
  if (!vehicles.some((v) => !v.wrecked && !v.target && dist(v, player) < 3.2) && street.use()) return true;
  return false;
}
function storeCar() {
  const v = player.car;
  if (v.target) { note("You can't store that car"); return; }
  if (garageCars.length >= 4) { note("Your garage is full (4 cars)"); return; }
  garageCars.push({ kind: v.kind, color: v.color }); save();
  useVehicle(); const k = vehicles.indexOf(v); if (k >= 0) removeVehicle(k);
  say("CAR STORED", `${v.K.name} is safe in your garage`, "#3ff7ff", 2.2); tone(660, 0.15, "triangle", 0.1);
}
const ARMORY_ITEMS = [
  ["bat", 80, "Heavy swing, no ammo needed"], ["pistol", 250, "Reliable sidearm"], ["smg", 600, "Hold to spray"], ["shotgun", 700, "Brutal up close"],
  ["rifle", 1200, "Fast and accurate"], ["sniper", 1800, "Huge damage, very long range"], ["launcher", 3000, "Rockets that blow up cars"],
];
const AMMO_PACKS = { pistol: [60, 36], smg: [120, 120], shotgun: [80, 16], rifle: [150, 90], sniper: [150, 10], launcher: [400, 5] };
const CAR_SHOP = [["sedan", 400], ["van", 500], ["sport", 900], ["muscle", 1500], ["super", 4000]];
function buy(price) { if (money < price) { tone(160, 0.2, "square", 0.06); note(`You need $${price}`); return false; } money -= price; save(); cash(); return true; }
function openMenu(title, color, build) {
  menuOpen = true; mouseFire = false;
  const m = $("menu"); m.hidden = false; m.style.setProperty("--accent", color);
  $("menuTitle").textContent = title;
  const list = $("menuList");
  const render = () => { list.innerHTML = ""; $("menuMoney").textContent = `$${money.toLocaleString()}`; build(list, render); };
  render();
}
function closeMenu() { menuOpen = false; $("menu").hidden = true; }
function row(list, name, desc, buttons) {
  const r = document.createElement("div"); r.className = "mrow";
  const t = document.createElement("div"); t.innerHTML = `<b>${name}</b><small>${desc}</small>`; r.append(t);
  for (const [label, fn, disabled] of buttons) { const b = document.createElement("button"); b.textContent = label; b.disabled = !!disabled; b.onclick = fn; r.append(b); }
  list.append(r);
}
function openArmory() {
  openMenu("ARMORY", "#ff5a3a", (list, render) => {
    for (const [w, price, desc] of ARMORY_ITEMS) {
      const W = WEAPONS[w], own = inv.has[w], pack = AMMO_PACKS[w];
      const btns = [[own ? "Owned" : `Buy $${price}`, () => { if (buy(price)) { inv.has[w] = true; if (pack) inv.ammo[w] += pack[1]; inv.cur = w; save(); render(); } }, own]];
      if (pack) btns.push([`+${pack[1]} ammo $${pack[0]}`, () => { if (buy(pack[0])) { inv.ammo[w] += pack[1]; save(); render(); } }, !own]);
      row(list, W.name, `${desc}${pack && own ? ` · ${inv.ammo[w]} ammo` : ""}`, btns);
    }
    if (inv.has.rifle) row(list, "AK-74 finish", `Now: ${AK_STYLES[akStyle]}`, Object.entries(AK_STYLES).filter(([k]) => k !== akStyle).map(([k, n]) => [n, () => { akStyle = k; pgunKey = ""; save(); render(); tone(660, 0.08, "triangle", 0.08); }]));
    row(list, "Body armor", `Soaks up most damage · ${Math.round(player.armor)}/100`, [["Buy $250", () => { if (buy(250)) { player.armor = 100; save(); render(); } }, player.armor >= 100]]);
  });
}
function openGarage() {
  openMenu("YOUR GARAGE", "#3ff7ff", (list, render) => {
    if (!garageCars.length) row(list, "No cars stored", "Drive a car onto the blue pad outside and press E to keep it here.", []);
    garageCars.forEach((c, k) => row(list, `<span class="sw" style="background:${c.color}"></span>${KINDS[c.kind].name}`, `Top speed ${Math.round(KINDS[c.kind].maxV * 2.237)} mph`,
      [["Take out", () => { garageCars.splice(k, 1); save(); closeMenu(); deliverCar(c.kind, c.color); }]]));
    for (const [kind, price] of CAR_SHOP) {
      const K = KINDS[kind];
      row(list, `Buy: ${K.name}`, `${Math.round(K.maxV * 2.237)} mph · goes straight into your garage`, [[`$${price.toLocaleString()}`, () => {
        if (garageCars.length >= 4) { note("Your garage is full (4 cars)"); return; }
        if (buy(price)) { garageCars.push({ kind, color: pick(K.colors) }); save(); render(); }
      }]]);
    }
  });
}
function deliverCar(kind, color) {
  const pad = padCentre(MYGARAGE);
  const v = makeVehicle(kind, pad.x, pad.z, -Math.PI / 2, null, color);
  player.x = pad.x - 2.5; player.z = pad.z; useVehicle();
  say(KINDS[kind].name.toUpperCase(), "Fresh out of the garage", "#3ff7ff", 2);
}

// ---------- main update ----------
function update(dt) {
  dayT += dt; shake = Math.max(0, shake - dt); switchFx = Math.max(0, switchFx - dt * 1.6);
  if (message.t > 0) message.t -= dt;
  if (toast.t > 0) toast.t -= dt;
  if (dialog.t > 0) dialog.t -= dt;

  if (!player.car) {
    if (player.downT > 0) { player.downT -= dt; player.vx *= Math.exp(-5 * dt); player.vz *= Math.exp(-5 * dt); }
    else {
      const turn = (key("KeyD", "ArrowRight") ? 1 : 0) - (key("KeyA", "ArrowLeft") ? 1 : 0);
      const fwd = (key("KeyW", "ArrowUp") ? 1 : 0) - (key("KeyS", "ArrowDown") ? 1 : 0);
      player.a = wrap(player.a + turn * 3.2 * dt);
      const run = key("ShiftLeft", "ShiftRight");
      const sp = (player.swim ? (run ? 4.4 : 2.9) : run ? 8.5 : 4.6) * (fwd < 0 ? 0.55 : 1);
      player.vx = Math.cos(player.a) * sp * fwd; player.vz = Math.sin(player.a) * sp * fwd;
      player.running = run && fwd > 0;
      if (fwd) player.walk += dt * sp * 2.2;
    }
    if (player.lx !== undefined && Math.hypot(player.x - player.lx, player.z - player.lz) > 6) { player.base = 0; player.y = 0; player.vy = 0; } // moved somewhere else entirely
    player.x += player.vx * dt; player.z += player.vz * dt;
    collide(player, 0.45, 0); player.lx = player.x; player.lz = player.z;
    // jumping
    if (player.y > 0 || player.vy > 0) { player.vy -= 18 * dt; player.y += player.vy * dt; }
    { const Y = (player.base || 0) + player.y, g = groundAt(player); if (player.vy <= 0 && Y - g < (player.y > 0.02 ? 0.02 : 0.65)) { const hard = -player.vy; player.base = g; player.y = 0; player.vy = 0; if (hard > 11.5) { shake = 0.3; window.SFXEngine.fx(audio, sfxGain, "thud", { v: 1.2 }); const hurt = (hard - 11.5) * 8; if (hurt > 25) player.downT = 1.2; hurtPlayer(hurt); } } else { player.base = g; player.y = Y - g; } }
    // swimming in the bay
    const wasSwim = player.swim;
    player.swim = inWater(player.x, player.z) && highOf(player) < 0.6;
    if (player.swim && !wasSwim) { for (let k = 0; k < 10; k++) puff(player.x, 0.2, player.z, 0xdff6ff, 0.8, 0.6, 2); window.SFXEngine.fx(audio, sfxGain, "splash", { v: 1.1 }); player.y = 0; player.vy = 0; }
    if (player.swim && Math.hypot(player.vx, player.vz) > 1 && Math.random() < 0.15) puff(player.x, 0.1, player.z, 0xdff6ff, 0.5, 0.5, 0.6);
  }

  for (const v of vehicles) {
    if (v.wrecked) {
      v.vx *= Math.exp(-2 * dt); v.vz *= Math.exp(-2 * dt);
      if (v.sunk) { v.sinkT += dt; v.y = Math.max(-3, v.y - dt * 0.8); v.vx *= 0.95; v.vz *= 0.95; continue; }
      if (v.burnT > 0) { v.burnT -= dt; if (Math.random() < 0.5) puff(v.x, 1.4, v.z, pick([0xff5a1f, 0xffb02a, 0xffe14a]), 1.4, 0.5, 3, true); }
      if (Math.random() < 0.15) puff(v.x, 1.6, v.z, 0x222222, 1.2, 1.8, 2.5);
    } else if (v === player.car) drivePlayer(v, dt);
    else if (v.driver === "cop" && (v.mode === "chase" || v.mode === "respond")) copDrive(v, dt);
    else if (v.mode === "flee") trafficDrive(v, dt, 24);
    else if (v.driver === "ai" || v.driver === "cop") trafficDrive(v, dt);
    else { v.vx *= Math.exp(-2.5 * dt); v.vz *= Math.exp(-2.5 * dt); }
    v.x += v.vx * dt; v.z += v.vz * dt;
    carAirAndWater(v, dt);
    if (v.sunk) continue;
    const hit = collide(v, v.r, 0.25);
    v.crashCd = Math.max(0, v.crashCd - dt);
    if (hit > 12 && !v.wrecked) damage(v, (hit - 12) * (v.K.two ? 0.5 : 1.3), hit);
    if (v.K.two && hit > (v.K.pedal ? 11 : 18) && v === player.car) throwRider(v, hit);
    if (v === player.car && !v.K.two && v.slip > 7 && !v.air && Math.random() < 0.5) { const c = Math.cos(v.a), sn = Math.sin(v.a); puff(v.x - c * 1.8, 0.3, v.z - sn * 1.8, 0xcccccc, 1.1, 0.8, 0.8); }
    if (v.hp < 35 && !v.wrecked && Math.random() < 0.15) puff(v.x + Math.cos(v.a) * 1.8, 1.2, v.z + Math.sin(v.a) * 1.8, v.hp < 15 ? 0x333333 : 0x999999, 0.9, 1.1, 2);
  }
  for (let a = 0; a < vehicles.length; a++) {
    const p = vehicles[a];
    for (let b = a + 1; b < vehicles.length; b++) {
      const q = vehicles[b], dx = q.x - p.x, dz = q.z - p.z, min = p.r + q.r;
      if (p.y > 1.5 || q.y > 1.5 || p.sunk || q.sunk) continue;
      if (Math.abs(dx) > min || Math.abs(dz) > min) continue;
      const d = Math.hypot(dx, dz);
      if (d >= min || d < 0.001) continue;
      const nx = dx / d, nz = dz / d, push = (min - d) / 2;
      p.x -= nx * push; p.z -= nz * push; q.x += nx * push; q.z += nz * push;
      const vn = (q.vx - p.vx) * nx + (q.vz - p.vz) * nz;
      if (vn < 0) {
        const j = -(1 + 0.3) * vn / 2;
        p.vx -= nx * j; p.vz -= nz * j; q.vx += nx * j; q.vz += nz * j;
        if (p !== player.car) p.stun = 0.5; if (q !== player.car) q.stun = 0.5;
        if (-vn > 12) { damage(p, (-vn - 12) * 0.9, -vn); damage(q, (-vn - 12) * 0.9, -vn); }
        for (const o of [p, q]) if (o.K.two && o === player.car && -vn > (o.K.pedal ? 9 : 15)) throwRider(o, -vn);
        const pc = player.car;
        if (pc && (p === pc || q === pc) && -vn > 10) { const o = p === pc ? q : p; if (o.driver === "cop") crime(1); }
      }
    }
    if (!player.car && highOf(player) < 1.5 && player.downT <= 0 && Math.hypot(p.vx, p.vz) > 8 && dist(p, player) < p.r + 0.5) {
      player.downT = 1.4; player.vx = p.vx * 0.6; player.vz = p.vz * 0.6; tone(140, 0.15, "triangle", 0.12, 70); hurtPlayer(Math.hypot(p.vx, p.vz) * 1.6);
    }
  }
  if (!player.car && highOf(player) < 1.5 && player.downT <= 0) for (const v of vehicles) {
    const d = dist(v, player);
    if (d < v.r + 0.5 && d > 0.001) { player.x = v.x + ((player.x - v.x) / d) * (v.r + 0.5); player.z = v.z + ((player.z - v.z) / d) * (v.r + 0.5); }
  }

  updateCombat(dt);
  updateStores(dt); findUse();
  player.hurtT = Math.max(0, player.hurtT - dt);
  managePeds(); updatePeds(dt); crimes.update(dt, !started || !!mission || !!side); street.update(dt); alleys.update(playerPos(), 0.5 - 0.5 * Math.cos((dayT / 720) * Math.PI * 2)); manageVehicles(dt); updateWanted(dt); updateMissions(dt); updatePickups(dt);
  for (let k = particles.length - 1; k >= 0; k--) {
    const p = particles[k]; p.t -= dt;
    p.s.position.x += p.vx * dt; p.s.position.y += p.vy * dt; p.s.position.z += p.vz * dt;
    if (p.grow) p.s.scale.multiplyScalar(1 + dt * 0.8);
    p.s.material.opacity = Math.max(0, p.t / p.life) * (p.grow ? 0.6 : 1);
    if (p.t <= 0) { scene.remove(p.s); p.s.material.dispose(); particles.splice(k, 1); }
  }
  updateSounds();
}
function throwRider(v, hit) {
  if (player.car !== v) return;
  const vx = v.vx, vz = v.vz;
  useVehicle();
  player.downT = 1.4; player.vx = vx * 0.6; player.vz = vz * 0.6;
  hurtPlayer(Math.min(35, hit * 0.9));
  v.fallen = true; v.vx *= 0.3; v.vz *= 0.3;
  window.SFXEngine.fx(audio, sfxGain, "thud", { v: 1.4 }); window.SFXEngine.fx(audio, sfxGain, "whoosh", { v: 0.6, dur: 0.25 }); note("Thrown off!");
}
function carAirAndWater(v, dt) {
  if (v.sunk) return;
  if (v.air) {
    v.vy -= 24 * dt; v.y += v.vy * dt; v.airT += dt;
    v.vx *= Math.exp(-0.15 * dt); v.vz *= Math.exp(-0.15 * dt);
    if (v.y <= 0) {
      v.y = 0; v.air = false;
      if (v.vy < -14) { damage(v, (-v.vy - 14) * 3, -v.vy); shake = Math.max(shake, 0.3); }
      window.SFXEngine.fx(audio, sfxGain, "thud", { v: 1.3 }); window.SFXEngine.noise(audio, sfxGain, 0.06, 2400, 0.08, "bandpass", 2, 0.02);
      for (let k = 0; k < 8; k++) puff(v.x, 0.3, v.z, onSand(v.x, v.z) ? 0xe8d39a : 0x999999, 1, 0.7, 1);
      if (v === player.car && v.airT > 0.9) { const bonus = Math.round(v.airT * 40); money += bonus; save(); cash(); say("STUNT JUMP", `${v.airT.toFixed(1)}s of air · +$${bonus}`, "#3ff7ff", 2.2); }
      v.vy = 0;
    }
    return;
  }
  // ramps
  let onRamp = false;
  for (const rp of RAMPS) {
    const dx = v.x - rp.x, dz = v.z - rp.z, c = Math.cos(rp.a), sn = Math.sin(rp.a);
    const u = dx * c + dz * sn, w = -dx * sn + dz * c;
    if (Math.abs(u) > rp.l / 2 || Math.abs(w) > rp.w / 2 + 0.4) continue;
    const f = v.vx * c + v.vz * sn;
    onRamp = true;
    v.y = ((u + rp.l / 2) / rp.l) * rp.h; v.pitch = Math.atan2(rp.h, rp.l);
    if (f > 11 && u + f * dt * 1.5 > rp.l / 2 - 0.3) { v.air = true; v.airT = 0; v.vy = f * (rp.h / rp.l) * 1.2 + 3; v.pitch = 0; }
    break;
  }
  if (!onRamp) { v.y = 0; v.pitch = 0; }
  // driving into the bay
  if (inWater(v.x, v.z)) {
    v.waterT += dt; v.vx *= Math.exp(-3 * dt); v.vz *= Math.exp(-3 * dt);
    if (Math.random() < 0.4) puff(v.x + (Math.random() - 0.5) * 3, 0.3, v.z + (Math.random() - 0.5) * 3, 0xdff6ff, 1, 0.6, 2);
    if (v.waterT > 1.1) sinkVehicle(v);
  } else v.waterT = 0;
}
function sinkVehicle(v) {
  setDriverMesh(v, null);
  v.sunk = true; v.wrecked = true; v.hp = 0; v.burnT = 0; v.sinkT = 0;
  window.SFXEngine.fx(audio, sfxGain, "splash", { v: 1.4 }); window.SFXEngine.noise(audio, sfxGain, 1.2, 400, 0.15, "lowpass", 0.7, 0.2);
  if (v === player.car) { player.car = null; v.driver = null; player.x = v.x; player.z = v.z; player.vx = player.vz = 0; say("SPLASH!", "Your ride sank. Swim for shore!", "#7fd8ff", 2.6); }
  else v.driver = null;
}
function damage(v, amount, impact) {
  if (v.wrecked) return;
  v.hp -= amount;
  if (impact > 0 && v.crashCd <= 0 && (v === player.car || dist(v, playerPos()) < 60)) { crashSound(Math.min(1.6, impact / 60)); v.crashCd = 0.3; }
  if (v === player.car && impact > 16) shake = 0.3;
  if (v.hp <= 0) {
    v.hp = 0; v.wrecked = true; v.burnT = 4; wreckLook(v);
    const wasMine = v === player.car;
    for (let k = 0; k < 14; k++) puff(v.x, 1 + Math.random(), v.z, pick([0xff5a1f, 0xffb02a, 0xffe14a]), 2, 0.7, 4, true);
    window.SFXEngine.fx(audio, sfxGain, "explosion", { v: 1.8 }); window.SFXEngine.noise(audio, sfxGain, 0.4, 3000, 0.12, "bandpass", 0.8, 0.05);
    if (v === player.car) { useVehicle(); say("WRECKED", "Find another ride", "#ff8a4f"); }
    else if (v.driver === "ai" || v.driver === "cop") { const p = spawnPed(v.x + 3.5, v.z, v.driver === "cop"); p.state = "flee"; p.t = 3; p.fx = 1; p.fz = 0; v.driver = null; setDriverMesh(v, null); }
    explode(v, wasMine);
  }
}

// ---------- scene sync & camera ----------
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), tmp = new THREE.Vector3();
let camReady = false;
function snapCamera() { camReady = false; }
const headlight = new THREE.SpotLight(0xfff2c8, 0, 70, 0.55, 0.5, 1.2);
scene.add(headlight, headlight.target);
const SKY_DAY = new THREE.Color(0x8fcaff), SKY_DUSK = new THREE.Color(0xff8a6a), SKY_NIGHT = new THREE.Color(0x150a2e);
const skyColor = new THREE.Color();

function sync(dt) {
  gunClock += dt; updateDebris(dt);
  const t = performance.now() / 1000;
  const night = 0.5 - 0.5 * Math.cos((dayT / 720) * Math.PI * 2);
  for (const v of vehicles) {
    v.mesh.position.set(v.x, v.y || 0, v.z); v.mesh.rotation.y = -v.a;
    const ud = v.mesh.userData, spd = v.vx * Math.cos(v.a) + v.vz * Math.sin(v.a);
    if (ud.wheels) for (const w of ud.wheels) {
      if (ud.bike) w.rotation.z -= (spd / ud.wheelR) * dt;
      else { w.rotation.z -= (spd / ud.wheelR) * dt; w.rotation.y = w.userData.front ? -(v.steer || 0) * 0.45 : 0; }
    }
    if (ud.tail) ud.tail.color.setRGB(1, 0.16, 0.24).multiplyScalar(v.braking && !v.wrecked ? 3.2 : 0.9 + night * 0.8);
    if (ud.bike) {
      const yaw = wrap(v.a - (v.prevA ?? v.a)) / Math.max(dt, 0.001); v.prevA = v.a;
      const target = v.fallen || (!v.riderMesh && Math.hypot(v.vx, v.vz) < 0.5) ? 1.25 : clamp(yaw * Math.abs(spd) * 0.04, -0.6, 0.6);
      v.lean = (v.lean || 0) + (target - (v.lean || 0)) * (1 - Math.exp(-8 * dt));
      ud.lean.rotation.x = v.lean; ud.lean.position.y = v.lean > 1 ? 0.15 : 0;
      if (v.riderMesh && v.riderMesh.userData.rider) { v.pedalT = (v.pedalT || 0) + Math.abs(spd) * dt * 1.6; citySeat(v.riderMesh, true, v.kind === "bicycle" ? v.pedalT : 0); }
      else if (v.riderMesh) {
        const ru = v.riderMesh.userData, pedal = v.kind === "bicycle";
        v.pedalT = (v.pedalT || 0) + Math.abs(spd) * dt * 1.6;
        ru.body.rotation.z = pedal ? -0.35 : -0.55;
        for (let k = 0; k < 2; k++) {
          const ph = v.pedalT + k * Math.PI;
          ru.legs[k].rotation.z = pedal ? 1.15 + Math.sin(ph) * 0.45 : 1.35;
          ru.knees[k].rotation.z = pedal ? -1.4 - Math.cos(ph) * 0.4 : -1.6;
          ru.arms[k].rotation.set(0, 0, pedal ? 1.15 : 1.25); ru.elbows[k].rotation.z = 0.35;
        }
      }
    }
    v.mesh.rotation.z = v.air ? clamp(v.vy * 0.03, -0.45, 0.45) : v.pitch || 0;
    if (v.sunk) v.mesh.rotation.x = Math.min(0.5, v.sinkT * 0.15);
    const lights = v.mesh.userData.lights;
    if (lights && !v.wrecked) {
      const lit = v.mode === "chase" || v.mode === "respond" || v.home || v === player.car, on = lit && Math.floor(t * 7) % 2;
      lights[0].material = on ? redOn : redOff; lights[1].material = !on && lit ? blueOn : blueOff;
    }
  }
  const people = peds.map((p) => [p, p.state === "down" || p.state === "dead", p.state === "dead"]);
  people.push([player, player.downT > 0, false]);
  const ek = 1 - Math.exp(-12 * dt), jk = 1 - Math.exp(-18 * dt);
  const RJ = (o, x, y, z) => { o.rotation.x += (x - o.rotation.x) * jk; o.rotation.y += (y - o.rotation.y) * jk; o.rotation.z += (z - o.rotation.z) * jk; };
  const PP = playerPos();
  for (const [p, down, dead] of people) {
    const m = p.mesh, u = m.userData, isP = p === player;
    p.hurtT = Math.max(0, (p.hurtT || 0) - (isP ? 0 : dt));
    m.visible = !isP || !player.car;
    if (!m.visible) continue;
    // smooth falls and get-ups instead of snapping
    p.fallK = (p.fallK || 0) + ((down ? 1 : 0) - (p.fallK || 0)) * ek;
    const swim = isP && player.swim && !down;
    const sink = dead && p.deadT > 6 ? -(p.deadT - 6) * 0.7 : 0;
    const moving = isP ? Math.hypot(player.vx, player.vz) > 0.5 : p.state === "job" ? Math.hypot(p.vx, p.vz) > 0.3 : p.state === "walk" || p.state === "flee" || (p.state === "attack" && Math.hypot(p.vx, p.vz) > 0.3);
    const jobV = p.state === "job" ? Math.hypot(p.vx, p.vz) : 0, running = isP ? player.running : p.state === "flee" || p.state === "attack" || jobV > 3.6;
    const air = isP && player.y > 0.05;
    if (p.wasAir && !air) p.landK = 1; p.wasAir = air; p.landK = Math.max(0, (p.landK || 0) - dt * 4);
    // turn smoothly instead of snapping to a new heading
    if (p.ra === undefined) p.ra = p.a;
    const pra = p.ra; p.ra += wrap(p.a - p.ra) * (isP ? 1 - Math.exp(-30 * dt) : 1 - Math.exp(-9 * dt));
    const turn = wrap(p.ra - pra) / Math.max(dt, 1e-3);
    m.position.set(p.x, (p.base || 0) + (isP ? player.y : 0) + sink + (swim ? -0.75 : 0), p.z); m.rotation.y = -p.ra;
    if (u.city && !isP) { cityPose(p, u, dt, t, down, dead, moving, running, PP); continue; }
    const useMo = MOCAP && !down && !swim && p.fallK < 0.04;
    if (u.city) playerCityAnim(p, u, dt, down, swim, air);
    else if (useMo) mocapPose(p, u, dt, t, isP, moving, running, air, turn, jk, PP);
    else {
      const amp = moving && !down && !swim ? (running ? 1.1 : 0.75) : 0, ph = p.walk || 0, s1 = Math.sin(ph);
      u.body.rotation.z = -Math.PI / 2 * p.fallK + (swim ? -1.3 : 0) * (1 - p.fallK) + (p.hurtT > 0 ? p.hurtT * 1.4 : 0);
      u.body.position.y = 0.25 * p.fallK; u.body.position.x = -0.9 * p.fallK;
      // hips bob and sway; the chest twists against the stride and leans into turns
      u.hips.position.y = 0.92 - (amp ? Math.abs(Math.cos(ph)) * 0.055 * amp : Math.sin(t * 2.1 + p.x) * 0.004) - p.landK * 0.12;
      RJ(u.hips, amp ? s1 * 0.07 * amp : 0, 0, 0);
      RJ(u.torso, clamp(turn * amp * 0.04, -0.2, 0.2), -s1 * 0.12 * amp, -(running && moving ? 0.2 : moving ? 0.06 : 0) - p.landK * 0.2 + (p.hurtT > 0 ? p.hurtT * 0.4 : 0));
      // people near you turn their head to look at you
      let look = 0;
      if (!isP && !down && !player.car) { const dx = PP.x - p.x, dz = PP.z - p.z; if (dx * dx + dz * dz < 64) look = -clamp(wrap(Math.atan2(dz, dx) - p.ra), -1.1, 1.1); }
      RJ(u.head, 0, look, amp ? Math.sin(ph * 2) * 0.03 : 0);
      for (let k = 0; k < 2; k++) {
        const lph = ph + (k ? Math.PI : 0), sl = Math.sin(lph), cl = Math.cos(lph);
        let lz, kz;
        if (air) { lz = k ? -0.4 : 0.7; kz = k ? -0.6 : -1.2; }
        else if (swim) { lz = (k ? -1 : 1) * Math.sin(t * 8) * 0.3; kz = -0.3; }
        else if (down) { lz = 0.1; kz = -0.25; }
        else if (amp) { lz = sl * amp * 0.8; kz = -(0.1 + Math.max(0, cl) * 0.95 * amp + (running ? 0.25 : 0)); }
        else { lz = 0.02; kz = -0.06; }
        lz += p.landK * 0.35; kz -= p.landK * 0.7;
        RJ(u.legs[k], (k ? -1 : 1) * 0.03, 0, lz); RJ(u.knees[k], 0, 0, kz); RJ(u.ankles[k], 0, 0, -(lz + kz) * 0.55);
        const az = -Math.sin(lph) * amp * 0.8;
        if (swim) u.arms[k].rotation.set(0, 0, t * 6 + (k ? Math.PI : 0));
        else RJ(u.arms[k], (k ? -1 : 1) * (air ? 0.7 : 0.08), 0, air ? 0.4 : az + (amp ? 0 : Math.sin(t * 2.1 + k) * 0.02));
        RJ(u.elbows[k], 0, 0, swim ? 0.1 : air ? 0.6 : (running && moving ? 1.25 : moving ? 0.4 : 0.15) + Math.max(0, Math.sin(lph)) * 0.3 * amp);
      }
    }
    if (!down && !swim) {
      if (isP) {
        const W = WEAPONS[inv.cur];
        if (inv.cur === "bat" && u.city) cityBat(u, m);
        else if (inv.cur === "fists" && u.city) cityFists(u, m);
        else if (inv.cur === "bat") { const k = player.punchT > 0 ? 1 - player.punchT / 0.3 : 0; u.arms[1].rotation.set(player.punchT > 0 ? -1.2 + k * 2.4 : 0.2, 0, player.punchT > 0 ? 1.4 : 0.9); u.elbows[1].rotation.z = player.punchT > 0 ? 0.15 : 0.9; if (player.punchT > 0) u.torso.rotation.y = lerp(0.4, -0.4, k); }
        else if (inv.cur === "fists") {
          if (player.aimT > 0 || player.punchT > 0) { u.arms[0].rotation.set(0.15, 0, 0.9); u.elbows[0].rotation.z = 1.9; u.arms[1].rotation.set(-0.15, 0, player.punchT > 0 ? Math.PI / 2 : 0.9); u.elbows[1].rotation.z = player.punchT > 0 ? 0.05 : 1.9; if (player.punchT > 0) u.torso.rotation.y = -0.35; }
        }
        else if (pgun) posePlayerGun(u, m, dt);
        else if (!u.city) { u.arms[1].rotation.set(0, 0, Math.PI / 2); u.elbows[1].rotation.z = 0.05; if (W.two) { u.arms[0].rotation.set(-0.5, 0, Math.PI / 2 - 0.25); u.elbows[0].rotation.z = 0.55; } }
      } else if (p.aimT > 0) { u.arms[1].rotation.set(0, 0, Math.PI / 2); u.elbows[1].rotation.z = 0.05; u.arms[0].rotation.set(-0.45, 0, Math.PI / 2 - 0.3); u.elbows[0].rotation.z = 0.5; }
      if (!isP) pedGun(p, u, p.aimT > 0 && !down);
    }
    if (isP) ensureGun(swim || down);
    if (isP) {
      u.gun.visible = (inv.cur === "bat") && !swim && !down;
      u.gun.scale.set(inv.cur === "launcher" ? 2.2 : 1, { pistol: 0.38, smg: 0.55, shotgun: 0.85, rifle: 0.95, sniper: 1.2, launcher: 0.9, bat: 0.95 }[inv.cur] || 0.4, inv.cur === "launcher" ? 2.2 : 1);
      u.gun.material = inv.cur === "bat" ? batMat : gunMat;
    }
    u.stars.visible = down && !dead;
    if (down && !dead) u.stars.children.forEach((s, k) => { const a = t * 4 + (k * Math.PI * 2) / 3; s.position.set(Math.cos(a) * 0.35 + 0.9, 0.7, Math.sin(a) * 0.35); });
  }
  const T0p = playerPos();
  for (const c of clerks) {
    const robbed = (robbing && robbing.st === c.st) || c.st.held, closed = c.st.cd > 0;
    c.mesh.visible = !closed;
    const u = c.mesh.userData;
    if (u.city) { // townsfolk clerk: idles behind the counter; hands go up when you rob the place
      if (closed) continue;
      u.city.play(u.city.idle, 1); u.city.update(dt, dist(c.mesh.position, T0p) > 45);
      if (robbed) { const m = c.mesh, sh = Math.sin(t * 22) * 0.015; m.updateMatrixWorld(true);
        armReach(u.arms[0], u.elbows[0], PW(m, 0.12, 2.02 + sh, -0.26, _pt2), PW(m, -0.1, 1.5, -0.7, _pw));
        armReach(u.arms[1], u.elbows[1], PW(m, 0.12, 2.02 - sh, 0.26, _pt3), PW(m, -0.1, 1.5, 0.7, _pw)); }
      continue;
    }
    u.arms[0].rotation.set(robbed ? -2.9 : 0, 0, 0); u.arms[1].rotation.set(robbed ? 2.9 : 0, 0, 0);
    u.elbows[0].rotation.z = robbed ? 0.4 : 0.15; u.elbows[1].rotation.z = robbed ? 0.4 : 0.15;
  }
  // story characters: Marisol waves you over, Vance waits by his car
  const T0 = playerPos(), near = dist(marisol, T0) < 25;
  marisol.mesh.position.set(marisol.x, 0, marisol.z);
  marisol.mesh.rotation.y = -(near ? Math.atan2(T0.z - marisol.z, T0.x - marisol.x) : Math.PI);
  const waving = near && storyIdx < STORY.length && !mission, mu = marisol.mesh.userData;
  if (mu.city) { // she idles, and waves you over with her left hand when you're close
    mu.city.play(mu.city.idle, 1); mu.city.update(dt, !near);
    if (waving) { const m = marisol.mesh; m.updateMatrixWorld(true); armReach(mu.arms[0], mu.elbows[0], PW(m, 0.18, 1.95, -0.38 + Math.sin(t * 9) * 0.12, _pt2), PW(m, -0.1, 1.4, -0.9, _pw)); }
  } else {
  mu.arms[0].rotation.x = waving ? -2.6 : 0;
  mu.elbows[0].rotation.x = waving ? Math.sin(t * 9) * 0.6 : 0;
  mu.arms[1].rotation.z = waving ? 0 : 0.6; mu.elbows[1].rotation.z = waving ? 0.15 : 1.6;
  }
  const bossCar = mission && mission.car && mission.car.boss ? mission.car : null;
  vance.mesh.visible = !!(bossCar && bossCar.driver === null && !bossCar.wrecked);
  if (vance.mesh.visible) {
    vance.x = bossCar.x - 1.2; vance.z = bossCar.z + 2.6;
    vance.mesh.position.set(vance.x, 0, vance.z); vance.mesh.rotation.y = -Math.atan2(T0.z - vance.z, T0.x - vance.x);
    const vu = vance.mesh.userData; if (vu.city) { vu.city.play("selfcheck", 1); vu.city.update(dt, false); } else vu.arms[1].rotation.z = 0.3 + Math.sin(t * 2) * 0.15;
  }
  // markers
  const marks = [];
  if (mission) for (const m of mission.marks) marks.push([m, mission.race ? 0x3ff7ff : m === mission.car ? 0xff4f4f : 0xffd84f, mission.race ? 9 : 4]);
  else if (!side && storyIdx < STORY.length) marks.push([STORY_MARK, 0xff4fd8, 4]);
  if (side) { if (side.type === "delivery") marks.push([side.dest, 0xffd84f, 5]); else if (side.cps[side.idx]) marks.push([side.cps[side.idx], 0x3ff7ff, 9]); }
  else if (!mission && storyIdx >= STORY.length) for (const j of SIDE_JOBS) marks.push([j, j.type === "race" ? 0x3ff7ff : 0x4fff9d, 3.5]);
  marks.push([padCentre(SPRAY), 0xff4fd8, 3]);
  marks.push([ARMORY_SHOP.spot, 0xff5a3a, 2]); marks.push([padCentre(MYGARAGE), 0x3ff7ff, 3]);
  if (waypoint) marks.push([waypoint, 0xb388ff, 3]);
  markers.forEach((m) => { m.visible = false; });
  marks.forEach(([p, color, r], k) => {
    if (indoors && Math.hypot(p.x - player.x, p.z - player.z) < 14) return; // no beam in your face once you're in the shop
    const m = getMarker(k); m.visible = true;
    m.position.set(p.x, 0, p.z);
    const s = r * (1 + Math.sin(t * 4) * 0.06); m.userData.beam.scale.set(s, 1, s); m.userData.ring.scale.set(s, 1, s);
    m.userData.beam.material.color.setHex(color); m.userData.ring.material.color.setHex(color);
  });
  TAPES.forEach((tp, k) => { const m = tapeMeshes[k]; m.visible = !tapes.includes(tp.id); m.rotation.y = t * 2 + k; m.position.y = 1.1 + Math.sin(t * 3 + k) * 0.15; });
  waveTex.offset.set(t * 0.01, t * 0.006);

  // day / night
  const cyc = (dayT / 720) * Math.PI * 2, dusk = Math.max(0, Math.sin(cyc)) * (1 - Math.abs(night - 0.5) * 2);
  skyColor.copy(SKY_DAY).lerp(SKY_NIGHT, night).lerp(SKY_DUSK, dusk * 0.7);
  scene.background = skyColor; scene.fog.color.copy(skyColor);
  sun.intensity = 1.7 * (1 - night) + 0.12; sun.color.setRGB(1, 1 - dusk * 0.35, 1 - dusk * 0.55);
  hemi.intensity = 1.15 * (1 - night) + 0.35;
  buildingMat.emissiveIntensity = night * 1.1;
  headMat.color.setRGB(1, 0.95, 0.76).multiplyScalar(1 + night * 1.6);
  trimMat.color.setScalar(0.85 + night * 0.9);
  lampMat.color.setRGB(1, 0.89, 0.66).multiplyScalar(night > 0.35 ? 1.6 : 0.5);
  for (const sm of signMats) sm.color.setScalar(0.85 + night * 0.5);
  bloom.strength = 0.05 + night * 0.25; bloom.threshold = 1.0 - night * 0.15; bloom.radius = 0.35 + night * 0.1;
  const car = player.car;
  headlight.intensity = car && night > 0.3 ? 60 * night : 0;
  if (car) { headlight.position.set(car.x + Math.cos(car.a) * 2, 1.2, car.z + Math.sin(car.a) * 2); headlight.target.position.set(car.x + Math.cos(car.a) * 20, 0, car.z + Math.sin(car.a) * 20); }

  // chase camera
  const P = playerPos(), a = player.car ? Math.atan2(P.vz, P.vx) : player.a, sp = playerSpeed();
  const heading = player.car && sp > 3 && (player.car.sp > 0) ? a : player.car ? player.car.a : player.a;
  const far = camMode === 1;
  const inP = !player.car && insideOf(player), room = inP && (inP.kind !== "roof" || roomOf(inP, player.x, player.z) >= 0) ? inP : null, FL = player.car ? 0 : player.base || 0; // the floor you're on
  let back = player.car ? (far ? 14 : player.car.K.two ? 6 : 8.5) + Math.min(sp, 45) * 0.12 : far ? 9 : 5.2;
  let up = player.car ? (far ? 7 : 3.6) + Math.min(sp, 45) * 0.03 : far ? 5 : 2.6;
  if (room) { back = 3.1; up = 1.95; }
  if (!player.car) { const clear = rayWalls(P.x, P.z, -Math.cos(heading), -Math.sin(heading), back + 0.4, true, 1.9, FL) - 0.4; if (clear < back) { back = Math.max(0.35, clear); if (!room) up = Math.min(up, 2.6); if (back < 1.4) up = 2.1 + (1.4 - back) * 0.35; } }
  tmp.set(P.x - Math.cos(heading) * back, FL + up + Math.max(0, (player.car ? player.car.y : player.y) || 0) * 0.7, P.z - Math.sin(heading) * back);
  for (const tr of treesNear(tmp.x, tmp.z)) { const dx = tmp.x - tr.x, dz = tmp.z - tr.z, d = Math.hypot(dx, dz), m = tr.r + 0.7; if (d < m && d > 1e-3) { tmp.x = tr.x + dx / d * m; tmp.z = tr.z + dz / d * m; } } // keep the camera out of tree trunks
  const block = solidAt(tmp.x, tmp.z);
  if (block && player.car) tmp.y = Math.max(tmp.y, block.h + 2);
  if (!camReady) { camPos.copy(tmp); camReady = true; } else camPos.lerp(tmp, 1 - Math.exp(-(room ? 11 : 5) * dt));
  if (!player.car) { const cx = camPos.x - P.x, cz = camPos.z - P.z, cd = Math.hypot(cx, cz), ok = cd > 0.01 ? rayWalls(P.x, P.z, cx / cd, cz / cd, cd + 0.3, true, 1.9, FL) - 0.3 : cd; if (ok < cd) { const k = Math.max(0.2, ok) / cd; camPos.x = P.x + cx * k; camPos.z = P.z + cz * k; } if (room) camPos.y = clamp(camPos.y, FL + 0.9, FL + (room.kind === "roof" ? 2.3 : CEIL - 0.35)); }
  camLook.set(P.x + Math.cos(heading) * 3, (player.car ? 1.2 : room ? 1.25 : player.swim ? 0.6 : 1.4) + FL + Math.max(0, (player.car ? player.car.y : player.y) || 0), P.z + Math.sin(heading) * 3);
  if (sun.castShadow) { sun.target.position.set(P.x, 0, P.z); sun.position.copy(sun.target.position).addScaledVector(SUN_DIR, 260); }
  camera.position.copy(camPos);
  if (shake > 0) camera.position.add(tmp.set((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake));
  camera.lookAt(camLook);
  if (window.__camOverride) { const o = window.__camOverride, P2 = playerPos(), c2 = Math.cos(player.a), s2 = Math.sin(player.a); camera.position.set(P2.x + c2 * o[0] - s2 * o[2], o[1], P2.z + s2 * o[0] + c2 * o[2]); camera.lookAt(P2.x + c2 * (o[3] || 0), o[4] ?? 1.2, P2.z + s2 * (o[3] || 0)); }
  camera.fov = lerp(camera.fov, 62 + Math.min(sp, 46) * 0.3, 1 - Math.exp(-3 * dt)); camera.updateProjectionMatrix();
}

// ---------- sound & radio (all generated in the browser) ----------
let audio = null, master = null, musicGain = null, sfxGain = null, engine = null, siren = null, noiseBuf = null, muted = false;
const STATIONS = [{ name: "Radio off" }, { name: "Neon 88 FM", bpm: 112, kind: "arp" }, { name: "Sunset Drive", bpm: 90, kind: "pad" }, { name: "Bay Bass Radio", bpm: 124, kind: "bass" }];
let station = 1;
const music = { next: 0, step: 0 };
function initAudio() {
  if (audio) return;
  try { audio = new AudioContext(); } catch { return; }
  master = audio.createGain(); master.connect(audio.destination);
  musicGain = audio.createGain(); musicGain.gain.value = 0; musicGain.connect(master);
  sfxGain = audio.createGain(); sfxGain.connect(master);
  noiseBuf = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let k = 0; k < d.length; k++) d[k] = Math.random() * 2 - 1;
  const eo = audio.createOscillator(), eg = audio.createGain(), ef = audio.createBiquadFilter();
  // engine: a saw and a detuned square a fifth/octave apart through one filter that opens with revs, plus exhaust rumble
  eo.type = "sawtooth"; ef.type = "lowpass"; ef.frequency.value = 500; ef.Q.value = 1.6; eg.gain.value = 0; eo.connect(ef).connect(eg).connect(sfxGain); eo.start();
  const eo2 = audio.createOscillator(); eo2.type = "square"; eo2.detune.value = -1195; const eo2g = audio.createGain(); eo2g.gain.value = 0.55; eo2.connect(eo2g).connect(ef); eo2.start();
  const rn = audio.createBufferSource(); rn.buffer = noiseBuf; rn.loop = true; const rf = audio.createBiquadFilter(); rf.type = "lowpass"; rf.frequency.value = 180; const rg = audio.createGain(); rg.gain.value = 0;
  rn.connect(rf).connect(rg).connect(sfxGain); rn.start();
  engine = { o: eo, o2: eo2, f: ef, g: eg, rg };
  // siren: a rounder wail through a filter instead of a raw square
  const so = audio.createOscillator(), sg = audio.createGain(), sf = audio.createBiquadFilter(); so.type = "sawtooth"; sf.type = "lowpass"; sf.frequency.value = 2400; sg.gain.value = 0; so.connect(sf).connect(sg).connect(sfxGain); so.start(); siren = { o: so, g: sg };
  setVolumes(); setInterval(scheduleMusic, 25);
}
function setVolumes() { if (master) master.gain.value = muted ? 0 : 0.9; }
function tone(freq, dur, type, vol, slideTo) {
  if (!audio) return;
  window.SFXEngine.tone(audio, sfxGain, freq, dur, type, vol, slideTo); // shared engine voice
}
function horn() { if (audio) window.SFXEngine.fx(audio, sfxGain, "horn"); }
function cash() { if (audio) { window.SFXEngine.fx(audio, sfxGain, "coin", { v: 1.2 }); window.SFXEngine.fx(audio, sfxGain, "chime", { notes: [784, 988, 1319], gap: 0.07, v: 1.1, at: 0.05 }); } }
function crashSound(k) { // metal crunch: low body hit, bent-panel ring, glass tinkles on hard hits
  if (!audio || k < 0.05) return; const E = window.SFXEngine;
  E.tone(audio, sfxGain, 95, 0.22, "sine", 0.35 * k, 45); E.noise(audio, sfxGain, 0.18, 1100, 0.32 * k, "lowpass", 0.8); E.noise(audio, sfxGain, 0.05, 2600, 0.2 * k, "bandpass", 1.2);
  for (const [f, g] of [[620, 0.05], [1030, 0.035], [1710, 0.025]]) E.tone(audio, sfxGain, f * (0.9 + Math.random() * 0.2), 0.35, "sine", g * k, f * 0.97, 0.01);
  if (k > 0.8) for (let i = 0; i < 6; i++) E.tone(audio, sfxGain, 3000 + Math.random() * 4000, 0.08, "sine", 0.03 * k, 0, 0.05 + i * 0.03 + Math.random() * 0.03);
}
function reloadSound(dur) { // mag out, mag in, slide
  if (!audio) return; const E = window.SFXEngine, d = Math.max(0.6, dur || 1);
  E.noise(audio, sfxGain, 0.03, 2400, 0.2, "bandpass", 2.5); E.tone(audio, sfxGain, 380, 0.05, "triangle", 0.06, 260);
  E.noise(audio, sfxGain, 0.05, 1600, 0.28, "bandpass", 2, d * 0.45); E.tone(audio, sfxGain, 240, 0.06, "sine", 0.12, 160, d * 0.45);
  E.noise(audio, sfxGain, 0.025, 4200, 0.2, "bandpass", 3, d * 0.85); E.noise(audio, sfxGain, 0.03, 3000, 0.22, "bandpass", 3, d * 0.92);
}
function updateSounds() {
  if (!audio) return;
  const t = audio.currentTime, car = player.car, sp = car ? Math.abs(car.sp) : 0;
  const rev = car ? 45 + sp * 3.2 : 40, on = car && !car.wrecked, k = Math.min(sp / 46, 1);
  engine.o.frequency.setTargetAtTime(rev, t, 0.08); engine.o2.frequency.setTargetAtTime(rev * 1.5, t, 0.08);
  engine.f.frequency.setTargetAtTime(380 + k * 1500, t, 0.1);
  engine.g.gain.setTargetAtTime(on ? 0.05 + k * 0.05 : 0, t, 0.1); engine.rg.gain.setTargetAtTime(on ? 0.06 + k * 0.08 : 0, t, 0.12);
  let near = 999; const P = playerPos();
  for (const v of vehicles) if (v.driver === "cop" && (v.mode === "chase" || v.mode === "respond")) near = Math.min(near, dist(v, P));
  siren.o.frequency.setTargetAtTime(Math.sin(t * 7) > 0 ? 960 : 720, t, 0.02);
  siren.g.gain.setTargetAtTime(near < 110 ? 0.025 * (1 - near / 110) : 0, t, 0.1);
}
const CHORDS = [[0, 3, 7], [-4, 0, 3], [3, 7, 10], [-2, 2, 5]];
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
    o.connect(g).connect(musicGain); o.start(t); o.stop(t + 0.25); return;
  }
  const s = audio.createBufferSource(), f = audio.createBiquadFilter(), g = audio.createGain(), hat = kind === "hat" || kind === "open";
  s.buffer = noiseBuf; f.type = hat ? "highpass" : "bandpass"; f.frequency.value = hat ? 7000 : 1700;
  const dur = kind === "open" ? 0.18 : hat ? 0.04 : 0.14;
  g.gain.setValueAtTime((hat ? 0.18 : 0.5) * vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f).connect(g).connect(musicGain); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
}
function scheduleMusic() {
  if (!audio || paused || !started) return;
  const st = STATIONS[station], playing = player.car && st.kind;
  musicGain.gain.setTargetAtTime(playing ? 0.16 : 0, audio.currentTime, 0.2);
  if (!playing) return;
  const len = 60 / st.bpm / 4;
  if (music.next < audio.currentTime) music.next = audio.currentTime + 0.05;
  while (music.next < audio.currentTime + 0.12) { playStep(st.kind, music.step, music.next, len); music.next += len; music.step++; }
}
function playStep(kind, s, t, len) {
  const bar = Math.floor(s / 16) % 4, k = s % 16, ch = CHORDS[bar], root = ch[0];
  if (kind === "arp") {
    if (k % 4 === 0) drum("kick", t); if (k === 4 || k === 12) drum("snare", t); if (k % 2 === 1) drum("hat", t, 0.8);
    if (k % 2 === 0) synth(freq(root, 55), t, len * 1.8, 0.35, "square", 600);
    const pat = [ch[0], ch[1], ch[2], ch[0] + 12, ch[2], ch[1]];
    synth(freq(pat[k % 6] + (Math.floor(k / 8) ? 12 : 0)), t, len * 1.6, 0.12, "sawtooth", 2600);
  } else if (kind === "pad") {
    if (k === 0) for (const n of ch) { synth(freq(n), t, len * 16, 0.06, "sawtooth", 1200, 0.4); synth(freq(n) * 1.006, t, len * 16, 0.05, "sawtooth", 1200, 0.4); }
    if (k === 0 || k === 10) drum("kick", t, 0.9); if (k === 4 || k === 12) drum("snare", t, 0.7); if (k % 2 === 0) drum("hat", t, 0.6);
    if (k === 0 || k === 6 || k === 8) synth(freq(root, 55), t, len * 3, 0.3, "triangle", 500);
    if (k === 14 && bar % 2) synth(freq(ch[2] + 12), t, len * 4, 0.08, "triangle", 3000);
  } else {
    if (k % 4 === 0) drum("kick", t); if (k === 4 || k === 12) drum("snare", t, 0.9); if (k % 4 === 2) drum("open", t, 0.7);
    synth(freq(root + (k % 2 ? 12 : 0), 55), t, len * 0.9, 0.3, "sawtooth", 900);
    if (k % 3 === 0) synth(freq(ch[(k / 3) % 3 | 0] + 12), t, len * 0.8, 0.07, "square", 3000);
  }
}

// ---------- HUD (2D canvas over the 3D view) ----------
function rr(x, y, w, h, r) { hx.beginPath(); hx.roundRect(x, y, w, h, r); }
function circle(x, y, r) { hx.beginPath(); hx.arc(x, y, r, 0, Math.PI * 2); }
const MM = 160;
function drawHud() {
  hx.setTransform(hdpr, 0, 0, hdpr, 0, 0);
  hx.clearRect(0, 0, HUD_W, HUD_H);
  if (!started) return;
  if (mapOpen) { drawBigMap(); return; }
  // switching heroes: a quick white flash
  if (switchFx > 0) { hx.fillStyle = `rgba(255,250,240,${Math.min(1, switchFx * 1.4)})`; hx.fillRect(0, 0, HUD_W, HUD_H); }
  { // which hero you are, and who Tab switches to
    const H = HEROES[hero], O = HEROES[1 - hero];
    hx.fillStyle = "rgba(10,12,24,0.6)"; hx.beginPath(); hx.roundRect(14, 14, 150, 40, 10); hx.fill();
    hx.fillStyle = H.color; hx.beginPath(); hx.arc(34, 34, 12, 0, 7); hx.fill();
    hx.fillStyle = "#0a0a14"; hx.font = "900 13px 'Trebuchet MS', sans-serif"; hx.textAlign = "center"; hx.textBaseline = "middle"; hx.fillText(H.name[0], 34, 34.5);
    hx.textAlign = "left"; hx.fillStyle = "#fff"; hx.font = "900 15px 'Trebuchet MS', sans-serif"; hx.fillText(H.name.toUpperCase(), 54, 28);
    hx.fillStyle = "rgba(255,255,255,0.7)"; hx.font = "700 11px 'Trebuchet MS', sans-serif"; hx.fillText(`Tab: switch to ${O.name}`, 54, 43);
  }
  const P = playerPos(), t = performance.now();
  // minimap: a rotating window onto the city map, centred on you
  const mx = HUD_W - MM / 2 - 16, my = MM / 2 + 16, zoom = 1.5;
  hx.save();
  circle(mx, my, MM / 2 + 4); hx.fillStyle = "rgba(10,4,24,0.75)"; hx.fill();
  circle(mx, my, MM / 2); hx.clip();
  hx.fillStyle = "#1677a8"; hx.fillRect(mx - MM, my - MM, MM * 2, MM * 2);
  hx.translate(mx, my);
  const heading = player.car ? player.car.a : player.a;
  hx.rotate(-heading - Math.PI / 2);
  hx.scale(zoom, zoom);
  hx.drawImage(mapCanvas, (LAND.x0 - P.x), (LAND.z0 - P.z), GW, GH);
  for (const col of blocks) for (const b of col) for (const s of b.buildings) {
    if (Math.abs(s.x - P.x) > 140 || Math.abs(s.z - P.z) > 140) continue;
    hx.fillStyle = s.trim || "#6e6880"; hx.fillRect(s.x - P.x, s.z - P.z, s.w, s.d);
  }
  const dot = (p, color, r = 3.2) => {
    let dx = p.x - P.x, dz = p.z - P.z; const d = Math.hypot(dx, dz), maxD = (MM / 2 - 6) / zoom;
    if (d > maxD) { dx *= maxD / d; dz *= maxD / d; }
    hx.fillStyle = color; circle(dx, dz, r / zoom * 1.4); hx.fill();
  };
  if (mission) for (const m of mission.marks) dot(m, mission.race ? "#3ff7ff" : m === mission.car ? "#ff4f4f" : "#ffd84f", 4.5);
  else if (!side && storyIdx < STORY.length) dot(STORY_MARK, "#ff4fd8", 4.5);
  if (side) dot(side.type === "delivery" ? side.dest : side.cps[side.idx], side.type === "delivery" ? "#ffd84f" : "#3ff7ff", 4.5);
  else if (!mission && storyIdx >= STORY.length) for (const j of SIDE_JOBS) dot(j, j.type === "race" ? "#3ff7ff" : "#4fff9d");
  dot(padCentre(SPRAY), "#ff4fd8", 3);
  dot(ARMORY_SHOP.spot, "#ff5a3a", 3.4); dot(padCentre(MYGARAGE), "#3ff7ff", 3.4);
  for (const st of SHOPS) if (st.cd <= 0 && Math.abs(st.cx - P.x) < 130 && Math.abs(st.front - P.z) < 130) dot(st.spot, "#4fff9d", 2.6);
  if (waypoint) dot(waypoint, "#b388ff", 4.5);
  for (const pk of pickups) if (pk.cd <= 0 && pk.type !== "cash" && Math.abs(pk.x - P.x) < 120 && Math.abs(pk.z - P.z) < 120) dot(pk, pk.type === "health" ? "#4fff9d" : "#ffffff", 2.4);
  for (const q of peds) if (q.state === "attack") dot(q, q.kind === "cop" ? "#5aa0ff" : "#ff4f4f", 2.2);
  for (const ev of crimes.events) if (ev.live && dist(ev.pos, P) < 220) dot(ev.pos, Math.floor(t / 300) % 2 ? "#ff9f1a" : "#ffd08a", 3.8);
  for (const v of vehicles) if (v.driver === "cop" && v.mode === "respond") dot(v, Math.floor(t / 200) % 2 ? "#7fb0ff" : "#dfeaff", 2.4);
  for (const v of vehicles) if (v.driver === "cop" && v.mode === "chase") dot(v, Math.floor(t / 200) % 2 ? "#ff2a3d" : "#2a7dff", 2.6);
  hx.restore();
  hx.save(); hx.translate(mx, my); hx.fillStyle = "#fff";
  hx.beginPath(); hx.moveTo(0, -7); hx.lineTo(5, 5); hx.lineTo(0, 2); hx.lineTo(-5, 5); hx.closePath(); hx.fill(); hx.restore();
  hx.strokeStyle = "rgba(255,79,216,0.7)"; hx.lineWidth = 2; circle(mx, my, MM / 2 + 2); hx.stroke();
  // wanted stars
  hx.font = "22px sans-serif"; hx.textAlign = "center"; hx.textBaseline = "middle";
  for (let k = 0; k < 5; k++) {
    const lit = k < Math.ceil(wanted), blink = lit && wantedCool > 0 && Math.floor(t / 250) % 2;
    hx.fillStyle = lit && !blink ? "#ffd84f" : "rgba(255,255,255,0.22)";
    hx.fillText("★", mx - 48 + k * 24, my + MM / 2 + 20);
  }
  hx.save(); hx.translate(0, 46); // under the hero badge
  // money
  hx.textAlign = "left"; hx.font = "900 30px 'Trebuchet MS', sans-serif"; hx.lineWidth = 5; hx.strokeStyle = "rgba(0,0,0,0.6)";
  const cashText = `$${money.toLocaleString()}`;
  hx.strokeText(cashText, 18, 34); hx.save(); hx.shadowColor = "#4fff9d"; hx.shadowBlur = 12; hx.fillStyle = "#6dffb0"; hx.fillText(cashText, 18, 34); hx.restore();
  hx.font = "700 13px 'Trebuchet MS', sans-serif"; hx.fillStyle = "#ff8fe0";
  hx.fillText(`📼 ${tapes.length}/${TAPES.length}   ★ Story ${Math.min(storyIdx, STORY.length)}/${STORY.length}`, 20, 58);
  hx.fillStyle = "rgba(255,255,255,0.15)"; rr(20, 68, 150, 10, 5); hx.fill();
  hx.fillStyle = player.hp > 50 ? "#ff5fa2" : player.hp > 25 ? "#ffb02a" : "#ff3b3b"; rr(20, 68, 150 * Math.max(0, player.hp) / 100, 10, 5); hx.fill();
  hx.fillStyle = "#fff"; hx.font = "800 11px 'Trebuchet MS', sans-serif"; hx.fillText(`♥ ${Math.max(0, Math.ceil(player.hp))}`, 176, 77);
  if (player.armor > 0) {
    hx.fillStyle = "rgba(255,255,255,0.15)"; rr(20, 82, 150, 7, 4); hx.fill();
    hx.fillStyle = "#4fa3ff"; rr(20, 82, 150 * player.armor / 100, 7, 4); hx.fill();
    hx.fillStyle = "#cfe6ff"; hx.fillText(`⛨ ${Math.round(player.armor)}`, 176, 89);
  }
  hx.restore();
  // objective
  const obj = mission ? mission.obj : side ? (side.type === "delivery" ? `${side.name}: deliver the package` : `${side.name}: checkpoint ${side.idx + 1}/${side.cps.length}`) :
    storyIdx < STORY.length ? (STORY[storyIdx].hero !== undefined && STORY[storyIdx].hero !== hero ? `Next job is for ${HEROES[STORY[storyIdx].hero].name}: press Tab to switch` : "Go to the pink marker at Mangrove Motors") : "";
  const timer = mission ? (mission.def === STORY[2] ? mission.t : mission.t > 0 && ((mission.def === STORY[1] && mission.stage === 1) || mission.def === STORY[4]) ? mission.t : 0) : side ? side.t : 0;
  if (obj) {
    hx.font = "700 15px 'Trebuchet MS', sans-serif"; const w = Math.max(260, hx.measureText(obj).width + 40);
    hx.fillStyle = "rgba(10,4,24,0.72)"; rr(HUD_W / 2 - w / 2, 12, w, timer ? 54 : 34, 12); hx.fill();
    hx.textAlign = "center"; hx.fillStyle = "#fff"; hx.fillText(obj, HUD_W / 2, 30);
    if (timer) { hx.font = "900 19px 'Trebuchet MS', sans-serif"; hx.fillStyle = timer < 10 ? "#ff5f5f" : "#ffd84f"; hx.fillText(`${Math.max(0, timer).toFixed(1)}s`, HUD_W / 2, 52); }
    if (mission && mission.warn) { hx.font = "900 16px 'Trebuchet MS', sans-serif"; hx.fillStyle = "#ff5f5f"; hx.fillText("You're losing him!", HUD_W / 2, 84); }
  }
  // vehicle panel
  if (player.car) {
    const v = player.car;
    hx.fillStyle = "rgba(10,4,24,0.72)"; rr(14, HUD_H - 106, 210, 52, 12); hx.fill();
    hx.textAlign = "left"; hx.fillStyle = "#fff"; hx.font = "900 14px 'Trebuchet MS', sans-serif"; hx.fillText(v.K.name.toUpperCase(), 26, HUD_H - 88);
    hx.fillStyle = "rgba(255,255,255,0.15)"; rr(26, HUD_H - 76, 120, 8, 4); hx.fill();
    const hp = v.hp / v.maxHp; hx.fillStyle = hp > 0.5 ? "#4fff9d" : hp > 0.25 ? "#ffd84f" : "#ff5f5f"; rr(26, HUD_H - 76, 120 * hp, 8, 4); hx.fill();
    hx.fillStyle = "#cfe0f5"; hx.font = "800 15px 'Trebuchet MS', sans-serif"; hx.fillText(`${Math.round(Math.abs(v.sp) * 2.237)} mph`, 154, HUD_H - 69);
    if (nearStore === GARAGE_SHOP) { hx.textAlign = "center"; hx.font = "900 16px 'Trebuchet MS', sans-serif"; hx.lineWidth = 4; hx.strokeStyle = "rgba(0,0,0,0.6)"; hx.strokeText("E: store this car", HUD_W / 2, HUD_H / 2 + 100); hx.fillStyle = "#3ff7ff"; hx.fillText("E: store this car", HUD_W / 2, HUD_H / 2 + 100); hx.textAlign = "left"; }
    hx.fillStyle = "#ff8fe0"; hx.font = "700 13px 'Trebuchet MS', sans-serif"; hx.fillText(`📻 ${STATIONS[station].name}`, 236, HUD_H - 64);
  } else {
    const W = WEAPONS[inv.cur];
    hx.fillStyle = "rgba(10,4,24,0.72)"; rr(14, HUD_H - 106, 210, 52, 12); hx.fill();
    hx.textAlign = "left"; hx.fillStyle = "#fff"; hx.font = "900 15px 'Trebuchet MS', sans-serif"; hx.fillText(W.name.toUpperCase(), 26, HUD_H - 86);
    hx.font = "800 13px 'Trebuchet MS', sans-serif"; hx.fillStyle = MAG[inv.cur] && magOf(inv.cur) === 0 ? "#ff5f5f" : "#ffd84f";
    hx.fillText(WEAPONS[inv.cur].melee ? (inv.cur === "fists" ? "punch" : "swing") : player.reload ? "reloading…" : `${magOf(inv.cur)} / ${Math.max(0, inv.ammo[inv.cur] - magOf(inv.cur))}`, 26, HUD_H - 66);
    hx.fillStyle = "rgba(255,255,255,0.55)"; hx.font = "11px 'Trebuchet MS', sans-serif";
    hx.fillText(inv.order.filter((w) => inv.has[w]).map((w) => `${inv.order.indexOf(w) + 1}`).join(" "), 112, HUD_H - 66, 108);
    if (aimTarget) {
      const v3 = new THREE.Vector3(aimTarget.x, 1.2 + highOf(aimTarget), aimTarget.z).project(camera);
      const sx = ((v3.x + 1) / 2) * HUD_W, sy = ((1 - v3.y) / 2) * HUD_H, r = 16;
      hx.strokeStyle = aimTarget.state === "attack" ? "#ff4f4f" : "#ffffff"; hx.lineWidth = 2.5;
      for (const [ax, ay] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { hx.beginPath(); hx.moveTo(sx + ax * r, sy + ay * (r - 7)); hx.lineTo(sx + ax * r, sy + ay * r); hx.lineTo(sx + ax * (r - 7), sy + ay * r); hx.stroke(); }
    }
    let near = null; for (const v of vehicles) if (!v.wrecked && !v.target && dist(v, player) < 4.5) near = v;
    if (!nearUse && !nearStore && !near && street.nearGate) { const s = street.nearGate.open ? "E: close the gate" : "E: open the gate"; hx.textAlign = "center"; hx.font = "900 16px 'Trebuchet MS', sans-serif"; hx.lineWidth = 4; hx.strokeStyle = "rgba(0,0,0,0.6)"; hx.strokeText(s, HUD_W / 2, HUD_H - 118); hx.fillStyle = "#ffd84f"; hx.fillText(s, HUD_W / 2, HUD_H - 118); }
    if (nearUse) { hx.textAlign = "center"; hx.font = "900 16px 'Trebuchet MS', sans-serif"; hx.lineWidth = 4; hx.strokeStyle = "rgba(0,0,0,0.6)"; hx.strokeText(USE_TEXT[nearUse.kind], HUD_W / 2, HUD_H - 118); hx.fillStyle = "#ffd84f"; hx.fillText(USE_TEXT[nearUse.kind], HUD_W / 2, HUD_H - 118); }
    else if (nearStore) {
      let s1 = "", col = "#ffd84f";
      if (nearStore.kind === "armory") s1 = "E: browse the ARMORY";
      else if (nearStore.kind === "mygarage") s1 = "E: open your garage";
      else if (nearStore.cd > 0) s1 = `${nearStore.name} was just robbed. Come back later`;
      else if (WEAPONS[inv.cur].melee) s1 = `Pull out a gun to rob ${nearStore.name}`;
      else if (robbing) { s1 = `Robbing ${nearStore.name}... keep your gun on them`; col = "#4fff9d"; }
      hx.textAlign = "center"; hx.font = "900 16px 'Trebuchet MS', sans-serif"; hx.lineWidth = 4; hx.strokeStyle = "rgba(0,0,0,0.6)";
      hx.strokeText(s1, HUD_W / 2, HUD_H / 2 + 100); hx.fillStyle = col; hx.fillText(s1, HUD_W / 2, HUD_H / 2 + 100);
      if (robbing) { hx.fillStyle = "rgba(0,0,0,0.5)"; rr(HUD_W / 2 - 110, HUD_H / 2 + 112, 220, 12, 6); hx.fill(); hx.fillStyle = "#4fff9d"; rr(HUD_W / 2 - 110, HUD_H / 2 + 112, 220 * Math.min(1, robbing.t / 5), 12, 6); hx.fill(); }
      near = null;
    }
    if (near) { hx.textAlign = "center"; hx.font = "900 16px 'Trebuchet MS', sans-serif"; hx.fillStyle = "#ffd84f"; hx.lineWidth = 4; hx.strokeStyle = "rgba(0,0,0,0.6)";
      const s = `E: ${near.driver ? "steal" : "get in"} ${near.K.name}`; hx.strokeText(s, HUD_W / 2, HUD_H / 2 + 70); hx.fillText(s, HUD_W / 2, HUD_H / 2 + 70); }
  }
  // dialog box
  if (dialog.t > 0) {
    hx.globalAlpha = Math.min(1, dialog.t * 2);
    hx.font = "15px 'Trebuchet MS', sans-serif";
    const L = PORTRAITS[dialog.who], tx = L ? HUD_W / 2 - 200 : HUD_W / 2 - 270;
    const lines = wrapText(dialog.text, L ? 450 : 520);
    const h = Math.max(L ? 86 : 0, 34 + lines.length * 20);
    hx.fillStyle = "rgba(20,4,40,0.85)"; rr(HUD_W / 2 - 290, HUD_H - 96 - h, 580, h, 14); hx.fill();
    hx.strokeStyle = "rgba(255,79,216,0.6)"; hx.lineWidth = 1.5; hx.stroke();
    if (L) drawPortrait(L, HUD_W / 2 - 278, HUD_H - 96 - h + 12, h - 24);
    hx.textAlign = "left"; hx.fillStyle = dialog.who === "Crane" ? "#ffd84f" : "#ff8fe0"; hx.font = "900 15px 'Trebuchet MS', sans-serif"; hx.fillText(dialog.who, tx, HUD_H - 96 - h + 20);
    hx.fillStyle = "#fff"; hx.font = "15px 'Trebuchet MS', sans-serif";
    lines.forEach((ln, k) => hx.fillText(ln, tx, HUD_H - 96 - h + 42 + k * 20));
    hx.globalAlpha = 1;
  }
  // hint
  hx.textAlign = "right"; hx.font = "12px 'Trebuchet MS', sans-serif"; hx.fillStyle = "rgba(255,255,255,0.7)";
  hx.fillText(player.car ? "WASD drive · Space drift · E exit · R radio · C camera · H horn · M map · P pause" : player.swim ? "Swimming: W/S swim · A/D turn · Shift faster · get back to the beach!" : "W/S walk · A/D turn · Space jump · click or J attack · Q / 1-8 weapons · E car / shop · M map · P pause", HUD_W - 14, HUD_H - 12);
  if (hitFlash > 0) {
    const g = hx.createRadialGradient(HUD_W / 2, HUD_H / 2, 200, HUD_W / 2, HUD_H / 2, 520);
    g.addColorStop(0, "rgba(255,0,40,0)"); g.addColorStop(1, `rgba(255,0,40,${Math.min(0.55, hitFlash * 1.4)})`);
    hx.fillStyle = g; hx.fillRect(0, 0, HUD_W, HUD_H);
  }
  if (toast.t > 0) {
    hx.globalAlpha = Math.min(1, toast.t * 2); hx.textAlign = "center"; hx.font = "900 18px 'Trebuchet MS', sans-serif"; hx.lineWidth = 4; hx.strokeStyle = "rgba(0,0,0,0.6)";
    hx.strokeText(toast.text, HUD_W / 2, 110); hx.fillStyle = "#fff"; hx.fillText(toast.text, HUD_W / 2, 110); hx.globalAlpha = 1;
  }
  if (message.t > 0) {
    hx.globalAlpha = Math.min(1, message.t * 2); hx.textAlign = "center";
    hx.font = "italic 900 56px 'Trebuchet MS', sans-serif"; hx.lineWidth = 8; hx.strokeStyle = "rgba(10,0,30,0.8)";
    hx.strokeText(message.text, HUD_W / 2, HUD_H / 2 - 80);
    hx.save(); hx.shadowColor = message.color; hx.shadowBlur = 22; hx.fillStyle = message.color; hx.fillText(message.text, HUD_W / 2, HUD_H / 2 - 80); hx.restore();
    if (message.sub) { hx.font = "900 19px 'Trebuchet MS', sans-serif"; hx.lineWidth = 5; hx.strokeText(message.sub, HUD_W / 2, HUD_H / 2 - 40); hx.fillStyle = "#fff"; hx.fillText(message.sub, HUD_W / 2, HUD_H / 2 - 40); }
    hx.globalAlpha = 1;
  }
}
// Full-screen city map: icons for everything, click to drop a waypoint.
const MAPBOX = { x: 40, y: 40, s: Math.min(520 / GW, 520 / GH) };
MAPBOX.w = GW * MAPBOX.s; MAPBOX.h = GH * MAPBOX.s; MAPBOX.x = 30 + (520 - MAPBOX.w) / 2;
const mapXY = (p) => [MAPBOX.x + (p.x - LAND.x0) * MAPBOX.s, MAPBOX.y + (p.z - LAND.z0) * MAPBOX.s];
function mapClick(e) {
  const r = glCanvas.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * HUD_W, y = ((e.clientY - r.top) / r.height) * HUD_H;
  if (e.button === 2) { waypoint = null; return; }
  if (x < MAPBOX.x || y < MAPBOX.y || x > MAPBOX.x + MAPBOX.w || y > MAPBOX.y + MAPBOX.h) return;
  waypoint = { x: LAND.x0 + (x - MAPBOX.x) / MAPBOX.s, z: LAND.z0 + (y - MAPBOX.y) / MAPBOX.s };
  tone(990, 0.08, "triangle", 0.08);
}
function drawBigMap() {
  hx.fillStyle = "rgba(4,10,30,0.88)"; hx.fillRect(0, 0, HUD_W, HUD_H);
  hx.fillStyle = "#1677a8"; rr(MAPBOX.x - 14, MAPBOX.y - 14, MAPBOX.w + 28, MAPBOX.h + 28, 12); hx.fill();
  hx.drawImage(mapCanvas, MAPBOX.x, MAPBOX.y, MAPBOX.w, MAPBOX.h);
  for (const col of blocks) for (const b of col) for (const s of b.buildings) {
    const [x, y] = mapXY({ x: s.x, z: s.z });
    hx.fillStyle = s.trim || "#8a8398"; hx.fillRect(x, y, s.w * MAPBOX.s, s.d * MAPBOX.s);
  }
  const icon = (p, color, label, r = 7) => {
    const [x, y] = mapXY(p);
    hx.fillStyle = color; circle(x, y, r); hx.fill(); hx.strokeStyle = "#0a0a14"; hx.lineWidth = 2; hx.stroke();
    hx.fillStyle = "#0a0a14"; hx.font = `900 ${r + 3}px 'Trebuchet MS', sans-serif`; hx.textAlign = "center"; hx.textBaseline = "middle"; hx.fillText(label, x, y + 0.5);
  };
  for (const st of SHOPS) icon(st.spot, st.cd > 0 ? "#555" : "#4fff9d", "$", 6);
  icon(ARMORY_SHOP.spot, "#ff5a3a", "⚔"); icon(padCentre(MYGARAGE), "#3ff7ff", "G"); icon(padCentre(SPRAY), "#ff4fd8", "S");
  icon(HOSPITAL, "#ffffff", "+"); icon(STATION, "#4fa3ff", "★"); icon(STORY_MARK, "#ff8fe0", "M");
  for (const rp of RAMPS) icon(rp, "#ffcc33", "↗", 5);
  if (mission) for (const m of mission.marks) icon(m, "#ffd84f", "!");
  if (waypoint) icon(waypoint, "#b388ff", "◆", 8);
  const P = playerPos(), [px, py] = mapXY(P);
  hx.save(); hx.translate(px, py); hx.rotate((player.car ? player.car.a : player.a) + Math.PI / 2);
  hx.fillStyle = "#fff"; hx.beginPath(); hx.moveTo(0, -9); hx.lineTo(7, 7); hx.lineTo(0, 3); hx.lineTo(-7, 7); hx.closePath(); hx.fill(); hx.strokeStyle = "#ff4fd8"; hx.lineWidth = 2; hx.stroke(); hx.restore();
  // legend
  const lx = 600; let ly = 70;
  hx.textAlign = "left"; hx.textBaseline = "middle"; hx.fillStyle = "#fff"; hx.font = "italic 900 26px 'Trebuchet MS', sans-serif"; hx.fillText("PORT SOLACE", lx, 46);
  for (const [c, l, t] of [["#ff8fe0", "M", "Story mission"], ["#4fff9d", "$", "Store to rob"], ["#ff5a3a", "⚔", "Armory"], ["#3ff7ff", "G", "Your garage"], ["#ff4fd8", "S", "Respray Hut"], ["#ffffff", "+", "Hospital"], ["#4fa3ff", "★", "Police"], ["#ffcc33", "↗", "Stunt ramp"], ["#b388ff", "◆", "Waypoint"]]) {
    ly += 30; hx.fillStyle = c; circle(lx + 8, ly, 8); hx.fill(); hx.fillStyle = "#0a0a14"; hx.font = "900 11px 'Trebuchet MS', sans-serif"; hx.textAlign = "center"; hx.fillText(l, lx + 8, ly + 0.5);
    hx.textAlign = "left"; hx.fillStyle = "#fff"; hx.font = "700 14px 'Trebuchet MS', sans-serif"; hx.fillText(t, lx + 24, ly);
  }
  hx.fillStyle = "rgba(255,255,255,0.7)"; hx.font = "13px 'Trebuchet MS', sans-serif";
  hx.fillText("Click: set waypoint", lx, ly + 44); hx.fillText("Right click: clear it", lx, ly + 64); hx.fillText("M or Esc: close map", lx, ly + 84);
}
function drawPortrait(L, x, y, s) {
  hx.save(); rr(x, y, s, s, 12); hx.clip();
  const g = hx.createLinearGradient(0, y, 0, y + s); g.addColorStop(0, "#3a1a5e"); g.addColorStop(1, "#ff6f91");
  hx.fillStyle = g; hx.fillRect(x, y, s, s);
  const cx = x + s / 2;
  hx.fillStyle = L.style === "jacket" ? L.jacket : L.shirt; hx.beginPath(); hx.ellipse(cx, y + s * 1.02, s * 0.42, s * 0.3, 0, 0, Math.PI * 2); hx.fill();
  if (L.style === "jacket") { hx.fillStyle = L.shirt; hx.beginPath(); hx.moveTo(cx - s * 0.11, y + s * 0.74); hx.lineTo(cx + s * 0.11, y + s * 0.74); hx.lineTo(cx, y + s); hx.fill(); }
  if (L.style === "tank") { hx.fillStyle = L.skin; hx.beginPath(); hx.ellipse(cx - s * 0.31, y + s * 0.86, s * 0.09, s * 0.13, 0, 0, 7); hx.ellipse(cx + s * 0.31, y + s * 0.86, s * 0.09, s * 0.13, 0, 0, 7); hx.fill(); }
  hx.fillStyle = L.skin; hx.fillRect(cx - s * 0.07, y + s * 0.58, s * 0.14, s * 0.15);
  hx.beginPath(); hx.ellipse(cx, y + s * 0.45, s * 0.2, s * 0.24, 0, 0, Math.PI * 2); hx.fill();
  hx.fillStyle = L.hairColor;
  if (L.hair !== "bald" && L.hair !== "mohawk") { hx.beginPath(); hx.ellipse(cx, y + s * 0.31, s * 0.215, s * 0.13, 0, Math.PI, 0); hx.fill(); }
  if (L.hair === "long") { hx.fillRect(cx - s * 0.23, y + s * 0.3, s * 0.07, s * 0.36); hx.fillRect(cx + s * 0.16, y + s * 0.3, s * 0.07, s * 0.36); }
  if (L.hair === "pony") { hx.beginPath(); hx.ellipse(cx + s * 0.25, y + s * 0.4, s * 0.06, s * 0.17, -0.4, 0, 7); hx.fill(); }
  if (L.hair === "slick") { hx.beginPath(); hx.ellipse(cx + s * 0.05, y + s * 0.25, s * 0.16, s * 0.06, -0.3, 0, 7); hx.fill(); }
  hx.fillStyle = "#1a1a1a";
  if (L.acc === "shades") { rr(cx - s * 0.17, y + s * 0.4, s * 0.34, s * 0.075, 3); hx.fill(); }
  else { circle(cx - s * 0.07, y + s * 0.43, s * 0.022); hx.fill(); circle(cx + s * 0.07, y + s * 0.43, s * 0.022); hx.fill(); }
  hx.strokeStyle = "rgba(0,0,0,0.5)"; hx.lineWidth = 1.5; hx.beginPath(); hx.arc(cx, y + s * 0.5, s * 0.06, 0.25, Math.PI - 0.25); hx.stroke();
  if (L.acc === "chain") { hx.strokeStyle = "#ffd84f"; hx.lineWidth = 2; hx.beginPath(); hx.arc(cx, y + s * 0.7, s * 0.13, 0.3, Math.PI - 0.3); hx.stroke(); }
  hx.restore();
  hx.strokeStyle = "rgba(255,79,216,0.8)"; hx.lineWidth = 2; rr(x, y, s, s, 12); hx.stroke();
}
function wrapText(text, width) {
  const words = text.split(" "), lines = []; let line = "";
  for (const w of words) { const test = line ? line + " " + w : w; if (hx.measureText(test).width > width && line) { lines.push(line); line = w; } else line = test; }
  if (line) lines.push(line);
  return lines;
}

// ---------- loop ----------
let last = performance.now();
function frame(now) {
  weather104(now,started&&!paused&&!menuOpen);
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (started && !paused && !menuOpen && !mapOpen) update(dt);
  if (!started) { dayT += dt * 0.5; const a = now / 9000; camPos.set(SPAWN.x - 40 + Math.cos(a) * 60, 40, SPAWN.z + Math.sin(a) * 60); }
  sync(dt);
  if (!started) { camera.position.copy(camPos); camera.lookAt(SPAWN.x - 40, 0, SPAWN.z); }
  { // sky, wind, grass and trees follow the camera
    const tt = now / 1000, cyc = (dayT / 720) * Math.PI * 2, night = 0.5 - 0.5 * Math.cos(cyc), dusk = Math.max(0, Math.sin(cyc)) * (1 - Math.abs(night - 0.5) * 2);
    const P = playerPos();
    wind.time.value = tt; wind.cam.value.copy(camera.position); wind.push.value.set(P.x, P.z, player.car ? 2.6 : 0.9);
    sky.update(camera.position, tt, skyColor, night, dusk, sun.color);
    grass.update(camera.position.x, camera.position.z);
    forest.update(camera.position.x, camera.position.z, 330);
    if (started) interiors.update(P, [player, ...peds.filter((p) => p.state !== "dead")], night, Math.min(0.05, (now - lastIn) / 1000), gfx > 1 ? 22 : gfx ? 16 : 11, player.car ? null : insideOf(player), playerSpeed()); lastIn = now;
  }
  if (glowOn&&!renderer.software) composer.render(); else renderer.render(scene, camera);
  drawHud();
}

let lastIn = performance.now();
const interiors = makeInteriors(scene, PLANS, {
  enter(P) { P.crew = []; if (peds.filter((p) => p.home).length > 12) return; for (const o of P.people.slice(0, 5)) {  const p = spawnPed(o.x, o.z, o.kind === "guard", o.kind === "guard" ? "cop" : "civ"); Object.assign(p, { x: o.x, z: o.z, a: o.a, state: "indoor", home: P, speed: 0, base: P.base }); if (o.kind === "guard") p.state = "guard"; P.crew.push(p); } },
  leave(P) { for (const p of P.crew || []) { const k = peds.indexOf(p); if (k >= 0) { scene.remove(p.mesh); peds.splice(k, 1); } } P.crew = []; for (const u of P.uses) if (u.kind === "fridge") u.done = false; },
  door(d) { const v = 0.05 * Math.max(0, 1 - Math.hypot(d.x - player.x, d.z - player.z) / 14); if (audio && v > 0.004) { window.SFXEngine.noise(audio, sfxGain, 0.12, 900, v * 2, "lowpass", 0.8); window.SFXEngine.tone(audio, sfxGain, 180, 0.12, "triangle", v, 120); } },
});
// the city casts and catches shadows
scene.traverse((o) => { if (o.isMesh && !o.userData.noShadow && o.material !== blobMat && !(o.material.transparent && o.material.opacity < 0.9)) { o.receiveShadow = true; if (!o.isInstancedMesh || o.count < 4000) o.castShadow = true; } });
spawnParked();
const starter = makeVehicle("sport", SPAWN.x + 2, SPAWN.z + 12, -Math.PI / 2, null, "#ff3b8d"); starter.parked = true;
const _os = new THREE.Vector3(), hear = (p, r) => Math.max(0, 1 - dist(p, playerPos()) / r);
street = makeStreet(scene, {
  blocks: LAND_LIST, alleys, lamps: lampRig, solidAt, inWater, playerPos, player, vehicles, peds, note,
  addCollider: (c) => { const key = Math.floor(c.x / B) + "," + Math.floor(c.z / B); if (!TREE_GRID.has(key)) TREE_GRID.set(key, []); TREE_GRID.get(key).push(c); },
  sfx: (kind, x, z, sp) => { const k = hear({ x, z }, 60) * Math.min(1.3, 0.4 + sp / 25); if (!audio || k < 0.03) return; const N = (...a) => window.SFXEngine.noise(audio, sfxGain, ...a), T = (...a) => window.SFXEngine.tone(audio, sfxGain, ...a);
    if (kind === "lamp") { N(0.18, 1400, 0.6 * k, "bandpass", 1.2); T(190, 0.5, "triangle", 0.2 * k, 120); N(0.3, 6500, 0.25 * k, "highpass", 0.8, 0.05); }
    else if (kind === "lampDown") { N(0.16, 700, 0.5 * k, "lowpass", 0.8); T(260, 0.6, "triangle", 0.14 * k, 180); }
    else if (kind === "can") { for (const at of [0, 0.09, 0.2]) { N(0.07, 2100, 0.35 * k, "bandpass", 3, at); T(420, 0.12, "triangle", 0.1 * k, 300, at); } }
    else if (kind === "clink") { T(1900 + Math.random() * 900, 0.06, "triangle", 0.05 * k, 1500); N(0.03, 4200, 0.08 * k, "bandpass", 5); }
    else if (kind === "rattle") { for (const at of [0, 0.05, 0.11]) N(0.04, 3800, 0.1 * k, "bandpass", 5, at); }
    else if (kind === "gateBurst") { N(0.3, 2600, 0.6 * k, "bandpass", 1); for (const at of [0.03, 0.12, 0.22, 0.36]) { N(0.08, 4200, 0.25 * k, "bandpass", 4, at); T(520, 0.15, "square", 0.04 * k, 300, at); } }
    else { T(kind === "gate" ? 620 : 540, 0.45, "sawtooth", 0.018 * k, kind === "gate" ? 860 : 420); N(0.05, 1800, 0.25 * k, "bandpass", 3, kind === "gate" ? 0 : 0.35); } },
});
const crimes = makeCrimes({ fenced: street.fenced,
  scene, peds, vehicles, alleys, SHOPS, WEAPONS, inv, player, starter, spawnPed, insideOf, wayTo, collide, solidsNear, treesNear, inWater, sees, hitscan, muzzle, shotSound, note, playerPos, startFlee, projectToPerimeter, perimeterPoint, spawnTraffic,
  wanted: () => wanted, setDriverMesh: (v, who) => setDriverMesh(v, who === "cop" ? copLook() : who === "crook" ? { ...civLook(), crook: true } : null),
  onScreen: (x, z) => { _os.set(x, 1, z).project(camera); return _os.z < 1 && Math.abs(_os.x) < 1.15 && Math.abs(_os.y) < 1.3; },
  scare: (p) => { panic = { x: p.x, z: p.z, t: 1.5 }; },
  reward: (n, text) => { money += n; save(); cash(); say(text.toUpperCase(), `+$${n}`, "#4fff9d", 2.4); },
  thud: (p) => window.SFXEngine.fx(audio, sfxGain, "thud", { v: hear(p, 50) }), cuffs: (p) => { if (audio) for (const at of [0, 0.12]) window.SFXEngine.noise(audio, sfxGain, 0.03, 5200, 0.25 * hear(p, 30), "bandpass", 6, at); },
  door: (v, smash) => { if (!audio) return; const k = hear(v, 45); if (smash) window.SFXEngine.noise(audio, sfxGain, 0.3, 6200, 0.3 * k, "highpass", 0.8); window.SFXEngine.noise(audio, sfxGain, 0.12, 700, 0.5 * k, "lowpass", 0.8, 0.1); },
  glass: (v) => { for (let k = 0; k < 6; k++) puff(v.x, 1.1, v.z, 0xdff4ff, 0.3, 0.4, 1.5); if (audio) window.SFXEngine.noise(audio, sfxGain, 0.35, 6000, 0.4 * hear(v, 60), "highpass", 0.8); },
  alarm: (p) => { const k = hear(p, 70); if (k > 0.02) tone(1180, 0.22, "square", 0.05 * k, 900); },
  carAlarm: (v) => { const n = Math.floor(v.alarmT * 2.4), k = hear(v, 65); if (n !== v.alarmN) { v.alarmN = n; if (k > 0.02) tone(n % 2 ? 760 : 980, 0.2, "square", 0.035 * k); } },
  spray: (p, S, f, dt) => { if (Math.random() < dt * 9) { const [x, z] = S.F.at(S.u + S.w * f, 0.15); puff(x, S.y + Math.random() * S.h, z, pick([0xff5fa2, 0x3df0ff, 0xffd23f]), 0.35, 0.4, 0.1); } if (audio && Math.random() < dt * 5) window.SFXEngine.noise(audio, sfxGain, 0.16, 7000, 0.09 * hear(p, 22), "highpass", 0.7); },
});
for (let k = 0; k < 14; k++) spawnTraffic(player, 30, 170);
for (let k = 0; k < 6; k++) managePeds();
resize();
$("start").addEventListener("click", () => {
  initAudio(); started = true; $("title").hidden = true; snapCamera();
  if (storyIdx < STORY.length) { say("PORT SOLACE", `Playing as ${HEROES[hero].name} · Tab switches to ${HEROES[1 - hero].name}`, "#ff7a59", 4); talk("Pearl", "Rosa! Over here at Mangrove Motors. Follow the pink beam.", 6); }
  else say("PORT SOLACE", "Free roam: jobs and races are around town", "#ff7a59", 3.5);
});
$("resume").addEventListener("click", () => { paused = false; $("pause").hidden = true; });
$("menuClose").addEventListener("click", closeMenu);
$("reset").addEventListener("click", () => { if (confirm("Start the story over? Your cash and gator tokens are kept.")) { storyIdx = 0; save(); location.reload(); } });
requestAnimationFrame(frame);

// Small hooks so the game can be checked automatically.
applyGfx();
window.__state = () => ({ hp: player.hp, weapon: inv.cur, ammo: { ...inv.ammo }, dead: peds.filter((p) => p.state === "dead").length, hostiles: peds.filter((p) => p.state === "attack").length, money, wanted, inCar: !!player.car, x: playerPos().x, z: playerPos().z, sp: playerSpeed(), story: storyIdx,
  mission: mission && mission.def.title, obj: mission && mission.obj, vehicles: vehicles.length, cops: vehicles.filter((v) => v.driver === "cop").length, peds: peds.length });
window.__teleport = (x, z) => { const P = playerPos(); P.x = x; P.z = z; P.vx = 0; P.vz = 0; snapCamera(); };
window.__debug = { street, crimes, alleys, SPR: LAND_LIST, renderer, sees, groundAt, get aimTarget() { return aimTarget; }, get base() { return player.base; }, get openMenu() { return menuOpen; }, PLANS, interiors, insideOf, rayWalls, wayTo, peds, inv, setDay: (v) => { dayT = v; }, get wanted() { return wanted; }, crime, get nearUse() { return nearUse; }, get robbing() { return robbing; }, get vehicles() { return vehicles; }, makeVehicle, spawnPed, clerks, player, camera, scene, sync, get pgun() { return pgun; }, startReload, setGfx: (v) => { gfx = v; applyGfx(); }, setDriverMesh, step: (n, dt = 1 / 30) => { for (let k = 0; k < n; k++) update(dt); }, RAMPS, SHOPS, ARMORY_SHOP, MYGARAGE, LAND, openArmory, openGarage, get robbing() { return robbing; }, setMap: (v) => { mapOpen = v; }, clearMission: () => { cleanupMission(); mission = null; dialog.t = 0; }, marisol, vance, inv, pickups, get peds() { return peds; }, player, spawnGang, setStory: (n) => { storyIdx = n; }, STORY_MARK, GARAGE, DOCKS, corner, starter, get car() { return player.car; }, get mission() { return mission; }, setDay: (t) => { dayT = t; }, wantedSet: (w) => { wanted = w; } };

const weather104=scenic({renderer,scene,sun,resize,game:'bay',composer,aoPass,camera,update:c=>{gfx=Math.min(2,c.q);applyGfx();glowOn=c.lighting;blobMat.visible=!c.shadows}});
