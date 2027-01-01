// Forma, MIT licence. https://github.com/bhanukowshik-cpu/forma-orbs
/**
 *
 * Real optics, not drawn lines. Thousands of rays leave one point of light; an invisible, flowing medium bends
 * each ray progressively along its path. The rays are a dense mesh in (angle, distance) space; each triangle
 * lands where its rays land, and its brightness is the ray density there (area before / area after, read from
 * screen-space derivatives), added up in an HDR buffer. Caustics (razor-sharp curves and cusps where rays
 * converge) and soft gradients (where they spread) therefore emerge on their own, as in nature. Rendering the
 * three colour channels with very slightly different bending gives dispersion only where curvature is high.
 *
 *   idle       one strand of light that sways and re-bends (arch, S-curve, wave), glints travelling along it, brightness breathing
 *   listening  the source moves inside, off-centre: light gathers to it; the voice tightens and brightens it
 *   thinking   listening's gathering light in motion: one focus glides through the circle and arcs re-form around it
 *   speaking   the source moves to the edge: light releases across the circle in broad curved wavefronts that
 *              bloom outward with each syllable
 *
 * Motion: the medium's bends travel outward along the rays (waves through the medium) while the medium slowly
 * changes; sources move on springs. Nothing rotates; the voice changes focus and curvature, never size.
 * Same API as Veil and Nimbus.
 */
import { PRESETS } from './veil.js';

const FULL_VS = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

const NOISE = `
uvec3 pcg3d(uvec3 v){ v = v*1664525u+1013904223u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; v^=v>>16u;
  v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; return v; }
vec3 grd(vec3 i){ uvec3 h = pcg3d(uvec3(ivec3(floor(i)) + ivec3(4096))); return vec3(h)*(2.0/4294967295.0)-1.0; }
float gn(vec3 p){ vec3 i=floor(p), f=fract(p); vec3 u=f*f*f*(f*(f*6.0-15.0)+10.0);
  return mix(mix(mix(dot(grd(i),f),dot(grd(i+vec3(1,0,0)),f-vec3(1,0,0)),u.x),
                 mix(dot(grd(i+vec3(0,1,0)),f-vec3(0,1,0)),dot(grd(i+vec3(1,1,0)),f-vec3(1,1,0)),u.x),u.y),
             mix(mix(dot(grd(i+vec3(0,0,1)),f-vec3(0,0,1)),dot(grd(i+vec3(1,0,1)),f-vec3(1,0,1)),u.x),
                 mix(dot(grd(i+vec3(0,1,1)),f-vec3(0,1,1)),dot(grd(i+vec3(1,1,1)),f-vec3(1,1,1)),u.x),u.y),u.z); }
`;

// Rays: one vertex per (angle, distance) sample.
const RAY_VS = `#version 300 es
precision highp float;
in vec2 aP;                 // (angle 0..1, distance 0..1)
uniform vec2 uS;            // source position (disc units; may sit outside the circle)
uniform vec2 uScale;        // disc units -> clip space
uniform float uSMax;        // ray length
uniform float uFlow;        // how far the medium's bends have travelled outward along the rays
uniform float uMorph;       // slow change of the medium itself
uniform float uAmp;         // bending strength
uniform float uK;           // this colour channel's bending factor (dispersion)
uniform float uSeed;
uniform vec4 uLobe[3];      // emission lobes: angle, width, weight
uniform float uAmbient;     // faint light in every direction
out vec2 vTS;
${NOISE}
// The medium: a few soft "lenses" of denser medium (Gaussian bumps in refractive index) that drift and
// breathe. Each ray is traced through them step by step with the gradient-index ray equation
// d/ds(n T) = grad n, so it turns continuously toward denser medium and neighbouring rays bend together:
// smooth, coherent arcs and natural focusing, like real light. uK scales the index per colour (dispersion).
uniform vec4 uLens[3];      // x, y, radius, strength
float nAt(vec2 p, out vec2 g){
  float n = 1.0; g = vec2(0.0);
  for (int k = 0; k < 3; k++) {
    vec2 d = p - uLens[k].xy; float r2 = uLens[k].z * uLens[k].z;
    float e = uLens[k].w * uK * exp(-dot(d, d) / r2);
    n += e; g += e * (-2.0 * d / r2);
  }
  return n;
}
void main(){
  // Distance samples are packed toward the source (s ~ t^2), where rays are most concentrated.
  float th = aP.x * 6.28318530718, s = aP.y * aP.y * uSMax;
  vec2 d = vec2(cos(th), sin(th));
  vec2 p = uS, T = d; float done = 0.0;
  float h = uSMax / 18.0;
  for (int i = 0; i < 18; i++) {
    if (done >= s) break;
    float step1 = min(h, s - done);
    vec2 g; float n = nAt(p + T * step1 * 0.5, g);           // midpoint gradient: smoother, more accurate
    T = normalize(T + step1 * (g - dot(g, T) * T) / n);
    p += T * step1; done += step1;
  }
  // A faint flowing ripple in the medium, carried outward along the rays, keeps the light alive between
  // the lenses' slow drift.
  vec2 nrm = vec2(-T.y, T.x);
  vec3 c = vec3(d * 1.8 + uSeed, s * 0.45 - uFlow);
  float b = gn(c + vec3(0.0, 0.0, uMorph)) + 0.3 * gn(c * vec3(2.0, 2.0, 1.4) + vec3(5.2, 1.3, uMorph * 1.4 + 3.0));
  vec2 q = p + nrm * uAmp * uK * 0.18 * pow(s, 1.5) * b;
  vTS = vec2(th, s);
  gl_Position = vec4(q * uScale, 0.0, 1.0);
}`;

