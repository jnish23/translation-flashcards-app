import { guarded } from '../server/http.js';
import { situation } from '../server/situation.js';

export const POST = guarded((body) => situation(body));
