// ---------- the lock (website only; the Chrome extension opens straight away) ----------
// Looks like a plain "Site down" page. G = puzzles (solve all four to get the code), O = straight to the code box.
// Both open a hacker terminal with matrix rain. Only SHA-256 hashes are kept here; each digit is XOR-hidden behind its answer.
(function lockScreen() {
  const HASH = '41332273b0913dad65df2ba070dd6406dacff6636e0eccfa267e8d35a6ba6209', KEY = 'pa-unlocked';
  const root = document.documentElement;
  try { localStorage.removeItem(KEY); sessionStorage.removeItem(KEY); } catch { /* storage off */ }
  if (!/^https?:$/.test(location.protocol)) { root.classList.add('open'); return; }
  const sha = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const shaBytes = async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const norm = (v) => v.toLowerCase().replace(/[^a-z0-9]/g, '');
  // One question (refreshed weekly). Answering it opens the code box; the code itself is never given away.
  const PUZZLES = [
    { q: "Minecraft&rsquo;s brand-new <b class=\"mono\">Deep Freeze</b> drop added icy caves and a chilly zombie variant that throws ice balls and freezes you when it hits. What is this new mob called?", a: [{"h":"1ddb9d47febe71a9addf98ba893defe24f5dbf28b1631d504795bb746af5d100"},{"h":"fbcb18c66727aadaf3892721959d7b6ed223c0915a898c282bbfffd700f39169"},{"h":"fc85196cb7eef91aba42db2201dafb9536092d8267611714a325b20a0f4da72f"},{"h":"51bfb235fd41e4b9a6b0cb3d6708891394f2ffc7de72c9cd0f4a7cad756ce893"},{"h":"566c5143e5ade0a19092eeb36cdb489520feb89729be9bac70602a921b6e03b0"},{"h":"2773fccc72f4207f26fe18e421c37231c5eccf459e0f1d13bd126a5e4d68a127"},{"h":"a3806b77ba48a37db50a1a65137c981dd75393e5081ed0cb36c9dc1c64ce2d41"},{"h":"576b06cc6d89d061d433b71ce174d2cc63e3037ea1fd9fbc79745723ae3009a5"}] },
  ];
  let box, term, mode = 'down', rain = null, busy = false, solvedCount = 0;
  // Phones have no G/O/Esc keys: an Enter button on the down page (touch screens only) and tappable hints in the terminal.
  const DOWN_HTML = '<div class="down"><h1>Site down</h1><p>Check back later.</p><button type="button" class="mEnter" data-k="o">Enter</button></div>';
  const hint = (k, label) => `<button type="button" class="hk" data-k="${k}">[${k === 'escape' ? 'Esc' : k.toUpperCase()}] ${label}</button>`;
  { const st = document.createElement('style');
    st.textContent = `#puzzle .mEnter{display:none;margin-top:22px;min-width:120px;min-height:44px;padding:10px 22px;border-radius:999px;border:1px solid currentColor;background:transparent;color:inherit;font:600 15px system-ui,sans-serif;opacity:.7;cursor:pointer}
      @media (pointer:coarse){#puzzle .mEnter{display:inline-block}}
      #puzzle .hk{font:inherit;color:inherit;background:none;border:0;padding:8px 6px;margin:0 4px 0 0;min-height:36px;cursor:pointer;text-decoration:underline dotted;text-underline-offset:3px}
      #puzzle .hk:hover,#puzzle .hk:focus-visible{color:#9dffb8}`;
    (document.head || document.documentElement).appendChild(st); }
  addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('#puzzle [data-k]'); if (!b || busy) return;
    e.preventDefault(); const k = b.dataset.k;
    if (k === 'escape') toDown();
    else if (k === 'g' && mode !== 'puzzles') { glitch(); showPuzzles(); }
    else if (k === 'o' && mode !== 'code') { glitch(); showCode(); }
  });
  let solved = false;

  // ---- matrix rain ----
  const startRain = () => {
    const c = document.createElement('canvas'); c.id = 'rain'; box.prepend(c);
    const g = c.getContext('2d'), CH = 'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワン0123456789ABCDEF<>/{}$#';
    const st = { speed: 1, fs: 16, drops: [], c };
    const size = () => { c.width = innerWidth; c.height = innerHeight; st.drops = Array.from({ length: Math.ceil(c.width / st.fs) }, () => Math.random() * -50); g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); };
    size(); addEventListener('resize', size);
    let last = 0;
    const tick = (t) => {
      if (!c.isConnected) return;
      requestAnimationFrame(tick);
      if (t - last < 33) return; last = t;
      g.fillStyle = 'rgba(0,0,0,0.075)'; g.fillRect(0, 0, c.width, c.height);
      g.font = `${st.fs}px ui-monospace, Consolas, monospace`;
      st.drops.forEach((y, i) => {
        const ch = CH[(Math.random() * CH.length) | 0], x = i * st.fs, py = y * st.fs;
        g.fillStyle = Math.random() < 0.06 ? '#e8ffe8' : (st.red ? '#ff3b3b' : '#22ff66'); g.fillText(ch, x, py);
        if (py > c.height && Math.random() > 0.975) st.drops[i] = 0; else st.drops[i] = y + st.speed * (0.6 + (i * 7919 % 10) / 20);
      });
    };
    requestAnimationFrame(tick);
    return st;
  };

  const typeOut = (el, text, ms = 14) => new Promise((res) => { el.textContent = ''; let i = 0; const t = setInterval(() => { el.textContent = text.slice(0, ++i); if (i >= text.length) { clearInterval(t); res(); } }, ms); });
  const glitch = (el = term) => { if (!el) return; el.classList.remove('glitch'); void el.offsetWidth; el.classList.add('glitch'); };
  const redFlash = () => { if (!rain) return; rain.red = true; glitch(); setTimeout(() => { rain.red = false; }, 450); };

  const enterHack = () => {
    if (mode === 'down') {
      box.innerHTML = '<div class="scan"></div><div class="term" id="term"></div>';
      root.classList.add('hackmode'); box.classList.add('hack');
      rain = startRain();
    }
    term = box.querySelector('#term');
    term.classList.remove('boot'); void term.offsetWidth; term.classList.add('boot');
  };

  const showCode = async () => {
    enterHack(); mode = 'code';
    const known = solved ? '<div class="known">question cleared <b>&#10003;</b> &middot; now prove you know the code</div>' : '';
    term.innerHTML = `<div class="bar"><span>root@pocket-arcade:~</span><span class="dots"><i></i><i></i><i></i></span></div>
      <div class="body"><p class="ln" id="l1"></p><p class="ln dim" id="l2"></p>${known}
      <form class="codeForm" autocomplete="off"><span class="pr">&gt;</span><input type="password" inputmode="numeric" maxlength="8" spellcheck="false" aria-label="Access code"><span class="caret"></span></form>
      <p class="err"></p><p class="foot dim">${hint('g', 'puzzles')} ${hint('escape', 'exit')}</p></div>`;
    const inp = term.querySelector('input'); setTimeout(() => inp.focus(), 50);
    typeOut(term.querySelector('#l1'), 'SECURE GATEWAY // AUTH REQUIRED').then(() => typeOut(term.querySelector('#l2'), 'enter access code and press ENTER'));
    term.querySelector('.codeForm').onsubmit = async (e) => {
      e.preventDefault(); if (busy) return;
      if (await sha(inp.value.trim()) === HASH) granted();
      else { inp.value = ''; term.querySelector('.err').textContent = 'ACCESS DENIED'; redFlash(); }
    };
  };

  const showPuzzles = () => {
    enterHack(); mode = 'puzzles';
    term.innerHTML = `<div class="bar"><span>root@pocket-arcade:~/cipher</span><span class="dots"><i></i><i></i><i></i></span></div>
      <div class="body"><p class="ln" id="l1"></p><p class="ln dim">only real ones know this · answer it to reach the code box · no hints</p>
      <ol class="pzList">${PUZZLES.map((p, i) => `<li class="pzCard${solved ? ' done' : ''}" data-i="${i}" style="animation-delay:${0.15 + i * 0.12}s"><div class="pzNum">0${i + 1}</div><div class="pzBody"><p class="pzQ">${p.q}</p>
        <form class="pzRow" autocomplete="off"><span class="pr">&gt;</span><input type="text" maxlength="24" spellcheck="false" placeholder="answer" ${solved ? 'disabled' : ''}><button>RUN</button></form>
        <p class="pzBad"></p></div><div class="pzDigit">${solved ? '&#10003;' : ''}</div></li>`).join('')}</ol>
      <p class="foot dim">${hint('o', 'code box')} ${hint('escape', 'exit')}</p></div>`;
    typeOut(term.querySelector('#l1'), 'VIBE CHECK... 1 QUESTION DETECTED');
    term.querySelectorAll('.pzCard').forEach((card) => {
      const i = +card.dataset.i, f = card.querySelector('form'), inp = card.querySelector('input'), bad = card.querySelector(".pzBad");
      let tries = 0;
      f.onsubmit = async (e) => {
        e.preventDefault();
        const v = norm(inp.value);
        const hv = v && await sha(v), hit = hv && PUZZLES[i].a.find((x) => x.h === hv);
        if (hit) {
          solved = true;
          card.classList.add('done'); glitch(card);
          scramble(card.querySelector('.pzDigit'), '\u2713');
          inp.disabled = true; bad.textContent = '';
          setTimeout(() => { glitch(); setTimeout(showCode, 260); }, 1100);
        } else {
          tries++; bad.textContent = `ERR: invalid key (${tries})`;
          redFlash(); card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake');
        }
      };
    });
    const first = term.querySelector('.pzCard:not(.done) input'); if (first) setTimeout(() => first.focus(), 60);
  };

  const scramble = (el, final) => { let n = 0; const t = setInterval(() => { el.textContent = n++ > 12 ? final : '0123456789ABCDEF'[(Math.random() * 16) | 0]; if (n > 13) clearInterval(t); }, 40); };

  const toDown = () => {
    if (mode === 'down' || busy) return;
    glitch(); box.classList.add('fadeout');
    setTimeout(() => { root.classList.remove('hackmode'); box.className = ''; box.innerHTML = DOWN_HTML; rain = null; term = null; mode = 'down'; }, 350);
  };

  const granted = async () => {
    busy = true; rain.speed = 3.2;
    term.classList.add('win');
    term.querySelector('.body').innerHTML = '<p class="big" id="g1"></p><p class="ln" id="g2"></p><div class="prog"><i></i></div>';
    await typeOut(term.querySelector('#g1'), 'ACCESS GRANTED', 45);
    await typeOut(term.querySelector('#g2'), 'loading pocket-arcade ...', 18);
    term.querySelector('.prog i').style.width = '100%';
    setTimeout(() => {
      root.classList.add('open'); root.classList.remove('hackmode');
      box.classList.add('exit');
      setTimeout(() => box.remove(), 1100);
    }, 900);
  };

  for (const t of ['keydown', 'keyup', 'keypress']) addEventListener(t, (e) => {
    if (root.classList.contains('open')) return;
    e.stopImmediatePropagation(); // the arcade menu's own keys don't react while it's locked
    const inField = e.target && e.target.tagName === 'INPUT';
    if (t !== 'keydown') { if (!inField) e.preventDefault(); return; }
    if (e.key === 'Escape') { e.preventDefault(); toDown(); return; }
    if (inField || busy) return;
    e.preventDefault();
    const k = e.key.toLowerCase();
    if (k === 'g' && mode !== 'puzzles') { glitch(); showPuzzles(); }
    else if (k === 'o' && mode !== 'code') { glitch(); showCode(); }
  }, true);
  const down = () => { box = document.createElement('div'); box.id = 'puzzle'; box.innerHTML = DOWN_HTML; document.body.appendChild(box); };
  if (document.body) down(); else document.addEventListener('DOMContentLoaded', down);
})();

