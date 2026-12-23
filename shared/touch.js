// Touch controls for phones and tablets, shared by the arcade's games.
// A game sets window.TOUCH before loading this file:
//   { joy: true,                          a floating joystick on the left half that presses W/A/S/D
//     look: true,                         drag on the right half to look around (sends mouse movement)
//     aim: true,                          touch the right half to aim and fire (sends mouse position + left button)
//     buttons: [{ t: 'Jump', c: 'Space' }, ...],   round buttons bottom-right that press those keys while held
//     pause: 'Escape' }                   the key for the pause button (top-right)
// Touches that start on menus and buttons of the game itself are left alone, so menus still work with a tap.
(function () {
  const cfg = window.TOUCH || {};
  const forced = /[?&]touch=1/.test(location.search);
  const touchy = forced || (navigator.maxTouchPoints > 0 && matchMedia('(pointer: coarse)').matches);
  if (!touchy) return;
  window.__touchLook = !!cfg.look;
  window.__touch = true;

  const key = (type, code) => {
    const k = code.startsWith('Key') ? code.slice(3).toLowerCase() : code.startsWith('Digit') ? code.slice(5) : code === 'Space' ? ' ' : code;
    window.dispatchEvent(new KeyboardEvent(type, { code, key: k, bubbles: true, cancelable: true }));
  };
  const css = document.createElement('style');
  css.textContent = `
    html, body { touch-action: none; overscroll-behavior: none; -webkit-user-select: none; user-select: none; }
    .tc-layer { position: fixed; inset: 0; pointer-events: none; z-index: 2147483000; font-family: system-ui, sans-serif; }
    .tc-btns { position: absolute; right: max(16px, env(safe-area-inset-right)); bottom: max(18px, env(safe-area-inset-bottom)); display: grid; grid-template-columns: repeat(3, 64px); gap: 12px; direction: rtl; }
    .tc-b { pointer-events: auto; width: 64px; height: 64px; border-radius: 50%; display: flex; align-items: center; justify-content: center; direction: ltr;
      font: 700 12px system-ui, sans-serif; letter-spacing: .02em; color: #fff; background: rgba(10, 20, 22, .45); border: 2px solid rgba(25, 195, 177, .65); backdrop-filter: blur(4px); text-align: center; line-height: 1.1; }
    .tc-b.big { width: 76px; height: 76px; font-size: 14px; }
    .tc-b.on { background: rgba(25, 195, 177, .55); border-color: #fff; }
    .tc-pause { position: absolute; top: max(12px, env(safe-area-inset-top)); right: max(12px, env(safe-area-inset-right)); width: 44px; height: 44px; font-size: 18px; }
    .tc-joy { position: absolute; width: 120px; height: 120px; margin: -60px 0 0 -60px; border-radius: 50%; border: 2px solid rgba(255, 255, 255, .35); background: rgba(0, 0, 0, .2); display: none; }
    .tc-joy i { position: absolute; left: 50%; top: 50%; width: 52px; height: 52px; margin: -26px 0 0 -26px; border-radius: 50%; background: rgba(25, 195, 177, .7); }
    .tc-layer.menu .tc-b { display: none; } /* a menu is open: keep out of its way */
    html.tc-play #arc-visual { display: none; }
    .tc-hint { position: absolute; left: 50%; bottom: 10px; transform: translateX(-50%); font-size: 11px; color: rgba(255, 255, 255, .55); }`;
  document.head.appendChild(css);
  const layer = document.createElement('div'); layer.className = 'tc-layer';
  const joy = document.createElement('div'); joy.className = 'tc-joy'; joy.appendChild(document.createElement('i')); layer.appendChild(joy);
  const btnBox = document.createElement('div'); btnBox.className = 'tc-btns'; layer.appendChild(btnBox);
  const mk = (label, code, cls) => {
    const b = document.createElement('div'); b.className = 'tc-b ' + (cls || ''); b.textContent = label;
    b.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); b.classList.add('on'); key('keydown', code); }, { passive: false });
    const up = (e) => { e.preventDefault(); b.classList.remove('on'); key('keyup', code); };
    b.addEventListener('touchend', up, { passive: false }); b.addEventListener('touchcancel', up, { passive: false });
    return b;
  };
  (cfg.buttons || []).forEach((b, i) => btnBox.appendChild(mk(b.t, b.c, i === 0 ? 'big' : '')));
  layer.appendChild(mk('II', cfg.pause || 'Escape', 'tc-pause'));
  const add = () => document.body.appendChild(layer);
  if (document.body) add(); else addEventListener('DOMContentLoaded', add);

  // While one of the game's own menus covers the middle of the screen, hide the round buttons (and any held stick).
  // During play, hide the Graphics button instead: it would sit under them.
  const inMenu = () => { const el = document.elementFromPoint(innerWidth / 2, innerHeight / 2); return !!el && !isGameSurface(el) && !layer.contains(el); };
  let menu = null;
  setInterval(() => { const m = inMenu(); if (m === menu) return; menu = m; layer.classList.toggle('menu', m); document.documentElement.classList.toggle('tc-play', !m); if (m) { setDirs(0, 0); joy.style.display = 'none'; roles.clear(); } }, 200);

  // which touch is doing what
  const roles = new Map(); // touch id -> { kind, x0, y0, x, y }
  let held = new Set();
  const setDirs = (dx, dy) => {
    const want = new Set(), dead = 14;
    if (dy < -dead) want.add('KeyW'); if (dy > dead) want.add('KeyS'); if (dx < -dead) want.add('KeyA'); if (dx > dead) want.add('KeyD');
    for (const c of held) if (!want.has(c)) key('keyup', c);
    for (const c of want) if (!held.has(c)) key('keydown', c);
    held = want;
  };
  const isGameSurface = (el) => el && (el.tagName === 'CANVAS' || el === document.body || el === document.documentElement);
  const view = () => document.getElementById('view') || document.querySelector('canvas');
  const mouse = (type, x, y, extra = {}) => {
    const t = type === 'mousedown' ? (view() || window) : window;
    t.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, button: 0, buttons: type === 'mouseup' ? 0 : 1, bubbles: true, cancelable: true, ...extra }));
  };
  addEventListener('touchstart', (e) => {
    for (const t of e.changedTouches) {
      if (!isGameSurface(t.target)) continue; // menus, the game's own buttons: let the tap through
      const left = t.clientX < innerWidth * 0.45;
      if (left && cfg.joy && ![...roles.values()].some((r) => r.kind === 'joy')) {
        roles.set(t.identifier, { kind: 'joy', x0: t.clientX, y0: t.clientY });
        joy.style.display = 'block'; joy.style.left = t.clientX + 'px'; joy.style.top = t.clientY + 'px'; joy.firstChild.style.transform = '';
        e.preventDefault();
      } else if (!left && cfg.look) {
        roles.set(t.identifier, { kind: 'look', x: t.clientX, y: t.clientY }); e.preventDefault();
      } else if (cfg.aim) {
        roles.set(t.identifier, { kind: 'aim' }); mouse('mousemove', t.clientX, t.clientY); mouse('mousedown', t.clientX, t.clientY); e.preventDefault();
      }
    }
  }, { passive: false, capture: true });
  addEventListener('touchmove', (e) => {
    for (const t of e.changedTouches) {
      const r = roles.get(t.identifier); if (!r) continue;
      e.preventDefault();
      if (r.kind === 'joy') {
        let dx = t.clientX - r.x0, dy = t.clientY - r.y0; const l = Math.hypot(dx, dy), m = 50; if (l > m) { dx *= m / l; dy *= m / l; }
        joy.firstChild.style.transform = `translate(${dx}px, ${dy}px)`; setDirs(dx, dy);
      } else if (r.kind === 'look') {
        const mx = (t.clientX - r.x) * 2.2, my = (t.clientY - r.y) * 2.2; r.x = t.clientX; r.y = t.clientY;
        window.dispatchEvent(new MouseEvent('mousemove', { clientX: t.clientX, clientY: t.clientY, movementX: mx, movementY: my, bubbles: true }));
      } else if (r.kind === 'aim') mouse('mousemove', t.clientX, t.clientY);
    }
  }, { passive: false, capture: true });
  const end = (e) => {
    for (const t of e.changedTouches) {
      const r = roles.get(t.identifier); if (!r) continue; roles.delete(t.identifier);
      if (r.kind === 'joy') { setDirs(0, 0); joy.style.display = 'none'; }
      if (r.kind === 'aim') mouse('mouseup', t.clientX, t.clientY);
    }
  };
  addEventListener('touchend', end, { capture: true }); addEventListener('touchcancel', end, { capture: true });
})();
