// Forma, MIT licence. https://github.com/bhanukowshik-cpu/forma-orbs
// Forma / Film. One soap bubble, 12 cm in radius, photographed on black.
//
// Shape      The wall is a sum of a bubble's surface-tension modes. The restoring force is the film's
//            two surfaces; the mass is the air that moves inside and outside, plus the film.
// Thickness  A field on the whole sphere. Thick film is heavy and sinks, thin film rises, so the
//            field stirs itself: vorticity made by weight, a stream function solved on the sphere,
//            the film carried by it. Elastic waves of thickness cross the wall when it is struck,
//            and film thins wherever the wall stretches.
// Light      Each camera ray is followed through the front wall and round the inside. Every meeting
//            with the wall reflects by thin-film interference, integrated over the visible spectrum.
//            The room is black apart from a few softboxes, which are only ever seen reflected.
//
// The sphere is stored as two stereographic discs side by side (front, back). The projection keeps
// angles, so the Laplacian there is the flat one times a scale.
const HEAD = `#version 300 es
precision highp float; precision highp sampler2D;
const float EXT=1.3;
vec3 toSphere(vec2 q,float s){float k=1./(1.+dot(q,q));return vec3(2.*q,s*(1.-dot(q,q)))*k;}
vec2 toMap(vec3 p){float s=p.z<0.?-1.:1.;vec2 q=p.xy/(1.+abs(p.z));
  return vec2((q.x/EXT*.5+.5)*.5+(s<0.?.5:0.),q.y/EXT*.5+.5);}
vec4 on(sampler2D t,vec3 p){return texture(t,toMap(p));}
vec4 smoothOn(sampler2D t,vec3 p){      // cubic B-spline: no grid shows in a reflection
  vec2 N=vec2(textureSize(t,0)),u=toMap(p)*N-.5,f=fract(u),i=u-f;
  vec2 w0=(1.-f)*(1.-f)*(1.-f)/6.,w1=(4.-6.*f*f+3.*f*f*f)/6.,w3=f*f*f/6.,w2=1.-w0-w1-w3;
  vec2 g0=w0+w1,g1=w2+w3,a=(i-.5+w1/g0)/N,b=(i+1.5+w3/g1)/N;
  return g0.y*(g0.x*texture(t,a)+g1.x*texture(t,vec2(b.x,a.y)))+g1.y*(g0.x*texture(t,vec2(a.x,b.y))+g1.x*texture(t,b));}
`;
const QUAD = `#version 300 es
void main(){gl_Position=vec4(vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.,0.,1.);}`;
const CHART = HEAD + `
vec2 q;float s,lam;vec3 P,E1,E2;       // this texel: disc coordinates, side, scale, place, tangents
void place(ivec2 N){vec2 c=gl_FragCoord.xy;float h=float(N.y);s=c.x<h?1.:-1.;
  q=(vec2(mod(c.x,h),c.y)/h*2.-1.)*EXT;lam=2./(1.+dot(q,q));P=toSphere(q,s);
  E1=vec3(1.-lam*q.x*q.x,-lam*q.x*q.y,-s*lam*q.x);E2=vec3(-lam*q.x*q.y,1.-lam*q.y*q.y,-s*lam*q.y);}
bool outside(){return dot(q,q)>1.21;}   // covered by the other disc
`;
const NOISE = `
vec3 hash(vec3 p){uvec3 v=uvec3(ivec3(p)+4096);v=v*1664525u+1013904223u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;v^=v>>16u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;return vec3(v>>8u)/8388608.-1.;}
float noise(vec3 p){vec3 i=floor(p),f=p-i,u=f*f*f*(f*(f*6.-15.)+10.);
  #define G(o) dot(hash(i+o),f-o)
  return mix(mix(mix(G(vec3(0,0,0)),G(vec3(1,0,0)),u.x),mix(G(vec3(0,1,0)),G(vec3(1,1,0)),u.x),u.y),
             mix(mix(G(vec3(0,0,1)),G(vec3(1,0,1)),u.x),mix(G(vec3(0,1,1)),G(vec3(1,1,1)),u.x),u.y),u.z);}
`;
// Film state. r: thickness in micrometres, g: vorticity.
const FLOW_FS = CHART + NOISE + `
uniform sampler2D uFilm,uPsi;uniform float uDt,uTime,uStart,uDraw,uSwirl,uStir,uThick;uniform vec3 uGyre[4];out vec4 o;
vec2 rest(vec3 p){                      // drained profile: nothing at the top, thick below (h ~ z/t)
  float z=clamp((1.-p.y)*.5,0.,1.);return vec2(uThick*(1.-exp(-pow(z/.40,1.5))),z);}
vec2 sharpOn(vec3 p){                   // Catmull-Rom, clamped: carries the film without blurring it
  ivec2 N=textureSize(uFilm,0);vec2 u=toMap(p)*vec2(N)-.5,f=fract(u);ivec2 i=ivec2(floor(u));
  vec4 wx=vec4(((-.5*f.x+1.)*f.x-.5)*f.x,(1.5*f.x-2.5)*f.x*f.x+1.,((-1.5*f.x+2.)*f.x+.5)*f.x,(.5*f.x-.5)*f.x*f.x);
  vec4 wy=vec4(((-.5*f.y+1.)*f.y-.5)*f.y,(1.5*f.y-2.5)*f.y*f.y+1.,((-1.5*f.y+2.)*f.y+.5)*f.y,(.5*f.y-.5)*f.y*f.y);
  vec2 r=vec2(0.),lo=vec2(1e3),hi=vec2(-1e3);
  for(int y=0;y<4;y++)for(int x=0;x<4;x++){vec2 v=texelFetch(uFilm,i+ivec2(x-1,y-1),0).rg;r+=v*wx[x]*wy[y];
    if(x>0&&x<3&&y>0&&y<3){lo=min(lo,v);hi=max(hi,v);}}
  return clamp(r,lo,hi);}
void main(){ivec2 N=textureSize(uFilm,0);place(N);
  if(uStart>.5){vec2 r=rest(normalize(P+.10*vec3(0.,noise(P*2.1+9.)+.4*noise(P*5.),0.)));o=vec4(r.x,0.,0.,1.);return;}
  if(outside()){o=on(uFilm,P);return;}
  ivec2 c=ivec2(gl_FragCoord.xy);float d=2.*EXT/float(N.y);
  #define PS(x,y) texture(uPsi,(gl_FragCoord.xy+vec2(x,y))/vec2(N)).r
  vec3 gp=(E1*(PS(1,0)-PS(-1,0))+E2*(PS(0,1)-PS(0,-1)))/(2.*d*lam);
  vec3 F=normalize(vec3(-.10,.02,1.)),u=cross(P,gp)+uDraw*(F-P*dot(F,P));
  vec3 Q=normalize(P-u*uDt);
  vec2 f=mix(sharpOn(Q),smoothOn(uFilm,Q).rg,vec2(.012,.14)); // the small smooth share is the viscosity
  #define T(x,y) texelFetch(uFilm,c+ivec2(x,y),0).rg
  vec2 l=T(-1,0),r=T(1,0),b=T(0,-1),t=T(0,1);
  vec3 gh=(E1*(r.x-l.x)+E2*(t.x-b.x))/(2.*d*lam);
  vec2 R=rest(P);
  // Weight: thick film sinks, thin film rises.
  f.g+=uDt*(-9.*dot(P,cross(gh,vec3(0.,1.,0.)))-.42*f.g);
  // Surface-tension stirring, and the broad push of thought: whole gyres, never a spin of the ball.
  f.g+=uDt*uStir*(noise(P*3.1+vec3(0.,-uTime*.09,uTime*.13))+1.5*noise(P*7.3+vec3(uTime*.12,0.,-uTime*.1)));
  float g=0.;for(int i=0;i<4;i++){float x=dot(P,uGyre[i]);g+=(i%2==0?1.:-1.)*(exp((x-1.)*4.2)-.1192);}
  f.g+=uDt*uSwirl*g;
  // Film is redrawn at the thick lower wall in patches 0.8 to 0.9 as thick, which then rise.
  float low=smoothstep(.30,.85,R.y),patch_=smoothstep(.05,.42,(noise(P*vec3(4.3,3.2,4.3)+vec3(uTime*.05,uTime*.11,3.))+.6*noise(P*vec3(11.,7.,11.)-vec3(0.,uTime*.2,0.))));
  f.r+=uDt*(R.x*(1.-.30*patch_*low)-f.r)*(mix(.05,.24,low)+uSwirl*(.05+.45*smoothstep(.62,.95,abs(P.y)))); // flow must be fed at crown and floor, or it mixes flat
  f.r+=uDt*(2.*uDraw*dot(F,P)*f.r*.55);
  o=vec4(max(f.r,.002),clamp(f.g,-30.,30.),0.,1.);}`;
