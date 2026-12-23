import { readBackup, saveBackup } from '../server/backup.js';
import { guarded } from '../server/http.js';

export const GET = guarded(({ after, since }) => readBackup(String(after ?? ''), String(since ?? '')));
export const POST = guarded((body) => saveBackup(body));
