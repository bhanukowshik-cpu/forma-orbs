// Every piece, every state, one brand colour, pause and clean-up. node test/pieces.mjs [folder for pictures] [ids]
import { open, nap } from './browser.mjs'; import { PIECES, STATES } from '../src/index.js';
const out = process.argv[2], only = process.argv[3]?.split(','), b = await open({ width: 1000, height: 230, seconds: 110 }); let bad = 0;
for (const p of PIECES.filter((x) => !only || only.includes(x.id))) {
  const from = b.log.length; await b.go('/blank');
  const r = await b.run(`(async () => {
    const F = await import('/src/index.js'), row = document.createElement('div'); document.body.style.cssText = 'margin:0;background:#0b0c10;color:#9aa;font:11px sans-serif'; row.style.cssText = 'display:flex;gap:16px;padding:12px'; document.body.append(row);
    const wait = (t) => new Promise((r) => setTimeout(r, t)), id = '${p.id}', t0 = performance.now(), orbs = [], res = {};
    for (const [s, c] of [...F.STATES.map((s) => [s]), ['speaking', '#12b886']]) { const d = document.createElement('div'); d.style.cssText = 'width:176px;text-align:center'; row.append(d); const o = F.createOrb(d, { piece: id, state: 'idle', quality: 'low', color: c, onError: (e) => { res.error = e.message; } }); d.append(s + (c ? ' brand' : '')); orbs.push(o); await o.ready; if (o.error) return { error: o.error.message }; o.setState(s); if (s === 'speaking') { const sp = new F.SimulatedSpeech(5); await o.setVoice(sp); } }
    res.ready = Math.round(performance.now() - t0); await wait(2600); window.orbs = orbs; return res; })()`);
  if (out) await b.shot(`${out}/${p.id}.jpg`);
  const q = await b.run(`(async () => { const wait = (t) => new Promise((r) => setTimeout(r, t)), g = (o) => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d', { willReadFrequently: true }); return new Promise((r) => requestAnimationFrame(() => { x.drawImage(o.canvas, 0, 0, 64, 64); r(x.getImageData(0, 0, 64, 64).data); })); }, diff = (a, b) => { let d = 0; for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]); return Math.round(d / a.length * 100) / 100; };
    const o = orbs[3], frames = async (ms) => { let k = 0, go = true; const f = () => { k++; go && requestAnimationFrame(f); }; requestAnimationFrame(f); await wait(ms); go = false; return Math.round(k / ms * 1000); };
    orbs.forEach((x, i) => i !== 3 && x.setPaused(true)); await wait(250); const fps = await frames(700); o.setPaused(true); await wait(150);
    orbs.forEach((x) => x.destroy()); return { fps, left: document.querySelectorAll('canvas').length }; })()`);
  const errs = b.log.slice(from).filter((x) => !/GPU stall|favicon/.test(x)), fail = r.error || q.left || errs.length; if (fail) bad++;
  console.log((fail ? 'FAIL ' : 'ok   ') + p.id.padEnd(9), JSON.stringify({ ...r, ...q }), errs.slice(0, 2).join(' | ').slice(0, 300));
}
await b.close(); console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0);
