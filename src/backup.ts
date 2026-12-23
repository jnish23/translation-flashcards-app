import type { Attempt, Item, LegacyCard, Schedule } from './types.js';
import { migrateCards } from './schedule.js';

export interface Collection { items: Item[]; schedules: Schedule[]; attempts: Attempt[] }

export const EMPTY: Collection = { items: [], schedules: [], attempts: [] };

type Check = (v: unknown) => boolean;
const str: Check = (v) => typeof v === 'string';
const id: Check = (v) => typeof v === 'string' && v !== '';
const date: Check = (v) => typeof v === 'string' && Number.isFinite(Date.parse(v));
const num: Check = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const bool: Check = (v) => typeof v === 'boolean';
const oneOf = (...options: unknown[]): Check => (v) => options.includes(v);
const orNull = (check: Check): Check => (v) => v === null || check(v);

const phrase = { id, prompt: str, context: str, kanji: str, reading: str, romaji: str, register: str, nuance: str, created_at: date };
const direction = oneOf('production', 'recognition');
const rating = oneOf('again', 'hard', 'good');

const LEGACY = { ...phrase, card_type: direction, due_date: date, interval: num, ease_factor: num, repetitions: num };
const ITEM = { ...phrase, audience: orNull(oneOf('child', 'friend', 'stranger')), source: oneOf('starter', 'ai', 'me'), source_model: orNull(str), kind: orNull(oneOf('part', 'kanji', 'word')), pattern: orNull(str), verified_by: orNull(str), verified_at: orNull(date), updated_at: date, deleted: bool };
const SCHEDULE = { id, item_id: id, direction, stability: orNull(num), difficulty: orNull(num), last_review: orNull(date), reviews: num, due_date: date, created_at: date };
const ATTEMPT = { id, schedule_id: id, item_id: id, at: date, answer: str, heard: orNull(str), grade: orNull((v) => typeof v === 'object'), suggested: orNull(rating), rating, disputed: bool, scheduled: bool, was_new: bool };

/** Returns only the known fields, so credentials or stray properties never get in, or null if any is invalid. */
function pick<T>(value: unknown, shape: Record<string, Check>): T | null {
  if (!value || typeof value !== 'object') return null;
  // A missing field reads as null, so records from before a nullable field existed stay valid.
  const v = Object.fromEntries(Object.keys(shape).map((key) => [key, (value as Record<string, unknown>)[key] ?? null]));
  return Object.entries(shape).every(([key, check]) => check(v[key])) ? v as T : null;
}

function all<T>(value: unknown, shape: Record<string, Check>): T[] {
  if (!Array.isArray(value)) throw new Error('This is not a Japanese Flashcards backup.');
  return value.map((v) => {
    const record = pick<T>(v, shape);
    if (!record) throw new Error('The backup contains an invalid record. Nothing was imported.');
    return record;
  });
}

export function serializeBackup({ items, schedules, attempts }: Collection): string {
  return JSON.stringify({ version: 2, items, schedules, attempts }, null, 2);
}

/** Accepts this version's backups and the card-only backups from version 1. */
export function parseBackup(text: string): Collection {
  let data: Record<string, unknown> | null;
  try { data = JSON.parse(text); } catch { throw new Error('This file is not valid JSON.'); }
  if (data?.version === 1) return { ...migrateCards(all<LegacyCard>(data.cards, LEGACY)), attempts: [] };
  if (data?.version !== 2) throw new Error('This is not a Japanese Flashcards backup.');
  return parseCollection(data);
}

export function parseCollection(data: Record<string, unknown>): Collection {
  return {
    items: all<Item>(data.items, ITEM),
    schedules: all<Schedule>(data.schedules, SCHEDULE),
    attempts: all<Attempt>(data.attempts, ATTEMPT),
  };
}

/** For records arriving by themselves: one this version cannot read must not stop the others. */
export function readableOnly(data: Record<string, unknown[]>): { records: Collection; skipped: number } {
  let skipped = 0;
  const each = <T>(value: unknown[], shape: Record<string, Check>) => value.flatMap((v) => {
    const record = pick<T>(v, shape);
    if (!record) skipped++;
    return record ? [record] : [];
  });
  const records = { items: each<Item>(data.items, ITEM), schedules: each<Schedule>(data.schedules, SCHEDULE), attempts: each<Attempt>(data.attempts, ATTEMPT) };
  return { records, skipped };
}

const iso = (date: string | null) => new Date(date ?? 0).toISOString();

/** Compared as plain text, here and in the database: the greater one is the one to keep. */
export const VERSION = {
  items: (i: Item) => iso(i.updated_at),
  // Reviews first: practising on a new phone before restoring must not outrank a long history.
  schedules: (s: Schedule) => `${String(s.reviews).padStart(6, '0')} ${iso(s.last_review)}`,
  attempts: () => '', // never change
};

/** What to write so that both sides are combined: new records, and newer versions of known ones. */
export function newerFrom(existing: Collection, incoming: Collection): Collection {
  const newer = <T extends { id: string }>(have: T[], next: T[], version: (r: T) => string) => {
    const best = new Map(have.map((r) => [r.id, r]));
    const known = new Set(have);
    for (const r of next) {
      const current = best.get(r.id);
      if (!current || version(r) > version(current)) best.set(r.id, r);
    }
    return [...best.values()].filter((r) => !known.has(r));
  };
  return {
    items: newer(existing.items, incoming.items, VERSION.items),
    schedules: newer(existing.schedules, incoming.schedules, VERSION.schedules),
    attempts: newer(existing.attempts, incoming.attempts, VERSION.attempts),
  };
}

/** Reads the version 1 deck. Unreadable cards are counted and reported, never silently dropped. */
export function readLegacy(raw: string): { cards: LegacyCard[]; unreadable: number } {
  try {
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return { cards: [], unreadable: 1 };
    const cards = data.map((v) => pick<LegacyCard>(v, LEGACY)).filter((c) => c !== null);
    return { cards, unreadable: data.length - cards.length };
  } catch {
    return { cards: [], unreadable: 1 };
  }
}
