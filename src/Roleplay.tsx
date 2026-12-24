import { useEffect, useRef, useState } from 'react';
import { Volume2 } from 'lucide-react';
import { AnswerInput } from './AnswerInput';
import { learn, roleplayReply, roleplayReview } from './api';
import type { Collection } from './backup';
import { AUDIENCE_LABEL, AUDIENCE_NOTE, mainIssue, soundsDifferent } from './grading';
import { HearIt, Issues, ListenAgain, QUIET_CHANGE } from './Card';
import { learning } from './patterns';
import { isTalk, MAX_TURNS, type Scene, SCENES, talkFor, type Turn } from './scenes';
import { newSchedule } from './schedule';
import { canRecord, hasVoice, hush, say } from './speech';
import { Talk } from './Talk';
import type { GradeIssue, Item, RoleplayReview, TranslationOption, TurnReview } from './types';
import { focusNew, useAnswer } from './useAnswer';

type Commit = (records: Partial<Collection>) => Promise<boolean>;
type Said = Turn & { reading?: string; english?: string };

/**
 * The conversation is never saved. Only sentences the learner keeps from the review become cards.
 */
export function Roleplay({ data, commit, scene, onScene }: { data: Collection; commit: Commit; scene: Scene | null; onScene: (scene: Scene | null) => void }) {
  const [round, setRound] = useState(0);
  const [fixes, setFixes] = useState<GradeIssue[]>([]); // from the last time through, to get right this time
  if (scene && isTalk(scene)) return <Talk scene={scene} onLeave={() => { hush(); onScene(null); }} />;
  if (scene) {
    return (
      <Conversation key={`${scene.id} ${round}`} scene={scene} data={data} commit={commit} fixes={fixes} onLeave={() => { setFixes([]); onScene(null); }}
        onAgain={(next) => { setFixes(next); setRound((n) => n + 1); }} />
    );
  }
  const talk = canRecord ? talkFor() : null;
  return (
    <section className="notes">
      <h2>Role-play</h2>
      <p className="input-hint">Have a short conversation. Nothing is corrected until the end, so keep going even if you make a mistake.</p>
      {talk && <p>Today: <button className="export-btn" onClick={() => onScene(talk)}>Tell it three times: {talk.title}</button></p>}
      <ul className="phrase-list">
        {SCENES.map((s) => (
          <li key={s.id} className="note">
            <p><strong>{s.title}</strong> <span className={`tag tag--${s.audience}`}>{AUDIENCE_LABEL[s.audience]}</span></p>
            <p className="review-card__context">{s.setup}</p>
            <button className="export-btn" aria-label={`Start: ${s.title}`} onClick={() => onScene(s)}>Start</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Conversation({ scene, data, commit, fixes, onLeave, onAgain }: { scene: Scene; data: Collection; commit: Commit; fixes: GradeIssue[]; onLeave: () => void; onAgain: (fixes: GradeIssue[]) => void }) {
  const [turns, setTurns] = useState<Said[]>([{ who: 'them', text: scene.opener.japanese, reading: scene.opener.reading, english: scene.opener.english, spoken: false }]);
  const [listen] = useState(hasVoice); // decided once, so words on screen are never taken away again
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState<'reply' | 'review' | null>(null);
  const [review, setReview] = useState<RoleplayReview | null>(null);
  const [read, setRead] = useState<ReadonlySet<number>>(new Set()); // lines whose words were asked for
  const [goals] = useState(() => learning(data).filter((p) => !p.register).slice(0, 2).map((p) => p.form));
  const input = useAnswer();
  const end = useRef<HTMLDivElement>(null);
  const saving = useRef(new Set<string>());
  const mine = turns.filter((t) => t.who === 'me').length;
  const finished = over || mine >= MAX_TURNS;
  const plain = (list: Said[]): Turn[] => list.map(({ who, text, spoken }) => ({ who, text, spoken }));

  useEffect(() => { if (turns.length > 1) end.current?.scrollIntoView({ block: 'center' }); }, [turns.length]);

  async function send() {
    const text = input.answer.trim();
    if (!text || busy) return;
    const spoken = input.heard !== null;
    const next: Said[] = [...turns, { who: 'me', text, spoken }];
    setBusy('reply');
    input.setError('');
    try {
      const reply = await roleplayReply(scene.id, plain(next));
      setTurns([...next, { who: 'them', text: reply.japanese, reading: reply.reading, english: reply.english, spoken: false }]);
      setOver(reply.over);
      input.clear();
      if (spoken || listen) say(reply.japanese);
    } catch (err) {
      input.setError((err as Error).message); // the line stays in the box, so sending again is safe
    }
    setBusy(null);
  }

  async function finish() {
    const last = turns.map((t) => t.who).lastIndexOf('me');
    setBusy('review');
    input.setError('');
    try {
      setReview(await roleplayReview(scene.id, plain(turns.slice(0, last + 1))));
    } catch (err) {
      input.setError((err as Error).message);
    }
    setBusy(null);
  }

  const have = (kanji: string, english: string) => data.items.some((i) => !i.deleted && i.kanji === kanji && i.prompt === english && i.audience === scene.audience);
  const saved = (t: TurnReview) => have(t.improved.kanji, t.english);
  /** The line it answers is part of the card, or a short reply would mean nothing later. */
  const cardContext = (at: number) => `${scene.title}. They said: ${turns[at - 1].text}`;
  const base = (now: string, model: string): Omit<Item, 'prompt' | 'context' | 'kanji' | 'reading' | 'romaji' | 'register' | 'nuance'> => ({
    id: crypto.randomUUID(), audience: scene.audience, source: 'ai', source_model: model, kind: null, pattern: null, verified_by: null, verified_at: null, created_at: now, updated_at: now, deleted: false,
  });
  /** The buttons stay until everything is saved, and a second tap must not add the same sentence again. */
  async function once(records: Partial<Collection>) {
    const key = (records.items ?? []).map((x) => `${x.kanji} ${x.prompt}`);
    if (key.some((k) => saving.current.has(k))) return;
    key.forEach((k) => saving.current.add(k));
    await commit(records);
    key.forEach((k) => saving.current.delete(k));
  }
  const card = (item: Item) => ({ items: [item], schedules: [newSchedule(item.id, 'production', item.created_at)] });

  function keep(chosen: [TurnReview, number][]) {
    const now = new Date().toISOString();
    const items = chosen.map(([t, at]): Item => {
      const { kanji, reading, romaji } = t.improved;
      return { ...base(now, review!.model), prompt: t.english, context: cardContext(at), kanji, reading, romaji,
        register: scene.audience === 'stranger' ? 'polite' : 'casual', nuance: mainIssue(t) ? `In the role-play you said: ${turns[at].text}` : '' };
    });
    void once({ items, schedules: items.map((i) => newSchedule(i.id, 'production', now)) });
  }
  // The worst ones, and few enough to learn.
  const places = turns.flatMap((t, i) => (t.who === 'me' ? [i] : []));
  const wrong = (review?.turns ?? []).map((t, i): [TurnReview, number] => [t, places[i]]).filter(([t]) => mainIssue(t) && !saved(t))
    .filter(([t], i, all) => all.findIndex(([x]) => x.improved.kanji === t.improved.kanji && x.english === t.english) === i) // the same slip twice is one card
    .sort(([x], [y]) => Number(mainIssue(y)!.severity === 'major') - Number(mainIssue(x)!.severity === 'major')).slice(0, 3);

  let line = -1;
  return (
    <section className="roleplay">
      <button className="export-btn" onClick={() => { if (review || !mine || window.confirm('Leave this conversation? It is not saved.')) onLeave(); }}>Back to Study</button>
      <h2>{scene.title} <span className={`tag tag--${scene.audience}`}>To: {AUDIENCE_LABEL[scene.audience]}</span></h2>
      <p>{scene.setup}</p>
      {!review && mine === 0 && fixes.length > 0 && (
        <div className="reference">
          <p className="review-card__label">This time <span className="tag tag--unverified">Unverified</span></p>
          {fixes.map((f, i) => <p key={i}><span lang="ja">{f.original}</span> → <strong lang="ja">{f.replacement}</strong></p>)}
        </div>
      )}
      {!review && goals.length > 0 && <p className="input-hint">If it fits, use {goals.map((g, i) => <span key={g}>{i > 0 && ' or '}<strong lang="ja">{g}</strong></span>)}.</p>}
      {review && (
        <div className="reference" role="status">
          <p className="review-card__label">What worked</p><p>{review.went_well}</p>
          <p className="review-card__label">Next time</p><p>{review.next_time}</p>
        </div>
      )}
      <ol className="bubbles" aria-live="polite">
        {turns.map((t, i) => {
          if (t.who === 'me') line++;
          const feedback = t.who === 'me' ? review?.turns[line] : undefined;
          // Hear it first, as in a real conversation. Without a Japanese voice there is nothing to hear.
          if (t.who === 'them' && !review && !read.has(i) && listen) return (
            <li key={i} className={`bubble bubble--${t.who}`}>
              <div className="phrase__actions">
                <ListenAgain text={t.text} />
                <button type="button" className="export-btn" onClick={() => setRead(new Set([...read, i]))}>Show the words</button>
              </div>
            </li>
          );
          return (
            <li key={i} className={`bubble bubble--${t.who}`}>
              <p lang="ja">{t.text}</p>
              {t.who === 'them' && (
                <>
                  {'speechSynthesis' in window && <button type="button" className="bubble__btn" aria-label={`Hear: ${t.text}`} onClick={() => say(t.text)}><Volume2 size={18} aria-hidden="true" /></button>}
                  <details><summary>Help</summary><p lang="ja">{t.reading}</p><p>{t.english}</p></details>
                </>
              )}
              {feedback && <TurnFeedback said={t.text} review={feedback} saved={saved(feedback)} onKeep={() => keep([[feedback, i]])} />}
            </li>
          );
        })}
      </ol>
      <div ref={end} />
      {wrong.length > 1 && <button className="translate-btn" onClick={() => keep(wrong)}>Save the {wrong.length} I got wrong</button>}
      {review ? <button className="translate-btn" onClick={() => {
        say(scene.opener.japanese);
        onAgain(review.turns.flatMap((t) => mainIssue(t) ?? []).slice(0, 2));
      }}>Try this scene again</button> : (
        <>
          {finished && <p>That's a good place to stop.</p>}
          {!finished && (
            <AnswerInput input={input} disabled={busy !== null} onSubmit={() => void send()}>
              <button className="translate-btn" disabled={!input.answer.trim() || busy !== null || input.transcribing}>{busy === 'reply' ? 'Waiting for a reply…' : 'Say it'}</button>
            </AnswerInput>
          )}
          {!finished && <HowToSay key={turns.length} scene={scene} saved={(o, english) => have(o.kanji, english)} onKeep={(o, english, model) => { const now = new Date().toISOString(); void once(card({ ...base(now, model), prompt: english, context: cardContext(turns.length), ...o })); }} />}
          {finished && input.error && <div className="error-box" role="alert"><p>{input.error}</p></div>}
          {mine > 0 && <button className={mine >= 5 || finished ? 'translate-btn' : 'show-answer-btn'} disabled={busy !== null || input.transcribing} onClick={() => void finish()}>{busy === 'review' ? 'Looking back over it…' : 'Finish and review'}</button>}
        </>
      )}
    </section>
  );
}

/** Stuck in the middle of a conversation: one way to say it, without leaving. */
function HowToSay({ scene, saved, onKeep }: { scene: Scene; saved: (option: TranslationOption, english: string) => boolean; onKeep: (option: TranslationOption, english: string, model: string) => void }) {
  const [english, setEnglish] = useState('');
  const [found, setFound] = useState<{ option: TranslationOption; english: string; model: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function find() {
    if (!english.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      const { result, model } = await learn({ task: 'translate', phrase: english.trim(), context: `I am ${AUDIENCE_NOTE[scene.audience]}. ${scene.setup}` });
      if (result.task === 'translate') setFound({ option: result.response.options[0], english: english.trim(), model });
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  return (
    <details className="phrase">
      <summary>How do I say…?</summary>
      <form className="answer-form" onSubmit={(e) => { e.preventDefault(); void find(); }}>
        <label className="input-label">In English<input className="input-textarea" maxLength={300} autoComplete="off" value={english} onChange={(e) => setEnglish(e.target.value)} /></label>
        <button className="export-btn" disabled={busy || !english.trim()}>{busy ? 'Looking…' : 'Find the Japanese'}</button>
      </form>
      {error && <div className="error-box" role="alert"><p>{error}</p></div>}
      {found && (
        <div className="reference" ref={focusNew} tabIndex={-1}>
          <p className="review-card__label">One way to say it <span className="tag tag--unverified">Unverified</span></p>
          <p className="reference__japanese" lang="ja">{found.option.kanji}</p>
          <p lang="ja">{found.option.reading}</p>
          <div className="phrase__actions">
            <HearIt text={found.option.kanji} />
            <button className="export-btn" disabled={saved(found.option, found.english)} onClick={() => onKeep(found.option, found.english, found.model)}>{saved(found.option, found.english) ? 'Saved!' : 'Save as a card'}</button>
          </div>
        </div>
      )}
    </details>
  );
}

function TurnFeedback({ said, review, saved, onKeep }: { said: string; review: TurnReview; saved: boolean; onKeep: () => void }) {
  const { english, issues, improved } = review;
  const wrong = issues.some((i) => i.kind !== 'style');
  const changed = !wrong && soundsDifferent(said, improved.reading);

  return (
    <div className="bubble__review">
      <p>{english}</p>
      <Issues issues={issues} />
      {changed ? <p className="verdict verdict--hard">{QUIET_CHANGE}</p> : !wrong && <p className="verdict verdict--good">Good as it is</p>}
      <p className="review-card__label">{wrong || changed ? 'Fixed' : 'In normal writing'} <span className="tag tag--unverified">Unverified</span></p>
      <p lang="ja"><strong>{improved.kanji}</strong></p>
      <p lang="ja">{improved.reading}</p>
      <button className="export-btn" disabled={saved} onClick={onKeep}>{saved ? 'Saved!' : 'Save as a card'}</button>
    </div>
  );
}
