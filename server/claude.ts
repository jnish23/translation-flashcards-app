import Anthropic from '@anthropic-ai/sdk';
import { HttpError } from './auth.js';

export const DEFAULT_MODEL = 'claude-haiku-5-5';

export interface Usage { input: number; output: number }

export async function askClaude({ system, user, schema, seconds = 50, model = process.env.CLAUDE_MODEL || DEFAULT_MODEL }: {
  system: string; user: string; schema?: Record<string, unknown>; seconds?: number; model?: string;
}): Promise<{ text: string; model: string; usage: Usage }> {
  if (!process.env.ANTHROPIC_API_KEY) throw new HttpError(503, 'The server has no ANTHROPIC_API_KEY yet.');
  // No silent retries: someone is waiting, and can press the button again.
  const client = new Anthropic({ timeout: seconds * 1000, maxRetries: 0 });
  let message;
  try {
    message = await client.messages.create({
      model,
      max_tokens: 8192, // thinking counts toward this, so leave room for both
      system,
      messages: [{ role: 'user', content: user }],
      output_config: { effort: 'low', ...(schema && { format: { type: 'json_schema', schema } }) },
    });
  } catch (error) {
    if (!(error instanceof Anthropic.APIError)) throw error;
    console.error(error);
    if (/credit balance/i.test(error.message)) throw new HttpError(502, 'Your Claude API credit has run out.');
    if (error.status === 401 || error.status === 403) throw new HttpError(502, 'The server\'s Claude API key was rejected.');
    if (error.status === 429 || error.status === 529) throw new HttpError(503, 'Claude is busy right now. Try again in a moment.');
    throw new HttpError(502, 'Could not get an answer from Claude. Try again.');
  }
  if (message.stop_reason !== 'end_turn') {
    console.error('Unusable response:', message.stop_reason);
    throw new HttpError(502, 'Claude did not finish its answer. Try again.');
  }
  return {
    text: message.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join(''),
    model: message.model,
    usage: { input: message.usage.input_tokens, output: message.usage.output_tokens },
  };
}
