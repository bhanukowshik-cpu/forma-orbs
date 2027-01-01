# Forma orbs

Give your AI its own look. Live orbs for voice and AI apps: each one listens, thinks and speaks along with your product, and moves to the real voice.

## Start in one minute

Nothing to install. Paste this into a file called `orb.html` and open it:

```html
<!doctype html>
<body style="background: #000">
  <forma-orb piece="mercury" style="width: 280px"></forma-orb>
  <button>Talk to it</button>

  <script src="https://cdn.jsdelivr.net/gh/bhanukowshik-cpu/forma-orbs@1/dist/forma-orbs.js"></script>
  <script>
    const orb = document.querySelector('forma-orb');
    document.querySelector('button').onclick = () => {
      orb.setAttribute('state', 'listening');
      orb.voice = 'microphone';
    };
  </script>
</body>
```

That one file holds every orb (about 1.3 MB). In a real app, install the package instead, and only the orb you use is loaded.

## In your app

```bash
npm install github:bhanukowshik-cpu/forma-orbs
```

Have the folder already, from the ZIP? Put it in your project and run `npm install ./forma-orbs`.

```html
<div id="orb" style="width: 280px"></div>
<button id="talk">Talk to it</button>
```

```js
import { createOrb } from 'forma-orbs';

const orb = createOrb('#orb', { piece: 'mercury' });

document.querySelector('#talk').onclick = () => {
  orb.setState('listening');
  orb.setVoice('microphone');
};
```

The orb fills the width of its box, so give the box a width. Inside a flex row, a box with no width is 0 wide and you see nothing. Connect a voice inside a click: browsers keep sound asleep until then. The microphone also needs an https page or localhost, and people can say no: `orb.setVoice('microphone').catch(showMessage)`.

### React and Next.js

```jsx
'use client';
import { useState } from 'react';
import { Orb } from 'forma-orbs/react';

export default function Assistant({ yourAudio }) {
  const [state, setState] = useState('idle');
  const voice = { listening: 'microphone', speaking: yourAudio }[state];

  return (
    <>
      <Orb piece="mercury" state={state} voice={voice} size={280} />
      <button onClick={() => setState('listening')}>Talk to it</button>
    </>
  );
}
```

`yourAudio` is an `<audio>` element or a live call. To answer, set the state to `speaking` and play it. Add `onError` to hear about a blocked microphone or file. React also takes `level`, `paused`, `size` and `orbRef`.

### iPhone, iPad and Mac (SwiftUI)

In Xcode: File > Add Package Dependencies, and paste this repository's address.

```swift
import FormaOrbs

@StateObject var meter = VoiceMeter()

FormaOrb(.filament, state: .speaking, color: "#7C5CFF", level: meter.level)
    .frame(width: 280, height: 280)
```

Call `meter.start()`, then give it the sound you already have: `meter.hear(buffer)`. A whole working app is in [`examples/ios/Dusk`](examples/ios/Dusk): it hears you, thinks on the phone and answers out loud, with no keys and no server.

### Android, React Native, Flutter

There is no ready-made component for these yet. [`orb.html`](native/ios/Sources/FormaOrbs/Resources/orb.html) is the whole collection in one offline page. Load it in a web view, then call:

```js
forma.set({ piece: 'filament', state: 'speaking', color: '#7c5cff', background: '#000000' });
forma.level(0.6);      // 0 to 1, as often as you like
forma.paused(true);
```

It answers with `loaded`, `ready` and `error`, through `window.FormaAndroid.message(json)` or `window.ReactNativeWebView`.

## Connect your voice agent

`setVoice` takes whatever you already have:

| You have | Pass |
| --- | --- |
| The user's microphone | `'microphone'` |
| OpenAI Realtime, LiveKit, Vapi, Daily, any WebRTC call | the remote `MediaStream` |
| ElevenLabs, or any speech file | the `<audio>` element |
| Your own audio graph | an `AudioNode` |
| The browser's own voice (`speechSynthesis`) | nothing can measure it, so nudge the orb on each word: see [`aloud.js`](examples/chrome-extension/aloud.js) |
| Just a number | `() => volume`, or call `orb.setLevel(0.6)` |

The microphone, audio files and live streams are tested. The services in the table hand you one of those, but this kit has not been run against a live account of each.

Speech files on another site (a CDN, say) need `crossorigin="anonymous"` on the `<audio>` element, set before its `src`, and that site must send an `Access-Control-Allow-Origin` header. Without them the sound plays as normal, the orb stays calm, and `setVoice` rejects with a clear error (in React, through `onError`).

A typical turn:

```js
orb.setState('listening'); await orb.setVoice('microphone');
// the user stops talking
orb.setState('thinking');  await orb.setVoice(null);
// the answer arrives
orb.setState('speaking');  await orb.setVoice(audioElement);
audioElement.play();
audioElement.onended = () => orb.setState('idle');
```

