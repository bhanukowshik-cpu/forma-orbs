// Forma, MIT licence. https://github.com/bhanukowshik-cpu/forma-orbs
// Chroma: thin luminous films, seen through. Brightness is how much film lies along the line of sight,
// so a film turned edge-on pinches into a bright crease and an open one spreads into a soft lobe.
import { SimulatedSpeech } from '../shared/voice-input.js';

export const CHROMA_PRESETS = { //  deep       violet     cool       warm       light
  dusk:   ['#120a4c', '#6a3fae', '#a274f0', '#ff9a4a', '#ffeccb'],
  lagoon: ['#04203a', '#1c6a8f', '#4fb6d8', '#7fe0b0', '#f2ffe0'],
  ember:  ['#2a0a1c', '#8c2f4a', '#d8587a', '#ff9a4a', '#fff0cc'],
  pearl:  ['#1a1c24', '#5c6274', '#9aa6c0', '#d8c4b0', '#fffaf0'],
};
const NF = 3, H = 32, HDT = 1 / 40; // films, voice history length and spacing (0.8 s)

// Film: x, y, angle, half width, twist at the pinch, twist per unit length, curl, bend, bend phase, thickness,
//       colour at the left end, colour at the right end (palette places 0..4), light left, light right
const KEYS = ['x', 'y', 'a', 'W', 't', 'k', 'c', 'b', 'p', 'w', 'ca', 'cb', 'ga', 'gb'];
// hollows: two dark places in the body colour, x, y, size, depth each
// fall: how fast the light fades along a film as it leaves the pinch
const LOOK = {
  idle: { base: 0.74, deep: 0.62, fall: 0.15, hollows: [0.24, 0.08, 0.62, 0.95, 0.05, -0.10, 0.50, 0.40], films: [
    [-0.56, -0.24, -1.02, 0.50, 0.66, 0.35, 0.62, -0.26, 1.5, 0.200, 3.15, 3.15, 1.25, 1.45],
    [ 0.50,  0.52, -0.80, 0.52, 0.80, 0.25, 0.60, 0.20, 1.5, 0.170, 2.0, 1.9, 0.75, 0.70],
    [ 0.10, -0.86,  0.10, 0.42, 1.10, 0.30, 0.50, -0.20, 1.5, 0.260, 2.90, 1.8, 0.45, 0.30]] },
  listening: { base: 0.62, deep: 0.05, fall: 1.35, hollows: [0.02, 0.68, 0.72, 1.0, 0.12, -0.62, 0.66, 0.92], films: [
    [ 0.04, -0.08,  0.02, 0.46, 0.00, 1.90, 0.12, 0.05, 0.0, 0.055, 3.15, 2.35, 2.40, 1.50],
    [ 0.05, -0.05, -0.05, 0.72, 0.00, 1.95, 0.20, 0.06, 0.4, 0.034, 2.50, 2.05, 1.30, 1.40],
    [ 0.03, -0.09,  0.10, 0.22, 0.00, 1.70, 0.14, 0.05, 0.0, 0.050, 3.30, 2.45, 1.30, 1.00]] },
  thinking: { base: 0.66, deep: 0.45, fall: 0.35, hollows: [-0.76, 0.14, 0.58, 0.92, 0.12, -0.46, 0.56, 0.85], films: [
    [-0.02,  0.10,  0.40, 0.30, 0.04, 1.15, 0.34, 0.17, 0.0, 0.045, 2.05, 3.15, 1.10, 1.30],
    [ 0.02,  0.08, -0.62, 0.44, 0.10, 1.05, 0.55, 0.15, 0.0, 0.075, 1.75, 2.85, 0.45, 0.80],
    [ 0.32,  0.60, -0.42, 0.40, 1.05, 0.40, 0.50, 0.20, 1.5, 0.060, 2.95, 3.15, 0.95, 1.25]] },
  speaking: { base: 0.62, deep: 0.35, fall: 0.20, hollows: [-0.46, 0.44, 0.66, 0.95, -0.34, -0.44, 0.62, 1.0], films: [
    [-0.28, -0.10,  0.12, 0.40, 0.00, 0.95, 0.34, 0.17, -0.4, 0.065, 2.05, 3.30, 0.80, 2.20],
    [-0.26, -0.08,  0.28, 0.46, 0.02, 1.05, 0.38, 0.27, -0.4, 0.036, 1.80, 2.40, 0.55, 1.80],
    [-0.12, -0.16, -0.46, 0.60, 0.30, 0.75, 0.60, 0.14, 0.2, 0.110, 1.50, 2.80, 0.20, 1.05]] },
};

