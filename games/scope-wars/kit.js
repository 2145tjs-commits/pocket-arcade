// Ghillie suits, rifles, and the sniper wearing them: suit list, body + strand meshes, and the pose that drives the bones.
import { MB, FL, FLAT, clamp, lerp, rng, v, mat, hex } from './geo.js';

export const RARITY = { common: { n: 'Common', c: '#a9b59a' }, uncommon: { n: 'Uncommon', c: '#7fc65a' }, rare: { n: 'Rare', c: '#4fa8e8' }, epic: { n: 'Epic', c: '#b57bf0' }, legendary: { n: 'Legendary', c: '#f0a63c' }, secret: { n: 'Secret', c: '#ff6d5a' } };
// pal: strand colours · len/wid: strand size · out: how far strands stand off the body · g: -1 hang, +1 grow up · sh: 0 burlap strip, 1 leaf, 2 blade
// dens: how thick the suit is · glow: how many strands light up · curl: scruffiness
const S = (id, name, rar, cost, pal, o = {}) => ({ id, name, rar, cost, pal: pal.map(hex), len: .2, wid: .013, out: .35, g: -.75, sh: 0, dens: .85, glow: 0, curl: .25, ...o });
export const SUITS = [
  S('ditch', 'Ditch Digger', 'common', 0, [0x5f6b34, 0x4c5a2a, 0x7a7443, 0x5b4d30, 0x6d7a3c], { d: 'Everybody starts in a ditch. Good in Fernhollow.' }),
  S('haybale', 'Haybale', 'common', 0, [0xb59a55, 0xc9ae68, 0x9a8145, 0xd4bd7c, 0x7f6c3c], { len: .24, wid: .011, dens: 1, d: 'Free, itchy, and nearly invisible on Drysteppe.' }),
  S('mulch', 'Mulch', 'common', 100, [0x6b4327, 0x84552f, 0x53351f, 0x9a6a3a, 0x6a5a34], { sh: 1, len: .11, wid: .03, out: .5, d: 'Last week\'s leaves.' }),
  S('potato', 'Potato Sack', 'common', 100, [0x8d7650, 0x7a6543, 0xa18a62, 0x6c5a3c, 0x94805a], { wid: .024, len: .16, dens: .7, d: 'Technically a bag.' }),
  S('lawn', 'Fresh Cut', 'common', 150, [0x5d8c2c, 0x70a138, 0x4c7a25, 0x86ae4c, 0x639436], { sh: 2, len: .17, g: .1, out: .7, wid: .015, dens: 1, d: 'Smells like Saturday morning.' }),
  S('dusty', 'Dust Bunny', 'common', 150, [0x8f8a7c, 0xa49e8e, 0x787366, 0xb3ac9b, 0x67635a], { len: .13, curl: .8, d: 'Lives under rocks. Works on rock.' }),
  S('mudlark', 'Mudlark', 'common', 200, [0x4b3a29, 0x5d4933, 0x3a2d20, 0x6d583e, 0x524c33], { len: .24, wid: .018, d: 'Wet, brown, patient.' }),
  S('snowdrift', 'Snowdrift', 'common', 200, [0xe9eef4, 0xd6dfe9, 0xf6f8fb, 0xc3ceda, 0xb0a894], { len: .15, wid: .02, d: 'The one to wear in Whitepass.' }),
  S('fernback', 'Fernback', 'uncommon', 350, [0x3f6a2a, 0x558236, 0x315723, 0x6d9544, 0x47702e], { sh: 1, len: .24, wid: .024, out: .7, g: -.35, d: 'Walks like a fern. Is a fern.' }),
  S('oakmoss', 'Old Oak', 'uncommon', 350, [0x5e4a34, 0x75603f, 0x5f7a37, 0x48392a, 0x7f8f4a], { len: .18, wid: .02, d: 'Bark up top, moss underneath.' }),
  S('embers', 'October', 'uncommon', 400, [0xc25a1c, 0xd98a2b, 0x9c3a18, 0x7a4a24, 0xe0a63f], { sh: 1, len: .13, wid: .036, out: .55, d: 'Cut for Copper Wood.' }),
  S('reed', 'Reedling', 'uncommon', 450, [0x8f9a4e, 0xa9aa62, 0x74823d, 0xc0b878, 0x60702f], { sh: 2, len: .34, g: .6, out: .45, wid: .014, dens: 1, d: 'Stands up straight by the water.' }),
  S('lichen', 'Lichen', 'uncommon', 450, [0x9aa88a, 0xb4bea0, 0x7e8c72, 0x86857a, 0xc7c9ae], { sh: 1, len: .08, wid: .028, out: .8, curl: .6, d: 'Slow growing. Boulder approved.' }),
  S('redrock', 'Red Mesa', 'uncommon', 500, [0xa0583a, 0xb87049, 0x864630, 0xc98a5e, 0x7a5a42], { wid: .02, d: 'Rust coloured burlap for red rock country.' }),
  S('frostpine', 'Frostpine', 'uncommon', 500, [0x3d5a40, 0xe4ecf2, 0x4f7052, 0xcfdae4, 0x2f4733], { sh: 2, len: .16, g: -.3, out: .6, wid: .014, dens: 1, d: 'Half needle, half snow.' }),
  S('swamp', 'Bog Thing', 'uncommon', 600, [0x37482a, 0x4c5f33, 0x2a3622, 0x647a3b, 0x3d3a27], { len: .4, wid: .012, dens: 1, d: 'Something came out of the pond.' }),
  S('birchling', 'Paper Birch', 'rare', 800, [0xe2dccf, 0xc9c2b4, 0x3b3532, 0xb99a3f, 0xd8b64c], { sh: 1, len: .14, wid: .03, d: 'White bark, black eyes, gold leaves.' }),
  S('wildflower', 'Wildflower', 'rare', 900, [0x5c8a34, 0x47752a, 0xf2e6c4, 0xf0c23c, 0xa87be0], { sh: 1, len: .15, wid: .026, out: .75, g: -.2, d: 'Bees will give away your position.' }),
  S('midnight', 'Nightshade', 'rare', 900, [0x2b2f3d, 0x3a3f52, 0x1f222d, 0x4a4468, 0x343a45], { len: .24, d: 'Best in deep shade.' }),
  S('kelp', 'Low Tide', 'rare', 1000, [0x3c5c40, 0x54705a, 0x2c4a45, 0x7f7a4a, 0x40665c], { len: .42, wid: .026, curl: .5, dens: .7, d: 'Three hundred miles from the sea.' }),
  S('porcupine', 'Porcupine', 'rare', 1100, [0x4a3a2c, 0xe6dcc8, 0x6b5642, 0x2f251d, 0xcfc0a4], { sh: 2, len: .27, g: -.15, out: .85, wid: .012, dens: 1, d: 'Do not hug.' }),
  S('cottoncandy', 'Candyfloss', 'rare', 1200, [0xf4a6cc, 0xf7c3dd, 0xa9d4f5, 0xe887b8, 0xcfe6fb], { len: .14, curl: 1, wid: .016, out: .7, d: 'Ridiculous everywhere except Petal Vale.' }),
  S('tiger', 'Tall Tiger', 'rare', 1200, [0xd98a2a, 0x2a2018, 0xe8a548, 0xc06f1e, 0x3a2b1c], { len: .2, wid: .01, d: 'Something moved in the long grass.' }),
  S('tinsel', 'Winter Lights', 'epic', 1500, [0x1f5a34, 0x2c7344, 0xc7322e, 0xf3d27a, 0x184728], { sh: 2, len: .17, g: -.4, out: .7, wid: .013, dens: 1, glow: .14, d: 'Forgot to take the decorations down.' }),
  S('peacock', 'Peacock', 'epic', 1800, [0x0f7a78, 0x1b9a92, 0x2b4fa8, 0x3fb06a, 0xc9a63a], { sh: 1, len: .28, wid: .03, g: -.4, out: .6, d: 'Showing off at 200 metres.' }),
  S('volcano', 'Cinder', 'epic', 2000, [0x241f1e, 0x322b29, 0x1a1615, 0xff6a1e, 0x3d3432], { len: .2, wid: .016, glow: .2, d: 'Still warm.' }),
  S('coral', 'Reef', 'epic', 2000, [0xf0765e, 0xf59d7a, 0xd85a78, 0xf3c9a0, 0x8f4a86], { sh: 1, len: .1, wid: .026, out: 1, g: .3, curl: .7, d: 'Lost, but beautiful.' }),
  S('firefly', 'Firefly Field', 'epic', 2400, [0x3d5a2a, 0x2f4a22, 0x54723a, 0xd8f06a, 0x25391b], { sh: 2, len: .2, g: .3, out: .7, glow: .16, wid: .013, dens: 1, d: 'Lovely at dusk. Terrible for hiding.' }),
  S('zebra', 'Static', 'epic', 2400, [0xf2f2ee, 0x17181a, 0xd9dad6, 0x2a2b2e, 0xffffff], { len: .16, wid: .02, d: 'No signal.' }),
  S('goldrush', 'Gold Rush', 'legendary', 4000, [0xf2c23a, 0xffdc6e, 0xc98f1e, 0xffe9a3, 0x9a6a14], { len: .2, wid: .014, glow: .08, dens: 1, d: 'You earned it one shot at a time.' }),
  S('aurora', 'Aurora', 'legendary', 5000, [0x1e6a6a, 0x36e0a8, 0x4a5fd8, 0x9a5cf0, 0x163a4a], { len: .3, wid: .012, glow: .34, d: 'The sky came down to hunt.' }),
  S('dandelion', 'Dandelion', 'legendary', 5000, [0xf4f3ea, 0xffffff, 0xe6e4d4, 0xf6d644, 0x6b9a3a], { sh: 2, len: .24, g: -.25, out: .8, wid: .013, dens: 1, curl: .2, d: 'Make a wish.' }),
  S('hundred', 'The Hundred', 'legendary', { k: 'kills', n: 100, t: 'Get 100 eliminations' }, [0x3a3f33, 0x8a2f28, 0x23271f, 0x575d4c, 0xb8483c], { len: .28, wid: .02, dens: 1, d: 'For the first hundred.' }),
  S('longwalk', 'Long Walk', 'epic', { k: 'far', n: 180, t: 'Land a shot from 180 m' }, [0x6a7f92, 0x8ba0b2, 0x4d6072, 0xaab9c6, 0x3b4a58], { len: .26, d: 'They never heard it.' }),
  S('thread', 'Needle Threader', 'rare', { k: 'heads', n: 25, t: 'Get 25 headshots' }, [0x7a2f4a, 0x9c4766, 0x5c2238, 0xc0788f, 0x3f1a28], { sh: 2, len: .18, g: -.5, out: .7, d: 'Between the eyes, every time.' }),
  S('untouch', 'Untouchable', 'legendary', { k: 'streak', n: 10, t: 'Reach a 10 streak' }, [0x14161c, 0x23262f, 0xe8e4d8, 0x0c0d11, 0x3c4150], { len: .34, wid: .012, dens: 1, d: 'Ten in a row and still unseen.' }),
  S('maypole', 'Green Knight', 'secret', { k: 'f:fernhollow', n: 10, t: 'Find all 10 feathers in Fernhollow' }, [0x2f8a3a, 0x7ed957, 0x1c5a2a, 0xf5e663, 0x47b04a], { sh: 1, len: .2, wid: .034, out: .8, g: .1, glow: .1, dens: 1, d: 'Older than the barn.' }),
  S('foxfire', 'Foxfire', 'secret', { k: 'f:copperwood', n: 10, t: 'Find all 10 feathers in Copper Wood' }, [0xd4581c, 0xf08a2c, 0xfff1dc, 0x8a3412, 0xffb347], { len: .24, wid: .012, glow: .12, dens: 1, d: 'Quick, bright and gone.' }),
  S('mirage', 'Mirage', 'secret', { k: 'f:drysteppe', n: 10, t: 'Find all 10 feathers on Drysteppe' }, [0xf2d9a0, 0x8fd0d8, 0xe8b46a, 0x5fa8b8, 0xfff0cc], { len: .32, wid: .02, curl: .6, glow: .06, dens: 1, d: 'Is anybody really there?' }),
  S('icewraith', 'Ice Wraith', 'secret', { k: 'f:whitepass', n: 10, t: 'Find all 10 feathers in Whitepass' }, [0xbfe6ff, 0x7cc4f2, 0xf4fbff, 0x4f8fd0, 0xdff3ff], { sh: 2, len: .3, g: -.6, out: .5, wid: .012, glow: .18, dens: 1, d: 'Cold barrel, cold breath.' }),
  S('bogking', 'Bog King', 'secret', { k: 'f:murkwater', n: 10, t: 'Find all 10 feathers in Murkwater' }, [0x3a4a28, 0x5a6e34, 0x242e1c, 0x8a9a3c, 0x4a3a28], { len: .44, wid: .016, dens: 1, curl: .4, glow: .05, d: 'The pond has elected him.' }),
  S('gargoyle', 'Gargoyle', 'secret', { k: 'f:greystone', n: 10, t: 'Find all 10 feathers in Greystone' }, [0x8e9494, 0xa8aca6, 0x6c7274, 0xc0c4b8, 0x9aa67e], { sh: 1, len: .12, wid: .04, out: .7, dens: 1, d: 'Has not moved since 1340.' }),
  S('sunscarab', 'Sun Scarab', 'secret', { k: 'f:sundune', n: 10, t: 'Find all 10 feathers in Sundune' }, [0xe8b04a, 0xf6d48a, 0xc8862c, 0xfff0c0, 0x9a6a2a], { sh: 1, len: .15, wid: .034, out: .6, glow: .06, dens: 1, d: 'Buried with the king. Got bored.' }),
  S('phoenix', 'Ashwing', 'secret', { k: 'f:cinderfall', n: 10, t: 'Find all 10 feathers in Cinderfall' }, [0x2a2424, 0x3c3230, 0xff7a24, 0x1c1818, 0x54403a], { sh: 1, len: .26, wid: .026, g: -.4, out: .6, glow: .16, dens: 1, d: 'Second life, same rifle.' }),
  S('sporeking', 'Spore King', 'secret', { k: 'f:moonglow', n: 10, t: 'Find all 10 feathers in Moonglow' }, [0x1c5a62, 0x2a7a80, 0x5cf0d8, 0x3a4a8a, 0x8a6af0], { len: .26, wid: .02, curl: .7, glow: .3, dens: 1, d: 'Breathe normally.' }),
  S('siren', 'Siren', 'secret', { k: 'f:lowtide', n: 10, t: 'Find all 10 feathers in Low Tide' }, [0xf08a78, 0xf7b89a, 0xe0607e, 0xffd9c0, 0xb8587a], { sh: 1, len: .24, wid: .028, g: -.5, out: .6, glow: .05, dens: 1, d: 'You heard singing, then a bolt.' }),
  S('queenbee', 'Queen Bee', 'secret', { k: 'f:bloomfield', n: 10, t: 'Find all 10 feathers in Bloomfield' }, [0x7a9a3c, 0xf4d04a, 0x9ab85a, 0xfff2c8, 0xb48ae8], { sh: 1, len: .16, wid: .034, out: .85, g: -.1, dens: 1, d: 'The whole meadow works for her.' }),
  S('hanami', 'Hanami', 'secret', { k: 'f:petalvale', n: 10, t: 'Find all 10 feathers in Petal Vale' }, [0xf7b6cc, 0xfdd9e4, 0xe88aae, 0xffeef3, 0xc98a9e], { sh: 1, len: .17, wid: .036, out: .7, g: -.3, dens: 1, d: 'Falls quietly. So do they.' }),
];
export const suitById = (id) => SUITS.find((s) => s.id === id) || SUITS[0];

