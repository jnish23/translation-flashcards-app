import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ankiRows, askText } from '../src/exportAnki';
import { EMPTY, newerFrom, parseBackup, readLegacy, serializeBackup, type Collection } from '../src/backup';
import { readBackup, saveBackup } from '../server/backup';
import { backUpOnline, fetchBackup, markChanged, needsBackup, resendAttempts } from '../src/api';
import { starterItems } from '../src/starter';
import { applyRating, newSchedule } from '../src/schedule';

const card = { id: 'one', card_type: 'production', prompt: 'Hello', context: 'friend', kanji: 'こんにちは', reading: 'こんにちは', romaji: 'konnichiwa', register: 'polite', nuance: 'Greeting', repetitions: 4, ease_factor: 2.5, interval: 35, due_date: '2026-11-10T00:00:00Z', created_at: '2026-10-01T00:00:00Z' };
const v1 = (...cards: unknown[]) => JSON.stringify({ version: 1, cards });
const full: Collection = {
  ...parseBackup(v1(card, { ...card, id: 'two', card_type: 'recognition' })),
  attempts: [{ id: 'a1', schedule_id: 'one', item_id: 'one', at: '2026-12-01T00:00:00.000Z', answer: 'こんにちは', heard: null, grade: null, suggested: null, rating: 'good', disputed: false, scheduled: true, was_new: false }],
};

test('a backup restores every phrase, schedule and attempt', () => assert.deepEqual(parseBackup(serializeBackup(full)), full));

test('the message for family numbers each phrase and says who it is for', () => {
  const text = askText([{ ...full.items[0], kanji: 'お水飲む？', audience: 'child', prompt: 'Do you want water?', context: '' }]);
  assert.match(text, /\n\n1\. お水飲む？\n\(子どもに \/ Do you want water\?\)$/);
});

test('attempts saved before speaking existed are still accepted', () => {
  const old = JSON.parse(serializeBackup(full));
  delete old.attempts[0].heard;
  assert.deepEqual(parseBackup(JSON.stringify(old)), full);
});

test('damaged or foreign files are refused before anything is imported', () => {
  const broken = { ...full, schedules: [{ ...full.schedules[0], due_date: 'soon' }] };
  for (const input of ['bad', '{}', 'null', '{"version":2}', '{"version":3,"items":[]}', v1(card, { ...card, interval: -1 }), serializeBackup(broken)]) assert.throws(() => parseBackup(input), Error, input);
});

test('import strips unknown fields and changes nothing that is already current', () => {
  const parsed = parseBackup(v1({ ...card, apiKey: 'secret' }));
  assert.ok(!serializeBackup(parsed).includes('secret'));
  assert.deepEqual(newerFrom(full, full), EMPTY);
  assert.equal(newerFrom(EMPTY, { ...full, items: [full.items[0], full.items[0]] }).items.length, 1);
});

test('the old deck: readable cards are kept, unreadable ones are counted', () => {
  assert.equal(readLegacy(JSON.stringify([card])).cards.length, 1);
  assert.deepEqual([readLegacy(JSON.stringify([card, null, {}])).cards.length, readLegacy(JSON.stringify([card, null, {}])).unreadable], [1, 2]);
  for (const raw of [JSON.stringify([card]).slice(0, -5), 'null', '{}']) assert.deepEqual(readLegacy(raw), { cards: [], unreadable: 1 });
});

test('Anki export puts Japanese on the front of recognition cards', () => {
  const [production, recognition] = ankiRows(full).split('\n').map((r) => r.split('\t'));
  assert.equal(production[0], 'Hello (friend)');
  assert.equal(recognition[0], 'こんにちは');
  assert.match(recognition[1], /Hello/);
});

const seeded = (): Collection => {
  const items = starterItems();
  return { items, schedules: items.map((i) => ({ ...newSchedule(i.id, 'production', i.created_at), id: i.id })), attempts: [] };
};
const apply = (have: Collection, changes: Collection): Collection => {
  const put = <T extends { id: string }>(a: T[], b: T[]) => [...new Map([...a, ...b].map((r) => [r.id, r])).values()];
  return { items: put(have.items, changes.items), schedules: put(have.schedules, changes.schedules), attempts: put(have.attempts, changes.attempts) };
};
const later = '2026-12-20T10:00:00.000Z';

