// A small player in the corner of any page. It lives in a shadow root, so the page's styles cannot reach it.
(() => {
  if (globalThis.__aloud) { globalThis.__aloud.close(); return; }
  const picked = String(getSelection()).trim(), root = document.querySelector('article, main, [role=main]') || document.body;
  const text = picked || [...root.querySelectorAll('h1, h2, h3, p, li, blockquote')].filter((e) => e.offsetParent && !e.closest('nav, header, footer, aside') && !e.querySelector('p, li')).map((e) => e.innerText.trim()).filter((t) => t.length > 2).join('\n');
  const parts = text.match(/[^.!?\n]+[.!?]*["”’)]*\s*|\n/g)?.map((s) => s.trim()).filter(Boolean) || [];
  const host = document.createElement('div'); host.style.cssText = 'all:initial;position:fixed;right:20px;bottom:20px;z-index:2147483647'; const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `<style>
    .box{display:grid;grid-template-columns:64px 1fr auto auto;align-items:center;gap:14px;width:min(400px,calc(100vw - 40px));box-sizing:border-box;padding:12px 12px 12px 14px;border-radius:26px;background:#0c0d11;color:#fff;font:500 14px/1.4 system-ui,sans-serif;animation:in .45s cubic-bezier(.2,.9,.25,1)}
    @keyframes in{from{opacity:0;transform:translateY(16px) scale(.97)}} @media (prefers-reduced-motion:reduce){.box{animation:none}}
    .orb{width:64px} p{margin:0;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden} small{display:block;color:#a3a8b5;font-size:12px;font-weight:400;margin-bottom:2px}
    button{all:unset;box-sizing:border-box;cursor:pointer;width:40px;height:40px;border-radius:50%;display:grid;place-items:center} button:focus-visible{outline:2px solid #8fb0ff} .play{background:#fff;color:#0c0d11} .close{color:#a3a8b5;width:32px} svg{width:18px;height:18px;fill:currentColor}</style>
    <div class="box" role="region" aria-label="Aloud"><div class="orb"></div><div><small></small><p></p></div><button class="play"></button><button class="close" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6.4 5 5 6.4 10.6 12 5 17.6 6.4 19l5.6-5.6 5.6 5.6 1.4-1.4-5.6-5.6L19 6.4 17.6 5 12 10.6z"/></svg></button></div>`;
  document.documentElement.append(host);
  const $ = (s) => shadow.querySelector(s), line = $('p'), small = $('small'), play = $('.play'), icon = { pause: '<path d="M7 5h4v14H7zM13 5h4v14h-4z"/>', play: '<path d="M8 5v14l11-7z"/>' };
  const orb = Forma.createOrb($('.orb'), { piece: 'prism', quality: 'medium', state: 'idle' });
  // The browser's own voice gives no sound to measure, but it says when each word starts. Each word gives the orb one push.
  let push = 0; orb.setVoice({ read: (dt) => { push *= Math.exp(-dt / 0.17); return push; } });
  let at = 0, on = false, run = 0;
  const show = () => { play.innerHTML = `<svg viewBox="0 0 24 24">${icon[on ? 'pause' : 'play']}</svg>`; play.setAttribute('aria-label', on ? 'Pause' : 'Play'); orb.setState(on ? 'speaking' : 'idle'); small.textContent = !parts.length ? 'Aloud' : picked ? 'Your selection' : `${Math.min(parts.length, at + 1)} of ${parts.length}`; line.textContent = parts[at] || (parts.length ? 'That was the whole page.' : "There's no text to read here."); };
  const next = () => {
    if (!on || at >= parts.length) { on = false; if (at >= parts.length) { show(); at = 0; } else show(); return; }
    show(); const mine = ++run, u = new SpeechSynthesisUtterance(parts[at]); u.lang = document.documentElement.lang || navigator.language;
    u.onboundary = (e) => { if (mine === run && e.name !== 'sentence') push = 0.55 + 0.45 * Math.min(1, (e.charLength || 5) / 9); }; u.onstart = () => { if (mine === run) push = 0.8; };
    u.onend = () => { if (mine === run && on) { at++; next(); } }; u.onerror = (e) => { if (mine === run && !['canceled', 'interrupted'].includes(e.error)) { on = false; show(); line.textContent = 'This browser has no voice to read with.'; } };
    speechSynthesis.speak(u);
  };
  const halt = () => { run++; on = false; push = 0; speechSynthesis.cancel(); };
  play.onclick = () => { if (on) { halt(); show(); } else { on = true; next(); } };
  const close = () => { halt(); orb.destroy(); host.remove(); removeEventListener('pagehide', close); globalThis.__aloud = null; }; $('.close').onclick = close; addEventListener('pagehide', close);
  globalThis.__aloud = { close }; speechSynthesis.cancel(); on = parts.length > 0; next();
})();
