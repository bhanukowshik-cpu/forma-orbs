// Forma, MIT licence. https://github.com/bhanukowshik-cpu/forma-orbs
/**
 * Forma: Ferro. A heavy, mirror-smooth drop of ferrofluid with a magnet moving about just outside it (dependency-free WebGL2).
 *
 * One field drives everything:
 *  1. Up to three magnets wander outside the drop, on any side. The state says where they go, the voice how strong they are.
 *  2. Spikes only stand where the field is strong: tall near the magnet, pin-pricks at the edge of its reach, none beyond.
 *     Each has weight and a life of its own, so they come up as the magnet arrives and sink once it has gone.
 *  3. The skin is drawn to the magnet: spikes lean along the field, the liquid swells under it, and folds run back
 *     over the body from the spikes.
 *  4. Light is only reflection: Fresnel on a black liquid, a few softboxes, spikes that block each other's view.
 */
const NP = 30, FACE = 180, DT = 1 / 60;

const SURF = `#version 300 es
precision highp float; precision highp int;
#define NP ${NP}
uniform vec4 uTip[NP];   // where the spike stands, its height
uniform vec4 uBend[NP];  // which way it leans, its width
uniform vec4 uTail[NP];  // which way its fold runs, away from the magnet, and how deep it is
uniform vec3 uFold[NP];  // length, width and curve of the fold
uniform vec4 uMag[3];    // the magnets: direction, how far the liquid swells to them
uniform mat3 uQt; uniform int uLive; // only the spikes that are up are sent
float baseR(vec3 n){ float r=1.+dot(n,uQt*n); for(int i=0;i<3;i++) r+=uMag[i].w*exp((dot(n,uMag[i].xyz)-1.)*5.); return r; }
// Height of the skin over direction n, and how it leans there.
vec4 skin(vec3 n){
  float sum=0.,wt=6e-4; vec3 bend=vec3(0);
  for(int i=0;i<uLive;i++){
    vec3 P=uTip[i].xyz; float h=uTip[i].w,w=uBend[i].w; vec3 o=n-P; float dd=dot(o,o),R2=25.*w*w,f=0.;
    if(dd<R2){ float x=sqrt(dd+.0121*w*w)/w-.11,e=1.-dd/R2; f=h*(exp(-2.1*x)+.26*exp(-.45*x*x))*e*e/1.26; float q=f*f; wt+=q; bend+=uBend[i].xyz*q; }
    float A=uTail[i].w,c=1.-.5*dd; if(A>.0004&&c>-.1){
      float al=dot(n,uTail[i].xyz),ap=max(al,0.),g=1.+2.4*ap*ap/(ap+.12),ac=(dot(n,cross(P,uTail[i].xyz))-uFold[i].z*al*al)/(uFold[i].y*g),l=al>0.?uFold[i].x:uFold[i].y*1.6,u=ac*ac+al*al/(l*l);
      if(u<22.){ float k=min((c+.1)/.6,1.); f+=A*exp(-1.4*(sqrt(u+.09)-.3))*k*k*(3.-2.*k); } }
    sum+=f*f; }
  return vec4(bend/wt,sqrt(sum+9e-6)-.003); }
vec3 place(vec3 n){ vec4 s=skin(n); return n*(baseR(n)+s.w)+s.w*(s.xyz-n*dot(n,s.xyz)); }
// The same surface with its exact slope, in one pass over the spikes: p the point, returns the normal.
vec3 surface(vec3 n,out vec3 p){
  vec3 a=normalize(abs(n.y)<.9?cross(vec3(0,1,0),n):cross(vec3(1,0,0),n)),b=cross(n,a);
  float sum=0.,wt=6e-4; vec3 bend=vec3(0),bda=vec3(0),bdb=vec3(0); vec2 ds=vec2(0),dw=vec2(0);
  for(int i=0;i<uLive;i++){
    vec3 P=uTip[i].xyz; float h=uTip[i].w/1.26,w=uBend[i].w; vec3 o=n-P; float dd=dot(o,o),R2=25.*w*w,f=0.; vec2 d=vec2(0),oo=vec2(dot(o,a),dot(o,b));
    if(dd<R2){
      float root=sqrt(dd+.0121*w*w),x=root/w-.11,e=1.-dd/R2,e1=exp(-2.1*x),e2=.26*exp(-.45*x*x);
      f=h*(e1+e2)*e*e; d=2.*h*(-(2.1*e1+.9*x*e2)*e*e/(2.*root*w)-(e1+e2)*2.*e/R2)*oo;
      wt+=f*f; dw+=2.*f*d; bend+=uBend[i].xyz*f*f; bda+=uBend[i].xyz*2.*f*d.x; bdb+=uBend[i].xyz*2.*f*d.y; }
    float A=uTail[i].w,c=1.-.5*dd; if(A>.0004&&c>-.1){
      vec3 T=uTail[i].xyz,X=cross(P,T); float al=dot(n,T),ap=max(al,0.),t=ap+.12,g=1.+2.4*ap*ap/t,wf=uFold[i].y,ac=(dot(n,X)-uFold[i].z*al*al)/(wf*g),l=al>0.?uFold[i].x:wf*1.6,u=ac*ac+al*al/(l*l);
      if(u<22.){ vec2 dT=vec2(dot(T,a),dot(T,b)),dX=vec2(dot(X,a),dot(X,b));
        vec2 dac=(dX-2.*uFold[i].z*al*dT)/(wf*g)-ac/g*2.4*ap*(ap+.24)/(t*t)*dT,du=2.*ac*dac+2.*al/(l*l)*dT;
        float r=sqrt(u+.09),E=A*exp(-1.4*(r-.3)),k=min((c+.1)/.6,1.),kk=k*k*(3.-2.*k); f+=E*kk; d+=-E*kk*.7/r*du-(k<1.?E*6.*k*(1.-k)/.6:0.)*oo; } }
    sum+=f*f; ds+=2.*f*d; }
  float HH=sqrt(sum+9e-6),H=HH-.003,B=baseR(n); vec3 L=bend/wt; vec2 dH=ds/(2.*HH);
  vec3 La=(bda-L*dw.x)/wt,Lb=(bdb-L*dw.y)/wt,g=uQt*n+n*uQt; for(int i=0;i<3;i++) g+=uMag[i].xyz*5.*uMag[i].w*exp((dot(n,uMag[i].xyz)-1.)*5.);
  float nl=dot(n,L); p=n*(B+H)+H*(L-n*nl);
  vec3 pa=a*(B+H)+n*(dot(g,a)+dH.x)+dH.x*(L-n*nl)+H*(La-a*nl-n*(dot(a,L)+dot(n,La)));
  vec3 pb=b*(B+H)+n*(dot(g,b)+dH.y)+dH.y*(L-n*nl)+H*(Lb-b*nl-n*(dot(b,L)+dot(n,Lb)));
  return normalize(cross(pa,pb)); }
`;
// The whole skin, worked out once a frame on two overlapping stereographic charts; reflections look it up here.
const MAP = 384;
const FS_MAP = SURF + `
out vec4 o; void main(){ vec2 c=gl_FragCoord.xy; float s=c.x<${MAP}.?1.:-1.; vec2 x=(vec2(mod(c.x,${MAP}.),c.y)/${MAP}.*2.-1.)*1.1; float r=dot(x,x); o=skin(vec3(2.*x,s*(1.-r))/(1.+r)); }`;
const VS_QUAD = `#version 300 es
void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); gl_Position=vec4(p*2.-1.,0,1); }`;
const VS_BODY = SURF + `
layout(location=0) in vec3 aN; out vec3 vN; uniform float uScale,uCam;
void main(){ vec3 n=normalize(aN),p=place(n); vN=n; float z=uCam-p.z; gl_Position=vec4(p.xy*uScale*sqrt(uCam*uCam-1.),(z-uCam)*.4*z,z); }`;
const FS_BODY = SURF + `
in vec3 vN; uniform float uCam; uniform vec3 uFace,uBody; uniform sampler2D uMap; out vec4 o;
vec4 skinAt(vec3 n){ float s=n.z>=0.?1.:-1.; vec2 x=n.xy/(1.+s*n.z)/1.1*.5+.5; return textureLod(uMap,vec2((x.x+(s>0.?0.:1.))*.5,x.y),0.); }
// The studio: curved softboxes that wrap round the drop, so they hug the rim. az is where one sits round the lens axis and
// wide how far it reaches; it runs from polar angle 'from' to 'to'. The edges are clean, the light inside is a gradient:
// strongest at the outer edge, melting inwards and towards both ends.
float panel(vec2 q,float ps,float az,float wide,float from,float to,float b){
  float d=acos(clamp(dot(q,vec2(cos(az),sin(az))),-1.,1.))/(wide+b), k=clamp((ps-from)/(to-from),0.,1.); d*=d;
  return exp(-d*d*1.3-d*.5)*mix(.10,1.,k*k)*smoothstep(from-.10-b,from+.10+b,ps)*(1.-smoothstep(to-.05-b,to+.05+b,ps))/(1.+b*1.2); }
vec3 studio(vec3 p,vec3 r,float blur){
  r=normalize(r*3.6+p); float ps=acos(clamp(r.z,-1.,1.)),b=blur*.8; vec2 q=r.xy/max(length(r.xy),1e-4);
  vec3 c=vec3(0);
  c+=vec3(1.,.985,.965)*10.*panel(q,ps,2.36,.68,1.22,2.12,b);   // key, upper left
  c+=vec3(.95,.97,1.)*4.6*panel(q,ps,3.86,.42,1.42,2.06,b);     // lower left
  c+=vec3(.28,.50,.86)*2.4*panel(q,ps,.30,.34,1.62,2.10,b);     // a small blue one, right
  c+=vec3(.36,.52,.80)*1.1*panel(q,ps,-.70,.30,1.66,2.02,b);
  c+=vec3(.92,.96,1.)*1.5*panel(q,ps,1.25,.70,.70,1.62,b+.04);  // dim ceiling and a dim side strip: what the folds on the front pick up
  c+=vec3(.92,.96,1.)*2.2*panel(q,ps,1.05,.42,1.72,2.05,b);
  c+=vec3(.75,.86,1.)*.7*panel(q,ps,-.35,.75,1.0,1.5,b+.06);    // a dim side strip for the folds that face right
  c+=vec3(.95,.97,1.)*smoothstep(2.5,3.05,ps)*(.16+.9*smoothstep(-.2,.95,dot(q,vec2(-.95,.30)))+.45*smoothstep(.2,1.,dot(q,vec2(.92,-.38)))); // light from behind: the thin rim
  c+=vec3(.6,.7,.9)*(.006+.02*smoothstep(-.1,1.,r.y));
  return c; }
vec3 fres(float c){ float m=1.-clamp(c,0.,1.); float m2=m*m; return uFace+(1.-uFace)*m2*m2*m; }
void main(){
  vec3 n=normalize(vN),p,nn=surface(n,p),v=normalize(vec3(0,0,uCam)-p); float c=dot(nn,v);
  if(c<.02) nn=normalize(nn+v*(.02-c)); c=max(c,.02);
  vec3 r=reflect(-v,nn); float blur=clamp(.5*length(fwidth(r)),0.,.6)+.02;
  // A reflection is a narrow cone of rays, so a neighbouring peak covers it gradually, with no hard cut.
  float t=.03,w=1.; vec3 o0=p+nn*.012;
  for(int i=0;i<14;i++){ vec3 a=o0+r*t; float l=length(a); if(l>1.45) break; vec3 q=a/l; vec4 s=skinAt(q);
    q=normalize(a-(l-1.)*(s.xyz-q*dot(q,s.xyz))); float d=l-baseR(q)-skinAt(q).w; w=min(w,d/(.05+.42*t)); if(w<-.5) break; t+=clamp(abs(d)*.7,.03,.2); }
  float open=smoothstep(-.42,.5,w);
  vec3 col=studio(p,r,blur+.22*(1.-open))*open+(1.-open)*(.07*studio(p,normalize(r+1.1*n),.6)+vec3(.030,.036,.046));
  col*=fres(c);
  col+=uBody*(.25+.75*smoothstep(-.6,1.,dot(nn,normalize(vec3(-.4,.8,.5)))))*(.35+.65*c); // light that gets into dyed liquid and back out
  col*=1.15; col=col*(1.+col*.12)/(1.+col*.95);
  col=mix(1.055*pow(max(col,0.),vec3(1./2.4))-.055,12.92*col,vec3(lessThan(col,vec3(.0031308))));
  o=vec4(col+(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.,1);
}`;

