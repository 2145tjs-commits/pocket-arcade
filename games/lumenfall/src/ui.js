'use strict';
// ---------- item icons (generated from the texture layers) ----------
const ICON = {};
const CUTOUT_TILES = new Set(['leaves', 'birch_leaves', 'glass', 'torch', 'tall_grass', 'flower']);
const TINT = { grass_top: [0.45, 0.78, 0.3], leaves: [0.42, 0.7, 0.3], birch_leaves: [0.55, 0.75, 0.35], tall_grass: [0.45, 0.78, 0.3] };
function tileCanvas(name) {
  const c = document.createElement('canvas'); c.width = c.height = 16; const x = c.getContext('2d');
  const src = TEX.layers[TILE[name]], img = x.createImageData(16, 16), t = TINT[name];
  const keepA = CUTOUT_TILES.has(name) || TILE[name] >= TILE.wood_pick;
  for (let i = 0; i < 256; i++) {
    img.data[i * 4] = src[i * 4] * (t ? t[0] : 1); img.data[i * 4 + 1] = src[i * 4 + 1] * (t ? t[1] : 1); img.data[i * 4 + 2] = src[i * 4 + 2] * (t ? t[2] : 1);
    img.data[i * 4 + 3] = keepA ? src[i * 4 + 3] : 255;
  }
  x.putImageData(img, 0, 0); return c;
}
function buildIcons() {
  const tc = {}; const T = n => tc[n] || (tc[n] = tileCanvas(n));
  for (const id in ITEMS) {
    const it = ITEMS[id], c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'); x.imageSmoothingEnabled = false;
    const b = it.block !== undefined ? BLOCKS[it.block] : null;
    if (b && (b.kind === 'cube' || b.kind === 'cutout')) {
      const [top, side] = b.tiles;
      x.setTransform(14 / 16, 7 / 16, -14 / 16, 7 / 16, 16, 2); x.drawImage(T(top), 0, 0);
      x.setTransform(14 / 16, 7 / 16, 0, 14 / 16, 2, 9); x.drawImage(T(side), 0, 0); x.fillStyle = 'rgba(0,0,0,0.22)'; x.globalCompositeOperation = 'source-atop'; x.fillRect(0, 0, 16, 16);
      x.globalCompositeOperation = 'source-over';
      x.setTransform(14 / 16, -7 / 16, 0, 14 / 16, 16, 16); x.drawImage(T(side), 0, 0); x.globalCompositeOperation = 'source-atop'; x.fillStyle = 'rgba(0,0,0,0.42)'; x.fillRect(0, 0, 16, 16);
    } else {
      x.drawImage(T(b ? b.tiles[1] : it.icon), 0, 0, 32, 32);
    }
    ICON[id] = c.toDataURL();
  }
}
function pixelIcon(rows, palette) {
  const c = document.createElement('canvas'); c.width = 9; c.height = 9; const x = c.getContext('2d');
  rows.forEach((r, y) => [...r].forEach((ch, xx) => { if (palette[ch]) { x.fillStyle = palette[ch]; x.fillRect(xx, y, 1, 1); } }));
  return c.toDataURL();
}
const HEART = ['.##...##.', '#hh#.#rr#', '#hrr#rrr#', '#rrrrrrr#', '.#rrrrr#.', '..#rrr#..', '...#r#...', '....#....', '.........'];
const HEART_HALF = ['.##...##.', '#hh#.#ee#', '#hrr#eee#', '#rrrreee#', '.#rrree#.', '..#rre#..', '...#e#...', '....#....', '.........'];
const FOOD = ['......##.', '.....#ww#', '....#ww#.', '..##bb#..', '.#bbbbb#.', '#bbbbbb#.', '#bbbbb#..', '.#bbb#...', '..###....'];
const FOOD_HALF = ['......##.', '.....#ww#', '....#ww#.', '..##bb#..', '.#eeebb#.', '#eeeebb#.', '#eeebb#..', '.#eeb#...', '..###....'];
const BUBBLE = ['..####...', '.#wwbb#..', '#wbbbbb#.', '#bbbbbb#.', '#bbbbbb#.', '#bbbbbb#.', '.#bbbb#..', '..####...', '.........'];
const HUDI = {};
function buildHudIcons() {
  const k = '#1a0f0f';
  HUDI.heart = pixelIcon(HEART, { '#': k, h: '#ffb3b3', r: '#e0302f' });
  HUDI.heartHalf = pixelIcon(HEART_HALF, { '#': k, h: '#ffb3b3', r: '#e0302f', e: '#3b2323' });
  HUDI.heartEmpty = pixelIcon(HEART, { '#': k, h: '#3b2323', r: '#3b2323' });
  HUDI.food = pixelIcon(FOOD, { '#': k, w: '#f2ece0', b: '#a8622e' });
  HUDI.foodHalf = pixelIcon(FOOD_HALF, { '#': k, w: '#f2ece0', b: '#a8622e', e: '#3a2a1e' });
  HUDI.foodEmpty = pixelIcon(FOOD, { '#': k, w: '#3a2a1e', b: '#3a2a1e' });
  HUDI.bubble = pixelIcon(BUBBLE, { '#': '#20506a', w: '#ffffff', b: '#5fb4e8' });
}

