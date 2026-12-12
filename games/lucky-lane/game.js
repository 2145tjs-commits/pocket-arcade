// Lucky Lane: a play-chip casino lounge with Blackjack, Slots, Plinko and Dice. Chips are free and can't be bought or
// cashed out; when you run low the lounge tops you back up. Every table has a fair, published house edge (paybacks of
// about 95-99%), so over time the house wins a little, as in a real casino.
const $ = (id) => document.getElementById(id);
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const rnd = (n) => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; }; // fair, unbiased dice and shuffles
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- the bank ---------- */
const KEY = 'lucky-lane';
const save = (() => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } })();
let bal = Number.isFinite(save.bal) ? save.bal : 1000;
const persist = () => { save.bal = bal; try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* storage off */ } };
let busy = 0; // a hand, spin, drop or roll is in progress
function setBal(v, mood) {
  bal = Math.max(0, Math.round(v * 100) / 100); $('bal').textContent = fmt(bal); persist();
  const el = $('bal').parentElement; el.classList.remove('up', 'down'); void el.offsetWidth; if (mood) el.classList.add(mood);
  updateRefill(); refreshButtons();
}
function updateRefill() { $('refill').hidden = !(bal < 10 && !busy); }
$('refill').onclick = () => { setBal(1000, 'up'); tone('win'); };
function take(n) { if (n > bal + 1e-9) return false; setBal(bal - n, 'down'); return true; }
function pay(n) { if (n > 0) setBal(bal + n, 'up'); }

/* ---------- sound: tiny synthesized clicks and chimes ---------- */
let AC = null, muted = !!save.muted;
$('mute').textContent = muted ? '🔇' : '🔊';
$('mute').onclick = () => { muted = !muted; save.muted = muted; persist(); $('mute').textContent = muted ? '🔇' : '🔊'; };
function tone(kind) {
  if (muted) return;
  try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  const t = AC.currentTime, beep = (f, d, type = 'sine', v = 0.12, at = 0) => {
    const o = AC.createOscillator(), g = AC.createGain(); o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0, t + at); g.gain.linearRampToValueAtTime(v, t + at + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + at + d);
    o.connect(g).connect(AC.destination); o.start(t + at); o.stop(t + at + d + 0.02);
  };
  if (kind === 'chip') { beep(2200, 0.05, 'triangle', 0.08); beep(3100, 0.04, 'triangle', 0.05, 0.015); }
  else if (kind === 'card') beep(900, 0.04, 'square', 0.03);
  else if (kind === 'tick') beep(1500 + Math.random() * 500, 0.025, 'square', 0.025);
  else if (kind === 'peg') beep(1800 + Math.random() * 900, 0.03, 'sine', 0.035);
  else if (kind === 'stop') beep(220, 0.09, 'triangle', 0.12);
  else if (kind === 'dice') { for (let k = 0; k < 3; k++) beep(300 + Math.random() * 300, 0.03, 'square', 0.04, k * 0.03); }
  else if (kind === 'win') [523, 659, 784, 1047].forEach((f, i) => beep(f, 0.22, 'triangle', 0.1, i * 0.08));
  else if (kind === 'big') [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => beep(f, 0.25, 'triangle', 0.11, i * 0.09));
  else if (kind === 'lose') { beep(300, 0.18, 'sawtooth', 0.05); beep(220, 0.25, 'sawtooth', 0.05, 0.12); }
}
function msg(id, text, cls = '') { const m = $(id); m.textContent = text; m.className = 'msg ' + cls; }

/* ---------- tabs ---------- */
let tab = 'bj';
for (const b of document.querySelectorAll('#tabs button')) b.onclick = () => {
  if (busy) return;
  tab = b.dataset.tab; for (const x of document.querySelectorAll('#tabs button')) x.classList.toggle('on', x === b);
  for (const id of ['bj', 'slots', 'plinko', 'dice', 'poker']) $(id).hidden = id !== tab;
  save.tab = tab; persist(); refreshButtons();
};

/* a −/+ bet picker that steps through sensible amounts */
const STEPS = [1, 2, 5, 10, 25, 50, 100, 250, 500, 1000];
function picker(minus, plus, label, key, def = 10) {
  let i = STEPS.indexOf(save[key] || def); if (i < 0) i = 3;
  const show = () => { $(label).textContent = fmt(STEPS[i]); save[key] = STEPS[i]; persist(); };
  $(minus).onclick = () => { if (i > 0) { i--; show(); tone('chip'); } };
  $(plus).onclick = () => { if (i < STEPS.length - 1) { i++; show(); tone('chip'); } };
  show(); return () => STEPS[i];
}

