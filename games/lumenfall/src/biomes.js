'use strict';
// Overworld biomes: how each looks (surface, tint, trees, plants) and how they are chosen from temperature,
// moisture, height and a "weirdness" noise, roughly the way Minecraft lays them out.

// tint: index into the grass and foliage palette in the terrain shader (0 = the old noisy green)
// trees: [[kind, weight]...], dens: chance per column; plants: [[block, chance]...] on grass-like ground
const BIOMES = {
  plains: { tint: 0, trees: [['oak', 9], ['birch', 1]], dens: 0.0035, plants: [[B.TALL_GRASS, 0.12], [B.FLOWER, 0.006], [B.DANDELION, 0.006]], pumpkins: true },
  sunflower_plains: { tint: 0, trees: [['oak', 1]], dens: 0.001, plants: [[B.TALL_GRASS, 0.14], [B.DANDELION, 0.03], [B.FLOWER, 0.01], [B.CORNFLOWER, 0.01]] },
  meadow: { tint: 11, trees: [['oak', 1], ['birch', 1]], dens: 0.0008, plants: [[B.TALL_GRASS, 0.25], [B.CORNFLOWER, 0.03], [B.DANDELION, 0.02], [B.FLOWER, 0.01]] },
  forest: { tint: 1, trees: [['oak', 8], ['birch', 2]], dens: 0.03, plants: [[B.TALL_GRASS, 0.06], [B.FLOWER, 0.006], [B.DANDELION, 0.006]] },
  flower_forest: { tint: 1, trees: [['oak', 3], ['birch', 1]], dens: 0.012, plants: [[B.TALL_GRASS, 0.04], [B.FLOWER, 0.04], [B.DANDELION, 0.04], [B.CORNFLOWER, 0.04], [B.BLUE_ORCHID, 0.015], [B.PINK_PETALS, 0.03]] },
  birch: { tint: 2, trees: [['birch', 1]], dens: 0.026, plants: [[B.TALL_GRASS, 0.06], [B.DANDELION, 0.006]] },
  dark_forest: { tint: 3, trees: [['dark_oak', 10], ['oak', 2], ['huge_red_mushroom', 0.6], ['huge_brown_mushroom', 0.6]], dens: 0.06, plants: [[B.TALL_GRASS, 0.04], [B.RED_MUSHROOM, 0.006], [B.BROWN_MUSHROOM, 0.008]] },
  swamp: { tint: 4, trees: [['swamp_oak', 1]], dens: 0.008, wetTrees: true, plants: [[B.TALL_GRASS, 0.05], [B.BLUE_ORCHID, 0.008], [B.BROWN_MUSHROOM, 0.004], [B.RED_MUSHROOM, 0.002]], lily: 0.06, clay: true },
  jungle: { tint: 5, trees: [['jungle', 6], ['jungle_bush', 6], ['mega_jungle', 1]], dens: 0.05, plants: [[B.FERN, 0.14], [B.TALL_GRASS, 0.12], [B.MELON, 0.004]] },
  savanna: { tint: 6, trees: [['acacia', 5], ['oak', 1]], dens: 0.004, plants: [[B.TALL_GRASS, 0.22]] },
  badlands: { tint: 7, top: B.RED_SAND, fill: B.RED_SAND, dens: 0, plants: [[B.DEAD_BUSH, 0.01]], cactus: 0.002, sand: true, bands: true },
  desert: { tint: 8, top: B.SAND, fill: B.SAND, dens: 0, plants: [[B.DEAD_BUSH, 0.004]], cactus: 0.004, sand: true },
  taiga: { tint: 9, trees: [['spruce', 3], ['pine', 1]], dens: 0.03, plants: [[B.FERN, 0.08], [B.TALL_GRASS, 0.04], [B.SWEET_BERRY_BUSH, 0.003]] },
  old_growth_taiga: { tint: 9, top: B.PODZOL, trees: [['mega_spruce', 2], ['spruce', 3]], dens: 0.04, plants: [[B.FERN, 0.14], [B.BROWN_MUSHROOM, 0.006], [B.SWEET_BERRY_BUSH, 0.004]] },
  snowy_plains: { tint: 10, top: B.SNOW, trees: [['spruce', 1]], dens: 0.0015, snowy: true, frozen: true, plants: [] },
  snowy_taiga: { tint: 10, top: B.SNOW, trees: [['spruce', 3], ['pine', 1]], dens: 0.025, snowy: true, frozen: true, plants: [] },
  ice_spikes: { tint: 10, top: B.SNOW_BLOCK, fill: B.SNOW_BLOCK, trees: [['ice_spike', 1]], dens: 0.004, snowy: true, frozen: true, plants: [] },
  cherry_grove: { tint: 11, trees: [['cherry', 1]], dens: 0.012, plants: [[B.PINK_PETALS, 0.12], [B.TALL_GRASS, 0.12]] },
  stony_peaks: { tint: 13, top: B.STONE, fill: B.STONE, dens: 0, plants: [] },
  snowy_peaks: { tint: 13, top: B.SNOW_BLOCK, fill: B.STONE, dens: 0, snowy: true, frozen: true, plants: [] },
  mushroom_fields: { tint: 12, top: B.MYCELIUM, trees: [['huge_red_mushroom', 1], ['huge_brown_mushroom', 1]], dens: 0.008, plants: [[B.RED_MUSHROOM, 0.01], [B.BROWN_MUSHROOM, 0.01]], noMobs: true },
  ocean: { tint: 0, dens: 0, plants: [] },
  warm_ocean: { tint: 5, dens: 0, plants: [] },
  frozen_ocean: { tint: 10, dens: 0, plants: [], frozen: true, snowy: true },
};
for (const k in BIOMES) BIOMES[k].name = k;
const BIOME_NAMES = Object.keys(BIOMES);

