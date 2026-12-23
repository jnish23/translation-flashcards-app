import type { Collection } from './backup.js';
import { attemptedToday, NEW_PER_DAY, newSchedule } from './schedule.js';
import { KANJI, MEANINGS, PARTS, WORDS } from './stories.js';
import type { Item, Schedule } from './types.js';
import { findWords, type Word } from './words.js';

export interface Dictionary {
  words: Map<string, Word[]>; // by first kanji
  kanji: Record<string, string[]>; // meaning, readings
  parts: Record<string, string>;
}

/** Large, so it is only loaded when the kanji section is opened. */
export async function loadDictionary(): Promise<Dictionary> {
  const [words, kanji, parts] = await Promise.all([import('./data/words.json'), import('./data/kanji.json'), import('./data/parts.json')]);
  return dictionary(words.default as Word[], kanji.default, parts.default);
}

export function dictionary(list: Word[], kanji: Dictionary['kanji'], parts: Dictionary['parts']): Dictionary {
  const words = new Map<string, Word[]>();
  for (const word of list) words.set(word[1][0], [...(words.get(word[1][0]) ?? []), word]);
  return { words, kanji, parts };
}

/** Something to learn. The item is what will be saved once it is started. */
export interface Subject {
  item: Item;
  needs: string[]; // subject ids to know first
  from: Item; // the card it was found in
}

/** Every word in the cards, each after its kanji, and each kanji after its parts. The learner's own cards come first. */
export function subjectsFrom(cards: Item[], dict: Dictionary): Subject[] {
  const ordered = cards.filter((c) => c.kanji)
    .sort((a, b) => Number(a.source === 'starter' && !a.pattern) - Number(b.source === 'starter' && !b.pattern) || a.created_at.localeCompare(b.created_at));
  const found = ordered.map((from) => ({ from, words: findWords(from.kanji, from.reading, dict.words) }));
  const kanjiOf = (text: string) => [...text].filter((c) => dict.kanji[c]);
  const wanted = new Set(found.flatMap((f) => f.words.flatMap((w) => kanjiOf(w[1]))));

  const subjects: Subject[] = [];
  const seen = new Set<string>();
  function add(from: Item, kind: NonNullable<Item['kind']>, key: string, kanji: string, reading: string, prompt: string, nuance: string, needs: () => string[]): string {
    const id = `${kind}-${key}`;
    if (seen.has(id)) return id;
    seen.add(id);
    const first = needs(); // adds them, so they come earlier in the list
    const now = new Date().toISOString();
    subjects.push({
      from, needs: first,
      item: { id, kind, kanji, reading, prompt, nuance, context: '', romaji: '', register: '', audience: null, source: 'starter', source_model: null, pattern: null, verified_by: null, verified_at: null, created_at: now, updated_at: now, deleted: false },
    });
    return id;
  }

  function addKanji(from: Item, k: string): string {
    const parts = (KANJI[k]?.[0] ?? dict.parts[k] ?? '').split(' ').filter(Boolean);
    const named = parts.every((p) => PARTS[p] || KANJI[p] || dict.kanji[p]); // a part nobody has named would only confuse
    return add(from, 'kanji', k, k, dict.kanji[k][1], KANJI[k]?.[1] ?? dict.kanji[k][0], KANJI[k]?.[2] ?? '',
      () => (named ? parts.map((p) => (wanted.has(p) ? addKanji(from, p) : addPart(from, p))) : []));
  }
  const addPart = (from: Item, p: string) => add(from, 'part', p, p, '', PARTS[p]?.[0] ?? KANJI[p]?.[1] ?? dict.kanji[p][0], PARTS[p]?.[1] ?? KANJI[p]?.[2] ?? '', () => []);

  for (const { from, words } of found) {
    for (const [id, text, reading, meaning] of words) {
      const kanji = kanjiOf(text);
      const story = WORDS[text] ?? (kanji.length === 1 ? KANJI[kanji[0]]?.[2] ?? '' : '');
      add(from, 'word', id, text, reading, MEANINGS[text] ?? meaning, story, () => kanji.map((k) => addKanji(from, k)));
    }
  }
  return subjects;
}

const KNOWN = 3; // days of FSRS stability: reached by remembering it again on a later day

export function knownIds(schedules: Schedule[]): Set<string> {
  return new Set(schedules.filter((s) => (s.stability ?? 0) >= KNOWN).map((s) => s.item_id));
}

/** What to teach next: a few a day, only when its parts are known, and nothing while reviews are waiting. */
export function nextLessons(subjects: Subject[], { schedules, attempts }: Pick<Collection, 'schedules' | 'attempts'>, now = new Date()): Subject[] {
  const today = attemptedToday(attempts, now);
  if (schedules.some((s) => s.last_review && new Date(s.due_date) <= now && !today.has(s.item_id))) return [];
  const known = knownIds(schedules);
  const started = new Set(schedules.map((s) => s.item_id));
  const waiting = schedules.filter((s) => !s.last_review).length;
  const learnedToday = attempts.filter((a) => a.was_new && a.scheduled && new Date(a.at).toDateString() === now.toDateString()).length;
  // Someone who knows the kanji 日 also knows the part 日.
  const has = (id: string) => known.has(id) || known.has(id.replace('part-', 'kanji-'));
  // Parts are only worth learning for a kanji still to come.
  const wanted = new Set(subjects.filter((s) => !started.has(s.item.id)).flatMap((s) => s.needs));
  return subjects
    .filter(({ item, needs }) => !started.has(item.id) && !(item.kind === 'part' && (has(item.id) || !wanted.has(item.id))) && needs.every(has))
    .slice(0, Math.max(0, NEW_PER_DAY - waiting - learnedToday));
}

/** For something already known: no lesson, one check in a month. */
export function knownSchedule(item_id: string, now = new Date()): Schedule {
  const due = new Date(now);
  due.setHours(0, 0, 0, 0);
  due.setDate(due.getDate() + 30);
  return { ...newSchedule(item_id, 'recognition', now.toISOString()), id: item_id, stability: 30, difficulty: 5, last_review: now.toISOString(), reviews: 1, due_date: due.toISOString() };
}