/* ======================= BLACKJACK ======================= */
const SUITS = [['♠', 0], ['♥', 1], ['♦', 1], ['♣', 0]], RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
let shoe = [];
function newShoe() { shoe = []; for (let d = 0; d < 6; d++) for (const s of SUITS) for (const r of RANKS) shoe.push({ r, s: s[0], red: s[1] }); for (let i = shoe.length - 1; i > 0; i--) { const j = rnd(i + 1); [shoe[i], shoe[j]] = [shoe[j], shoe[i]]; } }
const draw = () => { if (shoe.length < 60) newShoe(); return shoe.pop(); };
const val = (c) => (c.r === 'A' ? 11 : 'JQK'.includes(c.r) || c.r === '10' ? 10 : +c.r);
function total(h) { let t = 0, aces = 0; for (const c of h) { t += val(c); if (c.r === 'A') aces++; } while (t > 21 && aces) { t -= 10; aces--; } return { t, soft: aces > 0 }; }
const isBJ = (h) => h.length === 2 && total(h).t === 21;
function cardEl(c, hidden) {
  const d = document.createElement('div');
  if (hidden) { d.className = 'card back'; return d; }
  d.className = 'card' + (c.red ? ' red' : '');
  const face = 'JQK'.includes(c.r);
  d.innerHTML = `<div class="ix tl">${c.r}<i>${c.s}</i></div><div class="ix br">${c.r}<i>${c.s}</i></div>` +
    (face ? `<div class="face">${c.r}<small>${c.s}</small></div>` : `<div class="pip">${c.r === 'A' ? `<span style="font-size:64px">${c.s}</span>` : c.s}</div>`);
  return d;
}
const BJ = { state: 'bet', bet: 0, last: save.bjLast || 0, p: [], d: [], doubled: false };
const CHIPS = [5, 25, 100, 500];
for (const v of CHIPS) {
  const b = document.createElement('button'); b.innerHTML = `<i class="chip c${v}"></i><span>${v}</span>`; b.title = `Add ${v}`;
  b.onclick = () => { if (BJ.state !== 'bet' || BJ.bet + v > bal) return; BJ.bet += v; tone('chip'); drawBet(); refreshButtons(); };
  b.dataset.v = v; $('bjChips').appendChild(b);
}
function drawBet() {
  const st = $('betStack'); st.innerHTML = ''; let left = BJ.bet, n = 0;
  for (const v of [...CHIPS].reverse()) while (left >= v && n < 12) { const c = document.createElement('i'); c.className = `chip c${v}`; c.style.bottom = n * 4 + 'px'; st.appendChild(c); left -= v; n++; }
  $('betAmt').textContent = BJ.bet ? fmt(BJ.bet) + (BJ.doubled ? ' (doubled)' : '') : 'Place a bet';
}
function showHands(reveal) {
  const ph = $('pHand'), dh = $('dHand');
  while (ph.children.length < BJ.p.length) ph.appendChild(cardEl(BJ.p[ph.children.length]));
  while (dh.children.length < BJ.d.length) { const i = dh.children.length; dh.appendChild(cardEl(BJ.d[i], i === 1 && !reveal)); }
  if (reveal && dh.children[1] && dh.children[1].classList.contains('back')) { const f = cardEl(BJ.d[1]); f.classList.add('flip'); f.style.animation = 'flip .4s ease both'; dh.replaceChild(f, dh.children[1]); }
  const pt = total(BJ.p); $('pTot').textContent = BJ.p.length ? (pt.soft && pt.t < 21 ? `${pt.t - 10}/${pt.t}` : pt.t) : '';
  $('dTot').textContent = BJ.d.length ? (reveal ? total(BJ.d).t : val(BJ.d[0])) : '';
}
async function deal() {
  if (BJ.state !== 'bet' || !BJ.bet || !take(BJ.bet)) return;
  busy++; BJ.state = 'play'; BJ.doubled = false; BJ.last = BJ.bet; save.bjLast = BJ.bet; persist();
  BJ.p = []; BJ.d = []; $('pHand').innerHTML = ''; $('dHand').innerHTML = ''; msg('bjMsg', '');
  refreshButtons();
  for (const who of ['p', 'd', 'p', 'd']) { BJ[who].push(draw()); showHands(false); tone('card'); await sleep(320); }
  // the dealer peeks when showing an ace or a ten
  if (isBJ(BJ.p) || ((val(BJ.d[0]) >= 10) && isBJ(BJ.d))) return settle();
  refreshButtons();
}
async function hit() { if (BJ.state !== 'play') return; BJ.p.push(draw()); showHands(false); tone('card'); if (total(BJ.p).t >= 21) { refreshButtons(); await sleep(350); settle(); } else refreshButtons(); }
async function double() { if (BJ.state !== 'play' || BJ.p.length !== 2 || !take(BJ.bet)) return; BJ.bet *= 2; BJ.doubled = true; drawBet(); BJ.p.push(draw()); showHands(false); tone('card'); BJ.state = 'dealer'; refreshButtons(); await sleep(450); settle(); }
async function settle() {
  BJ.state = 'dealer'; refreshButtons();
  showHands(true); tone('card'); await sleep(450);
  const p = total(BJ.p).t, pbj = isBJ(BJ.p), dbj = isBJ(BJ.d);
  if (p <= 21 && !pbj) while (total(BJ.d).t < 17) { BJ.d.push(draw()); showHands(true); tone('card'); await sleep(480); }
  const d = total(BJ.d).t; let res, won = 0;
  if (pbj && dbj) { res = ['Both have blackjack: push', 'push']; won = BJ.bet; }
  else if (pbj) { res = ['Blackjack! Paid 3 to 2', 'win']; won = BJ.bet * 2.5; }
  else if (dbj) { res = ['Dealer has blackjack', 'lose']; }
  else if (p > 21) { res = ['Bust', 'lose']; }
  else if (d > 21) { res = [`Dealer busts with ${d}. You win!`, 'win']; won = BJ.bet * 2; }
  else if (p > d) { res = [`${p} beats ${d}. You win!`, 'win']; won = BJ.bet * 2; }
  else if (p === d) { res = [`Push at ${p}`, 'push']; won = BJ.bet; }
  else { res = [`Dealer's ${d} beats your ${p}`, 'lose']; }
  pay(won); msg('bjMsg', res[0] + (res[1] === 'win' ? `  +${fmt(won - BJ.bet)}` : ''), res[1]); tone(res[1] === 'win' ? (pbj ? 'big' : 'win') : res[1] === 'lose' ? 'lose' : 'chip');
  BJ.state = 'done'; busy--; BJ.bet = 0; drawBet(); refreshButtons();
}
function newRound() { if (BJ.state === 'done') { BJ.state = 'bet'; } }
$('bjDeal').onclick = () => { newRound(); if (!BJ.bet && BJ.last && BJ.last <= bal) { BJ.bet = BJ.last; drawBet(); } deal(); };
$('bjHit').onclick = hit; $('bjStand').onclick = () => { if (BJ.state === 'play') settle(); }; $('bjDouble').onclick = double;
$('bjClear').onclick = () => { newRound(); if (BJ.state === 'bet') { BJ.bet = 0; drawBet(); refreshButtons(); } };
$('bjRebet').onclick = () => { newRound(); if (BJ.state === 'bet' && BJ.last && BJ.last <= bal) { BJ.bet = BJ.last; tone('chip'); drawBet(); refreshButtons(); } };
for (const b of $('bjChips').children) b.addEventListener('click', newRound, true);

