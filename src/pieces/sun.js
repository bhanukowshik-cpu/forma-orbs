// Forma, MIT licence. https://github.com/bhanukowshik-cpu/forma-orbs
// Solar: one magnetic model of a star, seen two ways (Sun, Corona).
// Hot plasma is tied to the magnetic field, so it can only glow along field lines. Each frame a few moving
// charges under the surface set the field, the GPU traces thousands of field lines through it, and every line adds
// a trace of light far too faint to see alone. Loops, fans and streamers are what those lines add up to.

const Q = 24, K = 64, BATCH = 4, LW = 128;       // charges, points along a line, points per pass, lines per row

const NOISE = `
uint hu(uint x){x^=x>>16;x*=0x7feb352dU;x^=x>>15;x*=0x846ca68bU;x^=x>>16;return x;}
float h1(uint x){return float(hu(x)>>8)/16777216.;}
uniform highp sampler3D uN;                      // smooth random turbulence, made once
float vn(vec3 p){return texture(uN,p/16.).r;}
vec3 vn3(vec3 p){return texture(uN,p/16.).rgb-.5;}`;

// Which part of the surface a line grows from. Lines belong to a charge, so they travel with it.
const SEED = `
uniform vec4 uQ[${Q}];uniform vec4 uQb[${Q}];   // xyz place, w charge | x twist, y warmth, z spread, w identity
uniform float uTime,uView;uniform int uCount;
struct Seed{vec3 p;float gain,kind;vec3 fam;};
Seed seed(int id){Seed s;uint u=uint(id)*7919U+13U;float a=h1(u),b=h1(u+1U),c=h1(u+2U),d=h1(u+3U);
  float quiet=uView<.5?.16:.8;
  if(a<quiet){                                  // the quiet surface: lines everywhere
    float z=1.-2.*b,f=6.28318*c;vec3 p=vec3(sqrt(1.-z*z)*vec2(cos(f),sin(f)),z);if(uView>.5)p.z*=.42;
    s.p=normalize(p);s.gain=uView<.5?.13:1.;s.kind=0.;s.fam=s.p*7.;return s;}
  int k=min(int(d*${Q}.),${Q - 1});vec3 n=normalize(uQ[k].xyz),t=normalize(cross(n,vec3(.31,.87,.23))),w=cross(n,t);
  float r=uQb[k].z*sqrt(-log(1.-b*.985)),f=6.28318*c;vec2 o=r*vec2(cos(f),sin(f));
  s.p=normalize(n+t*o.x+w*o.y);s.gain=uQb[k].y*(uView<.5?1.:.8);s.kind=h1(u+4U)<.36?1.:0.;
  s.fam=vec3(o/uQb[k].z*2.6,uQb[k].w*9.7);return s;}`;

const FIELD = `
vec3 field(vec3 p){vec3 B=vec3(0.);
  for(int i=0;i<${Q};i++){vec3 d=p-uQ[i].xyz;float r2=dot(d,d)+.0006,k=uQ[i].w/(r2*sqrt(r2));
    B+=k*d;B+=abs(k)*uQb[i].x*(.09/(.09+r2))*cross(normalize(uQ[i].xyz),d);}      // each charge, and the current twisted through it
  return B;}`;

const TRACE = `#version 300 es
precision highp float;precision highp int;precision highp sampler2DArray;
layout(location=0) out vec4 o0;layout(location=1) out vec4 o1;layout(location=2) out vec4 o2;layout(location=3) out vec4 o3;
uniform sampler2DArray uPrev;uniform int uBatch,uLast;uniform float uOpen;
${NOISE}${SEED}${FIELD}
vec3 dirAt(vec3 p,float sgn,float wild){float r=length(p);vec3 n=p/r,B=field(p);
  float up=smoothstep(uView<.5?1.25:1.1,uView<.5?1.9:1.6,r)*uOpen;vec3 b=normalize(B);          // the wind pulls high field straight out
  b=normalize(mix(b,n*sign(dot(B,n)+1e-6),up));
  b+=(vn3(p*3.1+vec3(0.,0.,uTime*.05))*.35+vn3(p*9.+vec3(uTime*.12))*.22*smoothstep(0.,.2,r-1.))*(uView<.5?1.+wild*1.1:.55);
  return normalize(b)*sgn;}
void main(){ivec2 c=ivec2(gl_FragCoord.xy);int id=c.y*${LW}+c.x;Seed s=seed(id);vec4 q;float sgn;
  sgn=sign(dot(field(s.p*1.004),s.p));vec4 O[4];int k0=0;
  if(uBatch==0){q=vec4(s.p,0.);O[0]=q;k0=1;}else q=texelFetch(uPrev,ivec3(c,uLast),0);
  for(int k=k0;k<4;k++){
    if(q.w>=0.){float h=max(length(q.xyz)-1.,0.),ds=clamp(.17*(h+.045),.007,.085);
      vec3 d0=dirAt(q.xyz,sgn,s.kind),d1=dirAt(q.xyz+.5*ds*d0,sgn,s.kind),n=q.xyz+ds*d1;float r=length(n);
      if(dot(d0,d1)<.3){q.w=-(q.w+1e-4);O[k]=q;continue;}                // a null point: the line has nowhere to go
      if(r<1.){float r0=length(q.xyz);n=mix(q.xyz,n,clamp((r0-1.)/max(r0-r,1e-5),0.,1.));q=vec4(n,-(q.w+ds));}
      else if(r>2.6)q=vec4(n,-(q.w+ds));else q=vec4(n,q.w+ds);}
    O[k]=q;}
  o0=O[0];o1=O[1];o2=O[2];o3=O[3];}`;

