// Forma, MIT licence. https://github.com/bhanukowshik-cpu/forma-orbs
/**
 * Mist: a body of cold fog in three dimensions, lit by one hidden light.
 *
 * One model drives shape, motion and light:
 *  1. air      an incompressible velocity field (48^3) with buoyancy, vorticity and impulses;
 *  2. moisture a moist-air fraction f (128^3) carried by that air. Mixed with dry air it evaporates;
 *  3. fog      the part of f above saturation. Eddies too small for the grid ride along with the flow;
 *  4. light    marched through that same fog: shadow, forward scattering and several scattering orders.
 * The voice only applies forces and releases vapour. It never touches the light or draws a shape.
 *
 *   const m = createMist(canvas, { dpr, seed, manual });
 *   m.setState('idle' | 'listening' | 'thinking' | 'speaking');
 *   m.setAudio({ level, low, mid, high });   // 0..1; null returns to the built-in stand-in for speech
 *   m.setColors('moon');                     // a MIST_PRESETS name, or { key: '#hex', sky: '#hex' }; eases over
 *   m.advance(seconds); m.dispose();
 */
// The colour of the light, never of the picture: `key` is the hidden light, `sky` the faint light that fills the
// shadows. Fog itself is colourless, so everything between the two comes from how deep each reaches.
export const MIST_PRESETS = {
  dusk:    { key: '#fff1e2', sky: '#8ea8d7' }, // pearl light, slate shadow
  moon:    { key: '#d3e4ff', sky: '#7f97cf' }, // cold blue-white
  ember:   { key: '#ffc6ab', sky: '#8f82cc' }, // last peach light, violet shadow
  heather: { key: '#efd6f3', sky: '#7f8fdc' }, // pale lilac, violet-blue shadow
};
const linear = (hex) => { const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return null; const v = parseInt(m[1], 16);
  return [v >> 16, (v >> 8) & 255, v & 255].map((c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); };

const NV = 48, NF = 128, NR = 160, NL = 64, NT = 64, STEP = 1 / 60, JACOBI = 10, PUFFS = 15;

const VS = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position = vec4(p*2.0-1.0, 0.0, 1.0); }`;

// Every volume pass writes several slices at once (4 of vectors, 8 of scalars). `cell(p, c)` gets the texture
// coordinate and cell index.
const vol = (body, k = 4) => { const n = [...Array(k).keys()]; return `#version 300 es
precision highp float; precision highp int; precision highp sampler3D;
uniform float uLayer, uN;
${n.map((i) => `layout(location=${i}) out vec4 o${i};`).join(' ')}
${body}
void main(){ vec3 c = vec3(gl_FragCoord.xy, uLayer + 0.5);
  ${n.map((i) => `o${i} = cell(c/uN, ivec3(c)); c.z += 1.0;`).join(' ')} }`; };

const HASH = `
uvec3 h3(uvec3 v){ v = v*1664525u + 1013904223u; v.x += v.y*v.z; v.y += v.z*v.x; v.z += v.x*v.y; v ^= v>>16u;
  v.x += v.y*v.z; v.y += v.z*v.x; v.z += v.x*v.y; return v; }
uniform float uSeed;
vec3 g3(vec3 i, float per, float k){ return vec3(h3(uvec3(mod(i, per)) + uvec3(uint(k)*57u + uint(uSeed)*131u))) * (2.0/4294967295.0) - 1.0; }
float gn(vec3 p, float per, float k){ vec3 i = floor(p), f = p - i, u = f*f*f*(f*(f*6.0-15.0)+10.0); float s[8];
  for(int n=0;n<8;n++){ vec3 o = vec3(n&1, (n>>1)&1, n>>2); s[n] = dot(g3(i+o, per, k), f-o); }
  return mix(mix(mix(s[0],s[1],u.x), mix(s[2],s[3],u.x), u.y), mix(mix(s[4],s[5],u.x), mix(s[6],s[7],u.x), u.y), u.z); }`;

// Tiling tables made once: a divergence-free eddy field (rgb), and fine scalar structure (a).
const F_TABLE = vol(HASH + `
vec3 pot(vec3 p){ vec3 s = vec3(0.0); float a = 1.0, f = 4.0;
  for(int i=0;i<3;i++){ s += a*vec3(gn(p*f,f,float(i)), gn(p*f,f,float(i)+10.0), gn(p*f,f,float(i)+20.0)); a *= 0.36; f *= 2.0; } return s; }
