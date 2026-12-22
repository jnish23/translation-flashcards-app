import type { Attempt, Item, Schedule } from './types.js';
import { type Collection, newerFrom, readLegacy } from './backup.js';
import { migrateCards, newSchedule } from './schedule.js';
import { starterItems } from './starter.js';

const STORES = ['items', 'schedules', 'attempts'] as const;
// Version 1 storage. Never written, so the original deck survives the move.
export const LEGACY_KEY = 'flashcards';
export const LEGACY_SAVED_KEY = 'oldDataSaved';
const SEEDED_KEY = 'starterSeeded';

let connection: Promise<IDBDatabase> | null = null;

function connect(): Promise<IDBDatabase> {
  connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('japanese', 1);
    request.onupgradeneeded = () => STORES.forEach((name) => request.result.createObjectStore(name, { keyPath: 'id' }));
    request.onsuccess = () => {
      request.result.onclose = () => { connection = null; };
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

export async function load(): Promise<Collection> {
  const tx = await transaction('readonly');
  const all = <T>(name: typeof STORES[number]) => new Promise<T[]>((resolve, reject) => {
    const request = tx.objectStore(name).getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const [items, schedules, attempts] = await Promise.all([all<Item>('items'), all<Schedule>('schedules'), all<Attempt>('attempts')]);
  return { items, schedules, attempts };
}

/** One transaction: everything is saved or nothing is. Rejects when the device refuses the write. */
export async function save(records: Partial<Collection>): Promise<void> {
  const tx = await transaction('readwrite');
  const finished = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('The device could not save this.'));
  });
  for (const name of STORES) for (const record of records[name] ?? []) tx.objectStore(name).put(record);
  return finished;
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
  void navigator.storage?.persist?.();
  return { data, unreadable };
}
