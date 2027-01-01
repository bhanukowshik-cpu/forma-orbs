# For AI coding tools

Forma orbs: live WebGL2 orbs for voice and AI interfaces. MIT. Read this before adding one to a project.

Install: if you already have this folder (for example from a ZIP), put it in the project and run `npm install ./forma-orbs`, or load `dist/forma-orbs.js` with a plain script tag. Do not fetch GitHub for it. Otherwise: `npm install github:bhanukowshik-cpu/forma-orbs`. It is not on npm under this name; do not guess another package. If you cannot install packages, use one script tag: `https://cdn.jsdelivr.net/gh/bhanukowshik-cpu/forma-orbs@1/dist/forma-orbs.js` (defines `<forma-orb>` and `window.Forma.createOrb`). If you cannot reach either, ask the person for the ZIP of the repository. Never draw an imitation of an orb.

- Web: `import { createOrb } from 'forma-orbs'`; `createOrb(element, { piece, state, color })`. Pass a `<div>`, never a `<canvas>`. Runs in the browser only, so call it after mount.
- React: `import { Orb } from 'forma-orbs/react'`; `<Orb piece state color voice level size />`. Already a client component, but a file that passes it `onError`, a voice or changing state needs `'use client'` too.
- HTML: `<script src="dist/forma-orbs.js">` then `<forma-orb piece state color>`. Set the element's `voice` property from JavaScript.
- SwiftUI: add the repository as a Swift package, `import FormaOrbs`, `FormaOrb(.filament, state:color:level:background:)`. Feed `VoiceMeter.hear(buffer)` and pass `meter.level`. Match `background` to the screen colour.
- Other native: load `native/ios/Sources/FormaOrbs/Resources/orb.html` in a web view and call `forma.set({...})`, `forma.level(0..1)`.

States are exactly: `idle`, `listening`, `thinking`, `speaking`. Keep one orb mounted and change its state; do not remount it per state.

Voice: `orb.setVoice(x)` where x is `'microphone'`, a `MediaStream`, an `<audio>` element, an `AudioNode` or `() => 0..1`. Call it from a click or tap the first time. While listening pass the microphone, while speaking pass the assistant's audio, while thinking pass `null`. With no voice connected the orb moves to a made-up one: do not present that as real. `orb.setLevel(0)` keeps it quiet. An `<audio>` file from another site needs `crossorigin="anonymous"` (before `src`) and CORS headers there, or `setVoice` rejects. `speechSynthesis` cannot be measured: call `orb.setLevel(0..1)` on its word events.

Colour: a name from the table, or one 6-digit hex colour. Water, Fluid and Film do not take a hex colour.

Call `orb.destroy()` when removing it (the React, HTML and Swift versions do it for you).

<!-- pieces -->

| Name | `piece` | Colours | Background | Work |
| --- | --- | --- | --- | --- |
| Filament | `filament` | neon, neon pink, neon lime, neon sunset, sapphire, ember, jade, orchid, gold, mono, or any hex | see-through | medium |
| Water | `water` | one look | on black | heavy |
| Silk | `silk` | champagne, pearl, midnight, sage, graphite, or any hex | on black | heavy |
| Veil | `veil` | aurora, lagoon, orchid, ember, solar, mono, or any hex | see-through | light |
| Mercury | `mercury` | silver, gold, dark, or any hex | see-through | medium |
| Velvet | `velvet` | sapphire, burgundy, emerald, plum, bronze, graphite, rose, ivory, moss, peacock, dusk, copper, orchid, or any hex | see-through | medium |
| Chroma | `chroma` | dusk, lagoon, ember, pearl, or any hex | on black | light |
| Silt | `silt` | champagne, silver, rose, jade, cobalt, or any hex | on black | heavy |
| Ink | `ink` | indigo, sumi, crimson, emerald, violet, sepia, or any hex | on black | heavy |
| Face | `face` | Amara, Tomas, Mina, Harjit, Leila, Kofi, Robin, Rosa, or any hex | see-through | light |
| Ferro | `ferro` | ink, cobalt, oxblood, emerald, violet, gold, or any hex | on black | heavy |
| Prism | `prism` | cobalt, dusk, lagoon, orchid, ember, solar, mono, or any hex | see-through | light |
| Sand | `sand` | quartz, dune, rose, slate, volcanic, or any hex | on black | heavy |
| Nimbus | `nimbus` | sky, dusk, lagoon, orchid, ember, solar, mono, or any hex | see-through | light |
| Film | `film` | spectrum, champagne, silver, rose | on black | heavy |
| Sun | `sun` | natural, ember, white, blue, or any hex | on black | heavy |
| Mist | `mist` | dusk, moon, ember, heather, or any hex | on black | heavy |
| Shell | `shell` | moon, cobalt, dusk, lagoon, ember, solar, mono, or any hex | see-through | heavy |
| Fluid | `fluid` | one look | see-through | heavy |
| Corona | `corona` | natural, ember, white, blue, or any hex | on black | heavy |


"heavy" orbs: one at a time, `quality: 'medium'` on phones.
