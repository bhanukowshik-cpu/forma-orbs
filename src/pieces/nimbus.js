// Forma, MIT licence. https://github.com/bhanukowshik-cpu/forma-orbs
/**
 * Nimbus: a flat disc of water and mist (Forma Voice series, piece #3).
 * Mist is a volume over saturated water: a domain-warped density field gives a dense cloud core,
 * self-shadowed billows, translucent fog with the blue showing through, wisps that trail into the water,
 * and cobalt undercurrents. Three time scales (drift, turbulence, wisps). The voice lifts the mist line and
 * speeds it up and makes it glow; speaking is a misty storm. Mist colour follows the palette (NIMBUS_PRESETS).
 * Nothing rotates. Flat disc: no rim, glow or halo.
 *
 *   const n = createNimbus(canvas, { colors: 'sky', theme: 'dark' });
 *   n.setState('idle' | 'listening' | 'thinking' | 'speaking');
 *   n.setAudio({ level, low, mid, high });
 *   n.setColors({ primary, secondary, accent } | presetName);
 *   n.setTheme('dark' | 'light'); n.setPaused(bool); n.renderAt(seconds, stateOrTimeline, audioStep?); n.dispose();
 *
 * Same API as Veil, so the two can be swapped in the same UI. Rendering: one WebGL2 context per page
 * (shared), each instance's frame is copied into its own 2D canvas (same model as Veil's shared renderer),
 * so a page can hold dozens of instances without hitting the browser's context limit.
 */
import { PRESETS } from './veil.js';

const VS = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

