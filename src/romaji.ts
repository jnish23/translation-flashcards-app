import { toKana } from 'wanakana';

/**
 * Romaji to hiragana. `typing` keeps an unfinished last syllable ("ky", or an "n" that may become "na").
 * Japanese text and words in capitals (LINE) are left alone.
 */
export function romajiToKana(text: string, typing = false): string {
  return text
    .replace(/([ぁ-ヿ])-/g, '$1ー')
    .replace(/[A-Z]{2,}|(ん?)([A-Z]?[a-z][a-z'-]*)/g, (match, n: string, word: string | undefined, at: number) => {
      if (!word) return match;
      const unfinished = typing && at + match.length === text.length;
      let romaji = (n && /^n/i.test(word) ? `n${word}` : word).toLowerCase() // the ん came from an "n" typed just before
        .replace(/tch/g, 'cch') // matcha
        .replace(/m(?=[bp])/g, 'n') // shimbun
        .replace(/n{2,}(?=[^aiueoyn'])/g, 'n'); // "honnwo", the Japanese keyboard habit
      if (!unfinished) romaji = romaji.replace(/n+$/, 'n');
      romaji = romaji.replace(/n{2,}/g, "n'n"); // konnichiwa: WanaKana alone would give こんいちわ
      return (n && !/^n/i.test(word) ? n : '') + toKana(romaji, { IMEMode: unfinished });
    });
}
