import { HttpError } from './auth.js';
import { str } from './http.js';

const MODEL = 'gemini-transcribe-1';
// What phones record, and the names Gemini uses for them. It does not list Safari's audio/mp4.
const TYPES: Record<string, string> = { 'audio/webm': 'audio/webm', 'audio/mp4': 'audio/m4a', 'audio/ogg': 'audio/ogg' };

/**
 * Nothing about the expected answer is ever sent: a hint would make the service hear
 * the right sentence instead of what was said.
 */
export async function transcribe(body: Record<string, unknown>): Promise<{ text: string }> {
  const data = str(body, 'audio', 3_000_000);
  const type = TYPES[str(body, 'type', 100).split(';')[0]];
  if (!type) throw new HttpError(400, 'This recording format is not supported.');
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new HttpError(503, 'Speaking is not set up yet: the server has no GEMINI_API_KEY. You can still type.');

  let response: Response;
  try {
    response = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
      method: 'POST',
      signal: AbortSignal.timeout(25_000), // below the app's 30 s
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        model: MODEL,
        input: [{ type: 'audio', data, mime_type: type }],
        // "smart" mode tidies grammar, which would hide mistakes.
        generation_config: { transcription_config: { language_codes: ['ja-JP'], mode: 'verbatim' } },
        store: false, // otherwise Google keeps the recording for 55 days
      }),
    });
  } catch (error) {
    console.error(error);
    throw new HttpError(502, 'The transcription service did not answer. Try again.');
  }
  const text = await response.text();
  if (!response.ok) {
    console.error('Transcription failed:', response.status, text.slice(0, 500));
    if (response.status === 401 || response.status === 403 || /api.key/i.test(text)) throw new HttpError(502, 'The server\'s Gemini API key was rejected.');
    if (response.status === 429) throw new HttpError(503, 'The Gemini limit or credit has run out for now. You can still type.');
    throw new HttpError(502, 'That recording could not be transcribed. Try again.');
  }
  return { text: parseTranscript(text) };
}

/** An empty string means nothing was heard. */
export function parseTranscript(json: string): string {
  interface Step { type?: string; content?: { type?: string; text?: unknown }[] }
  let result: { status?: string; steps?: Step[] } | null;
  try { result = JSON.parse(json); } catch { result = null; }
  if (result?.status !== 'completed' || !Array.isArray(result.steps)) {
    console.error('Unusable transcription:', json.slice(0, 500));
    throw new HttpError(502, 'The transcription came back incomplete. Try again.');
  }
  return result.steps.filter((s) => s.type === 'model_output').flatMap((s) => s.content ?? [])
    .flatMap((c) => (c.type === 'text' && typeof c.text === 'string' ? [c.text] : [])).join('').trim();
}
