// Forma, MIT licence. https://github.com/bhanukowshik-cpu/forma-orbs
/**
 * Forma Silk: the cloth. A woven sheet (warp x weft grid) is wrapped once around a pocket of trapped air and gathered at
 * two points behind the form. It has more fabric than the pocket has surface, so it must buckle; bending stiffness against
 * the air's push decides how wide the folds are (wavelength ~ (B/K)^1/4). Position-based dynamics with small substeps (XPBD).
 * Nothing here draws a fold: every fold is the sheet finding room for itself.
 */
import { SEED, REST } from './silk-rest.js';
export const NU = 144, NV = 96, N = NU * NV;
const SUB = 7, H = 1 / 60 / SUB;
const smooth = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

function rng(seed) { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }
/** Smooth random field, used for uneven cutting of the cloth and for the room's air. */
function field(rand, n = 16) {
  const a = new Float32Array(n * n * n); for (let i = 0; i < a.length; i++) a[i] = rand() * 2 - 1;
  const m = n - 1, s = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  return (x, y, z) => {
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), u = s(x - X), v = s(y - Y), w = s(z - Z);
    const x0 = X & m, x1 = (X + 1) & m, y0 = (Y & m) * n, y1 = ((Y + 1) & m) * n, z0 = (Z & m) * n * n, z1 = ((Z + 1) & m) * n * n;
    const p = a[x0 + y0 + z0] * (1 - u) + a[x1 + y0 + z0] * u, q = a[x0 + y1 + z0] * (1 - u) + a[x1 + y1 + z0] * u;
    const r = a[x0 + y0 + z1] * (1 - u) + a[x1 + y0 + z1] * u, t = a[x0 + y1 + z1] * (1 - u) + a[x1 + y1 + z1] * u;
    return (p * (1 - v) + q * v) * (1 - w) + (r * (1 - v) + t * v) * w;
  };
}

export const SETTLE = 270; // frames from flat to at rest
export class Cloth {
  constructor(seed = 7, opt = {}) {
    const o = this.o = { gather: 1.7, angle: 0.95, side: -1, inner: -0.75, outer: 0.3, flute: 0.22, lift: 0.13, tuck: 0.14, twist: 1.6, around: 1.65, along: 1.2, uneven: 0.25, bend: 130, thick: 0.09, air: 22, weight: 2, hold: 5, drag: 3.2, ...opt };
    this.stock = seed === SEED && !Object.keys(opt).length; const rand = rng(seed * 2654435761), f = this.f = field(rand);
    this.out = new Float64Array(NU); this.free = new Float64Array(NU);
    const x = this.x = new Float64Array(3 * N), T = 2.7, ca = Math.cos(o.angle), sa = Math.sin(o.angle);
    this.p = new Float64Array(3 * N); this.v = new Float64Array(3 * N); this.a = new Float64Array(3 * N); this.home = new Float64Array(3 * N);
    // Meridians between two gather points on the far side of a unit ball (a Moebius map), with a twist put in by hand when it was tied.
    for (let j = 0, k = 0; j < NV; j++) for (let i = 0; i < NU; i++, k += 3) {
      const s = 2 * j / (NV - 1) - 1, t = T * (0.62 * s + 0.38 * s * s * s), a = (o.inner + (2 * Math.PI + o.outer - o.inner) * i / (NU - 1)), th = o.side * (a - 0.38 * Math.sin(a)) + o.twist * Math.tanh(t * 0.9);
      const r = Math.exp(t), wx = r * Math.cos(th), wy = r * Math.sin(th), dx = wx + 1, dy = wy, d = dx * dx + dy * dy + 1e-9;
      const qx = o.gather * ((wx - 1) * dx + wy * dy) / d, qy = o.gather * (wy * dx - (wx - 1) * dy) / d;
      const X = qx * ca - qy * sa, Y = qx * sa + qy * ca, m = 1 + X * X + Y * Y;
      const R = 1 + o.lift * smooth((a - Math.PI) / Math.PI) - o.tuck * smooth((0.9 - a) / 1.4); // the outer end of the length lies over the inner one
      x[k] = 2 * R * X / m; x[k + 1] = 2 * R * Y / m; x[k + 2] = R * (2 - m) / m;
      if (j === 0) { this.out[i] = R; this.free[i] = 1 - 0.4 * smooth((a - 2 * Math.PI - o.outer + 0.7) / 0.7); }
    }
    this.home.set(x);
    const right = (i) => Math.min(i + 1, NU - 1), len = (a, b) => Math.hypot(x[a] - x[b], x[a + 1] - x[b + 1], x[a + 2] - x[b + 2]);
    this.lu = new Float64Array(N); this.lv = new Float64Array(N); this.ld = new Float64Array(N);
    for (let j = 0, n = 0; j < NV; j++) for (let i = 0; i < NU; i++, n++) {
      const k = 3 * n, r = 3 * (j * NU + right(i)), e = f(x[k] * 1.3 + 3, x[k + 1] * 1.3 + 5, x[k + 2] * 1.3 + 7);
      this.lu[n] = len(k, r) * (o.around + 1.6 * o.uneven * e);
      if (j < NV - 1) { this.lv[n] = len(k, k + 3 * NU) * (1 + o.flute * smooth((i - NU + 14) / 13)) * (o.along + 0.25 * o.uneven * f(x[k] * 1.6 + 9, x[k + 1] * 1.6, x[k + 2] * 1.6)); this.ld[n] = Math.hypot(this.lu[n], this.lv[n]); }
    }
    // a small disturbance so buckling has somewhere to start
    for (let k = 0; k < 3 * N; k += 3) { const q = 1 + 0.1 * f(x[k] * 3.1 + 1, x[k + 1] * 3.1 + 2, x[k + 2] * 3.1 + 3) + 0.05 * f(x[k] * 6 + 4, x[k + 1] * 6, x[k + 2] * 6); x[k] *= q; x[k + 1] *= q; x[k + 2] *= q; }
    this.lu1 = this.lu; this.lv1 = this.lv; this.lu0 = new Float64Array(N); this.lv0 = new Float64Array(N); this.lu = new Float64Array(N); this.lv = new Float64Array(N);
    for (let j = 0, n = 0; j < NV; j++) for (let i = 0; i < NU; i++, n++) { this.lu0[n] = len(3 * n, 3 * (j * NU + right(i))); if (j < NV - 1) this.lv0[n] = len(3 * n, 3 * (n + NU)); }
    this.head = new Int32Array(1 << 15); this.next = new Int32Array(N); this.pairs = new Int32Array(1 << 17); this.np = 0; this.beat = 1;
    this.t = 0; this.wx = 0.86; this.wy = 0.51; // direction the thinking fold travels: across the folds, not along them
    /** The air: r = size of the pocket, k = how firmly it holds, lean = lopsided filling, wave = a travelling push, gust = room air. */
    this.air = { r: 1, k: 1, lean: [0, 0, 0], wave: 0, waveAt: 0, gust: 0.25, pull: 0 };
  }

