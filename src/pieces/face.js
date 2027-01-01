// Forma, MIT licence. https://github.com/bhanukowshik-cpu/forma-orbs
/**
 * Head: one pixel face for a voice agent. Eight states, each with its own silhouette, and a look people can change.
 * Plain canvas 2D, no dependencies. Grown from the 16-square head on bhanu.build, redrawn on a 64-square grid.
 *
 *   const head = createHead(canvas, { look: { skin: 'brown', beard: 'short', headwear: 'cap', glasses: 'square' } });
 *   head.setState('listening');      // idle listening thinking speaking lookup confused done away
 *   head.setAudio({ level });        // 0..1 every frame; null = a made-up voice
 *   head.setLook({ age: 'older' });  // any of LOOKS; skin, hairColor, wear and shirt also take a hex colour
 *   head.dispose();
 *
 * Everything is whole squares. Only the head as one piece ever turns. It stops when off screen or the tab is hidden.
 */
export const HEAD_STATES = ['idle', 'listening', 'thinking', 'speaking', 'lookup', 'confused', 'done', 'away'];
export const SKINS = { porcelain: '#f3d3bd', light: '#e6b795', olive: '#d3a87c', tan: '#cf9a72', brown: '#b07f5e', deep: '#87573c', dark: '#5c3a29' };
export const HAIR_COLORS = { black: '#2b2625', brown: '#573a2a', auburn: '#8a4527', blonde: '#cfa45c', grey: '#9d9a97', white: '#e2dfda' };
export const EYES = { brown: '#4a2e22', hazel: '#7a5a2c', green: '#4d7a4a', blue: '#3f78a8', grey: '#6d7c86' };
export const LIPS = { natural: '', rose: '#c4616a', red: '#b3262f', berry: '#7c2748' };
export const LOOKS = {
  gender: ['feminine', 'neutral', 'masculine'], face: ['oval', 'round', 'square', 'narrow'],
  skin: Object.keys(SKINS), age: ['child', 'young', 'adult', 'older', 'elder'],
  beard: ['none', 'stubble', 'moustache', 'handlebar', 'goatee', 'chinstrap', 'sideburns', 'short', 'full', 'long'],
  hair: ['bald', 'buzz', 'short', 'swept', 'curly', 'afro', 'locs', 'fringe', 'bob', 'long', 'braids', 'ponytail', 'bun'], hairColor: Object.keys(HAIR_COLORS),
  headwear: ['none', 'cap', 'beanie', 'headphones', 'headscarf', 'turban'], glasses: ['none', 'square', 'round', 'wire'],
  eyes: Object.keys(EYES), nose: ['small', 'medium', 'wide', 'long'], brows: ['auto', 'thin', 'thick'], lips: Object.keys(LIPS),
  details: ['freckles', 'mole', 'dimples', 'blush', 'scar', 'vitiligo', 'studs', 'hoops', 'nose ring', 'hearing aid'],   // any number of these
};
const DEFAULT = { gender: 'masculine', face: 'oval', eyes: 'brown', nose: 'medium', brows: 'auto', lips: 'natural', details: [], beardColor: '', skin: 'brown', age: 'adult', beard: 'short', hair: 'short', hairColor: 'black', headwear: 'cap', glasses: 'square', wear: '#3b4a63', shirt: '#d8d2c6' };

/** Ready-made people, to start from. */
export const PEOPLE = {
  Amara: { gender: 'feminine', age: 'adult', skin: 'dark', hair: 'afro', hairColor: 'black', beard: 'none', headwear: 'none', glasses: 'none', lips: 'berry', details: ['hoops'], shirt: '#d49a3a' },
  Tomas: { gender: 'masculine', age: 'elder', skin: 'light', hair: 'short', hairColor: 'brown', beard: 'full', headwear: 'none', glasses: 'wire', eyes: 'blue', nose: 'long', shirt: '#4a5a48' },
  Mina: { gender: 'feminine', age: 'young', skin: 'porcelain', hair: 'fringe', hairColor: 'black', beard: 'none', headwear: 'none', glasses: 'round', lips: 'rose', details: ['blush'], face: 'round', shirt: '#c96f4a' },
  Harjit: { gender: 'masculine', age: 'older', skin: 'tan', hair: 'short', hairColor: 'black', beard: 'long', headwear: 'turban', glasses: 'none', wear: '#a8453a', shirt: '#2f3440' },
  Leila: { gender: 'feminine', age: 'adult', skin: 'olive', beard: 'none', headwear: 'headscarf', glasses: 'none', eyes: 'hazel', lips: 'rose', wear: '#2f6b57', shirt: '#d8d2c6' },
  Kofi: { gender: 'masculine', age: 'child', skin: 'deep', hair: 'buzz', hairColor: 'black', beard: 'none', headwear: 'none', glasses: 'none', face: 'round', details: ['dimples'], shirt: '#8fa9bf' },
  Robin: { gender: 'neutral', age: 'young', skin: 'light', hair: 'swept', hairColor: 'auburn', beard: 'none', headwear: 'headphones', glasses: 'none', eyes: 'green', details: ['freckles', 'nose ring'], wear: '#6b4a7d', shirt: '#2f3440' },
  Rosa: { gender: 'feminine', age: 'elder', skin: 'tan', hair: 'bun', hairColor: 'grey', beard: 'none', headwear: 'none', glasses: 'round', lips: 'red', details: ['studs', 'hearing aid'], shirt: '#6b4a7d' },
};

// ---- colour ----
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, f) => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * f);
// A ramp shifts hue as it darkens (warm reds in skin shadows), which is what keeps pixel shading from looking dirty.
const ramp = (c, warm = [60, 18, 30], cool = [255, 244, 225]) => ({ hi: mix(c, cool, 0.24), b: c, sh: mix(c, warm, 0.2), dk: mix(c, warm, 0.42), ln: mix(c, warm, 0.66) });
const cloth = (c) => ramp(c, [14, 14, 30], [255, 255, 255]), locks = (c) => ramp(c, [30, 14, 18], [255, 246, 230]);

const W = 76, H = 76, OX = 6, OY = 11, CX = 32;   // the drawing grid, and where the 64-square art sits in it
class Layer {
  constructor() { this.cv = document.createElement('canvas'); this.cv.width = W; this.cv.height = H; this.g = this.cv.getContext('2d'); this.im = this.g.createImageData(W, H); }
  clear() { this.im.data.fill(0); }
  set(x, y, c, a = 1) {
    x = Math.round(x) + OX; y = Math.round(y) + OY; if (x < 0 || y < 0 || x >= W || y >= H) return;
    const d = this.im.data, i = (y * W + x) * 4;
    if (this.keep && !d[i + 3]) return;            // skin marks never land beside the face
    if (a < 1 && d[i + 3]) { d[i] += (c[0] - d[i]) * a; d[i + 1] += (c[1] - d[i + 1]) * a; d[i + 2] += (c[2] - d[i + 2]) * a; return; }
    if (a < 1) return;                             // tints only fall on something already drawn
    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
  }
  rect(x, y, w, h, c, a) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c, a); }
  row(y, hw, c, dx = 0, a) { for (let x = -hw; x < hw; x++) this.set(CX + dx + x, y, c, a); }
  sprite(rows, x, y, pal) { rows.forEach((r, j) => { for (let i = 0; i < r.length; i++) if (pal[r[i]]) this.set(x + i, y + j, pal[r[i]]); }); }
  flush() { this.g.putImageData(this.im, 0, 0); }
}

