// How long one orb takes to appear, and the longest freeze it causes. node test/start.mjs [ids]
import { open } from './browser.mjs'; import { PIECES } from '../src/index.js';
const only = process.argv[2]?.split(','), b = await open({ width: 500, height: 500, scale: 2, seconds: 100 });
for (const p of PIECES.filter((x) => !only || only.includes(x.id))) {
  await b.go('/blank');
  console.log(p.id.padEnd(9), JSON.stringify(await b.run(`(async () => { const F = await import('/src/index.js'), d = document.createElement('div'); d.style.width = '300px'; document.body.style.background = '#000'; document.body.append(d); let worst = 0, last = performance.now(), go = true; const f = (t) => { const n = performance.now(); worst = Math.max(worst, n - last); last = n; go && requestAnimationFrame(f); }; requestAnimationFrame(f);
    const t0 = performance.now(), o = F.createOrb(d, { piece: '${p.id}' }); await o.ready; const ready = performance.now() - t0; let seen = 0; const c = document.createElement('canvas'); c.width = c.height = 24; const x = c.getContext('2d', { willReadFrequently: true });
    while (!seen && performance.now() - t0 < 9000) { await new Promise(requestAnimationFrame); x.drawImage(o.canvas, 0, 0, 24, 24); if (x.getImageData(0, 0, 24, 24).data.some((v, i) => i % 4 < 3 && v > 24)) seen = performance.now() - t0; }
    go = false; return { ready: Math.round(ready), seen: Math.round(seen), freeze: Math.round(worst) }; })()`)));
}
await b.close(); process.exit(0);