World.prototype.pickBiome = function (x, z, h, c, temp, moist, weird) {
  // temp, moist and weird are normalised so about 90% of the world falls inside -1..1
  if (h < SEA - 1) return temp < -0.75 ? 'frozen_ocean' : temp > 0.75 ? 'warm_ocean' : 'ocean';
  if (h > SEA + 30) {
    if (h > SEA + 44 || temp < -0.6) return 'snowy_peaks';
    if (weird > 0.3 && moist > -0.4 && temp > -0.3) return 'cherry_grove';
    if (weird < -0.5) return 'meadow';
    return 'stony_peaks';
  }
  if (temp < -0.75) return moist > 0.3 ? 'snowy_taiga' : weird > 0.6 ? 'ice_spikes' : 'snowy_plains';
  if (temp < -0.3) return moist > 0.6 ? 'old_growth_taiga' : moist < -0.55 ? 'plains' : 'taiga';
  if (temp < 0.3) {
    if (moist < -0.3) return weird > 0.6 ? 'sunflower_plains' : 'plains';
    if (moist < 0.35) return weird > 0.6 ? 'flower_forest' : weird < -0.45 ? 'birch' : 'forest';
    if (h <= SEA + 4 && moist < 0.9) return 'swamp';
    return weird > -0.2 ? 'dark_forest' : 'birch';
  }
  if (temp < 0.75) return moist < -0.15 ? 'savanna' : moist > 0.4 ? 'jungle' : 'plains';
  if (moist > 0.6) return 'jungle';
  return weird > 0.35 ? 'badlands' : 'desert';
};

// badlands terracotta bands: the same sequence of colours at the same heights everywhere, gently wavy
const BAND_SEQ = [B.TERRACOTTA, B.ORANGE_TERRACOTTA, B.TERRACOTTA, B.YELLOW_TERRACOTTA, B.TERRACOTTA, B.TERRACOTTA, B.BROWN_TERRACOTTA, B.RED_TERRACOTTA, B.TERRACOTTA, B.WHITE_TERRACOTTA, B.ORANGE_TERRACOTTA, B.TERRACOTTA, B.RED_TERRACOTTA, B.YELLOW_TERRACOTTA, B.TERRACOTTA, B.ORANGE_TERRACOTTA];
World.prototype.bandAt = function (x, y, z) { const o = Math.round(this.nDetail.n2(x / 60 + 80, z / 60) * 2); return BAND_SEQ[((y + o) % 16 + 16) % 16]; };

