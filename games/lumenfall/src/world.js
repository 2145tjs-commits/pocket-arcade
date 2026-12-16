'use strict';
const CS = 16, WH = 96, SEA = 40;
const CHUNK_VOL = CS * CS * WH;
const idx3 = (x, y, z) => (y * CS + z) * CS + x;
const ckey = (cx, cz) => cx + ',' + cz;

// ore layers, scaled from Minecraft 1.18+ (its y -64..320 squeezed into this world's 0..96, sea level 40):
// [stone ore, deepslate ore, hash offset, vein cell size, rate, density by height]
const otri = (y, a, p, b) => y < a || y > b ? 0 : y <= p ? (y - a) / Math.max(1, p - a) : (b - y) / Math.max(1, b - p);
const ORE_LAYERS = [
  [9, 48, 21, 3, 0.014, (y) => otri(y, 20, 52, 86) + (y > 60 ? 0.3 : 0)],      // coal: everywhere above deepslate, most around sea level and in mountains
  [10, 49, 23, 2, 0.0157, (y) => otri(y, 10, 25, 40) + (y > 58 ? 0.35 : 0)],  // iron: a band under the surface, plus mountain tops
  [43, 50, 25, 2, 0.0103, (y) => otri(y, 14, 35, 56)],                         // copper: around y 35
  [44, 51, 27, 2, 0.0035, (y) => otri(y, 1, 15, 31)],                          // gold: deep
  [45, 52, 29, 2, 0.0109, (y) => y <= 25 ? (25 - y) / 25 * 0.7 + 0.3 : 0],     // redstone: more the deeper you go
  [46, 53, 31, 2, 0.0039, (y) => otri(y, 8, 20, 32)],                          // lapis: around y 20
  [26, 54, 33, 2, 0.0031, (y) => y <= 18 ? (18 - y) / 18 * 0.7 + 0.3 : 0],     // diamond: near bedrock
];

// light opacity per block id
const LIGHT_OP = new Uint8Array(256);
const IS_OPAQUE = new Uint8Array(256), IS_SOLID = new Uint8Array(256), EMIT = new Uint8Array(256);
function initBlockTables() {
  for (let i = 0; i < 256; i++) { LIGHT_OP[i] = 0; IS_OPAQUE[i] = 0; IS_SOLID[i] = 0; EMIT[i] = 0; }
  for (const b of BLOCKS) {
    if (!b) continue;
    IS_OPAQUE[b.id] = b.opaque ? 1 : 0; IS_SOLID[b.id] = b.solid ? 1 : 0; EMIT[b.id] = b.light;
    LIGHT_OP[b.id] = b.opaque ? 15 : b.id === B.WATER ? 2 : (b.mat === MAT.LEAVES ? 1 : 0);
  }
}

class Chunk {
  constructor(cx, cz) {
    this.cx = cx; this.cz = cz; this.blocks = new Uint8Array(CHUNK_VOL); this.light = new Uint8Array(CHUNK_VOL);
    this.state = 0; // 0 empty, 1 generated, 2 lit, 3 meshed
    this.needsLight = false; this.needsMesh = false;
    this.mesh = null; this.water = null; // GPU handles (renderer)
    this.heightmap = new Uint8Array(CS * CS);
  }
}

class World {
  constructor(seed, edits, dim) {
    initBlockTables();
    this.seed = seed | 0; this.dim = dim || 'overworld'; this.noSky = this.dim === 'nether'; // the Nether has a ceiling and no sky light
    this.chunks = new Map();
    this.edits = new Map(); // key -> Map(index -> id)
    if (edits) for (const k in edits) this.edits.set(k, new Map(edits[k]));
    this.nCont = new Noise(seed); this.nDetail = new Noise(seed + 1); this.nRidge = new Noise(seed + 2);
    this.nTemp = new Noise(seed + 3); this.nMoist = new Noise(seed + 4); this.nCave1 = new Noise(seed + 5);
    this.nCave2 = new Noise(seed + 6); this.nCave3 = new Noise(seed + 7); this.nFloor = new Noise(seed + 8);
    this.nRav = new Noise(seed + 9); this.nRav2 = new Noise(seed + 10); this.nCave4 = new Noise(seed + 11); this.nWeird = new Noise(seed + 12);
    this.lootTags = new Map(); this.containers = new Map(); this.structCache = new Map();
    this.lightQueue = new Int32Array(1 << 21);
    this.regionB = new Uint8Array(48 * 48 * WH); this.regionS = new Uint8Array(48 * 48 * WH); this.regionL = new Uint8Array(48 * 48 * WH);
    this.padB = new Uint8Array(18 * 18 * WH); this.padL = new Uint8Array(18 * 18 * WH);
    this.scratch = new ArrayBuffer(4 * 1024 * 1024);
    this.scratchW = new ArrayBuffer(2 * 1024 * 1024);
    this.dirtyQueue = [];
  }

