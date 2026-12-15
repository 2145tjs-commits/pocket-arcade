// If a game's code fails to load (a network blip, or the site in the middle of an update), reload the page once
// instead of leaving a menu whose buttons do nothing. A second failure within 30 seconds shows a message instead.
(() => {
  const KEY = 'arcade.reloadedAt';
  const show = (text, again) => {
    const go = () => {
      let d = document.getElementById('arcRecover');
      if (!d) {
        d = document.createElement('div'); d.id = 'arcRecover';
        d.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:2147483646;background:#101924f2;color:#e5f3ff;font:600 15px system-ui,sans-serif;padding:12px 18px;border-radius:12px;display:flex;gap:12px;align-items:center;box-shadow:0 6px 24px #0008';
        document.body.appendChild(d);
      }
      d.textContent = text;
      if (again) { const b = document.createElement('button'); b.textContent = 'Reload'; b.style.cssText = 'font:inherit;padding:6px 14px;border-radius:8px;border:0;background:#4aa8ff;color:#fff;cursor:pointer'; b.addEventListener('click', () => location.reload()); d.appendChild(b); }
    };
    if (document.body) go(); else addEventListener('DOMContentLoaded', go);
  };
  addEventListener('error', (e) => {
    const s = e.target;
    if (!(s instanceof HTMLScriptElement) || !s.src || new URL(s.src, location.href).origin !== location.origin) return;
    let last = 0; try { last = +sessionStorage.getItem(KEY) || 0; } catch { /* storage blocked */ }
    if (Date.now() - last > 30000) {
      try { sessionStorage.setItem(KEY, String(Date.now())); } catch { /* storage blocked */ }
      show('The game didn’t load. Trying again…');
      setTimeout(() => location.reload(), 1200);
    } else show('The game couldn’t load. Check your connection, then reload.', true);
  }, true);
})();
