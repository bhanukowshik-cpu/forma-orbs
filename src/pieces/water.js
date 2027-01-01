// Forma, MIT licence. https://github.com/bhanukowshik-cpu/forma-orbs
// Forma / Water. A free body of water: one moving surface drives shape, motion and light.
//
// Motion  The surface is a sum of the natural modes of a round body of water, J_m(kr)cos(m0).
//         Each mode is a damped oscillator on the capillary-gravity law w^2 = gk + sk^3, stepped
//         exactly. States and voice only apply pressure; they never draw a shape.
// Light   A sheet of lamp rays is refracted through that same surface and followed to the lower
//         skin. Where the sheet folds, light piles up: that is the web. Red, green and blue are
//         refracted separately, which gives the warm and cool edges.
// View    Each pixel refracts into the body and is followed through up to three internal bounces.
const COMMON = `#version 300 es
precision highp float; precision highp sampler2D;
uniform sampler2D uField;           // r: whole surface, g: slow part that carries the body
uniform vec4 uSheet[3];             // thrown sheets: direction, height, half-length, distance from centre
uniform vec2 uLean;                 // which way, and how far, the raised water curls
const float EXT=1.15, AZ=.93, TOP=.21, BOT=.41;
const vec3 V=vec3(0.,.2924,.9563);  // toward the viewer, 17 degrees above
vec2 fieldL(vec2 p){return texture(uField,p/(2.*EXT)+.5).rg;}
vec2 fieldC(vec2 p){                // bicubic B-spline: smooth normals from a small grid
  vec2 N=vec2(textureSize(uField,0)),u=(p/(2.*EXT)+.5)*N-.5,f=fract(u),i=u-f;
  vec2 w0=(1.-f)*(1.-f)*(1.-f)/6.,w1=(4.-6.*f*f+3.*f*f*f)/6.,w3=f*f*f/6.,w2=1.-w0-w1-w3;
  vec2 g0=w0+w1,g1=w2+w3,a=(i-.5+w1/g0)/N,b=(i+1.5+w3/g1)/N;
  return g0.y*(g0.x*texture(uField,a).rg+g1.x*texture(uField,vec2(b.x,a.y)).rg)
        +g1.y*(g0.x*texture(uField,vec2(a.x,b.y)).rg+g1.x*texture(uField,b).rg);}
// A thrown sheet stands on an arc: a broad foot drawn up into a thin wall that tapers at its ends.
float jet(vec2 p){float r=length(p),h=0.;
  for(int i=0;i<3;i++){vec4 s=uSheet[i];if(s.y<.002||abs(r-s.w)>.62)continue;
    float a=atan(p.y,p.x)-s.x;a-=6.28318*floor(a/6.28318+.5);
    float u=r-s.w-.10*a*a,e=a/s.z,w=exp(-e*e*(1.+.35*e*e));
    w*=1.+.42*s.y*sin(a*6.+s.x*31.)*sin(a*3.1+s.x*17.); // the rim gathers into fingers as it thins
    h+=s.y*w*(.26*exp(-u*u/.030)+.74*exp(-sqrt(u*u+.0020)/(.046+.05*(1.-min(s.y*1.4,1.)))));}
  return h;}
vec2 leanAt(float y){float h=max(y-.12,0.);return uLean*h*h;}
float thick(float v,vec2 f,float j){return max(.05,mix(BOT+f.g,TOP+f.r-f.g+j,smoothstep(-.12,.12,v)));}
// Implicit surface, zero on the skin and negative inside. p is world space.
float bodyWith(vec3 p,vec2 f){float v=p.y-f.g;float b=v/thick(v,f,jet(p.xz));return b*b+p.x*p.x+p.z*p.z/(AZ*AZ)-1.;}
float body(vec3 p){p.xz-=leanAt(p.y);return bodyWith(p,fieldL(p.xz));}
float bodyC(vec3 p){p.xz-=leanAt(p.y);return bodyWith(p,fieldC(p.xz));}
vec3 normalAt(vec3 p){const vec2 e=vec2(1.,-1.)*.006;
  return normalize(e.xyy*bodyC(p+e.xyy)+e.yyx*bodyC(p+e.yyx)+e.yxy*bodyC(p+e.yxy)+e.xxx*bodyC(p+e.xxx));}
vec3 skin(vec2 disc,float s){       // disc: x, z on the unit disc; s: signed cosine
  vec2 q=disc*vec2(1.,AZ);vec2 f=fieldC(q);float j=jet(q),v=s*.25;
  for(int i=0;i<7;i++)v=thick(v,f,j)*s;
  float y=f.g+v;q+=leanAt(y);return vec3(q.x,y,q.y);}
float across(vec3 o,vec3 d,float n){ // distance from inside the body to the skin
  float a=0.,b=.012;               // steps shorten near the skin, so a thin wall is never stepped over
  for(float i=0.;i<n;i++){float f=body(o+d*b);if(f>0.)break;a=b;b+=clamp(-f*.16,.014,.085);}
  for(int i=0;i<6;i++){float m=.5*(a+b);if(body(o+d*m)>0.)b=m;else a=m;}
  return .5*(a+b);}
`;
const BODY_VS = COMMON + `
layout(location=0) in vec3 aS; uniform vec2 uScale; centroid out vec3 vP; // centroid: an edge pixel is lit where the water is, not just past it
void main(){vP=skin(aS.xy,aS.z);
  gl_Position=vec4(vP.x*uScale.x,(dot(vP,vec3(0.,.9563,-.2924))-.13)*uScale.y,-dot(vP,V)*.3,1.);}`;
