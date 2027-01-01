// Forma, MIT licence. https://github.com/bhanukowshik-cpu/forma-orbs
/**
 * Forma: Ink, a fixed amount of pigment in clear water (dependency-free WebGL2).
 *
 *  1. The water is a real fluid: a 64-cube simulation inside the ball, solved every frame.
 *  2. Ink seeps in from the floor through a few small openings. It is heavier than water, so whatever is pushed up curls over and
 *     sinks. No shape is drawn anywhere; a state only changes how hard the ink is pushed and how much the water is stirred.
 *  3. Each opening lets out a thin tube of ink, and the water carries every point of it. A tube that is stretched gets paler, one
 *     that is squeezed gets darker, and the oldest ink mixes away as fast as new ink arrives, so the water never clouds.
 *  4. The water is lit from behind, and light is lost to the ink on its way through (Beer-Lambert).
 */
const G = 64, AT = 512, AGES = 256, COLS = 96, TUBES = 8, NOZ = 6, H = AGES * TUBES, DT = 1 / 60, EVERY = 2;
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
#define G ${G}
#define AGES ${AGES}
#define COLS ${COLS}
#define DT ${DT}
ivec2 cell(ivec3 c){ return c.xy+G*ivec2(c.z&7,c.z>>3); }
vec3 place(ivec3 c){ return (vec3(c)+.5)*${2 / G}-1.; }
vec4 vol(sampler2D t,vec3 p){ vec3 x=clamp((p*.5+.5)*float(G)-.5,0.,float(G)-1.); float z=min(floor(x.z),float(G)-2.); int i=int(z); vec2 a=x.xy+.5;
  return mix(textureLod(t,(a+float(G)*vec2(i&7,i>>3))/${AT}.,0.),textureLod(t,(a+float(G)*vec2((i+1)&7,(i+1)>>3))/${AT}.,0.),x.z-z); }