const SOLVE_FS = CHART + `               // one Jacobi sweep of the stream function
uniform sampler2D uPsi,uFilm;uniform float uFirst;out vec4 o;
void main(){ivec2 N=textureSize(uPsi,0);place(N);vec2 M=vec2(2.*gl_FragCoord.y,0.);
  if(outside()){o=vec4(on(uPsi,P).r,0.,0.,1.);return;}
  vec2 h=1./vec2(N),v=gl_FragCoord.xy*h;float d=2.*EXT/float(N.y);
  float a=texture(uPsi,v+vec2(h.x,0.)).r+texture(uPsi,v-vec2(h.x,0.)).r+texture(uPsi,v+vec2(0.,h.y)).r+texture(uPsi,v-vec2(0.,h.y)).r;
  o=vec4((a-d*d*lam*lam*textureLod(uFilm,v,uFirst).g)*.25,0.,0.,1.);}`;
const COPY_FS = HEAD + `uniform sampler2D uA;uniform vec2 uSize;uniform float uGain;out vec4 o;void main(){o=texture(uA,gl_FragCoord.xy/uSize)*uGain;}`;
// Elastic wave of thickness. r: relative thickness change, g: its rate.
const WAVE_FS = CHART + `
uniform sampler2D uA;uniform float uDt;uniform vec4 uHit[2];uniform float uWide[2];out vec4 o;
void main(){ivec2 N=textureSize(uA,0);place(N);if(outside()){o=on(uA,P);return;}
  ivec2 c=ivec2(gl_FragCoord.xy);float d=2.*EXT/float(N.y);
  #define T(x,y) texelFetch(uA,c+ivec2(x,y),0).rg
  vec2 m=T(0,0),lap=(T(1,0)+T(-1,0)+T(0,1)+T(0,-1)-4.*m)/(d*d*lam*lam);
  float f=0.;for(int i=0;i<2;i++){float x=(1.-dot(P,uHit[i].xyz))/uWide[i];f+=uHit[i].w*(1.-x)*exp(-x);}
  m.g+=uDt*(.62*lap.r+.006*lap.g-1.5*m.g-.5*m.r+f);m.r+=uDt*m.g;o=vec4(m,0.,1.);}`;
