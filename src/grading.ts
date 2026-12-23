import type { Audience, Grade, GradeRequest, Rating } from './types.js';

// Bump whenever GRADE_PROMPT or GRADE_SCHEMA changes, then run `npm run eval:grader`.
export const GRADER_VERSION = 'g5';

export const AUDIENCE_LABEL: Record<Audience, string> = {
  child: 'Child',
  friend: 'Friend',
  stranger: 'Adult stranger',
};

export const AUDIENCE_NOTE: Record<Audience, string> = {
  child: 'speaking to my own toddler (about 2 years old), warm plain-form family speech',
  friend: 'speaking to a friend, casual plain-form speech',
  stranger: 'speaking to an adult I do not know well, such as another parent at the park, polite です/ます speech',
};

// Used by the role-play review too, so both judge the same way.
export const JUDGING = `REGISTER
- Child: plain, warm speech is right. Baby words (おてて, ねんね) are natural but never required. です/ます to one's own toddler is a minor register issue at most; ～ましょう is normal and not an issue.
- Friend: plain form is right. Polite form is a minor register issue.
- Adult stranger: です/ます is right. Plain form is a register issue: minor if merely too casual, major if rude or commanding.
- Unknown audience: do not judge register.

ISSUES
List only real issues, each with the exact wording, a replacement, how each of those two sounds in hiragana, and a short reason.
- kind "error": wrong grammar, conjugation, particle or word.
- kind "register": wrong level for this listener.
- kind "style": correct already, but another wording is more common. Style is optional advice and never counts against the learner. If a Japanese adult would not form the phrase that way, it is an "error", however small and however clear the meaning: a missing な or an extra の is an error.
- severity "major": it changes or blocks the meaning, or would offend. severity "minor": still clearly understood. Style is always "minor".
Do not invent issues. If the answer is fine, return an empty list. When unsure whether something is wrong, use "style".`;

export const GRADE_PROMPT = `You grade one spoken-style Japanese answer from an English-speaking learner (JLPT N4-N3). Explain in plain English.

You receive JSON: the situation, who is being spoken to, the English meaning to express, one reference answer, whether the learner spoke or typed, and the learner's answer.

ACCEPT ANY NATURAL ANSWER
- The reference is only one of many correct answers. Never mark something down for differing from it.
- Judge whether a Japanese adult would really say this to this person in this situation. Different vocabulary, word order, sentence endings, dropped particles that are normally dropped in speech, and contractions (てる, ちゃう, なきゃ) are all fine.
- Do not demand details the English only implies. Do not reward or require extra politeness.
- Judge how the answer sounds, not how it is written. If it would be right read aloud, it is right. Writing never affects conveys_intent.
- "spoken": the text is an automatic transcript. A machine chose the kanji, so a wrong kanji with the same reading (暑い for 熱い) is not the learner's mistake. Read it as the word that fits, and do not mention it in issues, meaning or feedback. This covers identical readings only. A word that sounds even slightly different (飲む for 読む) is a real mistake: grade what the transcript says, and never assume it was misheard, even when you can guess the intended word.
- A spoken answer usually arrives in hiragana with no spaces, which makes mistakes easy to miss. Work from "written", and check every particle, verb ending and joining word in it.
- "typed": a kanji that means something else but sounds the same (暑い for 熱い) is a "style" issue, so the learner sees it without losing marks.
- Never report kana instead of kanji, spacing, punctuation, numerals or romaji spelling.
- If the learner replaces a name in brackets with any name, that is correct.

${JUDGING}

REQUIRED FORM
- "required_form" is a grammar form the learner is drilling, or null when any natural answer will do.
- uses_required_form: true if the answer attempts that form, including its polite, casual or contracted versions, even if it is built wrongly. List a wrongly built form as an "error". False if the answer avoids the form. True when required_form is null.
- Avoiding the form is not a mistake: never list it as an issue. Say in the feedback how the sentence sounds with the form.

OTHER FIELDS
- written: fill this in first. The learner's answer in normal Japanese writing, with kanji and spaces between words. Keep every sound exactly, mistakes included: いくたとき becomes 行くた とき, never 行った とき.
- meaning: what the answer actually says, in English, including any mistake that changes it.
- conveys_intent: true if the listener would understand the intended message. False if the meaning is different, opposite, or an essential part is missing, or if the answer is not Japanese.
- improved: the learner's own sentence with the smallest changes that fix the errors and register issues. If there are none, return the learner's sentence unchanged, in normal Japanese script with the kanji that fit the meaning. Do not swap in the reference. reading is all kana; romaji is lowercase Hepburn.
- feedback: one or two encouraging, specific sentences. No filler.`;

