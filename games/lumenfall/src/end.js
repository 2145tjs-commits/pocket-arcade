'use strict';
// The End (main island, obsidian pillars, end crystals, the Ender Dragon, gateways, outer islands with end cities and ships),
// strongholds with their end portals in the Overworld, eyes of ender, ender pearls, elytra and fireworks.

const END_Y = 50;                                                    // the main island's surface height near the centre
const CITY_SPACING = 20, CITY_SEP = 11, CITY_REGION = CITY_SPACING * 16; // end cities: one attempt per 20x20 chunks, at least 11 chunks apart
const SH_Y = 14;                                                     // stronghold floor height

// ---------- terrain ----------
World.prototype.endNoise = function () { return this._eN || (this._eN = new Noise((this.seed ^ 0x51ed) | 0)); };
// the island under column (x, z): { top, bot, t, outer } or null for the void
World.prototype.endIsland = function (x, z) {
  const N = this.endNoise(), d = Math.hypot(x, z);
  if (d < 140) {
    const rad = 86 + N.fbm2(x / 60, z / 60, 2) * 22;
    if (d >= rad) return null;
    const t = 1 - (d / rad) * (d / rad);
    return { top: END_Y + Math.round(t * 4 + N.n2(x / 20, z / 20) * 1.5), bot: END_Y - Math.round(t * 34 * (0.75 + 0.25 * N.n2(x / 30 + 9, z / 30))), t, outer: false };
  }
  if (d < 1000) return null; // the void between the main island and the outer islands
  let v = N.fbm2(x / 120, z / 120, 3) - Math.max(0, (1160 - d) / 160) * 0.5;
  const thr = 0.16; if (v <= thr) return null;
  const t = Math.min(1, (v - thr) / 0.42);
  const top = END_Y + 2 + Math.round(t * 12 + N.n2(x / 14, z / 14) * 1.5);
  return { top, bot: top - Math.round(3 + t * 40), t, outer: true };
};
World.prototype.endBiome = function (x, z) { const I = this.endIsland(x, z); if (!I) return 'void'; if (!I.outer) return 'the_end'; return I.t > 0.5 ? 'highlands' : I.t > 0.22 ? 'midlands' : 'barrens'; };

// ten obsidian pillars around the main island; the two shortest have iron cages around their crystals
World.prototype.endPillars = function () {
  if (this._pillars) return this._pillars;
  const R = regionRng(this.seed, 0, 0, 4242), order = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  for (let i = 9; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const P = [];
  for (let i = 0; i < 10; i++) {
    const a = 2 * Math.PI * i / 10 - Math.PI / 2, k = order[i];
    P.push({ i, x: Math.round(42 * Math.cos(a)), z: Math.round(42 * Math.sin(a)), r: 2 + Math.floor(k / 3), h: 64 + k * 3, caged: k === 1 || k === 2 });
  }
  return (this._pillars = P);
};
World.prototype.endFountain = function () { const I = this.endIsland(0, 0); return { x: 0, z: 0, y: I ? I.top : END_Y + 4 }; };
World.prototype.gatewaySpot = function (n) { const a = 2 * Math.PI * ((n * 7 + 3) % 20) / 20; return [Math.round(96 * Math.cos(a)), 75, Math.round(96 * Math.sin(a))]; };

World.prototype.genEnd = function (ch) {
  const bx = ch.cx * CS, bz = ch.cz * CS, bl = ch.blocks, seed = this.seed;
  const inC = (x, z) => x >= bx && z >= bz && x < bx + CS && z < bz + CS;
  const set = (x, y, z, id) => { if (y > 0 && y < WH && inC(x, z)) bl[idx3(x - bx, y, z - bz)] = id; };
  const get = (x, y, z) => (y < 0 || y >= WH || !inC(x, z)) ? -1 : bl[idx3(x - bx, y, z - bz)];
  for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
    const I = this.endIsland(bx + x, bz + z); if (!I) continue;
    for (let y = Math.max(1, I.bot); y <= Math.min(WH - 2, I.top); y++) bl[idx3(x, y, z)] = B.END_STONE;
  }
  // chorus trees on the outer islands
  for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
    const wx = bx + x, wz = bz + z;
    if (hash3i(wx, 1, wz, seed + 301) > 0.006) continue;
    const I = this.endIsland(wx, wz); if (!I || !I.outer || I.t < 0.22) continue;
    let y = I.top + 1; const R = regionRng(seed, wx, wz, 302), ht = 3 + Math.floor(R() * 5);
    for (let k = 0; k < ht; k++) set(wx, y + k, wz, B.CHORUS_PLANT);
    for (let b = 0; b < 3; b++) { // side branches
      const by = y + 2 + Math.floor(R() * (ht - 2)), d = [[1, 0], [-1, 0], [0, 1], [0, -1]][Math.floor(R() * 4)], len = 1 + Math.floor(R() * 2);
      for (let k = 1; k <= len; k++) set(wx + d[0] * k, by, wz + d[1] * k, B.CHORUS_PLANT);
      set(wx + d[0] * len, by + 1, wz + d[1] * len, B.CHORUS_PLANT); set(wx + d[0] * len, by + 2, wz + d[1] * len, B.CHORUS_FLOWER);
    }
    set(wx, y + ht, wz, B.CHORUS_FLOWER);
  }
  if (bx < 200 && bx > -200 && bz < 200 && bz > -200) {
    // the obsidian pillars
    for (const P of this.endPillars()) {
      if (P.x + P.r + 3 < bx || P.x - P.r - 3 >= bx + CS || P.z + P.r + 3 < bz || P.z - P.r - 3 >= bz + CS) continue;
      for (let dz = -P.r; dz <= P.r; dz++) for (let dx = -P.r; dx <= P.r; dx++) {
        if (dx * dx + dz * dz > P.r * P.r + P.r) continue;
        for (let y = END_Y - 12; y <= P.h; y++) set(P.x + dx, y, P.z + dz, B.OBSIDIAN);
      }
      set(P.x, P.h + 1, P.z, B.BEDROCK);
      if (P.caged) for (let dy = 0; dy <= 4; dy++) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
        const edge = Math.abs(dx) === 2 || Math.abs(dz) === 2 || dy === 4; if (edge) set(P.x + dx, P.h + 1 + dy, P.z + dz, B.IRON_BARS);
      }
    }
    // the exit portal fountain at the centre (inactive until the dragon dies)
    const F = this.endFountain();
    for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
      const d = Math.hypot(dx, dz); if (d > 3.6) continue;
      set(dx, F.y - 1, dz, B.BEDROCK); set(dx, F.y, dz, d > 2.5 ? B.BEDROCK : B.AIR);
      for (let y = F.y + 1; y < F.y + 6; y++) if (get(dx, y, dz) === B.END_STONE) set(dx, y, dz, B.AIR);
    }
    for (let y = F.y; y <= F.y + 4; y++) set(0, y, 0, B.BEDROCK);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) set(dx, F.y + 2, dz, B.TORCH);
  }
  if (Math.abs(bx) > 900 || Math.abs(bz) > 900) this.genEndCities(ch, set, get);
};

