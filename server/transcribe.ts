import { HttpError } from './auth.js';
import { str } from './http.js';
import { RIVALS } from '../src/speechPairs.js';

const MODEL = 'gemini-transcribe-1';
// What phones record, and the names Gemini uses for them. It does not list Safari's audio/mp4.
const TYPES: Record<string, string> = { 'audio/webm': 'audio/webm', 'audio/mp4': 'audio/m4a', 'audio/ogg': 'audio/ogg' };

// For general models. The examples are deliberately not sentences or patterns from the speech test.
const BY_EAR = `You write down recordings of a learner of Japanese so that a teacher can check their grammar.
Write every sound you hear, in order, in hiragana only.
Some recordings contain a wrong particle or a wrong verb or adjective ending. Others are perfectly correct. Never correct, complete or smooth anything: およいました stays およいました, かわいいくて stays かわいいくて. Never add a mistake that was not said.
When the sound and the grammar disagree, trust the sound.
Spell the particles は, を and へ in the usual way. Write numbers in hiragana. No spaces, punctuation, romaji or comments. If nobody speaks, write nothing.`;

/**
 * Nothing about the expected answer is ever sent: a hint would make the service hear
 * the right sentence instead of what was said.
 */
export async function transcribe(body: Record<string, unknown>): Promise<{ text: string }> {
  const data = str(body, 'audio', 3_000_000);
  const type = TYPES[str(body, 'type', 100).split(';')[0]];
  if (!type) throw new HttpError(400, 'This recording format is not supported.');
  const engine = body.engine ?? MODEL;
  if (engine !== MODEL && !Object.hasOwn(RIVALS, engine as string)) throw new HttpError(400, 'Unknown transcriber.');
  const audio = { type: 'audio', data, mime_type: type };
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new HttpError(503, 'Speaking is not set up yet: the server has no GEMINI_API_KEY. You can still type.');

  let response: Response;
  try {
    response = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
      method: 'POST',
      signal: AbortSignal.timeout(25_000), // below the app's 30 s
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        model: engine,
        ...(engine === MODEL
          // "smart" mode tidies grammar, which would hide mistakes.
          ? { input: [audio], generation_config: { transcription_config: { language_codes: ['ja-JP'], mode: 'verbatim' } } }
          // Helium thinks hard by default and ran past the time limit. More thinking could also mean more tidying.
          : { system_instruction: BY_EAR, input: [{ type: 'text', text: 'Write down this recording.' }, audio], generation_config: { thinking_level: 'minimal' } }),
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
    if (response.status === 429) throw new HttpError(429, 'The Gemini limit or credit has run out for now. You can still type.');
    throw new HttpError(502, `That recording could not be transcribed (Gemini error ${response.status}). Try again.`);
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
