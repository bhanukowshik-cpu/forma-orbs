// Forma, MIT licence. https://github.com/bhanukowshik-cpu/forma-orbs
/**
 * Forma: Filament, a ball woven from very fine threads that keeps folding over itself (dependency-free WebGL2).
 *
 *  1. The surface is one closed skin. Slow currents slide it around, so it stretches in some places and folds over in others.
 *  2. Its brightness is simply how many threads lie behind each spot. Where the skin folds, threads bunch together, and that alone
 *     draws the bright ridges. The ball itself never changes size.
 *  3. Speech sends a ridge travelling across the skin, one for each syllable.
 */
const RINGS = 4, DT = 1 / 60, SIZE = 0.88; // SIZE: the ball's width, as a share of the canvas
const QUAD = `#version 300 es
void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); gl_Position=vec4(p*2.-1.,0,1); }`;
const NOISE = `
float hash(vec3 p){ uvec3 q=uvec3(ivec3(p)+4096)*uvec3(1597334673U,3812015801U,2798796415U); uint n=(q.x^q.y^q.z)*1597334673U; n^=n>>15; n*=2246822519U; return float(n>>8)/16777216.; }
vec4 noised(vec3 x){ vec3 p=floor(x),w=x-p,u=w*w*w*(w*(w*6.-15.)+10.),du=30.*w*w*(w*(w-2.)+1.);
  float a=hash(p),b=hash(p+vec3(1,0,0)),c=hash(p+vec3(0,1,0)),d=hash(p+vec3(1,1,0)),e=hash(p+vec3(0,0,1)),f=hash(p+vec3(1,0,1)),g=hash(p+vec3(0,1,1)),h=hash(p+vec3(1,1,1));
  float k0=a,k1=b-a,k2=c-a,k3=e-a,k4=a-b-c+d,k5=a-c-e+g,k6=a-b-e+f,k7=-a+b+c-d+e-f-g+h;
  return vec4(2.*(k0+k1*u.x+k2*u.y+k3*u.z+k4*u.x*u.y+k5*u.y*u.z+k6*u.z*u.x+k7*u.x*u.y*u.z)-1.,2.*du*vec3(k1+k4*u.y+k6*u.z+k7*u.y*u.z,k2+k5*u.z+k4*u.x+k7*u.z*u.x,k3+k6*u.x+k5*u.y+k7*u.x*u.y)); }
`;
const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
`;
const SKIN_V = HEAD + NOISE + `
uniform vec3 uFlow[3]; uniform vec4 uRing[${RINGS}]; uniform vec2 uAge[${RINGS}]; uniform float uAmp,uFold,uLean,uSize; out float vA,vZ,vT,vL,vJ,vK;
vec3 skin(vec3 n){
  vec3 q=n*uFold,v=vec3(noised(q+uFlow[0]).x,noised(q+uFlow[1]+7.3).x,noised(q+uFlow[2]-5.1).x); v+=.06*vec3(noised(q*2.1-uFlow[1]).x,noised(q*2.1+uFlow[2]+3.7).x,noised(q*2.1-uFlow[0]+9.2).x);
  vec3 m=uAmp*v; float dip=0.; // threads slide around the ball, never off it
  for(int i=0;i<${RINGS};i++){ float c=dot(n,uRing[i].xyz),a=acos(clamp(c,-.9999,.9999)),x=(a-uAge[i].x)/uAge[i].y; vec3 t=(n*c-uRing[i].xyz)/max(sqrt(1.-c*c),.05); float g=uRing[i].w*exp(-x*x)*(.6+.8*v.x); m+=1.15*g*t*smoothstep(0.,.35,sqrt(1.-c*c)); dip-=.10*g; } // a syllable: the skin is pushed along and rides up over itself
  m.z+=.42*uLean*smoothstep(-.5,.9,n.z); m=normalize(n+m/sqrt(1.+1.35*dot(m,m))); // no thread ever travels past the middle, so the skin can fold but never tear
  float d=noised(m*1.15+uFlow[1]*.8+13.).x; dip+=.05+.13*smoothstep(-.05,.75,d); return m*(1.-dip*smoothstep(0.,.55,abs(m.z))); } // hollows only inside: the outline is always the same circle