// Brightness = ray density: how many (angle, distance) units land in each pixel. Folded triangles overlap and
// add up, which is exactly what a caustic is.
const RAY_FS = `#version 300 es
precision highp float;
in vec2 vTS;
uniform vec3 uMask; uniform float uPxD; uniform float uGain;
uniform vec4 uLobe[3]; uniform float uAmbient, uSeed, uMorph;
uniform float uSheets;   // 1 = soft sheets across a fan (listening, speaking); 0 = the lobes are single strands
uniform float uShimmer;  // glints travelling along the light
uniform float uFlow;
out vec4 o;
${NOISE}
void main(){
  // Emission is evaluated per pixel from the exact ray angle, not per vertex: strands are only a few rays
  // wide, and sampling them per ray made them jump between neighbouring rays as they drifted (flicker).
  float th = vTS.x, s = vTS.y;
  vec2 d = vec2(cos(th), sin(th));
  float e = uAmbient;
  for (int i = 0; i < 3; i++) {
    float a = th - uLobe[i].x; a = atan(sin(a), cos(a));
    e += uLobe[i].z * exp(-a * a / (uLobe[i].y * uLobe[i].y));
    // A single strand gets a fine bright core inside its soft glow.
    e += uLobe[i].z * (1.0 - uSheets) * 1.6 * exp(-a * a / (0.09 * uLobe[i].y * uLobe[i].y));
  }
  // Continuous light: the source shines in every direction within its lobes, with only a broad, slow
  // variation in strength. No strands: every line you see is the medium concentrating this light.
  e *= 0.6 + 0.4 * smoothstep(-0.5, 0.5, gn(vec3(d * 1.3 + uSeed + 3.0, uMorph * 0.4 + 2.0)));
  // Soft sheets: a gentle, low-contrast variation across the spread (not separate strands), so the light
  // forms nested sheets with dispersed fill between them, which the medium then folds into arcs.
  // Sheets are spaced across the beam (about four on each side of its axis), not around the whole circle.
  float rel = th - uLobe[0].x; rel = atan(sin(rel), cos(rel));
  float sh = 0.5 + 0.5 * sin(rel / max(uLobe[0].y, 0.05) * 7.5 + 1.6 * gn(vec3(d * 1.1 + uSeed, uMorph * 0.5 + 9.0)));
  float hier = 0.35 + 0.65 * smoothstep(-0.4, 0.5, gn(vec3(d * 2.0 + uSeed + 7.0, uMorph * 0.4 + 4.0)));
  // A few soft sheets, each with a fine bright core at its centre (the reference's crisp filament inside a
  // broad glow), varied in strength.
  e *= mix(1.0, 0.18 + (2.0 * pow(sh, 9.0) + 2.6 * pow(sh, 70.0)) * hier, uSheets);
  // Micro-detail: very faint, fine filaments through the lit region, the secondary structure that makes the
  // light read as rich rather than a few clean strokes.
  float fine = 0.5 + 0.5 * sin(th * 46.0 + 3.0 * gn(vec3(d * 2.4 + uSeed + 11.0, uMorph * 0.7)));
  e *= 1.0 + 0.35 * pow(fine, 16.0);
  // Shimmer: soft glints that travel outward along the light with the medium's flow.
  float glint = gn(vec3(s * 3.2 - uFlow * 2.5, th * 5.0, uMorph * 0.8 + 5.0));
  e *= 1.0 + uShimmer * (1.1 * smoothstep(0.02, 0.55, glint) - 0.3);
  e *= smoothstep(0.0, 0.06, s) * exp(-s * 0.5);
  // Brightness = ray density (rays per unit area of the disc). Folded triangles overlap and add: a caustic.
  vec2 dx = dFdx(vTS), dy = dFdy(vTS);
  float dens = abs(dx.x * dy.y - dx.y * dy.x) / (uPxD * uPxD);
  float I = e * dens * uGain; I = 2.2 * I / (2.2 + I);
  o = vec4(uMask * I, 1.0);
}`;

