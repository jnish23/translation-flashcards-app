import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { heardItems } from '../src/heard';
import { freshItems, PATTERNS, patternItems } from '../src/patterns';
import { applyRating, knownIds, knownSchedule, newSchedule } from '../src/schedule';
import { starterItems } from '../src/starter';
import { KANJI, PARTS, USES } from '../src/stories';
import { dictionary, meaningFits, nextLessons, readingFits, subjectsFrom } from '../src/subjects';
import type { Attempt, Item, Schedule } from '../src/types';
import { findWords } from '../src/words';

const json = (name: string) => JSON.parse(readFileSync(new URL(`../src/data/${name}.json`, import.meta.url), 'utf8'));
const dict = dictionary(json('words'), json('kanji'), json('parts'), json('meanings'));
const card = (kanji: string, reading: string, fields: Partial<Item> = {}): Item => ({ ...starterItems()[0], id: kanji, source: 'ai', kanji, reading, ...fields });
const words = (kanji: string, reading: string) => findWords(kanji, reading, dict.words).map((w) => w[1]);

test('words are found in their conjugated forms, only when the reading agrees', () => {
  assert.deepEqual(words('最近、寒くなってきましたね。', 'さいきん、さむくなってきましたね。'), ['最近', '寒い']);
  assert.deepEqual(words('また遊びませんか？', 'またあそびませんか？'), ['遊ぶ']); // not the noun 遊び
  assert.deepEqual(words('来られる？', 'こられる？'), ['来る']);
  assert.deepEqual(words('手を入れないでね。', 'てをいれないでね。'), ['手', '入れる']); // not 入る
  assert.deepEqual(words('田中といいます。', 'たなかといいます。'), []); // a name, not 中
  assert.deepEqual(words('今日も', 'こんにちも'), []); // きょう does not fit
  assert.deepEqual(words('食べる', 'まったくちがう'), []); // a reading that does not match says nothing
});

const everything = [...starterItems(), ...heardItems(() => ''), ...freshItems(), ...PATTERNS.flatMap(patternItems)];

test('every built-in kanji has a story, every part a name, and nothing comes before what it needs', () => {
  const subjects = subjectsFrom(everything, dict);
  const place = new Map(subjects.map((s, i) => [s.item.id, i]));
  assert.ok(subjects.filter((s) => s.item.kind === 'word').length > 100);
  for (const { item, needs } of subjects) {
    assert.ok(item.prompt, item.id);
    if (item.kind !== 'word') assert.ok(item.nuance, `${item.id} has no story`);
    for (const id of needs) assert.ok(place.get(id)! < place.get(item.id)!, `${item.id} comes before ${id}`);
  }
  for (const [k, [parts]] of Object.entries(KANJI)) for (const p of parts.split(' ').filter(Boolean)) assert.ok(PARTS[p] || KANJI[p], `${k}: ${p}`);
});

test('the learner’s own cards come first', () => {
  const subjects = subjectsFrom([...starterItems(), card('猫がいる', 'ねこがいる')], dict);
  assert.equal(subjects.find((s) => s.item.kind === 'word')!.item.kanji, '猫');
});

const now = new Date(2026, 11, 22, 9);
const later = (days: number) => new Date(2026, 11, 22 + days, 9);
const subjects = subjectsFrom([card('待つ', 'まつ')], dict).slice(0, 4); // 彳 and 寺, then 待, then 待つ
const ids = (list: { item: Item }[]) => list.map((s) => s.item.id);
const start = (id: string, at: Date): Schedule => ({ ...newSchedule(id, 'recognition', at.toISOString()), id });

test('parts unlock a kanji, and the kanji its word, once remembered on a later day', () => {
  const none = { schedules: [], attempts: [] };
  assert.deepEqual(ids(nextLessons(subjects, none, now)), ['part-彳', 'part-寺']);
  const once = ['part-彳', 'part-寺'].map((id) => applyRating(start(id, now), 'good', now));
  assert.deepEqual(nextLessons(subjects, { schedules: once, attempts: [] }, now), []); // one good answer is not enough
  const day = new Date(once[0].due_date);
  day.setHours(9);
  assert.deepEqual(nextLessons(subjects, { schedules: once, attempts: [] }, day), []); // reviews come first
  const twice = once.map((s) => applyRating(s, 'good', day));
  assert.deepEqual(ids(nextLessons(subjects, { schedules: twice, attempts: [] }, day)), ['kanji-待']);
  assert.deepEqual(ids(nextLessons(subjects, { schedules: [...twice, knownSchedule('kanji-待', day)], attempts: [] }, day)).at(0), subjects.at(-1)!.item.id);
});

