import type { Collection } from './backup.js';
import { EMPTY, parseCollection } from './backup.js';
import type { Reply, Turn } from './scenes.js';
import type { Grade, GradeRequest, LearningRequest, LearningResult, RoleplayReview } from './types.js';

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

const LAST_BACKUP = 'lastOnlineBackup';
const ATTEMPTS_SENT = 'attemptsSentUpTo';
const UNSAVED = 'changedSinceBackup';
const BATCH = 500; // records of each kind per request, to stay well under Vercel's 4.5 MB

export const lastBackup = () => localStorage.getItem(LAST_BACKUP);
export const needsBackup = () => localStorage.getItem(UNSAVED) !== null;
export const markChanged = () => localStorage.setItem(UNSAVED, crypto.randomUUID());
/** After an import: old attempts may have arrived that the online copy has never seen. */
export const resendAttempts = () => localStorage.removeItem(ATTEMPTS_SENT);

/** Sends all phrases and schedules, and the attempts not sent before. The server skips any it has. */
export async function backUpOnline(read: () => Promise<Collection>): Promise<string> {
  const change = localStorage.getItem(UNSAVED);
  const since = localStorage.getItem(ATTEMPTS_SENT) ?? '';
  const started = new Date().toISOString();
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

export async function fetchBackup(): Promise<Collection> {
  const found: Record<string, unknown[]> = { items: [], schedules: [], attempts: [] };
  let after: string | null = '';
  while (after !== null) {
    const page: { records: { key: string; record: unknown }[]; next: string | null } = await call(`backup?after=${encodeURIComponent(after)}`);
    for (const { key, record } of page.records) found[key.split('/')[0]]?.push(record);
    after = page.next;
  }
  if (!found.items.length) throw new Error('There is no online backup yet.');
  return parseCollection({ ...EMPTY, ...found });
}