// Display: what makes the light read as dispersed rather than drawn (research in prism-north-star.md):
//  1) scattering in the medium: each pixel gathers light along the line toward the source (Mitchell,
//     GPU Gems 3 ch. 13), so soft sheets of light fill the space fanning out from the point;
//  2) glow at several sizes at once (multi-scale bloom), so fine lines sparkle and bright areas wash;
//  3) defocus that grows with distance from the source: crisp at the point, softer as the light travels;
//  4) colour keyed to brightness after the light is summed: deep blue -> cobalt -> cyan -> white.
const SHOW_FS = `#version 300 es
precision highp float;
uniform sampler2D uL; uniform vec2 uRes; uniform float uR, uLight, uLod;
uniform vec2 uS0, uS1; uniform float uTwo;
uniform vec3 uAccent, uPrimary, uSecondary;
out vec4 o;
vec2 toUV(vec2 q){ float m = min(uRes.x, uRes.y); return 0.5 + q * uR * 0.5 * m / uRes; }
// Depth: light is looked up through a dome lens, so it wraps around a ball (magnified at the centre,
// compressed toward the edge) instead of lying flat on a disc.
vec2 dome(vec2 q){ float z = sqrt(max(1.0 - dot(q, q), 0.0)); return q * (0.86 + 0.14 / (0.35 + 0.65 * z)); }
vec3 Lat(vec2 q, float lod){ return textureLod(uL, toUV(q), uLod + lod).rgb; }
vec3 scatter(vec2 q, vec2 src){
  // The scattered light is very soft, so a few samples from a blurrier level are enough.
  vec2 st = (src - q) / 10.0; vec2 pq = q + st * 0.5; float w = 1.0; vec3 acc = vec3(0.0);
  for (int i = 0; i < 10; i++) { acc += Lat(pq, 4.5) * w; pq += st; w *= 0.84; }
  return acc * 2.0;
}
void main(){
  float m = min(uRes.x, uRes.y);
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / (0.5 * m);
  vec2 q = p / uR; float r = length(q);
  float px = 2.0 / (m * uR);
  float inside = 1.0 - smoothstep(1.0 - 1.0 * px, 1.0 + 0.6 * px, r);
  // 3) defocus grows with distance from the nearest source
  float dn = min(length(q - uS0), mix(9.0, length(q - uS1), step(0.02, uTwo)));
  float dl = clamp(log2(1.0 + dn * 2.2), 0.0, 2.2);
  vec2 qs = dome(q); float z = sqrt(max(1.0 - r * r, 0.0));
  vec3 core = Lat(qs, dl * 0.35);
  // 2) multi-scale glow
  vec3 bloom = Lat(qs, 1.0 + dl * 0.5) * 0.45 + Lat(qs, 2.5) * 0.3 + Lat(qs, 4.2) * 0.3 + Lat(qs, 6.5) * 0.2;
  // Layers: a deeper, dimmer copy of the light sits behind (smaller, slightly offset toward the source),
  // so there is always light behind light.
  vec3 back = Lat(qs * 0.84 + uS0 * 0.05, 2.2);
  // 1) scattering toward the source(s)
  vec3 scat = scatter(q, uS0);
  if (uTwo > 0.02) scat += uTwo * scatter(q, uS1);
  vec3 L = core + bloom * 0.45 + scat * 0.035 + back * 0.28;
  // 4) brightness-keyed colour; channel differences (dispersion) are kept as a gentle tint
  float Y = dot(L, vec3(0.3, 0.5, 0.2));
  float k = 1.0 - exp(-Y * 0.85);
  vec3 c1 = uSecondary * 1.3, c2 = uPrimary, c3 = mix(uPrimary, uAccent, 0.62) + vec3(0.0, 0.04, 0.0), c4 = vec3(1.0);
  vec3 ramp = k < 0.33 ? mix(c1, c2, k / 0.33) : k < 0.7 ? mix(c2, c3, (k - 0.33) / 0.37) : mix(c3, c4, (k - 0.7) / 0.3);
  vec3 chroma = clamp(L / max(Y, 1e-4), 0.0, 2.0);
  vec3 light = ramp * k * mix(vec3(1.0), chroma, 0.3) * 1.25;
  // Highlights: tiny white glints where the light is most concentrated.
  float Yc = dot(core, vec3(0.3, 0.5, 0.2));
  light += vec3(1.0) * smoothstep(2.2, 5.0, Yc) * 0.35;
  // Volume: the ball is a little brighter facing you and falls off toward its limb.
  light *= 0.7 + 0.3 * z;
  // Body: deep, with dark negative space toward the edge.
  float g = smoothstep(-1.2, 1.0, q.x * 0.3 + q.y * 0.55);
  vec3 body = mix(uSecondary * 0.1, uSecondary * 0.35, g) * (0.4 + 0.6 * z);
  // A faint atmosphere just inside the limb gives the ball its roundness (no outline, no outer glow).
  body += mix(uSecondary, uPrimary, 0.5) * pow(1.0 - z, 3.0) * 0.18;
  vec3 col = body + light;
  col = col / (1.0 + 0.2 * max(max(col.r, col.g), col.b));
  vec3 rgb = pow(max(col, 0.0), vec3(1.0 / 2.2));
  rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  o = vec4(rgb * inside, inside);
}`;

