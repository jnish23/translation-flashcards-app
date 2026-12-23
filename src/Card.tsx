import { useEffect, useRef, useState } from 'react';
import { Volume2 } from 'lucide-react';
import { AnswerInput } from './AnswerInput';
import { gradeAnswer } from './api';
import { AUDIENCE_LABEL, hintFor, mainIssue, ratingFor, soundsDifferent } from './grading';
import { type Pattern, patternOf, requiredForm } from './patterns';
import { Playback } from './Recorder';
import { romajiToKana } from './romaji';
import { say } from './speech';
import type { Attempt, Grade, GradeIssue, Item, Rating } from './types';
import { focusNew, useAnswer } from './useAnswer';

const VERDICT: Record<Rating, string> = {
  good: 'Natural and correct',
  hard: 'Understood, with something to fix',
  again: 'Not quite',
};
const RATINGS: [Rating, string][] = [['again', 'Again'], ['hard', 'Hard'], ['good', 'Good']];
const ISSUE_LABEL = { error: 'Mistake', register: 'Wrong tone for this listener', style: 'Optional: another way' };

export const QUIET_CHANGE = 'This version sounds different from yours. Compare them: a mistake may have been fixed without saying so.';

// Punctuation and spacing are never part of a correction.
const bare = (s: string) => s.normalize('NFKC').replace(/[\s\p{P}]/gu, '');

export function VerifiedBadge({ item }: { item: Item }) {
  return item.verified_by
    ? <span className="tag tag--verified">Checked by {item.verified_by}</span>
    : <span className="tag tag--unverified">Unverified</span>;
}

export function HearIt({ text }: { text: string }) {
  return 'speechSynthesis' in window && <button type="button" className="export-btn hear" onClick={() => say(text)}><Volume2 size={18} aria-hidden="true" /> Hear it</button>;
}

function Reference({ item, label }: { item: Item; label: string }) {
  return (
    <section className="reference">
      <p className="review-card__label">{label} <VerifiedBadge item={item} /></p>
      <p className="reference__japanese" lang="ja">{item.kanji}</p>
      <p lang="ja">{item.reading}</p>
      <HearIt text={item.kanji} />
      <p className="review-card__nuance">{item.nuance}</p>
    </section>
  );
}

export function PatternParts({ pattern }: { pattern: Pattern }) {
  return (
    <>
      <ol>{pattern.build.map((part) => <li key={part}>{part}</li>)}</ol>
      <p>{pattern.hook}</p>
    </>
  );
}

/** Shared with the role-play review. */
export function Issues({ issues }: { issues: GradeIssue[] }) {
  return issues.length > 0 && (
    <ul className="feedback-list">
      {issues.map((issue, i) => (
        <li key={i}>
          <span className={`feedback-label feedback-label--${issue.kind}`}>{ISSUE_LABEL[issue.kind]}</span>
          <p className="feedback-change"><span lang="ja">{issue.original}</span> → <span lang="ja">{issue.replacement}</span></p>
          <p>{issue.explanation}</p>
        </li>
      ))}
    </ul>
  );
}

export type Result = Pick<Attempt, 'answer' | 'heard' | 'grade' | 'rating' | 'suggested'>;