// ---------- end cities ----------
LOOT.endcity = { rolls: [2, 6], items: [[I.DIAMOND, 2, 7, 5], [I.IRON_INGOT, 4, 8, 10], [I.GOLD_INGOT, 2, 7, 15], [I.EMERALD, 2, 6, 2], [I.DIAMOND_SWORD, 1, 1, 3], [I.DIAMOND_PICK, 1, 1, 3], [I.IRON_SWORD, 1, 1, 3], [I.IRON_PICK, 1, 1, 3], [I.ENDER_PEARL, 1, 3, 5], [I.CHORUS_FRUIT, 2, 6, 5]] };
LOOT.endship = LOOT.endcity;
World.prototype.endCityLayout = function (rx, rz) {
  const key = 'ec' + rx + ',' + rz; if (this.structCache.has(key)) return this.structCache.get(key);
  const R = regionRng(this.seed, rx, rz, 777);
  const cx = rx * CITY_REGION + Math.floor(R() * (CITY_SPACING - CITY_SEP) * 16) + 8, cz = rz * CITY_REGION + Math.floor(R() * (CITY_SPACING - CITY_SEP) * 16) + 8;
  let C = null;
  const isl = Math.hypot(cx, cz) > 1000 ? this.endIsland(cx, cz) : null;
  if (isl && isl.t > 0.22 && this.endIsland(cx + 6, cz + 6) && this.endIsland(cx - 6, cz - 6)) { // midlands or highlands only
    const base = isl.top + 1, levels = Math.min(4, 2 + Math.floor(R() * 3)), towers = [], bridges = [], shulkers = [], chests = [];
    towers.push({ x: cx, z: cz, y: base, half: 4, levels, main: true });
    const topY = base + levels * 6;
    chests.push([cx - 2, topY - 5, cz - 3, 'endcity'], [cx + 2, topY - 5, cz - 3, 'endcity']);
    let ship = null;
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]].sort(() => R() - 0.5), nb = 1 + Math.floor(R() * 3);
    for (let k = 0; k < nb; k++) {
      const [dx, dz] = dirs[k], y = base + 6 * (1 + Math.floor(R() * (levels - 1))), len = 10 + Math.floor(R() * 8);
      const sx = cx + dx * 5, sz = cz + dz * 5, ex = sx + dx * len, ez = sz + dz * len;
      bridges.push({ sx, sz, ex, ez, y, dx, dz });
      if (!ship && R() < 0.125) { // 1 in 8 bridges leads to a ship, at most one ship per city
        ship = { x: ex + dx * 10, z: ez + dz * 10, y: y + 1, dx, dz };
        chests.push([ship.x - dx * 6 - dz, ship.y + 1, ship.z - dz * 6 + dx, 'endship'], [ship.x - dx * 6 + dz, ship.y + 1, ship.z - dz * 6 - dx, 'endcity']);
        shulkers.push([ship.x - dx * 2 + dz * 2, ship.y + 1, ship.z - dz * 2 + dx * 2], [ship.x + dx * 4, ship.y + 1, ship.z + dz * 4]);
      } else {
        const tl = 1 + Math.floor(R() * 2);
        towers.push({ x: ex + dx * 3, z: ez + dz * 3, y: y - 6 * Math.floor(R() * 2), half: 3, levels: tl });
      }
    }
    for (const T of towers) for (let l = 0; l < T.levels; l++) if (R() < 0.6) shulkers.push([T.x + (R() < 0.5 ? -1 : 1) * (T.half - 2), T.y + l * 6, T.z + (R() < 0.5 ? -1 : 1) * (T.half - 2)]);
    let x0 = cx - 8, x1 = cx + 8, z0 = cz - 8, z1 = cz + 8;
    const grow = (x, z, r) => { x0 = Math.min(x0, x - r); x1 = Math.max(x1, x + r); z0 = Math.min(z0, z - r); z1 = Math.max(z1, z + r); };
    for (const T of towers) grow(T.x, T.z, T.half + 2); for (const b of bridges) { grow(b.sx, b.sz, 3); grow(b.ex, b.ez, 3); } if (ship) grow(ship.x, ship.z, 12);
    C = { id: 'ec' + rx + ',' + rz, cx, cz, base, towers, bridges, ship, shulkers, chests, box: [x0, z0, x1, z1] };
  }
  this.structCache.set(key, C); return C;
};
World.prototype.endCitiesNear = function (x, z) {
  const out = [], rx = Math.floor(x / CITY_REGION), rz = Math.floor(z / CITY_REGION);
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const C = this.endCityLayout(rx + dx, rz + dz); if (C) out.push(C); }
  return out;
};
World.prototype.genEndCities = function (ch, set, get) {
  const bx = ch.cx * CS, bz = ch.cz * CS;
  const chest = (x, y, z, table) => { if (x < bx || z < bz || x >= bx + CS || z >= bz + CS) return; set(x, y, z, B.CHEST); this.lootTags.set(x + ',' + y + ',' + z, table); };
  for (const C of this.endCitiesNear(bx + 8, bz + 8)) {
    if (C.box[2] < bx || C.box[0] >= bx + CS || C.box[3] < bz || C.box[1] >= bz + CS) continue;
    for (const T of C.towers) {
      const h = T.half, top = T.y + T.levels * 6;
      for (let x = T.x - h; x <= T.x + h; x++) for (let z = T.z - h; z <= T.z + h; z++) {
        const wall = Math.abs(x - T.x) === h || Math.abs(z - T.z) === h, corner = Math.abs(x - T.x) === h && Math.abs(z - T.z) === h;
        for (let y = T.y - 1; y <= top; y++) {
          const floor = (y - T.y + 1) % 6 === 0;
          if (corner) set(x, y, z, B.PURPUR_PILLAR);
          else if (wall) { const mid = (Math.abs(x - T.x) <= 1 || Math.abs(z - T.z) <= 1) && ((y - T.y) % 6 === 2 || (y - T.y) % 6 === 3); set(x, y, z, mid ? B.MAGENTA_GLASS : B.PURPUR_BLOCK); }
          else set(x, y, z, floor ? B.PURPUR_BLOCK : B.AIR);
        }
        // roots down to the island
        if (wall && !corner) for (let y = T.y - 2; y > T.y - 8; y--) { if (get(x, y, z) !== B.AIR) break; set(x, y, z, B.END_STONE_BRICKS); }
      }
      // a staircase spiralling up the inside walls, with a hole in each floor above its last step
      const ring = []; for (let i = -h + 1; i < h; i++) ring.push([T.x + i, T.z - h + 1]); for (let i = -h + 2; i < h; i++) ring.push([T.x + h - 1, T.z + i]);
      for (let l = 0; l < T.levels; l++) for (let k = 0; k < 6; k++) { const [sx, sz] = ring[(k + l * 3) % ring.length]; set(sx, T.y + l * 6 + k, sz, B.PURPUR_BLOCK); if (k >= 4) set(sx, T.y + l * 6 + 5, sz, B.AIR); const [nx, nz] = ring[(k + 1 + l * 3) % ring.length]; if (k === 5) set(nx, T.y + l * 6 + 5, nz, B.AIR); }
      // a doorway, a roof with end rods
      set(T.x, T.y, T.z - h, B.AIR); set(T.x, T.y + 1, T.z - h, B.AIR);
      for (let x = T.x - h - 1; x <= T.x + h + 1; x++) for (let z = T.z - h - 1; z <= T.z + h + 1; z++) set(x, top + 1, z, B.PURPUR_BLOCK);
      for (const [ox, oz] of [[-h - 1, -h - 1], [h + 1, -h - 1], [-h - 1, h + 1], [h + 1, h + 1]]) { set(T.x + ox, top + 2, T.z + oz, B.END_ROD); set(T.x + ox, top, T.z + oz, B.END_ROD); }
      set(T.x, T.y + 3, T.z, B.END_ROD);
    }
    for (const b of C.bridges) {
      const n = Math.abs(b.ex - b.sx) + Math.abs(b.ez - b.sz);
      for (let k = 0; k <= n; k++) {
        const x = b.sx + b.dx * k, z = b.sz + b.dz * k;
        for (let w = -1; w <= 1; w++) { const px = x + b.dz * w, pz = z + b.dx * w; set(px, b.y - 1, pz, B.END_STONE_BRICKS); for (let y = b.y; y < b.y + 3; y++) if (k > 1) set(px, y, pz, B.AIR); }
        for (const w of [-2, 2]) { const px = x + b.dz * w, pz = z + b.dx * w; set(px, b.y - 1, pz, B.PURPUR_BLOCK); if (k % 4 === 0) set(px, b.y, pz, B.END_ROD); }
      }
      // open the tower wall where the bridge meets it
      for (let w = -1; w <= 1; w++) for (let y = b.y; y < b.y + 3; y++) set(b.sx - b.dx + b.dz * w, y, b.sz - b.dz + b.dx * w, B.AIR);
    }
    const S = C.ship;
    if (S) {
      const L = 9; // half length
      const at = (a, w) => [S.x + S.dx * a + S.dz * w, S.z + S.dz * a + S.dx * w];
      for (let a = -L; a <= L; a++) {
        const half = Math.max(1, Math.round(3.2 * Math.sqrt(Math.max(0, 1 - Math.pow((a + 1) / (L + 1.5), 2))))), keel = 3 - Math.round(Math.abs(a) / 5);
        for (let w = -half; w <= half; w++) {
          const [x, z] = at(a, w), edge = Math.abs(w) === half;
          set(x, S.y, z, B.PURPUR_BLOCK); // the deck
          for (let d = 1; d <= keel - Math.abs(w) / 2; d++) set(x, S.y - d, z, d === Math.floor(keel - Math.abs(w) / 2) ? B.OBSIDIAN : B.PURPUR_BLOCK);
          if (edge) { set(x, S.y + 1, z, a % 3 === 0 ? B.END_ROD : B.PURPUR_BLOCK); }
        }
      }
      // the cabin at the stern
      for (let a = -L + 1; a <= -L + 5; a++) for (let w = -2; w <= 2; w++) for (let y = S.y + 1; y <= S.y + 4; y++) {
        const [x, z] = at(a, w), wall = Math.abs(w) === 2 || a === -L + 1 || a === -L + 5 || y === S.y + 4;
        set(x, y, z, wall ? ((y === S.y + 2 && Math.abs(w) === 2) ? B.MAGENTA_GLASS : B.PURPUR_BLOCK) : B.AIR);
      }
      { const [x, z] = at(-L + 5, 0); set(x, S.y + 1, z, B.AIR); set(x, S.y + 2, z, B.AIR); }
      // the mast, the dragon head on the bow
      { const [x, z] = at(1, 0); for (let y = S.y + 1; y <= S.y + 9; y++) set(x, y, z, B.PURPUR_PILLAR); for (let w = -3; w <= 3; w++) { const [sx, sz] = at(1, w); set(sx, S.y + 8, sz, B.END_ROD); } }
      { const [x, z] = at(L + 1, 0); set(x, S.y + 1, z, B.DRAGON_HEAD); set(x, S.y, z, B.PURPUR_BLOCK); }
    }
    for (const [x, y, z, t] of C.chests) chest(x, y, z, t);
  }
};

