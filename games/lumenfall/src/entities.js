'use strict';
// ---------- shared AABB physics ----------
function sweepAxis(world, min, max, axis, d) {
  if (d === 0) return 0;
  const lo = min.slice(), hi = max.slice(); if (d > 0) hi[axis] += d; else lo[axis] += d;
  const E = 1e-7;
  for (let x = Math.floor(lo[0]); x <= Math.floor(hi[0] - E); x++)
    for (let y = Math.floor(lo[1]); y <= Math.floor(hi[1] - E); y++)
      for (let z = Math.floor(lo[2]); z <= Math.floor(hi[2] - E); z++) {
        if (!world.isSolid(x, y, z)) continue;
        const b = [x, y, z]; let ok = true;
        for (let a = 0; a < 3; a++) if (a !== axis && !(min[a] < b[a] + 1 - E && max[a] > b[a] + E)) { ok = false; break; }
        if (!ok) continue;
        if (d > 0 && b[axis] >= max[axis] - E) d = Math.min(d, b[axis] - max[axis]);
        else if (d < 0 && b[axis] + 1 <= min[axis] + E) d = Math.max(d, b[axis] + 1 - min[axis]);
      }
  return d;
}
function boxOf(e) { return [[e.pos[0] - e.hw, e.pos[1], e.pos[2] - e.hw], [e.pos[0] + e.hw, e.pos[1] + e.h, e.pos[2] + e.hw]]; }
function hasGroundUnder(world, e, dx, dz) {
  const x0 = e.pos[0] - e.hw + dx, x1 = e.pos[0] + e.hw + dx, z0 = e.pos[2] - e.hw + dz, z1 = e.pos[2] + e.hw + dz, y = Math.floor(e.pos[1] - 0.05);
  for (let x = Math.floor(x0); x <= Math.floor(x1 - 1e-6); x++) for (let z = Math.floor(z0); z <= Math.floor(z1 - 1e-6); z++) if (world.isSolid(x, y, z)) return true;
  return false;
}
function physicsStep(world, e, dt, sneak) {
  const [min, max] = boxOf(e);
  const dy = sweepAxis(world, min, max, 1, e.vel[1] * dt);
  const wasFalling = e.vel[1] < 0;
  e.onGround = wasFalling && Math.abs(dy - e.vel[1] * dt) > 1e-6;
  if (Math.abs(dy - e.vel[1] * dt) > 1e-6) e.vel[1] = 0;
  e.pos[1] += dy; min[1] += dy; max[1] += dy;
  let dx = e.vel[0] * dt, dz = e.vel[2] * dt;
  if (sneak && e.onGround) {
    if (dx && !hasGroundUnder(world, e, dx, 0)) dx = 0;
    if (dz && !hasGroundUnder(world, e, dx, dz)) dz = 0;
  }
  const cx = sweepAxis(world, min, max, 0, dx); e.pos[0] += cx; min[0] += cx; max[0] += cx;
  const cz = sweepAxis(world, min, max, 2, dz); e.pos[2] += cz;
  e.hitWall = Math.abs(cx - dx) > 1e-6 || Math.abs(cz - dz) > 1e-6;
  if (Math.abs(cx - dx) > 1e-6) e.vel[0] = 0; if (Math.abs(cz - dz) > 1e-6) e.vel[2] = 0;
}
function blockAt(world, p) { return world.getBlock(Math.floor(p[0]), Math.floor(p[1]), Math.floor(p[2])); }
function rotY(v, yaw) { const c = Math.cos(yaw), s = Math.sin(yaw); return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c]; }

// ---------- inventory ----------
class Inventory {
  constructor() { this.slots = new Array(37).fill(null); } // slot 36 is the chest slot (elytra)
  add(id, n, dur, ench) {
    const it = ITEMS[id], max = it ? it.stack : 64;
    if (max > 1 && !ench) for (const s of this.slots) if (s && s.id === id && s.count < max) { const k = Math.min(n, max - s.count); s.count += k; n -= k; if (!n) return 0; }
    for (let i = 0; i < 36 && n > 0; i++) if (!this.slots[i]) { const k = Math.min(n, max); this.slots[i] = { id, count: k, dur: it && it.dur ? (dur !== undefined ? dur : it.dur) : undefined }; if (ench) this.slots[i].ench = ench; n -= k; }
    return n;
  }
  count(id) { let c = 0; for (const s of this.slots) if (s && s.id === id) c += s.count; return c; }
  remove(id, n) {
    for (let i = 35; i >= 0 && n > 0; i--) { const s = this.slots[i]; if (s && s.id === id) { const k = Math.min(n, s.count); s.count -= k; n -= k; if (!s.count) this.slots[i] = null; } }
    return n === 0;
  }
  canFit(id, n) { const max = ITEMS[id] ? ITEMS[id].stack : 64; let room = 0; for (const s of this.slots) { if (!s) room += max; else if (s.id === id && max > 1) room += max - s.count; } return room >= n; }
  clear() { this.slots.fill(null); }
}

