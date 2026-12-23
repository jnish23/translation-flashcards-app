import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ratingFor } from '../src/grading';
import { formForToday, nextForm, PATTERNS, patternItems, progressOf, requiredForm, startPattern } from '../src/patterns';
import { applyRating, buildQueue, knownSchedule, newSchedule } from '../src/schedule';
import { starterItems } from '../src/starter';
import { parseBackup, serializeBackup } from '../src/backup';

const items = PATTERNS.flatMap((p) => patternItems(p));

test('drills: ids are unique, readings are pure kana, and every one starts unverified', () => {
  assert.equal(new Set([...items, ...starterItems()].map((i) => i.id)).size, items.length + starterItems().length);
  for (const i of items) {
    assert.match(i.reading, /^[\p{Script=Hiragana}\p{Script=Katakana}ー、。？！]+$/u, i.id);
    assert.match(i.romaji, /^[a-z\s.,?!'-]+$/, `${i.id} ${i.romaji}`);
    // The kana written in the sentence must appear, in order, in its reading.
    assert.match(i.reading, new RegExp(i.kanji.replace(/[\p{Script=Han}]+/gu, '.+')), i.id);
    assert.equal(i.verified_by, null);
  }
  for (const p of PATTERNS) assert.ok(p.examples.length >= 3 && p.build.length >= 2, p.id);
});

test('tone drills ask for no form; grammar drills do, and avoiding the form means Again', () => {
  const by = (id: string) => requiredForm(items.find((i) => i.pattern === id)!);
  assert.equal(by('tara'), '〜たら');
  assert.equal(by('r-wait'), null);
  assert.equal(requiredForm(starterItems()[0]), null);
  assert.equal(ratingFor({ conveys_intent: true, issues: [], uses_required_form: false }), 'again');
  assert.equal(ratingFor({ conveys_intent: true, issues: [] }), 'good'); // a grade from before drills
});

test('a drill I added comes before the starter set, still five new a day, and survives a backup', () => {
  const mine = patternItems(PATTERNS[0]);
  const all = [...starterItems(), ...mine];
  const schedules = all.map((i) => newSchedule(i.id, 'production', i.created_at));
  const queue = buildQueue(all, schedules, [], new Date(Date.now() + 1000));
  assert.deepEqual(queue.map((s) => s.item_id), [...mine.map((i) => i.id), 'starter-c-hot']);
  const full = { items: mine, schedules, attempts: [] };
  assert.deepEqual(parseBackup(serializeBackup(full)), full);
});

const at = (day: number) => new Date(2026, 11, 22 + day, 9);
const none = { items: starterItems(), schedules: starterItems().map((i) => newSchedule(i.id, 'production', at(-1).toISOString())), attempts: [] };
const begin = (data: typeof none, day = 0) => {
  const added = startPattern(nextForm(data)!, data, at(day).getTime() - 1000);
  return { ...data, items: [...data.items, ...added.items], schedules: [...data.schedules, ...added.schedules] };
};
const review = (data: typeof none, ids: string[], day: number) => ({ ...data, schedules: data.schedules.map((s) => (ids.includes(s.item_id) ? applyRating(s, 'good', at(day)) : s)) });
const naide = [1, 2, 3, 4].map((n) => `pattern-naide-${n}`);

test('the next form comes once most of the last one is remembered on a later day', () => {
  assert.equal(formForToday(none, at(0))?.id, 'naide');
  const started = begin(none);
  assert.equal(nextForm(started), null);
  const once = review(started, naide, 0);
  assert.equal(nextForm(once), null); // right on the first day is not enough
  assert.equal(nextForm(review(once, naide.slice(0, 2), 3)), null); // two of four
  const most = review(once, naide.slice(0, 3), 3);
  assert.deepEqual(progressOf(PATTERNS[0], most), { state: 'done', remembered: 3, total: 4 });
  assert.equal(nextForm(most)?.id, 'temoii');
});

test('the sentences not shown in the lesson are asked first, on the same day', () => {
  const queue = buildQueue(begin(none).items, begin(none).schedules, [], at(0));
  assert.deepEqual(queue.slice(0, 4).map((s) => s.item_id), [naide[2], naide[3], naide[0], naide[1]]);
  assert.equal(queue.length, 5);
});

test('a form waits while reviews are piled up, and is skipped when known or deleted', () => {
  const late = Array.from({ length: 23 }, (_, i) => ({ ...starterItems()[0], id: `late${i}` }));
  const behind = { ...none, items: [...none.items, ...late], schedules: [...none.schedules, ...late.map((i) => ({ ...knownSchedule(i.id, 'production', at(-60)) }))] };
  assert.equal(formForToday(behind, at(0)), null);
  const known = { ...none, items: [...none.items, ...patternItems(PATTERNS[0])], schedules: naide.map((id) => knownSchedule(id, 'production', at(0))) };
  assert.equal(nextForm(known)?.id, 'temoii');
  const deleted = begin(none);
  assert.equal(nextForm({ ...deleted, items: deleted.items.map((i) => (i.pattern ? { ...i, deleted: true } : i)) })?.id, 'temoii');
});

test('forgetting an old form does not hold up the next one', () => {
  const [first, second] = PATTERNS.map((p) => patternItems(p));
  const slipped = first.map((i) => applyRating(knownSchedule(i.id, 'production', at(-40)), 'again', at(0)));
  const data = { items: [...first, ...second], schedules: [...slipped, ...second.map((i) => knownSchedule(i.id, 'production', at(0)))] };
  assert.equal(progressOf(PATTERNS[0], data).state, 'learning');
  assert.equal(nextForm(data)?.id, 'chadame');
});
