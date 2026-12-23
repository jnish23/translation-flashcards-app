import { useEffect, useRef, useState } from 'react';
import { Volume2 } from 'lucide-react';
import { AnswerInput } from './AnswerInput';
import { roleplayReply, roleplayReview } from './api';
import type { Collection } from './backup';
import { AUDIENCE_LABEL, mainIssue, soundsDifferent } from './grading';
import { Issues, QUIET_CHANGE } from './Card';
import { learning } from './patterns';
import { MAX_TURNS, type Scene, SCENES, type Turn } from './scenes';
import { newSchedule } from './schedule';
import { hasVoice, say } from './speech';
import type { GradeIssue, Item, RoleplayReview, TurnReview } from './types';
import { useAnswer } from './useAnswer';

type Commit = (records: Partial<Collection>) => Promise<boolean>;
type Said = Turn & { reading?: string; english?: string };

/**
 * The conversation is never saved. Only sentences the learner keeps from the review become cards.
 */
export function Roleplay({ data, commit, scene, onScene }: { data: Collection; commit: Commit; scene: Scene | null; onScene: (scene: Scene | null) => void }) {
  const [round, setRound] = useState(0);
  const [fixes, setFixes] = useState<GradeIssue[]>([]); // from the last time through, to get right this time
  if (scene) {
    return (
      <Conversation key={`${scene.id} ${round}`} scene={scene} data={data} commit={commit} fixes={fixes} onLeave={() => { setFixes([]); onScene(null); }}
        onAgain={(next) => { setFixes(next); setRound((n) => n + 1); }} />
    );
  }
  return (
    <section className="notes">
      <h2>Role-play</h2>
      <p className="input-hint">Have a short conversation. Nothing is corrected until the end, so keep going even if you make a mistake.</p>
      <ul className="phrase-list">
        {SCENES.map((s) => (
          <li key={s.id} className="note">
            <p><strong>{s.title}</strong> <span className={`tag tag--${s.audience}`}>{AUDIENCE_LABEL[s.audience]}</span></p>
            <p className="review-card__context">{s.setup}</p>
            <button className="export-btn" aria-label={`Start: ${s.title}`} onClick={() => { say(s.opener.japanese); onScene(s); }}>Start</button>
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
                <button type="button" className="export-btn" onClick={() => say(t.text)}><Volume2 size={18} aria-hidden="true" /> Hear it again</button>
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
              {feedback && <TurnFeedback scene={scene} said={t.text} review={feedback} model={review!.model} data={data} commit={commit} />}
            </li>
          );
        })}
      </ol>
      <div ref={end} />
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
          {finished && input.error && <div className="error-box" role="alert"><p>{input.error}</p></div>}
          {mine > 0 && <button className={mine >= 5 || finished ? 'translate-btn' : 'show-answer-btn'} disabled={busy !== null || input.transcribing} onClick={() => void finish()}>{busy === 'review' ? 'Looking back over it…' : 'Finish and review'}</button>}
        </>
      )}
    </section>
  );
}

function TurnFeedback({ scene, said, review, model, data, commit }: { scene: Scene; said: string; review: TurnReview; model: string; data: Collection; commit: Commit }) {
  const { english, issues, improved } = review;
  const saved = data.items.some((i) => !i.deleted && i.kanji === improved.kanji && i.prompt === english && i.audience === scene.audience);
  const wrong = issues.some((i) => i.kind !== 'style');
  const changed = !wrong && soundsDifferent(said, improved.reading);

  function keep() {
    const now = new Date().toISOString();
    const item: Item = {
      id: crypto.randomUUID(), prompt: english, context: scene.title, audience: scene.audience, ...improved,
      register: scene.audience === 'stranger' ? 'polite' : 'casual', nuance: wrong ? `In the role-play you said: ${said}` : '',
      source: 'ai', source_model: model, kind: null, pattern: null, verified_by: null, verified_at: null, created_at: now, updated_at: now, deleted: false,
    };
    void commit({ items: [item], schedules: [newSchedule(item.id, 'production', now)] });
  }

  return (
    <div className="bubble__review">
      <p>{english}</p>
      <Issues issues={issues} />
      {changed ? <p className="verdict verdict--hard">{QUIET_CHANGE}</p> : !wrong && <p className="verdict verdict--good">Good as it is</p>}
      <p className="review-card__label">{wrong || changed ? 'Fixed' : 'In normal writing'} <span className="tag tag--unverified">Unverified</span></p>
      <p lang="ja"><strong>{improved.kanji}</strong></p>
      <p lang="ja">{improved.reading}</p>
      <button className="export-btn" disabled={saved} onClick={keep}>{saved ? 'Saved!' : 'Save as a card'}</button>
    </div>
  );
}