// ---------- player ----------
class Player {
  constructor() {
    this.pos = [0, 80, 0]; this.vel = [0, 0, 0]; this.hw = 0.3; this.h = 1.8; this.eye = 1.62;
    this.yaw = 0; this.pitch = 0; this.onGround = false; this.inWater = false; this.headInWater = false;
    this.health = 20; this.food = 20; this.saturation = 5; this.exhaustion = 0; this.air = 15;
    this.inv = new Inventory(); this.selected = 0; this.invuln = 0; this.hurtFlash = 0; this.dead = false;
    this.fallStart = null; this.regenTimer = 0; this.starveTimer = 0; this.drownTimer = 0; this.sprinting = false; this.sneaking = false;
    this.walkDist = 0; this.stepAcc = 0; this.spawn = null; this.lastDamage = ''; this.creative = false; this.flying = false;
  }
  get eyePos() { return [this.pos[0], this.pos[1] + (this.sneaking ? this.eye - 0.12 : this.eye), this.pos[2]]; }
  get forward() { const cp = Math.cos(this.pitch); return [-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp]; }
  get held() { return this.inv.slots[this.selected]; }
  hurt(amount, source, kb) {
    if (this.dead || this.invuln > 0 || amount <= 0) return false;
    if (this.creative && source !== 'fell out of the world') return false;
    this.health = Math.max(0, this.health - amount); this.invuln = 0.5; this.hurtFlash = 1; this.lastDamage = source;
    this.exhaustion += 0.1;
    if (kb) { this.vel[0] += kb[0]; this.vel[2] += kb[2]; this.vel[1] = Math.max(this.vel[1], 5); }
    AUDIO.play('hurt');
    if (this.health <= 0) this.dead = true;
    return true;
  }
  addExhaustion(x) { this.exhaustion += x; }
  update(world, dt, input) {
    if (this.dead) return;
    this.invuln = Math.max(0, this.invuln - dt); this.hurtFlash = Math.max(0, this.hurtFlash - dt * 2.5);
    const feet = blockAt(world, [this.pos[0], this.pos[1] + 0.1, this.pos[2]]);
    const mid = blockAt(world, [this.pos[0], this.pos[1] + 0.9, this.pos[2]]);
    const wasInWater = this.inWater;
    this.inWater = feet === B.WATER || mid === B.WATER;
    this.headInWater = blockAt(world, this.eyePos) === B.WATER;
    if (this.inWater && !wasInWater && this.vel[1] < -4) AUDIO.play('splash');
    this.sneaking = !!input.sneak && !this.inWater;
    this.sprinting = !!input.sprint && input.fwd > 0 && this.food > 6 && !this.sneaking;
    // movement intent
    if (!this.creative) this.flying = false;
    if (this.flying) { this.sneaking = false; this.sprinting = !!input.sprint && input.fwd > 0; }
    const jumpEdge = !!input.jump && !this._jumpPrev; this._jumpPrev = !!input.jump;
    const ely = this.inv.slots[36], hasEly = ely && ely.id === I.ELYTRA && ely.dur > 1;
    if (this.gliding && (this.onGround || this.inWater || this.flying || !hasEly)) { this.gliding = false; this.boostT = 0; }
    if (jumpEdge && hasEly && !this.gliding && !this.onGround && !this.inWater && !this.flying && this.vel[1] < 0) { this.gliding = true; AUDIO.play('elytra'); }
    const y0 = this.pos[1];
    if (this.gliding) this.glide(world, dt);
    else {
    const sp = (this.flying ? (this.sprinting ? 21 : 10.9) : this.inWater ? 2.4 : this.sneaking ? 1.3 : this.sprinting ? 5.6 : 4.3) * (this.slowT > 0 && !this.flying ? 0.85 : 1);
    const f = [-Math.sin(this.yaw), -Math.cos(this.yaw)], r = [Math.cos(this.yaw), -Math.sin(this.yaw)];
    let mx = f[0] * input.fwd + r[0] * input.strafe, mz = f[1] * input.fwd + r[1] * input.strafe;
    const ml = Math.hypot(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
    const accel = this.flying ? 9 : this.onGround ? 18 : this.inWater ? 6 : 4.5;
    const k = 1 - Math.exp(-accel * dt);
    this.vel[0] += (mx * sp - this.vel[0]) * k; this.vel[2] += (mz * sp - this.vel[2]) * k;
    if (this.flying) {
      const vy = ((input.jump ? 1 : 0) - (input.sneak ? 1 : 0)) * 8;
      this.vel[1] += (vy - this.vel[1]) * (1 - Math.exp(-12 * dt)); this.fallStart = null;
    } else if (this.inWater) {
      this.vel[1] -= 7 * dt; this.vel[1] *= Math.exp(-2.2 * dt);
      if (input.jump) this.vel[1] = Math.min(this.vel[1] + 22 * dt, 3.2);
      if (input.jump && this.hitWall) this.vel[1] = 4.6; // climb out of water onto ledges
      this.fallStart = null;
    } else {
      this.vel[1] -= 28 * dt; this.vel[1] = Math.max(this.vel[1], -60);
      if (input.jump && this.onGround) { this.vel[1] = 8.6; this.addExhaustion(this.sprinting ? 0.2 : 0.05); if (this.sprinting) { this.vel[0] += f[0] * 1.2; this.vel[2] += f[1] * 1.2; } }
    }
    if (this.levT > 0) { this.levT -= dt; this.vel[1] += (1.8 - this.vel[1]) * Math.min(1, dt * 6); }
    const sub = Math.max(1, Math.ceil(Math.hypot(...this.vel) * dt / 0.4));
    for (let i = 0; i < sub; i++) physicsStep(world, this, dt / sub, this.sneaking);
    }
    if (this.flying && this.onGround && input.sneak) this.flying = false; // touch down
    if (this.flying) this.onGround = false;
    if (this.creative) { this.food = 20; this.health = 20; this.air = 15; this.fallStart = null; }
    // fall damage
    if (!this.onGround && !this.inWater) { if (this.fallStart === null || this.pos[1] > this.fallStart) this.fallStart = Math.max(this.fallStart ?? -1e9, this.pos[1]); }
    if (this.onGround) {
      if (this.fallStart !== null) { const d = this.fallStart - this.pos[1]; if (d > 3.4) this.hurt(Math.floor(d - 3), 'fell from a high place'); else if (d > 1.2) AUDIO.play('land'); }
      this.fallStart = null;
    }
    const moved = Math.hypot(this.vel[0], this.vel[2]) * dt;
    if (this.onGround || this.inWater) {
      this.walkDist += moved; this.stepAcc += moved;
      if (this.stepAcc > (this.sprinting ? 2.2 : 1.8) && this.onGround) { this.stepAcc = 0; AUDIO.step(BLOCKS[blockAt(world, [this.pos[0], this.pos[1] - 0.2, this.pos[2]])]); }
    }
    this.addExhaustion(moved * (this.sprinting ? 0.1 : this.inWater ? 0.015 : 0.0));
    // hunger
    while (this.exhaustion >= 4) { this.exhaustion -= 4; if (this.saturation > 0) this.saturation = Math.max(0, this.saturation - 1); else this.food = Math.max(0, this.food - 1); }
    this.regenTimer += dt;
    if (this.food >= 18 && this.health < 20 && this.regenTimer > 4) { this.regenTimer = 0; this.health = Math.min(20, this.health + 1); this.addExhaustion(6); }
    if (this.food <= 0) { this.starveTimer += dt; if (this.starveTimer > 4) { this.starveTimer = 0; if (this.health > 1) { this.invuln = 0; this.hurt(1, 'starved'); } } }
    // air
    if (this.headInWater) {
      this.air -= dt;
      if (this.air <= 0) { this.air = 0; this.drownTimer += dt; if (this.drownTimer > 1) { this.drownTimer = 0; this.invuln = 0; this.hurt(2, 'drowned'); } }
    } else { this.air = Math.min(15, this.air + dt * 5); this.drownTimer = 0; }
    if (this.pos[1] < -20) { this.invuln = 0; this.hurt(4, 'fell out of the world'); }
    // the Wither effect, magma blocks, soul sand
    if (this.slowT > 0) this.slowT -= dt;
    if (this.poisonT > 0) { this.poisonT -= dt; this.poisonTick = (this.poisonTick || 1.25) - dt; if (this.poisonTick <= 0) { this.poisonTick = 1.25; if (this.health > 1) { this.invuln = 0; this.hurt(1, 'was poisoned', null); } } }
    if (this.witherT > 0) { this.witherT -= dt; this.witherTick = (this.witherTick || 2) - dt; if (this.witherTick <= 0) { this.witherTick = 2; this.invuln = 0; this.hurt(1, 'withered away', null); } }
    const under = world.getBlock(Math.floor(this.pos[0]), Math.floor(this.pos[1] - 0.05), Math.floor(this.pos[2]));
    if (under === B.MAGMA_BLOCK && this.onGround && !this.sneaking) this.hurt(1, 'discovered the floor was lava', null);
    if (under === B.SOUL_SAND && this.onGround) { this.vel[0] *= 0.55; this.vel[2] *= 0.55; }
    // cobwebs hold you; lava burns
    const atFeet = world.getBlock(Math.floor(this.pos[0]), Math.floor(this.pos[1] + 0.2), Math.floor(this.pos[2])), atHead = world.getBlock(Math.floor(this.pos[0]), Math.floor(this.pos[1] + 1.4), Math.floor(this.pos[2]));
    if (atFeet === B.COBWEB || atHead === B.COBWEB) { this.vel[0] *= 0.25; this.vel[2] *= 0.25; this.vel[1] = Math.max(this.vel[1], -1); this.fallStart = null; }
    this.inLava = atFeet === B.LAVA || atHead === B.LAVA;
    if (this.inLava) { this.vel[0] *= 0.6; this.vel[2] *= 0.6; this.vel[1] = Math.max(this.vel[1] * 0.6, -2); this.fallStart = null; this.burn = 8; this.hurt(4, 'tried to swim in lava', null); }
    if (this.burn > 0) { this.burn -= dt; if (this.inWater) this.burn = 0; else if (!this.inLava) { this.burnTick = (this.burnTick || 0) - dt; if (this.burnTick <= 0) { this.burnTick = 1; this.invuln = 0; this.hurt(1, 'burned to death', null); } } }
    // cactus pricks when you brush against it
    const cr = this.hw + 0.06;
    for (const [ox, oz] of [[cr, 0], [-cr, 0], [0, cr], [0, -cr]]) for (const oy of [0.1, 1]) if (world.getBlock(Math.floor(this.pos[0] + ox), Math.floor(this.pos[1] + oy), Math.floor(this.pos[2] + oz)) === B.CACTUS) { this.hurt(1, 'was pricked to death', null); break; }
    if (world.getBlock(Math.floor(this.pos[0]), Math.floor(this.pos[1] - 0.05), Math.floor(this.pos[2])) === B.CACTUS) this.hurt(1, 'was pricked to death', null);
  }
  // elytra flight, with Minecraft's glide maths run at 20 ticks a second
  glide(world, dt) {
    this.glideAcc = (this.glideAcc || 0) + dt;
    const v = this.vel.map((c) => c / 20);
    while (this.glideAcc >= 0.05) {
      this.glideAcc -= 0.05;
      const look = this.forward, hl = Math.hypot(look[0], look[2]), cp = Math.cos(this.pitch), sq = cp * cp, hs = Math.hypot(v[0], v[2]), mcPitch = -this.pitch;
      v[1] += -0.08 + sq * 0.06;
      if (v[1] < 0 && hl > 0) { const ya = v[1] * -0.1 * sq; v[1] += ya; v[0] += look[0] / hl * ya; v[2] += look[2] / hl * ya; }
      if (mcPitch < 0 && hl > 0) { const ya = hs * -Math.sin(mcPitch) * 0.04; v[1] += ya * 3.2; v[0] -= look[0] / hl * ya; v[2] -= look[2] / hl * ya; }
      if (hl > 0) { v[0] += (look[0] / hl * hs - v[0]) * 0.1; v[2] += (look[2] / hl * hs - v[2]) * 0.1; }
      v[0] *= 0.99; v[1] *= 0.98; v[2] *= 0.99;
      if (this.boostT > 0) { this.boostT -= 0.05; for (let i = 0; i < 3; i++) v[i] += look[i] * 0.1 + (look[i] * 1.5 - v[i]) * 0.5; }
    }
    this.vel = v.map((c) => c * 20);
    const before = Math.hypot(this.vel[0], this.vel[2]);
    const sub = Math.max(1, Math.ceil(Math.hypot(...this.vel) * dt / 0.4));
    for (let i = 0; i < sub; i++) physicsStep(world, this, dt / sub, false);
    if (this.hitWall) { const dmg = (before - Math.hypot(this.vel[0], this.vel[2])) / 20 * 10 - 3; if (dmg > 0) { this.invuln = 0; this.hurt(Math.floor(dmg), 'experienced kinetic energy', null); } }
    if (this.vel[1] > -10) this.fallStart = this.pos[1] + 1; // a gentle glide never builds up a deadly fall
    // the elytra wears out one point a second
    this.elyT = (this.elyT || 0) + dt; const el = this.inv.slots[36];
    if (this.elyT >= 1 && el) { this.elyT -= 1; if (!this.creative) el.dur = Math.max(1, el.dur - 1); if (el.dur <= 1) UI.toast('Your elytra is worn out.'); }
  }
  eat(item) {
    if (this.food >= 20 && !item.poison) return false;
    this.food = Math.min(20, this.food + item.food); this.saturation = Math.min(this.food, this.saturation + item.sat);
    AUDIO.play('eat'); return true;
  }
}

// ---------- mobs ----------
const MOB_TYPES = {
  pig: { hp: 10, hw: 0.45, h: 0.9, speed: 1.6, hostile: false },
  zombie: { hp: 20, hw: 0.3, h: 1.95, speed: 2.4, hostile: true, burns: true, dmg: 3 },
  skeleton: { hp: 20, hw: 0.3, h: 1.99, speed: 2.4, hostile: true, burns: true },
  creeper: { hp: 20, hw: 0.3, h: 1.7, speed: 2.2, hostile: true },
  spider: { hp: 16, hw: 0.7, h: 0.9, speed: 3.1, hostile: true, dmg: 2 },
  villager: { hp: 20, hw: 0.3, h: 1.95, speed: 1.3, hostile: false },
  zombified_piglin: { hp: 20, hw: 0.3, h: 1.95, speed: 2.4, hostile: false, dmg: 5, fireproof: true },
  ghast: { hp: 10, hw: 2, h: 4, speed: 1.6, hostile: true, flies: true, fireproof: true },
  blaze: { hp: 20, hw: 0.3, h: 1.8, speed: 2.3, hostile: true, hovers: true, fireproof: true, dmg: 6 },
  wither_skeleton: { hp: 20, hw: 0.35, h: 2.4, speed: 2.6, hostile: true, dmg: 8, fireproof: true },
  magma_cube: { hp: 16, hw: 1.0, h: 2.0, speed: 2.2, hostile: true, fireproof: true },
  iron_golem: { hp: 100, hw: 0.7, h: 2.7, speed: 1.7, hostile: false, dmg: 15 },
  enderman: { hp: 40, hw: 0.3, h: 2.9, speed: 3.2, hostile: false, dmg: 7 },
  silverfish: { hp: 8, hw: 0.2, h: 0.3, speed: 2.8, hostile: true, dmg: 1 },
  shulker: { hp: 30, hw: 0.5, h: 1, speed: 0, hostile: true },
  ender_dragon: { hp: 200, hw: 3.2, h: 3.4, speed: 0, hostile: true, boss: true, fireproof: true },
  end_crystal: { hp: 1, hw: 0.9, h: 2.2, speed: 0, hostile: false },
};
const MOB_LIST = ['pig', 'zombie', 'skeleton', 'creeper', 'spider', 'villager', 'zombified_piglin', 'ghast', 'blaze', 'wither_skeleton', 'magma_cube', 'iron_golem', 'enderman', 'silverfish', 'shulker', 'ender_dragon', 'end_crystal'];
const HURT_SOUND = { pig: 'pig', zombie: 'zombieHurt', skeleton: 'skeletonHurt', creeper: 'creeperHurt', spider: 'spiderHurt', villager: 'villagerHurt',
  zombified_piglin: 'piglinHurt', ghast: 'ghastHurt', blaze: 'blazeHurt', wither_skeleton: 'skeletonHurt', magma_cube: 'slime', iron_golem: 'golemHurt',
  enderman: 'endermanHurt', silverfish: 'silverfish', shulker: 'shulkerHurt', ender_dragon: 'dragonHurt', end_crystal: 'glass' };
// villager jobs: robe colour, and what they trade ([give id, n] -> [get id, n])
const PROFESSIONS = {
  farmer: { name: 'Farmer', robe: [0.55, 0.42, 0.24], trim: [0.85, 0.75, 0.4], trades: [[[I.WHEAT, 20], [I.EMERALD, 1]], [[I.EMERALD, 1], [I.BREAD, 6]], [[I.EMERALD, 1], [I.APPLE, 4]], [[B.PUMPKIN, 6], [I.EMERALD, 1]]] },
  librarian: { name: 'Librarian', robe: [0.86, 0.85, 0.8], trim: [0.45, 0.3, 0.18], trades: [[[I.PAPER, 24], [I.EMERALD, 1]], [[I.EMERALD, 9], [B.BOOKSHELF, 1]], [[I.EMERALD, 1], [B.GLASS, 4]], [[I.EMERALD, 1], [B.TORCH, 8]]] },
  cleric: { name: 'Cleric', robe: [0.42, 0.18, 0.5], trim: [0.85, 0.75, 0.3], trades: [[[I.ROTTEN_FLESH, 32], [I.EMERALD, 1]], [[I.EMERALD, 1], [I.REDSTONE, 2]], [[I.EMERALD, 1], [I.LAPIS, 1]], [[I.EMERALD, 3], [B.GLOWSTONE, 1]]] },
  toolsmith: { name: 'Toolsmith', robe: [0.3, 0.3, 0.33], trim: [0.15, 0.15, 0.16], trades: [[[I.COAL, 15], [I.EMERALD, 1]], [[I.EMERALD, 1], [I.STONE_PICK, 1]], [[I.IRON_INGOT, 4], [I.EMERALD, 1]], [[I.EMERALD, 7], [I.IRON_PICK, 1]]] },
  butcher: { name: 'Butcher', robe: [0.9, 0.88, 0.85], trim: [0.7, 0.12, 0.1], trades: [[[I.RAW_PORK, 7], [I.EMERALD, 1]], [[I.EMERALD, 1], [I.COOKED_PORK, 5]], [[I.COAL, 15], [I.EMERALD, 1]]] },
};
const PROF_LIST = Object.keys(PROFESSIONS);
const IDLE_SOUND = { zombie: 'zombie', skeleton: 'skeleton', spider: 'spider', villager: 'villager', zombified_piglin: 'piglin', ghast: 'ghast', blaze: 'blaze', wither_skeleton: 'skeleton', enderman: 'enderman', silverfish: 'silverfish' };
// line of sight between two points (solid blocks only)
function clearLine(world, a, b) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d), n = Math.ceil(L / 0.4);
  for (let i = 1; i < n; i++) { const t = i / n; if (world.isSolid(Math.floor(a[0] + d[0] * t), Math.floor(a[1] + d[1] * t), Math.floor(a[2] + d[2] * t))) return false; }
  return true;
}
class Mob {
  constructor(type, pos) {
    const T = MOB_TYPES[type]; this.type = type; this.T = T; this.pos = pos.slice(); this.vel = [0, 0, 0];
    this.hw = T.hw; this.h = T.h; this.hp = T.hp; this.yaw = Math.random() * 6.28; this.bodyYaw = this.yaw;
    this.onGround = false; this.hitWall = false; this.walk = 0; this.wanderT = 0; this.target = null; this.hurtT = 0; this.attackCd = 0;
    this.nid = Mob.next = (Mob.next || 0) + 1;
    this.fuse = 0; this.shootCd = 1 + Math.random() * 2; this.aggro = 0; this.strafe = Math.random() < 0.5 ? 1 : -1;
    this.fleeT = 0; this.dead = false; this.deathT = 0; this.burnT = 0; this.soundT = 3 + Math.random() * 8; this.light = [1, 0];
    this.anger = 0; this.size = 1; this.hopCd = 0; this.goal = null; this.maxHp = this.T.hp;
    if (type === 'magma_cube') this.setSize(Math.random() < 0.35 ? 4 : Math.random() < 0.6 ? 2 : 1);
  }
  setSize(n) { this.size = n; this.hw = 0.26 * n; this.h = 0.52 * n; this.hp = this.maxHp = n === 4 ? 16 : n === 2 ? 4 : 1; }
  // ghasts drift through the open air and spit explosive fireballs at you from far away
  updateGhast(world, dt, player) {
    const c = [this.pos[0], this.pos[1] + 2, this.pos[2]], pe = [player.pos[0], player.pos[1] + 1.5, player.pos[2]];
    const d = Math.hypot(pe[0] - c[0], pe[1] - c[1], pe[2] - c[2]);
    if (!this.goal || Math.hypot(this.goal[0] - c[0], this.goal[1] - c[1], this.goal[2] - c[2]) < 2 || Math.random() < dt * 0.1) this.goal = [c[0] + (Math.random() - 0.5) * 30, clamp(c[1] + (Math.random() - 0.5) * 12, 30, 84), c[2] + (Math.random() - 0.5) * 30];
    const gx = this.goal[0] - c[0], gy = this.goal[1] - c[1], gz = this.goal[2] - c[2], gl = Math.hypot(gx, gy, gz) || 1;
    for (const [i, v] of [[0, gx], [1, gy], [2, gz]]) this.vel[i] += (v / gl * this.T.speed - this.vel[i]) * Math.min(1, dt * 1.5);
    physicsStep(world, this, dt, false); if (this.hitWall) this.goal = null;
    const sees = !player.dead && !player.creative && d < 56 && clearLine(world, c, pe);
    if (sees) this.bodyYaw = Math.atan2(pe[0] - c[0], pe[2] - c[2]);
    this.shootCd -= dt; this.charging = sees && this.shootCd < 0.6;
    if (sees && this.shootCd <= 0 && typeof Game !== 'undefined') {
      this.shootCd = 3 + Math.random() * 2; AUDIO.play('ghastShoot', this.pos);
      const v = [pe[0] - c[0], pe[1] - c[1], pe[2] - c[2]], l = Math.hypot(...v);
      Game.fireball([c[0] + v[0] / l * 2.4, c[1] + v[1] / l * 2.4, c[2] + v[2] / l * 2.4], [v[0] / l * 13, v[1] / l * 13, v[2] / l * 13], 'ghast', true);
    }
    this.soundT -= dt; if (this.soundT < 0) { this.soundT = 6 + Math.random() * 10; AUDIO.play('ghast', this.pos); }
    this.walk += dt * 2;
    const L = world.getLight(Math.floor(c[0]), Math.floor(c[1]), Math.floor(c[2])); this.light = [(L >> 4) / 15, Math.max(0.5, (L & 15) / 15)];
  }
  // magma cubes hop at you; big ones split when killed
  updateCube(world, dt, player) {
    const dx = player.pos[0] - this.pos[0], dz = player.pos[2] - this.pos[2], dist = Math.hypot(dx, dz);
    this.hopCd -= dt; this.vel[1] -= 28 * dt;
    if (this.onGround) { this.vel[0] *= 0.7; this.vel[2] *= 0.7; }
    if (this.onGround && this.hopCd <= 0) {
      const hunt = !player.dead && !player.creative && dist < 20;
      const a = hunt ? Math.atan2(dx, dz) : Math.random() * 6.28; this.bodyYaw = a;
      const f = 2.5 + this.size * 0.6; this.vel = [Math.sin(a) * f, 6 + this.size * 0.8, Math.cos(a) * f]; this.hopCd = 1 + Math.random() * 1.5; AUDIO.play('slime', this.pos);
    }
    physicsStep(world, this, dt, false);
    if (!player.dead && dist < this.hw + 0.6 && Math.abs(player.pos[1] - this.pos[1]) < this.h + 0.5 && this.attackCd <= 0) { this.attackCd = 1; player.hurt(this.size === 4 ? 6 : this.size === 2 ? 4 : 3, 'was slain by a magma cube', [dx / (dist || 1) * 5, 3, dz / (dist || 1) * 5]); }
    this.walk = this.onGround ? 0 : this.walk + dt * 4;
    const L = world.getLight(Math.floor(this.pos[0]), Math.floor(this.pos[1] + 0.5), Math.floor(this.pos[2])); this.light = [(L >> 4) / 15, Math.max(0.4, (L & 15) / 15)];
  }
  // iron golems guard villages: they walk at monsters and swat them into the air
  updateGolem(world, dt, players) {
    let foe = null, fd = 18;
    if (typeof Game !== 'undefined') for (const m of Game.mobs) { if (m.dead || m === this || !(m.T.hostile || m.anger > 0) || m.type === 'iron_golem') continue; const d = Math.hypot(m.pos[0] - this.pos[0], m.pos[2] - this.pos[2]); if (d < fd) { fd = d; foe = m; } }
    this.anger = Math.max(0, this.anger - dt);
    if (!foe && this.anger > 0) for (const q of players) if (!q.dead && !q.creative && this.angryAt && Math.hypot(q.pos[0] - this.angryAt[0], q.pos[2] - this.angryAt[2]) < 4) foe = q;
    let mx = 0, mz = 0;
    if (foe) {
      const dx = foe.pos[0] - this.pos[0], dz = foe.pos[2] - this.pos[2], d = Math.hypot(dx, dz) || 1; mx = dx / d; mz = dz / d;
      if (d < 2.2 && this.attackCd <= 0) { this.attackCd = 1.2; this.swingT = 0.4; AUDIO.play('golemHit', this.pos);
        const dmg = 7 + Math.floor(Math.random() * 15);
        if (foe instanceof Mob) { if (foe.damage(dmg, this.pos)) { foe.vel[1] = 9; if (foe.dead && typeof Game !== 'undefined') Game.mobDrops(foe); } } else foe.hurt(dmg, 'was slain by an iron golem', [mx * 4, 9, mz * 4]); }
    } else {
      this.wanderT -= dt; if (this.wanderT < 0) { this.wanderT = 3 + Math.random() * 6; this.moving = Math.random() < 0.4; this.yaw = Math.random() * 6.28; }
      if (this.home && Math.hypot(this.home[0] - this.pos[0], this.home[1] - this.pos[2]) > 20) { this.moving = true; this.yaw = Math.atan2(this.home[0] - this.pos[0], this.home[1] - this.pos[2]); }
      if (this.moving) { mx = Math.sin(this.yaw) * 0.6; mz = Math.cos(this.yaw) * 0.6; }
    }
    this.swingT = Math.max(0, (this.swingT || 0) - dt);
    if (mx || mz) { const ty = Math.atan2(mx, mz); let d = ty - this.bodyYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); this.bodyYaw += d * Math.min(1, dt * 6); }
    const k = 1 - Math.exp(-(this.onGround ? 10 : 3) * dt); this.vel[0] += (mx * this.T.speed - this.vel[0]) * k; this.vel[2] += (mz * this.T.speed - this.vel[2]) * k;
    this.vel[1] -= 28 * dt; if (this.hitWall && this.onGround && (mx || mz)) this.vel[1] = 8.4;
    physicsStep(world, this, dt, false); this.walk += Math.hypot(this.vel[0], this.vel[2]) * dt;
    const L = world.getLight(Math.floor(this.pos[0]), Math.floor(this.pos[1] + 1.5), Math.floor(this.pos[2])); this.light = [(L >> 4) / 15, (L & 15) / 15];
  }
  damage(n, from) {
    if (this.T.onDamage) return this.T.onDamage.call(this, n, from);
    if (this.dead || this.hurtT > 0.35) return false;
    if (this.type === 'enderman') { this.anger = 30; if (Math.random() < 0.35 && typeof Game !== 'undefined') teleportMob(this, Game.world, 16); }
    this.hp -= n; this.hurtT = 0.5;
    if (from) { const dx = this.pos[0] - from[0], dz = this.pos[2] - from[2], l = Math.hypot(dx, dz) || 1; this.vel[0] = dx / l * 6; this.vel[2] = dz / l * 6; this.vel[1] = 5; }
    if (this.type === 'pig' || this.type === 'cow') this.fleeT = 5;
    if (this.type === 'spider') this.aggro = 20; // hit a spider in daylight and it stops being friendly
    if (this.type === 'zombified_piglin' || this.type === 'iron_golem') { this.anger = 30; this.angryAt = from; if (this.type === 'zombified_piglin' && typeof Game !== 'undefined') Game.alertPiglins(this); }
    AUDIO.play(HURT_SOUND[this.type], this.pos);
    if (this.hp <= 0) { this.dead = true; this.deathT = 0; }
    return true;
  }
  update(world, dt, players, isDay) {
    if (!Array.isArray(players)) players = [players];
    let player = players[0], best = 1e9;
    for (const q of players) { if (q.dead || q.creative) continue; const d = Math.hypot(q.pos[0] - this.pos[0], q.pos[2] - this.pos[2]); if (d < best) { best = d; player = q; } }
    this.hurtT = Math.max(0, this.hurtT - dt); this.attackCd = Math.max(0, this.attackCd - dt);
    if (this.dead) { this.deathT += dt; return; }
    if (this.fireT > 0 && !this.T.fireproof) { this.fireT -= dt; this.fireTick = (this.fireTick || 1) - dt; if (this.fireTick <= 0) { this.fireTick = 1; this.hurtT = 0; if (this.damage(1, null) && this.dead && typeof Game !== 'undefined') Game.mobDrops(this); } }
    if (this.T.custom) { this.T.custom.call(this, world, dt, player, players); return; }
    if (this.type === 'enderman' && this.anger <= 0 && !player.dead && !player.creative) { // looking an enderman in the eye makes it angry
      const e = player.eyePos, hd = [this.pos[0] - e[0], this.pos[1] + 2.6 - e[1], this.pos[2] - e[2]], d = Math.hypot(...hd), f = player.forward;
      if (d < 64 && (hd[0] * f[0] + hd[1] * f[1] + hd[2] * f[2]) / d > 1 - 0.025 / d && clearLine(world, e, [this.pos[0], this.pos[1] + 2.6, this.pos[2]])) { this.anger = 30; AUDIO.play('endermanScream', this.pos); this.stareTp = true; }
    }
    if (this.stareTp && this.anger > 0 && typeof Game !== 'undefined') { this.stareTp = false; const sv = this.pos.slice(); this.pos = [player.pos[0], player.pos[1], player.pos[2]]; if (!teleportMob(this, world, 3)) this.pos = sv; }
    if (this.T.flies) { this.updateGhast(world, dt, player); return; }
    if (this.type === 'iron_golem') { this.updateGolem(world, dt, players); return; }
    if (this.type === 'magma_cube') { this.updateCube(world, dt, player); return; }
    const inWater = blockAt(world, [this.pos[0], this.pos[1] + 0.3, this.pos[2]]) === B.WATER;
    let mx = 0, mz = 0, sp = this.T.speed;
    const dx = player.pos[0] - this.pos[0], dz = player.pos[2] - this.pos[2], dist = Math.hypot(dx, dz), dy = player.pos[1] - this.pos[1];
    this.aggro = Math.max(0, this.aggro - dt);
    const Lm = world.getLight(Math.floor(this.pos[0]), Math.floor(this.pos[1] + 0.5), Math.floor(this.pos[2]));
    const calm = this.type === 'spider' && isDay && (Lm >> 4) >= 12 && this.aggro <= 0; // spiders leave you alone in daylight
    const eye = [this.pos[0], this.pos[1] + this.h * 0.85, this.pos[2]], pe = [player.pos[0], player.pos[1] + 1.5, player.pos[2]];
    this.anger = Math.max(0, this.anger - dt);
    const hunting = (this.T.hostile || this.anger > 0) && !calm && !player.dead && !player.creative && dist < 36 && Math.abs(dy) < 12;
    if (this.type !== 'creeper' || !hunting) this.fuse = Math.max(0, this.fuse - dt);
    if (hunting) {
      const ux = dx / (dist || 1), uz = dz / (dist || 1);
      mx = ux; mz = uz;
      if (this.type === 'skeleton' || this.T.ranged) { // keep at bow range, circle, shoot
        const sees = dist < 18 && clearLine(world, eye, pe);
        if (sees && dist < 6) { mx = -ux; mz = -uz; } else if (sees && dist < 12) { mx = -uz * this.strafe * 0.7; mz = ux * this.strafe * 0.7; if (Math.random() < dt * 0.3) this.strafe *= -1; }
        this.shootCd -= dt;
        if (sees && this.shootCd <= 0 && typeof Game !== 'undefined' && this.T.shoot) { this.T.shoot.call(this, player, eye); this.bodyYaw = Math.atan2(ux, uz); }
        else if (sees && this.shootCd <= 0 && typeof Game !== 'undefined') {
          this.shootCd = 1.6 + Math.random() * 1.2;
          const tgt = [player.pos[0] - eye[0], player.pos[1] + 1.1 - eye[1], player.pos[2] - eye[2]], tl = Math.hypot(...tgt), speed = 20, tt = tl / speed;
          const v = [tgt[0] / tl * speed + (Math.random() - 0.5) * 1.4, tgt[1] / tl * speed + 10 * tt + (Math.random() - 0.5) * 1.2, tgt[2] / tl * speed + (Math.random() - 0.5) * 1.4];
          Game.fireArrow([eye[0] + ux * 0.5, eye[1] - 0.15, eye[2] + uz * 0.5], v, 'mob', this.T.arrowDmg || 3 + Math.floor(Math.random() * 2));
          if (this.type === 'stray') { const la = Game.arrows[Game.arrows.length - 1]; if (la) la.slow = true; }
          this.bodyYaw = Math.atan2(ux, uz);
        }
      } else if (this.type === 'creeper') { // sneak up, hiss, explode
        const close = dist < 2.7 && Math.abs(dy) < 2.5 && clearLine(world, eye, pe);
        if (close || (this.fuse > 0 && dist < 6.5)) { if (this.fuse === 0) AUDIO.play('fuse', this.pos); this.fuse += dt; mx = mz = 0; }
        else this.fuse = Math.max(0, this.fuse - dt);
        if (this.fuse >= 1.5 && typeof Game !== 'undefined') { this.dead = true; this.exploded = true; this.deathT = 9; Game.explode([this.pos[0], this.pos[1] + 0.8, this.pos[2]], 3, this); return; }
      } else if (this.type === 'blaze') { // hover at your height, fire three fireballs at a time
        const sees = dist < 24 && clearLine(world, eye, pe);
        if (sees && dist < 8) { mx = -uz * this.strafe * 0.6; mz = ux * this.strafe * 0.6; }
        this.shootCd -= dt;
        if (sees && this.shootCd <= 0 && typeof Game !== 'undefined') {
          this.burst = (this.burst || 0) + 1; this.shootCd = this.burst % 3 === 0 ? 4 + Math.random() * 2 : 0.35;
          const tgt = [pe[0] - eye[0], pe[1] - 0.4 - eye[1], pe[2] - eye[2]], tl = Math.hypot(...tgt);
          Game.fireball([eye[0], eye[1], eye[2]], [tgt[0] / tl * 14 + (Math.random() - 0.5), tgt[1] / tl * 14, tgt[2] / tl * 14 + (Math.random() - 0.5)], 'blaze', false);
        }
      } else {
        const reach = this.type === 'spider' ? 1.6 : this.type === 'wither_skeleton' ? 1.4 : 1.1;
        if (this.type === 'spider' && dist < 4 && dist > 1.8 && this.onGround && Math.random() < dt * 1.5) { this.vel[0] = ux * 7; this.vel[2] = uz * 7; this.vel[1] = 6; } // pounce
        if (dist < reach && Math.abs(dy) < 1.8 && this.attackCd <= 0) {
          this.attackCd = this.type === 'spider' ? 0.9 : 1.1;
          const why = { enderman: 'was slain by an enderman', silverfish: 'was slain by a silverfish', spider: 'was slain by a spider', zombified_piglin: 'was slain by a zombified piglin', wither_skeleton: 'was slain by a wither skeleton', blaze: 'was slain by a blaze' }[this.type] || 'was slain by a zombie';
          if (player.hurt(this.T.dmg, why, [mx * 5, 0, mz * 5])) { if (this.type === 'wither_skeleton') player.witherT = 10; if (this.type === 'husk') player.food = Math.max(0, player.food - 1); } // the Wither effect; husks make you hungry
        }
      }
      this.soundT -= dt; if (this.soundT < 0) { this.soundT = 5 + Math.random() * 8; if (IDLE_SOUND[this.type]) AUDIO.play(IDLE_SOUND[this.type], this.pos); }
    } else {
      this.wanderT -= dt;
      if (this.fleeT > 0) { this.fleeT -= dt; sp *= 2; if (this.wanderT < 0) { this.wanderT = 0.8; this.yaw = Math.atan2(-dx, -dz) + (Math.random() - 0.5) * 1.5; } }
      else if (this.wanderT < 0) { this.wanderT = 2 + Math.random() * 5; this.moving = Math.random() < 0.55; this.yaw = Math.random() * 6.28; }
      if (this.home && this.fleeT <= 0 && Math.hypot(this.home[0] - this.pos[0], this.home[1] - this.pos[2]) > 22) { this.moving = true; this.yaw = Math.atan2(this.home[0] - this.pos[0], this.home[1] - this.pos[2]); } // villagers stay in their village
      if (this.moving || this.fleeT > 0) { mx = Math.sin(this.yaw); mz = Math.cos(this.yaw); }
      if (this.type === 'villager') { this.soundT -= dt; if (this.soundT < 0) { this.soundT = 8 + Math.random() * 12; if (dist < 16) AUDIO.play('villager', this.pos); } }
      if (this.type === 'pig' || this.type === 'cow') { this.soundT -= dt; if (this.soundT < 0) { this.soundT = 6 + Math.random() * 10; if (dist < 24) AUDIO.play(this.type, this.pos); } }
    }
    if (mx || mz) { const ty = Math.atan2(mx, mz); let d = ty - this.bodyYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); this.bodyYaw += d * Math.min(1, dt * 8); }
    const k = 1 - Math.exp(-(this.onGround ? 12 : 3) * dt);
    this.vel[0] += (mx * sp - this.vel[0]) * k; this.vel[2] += (mz * sp - this.vel[2]) * k;
    if (inWater) { this.vel[1] += (2.2 - this.vel[1]) * Math.min(1, dt * 3); }
    else if (this.T.hovers) { const want = hunting ? player.pos[1] + 1.2 : this.pos[1]; this.vel[1] += ((want - this.pos[1]) * 1.5 - this.vel[1]) * Math.min(1, dt * 2) - 2 * dt; }
    else this.vel[1] -= 28 * dt;
    if (this.hitWall && this.onGround && (mx || mz)) this.vel[1] = 8.4;
    if (this.type === 'spider' && this.hitWall && (mx || mz)) this.vel[1] = Math.max(this.vel[1], 3.4); // spiders climb walls
    // keep out of the player's body
    for (const player of players) if (!player.dead) {
      const sx = this.pos[0] - player.pos[0], sz = this.pos[2] - player.pos[2], sd = Math.hypot(sx, sz), minD = this.hw + player.hw;
      if (sd < minD && Math.abs(this.pos[1] - player.pos[1]) < 1.6) { const push = (minD - sd) / (sd || 1) * 0.5; this.vel[0] += sx * push * 8; this.vel[2] += sz * push * 8; }
    }
    physicsStep(world, this, dt, false);
    this.walk += Math.hypot(this.vel[0], this.vel[2]) * dt;
    // sunlight burns zombies
    const L = world.getLight(Math.floor(this.pos[0]), Math.floor(this.pos[1] + 1.6), Math.floor(this.pos[2]));
    this.light = [(L >> 4) / 15, (L & 15) / 15];
    if (!this.T.fireproof && blockAt(world, [this.pos[0], this.pos[1] + 0.3, this.pos[2]]) === B.LAVA) { this.lavaT = (this.lavaT || 0) - dt; if (this.lavaT <= 0) { this.lavaT = 0.5; this.hurtT = 0; this.damage(4, null); this.burnT = 3; } }
    if (this.T.burns && isDay && (L >> 4) >= 15 && !inWater) {
      this.burnT += dt; if (this.burnT > 1) { this.burnT = 0; this.hurtT = 0; this.damage(1); }
    }
  }
  parts(cam) {
    if (this.T.render) return this.T.render.call(this, cam);
    const P = this.pos, yaw = this.bodyYaw, sw = Math.sin(this.walk * 5) * 0.7 * Math.min(1, Math.hypot(this.vel[0], this.vel[2]) / 1.5);
    const death = this.dead ? Math.min(1, this.deathT * 3) * Math.PI / 2 : 0;
    const out = [];
    const part = (off, size, rx, pivot, color, extra) => {
      const o = rotY(off, yaw);
      let wp = [P[0] + o[0], P[1] + o[1], P[2] + o[2]];
      const m = M4.model(wp[0] - cam[0], wp[1] - cam[1], wp[2] - cam[2], yaw, rx, size[0], size[1], size[2], pivot[0], pivot[1], pivot[2]);
      let mm = m;
      if (death) { // tip over sideways around the feet
        const R = M4.model(P[0] - cam[0], P[1] - cam[1], P[2] - cam[2], yaw, 0, 1, 1, 1);
        const Ri = M4.invert(R), rz = M4.create(); rz[0] = Math.cos(death); rz[1] = Math.sin(death); rz[4] = -Math.sin(death); rz[5] = Math.cos(death);
        mm = M4.mul(R, M4.mul(rz, M4.mul(Ri, m)));
      }
      out.push(Object.assign({ m: mm, color }, extra || {}));
    };
    if (this.type === 'ghast') {
      const W = [0.94, 0.94, 0.92];
      part([0, 0.4, 0], [3.6, 3.6, 3.6], 0, [0, -0.5, 0], W, { face: 1, color2: this.charging ? [0.8, 0.1, 0.1] : [0.25, 0.25, 0.28], tex: [16, 16, 16] });
      for (let k = 0; k < 9; k++) { const tx = ((k % 3) - 1) * 1.1, tz = (Math.floor(k / 3) - 1) * 1.1, len = 1.6 + (k * 37 % 10) / 10; part([tx, 0.45, tz], [0.25, len, 0.25], Math.sin(this.walk * 1.5 + k) * 0.25, [0, 0.5, 0], W.map((c) => c * 0.9)); }
    } else if (this.type === 'blaze') {
      const Y = [0.95, 0.78, 0.25], spin = (performance.now() / 1000) * 2;
      part([0, 1.3, 0], [0.5, 0.5, 0.5], 0, [0, -0.5, 0], Y, { face: 1, color2: [0.3, 0.1, 0.02] });
      for (let ring = 0; ring < 3; ring++) for (let k = 0; k < 4; k++) { const a = spin * (ring % 2 ? -1 : 1) + k * Math.PI / 2 + ring, r = 0.75 - ring * 0.12; const o = rotY([Math.cos(a) * r, 0, Math.sin(a) * r], -yaw); part([o[0], 0.95 - ring * 0.42 + Math.sin(spin + k) * 0.05, o[2]], [0.13, 0.55, 0.13], 0, [0, 0.5, 0], [1, 0.62, 0.12]); }
    } else if (this.type === 'magma_cube') {
      const n = this.size, sq = this.onGround ? 1 : 1 + Math.min(0.4, this.walk * 0.1), w = 0.52 * n;
      for (let k = 0; k < 4; k++) part([0, (k * 0.13 + 0.02) * n * sq, 0], [w, 0.12 * n, w], 0, [0, -0.5, 0], k % 2 ? [0.4, 0.06, 0.04] : [0.22, 0.04, 0.03]);
      part([0, 0.06 * n, 0], [w * 0.9, 0.42 * n * sq, w * 0.9], 0, [0, -0.5, 0], [1, 0.55, 0.1], { face: 1, color2: [1, 0.9, 0.3] });
    } else if (this.type === 'iron_golem') {
      const I2 = [0.84, 0.82, 0.78], arm = this.swingT > 0 ? -1.6 * Math.sin(this.swingT / 0.4 * Math.PI) : sw * 0.8;
      part([0, 2.25, 0], [0.5, 0.6, 0.5], 0, [0, -0.5, 0], I2, { face: 1, color2: [0.5, 0.1, 0.05] });
      part([0, 2.42, 0.3], [0.14, 0.26, 0.14], 0, [0, 0.5, 0], I2.map((c) => c * 0.9));
      part([0, 2.25, 0], [1.1, 1.0, 0.65], 0, [0, 0.5, 0], I2, { tex: [18, 12, 11] });
      part([0, 1.25, 0], [0.6, 0.35, 0.4], 0, [0, 0.5, 0], I2.map((c) => c * 0.95));
      part([-0.7, 2.2, 0], [0.32, 1.5, 0.4], arm, [0, 0.5, 0], I2, { tex: [4, 20, 6] });
      part([0.7, 2.2, 0], [0.32, 1.5, 0.4], this.swingT > 0 ? arm : -sw * 0.8, [0, 0.5, 0], I2, { tex: [4, 20, 6] });
      part([-0.25, 0.9, 0], [0.38, 0.9, 0.38], sw * 0.6, [0, 0.5, 0], I2.map((c) => c * 0.92));
      part([0.25, 0.9, 0], [0.38, 0.9, 0.38], -sw * 0.6, [0, 0.5, 0], I2.map((c) => c * 0.92));
      part([-0.3, 2.0, 0.33], [0.25, 0.7, 0.02], 0, [0, 0.5, 0], [0.25, 0.5, 0.2]); // vines
    } else if (this.type === 'wither_skeleton') {
      const bone = [0.16, 0.16, 0.17], s2 = 1.2;
      part([0, 1.5 * s2, 0], [0.5 * s2, 0.5 * s2, 0.5 * s2], 0, [0, -0.5, 0], bone, { face: 1, color2: [0.02, 0.02, 0.02] });
      part([0, 1.5 * s2, 0], [0.44 * s2, 0.75 * s2, 0.2 * s2], 0, [0, 0.5, 0], bone.map((c) => c * 0.85), { tex: [8, 12, 4] });
      part([-0.3 * s2, 1.45 * s2, 0], [0.12 * s2, 0.75 * s2, 0.12 * s2], -Math.PI / 2 + sw * 0.2, [0, 0.5, 0], bone);
      part([0.3 * s2, 1.45 * s2, 0], [0.12 * s2, 0.75 * s2, 0.12 * s2], -Math.PI / 2 - sw * 0.2, [0, 0.5, 0], bone);
      part([0.3 * s2, 1.45 * s2, 0.85 * s2], [0.08, 0.08, 0.9], 0, [0, 0, -0.5], [0.5, 0.5, 0.52]); // stone sword
      part([-0.11 * s2, 0.75 * s2, 0], [0.12 * s2, 0.75 * s2, 0.12 * s2], sw, [0, 0.5, 0], bone);
      part([0.11 * s2, 0.75 * s2, 0], [0.12 * s2, 0.75 * s2, 0.12 * s2], -sw, [0, 0.5, 0], bone);
    } else if (this.type === 'zombified_piglin') {
      const skin = [0.9, 0.62, 0.58], rot = [0.45, 0.6, 0.35];
      part([0, 1.5, 0], [0.62, 0.55, 0.55], 0, [0, -0.5, 0], skin, { face: 1, color2: [0.1, 0.05, 0.05], tex: [10, 8, 8] });
      part([0, 1.7, 0.32], [0.3, 0.22, 0.1], 0, [0, 0.5, 0], skin.map((c) => c * 0.9));
      part([0.2, 1.88, 0], [0.12, 0.18, 0.4], 0, [0, -0.5, 0], rot); // the bared skull
      part([0, 1.5, 0], [0.5, 0.75, 0.26], 0, [0, 0.5, 0], [0.42, 0.3, 0.18], { tex: [8, 12, 4] });
      part([-0.37, 1.45, 0], [0.24, 0.75, 0.24], (this.anger > 0 ? -Math.PI / 2 : 0) + sw * 0.3, [0, 0.5, 0], skin);
      part([0.37, 1.45, 0], [0.24, 0.75, 0.24], (this.anger > 0 ? -Math.PI / 2 : 0) - sw * 0.3, [0, 0.5, 0], rot);
      part([0.37, 1.45, 0.75], [0.06, 0.06, 0.8], 0, [0, 0, -0.5], [0.98, 0.82, 0.3]); // golden sword
      part([-0.125, 0.75, 0], [0.25, 0.75, 0.25], sw, [0, 0.5, 0], [0.3, 0.22, 0.14]);
      part([0.125, 0.75, 0], [0.25, 0.75, 0.25], -sw, [0, 0.5, 0], skin);
    } else if (this.type === 'villager') {
      const P2 = PROFESSIONS[this.prof] || PROFESSIONS.farmer, skin = [0.72, 0.52, 0.4];
      part([0, 1.45, 0], [0.5, 0.56, 0.5], 0, [0, -0.5, 0], skin, { face: 5, color2: [0.12, 0.35, 0.12] });
      part([0, 1.62, 0.28], [0.13, 0.27, 0.12], 0, [0, 0.5, 0], skin.map((c) => c * 0.92)); // the nose
      part([0, 1.45, 0], [0.52, 0.85, 0.32], 0, [0, 0.5, 0], P2.robe, { tex: [8, 14, 5] });
      part([0, 0.62, 0], [0.54, 0.62, 0.34], 0, [0, 0.5, 0], P2.robe.map((c) => c * 0.85), { tex: [8, 10, 5] });
      part([0, 1.12, 0.2], [0.62, 0.24, 0.24], 0, [0, 0, 0], P2.trim); // folded arms
      part([-0.125, 0.4, 0], [0.24, 0.4, 0.24], sw, [0, 0.5, 0], P2.robe.map((c) => c * 0.6));
      part([0.125, 0.4, 0], [0.24, 0.4, 0.24], -sw, [0, 0.5, 0], P2.robe.map((c) => c * 0.6));
    } else if (this.type === 'skeleton') {
      const bone = [0.78, 0.78, 0.74], dark = [0.05, 0.05, 0.05], aim = this.shootCd < 0.6 ? 1 : 0;
      part([0, 1.5, 0], [0.5, 0.5, 0.5], 0, [0, -0.5, 0], bone, { face: 1, color2: dark });
      part([0, 1.5, 0], [0.44, 0.75, 0.2], 0, [0, 0.5, 0], bone.map(c => c * 0.85), { tex: [8, 12, 4] });
      part([-0.3, 1.45, 0], [0.12, 0.75, 0.12], -Math.PI / 2 + sw * 0.15 * (1 - aim), [0, 0.5, 0], bone, { tex: [2, 12, 2] });
      part([0.3, 1.45, 0], [0.12, 0.75, 0.12], -Math.PI / 2 - sw * 0.15, [0, 0.5, 0], bone, { tex: [2, 12, 2] });
      part([-0.3, 1.47, 0.74], [0.06, 0.7, 0.06], 0, [0, 0, 0], [0.42, 0.3, 0.16]); // the bow in its left hand
      part([-0.11, 0.75, 0], [0.12, 0.75, 0.12], sw, [0, 0.5, 0], bone, { tex: [2, 12, 2] });
      part([0.11, 0.75, 0], [0.12, 0.75, 0.12], -sw, [0, 0.5, 0], bone, { tex: [2, 12, 2] });
    } else if (this.type === 'creeper') {
      const sw2 = 1 + this.fuse * 0.16, flash = this.fuse > 0 && Math.sin(this.fuse * 22) > 0;
      const g = flash ? [0.95, 0.98, 0.95] : [0.33, 0.66, 0.3];
      part([0, 1.2 * sw2, 0], [0.5 * sw2, 0.5 * sw2, 0.5 * sw2], 0, [0, -0.5, 0], g, { face: 3, color2: [0.02, 0.04, 0.02], tex: [8, 8, 8] });
      part([0, 1.2, 0], [0.5 * sw2, 0.85 * sw2, 0.26 * sw2], 0, [0, 0.5, 0], g, { tex: [8, 12, 4] });
      const legs = [[-0.13, 0.36, 0.23, sw], [0.13, 0.36, 0.23, -sw], [-0.13, 0.36, -0.23, -sw], [0.13, 0.36, -0.23, sw]];
      for (const [x, y, z, a] of legs) part([x, y, z], [0.25, 0.36, 0.25], a * 0.6, [0, 0.5, 0], g.map(c => c * 0.9), { tex: [4, 6, 4] });
    } else if (this.type === 'spider') {
      const body = [0.2, 0.17, 0.15], s3 = Math.sin(this.walk * 9);
      part([0, 0.45, 0.45], [0.55, 0.5, 0.45], 0, [0, -0.5, 0], body, { face: 4, color2: [0.95, 0.08, 0.06] });
      part([0, 0.45, 0.05], [0.4, 0.38, 0.35], 0, [0, -0.5, 0], body.map(c => c * 0.8));
      part([0, 0.4, -0.55], [0.75, 0.6, 0.85], 0, [0, -0.5, 0], body, { tex: [10, 8, 12] });
      for (let k = 0; k < 4; k++) for (const sd of [-1, 1]) { // eight long legs
        const z = 0.25 - k * 0.17, ph = (k % 2 ? 1 : -1) * sd * s3 * 0.35;
        const m = M4.model(0, 0, 0, yaw + sd * (Math.PI / 2 + (k - 1.5) * 0.35) + ph, 0.65, 0.08, 0.08, 1.0, 0, 0, -0.5);
        const o = rotY([sd * 0.2, 0.62, z], yaw);
        m[12] += P[0] + o[0] - cam[0]; m[13] += P[1] + o[1] - cam[1]; m[14] += P[2] + o[2] - cam[2]; // keep the pivot: legs start at the body
        out.push({ m: death ? M4.mul(M4.model(0, -death * 0.3, 0, 0, 0, 1, 1, 1), m) : m, color: body.map(c => c * 0.75) });
      }
    } else if (this.type === 'zombie') {
      const skin = [0.33, 0.52, 0.27], shirt = [0.1, 0.5, 0.56], pants = [0.24, 0.22, 0.52];
      part([0, 1.5, 0], [0.5, 0.5, 0.5], 0, [0, -0.5, 0], skin, { face: 1, color2: [0.05, 0.08, 0.05] });
      part([0, 1.5, 0], [0.5, 0.75, 0.26], 0, [0, 0.5, 0], shirt, { tex: [8, 12, 4] });
      part([-0.37, 1.45, 0], [0.24, 0.75, 0.24], -Math.PI / 2 + sw * 0.2, [0, 0.5, 0], skin, { tex: [4, 12, 4] });
      part([0.37, 1.45, 0], [0.24, 0.75, 0.24], -Math.PI / 2 - sw * 0.2, [0, 0.5, 0], skin, { tex: [4, 12, 4] });
      part([-0.125, 0.75, 0], [0.25, 0.75, 0.25], sw, [0, 0.5, 0], pants, { tex: [4, 12, 4] });
      part([0.125, 0.75, 0], [0.25, 0.75, 0.25], -sw, [0, 0.5, 0], pants, { tex: [4, 12, 4] });
    } else {
      const pink = [0.93, 0.6, 0.58];
      part([0, 0.35, -0.05], [0.62, 0.5, 0.9], 0, [0, -0.5, 0], pink, { tex: [10, 8, 14] });
      part([0, 0.4, 0.5], [0.5, 0.5, 0.45], 0, [0, -0.5, -0.5], pink, { face: 2, color2: [0.98, 0.72, 0.7] });
      const legs = [[-0.18, 0.35, 0.28, sw], [0.18, 0.35, 0.28, -sw], [-0.18, 0.35, -0.38, -sw], [0.18, 0.35, -0.38, sw]];
      for (const [x, y, z, a] of legs) part([x, y, z], [0.22, 0.35, 0.22], a, [0, 0.5, 0], pink.map(c => c * 0.92), { tex: [4, 6, 4] });
    }
    return out;
  }
  rayHit(o, d, maxT) { // ray vs AABB
    const mn = [this.pos[0] - this.hw, this.pos[1], this.pos[2] - this.hw], mx = [this.pos[0] + this.hw, this.pos[1] + this.h, this.pos[2] + this.hw];
    let t0 = 0, t1 = maxT;
    for (let a = 0; a < 3; a++) {
      if (Math.abs(d[a]) < 1e-9) { if (o[a] < mn[a] || o[a] > mx[a]) return -1; continue; }
      let ta = (mn[a] - o[a]) / d[a], tb = (mx[a] - o[a]) / d[a]; if (ta > tb) [ta, tb] = [tb, ta];
      t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); if (t0 > t1) return -1;
    }
    return t0;
  }
}

