'use strict';
// Experience and enchanting, cows, the Wither, and the Deep Dark: sculk, sensors, shriekers, the Warden and ancient cities.

// ---------- experience ----------
function xpForLevel(L) { return L <= 15 ? 2 * L + 7 : L <= 30 ? 5 * L - 38 : 9 * L - 158; } // points from level L to L+1 (Minecraft's table)
function xpLevel(total) { let L = 0, left = total; while (left >= xpForLevel(L)) { left -= xpForLevel(L); L++; } return { level: L, frac: left / xpForLevel(L) }; }
function xpTotalAt(L) { let t = 0; for (let k = 0; k < L; k++) t += xpForLevel(k); return t; }
const MOB_XP = { zombie: 5, skeleton: 5, creeper: 5, spider: 5, enderman: 5, silverfish: 5, shulker: 5, ghast: 5, blaze: 10, zombified_piglin: 5, wither_skeleton: 5, warden: 5, wither: 50, pig: [1, 3], cow: [1, 3] };
const BLOCK_XP = { [B.COAL_ORE]: [0, 2], [B.DEEPSLATE_COAL]: [0, 2], [B.DIAMOND_ORE]: [3, 7], [B.DEEPSLATE_DIAMOND]: [3, 7], [B.EMERALD_ORE]: [3, 7], [B.LAPIS_ORE]: [2, 5], [B.DEEPSLATE_LAPIS]: [2, 5],
  [B.REDSTONE_ORE]: [1, 5], [B.DEEPSLATE_REDSTONE]: [1, 5], [B.NETHER_QUARTZ_ORE]: [2, 5], [B.NETHER_GOLD_ORE]: [0, 1], [B.SPAWNER]: [15, 43], [B.SCULK]: [1, 1], [B.SCULK_SENSOR]: [5, 5], [B.SCULK_SHRIEKER]: [5, 5], [B.SCULK_CATALYST]: [5, 5] };

// ---------- enchanting ----------
const ENCH = {
  sharpness: { name: 'Sharpness', max: 5, w: 10, on: ['sword', 'axe'] },
  knockback: { name: 'Knockback', max: 2, w: 5, on: ['sword'] },
  fire_aspect: { name: 'Fire Aspect', max: 2, w: 2, on: ['sword'] },
  looting: { name: 'Looting', max: 3, w: 2, on: ['sword'] },
  efficiency: { name: 'Efficiency', max: 5, w: 10, on: ['pick', 'axe', 'shovel', 'hoe'] },
  fortune: { name: 'Fortune', max: 3, w: 2, on: ['pick', 'axe', 'shovel', 'hoe'], not: 'silk_touch' },
  silk_touch: { name: 'Silk Touch', max: 1, w: 1, on: ['pick', 'axe', 'shovel', 'hoe'], not: 'fortune' },
  unbreaking: { name: 'Unbreaking', max: 3, w: 5, on: ['sword', 'pick', 'axe', 'shovel', 'hoe', 'bow'] },
  power: { name: 'Power', max: 5, w: 10, on: ['bow'] },
  punch: { name: 'Punch', max: 2, w: 2, on: ['bow'] },
  flame: { name: 'Flame', max: 1, w: 2, on: ['bow'] },
  infinity: { name: 'Infinity', max: 1, w: 1, on: ['bow'] },
};
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];
const ENCHANTABILITY = { wood: 15, stone: 5, iron: 14, diamond: 10, gold: 22, netherite: 15 };
function itemKind(it) { return it.tool || (it.ranged ? 'bow' : null); }
function enchantabilityOf(it) { if (it.ranged) return 1; const m = (it.icon || '').split('_')[0]; return ENCHANTABILITY[m] || 1; }
function enchName(e) { return Object.entries(e || {}).map(([k, v]) => ENCH[k].name + (ENCH[k].max > 1 ? ' ' + ROMAN[v] : '')).join(', '); }
function rollEnchants(it, level, rnd) {
  const kind = itemKind(it); if (!kind) return null;
  const pool = Object.keys(ENCH).filter((k) => ENCH[k].on.includes(kind)); if (!pool.length) return null;
  const e = enchantabilityOf(it), q = Math.floor(e / 4) + 1;
  let mod = level + 1 + Math.floor(rnd() * q) + Math.floor(rnd() * q);
  mod = Math.max(1, Math.round(mod * (1 + (rnd() + rnd() - 1) * 0.15)));
  const out = {};
  const pick = () => {
    const cands = pool.filter((k) => !(k in out) && !(ENCH[k].not && ENCH[k].not in out));
    if (!cands.length) return false;
    let tot = cands.reduce((a, k) => a + ENCH[k].w, 0), r = rnd() * tot, k = cands[0];
    for (const c of cands) { r -= ENCH[c].w; if (r <= 0) { k = c; break; } }
    out[k] = clamp(1 + Math.floor(mod * ENCH[k].max / 34), 1, ENCH[k].max); return true;
  };
  pick();
  while (rnd() < (mod + 1) / 50) { if (!pick()) break; mod = Math.floor(mod / 2); }
  return out;
}
function seededRng(seed) { let s = seed | 0; return () => { s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9 | 0; return ((s ^ (s >>> 13)) >>> 0) / 4294967296; }; }

