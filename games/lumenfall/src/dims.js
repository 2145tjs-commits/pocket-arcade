'use strict';
// Other dimensions: the Nether (and, later in this file, the End). Each dimension is its own World with its own edits;
// the game swaps worlds when you go through a portal.

const NETHER_LAVA = 22, FORT_REGION = 128;

World.prototype.netherSolid = function (x, y, z) {
  if (y <= 0 || y >= WH - 1) return true;
  const d = this.nCave1.n3(x / 44, y / 26, z / 44) + this.nCave2.n3(x / 14, y / 10, z / 14) * 0.3;
  return d + Math.max(0, (20 - y) / 9) + Math.max(0, (y - 82) / 7) > 0.16;
};
World.prototype.netherBiome = function (x, z) { const b = this.nTemp.fbm2(x / 190, z / 190, 2); return b < -0.28 ? 'soul' : b > 0.3 ? 'crimson' : 'wastes'; };

World.prototype.genNether = function (ch) {
  const bx = ch.cx * CS, bz = ch.cz * CS, bl = ch.blocks, seed = this.seed;
  const solid = new Uint8Array(WH);
  for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
    const wx = bx + x, wz = bz + z, biome = this.netherBiome(wx, wz);
    for (let y = 0; y < WH; y++) solid[y] = this.netherSolid(wx, y, wz) ? 1 : 0;
    const glowCell = hash3i(wx >> 2, 7, wz >> 2, seed + 140) < 0.07;
    for (let y = 0; y < WH; y++) {
      let id;
      if (y === 0 || (y <= 3 && hash3i(wx, y, wz, seed) < 0.5) || y === WH - 1 || (y >= WH - 4 && hash3i(wx, y, wz, seed + 1) < 0.5)) id = B.BEDROCK;
      else if (solid[y]) {
        const top = !solid[y + 1], depth = top ? 0 : !solid[y + 2] ? 1 : !solid[y + 3] ? 2 : 9;
        id = B.NETHERRACK;
        if (biome === 'soul' && depth < 3) id = hash3i(wx, y, wz, seed + 141) < 0.5 ? B.SOUL_SAND : B.SOUL_SOIL;
        else if (biome === 'crimson' && top) id = B.CRIMSON_NYLIUM;
        else if (biome === 'wastes' && top && y >= NETHER_LAVA - 1 && y <= NETHER_LAVA + 3) id = this.nFloor.n2(wx / 12, wz / 12) > 0.2 ? B.SOUL_SAND : this.nFloor.n2(wx / 9 + 40, wz / 9) > 0.3 ? B.GRAVEL : id;
        if (id === B.NETHERRACK) {
          if (y >= NETHER_LAVA - 4 && y <= NETHER_LAVA + 4 && hash3i(wx >> 1, y >> 1, wz >> 1, seed + 142) < 0.05) id = B.MAGMA_BLOCK;
          else if (hash3i(wx >> 1, y >> 1, wz >> 1, seed + 143) < 0.035 && hash3i(wx, y, wz, seed + 144) < 0.65) id = B.NETHER_QUARTZ_ORE;
          else if (hash3i(wx >> 1, y >> 1, wz >> 1, seed + 145) < 0.012 && hash3i(wx, y, wz, seed + 146) < 0.6) id = B.NETHER_GOLD_ORE;
          else if (y >= 6 && y <= 22 && hash3i(wx, y, wz, seed + 147) < 0.0007) id = B.ANCIENT_DEBRIS;
          else if (biome === 'soul' && hash3i(wx >> 2, y >> 2, wz >> 2, seed + 148) < 0.05) id = B.BASALT;
          else if (y < 30 && this.nCave4.n3(wx / 30, y / 16, wz / 30) > 0.5) id = B.BLACKSTONE;
        }
      } else if (y <= NETHER_LAVA) id = B.LAVA;
      else if (glowCell && y > 50 && solid[y + 1] && hash3i(wx, y, wz, seed + 149) < 0.8) id = B.GLOWSTONE;
      else if (glowCell && y > 50 && solid[y + 2] && !solid[y + 1] && bl[idx3(x, y + 1, z)] === B.GLOWSTONE && hash3i(wx, y, wz, seed + 150) < 0.45) id = B.GLOWSTONE;
      else id = B.AIR;
      bl[idx3(x, y, z)] = id;
    }
    // glowstone hangs downward: second pass so cells below a glowstone can continue the cluster
    if (glowCell) for (let y = WH - 3; y > 50; y--) { const i = idx3(x, y, z); if (bl[i] === B.AIR && bl[idx3(x, y + 1, z)] === B.GLOWSTONE && hash3i(wx, y, wz, seed + 151) < 0.5) bl[i] = B.GLOWSTONE; }
  }
  // crimson fungi: a stem and a cap of wart blocks with shroomlights, rooted on nylium (may cross chunk borders)
  for (let tz = -3; tz < CS + 3; tz++) for (let tx = -3; tx < CS + 3; tx++) {
    const wx = bx + tx, wz = bz + tz; if (hash3i(wx, 9, wz, seed + 160) > 0.025 || this.netherBiome(wx, wz) !== 'crimson') continue;
    let fy = -1; for (let y = NETHER_LAVA + 2; y < 80; y++) if (this.netherSolid(wx, y, wz) && !this.netherSolid(wx, y + 1, wz) && !this.netherSolid(wx, y + 2, wz)) { fy = y; break; }
    if (fy < 0) continue;
    const th = 4 + Math.floor(hash3i(wx, 10, wz, seed + 160) * 5), top = fy + th;
    const put = (x, y, z, id, onlyAir) => { if (x < 0 || z < 0 || x >= CS || z >= CS || y <= 0 || y >= WH - 1) return; const i = idx3(x, y, z); if (!onlyAir || bl[i] === B.AIR) bl[i] = id; };
    for (let ly = top - 2; ly <= top + 1; ly++) { const rad = ly === top + 1 ? 1 : 2; for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) { if (Math.abs(dx) === rad && Math.abs(dz) === rad && ly === top + 1) continue; put(tx + dx, ly, tz + dz, hash3i(wx + dx, ly, wz + dz, seed + 161) < 0.08 ? B.SHROOMLIGHT : B.NETHER_WART_BLOCK, true); } }
    for (let y = fy + 1; y <= top; y++) put(tx, y, tz, B.CRIMSON_STEM, false);
  }
  this.genFortress(ch);
};

