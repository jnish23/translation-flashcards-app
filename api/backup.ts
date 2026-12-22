import { readBackup, saveBackup } from '../server/backup.js';
import { guarded } from '../server/http.js';

export const GET = guarded(({ after }) => readBackup(typeof after === 'string' ? after : ''));
export const POST = guarded((body) => saveBackup(body));
