// Forma, MIT licence. https://github.com/bhanukowshik-cpu/forma-orbs
/**
 * Shell: light escaping through a sculpted shell (Forma Voice series, piece #5, working name).
 * Original work. Inspired by the idea (not the code) of OrbKit's SHDR-31, which is a non-commercial XorDev
 * port and is not used here.
 *
 * A hollow ball with smooth organic openings, rendered by marching a ray through each pixel. A light inside
 * lights the inner walls; the outside stays dark; the inner edges of each opening catch the light in soft
 * gradients; a haze inside glows through the openings. Nothing rotates: the openings reshape in place and
 * the light moves.
 *
 *   idle       a stable structure; a broad, soft light breathes at the centre
 *   listening  the light gathers into a tighter pool toward the front; each of the user's syllables sends a
 *              front of light inward through the cavities
 *   thinking   the light travels from cavity to cavity deep inside, dwelling and moving on, and reveals the
 *              back layers of the structure
 *   speaking   (v0.9, kept) openings widen and the shell flexes and swells with each syllable; v1.0 adds a
 *              front of light that travels outward through the openings on every syllable onset
 *
 * Same API as Veil, Nimbus and Prism.
 */
import { PRESETS } from './veil.js';
import { VoiceFeatures } from '../shared/voice-features.js';

const VS = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

