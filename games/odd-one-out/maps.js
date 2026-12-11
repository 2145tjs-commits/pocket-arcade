// Odd One Out maps. Each map is a set of rooms (tile rectangles) joined by corridors; the builder turns that into a
// walkable grid plus task spots, vents, the emergency button, the lights panel and decoration.
// Coordinates are in tiles (1 tile = 1 unit). Corridors are 3 tiles wide, laid as an L from one room's centre to another's.

export const MAPS = [
  {
    id: 'deepsea', name: 'Deep-Sea Station', blurb: 'An underwater research base. Portholes, pipes and the hum of the pumps.',
    W: 58, H: 42, hub: 'Mess Hall', lightsRoom: 'Power Room', hat: 'bowl',
    theme: { bg: '#020d14', floor: '#245a6d', floor2: '#1f4f60', wall: '#0a2430', wallTop: '#17475a', line: '#2f7186', accent: '#5ff3ff', dark: '#000a10' },
    rooms: [
      ['Mess Hall', 22, 3, 14, 10], ['Sonar', 42, 3, 11, 8], ['Comms', 44, 16, 10, 8], ['Ballast Pumps', 41, 30, 13, 8],
      ['Storage', 23, 29, 12, 9], ['Med Bay', 8, 29, 10, 8], ['Reactor', 2, 15, 11, 10], ['Engine', 5, 3, 11, 8], ['Power Room', 25, 17, 9, 7],
    ],
    links: [['Mess Hall', 'Sonar'], ['Sonar', 'Comms'], ['Comms', 'Ballast Pumps'], ['Ballast Pumps', 'Storage'], ['Storage', 'Med Bay'],
      ['Med Bay', 'Reactor'], ['Reactor', 'Engine'], ['Engine', 'Mess Hall'], ['Mess Hall', 'Power Room'], ['Power Room', 'Storage'], ['Power Room', 'Comms'], ['Reactor', 'Power Room']],
    vents: [['Engine', 'Reactor', 'Med Bay'], ['Sonar', 'Comms', 'Ballast Pumps'], ['Mess Hall', 'Storage']],
    props: ['porthole', 'pipe', 'crate', 'kelp', 'tank'],
  },
  {
    id: 'mansion', name: 'Haunted Mansion', blurb: 'Creaking floorboards, candlelight and portraits that watch you pass.',
    W: 60, H: 42, hub: 'Grand Hall', lightsRoom: 'Cellar', hat: 'tophat',
    theme: { bg: '#080504', floor: '#5c3b29', floor2: '#523423', wall: '#24150f', wallTop: '#4a2c1f', line: '#6e4630', accent: '#ffcf6b', dark: '#050302' },
    rooms: [
      ['Grand Hall', 22, 14, 16, 12], ['Library', 3, 3, 13, 9], ['Ballroom', 23, 2, 14, 8], ['Kitchen', 44, 3, 12, 9], ['Conservatory', 45, 17, 12, 10],
      ['Bedroom', 44, 31, 12, 8], ['Cellar', 24, 32, 11, 8], ['Study', 4, 30, 11, 9], ['Gallery', 3, 16, 12, 9],
    ],
    links: [['Grand Hall', 'Ballroom'], ['Ballroom', 'Library'], ['Ballroom', 'Kitchen'], ['Kitchen', 'Conservatory'], ['Conservatory', 'Bedroom'],
      ['Bedroom', 'Cellar'], ['Cellar', 'Study'], ['Study', 'Gallery'], ['Gallery', 'Library'], ['Grand Hall', 'Gallery'], ['Grand Hall', 'Conservatory'], ['Grand Hall', 'Cellar']],
    vents: [['Library', 'Study', 'Cellar'], ['Kitchen', 'Bedroom'], ['Gallery', 'Conservatory']],
    props: ['candle', 'rug', 'chair', 'painting', 'clock'],
  },
  {
    id: 'backrooms', name: 'The Backrooms', blurb: 'Endless humming yellow rooms, damp carpet and lights that never stop buzzing.',
    W: 58, H: 44, hub: 'Hub', lightsRoom: 'Breaker Room', hat: 'hardhat',
    theme: { bg: '#141107', floor: '#b5a65c', floor2: '#a99a52', wall: '#6f6430', wallTop: '#cfc173', line: '#c7b96c', accent: '#fff3a0', dark: '#0d0b04' },
    rooms: [
      ['Hub', 23, 17, 12, 10], ['Office', 4, 3, 11, 9], ['Long Hall', 20, 3, 18, 6], ['Pool Room', 43, 3, 12, 10], ['Stairwell', 46, 19, 9, 8],
      ['Breaker Room', 43, 33, 12, 8], ['Warehouse', 21, 33, 16, 9], ['Garage', 3, 32, 12, 9], ['Archive', 3, 17, 11, 9],
    ],
    links: [['Hub', 'Long Hall'], ['Long Hall', 'Office'], ['Long Hall', 'Pool Room'], ['Pool Room', 'Stairwell'], ['Stairwell', 'Breaker Room'],
      ['Breaker Room', 'Warehouse'], ['Warehouse', 'Garage'], ['Garage', 'Archive'], ['Archive', 'Office'], ['Hub', 'Archive'], ['Hub', 'Stairwell'], ['Hub', 'Warehouse']],
    vents: [['Office', 'Garage'], ['Pool Room', 'Breaker Room', 'Hub'], ['Archive', 'Warehouse']],
    props: ['puddle', 'lamp', 'chair', 'stain', 'box'],
  },
  {
    id: 'factory', name: 'Robot Factory', blurb: 'Conveyor belts, sparking machines and hazard stripes everywhere.',
    W: 60, H: 42, hub: 'Control Room', lightsRoom: 'Generator', hat: 'antenna',
    theme: { bg: '#0b0c0e', floor: '#4a4f57', floor2: '#42464d', wall: '#1d2024', wallTop: '#3a3f47', line: '#5a606a', accent: '#ffb12e', dark: '#060708' },
    rooms: [
      ['Control Room', 23, 15, 13, 10], ['Assembly', 3, 3, 15, 9], ['Paint Shop', 24, 3, 11, 7], ['Welding', 42, 3, 14, 9], ['Testing Bay', 44, 17, 12, 10],
      ['Shipping', 41, 32, 15, 8], ['Generator', 24, 31, 11, 9], ['Recycling', 4, 31, 13, 9], ['Parts Store', 3, 16, 12, 9],
    ],
    links: [['Control Room', 'Paint Shop'], ['Paint Shop', 'Assembly'], ['Paint Shop', 'Welding'], ['Welding', 'Testing Bay'], ['Testing Bay', 'Shipping'],
      ['Shipping', 'Generator'], ['Generator', 'Recycling'], ['Recycling', 'Parts Store'], ['Parts Store', 'Assembly'], ['Control Room', 'Parts Store'], ['Control Room', 'Testing Bay'], ['Control Room', 'Generator']],
    vents: [['Assembly', 'Recycling'], ['Welding', 'Shipping', 'Control Room'], ['Parts Store', 'Testing Bay']],
    props: ['gear', 'conveyor', 'crate', 'barrel', 'hazard'],
  },
];

