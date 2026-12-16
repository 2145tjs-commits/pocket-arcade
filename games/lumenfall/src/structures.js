'use strict';
// Generated structures: mineshafts underground and villages on the surface.
// Each structure is laid out once per region from the seed (so it is the same every time and can cross chunk borders),
// then every chunk stamps in only the part of it that falls inside the chunk.

// villages use Minecraft's grid: one attempt per 34 x 34 chunk cell, placed so two villages are at least 8 chunks apart
const MS_REGION = 96, VIL_SPACING = 34, VIL_SEP = 8, VIL_REGION = VIL_SPACING * 16;

// ---------- loot ----------
// [item, min, max, weight]
const LOOT = {
  mineshaft: { rolls: [4, 8], items: [[B.RAIL, 4, 8, 20], [B.TORCH, 1, 16, 15], [I.BREAD, 1, 3, 15], [I.COAL, 3, 8, 10], [I.IRON_INGOT, 1, 5, 10], [I.GOLD_INGOT, 1, 3, 5], [I.REDSTONE, 4, 9, 5], [I.LAPIS, 4, 9, 5], [I.DIAMOND, 1, 2, 3], [I.GOLDEN_APPLE, 1, 1, 1], [I.WHEAT_SEEDS, 2, 4, 10], [I.IRON_PICK, 1, 1, 1]] },
  village: { rolls: [3, 7], items: [[I.BREAD, 1, 4, 15], [I.APPLE, 1, 5, 15], [I.WHEAT, 1, 7, 10], [I.EMERALD, 1, 3, 6], [I.IRON_INGOT, 1, 4, 8], [I.WHEAT_SEEDS, 2, 6, 10], [B.TORCH, 2, 8, 8], [I.PAPER, 1, 4, 6], [I.IRON_SWORD, 1, 1, 2], [I.GOLD_INGOT, 1, 3, 3]] },
};
function rollLoot(table, seedKey) {
  const t = LOOT[table] || LOOT.village, slots = new Array(27).fill(null);
  let s = seedKey | 0; const rnd = () => { s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9 | 0; return ((s ^ (s >>> 13)) >>> 0) / 4294967296; };
  const total = t.items.reduce((a, it) => a + it[3], 0), n = t.rolls[0] + Math.floor(rnd() * (t.rolls[1] - t.rolls[0] + 1));
  for (let k = 0; k < n; k++) {
    let r = rnd() * total, it = t.items[0]; for (const c of t.items) { r -= c[3]; if (r <= 0) { it = c; break; } }
    const count = it[1] + Math.floor(rnd() * (it[2] - it[1] + 1)), def = ITEMS[it[0]];
    let slot = Math.floor(rnd() * 27); for (let g = 0; g < 27 && slots[slot]; g++) slot = (slot + 1) % 27;
    if (!slots[slot]) slots[slot] = { id: it[0], count: Math.min(count, def.stack), dur: def.dur || undefined };
  }
  if (table === 'endship') slots[13] = { id: I.ELYTRA, count: 1, dur: ITEMS[I.ELYTRA].dur }; // every end ship carries an elytra
  return slots;
}

// ---------- layouts (pure functions of the seed and region) ----------
function regionRng(seed, rx, rz, salt) { let s = (Math.imul(rx, 73856093) ^ Math.imul(rz, 19349663) ^ Math.imul(seed + salt, 83492791)) | 0; return () => { s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9 | 0; return ((s ^ (s >>> 13)) >>> 0) / 4294967296; }; }

