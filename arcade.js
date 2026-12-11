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
  { id: 'lost-levels', ver: '3.5', name: 'Lost Levels', tag: 'First-person horror', blurb: 'Lost in endless humming yellow rooms. Follow the red arrows through four levels, past something tall that stalks the flickering lights, to the Poolrooms and the giant in the deep.', color: '#d8c878', badges: ['3D', 'Horror', 'Story'] },
  { id: 'neon-bay-nights', ver: '1.0', name: 'Neon Bay Nights', tag: 'Classic top-down city', blurb: 'The original 2D Neon Bay: drive, explore and cause trouble from above.', color: '#22d3ee', badges: ['2D', 'Classic'] },
];
const STATS_KEY = 'pocket-arcade';
const stats = (() => { try { return JSON.parse(localStorage.getItem(STATS_KEY) || '{}'); } catch { return {}; } })();
const saveStats = () => { try { localStorage.setItem(STATS_KEY, JSON.stringify(stats)); } catch { /* storage blocked */ } };

let AC = null;
function blip(f, d = 0.06, type = 'square', v = 0.05) {
  try {
    AC = AC || new AudioContext();
    const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime;
    o.type = type; o.frequency.setValueAtTime(f, t); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + d);
    o.connect(g).connect(AC.destination); o.start(t); o.stop(t + d + 0.02);
  } catch { /* audio not ready */ }
}

function launch(game) {
  stats[game.id] = { plays: (stats[game.id]?.plays || 0) + 1, last: Date.now() };
  saveStats();
  [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => blip(f, 0.09, 'square', 0.06), i * 55));
  const url = aurl(`games/${game.id}/game.html`);
  if (document.body.classList.contains('popup')) { setTimeout(() => playInPopup(game), 180); return; }
  setTimeout(() => {
    try { chrome.tabs.create({ url }); if (document.body.classList.contains('popup')) window.close(); }
    catch { location.href = url; }
  }, 230);
}

function render(root, big) {
  const order = [...GAMES].sort((a, b) => (stats[b.id]?.last || 0) - (stats[a.id]?.last || 0));
  const lastId = order[0] && stats[order[0].id] ? order[0].id : null;
  root.innerHTML = '';
  GAMES.forEach((g, i) => {
    const card = document.createElement('button');
    card.className = 'card'; card.style.setProperty('--c', g.color); card.dataset.i = i;
    const plays = stats[g.id]?.plays || 0;
    card.innerHTML = `
      <div class="art"><img src="games/${g.id}/icons/icon128.png" alt=""></div>
      <div class="info">
        <div class="name">${g.name} <span class="ver">v${g.ver}</span></div>
        <div class="tag">${g.tag}</div>
        ${big ? `<p class="blurb">${g.blurb}</p>` : ''}
        <div class="badges">${g.badges.map((b) => `<span>${b}</span>`).join('')}${g.id === lastId ? '<span class="last">Last played</span>' : ''}</div>
        ${big ? `<div class="plays">${plays ? `Played ${plays} time${plays === 1 ? '' : 's'}` : 'Not played yet'}</div>` : ''}
      </div>
      <div class="go">▶</div>`;
    card.addEventListener('mouseenter', () => select(i));
    card.addEventListener('focus', () => select(i, true));
    card.addEventListener('click', () => launch(g));
    root.appendChild(card);
  });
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
  select(sel, true);
}

let sel = 0, cols = 2;
function select(i, quiet) {
  const cards = [...document.querySelectorAll('.card')];
  if (!cards.length) return;
  sel = (i + cards.length) % cards.length;
  cards.forEach((c, k) => c.classList.toggle('sel', k === sel));
  if (!quiet) blip(880 + sel * 60, 0.04, 'square', 0.03);
  const s = document.getElementById('screenTitle');
  if (s) s.textContent = GAMES[sel].name.toUpperCase();
}

document.addEventListener('DOMContentLoaded', () => {
  const big = !document.body.classList.contains('popup');
  cols = big ? 3 : 2;
  render(document.getElementById('grid'), big);
  select(0, true);
  addEventListener('keydown', (e) => {
    if (playing) return;
    if (e.key === 'ArrowRight') select(sel + 1);
    else if (e.key === 'ArrowLeft') select(sel - 1);
    else if (e.key === 'ArrowDown') select(sel + cols);
    else if (e.key === 'ArrowUp') select(sel - cols);
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); launch(GAMES[sel]); }
    else return;
    e.preventDefault();
  });
  const back = document.getElementById('playerBack');
  if (back) back.addEventListener('click', stopPlaying);
  const tab = document.getElementById('playerTab');
  if (tab) tab.addEventListener('click', () => { if (!playing) return; chrome.tabs.create({ url: aurl(`games/${playing.id}/game.html`) }); window.close(); });
  let av = '5.6'; try { av = chrome.runtime.getManifest().version; } catch { /* outside the extension */ }
  document.querySelectorAll('.arcadeVer').forEach((el) => { el.textContent = 'v' + av; });
  const full = document.getElementById('openFull');
  if (full) full.addEventListener('click', () => { try { chrome.tabs.create({ url: aurl('arcade.html') }); window.close(); } catch { location.href = 'arcade.html'; } });
  const total = Object.values(stats).reduce((a, s) => a + (s.plays || 0), 0);
  const tc = document.getElementById('tokens');
  if (tc) tc.textContent = String(total).padStart(3, '0');
});