uniform int uMesh;
void main(){ int i=gl_VertexID%(uMesh+1),j=gl_VertexID/(uMesh+1),k=gl_InstanceID; vec2 s=tan((vec2(i,j)/float(uMesh)*2.-1.)*.785398); vec3 n=vec3(s,1); n=k==0?n:k==1?vec3(n.x,-n.y,-1):k==2?vec3(1,n.yx*vec2(1,-1)):k==3?vec3(-1,n.yx):k==4?vec3(n.x,1,-n.y):vec3(n.x,-1,n.y); n=normalize(n);
  vec3 a=normalize(abs(n.y)<.9?cross(n,vec3(0,1,0)):cross(n,vec3(1,0,0))),b=cross(n,a); const float e=.012; vec3 p=skin(n),pa=(skin(normalize(n+a*e))-p)/e,pb=(skin(normalize(n+b*e))-p)/e;
  vA=pa.x*pb.y-pa.y*pb.x; vJ=dot(cross(pa,pb),p); vK=noised(n*1.7-uFlow[0]*.6+41.).x; vZ=p.z; vT=asin(clamp(dot(n,normalize(vec3(.25,.93,.27))),-1.,1.)); vL=.5+.5*noised(n*1.1+uFlow[2]*.7+20.).x; gl_Position=vec4(p.xy*uSize,0,1); }`;
const SKIN_F = HEAD + `in float vA,vZ,vT,vL,vJ,vK; uniform float uThreads; out vec4 o;
void main(){ float d=1./(abs(vA)+.05),s=vT*uThreads,w=fwidth(s),x=abs(fract(s)-.5)*2.,see=smoothstep(.85,.22,w); // threads per spot; single threads show wherever they are far enough apart
  d*=mix(mix(.06,1.,smoothstep(-.12,.26,vJ)),mix(.20,1.,smoothstep(-.30,.12,vJ)),smoothstep(-.22,.10,vK)); // skin that is folded under lets light through, so a fold never fills in as a flat patch, and each ridge dissolves somewhere along its length
  float line=mix(1.,1.75*smoothstep(.55-w,.55+w,x)+.24,see*.40); d*=line*mix(mix(.34,.10,smoothstep(.1,.6,abs(vZ))),1.,smoothstep(.16,.60,vL)); float f=smoothstep(-.10,.55,vZ); o=vec4(d*(1.-f),d*f,d*f*smoothstep(.45,.9,vZ),1); }`;
// Light: the far side and the near side are two different lights that add up. Each gets hotter as its threads bunch together.
const LIGHT = `uniform vec3 uTone[5]; // far, far ridge, near, near ridge, hottest
float hot(float x,float a,float b){ return 1.-exp(-pow(max(0.,x-a)*b,1.25)); }
vec3 ridges(vec3 d){ return uTone[1]*hot(d.r,1.15,.25)+uTone[3]*hot(d.g,.55,.23)+uTone[4]*hot(d.g,2.0,.21); }
`;
const GLOW = HEAD + LIGHT + `uniform sampler2D uD; uniform vec2 uRes; out vec4 o;
void main(){ vec2 p=gl_FragCoord.xy/uRes,e=.25/uRes; vec3 c=vec3(0); for(int i=0;i<4;i++) c+=ridges(textureLod(uD,p+e*(vec2(i&1,i>>1)*2.-1.),0.).rgb); o=vec4(c*.25,1); }`;
const SHOW = HEAD + NOISE + LIGHT + `uniform sampler2D uD,uG; uniform vec2 uRes; uniform float uGain; out vec4 o;
vec3 soft(sampler2D uS,vec2 p,float l){ vec2 n=vec2(textureSize(uS,int(l))),q=p*n-.5,f=fract(q),b=floor(q); vec2 w0=(1.-f)*(1.-f)*(1.-f)/6.,w1=(4.-6.*f*f+3.*f*f*f)/6.,w3=f*f*f/6.,w2=1.-w0-w1-w3,g0=w0+w1,g1=w2+w3,h0=(b-.5+w1/g0)/n,h1=(b+1.5+w3/g1)/n; // smooth at any size, no blocks
  return g0.y*(g0.x*textureLod(uS,h0,l).rgb+g1.x*textureLod(uS,vec2(h1.x,h0.y),l).rgb)+g1.y*(g0.x*textureLod(uS,vec2(h0.x,h1.y),l).rgb+g1.x*textureLod(uS,h1,l).rgb); }