  // ---------------- terrain ----------------
  column(x, z) {
    const c = this.nCont.fbm2(x / 320, z / 320, 4) * 1.6 + 0.2;
    const land = smoothstep(-0.12, 0.18, c);
    const hills = this.nDetail.fbm2(x / 70, z / 70, 3) * 9 * land;
    const r = 1 - Math.abs(this.nRidge.fbm2(x / 150, z / 150, 3) * 2.2);
    const mountains = Math.pow(clamp(r, 0, 1), 3) * 44 * smoothstep(0.08, 0.45, c);
    let h = SEA - 3 + c * 28 + hills + mountains + this.nDetail.n2(x / 11, z / 11) * 1.3;
    h = clamp(Math.floor(h), 4, WH - 10);
    const temp = this.nTemp.fbm2(x / 450, z / 450, 2) * 4.35 - Math.max(0, h - SEA) * 0.012;
    const moist = this.nMoist.fbm2(x / 260, z / 260, 2) * 4.35;
    const weird = this.nWeird.fbm2(x / 200, z / 200, 2) * 4.3;
    // mushroom islands rise out of the open ocean
    const mush = c < -0.05 ? this.nWeird.n2(x / 110 + 300, z / 110 - 200) : 0;
    if (mush > 0.3) { const k = smoothstep(0.3, 0.4, mush); h = Math.round(h * (1 - k) + (SEA + 2 + (mush - 0.4) * 25 + this.nDetail.n2(x / 9, z / 9) * 1.5) * k); }
    let biome = mush > 0.34 && h >= SEA ? 'mushroom_fields' : this.pickBiome(x, z, h, c, temp, moist, weird);
    if (biome === 'swamp') h = Math.round(SEA + (h - SEA) * 0.3 + this.nDetail.n2(x / 7, z / 7) * 0.8);
    else if (biome === 'badlands') { const t = clamp(this.nDetail.fbm2(x / 45 + 50, z / 45, 2) * 2.2, 0, 1); h = Math.min(WH - 12, h + Math.floor(t * 18 / 4) * 4); }
    return { h, biome, temp, moist, B: BIOMES[biome] };
  }