const VERT = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}`;
const FRAG = `#version 300 es
precision highp float;
#define NF ${NF}
#define H ${H}
uniform vec2 uRes; uniform vec4 A[NF],B[NF],C[NF]; uniform vec2 D[NF];
uniform vec3 uPal[5]; uniform vec4 uVoice[H]; uniform vec3 uBase; uniform vec4 uHollow[2]; uniform vec2 uWander[4]; uniform float uMatte,uScroll,uEdge;
out vec4 o;
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec3 pal(float t){t=clamp(t,0.,4.);int i=int(min(t,3.));float f=t-float(i);f=f*f*(3.-2.*f);return mix(uPal[i],uPal[i+1],f);}
// smooth step whose slope is a soft bell: the integral of the film's cross-section
float phi(float x){return .5+.5*tanh(clamp(x*1.15,-9.,9.));}
float bell(float x){float q=1./cosh(clamp(x*1.15,-9.,9.));return .575*q*q;}
vec4 voice(float s){ // cubic B-spline through the history: the wave has no corners
  s=max(s*float(H-1)+uScroll,0.);int i=int(s);float f=s-float(i),g=1.-f; const int M=H-1;
  return (g*g*g*uVoice[clamp(i-1,0,M)]+(4.-6.*f*f+3.*f*f*f)*uVoice[min(i,M)]+(4.-6.*g*g+3.*g*g*g)*uVoice[min(i+1,M)]+f*f*f*uVoice[min(i+2,M)])/6.;}
