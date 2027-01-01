// Forma, MIT licence. https://github.com/bhanukowshik-cpu/forma-orbs
// Forma / Sand. A hundred and twenty-five thousand grains on a dark plate that rings with the voice.
//
// Plate   A free-edged round plate. Its modes are J_n(kr) + C I_n(kr), solved here from the free-edge
//         conditions. The voice is a tone pushed in at one point; the plate answers with the sum of the
//         modes near that tone, which is why the figures are not perfect mandalas.
// Grains  Every grain is a particle. Where the plate throws harder than gravity it leaves along the
//         plate's tilt, which points at the still lines, flies, lands, and stays where the plate is quiet.
// Pile    Landed grains are added up into a height map. Slopes steeper than sand can hold run downhill.
// Light   One low lamp. The same height map gives slope, cast shadow and the light sand throws on sand.
const EXT = 1.03, MAP = 512, SIDE = 356, FIELD = 256, D = 0.006, SLOTS = 28;
const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
const float EXT=${EXT}, D=${D}, MAP=${MAP}.;
const vec2 LH=normalize(vec2(-.86,-.51)); const float LT=.20;    // lamp: from the left, behind, 11 degrees up
const vec3 L=normalize(vec3(LH.x,LT,LH.y));
vec2 uvOf(vec2 p){return p/(2.*EXT)+.5;}
float dome(vec2 p){return .07*(1.-dot(p,p));}
uvec3 pcg(uvec3 v){v=v*1664525u+1013904223u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;v^=v>>16u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;return v;}
vec3 rnd(uvec3 v){return vec3(pcg(v))/4294967295.;}
float sizeOf(vec3 q){return D*(.72+.5*q.x+.75*pow(q.y,14.));}
`;
const QUAD = `#version 300 es
const vec2 P[3]=vec2[](vec2(-1,-1),vec2(3,-1),vec2(-1,3)); out vec2 uv; void main(){vec2 p=P[gl_VertexID];uv=p*.5+.5;gl_Position=vec4(p,0,1);}`;
const PLATE_FS = HEAD + `in vec2 uv; out vec4 o; uniform sampler2D uRadial; uniform vec4 uMode[${SLOTS}]; uniform int uCount;
void main(){vec2 p=(uv-.5)*2.*EXT;float r=length(p),a=atan(p.y,p.x);float w=0.;
  for(int i=0;i<uCount;i++){vec4 m=uMode[i];float R=texture(uRadial,vec2((min(r,1.)*255.+.5)/256.,m.x)).r;w+=R*(m.z*cos(m.y*a)+m.w*sin(m.y*a));}
  o=vec4(w,0,0,1);}`;
const MOVE_FS = HEAD + `layout(location=0) out vec4 oA; layout(location=1) out vec4 oB;
uniform sampler2D uA,uB,uPile,uField; uniform float uDt,uAmp,uKick,uK,uTilt,uScatter,uStray,uRate,uCap,uHold; uniform uint uTick;
void main(){ivec2 id=ivec2(gl_FragCoord.xy);vec4 A=texelFetch(uA,id,0),B=texelFetch(uB,id,0);
  vec2 p=A.xy,v=B.xy;float y=A.z,vy=A.w,air=B.z;
  vec3 q=rnd(uvec3(id,uTick)),q2=rnd(uvec3(id,uTick+77777u));
  vec2 u=uvOf(p);float e=1.2/MAP,f=1./${FIELD}.;
  float H=textureLod(uPile,u,0.).r;
  vec2 g=vec2(textureLod(uPile,u+vec2(e,0),0.).r-textureLod(uPile,u-vec2(e,0),0.).r,textureLod(uPile,u+vec2(0,e),0.).r-textureLod(uPile,u-vec2(0,e),0.).r)/(4.*e*EXT);
  if(air<.5){
    float w=texture(uField,u).r;
    vec2 dw=vec2(texture(uField,u+vec2(f,0)).r-texture(uField,u-vec2(f,0)).r,texture(uField,u+vec2(0,f)).r-texture(uField,u-vec2(0,f)).r)/(4.*f*EXT)*sign(w);
    float push=uAmp*abs(w), G=push/(1.+H/.08);             // sand lying on sand soaks up the blow
    float hold=uHold*mix(1.,.85,smoothstep(.4,2.5,push)),s=length(g); // shaken sand cannot stand as steep
    if(s>hold&&q.x<.6) p-=g/s*min(.012,(s-hold)*.022)*(.3+1.4*q.y);
    if(s>1e-3) p-=g*min(.0002*uAmp,.0012)*q.y;                 // and creeps level where the plate only rocks
    if(G>1.&&q.z<uRate){
      vy=uKick*min(G-1.,uCap)*(.22+.25*q2.x+.9*pow(q2.x,7.));
      float a=6.28318*q2.y; vec2 n=-2.2*dw/uK; n/=max(1.,length(n));
      v=vy*(n*uTilt+vec2(cos(a),sin(a))*uScatter*sqrt(q2.z))-g*vy*.25; y=H; air=1.;
    } else if(q.z>1.-uStray&&s>.12){vy=.10+.12*q2.x;v=-g/s*(.08+.22*q2.y);y=H;air=1.;}
  } else {
    vy-=20.*uDt; y+=vy*uDt; p+=v*uDt; v*=exp(-1.2*uDt);
    H=textureLod(uPile,uvOf(p),0.).r;
    if(y<=H&&vy<0.){ if(H<D*1.2&&vy<-.5&&q.x<.45){y=H;vy*=-.28;v*=.5;} else {y=H;vy=0.;v=vec2(0);air=0.;} }
  }
  float r=length(p); if(r>.972){p*=.972/r;vec2 n=p/.972;v-=1.4*max(0.,dot(v,n))*n;}
  oA=vec4(p,y,vy);oB=vec4(v,air,1);}`;
const DROP_VS = HEAD + `uniform sampler2D uA,uB; out float m;
void main(){ivec2 id=ivec2(gl_VertexID%${SIDE},gl_VertexID/${SIDE});vec4 A=texelFetch(uA,id,0);float air=texelFetch(uB,id,0).z;
  float s=sizeOf(rnd(uvec3(id,1u))); m=.8727*s*s*s/pow(2.*EXT/MAP,2.);
  gl_Position=air>.5?vec4(9):vec4(A.xy/EXT,0,1);gl_PointSize=1.;}`;
const DROP_FS = HEAD + `in float m; out vec4 o; void main(){o=vec4(m,0,0,1);}`;
const BLUR_FS = HEAD + `in vec2 uv; out vec4 o; uniform sampler2D uT; uniform vec2 uD;
void main(){float s=0.,t=0.;for(int i=-6;i<=6;i++){float w=exp(-float(i*i)/9.);s+=w*texture(uT,uv+uD*float(i)/MAP).r;t+=w;}o=vec4(s/t,0,0,1);}`;
// Per map texel: r = how high the shadow reaches here, g = how far its caster is, b = light leaving the sand.
const LIGHT_FS = HEAD + `in vec2 uv; out vec4 o; uniform sampler2D uPile;
void main(){vec2 p=(uv-.5)*2.*EXT;float H=textureLod(uPile,uv,0.).r,d0=dome(p),S=-1.,far=0.;
  for(int i=1;i<=36;i++){float t=.006*float(i)+.00022*float(i*i);vec2 c=p+LH*t;float h=textureLod(uPile,uvOf(c),0.).r+dome(c)-d0-t*LT;if(h>S){S=h;far=t;}}
  float e=1.5/MAP;vec2 g=vec2(textureLod(uPile,uv+vec2(e,0),0.).r-textureLod(uPile,uv-vec2(e,0),0.).r,textureLod(uPile,uv+vec2(0,e),0.).r-textureLod(uPile,uv-vec2(0,e),0.).r)/(4.*e*EXT);
  vec3 n=normalize(vec3(-g.x,1.,-g.y));float lit=1.-smoothstep(-.002-.05*far,.002+.05*far,S-H);
  o=vec4(S,far,max(0.,dot(n,L))*lit*smoothstep(0.,.008,H),1);}`;
const CAM = `uniform vec4 uCam; // sin, cos of elevation, distance, focal
vec3 view(vec3 w){w.y-=.015;return vec3(w.x,w.y*uCam.y-w.z*uCam.x,uCam.z-w.y*uCam.x-w.z*uCam.y);}
vec4 clip(vec3 v){return vec4(uCam.w*v.x,uCam.w*v.y,(v.z-uCam.z)*.4*v.z,v.z);}
`;
const GRAIN_VS = HEAD + CAM + `uniform sampler2D uA,uB,uPile,uLight; uniform float uPx; uniform vec3 uGrain;
flat out vec3 vN,vC,vF; flat out vec4 vL; flat out float vZ;
void main(){ivec2 id=ivec2(gl_VertexID%${SIDE},gl_VertexID/${SIDE});vec4 A=texelFetch(uA,id,0);float air=texelFetch(uB,id,0).z;
  vec3 q=rnd(uvec3(id,1u)),q2=rnd(uvec3(id,2u)),q3=rnd(uvec3(id,3u));float s=sizeOf(q);vec2 u=uvOf(A.xy);
  float H=texture(uPile,u).r,y=air>.5?A.z:max(0.,H+D*(q.z*1.5-1.1));
  float e=1.5/MAP;vec2 g=vec2(texture(uPile,u+vec2(e,0)).r-texture(uPile,u-vec2(e,0)).r,texture(uPile,u+vec2(0,e)).r-texture(uPile,u-vec2(0,e)).r)/(4.*e*EXT);
  vec3 w=vec3(A.x,dome(A.xy)+y+.5*s,A.y),v=view(w);gl_Position=clip(v);gl_PointSize=max(1.,uPx*uCam.w*.5*s/v.z*1.12);
  float solid=smoothstep(.2*D,2.*D,H)*(1.-air);
  vec3 f=normalize(q2*2.-1.+1e-4);                          // the grain's own broken face
  vN=normalize(mix(vec3(0,1,0),normalize(vec3(-g.x,1.,-g.y)),solid)+f*mix(1.,.30,solid));vF=f;
  vec4 M=texture(uLight,u);float soft=.0025+.05*M.y;
  float lit=1.-smoothstep(-soft,soft,M.x-y-.3*s);
  float hollow=max(0.,textureLod(uPile,u,4.).r-y);
  vL=vec4(lit,exp(-hollow*45.),textureLod(uLight,u,4.5).b,textureLod(uLight,u,3.).b);
  vC=mix(vec3(.80,.71,.58),vec3(.93,.90,.85),q3.x)*(.72+.38*q3.y)*uGrain;
  if(q3.z>.955)vC*=vec3(.34,.27,.22);else if(q3.z>.90)vC*=vec3(1.,.80,.58);
  vZ=v.z;}`;
const GRAIN_FS = HEAD + CAM + `flat in vec3 vN,vC,vF; flat in vec4 vL; flat in float vZ; out vec4 o; uniform float uKey;
void main(){vec2 c=gl_PointCoord*2.-1.;float r=dot(c,c);if(r>1.1)discard;
  vec3 b=vec3(c.x,-c.y,sqrt(max(0.,1.-min(r,1.)))),bw=vec3(b.x,b.y*uCam.y+b.z*uCam.x,-b.y*uCam.x+b.z*uCam.y);
  vec3 V=vec3(0.,uCam.x,uCam.y),n=normalize(vN+(bw-V*.62)*.45);
  float d=max(0.,dot(n,L));
  vec3 key=vec3(1.,.93,.82)*uKey;
  vec3 col=vC*key*d*vL.x;
  col+=vC*vC*key*vec3(1.,.9,.78)*(.20*vL.z+.09*vL.w)*vL.y;   // light thrown by lit sand nearby
  col+=vC*vec3(.50,.62,.80)*.020*(.4+.6*n.y)*vL.y;           // faint cool room
  float glint=pow(max(0.,dot(normalize(vF+bw*.12),normalize(L+V))),260.);
  col+=key*glint*3.*vL.x;
  o=vec4(col,vZ);}`;
const DISC_VS = HEAD + CAM + `layout(location=0) in vec3 aP; out vec3 vW; out float vZ;
void main(){vec3 w=vec3(aP.x,dome(aP.xy)+aP.z,aP.y);vW=w;vec3 v=view(w);vZ=v.z;gl_Position=clip(v);}`;
const DISC_FS = HEAD + CAM + `in vec3 vW; in float vZ; out vec4 o; uniform sampler2D uPile,uLight; uniform float uKey;
void main(){vec2 p=vW.xz,u=uvOf(p);float r=length(p);vec3 E=vec3(0.,uCam.z*uCam.x,uCam.z*uCam.y),V=normalize(E-vW);
  float bevel=smoothstep(.988,1.,r);
  vec3 n=normalize(vec3(.14*p.x+p.x*bevel*1.2,1.,.14*p.y+p.y*bevel*1.2)),h=normalize(L+V);
  vec4 M=texture(uLight,u);float soft=.002+.05*M.y,lit=1.-smoothstep(-soft,soft,M.x);
  float a=.16,nh=dot(n,h),k=a/(nh*nh*(a*a-1.)+1.);float spec=k*k*.318*.05;
  float fr=.04+.96*pow(1.-max(0.,dot(n,V)),5.);
  vec3 key=vec3(1.,.93,.82)*uKey;
  vec3 col=key*(vec3(.010,.0105,.012)*max(0.,dot(n,L))+spec*.35)*lit+vec3(.5,.62,.8)*.010*fr*3.;
  col+=key*vec3(.9,.8,.65)*textureLod(uLight,u,4.).b*.020;
  o=vec4(col,vZ);}`;
const LENS_FS = HEAD + `in vec2 uv; out vec4 o; uniform sampler2D uT; uniform float uLod,uPx,uFocus,uAper; 
float coc(float z){return clamp(abs(1./uFocus-1./z)*uAper,0.,1.)*uPx;}
void main(){vec4 c=textureLod(uT,uv,uLod);float zc=c.a;float R=.0085;
  vec3 s=c.rgb;float w=1.;
  float a=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.283;
  if(uLod<.5){float rmax=R*uPx;for(int i=1;i<=44;i++){float t=sqrt(float(i)/44.),b=a+2.39996*float(i);vec2 d=vec2(cos(b),sin(b))*t*rmax;
    vec4 q=textureLod(uT,uv+d/uPx,1.);float z=min(q.a,zc+.02);
    float k=smoothstep(-.6,.6,coc(z)-length(d));s+=q.rgb*k;w+=k;}}
  s/=w; s=max(s,0.)*1.0;
  s=s*(2.51*s+.03)/(s*(2.43*s+.59)+.14); s=pow(clamp(s,0.,1.),vec3(1./2.2));
  o=vec4(s+(a/6.283-.5)/255.,1);}`;

// ---- the plate: modes of a free-edged disc -------------------------------------------------------
const NU = 0.33, RAD = 256;
function besselJ(n, x) { let s = 0; const N = 96; for (let i = 0; i < N; i++) { const t = Math.PI * (i + 0.5) / N; s += Math.cos(n * t - x * Math.sin(t)); } return s / N; }
function besselI(n, x) { let s = 0; const N = 96; for (let i = 0; i < N; i++) { const t = Math.PI * (i + 0.5) / N; s += Math.exp(x * (Math.cos(t) - 1)) * Math.cos(n * t); } return s / N; } // times e^-x
let PLATE = null;
function solvePlate() {
  const list = [];
  for (let n = 0; n <= 11; n++) {
    // Free edge: no bending moment and no shear at r = 1, written for f = J_n(kr) and f = I_n(kr).
    const parts = (k) => {
      const j = besselJ(n, k), dj = 0.5 * (besselJ(n - 1, k) - besselJ(n + 1, k)) * k, i = besselI(n, k), di = 0.5 * (besselI(Math.abs(n - 1), k) + besselI(n + 1, k)) * k;
      const a = 1 - NU, M = (f, d, sg) => sg * k * k * f - a * (d - n * n * f), Q = (f, d, sg) => sg * k * k * d - a * n * n * (d - f);
      return [M(j, dj, -1), M(i, di, 1), Q(j, dj, -1), Q(i, di, 1)];
    };
    const det = (k) => { const [a, b, c, d] = parts(k); return (a * d - b * c) / (k ** 4); };
    let k0 = 1.2, f0 = det(k0);
    for (let k = 1.3; k < 19; k += 0.1) {
      const f = det(k);
      if (f * f0 < 0) {
        let a = k0, b = k, fa = f0; for (let i = 0; i < 40; i++) { const m = (a + b) / 2, fm = det(m); if (fm * fa < 0) b = m; else { a = m; fa = fm; } }
        const [m1, m2] = parts(a), C = -m1 / m2, R = new Float32Array(RAD); let e = 0;
        for (let i = 0; i < RAD; i++) { const r = i / (RAD - 1); R[i] = besselJ(n, a * r) + C * besselI(n, a * r) * Math.exp(a * (r - 1)); e += R[i] * R[i] * r / (RAD - 1); }
        const norm = 1 / Math.sqrt(e * (n ? 1 : 2)); for (let i = 0; i < RAD; i++) R[i] *= norm; // mean square 1 over the plate
        list.push({ n, k: a, R });
      }
      k0 = k; f0 = f;
    }
  }
  return list;
}

const lin = (h) => [1, 3, 5].map((i) => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2));
// The grains' own colour, over the natural spread from grain to grain. 'quartz' is plain pale sand.
export const SAND_PRESETS = { quartz: null, dune: '#f0a860', rose: '#f0a0a0', slate: '#7f93b5', volcanic: '#4a4a52' };
const grainOf = (v) => {
  const h = v && v in SAND_PRESETS ? SAND_PRESETS[v] : v; if (!h) return [1, 1, 1];
  if (!/^#[0-9a-f]{6}$/i.test(h)) throw new Error('Sand: colors is a hex colour or one of ' + Object.keys(SAND_PRESETS));
  return lin(h).map((x) => 0.04 + 1.05 * x);
};

export function createSand(canvas, { colors = 'quartz', theme = 'dark', seed = 7, dpr = Math.min(2, globalThis.devicePixelRatio || 1), manual = false } = {}) {
  let grainTo = grainOf(colors), grainNow = grainTo.slice();
  dpr = Math.min(2, dpr);
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: manual });
  if (!gl || !gl.getExtension('EXT_color_buffer_float')) throw Error('Sand needs WebGL2 with float targets');
  gl.getExtension('OES_texture_float_linear');
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o)); return o; };
  const prog = (v, f) => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, v)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p)); const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[n] = gl.getUniformLocation(p, n); } return { p, u }; };
  const P = { field: prog(QUAD, PLATE_FS), move: prog(QUAD, MOVE_FS), drop: prog(DROP_VS, DROP_FS), blur: prog(QUAD, BLUR_FS), light: prog(QUAD, LIGHT_FS), grain: prog(GRAIN_VS, GRAIN_FS), disc: prog(DISC_VS, DISC_FS), lens: prog(QUAD, LENS_FS) };
  const tex = (fmt, w, h, { filter = gl.LINEAR, levels = 1 } = {}) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, levels, fmt, w, h); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; };
  const target = (...ts) => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); ts.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0)); gl.drawBuffers(ts.map((_, i) => gl.COLOR_ATTACHMENT0 + i)); return f; };
  const none = gl.createVertexArray(), near = { filter: gl.NEAREST };

  PLATE ||= solvePlate();
  let rs = seed >>> 0; const rnd = () => { rs = (rs + 0x6D2B79F5) | 0; let t = Math.imul(rs ^ rs >>> 15, 1 | rs); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const radial = tex(gl.R16F, RAD, PLATE.length); { const d = new Float32Array(RAD * PLATE.length); PLATE.forEach((m, i) => d.set(m.R, i * RAD)); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, RAD, PLATE.length, gl.RED, gl.FLOAT, d); }
  // No real plate is perfect: each mode has its own preferred axis and its two halves ring slightly apart.
  const modes = PLATE.map((m, i) => ({ ...m, row: (i + 0.5) / PLATE.length, axis: rnd() * 6.283, split: 1 + 0.03 * (rnd() - 0.5), c: 0, s: 0, tc: 0, ts: 0 }));

  const grains = [0, 1].map(() => { const a = tex(gl.RGBA32F, SIDE, SIDE, near), b = tex(gl.RGBA32F, SIDE, SIDE, near); return { a, b, f: target(a, b) }; });
  { const a = new Float32Array(SIDE * SIDE * 4); for (let i = 0; i < SIDE * SIDE; i++) { const r = 0.96 * Math.sqrt(rnd()), t = 6.28318 * rnd(); a[i * 4] = r * Math.cos(t); a[i * 4 + 1] = r * Math.sin(t); } gl.bindTexture(gl.TEXTURE_2D, grains[0].a); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, SIDE, SIDE, gl.RGBA, gl.FLOAT, a); }
  const field = tex(gl.R16F, FIELD, FIELD), fieldF = target(field), raw = tex(gl.R16F, MAP, MAP), rawF = target(raw), tmp = tex(gl.R16F, MAP, MAP), tmpF = target(tmp), pile = tex(gl.R16F, MAP, MAP, { levels: 7 }), pileF = target(pile), light = tex(gl.RGBA16F, MAP, MAP, { levels: 7 }), lightF = target(light);
  const disc = (() => { const v = [], ix = [], A = 256, rings = [0, 0.2, 0.4, 0.6, 0.8, 0.95, 0.985, 0.992, 0.997, 1, 1]; rings.forEach((r, j) => { for (let i = 0; i < A; i++) { const a = 6.2831853 * i / A; v.push(r * Math.cos(a), r * Math.sin(a), j === rings.length - 1 ? -0.03 : 0); } }); for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < A; i++) { const a = j * A + i, b = j * A + (i + 1) % A; ix.push(a, b, a + A, b, b + A, a + A); } const o = gl.createVertexArray(); gl.bindVertexArray(o); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(ix), gl.STATIC_DRAW); return { o, n: ix.length }; })();
  const bind = (unit, t, loc) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(loc, unit); };
  const pass = (p, f, w, h = w) => { gl.useProgram(p.p); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.viewport(0, 0, w, h); };

  // ---- voice, states ---------------------------------------------------------------------------
  const DT = 1 / 60, w = { idle: 1, listening: 0, thinking: 0, speaking: 0, noise: 0 };
  let state = 'idle', time = 0, tick = 1, cur = 0, ext = null, since = 9, inState = 9, K = 5, kTo = 5, morph = 0.3, syll = { t: 0, d: 0.1, a: 0, p: 0, h: 0 }, lastPeak = 0, blow = 0, ring = 0, travel = 0, phase = 0.9, bent = null;
  const now = { level: 0, low: 0, mid: 0, high: 0 }, voice = { level: 0, low: 0, mid: 0, high: 0 };
  // Rest: the plate is stroked along a line instead of a point, which leaves long, nearly parallel dunes.
  const lines = new Map(); // how strongly a line of wavenumber k couples to each mode
  const line = (k) => { const id = k.toFixed(1); if (!lines.has(id)) lines.set(id, modes.map((m) => { let q = 0; for (let i = 0; i < RAD; i += 4) { const x = i / (RAD - 1); q += m.R[i] * besselJ(m.n, id * x) * x * 4 / RAD; } return q; })); return lines.get(id); };
  function bow(k, dir, phase, stray, keep) {
    if (!keep) { tune(k, 0.7, 6.283 * rnd()); bent = modes.map((m) => [m.tc, m.ts]); }
    let e = 0; const p = line(k).map((q, i) => { q *= Math.cos(modes[i].n * Math.PI / 2 + phase); e += q * q; return q; }); e = 1 / Math.sqrt(e);
    modes.forEach((m, i) => { m.tc = bent[i][0] * stray + p[i] * e * Math.cos(m.n * dir); m.ts = bent[i][1] * stray + p[i] * e * Math.sin(m.n * dir); });
  }
  // Tune the plate: a tone of wavenumber k pushed in at (r, t). Damped, driven response of every mode.
  function tune(k, r, t) {
    const o = k * k, eta = o * o * 0.02; let sr = 0, si = 0; const c = [];
    for (const m of modes) for (const half of [0, 1]) {
      if (!m.n && half) { c.push([0, 0]); continue; }
      const mk = m.k * m.k * (half ? m.split : 1 / m.split), del = mk * mk - o * o, x = m.R[Math.round(r * (RAD - 1))] * (half ? Math.sin(m.n * t - m.axis) : Math.cos(m.n * t - m.axis)), q = x / (del * del + eta * eta);
      const re = q * del, im = -q * eta; c.push([re, im]); sr += re * re - im * im; si += 2 * re * im;
    }
    const ph = 0.5 * Math.atan2(si, sr), cs = Math.cos(ph), sn = Math.sin(ph); let e = 0; const a = c.map(([x, y]) => { const v = x * cs + y * sn; e += v * v; return v; });
    e = 1 / Math.sqrt(e);
    modes.forEach((m, i) => { const x = a[2 * i] * e, y = a[2 * i + 1] * e, ca = Math.cos(m.axis), sa = Math.sin(m.axis); m.tc = x * ca - y * sa; m.ts = x * sa + y * ca; });
    kTo = k;
  }
  function standIn() {
    voice.level = voice.low = voice.mid = voice.high = 0;
    if (state !== 'listening' && state !== 'speaking') return;
    syll.t += DT; if (syll.t > syll.d + syll.p) { const rest = rnd() < 0.16; syll = { t: 0, d: 0.13 + 0.13 * rnd(), p: rest ? 0.5 + 0.4 * rnd() : 0.03 + 0.07 * rnd(), a: 0.5 + 0.5 * rnd(), h: rnd() }; }
    const x = syll.t / syll.d; if (x < 1) { const e = Math.sin(Math.PI * Math.pow(x, 0.55)) * syll.a; voice.level = e; voice.low = e * (1 - 0.6 * syll.h); voice.mid = e * (0.5 + 0.4 * syll.h); voice.high = e * syll.h * 0.8; }
  }
  const drive = { amp: 0, kick: 1, tilt: 0.5, scatter: 0.2, stray: 0, rate: 0.5, cap: 2, hold: 0.8 };
  let settle = 1;
  function plan() {
    time += DT; since += DT; inState += DT;
    for (const k in w) w[k] += ((k === state ? 1 : 0) - w[k]) * (1 - Math.exp(-DT / 0.28));
    if (ext) Object.assign(voice, ext); else standIn();
    for (const k in now) now[k] += (voice[k] - now[k]) * (1 - Math.exp(-DT / (voice[k] > now[k] ? 0.025 : 0.11)));
    if (now.level < lastPeak) lastPeak = Math.max(now.level, lastPeak - DT * 2.5);
    const hit = now.level > lastPeak + 0.13; if (hit) lastPeak = now.level;
    const bright = Math.min(1, Math.max(0, 0.5 + 0.8 * (now.high + 0.4 * now.mid - 0.6 * now.low) / (0.15 + now.level)));
    blow *= Math.exp(-DT / 0.12); ring += (Math.min(1, now.level * 2.5) - ring) * (1 - Math.exp(-DT / (now.level * 2.5 > ring ? 0.05 : 0.6))); // the plate rings on after each sound
    if (state === 'speaking') {
      if (hit && since > 0.95) { since = 0; morph = 0.035; bow(7.4 + 3.4 * bright + 0.8 * rnd(), 3.1416 * rnd(), 6.283 * rnd(), 0.95); }
      if (hit) blow = Math.max(blow, 0.45 + 0.75 * now.level);
    } else if (state === 'listening') { // the voice itself pushes the pattern along: talk and it travels, stop and it waits; each word makes the grains jump
      if (hit) blow = Math.max(blow, 0.4 + 0.6 * now.level);
      travel += now.level * DT * 3.2; if (tick % 4 === 0 || inState < 0.02) { morph = 0.4; bow(8.6, -0.55, phase + travel, 0.8, inState > 0.02); }
    } else if (state === 'thinking') { // the stroke slides and swings slowly, so the dunes travel
      const t = inState; if (tick % 4 === 0 || t < 0.05) { morph = 0.35; bow(9.4, 0.38 + 0.5 * Math.sin(0.37 * t), phase + 1.7 * Math.sin(0.46 * t) + 0.8 * Math.sin(0.21 * t), 0.38, t > 0.05); }
    }
    else if (state === 'noise') { // noise is every note at once: no line stays still long enough for sand to gather
      if (tick % 16 === 0) { morph = 0.05; bow(4 + 6 * rnd(), 3.1416 * rnd(), 6.283 * rnd(), 0.95); }
    }
    const g = 1 - Math.exp(-DT / morph); for (const m of modes) { m.c += (m.tc - m.c) * g; m.s += (m.ts - m.s) * g; } K += (kTo - K) * g;
    // Coming to rest needs a last shake that dies away. Leaving rest must not set it off again.
    if (state === 'idle') settle = Math.exp(-inState / 1.1); else settle += (1 - settle) * (1 - Math.exp(-DT / 1.2));
    const I = w.idle, Li = w.listening, T = w.thinking, S = w.speaking, N = w.noise, lv = now.level;
    drive.amp = I * 7 * settle + Li * (0.5 + 7 * lv + 4.5 * blow) + T * 5 + S * (0.6 + 2.3 * ring + 2.2 * lv + 2.9 * blow) + N * 6.5;
    drive.kick = I * 0.9 + Li * 0.7 + T * 0.5 + S * 0.85 + N * 1.05;
    drive.tilt = I * 0.55 + Li * 0.8 + T * 0.9 + S * 0.95 + N * 0.42; drive.scatter = I * 0.5 + Li * 0.35 + T * 0.3 + S * 0.16 + N * 0.42;
    drive.hold = 0.80 - 0.16 * I * (1 - settle);
    drive.stray = I * 0.00006; drive.rate = I * 0.4 + Li * 0.35 + T * 0.55 + S * 0.6 + N * 0.34; drive.cap = I * 1.5 + Li * 2.7 + T * 2 + S * 2.7 + N * 1.6;
  }
  function gather() { // landed grains -> height map
    pass(P.drop, rawF, MAP); gl.bindVertexArray(none); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    bind(0, grains[cur].a, P.drop.u.uA); bind(1, grains[cur].b, P.drop.u.uB); gl.drawArrays(gl.POINTS, 0, SIDE * SIDE); gl.disable(gl.BLEND);
    pass(P.blur, tmpF, MAP); bind(0, raw, P.blur.u.uT); gl.uniform2f(P.blur.u.uD, 1, 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
    pass(P.blur, pileF, MAP); bind(0, tmp, P.blur.u.uT); gl.uniform2f(P.blur.u.uD, 0, 1); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  const slots = new Float32Array(SLOTS * 4);
  function step() {
    plan(); gl.bindVertexArray(none); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    const act = modes.map((m) => [m.c * m.c + m.s * m.s, m]).sort((a, b) => b[0] - a[0]).slice(0, SLOTS); act.forEach(([, m], i) => slots.set([m.row, m.n, m.c, m.s], i * 4));
    pass(P.field, fieldF, FIELD); bind(0, radial, P.field.u.uRadial); gl.uniform4fv(P.field.u.uMode, slots); gl.uniform1i(P.field.u.uCount, act.length); gl.drawArrays(gl.TRIANGLES, 0, 3);
    const u = P.move.u, from = grains[cur], to = grains[cur ^= 1];
    pass(P.move, to.f, SIDE); bind(0, from.a, u.uA); bind(1, from.b, u.uB); bind(2, pile, u.uPile); bind(3, field, u.uField);
    gl.uniform1f(u.uDt, DT); gl.uniform1ui(u.uTick, 100 + tick++); gl.uniform1f(u.uAmp, drive.amp); gl.uniform1f(u.uKick, drive.kick); gl.uniform1f(u.uK, K); gl.uniform1f(u.uTilt, drive.tilt); gl.uniform1f(u.uScatter, drive.scatter); gl.uniform1f(u.uStray, drive.stray); gl.uniform1f(u.uRate, drive.rate); gl.uniform1f(u.uCap, drive.cap); gl.uniform1f(u.uHold, drive.hold);
    gl.drawArrays(gl.TRIANGLES, 0, 3); gather();
  }
  let view = null;
  function sized(size) {
    const px = Math.max(size, 560); if (view?.px === px) return view; if (view) { gl.deleteTexture(view.t); gl.deleteFramebuffer(view.f); gl.deleteRenderbuffer(view.d); }
    const t = tex(gl.RGBA16F, px, px, { levels: Math.floor(Math.log2(px)) + 1 }), f = target(t), d = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, px, px); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
    return view = { px, t, f, d };
  }
  const cam = { el: 0.72, dist: 6.2, focal: 5.6, key: 2.5, aper: 0.34 };
  function render() {
    const size = Math.max(32, Math.round(canvas.clientWidth * dpr) || canvas.width); if (canvas.width !== size || canvas.height !== size) canvas.width = canvas.height = size;
    const v = sized(size), C = [Math.sin(cam.el), Math.cos(cam.el), cam.dist, cam.focal];
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(none);
    pass(P.light, lightF, MAP); bind(0, pile, P.light.u.uPile); gl.generateMipmap(gl.TEXTURE_2D); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, light); gl.generateMipmap(gl.TEXTURE_2D);
    pass(P.disc, v.f, v.px); gl.enable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, cam.dist + 1.2); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    bind(0, pile, P.disc.u.uPile); bind(1, light, P.disc.u.uLight); gl.uniform4fv(P.disc.u.uCam, C); gl.uniform1f(P.disc.u.uKey, cam.key); gl.bindVertexArray(disc.o); gl.drawElements(gl.TRIANGLES, disc.n, gl.UNSIGNED_INT, 0);
    pass(P.grain, v.f, v.px); const u = P.grain.u; grainNow = grainNow.map((x, i) => x + (grainTo[i] - x) * 0.09); gl.uniform3fv(u.uGrain, grainNow); bind(0, pile, u.uPile); bind(1, light, u.uLight); bind(2, grains[cur].a, u.uA); bind(3, grains[cur].b, u.uB); gl.uniform4fv(u.uCam, C); gl.uniform1f(u.uKey, cam.key); gl.uniform1f(u.uPx, v.px); gl.bindVertexArray(none); gl.drawArrays(gl.POINTS, 0, SIDE * SIDE);
    gl.disable(gl.DEPTH_TEST); pass(P.lens, null, size); bind(0, v.t, P.lens.u.uT); const lod = Math.log2(v.px / size); if (lod > -1) gl.generateMipmap(gl.TEXTURE_2D);
    gl.uniform1f(P.lens.u.uLod, lod); gl.uniform1f(P.lens.u.uPx, v.px); gl.uniform1f(P.lens.u.uFocus, cam.dist - 0.12); gl.uniform1f(P.lens.u.uAper, cam.aper); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  const advance = (s) => { for (let i = Math.round(s / DT); i > 0; i--) step(); render(); };
  let onScreen = true, held = false;
  let raf = 0, prev = 0, seen = true, io = null, dead = false; const calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  // Warming up takes many steps. Live, they are spread over frames so the page never freezes; `ready` says when the first real picture is up.
  let left = !manual && !calm ? 240 : 0, up; const ready = new Promise((ok) => { up = ok; });
  const warming = () => { if (left <= 0) return false; const t0 = performance.now(); for (let i = 0; i < 5 && left > 0 && performance.now() - t0 < 9; i++, left--) step(); if (left <= 0) { render(); up(); } return true; };
  const loop = (t) => { raf = 0; if (!seen || dead) return; if (warming()) { prev = t; raf = requestAnimationFrame(loop); return; } const n = Math.min(3, Math.floor((t - prev) / 1000 / DT + 0.25)); if (n > 0) { prev = n === 3 ? t : prev + n * DT * 1000; for (let i = 0; i < n; i++) step(); render(); } raf = requestAnimationFrame(loop); };
  const wake = () => { if (!raf && seen && !calm && !manual && !dead) { prev = performance.now(); raf = requestAnimationFrame(loop); } };
  const api = {
    cam, advance, render,
    setColors(v) { grainTo = grainOf(v); if (manual || calm) grainNow = grainTo.slice(); if (calm && !manual) render(); },
    ready,
    setState(s) {
      if (!(s in w)) throw RangeError('Unknown state: ' + s); if (s === state) return; state = s; inState = 0; lastPeak = 0; since = 9;
      if (s === 'idle') { morph = 0.25; bow(8.4 + rnd(), 0.25 + 0.5 * rnd(), phase, 0.42); } if (s === 'listening') { travel = 0; }
      if (calm && !manual) advance(3);
    },
    setAudio(a) { const c = (x) => Math.max(0, Math.min(1, x || 0)); ext = a == null ? null : typeof a === 'number' ? { level: c(a), low: c(a), mid: c(a) * 0.7, high: c(a) * 0.4 } : { level: c(a.level), low: c(a.low), mid: c(a.mid), high: c(a.high) }; },
    setPaused(v) { held = !!v; seen = onScreen && !held; wake(); },
    dispose() { dead = true; cancelAnimationFrame(raf); io?.disconnect(); gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
  gather(); inState = 0; bow(8.8, 0.42, 0.9, 0.42); for (const m of modes) { m.c = m.tc; m.s = m.ts; }
  if (left <= 0) { for (let i = 0; i < 240; i++) step(); render(); up(); }
  if (!manual) { io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; seen = onScreen && !held; wake(); }); io.observe(canvas); wake(); }
  return api;
}