const MODES_N = 13;
const SHAPE_FS = CHART + `               // xyz: slope of the wall, w: how far it stands out
uniform vec4 uM[${MODES_N}];uniform int uL[${MODES_N}];uniform ivec2 uN;out vec4 o;
void main(){place(uN);o=vec4(0.);
  for(int i=0;i<${MODES_N};i++){float x=dot(P,uM[i].xyz),a=1.,b=x,da=0.,db=1.;
    for(int l=2;l<=uL[i];l++){float L=float(l),c=((2.*L-1.)*x*b-(L-1.)*a)/L,dc=da+(2.*L-1.)*b;a=b;b=c;da=db;db=dc;}
    o+=uM[i].w*vec4(db*(uM[i].xyz-x*P),b);}}`;
// Reflectance of a water film in air against optical path (x) and angle (y), as linear RGB.
const TABLE_FS = `#version 300 es
precision highp float;out vec4 o;
float g(float x,float m,float a,float b){float t=(x-m)/(x<m?a:b);return exp(-.5*t*t);}
vec3 xyz(float w){return vec3(1.056*g(w,599.8,37.9,31.)+.362*g(w,442.,16.,26.7)-.065*g(w,501.1,20.4,26.2),
  .821*g(w,568.8,46.9,40.5)+.286*g(w,530.9,16.3,31.1),1.217*g(w,437.,11.8,36.)+.681*g(w,459.,26.,13.8));}
void main(){float path=(gl_FragCoord.x-.5)/1024.*2000.,c=pow((gl_FragCoord.y-.5)/95.,2.);
  float ct=sqrt(1.-(1.-c*c)/(1.333*1.333));vec2 r=vec2((c-1.333*ct)/(c+1.333*ct),(1.333*c-ct)/(1.333*c+ct));vec2 R=r*r;
  vec3 a=vec3(0.),w=vec3(0.);
  for(int i=0;i<96;i++){float l=385.+3.4*float(i),q=sin(3.14159265*path/l);vec3 s=xyz(l);
    vec2 F=4.*R*q*q/((1.-R)*(1.-R)+4.*R*q*q+1e-9);a+=s*.5*(F.x+F.y);w+=s;}
  a/=w;                                  // equal-energy white maps to white
  const mat3 M=mat3(2.6896,-1.0221,.0612,-1.2759,1.9783,-.2239,-.4138,.0438,1.1627);
  vec3 k=M*a;float y=a.y,m=min(k.r,min(k.g,k.b));if(m<0.)k=mix(vec3(y),k,y/(y-m)); // back inside the screen's colours
  o=vec4(max(k,0.),1.);}`;
