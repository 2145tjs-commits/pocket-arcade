'use strict';
// More Overworld structures, placed on Minecraft's grids: desert pyramids, jungle temples, igloos, swamp huts,
// pillager outposts, shipwrecks, ruined portals; plus per-chunk dungeons, desert wells and fossils.
// New mobs that live in them: witches, pillagers, and the desert and snowy variants husks and strays.

const OSTRUCTS = {
  desert_pyramid: { spacing: 32, sep: 8, salt: 14357617, biomes: ['desert'] },
  jungle_temple: { spacing: 32, sep: 8, salt: 14357619, biomes: ['jungle'] },
  igloo: { spacing: 32, sep: 8, salt: 14357618, biomes: ['snowy_plains', 'snowy_taiga'] },
  swamp_hut: { spacing: 32, sep: 8, salt: 14357620, biomes: ['swamp'] },
  outpost: { spacing: 32, sep: 8, salt: 165745296, freq: 0.2, biomes: ['plains', 'sunflower_plains', 'meadow', 'desert', 'savanna', 'taiga', 'snowy_plains'] },
  shipwreck: { spacing: 24, sep: 4, salt: 165745295, biomes: ['ocean', 'warm_ocean', 'frozen_ocean'] },
  ruined_portal: { spacing: 40, sep: 15, salt: 34222645, biomes: null },
};
Object.assign(LOOT, {
  desert_pyramid: { rolls: [2, 4], items: [[I.BONE, 4, 6, 25], [I.ROTTEN_FLESH, 3, 7, 16], [I.GUNPOWDER, 1, 8, 10], [B.SAND, 1, 8, 10], [I.STRING, 1, 8, 10], [I.SPIDER_EYE, 1, 3, 10], [I.GOLD_INGOT, 2, 7, 15], [I.IRON_INGOT, 1, 5, 15], [I.EMERALD, 1, 3, 15], [I.DIAMOND, 1, 3, 5], [I.GOLDEN_APPLE, 1, 1, 20], [I.ENCHANTED_GOLDEN_APPLE, 1, 1, 2], [I.BOOK, 1, 1, 10]] },
  jungle_temple: { rolls: [2, 6], items: [[I.DIAMOND, 1, 3, 3], [I.IRON_INGOT, 1, 5, 10], [I.GOLD_INGOT, 2, 7, 15], [I.EMERALD, 1, 3, 2], [I.BONE, 4, 6, 20], [I.ROTTEN_FLESH, 3, 7, 16], [I.BOOK, 1, 1, 1]] },
  igloo: { rolls: [2, 8], items: [[I.APPLE, 1, 3, 15], [I.COAL, 1, 4, 15], [I.GOLD_NUGGET, 1, 3, 10], [I.WHEAT, 2, 3, 10], [I.EMERALD, 1, 1, 1], [I.ROTTEN_FLESH, 1, 1, 10], [I.STONE_AXE, 1, 1, 2]] },
  outpost: { rolls: [2, 3], items: [[I.WHEAT, 3, 5, 7], [B.CARROTS || I.BREAD, 3, 5, 5], [I.CROSSBOW, 1, 1, 1], [I.ARROW, 2, 7, 7], [I.IRON_INGOT, 1, 3, 3], [I.STRING, 1, 6, 5], [I.XP_BOTTLE, 0, 1, 1], [I.BOOK, 1, 1, 1], [B.DARK_OAK_LOG, 2, 3, 10]] },
  shipwreck_supply: { rolls: [3, 10], items: [[I.PAPER, 1, 12, 8], [I.BREAD, 1, 3, 8], [I.WHEAT, 8, 21, 7], [I.COAL, 2, 8, 6], [I.ROTTEN_FLESH, 5, 24, 5], [I.GUNPOWDER, 1, 5, 3], [B.TNT, 1, 2, 1], [I.LEATHER, 1, 3, 3]] },
  shipwreck_treasure: { rolls: [3, 6], items: [[I.IRON_INGOT, 1, 5, 90], [I.GOLD_INGOT, 1, 5, 10], [I.EMERALD, 1, 5, 40], [I.DIAMOND, 1, 1, 5], [I.XP_BOTTLE, 1, 1, 5], [I.GOLD_NUGGET, 1, 10, 50], [I.HEART_OF_THE_SEA, 1, 1, 2]] },
  ruined_portal: { rolls: [4, 8], items: [[B.OBSIDIAN, 1, 2, 40], [I.FLINT, 1, 4, 40], [I.FLINT_AND_STEEL, 1, 1, 40], [I.GOLD_NUGGET, 4, 24, 15], [I.GOLDEN_APPLE, 1, 1, 15], [I.GOLD_SWORD, 1, 1, 15], [I.GOLD_PICK, 1, 1, 15], [I.GOLD_INGOT, 2, 8, 5], [B.GOLD_BLOCK, 1, 2, 1], [I.ENCHANTED_GOLDEN_APPLE, 1, 1, 1], [B.GLOWSTONE, 4, 12, 5]] },
  dungeon: { rolls: [1, 3], items: [[I.BREAD, 1, 1, 20], [I.WHEAT, 1, 4, 20], [I.GUNPOWDER, 1, 8, 10], [I.STRING, 1, 8, 10], [I.BUCKET, 1, 1, 10], [I.GOLDEN_APPLE, 1, 1, 15], [I.REDSTONE, 1, 4, 15], [I.IRON_INGOT, 1, 4, 10], [I.GOLD_INGOT, 1, 4, 5], [I.COAL, 1, 4, 15], [I.BONE, 1, 8, 10], [I.ROTTEN_FLESH, 1, 8, 10], [I.ENCHANTED_GOLDEN_APPLE, 1, 1, 2], [I.BOOK, 1, 1, 10]] },
});
LOOT.outpost.items = LOOT.outpost.items.filter((e) => e[0] !== undefined);

