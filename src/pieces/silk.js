// Forma, MIT licence. https://github.com/bhanukowshik-cpu/forma-orbs
/**
 * Forma Silk v0.2: heavy silk satin gathered round a pocket of air, lit by one window. Dependency-free WebGL2.
 * cloth.js simulates the sheet; this file smooths it (cubic B-spline over the thread grid) and lights it.
 * Light: the window is sampled as a real area light with a shadow map per sample; the rest of the room is sampled the same way
 * from 24 directions, so folds shade each other. Satin: warp floats and weft each reflect along their own thread direction.
 */
import WORKER from './silk-worker.js';
import { Cloth, NU, NV, N } from './silk-cloth.js';

const FINE = 2, FU = (NU - 1) * FINE + 1, FV = (NV - 1) * FINE + 1, KEYS = 12, ROOM = 24, EXT = 1.62;
const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DShadow;
`;
const WEAVE = `
const ivec2 S = ivec2(${NU}, ${NV});
vec3 at(int i, int j) { // past an edge the cloth carries straight on
  ivec2 c = ivec2(i, j), b = clamp(c, ivec2(0), S - 1); vec3 p = texelFetch(uPos, b, 0).xyz; if (b == c) return p;
  return 2. * p - texelFetch(uPos, clamp(2 * b - c, ivec2(0), S - 1), 0).xyz; }
vec4 w(float t) { float s = 1. - t; return vec4(s*s*s, 3.*t*t*t - 6.*t*t + 4., 3.*s*s*s - 6.*s*s + 4., t*t*t) / 6.; }
vec4 dw(float t) { float s = 1. - t; return vec4(-s*s, 3.*t*t - 4.*t, -3.*s*s + 4.*s, t*t) / 2.; }
`;
const SPLINE = HEAD + `
uniform sampler2D uPos; layout(location=0) out vec4 oP; layout(location=1) out vec4 oU; layout(location=2) out vec4 oV;
${WEAVE}void main() {
  vec2 g = floor(gl_FragCoord.xy) / ${FINE}.; ivec2 b = ivec2(floor(g)); vec2 f = g - vec2(b);
  vec4 wu = w(f.x), wv = w(f.y), du = dw(f.x), dv = dw(f.y); vec3 P = vec3(0), U = vec3(0), V = vec3(0);
  for (int j = 0; j < 4; j++) { vec3 r = vec3(0), d = vec3(0); for (int i = 0; i < 4; i++) { vec3 q = at(b.x + i - 1, b.y + j - 1); r += wu[i] * q; d += du[i] * q; } P += wv[j] * r; U += wv[j] * d; V += dv[j] * r; }
  oP = vec4(P, 1); oU = vec4(U, 0); oV = vec4(V, 0);
}`;
const QUAD = HEAD + `void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0, 1); }`;
/** Shadow tiles: one instance of the cloth per light direction, all in one atlas. */
const TILEV = HEAD + `
uniform sampler2D uP; uniform vec3 uDir[${ROOM}]; uniform ivec2 uGrid; uniform int uStep; const ivec2 F = ivec2(${FU}, ${FV});
void basis(vec3 d, out vec3 r, out vec3 u) { r = normalize(cross(abs(d.y) > .9 ? vec3(1,0,0) : vec3(0,1,0), d)); u = cross(d, r); }
void main() {
  int n = (F.x - 1) / uStep, i = gl_VertexID % (n + 1), j = gl_VertexID / (n + 1); vec3 P = texelFetch(uP, ivec2(min(i * uStep, F.x - 1), min(j * uStep, F.y - 1)), 0).xyz;
  vec3 d = uDir[gl_InstanceID], r, u; basis(d, r, u); vec2 t = vec2(gl_InstanceID % uGrid.x, gl_InstanceID / uGrid.x);
  vec2 q = clamp(vec2(dot(P, r), dot(P, u)) / ${EXT}, -.995, .995) * .5 + .5; gl_Position = vec4((t + q) / vec2(uGrid) * 2. - 1., -dot(P, d) / ${EXT}, 1); }`;
const NONE = HEAD + `void main() {}`;
const SEE = `
void basis(vec3 d, out vec3 r, out vec3 u) { r = normalize(cross(abs(d.y) > .9 ? vec3(1,0,0) : vec3(0,1,0), d)); u = cross(d, r); }
float see(sampler2DShadow m, vec3 P, vec3 d, int k, ivec2 g, float bias) {
  vec3 r, u; basis(d, r, u); vec2 q = clamp(vec2(dot(P, r), dot(P, u)) / ${EXT}, -.99, .99) * .5 + .5; vec2 t = vec2(k % g.x, k / g.x);
  return texture(m, vec3((t + q) / vec2(g), (-dot(P, d) / ${EXT}) * .5 + .5 - bias)); }
