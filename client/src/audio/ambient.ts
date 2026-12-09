/**
 * Procedural ambient sound (WebAudio, no assets): wind, rain, birdsong by day, crickets by night, thunder in storms,
 * plus soft chimes for town events. Muted by default; the context is only created after the visitor unmutes (a user gesture).
 */
export interface AmbientInput {
  /** 0 = deep night … 1 = full day */
  daylight: number;
  weather: string;
}

type Layer = { gain: GainNode; target: number };

export class Ambient {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private noiseBuf!: AudioBuffer;
  private layers: Record<string, Layer> = {};
  private timers: number[] = [];
  private input: AmbientInput = { daylight: 1, weather: 'clear' };
  private crickets: Array<{ osc: OscillatorNode; am: GainNode }> = [];
  private muted = true;
  private started = false;

  get isStarted() {
    return this.started;
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (!m && !this.started) this.start();
    if (!this.ctx) return;
    if (!m) void this.ctx.resume();
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(m ? 0 : 0.8, t, m ? 0.15 : 0.6);
    if (m) this.timers.push(window.setTimeout(() => this.ctx?.suspend(), 900));
  }

  update(input: AmbientInput) {
    this.input = input;
    if (!this.ctx || this.muted) return;
    const day = input.daylight;
    const night = 1 - day;
    const rain = input.weather === 'rain' ? 1 : input.weather === 'storm' ? 1.5 : 0;
    const set = (name: string, v: number) => {
      const l = this.layers[name];
      if (l) l.gain.gain.setTargetAtTime(v, this.ctx!.currentTime, 1.2);
    };
    set('wind', 0.035 + (input.weather === 'storm' ? 0.08 : input.weather === 'cloudy' || input.weather === 'fog' ? 0.02 : 0) + night * 0.012);
    set('rain', rain ? 0.05 * rain + 0.02 : 0);
    set('rainLow', rain ? 0.04 * rain : 0);
    set('hush', input.weather === 'fog' ? 0.02 : input.weather === 'snow' ? 0.03 : 0);
    // crickets only on warm, dry nights
    const cr = night > 0.5 && !rain ? 0.01 * Math.min(1, (night - 0.5) * 3) : 0;
    this.crickets.forEach((c) => c.am.gain.setTargetAtTime(cr, this.ctx!.currentTime, 1.5));
  }

  /** a soft bell: festival start, paper out */
  chime(kind: 'bell' | 'sparkle' = 'bell') {
    if (!this.ctx || this.muted) return;
    const c = this.ctx;
    const t = c.currentTime;
    const notes = kind === 'bell' ? [523.25, 659.25, 783.99] : [880, 1174.66, 1567.98];
    notes.forEach((f, i) => {
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = kind === 'bell' ? 'sine' : 'triangle';
      o.frequency.value = f;
      const s = t + i * (kind === 'bell' ? 0.22 : 0.1);
      g.gain.setValueAtTime(0, s);
      g.gain.linearRampToValueAtTime(0.07, s + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0005, s + (kind === 'bell' ? 2.2 : 0.9));
      o.connect(g).connect(this.master);
      o.start(s);
      o.stop(s + 2.4);
    });
  }

  dispose() {
    this.timers.forEach((t) => clearTimeout(t));
    this.timers = [];
    void this.ctx?.close();
    this.ctx = null;
    this.started = false;
  }