// Once per point: the voice's eruptions and the turbulence act on the traced lines. Once per line: how bright it is.
const AT = `uniform sampler2DArray uA,uB;
vec4 at(int id,int k){int b=k/4;ivec3 c=ivec3(id%${LW},id/${LW},(b/2)*4+k%4);return b%2==0?texelFetch(uA,c,0):texelFetch(uB,c,0);}`;
const HEAD = `#version 300 es
precision highp float;precision highp int;precision highp sampler2DArray;`;
const LIFT = `${HEAD}
layout(location=0) out vec4 o0;layout(location=1) out vec4 o1;layout(location=2) out vec4 o2;layout(location=3) out vec4 o3;
uniform int uBatch;uniform vec4 uE[6];uniform float uEw[6],uEase;uniform sampler2DArray uWas;
${NOISE}${SEED}${AT}
vec3 lift(vec3 p,float cool){float r=length(p);vec3 n=p/r;float h=r-1.;       // an eruption stretches its whole region outward, feet held
  for(int i=0;i<6;i++){float g=exp(-(1.-dot(n,uE[i].xyz))/uEw[i]);h*=1.+uE[i].w*g*smoothstep(0.,uView<.5?.12:.05,h);}
  float top=uView<.5?.6:.75;h=top*(1.-exp(-h/top));p=n*(1.+h);                                  // gravity turns it back: nothing leaves for good
  p+=vn3(p*1.7+vec3(0.,uTime*.16,0.))*.22*h;
  if(cool>.5){vec3 q=p*4.2-n*uTime*.35;p+=(vn3(q*.7)*.5+vn3(q*1.6+vec3(uTime*.4))*.08)*h*smoothstep(.0,.25,h);}   // heavy plasma on light plasma: it billows
  return p;}
// Plasma has weight. When the field reconnects, a line swings over to its new place instead of being there at once.
vec4 go(ivec2 c,int id,int k,float cool){vec4 q=at(id,k),o=texelFetch(uWas,ivec3(c,k),0);float h=max(length(q.xyz)-1.,0.);vec3 p=lift(q.xyz,cool);
  if(uEase>.999)return vec4(p,h);vec3 m=mix(o.xyz,p,uEase);float r=mix(length(o.xyz),length(p),uEase);return vec4(m*(r/max(length(m),1e-3)),mix(o.w,h,uEase));}
void main(){ivec2 c=ivec2(gl_FragCoord.xy);int id=c.y*${LW}+c.x,k=uBatch*4;float s=seed(id).kind;
  o0=go(c,id,k,s);o1=go(c,id,k+1,s);o2=go(c,id,k+2,s);o3=go(c,id,k+3,s);}`;

const META = `${HEAD}
out vec4 o;uniform sampler2D uOld;uniform float uEase;uniform vec4 uE[6];uniform float uEw[6],uDt;uniform sampler2DArray uNow,uWas;
${NOISE}${SEED}${AT}
void main(){ivec2 c=ivec2(gl_FragCoord.xy);int id=c.y*${LW}+c.x;Seed s=seed(id);
  float j=h1(uint(id)*31U+5U),fam=vn(s.fam+vec3(0.,0.,uTime*.05)),fine=vn(s.fam*3.3+vec3(5.,uTime*.09,0.));
  // Heating comes in bursts, shared by neighbours: a few families glow, most stay dark.
  float load=exp(8.*(fam-.6)+2.2*(fine-.5))*(.6+.8*j);
  if(uView>.5){float wide=vn(s.p*1.5+vec3(uTime*.02,3.,0.))*.6+vn(s.p*3.4+vec3(7.,0.,uTime*.03))*.4;
    load=exp(2.4*(fam-.5)+1.6*(fine-.5))*(.5+j)*.5*(.1+2.3*smoothstep(.32,.68,wide));}             // scattered sunlight shows all of it, not only the hot part
  // Long loops hold thinner plasma than short ones; a line that never comes back within reach stays dark.
  vec4 end=at(id,63);float len=abs(end.w),closed=end.w<0.&&length(end.xyz)<1.5?1.:0.;
  load*=(uView<.5?mix(.3/(1.+len),1./(1.+pow(len/.95,1.8)),closed):1.);if(end.w>0.)load*=smoothstep(1.35,1.9,length(end.xyz));
  if(s.kind>.5){float up=0.;for(int i=0;i<6;i++)up+=uE[i].w*exp(-(1.-dot(s.p,uE[i].xyz))/(uEw[i]*1.6));   // cool plasma, thrown up with the eruption
    load=(end.w<0.&&len<2.2?1.:.0)*exp(4.*(fam-.5)+2.*(fine-.5))*(.1+4.*min(up*up,1.5))*smoothstep(1.5,.8,len)*(uView<.5?smoothstep(1.06,1.01,length(end.xyz)):1.);   // a loop that never lands would hang in the air with a cut end
    if(uView>.5&&s.kind>.5)load=(end.w<0.?1.:0.)*exp(5.*(fam-.5))*.55*(1.+min(up,1.6));}
  float rise=0.;for(int i=0;i<6;i++)rise+=uE[i].w*exp(-(1.-dot(s.p,uE[i].xyz))/(uEw[i]*1.6));
  // A line torn loose from its place is dark until it has settled in the new one.
  float v=0.;for(int k=7;k<64;k+=8)v=max(v,length(texelFetch(uNow,ivec3(c,k),0).xyz-texelFetch(uWas,ivec3(c,k),0).xyz)/uDt);float torn=1./(1.+pow(v/1.3,4.));
  o=vec4(min(1.,.1+torn)*mix(texelFetch(uOld,c,0).x,torn*min(load*s.gain,60.),1.-pow(1.-uEase,1.-.55*s.kind)),s.kind,j,min(rise,2.));}`;