/* ======================= SLOTS ======================= */
// symbols are drawn in code; the reel strip sets how often each appears (32 stops per reel)
const SYM = ['cherry', 'lemon', 'bell', 'bar', 'star', 'gem', 'seven'];
const COUNT = { cherry: 7, lemon: 7, bell: 6, bar: 5, star: 4, gem: 2, seven: 1 };
const PAY3 = { cherry: 10, lemon: 15, bell: 25, bar: 40, star: 75, gem: 150, seven: 500 }, PAY_2CHERRY = 1.5;
const STRIPS = [0, 1, 2].map(() => { const s = []; for (const k of SYM) for (let i = 0; i < COUNT[k]; i++) s.push(k); for (let i = s.length - 1; i > 0; i--) { const j = rnd(i + 1); [s[i], s[j]] = [s[j], s[i]]; } return s; });
const rc = $('reels'), rx = rc.getContext('2d'), RW = 220, RH = 132;
const icon = {};
function drawSym(g, k, x, y, s) { // a symbol centred at x,y, s = size
  g.save(); g.translate(x, y); g.lineJoin = 'round'; g.lineCap = 'round';
  const out = (w = 4) => { g.lineWidth = w; g.strokeStyle = 'rgba(0,0,0,.65)'; g.stroke(); };
  if (k === 'cherry') {
    g.strokeStyle = '#3a7a1e'; g.lineWidth = 5; g.beginPath(); g.moveTo(-18, 6); g.quadraticCurveTo(-8, -30, 14, -38); g.moveTo(18, 12); g.quadraticCurveTo(14, -18, 14, -38); g.stroke();
    g.fillStyle = '#4caf2a'; g.beginPath(); g.ellipse(24, -38, 16, 7, -0.4, 0, 7); g.fill(); out(2);
    for (const [cx, cy] of [[-18, 16], [18, 22]]) { const gr = g.createRadialGradient(cx - 6, cy - 6, 2, cx, cy, 20); gr.addColorStop(0, '#ff8a8a'); gr.addColorStop(0.4, '#e1192f'); gr.addColorStop(1, '#7a0010'); g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, 19, 0, 7); g.fill(); out(); }
  } else if (k === 'lemon') {
    const gr = g.createRadialGradient(-10, -12, 4, 0, 0, 42); gr.addColorStop(0, '#fff7a8'); gr.addColorStop(0.5, '#ffd51f'); gr.addColorStop(1, '#c79400'); g.fillStyle = gr;
    g.beginPath(); g.ellipse(0, 0, 40, 28, -0.25, 0, 7); g.fill(); out();
    g.fillStyle = '#ffd51f'; g.beginPath(); g.arc(38, -10, 7, 0, 7); g.fill(); out(3);
  } else if (k === 'bell') {
    const gr = g.createLinearGradient(-36, 0, 36, 0); gr.addColorStop(0, '#b07600'); gr.addColorStop(0.35, '#ffe27a'); gr.addColorStop(1, '#a86c00'); g.fillStyle = gr;
    g.beginPath(); g.moveTo(0, -38); g.bezierCurveTo(24, -38, 26, -10, 30, 14); g.lineTo(38, 24); g.lineTo(-38, 24); g.lineTo(-30, 14); g.bezierCurveTo(-26, -10, -24, -38, 0, -38); g.fill(); out();
    g.fillStyle = '#7a4c00'; g.beginPath(); g.arc(0, 30, 8, 0, 7); g.fill(); out(3); g.beginPath(); g.arc(0, -42, 5, 0, 7); g.fill();
  } else if (k === 'bar') {
    for (const [yy, c] of [[-18, '#16181c'], [12, '#16181c']]) { g.fillStyle = c; g.beginPath(); g.roundRect(-44, yy - 12, 88, 24, 6); g.fill(); out(3); }
    g.fillStyle = '#fff'; g.font = '900 19px Arial Black, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('BAR', 0, -17); g.fillText('BAR', 0, 13);
  } else if (k === 'star') {
    const gr = g.createRadialGradient(-6, -10, 3, 0, 0, 44); gr.addColorStop(0, '#fff6c0'); gr.addColorStop(0.5, '#ffbe1a'); gr.addColorStop(1, '#d57a00'); g.fillStyle = gr;
    g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 18 : 42; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill(); out();
  } else if (k === 'gem') {
    const pts = [[-34, -12], [-18, -32], [18, -32], [34, -12], [0, 36]];
    g.fillStyle = '#19c3b1'; g.beginPath(); pts.forEach(([a, b]) => g.lineTo(a, b)); g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.moveTo(-18, -32); g.lineTo(-6, -12); g.lineTo(-34, -12); g.closePath(); g.fill();
    g.fillStyle = 'rgba(0,60,60,.35)'; g.beginPath(); g.moveTo(6, -12); g.lineTo(34, -12); g.lineTo(0, 36); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(-34, -12); g.lineTo(34, -12); g.moveTo(-6, -12); g.lineTo(0, 36); g.lineTo(6, -12); g.stroke();
    g.beginPath(); pts.forEach(([a, b]) => g.lineTo(a, b)); g.closePath(); out();
  } else if (k === 'seven') {
    g.font = '900 86px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const gr = g.createLinearGradient(0, -40, 0, 40); gr.addColorStop(0, '#ff6d5a'); gr.addColorStop(1, '#a1000f'); g.fillStyle = gr;
    g.lineWidth = 7; g.strokeStyle = '#2a0004'; g.strokeText('7', 0, 4); g.fillText('7', 0, 4);
    g.fillStyle = 'rgba(255,255,255,.35)'; g.fillText('7', -2, 1);
  }
  g.restore();
}
for (const k of SYM) { const c = document.createElement('canvas'); c.width = RW; c.height = RH; drawSym(c.getContext('2d'), k, RW / 2, RH / 2, 1); icon[k] = c; }
const reel = [0, 1, 2].map((i) => ({ pos: rnd(32), spinning: false }));
function drawReels() {
  rx.fillStyle = '#f7f3e8'; rx.fillRect(0, 0, rc.width, rc.height);
  for (let i = 0; i < 3; i++) {
    const R = reel[i], s = STRIPS[i], base = Math.floor(R.pos), frac = R.pos - base;
    rx.save(); rx.beginPath(); rx.rect(i * RW, 0, RW, rc.height); rx.clip();
    for (let k = -1; k <= 3; k++) {
      const sym = s[((base + k) % 32 + 32) % 32], y = (k - 1 + frac) * RH + RH; // row 1 is the payline
      if (R.blur) { rx.globalAlpha = 0.55; rx.drawImage(icon[sym], i * RW, y - 18, RW, RH); rx.globalAlpha = 0.55; rx.drawImage(icon[sym], i * RW, y + 18, RW, RH); rx.globalAlpha = 1; }
      else rx.drawImage(icon[sym], i * RW, y, RW, RH);
    }
    const sh = rx.createLinearGradient(0, 0, 0, rc.height); sh.addColorStop(0, 'rgba(0,0,0,.45)'); sh.addColorStop(0.25, 'rgba(0,0,0,0)'); sh.addColorStop(0.75, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,.45)');
    rx.fillStyle = sh; rx.fillRect(i * RW, 0, RW, rc.height);
    if(ArcQuality.q){
     StudioArt.polished(rx,i*RW,0,RW,rc.height);
     if(ArcQuality.q>1)StudioArt.pool(rx,(i+.42)*RW,rc.height*.43,RW*.96,RH*.65,'#fffdd34b')
    }
    if (i) { rx.fillStyle = '#c9c2ad'; rx.fillRect(i * RW - 2, 0, 4, rc.height); }
    rx.restore();
  }
  if (slotWin) { rx.strokeStyle = 'rgba(255,200,40,' + (0.5 + 0.5 * Math.sin(performance.now() / 90)) + ')'; rx.lineWidth = 8; for (const i of slotWin) rx.strokeRect(i * RW + 8, RH + 6, RW - 16, RH - 12); }
}
let slotWin = null;
const slotBet = picker('sMinus', 'sPlus', 'sBet', 'slotBet');
(function paytable() {
  const rows = [...SYM].reverse().map((k) => `<tr><td class="sym">${('<canvas data-k="' + k + '" width="66" height="40"></canvas>').repeat(3)}</td><td>${PAY3[k]}× bet</td></tr>`);
  rows.push(`<tr><td class="sym">${'<canvas data-k="cherry" width="66" height="40"></canvas>'.repeat(2)} <span class="small">any two cherries</span></td><td>${PAY_2CHERRY}× bet</td></tr>`);
  $('pays').innerHTML = rows.join('');
  for (const c of $('pays').querySelectorAll('canvas')) c.getContext('2d').drawImage(icon[c.dataset.k], 0, 0, RW, RH, 0, 0, 66, 40);
})();
function lineWin(line, bet) {
  if (line[0] === line[1] && line[1] === line[2]) return { x: PAY3[line[0]], cells: [0, 1, 2], name: `Three ${line[0] === 'bar' ? 'BARs' : line[0] + 's'}!` };
  const ch = line.map((s, i) => (s === 'cherry' ? i : -1)).filter((i) => i >= 0);
  if (ch.length === 2) return { x: PAY_2CHERRY, cells: ch, name: 'Two cherries' };
  return null;
}
async function spin() {
  const bet = slotBet();
  if (busy || !take(bet)) return;
  busy++; slotWin = null; refreshButtons(); msg('slotMsg', '');
  const stops = [rnd(32), rnd(32), rnd(32)], t0 = performance.now();
  await new Promise((done) => {
    const dur = [900, 1300, 1700], from = reel.map((r) => r.pos), dist = stops.map((s, i) => { let d = ((s - from[i]) % 32 + 32) % 32; return d + 32 * (3 + i); });
    let stopped = 0;
    const step = (now) => {
      const t = now - t0;
      for (let i = 0; i < 3; i++) {
        const u = Math.min(1, t / dur[i]);
        // ease in briefly, run, then ease out with a small overshoot
        const e = u < 1 ? 1 - Math.pow(1 - u, 3) + Math.sin(u * Math.PI) * 0.004 : 1;
        reel[i].pos = (from[i] + dist[i] * e) % 32; reel[i].blur = u > 0.05 && u < 0.85;
        if (u >= 1 && !reel[i].done) { reel[i].done = true; reel[i].pos = stops[i]; stopped++; tone('stop'); }
        else if (u < 1 && Math.random() < 0.25) tone('tick');
      }
      drawReels();
      if (stopped < 3) requestAnimationFrame(step); else done();
    };
    reel.forEach((r) => (r.done = false)); requestAnimationFrame(step);
  });
  const line = reel.map((r, i) => STRIPS[i][(Math.round(r.pos) + 1) % 32]), w = lineWin(line, bet); // the middle row shows the next stop
  if (w) { const won = bet * w.x; pay(won); slotWin = w.cells; msg('slotMsg', `${w.name}  +${fmt(won - bet)}`, 'win'); tone(w.x >= 40 ? 'big' : 'win'); if (w.x >= 40) { $('slots').querySelector('.marquee').classList.remove('flash'); void $('slots').offsetWidth; $('slots').querySelector('.marquee').classList.add('flash'); } }
  else msg('slotMsg', 'No win this time', 'lose');
  busy--; refreshButtons();
}
$('spin').onclick = spin;
$('auto').onclick = async () => { for (let k = 0; k < 10; k++) { if (bal < slotBet() || tab !== 'slots') break; await spin(); await sleep(350); } };
(function anim() { if (tab === 'slots') drawReels(); requestAnimationFrame(anim); })();