// ms: bullet speed (faster = less drop), bolt: seconds between shots; sp: what this rifle is special at
export const RIFLES = [
  { id: 'marten', name: 'Marten .308', cost: 0, ms: 480, bolt: 1.3, mag: 5, reload: 2.5, sway: 1, wood: [.46, .33, .22], metal: [.2, .2, .21], barrel: .62, sp: 'All-rounder', d: 'Honest bolt-action. No weak spot, no tricks.' },
  { id: 'rusty', name: 'Old Rusty', cost: 300, ms: 420, bolt: .5, mag: 1, reload: 1.7, sway: .9, classic: true, wood: [.56, .36, .2], metal: [.27, .24, .21], barrel: .66, sp: 'Hunting rifle', d: 'One round, no scope, no excuses. A farmhouse hunting rifle that is up and aimed before anyone else.' },
  { id: 'wren', name: 'Wren Carbine', cost: 500, ms: 390, bolt: .9, mag: 6, reload: 2, sway: 1.1, run: 1.16, hip: .008, wood: [.36, .38, .3], metal: [.24, .24, .24], barrel: .4, sp: 'Run and gun', d: 'You move 16% faster and it shoots straight from the hip. The slow bullet drops a lot.' },
  { id: 'magpie', name: 'Magpie', cost: 900, ms: 460, bolt: 1.2, mag: 3, reload: 3, sway: 1, loot: 1.25, wood: [.2, .24, .34], metal: [.44, .43, .4], barrel: .58, sp: 'Scavenger', d: 'Every elimination refills the magazine and pays 25% more gold.' },
  { id: 'heron', name: 'Heron Long', cost: 1300, ms: 760, bolt: 1.7, mag: 4, reload: 3, sway: .85, far: 2, wood: [.3, .24, .2], metal: [.28, .29, .31], barrel: .9, sp: 'Long range', d: 'The flattest bullet there is. Shots past 100 m pay double distance gold.' },
  { id: 'pointer', name: 'Pointer', cost: 1600, ms: 500, bolt: 1.35, mag: 5, reload: 2.6, sway: .95, mark: 9, wood: [.52, .42, .26], metal: [.3, .24, .16], barrel: .64, sp: 'Tracker', d: 'Misses still count: anyone within 9 m of your bullet is marked for 4 seconds.' },
  { id: 'harrier', name: 'Harrier', cost: 1900, ms: 520, bolt: .95, mag: 5, reload: 2.4, sway: 1, strafe: true, wood: [.44, .36, .24], metal: [.32, .27, .19], barrel: .52, sp: 'Shoot on the move', d: 'Walk at full speed while aiming, with barely any wobble.' },
  { id: 'shrike', name: 'Shrike Auto', cost: 2200, ms: 440, bolt: .42, mag: 7, reload: 3.1, sway: 1.35, wood: [.22, .23, .22], metal: [.17, .17, .18], barrel: .56, auto: true, sp: 'Fast follow-up', d: 'No bolt to work, so a second shot comes in under half a second. Kicks hard.' },
  { id: 'owl', name: 'Owl', cost: 3000, ms: 340, bolt: 1.3, mag: 5, reload: 2.5, sway: .8, wood: [.2, .24, .2], metal: [.15, .16, .15], barrel: .5, quiet: true, sp: 'Silent', d: 'Suppressed: no flash, no smoke, and snipers further than 28 m never hear it. Heavy drop.' },
  { id: 'bison', name: 'Bison .50', cost: 4000, ms: 620, bolt: 2.1, mag: 2, reload: 3.6, sway: 1.25, run: .9, pierce: 3, wood: [.24, .2, .18], metal: [.13, .13, .14], barrel: .82, big: true, sp: 'Punches through wood', d: 'Shoots straight through trees, fences and cabin walls. Two rounds, slow, very loud.' },
];
// Every rifle comes with its own scope, and owning the rifle lets you put that scope on any other.
// zoom range, ads: seconds to bring it up; ret: which reticle it draws
export const SCOPES = [
  { id: 'trail', gun: 'marten', name: 'Trail 8×', zoom: [3, 8], ads: .2, ret: 'ladder', size: 1, sp: 'Drop ladder', d: 'Long, clear rungs, 50 m apart. Hold the right one on your target.' },
  { id: 'irons', gun: 'rusty', name: 'Iron sights', zoom: [1.8, 1.8], ads: .11, iron: true, size: 1, sway: .5, noGlint: true, sp: 'No scope', d: 'Put the front post on them, inside the notch. You see everything around you, nothing glints, and eliminations pay 40% more.' },
  { id: 'snap', gun: 'wren', name: 'Snap 4×', zoom: [2, 4], ads: .1, ret: 'ring', size: .8, sway: .7, sp: 'Quick scoping', d: 'Comes up twice as fast with a steadier, wider picture.' },
  { id: 'brass', gun: 'magpie', name: 'Old Brass 6×', zoom: [2.5, 6], ads: .18, ret: 'post', size: .95, tint: [.5, .36, .14], lungs: 2.2, sp: 'Long breath', d: 'Grandad\'s hunting glass. Hold your breath more than twice as long.' },
  { id: 'faraway', gun: 'heron', name: 'Faraway 16×', zoom: [6, 16], ads: .32, ret: 'mil', size: 1.3, tint: [.2, .19, .15], sp: 'Extreme zoom', d: 'Counts the leaves on a ghillie from across the valley. Slow to bring up.' },
  { id: 'ember', gun: 'pointer', name: 'Ember 6×', zoom: [3, 6], ads: .28, ret: 'heat', size: 1.15, tint: [.13, .13, .12], heat: 75, sp: 'Thermal', d: 'Bodies glow white, ghillie or not, but only within 75 m. Everything else is grey.' },
  { id: 'prism', gun: 'harrier', name: 'Prism 5×', zoom: [2.5, 5], ads: .15, ret: 'prism', size: 1, prism: true, sp: 'Lit chevron', d: 'A stubby combat sight with a glowing arrow. No black tube: you still see the world around it.' },
  { id: 'tempo', gun: 'shrike', name: 'Tempo 5×', zoom: [2.5, 5], ads: .17, ret: 'tempo', size: .85, calm: .35, sp: 'Low kick', d: 'Stays on target through the recoil, ready for the next shot.' },
  { id: 'hush', gun: 'owl', name: 'Hush 7×', zoom: [3, 7], ads: .2, ret: 'chev', size: .95, noGlint: true, sp: 'No glint', d: 'A honeycomb over the lens, so it never flashes in the sun and gives you away.' },
  { id: 'surveyor', gun: 'bison', name: 'Surveyor 9×', zoom: [3, 9], ads: .26, ret: 'range', size: 1.1, tint: [.1, .12, .1], lead: true, sp: 'Range finder', d: 'Measures the distance and lights a dot exactly where the bullet will land.' },
];
export const scopeOf = (id, gun) => SCOPES.find((r) => r.id === id) || SCOPES.find((r) => r.gun === gun) || SCOPES[0];
export const rifleById = (id) => RIFLES.find((r) => r.id === id) || RIFLES[0];

