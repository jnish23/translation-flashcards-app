import { HttpError } from '../server/auth.js';
import { askClaude } from '../server/claude.js';
import { guarded, str } from '../server/http.js';
import { buildLearningPrompt, parseLearningResponse } from '../src/learning.js';
import type { InputMode } from '../src/types.js';

export const POST = guarded(async (body) => {
  const task = str(body, 'task', 20) as InputMode;
  if (!['auto', 'translate', 'check'].includes(task)) throw new HttpError(400, 'Unknown task.');
  const prompt = buildLearningPrompt({ task, phrase: str(body, 'phrase', 1000), context: str(body, 'context', 1000, false) });
  const answer = await askClaude(prompt);
  try {
    return { result: parseLearningResponse(answer.text, task), model: answer.model };
  } catch (error) {
    console.error(error);
    throw new HttpError(502, 'The answer came back incomplete. Try again.');
  }
});
