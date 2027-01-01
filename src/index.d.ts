export type OrbState = 'idle' | 'listening' | 'thinking' | 'speaking';
export type PieceId = 'filament' | 'water' | 'silk' | 'veil' | 'mercury' | 'velvet' | 'chroma' | 'silt' | 'ink' | 'face' | 'ferro' | 'prism' | 'sand' | 'nimbus' | 'film' | 'sun' | 'mist' | 'shell' | 'fluid' | 'corona';
export interface Levels { level: number; low?: number; mid?: number; high?: number }
export type VoiceSource = 'microphone' | MediaStream | HTMLMediaElement | AudioNode | (() => number | Levels | null) | { read(seconds: number): number | Levels | null };
export interface Piece {
  id: PieceId; name: string; line: string;
  /** Named colours. Empty when the piece has one look only. */
  colors: string[];
  /** Present when the piece also takes any hex colour. */
  tint?: (hex: string) => unknown;
  /** 'clear' pieces are see-through. 'black' ones are drawn on black and blend into dark pages. */
  ground: 'clear' | 'black';
  /** How hard it works the graphics chip. */
  weight: 'light' | 'medium' | 'heavy';
}
export interface OrbOptions {
  piece?: PieceId; state?: OrbState;
  /** A name from the piece's `colors`, or one hex colour such as your brand colour. */
  color?: string | object;
  theme?: 'dark' | 'light'; quality?: 'low' | 'medium' | 'high';
  voice?: VoiceSource;
  /** Read out by screen readers. Without it the orb is treated as decoration. */
  label?: string;
  onError?: (error: Error) => void;
}
export interface Orb {
  readonly element: HTMLDivElement; readonly canvas: HTMLCanvasElement | null; readonly piece: PieceId; readonly state: OrbState; readonly error: Error | null;
  /** Resolves when the piece has started. */
  ready: Promise<void>;
  setState(state: OrbState): Orb; setColor(color?: string | object): Orb; setVoice(source: VoiceSource | null): Promise<Orb>; setLevel(level: number | Levels | null): Orb;
  setPaused(paused: boolean): Orb; setTheme(theme: 'dark' | 'light'): Orb; setPiece(piece: PieceId, color?: string | object): Orb; pulse(strength?: number): Orb; destroy(): void;
}
export const STATES: OrbState[];
export const PIECES: Piece[];
export function createOrb(target: Element | string, options?: OrbOptions): Orb;
export function openVoice(source: VoiceSource): Promise<{ read(seconds: number): Levels | null; stop?(): void }>;
export function audioContext(): AudioContext;
