import { guarded } from '../server/http.js';
import { roleplay } from '../server/roleplay.js';

export const POST = guarded((body) => roleplay(body));