test('a kanji marked as known skips its parts, and is checked in a month', () => {
  const s = knownSchedule('kanji-待', 'recognition', now);
  assert.ok(knownIds([s]).has('kanji-待'));
  assert.deepEqual(ids(nextLessons(subjects, { schedules: [s], attempts: [] }, now)), [subjects.at(-1)!.item.id]);
  assert.deepEqual(nextLessons(subjects, { schedules: [s], attempts: [] }, later(31)), []); // due by then, so reviews first
});

test('typed readings: any one for a kanji, its own for a word, and other dictionary readings', () => {
  const all = subjectsFrom(everything, dict);
  const fits = (id: string, typed: string) => { const { item, also } = all.find((x) => x.item.kanji === id && x.item.kind === (id.length > 1 ? 'word' : 'kanji'))!; return readingFits(typed, item, also); };
  for (const r of ['しょく', 'ショク', 'た', 'たべる']) assert.ok(fits('食', r), r);
  assert.ok(!fits('食', 'のむ'));
  assert.ok(fits('食べる', 'たべる') && !fits('食べる', 'た') && !fits('食べる', ''));
  assert.ok(fits('明日', 'あした') && fits('明日', 'あす') && !fits('明日', 'きょう'));
});

test('typed meanings: other wordings are right, a slip gets another chance, another word is wrong', () => {
  const all = subjectsFrom(everything, dict);
  const fit = (text: string, kind: string, typed: string) => meaningFits(typed, all.find((x) => x.item.kanji === text && x.item.kind === kind)!.means);
  for (const typed of ['steam', ' Steam!', 'the steam']) assert.equal(fit('气', 'part', typed), 'right', typed);
  for (const typed of ['stream', 'stem', 'staem', 'すてあm', 'きりょう']) assert.equal(fit('气', 'part', typed), 'close', typed);
  for (const typed of ['water', 'person', 'air']) assert.equal(fit('气', 'part', typed), 'wrong', typed);
  for (const [text, typed] of [['肉', 'meat'], ['入れる', 'put in'], ['公園', 'park'], ['公園', 'public park'], ['着る', 'wear'], ['気をつける', 'careful'], ['犬', 'dog'], ['大きい', 'large, big'], ['十', '10']]) assert.equal(fit(text, 'word', typed), 'right', `${text} ${typed}`);
  assert.equal(fit('大', 'kanji', 'pig'), 'close'); // short words are close to many others: a second try costs nothing
  for (const { item, means } of all) assert.equal(meaningFits(item.prompt, means), 'right', item.id);
});

test('a listed word with several readings says which one, and two spellings of one entry are two cards', () => {
  const list = json('words') as string[][];
  for (const use of Object.values(USES).flatMap((l) => l.split(' '))) if (!use.includes(':')) assert.equal(list.filter((w) => w[1] === use).length, 1, use);
  const all = subjectsFrom(everything, dict).map((s) => s.item);
  for (const [text, reading] of [['開く', 'あく'], ['空く', 'あく'], ['本', 'ほん'], ['頭', 'あたま']]) assert.deepEqual(all.filter((i) => i.kind === 'word' && i.kanji === text).map((i) => i.reading), [reading]);
});

test('every kanji leads to vocabulary, and says so', () => {
  for (const { item, uses } of subjectsFrom(everything, dict)) if (item.kind !== 'word') assert.ok(uses.length, item.id);
});

test('five new ones a day, counting those met but not yet asked', () => {
  const all = subjectsFrom(everything, dict);
  assert.equal(nextLessons(all, { schedules: [], attempts: [] }, now).length, 5);
  const met = ids(nextLessons(all, { schedules: [], attempts: [] }, now)).slice(0, 2).map((id) => start(id, now));
  assert.equal(nextLessons(all, { schedules: met, attempts: [] }, now).length, 3);
  const answered = met.map((s) => applyRating(s, 'good', now));
  const attempts = met.map((s) => ({ id: s.id, item_id: s.item_id, at: now.toISOString(), was_new: true, scheduled: true }) as Attempt);
  assert.equal(nextLessons(all, { schedules: answered, attempts }, now).length, 3);
  assert.equal(nextLessons(all, { schedules: answered, attempts }, later(1)).length, 5);
});
