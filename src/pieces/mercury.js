// Forma, MIT licence. https://github.com/bhanukowshik-cpu/forma-orbs
const vs=`#version 300 es
precision highp float;
uniform float uTime,uFlow,uEnergy,uPulse,uMotion,uDepth,uBroad,uFine,uTravel,uCross,uCrossT,uRim,uSwell,uSwellT,uWave;
out vec3 vSphere;
#define PI 3.14159265359
mat2 turn(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
float rollAt(float ph){return .090*sin(ph)+.013*sin(2.*ph+.85)+.003*sin(3.*ph+1.2);}
float relief(vec3 n){
  // A non-rotating diagonal coordinate field. Broad bands fold around the sphere.
  vec2 p=turn(-.72)*n.xy;
  // Every band field on a sphere has two poles. The warp below puts both just behind the outline, so the
  // face never shows a fixed bullseye or the broad flat (grey) patch around it.
  float a=p.x/(1.+.55*n.z), b=p.y;
  float curl=.1*n.z + .11*sin(b*2.5 + n.z*.9) + .06*b*b;
  float flow=.08*sin(b*2.5+uFlow*.74)+.045*sin(b*4.8-uFlow*.43+n.z*2.);
  // uTravel: the bands' travel, an integrated clock (listening runs it backwards).
  float phase= (a+curl+flow*(.50+uMotion*.50)) * 11.5 + uTravel;
  phase += .19*sin(a*4.9+b*2.4+uFlow*.39);
  phase += (.14+.22*uMotion+.16*uEnergy)*sin(phase+.65*sin(b*2.8+uFlow*.4));
  // Thinking: a ripple that runs along the folds.
  phase += uCross*sin(b*5.2+a*1.6-uCrossT);
  // Uneven, broad scoops connected by rounded, compressed ridges.
  // Fold count changes by merging and splitting, never by sliding the bands: idle (uBroad) lets neighbouring
  // folds merge into a few broad ones (the half-phase profile); thinking (uFine) splits each fold into finer ridges.
  float roll=mix(rollAt(phase),1.15*rollAt(.5*phase+1.3),uBroad)+uFine*.04*sin(2.*phase+.4);
  float detail=.003*sin(phase*3. + .9*sin(b*5.+uFlow*.8));
  // uWave: how strongly the voice ripples the folds (speaking much more than the others).
  float wave=uWave*(.004*uEnergy+.002*uPulse)*sin(phase*2.+b*4.6-uFlow*2.);
  return uDepth*(roll*(.88+.12*uMotion+.06*uEnergy) + detail*(.35+.5*uMotion)+wave);
}
vec3 surface(vec3 n){return (1.+relief(n))*n;}
vec3 surfaceNormal(vec3 n){
  vec3 t=normalize(cross(abs(n.y)>.92?vec3(1.,0.,0.):vec3(0.,1.,0.), n));
  vec3 b=cross(n,t);
  float e=.0045;
  vec3 dp=surface(normalize(n+t*e))-surface(normalize(n-t*e));
  vec3 dq=surface(normalize(n+b*e))-surface(normalize(n-b*e));
  return normalize(cross(dp,dq));
}

void main(){
 const int rows=128,cols=192;
 int cell=gl_VertexID/6, which=gl_VertexID%6;
 int ix=cell%cols,iy=cell/cols;
 int dx=(which==1||which==3||which==5)?1:0;
 int dy=(which==2||which==4||which==5)?1:0;
 float phi=float(ix+dx)/float(cols)*2.*PI;
 float lat=float(iy+dy)/float(rows)*PI-PI*.5;
 vec3 n=vec3(cos(lat)*cos(phi), sin(lat),cos(lat)*sin(phi));
 vSphere=n;
 // The folds reach the outline (uRim), and a slow low-order swell moves the silhouette itself.
 float wrinkle=relief(n)*.53*mix(uRim,1.,smoothstep(0.,.65,abs(n.z)));
 wrinkle+=uSwell*(sin(n.x*2.3+n.y*1.1+uSwellT)*.6+sin(n.y*2.9-n.z*1.3-uSwellT*.77)*.4);
 vec3 p=n*(1.+wrinkle);
 gl_Position=vec4(p.xy*.86, -p.z*.5,1.);
}
`;
const fs=`#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform float uTime, uFlow, uEnergy, uPulse, uMotion, uDepth, uRoughness, uSpectrum, uBroad, uFine, uTravel, uCross, uCrossT, uRim, uSwell, uSwellT, uWave;
uniform vec3 uTint;
in vec3 vSphere;
out vec4 outColor;
#define PI 3.14159265359
float sq(float x){return x*x;}
mat2 turn(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
float rollAt(float ph){return .090*sin(ph)+.013*sin(2.*ph+.85)+.003*sin(3.*ph+1.2);}
float relief(vec3 n){
  // A non-rotating diagonal coordinate field. Broad bands fold around the sphere.
  vec2 p=turn(-.72)*n.xy;
  // Every band field on a sphere has two poles. The warp below puts both just behind the outline, so the
  // face never shows a fixed bullseye or the broad flat (grey) patch around it.
  float a=p.x/(1.+.55*n.z), b=p.y;
  float curl=.1*n.z + .11*sin(b*2.5 + n.z*.9) + .06*b*b;
  float flow=.08*sin(b*2.5+uFlow*.74)+.045*sin(b*4.8-uFlow*.43+n.z*2.);
  // uTravel: the bands' travel, an integrated clock (listening runs it backwards).
  float phase= (a+curl+flow*(.50+uMotion*.50)) * 11.5 + uTravel;
  phase += .19*sin(a*4.9+b*2.4+uFlow*.39);
  phase += (.14+.22*uMotion+.16*uEnergy)*sin(phase+.65*sin(b*2.8+uFlow*.4));
  // Thinking: a ripple that runs along the folds.
  phase += uCross*sin(b*5.2+a*1.6-uCrossT);
  // Uneven, broad scoops connected by rounded, compressed ridges.
  // Fold count changes by merging and splitting, never by sliding the bands: idle (uBroad) lets neighbouring
  // folds merge into a few broad ones (the half-phase profile); thinking (uFine) splits each fold into finer ridges.
  float roll=mix(rollAt(phase),1.15*rollAt(.5*phase+1.3),uBroad)+uFine*.04*sin(2.*phase+.4);
  float detail=.003*sin(phase*3. + .9*sin(b*5.+uFlow*.8));
  // uWave: how strongly the voice ripples the folds (speaking much more than the others).
  float wave=uWave*(.004*uEnergy+.002*uPulse)*sin(phase*2.+b*4.6-uFlow*2.);
  return uDepth*(roll*(.88+.12*uMotion+.06*uEnergy) + detail*(.35+.5*uMotion)+wave);
}
vec3 surface(vec3 n){return (1.+relief(n))*n;}
vec3 surfaceNormal(vec3 n){
  vec3 t=normalize(cross(abs(n.y)>.92?vec3(1.,0.,0.):vec3(0.,1.,0.), n));
  vec3 b=cross(n,t);
  float e=.0045;
  vec3 dp=surface(normalize(n+t*e))-surface(normalize(n-t*e));
  vec3 dq=surface(normalize(n+b*e))-surface(normalize(n-b*e));
  return normalize(cross(dp,dq));
}
float boxLight(vec3 r,vec3 dir,vec2 extent,float a,float softness){
  dir=normalize(dir);
  vec3 x=normalize(cross(vec3(0.,1.,0.),dir));vec3 y=cross(dir,x);
  float f=dot(r,dir);
  if(f<=0.)return 0.;
  vec2 p=abs(turn(a)*vec2(dot(r,x),dot(r,y))/f)/extent;
  float d=pow(pow(p.x,6.)+pow(p.y,6.),1./6.);
  return (1.-smoothstep(1.-softness,1.+softness,d))*(.42+.58*exp(-2.8*d*d));
}
vec3 studio(vec3 r,float rough){
  float f=.13+rough*2.1;
  vec3 c=vec3(.010,.011,.015);
  c+=vec3(.108,.114,.129)*pow(max(0.,dot(r,normalize(vec3(-.8,.25,.5)))),3.);
  c+=vec3(.093,.102,.123)*pow(max(0.,dot(r,normalize(vec3(.6,-.7,.35)))),4.);
  c+=vec3(.115,.118,.126)*boxLight(r,vec3(-.15,.83,-.61),vec2(1.8,.65),-.2,.45+f);
  c+=vec3(.19,.20,.22)*boxLight(r,vec3(.1,-.86,-.64),vec2(1.4,.47),.25,.3+f);
  c+=vec3(1.25,1.30,1.4)*(.35+.65*smoothstep(-.75,.8,r.y))*boxLight(r,vec3(-.82,.38,.67),vec2(.86,.18),.28,f);
  c+=vec3(1.4,1.45,1.55)*(.4+.60*smoothstep(-.8,.8,r.x))*boxLight(r,vec3(.48,.71,.60),vec2(.34,.36),-.22,f);
  c+=vec3(1.3,1.35,1.44)*(.30+.70*smoothstep(-.3,.8,r.z))*boxLight(r,vec3(.88,-.38,.25),vec2(.23,.71),-.35,f);
  c+=vec3(.9,.95,1.0)*boxLight(r,vec3(-.62,-.65,.35),vec2(.55,.15),.6,f);
  c+=vec3(1.4,1.43,1.58)*boxLight(r,vec3(-.93,.2,-.55),vec2(.11,.8),.12,f);
  c+=vec3(.9,.92,.98)*boxLight(r,vec3(.93,.2,-.65),vec2(.11,1.2),-.15,f);
  c+=vec3(.85)*boxLight(r,vec3(.05,-.75,.78),vec2(.85,.07),-.35,f);
  // Secondary strip banks, positioned in world space, create the narrow nested chrome edges.
  c+=vec3(1.05,1.10,1.2)*boxLight(r,vec3(-.68,.53,-.68),vec2(.055,1.12),-.42,f);
  c+=vec3(.80,.84,.91)*boxLight(r,vec3(.70,-.56,-.72),vec2(.08,.9),.3,f);
  c+=vec3(.70,.72,.76)*boxLight(r,vec3(.10,.99,.21),vec2(1.25,.06),.10,f);
  return c;
}
vec3 film(float opd){
  // Stylized thin-film interference in reflected light, not bulk mercury dispersion.
  return .52+.48*cos(2.*PI*opd/vec3(.665,.535,.455)+vec3(.3,.15,0.));
}
vec3 tone(vec3 c){c=max(c,vec3(0));return pow(clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0.,1.),vec3(.52));}
// Shading is a pure function of the point on the sphere, so it can be supersampled exactly.
vec3 shade(vec3 g){
  vec3 geo=normalize(g);
  vec2 p=geo.xy;
  vec3 n=surfaceNormal(geo);
  vec3 view=normalize(vec3(-p*.065,1.));
  vec3 r=reflect(-view,n);
  float facing=clamp(dot(n,view),0.,1.);
  float grazing=pow(1.-facing,1.15);
  // Was uRoughness + clamp(|fwidth(n)|*8, 0, .12)*.4: the clamp holds it at .12 almost everywhere, and the
  // per-2x2-block derivative only added blocky crawl where it didn't.
  float rough=uRoughness+.048;
  vec3 base=studio(r,rough);
  vec3 t=normalize(cross(r,vec3(.31,.91,.18))+vec3(.0001));
  float shift=uSpectrum*(.012+.075*grazing);
  vec3 chroma=vec3(studio(normalize(r+t*shift),rough).r,base.g,studio(normalize(r-t*shift),rough).b);
  vec3 rgb=mix(base,chroma,.23+.68*grazing);
  float fold=clamp(length(n-geo),0.,1.);
  float spectralMask=smoothstep(.28,.88,fold)*(.22+.78*grazing);
  float opd=.55+1.9*sqrt(max(0.,1.-.62*facing*facing))+.23*sin(dot(geo,vec3(3.,-1.2,1.8))+uFlow*.32);
  vec3 tint=film(opd);
  rgb*=mix(vec3(1.), .43+1.08*tint, uSpectrum*spectralMask*.82);
  // Grazing reflections extend the spectral lines where metal folds turn sharply.
  rgb+=uSpectrum*.047*spectralMask*tint;
  rgb*=uTint;
  rgb*=.76+.24*sqrt(max(0.,geo.z));
  return tone(rgb);
}
void main(){
  // Where the fold normal turns faster than a pixel can sample (crease hairlines, steep fold walls), shade four
  // rotated-grid sub-pixel points and average them; everywhere else one sample, exactly as before.
  vec3 gx=dFdx(vSphere), gy=dFdy(vSphere);
  float hot=length(fwidth(surfaceNormal(normalize(vSphere))));
  vec3 c;
  if(hot>0.05){
    c=.25*(shade(vSphere+gx*.375+gy*.125)+shade(vSphere-gx*.375-gy*.125)+shade(vSphere+gx*.125-gy*.375)+shade(vSphere-gx*.125+gy*.375));
  }else c=shade(vSphere);
  outColor=vec4(c,1.);
}
`;
// One loop for a piece: stops off screen, in hidden tabs and when paused; draws one settled frame for reduced motion.
function runner(canvas, { manual, step, render, settle }) {
  const calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)'); let raf = 0, last = 0, seen = true, paused = false, dead = false;
  const tick = (now) => { raf = 0; if (dead || paused || !seen || document.hidden || calm?.matches) return; step(last ? Math.min(0.1, (now - last) / 1000) : 1 / 60); last = now; render(); raf = requestAnimationFrame(tick); };
  const wake = () => { if (manual || dead) return; if (calm?.matches) { settle(); return; } if (!raf) { last = 0; raf = requestAnimationFrame(tick); } };
  const io = manual ? null : new IntersectionObserver((e) => { seen = e.at(-1).isIntersecting; if (seen) wake(); }); io?.observe(canvas);
  if (!manual) { document.addEventListener('visibilitychange', wake); calm?.addEventListener('change', wake); wake(); }
  return { changed() { if (calm?.matches) wake(); }, pause(v) { paused = !!v; if (!paused) wake(); }, stop() { dead = true; cancelAnimationFrame(raf); io?.disconnect(); document.removeEventListener('visibilitychange', wake); calm?.removeEventListener('change', wake); } };
}
// Runtime for Mercury. The shaders above are the approved ones, unchanged.
const clamp = (x) => Math.max(0, Math.min(1, x || 0));
// Each state has its own fold character, not just its own speed.
const states={
 idle:{motion:.18,flow:.12,energy:0,gain:.12,calm:0,broad:.45,fine:0,travel:.16,pull:0,cross:0,crossSpd:.3,wave:1,rim:.1,swell:.02,swellSpd:.32,voiceSwell:0},
 listening:{motion:.47,flow:.34,energy:.13,gain:.95,calm:0,broad:0,fine:0,travel:-.85,pull:-1.6,cross:0,crossSpd:.6,wave:1.3,rim:.1,swell:.016,swellSpd:.5,voiceSwell:.012},
 thinking:{motion:.72,flow:.8,energy:.22,gain:.12,calm:.22,broad:0,fine:.6,travel:.3,pull:0,cross:.3,crossSpd:1.5,wave:1,rim:.1,swell:.018,swellSpd:.6,voiceSwell:0},
 speaking:{motion:.82,flow:.65,energy:.35,gain:2.3,calm:0,broad:0,fine:0,travel:1.2,pull:2.6,cross:.12,crossSpd:2.4,wave:4,rim:.2,swell:.018,swellSpd:1.1,voiceSwell:.055}};
