// Forma, MIT licence. https://github.com/bhanukowshik-cpu/forma-orbs
/**
 * Forma: Velvet, a ball of short silk pile with a wind moving over it (dependency-free WebGL2).
 *
 *  1. The air is a real flow: a small fluid over the face of the ball, solved every frame. Each syllable is a gust.
 *  2. Every spot of pile has a lean. The air bends it, its own spring brings it back past upright and it settles, the way grass does.
 *     Nothing else moves: the ball is still, the light is still, the roots are still.
 *  3. The pile is drawn as real fibres, a few layers deep, leaning with that direction. They are lit as fibres: seen from the side
 *     they shine, looked into along their length they go dark. That is where every light and dark patch comes from.
 */
const S = 256, A = 128, DT = 1 / 60, MAX = 7, SPAN = 1.08;
const QUAD = `#version 300 es
void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); gl_Position=vec4(p*2.-1.,0,1); }`;
const HEAD = `#version 300 es
precision highp float; precision highp int;
float hash(ivec2 p){ uvec2 q=uvec2(p+4096)*uvec2(1597334673U,3812015801U); uint n=(q.x^q.y)*1597334673U; n^=n>>15; n*=2246822519U; n^=n>>13; return float(n>>8)/16777216.; }
float hash3(ivec3 p){ return hash(p.xy+ivec2(p.z*37,p.z*101)); }
float noise(vec3 x){ vec3 p=floor(x),f=x-p; f=f*f*f*(f*(f*6.-15.)+10.); ivec3 i=ivec3(p);
  vec4 a=vec4(hash3(i),hash3(i+ivec3(1,0,0)),hash3(i+ivec3(0,1,0)),hash3(i+ivec3(1,1,0))),b=vec4(hash3(i+ivec3(0,0,1)),hash3(i+ivec3(1,0,1)),hash3(i+ivec3(0,1,1)),hash3(i+ivec3(1,1,1)));
  a=mix(a,b,f.z); a.xy=mix(a.xz,a.yw,f.x); return mix(a.x,a.y,f.y)*2.-1.; }
`;
// one tile of pile seen from above: how tall the fibre at each spot is, and its own small difference from its neighbours
const FIBRES = HEAD + `out vec4 o; void main(){ vec2 x=gl_FragCoord.xy/4.; ivec2 c=ivec2(floor(x)); float best=0.,id=.5;
  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ ivec2 k=c+ivec2(i,j),w=(k+256)%256; vec2 p=vec2(k)+.2+.6*vec2(hash(w),hash(w+517)); float tall=.62+.38*hash(w+1031),d=length(x-p),v=tall*(1.-smoothstep(.12,.74,d)); if(v>best){ best=v; id=hash(w+2063); } }
  o=vec4(best,id,0,1); }`;
const AIR = HEAD + `out vec4 o; const int A=${A}; vec2 at(ivec2 c){ return ((vec2(c)+.5)/${A}.*2.-1.)*${SPAN}; }
`;
// the wind carries itself, and gusts push it. In zw: how far the air has carried the lie of the pile from where it belongs
const WIND = AIR + `uniform sampler2D uW; uniform vec4 uA[${MAX}],uB[${MAX}]; uniform float uT,uDrag,uRough,uHome,uCarry; uniform vec2 uMain;
void main(){ ivec2 c=ivec2(gl_FragCoord.xy); vec2 p=at(c),v=texelFetch(uW,c,0).xy; vec2 m=p-.5*${DT}*v; v=textureLod(uW,m/${SPAN}*.5+.5,0.).xy; vec4 s=textureLod(uW,(p-${DT}*v)/${SPAN}*.5+.5,0.); v=s.xy; vec2 near=vec2(0),calm=vec2(0); for(int k=0;k<4;k++){ vec4 e=textureLod(uW,(p-${DT}*v+(k==0?vec2(1,0):k==1?vec2(-1,0):k==2?vec2(0,1):vec2(0,-1))*${(2.5 * 2 * 1.08 / 128).toFixed(5)})/${SPAN}*.5+.5,0.); near+=.25*e.zw; calm+=.25*e.xy; } v=mix(v,calm,.16); // thick, soft air: it bends and spreads, but never winds up into a small whirl
  vec2 far=(mix(s.zw,near,.36)+v*uCarry*${DT})*uHome; far/=max(1.,length(far)/.52); // neighbouring sweeps blend, so the pattern stays broad and never turns to threads
  float sp=length(v); vec2 q=p*3.4; float e=.35; // moving air is never smooth: it breaks into smaller gusts as it goes
  float a=noise(vec3(q.x,q.y+e,uT*.9)),b=noise(vec3(q.x,q.y-e,uT*.9)),d=noise(vec3(q.x+e,q.y,uT*.9)),f=noise(vec3(q.x-e,q.y,uT*.9));
  v+=vec2(a-b,f-d)*min(sp,1.2)*uRough*${DT}; v+=(uMain*(.6+.9*noise(vec3(p*1.2-uMain*uT*.8,uT*.25)))-v)*.55*${DT};
  for(int i=0;i<${MAX};i++){ if(uB[i].w<=0.) continue; vec2 r=(p-uA[i].xy)/uB[i].x; v+=(uB[i].yz-v)*exp(-dot(r,r)*1.6)*(1.-exp(-uB[i].w*${DT})); }
  o=vec4(v*exp(-uDrag*${DT}),far); }`;
