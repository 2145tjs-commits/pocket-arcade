// ---------- the lock (website only; the Chrome extension opens straight away) ----------
// A puzzle page: four puzzles, each answer is one digit of the code. Typing the code anywhere opens the arcade.
// Only SHA-256 hashes of the answers and the code are kept here, so reading this file won't give them away.
(function lockScreen() {
  const HASH = '41332273b0913dad65df2ba070dd6406dacff6636e0eccfa267e8d35a6ba6209', KEY = 'pa-unlocked';
  const open = () => { document.documentElement.classList.add('open'); const p = document.getElementById('puzzle'); if (p) p.remove(); };
  try { localStorage.removeItem(KEY); sessionStorage.removeItem(KEY); } catch { /* storage off */ }
  if (!/^https?:$/.test(location.protocol)) { open(); return; }
  const sha = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const WORDS = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
  const PUZZLES = [
    { q: "I'm the only even prime number. What am I?", hint: 'A prime can only be divided by 1 and itself.', h: 'd4735e3a265e16eee03f59718b9b5d03019c07d8b6c51f90da3a666eec13ab35' },
    { q: 'Every letter of this word was moved 3 places forward in the alphabet: <b class="mono">RQH</b>. What number is it?', hint: 'Move each letter 3 places back: R → O.', h: '6b86b273ff34fce19d6b804eff5a3f5747ada4eaa22f1d49c01e52ddb7875b4b' },
    { q: 'What comes next? <b class="mono">64 · 32 · 16 · 8 · ?</b>', hint: 'Each number is half of the one before.', h: '4b227777d4dd1fc61c6f884f48641d02b4d121d3fd328cb08b5531fcacdabf8a' },
    { q: 'Decode this signal: <b class="mono big">• • • • •</b>', hint: 'It is Morse code for a number.', h: 'ef2d127de37b942baad06145e54b0c619a1f22327b2ebbcfbec78f5564afe39d' },
  ];
  let typed = '';
  const tryCode = async (k) => { typed = (typed + k).slice(-12); for (let n = 1; n <= typed.length; n++) if (await sha(typed.slice(-n)) === HASH) { typed = ''; open(); return true; } return false; };
  for (const t of ['keydown', 'keyup', 'keypress']) addEventListener(t, async (e) => {
    if (document.documentElement.classList.contains('open')) return;
    e.stopImmediatePropagation(); // the arcade menu's own keys don't react while it's locked
    const inField = e.target && e.target.tagName === 'INPUT';
    if (!inField) e.preventDefault();
    if (t === 'keydown' && e.key.length === 1 && !inField) tryCode(e.key);
  }, true);
  const build = () => {
    const box = document.createElement('div'); box.id = 'puzzle';
    box.innerHTML = `<main class="pz"><h1>Four puzzles. Four digits.</h1><p class="pzSub">Each answer is one digit. Solve them in order to get the code, then type it anywhere on this page.</p>
      <ol class="pzList">${PUZZLES.map((p, i) => `<li class="pzCard" data-i="${i}"><div class="pzNum">${i + 1}</div><div class="pzBody"><p class="pzQ">${p.q}</p>
        <form class="pzRow" autocomplete="off"><input type="text" placeholder="Your answer" maxlength="12"><button>Check</button><button type="button" class="pzHintBtn">Hint</button></form>
        <p class="pzHint" hidden>${p.hint}</p><p class="pzBad"></p></div><div class="pzDigit"></div></li>`).join('')}</ol>
      <div class="pzCode"><span>Code</span>${PUZZLES.map(() => '<b class="pzSlot">?</b>').join('')}</div></main>`;
    document.body.appendChild(box);
    box.querySelectorAll('.pzCard').forEach((card) => {
      const i = +card.dataset.i, f = card.querySelector('form'), inp = card.querySelector('input'), bad = card.querySelector('.pzBad');
      card.querySelector('.pzHintBtn').onclick = () => { card.querySelector('.pzHint').hidden = false; };
      f.onsubmit = async (e) => {
        e.preventDefault();
        let v = inp.value.trim().toLowerCase(); if (v in WORDS) v = String(WORDS[v]);
        if (/^\d$/.test(v) && await sha(v) === PUZZLES[i].h) {
          card.classList.add('done'); card.querySelector('.pzDigit').textContent = v; box.querySelectorAll('.pzSlot')[i].textContent = v; box.querySelectorAll('.pzSlot')[i].classList.add('got');
          inp.disabled = true; bad.textContent = '';
          const next = box.querySelector('.pzCard:not(.done) input'); if (next) next.focus(); else { inp.blur(); box.querySelector('.pzCode').classList.add('all'); }
        } else { bad.textContent = 'Not quite. Try again.'; card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake'); }
      };
    });
  };
  if (document.body) build(); else document.addEventListener('DOMContentLoaded', build);
})();

// extension pages use chrome.runtime.getURL; on the website a plain relative path works
const aurl = (p) => { try { return chrome.runtime.getURL(p); } catch { return p; } };
// Pocket Arcade launcher: shared by the toolbar popup and the full-tab arcade page.
const GAMES = [
  { id: 'stormfall', ver: '2.0', name: 'Stormfall', tag: '3D battle royale', blurb: 'Skydive onto a hilly island, loot chests, build forts and be the last one standing. Play online with friends.', color: '#8a5cff', badges: ['3D', 'Online', 'Building'] },
  { id: 'neon-bay-3d', ver: '4.2', name: 'Neon Bay 3D', tag: 'Open-world city', blurb: 'Cruise a neon beach city with missions, cars, bikes, shops to rob, an armory, a garage and the bay all around.', color: '#ff4fd8', badges: ['3D', 'Story', 'Cars'] },
  { id: 'nitro-pitch', ver: '2.6', name: 'Nitro Pitch', tag: '3D car soccer', blurb: 'Drive the walls, flip, aerial and boost to smash a giant ball into the goal. 1v1, 2v2, 3v3, split screen and free play.', color: '#3fa9ff', badges: ['3D', 'Sports', 'Aerials'] },
  { id: 'nitro-pitch-mini', ver: '1.5', name: 'Nitro Pitch Mini', tag: 'Top-down car soccer', blurb: 'Steer toward your pointer and boost. Hoops, hockey and power-up modes, a garage and online play.', color: '#ffb733', badges: ['2D', 'Online', 'Modes'] },
  { id: 'pocket-rumble', ver: '1.1', name: 'Pocket Rumble', tag: 'Hero brawler', blurb: 'Pick a hero and brawl in gem grab or showdown across six maps against bots you can tune.', color: '#5fd35f', badges: ['2D', 'Heroes'] },
  { id: 'odd-one-out', ver: '1.1', name: 'Odd One Out', tag: 'Social deduction', blurb: 'Do your tasks and watch your back: one of you is secretly taking the crew out. Call meetings, vote, and pick from four maps. Solo with bots or online with a code.', color: '#e8433f', badges: ['2D', 'Online', 'New'] },
  { id: 'lucky-lane', ver: '1.1', name: 'Lucky Lane', tag: 'Casino lounge (play chips)', blurb: "Blackjack, slots, Plinko, dice and Texas Hold'em against five bots, with free play chips. No real money, nothing to buy, and free chips whenever you run low. Works on phones too.", color: '#f4c64e', badges: ['2D', 'Cards', 'Play chips'] },
  { id: 'lost-levels', ver: '4.7', name: 'Backrooms', tag: 'First-person horror', blurb: 'Lost in endless humming yellow rooms with something tall stalking the flickering lights. Follow the red arrows down through Level 0, 1, 2 and 3 to get out. Play alone or online.', color: '#d8c878', badges: ['3D', 'Horror', 'Story'] },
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
  // teal hexagons down both margins (full arcade page only), fading out toward the middle
  if (document.body.classList.contains('big')) {
    const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'); svg.setAttribute('class', 'hexfield'); svg.setAttribute('aria-hidden', 'true');
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const draw = () => {
      svg.innerHTML = ''; const W = innerWidth, H = Math.max(innerHeight, document.body.scrollHeight), R = 46, hw = Math.sqrt(3) * R;
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('width', W); svg.setAttribute('height', H); seed = 7;
      const side = Math.max(140, (W - 1080) / 2 + 60); // how far in from each edge the pattern reaches
      for (let row = -1; row * R * 1.5 < H + R; row++) for (let col = -1; col * hw < W + hw; col++) {
        const cx = col * hw + (row % 2 ? hw / 2 : 0), cy = row * R * 1.5, d = Math.min(cx, W - cx);
        const fade = 1 - Math.min(1, Math.max(0, d / side)); if (fade <= 0.02) continue;
        const v = rnd(); if (v < 0.25) continue; // leave gaps
        const pts = []; for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + k * Math.PI / 3, rr = R - 3; pts.push((cx + Math.cos(a) * rr).toFixed(1) + ',' + (cy + Math.sin(a) * rr).toFixed(1)); }
        const h = document.createElementNS(NS, 'polygon'); h.setAttribute('points', pts.join(' '));
        if (v < 0.55) { h.setAttribute('fill', 'none'); h.setAttribute('stroke', '#19c3b1'); h.setAttribute('stroke-width', '1.2'); h.setAttribute('opacity', (0.5 * fade).toFixed(2)); }
        else { const shade = ['#0c4a45', '#0f6b63', '#139a8c', '#19c3b1'][Math.floor(rnd() * 4)]; h.setAttribute('fill', shade); h.setAttribute('opacity', ((0.25 + 0.55 * rnd()) * fade).toFixed(2)); }
        svg.appendChild(h);
      }
    };
    draw(); addEventListener('resize', draw); document.body.prepend(svg);
  }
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
  let av = '9.4'; try { av = chrome.runtime.getManifest().version; } catch { /* outside the extension */ }
  document.querySelectorAll('.arcadeVer').forEach((el) => { el.textContent = 'v' + av; });
  const full = document.getElementById('openFull');
  if (full) full.addEventListener('click', () => { try { chrome.tabs.create({ url: aurl('arcade.html') }); window.close(); } catch { location.href = 'arcade.html'; } });
  const total = Object.values(stats).reduce((a, s) => a + (s.plays || 0), 0);
  const tc = document.getElementById('tokens');
  if (tc) tc.textContent = total;
});