World.prototype.mineshaftLayout = function (rx, rz) {
  const key = 'm' + rx + ',' + rz; if (this.structCache.has(key)) return this.structCache.get(key);
  const R = regionRng(this.seed, rx, rz, 501); let L = null;
  if (R() < 0.4) {
    const cx = rx * MS_REGION + 24 + Math.floor(R() * 48), cz = rz * MS_REGION + 24 + Math.floor(R() * 48), y = 12 + Math.floor(R() * 14);
    const segs = [], rooms = [{ x: cx, y, z: cz }];
    const grow = (x, z, dir, depth) => {
      if (depth > 3 || segs.length > 22) return;
      const len = 10 + Math.floor(R() * 22), dx = [1, -1, 0, 0][dir], dz = [0, 0, 1, -1][dir];
      const ex = x + dx * len, ez = z + dz * len;
      segs.push({ ax: x, az: z, bx: ex, bz: ez, y, rails: R() < 0.7, dir });
      if (R() < 0.75) grow(ex, ez, dir, depth + 1);
      if (R() < 0.55) grow(ex, ez, dir < 2 ? 2 + Math.floor(R() * 2) : Math.floor(R() * 2), depth + 1);
    };
    for (let d = 0; d < 4; d++) if (R() < 0.85) grow(cx, cz, d, 0);
    L = { segs, rooms, y };
  }
  this.structCache.set(key, L); return L;
};

const VILLAGE_BIOMES = new Set(['plains', 'sunflower_plains', 'meadow', 'desert', 'savanna', 'taiga', 'snowy_plains']);
World.prototype.villageLayout = function (rx, rz) {
  const key = 'v' + rx + ',' + rz; if (this.structCache.has(key)) return this.structCache.get(key);
  const R = regionRng(this.seed, rx, rz, 777); let V = null;
  { // every grid cell tries; it only succeeds on open, fairly flat plains, desert or snowy ground
    const span = (VIL_SPACING - VIL_SEP) * 16;
    const cx = rx * VIL_REGION + Math.floor(R() * span) + 8, cz = rz * VIL_REGION + Math.floor(R() * span) + 8;
    const c = this.column(cx, cz);
    let flat = c.h > SEA + 1 && VILLAGE_BIOMES.has(c.biome);
    for (const [ox, oz] of [[16, 0], [-16, 0], [0, 16], [0, -16]]) { const q = this.column(cx + ox, cz + oz); if (Math.abs(q.h - c.h) > 5 || q.h <= SEA) flat = false; }
    if (flat) {
      const style = c.biome === 'desert' ? 'desert' : c.B.snowy ? 'snow' : c.biome === 'savanna' ? 'savanna' : c.biome === 'taiga' ? 'taiga' : 'plains';
      const roads = [], parts = [{ type: 'well', x: cx - 2, z: cz - 2, w: 4, d: 4, face: 0 }];
      const arms = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(() => R() < 0.85);
      if (arms.length < 2) arms.push([1, 0], [-1, 0]);
      for (const [dx, dz] of arms) {
        const len = 18 + Math.floor(R() * 14);
        roads.push({ ax: cx + dx * 3, az: cz + dz * 3, bx: cx + dx * (3 + len), bz: cz + dz * (3 + len) });
        for (let t = 7; t < len - 2; t += 9 + Math.floor(R() * 3)) for (const side of [-1, 1]) {
          if (R() < 0.25) continue;
          const kind = R() < 0.22 ? 'farm' : R() < 0.35 ? 'big' : 'house';
          const w = kind === 'farm' ? 9 : kind === 'big' ? 7 : 5, d = kind === 'farm' ? 7 : 5;
          const along = 3 + t, px = cx + dx * along, pz = cz + dz * along, alongX = dz === 0;
          const ww = alongX ? w : d, dd = alongX ? d : w; // footprint in x and z: the long side runs along the road
          const x0 = alongX ? px - (ww >> 1) : side > 0 ? px + 3 : px - 2 - ww, z0 = alongX ? (side > 0 ? pz + 3 : pz - 2 - dd) : pz - (dd >> 1);
          parts.push({ type: kind, x: x0, z: z0, w: ww, d: dd, door: alongX ? 'x' : 'z', side }); // the door wall faces the road
        }
      }
      // lamp posts along the roads
      const lamps = []; for (const r of roads) { const n = Math.abs(r.bx - r.ax) + Math.abs(r.bz - r.az); for (let t = 5; t < n; t += 8) { const sx = Math.sign(r.bx - r.ax), sz = Math.sign(r.bz - r.az); lamps.push({ x: r.ax + sx * t + (sz ? 2 : 0), z: r.az + sz * t + (sx ? 2 : 0) }); } }
      const abandoned = R() < 0.02; // 2% are abandoned zombie villages
      V = { cx, cz, style, roads, parts, lamps, abandoned, id: rx + ',' + rz, people: Math.max(3, parts.filter((p) => p.type !== 'farm' && p.type !== 'well').length + 1) };
    }
  }
  this.structCache.set(key, V); return V;
};