const DIVERGE = AIR + `uniform sampler2D uW; vec2 v(ivec2 c){ return texelFetch(uW,clamp(c,ivec2(0),ivec2(A-1)),0).xy; } void main(){ ivec2 c=ivec2(gl_FragCoord.xy); o=vec4(.5*(v(c+ivec2(1,0)).x-v(c-ivec2(1,0)).x+v(c+ivec2(0,1)).y-v(c-ivec2(0,1)).y),0,0,1); }`;
const PRESS = AIR + `uniform sampler2D uP,uQ; float p(ivec2 c){ return any(lessThan(c,ivec2(0)))||any(greaterThanEqual(c,ivec2(A)))?0.:texelFetch(uP,c,0).r; } // open edges: air leaves over the side of the ball
void main(){ ivec2 c=ivec2(gl_FragCoord.xy); o=vec4((p(c+ivec2(1,0))+p(c-ivec2(1,0))+p(c+ivec2(0,1))+p(c-ivec2(0,1))-texelFetch(uQ,c,0).r)*.25,0,0,1); }`;
const SETTLE = AIR + `uniform sampler2D uW,uP; float p(ivec2 c){ return any(lessThan(c,ivec2(0)))||any(greaterThanEqual(c,ivec2(A)))?0.:texelFetch(uP,c,0).r; }
void main(){ ivec2 c=ivec2(gl_FragCoord.xy); vec4 s=texelFetch(uW,c,0); s.xy-=.5*vec2(p(c+ivec2(1,0))-p(c-ivec2(1,0)),p(c+ivec2(0,1))-p(c-ivec2(0,1))); o=s; }`;
// the pile: lean in xy, how fast it is moving in zw
const BEND = HEAD + `uniform sampler2D uL,uW; uniform float uT,uIn,uFirst; out vec4 o;
vec2 rest(vec2 p){ // how the pile lies in still air: long sweeps, always very slowly changing
  vec2 w=p+.42*vec2(noise(vec3(p*1.1,uT*.045+3.)),noise(vec3(p*1.1,uT*.045+17.)));
  float a=.4+5.4*dot(w,vec2(.66,-.75))+1.5*noise(vec3(p*1.3,uT*.05+31.))+1.6*noise(vec3(uT*.07,4.,6.)); // bands, never rings
  a+=.20*noise(vec3(p*6.,uT*.04+90.))+.20*noise(vec3(p*17.,uT*.03+110.)); // no cloth lies perfectly even
  return vec2(cos(a),sin(a))*(.82+.14*noise(vec3(p*1.6,uT*.06+50.)))*(1.-.50*uIn); /* listening: the pile stands up, so the ball goes deep and dark */
}
void main(){ ivec2 c=ivec2(gl_FragCoord.xy); vec2 u=gl_FragCoord.xy/${S}.,p=(u*2.-1.)*${SPAN}; vec4 air=textureLod(uW,u,0.); vec2 g=rest(p-air.zw); if(uFirst>.5){ o=vec4(g,0,0); return; }
  vec4 s=texelFetch(uL,c,0),m=vec4(0); for(int k=0;k<4;k++){ ivec2 e=k==0?ivec2(1,0):k==1?ivec2(-1,0):k==2?ivec2(0,1):ivec2(0,-1); m+=.25*texelFetch(uL,clamp(c+e,ivec2(0),ivec2(${S - 1})),0); }
  s+=(m-s)*.10; // fibres rest against their neighbours
  vec2 w=air.xy; float sp=length(w),h=.84*sp*sp/(sp*sp+mix(1.1,.45,uIn)); /* standing pile is easily bent */ vec2 to=mix(g,w/max(sp,1e-4)*.97,h);
  float stiff=mix(8.,10.5,h); s.zw+=(stiff*stiff*(to-s.xy)-2.*.42*stiff*s.zw)*${DT}; s.xy+=s.zw*${DT};
  float n=length(s.xy); if(n>.98){ vec2 d=s.xy/n; s.xy=d*.98; s.zw-=d*max(0.,dot(s.zw,d)); } o=s; }`;