const FS = /* glsl */ `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uR, uT;
uniform float uOpen;      // how open the shell is (hole threshold)
uniform vec3 uLight;      // light position inside the ball
uniform float uLightI;    // light intensity
uniform float uSteps;     // ray-march steps (fewer when small)
uniform float uDef;       // how strongly the shell deforms
uniform float uGroove;    // depth of the carved grooves (0 when too small to see)
uniform vec3 uShape;      // pattern scale, warp strength, openness offset
uniform vec3 uPat;        // pattern: stretch along the flow axis (1 = none)
uniform vec3 uForm;       // envelope looseness, bar-edge thickness, edge rounding
uniform vec3 uAccent, uPrimary, uSecondary;
uniform float uFocus;     // how concentrated the inner light is (1 = v0.9; higher = a tighter pool)
uniform float uShadowN;   // steps of the soft shadow toward the inner light (0 = off, for small sizes)
uniform float uAO;        // ambient occlusion on/off
uniform vec4 uPulse;      // two travelling light fronts: (radius, strength) x 2, distance from the light
uniform float uDbg;       // test hook: 1 = output (hit, near-miss coverage, steps used)
uniform float uEnc;       // 1 = store x/(1+x) and decode in the second pass (always on; see draw())
layout(location = 0) out vec4 o;
layout(location = 1) out vec4 oD;   // depth, for the depth of field

uvec3 pcg3d(uvec3 v){ v = v*1664525u+1013904223u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; v^=v>>16u;
  v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; return v; }
vec3 grd(vec3 i){ uvec3 h = pcg3d(uvec3(ivec3(floor(i)) + ivec3(4096))); return vec3(h)*(2.0/4294967295.0)-1.0; }
float gn(vec3 p){ vec3 i=floor(p), f=fract(p); vec3 u=f*f*f*(f*(f*6.0-15.0)+10.0);
  return mix(mix(mix(dot(grd(i),f),dot(grd(i+vec3(1,0,0)),f-vec3(1,0,0)),u.x),
                 mix(dot(grd(i+vec3(0,1,0)),f-vec3(0,1,0)),dot(grd(i+vec3(1,1,0)),f-vec3(1,1,0)),u.x),u.y),
             mix(mix(dot(grd(i+vec3(0,0,1)),f-vec3(0,0,1)),dot(grd(i+vec3(1,0,1)),f-vec3(1,0,1)),u.x),
                 mix(dot(grd(i+vec3(0,1,1)),f-vec3(0,1,1)),dot(grd(i+vec3(1,1,1)),f-vec3(1,1,1)),u.x),u.y),u.z); }

const float RO = 1.0, TH = 0.3;             // shell outer radius and half thickness
// The openings: a smooth field that slowly reshapes in place (time is a fourth axis, folded into the
// noise offset). Where the field is above uOpen, the shell is cut away.
float holes(vec3 p){
  // A gyroid (a triply periodic minimal surface) warped by slow noise: it carves elongated, tube-like
  // channels, so the shell reads as sculpted bars rather than a ball with random blobs cut out.
  // Larger, fewer, wavier bars: a lower-frequency gyroid under a stronger, broader warp.
  vec3 w = vec3(gn(p * 1.15 + vec3(0.0, 0.0, uT * 0.22)), gn(p * 1.15 + vec3(5.2, 1.3, uT * 0.22)), gn(p * 1.15 + vec3(9.1, 4.7, -uT * 0.18)));
  // Stretched along a diagonal flow axis: openings and bars become long and run the same way, like
  // water-worn stone, instead of round holes.
  vec3 ax = normalize(vec3(0.7, -0.55, 0.45));
  vec3 ps = p + ax * dot(p, ax) * (1.0 / uPat.x - 1.0);
  vec3 q = ps * uShape.x + w * uShape.y;
  float g = sin(q.x) * cos(q.y) + sin(q.y) * cos(q.z) + sin(q.z) * cos(q.x);
  return g * 0.45 + 0.25 * gn(p * 3.0 + vec3(1.7, 3.1, uT * 0.17));
}
// Real 3D deformation: the shell's radius varies over its surface with slowly evolving noise, so it
// flexes, bulges and breathes as a form (no rotation). The voice adds to the amplitude.
float radiusAt(vec3 p){
  vec3 n = p / max(length(p), 1e-4);
  float d = gn(n * 1.5 + vec3(0.0, 0.0, uT * 0.3)) + 0.5 * gn(n * 3.1 + vec3(4.0, 2.0, -uT * 0.42));
  return RO - TH - 0.06 + uDef * d * uForm.x;   // a loose, organic envelope rather than a sphere
}
float sdf(vec3 p){
  float r = length(p);
  float hv = holes(p);
  // Rounded bars: each bar is thickest along its middle and thins toward the openings, so its outer face
  // bulges like a tube instead of lying flat on a sphere (the sphere stays only a loose envelope).
  float inside = clamp((uOpen - uShape.z - hv) * 2.4, 0.0, 1.0);
  float th = TH * (uForm.y + (1.0 - uForm.y) * sqrt(inside));
  float shell = (abs(r - radiusAt(p)) - th) * 0.7;   // scaled down: the deformed field is not an exact distance
  float cut = (uOpen - uShape.z - hv) * 0.42;     // approximate distance to the opening's edge (offset: mostly opening, as a lattice)
  // Smooth intersection, so the openings' edges are rounded like thick sculpted bars.
  float k = uForm.z, a = shell, b = -cut;   // a wide blend: edges roll over into the bars' sides
  float h = clamp(0.5 - 0.5 * (b - a) / k, 0.0, 1.0);
  float d = mix(b, a, h) + k * h * (1.0 - h);
  // Carved grooves: real relief cut into the surface, running parallel to each opening's edge (contours
  // of the opening field), like water-worn stone. Each groove has a shadowed hollow and a rounded lip that
  // catches the light. Strongest on the bars' walls, fading on their faces.
  // Strata: layers stacked through the shell's thickness, so the inner walls of each opening show grooves
  // running parallel to its edge, like water-worn sediment.
  float gr = sin((r - radiusAt(p)) * 26.0);
  return d + uGroove * (gr * gr - 0.5);   // rounded lips and hollows; zero on average, so the bars keep their thickness
}
vec3 normalAt(vec3 p){
  vec2 e = vec2(0.012, 0.0);   // wider: a smooth surface direction (a tiny step made it jitter frame to frame)
  return normalize(vec3(sdf(p + e.xyy) - sdf(p - e.xyy), sdf(p + e.yxy) - sdf(p - e.yxy), sdf(p + e.yyx) - sdf(p - e.yyx)));
}
// v1.0: the inner light is a real source, so the bars between it and a wall cast soft shadows. This is what
// makes the light pool in cavities and gives the interior its architecture (v0.9 lit every wall as if nothing
// stood in the way). Wide penumbra (k = 5): no hard shadow edges that could crawl as the shell flexes.
float shadowTo(vec3 p, vec3 lp){
  vec3 d = lp - p; float len = length(d); d /= len;
  float t = 0.04, res = 1.0;
  for (int i = 0; i < 12; i++) {
    if (float(i) >= uShadowN || t > len - 0.03) break;
    float h = sdf(p + d * t);
    res = min(res, 5.0 * h / t);
    t += clamp(h, 0.04, 0.18);
  }
  return clamp(res, 0.0, 1.0);
}
// Ambient occlusion from the distance field: creases between bars and the roots of the grooves darken.
float aoAt(vec3 p, vec3 n){
  float occ = 0.0, w = 1.0;
  for (int i = 1; i <= 3; i++) { float h = 0.03 + 0.055 * float(i); occ += w * max(h - sdf(p + n * h) / 0.7, 0.0); w *= 0.62; }
  return clamp(1.0 - 2.4 * occ, 0.0, 1.0);
}
// Light fronts travelling through the volume (speaking: outward; listening: inward), as a shell of extra
// radiance at a distance from the light. Smooth in distance, so a front sweeps across walls, never flashes.
float pulseAt(float dl){
  return uPulse.y * exp(-pow((dl - uPulse.x) / 0.16, 2.0)) + uPulse.w * exp(-pow((dl - uPulse.z) / 0.16, 2.0));
}

// Shading of one surface point (v1.0: a function, so the edge anti-aliasing can shade a second point).
vec3 shadeSurface(vec3 hp, vec3 rd, float dep, vec3 lightCol){
  vec3 L = vec3(0.0);
  vec3 n = normalAt(hp);
  vec3 toL = uLight - hp; float dl = length(toL);
  float lam = max(dot(n, toL / dl), 0.0);
  float fall = 0.55 * uLightI * sqrt(uFocus) / (0.3 + dl * dl * 1.3 * uFocus);   // pools of light: white close to the light, rolling off smoothly
  fall *= 1.0 + 1.6 * pulseAt(dl);
  // The light reaches a wall only past the bars in between; a little still wraps through (the walls are
  // thick but not opaque to scattered light), so shadowed walls stay readable, never black.
  float shd = uShadowN > 0.5 ? shadowTo(hp + n * 0.02, uLight) : 1.0;
  float occ = uAO > 0.5 ? aoAt(hp, n) : 1.0;
  fall *= (0.22 + 0.78 * shd) * (0.35 + 0.65 * occ) * 3.2;   // occlusion removes energy where it is blocked; the unblocked pools get it back, brighter than v0.9 but never clipped
  float terr = 1.0;   // (the grooves are real geometry now; no painted bands)
  // Luminous walls: the light wraps softly around the curves (as through a translucent material),
  // so lit walls glow in broad gradients instead of reading as matte, shaded plaster.
  // Luminous walls: brightness comes mostly from closeness to the light, barely from which way the
  // surface faces, so walls glow like a lit translucent material instead of shining like metal.
  float soft = smoothstep(-0.45, 0.9, dot(n, toL / dl));   // a long, soft gradient across each wall
  L += lightCol * (0.15 + 0.85 * soft * soft) * fall * terr;
  // Hot edges: the rims of the openings, seen edge-on, catch the light brightest.
  // Hot edges: the lips of the lit walls, turned edge-on, flare toward white.
  L += lightCol * min(pow(1.0 - abs(n.z), 3.0) * lam * fall * 0.15 * terr, 0.3);   // a faint lip, no metallic sheen
  // The outside of the shell: almost black.
  float outer = smoothstep(-0.2, 0.6, dot(n, normalize(hp)));
  // The inside: besides the direct light, a soft grey fill so the interior never falls to black and
  // its sculpted walls stay readable.
  // The outside: a near-black matte grey (#252525), with a soft key from the upper left so its form
  // reads, and a matte reflection of the inner light: surfaces near an opening catch the glow spilling
  // out of it, fading with distance from the edge and from the light.
  vec3 base = vec3(0.0072);                                   // #1C1C1C in linear light: barely-there dark matte
  vec3 key = normalize(vec3(-0.55, 0.65, 0.55));
  float kd = max(dot(n, key), 0.0);
  float nearOpening = pow(smoothstep(uOpen - uShape.z - 0.07, uOpen - uShape.z - 0.005, holes(hp)), 2.0);
  float spill = nearOpening * (0.35 + 0.65 * max(dot(n, normalize(hp)), 0.0)) * uLightI / (0.4 + dl * dl * 2.0);
  // A soft key from the upper left gives the dark surface its form (#111 in shadow to about #262626
  // where it faces the key), so the sculpture's curves read without the shell becoming grey.
  float kd2 = kd * kd * (3.0 - 2.0 * kd);
  vec3 outside = base * (0.55 + 1.2 * kd2) + lightCol * min(spill * 0.008, 0.022);   // the form is a hint, not a feature
  // A selective grazing sheen: only where a curved outer face turns away from the viewer under the key,
  // broad and dim (rough matte, not chrome), so the bars read as rounded, substantial forms.
  float graze = pow(1.0 - max(dot(n, -rd), 0.0), 3.0) * smoothstep(0.0, 0.8, kd);
  outside += vec3(0.020, 0.021, 0.024) * graze;
  outside *= 0.45 + 0.55 * occ;
  // Inner light gives way to the dark outer skin over a wide band of incidence, not at lam = 0: with the
  // brighter v1.0 pools a narrow terminator slid across nearly light-parallel walls several pixels per frame.
  L = mix(L, outside, outer * (1.0 - smoothstep(0.0, 0.7, lam)));
  // Depth: the farther a surface sits behind the front, the more inner air lies between it and the eye,
  // so deep walls lose contrast and sink into the haze (atmospheric perspective inside the openings).
  float deep = smoothstep(0.3, 0.95, dep);
  L = mix(L, lightCol * 0.06 * uLightI, deep * 0.3) * (1.0 - 0.2 * deep);
  return L;
}

void main(){
  float m = min(uRes.x, uRes.y);
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / (0.5 * m);
  vec2 q = p / uR; float r2 = length(q);
  float px = 2.0 / (m * uR);
  // A close perspective camera: near bars loom larger than far ones, which gives the form real depth.
  const float CAM = 2.0;
  vec3 ro = vec3(0.0, 0.0, CAM), rd = normalize(vec3(q * 0.58, -1.0));
  // The inner light: a soft grey-white (not pure white), lightly tinted by the palette.
  vec3 lightCol = mix(vec3(0.78, 0.79, 0.82), mix(uAccent, uPrimary, 0.35) * 0.82, 0.35);
  vec3 col = vec3(0.0); float alpha = 0.0; float dep = 1.0;
  float tNear = 0.0, tFar = 2.4;
  const float RB = RO + 0.2;                     // bounding sphere: the deformed shell stays inside it
  float bq = dot(ro, rd), hq = bq * bq - (dot(ro, ro) - RB * RB);
  if (hq > 0.0) {
    tNear = -bq - sqrt(hq); tFar = -bq + sqrt(hq);
    float t = tNear, tPrev = tNear; bool hit = false; vec3 hp = ro;
    float haze = 0.0;
    // Edge anti-aliasing (v1.0): the ray's footprint grows with distance (one pixel wide). Where the ray
    // passes a surface closer than that without hitting it, the surface covers part of the pixel. The
    // closest such near-miss is kept and blended in by its coverage, so silhouettes of near bars against
    // bright far walls are smooth instead of flipping between "hit" and "slipped past" from frame to frame.
    float pw = px * 0.58, nmCov = 0.0, nmT = 0.0, cCov = 0.0, cT = 0.0;
    float used = 0.0;
    for (int i = 0; i < 160; i++) {
      if (float(i) >= uSteps || t > tFar) break;
      used = float(i);
      vec3 pos = ro + rd * t;
      float d = sdf(pos);
      // Haze inside the shell: light scattered in the air, strongest near the light.
      if (length(pos) < radiusAt(pos) - TH) {
        vec3 dl = pos - uLight;
        float dd = dot(dl, dl);
        haze += exp(-dd * 2.5 * uFocus) * (1.0 + 1.4 * pulseAt(sqrt(dd))) * min(max(d, 0.004), 0.05);   // broad: light fills the air, no visible core
      }
      if (d < 0.0015) {   // stepped past the skin: walk back to it, or neighbouring rays stop at different depths and draw a comb
        if (d < 0.0) { float a = tPrev, b = t; for (int j = 0; j < 5; j++) { float c = 0.5 * (a + b); if (sdf(ro + rd * c) > 0.0) a = c; else b = c; } t = a; pos = ro + rd * t; }
        hit = true; hp = pos; break;
      }
      // Commit the first near-miss once the ray has passed it (coverage back to 0); the final hit's own
      // approach never commits, so a surface is never blended with itself.
      float cov = clamp(0.5 - d / (pw * t), 0.0, 1.0);
      if (cov > cCov) { cCov = cov; cT = t; }
      else if (cov <= 0.0 && cCov > 0.0) { if (nmCov <= 0.0) { nmCov = cCov; nmT = cT; } cCov = 0.0; }
      tPrev = t; t += max(d * 0.6, 0.0025);   // careful steps: overshooting a thin edge on one frame and not the next made pixels blink
    }
    // A candidate still open when the march ended (the ray hit the next surface before leaving the edge's
    // footprint, or left the volume) counts too. Its weight grows with the gap between the two surfaces,
    // so a ray's own approach to the surface it hits (gap ≈ 0) never counts, and nothing switches abruptly.
    if (nmCov <= 0.0 && cCov > 0.0) { nmCov = cCov; nmT = cT; }
    if (hit) nmCov *= smoothstep(0.015, 0.07, t - nmT);
    vec3 L = vec3(0.0);
    if (hit) {
      dep = clamp((t - tNear) / max(tFar - tNear, 1e-3), 0.0, 1.0);   // 0 = nearest surface, 1 = far side
      L = shadeSurface(hp, rd, dep, lightCol);
      alpha = 1.0;
    }
    // A near-miss in front of what the ray finally hit (or in front of nothing) covers part of the pixel.
    if (nmCov > 0.002) {
      float dn = clamp((nmT - tNear) / max(tFar - tNear, 1e-3), 0.0, 1.0);
      vec3 Ln = shadeSurface(ro + rd * nmT, rd, dn, lightCol);
      L = mix(L, Ln, nmCov); alpha = mix(alpha, 1.0, nmCov);
      if (nmCov > 0.5) dep = dn;
      hit = hit || nmCov > 0.5;
    }
    if (uDbg > 0.5) { o = vec4(hit ? 1.0 : 0.0, nmCov, used / uSteps, 1.0); oD = vec4(0.0); return; }
    L += lightCol * haze * uLightI * 1.3 + vec3(0.03, 0.03, 0.033) * min(haze * 40.0, 1.0);   // glowing air in the openings
    // A misty rim: light scattered at the ball's edge, so the silhouette dissolves into the dark instead
    // of ending on a hard line. Brighter on the side the light is on.
    float side = 0.55 + 0.45 * dot(normalize(q + 1e-4), normalize(uLight.xy + vec2(1e-4)));
    float rim = exp(-pow((r2 - 0.92) / 0.22, 2.0)) * side * uLightI * 0.0 * (hit ? 0.0 : 1.0);   // (no halo: the dark around the orb stays clean)   // mostly in the air just outside the edge
    // The edge dissolves: toward the silhouette the bars sink into a faint luminous mist and thin out,
    // so the ball has no hard outline (the dark front in the middle stays dark).
    float mist = smoothstep(0.78, 1.02, r2);
    if (hit) { L *= 1.0 - 0.6 * mist; alpha *= 1.0 - 0.7 * mist; }
    L += lightCol * rim;
    alpha = max(alpha, clamp(dot(L, vec3(0.33)) * 2.0, 0.0, 1.0));   // haze seen through the holes is light too
    col = L;
  }
  float a = alpha;
  // Edge fade so the glow never meets the canvas border.
  float edge = smoothstep(1.0, 0.82, length(p * m / uRes));
  a *= edge;
  // v1.0: linear HDR out (premultiplied). Bloom, shafts, tone mapping and encoding all happen once, in the
  // second pass; v0.9 tone-mapped here and then added bloom on top in display space, which is what clipped.
  // Firefly guard: a ray that just grazes a lit edge can carry 10x the radiance of its neighbours, and in HDR
  // that single sample survives the motion-blur history and the depth-of-field blur as a blinking pixel.
  // A soft knee above 4 (≈ 0.8 after the tone curve) removes those outliers without flattening the pools.
  col = max(col, 0.0);
  float cm = max(max(col.r, col.g), col.b);
  col *= cm > 4.0 ? (4.0 + log(1.0 + cm - 4.0)) / cm : 1.0;
  vec3 rgb = col * a;
  if (uEnc > 0.5) rgb = pow(rgb / (1.0 + rgb), vec3(1.0 / 2.2));   // perceptual history space (see draw())
  o = vec4(rgb, a);
  oD = vec4(dep, 0.0, 0.0, 1.0);
}`;

