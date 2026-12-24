import { useEffect, useRef, useState } from 'react';
import { Volume2 } from 'lucide-react';
import { AnswerInput } from './AnswerInput';
import { gradeAnswer } from './api';
import { AUDIENCE_LABEL, hintFor, hiragana, mainIssue, ratingFor, soundsDifferent } from './grading';
import { HEARD, taskFor } from './heard';
import { type Pattern, patternOf, requiredForm } from './patterns';
import { Playback } from './Recorder';
import { romajiToKana } from './romaji';
import { hasVoice, hush, say, sayIfSeen } from './speech';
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

/** For what the learner has to understand by ear: play it again, or more slowly. */
export function ListenAgain({ text }: { text: string }) {
  return (
    <>
      <button type="button" className="export-btn" onClick={() => say(text)}><Volume2 size={18} aria-hidden="true" /> Hear it again</button>
      <button type="button" className="export-btn" onClick={() => say(text, 0.7)}>Slower</button>
    </>
  );
}

function Reference({ item, label, note = true }: { item: Item; label: string; note?: boolean }) {
  return (
    <section className="reference">
      <p className="review-card__label">{label} <VerifiedBadge item={item} /></p>
      <p className="reference__japanese" lang="ja">{item.kanji}</p>
      <p lang="ja">{item.reading}</p>
      <HearIt text={item.kanji} />
      {note && <p className="review-card__nuance">{item.nuance}</p>}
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

export type Then = 'aside' | 'remove'; // what else to do with a card that keeps slipping

export function Card({ item, production, tag, left, repair, faded = false, slips, onTeach, onKnown, onNext }: {
  item: Item;
  production: boolean;
  tag?: string; // what kind of question this is, when it is not an ordinary one
  left?: string;
  repair: boolean; // let the learner fix a mistake out loud, or say the right version from memory
  faded?: boolean; // the form has been learned, so it is no longer named and any natural answer counts
  slips?: { part: string | null }; // it keeps being missed. `part` is what was wrong the last time
  onTeach?: () => void; // in place of "show me": teach it instead
  onKnown?: () => void; // a new card may turn out to be known already
  onNext: (result: Result, then?: Then) => Promise<boolean>;
}) {
  const input = useAnswer();
  const { answer, setAnswer, clip, heard, transcribing, setError } = input;
  const [phase, setPhase] = useState<'ask' | 'grading' | 'repair' | 'answered' | 'memory'>('ask');
  const [grade, setGrade] = useState<Grade | null>(null);
  const [rating, setRating] = useState<Rating | null>(null);
  const [hinted, setHinted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [repaired, setRepaired] = useState(false);
  const [otherForm, setOtherForm] = useState(false); // a good answer to a faded card, without the form
  const [voice] = useState(hasVoice); // decided once, so words on screen are never taken away again
  const [read, setRead] = useState(false); // the words were asked for
  const card = useRef<HTMLDivElement>(null);
  const them = production ? HEARD.get(item.id) : undefined;
  const heardFirst = voice && !read ? them?.japanese ?? (production ? undefined : item.kanji) : undefined;
  const pattern = patternOf(item);
  const avoided = grade?.uses_required_form === false && grade.conveys_intent;
  const issue = mainIssue(grade);
  const result = useRef<HTMLHeadingElement>(null);

  useEffect(() => { if (['answered', 'repair', 'memory'].includes(phase)) result.current?.focus(); }, [phase]);
  useEffect(() => { if (heardFirst) sayIfSeen(card.current, heardFirst); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once, when the card appears

  const helped = hinted || (!!them && voice && read); // reading a line that was meant to be understood by ear is a hint too
  /** With a hint it was remembered with help, so it is never better than Hard. */
  const suggest = (g: Grade): Rating => (helped && ratingFor(g) === 'good' ? 'hard' : ratingFor(g));

  async function check() {
    const typed = romajiToKana(answer).trim();
    if (!typed || phase !== 'ask' || transcribing) return;
    setAnswer(typed);
    setPhase('grading');
    setError('');
    try {
      const { context, audience, kanji } = item;
      const next = await gradeAnswer({ prompt: taskFor(item), context, audience, reference: kanji, answer: typed, form: requiredForm(item), spoken: heard !== null });
      if (faded) {
        setOtherForm(next.uses_required_form === false && next.conveys_intent && !mainIssue(next));
        delete next.uses_required_form;
      }
      setGrade(next);
      setRating(suggest(next));
      // Fixing it is only worth it when it is the right sentence to say.
      if (repair && next.conveys_intent && next.uses_required_form !== false && mainIssue(next)?.original.trim()) setPhase('repair');
      else show(next, suggest(next), typed);
    } catch (err) {
      setError((err as Error).message);
      setPhase('ask');
    }
  }

  function reveal(suggestion: Rating | null) {
    setError('');
    setRating(suggestion);
    show(null, suggestion);
  }

  /** The right version is heard as well as seen. After a different meaning, that is never the learner's own sentence tidied up. */
  function show(g: Grade | null, r: Rating | null, typed = answer) {
    setPhase('answered');
    const text = !production ? '' : modelFor(g, typed);
    if (text) sayIfSeen(card.current, ...(slips && r === 'again' ? [text, text] : [text]));
  }
  function modelFor(g: Grade | null, typed: string): string {
    if (!g || !g.conveys_intent || g.uses_required_form === false) return item.kanji;
    if (mainIssue(g) || soundsDifferent(typed, g.improved.reading)) return g.improved.kanji; // the one shown as fixed
    return hiragana(g.improved.reading) === hiragana(item.reading) ? '' : item.kanji;
  }

  /** Back to the transcript. Nothing is saved until Next, so the wrong grade leaves no trace. */
  function misheard() {
    hush();
    setGrade(null);
    setRating(null);
    setRepaired(false);
    setOtherForm(false);
    setPhase('ask');
  }

  async function next(then?: Then) {
    if (!rating || saving) return;
    hush();
    setSaving(true);
    if (!await onNext({ answer: answer.trim(), heard, grade, rating, suggested: grade && suggest(grade) }, then)) setSaving(false);
  }

  const said = (
    <>
      {answer.trim() && <p><strong>You:</strong> <span lang="ja">{answer.trim()}</span></p>}
      {heard !== null && <button type="button" className="export-btn" disabled={saving} onClick={misheard}>It misheard me, fix the text</button>}
    </>
  );
  const otherMeaning = grade?.conveys_intent === false;
  const corrected = !!grade && !otherMeaning && !!issue;
  const changed = !!grade && !otherMeaning && !corrected && soundsDifferent(answer, grade.improved.reading);
  const lead = !grade || otherMeaning || avoided; // the answer to learn is the saved one, not the learner's own sentence
  const usual = !lead && !corrected && !changed && hiragana(grade.improved.reading) !== hiragana(item.reading);
  const missed = slips && rating === 'again' && production;
  // One thing to do afterwards at most, and not after a mistake already fixed out loud.
  const fromMemory = production && !repaired && (!!missed || (repair && (corrected || (lead && rating === 'again'))));
  const rewritten = !!grade && bare(grade.improved.kanji) !== bare(answer) && (
    <div className="reference">
      <p className="review-card__label">{otherMeaning ? 'What you said, in correct Japanese' : corrected || changed ? 'Your sentence, fixed' : 'Your sentence in normal writing'} <span className="tag tag--unverified">Unverified</span></p>
      <p className="reference__japanese" lang="ja">{grade.improved.kanji}</p>
      <p lang="ja">{grade.improved.reading}</p>
      <HearIt text={grade.improved.kanji} />
    </div>
  );
  const asked = read ? { ref: focusNew, tabIndex: -1 } : {}; // the words take the place of the button that had the focus
  const others = grade?.issues.filter((i) => i !== issue) ?? [];

  return (
    <div className="review-session" ref={card}>
      <div className="review-header">
        <span>
          {item.audience && <span className={`tag tag--${item.audience}`}>To: {AUDIENCE_LABEL[item.audience]}</span>}
          {tag && <span className="tag">{tag}</span>}
        </span>
        <span className="review-counter">{left}</span>
      </div>

      <div className="review-card">
        {item.context && <p className="review-card__context">{item.context}</p>}
        <p className="review-card__label">{them ? 'They say something. Answer in Japanese.' : production ? 'Say this in Japanese' : 'What does this mean?'}</p>
        {heardFirst && phase !== 'answered' ? (
          <div className="phrase__actions">
            <ListenAgain text={heardFirst} />
            {phase === 'ask' && <button type="button" className="export-btn" onClick={() => setRead(true)}>Show the words</button>}
          </div>
        ) : them ? (
          <div className="bubble bubble--them">
            <p lang="ja" {...asked}>{them.japanese}</p>
            {phase === 'answered' ? <p>{them.english}</p> : <details><summary>Help</summary><p lang="ja">{them.reading}</p><p>{them.english}</p></details>}
          </div>
        ) : production
          ? <p className="review-card__prompt">{item.prompt}</p>
          : <p className="review-card__kanji-front" lang="ja" {...asked}>{item.kanji}</p>}
        {pattern && production && !faded && (onTeach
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
                ? <p ref={focusNew} tabIndex={-1}>It starts with <strong lang="ja">{hintFor(item.reading)}…</strong>{faded && <> and uses <strong lang="ja">{pattern!.form}</strong></>}</p>
                : item.reading && !them && <button type="button" className="show-answer-btn" onClick={() => setHinted(true)}>Give me a hint</button>}
              <button type="button" className="show-answer-btn" onClick={() => reveal('again')}>I don't know, show me</button>
              {onKnown && <button type="button" className="show-answer-btn" onClick={onKnown}>I know this already</button>}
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
            <button className="translate-btn" onClick={() => { setRepaired(true); show(grade, rating); }}>I said it, show me the fix</button>
          </div>
        )}

        {phase === 'memory' && (
          <div className="answer-result">
            <h2 ref={result} tabIndex={-1} className="verdict">Now say the whole sentence, from memory</h2>
            <p>Out loud. This is not graded.</p>
            <button className="translate-btn" disabled={saving} onClick={() => void next()}>I said it, next</button>
            <button className="show-answer-btn" disabled={saving} onClick={() => setPhase('answered')}>Show it again</button>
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
            {lead && <>{them && <p>{item.prompt}</p>}<Reference item={item} label={grade ? 'One way to say it' : 'Answer'} /></>}
            {issue && !otherMeaning && <Issues issues={[issue]} />}
            {grade && (!issue || otherMeaning) && <p>{grade.feedback}</p>}
            {(usual || otherForm) && <Reference item={item} label="One way to say it" note={false} />}
            {otherForm && <p><strong>That works too.</strong> The one above uses <strong lang="ja">{pattern?.form}</strong>. Say it once that way.</p>}
            {missed && (
              <div className="note">
                <p><strong>This one keeps slipping.</strong> {(issue && !otherMeaning ? issue.replacement : slips.part) && <>Watch this part: <strong lang="ja">{issue && !otherMeaning ? issue.replacement : slips.part}</strong></>}</p>
                <div className="phrase__actions">
                  <button type="button" className="export-btn" disabled={saving} onClick={() => void next('aside')}>Set it aside for a month</button>
                  <button type="button" className="export-btn" disabled={saving} onClick={() => { if (window.confirm(`Remove “${item.prompt}” from your phrases?`)) void next('remove'); }}>Remove it</button>
                </div>
              </div>
            )}

            <fieldset className="rating-choice">
              <legend>{helped ? 'With a hint, Hard is the most it counts for.' : grade ? 'Disagree with the grade? Change it.' : 'How did it go?'}</legend>
              <div className="review-rating">
                {RATINGS.filter(([value]) => !helped || value !== 'good').map(([value, label]) => (
                  <button key={value} type="button" className={`rating-btn rating-btn--${value}`} aria-pressed={rating === value} onClick={() => setRating(value)}>{label}</button>
                ))}
              </div>
            </fieldset>
            {fromMemory && <button className="translate-btn" disabled={saving} onClick={() => { hush(); setPhase('memory'); }}>Say it from memory</button>}
            <button className={fromMemory ? 'show-answer-btn' : 'translate-btn next-btn'} disabled={!rating || saving} onClick={() => void next()}>Next</button>
            {(grade || clip) && (
              <details className="more">
                <summary>{grade ? 'More: another way to say it, and what yours meant' : 'Your recording'}</summary>
                {clip && <Playback clip={clip} />}
                {grade && (
                  <>
                    {issue && !otherMeaning && <p>{grade.feedback}</p>}
                    <p><strong>What you said:</strong> {grade.meaning}</p>
                    <Issues issues={otherMeaning ? grade.issues : others} />
                    {!corrected && !changed && rewritten}
                    {!lead && <Reference item={item} label="One way to say it" />}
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