`;
const GRID = HEAD + `out vec4 o; const float WALL=.965; bool solid(ivec3 c){ return any(lessThan(c,ivec3(0)))||any(greaterThanEqual(c,ivec3(G)))||length(place(c))>WALL; }
ivec3 here(){ ivec2 f=ivec2(gl_FragCoord.xy); return ivec3(f%G,(f.y/G)*8+f.x/G); }
`;
// the water carries itself
const CARRY = GRID + `uniform sampler2D uV; void main(){ ivec3 c=here(); if(solid(c)){ o=vec4(0); return; } vec3 p=place(c),v=texelFetch(uV,cell(c),0).xyz; v=vol(uV,p-.5*DT*v).xyz; o=vec4(vol(uV,p-DT*v).xyz,0); }`;
// second look back removes some of the blur the first one adds; the rest is the water's own smoothness; then weight, push and stir
const PUSH = GRID + NOISE + `uniform sampler2D uV,uC,uD; uniform vec4 uJet[${NOZ}],uAim[${NOZ}]; uniform float uT,uStir,uHeavy,uDrag;
vec3 curl(vec3 p){ return cross(noised(p+vec3(uT*.11,0,3.1)).yzw,noised(p+vec3(7.7,-uT*.09,uT*.07)).yzw); }
void main(){ ivec3 c=here(); if(solid(c)){ o=vec4(0); return; } vec3 p=place(c),v0=texelFetch(uV,cell(c),0).xyz,a=texelFetch(uC,cell(c),0).xyz,m=vol(uV,p-.5*DT*v0).xyz,b=vol(uC,p+DT*m).xyz,v=a+.12*(v0-b);
  vec3 lo=a,hi=a; for(int k=0;k<3;k++){ ivec3 e=ivec3(k==0,k==1,k==2); vec3 q=texelFetch(uC,cell(min(c+e,G-1)),0).xyz,r=texelFetch(uC,cell(max(c-e,0)),0).xyz; lo=min(lo,min(q,r)); hi=max(hi,max(q,r)); } v=clamp(v,lo,hi);
  float d=texelFetch(uD,cell(c),0).r*.25; for(int k=0;k<3;k++){ ivec3 e=ivec3(k==0,k==1,k==2); d+=.125*(texelFetch(uD,cell(min(c+e,G-1)),0).r+texelFetch(uD,cell(max(c-e,0)),0).r); }
  v.y-=uHeavy*d/(1.+.35*d)*DT; v+=uStir*curl(p*1.25)*DT;
  for(int i=0;i<${NOZ};i++){ vec3 r=p-uJet[i].xyz; float s=uJet[i].w,g=exp(-dot(r,r)/(2.*s*s)); v+=(uAim[i].xyz-v)*g*(1.-exp(-30.*DT)); }
  o=vec4(v*exp(-uDrag*DT),0); }`;
const DIVERGE = GRID + `uniform sampler2D uV; vec3 at(ivec3 c){ return solid(c)?vec3(0):texelFetch(uV,cell(c),0).xyz; }
void main(){ ivec3 c=here(); o=vec4(solid(c)?0.:.5*(at(c+ivec3(1,0,0)).x-at(c-ivec3(1,0,0)).x+at(c+ivec3(0,1,0)).y-at(c-ivec3(0,1,0)).y+at(c+ivec3(0,0,1)).z-at(c-ivec3(0,0,1)).z),0,0,1); }`;
const PRESS = GRID + `uniform sampler2D uP,uQ; float h; float at(ivec3 c){ return solid(c)?h:texelFetch(uP,cell(c),0).r; }
void main(){ ivec3 c=here(); if(solid(c)){ o=vec4(0); return; } h=texelFetch(uP,cell(c),0).r; o=vec4((at(c+ivec3(1,0,0))+at(c-ivec3(1,0,0))+at(c+ivec3(0,1,0))+at(c-ivec3(0,1,0))+at(c+ivec3(0,0,1))+at(c-ivec3(0,0,1))-texelFetch(uQ,cell(c),0).r)/6.,0,0,1); }`;
const SETTLE = GRID + `uniform sampler2D uV,uP; float h; float at(ivec3 c){ return solid(c)?h:texelFetch(uP,cell(c),0).r; }
void main(){ ivec3 c=here(); if(solid(c)){ o=vec4(0); return; } h=texelFetch(uP,cell(c),0).r; vec3 v=texelFetch(uV,cell(c),0).xyz-.5*vec3(at(c+ivec3(1,0,0))-at(c-ivec3(1,0,0)),at(c+ivec3(0,1,0))-at(c-ivec3(0,1,0)),at(c+ivec3(0,0,1))-at(c-ivec3(0,0,1)));
  vec3 p=place(c); float r=length(p); vec3 n=p/r; v-=n*max(0.,dot(v,n))*smoothstep(.84,.95,r); o=vec4(v,0); }`;
// all the ink standing behind each spot, softly spread the way it diffuses into the water
const BODY = HEAD + `uniform sampler2D uD; out vec4 o; void main(){ ivec2 c=ivec2(gl_FragCoord.xy); float t=0.,w=0.; for(int y=-2;y<=2;y++) for(int x=-2;x<=2;x++){ float g=exp(-float(x*x+y*y)*.32); w+=g; ivec2 q=clamp(c+ivec2(x,y),ivec2(0),ivec2(G-1)); for(int z=0;z<G;z++) t+=g*texelFetch(uD,cell(ivec3(q,z)),0).r; } o=vec4(t/w,0,0,1); }`;
// the ink: every point goes where the water goes
const MOVE = HEAD + NOISE + `uniform sampler2D uX,uV; uniform vec4 uTube[${TUBES}]; uniform float uT,uFirst; uniform int uNow; out vec4 o;
void main(){ ivec2 c=ivec2(gl_FragCoord.xy); int k=c.y/AGES,row=c.y-k*AGES; vec3 p=texelFetch(uX,c,0).xyz;
  if(row==uNow||uFirst>.5){ float a=6.283185*float(c.x)/float(COLS),f=float(k); vec3 e=vec3(cos(a),0,sin(a)); float w=1.+.45*noised(vec3(e.xz*1.3+f*5.,uT*.45)).x; vec2 s=.35*vec2(noised(vec3(f*3.1,uT*.5,1.)).x,noised(vec3(f*3.1,uT*.5,9.)).x); p=uTube[k].xyz+uTube[k].w*(e*w+vec3(s.x,0,s.y)); p.y=-sqrt(max(.01,.90-dot(p.xz,p.xz))); } // straight off the glass floor
  else { vec3 v=vol(uV,p).xyz; p+=DT*vol(uV,p+.5*DT*v).xyz; float r=length(p); if(r>.90) p*=(.90+.065*(1.-exp(-(r-.90)/.065)))/r; }
  o=vec4(p,1); }`;
const TUBE = `uniform sampler2D uX; uniform int uNow; uniform float uPart; ivec2 spot(int i,int j,int k){ return ivec2((j+COLS)%COLS,k*AGES+(uNow-clamp(i,0,AGES-1)+AGES)%AGES); } vec3 at(int i,int j,int k){ return texelFetch(uX,spot(i,j,k),0).xyz; }
float left(int i){ float a=(float(i)+uPart)/float(AGES); return smoothstep(0.,.09,a)*smoothstep(1.,.5,a); } // the oldest ink has mixed away
`;
const WEIGH_V = HEAD + TUBE + `out float vM; void main(){ int k=gl_VertexID/(AGES*COLS/4),q=gl_VertexID%(AGES*COLS/4),i=(q/(COLS/2))*2,j=(q%(COLS/2))*2+((i>>1)&1); vec3 x=(at(i,j,k)*.5+.5)*float(G); ivec3 c=clamp(ivec3(x),ivec3(0),ivec3(G-1)); vM=left(i); gl_PointSize=1.; gl_Position=vec4((vec2(cell(c))+.5)/${AT / 2}.-1.,0,1); }`;
const WEIGH_F = HEAD + `in float vM; out vec4 o; void main(){ o=vec4(vM*.25,0,0,1); }`;
const VEIL_V = HEAD + NOISE + TUBE + `uniform float uInkIn[${TUBES}]; out vec3 vN; out float vM,vZ; uniform float uSway;
void main(){ int j=gl_VertexID%(COLS+1),i=gl_VertexID/(COLS+1),k=gl_InstanceID; vec3 p=at(i,j,k); int a=max(i-1,0),b=min(i+1,AGES-1);
  vN=cross((at(b,j,k)-at(a,j,k))*float(AGES)/float(b-a),(at(i,j+1,k)-at(i,j-1,k))*float(COLS)*.5); vZ=p.z; float up=p.y+sqrt(max(.01,.90-dot(p.xz,p.xz))),old=(float(i)+uPart)/float(AGES); vM=uInkIn[k]*left(i)*(.75+.25*p.z)*max(smoothstep(.0,1.,(up-.04)/(.34+.24*noised(vec3(p.xz*4.5,uSway+float(k)*3.)).x)),smoothstep(.16,.55,old)); // fresh ink seeps in through the floor: no cut edge where a stream begins
  gl_Position=vec4(p.xy,0,1); }`;
const VEIL_F = HEAD + `in vec3 vN; in float vM,vZ; uniform float uMass; out vec4 o;
void main(){ float A=length(vN),c=abs(vN.z)/max(A,1e-5); float m=uMass*max(vM,0.)/(A+.05)/(1.+A*A*.012),t=m*min(1./(c+.055),11.); vec3 n=vN/max(A,1e-5); n*=n.z<0.?-1.:1.;
  float w=min(m,1.)*(.04+c)*exp(2.2*vZ); o=vec4(t,w*(.5+.5*dot(n,normalize(vec3(-.55,.70,.46)))),w,1); } // a fold seen edge-on has no say in the light, or it would draw a dark line`; // thickness = ink / area; the path through it grows as it turns edge-on; ink stretched very thin dissolves
