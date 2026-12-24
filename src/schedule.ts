import { FSRS6Model, FSRS6_DEFAULT_WEIGHTS } from 'ts-fsrs/models/fsrs-6';
import type { Attempt, Item, LegacyCard, Rating, Schedule } from './types.js';

export const DAILY_CAP = 25;
export const NEW_PER_DAY = 5;
const RETENTION = 0.9;
const MAX_INTERVAL = 180; // days; ts-fsrs applies no upper limit itself
const RATING = { again: 1, hard: 2, good: 3 } as const;

const model = FSRS6Model.create({
  config: { weights: [...FSRS6_DEFAULT_WEIGHTS], enableShortTerm: false, numRelearningSteps: 0 },
});

export function midnight(date: Date, addDays = 0): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + addDays);
  return d;
}

// Whole local calendar days. Rounding absorbs the 23 and 25 hour days at clock changes.
function daysBetween(from: string, to: Date): number {
  return Math.max(0, Math.round((midnight(to).getTime() - midnight(new Date(from)).getTime()) / 86_400_000));
}

export function applyRating(s: Schedule, rating: Rating, now = new Date()): Schedule {
  const memoryState = s.stability !== null && s.difficulty !== null
    ? { stability: s.stability, difficulty: s.difficulty } : null;
  const next = model.step({
    memoryState,
    rating: RATING[rating],
    elapsedDays: s.last_review ? daysBetween(s.last_review, now) : 0,
  });
  const interval = rating === 'again' ? 1 : Math.min(MAX_INTERVAL, Math.max(1, model.nextInterval(next, RETENTION)));
  return {
    ...s,
    stability: next.stability,
    difficulty: next.difficulty,
    last_review: now.toISOString(),
    reviews: s.reviews + 1,
    // Local midnight, so an 11 pm review due "tomorrow" waits for the next calendar day.
    due_date: midnight(now, interval).toISOString(),
  };
}

/** Only the first attempt of the day moves the schedule, in either direction. */
export function attemptedToday(attempts: Attempt[], now = new Date()): Set<string> {
  const today = midnight(now).getTime();
  return new Set(attempts.filter((a) => a.scheduled && new Date(a.at).getTime() >= today).map((a) => a.item_id));
}

/** Reviews that are waiting, oldest first, one direction per item. `seen` starts as what was already answered today. */
export function dueReviews(items: Item[], schedules: Schedule[], attempts: Attempt[], now = new Date()): Schedule[] {
  const have = new Set(items.filter((i) => !i.deleted).map((i) => i.id));
  const seen = attemptedToday(attempts, now);
  return schedules
    .filter((s) => s.last_review && have.has(s.item_id) && new Date(s.due_date) <= now)
    .sort((a, b) => a.due_date.localeCompare(b.due_date))
    .filter((s) => !seen.has(s.item_id) && !!seen.add(s.item_id));
}

/** After every three reviews comes a new one, so that a short session reaches the new ones too. */
function weave<T>(due: T[], fresh: T[]): T[] {
  const [d, f] = [[...due], [...fresh]];
  const mixed: T[] = [];
  while (d.length || f.length) mixed.push(...d.splice(0, 3), ...f.splice(0, 1));
  return mixed;
}

/**
 * Today's queue: due reviews up to the daily cap, and a few new ones among them.
 * While reviews fill the day only one new card is added, something the learner wanted to say, so a missed week still drains by itself.
 */
export function buildQueue(items: Item[], schedules: Schedule[], attempts: Attempt[], now = new Date(), extra = 0): Schedule[] {
  const today = midnight(now).getTime();
  const done = attempts.filter((a) => a.scheduled && new Date(a.at).getTime() >= today);
  // A form just taught has to be used the same day. Then the learner's own phrases, one more sentence for a form already learned, and the starter set last.
  const OWN = 1;
  const rank = new Map(items.map((i) => [i.id, i.pattern ? 0 : i.source !== 'starter' ? OWN : i.id.startsWith('fresh-') ? 2 : 3]));

  const room = Math.max(0, DAILY_CAP + extra - done.length);
  if (!room) return [];
  const due = dueReviews(items, schedules, attempts, now);
  const seen = new Set([...attemptedToday(attempts, now), ...due.map((s) => s.item_id)]); // one direction would give away the other

  const newLeft = Math.max(0, NEW_PER_DAY + extra - done.filter((a) => a.was_new).length);
  const fresh = schedules
    .filter((s) => !s.last_review && rank.has(s.item_id) && new Date(s.due_date) <= now)
    .sort((a, b) => rank.get(a.item_id)! - rank.get(b.item_id)!
      || a.created_at.localeCompare(b.created_at))
    .filter((s) => !seen.has(s.item_id) && !!seen.add(s.item_id));
  // The first new card of the day is the learner's own newest phrase, if there is one, so nothing can crowd it out.
  const own = !newLeft || done.some((a) => a.was_new && rank.get(a.item_id) === OWN) ? undefined
    : fresh.filter((s) => rank.get(s.item_id) === OWN).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (due.length >= room) return own ? weave(due.slice(0, room - 1), [own]) : due.slice(0, room);
  return weave(due, [...(own ? [own] : []), ...fresh.filter((s) => s !== own)].slice(0, Math.min(newLeft, room - due.length)));
}