/* ======================= PLINKO ======================= */
const ROWS = 12;
const MULT = {
  low: [10, 3, 1.6, 1.4, 1.1, 1, 0.5, 1, 1.1, 1.4, 1.6, 3, 10],
  mid: [33, 11, 4, 2, 1.1, 0.6, 0.3, 0.6, 1.1, 2, 4, 11, 33],
  high: [170, 24, 8.1, 2, 0.7, 0.2, 0.2, 0.2, 0.7, 2, 8.1, 24, 170],
};
let risk = save.risk || 'mid';
for (const b of document.querySelectorAll('#risk button')) { b.classList.toggle('on', b.dataset.r === risk); b.onclick = () => { if (balls.length) return; risk = b.dataset.r; save.risk = risk; persist(); for (const x of document.querySelectorAll('#risk button')) x.classList.toggle('on', x === b); }; }
const pc = $('pboard'), px = pc.getContext('2d'), PW = pc.width, PH = pc.height, DX = 50, DY = 40, TOP = 70;
const pegX = (r, i) => PW / 2 + (i - (r + 2) / 2) * DX, pegY = (r) => TOP + r * DY;
const binY = TOP + ROWS * DY + 6, binX = (k) => PW / 2 + (k - ROWS / 2) * DX;
const balls = [], flashes = [], pegHit = new Map();
const plBet = picker('pMinus', 'pPlus', 'pBet', 'plBet');
function binColor(m) { return m >= 10 ? '#ff3d6e' : m >= 3 ? '#ff7a3d' : m >= 1.4 ? '#ffb23d' : m >= 1 ? '#f4d84e' : '#5aa8a0'; }
function drop() {
  const bet = plBet(); if (!take(bet)) return false;
  // the path: twelve fair left/right bounces, so landing spots follow the binomial odds
  const path = []; let k = 0; for (let r = 0; r < ROWS; r++) { const right = rnd(2); path.push(right); k += right; }
  balls.push({ bet, path, k, row: -1, t: 0, x: PW / 2 + (Math.random() - 0.5) * 6, y: TOP - 50, fx: 0, fy: 0, risk });
  busy++; refreshButtons(); return true;
}
$('drop').onclick = drop;
$('drop10').onclick = async () => { for (let k = 0; k < 10; k++) { if (!drop()) break; await sleep(170); } };
function stepBalls(dt) {
  for (let i = balls.length - 1; i >= 0; i--) {
    const b = balls[i]; b.t += dt / 0.21; // one row every 0.21 s
    while (b.t >= 1) {
      b.t -= 1; b.row++;
      if (b.row < ROWS) { const key = b.row + ':' + b.path.slice(0, b.row).reduce((a, c) => a + c, 0); pegHit.set(key, 1); tone('peg'); }
      if (b.row >= ROWS) { // landed
        const m = MULT[b.risk][b.k], won = b.bet * m; pay(won);
        flashes.push({ k: b.k, t: 1 }); const li = document.createElement('li'); li.textContent = m + '×'; if (m >= 1) li.className = 'w'; $('history').prepend(li); while ($('history').children.length > 14) $('history').lastChild.remove();
        msg('plMsg', `${m}× ${m >= 1 ? '+' : ''}${fmt(won - b.bet)}`, m > 1 ? 'win' : m === 1 ? 'push' : 'lose'); if (m >= 10) tone('big'); else if (m > 1) tone('win');
        balls.splice(i, 1); busy--; refreshButtons(); break;
      }
    }
    if (b.row >= ROWS || !balls.includes(b)) continue;
    // hop from the peg it just hit to the next one in a little arc
    const r = b.row, sum = b.path.slice(0, Math.max(0, r)).reduce((a, c) => a + c, 0);
    const x0 = r < 0 ? b.x : pegX(r, sum + 1), y0 = r < 0 ? TOP - 50 : pegY(r) - 12;
    const ns = sum + (r >= 0 ? b.path[r] : 0), x1 = r + 1 < ROWS ? pegX(r + 1, ns + 1) : binX(ns), y1 = r + 1 < ROWS ? pegY(r + 1) - 12 : binY + 10;
    const u = b.t, arc = r < 0 ? 0 : Math.sin(u * Math.PI) * 14;
    b.fx = x0 + (x1 - x0) * u; b.fy = y0 + (y1 - y0) * (u * u * 0.6 + u * 0.4) - arc;
  }
}
function drawBoard() {
  const g = px; g.clearRect(0, 0, PW, PH);
  for (let r = 0; r < ROWS; r++) for (let i = 0; i < r + 3; i++) {
    const x = pegX(r, i), y = pegY(r), lit = pegHit.get(r + ':' + (i - 1)) || pegHit.get(r + ':' + i) ? 0 : 0;
    g.fillStyle = 'rgba(255,255,255,.08)'; g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill();
    const chrome=g.createRadialGradient(x-2,y-2,.3,x,y,5);chrome.addColorStop(0,'#fff');chrome.addColorStop(.35,'#b7fff4');chrome.addColorStop(.84,'#3f8494');chrome.addColorStop(1,'#183147');
    g.fillStyle = ArcQuality.q?chrome:'#d9f6f2'; g.beginPath(); g.arc(x, y, 4.5, 0, 7); g.fill();
  }
  for (const [key, v] of pegHit) { const [r, i] = key.split(':').map(Number), x = pegX(r, i + 1), y = pegY(r); g.fillStyle = `rgba(25,195,177,${v * 0.8})`; g.beginPath(); g.arc(x, y, 6 + (1 - v) * 10, 0, 7); g.fill(); }
  const M = MULT[balls.length ? balls[0].risk : risk];
  for (let k = 0; k <= ROWS; k++) {
    const x = binX(k), f = flashes.find((q) => q.k === k), lift = f ? -8 * f.t : 0, c = binColor(M[k]);
    g.fillStyle = c; g.globalAlpha = 0.9; g.beginPath(); g.roundRect(x - 22, binY + lift, 44, 32, 7); g.fill(); g.globalAlpha = 1;
    if (f) { g.fillStyle = `rgba(255,255,255,${f.t * 0.6})`; g.beginPath(); g.roundRect(x - 22, binY + lift, 44, 32, 7); g.fill(); }
    g.fillStyle = '#1a0d00'; g.font = `800 ${M[k] >= 100 ? 12 : 13}px Segoe UI, system-ui`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(M[k] + '×', x, binY + 16 + lift);
  }
  for (const b of balls) {
    const gr = g.createRadialGradient(b.fx - 3, b.fy - 3, 1, b.fx, b.fy, 10); gr.addColorStop(0, '#fff'); gr.addColorStop(0.5, '#ffe36b'); gr.addColorStop(1, '#e09a00');
    g.fillStyle = 'rgba(255,220,80,.25)'; g.beginPath(); g.arc(b.fx, b.fy, 14, 0, 7); g.fill();
    g.fillStyle = gr; g.beginPath(); g.arc(b.fx, b.fy, 9, 0, 7); g.fill();
  }
  g.fillStyle = 'rgba(255,255,255,.18)'; g.beginPath(); g.moveTo(PW / 2 - 26, 8); g.lineTo(PW / 2 + 26, 8); g.lineTo(PW / 2 + 10, 26); g.lineTo(PW / 2 - 10, 26); g.fill(); // the drop chute
}
let lastT = performance.now();
(function loop(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  stepBalls(dt);
  for (const [k, v] of pegHit) { const n = v - dt * 3; if (n <= 0) pegHit.delete(k); else pegHit.set(k, n); }
  for (let i = flashes.length - 1; i >= 0; i--) { flashes[i].t -= dt * 1.5; if (flashes[i].t <= 0) flashes.splice(i, 1); }
  if (tab === 'plinko') drawBoard();
  if (tab === 'dice') drawDice(now);
  requestAnimationFrame(loop);
})(lastT);