const GRASSY = new Set([B.GRASS, B.PODZOL, B.MYCELIUM, B.DIRT, B.MOSS_BLOCK]);
const TREE_GROUND = new Set([B.GRASS, B.PODZOL, B.MYCELIUM, B.DIRT, B.SNOW, B.SNOW_BLOCK]);

// ---------- trees and big features (deterministic per column so they cross chunk borders) ----------
World.prototype.placeTree = function (kind, wx, wz, base, put, seed) {
  const H = (k) => hash3i(wx, k, wz, seed + 400);
  const leaf = (x, y, z, id) => put(x, y, z, id, false), log = (x, y, z, id) => put(x, y, z, id, true);
  const blob = (cx, cy, cz, rx, ry, id, holes) => { for (let y = -ry; y <= ry; y++) for (let z = -rx; z <= rx; z++) for (let x = -rx; x <= rx; x++) { const d = (x * x + z * z) / (rx * rx + 0.6) + (y * y) / (ry * ry + 0.6); if (d <= 1 && !(d > 0.7 && hash3i(cx + x, cy + y, cz + z, seed + 401) < (holes || 0.35))) leaf(cx + x, cy + y, cz + z, id); } };
  const disc = (cx, y, cz, r, id, cut) => { for (let z = -r; z <= r; z++) for (let x = -r; x <= r; x++) { if (x * x + z * z > r * r + r * 0.8) continue; if (cut && Math.abs(x) === r && Math.abs(z) === r) continue; leaf(cx + x, y, cz + z, id); } };
  const trunk = (x, z, y0, n, id, w) => { for (let y = y0; y < y0 + n; y++) for (let a = 0; a < (w || 1); a++) for (let b = 0; b < (w || 1); b++) log(x + a, y, z + b, id); };
  const top = (n) => base + n + 3 < WH;
  switch (kind) {
    case 'oak': case 'birch': {
      const birch = kind === 'birch', th = 4 + Math.floor(H(1) * 3) + (birch ? 1 : 0); if (!top(th)) return;
      const lf = birch ? B.BIRCH_LEAVES : B.LEAVES;
      for (let ly = base + th - 3; ly <= base + th; ly++) { const rad = ly >= base + th - 1 ? 1 : 2; for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) { if (Math.abs(dx) === rad && Math.abs(dz) === rad && (rad === 1 ? ly === base + th : hash3i(wx + dx, ly, wz + dz, seed) < 0.5)) continue; leaf(wx + dx, ly, wz + dz, lf); } }
      trunk(wx, wz, base, th, birch ? B.BIRCH_LOG : B.LOG); return;
    }
    case 'swamp_oak': {
      const th = 5 + Math.floor(H(1) * 3); if (!top(th)) return;
      disc(wx, base + th - 2, wz, 3, B.LEAVES, true); disc(wx, base + th - 1, wz, 3, B.LEAVES, true); disc(wx, base + th, wz, 2, B.LEAVES, true);
      for (let k = 0; k < 10; k++) { const a = H(10 + k) * 6.283, x = wx + Math.round(Math.cos(a) * 3), z = wz + Math.round(Math.sin(a) * 3), n = 1 + Math.floor(H(30 + k) * 4); for (let d = 1; d <= n; d++) leaf(x, base + th - 2 - d, z, B.LEAVES); } // hanging vines
      trunk(wx, wz, base - 1, th + 1, B.LOG); return;
    }
    case 'spruce': case 'pine': {
      const th = 6 + Math.floor(H(1) * 4); if (!top(th)) return;
      const pine = kind === 'pine';
      for (let y = base + th + 1, k = 0; y >= base + (pine ? th - 3 : 2); y--, k++) { const r = pine ? (k === 0 ? 0 : 1) : k === 0 ? 0 : k % 2 === 1 ? 1 + Math.min(2, Math.floor(k / 3)) : Math.max(0, Math.min(2, Math.floor(k / 3))); disc(wx, y, wz, r, B.SPRUCE_LEAVES, true); }
      trunk(wx, wz, base, th + 1, B.SPRUCE_LOG); return;
    }
    case 'mega_spruce': {
      const th = 14 + Math.floor(H(1) * 8); if (!top(th)) return;
      for (let y = base + th + 1, k = 0; y >= base + th - 10; y--, k++) { const r = Math.min(5, 1 + Math.floor(k / 2.2)) - (k % 3 === 2 ? 1 : 0); disc(wx, y, wz, r, B.SPRUCE_LEAVES, true); disc(wx + 1, y, wz + 1, r, B.SPRUCE_LEAVES, true); }
      trunk(wx, wz, base, th + 1, B.SPRUCE_LOG, 2); return;
    }
    case 'jungle': {
      const th = 6 + Math.floor(H(1) * 6); if (!top(th)) return;
      blob(wx, base + th, wz, 3, 2, B.JUNGLE_LEAVES, 0.3);
      for (let k = 0; k < 6; k++) { const a = H(10 + k) * 6.283, x = wx + Math.round(Math.cos(a) * 3), z = wz + Math.round(Math.sin(a) * 3), n = 1 + Math.floor(H(30 + k) * 4); for (let d = 1; d <= n; d++) leaf(x, base + th - 1 - d, z, B.JUNGLE_LEAVES); }
      trunk(wx, wz, base, th, B.JUNGLE_LOG); return;
    }
    case 'mega_jungle': {
      const th = 16 + Math.floor(H(1) * 10); if (!top(th)) return;
      blob(wx, base + th, wz, 5, 3, B.JUNGLE_LEAVES, 0.3);
      for (let b = 0; b < 3; b++) { const a = H(50 + b) * 6.283, y = base + th - 5 - b * 4, ex = wx + Math.round(Math.cos(a) * 4), ez = wz + Math.round(Math.sin(a) * 4); for (let t = 1; t <= 3; t++) log(wx + Math.round(Math.cos(a) * t), y + (t >> 1), wz + Math.round(Math.sin(a) * t), B.JUNGLE_LOG); blob(ex, y + 2, ez, 2, 1, B.JUNGLE_LEAVES, 0.3); }
      for (let k = 0; k < 14; k++) { const a = H(10 + k) * 6.283, x = wx + Math.round(Math.cos(a) * 5), z = wz + Math.round(Math.sin(a) * 5), n = 2 + Math.floor(H(30 + k) * 6); for (let d = 1; d <= n; d++) leaf(x, base + th - 2 - d, z, B.JUNGLE_LEAVES); }
      trunk(wx, wz, base, th, B.JUNGLE_LOG, 2); return;
    }
    case 'jungle_bush': log(wx, base, wz, B.JUNGLE_LOG); blob(wx, base + 1, wz, 2, 1, B.JUNGLE_LEAVES, 0.25); return;
    case 'acacia': {
      const up = 3 + Math.floor(H(1) * 2), lean = 2 + Math.floor(H(2) * 2), a = Math.floor(H(3) * 4), dx = [1, -1, 0, 0][a], dz = [0, 0, 1, -1][a];
      if (!top(up + lean + 2)) return;
      trunk(wx, wz, base, up, B.ACACIA_LOG);
      let x = wx, z = wz, y = base + up; for (let k = 0; k < lean; k++) { x += dx; z += dz; log(x, y, z, B.ACACIA_LOG); y++; }
      disc(x, y, z, 3, B.ACACIA_LEAVES, true); disc(x, y + 1, z, 2, B.ACACIA_LEAVES, true); log(x, y - 1 + 1, z, B.ACACIA_LOG);
      if (H(4) < 0.6) { const x2 = wx - dx * 2, z2 = wz - dz * 2, y2 = base + up; log(wx - dx, y2 - 1, wz - dz, B.ACACIA_LOG); log(x2, y2, z2, B.ACACIA_LOG); disc(x2, y2 + 1, z2, 2, B.ACACIA_LEAVES, true); }
      return;
    }
    case 'dark_oak': {
      const th = 6 + Math.floor(H(1) * 3); if (!top(th)) return;
      for (let y = base + th - 2; y <= base + th + 1; y++) { const r = y === base + th + 1 ? 2 : 3 + (y === base + th - 1 ? 1 : 0); disc(wx, y, wz, r, B.DARK_OAK_LEAVES, true); disc(wx + 1, y, wz + 1, r, B.DARK_OAK_LEAVES, true); }
      trunk(wx, wz, base, th, B.DARK_OAK_LOG, 2); return;
    }
    case 'cherry': {
      const th = 4 + Math.floor(H(1) * 2), a = H(2) * 6.283; if (!top(th + 4)) return;
      trunk(wx, wz, base, th, B.CHERRY_LOG);
      for (const s of [1, -1]) { // two forks spreading apart
        let x = wx, z = wz, y = base + th; const ca = Math.cos(a) * s, sa = Math.sin(a) * s;
        for (let k = 1; k <= 3; k++) { x = wx + Math.round(ca * k); z = wz + Math.round(sa * k); y = base + th + Math.floor(k * 0.8); log(x, y, z, B.CHERRY_LOG); }
        blob(x, y + 2, z, 4, 2, B.CHERRY_LEAVES, 0.25);
        for (let k = 0; k < 6; k++) { const b = H(20 + k + (s > 0 ? 0 : 9)) * 6.283; const n = 1 + Math.floor(H(40 + k) * 3); for (let d = 1; d <= n; d++) leaf(x + Math.round(Math.cos(b) * 4), y + 1 - d, z + Math.round(Math.sin(b) * 4), B.CHERRY_LEAVES); }
      }
      return;
    }
    case 'huge_red_mushroom': {
      const th = 5 + Math.floor(H(1) * 3); if (!top(th)) return;
      for (let y = base + th - 3; y <= base + th; y++) { const r = y === base + th ? 1 : 2; for (let z = -r; z <= r; z++) for (let x = -r; x <= r; x++) { const shell = y === base + th || Math.abs(x) === r || Math.abs(z) === r; if (shell && !(Math.abs(x) === r && Math.abs(z) === r && y !== base + th)) leaf(wx + x, y, wz + z, B.RED_MUSHROOM_BLOCK); } }
      trunk(wx, wz, base, th, B.MUSHROOM_STEM); return;
    }
    case 'huge_brown_mushroom': {
      const th = 5 + Math.floor(H(1) * 3); if (!top(th)) return;
      disc(wx, base + th, wz, 3, B.BROWN_MUSHROOM_BLOCK, true);
      trunk(wx, wz, base, th, B.MUSHROOM_STEM); return;
    }
    case 'ice_spike': {
      const big = H(1) < 0.12, ht = big ? 20 + Math.floor(H(2) * 14) : 5 + Math.floor(H(2) * 8), r0 = big ? 3 : 1 + Math.floor(H(3) * 1.5);
      for (let y = base - 2; y < Math.min(WH - 1, base + ht); y++) {
        const r = r0 * (1 - (y - base) / ht); if (r < 0) break;
        for (let z = -r0; z <= r0; z++) for (let x = -r0; x <= r0; x++) if (x * x + z * z <= r * r + 0.3) log(wx + x, y, wz + z, B.PACKED_ICE);
      }
      return;
    }
  }
};

