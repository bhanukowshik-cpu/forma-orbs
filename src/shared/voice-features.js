// Forma, MIT licence. https://github.com/bhanukowshik-cpu/forma-orbs
/**
 * Voice features: one shared, deterministic analysis stage between any audio input and any Forma material.
 *
 * Input, every frame: the 0..1 envelopes every Forma input already produces ({ level, low, mid, high }),
 * from MicrophoneInput, MediaInput, BufferAnalysis or SimulatedSpeech, plus dt in seconds.
 * Output: smoothed signals that a material maps to its own physics. No material should ever read raw samples.
 *
 *   level    loudness: fast attack (~45 ms), slower release (~140 ms)
 *   low/mid/high  the same envelope per band
 *   flux     positive spectral change (sum of band rises per second), lightly smoothed, 0..1
 *   onset    an impulse 0..1 on the frame a syllable starts (flux peak above an adaptive threshold, 90 ms refractory).
 *            Measured: ~60% of simulated syllables (53/89 in 30 s); 2.5–3.1 onsets/s on the recorded clips in
 *            samples/assets. Tightly joined syllables merge, because the input envelopes do not fall between them.
 *   onsetEnv the onset impulse with a ~250 ms decay, for anything that should ring after a transient
 *   activity speech present 0..1: on within ~60 ms, held 350 ms through the gaps between words, then a
 *            0.6 s release, so silence between words never collapses the visual
 *   energy   slow voice energy: sqrt(level), 0.6 s attack, 2.5 s release (sustained talking builds it up)
 *
 * Same input stream, same dt sequence → same output (no clocks, no randomness), so renderAt() stays deterministic.
 */
const ease = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-dt * rate));

export class VoiceFeatures {
  /** onsetK, onsetFloor: a flux peak counts as an onset above onsetK × its recent mean + onsetFloor. */
  constructor({ onsetK = 1.2, onsetFloor = 0.02 } = {}) { this.k = onsetK; this.floor = onsetFloor; this.reset(); }
  reset() {
    this.out = { level: 0, low: 0, mid: 0, high: 0, flux: 0, onset: 0, onsetEnv: 0, activity: 0, energy: 0 };
    this.prev = { low: 0, mid: 0, high: 0 };
    this.fluxMean = 0; this.sinceOnset = 1; this.hold = 0;
    return this;
  }
  push({ level = 0, low = level, mid = level, high = 0 } = {}, dt = 1 / 60) {
    const o = this.out; dt = Math.max(dt, 1e-4);
    for (const k of ['level', 'low', 'mid', 'high']) {
      const x = k === 'level' ? level : k === 'low' ? low : k === 'mid' ? mid : high;
      o[k] = ease(o[k], x, x > o[k] ? 22 : 7, dt);
    }
    // Spectral flux on the smoothed bands: only rises count (a new sound), per second, weighted toward mid,
    // where most syllable energy lives.
    const rise = Math.max(o.low - this.prev.low, 0) * 0.8 + Math.max(o.mid - this.prev.mid, 0) * 1.2 + Math.max(o.high - this.prev.high, 0) * 0.6;
    this.prev.low = o.low; this.prev.mid = o.mid; this.prev.high = o.high;
    const fluxRaw = Math.min(rise / dt / 6, 1);
    o.flux = ease(o.flux, fluxRaw, 30, dt);
    // Onset: flux peaking above its own recent mean, with a refractory period.
    this.fluxMean = ease(this.fluxMean, o.flux, 1.5, dt);
    this.sinceOnset += dt; o.onset = 0;
    const thr = this.fluxMean * this.k + this.floor;
    if (o.flux > thr && this.sinceOnset > 0.09 && this.lastFlux !== undefined && o.flux <= this.lastFlux) {
      o.onset = Math.min((this.lastFlux - this.fluxMean) / 0.5, 1); this.sinceOnset = 0;
    }
    this.lastFlux = o.flux;
    o.onsetEnv = Math.max(o.onset, o.onsetEnv * Math.exp(-dt / 0.25));
    // Speech activity with hangover.
    const voiced = o.level > 0.06;
    this.hold = voiced ? 0.35 : Math.max(this.hold - dt, 0);
    o.activity = ease(o.activity, voiced || this.hold > 0 ? 1 : 0, voiced ? 16 : 1 / 0.6, dt);
    // Slow energy envelope.
    const e = Math.sqrt(o.level);
    o.energy = ease(o.energy, e, e > o.energy ? 1 / 0.6 : 1 / 2.5, dt);
    return o;
  }
}