const LIGHT_VS = COMMON + `
layout(location=0) in vec2 aG; uniform float uIor,uPath; out vec2 vL; out float vW;
const vec3 L=normalize(vec3(.22,-1.,-.16));
void main(){
  vec3 p=skin(aG,sqrt(max(0.,1.-dot(aG,aG)))),n=normalAt(p);
  vec3 r=refract(L,n,1./uIor),r0=refract(L,vec3(0.,1.,0.),1./uIor);
  r=normalize(r+(r-r0)*uPath);
  vec3 e=p+r*across(p-n*.004,r,24.);
  vL=vec2(dot(p,normalize(cross(L,vec3(0.,0.,1.)))),dot(p,normalize(cross(L,cross(L,vec3(0.,0.,1.))))));
  float c=max(0.,-dot(L,n));vW=(1.-pow(1.-c,5.))*smoothstep(0.,.25,c)*smoothstep(.97,.80,dot(aG,aG)); // rays fade out at the rim, so the light has no cut edge
  gl_Position=vec4((e.xz-leanAt(e.y))/EXT,0.,1.);}`;
const LIGHT_FS = `#version 300 es
precision highp float; in vec2 vL; in float vW; uniform vec3 uMask; uniform float uCell; out vec4 o;
void main(){vec2 a=dFdx(vL),b=dFdy(vL);o=vec4(uMask*min(abs(a.x*b.y-a.y*b.x)/uCell,40.)*vW,1.);}`;
const STUDIO = `
// The room: black, with a few long soft lamps. It is only ever seen reflected or refracted.
// wide: how far the ray's direction swings within one pixel. A lamp narrower than that is spread over the pixel, never a lone dot.
float wide=0.;
float lamp(vec3 d,vec3 at,vec3 along,float w,float h,float soft){
  float full=h;h=sqrt(h*h+wide*wide);soft=min(1.,soft+wide/w);
  vec3 a=normalize(at),b=normalize(along-a*dot(a,along)),c=cross(a,b);float f=dot(d,a);
  vec2 q=abs(vec2(dot(d,b),dot(d,c))/max(f,.05));
  return smoothstep(w*(1.+soft),w*(1.-soft),q.x)*exp(-pow(q.y/h,2.))*(full/h)*smoothstep(0.,.3,f);}
vec3 studio(vec3 d){vec3 c=vec3(.0015,.0022,.003);
  c+=vec3(.86,.94,1.)*3.4*lamp(d,vec3(-.62,.74,-.30),vec3(.5,.3,.6),.75,.13,.5);
  c+=vec3(.55,.70,.88)*.34*lamp(d,vec3(-.55,.80,-.15),vec3(.5,.3,.6),1.2,.42,.6);
  c+=vec3(.88,.95,1.)*2.6*lamp(d,vec3(.80,.42,-.45),vec3(.1,1.,.3),.8,.085,.5);
  c+=vec3(.80,.90,1.)*1.5*lamp(d,vec3(.10,.42,-.92),vec3(1.,.08,0.),1.1,.06,.6);
  c+=vec3(.70,.84,1.)*1.1*lamp(d,vec3(.25,-.62,-.70),vec3(1.,-.2,.2),.9,.10,.6);
  return c;}
vec3 film(vec3 c){c*=1.12;c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);return pow(clamp(c,0.,1.),vec3(1./2.2));}
float fres(float c){return .0204+.9796*pow(clamp(1.-c,0.,1.),5.);}
`;
const BODY_FS = COMMON + STUDIO + `
centroid in vec3 vP; uniform sampler2D uWeb; out vec4 o;
vec3 web(vec3 p){             // light landing on the lower skin
  p.xz-=leanAt(p.y);vec2 f=fieldL(p.xz);float low=1.-smoothstep(-.10,.05,p.y-f.g);
  vec2 u=p.xz/(2.*EXT)+.5;
  float foot=log2(max(1e-4,max(length(dFdx(u)),length(dFdy(u))))*float(textureSize(uWeb,0).x)); // the web is read at the size of the pixel's own footprint
  vec3 sharp=textureLod(uWeb,u,clamp(foot,.7,6.)).rgb,glow=textureLod(uWeb,u,clamp(foot,3.2,6.)).rgb,wide=textureLod(uWeb,u,5.).rgb;
  sharp=mix(vec3(dot(sharp,vec3(.3,.5,.2))),sharp,.38*(1.-smoothstep(.6,2.2,foot))); // water splits light only faintly, and a split finer than a pixel is white again
  sharp=min(sharp,vec3(5.));
  vec3 e=max(sharp-.75,0.);
  return low*(.42*e*e/(e+1.6)+.055*glow*glow+.022*wide*vec3(.7,.9,1.15));}
void main(){
  vec3 p=vP,n=normalAt(p);float c=max(dot(n,V),0.),F=fres(c);
  vec3 back=reflect(-V,n);wide=min(1.,.7*length(fwidth(back)));vec3 col=studio(back)*(F*1.5+.055);
  vec3 d=refract(-V,n,1./1.333),T=vec3(1.-F);
  col+=T*web(p)*.35;
  p-=n*.004;
  for(int k=0;k<3;k++){
    float t=across(p,d,k==0?40.:26.);p+=d*t;T*=exp(-t*vec3(.30,.13,.07));
    vec3 m=normalAt(p);col+=T*web(p)*(k==0?1.:.6);
    vec3 outD=refract(d,-m,1.333);float R=1.;
    wide=min(1.,.7*length(fwidth(outD)));if(dot(outD,outD)>.01){R=fres(dot(outD,m));col+=T*(1.-R)*studio(outD)*.55;}
    T*=R;
    d=reflect(d,m);p-=m*.004;}
  o=vec4(film(col),1.);}`;
