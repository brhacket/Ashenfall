// Procedural WebAudio SFX — no audio assets needed.
//
// The mix is built like a tiny studio chain:
//   sources -> master gain -> compressor -> destination
//           -> stereo pan -> generated cathedral convolution reverb -> master
//
// Combat sounds are layered on purpose (transient click + low body thump +
// inharmonic metal partials + cloth/leather noise). Single oscillators sound
// like UI blips; layered, pitch-randomised one-shots sound like materials
// being struck in a stone space.
const SFX = {
  ctx: null, master: null, comp: null, convolver: null, noiseBuf: null, ambGain: null, _stepVar: 0,
  enabled: true, windStarted: false,

  init() {
    if (this.ctx) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();

      this.master = this.ctx.createGain();
      this.master.gain.value = this.enabled ? 0.52 : 0;

      this.comp = this.ctx.createDynamicsCompressor();
      this.comp.threshold.value = -18;
      this.comp.knee.value = 18;
      this.comp.ratio.value = 7;
      this.comp.attack.value = 0.003;
      this.comp.release.value = 0.24;

      this.master.connect(this.comp);
      this.comp.connect(this.ctx.destination);

      // Generated stereo cathedral impulse: decaying noise, ~2.4 s tail.
      const sr = this.ctx.sampleRate;
      const len = Math.floor(sr * 2.4);
      const ir = this.ctx.createBuffer(2, len, sr);
      for (let ch = 0; ch < 2; ch++) {
        const d = ir.getChannelData(ch);
        for (let i = 0; i < len; i++) {
          const t = i / len;
          d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 2.6) * Math.exp(-3.2 * t);
        }
      }
      this.convolver = this.ctx.createConvolver();
      this.convolver.buffer = ir;
      const wetOut = this.ctx.createGain();
      wetOut.gain.value = 0.5;
      this.convolver.connect(wetOut);
      wetOut.connect(this.master);

      const nlen = sr * 2;
      this.noiseBuf = this.ctx.createBuffer(1, nlen, sr);
      const nd = this.noiseBuf.getData(0);
      for (let i = 0; i < nlen; i++) nd[i] = Math.random() * 2 - 1;
      this.startWind();
    } catch (e) { /* audio unavailable */ }
  },

  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); },

  setEnabled(on) {
    this.enabled = on;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(on ? 0.52 : 0, this.ctx.currentTime, 0.03);
    }
  },

  // Sidechain-style duck: impacts dip the ambience bus, then it recovers over
  // ~0.4 s (300-500 ms releases avoid the pumping/seasick feel).
  duck(amount = 0.6, release = 0.45) {
    if (!this.ctx || !this.ambGain) return;
    const t = this.ctx.currentTime;
    const g = this.ambGain.gain;
    if (g.cancelScheduledValues) g.cancelScheduledValues(t);
    g.setTargetAtTime(Math.max(0.15, 1 - amount * 0.62), t, 0.015);
    g.setTargetAtTime(1, t + 0.07, Math.max(0.08, release * 0.32));
  },

  route(input, { pan = 0, wet = 0.16, dist = null } = {}) {
    if (!this.ctx || !input) return input;
    let tail = input;
    // Distance EQ: far sources lose their top end through air and stone.
    if (dist != null && this.ctx.createBiquadFilter) {
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = Math.max(550, Math.min(15000, 15000 * Math.exp(-dist / 16)));
      tail.connect(lp);
      tail = lp;
    }
    const p = Math.max(-1, Math.min(1, pan || 0));
    if (p && this.ctx.createStereoPanner) {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = p;
      tail.connect(panner);
      tail = panner;
    }
    tail.connect(this.master);
    if (wet > 0 && this.convolver) {
      const send = this.ctx.createGain();
      send.gain.value = wet;
      tail.connect(send);
      send.connect(this.convolver);
    }
    return tail;
  },

  startWind() {
    if (!this.ctx || this.windStarted) return;
    this.windStarted = true;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf; src.loop = true;
    const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 360;
    const g = this.ctx.createGain(); g.gain.value = 0.04;
    const lfo = this.ctx.createOscillator(); lfo.frequency.value = 0.09;
    const lfoG = this.ctx.createGain(); lfoG.gain.value = 0.024;
    lfo.connect(lfoG); lfoG.connect(g.gain);
    src.connect(lp); lp.connect(g);
    this.ambGain = this.ctx.createGain(); this.ambGain.gain.value = 1;
    g.connect(this.ambGain);
    this.route(this.ambGain, { wet: 0.28 });
    src.start(); lfo.start();
  },

  noise(dur, filterType, f0, f1, vol, Q = 1, opts = {}) {
    if (!this.ctx || vol <= 0.001) return;
    const t = this.ctx.currentTime + (opts.delay || 0);
    vol *= 0.9 + Math.random() * 0.2; // per-hit level wobble: no two hits identical
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    s.playbackRate.value = opts.rate ?? (0.75 + Math.random() * 0.55);
    const f = this.ctx.createBiquadFilter(); f.type = filterType; f.Q.value = Q;
    f.frequency.setValueAtTime(Math.max(20, f0), t);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(0.008, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g);
    this.route(g, opts);
    s.start(t, Math.random() * 1.4);
    s.stop(t + dur + 0.05);
  },

  tone(type, f0, f1, dur, vol, delay = 0, opts = {}) {
    if (!this.ctx || vol <= 0.001) return;
    const t = this.ctx.currentTime + delay + (opts.delay || 0);
    const o = this.ctx.createOscillator();
    o.type = type;
    // Acoustic variance: +-5% pitch / +-8% volume on repeated one-shots stops
    // the machine-gun effect. Musical cues pass pitchLock to stay in tune.
    const pf = opts.pitchLock ? 1 : 1 + (Math.random() - 0.5) * (opts.jitter ?? 0.10);
    o.frequency.setValueAtTime(Math.max(15, f0 * pf), t);
    o.frequency.exponentialRampToValueAtTime(Math.max(15, f1 * pf), t + dur);
    const g = this.ctx.createGain();
    if (!opts.pitchLock) vol *= 0.92 + Math.random() * 0.16;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(0.006, dur * 0.18));
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    this.route(g, opts);
    o.start(t); o.stop(t + dur + 0.05);
  },

  thump(vol, f0, f1, dur, opts = {}) {
    this.tone('sine', f0, f1, dur, vol, 0, opts);
  },

  metal(intensity = 0.3, base = 620, decay = 0.45, opts = {}) {
    // Inharmonic partials — real struck metal is not a harmonic stack.
    const ratios = [1, 1.485, 2.09, 2.94, 4.16];
    const gains = [1, 0.55, 0.34, 0.17, 0.07];
    ratios.forEach((r, i) => {
      const f = base * r * (1 + (Math.random() - 0.5) * 0.015);
      this.tone('sine', f, f * 0.94, decay * (1 - i * 0.1), intensity * gains[i], 0, opts);
    });
  },

  volAt(dist, base = 1) {
    const d = Math.max(0, dist || 0);
    return base * Math.exp(-d / 17);
  },

  // Soft preparatory cue when the player commits to an attack.
  attackCue(type = 'light') {
    if (type === 'heavy') {
      this.noise(0.2, 'bandpass', 480, 950, 0.07, 2, { wet: 0.12 });
      this.tone('triangle', 132, 88, 0.14, 0.045, 0, { wet: 0.08 });
    } else {
      this.noise(0.12, 'bandpass', 820, 1250, 0.04, 2, { wet: 0.1 });
    }
  },

  windup(dist = 10, type = 'enemy', pan = 0, boss = false) {
    const v = this.volAt(dist, 1);
    if (v <= 0.015) return;
    const o = { pan, wet: 0.2, dist };
    // armour creak + cloth strain as the enemy raises the weapon
    this.noise(type === 'slam' ? 0.32 : 0.22, 'bandpass', 680, 1280, 0.13 * v, 4, { ...o, rate: 0.7 });
    this.noise(0.18, 'lowpass', 700, 260, 0.09 * v, 1, { ...o, rate: 0.9 });
    if (boss) {
      this.tone('sawtooth', 58, 43, 0.38, 0.11 * v, 0, { wet: 0.25, pan, dist });
      this.tone('sawtooth', 87, 61, 0.3, 0.06 * v, 0.03, { wet: 0.25, pan, dist });
    }
  },

  swing(vol = 1, heavy = false, type = null, opts = {}) {
    if (!this.ctx) return;
    type = type || (heavy ? 'heavy' : 'light');
    const pan = opts.pan || 0;
    if (type === 'sweep') {
      this.noise(0.34, 'bandpass', 520, 2300, 0.3 * vol, 1.1, { pan, wet: 0.16, rate: 0.9 });
      this.noise(0.26, 'bandpass', 2600, 480, 0.17 * vol, 1.3, { pan, wet: 0.16, delay: 0.07, rate: 1.1 });
      return;
    }
    if (type === 'slam') {
      this.noise(0.36, 'bandpass', 1050, 125, 0.44 * vol, 1.0, { pan, wet: 0.2, rate: 0.85 });
      this.thump(0.24 * vol, 110, 44, 0.2, { pan, wet: 0.12, delay: 0.04 });
      return;
    }
    if (heavy) {
      this.noise(0.3, 'bandpass', 950, 120, 0.5 * vol, 1.1, { pan, wet: 0.18, rate: 0.85 });
      this.noise(0.2, 'lowpass', 620, 150, 0.18 * vol, 1, { pan, wet: 0.1, rate: 0.8 });
    } else {
      this.noise(0.17, 'bandpass', 1500, 260, 0.34 * vol, 1.3, { pan, wet: 0.14, rate: 1.05 });
    }
  },

  hit(heavy = false, opts = {}) {
    if (!this.ctx) return;
    const power = opts.power ?? (heavy ? 1.05 : 0.62);
    const pan = opts.pan || 0;
    const wet = opts.wet ?? 0.22;
    if (heavy) this.duck(0.4, 0.4);
    // 1) attack transient (the "crack")
    this.noise(heavy ? 0.07 : 0.045, 'highpass', 2400, 4200, 0.4 * power, 1, { pan, wet: 0.1, rate: 1.2 });
    // 2) body of the impact (armour/cloth thud)
    this.noise(heavy ? 0.17 : 0.1, 'lowpass', heavy ? 2300 : 1750, 280, 0.52 * power, 1, { pan, wet, rate: 0.9 });
    // 3) low weight
    this.thump((heavy ? 0.78 : 0.48) * power, heavy ? 152 : 184, 42, heavy ? 0.24 : 0.15, { pan, wet: 0.14 });
    // 4) metal partials (the "ring" that sells armour)
    this.metal((heavy ? 0.3 : 0.18) * power, heavy ? 455 : 615, heavy ? 0.42 : 0.28, { pan, wet });
    // 5) a second, slightly delayed armour clank — layered hits feel physical
    this.metal((heavy ? 0.16 : 0.09) * power, (heavy ? 830 : 1020) * (0.9 + Math.random() * 0.25), 0.22, { pan, wet, delay: 0.018 });
    if (heavy) this.noise(0.28, 'lowpass', 520, 90, 0.2 * power, 1, { pan, wet: 0.18, delay: 0.015, rate: 0.75 });
  },

  parry(opts = {}) {
    const pan = opts.pan || 0;
    this.duck(0.85, 0.5);
    this.noise(0.05, 'highpass', 3200, 5200, 0.4, 1, { pan, wet: 0.1, rate: 1.3 });
    this.metal(0.42, 760, 0.95, { pan, wet: 0.5 });
    this.thump(0.28, 190, 60, 0.18, { pan, wet: 0.18 });
    this.tone('sine', 1174, 1174, 1.0, 0.09, 0.015, { pan, wet: 0.55, pitchLock: true });
  },

  stagger(opts = {}) {
    const pan = opts.pan || 0;
    this.metal(0.3, 238, 0.7, { pan, wet: 0.35 });
    this.noise(0.2, 'lowpass', 950, 180, 0.3, 1, { pan, wet: 0.25, rate: 0.85 });
    this.thump(0.34, 120, 40, 0.28, { pan, wet: 0.2 });
    this.tone('square', 176, 92, 0.24, 0.08, 0, { pan, wet: 0.2 });
  },

  hurt(amount = 25, opts = {}) {
    if (!this.ctx) return;
    const power = Math.max(0.5, Math.min(1.35, (amount || 25) / 30));
    const pan = opts.pan || 0;
    this.duck(0.5, 0.45);
    this.thump(0.55 * power, 138, 38, 0.22, { pan, wet: 0.14 });
    this.noise(0.15, 'lowpass', 1250, 210, 0.32 * power, 1, { pan, wet: 0.16, rate: 0.9 });
    this.noise(0.11, 'bandpass', 950, 340, 0.17 * power, 1.4, { pan, wet: 0.12, rate: 1.1 });
    this.metal(0.17 * power, 310, 0.24, { pan, wet: 0.22 });
    this.noise(0.05, 'highpass', 2400, 3600, 0.12 * power, 1, { pan, wet: 0.08, rate: 1.2 });
    this.tone('sawtooth', 96, 47, 0.17, 0.1 * power, 0, { pan, wet: 0.1 });
  },

  perfectDodge(opts = {}) {
    this.noise(0.38, 'bandpass', 520, 3200, 0.2, 1.2, { wet: 0.4, ...(opts.pan ? { pan: opts.pan } : {}) });
    this.tone('sine', 1567, 1567, 0.22, 0.06, 0.02, { wet: 0.5, pitchLock: true });
    this.tone('sine', 2217, 2217, 0.3, 0.045, 0.07, { wet: 0.55, pitchLock: true });
  },

  rollS() {
    this.noise(0.24, 'lowpass', 680, 170, 0.17, 1, { wet: 0.12, rate: 0.9 });
    this.noise(0.12, 'bandpass', 380, 150, 0.1, 1, { wet: 0.12, delay: 0.14, rate: 0.8 });
  },

  step(v = 1, opts = {}) {
    const o = { wet: 0.1, ...opts };
    // Round-robin takes (never the same variant twice in a row) plus jitter:
    // heel tick + sole thud + a whisper of displaced ash/dust.
    const variant = (this._stepVar = ((this._stepVar || 0) + 1) % 4);
    const bp = [820, 940, 1080, 760][variant];
    this.noise(0.03, 'highpass', 1800, 2600, 0.05 * v, 1, { ...o, rate: 1.2 + variant * 0.08 });
    this.noise(0.08, 'lowpass', 400 + variant * 55 + Math.random() * 120, 150, 0.1 * v, 1,
      { ...o, rate: 0.8 + variant * 0.07 + Math.random() * 0.2 });
    this.noise(0.12, 'bandpass', bp, 500, 0.03 * v, 1, { ...o, delay: 0.02, rate: 1.05 });
  },

  // ---- ambient world events (scheduled from the game loop) ----
  drip(pan = 0, vol = 0.5) {
    const v = 0.16 * vol;
    if (v <= 0.004) return;
    this.tone('sine', 920 + Math.random() * 180, 430, 0.09, v, 0, { pan, wet: 0.85 });
    this.noise(0.03, 'highpass', 2600, 3400, v * 0.5, 1, { pan, wet: 0.5 });
  },
  rat(pan = 0, vol = 0.5) {
    // Scamper cue. Deliberately noise-only: earlier tonal sine "squeaks"
    // at 2-3 kHz read unmistakably as birdsong in a night arena; rats in the
    // rubble are communicated by pattering ticks + rustle instead.
    const v = 0.13 * vol;
    if (v <= 0.004) return;
    const ticks = 7 + (Math.random() * 6 | 0);
    for (let i = 0; i < ticks; i++) {
      const t = i * (0.045 + Math.random() * 0.03);
      this.noise(0.03, 'bandpass', 750 + Math.random() * 700, 500, v * (0.5 + Math.random() * 0.5), 3,
        { pan, wet: 0.18, delay: t, rate: 1.4 });
    }
    this.noise(0.3, 'bandpass', 1100, 700, v * 0.55, 1.2, { pan, wet: 0.12, rate: 1.1 });
    this.noise(0.16, 'lowpass', 650, 280, v * 0.4, 1, { pan, wet: 0.1, delay: 0.05, rate: 0.9 });
  },
  chain(pan = 0, vol = 0.5) {
    const v = 0.2 * vol;
    if (v <= 0.004) return;
    this.metal(v * 0.5, 190 + Math.random() * 60, 0.8, { pan, wet: 0.55, delay: Math.random() * 0.05 });
    this.noise(0.3, 'bandpass', 1400, 900, v * 0.35, 2, { pan, wet: 0.4, rate: 0.8 });
  },
  stoneSettle(pan = 0, vol = 0.5) {
    const v = 0.3 * vol;
    if (v <= 0.004) return;
    this.noise(0.22, 'lowpass', 620, 140, v, 1, { pan, wet: 0.45, rate: 0.7 });
    this.thump(v * 0.55, 82, 38, 0.2, { pan, wet: 0.35 });
  },

  drink() {
    this.tone('sine', 620, 940, 0.3, 0.12, 0, { wet: 0.25, pitchLock: true });
    this.tone('sine', 830, 1240, 0.35, 0.1, 0.14, { wet: 0.25, pitchLock: true });
    this.noise(0.3, 'bandpass', 500, 900, 0.045, 2, { wet: 0.18 });
  },
  heal() { this.tone('sine', 523, 784, 0.9, 0.06, 0, { wet: 0.4, pitchLock: true }); },
  pickup() { [880, 1174, 1568].forEach((f, i) => this.tone('sine', f, f, 0.5, 0.09, i * 0.07, { wet: 0.35, pitchLock: true })); },
  stain() { [660, 523, 392].forEach((f, i) => this.tone('sine', f, f * 0.98, 0.6, 0.1, i * 0.09, { wet: 0.4, pitchLock: true })); },
  lockS() { this.tone('square', 1250, 900, 0.06, 0.07, 0, { wet: 0.15 }); },
  deny() { this.tone('square', 150, 118, 0.08, 0.09, 0, { wet: 0.08 }); },
  pop(v = 1, opts = {}) { this.noise(0.04, 'bandpass', 1700, 1200, 0.1 * v, 2, { wet: 0.25, ...opts }); },
  alert(dist = 10, pan = 0) {
    const v = this.volAt(dist, 0.15);
    this.tone('sawtooth', 168, 104, 0.22, v, 0, { pan, wet: 0.25 });
  },

  roar(big = true, opts = {}) {
    if (!this.ctx) return;
    const pan = opts.pan || 0;
    this.duck(big ? 0.65 : 0.5, big ? 0.6 : 0.45);
    const t = this.ctx.currentTime;
    const shaper = this.ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(2.6 * x); }
    shaper.curve = curve;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(big ? 0.72 : 0.34, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + (big ? 1.6 : 0.9));
    shaper.connect(g);
    this.route(g, { pan, wet: 0.4 });
    [68, 103, 51].forEach(f => {
      const o = this.ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(f * 1.3, t);
      o.frequency.exponentialRampToValueAtTime(f * 0.55, t + (big ? 1.5 : 0.8));
      o.connect(shaper); o.start(t); o.stop(t + 1.7);
    });
    this.noise(big ? 1.4 : 0.7, 'lowpass', 700, 150, big ? 0.42 : 0.18, 1, { pan, wet: 0.4, rate: 0.7 });
    this.thump(big ? 0.5 : 0.28, 46, 29, big ? 1.5 : 0.8, { pan, wet: 0.3 });
  },

  slam(opts = {}) {
    const pan = opts.pan || 0;
    this.duck(0.7, 0.5);
    this.thump(0.85, 104, 27, 0.55, { pan, wet: 0.32 });
    this.noise(0.42, 'lowpass', 1700, 95, 0.5, 1, { pan, wet: 0.3, rate: 0.8 });
    // stone debris ticks settling after the main impact
    for (let i = 0; i < 5; i++) {
      this.noise(0.05, 'bandpass', 900 + Math.random() * 1800, 480, 0.1, 2,
        { pan, wet: 0.25, delay: 0.03 + i * 0.04 + Math.random() * 0.03, rate: 1.2 });
    }
  },

  deathSting() {
    [98, 147, 185].forEach((f, i) => this.tone('sine', f, f * 0.97, 2.6, 0.17, i * 0.12, { wet: 0.5, pitchLock: true }));
    this.noise(2.2, 'bandpass', 300, 90, 0.1, 1, { wet: 0.4 });
  },
  victory() {
    [261, 329, 392, 523, 659].forEach((f, i) => this.tone('sine', f, f, 3.2, 0.11, i * 0.13, { wet: 0.45, pitchLock: true }));
    this.tone('sine', 130, 130, 3.2, 0.15, 0.1, { wet: 0.3, pitchLock: true });
  },
  restChord() {
    [196, 246, 294, 392, 587].forEach((f, i) => this.tone('sine', f, f, 2.6, 0.08, i * 0.08, { wet: 0.45, pitchLock: true }));
  },
};

export default SFX;
