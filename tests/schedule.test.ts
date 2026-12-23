process.env.TZ = 'America/Los_Angeles'; // has clock changes
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyRating, buildQueue, DAILY_CAP, migrateCards, minutesFor, NEW_PER_DAY, newSchedule } from '../src/schedule';
import type { Attempt, Item, LegacyCard, Rating, Schedule } from '../src/types';

const at = (s: string) => new Date(s); // no zone: local time
const fresh = (id = 'a'): Schedule => ({ ...newSchedule(id, 'production', at('2026-12-01T09:00').toISOString()), id });
const item = (id: string, source: Item['source'] = 'ai') => ({ id, source }) as Item;
const daysOut = (s: Schedule, from: string) => Math.round((at(s.due_date).getTime() - at(`${from}T00:00`).getTime()) / 864e5);
const attempt = (item_id: string, when: string, o: Partial<Attempt> = {}) => ({ id: item_id + when, item_id, schedule_id: item_id, at: at(when).toISOString(), scheduled: true, was_new: false, ...o }) as Attempt;
const reviewed = (id: string, due: string): Schedule => ({ ...fresh(id), stability: 10, difficulty: 5, last_review: at('2026-12-01T09:00').toISOString(), reviews: 1, due_date: at(due).toISOString() });

function sequence(ratings: Rating[]) {
  let s = fresh();
  let now = at('2026-01-05T10:00');
  return ratings.map((r) => {
    s = applyRating(s, r, now);
    const days = Math.round((at(s.due_date).getTime() - new Date(now).setHours(0, 0, 0, 0)) / 864e5);
    now = new Date(at(s.due_date).getTime() + 10 * 36e5);
    return days;
  });
}

test('intervals match published FSRS-6 defaults, and are capped at 180 days', () => {
  assert.deepEqual(sequence(['good', 'good', 'good', 'good', 'good', 'good']), [2, 11, 46, 163, 180, 180]);
  assert.deepEqual(sequence(['again', 'good', 'good', 'good']), [1, 2, 6, 17]);
});

test('a card that was failed twice still grows back to long intervals', () => {
  const days = sequence(['again', 'again', ...Array<Rating>(8).fill('good')]);
  assert.ok(days.at(-1)! > 30, String(days));
});

test('ratings are ordered: again before hard before good', () => {
  const s = reviewed('a', '2026-12-11T00:00');
  const [again, hard, good] = (['again', 'hard', 'good'] as const).map((r) => daysOut(applyRating(s, r, at('2026-12-11T08:00')), '2026-12-11'));
  assert.equal(again, 1);
  assert.ok(again < hard && hard < good, `${again} ${hard} ${good}`);
});

test('due dates land on local midnight, even late at night and across a clock change', () => {
  const night = applyRating(fresh(), 'again', at('2026-12-22T23:30'));
  assert.equal(night.due_date, at('2026-12-23T00:00').toISOString());
  const dst = applyRating(fresh(), 'good', at('2026-03-07T23:30'));
  assert.equal(at(dst.due_date).getHours(), 0);
  assert.equal(at(dst.due_date).getDate(), 9);
});

test('queue: due reviews first, then a few new ones, your own phrases before starters', () => {
  const ids = ['s1', 's2', 's3', 's4', 's5', 's6', 'mine'];
  const items = [...ids.map((i) => item(i, i === 'mine' ? 'ai' : 'starter')), item('due')];
  const inOrder = ids.map((id, i) => ({ ...fresh(id), created_at: at(`2026-12-01T09:0${i}`).toISOString() })).reverse();
  const q = buildQueue(items, [...inOrder, reviewed('due', '2026-12-20T00:00')], [], at('2026-12-22T09:00'));
  assert.deepEqual(q.map((s) => s.id), ['due', 'mine', 's1', 's2', 's3', 's4']);
  assert.equal(q.length, 1 + NEW_PER_DAY);
});

