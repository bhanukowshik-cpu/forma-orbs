import type { HTMLAttributes, ReactElement, Ref } from 'react';
import type { Orb as OrbHandle, OrbOptions } from './index.js';
export interface OrbProps extends OrbOptions, Omit<HTMLAttributes<HTMLDivElement>, 'color' | 'onError'> {
  size?: number | string; paused?: boolean;
  /** Loudness you measure yourself, 0 to 1. Wins over `voice`. */
  level?: number;
  orbRef?: Ref<OrbHandle>;
}
export function Orb(props: OrbProps): ReactElement;
export default Orb;
