export interface TranslationOption {
  kanji: string;
  reading: string;
  romaji: string;
  register: string;
  nuance: string;
}

export interface TranslationResponse {
  options: TranslationOption[];
}

export type LearningTask = 'translate' | 'check';
export type InputMode = 'auto' | LearningTask;

export interface LearningRequest {
  task: InputMode;
  phrase: string;
  context: string;
}

export interface JapaneseCheckResponse {
  originalJapanese?: string;
  interpretation: string;
  interpretationNote: string;
  grammar: { verdict: 'correct' | 'needs_work' | 'uncertain'; explanation: string };
  naturalness: { verdict: 'natural' | 'needs_work' | 'uncertain'; explanation: string };
  meaningMatch: { verdict: 'matches' | 'differs' | 'uncertain' | 'not_provided'; explanation: string };
  corrections: { kind: 'error' | 'naturalness' | 'style'; original: string; replacement: string; explanation: string }[];
  recommendation: TranslationOption & { english: string };
  breakdown: { text: string; reading: string; explanation: string }[];
}

export type LearningResult =
  | { task: 'translate'; response: TranslationResponse }
  | { task: 'check'; response: JapaneseCheckResponse };

export type Audience = 'child' | 'friend' | 'stranger';
export type Direction = 'production' | 'recognition';
export type Rating = 'again' | 'hard' | 'good';

/**
 * One thing to be able to say. Content and provenance only, no scheduling.
 * Empty `kanji` means a note of something I couldn't say: it has no schedule until I approve some Japanese.
 */
export interface Item extends TranslationOption {
  id: string;
  prompt: string;
  context: string;
  audience: Audience | null; // null = saved before audiences existed
  source: 'starter' | 'ai' | 'me'; // who wrote the Japanese as it stands
  source_model: string | null;
  kind: 'part' | 'kanji' | 'word' | null; // set for the kanji section; empty = a phrase to say
  pattern: string | null; // the drill it belongs to, an id in src/patterns.ts
  verified_by: string | null; // null = no person has checked the Japanese
  verified_at: string | null;
  created_at: string;
  updated_at: string; // the newest version wins when two devices or a backup disagree
  deleted: boolean; // kept as a marker, so a restore cannot bring it back
}

/** FSRS state for one direction of one item. */
export interface Schedule {
  id: string;
  item_id: string;
  direction: Direction;
  stability: number | null; // null until the first review
  difficulty: number | null;
  last_review: string | null;
  reviews: number; // when two devices disagree, the one with more reviews behind it wins
  due_date: string;
  created_at: string;
}

export interface GradeIssue {
  original: string;
  replacement: string;
  explanation: string;
  kind: 'error' | 'register' | 'style';
  severity: 'minor' | 'major';
}

export interface Grade {
  meaning: string;
  conveys_intent: boolean;
  issues: GradeIssue[];
  improved: { kanji: string; reading: string; romaji: string };
  feedback: string;
  uses_required_form?: boolean; // absent in grades from before drills
  model: string;
  prompt_version: string;
}

/** Append-only review log. Never edited, so grades and disputes can be audited. */
export interface Attempt {
  id: string;
  schedule_id: string;
  item_id: string;
  at: string;
  answer: string;
  heard: string | null; // the transcript before any correction; null = typed
  grade: Grade | null; // null = self-graded
  suggested: Rating | null; // what the grader said, kept when disputed
  rating: Rating;
  disputed: boolean;
  scheduled: boolean; // false = same-day repeat, practice only; or, for a kanji card, its grade changed afterwards
  was_new: boolean;
}

/** What the review says about one thing the learner said in a role-play. */
export interface TurnReview {
  english: string; // what they meant, good as a card's prompt
  issues: GradeIssue[];
  improved: Grade['improved'];
}

export interface RoleplayReview { turns: TurnReview[]; went_well: string; next_time: string; model: string }

/** A sentence offered for something coming up. Nothing is saved until the learner picks it. */
export interface Suggestion { english: string; moment: string; kanji: string; reading: string; romaji: string; note: string }

export interface GradeRequest {
  prompt: string;
  context: string;
  audience: Audience | null;
  reference: string;
  answer: string;
  form: string | null; // a drill needs this form; null = any natural answer
  spoken: boolean; // the answer is a transcript, so its kanji are not the learner's choice
}

/** The version 1 record, still read from localStorage and old backups. */
export interface LegacyCard extends TranslationOption {
  id: string;
  card_type: Direction;
  prompt: string;
  context: string;
  repetitions: number;
  ease_factor: number;
  interval: number;
  due_date: string;
  created_at: string;
}