// ---------- cows ----------
MOB_TYPES.cow = { hp: 10, hw: 0.45, h: 1.4, speed: 1.2, hostile: false };
MOB_LIST.push('cow', 'wither', 'warden');
HURT_SOUND.cow = 'cowHurt';
MOB_TYPES.cow.render = function (cam) {
  const P = this.pos, yaw = this.bodyYaw, sw = Math.sin(this.walk * 5) * 0.6 * Math.min(1, Math.hypot(this.vel[0], this.vel[2]) / 1.2), out = [];
  const death = this.dead ? Math.min(1, this.deathT * 3) * 0.7 : 0;
  const part = (off, size, rx, pivot, color, extra) => { const q = rotY(off, yaw); out.push(Object.assign({ m: M4.model(P[0] + q[0] - cam[0], P[1] + q[1] - cam[1] - death * 0.5, P[2] + q[2] - cam[2], yaw, rx, size[0], size[1], size[2], pivot[0], pivot[1], pivot[2]), color }, extra || {})); };
  const brown = [0.3, 0.2, 0.14], white = [0.9, 0.88, 0.84];
  part([0, 0.75, 0], [0.75, 0.6, 1.1], 0, [0, -0.5, 0], brown, { tex: [12, 10, 18] });
  part([0.2, 0.95, -0.15], [0.4, 0.42, 0.55], 0, [0, -0.5, 0], white, { tex: [6, 6, 8] });
  part([0, 1.05, 0.62], [0.55, 0.5, 0.4], 0, [0, -0.5, -0.5], brown, { face: 2, color2: [0.85, 0.75, 0.7] });
  for (const sx of [-0.33, 0.33]) part([sx, 1.5, 0.66], [0.1, 0.14, 0.1], 0, [0, -0.5, 0], white);
  const legs = [[-0.22, 0.75, 0.38, sw], [0.22, 0.75, 0.38, -sw], [-0.22, 0.75, -0.38, -sw], [0.22, 0.75, -0.38, sw]];
  for (const [x, y, z, a] of legs) part([x, y, z], [0.24, 0.75, 0.24], a, [0, 0.5, 0], brown.map((c) => c * 0.9), { tex: [4, 12, 4] });
  return out;
};

// ---------- the Wither ----------
MOB_TYPES.wither = {
  hp: 300, hw: 0.9, h: 3.5, speed: 0, hostile: true, boss: true, fireproof: true,
  custom(world, dt, player) {
    const W = this; W.t = (W.t || 0) + dt; W.light = [1, 0.3];
    if (W.spawnT !== undefined && W.spawnT < 10) { // charging up: grows its health, then a huge blast
      W.spawnT += dt; W.hp = Math.min(W.maxHp, W.maxHp * W.spawnT / 10); W.pos[1] += Math.sin(W.t * 3) * 0.004;
      if (W.spawnT >= 10) { W.hp = W.maxHp; Game.explode([W.pos[0], W.pos[1] + 1.5, W.pos[2]], 7, W); AUDIO.play('witherSpawn', W.pos); }
      return;
    }
    W.regenT = (W.regenT || 0) + dt; if (W.regenT > 1) { W.regenT = 0; W.hp = Math.min(W.maxHp, W.hp + 1); }
    const T = player && !player.dead && !player.creative && Math.hypot(player.pos[0] - W.pos[0], player.pos[2] - W.pos[2]) < 64 ? player : null;
    W.ang = (W.ang || 0) + dt * 0.6;
    const tgt = T ? [T.pos[0] + Math.cos(W.ang) * 8, T.pos[1] + 4, T.pos[2] + Math.sin(W.ang) * 8] : [W.pos[0], W.pos[1], W.pos[2]];
    const v = [tgt[0] - W.pos[0], tgt[1] - W.pos[1], tgt[2] - W.pos[2]], l = Math.hypot(...v) || 1, sp = Math.min(6, l);
    for (let i = 0; i < 3; i++) W.vel[i] += (v[i] / l * sp - W.vel[i]) * Math.min(1, dt * 1.5);
    W.hw = 0.45; physicsStep(world, W, dt, false); W.hw = 0.9;
    if (W.hitWall && T) { // it chews through blocks in its way
      const L = []; for (let dy = 0; dy < 4; dy++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const x = Math.floor(W.pos[0]) + dx, y = Math.floor(W.pos[1]) + dy, z = Math.floor(W.pos[2]) + dz, id = world.getBlock(x, y, z); if (id && BLOCKS[id].hardness !== Infinity && id !== B.OBSIDIAN && id !== B.WATER) L.push([x, y, z, B.AIR]); }
      if (L.length) Game.setBlocksNet(L);
    }
    if (T) W.bodyYaw = Math.atan2(T.pos[0] - W.pos[0], T.pos[2] - W.pos[2]);
    W.shootCd -= dt;
    if (T && W.shootCd <= 0) {
      const head = [W.pos[0], W.pos[1] + 3.2, W.pos[2]], aim = [T.pos[0] - head[0], T.pos[1] + 1.2 - head[1], T.pos[2] - head[2]], al = Math.hypot(...aim);
      if (al < 40 && clearLine(world, head, [T.pos[0], T.pos[1] + 1.5, T.pos[2]])) {
        W.shootCd = 0.8 + Math.random() * 1.4; const blue = Math.random() < 0.1;
        const f = new Fireball(head, aim.map((c) => c / al * (blue ? 7 : 14)), 'wither', false); f.blue = blue; Game.fireballs.push(f); AUDIO.play('witherShoot', head);
      }
    }
    this.soundT -= dt; if (this.soundT < 0) { this.soundT = 5 + Math.random() * 6; AUDIO.play('wither', W.pos); }
  },
  onDamage(n, from) {
    const W = this;
    if (W.dead || W.hurtT > 0.35 || (W.spawnT !== undefined && W.spawnT < 10)) return false;
    if (W.hp < W.maxHp / 2 && Game._arrowHit) { AUDIO.play('shulkerClosed', W.pos); return false; } // wither armour turns arrows aside
    W.hp -= n; W.hurtT = 0.5; AUDIO.play('witherHurt', W.pos);
    if (W.hp <= 0) { W.dead = true; W.deathT = 0; AUDIO.play('witherDeath', W.pos); Game.explode([W.pos[0], W.pos[1] + 1.5, W.pos[2]], 3, W); }
    return true;
  },
  render(cam) {
    const W = this, P = W.pos, yaw = W.bodyYaw, out = [], charging = W.spawnT !== undefined && W.spawnT < 10, armour = W.hp < W.maxHp / 2;
    const dark = charging ? [0.35, 0.4, 0.75] : [0.12, 0.12, 0.13], bone = charging ? [0.5, 0.55, 0.9] : [0.22, 0.22, 0.24];
    const sink = W.dead ? Math.min(1, W.deathT) * 2 : 0;
    const part = (off, size, rx, color, extra) => { const q = rotY(off, yaw); out.push(Object.assign({ m: M4.model(P[0] + q[0] - cam[0], P[1] + q[1] - cam[1] - sink, P[2] + q[2] - cam[2], yaw, rx, size[0], size[1], size[2], 0, -0.5, 0), color }, extra || {})); };
    const bob = Math.sin((W.t || 0) * 2) * 0.1;
    part([0, 2.85 + bob, 0], [2.2, 0.35, 0.35], 0, bone);
    part([0, 3.15 + bob, 0], [0.8, 0.8, 0.8], 0, dark, { face: 1, color2: [0.9, 0.9, 1] });
    part([-1.05, 3 + bob, 0], [0.6, 0.6, 0.6], 0, dark, { face: 1, color2: [0.9, 0.9, 1] });
    part([1.05, 3 + bob, 0], [0.6, 0.6, 0.6], 0, dark, { face: 1, color2: [0.9, 0.9, 1] });
    part([0, 1.65 + bob, 0], [0.3, 1.25, 0.3], 0.25, bone);
    for (let k = 0; k < 3; k++) part([0, 2.35 - k * 0.32 + bob, 0.1], [1.0, 0.16, 0.55], 0.25, bone);
    part([0, 0.6 + bob, -0.35], [0.25, 1.05, 0.25], 0.6 + Math.sin((W.t || 0) * 1.5) * 0.15, bone);
    if (armour) part([0, 1.8 + bob, 0], [2.6, 2.6, 1.4], 0, [0.55, 0.6, 0.95], { emis: 0.25 });
    return out;
  },
};