// task kinds and the verbs used to name them
const KINDS = ['wires', 'code', 'hold', 'align'];
const VERB = { wires: 'Fix wiring', code: 'Enter code', hold: 'Run scan', align: 'Calibrate' };

// a small seeded random so every player builds the same map and decoration
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

export function buildMap(def) {
  const { W, H } = def, grid = new Uint8Array(W * H), roomAt = new Int16Array(W * H).fill(-1);
  const fill = (x, y, w, h, ri = -1) => {
    for (let j = Math.max(1, y); j < Math.min(H - 1, y + h); j++) for (let i = Math.max(1, x); i < Math.min(W - 1, x + w); i++) {
      grid[j * W + i] = 1; if (ri >= 0) roomAt[j * W + i] = ri;
    }
  };
  const rooms = def.rooms.map(([name, x, y, w, h], i) => ({ i, name, x, y, w, h, cx: x + w / 2, cy: y + h / 2 }));
  const byName = Object.fromEntries(rooms.map((r) => [r.name, r]));
  // corridors first, then rooms on top so room tiles know their room
  for (const [a, b] of def.links) {
    const A = byName[a], B = byName[b], ax = Math.floor(A.cx), ay = Math.floor(A.cy), bx = Math.floor(B.cx), by = Math.floor(B.cy);
    fill(Math.min(ax, bx) - 1, ay - 1, Math.abs(bx - ax) + 3, 3);
    fill(bx - 1, Math.min(ay, by) - 1, 3, Math.abs(by - ay) + 3);
  }
  rooms.forEach((r) => fill(r.x, r.y, r.w, r.h, r.i));
  const R = rng(def.id.length * 977 + W * 31 + H);
  // task spots: two per room (the lights room gets the lights panel instead of its second task)
  const tasks = [];
  let lights = null, button = null;
  for (const r of rooms) {
    const spots = [[r.x + 1.6, r.y + 1.6], [r.x + r.w - 1.6, r.y + r.h - 1.6], [r.x + r.w - 1.6, r.y + 1.6], [r.x + 1.6, r.y + r.h - 1.6]];
    const pick = Math.floor(R() * 4);
    const s1 = spots[pick], s2 = spots[(pick + 2) % 4];
    if (r.name === def.hub) { button = { x: r.cx, y: r.cy }; }
    const k1 = KINDS[Math.floor(R() * KINDS.length)];
    tasks.push({ id: tasks.length, x: s1[0], y: s1[1], room: r.name, kind: k1, label: `${VERB[k1]} in ${r.name}` });
    if (r.name === def.lightsRoom) lights = { x: s2[0], y: s2[1], room: r.name };
    else if (r.name !== def.hub) {
      const k2 = KINDS[(KINDS.indexOf(k1) + 1 + Math.floor(R() * 3)) % KINDS.length];
      tasks.push({ id: tasks.length, x: s2[0], y: s2[1], room: r.name, kind: k2, label: `${VERB[k2]} in ${r.name}` });
    }
  }
  // vents: one per listed room, in the corner the tasks did not use; each group links to each other
  const vents = [];
  def.vents.forEach((group, gi) => group.forEach((name) => {
    const r = byName[name], c = [[r.x + r.w - 1.5, r.y + r.h / 2], [r.x + 1.5, r.y + r.h / 2], [r.cx, r.y + r.h - 1.4], [r.cx, r.y + 1.4]];
    const free = c.find(([x, y]) => !tasks.some((t) => Math.hypot(t.x - x, t.y - y) < 2) && !(lights && Math.hypot(lights.x - x, lights.y - y) < 2)) || c[0];
    vents.push({ id: vents.length, x: free[0], y: free[1], group: gi, room: name });
  }));
  // decoration: a few themed props per room, kept away from tasks, vents and the middle of the hub
  const props = [];
  for (const r of rooms) {
    const n = 3 + Math.floor(R() * 3);
    for (let k = 0; k < n * 4 && props.filter((p) => p.room === r.name).length < n; k++) {
      const x = r.x + 1 + R() * (r.w - 2), y = r.y + 1 + R() * (r.h - 2);
      const near = (o) => o && Math.hypot(o.x - x, o.y - y) < 1.8;
      if (tasks.some(near) || vents.some(near) || near(lights) || (button && Math.hypot(button.x - x, button.y - y) < 3)) continue;
      props.push({ x, y, room: r.name, type: def.props[Math.floor(R() * def.props.length)], r: R() });
    }
  }
  const hub = byName[def.hub];
  return { ...def, grid, roomAt, rooms, tasks, vents, lights, button, props, spawn: { x: hub.cx, y: hub.cy } };
}

export const isFloor = (m, x, y) => { const i = Math.floor(x), j = Math.floor(y); return i >= 0 && j >= 0 && i < m.W && j < m.H && m.grid[j * m.W + i] === 1; };
export const roomName = (m, x, y) => { const i = Math.floor(x), j = Math.floor(y); const r = m.roomAt[j * m.W + i]; return r >= 0 ? m.rooms[r].name : 'Hallway'; };