const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
const lin = (h) => [1, 3, 5].map((i) => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2));
// Real ferrofluid is black; these are the same liquid with a dyed carrier. 'ink' is the plain one.
export const FERRO_PRESETS = { ink: null, cobalt: '#1f5cff', oxblood: '#e8142c', emerald: '#00c07a', violet: '#7a2dff', gold: '#ffc814' };
const dye = (v) => {
  const h = v && v in FERRO_PRESETS ? FERRO_PRESETS[v] : v; if (!h) return [0.062, 0.062, 0.062, 0, 0, 0];
  if (!/^#[0-9a-f]{6}$/i.test(h)) throw new Error('Ferro: colors is a hex colour or one of ' + Object.keys(FERRO_PRESETS));
  const c = lin(h); if (v === 'gold') return [0.70, 0.43, 0.075, 0.085, 0.047, 0.003]; // gold colours its reflections like the metal; dark yellow alone turns olive
  return [...c.map((x) => 0.035 + 0.40 * x), ...c.map((x) => 0.085 * x)];
};
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const clamp01 = (x) => Math.max(0, Math.min(1, x || 0));

export function createFerro(canvas, { colors = 'ink', theme = 'dark', dpr, seed = 7, manual = false } = {}) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: manual });
  if (!gl) throw new Error('Ferro needs WebGL2');
  const program = (vs, fs) => {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('Ferro shader: ' + gl.getShaderInfoLog(s));
      gl.attachShader(p, s); gl.deleteShader(s);
    }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Ferro link: ' + gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[n] = gl.getUniformLocation(p, n); }
    return { p, u };
  };
  let dyeTo = dye(colors), dyeNow = dyeTo.slice();
  let rs = (seed * 2654435761) >>> 0 || 1;
  const rnd = () => { rs ^= rs << 13; rs ^= rs >>> 17; rs ^= rs << 5; return (rs >>> 0) / 4294967296; };
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(6.2831853 * rnd());
  const body = program(VS_BODY, FS_BODY), mapper = program(VS_QUAD, FS_MAP), empty = gl.createVertexArray();
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('Ferro needs float render targets');
  const map = gl.createTexture(), mapF = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, map); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, 2 * MAP, MAP, 0, gl.RGBA, gl.HALF_FLOAT, null);
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, mapF); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, map, 0);
  const shape = (u) => { gl.uniform4fv(u.uTip, tip); gl.uniform4fv(u.uBend, bends); gl.uniform4fv(u.uTail, tails); gl.uniform3fv(u.uFold, folds); gl.uniform4fv(u.uMag, magU); gl.uniform1i(u.uLive, live); };

  // Cube-sphere mesh; the face pointing away from the camera is never seen.
  const verts = [], idx = [];
  const faces = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]], [[0, 0, 1], [0, 1, 0], [-1, 0, 0]], [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[1, 0, 0], [0, 0, 1], [0, -1, 0]]];
  for (const [u, v, w] of faces) {
    const b = verts.length / 3;
    for (let j = 0; j <= FACE; j++) for (let i = 0; i <= FACE; i++) {
      const x = Math.tan((i / FACE - 0.5) * Math.PI / 2), y = Math.tan((j / FACE - 0.5) * Math.PI / 2);
      for (let k = 0; k < 3; k++) verts.push(w[k] + x * u[k] + y * v[k]);
      if (i < FACE && j < FACE) { const a = b + j * (FACE + 1) + i, c = a + FACE + 1; idx.push(a, a + 1, c + 1, a, c + 1, c); }
    }
  }
  const mesh = gl.createVertexArray(); gl.bindVertexArray(mesh);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idx), gl.STATIC_DRAW);

  // ---- magnets, voice, body ----
  let state = 'idle', time = 0, ext = null, carry = 0;
  const w = { idle: 1, listening: 0, thinking: 0, speaking: 0 };
  const env = { level: 0, low: 0, mid: 0, high: 0 };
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
  // Slow wander: filtered noise, never a sine.
  const drift = Array.from({ length: 24 }, (_, i) => ({ x: 0, v: 0, T: i < 8 ? 2.6 : i < 16 ? 1.9 : 3.6 }));
  const wander = (d, T) => { d.v += (-d.v * 2 / T - d.x / (T * T)) * DT + gauss() * Math.sqrt(DT) * 2 / Math.pow(T, 1.5); d.x += d.v * DT; };
  const Q = new Float64Array(6), Qv = new Float64Array(6);
  // The magnets: m direction, v its drift, s strength as it is now.
  const mags = [[0.75, 0.25, 0.6], [-0.7, -0.35, 0.6], [0.1, -0.85, 0.5]].map((m) => ({ m: norm(m), v: [0, 0, 0], s: 0 }));
  // Each spike: p place, h height, v its speed, own how eager it is, f depth of its fold, t which way that runs,
  // left how long it lives. A lone one stands without the magnet's help.
  const spikes = Array.from({ length: NP }, () => ({ p: [0, 0, 1], h: 0, v: 0, own: 1, f: 0, t: [1, 0, 0], left: 0, wait: rnd(), up: false, b: [0, 0, 0], fold: 0, len: 0.5, curve: 0, lone: 0 }));
  const tip = new Float32Array(NP * 4), bends = new Float32Array(NP * 4), tails = new Float32Array(NP * 4), folds = new Float32Array(NP * 3), magU = new Float32Array(12);
  let live = 0; const wake3 = [0, 0, 0];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const field = (n) => { let f = 0; for (const g of mags) f += g.s * Math.pow(REACH / (REACH + 2 - 2 * dot(n, g.m)), 1.6); return f; };
  const REACH = 0.27;
  // Where each magnet wants to be, and how strong. D is slow noise, e the voice.
  const PLAN = {
    idle: (i, D, e) => i ? null : [[0.5 + 0.75 * D(1), 0.25 + 0.95 * D(2), 0.62], 0.50],
    listening: (i, D, e) => i ? null : [[0.84 + 0.10 * D(1), 0.26 + 0.20 * D(2), 0.52 + 0.1 * D(3)], 0.72 + 0.35 * e.level],
    thinking: (i, D) => { const a = wake3[i], t = 0.38 + 0.15 * D(4); return [[Math.sin(a) * Math.cos(t), Math.sin(a) * Math.sin(t) + 0.60 + 0.08 * D(5), Math.cos(a) * 0.40 + 0.12], [0.80, 0.42, 0.34][i] * (1 + 0.25 * D(6 + i))]; }, // one magnet sweeps an arc; its pull lingers behind it, so a ridge stands in its wake
    speaking: (i, D, e) => [[[0.52, 0.40, 0.66], [-0.62, -0.42, 0.62], [0.40, -0.66, 0.55]][i].map((x, k) => x + 0.42 * D(8 + 3 * i + k)), 0.10 + (0.62 + 1.05 * lead[i]) * Math.pow([Math.max(e.level, e.low), Math.max(0.8 * e.level, e.mid), Math.max(0.7 * e.level, e.high)][i], 0.8)],
  };
  // Each syllable is thrown to another side: one magnet leads, the others answer. Between words all of them let go.
  const lead = [1, 0, 0]; let first = 0, floor = 0, armed = true;
  function onset() {
    floor = Math.min(floor + DT * 0.5, env.level);
    if (armed && env.level > floor + 0.16) { armed = false; first = (first + 1 + (rnd() < 0.5 ? 1 : 0)) % 3; } else if (!armed && env.level < 0.6 * peak) armed = true;
    peak = Math.max(env.level, peak - DT * 1.5); for (let i = 0; i < 3; i++) lead[i] += ((i === first ? 1 : 0) - lead[i]) * (1 - Math.exp(-DT / 0.06));
  }
  let peak = 0;
  const LOOK = { idle: [0.40, 0.010, 2.4], listening: [0.26, 0.105, 1.7], thinking: [0.19, 0.115, 1.8], speaking: [0.66, 0.175, 1.0] }; // height, fold depth, life
  const look = LOOK.idle.slice();
  function birth(m) {
    const lone = rnd() < 0.05, all = mags.reduce((a, g) => a + g.s, 0);
    for (let k = 0; k < 10; k++) {
      let g = mags[0], pick = rnd() * all; for (const q of mags) { pick -= q.s; if (pick <= 0) { g = q; break; } }
      const spread = lone ? 9 : 0.12 + 0.55 * rnd(), n = norm(g.m.map((x) => x + spread * gauss() * 0.8)); if (n[2] < -0.45 || (n[2] > 0.74 && rnd() < 0.92)) continue; // seen end-on a spike says little, so few come straight at the viewer
      const f = field(n); if (!lone && f < 0.13 + 0.1 * rnd()) continue;
      const room = (0.19 + 0.07 * w.idle + 0.20 * rnd()) * (1.5 - Math.min(0.6, f)); if (spikes.some((o) => o !== m && o.h > 0.002 && dot(o.p, n) > 1 - room * room / 2)) continue;
      m.p = n; m.own = 0.3 + 1.05 * Math.pow(rnd(), 2.2); // most stay tiny, one or two lead
      m.lone = lone ? 0.22 : 0; m.up = true; m.left = look[2] * (0.5 + 1.1 * rnd()); m.t = null; m.f = 0;
      m.fold = rnd() < 0.7 ? 0.35 + 0.85 * rnd() : 0.1; m.len = 0.45 + 0.7 * rnd(); m.curve = 0.45 * gauss(); m.b = [0.15 * gauss(), 0.15 * gauss(), 0.15 * gauss()]; return;
    }
    m.wait = 0.05 + 0.2 * rnd();
  }

  function drive() {
    time += DT;
    for (const k in w) w[k] += ((k === state ? 1 : 0) - w[k]) * (1 - Math.exp(-DT / 0.26));
    const a = voice();
    for (const k in env) { const x = clamp01(a[k]); env[k] += (x - env[k]) * (1 - Math.exp(-DT / (x > env[k] ? 0.034 : 0.10))); }
    onset(); drift.forEach((d) => wander(d, d.T));
    const D = (i) => Math.max(-1.6, Math.min(1.6, drift[i].x));
    wake3[0] = 0.62 * D(20) * 1.25; wake3[1] += (wake3[0] - wake3[1]) * DT / 0.7; wake3[2] += (wake3[1] - wake3[2]) * DT / 0.8;
    for (let k = 0; k < 3; k++) look[k] += (LOOK[state][k] - look[k]) * (1 - Math.exp(-DT / 0.35));
    mags.forEach((g, i) => {
      const want = PLAN[state](i, D, env), s = want ? Math.max(0, want[1]) : 0; g.s += (s - g.s) * (1 - Math.exp(-DT / (s > g.s ? (state === 'speaking' ? 0.05 : 0.30) : 0.24)));
      if (want) { const to = norm(want[0]); for (let k = 0; k < 3; k++) { g.v[k] += (14 * (to[k] - g.m[k]) - 7 * g.v[k]) * DT; } g.m = norm(g.m.map((x, k) => x + g.v[k] * DT)); }
      magU.set([...g.m, (0.035 + 0.045 * w.speaking) * g.s], i * 4);
    });
    live = 0;
    for (const m of spikes) {
      if (!m.up && m.h < 0.0015 && m.f < 0.0006) { m.h = m.v = m.f = 0; m.wait -= DT * (1 + (2 + 5 * w.speaking) * env.level); if (m.wait <= 0) birth(m); if (!m.up) continue; }
      const f = Math.max(field(m.p), m.lone), on = m.up ? smooth(0.15, 0.80, f) : 0; m.left -= DT; if (m.up && (m.left <= 0 || f < 0.1)) { m.up = false; m.wait = 0.3 * rnd(); }
      // toward the magnets, by their pull here
      let tx = 0, ty = 0, tz = 0; for (const g of mags) { const q = g.s * Math.pow(REACH / (REACH + 2 - 2 * dot(m.p, g.m)), 1.6) + 1e-4; tx += q * (1.3 * g.m[0] - m.p[0]); ty += q * (1.3 * g.m[1] - m.p[1]); tz += q * (1.3 * g.m[2] - m.p[2]); }
      const q = 1 / (f + 1e-3), rad = (tx * m.p[0] + ty * m.p[1] + tz * m.p[2]) * q, T = [tx * q - rad * m.p[0], ty * q - rad * m.p[1], tz * q - rad * m.p[2]], tl = Math.hypot(...T);
      m.p = norm(m.p.map((x, k) => x + T[k] * 0.22 * Math.min(1, f) * DT)); // the liquid under it is dragged along
      const away = T.map((x) => -x / (tl + 0.05)); m.t = m.t ? m.t.map((x, k) => x + (away[k] - x) * 0.05) : away; const td = dot(m.t, m.p), t = norm(m.t.map((x, k) => x - td * m.p[k]));
      const end = 1 - 0.65 * smooth(0.74, 0.96, m.p[2]), want = look[0] * m.own * on * end * (0.45 + 0.75 * Math.min(1.1, f)), goal = want / Math.sqrt(1 + (want / (0.42 + 0.10 * w.speaking)) ** 2), // small, however loud it gets
        om = goal > m.h ? 15 : 8;
      m.v += (om * om * (goal - m.h) - 2 * (goal > m.h ? 0.8 : 1) * om * m.v) * DT; m.h = Math.max(0, m.h + m.v * DT); if (m.h === 0 && m.v < 0) m.v = 0;
      m.f += (look[1] * m.fold * on * Math.min(1, tl * 3) * end - m.f) * (1 - Math.exp(-DT / 0.16));
      if (m.h < 0.0005 && m.f < 0.0004) continue;
      const lean = 1.7 / (1 + 0.9 * tl); tip.set([...m.p, m.h], live * 4); bends.set([T[0] * lean + m.b[0], T[1] * lean + m.b[1], T[2] * lean + m.b[2], 0.042 + 0.040 * w.idle + 0.30 * m.h], live * 4);
      tails.set([...t, m.f], live * 4); folds.set([m.len, 0.024 + 0.30 * m.f, m.curve], live * 3); live++;
    }
    // The body barely gives: gravity sags it a little, and it is heavy and overdamped.
    const G = [0.008 * D(22), -0.012 + 0.006 * D(23), 0, 0.006 * D(16), 0, 0.005 * D(17)];
    const spring = (x, v, k, goal, om, z) => { v[k] += (om * om * (goal - x[k]) - 2 * z * om * v[k]) * DT; x[k] += v[k] * DT; };
    for (let i = 0; i < 6; i++) spring(Q, Qv, i, G[i], 6, 0.8);
  }
  const step = drive;

  function render() {
    const ratio = Math.min(2, dpr ?? (globalThis.devicePixelRatio || 1));
    const size = canvas.clientWidth ? Math.max(16, Math.round(canvas.clientWidth * ratio)) : canvas.width;
    if (canvas.width !== size || canvas.height !== size) canvas.width = canvas.height = size;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, null); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, mapF); gl.viewport(0, 0, 2 * MAP, MAP); gl.useProgram(mapper.p); shape(mapper.u); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, map);
    gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.useProgram(body.p); const u = body.u;
    dyeNow = dyeNow.map((x, i) => x + (dyeTo[i] - x) * 0.09); gl.uniform3fv(u.uFace, dyeNow.slice(0, 3)); gl.uniform3fv(u.uBody, dyeNow.slice(3));
    shape(u); gl.uniform1i(u.uMap, 0);
    gl.uniformMatrix3fv(u.uQt, false, [Q[0], Q[3], Q[5], Q[3], Q[1], Q[4], Q[5], Q[4], Q[2]]);
    gl.uniform1f(u.uScale, 0.67); gl.uniform1f(u.uCam, 5.2);
    gl.bindVertexArray(mesh); gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_INT, 0);
  }

  // ---- running ----
  let onScreen = true, held = false;
  let raf = 0, seen = false, prev = 0, io, dead = false;
  const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const run = () => seen && !document.hidden && !dead;
  function frame(now) {
    raf = 0; if (!run()) return;
    const dt = Math.min(0.05, (now - prev) / 1000); prev = now;
    if (!still?.matches) { carry += dt; while (carry >= DT * 0.98) { step(); carry -= DT; } }
    render(); if (!still?.matches) raf = requestAnimationFrame(frame);
  }
  const wake = () => { if (!manual && run() && !raf) { prev = performance.now(); raf = requestAnimationFrame(frame); } };
  const api = {
    gl,
    setColors(v) { dyeTo = dye(v); if (manual || still?.matches) dyeNow = dyeTo.slice(); wake(); },
    setState(name) { if (name in w) { state = name; nextSyll = Math.min(nextSyll, time + 0.1); if (still?.matches && !manual) { for (let i = 0; i < 90; i++) step(); wake(); } } },
    setAudio(a) { ext = a == null ? null : typeof a === 'number' ? { level: a, low: a, mid: a * 0.7, high: a * 0.5 } : a; },
    advance(seconds) { for (let i = Math.round(seconds / DT); i > 0; i--) step(); render(); },
    setPaused(v) { held = !!v; seen = onScreen && !held; wake(); },
    dispose() { dead = true; cancelAnimationFrame(raf); io?.disconnect(); document.removeEventListener('visibilitychange', wake); still?.removeEventListener?.('change', wake); gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
  for (let i = 0; i < 300; i++) drive(); // let the body settle (no drawing)
  render();
  if (!manual) {
    io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; seen = onScreen && !held; wake(); }); io.observe(canvas);
    document.addEventListener('visibilitychange', wake); still?.addEventListener?.('change', wake);
  }
  return api;
}
