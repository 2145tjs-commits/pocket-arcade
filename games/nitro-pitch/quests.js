// Nitro Pitch quests: daily and weekly challenges that rotate, plus a fixed set of season challenges that unlock
// garage items. Progress is tracked from match events for the local player(s) and saved in localStorage.
// All quest names, goals and rewards here are Nitro Pitch's own.

const KEY = 'nitro-pitch-quests-1';

// what each stat counts (all for the local player's car)
export const STAT_LABEL = {
  matches: 'Matches played', wins: 'Wins', goals: 'Goals', assists: 'Assists', saves: 'Saves', demos: 'Demolitions',
  aerialGoals: 'Aerial goals', fastGoals: 'Goals over 100 km/h', touches: 'Ball touches', bigPads: 'Full boosts collected',
  flips: 'Flips', hatTricks: 'Hat tricks', mvps: 'MVPs', cleanSheets: 'Wins without conceding', overtimeWins: 'Overtime wins', teamWins: '2v2 or 3v3 wins',
};

const DAILY_POOL = [
  { id: 'd-play', name: 'Warm-Up', stat: 'matches', n: 2, xp: 300 },
  { id: 'd-goals', name: 'On Target', stat: 'goals', n: 3, xp: 400 },
  { id: 'd-saves', name: 'Last Line', stat: 'saves', n: 3, xp: 400 },
  { id: 'd-assists', name: 'Set It Up', stat: 'assists', n: 2, xp: 400 },
  { id: 'd-pads', name: 'Topped Up', stat: 'bigPads', n: 10, xp: 300 },
  { id: 'd-flips', name: 'Flip Happy', stat: 'flips', n: 25, xp: 300 },
  { id: 'd-touch', name: 'Keep It Close', stat: 'touches', n: 60, xp: 300 },
  { id: 'd-demos', name: 'Bumper Cars', stat: 'demos', n: 3, xp: 400 },
  { id: 'd-win', name: 'Get the W', stat: 'wins', n: 1, xp: 500 },
];
const WEEKLY_POOL = [
  { id: 'w-goals', name: 'Goal Machine', stat: 'goals', n: 15, xp: 1200, unlock: ['explosion', 'firework'] },
  { id: 'w-saves', name: 'Locked Down', stat: 'saves', n: 12, xp: 1200, unlock: ['boost', 'bubbles'] },
  { id: 'w-wins', name: 'Winning Week', stat: 'wins', n: 6, xp: 1500, unlock: ['explosion', 'supernova'] },
  { id: 'w-aerial', name: 'Up and Over', stat: 'aerialGoals', n: 3, xp: 1500, unlock: ['boost', 'comet'] },
  { id: 'w-demos', name: 'Wrecking Crew', stat: 'demos', n: 12, xp: 1200, unlock: ['explosion', 'thunder'] },
  { id: 'w-play', name: 'Regular', stat: 'matches', n: 12, xp: 1000, unlock: ['boost', 'smoke'] },
  { id: 'w-assists', name: 'Playmaker', stat: 'assists', n: 8, xp: 1200, unlock: ['boost', 'sparkle'] },
  { id: 'w-fast', name: 'Rocket Shots', stat: 'fastGoals', n: 5, xp: 1500, unlock: ['boost', 'lightning'] },
  { id: 'w-flips', name: 'Acrobat', stat: 'flips', n: 150, xp: 1000, unlock: ['explosion', 'pixel'] },
];
// season challenges never reset; each unlocks something in the garage
export const SEASON = [
  { id: 's-rookie', name: 'Rookie Season', stat: 'matches', n: 5, xp: 800, unlock: ['topper', 'cap'] },
  { id: 's-first', name: 'Off the Mark', stat: 'goals', n: 10, xp: 800, unlock: ['finish', 'matte'] },
  { id: 's-clean', name: 'Clean Sheet', stat: 'cleanSheets', n: 1, xp: 1000, unlock: ['finish', 'metal'] },
  { id: 's-hat', name: 'Hat Trick Hero', stat: 'hatTricks', n: 1, xp: 1200, unlock: ['topper', 'crown'] },
  { id: 's-ot', name: 'Sudden Death', stat: 'overtimeWins', n: 1, xp: 1200, unlock: ['topper', 'antenna'] },
  { id: 's-sky', name: 'Sky High', stat: 'aerialGoals', n: 5, xp: 1500, unlock: ['topper', 'halo'] },
  { id: 's-speed', name: 'Speed Demon', stat: 'fastGoals', n: 10, xp: 1500, unlock: ['boost', 'plasma'] },
  { id: 's-team', name: 'Squad Goals', stat: 'teamWins', n: 10, xp: 1500, unlock: ['wheels', 'neon'] },
  { id: 's-wall', name: 'The Wall', stat: 'saves', n: 50, xp: 2000, unlock: ['finish', 'pearl'] },
  { id: 's-demo', name: 'Demolition Derby', stat: 'demos', n: 25, xp: 2000, unlock: ['topper', 'fin'] },
  { id: 's-champ', name: 'Champion', stat: 'wins', n: 25, xp: 2500, unlock: ['wheels', 'gilded'] },
  { id: 's-mvp', name: 'Most Valuable', stat: 'mvps', n: 10, xp: 2500, unlock: ['boost', 'prism'] },
  { id: 's-100', name: 'Centurion', stat: 'goals', n: 100, xp: 4000, unlock: ['finish', 'mirror'] },
  { id: 's-magnet', name: 'Ball Magnet', stat: 'touches', n: 500, xp: 2000, unlock: ['explosion', 'blackhole'] },
  { id: 's-flyer', name: 'Frequent Flyer', stat: 'aerialGoals', n: 15, xp: 3000, unlock: ['explosion', 'thunder'] },
];
// levelling up (every 2000 XP) also hands out rewards, so the weekly items can be earned even if their quest isn't up this week
export const LEVEL_REWARDS = [
  [2, ['explosion', 'fountain']], [3, ['boost', 'embers']], [4, ['explosion', 'firework']], [5, ['boost', 'sparkle']], [6, ['explosion', 'supernova']],
  [7, ['boost', 'bubbles']], [8, ['explosion', 'pixel']], [9, ['boost', 'comet']], [10, ['boost', 'smoke']], [11, ['boost', 'lightning']], [12, ['explosion', 'blackhole']], [13, ['explosion', 'thunder']],
];

