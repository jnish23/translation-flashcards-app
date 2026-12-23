import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ratingFor } from '../src/grading';
import { PATTERNS, patternItems, requiredForm } from '../src/patterns';
import { buildQueue, newSchedule } from '../src/schedule';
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
