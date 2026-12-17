'use strict';
// Procedural sound: everything is synthesized, no audio files.
const AUDIO = {
  ctx: null, master: null, noiseBuf: null, volume: 0.7, listener: [0, 0, 0],
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
    try {
      const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
      this.ctx = new C(); this.master = this.ctx.createGain(); this.master.gain.value = this.volume; this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 2, b = this.ctx.createBuffer(1, len, this.ctx.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = b;
      this.wind = this.loop(400, 'lowpass', 0); this.rain = this.loop(2600, 'highpass', 0); this.under = this.loop(250, 'lowpass', 0);
    } catch (e) { this.ctx = null; }
  },
  setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = v; },
  loop(freq, type, gain) {
    const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq;
    const g = this.ctx.createGain(); g.gain.value = gain; s.connect(f); f.connect(g); g.connect(this.master); s.start();
    return { g, f };
  },
  ambient(wind, rain, under) {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    this.wind.g.gain.setTargetAtTime(wind * 0.05, t, 0.5); this.wind.f.frequency.setTargetAtTime(300 + wind * 300 + Math.sin(t * 0.3) * 120, t, 0.5);
    this.rain.g.gain.setTargetAtTime(rain * 0.08, t, 0.5); this.under.g.gain.setTargetAtTime(under * 0.12, t, 0.2);
  },
  gainFor(pos, range = 24) {
    if (!pos) return 1; const d = Math.hypot(pos[0] - this.listener[0], pos[1] - this.listener[1], pos[2] - this.listener[2]);
    return Math.max(0, 1 - d / range);
  },
  burst(dur, freq, type, gain, q = 1, at = 0) {
    if (window.SFXEngine) { window.SFXEngine.noise(this.ctx, this.master, dur, freq, gain, type, q, at); return; }
    const c = this.ctx, t = c.currentTime + at, s = c.createBufferSource(); s.buffer = this.noiseBuf;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.02);
  },
  tone(f0, f1, dur, type, gain, at = 0) {
    if (window.SFXEngine) { window.SFXEngine.tone(this.ctx, this.master, f0, dur, type, gain, f1 !== f0 ? f1 : 0, at); return; }
    const c = this.ctx, t = c.currentTime + at, o = c.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
    o.connect(lp); lp.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  },
  material(def) {
    const s = def && def.sound;
    return s === 'wood' ? [500, 'bandpass', 2] : s === 'grass' ? [2400, 'highpass', 0.7] : s === 'sand' ? [3200, 'highpass', 0.5] : s === 'gravel' ? [900, 'bandpass', 0.8]
      : s === 'snow' ? [1800, 'lowpass', 0.6] : s === 'glass' ? [3800, 'bandpass', 6] : s === 'cloth' ? [700, 'lowpass', 0.5] : [1100, 'bandpass', 1.2];
  },
  body(def) { const s = def && def.sound; return s === 'wood' ? 150 : s === 'glass' ? 0 : s === 'grass' || s === 'sand' || s === 'snow' || s === 'cloth' ? 90 : 120; },
  step(def) {
    if (!this.ctx || !def) return; const [f, t, q] = this.material(def), r = 0.88 + Math.random() * 0.24, b = this.body(def);
    this.burst(0.08, f * r, t, 0.1, q); if (b) this.tone(b * r, b * 0.6, 0.06, 'sine', 0.09); this.burst(0.03, f * 2.2 * r, 'bandpass', 0.03, 1.5, 0.02);
  },
  dig(def) {
    if (!this.ctx) return; const [f, t, q] = this.material(def), r = 0.9 + Math.random() * 0.2, b = this.body(def);
    this.burst(0.1, f * 0.8 * r, t, 0.2, q); this.burst(0.015, 3800 * r, 'bandpass', 0.08, 2); if (b) this.tone(b * 1.3 * r, b * 0.7, 0.07, 'sine', 0.1);
  },
  breakBlock(def) {
    if (!this.ctx) return; const [f, t, q] = this.material(def);
    const b = this.body(def); if (b) this.tone(b * 1.6, b * 0.6, 0.16, 'sine', 0.22);
    for (let i = 0; i < 4; i++) this.burst(0.16, f * (0.7 + Math.random() * 0.5), t, 0.26, q, i * 0.03 + Math.random() * 0.02);
    for (let i = 0; i < 3; i++) this.burst(0.03, 1500 + Math.random() * 2500, 'bandpass', 0.06, 2, 0.12 + i * 0.05 + Math.random() * 0.04); // crumbs
    if (def && def.sound === 'glass') for (let i = 0; i < 5; i++) this.tone(2000 + Math.random() * 3000, 1500, 0.2, 'sine', 0.05, i * 0.03);
  },
  play(name, pos) {
    if (!this.ctx) return; const g = this.gainFor(pos, name === 'explode' ? 70 : /^(dragon|firework|endPortal)/.test(name) ? 140 : 24); if (g <= 0) return;
    switch (name) {
      case 'place': this.tone(170, 80, 0.09, 'sine', 0.28 * g); this.burst(0.07, 800, 'bandpass', 0.24 * g, 1.6); this.burst(0.015, 3500, 'bandpass', 0.06 * g, 2.5, 0.01); break;
      case 'hurt': window.SFXEngine.fx(this.ctx, this.master, 'punch', { v: 1.1 * g }); this.tone(330, 190, 0.2, 'sawtooth', 0.07 * g, 0.02); break;
      case 'land': window.SFXEngine.fx(this.ctx, this.master, 'land', { v: 1.4 * g }); break;
      case 'splash': window.SFXEngine.fx(this.ctx, this.master, 'splash', { v: 1.3 * g }); this.burst(0.5, 500, 'lowpass', 0.15 * g, 0.7, 0.05); break;
      case 'eat': for (let i = 0; i < 4; i++) { const k = i * 0.16 + Math.random() * 0.03; this.burst(0.06, 1500 + Math.random() * 900, 'bandpass', 0.2 * g, 1.6, k); this.burst(0.03, 4200, 'highpass', 0.06 * g, 0.7, k + 0.01); this.tone(130, 90, 0.05, 'sine', 0.06 * g, k); } break;
      case 'pop': window.SFXEngine.fx(this.ctx, this.master, 'pickup', { v: 1.2 * g }); break;
      case 'craft': this.burst(0.05, 900, 'bandpass', 0.2 * g, 2); this.tone(160, 100, 0.08, 'sine', 0.15 * g); this.burst(0.04, 1300, 'bandpass', 0.16 * g, 2, 0.09); window.SFXEngine.fx(this.ctx, this.master, 'pickup', { v: 0.6 * g, at: 0.14 }); break;
      case 'swing': window.SFXEngine.fx(this.ctx, this.master, 'swing', { v: 0.6 * g }); break;
      case 'hit': window.SFXEngine.fx(this.ctx, this.master, 'hit', { v: 1.2 * g }); break;
      case 'pig': { const b = 220 + Math.random() * 60; this.tone(b, b * 0.7, 0.16, 'square', 0.08 * g); this.tone(b * 1.1, b * 0.8, 0.14, 'square', 0.06 * g, 0.2); break; }
      case 'zombie': { const b = 90 + Math.random() * 30; this.tone(b, b * 0.75, 0.9, 'sawtooth', 0.1 * g); this.tone(b * 1.5, b, 0.7, 'sawtooth', 0.05 * g, 0.1); this.burst(0.8, 500, 'bandpass', 0.08 * g, 2.5, 0.05); break; } // a wet groan
      case 'zombieHurt': this.tone(160, 90, 0.3, 'sawtooth', 0.14 * g); break;
      case 'break': this.tone(900, 300, 0.25, 'triangle', 0.1 * g); this.burst(0.2, 2000, 'highpass', 0.15 * g); break;
      case 'click': window.SFXEngine.fx(this.ctx, this.master, 'click', { v: 0.8 }); break;
      case 'skeleton': for (let i = 0; i < 5; i++) this.burst(0.05, 1600 + Math.random() * 1600, 'bandpass', 0.14 * g, 5, i * 0.06); break; // rattling bones
      case 'skeletonHurt': for (let i = 0; i < 3; i++) this.burst(0.06, 2200, 'bandpass', 0.22 * g, 4, i * 0.05); this.tone(500, 300, 0.12, 'square', 0.04 * g); break;
      case 'spider': this.burst(0.35, 1300, 'bandpass', 0.12 * g, 1.5); this.burst(0.25, 2600, 'highpass', 0.06 * g, 1, 0.1); break;
      case 'spiderHurt': this.burst(0.2, 1800, 'bandpass', 0.2 * g, 2); this.tone(700, 400, 0.15, 'sawtooth', 0.05 * g); break;
      case 'creeperHurt': this.burst(0.15, 900, 'lowpass', 0.3 * g); break;
      case 'fuse': this.burst(1.5, 5200, 'highpass', 0.22 * g, 0.6); this.burst(1.5, 3000, 'bandpass', 0.08 * g, 1); break; // the hiss
      case 'explode': // a crack, a deep boom and rubble
        window.SFXEngine.fx(this.ctx, this.master, 'explosion', { v: 1.5 * g }); this.burst(1.6, 160, 'lowpass', 0.5 * g, 0.7);
        for (let i = 0; i < 6; i++) this.burst(0.2, 700 + Math.random() * 900, 'bandpass', 0.18 * g, 1, 0.15 + i * 0.09); break;
      case 'villager': { const b = 260 + Math.random() * 60; this.tone(b, b * 1.25, 0.12, 'sawtooth', 0.05 * g); this.tone(b * 1.2, b * 0.9, 0.18, 'sawtooth', 0.05 * g, 0.12); break; } // hrmm
      case 'villagerHurt': this.tone(320, 220, 0.2, 'sawtooth', 0.08 * g); break;
      case 'trade': this.tone(700, 1100, 0.12, 'triangle', 0.08 * g); this.tone(1100, 1400, 0.1, 'triangle', 0.06 * g, 0.08); break;
      case 'bucket': this.burst(0.25, 900, 'bandpass', 0.18 * g, 0.8); this.tone(400, 250, 0.15, 'sine', 0.06 * g); break;
      case 'lavaPop': this.burst(0.12, 300, 'lowpass', 0.2 * g); this.tone(160, 90, 0.1, 'sine', 0.08 * g); break;
      case 'chest': this.tone(200, 300, 0.3, 'sawtooth', 0.04 * g); this.burst(0.3, 600, 'bandpass', 0.16 * g, 3); this.tone(150, 90, 0.1, 'sine', 0.2 * g, 0.25); this.burst(0.06, 900, 'lowpass', 0.2 * g, 0.8, 0.25); break;
      case 'glass': for (let i = 0; i < 5; i++) this.tone(2400 + Math.random() * 1600, 1800, 0.12, 'triangle', 0.06 * g, i * 0.03); this.burst(0.15, 4000, 'highpass', 0.15 * g); break;
      case 'elytra': this.burst(0.6, 500, 'bandpass', 0.18, 0.7); break;
      case 'elytraEquip': this.burst(0.25, 900, 'bandpass', 0.2, 1.5); this.tone(300, 420, 0.2, 'triangle', 0.05); break;
      case 'enderTp': this.tone(900, 140, 0.45, 'sine', 0.14 * g); this.tone(1400, 220, 0.4, 'triangle', 0.06 * g, 0.03); break;
      case 'enderman': this.tone(140, 90, 0.9, 'sawtooth', 0.04 * g); this.tone(70, 60, 1.1, 'sine', 0.08 * g); break;
      case 'endermanHurt': this.tone(500, 160, 0.3, 'sawtooth', 0.12 * g); this.tone(900, 300, 0.25, 'square', 0.04 * g); break;
      case 'endermanScream': for (let i = 0; i < 5; i++) this.tone(600 + Math.random() * 900, 300 + Math.random() * 400, 0.35, 'sawtooth', 0.05 * g, i * 0.05); break;
      case 'silverfish': this.burst(0.12, 3500, 'bandpass', 0.15 * g, 4); this.tone(1800, 1300, 0.1, 'square', 0.03 * g); break;
      case 'shulkerShoot': this.tone(500, 900, 0.18, 'square', 0.06 * g); break;
      case 'shulkerHurt': this.tone(300, 180, 0.2, 'square', 0.1 * g); break;
      case 'shulkerClosed': this.burst(0.08, 900, 'bandpass', 0.25 * g, 3); this.tone(220, 200, 0.08, 'square', 0.05 * g); break;
      case 'shulkerHit': this.burst(0.15, 1500, 'bandpass', 0.2 * g, 2); break;
      case 'dragonGrowl': this.tone(90, 60, 1.6, 'sawtooth', 0.12 * g); this.tone(140, 80, 1.4, 'square', 0.04 * g, 0.1); this.burst(1.2, 300, 'lowpass', 0.2 * g); break;
      case 'dragonRoar': this.tone(220, 70, 2.2, 'sawtooth', 0.18 * g); this.tone(330, 110, 2, 'square', 0.06 * g); this.burst(2, 600, 'bandpass', 0.25 * g, 0.5); break;
      case 'dragonHurt': this.tone(400, 120, 0.6, 'sawtooth', 0.16 * g); this.burst(0.4, 900, 'bandpass', 0.2 * g); break;
      case 'dragonDeath': for (let i = 0; i < 6; i++) this.tone(300 - i * 30, 40, 1.4, 'sawtooth', 0.12 * g, i * 0.6); break;
      case 'dragonFlap': this.burst(0.5, 220, 'lowpass', 0.5 * g, 0.7); break;
      case 'dragonShoot': this.burst(0.6, 600, 'bandpass', 0.35 * g, 0.6); this.tone(160, 80, 0.5, 'sawtooth', 0.08 * g); break;
      case 'dragonBreath': this.burst(1.2, 1100, 'bandpass', 0.18 * g, 0.5); break;
      case 'eyeThrow': this.tone(500, 1200, 0.5, 'sine', 0.08 * g); break;
      case 'eyeDrop': this.tone(900, 500, 0.2, 'triangle', 0.08 * g); break;
      case 'eyePlace': this.burst(0.1, 600, 'bandpass', 0.3 * g); this.tone(700, 1050, 0.3, 'sine', 0.08 * g); break;
      case 'endPortalOpen': for (let i = 0; i < 4; i++) this.tone(196 * (1 + i * 0.5), 196 * (1 + i * 0.5) * 1.01, 3.5, 'sine', 0.08 * g, i * 0.2); this.burst(2.5, 400, 'lowpass', 0.3 * g); break;
      case 'pearlThrow': this.burst(0.25, 1400, 'bandpass', 0.15 * g, 1.2); break;
      case 'fireworkLaunch': this.burst(0.8, 2500, 'bandpass', 0.25 * g, 0.6); this.tone(300, 1400, 0.7, 'sine', 0.04 * g); break;
      case 'fireworkBlast': this.burst(0.4, 500, 'lowpass', 0.6 * g); this.burst(0.15, 2000, 'highpass', 0.3 * g); break;
      case 'fireworkLarge': this.burst(0.9, 260, 'lowpass', 0.8 * g); this.burst(0.25, 1600, 'bandpass', 0.3 * g); break;
      case 'fireworkTwinkle': for (let i = 0; i < 12; i++) this.burst(0.05, 3000 + Math.random() * 3000, 'bandpass', 0.12 * g, 6, i * 0.06 + Math.random() * 0.05); break;
      case 'cow': this.tone(160, 120, 0.9, 'sawtooth', 0.07 * g); this.tone(80, 70, 0.9, 'sine', 0.1 * g); break;
      case 'cowHurt': this.tone(220, 140, 0.35, 'sawtooth', 0.1 * g); break;
      case 'xp': window.SFXEngine.fx(this.ctx, this.master, 'chime', { notes: [1200 + Math.random() * 1200], v: 0.55 }); break;
      case 'levelUp': window.SFXEngine.fx(this.ctx, this.master, 'chime', { notes: [523, 659, 784, 1047, 1319], gap: 0.08, v: 1.2 }); this.tone(262, 262, 0.8, 'triangle', 0.05, 0.3); break;
      case 'enchant': for (let i = 0; i < 6; i++) this.tone(700 + i * 180, 900 + i * 220, 0.5, 'sine', 0.04, i * 0.07); break;
      case 'witherSpawn': this.tone(120, 40, 3, 'sawtooth', 0.2 * g); this.burst(2.5, 300, 'lowpass', 0.4 * g); for (let i = 0; i < 4; i++) this.tone(400 + i * 90, 100, 2, 'square', 0.03 * g, i * 0.3); break;
      case 'wither': this.tone(160, 90, 1.2, 'sawtooth', 0.07 * g); this.burst(1, 800, 'bandpass', 0.08 * g, 0.5); break;
      case 'witherShoot': this.tone(300, 120, 0.3, 'sawtooth', 0.1 * g); this.burst(0.3, 900, 'bandpass', 0.15 * g); break;
      case 'witherHurt': this.tone(260, 110, 0.4, 'sawtooth', 0.14 * g); this.tone(520, 200, 0.3, 'square', 0.04 * g); break;
      case 'witherDeath': for (let i = 0; i < 5; i++) this.tone(260 - i * 30, 40, 1.6, 'sawtooth', 0.1 * g, i * 0.4); break;
      case 'warden': this.tone(70, 55, 1.4, 'sawtooth', 0.08 * g); this.burst(1.2, 200, 'lowpass', 0.15 * g); break;
      case 'wardenAngry': this.tone(90, 50, 1.6, 'sawtooth', 0.14 * g); this.tone(180, 70, 1.2, 'square', 0.04 * g); this.burst(1.2, 260, 'lowpass', 0.25 * g); break;
      case 'wardenHurt': this.tone(140, 60, 0.6, 'sawtooth', 0.16 * g); break;
      case 'wardenSniff': for (let i = 0; i < 3; i++) this.burst(0.15, 2400, 'bandpass', 0.12 * g, 2, i * 0.22); break;
      case 'wardenListen': this.tone(900, 1400, 0.25, 'sine', 0.04 * g); this.burst(0.2, 3000, 'bandpass', 0.06 * g, 3); break;
      case 'wardenHeart': this.tone(60, 40, 0.15, 'sine', 0.35 * g); this.tone(55, 38, 0.15, 'sine', 0.25 * g, 0.18); break;
      case 'wardenHit': this.burst(0.3, 220, 'lowpass', 0.7 * g); this.tone(70, 35, 0.4, 'sine', 0.4 * g); break;
      case 'wardenBoom': this.tone(60, 300, 1.7, 'sawtooth', 0.08 * g); this.burst(1.7, 1200, 'bandpass', 0.1 * g, 0.5); this.tone(50, 30, 0.6, 'sine', 0.6 * g, 1.7); this.burst(0.5, 400, 'lowpass', 0.6 * g, 1, 1.7); break;
      case 'wardenDig': this.burst(0.3, 300 + Math.random() * 200, 'lowpass', 0.3 * g); break;
      case 'wardenEmerge': this.tone(50, 80, 3, 'sawtooth', 0.12 * g); this.burst(3, 260, 'lowpass', 0.35 * g); break;
      case 'sculkClick': this.burst(0.06, 2600, 'bandpass', 0.25 * g, 6); this.tone(1800, 2400, 0.08, 'sine', 0.05 * g); break;
      case 'shriek': for (let i = 0; i < 6; i++) this.tone(800 + Math.random() * 1200, 400 + Math.random() * 600, 1.6, 'sawtooth', 0.04 * g, i * 0.05); this.burst(1.5, 1800, 'bandpass', 0.15 * g, 0.6); break;
      case 'witch': for (let i = 0; i < 3; i++) this.tone(500 + i * 120, 700 - i * 60, 0.12, 'square', 0.04 * g, i * 0.11); break;
      case 'witchHurt': this.tone(700, 350, 0.25, 'square', 0.08 * g); break;
      case 'witchThrow': this.burst(0.2, 1400, 'bandpass', 0.15 * g, 1.2); this.tone(900, 600, 0.15, 'sine', 0.04 * g); break;
      case 'pillager': this.tone(180, 140, 0.4, 'sawtooth', 0.06 * g); this.tone(240, 160, 0.3, 'square', 0.03 * g, 0.12); break;
      case 'portal': for (let i = 0; i < 4; i++) this.tone(180 + i * 60, 90 + i * 40, 1.4, 'sawtooth', 0.04 * g, i * 0.05); this.burst(1.5, 600, 'bandpass', 0.1 * g, 3); break;
      case 'portalTrigger': this.tone(110, 330, 3.5, 'sawtooth', 0.05 * g); this.tone(165, 495, 3.5, 'triangle', 0.04 * g); break;
      case 'travel': this.tone(600, 80, 1.2, 'sawtooth', 0.08); this.burst(1, 900, 'bandpass', 0.15, 2); break;
      case 'ghast': this.tone(900 + Math.random() * 300, 500, 1.1, 'sine', 0.08 * g); this.tone(1400, 700, 0.9, 'triangle', 0.04 * g, 0.1); break;
      case 'ghastShoot': this.tone(1200, 400, 0.5, 'sawtooth', 0.1 * g); this.burst(0.3, 2000, 'bandpass', 0.15 * g, 1); break;
      case 'ghastHurt': this.tone(1600, 600, 0.6, 'sawtooth', 0.12 * g); break;
      case 'blaze': this.burst(1.2, 700, 'bandpass', 0.15 * g, 0.6); this.tone(110, 90, 1, 'sawtooth', 0.04 * g); break;
      case 'blazeHurt': this.burst(0.3, 1200, 'bandpass', 0.2 * g, 1); this.tone(300, 150, 0.25, 'square', 0.05 * g); break;
      case 'piglin': { const b = 140 + Math.random() * 40; this.tone(b, b * 0.7, 0.4, 'sawtooth', 0.09 * g); this.tone(b * 2, b, 0.2, 'square', 0.04 * g, 0.15); break; }
      case 'piglinHurt': this.tone(260, 140, 0.3, 'sawtooth', 0.12 * g); break;
      case 'slime': this.burst(0.15, 400, 'lowpass', 0.25 * g, 1); this.tone(140, 70, 0.15, 'sine', 0.1 * g); break;
      case 'golemHurt': for (let i = 0; i < 3; i++) this.burst(0.1, 1800 + i * 400, 'bandpass', 0.2 * g, 6, i * 0.04); this.tone(120, 80, 0.3, 'square', 0.06 * g); break;
      case 'golemHit': this.burst(0.2, 300, 'lowpass', 0.5 * g); this.tone(90, 50, 0.3, 'sine', 0.2 * g); break;
      case 'fireball': this.burst(0.3, 1500, 'bandpass', 0.18 * g, 0.8); break;
      case 'fireballBig': this.burst(0.5, 700, 'bandpass', 0.25 * g, 0.6); break;
      case 'bow': this.tone(180, 95, 0.14, 'triangle', 0.16 * g); this.burst(0.02, 2600, 'bandpass', 0.14 * g, 2); window.SFXEngine.fx(this.ctx, this.master, 'whoosh', { v: 0.45 * g, dur: 0.22, at: 0.01 }); break;
      case 'arrowHit': this.burst(0.02, 3000, 'bandpass', 0.2 * g, 2); this.tone(260, 120, 0.12, 'sine', 0.2 * g); this.tone(520, 480, 0.18, 'sine', 0.04 * g, 0.01); break;
      case 'ignite': this.burst(0.18, 4200, 'highpass', 0.3 * g, 0.8); this.tone(1400, 600, 0.1, 'square', 0.04 * g); break;
    }
  },
};