// Bloom: the scene is rendered into a texture with a mip chain, then shown with glow at several sizes, so
// light bleeds softly into the dark around the openings (the softness that makes the reference feel real).
const SHOW = `#version 300 es
precision highp float;
uniform sampler2D uTex, uDep; uniform vec2 uRes; uniform float uBloom, uShaft, uDof, uEnc, uExpo;
uniform vec2 uLightUV;   // the inner light's position on screen
out vec4 o;
vec4 fetch(vec2 uv, float lod){ vec4 c = textureLod(uTex, uv, lod); if (uEnc > 0.5) { c.rgb = pow(c.rgb, vec3(2.2)); c.rgb = c.rgb / max(1.0 - c.rgb, 1e-3); } return c; }
float srgb(float x){ return x <= 0.0031308 ? 12.92 * x : 1.055 * pow(x, 1.0 / 2.4) - 0.055; }
void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  // Depth of field, focused on the nearest bars: the farther a surface, the softer it is drawn, so the
  // front bars stay crisp and the far walls and the light behind them melt slightly (as with a lens).
  float dz = texture(uDep, uv).r;
  vec4 c0 = fetch(uv, smoothstep(0.25, 0.85, dz) * uDof);
  // Only bright light blooms (as in a camera): a threshold in linear light keeps the dark shell from glowing.
  // Restrained and tight: the glow stays on the lit walls, no cloud around the orb, and it never adds
  // enough to push a wall into white (v0.9 added it after tone mapping, which clipped).
  vec4 b = fetch(uv, 1.0) * 0.5 + fetch(uv, 2.2) * 0.35;
  b.rgb = max(b.rgb - 0.35, 0.0) * 0.55;
  // Light shafts (volumetric scattering as a post-process, after Mitchell, GPU Gems 3 ch. 13): each pixel
  // gathers light along the line back toward the inner light, so light escaping the openings streams
  // outward into the dark around the ball as soft shafts.
  // The lamp has a size, so its shafts have soft sides: each pixel gathers along a narrow fan of lines, not one
  // (a single line drew a hard straight edge across the form), staggered so their steps never line up.
  vec3 sh = vec3(0.0); vec2 toL = uLightUV - uv; float wide = 0.0, jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  for (int k = 0; k < 5; k++) {
    float a = (float(k) - 2.0) * 0.10, g = exp(-a * a * 45.0), c = cos(a), s = sin(a); vec2 dir = vec2(c * toL.x - s * toL.y, s * toL.x + c * toL.y); wide += g;
    for (int i = 0; i < 7; i++) { float x = (float(i) + fract((float((k * 3) % 5) + jit) * 0.2)) / 7.0; sh += max(fetch(uLightUV - dir * (1.0 - x), 2.8).rgb - 0.6, 0.0) * g * exp(-2.03 * x); }
  }
  sh *= 0.6 * uShaft / (7.0 * wide);
  vec3 rgb = c0.rgb + b.rgb * uBloom + sh;
  float a = clamp(c0.a + (dot(b.rgb, vec3(0.33)) * uBloom + dot(sh, vec3(0.33))) * 0.9, 0.0, 1.0);
  // Fade everything well before the canvas border, so the shafts never meet its edges.
  float edge = smoothstep(1.0, 0.72, length((uv - 0.5) * 2.0 * uRes / min(uRes.x, uRes.y)));
  a *= edge; rgb *= edge;
  // One tone curve, hue-preserving: the brightest channel rolls off as x/(1+x) (v0.9's approved shoulder,
  // which never reaches white, so the brightest walls keep their gradients), and only the very top drifts
  // gently toward neutral, as film does.
  vec3 c = rgb / max(a, 1e-4);
  float mx = max(max(c.r, c.g), c.b) * uExpo;
  float mt = mx / (1.0 + mx);
  c = mx > 1e-5 ? c * uExpo * (mt / mx) : c;
  c = mix(c, vec3(mt), 0.15 * smoothstep(0.75, 1.0, mt));
  vec3 enc = vec3(srgb(c.r), srgb(c.g), srgb(c.b));
  enc += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;   // static dither: no banding in the dark gradients
  o = vec4(clamp(enc, 0.0, 1.0) * a, a);
}`;

