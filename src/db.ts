import type { Attempt, Item, Schedule } from './types.js';
import { type Collection, newerFrom, readLegacy, VERSION } from './backup.js';
import { heardItems } from './heard.js';
import { migrateCards, newSchedule } from './schedule.js';
import { starterItems } from './starter.js';

const STORES = ['items', 'schedules', 'attempts'] as const;
// Version 1 storage. Never written, so the original deck survives the move.
export const LEGACY_KEY = 'flashcards';
export const LEGACY_SAVED_KEY = 'oldDataSaved';
const SEEDED_KEY = 'starterSeeded';
const HEARD_KEY = 'heardSeeded'; // added later, so devices already in use get them as well
export const PULLED_KEY = 'pulledUpTo'; // how far this device has read the online copy

let connection: Promise<IDBDatabase> | null = null;

function connect(): Promise<IDBDatabase> {
  connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('japanese', 1);
    request.onupgradeneeded = () => {
      STORES.forEach((name) => request.result.createObjectStore(name, { keyPath: 'id' }));
      localStorage.removeItem(PULLED_KEY); // a browser short of space may drop the database alone: fetch everything again
    };
    request.onsuccess = () => {
      request.result.onclose = () => { connection = null; };
      request.result.onversionchange = () => { request.result.close(); connection = null; }; // an old window must not block an update
      resolve(request.result);
    };
    request.onerror = () => { connection = null; reject(request.error); };
  });
  return connection;
}

/** Phones can close the database while the app is in the background, so reopen it once. */
async function transaction(mode: IDBTransactionMode): Promise<IDBTransaction> {
  try {
    return (await connect()).transaction(STORES, mode);
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'InvalidStateError')) throw error;
    connection = null;
    return (await connect()).transaction(STORES, mode);
  }
}

async function readAll(tx: IDBTransaction): Promise<Collection> {
  const all = <T>(name: typeof STORES[number]) => new Promise<T[]>((resolve, reject) => {
    const request = tx.objectStore(name).getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const [items, schedules, attempts] = await Promise.all([all<Item>('items'), all<Schedule>('schedules'), all<Attempt>('attempts')]);
  return { items, schedules, attempts };
}

export const load = async (): Promise<Collection> => readAll(await transaction('readonly'));

function write(tx: IDBTransaction, records: Partial<Collection>): Promise<void> {
  const finished = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('The device could not save this.'));
  });
  for (const name of STORES) for (const record of records[name] ?? []) tx.objectStore(name).put(record);
  return finished;
}

/** One transaction: everything is saved or nothing is. Rejects when the device refuses the write. */
export async function save(records: Partial<Collection>): Promise<void> {
  const tx = await transaction('readwrite');
  if (!records.schedules?.length) return write(tx, records);
  // A window that has not caught up may answer from an old schedule. Its answer is kept, the longer history stays.
  const stored = new Map((await readAll(tx)).schedules.map((s) => [s.id, s]));
  return write(tx, { ...records, schedules: records.schedules.filter((s) => !stored.has(s.id) || VERSION.schedules(s) >= VERSION.schedules(stored.get(s.id)!)) });
}

/** Adds what another device saved. Compared and written in one transaction, so an answer given meanwhile is never overwritten by an older one. */
export async function merge(incoming: Collection): Promise<boolean> {
  const tx = await transaction('readwrite');
  const newer = newerFrom(await readAll(tx), incoming);
  await write(tx, newer);
  return newer.items.length + newer.schedules.length + newer.attempts.length > 0;
}

/** Opens the collection, moving the version 1 deck across and adding the starter set the first time. */
export async function openCollection(): Promise<{ data: Collection; unreadable: number }> {
  let data = await load();
  let unreadable = 0;
  const add = async (records: Collection) => { await save(newerFrom(data, records)); data = await load(); };

  // Checked on every open: a window still running version 1 may have added to the old deck.
  // Harmless to repeat, because deleted phrases leave a marker and newer reviews win.
  const raw = localStorage.getItem(LEGACY_KEY);
  if (raw) {
    const legacy = readLegacy(raw);
    if (!localStorage.getItem(LEGACY_SAVED_KEY)) unreadable = legacy.unreadable;
    await add({ ...migrateCards(legacy.cards), attempts: [] });
  }
  if (!localStorage.getItem(SEEDED_KEY)) {
    const items = starterItems();
    await add({ items, schedules: items.map((i) => ({ ...newSchedule(i.id, 'production', i.created_at), id: i.id })), attempts: [] });
    localStorage.setItem(SEEDED_KEY, '1');
  }
  if (!localStorage.getItem(HEARD_KEY)) {
    // One after every second starter sentence still to come. The queue goes by the date of the schedule.
    const places = data.schedules.filter((s) => s.item_id.startsWith('starter-') && !s.last_review).map((s) => s.created_at).sort();
    const items = heardItems((i) => places[5 + 2 * i] ?? places.at(-1) ?? new Date().toISOString());
    await add({ items, schedules: items.map((i) => newSchedule(i.id, 'production', i.created_at)), attempts: [] });
    localStorage.setItem(HEARD_KEY, '1');
  }
  void navigator.storage?.persist?.();
  return { data, unreadable };
}
