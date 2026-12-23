import type { Collection } from './backup.js';
import { hiragana } from './grading.js';
import { attemptedToday, knownIds, NEW_PER_DAY } from './schedule.js';
import { ACCEPT, KANJI, MEANINGS, PARTS, USES, WORDS } from './stories.js';
import type { Item } from './types.js';
import { findWords, type Word } from './words.js';

export interface Dictionary {
  words: Map<string, Word[]>; // by first kanji
  kanji: Record<string, [meaning: string, readings: string, grade: number, rank: number]>;
  parts: Record<string, string>;
  meanings: Record<string, string>; // more of them, by kanji or word id, to accept when typed
}

/** Large, so it is only loaded when the kanji section is opened. */
export async function loadDictionary(): Promise<Dictionary> {
  const [words, kanji, parts, meanings] = await Promise.all([import('./data/words.json'), import('./data/kanji.json'), import('./data/parts.json'), import('./data/meanings.json')]);
  return dictionary(words.default as Word[], kanji.default as unknown as Dictionary['kanji'], parts.default, meanings.default);
}

export function dictionary(list: Word[], kanji: Dictionary['kanji'], parts: Dictionary['parts'], meanings: Dictionary['meanings'] = {}): Dictionary {
  const words = new Map<string, Word[]>();
  const firstKanji = new Map<string, string>();
  for (const [id, text, ...rest] of list) {
    // One dictionary entry can hold spellings with different kanji, like 開く and 空く. They need a card each.
    if (!firstKanji.has(id)) firstKanji.set(id, text[0]);
    const word: Word = [firstKanji.get(id) === text[0] ? id : `${id}-${text}`, text, ...rest];
    const same = words.get(word[1][0]);
    if (same) same.push(word); else words.set(word[1][0], [word]);
  }
  return { words, kanji, parts, meanings };
}

/** Something to learn. The item is what will be saved once it is started. */
export interface Subject {
  item: Item;
  needs: string[]; // subject ids to know first
  from?: Item; // the phrase it was found in
  also: string[]; // other readings to accept
  means: string[]; // meanings to accept, besides the one shown
  uses: Item[]; // a radical: kanji built with it. A kanji: words that use it.
}

const isStarter = (c: Item) => c.source === 'starter' && !c.pattern;

/**
 * The teaching order. Kanji in the learner's own phrases and drills come first, then the starter set, then the other
 * everyday ones in stories.ts. Within each group, the
 * most useful for the effort: how often it is needed, divided by how many radicals it is built from. Each kanji comes
 * after its radicals, and each word as soon as all its kanji have been taught. The reasons are in PROGRESS.md.
 */
export function subjectsFrom(cards: Item[], dict: Dictionary): Subject[] {
  const kanjiOf = (text: string) => [...new Set(text)].filter((c) => dict.kanji[c]);
  const words = new Map<string, { word: Word; from?: Item }>();
  const inPhrases = new Map<string, number>();
  const mine = new Set<string>(); // from phrases the learner chose, not the starter set
  for (const from of cards.filter((c) => c.kanji).sort((a, b) => Number(isStarter(a)) - Number(isStarter(b)) || a.created_at.localeCompare(b.created_at))) {
    for (const word of findWords(from.kanji, from.reading, dict.words)) {
      if (!words.has(word[0])) words.set(word[0], { word, from });
      for (const k of kanjiOf(word[1])) {
        inPhrases.set(k, (inPhrases.get(k) ?? 0) + 1);
        if (!isStarter(from)) mine.add(k);
      }
    }
  }

  const partsOf = (k: string) => {
    const parts = (KANJI[k]?.[0] ?? dict.parts[k] ?? '').split(' ').filter(Boolean);
    return parts.every((p) => PARTS[p] || KANJI[p] || dict.kanji[p]) ? parts : []; // an unnamed part would only confuse
  };
  const useful = (k: string) => {
    const [, , grade, rank] = dict.kanji[k];
    // The frequency list comes from newspapers, so the early school grades correct it towards daily life.
    return ((inPhrases.get(k) ?? 0) + 200 / (rank + 100) + Math.max(0, 4 - grade)) / Math.max(1, partsOf(k).length);
  };
  const teach = [...new Set([...inPhrases.keys(), ...Object.keys(KANJI)])]
    .sort((a, b) => Number(mine.has(b)) - Number(mine.has(a)) || Number(inPhrases.has(b)) - Number(inPhrases.has(a)) || useful(b) - useful(a));

  for (const [k, list] of Object.entries(USES)) {
    for (const use of list.split(' ')) {
      const [text, reading] = use.split(':');
      const word = dict.words.get(text[0])?.find((w) => w[1] === text && (!reading || w[2] === reading));
      if (!word) throw new Error(`${k}: no word ${use}`);
      if (!words.has(word[0])) words.set(word[0], { word });
    }
  }
  const waiting = new Map<string, { word: Word; from?: Item }[]>();
  for (const entry of words.values()) for (const k of kanjiOf(entry.word[1])) waiting.set(k, [...(waiting.get(k) ?? []), entry]);

  const subjects = new Map<string, Subject>();
  function add(kind: NonNullable<Item['kind']>, key: string, fields: Pick<Item, 'kanji' | 'reading' | 'prompt' | 'nuance'>, rest: Partial<Subject> = {}) {
    const id = `${kind}-${key}`;
    if (subjects.has(id)) return;
    const now = new Date().toISOString();
    subjects.set(id, {
      needs: [], also: [], uses: [], ...rest, means: [fields.prompt, ACCEPT[fields.kanji] ?? '', ...rest.means ?? []],
      item: { id, kind, ...fields, context: '', romaji: '', register: '', audience: null, source: 'starter', source_model: null, pattern: null, verified_by: null, verified_at: null, created_at: now, updated_at: new Date(0).toISOString(), deleted: false }, // so a name or story changed on any device is newer
    });
  }

  const kanjiMeans = (k: string) => [dict.kanji[k]?.[0] ?? '', dict.meanings[k] ?? ''];
  for (const k of teach) {
    const parts = partsOf(k);
    for (const p of parts) add('part', p, { kanji: p, reading: '', prompt: PARTS[p]?.[0] ?? KANJI[p]?.[1] ?? dict.kanji[p][0], nuance: PARTS[p]?.[1] ?? KANJI[p]?.[2] ?? '' }, { means: kanjiMeans(p) });
    add('kanji', k, { kanji: k, reading: dict.kanji[k][1], prompt: KANJI[k]?.[1] ?? dict.kanji[k][0], nuance: KANJI[k]?.[2] ?? '' }, { needs: parts.map((p) => `part-${p}`), means: kanjiMeans(k) });
    const kanji = subjects.get(`kanji-${k}`)!;
    for (const p of parts) subjects.get(`part-${p}`)!.uses.push(kanji.item);
    for (const { word: [id, text, reading, meaning, , also], from } of waiting.get(k) ?? []) {
      const needs = kanjiOf(text).map((c) => `kanji-${c}`);
      if (!needs.every((n) => subjects.has(n))) continue; // it comes with the last of its kanji
      const built = needs.map((n) => subjects.get(n)!.item);
      const story = WORDS[text] ?? (built.length === 1 ? built[0].nuance : built.map((i) => `${i.kanji} (${i.prompt})`).join(' + '));
      add('word', id, { kanji: text, reading, prompt: MEANINGS[text] ?? meaning, nuance: story }, { needs, from, also: also?.split('、') ?? [], means: [meaning, dict.meanings[id.split('-')[0]] ?? ''] });
      for (const n of needs) subjects.get(n)!.uses.push(subjects.get(`word-${id}`)!.item);
    }
  }
  return [...subjects.values()];
}

