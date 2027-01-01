// Turns any sound into the four numbers an orb moves to: { level, low, mid, high }, each 0 to 1.
// The sound is only measured, on the device. Nothing is recorded or sent.
import { BufferAnalysis, SimulatedSpeech } from './shared/voice-input.js';
export { SimulatedSpeech };

let shared = null;
/** One audio context for the page. Browsers only let it start after a tap or key press. */
export function audioContext() {
  shared = shared && shared.state !== 'closed' ? shared : new (globalThis.AudioContext || globalThis.webkitAudioContext)();
  if (shared.state !== 'running') { shared.resume().catch(() => {}); wakeLater(); }
  return shared;
}
// Connected before anyone has clicked? Then the browser keeps it asleep. Wake it on the next click, key or sound.
let waiting = false;
function wakeLater() {
  if (waiting || !globalThis.document) return; waiting = true; const on = ['pointerup', 'click', 'keydown', 'touchend', 'play'];
  const wake = () => shared?.resume().then(() => { if (shared.state !== 'running') return; waiting = false; on.forEach((e) => document.removeEventListener(e, wake, true)); }, () => {});
  on.forEach((e) => document.addEventListener(e, wake, true));
}
class NodeInput extends BufferAnalysis {
  constructor(make, done) { super(1); this.make = make; this.done = done; }
  start() { if (!this.an) { const ctx = audioContext(); this.node = this.make(ctx); this.attach(this.node.context || ctx, this.node); } return this; }
  stop() { try { this.node?.disconnect(this.an); } catch { /* already gone */ } this.done?.(); this.reset(); }
}
const taps = new WeakMap();   // the browser allows only one tap per audio element, ever

/**
 * source: 'microphone', a MediaStream (WebRTC, LiveKit, a phone call), an <audio> or <video> element,
 * an AudioNode, a function that returns a level or { level, low, mid, high }, or an object with read(seconds).
 */
export async function openVoice(source) {
  if (source === 'microphone') {
    if (!globalThis.navigator?.mediaDevices?.getUserMedia) throw new Error('No microphone here. Browsers allow it on https pages and on localhost only.');
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false } });
    return new NodeInput((ctx) => ctx.createMediaStreamSource(stream), () => stream.getTracks().forEach((t) => t.stop())).start();
  }
  if (typeof source === 'function') return { read: () => full(source()) };
  if (typeof MediaStream !== 'undefined' && source instanceof MediaStream) return new NodeInput((ctx) => ctx.createMediaStreamSource(source)).start();
  if (typeof HTMLMediaElement !== 'undefined' && source instanceof HTMLMediaElement) return element(source);
  if (typeof AudioNode !== 'undefined' && source instanceof AudioNode) return new NodeInput(() => source).start();
  if (typeof source?.read === 'function') return source;
  throw new TypeError("Voice: pass 'microphone', a MediaStream, an <audio> element, an AudioNode or a function.");
}
const ELSEWHERE = 'This sound comes from another site that has not given permission to read it, so the orb cannot follow it. It keeps playing as before. Add crossorigin="anonymous" to the <audio> element before its src, and have the other site send an Access-Control-Allow-Origin header.';
const elsewhere = (el) => { const u = el.currentSrc || el.src; if (!u || el.crossOrigin != null) return false; try { const o = new URL(u, location.href); return /^https?:$/.test(o.protocol) && o.origin !== location.origin; } catch { return false; } };
// An <audio> element keeps playing straight to the speakers, and the orb measures a copy, so nothing is held up.
// Safari cannot copy it, so there the sound passes through the page's audio context (a few thousandths of a second).
// Sound the browser will not let us read is never rerouted: that would silence it.
function element(el) {
  if (typeof MediaStream !== 'undefined' && el.srcObject instanceof MediaStream) return new NodeInput((ctx) => ctx.createMediaStreamSource(el.srcObject)).start();
  const silent = { level: 0, low: 0, mid: 0, high: 0 }, copies = el.captureStream && !taps.has(el); let input = null, warned = false;
  const refuse = () => { if (!warned) { warned = true; console.warn('forma-orbs:', ELSEWHERE); } };
  if (!taps.has(el) && elsewhere(el)) throw new Error(ELSEWHERE);
  if (!copies) {
    audioContext();   // wake it now, while we may still be inside the tap that started this
    const tap = () => { if (input || !(taps.has(el) || el.currentSrc)) return; if (!taps.has(el) && elsewhere(el)) return refuse(); input = new NodeInput((ctx) => { let n = taps.get(el); if (!n) { n = ctx.createMediaElementSource(el); n.connect(ctx.destination); taps.set(el, n); } return n; }).start(); };
    tap(); return { read(dt) { tap(); return input ? input.read(dt) : silent; }, stop() { input?.stop(); input = null; } };
  }
  let stream = null, track = null, heard = el.currentSrc;
  const copy = () => { try { stream = el.captureStream(); return true; } catch (e) { if (e.name === 'SecurityError') return false; throw e; } };
  if (!copy()) throw new Error(ELSEWHERE);
  const follow = () => {   // a new clip brings a new track
    if (!el.paused && el.readyState > 2 && el.currentSrc !== heard) { heard = el.currentSrc; if (elsewhere(el) || !copy()) { refuse(); stream = null; } else warned = false; }
    const t = stream?.getAudioTracks().find((x) => x.readyState === 'live') || null; if (t === track) return;
    input?.stop(); track = t; input = t ? new NodeInput((ctx) => ctx.createMediaStreamSource(new MediaStream([t]))).start() : null;
  };
  follow();
  return { read(dt) { follow(); return input && !el.paused ? input.read(dt) : silent; }, stop() { input?.stop(); input = null; } };
}
const in01 = (x) => Math.max(0, Math.min(1, +x || 0));
export function full(a) {
  if (a == null) return null; if (typeof a === 'number') { const l = in01(a); return { level: l, low: l, mid: l * 0.7, high: l * 0.5 }; }
  const l = in01(a.level); return { level: l, low: in01(a.low ?? l), mid: in01(a.mid ?? l * 0.7), high: in01(a.high ?? l * 0.5) };
}