// accent = light, primary = light tint, secondary = shell body tint.
export const SHELL_PRESETS = {
  moon:   { accent: '#ffffff', primary: '#d6deff', secondary: '#1a1f2e' },
  cobalt: { accent: '#e4f4ff', primary: '#4d7dff', secondary: '#0b1a4a' },
  dusk:   { accent: '#fff0e6', primary: '#b49cff', secondary: '#221640' },
  lagoon: { accent: '#e6fff8', primary: '#4fd1c0', secondary: '#0a2f36' },
  ember:  { accent: '#fff3e6', primary: '#ffb27a', secondary: '#3a1408' },
  solar:  { accent: '#fffbe8', primary: '#ffd27a', secondary: '#3a2808' },
  mono:   { accent: '#ffffff', primary: '#e6e9ef', secondary: '#16181d' },
};
SHELL_PRESETS.aurora = SHELL_PRESETS.moon;
SHELL_PRESETS.sky = SHELL_PRESETS.moon;

// speed, openness, light intensity, light forward (z), wander, voice reaction, deformation, syllable punch,
// v1.0: focus (how tight the light pool is), visit (cavity-to-cavity travel), fronts (+1 outward, -1 inward)
const STATES = {
  idle:      { speed: 0.6,  open: 0.11, light: 1.15, lz: -0.05, roam: 0.06, react: 0, def: 0.06, punch: 0, focus: 0.75, visit: 0, fronts: 0 },
  listening: { speed: 0.9,  open: 0.09, light: 1.5,  lz: 0.35,  roam: 0.06, react: 1, def: 0.08, punch: 0, focus: 1.9,  visit: 0, fronts: -1 },
  thinking:  { speed: 1.0,  open: 0.08, light: 1.6,  lz: -0.2,  roam: 0.0,  react: 0, def: 0.11, punch: 0, focus: 1.35, visit: 1, fronts: 0 },
  speaking:  { speed: 1.0,  open: 0.03, light: 1.6,  lz: 0.15,  roam: 0.15, react: 1, def: 0.09, punch: 1, focus: 1.0,  visit: 0, fronts: 1 },
};
// Thinking's itinerary: deterministic cavity positions inside the ball, mostly toward the back, so the light
// reveals the deeper layers. Each stop lasts 2.0–3.2 s; the light's spring does the travelling.
const h1 = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const stop = (k) => { const a = h1(k) * 6.2832, r = 0.22 + 0.3 * h1(k + 0.37); return [r * Math.cos(a), r * 0.85 * Math.sin(a), -0.42 + 0.5 * h1(k + 0.71)]; };
const KEYS = Object.keys(STATES.idle);
const SLOW = new Set(['open', 'def', 'punch']);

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
  if (!gl) throw new Error('Shell needs WebGL2');
  const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x);
    if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
  const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p);
  const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const nm = gl.getActiveUniform(p, i).name; u[nm] = gl.getUniformLocation(p, nm); }
  const p2 = gl.createProgram(); gl.attachShader(p2, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p2, sh(gl.FRAGMENT_SHADER, SHOW)); gl.linkProgram(p2);
  const u2 = {}; const n2 = gl.getProgramParameter(p2, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n2; i++) { const nm = gl.getActiveUniform(p2, i).name; u2[nm] = gl.getUniformLocation(p2, nm); }
  gl.bindVertexArray(gl.createVertexArray());
  R = { cv, gl, p, u, p2, u2, instances: 0, float: !!gl.getExtension('EXT_color_buffer_float') };
  return R;
}