float soft(sampler2DShadow m, vec3 P, vec3 d, int k, ivec2 g, float bias, vec2 e) { // four taps, turned per pixel, about half the gap between window samples
  vec3 r, u; basis(d, r, u); vec3 a = r * e.x + u * e.y, b = u * e.x - r * e.y; return (see(m, P + a, d, k, g, bias) + see(m, P - a, d, k, g, bias) + see(m, P + b * .5, d, k, g, bias) + see(m, P - b * .5, d, k, g, bias)) * .25; }`;
/** Light arriving at every point of the cloth from the room: visible sky in 24 directions, for the outer and inner face. */
const ROOMF = HEAD + `
uniform sampler2D uP, uDu, uDv; uniform sampler2DShadow uMap; uniform vec3 uDir[${ROOM}]; uniform float uSky[${ROOM}]; out vec4 o; ${SEE}
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy); vec3 P = texelFetch(uP, c, 0).xyz, N = normalize(cross(texelFetch(uDu, c, 0).xyz, texelFetch(uDv, c, 0).xyz)); vec4 s = vec4(0);
  for (int k = 0; k < ${ROOM}; k++) { float n = dot(N, uDir[k]), v = see(uMap, P + N * sign(n) * .022, uDir[k], k, ivec2(6, 4), .003) * abs(n); s += n > 0. ? vec4(v * uSky[k], v, 0, 0) : vec4(0, 0, v * uSky[k], v); }
  o = s * 4. / ${ROOM}.; }`;
const BODYV = HEAD + `
uniform sampler2D uP, uRoom; uniform vec3 uView; const ivec2 F = ivec2(${FU}, ${FV}); centroid out vec3 vP; centroid out vec4 vR; centroid out vec2 vT; // centroid: an edge pixel is lit where the cloth is, not just past it
void main() {
  int i = gl_VertexID % F.x, j = gl_VertexID / F.x; ivec2 c = ivec2(i, j);
  vP = texelFetch(uP, c, 0).xyz; vR = texelFetch(uRoom, c, 0); vT = vec2(i, j) / ${FINE}.;
  float z = uView.x - vP.z; gl_Position = vec4((vP.xy - vec2(0, uView.z)) * uView.y, (z - uView.x) / 2. * z, z); }`;
const BODYF = HEAD + `
centroid in vec3 vP; centroid in vec4 vR; centroid in vec2 vT; out vec4 o;
uniform vec3 uView, uDir[${KEYS}], uLamp[${KEYS}], uLight[${KEYS}], uDye, uSheen; uniform sampler2DShadow uKey; uniform vec2 uRough; uniform float uSoft, uThin, uBias, uGrain, uDiff, uShown; uniform sampler2D uPos; ${WEAVE} ${SEE}
float h1(vec2 p) { p = fract(p * vec2(.1031, .11369)); p += dot(p, p.yx + 19.19); return fract(p.x * p.y * 43.7); }
float vn(vec2 p) { vec2 i = floor(p), f = p - i; f = f*f*(3. - 2.*f); i = mod(i, 4096.); return mix(mix(h1(i), h1(i + vec2(1,0)), f.x), mix(h1(i + vec2(0,1)), h1(i + vec2(1,1)), f.x), f.y) * 2. - 1.; }
// a bundle of parallel fibres: tight along the thread, broad across it
float lobe(vec3 T, vec3 B, vec3 N, vec3 V, vec3 L, float at, float ab) {
  vec3 H = normalize(V + L); float x = dot(H, T) / at, y = dot(H, B) / ab, n = max(dot(H, N), 0.), q = x*x + y*y + n*n, D = 1. / (3.14159 * at * ab * q * q);
  vec3 l = vec3(at * dot(L, T), ab * dot(L, B), dot(L, N)), v = vec3(at * dot(V, T), ab * dot(V, B), dot(V, N));
  return D * .5 / (l.z * length(v) + max(v.z, .02) * length(l) + 1e-4); }