const LINE_VS = `${HEAD}
precision highp sampler2D;
uniform sampler2DArray uP;uniform sampler2D uM;uniform float uR,uPix,uWide,uSoft;
out vec3 vP;out float vX,vH,vI;flat out vec2 vK;
void main(){int kk=gl_VertexID>>1,k=kk>>1;float side=float(gl_VertexID&1)*2.-1.;ivec2 c=ivec2(gl_InstanceID%${LW},gl_InstanceID/${LW});
  vec4 m=texelFetch(uM,c,0);vK=m.yw;vX=side;vP=vec3(0.);vH=vI=0.;gl_Position=vec4(0.,0.,0.,1.);if(m.x<.0004)return;   // dark lines cost nothing
  vec4 q=texelFetch(uP,ivec3(c,k),0),q1=texelFetch(uP,ivec3(c,min(k+1,${K - 1})),0);vec3 a=texelFetch(uP,ivec3(c,max(k-1,0)),0).xyz,b=q1.xyz,p=q.xyz;
  if((kk&1)==1){vec3 d=texelFetch(uP,ivec3(c,min(k+2,${K - 1})),0).xyz;vec3 mid=(9.*(p+b)-a-d)/16.,t=(27.*(b-p)+a-d)/24.;p=mid;a=mid-t*.5;b=mid+t*.5;q=.5*(q+q1);}   // a curve through four points
  vec2 t=b.xy-a.xy;float l=length(t),L=length(b-a);vec2 n=l>1e-6?vec2(-t.y,t.x)/l:vec2(0.);
  float w0=uWide+uSoft*m.z,span=(kk&1)==1?2.*l:l,w=w0*(1.+m.y*2.6*smoothstep(w0*.5,w0*9.,span)),px=l>1e-6?max(w,1.15*uPix):0.;
  vec3 u1=p-a,u2=b-p;float bend=dot(u1,u2)/max(length(u1)*length(u2),1e-9);   // a kink is a flaw in the tracing, not plasma
  vH=mix(length(p)-1.,q.w,.6);vP=p;       // thrown up, it keeps most of the light it had below
  float ds=clamp(.17*(q.w+.045),.007,.085),thin=min(1.,4.5*ds/max(L,1e-6));  // squeezed together it gets no brighter, stretched out it thins and goes dark
  vI=l>1e-6?m.x/(1.+m.y*1.9)*(w/px)*min(L/l,2.)*min(1.,L/ds)*thin*thin*smoothstep(0.,1.2*px,l)*smoothstep(.45,.85,bend):0.;
  gl_Position=vec4((p.xy+n*side*px)*uR,0.,1.);}`;

const LINE_FS = `#version 300 es
precision highp float;precision highp int;
in vec3 vP;in float vX,vH,vI;flat in vec2 vK;out vec4 o;uniform float uTime,uView,uPix;
${NOISE}
void main(){float r=length(vP.xy);float g=exp(-vX*vX*3.2)-.04;
  float front=uView<.5?mix(smoothstep(-.02,.02,vP.z),1.,smoothstep(1.-uPix,1.+uPix,r)):smoothstep(1.-uPix*3.,1.,r);
  float e=vI*max(g,0.)*front;if(e<1e-5)discard;
  float lump=vn(vP*9.+vec3(0.,uTime*.12,uTime*.3));
  if(vK.x>.5){vec3 q=vP*5.-normalize(vP)*uTime*.35;float n1=vn(q)*.55+vn(q*2.3+4.)*.3+vn(q*5.3+9.)*.15;
    float m=(.3+pow(smoothstep(.3,.72,n1),1.6)*1.7)*smoothstep(.46,.14,vH)*smoothstep(0.,.05,vH);if(uView>.5)m=smoothstep(.45,.62,vn(vP*21.+vec3(0.,0.,uTime*.4))*.6+.4*vn(vP*47.))*exp(-max(vH-.006,0.)/(.013+.014*min(vK.y,1.2)))*2.4;o=vec4(0.,e*m*4.,0.,0.);return;}
  float hot=uView<.5?exp(-vH/.42)*.95+1.0*exp(-vH/.02):(exp(-vH/(.17+.42*min(vK.y,1.4)))*.9+exp(-vH/.7)*.3)/(1.+.55*min(vK.y,1.4))*smoothstep(1.78,1.2,length(vP));
  o=vec4(e*hot*(.7+.6*lump),0.,e*exp(-vH/.05),0.);}`;