const FS = /* glsl */ `#version 300 es
precision highp float;
uniform vec2 uRes;          // render size in pixels
uniform float uT;           // material time: the mist morphs in place, it never travels round
uniform float uR;           // disc radius, fraction of half the short side
uniform float uLevel0;      // waterline height (-1 bottom .. 1 top)
uniform float uWave;        // voice energy injected into the mist
uniform float uTilt;        // waterline tilt (thinking rocks it like water in a glass)
uniform float uFeather;     // base turbulence of the mist
uniform float uLevel, uLight, uDetail;
uniform float uStorm;       // speaking: 0..1 how stormy the flow is
uniform vec3 uAccent, uPrimary, uSecondary; // linear RGB: mist tint, water, deep water
out vec4 o;

uvec3 pcg3d(uvec3 v){ v = v*1664525u+1013904223u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; v^=v>>16u;
  v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; return v; }
vec3 grd(vec3 i){ uvec3 h = pcg3d(uvec3(ivec3(floor(i)) + ivec3(4096))); return vec3(h)*(2.0/4294967295.0)-1.0; }
float gn(vec3 p){ vec3 i=floor(p), f=fract(p); vec3 u=f*f*f*(f*(f*6.0-15.0)+10.0);
  return mix(mix(mix(dot(grd(i),f),dot(grd(i+vec3(1,0,0)),f-vec3(1,0,0)),u.x),
                 mix(dot(grd(i+vec3(0,1,0)),f-vec3(0,1,0)),dot(grd(i+vec3(1,1,0)),f-vec3(1,1,0)),u.x),u.y),
             mix(mix(dot(grd(i+vec3(0,0,1)),f-vec3(0,0,1)),dot(grd(i+vec3(1,0,1)),f-vec3(1,0,1)),u.x),
                 mix(dot(grd(i+vec3(0,1,1)),f-vec3(0,1,1)),dot(grd(i+vec3(1,1,1)),f-vec3(1,1,1)),u.x),u.y),u.z); }
// oct may be fractional: the last octave fades in by its fraction (identical to before at whole numbers),
// so dropping an octave while the storm builds is a fade, never a one-frame pop.
float fbm(vec3 p, float oct){ float a=0.5, s=0.0; for(int i=0;i<5;i++){ if(float(i)>=oct) break; s+=a*clamp(oct-float(i),0.0,1.0)*gn(p); p=p*2.03+vec3(1.7,9.2,3.1); a*=0.5; } return s; }

void main(){
  float m = min(uRes.x, uRes.y);
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / (0.5 * m);
  vec2 q = p / uR; float r = length(q);
  float px = 2.0 / (m * uR);
  float inside = 1.0 - smoothstep(1.0 - 1.0 * px, 1.0 + 0.6 * px, r);
  float t = uT;

  // Mist as a volume, not a surface: a domain-warped density field (warp of a warp), so the mist streams
  // through the whole disc in folded ribbons with blue between them. Three time scales: large drift
  // (slowest), medium turbulence, fine filaments (fastest). The field rises slowly, like vapour off water;
  // nothing turns as a whole.
  float turb = uFeather * (1.0 + 0.5 * uWave);           // voice energy goes mostly into speed and glow: strong voice-driven folding creases the mist into bright veins
  vec2 c = q * 1.1;
  vec2 w1 = vec2(fbm(vec3(c, t * 0.16), 3.0), fbm(vec3(c + vec2(5.2, 1.3), t * 0.16 + 3.0), 3.0));
  vec2 w2 = vec2(fbm(vec3(c + (1.3 + 0.1 * uStorm) * w1 + vec2(1.7, 9.2), t * 0.36), 3.0),
                 fbm(vec3(c + (1.3 + 0.1 * uStorm) * w1 + vec2(8.3, 2.8), t * 0.36 + 7.0), 3.0));
  vec2 cw = c + (1.15 * turb) * w2;
  // While it storms, the finest octave is dropped (like motion blur): fast flow would move it more than a
  // pixel per frame and it would shimmer. The storm's violence lives in the large folds instead.
  float det = max(uDetail - uStorm, 2.0);
  float D = fbm(vec3(cw, t * 0.26), det);
  // Filaments: a finer field pulled along the same flow, so thin threads stream off the edges of the cloud.
  float F = fbm(vec3(cw * 2.4 + 0.9 * w2, t * 0.35 + 4.0), min(det, 4.0) - uStorm);

  // Composition: mist gathers toward the upper left (and with the voice), blue deepens toward the lower
  // right, but only as a bias: ribbons of mist still cross the whole disc.
  float h = uLevel0 + uTilt * q.x + 0.25 * uWave * gn(vec3(q.x * 0.9, t * 0.3, 2.0));
  float diag = dot(q, vec2(-0.45, 0.89));
  // The big masses themselves wander, merge and re-form (a very slow, large field), so the cloud's outline
  // moves; the light preference for the upper left only leans on it.
  float M = fbm(vec3(q * 0.55 + 0.35 * w1, t * 0.075 + 17.0), 3.0);
  float bias = M * 0.95 + (mix(q.y, diag, 0.6) - h) * 0.3;
  bias -= 0.14 * smoothstep(0.86, 1.0, r);                // a touch thinner at the very edge, so blue draws the circle
  float dens = D * 1.4 + bias * 1.1 + 0.02;
  float edgeBand = smoothstep(-0.25, 0.05, dens) * smoothstep(0.55, 0.15, dens);
  dens += F * 0.18 * edgeBand;                           // faint threads only where the mist is thin
  // Speaking storm, the misty way: the mist thickens and swells rather than turning dark and hard.
  dens += uStorm * (0.03 + 0.1 * uLevel);

  // Mist, not marble: wide, soft transitions between layers.
  float veil = smoothstep(-0.36, 0.14, dens);             // thin haze: tints the water, never hides it
  float body = smoothstep(0.05, 0.56, dens);              // the cloud, with a long soft edge
  float core = smoothstep(0.3, 0.9, dens);                // dense core

  // Gentle self-shadow toward the light (upper left), low octaves only, kept soft so it reads as vapour.
  float Dm = fbm(vec3(cw, t * 0.26), 3.0);
  float Dl = fbm(vec3(cw + vec2(-0.07, 0.1), t * 0.26), 3.0);
  float lightd = clamp(0.62 + (Dm - Dl) * 2.0, 0.0, 1.0);

  // Water: deep pockets, saturated middle, lighter streaks where thin mist passes over it.
  float under = fbm(vec3(c * 0.9 + 0.9 * w1, t * 0.2 + 11.0), 3.0);
  vec3 deep = uSecondary * 0.55;
  vec3 water = mix(deep, uSecondary, smoothstep(-0.55, 0.05, under - 0.35 * diag));
  water = mix(water, uPrimary, smoothstep(-0.25, 0.35, under + 0.25 * D - 0.2 * diag));
  water *= 1.0 - 0.25 * smoothstep(0.55, 1.0, r) * smoothstep(-0.6, 0.4, -diag); // depth toward the lower edge
  // Mist colour comes from the palette's accent, so a palette can have peach, mint or lilac mist.
  vec3 mistHi = mix(uAccent, vec3(1.0), 0.7);             // lit mist
  vec3 mistLo = mix(mix(uPrimary, vec3(1.0), 0.48), uAccent, 0.18); // shaded folds lean on the water hue: mixing complementary hues turns grey
  vec3 haze = mix(uPrimary, mix(uAccent, vec3(1.0), 0.3), 0.55);
  vec3 cloud = mix(mistLo, mistHi, smoothstep(0.1, 0.9, lightd));
  cloud = mix(cloud, mix(uAccent, vec3(1.0), 0.88), 0.55 * core);

  vec3 col = water;
  col = mix(col, haze, veil * 0.3);
  // Faint streaks of light drifting through the deep water, so it is alive too.
  float streak = smoothstep(0.08, 0.36, fbm(vec3(cw * 1.9 + 0.8 * w2, t * 0.3 + 21.0), min(det, 3.0)));
  col = mix(col, haze, streak * (1.0 - veil) * 0.22);
  col = mix(col, cloud, body * 0.94);
  // No glow on the voice: white must stay white (a glowing mist read as cheap). Speech shows only as motion
  // and mist thickness.

  // Flat disc: no lighting, rim or halo. Straight colour, gamma, then premultiply.
  vec3 rgb = pow(max(col, 0.0), vec3(1.0 / 2.2));
  rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  o = vec4(rgb * inside, inside); // premultiplied
}`;