  // ---------------------------------------------------------------- internals
  private start() {
    const AC = window.AudioContext ?? (window as any).webkitAudioContext;
    if (!AC) return;
    this.started = true;
    const c = (this.ctx = new AC());
    this.master = c.createGain();
    this.master.gain.value = 0;
    this.master.connect(c.destination);
    // 3 s of noise, looped
    const len = c.sampleRate * 3;
    this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // wind: brown-ish noise through a slowly breathing low-pass
    this.noiseLayer('wind', 'lowpass', 420, 0.7, 0.035, 0.07, 120);
    // rain: hiss + softer patter
    this.noiseLayer('rain', 'highpass', 2200, 0.5, 0, 0, 0);
    this.noiseLayer('rainLow', 'bandpass', 700, 0.4, 0, 0, 0);
    this.noiseLayer('hush', 'lowpass', 250, 0.5, 0, 0, 0);
    // crickets: three high pips amplitude-modulated at insect pace
    for (let i = 0; i < 3; i++) {
      const o = c.createOscillator();
      o.type = 'sine';
      o.frequency.value = 4300 + i * 380;
      const am = c.createGain();
      am.gain.value = 0;
      const pulse = c.createGain();
      pulse.gain.value = 0.5;
      const lfo = c.createOscillator();
      lfo.type = 'square';
      lfo.frequency.value = 13 + i * 2.1;
      const lfoGain = c.createGain();
      lfoGain.gain.value = 0.5;
      lfo.connect(lfoGain).connect(pulse.gain);
      const pan = c.createStereoPanner();
      pan.pan.value = (i - 1) * 0.7;
      o.connect(pulse).connect(am).connect(pan).connect(this.master);
      o.start();
      lfo.start();
      this.crickets.push({ osc: o, am });
    }
    this.scheduleBird();
    this.scheduleThunder();
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx || this.muted) return;
      if (document.hidden) void this.ctx.suspend();
      else void this.ctx.resume();
    });
  }

  private noiseLayer(name: string, type: BiquadFilterType, freq: number, q: number, gain: number, lfoDepth: number, lfoHz: number) {
    const c = this.ctx!;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    src.loopStart = Math.random() * 2;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    g.gain.value = gain;
    src.connect(f).connect(g).connect(this.master);
    src.start();
    if (lfoDepth) {
      // slow gusts: the cut-off breathes over ~12 s
      const lfo = c.createOscillator();
      lfo.frequency.value = 1 / 12;
      const depth = c.createGain();
      depth.gain.value = lfoDepth * lfoHz * 20;
      lfo.connect(depth).connect(f.frequency);
      lfo.start();
    }
    this.layers[name] = { gain: g, target: gain };
  }

  private scheduleBird() {
    const delay = 700 + Math.random() * 3800;
    this.timers.push(
      window.setTimeout(() => {
        const { daylight, weather } = this.input;
        if (this.ctx && !this.muted && daylight > 0.35 && weather !== 'rain' && weather !== 'storm' && weather !== 'snow') this.chirp(daylight);
        this.scheduleBird();
      }, delay),
    );
  }

  private chirp(day: number) {
    const c = this.ctx!;
    const n = 2 + Math.floor(Math.random() * 4);
    const base = 2100 + Math.random() * 2300;
    const pan = c.createStereoPanner();
    pan.pan.value = Math.random() * 2 - 1;
    pan.connect(this.master);
    let t = c.currentTime + 0.02;
    for (let i = 0; i < n; i++) {
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = 'sine';
      const f0 = base * (0.9 + Math.random() * 0.3);
      const dur = 0.05 + Math.random() * 0.09;
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(f0 * (Math.random() < 0.5 ? 1.35 : 0.7), t + dur);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.028 * day, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0004, t + dur + 0.02);
      o.connect(g).connect(pan);
      o.start(t);
      o.stop(t + dur + 0.05);
      t += dur + 0.04 + Math.random() * 0.08;
    }
  }

  private scheduleThunder() {
    this.timers.push(
      window.setTimeout(() => {
        if (this.ctx && !this.muted && this.input.weather === 'storm') this.thunder();
        this.scheduleThunder();
      }, 7000 + Math.random() * 13000),
    );
  }

  private thunder() {
    const c = this.ctx!;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 180;
    const g = c.createGain();
    const t = c.currentTime;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.35, t + 0.15);
    g.gain.exponentialRampToValueAtTime(0.002, t + 3.2);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random() * 2);
    src.stop(t + 3.4);
  }
}