const QUAD = `#version 300 es
void main(){gl_Position=vec4(vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.,0.,1.);}`;

const VIEW = `#version 300 es
precision highp float;precision highp int;
uniform sampler2D uL;uniform vec2 uRes;uniform float uR;uniform vec3 uC[5];uniform float uGain;uniform vec3 uCool;out vec4 o;
${NOISE}${SEED}
vec3 wind(vec3 n){vec3 q=n;for(int i=0;i<${Q};i++){vec3 c=normalize(uQ[i].xyz),d=n-c;q+=cross(c,n)*uQb[i].x*.085*exp(-dot(d,d)/.09);}return normalize(q);}
float fb(vec3 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vn(p);p=p*2.07+vec3(1.7,9.2,3.1);a*=.5;}return s;}
// Blurred light read through a smooth curve, so a bright spot spreads as a round glow and not as a square of the small picture.
vec3 soft(vec2 uv,float lod){vec2 n=vec2(textureSize(uL,int(lod))),x=uv*n-.5,f=fract(x);x-=f;vec2 f2=f*f,f3=f2*f,w0=(1.-3.*f+3.*f2-f3)/6.,w1=(4.-6.*f2+3.*f3)/6.,w3=f3/6.,w2=1.-w0-w1-w3,a=w0+w1,b=w2+w3,p=(x-.5+w1/a)/n,q=(x+1.5+w3/b)/n;
  return (textureLod(uL,p,lod).rgb*a.x+textureLod(uL,vec2(q.x,p.y),lod).rgb*b.x)*a.y+(textureLod(uL,vec2(p.x,q.y),lod).rgb*a.x+textureLod(uL,q,lod).rgb*b.x)*b.y;}
vec3 ramp(float x){x=clamp(x,0.,4.);return x<1.?mix(uC[0],uC[1],x):x<2.?mix(uC[1],uC[2],x-1.):x<3.?mix(uC[2],uC[3],x-2.):mix(uC[3],uC[4],x-3.);}
void main(){vec2 uv=gl_FragCoord.xy/uRes,x=(uv*2.-1.)/uR;float r=length(x),pix=2./uRes.y/uR;
  if(uView>.5){                                 // an eclipse: only what stands off the edge is seen
    vec3 L=textureLod(uL,uv,0.).rgb,S=textureLod(uL,uv,3.2).rgb,W=vec3(0.);for(int i=0;i<8;i++)W+=textureLod(uL,uv+.035*vec2(cos(float(i)*.785),sin(float(i)*.785)),4.4).rgb*.125;float h=max(r-1.,0.);
    float far=smoothstep(.02,.3,h),e=(L.r*mix(.75,.2,far)+textureLod(uL,uv,2.).r*mix(.3,.5,far)+S.r*mix(.45,.85,far)+W.r*mix(.35,.75,far))*uGain,haze=exp(-h/.10)*.24+exp(-h/.3)*.14;
    float t=1.16*log2(1.+e*1.5+haze*(.55+.9*W.r*uGain));
    t=4.*(1.-exp(-t*.36));vec3 c=ramp(t*mix(1.,.8,smoothstep(.0,.5,h)));   // a film shoulder: bright parts keep their threads
    float k=2.3*(1.-exp(-.6*log2(1.+L.g*uGain*1.1)));
    c=mix(c,uCool*(.3+.5*k),min(k*.4,.7));float out_=smoothstep(1.,.8,length(uv*2.-1.));
    c*=smoothstep(-pix,pix,r-1.)*out_;c=pow(max(c,0.),vec3(1./2.2));
    c+=(fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))-.5)/255.;o=vec4(max(c,0.),1.);return;}
  vec3 L=textureLod(uL,uv,0.).rgb,H=soft(uv,3.)*.5+soft(uv,5.)*.5;
  float e=L.r*uGain+H.r*uGain*.5,cool=L.g*uGain;
  float disc=smoothstep(pix,-pix,r-1.);
  float s=0.;
  if(r<1.+2.*pix){float rr=min(r,.9995),z=sqrt(1.-rr*rr);vec3 n0=vec3(x*(rr/max(r,1e-4)),z),n=wind(n0);
    // Convection: slow wide cells carry small fast ones; the hot plasma gathers along their edges.
    vec3 w=vn3(n*2.3+vec3(0.,0.,uTime*.03))*.5+vn3(n*6.+vec3(uTime*.06,0.,0.))*.16;vec3 p=n+w;
    float wide=fb(p*2.6+vec3(0.,uTime*.02,0.)),mid=fb(p*8.5+vec3(uTime*.05)),net=1.-abs(2.*fb(p*7.+vec3(4.,0.,uTime*.045))-1.);
    float grain=fb(n*34.+w*22.+vec3(0.,0.,uTime*.22));
    float act=0.;for(int i=0;i<${Q};i++){vec3 d=n0-normalize(uQ[i].xyz);act+=abs(uQ[i].w)*exp(-dot(d,d)/.05);}
    float m=smoothstep(.36,.66,wide)*.55+smoothstep(.42,.7,mid)*.5;
    s=.16+m*(.35+1.1*grain)+pow(net,9.)*1.0*smoothstep(.45,.62,wide)*(.3+1.4*grain);
    s+=pow(max(mid*1.15+grain*.75-.72,0.),2.)*9.*(.35+act);           // bright points
    s+=act*.55*mid;s*=.72;
    s+=.95*pow(1.-z,2.6);                                             // the edge is seen through more of the glowing layer
    s*=1.-.5*smoothstep(0.,1.2,cool);                                // cool plasma overhead shades it
  }
  float rim=exp(-max(r-1.,0.)/.012)*1.25+exp(-max(r-1.,0.)/.055)*.3;
  float fur=vn(vec3(normalize(x)*26.,uTime*.3))*.6+vn(vec3(normalize(x)*70.,uTime*.5))*.4;
  rim*=mix(1.,fur*1.7,smoothstep(1.,1.03,r));
  float body=mix(rim,s,disc);
  float t=body+3.6*(1.-exp(-.36*log2(1.+e*1.9)));
  vec3 c=ramp(t);
  float k=2.5*(1.-exp(-.42*log2(1.+cool*.8)));c*=mix(1.,.5,(1.-exp(-cool*.6))*disc/(1.+e));   // dark against the face, glowing against the sky
  c+=ramp(k)*vec3(1.,.6,.5)*smoothstep(0.,.3,k)*mix(1.,.8,disc);
  c=c*(1.-disc)*smoothstep(1.,.86,length(uv*2.-1.)*.93)+c*disc;
  c=pow(max(c,0.),vec3(1./2.2));
  c+=(fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))-.5)/255.;
  o=vec4(max(c,0.),1.);}`;

