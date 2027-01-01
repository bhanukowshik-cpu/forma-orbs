// Forma, MIT licence. https://github.com/bhanukowshik-cpu/forma-orbs
/**
 * Forma — voice input helpers (dependency-free).
 * Both sources return { level, low, mid, high } envelopes in 0..1 from read(dt).
 * Envelopes use time constants, so they behave the same at any frame rate.
 *
 *  MediaInput:      an audio element (TTS output or a recording), same analysis as the mic.
 *  MicrophoneInput: real input. Starts only on an explicit call, which should
 *                   come from a user gesture. Audio is analysed locally and
 *                   never leaves the device.
 *  SimulatedSpeech: a synthetic syllable/phrase envelope for demos. No audio
 *                   is produced, and it must be labelled as simulated in UI.
 */

const ATTACK = 0.09, RELEASE = 0.32; // seconds

class Envelope {
  constructor(attack = ATTACK, release = RELEASE) { this.a = attack; this.r = release; this.v = 0; }
  push(x, dt) {
    const tau = x > this.v ? this.a : this.r;
    this.v += (x - this.v) * (1 - Math.exp(-dt / tau));
    return this.v;
  }
}

/**
 * Shared analysis: RMS level + three bands, then attack/release envelopes.
 * Levels are normalised against a slowly decaying recent peak (auto-calibration), because
 * microphones, TTS voices and speakers differ by 20 dB or more: a fixed gain either saturates
 * (no syllables visible) or stays dim. An absolute noise floor keeps silence silent.
 */
const smooth01 = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
class AnalyserInput {
  constructor({ floor = 0.004, release = 3.5, knee = 0.35, curve = 1.6, levelRelease = 0.25 } = {}) { // calibrated on real speech clips
    this.floor = floor; this.release = release; this.knee = knee; this.curve = curve;
    this.env = { level: new Envelope(ATTACK, levelRelease), low: new Envelope(ATTACK, levelRelease), mid: new Envelope(ATTACK, levelRelease), high: new Envelope(0.05, 0.22) };
    this.peak = { rms: 0.03, low: 1e-5, mid: 1e-5, high: 1e-5 };
    this.out = { level: 0, low: 0, mid: 0, high: 0 };
  }
  attach(ctx, node) {
    this.ctx = ctx; this.sampleRate = ctx.sampleRate;
    this.an = ctx.createAnalyser();
    this.an.fftSize = 1024; this.an.smoothingTimeConstant = 0;
    node.connect(this.an);
    this.time = new Float32Array(this.an.fftSize);
    this.freq = new Float32Array(this.an.frequencyBinCount);
  }
  band(freq, lo, hi) {
    const hz = this.sampleRate / (freq.length * 2);
    const a = Math.max(1, Math.floor(lo / hz)), b = Math.min(freq.length - 1, Math.ceil(hi / hz));
    let s = 0;
    for (let i = a; i <= b; i++) s += Math.pow(10, freq[i] / 20);
    return s / (b - a + 1);
  }
  read(dt) {
    if (!this.an) return this.out;
    this.an.getFloatTimeDomainData(this.time);
    this.an.getFloatFrequencyData(this.freq);
    return this.process(this.time, this.freq, dt);
  }
  /** Pure analysis step (also used for offline calibration): time samples + dB spectrum -> envelopes. */
  process(time, freq, dt) {
    let rms = 0;
    for (const x of time) rms += x * x;
    rms = Math.sqrt(rms / time.length);
    const raw = { rms, low: this.band(freq, 80, 320), mid: this.band(freq, 320, 2200), high: this.band(freq, 2200, 7000) };
    const decay = Math.exp(-dt / this.release), present = smooth01(this.floor, this.floor * 3, rms);
    const norm = (k, min) => {
      if (present > 0.5) this.peak[k] = Math.max(raw[k], this.peak[k] * decay, min);
      return raw[k] / this.peak[k];
    };
    const shape = (r, f) => Math.pow(Math.min(1, Math.max(0, (r - f) / (1 - f))), this.curve) * present;
    this.raw = raw;
    this.out.level = this.env.level.push(shape(norm('rms', 0.03), this.knee), dt);
    this.out.low = this.env.low.push(shape(norm('low', 1e-5), 0.1), dt);
    this.out.mid = this.env.mid.push(shape(norm('mid', 1e-5), 0.1), dt);
    this.out.high = this.env.high.push(shape(norm('high', 1e-5), 0.15), dt);
    return this.out;
  }
  reset() { this.an = null; this.out = { level: 0, low: 0, mid: 0, high: 0 }; }
}