/** How long some cards will take, from the learner's own pace. Null until there is enough to go on. */
export function minutesFor(cards: number, attempts: Attempt[]): number | null {
  const recent = [...attempts].sort((a, b) => a.at.localeCompare(b.at)).slice(-100);
  const times = recent.map((a) => new Date(a.at).getTime());
  // A longer gap is a break, not a card.
  const gaps = times.slice(1).map((t, i) => t - times[i]).filter((gap) => gap < 180_000).sort((a, b) => a - b);
  const tries = recent.length / Math.max(1, recent.filter((a) => a.scheduled).length); // failed cards come round again
  return gaps.length < 10 ? null : Math.max(1, Math.round(cards * tries * gaps[gaps.length >> 1] / 60_000));
}

/** Version 1 cards become one item per phrase plus one schedule per card. IDs and due dates are kept. */
export function migrateCards(cards: LegacyCard[]): { items: Item[]; schedules: Schedule[] } {
  const items = new Map<string, Item>();
  const schedules: Schedule[] = [];
  for (const c of cards) {
    const key = JSON.stringify([c.prompt, c.context, c.kanji]);
    let item = items.get(key);
    if (!item) {
      const { id, prompt, context, kanji, reading, romaji, register, nuance, created_at } = c;
      item = { id, prompt, context, kanji, reading, romaji, register, nuance, created_at, audience: null, source: 'ai', source_model: null, kind: null, pattern: null, verified_by: null, verified_at: null, updated_at: created_at, deleted: false };
      items.set(key, item);
    }
    const reviewed = c.interval > 0;
    schedules.push({
      id: c.id, item_id: item.id, direction: c.card_type, created_at: c.created_at, due_date: c.due_date,
      // SM-2 ease only ever fell, so it says "failed at least once" and no more.
      // 5 is mid-scale; 6.4 is FSRS-6's own difficulty after a first Again.
      stability: reviewed ? c.interval : null,
      difficulty: reviewed ? (c.ease_factor < 2.5 ? 6.4 : 5) : null,
      last_review: reviewed ? midnight(new Date(c.due_date), -c.interval).toISOString() : null,
      reviews: reviewed ? 1 : 0, // so any review in this version counts for more
    });
  }
  return { items: [...items.values()], schedules };
}

/** The id follows from the item, so the same card started on two devices is one schedule and not two. */
export function newSchedule(item_id: string, direction: Schedule['direction'], now: string): Schedule {
  return { id: direction === 'production' ? item_id : `${item_id}-${direction}`, item_id, direction, stability: null, difficulty: null, last_review: null, reviews: 0, due_date: now, created_at: now };
}

export const KNOWN = 3; // days of FSRS stability: reached by remembering it again on a later day

export function knownIds(schedules: Schedule[]): Set<string> {
  return new Set(schedules.filter((s) => (s.stability ?? 0) >= KNOWN).map((s) => s.item_id));
}

/** For something already known: no lesson, one check in a month. */
export function knownSchedule(item_id: string, direction: Schedule['direction'] = 'recognition', now = new Date()): Schedule {
  return { ...newSchedule(item_id, direction, now.toISOString()), id: item_id, stability: 30, difficulty: 5, last_review: now.toISOString(), reviews: 1, due_date: midnight(now, 30).toISOString() };
}

/** For a card in practice that turns out to be known. Its own id is kept, and one review more makes it win on every device. */
export function markKnown(s: Schedule, now = new Date()): Schedule {
  const { stability, difficulty, last_review, due_date } = knownSchedule(s.item_id, s.direction, now);
  return { ...s, stability, difficulty, last_review, due_date, reviews: s.reviews + 1 };
}

/** Would one more miss make it three of the last five? Then asking again tomorrow is not enough help. */
export function slipping(s: Schedule, attempts: Attempt[]): boolean {
  const last = attempts.filter((a) => a.scheduled && a.schedule_id === s.id).sort((a, b) => a.at.localeCompare(b.at)).slice(-4);
  return last.filter((a) => a.rating === 'again').length >= 2;
}

/** Missed, and put away for a month. What FSRS knows about it stays as it is. */
export const setAside = (s: Schedule, now = new Date()): Schedule => ({ ...applyRating(s, 'again', now), due_date: midnight(now, 30).toISOString() });
/** So little stability never gives an interval of more than a few days by itself. True until it is answered again. */
export const isAside = (s: Schedule) => s.stability !== null && s.stability < KNOWN && !!s.last_review && new Date(s.due_date) > midnight(new Date(s.last_review), 7);

/** Sentences said from memory on two different days, and right the last time. Counted from the log, so it can be asked about the past too. */
export function sayable({ items, schedules, attempts }: { items: Item[]; schedules: Schedule[]; attempts: Attempt[] }, until = new Date()): number {
  const have = new Set(items.map((i) => i.id));
  const spoken = new Set(schedules.filter((s) => s.direction === 'production' && have.has(s.item_id)).map((s) => s.id));
  const right = new Map<string, Set<string>>();
  for (const a of [...attempts].sort((x, y) => x.at.localeCompare(y.at))) {
    if (!a.scheduled || !spoken.has(a.schedule_id) || new Date(a.at) > until) continue;
    if (a.rating === 'again') right.delete(a.schedule_id);
    else right.set(a.schedule_id, (right.get(a.schedule_id) ?? new Set()).add(new Date(a.at).toDateString()));
  }
  return [...right.values()].filter((days) => days.size > 1).length;
}