// ---- rifle model: butt at the origin, muzzle toward +z, y up ----
export function rifleMesh(r) {
  const B = new MB(4096), W = r.wood, K = r.metal, O = { X: [1, 0, 0], Y: [0, 1, 0] };
  const stock = () => B.set({ layer: 6, tint: v.mul(W, 1.25), gloss: .32, flags: 0, ao: 1, sky: 1, wind: 0 }), steel = (k = 1) => B.set({ layer: FLAT, tint: v.mul(K, k), gloss: .55, flags: 0 }), rubber = () => B.set({ layer: FLAT, tint: [.07, .07, .075], gloss: .18, flags: 0 });
  const R = (z, y, rx, ry, sq = 2.6) => ({ p: [0, y, z], rx, ry, sq });
  rubber(); B.loft([R(-.012, -.048, .02, .062), R(.012, -.047, .021, .064)], 12, O);
  stock(); B.loft([R(.012, -.046, .0205, .063), R(.1, -.036, .021, .052), R(.2, -.022, .0215, .04), R(.27, -.022, .02, .036), R(.31, -.03, .019, .034), R(.36, -.024, .023, .03), R(.44, -.02, .0245, .028), R(.6, -.018, .0245, .025), R(.7, -.014, .0215, .021), R(.8, -.01, .018, .017), R(.81, -.009, .012, .012)], 14, { ...O, uvs: [.3, 1.1] });
  B.loft([{ p: [0, -.035, .3], rx: .0185, ry: .03, sq: 2.4 }, { p: [0, -.075, .272], rx: .0185, ry: .027, sq: 2.4 }, { p: [0, -.118, .25], rx: .0195, ry: .026, sq: 2.4 }, { p: [0, -.13, .246], rx: .014, ry: .02, sq: 2.4 }], 12, { X: [1, 0, 0], Y: [0, 0, 1], uvs: [.3, 1] });
  B.loft([R(.05, .02, .017, .016), R(.12, .026, .018, .015), R(.19, .02, .016, .013)], 10, O); // cheek rest
  steel(); B.loft([R(.31, .02, .019, .02, 3), R(.33, .021, .0195, .021, 3), R(.52, .021, .0195, .021, 3), R(.54, .02, .017, .018)], 14, O); const m = .54 + r.barrel;
  B.loft([{ p: [0, .02, .53], r: .0155 }, { p: [0, .02, .6], r: .013 }, { p: [0, .02, m], r: .0095 }], 12, O);
  if (r.big) { steel(.9); B.loft([{ p: [0, .02, .55], r: .021 }, { p: [0, .02, m - .02], r: .0145 }], 12, O); B.box([0, .02, m + .03], [.062, .03, .09]); steel(.4); for (const q of [.012, .05]) B.box([0, .02, m + q], [.064, .018, .014]); } else if (r.quiet) { steel(.7); B.loft([{ p: [0, .02, m - .02], r: .012 }, { p: [0, .02, m], r: .021 }, { p: [0, .02, m + .2], r: .021 }, { p: [0, .02, m + .205], r: .012 }], 14, O); } else { steel(1.15); B.loft([{ p: [0, .02, m], r: .0135 }, { p: [0, .02, m + .018], r: .0145 }, { p: [0, .02, m + .02], r: .011 }, { p: [0, .02, m + .034], r: .011 }, { p: [0, .02, m + .036], r: .0145 }, { p: [0, .02, m + .062], r: .0135 }], 12, O); }
  if (!r.classic) { rubber(); B.box([0, -.062, .42], [.028, .06, .085]); steel(); B.box([0, -.094, .42], [.03, .008, .09]); } steel(); B.loft([R(.315, -.052, .0035, .018, 2), R(.325, -.07, .0035, .004, 2), R(.375, -.07, .0035, .004, 2), R(.383, -.05, .0035, .02, 2)], 6, O); B.box([0, -.05, .345], [.005, .024, .006]);
  steel(1.9); if (!r.auto) { B.loft([{ p: [-.012, .024, .33], r: .0055 }, { p: [-.042, .008, .33], r: .0045 }], 8, { X: [0, 0, 1], Y: [0, 1, 0] }); B.loft([{ p: [-.04, .01, .33], r: .004 }, { p: [-.049, .003, .33], r: .0105 }, { p: [-.058, -.003, .33], r: .0085 }, { p: [-.062, -.005, .33], r: .002 }], 10, { X: [0, 0, 1], Y: [0, 1, 0] }); } B.loft([{ p: [0, .026, .29], r: .011 }, { p: [0, .026, .32], r: .0125 }], 10, O);
  // folded bipod and burlap wrap
  steel(.8); if (!r.classic) for (const s of [-1, 1]) B.loft([{ p: [s * .012, -.034, .74], r: .0045 }, { p: [s * .017, -.045, .52], r: .004 }], 6, O);
  const rr = rng(r.name.length * 7); for (let k = 0; k < 7; k++) { const z = .56 + k * .034; B.set({ layer: 9, tint: v.mul([.46, .44, .3], .7 + rr() * .5), gloss: .03, flags: 0 }); B.loft([R(z, -.015, .0262 - k * .0009, .027 - k * .0011), R(z + .027, -.015, .0262 - k * .0009, .027 - k * .0011)], 12, { ...O, uvs: [.5, 3] }); }
  B.muzzle = m + .06; const o = B.done(); o.muzzle = m + (r.quiet ? .2 : .06); return o;
}