// ---------- strongholds: three in the first ring, 1280 to 2816 blocks from the centre ----------
LOOT.stronghold = { rolls: [2, 5], items: [[I.ENDER_PEARL, 1, 1, 10], [I.DIAMOND, 1, 3, 3], [I.IRON_INGOT, 1, 5, 10], [I.GOLD_INGOT, 1, 3, 5], [I.REDSTONE, 4, 9, 5], [I.BREAD, 1, 3, 15], [I.APPLE, 1, 3, 15], [I.IRON_PICK, 1, 1, 5], [I.IRON_SWORD, 1, 1, 5], [I.GOLDEN_APPLE, 1, 1, 1]] };
LOOT.library = { rolls: [2, 6], items: [[I.PAPER, 2, 7, 20], [B.BOOKSHELF, 1, 3, 10], [I.ENDER_PEARL, 1, 1, 3], [I.EMERALD, 1, 2, 4], [I.APPLE, 1, 3, 6]] };
World.prototype.strongholds = function () {
  if (this._sh) return this._sh;
  const R = regionRng(this.seed, 3, 7, 9090), a0 = R() * Math.PI * 2, list = [];
  for (let k = 0; k < 3; k++) {
    const a = a0 + k * Math.PI * 2 / 3, d = 1280 + R() * 1536;
    list.push(this.strongholdLayout(Math.round(Math.cos(a) * d), Math.round(Math.sin(a) * d), regionRng(this.seed, k, 11, 9091)));
  }
  return (this._sh = list);
};
World.prototype.strongholdLayout = function (x, z, R) {
  const y = SH_Y, segs = [], rooms = [];
  const room = { x, z, kind: 'portal' }; rooms.push(room);
  const grow = (sx, sz, dir, depth) => {
    if (depth > 3 || segs.length > 18) return;
    const len = 10 + Math.floor(R() * 18), dx = [1, -1, 0, 0][dir], dz = [0, 0, 1, -1][dir], ex = sx + dx * len, ez = sz + dz * len;
    segs.push({ ax: sx, az: sz, bx: ex, bz: ez, dir });
    const r = R(), kind = r < 0.18 ? 'library' : r < 0.45 ? 'store' : r < 0.6 ? 'cell' : 'cross';
    rooms.push({ x: ex, z: ez, kind });
    if (kind === 'cross' || kind === 'store') { if (R() < 0.85) grow(ex, ez, dir, depth + 1); if (R() < 0.7) grow(ex, ez, dir < 2 ? 2 + Math.floor(R() * 2) : Math.floor(R() * 2), depth + 1); }
  };
  grow(x + 6, z - 4, 0, 0); grow(x - 6, z - 4, 1, 0); grow(x, z - 9, 3, 0);
  if (!rooms.some((r) => r.kind === 'library')) rooms[rooms.length - 1].kind = 'library';
  let x0 = x - 8, x1 = x + 8, z0 = z - 10, z1 = z + 9;
  for (const s of segs) { x0 = Math.min(x0, s.ax, s.bx); x1 = Math.max(x1, s.ax, s.bx); z0 = Math.min(z0, s.az, s.bz); z1 = Math.max(z1, s.az, s.bz); }
  return { x, z, y, fx: x, fz: z + 2, segs, rooms, box: [x0 - 8, z0 - 8, x1 + 8, z1 + 8] };
};
World.prototype.genStronghold = function (ch) {
  const bx = ch.cx * CS, bz = ch.cz * CS, bl = ch.blocks, seed = this.seed;
  const inC = (x, z) => x >= bx && z >= bz && x < bx + CS && z < bz + CS;
  const set = (x, y, z, id) => { if (y > 0 && y < WH && inC(x, z)) bl[idx3(x - bx, y, z - bz)] = id; };
  const brick = (x, y, z) => { const h = hash3i(x, y, z, seed + 501); set(x, y, z, h < 0.6 ? B.STONE_BRICKS : h < 0.8 ? B.MOSSY_STONE_BRICKS : B.CRACKED_STONE_BRICKS); };
  const chest = (x, y, z, table) => { if (!inC(x, z)) return; set(x, y, z, B.CHEST); this.lootTags.set(x + ',' + y + ',' + z, table); };
  const box = (x0, y0, z0, x1, y1, z1, hollow) => { // brick shell, hollow inside
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) {
      if (!inC(x, z)) continue;
      const shell = x === x0 || x === x1 || z === z0 || z === z1 || y === y0 || y === y1;
      if (shell) { if (!hollow || bl[idx3(x - bx, y, z - bz)] !== B.AIR || y === y0) brick(x, y, z); } else set(x, y, z, B.AIR);
    }
  };
  for (const S of this.strongholds()) {
    if (S.box[2] < bx || S.box[0] >= bx + CS || S.box[3] < bz || S.box[1] >= bz + CS) continue;
    const y = S.y;
    for (const sg of S.segs) {
      const x0 = Math.min(sg.ax, sg.bx), x1 = Math.max(sg.ax, sg.bx), z0 = Math.min(sg.az, sg.bz), z1 = Math.max(sg.az, sg.bz), alongX = sg.dir < 2;
      if (x1 + 3 < bx || x0 - 3 >= bx + CS || z1 + 3 < bz || z0 - 3 >= bz + CS) continue;
      box(x0 - (alongX ? 0 : 2), y - 1, z0 - (alongX ? 2 : 0), x1 + (alongX ? 0 : 2), y + 3, z1 + (alongX ? 2 : 0));
      for (let t = 0; t <= Math.max(x1 - x0, z1 - z0); t += 7) { const cx = alongX ? x0 + t : x0, cz = alongX ? z0 : z0 + t; if (hash3i(cx, y, cz, seed + 502) < 0.5) set(cx + (alongX ? 0 : 1), y + 2, cz + (alongX ? 1 : 0), B.TORCH); }
    }
    for (const r of S.rooms) {
      if (r.kind === 'portal') continue;
      const big = r.kind === 'library', hw = big ? 6 : 3, ht = big ? 7 : 4;
      if (r.x + hw + 1 < bx || r.x - hw - 1 >= bx + CS || r.z + hw + 1 < bz || r.z - hw - 1 >= bz + CS) continue;
      box(r.x - hw, y - 1, r.z - hw, r.x + hw, y + ht, r.z + hw);
      if (r.kind === 'library') {
        for (let x = r.x - hw + 1; x <= r.x + hw - 1; x++) for (let z = r.z - hw + 1; z <= r.z + hw - 1; z++) {
          const wall = Math.abs(x - r.x) === hw - 1 || Math.abs(z - r.z) === hw - 1, gap = Math.abs(x - r.x) <= 1 || Math.abs(z - r.z) <= 1;
          if (wall && !gap) for (let k = 0; k < 4; k++) set(x, y + k, z, B.BOOKSHELF);
          if (!wall && (x - r.x) % 3 === 0 && Math.abs(z - r.z) > 1 && Math.abs(z - r.z) < hw - 2) for (let k = 0; k < 3; k++) set(x, y + k, z, B.BOOKSHELF);
        }
        set(r.x, y + ht - 1, r.z, B.GLOWSTONE);
        chest(r.x - hw + 2, y, r.z, 'library'); chest(r.x + hw - 2, y, r.z, 'library');
      } else if (r.kind === 'store') { chest(r.x + 2, y, r.z + 2, 'stronghold'); set(r.x - 2, y + 2, r.z - 2, B.TORCH); }
      else if (r.kind === 'cell') { for (let x = r.x - 2; x <= r.x + 2; x++) for (let k = 0; k < 3; k++) set(x, y + k, r.z, B.IRON_BARS); set(r.x, y, r.z, B.AIR); set(r.x, y + 1, r.z, B.AIR); }
      else set(r.x, y + 3, r.z, B.TORCH);
    }
    // the portal room
    const x = S.x, z = S.z, fx = S.fx, fz = S.fz;
    if (x + 7 >= bx && x - 7 < bx + CS && z + 9 >= bz && z - 9 < bz + CS) {
      box(x - 6, y - 1, z - 6, x + 6, y + 8, z + 8);
      for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
        const inner = Math.abs(dx) <= 1 && Math.abs(dz) <= 1;
        set(fx + dx, y, fz + dz, B.STONE_BRICKS);
        for (let k = 1; k <= 2; k++) set(fx + dx, y + k, fz + dz, inner ? B.LAVA : B.STONE_BRICKS);
        const ring = (Math.abs(dx) === 2 && Math.abs(dz) <= 1) || (Math.abs(dz) === 2 && Math.abs(dx) <= 1);
        if (ring) set(fx + dx, y + 3, fz + dz, hash3i(fx + dx, y, fz + dz, seed + 503) < 0.1 ? B.END_PORTAL_FRAME_EYE : B.END_PORTAL_FRAME);
      }
      for (let dx = -1; dx <= 1; dx++) { set(fx + dx, y, fz - 4, B.STONE_BRICKS); set(fx + dx, y + 1, fz - 4, B.STONE_BRICKS); set(fx + dx, y, fz - 5, B.STONE_BRICKS); }
      set(fx, y, fz - 7, B.SPAWNER); // the silverfish spawner in front of the stairs
      for (const [ox, oz] of [[-5, -5], [5, -5], [-5, 7], [5, 7]]) set(x + ox, y + 4, z + oz, B.TORCH);
      for (let k = -2; k <= 2; k += 2) for (const ox of [-6, 6]) { set(x + ox, y + 4, z + k, B.IRON_BARS); set(x + ox, y + 5, z + k, B.IRON_BARS); }
      // doorways to the corridors
      for (const [dx, dz] of [[6, -4], [-6, -4], [0, -6]]) for (let k = 0; k < 3; k++) for (let w = -1; w <= 1; w++) set(x + dx + (dz ? w : 0), y + k, z + dz + (dx ? w : 0), B.AIR);
    }
  }
};
{ const pa = Game.placeArrival; Game.placeArrival = function (a) { pa.call(this, a); if (a.gateway) this.arrivedByGateway(); }; }
{ const gs = World.prototype.genStructures; World.prototype.genStructures = function (ch, cols) { gs.call(this, ch, cols); this.genStronghold(ch); }; }
World.prototype.nearestStronghold = function (x, z) { let best = null, bd = 1e18; for (const S of this.strongholds()) { const d = (S.fx - x) ** 2 + (S.fz - z) ** 2; if (d < bd) { bd = d; best = S; } } return best; };

