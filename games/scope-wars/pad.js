// Controllers: playing, moving around the menus, button names on screen and vibration. Uses the browser's standard layout (Xbox, PlayStation, Switch Pro and most others).
import { clamp } from './geo.js';
import { wrap } from './bots.js';
const A = 0, B = 1, X = 2, Y = 3, LB = 4, RB = 5, LT = 6, RT = 7, BACK = 8, START = 9, L3 = 10, R3 = 11, UP = 12, DOWN = 13, LEFT = 14, RIGHT = 15;
const NAMES = { xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'L3', 'R3'], ps: ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3'], sw: ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', '−', '+', 'L stick', 'R stick'] };
const $ = (id) => document.getElementById(id);

export function makePad(G) { // G: what the game lets the controller do
  const P = { on: false, mx: 0, my: 0, shift: false, jump: false, kind: 'xbox' }; let cur = null, prev = [], held = [], sprint = false, bT = 0, bDone = false, zT = 0, navT = 0, navD = '', sel = null, sig = '', at = 0, layer = '';
  const N = (i) => NAMES[P.kind][i];
  P.name = (k) => !P.on ? null : { ping: N(LB), reward: 'D-pad ▲', next: 'D-pad ▶', swap: N(Y) }[k];
  const kindOf = (id) => /054c|playstation|dualshock|dualsense|^wireless controller/i.test(id) ? 'ps' : /057e|nintendo|switch|pro controller/i.test(id) ? 'sw' : 'xbox';
  function mode(on) { if (P.on === on) return; P.on = on; document.body.classList.toggle('pad', on); if (!on) { rest(); mark(null); } legend(); G.labels(); }
  function legend() { const L = $('padHelp'); if (L) L.innerHTML = [[N(A), 'Select'], [N(B), 'Back'], [`${N(LB)} ${N(RB)}`, 'Tabs']].map(([k, t]) => `<span><kbd>${k}</kbd> ${t}</span>`).join(''); const D = $('padKeysL'); if (D) D.innerHTML = [['Left stick', 'Move'], ['Right stick', 'Look'], [N(RT), 'Fire'], [N(LT), 'Hold to scope'], [N(L3), `Sprint. In the scope, hold it or ${N(LB)} to hold your breath`], [N(A), 'Jump'], [`${N(R3)} (press right stick)`, 'Lie down, press again to stand'], [N(B), 'Crouch, or hold to lie down'], [N(X), 'Reload'], [N(Y), 'Swap rifle and knife'], [N(RB), 'Quick knife slash'], [N(LB), 'Ping'], ['D-pad ▲ ▼', 'Zoom in the scope. Otherwise ▲ uses your streak reward and ▼ shows your ghillie'], ['D-pad ◀', 'Open the whole map'], ['D-pad ▶', 'Next rifle, in practice'], [N(BACK), 'Scores'], [N(START), 'Pause']].map(([k, t]) => `<dt>${k}</dt><dd>${t}</dd>`).join(''); }
  function rest() { P.mx = P.my = 0; P.shift = P.jump = false; sprint = false; if (held[RT]) G.fire(false); if (held[LT] && G.holdAim()) G.aim(false); if (held[BACK]) G.scores(false); held = []; bT = 0; }
  P.rumble = (s, w, ms) => { if (!P.on || !cur || !G.save.rumble) return; try { const v = cur.vibrationActuator, p = v && v.playEffect && v.playEffect('dual-rumble', { duration: ms, strongMagnitude: s, weakMagnitude: w }); if (p && p.catch) p.catch(() => {}); } catch { /* this one can't vibrate */ } };
  const stick = (x, y, dead) => { const l = Math.hypot(x, y); if (!(l > dead)) return [0, 0]; const m = Math.min(1, (l - dead) / (.96 - dead)); return [x / l * m, y / l * m]; };

  // ---------- menus ----------
  const seen = (e) => e.getClientRects().length > 0 && !e.disabled && getComputedStyle(e).visibility !== 'hidden';
  const box = () => !$('end').hidden ? $('end') : !$('pause').hidden ? $('pause') : !$('menu').hidden ? $('menu') : null;
  const list = (b) => { const l = [...b.querySelectorAll('button,select,input')].filter(seen), a = $('arcadeLink'); if (b.id === 'menu' && seen(a)) l.push(a); return l; };
  const tag = (e) => e.id || `${e.parentElement.id}|${e.dataset.id || e.dataset.t || e.dataset.k || e.dataset.m || e.textContent}`;
  function mark(e, scroll) { if (sel && sel !== e) sel.classList.remove('padsel'); sel = e; if (!e) return; e.classList.add('padsel'); sig = tag(e); if (scroll) e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  function keep(l, key) { // the menus redraw themselves, so find the same button again
    if (key !== layer) { layer = key; const sec = l.filter((e) => e.closest('section') || !e.closest('#menu')); mark(sec.find((e) => e.id === 'joinGo') ? sec.find((e) => e.closest('#padKeys')) || sec[0] : sec.find((e) => e.classList.contains('big')) || sec.find((e) => e.classList.contains('on')) || sec[0] || l[0] || null, true); at = l.indexOf(sel); return; }
    if (!sel || !l.includes(sel)) mark(l.find((e) => tag(e) === sig) || l[clamp(at, 0, l.length - 1)] || null, true); else if (!sel.classList.contains('padsel')) sel.classList.add('padsel'); at = l.indexOf(sel);
  }
  function go(l, dx, dy) {
    if (!sel) return; if (dx && sel.type === 'range') { const lo = +sel.min, hi = +sel.max, st = +sel.step || 1, j = Math.max(st, Math.round((hi - lo) / 20 / st) * st); sel.value = clamp(+sel.value + dx * j, lo, hi); sel.dispatchEvent(new Event('input', { bubbles: true })); return; }
    const a = sel.getBoundingClientRect(), home = sel.closest('section,nav,.card'); let best = null, bs = 1e9;
    for (const e of l) { if (e === sel) continue; const b = e.getBoundingClientRect(), gx = Math.max(0, b.left - a.right, a.left - b.right), gy = Math.max(0, b.top - a.bottom, a.top - b.bottom), mx = (b.left + b.right - a.left - a.right) / 2, my = (b.top + b.bottom - a.top - a.bottom) / 2; if (dx ? mx * dx < 4 || gy > 4 : my * dy < 4 || gy + 6 < Math.min(a.height, b.height) * -.5 || (gy === 0 && Math.abs(my) < Math.min(a.height, b.height) * .6)) continue; const s = dx ? gx + Math.abs(my) * 2 : gy * 1.5 + gx * 2 + Math.abs(mx) * .12 + (e.closest('section,nav,.card') === home ? 0 : 5000); if (s < bs) { bs = s; best = e; } }
    if (best) { mark(best, true); at = l.indexOf(best); G.tick(); }
  }
  function press() {
    const e = sel; if (!e) return; if (e.tagName === 'SELECT') { e.selectedIndex = (e.selectedIndex + 1) % e.options.length; e.dispatchEvent(new Event('change', { bubbles: true })); G.tick(); return; }
    if (e.tagName === 'INPUT' && e.type !== 'checkbox') { if (e.type !== 'range') e.focus(); return; } e.click(); if (document.activeElement && document.activeElement.id === 'codeIn') document.activeElement.blur();
  }
  function tabs(d) { const l = [...$('tabs').children].filter(seen); if ($('menu').hidden || !l.length || !$('pause').hidden) return; const i = l.findIndex((b) => b.classList.contains('on')); l[((i < 0 ? 0 : i) + d + l.length) % l.length].click(); }
  function menu(hit, ax, ay, sy, dt) {
    const b = box(); if (!b || !G.ready()) return; const l = list(b); keep(l, b.id + '|' + (b.id === 'menu' ? [...b.querySelectorAll('section')].filter((s) => !s.hidden).map((s) => s.id + ($('joinBox').hidden ? '' : 'j')).join() : ''));
    const D = held[LEFT] || ax < -.55 ? 'l' : held[RIGHT] || ax > .55 ? 'r' : held[UP] || ay < -.55 ? 'u' : held[DOWN] || ay > .55 ? 'd' : ''; navT -= dt; if (D !== navD) { navD = D; navT = 0; if (D) { navT = .36; go(l, D === 'l' ? -1 : D === 'r' ? 1 : 0, D === 'u' ? -1 : D === 'd' ? 1 : 0); } } else if (D && navT <= 0) { navT = .11; go(l, D === 'l' ? -1 : D === 'r' ? 1 : 0, D === 'u' ? -1 : D === 'd' ? 1 : 0); }
    if (Math.abs(sy) > .2) { const s = b.querySelector('section:not([hidden])'); if (s) s.scrollTop += sy * dt * 900; }
    if (hit(A)) { press(); return; } if (hit(LB)) tabs(-1); if (hit(RB)) tabs(1);
    if (hit(START) && b.id === 'pause') { G.resume(); return; } if (hit(B) || (hit(START) && b.id === 'menu' && G.inMatch())) { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); if (b.id === 'pause') G.resume(); else if (b.id === 'menu') { const p = $('tabs').children[0]; if (G.inMatch() || !p.classList.contains('on')) p.click(); } }
  }

  // ---------- playing ----------
  function play(hit, off, lx, ly, rx, ry, dt) {
    const c = G.cam, me = G.me(); if (hit(START)) { rest(); G.pause(); return; } if (hit(BACK)) G.scores(true); if (off(BACK)) G.scores(false);
    if (!me || !me.alive || G.typing()) { P.mx = P.my = 0; P.shift = P.jump = sprint = false; if (off(RT)) G.fire(false); if (off(LT) && G.holdAim()) G.aim(false); bT = 0; return; }
    P.mx = lx; P.my = -ly; const scoped = c.ads > .2;
    // turning: gentle near the middle, full speed at the edge, and slower the further you zoom in
    const l = Math.hypot(rx, ry); if (l) { const k = Math.pow(l, .9) * 3.3 * G.save.pad * (c.ads > .5 ? G.save.scope / c.zoom * 1.15 : 1) * dt; c.yaw = wrap(c.yaw - rx * k); c.pitch = clamp(c.pitch - ry * k * .8 * (G.save.padInv ? -1 : 1), -1.45, 1.45); }
    if (hit(LT)) G.aim(G.holdAim() ? true : !c.aimOn); if (off(LT) && G.holdAim()) G.aim(false); if (hit(RT)) G.fire(true); if (off(RT)) G.fire(false);
    if (hit(L3) && !scoped) sprint = !sprint; if (scoped || P.my < .4) sprint = false; P.shift = scoped ? !!(held[L3] || held[LB]) : sprint;
    if (hit(A)) P.jump = true; if (off(A)) P.jump = false; if (hit(X)) G.reload(); if (hit(Y)) G.swap(); if (hit(RB)) G.slash(); if (hit(LB) && !scoped) G.ping(); if (hit(R3)) me.st = me.st === 2 ? 0 : 2;
    if (hit(B)) { bT = 1e-6; bDone = false; } if (bT && held[B]) { bT += dt; if (bT > .28 && !bDone) { bDone = true; me.st = me.st === 2 ? 0 : 2; } } if (off(B) && bT) { if (!bDone) me.st = me.st === 1 ? 0 : 1; bT = 0; }
    zT -= dt; if (c.ads > .3) { const z = held[UP] ? 1 : held[DOWN] ? -1 : 0; if (z && (hit(UP) || hit(DOWN) || zT <= 0)) { zT = hit(UP) || hit(DOWN) ? .28 : .09; G.zoom(z > 0 ? 1.2 : 1 / 1.2); } } else { if (hit(UP)) G.reward(); if (hit(DOWN)) G.third(); }
    if (hit(LEFT)) G.map(); if (hit(RIGHT)) G.next();
  }
  P.poll = (dt) => {
    let all = []; try { all = [...(navigator.getGamepads ? navigator.getGamepads() : [])].filter((p) => p && p.connected && p.buttons.length > 9); } catch { /* not allowed here */ }
    const busy = (p) => p.buttons.some((b) => b.pressed || b.value > .5) || p.axes.slice(0, 4).some((a) => Math.abs(a) > .5); const use = all.find((p) => cur && p.index === cur.index && (P.on || busy(p))) || all.find(busy);
    if (!use) { if (P.on && cur && !all.some((p) => p.index === cur.index)) { G.lost(); mode(false); cur = null; prev = []; } return; }
    const swap = !cur || cur.index !== use.index; cur = use; if (swap) { P.kind = kindOf(use.id); prev = []; }
    const now = Array.from({ length: 16 }, (_, i) => { const b = use.buttons[i]; if (!b) return false; return i === LT || i === RT ? (b.value > (prev[i] ? .25 : .45) || (b.pressed && !b.value)) : b.pressed; }), hit = (i) => now[i] && !prev[i], off = (i) => !now[i] && prev[i];
    if (!P.on) { if (!busy(use)) { prev = now; return; } mode(true); legend(); G.found(use.id); } else if (swap) { legend(); G.labels(); }
    held = now; const [lx, ly] = stick(use.axes[0] || 0, use.axes[1] || 0, .16), [rx, ry] = stick(use.axes[2] || 0, use.axes[3] || 0, .13);
    if (G.playing()) { play(hit, off, lx, ly, rx, ry, dt); layer = ''; if (sel) mark(null); } else { P.mx = P.my = 0; P.shift = P.jump = false; if (off(BACK)) G.scores(false); menu(hit, lx, ly, ry, dt); } prev = now;
  };
  // touching the mouse, keyboard or screen puts the normal prompts back
  addEventListener('mousemove', (e) => { if (P.on && Math.hypot(e.movementX, e.movementY) > 3) mode(false); }); addEventListener('keydown', () => { if (P.on) mode(false); }); addEventListener('pointerdown', () => { if (P.on) mode(false); }, true);
  P.mark = mark; legend(); return P;
}