// lush caves and dripstone caves: underground biomes inside ordinary caves
World.prototype.decorateCaves = function (ch, bl, x, z, wx, wz, h) {
  const N = this.nWeird, seed = this.seed;
  const lush = N.fbm2(wx / 180 + 900, wz / 180, 2) > 0.32, drip = !lush && N.fbm2(wx / 180 - 900, wz / 180 + 77, 2) > 0.32;
  if (!lush && !drip) return;
  const top = Math.min(h - 8, 52);
  for (let y = 7; y < top; y++) {
    const i = idx3(x, y, z), id = bl[i]; if (id !== B.AIR) continue;
    const below = bl[idx3(x, y - 1, z)], above = bl[idx3(x, y + 1, z)];
    const sb = below === B.STONE || below === B.DEEPSLATE || below === B.TUFF || below === B.DIRT || below === B.GRAVEL, sa = above === B.STONE || above === B.DEEPSLATE || above === B.TUFF;
    const h1 = hash3i(wx, y, wz, seed + 610);
    if (lush) {
      if (sb) { bl[idx3(x, y - 1, z)] = B.MOSS_BLOCK; if (h1 < 0.04) { bl[i] = B.AZALEA_LEAVES; if (y + 1 < top && bl[idx3(x, y + 1, z)] === B.AIR && h1 < 0.015) bl[idx3(x, y + 1, z)] = B.AZALEA_LEAVES; } else if (h1 < 0.3) bl[i] = B.TALL_GRASS; }
      else if (sa) { if (h1 < 0.4) bl[idx3(x, y + 1, z)] = B.MOSS_BLOCK; if (h1 < 0.09) { const n = 1 + Math.floor(hash3i(wx, y, wz, seed + 611) * 4); for (let d = 0; d < n && bl[idx3(x, y - d, z)] === B.AIR; d++) bl[idx3(x, y - d, z)] = B.GLOW_BERRIES; } }
    } else {
      if (sb) { if (h1 < 0.55) bl[idx3(x, y - 1, z)] = B.DRIPSTONE_BLOCK; if (h1 < 0.08) { const n = 1 + Math.floor(hash3i(wx, y, wz, seed + 612) * 3); for (let d = 0; d < n && bl[idx3(x, y + d, z)] === B.AIR; d++) bl[idx3(x, y + d, z)] = B.POINTED_DRIPSTONE; } }
      else if (sa) { if (h1 < 0.55) bl[idx3(x, y + 1, z)] = B.DRIPSTONE_BLOCK; if (h1 < 0.11) { const n = 1 + Math.floor(hash3i(wx, y, wz, seed + 613) * 3); for (let d = 0; d < n && bl[idx3(x, y - d, z)] === B.AIR; d++) bl[idx3(x, y - d, z)] = B.POINTED_DRIPSTONE; } }
    }
  }
};