// ---------- entity helpers ----------
// a part with full yaw / pitch / roll rotation (the M4.model parts only turn and tilt)
function rotYXZ(ry, rx, rz) {
  const cy = Math.cos(ry), sy = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx), cz = Math.cos(rz), sz = Math.sin(rz);
  const a = [[cy, sy * sx, sy * cx], [0, cx, -sx], [-sy, cy * sx, cy * cx]];
  return a.map((r) => [r[0] * cz + r[1] * sz, -r[0] * sz + r[1] * cz, r[2]]);
}
const mulR = (A, Bm) => A.map((r) => [0, 1, 2].map((j) => r[0] * Bm[0][j] + r[1] * Bm[1][j] + r[2] * Bm[2][j]));
const xfR = (R, v) => [R[0][0] * v[0] + R[0][1] * v[1] + R[0][2] * v[2], R[1][0] * v[0] + R[1][1] * v[1] + R[1][2] * v[2], R[2][0] * v[0] + R[2][1] * v[1] + R[2][2] * v[2]];
function boxM(cam, c, R, size, pivot) {
  const m = new Float32Array(16), p = pivot || [0, 0, 0];
  m[0] = R[0][0] * size[0]; m[1] = R[1][0] * size[0]; m[2] = R[2][0] * size[0];
  m[4] = R[0][1] * size[1]; m[5] = R[1][1] * size[1]; m[6] = R[2][1] * size[1];
  m[8] = R[0][2] * size[2]; m[9] = R[1][2] * size[2]; m[10] = R[2][2] * size[2];
  m[12] = c[0] - cam[0] - (m[0] * p[0] + m[4] * p[1] + m[8] * p[2]);
  m[13] = c[1] - cam[1] - (m[1] * p[0] + m[5] * p[1] + m[9] * p[2]);
  m[14] = c[2] - cam[2] - (m[2] * p[0] + m[6] * p[1] + m[10] * p[2]); m[15] = 1; return m;
}
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
function findFloor(world, x, y, z, up, down) {
  for (let yy = Math.floor(y) + up; yy >= Math.floor(y) - down; yy--) if (world.isSolid(x, yy - 1, z) && world.getBlock(x, yy - 1, z) !== B.LAVA && !world.isSolid(x, yy, z) && !world.isSolid(x, yy + 1, z) && !world.isSolid(x, yy + 2, z) && world.getBlock(x, yy, z) !== B.WATER) return yy;
  return null;
}
function teleportMob(m, world, range) {
  for (let k = 0; k < 16; k++) {
    const x = Math.floor(m.pos[0] + (Math.random() - 0.5) * range * 2), z = Math.floor(m.pos[2] + (Math.random() - 0.5) * range * 2);
    const y = findFloor(world, x, m.pos[1], z, 16, 16); if (y === null) continue;
    AUDIO.play('enderTp', m.pos); m.pos = [x + 0.5, y, z + 0.5]; m.vel = [0, 0, 0]; AUDIO.play('enderTp', m.pos); return true;
  }
  return false;
}

// ---------- endermen ----------
Object.assign(MOB_TYPES.enderman, {
  render(cam) {
    return this.humanoid(cam, { skin: [0.07, 0.06, 0.08], head: [0.5, 0.5, 0.5], body: [0.5, 0.75, 0.26], limb: [0.12, 1.45, 0.12], face: 6, eye: this.anger > 0 ? [0.95, 0.2, 0.95] : [0.75, 0.3, 0.95], jaw: this.anger > 0 });
  },
});
Mob.prototype.humanoid = function (cam, o) {
  const P = this.pos, yaw = this.bodyYaw, sw = Math.sin(this.walk * 4) * 0.5 * Math.min(1, Math.hypot(this.vel[0], this.vel[2]) / 1.5), out = [];
  const death = this.dead ? Math.min(1, this.deathT * 3) : 0, sink = death * 0.8;
  const part = (off, size, rx, pivot, color, extra) => { const q = rotY(off, yaw); out.push(Object.assign({ m: M4.model(P[0] + q[0] - cam[0], P[1] + q[1] - cam[1] - sink, P[2] + q[2] - cam[2], yaw, rx, size[0], size[1], size[2], pivot[0], pivot[1], pivot[2]), color: o.skin }, extra || {}, color ? { color } : {})); };
  const legH = o.limb[1], bodyY = legH + o.body[1];
  part([0, bodyY + (o.jaw ? 0.15 : 0), 0], o.head, 0, [0, -0.5, 0], null, { face: o.face, color2: o.eye });
  if (o.jaw) part([0, bodyY, 0], [0.5, 0.2, 0.5], 0, [0, -0.5, 0], null);
  part([0, bodyY, 0], o.body, 0, [0, 0.5, 0], null, { tex: [8, 12, 4] });
  const arm = this.anger > 0 ? -0.5 : 0;
  part([-0.31, bodyY - 0.05, 0], o.limb, arm + sw * 0.5, [0, 0.5, 0], null); part([0.31, bodyY - 0.05, 0], o.limb, arm - sw * 0.5, [0, 0.5, 0], null);
  part([-0.1, legH, 0], o.limb, sw, [0, 0.5, 0], null); part([0.1, legH, 0], o.limb, -sw, [0, 0.5, 0], null);
  return out;
};

// ---------- silverfish ----------
Object.assign(MOB_TYPES.silverfish, {
  render(cam) {
    const P = this.pos, yaw = this.bodyYaw, out = [], t = this.walk * 6;
    for (let k = 0; k < 5; k++) {
      const w = [0.3, 0.36, 0.32, 0.24, 0.16][k], z = 0.3 - k * 0.17, sx = Math.sin(t - k) * 0.05 * k;
      const q = rotY([sx, 0, z], yaw); out.push({ m: M4.model(P[0] + q[0] - cam[0], P[1] - cam[1], P[2] + q[2] - cam[2], yaw, 0, w, w * 0.75, 0.18, 0, -0.5, 0), color: [0.56, 0.58, 0.6], tex: [4, 3, 2] });
    }
    return out;
  },
});

// ---------- shulkers: purpur boxes that peek open and fire homing bullets that make you float ----------
Object.assign(MOB_TYPES.shulker, {
  custom(world, dt, player) {
    this.openT = this.openT || 0; this.peekT = (this.peekT || 2) - dt; this.shootCd -= dt;
    const pe = [player.pos[0], player.pos[1] + 1.2, player.pos[2]], c = [this.pos[0], this.pos[1] + 0.5, this.pos[2]];
    const d = Math.hypot(pe[0] - c[0], pe[1] - c[1], pe[2] - c[2]), sees = !player.dead && !player.creative && d < 16 && clearLine(world, add3(c, [0, 0.6, 0]), pe);
    if (sees) this.bodyYaw = Math.atan2(pe[0] - c[0], pe[2] - c[2]);
    const want = sees ? 1 : this.peekT < 0 ? (this.peekT < -1.5 ? (this.peekT = 3 + Math.random() * 5, 0) : 0.4) : 0;
    this.openT += (want - this.openT) * Math.min(1, dt * 4);
    if (sees && this.shootCd <= 0 && this.openT > 0.6 && typeof Game !== 'undefined') {
      this.shootCd = 1 + Math.random() * 4.5;
      const b = new Fireball(add3(c, [0, 0.7, 0]), [0, 4, 0], 'shulker', false); b.homing = player; Game.fireballs = Game.fireballs || []; Game.fireballs.push(b); AUDIO.play('shulkerShoot', this.pos);
    }
    this.light = [1, 0.4];
  },
  onDamage(n, from) {
    if (this.dead || this.hurtT > 0.35) return false;
    if ((this.openT || 0) < 0.3) { AUDIO.play('shulkerClosed', this.pos); this.hurtT = 0.5; return true; } // closed shells shrug off hits
    this.hp -= n; this.hurtT = 0.5; AUDIO.play('shulkerHurt', this.pos);
    if (this.hp <= 0) { this.dead = true; this.deathT = 0; }
    else if (this.hp < this.maxHp / 2 && Math.random() < 0.25) teleportMob(this, Game.world, 8);
    return true;
  },
  render(cam) {
    const P = this.pos, yaw = this.bodyYaw, o = (this.openT || 0) * 0.5, out = [];
    out.push({ m: M4.model(P[0] - cam[0], P[1] - cam[1], P[2] - cam[2], yaw, 0, 1, 0.5, 1, 0, -0.5, 0), color: [0.62, 0.42, 0.62], tex: [16, 8, 16] });
    if (o > 0.05) out.push({ m: M4.model(P[0] - cam[0], P[1] + 0.4 - cam[1], P[2] - cam[2], yaw, 0, 0.55, 0.55, 0.55, 0, -0.5, 0), color: [0.92, 0.86, 0.5], face: 1, color2: [0.1, 0.1, 0.1] });
    out.push({ m: M4.model(P[0] - cam[0], P[1] + 0.5 + o - cam[1], P[2] - cam[2], yaw + o * 0.6, 0, 1, 0.5, 1, 0, -0.5, 0), color: [0.66, 0.46, 0.66], tex: [16, 8, 16] });
    return out;
  },
});

// ---------- end crystals ----------
Object.assign(MOB_TYPES.end_crystal, {
  custom(world, dt) { this.spin = (this.spin || 0) + dt * 2; this.light = [1, 1]; },
  onDamage(n, from) {
    if (this.dead) return false;
    this.dead = true; this.deathT = 5;
    if (typeof Game !== 'undefined') Game.crystalDestroyed(this);
    return true;
  },
  render(cam) {
    const P = this.pos, s = this.spin || 0, bob = Math.sin(s * 1.3) * 0.25, out = [];
    out.push({ m: M4.model(P[0] - cam[0], P[1] - cam[1], P[2] - cam[2], 0, 0, 1.6, 0.5, 1.6, 0, -0.5, 0), color: [0.12, 0.1, 0.14], tex: [8, 2, 8] });
    for (let k = 0; k < 3; k++) {
      const R = rotYXZ(s * (k % 2 ? -1 : 1) + k, 0.6 + k * 0.4, 0.785), sz = 1.1 - k * 0.28;
      out.push({ m: boxM(cam, [P[0], P[1] + 1.45 + bob, P[2]], R, [sz, sz, sz]), color: k === 2 ? [0.95, 0.3, 0.9] : [0.9, 0.85, 0.95], tex: [4, 4, 4], emis: k === 2 ? 1 : 0.3 });
    }
    const D = Game.dragon;
    if (D && !D.dead && D.healer === this) { // the healing beam
      const a = [P[0], P[1] + 1.45 + bob, P[2]], b = [D.pos[0], D.pos[1] + 1.8, D.pos[2]], v = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...v);
      out.push({ m: M4.model((a[0] + b[0]) / 2 - cam[0], (a[1] + b[1]) / 2 - cam[1], (a[2] + b[2]) / 2 - cam[2], Math.atan2(v[0], v[2]), -Math.asin(v[1] / L), 0.14, 0.14, L), color: [0.95, 0.6, 0.95], emis: 1 });
    }
    return out;
  },
});