const SHOW = HEAD + NOISE + `
uniform sampler2D uD,uB; uniform float uBall; uniform vec2 uRes; uniform vec3 uInk,uWater; uniform float uT,uLift; out vec4 o;
void main(){ vec2 q=(gl_FragCoord.xy-.5*uRes)/(.5*uRes.y)/mix(.94,.90,uBall); float r=length(q),px=2./(uRes.y*.90),in_=mix(1.,smoothstep(1.+px*.5,1.-px*.5,r),uBall); if(in_<=0.){ o=vec4(0,0,0,1); return; }
  float z=sqrt(max(0.,1.-r*r)); vec2 s=q*(1.-.055*pow(min(r,1.),6.)*uBall); // the ball bends the view near its edge
  vec4 dn=texture(uD,s*.5+.5); float tau=dn.r,veil=tau; { // the body, read through a smooth curve so its cells never show
    vec2 x=(s*.5+.5)*float(G)-.5,i=floor(x),f=x-i,a=(1.-f)*(1.-f)*(1.-f)/6.,d=f*f*f/6.,b=2./3.-.5*f*f*(2.-f),e=1.-a-b-d,g0=a+b,g1=e+d,h0=(i-.5+b/g0)/float(G),h1=(i+1.5+d/g1)/float(G);
    tau+=.055*(g0.y*(g0.x*texture(uB,vec2(h0.x,h0.y)).r+g1.x*texture(uB,vec2(h1.x,h0.y)).r)+g1.y*(g0.x*texture(uB,vec2(h0.x,h1.y)).r+g1.x*texture(uB,vec2(h1.x,h1.y)).r)); }
  // clear water with a soft light behind it
  float l=.12+.74*exp(-dot(q-vec2(.04,-.02),q-vec2(.04,-.02))/.42)+.16*exp(-dot(q-vec2(.1,.78),q-vec2(.1,.78))/.10);
  vec3 wq=vec3(q*vec2(1.1,1.9)*(1.+.35*r*r),uT*.03)+.5*noised(vec3(q*1.1,uT*.02+4.)).yzw*.25; vec4 n=noised(wq*1.3+2.); float m=n.x*.6+noised(wq*2.9+n.yzw*.35).x*.4; l*=1.+.20*m;
  l*=mix(.62,1.,smoothstep(0.,.75,z)); l+=.05*smoothstep(.2,.9,r)*(n.x*.5+.5);
  l+=(.75*pow(1.-z,6.)+.10*pow(1.-z,2.5))*(.45+.55*smoothstep(-.9,.9,abs(q.y)+.25*q.x));
  vec3 c=uWater*l*uLift;
  vec3 T=exp(-uInk*tau); vec3 hue=exp(-uInk*.75); c=c*T+hue*uWater*.020*(1.-T); // what the ink lets through, and the little it gives back
  if(uBall<1.){ // no ball and no light behind: the ink itself is lit, from the upper left, and shades the ink below it
    float a=0.; for(int i=1;i<=4;i++) a+=texture(uB,(s+vec2(-.34,.62)*.085*float(i))*.5+.5).r; float face=dn.g/max(dn.b,1e-4),shade=exp(-.075*a),fold=1.-exp(-1.4*veil),deep=1.-exp(-.55*(tau-veil)); // only the soft body of the ink darkens it, never a single fold
    float lit=(.12+1.15*face*face)*(.24+.76*shade); vec3 b=mix(exp(-uInk*1.05)*2.05,exp(-uInk*1.55)*2.0,deep)*lit*fold; b+=exp(-uInk*.80)*.13*(1.-exp(-.5*veil))*shade; c=mix(b,c,uBall); }
  c=mix(1.055*pow(max(c,0.),vec3(1./2.4))-.055,12.92*c,vec3(lessThan(c,vec3(.0031308))));
  o=vec4(c*in_+(hash(vec3(gl_FragCoord.xy,1))-.5)/255.,1); }`;

