// extension pages use chrome.runtime.getURL; on the website a plain relative path works
const aurl = (p) => { try { return chrome.runtime.getURL(p); } catch { return p; } };
// Pocket Arcade launcher: shared by the toolbar popup and the full-tab arcade page.
const GAMES = [
  { id: 'stormfall', ver: '1.6', name: 'Stormfall', tag: '3D battle royale', blurb: 'Skydive onto a hilly island, loot chests, build forts and be the last one standing. Play online with friends.', color: '#8a5cff', badges: ['3D', 'Online', 'Building'] },
  { id: 'neon-bay-3d', ver: '3.2', name: 'Neon Bay 3D', tag: 'Open-world city', blurb: 'Cruise a neon beach city with missions, cars, bikes, shops to rob, an armory, a garage and the bay all around.', color: '#ff4fd8', badges: ['3D', 'Story', 'Cars'] },
  { id: 'nitro-pitch', ver: '2.2', name: 'Nitro Pitch', tag: '3D car soccer', blurb: 'Drive the walls, flip, aerial and boost to smash a giant ball into the goal. 1v1, 2v2, 3v3, split screen and free play.', color: '#3fa9ff', badges: ['3D', 'Sports', 'Aerials'] },
  { id: 'nitro-pitch-mini', ver: '1.5', name: 'Nitro Pitch Mini', tag: 'Top-down car soccer', blurb: 'Steer toward your pointer and boost. Hoops, hockey and power-up modes, a garage and online play.', color: '#ffb733', badges: ['2D', 'Online', 'Modes'] },
  { id: 'pocket-rumble', ver: '1.1', name: 'Pocket Rumble', tag: 'Hero brawler', blurb: 'Pick a hero and brawl in gem grab or showdown across six maps against bots you can tune.', color: '#5fd35f', badges: ['2D', 'Heroes'] },
  { id: 'odd-one-out', ver: '1.0', name: 'Odd One Out', tag: 'Social deduction', blurb: 'Do your tasks and watch your back: one of you is secretly taking the crew out. Call meetings, vote, and pick from four maps. Solo with bots or online with a code.', color: '#e8433f', badges: ['2D', 'Online', 'New'] },
  { id: 'lost-levels', ver: '4.0', name: 'Lost Levels', tag: 'First-person horror', blurb: 'Lost in endless humming yellow rooms. Follow the red arrows through four levels, past something tall that stalks the flickering lights, to the Poolrooms and the giant in the deep.', color: '#d8c878', badges: ['3D', 'Horror', 'Story'] },
  { id: 'neon-bay-nights', ver: '1.0', name: 'Neon Bay Nights', tag: 'Classic top-down city', blurb: 'The original 2D Neon Bay: drive, explore and cause trouble from above.', color: '#22d3ee', badges: ['2D', 'Classic'] },
];
const STATS_KEY = 'pocket-arcade';
const stats = (() => { try { return JSON.parse(localStorage.getItem(STATS_KEY) || '{}'); } catch { return {}; } })();
const saveStats = () => { try { localStorage.setItem(STATS_KEY, JSON.stringify(stats)); } catch { /* storage blocked */ } };

function launch(game) {
  stats[game.id] = { plays: (stats[game.id]?.plays || 0) + 1, last: Date.now() };
  saveStats();
  const url = aurl(`games/${game.id}/game.html`);
  if (document.body.classList.contains('popup')) { playInPopup(game); return; }
  setTimeout(() => {
    try { chrome.tabs.create({ url }); if (document.body.classList.contains('popup')) window.close(); }
    catch { location.href = url; }
  }, 0);
}