/** A kanji has several readings, so any one of them counts. A word has its own. */
export function readingFits(typed: string, item: Item, also: string[] = []): boolean {
  const readings = item.kind === 'kanji' ? item.reading.split('、').flatMap((r) => [r.split('.')[0], r.replace('.', '')]) : [item.reading, ...also];
  return readings.some((r) => hiragana(r) === hiragana(typed));
}

export type Fit = 'right' | 'close' | 'wrong';

/** Bare words, so that "To put in!" is "put in", "arrive" is "arrive at", and "friends" is "friend". */
const bare = (s: string) => s.normalize('NFKC').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().replace(/^((to|be|a|an|the) )+(?=.)/, '').replace(/ (at|of|to|with)$/, '').replace(/(?<=[a-z]{3})s$/, '');

/** Every way to type a list of meanings. What is in brackets may be left out: "(public) park". */
function waysToSay(meanings: string): string[] {
  const short = meanings.replace(/\([^()]*(\([^()]*\)[^()]*)*\)/g, ' ');
  return [...meanings.split(';'), ...short.split(';'), ...short.split(/[;,]/)].map(bare).filter(Boolean);
}

/** How many letters to add, drop, change or swap with the one beside it. */
function slips(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => i || j));
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + Number(a[i - 1] !== b[j - 1]));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}

/** Checks a typed meaning. "close" is probably a slip of the finger, like stream or stem for steam. */
export function meaningFits(typed: string, means: string[]): Fit {
  const said = waysToSay(typed);
  const ways = means.flatMap(waysToSay);
  if (said.some((s) => ways.includes(s))) return 'right';
  if (!said.length || /[\u3040-\u30ff]/.test(typed)) return 'close'; // the Japanese keyboard was still on
  const allowed = (way: string) => (way.length < 3 ? 0 : way.length < 6 ? 1 : 2);
  return said.some((s) => ways.some((way) => slips(s, way) <= allowed(way))) ? 'close' : 'wrong';
}

/** What to teach next: a few a day, only when its parts are known, and nothing while reviews are waiting. */
export function nextLessons(subjects: Subject[], { schedules, attempts }: Pick<Collection, 'schedules' | 'attempts'>, now = new Date(), extra = 0): Subject[] {
  const today = attemptedToday(attempts, now);
  if (schedules.some((s) => s.last_review && new Date(s.due_date) <= now && !today.has(s.item_id))) return [];
  const known = knownIds(schedules);
  const started = new Set(schedules.map((s) => s.item_id));
  const waiting = schedules.filter((s) => !s.last_review).length;
  const learnedToday = attempts.filter((a) => a.was_new && a.scheduled && new Date(a.at).toDateString() === now.toDateString()).length;
  // Someone who knows the kanji 日 also knows the radical 日.
  const has = (id: string) => known.has(id) || known.has(id.replace('part-', 'kanji-'));
  // Radicals are only worth learning for a kanji still to come.
  const wanted = new Set(subjects.filter((s) => !started.has(s.item.id)).flatMap((s) => s.needs));
  return subjects
    .filter(({ item, needs }) => !started.has(item.id) && !(item.kind === 'part' && (has(item.id) || !wanted.has(item.id))) && needs.every(has))
    .slice(0, Math.max(0, NEW_PER_DAY + extra - waiting - learnedToday));
}
