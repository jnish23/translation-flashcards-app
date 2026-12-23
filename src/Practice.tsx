import { type ReactNode, useEffect, useState } from 'react';
import type { Collection } from './backup';
import { Card, HearIt, type Result, VerifiedBadge } from './Card';
import { AUDIENCE_LABEL, mainIssue } from './grading';
import { Build, Lesson } from './Lesson';
import { formForToday, formToRefresh, knownForm, nextForm, type Pattern } from './patterns';
import { applyRating, attemptedToday, buildQueue, minutesFor } from './schedule';
import type { Attempt, Item } from './types';
import { focusNew } from './useAnswer';

const LATER_KEY = 'grammar-later'; // the day the opening grammar was put off, or the refresher was done
const SAY_KEY = 'say-today'; // the sentence to use in real life, and the day it was suggested
const MAX_REPAIRS = 5; // a session: fixing every mistake out loud would make it too long

interface Entry { id: string; item_id: string; repeat: boolean; extra?: true } // extra: practice only, it never moves the schedule

/** Something said well today, to use for real. One a person has checked comes first. */
function goodToday({ items, attempts }: Collection, now = new Date()): Item | undefined {
  const good = [...attempts].sort((a, b) => a.at.localeCompare(b.at)).filter((a) => a.rating === 'good' && a.answer && new Date(a.at).toDateString() === now.toDateString()).map((a) => a.item_id);
  const said = good.flatMap((id) => items.find((i) => i.id === id) ?? []);
  return said.find((i) => i.verified_by) ?? said.at(-1);
}

const suggested = (): { day: string; id: string } | null => { try { return JSON.parse(localStorage.getItem(SAY_KEY) ?? 'null'); } catch { return null; } };

