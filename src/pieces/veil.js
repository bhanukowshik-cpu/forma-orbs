// Forma, MIT licence. https://github.com/bhanukowshik-cpu/forma-orbs
/**
 * Forma — Veil  (v0.1)
 * An emissive-membrane voice visualization.
 *
 * Physical idea: a thin emitting sheet delivers light proportional to the
 * path length of the view ray inside it, thickness / |cos θ|. Where a smooth
 * sheet folds edge-on, crisp luminous lines appear on their own; face-on
 * regions stay soft and translucent. Sheets add in linear HDR light and are
 * tone mapped once at the end.
 *
 * Dependency-free WebGL2 ES module.
 *
 *   const veil = createVeil(canvas, { onPerformance(stats) {} });
 *   veil.setState('idle' | 'listening' | 'thinking' | 'speaking');
 *   veil.setAudio({ level, low, mid, high });  // 0..1 envelopes (or setAudioLevel(x))
 *   veil.setParams({ intensity, speed, glow, glass });   // glass: 0..1 white edge on the speaking orb
 *   veil.setColors({ primary, secondary, accent } | 'aurora' | 'lagoon' | 'orchid' | 'ember' | 'solar' | 'mono');
 *   veil.setQuality('adaptive' | 'high' | 'low');
 *   veil.setTheme('dark' | 'light');        // light: the same light rendered as ink on a light surface
 *   veil.setForm('sweep' | 'orb' | 'arc' | 'auto');  // orb: bands of light wrapped around a centre  // default sweep; arc is an opt-in compact variant
 *   veil.setView(x, y);       // -1..1 gentle parallax
 *   veil.setPaused(bool);
 *   veil.renderAt(seconds, stateOrTimeline, audioStep?);  // deterministic frame (re-simulated at 60 Hz)
 *   veil.dispose();
 */

// ───────────────────────────── shaders ─────────────────────────────

const NOISE = /* glsl */ `
uvec3 pcg3d(uvec3 v){
  v = v * 1664525u + 1013904223u;
  v.x += v.y*v.z; v.y += v.z*v.x; v.z += v.x*v.y;
  v ^= v >> 16u;
  v.x += v.y*v.z; v.y += v.z*v.x; v.z += v.x*v.y;
  return v;
}
vec3 grd(vec3 i){
  uvec3 h = pcg3d(uvec3(ivec3(i) + ivec3(4096)));
  return vec3(h) * (2.0 / 4294967295.0) - 1.0;
}
float gnoise(vec3 p){
  vec3 i = floor(p), f = fract(p);
  vec3 u = f*f*f*(f*(f*6.0-15.0)+10.0);
  float a = dot(grd(i),                 f);
  float b = dot(grd(i+vec3(1,0,0)), f-vec3(1,0,0));
  float c = dot(grd(i+vec3(0,1,0)), f-vec3(0,1,0));
  float d = dot(grd(i+vec3(1,1,0)), f-vec3(1,1,0));
  float e = dot(grd(i+vec3(0,0,1)), f-vec3(0,0,1));
  float g = dot(grd(i+vec3(1,0,1)), f-vec3(1,0,1));
  float h = dot(grd(i+vec3(0,1,1)), f-vec3(0,1,1));
  float k = dot(grd(i+vec3(1,1,1)), f-vec3(1,1,1));
  return mix(mix(mix(a,b,u.x), mix(c,d,u.x), u.y),
             mix(mix(e,g,u.x), mix(h,k,u.x), u.y), u.z);
}
vec3 vnoise(vec3 p){
  return vec3(gnoise(p), gnoise(p + vec3(31.4, 17.2, 5.9)), gnoise(p + vec3(-11.7, 43.1, 23.3)));
}`;

const SHEET_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec2 aUV;
uniform mat4 uViewProj;
uniform float uPhase, uTwist, uAudioPhase;
uniform float uGather, uFold, uLow, uHigh, uReact;
uniform float uSeed, uWidth, uBend;
uniform vec3 uOffset;
uniform float uBreath, uFace, uRoll, uRollAmp, uArc, uSmall;
uniform float uOrb;   // 0 = sweep/arc, 1 = orb form
uniform vec3 uAxis;   // this band's tilt axis in orb form
uniform vec4 uPulseAge, uPulseAmp; // amp > 0: emitted outward (speaking); amp < 0: absorbed inward (listening)
// centroid: with MSAA, plain varyings are evaluated at the pixel centre even when it lies outside
// the triangle. On sliver triangles at edge-on folds that extrapolates far outside the sheet
// (vUV.y << 0 -> exp() overflow -> 0 * inf = NaN), which the glow mips then spread into squares.
centroid out vec3 vWorld;
centroid out vec3 vNormal;
centroid out vec2 vUV;
centroid out float vVar;
centroid out float vPulse;
${NOISE}
const vec3 FOCUS = vec3(-0.35, 0.22, 0.15);
const float S0 = -0.35; // where the sweep passes the focal region: pulses start or end here
vec3 gPre; // final position before any whole-form transform (kept for the focal glow)

// Syllable pulses travelling along the sheet from (or toward) the source.
float pulses(float s){
  float d = abs(s - S0), acc = 0.0;
  for (int i = 0; i < 4; i++) {
    float age = uPulseAge[i], amp = uPulseAmp[i];
    float r = amp > 0.0 ? age * 1.7 : 1.45 - age * 1.35;
    float env = smoothstep(0.0, 0.08, age) * exp(-age * (amp > 0.0 ? 0.85 : 1.3)) * step(0.0, r + 0.2);
    acc += abs(amp) * env * exp(-((d - r) * (d - r)) / 0.11); // wide, gentle swells
  }
  return acc;
}

