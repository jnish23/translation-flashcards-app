import { guarded } from '../server/http.js';
import { transcribe } from '../server/transcribe.js';

export const POST = guarded((body) => transcribe(body));