World.prototype.ostructAt = function (type, rx, rz) {
  const key = type + rx + ',' + rz; if (this.structCache.has(key)) return this.structCache.get(key);
  const T = OSTRUCTS[type], R = regionRng(this.seed, rx, rz, T.salt), reg = T.spacing * 16;
  const x = rx * reg + Math.floor(R() * (T.spacing - T.sep) * 16) + 8, z = rz * reg + Math.floor(R() * (T.spacing - T.sep) * 16) + 8;
  let L = null;
  const c = this.column(x, z);
  if ((!T.freq || R() < T.freq) && (!T.biomes || T.biomes.includes(c.biome)) && !(type === 'outpost' && this.villagesNear(x, z).some((v) => Math.hypot(v.cx - x, v.cz - z) < 160))) {
    const rot = Math.floor(R() * 4);
    L = { type, id: key, x, z, y: c.h, rot, r: R(), r2: R(), r3: R(), mobs: [], chests: [] };
    if (type === 'desert_pyramid') { L.trap = [x, c.h - 14, z]; L.tnt = []; for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) L.tnt.push([x + dx, c.h - 16, z + dz]); L.box = 13; }
    else if (type === 'jungle_temple') { L.box = 9; L.trap = [x - 3, c.h - 3, z + 2]; L.dart = [x - 5, c.h - 2, z + 2]; }
    else if (type === 'igloo') { L.box = 12; L.basement = R() < 0.5; }
    else if (type === 'swamp_hut') { L.y = Math.max(c.h, SEA) + 3; L.box = 6; L.mobs.push(['witch', x, L.y + 1, z]); }
    else if (type === 'outpost') { L.box = 7; for (let k = 0; k < 4; k++) L.mobs.push(['pillager', x + (k % 2 ? 6 : -6), null, z + (k < 2 ? 6 : -6)]); L.mobs.push(['pillager', x, c.h + 21, z]); }
    else if (type === 'shipwreck') { if (c.h > SEA - 4) L = null; else L.box = 11; }
    else if (type === 'ruined_portal') { L.box = 6; L.y = Math.max(c.h, SEA); }
  }
  this.structCache.set(key, L); return L;
};
World.prototype.ostructsNear = function (x, z) {
  const out = [];
  for (const type in OSTRUCTS) {
    const reg = OSTRUCTS[type].spacing * 16, rx = Math.floor(x / reg), rz = Math.floor(z / reg);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const L = this.ostructAt(type, rx + dx, rz + dz); if (L) out.push(L); }
  }
  return out;
};