const DROP_VS = `#version 300 es
precision highp float; layout(location=0) in vec2 aC; uniform vec4 uDrop; uniform vec2 uScale; out vec2 vC;
void main(){vC=aC;gl_Position=vec4((uDrop.x+aC.x*uDrop.w)*uScale.x,(dot(uDrop.xyz,vec3(0.,.9563,-.2924))-.13+aC.y*uDrop.w)*uScale.y,-dot(uDrop.xyz,vec3(0.,.2924,.9563))*.3,1.);}`;
const DROP_FS = `#version 300 es
precision highp float; in vec2 vC; out vec4 o;` + STUDIO + `
void main(){float r=dot(vC,vC);if(r>1.)discard;
  const vec3 U=vec3(0.,.9563,-.2924),V=vec3(0.,.2924,.9563);
  vec3 n=vec3(1.,0.,0.)*vC.x+U*vC.y+V*sqrt(1.-r);float F=fres(dot(n,V));
  vec3 d=refract(-V,n,1./1.333),m=normalize(n-2.*dot(n,d)*d);
  vec3 q=refract(d,-m,1.333);
  o=vec4(film(studio(reflect(-V,n))*(F+.10)+studio(q)*(1.-F)),smoothstep(1.,.82,r));}`;

// ---- modes -------------------------------------------------------------------------------------
const GRID = 176, EXT = 1.15, AZ = 0.93;
function besselTable(m, kmax) { // J_m(x) on a fine grid, from its integral form
  const n = 1400, t = new Float32Array(n + 2), S = 160;
  for (let i = 0; i < n + 2; i++) { const x = i / n * kmax * 1.7; let s = 0; for (let j = 0; j < S; j++) { const a = Math.PI * (j + 0.5) / S; s += Math.cos(m * a - x * Math.sin(a)); } t[i] = s / S; }
  return (x) => { const u = Math.min(n, x / (kmax * 1.7) * n), i = u | 0; return t[i] + (t[i + 1] - t[i]) * (u - i); };
}
function buildModes() {
  const modes = [];
  for (let m = 0; m <= 6; m++) {
    const kmax = m === 0 ? 58 : 16, J = besselTable(m, kmax), dJ = (k) => J(k + 0.05) - J(Math.max(0, k - 0.05));
    let prev = dJ(0.6);
    for (let k = 0.7; k < kmax; k += 0.1) {
      const d = dJ(k);
      if (prev * d < 0) for (const s of m ? [0, 1] : [0]) modes.push({ m, k: k - 0.05, J, s });
      prev = d;
    }
  }
  const N = GRID * GRID;
  for (const q of modes) {
    const b = q.b = new Float32Array(N); let e = 0, area = 0;
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
      const x = ((i + 0.5) / GRID * 2 - 1) * EXT, z = ((j + 0.5) / GRID * 2 - 1) * EXT / AZ, r = Math.hypot(x, z), a = Math.atan2(z, x);
      // past the rim the surface carries on flat, so the edge has clean derivatives
      const v = q.J(q.k * Math.min(r, 1)) * (q.s ? Math.sin(q.m * a) : Math.cos(q.m * a));
      b[j * GRID + i] = v; if (r < 1) { e += v * v; area++; }
    }
    const g = 1 / Math.sqrt(e / area); for (let i = 0; i < N; i++) b[i] *= g; q.g = g;
    q.w = Math.sqrt(3.4 * q.k + 0.0021 * q.k ** 3); q.d = 0.20 + 0.00075 * q.k * q.k;
    q.a = 0; q.v = 0; q.n = 0; q.low = 1 / (1 + (q.k / 5.5) ** 4);
  }
  return modes;
}
// The ring train a small impact sends out: every wavelength set off at one point at once, each
// travelling at its own speed under the same law as the modes. Tabulated over distance and age.
const RR = 220, RT = 150, RMAX = 1.5, TMAX = 2.0;
let RINGS = null;
function buildRings() {
  const J = besselTable(0, 60 * RMAX / 1.7 + 1), t = new Float32Array(RR * RT), K = 110, dk = 58 / K, w = 0.036; let peak = 0;
  for (let j = 0; j < RT; j++) { const age = j / (RT - 1) * TMAX;
    for (let n = 0; n < K; n++) { const k = 2 + (n + 0.5) * dk, om = Math.sqrt(3.4 * k + 0.0021 * k ** 3), g = k * dk * Math.exp(-k * k * w * w / 2) * Math.sin(om * age) * Math.exp(-(0.45 + 0.0005 * k * k) * age);
      for (let i = 0; i < RR; i++) t[j * RR + i] -= g * J(k * i / (RR - 1) * RMAX); } }
  for (let i = 0; i < t.length; i++) if (i % RR > RR * 0.2) peak = Math.max(peak, Math.abs(t[i])); for (let i = 0; i < t.length; i++) t[i] = Math.tanh(t[i] / peak * 0.6); // the dent itself can only go so deep; the rings keep their strength
  return t;
}
let MODES = null;
const at = (q, x, z) => { const r = Math.min(1, Math.hypot(x, z / AZ)), a = Math.atan2(z / AZ, x); return q.g * q.J(q.k * r) * (q.s ? Math.sin(q.m * a) : Math.cos(q.m * a)); };
// How strongly a round push of width w at (x, z) couples to each mode.
const push = (q, x, z, w) => at(q, x, z) * 2 * w * w * Math.exp(-q.k * q.k * w * w / 2);

