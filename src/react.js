'use client';
// <Orb piece="filament" state="speaking" color="#7c5cff" voice={audio} size={240} />
import { createElement, useEffect, useImperativeHandle, useRef } from 'react';
import { createOrb } from './index.js';

export function Orb({ piece = 'filament', state = 'idle', color, theme = 'dark', quality = 'high', voice, level, paused = false, size, label, onError, orbRef, style, ...rest }) {
  const host = useRef(null), orb = useRef(null), first = useRef(true), err = useRef(onError); err.current = onError;
  useEffect(() => {
    orb.current = createOrb(host.current, { piece, state, color, theme, quality, label, onError: (e) => err.current?.(e) }); first.current = true;
    return () => { orb.current.destroy(); orb.current = null; };
  }, [quality, label]);
  useEffect(() => { if (!first.current) orb.current?.setPiece(piece, color); }, [piece]);
  useEffect(() => { if (!first.current) orb.current?.setColor(color); first.current = false; }, [typeof color === 'object' ? JSON.stringify(color) : color]);
  useEffect(() => { orb.current?.setState(state); }, [state]);
  useEffect(() => { orb.current?.setTheme(theme); }, [theme]);
  useEffect(() => { orb.current?.setPaused(paused); }, [paused, quality, label]);
  useEffect(() => { if (level === undefined) orb.current?.setVoice(voice ?? null).catch((e) => { err.current ? err.current(e) : console.warn('forma-orbs:', e.message); }); }, [voice, level === undefined, quality, label]);
  useEffect(() => { if (level !== undefined) orb.current?.setLevel(level); }, [level, quality, label]);
  useImperativeHandle(orbRef, () => orb.current, [quality, label]);
  return createElement('div', { ref: host, ...rest, style: { width: size ?? '100%', ...style } });
}
export default Orb;