World.prototype.genOStructs = function (ch, cols) {
  const bx = ch.cx * CS, bz = ch.cz * CS, bl = ch.blocks, seed = this.seed;
  const inC = (x, z) => x >= bx && z >= bz && x < bx + CS && z < bz + CS;
  const get = (x, y, z) => (y < 0 || y >= WH || !inC(x, z)) ? -1 : bl[idx3(x - bx, y, z - bz)];
  const set = (x, y, z, id) => { if (y > 0 && y < WH && inC(x, z)) bl[idx3(x - bx, y, z - bz)] = id; };
  const chest = (x, y, z, table) => { if (!inC(x, z)) return; set(x, y, z, B.CHEST); this.lootTags.set(x + ',' + y + ',' + z, table); };
  const H = (x, y, z, k) => hash3i(x, y, z, seed + k);
  for (const L of this.ostructsNear(bx + 8, bz + 8)) {
    if (L.x + L.box + 2 < bx || L.x - L.box - 2 >= bx + CS || L.z + L.box + 2 < bz || L.z - L.box - 2 >= bz + CS) continue;
    const { x, z } = L, y0 = L.y;
    // rotate offsets so each structure faces one of four ways
    const at = (dx, dz) => { const r = L.rot; return r === 0 ? [x + dx, z + dz] : r === 1 ? [x - dz, z + dx] : r === 2 ? [x - dx, z - dz] : [x + dz, z - dx]; };
    const S = (dx, y, dz, id) => { const [px, pz] = at(dx, dz); set(px, y, pz, id); };
    const C = (dx, y, dz, t) => { const [px, pz] = at(dx, dz); chest(px, y, pz, t); };
    const G = (dx, y, dz) => { const [px, pz] = at(dx, dz); return get(px, y, pz); };
    switch (L.type) {
      case 'desert_pyramid': {
        for (let dz = -10; dz <= 10; dz++) for (let dx = -10; dx <= 10; dx++) {
          for (let y = y0 - 5; y <= y0; y++) S(dx, y, dz, B.SANDSTONE); // foundation
          const m = Math.max(Math.abs(dx), Math.abs(dz));
          for (let k = 0; k <= 9; k++) {
            const y = y0 + 1 + k; if (m > 10 - k) continue;
            const hall = Math.abs(dx) <= 4 && Math.abs(dz) <= 4 && k <= 5, door = dz < -4 && Math.abs(dx) <= 1 && k <= 2;
            S(dx, y, dz, hall || door ? B.AIR : (k === 2 && m === 10 - k) ? B.ORANGE_TERRACOTTA : (k === 4 && m === 10 - k && (dx + dz) % 3 === 0) ? B.CHISELED_SANDSTONE : B.SANDSTONE);
          }
          if (Math.abs(dx) <= 4 && Math.abs(dz) <= 4) { // the patterned hall floor
            const ring = Math.max(Math.abs(dx), Math.abs(dz));
            S(dx, y0, dz, dx === 0 && dz === 0 ? B.BLUE_TERRACOTTA : ring === 1 && (dx === 0 || dz === 0) ? B.ORANGE_TERRACOTTA : ring === 2 && (dx === 0 || dz === 0 || Math.abs(dx) === Math.abs(dz)) ? B.ORANGE_TERRACOTTA : B.SANDSTONE);
          }
        }
        for (const sx of [-1, 1]) for (let dz = -12; dz <= -8; dz++) for (let dx = -2; dx <= 2; dx++) for (let y = y0 - 2; y <= y0 + 12; y++) { // the two front towers
          const edge = Math.abs(dx) === 2 || dz === -12 || dz === -8, k = y - y0;
          S(sx * 9 + dx, y, dz, !edge && y > y0 ? (y === y0 + 12 ? B.SANDSTONE : B.AIR) : (k === 9 || k === 10) && edge ? B.ORANGE_TERRACOTTA : k === 11 && edge && (dx === 0 || dz === -10) ? B.CHISELED_SANDSTONE : B.SANDSTONE);
        }
        // the hidden treasure room under the blue block, with its pressure plate and nine TNT
        for (let y = y0 - 11; y < y0; y++) S(0, y, 0, B.AIR);
        for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) for (let y = y0 - 17; y <= y0 - 11; y++) {
          const wall = Math.max(Math.abs(dx), Math.abs(dz)) === 3 || y === y0 - 11 || y <= y0 - 15;
          if (dx === 0 && dz === 0 && y === y0 - 11) { S(0, y, 0, B.AIR); continue; }
          S(dx, y, dz, wall ? (y === y0 - 16 && Math.abs(dx) <= 1 && Math.abs(dz) <= 1 ? B.TNT : B.SANDSTONE) : B.AIR);
        }
        for (const [cx, cz] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) C(cx, y0 - 14, cz, 'desert_pyramid');
        S(0, y0 - 14, 0, B.PRESSURE_PLATE);
        break;
      }
      case 'jungle_temple': {
        const y = y0;
        for (let dz = -7; dz <= 7; dz++) for (let dx = -6; dx <= 6; dx++) {
          const mix = (yy) => H(dx, yy, dz, 701) < 0.45 ? B.MOSSY_COBBLE : B.COBBLE;
          for (let yy = y - 5; yy <= y + 10; yy++) {
            const lvl1 = yy <= y + 4, lvl2 = yy > y + 4 && yy <= y + 8 && Math.abs(dx) <= 5 && Math.abs(dz) <= 6, roof = yy > y + 8 && Math.abs(dx) <= 4 - (yy - y - 9) && Math.abs(dz) <= 5 - (yy - y - 9);
            if (!(lvl1 || lvl2 || roof)) continue;
            const ex = Math.abs(dx), ez = Math.abs(dz);
            const shell = lvl1 ? (ex === 6 || ez === 7 || yy === y - 5 || yy === y || yy === y + 4 || yy === y - 1) : lvl2 ? (ex === 5 || ez === 6 || yy === y + 8) : true;
            let id = shell ? mix(yy) : B.AIR;
            if (yy === y - 1 && (ex < 6 && ez < 7)) id = mix(yy); // floor between basement and hall
            if (lvl1 && yy > y && yy < y + 4 && !shell) id = B.AIR;
            if (dz === -7 && ex <= 1 && yy > y && yy <= y + 2) id = B.AIR; // front door
            if (shell && (yy === y + 2 || yy === y + 6) && (ex === 6 || ex === 5) && dz % 3 === 0) id = B.AIR; // windows
            S(dx, yy, dz, id);
          }
        }
        for (let k = 0; k < 4; k++) { S(-4 + k, y + 1 + k, 4, B.MOSSY_COBBLE); S(-4 + k, y + 4, 4, B.AIR); } // steps up to the upper floor
        S(0, y + 4, 4, B.AIR); S(-1, y + 4, 4, B.AIR);
        for (let k = 0; k < 4; k++) { S(4, y - 1 - k, -4 + k, B.AIR); S(4, y - 2 - k, -4 + k, B.MOSSY_COBBLE); for (let h = 0; h < 3; h++) S(4, y - 1 - k + h, -4 + k, B.AIR); } // stairs down to the basement
        S(4, y - 5, -1, B.COBBLE);
        C(-5, y - 4, -5, 'jungle_temple'); C(5, y - 4, 5, 'jungle_temple'); C(-3, y + 5, -4, 'jungle_temple');
        S(-3, y - 4, 2, B.PRESSURE_PLATE); // the dart trap: a hidden plate and an arrow from the wall
        break;
      }
      case 'igloo': {
        const fy = y0;
        for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) for (let y = fy; y <= fy + 4; y++) {
          const d = Math.hypot(dx, (y - fy) * 1.15, dz); if (d > 4.3) continue;
          S(dx, y, dz, y === fy ? B.SNOW_BLOCK : d > 3.3 ? B.SNOW_BLOCK : B.AIR);
        }
        for (let y = fy + 1; y <= fy + 2; y++) { S(0, y, -4, B.AIR); S(0, y, -5, B.AIR); } S(0, fy, -5, B.SNOW_BLOCK); S(-1, fy + 1, -5, B.SNOW_BLOCK); S(1, fy + 1, -5, B.SNOW_BLOCK); S(0, fy + 3, -5, B.SNOW_BLOCK);
        S(2, fy + 1, 1, B.RED_WOOL); S(2, fy + 1, 2, B.RED_WOOL); S(-2, fy + 1, 2, B.FURNACE); S(-2, fy + 1, 1, B.TABLE); S(0, fy + 3, 2, B.TORCH);
        for (let k = 0; k < 4; k++) for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) if (G(dx, fy - 1 - k, dz) === B.AIR && Math.hypot(dx, dz) < 4.3) S(dx, fy - 1 - k, dz, B.SNOW_BLOCK); // no floating igloos
        if (L.basement) { // a staircase down to a hidden room
          for (let k = 0; k < 9; k++) for (let h = 0; h < 3; h++) S(1 + k, fy - k + h, 0, B.AIR);
          for (let k = 0; k < 9; k++) S(1 + k, fy - k - 1, 0, B.STONE_BRICKS);
          for (let dz = -3; dz <= 3; dz++) for (let dx = 9; dx <= 17; dx++) for (let y = fy - 10; y <= fy - 5; y++) {
            const wall = dx === 9 || dx === 17 || Math.abs(dz) === 3 || y === fy - 10 || y === fy - 5;
            if (dx === 9 && dz === 0 && y > fy - 10 && y < fy - 6) { S(dx, y, dz, B.AIR); continue; }
            S(dx, y, dz, wall ? (H(dx, y, dz, 702) < 0.25 ? B.MOSSY_STONE_BRICKS : B.STONE_BRICKS) : B.AIR);
          }
          for (const cz of [-2, 2]) { for (let y = fy - 9; y <= fy - 7; y++) { S(15, y, cz, B.IRON_BARS); S(14, y, cz, B.IRON_BARS); } S(16, fy - 9, cz, B.COBWEB); }
          C(11, fy - 9, 2, 'igloo'); S(11, fy - 9, -2, B.TABLE); S(13, fy - 7, 0, B.TORCH);
        }
        break;
      }
      case 'swamp_hut': {
        const fy = L.y;
        for (const [px, pz] of [[-2, -3], [2, -3], [-2, 3], [2, 3]]) for (let y = fy - 1; y > 1; y--) { const g = G(px, y, pz); if (g !== B.AIR && g !== B.WATER && g !== B.TALL_GRASS && g !== B.LILY_PAD && g >= 0) break; S(px, y, pz, B.LOG); }
        for (let dz = -3; dz <= 3; dz++) for (let dx = -2; dx <= 2; dx++) {
          S(dx, fy, dz, B.SPRUCE_PLANKS);
          for (let y = fy + 1; y <= fy + 3; y++) { const wall = Math.abs(dx) === 2 || Math.abs(dz) === 3; S(dx, y, dz, wall ? ((y === fy + 2 && (dx === 0 || dz === 0)) ? B.FENCE : B.SPRUCE_PLANKS) : B.AIR); }
        }
        for (let dz = -4; dz <= 4; dz++) for (let dx = -3; dx <= 3; dx++) S(dx, fy + 4, dz, Math.abs(dx) === 3 || Math.abs(dz) === 4 ? B.SPRUCE_PLANKS : B.SPRUCE_PLANKS);
        S(0, fy + 1, -3, B.AIR); S(0, fy + 2, -3, B.AIR); S(-1, fy, -4, B.SPRUCE_PLANKS); S(0, fy, -4, B.SPRUCE_PLANKS); S(1, fy, -4, B.SPRUCE_PLANKS);
        S(1, fy + 1, 2, B.TABLE); S(-1, fy + 1, 2, B.RED_MUSHROOM);
        break;
      }
      case 'outpost': {
        const fy = y0;
        for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
          const corner = Math.abs(dx) === 3 && Math.abs(dz) === 3, wall = Math.abs(dx) === 3 || Math.abs(dz) === 3;
          for (let y = fy - 3; y <= fy; y++) if (G(dx, y, dz) === B.AIR || y === fy) S(dx, y, dz, B.COBBLE);
          for (let y = fy + 1; y <= fy + 19; y++) {
            const lvl = (y - fy) % 5 === 0;
            S(dx, y, dz, corner ? B.DARK_OAK_LOG : lvl ? B.DARK_OAK_PLANKS : wall ? ((y - fy) % 5 === 2 && (dx === 0 || dz === 0) ? B.AIR : B.BIRCH_PLANKS) : B.AIR);
          }
        }
        // a spiral of steps up the inside
        const ring = []; for (let i = -2; i <= 2; i++) ring.push([i, -2]); for (let i = -1; i <= 2; i++) ring.push([2, i]); for (let i = 1; i >= -2; i--) ring.push([i, 2]); for (let i = 1; i >= -1; i--) ring.push([-2, i]);
        for (let k = 0; k < 19; k++) { const [sx, sz] = ring[k % ring.length]; S(sx, fy + 1 + k, sz, B.DARK_OAK_PLANKS); const [nx, nz] = ring[(k + 1) % ring.length]; for (let h = 1; h <= 3; h++) if ((fy + 1 + k + h - fy) % 5 === 0) S(nx, fy + 1 + k + h, nz, B.AIR); }
        S(0, fy + 1, -3, B.AIR); S(0, fy + 2, -3, B.AIR);
        for (let dz = -5; dz <= 5; dz++) for (let dx = -5; dx <= 5; dx++) { S(dx, fy + 20, dz, B.DARK_OAK_PLANKS); if (Math.max(Math.abs(dx), Math.abs(dz)) === 5) S(dx, fy + 21, dz, B.FENCE); }
        for (const [ox, oz] of [[-5, -5], [5, -5], [-5, 5], [5, 5]]) for (let y = fy + 21; y <= fy + 24; y++) S(ox, y, oz, B.DARK_OAK_LOG);
        for (let dz = -5; dz <= 5; dz++) for (let dx = -5; dx <= 5; dx++) S(dx, fy + 25, dz, Math.max(Math.abs(dx), Math.abs(dz)) >= 4 ? B.DARK_OAK_PLANKS : B.AIR);
        S(0, fy + 20, 0, B.AIR); C(2, fy + 21, 2, 'outpost'); S(-2, fy + 22, -2, B.TORCH);
        break;
      }
      case 'shipwreck': {
        const fy = y0 + 1, wood = L.r < 0.5 ? B.SPRUCE_PLANKS : B.PLANKS, log = L.r < 0.5 ? B.SPRUCE_LOG : B.LOG, broken = L.r2;
        for (let a = -8; a <= 8; a++) {
          const half = Math.max(1, Math.round(2.6 * Math.sqrt(Math.max(0, 1 - Math.pow((a + 0.5) / 9, 2)))));
          for (let w = -half; w <= half; w++) for (let h = 0; h <= 4; h++) {
            if (H(a, h, w, 703) < broken * 0.35 && h > 1) continue; // rotted away
            const side = Math.abs(w) === half, floor = h === 0, deck = h === 3;
            const inner = !side && !floor && !deck;
            S(w, fy + h, a, inner ? (h > 3 ? B.AIR : B.WATER) : (h === 4 && !side) ? B.WATER : (h === 4 ? wood : wood));
          }
        }
        for (let y = fy + 4; y <= fy + 10; y++) if (H(0, y, 0, 704) > broken * 0.4) S(0, y, -2, log);
        for (let a = -7; a <= 7; a++) for (let w = -1; w <= 1; w++) for (let h = 1; h <= 2; h++) S(w, fy + h, a, a % 5 === 0 && h === 1 && w === 0 ? wood : B.WATER);
        C(0, fy + 1, -6, 'shipwreck_supply'); C(0, fy + 1, 6, 'shipwreck_treasure'); C(1, fy + 1, 0, 'shipwreck_supply');
        break;
      }
      case 'ruined_portal': {
        const fy = L.y + 1;
        for (let dz = -5; dz <= 5; dz++) for (let dx = -5; dx <= 5; dx++) {
          if (Math.hypot(dx, dz) > 4.5 + H(dx, 0, dz, 705) * 1.5) continue;
          const [px, pz] = at(dx, dz); let gy = -1; for (let y = fy + 4; y > fy - 6; y--) { const g = get(px, y, pz); if (g > 0 && g !== B.WATER && BLOCKS[g].solid) { gy = y; break; } }
          if (gy < 0) continue;
          const r = H(dx, 1, dz, 706); set(px, gy, pz, r < 0.55 ? B.NETHERRACK : r < 0.62 ? B.MAGMA_BLOCK : r < 0.64 ? B.GOLD_BLOCK : get(px, gy, pz));
          if (r > 0.92 && get(px, gy + 1, pz) === B.AIR) set(px, gy + 1, pz, B.NETHERRACK);
        }
        for (let h = 0; h < 5; h++) for (let w = -2; w <= 1; w++) {
          const edge = h === 0 || h === 4 || w === -2 || w === 1; if (!edge) continue;
          const r = H(w, h, 7, 707); if (r < 0.32) continue; // missing pieces
          S(w, fy + h, 0, r < 0.48 ? B.CRYING_OBSIDIAN : B.OBSIDIAN);
        }
        C(3, fy, 2, 'ruined_portal');
        break;
      }
    }
  }
  // ---------- per-chunk features ----------
  const chH = hash3i(ch.cx, 77, ch.cz, seed + 708);
  const mid = cols[8 * CS + 8];
  // dungeons: a cobblestone room with a spawner and chests, hidden in the rock
  for (let a = 0; a < 1; a++) {
    if (hash3i(ch.cx, 78 + a, ch.cz, seed + 709) > 0.5) continue;
    const lx = 4 + Math.floor(hash3i(ch.cx, 79 + a, ch.cz, seed) * 8), lz = 4 + Math.floor(hash3i(ch.cx, 80 + a, ch.cz, seed) * 8), col = cols[lz * CS + lx];
    const y = 6 + Math.floor(hash3i(ch.cx, 81 + a, ch.cz, seed) * Math.max(1, col.h - 16));
    let solid = 0; for (let k = 0; k < 9; k++) { const id = bl[idx3(lx + (k % 3) * 2 - 2, y + (k > 5 ? 3 : -1), lz + Math.floor(k / 3) * 2 - 2)]; if (IS_SOLID[id]) solid++; }
    if (solid < 7) continue;
    let holes = 0; for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) for (let yy = y; yy <= y + 2; yy++) if ((Math.abs(dx) === 3 || Math.abs(dz) === 3) && bl[idx3(lx + dx, yy, lz + dz)] === B.AIR) holes++;
    if (holes < 1 || holes > 8) continue; // like Minecraft: only where a cave opens into the room
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) for (let yy = y - 1; yy <= y + 3; yy++) {
      const wall = Math.abs(dx) === 3 || Math.abs(dz) === 3 || yy === y - 1 || yy === y + 3, i = idx3(lx + dx, yy, lz + dz);
      if (wall) { if (bl[i] !== B.AIR || yy === y - 1) bl[i] = yy === y - 1 && hash3i(bx + lx + dx, yy, bz + lz + dz, seed + 710) < 0.5 ? B.MOSSY_COBBLE : B.COBBLE; }
      else bl[i] = B.AIR;
    }
    const r = hash3i(ch.cx, 82 + a, ch.cz, seed), type = r < 0.5 ? 'zombie' : r < 0.75 ? 'skeleton' : 'spider';
    bl[idx3(lx, y, lz)] = B.SPAWNER; (ch.spawners || (ch.spawners = [])).push([bx + lx, y, bz + lz, type]);
    for (let k = 0; k < 1 + (r > 0.6 ? 1 : 0); k++) { const cx = bx + lx + (k ? -2 : 2), cz = bz + lz + (k ? 2 : -2); bl[idx3(cx - bx, y, cz - bz)] = B.CHEST; this.lootTags.set(cx + ',' + y + ',' + cz, 'dungeon'); }
  }
  // desert wells
  if (mid.biome === 'desert' && chH < 0.003 && mid.h > SEA) {
    const y = mid.h;
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) { bl[idx3(8 + dx, y, 8 + dz)] = Math.abs(dx) <= 1 && Math.abs(dz) <= 1 && !(dx || dz) ? B.WATER : B.SANDSTONE; if (Math.max(Math.abs(dx), Math.abs(dz)) === 2 || (dx && dz)) bl[idx3(8 + dx, y, 8 + dz)] = B.SANDSTONE; }
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) bl[idx3(8 + dx, y, 8 + dz)] = B.WATER;
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) for (let k = 1; k <= 2; k++) bl[idx3(8 + dx, y + k, 8 + dz)] = B.SANDSTONE;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) bl[idx3(8 + dx, y + 3, 8 + dz)] = B.SANDSTONE;
  }
  // fossils: bone-block spines and ribs buried under deserts and swamps
  if ((mid.biome === 'desert' || mid.biome === 'swamp') && chH > 0.984) {
    const y = Math.max(10, mid.h - 15 - Math.floor(hash3i(ch.cx, 83, ch.cz, seed) * 8)), coal = hash3i(ch.cx, 84, ch.cz, seed) < 0.3;
    for (let k = 2; k <= 13; k++) {
      bl[idx3(k, y, 8)] = coal && k % 3 === 0 ? B.COAL_ORE : B.BONE_BLOCK;
      if (k % 2 === 0 && k > 3 && k < 12) for (let a = 0; a < 6; a++) { const yy = y + Math.round(Math.sin(a / 5 * Math.PI) * 3), dz = Math.round(Math.cos(a / 5 * Math.PI) * 3); bl[idx3(k, yy, 8 + dz)] = B.BONE_BLOCK; }
    }
  }
};
{ const gs = World.prototype.genStructures; World.prototype.genStructures = function (ch, cols) { this.genOStructs(ch, cols); gs.call(this, ch, cols); }; }