const N = 22;
const SHOW = HEAD + `uniform sampler2D uL,uF; uniform vec2 uRes; uniform vec3 uDye,uSheen; out vec4 o;
const vec3 K=normalize(vec3(-.52,.62,.60)),V=vec3(0,0,1); const float H=.034,FINE=${(170 / 256 * 1.41421).toFixed(5)};
void main(){ vec2 s=(gl_FragCoord.xy-.5*uRes)/(.5*uRes.y*.92); float r=length(s),px=2./(uRes.y*.92); if(r>1.+px){ o=vec4(0); return; }
  float r0=r,rim=1.-max(.70*H,1.5*px); if(r>rim){ s*=rim/r; r=rim; } // the pile thins out just inside the outline: carry the last full fibres out to the edge
  float R=uRes.y*.46; vec3 col=vec3(0); float thru=1.,last=sqrt(max(0.,1.-r*r));
  vec3 n0=vec3(s,last)/max(1.,r); vec2 m0=n0.xy/sqrt(1.+n0.z); vec2 lean=textureLod(uL,(m0/${SPAN}*.5+.5),0.).xy; float bend=min(length(lean),.98);
  vec3 kH=normalize(K+V),L2=normalize(vec3(.86,-.30,-.18)),H2=normalize(L2+V),L3=normalize(vec3(-.5,-.75,.1));
  float lod=log2(max(FINE*1024./(1.41421*R),1e-3))+1.3*clamp(1.4-R/160.,0.,1.)+.35*(1.-n0.z)+3.2*smoothstep(.42,.05,n0.z); // too fine to see at the edge: a clean line, never a ragged one
  for(int i=0;i<${N};i++){ float t=1.-(float(i)+.5)/${N}.,rad=1.-H*(1.-t); if(rad<=r) break;
    float z=sqrt(rad*rad-r*r); vec3 n=vec3(s,z)/rad; vec2 m=n.xy/sqrt(1.+n.z); float step_=max(last-z,0.); last=z;
    vec2 root=m-lean*t*(.4+.6*t)*H*1.05; vec4 f=textureLod(uF,root*FINE,lod); float in_=smoothstep(t-.22,t+.10,f.r);
    float a=1.-exp(-in_*step_/H*7.5); if(a<=.0005) continue;
    // the frame the lean lives in: away from the middle of the view, and around it
    vec2 e=length(n.xy)>1e-4?normalize(n.xy):vec2(1,0); vec3 out_=vec3(e*n.z,-length(n.xy)),rnd=vec3(-e.y,e.x,0); vec2 j=vec2(f.g-.5,fract(f.g*7.31)-.5)*.42;
    vec2 q=vec2(dot(lean,e),dot(lean,rnd.xy))+j*.8; float b=min(length(q),.97)*.86; q=normalize(q+1e-5)*b; vec3 T=normalize(n*sqrt(1.-b*b)+out_*q.x+rnd*q.y);
    float sk=sqrt(max(0.,1.-dot(T,K)*dot(T,K))),sh=sqrt(max(0.,1.-dot(T,kH)*dot(T,kH))),s2=sqrt(max(0.,1.-dot(T,H2)*dot(T,H2)));
    float wrap=.05+.95*smoothstep(-.60,.95,dot(n,K)),deep=.10+.90*t*t; float own=.66+.52*f.g+1.3*smoothstep(.90,1.,f.g);
    float back=pow(smoothstep(-.05,1.,dot(n,L2)),1.4),low=smoothstep(.35,1.,dot(n,L3));
    vec3 c=uDye*(.05+.42*sk*sk*wrap)*deep; c+=uSheen*(2.15*pow(sh,24.)*wrap*own)*deep; c+=mix(uSheen,vec3(dot(uSheen,vec3(.33))),.15)*(.80*pow(s2,6.)*back+.14*low)*deep;
    c+=uSheen*.30*pow(1.-n.z,3.)*(.35+.65*wrap)*t; // tips catch light at the edge of the ball
    col+=thru*a*c; thru*=1.-a; if(thru<.01) break; }
  float edge=1.-smoothstep(1.-px*2.1,1.-px*.3,r0);
  col/=max(1.-thru,.15); col=1.-exp(-col*1.5); col=mix(1.055*pow(max(col,0.),vec3(1./2.4))-.055,12.92*col,vec3(lessThan(col,vec3(.0031308))))*edge;
  o=vec4(col+(hash(ivec2(gl_FragCoord.xy))-.5)/255.*edge,edge); }`;

