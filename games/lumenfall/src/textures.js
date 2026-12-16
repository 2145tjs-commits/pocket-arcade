'use strict';
// Procedural 16x16 pixel-art textures. Every tile becomes one layer of a WebGL2 texture array.
// Opaque tiles store smoothness in alpha (≥0.9 = metallic); cutout tiles use alpha for coverage.
const TEX = { size: 16, layers: [], names: [] };

function addTile(name, fn, seed) {
  const S = 16, data = new Uint8Array(S * S * 4), rnd = mulberry32(hashString(name) ^ (seed || 0));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const c = fn(x, y, rnd());
    const i = (y * S + x) * 4;
    data[i] = clamp(c[0], 0, 255); data[i + 1] = clamp(c[1], 0, 255); data[i + 2] = clamp(c[2], 0, 255);
    data[i + 3] = c.length > 3 ? clamp(c[3], 0, 255) : 255;
  }
  TILE[name] = TEX.layers.length; TEX.layers.push(data); TEX.names.push(name);
  return data;
}
const col = (r, g, b, a = 255) => [r, g, b, a];
const shade = (c, f, a) => [c[0] * f, c[1] * f, c[2] * f, a === undefined ? 255 : a];
const S8 = s => s * 255; // smoothness → alpha

function genTextures() {
  const noiseT = new Noise(1337);
  const vn = (x, y, s, o = 0) => noiseT.n2(x / s + o, y / s + o * 1.7);

  addTile('dirt', (x, y, r) => { const f = 0.8 + r * 0.25 + (r > 0.92 ? -0.25 : 0); return shade([134, 96, 67], f, S8(0.05)); });
  addTile('grass_top', (x, y, r) => { const f = 0.62 + r * 0.22 + vn(x, y, 3) * 0.15; return [255 * f, 255 * f, 255 * f, S8(0.12)]; });
  addTile('grass_side', (x, y, r) => {
    const edge = 3 + Math.floor(hash3i(x, 0, 0, 7) * 3);
    if (y < edge) { const f = 0.75 + r * 0.25; return [88 * f, 148 * f, 52 * f, S8(0.1)]; }
    const f = 0.8 + r * 0.25 + (r > 0.92 ? -0.25 : 0); return shade([134, 96, 67], f, S8(0.05));
  });
  addTile('stone', (x, y, r) => {
    const n = vn(x, y, 4) * 0.5 + vn(x, y, 2, 3) * 0.3;
    const f = 0.78 + n * 0.3 + r * 0.08; return [125 * f, 125 * f, 128 * f, S8(0.28)];
  });
  const cell = (x, y, sx, sy, seed) => { // voronoi distance for cobble/gravel
    let d1 = 9, d2 = 9;
    for (let i = 0; i < 9; i++) {
      const px = hash3i(i, 1, seed, 3) * 16, py = hash3i(i, 2, seed, 3) * 16;
      for (const ox of [-16, 0, 16]) for (const oy of [-16, 0, 16]) {
        const d = Math.hypot((x + 0.5 - px - ox) / sx, (y + 0.5 - py - oy) / sy);
        if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
      }
    } return d2 - d1;
  };
  addTile('cobble', (x, y, r) => {
    const e = cell(x, y, 1, 1, 11), f = e < 0.9 ? 0.45 + r * 0.1 : 0.75 + r * 0.25 + Math.min(e, 4) * 0.03;
    return [128 * f, 128 * f, 128 * f, S8(e < 0.9 ? 0.05 : 0.3)];
  });
  addTile('sand', (x, y, r) => { const f = 0.88 + r * 0.14 + vn(x, y, 3) * 0.05; return [219 * f, 207 * f, 163 * f, S8(0.06)]; });
  addTile('sandstone', (x, y, r) => { const band = (y % 5 === 0) ? 0.85 : 1; const f = (0.9 + r * 0.1) * band; return [216 * f, 202 * f, 155 * f, S8(0.15)]; });
  addTile('sandstone_top', (x, y, r) => { const f = 0.92 + r * 0.08; return [222 * f, 208 * f, 162 * f, S8(0.15)]; });
  addTile('gravel', (x, y, r) => { const e = cell(x, y, 0.7, 0.7, 23); const f = e < 0.5 ? 0.5 : 0.7 + r * 0.35; const t = hash3i(Math.floor(x / 3), Math.floor(y / 3), 0, 5); return [(120 + t * 20) * f, (114 + t * 10) * f, 110 * f, S8(0.2)]; });
  addTile('clay', (x, y, r) => { const f = 0.92 + r * 0.06 + vn(x, y, 5) * 0.05; return [160 * f, 166 * f, 179 * f, S8(0.35)]; });
  addTile('bricks', (x, y, r) => {
    const row = Math.floor(y / 4), off = (row % 2) * 4, mortar = (y % 4 === 3) || ((x + off) % 8 === 7);
    if (mortar) return shade([170, 165, 155], 0.85 + r * 0.1, S8(0.1));
    const f = 0.82 + r * 0.2 + hash3i(Math.floor((x + off) / 8), row, 0, 9) * 0.12; return [150 * f, 74 * f, 58 * f, S8(0.25)];
  });
  addTile('log_side', (x, y, r) => {
    const stripe = Math.sin(x * 1.9 + hash3i(x, 0, 0, 1) * 3) * 0.5 + 0.5;
    const f = 0.62 + stripe * 0.25 + r * 0.12; return [104 * f, 80 * f, 48 * f, S8(0.1)];
  });
  addTile('log_top', (x, y, r) => {
    const d = Math.hypot(x - 7.5, y - 7.5); if (d > 7) return shade([104, 80, 48], 0.65 + r * 0.15, S8(0.1));
    const ring = Math.sin(d * 2.4) * 0.5 + 0.5, f = 0.8 + ring * 0.15 + r * 0.06; return [176 * f, 140 * f, 86 * f, S8(0.18)];
  });
  addTile('birch_side', (x, y, r) => {
    const mark = hash3i(Math.floor(x / 3), Math.floor(y / 2), 0, 77) > 0.82;
    if (mark) return shade([40, 40, 38], 0.8 + r * 0.3, S8(0.1));
    const f = 0.88 + r * 0.12; return [216 * f, 214 * f, 204 * f, S8(0.22)];
  });
  addTile('birch_top', (x, y, r) => {
    const d = Math.hypot(x - 7.5, y - 7.5); if (d > 7) return shade([216, 214, 204], 0.85 + r * 0.1, S8(0.2));
    const ring = Math.sin(d * 2.4) * 0.5 + 0.5, f = 0.82 + ring * 0.12 + r * 0.06; return [196 * f, 172 * f, 120 * f, S8(0.18)];
  });
  addTile('planks', (x, y, r) => {
    const board = Math.floor(y / 4), seam = y % 4 === 3 || ((x + board * 5) % 16 === 0);
    const grain = Math.sin(x * 0.7 + board * 3 + hash3i(y, board, 0, 4) * 2) * 0.06;
    const f = seam ? 0.62 : 0.88 + grain + r * 0.08 + hash3i(board, 0, 0, 3) * 0.08;
    return [162 * f, 130 * f, 78 * f, S8(seam ? 0.05 : 0.22)];
  });
  const stoneBase = (x, y, r) => { const n = vn(x, y, 4) * 0.5 + vn(x, y, 2, 3) * 0.3; const f = 0.78 + n * 0.3 + r * 0.08; return [125 * f, 125 * f, 128 * f, S8(0.28)]; };
  const oreSpot = (x, y, seed) => { const e = cell(x, y, 0.55, 0.55, seed); return e > 1.0 && hash3i(Math.floor(x / 4), Math.floor(y / 4), seed, 2) > 0.35; };
  addTile('coal_ore', (x, y, r) => oreSpot(x, y, 41) ? shade([38, 38, 40], 0.8 + r * 0.4, S8(0.5)) : stoneBase(x, y, r));
  addTile('iron_ore', (x, y, r) => oreSpot(x, y, 53) ? shade([216, 175, 147], 0.8 + r * 0.25, S8(0.95)) : stoneBase(x, y, r));
  addTile('bedrock', (x, y, r) => { const f = r < 0.4 ? 0.25 : 0.4 + r * 0.4; return [90 * f, 90 * f, 92 * f, S8(0.1)]; });
  addTile('snow', (x, y, r) => { const f = 0.94 + r * 0.06; return [246 * f, 250 * f, 255 * f, S8(0.45)]; });
  addTile('snow_side', (x, y, r) => {
    const edge = 3 + Math.floor(hash3i(x, 0, 0, 9) * 3);
    if (y < edge) { const f = 0.94 + r * 0.06; return [246 * f, 250 * f, 255 * f, S8(0.45)]; }
    const f = 0.8 + r * 0.25; return shade([134, 96, 67], f, S8(0.05));
  });
  addTile('leaves', (x, y, r) => {
    const hole = hash3i(x, y, 0, 31) < 0.22; const f = 0.45 + r * 0.35 + vn(x, y, 2) * 0.2;
    return [255 * f, 255 * f, 255 * f, hole ? 0 : 255];
  });
  addTile('birch_leaves', (x, y, r) => {
    const hole = hash3i(x, y, 0, 37) < 0.22; const f = 0.62 + r * 0.3 + vn(x, y, 2, 5) * 0.15;
    return [255 * f, 255 * f, 240 * f, hole ? 0 : 255];
  });
  addTile('glass', (x, y, r) => {
    const border = x === 0 || y === 0 || x === 15 || y === 15;
    const streak = (x - y === 4 || x - y === 5 || x - y === -7) && x > 2 && x < 13;
    if (border) return [210, 228, 232, 255]; if (streak) return [235, 245, 248, 255]; return [0, 0, 0, 0];
  });
  addTile('torch', (x, y, r) => {
    if (x >= 7 && x <= 8 && y >= 6) return shade([118, 88, 50], 0.8 + r * 0.3);
    if (x >= 7 && x <= 8 && y >= 4 && y < 6) return [255, 236, 140, 255];
    if (x >= 6 && x <= 9 && y >= 3 && y < 7 && r > 0.4) return [255, 190, 70, 255];
    return [0, 0, 0, 0];
  });
  addTile('tall_grass', (x, y, r) => {
    const blade = hash3i(x, 0, 0, 13); const top = 2 + blade * 10;
    const on = y > top && (hash3i(x, Math.floor(y / 3), 0, 17) > 0.3) && x > 0 && x < 15;
    const f = 0.5 + (y / 16) * -0.15 + r * 0.25 + 0.3; return on ? [255 * f, 255 * f, 255 * f, 255] : [0, 0, 0, 0];
  });
  addTile('flower', (x, y, r) => {
    const d = Math.hypot(x - 7.5, y - 5); if (d < 3.2) return d < 1.2 ? [40, 30, 20, 255] : shade([214, 38, 32], 0.85 + r * 0.2);
    if (x >= 7 && x <= 8 && y > 7) return shade([60, 130, 40], 0.8 + r * 0.3);
    if ((x === 9 || x === 10) && y === 11) return [70, 150, 50, 255];
    return [0, 0, 0, 0];
  });
  addTile('table_top', (x, y, r) => {
    const frame = x === 0 || y === 0 || x === 15 || y === 15 || x === 1 || y === 1 || x === 14 || y === 14;
    const grid = (x === 7 || x === 8 || y === 7 || y === 8) && !frame;
    const f = frame ? 0.6 + r * 0.1 : grid ? 0.55 : 0.92 + r * 0.08; return [162 * f, 130 * f, 78 * f, S8(0.2)];
  });
  addTile('table_side', (x, y, r) => {
    if (y < 3) return shade([110, 82, 52], 0.8 + r * 0.2, S8(0.2));
    const saw = y > 5 && y < 9 && x > 2 && x < 9, handle = x > 9 && x < 13 && y > 5 && y < 12;
    if (saw) return shade([170, 170, 175], 0.9 + r * 0.1, S8(0.9)); if (handle) return shade([90, 60, 40], 0.9);
    const board = Math.floor(y / 4); const f = (y % 4 === 3 ? 0.62 : 0.88 + r * 0.08); return [162 * f, 130 * f, 78 * f, S8(0.2)];
  });
  addTile('furnace_top', (x, y, r) => { const f = 0.8 + r * 0.15 + vn(x, y, 3) * 0.05; return [120 * f, 120 * f, 122 * f, S8(0.3)]; });
  addTile('furnace_front', (x, y, r) => {
    const hole = x > 3 && x < 12 && y > 7 && y < 13;
    if (hole) { const glow = y > 10 ? 1 : 0.05; return [255 * glow, 130 * glow, 40 * glow, S8(0.05)]; }
    const e = cell(x, y, 1.2, 1, 61); const f = e < 0.7 ? 0.5 : 0.75 + r * 0.2; return [125 * f, 125 * f, 126 * f, S8(0.25)];
  });

  // ---------- more blocks ----------
  addTile('diamond_ore', (x, y, r) => oreSpot(x, y, 67) ? shade([92, 232, 226], 0.8 + r * 0.3, S8(0.95)) : stoneBase(x, y, r));
  addTile('stone_bricks', (x, y, r) => {
    const row = Math.floor(y / 8), off = (row % 2) * 8, mortar = y % 8 === 7 || (x + off) % 16 === 15;
    if (mortar) return shade([92, 92, 94], 0.8 + r * 0.1, S8(0.1));
    const edge = y % 8 === 0 || (x + off) % 16 === 0 ? 1.12 : 1; const f = (0.82 + r * 0.12 + vn(x, y, 3) * 0.1) * edge; return [124 * f, 124 * f, 127 * f, S8(0.3)];
  });
  addTile('mossy_cobble', (x, y, r) => {
    const e = cell(x, y, 1, 1, 11), moss = vn(x, y, 3, 9) > 0.1 || (e < 0.9 && r > 0.5);
    const f = e < 0.9 ? 0.45 + r * 0.1 : 0.75 + r * 0.25 + Math.min(e, 4) * 0.03;
    return moss ? [72 * f, 112 * f, 52 * f, S8(0.1)] : [128 * f, 128 * f, 128 * f, S8(e < 0.9 ? 0.05 : 0.3)];
  });
  const metalBlock = (c, sm) => (x, y, r) => { const edge = x === 0 || y === 0 || x === 15 || y === 15; const hl = edge ? 0.72 : 0.92 + (x + y) / 64 + r * 0.05; return [c[0] * hl, c[1] * hl, c[2] * hl, S8(sm)]; };
  addTile('iron_block', metalBlock([220, 220, 222], 0.93));
  addTile('diamond_block', metalBlock([110, 232, 222], 0.95));
  addTile('coal_block', (x, y, r) => { const f = 0.7 + r * 0.5; return [24 * f, 24 * f, 26 * f, S8(0.45)]; });
  addTile('bookshelf', (x, y, r) => {
    if (y < 1 || y > 14 || y === 7 || y === 8) return shade([162, 130, 78], y === 7 || y === 8 ? 0.7 : 0.88 + r * 0.08, S8(0.2));
    const book = Math.floor(x / 2 + (y > 8 ? 3 : 0)), hues = [[150, 40, 40], [40, 80, 140], [50, 110, 60], [170, 140, 60], [110, 60, 120], [70, 50, 40]];
    const c = hues[hash3i(book, y > 8 ? 1 : 0, 0, 5) * 6 | 0]; const gap = x % 2 === 1 && hash3i(book, y, 0, 6) > 0.6;
    return gap ? [30, 22, 16, 255] : shade(c, 0.85 + (y % 7 === 2 ? 0.25 : 0) + r * 0.1, S8(0.15));
  });
  const wool = (c) => (x, y, r) => { const f = 0.88 + r * 0.1 + Math.sin((x + y) * 1.3) * 0.03 + vn(x, y, 2) * 0.05; return [c[0] * f, c[1] * f, c[2] * f, S8(0.02)]; };
  addTile('wool', wool([232, 232, 228])); addTile('red_wool', wool([168, 38, 36])); addTile('black_wool', wool([30, 28, 32]));
  addTile('tnt_side', (x, y, r) => {
    if (y >= 6 && y <= 9) { const letter = [[1, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 1, 0, 1, 0], [0, 1, 0, 0, 1, 1, 0, 1, 0, 0, 1, 0, 0, 0, 0]]; return (y === 6 || y === 9) ? [230, 230, 224, 255] : (x > 1 && x < 14 && ((x - 2) % 4 !== 3) && (y === 7 ? x % 4 !== 0 : (x - 2) % 4 === 1)) ? [30, 30, 30, 255] : [236, 236, 230, 255]; }
    const stick = Math.floor(x / 4); return shade([196, 46, 36], (x % 4 === 3 ? 0.7 : 0.95) + r * 0.08, S8(0.1));
  });
  addTile('tnt_top', (x, y, r) => { const d = Math.hypot((x % 8) - 3.5, (y % 8) - 3.5); return d < 1.2 ? [40, 34, 30, 255] : shade([196, 46, 36], d < 3.4 ? 0.95 + r * 0.08 : 0.7, S8(0.1)); });
  addTile('tnt_bottom', (x, y, r) => shade([180, 44, 34], 0.8 + r * 0.15, S8(0.1)));
  addTile('glowstone', (x, y, r) => { const e = cell(x, y, 0.8, 0.8, 71); const f = e < 0.5 ? 0.55 : 0.85 + r * 0.25; return [255 * f, 214 * f, 120 * f, S8(0.3)]; });
  addTile('birch_planks', (x, y, r) => {
    const board = Math.floor(y / 4), seam = y % 4 === 3 || ((x + board * 5) % 16 === 0);
    const f = seam ? 0.7 : 0.92 + Math.sin(x * 0.6 + board * 2) * 0.04 + r * 0.06; return [214 * f, 196 * f, 142 * f, S8(seam ? 0.05 : 0.22)];
  });
  const pumpkinSide = (x, y, r) => { const rib = Math.abs(((x + 0.5) % 4) - 2) / 2; const f = 0.72 + rib * 0.3 + r * 0.06; return [226 * f, 128 * f, 28 * f, S8(0.3)]; };
  addTile('pumpkin_side', pumpkinSide);
  addTile('pumpkin_top', (x, y, r) => { if (x >= 7 && x <= 8 && y >= 6 && y <= 9) return shade([90, 70, 34], 0.9 + r * 0.1); const d = Math.hypot(x - 7.5, y - 7.5); const f = 0.78 + Math.sin(Math.atan2(y - 7.5, x - 7.5) * 8) * 0.08 + r * 0.06 - d * 0.01; return [222 * f, 126 * f, 28 * f, S8(0.3)]; });
  addTile('jack_side', (x, y, r) => {
    const eye = (y >= 4 && y <= 6) && ((x >= 3 && x <= 5) || (x >= 10 && x <= 12)) && (y - 4 <= (x <= 5 ? x - 3 : 12 - x) + 1);
    const mouth = (y >= 9 && y <= 11) && x >= 3 && x <= 12 && !(y === 9 && (x === 5 || x === 10)) && !(y === 11 && (x === 7 || x === 8));
    return eye || mouth ? [255, 220 - r * 40, 90, 255] : pumpkinSide(x, y, r);
  });
  addTile('cactus_side', (x, y, r) => { const rib = x % 4 === 1; const spine = rib && y % 4 === 2; const f = (rib ? 1.05 : 0.8) + r * 0.08; return spine ? [230, 230, 200, 255] : [60 * f, 128 * f, 50 * f, S8(0.2)]; });
  addTile('cactus_top', (x, y, r) => { const ring = Math.hypot(x - 7.5, y - 7.5); const f = ring > 6.5 ? 0.75 : 0.95 + r * 0.06; return [84 * f, 150 * f, 66 * f, S8(0.2)]; });

  // ---------- ore layers, deepslate ----------
  const deepBase = (x, y, r) => { const st = vn(x * 0.4, y * 2.2, 3) * 0.25, f = 0.62 + st + r * 0.08 + vn(x, y, 4) * 0.1; return [72 * f, 72 * f, 78 * f, S8(0.3)]; };
  addTile('deepslate', deepBase);
  addTile('deepslate_top', (x, y, r) => { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); const f = (d > 6.5 ? 0.75 : 0.9) + r * 0.08 + vn(x, y, 3) * 0.1; return [74 * f, 74 * f, 80 * f, S8(0.3)]; });
  addTile('cobbled_deepslate', (x, y, r) => { const e = cell(x, y, 1, 1, 81); const f = e < 0.9 ? 0.4 + r * 0.1 : 0.62 + r * 0.22 + Math.min(e, 4) * 0.03; return [70 * f, 70 * f, 76 * f, S8(e < 0.9 ? 0.05 : 0.28)]; });
  addTile('tuff', (x, y, r) => { const f = 0.75 + vn(x, y, 3) * 0.2 + r * 0.12; return [108 * f, 110 * f, 100 * f, S8(0.2)]; });
  addTile('calcite', (x, y, r) => { const f = 0.88 + vn(x, y, 3) * 0.1 + r * 0.06; return [222 * f, 224 * f, 220 * f, S8(0.4)]; });
  const ores = { copper: [[206, 112, 76], 91], gold: [[252, 222, 80], 92], redstone: [[230, 24, 20], 93], lapis: [[40, 80, 200], 94], emerald: [[60, 220, 110], 95], coal: [[38, 38, 40], 41], iron: [[216, 175, 147], 53], diamond: [[92, 232, 226], 67] };
  for (const k of ['copper', 'gold', 'redstone', 'lapis', 'emerald']) { const [c, sd] = ores[k]; addTile(k + '_ore', (x, y, r) => oreSpot(x, y, sd) ? shade(c, 0.8 + r * 0.3, S8(0.9)) : stoneBase(x, y, r)); }
  for (const k of ['coal', 'iron', 'copper', 'gold', 'redstone', 'lapis', 'diamond']) { const [c, sd] = ores[k]; addTile('deepslate_' + k, (x, y, r) => oreSpot(x, y, sd) ? shade(c, 0.78 + r * 0.3, S8(0.9)) : deepBase(x, y, r)); }
  addTile('gold_block', metalBlock([250, 216, 72], 0.95)); addTile('copper_block', metalBlock([216, 120, 84], 0.8));
  addTile('redstone_block', metalBlock([190, 20, 14], 0.5)); addTile('lapis_block', metalBlock([36, 74, 190], 0.5)); addTile('emerald_block', metalBlock([50, 210, 100], 0.9));
  addTile('lava', (x, y, r) => { const n = vn(x * 0.7, y * 0.7, 4) * 0.5 + vn(x, y, 2) * 0.3; const f = 0.75 + n * 0.5 + r * 0.05; return [255 * f, 120 * f * f, 20 * f * f, S8(0.6)]; });
  addTile('obsidian', (x, y, r) => { const n = vn(x, y, 3); const f = 0.55 + n * 0.35 + r * 0.1; return [26 * f, 16 * f, 42 * f, S8(0.9)]; });
  addTile('chest_side', (x, y, r) => { if (y === 0 || y === 15 || x === 0 || x === 15 || y === 5) return shade([70, 46, 20], 0.9 + r * 0.1); if (y >= 4 && y <= 7 && x >= 7 && x <= 8) return shade([200, 200, 205], 1.1); const f = 0.85 + Math.sin(y * 1.7) * 0.06 + r * 0.08; return [160 * f, 108 * f, 46 * f, S8(0.25)]; });
  addTile('chest_top', (x, y, r) => { if (y === 0 || y === 15 || x === 0 || x === 15) return shade([70, 46, 20], 0.9 + r * 0.1); const f = 0.85 + Math.sin(x * 1.7) * 0.06 + r * 0.08; return [160 * f, 108 * f, 46 * f, S8(0.25)]; });
  addTile('rail', (x, y, r) => { if (x === 3 || x === 4 || x === 11 || x === 12) return shade([150, 150, 156], 1 + (x === 3 || x === 11 ? 0.2 : 0), S8(0.8)); if (y % 4 === 1 || y % 4 === 2) return x > 1 && x < 14 ? shade([110, 78, 44], 0.9 + r * 0.1) : [0, 0, 0, 0]; return [0, 0, 0, 0]; });
  addTile('cobweb', (x, y, r) => { const a = Math.atan2(y - 7.5, x - 7.5), d = Math.hypot(x - 7.5, y - 7.5); const spoke = Math.abs(Math.sin(a * 4)) < 0.12, ring = Math.abs((d % 3.3) - 1.6) < 0.4 && d < 8; return spoke || ring ? [236, 236, 236, 220] : [0, 0, 0, 0]; });
  addTile('dirt_path', (x, y, r) => { const f = 0.8 + vn(x, y, 3) * 0.15 + r * 0.1; return [150 * f, 120 * f, 66 * f, S8(0.12)]; });
  addTile('dirt_path_side', (x, y, r) => y < 2 ? shade([150, 120, 66], 0.85 + r * 0.1) : shade([134, 96, 67], 0.8 + vn(x, y, 3) * 0.2 + r * 0.08));
  addTile('farmland', (x, y, r) => { const furrow = x % 4 === 0; const f = (furrow ? 0.55 : 0.75) + r * 0.1; return [96 * f, 62 * f, 38 * f, S8(0.3)]; });
  for (let k = 0; k < 4; k++) addTile('wheat_' + k, (x, y, r) => {
    const h = 4 + k * 3.4, stalk = (x % 4 === 1 || x % 4 === 2) && y > 15 - h, top = k === 3 && y > 15 - h && y < 15 - h + 4 && x % 4 !== 3;
    if (top) return shade([220, 190, 90], 0.85 + r * 0.25); if (stalk) return shade(k === 3 ? [190, 170, 80] : [90, 160, 60], 0.8 + r * 0.25); return [0, 0, 0, 0];
  });
  addTile('sugar_cane', (x, y, r) => { const st = x % 5 === 1 || x % 5 === 2; if (!st) return (x % 5 === 3 && y % 5 === 0) ? shade([140, 200, 90], 1) : [0, 0, 0, 0]; const node = y % 5 === 0; return shade(node ? [150, 190, 100] : [120, 190, 90], 0.8 + r * 0.2); });
  addTile('hay_side', (x, y, r) => { const band = y >= 3 && y <= 4 || y >= 11 && y <= 12; const f = 0.8 + Math.sin(x * 2.1) * 0.08 + r * 0.12; return band ? shade([150, 110, 40], 0.9) : [210 * f, 176 * f, 60 * f, S8(0.1)]; });
  addTile('hay_top', (x, y, r) => { const f = 0.75 + Math.sin(Math.hypot(x - 7.5, y - 7.5) * 2) * 0.1 + r * 0.12; return [206 * f, 170 * f, 56 * f, S8(0.1)]; });

  // ---------- the Nether ----------
  const rack = (x, y, r) => { const c = cell(x, y, 0.9, 0.9, 101), f = (c < 0.7 ? 0.55 : 0.78) + r * 0.2 + vn(x, y, 3) * 0.1; return [120 * f, 42 * f, 40 * f, S8(0.25)]; };
  addTile('netherrack', rack);
  addTile('soul_sand', (x, y, r) => { const face = (Math.hypot((x % 8) - 3.5, (y % 8) - 4) < 1.4 && (x + y) % 3 === 0); const f = (face ? 0.45 : 0.75) + r * 0.2 + vn(x, y, 3) * 0.1; return [84 * f, 64 * f, 50 * f, S8(0.1)]; });
  addTile('soul_soil', (x, y, r) => { const f = 0.7 + r * 0.2 + vn(x, y, 2) * 0.12; return [76 * f, 58 * f, 46 * f, S8(0.1)]; });
  addTile('nether_quartz_ore', (x, y, r) => oreSpot(x, y, 111) ? shade([236, 226, 216], 0.85 + r * 0.2, S8(0.8)) : rack(x, y, r));
  addTile('nether_gold_ore', (x, y, r) => oreSpot(x, y, 112) || (hash3i(x, y, 113, 1) > 0.9) ? shade([250, 210, 60], 0.8 + r * 0.3, S8(0.9)) : rack(x, y, r));
  addTile('ancient_debris', (x, y, r) => { const ring = Math.abs(Math.hypot(x - 7.5, y - 7.5) % 4 - 2) < 0.7; const f = (ring ? 0.85 : 0.6) + r * 0.15; return [96 * f, 72 * f, 66 * f, S8(0.3)]; });
  addTile('ancient_debris_top', (x, y, r) => { const ring = Math.abs(Math.hypot(x - 7.5, y - 7.5) % 3 - 1.5) < 0.6; const f = (ring ? 0.8 : 0.55) + r * 0.15; return [90 * f, 70 * f, 66 * f, S8(0.3)]; });
  addTile('nether_bricks', (x, y, r) => { const row = Math.floor(y / 4), off = (row % 2) * 4, mortar = y % 4 === 3 || (x + off) % 8 === 7; return mortar ? shade([28, 12, 16], 0.9) : shade([70, 30, 36], 0.85 + r * 0.2 + (y % 4 === 0 ? 0.15 : 0), S8(0.2)); });
  addTile('nether_wart_block', (x, y, r) => { const f = 0.7 + vn(x, y, 3) * 0.3 + r * 0.15; return [140 * f, 16 * f, 18 * f, S8(0.1)]; });
  addTile('magma', (x, y, r) => { const c = cell(x, y, 0.9, 0.9, 121); const hot = c < 0.65; const f = 0.8 + r * 0.2; return hot ? [255 * f, 150 * f, 40 * f, S8(0.4)] : [70 * f, 26 * f, 18 * f, S8(0.3)]; });
  addTile('crimson_nylium', (x, y, r) => { const f = 0.7 + vn(x, y, 3) * 0.25 + r * 0.15; return [150 * f, 24 * f, 30 * f, S8(0.1)]; });
  addTile('crimson_nylium_side', (x, y, r) => y < 3 + (hash3i(x, 0, 7, 7) * 3 | 0) ? shade([150, 24, 30], 0.75 + r * 0.2) : rack(x, y, r));
  addTile('crimson_stem', (x, y, r) => { const f = 0.7 + Math.sin(x * 1.4) * 0.12 + r * 0.15; const glow = hash3i(x, y >> 2, 9, 9) > 0.93; return glow ? [230, 90, 40, S8(0.2)] : [110 * f, 36 * f, 58 * f, S8(0.2)]; });
  addTile('crimson_stem_top', (x, y, r) => { const d = Math.hypot(x - 7.5, y - 7.5), f = (d > 6.5 ? 0.6 : 0.8) + Math.sin(d * 2) * 0.08 + r * 0.1; return [140 * f, 50 * f, 70 * f, S8(0.2)]; });
  addTile('crimson_planks', (x, y, r) => { const board = Math.floor(y / 4), seam = y % 4 === 3 || ((x + board * 5) % 16 === 0); const f = seam ? 0.6 : 0.85 + Math.sin(x * 0.6 + board * 2) * 0.05 + r * 0.06; return [110 * f, 46 * f, 68 * f, S8(seam ? 0.05 : 0.22)]; });
  addTile('shroomlight', (x, y, r) => { const c = cell(x, y, 0.8, 0.8, 131); const f = (c < 0.5 ? 0.75 : 1) + r * 0.08; return [255 * f, 172 * f, 90 * f, S8(0.3)]; });
  addTile('basalt', (x, y, r) => { const f = 0.62 + Math.sin(x * 1.1) * 0.1 + r * 0.15; return [72 * f, 72 * f, 78 * f, S8(0.3)]; });
  addTile('basalt_top', (x, y, r) => { const ring = Math.abs(Math.hypot(x - 7.5, y - 7.5) % 3 - 1.5) < 0.5; const f = (ring ? 0.8 : 0.6) + r * 0.12; return [74 * f, 74 * f, 80 * f, S8(0.3)]; });
  addTile('blackstone', (x, y, r) => { const c = cell(x, y, 1, 1, 141); const f = (c < 0.8 ? 0.4 : 0.6) + r * 0.15; return [44 * f, 38 * f, 46 * f, S8(0.3)]; });
  addTile('quartz_block', (x, y, r) => { const f = 0.92 + vn(x, y, 3) * 0.05 + r * 0.03; return [236 * f, 230 * f, 222 * f, S8(0.6)]; });
  addTile('netherite_block', metalBlock([68, 60, 66], 0.85));
  addTile('portal', (x, y, r) => { const a = Math.sin(x * 0.9 + Math.sin(y * 0.7) * 2) + Math.sin(y * 1.1 - x * 0.4); const v = 0.5 + a * 0.25; return v > 0.38 ? [140 * v, 40 * v, 230 * v, 255] : [80, 20, 160, 0]; });
  addTile('spawner', (x, y, r) => { const bar = x % 4 === 0 || y % 4 === 0 || x === 15 || y === 15; return bar ? shade([40, 48, 60], 0.9 + r * 0.3, S8(0.8)) : [0, 0, 0, 0]; });
  for (let k = 0; k < 3; k++) addTile('nether_wart_' + k, (x, y, r) => { const h = 5 + k * 4; const on = y > 15 - h && ((x % 5 === 1 || x % 5 === 2) || (y < 15 - h + 3 && x % 5 !== 4)); return on ? shade([150, 22, 30], 0.75 + r * 0.3) : [0, 0, 0, 0]; });
  addTile('wither_skull', (x, y, r) => { const eye = y >= 6 && y <= 8 && (x >= 3 && x <= 5 || x >= 10 && x <= 12), mouth = y >= 11 && y <= 12 && x >= 5 && x <= 10 && x % 2 === 0; return eye || mouth ? [10, 10, 12, 255] : shade([46, 46, 50], 0.8 + r * 0.25, S8(0.2)); });

  // ---------- the End and strongholds ----------
  const endS = (x, y, r) => { const f = 0.85 + vn(x, y, 3) * 0.12 + r * 0.1 - (hash3i(x, y, 5, 8) > 0.9 ? 0.14 : 0); return shade([222, 222, 160], f, S8(0.1)); };
  addTile('end_stone', endS);
  addTile('end_stone_bricks', (x, y, r) => { const row = Math.floor(y / 4), off = (row % 2) * 4, mortar = y % 4 === 3 || (x + off) % 8 === 7; return mortar ? shade([170, 168, 118], 0.9) : shade([226, 226, 170], 0.86 + r * 0.12 + (y % 4 === 0 ? 0.08 : 0), S8(0.15)); });
  const purp = (x, y, r) => { const tile = (x % 8 === 0 || y % 8 === 0) ? 0.78 : 1; return shade([168, 122, 168], tile * (0.88 + r * 0.12 + vn(x, y, 3) * 0.05), S8(0.2)); };
  addTile('purpur', purp);
  addTile('purpur_pillar', (x, y, r) => shade([172, 128, 172], (x % 4 === 0 ? 0.8 : 1) * (0.9 + r * 0.1), S8(0.2)));
  addTile('purpur_pillar_top', (x, y, r) => { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); return shade([172, 128, 172], (d > 6.4 || Math.abs(d - 3.5) < 0.6 ? 0.78 : 1) * (0.9 + r * 0.1), S8(0.2)); });
  addTile('end_rod', (x, y, r) => shade([250, 246, 236], 0.92 + r * 0.08, S8(0.6)));
  addTile('end_portal', (x, y, r) => { const st = hash3i(x, y, 3, 77); return st > 0.93 ? [120 + st * 120, 220, 200 + st * 50, 255] : st > 0.86 ? [40, 80, 70, 255] : [6, 10, 16, 255]; });
  addTile('end_frame_side', (x, y, r) => y < 4 ? shade([60, 110, 96], 0.8 + r * 0.2) : endS(x, y, r));
  addTile('end_frame_top', (x, y, r) => { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); return d < 4 ? shade([34, 70, 62], 0.85 + r * 0.15) : d < 5 ? shade([60, 110, 96], 0.9) : endS(x, y, r); });
  addTile('end_frame_eye', (x, y, r) => { const d = Math.hypot(x - 7.5, y - 7.5); return d < 1.6 ? [10, 30, 20, 255] : d < 3.8 ? shade([60, 170, 120], 0.8 + (x < 7 && y < 7 ? 0.4 : 0)) : Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)) < 5 ? shade([34, 70, 62], 0.9) : endS(x, y, r); });
  addTile('dragon_egg', (x, y, r) => { const sp = hash3i(x, y, 9, 4) > 0.86; return sp ? shade([110, 30, 140], 0.9 + r * 0.2) : shade([20, 12, 26], 0.8 + r * 0.3, S8(0.5)); });
  addTile('dragon_head', (x, y, r) => { const eye = y >= 5 && y <= 6 && (x >= 3 && x <= 5 || x >= 10 && x <= 12); return eye ? [190, 60, 230, 255] : shade([30, 28, 32], 0.8 + r * 0.25 + ((x + y) % 4 === 0 ? 0.15 : 0), S8(0.3)); });
  addTile('chorus_plant', (x, y, r) => { const edge = x < 2 || x > 13 || y < 2 || y > 13; return edge && hash3i(x, y, 4, 4) > 0.6 ? [0, 0, 0, 0] : shade([96, 60, 100], 0.8 + vn(x, y, 2) * 0.2 + r * 0.15); });
  addTile('chorus_flower', (x, y, r) => { const d = Math.hypot(x - 7.5, y - 7.5); return d > 7.2 ? [0, 0, 0, 0] : shade([200, 170, 210], 0.75 + (d < 3 ? 0.3 : 0) + r * 0.12); });
  const sbr = (tint, crack) => (x, y, r) => { const mortar = y % 8 === 7 || (x + (Math.floor(y / 8) % 2) * 8) % 16 === 15 || (y < 8 && x % 16 === 7 && false); let c = mortar ? shade([92, 92, 94], 1) : shade([132, 132, 134], 0.85 + r * 0.12 + vn(x, y, 3) * 0.08, S8(0.2));
    if (crack && Math.abs(x - 6 - Math.sin(y * 0.8) * 2) < 0.6 && y > 1 && y < 14) c = shade([70, 70, 72], 1);
    if (tint && vn(x, y, 3, 2) > 0.15) c = shade([86, 124, 60], 0.8 + r * 0.25, S8(0.1)); return c; };
  addTile('cracked_stone_bricks', sbr(false, true)); addTile('mossy_stone_bricks', sbr(true, false));
  addTile('iron_bars', (x, y, r) => (x % 4 === 1 || y === 0 || y === 15) ? shade([150, 150, 156], 0.85 + (x % 4 === 1 && y % 3 === 0 ? 0.2 : 0)) : [0, 0, 0, 0]);
  addTile('magenta_glass', (x, y, r) => (x === 0 || y === 0 || x === 15 || y === 15) ? [190, 70, 200, 230] : [200, 90, 210, 110]);

  // ---------- more overworld biomes ----------
  const barkT = (c, stripeMul, seed) => (x, y, r) => { const st = Math.sin(x * 1.7 + hash3i(x, 0, 0, seed) * 3) * 0.5 + 0.5; return shade(c, 0.62 + st * stripeMul + r * 0.12, S8(0.1)); };
  const ringT = (bark, inner) => (x, y, r) => { const d = Math.hypot(x - 7.5, y - 7.5); if (d > 7) return shade(bark, 0.65 + r * 0.15, S8(0.1)); const ring = Math.sin(d * 2.4) * 0.5 + 0.5; return shade(inner, 0.8 + ring * 0.15 + r * 0.06, S8(0.18)); };
  const plankT = (c, seed) => (x, y, r) => { const board = Math.floor(y / 4), seam = y % 4 === 3 || ((x + board * 5) % 16 === 0); const grain = Math.sin(x * 0.7 + board * 3 + hash3i(y, board, seed, 4) * 2) * 0.06; return shade(c, seam ? 0.62 : 0.88 + grain + r * 0.08 + hash3i(board, 0, seed, 3) * 0.08, S8(seam ? 0.05 : 0.22)); };
  const leafT = (c, seed, holes) => (x, y, r) => { const hole = hash3i(x, y, seed, 31) < (holes || 0.22); const f = 0.5 + r * 0.32 + vn(x, y, 2, seed) * 0.2; return hole ? [0, 0, 0, 0] : [c[0] * f, c[1] * f, c[2] * f, 255]; };
  addTile('spruce_log', barkT([70, 50, 30], 0.3, 2)); addTile('spruce_log_top', ringT([70, 50, 30], [130, 98, 60])); addTile('spruce_planks', plankT([118, 86, 52], 5));
  addTile('spruce_leaves', leafT([90, 150, 100], 3, 0.16));
  addTile('jungle_log', (x, y, r) => { const v = Math.sin(y * 0.8 + Math.sin(x * 1.3) * 1.5) * 0.5 + 0.5; return shade([96, 74, 36], 0.6 + v * 0.25 + r * 0.15, S8(0.1)); }); addTile('jungle_log_top', ringT([96, 74, 36], [170, 120, 84])); addTile('jungle_planks', plankT([166, 116, 82], 6));
  addTile('jungle_leaves', leafT([255, 255, 255], 4, 0.18));
  addTile('acacia_log', barkT([104, 96, 88], 0.25, 7)); addTile('acacia_log_top', ringT([104, 96, 88], [176, 92, 52])); addTile('acacia_planks', plankT([170, 92, 50], 7));
  addTile('acacia_leaves', leafT([255, 255, 255], 5, 0.25));
  addTile('dark_oak_log', barkT([62, 44, 26], 0.25, 8)); addTile('dark_oak_log_top', ringT([62, 44, 26], [90, 64, 38])); addTile('dark_oak_planks', plankT([72, 48, 26], 8));
  addTile('dark_oak_leaves', leafT([235, 245, 235], 6, 0.14));
  addTile('cherry_log', barkT([60, 34, 44], 0.3, 9)); addTile('cherry_log_top', ringT([60, 34, 44], [220, 160, 160])); addTile('cherry_planks', plankT([226, 178, 172], 9));
  addTile('cherry_leaves', (x, y, r) => { const hole = hash3i(x, y, 7, 31) < 0.2; if (hole) return [0, 0, 0, 0]; const f = 0.82 + r * 0.18 + vn(x, y, 2, 7) * 0.08; return hash3i(x, y, 8, 3) > 0.9 ? [250, 230, 240, 255] : [236 * f, 160 * f, 196 * f, 255]; });
  addTile('azalea_leaves', (x, y, r) => { const hole = hash3i(x, y, 9, 31) < 0.18; if (hole) return [0, 0, 0, 0]; if (hash3i(x >> 1, y >> 1, 9, 5) > 0.9) return [220, 110, 200, 255]; const f = 0.6 + r * 0.3; return [96 * f, 140 * f, 50 * f, 255]; });
  addTile('podzol', (x, y, r) => { const f = 0.7 + r * 0.25 + vn(x, y, 2) * 0.1; return hash3i(x, y, 3, 2) > 0.8 ? shade([60, 44, 22], f) : shade([110, 74, 38], f, S8(0.05)); });
  addTile('podzol_side', (x, y, r) => y < 3 ? shade([110, 74, 38], 0.8 + r * 0.2) : shade([134, 96, 67], 0.8 + r * 0.25, S8(0.05)));
  addTile('mycelium', (x, y, r) => { const f = 0.7 + r * 0.25 + vn(x, y, 2) * 0.12; return hash3i(x, y, 4, 2) > 0.85 ? shade([170, 150, 170], f) : shade([120, 100, 118], f, S8(0.05)); });
  addTile('mycelium_side', (x, y, r) => y < 3 + Math.floor(hash3i(x, 0, 0, 11) * 2) ? shade([120, 100, 118], 0.8 + r * 0.2) : shade([134, 96, 67], 0.8 + r * 0.25, S8(0.05)));
  addTile('red_sand', (x, y, r) => shade([190, 104, 44], 0.88 + r * 0.14 + vn(x, y, 3) * 0.05, S8(0.06)));
  const tc = (c) => (x, y, r) => shade(c, 0.9 + r * 0.08 + vn(x, y, 4) * 0.04, S8(0.12));
  addTile('terracotta', tc([152, 94, 68])); addTile('orange_terracotta', tc([162, 84, 38])); addTile('yellow_terracotta', tc([186, 134, 36]));
  addTile('red_terracotta', tc([142, 60, 46])); addTile('white_terracotta', tc([210, 178, 160])); addTile('brown_terracotta', tc([78, 52, 36])); addTile('blue_terracotta', tc([74, 60, 92]));
  addTile('ice', (x, y, r) => { const crack = Math.abs(x - y - 3) < 0.6 && x > 4 && x < 12; return crack ? [235, 245, 255, 200] : [150, 190, 250, 150]; });
  addTile('packed_ice', (x, y, r) => shade([148, 182, 236], 0.9 + r * 0.1 + (Math.abs(x + y - 14) < 0.6 ? 0.15 : 0), S8(0.85)));
  addTile('dead_bush', (x, y, r) => { const br = (Math.abs(x - 7.5 - (15 - y) * 0.35 * Math.sin(x)) < 0.8 && y > 5) || (y > 11 && Math.abs(x - 7.5) < 1) || (Math.abs(y - x + 1) < 0.7 && y > 4 && y < 11) || (Math.abs(y + x - 16) < 0.7 && y > 4 && y < 11); return br ? shade([140, 100, 50], 0.8 + r * 0.3) : [0, 0, 0, 0]; });
  addTile('fern', (x, y, r) => { const mid = Math.abs(x - 7.5) < 0.8 && y > 3; const leaf = y > 3 && Math.abs(x - 7.5) < (y - 3) * 0.5 && (y + Math.abs(x - 7.5) * 1.2) % 3 < 1.6; return mid || leaf ? [230 * (0.6 + r * 0.3), 230 * (0.6 + r * 0.3), 230 * (0.6 + r * 0.3), 255] : [0, 0, 0, 0]; });
  addTile('lily_pad', (x, y, r) => { const d = Math.hypot(x - 7.5, y - 7.5), a = Math.atan2(y - 7.5, x - 7.5); return d < 7 && !(a > -0.3 && a < 0.3 && d > 1.5) ? shade([50, 120, 40], 0.75 + r * 0.25 + (d < 2 ? 0.1 : 0)) : [0, 0, 0, 0]; });
  const mush = (cap, spot) => (x, y, r) => { if (y >= 9 && Math.abs(x - 7.5) < 1.2) return shade([220, 210, 190], 0.9 + r * 0.1); const d = Math.hypot((x - 7.5) / 1.4, y - 8); if (y < 9 && d < 4) return spot && hash3i(x, y, 2, 2) > 0.75 ? [250, 250, 245, 255] : shade(cap, 0.8 + r * 0.25); return [0, 0, 0, 0]; };
  addTile('red_mushroom', mush([200, 30, 30], true)); addTile('brown_mushroom', mush([150, 110, 80], false));
  addTile('red_mushroom_block', (x, y, r) => hash3i(x >> 2, y >> 2, 3, 6) > 0.7 && Math.hypot(x % 4 - 1.5, y % 4 - 1.5) < 1.6 ? [240, 236, 228, 255] : shade([190, 32, 30], 0.85 + r * 0.15, S8(0.2)));
  addTile('brown_mushroom_block', (x, y, r) => shade([150, 112, 80], 0.85 + r * 0.15 + vn(x, y, 3) * 0.06, S8(0.1)));
  addTile('mushroom_stem', (x, y, r) => shade([214, 206, 188], 0.88 + r * 0.1 + (x % 5 === 0 ? -0.08 : 0), S8(0.1)));
  addTile('melon_side', (x, y, r) => shade(x % 4 < 2 ? [90, 150, 40] : [140, 180, 50], 0.85 + r * 0.15, S8(0.3)));
  addTile('melon_top', (x, y, r) => { const d = Math.hypot(x - 7.5, y - 7.5); return shade(d < 1.5 ? [80, 70, 40] : [120, 170, 50], 0.85 + r * 0.15, S8(0.3)); });
  const flowerT = (petal, mid, stemTop) => (x, y, r) => { const d = Math.hypot(x - 7.5, y - 5); if (d < 3) return d < 1.1 ? mid : shade(petal, 0.85 + r * 0.2); if (x >= 7 && x <= 8 && y > stemTop) return shade([60, 130, 40], 0.8 + r * 0.3); return [0, 0, 0, 0]; };
  addTile('dandelion', flowerT([250, 220, 40], [240, 170, 20, 255], 7)); addTile('blue_orchid', flowerT([40, 170, 230], [200, 230, 250, 255], 7)); addTile('cornflower', flowerT([70, 110, 220], [40, 60, 140, 255], 7));
  addTile('pink_petals', (x, y, r) => y > 9 && hash3i(x, y, 5, 5) > 0.45 ? shade([240, 170, 200], 0.85 + r * 0.2) : y > 12 && x % 4 === 1 ? shade([60, 130, 40], 0.9) : [0, 0, 0, 0]);
  addTile('sweet_berry_bush', (x, y, r) => { if (hash3i(x, y, 6, 2) > 0.92 && y > 3) return [200, 20, 40, 255]; return y > 3 + Math.abs(x - 7.5) * 0.4 && hash3i(x, y, 7, 3) > 0.3 ? shade([40, 100, 50], 0.7 + r * 0.3) : [0, 0, 0, 0]; });
  addTile('bone_block_side', (x, y, r) => shade([226, 220, 196], 0.88 + r * 0.1 + (x % 4 === 0 ? -0.1 : 0), S8(0.2)));
  addTile('bone_block_top', (x, y, r) => { const d = Math.hypot(x - 7.5, y - 7.5); return shade([226, 220, 196], d < 4 ? 0.75 + r * 0.1 : 0.9 + r * 0.1, S8(0.2)); });
  addTile('crying_obsidian', (x, y, r) => { const n = vn(x, y, 3); if (hash3i(x, y, 3, 8) > 0.86 || (n > 0.3 && r > 0.5)) return [150, 50, 230, 255]; const f = 0.55 + n * 0.35 + r * 0.1; return [26 * f, 16 * f, 42 * f, S8(0.9)]; });
  addTile('moss', (x, y, r) => shade([90, 130, 46], 0.78 + r * 0.22 + vn(x, y, 2) * 0.1, S8(0.05)));
  addTile('glow_berries', (x, y, r) => { if (hash3i(x >> 1, y >> 1, 8, 4) > 0.82) return [255, 180, 60, 255]; return Math.abs(x - 7.5 - Math.sin(y * 0.6) * 2) < 1.2 || (y % 5 === 2 && Math.abs(x - 7.5) < 4) ? shade([80, 120, 40], 0.7 + r * 0.3) : [0, 0, 0, 0]; });
  addTile('dripstone', (x, y, r) => shade([134, 108, 92], 0.8 + vn(x, y * 0.4, 2) * 0.2 + r * 0.1, S8(0.2)));
  addTile('pointed_dripstone', (x, y, r) => Math.abs(x - 7.5) < (16 - y) * 0.28 + 0.4 ? shade([134, 108, 92], 0.75 + r * 0.25) : [0, 0, 0, 0]);
  addTile('pressure_plate', (x, y, r) => x > 1 && x < 14 && y > 1 && y < 14 ? shade([128, 128, 130], 0.9 + r * 0.1 + (x === 2 || y === 2 ? 0.15 : 0)) : [0, 0, 0, 0]);
  addTile('chiseled_sandstone', (x, y, r) => { const d = Math.hypot(x - 7.5, y - 7.5), band = y < 2 || y > 13; return shade([216, 202, 155], band ? 0.8 : (d < 4 && d > 2.6) || (d < 1.4) ? 0.72 : 0.95 + r * 0.06, S8(0.15)); });

  // ---------- the Deep Dark ----------
  const sculkT = (x, y, r) => { const sp = hash3i(x, y, 21, 5); return sp > 0.93 ? [40 + sp * 60, 200, 210, 255] : shade([12, 38, 44], 0.75 + vn(x, y, 2) * 0.35 + r * 0.15, S8(0.35)); };
  addTile('sculk', sculkT);
  addTile('sculk_sensor_top', (x, y, r) => { const t = (x === 4 || x === 11) && y >= 3 && y <= 12; return t ? shade([40, 200, 210], 0.8 + r * 0.3) : sculkT(x, y, r); });
  addTile('sculk_sensor_side', (x, y, r) => y < 8 ? [0, 0, 0, 0] : y < 10 ? shade([40, 120, 130], 0.9) : sculkT(x, y, r));
  addTile('shrieker_top', (x, y, r) => { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); return d < 3 ? shade([20, 70, 80], 0.8 + r * 0.2) : d < 6 ? shade([220, 214, 190], 0.8 + r * 0.2 + ((x + y) % 3 === 0 ? -0.15 : 0)) : sculkT(x, y, r); });
  addTile('shrieker_side', (x, y, r) => y < 8 ? [0, 0, 0, 0] : y < 11 ? shade([220, 214, 190], 0.8 + r * 0.2) : sculkT(x, y, r));
  addTile('catalyst_top', (x, y, r) => { const d = Math.hypot(x - 7.5, y - 7.5); return d < 3.2 ? [60, 220, 230, 255] : shade([214, 206, 182], 0.8 + r * 0.2 + (d < 4 ? -0.3 : 0)); });
  addTile('catalyst_side', (x, y, r) => y < 6 ? shade([214, 206, 182], 0.8 + r * 0.2 + (x % 5 === 0 ? -0.2 : 0)) : sculkT(x, y, r));
  const dsl = (x, y, r) => shade([62, 62, 68], 0.8 + vn(x, y, 3) * 0.15 + r * 0.12, S8(0.25));
  addTile('deepslate_bricks', (x, y, r) => { const row = Math.floor(y / 4), off = (row % 2) * 4, mortar = y % 4 === 3 || (x + off) % 8 === 7; return mortar ? shade([30, 30, 34], 1) : dsl(x, y, r); });
  addTile('deepslate_tiles', (x, y, r) => (x % 8 === 7 || y % 8 === 7) ? shade([26, 26, 30], 1) : dsl(x, y, r));
  addTile('polished_deepslate', (x, y, r) => (x === 0 || y === 0 || x === 15 || y === 15) ? shade([44, 44, 50], 1) : shade([70, 70, 76], 0.9 + r * 0.06, S8(0.4)));
  addTile('reinforced_side', (x, y, r) => (y < 3 || y > 12) ? shade([214, 206, 182], 0.8 + r * 0.2) : dsl(x, y, r));
  addTile('reinforced_top', (x, y, r) => { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); return d > 6 ? shade([214, 206, 182], 0.8 + r * 0.2) : d < 3 ? [40, 160, 170, 255] : dsl(x, y, r); });
  addTile('soul_lantern', (x, y, r) => (x % 5 === 0 || y % 5 === 0) ? shade([60, 64, 72], 0.9) : [90, 230, 240, 255]);
  addTile('enchanting_top', (x, y, r) => { const cor = (x < 3 || x > 12) && (y < 3 || y > 12); if (cor) return shade([96, 232, 222], 0.9 + r * 0.2, S8(0.8)); const bk = x > 4 && x < 11 && y > 5 && y < 11; return bk ? (x === 7 || x === 8 ? shade([120, 40, 40], 1) : shade([236, 226, 200], 0.9)) : shade([170, 30, 40], 0.75 + r * 0.2); });
  addTile('enchanting_side', (x, y, r) => y < 4 ? shade([170, 30, 40], 0.75 + r * 0.2) : y < 5 ? shade([96, 232, 222], 1) : shade([30, 20, 40], 0.6 + vn(x, y, 2) * 0.3 + r * 0.2, S8(0.6)));
  addTile('gray_wool', (x, y, r) => shade([90, 90, 94], 0.82 + r * 0.14 + ((x + y * 2) % 4 === 0 ? -0.06 : 0), S8(0.02)));

  // ---------- item icons ----------
  const toolColors = { wood: [162, 130, 78], stone: [130, 130, 132], iron: [222, 222, 226], diamond: [96, 232, 222], gold: [250, 214, 70], netherite: [74, 66, 72] };
  const handle = [118, 86, 50];
  const shapes = {
    pick: (x, y) => { const d = Math.hypot(x - 4, y - 11); if (Math.abs(d - 8.6) < 1.05 && x >= 3 && y <= 12) return 'm'; if (x + y === 15 && x >= 2 && x <= 11) return 'h'; return null; },
    sword: (x, y) => { if (Math.abs(x + y - 15) <= 1 && x >= 6 && x <= 13 && y >= 2) return 'm'; if (Math.abs(x - y + 5) < 0.6 && x >= 3 && x <= 7) return 'g'; if (x + y === 15 && x >= 1 && x <= 5) return 'h'; return null; },
    axe: (x, y) => { if (x >= 7 && x <= 12 && y >= 1 && y <= 7 && x + y >= 10 && x - y >= 2) return 'm'; if (x + y === 15 && x >= 2 && x <= 11) return 'h'; return null; },
    shovel: (x, y) => { if (Math.hypot(x - 11.5, y - 3.5) < 3) return 'm'; if (x + y === 15 && x >= 2 && x <= 9) return 'h'; return null; },
    hoe: (x, y) => { if ((y >= 2 && y <= 3 && x >= 7 && x <= 12) || (x >= 7 && x <= 8 && y >= 2 && y <= 5)) return 'm'; if (x + y === 15 && x >= 2 && x <= 11) return 'h'; return null; },
  };
  const outline = (mask) => (x, y, r) => {
    const c = mask(x, y, r); if (c) return c;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = mask(x + dx, y + dy, 0.5); if (n && n[3] > 0) return [30, 24, 20, 255]; }
    return [0, 0, 0, 0];
  };
  for (const mat of ['wood', 'stone', 'iron', 'diamond', 'gold', 'netherite']) for (const type of ['pick', 'sword', 'axe', 'shovel', 'hoe']) {
    const mc = toolColors[mat];
    addTile(`${mat}_${type}`, outline((x, y, r) => {
      if (x < 0 || y < 0 || x > 15 || y > 15) return null;
      const s = shapes[type](x, y); if (!s) return null;
      if (s === 'h') return shade(handle, 0.85 + (x % 2) * 0.15);
      if (s === 'g') return shade([90, 70, 50], 1);
      const hl = (x - y) * 0.015; return shade(mc, 0.82 + hl + (mat === 'iron' || mat === 'diamond' || mat === 'gold' ? 0.1 : 0));
    }));
  }
  addTile('stick', outline((x, y) => (x + y === 15 && x >= 3 && x <= 12) ? shade(handle, 0.85 + (x % 2) * 0.2) : null));
  const blob = (cx, cy, rad, seed) => (x, y) => Math.hypot(x - cx, y - cy) < rad + noiseT.n2(x * 0.6 + seed, y * 0.6) * 1.6;
  const coalB = blob(7.5, 8, 4.6, 3);
  addTile('coal', outline((x, y) => coalB(x, y) ? shade([36, 36, 40], 0.8 + hash3i(x, y, 1, 1) * 0.6) : null));
  const ingot = (c) => outline((x, y) => (y >= 6 && y <= 10 && x >= 3 + (10 - y) * 0.5 && x <= 13 - (y - 6) * 0.5) ? shade(c, y === 6 ? 1.15 : 0.85 + (x / 16) * 0.2) : null);
  addTile('iron_ingot', ingot([214, 214, 218]));
  addTile('brick', ingot([160, 78, 58]));
  addTile('apple', outline((x, y) => {
    if (x === 8 && (y === 3 || y === 4)) return [90, 60, 30, 255]; if (y === 4 && (x === 9 || x === 10)) return [70, 150, 50, 255];
    const d = Math.hypot(x - 7.8, (y - 9.5) * 1.1); if (d < 5.2) return shade([200, 30, 30], d < 2 && x < 7 ? 1.35 : 0.8 + (1 - d / 6) * 0.3); return null;
  }));
  const meat = (c, fat) => outline((x, y) => {
    const d = Math.hypot((x - 7.5) / 1.3, (y - 8) / 0.9); if (d < 5) return (Math.abs(x - y - 1) < 1 && d < 4.2) ? fat : shade(c, 0.85 + hash3i(x, y, 0, 2) * 0.25); return null;
  });
  addTile('raw_pork', meat([232, 140, 140], [250, 230, 225, 255]));
  addTile('cooked_pork', meat([150, 88, 48], [210, 170, 120, 255]));
  addTile('rotten_flesh', meat([120, 118, 60], [150, 70, 60, 255]));
  const rock = (c, seed) => { const b = blob(7.5, 8.5, 4.4, seed); return outline((x, y) => b(x, y) ? shade(c, 0.75 + (x < 7 && y < 8 ? 0.35 : 0) + hash3i(x, y, seed, 9) * 0.15) : null); };
  addTile('raw_iron', rock([210, 170, 140], 21)); addTile('raw_gold', rock([246, 206, 70], 22)); addTile('raw_copper', rock([200, 110, 70], 23));
  const ingot2 = (c) => outline((x, y) => { const on = y >= 6 && y <= 11 && x >= 2 + (11 - y) * 0.5 && x <= 13 - (11 - y) * 0.5; return on ? shade(c, y <= 7 ? 1.2 : 0.85 + (x % 3 === 0 ? 0.08 : 0)) : null; });
  addTile("gold_ingot", ingot2([250, 210, 70])); addTile("copper_ingot", ingot2([214, 118, 80]));
  addTile('redstone', outline((x, y) => blob(7.5, 9, 4, 31)(x, y) ? shade([220, 20, 16], 0.7 + hash3i(x, y, 5, 5) * 0.6) : null));
  addTile('lapis', outline((x, y) => { const d = Math.abs(x - 7.5) + Math.abs(y - 8.5); return d < 6 ? shade([40, 80, 210], 0.8 + (x < 8 ? 0.3 : 0)) : null; }));
  addTile('emerald', outline((x, y) => { const d = Math.max(Math.abs(x - 7.5) * 1.4, Math.abs(y - 8)); return d < 6.4 && Math.abs(x - 7.5) + Math.abs(y - 8) < 8.5 ? shade([60, 220, 110], 0.8 + (x < 7 ? 0.35 : 0) + (y < 6 ? 0.15 : 0)) : null; }));
  const bucket = (inner) => outline((x, y) => { if (y < 4 || y > 14) return null; const w = 6 - (y - 4) * 0.25; if (Math.abs(x - 7.5) > w) return null; if (y <= 6 && Math.abs(x - 7.5) < w - 1.2 && inner) return inner; return shade([200, 200, 206], 0.85 + (x < 7 ? 0.2 : 0)); });
  addTile('bucket', bucket(null)); addTile('water_bucket', bucket([60, 110, 230, 255])); addTile('lava_bucket', bucket([250, 120, 20, 255]));
  addTile('seeds', outline((x, y) => hash3i(x >> 1, y >> 1, 7, 3) > 0.7 && Math.hypot(x - 7.5, y - 8.5) < 6 ? shade([110, 170, 70], 0.8 + hash3i(x, y, 1, 1) * 0.3) : null));
  addTile('wheat', outline((x, y) => { if (x + y === 15 && x >= 4 && x <= 10) return shade([170, 150, 70], 1); if (x - y < 3 && x - y > -3 && x + y < 13 && x + y > 3) return shade([230, 200, 100], 0.8 + ((x + y) % 2) * 0.2); return null; }));
  addTile('bread', outline((x, y) => { const d = Math.hypot((x - 7.5) / 1.4, y - 8.5); return d < 4.3 ? shade([196, 132, 60], (y < 8 ? 1.15 : 0.85) + (x % 4 === 0 && y < 9 ? -0.2 : 0)) : null; }));
  addTile('paper', outline((x, y) => x >= 3 && x <= 12 && y >= 2 && y <= 13 ? shade([236, 236, 226], y % 3 === 0 && x > 4 && x < 11 ? 0.82 : 1) : null));
  addTile('golden_apple', outline((x, y) => { const d = Math.hypot(x - 7.5, y - 9); if (x === 8 && y >= 3 && y <= 5) return shade([90, 60, 30], 1); return d < 5 ? shade([250, 214, 70], 0.8 + (x < 7 && y < 8 ? 0.4 : 0)) : null; }));
  addTile('nether_quartz', outline((x, y) => { const d = Math.abs(x - 7.5) * 1.3 + Math.abs(y - 8); return d < 6 ? shade([236, 226, 216], 0.8 + (x < 7 ? 0.25 : 0)) : null; }));
  addTile('gold_nugget', outline((x, y) => Math.hypot(x - 7.5, y - 8.5) < 3.2 ? shade([250, 214, 70], 0.8 + (x < 7 && y < 8 ? 0.4 : 0)) : null));
  addTile('netherite_scrap', rock([96, 74, 68], 24)); addTile('netherite_ingot', ingot2([70, 62, 68]));
  addTile('nether_brick', ingot2([90, 36, 42]));
  addTile('nether_wart', outline((x, y) => blob(7.5, 9, 4, 41)(x, y) ? shade([160, 24, 30], 0.7 + hash3i(x, y, 3, 2) * 0.5) : null));
  addTile('blaze_rod', outline((x, y) => Math.abs(x + y - 15) <= 1 && x >= 3 && x <= 12 ? shade([250, 200, 60], 0.85 + ((x + y) % 2) * 0.25) : null));
  addTile('blaze_powder', outline((x, y) => blob(7.5, 9.5, 4, 43)(x, y) && y > 4 ? shade([250, 170, 40], 0.7 + hash3i(x, y, 4, 4) * 0.6) : null));
  addTile('ghast_tear', outline((x, y) => { const d = Math.hypot(x - 7.5, (y - 9) * 1.2); return d < 4 || (Math.abs(x - 7.5) < 1.5 && y > 2 && y < 6) ? shade([210, 236, 240], 0.85 + (x < 7 ? 0.25 : 0)) : null; }));
  addTile('magma_cream', outline((x, y) => { const d = Math.hypot(x - 7.5, y - 8.5); return d < 4.6 ? (d < 2 ? [250, 210, 80, 255] : shade([200, 80, 30], 0.8 + hash3i(x, y, 6, 6) * 0.3)) : null; }));
  addTile('ender_pearl', outline((x, y) => { const d = Math.hypot(x - 7.5, y - 8.5); return d < 4.6 ? (d < 1.8 ? [10, 50, 40, 255] : shade([30, 130, 110], 0.75 + (x < 7 && y < 8 ? 0.45 : 0))) : null; }));
  addTile('eye_of_ender', outline((x, y) => { const d = Math.hypot(x - 7.5, y - 8.5); return d < 4.6 ? (Math.abs(x - 7.5) < 0.8 && d < 3.2 ? [10, 30, 20, 255] : shade([90, 170, 90], 0.75 + (x < 7 && y < 8 ? 0.45 : 0))) : null; }));
  addTile('elytra', outline((x, y) => { const lx = Math.abs(x - 7.5); if (lx < 0.8) return null; const top = 2 + lx * 0.15, bot = 14 - lx * 0.55; return y >= top && y <= bot && lx < 7 ? shade([150, 150, 176], 0.75 + (y < 6 ? 0.3 : 0) + (lx > 5 ? -0.1 : 0)) : null; }));
  addTile('firework', outline((x, y) => { if (x >= 6 && x <= 9 && y >= 4 && y <= 11) return shade([200, 40, 40], 0.85 + (x === 6 ? 0.3 : 0) + (y === 7 ? -0.3 : 0)); if (y >= 2 && y <= 3 && x >= 7 && x <= 8) return [240, 240, 240, 255]; if (x === 8 && y >= 12 && y <= 14) return shade(handle, 1); return null; }));
  addTile('chorus_fruit', outline((x, y) => { const d = Math.hypot(x - 7.5, y - 9); return d < 4.4 ? shade([150, 100, 160], 0.75 + hash3i(x, y, 2, 9) * 0.3 + (x < 7 && y < 8 ? 0.25 : 0)) : null; }));
  addTile('popped_chorus', outline((x, y) => { const d = Math.hypot(x - 7.5, y - 9); return d < 4.6 + Math.sin(Math.atan2(y - 9, x - 7.5) * 5) * 0.8 ? shade([200, 160, 200], 0.75 + hash3i(x, y, 3, 9) * 0.3) : null; }));
  addTile('shulker_shell', outline((x, y) => { const d = Math.hypot(x - 7.5, (y - 10) * 1.3); return d < 6 && y < 12 ? shade([150, 100, 150], 0.75 + (y < 7 ? 0.3 : 0) + (y === 9 ? -0.25 : 0)) : null; }));
  addTile('book', outline((x, y) => x >= 3 && x <= 12 && y >= 2 && y <= 13 ? (x === 3 ? shade([90, 40, 30], 1) : y === 13 ? shade([236, 230, 210], 1) : shade([130, 62, 40], 0.85 + (y % 4 === 0 ? -0.12 : 0))) : null));
  addTile('leather', outline((x, y) => { const d = Math.hypot((x - 7.5) * 1.1, y - 8); return d < 5.2 + Math.sin(Math.atan2(y - 8, x - 7.5) * 4) * 0.7 ? shade([150, 84, 48], 0.8 + hash3i(x, y, 8, 8) * 0.3) : null; }));
  addTile('raw_beef', meat([200, 60, 60], [240, 220, 210, 255])); addTile('steak', meat([120, 70, 40], [200, 150, 100, 255]));
  addTile('nether_star', outline((x, y) => { const a = Math.atan2(y - 8, x - 7.5), d = Math.hypot(x - 7.5, y - 8), rr = 2.6 + Math.pow(Math.abs(Math.cos(a * 2)), 6) * 4.6; return d < rr ? shade([236, 236, 250], 0.85 + (d < 2 ? 0.2 : 0)) : null; }));
  addTile('echo_shard', outline((x, y) => { const on = Math.abs(x - y) < 2.2 && x > 3 && x < 13 || (Math.abs(x + y - 15) < 1.2 && x > 6 && x < 10); return on ? shade([30, 110, 120], 0.75 + (x < 8 ? 0.4 : 0)) : null; }));
  addTile('enchanted_golden_apple', outline((x, y) => { const d = Math.hypot(x - 7.5, y - 9); if (x === 8 && y >= 3 && y <= 5) return shade([90, 60, 30], 1); return d < 5 ? shade([250, 200, 120], 0.85 + (x < 7 && y < 8 ? 0.4 : 0) + ((x + y) % 5 === 0 ? 0.2 : 0)) : null; }));
  addTile('xp_bottle', outline((x, y) => { if (y >= 2 && y <= 4 && x >= 6 && x <= 9) return shade([140, 100, 70], 1); const d = Math.hypot(x - 7.5, (y - 10) * 1.1); return d < 4.6 || (y >= 4 && y <= 7 && Math.abs(x - 7.5) < 1.6) ? shade([120, 230, 110], 0.75 + (x < 7 ? 0.35 : 0)) : null; }));
  addTile('melon_slice', outline((x, y) => { const d = Math.hypot(x - 2, y - 13); return d < 12 && d > 2 && x > y - 13 + 2 ? (d > 10.5 ? shade([80, 160, 50], 1) : hash3i(x, y, 3, 3) > 0.92 ? [30, 20, 20, 255] : shade([230, 60, 60], 0.85 + (x < 6 ? 0.2 : 0))) : null; }));
  addTile('sweet_berries', outline((x, y) => (Math.hypot(x - 6, y - 9) < 2.6 || Math.hypot(x - 10, y - 10) < 2.6 || Math.hypot(x - 8, y - 6) < 2.4) ? shade([200, 30, 50], 0.8 + (x < 7 ? 0.3 : 0)) : null));
  addTile('glow_berry', outline((x, y) => (Math.hypot(x - 6, y - 9) < 2.6 || Math.hypot(x - 10, y - 9) < 2.4) ? [255, 190, 70, 255] : null));
  addTile('mushroom_stew', outline((x, y) => { if (y < 7 || y > 12) return null; const w = 6 - (y - 7) * 0.6; if (Math.abs(x - 7.5) > w) return null; return y === 7 ? shade([170, 110, 70], 1) : shade([130, 90, 50], 0.85); }));
  addTile('crossbow', outline((x, y) => { if (x + y === 15 && x >= 3 && x <= 12) return shade(handle, 0.9); const d = Math.hypot(x - 11, y - 4); if (Math.abs(d - 5) < 0.8 && x < 12 && y > 3) return shade([110, 110, 114], 1.1); if (Math.abs(x - y + 2) < 0.6 && x > 5 && x < 12) return [220, 220, 220, 255]; return null; }));
  addTile('heart_of_the_sea', outline((x, y) => { const d = Math.hypot(x - 7.5, y - 8); return d < 4.6 ? shade(d < 2 ? [120, 220, 255] : [40, 120, 200], 0.8 + (x < 7 ? 0.3 : 0)) : null; }));
  addTile('diamond', outline((x, y) => { const d = Math.abs(x - 7.5) + Math.abs(y - 8) * 1.15; if (d > 6) return null; return shade([96, 232, 222], (x < 7 && y < 8 ? 1.25 : 0.85) + (d < 2 ? 0.2 : 0)); }));
  const powB = blob(7.5, 9.5, 4.2, 11);
  addTile('gunpowder', outline((x, y) => powB(x, y) && y > 4 ? shade([88, 88, 90], 0.7 + hash3i(x, y, 3, 3) * 0.7) : null));
  addTile('bone', outline((x, y) => { const on = Math.abs(x + y - 15) < 1 && x >= 4 && x <= 11, knob = Math.hypot(x - 3, y - 11) < 1.8 || Math.hypot(x - 5, y - 13) < 1.5 || Math.hypot(x - 11, y - 3) < 1.8 || Math.hypot(x - 13, y - 5) < 1.5; return on || knob ? shade([232, 226, 206], 0.9 + (x - y) * 0.01) : null; }));
  addTile('string', outline((x, y) => Math.abs(y - (8 + Math.sin(x * 0.9) * 3)) < 0.6 && x > 1 && x < 15 ? [236, 236, 236, 255] : null));
  addTile('flint', outline((x, y) => { const d = Math.hypot((x - 7.5) * 1.1, y - 8.5); return d < 4.8 + Math.sin(Math.atan2(y - 8.5, x - 7.5) * 3) * 0.8 ? shade([60, 60, 64], 0.8 + (x < 7 ? 0.35 : 0) + hash3i(x, y, 7, 7) * 0.2) : null; }));
  addTile('spider_eye', outline((x, y) => { const d = Math.hypot(x - 7.5, y - 8); return d < 4.5 ? (d < 1.6 ? [40, 10, 10, 255] : shade([180, 40, 50], 0.85 + (x < 7 && y < 7 ? 0.3 : 0))) : null; }));
  addTile('arrow', outline((x, y) => {
    if (x + y === 15 && x >= 3 && x <= 11) return shade(handle, 0.9 + (x % 2) * 0.15);
    if ((x >= 11 && y <= 4 && x - y >= 7 && x + y <= 17) || (x === 12 && y === 3)) return shade([130, 130, 135], 1.1);
    if ((x <= 4 && y >= 11 && Math.abs(x + y - 15) <= 2)) return [236, 236, 236, 255]; return null; }));
  addTile('bow', outline((x, y) => {
    const d = Math.hypot(x - 1, y - 15); if (Math.abs(d - 12.2) < 0.9 && x >= 1 && y <= 14) return shade(handle, 0.85 + (x % 2) * 0.15);
    if (x === y - 1 + 0 && false) return null; if (Math.abs(x - y) < 0.6 && x >= 2 && x <= 13) return [220, 220, 220, 255]; return null; }));
  addTile('flint_and_steel', outline((x, y) => {
    if (Math.abs(x - 5) <= 1 && y >= 3 && y <= 12 && !(x === 5 && y > 4 && y < 11)) return shade([150, 150, 156], 1.0);
    const d = Math.hypot(x - 11, y - 10); return d < 3 ? shade([60, 60, 64], 0.9 + (x < 11 ? 0.3 : 0)) : null; }));
}
