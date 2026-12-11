// Texas Hold'em for Lucky Lane: you and five bots at a 5/10 no-limit table, with play chips.
// The bots judge their hands by dealing the rest of the hand out a few hundred times (Monte Carlo) and
// weighing that against the price of calling; each has a style (tight, loose, aggressive, tricky).
const SUITS = ['♠', '♥', '♦', '♣'], RN = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
const rname = (r) => RN[r] || String(r);
const NAMES = ['Maya', 'Dex', 'Rosa', 'Kai', 'Otto', 'Lena', 'Rex', 'Ivy', 'Jules', 'Nova', 'Theo', 'Zara', 'Finn', 'Uma', 'Hugo', 'Pia', 'Cole', 'Sage'];
const STYLES = {
  rock: { tight: 0.1, aggro: 0.25, bluff: 0.02, label: 'tight' },
  calling: { tight: -0.06, aggro: 0.15, bluff: 0.03, label: 'loose' },
  shark: { tight: 0.02, aggro: 0.6, bluff: 0.08, label: 'aggressive' },
  maniac: { tight: -0.1, aggro: 0.75, bluff: 0.18, label: 'wild' },
  pro: { tight: 0.04, aggro: 0.45, bluff: 0.1, label: 'tricky' },
};
const SB = 5, BB = 10;
// seat positions round the table, as % of the table box; seat 0 is you
const SEATPOS = [[50, 88], [9, 66], [12, 20], [50, 5], [88, 20], [91, 66]];
// on a phone the table stands upright: two seats down each side
const SEATPOS_TALL = [[50, 90], [11, 66], [11, 31], [50, 6], [89, 31], [89, 66]];
const narrow = () => matchMedia('(max-width: 700px)').matches;

/* ---------- hand strength: the best five of seven cards, as one comparable number ---------- */
const CAT = ['High card', 'Pair', 'Two pair', 'Three of a kind', 'Straight', 'Flush', 'Full house', 'Four of a kind', 'Straight flush'];
function straightTop(mask) { // mask of ranks (bit r), aces also count low
  if (mask & (1 << 14)) mask |= 2;
  for (let r = 14; r >= 5; r--) { const m = 0b11111 << (r - 4); if ((mask & m) === m) return r; }
  return 0;
}
export function eval7(cards) {
  const cnt = new Array(15).fill(0), suitMask = [0, 0, 0, 0], suitN = [0, 0, 0, 0]; let mask = 0;
  for (const c of cards) { cnt[c.r]++; mask |= 1 << c.r; suitMask[c.s] |= 1 << c.r; suitN[c.s]++; }
  const score = (cat, ks) => { let v = cat; for (let i = 0; i < 5; i++) v = v * 16 + (ks[i] || 0); return v; };
  const fs = suitN.findIndex((n) => n >= 5);
  if (fs >= 0) { const sf = straightTop(suitMask[fs]); if (sf) return score(8, [sf]); }
  const quads = [], trips = [], pairs = [], singles = [];
  for (let r = 14; r >= 2; r--) { const n = cnt[r]; if (n === 4) quads.push(r); else if (n === 3) trips.push(r); else if (n === 2) pairs.push(r); else if (n === 1) singles.push(r); }
  if (quads.length) { const k = [...trips, ...pairs, ...singles].sort((a, b) => b - a)[0]; return score(7, [quads[0], k]); }
  if (trips.length && (trips.length > 1 || pairs.length)) return score(6, [trips[0], trips.length > 1 ? Math.max(trips[1], pairs[0] || 0) : pairs[0]]);
  if (fs >= 0) { const ks = []; for (let r = 14; r >= 2 && ks.length < 5; r--) if (suitMask[fs] & (1 << r)) ks.push(r); return score(5, ks); }
  const st = straightTop(mask); if (st) return score(4, [st]);
  if (trips.length) return score(3, [trips[0], ...singles.slice(0, 2)]);
  if (pairs.length >= 2) { const k = [...pairs.slice(2), ...singles].sort((a, b) => b - a)[0]; return score(2, [pairs[0], pairs[1], k]); }
  if (pairs.length) return score(1, [pairs[0], ...singles.slice(0, 3)]);
  return score(0, singles.slice(0, 5));
}
export const catOf = (v) => Math.floor(v / 16 ** 5);
function describe(v) {
  const c = catOf(v), k = []; let x = v; for (let i = 0; i < 5; i++) { k.unshift(x % 16); x = Math.floor(x / 16); }
  const pl = (r) => (r === 6 ? 'Sixes' : rname(r) === String(r) ? r + 's' : { J: 'Jacks', Q: 'Queens', K: 'Kings', A: 'Aces' }[rname(r)]);
  switch (c) {
    case 8: return k[0] === 14 ? 'Royal flush' : `Straight flush, ${rname(k[0])} high`;
    case 7: return `Four ${pl(k[0])}`; case 6: return `Full house, ${pl(k[0])} full of ${pl(k[1])}`;
    case 5: return `Flush, ${rname(k[0])} high`; case 4: return `Straight, ${rname(k[0])} high`;
    case 3: return `Three ${pl(k[0])}`; case 2: return `Two pair, ${pl(k[0])} and ${pl(k[1])}`;
    case 1: return `Pair of ${pl(k[0])}`; default: return `${rname(k[0])} high`;
  }
}