export function scopeMesh(c) {
  const B = new MB(1024), O = { X: [1, 0, 0], Y: [0, 1, 0] }, sy = .073, k = c.size, z0 = .41 - .17 * k, z1 = .41 + .2 * k, dark = c.tint || [.055, .056, .06]; B.set({ layer: FLAT, tint: dark, gloss: .38, flags: 0 });
  if (c.iron) { // rear notch and hooded front post, both on the line at y = .056
    const st = [.12, .115, .11]; B.set({ tint: st, gloss: .4 }).box([0, .042, .4], [.022, .008, .05]); for (const s of [-1, 1]) { B.box([s * .0112, .0505, .42], [.0075, .012, .005]); } B.box([0, .0445, .42], [.03, .005, .005]);
    B.box([0, .034, .9], [.014, .018, .03]); B.box([0, .048, .9], [.0036, .013, .004]); B.set({ tint: [1, .42, .1], flags: FL.EMIS }).rock([0, .0528, .895], [.0038, .0038, .0038], 3, 0, 8, 6); B.set({ tint: st, flags: 0 }); for (const s of [-1, 1]) B.box([s * .0105, .05, .9], [.0022, .026, .022]); return B.done();
  }
  if (c.prism) {
    B.set({ tint: [.3, .24, .16] }); B.loft([{ p: [0, sy, .33], r: .026 }, { p: [0, sy, .34], r: .029 }, { p: [0, sy, .37], r: .029 }, { p: [0, sy, .385], r: .025 }, { p: [0, sy, .47], r: .024 }, { p: [0, sy, .49], r: .031 }, { p: [0, sy, .53], r: .031 }, { p: [0, sy, .535], r: .028 }], 18, O); B.box([0, sy - .03, .42], [.03, .03, .1]);
    for (const [X, Y, d] of [[[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[0, 0, 1], [0, 1, 0], [-1, 0, 0]]]) B.loft([.02, .036, .038, .041].map((q, i) => ({ p: v.add([0, sy, .425], v.mul(d, q)), r: [.016, .016, .013, .012][i] })), 14, { X, Y });
    B.set({ tint: [.1, .13, .2], gloss: .97, flags: FL.METAL }); B.loft([{ p: [0, sy, .5351], r: .026 }, { p: [0, sy, .5355], r: .026 }], 18, O); B.loft([{ p: [0, sy, .3298], r: .023 }, { p: [0, sy, .3294], r: .023 }], 18, O); return B.done();
  }
  B.loft([{ p: [0, sy, z0], r: .0195 }, { p: [0, sy, z0 + .015], r: .0225 }, { p: [0, sy, z0 + .055], r: .0225 }, { p: [0, sy, z0 + .085], r: .0135 }, { p: [0, sy, z1 - .11], r: .0135 }, { p: [0, sy, z1 - .07], r: .026 * Math.sqrt(k) }, { p: [0, sy, z1 - .01], r: .0275 * Math.sqrt(k) }, { p: [0, sy, z1], r: .0265 * Math.sqrt(k) }], 18, O);
  B.loft([{ p: [0, sy + .008, .41], r: .0115 }, { p: [0, sy + .03, .41], r: .0115 }, { p: [0, sy + .032, .41], r: .009 }], 12, { X: [1, 0, 0], Y: [0, 0, -1] }); B.loft([{ p: [.008, sy, .41], r: .0105 }, { p: [.028, sy, .41], r: .0105 }], 12, { X: [0, 0, 1], Y: [0, 1, 0] });
  for (const z of [.355, .475]) B.box([0, sy - .024, z], [.018, .026, .02]); if (c.lead) { B.box([-.024, sy + .004, .43], [.022, .03, .075]); B.set({ tint: [.5, .08, .05], gloss: .9 }); B.box([-.024, sy + .004, .469], [.014, .016, .004]); }
  if (c.noGlint) { B.set({ tint: [.03, .03, .03], gloss: .05 }); B.loft([{ p: [0, sy, z1], r: .028 }, { p: [0, sy, z1 + .05], r: .028 }], 18, O); }
  B.set({ tint: [.12, .2, .34], gloss: c.noGlint ? .3 : .97, flags: FL.METAL }); B.loft([{ p: [0, sy, z1 + .0001], r: .0225 * Math.sqrt(k) }, { p: [0, sy, z1 + .0005], r: .0225 * Math.sqrt(k) }], 18, O); B.loft([{ p: [0, sy, z0 - .0002], r: .017 }, { p: [0, sy, z0 - .0006], r: .017 }], 18, O);
  return B.done();
}

// knife: grip at the origin, blade toward +z, edge down
export function knifeMesh() {
  const B = new MB(1024), O = { X: [1, 0, 0], Y: [0, 1, 0] }, R = (z, y, rx, ry, sq = 2.4) => ({ p: [0, y, z], rx, ry, sq });
  B.set({ layer: 7, tint: [.5, .4, .3], gloss: .25, flags: 0, ao: 1, sky: 1, wind: 0 }).loft([R(-.075, .002, .012, .015), R(-.065, .002, .015, .019), R(-.03, -.001, .0135, .0155), R(.01, .001, .015, .018), R(.05, 0, .013, .015)], 12, { ...O, uvs: [.4, 3] });
  for (let k = 0; k < 6; k++) { const z = -.05 + k * .017; B.set({ layer: 9, tint: v.mul([.46, .44, .3], k & 1 ? 1.1 : .75), gloss: .04 }).loft([R(z, 0, .0158, .0178), R(z + .011, 0, .0158, .0178)], 10, { ...O, uvs: [.4, 4] }); }
  B.set({ layer: FLAT, tint: [.3, .27, .2], gloss: .6, flags: FL.METAL }).box([0, .001, .056], [.022, .058, .01]); B.loft([R(-.088, .002, .0125, .016), R(-.074, .002, .0135, .017)], 12, O);
  // blade: flat sides, bright bevelled edge, clip point
  const top = [[.06, .017], [.17, .018], [.215, .010], [.262, -.010]], bot = [[.06, -.015], [.17, -.019], [.225, -.019], [.262, -.010]], mid = [[.06, -.006], [.17, -.008], [.22, -.009], [.262, -.010]], th = [.0024, .0024, .0018, .0002];
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const q = (a, k, t, n) => B.vert([s * t, a[k][1], a[k][0]], n, 0, 0), n1 = [s, .06, 0], n2 = v.norm([s, -.28, 0]); B.set({ tint: [.5, .52, .54], gloss: .5, flags: 0 }); B.quad(q(top, i, th[i] * .8, n1), q(top, i + 1, th[i + 1] * .8, n1), q(mid, i + 1, th[i + 1], n1), q(mid, i, th[i], n1)); B.set({ tint: [.88, .9, .92], gloss: .62 }); B.quad(q(mid, i, th[i], n2), q(mid, i + 1, th[i + 1], n2), q(bot, i + 1, 0, n2), q(bot, i, 0, n2)); }
  B.set({ tint: [.3, .31, .32] }); for (let i = 0; i < 3; i++) { const q = (k, s) => B.vert([s * th[k] * .8, top[k][1], top[k][0]], [0, 1, 0], 0, 0); B.quad(q(i, -1), q(i + 1, -1), q(i + 1, 1), q(i, 1)); }
  return B.done();
}
// where the knife goes during a slash (k 0..1): right-high, across, back. Returns [right, up, forward] offsets and the blade's direction
export const slashAt = (k) => { const s = k <= 0 ? 0 : clamp((k - .12) / .38) ** 1.4 * (1 - clamp((k - .68) / .32)), w = k <= 0 ? 0 : clamp(k / .12) * (1 - clamp((k - .12) / .3)); return { p: [.17 + w * .1 - s * .42, -.155 + w * .1 + s * .02, .4 + s * .12], d: v.norm([-.22 + w * .5 - s * .75, .62 + w * .5 - s * .62, .75 + s * .1]) }; };