// villages near a point (for spawning villagers)
World.prototype.villagesNear = function (x, z) {
  const out = [], rx = Math.floor(x / VIL_REGION), rz = Math.floor(z / VIL_REGION);
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const v = this.villageLayout(rx + dx, rz + dz); if (v) out.push(v); }
  return out;
};

// ---------- stamping into a chunk ----------
World.prototype.genStructures = function (ch, cols) {
  const bx = ch.cx * CS, bz = ch.cz * CS, bl = ch.blocks, seed = this.seed;
  const inC = (x, z) => x >= bx && z >= bz && x < bx + CS && z < bz + CS;
  const get = (x, y, z) => (y < 0 || y >= WH || !inC(x, z)) ? -1 : bl[idx3(x - bx, y, z - bz)];
  const set = (x, y, z, id) => { if (y > 0 && y < WH && inC(x, z)) bl[idx3(x - bx, y, z - bz)] = id; };
  const colH = (x, z) => inC(x, z) ? cols[(z - bz) * CS + (x - bx)].h : this.column(x, z).h;
  const chest = (x, y, z, table) => { if (!inC(x, z)) return; set(x, y, z, B.CHEST); this.lootTags.set(x + ',' + y + ',' + z, table); };

  // mineshafts
  const mrx = Math.floor(bx / MS_REGION), mrz = Math.floor(bz / MS_REGION);
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const M = this.mineshaftLayout(mrx + dx, mrz + dz); if (!M) continue;
    for (const r of M.rooms) { // the dirt-floored hub room
      for (let x = r.x - 4; x <= r.x + 4; x++) for (let z = r.z - 4; z <= r.z + 4; z++) {
        if (!inC(x, z) || colH(x, z) - 3 <= r.y + 4) continue;
        set(x, r.y - 1, z, B.DIRT); for (let y = r.y; y < r.y + 4; y++) if (get(x, y, z) !== B.WATER) set(x, y, z, B.AIR);
      }
    }
    for (const sg of M.segs) {
      const x0 = Math.min(sg.ax, sg.bx), x1 = Math.max(sg.ax, sg.bx), z0 = Math.min(sg.az, sg.bz), z1 = Math.max(sg.az, sg.bz), alongX = sg.dir < 2;
      if (x1 + 2 < bx || x0 - 2 >= bx + CS || z1 + 2 < bz || z0 - 2 >= bz + CS) continue;
      for (let x = x0 - (alongX ? 0 : 1); x <= x1 + (alongX ? 0 : 1); x++) for (let z = z0 - (alongX ? 1 : 0); z <= z1 + (alongX ? 1 : 0); z++) {
        if (!inC(x, z) || colH(x, z) - 3 <= sg.y + 3) continue;
        const t = alongX ? x : z, lat = alongX ? z - sg.az : x - sg.ax, y = sg.y;
        for (let yy = y; yy < y + 3; yy++) { const id = get(x, yy, z); if (id !== B.WATER && id !== B.BEDROCK) set(x, yy, z, B.AIR); }
        const below = get(x, y - 1, z); if (below === B.AIR || below === B.LAVA || below === B.WATER) set(x, y - 1, z, B.PLANKS); // plank bridges over gaps
        const support = ((t % 4) + 4) % 4 === 0;
        if (support) { if (lat !== 0) { set(x, y, z, B.FENCE); set(x, y + 1, z, B.FENCE); } set(x, y + 2, z, B.PLANKS); }
        else if (lat === 0 && sg.rails && hash3i(x, y, z, seed + 61) < 0.9) set(x, y, z, B.RAIL);
        const h = hash3i(x, y, z, seed + 62);
        if (!support && lat !== 0 && h < 0.035) set(x, y + (h < 0.02 ? 2 : 1), z, B.COBWEB);
        if (!support && lat !== 0 && h > 0.994) chest(x, y, z, 'mineshaft');
      }
    }
  }

  // villages
  const vrx = Math.floor(bx / VIL_REGION), vrz = Math.floor(bz / VIL_REGION);
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const V = this.villageLayout(vrx + dx, vrz + dz); if (!V) continue;
    if (V.cx + 60 < bx || V.cx - 60 >= bx + CS || V.cz + 60 < bz || V.cz - 60 >= bz + CS) continue;
    const P = V.style === 'desert' ? { wall: B.SANDSTONE, post: B.SANDSTONE, floor: B.SANDSTONE, roof: B.SANDSTONE, base: B.SANDSTONE }
      : V.style === 'savanna' ? { wall: B.ACACIA_PLANKS, post: B.ACACIA_LOG, floor: B.TERRACOTTA, roof: B.ACACIA_PLANKS, base: B.COBBLE }
      : V.style === 'taiga' ? { wall: B.SPRUCE_PLANKS, post: B.SPRUCE_LOG, floor: B.COBBLE, roof: B.SPRUCE_PLANKS, base: B.MOSSY_COBBLE }
      : V.style === 'snow' ? { wall: B.SPRUCE_PLANKS, post: B.SPRUCE_LOG, floor: B.SNOW_BLOCK, roof: B.SPRUCE_PLANKS, base: B.SNOW_BLOCK }
      : { wall: B.PLANKS, post: B.LOG, floor: V.abandoned ? B.MOSSY_COBBLE : B.COBBLE, roof: B.PLANKS, base: V.abandoned ? B.MOSSY_COBBLE : B.COBBLE };
    const TORCH = V.abandoned ? B.COBWEB : B.TORCH;
    const clearAbove = (x, y0, z, n) => { for (let y = y0; y < y0 + n && y < WH; y++) set(x, y, z, B.AIR); };
    // roads: dirt path on the ground, planks where they cross water
    for (const r of V.roads) {
      const sx = Math.sign(r.bx - r.ax), sz = Math.sign(r.bz - r.az), n = Math.abs(r.bx - r.ax) + Math.abs(r.bz - r.az);
      for (let t = -3; t <= n; t++) for (let w = -1; w <= 1; w++) {
        const x = r.ax + sx * t + (sz ? w : 0), z = r.az + sz * t + (sx ? w : 0); if (!inC(x, z)) continue;
        let y = colH(x, z);
        if (get(x, y + 1, z) === B.WATER || y < SEA) { set(x, SEA, z, P.wall); continue; }
        while (y > 1 && (get(x, y, z) === B.AIR || get(x, y, z) === -1)) y--;
        const top = get(x, y, z); if (top === B.GRASS || top === B.DIRT || top === B.SAND || top === B.SNOW) set(x, y, z, B.DIRT_PATH);
        clearAbove(x, y + 1, z, 4);
      }
    }
    for (const L of V.lamps) { if (!inC(L.x, L.z)) continue; const y = colH(L.x, L.z) + 1; set(L.x, y, L.z, B.FENCE); set(L.x, y + 1, L.z, B.FENCE); set(L.x, y + 2, L.z, TORCH); }
    for (const pt of V.parts) {
      if (pt.x + pt.w < bx || pt.x >= bx + CS || pt.z + pt.d < bz || pt.z >= bz + CS) continue;
      const fy = colH(pt.x + (pt.w >> 1), pt.z + (pt.d >> 1)) + 1; // floor level
      const x1 = pt.x + pt.w - 1, z1 = pt.z + pt.d - 1;
      // level the plot: foundation under, air above
      for (let x = pt.x; x <= x1; x++) for (let z = pt.z; z <= z1; z++) {
        if (!inC(x, z)) continue;
        for (let y = fy - 1; y > 0 && y >= fy - 8; y--) { const id = get(x, y, z); if (id !== B.AIR && id !== B.WATER && id !== B.TALL_GRASS && id !== B.FLOWER && id !== B.LEAVES && id !== B.BIRCH_LEAVES) break; set(x, y, z, pt.type === 'farm' ? B.DIRT : P.base); }
        clearAbove(x, fy, z, pt.type === 'farm' ? 3 : 8);
      }
      if (pt.type === 'well') {
        for (let x = pt.x; x <= x1; x++) for (let z = pt.z; z <= z1; z++) {
          const edge = x === pt.x || x === x1 || z === pt.z || z === z1;
          for (let y = fy - 4; y < fy; y++) set(x, y, z, edge ? P.base : B.WATER);
          if (edge) set(x, fy, z, P.base);
          if ((x === pt.x || x === x1) && (z === pt.z || z === z1)) { set(x, fy + 1, z, B.FENCE); set(x, fy + 2, z, B.FENCE); }
          set(x, fy + 3, z, P.base);
        }
        continue;
      }
      if (pt.type === 'farm') {
        const water = pt.w >= pt.d ? 'z' : 'x';
        for (let x = pt.x; x <= x1; x++) for (let z = pt.z; z <= z1; z++) {
          const edge = x === pt.x || x === x1 || z === pt.z || z === z1;
          if (edge) { set(x, fy - 1, z, B.LOG); continue; }
          const mid = water === 'z' ? z === pt.z + (pt.d >> 1) : x === pt.x + (pt.w >> 1);
          if (mid) { set(x, fy - 1, z, B.WATER); continue; }
          set(x, fy - 1, z, B.FARMLAND); set(x, fy, z, B.WHEAT0 + Math.floor(hash3i(x, fy, z, seed + 71) * 4));
        }
        continue;
      }
      // houses: floor, log corners, walls with windows, a door gap facing the road, a flat roof with an overhang
      const H = pt.type === 'big' ? 4 : 3;
      for (let x = pt.x; x <= x1; x++) for (let z = pt.z; z <= z1; z++) {
        set(x, fy - 1, z, P.floor);
        const ex = x === pt.x || x === x1, ez = z === pt.z || z === z1;
        for (let y = fy; y < fy + H; y++) {
          if (ex && ez) set(x, y, z, P.post);
          else if (ex || ez) {
            const midX = x === pt.x + (pt.w >> 1), midZ = z === pt.z + (pt.d >> 1);
            const doorHere = pt.door === 'x' ? (ez && midX && ((pt.side > 0 && z === pt.z) || (pt.side < 0 && z === z1))) : (ex && midZ && ((pt.side > 0 && x === pt.x) || (pt.side < 0 && x === x1)));
            if (doorHere && y < fy + 2) set(x, y, z, B.AIR);
            else if (y === fy + 1 && !doorHere && ((ez && (x - pt.x) % 2 === 0) || (ex && (z - pt.z) % 2 === 0))) set(x, y, z, B.GLASS);
            else set(x, y, z, P.wall);
          } else set(x, y, z, B.AIR);
        }
      }
      for (let x = pt.x - 1; x <= x1 + 1; x++) for (let z = pt.z - 1; z <= z1 + 1; z++) set(x, fy + H, z, P.roof);
      if (V.style !== 'desert') for (let x = pt.x; x <= x1; x++) for (let z = pt.z; z <= z1; z++) if (x > pt.x && x < x1 && z > pt.z && z < z1) set(x, fy + H + 1, z, P.roof); // a second roof layer
      // inside: a crafting table (or in the bigger houses a chest) and a torch
      set(pt.x + 1, fy, pt.z + 1, pt.type === 'big' ? B.CHEST : B.TABLE);
      if (pt.type === 'big') this.lootTags.set((pt.x + 1) + ',' + fy + ',' + (pt.z + 1), 'village');
      set(x1 - 1, fy, z1 - 1, TORCH);
      if (V.abandoned) { set(pt.x + 1, fy + H - 1, z1 - 1, B.COBWEB); if (hash3i(pt.x, fy, pt.z, seed + 72) < 0.5) set(x1 - 1, fy + 1, pt.z + 1, B.COBWEB); }
    }
  }
};

// a chest's contents: stored once opened, rolled from its loot table the first time
World.prototype.containerAt = function (x, y, z) {
  const key = x + ',' + y + ',' + z;
  let c = this.containers.get(key);
  if (!c) {
    const tag = this.lootTags.get(key);
    c = tag ? rollLoot(tag, hash3i(x, y, z, this.seed + 909) * 4294967296 | 0) : new Array(27).fill(null);
    this.containers.set(key, c);
  }
  return c;
};