// Nimbus palettes: accent = mist tint, primary = water, secondary = deep water. They share Veil's preset
// names (so one palette switch drives both pieces) but are tuned for mist over water.
export const NIMBUS_PRESETS = {
  sky:    { accent: '#d9f1ff', primary: '#2a86ff', secondary: '#0a46d1' }, // white-blue mist over azure
  dusk:   { accent: '#ffd9c7', primary: '#6c5cff', secondary: '#1f1766' }, // peach mist over indigo
  lagoon: { accent: '#d4fff2', primary: '#14b3a0', secondary: '#0a4774' }, // mint mist over teal
  orchid: { accent: '#ffe0f5', primary: '#a24dff', secondary: '#3a1aa8' }, // pink mist over violet
  ember:  { accent: '#ffe6cc', primary: '#ff6a3d', secondary: '#9e123c' }, // cream mist over coral
  solar:  { accent: '#fff3d0', primary: '#ffad1f', secondary: '#cc420f' }, // gold mist over amber
  mono:   { accent: '#ffffff', primary: '#5b6475', secondary: '#191e29' }, // white mist over graphite
};
NIMBUS_PRESETS.aurora = NIMBUS_PRESETS.sky; // Veil's default name maps to Nimbus's default
const SKY = NIMBUS_PRESETS.sky;

// Each state has its own fluid energy:
//   idle       barely moving, calm, ignores sound
//   listening  calm until the user speaks, then the fluid follows their voice
//   thinking   steady, self-driven flow at a normal pace (no sound)
//   speaking   a misty storm: faster, thicker mist that surges with the voice (no glow)
// voiceR: how much the voice swells the disc; lift: how much it raises the waterline. Both are per-state
// values on the same spring as the rest (they used to be picked by state name, so the waterline stepped
// when listening turned into speaking with a live voice).
// speed radius level wave tilt slosh turbulence react storm voiceR lift
const STATES = {
  idle:      [0.20, 0.74, -0.02, 0.04, 0.10, 0.0, 0.85, 0.0, 0.0, 0.00, 0.10],
  listening: [0.30, 0.74,  0.00, 0.07, 0.08, 0.0, 0.95, 1.0, 0.0, 0.03, 0.14],
  thinking:  [0.62, 0.74, -0.02, 0.09, 0.00, 0.6, 1.15, 0.0, 0.0, 0.00, 0.10],
  speaking:  [0.78, 0.76, -0.08, 0.14, 0.06, 0.0, 1.15, 1.0, 1.0, 0.06, 0.40],
};
// One critically damped spring for every state-driven value and the palette: shape, motion amounts,
// colour and speed arrive together (within 2% after about 1.5 s) with no jolt at the instant of change.
// Exact solution, so it is stable at any dt (dt is also capped at 50 ms).
const STATE_OMEGA = 3.9;
function spring(x, v, target, w, dt) {
  const ex = Math.exp(-w * dt), d = x - target, tmp = (v + w * d) * dt;
  return [target + (d + tmp) * ex, (v - w * tmp) * ex];
}

