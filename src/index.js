// forma-orbs. MIT licence.
import { PIECES } from './catalog.js';
import { openVoice, full, SimulatedSpeech } from './voice.js';
export { PIECES };
export { openVoice, audioContext, SimulatedSpeech } from './voice.js';
export const STATES = ['idle', 'listening', 'thinking', 'speaking'];
const QUALITY = { low: 1, medium: 1.5, high: 2 };
const SIZE = 0.94;   // every piece fills this much of its box, whatever its own canvas does

/**
 * Put a live orb in an element. The orb fills the element's width, so size it with CSS.
 *   const orb = createOrb(document.querySelector('#orb'), { piece: 'filament', color: '#7c5cff' });
 *   orb.setState('speaking'); orb.setVoice(audioElement);
 */
export function createOrb(target, options = {}) {
  const host = typeof target === 'string' ? document.querySelector(target) : target;
  if (!host && typeof target === 'string') throw new TypeError(`createOrb: nothing on the page matches "${target}". Is the script running before the element exists?`);
  if (!host?.append || host.tagName === 'CANVAS') throw new TypeError('createOrb needs an element to put the orb in, such as a <div>.');
  const o = { piece: 'filament', state: 'idle', theme: 'dark', quality: 'high', color: undefined, label: '', ...options };
  let item, live = null, canvas = null, turn = 0, paused = false, gone = false, voice = null, voiceTurn = 0, raf = 0, last = 0, levels = null, failed = null;
  const box = document.createElement('div'); box.className = 'forma-orb';
  box.style.cssText = 'position:relative;width:100%;aspect-ratio:1;overflow:visible;pointer-events:none';
  // Mist and Film need a second or three to get going. Until then there is a soft round shape, not a hole.
  const waiting = document.createElement('div'); waiting.style.cssText = 'position:absolute;inset:3%;border-radius:50%;background:radial-gradient(circle at 40% 34%,rgba(150,160,185,.22),rgba(150,160,185,.07) 70%);transition:opacity .45s ease-out'; box.append(waiting);
  host.append(box);

  const check = (s) => { if (!STATES.includes(s)) throw new RangeError(`Unknown state "${s}". Use ${STATES.join(', ')}.`); return s; };
  const find = (id) => { const p = PIECES.find((x) => x.id === id); if (!p) throw new RangeError(`Unknown piece "${id}". Use one of ${PIECES.map((x) => x.id).join(', ')}.`); return p; };
  const isHex = (v) => typeof v === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v);
  /** A preset name, one brand colour, or the piece's own format, passed through. */
  function dye(p, v) {
    if (v == null) return undefined;
    if (isHex(v)) { const h = v.length === 4 ? '#' + [...v.slice(1)].map((c) => c + c).join('') : v; return p.tint ? p.tint(h) : undefined; }
    if (typeof v === 'string' && !p.colors.includes(v)) { console.warn(`forma-orbs: ${p.name} has no colour "${v}". It has: ${p.colors.join(', ') || 'one look only'}${p.tint ? ', or any hex colour' : ''}.`); return undefined; }
    return v;
  }
  function drop() { waiting.style.opacity = '1'; const l = live, c = canvas; live = canvas = null; l?.dispose(); c?.remove(); }
  function place() {
    const light = o.theme === 'light' && item.ground === 'black', [e, x, y] = item.fit, w = (light ? 0.8 : item.face ? 1 : SIZE) / e;
    // Pieces drawn on black melt into a dark page. On a light page they sit in a round dark window instead.
    Object.assign(box.style, light ? { borderRadius: '50%', overflow: 'hidden', background: '#000' } : item.face ? { borderRadius: '50%', overflow: 'hidden', background: '#d9d3c6' } : { borderRadius: '', overflow: 'visible', background: '' });
    const shown = canvas.style.opacity; canvas.style.cssText = `position:absolute;display:block;max-width:none;width:${w * 100}%;height:${w * 100}%;left:${(0.5 - x * w) * 100}%;top:${(0.5 - y * w) * 100}%;${item.ground === 'black' && !light ? 'mix-blend-mode:lighten;' : ''}`; canvas.style.opacity = shown;
  }
  async function build() {
    const mine = ++turn; item = find(o.piece); failed = null;
    try {
      const mod = await item.load(); if (gone || mine !== turn) return;
      drop(); canvas = document.createElement('canvas');
      if (o.label) { canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', o.label); } else canvas.setAttribute('aria-hidden', 'true');
      place(); box.append(canvas);
      const dpr = Math.min(globalThis.devicePixelRatio || 1, QUALITY[o.quality] || 2), colors = dye(item, o.color), mineCanvas = canvas;
      live = item.face
        ? mod[item.make](canvas, { state: o.state, frame: 'bust', look: faceLook(mod, colors) })
        : mod[item.make](canvas, { theme: o.theme, state: o.state, dpr, maxDpr: dpr, ...(colors !== undefined && { colors }) });
      const api = live; live = { ...pick(api), raw: (a) => api.setAudio(a), face: mod };
      live.setState(o.state); if (paused) live.setPaused?.(true); if (levels) live.setAudio(levels); else if (item.mute) live.setAudio(null);
      // Phones drop the graphics memory of apps in the background. Start the piece again when that happens.
      canvas.addEventListener('webglcontextlost', (ev) => { if (canvas === mineCanvas && !gone) { ev.preventDefault(); setTimeout(() => { if (canvas === mineCanvas && !gone) build(); }, 60); } });
      const c = canvas; c.style.opacity = '0'; await api.ready; await new Promise((ok) => setTimeout(ok, 0));
      if (gone || mine !== turn) return; waiting.style.opacity = '0'; c.style.transition = 'opacity .45s ease-out'; c.style.opacity = '1';
    } catch (err) {
      if (gone || mine !== turn) return; drop(); failed = err; still(); o.onError?.(err); console.warn('forma-orbs: showing a still orb instead.', err.message);
    }
  }
  const pick = (m) => ({ setState: (s) => m.setState(s), setAudio: item.mute ? (a) => { given = a; if (a) m.setAudio(a); else hum(); } : (a) => m.setAudio(a), setColors: m.setColors && ((c) => m.setColors(c)), setLook: m.setLook, setPaused: m.setPaused && ((v) => m.setPaused(v)), setTheme: m.setTheme && ((t) => m.setTheme(t)), pulse: m.pulse, dispose: () => m.dispose() });
  // A few pieces have no made-up voice of their own, so they borrow one here until a real voice is connected.
  let given = null, humming = 0, humAt = 0; const voiceOver = new SimulatedSpeech(7), SILENT = { level: 0, low: 0, mid: 0, high: 0 };
  function hum(now = performance.now()) {
    cancelAnimationFrame(humming); humming = 0; if (gone || !live || !item.mute || given) { humAt = 0; return; }
    const talks = o.state === 'speaking' || o.state === 'listening', a = voiceOver.read(Math.min(0.1, humAt ? (now - humAt) / 1000 : 1 / 60)), k = o.state === 'listening' ? 0.6 : 1; humAt = now;
    live.raw(talks ? { level: a.level * k, low: a.low * k, mid: a.mid * k, high: a.high * k } : SILENT); if (talks) humming = requestAnimationFrame(hum); else humAt = 0;
  }
  const faceLook = (mod, c) => (typeof c === 'string' ? mod.PEOPLE[c] : { ...mod.PEOPLE.Amara, ...c });
  /** No WebGL2: a quiet round gradient, so there is never a hole in the page. */
  function still() { waiting.style.opacity = '0'; const h = isHex(o.color) ? o.color : '#8b95a8'; Object.assign(box.style, { borderRadius: '50%', overflow: 'hidden', background: `radial-gradient(circle at 36% 28%, #fff 0%, ${h} 34%, #10121a 100%)` }); }

  function follow(now) {
    raf = 0; if (gone || !voice) return; const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60; last = now;
    levels = full(voice.read(dt)); if (levels) live?.setAudio(levels); raf = requestAnimationFrame(follow);
  }
  const shut = () => { cancelAnimationFrame(raf); raf = 0; last = 0; if (voice) { const v = voice; voice = null; v.own && v.stop?.(); } };
  const orb = {
    element: box,
    get canvas() { return canvas; }, get piece() { return o.piece; }, get state() { return o.state; }, get error() { return failed; },
    /** idle, listening, thinking or speaking. Every change eases. */
    setState(s) { o.state = check(s); if (live) { live.setState(s); if (!given) hum(); } return orb; },
    /** A name from the piece's colours, or one hex colour. */
    setColor(c) {
      const had = o.color != null; o.color = c; if (!live) return orb; if (c == null) { if (had) orb.ready = build(); return orb; }   // no colour: back to the piece's own
      const v = dye(item, c); if (v === undefined) return orb;
      if (item.face) live.setLook(typeof v === 'string' ? live.face.PEOPLE[v] : v); else live.setColors?.(v); return orb;
    },
    /** What the orb moves to. See openVoice for what you can pass; null goes back to its own made-up voice. */
    async setVoice(source) {
      const mine = ++voiceTurn; shut();
      if (source == null) { levels = null; live?.setAudio(null); return orb; }
      const v = await openVoice(source); if (gone || mine !== voiceTurn) { if (v !== source) v.stop?.(); return orb; }
      voice = { read: (dt) => v.read(dt), stop: () => v.stop?.(), own: v !== source }; raf = requestAnimationFrame(follow); return orb;
    },
    /** Or send the loudness yourself: 0 to 1, or { level, low, mid, high }. */
    setLevel(a) { voiceTurn++; shut(); levels = full(a); live?.setAudio(levels); return orb; },
    setPaused(v) { paused = !!v; live?.setPaused?.(paused); return orb; },
    setTheme(t) { o.theme = t === 'light' ? 'light' : 'dark'; if (canvas) place(); live?.setTheme?.(o.theme); return orb; },
    /** Change to another piece in the same place. */
    setPiece(id, color) { find(id); o.piece = id; o.color = color; orb.ready = build(); return orb; },
    /** Fluid only: push the water. */
    pulse(strength) { live?.pulse?.(strength); return orb; },
    destroy() { if (gone) return; gone = true; voiceTurn++; shut(); cancelAnimationFrame(humming); drop(); box.remove(); },
  };
  check(o.state); find(o.piece); orb.ready = build();
  if (o.voice) orb.setVoice(o.voice).catch((e) => { o.onError?.(e); console.warn('forma-orbs:', e.message); });
  return orb;
}