/* ======================= DICE ======================= */
// two dice; each bet's payout (stake included) is set so the house keeps about 5%
const WAYS = { 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 7: 6, 8: 5, 9: 4, 10: 3, 11: 2, 12: 1 };
const DBETS = [
  { id: 'under', name: 'Under 7', sub: '2 to 6', pay: 2.3, win: (a, b) => a + b < 7 },
  { id: 'seven', name: 'Lucky 7', sub: 'exactly 7', pay: 5.7, win: (a, b) => a + b === 7 },
  { id: 'over', name: 'Over 7', sub: '8 to 12', pay: 2.3, win: (a, b) => a + b > 7 },
  { id: 'doubles', name: 'Doubles', sub: 'both the same', pay: 5.7, win: (a, b) => a === b },
];
for (const n of [2, 3, 4, 5, 6, 8, 9, 10, 11, 12]) DBETS.push({ id: 'n' + n, name: String(n), exact: n, pay: Math.floor((36 / WAYS[n]) * 0.95 * 10) / 10, win: (a, b) => a + b === n });
let dPick = save.dPick && DBETS.some((d) => d.id === save.dPick) ? save.dPick : 'over';
$('exactRow').innerHTML = '<span>Exact total</span>';
for (const d of DBETS) {
  const b = document.createElement('button'); b.dataset.id = d.id;
  b.innerHTML = d.exact ? `${d.name}<em>${d.pay}×</em>` : `<b>${d.name}</b><small>${d.sub}</small><em>pays ${d.pay}×</em>`;
  b.onclick = () => { if (busy) return; dPick = d.id; save.dPick = dPick; persist(); tone('chip'); markDice(); };
  (d.exact ? $('exactRow') : $('diceBets')).appendChild(b);
}
function markDice() { for (const b of document.querySelectorAll('#diceBets button, #exactRow button')) b.classList.toggle('on', b.dataset.id === dPick); }
markDice();
const dBet = picker('dMinus', 'dPlus', 'dBet', 'diceBet');
const dc = $('dcan'), dg = dc.getContext('2d');
const dice = [{ v: 6, x: 300, y: 150, a: 0.2, tx: 300, ty: 150 }, { v: 1, x: 460, y: 150, a: -0.3, tx: 460, ty: 150 }];
let rolling = null;
function drawDie(g, d, t) {
  const s = 92, tilt = rolling ? Math.sin(t / 40 + d.x) * 0.15 : 0;
  g.save(); g.translate(d.x, d.y); g.rotate(d.a);
  g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.roundRect(-s / 2 + 8, -s / 2 + 12, s, s, 18); g.fill(); // shadow
  g.scale(1, 1 - Math.abs(tilt));
  if(ArcQuality.q){
    g.fillStyle='#92a7b2';g.beginPath();g.roundRect(-s/2,-s/2+5,s,s,18);g.fill();
    g.fillStyle='#c7d9e2';g.beginPath();g.roundRect(-s/2,-s/2+2,s,s,18);g.fill();
  }
  const gr = g.createLinearGradient(-s / 2, -s / 2, s / 2, s / 2); gr.addColorStop(0, '#ffffff'); gr.addColorStop(1, '#dcdfe2');
  g.fillStyle = gr; g.beginPath(); g.roundRect(-s / 2, -s / 2, s, s, 18); g.fill();
  g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 2; g.stroke();
  g.fillStyle = 'rgba(255,255,255,.7)'; g.beginPath(); g.roundRect(-s / 2 + 6, -s / 2 + 5, s - 12, 10, 5); g.fill();
  const P = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] }[d.v];
  for (const [px2, py2] of P) { g.fillStyle = d.v === 1 ? '#d0142c' : '#15181d'; g.beginPath(); g.arc(px2 * 23, py2 * 23, d.v === 1 ? 13 : 9, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.25)'; g.beginPath(); g.arc(px2 * 23 - 2, py2 * 23 - 3, 3, 0, 7); g.fill(); }
  g.restore();
}
function drawDice(t) {
  dg.clearRect(0, 0, dc.width, dc.height);
  if (rolling) {
    const u = Math.min(1, (t - rolling.t0) / rolling.dur);
    for (const [i, d] of dice.entries()) {
      const e = 1 - Math.pow(1 - u, 2.4);
      d.x = rolling.sx[i] + (d.tx - rolling.sx[i]) * e; d.y = d.ty - Math.abs(Math.sin(u * Math.PI * 3)) * (1 - u) * 90;
      d.a = rolling.sa[i] + (1 - e) * 12 * (i ? -1 : 1);
      if (u < 0.85 && Math.random() < 0.35) d.v = 1 + rnd(6); else if (u >= 0.85) d.v = rolling.res[i];
    }
    if (u >= 1) { const r = rolling; rolling = null; r.done(); }
  }
  for (const d of dice) drawDie(dg, d, t);
  if (!rolling && lastRoll) { dg.fillStyle = 'rgba(255,255,255,.9)'; dg.font = '800 30px Segoe UI, system-ui'; dg.textAlign = 'center'; dg.fillText(lastRoll[0] + lastRoll[1], dc.width / 2, 40); }
}
let lastRoll = null;
async function roll() {
  const bet = dBet(), B = DBETS.find((d) => d.id === dPick);
  if (busy || !B || !take(bet)) return;
  busy++; refreshButtons(); msg('diceMsg', ''); lastRoll = null; tone('dice');
  const res = [1 + rnd(6), 1 + rnd(6)];
  dice[0].tx = 270 + Math.random() * 90; dice[1].tx = 420 + Math.random() * 90; dice[0].ty = 140 + Math.random() * 60; dice[1].ty = 140 + Math.random() * 60;
  await new Promise((done) => { rolling = { t0: performance.now(), dur: 1100, sx: [-60, -10], sa: [Math.random() * 6, Math.random() * 6], res, done }; dice[0].x = -60; dice[1].x = -10; });
  tone('stop'); lastRoll = res;
  const won = B.win(res[0], res[1]), sum = res[0] + res[1];
  const li = document.createElement('li'); li.textContent = sum; if (won) li.className = 'w'; $('dHistory').prepend(li); while ($('dHistory').children.length > 10) $('dHistory').lastChild.remove();
  if (won) { const w = bet * B.pay; pay(w); msg('diceMsg', `${res[0]} + ${res[1]} = ${sum}. ${B.name} wins!  +${fmt(w - bet)}`, 'win'); tone(B.pay > 6 ? 'big' : 'win'); }
  else { msg('diceMsg', `${res[0]} + ${res[1]} = ${sum}. ${B.exact ? 'Not ' + B.name : B.name + ' loses'}`, 'lose'); tone('lose'); }
  busy--; refreshButtons();
}
$('roll').onclick = roll;