void main() {
  vec3 vU = vec3(0), vV = vec3(0); { // the surface itself, not the mesh: exact slope of the spline at this pixel
    ivec2 b = ivec2(floor(vT)); vec2 f = vT - vec2(b); vec4 wu = w(f.x), wv = w(f.y), du = dw(f.x), dv = dw(f.y);
    for (int j = 0; j < 4; j++) { vec3 r = vec3(0), d = vec3(0); for (int i = 0; i < 4; i++) { vec3 q = at(b.x + i - 1, b.y + j - 1); r += wu[i] * q; d += du[i] * q; } vU += wv[j] * d; vV += dv[j] * r; } }
  vec3 V = normalize(vec3(0, uView.z, uView.x) - vP), U = normalize(vU), G = cross(vU, vV); vec3 N = normalize(G); vec4 room = vR;
  // which face is towards us is the cloth's own business: asking the smoothed slope gives the wrong answer right at a fold,
  // which lit single pixels from behind and drew dark stitches along the edge
  if (!gl_FrontFacing) { N = -N; room = room.zwxy; }
  N = normalize(N + V * max(0., .02 - dot(N, V)));
  // thread directions, cut slightly on the bias; fine slubs run along each warp float
  vec3 W = normalize(cross(N, U)), T = normalize(U * cos(uBias) + W * sin(uBias)); T = normalize(T - N * dot(T, N)); vec3 B = cross(N, T);
  float hem = min(vT.x, float(S.x - 1) - vT.x); hem = 1. - smoothstep(0., .42, hem); vec3 Hn = normalize(U * (vT.x > 9. ? 1. : -1.)); // a narrow rolled hem finishes each cut edge
  vec3 NN = normalize(N + Hn * hem * hem * 1.6 - Hn * .5 * smoothstep(0., .5, hem) * (1. - smoothstep(.5, 1., hem)));
  vec2 th = mat2(cos(uBias), -sin(uBias), sin(uBias), cos(uBias)) * vT; float fw = max(length(dFdx(th)), length(dFdy(th)));
  float g1 = vn(th * vec2(2.2, 22.)) * smoothstep(.07, .02, fw), g2 = vn(th * vec2(.8, 7.) + 40.) * smoothstep(.2, .06, fw);
  vec3 Nt = normalize(NN + uGrain * (B * (g1 + .7 * g2) + T * .25 * g2));
  T = normalize(T - Nt * dot(T, Nt)); B = cross(Nt, T);
  float turn = 6.283 * h1(gl_FragCoord.xy + 17.); vec3 sum = vec3(0); float nv = max(dot(Nt, V), .02);
  for (int k = 0; k < ${KEYS}; k++) {
    vec3 D = uLamp[k] - vP; float r2 = dot(D, D); vec3 L = D / sqrt(r2); float n = dot(Nt, L), ng = dot(N, L), fall = 25. / r2;
    float s = soft(uKey, vP + N * (ng > 0. ? .016 : -.016), uDir[k], k, ivec2(4, 3), .004, .02 * vec2(cos(turn + float(k)), sin(turn + float(k))));
    if (n > 0.) {
      float F = .045 + .955 * pow(1. - max(dot(normalize(V + L), L), 0.), 5.);
      float sp = lobe(T, B, Nt, V, L, uRough.x, uRough.y) * 1. + lobe(B, T, Nt, V, L, uRough.x * 1.6, uRough.y) * .22;
      sum += uLight[k] * fall * s * n * (uDiff * uDye / 3.14159 + sp * uSoft * mix(uSheen, vec3(1), clamp(F - .045, 0., 1.)) * (F / .045) * .1);
    } else sum += uLight[k] * fall * s * -n * uThin * uDye * uDye / 3.14159; // one layer lets a little light through
  }
  vec3 open = vec3(room.y); vec3 many = open / (1. - uDye * .8 * (1. - open)); // light bounced between facing folds picks up the dye
  sum += room.x * uDye * many / max(open, .05) * (.6 + .4 * pow(1. - nv, 3.));
  vec3 c = 1. - exp(-sum * uShown); c = pow(c, vec3(1. / 2.2));
  o = vec4(c + (h1(gl_FragCoord.xy) - .5) / 255., 1); }`;

const norm = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
/** The studio: a tall window up and to the left, a narrow one far behind on the right, a dim room. */
function studio() {
  const lamps = [], light = [], C = [-3.3, 3.1, 3.0], n = norm(C), r = norm([n[2], 0, -n[0]]), u = [n[1] * r[2] - n[2] * r[1], n[2] * r[0] - n[0] * r[2], n[0] * r[1] - n[1] * r[0]];
  for (let j = 0; j < 4; j++) for (let i = 0; i < 2; i++) { const a = (i - 0.5) * 1.0, b = (j - 1.5) * 0.85; lamps.push(C.map((c, k) => c + r[k] * a + u[k] * b)); light.push([1, 0.97, 0.93].map((c) => c * 0.62)); }
  for (let j = 0; j < 4; j++) { lamps.push([4.2, -1.2 + j * 0.95, -2.6]); light.push([1, 0.95, 0.9].map((c) => c * 0.24)); }
  return { lamps, light, dirs: lamps.map(norm) };
}
function roomDirs() {
  const d = [], sky = []; for (let i = 0; i < ROOM; i++) { const y = 1 - (2 * i + 1) / ROOM, r = Math.sqrt(1 - y * y), a = i * 2.399963; const v = [r * Math.cos(a), y, r * Math.sin(a)]; d.push(v); sky.push(0.004 + 0.1 * Math.max(0, v[0] * -0.5 + v[1] * 0.6 + v[2] * 0.45) ** 1.5); } return { d, sky };
}
/** Dyes. `dye` is the colour of light that has been inside the silk, `sheen` that of light glancing off its floats (both linear). */
export const SILK_PRESETS = {
  champagne: { dye: [0.84, 0.58, 0.37], sheen: [1.0, 0.88, 0.73] },
  pearl: { dye: [0.86, 0.79, 0.72], sheen: [1.0, 0.96, 0.92] },
  midnight: { dye: [0.035, 0.08, 0.27], sheen: [0.27, 0.40, 0.76] },
  sage: { dye: [0.30, 0.40, 0.25], sheen: [0.80, 0.94, 0.74] },
  graphite: { dye: [0.05, 0.05, 0.056], sheen: [0.47, 0.485, 0.52] },
};
/** A preset name or one hex colour, as a dye. */
function dyeOf(value) {
  if (Object.hasOwn(SILK_PRESETS, value)) return SILK_PRESETS[value];
  const h = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value)?.[1]; if (!h) throw RangeError('Unknown colour: ' + value + '. Use a preset name or a hex colour.');
  const s = h.length === 3 ? [...h].map((c) => c + c).join('') : h, dye = [0, 2, 4].map((i) => Math.min(0.88, Math.max(0.015, (parseInt(s.slice(i, i + 2), 16) / 255) ** 2.2)));
  const top = Math.max(...dye); return { dye, sheen: dye.map((c) => 0.28 + 0.72 * Math.sqrt(c / top)) }; // the glancing light keeps only part of the dye
}

const PCF = `float pcf(sampler2D m, vec3 q) { ivec2 n = textureSize(m, 0); vec2 p = q.xy * vec2(n) - .5, f = fract(p); ivec2 i = ivec2(floor(p)), hi = n - 1;
  vec4 d = vec4(texelFetch(m, clamp(i, ivec2(0), hi), 0).r, texelFetch(m, clamp(i + ivec2(1,0), ivec2(0), hi), 0).r, texelFetch(m, clamp(i + ivec2(0,1), ivec2(0), hi), 0).r, texelFetch(m, clamp(i + 1, ivec2(0), hi), 0).r), s = step(vec4(q.z), d);
  return mix(mix(s.x, s.y, f.x), mix(s.z, s.w, f.x), f.y); }