  generate(ch) {
    if (this.dim !== 'overworld') {
      if (this.dim === 'nether') this.genNether(ch); else this.genEnd(ch);
      const ed = this.edits.get(ckey(ch.cx, ch.cz)); if (ed) for (const [i, id] of ed) ch.blocks[i] = id;
      this.updateHeightmap(ch); ch.state = 1; return;
    }
    const bx = ch.cx * CS, bz = ch.cz * CS, bl = ch.blocks, seed = this.seed;
    const cols = new Array(CS * CS);
    for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
      const wx = bx + x, wz = bz + z, col = this.column(wx, wz); cols[z * CS + x] = col;
      const h = col.h, beach = h <= SEA + 1 && h >= SEA - 3, under = h < SEA;
      const BI = col.B;
      let top = BI.top || B.GRASS, fill = BI.fill || B.DIRT;
      if (beach && !BI.snowy && top !== B.STONE) { top = BI.bands ? B.RED_SAND : B.SAND; fill = top; }
      if (beach && BI.snowy) { top = B.SNOW_BLOCK; fill = B.SAND; }
      if (under) {
        const f = this.nFloor.n2(wx / 18, wz / 18);
        if (h < SEA - 6) { top = f > 0.25 ? B.CLAY : f < -0.2 ? B.GRAVEL : B.SAND; fill = top === B.CLAY ? B.CLAY : B.SAND; }
        else { top = BI.clay ? (f > 0 ? B.CLAY : B.DIRT) : B.SAND; fill = top === B.DIRT ? B.DIRT : B.SAND; }
      }
      for (let y = 0; y < WH; y++) {
        let id = B.AIR;
        if (y === 0 || (y <= 2 && hash3i(wx, y, wz, seed) < 0.5)) id = B.BEDROCK;
        else if (y < h - 3) {
          const deep = y < 14 || (y < 19 && hash3i(wx, y, wz, seed + 30) < (19 - y) / 5); // deepslate below, dithered edge
          id = col.biome === 'desert' && y > h - 9 ? B.SANDSTONE : BI.bands && y > h - 20 && y > SEA - 4 ? this.bandAt(wx, y, wz) : deep ? B.DEEPSLATE : B.STONE;
          if (id === B.STONE || id === B.DEEPSLATE) {
            if (y < 24 && this.nCave4.n3(wx / 40, y / 20, wz / 40) > 0.55) id = B.TUFF; // tuff blobs deep down
            for (const [ore, dOre, off, cell, rate, dens] of ORE_LAYERS) {
              const d = dens(y); if (!d) continue;
              if (hash3i(Math.floor(wx / cell), Math.floor(y / cell), Math.floor(wz / cell), seed + off) < rate * d && hash3i(wx, y, wz, seed + off + 1) < 0.62) { id = deep ? dOre : ore; break; }
            }
            if (y > 46 && h > SEA + 22 && hash3i(wx, y, wz, seed + 35) < 0.0012) id = B.EMERALD_ORE; // emeralds: single blocks inside mountains
          }
        }
        else if (y < h) id = BI.bands && !under && !beach ? (y > h - 2 ? fill : this.bandAt(wx, y, wz)) : fill;
        else if (y === h) id = top;
        else if (y <= SEA) id = y === SEA && BI.frozen ? B.ICE : B.WATER;
        bl[idx3(x, y, z)] = id;
      }
      // caves: spaghetti tunnels, big cheese caverns deep down, and the odd ravine; the lowest air fills with lava
      const caveTop = under ? h - 6 : h - 1;
      const rv = Math.abs(this.nRav.n2(wx / 150, wz / 150)), rvOn = !under && this.nRav2.n2(wx / 300, wz / 300) > 0.35, rvFloor = 12 + Math.floor((this.nRav2.n2(wx / 40, wz / 40) + 1) * 5);
      for (let y = 3; y < caveTop; y++) {
        const a = this.nCave1.n3(wx / 34, y / 22, wz / 34), b = this.nCave2.n3(wx / 34, y / 22, wz / 34);
        let carve = a * a + b * b < 0.0045 * (y > h - 6 ? 0.6 : 1);
        if (!carve && y < 34) carve = this.nCave3.n3(wx / 56, y / 26, wz / 56) > 0.42 - (34 - y) * 0.004;
        if (!carve && rvOn && y >= rvFloor) carve = rv < 0.005 + (y - rvFloor) / Math.max(8, h - rvFloor) * 0.016;
        if (carve) { const i = idx3(x, y, z); if (bl[i] !== B.BEDROCK) bl[i] = y <= 6 ? B.LAVA : B.AIR; }
      }
      this.decorateCaves(ch, bl, x, z, wx, wz, h);
    }
    ch.biomes = new Uint8Array(CS * CS); for (let i = 0; i < CS * CS; i++) ch.biomes[i] = cols[i].B.tint;
    // trees and big features (deterministic per column, so they can cross chunk borders)
    const put = (x, y, z, id, force) => {
      const lx = x - bx, lz = z - bz; if (lx < 0 || lz < 0 || lx >= CS || lz >= CS || y <= 0 || y >= WH) return;
      const i = idx3(lx, y, lz), cur = bl[i];
      if (force ? cur !== B.BEDROCK : (cur === B.AIR || cur === B.TALL_GRASS || cur === B.SNOW_BLOCK && id === B.PACKED_ICE)) bl[i] = id;
    };
    for (let tz = -6; tz < CS + 6; tz++) for (let tx = -6; tx < CS + 6; tx++) {
      const wx = bx + tx, wz = bz + tz, rr = hash3i(wx, 7, wz, seed + 99);
      if (rr > 0.07) continue;
      const inside = tx >= 0 && tz >= 0 && tx < CS && tz < CS, col = inside ? cols[tz * CS + tx] : this.column(wx, wz), BI = col.B;
      if (!BI.dens || rr > BI.dens || !BI.trees || col.h < (BI.wetTrees ? SEA - 2 : SEA + 1)) continue;
      let pick = hash3i(wx, 3, wz, seed) * BI.trees.reduce((a, t) => a + t[1], 0), kind = BI.trees[0][0];
      for (const [k, wgt] of BI.trees) { pick -= wgt; if (pick <= 0) { kind = k; break; } }
      if (inside && kind !== 'ice_spike') { const g = bl[idx3(tx, col.h, tz)]; if (!TREE_GROUND.has(g) && !(BI.wetTrees && (g === B.CLAY || g === B.DIRT || g === B.SAND))) continue; if (g !== B.MYCELIUM && g !== B.PODZOL) bl[idx3(tx, col.h, tz)] = B.DIRT; }
      this.placeTree(kind, wx, wz, col.h + 1, put, seed);
    }
    // ground plants
    for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
      const col = cols[z * CS + x], y = col.h + 1; if (y >= WH) continue;
      const ground = bl[idx3(x, col.h, z)];
      if ((ground === B.GRASS || ground === B.SAND) && y === SEA + 1 && bl[idx3(x, y, z)] === B.AIR && hash3i(bx + x, 4, bz + z, seed + 7) < 0.12) { // sugar cane at the waterline
        const wet = (xx, zz) => xx >= 0 && zz >= 0 && xx < CS && zz < CS && bl[idx3(xx, SEA, zz)] === B.WATER;
        if (wet(x + 1, z) || wet(x - 1, z) || wet(x, z + 1) || wet(x, z - 1)) { const ht = 1 + Math.floor(hash3i(bx + x, 5, bz + z, seed + 7) * 3); for (let k = 0; k < ht; k++) bl[idx3(x, y + k, z)] = B.SUGAR_CANE; continue; }
      }
      const BI = col.B, r = hash3i(bx + x, 1, bz + z, seed + 5);
      if (BI.lily && col.h < SEA && bl[idx3(x, SEA, z)] === B.WATER && bl[idx3(x, SEA + 1, z)] === B.AIR && r < BI.lily) { bl[idx3(x, SEA + 1, z)] = B.LILY_PAD; continue; }
      if (bl[idx3(x, y, z)] !== B.AIR) continue;
      if (BI.sand) { if (ground === B.SAND || ground === B.RED_SAND || (ground >= B.TERRACOTTA && ground <= B.BROWN_TERRACOTTA)) { if (BI.cactus && r < BI.cactus && ground !== B.TERRACOTTA) { const ht = 1 + Math.floor(hash3i(bx + x, 3, bz + z, seed + 6) * 3); for (let k = 0; k < ht && y + k < WH; k++) bl[idx3(x, y + k, z)] = B.CACTUS; } else if (r > 0.5 && r < 0.5 + BI.plants[0][1]) bl[idx3(x, y, z)] = BI.plants[0][0]; } continue; }
      if (!GRASSY.has(ground)) continue;
      if (BI.pumpkins && r > 0.9985) { bl[idx3(x, y, z)] = B.PUMPKIN; continue; }
      let acc = 0; for (const [id, p] of BI.plants) { acc += p; if (r < acc) { if ((id === B.RED_MUSHROOM || id === B.BROWN_MUSHROOM) || ground !== B.MYCELIUM) bl[idx3(x, y, z)] = id; break; } }
    }
    if (this.genStructures) this.genStructures(ch, cols);
    // player edits
    const ed = this.edits.get(ckey(ch.cx, ch.cz));
    if (ed) for (const [i, id] of ed) bl[i] = id;
    this.updateHeightmap(ch);
    ch.state = 1;
  }

  updateHeightmap(ch) {
    for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
      let y = WH - 1; while (y > 0 && !IS_SOLID[ch.blocks[idx3(x, y, z)]] && ch.blocks[idx3(x, y, z)] !== B.WATER) y--;
      ch.heightmap[z * CS + x] = y;
    }
  }

  // ---------------- lighting ----------------
  // Light for a chunk is solved over its 3x3 neighbourhood so light crossing borders is exact within 15 blocks.
  computeLight(ch) {
    const R = 48, RB = this.regionB, RS = this.regionS, RL = this.regionL, Q = this.lightQueue, QM = Q.length - 1;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const n = this.chunks.get(ckey(ch.cx + dx, ch.cz + dz));
      const ox = (dx + 1) * CS, oz = (dz + 1) * CS;
      for (let y = 0; y < WH; y++) for (let z = 0; z < CS; z++) {
        const ri = (y * R + oz + z) * R + ox, ci = (y * CS + z) * CS;
        if (n && n.state >= 1) RB.set(n.blocks.subarray(ci, ci + CS), ri);
        else RB.fill(B.STONE, ri, ri + CS);
      }
    }
    RS.fill(0); RL.fill(0);
    let qh = 0, qt = 0;
    // sky columns
    for (let z = 0; z < R; z++) for (let x = 0; x < R; x++) {
      let v = this.noSky ? 0 : 15;
      for (let y = WH - 1; y >= 0; y--) {
        const i = (y * R + z) * R + x, op = LIGHT_OP[RB[i]];
        if (op >= 15) break; v -= op; if (v <= 0) break; RS[i] = v;
      }
    }
    // seeds: lit cells next to darker transparent cells
    const SL = R * R;
    for (let y = 0; y < WH; y++) for (let z = 1; z < R - 1; z++) for (let x = 1; x < R - 1; x++) {
      const i = (y * R + z) * R + x, v = RS[i]; if (v < 2) continue;
      if ((RS[i + 1] < v - 1 && LIGHT_OP[RB[i + 1]] < 15) || (RS[i - 1] < v - 1 && LIGHT_OP[RB[i - 1]] < 15) ||
          (RS[i + R] < v - 1 && LIGHT_OP[RB[i + R]] < 15) || (RS[i - R] < v - 1 && LIGHT_OP[RB[i - R]] < 15) ||
          (y > 0 && RS[i - SL] < v - 1 && LIGHT_OP[RB[i - SL]] < 15)) { Q[qt++ & QM] = i; }
    }
    const spread = (L) => {
      while (qh !== qt) {
        const i = Q[qh++ & QM], v = L[i]; if (v <= 1) continue;
        const x = i % R, z = ((i / R) | 0) % R, y = (i / SL) | 0;
        const nb = [x > 0 ? i - 1 : -1, x < R - 1 ? i + 1 : -1, z > 0 ? i - R : -1, z < R - 1 ? i + R : -1, y > 0 ? i - SL : -1, y < WH - 1 ? i + SL : -1];
        for (let k = 0; k < 6; k++) {
          const j = nb[k]; if (j < 0) continue; const op = LIGHT_OP[RB[j]]; if (op >= 15) continue;
          const nv = v - 1 - op; if (nv > L[j]) { L[j] = nv; Q[qt++ & QM] = j; }
        }
      }
    };
    spread(RS);
    qh = qt = 0;
    for (let i = 0; i < RB.length; i++) { const e = EMIT[RB[i]]; if (e) { RL[i] = e; Q[qt++ & QM] = i; } }
    spread(RL);
    const L = ch.light;
    for (let y = 0; y < WH; y++) for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
      const ri = (y * R + z + CS) * R + x + CS; L[idx3(x, y, z)] = (RS[ri] << 4) | RL[ri];
    }
    ch.state = Math.max(ch.state, 2); ch.needsLight = false;
  }

  // ---------------- meshing ----------------
  buildMesh(ch) {
    const P = 18, PB = this.padB, PL = this.padL;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const n = this.chunks.get(ckey(ch.cx + dx, ch.cz + dz));
      const x0 = dx < 0 ? CS - 1 : 0, x1 = dx > 0 ? 1 : CS, z0 = dz < 0 ? CS - 1 : 0, z1 = dz > 0 ? 1 : CS;
      for (let y = 0; y < WH; y++) for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) {
        const px = x + dx * CS + 1, pz = z + dz * CS + 1;
        if (px < 0 || pz < 0 || px >= P || pz >= P) continue;
        const pi = (y * P + pz) * P + px;
        if (n && n.state >= 1) { const ci = idx3(x, y, z); PB[pi] = n.blocks[ci]; PL[pi] = n.state >= 2 ? n.light[ci] : 0xF0; }
        else { PB[pi] = B.STONE; PL[pi] = 0; }
      }
    }
    const opaque = new MeshWriter(this.scratch), water = new MeshWriter(this.scratchW);
    const pb = (x, y, z) => y < 0 ? B.BEDROCK : y >= WH ? B.AIR : PB[(y * P + z + 1) * P + x + 1];
    const pl = (x, y, z) => y < 0 ? 0 : y >= WH ? 0xF0 : PL[(y * P + z + 1) * P + x + 1];
    const bx = ch.cx * CS, bz = ch.cz * CS, biomes = ch.biomes;
    for (let y = 0; y < WH; y++) for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
      const id = PB[(y * P + z + 1) * P + x + 1]; if (id === B.AIR) continue;
      const def = BLOCKS[id];
      opaque.tint = def.fixedTint ? 31 : biomes ? biomes[z * CS + x] : 0;
      if (def.kind === 'plant' || def.kind === 'torch') {
        const h = hash3i(bx + x, y, bz + z, 3), ox = def.kind === 'plant' ? (h - 0.5) * 0.3 : 0, oz = def.kind === 'plant' ? (hash3i(bx + x, y, bz + z, 4) - 0.5) * 0.3 : 0;
        const l = pl(x, y, z), tile = TILE[def.tiles[1]];
        const s = def.kind === 'torch' ? 0.5 : 0.48;
        opaque.cross(x + 0.5 + ox, y, z + 0.5 + oz, s, tile, def.mat, l >> 4, l & 15, def.kind === 'plant');
        continue;
      }
      if (def.kind === 'flat') { // rails: a flat cut-out quad just above the floor
        const l = pl(x, y, z), S = (l >> 4) * 17, L = (l & 15) * 17, tile = TILE[def.tiles[1]], yy = y + 0.04;
        if (opaque.n + 4 <= opaque.cap) { opaque.vert(x, yy, z, 2, tile, def.mat, 0, S, L, 255, 2); opaque.vert(x + 1, yy, z, 2, tile, def.mat, 1, S, L, 255, 2); opaque.vert(x + 1, yy, z + 1, 2, tile, def.mat, 3, S, L, 255, 2); opaque.vert(x, yy, z + 1, 2, tile, def.mat, 2, S, L, 255, 2); opaque.quad(false); }
        continue;
      }
      if (def.kind === 'slab') { const l = pl(x, y, z), S = l >> 4, L = l & 15; opaque.box(x, y, z, x + 1, y + 0.5, z + 1, TILE[def.tiles[0]], def.mat, S, L); continue; }
      if (def.kind === 'skull') { const l = pl(x, y, z); opaque.box(x + 0.25, y, z + 0.25, x + 0.75, y + 0.5, z + 0.75, TILE[def.tiles[1]], def.mat, l >> 4, l & 15); continue; }
      if (def.kind === 'post') { // fences: a post plus rails toward neighbouring fences and walls
        const l = pl(x, y, z), S = l >> 4, L = l & 15, tile = TILE[def.tiles[1]];
        opaque.box(x + 0.375, y, z + 0.375, x + 0.625, y + 1, z + 0.625, tile, def.mat, S, L);
        const link = (id) => id === B.FENCE || IS_OPAQUE[id];
        if (link(pb(x + 1, y, z))) for (const h of [0.375, 0.75]) opaque.box(x + 0.625, y + h, z + 0.4375, x + 1, y + h + 0.1875, z + 0.5625, tile, def.mat, S, L);
        if (link(pb(x - 1, y, z))) for (const h of [0.375, 0.75]) opaque.box(x, y + h, z + 0.4375, x + 0.375, y + h + 0.1875, z + 0.5625, tile, def.mat, S, L);
        if (link(pb(x, y, z + 1))) for (const h of [0.375, 0.75]) opaque.box(x + 0.4375, y + h, z + 0.625, x + 0.5625, y + h + 0.1875, z + 1, tile, def.mat, S, L);
        if (link(pb(x, y, z - 1))) for (const h of [0.375, 0.75]) opaque.box(x + 0.4375, y + h, z, x + 0.5625, y + h + 0.1875, z + 0.375, tile, def.mat, S, L);
        continue;
      }
      if (def.kind === 'water') {
        const above = pb(x, y + 1, z), lowTop = above !== B.WATER;
        for (let f = 0; f < 6; f++) {
          const F = FACES[f], nid = pb(x + F.n[0], y + F.n[1], z + F.n[2]);
          if (nid === B.WATER || IS_OPAQUE[nid]) continue;
          if (f === 3 && IS_SOLID[nid]) continue;
          writeFace(water, F, x, y, z, TILE.sand, MAT.WATER, pb, pl, lowTop ? 0.875 : 1, true);
        }
        continue;
      }
      const tiles = def.tiles;
      for (let f = 0; f < 6; f++) {
        const F = FACES[f], nid = pb(x + F.n[0], y + F.n[1], z + F.n[2]);
        if (IS_OPAQUE[nid]) continue;
        if (nid === id && def.kind === 'cutout' && id === B.GLASS) continue;
        const tile = TILE[f === 2 ? tiles[0] : f === 3 ? tiles[2] : tiles[1]];
        let mat = def.mat; if (id === B.GRASS && f === 2) mat = MAT.GRASS;
        writeFace(opaque, F, x, y, z, tile, mat, pb, pl, 1, false);
      }
    }
    ch.needsMesh = false;
    return { opaque: opaque.finish(), water: water.finish() };
  }

  // ---------------- access ----------------
  getChunk(cx, cz) { return this.chunks.get(ckey(cx, cz)); }
  getBlock(x, y, z) {
    if (y < 0) return B.BEDROCK; if (y >= WH) return B.AIR;
    const cx = Math.floor(x / CS), cz = Math.floor(z / CS), ch = this.chunks.get(ckey(cx, cz));
    if (!ch || ch.state < 1) return B.STONE;
    return ch.blocks[idx3(x - cx * CS, y, z - cz * CS)];
  }
  getLight(x, y, z) {
    if (y >= WH) return 0xF0; if (y < 0) return 0;
    const cx = Math.floor(x / CS), cz = Math.floor(z / CS), ch = this.chunks.get(ckey(cx, cz));
    if (!ch || ch.state < 2) return this.noSky ? 0 : 0xF0;
    return ch.light[idx3(x - cx * CS, y, z - cz * CS)];
  }
  setBlock(x, y, z, id) {
    if (y < 0 || y >= WH) return false;
    const cx = Math.floor(x / CS), cz = Math.floor(z / CS), ch = this.chunks.get(ckey(cx, cz));
    if (!ch || ch.state < 1) return false;
    const i = idx3(x - cx * CS, y, z - cz * CS); ch.blocks[i] = id;
    const k = ckey(cx, cz); if (!this.edits.has(k)) this.edits.set(k, new Map()); this.edits.get(k).set(i, id);
    this.updateHeightmap(ch);
    // relight/remesh this chunk now, neighbours within light range next frames
    this.computeLight(ch); ch.needsMesh = true; this.urgent = ch;
    const lx = x - cx * CS, lz = z - cz * CS;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      if ((dx < 0 && lx > 14) || (dx > 0 && lx < 1) || (dz < 0 && lz > 14) || (dz > 0 && lz < 1)) {
        const n = this.chunks.get(ckey(cx + dx, cz + dz));
        if (n && n.state >= 2) { n.needsLight = true; n.needsMesh = true; if (!this.dirtyQueue.includes(n)) this.dirtyQueue.push(n); }
      }
    }
    return true;
  }
  isSolid(x, y, z) { return IS_SOLID[this.getBlock(x, y, z)] === 1; }
  surfaceY(x, z) {
    const cx = Math.floor(x / CS), cz = Math.floor(z / CS), ch = this.chunks.get(ckey(cx, cz));
    if (!ch || ch.state < 1) return -1; return ch.heightmap[(z - cz * CS) * CS + (x - cx * CS)];
  }

  // voxel DDA
  raycast(o, d, maxD, hitWater) {
    let x = Math.floor(o[0]), y = Math.floor(o[1]), z = Math.floor(o[2]);
    const sx = Math.sign(d[0]), sy = Math.sign(d[1]), sz = Math.sign(d[2]);
    const tdx = Math.abs(1 / d[0]), tdy = Math.abs(1 / d[1]), tdz = Math.abs(1 / d[2]);
    let tx = (sx > 0 ? x + 1 - o[0] : o[0] - x) * tdx, ty = (sy > 0 ? y + 1 - o[1] : o[1] - y) * tdy, tz = (sz > 0 ? z + 1 - o[2] : o[2] - z) * tdz;
    if (!isFinite(tx)) tx = Infinity; if (!isFinite(ty)) ty = Infinity; if (!isFinite(tz)) tz = Infinity;
    let face = [0, 0, 0], t = 0;
    for (let i = 0; i < 64 && t <= maxD; i++) {
      const id = this.getBlock(x, y, z);
      if (id !== B.AIR && (id !== B.WATER || hitWater)) return { x, y, z, id, face, t };
      if (tx < ty && tx < tz) { x += sx; t = tx; tx += tdx; face = [-sx, 0, 0]; }
      else if (ty < tz) { y += sy; t = ty; ty += tdy; face = [0, -sy, 0]; }
      else { z += sz; t = tz; tz += tdz; face = [0, 0, -sz]; }
    }
    return null;
  }

  // many blocks at once (explosions): relight each touched chunk once instead of once per block
  setBlocks(list) {
    const touched = new Map();
    for (const [x, y, z, id] of list) {
      if (y < 0 || y >= WH) continue;
      const cx = Math.floor(x / CS), cz = Math.floor(z / CS), k = ckey(cx, cz), ch = this.chunks.get(k), i = idx3(x - cx * CS, y, z - cz * CS);
      if (!this.edits.has(k)) this.edits.set(k, new Map()); this.edits.get(k).set(i, id);
      if (!ch || ch.state < 1) continue;
      ch.blocks[i] = id; touched.set(k, ch);
    }
    for (const ch of touched.values()) {
      this.updateHeightmap(ch); this.computeLight(ch); ch.needsMesh = true;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue; const n = this.chunks.get(ckey(ch.cx + dx, ch.cz + dz));
        if (n && n.state >= 2 && !touched.has(ckey(n.cx, n.cz))) { n.needsLight = true; n.needsMesh = true; if (!this.dirtyQueue.includes(n)) this.dirtyQueue.push(n); }
      }
    }
    const first = touched.values().next().value; if (first) this.urgent = first;
  }
  // edits from other players: apply now if the chunk is here, otherwise remember it for when it generates
  applyEdit(x, y, z, id) {
    if (y < 0 || y >= WH) return;
    if (this.getBlock(x, y, z) === id) return;
    if (this.setBlock(x, y, z, id)) return;
    const cx = Math.floor(x / CS), cz = Math.floor(z / CS), k = ckey(cx, cz);
    if (!this.edits.has(k)) this.edits.set(k, new Map()); this.edits.get(k).set(idx3(x - cx * CS, y, z - cz * CS), id);
  }
  serializeEdits() { const o = {}; for (const [k, m] of this.edits) o[k] = [...m]; return o; }
}