function hexLin(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return null;
  const v = parseInt(m[1], 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255].map((c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
}

let R = null; // shared renderer
function renderer() {
  if (R && !R.gl.isContextLost()) return R;
  const cv = document.createElement('canvas');
  const gl = cv.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: false, preserveDrawingBuffer: true });
  if (!gl) throw new Error('Nimbus needs WebGL2');
  const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x);
    if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
  const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p);
  const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const nm = gl.getActiveUniform(p, i).name; u[nm] = gl.getUniformLocation(p, nm); }
  gl.bindVertexArray(gl.createVertexArray());
  R = { cv, gl, p, u, instances: 0 };
  return R;
}

export function createNimbus(canvas, opts = {}) {
  const o = { state: 'idle', colors: 'sky', theme: 'dark', maxDpr: 2, speed: 1, ...opts };
  let r = renderer(); r.instances++;
  const ctx = canvas.getContext('2d');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let state = STATES[o.state] ? o.state : 'idle';
  const P = STATES[state].slice(), PV = new Array(P.length).fill(0);
  const audioT = { level: 0, low: 0, mid: 0, high: 0 }, audio = { ...audioT };
  let t = 3.7, slosh = 0, rad = P[1], radV = 0, light = o.theme === 'light' ? 1 : 0, lvlS = 0, lowS = 0, swS = 0;
  const pal = new Float32Array(9), palT = new Float32Array(9), palV = new Float32Array(9), palHex = { ...SKY };
  function setPalette(c) {
    const src = typeof c === 'string' ? (NIMBUS_PRESETS[c] || PRESETS[c]) : c; if (!src) return;
    for (const k of ['accent', 'primary', 'secondary']) if (src[k] && hexLin(src[k])) palHex[k] = src[k];
    ['accent', 'primary', 'secondary'].forEach((k, i) => palT.set(hexLin(palHex[k]), i * 3));
  }
  setPalette(o.colors); pal.set(palT);
  let paused = false, onscreen = true, disposed = false, last = 0, raf = 0;

  function step(dt) {
    const T = STATES[state], motion = reduce.matches ? 0.3 : 1;
    for (let i = 0; i < P.length; i++) [P[i], PV[i]] = spring(P[i], PV[i], T[i], STATE_OMEGA, dt);
    for (const key in audio) audio[key] += (audioT[key] - audio[key]) * (1 - Math.exp(-dt * (audioT[key] > audio[key] ? 22 : 7)));
    // Everything visual follows smoothed envelopes: the raw ones move every frame, and the cloud warp turns
    // a per-frame wobble into one-frame pops (measured: thousands of them before this).
    lvlS += (audio.level - lvlS) * (1 - Math.exp(-dt * 9));
    lowS += (audio.low - lowS) * (1 - Math.exp(-dt * 3.5));
    // The swell follows a slower envelope still: a fast-moving outline makes its thin rim shimmer.
    swS += (Math.sqrt(audio.level) - swS) * (1 - Math.exp(-dt * 3.0));
    // Small instances move a little faster, or the weather reads as frozen at button size.
    const px = Math.min(canvas.clientWidth || 200, canvas.clientHeight || 200);
    const life = 1 + 1.2 * Math.min(Math.max((160 - px) / 112, 0), 1);
    t += dt * P[0] * o.speed * motion * life * (1 + 6 * lvlS * P[7]); // only listening and speaking react to sound
    // Thinking: the waterline rocks like water carried in a glass. Its pace wanders (noise-like), so it never
    // reads as a metronome.
    slosh += dt * (0.9 + 0.35 * Math.sin(t * 0.31)) * motion * life;
    // Radius: an underdamped spring, so the voice makes the sphere swell with a soft settle (a breath, not a bounce).
    const voiceR = P[9];
    const breath = 0.012 * Math.sin(t * 0.9 + Math.sin(t * 0.37) * 1.3) * motion;
    const target = P[1] * (1 + voiceR * swS * P[7] * motion + breath);
    radV += (40 * (target - rad) - 9 * radV) * dt; rad += radV * dt;
    light += ((o.theme === 'light' ? 1 : 0) - light) * (1 - Math.exp(-dt * 6));
    for (let i = 0; i < 9; i++) [pal[i], palV[i]] = spring(pal[i], palV[i], palT[i], STATE_OMEGA, dt);
  }
  // Uniform values for the current simulation state (shared by draw and the frame-by-frame audit).
  function values() {
    const rm = reduce.matches ? 0.3 : 1;
    return {
      uT: t, uR: rad,
      uLevel0: P[2] + P[10] * swS * P[7], // the voice lifts the waterline (speaking heaves, listening fills)
      uWave: P[3] * (1 + 1.6 * lowS * P[7]),
      uTilt: P[4] + P[5] * 0.38 * Math.sin(slosh) * rm,
      uFeather: P[6], uLevel: lvlS * P[7], uStorm: P[8],
    };
  }

  function draw() {
    // a phone can take the graphics away from a background app: start again, keeping the last picture until then
    if (r.gl.isContextLost()) { try { const fresh = renderer(); fresh.instances++; r = fresh; } catch { return; } }
    const dpr = Math.min(devicePixelRatio || 1, o.maxDpr);
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr)), h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const { gl, cv, u, p } = r;
    if (cv.width < w || cv.height < h) { cv.width = Math.max(cv.width, w); cv.height = Math.max(cv.height, h); }
    gl.viewport(0, 0, w, h); gl.useProgram(p);
    gl.disable(gl.BLEND); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    const css = Math.min(canvas.clientWidth, canvas.clientHeight);
    gl.uniform2f(u.uRes, w, h);
    const V = values();
    for (const k in V) gl.uniform1f(u[k], V[k]);
    gl.uniform1f(u.uLight, light);
    gl.uniform1f(u.uDetail, css < 64 ? 3 : css < 160 ? 4 : 5); // fewer octaves when small: no noisy speckle
    gl.uniform3fv(u.uAccent, pal.subarray(0, 3)); gl.uniform3fv(u.uPrimary, pal.subarray(3, 6)); gl.uniform3fv(u.uSecondary, pal.subarray(6, 9));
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
    get _debug() { return { rad, radV, swS, lvlS, t }; }, // test hook
    get theme() { return o.theme; },
    get colors() { return { ...palHex }; },
    setState(s) { if (STATES[s]) state = s; },
    setAudio({ level = 0, low = level, mid = level, high = 0 } = {}) { Object.assign(audioT, { level, low, mid, high }); },
    setAudioLevel(x) { this.setAudio({ level: x }); },
    setColors(c) { setPalette(c); },
    setTheme(th) { o.theme = th === 'light' ? 'light' : 'dark'; },
    setParams(q = {}) { if (q.speed != null) o.speed = +q.speed; },
    setPaused(v) { paused = !!v; if (!paused) schedule(); },
    /** Deterministic frame: re-simulates from a fixed start at 60 Hz (for videos and tests). */
    renderAt(seconds, timeline = state, audioStep = null, onStep = null) {
      const plan = typeof timeline === 'string' ? [[0, timeline]] : timeline;
      const at = (x) => { let s = plan[0][1]; for (const [ts, st] of plan) if (x >= ts) s = st; return s; };
      state = at(0); STATES[state].forEach((v, i) => { P[i] = v; PV[i] = 0; });
      t = 3.7; slosh = 0; rad = P[1]; radV = 0; lvlS = 0; lowS = 0; swS = 0; Object.assign(audio, { level: 0, low: 0, mid: 0, high: 0 });
      light = o.theme === 'light' ? 1 : 0; pal.set(palT); palV.fill(0);
      const n = Math.round(seconds * 60);
      for (let i = 0; i < n; i++) {
        state = at(i / 60); if (audioStep) this.setAudio(audioStep(1 / 60)); step(1 / 60);
        onStep?.({ state, P: P.slice(), pal: Array.from(pal), swS, lvlS, slosh, ...values() });
      }
      draw();
    },
    dispose() { disposed = true; io.disconnect(); document.removeEventListener('visibilitychange', vis); if (raf) cancelAnimationFrame(raf); r.instances--; },
  };
}