test('after a missed week the queue is capped, oldest first, with nothing new until it drains', () => {
  const ids = Array.from({ length: 60 }, (_, i) => `r${i}`);
  const schedules = [...ids.map((id, i) => reviewed(id, `2026-12-${String(10 + (i % 10)).padStart(2, '0')}T00:00`)), fresh('new')];
  const items = [...ids, 'new'].map((i) => item(i));
  const now = at('2026-12-22T09:00');
  const q = buildQueue(items, schedules, [], now);
  assert.equal(q.length, DAILY_CAP);
  assert.ok(q.every((s) => s.id !== 'new'));
  assert.equal(q[0].due_date, at('2026-12-10T00:00').toISOString());
  const done = q.slice(0, 20).map((s) => attempt(s.item_id, '2026-12-22T08:00'));
  assert.equal(buildQueue(items, schedules, done, now).length, DAILY_CAP - 20);
  assert.equal(buildQueue(items, schedules, done, now, 5).length, DAILY_CAP - 15);
});

test('queue: today counts from local midnight; new limit, deleted items and sibling cards are respected', () => {
  const now = at('2026-12-22T09:00');
  const ids = Array.from({ length: 8 }, (_, i) => `n${i}`);
  const items = ids.map((i) => item(i));
  const usedUp = ids.slice(0, 5).map((i) => attempt(i, '2026-12-22T00:10', { was_new: true }));
  assert.equal(buildQueue(items, ids.map(fresh), usedUp, now).length, 0);
  const yesterday = usedUp.map((a) => ({ ...a, at: at('2026-12-21T23:50').toISOString() }));
  assert.equal(buildQueue(items, ids.map(fresh), yesterday, now).length, 5);
  assert.equal(buildQueue([], ids.map(fresh), [], now).length, 0);
  const pair = [fresh('x'), { ...fresh('x'), id: 'y', direction: 'recognition' as const }];
  assert.equal(buildQueue([item('x')], pair, [], now).length, 1);
  assert.equal(buildQueue([item('x')], pair, [attempt('x', '2026-12-22T08:00')], now).length, 0);
});

const legacy: LegacyCard = { id: 'one', card_type: 'production', prompt: 'Hello', context: 'friend', kanji: 'こんにちは', reading: 'こんにちは', romaji: 'konnichiwa', register: 'polite', nuance: 'Greeting', repetitions: 4, ease_factor: 1.3, interval: 10, due_date: at('2026-12-25T00:00').toISOString(), created_at: '2026-10-01T00:00:00Z' };

test('version 1 cards keep their ids and due dates; pairs share one phrase; new cards stay new', () => {
  const { items, schedules } = migrateCards([legacy, { ...legacy, id: 'two', card_type: 'recognition', interval: 0, repetitions: 0, ease_factor: 2.5 }, { ...legacy, id: 'three', prompt: 'Hi' }]);
  assert.deepEqual(items.map((i) => i.id), ['one', 'three']);
  assert.deepEqual([items[0].audience, items[0].verified_by], [null, null]);
  assert.deepEqual(schedules.map((s) => [s.id, s.item_id, s.direction]), [['one', 'one', 'production'], ['two', 'one', 'recognition'], ['three', 'three', 'production']]);
  assert.deepEqual([schedules[0].due_date, schedules[0].stability, schedules[0].difficulty], [legacy.due_date, 10, 6.4]);
  assert.equal(schedules[0].last_review, at('2026-12-15T00:00').toISOString());
  assert.equal(schedules[1].last_review, null);
  assert.ok(daysOut(applyRating(schedules[0], 'good', at('2026-12-25T09:00')), '2026-12-25') > 10);
});

test('time left comes from the learner\'s own pace, counts second tries, and ignores breaks', () => {
  const every = (seconds: number, n: number, o: Partial<Attempt> = {}) => Array.from({ length: n }, (_, i) => ({ ...attempt(`a${i}`, '2026-12-22T09:00', o), at: new Date(at('2026-12-22T09:00').getTime() + i * seconds * 1000).toISOString() }));
  assert.equal(minutesFor(10, every(30, 5)), null);
  assert.equal(minutesFor(10, every(30, 20)), 5);
  assert.equal(minutesFor(10, every(600, 20)), null); // only breaks
  assert.equal(minutesFor(10, every(30, 20).map((a, i) => ({ ...a, scheduled: i % 2 === 0 }))), 10);
});