const VIEW_FS = HEAD + `
uniform sampler2D uFilm,uShape,uWave,uTable;uniform vec2 uRes;out vec4 o;
const float CAM=5.6,FIT=1.17;
struct Lamp{vec3 c,u,v;float w,h,soft,power;};
float lamp(vec3 p,vec3 d,vec3 c,vec3 u,vec3 v,vec2 half_,float soft,float fall){ // softbox at a real place in the room
  vec3 n=cross(u,v);float k=dot(d,n);float t=dot(c-p,n)/k;if(t<=0.)return 0.;
  vec3 e=p+d*t-c;vec2 a=vec2(dot(e,u),dot(e,v))/half_;vec2 b=abs(a);
  b*=b*b;float m=smoothstep(1.+soft,1.-soft,pow(dot(b,b),1./6.));
  return m*mix(1.,exp(-dot(a*vec2(.9,.8),a*vec2(.9,.8))),fall)*smoothstep(0.,.12,abs(k));}
vec3 room(vec3 p,vec3 d){vec3 c=vec3(0.);
  c+=vec3(1.,.985,.96)*12.*lamp(p,d,vec3(-3.1,1.1,1.2),vec3(.36,0.,.933),vec3(0.,1.,0.),vec2(1.15,3.3),.12,.9);
  c+=vec3(.95,.975,1.)*9.5*lamp(p,d,vec3(3.4,.3,-1.5),vec3(-.45,0.,.893),vec3(0.,1.,0.),vec2(.40,3.2),.16,.85);
  c+=vec3(1.)*4.2*lamp(p,d,vec3(.2,4.,-1.6),vec3(1.,0.,0.),vec3(0.,.35,.937),vec2(2.6,.55),.35,.7);
  float z=(-4.5-p.z)/d.z;if(z>0.){vec2 b=(p+d*z).xy;float q=length(b*vec2(1.,.9)-vec2(0.,.5));   // backdrop, lit outside the frame
    c+=vec3(.93,.965,1.)*(.40+.30*clamp((b.y-b.x*.6)/3.,-1.,1.))*smoothstep(1.2,2.6,q)*exp(-max(q-2.2,0.)*.75);}
  return c;}
float reach(vec3 a,vec3 d,float side){   // distance along the ray to the moving wall
  float b=dot(a,d),R=1.,t=-b,q=dot(a,a)-b*b;
  for(int i=0;i<3;i++){R=1.+on(uShape,normalize(a+d*t)).w;float k=R*R-q;if(k<0.){if(i==2)return -1.;t=-b;continue;}t=-b+side*sqrt(k);}
  return t;}
vec3 wall(vec3 p,vec3 d,bool fine,out vec3 n){
  vec3 e=normalize(p);vec4 s=smoothOn(uShape,e);n=normalize(e-s.xyz/(1.+s.w));
  float c=clamp(abs(dot(n,d)),0.,1.),h=(fine?smoothOn(uFilm,e):on(uFilm,e)).r*1000.;
  h*=max(.1,1.+(fine?smoothOn(uWave,e):on(uWave,e)).r)*exp(-2.*s.w);
  float path=2.*sqrt(1.7769-1.+c*c)*h;
  return texture(uTable,vec2((path/2000.*1023.+.5)/1024.,(sqrt(c)*95.+.5)/96.)).rgb;}
vec3 look(vec2 xy){
  vec3 a=vec3(0.,0.,CAM),d=normalize(vec3(xy*FIT,-sqrt(CAM*CAM-1.)));
  float t=reach(a,d,-1.);if(t<0.)return vec3(0.);
  vec3 p=a+d*t,n,R=wall(p,d,true,n),c=R*room(p,reflect(d,n)),T=1.-R;
  p+=d*.002;
  for(int k=0;k<6;k++){
    float s=reach(p,d,1.);if(s<=0.)break;p+=d*s;R=wall(p,d,k==0,n);
    if(k>0)c+=T*(1.-R)*room(p,d);        // straight out: only after a turn, the lamps behind stay out of frame
    T*=R;if(max(T.r,max(T.g,T.b))<.000002)break;
    d=reflect(d,n);p-=normalize(p)*.0008;}
  return c;}
void main(){
  vec2 x=(gl_FragCoord.xy*2.-uRes)/uRes.y;float r=length(x)*FIT,e=2./uRes.y;
  vec3 c=vec3(0.);if(r>1.16){o=vec4(0.,0.,0.,1.);return;}
  int n=uRes.y<240.?16:r>.86?10:2;                       // the rim is a hair wide, so it gets more rays
  for(int i=0;i<n;i++){float f=(float(i)+.5)/float(n);c+=look(x+e*1.45*(vec2(f,fract(float(i)*.6180+.35))-.5));}
  c/=float(n);c=max(mix(vec3(dot(c,vec3(.3,.6,.1))),c,.52),0.);   // a print, not a screen
  float m=max(c.r,max(c.g,c.b));c*=(1.+m*.16)/(1.+m);          // film shoulder
  c=mix(vec3(dot(c,vec3(.3,.6,.1))),c,1.-.35*smoothstep(.45,1.,m/(1.+m)*1.2));
  c=pow(max(c,0.),vec3(1./2.2));
  c+=(fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))-.5)/255.;
  o=vec4(c,1.);}`;