// crafting: any kind of planks (or logs) works where a recipe asks for oak
{
  const PLANKS = [B.PLANKS, B.BIRCH_PLANKS, B.SPRUCE_PLANKS, B.JUNGLE_PLANKS, B.ACACIA_PLANKS, B.DARK_OAK_PLANKS, B.CHERRY_PLANKS, B.CRIMSON_PLANKS];
  const LOGS = [B.LOG, B.BIRCH_LOG, B.SPRUCE_LOG, B.JUNGLE_LOG, B.ACACIA_LOG, B.DARK_OAK_LOG, B.CHERRY_LOG, B.CRIMSON_STEM];
  const fam = (r, id) => (PLANKS.includes(r.out) && LOGS.includes(id)) ? [id] : id === B.PLANKS ? PLANKS : id === B.LOG ? LOGS : [id];
  Game.canCraft = function (r) { const inv = this.player.inv; if (r.station && !this.stations.has(r.station)) return false; return r.in.every(([id, n]) => fam(r, id).reduce((a, k) => a + inv.count(k), 0) >= n) && inv.canFit(r.out, r.n); };
  const craft = Game.craft;
  Game.craft = function (r) {
    if (!this.canCraft(r)) return false;
    const inv = this.player.inv, simple = r.in.every(([id, n]) => fam(r, id).length === 1 || inv.count(id) >= n);
    if (simple) return craft.call(this, r);
    for (const [id, n] of r.in) { let left = n; for (const k of fam(r, id)) { const take = Math.min(left, inv.count(k)); if (take) { inv.remove(k, take); left -= take; } } }
    inv.add(r.out, r.n); return true;
  };
  Game.isLog = (id) => LOGS.includes(id) && id !== B.CRIMSON_STEM;
  Game.isLeaf = (id) => id === B.LEAVES || id === B.BIRCH_LEAVES || id === B.SPRUCE_LEAVES || id === B.JUNGLE_LEAVES || id === B.ACACIA_LEAVES || id === B.DARK_OAK_LEAVES || id === B.CHERRY_LEAVES || id === B.AZALEA_LEAVES;
}
