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

/** For a box's change event: turns what was typed before the cursor into kana, and returns the new text. */
export function typedKana(box: HTMLInputElement | HTMLTextAreaElement, { data, inputType, isComposing }: InputEvent): string {
  // A Japanese keyboard does its own converting. Android's English one also "composes", but in plain letters.
  const japaneseKeyboard = isComposing && /[^ -~]/.test(data ?? '');
  if (!japaneseKeyboard && !inputType?.startsWith('delete')) {
    const at = box.selectionStart ?? box.value.length;
    const before = box.value.slice(0, at);
    const after = box.value.slice(at);
    const kana = romajiToKana(before, true);
    if (kana !== before) {
      box.value = kana + after;
      box.setSelectionRange(kana.length, kana.length); // otherwise the cursor jumps to the end
    }
  }
  return box.value;
}