const lin = (h) => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2);
export const CORONA_PRESETS = {
  natural: ['#020202', '#25272a', '#7b7f85', '#d2d5d9', '#ffffff'],
  ember: ['#040101', '#4a0f05', '#bd2f0d', '#ff8a48', '#ffeeda'],
  white: ['#020202', '#292826', '#86827a', '#dedad0', '#ffffff'],
  blue: ['#010204', '#102550', '#3a6cc0', '#9cc6ff', '#f4faff'],
};
export const SOLAR_PRESETS = {
  natural: ['#050201', '#4a1203', '#c4480a', '#ffa436', '#ffeec4'],
  ember: ['#040101', '#4a0a05', '#c41f0a', '#ff6a30', '#ffe0c4'],
  white: ['#030303', '#24231f', '#7c7972', '#d8d3c8', '#ffffff'],
  blue: ['#010205', '#0a1c4e', '#245ec8', '#7db8ff', '#eef7ff'],
};
const rampIn = (set) => (v) => { const c = Array.isArray(v) ? v : set[v]; if (!c || c.length !== 5) throw Error('Solar: colors is five hex colours, dark to hot, or one of ' + Object.keys(set)); return c.flatMap(lin); };
const COOL = lin('#ff6038');
let turb = null;
function turbulence() { // random values on a 16-wide grid that repeats, blended smoothly between grid points
  if (turb) return turb; let q = 9; const L = Float32Array.from({ length: 16 ** 3 * 4 }, () => { q = Math.imul(q ^ q >>> 15, 0x2c1b3c6d) + 0x6D2B79F5 | 0; return ((q ^ q >>> 13) >>> 0) / 4294967296; });
  const f = [0, 1, 2, 3].map((i) => { const x = i / 4; return x * x * x * (x * (x * 6 - 15) + 10); }), blur = (src, n, out) => { // one axis at a time, turning the axes round
    const [a, b, c] = n; for (let z = 0; z < c; z++) for (let y = 0; y < b; y++) for (let x = 0; x < a * 4; x++) { const i = x >> 2, t = f[x & 3], p = ((z * b + y) * a + i) * 4, r = ((z * b + y) * a + (i + 1) % a) * 4, o = ((x * c + z) * b + y) * 4; for (let k = 0; k < 4; k++) out[o + k] = src[p + k] + (src[r + k] - src[p + k]) * t; } return out;
  };
  let s = L, n = [16, 16, 16]; for (let i = 0; i < 3; i++) { const [a, b, c] = n; s = blur(s, n, new Float32Array(a * 4 * b * c * 4)); n = [b, c, a * 4]; } return turb = s;
}
const unit = (a) => { const l = Math.hypot(...a); return a.map((x) => x / l); };