// ---------- Nether fortresses: long nether-brick bridges on pillars, tunnels through the rock, blaze spawners and wart rooms ----------
const LOOT_FORT = { rolls: [2, 5], items: [[I.DIAMOND, 1, 3, 5], [I.IRON_INGOT, 1, 5, 5], [I.GOLD_INGOT, 1, 3, 15], [I.GOLD_SWORD, 1, 1, 5], [I.FLINT_AND_STEEL, 1, 1, 5], [I.NETHER_WART, 3, 7, 5], [B.OBSIDIAN, 2, 4, 2]] };
LOOT.fortress = LOOT_FORT;
World.prototype.fortressLayout = function (rx, rz) {
  const key = 'f' + rx + ',' + rz; if (this.structCache.has(key)) return this.structCache.get(key);
  const R = regionRng(this.seed, rx, rz, 990); let F = null;
  if (R() < 0.55) {
    const cx = rx * FORT_REGION + 32 + Math.floor(R() * 64), cz = rz * FORT_REGION + 32 + Math.floor(R() * 64), y = 44 + Math.floor(R() * 10);
    const segs = [], rooms = [];
    const grow = (x, z, dir, depth) => {
      if (depth > 3 || segs.length > 14) return;
      const len = 16 + Math.floor(R() * 24), dx = [1, -1, 0, 0][dir], dz = [0, 0, 1, -1][dir], ex = x + dx * len, ez = z + dz * len;
      segs.push({ ax: x, az: z, bx: ex, bz: ez, dir });
      const end = R();
      if (end < 0.3) rooms.push({ x: ex, z: ez, kind: 'blaze' }); else if (end < 0.42) rooms.push({ x: ex, z: ez, kind: 'wart' });
      else { rooms.push({ x: ex, z: ez, kind: 'cross' }); if (R() < 0.8) grow(ex, ez, dir, depth + 1); if (R() < 0.6) grow(ex, ez, dir < 2 ? 2 + Math.floor(R() * 2) : Math.floor(R() * 2), depth + 1); }
    };
    rooms.push({ x: cx, z: cz, kind: 'cross' });
    for (let d = 0; d < 4; d++) if (R() < 0.75) grow(cx, cz, d, 0);
    if (!rooms.some((r) => r.kind === 'blaze')) rooms[rooms.length - 1].kind = 'blaze';
    let x0 = cx, x1 = cx, z0 = cz, z1 = cz; for (const s of segs) { x0 = Math.min(x0, s.ax, s.bx); x1 = Math.max(x1, s.ax, s.bx); z0 = Math.min(z0, s.az, s.bz); z1 = Math.max(z1, s.az, s.bz); }
    F = { y, segs, rooms, box: [x0 - 6, z0 - 6, x1 + 6, z1 + 6] };
  }
  this.structCache.set(key, F); return F;
};
World.prototype.fortressAt = function (x, y, z) {
  const rx = Math.floor(x / FORT_REGION), rz = Math.floor(z / FORT_REGION);
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const F = this.fortressLayout(rx + dx, rz + dz); if (!F) continue;
    if (x >= F.box[0] && x <= F.box[2] && z >= F.box[1] && z <= F.box[3] && Math.abs(y - F.y) < 12) return F;
  }
  return null;
};
World.prototype.genFortress = function (ch) {
  const bx = ch.cx * CS, bz = ch.cz * CS, bl = ch.blocks, seed = this.seed;
  const inC = (x, z) => x >= bx && z >= bz && x < bx + CS && z < bz + CS;
  const get = (x, y, z) => (y < 0 || y >= WH || !inC(x, z)) ? -1 : bl[idx3(x - bx, y, z - bz)];
  const set = (x, y, z, id) => { if (y > 0 && y < WH - 1 && inC(x, z)) bl[idx3(x - bx, y, z - bz)] = id; };
  const rx = Math.floor(bx / FORT_REGION), rz = Math.floor(bz / FORT_REGION);
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const F = this.fortressLayout(rx + dx, rz + dz); if (!F) continue;
    if (F.box[2] < bx || F.box[0] >= bx + CS || F.box[3] < bz || F.box[1] >= bz + CS) continue;
    const y = F.y;
    const deck = (x, z, lat, along) => { // one cross-section column of a bridge or tunnel
      if (!inC(x, z)) return;
      const inside = this.netherSolid(x, y + 3, z);
      set(x, y, z, B.NETHER_BRICKS);
      for (let yy = y + 1; yy <= y + 4; yy++) set(x, yy, z, B.AIR);
      if (Math.abs(lat) === 2) { set(x, y + 1, z, inside ? B.NETHER_BRICKS : B.NETHER_BRICK_FENCE); if (inside) { set(x, y + 2, z, B.NETHER_BRICKS); set(x, y + 3, z, (along % 4 === 0) ? B.NETHER_BRICK_FENCE : B.NETHER_BRICKS); set(x, y + 4, z, B.NETHER_BRICKS); } }
      if (inside) set(x, y + 5, z, B.NETHER_BRICKS);
      if (Math.abs(lat) === 2 && along % 7 === 0) for (let yy = y - 1; yy > 1; yy--) { const id = get(x, yy, z); if (id !== B.AIR && id !== B.LAVA) break; set(x, yy, z, B.NETHER_BRICKS); } // pillars to the ground
      if (lat === 0 && hash3i(x, y, z, seed + 170) > 0.993) { set(x + (along % 2 ? 1 : -1), y + 1, z, B.CHEST); this.lootTags.set((x + (along % 2 ? 1 : -1)) + ',' + (y + 1) + ',' + z, 'fortress'); }
    };
    for (const s of F.segs) {
      const sx = Math.sign(s.bx - s.ax), sz = Math.sign(s.bz - s.az), n = Math.abs(s.bx - s.ax) + Math.abs(s.bz - s.az);
      for (let t = 0; t <= n; t++) for (let lat = -2; lat <= 2; lat++) deck(s.ax + sx * t + (sz ? lat : 0), s.az + sz * t + (sx ? lat : 0), lat, t);
    }
    for (const r of F.rooms) {
      for (let x = r.x - 4; x <= r.x + 4; x++) for (let z = r.z - 4; z <= r.z + 4; z++) {
        if (!inC(x, z)) continue; const edge = Math.max(Math.abs(x - r.x), Math.abs(z - r.z)) === 4;
        set(x, y, z, B.NETHER_BRICKS); for (let yy = y + 1; yy <= y + 5; yy++) set(x, yy, z, B.AIR);
        if (edge) set(x, y + 1, z, B.NETHER_BRICK_FENCE);
        if (edge && (x - r.x) % 4 === 0 && (z - r.z) % 4 === 0) for (let yy = y - 1; yy > 1; yy--) { const id = get(x, yy, z); if (id !== B.AIR && id !== B.LAVA) break; set(x, yy, z, B.NETHER_BRICKS); }
      }
      if (r.kind === 'blaze' && inC(r.x, r.z)) { set(r.x, y + 1, r.z, B.NETHER_BRICKS); set(r.x, y + 2, r.z, B.SPAWNER); }
      if (r.kind === 'wart') for (let x = r.x - 2; x <= r.x + 2; x++) for (const z of [r.z - 2, r.z + 2]) { set(x, y, z, B.SOUL_SAND); set(x, y + 1, z, B.NETHER_WART0 + Math.floor(hash3i(x, y, z, seed + 171) * 3)); }
    }
  }
};

