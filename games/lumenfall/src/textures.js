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

  // ---------- item icons ----------
  const toolColors = { wood: [162, 130, 78], stone: [130, 130, 132], iron: [222, 222, 226] };
  const handle = [118, 86, 50];
  const shapes = {
    pick: (x, y) => { const d = Math.hypot(x - 4, y - 11); if (Math.abs(d - 8.6) < 1.05 && x >= 3 && y <= 12) return 'm'; if (x + y === 15 && x >= 2 && x <= 11) return 'h'; return null; },
    sword: (x, y) => { if (Math.abs(x + y - 15) <= 1 && x >= 6 && x <= 13 && y >= 2) return 'm'; if (Math.abs(x - y + 5) < 0.6 && x >= 3 && x <= 7) return 'g'; if (x + y === 15 && x >= 1 && x <= 5) return 'h'; return null; },
    axe: (x, y) => { if (x >= 7 && x <= 12 && y >= 1 && y <= 7 && x + y >= 10 && x - y >= 2) return 'm'; if (x + y === 15 && x >= 2 && x <= 11) return 'h'; return null; },
    shovel: (x, y) => { if (Math.hypot(x - 11.5, y - 3.5) < 3) return 'm'; if (x + y === 15 && x >= 2 && x <= 9) return 'h'; return null; },
  };
  const outline = (mask) => (x, y, r) => {
    const c = mask(x, y, r); if (c) return c;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = mask(x + dx, y + dy, 0.5); if (n && n[3] > 0) return [30, 24, 20, 255]; }
    return [0, 0, 0, 0];
  };
  for (const mat of ['wood', 'stone', 'iron']) for (const type of ['pick', 'sword', 'axe', 'shovel']) {
    const mc = toolColors[mat];
    addTile(`${mat}_${type}`, outline((x, y, r) => {
      if (x < 0 || y < 0 || x > 15 || y > 15) return null;
      const s = shapes[type](x, y); if (!s) return null;
      if (s === 'h') return shade(handle, 0.85 + (x % 2) * 0.15);
      if (s === 'g') return shade([90, 70, 50], 1);
      const hl = (x - y) * 0.015; return shade(mc, 0.82 + hl + (mat === 'iron' ? 0.1 : 0));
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
}