// ---------- the mobs that live there ----------
Object.assign(MOB_TYPES, {
  husk: { hp: 20, hw: 0.3, h: 1.95, speed: 2.4, hostile: true, dmg: 3 },
  stray: { hp: 20, hw: 0.3, h: 1.99, speed: 2.4, hostile: true, burns: true, ranged: true },
  pillager: { hp: 24, hw: 0.3, h: 1.95, speed: 2.8, hostile: true, ranged: true, arrowDmg: 4 },
  witch: { hp: 26, hw: 0.3, h: 1.95, speed: 2.2, hostile: true, ranged: true },
  mooshroom: { hp: 10, hw: 0.45, h: 1.4, speed: 1.2, hostile: false },
});
MOB_LIST.push('husk', 'stray', 'pillager', 'witch', 'mooshroom');
Object.assign(HURT_SOUND, { husk: 'zombieHurt', stray: 'skeletonHurt', pillager: 'piglinHurt', witch: 'witchHurt', mooshroom: 'cowHurt' });
Object.assign(IDLE_SOUND, { husk: 'zombie', stray: 'skeleton', pillager: 'pillager', witch: 'witch' });
Object.assign(MOB_XP, { husk: 5, stray: 5, pillager: 5, witch: 5, mooshroom: [1, 3] });
MOB_TYPES.mooshroom.render = function (cam) {
  const out = MOB_TYPES.cow.render.call(this, cam);
  for (const p of out) if (p.color[0] < 0.5 && p.color[0] > 0.2) p.color = [0.62, 0.1, 0.08];
  const P = this.pos, yaw = this.bodyYaw;
  for (const [ox, oz] of [[0.15, 0.2], [-0.2, -0.3], [0.1, -0.15]]) { const q = rotY([ox, 1.12, oz], yaw); out.push({ m: M4.model(P[0] + q[0] - cam[0], P[1] + q[1] - cam[1], P[2] + q[2] - cam[2], yaw, 0, 0.22, 0.14, 0.22, 0, -0.5, 0), color: [0.85, 0.1, 0.1], tex: [3, 2, 3] }); }
  return out;
};
const PERSON = (skin, coat, legs, extra) => function (cam) {
  const P = this.pos, yaw = this.bodyYaw, sw = Math.sin(this.walk * 5) * 0.7 * Math.min(1, Math.hypot(this.vel[0], this.vel[2]) / 1.5), out = [];
  const death = this.dead ? Math.min(1, this.deathT * 3) * 0.9 : 0;
  const part = (off, size, rx, pivot, color, ex) => { const q = rotY(off, yaw); out.push(Object.assign({ m: M4.model(P[0] + q[0] - cam[0], P[1] + q[1] - cam[1] - death * 0.4, P[2] + q[2] - cam[2], yaw, rx, size[0], size[1], size[2], pivot[0], pivot[1], pivot[2]), color }, ex || {})); };
  const aim = this.T.ranged && this.shootCd < 0.8 ? -Math.PI / 2 : 0;
  part([0, 1.5, 0], [0.5, 0.55, 0.5], 0, [0, -0.5, 0], skin, { face: 5, color2: [0.1, 0.1, 0.1] });
  part([0, 1.68, 0.3], [0.12, 0.22, 0.12], 0, [0, 0.5, 0], skin.map((c) => c * 0.9));
  part([0, 1.5, 0], [0.5, 0.75, 0.28], 0, [0, 0.5, 0], coat, { tex: [8, 12, 4] });
  part([-0.37, 1.45, 0], [0.24, 0.75, 0.24], aim + sw * 0.4, [0, 0.5, 0], coat.map((c) => c * 0.9), { tex: [4, 12, 4] });
  part([0.37, 1.45, 0], [0.24, 0.75, 0.24], aim - sw * 0.4, [0, 0.5, 0], coat.map((c) => c * 0.9), { tex: [4, 12, 4] });
  part([-0.125, 0.75, 0], [0.25, 0.75, 0.25], sw, [0, 0.5, 0], legs, { tex: [4, 12, 4] });
  part([0.125, 0.75, 0], [0.25, 0.75, 0.25], -sw, [0, 0.5, 0], legs, { tex: [4, 12, 4] });
  if (extra) extra.call(this, part, aim);
  return out;
};
MOB_TYPES.pillager.render = PERSON([0.58, 0.58, 0.6], [0.24, 0.26, 0.3], [0.18, 0.18, 0.22], function (part, aim) { if (aim) part([0, 1.45, 0.8], [0.7, 0.08, 0.1], 0, [0, 0, 0], [0.4, 0.3, 0.2]); });
MOB_TYPES.witch.render = PERSON([0.62, 0.52, 0.46], [0.24, 0.12, 0.3], [0.2, 0.1, 0.25], function (part) { part([0, 1.97, 0], [0.7, 0.08, 0.7], 0, [0, -0.5, 0], [0.12, 0.12, 0.1]); part([0, 2.05, 0], [0.42, 0.3, 0.42], 0, [0, -0.5, 0], [0.12, 0.12, 0.1]); part([0, 2.3, 0], [0.22, 0.3, 0.22], -0.2, [0, -0.5, 0], [0.12, 0.12, 0.1]); part([0, 1.15, 0.2], [0.62, 0.24, 0.24], 0, [0, 0, 0], [0.24, 0.12, 0.3]); });
MOB_TYPES.husk.render = PERSON([0.55, 0.48, 0.32], [0.45, 0.38, 0.24], [0.36, 0.3, 0.2], null);
MOB_TYPES.stray.render = function (cam) {
  const T = this.T; this.type = 'skeleton'; this.T = MOB_TYPES.skeleton; let out; try { out = this.parts(cam); } finally { this.type = 'stray'; this.T = T; }
  for (const p of out) p.color = [p.color[0] * 0.8, p.color[1] * 0.9, Math.min(1, p.color[2] * 1.15)];
  return out;
};
// witches throw splash potions instead of shooting
MOB_TYPES.witch.shoot = function (player, eye) {
  const kinds = ['harm', 'poison', 'slow'], kind = player.slowT > 0 ? (Math.random() < 0.5 ? 'harm' : 'poison') : kinds[Math.floor(Math.random() * 3)];
  const tgt = [player.pos[0] + player.vel[0] * 0.5 - eye[0], player.pos[1] + 0.8 - eye[1], player.pos[2] + player.vel[2] * 0.5 - eye[2]], d = Math.hypot(tgt[0], tgt[2]) || 1, sp = 12, t = d / sp;
  const th = new Thrown('potion', [eye[0], eye[1], eye[2]], [tgt[0] / t, tgt[1] / t + 6 * t, tgt[2] / t]); th.effect = kind; th.grav = 12; Game.thrown.push(th);
  AUDIO.play('witchThrow', this.pos); this.shootCd = 2.5 + Math.random() * 1.5;
};

