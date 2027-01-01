// What each piece is, and how it is fitted to its box.
// fit: how much of its own canvas it visibly fills, and where its middle is. ground 'black': drawn on black, not see-through.
// mute: has no made-up voice of its own.
// tint: turns one brand colour into what the piece needs. A piece without `tint` has no free colour.
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255), hex = (c) => '#' + c.map((x) => Math.round(Math.max(0, Math.min(1, x)) * 255).toString(16).padStart(2, '0')).join('');
const toLin = (x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4), toGam = (x) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
/** One colour at another lightness, strength or hue (OKLCH), kept inside what a screen can show. */
function shade(h, { l, c = 1, turn = 0 }) {
  const [r, g, b] = rgb(h).map(toLin), L = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), M = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), S = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const A = 1.9779984951 * L - 2.428592205 * M + 0.4505937099 * S, B = 0.0259040371 * L + 0.7827717662 * M - 0.808675766 * S, own = Math.hypot(A, B), t = Math.atan2(B, A) + turn * Math.PI / 180;
  for (let k = own * c; ; k *= 0.92) {
    const a = k * Math.cos(t), q = k * Math.sin(t), x = (l + 0.3963377774 * a + 0.2158037573 * q) ** 3, y = (l - 0.1055613458 * a - 0.0638541728 * q) ** 3, z = (l - 0.0894841775 * a - 1.291485548 * q) ** 3;
    const o = [4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z, -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z, -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z];
    if (k < 1e-3 || o.every((v) => v > -1e-4 && v < 1.0001)) return hex(o.map((v) => toGam(Math.max(0, v))));
  }
}
const roles = (h) => ({ accent: shade(h, { l: 0.95, c: 0.35 }), primary: h, secondary: shade(h, { l: 0.38, c: 0.9, turn: -14 }) });
const heat = (h) => [shade(h, { l: 0.1, c: 0.25 }), shade(h, { l: 0.32, c: 0.7 }), shade(h, { l: 0.58 }), shade(h, { l: 0.8, c: 0.8 }), shade(h, { l: 0.96, c: 0.25 })];
const same = (h) => h;
const roleNames = ['aurora', 'lagoon', 'orchid', 'ember', 'solar', 'mono'];

