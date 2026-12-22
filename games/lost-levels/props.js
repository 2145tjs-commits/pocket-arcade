// The things left lying about in each level: Theo and Emery's models, placed by the same seeded hash as the walls (so a level is
// always furnished the same way), drawn instanced, and lit by the room's own baked and bounced light.
import * as THREE from './vendor/three.module.js';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';
// which models each level (by LID) needs; nothing else is downloaded
const SETS = {
  0: ['wetsign', 'chair', 'stool', 'switch', 'ph_cardboard_box_01'], 5: ['vines', 'stool', 'chair', 'switch', 'ph_fern_02', 'ph_nettle_plant', 'ph_dry_branches_medium_01'], 6: ['balloons', 'arch', 'gift', 'partyhat', 'switch', 'ph_plastic_monobloc_chair_01', 'ph_round_wooden_table_02', 'ph_trashbag', 'ph_cardboard_box_01'], 9: [], 8: ['ph_cardboard_box_01', 'ph_drawer_cabinet', 'ph_trashbag', 'ph_binder_notebook', 'ph_korean_fire_extinguisher_01', 'desk', 'deskchair', 'chair', 'bin', 'cooler', 'sofa', 'elevator', 'switch'],
  1: ['ph_cardboard_box_01', 'ph_old_tyre', 'ph_metal_trash_can', 'ph_tool_cart', 'ph_metal_jerrycan', 'ph_covered_car', 'ph_wooden_crate_02', 'ph_compost_bags', 'ph_trashbag', 'forklift', 'crate', 'drum', 'cone', 'barrier', 'barrierB', 'breaker', 'stopsign', 'wetsign'], 2: ['ph_metal_toolbox', 'ph_metal_jerrycan', 'ph_worn_metal_rack', 'ph_wooden_ladder_02', 'ph_old_tyre', 'pipes', 'valve', 'gauge', 'breaker', 'drum', 'deathmoth'],
  3: ['ph_plastic_monobloc_chair_01', 'ph_plastic_broom', 'ph_lifebuoy', 'ph_rubber_duck_toy', 'poolladder', 'lounger', 'float', 'drain', 'shower', 'slide', 'wetsign'], 4: ['car', 'stopsign'],
};
const FACE = [-Math.PI / 2, Math.PI / 2, Math.PI, 0]; // turned to face into the room from the +x, -x, +z, -z wall
export function createProps(G) {
  const lib = new Map(), loader = new GLTFLoader(), memo = new Map(); // memo: what stands in each cell
  function centre(list, n) { // the scans keep their makers' origins: stand each one on the floor, in the middle of itself
    const b = new THREE.Box3(); if (n === 'ph_old_tyre') for (const q of list) q.g.rotateX(Math.PI / 2); for (const q of list) { q.g.computeBoundingBox(); b.union(q.g.boundingBox); }
    for (const q of list) q.g.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2); return list;
  }
  function parts(scene) { // flatten a model to geometry + material pairs in its own space
    const out = []; scene.updateMatrixWorld(true);
    scene.traverse((o) => { if (!o.isMesh) return; const g = o.geometry.clone().applyMatrix4(o.matrixWorld), m = o.material.clone(); g.deleteAttribute('color'); m.vertexColors = false; if (m.map) m.map.anisotropy = 4; out.push({ g, m: G.baked(m) }); });
    return out;
  }
  // what has come down off the ceilings and walls: slabs with broken edges, made once and scattered
  function rubble() {
    if (lib.has('gen_tile0')) return; let sd = 7; const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
    const mat = (tex, col, rough) => { const m = new THREE.MeshStandardMaterial({ color: col, roughness: rough, side: THREE.DoubleSide }); if (tex) { m.map = tex.clone(); m.map.needsUpdate = true; } return G.baked(m); }, tile = mat(G.tx('ceiling'), 0xb9b09c, 0.95), plas = mat(G.tx('officeWall'), 0xa89f8d, 0.95), paper = mat(null, 0xb9b2a0, 0.9), cable = mat(null, 0x1b1b1c, 0.6);
    const pile = (n, spread, rMin, rMax, thick) => { const pos = [], uv = []; for (let k = 0; k < n; k++) { const near = Math.pow(rnd(), 0.7), a = rnd() * 6.28, cx = Math.cos(a) * near * spread, cz = Math.sin(a) * near * spread, R = rMin + (rMax - rMin) * Math.pow(1 - near, 1.2) * rnd() + rMin * rnd(), N = 5 + Math.floor(rnd() * 4), th = thick * (0.7 + rnd() * 0.6), e = new THREE.Euler((rnd() - 0.5) * 0.7, rnd() * 6.28, (rnd() - 0.5) * 0.7), v = new THREE.Vector3(), lift = R * (Math.abs(Math.sin(e.x)) + Math.abs(Math.sin(e.z))) * 0.75 + th * 0.5 + (1 - near) * 0.03, top = [], bot = [], ou = rnd(), ov = rnd();
        for (let q = 0; q < N; q++) { const b = (q + rnd() * 0.75) / N * 6.283, rr = R * (0.65 + rnd() * 0.5); for (const [arr, y] of [[top, th / 2], [bot, -th / 2]]) { v.set(Math.cos(b) * rr * (y < 0 ? 1.05 : 1), y, Math.sin(b) * rr * (y < 0 ? 1.05 : 1)); const u = [v.x * 0.8 + ou, v.z * 0.8 + ov]; v.applyEuler(e); arr.push([[v.x + cx, Math.max(0.002, v.y + lift), v.z + cz], u]); } }
        const tri = (A, B, C) => { for (const z of [A, B, C]) { pos.push(...z[0]); uv.push(...z[1]); } }; for (let q = 1; q < N - 1; q++) { tri(top[0], top[q + 1], top[q]); tri(bot[0], bot[q], bot[q + 1]); } for (let q = 0; q < N; q++) { const w = (q + 1) % N; tri(top[q], top[w], bot[w]); tri(top[q], bot[w], bot[q]); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g; };
    for (let k = 0; k < 3; k++) { lib.set('gen_tile' + k, [{ g: pile(16, 0.62, 0.05, 0.24, 0.018), m: tile }]); lib.set('gen_plaster' + k, [{ g: pile(34, 0.55, 0.018, 0.12, 0.022), m: plas }]); }
    const sheets = (n) => { const pos = [], uv = []; for (let k = 0; k < n; k++) { const a = rnd() * 6.28, r = rnd() * 0.8, cx = Math.cos(a) * r, cz = Math.sin(a) * r, t = rnd() * 6.28, c = Math.cos(t), s = Math.sin(t), cu = rnd() * 0.05; for (let i = 0; i < 4; i++) { const x0 = -0.105 + i * 0.0525, x1 = x0 + 0.0525, y = (x) => 0.006 + k * 0.0012 + cu * Math.pow(Math.abs(x) / 0.105, 2.2), P = [[x0, -0.148], [x0, 0.148], [x1, 0.148], [x0, -0.148], [x1, 0.148], [x1, -0.148]]; for (const [x, z] of P) { pos.push(cx + x * c + z * s, y(x), cz - x * s + z * c); uv.push(x, z); } } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g; };
    lib.set('gen_paper0', [{ g: sheets(7), m: paper }]); lib.set('gen_paper1', [{ g: sheets(12), m: paper }]);
    for (let k = 0; k < 2; k++) { const p = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.05, -0.35, 0.03), new THREE.Vector3(0.22 + k * 0.2, -0.75 - k * 0.2, 0.1), new THREE.Vector3(0.5 + k * 0.1, -0.35, 0.2), new THREE.Vector3(0.62 + k * 0.3, 0, 0.24)]; lib.set('gen_cable' + k, [{ g: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), 24, 0.007, 5), m: cable }]); }
  }
  function need(lid, then) {
    if (SETS[lid] && lid !== 4) rubble();
    const want = (SETS[lid] || []).filter((n) => !lib.has(n));
    for (const n of want) lib.set(n, null);
    Promise.all(want.map((n) => loader.loadAsync('models/props/' + n + '.glb').then((g) => lib.set(n, n.startsWith('ph_') ? centre(parts(g.scene), n) : parts(g.scene)), (e) => console.warn('Skipping prop', n, e.message)))).then(() => then());
  }
  // one cell's things: { n: model, x, y, z, r: turn, s: size, b: [half x, half z] when you can't walk through it }
  function cell(i, j) {
    const key = i * 65536 + j; let a = memo.get(key); if (a) return a; a = []; memo.set(key, a);
    const L = G.L(), lid = G.LID(), lv = G.LV(), cs = L.cs, h = (k) => G.chash(700 + k, i, j), x0 = i * cs, z0 = j * cs, mx = x0 + cs / 2, mz = z0 + cs / 2, t = lv === 2 ? 0.16 : 0.11;
    if (!SETS[lid]) return a;
    const put = (n, x, z, r, s = 1, b = null, y = null) => { a.push({ n, x, y: y ?? G.floorAt(x, z), z, r, s, b }); };
    if (lv === 4) { // Level 94: cars and stop signs left out on the grass
      if (G.nearStart(i, j) || G.nearExit(i, j) || G.fieldBusy(i, j)) return a;
      const r = h(0), turn = h(1) * 6.28; if (r < 0.022) { put('car', mx, mz, turn, 1); G.fieldSolid(mx + Math.cos(turn) * 1.05, mz - Math.sin(turn) * 1.05, 1.15, 2); G.fieldSolid(mx - Math.cos(turn) * 1.05, mz + Math.sin(turn) * 1.05, 1.15, 2); } else if (r < 0.034) { put('stopsign', mx, mz, turn, 1); G.fieldSolid(mx, mz, 0.12, 3); }
      return a;
    }
    if (G.abyss(i, j)) { // the deep hall: slides that spiral down round some of the great columns into the water
      if (G.mod(i, 4) === 2 && G.mod(j, 4) === 0 && h(2) < 0.4 && G.abyss(i, j + 2) && G.abyss(i, j + 1)) put('slide', mx, mz + 3.75, h(3) * 6.28, 0.74, null, -1.1);
      return a;
    }
    const pit = G.pit(i, j), clear = !G.nearExit(i, j) && !pit && !G.closet(i, j) && !(G.mod(i, 1) || 0);
    if (!clear || (i === 0 && j === 0)) return a;
    const pool = G.poolCell(i, j), wall = [G.edge(0, i, j), G.edge(0, i - 1, j), G.edge(1, i, j), G.edge(1, i, j - 1)].map((w, d) => w && !G.crawl(d === 0 ? 0 : d === 1 ? 0 : 1, d === 1 ? i - 1 : i, d === 3 ? j - 1 : j) && !(lv === 1 && d > 1 && G.rack(1, i, d === 3 ? j - 1 : j)));
    const rackNear = lv === 1 && (G.rack(1, i, j) || G.rack(1, i, j - 1));
    // against a wall: u is how far along it from its middle, d how far off it the model's origin sits
    const onWall = (n, d, u, off, s, y, b) => { const X = d < 2, sg = d % 2 ? -1 : 1, w = cs / 2 - t - off; put(n, X ? mx + sg * w : mx + u, X ? mz + u : mz + sg * w, FACE[d], s, b ? (X ? [b[1], b[0]] : b) : null, y); };
    // which half of a wall the breakers and sockets are on (utilityWall); ours go on the other half
    const freeSide = (d) => { const ax = d < 2 ? 0 : 1, ii = d === 1 ? i - 1 : i, jj = d === 3 ? j - 1 : j; return G.chash(166 + ax * 81, ii, jj) > 0.5 ? -1 : 1; };
    const pickWall = (k) => { const w = [0, 1, 2, 3].filter((d) => wall[d]); return w.length ? w[Math.floor(h(k) * w.length) % w.length] : -1; };
    // a corner: only where two walls meet, so it is never in the way of someone walking through
    const corner = (k, half) => { const c = [[0, 2], [0, 3], [1, 2], [1, 3]].filter(([p, q]) => wall[p] && wall[q]); if (!c.length) return null; const [p, q] = c[Math.floor(h(k) * c.length) % c.length], w = cs / 2 - t - half; return { x: mx + (p === 0 ? w : -w), z: mz + (q === 2 ? w : -w), sx: p === 0 ? -1 : 1, sz: q === 2 ? -1 : 1, d: p, e: q }; };
    const r = h(10), pil = G.pillar(i, j);
    // fallen ceiling and plaster, loose sheets, a cable let down: more in the levels that have been left longest
    const mess = { 0: 0.13, 5: 0.2, 6: 0.1, 8: 0.17, 9: 0.2, 1: 0.07, 2: 0.06, 3: 0.03 }[lid] || 0, V = (n, k) => n + Math.floor(h(k) * 3) % 3;
    if (!pool && !pil && mess) {
      if (lid !== 1 && lid !== 2 && lid !== 3 && h(80) < mess) put(V('gen_tile', 81), mx + (h(82) - 0.5) * cs * 0.55, mz + (h(83) - 0.5) * cs * 0.55, h(84) * 6.28, 0.8 + h(85) * 0.5);
      for (let d = 0; d < 4; d++) if (wall[d] && h(86 + d) < mess * 0.75) onWall(V('gen_plaster', 90 + d), d, (h(94 + d) - 0.5) * cs * 0.6, 0.22, 0.8 + h(98 + d) * 0.6, null);
      if (h(102) < (lid === 8 ? 0.2 : lid === 0 || lid === 6 ? 0.03 : lid === 1 ? 0.04 : 0)) put(h(103) < 0.5 ? 'gen_paper0' : 'gen_paper1', mx + (h(104) - 0.5) * cs * 0.6, mz + (h(105) - 0.5) * cs * 0.6, h(106) * 6.28);
      if (lid !== 3 && lid !== 6 && lid !== 2 && h(107) < 0.06) put(h(108) < 0.5 ? 'gen_cable0' : 'gen_cable1', mx + (h(109) - 0.5) * cs * 0.6, mz + (h(110) - 0.5) * cs * 0.6, h(111) * 6.28, 1, null, L.wh - 0.01);
    }
    if (lid === 0 || lid === 5) {
      const c = corner(11, 0.42);
      if (lid === 0 && c && r > 0.05 && r < 0.075) put('ph_cardboard_box_01', c.x, c.z, h(12) * 6.28, 1, [0.26, 0.26]);
      if (lid === 5) { if (h(120) < 0.34) put('ph_fern_02', mx + (h(121) - 0.7) * cs * 0.5, mz + (h(122) - 0.7) * cs * 0.5, h(123) * 6.28, 0.55 + h(124) * 0.4); for (let d = 0; d < 4; d++) if (wall[d] && h(125 + d) < 0.3) onWall('ph_nettle_plant', d, (h(129 + d) - 0.5) * cs * 0.5, 0.16, 1.3 + h(133 + d) * 1.2, null); if (h(137) < 0.05) put('ph_dry_branches_medium_01', mx, mz, h(138) * 6.28, 0.7); }
      if (c && r < 0.05) put('chair', c.x, c.z, h(12) * 6.28, 1, [0.3, 0.3]);
      else if (c && r > 0.95) put('stool', c.x, c.z, FACE[c.d] + (h(12) - 0.5), 1, [0.24, 0.27]);
      else if (lid === 0 && r > 0.48 && r < 0.492 && !pil) put('wetsign', mx + (h(13) - 0.5) * 1.6, mz + 1, h(12) * 6.28);
      if (lid === 5) for (let d = 0; d < 4; d++) if (wall[d] && h(20 + d) < 0.42) onWall('vines', d, freeSide(d) * cs * 0.2, 0.04, 0.8 + h(24 + d) * 0.35, L.wh - 2.2 * (0.8 + h(24 + d) * 0.35) + 0.12);
    } else if (lid === 6) {
      const c = corner(11, 0.45);
      if (c && r < 0.45) { const n = 1 + Math.floor(h(12) * 3); for (let k = 0; k < n; k++) { const s = 0.8 + h(30 + k) * 0.6; put('gift', c.x + c.sx * k * 0.44, c.z + (k % 2) * c.sz * 0.12, h(33 + k) * 6.28, s, k ? null : [0.24, 0.24]); if (k === 0 && h(36) < 0.5) put('partyhat', c.x, c.z, h(37) * 6.28, 1, null, 0.24 * s); } }
      else if (c && r < 0.75) put('balloons', c.x, c.z, FACE[c.d] + Math.PI / 4 * (c.sx === c.sz ? -1 : 1), 0.62, null, L.wh - 1.62);
      if (!pil && !(c && r < 0.75) && h(140) < 0.05) { const x = mx + (h(141) - 0.5), z = mz + (h(142) - 0.5); put('ph_round_wooden_table_02', x, z, 0, 1, [0.36, 0.36]); for (let k = 0, n = 2 + Math.floor(h(143) * 3); k < n; k++) { const a = k * 1.57 + h(144 + k) * 0.8; put('ph_plastic_monobloc_chair_01', x + Math.sin(a) * 0.85, z + Math.cos(a) * 0.85, a + Math.PI + (h(148 + k) - 0.5) * 0.9, 1, [0.26, 0.26]); } if (h(152) < 0.5) put('partyhat', x + 0.1, z, 0, 1, null, 0.752); }
      else if (c && r > 0.9) put(h(153) < 0.6 ? 'ph_trashbag' : 'ph_cardboard_box_01', c.x, c.z, h(154) * 6.28, 1, [0.26, 0.26]);
      const d = pickWall(13); if (d >= 0 && h(14) < 0.07 && !(c && r < 0.75)) onWall('arch', d, 0, 0.45, 0.9, 0);
      if (!pil && h(15) < 0.05) put('partyhat', mx + (h(16) - 0.5) * 2, mz + (h(17) - 0.5) * 2, h(18) * 6.28);
    } else if (lid === 8) {
      const o = G.office(i, j);
      if (o.desk) { const D = o.desk; put('desk', D.x, D.z, FACE[D.d], 1); const f = D.d < 2 ? [D.d ? 1 : -1, 0] : [0, D.d === 3 ? 1 : -1]; put(h(41) < 0.5 ? 'deskchair' : 'chair', D.x + f[0] * (0.9 + h(42) * 0.25) + f[1] * 0.1, D.z + f[1] * (0.9 + h(42) * 0.25) + f[0] * 0.1, FACE[D.d] + Math.PI + (h(43) - 0.5) * 1.6); if (h(44) < 0.6) { const u = 1.15; put('bin', D.x + f[1] * u, D.z + f[0] * u, h(45) * 6.28); } }
      else if (o.cooler) put('cooler', o.cooler.x, o.cooler.z, FACE[o.cooler.d], 1);
      else if (!o.sofa) { const c = corner(11, 0.36); if (c && r < 0.42) { if (r < 0.14) put('ph_drawer_cabinet', c.x + c.sx * 0.22, c.z + (c.sz < 0 ? 0.1 : -0.1), c.sz < 0 ? Math.PI : 0, 1, [0.57, 0.26]); else for (let k = 0, n = 1 + Math.floor(h(141) * 3); k < n; k++) put(h(142 + k) < 0.68 ? 'ph_cardboard_box_01' : 'ph_trashbag', c.x + c.sx * k * 0.52, c.z + c.sz * h(146 + k) * 0.1, h(150 + k) * 6.28, 0.95 + h(154 + k) * 0.2, k ? null : [0.27, 0.27]); } const d = pickWall(19); if (d >= 0 && h(158) < 0.05) onWall('ph_korean_fire_extinguisher_01', d, freeSide(d) * cs * 0.3, 0.17, 1, 0); if (h(159) < 0.04) put('ph_binder_notebook', mx + (h(160) - 0.5) * 2, mz + (h(161) - 0.5) * 2, h(162) * 6.28); }
      else if (o.sofa) put('sofa', o.sofa.x, o.sofa.z, FACE[o.sofa.d] + Math.PI / 2, 0.62);
    } else if (lv === 1) {
      const c = corner(11, 0.62);
      if (c && r < 0.55) { // a stack of crates or a huddle of drums
        if (h(12) < 0.55) { put('crate', c.x, c.z, (h(13) - 0.5) * 0.3, 1, [0.52, 0.52]); if (h(14) < 0.55) put('crate', c.x + c.sx * 1.08, c.z + c.sz * 0.05, (h(15) - 0.5) * 0.5, 0.85, [0.44, 0.44]); if (h(16) < 0.5) put('crate', c.x + c.sx * 0.1, c.z, h(17) * 0.7, 0.72, null, 0.95); }
        else for (let k = 0, n = 1 + Math.floor(h(18) * 4); k < n; k++) put('drum', c.x + c.sx * (k % 2) * 0.64, c.z + c.sz * (k >> 1) * 0.64, h(50 + k) * 6.28, 1, [0.29, 0.29]);
      }
      if (G.warehouse(i, j) && !pil && !rackNear && h(26) < 0.16) { put('forklift', mx + 1.55, mz, (h(27) < 0.5 ? 1 : -1) * Math.PI / 2 + (h(28) - 0.5) * 0.12, 1, [0.62, 1.4]); return a; }
      if (c && r >= 0.55 && !rackNear) { const q = h(140); // the rest of the corners: tyres, sacks, rubbish
        if (q < 0.2) for (let k = 0, n = 2 + Math.floor(h(141) * 3); k < n; k++) put('ph_old_tyre', c.x, c.z, h(142 + k) * 6.28, 1.1, k ? null : [0.32, 0.32], k * 0.172);
        else if (q < 0.38) for (let k = 0; k < 3; k++) put(h(145 + k) < 0.6 ? 'ph_cardboard_box_01' : 'ph_trashbag', c.x + c.sx * k * 0.55, c.z + c.sz * h(148 + k) * 0.2, h(151 + k) * 6.28, 1 + h(154 + k) * 0.3, k ? null : [0.3, 0.3]);
        else if (q < 0.5) put('ph_metal_trash_can', c.x + c.sx * 0.2, c.z, 0, 1, [0.5, 0.3]); else if (q < 0.62) put('ph_wooden_crate_02', c.x, c.z + c.sz * 0.1, (h(157) - 0.5) * 0.4, 1, [0.3, 0.6]); else if (q < 0.7) put('ph_compost_bags', c.x + c.sx * 0.1, c.z, h(158) * 0.6, 1, [0.6, 0.5]); else if (q < 0.76) { put('ph_tool_cart', c.x + c.sx * 0.2, c.z, 0, 1, [0.65, 0.4]); put('ph_metal_jerrycan', c.x + c.sx * 1.15, c.z, h(159) * 6.28); } }
      if (!pil && !rackNear && !G.warehouse(i, j) && !(c && r < 0.55) && h(163) < 0.03) { put('ph_covered_car', mx, mz, (h(164) < 0.5 ? 0 : Math.PI / 2), 1, h(164) < 0.5 ? [0.95, 2.2] : [2.2, 0.95]); return a; }
      const d = pickWall(19);
      if (d >= 0 && !(c && r < 0.55) && !rackNear) { const q = h(21); if (q < 0.1) { const s = freeSide(d); onWall(h(22) < 0.5 ? 'barrier' : 'barrierB', d, s * 0.6, 0.45, 1, 0, [1.2, 0.28]); } else if (q < 0.2) onWall('breaker', d, freeSide(d) * cs * 0.32, 0.24, 1.15, 0.45); }
      if (!pil && !rackNear && h(23) < 0.045) for (let k = 0, n = 1 + Math.floor(h(24) * 3); k < n; k++) put('cone', mx - 1.4 + k * 1.1 + h(60 + k) * 0.3, mz + 1.5 + h(63 + k) * 0.3, h(66 + k) * 6.28);
      else if (!pil && !rackNear && h(23) > 0.985) put('stopsign', mx + 1.6, mz + 1.6, h(25) * 6.28, 1, [0.08, 0.08]);
      else if (!pil && h(23) > 0.965) put('wetsign', mx + 1.3, mz - 1.3, h(25) * 6.28);
    } else if (lv === 2) {
      if (pil) return a;
      const boil = G.boiler(i, j);
      for (let d = 0; d < 4; d++) if (wall[d] && h(20 + d) < (boil ? 0.6 : 0.2)) { onWall('pipes', d, 0, 0.17, 0.281, 0.3 + (h(26 + d) < 0.5 ? 0.45 : 0)); }
      const d = pickWall(19), q = h(21);
      if (d >= 0 && h(20 + d) >= (boil ? 0.6 : 0.2)) { const u = freeSide(d) * cs * 0.24; if (q < 0.26) onWall('valve', d, u, 0.2, 0.85, 0.85); else if (q < 0.42) onWall('gauge', d, u, 0.055, 1, 1.2); else if (q < 0.5) onWall('breaker', d, u, 0.2, 0.95, 0.4); }
      { const c = corner(11, 0.33); if (c && r >= 0.2 && r < 0.5) { const q = h(141); if (q < 0.3) put('ph_worn_metal_rack', c.x + c.sx * 0.15, c.z, c.sz < 0 ? Math.PI : 0, 1, [0.46, 0.3]); else if (q < 0.6) { put('ph_metal_toolbox', c.x, c.z, h(142) * 6.28, 1.1); put('ph_metal_jerrycan', c.x + c.sx * 0.45, c.z, h(143) * 6.28); } else if (q < 0.8) put('ph_wooden_ladder_02', c.x + c.sx * 0.2, c.z, h(144) * 0.6, 1, [0.4, 0.3]); else put('ph_old_tyre', c.x, c.z, h(145) * 6.28, 1, null); } }
      const c = corner(11, 0.33); if (c && r < 0.2) put('drum', c.x, c.z, h(12) * 6.28, 0.95, [0.28, 0.28]);
    } else if (lv === 3) {
      if (pool) { // a ladder down from the deck, and now and then a pink float drifting on the water
        const st = G.poolSteps(i, j), D = [[1, 0], [-1, 0], [0, 1], [0, -1]], w = [G.edge(0, i, j), G.edge(0, i - 1, j), G.edge(1, i, j), G.edge(1, i, j - 1)];
        const o = [0, 1, 2, 3].filter((d) => d !== st && !w[d] && !G.poolCell(i + D[d][0], j + D[d][1]) && !G.abyss(i + D[d][0], j + D[d][1]));
        if (o.length && h(12) < 0.5) { const d = o[Math.floor(h(13) * o.length) % o.length], X = d < 2, sg = d % 2 ? -1 : 1, w2 = cs / 2 - 0.12; put('poolladder', X ? mx + sg * w2 : mx, X ? mz : mz + sg * w2, FACE[d], 1, null, -0.86); }
        if (h(14) < 0.12) { put('float', mx + (h(15) - 0.5), mz + (h(16) - 0.5), h(17) * 6.28, 1, null, -0.27); }
        if (h(140) < 0.05) put('ph_rubber_duck_toy', mx + (h(141) - 0.5) * 2, mz + (h(142) - 0.5) * 2, h(143) * 6.28, 0.7, null, -0.17);
      } else if (!pil) {
        const near = G.poolCell(i + 1, j) || G.poolCell(i - 1, j) || G.poolCell(i, j + 1) || G.poolCell(i, j - 1), c = corner(11, 0.55);
        const d = pickWall(19);
        if (d >= 0 && h(12) < (near ? 0.4 : 0.09)) { onWall('lounger', d, 0, 0.62, 0.92, null, [0.9, 0.45]); const p = a[a.length - 1]; p.r += h(18) < 0.5 ? 0 : Math.PI; }
        else if (c && h(12) > 0.86) put('shower', c.x, c.z, FACE[c.d], 0.42, null, 0);
        else if (c && h(12) > 0.62) { put('ph_plastic_monobloc_chair_01', c.x, c.z, h(141) * 6.28, 1, [0.26, 0.26]); if (h(142) < 0.4) put('ph_plastic_broom', c.x + c.sx * 0.6, c.z, h(143) * 6.28); }
        if (d >= 0 && near && h(144) < 0.16) onWall('ph_lifebuoy', d, freeSide(d) * cs * 0.3, 0.07, 0.9, 1.5);
        if (h(13) < 0.1) put('drain', mx + 0.9, mz + 0.9, 0, 0.8, null, 0.8 * -0.487 + 0.012);
        else if (h(13) > 0.975) put('wetsign', mx - 1.1, mz + 1.1, h(17) * 6.28);
      }
    }
    return a;
  }
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _c = new THREE.Color();
  // put a chunk's things into its group
  function dress(c) {
    if (c.dressed) { for (const im of c.dressed) { c.grp.remove(im); im.dispose(); } } c.dressed = [];
    const by = new Map(); for (let i = c.i0; i < c.i0 + c.N; i++) for (let j = c.j0; j < c.j0 + c.N; j++) for (const p of cell(i, j)) { if (!lib.get(p.n)) continue; let l = by.get(p.n); if (!l) by.set(p.n, (l = [])); l.push(p); }
    for (const [n, list] of by) for (const { g, m } of lib.get(n)) {
      const im = new THREE.InstancedMesh(g, m, list.length); im.castShadow = n !== 'drain' && n !== 'slide'; im.receiveShadow = true;
      list.forEach((p, k) => {
        im.setMatrixAt(k, _m.compose(_p.set(p.x, p.y, p.z), _q.setFromAxisAngle(_up, p.r), _s.setScalar(p.s)));
        const y = Math.max(p.y, 0) + 0.7, a = c.baker(p.x, y, p.z, 0, 1, 0), fx = Math.sin(p.r), fz = Math.cos(p.r), b = c.baker(p.x + fx * 0.15, y, p.z + fz * 0.15, fx, 0, fz); im.setColorAt(k, _c.setRGB((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2));
      });
      im.computeBoundingSphere(); c.grp.add(im); c.dressed.push(im);
    }
  }
  function strip(c) { for (const im of c.dressed || []) im.dispose(); c.dressed = null; }
  const mesh = (n) => { const p = lib.get(n); if (!p) return null; const g = new THREE.Group(); for (const { g: ge, m } of p) g.add(new THREE.Mesh(ge, m)); return g; }; // a one-off copy
  return { need, cell, dress, strip, mesh, lib, reset: () => memo.clear(), boxes: (i, j) => cell(i, j).filter((p) => p.b) };
}