// ---- the sniper ----
export const BONES = 11; const L = { ua: .3, fa: .27, th: .45, sh: .45 };
// vertex: root pos 3f, normal i8x4, (bone, kind, rnd, rnd2) u8x4, (t, side, length, shade) u8x4 → 24 bytes. kind 0 cloth, 1 strand, 2 dark skin/glove, 3 boot, 4 eyes
export function sniperMesh(armsOnly) {
  const V = [], I = [], SI = [], R = rng(5); let n = 0;
  const vert = (p, nn, a, b) => { V.push([p, nn, a, b]); return n++; };
  const parts = []; // rings along +y in bone space
  const part = (bone, kind, rings, o = {}) => { if (armsOnly && (bone < 3 || bone > 6)) return; parts.push({ bone, kind, rings, ...o }); };
  part(0, 0, [[-.13, .1, .1], [-.06, .165, .135], [.05, .165, .13], [.18, .15, .12], [.26, .155, .12]]);
  part(1, 0, [[-.04, .15, .118], [.1, .175, .135], [.26, .19, .135], [.36, .165, .115], [.42, .09, .08], [.46, .06, .06]]);
  part(2, 0, [[-.03, .085, .085], [.03, .105, .115], [.1, .118, .135], [.18, .12, .138], [.25, .1, .115], [.29, .055, .065], [.3, .005, .005]], { hood: 1 });
  part(2, 2, [[.03, .05, .06], [.07, .078, .098], [.13, .086, .108], [.19, .078, .1], [.22, .05, .07]], { z: .045, bare: 1 });
  for (const b of [3, 5]) { part(b, 0, [[-.05, .035, .035], [-.02, .07, .068], [.08, .066, .064], [.2, .056, .055], [.32, .048, .048]]); part(b + 1, 0, [[-.03, .045, .045], [.05, .05, .05], [.15, .044, .042], [.25, .036, .034]], { cuff: 1 }); part(b + 1, 2, [[.22, .03, .028], [.26, .034, .026], [.3, .043, .026], [.34, .043, .026], [.375, .036, .022], [.39, .012, .01]], { bare: 1 }); }
  for (const b of [7, 9]) { part(b, 0, [[-.06, .07, .07], [.0, .098, .1], [.15, .09, .095], [.32, .07, .074], [.47, .06, .062]]); part(b + 1, 0, [[-.03, .058, .06], [.08, .062, .068], [.24, .05, .054], [.36, .052, .054]], { cuff: 1 }); part(b + 1, 3, [[.34, .05, .052], [.4, .052, .062], [.46, .052, .1], [.52, .05, .13], [.535, .045, .125]], { bare: 1, boot: 1 }); }
  const seg = 14;
  const at = (p, i, a) => { const q = p.rings[i], z0 = (p.z || 0) + (p.boot ? Math.max(0, q[2] - .06) * .7 : 0); return [Math.cos(a) * q[1], q[0], Math.sin(a) * q[2] + z0]; };
  const nrmAt = (p, i, a) => { const A = p.rings[Math.max(0, i - 1)], C = p.rings[Math.min(p.rings.length - 1, i + 1)], dy = C[0] - A[0] || 1e-3, dr = (C[1] + C[2] - A[1] - A[2]) / 2 / dy, q = p.rings[i]; return v.norm([Math.cos(a) * q[2], -dr * Math.max(q[1], q[2]), Math.sin(a) * q[1]]); };
  const roots = [];
  for (const p of parts) {
    const base = n; p.rings.forEach((q, i) => { for (let k = 0; k <= seg; k++) { const a = k / seg * 6.28319; let pos = at(p, i, a), nn = nrmAt(p, i, a); if (p.hood && Math.sin(a) > .72 && q[0] > .02 && q[0] < .24) pos[2] -= .055; vert(pos, nn, [p.bone, p.kind, R() * 255, i * 20], [q[0] * 2 % 1 * 255, k / seg * 255, 0, 200]); } });
    for (let i = 0; i + 1 < p.rings.length; i++) for (let k = 0; k < seg; k++) { const a = base + i * (seg + 1) + k; I.push(a, a + seg + 1, a + 1, a + 1, a + seg + 1, a + seg + 2); }
    if (!p.bare) for (let i = 0; i + 1 < p.rings.length; i++) { const q = p.rings[i], w = p.rings[i + 1]; roots.push({ p, i, area: (q[1] + q[2] + w[1] + w[2]) * Math.hypot(w[0] - q[0], w[1] - q[1]) * (p.bone === 2 ? 1.9 : p.bone === 1 ? 1.35 : p.bone > 6 ? .8 : 1) }); }
  }
  if (!armsOnly) for (const s of [-1, 1]) { const b = n; for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) vert([s * .034 + x * .0125, .138 + y * .0065, .158 - Math.abs(s * .034 + x * .017) * .35], [0, 0, 1], [2, 4, 0, 0], [0, 0, 0, 255]); I.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  const body = I.length, tot = roots.reduce((a, r) => a + r.area, 0), N = armsOnly ? 1500 : 2100;
  for (let k = 0; k < N; k++) {
    let q = R() * tot, r = roots[0]; for (const x of roots) { if ((q -= x.area) < 0) { r = x; break; } }
    const a = R() * 6.28319, t = R(); if (r.p.hood && Math.sin(a) > .6 && r.p.rings[r.i][0] > -.01 && r.p.rings[r.i][0] < .2) continue; if (r.p.cuff && r.i === r.p.rings.length - 2 && t > .75) continue;
    const pos = v.lerp(at(r.p, r.i, a), at(r.p, r.i + 1, a), t), nn = v.norm(v.lerp(nrmAt(r.p, r.i, a), nrmAt(r.p, r.i + 1, a), t)), c = [r.p.bone, 1, R() * 255, R() * 255], ln = R() * 255 * (armsOnly ? .75 : 1), b = n;
    for (const [tt, s] of [[0, 0], [0, 255], [85, 0], [85, 255], [170, 0], [170, 255], [255, 128]]) vert(pos, nn, c, [tt, s, ln, 255]); SI.push(b, b + 1, b + 3, b, b + 3, b + 2, b + 2, b + 3, b + 5, b + 2, b + 5, b + 4, b + 4, b + 5, b + 6);
  }
  const buf = new ArrayBuffer(n * 24), f = new Float32Array(buf), i8 = new Int8Array(buf), u8 = new Uint8Array(buf); V.forEach(([p, q, a, b], i) => { f.set(p, i * 6); i8.set([q[0] * 127, q[1] * 127, q[2] * 127, 0], i * 24 + 12); u8.set(a, i * 24 + 16); u8.set(b, i * 24 + 20); });
  return { data: new Uint8Array(buf), idx: new Uint16Array([...I, ...SI]), body, strands: SI.length };
}