/** `all` is the phrases with the deleted ones, so that a grammar form the learner deleted is not taught again. */
export function Practice({ data, all, commit, pulls, asked, onAsked, skipped, onFinished, next }: {
  data: Collection;
  all: Collection;
  commit: (records: Partial<Collection>) => Promise<boolean>;
  pulls: number; // goes up when another device's work has arrived
  asked: Pattern | null; // a form chosen in Study
  onAsked: () => void; // it has been dealt with
  skipped: Pattern | null; // the last form marked as known in Study
  onFinished: () => void;
  next: { label: string; go: () => void } | null; // what to offer when the cards are done
}) {
  const start = (extra = 0): Entry[] => buildQueue(data.items, data.schedules, data.attempts, new Date(), extra).map((s) => ({ id: s.id, item_id: s.item_id, repeat: false }));
  const today = new Date().toDateString();
  const opening = (): { pattern: Pattern; teach: boolean } | null => {
    if (localStorage.getItem(LATER_KEY) === today) return null;
    const form = formForToday(all);
    if (form) return { pattern: form, teach: true };
    const weak = formToRefresh(all);
    return weak && { pattern: weak, teach: false };
  };
  const [day, setDay] = useState(today);
  const [queue, setQueue] = useState(() => start());
  const [opener, setOpener] = useState(opening); // decided once, so nothing interrupts a session
  const [known, setKnown] = useState<Pattern | null>(null); // the learner knew this form, so another is offered
  const [lastSkipped, setLastSkipped] = useState(skipped);
  const [stale, setStale] = useState(false); // a lesson has just added cards
  const [pulled, setPulled] = useState(pulls);
  const [touched, setTouched] = useState(false); // from then on nothing changes under the learner's hands
  const [practised, setPractised] = useState(false);
  const [repairs, setRepairs] = useState(0);
  const [toSay, setToSay] = useState(suggested);
  const [showing, setShowing] = useState<string | null>(null); // stays on screen even if another device answers it

  // Skip anything deleted since the session was built, or already answered on another device.
  const seen = attemptedToday(data.attempts);
  const left = queue.flatMap((entry) => {
    const schedule = data.schedules.find((s) => s.id === entry.id);
    const item = data.items.find((i) => i.id === schedule?.item_id);
    return schedule && item && (entry.repeat || entry.id === showing || !seen.has(item.id)) ? [{ entry, schedule, item }] : [];
  });
  const finished = !left.length;
  if (left.length && left[0].entry.id !== showing) setShowing(left[0].entry.id);

  // The app can stay open for days. Start the new day's session, keeping the card on screen.
  if (day !== today) {
    const current = left.slice(0, 1).map((c) => c.entry);
    setDay(today);
    setQueue([...current, ...start().filter((e) => e.item_id !== current[0]?.item_id)]);
    if (!opener || !touched) setOpener(opening()); // a lesson under way stays too
    setPractised(false);
    setTouched(!!opener && touched);
    setRepairs(0);
  }
  if (lastSkipped !== skipped) {
    setLastSkipped(skipped);
    if (opener?.pattern === skipped) setOpener(opening());
  }
  if (pulled !== pulls) {
    setPulled(pulls);
    if (!touched) setStale(true);
  }
  if (stale) {
    setStale(false);
    // Second tries still to come are kept.
    setQueue((q) => { const fresh = start(); return [...fresh, ...q.filter((e) => e.repeat && !fresh.some((f) => f.item_id === e.item_id))]; });
    setOpener(opening());
  }

  const another = known && !asked && nextForm(all);
  const done = finished && practised && !opener && !asked && !another;
  useEffect(() => {
    if (!done) return;
    onFinished();
    const item = goodToday(data);
    if (item && suggested()?.day !== today) {
      const pick = { day: today, id: item.id };
      localStorage.setItem(SAY_KEY, JSON.stringify(pick));
      setToSay(pick);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once per finished session
  }, [done]);

  const putOff = () => {
    onAsked();
    setKnown(null);
    if (asked && asked.id !== opener?.pattern.id) return; // the day's own form is still to come
    localStorage.setItem(LATER_KEY, today);
    setOpener(null);
  };
  const knowToo = async (form: Pattern) => { if (await commit(knownForm(form, all))) { setKnown(form); setStale(true); } };
  const pattern = asked ?? opener?.pattern;
  const screen = (children: ReactNode) => <div onPointerDownCapture={() => setTouched(true)} onKeyDownCapture={() => setTouched(true)}>{children}</div>;
  if (another) return screen(
    <div className="review-card lesson">
      <h2 ref={focusNew} tabIndex={-1}>You know <span lang={known.register ? undefined : 'ja'}>{known.form}</span></h2>
      <p>No lesson needed. It comes back once, in a month, to check. Would you like another one?</p>
      <p className="form-name"><strong lang={another.register ? undefined : 'ja'}>{another.form}</strong></p>
      <p>{another.meaning}</p>
      <button className="translate-btn" onClick={() => { setKnown(null); setOpener({ pattern: another, teach: true }); }}>Yes, this one</button>
      <button className="show-answer-btn" onClick={() => void knowToo(another)}>I know that one too</button>
      <button className="show-answer-btn" onClick={putOff}>No more grammar today</button>
    </div>,
  );
  if (pattern && (asked || opener?.teach)) {
    return screen(<Lesson key={pattern.id} pattern={pattern} data={all} commit={commit} onLater={putOff} onKnown={() => { onAsked(); setKnown(pattern); setStale(true); }} onDone={(missed) => {
      onAsked();
      setKnown(null);
      setPractised(true);
      if (missed) setQueue((q) => [...q, { id: missed.id, item_id: missed.item_id, repeat: true }]);
      setStale(true);
    }} />);
  }
  if (pattern) return screen(<Build pattern={pattern} intro="A quick refresher first. This one went wrong a day or two ago." onDone={putOff} onLater={putOff} />);

  const sayItem = data.items.find((i) => i.id === toSay?.id);
  const asking = sayItem && toSay!.day !== today;

  function answerSaid(wentWrong: boolean) {
    localStorage.removeItem(SAY_KEY);
    setToSay(null);
    const s = data.schedules.find((x) => x.item_id === toSay?.id && x.direction === 'production');
    if (wentWrong && s && !left.some((c) => c.item.id === s.item_id)) setQueue((q) => [...q, { id: s.id, item_id: s.item_id, repeat: true, extra: true }]);
  }
  const didYou = asking && (
    <section className="note said" aria-label="Yesterday's sentence">
      <p>Did you get to say this? <strong>{sayItem.prompt}</strong></p>
      <div className="phrase__actions">
        <button className="export-btn" onClick={() => answerSaid(false)}>I said it</button>
        <button className="export-btn" onClick={() => answerSaid(false)}>No chance yet</button>
        <button className="export-btn" onClick={() => answerSaid(true)}>It went wrong</button>
      </div>
    </section>
  );

  if (finished) {
    const due = start(); // anything saved or restored since the session was built
    const more = due.length ? due : start(5);
    return screen(
      <>
        {didYou}
        <div className="review-empty">
          <div className="review-empty__icon" aria-hidden="true">✓</div>
          <h2>{due.length ? 'More is ready' : practised ? 'Done for today!' : 'Nothing due right now'}</h2>
          {!due.length && !practised && <p>Come back tomorrow, or save new phrases from Translate.</p>}
          {due.length > 0 && <button className="translate-btn" onClick={() => setQueue(due)}>Practise {due.length}</button>}
          {sayItem && !asking && (
            <section className="reference" aria-label="Say this today">
              <p className="review-card__label">Say this for real today {sayItem.audience && <span className="tag">To: {AUDIENCE_LABEL[sayItem.audience]}</span>} <VerifiedBadge item={sayItem} /></p>
              <p className="reference__japanese" lang="ja">{sayItem.kanji}</p>
              <p>{sayItem.prompt}</p>
              <HearIt text={sayItem.kanji} />
            </section>
          )}
          {!due.length && next && <button className="translate-btn" onClick={next.go}>{next.label}</button>}
          {!due.length && more.length > 0 && <button className="show-answer-btn" onClick={() => setQueue(more)}>Practise {more.length} more</button>}
        </div>
      </>,
    );
  }

  const [{ entry, schedule, item }] = left;

  async function finish(result: Result): Promise<boolean> {
    const { rating } = result;
    // Only the first try of the day moves the schedule. Another tab may have had it already.
    const scheduled = !entry.extra && !attemptedToday(data.attempts).has(item.id);
    const attempt: Attempt = {
      ...result, id: crypto.randomUUID(), schedule_id: schedule.id, item_id: item.id, at: new Date().toISOString(),
      disputed: !!result.suggested && result.suggested !== rating, scheduled, was_new: !schedule.last_review,
    };
    if (!await commit({ attempts: [attempt], ...(scheduled && { schedules: [applyRating(schedule, rating)] }) })) return false;
    setPractised(true);
    if (mainIssue(result.grade)) setRepairs((n) => n + 1);
    setShowing(null);
    setQueue((q) => [...q.filter((e) => e !== entry), ...(rating === 'again' && !entry.repeat ? [{ ...entry, repeat: true }] : [])]);
    return true;
  }

  const minutes = minutesFor(left.length, data.attempts);
  return screen(
    <>
      {didYou}
      {/* The key gives every card its own state, so a grade can never land on a different card. */}
      <Card key={`${entry.id} ${entry.repeat}`} item={item} production={schedule.direction === 'production'} tag={entry.extra ? 'Extra practice' : entry.repeat ? 'Second try' : undefined}
        left={`${left.length} left${minutes ? `, about ${minutes} min` : ''}`} repair={repairs < MAX_REPAIRS} onNext={finish} />
    </>,
  );
}
