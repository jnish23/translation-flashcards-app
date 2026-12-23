import type { Collection } from './backup.js';
import { EMPTY, parseCollection, readableOnly } from './backup.js';
import { PULLED_KEY } from './db.js';
import type { Reply, Turn } from './scenes.js';
import type { Audience, Grade, GradeRequest, LearningRequest, LearningResult, RoleplayReview, Suggestion } from './types.js';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function call<T>(name: string, body?: unknown, seconds = 60): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/${name}`, {
      signal: AbortSignal.timeout(seconds * 1000), // a stalled phone connection never fails by itself
      ...(body !== undefined && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
  } catch (error) {
    if ((error as Error).name === 'TimeoutError') throw new ApiError(0, 'That took too long. Try again.');
    throw new ApiError(0, 'Could not reach the server. Check your connection.');
  }
  const data = await response.json().catch(() => null) as (T & { error?: string }) | null;
  if (!response.ok || !data) throw new ApiError(response.status, data?.error ?? `The server had a problem (${response.status}).`);
  return data;
}

export const checkSession = () => call('login');
export const login = (passcode: string) => call('login', { passcode });
export const gradeAnswer = (request: GradeRequest) => call<Grade>('grade', request, 30);

export async function transcribe(clip: Blob): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new ApiError(0, 'The recording could not be read. Record it again.'));
    reader.readAsDataURL(clip);
  });
  const { text } = await call<{ text: string }>('transcribe', { audio: dataUrl.slice(dataUrl.indexOf(',') + 1), type: clip.type }, 30);
  if (!text) throw new ApiError(204, 'Nothing was heard. Try again a little closer to the phone.');
  return text;
}

export const roleplayReply = (scene: string, turns: Turn[]) => call<Reply>('roleplay', { task: 'reply', scene, turns }, 30);
export const roleplayReview = (scene: string, turns: Turn[]) => call<RoleplayReview>('roleplay', { task: 'review', scene, turns });

export const learn = (request: LearningRequest) => call<{ result: LearningResult; model: string }>('learn', request);

export const situation = (about: string, audience: Audience) => call<{ sentences: Suggestion[]; model: string }>('situation', { about, audience });

const LAST_BACKUP = 'lastOnlineBackup';
const ATTEMPTS_SENT = 'attemptsSentUpTo';
const UNSAVED = 'changedSinceBackup';
const BATCH = 500; // records of each kind per request, to stay well under Vercel's 4.5 MB

export const hasSynced = () => !!lastBackup() || localStorage.getItem(PULLED_KEY) !== null;
export const lastBackup = () => localStorage.getItem(LAST_BACKUP);
export const needsBackup = () => localStorage.getItem(UNSAVED) !== null;
export const markChanged = () => localStorage.setItem(UNSAVED, crypto.randomUUID());
/** After an import: old attempts may have arrived that the online copy has never seen. */
export const resendAttempts = () => {
  localStorage.removeItem(ATTEMPTS_SENT);
  markChanged(); // so that a backup already under way does not put the date back
};

/** Sends all phrases and schedules, and the attempts not sent before. The server skips any it has. */
export async function backUpOnline(read: () => Promise<Collection>): Promise<string> {
  const change = localStorage.getItem(UNSAVED);
  const started = new Date().toISOString();
  const sent = localStorage.getItem(ATTEMPTS_SENT);
  // Clocks get corrected, so go back a day further, and send everything if that date is still to come.
  const since = sent && sent <= started ? new Date(Date.parse(sent) - 86_400_000).toISOString() : '';
  const data = await read(); // after the lines above, so anything saved from here on is noticed
  const all = { ...data, attempts: data.attempts.filter((a) => a.at >= since) };
  const part = (i: number): Collection => ({
    items: all.items.slice(i, i + BATCH), schedules: all.schedules.slice(i, i + BATCH), attempts: all.attempts.slice(i, i + BATCH),
  });
  for (let i = 0; i < Math.max(all.items.length, all.schedules.length, all.attempts.length); i += BATCH) await call('backup', part(i));
  localStorage.setItem(LAST_BACKUP, started);
  if (localStorage.getItem(UNSAVED) === change) { // nothing was saved or imported meanwhile
    localStorage.setItem(ATTEMPTS_SENT, started);
    localStorage.removeItem(UNSAVED);
  }
  return started;
}

/** What is online, or only what arrived there since a time by its own clock. */
async function download(since = ''): Promise<{ found: Record<keyof Collection, unknown[]>; at: string }> {
  const found: Record<keyof Collection, unknown[]> = { items: [], schedules: [], attempts: [] };
  let after: string | null = '';
  let at = '';
  while (after !== null) {
    const page: { records: { key: string; record: unknown }[]; next: string | null; at: string } = await call(`backup?after=${encodeURIComponent(after)}&since=${encodeURIComponent(since)}`);
    for (const { key, record } of page.records) found[key.split('/')[0] as keyof Collection]?.push(record);
    at ||= page.at; // from the first page: anything saved while the rest downloads is fetched next time
    after = page.next;
  }
  return { found, at };
}

export async function fetchBackup(): Promise<Collection> {
  const { found } = await download();
  if (!found.items.length) throw new Error('There is no online backup yet.');
  return parseCollection({ ...EMPTY, ...found });
}

const OVERLAP = 5 * 60_000; // a slow upload can arrive a little out of order

/** Fetches what other devices have saved since the last time. True when something here changed. */
export async function pullOnline(merge: (incoming: Collection) => Promise<boolean>): Promise<boolean> {
  const from = localStorage.getItem(PULLED_KEY);
  const { found, at } = await download(from ?? '');
  const { records, skipped } = readableOnly(found);
  const changed = records.items.length + records.schedules.length + records.attempts.length > 0 && await merge(records);
  // Not moved on after something from a newer version of the app, which is asked for again once this one updates,
  // nor when the database was created anew meanwhile, which clears the date so that everything is fetched.
  if (!skipped && localStorage.getItem(PULLED_KEY) === from && Number.isFinite(Date.parse(at))) localStorage.setItem(PULLED_KEY, new Date(Date.parse(at) - OVERLAP).toISOString());
  return changed;
}

/** Sends what was just saved, so another device can have it straight away. The full backup stays due, in case this fails. */
export async function pushOnline(records: Partial<Collection>): Promise<void> {
  const all = { ...EMPTY, ...records };
  if (!lastBackup() || all.items.length + all.schedules.length + all.attempts.length > BATCH) return;
  await call('backup', all);
}
