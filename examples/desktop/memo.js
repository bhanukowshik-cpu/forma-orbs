const $ = (id) => document.getElementById(id), keys = new URLSearchParams(location.search).get('keys'), orb = Forma.createOrb('#orb', { piece: 'nimbus', quality: 'medium' });
const ICON = { stop: ['<rect x="6" y="6" width="12" height="12" rx="2"/>', 'Save'], play: ['<path d="M8 5v14l11-7z"/>', 'Play it back'], talk: ['<path d="M12 15a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3zm6-3a6 6 0 0 1-12 0H4a8 8 0 0 0 7 7.9V22h2v-2.1A8 8 0 0 0 20 12z"/>', 'Talk'] };
let mode = 'idle', rec, stream, bits = [], began = 0, clock, sound = new Audio(), file = '', turn = 0;
const time = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function show(m, title, sub, icon) { mode = m; $('t').textContent = title; $('s').textContent = sub; $('go').hidden = !icon; if (icon) { $('go').innerHTML = `<svg viewBox="0 0 24 24">${ICON[icon][0]}</svg>`; $('go').setAttribute('aria-label', ICON[icon][1]); } }
const quiet = () => { clearInterval(clock); stream?.getTracks().forEach((t) => t.stop()); stream = null; sound.pause(); };

async function record() {
  const mine = ++turn; quiet(); show('wait', 'One moment', '');
  try { if (!(await memo.microphone())) throw 0; const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); if (mine !== turn) return s.getTracks().forEach((t) => t.stop()); stream = s; }
  catch { orb.setState('idle'); return show('off', 'Memo can’t hear you', 'Allow the microphone in your system settings', 'talk'); }
  bits = []; rec = new MediaRecorder(stream); rec.ondataavailable = (e) => bits.push(e.data); rec.onstop = () => mine === turn && keep(mine); rec.start(); began = Date.now();
  show('rec', 'Listening', '0:00', 'stop'); orb.setState('listening'); orb.setVoice(stream); clock = setInterval(() => { $('s').textContent = time((Date.now() - began) / 1000); }, 250);
}
async function keep(mine) {
  quiet(); orb.setState('thinking'); orb.setVoice(null); show('wait', 'Saving', ''); const blob = new Blob(bits, { type: rec.mimeType }), long = (Date.now() - began) / 1000;
  try { [file] = await Promise.all([memo.save(new Uint8Array(await blob.arrayBuffer())), new Promise((r) => setTimeout(r, 700))]); } catch { orb.setState('idle'); return show('off', 'That didn’t save', 'Is there room on the disk?', 'talk'); }
  if (mine !== turn) return; URL.revokeObjectURL(sound.src); sound.src = URL.createObjectURL(blob); orb.setState('idle'); show('kept', 'Saved', `${time(long)} in Documents, Memo`, 'play');
}
async function listenBack() { const mine = ++turn; await orb.setVoice(sound); orb.setState('speaking'); show('play', 'Playing it back', file.slice(5, 21).replace('.', ':'), 'stop'); sound.currentTime = 0; sound.onended = () => mine === turn && done(); sound.play(); }
const done = () => { sound.pause(); orb.setState('idle'); show('kept', 'Saved', 'Press ' + keys + ' for another', 'play'); };
const close = () => { turn++; if (rec?.state === 'recording') { rec.onstop = null; rec.stop(); } quiet(); orb.setVoice(null); orb.setState('idle'); memo.hide(); };
$('go').onclick = () => ({ rec: () => rec.stop(), kept: listenBack, play: () => { turn++; done(); }, off: record })[mode]?.(); $('x').onclick = close; addEventListener('keydown', (e) => e.key === 'Escape' && close());
memo.on('open', record); memo.on('keys', () => (mode === 'rec' ? rec.stop() : mode === 'wait' ? 0 : record()));
