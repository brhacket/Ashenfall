// Procedural WebAudio SFX — no audio assets needed.
const SFX = {
  ctx: null, master: null, noiseBuf: null, enabled: true, windStarted: false,

  init() {
    if (this.ctx) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.enabled ? 0.5 : 0;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 2;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.startWind();
    } catch (e) { /* audio unavailable */ }
  },
  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); },
  setEnabled(on) {
    this.enabled = on;
    if (this.master) this.master.gain.value = on ? 0.5 : 0;
  },
  startWind() {
    if (!this.ctx || this.windStarted) return;
    this.windStarted = true;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf; src.loop = true;
    const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380;
    const g = this.ctx.createGain(); g.gain.value = 0.045;
    const lfo = this.ctx.createOscillator(); lfo.frequency.value = 0.09;
    const lfoG = this.ctx.createGain(); lfoG.gain.value = 0.028;
    lfo.connect(lfoG); lfoG.connect(g.gain);
    src.connect(lp); lp.connect(g); g.connect(this.master);
    src.start(); lfo.start();
  },
  noise(dur, filterType, f0, f1, vol, Q = 1) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf;
    s.playbackRate.value = 0.7 + Math.random() * 0.6;
    const f = this.ctx.createBiquadFilter(); f.type = filterType; f.Q.value = Q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master);
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
  },
  tone(type, f0, f1, dur, vol, delay = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(15, f1), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.05);
  },
  volAt(dist, base) { return base * Math.max(0, Math.min(1, 1 - (dist || 0) / 30)); },

  swing(vol = 1, heavy = false) {
    this.noise(heavy ? 0.28 : 0.16, 'bandpass', heavy ? 900 : 1400, heavy ? 140 : 260, 0.34 * vol, 1.4);
  },
  windup(dist) { this.noise(0.14, 'bandpass', 2600, 1800, this.volAt(dist, 0.10), 3); },
  hit(heavy = false) {
    const v = heavy ? 0.5 : 0.32;
    [521, 877, 1244, 2093].forEach(f => this.tone('triangle', f * (0.9 + Math.random() * 0.2), f * 0.7, 0.16, v * 0.32));
    this.noise(0.09, 'highpass', 2400, 3000, v * 0.5);
    this.tone('sine', 150, 55, 0.14, v * 0.8);
  },
  parry() {
    [1800, 2470, 3310, 4400].forEach(f => this.tone('sine', f, f * 0.92, 0.55, 0.16));
    this.hit(true);
    this.tone('sine', 880, 880, 0.7, 0.12, 0.02);
  },
  stagger() {
    [240, 392, 587].forEach(f => this.tone('square', f, f * 0.6, 0.22, 0.10));
    this.noise(0.18, 'lowpass', 900, 200, 0.3);
  },
  hurt() {
    this.tone('sawtooth', 120, 45, 0.2, 0.4);
    this.noise(0.16, 'lowpass', 1100, 250, 0.35);
  },
  rollS() { this.noise(0.26, 'lowpass', 700, 180, 0.20); },
  step() { this.noise(0.07, 'lowpass', 500, 200, 0.05); },
  drink() {
    this.tone('sine', 620, 940, 0.3, 0.14);
    this.tone('sine', 830, 1240, 0.35, 0.10, 0.14);
    this.noise(0.3, 'bandpass', 500, 900, 0.05, 2);
  },
  heal() { this.tone('sine', 523, 784, 0.9, 0.07); },
  pickup() { [880, 1174, 1568].forEach((f, i) => this.tone('sine', f, f, 0.5, 0.10, i * 0.07)); },
  stain() { [660, 523, 392].forEach((f, i) => this.tone('sine', f, f * 0.98, 0.6, 0.11, i * 0.09)); },
  lockS() { this.tone('square', 1250, 900, 0.06, 0.08); },
  deny() { this.tone('square', 150, 120, 0.08, 0.10); },
  pop() { this.noise(0.04, 'bandpass', 1700, 1200, 0.10, 2); },
  alert(dist) { this.tone('sawtooth', 170, 105, 0.22, this.volAt(dist, 0.16)); },
  roar(big = true) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const shaper = this.ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(2.6 * x); }
    shaper.curve = curve;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(big ? 0.9 : 0.4, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + (big ? 1.6 : 0.9));
    shaper.connect(g); g.connect(this.master);
    [68, 103, 51].forEach(f => {
      const o = this.ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(f * 1.3, t);
      o.frequency.exponentialRampToValueAtTime(f * 0.55, t + (big ? 1.5 : 0.8));
      o.connect(shaper); o.start(t); o.stop(t + 1.7);
    });
    this.noise(big ? 1.4 : 0.7, 'lowpass', 700, 150, big ? 0.5 : 0.2);
    this.tone('sine', 46, 30, big ? 1.5 : 0.8, 0.6);
  },
  slam() {
    this.tone('sine', 95, 32, 0.5, 0.9);
    this.noise(0.4, 'lowpass', 1600, 120, 0.55);
  },
  deathSting() {
    [98, 147, 185].forEach((f, i) => this.tone('sine', f, f * 0.97, 2.6, 0.20, i * 0.12));
    this.noise(2.2, 'bandpass', 300, 90, 0.12, 1);
  },
  victory() {
    [261, 329, 392, 523, 659].forEach((f, i) => this.tone('sine', f, f, 3.2, 0.13, i * 0.13));
    this.tone('sine', 130, 130, 3.2, 0.18, 0.1);
  },
  restChord() {
    [196, 246, 294, 392, 587].forEach((f, i) => this.tone('sine', f, f, 2.6, 0.09, i * 0.08));
  },
};

export default SFX;
