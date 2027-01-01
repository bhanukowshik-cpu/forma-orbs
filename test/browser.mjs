// A small headless Chrome: open a page, run code in it, take pictures. Used by the checks in this folder.
import { spawn } from 'child_process'; import fs from 'fs'; import os from 'os'; import path from 'path'; import http from 'http'; import { fileURLToPath } from 'url';
export const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), nap = (t) => new Promise((r) => setTimeout(r, t));
const TYPE = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.svg': 'image/svg+xml', '.wav': 'audio/wav', '.woff2': 'font/woff2' };
export async function open({ width = 1200, height = 900, scale = 1, dir = root, args = [], seconds = 110 } = {}) {
  const srv = http.createServer((q, r) => { const f = path.join(dir, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f.endsWith('/') ? f + 'index.html' : f, (e, b) => { if (e) { r.writeHead(q.url === '/blank' ? 200 : 404, { 'content-type': 'text/html' }); return r.end('<!doctype html><body>'); } r.writeHead(200, { 'content-type': TYPE[path.extname(f)] || 'text/html' }); r.end(b); }); });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok)); const base = `http://localhost:${srv.address().port}`;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'forma-orbs-')), bin = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  const chrome = spawn(bin, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + tmp, '--no-first-run', '--mute-audio', '--autoplay-policy=no-user-gesture-required', ...args, 'about:blank'], { stdio: 'ignore' });
  process.on('exit', () => chrome.kill());   // a check that crashes must not leave its browser running
  let shut = false; const close = async () => { if (shut) return; shut = true; clearTimeout(limit); srv.close(); srv.closeAllConnections?.(); chrome.kill(); await nap(400); try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {} };
  const limit = setTimeout(async () => { console.error('browser: out of time'); await close(); process.exit(1); }, seconds * 1000);
  let port; for (let i = 0; i < 60 && !port; i++) { await nap(200); try { port = fs.readFileSync(tmp + '/DevToolsActivePort', 'utf8').split('\n')[0]; } catch {} }
  const tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === 'page'), ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
  let n = 0; const wait = {}, log = []; ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { wait[m.id]?.(m); delete wait[m.id]; } else if (m.method === 'Runtime.exceptionThrown') log.push('ERROR ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text)); else if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) log.push(m.params.type + ' ' + m.params.args.map((a) => a.value ?? a.description).join(' ')); else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') log.push('log ' + m.params.entry.text + ' ' + (m.params.entry.url || '')); };
  const call = (method, params = {}) => new Promise((r) => { wait[++n] = r; ws.send(JSON.stringify({ id: n, method, params })); });
  await call('Runtime.enable'); await call('Log.enable'); await call('Page.enable'); await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
  return { base, log, call, close,
    go: async (u) => { await call('Page.navigate', { url: /^(http|file)/.test(u) ? u : base + u }); await nap(500); },
    run: async (code) => { const m = await call('Runtime.evaluate', { expression: code, awaitPromise: true, returnByValue: true, userGesture: true }); if (m.result?.exceptionDetails) throw new Error(m.result.exceptionDetails.exception?.description || m.result.exceptionDetails.text); return m.result?.result?.value; },
    shot: async (file, q = 88) => { const m = await call('Page.captureScreenshot', { format: 'jpeg', quality: q }); fs.writeFileSync(file, Buffer.from(m.result.data, 'base64')); } };
}