// ---- art ----
// half widths of the head, from the crown (y 14) to the chin (y 47)
const SKULL = [6, 9, 11, 12, 13, 14, 14, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 14, 14, 14, 13, 13, 12, 11, 10, 9, 7, 4];
const HANDS = {   // 3 light, 2 skin, 1 shadow between fingers, 0 shaded edge
  ear: ['...3333...', '.3322222..', '322222222.', '222111222.', '......2220', '......2220', '......2220', '.....22220', '...2222220', '.322222220', '.22222220.', '..222220..'],
  chin: ['..33........', '..320.......', '..320.......', '..320.......', '..3220......', '.332222220..', '.3222222220.', '.3221111110.', '.3222222220.', '.3221111110.', '..222222220.', '..22222220..', '...222220...'],
  palm: ['.....33.33.....', '..33.32.32.....', '..32132132.33..', '..32132132132..', '..32132132132..', '3.32222222222..', '32.3222222220..', '3223222222220..', '.32222222220...', '..3222222220...', '...22222220....', '....222220.....'],
  thumb: ['....333....', '....320....', '...3220....', '...3220....', '..32222220.', '.332222220.', '.322211110.', '.322222220.', '.322211110.', '.322222220.', '..32211110.', '..22222220.', '...222220..'],
};
const Q = ['.xxx.', 'x...x', '....x', '..xx.', '..x..', '.....', '..x..'], ZS = ['xxxx', '..x.', '.x..', 'xxxx'];

// Where every part sits in each state. Hands slide in from below; the state's own hand is the only one up.
const REST = { tilt: 0, yaw: 0, pitch: 0, drop: 0, shrug: 0, browL: 0, browR: 0, angle: 0, open: 1, happy: 0, gx: 0, gy: 0, smile: 0.55, wide: 5, mouth: 0, hat: 0, slip: 0, screen: 0,
  ear: 0, chin: 0, palm: 0, thumb: 0, shrugL: 0, shrugR: 0 };
const POSE = {
  idle: {},
  listening: { tilt: 9, yaw: -2, pitch: 1, drop: 1, browL: 2, browR: 2, open: 1.25, smile: 0.3, wide: 4, ear: 1 },
  thinking: { tilt: -7, yaw: 3, pitch: -2, browL: -1, browR: 3, angle: 0.5, gx: 1, gy: -1, open: 0.95, smile: -0.25, wide: 3, chin: 1 },
  speaking: { browL: 1, browR: 1, open: 1, smile: 0.45, wide: 6, palm: 1 },
  lookup: { pitch: 1, drop: 1, open: 1, gy: 0.4, smile: 0, wide: 3, screen: 1, browL: 1, browR: 1 },
  confused: { tilt: -13, yaw: -1, browL: -1, browR: 4, angle: -1, open: 1.05, gx: -0.4, smile: -0.7, wide: 4, shrug: 5, slip: 3, shrugL: 1, shrugR: 1 },
  done: { tilt: 5, pitch: -1, browL: 2, browR: 2, happy: 1, smile: 1, wide: 7, mouth: 0.42, thumb: 1 },
  away: { tilt: 11, pitch: 3, drop: 5, open: 0, smile: 0, wide: 3, hat: 11, shrug: -2 },
};
const SPEED = { hat: 7, screen: 6, gx: 16, gy: 16, tilt: 7, open: 14 };

// The head's outline for a look. Oval + masculine is the original outline.
function outline(l) {
  return SKULL.map((w, i) => {
    const y = i + 14, fem = l.gender === 'feminine', kid = l.age === 'child'; let d = 0;
    if (l.face === 'round' || kid) d += y >= 37 && y <= 45 ? 1 : 0;
    if (l.face === 'square') d += y === 47 ? 4 : y >= 43 ? 2 : y >= 37 ? 1 : 0;
    if (l.face === 'narrow') d -= y >= 30 && y < 47 ? 1 : 0;
    if (fem) d -= y >= 45 ? 1 : y >= 40 ? 1 : 0; else if (l.gender === 'neutral') d -= y >= 43 ? 1 : 0;
    if (l.age === 'elder') d -= y >= 34 && y <= 38 ? 1 : 0;
    return Math.max(3, w + d);
  });
}
const LONG = ['long', 'bob', 'braids', 'locs', 'fringe'], TOPS = ['cap', 'beanie', 'turban'];