export function initPoker(api) {
  const { take, pay, tone, fmt, rnd, getBal, setBusy, save, persist, $ } = api;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const root = $('pokerTable');

  // any chips still sitting at the table from last time go back to the bank
  if (save.pokerStack > 0) { pay(save.pokerStack); save.pokerStack = 0; persist(); }

  const P = { seats: [], button: rnd(6), board: [], deck: [], pot: 0, hand: 0, running: false, wantLeave: false, buyin: 500 };
  const usedNames = new Set();
  function newBot(i) {
    let n; do n = NAMES[rnd(NAMES.length)]; while (usedNames.has(n)); usedNames.add(n);
    const keys = Object.keys(STYLES), st = keys[rnd(keys.length)];
    return { id: i, name: n, bot: true, style: STYLES[st], stack: 400 + rnd(9) * 100, cards: [], folded: false, allIn: false, bet: 0, total: 0, out: false };
  }
  function shuffle() { const d = []; for (let s = 0; s < 4; s++) for (let r = 2; r <= 14; r++) d.push({ r, s }); for (let i = d.length - 1; i > 0; i--) { const j = rnd(i + 1); [d[i], d[j]] = [d[j], d[i]]; } return d; }

  /* ---------- drawing ---------- */
  function cardHTML(c, cls = '') {
    if (!c) return `<div class="pcard back ${cls}"></div>`;
    const red = c.s === 1 || c.s === 2;
    return `<div class="pcard ${red ? 'red' : ''} ${cls}"><b>${rname(c.r)}</b><i>${SUITS[c.s]}</i><span>${SUITS[c.s]}</span></div>`;
  }
  function chipsHTML(n) { // a small stack of chips for a bet
    let h = '', left = n, k = 0; for (const v of [500, 100, 25, 5, 1]) while (left >= v && k < 8) { h += `<i class="chip c${v}" style="bottom:${k * 3}px"></i>`; left -= v; k++; }
    return `<span class="bstack">${h}</span><em>${fmt(n)}</em>`;
  }
  const betSpot = (x, y) => { const n = narrow(), dx = 50 - x, dy = (50 - y) * (n ? 0.9 : 0.55), l = Math.hypot(dx, dy) || 1; return `left:calc(50% + ${(dx / l) * (n ? 52 : 95)}px);top:calc(50% + ${(dy / l) * (n ? 46 : 70)}px);transform:translate(-50%,-50%)`; };
  function render(reveal = false) {
    root.querySelectorAll('.pseat').forEach((e) => e.remove());
    P.seats.forEach((p, i) => {
      if (!p) return;
      const [x, y] = (narrow() ? SEATPOS_TALL : SEATPOS)[i], el = document.createElement('div');
      el.className = 'pseat' + (p.folded ? ' folded' : '') + (P.turn === i ? ' turn' : '') + (p.winner ? ' winner' : '') + (i === 0 ? ' me' : '') + (p.out ? ' out' : '');
      el.style.left = x + '%'; el.style.top = y + '%';
      const show = i === 0 || (reveal && !p.folded) || p.showCards;
      const cards = p.cards.length ? `<div class="pcards">${p.cards.map((c) => cardHTML(show ? c : null, show && p.best && !p.best.includes(c) && reveal ? 'dim' : '')).join('')}</div>` : '<div class="pcards"></div>';
      el.innerHTML = `${cards}<div class="plate"><div class="nm">${p.name}${p.bot ? `<small>${p.style.label}</small>` : ''}</div><div class="st">${p.out ? 'out' : fmt(p.stack)}</div>${i === P.button ? '<span class="dbtn">D</span>' : ''}${p.say ? `<div class="say">${p.say}</div>` : ''}</div>` + (p.bet ? `<div class="pbet" style="${i === 0 ? '' : betSpot(x, y)}">${chipsHTML(p.bet)}</div>` : '') + (p.handName && reveal ? `<div class="hname">${p.handName}</div>` : '');
      root.appendChild(el);
    });
    $('pBoard').innerHTML = [0, 1, 2, 3, 4].map((i) => (P.board[i] ? cardHTML(P.board[i], P.best && !P.best.includes(P.board[i]) ? 'dim' : '') : '<div class="pcard slot"></div>')).join('');
    const live = P.seats.reduce((a, p) => a + (p ? p.bet : 0), 0);
    $('pPot').innerHTML = P.pot + live ? `Pot <b>${fmt(P.pot + live)}</b>` : '';
    $('pStackInfo').textContent = P.seats[0] && !P.seats[0].out ? `At the table: ${fmt(P.seats[0].stack)}` : '';
  }

  /* ---------- seating ---------- */
  function sit() {
    const amt = Math.min(P.buyin, getBal());
    if (amt < BB * 10 || !take(amt)) return;
    P.seats = [{ id: 0, name: 'You', bot: false, stack: amt, cards: [], folded: false, allIn: false, bet: 0, total: 0 }];
    for (let i = 1; i < 6; i++) P.seats.push(newBot(i));
    save.pokerStack = amt; persist();
    $('pSit').hidden = true; $('pLeave').hidden = false; $('pLeave').disabled = false;
    tone('chip'); render(); loop();
  }
  function cashOut() {
    const me = P.seats[0]; if (!me) return;
    pay(me.stack); me.stack = 0; save.pokerStack = 0; persist();
    P.seats = []; P.board = []; P.pot = 0; render();
    $('pSit').hidden = false; $('pLeave').hidden = true; $('pAct').hidden = true; msg('');
  }
  $('pSitBtn').onclick = sit;
  $('pLeave').onclick = () => { if (P.running) { P.wantLeave = true; if (resolveMe) resolveMe({ type: 'fold' }); $('pLeave').disabled = true; msg('You will leave after this hand'); } else cashOut(); };
  for (const b of document.querySelectorAll('#pBuy button')) b.onclick = () => { P.buyin = +b.dataset.v; for (const x of document.querySelectorAll('#pBuy button')) x.classList.toggle('on', x === b); };
  const msg = (t, cls = '') => { const m = $('pMsg'); m.textContent = t; m.className = 'msg ' + cls; };

  /* ---------- the game loop ---------- */
  async function loop() {
    while (P.seats.length && !P.wantLeave) {
      const me = P.seats[0];
      if (me.stack <= 0) { msg('You are out of chips at this table. Buy in again to keep playing', 'lose'); P.seats = []; P.board = []; P.best = null; P.pot = 0; save.pokerStack = 0; persist(); $('pSit').hidden = false; $('pLeave').hidden = true; render(); return; }
      while ($('poker').hidden && !P.wantLeave) await sleep(300);
      if (P.wantLeave) break;
      await playHand();
      await sleep(2200);
      // busted bots leave; new players sit down
      for (let i = 1; i < 6; i++) if (P.seats[i].stack <= 0) { usedNames.delete(P.seats[i].name); P.seats[i] = newBot(i); }
    }
    if (P.wantLeave) { P.wantLeave = false; cashOut(); }
  }
  const active = () => P.seats.filter((p) => !p.folded && !p.out);
  const nextSeat = (i, pred) => { for (let k = 1; k <= 6; k++) { const j = (i + k) % 6; if (pred(P.seats[j], j)) return j; } return -1; };

  async function playHand() {
    P.running = true; setBusy(1); P.hand++;
    for (const p of P.seats) Object.assign(p, { cards: [], folded: p.stack <= 0, out: p.stack <= 0, allIn: false, bet: 0, total: 0, say: '', winner: false, best: null, handName: '', showCards: false });
    P.board = []; P.pot = 0; P.best = null; P.deck = shuffle(); msg('');
    save.pokerStack = P.seats[0].stack; persist();
    P.button = nextSeat(P.button, (p) => !p.out);
    const heads = active().length === 2;
    const sb = heads ? P.button : nextSeat(P.button, (p) => !p.out), bb = nextSeat(sb, (p) => !p.out);
    post(sb, SB, 'Small blind'); post(bb, BB, 'Big blind');
    render(); tone('chip'); await sleep(400);
    for (let round = 0; round < 2; round++) for (let k = 1; k <= 6; k++) { const p = P.seats[(P.button + k) % 6]; if (!p.out) { p.cards.push(P.deck.pop()); render(); tone('card'); await sleep(90); } }
    P.cur = BB; P.minRaise = BB;
    let done = await betting(nextSeat(bb, (p) => !p.out));
    for (const [n, name] of [[3, 'Flop'], [1, 'Turn'], [1, 'River']]) {
      if (done) break;
      collect(); P.deck.pop(); for (let k = 0; k < n; k++) { P.board.push(P.deck.pop()); render(); tone('card'); await sleep(260); }
      P.cur = 0; P.minRaise = BB;
      if (active().filter((p) => !p.allIn).length >= 2) done = await betting(nextSeat(P.button, (p) => !p.out && !p.folded));
      else await sleep(700); // everyone left is all in: just run the cards out
    }
    collect(); render();
    await showdown();
    P.running = false; setBusy(-1); P.turn = -1;
    save.pokerStack = P.seats[0] ? P.seats[0].stack : 0; persist();
  }
  function post(i, amt, label) { const p = P.seats[i], a = Math.min(amt, p.stack); p.stack -= a; p.bet += a; p.total += a; if (!p.stack) p.allIn = true; p.say = label; }
  function collect() { for (const p of P.seats) { P.pot += p.bet; p.bet = 0; } }

  // one betting round; returns true if the hand is over (everyone else folded)
  async function betting(start) {
    if (start < 0) return active().length < 2;
    const acted = new Set(); let i = start;
    for (let guard = 0; guard < 200; guard++) {
      if (active().length < 2) return true;
      const p = P.seats[i];
      if (!p.out && !p.folded && !p.allIn) {
        const need = P.cur - p.bet;
        if (acted.has(i) && need === 0) { // everyone has matched: round over
          if ([...P.seats.keys()].every((j) => { const q = P.seats[j]; return q.out || q.folded || q.allIn || (acted.has(j) && q.bet === P.cur); })) return false;
        }
        P.turn = i; render();
        const a = p.bot ? await botAct(p) : await humanAct(p);
        acted.add(i);
        if (a.type === 'fold') { p.folded = true; p.say = 'Fold'; tone('stop'); }
        else if (a.type === 'call') { const c = Math.min(need, p.stack); p.stack -= c; p.bet += c; p.total += c; if (!p.stack) p.allIn = true; p.say = need === 0 ? 'Check' : p.allIn ? 'All in' : `Call ${fmt(c)}`; tone(need ? 'chip' : 'tick'); }
        else { // raise to a.to
          const to = Math.min(a.to, p.bet + p.stack), add = to - p.bet;
          if (to - P.cur >= P.minRaise) P.minRaise = to - P.cur;
          p.stack -= add; p.bet = to; p.total += add; if (!p.stack) p.allIn = true;
          p.say = p.allIn ? 'All in' : (P.cur === 0 ? `Bet ${fmt(to)}` : `Raise to ${fmt(to)}`); P.cur = Math.max(P.cur, to);
          acted.clear(); acted.add(i); tone('chip');
        }
        render(); await sleep(p.bot ? 250 : 150);
      }
      // round ends when every player still able to act has acted and matched
      const waiting = P.seats.some((q, j) => !q.out && !q.folded && !q.allIn && (!acted.has(j) || q.bet < P.cur));
      if (!waiting) return active().length < 2;
      i = (i + 1) % 6;
    }
    return false;
  }

  /* ---------- you ---------- */
  let resolveMe = null;
  function humanAct(p) {
    if (P.wantLeave) return Promise.resolve({ type: 'fold' }); // leaving: fold out of this hand
    const need = P.cur - p.bet, maxTo = p.bet + p.stack, minTo = Math.min(maxTo, P.cur + Math.max(P.minRaise, BB));
    $('pAct').hidden = false;
    $('pFold').hidden = need === 0; // no need to fold when you can check
    $('pCall').textContent = need === 0 ? 'Check' : need >= p.stack ? `Call all in ${fmt(p.stack)}` : `Call ${fmt(need)}`;
    const canRaise = maxTo > P.cur && active().filter((q) => !q.allIn && q !== p).length > 0;
    $('pRaiseBox').hidden = !canRaise;
    const sl = $('pSlider'); sl.min = minTo; sl.max = maxTo; sl.step = 5; sl.value = Math.min(maxTo, Math.max(minTo, P.cur ? P.cur * 3 : Math.round((P.pot + liveBets()) * 0.6 / 5) * 5));
    const upd = () => { const v = +sl.value; $('pRaise').textContent = v >= maxTo ? `All in ${fmt(maxTo)}` : `${P.cur ? 'Raise to' : 'Bet'} ${fmt(v)}`; }; sl.oninput = upd; upd();
    const pot = P.pot + liveBets();
    for (const b of document.querySelectorAll('#pQuick button')) b.onclick = () => {
      const f = b.dataset.f; let v = f === 'min' ? minTo : f === 'all' ? maxTo : P.cur + Math.round(((pot + need) * +f) / 5) * 5;
      sl.value = Math.max(minTo, Math.min(maxTo, v)); upd();
    };
    tone('tick');
    return new Promise((res) => { resolveMe = (a) => { $('pAct').hidden = true; resolveMe = null; res(a); }; });
  }
  const liveBets = () => P.seats.reduce((a, q) => a + q.bet, 0);
  $('pFold').onclick = () => resolveMe && resolveMe({ type: 'fold' });
  $('pCall').onclick = () => resolveMe && resolveMe({ type: 'call' });
  $('pRaise').onclick = () => resolveMe && resolveMe({ type: 'raise', to: +$('pSlider').value });
  addEventListener('keydown', (e) => {
    if (!resolveMe || $('poker').hidden) return;
    if (e.code === 'KeyF' && !$('pFold').hidden) $('pFold').click(); else if (e.code === 'KeyC' || e.code === 'KeyK') $('pCall').click(); else if (e.code === 'KeyR' && !$('pRaiseBox').hidden) $('pRaise').click();
  });

  /* ---------- the bots ---------- */
  function equity(p, sims = 260) { // the share of the pot this hand wins against the players still in, by simulation
    const opp = active().length - 1, known = [...p.cards, ...P.board], seen = new Set(known.map((c) => c.r * 4 + c.s));
    const pool = []; for (let s = 0; s < 4; s++) for (let r = 2; r <= 14; r++) if (!seen.has(r * 4 + s)) pool.push({ r, s });
    let won = 0;
    for (let n = 0; n < sims; n++) {
      for (let k = 0; k < opp * 2 + 5 - P.board.length; k++) { const j = k + Math.floor(Math.random() * (pool.length - k)); [pool[k], pool[j]] = [pool[j], pool[k]]; }
      let at = 0; const board = [...P.board]; while (board.length < 5) board.push(pool[at++]);
      const mine = eval7([...p.cards, ...board]); let best = 0, ties = 0, beaten = false;
      for (let o = 0; o < opp; o++) { const v = eval7([pool[at++], pool[at++], ...board]); if (v > mine) { beaten = true; break; } if (v === mine) ties++; best = Math.max(best, v); }
      if (!beaten) won += 1 / (1 + ties);
    }
    return won / sims;
  }
  async function botAct(p) {
    await sleep(P.seats[0].folded || P.seats[0].out ? 220 + Math.random() * 250 : 450 + Math.random() * 650);
    const st = p.style, need = P.cur - p.bet, pot = P.pot + liveBets(), opp = active().length - 1;
    const eq = equity(p), fair = 1 / (opp + 1); // what an average hand would win
    const odds = need > 0 ? need / (pot + need) : 0;
    const strength = eq - fair; // how far ahead of an average hand
    const r = Math.random(), maxTo = p.bet + p.stack, minTo = Math.min(maxTo, P.cur + Math.max(P.minRaise, BB));
    const raiseTo = (frac) => Math.min(maxTo, Math.max(minTo, P.cur + Math.round(((pot + need) * frac) / 5) * 5));
    // strong: raise (more often when aggressive), sometimes slow-play
    if (strength > 0.28 - st.aggro * 0.1 && maxTo > P.cur && r < 0.55 + st.aggro * 0.4) return { type: 'raise', to: raiseTo(eq > 0.75 && r < 0.3 ? 1.2 : 0.55 + r * 0.5) };
    // bluffs and semi-bluffs, mostly when nobody has bet yet
    if (r < st.bluff * (need === 0 ? 1.6 : 0.6) && maxTo > P.cur && P.board.length < 5) return { type: 'raise', to: raiseTo(0.5 + Math.random() * 0.4) };
    if (need === 0) return { type: 'call' }; // check
    // call when the hand wins often enough for the price
    if (eq > odds + st.tight + (need > p.stack * 0.5 ? 0.08 : 0)) return { type: 'call' };
    // short of the price: fold, though loose players hang on to small bets
    if (need <= BB && eq > 0.12 && st.tight < 0) return { type: 'call' };
    return { type: 'fold' };
  }

  /* ---------- showdown and side pots ---------- */
  async function showdown() {
    const live = active();
    if (live.length === 1) { // everyone else folded
      const w = live[0], amt = P.pot; w.stack += amt; P.pot = 0; w.winner = true; w.say = `Wins ${fmt(amt)}`;
      msg(w.bot ? `${w.name} takes the pot (${fmt(amt)})` : `Everyone folded. You win ${fmt(amt)}!`, w.bot ? '' : 'win'); tone(w.bot ? 'stop' : 'win'); render(); return;
    }
    for (const p of live) { const all = [...p.cards, ...P.board]; p.score = eval7(all); p.handName = describe(p.score); p.best = bestFive(all, p.score); }
    render(true); await sleep(900);
    // build pots in layers by how much each player put in
    const levels = [...new Set(P.seats.filter((p) => !p.out && p.total > 0).map((p) => p.total))].sort((a, b) => a - b);
    let prev = 0; const pots = [];
    for (const lv of levels) {
      const amount = P.seats.reduce((a, p) => a + Math.max(0, Math.min(p.total, lv) - prev), 0);
      const elig = live.filter((p) => p.total >= lv);
      if (amount > 0) { if (elig.length) pots.push({ amount, elig }); else if (pots.length) pots[pots.length - 1].amount += amount; }
      prev = lv;
    }
    const lines = []; let iWon = 0;
    for (const [k, pt] of pots.entries()) {
      const top = Math.max(...pt.elig.map((p) => p.score)), ws = pt.elig.filter((p) => p.score === top), share = Math.floor(pt.amount / ws.length);
      ws.forEach((w, j) => { const a = share + (j === 0 ? pt.amount - share * ws.length : 0); w.stack += a; w.winner = true; if (!w.bot) iWon += a; });
      lines.push(`${ws.map((w) => w.name).join(' & ')} ${ws.length > 1 ? 'split' : ws[0].bot ? 'wins' : 'win'} ${pots.length > 1 ? (k ? 'a side pot' : 'the main pot') : 'the pot'} (${fmt(pt.amount)}) with ${ws[0].handName.toLowerCase()}`);
      P.best = ws[0].best;
    }
    P.pot = 0; for (const p of P.seats) p.say = p.winner ? 'Winner' : '';
    msg(lines.join(' · '), iWon ? 'win' : P.seats[0].folded ? '' : 'lose'); tone(iWon ? 'win' : 'stop'); render(true);
  }
  function bestFive(all, score) { // the five cards that make the hand, for highlighting
    const n = all.length; let best = null;
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) { const five = all.filter((_, i) => i !== a && i !== b); if (eval7(five) === score) { best = five; return best; } }
    return all.slice(0, 5);
  }

  addEventListener('resize', () => render(P.revealed));
  render();
  return { get seated() { return P.seats.length > 0; }, get running() { return P.running; }, P };
}
