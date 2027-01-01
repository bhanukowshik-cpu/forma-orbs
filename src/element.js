// <forma-orb piece="filament" state="speaking" color="#7c5cff"></forma-orb>
import { createOrb, STATES } from './index.js';
const tell = (e) => console.warn('forma-orbs:', e.message), known = (s) => { if (!s || STATES.includes(s)) return s || 'idle'; console.warn(`forma-orbs: unknown state "${s}". Use ${STATES.join(', ')}.`); return 'idle'; };
const Base = globalThis.HTMLElement || class {};
export class FormaOrb extends Base {
  static observedAttributes = ['piece', 'state', 'color', 'theme'];
  connectedCallback() {
    if (this.orb) return; if (getComputedStyle(this).display === 'inline') this.style.display = 'block';
    const a = (n) => this.getAttribute(n) || undefined, s = known(a('state'));
    this.orb = createOrb(this, { piece: a('piece') || 'filament', state: s, color: a('color'), theme: a('theme') || 'dark', quality: a('quality') || 'high', label: a('label') || '' });
    if (this._voice != null) this.orb.setVoice(this._voice).catch(tell);
  }
  disconnectedCallback() { queueMicrotask(() => { if (!this.isConnected) { this.orb?.destroy(); this.orb = null; } }); }
  attributeChangedCallback(name, was, now) {
    if (!this.orb || was === now) return;
    if (name === 'piece') this.orb.setPiece(now || 'filament', this.getAttribute('color') || undefined);
    else if (name === 'state') this.orb.setState(known(now)); else if (name === 'color') this.orb.setColor(now || undefined); else this.orb.setTheme(now);
  }
  /** Anything openVoice takes: 'microphone', a MediaStream, an <audio> element, a function. */
  set voice(v) { this._voice = v; this.orb?.setVoice(v).catch(tell); }
  get voice() { return this._voice; }
}
if (globalThis.customElements && !customElements.get('forma-orb')) customElements.define('forma-orb', FormaOrb);