// ---------------- mesh building helpers ----------------
// vertex: float32 x,y,z | u8 face, tile, mat, corner | u8 sky, block, ao, flags  (20 bytes)
class MeshWriter {
  constructor(buf) { this.buf = buf; this.f = new Float32Array(buf); this.u = new Uint8Array(buf); this.n = 0; this.ind = []; this.cap = buf.byteLength / 20; this.tint = 0; }
  vert(x, y, z, face, tile, mat, corner, sky, blk, ao, flags) {
    if (this.n >= this.cap) return false;
    const o = this.n * 5; this.f[o] = x; this.f[o + 1] = y; this.f[o + 2] = z;
    const b = o * 4 + 12; this.u[b] = face; this.u[b + 1] = tile; this.u[b + 2] = mat; this.u[b + 3] = corner;
    this.u[b + 4] = sky; this.u[b + 5] = blk; this.u[b + 6] = ao; this.u[b + 7] = (flags & 7) | (this.tint << 3); this.n++; return true;
  }
  quad(flip) { const b = this.n - 4; if (flip) this.ind.push(b + 1, b + 2, b + 3, b + 1, b + 3, b); else this.ind.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  box(x0, y0, z0, x1, y1, z1, tile, mat, sky, blk) {
    const S = sky * 17, L = blk * 17;
    for (const F of FACES) {
      if (this.n + 4 > this.cap) return;
      for (let k = 0; k < 4; k++) { const [u, v] = F.uv[k], p = F.p(u, v); this.vert(x0 + p[0] * (x1 - x0), y0 + p[1] * (y1 - y0), z0 + p[2] * (z1 - z0), F.i, tile, mat, u | (v << 1), S, L, 255, 0); }
      this.quad(false);
    }
  }
  cross(cx, y, cz, s, tile, mat, sky, blk, wave) {
    const ft = wave ? 3 : 2;
    const S = sky * 17, L = blk * 17;
    const planes = [[[-s, -s], [s, s]], [[-s, s], [s, -s]]];
    for (const [[ax, az], [bx2, bz2]] of planes) {
      for (const side of [0, 1]) {
        if (this.n + 4 > this.cap) return;
        const p0 = side ? [cx + bx2, cz + bz2] : [cx + ax, cz + az], p1 = side ? [cx + ax, cz + az] : [cx + bx2, cz + bz2];
        this.vert(p0[0], y + 1, p0[1], 2, tile, mat, 0, S, L, 255, ft);
        this.vert(p1[0], y + 1, p1[1], 2, tile, mat, 1, S, L, 255, ft);
        this.vert(p1[0], y, p1[1], 2, tile, mat, 3, S, L, 255, 2);
        this.vert(p0[0], y, p0[1], 2, tile, mat, 2, S, L, 255, 2);
        this.quad(false);
      }
    }
  }
  finish() {
    if (!this.n) return null;
    const v = this.buf.slice(0, this.n * 20), idx = this.n > 65535 ? new Uint32Array(this.ind) : new Uint16Array(this.ind);
    return { verts: v, indices: idx, count: this.ind.length };
  }
}

// faces: n, u axis, v axis (v points "down" the texture), point(u,v)
const FACES = (() => {
  const defs = [
    { n: [1, 0, 0], p: (u, v) => [1, 1 - v, 1 - u] },
    { n: [-1, 0, 0], p: (u, v) => [0, 1 - v, u] },
    { n: [0, 1, 0], p: (u, v) => [u, 1, v] },
    { n: [0, -1, 0], p: (u, v) => [u, 0, 1 - v] },
    { n: [0, 0, 1], p: (u, v) => [u, 1 - v, 1] },
    { n: [0, 0, -1], p: (u, v) => [1 - u, 1 - v, 0] },
  ];
  return defs.map((d, i) => {
    let uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const c = uv.map(([u, v]) => d.p(u, v));
    const e1 = [c[1][0] - c[0][0], c[1][1] - c[0][1], c[1][2] - c[0][2]], e2 = [c[2][0] - c[0][0], c[2][1] - c[0][1], c[2][2] - c[0][2]];
    if (V3.dot(V3.cross(e1, e2), d.n) < 0) uv = [uv[0], uv[3], uv[2], uv[1]];
    const pu0 = d.p(0, 0), pu1 = d.p(1, 0), pv1 = d.p(0, 1);
    const ua = [pu1[0] - pu0[0], pu1[1] - pu0[1], pu1[2] - pu0[2]], va = [pv1[0] - pu0[0], pv1[1] - pu0[1], pv1[2] - pu0[2]];
    return { i, n: d.n, p: d.p, uv, ua, va };
  });
})();

function writeFace(w, F, x, y, z, tile, mat, pb, pl, topH, isWater) {
  if (w.n + 4 > w.cap) return;
  const fx = x + F.n[0], fy = y + F.n[1], fz = z + F.n[2];
  const aos = [];
  for (let k = 0; k < 4; k++) {
    const [u, v] = F.uv[k];
    const s1 = [F.ua[0] * (u ? 1 : -1), F.ua[1] * (u ? 1 : -1), F.ua[2] * (u ? 1 : -1)];
    const s2 = [F.va[0] * (v ? 1 : -1), F.va[1] * (v ? 1 : -1), F.va[2] * (v ? 1 : -1)];
    const b1 = pb(fx + s1[0], fy + s1[1], fz + s1[2]), b2 = pb(fx + s2[0], fy + s2[1], fz + s2[2]);
    const bc = pb(fx + s1[0] + s2[0], fy + s1[1] + s2[1], fz + s1[2] + s2[2]);
    const o1 = IS_OPAQUE[b1], o2 = IS_OPAQUE[b2], oc = IS_OPAQUE[bc];
    const ao = isWater ? 3 : (o1 && o2) ? 0 : 3 - (o1 + o2 + oc);
    let sky = 0, blk = 0, cnt = 0;
    const add = (lx, ly, lz, ok) => { if (!ok) return; const l = pl(lx, ly, lz); sky += l >> 4; blk += l & 15; cnt++; };
    add(fx, fy, fz, true);
    add(fx + s1[0], fy + s1[1], fz + s1[2], !o1);
    add(fx + s2[0], fy + s2[1], fz + s2[2], !o2);
    add(fx + s1[0] + s2[0], fy + s1[1] + s2[1], fz + s1[2] + s2[2], !oc && !(o1 && o2));
    // the face's own cell might be opaque-adjacent (e.g. bottom of world); fall back to own cell
    if (!cnt) { const l = pl(x, y, z); sky = l >> 4; blk = l & 15; cnt = 1; }
    const p = F.p(u, v);
    let py = p[1]; if (topH !== 1 && py > 0.5) py = topH;
    w.vert(x + p[0], y + py, z + p[2], F.i, tile, mat, (u | (v << 1)), Math.round(sky / cnt * 17), Math.round(blk / cnt * 17), ao * 85, mat === MAT.LEAVES ? 3 : mat === MAT.GLASS ? 2 : 0);
    aos.push(ao);
  }
  w.quad(aos[0] + aos[2] < aos[1] + aos[3]);
}