function ago(t) {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 2) return 'just now'; if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60); if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24); return d === 1 ? 'yesterday' : `${d} days ago`;
}
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function render(root) {
  root.innerHTML = '';
  GAMES.forEach((g, i) => {
    const li = document.createElement('li'), row = document.createElement('button');
    row.className = 'row'; row.style.setProperty('--c', g.color); row.dataset.i = i;
    const st = stats[g.id];
    row.innerHTML = `<img src="games/${g.id}/icons/icon128.png" alt=""><span><span class="name">${esc(g.name)}</span><span class="tag">${esc(g.tag)}</span></span>
      <span class="side">${st ? `played ${ago(st.last)}` : ''}</span>`;
    row.addEventListener('mouseenter', () => select(i, true));
    row.addEventListener('focus', () => select(i, true));
    row.addEventListener('click', () => launch(g));
    li.appendChild(row); root.appendChild(li);
  });
}
function showDetail(g) {
  const d = document.getElementById('detail'); if (!d) return;
  const st = stats[g.id];
  d.style.setProperty('--c', g.color);
  d.innerHTML = `<img src="games/${g.id}/icons/icon128.png" alt="">
    <h2>${esc(g.name)}</h2><p class="tag">${esc(g.tag)}</p>
    <p class="blurb">${esc(g.blurb)}</p>
    <dl><dt>Type</dt><dd>${g.badges.map(esc).join(', ')}</dd><dt>Version</dt><dd>${esc(g.ver)}</dd>
    <dt>Played</dt><dd>${st ? `${st.plays} time${st.plays === 1 ? '' : 's'}, last ${ago(st.last)}` : 'not yet'}</dd></dl>
    <button class="play">Play ${esc(g.name)} <kbd>Enter</kbd></button>`;
  d.querySelector('.play').onclick = () => launch(g);
}

// play right inside the toolbar popup (Chrome lets a popup grow to 800 x 600)
let playing = null;
function playInPopup(game) {
  playing = game;
  const url = aurl(`games/${game.id}/game.html`);
  document.body.classList.add('playing');
  document.getElementById('playerTitle').textContent = game.name;
  document.getElementById('playerTitle').style.color = game.color;
  const f = document.getElementById('playerFrame');
  f.src = url; f.focus();
  f.addEventListener('load', () => { try { f.contentWindow.focus(); } catch { /* not ready */ } }, { once: true });
}
function stopPlaying() {
  playing = null;
  const f = document.getElementById('playerFrame'); f.src = 'about:blank';
  document.body.classList.remove('playing');
  select(sel);
}

let sel = 0;
function select(i) {
  const rows = [...document.querySelectorAll('.row')];
  if (!rows.length) return;
  sel = (i + rows.length) % rows.length;
  rows.forEach((c, k) => c.classList.toggle('sel', k === sel));
  showDetail(GAMES[sel]);
}

document.addEventListener('DOMContentLoaded', () => {
  // a few soap bubbles drifting up behind everything
  const bub = document.createElement('div'); bub.className = 'bubbles';
  const nB = document.body.classList.contains('popup') ? 5 : 14;
  for (let k = 0; k < nB; k++) {
    const i = document.createElement('i'), sz = 14 + Math.random() * 52;
    i.style.cssText = `left:${Math.random() * 100}%;width:${sz}px;height:${sz}px;animation-duration:${14 + Math.random() * 18}s;animation-delay:${-Math.random() * 30}s;--dx:${(Math.random() - 0.5) * 160}px`;
    bub.appendChild(i);
  }
  document.body.prepend(bub);
  render(document.getElementById('grid'));
  const recent = [...GAMES].sort((a, b) => (stats[b.id]?.last || 0) - (stats[a.id]?.last || 0))[0];
  select(stats[recent.id] ? GAMES.indexOf(recent) : 0);
  const gc = document.getElementById('gameCount'); if (gc) gc.textContent = GAMES.length;
  addEventListener('keydown', (e) => {
    if (playing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { select(sel + 1); document.querySelectorAll('.row')[sel].scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { select(sel - 1); document.querySelectorAll('.row')[sel].scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); launch(GAMES[sel]); }
    else return;
    e.preventDefault();
  });
  const back = document.getElementById('playerBack');
  if (back) back.addEventListener('click', stopPlaying);
  const tab = document.getElementById('playerTab');
  if (tab) tab.addEventListener('click', () => { if (!playing) return; chrome.tabs.create({ url: aurl(`games/${playing.id}/game.html`) }); window.close(); });
  let av = '6.3'; try { av = chrome.runtime.getManifest().version; } catch { /* outside the extension */ }
  document.querySelectorAll('.arcadeVer').forEach((el) => { el.textContent = 'v' + av; });
  const full = document.getElementById('openFull');
  if (full) full.addEventListener('click', () => { try { chrome.tabs.create({ url: aurl('arcade.html') }); window.close(); } catch { location.href = 'arcade.html'; } });
  const total = Object.values(stats).reduce((a, s) => a + (s.plays || 0), 0);
  const tc = document.getElementById('tokens');
  if (tc) tc.textContent = total;
});