// accent = focus white / cyan, primary = cobalt light, secondary = midnight-indigo body.
export const PRISM_PRESETS = {
  cobalt: { accent: '#dff6ff', primary: '#2f63ff', secondary: '#0b2690' },
  dusk:   { accent: '#ffe4d6', primary: '#7a5cff', secondary: '#24165e' },
  lagoon: { accent: '#e0fff8', primary: '#14b8a6', secondary: '#0b3550' },
  orchid: { accent: '#ffe8f8', primary: '#b04dff', secondary: '#2c1170' },
  ember:  { accent: '#fff0e0', primary: '#ff6a3d', secondary: '#5e0d24' },
  solar:  { accent: '#fff8e0', primary: '#ffa81f', secondary: '#5e2208' },
  mono:   { accent: '#ffffff', primary: '#8a94a8', secondary: '#1a1e28' },
};
PRISM_PRESETS.aurora = PRISM_PRESETS.cobalt;
PRISM_PRESETS.sky = PRISM_PRESETS.cobalt;

// Source position (sx, sy), lobe spread, bending, medium speed, brightness, second source, dispersion, voice.
const STATES = {
  idle:      { sx: -1.45, sy: -0.95, dir: 0.62, spread: 0.06, amp: 0.85, flow: 0.2, morph: 0.12, gain: 3.2, two: 0, disp: 0.024, react: 0, sheets: 0, shimmer: 1.4 },
  listening: { sx: 0.38,  sy: 0.12,  dir: 3.30, spread: 1.20, amp: 0.55, flow: 0.08, morph: 0.07, gain: 1.00, two: 0, disp: 0.020, react: 1, sheets: 1, shimmer: 0.3 },
  thinking:  { sx: 0.0,   sy: 0.0,   dir: 0.0,  spread: 1.15, amp: 0.55, flow: 0.12, morph: 0.09, gain: 1.05, two: 0, disp: 0.024, react: 0, sheets: 1, shimmer: 0.45 },
  speaking:  { sx: -0.98, sy: 0.04,  dir: 0.05, spread: 0.95, amp: 0.6, flow: 0.24, morph: 0.13, gain: 0.95, two: 0, disp: 0.034, react: 1, sheets: 1, shimmer: 0.3 },
};
const KEYS = Object.keys(STATES.idle);

function hexLin(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return null;
  const v = parseInt(m[1], 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255].map((c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
}

let R = null; // shared renderer: one GL context, programs and ray meshes built once
function renderer() {
  if (R && !R.gl.isContextLost()) return R;
  const cv = document.createElement('canvas');
  const gl = cv.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: false, preserveDrawingBuffer: true });
  if (!gl) throw new Error('Prism needs WebGL2');
  if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('Prism needs EXT_color_buffer_float');
  gl.getExtension('EXT_float_blend');
  const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x);
    if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
  const prog = (vs, fs) => {
    const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, 'aP'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const raw = gl.getActiveUniform(p, i).name; u[raw.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, raw); }
    return { p, u };
  };
  const rays = prog(RAY_VS, RAY_FS), show = prog(FULL_VS, SHOW_FS);
  // Ray meshes at two densities (small canvases need fewer rays).
  const mesh = (NT, NS) => {
    const v = new Float32Array((NT + 1) * (NS + 1) * 2); let k = 0;
    for (let j = 0; j <= NS; j++) for (let i = 0; i <= NT; i++) { v[k++] = i / NT; v[k++] = j / NS; }
    const idx = new Uint32Array(NT * NS * 6); k = 0;
    for (let j = 0; j < NS; j++) for (let i = 0; i < NT; i++) {
      const a = j * (NT + 1) + i, b = a + 1, c = a + NT + 1, d = c + 1;
      idx[k++] = a; idx[k++] = b; idx[k++] = c; idx[k++] = b; idx[k++] = d; idx[k++] = c;
    }
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, count: idx.length };
  };
  const meshes = { small: mesh(180, 90), large: mesh(260, 130) };
  const empty = gl.createVertexArray();
  R = { cv, gl, rays, show, meshes, empty, instances: 0 };
  return R;
}

