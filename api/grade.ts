import { grade, gradeRequest } from '../server/grade.js';
import { guarded } from '../server/http.js';

export const POST = guarded(async (body) => (await grade(gradeRequest(body))).grade);