vec4 film(int n,vec2 p){
  vec2 q=p-A[n].xy; float c=cos(A[n].z),s=sin(A[n].z); q=vec2(c*q.x+s*q.y,c*q.y-s*q.x);
  float x=q.x,ax=sqrt(x*x+.004);
  vec4 v=voice(ax*.52);                                  // what the voice was doing when it left the pinch
  float W=A[n].w*(.74+.78*v.x*smoothstep(0.,.55,ax));
  float tau=B[n].x+B[n].y*x+.60*v.z*x+.22*sin(1.7*x+uWander[n].x*3.);
  float ph=B[n].w+uWander[n].y;
  float S=C[n].x*(sin(2.1*x+ph)-sin(ph))+.46*v.y*x*exp(-.7*ax)*(n==1?1.35:n==2?-.8:1.);
  float dS=C[n].x*2.1*cos(2.1*x+ph);
  float nrm=1./sqrt(1.+dS*dS),st=sin(tau),ct=cos(tau),y=q.y-S;
  float w=C[n].y*(.9+1.05*ax*ax)*(1.-.30*v.w);           // crisp at the pinch, looser as it leaves
  const float FILM=.100;                                 // how much light one unit of film carries
  vec3 sum=vec3(0.); float d0=0.,f0=0.,mass=0.;
  float side=smoothstep(-.55,.55,x),g=mix(D[n].x,D[n].y,side)*(.58+1.30*v.x)*exp(-uBase.z*ax*(1.+ax*.6))*1.2;
  const int N=14;
  for(int i=0;i<=N;i++){
    float u=float(i)/float(N)*2.-1.;
    float d=(y-W*(u*st+B[n].z*(u*u-.33)*ct))*nrm,f=phi(d/w);
    if(i>0){
      float dd=d0-d,m=(d+d0)*.5; float dens=(abs(dd)>.02*w?abs((f0-f)/dd):bell(m/w)/w)*FILM; // film per unit of screen
      float um=u-1./float(N),edge=.50+1.0*hash(vec2(float(i)*1.7+3.,float(n)*5.3)); // laid down unevenly, so its layers show
      float hue=mix(C[n].z,C[n].w,side)+.42*um*ct-.12*abs(st);
      float m1=dens*edge*mix(1.,.6,um*um); sum+=pal(hue)*m1; mass+=m1;
    }
    d0=d;f0=f;
  }
  float k=g*(2./float(N)); mass*=k; sum*=k*3.9;
  // where a warm film thins out, violet light from behind stains it: orange dies through rose, not grey
  vec3 rose=sqrt(uPal[1]*uPal[3])*2.0; float warm=smoothstep(2.35,3.,mix(C[n].z,C[n].w,side)),thin=exp(-mass*3.6);
  sum=mix(sum,rose*mass*3.3,warm*thin*.92);
  return vec4(sum,mass);
}
void main(){
  vec2 p=(gl_FragCoord.xy-.5*uRes)/(.5*min(uRes.x,uRes.y))*1.035; float r=length(p),px=2.07/min(uRes.x,uRes.y);
  float cover=smoothstep(1.+px,1.-px*1.5,r); if(cover<=0.){o=vec4(0,0,0,1);return;}
  float bow=1.+.20*r*r; vec2 q=p*bow;                    // a gentle dome, so shapes gather toward the limb
  // the still body of colour the films hang in: violet at the limb, deep hollows inside
  float hollow=0.; for(int i=0;i<2;i++){vec2 h=(q-uHollow[i].xy-.18*uWander[i])/uHollow[i].z; hollow=1.-(1.-hollow)*(1.-uHollow[i].w*exp(-dot(h,h)));}
  float lean=.5+.5*dot(q,vec2(.45,.35))+.3*uWander[2].x;
  vec3 col=mix(pal(.80+.60*lean),pal(uBase.y)*.75,hollow)*uBase.x*(.50+.72*smoothstep(.25,1.,r));
  for(int n=NF-1;n>=0;n--){vec4 f=film(n,q); col=col*exp(-1.5*f.a)+f.rgb;}
  // light adds; a soft shoulder keeps hue until layers really stack, then runs to cream
  float l=max(col.r,max(col.g,col.b)); vec3 t=col*(1.-exp(-l*1.5))*(1.-.22*exp(-l*.7))/.98/max(l,1e-4);
  vec3 hot=mix(vec3(1.),t/max(max(t.r,max(t.g,t.b)),1e-4),.38); t=mix(t,hot,(1.-exp(-pow(max(l-1.25,0.)*.34,1.3)))*.92);
  if(uMatte>0.){float lum=dot(t,vec3(.25,.6,.15));t=mix(t,mix(vec3(lum),t,.9)*.88+.003,uMatte);
    float g=hash(gl_FragCoord.xy)+hash(gl_FragCoord.xy+71.7)-1.;t*=1.+g*.16*uMatte;}
  t*=1.-.10*smoothstep(.90,1.,r);
  t=pow(max(t*cover,0.),vec3(1./2.2));
  if(uEdge>0.){float e=clamp((1.-r)/(.34*uEdge),0.,1.); t*=e*e*e*(e*(e*6.-15.)+10.);} // the colour simply thins out into the dark
  o=vec4(t+(hash(gl_FragCoord.xy+3.1)+hash(gl_FragCoord.yx+9.7)-1.)/255.*step(.002,cover),1);
}`;

const lin = (h) => [1, 3, 5].map((i) => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2));

export function createChroma(canvas, { colors = 'dusk', finish = 'luminous', edge = 0, theme = 'dark', dpr = Math.min(2, globalThis.devicePixelRatio || 1), seed = 7, manual = false } = {}) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('Chroma needs WebGL2');
  const prog = gl.createProgram();
  for (const [t, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); }
  gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog); const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  const U = {}; const u = (n) => (U[n] ??= gl.getUniformLocation(prog, n));

  let s0 = seed * 2654435761 >>> 0 || 1; const rnd = () => { s0 ^= s0 << 13; s0 ^= s0 >>> 17; s0 ^= s0 << 5; return (s0 >>> 0) / 4294967296; };
  let state = 'idle', given = null, t = 0, acc = 0, histT = 0, matte = finish === 'matte' ? 1 : 0;
  const speech = new SimulatedSpeech(seed), hist = new Float32Array(H * 4), now = [0, 0, 0, 0], slow = [0, 0, 0, 0];
  const row = (st, n) => LOOK[st].films[n].slice();
  const film = [0, 1, 2].map((n) => ({ v: row('idle', n), d: new Float64Array(KEYS.length), fold: 0, lean: 0 }));
  const look = (L) => [L.base, L.deep, L.fall, ...L.hollows], base = look(LOOK.idle), phase = [0, 0, 0];
  // smooth wander with no period: noise through two low-pass stages
  const wander = Array.from({ length: 8 }, () => ({ a: 0, b: 0, n: 0, left: 0 }));
  const drift = (w, dt, rate) => { w.left -= dt * rate; if (w.left <= 0) { w.left = 0.7 + rnd() * 1.1; w.n = rnd() * 2 - 1; } const k = 1 - Math.exp(-dt * rate * 1.1); w.a += (w.n - w.a) * k; w.b += (w.a - w.b) * k; return w.b; };

  function step(dt) {
    t += dt; const kc = 1 - Math.exp(-dt / 0.22); for (let i = 0; i < 15; i++) pal[i] += (palTo[i] - pal[i]) * kc; matte += (matteTo - matte) * kc; edgeNow += (edgeTo - edgeNow) * kc;
    const talking = state === 'speaking' || state === 'listening';
    const a = given ?? (talking ? speech.read(dt) : null), z = talking && a ? a : { level: 0, low: 0, mid: 0, high: 0 };
    const src = [z.level, z.low, z.mid, z.high];
    for (let i = 0; i < 4; i++) { const x = Math.min(1, Math.max(0, src[i] || 0)); now[i] += (x - now[i]) * (1 - Math.exp(-dt / (x > now[i] ? 0.05 : 0.12))); slow[i] += (x - slow[i]) * (1 - Math.exp(-dt / 0.5)); }
    histT += dt; while (histT >= HDT) { histT -= HDT; hist.copyWithin(4, 0, (H - 1) * 4); }
    const out = state === 'speaking' ? 1.35 : 0.25; for (let i = 0; i < 4; i++) hist[i] += (Math.pow(now[i], 0.85) * out - hist[i]) * (1 - Math.exp(-dt / 0.035));
    const L = LOOK[state], rate = { idle: 0.35, listening: 0.5, thinking: 0.8, speaking: 0.7 }[state];
    wander.forEach((w) => drift(w, dt, rate));
    const kb = 1 - Math.exp(-dt / 0.45); look(L).forEach((x, i) => { base[i] += (x - base[i]) * kb; });
    film.forEach((f, n) => {
      const g = L.films[n].slice(), w = wander[n].b, w2 = wander[n + 3].b;
      if (state === 'idle') { g[0] += 0.22 * w; g[1] += 0.18 * w2; g[4] += 0.45 * w2; g[2] += 0.22 * w; }
      if (state === 'listening') { const v = now[0]; g[3] *= 0.86 + 0.34 * v; g[9] *= 1.2 - 0.4 * v; g[12] *= 0.7 + 0.75 * v; g[13] *= 0.7 + 0.75 * v; g[0] += 0.06 * w; g[1] += 0.05 * w2; g[2] += 0.16 * w; g[5] *= 1 + 0.25 * slow[2]; }
      if (state === 'thinking') { f.fold += dt * [0.30, -0.23, 0.17][n] * (1 + 0.5 * w2); g[4] += 0.6 * Math.sin(f.fold * 2.1); g[8] += 0.55 * w; g[2] += 0.42 * w; g[0] += 0.14 * w2; g[1] += 0.12 * w; g[7] *= 1 + 0.4 * w2; }
      else { f.fold *= Math.exp(-dt / 0.8); }
      if (state === 'speaking') { g[0] += 0.12 * w; g[1] += 0.12 * w2 + 0.05 * slow[1]; g[2] += 0.30 * w; g[4] += 0.18 * w2; g[3] *= 0.85 + 0.35 * slow[0]; g[12] *= 0.6 + 0.6 * slow[0]; g[13] *= 0.62 + 0.55 * slow[0]; }
      const om = state === 'listening' ? 7.5 : 4.8; // damped springs, slightly over-damped: weight without wobble
      for (let i = 0; i < g.length; i++) { f.d[i] += (om * om * (g[i] - f.v[i]) - 2.1 * om * f.d[i]) * dt; f.v[i] += f.d[i] * dt; }
    });
  }
  let pal = null, palTo = null, matteTo = matte, edgeTo = +edge, edgeNow = edgeTo;
  const setColors = (p) => { const list = Array.isArray(p) ? p : CHROMA_PRESETS[p]; if (!list || list.length !== 5) throw new Error('Chroma: a palette is five hex colours or one of ' + Object.keys(CHROMA_PRESETS)); palTo = new Float32Array(list.flatMap(lin)); pal ??= palTo.slice(); if (manual || still?.matches) pal.set(palTo); };
  const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)'); setColors(colors);
  function render() {
    if (canvas.clientWidth) { const s = Math.max(1, Math.round(canvas.clientWidth * dpr)); if (canvas.width !== s) canvas.width = canvas.height = s; }
    gl.viewport(0, 0, canvas.width, canvas.height); gl.uniform2f(u('uRes'), canvas.width, canvas.height);
    const pack = (ids) => new Float32Array(film.flatMap((f) => ids.map((i) => f.v[i])));
    gl.uniform4fv(u('A'), pack([0, 1, 2, 3])); gl.uniform4fv(u('B'), pack([4, 5, 6, 8])); gl.uniform4fv(u('C'), pack([7, 9, 10, 11])); gl.uniform2fv(u('D'), pack([12, 13]));
    gl.uniform3fv(u('uPal'), pal); gl.uniform4fv(u('uVoice'), hist); gl.uniform3f(u('uBase'), base[0], base[1], base[2]); gl.uniform4fv(u('uHollow'), new Float32Array(base.slice(3)));
    gl.uniform2fv(u('uWander'), new Float32Array(wander.map((w) => w.b))); gl.uniform1f(u('uMatte'), matte); gl.uniform1f(u('uEdge'), edgeNow); gl.uniform1f(u('uScroll'), -histT / HDT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  const advance = (s) => { acc += s; while (acc > 1e-6) { const d = Math.min(acc, 1 / 120); step(d); acc -= d; } render(); };

  let onScreen = true, held = false;
  let raf = 0, prev = 0, seen = true, dead = false;
  const loop = (n) => { raf = 0; if (dead || !seen || document.hidden) return; const d = prev ? Math.min(0.05, (n - prev) / 1000) : 0; prev = n; if (!still?.matches) { advance(d); raf = requestAnimationFrame(loop); } else render(); };
  const wake = () => { if (!manual && !raf && !dead) { prev = 0; raf = requestAnimationFrame(loop); } };
  const io = manual ? null : new IntersectionObserver((e) => { onScreen = e[0].isIntersecting; seen = onScreen && !held; wake(); }); io?.observe(canvas);
  if (!manual) { document.addEventListener('visibilitychange', wake); still?.addEventListener('change', wake); wake(); }
  return {
    setState(s) { if (!LOOK[s]) throw new Error('Chroma: unknown state ' + s); state = s; if (still?.matches && !manual) { step(0); for (let i = 0; i < 360; i++) step(1 / 120); wake(); } },
    setAudio(a) { given = a; }, setColors(p) { setColors(p); wake(); }, setFinish(f) { matteTo = f === 'matte' ? 1 : 0; if (manual || still?.matches) matte = matteTo; wake(); },
    setEdge(v) { edgeTo = Math.max(0, Math.min(1, +v)); if (manual || still?.matches) edgeNow = edgeTo; wake(); }, // 0 a crisp disc, 1 a softly blurred one
   
    setPaused(v) { held = !!v; seen = onScreen && !held; wake(); },
    advance, render, dispose() { dead = true; cancelAnimationFrame(raf); io?.disconnect(); document.removeEventListener('visibilitychange', wake); still?.removeEventListener('change', wake); gl.deleteProgram(prog); gl.deleteVertexArray(vao); },
  };
}