const NAMES = Object.keys(states), OMEGA = 3.9;
export const MERCURY_PRESETS = { silver: [1, 0.99, 0.985], gold: [1, 0.77, 0.39], dark: [0.55, 0.61, 0.74] };
const tintOf = (v) => {
  if (MERCURY_PRESETS[v]) return MERCURY_PRESETS[v];
  if (!/^#[0-9a-f]{6}$/i.test(v || '')) throw new Error('Mercury: colors is a hex colour or one of ' + Object.keys(MERCURY_PRESETS));
  const c = [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16) / 255), top = Math.max(...c, 0.05);
  return c.map((x) => Math.min(1, 0.16 + 0.84 * (x / top)) * (0.55 + 0.45 * top));
};
const SEQ = [0.06, 0.61, 0.22, 0.89, 0.44, 0.13, 0.75, 0.95, 0.38, 0.1, 0.67, 0.48, 0.12, 0.06, 0.83, 0.38, 0.7, 0.09, 0.03];
const simulated = (t) => { const s = t * 6.8, i = Math.floor(s), x = s - i, f = x * x * (3 - 2 * x); return SEQ[i % SEQ.length] * (1 - f) + SEQ[(i + 1) % SEQ.length] * f; };

export function createMercury(canvas, { colors = 'silver', state: from = 'idle', dpr, depth = 0.96, roughness = 0.035, spectrum = 0.93, speed = 1, manual = false } = {}) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: false, depth: true, preserveDrawingBuffer: manual });
  if (!gl) throw new Error('Mercury needs WebGL2');
  const prog = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('Mercury shader: ' + gl.getShaderInfoLog(s));
    gl.attachShader(prog, s); gl.deleteShader(s);
  }
  gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('Mercury: ' + gl.getProgramInfoLog(prog));
  const loc = {}; for (const k of ['uResolution', 'uTint', 'uTime', 'uFlow', 'uEnergy', 'uPulse', 'uMotion', 'uDepth', 'uRoughness', 'uSpectrum', 'uBroad', 'uFine', 'uTravel', 'uCross', 'uCrossT', 'uRim', 'uSwell', 'uSwellT', 'uWave']) loc[k] = gl.getUniformLocation(prog, k);
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.clearColor(0, 0, 0, 0);

  let state = states[from] ? from : 'idle', level = null, tint = tintOf(colors).slice(), tintTo = tint.slice();
  const W = {}, WV = {}; for (const k of NAMES) { W[k] = k === state ? 1 : 0; WV[k] = 0; }
  const mixW = (key) => NAMES.reduce((s, k) => s + W[k] * states[k][key], 0);
  let clock = 0, flow = 0.6, motion = mixW('motion'), energy = 0, pulse = 0, voiceFast = 0, voiceEnergy = 0, travel = 0, crossT = 0, swellT = 0;
  function step(dt) {
    dt = Math.max(0.001, Math.min(0.05, dt));
    for (const k of NAMES) { const to = k === state ? 1 : 0, ex = Math.exp(-OMEGA * dt), d = W[k] - to, q = (WV[k] + OMEGA * d) * dt; W[k] = to + (d + q) * ex; WV[k] = (WV[k] - OMEGA * q) * ex; }
    const wl = W.listening, ws = W.speaking, calm = mixW('calm');
    const input = wl + ws < 1e-4 ? 0 : level != null ? clamp((wl + ws) * level) : clamp(ws * simulated(clock) + wl * (0.1 + 0.36 * simulated(clock * 0.72)));
    clock += dt;
    voiceFast += (input - voiceFast) * (1 - Math.exp(-dt * (input > voiceFast ? 25 : 7)));
    pulse = Math.max(pulse * Math.exp(-dt * 6), clamp((voiceFast - voiceEnergy) * 2.1));
    voiceEnergy += (voiceFast - voiceEnergy) * (1 - Math.exp(-dt * 6));
    energy = clamp(voiceEnergy + calm); motion = mixW('motion');
    flow += dt * (mixW('flow') + (mixW('gain') * energy + 0.35 * pulse) * speed);
    travel += dt * (mixW('travel') + mixW('pull') * voiceEnergy);
    crossT += dt * mixW('crossSpd'); swellT += dt * mixW('swellSpd');
    tint = tint.map((x, i) => x + (tintTo[i] - x) * (1 - Math.exp(-dt / 0.35)));
  }
  function render() {
    const size = Math.min(1350, Math.max(1, Math.round((canvas.clientWidth || canvas.width) * Math.min(2.5, dpr || Math.max(1.6, globalThis.devicePixelRatio || 1)))));
    if (canvas.width !== size || canvas.height !== size) canvas.width = canvas.height = size;
    gl.viewport(0, 0, size, size); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.useProgram(prog);
    gl.uniform2f(loc.uResolution, size, size); gl.uniform3fv(loc.uTint, tint);
    const u = { uTime: clock, uFlow: flow, uEnergy: energy, uPulse: pulse, uMotion: motion, uDepth: depth, uRoughness: roughness, uSpectrum: spectrum, uBroad: mixW('broad'), uFine: mixW('fine'), uTravel: travel, uCross: mixW('cross'), uCrossT: crossT, uRim: mixW('rim'), uSwell: mixW('swell') + mixW('voiceSwell') * voiceEnergy, uSwellT: swellT, uWave: mixW('wave') };
    for (const k in u) gl.uniform1f(loc[k], u[k]);
    gl.drawArrays(gl.TRIANGLES, 0, 128 * 192 * 6);
  }
  const advance = (s) => { for (let i = 0, n = Math.max(1, Math.round(s * 60)); i < n; i++) step(1 / 60); render(); };
  const loop = runner(canvas, { manual, step, render, settle: () => advance(3) });
  return {
    setState(s) { if (!states[s]) throw new RangeError('Mercury: unknown state ' + s); state = s; loop.changed(); },
    setAudio(a) { level = a == null ? null : clamp(typeof a === 'number' ? a : a.level); },
    setColors(v) { tintTo = tintOf(v).slice(); loop.changed(); },
    setPaused: loop.pause, advance, render,
    dispose() { loop.stop(); gl.deleteProgram(prog); },
  };
}