export function createSolar(canvas, { view = 'sun', colors = 'natural', state: from = 'idle', seed = 7, dpr = Math.min(2, globalThis.devicePixelRatio || 1), lines = view === 'sun' ? 12288 : 14336, manual = false } = {}) {
  const rampOf = rampIn(view === 'sun' ? SOLAR_PRESETS : CORONA_PRESETS); let ramp = rampOf(colors), rampTo = ramp; const flame = (v) => v === 'natural' ? COOL : rampOf(v).slice(9, 12); let cool = flame(colors), coolTo = cool; dpr = Math.min(2, dpr);
  const sunny = view === 'sun', R = sunny ? 0.6 : 0.56, LH = Math.ceil(lines / LW), N = LH * LW;
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: manual });
  if (!gl || !gl.getExtension('EXT_color_buffer_float')) throw Error('Solar needs WebGL2 with float targets');
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o)); return o; };
  const prog = (v, f) => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, v)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p)); const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[n] = gl.getUniformLocation(p, n); } return { p, u }; };
  const noise = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, noise); gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, 64, 64, 64, 0, gl.RGBA, gl.FLOAT, turbulence());
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, k, gl.LINEAR);
  const P = { trace: prog(QUAD, TRACE), lift: prog(QUAD, LIFT), meta: prog(QUAD, META), line: prog(LINE_VS, LINE_FS), view: prog(QUAD, VIEW) };
  gl.bindVertexArray(gl.createVertexArray());

  // Line points live in two stacks of layers, written in turn, so a pass never reads what it is writing.
  const half = K / 2, stacks = [half, half, K, K].map((depth) => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA32F, LW, LH, depth);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, gl.NEAREST); return t;
  });
  const four = (tex, layer) => {
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    for (let i = 0; i < BATCH; i++) gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, tex, 0, layer + i);
    gl.drawBuffers([0, 1, 2, 3].map((i) => gl.COLOR_ATTACHMENT0 + i)); return f;
  };
  const fbos = Array.from({ length: K / BATCH }, (_, b) => four(stacks[b & 1], (b >> 1) * BATCH)), bent = [2, 3].map((t) => fbos.map((_, b) => four(stacks[t], b * BATCH))); let cur = 0;
  const metas = [0, 1].map(() => {
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    const x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, LW, LH); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, x, 0); return { f, t: x };
  }); let meta = metas[0], drawn = -9;
  let light = null;
  function fitLight(size) {
    if (light?.size === size) return; if (light) { gl.deleteTexture(light.t); gl.deleteFramebuffer(light.f); }
    const t = gl.createTexture(), f = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(size)) + 1, gl.RGBA16F, size, size);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); light = { t, f, size };
  }

  // ---- what happens under the surface -----------------------------------------------------------
  let rs = seed >>> 0; const rnd = () => { rs = (rs + 0x6D2B79F5) | 0; let t = Math.imul(rs ^ rs >>> 15, 1 | rs); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(6.28318 * rnd());
  const DT = 1 / 60, w = { idle: 0, listening: 0, thinking: 0, speaking: 0 }; w[from] = 1;
  const env = { level: 0, low: 0, mid: 0, high: 0 }; let state = from, time = seed * 3.7 % 50, ext = null, slow = 0, last = 0, since = 1, next = 0, want = { ...env }, born = 0, chosen = null, until = 0;
  const regions = Array.from({ length: Q / 4 }, (_, i) => ({ i, age: 0, life: 0, twist: 0, drive: 0, push: 0, lift: 0, liftV: 0, hold: 0 }));
  function emerge(g, first) {     // a new active region rises somewhere the others are not
    let best = null, score = -9;
    for (let k = 0; k < 14; k++) {
      const a = rnd() * 6.28318, rim = sunny ? (g.i % 3 === 0 ? 0.9 + 0.09 * rnd() : 0.25 + 0.6 * rnd()) : 0.96 + 0.04 * rnd();
      const p = [Math.cos(a) * rim, Math.sin(a) * rim, Math.sqrt(Math.max(0, 1 - rim * rim)) * (sunny || rnd() < 0.5 ? 1 : -1)];
      let near = 9; for (const o of regions) if (o !== g && o.dir) near = Math.min(near, Math.hypot(...p.map((x, j) => x - o.dir[j])));
      if (near > score) { score = near; best = p; }
    }
    g.dir = best; g.age = first ? rnd() * 0.6 : 0; g.life = 16 + 16 * rnd(); g.power = 0.3 + 1.0 * rnd() ** 1.6; g.gap = (Math.hypot(best[0], best[1]) > 0.88 ? 0.24 : 0.15) + 0.2 * rnd(); g.turn = rnd() * 6.28318; g.hand = rnd() < 0.5 ? -1 : 1; g.id = ++born; g.split = 0.5 + rnd();
    g.walk = [0, 0, 0, 0].map(() => [0, 0]); g.twist = g.lift = g.liftV = g.drive = g.push = 0; if (first) g.age *= g.life;
  }
  regions.forEach((g) => emerge(g, true));

  function voice() { // a stand-in for speech when no audio is connected: syllables with pauses
    if (ext) return ext;
    if (state !== 'speaking' && state !== 'listening') return { level: 0, low: 0, mid: 0, high: 0 };
    if (time > next) {
      const gap = want.level > 0 && rnd() < 0.75 ? 1 : 0, long = rnd() < 0.18, l = gap ? 0 : 0.5 + 0.5 * rnd();
      want = { level: l, low: l * (0.6 + 0.4 * rnd()), mid: l * rnd(), high: l * rnd() * 0.8 }; next = time + (gap ? (long ? 0.45 : 0.08) : 0.12 + 0.14 * rnd());
    }
    return want;
  }
  function step() {
    time += DT; for (const k in w) w[k] += ((k === state ? 1 : 0) - w[k]) * (1 - Math.exp(-DT / 0.45));
    const v = voice(); for (const k in env) env[k] += ((v[k] ?? v.level ?? 0) - env[k]) * (1 - Math.exp(-DT / ((v[k] ?? 0) > env[k] ? 0.04 : 0.16)));
    slow += (env.level - slow) * (1 - Math.exp(-DT / 0.4)); since += DT;
    const hit = env.level > last + 0.14 && since > 0.14; if (hit || env.level < last) last = env.level;
    if (hit) { // a syllable lets go of one region at random
      since = 0; const pool = regions.filter((g) => g.strength > 0.35).flatMap((g) => Math.hypot(g.dir[0], g.dir[1]) > 0.85 ? [g, g, g, g] : [g]), g = pool.includes(chosen) && time < until ? chosen : pool[Math.floor(rnd() * pool.length)]; if (g !== chosen) { chosen = g; until = time + 1.2 + 1.8 * rnd(); }
      if (g) { g.liftV += env.level * (w.speaking * (sunny ? 11 : 17) + w.listening * 2.2) * (0.7 + 0.6 * rnd()); g.push += w.listening * env.level * 0.5; g.twist *= 1 - 0.5 * w.speaking; }
    }
    for (const g of regions) {
      g.age += DT; if (g.age > g.life) emerge(g);
      const a = g.age, s = (x) => x * x * (3 - 2 * x), up = s(Math.min(1, a / 3.5)), down = s(Math.min(1, (g.life - a) / 4)); g.strength = up * down;
      g.push += -g.push * DT / 1.1 + w.listening * slow * DT * 0.5; g.drive += (g.push - g.drive) * DT / 0.4;
      g.twist += (w.thinking * (sunny ? 9 : 5) * g.hand + 0.45 * g.hand - g.twist) * DT / 1.6;           // dragged feet wind the field up
      g.liftV += (-9 * (g.lift - w.listening * slow * (0.5 + 0.9 * g.split) * (sunny ? 1 : 0.85)) - 3.4 * g.liftV) * DT; g.lift += g.liftV * DT; if (g.lift < 0) { g.lift = 0; g.liftV *= -0.2; }
      for (const m of g.walk) for (let j = 0; j < 2; j++) m[j] += (-m[j] * 0.25 + gauss() * 0.022 / Math.sqrt(DT)) * DT; // granules push every foot about
    }
  }
  const qa = new Float32Array(Q * 4), qb = new Float32Array(Q * 4), ea = new Float32Array(Q), ew = new Float32Array(Q / 4);
  function load() {
    for (const g of regions) {
      const n = g.dir, t = unit([n[1] * 0.4 - n[2], n[2] * 0.2 - n[0] * 0.4, n[0] - n[1] * 0.2]), b = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]];
      const turn = g.turn + g.twist * 0.22, gap = g.gap * (0.55 + 0.45 * Math.min(1, g.age / 7)) * (1 + 0.5 * g.drive);
      for (let k = 0; k < 4; k++) {
        const pos = k < 2 ? 1 : -1, side = k & 1 ? 1 : -1, x = pos * gap / 2 + g.walk[k][0], y = side * gap * 0.3 * g.split + g.walk[k][1];
        const c = Math.cos(turn), s = Math.sin(turn), u = x * c - y * s, v = x * s + y * c, p = unit(n.map((q, j) => q + t[j] * u + b[j] * v)), i = (g.i * 4 + k) * 4;
        const share = k & 1 ? 0.65 : 1; for (let j = 0; j < 3; j++) qa[i + j] = p[j] * 0.955;
        qa[i + 3] = pos * share * g.strength * g.power * (1 + 0.35 * g.drive); qb[i] = g.twist * 0.6 * g.strength; qb[i + 1] = g.strength * (0.5 + 0.6 * g.power); qb[i + 2] = 0.05 + 0.028 * g.power; qb[i + 3] = g.id * 1.37 + k;
      }
    }
    regions.forEach((g, i) => { ea.set([...g.dir, g.lift * g.strength], i * 4); ew[i] = (0.05 + 0.05 * g.power) * (sunny ? 1 : 1.5); });
  }
  const bind = (unitN, target, t, loc) => { gl.activeTexture(gl.TEXTURE0 + unitN); gl.bindTexture(target, t); gl.uniform1i(loc, unitN); };
  function common(q) { gl.useProgram(q.p); const u = q.u; if (u.uN) bind(7, gl.TEXTURE_3D, noise, u.uN); if (u.uQ) gl.uniform4fv(u.uQ, qa); if (u.uQb) gl.uniform4fv(u.uQb, qb); if (u.uTime) gl.uniform1f(u.uTime, time); if (u.uView) gl.uniform1f(u.uView, sunny ? 0 : 1); return u; }
  let turnOf = 0;
  function render(part = false) {
    const size = Math.max(32, Math.round(canvas.clientWidth * dpr) || canvas.width); if (canvas.width !== size || canvas.height !== size) canvas.width = canvas.height = size;
    fitLight(size); load(); gl.disable(gl.BLEND);
    let u = common(P.trace); gl.uniform1f(u.uOpen, sunny ? 0.5 : 1); gl.viewport(0, 0, LW, LH);
    // The field changes slowly, so live, each half of the lines is traced again every second frame. All are bent and lit every frame.
    if (part) { gl.enable(gl.SCISSOR_TEST); gl.scissor(0, (turnOf ^= 1) * (LH >> 1), LW, LH - (LH >> 1)); }
    for (let b = 0; b < fbos.length; b++) { gl.bindFramebuffer(gl.FRAMEBUFFER, fbos[b]); bind(0, gl.TEXTURE_2D_ARRAY, stacks[1 - (b & 1)], u.uPrev); gl.uniform1i(u.uBatch, b); gl.uniform1i(u.uLast, b ? ((b - 1) >> 1) * BATCH + BATCH - 1 : 0); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    gl.disable(gl.SCISSOR_TEST);
    const lines = (q) => { u = common(q); bind(0, gl.TEXTURE_2D_ARRAY, stacks[0], u.uA); bind(1, gl.TEXTURE_2D_ARRAY, stacks[1], u.uB); gl.uniform4fv(u.uE, ea); gl.uniform1fv(u.uEw, ew); };
    const ease = (tau) => gl.uniform1f(u.uEase, 1 - Math.exp(-(time - drawn) / tau));
    lines(P.lift); bind(2, gl.TEXTURE_2D_ARRAY, stacks[2 + cur], u.uWas); ease(0.1 + 0.22 * (w.thinking + w.idle)); cur ^= 1; bent[cur].forEach((f, b) => { gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.uniform1i(u.uBatch, b); gl.drawArrays(gl.TRIANGLES, 0, 3); });
    lines(P.meta); bind(2, gl.TEXTURE_2D, meta.t, u.uOld); bind(3, gl.TEXTURE_2D_ARRAY, stacks[2 + cur], u.uNow); bind(4, gl.TEXTURE_2D_ARRAY, stacks[3 - cur], u.uWas); gl.uniform1f(u.uDt, Math.max(time - drawn, DT)); ease(0.22); drawn = time;
    meta = meta === metas[0] ? metas[1] : metas[0]; gl.bindFramebuffer(gl.FRAMEBUFFER, meta.f); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, light.f); gl.viewport(0, 0, size, size); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    const pix = 2 / size / R; u = common(P.line); bind(0, gl.TEXTURE_2D_ARRAY, stacks[2 + cur], u.uP); bind(1, gl.TEXTURE_2D, meta.t, u.uM);
    gl.uniform1f(u.uR, R); gl.uniform1f(u.uPix, pix); gl.uniform1f(u.uWide, sunny ? 0.0034 : 0.006); gl.uniform1f(u.uSoft, sunny ? 0.004 : 0.034);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, K * 4 - 2, N); gl.disable(gl.BLEND);
    u = common(P.view); bind(0, gl.TEXTURE_2D, light.t, u.uL); gl.generateMipmap(gl.TEXTURE_2D); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.uniform2f(u.uRes, size, size); gl.uniform1f(u.uR, R); gl.uniform3fv(u.uC, ramp); gl.uniform3fv(u.uCool, cool); gl.uniform1f(u.uGain, (+globalThis.G || (sunny ? 0.032 : 0.05)) * 12288 / N); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  const recolour = () => { cool = cool.map((x, i) => x + (coolTo[i] - x) * 0.07); ramp = ramp.map((x, i) => x + (rampTo[i] - x) * 0.07); };
  const advance = (seconds) => { for (let i = Math.round(seconds / DT); i > 0; i--) { step(); recolour(); } render(); };
  let onScreen = true, held = false;
  let raf = 0, prev = 0, seen = true, dead = false, io = null; const calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const loop = (now) => { raf = 0; if (!seen || dead || document.hidden) return; const n = Math.min(3, Math.round((now - prev) / 1000 / DT)); if (n > 0) { prev = n === 3 ? now : prev + n * DT * 1000; for (let i = 0; i < n; i++) { step(); recolour(); } render(true); } raf = requestAnimationFrame(loop); };
  const wake = () => { if (!raf && seen && !dead && !calm && !manual && !document.hidden) { prev = performance.now(); raf = requestAnimationFrame(loop); } };
  for (let i = 0; i < 240; i++) step(); render();
  if (!manual) { io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; seen = onScreen && !held; wake(); }); io.observe(canvas); document.addEventListener('visibilitychange', wake); wake(); }
  return {
    advance, render, gl, regions, ready: Promise.resolve(),
    setColors(v) { rampTo = rampOf(v); coolTo = flame(v); if (calm || manual) { ramp = rampTo; cool = coolTo; render(); } },
    setState(s) { if (!(s in w)) throw RangeError('Unknown state: ' + s); state = s; if (calm && !manual) advance(2); },
    setAudio(a) { ext = a == null ? null : typeof a === 'number' ? { level: a, low: a, mid: a, high: a } : a; },
    setPaused(v) { held = !!v; seen = onScreen && !held; wake(); },
    dispose() { dead = true; cancelAnimationFrame(raf); io?.disconnect(); document.removeEventListener('visibilitychange', wake); gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
export const createSun = (canvas, o) => createSolar(canvas, { ...o, view: 'sun' });
// The 'corona' view was a trial and lost to the mist version: the Corona in use is effects/corona-refined.
