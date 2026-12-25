// Sound: rifle cracks that arrive late from far away, bolt work, footsteps in grass, wind and birds.
import { clamp } from './geo.js';
let ac = null, out = null, verb = null, windG = null, vol = .8, birdT = 3;
const E = () => window.SFXEngine;
export function wake() {
  if (ac) { if (ac.state === 'suspended') ac.resume().catch(() => {}); return; }
  try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  out = ac.createGain(); out.gain.value = vol; const cp = ac.createDynamicsCompressor(); cp.threshold.value = -14; out.connect(cp).connect(ac.destination);
  const n = ac.sampleRate * 2.6, b = ac.createBuffer(2, n, ac.sampleRate); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let l = 0; for (let i = 0; i < n; i++) { const t = i / n; l += ((Math.random() * 2 - 1) - l) * (.5 - .42 * t); d[i] = l * Math.pow(1 - t, 3.2) * (1 + .8 * Math.sin(t * 34 + c) * (t > .08)); } }
  verb = ac.createConvolver(); verb.buffer = b; const vg = ac.createGain(); vg.gain.value = 1.5; verb.connect(vg).connect(out);
  const m = ac.sampleRate * 4, w = ac.createBuffer(1, m, ac.sampleRate), d = w.getChannelData(0); let l = 0; for (let i = 0; i < m; i++) { l += ((Math.random() * 2 - 1) - l) * .06; d[i] = l; } for (let i = 0; i < 9000; i++) { const t = i / 9000; d[i] = d[i] * t + d[m - 9000 + i] * (1 - t); }
  const s = ac.createBufferSource(); s.buffer = w; s.loop = true; s.loopEnd = (m - 9000) / ac.sampleRate; const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 420; f.Q.value = .4; windG = ac.createGain(); windG.gain.value = .5; const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = .09; lg.gain.value = 190; lfo.connect(lg).connect(f.frequency); lfo.start(); s.connect(f).connect(windG).connect(out); s.start(); warm();
}
// build the shared noise now, in the menu, not on the first swing or shot
const warm = () => { if (ac && E()) E().noise(ac, out, .02, 200, .0006); };
export const setVol = (v) => { vol = v; if (out) out.gain.value = v; };
export const quietAll = (q) => { if (ac) q ? ac.suspend().catch(() => {}) : ac.resume().catch(() => {}); };
export const fx = (n, o) => { if (ac && E()) E().fx(ac, out, n, o); };
const noise = (...a) => { if (ac && E()) E().noise(ac, out, ...a); }, tone = (...a) => { if (ac && E()) E().tone(ac, out, ...a); };
// d: distance in metres, pan -1..1; the bang travels at the speed of sound
export function shot(d, pan, quiet, own) {
  if (!ac) return; const at = own ? 0 : Math.min(1.2, d / 343), k = own ? 1 : clamp(1.15 / (1 + d * .012)), far = clamp(d / 160), q = quiet ? .22 : 1;
  const s = ac.createBufferSource(), n = Math.floor(ac.sampleRate * .5), b = ac.createBuffer(1, n, ac.sampleRate), c = b.getChannelData(0); for (let i = 0; i < n; i++) { const t = i / ac.sampleRate; c[i] = (Math.random() * 2 - 1) * (Math.exp(-t * 90) * 1.1 + Math.exp(-t * 16) * .5) + Math.sin(6.283 * (62 * t + 1.6 * (1 - Math.exp(-t * 34)))) * Math.exp(-t * 13) * .95; }
  s.buffer = b; const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = quiet ? 900 : 9500 - far * 8000; const g = ac.createGain(); g.gain.value = k * q * .9; const p = ac.createStereoPanner(); p.pan.value = clamp(pan, -1) * .85; const send = ac.createGain(); send.gain.value = quiet ? .1 : .3 + far * .7; s.connect(f).connect(g).connect(p).connect(out); p.connect(send).connect(verb); s.start(ac.currentTime + at);
}
export const crack = (pan) => { noise(.03, 5200, .5, 'highpass', .7, 0, pan); noise(.16, 2400, .16, 'bandpass', 2, .02, pan); };
export const bolt = (at = 0) => { noise(.03, 2600, .22, 'bandpass', 3, at); tone(900, .04, 'square', .03, 500, at); noise(.05, 1700, .2, 'bandpass', 2.5, at + .16); noise(.035, 3200, .26, 'bandpass', 3, at + .38); tone(620, .05, 'square', .035, 300, at + .4); };
export const reload = (s) => { noise(.05, 1300, .22, 'bandpass', 2, .1); noise(.06, 2100, .2, 'bandpass', 3, s * .45); tone(420, .05, 'square', .03, 240, s * .46); bolt(Math.max(0, s - .6)); };
export const dry = () => { noise(.02, 3000, .18, 'bandpass', 4); };
export const step = (k, hard, pan = 0) => { hard ? (noise(.05, 420, .16 * k, 'lowpass', 1, 0, pan), noise(.03, 1500, .06 * k, 'bandpass', 2, 0, pan)) : (noise(.1, 2300, .07 * k, 'bandpass', .7, 0, pan), noise(.06, 700, .07 * k, 'lowpass', .8, .01, pan)); };
export const thud = (d, pan) => { const k = clamp(1 - d / 90); if (k > .02) { noise(.09, 700, .25 * k, 'lowpass', .8, 0, pan); noise(.04, 2800, .1 * k, 'bandpass', 1, 0, pan); } };
export const heart = () => { tone(62, .12, 'sine', .22, 44); tone(56, .14, 'sine', .16, 40, .2); };
export function ambience(dt, snow) { if (!ac) return; windG.gain.value += ((snow ? .95 : .55) - windG.gain.value) * Math.min(1, dt); birdT -= dt; if (birdT < 0) { birdT = 2.5 + Math.random() * 8; if (snow && Math.random() < .7) return; const p = Math.random() * 1.6 - .8, b = 2300 + Math.random() * 1900, n = 2 + Math.random() * 5 | 0; for (let i = 0; i < n; i++) tone(b * (1 + Math.random() * .12), .07, 'sine', .012, b * (.8 + Math.random() * .5), i * (.09 + Math.random() * .05), p); } }
export const ping = (k, pan) => { tone(1180, .5, 'sine', .2 * k, 1150, 0, pan); tone(1180, .9, 'sine', .08 * k, 1140, .28, pan); tone(590, .35, 'triangle', .07 * k, 560, 0, pan); };
export const found = () => { tone(1760, .16, 'sine', .12, 1740); tone(2637, .22, 'sine', .07, 2620, .07); };
export const warn = () => { tone(330, .16, 'square', .05, 300); tone(330, .2, 'square', .05, 280, .22); };
// lub-dub, with enough body to come through small speakers
export const pound = (k) => { for (const [at, g, f] of [[0, 1, 74], [.21, .72, 62]]) { tone(f, .17, 'sine', .55 * k * g, f * .62, at); tone(f * 2.1, .1, 'sine', .2 * k * g, f * 1.2, at); noise(.05, 190, .22 * k * g, 'lowpass', .8, at); } };