// ---------- the Ender Dragon ----------
Object.assign(MOB_TYPES.ender_dragon, {
  custom(world, dt, player, players) {
    const D = this, G = Game, F = world.endFountain();
    D.t = (D.t || 0) + dt; D.flap = (D.flap || 0) + dt * (D.phase === 'perch' ? 2.5 : 4.5); D.attackCd = Math.max(0, D.attackCd - dt);
    D.light = [1, 0.3];
    if (D.dying !== undefined) {
      D.dying += dt; D.pos[1] += dt * 1.5; D.bodyYaw += dt * 0.4; G.shake = Math.max(G.shake || 0, 0.3);
      if (Math.random() < dt * 8) AUDIO.play('dragonHurt', D.pos);
      if (D.dying > 6) { D.dead = true; D.deathT = 5; G.dragonKilled(D); }
      return;
    }
    // end crystals heal the dragon while it is near them
    let healer = null, hd = 32;
    for (const c of G.mobs) if (c.type === 'end_crystal' && !c.dead) { const d = Math.hypot(c.pos[0] - D.pos[0], c.pos[1] - D.pos[1], c.pos[2] - D.pos[2]); if (d < hd) { hd = d; healer = c; } }
    D.healer = healer; if (healer) { D.healT = (D.healT || 0) + dt; if (D.healT > 0.5) { D.healT = 0; D.hp = Math.min(D.maxHp, D.hp + 1); } }
    const alive = (q) => q && !q.dead && !q.creative && Math.hypot(q.pos[0], q.pos[2]) < 160;
    const tgtP = alive(player) ? player : null;
    D.phaseT = (D.phaseT ?? 6) - dt;
    let tgt, speed = 15;
    switch (D.phase || 'hold') {
      case 'hold': {
        D.ang = (D.ang || 0) + dt * 0.32 * (D.dirn || 1);
        tgt = [Math.cos(D.ang) * 58, F.y + 22 + Math.sin(D.t * 0.4) * 6, Math.sin(D.ang) * 58];
        if (D.phaseT <= 0) {
          const crystals = G.mobs.filter((c) => c.type === 'end_crystal' && !c.dead).length, r = Math.random();
          if (r < (crystals ? 0.2 : 0.4)) { D.phase = 'land'; D.phaseT = 20; }
          else if (tgtP && r < 0.7) { D.phase = 'strafe'; D.phaseT = 10; D.shot = false; }
          else if (tgtP) { D.phase = 'charge'; D.phaseT = 6; }
          else D.phaseT = 5 + Math.random() * 6;
          if (Math.random() < 0.3) D.dirn = -(D.dirn || 1);
        }
        break;
      }
      case 'strafe': { // fly in and spit a fireball that leaves a cloud of dragon's breath
        if (!tgtP || D.phaseT <= 0) { D.phase = 'hold'; D.phaseT = 6 + Math.random() * 6; break; }
        tgt = [tgtP.pos[0], tgtP.pos[1] + 14, tgtP.pos[2]];
        const head = D.headPos || D.pos, v = [tgtP.pos[0] - head[0], tgtP.pos[1] + 1 - head[1], tgtP.pos[2] - head[2]], d = Math.hypot(...v);
        if (!D.shot && d < 52 && d > 12 && clearLine(world, head, [tgtP.pos[0], tgtP.pos[1] + 1.5, tgtP.pos[2]])) {
          D.shot = true; AUDIO.play('dragonShoot', head); G.fireball(head.slice(), v.map((c) => c / d * 16), 'ender_dragon', true);
          D.phase = 'hold'; D.phaseT = 5 + Math.random() * 8;
        }
        break;
      }
      case 'charge': {
        if (!tgtP || D.phaseT <= 0) { D.phase = 'hold'; D.phaseT = 6 + Math.random() * 6; break; }
        tgt = [tgtP.pos[0], tgtP.pos[1] + 1, tgtP.pos[2]]; speed = 22;
        if (Math.hypot(tgt[0] - D.pos[0], tgt[1] - D.pos[1], tgt[2] - D.pos[2]) < 3) { D.phase = 'hold'; D.phaseT = 7; }
        break;
      }
      case 'land': tgt = [F.x + 0.5, F.y + 5, F.z + 0.5]; speed = 11;
        if (Math.hypot(tgt[0] - D.pos[0], tgt[1] - D.pos[1], tgt[2] - D.pos[2]) < 2.5 || D.phaseT <= 0) { D.phase = 'perch'; D.phaseT = 12 + Math.random() * 6; D.perchHits = 0; D.breathT = 2; AUDIO.play('dragonRoar', D.pos); }
        break;
      case 'perch': {
        tgt = [F.x + 0.5, F.y + 5, F.z + 0.5]; speed = 0;
        D.pos = [F.x + 0.5, F.y + 5, F.z + 0.5]; D.vel = [0, 0, 0];
        if (tgtP) { const ty = Math.atan2(tgtP.pos[0] - D.pos[0], tgtP.pos[2] - D.pos[2]); let dd = ty - D.bodyYaw; dd = Math.atan2(Math.sin(dd), Math.cos(dd)); D.bodyYaw += dd * Math.min(1, dt * 2); }
        D.pitch = 0; D.breathT -= dt;
        if (D.breathT <= 0 && tgtP) { // breath on the ground in front of its head
          D.breathT = 4; AUDIO.play('dragonBreath', D.pos); const h = D.headPos || D.pos;
          G.breathCloud([h[0] + Math.sin(D.bodyYaw) * 3, F.y + 1, h[2] + Math.cos(D.bodyYaw) * 3], 6);
        }
        if (D.phaseT <= 0 || D.perchHits >= 3) { D.phase = 'hold'; D.phaseT = 8; D.vel = [Math.sin(D.bodyYaw) * 4, 8, Math.cos(D.bodyYaw) * 4]; AUDIO.play('dragonRoar', D.pos); }
        break;
      }
    }
    if (D.phase !== 'perch') {
      const v = [tgt[0] - D.pos[0], tgt[1] - D.pos[1], tgt[2] - D.pos[2]], l = Math.hypot(...v) || 1;
      for (let i = 0; i < 3; i++) D.vel[i] += (v[i] / l * speed - D.vel[i]) * Math.min(1, dt * (D.phase === 'charge' ? 2.2 : 1.2));
      for (let i = 0; i < 3; i++) D.pos[i] += D.vel[i] * dt;
      D.pos[1] = Math.max(D.pos[1], F.y - 4);
      const hs = Math.hypot(D.vel[0], D.vel[2]);
      if (hs > 0.5) { const ty = Math.atan2(D.vel[0], D.vel[2]); let dd = ty - D.bodyYaw; dd = Math.atan2(Math.sin(dd), Math.cos(dd)); D.bank = clamp(dd * 1.5, -0.7, 0.7); D.bodyYaw += dd * Math.min(1, dt * 3); }
      D.pitch = clamp(Math.atan2(D.vel[1], hs + 0.01), -0.6, 0.6);
    } else D.bank = 0;
    // anyone touching the body or wings is thrown aside
    for (const q of players) {
      if (q.dead || q.creative) continue;
      const dx = q.pos[0] - D.pos[0], dz = q.pos[2] - D.pos[2], dy = q.pos[1] - D.pos[1], hd2 = Math.hypot(dx, dz);
      if (hd2 < 5.5 && dy > -2.5 && dy < 3.5 && D.attackCd <= 0 && D.phase !== 'perch') {
        D.attackCd = 1; const dmg = D.phase === 'charge' ? 10 : 5;
        q.hurt(dmg, 'was slain by the Ender Dragon', [dx / (hd2 || 1) * 12, 0, dz / (hd2 || 1) * 12]); if (q.vel) q.vel[1] = 9;
        if (D.phase === 'charge') { D.phase = 'hold'; D.phaseT = 7; }
      }
    }
    this.soundT -= dt; if (this.soundT < 0) { this.soundT = 6 + Math.random() * 8; AUDIO.play('dragonGrowl', D.pos); }
    if (Math.sin(D.flap) > 0.95 && !D.flapped) { D.flapped = true; AUDIO.play('dragonFlap', D.pos); } else if (Math.sin(D.flap) < 0.5) D.flapped = false;
  },
  onDamage(n, from) {
    const D = this;
    if (D.dead || D.dying !== undefined || D.hurtT > 0.35) return false;
    D.hurtT = 0.5; D.hp -= D.phase === 'perch' ? n : n * 0.25 + 1; // the head takes full damage; hits elsewhere are softened
    if (D.phase === 'perch') D.perchHits = (D.perchHits || 0) + 1;
    AUDIO.play('dragonHurt', D.pos);
    if (D.hp <= 0) { D.hp = 0; D.dying = 0; D.vel = [0, 0, 0]; AUDIO.play('dragonDeath', D.pos); }
    if (typeof Game !== 'undefined' && Game.endState) Game.endState.hp = Math.max(1, D.hp);
    return true;
  },
  render(cam) {
    const D = this, P = [D.pos[0], D.pos[1] + 1.4, D.pos[2]], out = [];
    if (D.t === undefined) { D.t = performance.now() / 1000; } if (D.flap === undefined) D.flap = D.t * 4.5;
    const R0 = rotYXZ(D.bodyYaw, -(D.pitch || 0), D.bank || 0), dark = [0.11, 0.1, 0.12], wing = [0.2, 0.19, 0.23], bone = [0.3, 0.28, 0.32];
    const hurt = D.hurtT > 0.25 || (D.dying !== undefined && Math.random() < 0.5);
    const push = (c, R, size, pivot, color, extra) => out.push(Object.assign({ m: boxM(cam, c, R, size, pivot), color }, extra || {}));
    push(P, R0, [3.2, 2.6, 7], null, dark, { tex: [16, 12, 32] });
    for (let k = 0; k < 6; k++) push(add3(P, xfR(R0, [0, 1.45, 2.6 - k * 1.1])), R0, [0.3, 0.6, 0.5], null, bone); // spines
    // neck and head
    let c = add3(P, xfR(R0, [0, 0.5, 3.4])), R = R0;
    for (let k = 0; k < 5; k++) {
      const bend = Math.sin(D.t * 1.3 - k * 0.6) * 0.06 + (D.phase === 'perch' ? 0.05 : -0.02);
      R = mulR(R, rotYXZ(Math.sin(D.t * 0.8 - k) * 0.05, bend, 0)); c = add3(c, xfR(R, [0, 0, 0.6]));
      push(c, R, [1.2, 1.2, 1.25], null, dark); push(add3(c, xfR(R, [0, 0.7, 0])), R, [0.22, 0.35, 0.5], null, bone); c = add3(c, xfR(R, [0, 0, 0.6]));
    }
    const hc = add3(c, xfR(R, [0, 0.1, 1.1])); D.headPos = hc;
    const jaw = D.phase === 'perch' && D.breathT < 1.2 ? 0.5 : 0.1 + Math.max(0, Math.sin(D.t * 2)) * 0.15;
    push(hc, R, [2, 1.5, 2.2], null, dark, { face: 6, color2: [0.85, 0.3, 1] });
    push(add3(hc, xfR(R, [0, -0.1, 1.7])), R, [1.4, 0.7, 1.6], null, dark, { tex: [8, 4, 8] });
    const Rj = mulR(R, rotYXZ(0, jaw, 0)); push(add3(hc, xfR(R, [0, -0.6, 0.6])), Rj, [1.3, 0.4, 2.6], [0, 0, -0.5], [0.08, 0.07, 0.09]);
    for (const sx of [-0.55, 0.55]) push(add3(hc, xfR(R, [sx, 0.95, -0.4])), R, [0.25, 0.6, 0.35], null, bone);
    // tail
    c = add3(P, xfR(R0, [0, 0.3, -3.5])); R = R0;
    for (let k = 0; k < 10; k++) {
      R = mulR(R, rotYXZ(Math.sin(D.t * 1.5 - k * 0.5) * 0.08, -0.02, 0)); c = add3(c, xfR(R, [0, 0, -0.65]));
      const s = 1.1 - k * 0.06; push(c, R, [s, s, 1.3], null, dark); push(add3(c, xfR(R, [0, s * 0.5 + 0.15, 0])), R, [0.2, 0.3, 0.4], null, bone); c = add3(c, xfR(R, [0, 0, -0.65]));
    }
    // wings: an inner and an outer section on each side, flapping
    const f = D.phase === 'perch' ? 0.4 + Math.sin(D.flap) * 0.06 : Math.sin(D.flap) * 0.75;
    for (const side of [-1, 1]) {
      const Rw = mulR(R0, rotYXZ(0, 0, -side * f)), sh = add3(P, xfR(R0, [side * 1.5, 1.0, 1.0]));
      push(add3(sh, xfR(Rw, [side * 3, 0, 0])), Rw, [6, 0.25, 1.0], null, bone);
      push(add3(sh, xfR(Rw, [side * 3, -0.05, -2.3])), Rw, [6, 0.12, 4.4], null, wing, { tex: [12, 2, 8] });
      const tip = add3(sh, xfR(Rw, [side * 6, 0, 0])), Rw2 = mulR(Rw, rotYXZ(0, 0, -side * f * 0.8));
      push(add3(tip, xfR(Rw2, [side * 3.5, 0, 0])), Rw2, [7, 0.2, 0.8], null, bone);
      push(add3(tip, xfR(Rw2, [side * 3.3, -0.05, -2])), Rw2, [6.6, 0.1, 3.8], null, wing, { tex: [12, 2, 8] });
    }
    // legs
    for (const [sx, sz] of [[-1.2, 2], [1.2, 2], [-1.3, -2.2], [1.3, -2.2]]) push(add3(P, xfR(R0, [sx, -1.6, sz])), mulR(R0, rotYXZ(0, D.phase === 'perch' ? 0 : 0.9, 0)), [0.6, 1.8, 0.6], [0, -0.5 + 0.9, 0], dark);
    if (hurt) for (const o of out) o.color = [Math.min(1, o.color[0] + 0.5), o.color[1] * 0.5, o.color[2] * 0.5];
    return out;
  },
});