Object.assign(Game, {
  spawnOStructs() {
    const p = this.player, w = this.world; this.structsDone = this.structsDone || new Set();
    for (const L of w.ostructsNear(p.pos[0], p.pos[2])) {
      if (!L.mobs.length || this.structsDone.has(L.id) || Math.hypot(L.x - p.pos[0], L.z - p.pos[2]) > 64) continue;
      const ch = w.getChunk(Math.floor(L.x / CS), Math.floor(L.z / CS)); if (!ch || ch.state < 2) continue;
      this.structsDone.add(L.id);
      for (const [type, x, y, z] of L.mobs) { const yy = y !== null ? y : w.surfaceY(x, z) + 1; if (yy <= 0) continue; const m = new Mob(type, [x + 0.5, yy, z + 0.5]); m.persist = true; m.home = [x, z]; this.mobs.push(m); }
    }
  },
  // monster spawners in dungeons keep making their mob while you're close
  spawnDungeons(anchors) {
    this.dgT = (this.dgT || 0) - 1.2; if (this.dgT > 0) return; this.dgT = 5 + Math.random() * 3;
    const w = this.world;
    for (const a of anchors) {
      const cx = Math.floor(a[0] / CS), cz = Math.floor(a[2] / CS);
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const ch = w.getChunk(cx + dx, cz + dz); if (!ch || !ch.spawners) continue;
        for (const [x, y, z, type] of ch.spawners) {
          if (Math.hypot(x - a[0], y - a[1], z - a[2]) > 16 || w.getBlock(x, y, z) !== B.SPAWNER) continue;
          const near = this.mobs.filter((m) => m.type === type && !m.dead && Math.hypot(m.pos[0] - x, m.pos[2] - z) < 9).length;
          for (let k = 0; k < 1 + Math.floor(Math.random() * 2) && near + k < 6; k++) { const sx = x + (Math.random() - 0.5) * 4, sz = z + (Math.random() - 0.5) * 4; if (!w.isSolid(Math.floor(sx), y, Math.floor(sz)) && !w.isSolid(Math.floor(sx), y + 1, Math.floor(sz))) this.mobs.push(new Mob(type, [sx, y, sz])); }
        }
      }
    }
  },
  // the desert pyramid's TNT and the jungle temple's dart trap
  checkTraps(dt) {
    this.trapT = (this.trapT || 0) - dt; if (this.trapT > 0) return; this.trapT = 0.15;
    const p = this.player, w = this.world; if (p.dead || this.dim !== 'overworld') return;
    const f = [Math.floor(p.pos[0]), Math.floor(p.pos[1] + 0.05), Math.floor(p.pos[2])];
    if (w.getBlock(f[0], f[1], f[2]) !== B.PRESSURE_PLATE) { this.onPlate = false; return; }
    if (this.onPlate) return; this.onPlate = true; AUDIO.play('click', p.pos);
    for (const L of w.ostructsNear(p.pos[0], p.pos[2])) {
      if (L.type === 'desert_pyramid' && L.trap[0] === f[0] && L.trap[2] === f[2] && Math.abs(L.trap[1] - f[1]) < 2) {
        for (const [x, y, z] of L.tnt) if (w.getBlock(x, y, z) === B.TNT) { this.setBlockNet(x, y, z, B.AIR); this.primeTNT(x, y, z, 4); }
        AUDIO.play('ignite', p.pos);
      }
      if (L.type === 'jungle_temple' && Math.hypot(f[0] - L.x, f[2] - L.z) < 12 && f[1] < L.y) {
        const from = [f[0] + 0.5 + 5, f[1] + 1.2, f[2] + 0.5]; this.fireArrow(from, [(p.pos[0] - from[0]) * 4, 1, (p.pos[2] - from[2]) * 4], 'mob', 4); AUDIO.play('bow', from);
      }
    }
  },
});