// ---- a 12 cm bubble's own modes --------------------------------------------------------------
const norm = (a) => { const l = Math.hypot(...a); return a.map((x) => x / l); };
function makeModes() {
  const radius = 0.12, tension = 2 * 0.025, air = 1.2, skin = 1000 * 0.6e-6;
  const spec = [[2, 0, 1, 0], [2, 1, .15, .3], [2, 1, 1, .2], [2, -1, 1, .4], [3, 0.2, 1, 0], [3, 1, -.3, .3], [3, -.8, -.7, .3], [4, .3, 1, .5], [4, 1, .2, -.2],
    [5, .8, .8, .5], [7, -.14, .06, 1], [9, .12, -.12, 1], [12, -.05, -.05, 1]];
  return spec.map(([l, ...ax]) => {
    const mass = air * radius * (1 / l + 1 / (l + 1)) + skin;
    return { l, ax: norm(ax), a: 0, v: 0, n: 0, d: 0.9 + 0.16 * l, w: Math.sqrt(tension * (l - 1) * (l + 2) / (radius * radius * mass)) };
  });
}

// A soap film has no pigment: its colour is its thickness (in micrometres at the foot of the bubble).
export const FILM_PRESETS = { spectrum: 0.345, champagne: 0.22, silver: 0.13, rose: 0.27 };
const thickOf = (v) => { const t = v in FILM_PRESETS ? FILM_PRESETS[v] : +v; if (!(t >= 0.05 && t <= 0.8)) throw new Error('Film: colors is a thickness from 0.05 to 0.8, or one of ' + Object.keys(FILM_PRESETS)); return t; };