/* ---------- buttons and keys ---------- */
function refreshButtons() {
  const st = BJ.state, playing = st === 'play';
  $('bjDeal').hidden = playing || st === 'dealer'; $('bjClear').hidden = $('bjRebet').hidden = playing || st === 'dealer';
  $('bjHit').hidden = $('bjStand').hidden = $('bjDouble').hidden = !playing;
  $('bjDeal').disabled = !(BJ.bet > 0 || (BJ.last && BJ.last <= bal)) || (st !== 'bet' && st !== 'done');
  $('bjDouble').disabled = BJ.p.length !== 2 || bal < BJ.bet;
  $('bjRebet').disabled = !BJ.last || BJ.last > bal || BJ.bet > 0;
  for (const b of $('bjChips').children) b.disabled = (st !== 'bet' && st !== 'done') || BJ.bet + +b.dataset.v > bal;
  $('spin').disabled = !!busy || bal < slotBet(); $('auto').disabled = !!busy || bal < slotBet();
  $('drop').disabled = bal < plBet(); $('drop10').disabled = bal < plBet();
  $('roll').disabled = !!busy || bal < dBet();
  updateRefill();
}
addEventListener('keydown', (e) => {
  if (e.repeat && e.code !== 'Space') return;
  const k = e.code;
  if (tab === 'bj') { if (k === 'KeyH') $('bjHit').click(); else if (k === 'KeyS') $('bjStand').click(); else if (k === 'KeyD') $('bjDouble').click(); else if (k === 'Enter' || k === 'Space') { if (!$('bjDeal').hidden) $('bjDeal').click(); } }
  else if (k === 'Space') { e.preventDefault(); ({ slots: $('spin'), plinko: $('drop'), dice: $('roll') })[tab].click(); }
});
for (const id of ['sMinus', 'sPlus', 'pMinus', 'pPlus', 'dMinus', 'dPlus']) $(id).addEventListener('click', refreshButtons);
newShoe(); drawBet(); setBal(bal); drawReels();
// poker lives in its own file
import { initPoker } from './poker.js';
const poker = initPoker({ take, pay, tone, fmt, rnd, getBal: () => bal, setBusy: (d) => { busy += d; refreshButtons(); }, save, persist, $ });
if (save.tab && save.tab !== 'bj') document.querySelector(`#tabs button[data-tab="${save.tab}"]`)?.click();
window.__ll = { get bal() { return bal; }, setBal, BJ, STRIPS, PAY3, MULT, DBETS };
window.__pk = poker;

ArcQuality.bind(null,()=>{document.body.dataset.visual=String(ArcQuality.q);document.body.style.setProperty('--weave',(.035+.021*ArcQuality.q).toString());},true);