export function createWater(canvas, { seed = 7, dpr = Math.min(2, globalThis.devicePixelRatio || 1), manual = false } = {}) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, preserveDrawingBuffer: manual });
  if (!gl || !gl.getExtension('EXT_color_buffer_float')) throw Error('Water needs WebGL2 with float targets');
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o)); return o; };
  const prog = (v, f) => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, v)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p)); const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); } return { p, u }; };
  const P = { body: prog(BODY_VS, BODY_FS), light: prog(LIGHT_VS, LIGHT_FS), drop: prog(DROP_VS, DROP_FS) };
  const mesh = (data, size, idx) => { const v = gl.createVertexArray(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, size, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idx), gl.STATIC_DRAW); return { v, n: idx.length }; };
  const lattice = (W, H, wrap) => { const o = []; for (let j = 0; j < H - 1; j++) for (let i = 0; i < (wrap ? W : W - 1); i++) { const a = j * W + i, b = j * W + (i + 1) % W, c = a + W, d = b + W; o.push(a, b, c, b, d, c); } return o; };
  const sv = [], SU = 320, SV = 240;
  for (let j = 0; j < SV; j++) for (let i = 0; i < SU; i++) { const f = Math.PI * j / (SV - 1), a = 2 * Math.PI * i / SU; sv.push(Math.sin(f) * Math.cos(a), Math.sin(f) * Math.sin(a), Math.cos(f)); }
  const skin = mesh(sv, 3, lattice(SU, SV, true));
  const lv = [], LG = 250; // square lattice folded onto the disc, so rays stay evenly spread
  for (let j = 0; j < LG; j++) for (let i = 0; i < LG; i++) { const x = i / (LG - 1) * 2 - 1, y = j / (LG - 1) * 2 - 1; lv.push(0.985 * x * Math.sqrt(1 - y * y / 2), 0.985 * y * Math.sqrt(1 - x * x / 2)); }
  const rays = mesh(lv, 2, lattice(LG, LG, false));
  const quad = mesh([-1, -1, 1, -1, -1, 1, 1, 1], 2, [0, 1, 2, 2, 1, 3]);
  const tex = (fmt, n, levels, min) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, levels, fmt, n, n); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; };
  const WEB = 512, field = tex(gl.RG16F, GRID, 1, gl.LINEAR), webT = tex(gl.RGBA16F, WEB, 8, gl.LINEAR_MIPMAP_LINEAR), fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, webT, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  MODES ||= buildModes(); RINGS ||= buildRings();
  const modes = MODES.map((q) => ({ ...q, a: 0, v: 0, n: 0 })), data = new Float32Array(GRID * GRID * 2);
  let rs = seed >>> 0; const rnd = () => { rs = (rs + 0x6D2B79F5) | 0; let t = Math.imul(rs ^ rs >>> 15, 1 | rs); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(6.28318 * rnd());
  const w = { idle: 1, listening: 0, thinking: 0, speaking: 0 };
  const curl = { x: 0, z: 0 }; let heapX = 0.4;
  let quality = 1;                    // share of full resolution; eases down on a busy device
  let state = 'idle', time = 0, ext = null, level = 0, slow = 0, last = 0, since = 0, speech = 0, target = 0;
  const sheets = [0, 1, 2].map(() => ({ h: 0, v: 0, dir: 0, len: 0.8 })), aim = { x: 0, z: -0.3 }; let drops = [], rings = [], side3 = 0;
  const ripple = (x, z, a) => { rings.push({ x, z, a, t: 0 }); if (rings.length > 14) rings.shift(); };
  const tap = (x, z, width, force) => { for (const q of modes) q.v += force * push(q, x, z, width) * Math.sqrt(q.w); };

  const DT = 1 / 120;
  function voice() { // stand-in speech when nothing is connected: syllables with pauses
    if (ext !== null) return ext;
    if (state !== 'speaking' && state !== 'listening') return 0;
    if (time > speech) { target = rnd() < 0.2 ? 0 : 0.45 + 0.55 * rnd(); speech = time + (target ? 0.13 + 0.2 * rnd() : 0.3 + 0.3 * rnd()); }
    return target;
  }
  function step() {
    time += DT; since += DT;
    for (const k in w) w[k] += ((k === state ? 1 : 0) - w[k]) * (1 - Math.exp(-DT / 0.45));
    const raw = voice(); level += (raw - level) * (1 - Math.exp(-DT / (raw > level ? 0.04 : 0.18))); slow += (level - slow) * (1 - Math.exp(-DT / 0.4));
    const onset = level > last + 0.12 && since > 0.16; if (onset || level < last) last = level; if (onset) since = 0;
    const L = w.listening, T = w.thinking, S = w.speaking;
    if (onset && L > 0.4) tap(0, 0, 0.055, -0.16 * L * level);
    if (onset && S > 0.4) { // each syllable throws a sheet from still water; if none is free, it lifts one already up
      const rising = sheets.find((q) => q.h > 0 && (q.v > 0 || q.h > 0.3)), free = !rising && sheets.find((q) => !q.h);
      if (free) {
        side3 = (side3 + 1 + (rnd() * 2 | 0)) % 3; // left, right or across the back: never the same side twice running
        free.dir = [-0.74, -2.40, -1.57][side3] + 0.6 * (rnd() - 0.5); free.len = 0.62 + 0.28 * rnd(); free.v = 2.4 + 0.75 * level; free.beads = [-0.34, 0, 0.34].map((o) => ({ a: (o + 0.22 * (rnd() - 0.5)) * free.len, at: null }));
        tap(0.45 * Math.cos(free.dir), 0.45 * Math.sin(free.dir), 0.2, 0.25 * level);
      } else if (rising) { rising.v += 0.45 * level / (1 + 2 * rising.h); }
    }
    for (const j of sheets) { // up at the speed it was thrown, back down under gravity and its own skin
      if (!j.h && !j.v) continue;
      j.v += (-3.4 - 1.1 * j.h - 0.5 * j.v) * DT; j.h += j.v * DT;
      if (j.h <= 0) { const c = Math.cos(j.dir), q = Math.sin(j.dir); tap(0.5 * c, 0.5 * q, 0.12, 0.10 * j.v); ripple(0.5 * c, 0.5 * q * AZ, 0.016); j.h = 0; j.v = 0; }
      // Water runs up to the rim and gathers there. Surface tension holds the bead on while the sheet
      // slows under it; only a hard throw makes a bead heavy and fast enough to tear free. From then on
      // it has the rim's own velocity and nothing but gravity acts on it.
      for (const k of j.beads || []) {
        if (k.gone) continue; const tip = tipOf(j, k.a), was = k.at; k.at = tip; if (!was || j.v <= 0) continue;
        const r = 0.030 * Math.min(1, tip.h), pull = 0.2 + 1.1 * j.h + 0.5 * j.v; // how much faster the sheet slows than a free drop
        if (r * r * pull < 9e-4) continue;
        k.gone = true; drops.push({ x: tip.x, y: tip.y - 0.6 * r, z: tip.z, vx: (tip.x - was.x) / DT, vy: (tip.y - was.y) / DT, vz: (tip.z - was.z) / DT, r });
      }
    }
    for (const d of drops) {
      d.vy -= 3.2 * DT; d.x += d.vx * DT; d.y += d.vy * DT; d.z += d.vz * DT;
      if (d.vy < 0 && d.y < surfaceAt(d.x, d.z) + d.r * 0.3) { d.dead = true; ripple(d.x, d.z, 1.7 * d.r); tap(d.x, d.z, 0.09, -3 * d.r); }
    }
    drops = drops.filter((d) => !d.dead && d.y > -2);
    for (const q of rings) q.t += DT; rings = rings.filter((q) => q.t < TMAX - 0.02);
    // the curl points out through whichever sheets are up, and the body leans after them
    let cx = 0, cz = 0, up = 0; for (const j of sheets) { cx += j.h * Math.cos(j.dir); cz += j.h * Math.sin(j.dir); up += j.h; }
    const ease = 1 - Math.exp(-DT / 0.12), lag = 1 - Math.exp(-DT / 0.5);
    curl.x += (1.55 * cx / (1 + 0.6 * up) + 0.12 * T * heapX - curl.x) * ease; curl.z += (1.0 * cz / (1 + 0.6 * up) - curl.z) * ease;
    if (up > 0.05) { aim.x += (0.45 * cx / up - aim.x) * lag; aim.z += (0.45 * cz / up - aim.z) * lag; }
    heapX += ((Math.sin(time * 0.33) + 0.5 * Math.sin(time * 0.137 + 2)) * 0.55 - heapX) * (1 - Math.exp(-DT / 0.8));
    const side = heapX, breathe = 0.85 + 0.15 * Math.sin(time * 0.83 + 1);
    const ring = Math.sin(time * 11) * (0.35 + 0.9 * level) * L;
    for (const q of modes) {
      // slow air over the surface keeps it alive: every mode gets its own drifting pressure
      q.n += -q.n * DT * 0.9 + gauss() * Math.sqrt(2 * 0.9 * DT);
      const calm = q.k < 17 ? api.sea * 0.0105 / (1 + (q.k / 6) ** 2) * (1 + 0.1 * T - 0.35 * S - 0.55 * L) : 0;
      let still = q.n * calm;
      if (L > 0.01) still += L * (0.13 + 0.17 * slow) * push(q, 0, 0, 0.27);
      if (T > 0.01) still += T * breathe * (0.62 * push(q, side, -0.1, 0.34) - 0.16 * push(q, -0.8 * side, 0.1, 0.40));
      if (S > 0.01) still += S * (0.16 * push(q, aim.x, aim.z, 0.36) - 0.07 * push(q, -aim.x, -aim.z, 0.40));
      let f = still * q.w * q.w;
      if (L > 0.01 && !q.m) f += ring * 0.28 * push(q, 0, 0, 0.075) * q.k;
      const x0 = f / (q.w * q.w), y = q.a - x0, wd = Math.sqrt(Math.max(1e-4, q.w * q.w - q.d * q.d)), e = Math.exp(-q.d * DT), c = Math.cos(wd * DT), s = Math.sin(wd * DT);
      const a = e * (y * c + (q.v + q.d * y) / wd * s), v = e * (q.v * c - (q.w * q.w * y + q.d * q.v) / wd * s);
      q.a = x0 + a; q.v = v;
    }
  }
  function tipOf(j, a) { // where the crest of a sheet really is: the same shape the shader draws
    const t = j.dir + a, e = a / j.len, r = 0.5 + 0.1 * a * a, x = r * Math.cos(t), z = r * Math.sin(t);
    const w = Math.exp(-e * e * (1 + 0.35 * e * e)) * (1 + 0.42 * j.h * Math.sin(a * 6 + j.dir * 31) * Math.sin(a * 3.1 + j.dir * 17));
    const h = j.h * w * (0.26 + 0.74 * Math.exp(-Math.sqrt(0.0020) / (0.046 + 0.05 * (1 - Math.min(j.h * 1.4, 1)))));
    const y = surfaceAt(x, z) + h * Math.sqrt(Math.max(0, 1 - x * x - z * z / (AZ * AZ))), up = Math.max(y - 0.12, 0) ** 2;
    return { x: x + curl.x * up, y, z: z + curl.z * up, h: j.h * w };
  }
  function surfaceAt(x, z) { // height of the water at a point, from the last uploaded surface
    const i = Math.round((x / (2 * EXT) + 0.5) * GRID - 0.5), j = Math.round((z / (2 * EXT) + 0.5) * GRID - 0.5), r2 = x * x + z * z / (AZ * AZ);
    if (r2 > 0.94) return -9; const n = 2 * (j * GRID + i); return data[n + 1] + (0.21 + data[n] - data[n + 1]) * Math.sqrt(1 - r2);
  }
  function upload() {
    data.fill(0);
    for (const q of modes) { if (Math.abs(q.a) < 1e-5) continue; const b = q.b, a = q.a, l = q.a * q.low * 0.5; for (let i = 0, j = 0; i < b.length; i++, j += 2) { const v = b[i]; data[j] += v * a; data[j + 1] += v * l; } }
    for (const q of rings) { // add each ring train where its drop landed
      const f = q.t / TMAX * (RT - 1), a = f | 0, m = f - a, A = a * RR, B = Math.min(RT - 1, a + 1) * RR, S = (RR - 1) / RMAX, amp = q.a * Math.min(1, (TMAX - q.t) / 0.5);
      for (let j = 0, n = 0; j < GRID; j++) { const dz = ((j + 0.5) / GRID * 2 - 1) * EXT - q.z; for (let i = 0; i < GRID; i++, n += 2) {
        const dx = ((i + 0.5) / GRID * 2 - 1) * EXT - q.x, r = Math.sqrt(dx * dx + dz * dz) * S, c = r | 0; if (c >= RR - 1) continue; const u = r - c;
        data[n] += amp * ((RINGS[A + c] * (1 - u) + RINGS[A + c + 1] * u) * (1 - m) + (RINGS[B + c] * (1 - u) + RINGS[B + c + 1] * u) * m);
      } }
    }
    gl.bindTexture(gl.TEXTURE_2D, field); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, GRID, GRID, gl.RG, gl.FLOAT, data);
  }
  function shape(u) { gl.uniform1i(u.uField, 0); gl.uniform4fv(u['uSheet[0]'], sheets.flatMap((j) => [j.dir, j.h, j.len, 0.5])); gl.uniform2f(u.uLean, curl.x, curl.z); }
  function render() {
    const size = Math.max(32, Math.round(canvas.clientWidth * dpr * quality) || canvas.width); if (canvas.width !== size) canvas.width = canvas.height = size;
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0); upload();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, WEB, WEB); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(P.light.p); shape(P.light.u); gl.uniform1f(P.light.u.uCell, (2 * EXT / WEB) ** 2); gl.uniform1f(P.light.u.uPath, api.path); gl.bindVertexArray(rays.v);
    [[1.3311, [1, 0, 0]], [1.3345, [0, 1, 0]], [1.3390, [0, 0, 1]]].forEach(([n, m]) => { gl.uniform1f(P.light.u.uIor, n); gl.uniform3fv(P.light.u.uMask, m); gl.drawElements(gl.TRIANGLES, rays.n, gl.UNSIGNED_INT, 0); });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, webT); gl.generateMipmap(gl.TEXTURE_2D);
    gl.viewport(0, 0, size, size); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const k = 1 / 1.22;
    gl.useProgram(P.body.p); shape(P.body.u); gl.uniform1i(P.body.u.uWeb, 1); gl.uniform2f(P.body.u.uScale, k, k); gl.bindVertexArray(skin.v); gl.drawElements(gl.TRIANGLES, skin.n, gl.UNSIGNED_INT, 0);
    if (drops.length) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.useProgram(P.drop.p); gl.uniform2f(P.drop.u.uScale, k, k); gl.bindVertexArray(quad.v); for (const d of drops) { gl.uniform4f(P.drop.u.uDrop, d.x, d.y, d.z, d.r); gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_INT, 0); } }
  }
  const advance = (seconds) => { for (let i = Math.round(seconds / DT); i > 0; i--) step(); render(); };
  let onScreen = true, held = false;
  let raf = 0, prev = 0, tick = 0, frames = 0, spent = 0, hold = 4;
  let seen = true, io = null; const calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const pace = (now) => { // half a second at a time: step down when frames run late, try again later, less often each time
    const d = now - tick; tick = now; if (d > 250) { frames = spent = 0; return; }
    spent += d; if (++frames < 30) return; const mean = spent / frames; frames = spent = 0;
    if (mean > 21 && quality > 0.5) { quality = Math.max(0.5, quality * 0.8); hold = Math.min(60, hold * 2); wait = hold; }
    else if (mean < 18 && quality < 1 && (wait -= 0.5) <= 0) quality = Math.min(1, quality / 0.8);
  };
  let wait = 0;
  const loop = (now) => { raf = 0; if (!seen) return; pace(now); const n = Math.min(10, Math.round((now - prev) / 1000 / DT)); if (n > 0) { prev = n === 10 ? now : prev + n * DT * 1000; for (let i = 0; i < n; i++) step(); render(); } raf = requestAnimationFrame(loop); };
  const wake = () => { if (!raf && seen && !calm && !manual) { prev = performance.now(); raf = requestAnimationFrame(loop); } };
  const api = {
    path: 1.2, sea: 1.6, modes, advance, render, drop: (x, z, r = 0.026) => drops.push({ x, z, y: 0.75, vx: 0, vz: 0, vy: 0, r }), debug: () => ({ quality, rings: rings.length, drops: drops.length, top: Math.max(0, ...drops.map((d) => d.y)), at: drops.map((d) => [d.x, d.y, d.z, d.r]), sheets: sheets.map((j) => [j.h, j.dir]), curl }),
    setState(s) { if (!(s in w)) throw RangeError('Unknown state: ' + s); state = s; if (calm && !manual) advance(3); },
    setAudio(l) { ext = l == null ? null : Math.max(0, Math.min(1, typeof l === 'number' ? l : l.level)); },
    setPaused(v) { held = !!v; seen = onScreen && !held; wake(); },
    dispose() { seen = false; cancelAnimationFrame(raf); io?.disconnect(); gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
  for (let i = 0; i < 480; i++) step();
  render();
  if (!manual) { io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; seen = onScreen && !held; wake(); }); io.observe(canvas); wake(); }
  return api;
}