vec3 sheet(float u, float v){
  float s = u * 2.0 - 1.0;
  float t = uPhase;
  // Macro form: a broad S-sweep whose curvature drifts on slow, incommensurate noise.
  float b1 = uBend + 0.55 * gnoise(vec3(uSeed, t * 0.061, 0.3));
  float b2 = 0.45 * gnoise(vec3(uSeed + 5.3, t * 0.047, 1.7));
  // Sweep form: a diagonal S rising to the upper left, wrapping in depth.
  const float TH = -0.58;
  const vec3 TS = vec3(cos(TH), sin(TH), 0.0), BS = vec3(-sin(TH), cos(TH), 0.0), N = vec3(0.0, 0.0, 1.0);
  vec3 cS = TS * (s * 1.18) + BS * (sin(s * 1.9 + b1) * 0.36 - 0.3)
          + N * (cos(s * 1.45 + b2) * 0.6 - 0.15);
  // Arc form (compact sizes): the same sheet bent into an open crescent, gap to the lower left.
  // Lead edge on the outer radius, veil falling inward. The arc itself never rotates; it only drifts.
  float th = 0.79 + 0.12 * gnoise(vec3(uSeed, t * 0.043, 4.1)) + s * 2.6;
  vec3 radial = vec3(cos(th), sin(th), 0.0);
  float R = (0.7 + uOffset.y * 0.35) * (1.0 - 0.2 * uGather) * (1.0 + 0.06 * uLow * uReact); // listening tightens
  vec3 cA = radial * R + N * (0.1 * sin(s * 1.3 + b2));
  vec3 T = normalize(mix(TS, vec3(-radial.y, radial.x, 0.0), uArc));
  vec3 B = normalize(mix(BS, -radial, uArc));
  vec3 c = mix(cS, cA, uArc);
  // Orb form: each sheet is a band of light wrapped around a great circle of a sphere, tilted on its
  // own axis (which only drifts slowly, never spins). Where the bands curve away at the silhouette they
  // turn edge-on, so the round rim brightens from the light itself: no glass, no drawn outline.
  vec3 A = normalize(uAxis + 0.14 * vnoise(vec3(uSeed * 3.1, t * 0.031, 9.0)));
  vec3 e1 = normalize(cross(A, vec3(0.31, 0.93, 0.17))), e2 = cross(A, e1);
  // Each band's gap sits at its own angle, so the gaps never line up into a 'C'.
  float tho = s * 3.05 + uSeed * 2.4 + 0.25 * gnoise(vec3(uSeed, t * 0.037, 6.2));
  vec3 rad = cos(tho) * e1 + sin(tho) * e2;
  float Ro = (0.8 + uOffset.y * 0.12) * (1.0 - 0.2 * uGather) * (1.0 + 0.05 * uLow * uReact) * (1.0 + 0.035 * uBreath);
  T = normalize(mix(T, -sin(tho) * e1 + cos(tho) * e2, uOrb));
  B = normalize(mix(B, -rad, uOrb));
  c = mix(c, rad * Ro, uOrb);
  vec3 Nw = normalize(mix(N, A, uOrb));
  // Twist of the cross-section along the sweep. Edge-on regions become the fold lines.
  // Orb bands rest closer to the sphere's surface (an open ring at idle); the sweep leans more.
  float a = mix(0.85, 1.08, uOrb) + uFold * (0.8 * sin(s * 2.0 + uTwist + uSeed * 1.3)
                          + 0.5 * gnoise(vec3(s * 0.8 + uSeed, uTwist * 0.37, 2.1)));
  // Listening: the veil turns its face toward the viewer.
  a = mix(a, 0.12, uFace * mix(0.55, 0.85, uOrb));
  // Thinking: the rotation lives inside the material. A twist wave travels along the sheet, so the
  // cross-section rolls like silk turning in a current; edge-on fold lines circulate continuously
  // while the centreline (the overall form) stays where it is. Tapered at the ends so they never flip.
  // Two roll waves at an irrational speed ratio (golden) with a slowly wandering wavelength, so the
  // roll never settles into a repeating cycle (a single travelling sine is periodic by construction).
  // The roll is a travelling field, not a travelling sine: coherent noise advected along the sheet that
  // also evolves as it travels, so the sheet never returns to an earlier configuration (a sine repeats
  // every 2π of travel). A small sine keeps the rolling direction legible.
  a += uRollAmp * (1.0 + 0.5 * uOrb) * sqrt(max(1.0 - s * s, 0.0))
     * (1.25 * gnoise(vec3(s * 1.5 - uRoll * 0.42, uSeed * 1.3, uRoll * 0.11))
        + 0.3 * sin(s * 2.8 - uRoll + uSeed * 0.7));
  vec3 w = B * cos(a) + Nw * sin(a);
  vec3 n = normalize(cross(T, w));
  float width = uWidth * pow(max(sin(3.14159265 * u), 0.0), mix(0.8, 1.8, uOrb)) * (0.85 + 0.25 * gnoise(vec3(s * 1.1, uSeed, t * 0.05)));
  // Small sizes (either form): speaking visibly swells the veil so it reads without a label.
  width *= (1.0 + 0.1 * uBreath) * mix(1.0, 0.3, uArc) * mix(1.0, 0.52, uOrb) * (1.0 + uOrb * uLow * uReact * 0.45) * (1.0 + uLow * uReact * (0.6 * uArc + 0.25 * uSmall * (1.0 - uArc))); // breath: the veil gently opens and settles
  vec3 p = c + w * v * width + uOffset * (1.0 - 0.6 * uGather) * (1.0 - max(uArc, uOrb));
  // Coherent, low-frequency domain warp. One octave keeps the material silky; gentler on the arc
  // so its silhouette stays legible at 44 px.
  p += mix(0.24, 0.07, max(uArc, uOrb * 0.6)) * vnoise(p * 0.7 + vec3(uSeed, 0.0, t * 0.093));
  // Voice: a billow that travels along the sweep plus a soft upper-band shimmer.
  // Two overlapping wavelengths at different speeds: a soft, layered swell rather than one rigid sine sliding.
  // The orb's thin bands turn fold lines faster across pixels, so its billow travels slower (no one-frame pops).
  float ap = uAudioPhase * mix(1.0, 0.5, uOrb);
  float travel = (0.62 * sin(s * 2.2 - ap * 1.6 + uSeed) + 0.38 * sin(s * 3.7 - ap * 2.7 + uSeed * 1.9 + 1.3))
               * (0.35 + 0.65 * v);
  p += n * pulses(s) * 0.05 * (0.3 + 0.7 * v) + B * 0.03 * uBreath;
  p += n * uReact * (uLow * mix(0.17, 0.1, uOrb) * travel
                   + uHigh * 0.035 * (1.0 - 0.5 * uOrb) * gnoise(vec3(s * 3.2, v * 1.8, uAudioPhase * 0.9 + uSeed)));
  // Attention: the veil gathers toward a focal region.
  p = mix(p, FOCUS + (p - FOCUS) * 0.74, uGather * (1.0 - max(uArc, uOrb)));
  gPre = p;
  return p;
}