export function createFilm(canvas, { colors = 'spectrum', theme = 'dark', seed = 7, dpr = Math.min(2, globalThis.devicePixelRatio || 1), manual = false } = {}) {
  let thick = thickOf(colors);
  dpr = Math.min(2, dpr);
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: manual });
  if (!gl || !gl.getExtension('EXT_color_buffer_float')) throw Error('Film needs WebGL2 with float targets');
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o)); return o; };
  const vs = sh(gl.VERTEX_SHADER, QUAD);
  const prog = (f) => { const p = gl.createProgram(); gl.attachShader(p, vs); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p)); const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n.replace('[0]', '')] = gl.getUniformLocation(p, n); } return { p, u }; };
  const P = { flow: prog(FLOW_FS), solve: prog(SOLVE_FS), copy: prog(COPY_FS), wave: prog(WAVE_FS), shape: prog(SHAPE_FS), table: prog(TABLE_FS), view: prog(VIEW_FS) };
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  const target = (w, h, fmt, levels = 1) => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, levels, fmt, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_NEAREST : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); return { t, f, w, h };
  };
  const pair = (...a) => ({ a: target(...a), b: target(...a), swap() { [this.a, this.b] = [this.b, this.a]; } });
  const N = 384, LV = 5, film = pair(2 * N, N, gl.RGBA16F, LV), wave = pair(192, 96, gl.RGBA16F), shape = target(320, 160, gl.RGBA16F), table = target(1024, 96, gl.RGBA16F);
  const psi = Array.from({ length: LV }, (_, i) => pair(2 * N >> i, N >> i, gl.R16F));
  const use = (q, out, tex = {}) => {
    gl.useProgram(q.p); let i = 0;
    for (const k in tex) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tex[k].t); gl.uniform1i(q.u[k], i++); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, out ? out.f : null); gl.viewport(0, 0, out ? out.w : canvas.width, out ? out.h : canvas.height);
  };
  const draw = () => gl.drawArrays(gl.TRIANGLES, 0, 3);

  let rs = seed >>> 0; const rnd = () => { rs = (rs + 0x6D2B79F5) | 0; let t = Math.imul(rs ^ rs >>> 15, 1 | rs); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(6.28318 * rnd());
  const modes = makeModes(), w = { idle: 1, listening: 0, thinking: 0, speaking: 0 }, DT = 1 / 60;
  const env = { level: 0, low: 0, mid: 0, high: 0 }, hits = [{ p: [0, 0, 1], f: 0, w: .1 }, { p: [0, 0, 1], f: 0, w: .1 }];
  let state = 'idle', time = seed * 3.7 % 50, ext = null, slow = 0, last = 0, since = 1, count = 0, next = 0, want = { level: 0, low: 0, mid: 0, high: 0 };

  function voice() { // a stand-in for speech when no audio is connected: syllables with pauses
    if (ext) return ext;
    if (state !== 'speaking' && state !== 'listening') return { level: 0, low: 0, mid: 0, high: 0 };
    if (time > next) {
      const gap = want.level > 0 && rnd() < 0.75 ? 1 : 0, long = rnd() < 0.18, l = gap ? 0 : 0.5 + 0.5 * rnd();
      want = { level: l, low: l * (0.6 + 0.4 * rnd()), mid: l * rnd(), high: l * rnd() * 0.8 }; next = time + (gap ? (long ? 0.45 : 0.08) : 0.12 + 0.14 * rnd());
    }
    return want;
  }
  function stepShape() {
    const v = voice(); for (const k in env) env[k] += ((v[k] ?? v.level ?? 0) - env[k]) * (1 - Math.exp(-DT / ((v[k] ?? 0) > env[k] ? 0.035 : 0.13)));
    slow += (env.level - slow) * (1 - Math.exp(-DT / 0.35)); since += DT;
    const hit = env.level > last + 0.14 && since > 0.13; if (hit || env.level < last) last = env.level; if (hit) since = 0;
    const L = w.listening, S = w.speaking;
    if (hit && S > 0.3) { // a syllable strikes the wall: it rings, and a band of thickness leaves the spot
      count++; const p = env.level * S, h = hits[count & 1], a = rnd() * 6.28318, r = 0.35 + 0.4 * rnd();
      h.p = norm([Math.cos(a) * r, Math.sin(a) * r * 0.8 - 0.1, 1]); h.w = 0.03 + 0.05 * rnd(); h.f = 26 * p;
      for (const q of modes) if (q.l < 6) q.v += q.w * p * (q.l === 2 ? 0.046 : q.l === 3 ? 0.021 : 0.007) * (rnd() < 0.5 ? -1 : 1) * (0.75 + 0.45 * rnd());
    }
    for (const h of hits) h.f *= Math.exp(-DT / 0.07);
    modes.forEach((q, i) => {
      q.n += -q.n * DT * 1.1 + gauss() * Math.sqrt(2.2 * DT);            // moving air in the room
      let still = q.n * 0.0055 / (q.l - 1) ** 1.2;
      if (i === 0) still += L * (0.012 + 0.05 * slow);                    // attentive: drawn up, narrower
      if (i === 1) still -= L * (0.004 + 0.03 * slow);
      // The voice is broadband pressure on the front wall; each short mode picks out its own pitch.
      const press = q.l > 6 ? (L + S * 0.4) * (i === 10 ? env.low : i === 11 ? env.mid : env.high) * 0.016 / (q.l - 3) : 0; // faint: at 11 Hz and up, anything more makes the reflections flutter
      const push = press ? press * q.w * 2 * Math.sqrt(q.d * DT) * gauss() : 0;
      const y = q.a - still, wd = Math.sqrt(q.w * q.w - q.d * q.d), e = Math.exp(-q.d * DT), c = Math.cos(wd * DT), s = Math.sin(wd * DT), v0 = q.v + push;
      q.a = still + e * (y * c + (v0 + q.d * y) / wd * s); q.v = e * (v0 * c - (q.w * q.w * y + q.d * v0) / wd * s);
    });
  }
  function stream() { // stream function, coarse to fine
    gl.bindTexture(gl.TEXTURE_2D, film.a.t); gl.generateMipmap(gl.TEXTURE_2D);
    for (let i = LV - 1; i >= 0; i--) {
      const q = psi[i]; if (i < LV - 1) { use(P.copy, q.a, { uA: psi[i + 1].a }); gl.uniform2f(P.copy.u.uSize, q.a.w, q.a.h); gl.uniform1f(P.copy.u.uGain, 1); draw(); }
      for (let k = i === LV - 1 ? 14 : i ? 5 : 3; k > 0; k--) { use(P.solve, q.b, { uPsi: q.a, uFilm: film.a }); gl.uniform1f(P.solve.u.uFirst, i); draw(); q.swap(); }
    }
  }
  const gyre = () => { const t = time * 0.11, o = []; for (let i = 0; i < 4; i++) { const a = i * 1.5708 + 0.6 + 0.35 * Math.sin(t + i * 2.1), z = i % 2 ? 0.75 : 0.45; o.push(...norm([Math.cos(a), Math.sin(a) + 0.2 * Math.sin(t * 0.7 + i), z * (i === 2 ? -1 : 1)])); } return o; };
  function flow(start) {
    const u = P.flow.u; use(P.flow, film.b, { uFilm: film.a, uPsi: psi[0].a });
    gl.uniform1f(u.uDt, DT); gl.uniform1f(u.uTime, time); gl.uniform1f(u.uStart, start); gl.uniform1f(u.uThick, thick);
    gl.uniform1f(u.uDraw, w.listening * (0.02 + 0.13 * slow)); gl.uniform1f(u.uSwirl, 2.1 * w.thinking); gl.uniform1f(u.uStir, 1.6 + 1.2 * w.speaking + 0.8 * w.thinking); gl.uniform3fv(u.uGyre, gyre()); draw(); film.swap();
  }
  function step() {
    time += DT; for (const k in w) w[k] += ((k === state ? 1 : 0) - w[k]) * (1 - Math.exp(-DT / 0.4));
    stepShape(); stream(); flow(0);
    for (let i = 0; i < 2; i++) { const u = P.wave.u; use(P.wave, wave.b, { uA: wave.a }); gl.uniform1f(u.uDt, DT / 2); gl.uniform4fv(u.uHit, hits.flatMap((h) => [...h.p, h.f])); gl.uniform1fv(u.uWide, hits.map((h) => h.w)); draw(); wave.swap(); }
  }
  function render() {
    const size = Math.max(32, Math.round(canvas.clientWidth * dpr) || canvas.width); if (canvas.width !== size || canvas.height !== size) canvas.width = canvas.height = size;
    use(P.shape, shape); gl.uniform4fv(P.shape.u.uM, modes.flatMap((q) => [...q.ax, q.a])); gl.uniform1iv(P.shape.u.uL, modes.map((q) => q.l)); gl.uniform2i(P.shape.u.uN, shape.w, shape.h); draw();
    use(P.view, null, { uFilm: film.a, uShape: shape, uWave: wave.a, uTable: table }); gl.uniform2f(P.view.u.uRes, size, size); draw();
  }
  const advance = (seconds) => { for (let i = Math.round(seconds / DT); i > 0; i--) step(); render(); };
  let onScreen = true, held = false;
  let raf = 0, prev = 0, seen = true, dead = false, io = null; const calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  // Warming up takes many steps. Live, they are spread over frames so the page never freezes; `ready` says when the first real picture is up.
  let left = !manual && !calm ? 360 : 0, up; const ready = new Promise((ok) => { up = ok; });
  const warming = () => { if (left <= 0) return false; const t0 = performance.now(); for (let i = 0; i < 5 && left > 0 && performance.now() - t0 < 9; i++, left--) step(); if (left <= 0) { render(); up(); } return true; };
  const loop = (now) => { raf = 0; if (!seen || dead || document.hidden) return; if (warming()) { prev = now; raf = requestAnimationFrame(loop); return; } const n = Math.min(3, Math.round((now - prev) / 1000 / DT)); if (n > 0) { prev = n === 3 ? now : prev + n * DT * 1000; for (let i = 0; i < n; i++) step(); render(); } raf = requestAnimationFrame(loop); };
  const wake = () => { if (!raf && seen && !dead && !calm && !manual && !document.hidden) { prev = performance.now(); raf = requestAnimationFrame(loop); } };
  const api = {
    advance, render, modes, gl,
    setColors(v) { thick = thickOf(v); if (calm && !manual) advance(4); },
    ready,
    setState(s) { if (!(s in w)) throw RangeError('Unknown state: ' + s); state = s; if (calm && !manual) advance(2); },
    setAudio(a) { ext = a == null ? null : typeof a === 'number' ? { level: a, low: a, mid: a, high: a } : a; },
    setPaused(v) { held = !!v; seen = onScreen && !held; wake(); },
    dispose() { dead = true; cancelAnimationFrame(raf); io?.disconnect(); document.removeEventListener('visibilitychange', wake); gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
  use(P.table, table); draw(); flow(1);
  if (left <= 0) { for (let i = 0; i < 360; i++) step(); render(); up(); }
  if (!manual) { io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; seen = onScreen && !held; wake(); }); io.observe(canvas); document.addEventListener('visibilitychange', wake); wake(); }
  return api;
}
