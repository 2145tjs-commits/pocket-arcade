import {device} from '../../shared/software.js';
import {landscape,scenic} from '../../shared/terrain.js';
// Stormfall: an original 3D battle royale with online play.
// Every model, name, texture and sound here is generated in code.
import * as THREE from './vendor/three.module.js';
import { Peer, NET_MAX, Signal, makeCode, cleanCode, roomId } from './net.js';
import { mergeGeometries } from './vendor/utils/BufferGeometryUtils.js';
import { GLTFLoader } from '../lost-levels/vendor/loaders/GLTFLoader.js';
import { buildHazmat, poseHazmat, setSuitClips, handPos } from '../lost-levels/hazmat.js';
import { EffectComposer } from './vendor/postprocessing/EffectComposer.js';
import { RenderPass } from './vendor/postprocessing/RenderPass.js';
import { ShaderPass } from './vendor/postprocessing/ShaderPass.js';
import { OutputPass } from './vendor/postprocessing/OutputPass.js';
import { GradeShader, AOShader, shareLight } from '../lost-levels/fx.js';
import { buildGun, buildPickaxe } from './guns.js';
import { prepClips, buildSoldier, poseSoldier, setHeld, updateDebris, clearDebris, BOT_SKINS } from './soldier.js';
// the soldier: a rigged character with motion-capture moves, holding detailed guns with both hands
const SOLDIER = await (async () => {
  try {
    const L = new GLTFLoader(), base = '../lost-levels/models/';
    const src = (await L.loadAsync('models/soldier.glb')).scene;
    const an = async (f) => { try { const g = await L.loadAsync(base + f); return { clip: g.animations[0], scene: g.scene }; } catch { return null; } };
    const [idle, walk, run, jump] = await Promise.all([an('anim_idle.glb'), an('anim_walk.glb'), an('anim_run.glb'), an('anim_jump.glb')]);
    const clips = prepClips({ idle, walk, run, jump }, src);
    if (!clips.walk) throw new Error('no animations');
    return { src, clips };
  } catch (e) { console.warn('soldier failed to load; using the suit', e); return null; }
})();
// realistic characters: the suit model with motion-capture animation (shared with Lost Levels)
const SUIT = SOLDIER ? null : await (async () => {
  try {
    const L = new GLTFLoader(), base = '../lost-levels/models/';
    const src = (await L.loadAsync(base + 'hazmat.glb')).scene;
    const an = async (f) => { try { const g = await L.loadAsync(base + f); return { clip: g.animations[0], scene: g.scene }; } catch { return null; } };
    const [idle, walk, run, jump] = await Promise.all([an('anim_idle.glb'), an('anim_walk.glb'), an('anim_run.glb'), an('anim_jump.glb')]);
    setSuitClips({ idle, walk, run, jump }, src);
    return src;
  } catch (e) { console.warn('suit model failed to load; using the old characters', e); return null; }
})();
// the town houses: a pack of twenty low-poly houses, baked to vertex colours with collision boxes (models/houses.*)
const HOUSES = await (async () => {
  try {
    const get = async (f, t) => { const r = await fetch('models/' + f); if (!r.ok) throw new Error(f + ' ' + r.status); return t === 'json' ? r.json() : r.arrayBuffer(); };
    const [idx, buf] = await Promise.all([get('houses.json', 'json'), get('houses.bin')]);
    return idx.map((h) => {
      const q = new Int16Array(buf, h.off, h.verts * 3), p = new Float32Array(q.length); for (let i = 0; i < q.length; i++) p[i] = q[i] * 0.01;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(p, 3));
      g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(buf, h.off + h.verts * 6, h.verts * 3), 3, true));
      g.setIndex(new THREE.BufferAttribute(h.i32 ? new Uint32Array(buf, h.ioff, h.tris * 3) : new Uint16Array(buf, h.ioff, h.tris * 3), 1));
      g.computeBoundingSphere();
      return { geo: g, size: h.size, boxes: h.boxes };
    });
  } catch (e) { console.warn('house models failed to load; the towns use built houses', e); return null; }
})();

/* ================= helpers ================= */
const $ = (id) => document.getElementById(id);
const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
const randi = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
const pick = (a, r = Math.random) => a[Math.floor(r() * a.length)];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const wrapA = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const r2 = (v) => Math.round(v * 100) / 100;
function mulberry(seed) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const fwdX = (y) => -Math.sin(y), fwdZ = (y) => -Math.cos(y);
const yawTo = (dx, dz) => Math.atan2(-dx, -dz);

/* ================= game data ================= */
const G = 4, ISLAND = 320, WORLD = 350, GRAV = 24, MAP_SEED = 77031;
const MATS = { wood: { hp: 150, build: 1.0, name: 'Wood', color: '#c08a52' }, brick: { hp: 340, build: 2.2, name: 'Brick', color: '#b9573f' }, metal: { hp: 560, build: 3.4, name: 'Metal', color: '#9aa6b2' } };
const MAT_KEYS = ['wood', 'brick', 'metal'];
const RAR = [
  { name: 'Common', color: '#c3c8cf', mult: 1 }, { name: 'Uncommon', color: '#5fd35f', mult: 1.06 }, { name: 'Rare', color: '#46a3ff', mult: 1.12 },
  { name: 'Epic', color: '#bb66ff', mult: 1.19 }, { name: 'Legendary', color: '#ffb733', mult: 1.27 },
];
const WEAPONS = {
  pistol: { name: 'Pistol', ammo: 'light', dmg: 24, rate: 6, mag: 16, reload: 1.3, spread: 0.022, range: 140, head: 2, auto: false, sound: 'light', recoil: 0.012 },
  smg: { name: 'SMG', ammo: 'light', dmg: 15, rate: 12, mag: 30, reload: 2.0, spread: 0.05, range: 90, head: 1.75, auto: true, sound: 'light', recoil: 0.007 },
  shotgun: { name: 'Shotgun', ammo: 'shells', dmg: 10, pellets: 10, rate: 1.1, mag: 5, reload: 3.4, spread: 0.085, range: 34, head: 2, auto: false, sound: 'heavy', recoil: 0.05 },
  ar: { name: 'Assault Rifle', ammo: 'medium', dmg: 30, rate: 5.5, mag: 30, reload: 2.3, spread: 0.032, range: 230, head: 1.5, auto: true, sound: 'mid', recoil: 0.011 },
  sniper: { name: 'Sniper Rifle', ammo: 'heavy', dmg: 105, rate: 0.45, mag: 1, reload: 2.4, spread: 0.06, aimSpread: 0.0015, range: 700, head: 2.5, auto: false, scope: true, sound: 'big', recoil: 0.06 },
  rocket: { name: 'Rocket Launcher', ammo: 'rockets', dmg: 95, rate: 0.75, mag: 1, reload: 2.8, spread: 0.01, range: 400, head: 1, auto: false, rocket: true, sound: 'rocket', recoil: 0.04 },
  dmr: { name: 'Marksman Rifle', ammo: 'medium', dmg: 46, rate: 2.4, mag: 10, reload: 2.5, spread: 0.028, aimSpread: 0.004, range: 420, head: 2, auto: false, sound: 'mid', recoil: 0.03 },
  lmg: { name: 'Light Machine Gun', ammo: 'medium', dmg: 21, rate: 9, mag: 60, reload: 4.2, spread: 0.048, range: 200, head: 1.5, auto: true, sound: 'mid', recoil: 0.009 },
  hcannon: { name: 'Hand Cannon', ammo: 'heavy', dmg: 58, rate: 1.7, mag: 6, reload: 2.2, spread: 0.02, range: 160, head: 2, auto: false, sound: 'big', recoil: 0.06 },
};
// aiming down sights: each gun zooms its own amount and shows its own sight (the sniper looks through a full scope)
const ADS = { pistol: { zoom: 0.86, ret: 'dot' }, smg: { zoom: 0.82, ret: 'holo' }, shotgun: { zoom: 0.9, ret: 'ring' }, ar: { zoom: 0.68, ret: 'red' }, sniper: { zoom: 0.25, ret: 'scope' }, rocket: { zoom: 0.8, ret: 'rocket' }, dmr: { zoom: 0.42, ret: 'red' }, lmg: { zoom: 0.74, ret: 'holo' }, hcannon: { zoom: 0.84, ret: 'dot' } };
const HEALS = {
  bandage: { name: 'Bandage', hp: 15, cap: 75, time: 3.2, stack: 15, give: 5, rar: 0 },
  medkit: { name: 'Med Kit', hp: 100, cap: 100, time: 7, stack: 3, give: 1, rar: 1 },
  cell: { name: 'Shield Cell', sh: 25, cap: 50, time: 2, stack: 6, give: 3, rar: 1 },
  can: { name: 'Shield Can', sh: 50, cap: 100, time: 4.5, stack: 3, give: 1, rar: 2 },
};
const AMMO = {
  light: { name: 'Light ammo', color: '#d8c35a', give: 36 }, medium: { name: 'Medium ammo', color: '#6aa84f', give: 30 },
  heavy: { name: 'Heavy ammo', color: '#4a74b8', give: 6 }, shells: { name: 'Shells', color: '#c8463a', give: 10 }, rockets: { name: 'Rockets', color: '#7d8c3a', give: 3 },
};
const DIFFS = [
  { name: 'Easy', aim: 0.1, react: 0.9, sight: 70, build: 0.12, fireMul: 0.5, dmg: 0.55 },
  { name: 'Normal', aim: 0.06, react: 0.55, sight: 95, build: 0.3, fireMul: 0.75, dmg: 0.75 },
  { name: 'Hard', aim: 0.038, react: 0.35, sight: 120, build: 0.55, fireMul: 0.95, dmg: 0.9 },
  { name: 'Insane', aim: 0.022, react: 0.2, sight: 150, build: 0.8, fireMul: 1, dmg: 1 },
];
const COUNTS = [16, 30, 50];
const OUTFITS = [
  { name: 'Ranger', suit: 'ranger', shirt: '#2f7d4f', pants: '#3b3326', accent: '#d9a441', hair: '#3a2414', skin: '#e0ac7e', hairStyle: 0, face: 0, shoes: '#2a2a2a', top: 3, jacket: '#4a5a3a', pads: true, gloves: true, eyes: '#3a6a3a' },
  { name: 'Volt', suit: 'volt', shirt: '#ffd400', pants: '#1d1d24', accent: '#00c2ff', hair: '#101010', skin: '#8d5a3b', hairStyle: 2, face: 2, shoes: '#f2f2f2', top: 1, eyes: '#1a1a1a' },
  { name: 'Coral', suit: 'coral', shirt: '#ff6f61', pants: '#2a4a7a', accent: '#ffffff', hair: '#f3d36b', skin: '#f1c7a1', hairStyle: 3, face: 0, shoes: '#ffffff', top: 0, eyes: '#2a5a8a' },
  { name: 'Midnight', suit: 'midnight', shirt: '#24203a', pants: '#141420', accent: '#a855f7', hair: '#d8d8e0', skin: '#c68b62', hairStyle: 1, face: 1, shoes: '#111111', top: 2, jacket: '#2e2a48', glasses: true, eyes: '#3a2414' },
  { name: 'Frost', suit: 'frost', shirt: '#bfe6ff', pants: '#3d5a80', accent: '#5ec8ff', hair: '#ffffff', skin: '#f5d0b5', hairStyle: 5, face: 3, shoes: '#3d5a80', top: 1, gloves: true, eyes: '#2a5a8a' },
  { name: 'Ember', suit: 'ember', shirt: '#c0392b', pants: '#2b2b2b', accent: '#ff9f1a', hair: '#ff6a00', skin: '#6e4630', hairStyle: 4, face: 2, shoes: '#2b2b2b', top: 2, jacket: '#3a1a14', beard: true, eyes: '#1a1a1a' },
];
const BOT_NAMES = ['PixelPanda', 'TacoTornado', 'BuildBuddy', 'NoodleNinja', 'CaptainCrate', 'SoggyWaffle', 'ZapZebra', 'RampRacer', 'MossyMango', 'CloudKicker', 'LlamaDrama', 'TurboTurnip', 'QuietQuokka', 'BlockBandit', 'SunnySide', 'FrostyFox', 'GlitchGoose', 'PebblePirate', 'MegaMuffin', 'WobbleBot', 'LuckyLemon', 'SneakySloth', 'BoltBadger', 'CrispyKoala', 'DizzyDingo', 'HoverHippo', 'JellyJet', 'KettleKing', 'MapleMoose', 'NovaNugget', 'OrbitOtter', 'PlankPilot', 'RustyRaven', 'SalsaShark', 'TinyTitan', 'UmbraUnicorn', 'VelvetViper', 'WaffleWizard', 'YonderYak', 'ZestyZorro', 'AcornAce', 'BreezyBee', 'ComboCrab', 'DuneDuck', 'EchoEel', 'FizzFalcon', 'GummyGator', 'HazelHawk', 'IcyIbis'];
const POI_NAMES = ['Rustbolt Yard', 'Pinecrest', 'Copper Market', 'Old Mill', 'Harbor Point', 'Cedar Ridge', 'Granite Quarry', 'Sunflower Farm'];
const PHASES = [
  { wait: 80, shrink: 50, r: 210, dps: 1 }, { wait: 55, shrink: 42, r: 125, dps: 2 }, { wait: 40, shrink: 35, r: 65, dps: 4 },
  { wait: 35, shrink: 30, r: 36, dps: 6 }, { wait: 30, shrink: 25, r: 16, dps: 8 }, { wait: 25, shrink: 25, r: 5, dps: 10 }, { wait: 20, shrink: 20, r: 0, dps: 14 },
];

const SAVE_KEY = 'stormfall_v1';
// game modes (offline): the classic solo drop, squads of three, a respawn race to 15, and a fully armed fast drop
const MODES = [
  { id: 'solo', name: 'Solo', note: 'The classic drop: last one standing wins.' },
  { id: 'squads', name: 'Squads', note: 'Teams of three (you and two bot teammates). Last team standing wins. No friendly fire.' },
  { id: 'rush', name: 'Respawn Rush', note: 'Get taken out and you drop back in 3 seconds with a fresh gun. First to 15 eliminations wins, or the most after 6 minutes.' },
  { id: 'loaded', name: 'Loaded Drop', note: 'Everyone lands fully armed with materials to build. The storm moves twice as fast.' },
];
let matchMode = 'solo';
const RUSH_TARGET = 15, RUSH_TIME = 360;
const save = { mode: 0, wins: 0, games: 0, kills: 0, best: 0, diff: 1, count: 1, outfit: 0, sens: 1, name: 'Player', fov: 72, quality: 'pretty', showFps: false, assist: 3, aimToggle: 0, input: '' };
try { Object.assign(save, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); } catch { /* fresh save */ }
if (save.assistV !== 2) { save.assist = 3; save.assistV = 2; } // 3 = Auto (the new default)
const persist = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* storage blocked */ } };

/* ================= audio ================= */
let AC = null, muted = false, noiseBuf = null;
function ac() {
  if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } }
  if (AC.state === 'suspended') AC.resume();
  return AC;
}
function noise(dur, freq, vol, type = 'lowpass', q = 0.8) {
  const a = ac(); if (!a || muted || vol < 0.004) return;
  window.SFXEngine.noise(a, null, dur, freq, vol, type, q); // shared engine noise
}
function tone(freq, dur, type, vol, to) {
  const a = ac(); if (!a || muted || vol < 0.004) return;
  window.SFXEngine.tone(a, null, freq, dur, type, vol, to); // shared engine voice
}
// Weapon voices: [crack, body length, body tone, thump Hz, tail, mechanical click Hz]
const SHOT = { light: [0.55, 0.09, 2400, 210, 0.35, 5200], mid: [0.7, 0.13, 1700, 150, 0.55, 4200], heavy: [0.85, 0.24, 1000, 95, 0.8, 3000], big: [1, 0.2, 1300, 85, 1.1, 3600], rocket: [0.3, 0.35, 600, 70, 0.9, 2200] };
const E = () => window.SFXEngine;
const SFX = { // layered sounds from the shared engine: every one has a transient, a body and a tail
  shot(kind, v = 1, pan = 0) {
    const a = ac(); if (!a || muted || v <= 0.004) return; const k = SHOT[kind] || SHOT.mid, e = E(), far = 1 - Math.min(1, v * 1.6);
    if (kind === 'rocket') { e.fx(a, null, 'whoosh', { v: 0.9 * v, dur: 0.6, pan }); e.tone(a, null, 140, 0.35, 'sine', 0.5 * v, 45, 0, pan); e.noise(a, null, 0.4, 700, 0.35 * v, 'lowpass', 0.7, 0, pan); return; }
    e.noise(a, null, 0.022, 6500, k[0] * 0.55 * v * (1 - far * 0.8), 'highpass', 0.7, 0, pan);          // the crack
    e.noise(a, null, k[1], k[2] * (1 - far * 0.5), 0.5 * v, 'lowpass', 0.8, 0, pan);                    // the body (duller far away)
    e.tone(a, null, k[3] * 1.8, k[1] * 1.1, 'sine', 0.42 * v * (1 - far * 0.6), k[3] * 0.5, 0, pan);   // the punch in your chest
    e.noise(a, null, 0.012, k[5], 0.12 * v * (1 - far), 'bandpass', 4, 0.004, pan);                     // the action cycling
    e.noise(a, null, k[4], 520, 0.12 * v * (0.6 + far), 'lowpass', 0.6, 0.03, pan);                      // the echo off the hills
    if (kind === 'heavy') e.noise(a, null, 0.3, 300, 0.25 * v, 'lowpass', 0.7, 0.01, pan);
  },
  build(v = 1, pan = 0) { const a = ac(); if (!a || muted || v <= 0.004) return; const e = E(); e.tone(a, null, 190, 0.12, 'sine', 0.32 * v, 85, 0, pan); e.noise(a, null, 0.07, 750, 0.28 * v, 'bandpass', 2.4, 0, pan); e.noise(a, null, 0.012, 3800, 0.1 * v, 'bandpass', 3, 0.05, pan); e.noise(a, null, 0.012, 3600, 0.08 * v, 'bandpass', 3, 0.09, pan); },
  chop(v = 1, pan = 0) { const a = ac(); if (!a || muted || v <= 0.004) return; const e = E(); e.noise(a, null, 0.02, 4200, 0.3 * v, 'bandpass', 1.4, 0, pan); for (const [f, g] of [[1180, 0.12], [1870, 0.07], [2930, 0.05]]) e.tone(a, null, f * (0.95 + Math.random() * 0.1), 0.16, 'sine', g * v, 0, 0, pan); e.tone(a, null, 150, 0.09, 'sine', 0.22 * v, 70, 0, pan); },
  hit(head) { const a = ac(); if (!a || muted) return; const e = E(); if (head) { e.fx(a, null, 'chime', { notes: [1760, 2637], gap: 0.03, v: 1.1 }); e.noise(a, null, 0.015, 7000, 0.14, 'highpass', 0.7); } else { e.tone(a, null, 1250, 0.05, 'triangle', 0.13); e.noise(a, null, 0.018, 4500, 0.16, 'bandpass', 2.5); } },
  pick() { const a = ac(); if (!a || muted) return; E().fx(a, null, 'pickup', { v: 1.3 }); E().noise(a, null, 0.05, 1600, 0.08, 'bandpass', 1.2); },
  chest(v = 1) { const a = ac(); if (!a || muted || v <= 0.004) return; const e = E(); e.tone(a, null, 220, 0.25, 'sawtooth', 0.05 * v, 330); e.noise(a, null, 0.2, 900, 0.12 * v, 'bandpass', 3); e.fx(a, null, 'chime', { notes: [784, 988, 1175, 1568], gap: 0.06, v: 1.2 * v, at: 0.12 }); e.noise(a, null, 0.6, 7000, 0.05 * v, 'highpass', 0.7, 0.15); },
  boom(v = 1, pan = 0) { const a = ac(); if (!a || muted || v <= 0.004) return; E().fx(a, null, 'explosion', { v: 1.6 * v, pan }); for (let i = 0; i < 5; i++) E().noise(a, null, 0.05, 1500 + Math.random() * 2500, 0.08 * v, 'bandpass', 2, 0.25 + i * 0.09 + Math.random() * 0.05, pan); },
  hurt() { const a = ac(); if (!a || muted) return; const e = E(); e.fx(a, null, 'punch', { v: 1.1 }); e.tone(a, null, 240, 0.18, 'sawtooth', 0.05, 150, 0.02); },
  elim() { const a = ac(); if (!a || muted) return; const e = E(); e.fx(a, null, 'chime', { notes: [988, 1480], gap: 0.09, v: 1.6 }); e.tone(a, null, 123, 0.4, 'triangle', 0.14, 0, 0.09); e.noise(a, null, 0.4, 6000, 0.06, 'highpass', 0.7, 0.09); },
  glide() { const a = ac(); if (!a || muted) return; const e = E(); e.noise(a, null, 0.09, 500, 0.4, 'lowpass', 0.8); e.tone(a, null, 110, 0.15, 'sine', 0.3, 60); e.fx(a, null, 'whoosh', { v: 0.9, dur: 0.8, at: 0.05 }); },
  reload() { const a = ac(); if (!a || muted) return; const e = E(); e.noise(a, null, 0.03, 2600, 0.2, 'bandpass', 2.5); e.tone(a, null, 420, 0.04, 'triangle', 0.06, 300); e.noise(a, null, 0.04, 1800, 0.28, 'bandpass', 2, 0.2); e.tone(a, null, 260, 0.05, 'sine', 0.12, 180, 0.2); e.noise(a, null, 0.025, 3800, 0.22, 'bandpass', 3, 0.34); e.noise(a, null, 0.03, 3000, 0.2, 'bandpass', 3, 0.42); },
  storm() { const a = ac(); if (!a || muted) return; const e = E(); e.noise(a, null, 0.6, 180, 0.3, 'lowpass', 0.7); for (let i = 0; i < 4; i++) e.noise(a, null, 0.02, 3000 + Math.random() * 3000, 0.1, 'bandpass', 3, i * 0.05 + Math.random() * 0.04); e.tone(a, null, 70, 0.5, 'sawtooth', 0.05, 55); },
  win() { const a = ac(); if (!a || muted) return; const e = E(); e.fx(a, null, 'chime', { notes: [523, 659, 784, 1047, 1319], gap: 0.12, v: 1.4 }); for (const f of [262, 330, 392]) e.tone(a, null, f, 1.4, 'sawtooth', 0.04, 0, 0.6); e.noise(a, null, 1.2, 7000, 0.05, 'highpass', 0.7, 0.6); },
  heal() { const a = ac(); if (!a || muted) return; const e = E(); e.tone(a, null, 520, 0.4, 'sine', 0.1, 1040); e.fx(a, null, 'chime', { notes: [1047, 1319, 1568], gap: 0.08, v: 0.7, at: 0.15 }); },
  empty() { const a = ac(); if (!a || muted) return; E().noise(a, null, 0.012, 3200, 0.18, 'bandpass', 4); E().tone(a, null, 900, 0.025, 'triangle', 0.04); },
};
function pan3(x, z) { // -1 left .. 1 right of where the camera faces
  if (!camera) return 0; const dx = x - camera.position.x, dz = z - camera.position.z, l = Math.hypot(dx, dz); if (l < 1.5) return 0;
  const e = camera.matrixWorld.elements; return clamp((dx * e[0] + dz * e[2]) / l, -1, 1) * 0.75;
}
function vol3(x, y, z, range = 260) {
  if (!camera) return 1;
  const d = Math.hypot(x - camera.position.x, y - camera.position.y, z - camera.position.z);
  const v = clamp(1 - d / range, 0, 1); return v * v;
}

/* ================= renderer and scene ================= */
const view = $('view'), hud = $('hud'), hctx = hud.getContext('2d');
const renderer = device({ canvas: view, antialias: true, powerPreference: 'high-performance' },'island');
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.95;
const scene = new THREE.Scene();
const SKY = new THREE.Color(0x7fa9cf), FOG = new THREE.Color(0xc4d3dc), STORM_FOG = new THREE.Color(0x4b3a6e);
scene.background = SKY.clone(); scene.fog = new THREE.Fog(FOG.clone(), 110, 560);
// a real sky: deep blue overhead fading to haze at the horizon, with a soft glow round the sun
const skyMat = new THREE.ShaderMaterial({
  uniforms: { top: { value: new THREE.Color(0x3f6f9f) }, horizon: { value: FOG.clone() }, sunDir: { value: new THREE.Vector3(120, 220, 80).normalize() } },
  vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }',
  fragmentShader: `uniform vec3 top, horizon, sunDir; varying vec3 vD;
    void main(){ vec3 d = normalize(vD); float h = max(d.y, 0.0);
      vec3 c = mix(horizon, top, pow(h, 0.55)); c = mix(c, horizon * 0.8, smoothstep(0.0, -0.25, d.y));
      float sd = max(dot(d, normalize(sunDir)), 0.0); c += vec3(1.0, 0.92, 0.75) * (pow(sd, 900.0) * 6.0 + pow(sd, 18.0) * 0.25);
      gl_FragColor = vec4(c, 1.0); }`,
  side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: true,
});
const skyDome = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 16), skyMat); skyDome.frustumCulled = false; skyDome.renderOrder = -1; scene.add(skyDome);
const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 1400);
scene.add(new THREE.HemisphereLight(0xcfe0ee, 0x5a5640, 0.85));
const sun = new THREE.DirectionalLight(0xffe9c8, 2.9); sun.position.set(120, 220, 80); scene.add(sun); scene.add(sun.target);
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.06;
Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 10, far: 600 });
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
for (const rt of [composer.renderTarget1, composer.renderTarget2]) { rt.depthTexture = new THREE.DepthTexture(); rt.depthTexture.type = THREE.UnsignedIntType; }
const aoPass = new ShaderPass(AOShader); shareLight(aoPass); // binds every sampler the shared AO shader declares
aoPass.render = function (rdr, writeBuffer, readBuffer) {
  this.uniforms.tDiffuse.value = readBuffer.texture; this.uniforms.tDepth.value = readBuffer.depthTexture;
  this.uniforms.proj.value.copy(camera.projectionMatrix); this.uniforms.projInv.value.copy(camera.projectionMatrixInverse);
  this._fsQuad.material = this.material; rdr.setRenderTarget(this.renderToScreen ? null : writeBuffer); this._fsQuad.render(rdr);
};
Object.assign(aoPass.uniforms.radius, { value: 1.4 }); aoPass.uniforms.strength.value = 0.9; aoPass.uniforms.maxDist.value = 70; aoPass.uniforms.bounce.value = 0.45; aoPass.uniforms.giRadius.value = 3.5;
aoPass.material.defines.LOW = 1;
composer.addPass(aoPass);
composer.addPass(new OutputPass());
const grade = new ShaderPass(GradeShader); composer.addPass(grade);
{ const u = grade.uniforms; u.lift.value.set(0.006, 0.008, 0.012); u.gamma.value.set(1, 1, 1); u.gain.value.set(1.02, 1.0, 0.97); u.shadowTint.value.set(-0.004, 0.0, 0.01); u.highTint.value.set(0.012, 0.006, -0.01); u.sat.value = 0.88; u.contrast.value = 1.07; u.sharp.value = 0.18; }
function applyQuality() {
  const pretty = save.quality === 'pretty';
  renderer.setPixelRatio(pretty ? Math.min(devicePixelRatio, 1.75) : 1);
  renderer.shadowMap.enabled = pretty; sun.castShadow = pretty;
  if (typeof blobMat !== 'undefined') blobMat.visible = !pretty;
  resize();
}
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  if (typeof composer !== 'undefined') { composer.setSize(w, h); const pr = renderer.getPixelRatio(); grade.uniforms.texel.value.set(1 / (w * pr), 1 / (h * pr)); }
  hud.width = w; hud.height = h;
}
addEventListener('resize', resize); resize();

function canvasTex(size, draw) {
  const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const matCache = new Map();
function M(color, opts) {
  const key = color + (opts ? JSON.stringify(opts) : '');
  let m = matCache.get(key);
  if (!m) { m = new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...opts }); matCache.set(key, m); }
  return m;
}
const basicCache = new Map();
function MB(color) { let m = basicCache.get(color); if (!m) { m = new THREE.MeshBasicMaterial({ color }); basicCache.set(color, m); } return m; }
const geoCache = new Map();
function bx(w, h, d) { const k = w + ',' + h + ',' + d; let g = geoCache.get(k); if (!g) { g = new THREE.BoxGeometry(w, h, d); geoCache.set(k, g); } return g; }
function part(parent, w, h, d, mat, x, y, z) { const m = new THREE.Mesh(bx(w, h, d), mat); m.position.set(x, y, z); parent.add(m); return m; }

/* ---------- building textures ---------- */
const TEX = {
  wood: canvasTex(128, (g, s) => {
    g.fillStyle = '#b98250'; g.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 32) {
      g.fillStyle = `hsl(28,45%,${38 + Math.random() * 10}%)`; g.fillRect(0, y, s, 30);
      g.fillStyle = '#6b4524'; g.fillRect(0, y + 30, s, 2);
      for (let k = 0; k < 5; k++) { g.strokeStyle = 'rgba(80,45,20,.35)'; g.beginPath(); const yy = y + 4 + Math.random() * 24; g.moveTo(0, yy); g.bezierCurveTo(40, yy + 3, 80, yy - 3, 128, yy + 1); g.stroke(); }
      g.fillStyle = '#4a2f17'; g.fillRect((y * 37) % s, y, 2, 30);
    }
  }),
  brick: canvasTex(128, (g, s) => {
    g.fillStyle = '#d9cfc2'; g.fillRect(0, 0, s, s);
    for (let r = 0; r < 8; r++) for (let c = -1; c < 4; c++) {
      g.fillStyle = `hsl(${8 + Math.random() * 8},${45 + Math.random() * 10}%,${36 + Math.random() * 10}%)`;
      g.fillRect(c * 32 + (r % 2) * 16 + 1, r * 16 + 1, 30, 14);
    }
  }),
  metal: canvasTex(128, (g, s) => {
    const gr = g.createLinearGradient(0, 0, s, s); gr.addColorStop(0, '#9ba6b2'); gr.addColorStop(0.5, '#86919d'); gr.addColorStop(1, '#a3adb8');
    g.fillStyle = gr; g.fillRect(0, 0, s, s); g.strokeStyle = '#66707b'; g.lineWidth = 3;
    for (let k = 0; k <= s; k += 64) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, s); g.stroke(); g.beginPath(); g.moveTo(0, k); g.lineTo(s, k); g.stroke(); }
    g.fillStyle = '#d4dae0';
    for (let x = 8; x < s; x += 64) for (let y = 8; y < s; y += 64) for (const [dx, dy] of [[0, 0], [48, 0], [0, 48], [48, 48]]) { g.beginPath(); g.arc(x + dx, y + dy, 3, 0, 7); g.fill(); }
  }),
};
const PMAT = {
  wood: new THREE.MeshStandardMaterial({ map: TEX.wood, roughness: 0.85 }),
  brick: new THREE.MeshStandardMaterial({ map: TEX.brick, roughness: 0.9 }),
  metal: new THREE.MeshStandardMaterial({ map: TEX.metal, roughness: 0.45, metalness: 0.45 }),
};
const PGEO = { wall: new THREE.BoxGeometry(G, G, 0.26), floor: new THREE.BoxGeometry(G, 0.26, G), ramp: new THREE.BoxGeometry(G * Math.SQRT2, 0.26, G) };

/* ================= building pieces ================= */
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0), WHITE = new THREE.Color(1, 1, 1);
// walls with openings cut in them (windows, doors, shop fronts) get their own instanced meshes, so a whole city of them draws cheaply
const WALL_CUTS = [16, 18, 56, 58]; // 16 window, 18 door, 56 window strip, 58 shop front with a door
function cutWallGeo(mask) {
  const t = G / 3, geos = [];
  for (let row = 0; row < 3; row++) {
    let c0 = -1;
    for (let col = 0; col <= 3; col++) {
      const solid = col < 3 && !(mask & (1 << (row * 3 + col)));
      if (solid && c0 < 0) c0 = col;
      if (!solid && c0 >= 0) {
        const g = new THREE.BoxGeometry((col - c0) * t, t, 0.26); g.translate((c0 + col) * t / 2 - G / 2, row * t + t / 2 - G / 2, 0);
        const uv = g.attributes.uv, pos = g.attributes.position;
        for (let v = 0; v < uv.count; v++) uv.setXY(v, (pos.getX(v) + G / 2) / G, (pos.getY(v) + G / 2) / G);
        geos.push(g); c0 = -1;
      }
    }
  }
  const m = mergeGeometries(geos); geos.forEach((g) => g.dispose()); return m;
}
function glassGeo(mask) { // panes in the window openings (not in doorways)
  const t = G / 3, geos = [];
  for (let col = 0; col < 3; col++) if ((mask & (1 << (3 + col))) && !(mask & (1 << col))) geos.push(new THREE.BoxGeometry(t, t, 0.05).translate((col + 0.5) * t - G / 2, 1.5 * t - G / 2, 0));
  if (!geos.length) return null;
  const m = mergeGeometries(geos); geos.forEach((g) => g.dispose()); return m;
}
const glassMat = new THREE.MeshStandardMaterial({ color: 0x9cc3da, roughness: 0.3, metalness: 0.1, transparent: true, opacity: 0.42, depthWrite: false, emissive: 0x2a4152, emissiveIntensity: 0.35 });
const pools = {}, poolNeed = {};
function makePool(key, geo, mat, cap) {
  const mesh = new THREE.InstancedMesh(geo, mat, cap); mesh.frustumCulled = false; mesh.count = 0;
  for (let i = 0; i < cap; i++) { mesh.setMatrixAt(i, ZERO); mesh.setColorAt(i, WHITE); }
  mesh.castShadow = mesh.receiveShadow = true; scene.add(mesh);
  const free = []; for (let i = cap - 1; i >= 0; i--) free.push(i);
  pools[key] = { mesh, free, cap, hi: 0, glass: null };
}
function addGlass(pool, geo) { // the glass shares the wall's instance transforms, so it moves, grows and vanishes with it
  if (!geo) return;
  const g = new THREE.InstancedMesh(geo, glassMat, pool.cap); g.instanceMatrix = pool.mesh.instanceMatrix; g.frustumCulled = false; g.count = 0; g.renderOrder = 2;
  scene.add(g); pool.glass = g;
}
function makePools() { // sized for the town pieces plus plenty of room for what players build
  for (const type of ['wall', 'floor', 'ramp']) for (const m of MAT_KEYS) makePool(type + m, PGEO[type], PMAT[m], (poolNeed[type + m] || 0) + 2400);
  for (const c of WALL_CUTS) { const geo = cutWallGeo(c), gg = glassGeo(c); for (const m of MAT_KEYS) { makePool('wall' + m + '@' + c, geo, PMAT[m], (poolNeed['wall' + m + '@' + c] || 0) + 400); addGlass(pools['wall' + m + '@' + c], gg); } }
}
function takeSlot(p, pool) {
  p.pool = pool; p.slot = pool.free.pop();
  if (p.slot + 1 > pool.hi) { pool.hi = p.slot + 1; pool.mesh.count = pool.hi; if (pool.glass) pool.glass.count = pool.hi; }
}
function resetPools() { for (const k in pools) { const P = pools[k]; P.free.length = 0; for (let i = P.cap - 1; i >= 0; i--) P.free.push(i); P.hi = 0; P.mesh.count = 0; if (P.glass) P.glass.count = 0; } }
const pieces = new Map(), cellIdx = new Map();
let growing = [], hpDirty = new Set(), propDirty = new Set(), netQuiet = false;
const cellKey = (i, j) => (i + 512) * 2048 + (j + 512);
const pkey = (type, i, j, k, dir) => (type === 'wall' ? `w${dir}:${i}:${j}:${k}` : type === 'floor' ? `f:${i}:${j}:${k}` : `r:${i}:${j}:${k}`);
function pieceCells(p) { if (p.type === 'wall') return p.dir === 0 ? [[p.i, p.j], [p.i, p.j - 1]] : [[p.i, p.j], [p.i - 1, p.j]]; return [[p.i, p.j]]; }
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
function pieceXform(type, i, j, k, dir, pos, eul) {
  if (type === 'wall') {
    if (dir === 0) { pos.set(i * G + G / 2, k * G + G / 2, j * G); eul.set(0, 0, 0); } else { pos.set(i * G, k * G + G / 2, j * G + G / 2); eul.set(0, Math.PI / 2, 0); }
  } else if (type === 'floor') { pos.set(i * G + G / 2, k * G, j * G + G / 2); eul.set(0, 0, 0); }
  else { pos.set(i * G + G / 2, k * G + G / 2, j * G + G / 2); eul.set(0, [0, -Math.PI / 2, Math.PI, Math.PI / 2][dir], Math.PI / 4); }
}
function writePiece(p) {
  const s = p.grow >= 1 ? 1 : 0.3 + 0.7 * (1 - (1 - p.grow) * (1 - p.grow));
  pieceXform(p.type, p.i, p.j, p.k, p.dir, _v, _e); _q.setFromEuler(_e); _s.set(s, s, s);
  _m.compose(_v, _q, _s); p.pool.mesh.setMatrixAt(p.slot, _m); p.pool.mesh.instanceMatrix.needsUpdate = true;
}
function tintPiece(p) {
  const f = clamp(p.hp / p.max, 0, 1); _c.setRGB(1, 0.5 + 0.5 * f, 0.5 + 0.5 * f); if (p.tint) _c.multiply(p.tint);
  p.pool.mesh.setColorAt(p.slot, _c); p.pool.mesh.instanceColor.needsUpdate = true;
}
function addPiece(type, mat, i, j, k, dir, o = {}) {
  const key = pkey(type, i, j, k, dir);
  if (pieces.has(key)) return null;
  const cut = type === 'wall' && o.edit && WALL_CUTS.includes(o.edit) && pools['wall' + mat + '@' + o.edit].free.length ? o.edit : 0;
  const pool = pools[type + mat + (cut ? '@' + cut : '')]; if (!pool.free.length) return null;
  const p = { type, mat, i, j, k, dir, key, max: MATS[mat].hp, hp: o.hp ?? MATS[mat].hp, slot: 0, pool: null, edit: cut, tint: o.tint ? new THREE.Color(o.tint) : null, grow: o.instant ? 1 : 0, buildLeft: o.instant ? 0 : MATS[mat].build, min: null, mx: null, _s: 0 };
  if (type === 'wall') {
    if (dir === 0) { p.min = [i * G, k * G, j * G - 0.15]; p.mx = [i * G + G, k * G + G, j * G + 0.15]; } else { p.min = [i * G - 0.15, k * G, j * G]; p.mx = [i * G + 0.15, k * G + G, j * G + G]; }
  } else if (type === 'floor') { p.min = [i * G, k * G - 0.13, j * G]; p.mx = [i * G + G, k * G + 0.13, j * G + G]; }
  else { p.min = [i * G, k * G, j * G]; p.mx = [i * G + G, k * G + G, j * G + G]; }
  takeSlot(p, pool);
  pieces.set(key, p);
  for (const [a, b] of pieceCells(p)) { const ck = cellKey(a, b); let s = cellIdx.get(ck); if (!s) { s = new Set(); cellIdx.set(ck, s); } s.add(p); }
  writePiece(p); tintPiece(p);
  if (!o.instant) growing.push(p);
  if (!netQuiet) emit(['pa', key, type, mat, i, j, k, dir, Math.round(p.hp), o.instant ? 1 : 0]);
  return p;
}
function removePiece(p, silent) {
  if (!pieces.has(p.key)) return;
  pieces.delete(p.key);
  if (p.editMesh) { scene.remove(p.editMesh); p.editMesh.geometry.dispose(); p.editMesh = null; }
  for (const [a, b] of pieceCells(p)) { const s = cellIdx.get(cellKey(a, b)); if (s) s.delete(p); }
  p.pool.mesh.setMatrixAt(p.slot, ZERO); p.pool.mesh.instanceMatrix.needsUpdate = true;
  p.pool.mesh.setColorAt(p.slot, WHITE); p.pool.mesh.instanceColor.needsUpdate = true;
  p.pool.free.push(p.slot);
  if (!silent) {
    burst((p.min[0] + p.mx[0]) / 2, (p.min[1] + p.mx[1]) / 2, (p.min[2] + p.mx[2]) / 2, MATS[p.mat].color, 10, 5, 0.8, true);
    if (!netQuiet) emit(['pr', p.key]);
  }
}
/* ---------- editing walls: a 3x3 grid of tiles; cut ones are openings you can walk and shoot through ---------- */
// mask bit (row * 3 + col) set = that tile is cut out. col runs along the wall, row from the bottom
function wallTileBox(p, col, row, mn, mx) {
  const t = G / 3, y0 = p.k * G + row * t;
  if (p.dir === 0) { mn[0] = p.i * G + col * t; mx[0] = mn[0] + t; mn[2] = p.j * G - 0.15; mx[2] = p.j * G + 0.15; }
  else { mn[2] = p.j * G + col * t; mx[2] = mn[2] + t; mn[0] = p.i * G - 0.15; mx[0] = p.i * G + 0.15; }
  mn[1] = y0; mx[1] = y0 + t;
}
function pieceBoxes(p) { // the solid boxes of a piece
  if (p.type !== 'wall' || !p.edit) return [[p.min, p.mx]];
  if (p._boxes && p._boxesMask === p.edit) return p._boxes;
  const out = [];
  for (let row = 0; row < 3; row++) for (let col = 0; col < 3; col++) if (!(p.edit & (1 << (row * 3 + col)))) { const mn = [0, 0, 0], mx = [0, 0, 0]; wallTileBox(p, col, row, mn, mx); out.push([mn, mx]); }
  p._boxes = out; p._boxesMask = p.edit; return out;
}
function drawEditedWall(p) {
  if (p.editMesh) { scene.remove(p.editMesh); p.editMesh.geometry.dispose(); p.editMesh = null; }
  const base = pools['wall' + p.mat];
  let want = !p.edit ? base : WALL_CUTS.includes(p.edit) ? pools['wall' + p.mat + '@' + p.edit] : null;
  if (want && want !== p.pool && !want.free.length) want = null; // that mesh is full: draw this wall on its own
  const home = want || base; // walls drawn on their own keep a hidden slot in the plain wall mesh
  if (home !== p.pool && home.free.length) {
    p.pool.mesh.setMatrixAt(p.slot, ZERO); p.pool.mesh.instanceMatrix.needsUpdate = true; p.pool.free.push(p.slot);
    takeSlot(p, home);
  }
  if (want && p.pool === want) { writePiece(p); tintPiece(p); return; }
  p.pool.mesh.setMatrixAt(p.slot, ZERO); p.pool.mesh.instanceMatrix.needsUpdate = true;
  const geos = [];
  for (const [mn, mx] of pieceBoxes(p)) {
    const g = new THREE.BoxGeometry(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]); g.translate((mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2);
    // texture coordinates follow the wall, so the cut wall still looks like the same wall
    const uv = g.attributes.uv, pos = g.attributes.position;
    for (let v = 0; v < uv.count; v++) { const along = p.dir === 0 ? pos.getX(v) - p.i * G : pos.getZ(v) - p.j * G; uv.setXY(v, along / G, (pos.getY(v) - p.k * G) / G); }
    geos.push(g);
  }
  if (!geos.length) return;
  const merged = mergeGeometries(geos); geos.forEach((g) => g.dispose());
  const m = new THREE.Mesh(merged, editMat(p)); m.castShadow = m.receiveShadow = true; scene.add(m); p.editMesh = m;
}
const editMats = new Map();
function editMat(p) { // a custom-cut wall keeps its paint
  if (!p.tint) return PMAT[p.mat];
  const k = p.mat + p.tint.getHex(); let m = editMats.get(k);
  if (!m) { m = PMAT[p.mat].clone(); m.color.copy(p.tint); editMats.set(k, m); }
  return m;
}
function editPiece(p, mask) {
  if (!pieces.has(p.key)) return;
  if (p.type === 'ramp') { // ramps: turn them round
    const nd = (p.dir + 2) % 4, hp = p.hp, mat = p.mat;
    removePiece(p, true); if (!netQuiet) emit(['pr', p.key]);
    addPiece('ramp', mat, p.i, p.j, p.k, nd, { hp, instant: true });
    return;
  }
  if (p.type !== 'wall') return;
  mask &= 511; if (mask === 511) mask = 0; // cutting every tile isn't allowed: that resets it
  p.edit = mask; drawEditedWall(p);
  if (!netQuiet) emit(['pe', p.key, mask]);
}
function damagePiece(p, dmg) {
  if (!pieces.has(p.key)) return;
  p.hp -= dmg;
  if (p.hp <= 0) removePiece(p); else { tintPiece(p); hpDirty.add(p); }
}
function updatePieces(dt) {
  if (!growing.length) return;
  growing = growing.filter((p) => {
    if (!pieces.has(p.key)) return false;
    if (p.grow < 1) { p.grow = Math.min(1, p.grow + dt / 0.22); writePiece(p); }
    if (p.buildLeft > 0 && isSim()) { p.buildLeft -= dt; p.hp = Math.min(p.max, p.hp + p.max * 0.7 * dt / MATS[p.mat].build); tintPiece(p); hpDirty.add(p); }
    return p.grow < 1 || (p.buildLeft > 0 && isSim());
  });
}
const rampU = (p, x, z) => { const lx = (x - p.i * G) / G, lz = (z - p.j * G) / G; return p.dir === 0 ? lx : p.dir === 1 ? lz : p.dir === 2 ? 1 - lx : 1 - lz; };

/* ================= the island (fixed layout) ================= */
const mr = mulberry(MAP_SEED);
// three cities of towers, shops and apartments, and five towns of houses with gardens; the streets follow the build grid
const BIG_POIS = ['Copper Market', 'Harbor Point', 'Rustbolt Yard'];
const POIS = [];
for (const name of [...POI_NAMES].sort((a, b) => BIG_POIS.includes(b) - BIG_POIS.includes(a))) {
  const big = BIG_POIS.includes(name);
  let R = big ? 64 : 46, ext = big ? 72 : 63;
  for (let tries = 0; tries < 1200; tries++) {
    if (tries && tries % 400 === 0) { R *= 0.85; ext *= 0.85; }
    const a = mr() * Math.PI * 2, r = Math.sqrt(mr()) * (ISLAND - ext - 36), x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (POIS.every((p) => Math.hypot(p.x - x, p.z - z) > p.r + ext + 20)) { POIS.push({ name, x, z, r: ext, R, big }); break; }
  }
}
POIS.sort((a, b) => POI_NAMES.indexOf(a.name) - POI_NAMES.indexOf(b.name));
const roads = [];
for (const p of POIS) {
  const near = POIS.filter((q) => q !== p).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z)).slice(0, 2);
  for (const q of near) if (!roads.some(([a, b]) => (a === q && b === p) || (a === p && b === q))) roads.push([p, q]);
}
const reserved = new Set();
const houseSpecs = [], chestSpots = [], lootSpots = [];
const blockSpecs = [], lampSpecs = [], parkTrees = [], parkedCars = [], townHouses = [];
const PAINT = {
  wood: ['#ffffff', '#ffffff', '#f6e4c2', '#d6e4f2', '#f2d2c8', '#dcecd0', '#cfc8be', '#fff2b8'],
  brick: ['#ffffff', '#ffffff', '#f4dccb', '#dcd2cb', '#eac2ae', '#c9b8b0'],
  metal: ['#ffffff', '#dce8f4', '#ece6d8', '#cfdccf', '#e2dcef'],
};
const ROOFS = ['#9a3a2c', '#5b5f66', '#6e4a30', '#3d5a72', '#7c6a46', '#4a5a3a'];
// one building: walls with windows and a door, a floor on every storey, a stairwell of ramps to the roof, and a pitched roof on houses
// style: house | shop | apartment | office. front: 0 = -z, 1 = +z, 2 = -x, 3 = +x
function building(i0, j0, w, d, st, mat, style, front, rng) {
  const list = [], paint = pick(PAINT[mat], rng), holes = new Set(), stairs = new Set(); let core = null;
  const add = (type, i, j, k, dir, edit = 0, tint = paint) => list.push([type, mat, i, j, k, dir, edit, tint]);
  if (style !== 'house' && st >= 2 && (d >= 3 || w >= 3)) {
    // a switchback stairwell: ramps alternate between two lanes, landing on a floor each storey, up to the roof
    if (d >= 3) {
      const a = front === 2 ? i0 + w - 2 : i0; core = { axis: 'z', a, b: j0 };
      for (let m = 0; m < st; m++) { const ii = a + (m & 1), jj = j0 + 1; add('ramp', ii, jj, m, m & 1 ? 3 : 1); holes.add(m + 1 + ',' + ii + ',' + jj); }
      for (let i = a; i < a + 2; i++) for (let j = j0; j < j0 + 3; j++) stairs.add(i + ',' + j);
    } else {
      const b = front === 0 ? j0 + d - 2 : j0; core = { axis: 'x', a: i0, b };
      for (let m = 0; m < st; m++) { const ii = i0 + 1, jj = b + (m & 1); add('ramp', ii, jj, m, m & 1 ? 2 : 0); holes.add(m + 1 + ',' + ii + ',' + jj); }
      for (let i = i0; i < i0 + 3; i++) for (let j = b; j < b + 2; j++) stairs.add(i + ',' + j);
    }
  } else if (st >= 2) { add('ramp', i0, j0, 0, 0); holes.add('1,' + i0 + ',' + j0); stairs.add(i0 + ',' + j0); stairs.add(i0 + 1 + ',' + j0); }
  const back = front ^ 1, backDoor = rng() < 0.5;
  for (let k = 0; k < st; k++) for (let side = 0; side < 4; side++) {
    const n = side < 2 ? w : d, mid = n >> 1;
    for (let s = 0; s < n; s++) {
      const r = rng(), face = side === front;
      let cut = 0;
      if (style === 'house') cut = r < (k ? 0.6 : 0.55) ? 16 : 0;
      else if (style === 'shop') cut = k === 0 ? (face ? 56 : r < 0.4 ? 16 : 0) : r < 0.7 ? 16 : 0;
      else if (style === 'apartment') cut = k === 0 ? (r < 0.5 ? 16 : 0) : r < 0.8 ? 16 : r < 0.9 ? 56 : 0;
      else if (mat === 'metal') cut = k === 0 ? (face || r < 0.5 ? 56 : 0) : r < 0.9 ? 56 : 0;
      else cut = k === 0 ? (face ? 56 : r < 0.6 ? 16 : 0) : r < 0.88 ? 16 : 0;
      if (k === 0 && s === mid && (face || (side === back && backDoor))) cut = face && style === 'shop' ? 58 : 18;
      if (side === 0) add('wall', i0 + s, j0, k, 0, cut);
      else if (side === 1) add('wall', i0 + s, j0 + d, k, 0, cut);
      else if (side === 2) add('wall', i0, j0 + s, k, 1, cut);
      else add('wall', i0 + w, j0 + s, k, 1, cut);
    }
  }
  for (let k = 1; k <= st; k++) for (let i = i0; i < i0 + w; i++) for (let j = j0; j < j0 + d; j++) if (!holes.has(k + ',' + i + ',' + j)) add('floor', i, j, k, 0);
  if (style === 'house') { // a pitched roof of ramps; three-wide houses get a flat ridge
    const roof = pick(ROOFS, rng), alongZ = w <= d, span = alongZ ? w : d, len = alongZ ? d : w;
    if (span <= 3) for (let a = 0; a < len; a++) {
      if (alongZ) { add('ramp', i0, j0 + a, st, 0, 0, roof); add('ramp', i0 + span - 1, j0 + a, st, 2, 0, roof); if (span === 3) add('floor', i0 + 1, j0 + a, st + 1, 0, 0, roof); }
      else { add('ramp', i0 + a, j0, st, 1, 0, roof); add('ramp', i0 + a, j0 + span - 1, st, 3, 0, roof); if (span === 3) add('floor', i0 + a, j0 + 1, st + 1, 0, 0, roof); }
    }
  }
  for (let i = i0; i < i0 + w; i++) for (let j = j0; j < j0 + d; j++) reserved.add(i + ',' + j);
  // chests and floor loot on every storey (and on flat roofs you can climb to), never on the stairs
  const free = []; for (let i = i0; i < i0 + w; i++) for (let j = j0; j < j0 + d; j++) if (!stairs.has(i + ',' + j)) free.push([i, j]);
  const roofOpen = style !== 'house' && st >= 2;
  if (free.length) for (let k = 0; k <= st; k++) {
    if (k === st && !roofOpen) break;
    const y = k ? k * G + 0.13 : 0, cell = () => { const [i, j] = free[Math.floor(rng() * free.length)]; return [i * G + G / 2, j * G + G / 2]; };
    let [cx, cz] = cell(); chestSpots.push({ x: cx, y, z: cz, p: k === 0 ? 0.7 : k === st ? 0.45 : 0.55 });
    if (rng() < 0.8) { [cx, cz] = cell(); lootSpots.push({ x: cx + 0.6, y, z: cz - 0.6 }); }
  }
  houseSpecs.push({ i0, j0, w, d, st, mat, style, list, paint, core, front });
}
for (const P of POIS) {
  const rng = mulberry(MAP_SEED * 31 + Math.round(P.x * 7 + P.z * 13));
  const pitch = P.big ? 8 : 7, blk = pitch - 2, ci = Math.round(P.x / G), cj = Math.round(P.z / G), n = Math.ceil(P.R / (pitch * G)) + 1;
  let ext = 0;
  for (let bx = -n; bx < n; bx++) for (let bz = -n; bz < n; bz++) {
    const b0i = ci + 1 + bx * pitch, b0j = cj + 1 + bz * pitch;
    const mx = (b0i + blk / 2) * G, mz = (b0j + blk / 2) * G, dist = Math.hypot(mx - P.x, mz - P.z);
    if (dist > P.R) continue;
    const q = dist / P.R, park = q > 0.3 && rng() < (P.big ? 0.09 : 0.13);
    const B = { x0: (b0i - 1) * G, z0: (b0j - 1) * G, S: pitch * G, bx0: b0i * G, bz0: b0j * G, bs: blk * G, big: P.big, yard: !P.big || park, park };
    blockSpecs.push(B);
    for (const [cx, cz] of [[B.x0, B.z0], [B.x0 + B.S, B.z0], [B.x0, B.z0 + B.S], [B.x0 + B.S, B.z0 + B.S]]) ext = Math.max(ext, Math.hypot(cx - P.x, cz - P.z));
    // street lamps on the sidewalk corners, and on the middle of each side in the cities
    const e0 = B.bx0 - 0.75, e1 = B.bx0 + B.bs + 0.75, f0 = B.bz0 - 0.75, f1 = B.bz0 + B.bs + 0.75;
    lampSpecs.push({ x: e0, z: f0, a: Math.PI * 0.75 }, { x: e1, z: f1, a: -Math.PI * 0.25 });
    if (P.big) lampSpecs.push({ x: (e0 + e1) / 2, z: f0, a: Math.PI / 2 }, { x: (e0 + e1) / 2, z: f1, a: -Math.PI / 2 }, { x: e0, z: (f0 + f1) / 2, a: Math.PI }, { x: e1, z: (f0 + f1) / 2, a: 0 });
    // a parked car by the kerb now and then
    if (rng() < (P.big ? 0.4 : 0.3)) { const side = Math.floor(rng() * 4), t = 0.25 + rng() * 0.5, lane = 2.4;
      parkedCars.push(side === 0 ? { x: B.bx0 + B.bs * t, z: B.bz0 - lane, a: 0 } : side === 1 ? { x: B.bx0 + B.bs * t, z: B.bz0 + B.bs + lane, a: Math.PI } : side === 2 ? { x: B.bx0 - lane, z: B.bz0 + B.bs * t, a: Math.PI / 2 } : { x: B.bx0 + B.bs + lane, z: B.bz0 + B.bs * t, a: -Math.PI / 2 }); }
    if (park) {
      for (let k = 0; k < 5; k++) parkTrees.push({ x: B.bx0 + 3 + rng() * (B.bs - 6), z: B.bz0 + 3 + rng() * (B.bs - 6), s: 0.8 + rng() * 0.4, hue: rng() });
      chestSpots.push({ x: B.bx0 + B.bs / 2, y: 0, z: B.bz0 + B.bs / 2, p: 0.8 });
      continue;
    }
    const front = (i0, j0, w, d) => { const g = [j0 - b0j, b0j + blk - (j0 + d), i0 - b0i, b0i + blk - (i0 + w)]; let f = 0; for (let s = 1; s < 4; s++) if (g[s] < g[f] || (g[s] === g[f] && rng() < 0.5)) f = s; return f; };
    const place = (w, d, st, mat, style, i0 = b0i + Math.floor(rng() * (blk - w + 1)), j0 = b0j + Math.floor(rng() * (blk - d + 1))) => building(i0, j0, w, d, st, mat, style, front(i0, j0, w, d), rng);
    if (P.big) {
      if (q < 0.5) place(4 + (rng() < 0.5), 4 + (rng() < 0.5), 4 + Math.floor(rng() * 3), rng() < 0.55 ? 'metal' : 'brick', 'office');
      else if (rng() < 0.5) { // two shops side by side with an alley between
        const a = 2 + (rng() < 0.5), d1 = 4 + Math.floor(rng() * 3), d2 = 4 + Math.floor(rng() * 3), m = () => pick(['brick', 'brick', 'wood', 'metal'], rng);
        place(a, d1, 2 + Math.floor(rng() * 2), m(), 'shop', b0i, rng() < 0.5 ? b0j : b0j + blk - d1);
        place(blk - a - 1, d2, 2 + Math.floor(rng() * 2), m(), 'shop', b0i + a + 1, rng() < 0.5 ? b0j : b0j + blk - d2);
      } else { const w = 4 + Math.floor(rng() * 3), d = 3 + (rng() < 0.5); place(w, d, 2 + Math.floor(rng() * 3), pick(['brick', 'brick', 'wood'], rng), 'apartment'); }
    } else if (HOUSES) { // one house from the pack per garden, facing the middle of town
      const m = Math.floor(rng() * HOUSES.length), H = HOUSES[m], cx = B.bx0 + B.bs / 2, cz = B.bz0 + B.bs / 2, dx = P.x - cx, dz = P.z - cz;
      const face = Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 3 : 2) : (dz > 0 ? 1 : 0), rot = [Math.PI, 0, -Math.PI / 2, Math.PI / 2][face];
      const sc = Math.min(1, (B.bs - 1.5) / Math.max(H.size[0], H.size[2])), c = Math.cos(rot), sn = Math.sin(rot);
      const boxes = H.boxes.map(([x0, y0, z0, x1, y1, z1]) => { const ax = (x0 * c + z0 * sn) * sc, az = (-x0 * sn + z0 * c) * sc, bx = (x1 * c + z1 * sn) * sc, bz = (-x1 * sn + z1 * c) * sc;
        return [[cx + Math.min(ax, bx), y0 * sc, cz + Math.min(az, bz)], [cx + Math.max(ax, bx), y1 * sc, cz + Math.max(az, bz)]]; });
      const hw = H.size[0] * sc / 2, hd = H.size[2] * sc / 2, ex = face > 1 ? hd : hw, ez = face > 1 ? hw : hd;
      townHouses.push({ m, x: cx, z: cz, rot, sc, boxes, min: [cx - ex, 0, cz - ez], mx: [cx + ex, H.size[1] * sc, cz + ez] });
      for (let i = Math.floor((cx - ex) / G); i <= Math.floor((cx + ex) / G); i++) for (let j = Math.floor((cz - ez) / G); j <= Math.floor((cz + ez) / G); j++) reserved.add(i + ',' + j);
      // no way in: the chests and loot wait in the front and back gardens
      const fx = [0, 0, -1, 1][face], fz = [-1, 1, 0, 0][face], fd = (face > 1 ? ex : ez) + 1.1;
      chestSpots.push({ x: cx + fx * fd + fz * 2, y: 0, z: cz + fz * fd - fx * 2, p: 0.75 }, { x: cx - fx * fd, y: 0, z: cz - fz * fd, p: 0.5 });
      lootSpots.push({ x: cx + fx * fd - fz * 2.5, y: 0, z: cz + fz * fd + fx * 2.5 });
    } else {
      const m = () => pick(['wood', 'wood', 'wood', 'brick', 'brick', 'metal'], rng);
      if (rng() < 0.45) { const d1 = 2 + (rng() < 0.5), d2 = 2 + (rng() < 0.5); place(2, d1, 1 + (rng() < 0.5), m(), 'house', b0i, rng() < 0.5 ? b0j : b0j + blk - d1); place(2, d2, 1 + (rng() < 0.5), m(), 'house', b0i + 3, rng() < 0.5 ? b0j : b0j + blk - d2); }
      else { const w = 2 + (rng() < 0.5), d = 2 + Math.floor(rng() * 2); place(w, d, 1 + (rng() < 0.6), m(), 'house', rng() < 0.5 ? b0i : b0i + blk - w, rng() < 0.5 ? b0j : b0j + blk - d); }
    }
  }
  P.r = Math.max(26, ext);
}
for (const h of houseSpecs) for (const [type, mat, , , , , edit] of h.list) { const k = type + mat + (edit ? '@' + edit : ''); poolNeed[k] = (poolNeed[k] || 0) + 1; }
makePools();
/* ---------- hills: a height map, flattened around towns and the beach ---------- */
const hr = mulberry(MAP_SEED + 7);
const HILLS = [];
for (let k = 0; k < 16; k++) {
  const a = hr() * Math.PI * 2, r = 40 + hr() * 230;
  HILLS.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, r: 22 + hr() * 38, h: 4 + hr() * 11 });
}
{ const a = hr() * Math.PI * 2; HILLS.push({ x: Math.cos(a) * 120, z: Math.sin(a) * 120, r: 60, h: 24 }); } // one big mountain
const smooth01 = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
function rawHeight(x, z) {
  const d = Math.hypot(x, z);
  if (d > ISLAND - 4) return 0;
  let h = 1.3 * Math.sin(x * 0.031 + 1.3) * Math.sin(z * 0.027 + 0.4) + 0.7 * Math.sin(x * 0.07 + z * 0.05) + 1.1;
  for (const H of HILLS) { const dx = x - H.x, dz = z - H.z, q = (dx * dx + dz * dz) / (H.r * H.r); if (q < 5) h += H.h * Math.exp(-q * 1.6); }
  let f = smooth01((ISLAND - 8 - d) / 34);
  for (const P of POIS) f = Math.min(f, smooth01((Math.hypot(x - P.x, z - P.z) - (P.r + 6)) / 24));
  return Math.max(0, h) * f;
}
const HM_N = 350, HM_S = (WORLD * 2) / HM_N, HM = new Float32Array((HM_N + 1) * (HM_N + 1));
let HMAX = 0;
for (let j = 0; j <= HM_N; j++) for (let i = 0; i <= HM_N; i++) { const h = rawHeight(-WORLD + i * HM_S, -WORLD + j * HM_S); HM[j * (HM_N + 1) + i] = h; if (h > HMAX) HMAX = h; }
HMAX += 0.5;
function terrainAt(x, z) {
  const fx = (x + WORLD) / HM_S, fz = (z + WORLD) / HM_S;
  if (fx < 0 || fz < 0 || fx >= HM_N || fz >= HM_N) return 0;
  const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, W = HM_N + 1, o = j * W + i;
  return (HM[o] * (1 - u) + HM[o + 1] * u) * (1 - v) + (HM[o + W] * (1 - u) + HM[o + W + 1] * u) * v;
}
function rayTerrain(O, D, tmax) {
  let t0 = 0, t1 = tmax;
  if (O[1] > HMAX) { if (D[1] >= -1e-6) return -1; t0 = (HMAX - O[1]) / D[1]; }
  else if (D[1] > 1e-6) t1 = Math.min(t1, (HMAX - O[1]) / D[1]);
  if (t0 > t1) return -1;
  const f = (t) => O[1] + D[1] * t - terrainAt(O[0] + D[0] * t, O[2] + D[2] * t);
  let prev = t0, fp = f(t0);
  for (let t = t0; t < t1;) {
    t = Math.min(t1, t + 1.2);
    const ft = f(t);
    if (ft < 0 && fp >= 0) { let a = prev, b = t; for (let k = 0; k < 7; k++) { const m = (a + b) / 2; if (f(m) < 0) b = m; else a = m; } return b; }
    prev = t; fp = ft;
  }
  return -1;
}
const treeSpecs = [...parkTrees], rockSpecs = [], carSpecs = [];
const CAR_COLORS = ['#d6453d', '#3d7bd6', '#e8c33a', '#e8e8e8', '#4a9a4a', '#2b2d33', '#8a8f96'];
const clearOf = (x, z, pad) => !reserved.has(Math.floor(x / G) + ',' + Math.floor(z / G)) && POIS.every((p) => Math.hypot(p.x - x, p.z - z) > p.r + pad) && Math.hypot(x, z) < ISLAND - 14;
const forests = []; for (let k = 0; k < 20; k++) { const a = mr() * Math.PI * 2, r = mr() * 265; forests.push([Math.cos(a) * r, Math.sin(a) * r]); }
for (let k = 0; k < 1400 && treeSpecs.length < 460; k++) {
  let x, z;
  if (k % 3) { const f = forests[k % forests.length]; x = f[0] + (mr() + mr() + mr() - 1.5) * 40; z = f[1] + (mr() + mr() + mr() - 1.5) * 40; }
  else { const a = mr() * Math.PI * 2, r = Math.sqrt(mr()) * ISLAND; x = Math.cos(a) * r; z = Math.sin(a) * r; }
  if (clearOf(x, z, 4) && treeSpecs.every((t) => Math.hypot(t.x - x, t.z - z) > 3.2)) treeSpecs.push({ x, z, s: 0.8 + mr() * 0.6, hue: mr() });
}
for (let k = 0; k < 560 && rockSpecs.length < 100; k++) {
  const a = mr() * Math.PI * 2, r = Math.sqrt(mr()) * (ISLAND - 10), x = Math.cos(a) * r, z = Math.sin(a) * r;
  if (clearOf(x, z, 2) && treeSpecs.every((t) => Math.hypot(t.x - x, t.z - z) > 4)) rockSpecs.push({ x, z, s: 0.8 + mr() * 1.1, rot: mr() * 6 });
}
for (const c of parkedCars) carSpecs.push({ ...c, color: pick(CAR_COLORS, mr) });
for (const P of POIS) for (let k = 0; k < 2; k++) {
  for (let t = 0; t < 30; t++) {
    const a = mr() * Math.PI * 2, r = P.r + 4 + mr() * 10, x = P.x + Math.cos(a) * r, z = P.z + Math.sin(a) * r;
    if (clearOf(x, z, -P.r - 2) && carSpecs.every((c) => Math.hypot(c.x - x, c.z - z) > 8)) { carSpecs.push({ x, z, a: mr() * 6, color: pick(CAR_COLORS, mr) }); break; }
  }
}
for (let k = 0; k < 18; k++) { const t = treeSpecs[Math.floor(mr() * treeSpecs.length)]; chestSpots.push({ x: t.x + 2.2, y: terrainAt(t.x + 2.2, t.z + 0.4), z: t.z + 0.4, p: 0.8 }); }
for (const P of POIS) for (let k = 0; k < 4; k++) { const a = mr() * 6.28, r = mr() * P.r; lootSpots.push({ x: P.x + Math.cos(a) * r, y: 0, z: P.z + Math.sin(a) * r }); }

/* ---------- map art (ground texture and the minimap share it) ---------- */
const MP = 1536, mapCanvas = document.createElement('canvas'); mapCanvas.width = mapCanvas.height = MP;
const w2m = (v) => ((v + WORLD) / (2 * WORLD)) * MP, mScale = MP / (2 * WORLD);
{
  const g = mapCanvas.getContext('2d');
  g.fillStyle = '#2a9fd6'; g.fillRect(0, 0, MP, MP);
  g.fillStyle = '#e9d39a'; g.beginPath(); g.arc(MP / 2, MP / 2, (ISLAND + 4) * mScale, 0, 7); g.fill();
  g.fillStyle = '#74b74a'; g.beginPath(); g.arc(MP / 2, MP / 2, (ISLAND - 9) * mScale, 0, 7); g.fill();
  const nr = mulberry(5);
  for (let k = 0; k < 5200; k++) {
    const a = nr() * 6.283, r = Math.sqrt(nr()) * (ISLAND - 12) * mScale;
    g.fillStyle = `hsla(${90 + nr() * 30},${40 + nr() * 20}%,${36 + nr() * 14}%,.35)`;
    g.beginPath(); g.arc(MP / 2 + Math.cos(a) * r, MP / 2 + Math.sin(a) * r, (2 + nr() * 7) * MP / 1024, 0, 7); g.fill();
  }
  for (let j = 1; j < HM_N; j += 1) for (let i = 1; i < HM_N; i += 1) {
    const W = HM_N + 1, h = HM[j * W + i]; if (h < 0.6) continue;
    const sl = (HM[(j - 1) * W + i - 1] - HM[(j + 1) * W + i + 1]) * 0.22;
    g.fillStyle = sl > 0 ? `rgba(255,250,200,${Math.min(0.35, sl * 0.5)})` : `rgba(20,50,10,${Math.min(0.4, -sl * 0.5)})`;
    g.fillRect(w2m(-WORLD + i * HM_S) - 1, w2m(-WORLD + j * HM_S) - 1, HM_S * mScale + 1.5, HM_S * mScale + 1.5);
    if (h > 8) { g.fillStyle = `rgba(150,140,90,${Math.min(0.35, (h - 8) * 0.03)})`; g.fillRect(w2m(-WORLD + i * HM_S) - 1, w2m(-WORLD + j * HM_S) - 1, HM_S * mScale + 1.5, HM_S * mScale + 1.5); }
  }
  g.lineCap = 'round';
  for (const [a, b] of roads) { for (const [w, c] of [[9, '#a3875a'], [6, '#c9ad78']]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(w2m(a.x), w2m(a.z)); g.lineTo(w2m(b.x), w2m(b.z)); g.stroke(); } }
  const rect = (x, z, w, d, c) => { g.fillStyle = c; g.fillRect(w2m(x), w2m(z), w * mScale, d * mScale); };
  for (const B of blockSpecs) rect(B.x0 - 0.3, B.z0 - 0.3, B.S + 0.6, B.S + 0.6, '#5d6064');
  for (const B of blockSpecs) { rect(B.bx0 - 1.25, B.bz0 - 1.25, B.bs + 2.5, B.bs + 2.5, '#bdb9b1'); if (B.yard) rect(B.bx0 + 0.75, B.bz0 + 0.75, B.bs - 1.5, B.bs - 1.5, B.park ? '#5fa83e' : '#6fae48'); }
  for (const t of townHouses) { g.fillStyle = '#a8a39a'; g.fillRect(w2m(t.min[0]), w2m(t.min[2]), (t.mx[0] - t.min[0]) * mScale, (t.mx[2] - t.min[2]) * mScale); for (const [mn, mx] of t.boxes) if (mx[1] > 2.5) { g.fillStyle = '#8c5a48'; g.fillRect(w2m(mn[0]), w2m(mn[2]), (mx[0] - mn[0]) * mScale + 0.5, (mx[2] - mn[2]) * mScale + 0.5); } }
  for (const h of houseSpecs) { g.fillStyle = '#8f8d87'; g.fillRect(w2m(h.i0 * G) - 1, w2m(h.j0 * G) - 1, h.w * G * mScale + 2, h.d * G * mScale + 2); g.fillStyle = h.mat === 'wood' ? '#9c6b3e' : h.mat === 'brick' ? '#9b4a37' : '#7d8894'; g.fillRect(w2m(h.i0 * G), w2m(h.j0 * G), h.w * G * mScale, h.d * G * mScale); }
  for (const t of treeSpecs) { g.fillStyle = 'rgba(30,80,30,.55)'; g.beginPath(); g.arc(w2m(t.x), w2m(t.z), 2.4 * t.s * mScale, 0, 7); g.fill(); }
  for (const r of rockSpecs) { g.fillStyle = 'rgba(120,120,120,.8)'; g.beginPath(); g.arc(w2m(r.x), w2m(r.z), 1.6 * r.s * mScale, 0, 7); g.fill(); }
}
const groundTex = new THREE.CanvasTexture(mapCanvas); groundTex.colorSpace = THREE.SRGBColorSpace; groundTex.anisotropy = 8;
{
  const geo = new THREE.PlaneGeometry(WORLD * 2, WORLD * 2, HM_N, HM_N); geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), z = pos.getZ(i), r = Math.hypot(x, z); pos.setY(i, r > ISLAND + 1 ? -Math.min(4, (r - ISLAND - 1) * 0.3) : terrainAt(x, z)); }
  geo.computeVertexNormals();
  // close-up detail on top of the map colors: patchy grass and soil, with bumps that catch the light
  const detail = canvasTex(512, (g, S) => {
    const id = g.createImageData(S, S);
    const n = (x, y, f, sd) => { let v = 0, a = 0.5; for (let o = 0; o < 4; o++) { const fx = x * f * (1 << o), fy = y * f * (1 << o); v += a * (Math.sin(fx * 1.7 + sd + Math.sin(fy * 1.3 + sd)) * 0.5 + 0.5); a *= 0.5; } return v; };
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = x / S * Math.PI * 2, v = y / S * Math.PI * 2, blades = Math.random();
      const big = n(u, v, 2, 1.3), mid = n(u + v, v - u, 6, 4.1);
      const k = 0.62 + big * 0.35 + mid * 0.18 + (blades - 0.5) * 0.22, dirt = Math.max(0, big - 0.62) * 2.2;
      const o = (y * S + x) * 4; id.data[o] = 255 * Math.min(1, k * (0.9 + dirt * 0.25)); id.data[o + 1] = 255 * Math.min(1, k * (1 - dirt * 0.18)); id.data[o + 2] = 255 * Math.min(1, k * (0.85 - dirt * 0.1)); id.data[o + 3] = 255;
    }
    g.putImageData(id, 0, 0);
  });
  detail.wrapS = detail.wrapT = THREE.RepeatWrapping; detail.colorSpace = THREE.NoColorSpace;
  const gm = new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.97 });
  gm.onBeforeCompile = (sh) => {
    sh.uniforms.tDetail = { value: detail };
    sh.vertexShader = 'varying vec3 vWorldG;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWorldG = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'uniform sampler2D tDetail; varying vec3 vWorldG;\n' + sh.fragmentShader.replace('#include <map_fragment>',
      '#include <map_fragment>\n\tvec3 dA = texture2D(tDetail, vWorldG.xz * 0.21).rgb, dB = texture2D(tDetail, vWorldG.xz * 0.037 + 0.3).rgb;\n\tdiffuseColor.rgb *= mix(vec3(1.0), dA * 1.15, 0.85) * mix(vec3(1.0), dB * 1.2, 0.6);\n\t{ float gl = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(gl) * vec3(0.95, 1.0, 0.78), 0.4) * 0.88; }');
  };
  landscape(gm,'island');const ground = new THREE.Mesh(geo, gm); ground.receiveShadow = true; scene.add(ground);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.MeshStandardMaterial({ color: 0x2aa7d8, roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.9 }));
  landscape(water.material,'sea');water.rotation.x = -Math.PI / 2; water.position.y = -0.7; scene.add(water);
  const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true });
  for (let k = 0; k < 24; k++) {
    const cg = new THREE.Group();
    for (let b = 0; b < 4; b++) { const s = new THREE.Mesh(new THREE.DodecahedronGeometry(8 + Math.random() * 8, 0), cloudMat); s.position.set(b * 10 - 15, Math.random() * 4, Math.random() * 8); s.scale.y = 0.55; cg.add(s); }
    cg.position.set(rand(-500, 500), rand(170, 220), rand(-500, 500)); scene.add(cg);
  }
}

/* ---------- city streets: asphalt with lane lines and zebra crossings, concrete sidewalks with kerbs ---------- */
{
  const HALF = G - 1.25; // roadway inside each block's square of street, measured from its edge
  const roadTex = (S, lines) => {
    const t = canvasTex(1024, (g, P) => {
      const k = P / S;
      g.fillStyle = '#505257'; g.fillRect(0, 0, P, P);
      for (let n = 0; n < 16; n++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '25,25,30' : '120,120,124'},${0.05 + Math.random() * 0.07})`; g.beginPath(); g.ellipse(Math.random() * P, Math.random() * P, 30 + Math.random() * 90, 14 + Math.random() * 40, Math.random() * 3, 0, 7); g.fill(); }
      for (let n = 0; n < 16000; n++) { const v = 55 + Math.random() * 55; g.fillStyle = `rgba(${v},${v},${v + 5},.55)`; g.fillRect(Math.random() * P, Math.random() * P, 1 + Math.random() * 2, 1 + Math.random() * 2); }
      for (let e = 0; e < 4; e++) {
        g.save(); g.translate(P / 2, P / 2); g.rotate(e * Math.PI / 2); g.translate(-P / 2, -P / 2);
        const gut = g.createLinearGradient(0, (HALF - 0.5) * k, 0, HALF * k); gut.addColorStop(0, 'rgba(20,20,24,0)'); gut.addColorStop(1, 'rgba(20,20,24,.35)');
        g.fillStyle = gut; g.fillRect(0, (HALF - 0.5) * k, P, 0.5 * k);
        if (lines) {
          g.fillStyle = '#e6cf72'; for (let x = HALF + 3.5; x < S - HALF - 4.5; x += 4) g.fillRect(x * k, 0, 2 * k, 0.08 * k);
          g.fillStyle = '#e8e8e4'; for (const x0 of [HALF + 0.5, S - HALF - 0.5 - 2.6]) for (let y = 0.3; y < HALF - 0.3; y += 0.9) g.fillRect(x0 * k, y * k, 2.6 * k, 0.45 * k);
          g.fillRect((HALF + 0.3) * k, 0, 0.12 * k, (HALF - 0.1) * k); g.fillRect((S - HALF - 0.42) * k, 0, 0.12 * k, (HALF - 0.1) * k);
        }
        g.restore();
      }
    });
    t.anisotropy = 8; return t;
  };
  const paveTex = canvasTex(256, (g, P) => {
    g.fillStyle = '#bdb8ae'; g.fillRect(0, 0, P, P);
    for (let n = 0; n < 5000; n++) { const v = 150 + Math.random() * 60; g.fillStyle = `rgba(${v},${v - 3},${v - 9},.5)`; g.fillRect(Math.random() * P, Math.random() * P, 1 + Math.random() * 2, 1 + Math.random() * 2); }
    g.fillStyle = 'rgba(70,66,60,.55)'; g.fillRect(0, 0, P, 2); g.fillRect(0, 0, 2, P); g.fillRect(0, P / 2, P, 1); g.fillRect(P / 2, 0, 1, P);
  });
  paveTex.wrapS = paveTex.wrapT = THREE.RepeatWrapping;
  const off = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 };
  for (const big of [true, false]) {
    const bl = blockSpecs.filter((B) => B.big === big); if (!bl.length) continue;
    const geos = bl.map((B) => new THREE.PlaneGeometry(B.S, B.S).rotateX(-Math.PI / 2).translate(B.x0 + B.S / 2, 0.02, B.z0 + B.S / 2));
    const m = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshStandardMaterial({ map: roadTex(bl[0].S, big), roughness: 0.92, ...off }));
    geos.forEach((g) => g.dispose()); m.receiveShadow = true; scene.add(m);
  }
  // sidewalks: whole plazas in the cities; a ring of pavement round the gardens in towns; a slab under every house
  const slabs = [], slab = (x0, z0, x1, z1, top) => { const g = new THREE.BoxGeometry(x1 - x0, top + 0.3, z1 - z0); g.translate((x0 + x1) / 2, (top - 0.3) / 2, (z0 + z1) / 2); slabs.push(g); };
  for (const B of blockSpecs) {
    const a0 = B.bx0 - 1.25, a1 = B.bx0 + B.bs + 1.25, b0 = B.bz0 - 1.25, b1 = B.bz0 + B.bs + 1.25;
    if (!B.yard) slab(a0, b0, a1, b1, 0.07);
    else { slab(a0, b0, a1, b0 + 2, 0.07); slab(a0, b1 - 2, a1, b1, 0.07); slab(a0, b0 + 2, a0 + 2, b1 - 2, 0.07); slab(a1 - 2, b0 + 2, a1, b1 - 2, 0.07); }
  }
  for (const h of houseSpecs) if (h.style === 'house') slab(h.i0 * G - 0.2, h.j0 * G - 0.2, (h.i0 + h.w) * G + 0.2, (h.j0 + h.d) * G + 0.2, 0.05);
  if (slabs.length) {
    const geo = mergeGeometries(slabs); slabs.forEach((g) => g.dispose());
    const p = geo.attributes.position, nm = geo.attributes.normal, uv = geo.attributes.uv;
    for (let v = 0; v < p.count; v++) { const x = p.getX(v), y = p.getY(v), z = p.getZ(v); if (Math.abs(nm.getY(v)) > 0.5) uv.setXY(v, x / 4, z / 4); else uv.setXY(v, (Math.abs(nm.getX(v)) > 0.5 ? z : x) / 4, y / 4); }
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: paveTex, roughness: 0.95 })); m.receiveShadow = true; scene.add(m);
  }
}

/* ---------- grass: real blades around you that sway in the wind (Pretty setting) ---------- */
const GRASS_N = 26000, GRASS_R = 24;
const grassGeo = new THREE.BufferGeometry();
grassGeo.setAttribute('position', new THREE.Float32BufferAttribute([-0.03, 0, 0, 0.03, 0, 0, 0.0, 0.36, 0.0, -0.03, 0, 0, 0.0, 0.36, 0, 0.03, 0, 0], 3));
grassGeo.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
grassGeo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1, 0, 0, 0.5, 1, 1, 0], 2));
const grassMat = new THREE.MeshStandardMaterial({ color: 0x8aa35a, roughness: 0.9, side: THREE.DoubleSide });
const grassU = { time: { value: 0 } };
grassMat.onBeforeCompile = (sh) => {
  sh.uniforms.time = grassU.time;
  sh.vertexShader = 'uniform float time; varying float vTip;\n' + sh.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\n\tvTip = uv.y; vec4 wp = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);\n\tfloat sway = sin(time * 1.7 + wp.x * 0.35 + wp.z * 0.27) * 0.5 + sin(time * 3.1 + wp.x * 0.9) * 0.2;\n\ttransformed.x += sway * 0.18 * uv.y * uv.y; transformed.z += sway * 0.08 * uv.y * uv.y;');
  sh.fragmentShader = 'varying float vTip;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n\tdiffuseColor.rgb *= mix(0.62, 1.18, vTip);');
};
const grassIM = new THREE.InstancedMesh(grassGeo, grassMat, GRASS_N); grassIM.frustumCulled = false; grassIM.receiveShadow = true; scene.add(grassIM);
let grassAt = { x: 1e9, z: 1e9 }, mapPix = null;
function scatterGrass(cx, cz) {
  if (!mapPix) mapPix = mapCanvas.getContext('2d').getImageData(0, 0, MP, MP).data;
  grassAt = { x: cx, z: cz }; let n = 0;
  for (let tries = 0; n < GRASS_N && tries < GRASS_N * 2; tries++) {
    const a = Math.random() * 6.283, d = Math.sqrt(Math.random()) * GRASS_R, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
    if (Math.hypot(x, z) > ISLAND - 4) continue;
    const mx = Math.floor(w2m(x)), mz = Math.floor(w2m(z)); if (mx < 0 || mz < 0 || mx >= MP || mz >= MP) continue;
    const o = (mz * MP + mx) * 4, R = mapPix[o], Gc = mapPix[o + 1], B = mapPix[o + 2];
    if (!(Gc > R + 12 && Gc > B + 12)) continue; // only where the map is grassy (no roads, sand, buildings or water)
    _m.compose(_v.set(x, terrainAt(x, z), z), _q.setFromEuler(_e.set(0, Math.random() * 6.28, (Math.random() - 0.5) * 0.3)), _s.set(1, 0.6 + Math.random() * 0.8, 1));
    grassIM.setMatrixAt(n++, _m);
  }
  for (let k = n; k < GRASS_N; k++) grassIM.setMatrixAt(k, ZERO);
  grassIM.instanceMatrix.needsUpdate = true;
}
function updateGrass(t) {
  grassIM.visible = save.quality === 'pretty';
  if (!grassIM.visible) return;
  grassU.time.value = t;
  if (Math.hypot(camera.position.x - grassAt.x, camera.position.z - grassAt.z) > 8) scatterGrass(camera.position.x, camera.position.z);
}

/* ---------- props: trees, rocks, cars ---------- */
// trees: a tapering bark trunk and a crown of uneven leafy clumps (the old cone pines looked like a toy)
const leafTex = canvasTex(256, (g, S) => {
  g.fillStyle = '#5d7d3c'; g.fillRect(0, 0, S, S);
  for (let k = 0; k < 2600; k++) { const x = Math.random() * S, y = Math.random() * S, l = 30 + Math.random() * 40; g.fillStyle = `hsl(${78 + Math.random() * 30}, ${30 + Math.random() * 25}%, ${l * 0.75}%)`; g.beginPath(); g.ellipse(x, y, 2 + Math.random() * 4, 1 + Math.random() * 2, Math.random() * 3, 0, 7); g.fill(); }
});
leafTex.wrapS = leafTex.wrapT = THREE.RepeatWrapping;
const barkTex = canvasTex(128, (g, S) => { g.fillStyle = '#4a3624'; g.fillRect(0, 0, S, S); for (let k = 0; k < 160; k++) { g.strokeStyle = `rgba(${20 + Math.random() * 40},${15 + Math.random() * 25},${10 + Math.random() * 15},.7)`; g.lineWidth = 1 + Math.random() * 3; const x = Math.random() * S; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + (Math.random() - 0.5) * 12, S); g.stroke(); } });
barkTex.wrapS = barkTex.wrapT = THREE.RepeatWrapping;
function crownGeometry(seed, n, spread, top) {
  let sd = seed; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  const parts = [];
  for (let k = 0; k < n; k++) {
    const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position, rr = 1.1 + rnd() * 1.1;
    for (let v = 0; v < p.count; v++) { const x = p.getX(v), y = p.getY(v), z = p.getZ(v), w = 1 + 0.28 * Math.sin(x * 4.1 + seed + k) * Math.sin(y * 3.7 + k) * Math.sin(z * 4.4); p.setXYZ(v, x * rr * w, y * rr * w * 0.8, z * rr * w); }
    const a = rnd() * 6.28, d = rnd() * spread; g.translate(Math.cos(a) * d, top + rnd() * 2.2 - 0.6, Math.sin(a) * d);
    g.computeVertexNormals(); parts.push(g);
  }
  const m = mergeGeometries(parts); parts.forEach((g) => g.dispose());
  // texture coordinates from position, so the leaves tile across the whole crown
  const p = m.attributes.position, uv = m.attributes.uv; for (let v = 0; v < p.count; v++) uv.setXY(v, (p.getX(v) + p.getZ(v)) * 0.35, p.getY(v) * 0.35);
  return m;
}
const trunkIM = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.2, 0.42, 4.6, 8).translate(0, 2.3, 0), new THREE.MeshStandardMaterial({ map: barkTex, roughness: 1 }), treeSpecs.length);
const canAIM = new THREE.InstancedMesh(crownGeometry(11, 6, 1.5, 4.6), new THREE.MeshStandardMaterial({ map: leafTex, roughness: 0.85 }), treeSpecs.length);
const canBIM = new THREE.InstancedMesh(crownGeometry(37, 4, 1.0, 6.2), new THREE.MeshStandardMaterial({ map: leafTex, roughness: 0.85 }), treeSpecs.length);
const rockIM = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0x8d9095, roughness: 0.95, flatShading: true }), rockSpecs.length);
for (const im of [trunkIM, canAIM, canBIM, rockIM]) { im.frustumCulled = false; im.castShadow = true; im.receiveShadow = im === rockIM; scene.add(im); }
const props = [];
treeSpecs.forEach((t, idx) => {
  _c.setHSL(0.2 + t.hue * 0.06, 0.2 + t.hue * 0.12, 0.8 + t.hue * 0.12); canAIM.setColorAt(idx, _c); _c.offsetHSL(0, 0, 0.04); canBIM.setColorAt(idx, _c);
  const by = terrainAt(t.x, t.z); props.push({ kind: 'tree', x: t.x, z: t.z, y: by, r: 0.55, s: t.s, idx, max: 200, gives: 'wood', gain: 9, top: 99, min: [t.x - 1.5 * t.s, by, t.z - 1.5 * t.s], mx: [t.x + 1.5 * t.s, by + 8 * t.s, t.z + 1.5 * t.s] });
});
rockSpecs.forEach((r, idx) => { const by = terrainAt(r.x, r.z); props.push({ kind: 'rock', x: r.x, z: r.z, y: by, r: 1.3 * r.s, s: r.s, rot: r.rot, idx, max: 280, gives: 'brick', gain: 8, top: by + 0.2 + 1.0 * r.s, min: [r.x - 1.5 * r.s, by, r.z - 1.3 * r.s], mx: [r.x + 1.5 * r.s, by + 1.25 * r.s, r.z + 1.3 * r.s] }); });
carSpecs.forEach((c) => {
  const g = new THREE.Group(); part(g, 4, 0.8, 1.9, M(c.color, { metalness: 0.4, roughness: 0.4 }), 0, 0.75, 0); part(g, 2.2, 0.7, 1.7, M('#3a4a5a', { metalness: 0.6, roughness: 0.2 }), -0.2, 1.5, 0);
  for (const sx of [-1.3, 1.3]) for (const sz of [-0.9, 0.9]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.3, 12), M('#1a1a1a')); w.rotation.x = Math.PI / 2; w.position.set(sx, 0.4, sz); g.add(w); }
  const by = terrainAt(c.x, c.z); g.position.set(c.x, by, c.z); g.rotation.y = c.a; g.traverse((o) => { o.castShadow = true; }); scene.add(g);
  const ext = 2.1;
  props.push({ kind: 'car', x: c.x, z: c.z, y: by, a: c.a, r: 2.0, mesh: g, max: 300, gives: 'metal', gain: 10, top: by + 1.85, min: [c.x - ext, by, c.z - ext], mx: [c.x + ext, by + 1.9, c.z + ext] });
});
// street lamps: knock them down for metal
const lampPoleIM = new THREE.InstancedMesh((() => {
  const parts = [new THREE.CylinderGeometry(0.07, 0.11, 5.4, 8).translate(0, 2.7, 0), new THREE.CylinderGeometry(0.2, 0.24, 0.5, 8).translate(0, 0.25, 0), new THREE.BoxGeometry(1.35, 0.09, 0.09).translate(0.62, 5.32, 0)];
  const m = mergeGeometries(parts); parts.forEach((g) => g.dispose()); return m;
})(), new THREE.MeshStandardMaterial({ color: 0x3a3f46, roughness: 0.45, metalness: 0.6 }), Math.max(1, lampSpecs.length));
const lampHeadIM = new THREE.InstancedMesh(new THREE.BoxGeometry(0.6, 0.16, 0.3).translate(1.25, 5.22, 0), new THREE.MeshStandardMaterial({ color: 0x2c3036, emissive: 0xffe4b0, emissiveIntensity: 0.55, roughness: 0.4 }), Math.max(1, lampSpecs.length));
for (const im of [lampPoleIM, lampHeadIM]) { im.frustumCulled = false; im.castShadow = true; scene.add(im); }
lampSpecs.forEach((l, idx) => props.push({ kind: 'lamp', x: l.x, z: l.z, y: 0, a: l.a, r: 0.22, idx, max: 120, gives: 'metal', gain: 6, top: 99, min: [l.x - 0.22, 0, l.z - 0.22], mx: [l.x + 0.22, 5.5, l.z + 0.22] }));
// the town houses: chip away at them for wood until they come down
const houseMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.82 });
const houseIMs = (HOUSES || []).map((H, m) => {
  const n = townHouses.filter((t) => t.m === m).length; if (!n) return null;
  const im = new THREE.InstancedMesh(H.geo, houseMat, n); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; scene.add(im); im.used = 0; return im;
});
const houseGrid = new Map();
for (const t of townHouses) {
  const im = houseIMs[t.m], pr = { kind: 'house', x: t.x, z: t.z, y: 0, r: 0, m: t.m, idx: im.used++, max: 2000, gives: 'wood', gain: 10, top: 99, min: t.min, mx: t.mx, boxes: t.boxes,
    xf: new THREE.Matrix4().compose(new THREE.Vector3(t.x, 0, t.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, t.rot, 0)), new THREE.Vector3(t.sc, t.sc, t.sc)) };
  props.push(pr);
  for (const [mn, mx] of t.boxes) { const e = { pr, mn, mx, _s: 0 };
    for (let i = Math.floor(mn[0] / G); i <= Math.floor(mx[0] / G); i++) for (let j = Math.floor(mn[2] / G); j <= Math.floor(mx[2] / G); j++) { const k = cellKey(i, j); let a = houseGrid.get(k); if (!a) houseGrid.set(k, (a = [])); a.push(e); } }
}
const propGrid = new Map(), PG = 8;
queueMicrotask(() => { for (const pr of props) { pr.alive = true; pr.hp = pr.max; writeProp(pr); } rebuildPropGrid(); });
function writeProp(pr) {
  if (pr.kind === 'car') { pr.mesh.visible = pr.alive; return; }
  if (pr.kind === 'house') { const im = houseIMs[pr.m]; im.setMatrixAt(pr.idx, pr.alive ? pr.xf : ZERO); im.instanceMatrix.needsUpdate = true; return; }
  if (pr.kind === 'lamp') {
    if (pr.alive) { _v.set(pr.x, pr.y, pr.z); _e.set(0, pr.a, 0); _q.setFromEuler(_e); _s.set(1, 1, 1); _m.compose(_v, _q, _s); } else _m.copy(ZERO);
    for (const im of [lampPoleIM, lampHeadIM]) { im.setMatrixAt(pr.idx, _m); im.instanceMatrix.needsUpdate = true; }
    return;
  }
  if (pr.kind === 'tree') {
    if (pr.alive) { _v.set(pr.x, pr.y, pr.z); _q.identity(); _s.set(pr.s, pr.s, pr.s); _m.compose(_v, _q, _s); } else _m.copy(ZERO);
    for (const im of [trunkIM, canAIM, canBIM]) { im.setMatrixAt(pr.idx, _m); im.instanceMatrix.needsUpdate = true; }
  } else {
    if (pr.alive) { _v.set(pr.x, pr.y + 0.2, pr.z); _e.set(0, pr.rot, 0); _q.setFromEuler(_e); _s.set(1.6 * pr.s, 1.1 * pr.s, 1.4 * pr.s); _m.compose(_v, _q, _s); } else _m.copy(ZERO);
    rockIM.setMatrixAt(pr.idx, _m); rockIM.instanceMatrix.needsUpdate = true;
  }
}
function damageProp(pr, dmg) {
  if (!pr.alive) return;
  pr.hp -= dmg; if (pr.hp > 0) propDirty.add(pr);
  if (pr.hp <= 0) {
    pr.alive = false; writeProp(pr);
    burst(pr.x, 1.5, pr.z, pr.kind === 'tree' ? '#3f7d32' : pr.kind === 'rock' ? '#8d9095' : pr.kind === 'lamp' ? '#5a6068' : '#9aa6b2', 12, 5, 0.9, true);
    if (pr.kind === 'house') for (let k = 0; k < 10; k++) burst(rand(pr.min[0], pr.mx[0]), rand(0.5, pr.mx[1] * 0.7), rand(pr.min[2], pr.mx[2]), pick(['#c9b8a0', '#8a7a6a', '#b85a4a', '#d8d0c4']), 10, 7, 1.2, true);
    if (!netQuiet) emit(['xr', props.indexOf(pr)]);
  }
}

/* ================= collision and raycasts ================= */
function groundAt(x, z, feet, info) {
  let g = terrainAt(x, z), gp = null;
  const arr = propGrid.get(Math.floor(x / PG) + ',' + Math.floor(z / PG));
  if (arr) for (const pr of arr) { if (!pr.alive || pr.kind === 'tree' || pr.top > feet + 0.75 || pr.top <= g) continue; if (Math.hypot(x - pr.x, z - pr.z) < pr.r * 0.85) g = pr.top; }
  const set = cellIdx.get(cellKey(Math.floor(x / G), Math.floor(z / G)));
  if (set) for (const p of set) {
    if (p.type === 'floor') { const top = p.k * G + 0.13; if (top <= feet + 0.75 && top > g) { g = top; gp = p; } }
    else if (p.type === 'ramp') { const h = p.k * G + G * clamp(rampU(p, x, z), 0, 1) + 0.13; if (h <= feet + 1.1 && h > g) { g = h; gp = p; } }
  }
  const hs = houseGrid.get(cellKey(Math.floor(x / G), Math.floor(z / G)));
  if (hs) for (const e of hs) { if (!e.pr.alive || x < e.mn[0] || x > e.mx[0] || z < e.mn[2] || z > e.mx[2]) continue; const top = e.mx[1]; if (top <= feet + 0.75 && top > g) { g = top; gp = null; } }
  if (info) info.p = gp;
  return g;
}
function ceilingAt(x, z, head) {
  let c = Infinity;
  const set = cellIdx.get(cellKey(Math.floor(x / G), Math.floor(z / G)));
  if (set) for (const p of set) {
    if (p.type === 'floor') { const b = p.k * G - 0.13; if (b >= head - 0.05 && b < c) c = b; }
    else if (p.type === 'ramp') { const b = p.k * G + G * clamp(rampU(p, x, z), 0, 1) - 0.2; if (b >= head - 0.05 && b < c) c = b; } // the underside of a ramp
  }
  const hs = houseGrid.get(cellKey(Math.floor(x / G), Math.floor(z / G)));
  if (hs) for (const e of hs) { if (!e.pr.alive || x < e.mn[0] || x > e.mx[0] || z < e.mn[2] || z > e.mx[2]) continue; const b = e.mn[1]; if (b >= head - 0.05 && b < c) c = b; }
  return c;
}
// a ramp's board at (x, z) that is too high to step onto but low enough to hit the body: you can't walk through it
function rampBlocks(x, z, feet) {
  const set = cellIdx.get(cellKey(Math.floor(x / G), Math.floor(z / G)));
  if (set) for (const p of set) {
    if (p.type !== 'ramp') continue;
    const u = rampU(p, x, z); if (u < 0 || u > 1) continue;
    const top = p.k * G + G * u + 0.13;
    if (top > feet + 1.1 && top - 0.42 < feet + 1.75) return true;
  }
  return false;
}
function collideRamps(c, ox, oz) {
  const R = 0.36, blocked = (x, z) => rampBlocks(x, z, c.y) || rampBlocks(x + R, z, c.y) || rampBlocks(x - R, z, c.y) || rampBlocks(x, z + R, c.y) || rampBlocks(x, z - R, c.y);
  if (!blocked(c.x, c.z) || blocked(ox, oz)) return; // already inside one (it was built on you): let you walk out
  if (!blocked(c.x, oz)) { c.z = oz; c.vz = 0; } else if (!blocked(ox, c.z)) { c.x = ox; c.vx = 0; } else { c.x = ox; c.z = oz; c.vx = c.vz = 0; }
}
let stamp = 1;
function collideWalls(c) {
  const ci = Math.floor(c.x / G), cj = Math.floor(c.z / G); stamp++;
  const R = 0.42;
  for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
    const set = cellIdx.get(cellKey(ci + di, cj + dj));
    if (set) for (const p of set) {
      if (p.type !== 'wall' || p._s === stamp) continue; p._s = stamp;
      for (const [mn, mx] of pieceBoxes(p)) {
        if (mx[1] <= c.y + 0.4 || mn[1] >= c.y + 1.8) continue;
        const qx = clamp(c.x, mn[0], mx[0]), qz = clamp(c.z, mn[2], mx[2]);
        const dx = c.x - qx, dz = c.z - qz, d2 = dx * dx + dz * dz;
        if (d2 >= R * R) continue;
        if (d2 > 1e-8) { const d = Math.sqrt(d2); c.x += (dx / d) * (R - d); c.z += (dz / d) * (R - d); }
        else if (p.dir === 0) c.z = c.z < (mn[2] + mx[2]) / 2 ? mn[2] - R : mx[2] + R;
        else c.x = c.x < (mn[0] + mx[0]) / 2 ? mn[0] - R : mx[0] + R;
      }
    }
    const hs = houseGrid.get(cellKey(ci + di, cj + dj)); if (!hs) continue;
    for (const e of hs) {
      if (e._s === stamp || !e.pr.alive) continue; e._s = stamp;
      const mn = e.mn, mx = e.mx;
      if (mx[1] <= c.y + 0.4 || mn[1] >= c.y + 1.8) continue;
      const qx = clamp(c.x, mn[0], mx[0]), qz = clamp(c.z, mn[2], mx[2]), dx = c.x - qx, dz = c.z - qz, d2 = dx * dx + dz * dz;
      if (d2 >= R * R) continue;
      if (d2 > 1e-8) { const d = Math.sqrt(d2); c.x += (dx / d) * (R - d); c.z += (dz / d) * (R - d); }
      else { const l = c.x - mn[0], r = mx[0] - c.x, b = c.z - mn[2], f = mx[2] - c.z, m = Math.min(l, r, b, f);
        if (m === l) c.x = mn[0] - R; else if (m === r) c.x = mx[0] + R; else if (m === b) c.z = mn[2] - R; else c.z = mx[2] + R; }
    }
  }
}
function rebuildPropGrid() {
  propGrid.clear();
  for (const pr of props) { if (!pr.alive) continue; const k = Math.floor(pr.x / PG) + ',' + Math.floor(pr.z / PG); let a = propGrid.get(k); if (!a) propGrid.set(k, (a = [])); a.push(pr); }
}
function collideProps(c) {
  const gx = Math.floor(c.x / PG), gz = Math.floor(c.z / PG);
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
    const arr = propGrid.get(gx + a + ',' + (gz + b)); if (!arr) continue;
    for (const pr of arr) {
      if (!pr.alive || pr.kind === 'house' || c.y > pr.top - 0.3) continue;
      const dx = c.x - pr.x, dz = c.z - pr.z, d = Math.hypot(dx, dz), R = pr.r + 0.4;
      if (d < R && d > 1e-6) { c.x = pr.x + (dx / d) * R; c.z = pr.z + (dz / d) * R; }
    }
  }
}
function rayBox(O, D, mn, mx, tmax) {
  let t0 = 0, t1 = tmax;
  for (let a = 0; a < 3; a++) {
    if (Math.abs(D[a]) < 1e-9) { if (O[a] < mn[a] || O[a] > mx[a]) return -1; continue; }
    let ta = (mn[a] - O[a]) / D[a], tb = (mx[a] - O[a]) / D[a];
    if (ta > tb) { const q = ta; ta = tb; tb = q; }
    if (ta > t0) t0 = ta; if (tb < t1) t1 = tb; if (t0 > t1) return -1;
  }
  return t0;
}
function rayRamp(p, O, D, tmax) {
  const kG = p.k * G, iG = p.i * G, jG = p.j * G;
  let f0, fd;
  if (p.dir === 0) { f0 = O[1] - kG - O[0] + iG; fd = D[1] - D[0]; }
  else if (p.dir === 1) { f0 = O[1] - kG - O[2] + jG; fd = D[1] - D[2]; }
  else if (p.dir === 2) { f0 = O[1] - kG - G + O[0] - iG; fd = D[1] + D[0]; }
  else { f0 = O[1] - kG - G + O[2] - jG; fd = D[1] + D[2]; }
  if (Math.abs(fd) < 1e-6) return -1;
  const t = -f0 / fd; if (t < 0 || t > tmax) return -1;
  const px = O[0] + D[0] * t, pz = O[2] + D[2] * t;
  return px >= iG - 0.01 && px <= iG + G + 0.01 && pz >= jG - 0.01 && pz <= jG + G + 0.01 ? t : -1;
}
const _cmn = [0, 0, 0], _cmx = [0, 0, 0]; let rayStamp = 0;
/* ---------- hitboxes that follow the body: capsules on the animated skeleton ---------- */
// [from bone, to bone, radius, part]  part: 2 = head, 1 = body, 0 = arms and legs
const HIT_BONES = [
  ['Head', 'HeadTop_End', 0.125, 2], ['Neck', 'Head', 0.06, 1],
  ['Hips', 'Spine', 0.16, 1], ['Spine', 'Spine2', 0.18, 1], ['Spine2', 'Neck', 0.12, 1], ['LeftArm', 'RightArm', 0.085, 1],
  ['LeftArm', 'LeftForeArm', 0.065, 0], ['LeftForeArm', 'LeftHand', 0.055, 0], ['RightArm', 'RightForeArm', 0.065, 0], ['RightForeArm', 'RightHand', 0.055, 0],
  ['LeftUpLeg', 'LeftLeg', 0.095, 0], ['LeftLeg', 'LeftFoot', 0.07, 0], ['LeftFoot', 'LeftToeBase', 0.055, 0],
  ['RightUpLeg', 'RightLeg', 0.095, 0], ['RightLeg', 'RightFoot', 0.07, 0], ['RightFoot', 'RightToeBase', 0.055, 0],
];
const _hv = new THREE.Vector3(), _hw = new THREE.Vector3();
function hitShapes(c) {
  const f = time; // worked out once per simulation step
  if (c._hsF === f && c._hs) return c._hs;
  const out = c._hs || (c._hs = []); out.length = 0; c._hsF = f;
  const rig = c.rig;
  if (rig && rig.root.visible && rig.bones) {
    rig.root.updateMatrixWorld(true);
    const bn = (n) => rig.bones['mixamorig' + n], at = c._rigAt || [c.x, c.y, c.z], ox = c.x - at[0], oy = c.y - at[1], oz = c.z - at[2]; // follow the body if it moved since it was posed
    for (const [a, b, r, part] of HIT_BONES) {
      const A = bn(a); if (!A) continue; const Bn = bn(b);
      A.getWorldPosition(_hv);
      if (Bn) Bn.getWorldPosition(_hw); else if (part === 2) _hw.set(_hv.x, _hv.y + 0.22, _hv.z); else continue;
      out.push([_hv.x + ox, _hv.y + oy, _hv.z + oz, _hw.x + ox, _hw.y + oy, _hw.z + oz, r, part]);
    }
    // the head bone sits at the base of the skull: centre the head capsule on the skull itself
    const h = out.find((q) => q[7] === 2);
    if (h) { const dx = h[3] - h[0], dy = h[4] - h[1], dz = h[5] - h[2]; h[0] += dx * 0.18; h[1] += dy * 0.18; h[2] += dz * 0.18; h[3] -= dx * 0.12; h[4] -= dy * 0.12; h[5] -= dz * 0.12; }
    if (out.length > 6) return out;
    out.length = 0;
  }
  // no animated skeleton for this one (still loading, or too far away to be animated): shapes from its state
  const x = c.x, y = c.y, z = c.z, fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw);
  if (c.state === 'sky') { // skydiving: lying flat, head forward
    out.push([x - fx * 0.75, y + 0.3, z - fz * 0.75, x + fx * 0.45, y + 0.3, z + fz * 0.45, 0.2, 1]);
    out.push([x + fx * 0.62, y + 0.32, z + fz * 0.62, x + fx * 0.8, y + 0.34, z + fz * 0.8, 0.13, 2]);
  } else if (!c.alive) {
    out.push([x - fx * 0.7, y + 0.2, z - fz * 0.7, x + fx * 0.6, y + 0.2, z + fz * 0.6, 0.2, 1]);
  } else {
    const cr = c.crouch || c.ncr, top = cr ? 1.12 : 1.5;
    out.push([x, y + 0.12, z, x, y + top - 0.32, z, 0.21, 1]);           // legs to chest
    out.push([x, y + top - 0.3, z, x, y + top - 0.05, z, 0.25, 1]);       // shoulders
    out.push([x + fx * (cr ? 0.06 : 0), y + top + 0.12, z + fz * (cr ? 0.06 : 0), x + fx * (cr ? 0.06 : 0), y + top + 0.3, z + fz * (cr ? 0.06 : 0), 0.13, 2]); // head
  }
  return out;
}
// ray against a capsule: returns the distance along the ray, or -1
function rayCapsule(O, D, q, tmax) {
  const ax = q[0], ay = q[1], az = q[2], bax = q[3] - ax, bay = q[4] - ay, baz = q[5] - az, r = q[6];
  const oax = O[0] - ax, oay = O[1] - ay, oaz = O[2] - az;
  const baba = bax * bax + bay * bay + baz * baz, bard = bax * D[0] + bay * D[1] + baz * D[2], baoa = bax * oax + bay * oay + baz * oaz;
  const rdoa = D[0] * oax + D[1] * oay + D[2] * oaz, oaoa = oax * oax + oay * oay + oaz * oaz;
  if (baba < 1e-8) { const h = rdoa * rdoa - oaoa + r * r; if (h < 0) return -1; const t = -rdoa - Math.sqrt(h); return t >= 0 && t < tmax ? t : -1; }
  const a = baba - bard * bard, b = baba * rdoa - baoa * bard, c = baba * oaoa - baoa * baoa - r * r * baba;
  let h = b * b - a * c;
  if (h >= 0 && a > 1e-9) {
    const t = (-b - Math.sqrt(h)) / a, y = baoa + t * bard;
    if (y > 0 && y < baba) return t >= 0 && t < tmax ? t : -1;
  }
  // the round ends
  let best = -1;
  for (const e of [0, 1]) {
    const px = O[0] - (ax + bax * e), py = O[1] - (ay + bay * e), pz = O[2] - (az + baz * e);
    const bb = D[0] * px + D[1] * py + D[2] * pz, cc = px * px + py * py + pz * pz - r * r; h = bb * bb - cc;
    if (h < 0) continue; const t = -bb - Math.sqrt(h); if (t >= 0 && t < tmax && (best < 0 || t < best)) best = t;
  }
  return best;
}
function rayCast(o, d, maxD, opts = {}) {
  let best = maxD, hit = null;
  const O = [o.x, o.y, o.z], D = [d.x, d.y, d.z];
  { // walk the build grid along the ray, so only pieces near it are tested (cities hold thousands of pieces)
    const rs = ++rayStamp, ax = Math.abs(D[0]), az = Math.abs(D[2]), sx = D[0] > 0 ? 1 : -1, sz = D[2] > 0 ? 1 : -1;
    let ci = Math.floor(O[0] / G), cj = Math.floor(O[2] / G);
    const tdx = ax > 1e-9 ? G / ax : Infinity, tdz = az > 1e-9 ? G / az : Infinity;
    let tx = ax > 1e-9 ? (sx > 0 ? (ci + 1) * G - O[0] : O[0] - ci * G) / ax : Infinity, tz = az > 1e-9 ? (sz > 0 ? (cj + 1) * G - O[2] : O[2] - cj * G) / az : Infinity;
    for (let n = 0; n < 1200; n++) {
      const set = cellIdx.get(cellKey(ci, cj));
      if (set) for (const p of set) {
        if (p._r === rs) continue; p._r = rs;
        if (p.type === 'ramp') { const t = rayRamp(p, O, D, best); if (t >= 0 && t < best) { best = t; hit = { kind: 'piece', ref: p }; } continue; }
        for (const [mn, mx] of pieceBoxes(p)) { const t = rayBox(O, D, mn, mx, best); if (t >= 0 && t < best) { best = t; hit = { kind: 'piece', ref: p }; } }
      }
      const tn = Math.min(tx, tz); if (tn > best) break;
      if (tx < tz) { ci += sx; tx += tdx; } else { cj += sz; tz += tdz; }
    }
  }
  for (const pr of props) if (pr.alive) {
    const t = rayBox(O, D, pr.min, pr.mx, best); if (t < 0 || t >= best) continue;
    if (!pr.boxes) { best = t; hit = { kind: 'prop', ref: pr }; continue; }
    for (const [mn, mx] of pr.boxes) { const u = rayBox(O, D, mn, mx, best); if (u >= 0 && u < best) { best = u; hit = { kind: 'prop', ref: pr }; } }
  }
  if (!opts.noChars) for (const c of chars) {
    if (!c.alive || c === opts.ignore || c.state === 'ship') continue;
    _cmn[0] = c.x - 1.3; _cmn[1] = c.y - 0.4; _cmn[2] = c.z - 1.3; _cmx[0] = c.x + 1.3; _cmx[1] = c.y + 2.4; _cmx[2] = c.z + 1.3; // anywhere the body could reach
    const t0 = rayBox(O, D, _cmn, _cmx, best); if (t0 < 0 || t0 >= best) continue;
    for (const q of hitShapes(c)) { const t = rayCapsule(O, D, q, best); if (t >= 0 && t < best) { best = t; hit = { kind: 'char', ref: c, part: q[7] }; } }
  }
  { const t = rayTerrain(O, D, best); if (t >= 0 && t < best) { best = t; hit = { kind: 'ground' }; } }
  return { t: best, hit, x: O[0] + D[0] * best, y: O[1] + D[1] * best, z: O[2] + D[2] * best };
}
function seeKind(a, b) {
  const o = { x: a.x, y: a.y + 1.55, z: a.z };
  let dx = b.x - o.x, dy = b.y + 1.2 - o.y, dz = b.z - o.z; const L = Math.hypot(dx, dy, dz);
  if (L < 0.5) return 'clear';
  const r = rayCast(o, { x: dx / L, y: dy / L, z: dz / L }, L, { noChars: true });
  return !r.hit || r.t >= L - 0.3 ? 'clear' : r.hit.kind;
}

/* ================= characters ================= */
const SKINS = ['#f1c7a1', '#e0ac7e', '#c68b62', '#8d5a3b', '#6e4630', '#f5d0b5'];
const SHIRTS = ['#e74c3c', '#3498db', '#2ecc71', '#f1c40f', '#9b59b6', '#1abc9c', '#e67e22', '#34495e', '#ff6fb5', '#ffffff', '#222831', '#7bdcff'];
const PANTS = ['#2c3e50', '#3b3326', '#1d1d24', '#4a5a3a', '#5a3a2a', '#2a4a7a', '#666666'];
const ACCENTS = ['#ffcc00', '#00c2ff', '#ff3d7f', '#7bff4f', '#ffffff', '#ff8a00', '#a855f7'];
const HAIRS = ['#101010', '#3a2414', '#7a4a1f', '#f3d36b', '#d8d8e0', '#ff6a00', '#5ec8ff'];
const randLook = () => ({ suit: pick(BOT_SKINS), skin: pick(SKINS), shirt: pick(SHIRTS), pants: pick(PANTS), accent: pick(ACCENTS), hair: pick(HAIRS), hairStyle: randi(0, 5), face: randi(0, 3), shoes: pick(['#222222', '#f2f2f2', '#7a4a2a', '#2d5bd1']), top: randi(0, 3), jacket: pick(['#3b3f58', '#4a5a3a', '#6b2f2a', '#2a4a6b', '#5a4632', '#222222']), pads: Math.random() < 0.3, gloves: Math.random() < 0.35, glasses: Math.random() < 0.15, beard: Math.random() < 0.2, eyes: pick(['#3a2414', '#2a5a8a', '#3a6a3a', '#1a1a1a']) });
const gliderGeo = new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(0, 1.3), new THREE.Vector2(-1.9, -0.7), new THREE.Vector2(0, -0.3), new THREE.Vector2(1.9, -0.7)])).rotateX(-Math.PI / 2);
const blobGeo = new THREE.CircleGeometry(0.55, 16).rotateX(-Math.PI / 2), blobMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false });
// ---- smooth characters: rounded parts merged into one mesh per body segment ----
const charMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.02 });
const CG = new Map();
const cgeo = (key, make) => { let g = CG.get(key); if (!g) { g = make(); CG.set(key, g); } return g; };
const gSph = (lo) => cgeo('s' + (lo ? 1 : 0), () => new THREE.SphereGeometry(1, lo ? 10 : 20, lo ? 8 : 14));
const gCap = (r, l) => cgeo(`c${r},${l}`, () => new THREE.CapsuleGeometry(r, l, 5, 12));
const gCyl = (a, b, h) => cgeo(`y${a},${b},${h}`, () => new THREE.CylinderGeometry(a, b, h, 14));
const gBox = (w, h, d) => cgeo(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
const gTor = (r, t, arc) => cgeo(`t${r},${t},${arc}`, () => new THREE.TorusGeometry(r, t, 6, 20, arc));
const gCone = (r, h) => cgeo(`k${r},${h}`, () => new THREE.ConeGeometry(r, h, 8));
const gHair = cgeo('hair', () => new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.56));
function shade(hex, k) { const c = new THREE.Color(hex); c.multiplyScalar(k); return '#' + c.getHexString(); }
const _pm = new THREE.Matrix4(), _pq = new THREE.Quaternion(), _pe = new THREE.Euler(), _pv = new THREE.Vector3(), _ps = new THREE.Vector3(), _pc = new THREE.Color();
function mergeParts(list) {
  const done = []; let total = 0;
  for (const p of list) {
    const g = p.g.index ? p.g.toNonIndexed() : p.g.clone();
    const r = p.r || [0, 0, 0], s = p.s || [1, 1, 1], q = p.p || [0, 0, 0];
    _pe.set(r[0], r[1], r[2]); _pq.setFromEuler(_pe); _pv.set(q[0], q[1], q[2]); _ps.set(s[0], s[1], s[2]);
    _pm.compose(_pv, _pq, _ps); g.applyMatrix4(_pm);
    done.push([g, p.c]); total += g.attributes.position.count;
  }
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), col = new Float32Array(total * 3);
  let o = 0;
  for (const [g, c] of done) {
    const n = g.attributes.position.count; pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
    _pc.set(c); for (let i = 0; i < n; i++) { col[(o + i) * 3] = _pc.r; col[(o + i) * 3 + 1] = _pc.g; col[(o + i) * 3 + 2] = _pc.b; }
    o += n; g.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeBoundingSphere();
  return new THREE.Mesh(geo, charMat);
}
function charMesh(L) {
  const g = new THREE.Group(), top = L.top ?? 0;
  const skin = L.skin, shirt = L.shirt, pants = L.pants, acc = L.accent, hair = L.hair, shoe = L.shoes || '#222222', dark = '#1d1d24';
  const jacket = L.jacket || shade(shirt, 0.6), longSleeve = top === 1 || top === 2, sleeve = top === 2 ? jacket : shirt;
  const vest = L.jacket || '#4a5a3a', hand = L.gloves ? shade(acc, 0.7) : skin;
  const depth = top === 3 ? 0.15 : top === 2 ? 0.141 : 0.132;
  // hips, belt and pockets
  const hips = new THREE.Group(); hips.position.y = 0.92; g.add(hips);
  hips.add(mergeParts([
    { g: gSph(), c: pants, p: [0, 0.03, 0], s: [0.2, 0.15, 0.145] },
    { g: gCyl(0.2, 0.2, 0.055), c: dark, p: [0, 0.115, 0], s: [1.02, 1, 0.74] },
    { g: gBox(0.07, 0.05, 0.02), c: '#d9b648', p: [0, 0.115, -0.152] },
    { g: gBox(0.08, 0.07, 0.015), c: shade(pants, 0.8), p: [-0.12, 0.01, -0.135] },
    { g: gBox(0.08, 0.07, 0.015), c: shade(pants, 0.8), p: [0.12, 0.01, -0.135] },
  ]));
  // legs: hip > knee > ankle
  const legs = [], knees = [], ankles = [];
  for (const sd of [-1, 1]) {
    const leg = new THREE.Group(); leg.position.set(sd * 0.1, 0, 0); hips.add(leg);
    leg.add(mergeParts([{ g: gCap(0.088, 0.26), c: pants, p: [0, -0.21, 0] }]));
    const knee = new THREE.Group(); knee.position.y = -0.43; leg.add(knee);
    const kp = [{ g: gCap(0.077, 0.27), c: pants, p: [0, -0.2, 0] }, { g: gCyl(0.083, 0.088, 0.05), c: shade(pants, 0.75), p: [0, -0.38, 0] }];
    if (L.pads) kp.push({ g: gSph(true), c: acc, p: [0, -0.02, -0.062], s: [0.075, 0.08, 0.045] });
    knee.add(mergeParts(kp));
    const ankle = new THREE.Group(); ankle.position.y = -0.42; knee.add(ankle);
    ankle.add(mergeParts([
      { g: gSph(), c: shoe, p: [0, -0.005, -0.045], s: [0.09, 0.075, 0.16] },
      { g: gBox(0.17, 0.03, 0.31), c: '#eeeeee', p: [0, -0.06, -0.045] },
      { g: gBox(0.1, 0.02, 0.07), c: shade(shoe, 1.8), p: [0, 0.05, -0.1], r: [-0.4, 0, 0] },
    ]));
    legs.push(leg); knees.push(knee); ankles.push(ankle);
  }
  // torso with clothing details
  const spine = new THREE.Group(); spine.position.y = 0.1; hips.add(spine);
  const chest = new THREE.Group(); spine.add(chest);
  const T = [
    { g: gCap(0.165, 0.24), c: shirt, p: [0, 0.26, 0], s: [1.28, 1, 0.8] },
    { g: gCyl(0.058, 0.064, 0.13), c: skin, p: [0, 0.6, 0] },
    { g: gTor(0.072, 0.024, Math.PI * 2), c: shade(shirt, 0.82), p: [0, 0.545, 0], r: [Math.PI / 2, 0, 0] },
  ];
  if (top === 0) T.push({ g: gBox(0.38, 0.045, 0.02), c: acc, p: [0, 0.33, -0.133] }, { g: gBox(0.38, 0.018, 0.02), c: acc, p: [0, 0.29, -0.133] });
  if (top === 1) T.push({ g: gSph(), c: shade(shirt, 0.88), p: [0, 0.52, 0.1], s: [0.17, 0.1, 0.11] }, { g: gBox(0.22, 0.1, 0.02), c: shade(shirt, 0.85), p: [0, 0.12, -0.136] }, { g: gBox(0.012, 0.11, 0.012), c: acc, p: [-0.045, 0.45, -0.14] }, { g: gBox(0.012, 0.11, 0.012), c: acc, p: [0.045, 0.45, -0.14] });
  if (top === 2) T.push({ g: gCap(0.172, 0.25), c: jacket, p: [0, 0.255, 0.008], s: [1.3, 1, 0.82] }, { g: gBox(0.12, 0.46, 0.02), c: shirt, p: [0, 0.27, -0.142] }, { g: gBox(0.05, 0.16, 0.02), c: shade(jacket, 0.8), p: [-0.07, 0.46, -0.143], r: [0, 0, -0.3] }, { g: gBox(0.05, 0.16, 0.02), c: shade(jacket, 0.8), p: [0.07, 0.46, -0.143], r: [0, 0, 0.3] });
  if (top === 3) T.push({ g: gCap(0.175, 0.2), c: vest, p: [0, 0.27, 0], s: [1.3, 1, 0.86] }, { g: gBox(0.09, 0.08, 0.04), c: shade(vest, 0.8), p: [-0.09, 0.2, -0.155] }, { g: gBox(0.09, 0.08, 0.04), c: shade(vest, 0.8), p: [0.09, 0.2, -0.155] }, { g: gBox(0.2, 0.05, 0.02), c: acc, p: [0, 0.38, -0.155] });
  T.push(
    { g: gCap(0.11, 0.14), c: acc, p: [0, 0.3, depth + 0.06], s: [1.15, 1, 0.62] }, { g: gBox(0.2, 0.06, 0.05), c: shade(acc, 0.75), p: [0, 0.43, depth + 0.09] },
    { g: gBox(0.035, 0.38, 0.015), c: dark, p: [-0.11, 0.33, -depth - 0.006] }, { g: gBox(0.035, 0.38, 0.015), c: dark, p: [0.11, 0.33, -depth - 0.006] },
  );
  chest.add(mergeParts(T));
  // head and face
  const head = new THREE.Group(); head.position.y = 0.66; chest.add(head);
  const F = L.face || 0, hs = L.hairStyle || 0;
  const Hd = [
    { g: gSph(), c: skin, p: [0, 0.07, 0], s: [0.19, 0.215, 0.195] },
    { g: gSph(true), c: skin, p: [0, -0.03, -0.035], s: [0.145, 0.11, 0.15] },
    { g: gSph(true), c: shade(skin, 0.9), p: [-0.19, 0.06, 0.01], s: [0.035, 0.055, 0.03] },
    { g: gSph(true), c: shade(skin, 0.9), p: [0.19, 0.06, 0.01], s: [0.035, 0.055, 0.03] },
    { g: gSph(true), c: shade(skin, 0.92), p: [0, 0.035, -0.19], s: [0.028, 0.04, 0.035] },
  ];
  for (const sd of [-1, 1]) {
    Hd.push({ g: gSph(true), c: '#ffffff', p: [sd * 0.07, 0.1, -0.172], s: [0.042, 0.046, 0.025] });
    Hd.push({ g: gSph(true), c: L.eyes || '#3a2414', p: [sd * 0.07, 0.097, -0.19], s: [0.023, 0.028, 0.012] });
    Hd.push({ g: gBox(0.075, 0.018, 0.02), c: shade(hair, 0.8), p: [sd * 0.072, 0.155, -0.172], r: [0, 0, sd * (F === 2 ? 0.25 : F === 1 ? -0.05 : 0.08)] });
    if (F === 0 || F === 3) Hd.push({ g: gSph(true), c: '#f08a8a', p: [sd * 0.115, 0.02, -0.158], s: [0.032, 0.02, 0.01] });
  }
  if (F === 0) Hd.push({ g: gTor(0.04, 0.01, Math.PI), c: '#6a2a22', p: [0, -0.01, -0.186], r: [0, 0, Math.PI] });
  else if (F === 1) Hd.push({ g: gBox(0.07, 0.014, 0.012), c: '#6a2a22', p: [0, -0.035, -0.187] });
  else if (F === 2) Hd.push({ g: gBox(0.085, 0.035, 0.012), c: '#5a1f1a', p: [0, -0.035, -0.185] }, { g: gBox(0.075, 0.014, 0.012), c: '#ffffff', p: [0, -0.026, -0.191] });
  else Hd.push({ g: gTor(0.017, 0.008, Math.PI * 2), c: '#6a2a22', p: [0, -0.035, -0.187] });
  const tilt = 0.7, capC = hs === 1 || hs === 5 ? acc : hs === 4 ? shade(hair, 0.5) : hair;
  Hd.push({ g: gHair, c: capC, p: [0, 0.075, 0.005], s: [0.205, 0.235, 0.212], r: [tilt, 0, 0] });
  if (hs === 0 || hs === 2 || hs === 3) for (const sd of [-1, 1]) Hd.push({ g: gBox(0.03, 0.09, 0.06), c: hair, p: [sd * 0.185, 0.08, -0.03] });
  if (hs === 1) Hd.push({ g: gTor(0.205, 0.035, Math.PI * 2), c: shade(acc, 0.8), p: [0, 0.05, 0], r: [Math.PI / 2 + tilt, 0, 0] }, { g: gSph(true), c: '#ffffff', p: [0, 0.255, 0.15], s: [0.06, 0.06, 0.06] });
  if (hs === 5) Hd.push({ g: gCyl(0.15, 0.15, 0.02), c: shade(acc, 0.85), p: [0, 0.18, -0.25], s: [1, 1, 0.75] });
  if (hs === 2) for (const [x, y, z, a, b] of [[0, 0.29, 0.02, 0, 0], [-0.09, 0.26, 0, 0, 0.5], [0.09, 0.26, 0, 0, -0.5], [0, 0.27, -0.09, -0.5, 0], [0, 0.25, 0.11, 0.6, 0], [-0.08, 0.22, 0.1, 0.5, 0.5], [0.08, 0.22, 0.1, 0.5, -0.5]]) Hd.push({ g: gCone(0.05, 0.15), c: hair, p: [x, y, z], r: [a, 0, b] });
  if (hs === 3) Hd.push({ g: gCap(0.14, 0.22), c: hair, p: [0, -0.08, 0.1], s: [1.35, 1, 0.55] }, { g: gCap(0.04, 0.18), c: hair, p: [-0.17, -0.04, -0.04] }, { g: gCap(0.04, 0.18), c: hair, p: [0.17, -0.04, -0.04] });
  if (hs === 4) for (const z of [-0.1, -0.03, 0.05, 0.12, 0.17]) Hd.push({ g: gCone(0.035, 0.17), c: L.accent, p: [0, 0.3 - z * z * 3, z], r: [z * 3, 0, 0] });
  if (L.beard) Hd.push({ g: gSph(true), c: hair, p: [0, -0.075, -0.095], s: [0.13, 0.075, 0.1] }, { g: gBox(0.09, 0.02, 0.02), c: hair, p: [0, 0.0, -0.19] });
  if (L.glasses) { for (const sd of [-1, 1]) Hd.push({ g: gTor(0.043, 0.009, Math.PI * 2), c: '#111111', p: [sd * 0.07, 0.1, -0.2] }, { g: gBox(0.01, 0.01, 0.17), c: '#111111', p: [sd * 0.17, 0.1, -0.11] }); Hd.push({ g: gBox(0.05, 0.01, 0.01), c: '#111111', p: [0, 0.105, -0.2] }); }
  head.add(mergeParts(Hd));
  // arms: shoulder > elbow, with hands and thumbs
  const arms = [], elbows = [];
  for (const sd of [-1, 1]) {
    const arm = new THREE.Group(); arm.position.set(sd * 0.255, 0.47, 0); chest.add(arm);
    const up = [{ g: gSph(true), c: top === 3 ? vest : sleeve, p: [0, -0.01, 0], s: [0.088, 0.09, 0.088] }];
    if (longSleeve) up.push({ g: gCap(0.067, 0.18), c: sleeve, p: [0, -0.15, 0] });
    else up.push({ g: gCyl(0.077, 0.072, 0.13), c: shirt, p: [0, -0.07, 0] }, { g: gCap(0.06, 0.15), c: skin, p: [0, -0.17, 0] });
    arm.add(mergeParts(up));
    const elbow = new THREE.Group(); elbow.position.y = -0.29; arm.add(elbow);
    const lo = [{ g: gCap(0.057, 0.15), c: longSleeve ? sleeve : skin, p: [0, -0.12, 0] }];
    if (longSleeve) lo.push({ g: gCyl(0.062, 0.062, 0.04), c: top === 2 ? shade(jacket, 0.7) : acc, p: [0, -0.22, 0] });
    lo.push({ g: gSph(), c: hand, p: [0, -0.29, -0.005], s: [0.058, 0.072, 0.05] }, { g: gSph(true), c: hand, p: [-sd * 0.04, -0.27, -0.035], s: [0.022, 0.035, 0.022] });
    elbow.add(mergeParts(lo));
    arms.push(arm); elbows.push(elbow);
  }
  const hold = new THREE.Group(); hold.position.set(0.11, 0.24, -0.27); chest.add(hold);
  const glider = new THREE.Group(); glider.position.y = 1.35; glider.visible = false; chest.add(glider);
  glider.add(new THREE.Mesh(gliderGeo, M(L.accent, { side: THREE.DoubleSide })));
  part(glider, 0.04, 0.8, 0.04, M('#333333'), -0.3, -0.4, 0); part(glider, 0.04, 0.8, 0.04, M('#333333'), 0.3, -0.4, 0);
  const shadow = new THREE.Mesh(blobGeo, blobMat); shadow.position.y = 0.03; g.add(shadow);
  g.userData = { hips, spine, chest, head, legs, knees, ankles, arms, elbows, hold, glider, shadow, heldKey: '' };
  return g;
}
// Every weapon you see (on the ground, in hand, in the hotbar) is the same detailed model from guns.js.
// This wraps it so it's centred on itself, for loot that spins in place.
function weaponMesh(id, rarity) {
  const gun = buildGun(id, RAR[rarity].color), g = new THREE.Group(); g.add(gun);
  gun.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(gun), c = b.getCenter(new THREE.Vector3());
  gun.position.sub(c);
  gun.traverse((m) => { if (m.isMesh) { m.castShadow = true; if (m.name === 'flash' || (m.material && m.material.blending === THREE.AdditiveBlending)) m.visible = false; } });
  return g;
}
function pickaxeMesh() { return buildPickaxe(); }
function healMesh(id) {
  const g = new THREE.Group();
  if (id === 'bandage') { part(g, 0.32, 0.14, 0.32, M('#f4f1ea'), 0, 0, 0); part(g, 0.34, 0.05, 0.08, M('#d63031'), 0, 0.05, 0); }
  else if (id === 'medkit') { part(g, 0.5, 0.3, 0.34, M('#d63031'), 0, 0, 0); part(g, 0.08, 0.22, 0.36, M('#ffffff'), 0, 0, 0); part(g, 0.24, 0.08, 0.36, M('#ffffff'), 0, 0, 0); }
  else { const c = new THREE.Mesh(new THREE.CylinderGeometry(id === 'can' ? 0.16 : 0.1, id === 'can' ? 0.16 : 0.1, id === 'can' ? 0.42 : 0.3, 12), M('#3fa9ff', { emissive: '#1a6fd1', emissiveIntensity: 0.6 })); g.add(c); part(g, 0.1, 0.08, 0.1, M('#dddddd'), 0, id === 'can' ? 0.25 : 0.18, 0); }
  return g;
}
const heldKeyOf = (c) => { const it = c.slot >= 0 ? c.inv[c.slot] : null; return !it ? 'pick' : it.kind === 'weapon' ? it.id + ':' + it.rarity : 'h:' + it.id; };
function setHeldMesh(c, key) {
  const u = c.mesh.userData; u.heldKey = key;
  if (u.heldObj && u.heldObj.parent) u.heldObj.parent.remove(u.heldObj);
  let o;
  if (c.rig) { // the soldier: guns go in both hands (soldier.js), the pickaxe and heals in the right hand
    if (key === 'pick') { o = pickaxeMesh(); o.scale.setScalar(0.86); o.rotation.x = -Math.PI / 2.4; o.position.set(0, 0.03, -0.04); c.holder.add(o); setHeld(c.rig, 'pick', null); }
    else if (key.startsWith('h:')) { o = healMesh(key.slice(2)); o.scale.setScalar(0.8); o.position.set(0, -0.02, -0.06); c.holder.add(o); setHeld(c.rig, 'heal', null); }
    else { const [id, r] = key.split(':'); setHeld(c.rig, key, buildGun(id, RAR[+r].color)); o = null; }
    if (o) o.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  }
  else if (c.holder) { // the suit carries it in its right hand
    if (key === 'pick') { o = pickaxeMesh(); o.scale.setScalar(0.86); o.rotation.x = -Math.PI / 2.4; o.position.set(0, 0.05, -0.05); }
    else if (key.startsWith('h:')) { o = healMesh(key.slice(2)); o.scale.setScalar(0.8); o.position.set(0, -0.02, -0.08); }
    else { const [id, r] = key.split(':'); o = weaponMesh(id, +r); o.scale.setScalar(0.88); o.position.set(0.02, 0.02, -0.12); }
    o.traverse((m) => { if (m.isMesh) m.castShadow = true; }); c.holder.add(o);
  }
  else if (key === 'pick') { o = pickaxeMesh(); o.scale.setScalar(0.86); o.position.set(0, -0.29, 0); o.rotation.x = -Math.PI / 2; u.elbows[1].add(o); }
  else if (key.startsWith('h:')) { o = healMesh(key.slice(2)); o.scale.setScalar(0.86); o.position.set(0, -0.33, -0.04); u.elbows[1].add(o); }
  else { const [id, r] = key.split(':'); o = weaponMesh(id, +r); o.scale.setScalar(0.88); u.hold.add(o); }
  u.heldObj = o;
}

let chars = [], bots = [], player = null;
function makeChar({ id, name, look, ctl }) {
  const c = {
    id, name, look, ctl, x: 0, y: 120, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, hp: 100, shield: 0, alive: true, state: 'ship',
    inv: [null, null, null, null, null], slot: -1, ammo: { light: 0, medium: 0, heavy: 0, shells: 0, rockets: 0 }, mats: { wood: 0, brick: 0, metal: 0 },
    kills: 0, dmgDealt: 0, fireCd: 0, reloadT: 0, reloadMax: 1, using: null, swingT: 0, grounded: false, mx: 0, mz: 0, sprint: false, aiming: false, crouch: false, sjump: false,
    walkT: Math.random() * 6, deadT: 0, stormAcc: 0, lastHitT: -99, lastHitBy: null, gi: { p: null }, nx: 0, ny: 120, nz: 0, nyaw: 0,
    inp: { fire: false, clickT: -9, interact: false, reload: false, slot: null, places: [], edits: [], aim: false, build: null, o: { x: 0, y: 0, z: 0 }, d: { x: 0, y: 0, z: -1 } },
  };
  c.mesh = charMesh(look); c.mesh.visible = false; c.mesh.traverse((o) => { if (o.isMesh && o.material !== blobMat) o.castShadow = true; }); scene.add(c.mesh);
  if (SOLDIER) {
    const tint = new THREE.Color(look.shirt || '#8a8f70');
    c.rig = buildSoldier(SOLDIER.src, SOLDIER.clips, { height: 1.85, tint, skin: look.suit || 'ranger' });
    scene.add(c.rig.root); c.holder = c.rig.holder; scene.add(c.holder); c.rig.root.visible = false;
    const u = c.mesh.userData; if (u.glider) { u.glider.parent.remove(u.glider); u.glider.position.set(0, 2.4, 0); c.rig.root.add(u.glider); }
  }
  else if (SUIT) {
    const tint = new THREE.Color(look.shirt || '#c8b040').lerp(new THREE.Color('#d8d2b0'), 0.35); // each player's suit is dyed their own color
    c.suit = buildHazmat(SUIT, { height: 1.85, tint }); c.suit.visible = false;
    c.suit.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    scene.add(c.suit);
    c.holder = new THREE.Group(); scene.add(c.holder);
    const u = c.mesh.userData; if (u.glider) { u.glider.parent.remove(u.glider); u.glider.position.set(0, 2.4, 0); c.suit.add(u.glider); }
  }
  setHeldMesh(c, 'pick');
  if (ctl === 'bot') c.ai = { think: Math.random() * 0.3, target: null, see: false, seeKind: null, goal: null, reactT: 0, strafe: 1, strafeT: 0, buildCd: 0, stuck: 0, stuckClock: 0, lx: 0, lz: 0, breakP: null, breakT: 0, landed: false, land: null };
  return c;
}

/* ================= loot ================= */
let loot = [], lootId = 0, chests = [];
const RAR_TABLES = { floor: [0.5, 0.3, 0.14, 0.05, 0.01], chest: [0.38, 0.34, 0.2, 0.065, 0.015], rare: [0, 0, 0.7, 0.24, 0.06] };
const rollRarity = (r, table = 'floor') => { let v = r(); const w = RAR_TABLES[table]; for (let i = 0; i < 5; i++) if ((v -= w[i]) < 0) return i; return 4; };
function rollWeapon(r, table = 'floor') {
  const id = pick(['pistol', 'pistol', 'smg', 'smg', 'shotgun', 'shotgun', 'ar', 'ar', 'ar', 'sniper', 'sniper', 'rocket', 'dmr', 'dmr', 'lmg', 'lmg', 'hcannon', 'hcannon'], r);
  let rarity = rollRarity(r, table);
  if (id === 'rocket') rarity = Math.max(2, rarity);
  return { kind: 'weapon', id, rarity, mag: WEAPONS[id].mag };
}
function rollHeal(r) { const id = pick(['bandage', 'bandage', 'cell', 'cell', 'medkit', 'can'], r); return { kind: 'heal', id, count: HEALS[id].give }; }
const ammoFor = (id) => ({ kind: 'ammo', type: WEAPONS[id].ammo, count: AMMO[WEAPONS[id].ammo].give });
function itemLabel(it) {
  if (it.kind === 'weapon') return RAR[it.rarity].name + ' ' + WEAPONS[it.id].name;
  if (it.kind === 'heal') return HEALS[it.id].name + (it.count > 1 ? ' x' + it.count : '');
  if (it.kind === 'ammo') return AMMO[it.type].name + ' x' + it.count;
  return MATS[it.mat].name + ' x' + it.count;
}
const itemColor = (it) => (it.kind === 'weapon' ? RAR[it.rarity].color : it.kind === 'heal' ? RAR[HEALS[it.id].rar].color : '#ffffff');
function lootMesh(it) {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  let beam = null;
  if (it.kind === 'weapon') { const w = weaponMesh(it.id, it.rarity); w.scale.setScalar(1.25); inner.add(w); beam = it.rarity; }
  else if (it.kind === 'heal') { inner.add(healMesh(it.id)); beam = HEALS[it.id].rar; }
  else if (it.kind === 'ammo') { part(inner, 0.42, 0.26, 0.3, M(AMMO[it.type].color), 0, 0, 0); part(inner, 0.44, 0.06, 0.32, M('#222222'), 0, 0.1, 0); }
  else { const m = new THREE.Mesh(bx(0.55, 0.32, 0.55), PMAT[it.mat]); inner.add(m); }
  if (beam !== null && beam > 0) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.4, 6), new THREE.MeshBasicMaterial({ color: RAR[beam].color, transparent: true, opacity: 0.5, depthWrite: false })); b.position.y = 1.3; g.add(b); }
  g.userData.inner = inner;
  return g;
}
function spawnLoot(it, x, y, z, id) {
  const l = { id: id ?? lootId++, item: it, x, y, z, t: Math.random() * 6 };
  if (id != null) lootId = Math.max(lootId, id + 1);
  l.mesh = lootMesh(it); l.mesh.position.set(x, y, z); scene.add(l.mesh);
  loot.push(l);
  if (!netQuiet) emit(['la', l.id, it, r2(x), r2(y), r2(z)]);
  return l;
}
function removeLoot(l) {
  const i = loot.indexOf(l); if (i < 0) return;
  loot.splice(i, 1); scene.remove(l.mesh);
  if (!netQuiet) emit(['lr', l.id]);
}
function dropNear(it, x, y, z) {
  const a = Math.random() * Math.PI * 2, r = 0.6 + Math.random() * 1.2, nx = x + Math.cos(a) * r, nz = z + Math.sin(a) * r;
  return spawnLoot(it, nx, groundAt(nx, nz, y + 0.3), nz);
}
function chestMesh(rare) {
  const g = new THREE.Group();
  const trim = rare ? M('#5ec8ff', { emissive: '#1f8fff', emissiveIntensity: 0.9, metalness: 0.6, roughness: 0.3 }) : M('#ffcc33', { emissive: '#ffb000', emissiveIntensity: 0.55, metalness: 0.6, roughness: 0.35 });
  const base = M(rare ? '#1d3a6b' : '#8b5a2b'), top = M(rare ? '#2a4f8f' : '#a0692f');
  part(g, 1.1, 0.55, 0.7, base, 0, 0.28, 0); part(g, 1.14, 0.08, 0.74, trim, 0, 0.52, 0); part(g, 1.14, 0.08, 0.74, trim, 0, 0.06, 0);
  if (rare) for (const sx of [-0.53, 0.53]) part(g, 0.08, 0.55, 0.74, trim, sx, 0.28, 0);
  const lid = new THREE.Group(); lid.position.set(0, 0.56, 0.35); g.add(lid);
  part(lid, 1.1, 0.24, 0.7, top, 0, 0.12, -0.35); part(lid, 0.18, 0.2, 0.06, trim, 0, 0.04, -0.72);
  if (rare) { part(lid, 1.14, 0.06, 0.1, trim, 0, 0.22, -0.35); const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.09), MB('#bfe9ff')); gem.position.set(0, 0.06, -0.76); lid.add(gem); }
  g.userData.lid = lid; return g;
}
function openChest(ch, by) {
  if (ch.open) return;
  ch.open = true;
  SFX.chest(vol3(ch.x, ch.y, ch.z, 60)); if (ch.rare) setTimeout(() => SFX.chest(vol3(ch.x, ch.y, ch.z, 60) * 0.7), 300);
  if (!netQuiet) emit(['co', ch.idx]);
  if (!isSim()) return;
  if (ch.rare) {
    // blue chests: a Rare-or-better weapon, extra ammo, a big heal and a second weapon
    const w = rollWeapon(Math.random, 'rare');
    dropNear(w, ch.x, ch.y, ch.z); dropNear(ammoFor(w.id), ch.x, ch.y, ch.z); dropNear(ammoFor(w.id), ch.x, ch.y, ch.z);
    const w2 = rollWeapon(Math.random, 'chest'); dropNear(w2, ch.x, ch.y, ch.z); dropNear(ammoFor(w2.id), ch.x, ch.y, ch.z);
    const big = pick(['can', 'medkit', 'can']); dropNear({ kind: 'heal', id: big, count: HEALS[big].give }, ch.x, ch.y, ch.z);
    dropNear({ kind: 'mats', mat: 'brick', count: 50 }, ch.x, ch.y, ch.z);
    return;
  }
  const w = rollWeapon(Math.random, 'chest');
  dropNear(w, ch.x, ch.y, ch.z); dropNear(ammoFor(w.id), ch.x, ch.y, ch.z);
  if (Math.random() < 0.6) dropNear(rollHeal(Math.random), ch.x, ch.y, ch.z);
  dropNear({ kind: 'mats', mat: 'wood', count: 30 }, ch.x, ch.y, ch.z);
}

/* ================= world reset (start of every match) ================= */
function resetWorld(seed) {
  netQuiet = true;
  for (const p of [...pieces.values()]) removePiece(p, true);
  growing = []; hpDirty.clear(); resetPools();
  for (const h of houseSpecs) for (const [type, mat, i, j, k, dir, edit, tint] of h.list) addPiece(type, mat, i, j, k, dir, { instant: true, edit, tint });
  for (const pr of props) { pr.alive = true; pr.hp = pr.max; writeProp(pr); }
  rebuildPropGrid();
  for (const ch of chests) scene.remove(ch.mesh);
  for (const l of loot) scene.remove(l.mesh);
  chests = []; loot = []; lootId = 0;
  const lr = mulberry(seed);
  chestSpots.forEach((s) => {
    if (lr() > s.p) return;
    const rare = lr() < 0.15;
    const ch = { x: s.x, y: s.y, z: s.z, open: false, rare, idx: chests.length, mesh: chestMesh(rare) };
    ch.mesh.position.set(s.x, s.y, s.z); ch.mesh.rotation.y = Math.floor(lr() * 4) * Math.PI / 2; ch.mesh.traverse((o) => { o.castShadow = true; }); scene.add(ch.mesh); chests.push(ch);
  });
  for (const s of lootSpots) {
    const r = lr();
    if (r < 0.35) { const w = rollWeapon(lr, 'floor'); spawnLoot(w, s.x, s.y, s.z); spawnLoot(ammoFor(w.id), s.x + 0.8, s.y, s.z + 0.4); }
    else if (r < 0.6) spawnLoot(rollHeal(lr), s.x, s.y, s.z);
    else { const t = pick(Object.keys(AMMO), lr); spawnLoot({ kind: 'ammo', type: t, count: AMMO[t].give }, s.x, s.y, s.z); }
  }
  for (const r of rockets) scene.remove(r.mesh);
  rockets = [];
  for (const p of parts) scene.remove(p.m);
  parts = [];
  for (const t of tracers) { scene.remove(t.l); t.l.geometry.dispose(); }
  tracers = [];
  for (const c of chars) { scene.remove(c.mesh); if (c.suit) scene.remove(c.suit, c.holder); if (c.rig) { scene.remove(c.rig.root, c.rig.holder); if (c.rig.gun) scene.remove(c.rig.gun); } }
  clearDebris();
  chars = []; bots = []; player = null;
  netQuiet = false;
}

/* ================= effects ================= */
let parts = [], tracers = [], dmgNums = [], killFeed = [], hitMark = { t: 0, head: false }, hurtDirs = [], notice = { text: '', t: 0 }, shake = 0;
const partGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
function burst(x, y, z, color, n, spd, life, local) {
  if (!local && !netQuiet) emit(['pb', r2(x), r2(y), r2(z), color, n]);
  for (let i = 0; i < n && parts.length < 260; i++) {
    const m = new THREE.Mesh(partGeo, MB(color)); m.position.set(x, y, z); scene.add(m);
    parts.push({ m, vx: rand(-spd, spd), vy: rand(0, spd * 1.2), vz: rand(-spd, spd), life: life * rand(0.6, 1), t: 0 });
  }
}
const tracerMat = new THREE.LineBasicMaterial({ color: 0xfff1a0, transparent: true, opacity: 0.85 });
function tracer(a, b, local) {
  if (!local && !netQuiet) emit(['tr', r2(a.x), r2(a.y), r2(a.z), r2(b.x), r2(b.y), r2(b.z)]);
  if (tracers.length > 80) return;
  const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(a.x, a.y, a.z), new THREE.Vector3(b.x, b.y, b.z)]);
  const l = new THREE.Line(geo, tracerMat); scene.add(l); tracers.push({ l, t: 0.07 });
}
function sound(name, x, y, z, arg) {
  if (!netQuiet) emit(['snd', name, r2(x), r2(y), r2(z), arg]);
  const v = vol3(x, y, z, name === 'boom' ? 320 : 260), pan = pan3(x, z);
  if (name === 'shot') SFX.shot(arg, v, pan); else if (name === 'boom') SFX.boom(v, pan); else if (name === 'build') SFX.build(v, pan); else if (name === 'chop') SFX.chop(v, pan);
}
function notify(text, t = 2.4) { notice.text = text; notice.t = t; }
function pushFeed(text) { killFeed.push({ text, t: 7 }); if (killFeed.length > 6) killFeed.shift(); }
function updateFx(dt) {
  parts = parts.filter((p) => {
    p.t += dt; p.vy -= 18 * dt; p.m.position.x += p.vx * dt; p.m.position.y += p.vy * dt; p.m.position.z += p.vz * dt;
    const fl = terrainAt(p.m.position.x, p.m.position.z) + 0.09; if (p.m.position.y < fl) { p.m.position.y = fl; p.vy *= -0.3; p.vx *= 0.7; p.vz *= 0.7; }
    const k = 1 - p.t / p.life; p.m.scale.setScalar(Math.max(0.01, k));
    if (k <= 0) { scene.remove(p.m); return false; } return true;
  });
  tracers = tracers.filter((t) => { t.t -= dt; if (t.t <= 0) { scene.remove(t.l); t.l.geometry.dispose(); return false; } return true; });
  dmgNums = dmgNums.filter((d) => (d.t -= dt) > 0);
  killFeed = killFeed.filter((k) => (k.t -= dt) > 0);
  hurtDirs = hurtDirs.filter((h) => (h.t -= dt) > 0);
  hitMark.t -= dt; notice.t -= dt; shake = Math.max(0, shake - dt * 3);
}

/* ================= combat ================= */
function jitter(d, s) {
  if (s <= 0) return d;
  const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * s;
  let ux = -d.z, uz = d.x, ul = Math.hypot(ux, uz); if (ul < 1e-4) { ux = 1; uz = 0; ul = 1; } ux /= ul; uz /= ul;
  const vx = d.y * uz, vy = d.z * ux - d.x * uz, vz = -d.y * ux;
  const ox = Math.cos(a) * r, oy = Math.sin(a) * r;
  const x = d.x + ux * ox + vx * oy, y = d.y + vy * oy, z = d.z + uz * ox + vz * oy, l = Math.hypot(x, y, z);
  return { x: x / l, y: y / l, z: z / l };
}
const muzzlePos = (c) => ({ x: c.x + fwdX(c.yaw) * 0.85 + Math.cos(c.yaw) * 0.16, y: c.y + 1.28 + Math.sin(c.pitch) * 0.6, z: c.z + fwdZ(c.yaw) * 0.85 - Math.sin(c.yaw) * 0.16 });
function setSlot(c, s) {
  if (c.slot === s) return;
  c.slot = s; c.reloadT = 0; c.using = null; c.fireCd = Math.max(c.fireCd, 0.22);
}
function startReload(c) {
  const it = c.slot >= 0 ? c.inv[c.slot] : null;
  if (!it || it.kind !== 'weapon' || c.reloadT > 0) return;
  const W = WEAPONS[it.id];
  if (it.mag >= W.mag || c.ammo[W.ammo] <= 0) return;
  c.reloadT = c.reloadMax = W.reload * (1 - 0.06 * it.rarity);
  if (c.ctl === 'local') SFX.reload();
}
function startUse(c) {
  const it = c.slot >= 0 ? c.inv[c.slot] : null;
  if (!it || it.kind !== 'heal' || c.using) return;
  const H = HEALS[it.id];
  if ((H.hp && c.hp >= H.cap) || (H.sh && c.shield >= H.cap)) { if (c.ctl !== 'bot') privNote(c, H.hp ? 'Health is already full for this item' : 'Shield is already full for this item'); return; }
  c.using = { slot: c.slot, t: H.time, max: H.time };
}
const _mzv = new THREE.Vector3();
function gunMuzzle(c) { const g = c.rig && c.rig.gun; if (!g || !c.rig.root.visible) return null; g.localToWorld(_mzv.fromArray(g.userData.pts.muzzle)); return { x: _mzv.x, y: _mzv.y, z: _mzv.z }; }
function fireWeapon(c, o, d, aiming) {
  const it = c.slot >= 0 ? c.inv[c.slot] : null;
  if (!it || it.kind !== 'weapon') return false;
  const W = WEAPONS[it.id];
  if (c.fireCd > 0 || c.reloadT > 0 || c.using || c.state !== 'ground') return false;
  if (it.mag <= 0) { if (c.ammo[W.ammo] > 0) startReload(c); else { if (c.ctl === 'local') SFX.empty(); c.fireCd = 0.3; if (c.ctl !== 'bot') privNote(c, 'Out of ammo'); } return false; }
  it.mag--; c.fireCd = 1 / W.rate; if (c.ctl === 'bot') c.fireCd /= DIFFS[save.diff].fireMul;
  const R = RAR[it.rarity], mz = gunMuzzle(c) || muzzlePos(c);
  c.shotT = time;
  sound('shot', c.x, c.y + 1.3, c.z, W.sound);
  if (W.rocket) { spawnRocket(c, mz, d, W.dmg * R.mult); }
  else {
    const moving = Math.hypot(c.vx, c.vz) > 1 ? 1.35 : 1, air = c.grounded ? 1 : 1.6;
    let spread = (aiming && W.aimSpread != null ? W.aimSpread : W.spread * (aiming ? 0.5 : 1)) * moving * air * (1 - it.rarity * 0.05);
    if (it.id === 'shotgun') spread = W.spread * (aiming ? 0.8 : 1);
    const n = W.pellets || 1;
    for (let p = 0; p < n; p++) {
      const dir = jitter(d, spread), r = rayCast(o, dir, W.range, { ignore: c });
      if (p < 3) tracer(mz, r);
      if (!r.hit) continue;
      if (r.hit.kind === 'char') {
        const t = r.hit.ref, head = r.hit.part === 2;
        const fall = r.t > W.range * 0.5 ? lerp(1, 0.65, (r.t - W.range * 0.5) / (W.range * 0.5)) : 1;
        let dmg = W.dmg * R.mult * (head ? W.head : 1) * fall;
        if (c.ctl === 'bot' && t.ctl !== 'bot') dmg *= DIFFS[save.diff].dmg;
        damageChar(t, dmg, c, head, W.name);
        if (p < 4) burst(r.x, r.y, r.z, '#ff4a4a', 2, 3, 0.3);
      } else if (r.hit.kind === 'piece') { damagePiece(r.hit.ref, W.dmg * R.mult * (it.id === 'sniper' ? 1.3 : 1)); if (p < 3) burst(r.x, r.y, r.z, MATS[r.hit.ref.mat].color, 2, 3, 0.4); }
      else if (r.hit.kind === 'prop') { damageProp(r.hit.ref, W.dmg * 0.6); if (p < 3) burst(r.x, r.y, r.z, '#cfcfcf', 2, 3, 0.3); }
      else if (p < 2) burst(r.x, r.y + 0.05, r.z, '#a08a60', 2, 2, 0.3);
    }
  }
  c.recoil = (c.recoil || 0) + W.recoil;
  return true;
}
/* ---------- harvesting weak spots: hit the glowing target for double damage and materials ---------- */
function weakSpotFor(c, kind, ref, hx, hy, hz) {
  const dx = c.x - hx, dz = c.z - hz;
  if (kind === 'piece') {
    if (ref.type === 'wall') {
      const cxm = (ref.min[0] + ref.mx[0]) / 2, czm = (ref.min[2] + ref.mx[2]) / 2;
      const nx = ref.dir === 1 ? Math.sign(c.x - cxm) || 1 : 0, nz = ref.dir === 0 ? Math.sign(c.z - czm) || 1 : 0;
      const x = ref.dir === 0 ? clamp(hx + rand(-1.2, 1.2), ref.min[0] + 0.5, ref.mx[0] - 0.5) : nx > 0 ? ref.mx[0] : ref.min[0];
      const z = ref.dir === 1 ? clamp(hz + rand(-1.2, 1.2), ref.min[2] + 0.5, ref.mx[2] - 0.5) : nz > 0 ? ref.mx[2] : ref.min[2];
      return { x, y: clamp(hy + rand(-0.9, 0.9), ref.min[1] + 0.5, Math.min(ref.mx[1] - 0.5, c.y + 2.6)), z, nx, ny: 0, nz };
    }
    if (ref.type === 'floor') { const up = c.y + 1.2 > ref.k * G ? 1 : -1; return { x: clamp(hx + rand(-1, 1), ref.min[0] + 0.5, ref.mx[0] - 0.5), y: up > 0 ? ref.mx[1] : ref.min[1], z: clamp(hz + rand(-1, 1), ref.min[2] + 0.5, ref.mx[2] - 0.5), nx: 0, ny: up, nz: 0 }; }
    return null;
  }
  if (ref.kind === 'tree') { const a = Math.atan2(dz, dx) + rand(-0.7, 0.7), R = 0.4 * ref.s; return { x: ref.x + Math.cos(a) * R, y: ref.y + rand(0.7, 1.9), z: ref.z + Math.sin(a) * R, nx: Math.cos(a), ny: 0, nz: Math.sin(a) }; }
  if (ref.kind === 'rock') { const a = Math.atan2(dz, dx) + rand(-0.6, 0.6), e = rand(0.1, 0.5), nx = Math.cos(a) * Math.cos(e), ny = Math.sin(e), nz = Math.sin(a) * Math.cos(e), rr = 1.25 * ref.s; return { x: ref.x + nx * rr, y: ref.y + 0.2 + ny * 0.95 * ref.s, z: ref.z + nz * rr, nx, ny, nz }; }
  if (ref.kind === 'car') {
    const ca = Math.cos(ref.a), sa = Math.sin(ref.a), lx = dx * ca - dz * sa, lz = dx * sa + dz * ca;
    let px, pz, nx, nz;
    if (Math.abs(lx) / 2 > Math.abs(lz) / 0.95) { px = Math.sign(lx) * 2.02; pz = rand(-0.6, 0.6); nx = Math.sign(lx); nz = 0; } else { px = rand(-1.5, 1.5); pz = Math.sign(lz) * 0.97; nx = 0; nz = Math.sign(lz); }
    return { x: ref.x + px * ca + pz * sa, y: ref.y + rand(0.5, 1.05), z: ref.z - px * sa + pz * ca, nx: nx * ca + nz * sa, ny: 0, nz: -nx * sa + nz * ca };
  }
  return null;
}
function setWeak(c, w) {
  c.weak = w;
  if (c.ctl === 'remote') privEvent(c, w ? ['ws', r2(w.x), r2(w.y), r2(w.z), r2(w.nx), r2(w.ny), r2(w.nz)] : ['ws']);
}
function swingAt(c, o, d) {
  if (c.swingT > 0 || c.state !== 'ground') return;
  c.swingT = 0.45;
  const r = rayCast(o, d, 3.2, { ignore: c });
  if (!r.hit || r.hit.kind === 'ground') return;
  sound('chop', r.x, r.y, r.z);
  if (r.hit.kind === 'char') { damageChar(r.hit.ref, 20, c, false, 'Pickaxe'); return; }
  const kind = r.hit.kind, ref = r.hit.ref, human = c.ctl !== 'bot';
  let crit = false;
  if (human && c.weak && c.weak.ref === ref) {
    // how close does the aim line pass to the glowing spot?
    const w = c.weak, vx = w.x - o.x, vy = w.y - o.y, vz = w.z - o.z, tt = vx * d.x + vy * d.y + vz * d.z;
    crit = tt > 0 && tt < 5 && Math.hypot(vx - d.x * tt, vy - d.y * tt, vz - d.z * tt) < 0.42;
  }
  const k = crit ? 2 : 1;
  if (kind === 'piece') { damagePiece(ref, 50 * k); gainMats(c, ref.mat, 3 * k); burst(r.x, r.y, r.z, MATS[ref.mat].color, 4, 3, 0.4); }
  else { damageProp(ref, 55 * k); gainMats(c, ref.gives, ref.gain * k); burst(r.x, r.y, r.z, ref.kind === 'tree' ? '#7a4a26' : '#9aa0a6', 4, 3, 0.4); }
  if (crit) { burst(c.weak.x, c.weak.y, c.weak.z, '#5ef0ff', 8, 3, 0.5); if (c.ctl === 'local') critFx(); else if (c.ctl === 'remote') privEvent(c, ['crit']); }
  if (!human) return;
  const gone = kind === 'piece' ? !pieces.has(ref.key) : !ref.alive;
  if (gone) setWeak(c, null);
  else if (crit || !c.weak || c.weak.ref !== ref) { const w = weakSpotFor(c, kind, ref, r.x, r.y, r.z); setWeak(c, w ? { ...w, ref, kind, t: time } : null); }
}
function critFx() { tone(1250, 0.08, 'triangle', 0.16); setTimeout(() => tone(1700, 0.1, 'triangle', 0.14), 60); meter.critT = 0.8; }
const weakMesh = new THREE.Group();
{
  const mat = new THREE.MeshBasicMaterial({ color: 0x5ef0ff, transparent: true, opacity: 0.95, depthTest: false, toneMapped: false });
  weakMesh.add(new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.035, 8, 24), mat));
  weakMesh.add(new THREE.Mesh(new THREE.CircleGeometry(0.07, 16), mat));
  weakMesh.renderOrder = 999; weakMesh.children.forEach((m) => (m.renderOrder = 999)); weakMesh.visible = false; scene.add(weakMesh);
}
function gainMats(c, mat, n) {
  c.mats[mat] = Math.min(999, c.mats[mat] + n);
  if (c.ctl !== 'bot') privEvent(c, ['gain', mat, n]);
}
function damageChar(t, dmg, by, head, how) {
  if (!t.alive || dmg <= 0) return;
  if (matchMode === 'squads' && by && by !== t && by.team === t.team) return; // no friendly fire
  const sh = Math.min(t.shield, dmg); t.shield -= sh; t.hp -= dmg - sh;
  t.lastHitBy = by; t.lastHitT = time;
  if (by) {
    by.dmgDealt += dmg;
    const ev = ['dn', r2(t.x), r2(t.y + 2.1), r2(t.z), Math.round(dmg), head ? 2 : sh > 0 ? 1 : 0];
    if (by.ctl === 'local') showDmg(ev); else if (by.ctl === 'remote') privEvent(by, ev);
  }
  if (t.ctl === 'local') hurtLocal(by); else if (t.ctl === 'remote') privEvent(t, ['hurt', by ? r2(by.x) : null, by ? r2(by.z) : null]);
  if (t.hp <= 0) eliminate(t, by, how);
}
function showDmg(ev) {
  dmgNums.push({ x: ev[1] + rand(-0.3, 0.3), y: ev[2], z: ev[3], n: ev[4], kind: ev[5], t: 0.9 });
  hitMark.t = 0.18; hitMark.head = ev[5] === 2; SFX.hit(ev[5] === 2);
}
function hurtLocal(by) {
  if (by) hurtDirs.push({ x: by.x, z: by.z, t: 1.1 });
  shake = Math.min(1, shake + 0.25); SFX.hurt();
}
function aliveCount() { let n = 0; for (const c of chars) if (c.alive) n++; return n; }
function eliminate(t, by, how) {
  if (!t.alive) return;
  if (matchMode === 'rush') return rushOut(t, by, how);
  const place = aliveCount();
  t.alive = false; t.hp = 0; t.shield = 0; t.deadT = 0; t.using = null;
  t.place = place;
  for (const it of t.inv) if (it) dropNear(it, t.x, t.y, t.z);
  t.inv = [null, null, null, null, null];
  for (const k of Object.keys(t.ammo)) if (t.ammo[k] > 0) { dropNear({ kind: 'ammo', type: k, count: t.ammo[k] }, t.x, t.y, t.z); t.ammo[k] = 0; }
  for (const k of MAT_KEYS) if (t.mats[k] > 0) { dropNear({ kind: 'mats', mat: k, count: t.mats[k] }, t.x, t.y, t.z); t.mats[k] = 0; }
  if (by && by !== t) { by.kills++; if (by.ctl === 'bot' && Math.random() < 0.35) { by.emote = true; by.emoteT = 2.5; } }
  const text = how === 'storm' ? `${t.name} was lost in the storm` : how === 'fall' ? `${t.name} fell too far` : how === 'left' ? `${t.name} left the match` : by && by !== t ? `${by.name} eliminated ${t.name} (${how})` : `${t.name} was eliminated`;
  pushFeed(text); emit(['kf', text]);
  if (by && by.ctl === 'local' && by !== t) { SFX.elim(); notify(`Eliminated ${t.name}`); }
  if (by && by.ctl === 'remote') privEvent(by, ['note', `Eliminated ${t.name}`, 1]);
  if (t.ctl === 'local') onLocalDeath(place, by);
  if (t.ctl === 'remote') privEvent(t, ['over', place, by && by !== t ? by.name : null, by ? by.id : -1]);
  checkEnd();
}

/* ---------- Respawn Rush ---------- */
function rushOut(t, by, how) { // taken out: keep your score, drop your gun, back in 3 seconds
  t.alive = false; t.hp = 0; t.shield = 0; t.deadT = 0; t.using = null; t.respawnAt = time + 3;
  const g = t.inv.find((i) => i && i.kind === 'weapon'); if (g) dropNear(g, t.x, t.y, t.z);
  t.inv = [null, null, null, null, null];
  if (by && by !== t) { by.kills++; if (by.ctl === 'bot' && Math.random() < 0.35) { by.emote = true; by.emoteT = 2.5; } }
  const text = by && by !== t ? `${by.name} eliminated ${t.name} (${how})` : `${t.name} is out`;
  pushFeed(text); emit(['kf', text]);
  if (by && by.ctl === 'local' && by !== t) { SFX.elim(); notify(`Eliminated ${t.name}  (${by.kills}/${RUSH_TARGET})`); }
  if (t.ctl === 'local') { notify('Back in 3…', 3); specTarget = by && by !== t ? by : null; }
  if (by && by.kills >= RUSH_TARGET) rushEnd(by);
}
function rushRespawn(c) { // drop back in from the sky somewhere inside the circle, with a fresh gun
  const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * storm.r * 0.7, x = storm.cx + Math.cos(a) * r, z = storm.cz + Math.sin(a) * r;
  Object.assign(c, { alive: true, hp: 100, shield: 25, x, z, y: groundAt(x, z, 200) + 45, vx: 0, vy: 0, vz: 0, state: 'sky', grounded: false, deadT: 0, respawnAt: 0, using: null, reloadT: 0, slot: 0 });
  const w = rollWeapon(Math.random, 'chest'); c.inv = [w, null, null, null, null]; c.ammo[WEAPONS[w.id].ammo] += 90; c.ammo.shells += 15;
  if (c.ai) { c.ai.target = null; c.ai.goal = null; }
  if (c.ctl === 'local') { specTarget = null; notify('Back in! Glide to the fight', 2); }
}
function rushEnd(winner) {
  if (matchOver) return; matchOver = true;
  const rank = [...chars].sort((p, q) => q.kills - p.kills), place = rank.indexOf(player) + 1;
  save.games++; save.kills += player.kills; if (place === 1) save.wins++; if (!save.best || place < save.best) save.best = place; persist();
  if (place === 1) SFX.win(); notify(place === 1 ? 'RUSH CHAMPION!' : `${winner.name} wins the rush`, 5);
  setTimeout(() => showEnd(place === 1, place, place === 1 ? null : winner.name), 2500);
}
/* ---------- rockets ---------- */
let rockets = [], rocketId = 0;
function rocketMesh() {
  const g = new THREE.Group(); const b = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.7, 8), M('#5a6b30')); b.rotation.x = Math.PI / 2; g.add(b);
  const f = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), MB('#ffb030')); f.position.z = 0.42; g.add(f); return g;
}
function spawnRocket(c, o, d, dmg, id) {
  const r = { id: id ?? rocketId++, x: o.x, y: o.y, z: o.z, dx: d.x, dy: d.y, dz: d.z, owner: c, dmg, t: 0, mesh: rocketMesh() };
  r.mesh.position.set(o.x, o.y, o.z); r.mesh.lookAt(o.x - d.x, o.y - d.y, o.z - d.z); scene.add(r.mesh); rockets.push(r);
  if (!netQuiet && id == null) emit(['rk', r.id, r2(o.x), r2(o.y), r2(o.z), r2(d.x), r2(d.y), r2(d.z)]);
}
function updateRockets(dt) {
  const sim = isSim();
  rockets = rockets.filter((r) => {
    r.t += dt; const step = 55 * dt;
    if (sim) {
      const hit = rayCast(r, { x: r.dx, y: r.dy, z: r.dz }, step, { ignore: r.owner });
      if (hit.hit || r.t > 6) { explode(hit.hit ? hit.x : r.x, hit.hit ? hit.y : r.y, hit.hit ? hit.z : r.z, r.dmg, r.owner, r.id); scene.remove(r.mesh); return false; }
    } else if (r.t > 8) { scene.remove(r.mesh); return false; }
    r.x += r.dx * step; r.y += r.dy * step; r.z += r.dz * step; r.mesh.position.set(r.x, r.y, r.z);
    if (Math.random() < 0.7) burst(r.x - r.dx, r.y - r.dy, r.z - r.dz, '#cccccc', 1, 0.6, 0.5, true);
    return true;
  });
}
function explodeFx(x, y, z) {
  burst(x, y, z, '#ff9a2a', 16, 9, 0.7, true); burst(x, y, z, '#555555', 10, 6, 1.1, true);
  const v = vol3(x, y, z, 320); SFX.boom(v);
  if (camera && Math.hypot(x - camera.position.x, z - camera.position.z) < 30) shake = 1;
}
function explode(x, y, z, dmg, owner, id) {
  emit(['bx', r2(x), r2(y), r2(z), id]); explodeFx(x, y, z);
  for (const c of chars) {
    if (!c.alive || c.state === 'ship') continue;
    const d = Math.hypot(c.x - x, c.y + 1 - y, c.z - z);
    if (d < 5) damageChar(c, dmg * (1 - (d / 5) * 0.6) * (c === owner ? 0.5 : 1), owner, false, 'Rocket Launcher');
  }
  for (const p of [...pieces.values()]) { const cx = (p.min[0] + p.mx[0]) / 2, cy = (p.min[1] + p.mx[1]) / 2, cz = (p.min[2] + p.mx[2]) / 2; if (Math.hypot(cx - x, cy - y, cz - z) < 5.2) damagePiece(p, 360); }
  for (const pr of props) if (pr.alive && (pr.kind === 'house' ? Math.hypot(x - clamp(x, pr.min[0], pr.mx[0]), z - clamp(z, pr.min[2], pr.mx[2])) < 4 : Math.hypot(pr.x - x, pr.z - z) < 5)) damageProp(pr, 300);
}

/* ================= storm and ship ================= */
const storm = { cx: 0, cz: 0, r: 420, tx: 0, tz: 0, tr: 210, fx: 0, fz: 0, fr: 420, phase: 0, mode: 'wait', t: 75, dps: 1 };
function initStorm() { Object.assign(storm, { cx: 0, cz: 0, r: WORLD * 1.2, phase: 0, mode: 'wait', t: PHASES[0].wait, dps: 1 }); pickNext(); }
function pickNext() {
  const tr = PHASES[storm.phase].r, maxOff = Math.max(0, storm.r - tr) * 0.9, a = Math.random() * Math.PI * 2, off = Math.sqrt(Math.random()) * maxOff;
  let tx = storm.cx + Math.cos(a) * off, tz = storm.cz + Math.sin(a) * off;
  const lim = Math.max(0, ISLAND - tr * 0.5 - 20), l = Math.hypot(tx, tz); if (l > lim) { tx *= lim / l; tz *= lim / l; }
  Object.assign(storm, { tx, tz, tr });
}
function giveKit(c) { // Loaded Drop: three good guns, heals, ammo and a stack of each building material
  c.kitted = true; const r = Math.random, pk = (a) => a[Math.floor(r() * a.length)];
  const guns = [pk(['ar', 'lmg', 'ar']), pk(['shotgun', 'smg']), pk(['sniper', 'dmr', 'hcannon'])].map((id) => ({ kind: 'weapon', id, rarity: 2 + Math.floor(r() * 3), mag: WEAPONS[id].mag }));
  c.inv = [...guns, { kind: 'heal', id: 'medkit', count: 2 }, { kind: 'heal', id: 'can', count: 2 }];
  for (const k of Object.keys(c.ammo)) c.ammo[k] += k === 'rockets' ? 2 : 90; for (const k of MAT_KEYS) c.mats[k] += 300;
  c.shield = 50; c.slot = 0;
}
function updateStorm(dt) {
  if (storm.mode === 'final') return;
  storm.t -= dt * (matchMode === 'loaded' ? 2 : 1);
  const P = PHASES[storm.phase];
  if (storm.mode === 'wait' && storm.t <= 0) { storm.mode = 'shrink'; storm.t = P.shrink; storm.fx = storm.cx; storm.fz = storm.cz; storm.fr = storm.r; }
  else if (storm.mode === 'shrink') {
    const k = clamp(1 - storm.t / P.shrink, 0, 1);
    storm.cx = lerp(storm.fx, storm.tx, k); storm.cz = lerp(storm.fz, storm.tz, k); storm.r = lerp(storm.fr, storm.tr, k);
    if (storm.t <= 0) {
      storm.phase++;
      if (storm.phase < PHASES.length) { storm.mode = 'wait'; storm.t = PHASES[storm.phase].wait; pickNext(); } else { storm.mode = 'final'; storm.phase = PHASES.length - 1; }
    }
  }
  storm.dps = PHASES[Math.min(storm.phase, PHASES.length - 1)].dps;
}
const stormTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(0, 0, 256, 256);
  for (let k = 0; k < 70; k++) { const x = Math.random() * 256, w = 1 + Math.random() * 5; const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, `rgba(255,255,255,${0.4 + Math.random() * 0.6})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(x, Math.random() * 128 - 64, w, 256); }
  for (let k = 0; k < 6; k++) { g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(0, Math.random() * 256, 256, 6 + Math.random() * 14); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(30, 2); return t;
})();
const stormMesh = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 96, 1, true).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: 0x9a5cff, map: stormTex, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false, fog: false }));
stormMesh.visible = false; scene.add(stormMesh);
const ship = { x: 0, z: 0, y: 118, sx: 0, sz: 0, ex: 0, ez: 0, dx: 1, dz: 0, prog: 0, len: 600, active: false };
function shipMesh() {
  const g = new THREE.Group();
  const stripe = canvasTex(256, (c, s) => { for (let i = 0; i < 16; i++) { c.fillStyle = i % 2 ? '#ffffff' : '#ff7a1a'; c.fillRect(i * s / 16, 0, s / 16, s); } });
  const bal = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ map: stripe, roughness: 0.6 }));
  bal.scale.set(7, 7, 22); bal.position.y = 9; g.add(bal);
  part(g, 3.6, 2.2, 9, M('#25365c'), 0, 0, 0); part(g, 3.7, 0.6, 8, MB('#ffe08a'), 0, 0.3, 0);
  for (const s of [-1, 1]) { part(g, 0.2, 5, 4, M('#ff7a1a'), s * 4, 9, 19); part(g, 0.2, 0.2, 7, M('#555555'), s * 1.6, 4.5, 0).rotation.z = s * 0.4; }
  part(g, 8, 0.2, 4, M('#ff7a1a'), 0, 9, 19);
  const prop = new THREE.Group(); prop.position.set(0, 9, 23); g.add(prop);
  for (let k = 0; k < 3; k++) { const b = part(prop, 0.4, 4, 0.15, M('#333333'), 0, 0, 0); b.rotation.z = (k * Math.PI * 2) / 3; }
  g.userData.prop = prop; return g;
}
const shipObj = shipMesh(); shipObj.visible = false; scene.add(shipObj);
function initShip(p) {
  Object.assign(ship, p, { prog: 0, active: true, len: Math.hypot(p.ex - p.sx, p.ez - p.sz) });
  ship.dx = (p.ex - p.sx) / ship.len; ship.dz = (p.ez - p.sz) / ship.len;
}
function randomShipPath() {
  const th = Math.random() * Math.PI * 2, o = rand(-90, 90);
  const L = ISLAND + 60; return { sx: Math.cos(th) * L - Math.sin(th) * o, sz: Math.sin(th) * L + Math.cos(th) * o, ex: -Math.cos(th) * L - Math.sin(th) * o, ez: -Math.sin(th) * L + Math.cos(th) * o };
}
function updateShip(dt) {
  if (!ship.active) return;
  ship.prog = Math.min(1, ship.prog + (32 * dt) / ship.len);
  ship.x = ship.sx + ship.dx * ship.len * ship.prog; ship.z = ship.sz + ship.dz * ship.len * ship.prog;
  for (const c of chars) {
    if (c.state !== 'ship' || !c.alive) continue;
    if (c.ctl === 'bot' && ship.prog >= c.jumpAt) leaveShip(c);
    else if (c.ctl === 'local' && ship.prog >= 0.93) leaveShip(c);
  }
  if (ship.prog >= 1) ship.active = false;
}
function leaveShip(c) {
  c.state = 'sky'; c.x = ship.x; c.z = ship.z; c.y = ship.y - 4; c.vx = ship.dx * 12; c.vz = ship.dz * 12; c.vy = 0;
  if (c.ctl === 'local') { SFX.glide(); notify('Skydiving! Press SPACE to open your glider early'); }
}

/* ================= physics ================= */
/* ---------- mantling: climb onto ledges at chest or head height ---------- */
function findLedge(c, fx, fz) {
  const l = Math.hypot(fx, fz); if (l < 0.1 || c.state !== 'ground' || c.mantle) return null;
  fx /= l; fz /= l;
  const px = c.x + fx * 0.8, pz = c.z + fz * 0.8;
  const h = groundAt(px, pz, c.y + 1.8), rise = h - c.y;
  if (rise < 0.7 || rise > 2.55) return null;
  if (ceilingAt(px, pz, h + 0.1) < h + 1.8) return null;
  const r = rayCast({ x: c.x, y: h + 0.5, z: c.z }, { x: fx, y: 0, z: fz }, 1.0, { noChars: true });
  if (r.hit && r.hit.kind !== 'ground') return null;
  const probe = { x: px, y: h + 0.02, z: pz }; collideWalls(probe);
  if (Math.hypot(probe.x - px, probe.z - pz) > 0.05) return null;
  return { x: px, y: h, z: pz };
}
function startMantle(c, L) {
  const vault = !!c.sprint && L.y - c.y <= 1.35, hs = Math.hypot(c.vx, c.vz);
  c.mantle = { t: 0, k: 0, dur: vault ? 0.2 + (L.y - c.y) * 0.05 : 0.26 + (L.y - c.y) * 0.1, sx: c.x, sy: c.y, sz: c.z, ex: L.x, ey: L.y, ez: L.z, vault, keep: vault ? Math.max(hs, 7.8) : 0, top: L.y };
  if (vault) { const dx = L.x - c.x, dz = L.z - c.z, d = Math.hypot(dx, dz) || 1; c.mantle.ex = c.x + dx / d * 1.3; c.mantle.ez = c.z + dz / d * 1.3; c.mantle.fx = dx / d; c.mantle.fz = dz / d; }
  c.vx = c.vz = c.vy = 0; c.emote = false; c.crouch = false;
  if (c.ctl === 'local') { tone(260, 0.12, 'sine', 0.06, 420); noise(0.12, 1600, 0.08, 'bandpass', 1); }
}
function physics(c, dt) {
  if (c.mantle) {
    const M = c.mantle; M.t += dt;
    const k = Math.min(1, M.t / M.dur), ky = 1 - Math.pow(1 - Math.min(1, k * (M.vault ? 1.8 : 1.5)), 2), kx = M.vault ? k : k * k;
    M.k = k;
    const ox = c.x, oz = c.z;
    c.x = lerp(M.sx, M.ex, kx); c.z = lerp(M.sz, M.ez, kx); c.y = lerp(M.sy, M.ey + 0.02, ky);
    if (M.vault) { collideWalls(c); if (Math.hypot(c.x - ox, c.z - oz) < 1e-4 && k > 0.5) { M.ex = c.x; M.ez = c.z; } }
    if (k >= 1) { c.mantle = null; c.grounded = true; c.vy = 0; if (M.vault) { c.vx = M.fx * M.keep; c.vz = M.fz * M.keep; } }
    return;
  }
  if (c.state === 'ship') { c.x = ship.x; c.y = ship.y - 3; c.z = ship.z; c.vx = c.vy = c.vz = 0; return; }
  const bound = () => { const r = Math.hypot(c.x, c.z); if (r > ISLAND) { c.x *= ISLAND / r; c.z *= ISLAND / r; } };
  if (c.state === 'sky' || c.state === 'glide') {
    const hs = c.state === 'sky' ? 22 : 15;
    c.vx = lerp(c.vx, c.mx * hs, Math.min(1, dt * 2.5)); c.vz = lerp(c.vz, c.mz * hs, Math.min(1, dt * 2.5));
    c.vy = c.state === 'sky' ? Math.max(c.vy - GRAV * dt, -40) : lerp(c.vy, -6.5, Math.min(1, dt * 4));
    c.x += c.vx * dt; c.z += c.vz * dt; c.y += c.vy * dt; bound();
    const g = groundAt(c.x, c.z, c.y);
    if (c.state === 'sky' && c.y - g < 36) { c.state = 'glide'; if (c.ctl === 'local') SFX.glide(); }
    if (c.y <= g) { c.y = g; c.vy = 0; c.state = 'ground'; c.grounded = true; if (matchMode === 'loaded' && !c.kitted) giveKit(c); }
    return;
  }
  let s = c.sprint ? 7.8 : 5.6; if (c.aiming) s = 4; if (c.crouch) s = c.aiming ? 2.4 : 3.1; if (c.using) s = 2.4;
  if (!c.grounded && c.sjump) s = Math.max(s, 8.8); // a sprint jump keeps its run-up
  const k = c.grounded ? 14 : c.sjump ? 1.6 : 3;
  c.vx += (c.mx * s - c.vx) * Math.min(1, dt * k); c.vz += (c.mz * s - c.vz) * Math.min(1, dt * k);
  const ox = c.x, oz = c.z;
  c.x += c.vx * dt; c.z += c.vz * dt;
  collideWalls(c); collideProps(c); collideRamps(c, ox, oz); bound();
  c.vy -= GRAV * dt;
  let ny = c.y + c.vy * dt;
  if (c.vy > 0) { const ceil = ceilingAt(c.x, c.z, c.y + 1.8); if (ny + 1.8 > ceil) { ny = ceil - 1.8; c.vy = 0; } }
  const g = groundAt(c.x, c.z, c.y, c.gi);
  if (ny <= g) {
    if (c.vy < -19) { const dmg = (-c.vy - 19) * 4.5; if (isSim()) damageChar(c, dmg, null, false, 'fall'); else NET.fall += dmg; }
    ny = g; c.vy = 0; c.grounded = true; c.sjump = false;
  } else if (c.grounded && c.vy <= 0 && c.y - g < 0.7) { ny = g; c.vy = 0; }
  else c.grounded = false;
  c.y = ny;
}

/* ================= per-character timers ================= */
function charTimers(c, dt) {
  c.fireCd -= dt; c.swingT -= dt; c.recoil = Math.max(0, (c.recoil || 0) - dt * 0.2);
  if (c.reloadT > 0) {
    const it = c.inv[c.slot];
    if (!it || it.kind !== 'weapon') c.reloadT = 0;
    else { c.reloadT -= dt; if (c.reloadT <= 0) { const W = WEAPONS[it.id], take = Math.min(W.mag - it.mag, c.ammo[W.ammo]); it.mag += take; c.ammo[W.ammo] -= take; c.reloadT = 0; } }
  } else { const it = c.slot >= 0 ? c.inv[c.slot] : null; if (it && it.kind === 'weapon' && it.mag === 0 && c.fireCd <= 0 && c.ammo[WEAPONS[it.id].ammo] > 0) startReload(c); }
  if (c.using) {
    const it = c.inv[c.using.slot];
    if (!it || c.slot !== c.using.slot) c.using = null;
    else if ((c.using.t -= dt) <= 0) {
      const H = HEALS[it.id];
      if (H.hp) c.hp = Math.max(c.hp, Math.min(H.cap, c.hp + H.hp));
      if (H.sh) c.shield = Math.max(c.shield, Math.min(H.cap, c.shield + H.sh));
      if (c.ctl === 'local') SFX.heal();
      if (--it.count <= 0) c.inv[c.using.slot] = null;
      c.using = null;
    }
  }
  if (c.state !== 'ship' && Math.hypot(c.x - storm.cx, c.z - storm.cz) > storm.r) {
    c.stormAcc += dt;
    if (c.stormAcc >= 1) { c.stormAcc -= 1; c.hp -= storm.dps; c.lastHitT = time; if (c.ctl === 'local') { SFX.storm(); shake = Math.min(1, shake + 0.15); } else if (c.ctl === 'remote') privEvent(c, ['storm']); if (c.hp <= 0) eliminate(c, null, 'storm'); }
  } else c.stormAcc = 0;
}

/* ================= interaction and inventory ================= */
function nearestInteract(c) {
  let best = null, bs = 2.7;
  const fx = fwdX(c.yaw), fz = fwdZ(c.yaw);
  for (const ch of chests) {
    if (ch.open || Math.abs(ch.y - c.y) > 1.6) continue;
    const dx = ch.x - c.x, dz = ch.z - c.z, d = Math.hypot(dx, dz), s = d - ((dx * fx + dz * fz) / (d || 1)) * 0.5;
    if (s < bs) { bs = s; best = { kind: 'chest', ref: ch }; }
  }
  for (const l of loot) {
    if ((l.item.kind !== 'weapon' && l.item.kind !== 'heal') || Math.abs(l.y - c.y) > 1.6) continue;
    const dx = l.x - c.x, dz = l.z - c.z, d = Math.hypot(dx, dz), s = d - ((dx * fx + dz * fz) / (d || 1)) * 0.5;
    if (s < bs) { bs = s; best = { kind: 'loot', ref: l }; }
  }
  return best;
}
function doInteract(c, it) { if (it.kind === 'chest') openChest(it.ref, c); else pickUp(c, it.ref); }
function pickUp(c, l) {
  if (!loot.includes(l)) return;
  const it = l.item;
  if (it.kind === 'heal') {
    let left = it.count;
    for (const s of c.inv) if (s && s.kind === 'heal' && s.id === it.id && s.count < HEALS[it.id].stack) { const add = Math.min(left, HEALS[it.id].stack - s.count); s.count += add; left -= add; }
    if (left > 0) { const e = c.inv.indexOf(null); if (e >= 0) { c.inv[e] = { kind: 'heal', id: it.id, count: left }; left = 0; } }
    if (left > 0 && c.slot >= 0 && c.inv[c.slot] && !(c.inv[c.slot].kind === 'heal' && c.inv[c.slot].id === it.id)) { const old = c.inv[c.slot]; c.inv[c.slot] = { kind: 'heal', id: it.id, count: left }; left = 0; dropNear(old, c.x, c.y, c.z); }
    if (left === it.count) { if (c.ctl !== 'bot') privNote(c, 'Inventory full: select an item to swap it'); return; }
    removeLoot(l);
    if (left > 0) spawnLoot({ kind: 'heal', id: it.id, count: left }, l.x, l.y, l.z);
  } else if (it.kind === 'weapon') {
    const e = c.inv.indexOf(null);
    if (e >= 0) { c.inv[e] = { ...it }; if (c.ctl !== 'bot' && c.slot < 0) setSlot(c, e); }
    else if (c.slot >= 0) { const old = c.inv[c.slot]; c.inv[c.slot] = { ...it }; dropNear(old, c.x, c.y, c.z); c.reloadT = 0; c.using = null; }
    else { if (c.ctl !== 'bot') privNote(c, 'Inventory full: select an item to swap it'); return; }
    removeLoot(l);
  }
  if (c.ctl === 'local') SFX.pick(); else if (c.ctl === 'remote') privEvent(c, ['pick']);
}
function lootPickups() {
  for (const l of [...loot]) {
    if (l.item.kind !== 'ammo' && l.item.kind !== 'mats') continue;
    for (const c of chars) {
      if (!c.alive || c.state !== 'ground' || Math.abs(c.x - l.x) > 1.3 || Math.abs(c.z - l.z) > 1.3 || Math.abs(c.y - l.y) > 1.6) continue;
      if (l.item.kind === 'ammo') c.ammo[l.item.type] = Math.min(999, c.ammo[l.item.type] + l.item.count);
      else c.mats[l.item.mat] = Math.min(999, c.mats[l.item.mat] + l.item.count);
      if (c.ctl === 'local') { SFX.pick(); notify('+' + itemLabel(l.item), 1.2); } else if (c.ctl === 'remote') privEvent(c, ['note', '+' + itemLabel(l.item), 1]);
      removeLoot(l); break;
    }
  }
}

/* ================= building ================= */
function buildTarget(c, type, fx = fwdX(c.yaw), fz = fwdZ(c.yaw), pitch = c.pitch) {
  const ci = Math.floor(c.x / G), cj = Math.floor(c.z / G);
  let k = Math.floor((c.y + 0.5) / G);
  const under = c.gi && c.gi.p && c.gi.p.type === 'ramp' ? c.gi.p : null;
  if (type === 'wall') {
    if (pitch > 0.75) k++;
    if (Math.abs(fx) > Math.abs(fz)) return { type, i: fx > 0 ? ci + 1 : ci, j: cj, k, dir: 1 };
    return { type, i: ci, j: fz > 0 ? cj + 1 : cj, k, dir: 0 };
  }
  if (type === 'floor' && pitch > 0.5) return { type, i: ci, j: cj, k: k + 1, dir: 0 };
  const tx = c.x + fx * G * 0.8, tz = c.z + fz * G * 0.8, i = Math.floor(tx / G), j = Math.floor(tz / G);
  const dir = Math.abs(fx) > Math.abs(fz) ? (fx > 0 ? 0 : 2) : fz > 0 ? 1 : 3;
  if (under && (i !== under.i || j !== under.j)) k = under.k + 1;
  else if (under) k = under.k;
  else if (type === 'ramp' && !(c.gi && c.gi.p)) {
    const lx = dir === 0 ? i * G + 0.2 : dir === 2 ? i * G + G - 0.2 : i * G + G / 2, lz = dir === 1 ? j * G + 0.2 : dir === 3 ? j * G + G - 0.2 : j * G + G / 2;
    k = Math.max(0, Math.floor((terrainAt(lx, lz) + 0.9) / G));
  }
  return { type, i, j, k, dir };
}
const canPlace = (c, t, mat) => t.k >= 0 && t.k < 40 && c.mats[mat] >= 10 && !pieces.has(pkey(t.type, t.i, t.j, t.k, t.dir)) && Math.hypot(t.i * G, t.j * G) < ISLAND;
function placeBuild(c, t, mat) {
  if (!canPlace(c, t, mat)) return false;
  const p = addPiece(t.type, mat, t.i, t.j, t.k, t.dir, { hp: MATS[mat].hp * 0.3 });
  if (!p) return false;
  c.mats[mat] -= 10; sound('build', p.min[0] + 2, p.min[1] + 1, p.min[2] + 2);
  return true;
}
const ghosts = {};
for (const type of ['wall', 'floor', 'ramp']) { const g = new THREE.Mesh(PGEO[type], new THREE.MeshBasicMaterial({ color: 0x58c8ff, transparent: true, opacity: 0.38, depthWrite: false })); g.visible = false; scene.add(g); ghosts[type] = g; }

/* ================= bots ================= */
function giveBotKit(b) { b.mats.wood = randi(60, 200); b.mats.brick = randi(0, 80); Object.assign(b.ammo, { light: 90, medium: 90, shells: 20, heavy: 8, rockets: 3 }); }
function botPickSlot(b, d) {
  let best = -1, bs = -1;
  b.inv.forEach((it, i) => {
    if (!it || it.kind !== 'weapon') return;
    const W = WEAPONS[it.id]; if (it.mag <= 0 && b.ammo[W.ammo] <= 0) return;
    const pref = { shotgun: d < 12 ? 10 : d < 20 ? 4 : 0, smg: d < 18 ? 8 : d < 35 ? 5 : 1, pistol: d < 40 ? 4 : 2, ar: d < 12 ? 5 : d < 120 ? 9 : 6, sniper: d > 40 ? 10 : 1, rocket: d > 10 && d < 80 ? 7 : 0 }[it.id] + it.rarity * 0.5;
    if (pref > bs) { bs = pref; best = i; }
  });
  return best;
}
function botWants(b, it) {
  if (it.kind === 'weapon') {
    if (b.inv.some((s) => s && s.kind === 'weapon' && s.id === it.id && s.rarity >= it.rarity)) return false;
    return b.inv.includes(null) || b.inv.some((s) => s && s.kind === 'weapon' && s.rarity < it.rarity);
  }
  if (it.kind === 'heal') return b.inv.includes(null) || b.inv.some((s) => s && s.kind === 'heal' && s.id === it.id && s.count < HEALS[s.id].stack);
  return false;
}
function botPick(b, l) {
  if (!loot.includes(l) || !botWants(b, l.item)) return;
  if (l.item.kind === 'weapon' && !b.inv.includes(null)) {
    let worst = -1; b.inv.forEach((s, i) => { if (s && s.kind === 'weapon' && s.rarity < l.item.rarity && (worst < 0 || s.rarity < b.inv[worst].rarity)) worst = i; });
    if (worst < 0) return;
    setSlot(b, worst);
  }
  pickUp(b, l);
}
function tryBotHeal(b) {
  for (let i = 0; i < 5; i++) {
    const it = b.inv[i]; if (!it || it.kind !== 'heal') continue;
    const H = HEALS[it.id];
    if ((H.hp && b.hp < Math.min(H.cap, 80)) || (H.sh && b.shield < H.cap - 10)) { setSlot(b, i); startUse(b); return !!b.using; }
  }
  return false;
}
function botCover(b, by) {
  const dx = by.x - b.x, dz = by.z - b.z, d = Math.hypot(dx, dz) || 1;
  const mat = b.mats.wood >= 10 ? 'wood' : b.mats.brick >= 10 ? 'brick' : null; if (!mat) return;
  placeBuild(b, buildTarget(b, 'wall', dx / d, dz / d, 0), mat);
  if (save.diff >= 2 && Math.random() < 0.4 && b.mats[mat] >= 10) placeBuild(b, buildTarget(b, 'ramp', dx / d, dz / d, 0), mat);
}
function botThink(b) {
  const A = b.ai, D = DIFFS[save.diff];
  const cands = [];
  for (const o of chars) { if (o === b || !o.alive || o.state === 'ship' || (matchMode === 'squads' && o.team === b.team)) continue; const d = Math.hypot(o.x - b.x, o.z - b.z, o.y - b.y); if (d < D.sight) cands.push([d, o]); }
  cands.sort((p, q) => p[0] - q[0]);
  let best = null, kind = null, checks = 0;
  const armed = b.inv.some((i) => i && i.kind === 'weapon');
  for (const [d, o] of cands) { if (checks++ >= 3) break; if (!armed && d > 7) continue; const k = seeKind(b, o); if (k === 'clear' || (k === 'piece' && d < 30 && o === A.target)) { best = o; kind = k; break; } }
  if (!best && b.lastHitBy && b.lastHitBy.alive && time - b.lastHitT < 4 && !(matchMode === 'squads' && b.lastHitBy.team === b.team)) { best = b.lastHitBy; kind = seeKind(b, best); }
  if (best && best.state !== 'ground') best = null;
  if (best !== A.target) A.reactT = D.react * (0.7 + Math.random() * 0.6);
  A.target = best; A.see = kind === 'clear'; A.seeKind = kind;
  const sd = Math.hypot(b.x - storm.cx, b.z - storm.cz), nd = Math.hypot(b.x - storm.tx, b.z - storm.tz);
  const danger = sd > storm.r - 4 || ((storm.mode === 'shrink' || storm.t < 25) && nd > storm.tr * 0.85);
  if (danger && (!A.target || sd > storm.r - 2)) {
    if (sd > storm.r - 2) A.target = null;
    if (!A.goal || !A.goal.storm) { const a = Math.random() * Math.PI * 2, rr = Math.random() * storm.tr * 0.5; A.goal = { x: storm.tx + Math.cos(a) * rr, z: storm.tz + Math.sin(a) * rr, storm: true }; }
  }
  if (A.target) return;
  if (tryBotHeal(b)) return;
  if (A.squadFollow && player && player.alive && player.state === 'ground' && b.state === 'ground' && !danger) { const d = Math.hypot(player.x - b.x, player.z - b.z); if (d > 14 && (!A.goal || !A.goal.loot || d > 40)) { const a = Math.random() * Math.PI * 2; A.goal = { x: player.x + Math.cos(a) * 5, z: player.z + Math.sin(a) * 5, follow: true }; return; } }
  if (!A.goal || A.goal.roam) {
    const guns = b.inv.filter((i) => i && i.kind === 'weapon').length;
    if (!danger && guns < 3) {
      let bl = null, bd = guns === 0 ? 60 : 30;
      for (const ch of chests) { if (ch.open || Math.abs(ch.y - b.y) > 1.5) continue; const d = Math.hypot(ch.x - b.x, ch.z - b.z) * (ch.rare ? 0.6 : 1); if (d < bd) { bd = d; bl = { x: ch.x, z: ch.z, chest: ch }; } }
      for (const l of loot) { if (Math.abs(l.y - b.y) > 1.5 || !botWants(b, l.item)) continue; const d = Math.hypot(l.x - b.x, l.z - b.z); if (d < bd) { bd = d; bl = { x: l.x, z: l.z, loot: l }; } }
      if (bl) { A.goal = bl; return; }
    }
  }
  if (!A.goal) { const a = Math.random() * Math.PI * 2, rr = Math.random() * Math.min(storm.tr, storm.r) * 0.7; A.goal = { x: storm.tx + Math.cos(a) * rr, z: storm.tz + Math.sin(a) * rr, roam: true }; }
}
function unstick(b) {
  const A = b.ai; A.stuck = 0;
  const L = findLedge(b, b.mx, b.mz); if (L) { startMantle(b, L); return; }
  const r = rayCast({ x: b.x, y: b.y + 1.2, z: b.z }, { x: b.mx, y: 0, z: b.mz }, 3, { noChars: true });
  if (r.hit && r.hit.kind === 'piece') { A.breakP = r.hit.ref; A.breakT = 5; }
  else { if (b.grounded) b.vy = 8.2; A.goal = { x: b.x + rand(-14, 14), z: b.z + rand(-14, 14), roam: true }; }
}
function updateBot(b, dt) {
  const A = b.ai, D = DIFFS[save.diff];
  b.mx = 0; b.mz = 0; b.sprint = false; b.aiming = false;
  if (b.state === 'ship') return;
  if (b.state === 'sky' || b.state === 'glide') {
    const dx = A.land.x - b.x, dz = A.land.z - b.z, d = Math.hypot(dx, dz);
    if (d > 2) { b.mx = dx / d; b.mz = dz / d; b.yaw = yawTo(dx, dz); }
    return;
  }
  if (!A.landed) { A.landed = true; giveBotKit(b); A.lx = b.x; A.lz = b.z; }
  A.think -= dt; A.buildCd -= dt; b.switchT = (b.switchT || 0) - dt;
  if (A.think <= 0) { A.think = 0.28 + Math.random() * 0.15; botThink(b); }
  if (b.emote) { b.emoteT -= dt; if (b.emoteT <= 0 || A.target) b.emote = false; else return; }
  if (b.using) return;
  if (A.breakP) {
    const p = A.breakP; A.breakT -= dt;
    if (!pieces.has(p.key) || A.breakT <= 0) A.breakP = null;
    else {
      const cx = (p.min[0] + p.mx[0]) / 2, cy = Math.min(b.y + 1.2, (p.min[1] + p.mx[1]) / 2), cz = (p.min[2] + p.mx[2]) / 2;
      const dx = cx - b.x, dz = cz - b.z, d = Math.hypot(dx, dz); b.yaw = yawTo(dx, dz); setSlot(b, -1);
      if (d > 1.6) { b.mx = dx / d; b.mz = dz / d; }
      const o = { x: b.x, y: b.y + 1.3, z: b.z }, L = Math.hypot(dx, cy - o.y, dz) || 1;
      swingAt(b, o, { x: dx / L, y: (cy - o.y) / L, z: dz / L });
      return;
    }
  }
  const T = A.target;
  if (T && T.alive) {
    const dx = T.x - b.x, dz = T.z - b.z, dy = T.y + 1.2 - (b.y + 1.55), d = Math.hypot(dx, dz) || 0.01;
    b.yaw = yawTo(dx, dz); b.pitch = Math.atan2(dy, d);
    const slot = botPickSlot(b, d); if (slot !== b.slot && b.switchT <= 0) { setSlot(b, slot); b.switchT = 0.6; }
    A.strafeT -= dt;
    if (A.strafeT <= 0) { A.strafeT = 0.5 + Math.random() * 1.2; A.strafe = Math.random() < 0.5 ? -1 : 1; if (save.diff >= 2 && Math.random() < 0.3 && b.grounded) { b.vy = 8.2; b.grounded = false; } }
    const it = b.slot >= 0 ? b.inv[b.slot] : null, W = it && it.kind === 'weapon' ? WEAPONS[it.id] : null;
    const ideal = !W ? 1.2 : it.id === 'shotgun' ? 5 : it.id === 'smg' ? 9 : it.id === 'sniper' ? 60 : it.id === 'rocket' ? 25 : 18;
    const ax = dx / d, az = dz / d, approach = d > ideal + 3 ? 1 : d < ideal - 3 ? -0.6 : 0;
    let mx = ax * approach - az * A.strafe * 0.8, mz = az * approach + ax * A.strafe * 0.8; const l = Math.hypot(mx, mz) || 1;
    b.mx = mx / l; b.mz = mz / l; b.sprint = approach > 0 && d > 30;
    if (!A.see && A.seeKind !== 'piece') { b.mx = ax; b.mz = az; b.sprint = d > 20; }
    const eye = { x: b.x, y: b.y + 1.55, z: b.z };
    if (!W) { if (d < 2.6 && Math.abs(dy) < 1.6) { const L = Math.hypot(dx, dy, dz); swingAt(b, eye, { x: dx / L, y: dy / L, z: dz / L }); } }
    else {
      A.reactT -= dt;
      const canShoot = A.see || (A.seeKind === 'piece' && d < 45);
      if (canShoot && A.reactT <= 0 && d < W.range) {
        const aimY = save.diff >= 2 && Math.random() < 0.2 ? T.y + 1.62 : T.y + 1.15;
        const err = D.aim * (Math.hypot(T.vx, T.vz) > 2 ? 1.4 : 1) * Math.max(d, 4);
        const tx = T.x + rand(-err, err), ty = aimY + rand(-err, err) * 0.6, tz = T.z + rand(-err, err);
        const vx = tx - eye.x, vy = ty - eye.y, vz = tz - eye.z, L = Math.hypot(vx, vy, vz);
        fireWeapon(b, eye, { x: vx / L, y: vy / L, z: vz / L }, d > 25);
      }
    }
    if (time - b.lastHitT < 0.5 && b.lastHitBy && b.lastHitBy !== b && A.buildCd <= 0 && Math.random() < D.build) { botCover(b, b.lastHitBy); A.buildCd = 2 + Math.random() * 2.5; }
  } else if (A.goal) {
    const dx = A.goal.x - b.x, dz = A.goal.z - b.z, d = Math.hypot(dx, dz);
    if (d < 1.8) { if (A.goal.chest) openChest(A.goal.chest, b); if (A.goal.loot) botPick(b, A.goal.loot); A.goal = null; }
    else { b.mx = dx / d; b.mz = dz / d; b.yaw = yawTo(dx, dz); b.pitch = 0; b.sprint = d > 8; }
  }
  A.stuckClock += dt;
  if (A.stuckClock > 0.5) {
    const moved = Math.hypot(b.x - A.lx, b.z - A.lz), wanted = Math.hypot(b.mx, b.mz) > 0.5;
    if (wanted && moved < 0.8) { if (++A.stuck >= 2) unstick(b); } else A.stuck = 0;
    A.lx = b.x; A.lz = b.z; A.stuckClock = 0;
  }
}

/* ================= local input ================= */
const keys = {};
let crouchLatch = false, aimLatch = false, assistSlow = 1, mouseDown = false, rmb = false, clickEdge = false, jumpEdge = false, pendingSlot = null, pendingInteract = false, pendingReload = false;
let buildMode = null, buildMat = 'wood', buildCd = 0, mapOpen = false, locked = false, everLocked = false;
const holdingWeapon = (c) => { const it = c.slot >= 0 ? c.inv[c.slot] : null; return !!(it && it.kind === 'weapon'); };
function aimRay() {
  const d = new THREE.Vector3(); camera.getWorldDirection(d);
  const c = player, hx = c.x - camera.position.x, hy = c.y + 1.5 - camera.position.y, hz = c.z - camera.position.z;
  const along = Math.max(0, hx * d.x + hy * d.y + hz * d.z);
  return { o: { x: camera.position.x + d.x * along, y: camera.position.y + d.y * along, z: camera.position.z + d.z * along }, d: { x: d.x, y: d.y, z: d.z } };
}
let ghostT = null, ghostOk = false;
// editing: T on a wall shows its 3x3 grid; click tiles to cut them out, T (or E) to confirm, R to reset. T on a ramp turns it round
let editing = null;
const editGrid = new THREE.Group(); editGrid.visible = false; scene.add(editGrid);
const editTiles = [];
for (let n = 0; n < 9; n++) { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0x58c8ff, transparent: true, opacity: 0.28, depthWrite: false })); m.renderOrder = 10; editGrid.add(m); editTiles.push(m); }
function startEdit() {
  if (!player || !player.alive || player.state !== 'ground') return;
  const ar = aimRay(), hit = rayCast(ar.o, ar.d, 7, { noChars: true, ignore: player });
  if (!hit.hit || hit.hit.kind !== 'piece') { notify('Look at a wall or ramp to edit it', 1.2); return; }
  const p = hit.hit.ref;
  if (p.type === 'ramp') { player.inp.edits.push({ key: p.key, mask: 0 }); SFX.build(0.5); return; }
  if (p.type !== 'wall') { notify('Only walls and ramps can be edited', 1.2); return; }
  buildMode = null; editing = { key: p.key, mask: p.edit || 0, hover: -1 };
}
function editTileUnderAim(p) {
  const ar = aimRay(), o = ar.o, d = ar.d, t = G / 3;
  let tt, along;
  if (p.dir === 0) { if (Math.abs(d.z) < 1e-4) return -1; tt = (p.j * G - o.z) / d.z; along = o.x + d.x * tt - p.i * G; }
  else { if (Math.abs(d.x) < 1e-4) return -1; tt = (p.i * G - o.x) / d.x; along = o.z + d.z * tt - p.j * G; }
  if (tt < 0 || tt > 9) return -1;
  const up = o.y + d.y * tt - p.k * G, col = Math.floor(along / t), row = Math.floor(up / t);
  return col >= 0 && col < 3 && row >= 0 && row < 3 ? row * 3 + col : -1;
}
function updateEdit() {
  editGrid.visible = false;
  if (!editing) return;
  const p = pieces.get(editing.key);
  if (!p || !player.alive || Math.hypot((p.min[0] + p.mx[0]) / 2 - player.x, (p.min[2] + p.mx[2]) / 2 - player.z) > 9) { editing = null; return; }
  editing.hover = editTileUnderAim(p);
  if (clickEdgeEdit) { if (editing.hover >= 0) { editing.mask ^= 1 << editing.hover; SFX.build(0.25); } clickEdgeEdit = false; }
  const mn = [0, 0, 0], mx = [0, 0, 0];
  for (let n = 0; n < 9; n++) {
    wallTileBox(p, n % 3, Math.floor(n / 3), mn, mx);
    const m = editTiles[n]; m.position.set((mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2);
    m.scale.set(mx[0] - mn[0] - 0.08 + 0.06, mx[1] - mn[1] - 0.08, mx[2] - mn[2] + 0.12);
    const cut = editing.mask & (1 << n);
    m.material.color.set(cut ? 0xff4d4d : 0x58c8ff); m.material.opacity = (cut ? 0.5 : 0.22) + (n === editing.hover ? 0.2 : 0);
  }
  editGrid.visible = true;
}
function confirmEdit() { if (!editing) return; player.inp.edits.push({ key: editing.key, mask: editing.mask }); SFX.build(0.6); editing = null; }
let clickEdgeEdit = false;
function readLocalInput(c, dt) {
  const inp = c.inp;
  const ix = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0), iz = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
  const fx = fwdX(c.yaw), fz = fwdZ(c.yaw), rx = Math.cos(c.yaw), rz = -Math.sin(c.yaw);
  let mx = fx * iz + rx * ix, mz = fz * iz + rz * ix; const l = Math.hypot(mx, mz); if (l > 0) { mx /= l; mz /= l; }
  c.mx = mapOpen ? 0 : mx; c.mz = mapOpen ? 0 : mz;
  if (l > 0 || mouseDown || c.state !== 'ground') c.emote = false;
  c.aiming = (save.aimToggle ? aimLatch : rmb || !!keys.KeyZ) && !buildMode && holdingWeapon(c) && c.state === 'ground';
  if (!holdingWeapon(c) || buildMode || c.state !== 'ground') aimLatch = false;
  c.sprint = !!keys.ShiftLeft && iz > 0 && !c.aiming && !c.using;
  if (c.sprint || c.state !== 'ground') crouchLatch = false;
  c.crouch = crouchLatch && c.state === 'ground' && !c.mantle;
  // jump at a ledge (or hold jump while in the air against one) to climb it; sprinting into a waist-high one vaults it
  if (c.state === 'ground' && iz > 0 && !c.mantle && (jumpEdge || (keys.Space && !c.grounded && c.vy < 5))) {
    const L = findLedge(c, mx, mz); if (L) { startMantle(c, L); jumpEdge = false; }
  }
  if (c.state === 'ground' && c.sprint && c.grounded && !c.mantle) { const L = findLedge(c, mx, mz); if (L && L.y - c.y <= 1.35) startMantle(c, L); }
  if (jumpEdge) {
    if (c.state === 'ship' && ship.prog > 0.03) leaveShip(c);
    else if (c.state === 'sky') { c.state = 'glide'; SFX.glide(); }
    else if (c.state === 'ground' && c.grounded) {
      crouchLatch = false; c.crouch = false; c.grounded = false;
      if (c.sprint) { // a sprint jump: a little higher, and it carries your speed forward
        c.vy = 8.6; c.sjump = true; const hs = Math.hypot(c.vx, c.vz) || 1, want = Math.max(hs, 8.8);
        c.vx = c.vx / hs * want; c.vz = c.vz / hs * want;
      } else c.vy = 8.2;
    }
  }
  jumpEdge = false;
  const ar = aimRay(); inp.o = ar.o; inp.d = ar.d;
  inp.aim = c.aiming; inp.fire = mouseDown && !buildMode && !mapOpen && !editing; inp.build = buildMode;
  if (editing && clickEdge) clickEdgeEdit = true;
  if (clickEdge && !buildMode && !mapOpen && !editing) inp.clickT = time;
  clickEdge = false;
  if (pendingSlot !== null) { inp.slot = pendingSlot; pendingSlot = null; }
  if (pendingInteract) { inp.interact = true; pendingInteract = false; }
  if (pendingReload) { inp.reload = true; pendingReload = false; }
  buildCd -= dt;
  ghostT = null;
  if (buildMode && c.state === 'ground') {
    ghostT = buildTarget(c, buildMode); ghostOk = canPlace(c, ghostT, buildMat);
    if (mouseDown && buildCd <= 0 && ghostOk) {
      inp.places.push({ ...ghostT, mat: buildMat }); buildCd = 0.12;
      if (!isSim()) { c.mats[buildMat] -= 10; SFX.build(0.6); }
    }
  }
}
function humanActions(c, inp) {
  if (inp.slot !== null) { setSlot(c, inp.slot); inp.slot = null; }
  if (inp.reload) { startReload(c); inp.reload = false; }
  if (inp.interact) { const it = nearestInteract(c); if (it) doInteract(c, it); inp.interact = false; }
  for (const pl of inp.places) placeBuild(c, pl, pl.mat);
  inp.places.length = 0;
  for (const ed of inp.edits) { const p = pieces.get(ed.key); if (p && Math.hypot((p.min[0] + p.mx[0]) / 2 - c.x, (p.min[2] + p.mx[2]) / 2 - c.z) < 9) editPiece(p, ed.mask); }
  inp.edits.length = 0;
  c.aiming = inp.aim;
  if (c.state !== 'ground' || inp.build) return;
  const it = c.slot >= 0 ? c.inv[c.slot] : null, clicked = time - inp.clickT < 0.22;
  if (!it) { if (inp.fire || clicked) { swingAt(c, inp.o, inp.d); inp.clickT = -9; } return; }
  if (it.kind === 'heal') { if (clicked) { startUse(c); inp.clickT = -9; } return; }
  const W = WEAPONS[it.id];
  if (W.auto ? inp.fire : clicked) { if (fireWeapon(c, inp.o, inp.d, inp.aim) && !W.auto) inp.clickT = -9; }
}

/* ================= camera ================= */
let camYaw = 0, camPitch = 0, specTarget = null;
const _fwd = new THREE.Vector3();
// aim assist (Settings): while you hold a gun, the aim slows down over an enemy and is pulled gently onto them,
// with a quick snap when you start aiming. Strong is for trackpads and touch screens.
const ASSIST = [null, { cone: 5, adsCone: 9, pull: 2.2, slow: 0.55, snap: 0.55 }, { cone: 8, adsCone: 14, pull: 4.5, slow: 0.4, snap: 0.9 }];
// Auto: on (Strong) for trackpads and touch screens, off for mice. Browsers don't say which you have, but scrolling does:
// a trackpad scrolls smoothly in small, fractional steps (and sideways, and pinches); a mouse wheel moves in fixed notches.
const touchScreen = matchMedia('(pointer: coarse)').matches;
let wheelVotes = 0;
addEventListener('wheel', (e) => {
  let k = null;
  if (e.ctrlKey || (Math.abs(e.deltaX) > 0.5 && !e.shiftKey)) k = 'trackpad';
  else if (e.wheelDeltaY) k = e.wheelDeltaY === -3 * e.deltaY ? 'trackpad' : 'mouse';
  else if (e.deltaMode === 1) k = 'mouse';
  else if (e.deltaY && !Number.isInteger(e.deltaY)) k = 'trackpad';
  if (!k) return;
  if (k === save.input) { wheelVotes = 0; return; }
  if (++wheelVotes < 3) return; // three scroll events in a row agree before it switches
  wheelVotes = 0; save.input = k; persist(); showAssistNote();
  if (phase === 'play' && (save.assist | 0) === 3) notify(k === 'trackpad' ? 'Trackpad found: aim assist on' : 'Mouse found: aim assist off', 2.2);
}, { passive: true });
const assistLevel = () => { const a = save.assist | 0; return a !== 3 ? a : touchScreen || save.input === 'trackpad' ? 2 : 0; };
function showAssistNote() {
  const el = document.getElementById('assistNote'); if (!el) return;
  el.textContent = (save.assist | 0) !== 3 ? '' : touchScreen ? 'Auto: touch screen, so aim assist is on.' : save.input === 'trackpad' ? 'Auto: trackpad found, so aim assist is on.' : save.input === 'mouse' ? 'Auto: mouse found, so aim assist is off.' : 'Auto: scroll once with two fingers (trackpad) or the wheel (mouse) so the game can tell which you use.';
}
const _af = new THREE.Vector3(); let assistWasAiming = false, assistSeeT = 0, assistSee = new Map();
function aimAssist(dt) {
  assistSlow = 1;
  const c = player, A = ASSIST[assistLevel()];
  if (!A || !c || !c.alive || c.state !== 'ground' || !holdingWeapon(c) || buildMode || editing || mapOpen || paused) { assistWasAiming = false; return; }
  const W = WEAPONS[c.inv[c.slot].id], ads = !!c.aiming, startAim = ads && !assistWasAiming; assistWasAiming = ads;
  camera.getWorldDirection(_af);
  const cone = (ads ? A.adsCone : A.cone) * Math.PI / 180, ox = camera.position.x, oy = camera.position.y, oz = camera.position.z;
  assistSeeT -= dt; const recheck = assistSeeT <= 0; if (recheck) assistSeeT = 0.12;
  let best = null, bestA = cone;
  for (const t of chars) {
    if (t === c || !t.alive || t.state !== 'ground' && t.state !== 'glide') continue;
    const dx = t.x - ox, dy = t.y + 1.15 - oy, dz = t.z - oz, d = Math.hypot(dx, dy, dz);
    if (d < 1.5 || d > Math.min(W.range, 160)) continue;
    // the cone widens a little up close, so a target filling the screen is still caught
    const ang = Math.acos(clamp((dx * _af.x + dy * _af.y + dz * _af.z) / d, -1, 1)), lim = cone + Math.atan(0.5 / d);
    if (ang > lim || ang - Math.atan(0.5 / d) > bestA) continue;
    if (recheck) { const r = rayCast({ x: ox, y: oy, z: oz }, { x: dx / d, y: dy / d, z: dz / d }, d - 0.6, { noChars: true }); assistSee.set(t, !r.hit || r.hit.kind === 'ground' && r.t > d - 1); }
    if (!assistSee.get(t)) continue;
    best = { t, dx, dy, dz, d }; bestA = ang - Math.atan(0.5 / d);
  }
  if (!best) return;
  const wantYaw = yawTo(best.dx, best.dz), wantPitch = Math.atan2(best.dy, Math.hypot(best.dx, best.dz));
  const dyaw = wrapA(wantYaw - camYaw), dpitch = wantPitch - camPitch;
  const close = 1 - Math.min(1, Math.max(0, bestA) / cone);
  assistSlow = 1 - (1 - A.slow) * close * (ads ? 1 : 0.6);
  let k = A.pull * (ads ? 1 : 0.35) * (0.35 + 0.65 * close) * dt;
  if (startAim) k = Math.max(k, A.snap);
  k = Math.min(1, k);
  camYaw = wrapA(camYaw + dyaw * k); camPitch = clamp(camPitch + dpitch * k, -1.35, 1.35);
}
let camHidesPlayer = false;
function updateCamera(dt) {
  if (phase === 'play') aimAssist(dt);
  if (phase === 'play' && player && (locked || freeLook) && !mapOpen) { // arrow keys turn the view finely (handy on a trackpad)
    const tr = dt * 1.7 * save.sens * (player.aiming ? 0.45 : 1);
    if (keys.ArrowLeft) camYaw = wrapA(camYaw + tr); if (keys.ArrowRight) camYaw = wrapA(camYaw - tr);
    if (keys.ArrowUp) camPitch = clamp(camPitch + tr * 0.8, -1.35, 1.35); if (keys.ArrowDown) camPitch = clamp(camPitch - tr * 0.8, -1.35, 1.35);
  }
  if (phase === 'menu' || !player) {
    const t = performance.now() / 1000 * 0.04;
    camera.position.set(Math.cos(t) * 280, 150, Math.sin(t) * 280); camera.lookAt(0, 0, 0); camera.fov = 60; camera.updateProjectionMatrix(); return;
  }
  let c = player;
  if (!player.alive && specTarget && specTarget.alive) c = specTarget;
  if (c.state === 'ship') {
    const d = 38;
    _fwd.set(fwdX(camYaw) * Math.cos(camPitch), Math.sin(camPitch), fwdZ(camYaw) * Math.cos(camPitch));
    camera.position.set(ship.x - _fwd.x * d, ship.y + 6 - _fwd.y * d, ship.z - _fwd.z * d); camera.lookAt(ship.x, ship.y + 6, ship.z);
    camera.fov = lerp(camera.fov, 70, 0.1); camera.updateProjectionMatrix(); return;
  }
  const yaw = c === player ? camYaw : c.yaw, pitch = c === player ? camPitch : -0.25;
  const scoped = c === player && c.aiming && holdingWeapon(c) && c.inv[c.slot].id === 'sniper';
  const air = c.state === 'sky' || c.state === 'glide';
  const dist = air ? 7 : c.aiming ? 1.9 : 3.5, sh = air ? 0 : c.aiming ? 0.62 : 0.78;
  _fwd.set(fwdX(yaw) * Math.cos(pitch), Math.sin(pitch), fwdZ(yaw) * Math.cos(pitch));
  const rx = Math.cos(yaw), rz = -Math.sin(yaw);
  const An = c.anim || {}; An.eye = (An.eye ?? 1.62) + ((c.crouch ? 1.2 : 1.62) - (An.eye ?? 1.62)) * Math.min(1, dt * 12);
  const hx = c.x, hy = c.y + (An.yo || 0) + An.eye, hz = c.z;
  let px = hx + rx * sh - _fwd.x * dist, py = hy + 0.32 - _fwd.y * dist, pz = hz + rz * sh - _fwd.z * dist;
  const vx = px - hx, vy = py - hy, vz = pz - hz, L = Math.hypot(vx, vy, vz);
  const r = rayCast({ x: hx, y: hy, z: hz }, { x: vx / L, y: vy / L, z: vz / L }, L, { noChars: true });
  if (r.hit && r.t < L) { const k = Math.max(0.15, r.t - 0.25) / L; px = hx + vx * k; py = hy + vy * k; pz = hz + vz * k; }
  const s = shake * 0.15;
  camera.position.set(px + rand(-s, s), py + rand(-s, s), pz + rand(-s, s));
  camera.lookAt(px + _fwd.x, py + _fwd.y, pz + _fwd.z);
  const adsW = c.aiming && holdingWeapon(c) ? ADS[c.inv[c.slot].id] : null;
  const base = save.fov || 72, fov = scoped ? 18 : adsW ? base * adsW.zoom : c.aiming ? base * 0.76 : air ? base + 6 : base;
  sun.position.set(c.x + 120, 220, c.z + 80); sun.target.position.set(c.x, 0, c.z);
  camera.fov = lerp(camera.fov, fov, Math.min(1, dt * 14)); camera.updateProjectionMatrix();
  const camNear = c === player && Math.hypot(camera.position.x - hx, camera.position.y - hy, camera.position.z - hz) < 1.0;
  player.mesh.visible = player.alive && !scoped && player.state !== 'ship' && !camNear; camHidesPlayer = camNear || scoped;
}

/* ================= drawing the 3D world each frame ================= */
function footstep(c, run) {
  const v = vol3(c.x, c.y, c.z, 55) * (run ? 1 : 0.55) * (c === player ? 0.45 : 1);
  if (v < 0.01) return;
  const hard = c.y - terrainAt(c.x, c.z) > 0.25, a = ac(); if (!a || muted) return;
  const e = window.SFXEngine, pan = c === player ? 0 : pan3(c.x, c.z), r = 0.9 + Math.random() * 0.2;
  if (hard) { e.noise(a, null, 0.018, 3200 * r, 0.16 * v, 'bandpass', 2.2, 0, pan); e.tone(a, null, 130 * r, 0.06, 'sine', 0.16 * v, 80, 0, pan); e.noise(a, null, 0.05, 900 * r, 0.12 * v, 'lowpass', 0.8, 0.01, pan); }
  else { e.noise(a, null, 0.07, 2600 * r, 0.12 * v, 'highpass', 0.7, 0, pan); e.noise(a, null, 0.08, 520 * r, 0.2 * v, 'lowpass', 0.8, 0.01, pan); e.noise(a, null, 0.03, 4800 * r, 0.05 * v, 'bandpass', 1.5, 0.035, pan); }
}
// the soldier: everything is posed in soldier.js from what the character is doing
function syncRig(c, dt, A, key) {
  const m = c.mesh; m.visible = false; const rig = c.rig; rig.root.visible = !(c === player && camHidesPlayer);
  c._rigAt = c._rigAt || [0, 0, 0]; c._rigAt[0] = c.x; c._rigAt[1] = c.y; c._rigAt[2] = c.z; // where the body was posed, for the hitboxes
  const sp = Math.min(12, Math.hypot(A.vx, A.vz)), air = c.state === 'sky' || c.state === 'glide' || (c.ctl === 'net' ? c.nair : !c.grounded);
  A.jt = air ? Math.min((A.jt ?? 0) + dt, 0.35) : -1;
  let reloadU = -1;
  if (c.ctl === 'net') { if (c.nrl) { const id = key.split(':')[0], W = WEAPONS[id]; reloadU = W ? clamp((time - (c.nrlStart ?? time)) / W.reload, 0, 0.999) : -1; } }
  else if (c.reloadT > 0) reloadU = clamp(1 - c.reloadT / c.reloadMax, 0, 0.999);
  const swingK = c.ctl === 'net' ? (c.nswing ? (time / 0.45) % 1 : -1) : c.swingT > 0 ? 1 - c.swingT / 0.45 : -1;
  if (rig.gun) rig.gun.visible = c.state !== 'sky' && c.state !== 'glide';
  rig.shotAt = c.shotT ?? -9;
  // hits make the body flinch
  const hpNow = c.hp + c.shield; if (hpNow < (A.hpSeen ?? hpNow) - 0.5) A.flinch = 1; A.hpSeen = hpNow; A.flinch = Math.max(0, (A.flinch || 0) - dt * 4);
  // steps up onto floors, props and ramp lips are eased, not snapped (ramps themselves are smooth already)
  const hsp = Math.hypot(A.vx, A.vz), dyy = c.y - (A.lastY ?? c.y), grounded = !air && !(c.ctl === 'net' ? c.nmantle : c.mantle);
  if (grounded && Math.abs(dyy) > hsp * dt * 1.15 + 0.03 && Math.abs(dyy) < 1.2) A.yo = (A.yo || 0) - (dyy - Math.sign(dyy) * hsp * dt);
  if (!grounded) A.yo = 0; A.yo = (A.yo || 0) * Math.exp(-14 * dt); A.lastY = c.y;
  A.slope = grounded && hsp > 1 ? clamp((dyy / Math.max(dt, 1e-3)) / hsp, -1, 1) : 0;
  // the glider pops open
  const gl = c.mesh.userData.glider;
  if (c.state === 'glide') { A.glideT = (A.glideT || 0) + dt; } else A.glideT = 0;
  if (gl) { const g = A.glideT, pop = g < 0.45 ? 1 - Math.pow(1 - g / 0.45, 3) * Math.cos(g / 0.45 * 7) : 1; gl.scale.set(Math.max(0.05, pop), 1, Math.max(0.05, 0.6 + pop * 0.4)); gl.rotation.z = Math.sin(time * 2.3) * 0.04; }
  if (!c.alive && !A.digi && c.deadT > 1.35) { A.digi = true; burst(c.x, c.y + 1.2, c.z, '#7fe8ff', 22, 4, 1.1, true); burst(c.x, c.y + 0.6, c.z, '#ffffff', 10, 2.5, 0.8, true); }
  if (c.alive) A.digi = false;
  const mantleNow = c.ctl === 'net' ? (c.nmantle ? { vault: (c.nsp || 0) > 6.5 } : null) : c.mantle && !c.mantle.remote ? c.mantle : c.mantle ? {} : null;
  poseSoldier(rig, { x: c.x, y: c.y + (A.yo || 0), z: c.z, yaw: A.ryaw, pitch: c.pitch || 0, dt, t: time, speed: sp, air, jumpT: A.jt, sprint: c.ctl === 'net' ? sp > 7.5 : !!c.sprint && sp > 5,
    aiming: c.ctl === 'net' ? false : !!c.aiming, fly: c.alive && (c.state === 'sky' || c.state === 'glide') ? c.state : null, dead: !c.alive, deadT: c.alive ? 0 : (c.deadT += dt), reloadU, swingK, using: c.ctl === 'net' ? c.nuse : !!c.using, scene,
    vx: A.vx, vz: A.vz, yawRate: A.yawRate || 0, flinch: A.flinch, emote: !!c.emote && hsp < 0.6 && !air, mantle: mantleNow, crouch: c.ctl === 'net' ? !!c.ncr : !!c.crouch,
    sjump: c.ctl === 'net' ? air && (c.nsp || 0) > 8 : !!c.sjump, slope: A.slope });
  if (rig.gun && (c.state === 'sky' || c.state === 'glide')) rig.gun.visible = false;
}
// the suit: motion-capture idle / walk / run blended by speed, the jump pose in the air, the weapon held out in the right hand
const _hp = new THREE.Vector3();
function syncSuit(c, dt, A, key) {
  const s = c.suit, m = c.mesh; m.visible = false;
  s.visible = true; c.holder.visible = true;
  s.position.set(c.x, c.y, c.z); s.rotation.set(0, A.ryaw, 0);
  if (!c.alive) { // fall over, then fade away
    c.deadT += dt; const k = Math.min(1, c.deadT * 2.2), e = 1 - (1 - k) * (1 - k);
    s.rotation.set(-e * 1.45, A.ryaw, 0, 'YXZ'); s.position.y = c.y + e * 0.1; c.holder.visible = false;
    s.scale.setScalar(c.deadT > 1.6 ? Math.max(0.01, 1 - (c.deadT - 1.6)) : 1);
    return;
  }
  s.scale.setScalar(1);
  const sp = Math.min(12, Math.hypot(A.vx, A.vz)), air = c.state === 'sky' || c.state === 'glide' || !c.grounded;
  const armed = key !== 'pick' && !key.startsWith('h:');
  A.jt = air ? Math.min((A.jt ?? 0) + dt, 0.35) : -1;
  poseHazmat(s, { amp: Math.min(1, sp / 7.5), crouch: 0, light: armed || c.aiming, pitch: (c.pitch || 0) * 0.7, t: time, dt, jumpT: air ? A.jt : -1 });
  s.updateMatrixWorld(true);
  if (handPos(s, _hp)) { c.holder.position.copy(_hp); c.holder.rotation.set(armed ? (c.pitch || 0) : 0, A.ryaw, 0, 'YXZ'); }
}
let _k = 1;
const R = (o, x, y, z) => { o.rotation.x += (x - o.rotation.x) * _k; o.rotation.y += (y - o.rotation.y) * _k; o.rotation.z += (z - o.rotation.z) * _k; };
function syncChar(c, dt) {
  const m = c.mesh, u = m.userData;
  const hideRig = () => { if (c.rig) { c.rig.root.visible = false; c.rig.holder.visible = false; if (c.rig.gun) c.rig.gun.visible = false; } };
  if (c.state === 'ship' || (!c.alive && c.deadT > 2.6)) { m.visible = false; hideRig(); return; }
  if (c.ctl === 'net') {
    const k = 1 - Math.exp(-14 * dt);
    c.x = lerp(c.x, c.nx, k); c.y = lerp(c.y, c.ny, k); c.z = lerp(c.z, c.nz, k); c.yaw += wrapA(c.nyaw - c.yaw) * k;
    if (Math.hypot(c.x - c.nx, c.z - c.nz) > 12) { c.x = c.nx; c.y = c.ny; c.z = c.nz; }
  }
  const cd = Math.hypot(c.x - camera.position.x, c.z - camera.position.z);
  m.visible = cd < 300 || c === player;
  if (!m.visible) { hideRig(); return; }
  m.position.set(c.x, c.y, c.z);
  const A = c.anim || (c.anim = { ph: Math.random() * 6, low: 0, lean: 0, roll: 0, land: 0, wasAir: false, flinch: 0, vx: 0, vz: 0, lx: c.x, lz: c.z, ryaw: c.yaw, hpSeen: c.hp + c.shield });
  const idt = 1 / Math.max(dt, 1e-3);
  const prevYaw = A.ryaw; A.ryaw += wrapA(c.yaw - A.ryaw) * (1 - Math.exp(-(c.ctl === 'local' ? 40 : 11) * dt)); m.rotation.y = A.ryaw;
  const yawRate = wrapA(A.ryaw - prevYaw) * idt; A.yawRate = yawRate;
  if (c.ctl === 'net') { const kv = 1 - Math.exp(-10 * dt); A.vx += (clamp((c.x - A.lx) * idt, -12, 12) - A.vx) * kv; A.vz += (clamp((c.z - A.lz) * idt, -12, 12) - A.vz) * kv; }
  else { A.vx = c.vx; A.vz = c.vz; }
  A.lx = c.x; A.lz = c.z;
  const key = c.ctl === 'net' ? c.held || 'pick' : heldKeyOf(c);
  if (key !== u.heldKey) setHeldMesh(c, key);
  u.glider.visible = c.state === 'glide' && c.alive;
  if (c.rig) { syncRig(c, dt, A, key); return; }
  if (c.suit) { syncSuit(c, dt, A, key); return; }
  const t = performance.now() / 1000;
  _k = 1 - Math.exp(-20 * dt);
  if (!c.alive) {
    c.deadT += dt; const k = Math.min(1, c.deadT * 2.4), e = 1 - (1 - k) * (1 - k);
    R(u.hips, e * 1.45, u.hips.rotation.y, 0); u.hips.position.y = lerp(0.92, 0.2, e);
    R(u.spine, -0.1, 0, 0); R(u.head, -0.3 * e, 0.4 * e, 0);
    for (let i = 0; i < 2; i++) { const s = i ? 1 : -1; R(u.legs[i], 0.4 + i * 0.2, 0, s * 0.15); R(u.knees[i], -0.5, 0, 0); R(u.arms[i], -0.5, 0, s * 1.1); R(u.elbows[i], 0.4, 0, 0); }
    m.scale.setScalar(c.deadT > 1.6 ? Math.max(0.01, 1 - (c.deadT - 1.6)) : 1);
    return;
  }
  m.scale.setScalar(1);
  const sp = Math.min(12, Math.hypot(A.vx, A.vz)), moving = sp > 0.6;
  const fx = fwdX(A.ryaw), fz = fwdZ(A.ryaw), rx = Math.cos(A.ryaw), rz = -Math.sin(A.ryaw);
  const fw = A.vx * fx + A.vz * fz, sdv = A.vx * rx + A.vz * rz;
  const hpNow = c.hp + c.shield; if (hpNow < A.hpSeen - 0.5) A.flinch = 1; A.hpSeen = hpNow; A.flinch = Math.max(0, A.flinch - dt * 5);
  const pitch = c.pitch || 0;
  if (c.state === 'sky') {
    R(u.hips, -1.2, 0, Math.sin(t * 3) * 0.08); u.hips.position.y = 0.92; R(u.spine, 0.15, 0, 0); R(u.chest, 0, 0, 0); R(u.head, 0.9, 0, 0);
    for (let i = 0; i < 2; i++) { const s = i ? 1 : -1, w = Math.sin(t * 9 + i * 2) * 0.12; R(u.arms[i], 0.2 + w, 0, s * (1.35 + w)); R(u.elbows[i], 0.35, 0, 0); R(u.legs[i], 0.15 - w, 0, s * 0.28); R(u.knees[i], -0.6, 0, 0); R(u.ankles[i], 0.4, 0, 0); }
    return;
  }
  if (c.state === 'glide') {
    R(u.hips, 0.05, 0, Math.sin(t * 1.5) * 0.05); u.hips.position.y = 0.92; R(u.spine, 0, 0, 0); R(u.chest, 0, 0, 0); R(u.head, 0.1, 0, 0);
    for (let i = 0; i < 2; i++) { const s = i ? 1 : -1, w = Math.sin(t * 2.2 + i * 2); R(u.arms[i], Math.PI - 0.15, 0, -s * 0.3); R(u.elbows[i], 0.2, 0, 0); R(u.legs[i], w * 0.2, 0, s * 0.05); R(u.knees[i], -0.35 - w * 0.15, 0, 0); R(u.ankles[i], 0.25, 0, 0); }
    return;
  }
  if (c.ctl === 'net' ? c.nmantle : c.mantle) {
    u.hips.position.y = 0.92;
    R(u.hips, 0, 0, 0); R(u.spine, -0.45, 0, 0); R(u.chest, 0.2, 0, 0); R(u.head, 0.35, 0, 0);
    for (let i = 0; i < 2; i++) { const s = i ? 1 : -1; R(u.arms[i], 2.5, 0, s * 0.2); R(u.elbows[i], 0.9, 0, 0); R(u.legs[i], i ? 0.2 : 1.2, 0, 0); R(u.knees[i], i ? -0.6 : -1.6, 0, 0); R(u.ankles[i], 0.4, 0, 0); }
    A.wasAir = true; return;
  }
  const airborne = c.ctl === 'net' ? !!c.nair : !c.grounded;
  if (A.wasAir && !airborne) A.land = 1; A.wasAir = airborne; A.land = Math.max(0, A.land - dt * 4);
  // the legs face the way you move; the chest keeps facing your aim
  let theta = moving ? Math.atan2(sdv, fw) : 0, back = false;
  if (Math.abs(theta) > 1.75) { back = true; theta -= Math.sign(theta) * Math.PI; }
  A.low += (clamp(-theta, -1, 1) - A.low) * (1 - Math.exp(-10 * dt));
  const run = sp > 6.6, emote = !!c.emote && !moving && !airborne;
  A.ph += dt * sp * (run ? 1.6 : 2.15) * (back ? -1 : 1);
  const stepN = Math.floor(A.ph / Math.PI);
  if (stepN !== A.stepN) { if (A.stepN !== undefined && moving && !airborne) footstep(c, run); A.stepN = stepN; }
  const amp = clamp(sp / 5.2, 0, 1) * (run ? 1.15 : 0.85), s1 = Math.sin(A.ph);
  const bob = moving ? Math.abs(Math.cos(A.ph)) * 0.05 * amp : Math.sin(t * 2.1) * 0.005;
  u.hips.position.y = 0.92 - bob - A.land * 0.13 + (emote ? Math.abs(Math.sin(t * 6)) * 0.05 - 0.05 : 0);
  R(u.hips, 0, A.low, s1 * 0.06 * amp + (emote ? Math.sin(t * 3) * 0.12 : 0));
  A.lean += ((run ? 0.22 : moving ? 0.07 : 0) * (back ? -0.6 : 1) + A.land * 0.25 - A.lean) * _k;
  A.roll += (clamp(yawRate * sp * 0.012, -0.25, 0.25) - A.roll) * _k;
  R(u.spine, -A.lean + A.flinch * 0.3, -A.low * 0.85, A.roll + (moving ? 0 : Math.sin(t * 1.3) * 0.015));
  R(u.chest, pitch * 0.4, -s1 * 0.12 * amp + (emote ? Math.sin(t * 3) * 0.2 : 0), 0);
  R(u.head, pitch * 0.45 + A.flinch * 0.25, 0, emote ? Math.sin(t * 6) * 0.15 : 0);
  u.chest.position.y = Math.sin(t * 2.1) * 0.006;
  for (let i = 0; i < 2; i++) {
    const ph = A.ph + (i ? Math.PI : 0), sl = Math.sin(ph), cl = Math.cos(ph);
    let lx, kx;
    if (airborne) { lx = i ? -0.15 : 0.55; kx = -(i ? 0.5 : 1.1); }
    else if (moving) { lx = sl * amp * 0.75; kx = -(0.1 + Math.max(0, cl) * 0.95 * amp + (run ? 0.25 : 0)); }
    else if (emote) { lx = 0.05; kx = -(0.15 + Math.abs(Math.sin(t * 6)) * 0.3); }
    else { lx = 0.02; kx = -0.06; }
    lx += A.land * 0.35; kx -= A.land * 0.7;
    R(u.legs[i], lx, 0, (i ? 1 : -1) * (emote ? 0.12 : 0.03)); R(u.knees[i], kx, 0, 0); R(u.ankles[i], -(lx + kx) * 0.55, 0, 0);
  }
  const elbowBase = run ? 1.2 : moving ? 0.35 : 0.15, gun = key !== 'pick' && !key.startsWith('h:');
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1, sl = Math.sin(A.ph + (i ? Math.PI : 0));
    if (emote) { R(u.arms[i], Math.PI * 0.85 + Math.sin(t * 6 + i * Math.PI) * 0.4, 0, -s * 0.35); R(u.elbows[i], 0.6, 0, 0); continue; }
    R(u.arms[i], airborne ? -0.3 : -sl * amp * 0.75 + (moving ? 0 : Math.sin(t * 2.1 + i) * 0.02), 0, s * (airborne ? 0.7 : 0.1));
    R(u.elbows[i], airborne ? 0.6 : elbowBase + Math.max(0, -sl) * 0.3 * amp, 0, 0);
  }
  if (emote) { R(u.hold, 0, 0, 0); return; }
  const usingNow = c.ctl === 'net' ? c.nuse : !!c.using, swingNow = c.ctl === 'net' ? c.nswing : c.swingT > 0;
  if (gun) {
    const sprinting = run && !c.aiming && (c.ctl === 'net' || c.sprint);
    if (sprinting) { R(u.arms[1], 0.55, 0, -0.25); R(u.elbows[1], 1.1, 0, 0); R(u.arms[0], 0.75, 0, 0.55); R(u.elbows[0], 1.2, 0, 0); R(u.hold, -0.75, 0, 0); }
    else {
      const kick = Math.min(0.3, (c.recoil || 0) * 4);
      R(u.arms[1], Math.PI / 2 + pitch * 0.6 - kick, 0, -0.32); R(u.elbows[1], 0.12 + kick, 0, 0);
      R(u.arms[0], Math.PI / 2 + pitch * 0.6 - 0.05 - kick, 0, 0.78); R(u.elbows[0], 0.55, 0, 0);
      R(u.hold, pitch * 0.6 - kick * 0.6, 0, 0);
    }
  } else if (key === 'pick') {
    if (swingNow) {
      const k = c.ctl === 'net' ? (t / 0.45) % 1 : 1 - c.swingT / 0.45, e = Math.min(1, k * 1.7);
      u.arms[1].rotation.set(lerp(2.7, -0.3, e), 0, -0.1); u.elbows[1].rotation.x = lerp(0.9, 0.2, e);
      u.chest.rotation.y = lerp(-0.35, 0.35, e);
    } else { R(u.arms[1], 0.3 - Math.sin(A.ph) * amp * 0.3, 0, 0.05); R(u.elbows[1], 0.6, 0, 0); }
  } else {
    R(u.arms[1], usingNow ? 1.3 : 0.6, 0, -0.2); R(u.elbows[1], usingNow ? 1.25 : 0.5, 0, 0);
    if (usingNow) { R(u.arms[0], 1.1, 0, 0.35); R(u.elbows[0], 1.0, 0, 0); }
  }
}
function syncWorld(dt) {
  const t = performance.now() / 1000;
  for (const c of chars) syncChar(c, dt);
  for (const l of loot) {
    const d = Math.hypot(l.x - camera.position.x, l.z - camera.position.z); l.mesh.visible = d < 90;
    if (l.mesh.visible) { const inner = l.mesh.userData.inner; inner.rotation.y = t * 1.2 + l.t; inner.position.y = 0.45 + Math.sin(t * 2 + l.t) * 0.08; }
  }
  for (const ch of chests) {
    ch.mesh.visible = Math.hypot(ch.x - camera.position.x, ch.z - camera.position.z) < 140;
    const lid = ch.mesh.userData.lid; lid.rotation.x = lerp(lid.rotation.x, ch.open ? 1.9 : 0, Math.min(1, dt * 8));
    if (!ch.open && ch.mesh.visible && Math.random() < dt * 2) burst(ch.x + rand(-0.5, 0.5), ch.y + 0.8, ch.z + rand(-0.4, 0.4), ch.rare ? '#7fd6ff' : '#ffd84a', ch.rare ? 2 : 1, 0.6, 0.6, true);
  }
  shipObj.visible = ship.active;
  if (ship.active) { shipObj.position.set(ship.x, ship.y, ship.z); shipObj.rotation.y = yawTo(ship.dx, ship.dz); shipObj.userData.prop.rotation.z += dt * 12; }
  stormMesh.visible = phase === 'play';
  stormTex.offset.x += dt * 0.012; stormTex.offset.y -= dt * 0.06;
  stormMesh.position.set(storm.cx, -5, storm.cz); stormMesh.scale.set(Math.max(0.1, storm.r), 320, Math.max(0.1, storm.r));
  const outside = player && player.alive && player.state !== 'ship' && Math.hypot(player.x - storm.cx, player.z - storm.cz) > storm.r;
  scene.fog.color.lerp(outside ? STORM_FOG : FOG, Math.min(1, dt * 3)); scene.background.lerp(outside ? STORM_FOG : SKY, Math.min(1, dt * 3));
  scene.fog.far = lerp(scene.fog.far, outside ? 120 : 560, Math.min(1, dt * 3));
  const wk = player && player.alive ? player.weak : null;
  const wkGone = wk && wk.ref && (wk.kind === 'piece' ? !pieces.has(wk.ref.key) : !wk.ref.alive);
  if (wk && (wkGone || (wk.t !== undefined && time - wk.t > 10))) player.weak = null;
  weakMesh.visible = !!(player && player.weak) && player.slot < 0;
  if (weakMesh.visible) {
    const w = player.weak; weakMesh.position.set(w.x + w.nx * 0.05, w.y + w.ny * 0.05, w.z + w.nz * 0.05);
    weakMesh.lookAt(w.x + w.nx, w.y + w.ny, w.z + w.nz); weakMesh.scale.setScalar(1 + Math.sin(performance.now() / 120) * 0.12);
  }
  updateEdit();
  for (const type of Object.keys(ghosts)) ghosts[type].visible = false;
  if (ghostT && player && player.alive) {
    const g = ghosts[ghostT.type]; pieceXform(ghostT.type, ghostT.i, ghostT.j, ghostT.k, ghostT.dir, g.position, g.rotation);
    g.material.color.set(ghostOk ? 0x58c8ff : 0xff5050); g.visible = true;
  }
}

/* ================= HUD ================= */
const ICONS = {
  pistol: [[-0.2, -0.12, 0.4, 0.12], [-0.18, 0, 0.12, 0.22]],
  smg: [[-0.32, -0.1, 0.6, 0.14], [-0.05, 0.04, 0.1, 0.22], [-0.3, 0.04, 0.1, 0.14]],
  shotgun: [[-0.45, -0.08, 0.9, 0.1], [-0.1, 0.02, 0.25, 0.08], [-0.45, 0, 0.15, 0.14]],
  ar: [[-0.45, -0.09, 0.85, 0.13], [-0.05, 0.04, 0.1, 0.22], [-0.45, 0.02, 0.16, 0.14], [0.05, -0.15, 0.15, 0.06]],
  sniper: [[-0.48, -0.06, 0.96, 0.1], [-0.1, -0.17, 0.3, 0.08], [-0.48, 0.02, 0.18, 0.14], [0, 0.04, 0.08, 0.18]],
  rocket: [[-0.45, -0.1, 0.9, 0.2], [-0.05, 0.1, 0.08, 0.16]],
};
const GUN_ICONS = new Map(); let iconR = null, iconScene = null, iconCam = null;
function gunIcon(id, rarity) { // side view of the real gun model, barrel to the right, lit like a product shot
  const key = id + ':' + rarity; if (GUN_ICONS.has(key)) return GUN_ICONS.get(key);
  let out = null;
  try {
    const W = 256, H = 128;
    if (!iconR) {
      iconR = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true }); iconR.setSize(W, H, false); iconR.setClearColor(0x000000, 0);
      iconR.toneMapping = THREE.ACESFilmicToneMapping; iconR.toneMappingExposure = 1.15;
      iconScene = new THREE.Scene(); iconScene.add(new THREE.HemisphereLight(0xffffff, 0x404858, 1.6));
      const key1 = new THREE.DirectionalLight(0xffffff, 2.4); key1.position.set(3, 4, 2); iconScene.add(key1);
      const rim = new THREE.DirectionalLight(0x9fc8ff, 1.4); rim.position.set(-2, 1, -3); iconScene.add(rim);
      iconCam = new THREE.OrthographicCamera(-1, 1, 0.5, -0.5, 0.01, 20);
    }
    const m = weaponMesh(id, rarity); iconScene.add(m);
    m.rotation.set(0.08, 0, 0.06); m.updateMatrixWorld(true);
    iconCam.position.set(5, 0, 0); iconCam.lookAt(0, 0, 0); iconCam.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(m), sz = b.getSize(new THREE.Vector3()), half = Math.max(sz.z / 2, sz.y) * 1.08;
    iconCam.left = -half; iconCam.right = half; iconCam.top = half / 2; iconCam.bottom = -half / 2; iconCam.updateProjectionMatrix();
    iconR.render(iconScene, iconCam); iconScene.remove(m);
    out = document.createElement('canvas'); out.width = W; out.height = H; out.getContext('2d').drawImage(iconR.domElement, 0, 0);
  } catch (e) { out = null; }
  GUN_ICONS.set(key, out); return out;
}
function drawIcon(g, it, x, y, s) {
  g.save(); g.translate(x, y);
  if (!it) {
    g.strokeStyle = '#d8b48a'; g.lineWidth = s * 0.07; g.beginPath(); g.moveTo(-s * 0.25, s * 0.3); g.lineTo(s * 0.2, -s * 0.25); g.stroke();
    g.strokeStyle = '#e8eef6'; g.lineWidth = s * 0.09; g.beginPath(); g.arc(s * 0.2, -s * 0.05, s * 0.3, -2.6, -1.0); g.stroke();
  } else if (it.kind === 'weapon') { const ic = gunIcon(it.id, it.rarity); if (ic) g.drawImage(ic, -s * 0.62, -s * 0.31, s * 1.24, s * 0.62); else { g.fillStyle = '#eef3f8'; for (const [a, b, w, h] of ICONS[it.id] || []) g.fillRect(a * s, b * s, w * s, h * s); } }
  else if (it.id === 'bandage') { g.fillStyle = '#f4f1ea'; g.fillRect(-s * 0.25, -s * 0.12, s * 0.5, s * 0.24); g.fillStyle = '#d63031'; g.fillRect(-s * 0.05, -s * 0.12, s * 0.1, s * 0.24); }
  else if (it.id === 'medkit') { g.fillStyle = '#d63031'; g.fillRect(-s * 0.28, -s * 0.2, s * 0.56, s * 0.4); g.fillStyle = '#fff'; g.fillRect(-s * 0.05, -s * 0.15, s * 0.1, s * 0.3); g.fillRect(-s * 0.15, -s * 0.05, s * 0.3, s * 0.1); }
  else { const w = it.id === 'can' ? 0.3 : 0.18, h = it.id === 'can' ? 0.48 : 0.36; g.fillStyle = '#3fa9ff'; g.fillRect(-s * w / 2, -s * h / 2, s * w, s * h); g.fillStyle = '#bfe3ff'; g.fillRect(-s * w / 2, -s * 0.05, s * w, s * 0.06); }
  g.restore();
}
const fmtT = (t) => { t = Math.max(0, Math.ceil(t)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
function txt(g, s, x, y, size, color = '#fff', align = 'left', weight = 800) {
  g.font = `${weight} ${size}px system-ui, Segoe UI, sans-serif`; g.textAlign = align; g.textBaseline = 'middle';
  g.lineWidth = Math.max(2, size / 6); g.strokeStyle = 'rgba(0,0,0,.55)'; g.strokeText(s, x, y); g.fillStyle = color; g.fillText(s, x, y);
}
const _p = new THREE.Vector3();
function drawHUD() {
  const g = hctx, W = hud.width, H = hud.height;
  g.clearRect(0, 0, W, H);
  if (save.showFps) txt(g, Math.round(fpsS) + ' FPS', W / 2, 18, 13, fpsS > 45 ? '#7dff7d' : fpsS > 25 ? '#ffe066' : '#ff7070', 'center', 800);
  if (phase !== 'play' || !player) return;
  const c = player;
  if (c.alive && c.state !== 'ship' && Math.hypot(c.x - storm.cx, c.z - storm.cz) > storm.r) { g.fillStyle = 'rgba(120,60,255,.18)'; g.fillRect(0, 0, W, H); }
  const scoped = c.alive && c.aiming && holdingWeapon(c) && c.inv[c.slot].id === 'sniper';
  const cx = W / 2, cy = H / 2;
  if (scoped) {
    const R = Math.min(W, H) * 0.42; g.fillStyle = '#000'; g.beginPath(); g.rect(0, 0, W, H); g.arc(cx, cy, R, 0, Math.PI * 2, true); g.fill();
    // the lens: a dark rim, thick outer posts, a fine centre cross with range dots
    const rim = g.createRadialGradient(cx, cy, R * 0.82, cx, cy, R); rim.addColorStop(0, 'rgba(0,0,0,0)'); rim.addColorStop(1, 'rgba(0,0,0,.75)');
    g.fillStyle = rim; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(0,0,0,.9)'; const pw = 6, inner = R * 0.34;
    g.fillRect(cx - R, cy - pw / 2, R - inner, pw); g.fillRect(cx + inner, cy - pw / 2, R - inner, pw); g.fillRect(cx - pw / 2, cy + inner, pw, R - inner); g.fillRect(cx - pw / 2, cy - R, pw, R - inner);
    g.strokeStyle = 'rgba(0,0,0,.9)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(cx - inner, cy); g.lineTo(cx + inner, cy); g.moveTo(cx, cy - inner); g.lineTo(cx, cy + inner); g.stroke();
    g.fillStyle = 'rgba(0,0,0,.9)'; for (let k = 1; k <= 4; k++) { const o = inner * k / 5; for (const [dx, dy] of [[o, 0], [-o, 0], [0, o], [0, -o]]) { g.beginPath(); g.arc(cx + dx, cy + dy, 2.2, 0, 7); g.fill(); } }
    g.fillStyle = '#ff3b30'; g.beginPath(); g.arc(cx, cy, 1.8, 0, 7); g.fill();
  } else if (c.alive && c.state === 'ground') {
    if (buildMode) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(cx - 6, cy - 6, 12, 12); }
    else {
      const it = c.slot >= 0 ? c.inv[c.slot] : null;
      const sp = it && it.kind === 'weapon' ? WEAPONS[it.id].spread * (c.aiming ? 0.5 : 1) * (Math.hypot(c.vx, c.vz) > 1 ? 1.35 : 1) * (c.grounded ? 1 : 1.6) : 0.01;
      const gap = 5 + sp * 420, ads = c.aiming && it && it.kind === 'weapon' ? ADS[it.id] : null;
      if (ads) drawSight(g, cx, cy, ads.ret, gap);
      else {
        g.strokeStyle = '#fff'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(cx - gap - 8, cy); g.lineTo(cx - gap, cy); g.moveTo(cx + gap, cy); g.lineTo(cx + gap + 8, cy); g.moveTo(cx, cy - gap - 8); g.lineTo(cx, cy - gap); g.moveTo(cx, cy + gap); g.lineTo(cx, cy + gap + 8); g.stroke();
        g.fillStyle = '#fff'; g.fillRect(cx - 1, cy - 1, 2, 2);
      }
    }
  }
  if (hitMark.t > 0) { g.strokeStyle = hitMark.head ? '#ffd23f' : '#ffffff'; g.lineWidth = 2.5; const a = 7, b = 14; g.beginPath(); for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { g.moveTo(cx + sx * a, cy + sy * a); g.lineTo(cx + sx * b, cy + sy * b); } g.stroke(); }
  for (const h of hurtDirs) {
    const rel = wrapA(yawTo(h.x - c.x, h.z - c.z) - c.yaw), th = -Math.PI / 2 - rel;
    g.strokeStyle = `rgba(255,50,50,${Math.min(1, h.t)})`; g.lineWidth = 7; g.beginPath(); g.arc(cx, cy, 80, th - 0.35, th + 0.35); g.stroke();
  }
  for (const d of dmgNums) {
    _p.set(d.x, d.y + (0.9 - d.t) * 0.8, d.z).project(camera); if (_p.z > 1) continue;
    txt(g, String(d.n), (_p.x * 0.5 + 0.5) * W, (-_p.y * 0.5 + 0.5) * H, d.kind === 2 ? 26 : 21, d.kind === 2 ? '#ffd23f' : d.kind === 1 ? '#6cc4ff' : '#ffffff', 'center', 900);
  }
  const busy = c.using ? [c.using.max - c.using.t, c.using.max, HEALS[c.inv[c.using.slot]?.id]?.name || ''] : c.reloadT > 0 ? [c.reloadMax - c.reloadT, c.reloadMax, 'Reloading'] : null;
  if (busy && c.alive) { g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = 5; g.beginPath(); g.arc(cx, cy, 26, 0, 7); g.stroke(); g.strokeStyle = '#fff'; g.beginPath(); g.arc(cx, cy, 26, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(busy[0] / busy[1], 0, 1)); g.stroke(); txt(g, busy[2], cx, cy + 46, 15, '#fff', 'center'); }
  if (c.alive && c.state === 'ground' && !c.mantle && (keys.KeyW || !c.grounded)) {
    const L = findLedge(c, fwdX(c.yaw), fwdZ(c.yaw));
    if (L) { g.fillStyle = 'rgba(10,14,30,.6)'; g.fillRect(cx - 120, cy + 70, 240, 30); txt(g, 'SPACE  Climb up', cx, cy + 85, 16, '#8fe0ff', 'center'); }
  }
  if (c.alive && c.state === 'ground' && !buildMode) {
    const it = nearestInteract(c);
    if (it) { const label = it.kind === 'chest' ? (it.ref.rare ? 'Open rare chest' : 'Open chest') : 'Pick up ' + itemLabel(it.ref.item); const col = it.kind === 'chest' ? (it.ref.rare ? '#5ec8ff' : '#ffd84a') : itemColor(it.ref.item); g.fillStyle = 'rgba(10,14,30,.6)'; g.fillRect(cx + 40, cy + 30, 30, 30); txt(g, 'E', cx + 55, cy + 45, 18, '#fff', 'center'); txt(g, label, cx + 80, cy + 45, 17, col); }
  }
  // health and shield
  const bx0 = 22, by0 = H - 92;
  g.fillStyle = 'rgba(10,14,30,.55)'; g.fillRect(bx0 - 8, by0 - 10, 300, 78);
  g.fillStyle = 'rgba(255,255,255,.15)'; g.fillRect(bx0, by0, 240, 18); g.fillRect(bx0, by0 + 30, 240, 22);
  g.fillStyle = '#3fa9ff'; g.fillRect(bx0, by0, 240 * c.shield / 100, 18);
  g.fillStyle = c.hp < 30 ? '#ff4d4d' : '#5fe35f'; g.fillRect(bx0, by0 + 30, 240 * Math.max(0, c.hp) / 100, 22);
  txt(g, String(Math.ceil(c.shield)), bx0 + 252, by0 + 9, 16, '#9fd6ff'); txt(g, String(Math.max(0, Math.ceil(c.hp))), bx0 + 252, by0 + 41, 18, '#c8ffc8');
  // hotbar
  const slots = [null, ...c.inv], sw0 = 62, gap = 8, total = slots.length * sw0 + (slots.length - 1) * gap, hx = W / 2 - total / 2, hy = H - 86;
  slots.forEach((it, i) => {
    const sel = (i === 0 && c.slot < 0) || i - 1 === c.slot, x = hx + i * (sw0 + gap), y = sel ? hy - 8 : hy;
    g.fillStyle = it ? `${itemColor(it)}44` : 'rgba(10,14,30,.55)'; if (i === 0) g.fillStyle = 'rgba(255,170,60,.25)';
    g.fillRect(x, y, sw0, sw0); g.strokeStyle = sel ? '#ffffff' : it ? itemColor(it) : 'rgba(255,255,255,.25)'; g.lineWidth = sel ? 3 : 2; g.strokeRect(x, y, sw0, sw0);
    if (i === 0 || it) drawIcon(g, it, x + sw0 / 2, y + sw0 / 2, sw0 * 0.85);
    txt(g, String(i + 1), x + 8, y + 10, 12, '#ddd');
    if (it && it.kind === 'weapon') txt(g, String(it.mag), x + sw0 - 6, y + sw0 - 10, 13, '#fff', 'right');
    if (it && it.kind === 'heal') txt(g, 'x' + it.count, x + sw0 - 6, y + sw0 - 10, 13, '#fff', 'right');
  });
  const cur = c.slot >= 0 ? c.inv[c.slot] : null;
  if (cur) {
    txt(g, itemLabel(cur), W / 2, hy - 42, 17, itemColor(cur), 'center');
    if (cur.kind === 'weapon') txt(g, `${cur.mag} / ${c.ammo[WEAPONS[cur.id].ammo]}`, W / 2, hy - 20, 15, '#fff', 'center');
  } else txt(g, 'Pickaxe: click trees, rocks, cars and walls for materials', W / 2, hy - 20, 14, '#ddd', 'center', 600);
  if (buildMode) txt(g, `BUILD: ${buildMode.toUpperCase()}  ·  ${MATS[buildMat].name} (G to switch)  ·  10 per piece`, W / 2, hy - 64, 16, '#8fe0ff', 'center');
  // materials and ammo
  const mx0 = W - 250, my0 = H - 92;
  MAT_KEYS.forEach((k, i) => {
    const x = mx0 + i * 78; g.fillStyle = 'rgba(10,14,30,.55)'; g.fillRect(x, my0, 70, 40);
    g.strokeStyle = buildMode && buildMat === k ? '#8fe0ff' : 'rgba(255,255,255,.2)'; g.lineWidth = 2; g.strokeRect(x, my0, 70, 40);
    g.fillStyle = MATS[k].color; g.fillRect(x + 8, my0 + 10, 18, 20); txt(g, String(c.mats[k]), x + 62, my0 + 20, 16, '#fff', 'right');
  });
  txt(g, Object.keys(AMMO).map((k) => `${AMMO[k].name.split(' ')[0]} ${c.ammo[k]}`).join('  '), W - 22, my0 + 58, 12, '#cfd6e0', 'right', 600);
  drawMinimap(g, W - 118, 118, 96);
  txt(g, `👤 ${NET.role === 'guest' ? NET.alive : aliveCount()}   💀 ${c.kills}`, W - 118, 236, 17, '#fff', 'center');
  const sm = storm.mode === 'final' ? 'Final circle' : storm.mode === 'wait' ? `Storm moves in ${fmtT(storm.t)}` : `Storm closing ${fmtT(storm.t)}`;
  txt(g, sm, W - 118, 260, 14, '#d7c2ff', 'center', 700);
  killFeed.forEach((k, i) => txt(g, k.text, 20, 26 + i * 22, 14, `rgba(255,255,255,${Math.min(1, k.t)})`, 'left', 700));
  if (notice.t > 0) txt(g, notice.text, W / 2, 120, 22, `rgba(255,255,255,${Math.min(1, notice.t * 2)})`, 'center');
  if (c.state === 'ship') {
    txt(g, ship.prog > 0.03 ? 'Press SPACE to jump' : 'Get ready…', W / 2, H * 0.3, 34, '#ffd84a', 'center', 900);
    txt(g, 'Tip: jump over a town to land near chests', W / 2, H * 0.3 + 36, 15, '#fff', 'center', 600);
  } else if (c.state === 'sky' || c.state === 'glide') {
    const alt = Math.max(0, Math.round(c.y - groundAt(c.x, c.z, c.y)));
    txt(g, `Altitude ${alt} m${c.state === 'sky' ? '  ·  SPACE opens your glider' : ''}`, W / 2, H * 0.22, 20, '#fff', 'center');
  }
  if (!locked && phase === 'play' && !paused && c.alive) txt(g, 'Click the game to aim with your mouse', W / 2, 160, 16, '#ffe9a0', 'center', 700);
  if (c.alive && c.state === 'ground' && !mapOpen) drawDurability(g, W, H);
  if (mapOpen) drawBigMap(g, W, H);
}
/* ---------- durability meter for whatever build or natural object you aim at ---------- */
const meter = { ref: null, kind: null, t: 0, shown: 0, trail: 1, trailRef: null, delay: 0, lastHp: 0, shake: 0, critT: 0, smooth: 1 };
// the sight each gun shows while aiming (gap: how far the shots can stray, in pixels)
function drawSight(g, cx, cy, kind, gap) {
  g.save(); g.lineCap = 'round';
  const outline = (draw, col, w) => { g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = w + 2; draw(); g.stroke(); g.strokeStyle = col; g.lineWidth = w; draw(); g.stroke(); };
  if (kind === 'dot') { // pistol: a tight cross with a dot
    outline(() => { g.beginPath(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.moveTo(cx + dx * (gap * 0.6 + 3), cy + dy * (gap * 0.6 + 3)); g.lineTo(cx + dx * (gap * 0.6 + 8), cy + dy * (gap * 0.6 + 8)); } }, '#fff', 2);
    g.fillStyle = '#fff'; g.beginPath(); g.arc(cx, cy, 2.2, 0, 7); g.fill();
  } else if (kind === 'holo') { // SMG: a holographic circle with a centre dot
    outline(() => { g.beginPath(); g.arc(cx, cy, Math.max(12, gap), 0, 7); }, 'rgba(120,255,170,.95)', 1.6);
    g.fillStyle = 'rgba(120,255,170,1)'; g.beginPath(); g.arc(cx, cy, 2, 0, 7); g.fill();
  } else if (kind === 'ring') { // shotgun: a wide ring showing the pellet spread, with four brackets
    const r = Math.max(20, gap);
    outline(() => { g.beginPath(); g.arc(cx, cy, r, 0, 7); }, 'rgba(255,255,255,.9)', 1.5);
    outline(() => { g.beginPath(); for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 4; g.moveTo(cx + Math.cos(a) * (r + 4), cy + Math.sin(a) * (r + 4)); g.lineTo(cx + Math.cos(a) * (r + 11), cy + Math.sin(a) * (r + 11)); } }, '#fff', 2);
    g.fillStyle = '#fff'; g.fillRect(cx - 1, cy - 1, 2, 2);
  } else if (kind === 'red') { // assault rifle: a red dot in a reflex sight's frame
    const r = 26; g.fillStyle = 'rgba(160,200,255,.07)'; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
    outline(() => { g.beginPath(); g.arc(cx, cy, r, 0, 7); }, 'rgba(30,34,40,.8)', 3);
    const glow = g.createRadialGradient(cx, cy, 0, cx, cy, 8); glow.addColorStop(0, 'rgba(255,60,50,.9)'); glow.addColorStop(1, 'rgba(255,60,50,0)');
    g.fillStyle = glow; g.beginPath(); g.arc(cx, cy, 8, 0, 7); g.fill(); g.fillStyle = '#ff2a20'; g.beginPath(); g.arc(cx, cy, 2.4, 0, 7); g.fill();
  } else if (kind === 'rocket') { // rocket launcher: a box with range marks for the drop
    outline(() => { g.beginPath(); const s = 18; g.moveTo(cx - s, cy - s + 6); g.lineTo(cx - s, cy - s); g.lineTo(cx - s + 6, cy - s); g.moveTo(cx + s - 6, cy - s); g.lineTo(cx + s, cy - s); g.lineTo(cx + s, cy - s + 6); g.moveTo(cx - s, cy + s - 6); g.lineTo(cx - s, cy + s); g.lineTo(cx - s + 6, cy + s); g.moveTo(cx + s - 6, cy + s); g.lineTo(cx + s, cy + s); g.lineTo(cx + s, cy + s - 6); }, '#ffd23f', 2);
    outline(() => { g.beginPath(); for (let k = 1; k <= 3; k++) { const y = cy + 18 + k * 9, w = 10 - k * 2; g.moveTo(cx - w, y); g.lineTo(cx + w, y); } }, '#ffd23f', 1.5);
    g.fillStyle = '#ffd23f'; g.beginPath(); g.arc(cx, cy, 2, 0, 7); g.fill();
  }
  g.restore();
}
const PROP_NAMES = { tree: 'Tree', rock: 'Rock', car: 'Car', lamp: 'Street lamp', house: 'House' };
function drawDurability(g, W, H) {
  const ar = aimRay(), r = rayCast(ar.o, ar.d, 60, { noChars: true });
  const dt = 1 / 60;
  meter.critT -= dt;
  if (r.hit && (r.hit.kind === 'piece' || r.hit.kind === 'prop')) { meter.ref = r.hit.ref; meter.kind = r.hit.kind; meter.t = 1.2; }
  else meter.t -= dt;
  const ref = meter.ref;
  const gone = !ref || (meter.kind === 'piece' ? !pieces.has(ref.key) : !ref.alive);
  if (gone || meter.t <= 0) { meter.shown = Math.max(0, meter.shown - 0.12); if (gone) meter.ref = null; return; }
  meter.shown = Math.min(1, meter.shown + 0.2);
  let x, y, z, name, hp, max, matCol, sub;
  if (meter.kind === 'piece') {
    x = (ref.min[0] + ref.mx[0]) / 2; y = Math.min(ref.mx[1], ref.min[1] + 2.6); z = (ref.min[2] + ref.mx[2]) / 2;
    name = MATS[ref.mat].name + ' ' + { wall: 'wall', floor: 'floor', ramp: 'ramp' }[ref.type]; hp = ref.hp; max = ref.max; matCol = MATS[ref.mat].color;
    sub = ref.buildLeft > 0 && hp < max ? 'building…' : ref.mat === 'metal' ? 'toughest' : ref.mat === 'brick' ? 'sturdy' : 'quick to build';
  } else {
    x = ref.x; z = ref.z; y = ref.kind === 'tree' ? Math.min(ref.y + 3.2 * ref.s, player.y + 2.4) : ref.kind === 'lamp' ? Math.min(4.6, player.y + 2.4) : ref.kind === 'house' ? Math.min(ref.mx[1], player.y + 2.4) : ref.top + 0.6;
    name = PROP_NAMES[ref.kind]; hp = ref.hp; max = ref.max; matCol = MATS[ref.gives].color; sub = `+${ref.gain} ${MATS[ref.gives].name.toLowerCase()} per hit`;
  }
  const f = clamp(hp / max, 0, 1);
  if (meter.trailRef !== ref) { meter.trailRef = ref; meter.trail = f; meter.smooth = f; meter.lastHp = hp; }
  if (hp < meter.lastHp - 0.5) { meter.shake = 1; meter.delay = 0.35; }
  meter.lastHp = hp;
  meter.smooth += (f - meter.smooth) * 0.35;
  if (meter.trail < f) meter.trail = f;
  else if ((meter.delay -= dt) <= 0) meter.trail += (f - meter.trail) * 0.08;
  meter.shake = Math.max(0, meter.shake - dt * 5);
  _p.set(x, y, z).project(camera); if (_p.z > 1) return;
  const sh = meter.shake * 4, sx = (_p.x * 0.5 + 0.5) * W + rand(-sh, sh), sy = (-_p.y * 0.5 + 0.5) * H + rand(-sh, sh);
  const bw = 160, bh = 13, a = meter.shown, L = sx - bw / 2;
  g.save(); g.globalAlpha = a;
  g.fillStyle = 'rgba(8,10,24,.72)'; g.beginPath(); g.roundRect(L - 32, sy - 33, bw + 64, 56, 10); g.fill();
  g.fillStyle = matCol; g.beginPath(); g.roundRect(L - 24, sy - 3, 16, 16, 3); g.fill();
  g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(L, sy - 2, bw, bh);
  g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(L + bw * meter.smooth, sy - 2, bw * Math.max(0, meter.trail - meter.smooth), bh);
  const col = meter.smooth > 0.6 ? ['#7dff7d', '#3cc43c'] : meter.smooth > 0.3 ? ['#ffe066', '#e0a800'] : ['#ff7070', '#d42c2c'];
  const gr = g.createLinearGradient(0, sy - 2, 0, sy - 2 + bh); gr.addColorStop(0, col[0]); gr.addColorStop(1, col[1]);
  g.fillStyle = gr; g.fillRect(L, sy - 2, bw * meter.smooth, bh);
  if (meter.kind === 'piece' && ref.buildLeft > 0 && hp < max) { g.fillStyle = `rgba(120,200,255,${0.4 + 0.3 * Math.sin(performance.now() / 90)})`; g.fillRect(L + bw * meter.smooth, sy - 2, Math.min(bw * (1 - meter.smooth), 8), bh); }
  g.fillStyle = 'rgba(0,0,0,.35)'; for (let k = 1; k < 10; k++) g.fillRect(L + (bw * k) / 10, sy - 2, 1, bh);
  g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 1.5; g.strokeRect(L, sy - 2, bw, bh);
  txt(g, name, L - 24, sy - 19, 14, '#fff', 'left', 800);
  txt(g, sub, L + bw + 24, sy - 19, 11, '#b9c3d6', 'right', 600);
  txt(g, `${Math.max(0, Math.ceil(hp))} / ${max}`, L + bw + 24, sy + 15, 11, '#fff', 'right', 800);
  txt(g, Math.round(f * 100) + '%', L + bw / 2, sy + 4.5, 11, '#fff', 'center', 900);
  if (meter.critT > 0) txt(g, 'WEAK SPOT ×2', sx, sy - 48 - (0.8 - meter.critT) * 20, 18, `rgba(94,240,255,${Math.min(1, meter.critT * 2)})`, 'center', 900);
  g.restore();
}
function drawMinimap(g, x, y, R) {
  const c = player, rng = 120, k = R / rng, hs = rng * mScale;
  g.save(); g.beginPath(); g.arc(x, y, R, 0, 7); g.clip();
  g.drawImage(mapCanvas, w2m(c.x) - hs, w2m(c.z) - hs, hs * 2, hs * 2, x - R, y - R, R * 2, R * 2);
  const sx = (wx) => x + (wx - c.x) * k, sy = (wz) => y + (wz - c.z) * k;
  g.fillStyle = 'rgba(130,70,255,.4)'; g.beginPath(); g.rect(x - R, y - R, R * 2, R * 2); g.arc(sx(storm.cx), sy(storm.cz), storm.r * k, 0, Math.PI * 2, true); g.fill();
  g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(sx(storm.tx), sy(storm.tz), storm.tr * k, 0, 7); g.stroke();
  const fx = fwdX(c.yaw), fz = fwdZ(c.yaw);
  g.fillStyle = '#ffd84a'; g.beginPath(); g.moveTo(x + fx * 9, y + fz * 9); g.lineTo(x - fx * 6 + fz * 6, y - fz * 6 - fx * 6); g.lineTo(x - fx * 6 - fz * 6, y - fz * 6 + fx * 6); g.closePath(); g.fill();
  g.restore();
  g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, R, 0, 7); g.stroke();
}
function drawBigMap(g, W, H) {
  const S = Math.min(W, H) * 0.84, x0 = (W - S) / 2, y0 = (H - S) / 2, k = S / (2 * WORLD);
  g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(0, 0, W, H);
  g.drawImage(mapCanvas, x0, y0, S, S);
  const sx = (v) => x0 + (v + WORLD) * k, sy = (v) => y0 + (v + WORLD) * k;
  g.save(); g.beginPath(); g.rect(x0, y0, S, S); g.clip();
  g.fillStyle = 'rgba(130,70,255,.4)'; g.beginPath(); g.rect(x0, y0, S, S); g.arc(sx(storm.cx), sy(storm.cz), storm.r * k, 0, Math.PI * 2, true); g.fill();
  g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(sx(storm.tx), sy(storm.tz), storm.tr * k, 0, 7); g.stroke();
  if (ship.active) { g.strokeStyle = 'rgba(255,216,74,.8)'; g.setLineDash([8, 6]); g.beginPath(); g.moveTo(sx(ship.sx), sy(ship.sz)); g.lineTo(sx(ship.ex), sy(ship.ez)); g.stroke(); g.setLineDash([]); g.fillStyle = '#ffd84a'; g.beginPath(); g.arc(sx(ship.x), sy(ship.z), 6, 0, 7); g.fill(); }
  g.restore();
  for (const P of POIS) txt(g, P.name, sx(P.x), sy(P.z), 14, '#fff', 'center');
  const c = player, px = sx(c.x), py = sy(c.z), fx = fwdX(c.yaw), fz = fwdZ(c.yaw);
  g.fillStyle = '#ffd84a'; g.strokeStyle = '#000'; g.lineWidth = 2; g.beginPath(); g.moveTo(px + fx * 11, py + fz * 11); g.lineTo(px - fx * 7 + fz * 7, py - fz * 7 - fx * 7); g.lineTo(px - fx * 7 - fz * 7, py - fz * 7 + fx * 7); g.closePath(); g.fill(); g.stroke();
  txt(g, 'M to close', W / 2, y0 + S + 18, 14, '#ddd', 'center', 600);
}

/* ================= match flow ================= */
let phase = 'menu', paused = false, time = 0, matchOver = false, endShown = false;
const isSim = () => NET.role !== 'guest';
function buildRoster() {
  const total = COUNTS[save.count] || 30;
  const roster = [{ id: 0, name: save.name || 'Player', look: OUTFITS[save.outfit], human: true }];
  for (const p of NET.peers) roster.push({ id: p.id, name: p.name, look: p.look, human: true });
  const names = [...BOT_NAMES].sort(() => Math.random() - 0.5); let nid = 100;
  while (roster.length < total) roster.push({ id: nid++, name: names[(nid - 101) % names.length], look: randLook(), human: false });
  return roster;
}
function startMatch(seed, roster, shipP) {
  matchMode = NET.role === 'off' && pendingMode ? pendingMode : 'solo'; pendingMode = null;
  resetWorld(seed);
  for (const r of roster) {
    let ctl;
    if (NET.role === 'guest') ctl = r.id === NET.myId ? 'local' : 'net';
    else ctl = r.id === 0 ? 'local' : r.human ? 'remote' : 'bot';
    const c = makeChar({ id: r.id, name: r.name, look: r.look, ctl });
    if (ctl === 'bot') {
      c.jumpAt = rand(0.12, 0.85);
      const P = Math.random() < 0.65 ? pick(POIS) : null;
      c.ai.land = P ? { x: P.x + rand(-20, 20), z: P.z + rand(-20, 20) } : { x: rand(-210, 210), z: rand(-210, 210) };
      bots.push(c);
    }
    chars.push(c);
  }
  player = chars.find((c) => c.ctl === 'local');
  if (matchMode === 'squads') { // you and two bots, then everyone else in threes
    const rest = chars.filter((c) => c !== player).sort(() => Math.random() - 0.5); player.team = 0;
    rest.forEach((c, k) => { c.team = k < 2 ? 0 : 1 + Math.floor((k - 2) / 3); });
    for (const c of rest) if (c.team === 0 && c.ai) { c.jumpAt = rand(0.3, 0.6); c.ai.squadFollow = true; }
  } else for (const c of chars) c.team = c.id; // everyone for themselves
  initShip(shipP); initStorm();
  if (matchMode === 'rush') Object.assign(storm, { r: ISLAND * 0.62, tr: ISLAND * 0.62, tx: 0, tz: 0, cx: 0, cz: 0, mode: 'final' }); // one big, still circle
  camYaw = yawTo(ship.dx, ship.dz); camPitch = -0.15;
  phase = 'play'; paused = false; time = 0; matchOver = false; endShown = false; specTarget = null;
  buildMode = null; mapOpen = false; killFeed = []; dmgNums = []; hurtDirs = [];
  for (const id of ['menu', 'end', 'pause']) $(id).classList.add('hidden');
  notify(NET.role !== 'off' ? 'Online match! Press SPACE to jump from the airship' : matchMode === 'squads' ? 'Squads! Your teammates are marked in blue. Press SPACE to jump' : matchMode === 'rush' ? `Respawn Rush: first to ${RUSH_TARGET} eliminations. Press SPACE to jump` : matchMode === 'loaded' ? 'Loaded Drop: you land fully armed. Press SPACE to jump' : 'Welcome to Stormfall! Press SPACE to jump from the airship', 4);
  lastStormMode = storm.mode;
}
let pendingMode = null;
function startSolo() {
  NET.role = 'off'; pendingMode = MODES[save.mode | 0].id;
  startMatch(Math.floor(Math.random() * 1e9), buildRoster(), randomShipPath());
  requestLock();
}
function onLocalDeath(place, by) {
  specTarget = by && by !== player ? by : null;
  if (matchMode === 'squads') { const mate = chars.find((c) => c.alive && c.team === player.team); if (mate) { specTarget = mate; notify(`You're down. Watching ${mate.name}: if your squad wins, you win`, 4); return; } }
  save.games++; save.kills += player.kills; if (!save.best || place < save.best) save.best = place; persist();
  setTimeout(() => showEnd(false, place, by ? by.name : null), 2200);
}
function checkEnd() {
  if (!isSim() || matchOver || phase !== 'play') return;
  if (matchMode === 'squads') {
    const teams = new Set(chars.filter((c) => c.alive).map((c) => c.team));
    if (teams.size <= 1) {
      matchOver = true; const wt = [...teams][0];
      if (wt === player.team) { save.games++; save.wins++; save.kills += player.kills; save.best = 1; persist(); SFX.win(); notify('YOUR SQUAD WINS!', 6); setTimeout(() => showEnd(true, 1, null), 2500); }
      else if (!endShown) setTimeout(() => showEnd(false, 2, null), 1500);
    } else if (!player.alive && !chars.some((c) => c.alive && c.team === player.team) && !endShown && !player.squadOut) {
      player.squadOut = true; save.games++; save.kills += player.kills; persist(); const place = teams.size + 1;
      setTimeout(() => showEnd(false, place, null), 1800);
    }
    return;
  }
  const alive = chars.filter((c) => c.alive);
  if (alive.length <= 1) {
    matchOver = true;
    const w = alive[0];
    emit(['end', w ? w.name : '', w ? w.id : -1]);
    if (w && w.ctl === 'local') winLocal();
    if (w && w.ctl === 'remote') privEvent(w, ['win']);
  }
}
function winLocal() {
  save.games++; save.wins++; save.kills += player.kills; save.best = 1; persist();
  SFX.win(); notify('LAST ONE STANDING!', 6);
  setTimeout(() => showEnd(true, 1, null), 2500);
}
function showEnd(win, place, killer) {
  if (endShown) return; endShown = true;
  document.exitPointerLock && document.exitPointerLock();
  $('endTitle').textContent = win ? '#1  LAST ONE STANDING!' : `You placed #${place}`;
  $('endTitle').className = win ? 'win' : '';
  $('endSub').textContent = win ? 'Nobody could stop you. Victory is yours.' : killer ? `Eliminated by ${killer}` : 'Better luck next drop!';
  $('endStats').innerHTML = `<div><b>${player.kills}</b>eliminations</div><div><b>${Math.round(player.dmgDealt)}</b>damage dealt</div><div><b>${fmtT(time)}</b>survived</div>`;
  const online = NET.role !== 'off';
  $('again').textContent = NET.role === 'guest' ? 'Waiting for the host to start again…' : online ? 'PLAY AGAIN (everyone)' : 'PLAY AGAIN';
  $('again').disabled = NET.role === 'guest' || (NET.role === 'host' && !matchOver);
  $('endNote').textContent = NET.role === 'host' && !matchOver ? 'The match is still going for your friends. You can start again once it ends.' : '';
  $('end').classList.remove('hidden');
}
let lastStormMode = 'wait';

/* ================= networking ================= */
const NET = { role: 'off', peers: [], host: null, myId: 0, alive: 0, fall: 0, sendT: 0, inT: 0, nextId: 1, pendingPeer: null, roster: [] };
function emit(ev) { if (NET.role !== 'host') return; for (const p of NET.peers) if (p.inGame) p.evq.push(ev); }
function privEvent(c, ev) { if (NET.role !== 'host') return; const p = NET.peers.find((q) => q.id === c.id); if (p) p.evq.push(ev); }
function privNote(c, text) { if (c.ctl === 'local') notify(text, 1.6); else privEvent(c, ['note', text, 1.6]); }
function netStatus(s) { $('netStatus').textContent = s; }
function lobbyNames() { return [save.name || 'Player', ...NET.peers.map((p) => p.name)]; }
function refreshLobby() {
  const names = NET.role === 'host' ? lobbyNames() : NET.roster;
  $('lobbyList').innerHTML = names.length ? '<b>Players in lobby:</b><br>' + names.map((n, i) => `${i === 0 ? '👑 ' : '• '}${escapeHtml(n)}`).join('<br>') : '';
  if (NET.role === 'host') for (const p of NET.peers) p.peer.send({ t: 'lobby', names });
}
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
// one-code rooms: the host keeps a short code open on the PeerJS broker; friends send it their connection offer
function hostAddPeer(peer, entry) {
  peer.onopen = () => { NET.peers.push(entry); netStatus(`A friend connected! (${NET.peers.length}/${NET_MAX})`); peer.send({ t: 'welcome', id: entry.id }); refreshLobby(); };
  peer.onmsg = (m) => hostOnMsg(entry, m);
  peer.onclose = () => {
    if (!NET.peers.includes(entry)) return;
    NET.peers = NET.peers.filter((p) => p !== entry); netStatus(`${entry.name} disconnected.`); refreshLobby();
    if (phase === 'play' && entry.char && entry.char.alive) eliminate(entry.char, null, 'left');
  };
}
async function hostOpenRoom() {
  NET.role = 'host'; refreshLobby();
  if (NET.sig) return;
  $('roomCode').textContent = '·····'; netStatus('Getting a code…');
  for (let tries = 0; tries < 4; tries++) {
    const code = makeCode(), sig = new Signal(roomId(code));
    try { await sig.open(); } catch (e) { sig.close(); if (e.message === 'taken') continue; break; }
    NET.sig = sig; NET.answered = new Set(); $('roomCode').textContent = code;
    netStatus('Waiting for friends…');
    sig.onmsg = async (m) => {
      if (m.type !== 'OFFER' || !m.payload || !m.payload.sf || NET.answered.has(m.src)) return;
      if (NET.peers.length >= NET_MAX || phase === 'play') { sig.to(m.src, 'ANSWER', { sf: 1, full: 1 }); return; }
      NET.answered.add(m.src);
      const peer = new Peer(), entry = { peer, id: NET.nextId++, name: 'Friend', look: OUTFITS[0], evq: [], inGame: false, char: null };
      hostAddPeer(peer, entry);
      try { sig.to(m.src, 'ANSWER', { sf: 1, sdp: await peer.answerRaw(m.payload.sdp) }); } catch (e) { /* ignore a broken offer */ }
    };
    sig.onclose = () => { if (NET.sig === sig) { NET.sig = null; $('roomCode').textContent = '·····'; netStatus('Lost the code server. Press Host a game again for a new code.'); } };
    return;
  }
  netStatus("Couldn't reach the code server. Use long codes below instead.");
}
async function joinByCode() {
  const code = cleanCode($('joinCode').value); $('joinCode').value = code;
  const say = (t) => { $('joinStatus').textContent = t; };
  if (code.length !== 5) { say('Codes are 5 letters and numbers.'); return; }
  if (NET.joining) return; NET.joining = true; $('joinGo').disabled = true;
  NET.role = 'guest';
  const peer = new Peer(); NET.host = peer;
  const sig = new Signal('stormfall-v1-g' + Math.random().toString(36).slice(2, 12));
  let heard = false, to = 0, resend = 0;
  const fail = (t) => { clearTimeout(to); clearTimeout(resend); say(t); NET.joining = false; $('joinGo').disabled = false; try { sig.close(); } catch (e) { /* closed */ } if (!peer.opened) { peer.close(); NET.host = null; } };
  say('Finding the game…');
  try { await sig.open(); } catch (e) { fail("Couldn't reach the code server. Use long codes below instead."); return; }
  peer.onopen = () => { clearTimeout(to); clearTimeout(resend); sig.close(); NET.joining = false; say('Connected! Waiting for the host to start the match…'); peer.send({ t: 'hello', name: save.name || 'Player', outfit: save.outfit }); };
  peer.onmsg = guestOnMsg;
  peer.onclose = () => { if (peer.opened && NET.role === 'guest') { alert('The connection to the host was lost.'); location.reload(); } else if (NET.joining) fail("Found the game but couldn't connect. Your networks may block direct connections: try again, or use long codes."); };
  sig.onmsg = async (m) => {
    if (m.type === 'EXPIRE') fail('No game with that code. Check it with your friend: they need to stay on Host a game.');
    else if (m.type === 'ANSWER' && m.payload && m.payload.sf) {
      if (m.payload.full) fail('That game is full or has already started.');
      else if (!heard) { heard = true; say('Found it! Connecting…'); try { await peer.acceptAnswerRaw(m.payload.sdp); } catch (e) { fail('Could not connect. Try again.'); } }
    }
  };
  let offer; try { offer = await peer.offerRaw(); } catch (e) { fail('Could not connect. Check your internet.'); return; }
  sig.to(roomId(code), 'OFFER', { sf: 1, sdp: offer }); say('Knocking…');
  resend = setTimeout(() => { if (!heard && NET.joining) sig.to(roomId(code), 'OFFER', { sf: 1, sdp: offer }); }, 6000);
  to = setTimeout(() => { if (!peer.opened) fail(heard ? "Found the game but couldn't connect. Your networks may block direct connections: try again, or use long codes." : "The host didn't answer. Check the code, and that they're still on Host a game."); }, 25000);
}
async function hostAccept() {
  const code = $('hostIn').value.trim(); if (!code) return;
  if (NET.peers.length >= NET_MAX) { netStatus('The lobby is full.'); return; }
  NET.role = 'host';
  const peer = new Peer(), entry = { peer, id: NET.nextId++, name: 'Friend', look: OUTFITS[0], evq: [], inGame: false, char: null };
  netStatus('Making a reply code…');
  try { $('hostOut').value = await peer.acceptOffer(code); netStatus('Send the reply code to your friend. Waiting for them to connect…'); }
  catch (e) { netStatus('That code did not work: ' + e.message); return; }
  $('hostIn').value = '';
  hostAddPeer(peer, entry);
}
function hostOnMsg(e, m) {
  if (m.t === 'hello') { e.name = String(m.name || 'Friend').slice(0, 14); e.look = OUTFITS[clamp(m.outfit | 0, 0, OUTFITS.length - 1)]; refreshLobby(); return; }
  const c = e.char; if (!c || !c.alive || phase !== 'play') return;
  if (m.t === 'in') {
    const v3 = (a) => Array.isArray(a) && a.length >= 3 && a.slice(0, 3).every(Number.isFinite); if (!v3(m.p) || !v3(m.v) || !v3(m.o) || !v3(m.d) || !Number.isFinite(m.yaw) || !Number.isFinite(m.pitch) || typeof m.st !== 'string') return;
    if (c.state !== 'ship' || m.st !== 'ship') { c.x = m.p[0]; c.y = m.p[1]; c.z = m.p[2]; c.vx = m.v[0]; c.vy = m.v[1]; c.vz = m.v[2]; c.state = m.st; c.grounded = !!m.g; }
    c.yaw = m.yaw; c.pitch = m.pitch; c.sprint = !!m.sp; c.emote = !!m.e; c.crouch = !!m.cr; c.sjump = !!m.sj; c.mantle = m.mt ? c.mantle || { remote: true } : null;
    const inp = c.inp; inp.fire = !!m.f; inp.aim = !!m.a; inp.build = m.b || null; inp.o = { x: m.o[0], y: m.o[1], z: m.o[2] }; inp.d = { x: m.d[0], y: m.d[1], z: m.d[2] };
    c.aiming = inp.aim;
  } else if (m.t === 'act') {
    const inp = c.inp;
    if (m.click) inp.clickT = time;
    if (m.slot != null) inp.slot = clamp(m.slot | 0, -1, 4);
    if (m.reload) inp.reload = true;
    if (m.interact) inp.interact = true;
    if (Array.isArray(m.places)) for (const p of m.places.slice(0, 6)) if (p && ['wall', 'floor', 'ramp'].includes(p.type) && MAT_KEYS.includes(p.mat)) inp.places.push({ type: p.type, i: p.i | 0, j: p.j | 0, k: p.k | 0, dir: p.dir | 0, mat: p.mat });
    if (Array.isArray(m.edits)) for (const ed of m.edits.slice(0, 4)) if (ed && typeof ed.key === 'string') inp.edits.push({ key: ed.key.slice(0, 40), mask: ed.mask | 0 });
    if (m.fall > 0) damageChar(c, Math.min(200, +m.fall), null, false, 'fall');
  }
}
function hostStart() {
  if (NET.peers.length === 0) { startSolo(); return; }
  NET.role = 'host';
  const seed = Math.floor(Math.random() * 1e9), roster = buildRoster(), shipP = randomShipPath();
  for (const p of NET.peers) { p.inGame = true; p.evq = []; p.peer.send({ t: 'start', seed, roster, ship: shipP, you: p.id, diff: save.diff }); }
  startMatch(seed, roster, shipP);
  for (const p of NET.peers) p.char = chars.find((c) => c.id === p.id);
  requestLock();
}
function netHostTick(dt) {
  NET.sendT += dt;
  if (NET.sendT < 0.05) return;
  NET.sendT = 0;
  for (const p of hpDirty) if (pieces.has(p.key)) emit(['ph', p.key, Math.round(p.hp)]);
  for (const pr of propDirty) if (pr.alive) emit(['xh', props.indexOf(pr), Math.round(pr.hp)]);
  propDirty.clear();
  hpDirty.clear();
  const ch = chars.map((c) => [c.id, r2(c.x), r2(c.y), r2(c.z), r2(c.yaw), r2(c.pitch), c.state, Math.ceil(c.hp), Math.ceil(c.shield), c.alive ? 1 : 0, heldKeyOf(c), (c.swingT > 0 ? 1 : 0) | (c.using ? 2 : 0) | (c.grounded ? 0 : 4) | (c.emote ? 8 : 0) | (c.mantle ? 16 : 0) | (c.reloadT > 0 ? 32 : 0) | (c.crouch ? 64 : 0), r2(Math.hypot(c.vx, c.vz))]);
  const st = [r2(storm.cx), r2(storm.cz), r2(storm.r), r2(storm.tx), r2(storm.tz), r2(storm.tr), storm.mode, r2(storm.t), storm.phase];
  const sh = [r2(ship.prog), ship.active ? 1 : 0], al = aliveCount();
  for (const p of NET.peers) {
    if (!p.inGame) continue;
    const c = p.char;
    const me = c ? { inv: c.inv, am: c.ammo, mt: c.mats, sl: c.slot, rl: c.reloadT > 0 ? [r2(c.reloadT), r2(c.reloadMax)] : 0, us: c.using ? [r2(c.using.t), r2(c.using.max), c.using.slot] : 0, k: c.kills, dd: Math.round(c.dmgDealt) } : null;
    p.peer.send({ t: 's', ch, st, sh, al, me, tm: r2(time) }, true);
    if (p.evq.length) { p.peer.send({ t: 'e', ev: p.evq }); p.evq = []; }
  }
}
// ---- guest side ----
async function joinMake() {
  NET.role = 'guest';
  const peer = new Peer(); NET.host = peer;
  $('joinStatus').textContent = 'Making your join code…';
  try { $('joinOut').value = await peer.createOffer(); $('joinStatus').textContent = 'Send this join code to the host, then paste their reply below.'; }
  catch (e) { $('joinStatus').textContent = 'Could not make a code: ' + e.message; return; }
  peer.onopen = () => { $('joinStatus').textContent = 'Connected! Waiting for the host to start the match…'; peer.send({ t: 'hello', name: save.name || 'Player', outfit: save.outfit }); };
  peer.onmsg = guestOnMsg;
  peer.onclose = () => { if (NET.role === 'guest') { alert('The connection to the host was lost.'); location.reload(); } };
}
async function joinConnect() {
  if (!NET.host) { $('joinStatus').textContent = 'Make your join code first.'; return; }
  try { await NET.host.acceptAnswer($('joinIn').value); $('joinStatus').textContent = 'Connecting…'; }
  catch (e) { $('joinStatus').textContent = 'That reply code did not work: ' + e.message; }
}
function guestOnMsg(m) {
  if (m.t === 'welcome') { NET.myId = m.id; return; }
  if (m.t === 'lobby') { NET.roster = m.names; refreshLobby(); return; }
  if (m.t === 'start') { NET.myId = m.you; save.diff = m.diff; startMatch(m.seed, m.roster, m.ship); requestLock(); return; }
  if (phase !== 'play') return;
  if (m.t === 's') guestSnapshot(m);
  else if (m.t === 'e') for (const ev of m.ev) guestEvent(ev);
}
function guestSnapshot(m) {
  for (const a of m.ch) {
    const c = chars.find((q) => q.id === a[0]); if (!c) continue;
    const wasAlive = c.alive;
    c.hp = a[7]; c.shield = a[8]; c.alive = !!a[9];
    if (c.ctl === 'local') { if (a[6] === 'ship' && c.state !== 'ship' && ship.active) { /* keep local */ } if (wasAlive && !c.alive) c.deadT = 0; continue; }
    c.nx = a[1]; c.ny = a[2]; c.nz = a[3]; c.nyaw = a[4]; c.pitch = a[5]; c.state = a[6]; c.held = a[10];
    c.nswing = !!(a[11] & 1); c.nuse = !!(a[11] & 2); c.nair = !!(a[11] & 4); c.emote = !!(a[11] & 8); c.nmantle = !!(a[11] & 16); c.ncr = !!(a[11] & 64); c.nsp = a[12];
    const nrl = !!(a[11] & 32); if (nrl && !c.nrl) c.nrlStart = time; c.nrl = nrl;
    if (!c.seen) { c.seen = true; c.x = c.nx; c.y = c.ny; c.z = c.nz; c.yaw = c.nyaw; }
    if (wasAlive && !c.alive) c.deadT = 0;
  }
  const s = m.st;
  Object.assign(storm, { cx: s[0], cz: s[1], r: s[2], tx: s[3], tz: s[4], tr: s[5], mode: s[6], t: s[7], phase: s[8] });
  ship.prog = m.sh[0]; ship.active = !!m.sh[1]; NET.alive = m.al;
  if (m.me && player) {
    const c = player, me = m.me;
    c.inv = me.inv; c.ammo = me.am; c.mats = me.mt; if (c.inp.slot === null && NET.slotWait <= 0) c.slot = me.sl;
    c.reloadT = me.rl ? me.rl[0] : 0; c.reloadMax = me.rl ? me.rl[1] : 1;
    c.using = me.us ? { t: me.us[0], max: me.us[1], slot: me.us[2] } : null;
    c.kills = me.k; c.dmgDealt = me.dd;
  }
}
function guestEvent(ev) {
  netQuiet = true;
  try {
    switch (ev[0]) {
      case 'pa': { const p = addPiece(ev[2], ev[3], ev[4], ev[5], ev[6], ev[7], { hp: ev[8], instant: !!ev[9] }); if (p && !ev[9]) SFX.build(vol3(p.min[0], p.min[1], p.min[2])); break; }
      case 'pr': { const p = pieces.get(ev[1]); if (p) removePiece(p); break; }
      case 'pe': { const p = pieces.get(ev[1]); if (p) editPiece(p, ev[2] | 0); break; }
      case 'ph': { const p = pieces.get(ev[1]); if (p) { p.hp = ev[2]; tintPiece(p); } break; }
      case 'ws': player.weak = ev.length > 1 ? { x: ev[1], y: ev[2], z: ev[3], nx: ev[4], ny: ev[5], nz: ev[6], t: time } : null; break;
      case 'crit': critFx(); break;
      case 'xh': { const pr = props[ev[1]]; if (pr) pr.hp = ev[2]; break; }
      case 'xr': { const pr = props[ev[1]]; if (pr && pr.alive) { pr.alive = false; writeProp(pr); rebuildPropGrid(); burst(pr.x, 1.5, pr.z, '#6b8f45', 10, 5, 0.9, true); } break; }
      case 'la': spawnLoot(ev[2], ev[3], ev[4], ev[5], ev[1]); break;
      case 'lr': { const l = loot.find((q) => q.id === ev[1]); if (l) removeLoot(l); break; }
      case 'co': { const ch = chests[ev[1]]; if (ch) openChest(ch, null); break; }
      case 'tr': tracer({ x: ev[1], y: ev[2], z: ev[3] }, { x: ev[4], y: ev[5], z: ev[6] }, true); break;
      case 'pb': burst(ev[1], ev[2], ev[3], ev[4], ev[5], 4, 0.6, true); break;
      case 'snd': sound(ev[1], ev[2], ev[3], ev[4], ev[5]);
        if (ev[1] === 'shot') { let best = null, bd = 2.5; for (const c of chars) { const d = Math.hypot(c.x - ev[2], c.y + 1.3 - ev[3], c.z - ev[4]); if (d < bd) { bd = d; best = c; } } if (best) best.shotT = time; }
        break;
      case 'rk': spawnRocket(null, { x: ev[2], y: ev[3], z: ev[4] }, { x: ev[5], y: ev[6], z: ev[7] }, 0, ev[1]); break;
      case 'bx': { rockets = rockets.filter((r) => { if (r.id === ev[4]) { scene.remove(r.mesh); return false; } return true; }); explodeFx(ev[1], ev[2], ev[3]); break; }
      case 'kf': pushFeed(ev[1]); break;
      case 'dn': showDmg(ev); break;
      case 'hurt': hurtLocal(ev[1] == null ? null : { x: ev[1], z: ev[2] }); break;
      case 'storm': SFX.storm(); shake = Math.min(1, shake + 0.15); break;
      case 'note': notify(ev[1], ev[2] || 2); break;
      case 'gain': notify(`+${ev[2]} ${MATS[ev[1]].name}`, 0.8); break;
      case 'pick': SFX.pick(); break;
      case 'over': { player.alive = false; specTarget = chars.find((c) => c.id === ev[3]) || null; save.games++; save.kills += player.kills; if (!save.best || ev[1] < save.best) save.best = ev[1]; persist(); setTimeout(() => showEnd(false, ev[1], ev[2]), 2200); break; }
      case 'win': winLocal(); break;
      case 'end': matchOver = true; if (player.alive && ev[2] !== NET.myId) { /* someone else won */ } pushFeed(ev[1] ? `${ev[1]} is the last one standing!` : 'Match over'); break;
    }
  } finally { netQuiet = false; }
}
function netGuestTick(dt) {
  const c = player; if (!c || !NET.host) return;
  NET.slotWait -= dt;
  const inp = c.inp;
  const act = {};
  if (time - inp.clickT < 0.05 && !inp.sentClick) { act.click = 1; inp.sentClick = true; }
  if (time - inp.clickT >= 0.05) inp.sentClick = false;
  if (inp.slot !== null) { act.slot = inp.slot; c.slot = inp.slot; inp.slot = null; NET.slotWait = 0.4; }
  if (inp.reload) { act.reload = 1; inp.reload = false; }
  if (inp.interact) { act.interact = 1; inp.interact = false; }
  if (inp.places.length) { act.places = inp.places.splice(0); }
  if (inp.edits.length) { act.edits = inp.edits.splice(0); }
  if (NET.fall > 0) { act.fall = Math.round(NET.fall); NET.fall = 0; }
  if (Object.keys(act).length) NET.host.send({ t: 'act', ...act });
  NET.inT += dt;
  if (NET.inT >= 1 / 30) {
    NET.inT = 0;
    NET.host.send({ t: 'in', p: [r2(c.x), r2(c.y), r2(c.z)], v: [r2(c.vx), r2(c.vy), r2(c.vz)], yaw: r2(c.yaw), pitch: r2(c.pitch), st: c.state, g: c.grounded ? 1 : 0, sp: c.sprint ? 1 : 0, e: c.emote ? 1 : 0, mt: c.mantle ? 1 : 0, cr: c.crouch ? 1 : 0, sj: c.sjump ? 1 : 0, f: inp.fire ? 1 : 0, a: c.aiming ? 1 : 0, b: inp.build, o: [r2(inp.o.x), r2(inp.o.y), r2(inp.o.z)], d: [inp.d.x, inp.d.y, inp.d.z].map((v) => Math.round(v * 1000) / 1000) }, true);
  }
}
NET.slotWait = 0;

/* ================= main update ================= */
function update(dt) {
  time += dt;
  updateDebris(dt);
  updateShip(dt);
  if (isSim()) {
    updateStorm(dt);
    if (matchMode === 'rush' && !matchOver) {
      for (const c of chars) if (!c.alive && c.respawnAt && time >= c.respawnAt) rushRespawn(c);
      if (time >= RUSH_TIME) rushEnd([...chars].sort((p, q) => q.kills - p.kills)[0]);
    }
    for (const c of chars) {
      if (!c.alive) continue;
      if (c.ctl === 'local') { c.yaw = camYaw; c.pitch = camPitch; readLocalInput(c, dt); humanActions(c, c.inp); }
      else if (c.ctl === 'remote') humanActions(c, c.inp);
      else if (c.ctl === 'bot') updateBot(c, dt);
    }
    for (const c of chars) if (c.alive) { charTimers(c, dt); if (c.ctl !== 'remote') physics(c, dt); }
    lootPickups();
    if (NET.role === 'host') netHostTick(dt);
  } else {
    const c = player;
    if (c && c.alive) { c.yaw = camYaw; c.pitch = camPitch; readLocalInput(c, dt); physics(c, dt); if (c.state === 'ship' && ship.prog >= 0.93) leaveShip(c); }
    if (storm.mode !== lastStormMode) { if (storm.mode === 'shrink') notify('The storm is closing in!', 3); else if (storm.mode === 'wait') notify('New storm circle marked on your map', 3); lastStormMode = storm.mode; }
    netGuestTick(dt);
  }
  if (isSim() && storm.mode !== lastStormMode) { if (storm.mode === 'shrink') notify('The storm is closing in!', 3); else if (storm.mode === 'wait') notify('New storm circle marked on your map', 3); lastStormMode = storm.mode; }
  updateRockets(dt); updatePieces(dt);
  if (player && player.alive && player.state === 'ground') {
    const P = POIS.find((q) => Math.hypot(q.x - player.x, q.z - player.z) < q.r + 8);
    if (P && P !== NET.lastPoi) notify('Entering ' + P.name, 2);
    NET.lastPoi = P;
  }
}
let last = performance.now(), acc = 0, fpsS = 60;
function frame(now) {
  weather104(now,phase==='play'&&!paused);
  requestAnimationFrame(frame);
  const rawDt = (now - last) / 1000, dt = Math.min(0.1, rawDt); last = now; if (rawDt > 0) fpsS += (1 / rawDt - fpsS) * 0.05;
  if (phase === 'play' && !(paused && NET.role === 'off')) {
    acc += dt; let n = 0;
    while (acc >= 1 / 60 && n < 5) { update(1 / 60); acc -= 1 / 60; n++; }
    if (n === 5) acc = 0;
  }
  updateFx(dt);
  updateCamera(dt);
  syncWorld(dt);
  updateGrass(performance.now() / 1000);
  skyDome.position.copy(camera.position); skyMat.uniforms.horizon.value.copy(scene.fog.color); skyMat.uniforms.top.value.copy(scene.background).multiplyScalar(0.62);
  if (ArcQuality.lighting&&!renderer.software) composer.render(); else renderer.render(scene, camera);
  drawHUD();
}

/* ================= input events ================= */

// popup fallback: if the browser will not lock the mouse (e.g. inside the toolbar popup), look by moving it;
// keep the cursor near the left/right edge to keep turning
let freeLook = false, freeMX = 0.5, freeMY = 0.5, freeLast = { x: 0, y: 0, ok: false };
document.addEventListener('pointerlockerror', () => { freeLook = true; });
addEventListener('mousemove', (e) => { freeMX = e.clientX / innerWidth; freeMY = e.clientY / innerHeight; });
addEventListener('mouseleave', () => { freeMX = 0.5; });
function requestLock() { try { const p = view.requestPointerLock(); if (p && p.catch) p.catch(() => { freeLook = true; }); } catch { freeLook = true; } }
setInterval(() => {
  if (!freeLook || locked || phase !== 'play' || paused) return;
  const ex = freeMX < 0.1 ? -(0.1 - freeMX) : freeMX > 0.9 ? freeMX - 0.9 : 0;
  if (ex) camYaw = wrapA(camYaw - ex * 9000 * 0.016 * 0.0022 * save.sens);
}, 16);
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === view;
  if (locked) { everLocked = true; paused = false; $('pause').classList.add('hidden'); }
  else if (phase === 'play' && everLocked && !endShown && !(player && !player.alive)) { paused = true; $('pause').classList.remove('hidden'); mouseDown = false; rmb = false; }
});
view.addEventListener('mousedown', (e) => {
  ac();
  if (phase !== 'play') return;
  if (!locked && !freeLook) { requestLock(); return; }
  if (e.button === 0) { mouseDown = true; clickEdge = true; } else if (e.button === 2) { rmb = true; aimLatch = !aimLatch; }
});
addEventListener('mouseup', (e) => { if (e.button === 0) mouseDown = false; else if (e.button === 2) rmb = false; });
addEventListener('contextmenu', (e) => { if (phase === 'play') e.preventDefault(); });
addEventListener('mousemove', (e) => {
  if ((!locked && !freeLook) || phase !== 'play') return;
  const s = 0.0022 * save.sens * (player && player.aiming ? (holdingWeapon(player) && player.inv[player.slot].id === 'sniper' ? 0.3 : 0.6) : 1);
  camYaw = wrapA(camYaw - e.movementX * s * assistSlow); camPitch = clamp(camPitch - e.movementY * s * assistSlow, -1.35, 1.35);
});
addEventListener('wheel', (e) => {
  if (phase !== 'play' || !player || (!locked && !freeLook)) return;
  const order = [-1, 0, 1, 2, 3, 4], i = order.indexOf(player.slot);
  pendingSlot = order[(i + (e.deltaY > 0 ? 1 : 5)) % 6]; buildMode = null;
  if (NET.role === 'guest') player.slot = pendingSlot;
});
addEventListener('keydown', (e) => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
  if (phase === 'play' && ['Space', 'Tab', 'KeyQ', 'KeyF', 'KeyC', 'KeyT', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
  if (e.repeat) { keys[e.code] = true; return; }
  keys[e.code] = true; ac();
  if (phase !== 'play' || !player) return;
  if (e.code === 'Space') jumpEdge = true;
  else if (e.code === 'KeyZ') aimLatch = !aimLatch;
  else if (e.code === 'KeyX') crouchLatch = !crouchLatch;
  else if (/^Digit[1-6]$/.test(e.code)) { pendingSlot = +e.code.slice(5) - 2; buildMode = null; if (NET.role === 'guest') player.slot = pendingSlot; }
  else if (e.code === 'KeyT') { if (editing) confirmEdit(); else startEdit(); }
  else if (e.code === 'KeyE') { if (editing) confirmEdit(); else pendingInteract = true; }
  else if (e.code === 'KeyR') { if (editing) editing.mask = 0; else pendingReload = true; }
  else if (e.code === 'KeyQ' || e.code === 'KeyF' || e.code === 'KeyC') { editing = null; const t = { KeyQ: 'wall', KeyF: 'floor', KeyC: 'ramp' }[e.code]; buildMode = buildMode === t ? null : t; }
  else if (e.code === 'KeyG') { buildMat = MAT_KEYS[(MAT_KEYS.indexOf(buildMat) + 1) % 3]; }
  else if (e.code === 'KeyM') mapOpen = !mapOpen;
  else if (e.code === 'KeyB' && player.alive && player.state === 'ground') { player.emote = !player.emote; }
  else if (e.code === 'KeyN') { muted = !muted; notify(muted ? 'Sound off' : 'Sound on', 1.2); }
});
addEventListener('keyup', (e) => { keys[e.code] = false; });

/* ================= menu ================= */
function setupMenu() {
  $('name').value = save.name; $('name').addEventListener('input', () => { save.name = $('name').value.slice(0, 14) || 'Player'; persist(); });
  const seg = (id, items, get, set) => {
    const el = $(id); el.innerHTML = '';
    items.forEach((label, i) => { const b = document.createElement('button'); b.innerHTML = label; if (get() === i) b.classList.add('on'); b.onclick = () => { set(i); persist(); [...el.children].forEach((x, j) => x.classList.toggle('on', j === i)); }; el.appendChild(b); });
  };
  seg('outfits', OUTFITS.map((o) => `<span class="sw" style="background:linear-gradient(135deg,${o.shirt} 50%,${o.accent} 50%)"></span>${o.name}`), () => save.outfit, (i) => (save.outfit = i));
  seg('diffs', DIFFS.map((d) => d.name), () => save.diff, (i) => (save.diff = i));
  seg('counts', COUNTS.map((n) => n + ' players'), () => save.count, (i) => (save.count = i));
  const showModeNote = () => { $('modeNote').textContent = MODES[save.mode | 0].note; };
  seg('modes', MODES.map((m) => m.name), () => save.mode | 0, (i) => { save.mode = i; showModeNote(); }); showModeNote();
  seg('assist', ['Auto', 'Off', 'Light', 'Strong'], () => [3, 0, 1, 2].indexOf(save.assist | 0), (i) => { save.assist = [3, 0, 1, 2][i]; showAssistNote(); });
  showAssistNote();
  seg('aimMode', ['Hold', 'Tap on / off'], () => save.aimToggle | 0, (i) => (save.aimToggle = i));
  seg('quality', ['Fast', 'Pretty (shadows)'], () => (save.quality === 'pretty' ? 1 : 0), (i) => { save.quality = i ? 'pretty' : 'fast'; ArcQuality.preset(i?2:0); });
  const slider = (id, key, fmt) => { const el = $(id), out = $(id + 'V'); el.value = save[key]; out.textContent = fmt(save[key]); el.oninput = () => { save[key] = +el.value; out.textContent = fmt(save[key]); persist(); }; };
  slider('sens', 'sens', (v) => v.toFixed(1) + '×'); slider('fov', 'fov', (v) => v + '°');
  $('fps').checked = !!save.showFps; $('fps').onchange = () => { save.showFps = $('fps').checked; persist(); };
  applyQuality();
  $('stats').innerHTML = `<div><b>${save.wins}</b>wins</div><div><b>${save.games}</b>matches</div><div><b>${save.kills}</b>eliminations</div><div><b>${save.best ? '#' + save.best : '-'}</b>best place</div>`;
  $('play').onclick = () => { ac(); startSolo(); };
  $('online').onclick = () => $('onlinePanel').classList.toggle('hidden');
  $('tabHost').onclick = () => { $('hostBox').classList.remove('hidden'); $('joinBox').classList.add('hidden'); hostOpenRoom(); };
  $('tabJoin').onclick = () => { $('joinBox').classList.remove('hidden'); $('hostBox').classList.add('hidden'); };
  $('hostAccept').onclick = hostAccept;
  $('hostCopy').onclick = () => copyText($('hostOut'));
  $('hostStart').onclick = () => { ac(); hostStart(); };
  $('joinMake').onclick = joinMake;
  $('joinCopy').onclick = () => copyText($('joinOut'));
  $('joinConnect').onclick = joinConnect;
  $('joinGo').onclick = joinByCode; $('joinCode').addEventListener('keydown', (e) => { if (e.key === 'Enter') joinByCode(); });
  $('again').onclick = () => {
    if (NET.role === 'host') { if (matchOver) hostStart(); }
    else startSolo();
  };
  $('toMenu').onclick = () => location.reload();
  $('quit').onclick = () => location.reload();
  $('pause').onclick = (e) => { if (e.target.id !== 'quit') requestLock(); };
}
function copyText(el) { el.select(); try { navigator.clipboard.writeText(el.value); } catch { document.execCommand('copy'); } }
setupMenu();
requestAnimationFrame(frame);

window.__debug = { hitShapes: (c) => hitShapes(c), rayCapsule: (O, D, q, m) => rayCapsule(O, D, q, m), rayCast: (o, d, m, opts) => rayCast(o, d, m, opts),
  step: (n, dt = 1 / 60) => { for (let k = 0; k < n; k++) update(dt); },
  get player() { return player; }, get chars() { return chars; }, get bots() { return bots; }, storm, ship, pieces, get loot() { return loot; }, get chests() { return chests; },
  POIS, houseSpecs, buildTarget, placeBuild, rayCast, props, rollWeapon, findLedge, ceilingAt, damagePiece, camera, startSolo, setCam: (y, p) => { camYaw = y; camPitch = p; }, setBuild: (m) => { buildMode = m; },
  get phase() { return phase; }, spawnLoot, gunIcon, NET, leaveShip, groundAt, eliminate, aliveCount, hostOnMsg, guestOnMsg, startMatch, buildRoster, randomShipPath,
  editPiece, startEdit, confirmEdit, get editing() { return editing; }, collideWalls, pieceBoxes,
  press: (code) => { keys[code] = true; }, release: (code) => { keys[code] = false; }, mouse: (down) => { mouseDown = down; if (down) clickEdge = true; },
};

const weather104=scenic({renderer,scene,sun,resize,game:'island',composer,aoPass,camera,update:c=>{save.quality=c.q?'pretty':'fast';blobMat.visible=!c.shadows}});