void main(){
  float u = aUV.x, v = aUV.y;
  vec3 p  = sheet(u, v);
  vec3 pre = gPre;
  // Finite-difference taps stay inside [0,1]: no evaluation outside the sheet's domain.
  vec3 pu = sheet(u + (u < 0.5 ? 0.0025 : -0.0025), v);
  vec3 pv = sheet(u, v + (v < 0.5 ? 0.0025 : -0.0025));
  vNormal = cross(pu - p, pv - p);
  vWorld = p;
  vUV = aUV;
  float s = u * 2.0 - 1.0;
  // Luminous variation along the sheet: a few broad bright regions plus a focal bias.
  float var = smoothstep(-0.45, 0.55, gnoise(vec3(s * 1.3 + uSeed * 2.0, 0.4, uPhase * 0.071)));
  float focal = mix(exp(-dot(pre - FOCUS, pre - FOCUS) * 2.2), exp(-(s - S0) * (s - S0) / 0.18), max(uArc, uOrb));
  vVar = 0.35 + 0.65 * var + (0.6 + 0.8 * uGather) * focal;
  // Orb: stronger variation along each band, so the outline reads as luminous arcs with dark gaps
  // (light curled into a sphere), never as a continuous glass rim.
  float arcs = smoothstep(-0.25, 0.45, gnoise(vec3(s * 2.2 + uSeed * 3.0, 1.7, uPhase * 0.06)));
  vVar = mix(vVar, 0.08 + 1.25 * arcs + 0.5 * focal, uOrb);
  // Small-size thinking: the material roll also shows as one soft bright segment travelling along
  // the veil (a loading cue carried by light; the form itself stays still).
  // An evolving field (advected noise), not a sine, so the travelling light never repeats a lap.
  float seg = pow(smoothstep(-0.15, 0.55, gnoise(vec3(s * 1.3 - uRoll * 0.4, 3.1 + uSeed, uRoll * 0.09))), 2.0);
  // The orb carries this cue at every size: light circulating around its bands reads as the spiral of
  // a thinking orb, while the form itself stays still.
  vVar *= mix(1.0, mix(0.3 + 2.4 * seg, 0.15 + 3.2 * seg, uOrb), max(max(uArc, uSmall), uOrb * 0.85) * clamp(uRollAmp / 0.95, 0.0, 1.0));
  vPulse = pulses(s);
  gl_Position = uViewProj * vec4(p, 1.0);
}`;

const SHEET_FS = /* glsl */ `#version 300 es
precision highp float;
centroid in vec3 vWorld;
centroid in vec3 vNormal;
centroid in vec2 vUV;
centroid in float vVar;
centroid in float vPulse;
uniform vec3 uCam;
uniform float uIntensity, uEdge, uBody, uLevel, uReact, uTint, uScale, uRim, uCompact, uDepthK, uCrownCut;
uniform vec3 uAccentCol, uPrimaryCol, uSecondaryCol; // linear RGB, luminance-normalised in JS
uniform float uLightS;
uniform float uOrb;
uniform float uGlass; // speaking orb: strength of the white glass edge (0 = off)
out vec4 outColor;
void main(){
  vec3 V = normalize(uCam - vWorld);
  float nl = length(vNormal);
  float c = nl > 1e-8 ? abs(dot(vNormal / nl, V)) : 0.0;
  // Emissive path length through a thin sheet, softened so edge-on stays finite.
  // Compact sizes soften edge-on peaks a little more, so fold lines stay anti-aliased at 44 px.
  // Sheets further back (uDepthK) also get softer fold lines: atmospheric depth, not a uniform plane.
  // The orb's long bands sweep edge-on lines across pixels; a slightly lower peak keeps them temporally stable.
  float path = inversesqrt(c * c + 0.03 + 0.03 * uCompact + 0.05 * uDepthK + 0.035 * uOrb);
  // The sheet is only defined on [0,1]^2; centroid sampling can still sit on its boundary.
  vec2 uv = clamp(vUV, 0.0, 1.0);
  float v = uv.y;
  // Lead edge widens at compact sizes so it reads as a confident line rather than a hairline.
  float lead = smoothstep(0.0, 0.05 + 0.06 * uDepthK, v) * exp(-v * mix(6.0, 3.6, uCompact) * (1.0 - 0.35 * uDepthK));
  float body = smoothstep(0.0, 0.1, v) * (1.0 - smoothstep(0.35, 1.0, v)) * (1.0 + 0.3 * uCompact);
  // Ends fade earlier higher up the sheet, so the silhouette rounds off instead of ending in a flat wall.
  // Orb bands are nearly closed loops, so their ends fade over a short span.
  float ef = 1.0;
  float ends = smoothstep(0.0, (0.32 + 0.22 * v) * ef, uv.x) * (1.0 - smoothstep(1.0 - (0.3 + 0.22 * v) * ef, 1.0, uv.x));
  ends *= ends;
  float voice = 1.0 + uLevel * uReact * 0.9 + vPulse * 1.7;
  // Rim light (speaking): the sheet's boundaries carry the voice - lead edge, crown edge and edge-on silhouettes.
  float crown = smoothstep(0.78, 0.94, v) * (1.0 - smoothstep(0.94, 1.0, v)); // a line, not a band
  float silhouette = smoothstep(2.2, 5.2, path);
  // Tighter than the lead glow: crisp, not wide. The orb's long bands sweep faster across pixels while
  // speaking, so its rim line is a little wider to stay temporally stable (no one-frame pops).
  float leadLine = smoothstep(0.0, 0.03, v) * exp(-v * mix(16.0, 8.0, uOrb));
  // Syllable pulses run along the rim lines as they travel.
  float rim = uRim * (leadLine * 0.8 + crown * 0.5 + silhouette * 0.35 * body) * (1.0 + 1.0 * vPulse);

  // The crown is the thin part of the sheet. Where it lies face-on it must carry almost no light of its own:
  // a uniform face-on floor there, coloured with the crown's violet, is what read as a dim purple plate with a
  // hard outline (the sheet's far border, rounded by the end fades) whenever the thinking roll turned a broad
  // piece of the upper sheet toward the viewer. Two causes, both removed at the source:
  //  - the lead light's exponential tail never reached zero, so it stopped abruptly at the far border (v = 1);
  //  - the face-on floor (path ~ 1) of the upper sheet; its edge-on folds (path > 2) keep their light.
  // uCrownCut is eased (1 - rim), so the speaking crown, which is lit by the voice, keeps its aurora haze;
  // it also fades out toward compact sizes.
  float crownFace = smoothstep(0.3, 0.8, v) * uCrownCut;
  float tail = 1.0 - smoothstep(0.5, 1.0, v) * uCrownCut;
  float faceFloor = mix(1.0, smoothstep(1.1, 2.0, path), crownFace);
  float e = ((uEdge * voice * lead * 1.5 * tail + uBody * body * 0.32) * faceFloor + rim) * ends * path * max(vVar, 0.0) * uIntensity;
  // Palette: cyan-white lead edge, electric-blue body, muted violet crown.
  // Palette: accent = luminous edge, primary = body, secondary = crown. Thinking (uTint) leans the body
  // slightly toward the accent and the crown slightly warmer, so the state shift works for any palette.
  // Light mode: pale accents (cream, white) turn muddy as ink, so the lead stroke takes the primary hue.
  vec3 leadCol = mix(uAccentCol, uPrimaryCol * (0.776 / 0.30), uLightS * 0.75);
  vec3 bodyCol = mix(uPrimaryCol, mix(uPrimaryCol, uAccentCol, 0.25), uTint);
  vec3 topCol  = mix(uSecondaryCol, uSecondaryCol * vec3(1.15, 0.95, 0.9), uTint);
  vec3 col = mix(leadCol, bodyCol, smoothstep(0.0, 0.22, v));
  col = mix(col, topCol, smoothstep(0.3, 0.95, v));
  col = mix(col, leadCol, clamp(uRim * crown * 0.7, 0.0, 0.7)); // rim reads as light, not as more violet
  // Depth: farther sheets recede.
  float depth = smoothstep(-1.2, 0.8, vWorld.z);
  e *= mix(0.4, 1.0, depth);
  outColor = vec4(col * e * 0.22 * uScale, 0.0);
  // Glass edge (macOS Tahoe glass-wave reference): where a band turns edge-on at the orb's outline, a thin,
  // nearly white Fresnel line catches the light. It is a reflection, so it is whiter than the body and is
  // lit from one side (upper left), brightest at the crest and fading round the sides, not a drawn ring.
  // The term is smooth (no hard threshold), so the line stays stable as bands sweep across pixels.
  if (uGlass > 0.0) {
    float graze = 1.0 - c;
    float g2 = graze * graze; float fres = g2 * g2 * g2;               // (1-cos)^6: thin, only near edge-on
    vec2 r2 = vWorld.xy; float rl = length(r2);
    float outer = smoothstep(0.45, 0.8, rl);                         // the outline, not inner crossings
    float lit = smoothstep(-0.35, 0.9, dot(r2 / max(rl, 1e-4), vec2(-0.62, 0.78)));
    float g = uGlass * fres * outer * (0.15 + 0.85 * lit) * ends * smoothstep(0.0, 0.08, v) * mix(0.4, 1.0, depth);
    vec3 white = mix(vec3(1.0), leadCol, 0.12);
    outColor.rgb += white * g * 3.5 * uScale; // 3.5: a clear crest line; 6 starts to glare
  }
}`;

const POST_VS = /* glsl */ `#version 300 es
out vec2 vUv;
void main(){
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const POST_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform float uExposure, uGlow, uInvScale, uDither, uDebug, uEdgeFade, uCompactP, uLodA, uLodB, uLight;
out vec4 outColor;
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
// Cubic B-spline mip sampling from 4 bilinear taps: smooth glow without blocky mip artifacts.
vec3 smoothLod(vec2 uv, float lod){
  vec2 size = vec2(textureSize(uTex, int(lod)));
  vec2 p = uv * size - 0.5, f = fract(p), i = p - f;
  vec2 w0 = (1.0-f)*(1.0-f)*(1.0-f)/6.0, w1 = (4.0 - 6.0*f*f + 3.0*f*f*f)/6.0;
  vec2 w2 = (1.0 + 3.0*f + 3.0*f*f - 3.0*f*f*f)/6.0, w3 = f*f*f/6.0;
  vec2 g0 = w0 + w1, g1 = w2 + w3;
  vec2 h0 = (i - 0.5 + w1 / g0) / size, h1 = (i + 1.5 + w3 / g1) / size;
  return g0.y * (g0.x * textureLod(uTex, vec2(h0.x, h0.y), lod).rgb + g1.x * textureLod(uTex, vec2(h1.x, h0.y), lod).rgb)
       + g1.y * (g0.x * textureLod(uTex, vec2(h0.x, h1.y), lod).rgb + g1.x * textureLod(uTex, vec2(h1.x, h1.y), lod).rgb);
}
void main(){
  vec3 h = texture(uTex, vUv).rgb;
  vec3 g = uGlow > 0.0 ? smoothLod(vUv, uLodA) * 0.45 + smoothLod(vUv, uLodB) * 0.55 : vec3(0.0);
  vec3 x = (h + g * uGlow) * uInvScale * uExposure;
  if (uDebug > 1.5) x = g * uInvScale * uExposure * 4.0; // diagnostic: the glow layer alone, amplified
  // Filmic roll-off: bright blue saturates toward cyan-white instead of clipping.
  vec3 m = 1.0 - exp(-x);
  float L = dot(x, vec3(0.2126, 0.7152, 0.0722));
  m += vec3(0.09, 0.05, -0.02) * smoothstep(1.6, 5.0, L);   // champagne only at peak
  vec3 col = pow(clamp(m, 0.0, 1.0), vec3(1.0 / 2.2));
  col += uDither * (hash(gl_FragCoord.xy) + hash(gl_FragCoord.yx + 17.0) - 1.0) / 255.0; // static TPDF dither
  col = max(col, 0.0);
  vec4 darkOut = vec4(col, max(col.r, max(col.g, col.b)));
  // Light mode: emitted light cannot show on white, so the same light is read as ink on paper.
  // Coverage = how much light; denser light becomes deeper, more saturated ink of the same hue,
  // so the luminous lead edge becomes the strongest stroke. Output is premultiplied over the page.
  // Ink takes far less glow than light does: on paper, a halo reads as a smudge, not as light.
  vec3 mL = 1.0 - exp(-(h + g * uGlow * 0.3) * uInvScale * uExposure);
  float cov = max(mL.r, max(mL.g, mL.b));
  vec3 hue = clamp(mL / max(cov, 1e-4), 0.0, 1.0);
  float grey = dot(hue, vec3(0.2126, 0.7152, 0.0722));
  vec3 sat = clamp(mix(vec3(grey), hue, 2.3), 0.0, 1.0);           // highlights keep their colour
  vec3 ink = pow(sat * mix(0.9, 0.42, smoothstep(0.15, 0.95, cov)), vec3(1.0 / 2.2));
  float ia = clamp(pow(cov, 0.8) * 0.95 + uDither * (hash(gl_FragCoord.yx) - 0.5) / 255.0, 0.0, 1.0);
  vec4 outv = mix(darkOut, vec4(ink * ia, ia), uLight);
  // The component must never reveal its own rectangle: fade light out near the canvas edges.
  vec2 ed = min(vUv, 1.0 - vUv);
  outv *= smoothstep(0.0, uEdgeFade, ed.x) * smoothstep(0.0, uEdgeFade, ed.y);
  // Compact embeds usually sit in rounded containers: soften the corners as the size shrinks
  // (corners only, so the sweep's tips are not clipped).
  outv *= mix(1.0, 1.0 - smoothstep(0.44, 0.6, length(vUv - 0.5)), uCompactP);
  if (uDebug > 0.5) { // diagnostic: paint invalid HDR texels magenta (level 0) or yellow (glow mips)
    bvec3 b0 = bvec3(isnan(h.r) || isinf(h.r) || h.r < 0.0, isnan(h.g) || isinf(h.g) || h.g < 0.0, isnan(h.b) || isinf(h.b) || h.b < 0.0);
    bvec3 b1 = bvec3(isnan(g.r) || isinf(g.r), isnan(g.g) || isinf(g.g), isnan(g.b) || isinf(g.b));
    if (any(b0)) outv = vec4(1.0, 0.0, 1.0, 1.0); else if (any(b1)) outv = vec4(1.0, 1.0, 0.0, 1.0);
  }
  outColor = outv;
}`;

// ───────────────────────────── states ─────────────────────────────

// Each state is a behaviour, not just a look:
//   idle      breathes on an irregular rhythm, drifting slowly
//   listening leans in, turns to face the viewer, absorbs incoming syllables toward the source
//   thinking  the material rolls: a twist wave travels along the sheet (surging, then settling, each cycle)
//             while fold tension builds and releases. The form itself never rotates.
//   speaking  opens up and emits each syllable outward from the source as a travelling pulse of light
const STATES = {
  // absorb: syllable pulses travel inward (1, listening) or outward (0); eased like everything else.
  //          speed gather twist fold  body  edge  expo  react tint breath face think rim  absorb
  idle:      [0.5,  0.0,  0.1,  0.75, 0.55, 0.85, 0.95, 0.25, 0.0, 1.0,  0.0, 0.0,  0.0, 0.0],
  listening: [0.35, 1.0,  0.08, 0.45, 0.6,  1.3,  1.05, 0.55, 0.2, 0.45, 1.0, 0.0,  0.0, 1.0],
  thinking:  [0.6,  0.35, 0.3,  0.9,  0.3,  1.2,  0.95, 0.15, 1.0, 0.12, 0.0, 1.0,  0.0, 0.0],
  speaking:  [0.75, 0.15, 0.2,  0.8,  0.5,  1.1,  1.0,  1.0,  0.35, 0.25, 0.3, 0.0,  1.0, 0.0],
};
const K = { speed: 0, gather: 1, twist: 2, fold: 3, body: 4, edge: 5, expo: 6, react: 7, tint: 8, breath: 9, face: 10, think: 11, rim: 12, absorb: 13 };
// State changes: every state-driven value (shape, motion amounts, colour, speed) moves on ONE critically
// damped spring, so form, palette and motion arrive together (within 2% after about 1.5 s) and nothing
// jolts at the instant of change (the spring starts at rest). Speeds are never applied as t * speed: each
// feeds its own integrated clock, so a change of speed accelerates the motion and can never jump its phase.
const STATE_OMEGA = 3.9;

// Orb axes sit 35-65 degrees from the view direction. Nearer the view axis, a band traces the silhouette
// (a glass-rim look); nearer 90 degrees, a whole band turns edge-on into a sub-pixel line that flickers.
const SHEETS = [
  { seed: 0.0, width: 1.25, bend: 0.0,  offset: [0, 0, 0],          intensity: 1.0,  depth: 0,    axis: [0.62, 0.52, 0.58] },
  { seed: 1.7, width: 0.7,  bend: 0.9,  offset: [0.12, -0.2, -0.3], intensity: 0.55, depth: 0.55, axis: [0.78, -0.45, 0.43] },
  { seed: 3.9, width: 1.1,  bend: -0.7, offset: [-0.08, 0.2, -0.55], intensity: 0.38, depth: 1,    axis: [-0.5, 0.7, 0.5] },
];

// Damped spring integrated in fixed sub-steps, so it behaves the same at any frame rate.
function springZ(x, v, target, omega, zeta, dt) {
  const n = Math.max(1, Math.ceil(dt * 240)), h = dt / n;
  for (let i = 0; i < n; i++) { v += (-2 * zeta * omega * v - omega * omega * (x - target)) * h; x += v * h; }
  return [x, v];
}
const hash1 = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const easeInOut = (x) => x * x * (3 - 2 * x);
const smoothstep01 = (e0, e1, x) => easeInOut(Math.max(0, Math.min(1, (x - e0) / (e1 - e0))));

// Critically damped spring, exact for any dt (frame-rate independent, unconditionally stable).
function spring(x, v, target, omega, dt) {
  const ex = Math.exp(-omega * dt);
  const d = x - target;
  const tmp = (v + omega * d) * dt;
  return [target + (d + tmp) * ex, (v - omega * tmp) * ex];
}

// ───────────────────────────── palette ─────────────────────────────

/** Curated palettes. accent = luminous edge, primary = body, secondary = crown. */
export const PRESETS = {
  aurora: { accent: '#adedff', primary: '#4a94ff', secondary: '#9470e5' },
  lagoon: { accent: '#c9fff1', primary: '#22c7b0', secondary: '#2f6bff' },
  orchid: { accent: '#ffd6f5', primary: '#c44cff', secondary: '#5b3dff' },
  ember:  { accent: '#ffe3b8', primary: '#ff7a3d', secondary: '#c2306b' },
  solar:  { accent: '#fff6c9', primary: '#ffc23d', secondary: '#ff6a3d' },
  mono:   { accent: '#ffffff', primary: '#9aa4b5', secondary: '#5a6170' },
};
// Each role keeps the perceived brightness of the original design, so any colour changes hue, not intensity.
const ROLE_LUM = { accent: 0.776, primary: 0.30, secondary: 0.234 };
function hexToLinear(hex) {
  const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(String(hex).trim());
  if (!m) return null;
  let h = m[1]; if (h.length === 3) h = h.replace(/./g, (c) => c + c);
  return [0, 2, 4].map((i) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
}
function roleColor(hex, role) {
  const c = hexToLinear(hex); if (!c) return null;
  const lum = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  // Near-black picks are lifted toward a neutral rather than amplified into noise.
  const base = lum < 0.004 ? [0.5, 0.5, 0.5] : c, l = lum < 0.004 ? 0.5 : lum;
  return base.map((v) => v * ROLE_LUM[role] / l);
}

// ───────────────────────────── shared renderer ─────────────────────────────
// One GPU context serves every Veil on the page. Browsers cap live WebGL contexts (about 8-16) and evict
// the oldest, so one context per component breaks galleries and product pages. Each instance keeps its
// own lightweight 2D canvas in the DOM, so layering, clipping and scrolling stay native. The shared
// context renders the instance and the result is copied into that canvas. Shaders compile and meshes
// upload once per page, and a single animation loop drives every instance.

function compile(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s); gl.deleteShader(s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
  return p;
}
function uniformsOf(gl, p) {
  const out = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name; out[name] = gl.getUniformLocation(p, name); }
  return out;
}
// Sheet meshes: rows concentrated near the luminous lead edge (v = 0). The brightness term (1 / |cos θ|)
// is steep, so where the fabric turns edge-on a coarse mesh breaks a fold line into dashes. Large
// canvases get a dense mesh; small ones a light mesh (triangles are sub-pixel there).
function makeMesh(gl, U, V) {
  const verts = new Float32Array(U * V * 2), idx = new Uint16Array((U - 1) * (V - 1) * 6);
  for (let j = 0, k = 0; j < V; j++) for (let i = 0; i < U; i++) { verts[k++] = i / (U - 1); verts[k++] = Math.pow(j / (V - 1), 1.5); }
  for (let j = 0, k = 0; j < V - 1; j++) for (let i = 0; i < U - 1; i++) {
    const a = j * U + i; idx[k++] = a; idx[k++] = a + 1; idx[k++] = a + U; idx[k++] = a + 1; idx[k++] = a + U + 1; idx[k++] = a + U;
  }
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  const vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const ibo = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { vao, vbo, ibo, count: idx.length };
}

let SHARED = null;
function acquireRenderer(ownCanvas) {
  if (ownCanvas) return makeRenderer(ownCanvas, false);
  if (!SHARED || SHARED.destroyed) SHARED = makeRenderer(document.createElement('canvas'), true);
  SHARED.refs++;
  return SHARED;
}
/** Page-level diagnostics: how many instances share how many GPU contexts, and the last frame's GPU time. */
export function rendererStats() {
  const r = SHARED && !SHARED.destroyed ? SHARED : null;
  return r ? { contexts: 1, instances: r.instances.size, gpuMs: r.gpuMs, canvas: [r.canvas.width, r.canvas.height] } : { contexts: 0, instances: 0 };
}

/** Test hook: simulate a GPU reset on the shared context, then restore it after `ms`. */
export function _simulateContextLoss(ms = 300) {
  const ext = SHARED && !SHARED.destroyed && SHARED.gl.getExtension('WEBGL_lose_context');
  if (!ext) return false;
  ext.loseContext(); setTimeout(() => ext.restoreContext(), ms); return true;
}

function makeRenderer(canvas, shared) {
  const r = { canvas, shared, refs: 0, gl: null, res: null, lost: false, gen: 0, destroyed: false,
    instances: new Set(), raf: 0, timer: null, gpuQuery: null, gpuMs: null };
  r.init = () => {
    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('Forma Veil requires WebGL2');
    r.gl = gl;
    r.timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    const sheetProg = compile(gl, SHEET_VS, SHEET_FS), postProg = compile(gl, POST_VS, POST_FS);
    r.res = {
      floatOK: !!gl.getExtension('EXT_color_buffer_float'), sheetProg, postProg,
      meshHi: makeMesh(gl, 512, 112), meshMid: makeMesh(gl, 384, 80), meshLo: makeMesh(gl, 256, 48), meshMin: makeMesh(gl, 128, 28), emptyVao: gl.createVertexArray(),
      samples: Math.min(4, gl.getParameter(gl.MAX_SAMPLES)), su: uniformsOf(gl, sheetProg), pu: uniformsOf(gl, postProg),
    };
    r.gen++;
  };
  // The shared output surface only ever grows, so instances of different sizes never thrash it.
  r.ensureSize = (w, h) => {
    if (!shared) return;
    if (canvas.width < w || canvas.height < h) { canvas.width = Math.max(canvas.width, w); canvas.height = Math.max(canvas.height, h); }
  };
  r.schedule = () => {
    if (r.raf || r.lost || r.destroyed) return;
    for (const i of r.instances) if (i.wantsFrame()) { r.raf = requestAnimationFrame(r.frame); return; }
  };
  // One loop for every running instance; the GPU timer measures the whole frame (all instances).
  r.frame = (now) => {
    r.raf = 0;
    if (r.lost || r.destroyed) return;
    const gl = r.gl, q = r.timer && !r.gpuQuery ? gl.createQuery() : null;
    if (q) gl.beginQuery(r.timer.TIME_ELAPSED_EXT, q);
    for (const i of r.instances) if (i.wantsFrame()) i.tick(now);
    if (q) { gl.endQuery(r.timer.TIME_ELAPSED_EXT); r.gpuQuery = q; }
    else if (r.gpuQuery && gl.getQueryParameter(r.gpuQuery, gl.QUERY_RESULT_AVAILABLE)) {
      if (!gl.getParameter(r.timer.GPU_DISJOINT_EXT)) r.gpuMs = gl.getQueryParameter(r.gpuQuery, gl.QUERY_RESULT) / 1e6;
      gl.deleteQuery(r.gpuQuery); r.gpuQuery = null;
    }
    r.schedule();
  };
  r.release = (inst) => {
    r.instances.delete(inst);
    if (!shared || --r.refs <= 0) r.destroy();
  };
  r.destroy = () => {
    if (r.destroyed) return;
    r.destroyed = true; cancelAnimationFrame(r.raf);
    const gl = r.gl, R = r.res;
    if (gl && R && !gl.isContextLost()) {
      gl.deleteProgram(R.sheetProg); gl.deleteProgram(R.postProg);
      for (const m of [R.meshHi, R.meshMid, R.meshLo, R.meshMin]) { gl.deleteBuffer(m.vbo); gl.deleteBuffer(m.ibo); gl.deleteVertexArray(m.vao); }
      gl.deleteVertexArray(R.emptyVao);
      if (r.gpuQuery) gl.deleteQuery(r.gpuQuery);
      // A shared, page-owned context is released immediately rather than waiting for garbage collection.
      if (shared) gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
    r.res = null;
  };
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault(); r.lost = true; cancelAnimationFrame(r.raf); r.raf = 0; r.gpuQuery = null;
    for (const i of r.instances) i.onLost();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    if (r.destroyed) return;
    r.lost = false; r.init();
    for (const i of r.instances) i.onRestored();
    r.schedule();
  });
  r.init();
  return r;
}

// ───────────────────────────── engine ─────────────────────────────

export function createVeil(canvas, opts = {}) {
  const o = {
    state: 'idle', quality: 'adaptive', maxDpr: 2, intensity: 1, speed: 1, glow: 0.35, glass: 1,
    form: 'sweep', // 'sweep' at every size (default); 'arc' or 'auto' (arc below ~96 px) are opt-in
    colors: null,  // { primary, secondary, accent } as CSS hex, or a preset name (see PRESETS)
    theme: 'dark', // 'dark' (emitted light) or 'light' (the same light rendered as ink on a light surface)
    onPerformance: null, autoPause: true,
    shared: true,  // one GPU context for every Veil on the page; false = this instance owns its own context
    ...opts,
  };
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

  const r = acquireRenderer(o.shared === false ? canvas : null);
  const ctx2d = r.shared ? canvas.getContext('2d') : null;
  let gl = r.gl, tg = null; // tg: this instance's render targets, living in the renderer's context
  let state = STATES[o.state] ? o.state : 'idle';
  const P = STATES[state].slice(), PV = new Array(P.length).fill(0);
  const palV = new Float32Array(9); // palette velocity: colour rides the same spring as the form
  const audioT = { level: 0, low: 0, mid: 0, high: 0 }, audio = { ...audioT };
  const view = { tx: 0, ty: 0, x: 0, y: 0, vx: 0, vy: 0 };
  let phase = 7.3, twist = 0, audioPhase = 0;
  // Choreography state (see STATES): breath, thinking cycle + material roll, syllable pulses.
  let breathPhase = 0, breath = 0, thinkClock = 0, cycStart = 0, cycEnd = 2.6, cycN = 0, cycP = 0;
  let foldPulse = 0, foldV = 0, roll = 0;
  let slowLvl = 0, sinceOnset = 1, pulseIdx = 0;
  const pulseAge = new Float32Array([9, 9, 9, 9]), pulseAmp = new Float32Array(4);
  const TAU = Math.PI * 2;
  let trace = null; // test hook: per-step snapshot during renderAt
  let light = o.theme === 'light' ? 1 : 0; // eased 0..1 between dark and light rendering
  let smallLife = 0; // 0 at >= 160 px, 1 at <= 48 px: how much small-size liveliness is added
  let orb = o.form === 'orb' ? 1 : 0;      // eased 0..1 into the orb form (dissolves through the change)
  const palHex = { ...PRESETS.aurora }, palT = new Float32Array(9), pal = new Float32Array(9);
  function setPalette(c) {
    const src = typeof c === 'string' ? PRESETS[c] : c;
    if (!src) return;
    for (const role of ['accent', 'primary', 'secondary']) if (src[role] && hexToLinear(src[role])) palHex[role] = src[role];
    ['accent', 'primary', 'secondary'].forEach((role, i) => palT.set(roleColor(palHex[role], role), i * 3));
  }
  setPalette(o.colors || 'aurora'); pal.set(palT);

  let arc = -1; // 0 = sweep form, 1 = compact arc form (eased when the size or option changes)
  // Two discrete forms (in-between geometry reads as a hybrid, so it is never shown): arc below 88 px,
  // sweep above 104 px, hysteresis between. A size change crossing over dissolves out and back in.
  let arcMode = null;
  const arcTarget = () => {
    if (o.form === 'arc') return 1;
    if (o.form === 'sweep' || o.form === 'orb') return 0;
    const px = Math.min(canvas.clientWidth, canvas.clientHeight);
    arcMode = arcMode === null ? px < 96 : arcMode ? px < 104 : px < 88;
    return arcMode ? 1 : 0;
  };
  let paused = false, visible = true, onscreen = true, disposed = false;
  let last = 0, scale = 1, frameTimes = [], perfClock = 0, lowStreak = 0, highStreak = 0;
  const dbg = { glow: true, dither: true, mark: false, msaa: true }; // test switches (setDebug)

  function targets() {
    const dprCap = o.quality === 'low' ? 1 : o.quality === 'high' ? 2 : o.maxDpr;
    // Orb bands can turn edge-on along their whole length, becoming thinner than a pixel; 4x MSAA alone
    // breaks such a line into dots. The orb therefore supersamples 1.5x (resolved by the canvas downscale).
    const ss = (o.form === 'orb' ? 1.25 : 1) * (globalThis.__veilSS || 1);
    const dpr = Math.min(devicePixelRatio || 1, dprCap) * (o.quality === 'adaptive' ? scale : 1) * ss;
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr)), h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    const samples = dbg.msaa ? r.res.samples : 0;
    if (tg && tg.gen === r.gen && w === tg.w && h === tg.h && samples === tg.samples) return;
    freeTargets();
    canvas.width = w; canvas.height = h; r.ensureSize(w, h);
    const fmt = r.res.floatOK ? gl.RGBA16F : gl.RGBA8;
    tg = { w, h, samples, gen: r.gen };
    tg.msaaRb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, tg.msaaRb);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, fmt, w, h);
    tg.msaaFb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, tg.msaaFb);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, tg.msaaRb);
    tg.levels = Math.min(5, Math.floor(Math.log2(Math.max(w, h))) + 1);
    tg.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tg.tex);
    gl.texStorage2D(gl.TEXTURE_2D, tg.levels, fmt, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    tg.resolveFb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, tg.resolveFb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tg.tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  function freeTargets() {
    if (!tg) return;
    if (tg.gen === r.gen && gl && !gl.isContextLost()) {
      gl.deleteRenderbuffer(tg.msaaRb); gl.deleteFramebuffer(tg.msaaFb);
      gl.deleteTexture(tg.tex); gl.deleteFramebuffer(tg.resolveFb);
    }
    tg = null;
  }

  // ── simulation ──
  function step(dt) {
    light += ((o.theme === 'light' ? 1 : 0) - light) * (1 - Math.exp(-dt * 5)); // theme changes cross-fade
    orb += ((o.form === 'orb' ? 1 : 0) - orb) * (1 - Math.exp(-dt * 5));
    if (Math.abs(orb - Math.round(orb)) < 0.002) orb = Math.round(orb);
    for (let i = 0; i < 9; i++) [pal[i], palV[i]] = spring(pal[i], palV[i], palT[i], STATE_OMEGA, dt); // colour glides with the form
    const t = STATES[state];
    const motion = reduceMotion.matches ? 0.35 : 1;
    for (let i = 0; i < P.length; i++) [P[i], PV[i]] = spring(P[i], PV[i], t[i], STATE_OMEGA, dt);
    // Audio arrives already enveloped; a light spring removes stair-steps between analyser reads.
    for (const key in audio) audio[key] += (audioT[key] - audio[key]) * (1 - Math.exp(-dt * 30));
    [view.x, view.vx] = spring(view.x, view.vx, view.tx, 2.5, dt);
    [view.y, view.vy] = spring(view.y, view.vy, view.ty, 2.5, dt);
    // Motion scales with display size: drift that reads as calm at 400 px is invisible at 40 px, so small
    // instances move up to about 2.3x faster and breathe more visibly (still irregular, never a uniform pulse).
    const sm = smoothstep01(160, 48, Math.min(canvas.clientWidth, canvas.clientHeight)), life = 1 + 1.3 * sm;
    smallLife = sm;
    const speed = P[K.speed] * o.speed * motion * life;
    phase += dt * speed;
    twist += dt * P[K.twist] * o.speed * motion * life;
    audioPhase += dt * (0.5 + audio.level * 2.8) * motion;
    arc = arc < 0 ? arcTarget() : arc + (arcTarget() - arc) * (1 - Math.exp(-dt * 5));
    if (Math.abs(arc - Math.round(arc)) < 0.002) arc = Math.round(arc);

    // Idle breath: irregular period (~5–7 s), quicker inhale than exhale.
    // Breath: never periodic. The cycle length wanders (about 4.5-8 s), each breath has its own depth,
    // and a slower incommensurate swell rides underneath, so no two breaths match.
    breathPhase += dt * (TAU / 6.2) * (1 + 0.32 * Math.sin(phase * 0.071 + 1.3) * Math.sin(phase * 0.113)) * motion * (1 + 0.45 * sm);
    const depthMod = 0.62 + 0.38 * Math.sin(phase * 0.047 + 0.6) * Math.sin(phase * 0.029 + 2.2);
    breath = (Math.sin(breathPhase + 0.35 * Math.sin(breathPhase)) * depthMod
            + 0.3 * Math.sin(breathPhase * 0.618 + 2.1)) / 1.2 * P[K.breath];

    // Thinking: each cycle (2.4–3.5 s, never the same twice) surges the material roll, while fold
    // tension builds, then releases with a spring overshoot.
    thinkClock += dt * motion * o.speed;
    // While thinking is (eased) fully absent, the cycle is held at its start, so the first thought after
    // entering grows from rest. Decided by the eased amount, never by the state name.
    if (P[K.think] < 0.03) { cycStart = thinkClock; cycEnd = cycStart + 2.1 + 2.0 * hash1(cycN); }
    while (thinkClock >= cycEnd) {
      cycStart = cycEnd; cycEnd = cycStart + 2.1 + 2.0 * hash1(++cycN);
    }
    cycP = (thinkClock - cycStart) / (cycEnd - cycStart);
    // Every cycle is its own thought: its own length (2.1-4.1 s), tension depth and moment of release,
    // so the fold-and-release never settles into a beat.
    const cycDepth = 0.45 + 0.55 * hash1(cycN * 1.7 + 0.3), cycPeak = 0.55 + 0.27 * hash1(cycN * 3.1 + 0.9);
    const foldTarget = P[K.think] * cycDepth * (cycP < cycPeak ? easeInOut(cycP / cycPeak) : 0);
    [foldPulse, foldV] = springZ(foldPulse, foldV, foldTarget, 7, 0.45, dt);
    // Roll speed surges and settles once per cycle but never stops: the phase is integrated,
    // so changes of speed or state can never make it jump.
    roll += dt * motion * o.speed * (0.9 + 1.5 * Math.pow(Math.sin(Math.PI * cycP), 2));
    trace && trace({ state, P: P.slice(), pal: Array.from(pal), roll, rollAmp: P[K.think] * 0.95, foldPulse, breath,
      phase, twist, audioPhase,
      uGather: P[K.gather] + 0.3 * foldPulse,
      uFold: P[K.fold] * (0.75 + 0.5 * Math.sin(phase * 0.23) * Math.sin(phase * 0.089 + 2.0)) + 0.35 * foldPulse,
      // kept for older audit scripts
      fold: foldPulse, gather: P[K.gather], face: P[K.face], rim: P[K.rim], speed: P[K.speed] });

    // Syllable onsets become pulses: absorbed inward while listening, emitted outward while speaking.
    for (let i = 0; i < 4; i++) pulseAge[i] += dt;
    slowLvl += (audio.level - slowLvl) * (1 - Math.exp(-dt / 0.25));
    sinceOnset += dt;
    if (audio.level - slowLvl > 0.07 && audio.level > 0.12 && sinceOnset > 0.15) {
      pulseAge[pulseIdx] = 0;
      pulseAmp[pulseIdx] = (1 - 2 * P[K.absorb]) * Math.min(1, audio.level * 1.4) * P[K.react];
      pulseIdx = (pulseIdx + 1) % 4; sinceOnset = 0;
    }

  }

  function draw() {
    if (disposed || r.lost || !r.res) return;
    gl = r.gl;
    targets();
    const R = r.res, { w, h } = tg, su = R.su, pu = R.pu;
    const motion = reduceMotion.matches ? 0.5 : 1;
    // 0 at >= 160 CSS px, 1 at <= 48 px: the material adapts its proportions to its display size.
    const compact = Math.max(0, Math.min(1, (160 - Math.min(canvas.clientWidth, canvas.clientHeight)) / 112));

    // Camera: fixed three-quarter framing, slow drift on incommensurate rates, plus parallax.
    const aspect = w / h, fovY = 2 * Math.atan(Math.tan(0.3) / Math.min(1, aspect));
    const yaw = 0.16 * Math.sin(phase * 0.043) + 0.07 * Math.sin(phase * 0.0171 + 1.3) + view.x * 0.35;
    const pitch = 0.04 + 0.05 * Math.sin(phase * 0.031 + 0.4) + view.y * 0.25;
    const dist = 4.3;
    const cam = [dist * Math.sin(yaw) * Math.cos(pitch), dist * Math.sin(pitch), dist * Math.cos(yaw) * Math.cos(pitch)];
    if (arc < 0) arc = arcTarget();
    // Dissolve while changing form: fully hidden through the middle of the morph.
    const formVis = (1 - smoothstep01(0.04, 0.22, Math.min(arc, 1 - arc))) * (1 - smoothstep01(0.04, 0.22, Math.min(orb, 1 - orb)));
    // Small-size state signatures: full below 64 px, gone above 120 px.
    const smallK = Math.max(arc, smoothstep01(120, 64, Math.min(canvas.clientWidth, canvas.clientHeight)));
    // Framing is fixed per display size (calibrated from the veil's measured optical centre across all
    // four states). It never follows the shape frame to frame: the form stays anchored like a material,
    // not an object being re-positioned.
    const centred = Math.max(arc, orb); // arc and orb are radially symmetric: no framing offset
    // Orb: a small fixed correction measured from its optical centre across all four states.
    const pan = [(-0.1 + 0.03 + 0.033 * compact) * (1 - centred) - 0.085 * orb, (-0.17 + 0.09 + 0.128 * compact) * (1 - centred) - 0.05 * orb, 0];
    // Small sizes get more breathing room so light never reaches the canvas border (visible square).
    const zoom = 1.07 + 0.12 * compact;
    for (let i = 0; i < 3; i++) cam[i] = cam[i] * zoom + pan[i];
    const vp = mul(perspective(fovY, aspect, 0.1, 20), lookAt(cam, [pan[0], 0.02 + pan[1], -0.15]));

    gl.bindFramebuffer(gl.FRAMEBUFFER, tg.msaaFb);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    gl.useProgram(R.sheetProg);
    gl.uniformMatrix4fv(su.uViewProj, false, vp);
    gl.uniform3fv(su.uCam, cam);
    gl.uniform1f(su.uPhase, phase);
    gl.uniform1f(su.uTwist, twist);
    gl.uniform1f(su.uAudioPhase, audioPhase);
    gl.uniform1f(su.uGather, P[K.gather] + 0.3 * foldPulse);
    gl.uniform1f(su.uFold, P[K.fold] * (0.75 + 0.5 * Math.sin(phase * 0.23) * Math.sin(phase * 0.089 + 2.0)) + 0.35 * foldPulse);
    gl.uniform1f(su.uBreath, breath * motion);
    gl.uniform1f(su.uFace, P[K.face]);
    gl.uniform1f(su.uRoll, roll);
    gl.uniform1f(su.uRollAmp, P[K.think] * 0.95);
    gl.uniform1f(su.uArc, arc);
    gl.uniform1f(su.uOrb, orb);
    gl.uniform1f(su.uSmall, smallK);
    // Loudness is compressed so peaks read as clarity, not as the veil getting bigger and brighter.
    const lvlC = audio.level / (1 + 0.7 * audio.level) * 1.7;
    gl.uniform1f(su.uCompact, compact);
    gl.uniform1f(su.uLightS, light);
    gl.uniform3fv(su.uAccentCol, pal.subarray(0, 3));
    gl.uniform3fv(su.uPrimaryCol, pal.subarray(3, 6));
    gl.uniform3fv(su.uSecondaryCol, pal.subarray(6, 9));
    gl.uniform1f(su.uRim, P[K.rim] * (0.5 + 0.8 * lvlC));
    // Compact sizes keep the crown's soft light: at icon size it reads as body, not as a plate, and the
    // compact framing was calibrated on it.
    gl.uniform1f(su.uCrownCut, (1 - P[K.rim]) * (1 - compact));
    // Glass edge: speaking orb only, dark theme (a white reflection has no meaning as ink on paper).
    gl.uniform1f(su.uGlass, P[K.rim] * orb * (1 - light) * (0.45 + 0.75 * lvlC) * o.glass);
    gl.uniform4fv(su.uPulseAge, pulseAge);
    gl.uniform4fv(su.uPulseAmp, pulseAmp);
    gl.uniform1f(su.uLow, Math.max(audio.low, audio.level * 0.6) * motion);
    gl.uniform1f(su.uHigh, audio.high * motion);
    gl.uniform1f(su.uLevel, lvlC);
    gl.uniform1f(su.uReact, P[K.react]);
    gl.uniform1f(su.uEdge, P[K.edge]);
    gl.uniform1f(su.uBody, P[K.body]);
    gl.uniform1f(su.uTint, P[K.tint]);
    gl.uniform1f(su.uScale, R.floatOK ? 1 : 0.25);
    // Mesh density follows display size: about 4 px per triangle edge or finer at every tier.
    const px = Math.min(canvas.clientWidth, canvas.clientHeight);
    // Orb bands run about twice the length of the sweep, so the orb uses the next denser tier.
    const pxe = orb > 0.5 ? px * 1.4 : px;
    const m = pxe >= 360 ? R.meshHi : pxe >= 200 ? R.meshMid : pxe >= 110 ? R.meshLo : R.meshMin;
    gl.bindVertexArray(m.vao);
    for (const s of SHEETS) {
      if (dbg.only != null && SHEETS.indexOf(s) !== dbg.only) continue; // test hook: one sheet alone
      gl.uniform1f(su.uSeed, s.seed);
      gl.uniform3fv(su.uAxis, s.axis);
      gl.uniform1f(su.uDepthK, dbg.depth === false ? 0 : s.depth);
      gl.uniform1f(su.uWidth, s.width * (1 + 0.3 * compact)); // taller veil when small
      gl.uniform1f(su.uBend, s.bend);
      gl.uniform3fv(su.uOffset, s.offset);
      // Compact idle sits a step dimmer so the active states read as 'on'.
      gl.uniform1f(su.uIntensity, s.intensity * o.intensity * (1 + 0.35 * arc) * (1 - 0.3 * smallK * Math.max(0, (P[K.breath] - 0.45) / 0.55)) * (1 + 0.32 * smallLife * breath * motion) * formVis);
      gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0);
    }
    gl.disable(gl.BLEND);

    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, tg.msaaFb);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, tg.resolveFb);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindTexture(gl.TEXTURE_2D, tg.tex);
    gl.generateMipmap(gl.TEXTURE_2D);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.useProgram(R.postProg);
    gl.uniform1i(pu.uTex, 0);
    gl.uniform1f(pu.uExposure, P[K.expo]);
    gl.uniform1f(pu.uGlow, dbg.glow ? o.glow * (1 + 0.3 * compact) : 0);
    gl.uniform1f(pu.uInvScale, R.floatOK ? 1 : 4);
    gl.uniform1f(pu.uDither, dbg.dither ? 1 : 0);
    gl.uniform1f(pu.uEdgeFade, 0.15 + 0.11 * compact);
    gl.uniform1f(pu.uCompactP, compact);
    gl.uniform1f(pu.uLight, light);
    // Glow radius is a fraction of the canvas, not a fixed mip level: at 56 px a fixed level 4 would be
    // ~3 texels across and wash one uniform haze over the whole canvas.
    const lodShift = Math.log2(Math.min(w, h) / 700);
    gl.uniform1f(pu.uLodA, Math.max(0, Math.round(2 + lodShift)));
    gl.uniform1f(pu.uLodB, Math.max(0, Math.min(tg.levels - 1, Math.round(4 + lodShift))));
    gl.uniform1f(pu.uDebug, dbg.glowOnly ? 2 : dbg.mark ? 1 : 0);
    gl.bindVertexArray(R.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);

    // Shared context: copy this instance's frame (bottom-left region of the shared surface) into its own
    // canvas. 'copy' replaces rather than blends, so premultiplied alpha passes through unchanged.
    if (r.shared) {
      ctx2d.globalCompositeOperation = 'copy';
      ctx2d.drawImage(r.canvas, 0, r.canvas.height - h, w, h, 0, 0, w, h);
    }
  }

  function perf(dtMs, now) {
    if (dtMs < 100) frameTimes.push(dtMs); // longer gaps are stalls (hidden tab, debugger), not load
    if (now - perfClock < 1000) return;
    perfClock = now;
    if (!frameTimes.length) return;
    const sorted = frameTimes.slice().sort((a, b) => a - b);
    const q = (p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] || 0;
    const p50 = q(0.5), p95 = q(0.95);
    frameTimes = [];
    if (o.quality === 'adaptive') {
      // Small steps with hysteresis so the resolution never visibly jumps.
      // Prefer measured GPU time: RAF cadence also slows for throttled or hidden pages, which is not GPU load.
      // With a shared context the GPU time covers every instance, so pressure scales the page as a whole.
      const gpuMs = r.gpuMs, slow = gpuMs != null ? gpuMs > 11 : p50 > 19, fast = gpuMs != null ? gpuMs < 6 : p95 < 15;
      if (slow) { lowStreak++; highStreak = 0; } else if (fast) { highStreak++; lowStreak = 0; } else lowStreak = highStreak = 0;
      if (lowStreak >= 2 && scale > 0.5) { scale = Math.max(0.5, scale * 0.85); lowStreak = 0; }
      if (highStreak >= 4 && scale < 1) { scale = Math.min(1, scale / 0.85); highStreak = 0; }
    }
    o.onPerformance?.({ p50, p95, gpuMs: r.gpuMs, scale, width: tg?.w, height: tg?.h, hdr: r.res?.floatOK, shared: r.shared, instances: r.instances.size });
  }

  function tick(now) {
    const dtMs = last ? now - last : 16.7;
    last = now;
    step(Math.min(dtMs / 1000, 0.05)); // capped: a backgrounded tab resumes as a glide, never a leap
    draw();
    perf(dtMs, now);
  }
  function running() { return !paused && !disposed && !r.lost && (!o.autoPause || (visible && onscreen)); }
  function schedule() {
    if (!running()) last = 0; // resume without a time jump
    r.schedule();
  }

  // ── lifecycle ──
  const ro = new ResizeObserver(() => { if (!running() && !r.lost) draw(); });
  const io = new IntersectionObserver((e) => { onscreen = e[0].isIntersecting; schedule(); });
  const onVis = () => { visible = document.visibilityState === 'visible'; schedule(); };
  // Context loss is handled once by the renderer; instances only drop and rebuild their targets.
  const inst = {
    tick, wantsFrame: running,
    onLost() { tg = null; },
    onRestored() { gl = r.gl; last = 0; draw(); },
  };
  r.instances.add(inst);
  ro.observe(canvas); io.observe(canvas);
  document.addEventListener('visibilitychange', onVis);
  draw();
  schedule();

  return {
    setState(s) { if (STATES[s]) state = s; },
    get state() { return state; },
    setAudioLevel(x) { audioT.level = audioT.low = audioT.mid = clamp01(x); audioT.high = clamp01(x) * 0.5; },
    setAudio({ level = 0, low = level, mid = level, high = 0 } = {}) {
      audioT.level = clamp01(level); audioT.low = clamp01(low); audioT.mid = clamp01(mid); audioT.high = clamp01(high);
    },
    setParams(p = {}) { for (const k of ['intensity', 'speed', 'glow', 'glass']) if (p[k] != null) o[k] = +p[k]; if (!running()) draw(); },
    /** Colours: { primary, secondary, accent } as hex strings (any subset), or a preset name. Eased, never snapped. */
    setColors(c) { setPalette(c); if (!running()) { for (let i = 0; i < 9; i++) { pal[i] = palT[i]; palV[i] = 0; } draw(); } },
    get colors() { return { ...palHex }; },
    /** 'dark' (emitted light) or 'light' (ink on a light surface). Cross-fades over about half a second. */
    setTheme(t) { o.theme = t === 'light' ? 'light' : 'dark'; if (!running()) { light = o.theme === 'light' ? 1 : 0; draw(); } },
    get theme() { return o.theme; },
    setForm(f) { o.form = f; if (!running()) { arc = arcTarget(); orb = f === 'orb' ? 1 : 0; draw(); } },
    setQuality(q) { o.quality = q; scale = 1; if (!running()) draw(); },
    setView(x, y) { view.tx = Math.max(-1, Math.min(1, x)); view.ty = Math.max(-1, Math.min(1, y)); },
    setPaused(b) { paused = !!b; schedule(); },
    /**
     * Deterministic frame: re-simulates from t = 0 at a fixed 60 Hz, then renders and pauses.
     * schedule: a state name, or [[seconds, state], ...] to capture transitions.
     * audioStep(dt) optional: returns { level, low, mid, high } each step (e.g. a seeded SimulatedSpeech).
     */
    renderAt(seconds, timeline = state, audioStep = null, onStep = null) {
      trace = onStep;
      const plan = typeof timeline === "string" ? [[0, timeline]] : timeline;
      const stateAt = (t) => { let s = plan[0][1]; for (const [ts, st] of plan) if (t >= ts) s = st; return s; };
      state = stateAt(0); STATES[state].forEach((v, i) => { P[i] = v; PV[i] = 0; });
      for (const k in audio) audio[k] = audioT[k];
      phase = 7.3; twist = 0; audioPhase = 0; breathPhase = 0; thinkClock = 0; cycStart = 0; cycEnd = 2.6; cycN = 0;
      foldPulse = foldV = roll = 0; slowLvl = 0; palV.fill(0); sinceOnset = 1; pulseIdx = 0;
      pulseAge.fill(9); pulseAmp.fill(0); pal.set(palT); light = o.theme === 'light' ? 1 : 0; orb = o.form === 'orb' ? 1 : 0; arc = arcTarget();
      const n = Math.round(seconds * 60);
      for (let i = 0; i < n; i++) {
        state = stateAt(i / 60);
        if (audioStep) this.setAudio(audioStep(1 / 60));
        step(1 / 60);
      }
      trace = null; this.setPaused(true); draw();
    },
    /** Test hook: toggle glow / dither / invalid-value marking independently. */
    setDebug(d = {}) { Object.assign(dbg, d); if (!running()) draw(); },
    /** Test hook: scan the HDR buffer of the last frame for NaN, Inf and negative values. */
    diagnose() {
      if (!r.res || !r.res.floatOK || !tg) return null;
      const { w, h } = tg, px = new Float32Array(w * h * 4);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, tg.resolveFb);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, px);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      let nan = 0, inf = 0, neg = 0, max = 0, maxAt = null, hot = 0; const where = [];
      for (let i = 0; i < px.length; i += 4) for (let c = 0; c < 3; c++) {
        const x = px[i + c];
        if (Number.isNaN(x)) { nan++; if (where.length < 8) where.push([(i / 4) % w, Math.floor(i / 4 / w)]); break; }
        if (!Number.isFinite(x)) { inf++; break; }
        if (x < 0) { neg++; break; }
        if (x > 8) hot++;
        if (x > max) { max = x; maxAt = [(i / 4) % w, Math.floor(i / 4 / w)]; }
      }
      return { w, h, nan, inf, neg, max, maxAt, hot, where, phase, twist };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      ro.disconnect(); io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      freeTargets();
      r.release(inst); // the last instance on the page releases the shared context
    },
  };
}

// ───────────────────────────── math ─────────────────────────────

const clamp01 = (x) => Math.max(0, Math.min(1, +x || 0));
function perspective(fovy, aspect, n, f) {
  const t = 1 / Math.tan(fovy / 2), nf = 1 / (n - f);
  return [t / aspect, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) * nf, -1, 0, 0, 2 * f * n * nf, 0];
}
function lookAt(e, c) {
  let z = norm([e[0] - c[0], e[1] - c[1], e[2] - c[2]]);
  const x = norm(cross([0, 1, 0], z)), y = cross(z, x);
  return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0,
    -dot(x, e), -dot(y, e), -dot(z, e), 1];
}
function mul(a, b) {
  const r = new Array(16);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; r[i * 4 + j] = s;
  }
  return r;
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