const ik = (a, c, l1, l2, hint) => { let d = v.sub(c, a), l = v.len(d); const m = (l1 + l2) * .998; if (l > m) { d = v.mul(d, m / l); l = m; } const n = v.mul(d, 1 / l), x = (l1 * l1 - l2 * l2 + l * l) / (2 * l), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)); let p = v.sub(hint, v.mul(n, v.dot(hint, n))); p = v.norm(p); return [v.add(a, v.add(v.mul(n, x), v.mul(p, h))), v.add(a, d)]; };
export const setBone = (out, i, a, b, z) => bone(out, i, a, b, z);
const bone = (out, i, a, b, z) => { const y = v.norm(v.sub(b, a)); let x = v.norm(v.cross(y, z)); const z2 = v.cross(x, y); out.set([x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z2[0], z2[1], z2[2], 0, a[0], a[1], a[2], 1], i * 16); };
export const EYE = [1.62, 1.08, .42];
export const eyeH = (s) => s < 1 ? lerp(EYE[0], EYE[1], s) : lerp(EYE[1], EYE[2], s - 1);
const K = { // [right, up, forward] for stand / crouch / prone
  pel: [[0, .95, -.02], [0, .47, -.14], [0, .17, -.68]], waist: [[0, 1.15, 0], [.0, .67, -.1], [0, .21, -.47]], neck: [[0, 1.5, .03], [0, .97, .1], [0, .31, -.09]],
  fl: [[-.13, .06, .13], [-.15, .06, .24], [-.24, .1, -1.5]], fr: [[.15, .06, -.13], [.17, .1, -.42], [.3, .1, -1.46]],
};
// st: {pos, yaw, pitch, s (0 stand 1 crouch 2 prone), ph (step phase), mv 0..1, aim 0..1, kick}  → bone matrices, joints for hit tests, gun matrix
export function pose(st, ground, out = new Float32Array(BONES * 16)) {
  const [X, Y, Z] = st.pos, sy = Math.sin(st.yaw), cy = Math.cos(st.yaw), f = [-sy, 0, -cy], r = [cy, 0, -sy], s = clamp(st.s, 0, 2), pr = clamp(s - 1), mv = st.mv || 0, ph = st.ph || 0;
  const W = (q, fit = 1) => { const p = [X + r[0] * q[0] + f[0] * q[2], Y + q[1], Z + r[2] * q[0] + f[2] * q[2]]; if (ground && fit) p[1] += clamp(ground(p[0], p[2]) - Y, -.6, .6) * fit; return p; };
  const k = (n) => s < 1 ? v.lerp(K[n][0], K[n][1], s) : v.lerp(K[n][1], K[n][2], s - 1);
  const bob = Math.abs(Math.sin(ph)) * .035 * mv * (1 - pr), sway = Math.sin(ph) * .03 * mv, lean = mv * .06 * (1 - pr);
  const a = k('pel'), b = k('waist'), c = k('neck'); a[1] -= bob; b[1] -= bob; c[1] -= bob; b[2] += lean * .5; c[2] += lean; a[0] += sway; const pel = W(a, pr), waist = W(b, pr), neck = W(c, pr);
  const fl = k('fl'), fr = k('fr'), sw = lerp(.36, .16, clamp(s)) * mv; if (pr < 1) { fl[2] += Math.sin(ph) * sw * (1 - pr); fr[2] -= Math.sin(ph) * sw * (1 - pr); fl[1] += Math.max(0, Math.cos(ph)) * .13 * mv * (1 - pr); fr[1] += Math.max(0, -Math.cos(ph)) * .13 * mv * (1 - pr); } if (pr) { fl[0] -= Math.max(0, Math.sin(ph)) * .16 * mv * pr; fl[2] += Math.max(0, Math.sin(ph)) * .3 * mv * pr; fr[0] += Math.max(0, -Math.sin(ph)) * .16 * mv * pr; fr[2] += Math.max(0, -Math.sin(ph)) * .3 * mv * pr; }
  const FLp = W(fl), FRp = W(fr), up = [0, 1, 0], fwd = f, cp = Math.cos(st.pitch), sp = Math.sin(st.pitch), aimD = [f[0] * cp, sp, f[2] * cp];
  const tz = v.norm(v.lerp(fwd, [0, -1, 0], pr)); bone(out, 0, v.lerp(pel, waist, .1), waist, tz); bone(out, 1, waist, neck, tz);
  const hd = v.norm(v.lerp(v.add(up, v.mul(f, .12)), v.add(v.mul(up, .8), v.mul(f, .45)), pr)); const headO = v.mad(neck, hd, .01); { const y = v.norm(v.lerp(hd, v.add(v.mul(up, cp), v.mul(f, -sp)), .5)); bone(out, 2, headO, v.add(headO, y), aimD); }
  const head = [headO[0] + out[36] * .14, headO[1] + out[37] * .14, headO[2] + out[38] * .14], ty = v.norm(v.sub(neck, waist));
  const shL = v.add(v.mad(neck, r, -.17), v.mul(ty, -.08)), shR = v.add(v.mad(neck, r, .17), v.mul(ty, -.08));
  const am = Math.max(st.aim || 0, pr), low = v.norm([f[0] * .72 - r[0] * .62, -.18, f[2] * .72 - r[2] * .62]), gd = v.norm(v.lerp(low, aimD, am));
  const lo = v.add(neck, [r[0] * .15 + f[0] * .02, -.27, r[2] * .15 + f[2] * .02]), hi = v.add(neck, [r[0] * .1 + f[0] * (.08 + .05 * pr), .02 + .03 * pr, r[2] * .1 + f[2] * (.08 + .05 * pr)]); const go = v.mad(v.lerp(lo, hi, am), gd, -(st.kick || 0) * .07);
  const gx = v.norm(v.cross(up, gd)), gy = v.cross(gd, gx), G = (x, y, z) => v.add(go, v.add(v.mul(gx, x), v.add(v.mul(gy, y), v.mul(gd, z)))), gun = mat(gx, gy, gd, go);
  let hR = G(0, -.09, .23), hL = G(0, -.07, .55); const drop = [0, -1, 0]; let gun2 = gun, kd = null;
  if (st.blade) { const q = slashAt(st.sl || 0), at = (p) => v.add(neck, v.add(v.mul(r, p[0] + .06), v.add(v.mul(up, p[1] - .06), v.mul(f, p[2] * 1.15)))); kd = v.norm(v.add(v.mul(r, q.d[0]), v.add(v.mul(up, q.d[1]), v.mul(f, q.d[2])))); const o = at(q.p), kx = v.norm(v.cross(up, kd)); gun2 = mat(kx, v.cross(kd, kx), kd, o); hR = v.add(o, v.mul(f, -.02)); hL = v.add(neck, v.add(v.mul(r, -.3), v.add(v.mul(up, lerp(-.42, -.2, pr)), v.mul(f, lerp(.16, .45, pr))))); } const wr = (h, s2) => v.add(h, v.add(v.mul(gd, -.05), v.mul(gx, s2)));
  const [eR, wR] = ik(shR, wr(hR, -.02), L.ua, L.fa, v.add(drop, v.mul(r, .7))), [eL, wL] = ik(shL, wr(hL, .02), L.ua, L.fa, v.add(drop, v.mul(r, -.5)));
  bone(out, 3, shL, eL, fwd); bone(out, 4, eL, wL, gy); bone(out, 5, shR, eR, fwd); bone(out, 6, eR, wR, gy);
  const hpL = v.mad(pel, r, -.095), hpR = v.mad(pel, r, .095), kh = v.lerp(f, v.mul(r, 1), 0), kL = v.lerp(kh, v.add(v.mul(r, -.9), [0, .1, 0]), pr), kR = v.lerp(kh, v.add(v.mul(r, .9), [0, .1, 0]), pr);
  const an = (p) => v.add(p, [0, .05 * (1 - pr), 0]), [nL, aL] = ik(hpL, an(FLp), L.th, L.sh, kL), [nR, aR] = ik(hpR, an(FRp), L.th, L.sh, kR); const bz = v.lerp(f, [0, -1, 0], pr);
  bone(out, 7, hpL, nL, bz); bone(out, 8, nL, aL, bz); bone(out, 9, hpR, nR, bz); bone(out, 10, nR, aR, bz);
  return { bones: out, head, neck, waist, pel, kneeL: nL, kneeR: nR, ankL: aL, ankR: aR, gun: gun2, muzzle: (len) => G(0, .02, len), scope: G(0, .073, .62), aimD: gd };
}
// where a ray hits a posed sniper: {t, head} or null
export function hitSniper(j, o, d, max) {
  const cap = (a, b, r) => { const ab = v.sub(b, a), ao = v.sub(o, a), dd = v.dot(d, ab), aa = v.dot(ab, ab), k = 1 - dd * dd / aa, bb = v.dot(ao, d) - dd * v.dot(ao, ab) / aa; let t = k > 1e-6 ? Math.max(0, -bb / k) : 0; for (let i = 0; i < 2; i++) { const p = v.mad(o, d, t), s = clamp(v.dot(v.sub(p, a), ab) / aa); t = Math.max(0, v.dot(v.sub(v.mad(a, ab, s), o), d)); } const p = v.mad(o, d, t), s = clamp(v.dot(v.sub(p, a), ab) / aa); return v.dist(p, v.mad(a, ab, s)) < r ? t : 1e9; };
  let t = 1e9, head = false; const h = cap(j.head, v.add(j.head, [0, .02, 0]), .155); if (h < max) { t = h; head = true; }
  for (const [a, b, r] of [[j.neck, j.waist, .2], [j.waist, j.pel, .19], [j.pel, j.kneeL, .11], [j.pel, j.kneeR, .11], [j.kneeL, j.ankL, .09], [j.kneeR, j.ankR, .09]]) { const q = cap(a, b, r); if (q < t - .05 && q < max) { t = q; head = false; } }
  return t < max ? { t, head } : null;
}
// arms in the first-person view: gun matrix (player space) → bones 3..6
export function poseArms(gun, cam, out, bolt = 0, mag = 0, blade = false) {
  const gx = [gun[0], gun[1], gun[2]], gy = [gun[4], gun[5], gun[6]], gd = [gun[8], gun[9], gun[10]], go = [gun[12], gun[13], gun[14]], G = (x, y, z) => v.add(go, v.add(v.mul(gx, x), v.add(v.mul(gy, y), v.mul(gd, z))));
  const { r, u, f } = cam, C = (x, y, z) => v.add(v.mul(r, x), v.add(v.mul(u, y), v.mul(f, z)));
  let hR = blade ? go : v.lerp(G(-.02, -.075, .19), G(-.07, .0, .27), bolt), hL = blade ? C(-.24, -.36, .3) : v.lerp(G(.01, -.075, .5), G(.02, -.17, .36), mag), sR = C(.24, -.34, -.06); const sL = C(-.2, -.36, .02);
  if (blade) for (let i = 0; i < 2; i++) { const d = v.sub(hR, sR), l = v.len(d); if (l > .53) sR = v.mad(sR, d, 1 - .53 / l); const [e, w] = ik(sR, hR, L.ua, L.fa, v.add(v.mul(u, -1), v.mul(r, .6))); hR = v.mad(go, v.norm(v.sub(w, e)), -.05); }
  const [eR, wR] = ik(sR, hR, L.ua, L.fa, v.add(v.mul(u, -1), v.mul(r, .6))), [eL, wL] = ik(sL, hL, L.ua, L.fa, v.add(v.mul(u, -1), v.mul(r, -.35)));
  bone(out, 3, sL, eL, f); bone(out, 4, eL, wL, gy); bone(out, 5, sR, eR, f); bone(out, 6, eR, wR, gy); return out;
}