// ---------- UI ----------
const UI = {
  $: id => document.getElementById(id),
  init(game) {
    this.g = game; buildIcons(); buildHudIcons();
    const hb = this.$('hotbar'); hb.innerHTML = Array.from({ length: 9 }, (_, i) => `<div class="slot" data-i="${i}"></div>`).join('');
    const grid = this.$('invGrid'); grid.innerHTML = Array.from({ length: 27 }, (_, i) => `<div class="slot" data-i="${i + 9}"></div>`).join('');
    this.$('chestGrid').innerHTML = Array.from({ length: 27 }, (_, i) => `<div class="slot" data-k="${i}"></div>`).join('');
    this.$('enchant').addEventListener('click', (e) => { const b = e.target.closest('[data-e]'); if (b) this.g.doEnchant(+b.dataset.e); else if (e.target.id === 'enchClose') this.g.closeEnchant(); });
    this.$('trade').addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (b) this.g.doTrade(+b.dataset.t); else if (e.target.id === 'tradeClose') this.g.closeTrade(); });
    const ib = this.$('invHotbar'); ib.innerHTML = Array.from({ length: 9 }, (_, i) => `<div class="slot" data-i="${i}"></div>`).join('');
    this.cursor = null;
    const onSlot = (e) => {
      const el = e.target.closest('.slot'); if (!el || !el.closest('#inventory')) return;
      e.preventDefault();
      if (el.dataset.c !== undefined) this.creativeClick(+el.dataset.c, e.shiftKey, e.button === 2);
      else if (el.dataset.k !== undefined) this.chestClick(+el.dataset.k, e.button === 2, e.shiftKey);
      else this.slotClick(+el.dataset.i, e.button === 2, e.shiftKey);
    };
    this.$('inventory').addEventListener('mousedown', onSlot);
    this.$('inventory').addEventListener('contextmenu', e => e.preventDefault());
    document.addEventListener('mousemove', e => { const c = this.$('cursorStack'); c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px'; });
    this.$('recipes').addEventListener('click', e => {
      const r = e.target.closest('[data-r]'); if (!r) return; const rec = RECIPES[+r.dataset.r];
      let n = e.shiftKey ? 64 : 1, made = 0; while (n-- > 0 && this.g.craft(rec)) made++;
      if (made) { AUDIO.play('craft'); this.renderInventory(); } else this.toast(this.whyNot(rec));
    });
    this.$('recipeFilter').addEventListener('change', () => this.renderInventory());
  },
  whyNot(rec) {
    if (rec.station && !this.g.stations.has(rec.station)) return rec.station === 'table' ? 'You need a crafting table nearby.' : 'You need a furnace nearby.';
    return 'Missing ingredients.';
  },
  slotHTML(s) {
    if (!s) return '';
    const it = ITEMS[s.id]; let h = `<img src="${ICON[s.id]}" alt="">`;
    if (s.count > 1) h += `<b>${s.count}</b>`;
    if (s.ench || (it && it.glint)) h += '<em class="glint"></em>';
    if (it && it.dur && s.dur < it.dur) { const f = s.dur / it.dur; h += `<i style="width:${Math.round(f * 80)}%;background:hsl(${f * 110},80%,50%)"></i>`; }
    return h;
  },
  renderHotbar() {
    const p = this.g.player; const els = this.$('hotbar').children;
    for (let i = 0; i < 9; i++) { els[i].innerHTML = this.slotHTML(p.inv.slots[i]); els[i].classList.toggle('sel', i === p.selected); }
  },
  renderInventory() {
    const p = this.g.player, ch = this.g.openChest, cr = p.creative && !ch;
    this.$('craftCol').hidden = cr || !!ch; this.$('creativeCol').hidden = !cr; this.$('chestCol').hidden = !ch;
    if (ch) for (const el of this.$('chestGrid').children) { const st = ch.slots[+el.dataset.k]; el.innerHTML = this.slotHTML(st); el.title = st ? ITEMS[st.id].name : ''; }
    if (cr && !this.$('creativeGrid').children.length) {
      this.$('creativeGrid').innerHTML = Object.keys(ITEMS).map(Number).filter(id => id !== B.AIR && id !== B.WATER && ITEMS[id] && ICON[id])
        .map(id => `<div class="slot" data-c="${id}" title="${ITEMS[id].name}"><img src="${ICON[id]}" alt=""></div>`).join('');
    }
    for (const el of document.querySelectorAll('#inventory .slot[data-i]')) { const s = p.inv.slots[+el.dataset.i]; el.innerHTML = this.slotHTML(s); el.title = s ? ITEMS[s.id].name + (s.ench ? ' (' + enchName(s.ench) + ')' : '') : ''; }
    const cs = this.$('cursorStack'); cs.innerHTML = this.slotHTML(this.cursor); cs.hidden = !this.cursor;
    if (cr || ch) return;
    const st = this.g.stations, filt = this.$('recipeFilter').checked;
    this.$('stationInfo').textContent = st.size ? 'Near: ' + [...st].map(s => s === 'table' ? 'crafting table' : 'furnace').join(', ') : 'No station nearby: hand crafting only';
    this.$('recipes').innerHTML = RECIPES.map((r, i) => {
      const ok = this.g.canCraft(r); if (filt && !ok) return '';
      const ing = r.in.map(([id, n]) => { const have = p.inv.count(id); return `<span class="${have >= n ? '' : 'miss'}"><img src="${ICON[id]}" alt="">${n}</span>`; }).join('');
      const station = r.station ? `<em>${r.station === 'table' ? 'Table' : 'Furnace'}</em>` : '';
      return `<button class="recipe${ok ? '' : ' off'}" data-r="${i}"><img src="${ICON[r.out]}" alt=""><span class="rn">${r.label || ITEMS[r.out].name}${r.n > 1 ? ' ×' + r.n : ''}</span><span class="ing">${ing}</span>${station}</button>`;
    }).join('') || '<p class="empty">Nothing craftable yet. Gather logs, stone and coal.</p>';
  },
  // the same click rules, for a chest's 27 slots; shift-click moves between chest and inventory
  chestClick(i, right, shift) {
    const ch = this.g.openChest; if (!ch) return; const slots = ch.slots, s = slots[i], inv = this.g.player.inv;
    if (shift && s && !this.cursor) { const left = inv.add(s.id, s.count, s.dur); if (left) s.count = left; else slots[i] = null; }
    else if (!right) {
      if (!this.cursor) { this.cursor = s; slots[i] = null; }
      else if (!s) { slots[i] = this.cursor; this.cursor = null; }
      else if (s.id === this.cursor.id && ITEMS[s.id].stack > 1) { const k = Math.min(this.cursor.count, ITEMS[s.id].stack - s.count); s.count += k; this.cursor.count -= k; if (!this.cursor.count) this.cursor = null; }
      else { slots[i] = this.cursor; this.cursor = s; }
    } else {
      if (!this.cursor && s) { const h = Math.ceil(s.count / 2); this.cursor = Object.assign({}, s, { count: h }); s.count -= h; if (!s.count) slots[i] = null; }
      else if (this.cursor && (!s || (s.id === this.cursor.id && s.count < ITEMS[s.id].stack))) { if (!s) slots[i] = Object.assign({}, this.cursor, { count: 1 }); else s.count++; if (!--this.cursor.count) this.cursor = null; }
    }
    this.g.chestChanged(); AUDIO.play('click'); this.renderInventory(); this.renderHotbar();
  },
  slotClick(i, right, shift) {
    const inv = this.g.player.inv, s = inv.slots[i];
    if (i === 36 && this.cursor && this.cursor.id !== I.ELYTRA) { this.toast('Only an elytra goes in the chest slot.'); return; }
    if (shift && s && s.id === I.ELYTRA && i !== 36 && !inv.slots[36] && !this.cursor) { inv.slots[36] = s; inv.slots[i] = null; AUDIO.play('elytraEquip'); this.renderInventory(); this.renderHotbar(); return; }
    if (shift && s && !this.cursor && this.g.openChest) { // into the open chest
      const slots = this.g.openChest.slots, it = ITEMS[s.id];
      for (let j = 0; j < 27 && s.count; j++) { const t = slots[j]; if (t && t.id === s.id && t.count < it.stack) { const k = Math.min(s.count, it.stack - t.count); t.count += k; s.count -= k; } }
      for (let j = 0; j < 27 && s.count; j++) if (!slots[j]) { slots[j] = Object.assign({}, s); s.count = 0; }
      if (!s.count) inv.slots[i] = null; this.g.chestChanged(); AUDIO.play('click'); this.renderInventory(); this.renderHotbar(); return;
    }
    if (shift && s && !this.cursor) {
      const range = i < 9 ? [9, 36] : [0, 9];
      const it = ITEMS[s.id];
      for (let j = range[0]; j < range[1] && s.count; j++) { const t = inv.slots[j]; if (t && t.id === s.id && t.count < it.stack) { const k = Math.min(s.count, it.stack - t.count); t.count += k; s.count -= k; } }
      for (let j = range[0]; j < range[1] && s.count; j++) if (!inv.slots[j]) { inv.slots[j] = Object.assign({}, s); s.count = 0; }
      if (!s.count) inv.slots[i] = null;
    } else if (!right) {
      if (!this.cursor) { this.cursor = s; inv.slots[i] = null; }
      else if (!s) { inv.slots[i] = this.cursor; this.cursor = null; }
      else if (s.id === this.cursor.id && ITEMS[s.id].stack > 1) { const k = Math.min(this.cursor.count, ITEMS[s.id].stack - s.count); s.count += k; this.cursor.count -= k; if (!this.cursor.count) this.cursor = null; }
      else { inv.slots[i] = this.cursor; this.cursor = s; }
    } else {
      if (!this.cursor && s) { const h = Math.ceil(s.count / 2); this.cursor = Object.assign({}, s, { count: h }); s.count -= h; if (!s.count) inv.slots[i] = null; }
      else if (this.cursor && (!s || (s.id === this.cursor.id && s.count < ITEMS[s.id].stack))) {
        if (!s) inv.slots[i] = Object.assign({}, this.cursor, { count: 1 }); else s.count++;
        if (!--this.cursor.count) this.cursor = null;
      }
    }
    AUDIO.play('click'); this.renderInventory(); this.renderHotbar();
  },
  // creative palette: click takes one (shift: a full stack); clicking it while holding something throws that away
  creativeClick(id, shift, right) {
    if (this.cursor) { this.cursor = null; }
    else {
      const it = ITEMS[id], n = shift || right ? 1 : it.stack;
      const stack = { id, count: shift ? it.stack : n, dur: it.dur || undefined };
      if (shift) { const inv = this.g.player.inv, i = inv.slots.findIndex((q, k) => k < 9 && !q); if (i >= 0) inv.slots[i] = stack; else inv.slots[this.g.player.selected] = stack; }
      else this.cursor = stack;
    }
    AUDIO.play('click'); this.renderInventory(); this.renderHotbar();
  },
  closeInventory() {
    if (this.cursor) { if (!this.g.player.creative) { const left = this.g.player.inv.add(this.cursor.id, this.cursor.count, this.cursor.dur); if (left) { const p = this.g.player; this.g.spawnDrop(this.cursor.id, left, this.cursor.dur, p.eyePos, null, 1.5); } } this.cursor = null; }
    this.$('cursorStack').hidden = true;
  },
  icons(n, full, half, empty) { let h = ''; for (let i = 0; i < 10; i++) { const v = n - i * 2; h += `<img src="${v >= 2 ? full : v === 1 ? half : empty}" alt="">`; } return h; },
  renderStats() {
    const p = this.g.player, key = `${p.health}|${p.food}|${Math.ceil(p.air)}|${p.headInWater}|${p.creative}|${p.flying}`;
    if (key === this.statKey) return; this.statKey = key;
    this.$('stats').hidden = p.creative; this.$('air').hidden = p.creative;
    this.$('modeTag').hidden = !p.creative; this.$('modeTag').textContent = p.flying ? 'Creative · flying' : 'Creative';
    this.$('hearts').innerHTML = this.icons(p.health, HUDI.heart, HUDI.heartHalf, HUDI.heartEmpty);
    this.$('hunger').innerHTML = this.icons(p.food, HUDI.food, HUDI.foodHalf, HUDI.foodEmpty);
    const b = Math.ceil(p.air / 1.5);
    this.$('air').innerHTML = p.headInWater || p.air < 15 ? Array.from({ length: b }, () => `<img src="${HUDI.bubble}" alt="">`).join('') : '';
    this.$('hearts').classList.toggle('low', p.health <= 6);
  },
  toast(msg, ms = 2600) {
    const t = this.$('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(this.tt); this.tt = setTimeout(() => t.classList.remove('on'), ms);
  },
  tip(msg) { const t = this.$('tip'); t.textContent = msg; t.hidden = !msg; },
  itemName(name) { const t = this.$('itemName'); t.textContent = name; t.classList.add('on'); clearTimeout(this.it); this.it = setTimeout(() => t.classList.remove('on'), 1500); },
  show(id) {
    for (const s of ['title', 'pause', 'settings', 'death', 'loading', 'inventory', 'help', 'online', 'trade', 'enchant']) this.$(s).hidden = s !== id;
    if (id === 'pause' && this.g.renderNetPanel) this.g.renderNetPanel();
    this.$('hud').hidden = !(id === null || id === 'inventory');
    const a = this.$('arcadeLink'); if (a) a.hidden = !(id === 'title' || id === 'pause' || id === 'death');
  },
};