vec4 cell(vec3 p, ivec3 c){ const float e = 0.004; vec3 x = vec3(e,0,0), y = vec3(0,e,0), z = vec3(0,0,e);
  vec3 dx = pot(p+x)-pot(p-x), dy = pot(p+y)-pot(p-y), dz = pot(p+z)-pot(p-z);
  float s = 0.0, a = 1.0, f = 4.0; for(int i=0;i<4;i++){ s += a*gn(p*f, f, 40.0+float(i)); a *= 0.5; f *= 2.0; }
  return vec4(vec3(dy.z-dz.y, dz.x-dx.z, dx.y-dy.x)/(2.0*e)*0.12, s); }`);

// Two turned frames for reading the tables, so their lattice never lines up with the box or with itself.
const TURN = `const mat3 A = mat3(0.36,0.48,-0.8, -0.8,0.6,0.0, 0.48,0.64,0.6), B = mat3(0.7071,0.5,0.5, 0.0,0.7071,-0.7071, -0.7071,0.5,0.5);
`;

const F_CURL = vol(`uniform sampler3D uV;
vec3 v(ivec3 c){ return texelFetch(uV, clamp(c, ivec3(0), ivec3(int(uN)-1)), 0).xyz; }
vec4 cell(vec3 p, ivec3 c){ ivec2 e = ivec2(1,0);
  vec3 dx = v(c+e.xyy)-v(c-e.xyy), dy = v(c+e.yxy)-v(c-e.yxy), dz = v(c+e.yyx)-v(c-e.yyx);
  vec3 w = 0.5*uN*vec3(dy.z-dz.y, dz.x-dx.z, dx.y-dy.x); return vec4(w, length(w)); }`);

// Air: carry itself, then every force there is.
const F_AIR = vol(TURN + `uniform sampler3D uV, uW, uF, uT; uniform float uDt, uTime, uStir, uBuoy, uDrag, uSwirl, uCalm;
uniform vec4 uPos[${PUFFS}], uDir[${PUFFS}];
vec4 cell(vec3 p, ivec3 c){
  vec3 v = texture(uV, p - uDt*texture(uV, p).xyz).xyz, q = p - 0.5; float r = length(q), e = 1.0/uN;
  vec4 w = texture(uW, p);
  vec3 n = vec3(texture(uW,p+vec3(e,0,0)).w-texture(uW,p-vec3(e,0,0)).w, texture(uW,p+vec3(0,e,0)).w-texture(uW,p-vec3(0,e,0)).w, texture(uW,p+vec3(0,0,e)).w-texture(uW,p-vec3(0,0,e)).w);
  vec3 a = uSwirl*e*cross(n/(length(n)+1e-3), w.xyz);
  float f = texture(uF, p).x;
  a.y += uBuoy*4.0*f*(exp(-dot(q,q)/0.02) - 0.22)*smoothstep(0.45, 0.25, r); // the core is warmer and rises, the rim chills and sinks
  // Large slow eddies of the surrounding air: two layers sliding past each other, so nothing travels as a whole.
  vec3 s = texture(uT, A*p*0.72 + uTime*vec3(0.011,0.017,-0.013)).xyz*A + texture(uT, B*p*0.72 - uTime*vec3(0.015,-0.012,0.016) + 0.37).xyz*B;
  a += uStir*s*smoothstep(0.48, 0.25, r);
  for(int i=0;i<${PUFFS};i++){ vec3 d = p - uPos[i].xyz; a += uDir[i].xyz*exp(-dot(d,d)/(uPos[i].w*uPos[i].w)); }
  v += uDt*a;
  v /= 1.0 + uDt*8.0*length(v); // still air resists a fast jet far more than a slow one
  v *= exp(-uDt*(uDrag + uCalm*exp(-r*r/0.012) + 9.0*smoothstep(0.40, 0.5, r)));
  // Is there any fog around here? Lets the finer grids skip empty air.
  for(int i=0;i<8;i++) f = max(f, texture(uF, p + 1.3*e*(vec3(i&1,(i>>1)&1,i>>2)*2.0-1.0)).x);
  return vec4(v, f); }`);

// Divergence, less the volume that vapour being released (or condensing) really adds (or removes).
const F_DIV = vol(`uniform sampler3D uV; uniform float uGasp; uniform vec4 uPos[${PUFFS}], uDir[${PUFFS}];
vec3 v(ivec3 c){ return texelFetch(uV, clamp(c, ivec3(0), ivec3(int(uN)-1)), 0).xyz; }
vec4 cell(vec3 p, ivec3 c){ ivec2 e = ivec2(1,0); vec3 q = p-0.5;
  float d = 0.5*(v(c+e.xyy).x-v(c-e.xyy).x + v(c+e.yxy).y-v(c-e.yxy).y + v(c+e.yyx).z-v(c-e.yyx).z);
  float s = uGasp*exp(-dot(q,q)/0.02);
  for(int i=0;i<${PUFFS};i++){ vec3 k = p - uPos[i].xyz; s += uDir[i].w*exp(-dot(k,k)/(uPos[i].w*uPos[i].w)); }
  return vec4(d - s/uN); }`, 8);

const F_PRES = vol(`uniform sampler3D uP, uD;
float P(ivec3 c){ return any(lessThan(c, ivec3(0))) || any(greaterThanEqual(c, ivec3(int(uN)))) ? 0.0 : texelFetch(uP, c, 0).x; }
vec4 cell(vec3 p, ivec3 c){ ivec2 e = ivec2(1,0);
  return vec4((P(c+e.xyy)+P(c-e.xyy)+P(c+e.yxy)+P(c-e.yxy)+P(c+e.yyx)+P(c-e.yyx) - texelFetch(uD, c, 0).x)/6.0); }`, 8);

const F_PROJ = vol(`uniform sampler3D uP, uV;
float P(ivec3 c){ return any(lessThan(c, ivec3(0))) || any(greaterThanEqual(c, ivec3(int(uN)))) ? 0.0 : texelFetch(uP, c, 0).x; }
vec4 cell(vec3 p, ivec3 c){ ivec2 e = ivec2(1,0);
  vec4 v = texelFetch(uV,c,0); return vec4(v.xyz - 0.5*vec3(P(c+e.xyy)-P(c-e.xyy), P(c+e.yxy)-P(c-e.yxy), P(c+e.yyx)-P(c-e.yyx)), v.w); }`);

// How far the air has carried each parcel's fine structure since it was last renewed.
const F_CARRY = vol(`uniform sampler3D uC, uV; uniform float uDt, uReset;
vec4 cell(vec3 p, ivec3 c){ vec3 s = uDt*texture(uV, p).xyz; return uReset > 0.5 ? vec4(0.0) : vec4((texture(uC, p - s).xyz - s)*exp(-uDt/2.2), 0.0); }`);

// Fine structure at p: two generations of eddies, the old one fading as the new one takes over.
const FINE = TURN + `uniform sampler3D uC0, uC1, uT; uniform vec4 uGen; // weights, offsets
vec4 fine(vec3 p, float k){ vec3 a = p + texture(uC0, p).xyz, b = p + texture(uC1, p).xyz;
  return (uGen.x*texture(uT, A*a*k + uGen.z) + uGen.y*texture(uT, B*b*k + uGen.w)) / sqrt(uGen.x*uGen.x + uGen.y*uGen.y); }`;

// Moisture: carried by the air (and its small eddies), fed by the cold core, lost to dry air.
const F_MOIST = vol(FINE + `uniform sampler3D uF, uV; uniform float uDt, uEddy, uFeed, uDry, uRad, uTime, uHaze; uniform vec4 uPos[${PUFFS}], uDir[${PUFFS}];
float S(vec3 p){ return texture(uF, p).x; }
vec4 cell(vec3 p, ivec3 c){ vec3 q = p - 0.5; float r = length(q);
  if(r > 0.499) return vec4(0.0);
  vec4 w = texture(uV, p); if(w.w < 0.004 && r > 0.33 && (uHaze < 0.01 || r > 0.47)) return vec4(0.0);
  float f0 = S(p); vec3 v = w.xyz;
  v += fine(p, 1.6).xyz*(uEddy*(0.25 + 3.0*length(v)));
  vec3 b = p - uDt*v; float h = 1.0/uN;
  // Back-and-forth correction, limited to neighbours: keeps folds crisp without ringing.
  float f = S(b), back = S(b + uDt*v); float n0 = S(b+vec3(h,0,0)), n1 = S(b-vec3(h,0,0)), n2 = S(b+vec3(0,h,0)), n3 = S(b-vec3(0,h,0)), n4 = S(b+vec3(0,0,h)), n5 = S(b-vec3(0,0,h));
  float lo = min(f, min(min(n0,n1), min(min(n2,n3), min(n4,n5)))), hi = max(f, max(max(n0,n1), max(max(n2,n3), max(n4,n5))));
  f = clamp(f + 0.5*(f0 - back)*smoothstep(0.36, 0.22, r), lo, hi);
  // The cold source is uneven: a cluster of unequal pockets that come and go, dry air folded in between them.
  float big = texture(uT, A*p*0.36 + uTime*vec3(0.006,-0.008,0.005)).w + texture(uT, B*p*0.36 - uTime*vec3(0.007,0.005,-0.006) + 0.61).w;
  float small = texture(uT, B*p*0.95 + uTime*vec3(-0.012,0.009,0.011)).w + texture(uT, A*p*0.95 - uTime*vec3(0.010,-0.013,0.008) + 0.23).w;
  float src = smoothstep(0.13, -0.13, r - uRad*(1.06 + 0.36*big));
  float want = src*clamp(0.76 + 1.15*small + 0.3*exp(-r*r/0.012), 0.22, 1.0);
  f += uDt*uFeed*src*(want - f);
  f += uDt*uHaze*max(0.0, 0.42 - f)*smoothstep(0.13, 0.0, abs(r - 0.30))*smoothstep(-0.3, 0.6, big);
  for(int i=0;i<${PUFFS};i++){ vec3 k = p - uPos[i].xyz; f += uDt*max(uDir[i].w, 0.0)*0.6*exp(-dot(k,k)/(uPos[i].w*uPos[i].w))*(1.0 - f); }
  f -= uDt*uDry*f*(1.0 - src)*1.6;
  f *= exp(-uDt*9.0*smoothstep(0.34, 0.47, r)); // the air further out is drier
  return vec4(clamp(f, 0.0, 1.0)); }`, 8);

// Unresolved eddies are rounded, with creases between them, so their structure is |n| and not n.
const F_FOG = vol(FINE + `uniform sampler3D uF, uV; uniform float uRough;
// Smooth (quadratic B-spline) reading, so the coarser grid never shows as steps in the outline.
float smoothF(vec3 p){ vec3 x = p*${NF}.0 - 0.5, i = floor(x + 0.5), f = x - i, w0 = 0.5*(0.5-f)*(0.5-f), w2 = 0.5*(0.5+f)*(0.5+f), w1 = 1.0 - w0 - w2;
  vec3 g0 = w0 + 0.5*w1, g1 = 1.0 - g0, a = (i - w0/g0 + 0.5)/${NF}.0, b = (i + w2/g1 + 0.5)/${NF}.0; float s = 0.0;
  for(int k=0;k<8;k++){ bvec3 h = bvec3(k&1, (k>>1)&1, k>>2); vec3 g = mix(g0, g1, h); s += g.x*g.y*g.z*texture(uF, mix(a, b, h)).x; } return s; }