  /** Let the cloth fall into its folds before anyone sees it. */
  settle() {
    if (this.stock && REST) { // the default length of silk is shipped already settled, so it appears at once
      const s = atob(REST), x = this.x; for (let i = 0; i < 3 * N; i++) x[i] = (((s.charCodeAt(2 * i) | s.charCodeAt(2 * i + 1) << 8) << 16) >> 16) / 16000; this.feed(1); return; }
    this.settling = true; for (let i = 0; i < SETTLE; i++) { if (i <= 160) this.feed(i / 160); this.step(); } this.settling = false; }
  /** Positions as RGBA floats, ready for a texture. */
  write(out) { const x = this.x; for (let i = 0, a = 0, b = 0; i < N; i++) { out[a++] = x[b++]; out[a++] = x[b++]; out[a++] = x[b++]; out[a++] = 1; } return out; }

  /** Feed the spare fabric in gradually, so it buckles into folds instead of crumpling. */
  feed(q) { q = q * q * (3 - 2 * q); for (let n = 0; n < N; n++) { this.lu[n] = this.lu0[n] + (this.lu1[n] - this.lu0[n]) * q; this.lv[n] = this.lv0[n] + (this.lv1[n] - this.lv0[n]) * q; this.ld[n] = Math.hypot(this.lu[n], this.lv[n]); } }