export const PIECES = [
  { id: 'filament', name: 'Filament', line: 'A ball of fine threads that keeps folding over itself.', load: () => import('./pieces/filament.js'), make: 'createFilament', fit: [0.87, 0.5, 0.5], ground: 'clear', weight: 'medium',
    colors: ['neon', 'neon pink', 'neon lime', 'neon sunset', 'sapphire', 'ember', 'jade', 'orchid', 'gold', 'mono'],
    tint: (h) => [shade(h, { l: 0.42 }), shade(h, { l: 0.8, turn: 8 }), shade(h, { l: 0.46, turn: -8 }), shade(h, { l: 0.84, c: 0.7, turn: 12 }), '#ffffff'] },
  { id: 'water', name: 'Water', line: 'A free body of water, with waves that throw real light.', load: () => import('./pieces/water.js'), make: 'createWater', fit: [0.81, 0.5, 0.52], ground: 'black', weight: 'heavy', colors: [] },
  { id: 'silk', name: 'Silk', line: 'Heavy satin that gathers and lets go.', load: () => import('./pieces/silk.js'), make: 'createSilk', fit: [0.8, 0.49, 0.51], ground: 'black', weight: 'heavy', colors: ['champagne', 'pearl', 'midnight', 'sage', 'graphite'], tint: same },
  { id: 'veil', mute: true, name: 'Veil', line: 'Thin sheets of light that bend and overlap.', load: () => import('./pieces/veil.js'), make: 'createVeil', fit: [0.8, 0.5, 0.5], ground: 'clear', weight: 'light', colors: roleNames, tint: roles },
  { id: 'mercury', name: 'Mercury', line: 'Liquid metal, always closing over itself.', load: () => import('./pieces/mercury.js'), make: 'createMercury', fit: [0.84, 0.5, 0.5], ground: 'clear', weight: 'medium', colors: ['silver', 'gold', 'dark'], tint: same },
  { id: 'velvet', name: 'Velvet', line: 'Short, soft fibres, bent by a wind you never see.', load: () => import('./pieces/velvet.js'), make: 'createVelvet', fit: [0.92, 0.5, 0.5], ground: 'clear', weight: 'medium',
    colors: ['sapphire', 'burgundy', 'emerald', 'plum', 'bronze', 'graphite', 'rose', 'ivory', 'moss', 'peacock', 'dusk', 'copper', 'orchid'], tint: same },
  { id: 'chroma', name: 'Chroma', line: 'Coloured films of light, seen through one another.', load: () => import('./pieces/chroma.js'), make: 'createChroma', fit: [0.96, 0.5, 0.5], ground: 'black', weight: 'light', colors: ['dusk', 'lagoon', 'ember', 'pearl'],
    tint: (h) => [shade(h, { l: 0.2, c: 0.7 }), shade(h, { l: 0.48 }), shade(h, { l: 0.7, turn: 12 }), shade(h, { l: 0.8, turn: 45 }), shade(h, { l: 0.96, c: 0.25 })] },
  { id: 'silt', name: 'Silt', line: 'Fine grains, held in the air by sound.', load: () => import('./pieces/silt.js'), make: 'createSilt', fit: [0.86, 0.5, 0.49], ground: 'black', weight: 'heavy', colors: ['champagne', 'silver', 'rose', 'jade', 'cobalt'],
    tint: (h) => [shade(h, { l: 0.74 }), shade(h, { l: 0.8, c: 0.4 }), shade(h, { l: 0.96, c: 0.2 })] },
  { id: 'ink', name: 'Ink', line: 'Ink curling through clear water.', load: () => import('./pieces/ink.js'), make: 'createInk', fit: [0.91, 0.5, 0.5], ground: 'black', weight: 'heavy', colors: ['indigo', 'sumi', 'crimson', 'emerald', 'violet', 'sepia'], tint: same },
  { id: 'face', name: 'Face', line: 'A pixel person who listens, thinks and talks.', load: () => import('./pieces/face.js'), make: 'createHead', fit: [1, 0.5, 0.5], ground: 'clear', weight: 'light', face: true, colors: ['Amara', 'Tomas', 'Mina', 'Harjit', 'Leila', 'Kofi', 'Robin', 'Rosa'], tint: (h) => ({ shirt: h }) },
  { id: 'ferro', name: 'Ferro', line: 'A black liquid drop that rises to a passing magnet.', load: () => import('./pieces/ferro.js'), make: 'createFerro', fit: [0.8, 0.5, 0.55], ground: 'black', weight: 'heavy', colors: ['ink', 'cobalt', 'oxblood', 'emerald', 'violet', 'gold'], tint: same },
  { id: 'prism', mute: true, name: 'Prism', line: 'One point of light, bent into bright curves.', load: () => import('./pieces/prism.js'), make: 'createPrism', fit: [0.73, 0.5, 0.5], ground: 'clear', weight: 'light', colors: ['cobalt', 'dusk', 'lagoon', 'orchid', 'ember', 'solar', 'mono'], tint: roles },
  { id: 'sand', name: 'Sand', line: 'Loose grains that settle into patterns.', load: () => import('./pieces/sand.js'), make: 'createSand', fit: [0.91, 0.5, 0.5], ground: 'black', weight: 'heavy', colors: ['quartz', 'dune', 'rose', 'slate', 'volcanic'], tint: same },
  { id: 'nimbus', mute: true, name: 'Nimbus', line: 'Mist drifting over deep colour.', load: () => import('./pieces/nimbus.js'), make: 'createNimbus', fit: [0.79, 0.5, 0.5], ground: 'clear', weight: 'light', colors: ['sky', 'dusk', 'lagoon', 'orchid', 'ember', 'solar', 'mono'], tint: roles },
  { id: 'film', name: 'Film', line: 'A soap bubble, with colours that slide over its skin.', load: () => import('./pieces/film.js'), make: 'createFilm', fit: [0.87, 0.5, 0.5], ground: 'black', weight: 'heavy', colors: ['spectrum', 'champagne', 'silver', 'rose'] },
  { id: 'sun', name: 'Sun', line: 'A burning surface with flares.', load: () => import('./pieces/sun.js'), make: 'createSun', fit: [0.72, 0.5, 0.5], ground: 'black', weight: 'heavy', colors: ['natural', 'ember', 'white', 'blue'], tint: heat },
  { id: 'mist', name: 'Mist', line: 'Cold fog, lit from inside.', load: () => import('./pieces/mist.js'), make: 'createMist', fit: [0.86, 0.49, 0.51], ground: 'black', weight: 'heavy', colors: ['dusk', 'moon', 'ember', 'heather'],
    tint: (h) => ({ key: shade(h, { l: 0.9, c: 0.6 }), sky: shade(h, { l: 0.66, c: 0.9 }) }) },
  { id: 'shell', mute: true, name: 'Shell', line: 'A hollow form with light inside.', load: () => import('./pieces/shell.js'), make: 'createShell', fit: [0.76, 0.51, 0.52], ground: 'clear', weight: 'heavy', colors: ['moon', 'cobalt', 'dusk', 'lagoon', 'ember', 'solar', 'mono'], tint: roles },
  { id: 'fluid', name: 'Fluid', line: 'Clear liquid moving inside a glass ball.', load: () => import('./pieces/fluid.js'), make: 'createFluid', fit: [0.84, 0.5, 0.5], ground: 'clear', weight: 'heavy', colors: [] },
  { id: 'corona', name: 'Corona', line: 'The ring of light around an eclipse.', load: () => import('./pieces/corona.js'), make: 'createCorona', fit: [0.8, 0.5, 0.5], ground: 'black', weight: 'heavy', colors: ['natural', 'ember', 'white', 'blue'], tint: same },
];