With no voice connected, listening and speaking move to a made-up voice, so you can design before the sound works. `orb.setLevel(0)` keeps it quiet instead. Sound is only measured, on the device. Nothing is recorded or sent.

## The orbs

`color` takes one of the names, or one hex colour such as your brand colour.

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


"On black" means the orb is drawn on black. It blends into a dark page by itself. With `theme: 'light'` it sits in a round dark window, so it works there too. "See-through" orbs work on any background.

## Everything you can set

```js
createOrb(element, {
  piece: 'filament',
  state: 'idle',             // idle | listening | thinking | speaking
  color: '#7c5cff',
  theme: 'dark',             // dark | light
  quality: 'high',           // low | medium | high
  voice: audioElement,
  label: 'Assistant',        // for screen readers; leave out if the orb is decoration
  onError: (e) => {},
});
```

`orb.setState` `setColor` `setVoice` `setLevel` `setPiece` `setTheme` `setPaused` `destroy`, and `orb.ready`, a promise.

Each orb is also a plain file with no dependencies. To take just one: `import { createVeil } from 'forma-orbs/pieces/veil'`. It draws into a `<canvas>` you give it.

## Good to know

- **Delay.** An orb follows the sound about 0.03 seconds after the sound does, and your sound is not held up: the orb measures a copy. (Safari can't copy an `<audio>` element, so there the sound passes through the page's audio engine.)
- **Size.** Most add between 5 and 15 KB, on top of about 8 KB for the kit. Fluid adds 49 KB, Corona 141 KB and Silk 181 KB. Only the one you use is loaded.
- **Battery.** Orbs stop drawing when they are off screen or the tab is hidden. "Heavy" ones work the graphics chip hard: use one at a time, and try `quality: 'medium'` on phones.
- **Several at once.** Browsers allow about 16 live canvases on a page. For a long list, use pictures and start the orb you are looking at.
- **Starting up.** Most appear at once. Ink, Sand, Film and Mist take one to three seconds on a fast laptop the first time, and longer on a slow or busy one (Mist is the slowest). A soft round shape holds the place. Start them early, before you need them.
- **Less motion.** If someone has asked their device for less motion, the orb holds still and changes only with its state.
- **No WebGL2.** You get a still, round gradient in your colour and `onError` is called.
- **Strict security rules (CSP).** Silk, Water and Fluid do their sums on a second thread. Allow `worker-src blob:` for the smoothest motion. They still work without it.

## Example apps

Each one works, and each one is small enough to read in a few minutes.

| App | Where | What it shows |
| --- | --- | --- |
| iPhone app | [`examples/ios/Dusk`](examples/ios/Dusk) | Talk, and it answers out loud. Needs iOS 26 and an iPhone with Apple Intelligence. To try it anywhere else, add `-demo` to the launch arguments in Xcode: the replies are then written ones. |
| Call | [`examples/web/call.html`](examples/web/call.html) | The orb follows your microphone while you talk. |
| Toast | [`examples/web/toast.html`](examples/web/toast.html) | One small orb that shows what the AI is busy with. |
| Website chat | [`examples/web/chat.html`](examples/web/chat.html) | One orb that moves from the button into the chat. |
| Search bar | [`examples/web/search.html`](examples/web/search.html) | Ask, and the answer appears below. |
| Dictation | [`examples/web/dictation.html`](examples/web/dictation.html) | Talk instead of typing. |
| Meeting notes | [`examples/web/notes.html`](examples/web/notes.html) | Listens, then writes it up. |
| Loading screen | [`examples/web/loading.html`](examples/web/loading.html) | Something to watch while the AI works. |
| Tutor | [`examples/web/tutor.html`](examples/web/tutor.html) | The pixel face, teaching French. |
| Chrome extension | [`examples/chrome-extension`](examples/chrome-extension) | Reads any page aloud. |
| Windows and Mac app | [`examples/desktop`](examples/desktop) | Voice notes from a shortcut. |
| React | [`examples/react`](examples/react) | Every orb, state and the microphone. |

The web pages need a local server: run `npx serve` in this folder, then open `/examples/web/call.html`. The names and answers in them are made up; the comments show where your own AI goes.

Tested on Chrome, in Safari's engine on a Mac, and in the iPhone simulator. The Windows app builds, but has not been run on a Windows computer yet. If you try it there, please open an issue and say how it went.

## Changing an orb

`src/pieces` is generated from the working files of the Forma studio, but it is readable and yours to edit. Run `node test/pieces.mjs` to check every orb in every state (needs Chrome).

## Licence

MIT. Use it in anything, paid or free. Two orbs contain other people's MIT work, credited in [THIRD_PARTY.md](THIRD_PARTY.md); keep those notices if you ship them.

Made by [Bhanu Kowshik](https://bhanu.build).
