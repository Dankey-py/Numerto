import type { Kanji } from './kanji';

export interface SlamItem {
  id: number;
  big: string;
  small?: string;
  tone?: 'blue' | 'red' | 'ink';
  ms?: number;
  kanji?: Kanji;
}