// ---------- the Warden ----------
MOB_TYPES.warden = {
  hp: 500, hw: 0.45, h: 2.9, speed: 0, hostile: true,
  custom(world, dt, player) {
    const W = this; W.t = (W.t || 0) + dt; W.light = [0.1, 0.1];
    W.anger = Math.max(0, (W.anger || 0) - dt); W.tendril = Math.max(0, (W.tendril || 0) - dt * 2); W.attackCd = Math.max(0, W.attackCd - dt);
    if (W.emergeT !== undefined && W.emergeT < 3.4) { W.emergeT += dt; W.vel = [0, 0, 0]; if (Math.random() < dt * 6) AUDIO.play('wardenDig', W.pos); return; }
    if (W.digT !== undefined) { W.digT += dt; if (Math.random() < dt * 6) AUDIO.play('wardenDig', W.pos); if (W.digT > 3) { W.dead = true; W.deathT = 5; W.gone = true; } return; }
    const T = player && !player.dead && !player.creative ? player : null, d = T ? Math.hypot(T.pos[0] - W.pos[0], T.pos[1] - W.pos[1], T.pos[2] - W.pos[2]) : 1e9;
    // it sniffs out anyone close by
    W.sniffT = (W.sniffT || 3) - dt; if (W.sniffT <= 0) { W.sniffT = 5; if (T && d < 8) { W.anger += 35; W.tendril = 1; AUDIO.play('wardenSniff', W.pos); } }
    if (T && d < 20) Game.darkT = Math.max(Game.darkT || 0, 4);
    W.calmT = W.anger > 10 ? 0 : (W.calmT || 0) + dt;
    if (W.calmT > 60) { W.digT = 0; AUDIO.play('wardenDig', W.pos); return; }
    let mx = 0, mz = 0, speed = 1.8;
    const chase = T && W.anger >= 80;
    if (W.boomT !== undefined) { // a sonic boom passes straight through walls
      W.boomT += dt; if (T) W.bodyYaw = Math.atan2(T.pos[0] - W.pos[0], T.pos[2] - W.pos[2]);
      if (W.boomT > 1.7) {
        W.boomT = undefined; W.boomCd = 5;
        if (T && d < 20) {
          T.invuln = 0; T.hurt(10, 'was obliterated by a sonically-charged shriek', null); T.vel[0] += (T.pos[0] - W.pos[0]) / d * 12; T.vel[1] = 6; T.vel[2] += (T.pos[2] - W.pos[2]) / d * 12;
          const a = [W.pos[0], W.pos[1] + 2, W.pos[2]], b = [T.pos[0], T.pos[1] + 1, T.pos[2]];
          for (let k = 0; k < 14; k++) { const f = k / 13; Game.sparks.push({ pos: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f], vel: [0, 0, 0], t: 0, life: 0.6, col: [0.3, 0.9, 1], g: 0, s: 0.8 }); }
        }
      }
      W.vel[0] *= 0.8; W.vel[2] *= 0.8;
    } else if (chase) {
      W.boomCd = (W.boomCd ?? 2) - dt;
      const dx = T.pos[0] - W.pos[0], dz = T.pos[2] - W.pos[2], hd = Math.hypot(dx, dz) || 1; mx = dx / hd; mz = dz / hd; speed = 4.2;
      if (hd < 2.3 && Math.abs(T.pos[1] - W.pos[1]) < 2.5 && W.attackCd <= 0) { W.attackCd = 1.8; W.swingT = 0.4; AUDIO.play('wardenHit', W.pos); T.invuln = 0; T.hurt(30, 'was slain by the Warden', [mx * 8, 0, mz * 8]); }
      W.stuckT = hd > 3 ? (W.stuckT || 0) + dt : 0;
      if (W.boomCd <= 0 && d < 20 && d > 4 && (W.stuckT > 2.5 || Math.abs(T.pos[1] - W.pos[1]) > 3)) { W.boomT = 0; AUDIO.play('wardenBoom', W.pos); }
      W.heartT = (W.heartT || 0) - dt; if (W.heartT <= 0) { W.heartT = 0.55; AUDIO.play('wardenHeart', W.pos); }
    } else if (W.investigate) {
      const dx = W.investigate[0] - W.pos[0], dz = W.investigate[2] - W.pos[2], hd = Math.hypot(dx, dz);
      if (hd < 1.5) W.investigate = null; else { mx = dx / hd; mz = dz / hd; }
      W.heartT = (W.heartT || 0) - dt; if (W.heartT <= 0) { W.heartT = 1.2; AUDIO.play('wardenHeart', W.pos); }
    }
    if (mx || mz) { const ty = Math.atan2(mx, mz); let dd = ty - W.bodyYaw; dd = Math.atan2(Math.sin(dd), Math.cos(dd)); W.bodyYaw += dd * Math.min(1, dt * 5); }
    const k = 1 - Math.exp(-(W.onGround ? 10 : 3) * dt); W.vel[0] += (mx * speed - W.vel[0]) * k; W.vel[2] += (mz * speed - W.vel[2]) * k;
    W.vel[1] -= 28 * dt; if (W.hitWall && W.onGround && (mx || mz)) W.vel[1] = 8.4;
    physicsStep(world, W, dt, false); W.walk += Math.hypot(W.vel[0], W.vel[2]) * dt; W.swingT = Math.max(0, (W.swingT || 0) - dt);
    this.soundT -= dt; if (this.soundT < 0) { this.soundT = 4 + Math.random() * 5; AUDIO.play(W.anger > 40 ? 'wardenAngry' : 'warden', W.pos); }
  },
  onDamage(n, from) {
    const W = this; if (W.dead || W.hurtT > 0.35 || (W.emergeT !== undefined && W.emergeT < 3.4)) return false;
    W.hp -= n; W.hurtT = 0.5; W.anger = Math.max(W.anger || 0, 100); AUDIO.play('wardenHurt', W.pos);
    if (W.hp <= 0) { W.dead = true; W.deathT = 0; }
    return true;
  },
  hear(pos, amount) { this.anger = Math.min(150, (this.anger || 0) + amount); this.investigate = pos.slice(); this.tendril = 1; if (Math.random() < 0.5) AUDIO.play('wardenListen', this.pos); },
  render(cam) {
    const W = this, P = W.pos, yaw = W.bodyYaw, out = [], t = W.t || 0;
    const rise = W.emergeT !== undefined && W.emergeT < 3.4 ? (1 - W.emergeT / 3.4) * 2.9 : W.digT !== undefined ? Math.min(1, W.digT / 3) * 2.9 : 0;
    const sink = rise + (W.dead && !W.gone ? Math.min(1, W.deathT) * 0.6 : 0);
    const sw = Math.sin(W.walk * 2.5) * 0.5 * Math.min(1, Math.hypot(W.vel[0], W.vel[2]) / 2);
    const beat = Math.pow(Math.max(0, Math.sin(t * (W.anger > 80 ? 11 : 5))), 6);
    const part = (off, size, rx, pivot, color, extra) => { const q = rotY(off, yaw); out.push(Object.assign({ m: M4.model(P[0] + q[0] - cam[0], P[1] + q[1] - cam[1] - sink, P[2] + q[2] - cam[2], yaw, rx, size[0], size[1], size[2], pivot[0], pivot[1], pivot[2]), color }, extra || {})); };
    const body = [0.06, 0.17, 0.2], dark = [0.04, 0.1, 0.12], glow = [0.25, 0.85, 0.9];
    part([0, 1.1, 0], [1.15, 1.3, 0.6], 0.05, [0, -0.5, 0], body, { tex: [18, 21, 11] });
    part([0, 1.55, 0.27], [0.6, 0.6, 0.12], 0.05, [0, -0.5, 0], glow, { emis: 0.25 + beat * 0.75 }); // the souls in its chest
    part([0, 2.4, 0.05], [1.0, 0.8, 0.8], 0, [0, -0.5, 0], body, { tex: [16, 16, 16] });
    part([0, 2.55, 0.45], [0.62, 0.32, 0.06], 0, [0, -0.5, 0], dark);
    for (const sx of [-1, 1]) part([sx * 0.62, 2.95, 0.05], [0.55, 0.5, 0.08], (W.tendril || 0) * Math.sin(t * 30) * 0.5 * sx, [-sx * 0.5, -0.5, 0], glow, { emis: 0.3 + (W.tendril || 0) * 0.7 });
    const arm = W.swingT > 0 ? -1.4 * Math.sin(W.swingT / 0.4 * Math.PI) : sw * 0.6;
    part([-0.74, 2.35, 0], [0.38, 1.6, 0.4], arm, [0, 0.5, 0], body, { tex: [6, 24, 6] });
    part([0.74, 2.35, 0], [0.38, 1.6, 0.4], W.swingT > 0 ? arm : -sw * 0.6, [0, 0.5, 0], body, { tex: [6, 24, 6] });
    part([-0.3, 1.1, 0], [0.42, 1.1, 0.42], sw, [0, 0.5, 0], dark);
    part([0.3, 1.1, 0], [0.42, 1.1, 0.42], -sw, [0, 0.5, 0], dark);
    return out;
  },
};