/** Offline twin of the live analysis, for calibration and tests: feed decoded PCM frame by frame. */
export class BufferAnalysis extends AnalyserInput {
  constructor(sampleRate, opts) { super(opts); this.sampleRate = sampleRate; }
}

/** Real microphone. Analysed locally: never connected to a destination or the network. */
export class MicrophoneInput extends AnalyserInput {
  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false },
    });
    const ctx = new AudioContext();
    this.attach(ctx, ctx.createMediaStreamSource(this.stream));
  }
  stop() { this.stream?.getTracks().forEach((t) => t.stop()); this.ctx?.close(); this.reset(); }
}

/**
 * An <audio>/<video> element (e.g. an assistant's TTS output, or a recorded voice for testing).
 * Same analysis as the microphone; the element stays audible.
 */
export class MediaInput extends AnalyserInput {
  constructor(element, opts) { super(opts); this.el = element; }
  start(ctx = new AudioContext()) {
    if (this.an) return;
    const src = ctx.createMediaElementSource(this.el);
    src.connect(ctx.destination);
    this.attach(ctx, src);
    return ctx.resume();
  }
}

export class SimulatedSpeech {
  constructor(seed = 7) {
    this.s = seed >>> 0 || 1;
    this.t = 0; this.events = []; this.cursor = 0.4;
    this.env = { level: new Envelope(), low: new Envelope(), mid: new Envelope(), high: new Envelope(0.04, 0.18) };
    this.out = { level: 0, low: 0, mid: 0, high: 0 };
  }
  rnd() { this.s ^= this.s << 13; this.s ^= this.s >>> 17; this.s ^= this.s << 5; return (this.s >>> 0) / 4294967296; }
  plan() {
    // A phrase: 4–14 syllables at about 4–6 per second, with stress and a falling contour, then a pause.
    const n = 4 + Math.floor(this.rnd() * 11);
    let t = this.cursor;
    for (let i = 0; i < n; i++) {
      const dur = 0.11 + this.rnd() * 0.16;
      const stress = this.rnd() < 0.3 ? 1 : 0.55 + this.rnd() * 0.3;
      const contour = 1 - 0.35 * (i / n);
      this.events.push({ t0: t, t1: t + dur, amp: stress * contour, fric: this.rnd() < 0.35 ? 0.5 + this.rnd() * 0.5 : 0.1 });
      t += dur + 0.02 + this.rnd() * 0.07;
    }
    this.cursor = t + 0.35 + this.rnd() * 0.9;
  }
  read(dt) {
    this.t += dt;
    while (this.cursor < this.t + 2) this.plan();
    while (this.events.length && this.events[0].t1 < this.t - 0.5) this.events.shift();
    let level = 0, high = 0;
    for (const e of this.events) {
      if (this.t < e.t0 || this.t > e.t1) continue;
      const x = (this.t - e.t0) / (e.t1 - e.t0);
      const shape = Math.sin(Math.PI * Math.pow(x, 0.6));
      level = Math.max(level, e.amp * shape);
      high = Math.max(high, e.fric * (x < 0.3 ? 1 : 0.3) * e.amp);
    }
    this.out.level = this.env.level.push(level * 0.85, dt);
    this.out.low = this.env.low.push(level * 0.75, dt);
    this.out.mid = this.env.mid.push(level * 0.7, dt);
    this.out.high = this.env.high.push(high * 0.7, dt);
    return this.out;
  }
}