  /** Which bits of cloth are about to touch: a grid of cells, every second frame. */
  touch() {
    const { x, head, next, pairs, o, lu1, lv1 } = this, reach = o.thick * 1.45, near = (1.7 * o.thick) ** 2, c = 1 / reach, r2 = reach * reach; head.fill(-1); let np = 0;
    const G = 32, half = 16, at = (v) => { const g = Math.floor(v * c) + half; return g < 1 ? 1 : g > G - 2 ? G - 2 : g; }; // a plain grid of cells, each as wide as the reach
    for (let n = 3 * NU, end = N - 3 * NU; n < end; n++) {
      if (lu1[n] * 3 < o.thick) continue; // too tightly gathered to tell layers apart, and out of sight
      const k = 3 * n, X = x[k], Y = x[k + 1], Z = x[k + 2], h = at(X) + G * (at(Y) + G * at(Z)), i = n % NU, j = (n / NU) | 0, lun = lu1[n], lvn = lv1[n];
      for (let s = -G * G; s <= G * G; s += G * G) for (let r = -G; r <= G; r += G) for (let q = h + s + r - 1, e = q + 2; q <= e; q++) for (let m = head[q]; m >= 0; m = next[m]) {
        const g = 3 * m, dx = x[g] - X, dy = x[g + 1] - Y, dz = x[g + 2] - Z; if (dx * dx + dy * dy + dz * dz > r2) continue;
        const w = (m / NU) | 0, ru = (i - m + w * NU) * lun, rv = (j - w) * lvn; if (ru * ru + rv * rv < near) continue; // its own weave
        if (np < pairs.length - 1) { pairs[np++] = k; pairs[np++] = g; }
      }
      next[n] = head[h]; head[h] = n;
    }
    this.np = np;
  }