/** The bare sound of a text that is already in kana: no spaces or punctuation, and katakana as hiragana. */
export const hiragana = (s: string) => s.normalize('NFKC').replace(/[\s\p{P}]/gu, '').replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

/**
 * True when a "corrected" sentence sounds different from what was said. With no issue listed, that means
 * the model quietly fixed something. Only possible for an answer in plain kana, which is how speech arrives.
 */
export function soundsDifferent(answer: string, reading: string): boolean {
  // は/わ, を/お, へ/え and long vowels are written differently by different transcribers.
  const sound = (s: string) => hiragana(s).replace(/わ/g, 'は').replace(/お/g, 'を').replace(/え/g, 'へ').replace(/ー/g, '');
  return /^[ぁ-ゖー]+$/.test(hiragana(answer)) && sound(answer) !== sound(reading);
}

const text = { type: 'string' } as const;

// Short required fields come last in each issue: long free text at the end can cut arrays short.
export const GRADE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['written', 'meaning', 'conveys_intent', 'uses_required_form', 'issues', 'improved', 'feedback'],
  properties: {
    written: text, // only so the model reads kana properly before judging; not kept
    meaning: text,
    conveys_intent: { type: 'boolean' },
    uses_required_form: { type: 'boolean' },
    issues: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['original', 'original_reading', 'replacement', 'replacement_reading', 'explanation', 'kind', 'severity'],
        properties: {
          original: text,
          original_reading: text,
          replacement: text,
          replacement_reading: text,
          explanation: text,
          kind: { type: 'string', enum: ['error', 'register', 'style'] },
          severity: { type: 'string', enum: ['minor', 'major'] },
        },
      },
    },
    improved: {
      type: 'object',
      additionalProperties: false,
      required: ['kanji', 'reading', 'romaji'],
      properties: { kanji: text, reading: text, romaji: text },
    },
    feedback: text,
  },
};

export function gradeInput(r: GradeRequest): string {
  return JSON.stringify({
    situation: r.context,
    speaking_to: r.audience ? AUDIENCE_NOTE[r.audience] : 'unknown',
    english_meaning: r.prompt,
    reference_answer: r.reference,
    required_form: r.form,
    answered_by: r.spoken ? 'spoken' : 'typed',
    learner_answer: r.answer,
  });
}

/** The rating comes from the listed issues, so a grade can never contradict its own explanation. */
export function ratingFor(grade: Pick<Grade, 'conveys_intent' | 'issues' | 'uses_required_form'>): Rating {
  const real = grade.issues.filter((i) => i.kind !== 'style');
  if (!grade.conveys_intent || grade.uses_required_form === false || real.some((i) => i.severity === 'major')) return 'again';
  return real.length ? 'hard' : 'good';
}

/** The first sounds of an answer: enough to get started, never the answer itself. */
export function hintFor(reading: string): string {
  const kana = [...reading.replace(/[\s\p{P}]/gu, '')];
  return kana.slice(0, Math.min(3, Math.max(1, Math.floor(kana.length / 3)))).join('');
}

/** The one to work on: a serious mistake before a small one. Style is never one. */
export const mainIssue = (grade: Pick<Grade, 'issues'> | null) => {
  const real = grade?.issues.filter((i) => i.kind !== 'style') ?? [];
  return real.find((i) => i.severity === 'major') ?? real[0];
};
