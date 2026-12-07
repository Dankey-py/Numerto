// Japanese vocabulary for each hex: shown big when a hex fires, and next to its name everywhere else,
// so players pick up the words as they play.
import type { Hex } from '../engine/types';

export interface Kanji {
  glyph: string; // written form
  kana: string; // reading in hiragana
  romaji: string;
  meaning: string;
}

export const HEX_KANJI: Record<Hex, Kanji> = {
  smoke: { glyph: '煙', kana: 'けむり', romaji: 'kemuri', meaning: 'smoke' },
  blind: { glyph: '目隠し', kana: 'めかくし', romaji: 'mekakushi', meaning: 'blindfold' },
  jam: { glyph: '封', kana: 'ふう', romaji: 'fū', meaning: 'seal' }
};

export const HEX_NAME: Record<Hex, string> = { smoke: 'Smoke', blind: 'Blindfold', jam: 'Jam' };
