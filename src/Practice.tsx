import { useEffect, useRef, useState } from 'react';
import { Volume2 } from 'lucide-react';
import { AnswerInput } from './AnswerInput';
import { gradeAnswer } from './api';
import type { Collection } from './backup';
import { AUDIENCE_LABEL, ratingFor, soundsDifferent } from './grading';
import { formForToday, type Pattern, patternItems, patternOf, requiredForm, startPattern } from './patterns';
import { Playback } from './Recorder';
import { romajiToKana } from './romaji';
import { applyRating, attemptedToday, buildQueue, knownSchedule } from './schedule';
import { say } from './speech';
import type { Attempt, Grade, GradeIssue, Item, Rating } from './types';
import { useAnswer } from './useAnswer';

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

function Reference({ item, label }: { item: Item; label: string }) {
  return (
    <section className="reference">
      <p className="review-card__label">{label} <VerifiedBadge item={item} /></p>
      <p className="reference__japanese" lang="ja">{item.kanji}</p>
      <p lang="ja">{item.reading}</p>
      {'speechSynthesis' in window && <button type="button" className="export-btn" onClick={() => say(item.kanji)}><Volume2 size={18} aria-hidden="true" /> Hear it</button>}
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

export function Examples({ items }: { items: Item[] }) {
  return (
    <ul className="examples">
      {items.map((i) => (
        <li key={i.id}>
          <span lang="ja">{i.kanji}</span>
          <span>{i.prompt} {i.audience && <span className={`tag tag--${i.audience}`}>{AUDIENCE_LABEL[i.audience]}</span>}</span>
        </li>
      ))}
    </ul>
  );
}

const LATER_KEY = 'grammar-later'; // the day the learner said "not today"

function FormLesson({ pattern, onStart, onKnown, onLater }: { pattern: Pattern; onStart: () => void; onKnown: () => void; onLater: () => void }) {
  return (
    <div className="review-card lesson">
      <p className="review-card__label">New grammar <span className="tag tag--unverified">Unverified</span></p>
      <h2><span lang="ja">{pattern.form}</span></h2>
      <p><strong>{pattern.meaning}</strong></p>
      <PatternParts pattern={pattern} />
      <Examples items={patternItems(pattern).slice(0, 2)} />
      <button className="translate-btn" onClick={onStart}>Now let me say one</button>
      <button className="show-answer-btn" onClick={onKnown}>I know this already</button>
      <button className="show-answer-btn" onClick={onLater}>Not today</button>
    </div>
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

function GradeDetails({ grade, answer }: { grade: Grade; answer: string }) {
  const corrected = !grade.conveys_intent || grade.issues.some((i) => i.kind !== 'style');
  const changed = !corrected && soundsDifferent(answer, grade.improved.reading);
  return (
    <>
      <p>{grade.feedback}</p>
      <p><strong>What you said:</strong> {grade.meaning}</p>
      <Issues issues={grade.issues} />
      {changed && <p className="verdict verdict--hard">{QUIET_CHANGE}</p>}
      {bare(grade.improved.kanji) !== bare(answer) && (
        <div className="reference">
          <p className="review-card__label">{corrected || changed ? 'Your sentence, fixed' : 'Your sentence in normal writing'} <span className="tag tag--unverified">Unverified</span></p>
          <p className="reference__japanese" lang="ja">{grade.improved.kanji}</p>
          <p lang="ja">{grade.improved.reading}</p>
        </div>
      )}
    </>
  );
}

type Result = Pick<Attempt, 'answer' | 'heard' | 'grade' | 'rating'>;
interface Entry { id: string; item_id: string; repeat: boolean }

export function Practice({ data, commit, onFinished }: {
  data: Collection;
  commit: (records: Partial<Collection>) => Promise<boolean>;
  onFinished: () => void;
}) {
  const start = (extra = 0, { items, schedules, attempts } = data): Entry[] => buildQueue(items, schedules, attempts, new Date(), extra).map((s) => ({ id: s.id, item_id: s.item_id, repeat: false }));
  const today = new Date().toDateString();
  const [day, setDay] = useState(today);
  const [queue, setQueue] = useState(() => start());
  const [practised, setPractised] = useState(false);
  const [taught, setTaught] = useState(() => localStorage.getItem(LATER_KEY) === today); // no lesson in the middle of a session

  // Skip anything deleted since the session was built.
  const left = queue.flatMap((entry) => {
    const schedule = data.schedules.find((s) => s.id === entry.id);
    const item = data.items.find((i) => i.id === schedule?.item_id);
    return schedule && item ? [{ entry, schedule, item }] : [];
  });
  const finished = !left.length;

  // The app can stay open for days. Start the new day's session, keeping the card on screen.
  if (day !== today) {
    const current = left.slice(0, 1).map((c) => c.entry);
    setDay(today);
    setQueue([...current, ...start().filter((e) => e.item_id !== current[0]?.item_id)]);
    setPractised(false);
    setTaught(false);
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps -- once per finished session
  useEffect(() => { if (finished && practised) onFinished(); }, [finished]);

  const form = taught ? null : formForToday(data);
  if (form) {
    const { items, schedules } = startPattern(form, data);
    return (
      <FormLesson key={form.id} pattern={form}
        onStart={async () => {
          if (!await commit({ items, schedules })) return;
          const next = start(0, { ...data, items: [...data.items, ...items], schedules: [...data.schedules, ...schedules] });
          setQueue([...next.filter((e) => e.id === schedules[0].id), ...next.filter((e) => e.id !== schedules[0].id)]);
          setTaught(true);
        }}
        onKnown={() => void commit({ items, schedules: items.map((i) => knownSchedule(i.id, 'production')) })}
        onLater={() => { localStorage.setItem(LATER_KEY, today); setTaught(true); }} />
    );
  }

  if (finished) {
    const due = start(); // anything saved or restored since the session was built
    const more = due.length ? due : start(5);
    return (
      <div className="review-empty">
        <div className="review-empty__icon" aria-hidden="true">✓</div>
        <h2>{due.length ? 'More is ready' : practised ? 'Done for today!' : 'Nothing due right now'}</h2>
        {!due.length && <p>{practised ? 'Failed ones come back tomorrow.' : 'Come back tomorrow, or save new phrases from Translate.'}</p>}
        {more.length > 0 && <button className="show-answer-btn" onClick={() => setQueue(more)}>Practise {more.length}{!due.length && ' more'}</button>}
      </div>
    );
  }

  const [{ entry, schedule, item }] = left;

  async function finish(result: Result): Promise<boolean> {
    const { grade, rating } = result;
    const suggested = grade && ratingFor(grade);
    // Only the first try of the day moves the schedule. Another tab may have had it already.
    const scheduled = !attemptedToday(data.attempts).has(item.id);
    const attempt: Attempt = {
      ...result, id: crypto.randomUUID(), schedule_id: schedule.id, item_id: item.id, at: new Date().toISOString(),
      suggested, disputed: !!suggested && suggested !== rating, scheduled, was_new: !schedule.last_review,
    };
    if (!await commit({ attempts: [attempt], ...(scheduled && { schedules: [applyRating(schedule, rating)] }) })) return false;
    setPractised(true);
    setTaught(true);
    setQueue((q) => [...q.filter((e) => e !== entry), ...(rating === 'again' && !entry.repeat ? [{ ...entry, repeat: true }] : [])]);
    return true;
  }

  // The key gives every card its own state, so a grade can never land on a different card.
  return <Card key={`${entry.id} ${entry.repeat}`} item={item} production={schedule.direction === 'production'} repeat={entry.repeat} left={left.length} onNext={finish} />;
}

function Card({ item, production, repeat, left, onNext }: {
  item: Item;
  production: boolean;
  repeat: boolean;
  left: number;
  onNext: (result: Result) => Promise<boolean>;
}) {
  const input = useAnswer();
  const { answer, setAnswer, clip, heard, transcribing, setError } = input;
  const [phase, setPhase] = useState<'ask' | 'grading' | 'answered'>('ask');
  const [grade, setGrade] = useState<Grade | null>(null);
  const [rating, setRating] = useState<Rating | null>(null);
  const [saving, setSaving] = useState(false);
  const pattern = patternOf(item);
  const avoided = grade?.uses_required_form === false && grade.conveys_intent;
  const result = useRef<HTMLHeadingElement>(null);

  useEffect(() => { if (phase === 'answered') result.current?.focus(); }, [phase]);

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
      setRating(ratingFor(next));
      setPhase('answered');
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
    if (!await onNext({ answer: answer.trim(), heard, grade, rating })) setSaving(false);
  }

  return (
    <div className="review-session">
      <div className="review-header">
        <span>
          {item.audience && <span className={`tag tag--${item.audience}`}>To: {AUDIENCE_LABEL[item.audience]}</span>}
          {repeat && <span className="tag">Second try</span>}
        </span>
        <span className="review-counter">{left} left</span>
      </div>

      <div className="review-card">
        {item.context && <p className="review-card__context">{item.context}</p>}
        <p className="review-card__label">{production ? 'Say this in Japanese' : 'What does this mean?'}</p>
        {production
          ? <p className="review-card__prompt">{item.prompt}</p>
          : <p className="review-card__kanji-front" lang="ja">{item.kanji}</p>}
        {pattern && production && (
          <details className="form-hint">
            <summary>{pattern.register ? 'Think about who is listening' : <>Use <span lang="ja">{pattern.form}</span></>}</summary>
            <PatternParts pattern={pattern} />
          </details>
        )}

        {phase !== 'answered' && production && (
          <AnswerInput input={input} disabled={phase !== 'ask'} onSubmit={() => void check()}
            onError={<button type="button" className="export-btn" onClick={() => reveal(null)}>Compare it myself</button>}>
            <button className="translate-btn" disabled={!answer.trim() || phase !== 'ask' || transcribing}>{phase === 'grading' ? 'Checking…' : 'Check my answer'}</button>
          </AnswerInput>
        )}
        {phase === 'ask' && production && !transcribing && (
          <button type="button" className="show-answer-btn" onClick={() => reveal('again')}>I don't know, show me</button>
        )}

        {phase !== 'answered' && !production && (
          <div className="review-card__action"><button className="show-answer-btn" onClick={() => reveal(null)}>Show answer</button></div>
        )}

        {phase === 'answered' && (
          <div className="answer-result">
            <h2 ref={result} tabIndex={-1} className={grade ? `verdict verdict--${ratingFor(grade)}` : 'verdict'}>
              {avoided ? <>Now try it with <span lang="ja">{pattern?.form}</span></> : grade ? VERDICT[ratingFor(grade)] : production ? 'Compare with this' : item.prompt}
            </h2>
            {answer.trim() && <p><strong>You:</strong> <span lang="ja">{answer.trim()}</span></p>}
            {clip && <Playback clip={clip} />}
            {heard !== null && <button type="button" className="export-btn" disabled={saving} onClick={misheard}>It misheard me, fix the text</button>}
            {grade && <GradeDetails grade={grade} answer={answer} />}
            <Reference item={item} label={grade ? 'One way to say it' : 'Answer'} />

            <fieldset className="rating-choice">
              <legend>{grade ? 'Disagree with the grade? Change it.' : 'How did it go?'}</legend>
              <div className="review-rating">
                {RATINGS.map(([value, label]) => (
                  <button key={value} type="button" className={`rating-btn rating-btn--${value}`} aria-pressed={rating === value} onClick={() => setRating(value)}>{label}</button>
                ))}
              </div>
            </fieldset>
            <button className="translate-btn next-btn" disabled={!rating || saving} onClick={() => void next()}>Next</button>
          </div>
        )}
      </div>
    </div>
  );
}