const lin = (h) => [1, 3, 5].map((i) => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2));
/** [the dye deep in the pile, the sheen on the side of a fibre] */
export const VELVET_PRESETS = { sapphire: ['#1536a4', '#6f98f2'], burgundy: ['#8a0f30', '#f0708a'], emerald: ['#04603f', '#54cf9c'], plum: ['#53218f', '#b489f0'], bronze: ['#7c4212', '#f2b26c'], graphite: ['#2c2e36', '#a6abb8'],
  rose: ['#a8405c', '#ffc2cc'], ivory: ['#c9a26a', '#fff4e0'], moss: ['#3a4a12', '#b9cc62'],
  // shot velvet: the cloth is one colour and its shine another
  peacock: ['#053f66', '#4fe0b0'], dusk: ['#3a1a78', '#ff9a78'], copper: ['#5a0c22', '#ff9c54'], orchid: ['#14247a', '#f07ad8'] };
const HEX = /^#[0-9a-f]{6}$/i, full = (c) => (typeof c === 'string' && /^#[0-9a-f]{3}$/i.test(c) ? '#' + [...c.slice(1)].map((x) => x + x).join('') : c);
const look = (v) => {
  let c = VELVET_PRESETS[v] || v;
  if (typeof c === 'string' && HEX.test(full(c))) { const d = lin(full(c)), top = Math.max(...d, 0.02); return [...d.map((x) => x * 0.6), ...d.map((x) => (0.14 + 0.62 * x / top) * (0.8 + 1.6 * top * top * Math.min(...d)))]; }
  c = Array.isArray(c) ? c.map(full) : c;
  if (!Array.isArray(c) || c.length !== 2 || !c.every((x) => HEX.test(x))) throw new Error('Velvet: colors is a hex colour, [dye, sheen], or one of ' + Object.keys(VELVET_PRESETS));
  return [...lin(c[0]), ...lin(c[1])];
};
const clamp01 = (x) => Math.max(0, Math.min(1, x || 0));