`;
function comparesDepth(gl) {
  const t = gl.createTexture(), f = gl.createFramebuffer(), p = gl.createProgram(), px = new Uint8Array(4);
  gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, 4, 4, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0); gl.drawBuffers([gl.NONE]); gl.clearDepth(0.5); gl.clear(gl.DEPTH_BUFFER_BIT); gl.clearDepth(1);
  const c = gl.createTexture(), g = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, c); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); gl.bindFramebuffer(gl.FRAMEBUFFER, g); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, c, 0); gl.bindTexture(gl.TEXTURE_2D, t);
  for (const [k, src] of [[gl.VERTEX_SHADER, '#version 300 es\nvoid main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}'], [gl.FRAGMENT_SHADER, '#version 300 es\nprecision highp float;precision highp sampler2DShadow;uniform sampler2DShadow m;out vec4 o;void main(){o=vec4(textureLod(m,vec3(.5,.5,.2),0.),textureLod(m,vec3(.5,.5,.8),0.),0.,1.);}']]) { const x = gl.createShader(k); gl.shaderSource(x, src); gl.compileShader(x); gl.attachShader(p, x); gl.deleteShader(x); }
  gl.linkProgram(p); gl.useProgram(p); gl.viewport(0, 0, 1, 1); gl.disable(gl.DEPTH_TEST); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteProgram(p); gl.deleteTexture(t); gl.deleteTexture(c); gl.deleteFramebuffer(f); gl.deleteFramebuffer(g); return px[0] > 200 && px[1] < 60;
}
export function createSilk(canvas, { theme = 'dark', dpr = Math.min(2, globalThis.devicePixelRatio || 1), seed = 7, manual = false, colors = 'champagne', look = {}, cloth: copt = {} } = {}) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('Silk needs WebGL2'); if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('Silk needs float render targets');
  dpr = Math.min(2, dpr); const L = { rough: [0.2, 0.46], soft: 3.2, thin: 0.25, bias: 0.3, grain: 0.017, diff: 0.55, ...look }, ink = structuredClone(dyeOf(colors));
  // Some devices (the iOS Simulator for one) cannot compare depths while reading them, and every shadow would come back black.
  // Ask once; if so, read the four depths and blend the answers here, which is what the hardware does.
  const hard = comparesDepth(gl), plain = (t) => (hard ? t : t.replaceAll('sampler2DShadow', 'sampler2D').replace('float see(', PCF + 'float see(').replace('return texture(m, vec3(', 'return pcf(m, vec3('));
  const program = (v, f) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, plain(s)); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); const u = {}; for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i--;) { const a = gl.getActiveUniform(p, i), n = a.name.replace('[0]', ''); u[n] = gl.getUniformLocation(p, a.name); } return { p, u }; };
  const spline = program(QUAD, SPLINE), tile = program(TILEV, NONE), room = program(QUAD, ROOMF), body = program(BODYV, BODYF);
  const tex = (w, h, i, f, t, filt = gl.NEAREST) => { const x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x); gl.texImage2D(gl.TEXTURE_2D, 0, i, w, h, 0, f, t, null); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filt); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filt); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return x; };
  const F32 = [gl.RGBA32F, gl.RGBA, gl.FLOAT], F16 = [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT], // directions need only half floats; three full ones are more than an iPhone can write per pixel
    posT = tex(NU, NV, ...F32), pT = tex(FU, FV, ...F32), uT = tex(FU, FV, ...F16), vT = tex(FU, FV, ...F16), rT = tex(FU, FV, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT);
  const depth = (w, h) => { const x = tex(w, h, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, hard ? gl.LINEAR : gl.NEAREST); if (hard) { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL); } return x; };
  const keyD = depth(2048, 1536), roomD = depth(1536, 1024);
  const target = (cols, d) => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); cols.forEach((c, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, c, 0)); if (d) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, d, 0); gl.drawBuffers(cols.length ? cols.map((_, i) => gl.COLOR_ATTACHMENT0 + i) : [gl.NONE]); return f; };
  const fSpline = target([pT, uT, vT]), fRoom = target([rT]), fKey = target([], keyD), fSky = target([], roomD);
  const mesh = (nu, nv) => { const a = new Uint32Array(nu * nv * 6); let k = 0; for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const q = j * (nu + 1) + i, r = q + nu + 1; a[k++] = q; a[k++] = q + 1; a[k++] = r; a[k++] = q + 1; a[k++] = r + 1; a[k++] = r; }
    const v = gl.createVertexArray(); gl.bindVertexArray(v); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, a, gl.STATIC_DRAW); gl.bindVertexArray(null); return { v, n: a.length }; };
  const fine = mesh(FU - 1, FV - 1), coarse = mesh(NU - 1, NV - 1), none = gl.createVertexArray();
  const S = studio(), R = roomDirs();
  let up = new Float32Array(4 * N), cloth = null, worker = null, busy = false, spare = null, shown = manual ? 1 : 0, ready = false, cost = 0;
  const air = { r: 1, k: 1, lean: [0, 0, 0], wave: 0, waveAt: 0, gust: 0.25, pull: 0 };

  // ---- behaviour: voice and state only ever change the air ----
  const w = { idle: 1, listening: 0, thinking: 0, speaking: 0 }; let state = 'idle', ext = null, lvl = 0, time = 0, wave = -1.35, nextSyl = 0, syl = 0, lean = [0, 0, 0], aim = [0.1, 0.1, 0.2], last = 0, breath = 0;
  let sd = (seed * 16807 + 11) >>> 0; const rnd = () => (sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0) / 4294967296;
  function speech() { // stand-in voice: syllables in phrases
    if (time > nextSyl) { syl = { t: time, d: 0.13 + 0.12 * rnd(), a: 0.55 + 0.45 * rnd() }; nextSyl = time + syl.d + 0.05 + 0.07 * rnd() + (rnd() < 0.16 ? 0.45 + 0.4 * rnd() : 0); }
    const x = syl ? (time - syl.t) / syl.d : 2; return x < 1 ? syl.a * Math.sin(Math.PI * Math.sqrt(x)) : 0; }
  let bath = dyeOf(colors);
  function dyeing(dt) { const q = 1 - Math.exp(-dt / 0.14); for (const k of ['dye', 'sheen']) for (let i = 0; i < 3; i++) ink[k][i] += (bath[k][i] - ink[k][i]) * q; }
  function voice() {
    const dt = 1 / 60; time += dt; dyeing(dt); for (const k in w) w[k] += ((k === state ? 1 : 0) - w[k]) * (1 - Math.exp(-dt / 0.22));
    const hear = w.listening + w.speaking, raw = ext ? ext.level : hear > 0.02 ? speech() : 0;
    lvl += (raw - lvl) * (1 - Math.exp(-dt / (raw > lvl ? 0.035 : 0.13)));
    if (lvl > last + 0.02 && lvl > 0.25 && time - breath > 0.16) { breath = time; const a = rnd() * 6.283; aim = [Math.cos(a) * 0.16, Math.sin(a) * 0.13, 0.05]; } last = lvl;
    for (let i = 0; i < 3; i++) lean[i] += (aim[i] * w.speaking * lvl - lean[i]) * (1 - Math.exp(-dt / 0.09));
    air.lean = lean;
    air.r = 1 + 0.012 * w.idle * Math.sin(time * 0.9) - w.listening * (0.08 + 0.13 * lvl) + w.speaking * (-0.1 + 0.42 * lvl);
    air.k = 1 + w.listening * 0.9 + w.speaking * (0.6 + 1.8 * lvl); air.gust = 0.25 * w.idle + 0.1 * w.listening + 0.12 * w.thinking + 0.2 * w.speaking;
    if (w.thinking > 0.02) { wave += dt / 1.5; if (wave > 1.35) wave = -1.35; } else wave = -1.35;
    air.wave = 0.38 * w.thinking; air.pull = w.listening * (0.14 + 0.62 * lvl); air.waveAt = wave;
  }
  const step = () => { voice(); Object.assign(cloth.air, air); cloth.step(); };
  const here = () => { cloth = new Cloth(seed, copt); Object.assign(cloth.air, air); cloth.settle(); cloth.write(up); ready = true; };
  function bind(u, t, i) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(u, i); }
  const flat = (a) => new Float32Array(a.flat());
  function render() {
    const size = Math.max(32, Math.round(canvas.clientWidth * dpr) || canvas.width); if (canvas.width !== size || canvas.height !== size) canvas.width = canvas.height = size;
    for (let i = 0; i < 6; i++) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, null); }
    gl.bindVertexArray(none); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.useProgram(spline.p); bind(spline.u.uPos, posT, 0); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, NU, NV, gl.RGBA, gl.FLOAT, up);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fSpline); gl.viewport(0, 0, FU, FV); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST); gl.useProgram(tile.p); bind(tile.u.uP, pT, 0); 
    for (const [f, W, H, gx, gy, d, st, m] of [[fKey, 2048, 1536, 4, 3, S.dirs, 1, fine], [fSky, 1536, 1024, 6, 4, R.d, FINE, coarse]]) { gl.uniform1i(tile.u.uStep, st); gl.bindVertexArray(m.v); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.viewport(0, 0, W, H); gl.clear(gl.DEPTH_BUFFER_BIT); gl.uniform3fv(tile.u.uDir, flat(d)); gl.uniform2i(tile.u.uGrid, gx, gy); gl.drawElementsInstanced(gl.TRIANGLES, m.n, gl.UNSIGNED_INT, 0, d.length); }
    gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(none); gl.useProgram(room.p); bind(room.u.uP, pT, 0); bind(room.u.uDu, uT, 1); bind(room.u.uDv, vT, 2); bind(room.u.uMap, roomD, 3); gl.uniform3fv(room.u.uDir, flat(R.d)); gl.uniform1fv(room.u.uSky, new Float32Array(R.sky));
    gl.bindFramebuffer(gl.FRAMEBUFFER, fRoom); gl.viewport(0, 0, FU, FV); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, size, size); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const u = body.u; gl.useProgram(body.p); bind(u.uP, pT, 0); bind(u.uPos, posT, 1); bind(u.uRoom, rT, 3); bind(u.uKey, keyD, 4);
    gl.uniform3f(u.uView, 7, 3.95, -0.02); gl.uniform3fv(u.uDir, flat(S.dirs)); gl.uniform3fv(u.uLamp, flat(S.lamps)); gl.uniform3fv(u.uLight, flat(S.light)); gl.uniform3fv(u.uDye, ink.dye); gl.uniform3fv(u.uSheen, ink.sheen);
    gl.uniform2fv(u.uRough, L.rough); gl.uniform1f(u.uSoft, L.soft); gl.uniform1f(u.uThin, L.thin); gl.uniform1f(u.uBias, L.bias); gl.uniform1f(u.uGrain, L.grain); gl.uniform1f(u.uDiff, L.diff); gl.uniform1f(u.uShown, shown * shown);
    gl.bindVertexArray(fine.v); gl.drawElements(gl.TRIANGLES, fine.n, gl.UNSIGNED_INT, 0);
  }
  const advance = (s) => { if (!cloth) here(); for (let i = Math.round(s * 60); i > 0; i--) step(); cloth.write(up); render(); };
  let onScreen = true, held = false;
  const calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches; let raf = 0, prev = 0, debt = 0, seen = true, gone = false, io = null;
  const loop = (now) => { raf = 0; if (!seen || gone || document.hidden) return; debt = Math.min(2.5 / 60, debt + (now - prev) / 1000); prev = now;
    if (ready) {
      let n = 0; if (!busy) while (debt >= 0.9 / 60 && n < 2) { voice(); debt -= 1 / 60; n++; if (cloth) { Object.assign(cloth.air, air); cloth.step(); } }
      if (n && worker) { busy = true; worker.postMessage({ air, n, buf: spare }, spare ? [spare.buffer] : []); spare = null; } else if (n) { cloth.write(up); fresh = true; }
      if (shown < 1) { shown = Math.min(1, shown + 1 / 40); fresh = true; }
      if (fresh) { fresh = false; render(); }
    }
    raf = requestAnimationFrame(loop); };
  let fresh = false;
  const wake = () => { if (!raf && seen && !calm && !manual && !gone && !document.hidden) { prev = performance.now(); raf = requestAnimationFrame(loop); } };
  if (manual || calm) { shown = 1; here(); render(); }
  else {
    const local = () => { worker?.terminate(); worker = null; busy = false; if (!cloth) here(); };
    try { worker = new Worker(URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' }))); worker.onerror = local;
      worker.onmessage = ({ data }) => { spare = up; up = data.out; cost = data.cost; busy = false; ready = fresh = true; }; worker.postMessage({ seed, opt: copt }); } catch { local(); }
    io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; seen = onScreen && !held; wake(); }); io.observe(canvas); document.addEventListener('visibilitychange', wake); wake();
  }
  return {
    get cost() { return cost; }, look: L, advance, render,
    setState(s) { if (!(s in w)) throw RangeError('Unknown state: ' + s); state = s; if (calm && !manual) advance(2); },
    /** A preset name from SILK_PRESETS or one hex colour; the cloth takes the new dye in about half a second. */
    setColors(v) { bath = dyeOf(v); if (calm && !manual) { dyeing(9); render(); } },
    setAudio(a) { ext = a == null ? null : typeof a === 'number' ? { level: a } : a; },
    setPaused(v) { held = !!v; seen = onScreen && !held; wake(); },
    dispose() { gone = true; worker?.terminate(); cancelAnimationFrame(raf); io?.disconnect(); document.removeEventListener('visibilitychange', wake); gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
