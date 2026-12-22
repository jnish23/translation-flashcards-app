import type { Audience, Grade, GradeIssue, GradeRequest } from '../src/types.js';
import { GRADE_PROMPT, GRADE_SCHEMA, GRADER_VERSION, gradeInput } from '../src/grading.js';
import { HttpError } from './auth.js';
import { askClaude, type Usage } from './claude.js';
import { str } from './http.js';

// Room for anything Translate or the old version could save.
const SAVED_TEXT = 4000;

export function gradeRequest(body: Record<string, unknown>): GradeRequest {
  const audience = body.audience ?? null;
  if (audience !== null && !['child', 'friend', 'stranger'].includes(audience as string)) throw new HttpError(400, 'Unknown audience.');
  return {
    prompt: str(body, 'prompt', SAVED_TEXT),
    context: str(body, 'context', SAVED_TEXT, false),
    audience: audience as Audience | null,
    reference: str(body, 'reference', SAVED_TEXT),
    answer: str(body, 'answer', 500),
    spoken: body.spoken === true,
  };
}

type RawIssue = GradeIssue & { original_reading: string; replacement_reading: string };

// Katakana and hiragana count as the same sound.
const sound = (s: string) => s.normalize('NFKC').replace(/[\s\p{P}]/gu, '').replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

/**
 * The model sometimes marks a kanji that only looks different, though the prompt forbids it.
 * Spoken, that is the transcriber's doing and is dropped. Typed, it is shown but costs nothing.
 */
function settleIssue({ original_reading, replacement_reading, ...issue }: RawIssue, spoken: boolean): GradeIssue[] {
  const heard = sound(original_reading);
  if (!heard || heard !== sound(replacement_reading)) return [issue];
  return spoken ? [] : [{ ...issue, kind: 'style', severity: 'minor' }];
}

/** The schema is not guaranteed on every model, so check the shape before the app relies on it. */
export function parseGrade(text: string, spoken: boolean): Omit<Grade, 'model' | 'prompt_version'> {
  const bad = () => new HttpError(502, 'The grade came back incomplete. Try again.');
  let g;
  try { g = JSON.parse(text); } catch { throw bad(); }
  const isText = (v: unknown) => typeof v === 'string';
  const ok = g && isText(g.meaning) && typeof g.conveys_intent === 'boolean' && isText(g.feedback)
    && g.improved && isText(g.improved.kanji) && isText(g.improved.reading) && isText(g.improved.romaji)
    && Array.isArray(g.issues) && g.issues.every((i: RawIssue | null) => i && isText(i.original) && isText(i.replacement) && isText(i.original_reading) && isText(i.replacement_reading) && isText(i.explanation)
      && ['error', 'register', 'style'].includes(i.kind) && ['minor', 'major'].includes(i.severity));
  if (!ok) throw bad();
  return { ...g, issues: g.issues.flatMap((i: RawIssue) => settleIssue(i, spoken)) };
}

export async function grade(request: GradeRequest, model?: string): Promise<{ grade: Grade; usage: Usage }> {
  const result = await askClaude({ system: GRADE_PROMPT, user: gradeInput(request), schema: GRADE_SCHEMA, seconds: 25, model });
  return { grade: { ...parseGrade(result.text, request.spoken), model: result.model, prompt_version: GRADER_VERSION }, usage: result.usage };
}