vec4 cell(vec3 p, ivec3 c){ vec3 q = p - 0.5; if(dot(q,q) > 0.249 || texture(uV, p).w < 0.004 || texture(uF, p).x < 0.02) return vec4(0.0); float f = smoothF(p);
  float n = abs(fine(p, 1.7).w) + 0.45*abs(fine(p, 4.1).w + 0.1) - 0.36;
  f += uRough*n*4.0*f*(1.0 - f);
  float d = max(0.0, f - 0.06)/0.94;
  return vec4(d*d*mix(0.16, 1.0, smoothstep(0.18, 0.62, d))); }`, 8);

const LIGHT = `const vec3 L = normalize(vec3(-0.52, 0.62, -0.60));`; // high on the left, a little behind
// Fog between each point and the light, and (roughly) between it and the open air around.
const F_LIGHT = vol(LIGHT + `uniform sampler3D uR;
float D(vec3 p){ return texture(uR, p).x; }
vec4 cell(vec3 p, ivec3 c){ if(length(p-0.5) > 0.5) return vec4(0.0);
  float near = D(p); for(int i=0;i<8;i++) near = max(near, D(p + (vec3(i&1, (i>>1)&1, i>>2)-0.5)*2.4/uN));
  if(near == 0.0) return vec4(0.0);
  float t = 0.0, a = 0.0, s = 0.014, x = 0.007;
  for(int i=0;i<18;i++){ t += D(p + L*x)*s; x += s; s *= 1.08; }
  for(int i=0;i<8;i++){ vec3 d = normalize(vec3((i&1)*2-1, (i&2)-1, ((i>>2)&1)*2-1)); for(int j=0;j<2;j++) a += D(p + d*(0.035 + 0.07*float(j)))*0.07; }
  return vec4(t, a/8.0, near, 0.0); }`);

const F_VIEW = `#version 300 es
precision highp float; precision highp sampler3D;
${FINE}
uniform sampler3D uR, uL; uniform vec2 uRes; uniform vec3 uKey, uSky; uniform float uSteps, uRough; out vec4 o;
${LIGHT}
const float SIGMA = 95.0; // extinction per box width at full density
float hg(float c, float g){ return (1.0-g*g)/pow(1.0+g*g-2.0*g*c, 1.5); }
void main(){
  vec2 q = (gl_FragCoord.xy*2.0 - uRes)/min(uRes.x, uRes.y);
  vec3 eye = vec3(0,0,3.6), d = normalize(vec3(q*0.44, 0.0) - eye);
  float b = dot(eye, d), h = b*b - dot(eye,eye) + 0.249; if(h <= 0.0){ o = vec4(0,0,0,1); return; }
  h = sqrt(h); float t = -b - h, end = -b + h, dt = 0.98/uSteps;
  t += dt*fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float c = dot(d, L);
  // Three scattering orders: each reaches deeper and remembers less of its direction.
  float p0 = mix(hg(c, 0.72), hg(c, -0.18), 0.45), p1 = mix(hg(c, 0.36), 1.0, 0.4), p2 = 1.0;
  vec3 col = vec3(0.0); float T = 1.0;
  for(int i=0;i<160;i++){ if(t > end || T < 0.012) break;
    vec3 p = eye + d*t + 0.5; vec3 l = texture(uL, p).xyz;
    if(l.z < 1e-5){ t += 2.0*dt; continue; }
    float r = texture(uR, p).x;
    if(r > 1e-5){
      // The smallest eddies, finer than any grid, only where wet and dry air meet.
      if(r < 0.7 && T > 0.08) r = max(0.0, r + uRough*1.5*(abs(fine(p, 5.7).w) - 0.19)*min(0.6, r*4.0)*(0.7 - r));
      float s = SIGMA*r, tau = SIGMA*l.x;
      vec3 e = uKey*(2.2*p0*exp(-tau) + 1.0*p1*exp(-0.32*tau) + 0.16*p2*exp(-0.10*tau)) + uSky*0.10*exp(-0.5*SIGMA*l.y);
      float a = exp(-s*dt); col += T*(1.0 - a)*e; T *= a; }
    t += dt*mix(1.0, 0.4, T*smoothstep(0.5, 0.1, r)); }
  col *= 0.55;
  col = col*(1.0 + col*0.12)/(1.0 + col*0.72);           // film shoulder, so lit folds keep their modelling
  col = pow(col, vec3(1.0/2.2));
  col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233)))*43758.5453) - 0.5)/255.0;
  o = vec4(col, 1.0); }`;

// stir  buoy  drag swirl calm | gasp  feed  dry  rad  haze eddy rough | how much the voice acts
const KEYS = ['stir', 'buoy', 'drag', 'swirl', 'calm', 'gasp', 'feed', 'dry', 'rad', 'haze', 'eddy', 'rough', 'draw', 'push'];
const STATES = {
  idle:      [0.09, 0.03, 1.00, 1.0, 0.0,  0.0, 1.2, 0.36, 0.235, 0.0, 0.03, 0.70, 0.0, 0.0],
  listening: [0.05, 0.02, 1.20, 1.0, 5.0, -0.5, 1.8, 0.45, 0.212, 0.6, 0.03, 0.60, 1.0, 0.0],
  thinking:  [0.24, 0.30, 0.90, 1.2, 0.0,  0.0, 2.2, 0.60, 0.230, 0.0, 0.03, 0.62, 0.0, 0.0],
  speaking:  [0.09, 0.03, 1.60, 2.2, 0.0,  0.0, 3.0, 0.9, 0.210, 0.0, 0.04, 0.72, 0.0, 1.0],
};

export function createMist(canvas, { dpr, seed = 1, manual = false, colors = 'dusk' } = {}) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('Mist needs WebGL2');
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('Mist needs float render targets');
  const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('Mist: ' + gl.getShaderInfoLog(s)); return s; };
  const vs = shader(gl.VERTEX_SHADER, VS), programs = [];
  const program = (src) => { const p = gl.createProgram(), fs = shader(gl.FRAGMENT_SHADER, src);
    gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p); gl.deleteShader(fs);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Mist: ' + gl.getProgramInfoLog(p));
    const u = {}, units = {}; let unit = 0; gl.useProgram(p);
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const a = gl.getActiveUniform(p, i), name = a.name.replace('[0]', ''); u[name] = gl.getUniformLocation(p, a.name);
      if (a.type === gl.SAMPLER_3D) { units[name] = unit; gl.uniform1i(u[name], unit++); }
    }
    const P = { p, u, units }; programs.push(P); return P; };
  const targets = [];
  const volume = (n, one, wrap = gl.CLAMP_TO_EDGE) => {
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, tex);
    gl.texStorage3D(gl.TEXTURE_3D, 1, one ? gl.R16F : gl.RGBA16F, n, n, n);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, k, wrap);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const fbos = [];
    const k = one ? 8 : 4, at = [...Array(k).keys()];
    for (let z = 0; z < n; z += k) { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      for (const i of at) gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, tex, 0, z + i);
      gl.drawBuffers(at.map((i) => gl.COLOR_ATTACHMENT0 + i)); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); fbos.push(f); }
    const T = { tex, fbos, n, k }; targets.push(T); return T; };
  const pair = (n, one) => ({ a: volume(n, one), b: volume(n, one), swap() { [this.a, this.b] = [this.b, this.a]; } });

  gl.bindVertexArray(gl.createVertexArray()); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
  const G = { table: program(F_TABLE), curl: program(F_CURL), air: program(F_AIR), div: program(F_DIV), pres: program(F_PRES), proj: program(F_PROJ),
    carry: program(F_CARRY), moist: program(F_MOIST), fog: program(F_FOG), light: program(F_LIGHT), view: program(F_VIEW) };
  const table = volume(NT, false, gl.REPEAT), vel = pair(NV), pres = pair(NV, true), moist = pair(NF, true), c0 = pair(NV), c1 = pair(NV);
  const curl = volume(NV), div = volume(NV, true), fog = volume(NR, true), lit = volume(NL);

  function set(P, vals) {
    gl.useProgram(P.p);
    for (const k in vals) { const v = vals[k], loc = P.u[k]; if (loc === undefined) continue;
      if (v.tex) { gl.activeTexture(gl.TEXTURE0 + P.units[k]); gl.bindTexture(gl.TEXTURE_3D, v.tex); }
      else if (typeof v === 'number') gl.uniform1f(loc, v);
      else if (v.length === 2) gl.uniform2fv(loc, v); else if (v.length === 3) gl.uniform3fv(loc, v); else gl.uniform4fv(loc, v); }
  }
  function fill(P, target, vals) {
    set(P, vals); gl.uniform1f(P.u.uN, target.n); gl.viewport(0, 0, target.n, target.n);
    for (let i = 0; i < target.fbos.length; i++) { gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbos[i]); gl.uniform1f(P.u.uLayer, i * target.k); gl.drawArrays(gl.TRIANGLES, 0, 3); }
  }
  fill(G.table, table, { uSeed: seed % 997 });

  let rs = (seed * 2654435761) >>> 0 || 1;
  const rnd = () => { rs ^= rs << 13; rs ^= rs >>> 17; rs ^= rs << 5; return (rs >>> 0) / 4294967296; };
  let state = 'idle', ext = null, time = rnd() * 50, gen = 0, off = [rnd(), rnd()], breath = 0, breathTo = 0, breathAt = 0;
  const S = {}, SV = {}; KEYS.forEach((k, i) => { S[k] = STATES.idle[i]; SV[k] = 0; });
  const tint = { key: linear(MIST_PRESETS.dusk.key), sky: linear(MIST_PRESETS.dusk.sky) }, tintV = { key: [0, 0, 0], sky: [0, 0, 0] }, tintTo = { ...tint };
  function pick(value) { const c = typeof value === 'string' ? Object.hasOwn(MIST_PRESETS, value) && MIST_PRESETS[value] : value; if (c) for (const k of ['key', 'sky']) tintTo[k] = linear(c[k]) || tintTo[k]; }
  const settle = () => { for (const k in tint) { tint[k] = tintTo[k].slice(); tintV[k].fill(0); } };
  pick(colors); settle();
  let level = 0, slow = 0, armed = true, sylT = 0, sylV = 0, sylEnd = 0, slot = 0, golden = rnd() * 6.28;
  const pos = new Float32Array(PUFFS * 4).fill(0.5), dir = new Float32Array(PUFFS * 4), puffs = [];

  function voice() { // stand-in speech when nothing is connected: syllables, words and pauses
    if (time > sylEnd) { const gap = sylT > 0; sylT = gap ? 0 : rnd() < 0.14 ? 0 : 0.5 + 0.5 * rnd(); sylEnd = time + (sylT ? 0.12 + 0.12 * rnd() : gap && rnd() < 0.8 ? 0.07 + 0.08 * rnd() : 0.45 + 0.4 * rnd()); }
    sylV += (sylT - sylV) * (1 - Math.exp(-STEP / (sylT > sylV ? 0.035 : 0.07)));
    return { level: sylV, low: sylV, mid: sylV, high: 0 };
  }
  function syllable(strength) { // a breath released inside the cloud: five unequal pushes, well apart
    golden += 2.399 + 0.5 * (rnd() - 0.5);
    for (let i = 0; i < 5; i++) {
      const z = 0.85 - 0.3 * i + 0.2 * (rnd() - 0.5), a = golden + i * 2.399 + 0.5 * (rnd() - 0.5), r = Math.sqrt(1 - z * z), d = [r * Math.cos(a), r * Math.sin(a), z];
      puffs[slot] = { d, s: strength * (0.7 + 0.4 * rnd()), w: 0.06 + 0.035 * rnd(), age: 0 };
      for (let k = 0; k < 3; k++) pos[slot * 4 + k] = 0.5 + d[k] * 0.15;
      pos[slot * 4 + 3] = puffs[slot].w; slot = (slot + 1) % PUFFS;
    }
  }

  function step() {
    time += STEP;
    const T = STATES[state];
    KEYS.forEach((k, i) => { const w = 7.5, e = Math.exp(-w * STEP), d = S[k] - T[i], m = (SV[k] + w * d) * STEP; S[k] = T[i] + (d + m) * e; SV[k] = (SV[k] - w * m) * e; });
    for (const k in tint) for (let i = 0; i < 3; i++) { const w = 9, e = Math.exp(-w * STEP), d = tint[k][i] - tintTo[k][i], m = (tintV[k][i] + w * d) * STEP; tint[k][i] = tintTo[k][i] + (d + m) * e; tintV[k][i] = (tintV[k][i] - w * m) * e; }
    const v = ext || voice(), raw = Math.min(1, Math.max(0, v.level || 0));
    level += (raw - level) * (1 - Math.exp(-STEP / (raw > level ? 0.025 : 0.12)));
    slow += (raw - slow) * (1 - Math.exp(-STEP / 0.22));
    if (armed && raw > 0.18 && raw > slow * 1.15) { if (S.push > 0.05) syllable(0.4 + 0.9 * raw); armed = false; }
    if (!armed && raw < slow * 0.92) armed = true;
    for (let i = 0; i < PUFFS; i++) { const p = puffs[i]; if (!p) continue; p.age += STEP;
      const x = p.age / 0.05, g = x * Math.exp(1 - x) * p.s * S.push; // a quick push that dies away
      for (let k = 0; k < 3; k++) dir[i * 4 + k] = p.d[k] * 27 * g; dir[i * 4 + 3] = 22 * g; }
    if (time > breathAt) { breathTo = rnd() * 2 - 1; breathAt = time + 2.2 + 2.6 * rnd(); }
    breath += (breathTo - breath) * (1 - Math.exp(-STEP / 1.4));

    // The fine eddies are renewed in two overlapping generations.
    const life = 4.2 - 2.6*Math.min(1, S.stir*3.4 - 0.3 + S.push + 0.6*S.draw), was = gen; gen = (gen + STEP / life) % 1;
    const r0 = gen < was, r1 = was < 0.5 && gen >= 0.5;
    if (r0) off[0] = rnd(); if (r1) off[1] = rnd();
    const w0 = 1 - Math.abs(2 * gen - 1), GEN = [w0, 1 - w0, off[0], off[1]];
    const uDt = STEP;
    fill(G.curl, curl, { uV: vel.a });
    fill(G.air, vel.b, { uV: vel.a, uW: curl, uF: moist.a, uT: table, uDt, uTime: time, uStir: S.stir, uBuoy: S.buoy, uDrag: S.drag, uSwirl: S.swirl, uCalm: S.calm, uPos: pos, uDir: dir });
    vel.swap();
    fill(G.div, div, { uV: vel.a, uPos: pos, uDir: dir, uGasp: S.gasp * (0.3 + 3.2 * level * S.draw) + 0.10 * breath * (1 - S.push) });
    for (let i = 0; i < JACOBI; i++) { fill(G.pres, pres.b, { uP: pres.a, uD: div }); pres.swap(); }
    fill(G.proj, vel.b, { uP: pres.a, uV: vel.a }); vel.swap();
    fill(G.carry, c0.b, { uC: c0.a, uV: vel.a, uDt, uReset: +r0 }); c0.swap();
    fill(G.carry, c1.b, { uC: c1.a, uV: vel.a, uDt, uReset: +r1 }); c1.swap();
    fill(G.moist, moist.b, { uF: moist.a, uV: vel.a, uC0: c0.a, uC1: c1.a, uT: table, uGen: GEN, uDt, uEddy: S.eddy, uTime: time,
      uFeed: S.feed * (1 + 1.5 * level * S.draw), uDry: S.dry, uRad: S.rad * (1 + 0.03 * breath), uHaze: S.haze * (0.2 + 2.5 * level) * S.draw, uPos: pos, uDir: dir });
    moist.swap(); step.GEN = GEN;
  }

  // Fog has no hard edge, so 1.5 pixels per CSS pixel looks the same as 2 and costs about half.
  let quality = 1, late = 0;
  function draw() {
    const D = Math.min(dpr || Math.min(window.devicePixelRatio || 1, 1.5), 2) * quality, w = Math.max(1, Math.round((canvas.clientWidth || canvas.width / D) * D)), h = Math.max(1, Math.round((canvas.clientHeight || canvas.height / D) * D));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    fill(G.fog, fog, { uF: moist.a, uV: vel.a, uC0: c0.a, uC1: c1.a, uT: table, uGen: step.GEN, uRough: S.rough });
    fill(G.light, lit, { uR: fog });
    set(G.view, { uR: fog, uL: lit, uRes: [w, h], uKey: tint.key, uSky: tint.sky, uSteps: Math.min(w, h) < 200 ? 56 : 84, uRough: Math.min(w, h) < 200 ? 0 : S.rough, uC0: c0.a, uC1: c1.a, uT: table, uGen: step.GEN });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  let onScreen = true, held = false;
  let raf = 0, last = 0, acc = 0, seen = true, dead = false, io = null;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  // Warming up takes many steps. Live, they are spread over frames so the page never freezes; `ready` says when the first real picture is up.
  let left = !manual && !still.matches ? 200 : 0, up; const ready = new Promise((ok) => { up = ok; });
  const warming = () => { if (left <= 0) return false; const t0 = performance.now(); for (let i = 0; i < 3 && left > 0 && performance.now() - t0 < 9; i++, left--) step(); if (left <= 0) { draw(); up(); } return true; };
  function frame(now) {
    raf = 0; if (dead || !seen || document.hidden || still.matches) return;
    if (warming()) { last = 0; raf = requestAnimationFrame(frame); return; }
    // A machine that keeps missing frames gets a slightly coarser picture, not a slower cloud.
    late += ((last && now - last > 21 ? 1 : 0) - late) * 0.02; if (late > 0.6 && quality > 0.5) { quality *= 0.8; late = 0; }
    acc += last ? Math.min((now - last) / 1000, 0.05) : STEP; last = now;
    let n = 0; while (acc >= STEP * 0.98 && n < 2) { step(); acc -= STEP; n++; }
    if (acc > STEP) acc = 0;
    if (n) draw();
    raf = requestAnimationFrame(frame);
  }
  const wake = () => { if (!manual && !raf && !dead && seen && !document.hidden && !still.matches) { last = 0; raf = requestAnimationFrame(frame); } };
  const onStill = () => { if (still.matches) draw(); wake(); };
  if (left <= 0) { for (let i = 0; i < 200; i++) step(); draw(); up(); } // the cloud has formed before it is seen
  if (!manual) {
    io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; seen = onScreen && !held; wake(); }); io.observe(canvas);
    document.addEventListener('visibilitychange', wake); still.addEventListener('change', onStill); wake();
  }
  return {
    ready,
    get state() { return state; },
    setState(s) { if (STATES[s]) state = s; },
    setColors(value) { pick(value); if (still.matches && !manual) { settle(); draw(); } },
    setAudio(a) { ext = a; },
    advance(seconds) { for (let i = Math.round(seconds / STEP); i > 0; i--) step(); draw(); },
    setPaused(v) { held = !!v; seen = onScreen && !held; wake(); },
    dispose() { if (dead) return; dead = true; cancelAnimationFrame(raf); io?.disconnect(); document.removeEventListener('visibilitychange', wake); still.removeEventListener('change', onStill);
      for (const t of targets) { gl.deleteTexture(t.tex); t.fbos.forEach((f) => gl.deleteFramebuffer(f)); } programs.forEach((p) => gl.deleteProgram(p.p)); gl.deleteShader(vs); },
    _gl: gl, _step: step, _draw: draw,
  };
}