// Smooth, non-repeating drift (never an orbit).
const wander = (t, a, b) => 0.55 * Math.sin(t * a + 1.3 * Math.sin(t * b)) + 0.45 * Math.sin(t * (a * 1.618) + 2.1);

export function createPrism(canvas, opts = {}) {
  const o = { state: 'idle', colors: 'cobalt', theme: 'dark', maxDpr: 2, speed: 1, ...opts };
  let r = renderer(); r.instances++;
  let { gl } = r;
  const ctx = canvas.getContext('2d');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let state = STATES[o.state] ? o.state : 'idle';
  const S = { ...STATES[state] };

  const audioT = { level: 0 }, audio = { level: 0 };
  // Sources move on slightly underdamped springs, so they glide and settle like objects in water.
  const src = [{ x: S.sx, y: S.sy, vx: 0, vy: 0 }, { x: -S.sx, y: -S.sy, vx: 0, vy: 0 }];
  let t = 0, flow = 0, morph = 0, lvlS = 0, swS = 0, lvlPrev = 0, kick = 0, kickV = 0, rad = 0.74;
  let glideK = 0, tvx = 1, tvy = 0;   // thinking: how far the focus glides; smoothed direction toward the centre
  // The medium's lenses move on springs (they drift, overshoot a little and settle, like things in water).
  const lens = [0, 1, 2].map(() => ({ x: 0, y: 0, r: 0.6, a: 0, vx: 0, vy: 0, vr: 0, va: 0 }));
  const lensArr = new Float32Array(12);
  const LENS_GAIN = 3.0; // lens strengths below are relative; this sets how strongly the medium bends light
  const pal = new Float32Array(9), palT = new Float32Array(9), palHex = { ...PRISM_PRESETS.cobalt };
  function setPalette(c) {
    const s2 = typeof c === 'string' ? (PRISM_PRESETS[c] || PRESETS[c]) : c; if (!s2) return;
    for (const k of ['accent', 'primary', 'secondary']) if (s2[k] && hexLin(s2[k])) palHex[k] = s2[k];
    ['accent', 'primary', 'secondary'].forEach((k, i) => palT.set(hexLin(palHex[k]), i * 3));
  }
  setPalette(o.colors); pal.set(palT);
  let paused = false, onscreen = true, disposed = false, last = 0, raf = 0;
  let tg = null; // this instance's HDR light buffer (canvas-sized, with mips for the halo)

  function step(dt) {
    const T = STATES[state], motion = reduce.matches ? 0.3 : 1;
    for (const k of KEYS) S[k] += (T[k] - S[k]) * (1 - Math.exp(-dt * 2.2));   // states morph (~0.7 s)
    audio.level += (audioT.level - audio.level) * (1 - Math.exp(-dt * (audioT.level > audio.level ? 22 : 7)));
    lvlS += (audio.level - lvlS) * (1 - Math.exp(-dt * 12));                     // ~100 ms attack
    swS += (Math.sqrt(audio.level) - swS) * (1 - Math.exp(-dt * 7));          // slower release
    const react = S.react;
    const px = Math.min(canvas.clientWidth || 200, canvas.clientHeight || 200);
    const life = 1 + 1.2 * Math.min(Math.max((160 - px) / 112, 0), 1);          // small instances move a little more
    t += dt * motion * life * o.speed;
    // The medium: bends travel outward along the rays (faster with the voice) while it slowly changes.
    flow += dt * S.flow * (1 + 9 * lvlS * react) * motion * life * o.speed;
    morph += dt * S.morph * (1 + 0.8 * lvlS * react) * motion * life * o.speed;
    // Syllables: each rise in the voice kicks the bending (a spring), so speech bends the light, then it settles.
    const rise = Math.max(0, lvlS - lvlPrev) * react; lvlPrev = lvlS;
    kickV += (60 * (0 - kick) - 9 * kickV) * dt + rise * 18; kick += kickV * dt;
    // Sources: spring toward the state's position plus a slow wander (thinking wanders far, independently).
    const glide = state === 'thinking' ? 1 : 0; glideK += (glide - glideK) * (1 - Math.exp(-dt * 1.5));
    const roam = 0.06 + 0.26 * S.two + 0.58 * glideK;   // thinking: the focus glides through the circle
    const targets = [
      [S.sx + roam * wander(t * (1 - 0.35 * glideK), 0.31, 0.11), S.sy + roam * 0.8 * wander(t * (1 - 0.35 * glideK) + 5, 0.27, 0.15)],
      [-S.sx * 0.9 + 0.4 * S.two * wander(t + 11, 0.23, 0.19), -S.sy * 0.9 - 0.15 + 0.35 * S.two * wander(t + 17, 0.29, 0.13)],
    ];
    src.forEach((s2, i) => {
      s2.vx += (9 * (targets[i][0] - s2.x) - 4.2 * s2.vx) * dt; s2.vy += (9 * (targets[i][1] - s2.y) - 4.2 * s2.vy) * dt;
      s2.x += s2.vx * dt * motion; s2.y += s2.vy * dt * motion;
    });
    // Direction from the focus toward the circle's centre, smoothed (held steady near the centre).
    { const dx = -src[0].x, dy = -src[0].y, l2 = Math.hypot(dx, dy);
      if (l2 > 0.12) { const k2 = 1 - Math.exp(-dt * 2.5); tvx += (dx / l2 - tvx) * k2; tvy += (dy / l2 - tvy) * k2; const n2 = Math.hypot(tvx, tvy) || 1; tvx /= n2; tvy /= n2; } }
    // Lens layout per state (relative to the source where it matters), with slow independent drift.
    const idleK = state === 'idle' ? 1 : 0;   // idle: the lens shaping the strand drifts farther and faster, so the arc keeps re-bending
    const sx = src[0].x, sy = src[0].y, w2 = (k, a, b) => (0.13 + 0.32 * idleK) * wander(t * (0.8 + 0.5 * idleK) + k * 5.3, a, b);
    let L;
    if (state === 'listening') {           // a lens beside the focus bends the light back into gathering arcs
      const g = 0.3 + 0.6 * swS * react;
      L = [[sx - 0.55, sy + 0.05, 0.62, g], [-0.35, 0.55, 0.5, 0.18], [-0.3, -0.55, 0.5, 0.18]];
    } else if (state === 'thinking') {
      // Listening's gathering light, set in motion: a lens sits beside the gliding focus, on the side of the
      // circle's centre, so arcs keep re-forming into the focus as it travels. Faint rim lenses keep the
      // arcs curving inside the circle.
      L = [[sx + 0.5 * tvx, sy + 0.5 * tvy, 0.6, 0.45], [-0.4 * tvx + 0.5 * tvy, -0.4 * tvy - 0.5 * tvx, 0.45, 0.12], [-0.4 * tvx - 0.5 * tvy, -0.4 * tvy + 0.5 * tvx, 0.45, 0.12]];
    } else if (state === 'speaking') {     // lenses ahead of the fan bend it into arcs; syllables pulse them outward
      const pulse = 0.5 * swS * react;
      // Converging lenses above and below the fan bend it into arcs that bow outward (the same physics that
      // makes listening's arcs); each syllable pushes them apart and strengthens them, so the arcs open and
      // the light disperses with the voice. A faint diverging lens on the axis keeps the centre open.
      L = [[0.15, 0.0, 0.5, -0.04], [0.1 + pulse * 0.2, 0.5 + pulse * 0.35, 0.55, 0.28 + pulse * 0.25], [0.1 + pulse * 0.2, -0.5 - pulse * 0.35, 0.55, 0.28 + pulse * 0.25]];
    } else {                                // idle: one broad lens the arcs sweep around, one gentle counter-lens
      L = [[0.35, -0.3, 0.6, 0.42], [-0.3, 0.5, 0.5, -0.1], [0.65, 0.55, 0.4, 0.08]];
    }
    lens.forEach((l, k) => {
      const [tx, ty, tr, ta] = L[k];
      const ax = tx + w2(k, 0.31, 0.11), ay = ty + w2(k + 9, 0.27, 0.13), aa = ta * (1 + 0.15 * wander(t * 0.6 + k * 3.1, 0.4, 0.17));
      l.vx += (7 * (ax - l.x) - 3.6 * l.vx) * dt; l.vy += (7 * (ay - l.y) - 3.6 * l.vy) * dt;
      l.vr += (7 * (tr - l.r) - 3.6 * l.vr) * dt; l.va += (7 * (aa - l.a) - 3.6 * l.va) * dt + (state === 'speaking' && k > 0 ? rise * 1.2 : 0);
      l.x += l.vx * dt * motion; l.y += l.vy * dt * motion; l.r += l.vr * dt; l.a += l.va * dt * motion;
      l.a = Math.min(Math.max(l.a, -0.14), 0.5);   // the voice spreads the light; it never tears it apart
      lensArr.set([l.x, l.y, Math.max(l.r, 0.15), l.a * LENS_GAIN], k * 4);
    });
    rad += (0.74 - rad) * (1 - Math.exp(-dt * 6));
    for (let i = 0; i < 9; i++) pal[i] += (palT[i] - pal[i]) * (1 - Math.exp(-dt * 5));
  }

  function ensureTarget(w, h) {
    if (tg && tg.w === w && tg.h === h) return;
    if (tg) { gl.deleteTexture(tg.tex); gl.deleteFramebuffer(tg.fbo); }
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(w, h))) + 1, gl.RGBA16F, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    tg = { tex, fbo, w, h, fresh: true };
  }

  function draw() {
    // a phone can take the graphics away from a background app: start again, keeping the last picture until then
    if (r.gl.isContextLost()) { try { const fresh = renderer(); fresh.instances++; r = fresh; } catch { return; } gl = r.gl; tg = null; }
    const dpr = Math.min(devicePixelRatio || 1, o.maxDpr);
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr)), h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const { cv, rays, show, meshes } = r;
    if (cv.width < w || cv.height < h) { cv.width = Math.max(cv.width, w); cv.height = Math.max(cv.height, h); }
    // The light buffer is rendered at twice the resolution and averaged down (supersampling): caustic lines
    // are thinner than a pixel, and at 1x they'd catch or miss pixel centres as they drift (flicker).
    const SS = Math.min(2, Math.max(1, 800 / Math.max(w, h))); ensureTarget(Math.round(w * SS), Math.round(h * SS));
    const m = Math.min(w, h), react = S.react;
    // 1) Rays into the HDR buffer (additive), three channels with slightly different bending.
    gl.bindFramebuffer(gl.FRAMEBUFFER, tg.fbo); gl.viewport(0, 0, Math.round(w * SS), Math.round(h * SS));
    // Motion blur, like a camera shutter: keep part of the previous frame's light and add this frame's share.
    // Thin caustics moving a couple of pixels per frame would otherwise strobe.
    const keep = tg.fresh ? 0 : 0.62;
    gl.enable(gl.BLEND);
    gl.blendColor(0, 0, 0, keep); gl.blendFunc(gl.ZERO, gl.CONSTANT_ALPHA);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, null);                      // no feedback loop
    gl.useProgram(r.show.p); gl.bindVertexArray(r.empty); gl.drawArrays(gl.TRIANGLES, 0, 3); // scales what's there
    tg.fresh = false;
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(rays.p); const u = rays.u;
    const mesh = m < 200 ? meshes.small : meshes.large;
    gl.bindVertexArray(mesh.vao);
    gl.uniform2f(u.uScale, rad * m / w, rad * m / h);
    gl.uniform1f(u.uPxD, 2 / (m * SS * rad));
    gl.uniform1f(u.uSMax, 3.4);
    gl.uniform1f(u.uFlow, flow); gl.uniform1f(u.uMorph, morph);
    const listen = state === 'listening' ? 1 : 0;
    // Voice: listening tightens the gathered light (less bending, narrower, brighter); speaking bends harder.
    const amp = S.amp * (1 - 0.35 * swS * react * listen) * (1 + (1.3 * swS + 4.4 * kick) * react * (1 - listen));
    gl.uniform1f(u.uAmp, amp); gl.uniform4fv(u.uLens, lensArr);
    const breathe = state === 'idle' ? 1 + 0.22 * wander(t * 0.9 + 2, 0.5, 0.21) : 1;   // idle: brightness rises and falls, no fixed rhythm
    const gain = 0.6 * S.gain * (1 - keep) * (1 + 0.5 * swS * react) * breathe;
    const disp = S.disp * (1 + 1.2 * swS * react);
    const spread = S.spread * (1 - 0.45 * swS * react * listen) * (1 + 0.5 * swS * react * (1 - listen));   // speaking: the fan opens a little as the voice rises
    const sources = S.two > 0.02 ? 2 : 1;
    for (let si = 0; si < sources; si++) {
      const s2 = src[si], wgt = si === 0 ? 1 : S.two;
      gl.uniform2f(u.uS, s2.x, s2.y);
      gl.uniform1f(u.uSeed, si * 7.31);
      // The beam points into the circle from wherever the source is; lobes drift slightly so it never sits still.
      const toward = si === 0 ? (state === 'thinking' ? Math.atan2(tvy, tvx) : S.dir) : Math.atan2(-s2.y, -s2.x);
      // Idle: one strand. Thinking: two strands that the medium bends toward each other so they cross.
      const strands = S.sheets < 0.5;
      const lo = strands ? new Float32Array([
        toward + (state === 'idle' ? 0.24 : 0.06) * wander(t, 0.41, 0.17) + (state === 'thinking' ? 0.3 : 0), spread, 1.0, 0,
        toward + 0.06 * wander(t + 4, 0.37, 0.21) - 0.3, spread, state === 'thinking' ? 0.85 : 0, 0,
        0, 1, 0, 0]) : new Float32Array([
        toward + 0.12 * wander(t, 0.41, 0.17), spread, 1.0 * wgt, 0,
        toward + spread * 0.9 + 0.1 * wander(t + 3, 0.37, 0.21), spread * 0.5, 0.45 * wgt, 0,
        toward - spread * 0.8 + 0.1 * wander(t + 7, 0.33, 0.13), spread * 0.45, 0.35 * wgt, 0]);
      gl.uniform4fv(u.uLobe, lo); gl.uniform1f(u.uAmbient, (strands ? 0.004 : 0.02) * wgt);
      gl.uniform1f(u.uSheets, S.sheets); gl.uniform1f(u.uShimmer, S.shimmer);
      const ks = [1 - disp, 1, 1 + disp], masks = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
      for (let ch = 0; ch < 3; ch++) {
        gl.uniform1f(u.uK, ks[ch]); gl.uniform3fv(u.uMask, masks[ch]); gl.uniform1f(u.uGain, gain);
        gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
      }
    }
    gl.disable(gl.BLEND); gl.bindVertexArray(r.empty);
    gl.bindTexture(gl.TEXTURE_2D, tg.tex); gl.generateMipmap(gl.TEXTURE_2D);
    // 2) Display into the shared canvas, then copy into this instance's canvas.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(show.p); const su = show.u;
    gl.uniform2f(su.uRes, w, h); gl.uniform1f(su.uR, rad); gl.uniform1f(su.uLod, Math.log2(SS));
    gl.uniform2f(su.uS0, src[0].x, src[0].y); gl.uniform2f(su.uS1, src[1].x, src[1].y); gl.uniform1f(su.uTwo, S.two);
    gl.uniform3fv(su.uAccent, pal.subarray(0, 3)); gl.uniform3fv(su.uPrimary, pal.subarray(3, 6)); gl.uniform3fv(su.uSecondary, pal.subarray(6, 9));
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tg.tex); gl.uniform1i(su.uL, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    ctx.globalCompositeOperation = 'copy';
    ctx.drawImage(cv, 0, cv.height - h, w, h, 0, 0, w, h);
  }

  function frame(now) {
    raf = 0; if (disposed || paused || !onscreen || document.hidden) return;
    const dt = last ? Math.min((now - last) / 1000, 1 / 20) : 1 / 60; last = now;
    step(dt); draw(); raf = requestAnimationFrame(frame);
  }
  const schedule = () => { if (!raf && !paused && onscreen && !disposed) { last = 0; raf = requestAnimationFrame(frame); } };
  const io = new IntersectionObserver((e) => { onscreen = e[0].isIntersecting; schedule(); }); io.observe(canvas);
  const vis = () => schedule(); document.addEventListener('visibilitychange', vis);
  schedule();

  return {
    get state() { return state; },
    get theme() { return o.theme; },
    get colors() { return { ...palHex }; },
    setState(s) { if (STATES[s]) state = s; },
    setAudio({ level = 0 } = {}) { audioT.level = level; },
    setAudioLevel(x) { this.setAudio({ level: x }); },
    setColors(c) { setPalette(c); },
    setTheme(th) { o.theme = th === 'light' ? 'light' : 'dark'; }, // an opaque disc: reads the same on both
    setParams(q = {}) { if (q.speed != null) o.speed = +q.speed; },
    setPaused(v) { paused = !!v; if (!paused) schedule(); },
    /** Deterministic frame: re-simulates the (CPU-side) motion from a fixed start at 60 Hz. audioStep(dt, t). */
    renderAt(seconds, timeline = state, audioStep = null) {
      const plan = typeof timeline === 'string' ? [[0, timeline]] : timeline;
      const at = (x) => { let s2 = plan[0][1]; for (const [ts, st] of plan) if (x >= ts) s2 = st; return s2; };
      state = at(0); Object.assign(S, STATES[state]);
      src[0] = { x: S.sx, y: S.sy, vx: 0, vy: 0 }; src[1] = { x: -S.sx * 0.9, y: -S.sy * 0.9 - 0.15, vx: 0, vy: 0 };
      t = 0; flow = 0; morph = 0; lvlS = 0; swS = 0; lvlPrev = 0; kick = 0; kickV = 0; rad = 0.74;
      glideK = state === 'thinking' ? 1 : 0; tvx = 1; tvy = 0;
      lens.forEach((l) => Object.assign(l, { x: 0, y: 0, r: 0.6, a: 0, vx: 0, vy: 0, vr: 0, va: 0 }));
      audio.level = 0; audioT.level = 0; pal.set(palT);
      const n = Math.round(seconds * 60);
      if (tg) tg.fresh = true;
      for (let i = 0; i < n; i++) {
        state = at(i / 60); if (audioStep) this.setAudio(audioStep(1 / 60, i / 60)); step(1 / 60);
        if (i >= n - 8) draw(); // the last frames fill the motion-blur history, as in live playback
      }
      if (n < 1) draw();
    },
    dispose() {
      disposed = true; io.disconnect(); document.removeEventListener('visibilitychange', vis); if (raf) cancelAnimationFrame(raf);
      if (tg) { gl.deleteTexture(tg.tex); gl.deleteFramebuffer(tg.fbo); }
      r.instances--;
    },
  };
}