export function createVelvet(canvas, { colors = 'sapphire', dpr, seed = 7, manual = false, state: from = 'idle' } = {}) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: manual });
  if (!gl) throw new Error('Velvet needs WebGL2');
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('Velvet needs float render targets');
  const program = (fs) => {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, QUAD], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('Velvet shader: ' + gl.getShaderInfoLog(s));
      gl.attachShader(p, s); gl.deleteShader(s);
    }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Velvet link: ' + gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[n] = gl.getUniformLocation(p, n); }
    return { p, u };
  };
  let rs = (seed * 2654435761) >>> 0 || 1;
  const rnd = () => { rs ^= rs << 13; rs ^= rs >>> 17; rs ^= rs << 5; return (rs >>> 0) / 4294967296; };
  const air = { wind: program(WIND), diverge: program(DIVERGE), press: program(PRESS), settle: program(SETTLE) }, bend = program(BEND), show = program(SHOW), vao = gl.createVertexArray();
  const target = (w, fmt, min, wrap, levels) => { const t = gl.createTexture(), f = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, levels, fmt, w, w);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, min], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, wrap], [gl.TEXTURE_WRAP_T, wrap]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); return { t, f }; };
  let nap = target(S, gl.RGBA16F, gl.LINEAR, gl.CLAMP_TO_EDGE, 1), napB = target(S, gl.RGBA16F, gl.LINEAR, gl.CLAMP_TO_EDGE, 1);
  const flow = () => target(A, gl.RGBA16F, gl.LINEAR, gl.CLAMP_TO_EDGE, 1); let wind = flow(), windB = flow(), prs = flow(), prsB = flow(); const div = flow();
  const pile = target(1024, gl.RGBA8, gl.LINEAR_MIPMAP_LINEAR, gl.REPEAT, 11);
  { const p = program(FIBRES); gl.useProgram(p.p); gl.bindVertexArray(vao); gl.viewport(0, 0, 1024, 1024); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindTexture(gl.TEXTURE_2D, pile.t); gl.generateMipmap(gl.TEXTURE_2D); gl.deleteProgram(p.p); }

  // ---- voice ----
  let state = from, time = 0, ext = null, carry = 0, first = 1, toneTo = look(colors), toneNow = toneTo.slice();
  const w = { idle: 0, listening: 0, thinking: 0, speaking: 0, [from]: 1 }, env = { level: 0, low: 0, mid: 0, high: 0 };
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

  // ---- wind ----
  // a gust is a push of air that crosses the ball: it arrives, bends as it goes, and dies away
  const gusts = Array.from({ length: MAX }, () => ({ on: false, x: 0, y: 0, a: 0, turn: 0, v: 0, wide: 0, t: 0, len: 1, press: 0, held: false }));
  let lastAt = [0, 0], since = 9, floor = 0, peak = 0, armed = true, next = 0.3, heading = rnd() * 6.283, curl = 1;
  const main = [0, 0], lean = [{ x: 0, v: 0 }, { x: 0, v: 0 }], gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(6.2831853 * rnd());
  function gust(o) {
    const h = gusts.slice(1).find((k) => !k.on) || gusts.slice(1).reduce((p, c) => (c.t / c.len > p.t / p.len ? c : p)); Object.assign(h, { on: true, t: 0, press: 0, turn: 0, held: false }, o);
  }
  function fresh(reach) { // it crosses somewhere the last one did not, from another side
    let x = 0, y = 0; for (let i = 0; i < 8; i++) { const r = 0.75 * Math.sqrt(rnd()), q = rnd() * 6.2832; x = r * Math.cos(q); y = r * Math.sin(q); if (Math.hypot(x - lastAt[0], y - lastAt[1]) > 0.55) break; }
    lastAt = [x, y]; heading += 1.1 + 2.4 * rnd(); return { x: x * 0.7 - Math.cos(heading) * reach, y: y * 0.7 - Math.sin(heading) * reach, a: heading };
  }
  const bind = (unit, t, u) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(u, unit); };
  const pass = (p, to, size, inputs) => { gl.useProgram(p.p); gl.bindFramebuffer(gl.FRAMEBUFFER, to.f); gl.viewport(0, 0, size, size); let i = 0; for (const k in inputs) bind(i++, inputs[k].t, p.u[k]); };
  const quad = () => gl.drawArrays(gl.TRIANGLES, 0, 3);
  function step() {
    time += DT;
    for (const k in w) w[k] += ((k === state ? 1 : 0) - w[k]) * (1 - Math.exp(-DT / 0.45));
    const a = voice();
    for (const k in env) { const x = clamp01(a[k]); env[k] += (x - env[k]) * (1 - Math.exp(-DT / (x > env[k] ? 0.03 : 0.14))); }
    floor = Math.min(floor + DT * 0.5, env.level); peak = Math.max(env.level, peak - DT * 1.5);
    since += DT; const held = env.level > 0.2 && since > 0.30; // a long sound keeps blowing
    if ((armed && env.level > floor + 0.07) || held) { armed = false; since = 0;
      const loud = Math.max(clamp01(a.level), env.level), low = clamp01(a.low / Math.max(a.level, 0.05));
      if (state === 'speaking') gust({ ...fresh(0.55), v: 0.9 + 3.3 * loud, wide: 0.17 + 0.10 * low, len: 0.30 + 0.24 * loud, turn: (rnd() - 0.5) * 3 });
      else if (state === 'listening') { const q = rnd() * 6.2832; gust({ x: Math.cos(q), y: Math.sin(q), a: q + 3.1416 + (rnd() - 0.5) * 0.6, v: 0.8 + 1.6 * loud, wide: 0.18 + 0.07 * low, len: 0.62 }); } // what it hears comes in from the edge
    } else if (!armed && env.level < 0.6 * peak) armed = true;
    if (time > next) {
      if (state === 'idle') { gust({ ...fresh(0.6), v: 0.46, wide: 0.36, len: 2.2, turn: (rnd() - 0.5) * 0.6 }); next = time + 3 + 2 * rnd(); }
      else if (state === 'thinking') { curl = -curl; gust({ ...fresh(0.3), v: 0.85, wide: 0.26 + 0.08 * rnd(), len: 1.6, turn: curl * (1.5 + 0.7 * rnd()) }); next = time + 0.95 + 0.5 * rnd(); } // curls of air, one way then the other, so nothing goes round
      else next = time + 0.4;
    }
    lean.forEach((d, i) => { const T = 2.1 + i * 0.6; d.v += (-d.v * 2 / T - d.x / (T * T)) * DT + gauss() * Math.sqrt(DT) * 2 / Math.pow(T, 1.5); d.x += d.v * DT; main[i] = d.x * (0.10 * w.idle + 0.05 * w.listening + 0.08 * w.thinking + 0.10 * w.speaking); });
    const P = new Float32Array(MAX * 4), Q = new Float32Array(MAX * 4);
    gusts.forEach((h, i) => { if (!h.on) return; let vx, vy;
      if (h.held) { vx = h.vx; vy = h.vy; h.vx *= 0.8; h.vy *= 0.8; h.press = Math.min(1, Math.hypot(vx, vy) * 1.5); }
      else { h.t += DT; const x = h.t / h.len; if (x >= 1) { h.on = false; return; } h.a += h.turn * DT; vx = Math.cos(h.a) * h.v; vy = Math.sin(h.a) * h.v; h.x += vx * 0.85 * DT; h.y += vy * 0.85 * DT; h.press = Math.min(1, x * 6) * (1 - x * x); }
      P.set([h.x, h.y, 0, 0], i * 4); Q.set([h.wide, vx, vy, h.press * 14], i * 4); });
    gl.disable(gl.BLEND); gl.bindVertexArray(vao); const T = time + seed * 1.7;
    pass(air.wind, windB, A, { uW: wind }); let u = air.wind.u; gl.uniform4fv(u.uA, P); gl.uniform4fv(u.uB, Q); gl.uniform1f(u.uT, T); gl.uniform1f(u.uDrag, 0.9 + 0.3 * w.idle + 0.9 * w.listening + 1.5 * w.speaking); gl.uniform1f(u.uHome, Math.exp(-DT / (2.1 * w.idle + 1.6 * w.listening + 1.7 * w.thinking + 1.05 * w.speaking))); gl.uniform1f(u.uRough, 0.8 * w.idle + 1.6 * w.listening + 1.4 * w.thinking + (0.8 + 3 * env.level) * w.speaking); gl.uniform1f(u.uCarry, 0.45 * w.idle + 0.55 * w.listening + 1.0 * w.thinking + 1.25 * w.speaking); gl.uniform2f(u.uMain, main[0], main[1]); quad();
    pass(air.diverge, div, A, { uW: windB }); quad();
    for (let i = 0; i < 14; i++) { pass(air.press, prsB, A, { uP: prs, uQ: div }); quad(); [prs, prsB] = [prsB, prs]; }
    pass(air.settle, wind, A, { uW: windB, uP: prs }); quad();
    pass(bend, napB, S, { uL: nap, uW: wind }); u = bend.u; gl.uniform1f(u.uT, T); gl.uniform1f(u.uIn, w.listening); gl.uniform1f(u.uFirst, first); quad(); [nap, napB] = [napB, nap]; first = 0;
  }
  function render() {
    const ratio = Math.min(2, dpr ?? (globalThis.devicePixelRatio || 1)), size = canvas.clientWidth ? Math.max(16, Math.round(canvas.clientWidth * ratio)) : canvas.width;
    if (canvas.width !== size || canvas.height !== size) canvas.width = canvas.height = size;
    const u = show.u; gl.disable(gl.BLEND); gl.bindVertexArray(vao); gl.useProgram(show.p); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, size, size);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, nap.t); gl.uniform1i(u.uL, 0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, pile.t); gl.uniform1i(u.uF, 1); gl.activeTexture(gl.TEXTURE0);
    gl.uniform2f(u.uRes, size, size); gl.uniform3fv(u.uDye, toneNow.slice(0, 3)); gl.uniform3fv(u.uSheen, toneNow.slice(3)); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // ---- a hand near the ball ----
  /** Stir the air at x, y (0..1 across the canvas, from the top left). Call with null to stop. */
  function touch(x, y) {
    const h = gusts[0]; if (x == null) { h.on = h.held = false; return; }
    const p = [(x * 2 - 1) / 0.92, (1 - y * 2) / 0.92], r = Math.hypot(...p); if (r > 1.02) { h.on = h.held = false; return; }
    const k = 1 / Math.sqrt(1 + Math.sqrt(Math.max(0, 1 - r * r))), qx = p[0] * k, qy = p[1] * k;
const now = performance.now(), gone = Math.max(0.008, (now - (h.at || 0)) / 1000), cap = (v) => Math.max(-3.5, Math.min(3.5, v)); if (!h.on || !h.held) Object.assign(h, { on: true, held: true, vx: 0, vy: 0, wide: 0.24 }); else { h.vx = cap((qx - h.x) / gone); h.vy = cap((qy - h.y) / gone); } h.x = qx; h.y = qy; h.at = now;
  }
  const over = (e) => { const b = canvas.getBoundingClientRect(); touch((e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height); }, off = () => touch(null);

  // ---- running ----
  let onScreen = true, held = false;
  let raf = 0, seen = false, prev = 0, io, ro, dead = false;
  const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const run = () => seen && !document.hidden && !dead;
  function frame(t) {
    raf = 0; if (!run()) return;
    const dt = Math.min(0.05, (t - prev) / 1000); prev = t; toneNow = toneNow.map((x, i) => x + (toneTo[i] - x) * (1 - Math.exp(-dt / 0.18)));
    if (!still?.matches) { carry += dt; while (carry >= DT * 0.98) { step(); carry -= DT; } } else toneNow = toneTo.slice();
    render(); if (!still?.matches) raf = requestAnimationFrame(frame);
  }
  const wake = () => { if (!manual && run() && !raf) { prev = performance.now(); raf = requestAnimationFrame(frame); } };
  const settle = () => { for (let i = 0; i < 150; i++) step(); };
  const api = {
    gl, touch,
    setColors(v) { toneTo = look(v); if (manual || still?.matches) toneNow = toneTo.slice(); wake(); },
    setState(name) { if (name in w && name !== state) { state = name; nextSyll = Math.min(nextSyll, time + 0.1); next = Math.min(next, time + 0.15); if (still?.matches && !manual) { settle(); wake(); } } },
    setAudio(a) { ext = a == null ? null : typeof a === 'number' ? { level: a, low: a, mid: a * 0.7, high: a * 0.5 } : a; },
    advance(seconds) { for (let i = Math.round(seconds / DT); i > 0; i--) step(); render(); },
    setPaused(v) { held = !!v; seen = onScreen && !held; wake(); },
    dispose() { dead = true; cancelAnimationFrame(raf); io?.disconnect(); ro?.disconnect(); canvas.removeEventListener('pointermove', over); canvas.removeEventListener('pointerleave', off); canvas.removeEventListener('pointercancel', off); document.removeEventListener('visibilitychange', wake); still?.removeEventListener?.('change', wake); gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
  settle(); render();
  if (!manual) {
    io = new IntersectionObserver((e) => { onScreen = e[e.length - 1].isIntersecting; seen = onScreen && !held; wake(); }); io.observe(canvas); ro = new ResizeObserver(wake); ro.observe(canvas);
    canvas.addEventListener('pointermove', over); canvas.addEventListener('pointerleave', off); canvas.addEventListener('pointercancel', off);
    document.addEventListener('visibilitychange', wake); still?.addEventListener?.('change', wake);
  }
  return api;
}