void main(){ vec2 p=gl_FragCoord.xy/uRes,m=p-.5; float px=1./uRes.x,far=length(m),inside=smoothstep(-1.1,1.1,(${SIZE}*.5-far)*uRes.x);
  p=.5+m*min(1.,(${SIZE}*.5-2.*px)/max(far,1e-5)); // a pixel on the outline takes the colour just inside it, and is blended with what is behind at the very end: blending any earlier turns the edge into steps
  vec3 d=textureLod(uD,p,0.).rgb*uGain; float in_=1.-exp(-3.*(d.r+d.g)),k=log2(float(textureSize(uG,0).x)/180.),s=max(0.,k+2.2),e=smoothstep(0.,.5,d.r+d.g);
  d=mix(d,(.5*soft(uD,p,floor(s))+.5*soft(uD,p,floor(s)+1.))*uGain,.62*e); // threads spread a little, so an edge fades instead of being cut
  vec3 c=uTone[0]*(1.-exp(-1.9*d.r))+uTone[2]*(1.-exp(-1.15*d.g)); // the two bodies add; a ridge takes over the colour under it, so a chosen colour stays that colour
  float a=hot(d.r,1.15,.25),b=hot(d.g,.55,.23),w=hot(d.g,2.0,.21); c=mix(c,uTone[1]*1.1+c*.25,a); c=mix(c,uTone[3]*1.1+c*.18,b); c=mix(c,uTone[4]*1.25,w);
  p=.5+m; vec3 spread=.30*soft(uG,p,max(0.,k+2.))+.30*soft(uG,p,max(0.,k+3.)),air=spread*.08; c+=spread*mix(.08,1.,in_); // the light of a ridge spreads along the skin around it
  c=c/pow(1.+pow(c,vec3(5)),vec3(.2)); c=mix(air,c,inside); in_*=inside; c=max(c+(hash(vec3(gl_FragCoord.xy,1))-.5)/255.,0.); o=vec4(c,max(in_,max(c.r,max(c.g,c.b)))); }`; // solid ball, see-through around it

const lin = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
/** Far side, far ridges, near side, near ridges, and the hottest folds. */
export const FILAMENT_PRESETS = {
  neon: ['#0522ff', '#00f0ff', '#5836f0', '#ff96e6', '#ffffff'], 'neon pink': ['#5a10ff', '#ff40e0', '#dc1070', '#ffb070', '#ffffff'], 'neon lime': ['#00743c', '#c8ff20', '#0070b4', '#7affe0', '#ffffff'], 'neon sunset': ['#d0004a', '#ffa21a', '#7a1ed2', '#ff8aa0', '#ffffff'],
  sapphire: ['#1a32a8', '#5ab4e6', '#4a3c9c', '#d89ac0', '#fff6fa'], ember: ['#8c1a10', '#f0a03c', '#6e1e5a', '#ff9a78', '#fff6e6'], jade: ['#0a5f50', '#7ce6a0', '#1e4a8c', '#a0e0dc', '#fbfff0'], orchid: ['#3a1e9c', '#e66ebe', '#8c2878', '#ffb49a', '#fff5fb'], gold: ['#8c5200', '#f5cd5a', '#7a2a1e', '#ffb482', '#fffbe8'], mono: ['#464e5f', '#b9c8dc', '#64626e', '#e1dadf', '#ffffff'] };
const look = (v) => { const c = FILAMENT_PRESETS[v] || v; if (!Array.isArray(c) || c.length !== 5 || !c.every((h) => /^#[0-9a-f]{6}$/i.test(h))) throw new Error('Filament: colors is five hex colours or one of ' + Object.keys(FILAMENT_PRESETS)); return c.flatMap(lin); };
const clamp01 = (x) => Math.max(0, Math.min(1, x || 0));

/** Everything the GPU does. One of these serves every Filament on the page. */
function painter(gl) {
  if (!gl) throw new Error('Filament needs WebGL2');
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('Filament needs float render targets');
  const program = (vs, fs) => {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('Filament shader: ' + gl.getShaderInfoLog(s));
      gl.attachShader(p, s); gl.deleteShader(s);
    }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Filament link: ' + gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[n] = gl.getUniformLocation(p, n); }
    return { p, u };
  };
  const skin = program(SKIN_V, SKIN_F), glow = program(QUAD, GLOW), show = program(QUAD, SHOW), empty = gl.createVertexArray();
  const layered = (n) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(n)) + 1, gl.RGBA16F, n, n); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_NEAREST], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; }; // a picture with ready-made softer copies
  const grid = (m) => { const cells = []; for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const a = j * (m + 1) + i; cells.push(a, a + 1, a + m + 1, a + 1, a + m + 2, a + m + 1); }
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(cells), gl.STATIC_DRAW); gl.bindVertexArray(null); return { m, vao, count: cells.length }; };
  const fine = grid(160), coarse = grid(80), kept = new Map(); // small ones need fewer points
  const attach = (t) => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return f; };
  const targets = (size) => { // drawing surfaces, reused by every instance of the same size; the six most recent sizes are kept
    let t = kept.get(size); if (t) { kept.delete(size); kept.set(size, t); return t; }
    if (kept.size > 5) { const [n, o] = kept.entries().next().value; kept.delete(n); gl.deleteTexture(o.dens); gl.deleteTexture(o.halo); gl.deleteRenderbuffer(o.ms); for (const f of [o.densF, o.haloF, o.msF]) gl.deleteFramebuffer(f); }
    t = { h: Math.max(8, size >> 1), dens: layered(size), ms: gl.createRenderbuffer(), msF: gl.createFramebuffer() }; t.halo = layered(t.h); t.densF = attach(t.dens); t.haloF = attach(t.halo);
    gl.bindRenderbuffer(gl.RENDERBUFFER, t.ms); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, gl.RGBA16F, size, size); gl.bindFramebuffer(gl.FRAMEBUFFER, t.msF); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, t.ms);
    kept.set(size, t); return t; };
  return function paint(size, k) {
    const t = targets(size), mesh = size < 260 ? coarse : fine;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.msF); gl.viewport(0, 0, size, size); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    let u = skin.u; gl.useProgram(skin.p); gl.bindVertexArray(mesh.vao); gl.uniform1i(u.uMesh, mesh.m); gl.uniform3fv(u.uFlow, k.flow); gl.uniform4fv(u.uRing, k.ring); gl.uniform2fv(u.uAge, k.age); gl.uniform1f(u.uAmp, k.amp); gl.uniform1f(u.uFold, k.fold); gl.uniform1f(u.uLean, k.lean); gl.uniform1f(u.uSize, SIZE); gl.uniform1f(u.uThreads, Math.min(130, size * 0.13)); gl.drawElementsInstanced(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0, 6);
    gl.disable(gl.BLEND); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, t.msF); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, t.densF); gl.blitFramebuffer(0, 0, size, size, 0, 0, size, size, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindVertexArray(empty); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t.dens); gl.generateMipmap(gl.TEXTURE_2D);
    u = glow.u; gl.bindFramebuffer(gl.FRAMEBUFFER, t.haloF); gl.viewport(0, 0, t.h, t.h); gl.useProgram(glow.p); gl.bindTexture(gl.TEXTURE_2D, t.dens); gl.uniform1i(u.uD, 0); gl.uniform2f(u.uRes, t.h, t.h); gl.uniform3fv(u.uTone, k.tone); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindTexture(gl.TEXTURE_2D, t.halo); gl.generateMipmap(gl.TEXTURE_2D);
    u = show.u; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, size, size); gl.useProgram(show.p); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, t.halo); gl.uniform1i(u.uG, 1); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t.dens); gl.uniform1i(u.uD, 0); gl.uniform2f(u.uRes, size, size); gl.uniform3fv(u.uTone, k.tone); gl.uniform1f(u.uGain, k.gain); gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}
let hub = null;
const sharedHub = () => { if (!hub || hub.gl.isContextLost()) { const cv = document.createElement('canvas'), gl = cv.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: true }); hub = { cv, gl, paint: painter(gl) }; } return hub; };

/**
 * canvas: any square canvas. colors: a preset name or five hex colours. dpr: pixel density, the screen's by default (at most 2).
 * seed: a different starting shape. manual: no clock, call advance(seconds) yourself (this one keeps its own GPU context).
 */
export function createFilament(canvas, { colors = 'neon', theme = 'dark', dpr, seed = 7, manual = false } = {}) {
  const own = manual ? canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: true }) : null, paintOwn = manual ? painter(own) : null;
  const flat = manual ? null : canvas.getContext('2d'); if (!manual) sharedHub();
  let rs = (seed * 2654435761) >>> 0 || 1;
  const rnd = () => { rs ^= rs << 13; rs ^= rs >>> 17; rs ^= rs << 5; return (rs >>> 0) / 4294967296; };
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(6.2831853 * rnd());
  // ---- voice ----
  let state = 'idle', time = 0, ext = null, carry = 0, toneTo = look(colors), toneNow = toneTo.slice();
  const w = { idle: 1, listening: 0, thinking: 0, speaking: 0 }, wv = { idle: 0, listening: 0, thinking: 0, speaking: 0 }, env = { level: 0, low: 0, mid: 0, high: 0 };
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

  // ---- the skin ----
  // how far it slides, how small the folds are, how fast it moves, how much it leans towards you
  const PLAN = { idle: [0.80, 0.80, 0.09, 0], listening: [0.88, 0.84, 0.13, 1], thinking: [1.10, 0.98, 0.24, 0], speaking: [0.84, 0.82, 0.18, 0] }, mix = PLAN.idle.slice();
  const flow = Array.from({ length: 3 }, () => ({ p: [30 * rnd(), 30 * rnd(), 30 * rnd()], a: 6.28 * rnd(), b: rnd() - 0.5, va: 0, vb: 0 }));
  const rings = Array.from({ length: RINGS }, () => ({ n: [0, 0, 1], age: 9, a: 0, w: 0.3 })); let next = 0, floor = 0, peak = 0, armed = true, swell = 0, swellV = 0;
  const flowAt = new Float32Array(9), ringAt = new Float32Array(RINGS * 4), ageAt = new Float32Array(RINGS * 2);
  function step() {
    time += DT;
    for (const k in w) { wv[k] += (36 * ((k === state ? 1 : 0) - w[k]) - 12 * wv[k]) * DT; w[k] += wv[k] * DT; } // eases in as well as out, never overshoots
    const a = voice(); for (const k in env) { const x = clamp01(a[k]); env[k] += (x - env[k]) * (1 - Math.exp(-DT / (x > env[k] ? 0.035 : 0.15))); }
    swellV += (100 * (env.level - swell) - 16 * swellV) * DT; swell += swellV * DT;
    for (let i = 0; i < 4; i++) { let g = 0; for (const k in w) g += w[k] * PLAN[k][i]; mix[i] = g; }
    flow.forEach((f, i) => { f.va += (-0.5 * f.va) * DT + 0.35 * gauss() * Math.sqrt(DT); f.vb += (-0.5 * f.vb - 0.4 * f.b) * DT + 0.25 * gauss() * Math.sqrt(DT); f.a += f.va * DT; f.b += f.vb * DT; const s = mix[2] * (1 + 7 * swell) * DT, c = Math.cos(f.b); f.p[0] += s * Math.cos(f.a) * c; f.p[1] += s * Math.sin(f.a) * c; f.p[2] += s * Math.sin(f.b); flowAt.set(f.p, i * 3); }); // each current wanders, never in a circle
    floor = Math.min(floor + DT * 0.5, env.level); peak = Math.max(env.level, peak - DT * 1.5);
    if (armed && env.level > floor + 0.1) { armed = false; if (state === 'speaking' || state === 'listening') { const r = rings[next++ % RINGS], g = 6.2832 * rnd(), z = 0.15 + 0.75 * rnd(), s = Math.sqrt(1 - z * z); r.n = [s * Math.cos(g), s * Math.sin(g), z]; r.age = 0; r.a = state === 'listening' ? 0.48 + 0.66 * env.level : 0.26 + 0.4 * env.level; r.w = 0.20 + 0.16 * env.low; } } else if (!armed && env.level < 0.72 * peak) armed = true;
    rings.forEach((r, i) => { r.age += DT; const e = Math.min(1, r.age / 0.12); ringAt.set([...r.n, r.a * e * e * (3 - 2 * e) * Math.exp(-r.age / 0.45)], i * 4); ageAt.set([0.15 + 2.1 * (1 - Math.exp(-r.age / 0.55)), r.w + 0.10 * r.age], i * 2); });
  }
  function render() {
    const ratio = Math.min(2, dpr ?? (globalThis.devicePixelRatio || 1)), size = canvas.clientWidth ? Math.max(16, Math.round(canvas.clientWidth * ratio)) : canvas.width;
    if (canvas.width !== size || canvas.height !== size) canvas.width = canvas.height = size;
    toneNow = toneNow.map((x, i) => x + (toneTo[i] - x) * 0.09);
    const look = { flow: flowAt, ring: ringAt, age: ageAt, tone: toneNow, fold: mix[1], amp: mix[0] * (1 + (0.36 * w.speaking + 0.6 * w.listening) * swell), lean: mix[3] * (0.55 + 0.45 * swell), gain: 1 + 0.25 * swell * (w.speaking + 0.5 * w.listening) };
    if (own) return paintOwn(size, look);
    const h = sharedHub(); if (h.cv.height < size) h.cv.width = h.cv.height = size;
    h.paint(size, look); flat.clearRect(0, 0, size, size); flat.drawImage(h.cv, 0, h.cv.height - size, size, size, 0, 0, size, size);
  }

  // ---- running ----
  let onScreen = true, held = false;
  let raf = 0, seen = false, prev = 0, io, dead = false;
  const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const run = () => seen && !document.hidden && !dead;
  function frame(t) {
    raf = 0; if (!run()) return;
    const dt = Math.min(0.05, (t - prev) / 1000); prev = t;
    if (!still?.matches) { carry += dt; while (carry >= DT * 0.98) { step(); carry -= DT; } }
    render(); if (!still?.matches) raf = requestAnimationFrame(frame);
  }
  const wake = () => { if (!manual && run() && !raf) { prev = performance.now(); raf = requestAnimationFrame(frame); } };
  const api = {
    gl: own,
    setColors(v) { toneTo = look(v); if (manual || still?.matches) toneNow = toneTo.slice(); wake(); },
    setState(name) { if (name in w) { if (name !== state && (name === 'listening' || name === 'speaking')) { armed = true; floor = env.level; } state = name; /* a new speaker is a new word, even with no gap between the voices */ nextSyll = Math.min(nextSyll, time + 0.1); if (still?.matches && !manual) { for (let i = 0; i < 120; i++) step(); wake(); } } },
    setAudio(a) { ext = a == null ? null : typeof a === 'number' ? { level: a, low: a, mid: a * 0.7, high: a * 0.5 } : a; },
    advance(seconds) { for (let i = Math.round(seconds / DT); i > 0; i--) step(); render(); },
    setPaused(v) { held = !!v; seen = onScreen && !held; wake(); },
    dispose() { dead = true; cancelAnimationFrame(raf); io?.disconnect(); document.removeEventListener('visibilitychange', wake); still?.removeEventListener?.('change', wake); own?.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
  for (let i = 0; i < 60; i++) step();
  render();
  if (!manual) {
    io = new IntersectionObserver((e) => { onScreen = e[e.length - 1].isIntersecting; seen = onScreen && !held; wake(); }); io.observe(canvas);
    document.addEventListener('visibilitychange', wake); still?.addEventListener?.('change', wake);
  }
  return api;
}
