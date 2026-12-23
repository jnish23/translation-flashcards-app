import type { Audience, Grade, GradeIssue, GradeRequest } from '../src/types.js';
import { GRADE_PROMPT, GRADE_SCHEMA, GRADER_VERSION, gradeInput, hiragana } from '../src/grading.js';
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
    form: body.form == null ? null : str(body, 'form', 100),
    spoken: body.spoken === true,
  };
}

export type RawIssue = GradeIssue & { original_reading: string; replacement_reading: string };

/**
 * The model sometimes marks a kanji that only looks different, though the prompt forbids it.
 * Spoken, that is the transcriber's doing and is dropped. Typed, it is shown but costs nothing.
 */
export function settleIssue({ original_reading, replacement_reading, ...issue }: RawIssue, spoken: boolean): GradeIssue[] {
  const heard = hiragana(original_reading);
  if (!heard || heard !== hiragana(replacement_reading)) return [issue];
  return spoken ? [] : [{ ...issue, kind: 'style', severity: 'minor' }];
}

const isText = (v: unknown) => typeof v === 'string';
export const isIssue = (i: RawIssue | null) => !!i && isText(i.original) && isText(i.replacement) && isText(i.original_reading) && isText(i.replacement_reading) && isText(i.explanation)
  && ['error', 'register', 'style'].includes(i.kind) && ['minor', 'major'].includes(i.severity);
export const isSentence = (s: Record<string, unknown> | null) => !!s && isText(s.kanji) && isText(s.reading) && isText(s.romaji);

/** The schema is not guaranteed on every model, so check the shape before the app relies on it. */
export function parseGrade(text: string, spoken: boolean): Omit<Grade, 'model' | 'prompt_version'> {
  const bad = () => new HttpError(502, 'The grade came back incomplete. Try again.');
  let g;
  try { g = JSON.parse(text); } catch { throw bad(); }
  const ok = g && isText(g.meaning) && typeof g.conveys_intent === 'boolean' && typeof g.uses_required_form === 'boolean' && isText(g.feedback)
    && isSentence(g.improved) && Array.isArray(g.issues) && g.issues.every(isIssue);
  if (!ok) throw bad();
  const { written: _, ...kept } = g;
  return { ...kept, issues: g.issues.flatMap((i: RawIssue) => settleIssue(i, spoken)) };
}

export async function grade(request: GradeRequest, model?: string): Promise<{ grade: Grade; usage: Usage }> {
  const result = await askClaude({ system: GRADE_PROMPT, user: gradeInput(request), schema: GRADE_SCHEMA, seconds: 25, model });
  return { grade: { ...parseGrade(result.text, request.spoken), model: result.model, prompt_version: GRADER_VERSION }, usage: result.usage };
}