// ---------- dropped items ----------
class ItemDrop {
  constructor(id, count, dur, pos, vel, pickDelay, ench) {
    this.id = id; this.count = count; this.dur = dur; this.ench = ench; this.pos = pos.slice();
    this.vel = vel ? vel.slice() : [(Math.random() - 0.5) * 2.4, 3.2 + Math.random(), (Math.random() - 0.5) * 2.4];
    this.hw = 0.12; this.h = 0.24; this.age = 0; this.pickT = pickDelay === undefined ? 0.5 : pickDelay;
    this.spin = Math.random() * 6.283; this.light = [1, 0]; this.onGround = false;
    this.uid = ItemDrop.next = (ItemDrop.next || 0) + 1;
  }
  update(world, dt) {
    this.age += dt; this.pickT -= dt; this.spin += dt * 1.7;
    const bx = Math.floor(this.pos[0]), by = Math.floor(this.pos[1] + 0.05), bz = Math.floor(this.pos[2]);
    if (world.isSolid(bx, by, bz)) { // buried by a placed block: pop out on top
      let y = by; while (y < WH - 1 && world.isSolid(bx, y, bz)) y++; this.pos[1] = y + 0.01; this.vel = [0, 0, 0];
    }
    const water = world.getBlock(bx, by, bz) === B.WATER;
    if (water) { this.vel[1] += (1.4 - this.vel[1]) * Math.min(1, dt * 3); this.vel[0] *= Math.exp(-2 * dt); this.vel[2] *= Math.exp(-2 * dt); }
    else this.vel[1] = Math.max(this.vel[1] - 22 * dt, -30);
    physicsStep(world, this, dt, false);
    if (this.onGround) { const f = Math.exp(-9 * dt); this.vel[0] *= f; this.vel[2] *= f; }
    const L = world.getLight(bx, Math.floor(this.pos[1] + 0.2), bz); this.light = [(L >> 4) / 15, (L & 15) / 15];
  }
}

