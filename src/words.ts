import { hiragana } from './grading.js';

export type Word = [id: string, text: string, reading: string, meaning: string, kind: string, also?: string];

const HAN = '[\\p{Script=Han}]';
const STARTS_HAN = new RegExp(`^${HAN}+`, 'u');
const isHan = (c: string | undefined) => !!c && STARTS_HAN.test(c);

// The kana that can follow the unchanging part of each kind of word: 読む → 読ま, 読み, 読ん…
const ROW: Record<string, string> = { う: 'わいうえおっ', く: 'かきくけこいっ', ぐ: 'がぎぐげごい', す: 'さしすせそ', つ: 'たちつてとっ', ぬ: 'なにぬねのん', ぶ: 'ばびぶべぼん', む: 'まみむめもん', る: 'らりるれろっ' };
const ICHIDAN = 'るてたなよまられすちとず';

/** The part of a word that stays the same, and what may come after it. Empty = nothing changes. */
function stem([, text, reading, , kind]: Word): { text: string; reading: string; next: string } {
  const cut = { text: text.slice(0, -1), reading: reading.slice(0, -1) };
  if (kind === '5') return { ...cut, next: ROW[text.at(-1)!] ?? '' };
  if (kind === '1') return { ...cut, next: isHan(text.at(-2)) ? ICHIDAN : '' }; // 食べ is clear by itself; 見 needs a check
  if (kind === 'i') return { ...cut, next: 'いくかけそさす' };
  if (kind === 'k') return { text: cut.text, reading: '', next: 'るてたなよまられいず' }; // 来る changes its sound too
  return { text, reading, next: '' };
}

/** How each run of kanji in the sentence is read, by lining the kana up. Null when they do not fit. */
function align(sentence: string, reading: string): { at: number; text: string; reading: string }[] | null {
  // Punctuation is kept as one mark, because it shows where 最近、寒い splits.
  const kana = (s: string) => hiragana(s.replace(/[\s\p{P}]+/gu, '1')).replace(/[^ぁ-ゖー]+/g, '、');
  const runs = [...sentence.matchAll(new RegExp(`${HAN}+`, 'gu'))];
  let last = 0;
  let pattern = '^';
  for (const run of runs) {
    pattern += `${kana(sentence.slice(last, run.index))}([ぁ-ゖー]+?)`;
    last = run.index + run[0].length;
  }
  const found = new RegExp(`${pattern}${kana(sentence.slice(last))}$`).exec(kana(reading));
  return found && runs.map((run, i) => ({ at: run.index, text: run[0], reading: found[i + 1] }));
}

/** Dictionary words in a sentence, longest first at each place, kept only when the sentence's own reading agrees. */
export function findWords(sentence: string, reading: string, byFirst: Map<string, Word[]>): Word[] {
  const found: Word[] = [];
  for (const run of align(sentence, reading) ?? []) {
    let from = 0;
    while (from < run.text.length) {
      const rest = sentence.slice(run.at + from);
      let best: Word | null = null;
      let bestStem = '';
      let bestLength = 0;
      for (const word of byFirst.get(run.text[from]) ?? []) {
        const s = stem(word);
        if (!rest.startsWith(s.text)) continue;
        const after = rest[s.text.length] ?? '';
        if (s.next && !s.next.includes(after)) continue;
        // On a tie the verb wins (遊びません is 遊ぶ, not the noun 遊び), then the longer stem (入れない is 入れる, not 入る).
        const length = s.text.length + (s.next ? 1 : 0);
        const verb = Number(!!word[4]) - Number(!!best?.[4]);
        if (length < bestLength || (best && length === bestLength && (verb || s.text.length - bestStem.length) <= 0)) continue;
        const head = STARTS_HAN.exec(s.text)![0];
        const tail = hiragana(s.text.slice(head.length));
        const sound = hiragana(s.reading);
        const mixed = /\p{Script=Han}/u.test(tail);
        const headSound = sound.slice(0, sound.length - tail.length);
        const whole = from === 0 && head.length === run.text.length;
        if (word[1].length === 1 && !whole) continue; // 中 is not a word in 田中
        const fits = word[4] === 'k' ? /^[きくこ]$/.test(run.reading)
          : mixed ? hiragana(reading).includes(sound)
          : whole ? headSound === run.reading
          : from === 0 ? run.reading.startsWith(headSound) : run.reading.endsWith(headSound) || run.reading.includes(headSound);
        if (fits) { best = word; bestStem = s.text; bestLength = length; }
      }
      if (best && !found.some((w) => w[0] === best[0])) found.push(best);
      from += best ? STARTS_HAN.exec(bestStem)![0].length : 1;
    }
  }
  return found;
}