const lin = (h) => [1, 3, 5].map((i) => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2));
/** The ink as it looks when thin. Thick ink always goes to its own near-black. */
export const INK_PRESETS = { indigo: '#575e9a', sumi: '#77797f', crimson: '#c04a5c', emerald: '#3f9a7c', violet: '#8a55bd', sepia: '#a87848' };
const look = (v) => { const h = INK_PRESETS[v] || v; if (!/^#[0-9a-f]{6}$/i.test(h || '')) throw new Error('Ink: colors is a hex colour or one of ' + Object.keys(INK_PRESETS)); return lin(h).map((x) => -Math.log(Math.max(x, 0.02) * 0.96)); };
const clamp01 = (x) => Math.max(0, Math.min(1, x || 0));

export function createInk(canvas, { colors = 'indigo', theme = 'dark', dpr, seed = 7, ball = false, manual = false, state: from = 'idle' } = {}) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: manual });
  if (!gl) throw new Error('Ink needs WebGL2');
  if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('Ink needs float render targets');
  gl.getExtension('OES_texture_float_linear'); gl.getExtension('EXT_float_blend');
  const program = (vs, fs) => {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('Ink shader: ' + gl.getShaderInfoLog(s));
      gl.attachShader(p, s); gl.deleteShader(s);
    }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Ink link: ' + gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[n] = gl.getUniformLocation(p, n); }
    return { p, u };
  };
  let rs = (seed * 2654435761) >>> 0 || 1;
  const rnd = () => { rs ^= rs << 13; rs ^= rs >>> 17; rs ^= rs << 5; return (rs >>> 0) / 4294967296; };
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(6.2831853 * rnd());
  const prog = { carry: program(QUAD, CARRY), push: program(QUAD, PUSH), diverge: program(QUAD, DIVERGE), press: program(QUAD, PRESS), settle: program(QUAD, SETTLE), move: program(QUAD, MOVE), body: program(QUAD, BODY), weigh: program(WEIGH_V, WEIGH_F), veil: program(VEIL_V, VEIL_F), show: program(QUAD, SHOW) }, empty = gl.createVertexArray();
  const tex = (w, h, fmt, filter, data) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, fmt, w, h); if (data) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.FLOAT, data);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
  const target = (w, h, fmt, filter) => { const t = tex(w, h, fmt, filter), f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); return { t, f }; };
  const grid = () => target(AT, AT, gl.RGBA16F, gl.LINEAR);
  let vel = grid(), velB = grid(), tmp = grid(), prs = grid(), prsB = grid(), div = grid(), mass = grid(), thick = target(G, G, gl.RGBA16F, gl.LINEAR), ink = [0, 1].map(() => target(COLS, H, gl.RGBA32F, gl.NEAREST));
  const cells = []; for (let i = 0; i < AGES - 1; i++) for (let j = 0; j < COLS; j++) { const a = i * (COLS + 1) + j, b = a + COLS + 1; cells.push(a, a + 1, b, a + 1, b + 1, b); }
  const mesh = gl.createVertexArray(); gl.bindVertexArray(mesh); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(cells), gl.STATIC_DRAW); gl.bindVertexArray(null);

  let ballTo = ball ? 1 : 0, ballNow = ballTo;
  // ---- voice ----
  let state = from, time = 0, ext = null, carry = 0, toneTo = look(colors), toneNow = toneTo.slice();
  const w = { idle: 0, listening: 0, thinking: 0, speaking: 0, [from]: 1 }, env = { level: 0, low: 0, mid: 0, high: 0 }, body = { level: 0, low: 0, mid: 0, high: 0 }, bodyV = { level: 0, low: 0, mid: 0, high: 0 };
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

  // ---- the water ----
  // openings on the floor: where, how wide the push, which way it leans
  const holes = [[0, -0.86, 0, 0.13, 0, 0], [-0.40, -0.76, 0.08, 0.11, -0.12, 0.1], [0.42, -0.75, -0.06, 0.11, 0.12, -0.1], [-0.17, -0.78, -0.34, 0.09, -0.1, -0.3], [0.20, -0.78, 0.32, 0.09, 0.12, 0.3], [0.06, -0.80, 0.12, 0.04, 0.05, 0.1]];
  const tubes = [[0, 0.17, 1.6], [0, 0.075, 1], [1, 0.17, 1.4], [2, 0.17, 1.4], [3, 0.12, 1.1], [4, 0.12, 1.1], [5, 0.022, 0.35], [0, 0.018, 0.35]]; // opening, radius, share of the ink
  const tubeAt = new Float32Array(tubes.flatMap(([h, r]) => [holes[h][0], holes[h][1], holes[h][2], r])), share = new Float32Array(tubes.map((t) => t[2])), jetAt = new Float32Array(holes.flatMap((h) => h.slice(0, 4))), aim = new Float32Array(NOZ * 4);
  const lean = Array.from({ length: NOZ * 2 }, (_, i) => ({ x: 0, v: 0, T: 0.9 + 0.17 * i })), push = holes.map(() => ({ x: 0, v: 0 })), pulse = holes.map(() => 0); let nextHole = 0, floor = 0, peak = 0, armed = true, now = 0, row = 0, tick = 0, first = 1;
  // how hard the middle and the outer openings push, how much the water is stirred, how heavy the ink is
  const PLAN = { idle: [0.10, 0.11, 0.09, 0.16], listening: [1.15, 0.10, 0.10, 0.05], thinking: [0.40, 0.36, 0.27, 0.12], speaking: [0.55, 0.42, 0.05, 0.05] }, mix = PLAN.idle.slice();
  const bind = (unit, t, u) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(u, unit); };
  const pass = (p, to, w, h, inputs) => { gl.useProgram(p.p); gl.bindFramebuffer(gl.FRAMEBUFFER, to.f); gl.viewport(0, 0, w, h); let i = 0; for (const k in inputs) bind(i++, inputs[k].t, p.u[k]); };
  const quad = () => gl.drawArrays(gl.TRIANGLES, 0, 3);
  function step() {
    time += DT;
    for (const k in w) w[k] += ((k === state ? 1 : 0) - w[k]) * (1 - Math.exp(-DT / 0.45));
    const a = voice();
    for (const k in env) { const x = clamp01(a[k]); env[k] += (x - env[k]) * (1 - Math.exp(-DT / (x > env[k] ? 0.03 : 0.14))); }
    for (let i = 0; i < 4; i++) { let g = 0; for (const k in w) g += w[k] * PLAN[k][i]; mix[i] = g; }
    // a syllable pushes one opening; the loudness is how hard, and low voices push wider
    floor = Math.min(floor + DT * 0.5, env.level); peak = Math.max(env.level, peak - DT * 1.5);
    if (armed && env.level > floor + 0.14) { armed = false; if (state === 'speaking') { nextHole = rnd() < 0.45 ? 0 : 1 + Math.floor(rnd() * 4); pulse[nextHole] = 1; } } else if (!armed && env.level < 0.6 * peak) armed = true;
    lean.forEach((d) => { d.v += (-d.v * 2 / d.T - d.x / (d.T * d.T)) * DT + gauss() * Math.sqrt(DT) * 2 / Math.pow(d.T, 1.5); d.x += d.v * DT; });
    push.forEach((q, i) => { pulse[i] *= Math.exp(-DT / 0.42);
      const goal = (i === 0 || i === 5 ? mix[0] : mix[1]) + w.listening * (i === 4 ? 1.25 + 0.9 * env.level : i === 0 ? 0.5 * env.level : 0) + w.speaking * pulse[i] * (1.6 + 4.2 * env.level);
      q.v += (196 * (goal - q.x) - 28 * q.v) * DT; q.x += q.v * DT; const s = 0.30 + 0.25 * w.listening, lx = holes[i][4] + s * lean[i * 2].x + w.listening * (i === 0 ? 0.45 : i === 4 ? -0.55 : 0), lz = holes[i][5] + s * lean[i * 2 + 1].x, l = Math.hypot(lx, 1, lz); aim.set([q.x * lx / l, q.x / l, q.x * lz / l, 0], i * 4); });
    gl.disable(gl.BLEND); gl.bindVertexArray(empty);
    // where the ink is, so its weight can pull the water down
    pass(prog.weigh, mass, AT, AT, { uX: ink[now] }); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.uniform1i(prog.weigh.u.uNow, row); gl.uniform1f(prog.weigh.u.uPart, tick / EVERY); gl.drawArrays(gl.POINTS, 0, TUBES * AGES * COLS / 4); gl.disable(gl.BLEND);
    pass(prog.carry, tmp, AT, AT, { uV: vel }); quad();
    pass(prog.push, velB, AT, AT, { uV: vel, uC: tmp, uD: mass }); let u = prog.push.u; gl.uniform4fv(u.uJet, jetAt); gl.uniform4fv(u.uAim, aim); gl.uniform1f(u.uT, time); gl.uniform1f(u.uStir, mix[2]); gl.uniform1f(u.uHeavy, mix[3]); gl.uniform1f(u.uDrag, 0.12 + 0.7 * w.idle); quad();
    pass(prog.diverge, div, AT, AT, { uV: velB }); quad();
    for (let i = 0; i < 14; i++) { pass(prog.press, prsB, AT, AT, { uP: prs, uQ: div }); quad(); [prs, prsB] = [prsB, prs]; }
    pass(prog.settle, vel, AT, AT, { uV: velB, uP: prs }); quad();
    // carry the ink, and let out a new ring of it
    if (++tick >= EVERY) { tick = 0; row = (row + 1) % AGES; }
    pass(prog.move, ink[1 - now], COLS, H, { uX: ink[now], uV: vel }); u = prog.move.u; gl.uniform4fv(u.uTube, tubeAt); gl.uniform1f(u.uT, time); gl.uniform1f(u.uFirst, first); gl.uniform1i(u.uNow, row); quad(); now = 1 - now; first = 0;
  }
  let dens = null, densF = gl.createFramebuffer(), ms = null, msF = gl.createFramebuffer(), dS = 0;
  function render() {
    const ratio = Math.min(2, dpr ?? (globalThis.devicePixelRatio || 1)), size = canvas.clientWidth ? Math.max(16, Math.round(canvas.clientWidth * ratio)) : canvas.width;
    if (canvas.width !== size || canvas.height !== size) canvas.width = canvas.height = size;
    const inner = Math.max(256, Math.round(size * 0.9));
    if (dS !== inner) { if (dens) { gl.deleteTexture(dens); gl.deleteRenderbuffer(ms); } dS = inner; dens = tex(inner, inner, gl.RGBA16F, gl.LINEAR); gl.bindFramebuffer(gl.FRAMEBUFFER, densF); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, dens, 0);
      ms = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, ms); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, gl.RGBA16F, inner, inner); gl.bindFramebuffer(gl.FRAMEBUFFER, msF); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, ms); }
    ballNow += (ballTo - ballNow) * (manual ? 1 : 0.08);
    toneNow = toneNow.map((x, i) => x + (toneTo[i] - x) * 0.09);
    gl.bindFramebuffer(gl.FRAMEBUFFER, msF); gl.viewport(0, 0, inner, inner); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    let u = prog.veil.u; gl.useProgram(prog.veil.p); gl.bindVertexArray(mesh); bind(0, ink[now].t, u.uX); gl.uniform1i(u.uNow, row); gl.uniform1f(u.uPart, tick / EVERY); gl.uniform1fv(u.uInkIn, share); gl.uniform1f(u.uMass, 0.42); gl.uniform1f(u.uSway, time * 0.35); gl.drawElementsInstanced(gl.TRIANGLES, cells.length, gl.UNSIGNED_SHORT, 0, TUBES); gl.bindVertexArray(empty);
    gl.disable(gl.BLEND); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, msF); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, densF); gl.blitFramebuffer(0, 0, inner, inner, 0, 0, inner, inner, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    pass(prog.body, thick, G, G, { uD: mass }); quad();
    u = prog.show.u; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, size, size); gl.useProgram(prog.show.p); bind(0, dens, u.uD); bind(1, thick.t, u.uB); gl.uniform1f(u.uBall, ballNow); gl.uniform2f(u.uRes, size, size); gl.uniform3fv(u.uInk, toneNow); gl.uniform3f(u.uWater, 0.62, 0.72, 0.80); gl.uniform1f(u.uT, time); gl.uniform1f(u.uLift, 0.86); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // ---- running ----
  let onScreen = true, held = false;
  let raf = 0, seen = false, prev = 0, io, dead = false;
  const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const run = () => seen && !document.hidden && !dead;
  // Warming up takes many steps. Live, they are spread over frames so the page never freezes; `ready` says when the first real picture is up.
  let left = !manual && !still?.matches ? (from === 'idle' ? 420 : 560) : 0, up; const ready = new Promise((ok) => { up = ok; });
  const warming = () => { if (left <= 0) return false; const t0 = performance.now(); for (let i = 0; i < 8 && left > 0 && performance.now() - t0 < 9; i++, left--) step(); if (left <= 0) { render(); up(); } return true; };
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
    setColors(v) { toneTo = look(v); if (manual || still?.matches) toneNow = toneTo.slice(); wake(); },
    setState(name) { if (name in w) { state = name; nextSyll = Math.min(nextSyll, time + 0.1); if (still?.matches && !manual) { for (let i = 0; i < 120; i++) step(); wake(); } } },
    setBall(on) { ballTo = on ? 1 : 0; wake(); },
    setAudio(a) { ext = a == null ? null : typeof a === 'number' ? { level: a, low: a, mid: a * 0.7, high: a * 0.5 } : a; },
    advance(seconds) { for (let i = Math.round(seconds / DT); i > 0; i--) step(); render(); },
    setPaused(v) { held = !!v; seen = onScreen && !held; wake(); },
    dispose() { dead = true; cancelAnimationFrame(raf); io?.disconnect(); document.removeEventListener('visibilitychange', wake); still?.removeEventListener?.('change', wake); gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
  if (left <= 0) { for (let i = (from === 'idle' ? 420 : 560); i > 0; i--) step(); render(); up(); } // settled before the first frame
  if (!manual) {
    io = new IntersectionObserver((e) => { onScreen = e[e.length - 1].isIntersecting; seen = onScreen && !held; wake(); }); io.observe(canvas);
    document.addEventListener('visibilitychange', wake); still?.addEventListener?.('change', wake);
  }
  return api;
}
