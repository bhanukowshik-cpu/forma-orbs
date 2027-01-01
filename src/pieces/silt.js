// Forma, MIT licence. https://github.com/bhanukowshik-cpu/forma-orbs
/**
 * Forma: Silt. Very fine grains held in the air by sound (dependency-free WebGL2).
 *
 * One model drives everything:
 *  1. Every grain is a real particle with a position, a velocity and drag. None is ever respawned.
 *  2. Sound makes standing waves. Grains are pushed to the quiet sheets of the wave, its nodes, and leave the space
 *     between them empty. Changing state only changes the shape of the wave; the grains then travel there themselves.
 *  3. A weak tie to its own part of the cloud keeps each grain spread out. Some grains hear the sound less and stay loose.
 *  4. The bright lines are not drawn. They are where a curved sheet of grains is seen edge-on.
 */
const N = 640, DT = 1 / 60, FAM = 5, WAV = 3;
const QUAD = `#version 300 es
void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); gl_Position=vec4(p*2.-1.,0,1); }`;
const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
`;
const STEP = HEAD + `
#define FAM ${FAM}
#define WAV ${WAV}
uniform sampler2D uP,uV,uH; uniform float uT,uJit; uniform float uW[FAM]; // how strongly each wave sounds
uniform vec4 uF[FAM];       // node spacing as a wavenumber, main sheet, pull, share of grains that only go to the main sheet
uniform vec4 uK[FAM*WAV];   // direction and phase of the undulations
uniform float uA[FAM*WAV];  // their height
uniform vec2 uR;            // banding along a sheet: place and slant
uniform vec3 uS;            // where the listened-to sound comes from
layout(location=0) out vec4 oP; layout(location=1) out vec4 oV;
vec3 hash3(vec2 p,float t){ vec3 q=fract(vec3(p.xyx+t)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yxz+33.33); return fract((q.xxy+q.yxx)*q.zyx)-.5; }
// Smooth slow drift of the air (divergence-free)
vec3 air(vec3 p){ vec3 q=p*2.1; float t=uT; return vec3(sin(q.y+t*.31)+cos(q.z*1.3-t*.23),sin(q.z+t*.27)+cos(q.x*1.2+t*.19),sin(q.x-t*.29)+cos(q.y*1.4+t*.21)); }
void main(){
  ivec2 c=ivec2(gl_FragCoord.xy); vec4 P=texelFetch(uP,c,0),H=texelFetch(uH,c,0); vec3 p=P.xyz,v=texelFetch(uV,c,0).xyz;
  float id=H.w,ear=mix(.002,1.,pow(smoothstep(.22,.72,id),1.5)),deep=fract(id*7.31),half_=step(.5,fract(id*13.7));
  vec3 F=(H.xyz-p)*2.4+air(p)*(.05+.045*uW[0]); float inside=1.-smoothstep(.82,1.10,length(p)); // the sound fades at the edge of the cloud
  for(int f=0;f<FAM;f++){ float w=uW[f]; if(w<.002) continue;
    if(f==2||f==3) w*=f==2?half_:1.-half_;                           // two crossing waves: each grain follows one of them
    if(w<.002) continue;
    vec3 g=vec3(0,1,0); float h=p.y;
    if(f==1){ vec3 d=p-uS; h=length(d); g=d/h; w*=smoothstep(.35,.95,h); }
    for(int i=0;i<WAV;i++){ vec4 k=uK[f*WAV+i]; float a=uA[f*WAV+i];
      if(f==1){ float r=length(p.xz)+1e-4,x=k.x*r+k.w; h+=a*sin(x); g.xz+=a*k.x*cos(x)*p.xz/r; }
      else { float x=dot(k.xyz,p)+k.w; h+=a*sin(x); g+=a*k.xyz*cos(x); } }
    float K=uF[f].x,off=h-uF[f].y,pull=deep<uF[f].w?off/(1.+3.*off*off):sin(K*off)/K;
    F-=w*inside*uF[f].z*ear*pull*g/dot(g,g);
    if(f!=1&&half_*step(.35,deep)+step(.8,deep)>.5){ vec3 t=vec3(0,0,1)-g*g.z/dot(g,g); float kb=f==4?9.5:3.6; F-=w*inside*uF[f].z*ear*(f==4?.30:f==0?.8:.42)*sin(kb*(p.z-uR.x-uR.y*p.x))/kb*t; } } // and along each sheet some gather into bands, which makes its ridge
  float r=length(p),R=1.+.10*(fract(id*31.7)-.4)+.22*pow(fract(id*57.1),9.);
  if(r>R) F-=p/r*(r-R)*60.;
  F+=hash3(gl_FragCoord.xy,uT)*uJit*(1.6-ear);
  v+=F*${DT}; v*=exp(-${DT}*3.4); p+=v*${DT};
  oP=vec4(p,P.w); oV=vec4(v,0); }`;
const VS = HEAD + `
uniform sampler2D uP,uV,uH; uniform float uPx,uGain,uWarm; uniform vec3 uTone[3]; out vec3 vC; out float vS;
void main(){ ivec2 c=ivec2(gl_VertexID%${N},gl_VertexID/${N}); vec3 p=texelFetch(uP,c,0).xyz; float id=texelFetch(uH,c,0).w;
  float s=.978,t=.208; vec3 q=vec3(p.x,p.y*s-p.z*t,p.z*s+p.y*t);           // seen a little from above, always the same way
  float z=4.6-q.z; gl_Position=vec4(q.xy*3.55,0,z); float near=clamp(.5+.5*q.z,0.,1.);
  float a=fract(id*91.7),b=fract(id*47.3),big=pow(a,44.);                  // almost all are dust, a few are grains you can see
  float size=uPx*(1.05+.45*b+2.3*big)*(4.6/z); float d=max(size,1.35); gl_PointSize=d*2.; vS=d;
  float lit=mix(.34,1.4,near)*(.70+.55*dot(p,vec3(.62,.62,.30)))*(.45+.8*b+7.*big);
  vec3 tone=mix(uTone[0],uTone[1],smoothstep(.25,.9,fract(id*23.9))); tone=mix(tone,uTone[2],smoothstep(.80,1.,fract(id*71.3)));
  float hot=uWarm*smoothstep(.35,.7,id)*smoothstep(.1,1.,dot(p,vec3(.78,.18,.35))); vC=tone*mix(vec3(1),vec3(1.25,.95,.62),min(hot,1.)*.6)*lit*uGain*(size*size)/(d*d)*(1.+hot); }`;
const FS = HEAD + `
in vec3 vC; in float vS; out vec4 o; void main(){ vec2 d=(gl_PointCoord-.5)*2.; float r=dot(d,d); if(r>1.) discard; float e=1.-r; o=vec4(vC*e*e*e,1); }`;
const SHOW = HEAD + `
uniform sampler2D uI; out vec4 o; void main(){ vec3 c=texelFetch(uI,ivec2(gl_FragCoord.xy),0).rgb; float l=max(c.r,max(c.g,c.b)),m=1.-exp(-l);
  c=l>0.?mix(c/l,vec3(1),.28*m*m)*m:c; c=mix(1.055*pow(max(c,0.),vec3(1./2.4))-.055,12.92*c,vec3(lessThan(c,vec3(.0031308))));
  o=vec4(c+(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.,1); }`;

const lin = (h) => [1, 3, 5].map((i) => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2));
/** Three tones of grain: most, some, a few. */
export const SILT_PRESETS = { champagne: ['#dcae7c', '#cdbba6', '#ffeed6'], silver: ['#aeb4bd', '#d3d7dd', '#ffffff'], rose: ['#d99a8c', '#d8bcb4', '#ffe9e2'], jade: ['#86b79c', '#b4c8bb', '#ecfff4'], cobalt: ['#6f93dc', '#a9b9d8', '#eaf1ff'] };
const tones = (v) => { const t = Array.isArray(v) ? v : SILT_PRESETS[v]; if (!t || t.length !== 3 || !t.every((h) => /^#[0-9a-f]{6}$/i.test(h))) throw new Error('Silt: colors is three hex colours or one of ' + Object.keys(SILT_PRESETS)); return t.flatMap(lin); };
const clamp01 = (x) => Math.max(0, Math.min(1, x || 0));

export function createSilt(canvas, { colors = 'champagne', theme = 'dark', dpr, seed = 7, manual = false } = {}) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: manual });
  if (!gl) throw new Error('Silt needs WebGL2');
  if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('Silt needs float render targets');
  gl.getExtension('EXT_float_blend');
  const program = (vs, fs) => {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('Silt shader: ' + gl.getShaderInfoLog(s));
      gl.attachShader(p, s); gl.deleteShader(s);
    }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Silt link: ' + gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[n] = gl.getUniformLocation(p, n); }
    return { p, u };
  };
  let rs = (seed * 2654435761) >>> 0 || 1;
  const rnd = () => { rs ^= rs << 13; rs ^= rs >>> 17; rs ^= rs << 5; return (rs >>> 0) / 4294967296; };
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(6.2831853 * rnd());
  const mover = program(QUAD, STEP), dots = program(VS, FS), show = program(QUAD, SHOW), empty = gl.createVertexArray();
  const tex = (w, h, fmt, type, data) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, fmt, w, h, 0, gl.RGBA, type, data);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
  const start = new Float32Array(N * N * 4);
  for (let i = 0; i < N * N; i++) { const a = gauss(), b = gauss(), c = gauss(), l = Math.hypot(a, b, c) || 1, r = Math.pow(rnd(), 0.24); start.set([a / l * r, b / l * r, c / l * r, rnd()], i * 4); }
  const home = tex(N, N, gl.RGBA32F, gl.FLOAT, start);
  const side = [0, 1].map(() => { const p = tex(N, N, gl.RGBA32F, gl.FLOAT, start), v = tex(N, N, gl.RGBA32F, gl.FLOAT, null), f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, p, 0); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, v, 0); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]); return { p, v, f }; });
  let now = 0, image = null, imageF = gl.createFramebuffer(), imageS = 0;

  // ---- voice ----
  let state = 'idle', time = 0, ext = null, carry = 0, toneTo = tones(colors), toneNow = toneTo.slice();
  const w = { idle: 1, listening: 0, thinking: 0, speaking: 0 }, env = { level: 0, low: 0, mid: 0, high: 0 }, body = { level: 0, low: 0, mid: 0, high: 0 }, bodyV = { level: 0, low: 0, mid: 0, high: 0 };
  let syll = null, nextSyll = 0;
  function voice() {
    if (ext) return ext;
    if (state !== 'speaking' && state !== 'listening') return { level: 0, low: 0, mid: 0, high: 0 };
    if (time >= nextSyll) { // stand-in speech: phrases of uneven syllables, each with its own colour, then a breath
      const rest = !!syll && rnd() < 0.14, len = 0.14 + 0.15 * rnd(), a = 0.5 + 0.5 * rnd(), k = rnd();
      syll = rest ? null : { t0: time, len, a, low: 1 - 0.75 * k, mid: 0.35 + 0.65 * Math.sin(k * 3.14), high: 0.15 + 0.85 * k * k };
      nextSyll = time + len + (rest ? 0.16 + 0.2 * rnd() : 0.05 + 0.08 * rnd());
    }
    if (!syll || time > syll.t0 + syll.len) return { level: 0, low: 0, mid: 0, high: 0 };
    const x = (time - syll.t0) / syll.len, e = syll.a * Math.min(1, x * 5) * (1 - 0.5 * x);
    return { level: e, low: e * syll.low, mid: e * syll.mid, high: e * syll.high };
  }

  // ---- the standing waves ----
  const drift = Array.from({ length: 20 }, (_, i) => ({ x: 0, v: 0, T: 2.4 + (i % 5) * 0.5 })); // slow wander, never a sine
  const D = (i) => Math.max(-1.6, Math.min(1.6, drift[i].x));
  const K = new Float32Array(FAM * WAV * 4), A = new Float32Array(FAM * WAV), F = new Float32Array(FAM * 4), W = new Float32Array(FAM), turn = new Float64Array(FAM * WAV), S = [0, 0, 0];
  const wave = (f, i, k, a, speed, phase) => { const j = f * WAV + i; turn[j] += speed * DT; K.set([...k, turn[j] + phase], j * 4); A[j] = a; };
  function drive() {
    time += DT;
    for (const k in w) w[k] += ((k === state ? 1 : 0) - w[k]) * (1 - Math.exp(-DT / 0.35));
    const a = voice();
    for (const k in env) { const x = clamp01(a[k]); env[k] += (x - env[k]) * (1 - Math.exp(-DT / (x > env[k] ? 0.04 : 0.16)));
      const om = k === 'high' ? 20 : k === 'mid' ? 14 : 10; bodyV[k] += (om * om * (env[k] - body[k]) - 1.5 * om * bodyV[k]) * DT; body[k] += bodyV[k] * DT; } // the wave itself has weight
    drift.forEach((d) => { d.v += (-d.v * 2 / d.T - d.x / (d.T * d.T)) * DT + gauss() * Math.sqrt(DT) * 2 / Math.pow(d.T, 1.5); d.x += d.v * DT; });
    const L = body.level, lo = body.low, mi = body.mid, hi = body.high;
    W.set([w.idle, w.listening, w.thinking, w.thinking, w.speaking]);
    // idle: loose, a slow swell
    F.set([6.6, 0.12 + 0.07 * D(0), 8, 0.12], 0);
    wave(0, 0, [1.9, 0, 0.8], 0.24 + 0.06 * D(1), 0.30, 0.4); wave(0, 1, [-1.1, 0, 2.3], 0.17 + 0.05 * D(2), -0.24, 2.0); wave(0, 2, [3.4, 0, -1.2], 0.045, -0.15, 1);
    // listening: shells around a sound from above, a bowl; the voice ripples across it
    S[0] = 0.10 * D(3); S[1] = 1.12 + 0.03 * D(4); S[2] = 0.08 * D(5);
    F.set([27, 1.27 - 0.10 * L, 60 + 50 * L, 0.62], 4);
    wave(1, 0, [9, 0, 0], 0.012 + 0.055 * lo, -5, 0); wave(1, 1, [15, 0, 0], 0.035 * mi, -8, 1); wave(1, 2, [24, 0, 0], 0.016 * hi, -12, 2);
    // thinking: two standing waves that cross, and keep changing where
    F.set([10, 0.16 + 0.05 * D(6), 66, 0.1], 8); F.set([10, 0.12 + 0.05 * D(7), 66, 0.1], 12);
    wave(2, 0, [2.7, 0, 0.7], 0.23 + 0.05 * D(8), 0.32, 0.3 + 0.25 * D(13)); wave(2, 1, [1.2, 0, -2.2], 0.10 + 0.04 * D(9), -0.4, 0); wave(2, 2, [4.6, 0, 1.4], 0.03, 0.7, 0);
    wave(3, 0, [2.7, 0, -0.7], -0.23 + 0.05 * D(10), 0.32, 0.3 + 0.25 * D(14)); wave(3, 1, [-1.4, 0, 2.0], 0.10 + 0.04 * D(11), 0.5, 1); wave(3, 2, [4.2, 0, -1.6], 0.03, -0.6, 2);
    // speaking: the voice drives the waves. Low sounds lift the whole sheet, middle ones fold it, high ones ripple it.
    F.set([13.5, 0.05 + 0.05 * D(12), 85 + 60 * L, 0.10], 16);
    wave(4, 0, [2.9, 1.1, 1.3], 0.17 + 0.24 * lo, 0.9, 2.4); wave(4, 1, [4.4, 0.5, -1.6], 0.03 + 0.12 * mi, -1.2, 0.5); wave(4, 2, [9.5, 0, 3.5], 0.045 * hi, 3, 0);
  }
  const bind = (unit, t, u) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(u, unit); };
  function step() {
    drive();
    const from = side[now], to = side[1 - now], u = mover.u; gl.disable(gl.BLEND); gl.bindFramebuffer(gl.FRAMEBUFFER, to.f); gl.viewport(0, 0, N, N); gl.useProgram(mover.p); gl.bindVertexArray(empty);
    bind(0, from.p, u.uP); bind(1, from.v, u.uV); bind(2, home, u.uH); gl.uniform1f(u.uT, time % 1000); gl.uniform1f(u.uJit, 0.8 + 2.5 * w.speaking * body.high);
    gl.uniform1fv(u.uW, W); gl.uniform4fv(u.uF, F); gl.uniform4fv(u.uK, K); gl.uniform1fv(u.uA, A); gl.uniform3fv(u.uS, S); gl.uniform2f(u.uR, 0.30 + 0.12 * D(15), 0.25 * D(16)); gl.drawArrays(gl.TRIANGLES, 0, 3); now = 1 - now;
  }
  function render() {
    const ratio = Math.min(2, dpr ?? (globalThis.devicePixelRatio || 1)), size = canvas.clientWidth ? Math.max(16, Math.round(canvas.clientWidth * ratio)) : canvas.width;
    if (canvas.width !== size || canvas.height !== size) canvas.width = canvas.height = size;
    if (imageS !== size) { if (image) gl.deleteTexture(image); image = tex(size, size, gl.RGBA16F, gl.HALF_FLOAT, null); imageS = size; gl.bindFramebuffer(gl.FRAMEBUFFER, imageF); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, image, 0); }
    toneNow = toneNow.map((x, i) => x + (toneTo[i] - x) * 0.09);
    gl.bindFramebuffer(gl.FRAMEBUFFER, imageF); gl.viewport(0, 0, size, size); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    let u = dots.u; gl.useProgram(dots.p); gl.bindVertexArray(empty); bind(0, side[now].p, u.uP); bind(2, home, u.uH); gl.uniform1f(u.uPx, size / 1600); gl.uniform1f(u.uGain, 0.36); gl.uniform1f(u.uWarm, w.speaking * (0.5 + 1.6 * body.level)); gl.uniform3fv(u.uTone, toneNow);
    gl.drawArrays(gl.POINTS, 0, N * N); gl.disable(gl.BLEND);
    u = show.u; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, size, size); gl.useProgram(show.p); bind(0, image, u.uI); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // ---- running ----
  let onScreen = true, held = false;
  let raf = 0, seen = false, prev = 0, io, dead = false;
  const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const run = () => seen && !document.hidden && !dead;
  // Warming up takes many steps. Live, they are spread over frames so the page never freezes; `ready` says when the first real picture is up.
  let left = !manual && !still?.matches ? 180 : 0, up; const ready = new Promise((ok) => { up = ok; });
  const warming = () => { if (left <= 0) return false; const t0 = performance.now(); for (let i = 0; i < 6 && left > 0 && performance.now() - t0 < 9; i++, left--) step(); if (left <= 0) { render(); up(); } return true; };
  function frame(t) {
    raf = 0; if (!run()) return;
    if (warming()) { prev = t; raf = requestAnimationFrame(frame); return; }
    const dt = Math.min(0.05, (t - prev) / 1000); prev = t;
    if (!still?.matches) { carry += dt; while (carry >= DT * 0.98) { step(); carry -= DT; } }
    render(); if (!still?.matches) raf = requestAnimationFrame(frame);
  }
  const wake = () => { if (!manual && run() && !raf) { prev = performance.now(); raf = requestAnimationFrame(frame); } };
  const api = {
    gl, ready,
    setColors(v) { toneTo = tones(v); if (manual || still?.matches) toneNow = toneTo.slice(); wake(); },
    setState(name) { if (name in w) { state = name; nextSyll = Math.min(nextSyll, time + 0.1); if (still?.matches && !manual) { for (let i = 0; i < 120; i++) step(); wake(); } } },
    setAudio(a) { ext = a == null ? null : typeof a === 'number' ? { level: a, low: a, mid: a * 0.7, high: a * 0.5 } : a; },
    advance(seconds) { for (let i = Math.round(seconds / DT); i > 0; i--) step(); render(); },
    setPaused(v) { held = !!v; seen = onScreen && !held; wake(); },
    dispose() { dead = true; cancelAnimationFrame(raf); io?.disconnect(); document.removeEventListener('visibilitychange', wake); still?.removeEventListener?.('change', wake); gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
  if (left <= 0) { for (let i = 180; i > 0; i--) step(); render(); up(); } // settled before the first frame
  if (!manual) {
    io = new IntersectionObserver((e) => { onScreen = e[e.length - 1].isIntersecting; seen = onScreen && !held; wake(); }); io.observe(canvas);
    document.addEventListener('visibilitychange', wake); still?.addEventListener?.('change', wake);
  }
  return api;
}