// small seeded shuffle so everyone gets the same picks on the same day/week
const seeded = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const pick = (pool, n, seed) => { const r = seeded(seed), a = [...pool]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, n); };
const hash = (s) => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return h; };
function dayKey(d = new Date()) { return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; }
function weekKey(d = new Date()) { const t = new Date(d.getFullYear(), d.getMonth(), d.getDate()); const day = (t.getDay() + 6) % 7; t.setDate(t.getDate() - day); return `w${t.getFullYear()}-${t.getMonth() + 1}-${t.getDate()}`; }
function nextReset(kind) { const d = new Date(); const t = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1); if (kind === 'weekly') { const day = (d.getDay() + 6) % 7; t.setDate(t.getDate() + (6 - day)); } return t - d; }

let Q;
const levelOf = (xp) => Math.floor(xp / 2000) + 1;
function load() {
  try { Q = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { Q = null; }
  Q ||= {}; Q.totals ||= {}; Q.xp ||= 0; Q.done ||= {}; Q.unlocked ||= {};
  const dk = dayKey(), wk = weekKey();
  if (!Q.daily || Q.daily.key !== dk) Q.daily = { key: dk, prog: {}, done: {} };
  if (!Q.weekly || Q.weekly.key !== wk) Q.weekly = { key: wk, prog: {}, done: {} };
  // anyone already past a level gets its reward
  for (const [l, rw] of LEVEL_REWARDS) if (l <= levelOf(Q.xp)) Q.unlocked[rw.join(':')] = true;
}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(Q)); } catch { /* blocked */ } };

export const dailyQuests = () => { load(); return pick(DAILY_POOL, 3, hash(Q.daily.key)); };
export const weeklyQuests = () => { load(); return pick(WEEKLY_POOL, 4, hash(Q.weekly.key)); };
export const level = () => ({ level: levelOf(Q.xp), into: Q.xp % 2000, per: 2000, xp: Q.xp, next: LEVEL_REWARDS.find(([l]) => l > levelOf(Q.xp)) || null });
export const isUnlocked = (slot, id) => !!Q.unlocked[`${slot}:${id}`];
export const resetIn = nextReset;

// progress for a quest of a kind
export function progress(kind, q) {
  if (kind === 'season') return { n: Math.min(q.n, Q.totals[q.stat] || 0), done: !!Q.done[q.id] };
  const P = kind === 'daily' ? Q.daily : Q.weekly;
  return { n: Math.min(q.n, P.prog[q.stat] || 0), done: !!P.done[q.id] };
}

// add a batch of stat increments (one match's worth); returns quests completed by it
export function record(add) {
  load();
  const finished = [];
  for (const [stat, v] of Object.entries(add)) {
    if (!v) continue;
    Q.totals[stat] = (Q.totals[stat] || 0) + v;
    Q.daily.prog[stat] = (Q.daily.prog[stat] || 0) + v;
    Q.weekly.prog[stat] = (Q.weekly.prog[stat] || 0) + v;
  }
  const lvBefore = levelOf(Q.xp);
  const check = (list, P, kind) => { for (const q of list) { const have = kind === 'season' ? Q.totals[q.stat] || 0 : P.prog[q.stat] || 0, doneMap = kind === 'season' ? Q.done : P.done;
    if (!doneMap[q.id] && have >= q.n) { doneMap[q.id] = true; Q.xp += q.xp; if (q.unlock) Q.unlocked[q.unlock.join(':')] = true; finished.push({ ...q, kind }); } } };
  check(pick(DAILY_POOL, 3, hash(Q.daily.key)), Q.daily, 'daily');
  check(pick(WEEKLY_POOL, 4, hash(Q.weekly.key)), Q.weekly, 'weekly');
  check(SEASON, null, 'season');
  for (const [l, rw] of LEVEL_REWARDS) if (l > lvBefore && l <= levelOf(Q.xp)) { Q.unlocked[rw.join(':')] = true; finished.push({ id: 'lv' + l, name: `Level ${l}`, xp: 0, unlock: rw, kind: 'level' }); }
  save();
  return finished;
}
// every way to earn an item (empty = free from the start)
export function rewardSources(slot, id) {
  const hit = (q) => q.unlock && q.unlock[0] === slot && q.unlock[1] === id, out = [];
  for (const q of SEASON) if (hit(q)) out.push(`season quest “${q.name}”`);
  for (const q of WEEKLY_POOL) if (hit(q)) out.push(`weekly quest “${q.name}”`);
  for (const [l, rw] of LEVEL_REWARDS) if (rw[0] === slot && rw[1] === id) out.push(`reaching level ${l}`);
  return out;
}

load();