// ---------- the Deep Dark: big quiet caves at the bottom of the world, covered in sculk ----------
const DD_TOP = 16, CITY_Y = 4, AC_SPACING = 24, AC_SEP = 8, AC_REGION = AC_SPACING * 16;
World.prototype.deepDark = function (x, z) { const N = this._ddN || (this._ddN = new Noise((this.seed ^ 0xdd0dd) | 0)); return N.fbm2(x / 320, z / 320, 2) > 0.2; };
LOOT.ancient_city = { rolls: [5, 10], items: [[I.ENCHANTED_GOLDEN_APPLE, 1, 1, 1], [I.ECHO_SHARD, 1, 3, 4], [I.DIAMOND_HOE, 1, 1, 3], [I.XP_BOTTLE, 1, 3, 3], [I.LAPIS, 1, 10, 4], [I.BOOK, 3, 10, 5], [I.GOLDEN_APPLE, 1, 2, 4], [I.DIAMOND, 1, 2, 3], [B.SCULK, 4, 10, 4], [B.SCULK_SENSOR, 1, 3, 3], [B.SOUL_LANTERN, 1, 4, 4], [I.IRON_SWORD, 1, 1, 3], [I.BREAD, 2, 5, 5]] };
World.prototype.ancientCityLayout = function (rx, rz) {
  const key = 'ac' + rx + ',' + rz; if (this.structCache.has(key)) return this.structCache.get(key);
  const R = regionRng(this.seed, rx, rz, 4040);
  const cx = rx * AC_REGION + Math.floor(R() * (AC_SPACING - AC_SEP) * 16) + 8, cz = rz * AC_REGION + Math.floor(R() * (AC_SPACING - AC_SEP) * 16) + 8;
  let A = null;
  if (this.deepDark(cx, cz)) { // every grid cell tries, but only inside the Deep Dark
    const houses = [], n = 10 + Math.floor(R() * 5);
    for (let k = 0; k < n; k++) {
      const a = R() * Math.PI * 2, d = 14 + R() * 24, hx = Math.round(cx + Math.cos(a) * d * 1.25), hz = Math.round(cz + Math.sin(a) * d * 0.85);
      if (Math.abs(hz - cz + 14) < 6 && Math.abs(hx - cx) < 14) continue; // keep the great frame clear
      if (houses.some((h) => Math.abs(h.x - hx) < 9 && Math.abs(h.z - hz) < 9)) continue;
      houses.push({ x: hx, z: hz, w: 2 + Math.floor(R() * 2), d: 2 + Math.floor(R() * 2), h: 3 + Math.floor(R() * 3), chest: R() < 0.55, ruin: R() });
    }
    const pillars = []; for (let k = 0; k < 10; k++) pillars.push([Math.round(cx + (R() - 0.5) * 80), Math.round(cz + (R() - 0.5) * 60)]);
    A = { id: key, cx, cz, houses, pillars, box: [cx - 50, cz - 38, cx + 50, cz + 38] };
  }
  this.structCache.set(key, A); return A;
};
World.prototype.ancientCitiesNear = function (x, z) {
  const out = [], rx = Math.floor(x / AC_REGION), rz = Math.floor(z / AC_REGION);
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const A = this.ancientCityLayout(rx + dx, rz + dz); if (A) out.push(A); }
  return out;
};
World.prototype.genDeepDark = function (ch) {
  const bx = ch.cx * CS, bz = ch.cz * CS, bl = ch.blocks, seed = this.seed;
  const inC = (x, z) => x >= bx && z >= bz && x < bx + CS && z < bz + CS;
  const get = (x, y, z) => (y < 0 || y >= WH || !inC(x, z)) ? -1 : bl[idx3(x - bx, y, z - bz)];
  const set = (x, y, z, id) => { if (y > 0 && y < WH && inC(x, z)) { bl[idx3(x - bx, y, z - bz)] = id; if (id === B.SCULK_SENSOR || id === B.SCULK_SHRIEKER || id === B.SCULK_CATALYST) (ch.sculk || (ch.sculk = [])).push([x, y, z]); } };
  let any = false; for (const [ox, oz] of [[0, 0], [15, 0], [0, 15], [15, 15], [8, 8]]) if (this.deepDark(bx + ox, bz + oz)) any = true;
  const cities = this.ancientCitiesNear(bx + 8, bz + 8).filter((A) => !(A.box[2] < bx || A.box[0] >= bx + CS || A.box[3] < bz || A.box[1] >= bz + CS));
  if (!any && !cities.length) return;
  const N = this._ddN2 || (this._ddN2 = new Noise((seed ^ 0x5c01c) | 0));
  if (any) {
    for (let z = bz; z < bz + CS; z++) for (let x = bx; x < bx + CS; x++) {
      if (!this.deepDark(x, z)) continue;
      // wider, quieter caves
      for (let y = 4; y <= 12; y++) { if (N.n3(x / 22, y / 7, z / 22) > 0.28 && get(x, y, z) !== B.BEDROCK) set(x, y, z, B.AIR); else if (get(x, y, z) === B.LAVA) set(x, y, z, B.AIR); }
      for (let y = 3; y < DD_TOP; y++) {
        const id = get(x, y, z); if (!id || id === B.BEDROCK || id === B.WATER || BLOCKS[id].opaque === false) continue;
        const airUp = get(x, y + 1, z) === B.AIR, airDown = get(x, y - 1, z) === B.AIR, airSide = get(x + 1, y, z) === B.AIR || get(x - 1, y, z) === B.AIR || get(x, y, z + 1) === B.AIR || get(x, y, z - 1) === B.AIR;
        if (!(airUp || airDown || airSide)) continue;
        if (N.n3(x / 9, y / 9, z / 9) > -0.15) set(x, y, z, B.SCULK);
        if (airUp && get(x, y, z) === B.SCULK) {
          const h = hash3i(x, y, z, seed + 901);
          if (h < 0.012) set(x, y + 1, z, B.SCULK_SENSOR); else if (h < 0.016) set(x, y + 1, z, B.SCULK_SHRIEKER); else if (h < 0.0175) set(x, y, z, B.SCULK_CATALYST);
        }
      }
    }
  }
  // ancient cities: a carved cavern with a great deepslate frame, ruined houses, lanterns, sculk and loot
  const chest = (x, y, z) => { if (!inC(x, z)) return; set(x, y, z, B.CHEST); this.lootTags.set(x + ',' + y + ',' + z, 'ancient_city'); };
  for (const A of cities) {
    for (let z = bz; z < bz + CS; z++) for (let x = bx; x < bx + CS; x++) {
      const ex = (x - A.cx) / 50, ez = (z - A.cz) / 38, e = ex * ex + ez * ez; if (e > 1) continue;
      const top = CITY_Y + Math.round(6 + 9 * Math.sqrt(1 - e));
      for (let y = CITY_Y; y <= top; y++) set(x, y, z, B.AIR);
      const path = Math.abs(x - A.cx) <= 1 || Math.abs(z - A.cz) <= 1;
      set(x, CITY_Y - 1, z, path ? B.GRAY_WOOL : hash3i(x, 3, z, seed + 902) < 0.5 ? B.DEEPSLATE_TILES : B.DEEPSLATE_BRICKS);
      if (!path && N.n3(x / 7, 3, z / 7) > 0.15) set(x, CITY_Y - 1, z, B.SCULK);
      if (get(x, top + 1, z) === B.AIR) set(x, top + 1, z, B.DEEPSLATE);
      if (!path && hash3i(x, 4, z, seed + 903) < 0.004) set(x, CITY_Y, z, hash3i(x, 5, z, seed) < 0.6 ? B.SCULK_SENSOR : B.SCULK_SHRIEKER);
    }
    // the great frame
    const fz = A.cz - 14;
    for (let x = A.cx - 11; x <= A.cx + 11; x++) for (let y = CITY_Y; y <= CITY_Y + 12; y++) {
      const ax = Math.abs(x - A.cx), inner = ax <= 6 && y >= CITY_Y + 1 && y <= CITY_Y + 9, rim = ax <= 7 && y <= CITY_Y + 10 && !inner;
      if (inner) { set(x, y, fz, B.AIR); continue; }
      const edge = (ax === 7 && y <= CITY_Y + 10) || (y === CITY_Y + 10 && ax <= 7) || (y === CITY_Y && ax <= 6);
      set(x, y, fz, edge ? B.REINFORCED_DEEPSLATE : ax > 9 && y > CITY_Y + 9 ? B.AIR : B.DEEPSLATE_BRICKS);
      if (rim || ax <= 11) set(x, y, fz + 1, y === CITY_Y ? B.DEEPSLATE_TILES : B.AIR);
    }
    for (let x = A.cx - 12; x <= A.cx + 12; x++) for (let z = fz - 2; z <= fz + 4; z++) set(x, CITY_Y - 1, z, B.POLISHED_DEEPSLATE);
    for (const sx of [-9, 9]) { set(A.cx + sx, CITY_Y + 1, fz + 3, B.SOUL_LANTERN); }
    // houses
    for (const H of A.houses) {
      for (let x = H.x - H.w - 1; x <= H.x + H.w + 1; x++) for (let z = H.z - H.d - 1; z <= H.z + H.d + 1; z++) for (let y = CITY_Y; y <= CITY_Y + H.h; y++) {
        const wall = Math.abs(x - H.x) === H.w + 1 || Math.abs(z - H.z) === H.d + 1, roof = y === CITY_Y + H.h;
        if (!wall && !roof) { set(x, y, z, B.AIR); continue; }
        const r = hash3i(x, y, z, seed + 904);
        if (r < H.ruin * 0.45 && y > CITY_Y) continue; // crumbled
        const door = (x === H.x && Math.abs(z - H.z) === H.d + 1 && y <= CITY_Y + 1);
        if (door) { set(x, y, z, B.AIR); continue; }
        set(x, y, z, roof ? (r < 0.5 ? B.DEEPSLATE_TILES : B.POLISHED_DEEPSLATE) : (Math.abs(x - H.x) === H.w + 1 && Math.abs(z - H.z) === H.d + 1) ? B.BASALT : r < 0.15 ? B.SCULK : B.DEEPSLATE_BRICKS);
      }
      set(H.x, CITY_Y + H.h - 1, H.z, B.SOUL_LANTERN);
      if (H.chest) chest(H.x + 1, CITY_Y, H.z + 1);
      if (H.ruin > 0.6) set(H.x - 1, CITY_Y, H.z - 1, B.SCULK_SHRIEKER);
    }
    for (const [px, pz] of A.pillars) { const ex = (px - A.cx) / 50, ez = (pz - A.cz) / 38; if (ex * ex + ez * ez > 0.8) continue; for (let y = CITY_Y; y <= CITY_Y + 9; y++) set(px, y, pz, y % 4 === 3 ? B.POLISHED_DEEPSLATE : B.BASALT); set(px, CITY_Y + 10, pz, B.SOUL_LANTERN); }
  }
};
{ const gs = World.prototype.genStructures; World.prototype.genStructures = function (ch, cols) { gs.call(this, ch, cols); this.genDeepDark(ch); }; }

