// Game modes. Every rule here is worked out the same way on every machine from the same kill events,
// so an online match agrees on scores, rifles, lives and who the Mark is without any extra messages.
export const LADDER = ['shrike', 'wren', 'harrier', 'marten', 'pointer', 'magpie', 'heron', 'owl', 'bison', 'rusty']; // ends on one shot and iron sights
export const LIVES = 3, LONG_MIN = 50;
export const MODES = {
  hunt: { n: 'Hunt', d: 'Everyone for themselves. First to the goal wins.', goal: (g) => g },
  head: { n: 'Headhunter', d: 'Only headshots and knife kills score. A body shot still drops them, but it counts for nothing.', goal: (g) => (g ? Math.max(5, g / 2 | 0) : 0) },
  long: { n: 'Long Shot', d: `Every kill scores its distance in metres. Anything closer than ${LONG_MIN} m scores nothing.`, goal: (g) => g * 100, unit: ' m' },
  chamber: { n: 'One in the Chamber', d: 'One round and no reloads. Every kill gives you one more. Miss, and all you have left is the knife.', goal: (g) => g },
  mark: { n: 'The Mark', d: 'The first kill makes you the Mark, and everyone can see where the Mark is. Only the Mark scores. Kill the Mark to take it.', goal: (g) => (g ? Math.max(5, g / 2 | 0) : 0) },
  ladder: { n: 'Rifle Ladder', d: `Every kill hands you the next rifle, all ${LADDER.length} of them, ending on Old Rusty. A knife kill knocks your victim down a rung.`, goal: () => LADDER.length, fixed: true },
  team: { n: '4v4', d: 'Blue against Red, four a side. Bots fill the empty places. No friendly fire, your team is always marked, and team kills count. First team to the goal wins.', goal: (g) => g * 2, bots: 7 },
  last: { n: 'Last Ghillie Standing', d: `${LIVES} lives each, and nobody comes back after their last. The last one still hidden wins.`, goal: () => 0, fixed: true },
};
export const modeOf = (m) => MODES[m && m.mode] || MODES.hunt;
export const TEAMS = [{ n: 'Blue', c: '#5aa9ff' }, { n: 'Red', c: '#ff6b5a' }];
export const mate = (m, a, b) => !!(m && m.mode === 'team' && a && b && a !== b && a.team !== undefined && a.team === b.team);
export const ladderGun = (a) => LADDER[Math.min(a.rung || 0, LADDER.length - 1)];
// what the leaderboard sorts by
export function scoreOf(match, a) {
  const k = match && match.mode; if (k === 'head' || k === 'long' || k === 'mark' || k === 'ladder') return a.score || 0;
  if (k === 'last') return (a.out ? 0 : 1e4) + (a.lives ?? LIVES) * 100 + a.kills; return a.kills;
}
export function scoreText(match, a) {
  const k = match && match.mode; if (k === 'long') return `${a.score || 0} m`; if (k === 'ladder') return `${Math.min(a.rung || 0, LADDER.length)}/${LADDER.length}`;
  if (k === 'last') return a.out ? 'out' : '♥'.repeat(Math.max(0, a.lives ?? LIVES)); return String(scoreOf(match, a));
}
// one kill, under this mode's rules. Returns what changed so the game can tell the players
export function modeKill(match, e, vic, by, byId) {
  const k = match.mode, out = {}; if (!k || k === 'hunt') return out;
  if (k === 'team') { if (by.team === 0 || by.team === 1) match.ts[by.team]++; return out; }
  if (k === 'head') { if (e.h || e.w) by.score = (by.score || 0) + 1; else out.body = true; }
  else if (k === 'long') { const m = e.w ? 0 : e.d >= LONG_MIN ? e.d : 0; by.score = (by.score || 0) + m; out.metres = m; }
  else if (k === 'chamber') { by.ammo = Math.min((by.ammo || 0) + 1, by.gun.mag); out.round = true; }
  else if (k === 'mark') {
    const was = match.marked ?? null; if (was === null || was === vic.id || was === by.id) by.score = (by.score || 0) + 1;
    if (was === null || was === vic.id) { match.marked = by.id; out.newMark = by; out.oldMark = was === null ? null : vic; }
  } else if (k === 'ladder') {
    by.rung = Math.min(LADDER.length, (by.rung || 0) + 1); by.score = by.rung; out.up = by;
    if (e.w && (vic.rung || 0) > 0) { vic.rung--; vic.score = vic.rung; out.down = vic; }
  } else if (k === 'last') { vic.lives = (vic.lives ?? LIVES) - 1; if (vic.lives <= 0) { vic.out = true; out.out = vic; } }
  return out;
}
