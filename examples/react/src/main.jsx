import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { PIECES, STATES } from 'forma-orbs';
import { Orb } from 'forma-orbs/react';

function App() {
  const [state, setState] = useState('idle'), [piece, setPiece] = useState('filament'), [mic, setMic] = useState(false);
  return (
    <main>
      <Orb piece={piece} state={state} voice={mic ? 'microphone' : undefined} size={320} onError={(e) => console.warn(e.message)} />
      <div>{STATES.map((s) => <button key={s} aria-pressed={s === state} onClick={() => setState(s)}>{s}</button>)}</div>
      <div>
        <select value={piece} onChange={(e) => setPiece(e.target.value)} aria-label="Orb">{PIECES.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        <button aria-pressed={mic} onClick={() => { setMic(!mic); setState('listening'); }}>Use my microphone</button>
      </div>
    </main>
  );
}
createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>);