  /** One frame (1/60 s). */
  step() {
    const { out, free, x, p, v, a, home, lu, lv, ld, o, f, air } = this; this.t += 1 / 60;
    const MX = -0.12, MY = -0.1, MZ = 0.98, hold = o.hold * (1 + 5 * air.pull), K = o.air * air.k, t = this.t, [lx, ly, lz] = air.lean, gu = air.gust;
    // Air forces change slowly: once per frame.
    for (let j = 0, k = 0, n = 0; j < NV; j++) for (let i = 0; i < NU; i++, k += 3, n++) {
      const X = x[k], Y = x[k + 1], Z = x[k + 2], r = Math.sqrt(X * X + Y * Y + Z * Z) + 1e-6, nx = X / r, ny = Y / r, nz = Z / r;
      let target = air.r * out[i] * (1 + nx * lx + ny * ly + nz * lz), push = 0;
      if (air.wave > 0.001) { // a soft front of pressure rolling across the folds
        let d = (nx * this.wx + ny * this.wy) - air.waveAt; const z = nz > -0.35 ? 1 : 0; d = d / 0.2; const g = Math.exp(-d * d) * z;
        target += air.wave * g;
      }
      let tug = 0; if (air.pull > 0.002) { const d = 1 - (nx * MX + ny * MY + nz * MZ); tug = air.pull * Math.exp(-d * 3.2); target -= tug * 0.55; } // a breath drawn in at one place
      push = K * free[i] * (target - r);
      // friction against the pocket keeps the cloth from sliding off it
      const near = 1 - tug * 0.9, hr = air.r * near, hx = home[k] * hr + MX * tug * 0.9 - X, hy = home[k + 1] * hr + MY * tug * 0.9 - Y, hz = home[k + 2] * hr + MZ * tug * 0.9 - Z, hn = hx * nx + hy * ny + hz * nz;
      a[k] = nx * push + (hx - nx * hn) * hold; a[k + 1] = ny * push - o.weight + (hy - ny * hn) * hold; a[k + 2] = nz * push + (hz - nz * hn) * hold;
      if (gu > 0) {
        const wx = f(X * 0.9 + 20, Y * 0.9 + t * 0.21, Z * 0.9), wy = f(X * 0.9, Y * 0.9 + 30, Z * 0.9 + t * 0.17), wz = f(X * 0.9 + t * 0.19, Y * 0.9, Z * 0.9 + 40);
        a[k] += gu * o.drag * wx; a[k + 1] += gu * o.drag * wy; a[k + 2] += gu * o.drag * wz;
      }
    }
    if (this.beat++ & 1 || this.settling) this.touch(); const th = o.thick, pairs = this.pairs, np = this.np;
    const keep = Math.exp(-o.drag * H), aS = 2e-7 / (H * H), aD = 6e-5 / (H * H), aB = 1 / (o.bend * H * H), end = 3 * NU * (NV - 1);
    for (let s = 0; s < SUB; s++) {
      for (let k = 0; k < 3 * N; k++) { v[k] = (v[k] + a[k] * H) * keep; p[k] = x[k]; x[k] += v[k] * H; }
      const back = s & 1;
      for (let q = 0; q < NV; q++) {
        const j = back ? NV - 1 - q : q, row = j * NU, last = j === NV - 1;
        for (let w = 0; w < NU; w++) {
          const i = back ? NU - 1 - w : w, n = row + i, k = 3 * n, r = 3 * (row + i + 1), edge = i === NU - 1;
          // warp and weft: nearly inextensible
          let dx, dy, dz, l, c;
          if (!edge) { dx = x[r] - x[k]; dy = x[r + 1] - x[k + 1]; dz = x[r + 2] - x[k + 2]; l = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9; c = (l - lu[n]) / (l * (2 + aS));
            dx *= c; dy *= c; dz *= c; x[k] += dx; x[k + 1] += dy; x[k + 2] += dz; x[r] -= dx; x[r + 1] -= dy; x[r + 2] -= dz; }
          if (!last) {
            const u = k + 3 * NU, e = u + 3;
            dx = x[u] - x[k]; dy = x[u + 1] - x[k + 1]; dz = x[u + 2] - x[k + 2]; l = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9; c = (l - lv[n]) / (l * (2 + aS));
            dx *= c; dy *= c; dz *= c; x[k] += dx; x[k + 1] += dy; x[k + 2] += dz; x[u] -= dx; x[u + 1] -= dy; x[u + 2] -= dz;
            if (!edge) { // the weave shears easily, so diagonals are soft
              dx = x[e] - x[k]; dy = x[e + 1] - x[k + 1]; dz = x[e + 2] - x[k + 2]; l = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9; c = (l - ld[n]) / (l * (2 + aD));
              dx *= c; dy *= c; dz *= c; x[k] += dx; x[k + 1] += dy; x[k + 2] += dz; x[e] -= dx; x[e + 1] -= dy; x[e + 2] -= dz;
              dx = x[u] - x[r]; dy = x[u + 1] - x[r + 1]; dz = x[u + 2] - x[r + 2]; l = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9; c = (l - ld[n]) / (l * (2 + aD));
              dx *= c; dy *= c; dz *= c; x[r] += dx; x[r + 1] += dy; x[r + 2] += dz; x[u] -= dx; x[u + 1] -= dy; x[u + 2] -= dz;
            }
          }
          // bending: the sheet resists curvature in both thread directions
          const b = k - 3, g = 1 / (6 + aB);
          if (i > 0 && !edge) { dx = (x[b] - 2 * x[k] + x[r]) * g; dy = (x[b + 1] - 2 * x[k + 1] + x[r + 1]) * g; dz = (x[b + 2] - 2 * x[k + 2] + x[r + 2]) * g;
          x[b] -= dx; x[b + 1] -= dy; x[b + 2] -= dz; x[r] -= dx; x[r + 1] -= dy; x[r + 2] -= dz; x[k] += 2 * dx; x[k + 1] += 2 * dy; x[k + 2] += 2 * dz; }
          if (j > 0 && !last) {
            const d = k - 3 * NU, u = k + 3 * NU;
            dx = (x[d] - 2 * x[k] + x[u]) * g; dy = (x[d + 1] - 2 * x[k + 1] + x[u + 1]) * g; dz = (x[d + 2] - 2 * x[k + 2] + x[u + 2]) * g;
            x[d] -= dx; x[d + 1] -= dy; x[d + 2] -= dz; x[u] -= dx; x[u + 1] -= dy; x[u + 2] -= dz; x[k] += 2 * dx; x[k + 1] += 2 * dy; x[k + 2] += 2 * dz;
          }
        }
      }
      for (let q = 0; q < np; q += 2) { // layers rest on each other instead of passing through
        const k = pairs[q], r = pairs[q + 1], dx = x[r] - x[k], dy = x[r + 1] - x[k + 1], dz = x[r + 2] - x[k + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9; if (l >= th) continue;
        const c = (l - th) / l * 0.35; x[k] += dx * c; x[k + 1] += dy * c; x[k + 2] += dz * c; x[r] -= dx * c; x[r + 1] -= dy * c; x[r + 2] -= dz * c;
      }
      for (let k = 0; k < 3 * NU; k++) { x[k] = home[k] * 0.9; x[end + k] = home[end + k] * 0.9; } // tied at both gathers
      for (let k = 0; k < 3 * N; k++) v[k] = (x[k] - p[k]) / H;
    }
  }
}

// The same file is also the worker: live pages simulate off the main thread, so the page they sit in stays responsive.
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  let cloth = null;
  self.onmessage = ({ data: m }) => {
    if (m.seed !== undefined) { cloth = new Cloth(m.seed, m.opt); cloth.settle(); } else { Object.assign(cloth.air, m.air); const t = performance.now(); for (let i = 0; i < m.n; i++) cloth.step(); cloth.cost = (performance.now() - t) / m.n; }
    const out = cloth.write(m.buf || new Float32Array(4 * N)); self.postMessage({ out, cost: cloth.cost || 0 }, [out.buffer]);
  };
}