// ---------- other players (online) ----------
const SHIRTS = [[0.16, 0.62, 0.64], [0.85, 0.36, 0.24], [0.33, 0.6, 0.25], [0.52, 0.33, 0.72], [0.9, 0.72, 0.22], [0.22, 0.42, 0.82], [0.88, 0.45, 0.6], [0.4, 0.4, 0.44]];
class RemotePlayer {
  constructor(id, name) {
    this.id = id; this.name = name || 'Player'; this.pos = null; this.tpos = null; this.yaw = 0; this.tyaw = 0; this.pitch = 0;
    this.walk = 0; this.swing = 0; this.sneak = false; this.dead = false; this.creative = false; this.hw = 0.3; this.h = 1.8;
    this.light = [1, 0]; this.speed = 0; this.shirt = SHIRTS[id % SHIRTS.length]; this.seen = 0; this.hurtT = 0;
  }
  setState(s) {
    this.tpos = s.p; this.tyaw = s.y; this.pitch = s.pi || 0; this.sneak = !!s.s; this.dead = !!s.d; this.creative = !!s.c; this.full = !!s.f;
    if (s.sw) this.swing = 1; if (!this.pos) { this.pos = s.p.slice(); this.yaw = s.y; } this.seen = performance.now();
  }
  update(world, dt) {
    if (!this.pos) return;
    this.swing = Math.max(0, this.swing - dt * 3.2); this.hurtT = Math.max(0, this.hurtT - dt);
    const d = [this.tpos[0] - this.pos[0], this.tpos[1] - this.pos[1], this.tpos[2] - this.pos[2]];
    if (Math.hypot(...d) > 8) this.pos = this.tpos.slice();
    else { const k = 1 - Math.exp(-14 * dt); for (let i = 0; i < 3; i++) this.pos[i] += d[i] * k; }
    const hv = Math.hypot(d[0], d[2]); this.speed += (Math.min(hv * 10, 6) - this.speed) * Math.min(1, dt * 8); this.walk += this.speed * dt;
    let dy = this.tyaw - this.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); this.yaw += dy * Math.min(1, dt * 14);
    const L = world.getLight(Math.floor(this.pos[0]), Math.floor(this.pos[1] + 1.6), Math.floor(this.pos[2])); this.light = [(L >> 4) / 15, (L & 15) / 15];
  }
  // Mobs on the host attack remote players through this; the game sends the damage over the network
  hurt(amount, source, kb) { if (this.dead || this.creative || this.hurtT > 0) return false; this.hurtT = 0.5; if (this.onHurt) this.onHurt(amount, source, kb); return true; }
  parts(cam) {
    if (!this.pos || this.dead) return [];
    const P = this.pos, yaw = this.yaw + Math.PI, sw = Math.sin(this.walk * 1.6) * 0.75 * Math.min(1, this.speed / 2);
    const swing = Math.sin(Math.min(1, this.swing) * Math.PI), dip = this.sneak ? 0.15 : 0, out = [];
    const part = (off, size, rx, pivot, color, extra) => {
      const o = rotY(off, yaw);
      out.push(Object.assign({ m: M4.model(P[0] + o[0] - cam[0], P[1] + o[1] - cam[1], P[2] + o[2] - cam[2], yaw, rx, size[0], size[1], size[2], pivot[0], pivot[1], pivot[2]), color }, extra || {}));
    };
    const skin = [0.85, 0.64, 0.5], pants = [0.2, 0.24, 0.46], hair = [0.28, 0.18, 0.11];
    part([0, 1.5 - dip, 0], [0.5, 0.5, 0.5], -this.pitch, [0, -0.5, 0], skin, { face: 1, color2: [0.12, 0.1, 0.25] });
    part([0, 1.5 - dip, 0], [0.52, 0.1, 0.52], -this.pitch, [0, -4.5, 0], hair, { tex: [8, 2, 8] });
    part([0, 1.5 - dip, 0], [0.5, 0.75, 0.26], this.sneak ? 0.35 : 0, [0, 0.5, 0], this.shirt, { tex: [8, 12, 4] });
    part([-0.37, 1.45 - dip, 0], [0.24, 0.75, 0.24], -sw - swing * 1.4, [0, 0.5, 0], skin, { tex: [4, 12, 4] });
    part([0.37, 1.45 - dip, 0], [0.24, 0.75, 0.24], sw, [0, 0.5, 0], skin, { tex: [4, 12, 4] });
    part([-0.125, 0.75, 0], [0.25, 0.75, 0.25], sw, [0, 0.5, 0], pants, { tex: [4, 12, 4] });
    part([0.125, 0.75, 0], [0.25, 0.75, 0.25], -sw, [0, 0.5, 0], pants, { tex: [4, 12, 4] });
    return out;
  }
}