export function Card({ item, production, tag, left, repair, onTeach, onNext }: {
  item: Item;
  production: boolean;
  tag?: string; // what kind of question this is, when it is not an ordinary one
  left?: string;
  repair: boolean; // let the learner fix a mistake out loud before showing the fix
  onTeach?: () => void; // in place of "show me": teach it instead
  onNext: (result: Result) => Promise<boolean>;
}) {
  const input = useAnswer();
  const { answer, setAnswer, clip, heard, transcribing, setError } = input;
  const [phase, setPhase] = useState<'ask' | 'grading' | 'repair' | 'answered'>('ask');
  const [grade, setGrade] = useState<Grade | null>(null);
  const [rating, setRating] = useState<Rating | null>(null);
  const [hinted, setHinted] = useState(false);
  const [saving, setSaving] = useState(false);
  const pattern = patternOf(item);
  const avoided = grade?.uses_required_form === false && grade.conveys_intent;
  const issue = mainIssue(grade);
  const result = useRef<HTMLHeadingElement>(null);

  useEffect(() => { if (phase === 'answered' || phase === 'repair') result.current?.focus(); }, [phase]);

  /** With a hint it was remembered with help, so it is never better than Hard. */
  const suggest = (g: Grade): Rating => (hinted && ratingFor(g) === 'good' ? 'hard' : ratingFor(g));

  async function check() {
    const typed = romajiToKana(answer).trim();
    if (!typed || phase !== 'ask' || transcribing) return;
    setAnswer(typed);
    setPhase('grading');
    setError('');
    try {
      const { prompt, context, audience, kanji } = item;
      const next = await gradeAnswer({ prompt, context, audience, reference: kanji, answer: typed, form: requiredForm(item), spoken: heard !== null });
      setGrade(next);
      setRating(suggest(next));
      setPhase(repair && mainIssue(next)?.original.trim() ? 'repair' : 'answered');
    } catch (err) {
      setError((err as Error).message);
      setPhase('ask');
    }
  }

  function reveal(suggestion: Rating | null) {
    setError('');
    setRating(suggestion);
    setPhase('answered');
  }

  /** Back to the transcript. Nothing is saved until Next, so the wrong grade leaves no trace. */
  function misheard() {
    setGrade(null);
    setRating(null);
    setPhase('ask');
  }

  async function next() {
    if (!rating || saving) return;
    setSaving(true);
    if (!await onNext({ answer: answer.trim(), heard, grade, rating, suggested: grade && suggest(grade) })) setSaving(false);
  }

  const said = (
    <>
      {answer.trim() && <p><strong>You:</strong> <span lang="ja">{answer.trim()}</span></p>}
      {heard !== null && <button type="button" className="export-btn" disabled={saving} onClick={misheard}>It misheard me, fix the text</button>}
    </>
  );
  const corrected = !!grade && (!grade.conveys_intent || !!issue);
  const changed = !!grade && !corrected && soundsDifferent(answer, grade.improved.reading);
  const rewritten = !!grade && bare(grade.improved.kanji) !== bare(answer) && (
    <div className="reference">
      <p className="review-card__label">{corrected || changed ? 'Your sentence, fixed' : 'Your sentence in normal writing'} <span className="tag tag--unverified">Unverified</span></p>
      <p className="reference__japanese" lang="ja">{grade.improved.kanji}</p>
      <p lang="ja">{grade.improved.reading}</p>
      <HearIt text={grade.improved.kanji} />
    </div>
  );
  const others = grade?.issues.filter((i) => i !== issue) ?? [];

  return (
    <div className="review-session">
      <div className="review-header">
        <span>
          {item.audience && <span className={`tag tag--${item.audience}`}>To: {AUDIENCE_LABEL[item.audience]}</span>}
          {tag && <span className="tag">{tag}</span>}
        </span>
        <span className="review-counter">{left}</span>
      </div>

      <div className="review-card">
        {item.context && <p className="review-card__context">{item.context}</p>}
        <p className="review-card__label">{production ? 'Say this in Japanese' : 'What does this mean?'}</p>
        {production
          ? <p className="review-card__prompt">{item.prompt}</p>
          : <p className="review-card__kanji-front" lang="ja">{item.kanji}</p>}
        {pattern && production && (onTeach
          ? <p className="form-hint">Use <strong lang="ja">{pattern.form}</strong></p>
          : (
            <details className="form-hint">
              <summary>{pattern.register ? 'Think about who is listening' : <>Use <span lang="ja">{pattern.form}</span></>}</summary>
              <PatternParts pattern={pattern} />
            </details>
          ))}

        {(phase === 'ask' || phase === 'grading') && production && (
          <AnswerInput input={input} disabled={phase !== 'ask'} onSubmit={() => void check()}
            onError={<button type="button" className="export-btn" onClick={() => reveal(null)}>Compare it myself</button>}>
            <button className="translate-btn" disabled={!answer.trim() || phase !== 'ask' || transcribing}>{phase === 'grading' ? 'Checking…' : 'Check my answer'}</button>
          </AnswerInput>
        )}
        {phase === 'ask' && production && !transcribing && (onTeach
          ? <button type="button" className="show-answer-btn" onClick={onTeach}>I don't know this one yet, teach me</button>
          : (
            <div className="phrase__actions">
              {hinted
                ? <p ref={focusNew} tabIndex={-1}>It starts with <strong lang="ja">{hintFor(item.reading)}…</strong></p>
                : item.reading && <button type="button" className="show-answer-btn" onClick={() => setHinted(true)}>Give me a hint</button>}
              <button type="button" className="show-answer-btn" onClick={() => reveal('again')}>I don't know, show me</button>
            </div>
          ))}

        {phase !== 'answered' && !production && (
          <div className="review-card__action"><button className="show-answer-btn" onClick={() => reveal(null)}>Show answer</button></div>
        )}

        {phase === 'repair' && issue && (
          <div className="answer-result">
            <h2 ref={result} tabIndex={-1} className="verdict verdict--hard">Nearly. Can you fix it yourself?</h2>
            {said}
            <p>{issue.kind === 'register' ? 'The tone is wrong for this listener here:' : 'Something is off here:'} <strong lang="ja">{issue.original}</strong></p>
            <p>Say the whole sentence again out loud, fixed.</p>
            <button className="translate-btn" onClick={() => setPhase('answered')}>I said it, show me the fix</button>
          </div>
        )}

        {phase === 'answered' && (
          <div className="answer-result">
            <h2 ref={result} tabIndex={-1} className={grade ? `verdict verdict--${ratingFor(grade)}` : 'verdict'}>
              {avoided ? <>Now try it with <span lang="ja">{pattern?.form}</span></> : grade ? VERDICT[ratingFor(grade)] : production ? 'Compare with this' : item.prompt}
            </h2>
            {said}
            {changed && <p className="verdict verdict--hard">{QUIET_CHANGE}</p>}
            {(corrected || changed) && rewritten}
            {issue && <Issues issues={[issue]} />}
            {(!grade || avoided) && <Reference item={item} label={grade ? 'One way to say it' : 'Answer'} />}
            {grade && !issue && <p>{grade.feedback}</p>}

            <fieldset className="rating-choice">
              <legend>{hinted ? 'With a hint, Hard is the most it counts for.' : grade ? 'Disagree with the grade? Change it.' : 'How did it go?'}</legend>
              <div className="review-rating">
                {RATINGS.filter(([value]) => !hinted || value !== 'good').map(([value, label]) => (
                  <button key={value} type="button" className={`rating-btn rating-btn--${value}`} aria-pressed={rating === value} onClick={() => setRating(value)}>{label}</button>
                ))}
              </div>
            </fieldset>
            <button className="translate-btn next-btn" disabled={!rating || saving} onClick={() => void next()}>Next</button>
            {(grade || clip) && (
              <details className="more">
                <summary>{grade ? 'More: another way to say it, and what yours meant' : 'Your recording'}</summary>
                {clip && <Playback clip={clip} />}
                {grade && (
                  <>
                    {issue && <p>{grade.feedback}</p>}
                    <p><strong>What you said:</strong> {grade.meaning}</p>
                    <Issues issues={others} />
                    {!corrected && !changed && rewritten}
                    {!avoided && <Reference item={item} label="One way to say it" />}
                  </>
                )}
              </details>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