// a blaze spawner is a real block; the game asks for the ones near you
World.prototype.spawnersNear = function (x, y, z, r) {
  const out = []; const rx = Math.floor(x / FORT_REGION), rz = Math.floor(z / FORT_REGION);
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const F = this.fortressLayout(rx + dx, rz + dz); if (!F) continue;
    for (const rm of F.rooms) if (rm.kind === 'blaze' && Math.hypot(rm.x - x, F.y - y, rm.z - z) < r && this.getBlock(rm.x, F.y + 2, rm.z) === B.SPAWNER) out.push([rm.x, F.y + 2, rm.z]);
  }
  return out;
};

// ---------- portals ----------
Object.assign(Game, {
  // flint and steel on an obsidian frame: find the empty rectangle and fill it with portal
  tryLightPortal(t) {
    const w = this.world, x = t.x + t.face[0], y = t.y + t.face[1], z = t.z + t.face[2];
    if (this.dim === 'end') return false;
    const free = (id) => id === B.AIR;
    for (const ax of [[1, 0], [0, 1]]) {
      if (!free(w.getBlock(x, y, z))) return false;
      let by = y; while (by > 1 && free(w.getBlock(x, by - 1, z)) && y - by < 21) by--;
      if (w.getBlock(x, by - 1, z) !== B.OBSIDIAN) continue;
      let lx = x, lz = z; while (free(w.getBlock(lx - ax[0], by, lz - ax[1])) && Math.abs(lx - x) + Math.abs(lz - z) < 21) { lx -= ax[0]; lz -= ax[1]; }
      if (w.getBlock(lx - ax[0], by, lz - ax[1]) !== B.OBSIDIAN) continue;
      let wd = 0; while (free(w.getBlock(lx + ax[0] * wd, by, lz + ax[1] * wd)) && wd < 22) wd++;
      if (w.getBlock(lx + ax[0] * wd, by, lz + ax[1] * wd) !== B.OBSIDIAN || wd < 2 || wd > 21) continue;
      let ht = 0; while (free(w.getBlock(lx, by + ht, lz)) && ht < 22) ht++;
      if (ht < 3 || ht > 21) continue;
      let ok = true;
      for (let i = 0; i < wd && ok; i++) for (let j = 0; j < ht && ok; j++) if (!free(w.getBlock(lx + ax[0] * i, by + j, lz + ax[1] * i))) ok = false;
      for (let i = 0; i < wd && ok; i++) { if (w.getBlock(lx + ax[0] * i, by - 1, lz + ax[1] * i) !== B.OBSIDIAN || w.getBlock(lx + ax[0] * i, by + ht, lz + ax[1] * i) !== B.OBSIDIAN) ok = false; }
      for (let j = 0; j < ht && ok; j++) { if (w.getBlock(lx - ax[0], by + j, lz - ax[1]) !== B.OBSIDIAN || w.getBlock(lx + ax[0] * wd, by + j, lz + ax[1] * wd) !== B.OBSIDIAN) ok = false; }
      if (!ok) continue;
      const list = []; for (let i = 0; i < wd; i++) for (let j = 0; j < ht; j++) list.push([lx + ax[0] * i, by + j, lz + ax[1] * i, B.NETHER_PORTAL]);
      this.setBlocksNet(list); AUDIO.play('portal', [x, y, z]); return true;
    }
    return false;
  },
  // standing in a portal for 4 seconds (instantly in creative) takes you through
  portalTick(dt) {
    const p = this.player, w = this.world;
    const inP = w.getBlock(Math.floor(p.pos[0]), Math.floor(p.pos[1] + 0.3), Math.floor(p.pos[2])) === B.NETHER_PORTAL || w.getBlock(Math.floor(p.pos[0]), Math.floor(p.pos[1] + 1.4), Math.floor(p.pos[2])) === B.NETHER_PORTAL;
    const inEnd = w.getBlock(Math.floor(p.pos[0]), Math.floor(p.pos[1] + 0.2), Math.floor(p.pos[2])) === B.END_PORTAL;
    if (inEnd && !this.portalCool) { this.portalCool = true; this.travel(this.dim === 'end' ? 'overworld' : 'end'); return; }
    if (!inP) { this.portalCool = false; this.portalT = Math.max(0, (this.portalT || 0) - dt * 2); }
    else if (!this.portalCool) { if (!this.portalT) AUDIO.play('portalTrigger'); this.portalT = (this.portalT || 0) + dt; }
    const fl = UI.$('portalFx'); if (fl) fl.style.opacity = Math.min(0.75, (this.portalT || 0) / 4 * 0.75);
    if (this.portalT >= (p.creative ? 0.6 : 4) && !this.portalCool) {
      if (this.net && this.net.role === 'guest') { UI.toast('Online, the host takes everyone through portals.'); this.portalCool = true; this.portalT = 0; return; }
      this.portalT = 0; this.portalCool = true; this.travel(this.dim === 'nether' ? 'overworld' : 'nether');
    }
  },
  travel(to) {
    const p = this.player, from = this.dim;
    let pos;
    if (to === 'nether') pos = [p.pos[0] / 8, clamp(p.pos[1], 30, 80), p.pos[2] / 8];
    else if (to === 'overworld' && from === 'nether') pos = [p.pos[0] * 8, p.pos[1], p.pos[2] * 8];
    else if (to === 'end') pos = [100.5, 50, 0.5];
    else pos = [p.spawn[0] + 0.5, p.spawn[1], p.spawn[2] + 0.5]; // leaving the End
    this.changeDim(to, { pos, portal: to === 'nether' || (to === 'overworld' && from === 'nether'), endSpawn: to === 'end' });
  },
  changeDim(to, arrival) {
    const from = this.dim || 'overworld';
    this.dimStore = this.dimStore || {};
    this.dimStore[from] = { edits: this.world.serializeEdits(), containers: [...this.world.containers.entries()] };
    for (const ch of this.world.chunks.values()) this.renderer.freeChunk(ch);
    const st = this.dimStore[to];
    this.world = new World(this.worldSeed, st ? st.edits : null, to);
    if (st && st.containers) this.world.containers = new Map(st.containers);
    this.dim = to; this.mobs = []; this.drops = []; this.arrows = []; this.tnts = []; this.fireballs = []; this.decay = []; this.decayKeys = new Set(); this.sorted = null;
    const p = this.player; p.vel = [0, 0, 0]; p.fallStart = null;
    if (arrival && arrival.pos) p.pos = arrival.pos.slice();
    this.arrival = arrival; this.spawnReady = true; this.target = null;
    if (this.dragon) this.dragon = null;
    { const bb = UI.$('bossBar'); if (bb) bb.hidden = true; }
    this.state = 'loading'; UI.show('loading'); UI.$('loadText').textContent = to === 'nether' ? 'Entering the Nether' : to === 'end' ? 'Entering the End' : 'Returning to the Overworld'; AUDIO.play('travel');
  },
  // after the new dimension loads: stand in a matching portal, or build one (like Minecraft does)
  placeArrival(a) {
    const w = this.world, p = this.player, x0 = Math.floor(p.pos[0]), y0 = Math.floor(p.pos[1]), z0 = Math.floor(p.pos[2]);
    if (a.endSpawn) { this.buildEndPlatform(); return; }
    if (!a.portal) { const y = w.surfaceY(x0, z0); if (y > 0) p.pos[1] = y + 1; return; }
    let best = null, bd = 1e9;
    for (let dz = -24; dz <= 24; dz++) for (let dx = -24; dx <= 24; dx++) for (let y = 1; y < WH - 1; y++) {
      if (w.getBlock(x0 + dx, y, z0 + dz) !== B.NETHER_PORTAL) continue;
      const d = dx * dx + dz * dz + (y - y0) * (y - y0); if (d < bd) { bd = d; best = [x0 + dx, y, z0 + dz]; }
    }
    if (best) { let [x, y, z] = best; while (w.getBlock(x, y - 1, z) === B.NETHER_PORTAL) y--; p.pos = [x + 0.5, y, z + 0.5]; this.portalCool = true; return; }
    // find standing room near the target: solid floor with air above, inside the playable height
    const lo = this.dim === 'nether' ? NETHER_LAVA + 2 : 2, hi = this.dim === 'nether' ? 84 : WH - 8;
    let spot = null; bd = 1e9;
    for (let dz = -12; dz <= 12; dz++) for (let dx = -12; dx <= 12; dx++) for (let y = lo; y < hi; y++) {
      const x = x0 + dx, z = z0 + dz;
      if (!w.isSolid(x, y - 1, z) || w.getBlock(x, y - 1, z) === B.LAVA) continue;
      let room = true; for (let i = -1; i <= 2 && room; i++) for (let j = 0; j < 4 && room; j++) for (let k = -1; k <= 1 && room; k++) if (w.getBlock(x + i, y + j, z + k) !== B.AIR) room = false;
      if (!room) continue; const d = dx * dx + dz * dz + (y - y0) * (y - y0) * 2; if (d < bd) { bd = d; spot = [x, y, z]; }
    }
    const [x, y, z] = spot || [x0, clamp(y0, lo + 6, hi - 4), z0];
    const L = [];
    for (let i = -1; i <= 2; i++) for (let k = -1; k <= 1; k++) { if (!w.isSolid(x + i, y - 1, z + k) || w.getBlock(x + i, y - 1, z + k) === B.LAVA) L.push([x + i, y - 1, z + k, B.OBSIDIAN]); for (let j = 0; j < 4; j++) if (k !== 0) L.push([x + i, y + j, z + k, B.AIR]); }
    for (let i = -1; i <= 2; i++) for (let j = -1; j <= 3; j++) { const edge = i === -1 || i === 2 || j === -1 || j === 3; L.push([x + i, y + j, z, edge ? B.OBSIDIAN : B.NETHER_PORTAL]); }
    this.setBlocksNet(L); p.pos = [x + 0.5, y, z + 0.5]; this.portalCool = true;
  },
});
