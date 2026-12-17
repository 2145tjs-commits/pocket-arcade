// Pocket Arcade sound engine, shared by every game (no audio files, everything is synthesized).
// 1. Mastering: every AudioContext's destination is quietly routed through a small mastering chain:
//    rumble cut, warmth, de-harsh EQ, a short room reverb, glue compression and a limiter, so all games
//    sound fuller and never clip. A page can tune it before loading this file: window.SFX_MASTER = { verb, glue }.
// 2. Better building blocks: SFXEngine.tone / SFXEngine.noise are drop-in upgrades for the old one-oscillator
//    beeps: click-free envelopes, soft detuned unison, filtered square/saw, tiny pitch variation, transients.
// 3. Designed sounds: SFXEngine.fx(ctx, dest, name, opts) for chips, cards, dice, coins, hits, alarms, jingles…
(function () {
  'use strict';
  if (window.SFXEngine) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  const cfg = Object.assign({ verb: 0.13, glue: 1 }, window.SFX_MASTER || {});
  const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const BASE = (window.BaseAudioContext || AC).prototype;
  const desc = Object.getOwnPropertyDescriptor(BASE, 'destination') || Object.getOwnPropertyDescriptor(AC.prototype, 'destination');
  const chains = new WeakMap();
  const rand = (a, b) => a + Math.random() * (b - a);

  // ---------- mastering ----------
  function roomIR(ctx, secs) {
    const n = Math.floor(ctx.sampleRate * secs), ir = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c); let lp = 0;
      for (let i = 0; i < n; i++) {
        const k = i / n, env = Math.pow(1 - k, 2.6) * (i < ctx.sampleRate * 0.004 ? i / (ctx.sampleRate * 0.004) : 1);
        lp += (Math.random() * 2 - 1 - lp) * (0.55 - 0.4 * k); // darker as it decays, like a real room
        d[i] = lp * env;
      }
      for (const [ms, g] of [[11, 0.5], [17, 0.35], [23, 0.28], [31, 0.2]]) { const i = Math.floor(ctx.sampleRate * (ms + c * 3) / 1000); if (i < n) d[i] += (c ? -g : g); }
    }
    return ir;
  }
  function build(ctx) {
    const real = desc.get.call(ctx);
    const input = ctx.createGain();
    try { Object.defineProperty(input, 'maxChannelCount', { get: () => real.maxChannelCount }); } catch (e) { /* fine */ }
    const f = (type, freq, gain, q) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = freq; if (gain !== undefined) b.gain.value = gain; if (q !== undefined) b.Q.value = q; return b; };
    const hp = f('highpass', 30, undefined, 0.7), warm = f('lowshelf', 140, 1.5), mud = f('peaking', 340, -1.2, 1), harsh = f('peaking', 3600, -2.5, 1.1), air = f('highshelf', 11500, -1.5);
    const glue = ctx.createDynamicsCompressor();
    glue.threshold.value = -22 + 8 * (1 - cfg.glue); glue.knee.value = 14; glue.ratio.value = 1 + 1.8 * cfg.glue; glue.attack.value = 0.008; glue.release.value = 0.2;
    const makeup = ctx.createGain(); makeup.gain.value = 1 + 0.12 * cfg.glue;
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -2.5; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.0015; lim.release.value = 0.09;
    input.connect(hp).connect(warm).connect(mud).connect(harsh).connect(air).connect(glue).connect(makeup).connect(lim).connect(real);
    if (cfg.verb > 0) {
      const send = ctx.createGain(); send.gain.value = cfg.verb;
      const pre = ctx.createBiquadFilter(); pre.type = 'highpass'; pre.frequency.value = 220;
      const conv = ctx.createConvolver(); conv.buffer = roomIR(ctx, 1.15);
      const dark = f('lowpass', 5200, undefined, 0.5);
      input.connect(send).connect(pre).connect(conv).connect(dark).connect(glue);
    }
    return { input, real };
  }
  if (desc && desc.get && desc.configurable !== false) {
    try {
      Object.defineProperty(BASE, 'destination', {
        configurable: true, enumerable: desc.enumerable,
        get() {
          if (Offline && this instanceof Offline) return desc.get.call(this); // offline renders stay untouched
          let c = chains.get(this);
          if (!c) { try { c = build(this); } catch (e) { return desc.get.call(this); } chains.set(this, c); }
          return c.input;
        },
      });
    } catch (e) { /* leave audio as it was */ }
  }

  // ---------- building blocks ----------
  const noiseBufs = new WeakMap();
  function buffers(ctx) {
    let b = noiseBufs.get(ctx);
    if (!b) {
      const n = ctx.sampleRate * 2, white = ctx.createBuffer(1, n, ctx.sampleRate), pink = ctx.createBuffer(1, n, ctx.sampleRate);
      const w = white.getChannelData(0), p = pink.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < n; i++) {
        const x = Math.random() * 2 - 1; w[i] = x;
        b0 = 0.99765 * b0 + x * 0.099; b1 = 0.963 * b1 + x * 0.2965; b2 = 0.57 * b2 + x * 1.0526;
        p[i] = (b0 + b1 + b2 + x * 0.1848) * 0.22;
      }
      b = { white, pink }; noiseBufs.set(ctx, b);
    }
    return b;
  }
  function panTo(ctx, node, pan) {
    if (!pan || !ctx.createStereoPanner) return node;
    const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); node.connect(p); return p;
  }
  function env(g, t, vol, atk, dur) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + atk);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, vol * 0.0012), t + dur);
    g.gain.linearRampToValueAtTime(0, t + dur + 0.015);
  }

  // tone(ctx, dest, freq, dur, type, vol, slideTo, at, pan): the upgraded oscillator voice
  function tone(ctx, dest, freq, dur, type, vol, to, at, pan) {
    if (!ctx || !(vol > 0.0005) || !(freq > 0)) return;
    dest = dest || ctx.destination; type = type || 'sine'; dur = Math.max(0.02, dur || 0.1);
    const t = ctx.currentTime + Math.max(0, at || 0), j = 1 + (Math.random() - 0.5) * 0.018;
    const f0 = freq * j, f1 = to ? to * j : 0;
    const buzzy = type === 'square' || type === 'sawtooth';
    const uni = dur > 0.08 && f0 < 3000 ? 2 : 1;
    const g = ctx.createGain(); env(g, t, vol, Math.min(f0 < 220 ? 0.009 : 0.005, dur * 0.3), dur);
    let head = g;
    if (buzzy) { // a filter that follows the pitch takes the fizz off square and saw waves
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.6;
      const c0 = Math.min(15000, Math.max(1600, f0 * 7)), c1 = Math.min(15000, Math.max(900, (f1 || f0) * 4));
      lp.frequency.setValueAtTime(c0, t); lp.frequency.exponentialRampToValueAtTime(c1, t + dur);
      lp.connect(g); head = lp;
    }
    for (let i = 0; i < uni; i++) {
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.type = type; o.detune.value = uni > 1 ? (i ? 7 : -7) : 0;
      o.frequency.setValueAtTime(f0, t); if (f1) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
      og.gain.value = 1 / Math.sqrt(uni);
      o.connect(og).connect(head); o.start(t); o.stop(t + dur + 0.05);
    }
    panTo(ctx, g, pan).connect(dest);
    // falling low tones are hits and drops: give them a short noise transient so they land with a snap
    if (f1 && f1 < f0 * 0.7 && f0 < 600 && dur < 0.6) noise(ctx, dest, 0.03, 2600, vol * 0.45, 'bandpass', 1.1, at, pan);
  }

  // noise(ctx, dest, dur, freq, vol, type, q, at, pan): filtered noise burst with a natural filter fall
  function noise(ctx, dest, dur, freq, vol, type, q, at, pan) {
    if (!ctx || !(vol > 0.0005)) return;
    dest = dest || ctx.destination; type = type || 'lowpass'; dur = Math.max(0.012, dur || 0.1);
    const t = ctx.currentTime + Math.max(0, at || 0), b = buffers(ctx);
    const s = ctx.createBufferSource(); s.buffer = type === 'lowpass' && freq < 1400 ? b.pink : b.white;
    s.playbackRate.value = rand(0.94, 1.06);
    const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q === undefined ? 0.8 : q;
    const fr = Math.max(40, Math.min(18000, freq || 1000));
    f.frequency.setValueAtTime(Math.min(18000, fr * 1.22), t); f.frequency.exponentialRampToValueAtTime(fr * 0.82, t + dur);
    const g = ctx.createGain(); env(g, t, vol, Math.min(0.003, dur * 0.2), dur);
    s.connect(f).connect(g); panTo(ctx, g, pan).connect(dest);
    s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  }

  // a struck metal/glass partial set (chips, coins, bells)
  function strike(ctx, dest, f, vol, at, decay, partials) {
    for (const [r, a] of partials) tone(ctx, dest, f * r, decay * (1.1 - r * 0.08), 'sine', vol * a, 0, at);
  }

  // ---------- designed sounds ----------
  const FX = {
    click: (c, d, o) => { noise(c, d, 0.018, 3800, 0.24 * o.v, 'bandpass', 3, o.at, o.pan); tone(c, d, 1900, 0.03, 'triangle', 0.05 * o.v, 0, o.at, o.pan); },
    hover: (c, d, o) => noise(c, d, 0.02, 5200, 0.06 * o.v, 'bandpass', 4, o.at),
    confirm: (c, d, o) => { tone(c, d, 880, 0.09, 'triangle', 0.09 * o.v, 0, o.at); tone(c, d, 1320, 0.14, 'sine', 0.08 * o.v, 0, (o.at || 0) + 0.06); },
    back: (c, d, o) => { tone(c, d, 660, 0.08, 'triangle', 0.08 * o.v, 0, o.at); tone(c, d, 440, 0.12, 'sine', 0.07 * o.v, 0, (o.at || 0) + 0.05); },
    error: (c, d, o) => { tone(c, d, 196, 0.16, 'square', 0.07 * o.v, 0, o.at); tone(c, d, 185, 0.22, 'square', 0.06 * o.v, 0, (o.at || 0) + 0.12); },
    chip: (c, d, o) => { const at = o.at || 0; noise(c, d, 0.012, 6000, 0.22 * o.v, 'highpass', 0.7, at); strike(c, d, rand(2300, 2700), 0.07 * o.v, at, 0.09, [[1, 1], [1.53, 0.5], [2.41, 0.3]]); if (Math.random() < 0.6) { noise(c, d, 0.01, 6500, 0.12 * o.v, 'highpass', 0.7, at + 0.035); strike(c, d, rand(2800, 3200), 0.04 * o.v, at + 0.035, 0.06, [[1, 1], [1.6, 0.4]]); } },
    card: (c, d, o) => { noise(c, d, 0.045, 2600, 0.32 * o.v, 'bandpass', 0.9, o.at, rand(-0.2, 0.2)); noise(c, d, 0.02, 900, 0.1 * o.v, 'lowpass', 0.7, (o.at || 0) + 0.03); },
    shuffle: (c, d, o) => { for (let i = 0; i < 9; i++) FX.card(c, d, { v: o.v * 0.6, at: (o.at || 0) + i * 0.035 }); },
    tick: (c, d, o) => { noise(c, d, 0.012, rand(2600, 3400), 0.14 * o.v, 'bandpass', 5, o.at); tone(c, d, rand(1100, 1300), 0.02, 'triangle', 0.03 * o.v, 0, o.at); },
    peg: (c, d, o) => { strike(c, d, rand(1600, 2600), 0.05 * o.v, o.at, 0.06, [[1, 1], [2.7, 0.25]]); noise(c, d, 0.008, 5000, 0.06 * o.v, 'highpass', 0.7, o.at); },
    reel: (c, d, o) => { tone(c, d, 150, 0.12, 'sine', 0.16 * o.v, 70, o.at); noise(c, d, 0.05, 1400, 0.12 * o.v, 'bandpass', 1.4, o.at); noise(c, d, 0.02, 4200, 0.08 * o.v, 'bandpass', 3, (o.at || 0) + 0.01); },
    dice: (c, d, o) => { const at = o.at || 0; for (let i = 0; i < 6; i++) { const k = at + i * rand(0.035, 0.07) + i * i * 0.006; noise(c, d, 0.018, rand(1800, 3600), 0.28 * o.v * (1 - i * 0.12), 'bandpass', 2.5, k, rand(-0.3, 0.3)); tone(c, d, rand(500, 900), 0.03, 'triangle', 0.05 * o.v, 0, k); } },
    coin: (c, d, o) => { strike(c, d, 1976, 0.09 * o.v, o.at, 0.12, [[1, 1], [2.0, 0.3]]); strike(c, d, 2637, 0.1 * o.v, (o.at || 0) + 0.07, 0.32, [[1, 1], [2.0, 0.25], [3.0, 0.1]]); },
    chime: (c, d, o) => (o.notes || [523, 659, 784]).forEach((f, i) => strike(c, d, f, 0.09 * o.v, (o.at || 0) + i * (o.gap || 0.09), 0.5, [[1, 1], [2, 0.32], [3.01, 0.12], [4.2, 0.05]])),
    win: (c, d, o) => { FX.chime(c, d, { v: o.v, notes: [523, 659, 784, 1047], gap: 0.09, at: o.at }); tone(c, d, 262, 0.6, 'triangle', 0.06 * o.v, 0, (o.at || 0) + 0.27); tone(c, d, 392, 0.6, 'triangle', 0.04 * o.v, 0, (o.at || 0) + 0.27); },
    bigwin: (c, d, o) => { FX.chime(c, d, { v: o.v, notes: [523, 659, 784, 1047, 784, 1047, 1319, 1568], gap: 0.085, at: o.at }); for (let i = 0; i < 10; i++) FX.coin(c, d, { v: o.v * 0.5, at: (o.at || 0) + 0.3 + i * 0.07 }); tone(c, d, 262, 1.1, 'sawtooth', 0.04 * o.v, 0, (o.at || 0) + 0.7); },
    lose: (c, d, o) => { [392, 349, 311, 262].forEach((f, i) => tone(c, d, f, 0.32, 'triangle', 0.07 * o.v, i === 3 ? f * 0.94 : 0, (o.at || 0) + i * 0.16)); },
    hit: (c, d, o) => { tone(c, d, 190, 0.12, 'sine', 0.26 * o.v, 70, o.at, o.pan); noise(c, d, 0.06, 1600, 0.18 * o.v, 'bandpass', 0.9, o.at, o.pan); },
    punch: (c, d, o) => { tone(c, d, 140, 0.16, 'sine', 0.3 * o.v, 48, o.at, o.pan); noise(c, d, 0.09, 900, 0.22 * o.v, 'lowpass', 0.8, o.at, o.pan); noise(c, d, 0.025, 3500, 0.12 * o.v, 'bandpass', 1.2, o.at, o.pan); },
    thud: (c, d, o) => { tone(c, d, 95, 0.22, 'sine', 0.3 * o.v, 40, o.at, o.pan); noise(c, d, 0.12, 400, 0.18 * o.v, 'lowpass', 0.7, o.at, o.pan); },
    explosion: (c, d, o) => { tone(c, d, 85, 0.9, 'sine', 0.38 * o.v, 28, o.at, o.pan); noise(c, d, 1.2, 700, 0.42 * o.v, 'lowpass', 0.6, o.at, o.pan); noise(c, d, 0.25, 2600, 0.2 * o.v, 'bandpass', 0.7, o.at, o.pan); noise(c, d, 1.6, 260, 0.2 * o.v, 'lowpass', 0.6, (o.at || 0) + 0.1, o.pan); },
    whoosh: (c, d, o) => { const at = o.at || 0, t = c.currentTime + at, dur = o.dur || 0.35, b = buffers(c); const s = c.createBufferSource(); s.buffer = b.pink; const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.4; f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(2600, t + dur * 0.55); f.frequency.exponentialRampToValueAtTime(700, t + dur); const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.4 * o.v, t + dur * 0.5); g.gain.linearRampToValueAtTime(0, t + dur); s.connect(f).connect(g); panTo(c, g, o.pan).connect(d || c.destination); s.start(t, Math.random()); s.stop(t + dur + 0.05); },
    swing: (c, d, o) => FX.whoosh(c, d, { v: o.v * 0.8, dur: 0.18, at: o.at, pan: o.pan }),
    pickup: (c, d, o) => { tone(c, d, 660, 0.07, 'triangle', 0.08 * o.v, 990, o.at); strike(c, d, 1320, 0.07 * o.v, (o.at || 0) + 0.06, 0.25, [[1, 1], [2, 0.25]]); },
    powerup: (c, d, o) => { tone(c, d, 300, 0.45, 'sawtooth', 0.06 * o.v, 1200, o.at); FX.chime(c, d, { v: o.v * 0.8, notes: [784, 988, 1319], gap: 0.07, at: (o.at || 0) + 0.3 }); },
    alarm: (c, d, o) => { for (let i = 0; i < (o.n || 3); i++) { const at = (o.at || 0) + i * 0.34; tone(c, d, 760, 0.16, 'square', 0.07 * o.v, 0, at); tone(c, d, 540, 0.16, 'square', 0.07 * o.v, 0, at + 0.17); } },
    powerdown: (c, d, o) => { tone(c, d, 420, 0.7, 'sawtooth', 0.07 * o.v, 55, o.at); noise(c, d, 0.12, 1200, 0.16 * o.v, 'bandpass', 1, o.at); tone(c, d, 60, 0.5, 'sine', 0.12 * o.v, 40, (o.at || 0) + 0.05); },
    countdown: (c, d, o) => { tone(c, d, 523, 0.14, 'triangle', 0.1 * o.v, 0, o.at); noise(c, d, 0.012, 4000, 0.06 * o.v, 'bandpass', 3, o.at); },
    go: (c, d, o) => { tone(c, d, 1047, 0.45, 'triangle', 0.11 * o.v, 0, o.at); tone(c, d, 523, 0.45, 'triangle', 0.07 * o.v, 0, o.at); noise(c, d, 0.3, 3000, 0.05 * o.v, 'highpass', 0.7, o.at); },
    goal: (c, d, o) => { FX.explosion(c, d, { v: o.v * 0.6, at: o.at }); FX.chime(c, d, { v: o.v, notes: [523, 659, 784, 1047, 1319], gap: 0.08, at: (o.at || 0) + 0.1 }); },
    jump: (c, d, o) => { tone(c, d, 260, 0.14, 'triangle', 0.08 * o.v, 520, o.at); noise(c, d, 0.05, 1200, 0.05 * o.v, 'bandpass', 1, o.at); },
    land: (c, d, o) => { tone(c, d, 120, 0.1, 'sine', 0.14 * o.v, 60, o.at); noise(c, d, 0.06, 700, 0.12 * o.v, 'lowpass', 0.7, o.at); },
    step: (c, d, o) => { noise(c, d, 0.05, rand(500, 900), 0.12 * o.v, 'lowpass', 0.8, o.at, o.pan); noise(c, d, 0.02, rand(2000, 3000), 0.04 * o.v, 'bandpass', 1.5, (o.at || 0) + 0.008, o.pan); },
    laser: (c, d, o) => { tone(c, d, 1400, 0.14, 'sawtooth', 0.07 * o.v, 280, o.at, o.pan); tone(c, d, 1405, 0.14, 'square', 0.03 * o.v, 290, o.at, o.pan); },
    shot: (c, d, o) => { noise(c, d, 0.03, 4200, 0.32 * o.v, 'highpass', 0.7, o.at, o.pan); noise(c, d, 0.16, 1100, 0.34 * o.v, 'lowpass', 0.7, o.at, o.pan); tone(c, d, 150, 0.12, 'sine', 0.24 * o.v, 55, o.at, o.pan); noise(c, d, 0.5, 600, 0.06 * o.v, 'lowpass', 0.6, (o.at || 0) + 0.05, o.pan); },
    splash: (c, d, o) => { noise(c, d, 0.35, 1800, 0.22 * o.v, 'bandpass', 0.6, o.at); for (let i = 0; i < 5; i++) tone(c, d, rand(600, 1400), 0.06, 'sine', 0.03 * o.v, rand(1500, 2600), (o.at || 0) + 0.05 + i * 0.04); },
    task: (c, d, o) => { FX.chime(c, d, { v: o.v, notes: [660, 880, 1320], gap: 0.07, at: o.at }); },
    vote: (c, d, o) => { FX.click(c, d, o); tone(c, d, 440, 0.08, 'triangle', 0.06 * o.v, 0, (o.at || 0) + 0.01); },
    vent: (c, d, o) => { noise(c, d, 0.18, 900, 0.22 * o.v, 'bandpass', 1.4, o.at); tone(c, d, 160, 0.16, 'square', 0.05 * o.v, 90, o.at); noise(c, d, 0.05, 3000, 0.1 * o.v, 'bandpass', 2, (o.at || 0) + 0.12); },
    kill: (c, d, o) => { noise(c, d, 0.05, 2200, 0.3 * o.v, 'bandpass', 1, o.at); tone(c, d, 140, 0.4, 'sawtooth', 0.12 * o.v, 45, o.at); tone(c, d, 70, 0.6, 'sine', 0.22 * o.v, 35, (o.at || 0) + 0.04); noise(c, d, 0.5, 500, 0.14 * o.v, 'lowpass', 0.7, (o.at || 0) + 0.05); },
    boost: (c, d, o) => { noise(c, d, 0.35, 2200, 0.16 * o.v, 'bandpass', 0.8, o.at); tone(c, d, 180, 0.35, 'sawtooth', 0.05 * o.v, 360, o.at); },
    horn: (c, d, o) => { tone(c, d, 392, 0.38, 'sawtooth', 0.07 * o.v, 0, o.at); tone(c, d, 494, 0.38, 'sawtooth', 0.055 * o.v, 0, o.at); },
  };
  function fx(ctx, dest, name, opts) {
    const f = FX[name]; if (!ctx || !f) return;
    const o = Object.assign({ v: 1 }, opts || {});
    try { f(ctx, dest || ctx.destination, o); } catch (e) { /* never let a sound break a game */ }
  }

  window.SFXEngine = { tone, noise, fx, names: Object.keys(FX), config: cfg };
})();