// ---------- throwables, fireworks, breath clouds ----------
class Thrown {
  constructor(kind, pos, vel) { this.kind = kind; this.pos = pos.slice(); this.vel = vel.slice(); this.age = 0; }
  parts(cam) {
    const P = this.pos, a = this.age * 8, s = 0.25;
    const col = this.kind === 'eye' ? [0.45, 0.8, 0.5] : this.kind === 'pearl' ? [0.15, 0.55, 0.45] : [0.85, 0.2, 0.2];
    return [{ m: M4.model(P[0] - cam[0], P[1] - cam[1], P[2] - cam[2], a, a * 0.6, s, s, s), color: col, tex: [4, 4, 4], emis: this.kind === 'eye' ? 0.5 : 0 }];
  }
}
const FW_COLORS = [[1, 0.25, 0.2], [0.3, 0.6, 1], [0.3, 1, 0.4], [1, 0.85, 0.2], [1, 0.4, 0.9], [0.4, 1, 1], [1, 1, 1], [1, 0.55, 0.15]];

Object.assign(Game, {
  // called every frame in play, on the host or offline
  updateExtra(dt) {
    const w = this.world, p = this.player;
    this.thrown = this.thrown || []; this.sparks = this.sparks || []; this.clouds = this.clouds || []; this.rockets = this.rockets || [];
    for (const t of this.thrown) {
      t.age += dt;
      if (t.kind === 'eye') { // an eye of ender drifts toward the stronghold, hovers, then drops or shatters
        const k = Math.min(1, dt * 2.2);
        for (let i = 0; i < 3; i++) t.pos[i] += (t.target[i] - t.pos[i]) * k * 0.5;
        if (t.age > 2.2) {
          t.gone = true;
          if (Math.random() < 0.8) { this.spawnDrop(I.EYE_OF_ENDER, 1, undefined, t.pos.slice()); AUDIO.play('eyeDrop', t.pos); }
          else { AUDIO.play('glass', t.pos); for (let s = 0; s < 14; s++) this.sparks.push({ pos: t.pos.slice(), vel: [(Math.random() - 0.5) * 4, Math.random() * 3, (Math.random() - 0.5) * 4], t: 0, life: 0.8, col: [0.5, 0.9, 0.6], g: 6 }); }
        }
        continue;
      }
      // ender pearls fly like snowballs and teleport you where they land
      t.vel[1] -= (t.grav || 12) * dt;
      const step = t.vel.map((v) => v * dt), len = Math.hypot(...step), dir = step.map((v) => v / (len || 1));
      let hit = null;
      if (t.kind === 'potion' && t.age > 0.15 && !p.dead && Math.hypot(p.pos[0] - t.pos[0], p.pos[1] + 0.9 - t.pos[1], p.pos[2] - t.pos[2]) < 1.1) hit = t.pos.slice();
      for (let d = 0; d <= len; d += 0.2) { const q = [t.pos[0] + dir[0] * d, t.pos[1] + dir[1] * d, t.pos[2] + dir[2] * d]; if (w.isSolid(Math.floor(q[0]), Math.floor(q[1]), Math.floor(q[2])) || w.getBlock(Math.floor(q[0]), Math.floor(q[1]), Math.floor(q[2])) === B.WATER) { hit = [q[0] - dir[0] * 0.3, q[1] - dir[1] * 0.3, q[2] - dir[2] * 0.3]; break; } }
      if (!hit && t.kind !== 'potion') for (const m of this.mobs) { if (m.dead) continue; const tt = m.rayHit(t.pos, dir, len); if (tt >= 0) { hit = [t.pos[0] + dir[0] * tt, t.pos[1] + dir[1] * tt, t.pos[2] + dir[2] * tt]; m.damage(0.01, t.pos); break; } }
      if (hit || t.pos[1] < -20 || t.age > 20) {
        t.gone = true;
        if (t.kind === 'potion') { // a witch's splash potion
          const at = hit || t.pos, col = t.effect === 'harm' ? [0.6, 0.1, 0.2] : t.effect === 'poison' ? [0.3, 0.6, 0.2] : [0.4, 0.5, 0.7];
          AUDIO.play('glass', at); for (let q = 0; q < 16; q++) this.sparks.push({ pos: at.slice(), vel: [(Math.random() - 0.5) * 5, Math.random() * 3, (Math.random() - 0.5) * 5], t: 0, life: 0.8, col, g: 6 });
          for (const q of [p, ...[...this.remotes.values()].filter((r) => r.pos && !r.dead)]) { if (q.dead || Math.hypot(q.pos[0] - at[0], q.pos[1] + 0.8 - at[1], q.pos[2] - at[2]) > 4) continue; if (t.effect === 'harm') { q.invuln = 0; q.hurt(6, 'was killed by magic', null); } else if (q === p) { if (t.effect === 'poison') p.poisonT = 5; else p.slowT = 10; } }
          continue;
        }
        if (t.kind === 'xp') { AUDIO.play('glass', t.pos); this.giveXp(3 + Math.floor(Math.random() * 9), hit || t.pos); for (let q = 0; q < 12; q++) this.sparks.push({ pos: t.pos.slice(), vel: [(Math.random() - 0.5) * 3, Math.random() * 3, (Math.random() - 0.5) * 3], t: 0, life: 0.7, col: [0.4, 0.6, 1], g: 6 }); continue; }
        if (hit && !p.dead) {
          const y = findFloor(w, Math.floor(hit[0]), hit[1] + 1, Math.floor(hit[2]), 2, 3);
          p.pos = [hit[0], y !== null ? y : hit[1], hit[2]]; p.vel = [0, 0, 0]; p.fallStart = null; p.invuln = 0; p.hurt(5, 'fell from a high place', null);
          AUDIO.play('enderTp', p.pos); this.shake = 0.2;
          if (Math.random() < 0.05) this.mobs.push(new Mob('silverfish', p.pos.slice())); // an endermite in Minecraft
        }
        continue;
      }
      for (let i = 0; i < 3; i++) t.pos[i] += step[i];
    }
    this.thrown = this.thrown.filter((t) => !t.gone);
    // fireworks rise, then burst into stars
    for (const r of this.rockets) {
      r.age += dt; r.vel[1] += 10 * dt; for (let i = 0; i < 3; i++) r.pos[i] += r.vel[i] * dt;
      if (Math.random() < 0.8) this.sparks.push({ pos: r.pos.slice(), vel: [(Math.random() - 0.5), -2, (Math.random() - 0.5)], t: 0, life: 0.5, col: [1, 0.8, 0.5], g: 0, s: 0.08 });
      if (r.age > r.life) {
        r.gone = true; AUDIO.play(Math.random() < 0.5 ? 'fireworkBlast' : 'fireworkLarge', r.pos);
        const c1 = FW_COLORS[Math.floor(Math.random() * FW_COLORS.length)], c2 = FW_COLORS[Math.floor(Math.random() * FW_COLORS.length)], big = Math.random() < 0.35;
        for (let s = 0; s < (big ? 110 : 70); s++) {
          const u = Math.random() * 2 - 1, a = Math.random() * 6.283, rr = Math.sqrt(1 - u * u), sp = (big ? 9 : 6) * (0.8 + Math.random() * 0.25);
          this.sparks.push({ pos: r.pos.slice(), vel: [Math.cos(a) * rr * sp, u * sp, Math.sin(a) * rr * sp], t: 0, life: 1.4 + Math.random() * 0.6, col: s % 3 ? c1 : c2, g: 2, drag: 2.2, twinkle: Math.random() < 0.4 });
        }
        setTimeout(() => AUDIO.play('fireworkTwinkle', r.pos), 700);
      }
    }
    this.rockets = this.rockets.filter((r) => !r.gone);
    for (const s of this.sparks) { s.t += dt; s.vel[1] -= (s.g || 0) * dt; if (s.drag) { const k = Math.exp(-s.drag * dt); s.vel = s.vel.map((v) => v * k); } for (let i = 0; i < 3; i++) s.pos[i] += s.vel[i] * dt; }
    this.sparks = this.sparks.filter((s) => s.t < s.life);
    if (this.sparks.length > 900) this.sparks.splice(0, this.sparks.length - 900);
    // lingering clouds of dragon's breath
    for (const c of this.clouds) {
      c.t += dt; if (c.t > c.life) { c.gone = true; continue; }
      const people = [p, ...[...this.remotes.values()].filter((r) => r.pos && !r.dead)];
      for (const q of people) { if (q.dead || q.creative) continue; if (Math.hypot(q.pos[0] - c.pos[0], q.pos[2] - c.pos[2]) < c.r && Math.abs(q.pos[1] - c.pos[1]) < 2.5) q.hurt(3, "was killed by dragon's breath", null); }
    }
    this.clouds = this.clouds.filter((c) => !c.gone);
    if (this.dim === 'end') this.endTick(dt);
    // boss bars
    const boss = this.mobs.find((m) => m.T.boss && !m.dead && Math.hypot(m.pos[0] - p.pos[0], m.pos[2] - p.pos[2]) < (m.type === 'ender_dragon' ? 220 : 80)), bar = UI.$('bossBar');
    if (bar) { bar.hidden = !boss; if (boss) { bar.querySelector('.bossName').textContent = boss.type === 'wither' ? 'Wither' : 'Ender Dragon'; UI.$('bossFill').style.width = (Math.max(0, boss.hp) / boss.maxHp * 100).toFixed(1) + '%'; UI.$('bossFill').classList.toggle('wither', boss.type === 'wither'); } }
  },
  breathCloud(pos, life) { this.clouds = this.clouds || []; this.clouds.push({ pos: pos.slice(), r: 3, t: 0, life: life || 6 }); AUDIO.play('dragonBreath', pos); },
  extraEnts(cam) {
    const ents = [];
    for (const t of this.thrown || []) ents.push({ parts: t.parts(cam), light: [1, 1], hurt: 0 });
    for (const r of this.rockets || []) ents.push({ parts: [{ m: M4.model(r.pos[0] - cam[0], r.pos[1] - cam[1], r.pos[2] - cam[2], r.age * 3, 0, 0.16, 0.5, 0.16), color: [0.8, 0.2, 0.2] }], light: [1, 1], hurt: 0 });
    // sparks as tiny glowing cubes, batched in groups so each group is one entity
    const sp = this.sparks || [];
    for (let i = 0; i < sp.length; i += 64) {
      const parts = [];
      for (let j = i; j < Math.min(sp.length, i + 64); j++) {
        const s = sp[j], f = 1 - s.t / s.life; if (s.twinkle && Math.random() < 0.3) continue;
        const sz = (s.s || 0.32) * (0.4 + f * 0.6);
        parts.push({ m: M4.model(s.pos[0] - cam[0], s.pos[1] - cam[1], s.pos[2] - cam[2], 0, 0, sz, sz, sz), color: s.col.map((c) => Math.min(1, c * (0.5 + f * 0.5))), emis: 1 });
      }
      ents.push({ parts, light: [1, 1], hurt: 0 });
    }
    for (const c of this.clouds || []) {
      const parts = [], f = 1 - c.t / c.life;
      for (let k = 0; k < 16; k++) { const a = k * 2.4 + c.t * 0.8, r = (k % 4) / 3 * c.r, s = 0.5 + 0.4 * f; parts.push({ m: M4.model(c.pos[0] + Math.cos(a) * r - cam[0], c.pos[1] + 0.2 + (k % 3) * 0.35 + Math.sin(c.t * 2 + k) * 0.1 - cam[1], c.pos[2] + Math.sin(a) * r - cam[2], a, 0, s, s * 0.6, s), color: [0.75, 0.25, 0.85], emis: 0.6 }); }
      ents.push({ parts, light: [1, 1], hurt: 0 });
    }
    return ents;
  },

  // right-click actions for the new items; returns true when the click was used
  useSpecial(item, t) {
    const p = this.player, w = this.world, edge = this.mouse.rightEdge;
    const take = () => { if (p.creative) return; p.held.count--; if (!p.held.count) p.inv.slots[p.selected] = null; UI.renderHotbar(); };
    if (item.id === I.ELYTRA) {
      if (edge) { const cur = p.inv.slots[36]; p.inv.slots[36] = p.held; p.inv.slots[p.selected] = cur || null; AUDIO.play('elytraEquip'); UI.renderHotbar(); UI.toast('Elytra equipped. Jump, then press Space again while falling to glide.'); }
      return true;
    }
    if (item.id === I.EYE_OF_ENDER) {
      if (!edge) return true;
      if (t && t.id === B.END_PORTAL_FRAME) { this.setBlockNet(t.x, t.y, t.z, B.END_PORTAL_FRAME_EYE); AUDIO.play('eyePlace', [t.x, t.y, t.z]); take(); this.checkEndPortal(t.x, t.y, t.z); this.swing = 1; return true; }
      if (t && t.id === B.END_PORTAL_FRAME_EYE) return true;
      if (this.dim !== 'overworld') { UI.toast('The eye just spins in place here.'); return true; }
      const S = w.nearestStronghold(p.pos[0], p.pos[2]), e = p.eyePos, dx = S.fx + 0.5 - e[0], dz = S.fz + 0.5 - e[2], d = Math.hypot(dx, dz);
      const go = Math.min(d, 12), target = d < 12 ? [S.fx + 0.5, S.y + 4, S.fz + 0.5] : [e[0] + dx / d * go, e[1] + 6, e[2] + dz / d * go];
      this.thrown = this.thrown || []; const th = new Thrown('eye', e, [0, 0, 0]); th.target = target; this.thrown.push(th);
      AUDIO.play('eyeThrow', e); take(); this.swing = 1; this.placeCd = 0.4; return true;
    }
    if (item.id === I.ENDER_PEARL) {
      if (!edge) return true;
      const e = p.eyePos, f = p.forward; this.thrown = this.thrown || []; this.thrown.push(new Thrown('pearl', [e[0] + f[0] * 0.5, e[1] + f[1] * 0.5, e[2] + f[2] * 0.5], f.map((v) => v * 30)));
      AUDIO.play('pearlThrow', e); take(); this.swing = 1; this.placeCd = 0.6; return true;
    }
    if (item.id === I.FIREWORK_ROCKET) {
      if (!edge) return true;
      if (p.gliding) { p.boostT = 1.1 + Math.random() * 0.45; AUDIO.play('fireworkLaunch', p.pos); take(); this.rocketTrail = p.boostT; return true; }
      if (!t) return true;
      this.rockets = this.rockets || []; this.rockets.push({ pos: [t.x + t.face[0] + 0.5, t.y + t.face[1] + 0.2, t.z + t.face[2] + 0.5], vel: [(Math.random() - 0.5) * 0.6, 14, (Math.random() - 0.5) * 0.6], age: 0, life: 1.1 + Math.random() * 0.5 });
      AUDIO.play('fireworkLaunch', [t.x, t.y, t.z]); take(); this.swing = 1; return true;
    }
    return false;
  },
  chorusTeleport() {
    const p = this.player, w = this.world;
    for (let k = 0; k < 16; k++) {
      const x = Math.floor(p.pos[0] + (Math.random() - 0.5) * 16), z = Math.floor(p.pos[2] + (Math.random() - 0.5) * 16), y = findFloor(w, x, p.pos[1], z, 8, 8);
      if (y !== null) { AUDIO.play('enderTp', p.pos); p.pos = [x + 0.5, y, z + 0.5]; p.vel = [0, 0, 0]; p.fallStart = null; AUDIO.play('enderTp', p.pos); return; }
    }
  },
  // the twelve frames around a 3x3 hole: when every one holds an eye, the portal opens
  checkEndPortal(x, y, z) {
    const w = this.world;
    for (let cz = z - 2; cz <= z + 2; cz++) for (let cx = x - 2; cx <= x + 2; cx++) {
      const ring = []; for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) if ((Math.abs(dx) === 2 && Math.abs(dz) <= 1) || (Math.abs(dz) === 2 && Math.abs(dx) <= 1)) ring.push([cx + dx, cz + dz]);
      if (!ring.some(([rx, rz]) => rx === x && rz === z)) continue;
      if (!ring.every(([rx, rz]) => w.getBlock(rx, y, rz) === B.END_PORTAL_FRAME_EYE)) continue;
      const L = []; for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) L.push([cx + dx, y, cz + dz, B.END_PORTAL]);
      this.setBlocksNet(L); AUDIO.play('endPortalOpen', [cx, y, cz]); UI.toast('The End portal opens...', 3000); return true;
    }
    return false;
  },

  // ---------- the End ----------
  buildEndPlatform() { // the obsidian platform you arrive on, like Minecraft's at x=100
    const L = [];
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) { L.push([100 + dx, 48, dz, B.OBSIDIAN]); for (let y = 49; y <= 51; y++) L.push([100 + dx, y, dz, B.AIR]); }
    this.setBlocksNet(L); this.player.pos = [100.5, 49, 0.5]; this.player.yaw = Math.PI / 2; this.player.fallStart = null; this.portalCool = true;
  },
  // the far side of a gateway gets its own gateway back
  arrivedByGateway() {
    if (this.makeIsland) { // no island out there: make a small one, as Minecraft does
      this.makeIsland = false; const p0 = this.player, cx = Math.floor(p0.pos[0]), cz = Math.floor(p0.pos[2]), L = [];
      for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) { const d = Math.hypot(dx, dz); if (d > 4.3) continue; for (let k = 0; k < 4 - d * 0.7; k++) L.push([cx + dx, END_Y + 3 - k, cz + dz, B.END_STONE]); }
      this.setBlocksNet(L); p0.pos = [cx + 0.5, END_Y + 4, cz + 0.5]; p0.vel = [0, 0, 0];
    }
    const p = this.player, w = this.world, x = Math.floor(p.pos[0]) + 3, z = Math.floor(p.pos[2]), y = Math.floor(p.pos[1]) + 3;
    const L = [[x, y, z, B.END_GATEWAY], [x, y - 1, z, B.BEDROCK], [x, y + 1, z, B.BEDROCK]];
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) L.push([x + dx, y - 2, z + dz, B.BEDROCK], [x + dx, y + 2, z + dz, B.BEDROCK]);
    if (w.getBlock(x, y, z) !== B.END_GATEWAY) this.setBlocksNet(L);
  },
  setupEnd() {
    const w = this.world; this.endState = this.endState || { dead: false, hp: 200, crystals: null, gates: 0, egg: false };
    const S = this.endState;
    if (S.dead || this.mobs.some((m) => m.type === 'ender_dragon')) return;
    const D = new Mob('ender_dragon', [40, w.endFountain().y + 24, 0]); D.hp = S.hp || 200; D.phase = 'hold'; D.phaseT = 8; D.persist = true; this.mobs.push(D); this.dragon = D;
    w.endPillars().forEach((P, i) => { if (S.crystals && !S.crystals[i]) return; const c = new Mob('end_crystal', [P.x + 0.5, P.h + 2, P.z + 0.5]); c.pillar = i; c.persist = true; this.mobs.push(c); });
    if (!S.crystals) S.crystals = w.endPillars().map(() => true);
    UI.toast('The Ender Dragon is coming...', 3000); AUDIO.play('dragonGrowl', D.pos);
  },
  crystalDestroyed(c) {
    this.explode([c.pos[0], c.pos[1] + 1, c.pos[2]], 6, c);
    if (this.endState && this.endState.crystals && c.pillar !== undefined) this.endState.crystals[c.pillar] = false;
    const D = this.dragon; if (D && D.healer === c && !D.dead) { D.hurtT = 0; D.hp -= 10; AUDIO.play('dragonHurt', D.pos); }
  },
  dragonKilled(D) {
    const w = this.world, S = this.endState, F = w.endFountain(), first = !S.egg;
    S.dead = true; S.hp = 200; this.dragon = null;
    const L = []; for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) if (Math.hypot(dx, dz) <= 2.5 && (dx || dz)) L.push([dx, F.y, dz, B.END_PORTAL]);
    if (first) { L.push([0, F.y + 5, 0, B.DRAGON_EGG]); S.egg = true; }
    const g = w.gatewaySpot(S.gates || 0); S.gates = (S.gates || 0) + 1; // a gateway to the outer islands
    L.push([g[0], g[1], g[2], B.END_GATEWAY], [g[0], g[1] - 1, g[2], B.BEDROCK], [g[0], g[1] + 1, g[2], B.BEDROCK]);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { L.push([g[0] + dx, g[1] - 2, g[2] + dz, B.BEDROCK], [g[0] + dx, g[1] + 2, g[2] + dz, B.BEDROCK]); }
    this.setBlocksNet(L);
    UI.toast('The Ender Dragon has been slain! The exit portal is open.', 5000); AUDIO.play('endPortalOpen', [0, F.y, 0]);
    if (this.giveXp) this.giveXp(first ? 12000 : 500, D.pos);
  },
  endTick(dt) {
    const D = this.mobs.find((m) => m.type === 'ender_dragon' && !m.dead);
    if (D) this.dragon = D;
    // gateways fling you between the main island and the outer islands
    const p = this.player, w = this.world, fb = (dy) => w.getBlock(Math.floor(p.pos[0]), Math.floor(p.pos[1] + dy), Math.floor(p.pos[2]));
    if ((fb(0.3) === B.END_GATEWAY || fb(1.4) === B.END_GATEWAY) && !this.gateCool) {
      this.gateCool = true;
      const out = Math.hypot(p.pos[0], p.pos[2]) < 500, a = Math.atan2(p.pos[2], p.pos[0]);
      let dest;
      if (out) {
        for (let r = 1024; r < 1800 && !dest; r += 8) for (let o = 0; o < 9 && !dest; o++) { const aa = a + (o % 2 ? 1 : -1) * Math.ceil(o / 2) * 0.012, x = Math.round(Math.cos(aa) * r), z = Math.round(Math.sin(aa) * r), I2 = w.endIsland(x, z); if (I2 && I2.t > 0.15) dest = [x + 0.5, I2.top + 1, z + 0.5]; }
        if (!dest) { dest = [Math.round(Math.cos(a) * 1100) + 0.5, END_Y + 4, Math.round(Math.sin(a) * 1100) + 0.5]; this.makeIsland = true; }
      }
      else { const g = w.gatewaySpot(0); let best = g, bd = 1e9; for (let n = 0; n < (this.endState.gates || 1); n++) { const s = w.gatewaySpot(n), d = Math.hypot(s[0] - Math.cos(a) * 96, s[2] - Math.sin(a) * 96); if (d < bd) { bd = d; best = s; } } dest = [best[0] * 0.62 + 0.5, best[1] - 3, best[2] * 0.62 + 0.5]; }
      AUDIO.play('travel'); p.pos = dest; p.vel = [0, 0, 0]; p.fallStart = null; this.arrival = { gateway: out, pos: dest };
      this.state = 'loading'; UI.show('loading'); UI.$('loadText').textContent = 'Through the gateway';
    } else if (fb(0.3) !== B.END_GATEWAY && fb(1.4) !== B.END_GATEWAY) this.gateCool = false;
  },
  spawnEnd(anchors) {
    const w = this.world, n = this.mobs.filter((m) => m.type === 'enderman' && !m.dead).length;
    if (n >= 10 || Math.random() < 0.5) return;
    const a = anchors[Math.floor(Math.random() * anchors.length)], ang = Math.random() * 6.283, r = 16 + Math.random() * 30;
    const x = Math.floor(a[0] + Math.cos(ang) * r), z = Math.floor(a[2] + Math.sin(ang) * r), I2 = w.endIsland(x, z);
    if (!I2) return; const ch = w.getChunk(Math.floor(x / CS), Math.floor(z / CS)); if (!ch || ch.state < 2) return;
    const y = findFloor(w, x, I2.top + 2, z, 4, 6); if (y === null) return;
    this.mobs.push(new Mob('enderman', [x + 0.5, y, z + 0.5]));
  },
  spawnStronghold(anchors) {
    this.shSpawnT = (this.shSpawnT || 0) - 1.2; if (this.shSpawnT > 0) return; this.shSpawnT = 8;
    for (const a of anchors) { const S = this.world.nearestStronghold(a[0], a[2]); if (!S) continue; const sp = [S.fx + 0.5, S.y, S.fz - 6.5];
      if (Math.hypot(sp[0] - a[0], sp[1] - a[1], sp[2] - a[2]) > 16 || this.world.getBlock(S.fx, S.y, S.fz - 7) !== B.SPAWNER) continue;
      const near = this.mobs.filter((m) => m.type === 'silverfish' && !m.dead).length;
      for (let k = 0; k < 2 && near + k < 6; k++) this.mobs.push(new Mob('silverfish', [sp[0] + (Math.random() - 0.5) * 3, sp[1], sp[2] - Math.random() * 2]));
    }
  },
  spawnCityShulkers() {
    const p = this.player, w = this.world; this.citiesDone = this.citiesDone || new Set();
    if (Math.hypot(p.pos[0], p.pos[2]) < 900) return;
    for (const C of w.endCitiesNear(p.pos[0], p.pos[2])) {
      if (this.citiesDone.has(C.id) || Math.hypot(C.cx - p.pos[0], C.cz - p.pos[2]) > 64) continue;
      const ch = w.getChunk(Math.floor(C.cx / CS), Math.floor(C.cz / CS)); if (!ch || ch.state < 2) continue;
      this.citiesDone.add(C.id);
      for (const [x, y, z] of C.shulkers) { if (w.isSolid(x, y, z) || !w.isSolid(x, y - 1, z)) continue; const m = new Mob('shulker', [x + 0.5, y, z + 0.5]); m.persist = true; this.mobs.push(m); }
    }
  },
});