// ancient-city tools come enchanted
{ const rl = rollLoot; rollLoot = function (table, seedKey) { const s = rl(table, seedKey); if (table === 'ancient_city') { const r = seededRng(seedKey ^ 0xacc); for (const q of s) if (q && ITEMS[q.id] && itemKind(ITEMS[q.id])) q.ench = rollEnchants(ITEMS[q.id], 30, r); } return s; }; }

Object.assign(Game, {
  // ---------- experience ----------
  giveXp(n, pos) {
    this.orbs = this.orbs || [];
    let left = Math.round(n); if (!left) return;
    const sizes = [2477, 1237, 617, 307, 149, 73, 37, 17, 7, 3, 1];
    while (left > 0 && this.orbs.length < 300) { const v = sizes.find((s) => s <= left) || 1; left -= v; this.orbs.push({ pos: [pos[0] + (Math.random() - 0.5) * 0.6, pos[1] + 0.3, pos[2] + (Math.random() - 0.5) * 0.6], vel: [(Math.random() - 0.5) * 3, 3 + Math.random() * 2, (Math.random() - 0.5) * 3], val: v, age: 0 }); }
    if (left > 0) this.addXp(this.player, left);
  },
  addXp(p, n) {
    const before = xpLevel(p.xp || 0).level; p.xp = (p.xp || 0) + n; const after = xpLevel(p.xp).level;
    AUDIO.play('xp'); if (after > before && after % 5 === 0) AUDIO.play('levelUp');
  },
  updateOrbs(dt) {
    const w = this.world, p = this.player; this.orbs = this.orbs || [];
    const people = [p, ...[...this.remotes.values()].filter((r) => r.pos && !r.dead)];
    for (const o of this.orbs) {
      o.age += dt; if (o.age > 300) { o.gone = true; continue; }
      let best = null, bd = 8; for (const q of people) { if (q.dead) continue; const d = Math.hypot(q.pos[0] - o.pos[0], q.pos[1] + 0.8 - o.pos[1], q.pos[2] - o.pos[2]); if (d < bd) { bd = d; best = q; } }
      if (best && o.age > 0.4) {
        if (bd < 1.1) { o.gone = true; if (best === p) this.addXp(p, o.val); else if (this.net && this.net.role === 'host' && best.id !== undefined) this.netSendTo && this.netSendTo(best.id, { t: 'xp', n: o.val }); continue; }
        const v = [best.pos[0] - o.pos[0], best.pos[1] + 0.8 - o.pos[1], best.pos[2] - o.pos[2]], f = (1 - bd / 8) * 30 * dt;
        for (let i = 0; i < 3; i++) o.vel[i] += v[i] / bd * f;
      }
      o.vel[1] -= 10 * dt; for (let i = 0; i < 3; i++) o.vel[i] *= Math.exp(-1.5 * dt);
      const np = [o.pos[0] + o.vel[0] * dt, o.pos[1] + o.vel[1] * dt, o.pos[2] + o.vel[2] * dt];
      if (w.isSolid(Math.floor(np[0]), Math.floor(np[1] - 0.1), Math.floor(np[2]))) { o.vel[1] = Math.abs(o.vel[1]) * 0.3; np[1] = o.pos[1]; o.vel[0] *= 0.8; o.vel[2] *= 0.8; }
      o.pos = np;
    }
    this.orbs = this.orbs.filter((o) => !o.gone);
    // the XP bar
    const L = xpLevel(p.xp || 0), fill = UI.$('xpFill'), lv = UI.$('xpLvl');
    if (fill) { fill.style.width = (L.frac * 100).toFixed(1) + '%'; lv.textContent = L.level ? L.level : ''; UI.$('xpRow').hidden = p.creative; }
  },
  orbEnts(cam) {
    const parts = [];
    for (const o of this.orbs || []) { const s = 0.1 + Math.min(0.2, Math.log2(o.val + 1) * 0.03), b = Math.sin(o.age * 6) * 0.05; parts.push({ m: M4.model(o.pos[0] - cam[0], o.pos[1] + b - cam[1], o.pos[2] - cam[2], o.age * 2, 0, s, s, s), color: [0.55 + Math.sin(o.age * 5) * 0.2, 0.95, 0.25], emis: 1 }); }
    return parts.length ? [{ parts, light: [1, 1], hurt: 0 }] : [];
  },

  // ---------- enchanting ----------
  countShelves(x, y, z) {
    const w = this.world; let n = 0;
    for (let dy = 0; dy <= 1; dy++) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== 2) continue;
      if (w.getBlock(x + dx, y + dy, z + dz) !== B.BOOKSHELF) continue;
      const gx = x + Math.sign(dx) * (Math.abs(dx) === 2 ? 1 : 0), gz = z + Math.sign(dz) * (Math.abs(dz) === 2 ? 1 : 0); // the gap between must be air
      if (w.getBlock(gx, y + dy, gz) === B.AIR) n++;
    }
    return Math.min(15, n);
  },
  openEnchant(t) {
    this.enchAt = [t.x, t.y, t.z]; this.state = 'inventory'; this.mouse.left = this.mouse.right = false;
    if (document.pointerLockElement) { this.ignoreUnlock = true; document.exitPointerLock(); }
    this.renderEnchant(); UI.show('enchant');
  },
  enchOffers() {
    const p = this.player, s = p.held, it = s ? ITEMS[s.id] : null;
    if (!it || !itemKind(it) || (s.ench && Object.keys(s.ench).length)) return null;
    const b = this.countShelves(...this.enchAt);
    p.enchSeed = p.enchSeed || (Math.random() * 1e9) | 0;
    const r = seededRng(p.enchSeed ^ s.id * 7919), base = 1 + Math.floor(r() * 8) + Math.floor(b / 2) + Math.floor(r() * (b + 1));
    const lv = [Math.max(Math.floor(base / 3), 1), Math.floor(base * 2 / 3) + 1, Math.max(base, b * 2)];
    return { b, offers: lv.map((L, i) => ({ L, lapis: i + 1, ench: rollEnchants(it, L, seededRng(p.enchSeed ^ (s.id * 31 + i * 977 + L))) })) };
  },
  renderEnchant() {
    const p = this.player, s = p.held, O = this.enchOffers(), lvl = xpLevel(p.xp || 0).level, lap = p.inv.count(I.LAPIS);
    UI.$('enchItem').innerHTML = s ? UI.slotHTML(s) : '';
    UI.$('enchInfo').textContent = !s ? 'Hold a tool, sword or bow in your hand to enchant it.' : !O ? (s.ench ? 'This is already enchanted.' : 'That cannot be enchanted.') : `${ITEMS[s.id].name} · ${O.b} bookshelves · level ${lvl} · ${lap} lapis`;
    UI.$('enchList').innerHTML = O ? O.offers.map((o, i) => {
      const first = Object.entries(o.ench || {})[0], ok = p.creative || (lvl >= o.L && lap >= o.lapis);
      return `<button class="offer${ok ? '' : ' off'}" data-e="${i}"><b>${o.L}</b> ${first ? ENCH[first[0]].name + (ENCH[first[0]].max > 1 ? ' ' + ROMAN[first[1]] : '') + ' . . . ?' : '?'}<span class="arrow">${o.lapis} lapis · ${i + 1} level${i ? 's' : ''}</span></button>`;
    }).join('') : '';
  },
  doEnchant(i) {
    const p = this.player, s = p.held, O = this.enchOffers(); if (!O) return; const o = O.offers[i], lvl = xpLevel(p.xp || 0).level;
    if (!p.creative && (lvl < o.L || p.inv.count(I.LAPIS) < o.lapis)) { UI.toast(lvl < o.L ? `You need level ${o.L}.` : `You need ${o.lapis} lapis lazuli.`); return; }
    if (!p.creative) { p.inv.remove(I.LAPIS, o.lapis); p.xp = Math.max(0, p.xp - (xpTotalAt(lvl) - xpTotalAt(lvl - (i + 1))) ); }
    s.ench = o.ench; p.enchSeed = (Math.random() * 1e9) | 0;
    AUDIO.play('enchant'); UI.toast(`${ITEMS[s.id].name}: ${enchName(s.ench)}`, 3000); UI.renderHotbar(); this.renderEnchant();
  },
  closeEnchant() { this.enchAt = null; this.state = 'play'; UI.show(null); UI.renderHotbar(); this.lockPointer(); },
  ench(k) { const s = this.player.held; return (s && s.ench && s.ench[k]) || 0; },

  // ---------- the Wither ----------
  checkWither(x, y, z) {
    const w = this.world, soul = (id) => id === B.SOUL_SAND || id === B.SOUL_SOIL;
    for (const [ax, az] of [[1, 0], [0, 1]]) for (let o = -1; o <= 1; o++) {
      const cx = x - ax * o, cz = z - az * o;
      const ok = [-1, 0, 1].every((k) => w.getBlock(cx + ax * k, y, cz + az * k) === B.WITHER_SKULL && soul(w.getBlock(cx + ax * k, y - 1, cz + az * k))) && soul(w.getBlock(cx, y - 2, cz));
      if (!ok) continue;
      const L = [[cx, y - 2, cz, B.AIR]]; for (const k of [-1, 0, 1]) L.push([cx + ax * k, y, cz + az * k, B.AIR], [cx + ax * k, y - 1, cz + az * k, B.AIR]);
      this.setBlocksNet(L);
      const W = new Mob('wither', [cx + 0.5, y - 2, cz + 0.5]); W.spawnT = 0; W.hp = 1; W.persist = true; W.shootCd = 2; this.mobs.push(W);
      AUDIO.play('witherSpawn', [cx, y, cz]); UI.toast('The Wither awakens...', 3500); return true;
    }
    return false;
  },

  // ---------- the Deep Dark: vibrations, shriekers and the Warden ----------
  vibrate(pos, amount) {
    if (this.dim !== 'overworld' || pos[1] > DD_TOP + 6) return;
    const w = this.world, now = performance.now() / 1000; this.sensorCool = this.sensorCool || new Map();
    for (const m of this.mobs) if (m.type === 'warden' && !m.dead && Math.hypot(m.pos[0] - pos[0], m.pos[1] - pos[1], m.pos[2] - pos[2]) < 16) m.T.hear.call(m, pos, amount || 10);
    const cx = Math.floor(pos[0] / CS), cz = Math.floor(pos[2] / CS);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const ch = w.getChunk(cx + dx, cz + dz); if (!ch || !ch.sculk) continue;
      for (const s of ch.sculk) {
        if (w.getBlock(s[0], s[1], s[2]) !== B.SCULK_SENSOR || Math.hypot(s[0] + 0.5 - pos[0], s[1] + 0.5 - pos[1], s[2] + 0.5 - pos[2]) > 8) continue;
        const k = s.join(','); if ((this.sensorCool.get(k) || 0) > now) continue;
        this.sensorCool.set(k, now + 2); AUDIO.play('sculkClick', s);
        for (let q = 0; q < 8; q++) this.sparks.push({ pos: [s[0] + 0.5, s[1] + 0.6, s[2] + 0.5], vel: [(Math.random() - 0.5) * 2, 1 + Math.random() * 2, (Math.random() - 0.5) * 2], t: 0, life: 0.7, col: [0.2, 0.9, 1], g: 1 });
        const sh = this.shriekerNear(s, 8); if (sh) this.shriek(sh);
      }
    }
  },
  shriekerNear(p0, r) {
    const w = this.world, cx = Math.floor(p0[0] / CS), cz = Math.floor(p0[2] / CS);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const ch = w.getChunk(cx + dx, cz + dz); if (!ch || !ch.sculk) continue; for (const s of ch.sculk) if (w.getBlock(s[0], s[1], s[2]) === B.SCULK_SHRIEKER && Math.hypot(s[0] - p0[0], s[1] - p0[1], s[2] - p0[2]) <= r) return s; }
    return null;
  },
  shriek(s) {
    const now = performance.now() / 1000; if ((this.shriekCool || 0) > now) return; this.shriekCool = now + 10;
    AUDIO.play('shriek', s); this.darkT = 12; this.warn = (this.warn || 0) + 1; this.warnT = 600;
    for (let q = 0; q < 16; q++) this.sparks.push({ pos: [s[0] + 0.5, s[1] + 0.8, s[2] + 0.5], vel: [0, 2 + q * 0.3, 0], t: 0, life: 1.6, col: [0.3, 0.95, 1], g: 0, s: 0.5 });
    const msg = ['', 'A sculk shrieker screams...', 'The shrieker screams again. Something stirs below.', 'The Warden approaches...'][Math.min(3, this.warn)];
    if (this.warn < 4) { if (msg) UI.toast(msg, 3000); return; }
    this.warn = 0; if (this.mobs.some((m) => m.type === 'warden' && !m.dead)) return;
    const w = this.world, p = this.player;
    for (let k = 0; k < 30; k++) {
      const x = Math.floor(s[0] + (Math.random() - 0.5) * 20), z = Math.floor(s[2] + (Math.random() - 0.5) * 20);
      const y = findFloor(w, x, s[1] + 3, z, 6, 6); if (y === null || Math.hypot(x - p.pos[0], z - p.pos[2]) < 4) continue;
      const W = new Mob('warden', [x + 0.5, y, z + 0.5]); W.emergeT = 0; W.persist = true; W.anger = 40; W.investigate = p.pos.slice(); this.mobs.push(W);
      AUDIO.play('wardenEmerge', W.pos); UI.toast('The Warden emerges.', 3500); return;
    }
  },
  updateDeep(dt) {
    const p = this.player, w = this.world;
    this.darkT = Math.max(0, (this.darkT || 0) - dt);
    this.warnT = (this.warnT || 0) - dt; if (this.warnT <= 0 && this.warn) { this.warn--; this.warnT = 600; }
    const fx = UI.$('darkFx'); if (fx) fx.style.opacity = this.darkT > 0 ? (Math.min(1, this.darkT) * (0.55 + 0.4 * Math.abs(Math.sin(performance.now() / 1000 * Math.PI / 2.5)))).toFixed(2) : '0';
    if (this.dim !== 'overworld' || p.dead || p.creative) return;
    // footsteps make vibrations unless you sneak
    const moved = Math.hypot(p.pos[0] - (this.lastStep ? this.lastStep[0] : p.pos[0]), p.pos[2] - (this.lastStep ? this.lastStep[2] : p.pos[2]));
    if (!this.lastStep || moved > 1.4) { if (this.lastStep && p.onGround && !p.sneaking && p.pos[1] < DD_TOP + 6) this.vibrate(p.pos, 10); this.lastStep = p.pos.slice(); }
    if (p.onGround && !this.wasGround && !p.sneaking) this.vibrate(p.pos, 10);
    this.wasGround = p.onGround;
    if (w.getBlock(Math.floor(p.pos[0]), Math.floor(p.pos[1] - 0.05), Math.floor(p.pos[2])) === B.SCULK_SHRIEKER && !p.sneaking) this.shriek([Math.floor(p.pos[0]), Math.floor(p.pos[1] - 1), Math.floor(p.pos[2])]);
  },
});

// block changes are vibrations too, and keep each chunk's list of sculk blocks up to date
{
  const sb = Game.setBlockNet, sbs = Game.setBlocksNet;
  const track = (g, x, y, z, id) => { if (id === B.SCULK_SENSOR || id === B.SCULK_SHRIEKER) { const ch = g.world.getChunk(Math.floor(x / CS), Math.floor(z / CS)); if (ch) (ch.sculk || (ch.sculk = [])).push([x, y, z]); } };
  Game.setBlockNet = function (x, y, z, id) { sb.call(this, x, y, z, id); track(this, x, y, z, id); if (this.state === 'play' && this.dim === 'overworld') this.vibrate([x + 0.5, y + 0.5, z + 0.5], 10); };
  Game.setBlocksNet = function (list) { sbs.call(this, list); for (const [x, y, z, id] of list) track(this, x, y, z, id); if (this.state === 'play' && list.length && this.dim === 'overworld') { const c = list[Math.floor(list.length / 2)]; this.vibrate([c[0] + 0.5, c[1] + 0.5, c[2] + 0.5], 20); } };
}