/** A phone with a phrase of its own, a reviewed and checked starter, and a deleted starter. */
function usedPhone(): Collection {
  const phone = apply(seeded(), full);
  const [a, b] = phone.items;
  return apply(phone, {
    items: [{ ...a, verified_by: 'Yuki', verified_at: later, updated_at: later }, { ...b, deleted: true, updated_at: later }],
    schedules: [{ ...phone.schedules[0], stability: 14, difficulty: 5, last_review: later, reviews: 4 }],
    attempts: [],
  });
}

test('the newer version wins in both directions, and a deleted phrase stays deleted', () => {
  const phone = usedPhone();
  const restored = apply(seeded(), newerFrom(seeded(), phone));
  assert.equal(restored.items[0].verified_by, 'Yuki');
  assert.equal(restored.items[1].deleted, true);
  assert.equal(restored.schedules[0].stability, 14);
  assert.deepEqual(newerFrom(phone, seeded()), EMPTY);
});

test('online backup refuses damaged data before touching the database', async () => {
  const sql = () => { throw new Error('database was touched'); };
  await assert.rejects(saveBackup({ ...full, schedules: [{ id: 'x' }] }, sql), /invalid record/);
  await assert.rejects(saveBackup({}, sql), /not a Japanese/);
});

/** Stands in for Neon: the same statements, over a plain array. */
function fakeDatabase() {
  const rows: { key: string; version: string; record: unknown }[] = [];
  const log: string[] = [];
  const sql = async (parts: TemplateStringsArray, ...values: unknown[]) => {
    const text = parts.join('?').trim();
    log.push(text);
    if (text.startsWith('insert')) for (const r of JSON.parse(values[0] as string)) if (!rows.some((o) => o.key === r.key && o.version === r.version)) rows.push(r);
    if (text.includes('to_regclass')) return [{ name: 'records' }];
    if (!text.startsWith('select distinct')) return [];
    const newest = new Map<string, typeof rows[number]>();
    for (const r of rows) if (r.key > (values[0] as string) && (newest.get(r.key)?.version ?? '') <= r.version) newest.set(r.key, r);
    return [...newest.values()].sort((a, b) => (a.key < b.key ? -1 : 1)).slice(0, values[1] as number);
  };
  return { sql, log };
}

test('online backup: another device cannot hide anything, long histories fit, and imports are sent', async (t) => {
  const { sql, log } = fakeDatabase();
  const store = new Map<string, string>();
  const device = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
  Object.defineProperty(globalThis, 'localStorage', { value: device, configurable: true });
  let biggest = 0;
  t.mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
    if (init?.method !== 'POST') return Response.json(await readBackup(new URL(url, 'http://x').searchParams.get('after')!, sql));
    biggest = Math.max(biggest, Buffer.byteLength(init.body as string));
    return Response.json(await saveBackup(JSON.parse(init.body as string), sql));
  });

  const grade = { meaning: 'm'.repeat(200), feedback: 'あ'.repeat(200) };
  const attempts = Array.from({ length: 5200 }, (_, i) => ({ ...full.attempts[0], id: `a${i}`, grade } as unknown as Collection['attempts'][number]));
  const phone = { ...usedPhone(), attempts };
  markChanged();
  await backUpOnline(async () => phone);
  assert.ok(biggest < 4_000_000, `${biggest}`);
  assert.equal(needsBackup(), false);

  store.clear(); // a new phone, practised on and backed up before restoring
  const blank = seeded();
  const practised = apply(blank, { ...EMPTY, schedules: [applyRating(blank.schedules[0], 'good')] });
  await backUpOnline(async () => practised);
  assert.equal(apply(practised, newerFrom(practised, phone)).schedules[0].stability, 14); // not reset by the one new review
  const online = await fetchBackup();
  const sorted = (c: Collection) => ({ items: [...c.items].sort((a, b) => a.id.localeCompare(b.id)), schedules: [...c.schedules].sort((a, b) => a.id.localeCompare(b.id)), attempts: c.attempts.length });
  assert.deepEqual(sorted(online), sorted(phone));

  // An older attempt that arrives from a file still reaches the online copy.
  const imported = { ...online, attempts: [...online.attempts, { ...full.attempts[0], id: 'old', at: '2026-11-01T00:00:00.000Z' }] };
  // Even when the import lands while an earlier backup is still running.
  await backUpOnline(async () => { markChanged(); resendAttempts(); return online; });
  assert.equal(needsBackup(), true);
  await backUpOnline(async () => imported);
  assert.equal((await fetchBackup()).attempts.length, 5201);
  assert.ok(log.every((q) => !/^(update|delete|drop|truncate)/i.test(q)));
});