// ---------- arrows ----------
class Arrow {
  constructor(pos, vel, owner, dmg) { this.pos = pos.slice(); this.vel = vel.slice(); this.owner = owner; this.dmg = dmg; this.age = 0; this.stuck = false; this.uid = Arrow.next = (Arrow.next || 0) + 1; this.light = [1, 0]; }
  parts(cam) {
    const v = this.stuck ? this.dir : this.vel, h = Math.hypot(v[0], v[2]), yaw = Math.atan2(v[0], v[2]), pitch = -Math.atan2(v[1], h);
    const P = [this.pos[0] - cam[0], this.pos[1] - cam[1], this.pos[2] - cam[2]];
    return [
      { m: M4.model(P[0], P[1], P[2], yaw, pitch, 0.045, 0.045, 0.62, 0, 0, 0.5), color: [0.45, 0.32, 0.18] }, // pos is the tip
      { m: M4.model(P[0], P[1], P[2], yaw, pitch, 0.08, 0.08, 0.1, 0, 0, 0.3), color: [0.55, 0.55, 0.58] },
      { m: M4.model(P[0], P[1], P[2], yaw, pitch, 0.13, 0.012, 0.14, 0, 0, 3.9), color: [0.92, 0.92, 0.9] },
    ];
  }
}
// ---------- lit TNT ----------
class PrimedTNT {
  constructor(pos, fuse) { this.pos = pos.slice(); this.vel = [(Math.random() - 0.5) * 1.2, 3, (Math.random() - 0.5) * 1.2]; this.fuse = fuse; this.hw = 0.49; this.h = 0.98; this.onGround = false; this.light = [1, 0]; this.uid = PrimedTNT.next = (PrimedTNT.next || 0) + 1; }
  update(world, dt) {
    this.fuse -= dt; this.vel[1] = Math.max(this.vel[1] - 22 * dt, -30);
    physicsStep(world, this, dt, false); if (this.onGround) { this.vel[0] *= 0.8; this.vel[2] *= 0.8; }
    const L = world.getLight(Math.floor(this.pos[0]), Math.floor(this.pos[1] + 0.5), Math.floor(this.pos[2])); this.light = [(L >> 4) / 15, (L & 15) / 15];
  }
  parts(cam) {
    const flash = Math.floor(this.fuse * 4) % 2 === 0, s = 1 + Math.max(0, 0.5 - this.fuse) * 0.3;
    const P = [this.pos[0] - cam[0], this.pos[1] + 0.49 - cam[1], this.pos[2] - cam[2]];
    return [
      { m: M4.model(P[0], P[1], P[2], 0, 0, 0.98 * s, 0.98 * s, 0.98 * s), color: flash ? [1, 1, 1] : [0.78, 0.18, 0.14], tex: [8, 8, 8] },
      { m: M4.model(P[0], P[1], P[2], 0, 0, 1.0 * s, 0.24 * s, 1.0 * s), color: flash ? [1, 1, 1] : [0.92, 0.92, 0.88] },
    ];
  }
}