export function createHead(canvas, opts = {}) {
  const ctx = canvas.getContext('2d'), body = new Layer(), head = new Layer(), front = new Layer();
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let over = {}, mutter = false, look = { ...DEFAULT, ...opts.look }, state = HEAD_STATES.includes(opts.state) ? opts.state : 'idle', C;
  const P = { ...REST, ...POSE[state] };
  let t = 0, ts = 9, seed = opts.seed || 7, audio = null, env = 0, prevEnv = 0, nod = 9, blink = 9, nextBlink = 2.5, glance = 0, nextGlance = 3, hop = 9, syl = 0, sylLen = 0.2, amp = 0.5, rest = 0;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const AGE = () => LOOKS.age.indexOf(look.age) - 1, has = (d) => look.details.includes(d);   // -1 child, 0 young, 1 adult, 2 older, 3 elder
  let SK = SKULL;

  function setLook(q = {}) {
    look = { ...look, ...q }; look.details = [...(look.details || [])]; SK = outline(look);
    const pick = (v, set, d) => hex(set[v] || (/^#[0-9a-f]{6}$/i.test(v) ? v : d));
    const skin = pick(look.skin, SKINS, SKINS.brown), hair = mix(pick(look.hairColor, HAIR_COLORS, HAIR_COLORS.black), [196, 193, 190], [0, 0, 0.42, 0.88][Math.max(0, AGE())]);
    const lips = LIPS[look.lips] || (/^#[0-9a-f]{6}$/i.test(look.lips) ? look.lips : ''), fem = look.gender === 'feminine';
    const own = look.beardColor && pick(look.beardColor, HAIR_COLORS, HAIR_COLORS.black);
    C = { b: own ? locks(own) : locks(mix(hair, [214, 211, 207], AGE() === 2 ? 0.16 : 0)), iris: pick(look.eyes, EYES, EYES.brown), made: !!lips, s: ramp(skin), h: locks(hair), w: cloth(pick(look.wear, {}, DEFAULT.wear)), t: cloth(pick(look.shirt, {}, DEFAULT.shirt)), lip: lips ? mix(skin, hex(lips), 0.85) : mix(skin, [150, 40, 48], fem ? 0.55 : 0.42), blush: mix(skin, [226, 92, 84], 0.34) };
    draw();
  }

  // ---- parts of the head layer; f = shift of the features when the face turns ----
  const jaw = () => Math.round(P.mouth * 2.6);
  function halfAt(y) { const j = jaw(); const s = y <= 41 ? y : Math.max(41, y - j); const w = SK[Math.round(s) - 14]; return w === undefined ? 0 : w; }
  function drawHairBack() {
    const s = look.hair, h = C.h; if (look.headwear === 'headscarf') return;
    const covered = TOPS.includes(look.headwear);
    const dome = (x0, y0, rx, ry, yEnd, wob = 0) => { for (let y = Math.floor(y0 - ry); y <= yEnd; y++) { if (covered && y < 19) continue; const k = y < y0 ? Math.sqrt(Math.max(0, 1 - ((y - y0) / ry) ** 2)) : 1; const hw = Math.round(rx * k + (wob ? wob * Math.sign(Math.sin(y * 1.05)) : 0)); for (let x = -hw; x < hw; x++) head.set(x0 + x, y, x > hw - 5 ? h.sh : x < -hw + 3 ? h.b : h.dk); } };
    if (s === 'curly') for (const [x, y, r] of [[-15, 27, 5], [-17, 20, 5], [-13, 13, 6], [-5, 9, 6], [4, 8, 6], [12, 12, 6], [17, 19, 5], [15, 27, 5], [0, 16, 13]]) for (let j = -r; j <= r; j++) { const w = Math.round(Math.sqrt(r * r - j * j + 1)); for (let i = -w; i < w; i++) if (!covered || y + j > 18) head.set(CX + x + i, y + j, i > w - 3 || j > r - 2 ? h.sh : i < 0 && j < -r / 2 ? h.hi : h.b); }
    if (s === 'bob' || s === 'fringe') dome(CX, 24, 18, 14, 45);
    if (s === 'afro') { for (let y = -4; y < 37; y++) { const w = Math.round(22 * Math.sqrt(Math.max(0, 1 - ((y - 17) / 21) ** 2)) + (y % 5 === 0 ? 1 : 0)); if (!covered || y > 18) for (let x = -w; x < w; x++) head.set(CX + x, y, x > w - 5 || y > 33 ? h.sh : (x * 5 + y * 7) % 13 === 0 ? h.hi : (x * 3 + y * 11) % 9 === 0 ? h.sh : h.b); } }
    if (s === 'locs') { dome(CX, 24, 18, 14, 38); for (const d of [-1, 1]) for (let k = 0; k < 4; k++) { const n = 55 - k * 3 + (k & 1), x0 = CX + d * (19 - k * 3) - 1; for (let y = 24 - k; y < n; y++) for (let i = -1; i < 2; i++) if (y < n - 1 || !i) head.set(x0 + i, y, i > 0 || (y + k * 2) % 4 === 0 ? h.dk : (y + k * 2) % 4 === 1 && i < 0 ? h.hi : h.b); } }
    if (s === 'braids') { dome(CX, 24, 17, 14, 34); for (const d of [-1, 1]) for (let y = 30; y < 47; y++) for (let i = 8; i < 17; i++) head.set(CX + d * i + (d < 0 ? -1 : 0), y, h.dk); }
    if (s === 'ponytail') for (let y = covered ? 24 : 16; y < 46; y++) for (let i = 8; i < 18; i++) head.set(CX + i, y, h.dk);   // hair behind the cheek, so nothing shows through
    if (s === 'ponytail') for (let y = 12; y < 54; y++) { if (covered && y < 24) continue; const k = Math.min(1, (y - 12) / 9), x0 = CX + Math.round(12 + 7 * Math.sin(k * 1.57) - Math.max(0, y - 40) * 0.12), w = y < 15 ? 3 : y < 46 ? 4 : Math.max(1, 4 - ((y - 46) >> 1)); for (let x = -w; x < w; x++) head.set(x0 + x, y, y === 16 || y === 17 ? C.w.b : x > 1 ? h.dk : x === -1 && y % 9 < 6 ? h.hi : h.b); }
    if (s === 'long') { dome(CX, 24, 18, 14, 46); for (let y = 47; y < 58; y++) for (const d of [-1, 1]) for (let i = 8; i < 18 - (y > 55 ? 1 : 0); i++) head.set(CX + d * i + (d < 0 ? -1 : 0), y, d > 0 && i > 12 ? h.sh : i < 11 ? h.dk : h.b); }
    if (s === 'bun' && !covered) { for (let y = -5; y <= 5; y++) { const w = Math.round(Math.sqrt(38 - y * y)); for (let x = -w; x < w; x++) head.set(CX + x, 8 + y, x > 1 ? h.sh : y < -2 && x < 0 ? h.hi : h.b); } }
  }
  function drawSkull(yaw) {
    const s = C.s, end = 47 + jaw();
    if (look.headwear !== 'headscarf') for (const side of [-1, 1]) for (let y = 0; y < 8; y++) {          // ears
      const w = [2, 3, 3, 3, 3, 3, 2, 1][y], x0 = CX + side * 15 - Math.round(yaw * 0.5) + (side < 0 ? -w : 0);
      for (let i = side > 0 ? -7 : 0; i < (side > 0 ? w : w + 7); i++) head.set(x0 + i, 28 + y, side > 0 ? s.sh : s.b);
      if (y > 1 && y < 6) head.set(CX + side * 16 - Math.round(yaw * 0.5) + (side < 0 ? -1 : 0), 28 + y, s.dk);
    }
    for (let y = 14; y <= end; y++) { const hw = halfAt(y); for (let x = -hw; x < hw; x++) {
      const e = hw - x; let c = s.b; if (e <= 3 || y > end - 2) c = s.sh; else if (x < -hw + 3 && y > 24 && y < 40) c = s.hi; if (e <= 1 && y > 24) c = s.dk;
      head.set(CX + x, y, c); } }
    if (look.hair === 'buzz' && look.headwear !== 'headscarf') for (let y = 14; y < 28; y++) { const hw = halfAt(y); for (let x = -hw; x < hw; x++) { const m = Math.abs(x + 0.5); if (y < 19 + (m > 9 ? 2 : 0) || (hw - m < 2 && y < 28)) head.set(CX + x, y, C.h.b, 0.62 + ((x + y) & 1) * 0.12); } }
    if (look.hair === 'bald' && look.headwear === 'none') { head.rect(CX - 8, 17, 5, 1, s.hi); head.rect(CX - 10, 18, 5, 2, s.hi); }
  }
  function drawAge(f) {
    const a = AGE(), s = C.s;
    if (a === 0) { for (const x of [-10, 7]) head.rect(CX + x + f, 36, 4, 2, C.blush, 0.75); }
    if (a >= 2) {                                                                        // folds beside the nose, bags, forehead
      for (const d of [-1, 1]) { const m = d < 0 ? -1 : 0; for (let i = 0; i < 4; i++) head.set(CX + f + d * (5 + (i > 1 ? 1 : 0)) + m, 37 + i, s.sh); head.rect(CX + f + (d < 0 ? -10 : 5), 35, 5, 1, s.sh); }
      head.rect(CX - 6 + f, 22, 12, 1, s.sh);
    }
    if (a >= 3) {
      head.rect(CX - 8 + f, 20, 15, 1, s.sh); head.rect(CX - 5 + f, 24, 3, 1, s.sh);
      for (const d of [-1, 1]) { const x = CX + f + d * 13 + (d < 0 ? -1 : 0); head.set(x, 30, s.dk); head.set(x, 33, s.dk); head.set(x + d, 29, s.sh); head.set(x + d, 34, s.sh); }
      for (const d of [-1, 1]) { const m = d < 0 ? -1 : 0; for (let i = 0; i < 4; i++) head.set(CX + f + d * (5 + (i > 1 ? 1 : 0)) + m, 37 + i, s.dk); }
    }
  }
  function drawDetails(f) {
    const s = C.s, dot = (x, y, c, a) => head.set(CX + f + x, y, c, a);
    if (has('vitiligo')) { const p = mix(s.b, [250, 226, 208], 0.72); for (const [x, y, w, h] of [[-13, 33, 4, 5], [-12, 38, 5, 3], [-10, 41, 3, 2], [4, 26, 6, 3], [6, 24, 3, 2], [9, 29, 3, 3], [1, 43, 5, 3]]) for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (!((i === 0 || i === w - 1) && (j === 0 || j === h - 1))) dot(x + i, y + j, p); }
    if (has('blush')) for (const x of [-12, 7]) head.rect(CX + x + f, 35, 5, 3, C.blush, 0.8);
    if (has('freckles')) for (const [x, y] of [[-11, 35], [-9, 36], [-7, 35], [-10, 38], [-6, 37], [-3, 35], [2, 35], [5, 37], [6, 35], [8, 36], [10, 35], [9, 38], [-1, 33]]) dot(x, y, s.dk, 0.7);
    if (has('mole')) dot(6, 39, s.ln);
    if (has('dimples')) for (const d of [-1, 1]) { const m = d < 0 ? -1 : 0; dot(d * 9 + m, 40, s.dk); dot(d * 9 + m, 41, s.dk); dot(d * 8 + m, 42, s.sh); }
    if (has('scar')) { const c = mix(s.b, [255, 214, 200], 0.55); for (let i = 0; i < 7; i++) { dot(7 + (i >> 1), 33 + i, c); if (i % 3 === 1) { dot(6 + (i >> 1), 33 + i, s.sh); dot(8 + (i >> 1), 33 + i, s.sh); } } }
  }
  function drawJewels(f, yaw) {                                                          // on top of hair, under glasses and hats
    const gold = [226, 182, 84], lite = [255, 232, 160], e = Math.round(yaw * 0.5);
    if (has('nose ring')) { const x = CX + Math.round(f * 1.4); head.set(x + 2, 37, gold); head.set(x + 3, 36, lite); }
    if (look.headwear === 'headscarf' || look.headwear === 'headphones') return;
    for (const d of [-1, 1]) { const x = CX + d * 16 + (d < 0 ? -1 : 0) - e;
      if (has('studs')) { head.set(x, 35, lite); head.set(x, 36, gold); }
      if (has('hoops')) for (const [i, j] of [[0, 36], [-1, 37], [1, 37], [-2, 38], [2, 38], [-2, 39], [2, 39], [-2, 40], [2, 40], [-1, 41], [1, 41], [0, 42]]) head.set(x + i, j, i < 0 ? lite : gold);
    }
    if (has('hearing aid')) { const x = CX + 17 - e, a = [206, 196, 184], b = [150, 140, 130]; head.rect(x, 27, 2, 6, a); head.set(x + 1, 27, b); head.set(x + 1, 32, b); head.rect(x - 1, 26, 2, 1, b); head.set(x - 2, 27, b); head.set(x - 2, 28, b); head.rect(x - 2, 30, 1, 2, a); }
  }
  function drawBeard(f) {
    const b = look.beard, h = C.b; if (b === 'none') return;
    const j = jaw(), end = 47 + j, my = 41, stub = b === 'stubble';
    const put = (x, y, c) => head.set(x, y, c, stub ? 0.3 : 1);
    const hang = b === 'long' ? 13 : b === 'full' ? 5 : 0, side0 = b === 'sideburns', strap = b === 'chinstrap';
    if (b !== 'moustache' && b !== 'handlebar') for (let y = side0 ? 30 : 33; y <= (side0 ? 42 : end + hang); y++) {
      const hw = y <= end ? halfAt(y) : Math.max(0, 9 - (y - end) * 1.5 | 0); if (y > end - 1 && !hang) { if (b === 'goatee' ? 0 : hw < 1) continue; }
      const w = b === 'full' && y > 42 ? Math.max(hw, 11 - Math.max(0, y - end + 1) * 1.6 | 0) : b === 'long' && y > 41 ? Math.max(hw, 12 - Math.max(0, y - end) * 0.75 | 0) : hw;
      for (let x = -w; x < w; x++) {
        const side = w - Math.abs(x + 0.5), mx = Math.abs(x + 0.5 - f), lipGap = mx < 4 && y > my - 1 && y < my + 3 + j;
        const line = side0 ? (y < 35 ? 2.6 : y < 40 ? 4.5 : 6.5) : strap ? (y > end - 3 ? 99 : 2.2) : y < 38 ? 2.6 : y < 40 ? 4 : 99;                                   // sideburns, then the jaw
        if (b === 'goatee' ? !(mx < 6 && y >= 40) : side > line) continue; if (lipGap) continue;
        if (b !== 'goatee' && y === 40 && mx > 5 && mx < w - 5) continue;
        put(CX + x, y, x > w - 4 ? h.dk : (x * 7 + y * 5) % 11 === 0 && !stub ? h.hi : y > end - 2 ? h.sh : h.b);
      }
    }
    if (side0 || strap) return;
    if (b === 'handlebar') for (const d of [-1, 1]) for (const [x, y] of [[5, 40], [6, 40], [6, 39], [7, 40], [7, 39], [8, 39], [8, 38], [9, 38], [9, 37], [9, 36], [8, 36]]) put(CX + f + d * x + (d < 0 ? -1 : 0), y, d > 0 ? h.sh : h.b);
    for (let x = -6; x < 6; x++) { const m = Math.abs(x + 0.5), y0 = 38 + (m > 4 ? 1 : 0); for (let y = y0; y <= y0 + (m > 5 ? 0 : 1); y++) put(CX + f + x, y, x > 2 ? h.sh : h.b); if (b === 'moustache' && m > 4) put(CX + f + x, 41, h.b); }
  }
  function drawMouth(f) {
    const w = Math.max(2, Math.round(P.wide - P.mouth * 1.2)), hh = P.mouth * 7, my = 41, dark = [58, 20, 28];
    for (let x = -w; x < w; x++) {
      const u = (x + 0.5) / w, line = my + Math.round(P.smile * 2.2 * (0.55 - u * u) * (1 - Math.min(1, P.mouth * 4))), n = hh < 0.6 ? 0 : Math.round(hh * Math.sqrt(Math.max(0, 1 - u * u * (P.happy > 0.5 ? 0.75 : 1)))), X = CX + f + x;
      if (!n) { if ((C.made || look.gender === 'feminine') && look.beard === 'none') { const a = Math.abs(u), flat = my + (a < 0.6 ? 1 : 0); if (a < 0.62) head.set(X, flat - 1, C.lip); head.set(X, flat, a < 0.85 ? mix(C.lip, C.s.ln, 0.6) : C.s.ln); if (a < 0.62) head.set(X, flat + 1, C.lip); if (a < 0.25) head.set(X, flat + 2, C.lip); continue; } head.set(X, line, C.s.ln); if (Math.abs(u) < 0.6) head.set(X, line + 1, C.lip); continue; }
      const top = P.smile > 0.8 ? my + Math.round((1 - u * u) * 0.6) - 1 : line;
      for (let i = 0; i <= n; i++) { const y = top + i; let c = dark; if (i === 0) c = C.s.ln; else if (i <= (hh > 4 ? 2 : 1) && Math.abs(u) < 0.86) c = [246, 240, 230]; else if (hh > 3.6 && i > n - 2 && Math.abs(u) < 0.7) c = [196, 84, 88]; head.set(X, y, c); }
      if (Math.abs(u) < 0.8) head.set(X, top + n + 1, C.lip);
    }
    if (P.smile > 0.7) for (const d of [-1, 1]) head.set(CX + f + d * (w + 1) + (d < 0 ? -1 : 0) + (d > 0 ? -1 : 1), my - 2, C.s.dk);
  }
  function drawEyes(f, v) {
    const lid = blink < 0.04 ? 0.5 : blink < 0.11 ? 0 : blink < 0.17 ? 0.5 : 1, o = P.open * lid * (AGE() < 0 ? 1.25 : 1), fem = look.gender === 'feminine', line = [34, 24, 26];
    for (const d of [-1, 1]) {
      const x0 = CX + f + d * 7 - 3 - (d > 0 ? 0 : 0), y0 = 29 + v;
      if (P.happy > 0.5) { [2, 1, 0, 0, 1, 2].forEach((q, i) => { head.set(x0 + i, y0 + q, line); head.set(x0 + i, y0 + q + 1, line); }); continue; }
      const rows = Math.round(o * 4);
      if (rows <= 0) { for (let i = 0; i < 6; i++) head.set(x0 + i, y0 + 3 - (i === 0 || i === 5 ? 1 : 0), line); continue; }
      const y1 = y0 + 4 - rows;
      for (let y = y1; y < y0 + 4; y++) for (let i = 0; i < 6; i++) if (!((y === y0 + 3) && (i === 0 || i === 5))) head.set(x0 + i, y, y === y1 ? [214, 206, 200] : [250, 247, 242]);
      const ix = x0 + Math.max(0, Math.min(3, (d < 0 ? 2 : 1) + Math.round(P.gx * 1.5 + glance))), iy = y0 + 1 + Math.round(P.gy) - (rows > 4 ? 1 : 0);
      for (let y = 0; y < 3; y++) for (let i = 0; i < 3; i++) { const yy = iy + y; if (yy >= y1 && yy < y0 + 4 && ix + i < x0 + 6 && ix + i >= x0) head.set(ix + i, yy, y === 0 && i === 0 ? [255, 255, 255] : i === 1 && y === 1 ? [18, 12, 14] : C.iris); }
      for (let i = 0; i < 6; i++) head.set(x0 + i, y1 - 1, line); head.set(x0 + (d < 0 ? -1 : 6), y1, line); if (fem) { head.set(x0 + (d < 0 ? -1 : 6), y1 - 1, line); head.set(x0 + (d < 0 ? -2 : 7), y1 - 2, line); }
      if (AGE() === 3) head.rect(x0, y1 - 2, 6, 1, C.s.sh);
      if (rows < 4) for (let y = y0; y < y1 - 1; y++) for (let i = 0; i < 6; i++) head.set(x0 + i, y, C.s.sh);
    }
    const bc = mix(C.h.sh, C.s.ln, 0.35);
    for (const d of [-1, 1]) { const up = (d < 0 ? P.browL : P.browR) + (AGE() < 0 ? 1 : 0); for (let i = 0; i < 8; i++) { const out = d < 0 ? 7 - i : i, y = 25 + v - Math.round(up) + Math.round(P.angle * (out - 3) * 0.35) + (out === 7 ? 1 : 0); const x = CX + f + d * 7 - 4 + i + (d > 0 ? 0 : 0); head.set(x, y, bc); if (out < (look.brows === 'thin' ? 0 : look.brows === 'thick' ? 7 : fem || AGE() < 0 ? 0 : look.gender === 'neutral' ? 2 : 4)) head.set(x, y + 1, bc); if (look.brows === 'thick' && out < 5) head.set(x, y - 1, bc); } }
  }
  function drawNose(f, v) {
    const s = C.s, x = CX + Math.round(f * 1.4), y = 36 + Math.round(v * 0.6);
    if (look.nose === 'small' || AGE() < 0) { head.rect(x - 1, y - 2, 2, 1, s.hi); head.rect(x - 1, y - 1, 3, 1, s.dk); return; }
    const wide = look.nose === 'wide' ? 1 : 0, low = look.nose === 'long' ? 1 : 0;
    head.rect(x + 1, 30 + v, 1, 5 + low, s.sh); head.rect(x - 1 - wide, y - 2 + low, 2 + wide, 2, s.hi); head.rect(x + 1, y - 2 + low, 2 + wide, 2, s.sh); head.rect(x - 2 - wide, y + low, 5 + wide * 2, 1, s.dk);
    if (wide) { head.set(x - 3, y - 1, s.dk); head.set(x + 3, y - 1, s.dk); } if (low) head.rect(x - 1, 31 + v, 1, 4, s.hi);
  }
  function drawGlasses(f, v) {
    const own = look.glasses, scr = P.screen; if (own === 'none' && scr < 0.05) return;
    const wire = own === 'wire', round = own === 'round' || wire, fr = wire ? [176, 140, 70] : [30, 28, 31], rim = wire ? [226, 196, 120] : [78, 76, 84], drop = own === 'none' ? Math.round((1 - scr) * -14) : 0, y0 = 27 + v + Math.round(P.slip) + drop;
    for (const d of [-1, 1]) {
      const x0 = CX + f + (d < 0 ? -12 : 2), cut = (i, j) => round ? (Math.min(i, 9 - i) + Math.min(j, 8 - j) < 2) : (Math.min(i, 9 - i) + Math.min(j, 8 - j) < 1);
      for (let j = 0; j < 9; j++) for (let i = 0; i < 10; i++) {
        if (cut(i, j)) continue; const edge = i === 0 || i === 9 || j === 0 || j === 8 || cut(i - 1, j) || cut(i + 1, j) || cut(i, j - 1) || cut(i, j + 1);
        if (edge) { head.set(x0 + i, y0 + j, j === 0 && i < 6 ? rim : fr); continue; }
        if (scr > 0.05) {                                                                // the lens is a screen: rows of text scrolling up
          const r = j - 1 + Math.floor(t * 7), n = Math.abs(Math.sin((r * 12.9 + (d > 0 ? 40 : 0)) * 78.2) * 43758.5) % 1, on = r % 2 === 0 && i - 1 < 2 + n * 6;
          head.set(x0 + i, y0 + j, on ? (n > 0.72 ? [255, 214, 120] : [150, 240, 232]) : [12, 46, 62], scr > 0.95 ? 1 : scr);
        } else if (i + j === 5 || i + j === 6) head.set(x0 + i, y0 + j, [255, 255, 255], 0.22);
      }
      for (let i = 0; i < 3; i++) head.set(CX + (d < 0 ? -15 + i : 14 - i) , y0 + 2, fr);
    }
    head.rect(CX + f - 2, y0 + 3, 4, 1, fr);
    if (scr > 0.05) { for (const x of [-11, 4]) { head.rect(CX + f + x, y0 + 9, 7, 2, [120, 232, 226], 0.38 * scr); head.rect(CX + f + x + 1, y0 + 11, 5, 1, [120, 232, 226], 0.2 * scr); } }
  }
  function drawHairFront(yaw) {
    const s = look.hair, h = C.h, a = AGE(); if (s === 'bald' || s === 'buzz' || look.headwear === 'headscarf') return;
    const covered = TOPS.includes(look.headwear), back = a === 3 ? 2 : a === 2 ? 1 : 0;
    const f = Math.round(yaw * 0.5);
    const TOP = s === 'swept' ? [7, 11, 13, 15, 16, 16, 16] : [0, 0, 5, 9, 11, 13, 14];    // rows 11 to 17: how tall the hair stands
    for (let y = covered ? 14 : 11; y < 31; y++) {
      const hw = Math.min(16, y < 18 && !covered ? TOP[y - 11] : s === 'swept' && y < 24 ? 16 : SK[y - 14] + (y < 26 ? 1 : 0));
      for (let x = -hw; x < hw; x++) {
        const m = Math.abs(x + 0.5 - f); let edge;                                      // the hairline, per style
        if (s === 'swept') edge = 19.5 + (x - f) * 0.2; else if (s === 'curly') edge = 20 + Math.sin(x * 1.7) * 1.2; else if (s === 'afro') edge = 18.5 + (m > 8 ? 2 : 0) + ((x & 3) === 0 ? 1 : 0); else if (s === 'fringe') edge = 23.6 + (m > 9 ? 2 : 0) - ((x + 40) % 5 === 0 ? 1 : 0); else if (s === 'locs') edge = 18 + ((x + 40) % 3) * 0.7 + m * 0.25; else if (s === 'ponytail') edge = 18 + m * 0.25; else if (LONG.includes(s)) edge = 17 + m * 0.62; else if (s === 'bun') edge = 18 + m * 0.2; else edge = 19.5 + (m > 9 ? 1.5 : 0);
        const side = hw - Math.abs(x + 0.5), burn = Math.abs(x + 0.5) > SK[y - 14] - 1 && y < 29 || side < (LONG.includes(s) ? 3 : 1.8) && y < (LONG.includes(s) ? 31 : 29);
        if (y > (look.headwear === 'turban' ? 20 : covered ? 23 : edge - back) && !burn) continue;
        const shine = !covered && (y === 15 || y === 16) && x < 1 && x > -9 + (y - 15) * -2; const strand = (x * 3 + y) % 7 === 0;
        head.set(CX + x, y, a === 2 && y > 21 && side < 3 ? h.hi : x > hw - 4 ? h.sh : shine ? h.hi : strand ? h.sh : h.b);
      }
    }
    if (s === 'braids') for (const d of [-1, 1]) for (let y = 28; y < 57; y++) {   // two plaits, tied near the ends
      const q = (y - 28) % 5, w = y > 53 ? 2 : [2, 3, 3, 3, 2][q]; for (let i = -w; i < w; i++) head.set(CX + d * 16 + i + Math.round((y - 28) * 0.05) * d, y, y === 52 || y === 53 ? C.w.b : q === 4 ? h.dk : (i + q) % 4 === 0 ? h.sh : i < 0 ? h.hi && h.b : h.sh); }
    if (s === 'long' || s === 'bob' || s === 'fringe') for (const d of [-1, 1]) for (let y = 30; y < (s === 'long' ? 54 : 44); y++) for (let i = 0; i < 3; i++) head.set(CX + d * (14 + i) + (d < 0 ? -1 : 0), y, i === 0 ? h.sh : d < 0 ? h.b : h.sh);
  }
  function drawWear(yaw) {
    const k = look.headwear, w = C.w, f = Math.round(yaw * 0.6); if (k === 'none') return;
    const jump = hop < 0.6 ? -7 * Math.sin(Math.PI * Math.min(1, hop / 0.45)) : 0, y0 = Math.round(P.hat + jump);
    if (k === 'cap' || k === 'beanie') {
      for (let y = 8; y < 21; y++) { const hw = Math.round(16.5 * Math.sqrt(Math.max(0, 1 - ((21 - y) / 14) ** 2.4))); for (let x = -hw; x < hw; x++) {
        const rib = k === 'beanie' && (x + 40) % 4 === 0; head.set(CX + x, y + y0, x > hw - 5 ? w.sh : rib ? w.sh : y > 9 && y < 15 && x < -hw + 5 && x > -hw + 2 ? w.hi : w.b); } }
      if (k === 'cap') {
        for (let y = 9; y < 20; y++) head.set(CX + f, y + y0, w.sh); head.rect(CX + f - 1, 7 + y0, 3, 1, w.dk);
        head.rect(CX + f - 3, 13 + y0, 6, 4, w.hi); head.rect(CX + f - 2, 14 + y0, 4, 2, w.dk);     // badge
        for (let y = 0; y < 4; y++) { const hw = [17, 18, 18, 14][y]; for (let x = -hw; x < hw; x++) head.set(CX + f + x, 20 + y + y0, y === 0 ? w.hi : y === 3 ? w.dk : x > hw - 6 ? w.dk : w.sh); }
        for (let x = -13; x < 13; x++) head.set(CX + x, 24 + y0, C.s.dk, 0.45);
      } else {
        for (let y = 0; y < 5; y++) for (let x = -17; x < 17; x++) head.set(CX + x, 18 + y + y0, (x + 40) % 4 === 0 ? w.dk : x > 11 ? w.sh : y === 0 ? w.hi : w.b);
        for (let y = -4; y <= 4; y++) { const q = Math.round(Math.sqrt(20 - y * y)); for (let x = -q; x < q; x++) head.set(CX + x, 5 + y + y0, x > 0 ? w.sh : w.hi); }
        for (let x = -14; x < 14; x++) head.set(CX + x, 23 + y0, C.s.dk, 0.35);
      }
    } else if (k === 'turban') {
      for (let y = 4; y < 27; y++) { const hw = Math.round(18.5 * Math.sqrt(Math.max(0, 1 - ((26 - y) / 22) ** 2.8))); for (let x = -hw; x < hw; x++) {
        const m = Math.abs(x + 0.5), low = 21.5 + m * 0.2; if (y > low) continue; const u = low - y, q = u % 5;                      // each fold: light top, body, dark crease
        head.set(CX + x, y, x > hw - 4 ? w.dk : q < 1 ? w.dk : q >= 4 && x < 8 ? w.hi : x > 7 ? w.sh : w.b); } }
    } else if (k === 'headphones') {
      for (let a = 0; a <= 90; a++) { const q = Math.PI * a / 90; for (const r of [18, 19]) { const y = 27 - Math.sin(q) * (r - 0.5) * 0.98; head.set(CX - 0.5 + Math.cos(q) * r * 0.98, y, r === 19 ? w.b : w.dk); } }
      for (const d of [-1, 1]) for (let y = 0; y < 11; y++) { const n = y === 0 || y === 10 ? 3 : 5; for (let i = 0; i < n; i++) head.set(CX + d * (15 + i) + (d < 0 ? -1 : 0), 26 + y, i === 0 ? w.dk : d > 0 && i > 2 ? w.sh : y < 3 ? w.hi : w.b); }
    } else if (k === 'headscarf') {
      for (let y = 9; y < 59; y++) {
        const hw = y < 27 ? Math.round(18.5 * Math.sqrt(Math.max(0, 1 - ((27 - y) / 19) ** 2.3))) : y < 46 ? 18 : Math.round(18 + (y - 46) * 0.45);
        for (let x = -hw; x < hw; x++) {
          const ex = (x + 0.5 - f * 0.5) / 13.4, ey = (y - 32) / 15.6; if (ex * ex + ey * ey < 1 && y < 47 + jaw()) { if (ex * ex + ey * ey > 0.86 && y < 40) head.set(CX + x, y, C.s.dk, 0.4); continue; }
          if (y > 46 && Math.abs(x) < 1) { head.set(CX + x, y, w.dk); continue; }
          const fold = Math.sin(x * 0.55 + y * 0.16) > 0.86; head.set(CX + x, y, x > hw - 5 ? w.sh : fold ? w.sh : x < -9 && x > -13 && y < 26 ? w.hi : w.b);
        }
      }
    }
  }
  function drawBody() {
    const kid = AGE() < 0, neck = kid ? 5 : look.gender === 'feminine' ? 6 : 7, broad = kid ? 11 : look.gender === 'feminine' ? 14 : look.gender === 'neutral' ? 16 : 17, s = C.t, up = Math.round(P.shrug + (!reduce.matches && !(opts.still && state === 'idle') && Math.sin(t * 1.5) > 0.2 ? 1 : 0) * (state === 'away' ? 1.6 : 1)), sk = C.s;
    for (let y = 44; y < 60; y++) for (let x = -neck; x < neck; x++) body.set(CX + x, y, y < 51 || x > 3 ? sk.dk : sk.sh);
    for (let y = 51; y < 66; y++) { const u = Math.min(1, (y - 50) / 9), hw = Math.round(9 + broad * Math.sqrt(1 - (1 - u) ** 2)); for (let x = -hw; x < hw; x++) {
      if (y < 56 && x * x / 42 + (y - 51) ** 2 / 20 < 1) continue; const collar = y < 58 && x * x / 72 + (y - 51) ** 2 / 38 < 1;
      body.set(CX + x, y - up + 1, collar ? s.sh : x > hw - 5 ? s.sh : x < -hw + 4 ? s.hi : s.b); if (y === 65) for (let q = 0; q < 9; q++) body.set(CX + x, y - up + 1 + q, x > hw - 5 ? s.sh : s.b); } }
  }
  function drawHands() {
    const s = C.s, pal = { 3: s.hi, 2: s.b, 1: s.dk, 0: s.sh }, beat = Math.round(env * 5), sway = reduce.matches ? 0 : 1;
    const put = (name, amt, x, y, flip, aw, lean = 0) => {
      if (amt < 0.03) return; const rows = flip ? HANDS[name].map((r) => [...r].reverse().join('')) : HANDS[name], yy = y + Math.round((1 - amt) * 44), cx = x + (rows[0].length >> 1) + aw;
      for (let q = rows.length - 1; q < 44; q++) for (let i = -3; i < 3; i++) front.set(cx + i + Math.round((q - rows.length) * lean), yy + q, q > rows.length + 3 ? (i > 1 ? C.t.sh : i < -1 ? C.t.hi : C.t.b) : i > 1 ? s.sh : s.b);
      front.sprite(rows, x, yy, pal);
    };
    put('ear', P.ear, 47, 25 + Math.round(P.drop), false, 0, 0.12);
    put('chin', P.chin, 41, 37 + (sway && Math.sin(t * 5) > 0.75 ? 1 : 0), false, 0);
    put('palm', P.palm, 50, 42 - beat, false, 0);
    put('thumb', P.thumb, 49, 38 - (ts < 0.7 ? Math.round(3 * Math.sin(Math.min(1, ts / 0.7) * Math.PI)) : 0), false, 0);
    put('palm', P.shrugL, 0, 42, true, 0); put('palm', P.shrugR, 50, 42, false, 0);
    const cue = [150, 160, 176];                                                          // three small signs, only where a pose alone could be misread
    if (P.ear > 0.9) for (let k = 0; k < 2; k++) if (env > 0.08 + k * 0.2) for (let i = -2 - k; i <= 2 + k; i++) front.set(60 + k * 3 - (Math.abs(i) > 1 + k ? 1 : 0), 30 + i, cue);
    if (P.shrugR > 0.8) front.sprite(Q, 56, 8 + (Math.sin(t * 3) > 0 ? 1 : 0), { x: cue });
    if (state === 'away' && ts > 0.8) for (let k = 0; k < 2; k++) { const q = reduce.matches ? 0.3 + k * 0.4 : (t * 0.28 + k * 0.5) % 1; if (q < 0.9) front.sprite(ZS, 51 + q * 9, 20 - q * 24, { x: cue }); }
  }

  function draw() {
    if (!C) return; const css = Math.min(canvas.clientWidth || 200, canvas.clientHeight || 200), dpr = Math.min(3, devicePixelRatio || 1), size = Math.max(1, Math.round(css * dpr));
    if (canvas.width !== size || canvas.height !== size) canvas.width = canvas.height = size;
    body.clear(); head.clear(); front.clear();
    const f = Math.round(P.yaw), v = Math.round(P.pitch);
    drawBody(); drawHairBack(); drawSkull(P.yaw); head.keep = true; drawAge(f); drawDetails(f); head.keep = false; /* skin marks stay on the skin */ drawBeard(f); drawNose(f, v); drawMouth(f); drawEyes(f, v); drawHairFront(P.yaw); drawJewels(f, P.yaw); drawGlasses(f, v); drawWear(P.yaw); drawHands();
    body.flush(); head.flush(); front.flush();
    const bust = opts.frame === 'bust', span = bust ? 60 : 70, L0 = bust ? 8 : 3, T0 = bust ? 14 : 5;
    const u = size >= span * 2 ? Math.floor(size / span) : size / span, mx = Math.floor((size - span * u) / 2), my = size - span * u, nd = nod < 0.4 ? Math.round(2 * Math.sin(Math.PI * nod / 0.4)) : 0;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, size, size); ctx.imageSmoothingEnabled = false;
    const at = (l) => ctx.drawImage(l.cv, mx - L0 * u, my - T0 * u, W * u, H * u);
    at(body);
    const px = mx + (CX + OX - L0) * u, py = my + (48 + OY - T0) * u; ctx.save(); ctx.translate(px, py + Math.round(P.drop + nd) * u); ctx.rotate(P.tilt * Math.PI / 180); ctx.translate(-px, -py); at(head); ctx.restore();
    at(front);
  }

  // ---- time ----
  function voice(dt) {                                                                    // the given level, or a made-up voice
    if (audio) return audio.level; if (!mutter && state !== 'speaking' && state !== 'listening') return 0;
    if (rest > 0) { rest -= dt; return 0; } syl += dt; if (syl > sylLen) { syl = 0; sylLen = 0.16 + rnd() * 0.1; amp = 0.3 + rnd() * 0.7; if (rnd() < 0.12) rest = 0.2 + rnd() * 0.3; }
    return amp * Math.sin(Math.PI * syl / sylLen);
  }
  function step(dt) {
    t += dt; ts += dt; nod += dt; blink += dt; hop += dt;
    const lv = voice(dt); env += (lv - env) * (1 - Math.exp(-dt / (lv > env ? 0.035 : 0.11)));
    const to = { ...REST, ...POSE[state], ...over };
    if (state === 'speaking') { to.mouth = env < 0.06 ? 0 : 0.12 + 0.88 * Math.pow(env, 0.8); to.browL += env > 0.7 ? 1 : 0; to.browR += env > 0.7 ? 1 : 0; if (env - prevEnv > 0.1 && nod > 0.75) nod = 0; }
    if (state === 'listening') { to.browL += env; to.browR += env; if (ts > 1 && nod > 3.2 + (seed % 100) / 60) nod = 0; }
    if (state === 'lookup' && !reduce.matches) to.yaw = Math.sin(t * 1.8) * 1.4;
    if (state === 'thinking' && !reduce.matches) to.gx = Math.sin(t * 0.8) > -0.3 ? 1 : 0.2;
    if (state === 'away' && !['cap', 'beanie'].includes(look.headwear)) to.hat = 0;
    if (mutter) to.mouth = env < 0.06 ? 0 : 0.1 + 0.6 * env;
    prevEnv = env;
    for (const k in REST) { if (reduce.matches && k !== 'mouth') { P[k] = to[k]; continue; } P[k] += (to[k] - P[k]) * (1 - Math.exp(-dt * (k === 'mouth' ? (state === 'speaking' ? 40 : 14) : SPEED[k] || 9))); if (Math.abs(to[k] - P[k]) < 0.004) P[k] = to[k]; }
    if (P.open > 0.4 && P.happy < 0.5) { nextBlink -= dt; if (nextBlink < 0) { blink = 0; nextBlink = rnd() < 0.12 ? 0.3 : (state === 'speaking' ? 1.2 : opts.still && state === 'idle' ? 4 : 2.4) + rnd() * 3.2; } }
    if ((state === 'idle' && !opts.still) || state === 'speaking') { nextGlance -= dt; if (nextGlance < 0) { glance = glance ? 0 : rnd() < 0.5 ? -1 : 1; nextGlance = glance ? 0.4 + rnd() * 0.6 : 2.5 + rnd() * 3; } } else glance = 0;
  }
  let raf = 0, last = 0, acc = 0, seen = true, dead = false, held = false;
  const awake = () => !dead && !opts.manual && !held && seen && !document.hidden;
  function run(now) { raf = 0; if (!awake()) return; const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60; last = now; step(dt); acc += dt; if (acc > 1 / 34) { acc = 0; draw(); } raf = requestAnimationFrame(run); }
  const wake = () => { if (!raf && awake()) { last = 0; raf = requestAnimationFrame(run); } };
  const io = new IntersectionObserver((e) => { seen = e[e.length - 1].isIntersecting; wake(); }); io.observe(canvas); document.addEventListener('visibilitychange', wake);
  setLook(); wake();

  return {
    get state() { return state; }, get look() { return { ...look }; },
    setState(s) { if (!HEAD_STATES.includes(s) || s === state) return; state = s; ts = 0; blink = s === 'done' || s === 'away' ? 9 : 0; if (s === 'done') hop = 0; },
    setAudio(a) { audio = a ? { level: Math.max(0, Math.min(1, +a.level || 0)) } : null; },
    /** Ease any pose value on top of the state, e.g. { smile: 1, tilt: 4 }; null clears. */
    setPose(q) { over = q || {}; },
    /** Move the mouth with a made-up voice in any state, e.g. while text types. */
    setMutter(v) { mutter = !!v; },
    setPaused(v) { held = !!v; wake(); },
    setLook, layers: { body, head, front }, advance(sec) { const n = Math.max(1, Math.round(sec * 60)); for (let i = 0; i < n; i++) step(sec / n); draw(); }, pose: P,
    dispose() { dead = true; cancelAnimationFrame(raf); io.disconnect(); document.removeEventListener('visibilitychange', wake); },
  };
}
