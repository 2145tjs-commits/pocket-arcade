// The things left lying about in each level: Theo and Emery's models, placed by the same seeded hash as the walls (so a level is
// always furnished the same way), drawn instanced, and lit by the room's own baked and bounced light.
import * as THREE from './vendor/three.module.js';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';
// which models each level (by LID) needs; nothing else is downloaded
const SETS = {
  0: ['wetsign', 'chair', 'stool', 'switch'], 5: ['vines', 'stool', 'chair', 'switch'], 6: ['balloons', 'arch', 'gift', 'partyhat', 'switch'], 8: ['desk', 'deskchair', 'chair', 'bin', 'cooler', 'sofa', 'elevator', 'switch'],
  1: ['forklift', 'crate', 'drum', 'cone', 'barrier', 'barrierB', 'breaker', 'stopsign', 'wetsign'], 2: ['pipes', 'valve', 'gauge', 'breaker', 'drum', 'deathmoth'],
  3: ['poolladder', 'lounger', 'float', 'drain', 'shower', 'slide', 'wetsign'], 4: ['car', 'stopsign'],
};
const FACE = [-Math.PI / 2, Math.PI / 2, Math.PI, 0]; // turned to face into the room from the +x, -x, +z, -z wall
export function createProps(G) {
  const lib = new Map(), loader = new GLTFLoader(), memo = new Map(); // memo: what stands in each cell
  function parts(scene) { // flatten a model to geometry + material pairs in its own space
    const out = []; scene.updateMatrixWorld(true);
    scene.traverse((o) => { if (!o.isMesh) return; const g = o.geometry.clone().applyMatrix4(o.matrixWorld), m = o.material.clone(); g.deleteAttribute('color'); m.vertexColors = false; if (m.map) m.map.anisotropy = 4; out.push({ g, m: G.baked(m) }); });
    return out;
  }
  function need(lid, then) {
    const want = (SETS[lid] || []).filter((n) => !lib.has(n));
    for (const n of want) lib.set(n, null);
    Promise.all(want.map((n) => loader.loadAsync('models/props/' + n + '.glb').then((g) => lib.set(n, parts(g.scene)), (e) => console.warn('Skipping prop', n, e.message)))).then(() => then());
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
    if (lid === 0 || lid === 5) {
      const c = corner(11, 0.42);
      if (c && r < 0.05) put('chair', c.x, c.z, h(12) * 6.28, 1, [0.3, 0.3]);
      else if (c && r > 0.95) put('stool', c.x, c.z, FACE[c.d] + (h(12) - 0.5), 1, [0.24, 0.27]);
      else if (lid === 0 && r > 0.48 && r < 0.492 && !pil) put('wetsign', mx + (h(13) - 0.5) * 1.6, mz + 1, h(12) * 6.28);
      if (lid === 5) for (let d = 0; d < 4; d++) if (wall[d] && h(20 + d) < 0.42) onWall('vines', d, freeSide(d) * cs * 0.2, 0.04, 0.8 + h(24 + d) * 0.35, L.wh - 2.2 * (0.8 + h(24 + d) * 0.35) + 0.12);
    } else if (lid === 6) {
      const c = corner(11, 0.45);
      if (c && r < 0.45) { const n = 1 + Math.floor(h(12) * 3); for (let k = 0; k < n; k++) { const s = 0.8 + h(30 + k) * 0.6; put('gift', c.x + c.sx * k * 0.44, c.z + (k % 2) * c.sz * 0.12, h(33 + k) * 6.28, s, k ? null : [0.24, 0.24]); if (k === 0 && h(36) < 0.5) put('partyhat', c.x, c.z, h(37) * 6.28, 1, null, 0.24 * s); } }
      else if (c && r < 0.75) put('balloons', c.x, c.z, FACE[c.d] + Math.PI / 4 * (c.sx === c.sz ? -1 : 1), 0.62, null, L.wh - 1.62);
      const d = pickWall(13); if (d >= 0 && h(14) < 0.07 && !(c && r < 0.75)) onWall('arch', d, 0, 0.45, 0.9, 0);
      if (!pil && h(15) < 0.05) put('partyhat', mx + (h(16) - 0.5) * 2, mz + (h(17) - 0.5) * 2, h(18) * 6.28);
    } else if (lid === 8) {
      const o = G.office(i, j);
      if (o.desk) { const D = o.desk; put('desk', D.x, D.z, FACE[D.d], 1); const f = D.d < 2 ? [D.d ? 1 : -1, 0] : [0, D.d === 3 ? 1 : -1]; put(h(41) < 0.5 ? 'deskchair' : 'chair', D.x + f[0] * (0.9 + h(42) * 0.25) + f[1] * 0.1, D.z + f[1] * (0.9 + h(42) * 0.25) + f[0] * 0.1, FACE[D.d] + Math.PI + (h(43) - 0.5) * 1.6); if (h(44) < 0.6) { const u = 1.15; put('bin', D.x + f[1] * u, D.z + f[0] * u, h(45) * 6.28); } }
      else if (o.cooler) put('cooler', o.cooler.x, o.cooler.z, FACE[o.cooler.d], 1);
      else if (o.sofa) put('sofa', o.sofa.x, o.sofa.z, FACE[o.sofa.d] + Math.PI / 2, 0.62);
    } else if (lv === 1) {
      const c = corner(11, 0.62);
      if (c && r < 0.55) { // a stack of crates or a huddle of drums
        if (h(12) < 0.55) { put('crate', c.x, c.z, (h(13) - 0.5) * 0.3, 1, [0.52, 0.52]); if (h(14) < 0.55) put('crate', c.x + c.sx * 1.08, c.z + c.sz * 0.05, (h(15) - 0.5) * 0.5, 0.85, [0.44, 0.44]); if (h(16) < 0.5) put('crate', c.x + c.sx * 0.1, c.z, h(17) * 0.7, 0.72, null, 0.95); }
        else for (let k = 0, n = 1 + Math.floor(h(18) * 4); k < n; k++) put('drum', c.x + c.sx * (k % 2) * 0.64, c.z + c.sz * (k >> 1) * 0.64, h(50 + k) * 6.28, 1, [0.29, 0.29]);
      }
      if (G.warehouse(i, j) && !pil && !rackNear && h(26) < 0.16) { put('forklift', mx + 1.55, mz, (h(27) < 0.5 ? 1 : -1) * Math.PI / 2 + (h(28) - 0.5) * 0.12, 1, [0.62, 1.4]); return a; }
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
      const c = corner(11, 0.33); if (c && r < 0.2) put('drum', c.x, c.z, h(12) * 6.28, 0.95, [0.28, 0.28]);
    } else if (lv === 3) {
      if (pool) { // a ladder down from the deck, and now and then a pink float drifting on the water
        const st = G.poolSteps(i, j), D = [[1, 0], [-1, 0], [0, 1], [0, -1]], w = [G.edge(0, i, j), G.edge(0, i - 1, j), G.edge(1, i, j), G.edge(1, i, j - 1)];
        const o = [0, 1, 2, 3].filter((d) => d !== st && !w[d] && !G.poolCell(i + D[d][0], j + D[d][1]) && !G.abyss(i + D[d][0], j + D[d][1]));
        if (o.length && h(12) < 0.5) { const d = o[Math.floor(h(13) * o.length) % o.length], X = d < 2, sg = d % 2 ? -1 : 1, w2 = cs / 2 - 0.12; put('poolladder', X ? mx + sg * w2 : mx, X ? mz : mz + sg * w2, FACE[d], 1, null, -0.86); }
        if (h(14) < 0.12) { put('float', mx + (h(15) - 0.5), mz + (h(16) - 0.5), h(17) * 6.28, 1, null, -0.27); }
      } else if (!pil) {
        const near = G.poolCell(i + 1, j) || G.poolCell(i - 1, j) || G.poolCell(i, j + 1) || G.poolCell(i, j - 1), c = corner(11, 0.55);
        const d = pickWall(19);
        if (d >= 0 && h(12) < (near ? 0.4 : 0.09)) { onWall('lounger', d, 0, 0.62, 0.92, null, [0.9, 0.45]); const p = a[a.length - 1]; p.r += h(18) < 0.5 ? 0 : Math.PI; }
        else if (c && h(12) > 0.86) put('shower', c.x, c.z, FACE[c.d], 0.42, null, 0);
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