const wander = (t, a, b) => 0.55 * Math.sin(t * a + 1.3 * Math.sin(t * b)) + 0.45 * Math.sin(t * (a * 1.618) + 2.1);

export function createShell(canvas, opts = {}) {
  const o = { state: 'idle', colors: 'moon', theme: 'dark', quality: 'high', shadows: true, ao: true, maxDpr: 2, speed: 1, freq: 9, warp: 1.0, cut: 0.37, env: 0.7, edge: 0.6, round: 0.1, pat: 2.5, ...opts };
  let r = renderer(); r.instances++;
  const ctx = canvas.getContext('2d');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let state = STATES[o.state] ? o.state : 'idle';
  const S = { ...STATES[state] };
  const audioT = { level: 0, low: 0, mid: 0, high: 0 }, vf = new VoiceFeatures();
  let t = 3.0, lvlS = 0, lvlM = 0, swS = 0, rad = 0.8;
  let visitT = 0, visitK = 0;                       // thinking: time at the current stop, which stop
  const fronts = [{ r: 9, s: 0 }, { r: 9, s: 0 }];  // two travelling light fronts (radius from the light, strength)
  const light = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 };
  const pal = new Float32Array(9), palT = new Float32Array(9), palHex = { ...SHELL_PRESETS.moon };
  function setPalette(c) {
    const src = typeof c === 'string' ? (SHELL_PRESETS[c] || PRESETS[c]) : c; if (!src) return;
    for (const k of ['accent', 'primary', 'secondary']) if (src[k] && hexLin(src[k])) palHex[k] = src[k];
    ['accent', 'primary', 'secondary'].forEach((k, i) => palT.set(hexLin(palHex[k]), i * 3));
  }
  setPalette(o.colors); pal.set(palT);
  let paused = false, onscreen = true, disposed = false, last = 0, raf = 0, tg = null;

  function step(dt) {
    const T = STATES[state], motion = reduce.matches ? 0.3 : 1;
    // The light follows a state change quickly (~0.4 s); the structure (openness, deformation, syllable punch)
    // follows slowly (~0.9 s), so a shell never snaps open or shut when the state switches.
    for (const k of KEYS) S[k] += (T[k] - S[k]) * (1 - Math.exp(-dt * (SLOW.has(k) ? 1.1 : 2.5)));
    const f = vf.push(audioT, dt), audio = f;   // shared smoothing (same 22/7 attack/release as v0.9) plus onsets
    lvlS += (audio.level - lvlS) * (1 - Math.exp(-dt * 10));
    lvlM += (lvlS - lvlM) * (1 - Math.exp(-dt * 5));   // a softer syllable envelope: openings must not change faster than edges can stay clean
    swS += (Math.sqrt(audio.level) - swS) * (1 - Math.exp(-dt * 3));
    const px = Math.min(canvas.clientWidth || 200, canvas.clientHeight || 200);
    const life = 1 + 1.2 * Math.min(Math.max((160 - px) / 112, 0), 1);
    t += dt * S.speed * (1 + 1.2 * lvlS * S.react) * motion * life * o.speed;
    // The light moves on a spring toward a slowly wandering target (thinking wanders farthest).
    let tx = S.roam * wander(t * 0.7, 0.41, 0.13), ty = S.roam * 0.8 * wander(t * 0.7 + 9, 0.33, 0.17);
    let tz = S.lz + 0.1 * wander(t * 0.5 + 4, 0.29, 0.11) + 0.25 * swS * S.react * (state === 'listening' ? 1 : 0)
      + S.punch * (0.18 * swS + 0.22 * lvlS);   // speaking: each syllable pushes the light toward you
    // Thinking: the light visits one cavity, dwells, and moves on to the next (eased in by S.visit, so the
    // itinerary fades in and out with the state rather than jumping).
    visitT += dt * motion * o.speed;
    if (visitT > 2.0 + 1.2 * h1(visitK + 5.3)) { visitT = 0; visitK++; }
    const sv = stop(visitK);
    tx += S.visit * sv[0]; ty += S.visit * sv[1]; tz += S.visit * (sv[2] - S.lz);
    // Light fronts: an onset launches a front (outward from the light while speaking, inward from the shell
    // toward the light while listening). Fronts keep travelling and fade on their own when the state changes.
    const dir = S.fronts;
    if (f.onset > 0 && Math.abs(dir) > 0.5) {
      const slot = fronts[0].s <= fronts[1].s ? fronts[0] : fronts[1];
      slot.r = dir > 0 ? 0.05 : 1.15; slot.s = (dir > 0 ? 0.9 : 0.55) * (0.45 + 0.55 * f.onset) * Math.abs(dir);
      slot.dir = Math.sign(dir);
    }
    for (const fr of fronts) { fr.r += (fr.dir || 1) * dt * 1.15 * motion; fr.s *= Math.exp(-dt / 0.55); if (fr.r > 1.6 || fr.r < -0.2) fr.s = 0; }
    light.vx += (6 * (tx - light.x) - 3.4 * light.vx) * dt; light.vy += (6 * (ty - light.y) - 3.4 * light.vy) * dt; light.vz += (6 * (tz - light.z) - 3.4 * light.vz) * dt;
    light.x += light.vx * dt * motion; light.y += light.vy * dt * motion; light.z += light.vz * dt * motion;
    const len = Math.hypot(light.x, light.y, light.z), lim = 0.62;
    if (len > lim) { light.x *= lim / len; light.y *= lim / len; light.z *= lim / len; }
    rad += (0.8 * (1 + S.punch * (0.03 * swS + 0.07 * lvlS)) - rad) * (1 - Math.exp(-dt * 6));   // speaking: the shell swells on each syllable
    for (let i = 0; i < 9; i++) pal[i] += (palT[i] - pal[i]) * (1 - Math.exp(-dt * 5));
  }

  function draw() {
    // a phone can take the graphics away from a background app: start again, keeping the last picture until then
    if (r.gl.isContextLost()) { try { const fresh = renderer(); fresh.instances++; r = fresh; } catch { return; } tg = null; }
    const dpr = o.dpr ?? Math.min(devicePixelRatio || 1, o.maxDpr);
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr)), h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const { gl, cv, u, p } = r;
    if (cv.width < w || cv.height < h) { cv.width = Math.max(cv.width, w); cv.height = Math.max(cv.height, h); }
    if (!tg || tg.w !== w || tg.h !== h) {
      if (tg) { gl.deleteTexture(tg.tex); gl.deleteTexture(tg.dep); gl.deleteFramebuffer(tg.fbo); }
      const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
      // Linear HDR target (v1.0). Without float render targets, fall back to 8 bits holding x/(1+x).
      gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(w, h))) + 1, r.float ? gl.RGBA16F : gl.RGBA8, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      const dep = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, dep); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, dep, 0);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
      tg = { tex, dep, fbo, w, h, fresh: true };
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, tg.fbo);
    gl.viewport(0, 0, w, h); gl.useProgram(p);
    // Motion blur, like a camera shutter: this frame is blended with part of the previous one. Where an
    // opening at the front lines up with one at the back, a ray just grazes or just slips through the
    // shell, and that flips from frame to frame as the shape deforms (sub-pixel aliasing).
    const keep = tg.fresh ? 0 : 0.74; tg.fresh = false;
    gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, keep); gl.blendFunc(gl.ONE_MINUS_CONSTANT_ALPHA, gl.CONSTANT_ALPHA);
    const css = Math.min(canvas.clientWidth, canvas.clientHeight), react = S.react;
    gl.uniform2f(u.uRes, w, h); gl.uniform1f(u.uR, rad); gl.uniform1f(u.uT, t);
    // Speaking: each syllable opens the shell a little more (lower threshold = bigger openings).
    gl.uniform1f(u.uOpen, S.open - 0.036 * swS * react - S.punch * (0.035 * swS + 0.05 * lvlM));
    // The light sits toward the back of the ball: it washes the far inner walls, and the near bars stand
    // dark against it as silhouettes.
    gl.uniform3f(u.uLight, light.x, light.y, light.z - 0.08);
    gl.uniform1f(u.uLightI, S.light * (1 + 0.35 * swS * react));
    gl.uniform1f(u.uDef, S.def * (1 + 0.4 * swS * react + S.punch * (1.0 * swS + 1.4 * lvlS)));
    // Optical sizing: small instances get fewer, bolder bands, so thin features never shimmer at 80 px.
    const big = Math.min(Math.max((css - 100) / 300, 0), 1);
    gl.uniform3f(u.uShape, 7 + (o.freq - 7) * big, o.warp, o.cut - 0.06 * (1 - big));
    gl.uniform3f(u.uForm, o.env, o.edge, o.round);
    gl.uniform3f(u.uPat, o.pat, 0, 0);
    gl.uniform1f(u.uGroove, 0.026 * Math.min(Math.max((css - 150) / 150, 0), 1) * (1 - 0.6 * S.punch * lvlM));   // softer while the walls flex fast, so fine grooves don't sparkle   // grooves only where there are enough pixels to draw them
    gl.uniform1f(u.uSteps, css < 80 ? 70 : css < 200 ? 110 : 160);
    const low = o.quality === 'low';
    gl.uniform1f(u.uShadowN, low || !o.shadows || css < 80 ? 0 : css < 200 ? 5 : 7);   // soft shadows cost ~7 field samples; small sizes can't see them
    gl.uniform1f(u.uAO, low || !o.ao || css < 110 ? 0 : 1);
    gl.uniform1f(u.uFocus, S.focus);
    gl.uniform4f(u.uPulse, fronts[0].r, fronts[0].s, fronts[1].r, fronts[1].s);
    // The motion-blur history is averaged in a perceptual space, (x/(1+x))^(1/2.2), even on a float target,
    // as v0.9 effectively did and as temporal-AA resolves do. Averaged in linear HDR, an edge pixel flipping
    // from a dark bar to a bright wall dominated its history and blinked at nearly full strength.
    gl.uniform1f(u.uEnc, 1); gl.uniform1f(u.uDbg, o.debug ? 1 : 0);
    gl.uniform3fv(u.uAccent, pal.subarray(0, 3)); gl.uniform3fv(u.uPrimary, pal.subarray(3, 6)); gl.uniform3fv(u.uSecondary, pal.subarray(6, 9));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.BLEND);
    gl.bindTexture(gl.TEXTURE_2D, tg.tex); gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    const lightTheme = o.theme === 'light';
    gl.useProgram(r.p2); gl.uniform2f(r.u2.uRes, w, h); gl.uniform1f(r.u2.uBloom, lightTheme ? 0.6 : 1.1);
    gl.uniform1f(r.u2.uEnc, 1); gl.uniform1f(r.u2.uExpo, 1.0);
    { const mm = Math.min(w, h); gl.uniform2f(r.u2.uLightUV, 0.5 + light.x * rad * 0.5 * mm / w, 0.5 + light.y * rad * 0.5 * mm / h); }
    gl.uniform1f(r.u2.uShaft, (lightTheme ? 0.4 : 1) * 0.25 * (0.7 + 0.6 * swS * S.react));   // on a light page, shafts only grey the paper
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tg.dep); gl.uniform1i(r.u2.uDep, 1);
    gl.uniform1f(r.u2.uDof, Math.min(Math.max(Math.min(w, h) / 220, 0.3), 2.2));   // blur radius grows with size, so it reads the same
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tg.tex); gl.uniform1i(r.u2.uTex, 0);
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
    setAudio({ level = 0, low = level, mid = level, high = 0 } = {}) { Object.assign(audioT, { level, low, mid, high }); },
    setQuality(q) { o.quality = q === 'low' ? 'low' : 'high'; if (q === 'low') o.maxDpr = 1; },
    setAudioLevel(x) { this.setAudio({ level: x }); },
    setColors(c) { setPalette(c); },
    setTheme(th) { o.theme = th === 'light' ? 'light' : 'dark'; },
    setParams(q = {}) { for (const k of ['speed', 'freq', 'warp', 'cut', 'env', 'edge', 'round', 'pat']) if (q[k] != null) o[k] = +q[k]; },
    setPaused(v) { paused = !!v; if (!paused) schedule(); },
    /** Deterministic frame: re-simulates from a fixed start at 60 Hz. audioStep(dt, t). */
    renderAt(seconds, timeline = state, audioStep = null) {
      const plan = typeof timeline === 'string' ? [[0, timeline]] : timeline;
      const at = (x) => { let s2 = plan[0][1]; for (const [ts, st] of plan) if (x >= ts) s2 = st; return s2; };
      state = at(0); Object.assign(S, STATES[state]);
      t = 3.0; lvlS = 0; lvlM = 0; swS = 0; rad = 0.8; Object.assign(light, { x: 0, y: 0, z: S.lz, vx: 0, vy: 0, vz: 0 });
      vf.reset(); Object.assign(audioT, { level: 0, low: 0, mid: 0, high: 0 }); pal.set(palT);
      visitT = 0; visitK = 0; for (const fr of fronts) { fr.r = 9; fr.s = 0; }
      const n = Math.round(seconds * 60);
      if (tg) tg.fresh = true;
      for (let i = 0; i < n; i++) {
        state = at(i / 60); if (audioStep) this.setAudio(audioStep(1 / 60, i / 60)); step(1 / 60);
        if (i >= n - 12) draw(); // the last frames fill the motion-blur history, as in live playback
      }
      if (n < 1) draw();
    },
    dispose() { if (tg) { r.gl.deleteTexture(tg.tex); r.gl.deleteTexture(tg.dep); r.gl.deleteFramebuffer(tg.fbo); } disposed = true; io.disconnect(); document.removeEventListener('visibilitychange', vis); if (raf) cancelAnimationFrame(raf); r.instances--; },
  };
}