// extension pages use chrome.runtime.getURL; on the website a plain relative path works
const aurl = (p) => { try { return chrome.runtime.getURL(p); } catch { return p; } };
// Pocket Arcade launcher: shared by the toolbar popup and the full-tab arcade page.
const GAMES = [
  { id: 'lumenfall', ver: '2.2', name: 'Lumenfall', tag: 'Voxel survival', blurb: 'Punch trees, craft tools, mine for iron and survive the night against zombies in a blocky world lit with soft shadows, rippling water, caustics and god rays.', color: '#ff7a59', badges: ['3D', 'Survival', 'New'] },
  { id: 'frostline', touch: true, ver: '1.9', name: 'Whiteout', tag: 'Survival shooter', blurb: 'Fight the creatures loose in the Coolant Vault in third person, or defend the snowy Alpine Outpost from drones in first person.', color: '#72e4db', badges: ['3D', 'Solo', 'FPS / TPS'] },
  { id: 'scope-wars', touch: true, ver: '1.9.1', name: 'Scope Wars', tag: 'One-shot ghillie snipers', blurb: 'Everyone wears a ghillie suit and one hit is all it takes. Hide, hold over for bullet drop, and spend your gold on 48 ghillies and ten rifles across 12 biomes. Play bots or friends online.', color: '#8fae3f', badges: ['3D', 'Online', 'New'] },
  { id: 'stormfall', ver: '2.14', name: 'Stormfall', tag: '3D battle royale', blurb: 'Skydive onto a hilly island, loot chests, build forts and be the last one standing. Play online with friends.', color: '#8a5cff', badges: ['3D', 'Online', 'Building'] },
  { id: 'palmetto-heat', touch: true, ver: '1.7', name: 'Palmetto Heat', tag: 'Open-world crime', blurb: 'Two heroes, one sunny coastal city. Switch between Rosa and Dex with Tab, steal cars, rob stores, lose the cops in the swampy Glades and take down Silas Crane in seven story missions.', color: '#ff7a59', badges: ['3D', 'Story', 'Open world'] },
  { id: 'neon-bay-3d', touch: true, ver: '4.7', name: 'Neon Bay 3D', tag: 'Open-world city', blurb: 'Cruise a neon beach city with missions, cars, bikes, shops to rob, an armory, a garage and the bay all around.', color: '#ff4fd8', badges: ['3D', 'Story', 'Cars'] },
  { id: 'redline-rally', touch: true, ver: '1.5', name: 'Redline Rally', tag: '3D circuit racing', blurb: 'Race five rivals round a twisting mountain circuit. Pick your car and paint, drift the hairpins with the handbrake and chase the lap record.', color: '#ff4a3d', badges: ['3D', 'Racing', 'Cars'] },
  { id: 'nitro-pitch', touch: true, ver: '2.24', name: 'Nitro Pitch', tag: '3D car soccer', blurb: 'Drive the walls, flip, aerial and boost to smash a giant ball into the goal. 1v1, 2v2, 3v3, split screen and free play.', color: '#3fa9ff', badges: ['3D', 'Sports', 'Aerials'] },
  { id: 'nitro-pitch-mini', touch: true, ver: '1.8', name: 'Nitro Pitch Mini', tag: 'Top-down car soccer', blurb: 'Steer toward your pointer and boost. Hoops, hockey and power-up modes, a garage and online play.', color: '#ffb733', badges: ['2D', 'Online', 'Modes'] },
  { id: 'pocket-rumble', touch: true, ver: '1.8', name: 'Pocket Rumble', tag: 'Hero brawler', blurb: 'Pick a hero and a weapon, then brawl in Crystal Rush, Last Stand, Banner Run or Totem Hold against bots you can tune.', color: '#5fd35f', badges: ['2D', 'Heroes'] },
  { id: 'odd-one-out', touch: true, ver: '1.4', name: 'Odd One Out', tag: 'Social deduction', blurb: 'Do your tasks and watch your back: one of you is secretly taking the crew out. Call meetings, vote, and pick from four maps. Solo with bots or online with a code.', color: '#e8433f', badges: ['2D', 'Online', 'New'] },
  { id: 'lucky-lane', touch: true, ver: '1.3', name: 'Lucky Lane', tag: 'Casino lounge (play chips)', blurb: "Blackjack, slots, Plinko, dice and Texas Hold'em against five bots, with free play chips. No real money, nothing to buy, and free chips whenever you run low. Works on phones too.", color: '#f4c64e', badges: ['2D', 'Cards', 'Play chips'] },
  { id: 'no-diving', touch: true, ver: '1.3', name: 'No Diving', tag: 'Found footage, first person', blurb: 'Recovered body camera footage from an endless abandoned swimming pool. Wade, look around, and do not trust the doors. Something blind crawled up out of the water, and it hunts by sound. Best on a computer with headphones.', color: '#7fc4bb', badges: ['3D', 'Horror', 'New'] },
  { id: 'lost-levels', touch: true, ver: '6.32', name: 'Backrooms', tag: 'First-person horror', blurb: 'Follow the red arrows through four levels and hide when the lights flicker. Resume your solo run from a checkpoint, or let a friend play the monster online.', color: '#d8c878', badges: ['3D', 'Horror', 'Story'] },
  { id: 'backrooms-godot', ver: '0.2', name: 'Backrooms (Godot)', tag: 'First-person horror, Godot beta', blurb: 'The same five levels and monsters, rebuilt in the Godot engine. A beta to compare with the original: the first load is about 25 MB.', color: '#c9b45a', badges: ['3D', 'Horror', 'Godot'] },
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
// filters above the list, and a note on phones for games that still need a keyboard
const ONTOUCH = matchMedia('(pointer: coarse)').matches;
const FILTERS = [['All', () => true], ['3D', (g) => g.badges.includes('3D')], ['2D', (g) => g.badges.includes('2D')], ['Online', (g) => ONLINE.includes(g.id)], ['Horror', (g) => g.badges.includes('Horror')], ['Works on phones', (g) => g.touch]];
const ONLINE = ['scope-wars', 'lumenfall', 'stormfall', 'nitro-pitch', 'nitro-pitch-mini', 'odd-one-out', 'lost-levels'];
let filter = 0;
function renderFilters() {
  const box = document.getElementById('filters'); if (!box) return; box.innerHTML = '';
  FILTERS.forEach(([name, test], i) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = `${name} ${GAMES.filter(test).length}`; b.setAttribute('aria-pressed', i === filter); b.onclick = () => { filter = i; renderFilters(); box.children[i].focus(); render(document.getElementById('grid')); select(GAMES.findIndex(FILTERS[i][1])); }; box.appendChild(b); });
}
function render(root) {
  root.innerHTML = '';
  GAMES.forEach((g, i) => {
    if (!FILTERS[filter][1](g)) return;
    const li = document.createElement('li'), row = document.createElement('button');
    row.className = 'row'; row.style.setProperty('--c', g.color); row.dataset.i = i;
    const st = stats[g.id];
    row.innerHTML = `<img src="games/${g.id}/icons/icon128.png" alt=""><span><span class="name">${esc(g.name)}</span><span class="tag">${esc(g.tag)}</span></span>
      <span class="side">${ONTOUCH && !g.touch ? 'needs a keyboard' : st ? `played ${ago(st.last)}` : ''}</span>`;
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
    <dl><dt>Type</dt><dd>${g.badges.map(esc).join(', ')}</dd><dt>Controls</dt><dd>${g.touch ? 'Keyboard or touch' : 'Keyboard and mouse'}</dd><dt>Version</dt><dd>${esc(g.ver)}</dd>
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
const shown = () => GAMES.map((g, i) => i).filter((i) => FILTERS[filter][1](GAMES[i]));
function select(i) { // i is a place in GAMES; anything filtered out falls back to the first one showing
  const l = shown(); if (!l.length) return;
  sel = l.includes(i) ? i : l[0];
  document.querySelectorAll('.row').forEach((c) => c.classList.toggle('sel', +c.dataset.i === sel));
  showDetail(GAMES[sel]);
}
const step = (d) => { const l = shown(); select(l[(l.indexOf(sel) + d + l.length) % l.length]); const r = document.querySelector('.row.sel'); if (r) { r.scrollIntoView({ block: 'nearest' }); if (document.activeElement && document.activeElement.classList.contains('row')) r.focus({ preventScroll: true }); } };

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
  renderFilters(); render(document.getElementById('grid'));
  const recent = [...GAMES].sort((a, b) => (stats[b.id]?.last || 0) - (stats[a.id]?.last || 0))[0];
  select(stats[recent.id] ? GAMES.indexOf(recent) : 0);
  const gc = document.getElementById('gameCount'); if (gc) gc.textContent = GAMES.length;
  addEventListener('keydown', (e) => {
    if (playing || e.ctrlKey || e.metaKey || e.altKey) return;
    const el = e.target; if (el.closest && (el.closest('#chat') || ((e.key === 'Enter' || e.key === ' ') && el.closest('a, button:not(.row)')))) return; // links and other buttons keep their own Enter
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') step(1);
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') step(-1);
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); launch(GAMES[sel]); }
    else return;
    e.preventDefault();
  });
  const back = document.getElementById('playerBack');
  if (back) back.addEventListener('click', stopPlaying);
  const tab = document.getElementById('playerTab');
  if (tab) tab.addEventListener('click', () => { if (!playing) return; chrome.tabs.create({ url: aurl(`games/${playing.id}/game.html`) }); window.close(); });
  let av = '14.5'; /* the website's version: keep it equal to manifest.json */ try { av = chrome.runtime.getManifest().version; } catch { /* outside the extension */ }
  document.querySelectorAll('.arcadeVer').forEach((el) => { el.textContent = 'v' + av; });
  const full = document.getElementById('openFull');
  if (full) full.addEventListener('click', () => { try { chrome.tabs.create({ url: aurl('arcade.html') }); window.close(); } catch { location.href = 'arcade.html'; } });
  const total = Object.values(stats).reduce((a, s) => a + (s.plays || 0), 0);
  const tc = document.getElementById('tokens');
  if (tc) tc.textContent = total;
});
