import type { Kanji } from './kanji';

export interface SlamItem {
  id: number;
  big: string;
  small?: string;
  tone?: 'blue' | 'red' | 'ink';
  ms?: number;
  kanji?: Kanji;
}

/** A skill ball picked up from the column: dragged, or tapped and waiting for a rival to be tapped. */
export interface Aim {
  slot: number;
  dragging: boolean;
}
