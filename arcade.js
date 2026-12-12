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
  const PUZZLES = [
    { q: "Fortnite Infinite Season 1 dropped you onto a brand-new continent. Finish the map&rsquo;s name: <b class=\"mono\">___ Bay</b>", hint: "There&rsquo;s a giant wall across the island. Think of another word for wall.", a: [{"h":"f0dc3075f012ecffa9225a29f5dda815bb4aac0c0f97edfb894152c1e7e0ec1d","e":123},{"h":"5828f03d3971d94e83234da1dd0add9ea8fbca9ad5ba6151f7040b206b6654fe","e":43},{"h":"65a48231582c14e19913e3a0419cd1b094d283befaff8387525e7b7732d0dcd4","e":153},{"h":"5828f03d3971d94e83234da1dd0add9ea8fbca9ad5ba6151f7040b206b6654fe","e":43},{"h":"bd83774ba794d32a75b9d66ca35c164e78ea830f6578454c2346ed90ce05ab3c","e":144}] },
    { q: "Players roasted the new Infinite skins for looking fake. Epic&rsquo;s CEO replied that Epic is &ldquo;all in on ___.&rdquo;", hint: "Two letters. What people said made the skins.", a: [{"h":"32e83e92d45d71f69dcf9d214688f0375542108631b45d344e5df2eb91c11566","e":85},{"h":"32e83e92d45d71f69dcf9d214688f0375542108631b45d344e5df2eb91c11566","e":85},{"h":"991d0abc29f0927968dbcaa01a2467d4b9afdf3315ecd2f12c1e6c1ceda92923","e":226},{"h":"32e83e92d45d71f69dcf9d214688f0375542108631b45d344e5df2eb91c11566","e":85},{"h":"6351825030155836664876686dcff61b6a91254a0458537072a1b26ad151b5ce","e":19}] },
    { q: "Finish it: <b class=\"mono\">Bombardiro ___</b>", hint: "Italian brainrot. Half bomber plane, half reptile.", a: [{"h":"4bfa32ef333e222cefc445aa4288a4303a39dece3b75edeb55d05b156244e1ec","e":65},{"h":"f40ce690ff45517de906598dda4d76dcbaf58c35f8d1ea3f9d063f41c91d9c96","e":109},{"h":"02766f3002eaa501317fc1ac658a30ec6fba6be867f2624ce7d2b8bc31a83ca8","e":52},{"h":"5853af818e9af7a695de05fc568a373dead956c1b422ca7a1f929b5a8f308d62","e":60},{"h":"708f0ebf093652ecdc3d772330a68ca7466b71bfd9f45fd0a39d8eae86cd9136","e":176}] },
    { q: "Finish the Roblox guy&rsquo;s line: <b class=\"mono\">huss huss huss&hellip; in this town, everybody goes out ___ except me</b>", hint: "The thing everyone else is doing on a Friday night.", a: [{"h":"635a0d1ae1d6da587d102ab90686fd49d2239bb3fba07c12a6330e884e6bfcb3","e":181},{"h":"1d0fea39ec33ff7543f345be85d1ccd34d6d864297d4151b737802cb294a338c","e":35},{"h":"9fcc1d9dcb21aec2abfe48ce50a96a32d5d2053223983fc3caf9c9b47c0669c2","e":183},{"h":"9d8bbe97e52954ae6dea1e932c6ed21209b268dbfa2d6bd2d527601657c1e49e","e":138},{"h":"68989d7ad48d976f55f724b568ea0b5123c2ac0993444a889ae87328c320a9ec","e":72}] },
  ];
  const HINT_AFTER = 3;
  let box, term, mode = 'down', rain = null, busy = false, solvedCount = 0;
  const digits = ['', '', '', ''];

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
    const known = digits.every(Boolean) ? `<div class="known">recovered: <b>${digits.join(' ')}</b></div>` : '';
    term.innerHTML = `<div class="bar"><span>root@pocket-arcade:~</span><span class="dots"><i></i><i></i><i></i></span></div>
      <div class="body"><p class="ln" id="l1"></p><p class="ln dim" id="l2"></p>${known}
      <form class="codeForm" autocomplete="off"><span class="pr">&gt;</span><input type="password" inputmode="numeric" maxlength="8" spellcheck="false" aria-label="Access code"><span class="caret"></span></form>
      <p class="err"></p><p class="foot dim">[G] puzzles &nbsp; [Esc] exit</p></div>`;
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
      <div class="body"><p class="ln" id="l1"></p><p class="ln dim">only real ones know these · each answer leaks a digit · hints unlock after ${HINT_AFTER} fails</p>
      <ol class="pzList">${PUZZLES.map((p, i) => `<li class="pzCard${digits[i] ? ' done' : ''}" data-i="${i}" style="animation-delay:${0.15 + i * 0.12}s"><div class="pzNum">0${i + 1}</div><div class="pzBody"><p class="pzQ">${p.q}</p>
        <form class="pzRow" autocomplete="off"><span class="pr">&gt;</span><input type="text" maxlength="24" spellcheck="false" placeholder="answer" ${digits[i] ? 'disabled' : ''}><button>RUN</button><button type="button" class="pzHintBtn">HINT</button></form>
        <p class="pzHint" hidden>${p.hint}</p><p class="pzBad"></p></div><div class="pzDigit">${digits[i]}</div></li>`).join('')}</ol>
      <div class="pzCode"><span>key</span>${digits.map((d) => `<b class="pzSlot${d ? ' got' : ''}">${d || '_'}</b>`).join('')}</div>
      <p class="foot dim">[O] code box &nbsp; [Esc] exit</p></div>`;
    typeOut(term.querySelector('#l1'), 'VIBE CHECK... 4 QUESTIONS DETECTED');
    term.querySelectorAll('.pzCard').forEach((card) => {
      const i = +card.dataset.i, f = card.querySelector('form'), inp = card.querySelector('input'), bad = card.querySelector('.pzBad'), hb = card.querySelector('.pzHintBtn');
      let tries = 0; hb.disabled = true; hb.textContent = `HINT [${HINT_AFTER}]`;
      hb.onclick = () => { card.querySelector('.pzHint').hidden = false; };
      f.onsubmit = async (e) => {
        e.preventDefault();
        const v = norm(inp.value);
        const hv = v && await sha(v), hit = hv && PUZZLES[i].a.find((x) => x.h === hv);
        if (hit) {
          const d = String(hit.e ^ (await shaBytes('pa:' + v))[0]); digits[i] = d;
          card.classList.add('done'); glitch(card);
          const dg = card.querySelector('.pzDigit'); scramble(dg, d);
          const slot = term.querySelectorAll('.pzSlot')[i]; scramble(slot, d); slot.classList.add('got');
          inp.disabled = true; bad.textContent = '';
          const next = term.querySelector('.pzCard:not(.done) input');
          if (next) next.focus(); else setTimeout(() => { glitch(); setTimeout(showCode, 260); }, 1100);
        } else {
          tries++; bad.textContent = `ERR: invalid key (${tries})`;
          if (tries >= HINT_AFTER) { hb.disabled = false; hb.textContent = 'HINT'; } else hb.textContent = `HINT [${HINT_AFTER - tries}]`;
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
    setTimeout(() => { root.classList.remove('hackmode'); box.className = ''; box.innerHTML = '<div class="down"><h1>Site down</h1><p>Check back later.</p></div>'; rain = null; term = null; mode = 'down'; }, 350);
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
  const down = () => { box = document.createElement('div'); box.id = 'puzzle'; box.innerHTML = '<div class="down"><h1>Site down</h1><p>Check back later.</p></div>'; document.body.appendChild(box); };
  if (document.body) down(); else document.addEventListener('DOMContentLoaded', down);
})();

// extension pages use chrome.runtime.getURL; on the website a plain relative path works
const aurl = (p) => { try { return chrome.runtime.getURL(p); } catch { return p; } };
// Pocket Arcade launcher: shared by the toolbar popup and the full-tab arcade page.
const GAMES = [
  { id: 'frostline', ver: '1.0', name: 'Frostline', tag: 'First-person shooter', blurb: 'Hold Outpost 07 in a mountain snowstorm. Take down five waves of rogue drones and face the carrier in a first-person firefight.', color: '#ff673c', badges: ['3D', 'Solo', 'FPS'] },
  { id: 'stormfall', ver: '2.0', name: 'Stormfall', tag: '3D battle royale', blurb: 'Skydive onto a hilly island, loot chests, build forts and be the last one standing. Play online with friends.', color: '#8a5cff', badges: ['3D', 'Online', 'Building'] },
  { id: 'neon-bay-3d', ver: '4.2', name: 'Neon Bay 3D', tag: 'Open-world city', blurb: 'Cruise a neon beach city with missions, cars, bikes, shops to rob, an armory, a garage and the bay all around.', color: '#ff4fd8', badges: ['3D', 'Story', 'Cars'] },
  { id: 'nitro-pitch', ver: '2.6', name: 'Nitro Pitch', tag: '3D car soccer', blurb: 'Drive the walls, flip, aerial and boost to smash a giant ball into the goal. 1v1, 2v2, 3v3, split screen and free play.', color: '#3fa9ff', badges: ['3D', 'Sports', 'Aerials'] },
  { id: 'nitro-pitch-mini', ver: '1.5', name: 'Nitro Pitch Mini', tag: 'Top-down car soccer', blurb: 'Steer toward your pointer and boost. Hoops, hockey and power-up modes, a garage and online play.', color: '#ffb733', badges: ['2D', 'Online', 'Modes'] },
  { id: 'pocket-rumble', ver: '1.1', name: 'Pocket Rumble', tag: 'Hero brawler', blurb: 'Pick a hero and brawl in gem grab or showdown across six maps against bots you can tune.', color: '#5fd35f', badges: ['2D', 'Heroes'] },
  { id: 'odd-one-out', ver: '1.1', name: 'Odd One Out', tag: 'Social deduction', blurb: 'Do your tasks and watch your back: one of you is secretly taking the crew out. Call meetings, vote, and pick from four maps. Solo with bots or online with a code.', color: '#e8433f', badges: ['2D', 'Online', 'New'] },
  { id: 'lucky-lane', ver: '1.1', name: 'Lucky Lane', tag: 'Casino lounge (play chips)', blurb: "Blackjack, slots, Plinko, dice and Texas Hold'em against five bots, with free play chips. No real money, nothing to buy, and free chips whenever you run low. Works on phones too.", color: '#f4c64e', badges: ['2D', 'Cards', 'Play chips'] },
  { id: 'lost-levels', ver: '4.9', name: 'Backrooms', tag: 'First-person horror', blurb: 'Follow the red arrows through four levels and hide when the lights flicker. Resume your solo run from a checkpoint, or let a friend play the monster online.', color: '#d8c878', badges: ['3D', 'Horror', 'Story'] },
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
  let av = '10.4'; try { av = chrome.runtime.getManifest().version; } catch { /* outside the extension */ }
  document.querySelectorAll('.arcadeVer').forEach((el) => { el.textContent = 'v' + av; });
  const full = document.getElementById('openFull');
  if (full) full.addEventListener('click', () => { try { chrome.tabs.create({ url: aurl('arcade.html') }); window.close(); } catch { location.href = 'arcade.html'; } });
  const total = Object.values(stats).reduce((a, s) => a + (s.plays || 0), 0);
  const tc = document.getElementById('tokens');
  if (tc) tc.textContent = total;
});
