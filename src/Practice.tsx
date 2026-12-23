import { type ChangeEvent, useEffect, useRef, useState } from 'react';
import { Volume2 } from 'lucide-react';
import { gradeAnswer, transcribe } from './api';
import type { Collection } from './backup';
import { AUDIENCE_LABEL, ratingFor } from './grading';
import { Playback, RecordButton } from './Recorder';
import { romajiToKana } from './romaji';
import { applyRating, attemptedToday, buildQueue } from './schedule';
import { canRecord, say } from './speech';
import type { Attempt, Grade, Item, Rating } from './types';

const VERDICT: Record<Rating, string> = {
  good: 'Natural and correct',
  hard: 'Understood, with something to fix',
  again: 'Not quite',
};
const RATINGS: [Rating, string][] = [['again', 'Again'], ['hard', 'Hard'], ['good', 'Good']];
const ISSUE_LABEL = { error: 'Mistake', register: 'Wrong tone for this listener', style: 'Optional: another way' };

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

function GradeDetails({ grade, answer }: { grade: Grade; answer: string }) {
  const corrected = !grade.conveys_intent || grade.issues.some((i) => i.kind !== 'style');
  return (
    <>
      <p>{grade.feedback}</p>
      <p><strong>What you said:</strong> {grade.meaning}</p>
      {grade.issues.length > 0 && (
        <ul className="feedback-list">
          {grade.issues.map((issue, i) => (
            <li key={i}>
              <span className={`feedback-label feedback-label--${issue.kind}`}>{ISSUE_LABEL[issue.kind]}</span>
              <p className="feedback-change"><span lang="ja">{issue.original}</span> → <span lang="ja">{issue.replacement}</span></p>
              <p>{issue.explanation}</p>
            </li>
          ))}
        </ul>
      )}
      {bare(grade.improved.kanji) !== bare(answer) && (
        <div className="reference">
          <p className="review-card__label">{corrected ? 'Your sentence, fixed' : 'Your sentence in normal writing'} <span className="tag tag--unverified">Unverified</span></p>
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
  const start = (extra = 0): Entry[] => buildQueue(data.items, data.schedules, data.attempts, new Date(), extra).map((s) => ({ id: s.id, item_id: s.item_id, repeat: false }));
  const today = new Date().toDateString();
  const [day, setDay] = useState(today);
  const [queue, setQueue] = useState(() => start());
  const [practised, setPractised] = useState(false);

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
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps -- once per finished session
  useEffect(() => { if (finished && practised) onFinished(); }, [finished]);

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
  const [answer, setAnswer] = useState('');
  const [phase, setPhase] = useState<'ask' | 'transcribing' | 'grading' | 'answered'>('ask');
  const [clip, setClip] = useState<Blob | null>(null);
  const [heard, setHeard] = useState<string | null>(null);
  const [grade, setGrade] = useState<Grade | null>(null);
  const [rating, setRating] = useState<Rating | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const composing = useRef(false);
  const result = useRef<HTMLHeadingElement>(null);

  useEffect(() => { if (phase === 'answered') result.current?.focus(); }, [phase]);

  function type(e: ChangeEvent<HTMLTextAreaElement>) {
    const box = e.target;
    const { data, inputType, isComposing } = e.nativeEvent as InputEvent;
    // A Japanese keyboard does its own converting. Android's English one also "composes", but in plain letters.
    const japaneseKeyboard = isComposing && /[^ -~]/.test(data ?? '');
    if (!japaneseKeyboard && !inputType?.startsWith('delete')) {
      const before = box.value.slice(0, box.selectionStart);
      const after = box.value.slice(box.selectionStart);
      const kana = romajiToKana(before, true);
      if (kana !== before) {
        box.value = kana + after;
        box.setSelectionRange(kana.length, kana.length); // otherwise the cursor jumps to the end
      }
    }
    setAnswer(box.value);
  }

  async function listen(recording: Blob) {
    setClip(recording);
    setHeard(null);
    setError('');
    setPhase('transcribing');
    try {
      const text = await transcribe(recording);
      setHeard(text);
      setAnswer(text);
    } catch (err) {
      setError((err as Error).message);
    }
    setPhase('ask');
  }

  async function check() {
    const typed = romajiToKana(answer).trim();
    if (!typed || phase !== 'ask') return;
    setAnswer(typed);
    setPhase('grading');
    setError('');
    try {
      const { prompt, context, audience, kanji } = item;
      const next = await gradeAnswer({ prompt, context, audience, reference: kanji, answer: typed, spoken: heard !== null });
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

        {phase !== 'answered' && production && (
          <form className="answer-form" onSubmit={(e) => { e.preventDefault(); void check(); }}>
            {canRecord && <RecordButton label={phase === 'transcribing' ? 'Writing down what you said…' : clip ? 'Record again' : 'Speak your answer'} disabled={phase !== 'ask'} onClip={(c) => void listen(c)} />}
            {clip && <Playback clip={clip} />}
            <label htmlFor="answer" className="input-label">{heard === null ? 'Your answer' : 'Is this what you said?'}</label>
            <textarea
              id="answer" className="input-textarea" lang="ja" rows={2} maxLength={500} autoComplete="off"
              placeholder="Or type it. Romaji turns into hiragana." aria-describedby={heard === null ? undefined : 'heard-note'}
              // On a phone the keyboard would cover the microphone, so wait until there is a transcript to fix.
              autoFocus={!canRecord || heard !== null || matchMedia('(pointer: fine)').matches}
              value={answer} disabled={phase !== 'ask'}
              autoCapitalize="none" autoCorrect="off" spellCheck={false}
              onChange={type}
              onCompositionStart={() => { composing.current = true; }}
              onCompositionEnd={() => { composing.current = false; }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !composing.current && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                  e.preventDefault();
                  void check();
                }
              }}
            />
            {heard !== null && <p id="heard-note" className="input-hint">It writes only the sounds. Fix anything it misheard, and if you made a mistake that it left out, put it back.</p>}
            <button className="translate-btn" disabled={!answer.trim() || phase !== 'ask'}>{phase === 'grading' ? 'Checking…' : 'Check my answer'}</button>
            {error && (
              <div className="error-box" role="alert">
                <p>{error}</p>
                {clip && heard === null && <button type="button" className="export-btn" onClick={() => void listen(clip)}>Try the same recording</button>}
                <button type="button" className="export-btn" onClick={() => reveal(null)}>Compare it myself</button>
              </div>
            )}
            {phase === 'ask' && <button type="button" className="show-answer-btn" onClick={() => reveal('again')}>I don't know, show me</button>}
          </form>
        )}

        {phase !== 'answered' && !production && (
          <div className="review-card__action"><button className="show-answer-btn" onClick={() => reveal(null)}>Show answer</button></div>
        )}

        {phase === 'answered' && (
          <div className="answer-result">
            <h2 ref={result} tabIndex={-1} className={grade ? `verdict verdict--${ratingFor(grade)}` : 'verdict'}>
              {grade ? VERDICT[ratingFor(grade)] : production ? 'Compare with this' : item.prompt}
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