// ---------- fireballs (ghasts: explosive; blazes: small, they burn) ----------
class Fireball {
  constructor(pos, vel, owner, big) { this.pos = pos.slice(); this.vel = vel.slice(); this.owner = owner; this.big = big; this.age = 0; this.light = [1, 1]; this.uid = Fireball.next = (Fireball.next || 0) + 1; }
  parts(cam) {
    const P = [this.pos[0] - cam[0], this.pos[1] - cam[1], this.pos[2] - cam[2]], s = this.big ? 1 : 0.3, a = this.age * 6;
    if (this.owner === 'wither') { const s2 = this.big ? 0.6 : 0.35; return [{ m: M4.model(P[0], P[1], P[2], this.age * 2, 0, s2, s2, s2), color: this.blue ? [0.4, 0.55, 1] : [0.12, 0.12, 0.14], face: 1, color2: [0.9, 0.9, 1] }]; }
    const shul = this.owner === 'shulker', c1 = shul ? [0.95, 0.92, 0.85] : this.owner === 'ender_dragon' ? [0.8, 0.3, 0.9] : [1, 0.55, 0.12], c2 = shul ? [0.8, 0.6, 0.85] : this.owner === 'ender_dragon' ? [0.95, 0.6, 1] : [1, 0.9, 0.4];
    return [{ m: M4.model(P[0], P[1], P[2], a, a * 0.7, s, s, s), color: c1, tex: [4, 4, 4], emis: 0.8 }, { m: M4.model(P[0], P[1], P[2], -a, a, s * 0.7, s * 0.7, s * 0.7), color: c2, emis: 1 }];
  }
}
