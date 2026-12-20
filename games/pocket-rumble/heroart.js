// Pocket Rumble hero art: chunky cartoon fighters drawn with shapes, cel-shaded (light from the top left) with
// clean dark outlines. Each one has its own outfit and weapon, a face that reacts (blinks, grits its teeth when it
// attacks, winces when hit, beams on the menu), and idle / run / attack / super motion.
// All five designs are original to Pocket Rumble.
"use strict";
(function () {
  const OUT = "#1c1428";
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  // ---------- drawing helpers ----------
  function mk(c, flash) {
    const lw = 2.2;
    // fill a path with its base colour, a shade crescent on the lower right, a dark outline and a soft highlight
    function shape(path, base, shade, opt = {}) {
      c.beginPath(); path(); c.fillStyle = base; c.fill();
      if (shade && opt.flat !== true && !(window.ArcQuality && ArcQuality.q === 0)) { // on the lowest graphics setting the shade pass is skipped
        c.save(); c.clip(); c.fillStyle = shade; c.fillRect(-80, -90, 160, 180);
        c.translate(-(opt.d || 3), -(opt.d || 3) * 1.1); c.beginPath(); path(); c.fillStyle = base; c.fill(); c.restore();
      }
      if (flash) { c.save(); c.globalAlpha = 0.6; c.beginPath(); path(); c.fillStyle = "#ffffff"; c.fill(); c.restore(); } // the white flash on the frame you're hit
      if (opt.hi) { c.save(); c.beginPath(); path(); c.clip(); c.fillStyle = opt.hi; c.beginPath(); c.ellipse(opt.hx || 0, opt.hy || 0, opt.hw || 4, opt.hh || 2.5, -0.5, 0, TAU); c.fill(); c.restore(); }
      if (opt.line !== false) { c.lineWidth = opt.lw || lw; c.strokeStyle = opt.out || OUT; c.lineJoin = "round"; c.beginPath(); path(); c.stroke(); }
    }
    const ell = (x, y, rx, ry, rot = 0) => () => c.ellipse(x, y, rx, ry, rot, 0, TAU);
    const rnd = (x, y, w, h, r) => () => c.roundRect(x, y, w, h, r);
    const poly = (pts) => () => { c.moveTo(pts[0][0], pts[0][1]); for (let k = 1; k < pts.length; k++) c.lineTo(pts[k][0], pts[k][1]); c.closePath(); };
    const line = (pts, col, w) => { c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (let k = 1; k < pts.length; k++) c.lineTo(pts[k][0], pts[k][1]); c.strokeStyle = col; c.lineWidth = w; c.lineCap = "round"; c.stroke(); };
    const dot = (x, y, r, col) => { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = col; c.fill(); };
    return { shape, ell, rnd, poly, line, dot, c };
  }

  // a cartoon face: eyes look along the aim, blink, and change with the mood
  function face(D, cx, cy, mood, look, opt = {}) {
    const { c, dot, line } = D, gap = opt.gap || 5.2, er = opt.er || 3.4, lx = look * 1.6;
    const ink = opt.ink || OUT;
    if (mood === "blink") { for (const s of [-1, 1]) line([[cx + s * gap - 2.6, cy], [cx + s * gap + 2.6, cy]], ink, 1.8); }
    else if (mood === "hurt") { for (const s of [-1, 1]) line([[cx + s * gap - 2.4, cy - 2.2], [cx + s * gap + 0.4 * s, cy], [cx + s * gap - 2.4, cy + 2.2]].map(([x, y]) => [s > 0 ? 2 * (cx + s * gap) - x : x, y]), ink, 1.8); }
    else if (mood === "happy") { for (const s of [-1, 1]) { c.beginPath(); c.arc(cx + s * gap, cy + 1, 2.6, Math.PI * 1.1, Math.PI * 1.9); c.strokeStyle = ink; c.lineWidth = 1.9; c.stroke(); } }
    else {
      for (const s of [-1, 1]) {
        c.beginPath(); c.ellipse(cx + s * gap, cy, er * 0.82, er, 0, 0, TAU); c.fillStyle = opt.sclera || "#ffffff"; c.fill(); c.strokeStyle = ink; c.lineWidth = 1.3; c.stroke();
        dot(cx + s * gap + lx, cy + 0.4, er * 0.55, opt.iris || "#2a1f3d"); dot(cx + s * gap + lx + 0.7, cy - 0.6, er * 0.2, "#ffffff");
      }
      if (mood === "angry" || mood === "super") for (const s of [-1, 1]) line([[cx + s * (gap + 3.2), cy - er - 2.2], [cx + s * (gap - 2.6), cy - er + 0.2]], ink, 2);
      else if (!opt.noBrows) for (const s of [-1, 1]) line([[cx + s * (gap + 2.4), cy - er - 1.6], [cx + s * (gap - 2.2), cy - er - 2.2]], ink, 1.5);
    }
    // mouth
    const my = cy + (opt.my || 6.5);
    if (mood === "angry" || mood === "super") { c.beginPath(); c.roundRect(cx - 4.2 + lx * 0.4, my - 1.5, 8.4, 4, 1.5); c.fillStyle = "#ffffff"; c.fill(); c.strokeStyle = ink; c.lineWidth = 1.4; c.stroke(); line([[cx - 4 + lx * 0.4, my + 0.5], [cx + 4 + lx * 0.4, my + 0.5]], ink, 0.9); }
    else if (mood === "hurt") { c.beginPath(); c.ellipse(cx + lx * 0.4, my + 0.8, 2.6, 2, 0, 0, TAU); c.fillStyle = "#5a1f2e"; c.fill(); c.strokeStyle = ink; c.lineWidth = 1.3; c.stroke(); }
    else if (mood === "happy") { c.beginPath(); c.arc(cx + lx * 0.4, my - 1.5, 4.4, 0.15, Math.PI - 0.15); c.closePath(); c.fillStyle = "#7a2436"; c.fill(); c.strokeStyle = ink; c.lineWidth = 1.4; c.stroke(); if (opt.gapTooth) { c.fillStyle = "#fff"; c.fillRect(cx - 3 + lx * 0.4, my - 1.4, 2.2, 1.6); c.fillRect(cx + 1 + lx * 0.4, my - 1.4, 2.2, 1.6); } }
    else { c.beginPath(); c.arc(cx + lx * 0.4, my - 2.5, 3.6, 0.35, Math.PI - 0.35); c.strokeStyle = ink; c.lineWidth = 1.6; c.lineCap = "round"; c.stroke(); }
  }

  // ---------- the fighters ----------
  // Every hero is drawn facing right in its own space (the caller mirrors it), centred on the body, feet near y = 22.
  // A = the aim angle in that space (-90°..90°), P = pose: { bob, sq, lean, step, kick, mood, look, t, moving, glow }
  const HERO = {};

  HERO.rex = (D, A, P) => { // a punk kid with a stubby scatter-blaster
    const { shape, ell, rnd, poly, line, dot, c } = D, t = P.t;
    const gun = () => { // three short barrels, a fat drum, the muzzle wrapped in orange tape
      c.save(); c.translate(6, 6); c.rotate(A); c.translate(-P.kick * 6, 0);
      shape(rnd(-6, -5, 14, 10, 3), "#4a4f5c", "#33363f");
      shape(ell(4, 1, 5, 5.5), "#5c6270", "#3c404a", { hi: "#ffffff40", hx: 2, hy: -2 });
      for (const k of [-3.2, 0, 3.2]) shape(rnd(8, k - 1.7, 13, 3.4, 1.2), "#6d7482", "#4a4f5c", { lw: 1.6 });
      shape(rnd(17, -6, 6, 12, 2), "#ff8a3d", "#d1601d");
      line([[18.5, -5.5], [21.5, 5.5]], "#ffd1a8", 1.2);
      c.restore();
    };
    if (A < -0.35) gun();
    // legs: dark jeans rolled at the ankle, chunky boots with pale soles
    for (const s of [-1, 1]) {
      const fx = s * 5 + (P.moving ? s * P.step * 3 : 0), fy = 17 - (P.moving ? Math.max(0, -s * P.step) * 3 : 0);
      shape(rnd(fx - 3.6, fy - 8, 7.2, 9, 2.5), "#2e3d5e", "#1f2a44");
      shape(rnd(fx - 4.8, fy, 9.6, 5.8, 2.6), "#3b2a22", "#24180f");
      shape(rnd(fx - 4.8, fy + 3.8, 9.6, 2.4, 1.2), "#e8dcc2", null, { lw: 1.4 });
    }
    // torso: a torn green sleeveless hoodie with safety pins and a round orange patch
    shape(poly([[-11, -3], [11, -3], [12.5, 11], [7, 13], [3, 11], [-1, 13.5], [-6, 11], [-12.5, 12]]), "#3e9a55", "#2a7040", { hi: "#ffffff30", hx: -6, hy: 0, hw: 5, hh: 3 });
    shape(ell(5.5, 4.5, 3.4, 3.4), "#ff8a3d", "#d1601d", { lw: 1.5 });
    line([[4.3, 4.2], [6.7, 4.8]], "#fff1df", 1.1);
    for (const [px, py] of [[-6, 1], [-4.2, 7]]) { line([[px, py], [px + 2.6, py + 0.6]], "#d8dde6", 1.2); dot(px + 2.8, py + 0.7, 0.8, "#d8dde6"); }
    // arms and hands (a wristband on each)
    for (const s of [-1, 1]) {
      const hx = s < 0 ? -12.5 : 9, hy = s < 0 ? 6 : 6.5;
      shape(rnd(hx - 2.6, hy - 7, 5.2, 9, 2.6), "#f1c27d", "#d39a5a");
      shape(rnd(hx - 2.9, hy - 0.5, 5.8, 2.6, 1), "#ff8a3d", null, { lw: 1.3 });
    }
    // head: big and round, freckles, a plaster on the cheek; orange spikes over shaved sides
    const hy = -14 + P.bob * 0.3;
    shape(ell(0, hy, 13.2, 12.6), "#f1c27d", "#d6a062", { hi: "#ffffff55", hx: -5, hy: hy - 5, hw: 4, hh: 2.5 });
    c.save(); c.beginPath(); c.ellipse(0, hy, 13.2, 12.6, 0, 0, TAU); c.clip();
    c.fillStyle = "#c46a2a"; c.fillRect(-14, hy - 13, 28, 7); c.restore();
    shape(poly([[-9, hy - 7], [-7, hy - 21], [-3.5, hy - 12], [0, hy - 26 - Math.sin(t * 3) * 0.6], [3.5, hy - 12], [7.5, hy - 22], [9, hy - 8], [4, hy - 10], [0, hy - 9], [-4, hy - 10]]), "#ff7a1a", "#d45608", { hi: "#ffd09a", hx: -2, hy: hy - 16, hw: 2, hh: 4 });
    dot(12.6, hy + 1.5, 1.3, "#d8dde6");
    for (const [fx, fy] of [[-7.5, hy + 3], [-6, hy + 4.4], [-8.6, hy + 4.5], [6.5, hy + 3.6], [8, hy + 4.6]]) dot(fx, fy, 0.75, "#b5733a");
    c.save(); c.translate(-8, hy + 6.2); c.rotate(-0.4); shape(rnd(-3, -1.3, 6, 2.6, 1), "#f6e3c1", null, { lw: 1.1 }); c.restore();
    face(D, 1.5, hy, P.mood, P.look, { gapTooth: true });
    if (A >= -0.35) gun();
  };

  HERO.nova = (D, A, P) => { // a space ranger with a glowing crescent bow
    const { shape, ell, rnd, poly, line, dot, c } = D, t = P.t;
    const bow = () => {
      c.save(); c.translate(8, 4); c.rotate(A);
      const pull = P.kick > 0 ? P.kick : 0, glow = 0.55 + 0.45 * Math.sin(t * 6);
      c.save(); c.shadowColor = "#5ff7ff"; c.shadowBlur = 8 * glow;
      c.beginPath(); c.arc(4, 0, 15, -1.15, 1.15); c.strokeStyle = OUT; c.lineWidth = 5.4; c.stroke();
      c.beginPath(); c.arc(4, 0, 15, -1.15, 1.15); c.strokeStyle = "#5ff7ff"; c.lineWidth = 3; c.stroke(); c.restore();
      c.beginPath(); c.arc(4, 0, 15, -0.8, 0.8); c.strokeStyle = "#e9ffff"; c.lineWidth = 1; c.stroke();
      const ex = 4 + Math.cos(1.15) * 15, ey = Math.sin(1.15) * 15, sx = -2 - pull * 5;
      line([[ex, -ey], [sx, 0], [ex, ey]], "rgba(233,255,255,0.9)", 1);
      if (P.kick > 0.05 || P.mood === "super") { line([[sx, 0], [sx + 20, 0]], "#ffffff", 2); dot(sx + 21, 0, 2, "#5ff7ff"); }
      shape(rnd(-1, -3, 6, 6, 2), "#e8f1f8", "#b8c6d4", { lw: 1.5 });
      c.restore();
    };
    if (A < -0.35) bow();
    // jetpack peeking out on both sides, with a flicker of flame when running
    for (const s of [-1, 1]) {
      shape(rnd(s * 12 - 3, -4, 6, 12, 2.5), "#b8c6d4", "#8696a8");
      if (P.moving) { c.beginPath(); c.moveTo(s * 12 - 2, 8); c.lineTo(s * 12, 13 + Math.random() * 4); c.lineTo(s * 12 + 2, 8); c.fillStyle = "#ffb347"; c.fill(); }
    }
    for (const s of [-1, 1]) {
      const fx = s * 5 + (P.moving ? s * P.step * 3 : 0), fy = 17 - (P.moving ? Math.max(0, -s * P.step) * 3 : 0);
      shape(rnd(fx - 3.6, fy - 8, 7.2, 9, 2.5), "#eef4fa", "#b8c6d4");
      shape(rnd(fx - 4.6, fy, 9.2, 6, 2.6), "#24c4d6", "#168fa0");
    }
    // suit: white with cyan panels, a gold star on the belt
    shape(rnd(-11, -3, 22, 16, 6), "#eef4fa", "#b8c6d4", { hi: "#ffffff", hx: -6, hy: 0, hw: 4, hh: 2.5 });
    shape(rnd(-11, 6, 22, 3.6, 1.5), "#24c4d6", null, { lw: 1.4 });
    c.save(); c.translate(0, 7.8); c.beginPath(); for (let k = 0; k < 10; k++) { const r = k % 2 ? 1.6 : 3.6, a = -Math.PI / 2 + (k * Math.PI) / 5; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath();
    c.fillStyle = "#ffd84f"; c.fill(); c.strokeStyle = OUT; c.lineWidth = 1.2; c.stroke(); c.restore();
    shape(rnd(-4, -2, 8, 5, 2), "#24c4d6", "#168fa0", { lw: 1.3 });
    for (const s of [-1, 1]) { const hx = s < 0 ? -12.5 : 9.5; shape(rnd(hx - 2.8, -1, 5.6, 9, 2.8), "#eef4fa", "#b8c6d4"); shape(ell(hx, 8.5, 3.1, 2.8), "#24c4d6", "#168fa0", { lw: 1.4 }); }
    // helmet: a glass dome over a dark visor with two light-up eyes; antenna with a blinking tip
    const hy = -14 + P.bob * 0.3;
    line([[5, hy - 12], [8, hy - 20]], OUT, 3); line([[5, hy - 12], [8, hy - 20]], "#b8c6d4", 1.4);
    dot(8, hy - 21, 2.8, OUT); dot(8, hy - 21, 2, Math.floor(t * 2) % 2 ? "#ff5f7a" : "#ffd84f");
    shape(ell(0, hy, 14, 13), "#eef4fa", "#b8c6d4");
    shape(rnd(-10.5, hy - 7, 21, 14, 7), "#13202e", null, { lw: 1.6 });
    const lx = P.look * 1.4, eyeC = P.mood === "hurt" ? "#ff6b6b" : "#6ff9ff";
    c.save(); c.shadowColor = eyeC; c.shadowBlur = 6;
    if (P.mood === "blink") for (const s of [-1, 1]) line([[s * 4.6 - 2 + lx, hy], [s * 4.6 + 2 + lx, hy]], eyeC, 1.8);
    else if (P.mood === "happy") for (const s of [-1, 1]) { c.beginPath(); c.arc(s * 4.6 + lx, hy + 1, 2.4, Math.PI * 1.1, Math.PI * 1.9); c.strokeStyle = eyeC; c.lineWidth = 2; c.stroke(); }
    else if (P.mood === "hurt") for (const s of [-1, 1]) { line([[s * 4.6 - 2 + lx, hy - 2], [s * 4.6 + 2 + lx, hy + 2]], eyeC, 1.8); line([[s * 4.6 - 2 + lx, hy + 2], [s * 4.6 + 2 + lx, hy - 2]], eyeC, 1.8); }
    else { for (const s of [-1, 1]) { c.beginPath(); c.ellipse(s * 4.6 + lx, hy, 2.3, P.mood === "angry" || P.mood === "super" ? 1.4 : 2.8, s * (P.mood === "angry" ? -0.4 : 0), 0, TAU); c.fillStyle = eyeC; c.fill(); } }
    c.restore();
    c.save(); c.globalAlpha = 0.55; c.beginPath(); c.ellipse(-5.5, hy - 6.5, 4, 2, -0.5, 0, TAU); c.fillStyle = "#ffffff"; c.fill(); c.restore();
    if (A >= -0.35) bow();
  };

  HERO.gumbo = (D, A, P) => { // a friendly stone golem with glowing cracks and a flower growing on top
    const { shape, ell, rnd, poly, line, dot, c } = D, t = P.t;
    const punch = clamp(P.kick, 0, 1);
    const fist = (x, y, r) => { shape(ell(x, y, r, r * 0.92), "#9da0aa", "#6f727c", { hi: "#ffffff40", hx: x - r * 0.35, hy: y - r * 0.4, hw: r * 0.35, hh: r * 0.22 }); line([[x + r * 0.2, y - r * 0.5], [x + r * 0.45, y + r * 0.2]], "#6f727c", 1.4); };
    for (const s of [-1, 1]) { const fx = s * 8 + (P.moving ? s * P.step * 2.5 : 0); shape(rnd(fx - 5, 12, 10, 11, 3.5), "#7b7e88", "#5d606a"); }
    // the back fist, then the body, then the punching fist out along the aim
    const bx = -17, by = 8; if (A < -0.35) fist(Math.cos(A) * (16 + punch * 14), 4 + Math.sin(A) * (16 + punch * 14), 9.5);
    fist(bx, by, 8.5);
    shape(ell(0, 0, 21, 19), "#8c8f99", "#6a6d77", { d: 4, hi: "#ffffff45", hx: -9, hy: -9, hw: 7, hh: 4 });
    shape(ell(-10, -11, 8, 6.5), "#9da0aa", "#7b7e88", { lw: 1.8 }); shape(ell(11, -10, 7, 6), "#9da0aa", "#7b7e88", { lw: 1.8 });
    // glowing cracks
    const gl = 0.6 + 0.4 * Math.sin(t * 3);
    c.save(); c.shadowColor = "#ffb347"; c.shadowBlur = 5 * gl;
    line([[-14, 6], [-9, 9], [-11, 13]], "#ffb347", 1.8); line([[12, 3], [9, 8], [13, 11]], "#ffb347", 1.6); c.restore();
    // moss and a little pink flower on top
    shape(poly([[-15, -12], [-8, -17], [0, -19], [8, -17], [14, -12], [9, -13], [4, -11.5], [-2, -13], [-8, -11]]), "#6f9e5a", "#4d7a3e", { lw: 1.6 });
    line([[3, -18], [4, -24 - Math.sin(t * 2) * 0.6]], "#4d7a3e", 1.4);
    for (let k = 0; k < 5; k++) { const a = (k * TAU) / 5 + t * 0.3; dot(4 + Math.cos(a) * 2.1, -25 + Math.sin(a) * 2.1, 1.5, "#ff8fc8"); } dot(4, -25, 1.1, "#ffd84f");
    // face: deep-set amber eyes under a heavy brow, and a wide friendly mouth
    const lx = P.look * 1.6;
    shape(rnd(-12, -8, 24, 4.5, 2), "#7b7e88", "#5d606a", { lw: 1.6 });
    c.save(); c.shadowColor = "#ffb347"; c.shadowBlur = 6;
    for (const s of [-1, 1]) {
      if (P.mood === "blink" || P.mood === "happy") line([[s * 6.5 - 2.4 + lx, -2.5], [s * 6.5 + 2.4 + lx, -2.5]], "#ffd27a", 2);
      else if (P.mood === "hurt") line([[s * 6.5 - 2.2 + lx, -4], [s * 6.5 + 2.2 + lx, -1]], "#ffd27a", 2);
      else { c.beginPath(); c.ellipse(s * 6.5 + lx, -2.6, 2.8, P.mood === "angry" || P.mood === "super" ? 1.6 : 2.6, 0, 0, TAU); c.fillStyle = "#ffcf5a"; c.fill(); }
    }
    c.restore();
    if (P.mood === "angry" || P.mood === "super") { shape(rnd(-6 + lx * 0.4, 4, 12, 4.4, 1.5), "#3a3c44", null, { lw: 1.4 }); for (let k = -1; k <= 1; k++) line([[k * 3 + lx * 0.4, 4.4], [k * 3 + lx * 0.4, 8]], "#c9ccd4", 1); }
    else if (P.mood === "hurt") shape(ell(lx * 0.4, 6, 3, 2.4), "#3a3c44", null, { lw: 1.4 });
    else { c.beginPath(); c.arc(lx * 0.4, 2.5, 6, 0.3, Math.PI - 0.3); c.strokeStyle = "#3a3c44"; c.lineWidth = 2.2; c.stroke(); }
    if (A >= -0.35) fist(Math.cos(A) * (16 + punch * 14), 4 + Math.sin(A) * (16 + punch * 14), 9.5);
  };

  HERO.pippa = (D, A, P) => { // a young witch with a bubble wand and a jar of bubbles on her belt
    const { shape, ell, rnd, poly, line, dot, c } = D, t = P.t;
    const wand = () => {
      c.save(); c.translate(8, 5); c.rotate(A + (P.kick > 0 ? -P.kick * 0.6 : Math.sin(t * 2) * 0.05));
      line([[0, 0], [17, 0]], OUT, 4); line([[0, 0], [17, 0]], "#9a6a3a", 2.2);
      c.beginPath(); c.arc(21, 0, 4.2, 0, TAU); c.strokeStyle = OUT; c.lineWidth = 3.4; c.stroke(); c.strokeStyle = "#ffd84f"; c.lineWidth = 1.8; c.stroke();
      c.globalAlpha = 0.45; dot(21, 0, 3.2, "#d6b8ff"); c.globalAlpha = 1;
      c.restore();
    };
    if (A < -0.35) wand();
    // striped stockings and curly-toed shoes
    for (const s of [-1, 1]) {
      const fx = s * 4.6 + (P.moving ? s * P.step * 3 : 0), fy = 17 - (P.moving ? Math.max(0, -s * P.step) * 3 : 0);
      shape(rnd(fx - 2.8, fy - 7, 5.6, 8, 2), "#f2e6ff", null, { lw: 1.6 });
      for (let k = 0; k < 3; k++) { c.fillStyle = "#3b2350"; c.fillRect(fx - 2.4, fy - 6 + k * 2.6, 4.8, 1.2); }
      shape(poly([[fx - 4, fy + 1], [fx + 3, fy + 1], [fx + 6 * 1, fy - 1.5], [fx + 4, fy + 5], [fx - 4, fy + 5]]), "#4b2a66", "#2f1844", { lw: 1.6 });
    }
    // dress: purple with a lavender hem; the bubble jar hangs off the belt
    shape(poly([[-8.5, -3], [8.5, -3], [14, 13], [-14, 13]]), "#7b3fa0", "#5a2a7a", { hi: "#ffffff30", hx: -5, hy: 1, hw: 4, hh: 3 });
    shape(poly([[-14, 11], [14, 11], [15, 14], [-15, 14]]), "#c9a8ff", null, { lw: 1.6 });
    shape(rnd(-9, 2, 18, 2.6, 1), "#3b2350", null, { lw: 1.2 });
    shape(rnd(-11, 3, 5.4, 6.5, 2), "#c8f2ff", "#8fd4ea", { lw: 1.4 }); dot(-8.6, 5.5, 1.2, "#ff9be0"); dot(-7.4, 7.2, 0.9, "#ff9be0");
    for (const s of [-1, 1]) { const hx = s < 0 ? -11 : 9; shape(rnd(hx - 2.6, -2, 5.2, 9, 2.6), "#7b3fa0", "#5a2a7a"); shape(ell(hx, 7.5, 2.6, 2.4), "#ffdbac", "#e8b78a", { lw: 1.3 }); }
    // head: red curly bunches on both sides, and a big crooked hat with a yellow band and a stitched patch
    const hy = -12 + P.bob * 0.3;
    for (const s of [-1, 1]) { shape(ell(s * 12, hy + 3, 5.2, 5.8), "#e0463a", "#b02a20"); shape(ell(s * 11, hy + 8, 3.6, 3.6), "#e0463a", "#b02a20", { lw: 1.6 }); }
    shape(ell(0, hy, 11.8, 11.4), "#ffdbac", "#e8b78a", { hi: "#ffffff55", hx: -4, hy: hy - 4 });
    for (const [fx, fy] of [[-6.5, hy + 3.2], [-5, hy + 4.3], [6, hy + 3.4]]) dot(fx, fy, 0.7, "#d07a5a");
    face(D, 1, hy, P.mood, P.look, { gap: 4.6, er: 3.1, my: 6 });
    const flop = Math.sin(t * (P.moving ? 10 : 2)) * (P.moving ? 2.5 : 1);
    shape(ell(0, hy - 8, 17, 4.2), "#5a2a7a", "#3e1a56");
    shape(poly([[-10, hy - 9], [10, hy - 9], [6, hy - 22], [12 + flop, hy - 33], [1, hy - 24]]), "#6a3390", "#4b2268", { hi: "#ffffff30", hx: -4, hy: hy - 15, hw: 2, hh: 4 });
    shape(rnd(-10.4, hy - 12.5, 20.8, 3.6, 1), "#ffd84f", "#d9ad1e", { lw: 1.5 });
    c.save(); c.translate(5, hy - 18); c.rotate(0.3); shape(rnd(-2.6, -2.6, 5.2, 5.2, 0.8), "#3fbfa8", null, { lw: 1.2 }); line([[-2, -2.2], [2, 2.2]], "#e8fff9", 0.6); c.restore();
    if (A >= -0.35) wand();
    // a few bubbles drifting up from the wand when she's idle
    if (!P.moving) for (let k = 0; k < 3; k++) { const u = (t * 0.6 + k / 3) % 1; c.globalAlpha = 0.6 * (1 - u); c.beginPath(); c.arc(8 + Math.cos(A) * 21 + Math.sin(u * 9 + k) * 3, 5 + Math.sin(A) * 21 - u * 22, 1.5 + u * 1.5, 0, TAU); c.strokeStyle = "#e9d6ff"; c.lineWidth = 1; c.stroke(); c.globalAlpha = 1; }
  };

  HERO.zip = (D, A, P) => { // a little hover-robot with a screen face and a blaster on each arm
    const { shape, ell, rnd, poly, line, dot, c } = D, t = P.t;
    const blaster = (ox, oy, flip) => {
      c.save(); c.translate(ox, oy); c.rotate(A); c.translate(-P.kick * 4 * (flip ? 0.6 : 1), 0);
      shape(rnd(-2, -3.2, 15, 6.4, 2.4), "#4a5566", "#323b48", { lw: 1.7 });
      shape(rnd(11, -2.4, 4.5, 4.8, 1.5), "#7cc8ff", "#4f9fd8", { lw: 1.4 });
      c.restore();
    };
    blaster(-8, 4, true);
    // hover jet underneath instead of legs: a ring and a flickering cyan flame
    const fl = 4 + Math.sin(t * 40) * 1.5 + (P.moving ? 3 : 0);
    c.save(); c.shadowColor = "#7cc8ff"; c.shadowBlur = 8; c.beginPath(); c.moveTo(-5, 15); c.quadraticCurveTo(0, 15 + fl * 2.2, 5, 15); c.fillStyle = "#a8e4ff"; c.fill(); c.restore();
    shape(ell(0, 15, 8, 3.2), "#5b6676", "#3c4552", { lw: 1.6 });
    // round body: silver with an orange racing stripe and bolts
    shape(ell(0, 1, 17, 15.5), "#c9d3dc", "#98a5b2", { d: 3.5, hi: "#ffffff", hx: -7, hy: -7, hw: 5, hh: 3 });
    c.save(); c.beginPath(); c.ellipse(0, 1, 17, 15.5, 0, 0, TAU); c.clip(); c.fillStyle = "#ff8a3d"; c.fillRect(-18, 9, 36, 3.6); c.restore();
    for (const s of [-1, 1]) dot(s * 12.5, 5, 1.2, "#7d8894");
    // screen face with pixel-light eyes
    shape(rnd(-11, -9, 22, 13, 5), "#14202e", null, { lw: 1.8 });
    const lx = P.look * 1.6, eyeC = P.mood === "hurt" ? "#ff6b6b" : "#7cf1ff";
    c.save(); c.shadowColor = eyeC; c.shadowBlur = 5; c.fillStyle = eyeC;
    for (const s of [-1, 1]) {
      const ex = s * 4.6 + lx, ey = -2.6;
      if (P.mood === "blink") c.fillRect(ex - 2.4, ey - 0.6, 4.8, 1.4);
      else if (P.mood === "happy") { c.fillRect(ex - 2.4, ey, 1.4, 1.4); c.fillRect(ex - 1, ey - 1.4, 2, 1.4); c.fillRect(ex + 1, ey, 1.4, 1.4); }
      else if (P.mood === "hurt") { c.fillRect(ex - 2.2, ey - 2, 1.4, 1.4); c.fillRect(ex - 0.7, ey - 0.7, 1.4, 1.4); c.fillRect(ex + 0.8, ey + 0.8, 1.4, 1.4); c.fillRect(ex + 0.8, ey - 2, 1.4, 1.4); c.fillRect(ex - 2.2, ey + 0.8, 1.4, 1.4); }
      else if (P.mood === "angry" || P.mood === "super") { c.fillRect(ex - 2.4, ey - 0.4 + s * 0.6, 4.8, 1.8); c.fillRect(ex - 2.4 + (s > 0 ? 0 : 3.4), ey - 1.8, 1.4, 1.4); }
      else c.fillRect(ex - 1.8, ey - 2, 3.6, 4);
    }
    c.restore();
    // antenna with a red bulb that blinks
    line([[0, -14], [0, -22]], OUT, 3.2); line([[0, -14], [0, -22]], "#8a96a3", 1.6);
    dot(0, -23.5, 3, OUT); dot(0, -23.5, 2.2, Math.floor(t * 3) % 3 ? "#ff4f5a" : "#ffd1d4");
    blaster(9, 5, false);
  };

  // ---------- the pose, from the game's state ----------
  // st: { t, moving, vx, attack (s since), hurt (s since), super (s since), mood ('happy' on menus) }
  function draw(c, id, x, y, aim, scale = 1, hop = 0, st = {}) {
    const fn = HERO[id]; if (!fn) return;
    const t = st.t != null ? st.t : performance.now() / 1000, seed = (id.charCodeAt(0) * 7.31) % 1;
    const moving = !!st.moving, side = Math.cos(aim) < 0 ? -1 : 1, A = side < 0 ? Math.PI - aim : aim, Aw = Math.atan2(Math.sin(A), Math.cos(A));
    const atk = st.attack != null ? st.attack : 9, hurt = st.hurt != null ? st.hurt : 9, sup = st.super != null ? st.super : 9;
    const kick = atk < 0.16 ? 1 - atk / 0.16 : 0;
    let mood = st.mood || "normal";
    if (!st.mood) { if (hurt < 0.3) mood = "hurt"; else if (sup < 0.8) mood = "super"; else if (atk < 0.5) mood = "angry"; }
    if (mood !== "hurt" && ((t * 0.31 + seed) % 1) < 0.035) mood = mood === "happy" ? "happy" : "blink";
    const step = moving ? Math.sin(t * 13 + seed * 6) : 0;
    const bob = moving ? Math.abs(Math.sin(t * 13 + seed * 6)) * 3 : Math.sin(t * 2.6 + seed * 6) * 1;
    const sq = moving ? 1 + Math.sin(t * 26 + seed * 12) * 0.035 : 1 + Math.sin(t * 2.6 + seed * 6) * 0.018;
    const lean = moving ? clamp((st.vx || 0) / 260, -1, 1) * 0.1 * side : 0;
    const shakeX = hurt < 0.18 ? Math.sin(hurt * 120) * 2 : 0;
    const P = { t, moving, step, bob, sq, lean, kick, mood, look: Math.cos(Aw) > 0.2 ? 1 : 0, glow: sup < 0.8 ? 1 - sup / 0.8 : 0 };
    c.save(); c.translate(x + shakeX, y - hop - bob); c.scale(scale * side, scale);
    if (P.glow > 0) { c.save(); c.globalAlpha = 0.5 * P.glow; const g = c.createRadialGradient(0, 0, 4, 0, 0, 34); g.addColorStop(0, "#fff6b0"); g.addColorStop(1, "rgba(255,200,60,0)"); c.fillStyle = g; c.beginPath(); c.arc(0, 0, 34, 0, TAU); c.fill(); c.restore(); }
    c.rotate(lean - kick * 0.06); c.translate(0, 22); c.scale(1 / sq, sq); c.translate(0, -22); // squash and stretch from the feet
    const D = mk(c, hurt < 0.09);
    fn(D, clamp(Aw, -1.5, 1.5), P);
    c.restore();
  }
  window.PRHeroArt = { draw, ids: Object.keys(HERO) };
})();
