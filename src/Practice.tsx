import { type ReactNode, useEffect, useRef, useState } from 'react';
import type { Collection } from './backup';
import { Card, HearIt, type Result, type Then, VerifiedBadge } from './Card';
import { AUDIENCE_LABEL, mainIssue } from './grading';
import { useHumanCheck } from './HumanCheck';
import { Build, Lesson } from './Lesson';
import { newNote } from './notes';
import { cueFades, formForToday, formToRefresh, freshSentence, knownForm, nextForm, type Pattern, taughtToday } from './patterns';
import { applyRating, attemptedToday, buildQueue, markKnown, minutesFor, sayable, setAside, slipping } from './schedule';
import { hush } from './speech';
import type { Attempt, Item } from './types';
import { focusNew } from './useAnswer';

const LATER_KEY = 'grammar-later'; // the day the opening grammar was put off, or the refresher was done
const REFRESHED_KEY = 'refreshed'; // when each form last had a refresher
const SAY_KEY = 'say-today'; // the sentence to use in real life, and the day it was suggested
const SAID_KEY = 'said-for-real'; // shortcut: counted on this device only, make it a record if it should sync
const MAX_REPAIRS = 5; // a session: saying every correction out loud would make it too long
const STOP_AT = 12; // first tries, about ten minutes. Everything after that can wait for tomorrow
const STOP_AFTER_LESSON = 8;
const WORTH_STOPPING = 3; // fewer cards than this may as well be finished
const SECOND_TRY = 5; // this many cards later: long enough to have to remember it, and before the learner stops
const MAX_CHANCES = 3; // days to offer one sentence for real life

/** extra: practice only, it never moves the schedule. picked: chosen by the learner in Phrases, so it comes first. */
interface Entry { id: string; item_id: string; repeat: boolean; extra?: true; picked?: true }

/** Something said well today, to use for real. To the child if there is one, because that chance comes every day, and checked by a person if possible. */
function goodToday({ items, attempts }: Collection, now = new Date()): Item | undefined {
  const good = [...attempts].sort((a, b) => a.at.localeCompare(b.at)).filter((a) => a.rating === 'good' && a.answer && new Date(a.at).toDateString() === now.toDateString()).map((a) => a.item_id);
  const said = good.flatMap((id) => items.find((i) => i.id === id) ?? []);
  const child = said.filter((i) => i.audience === 'child');
  return child.find((i) => i.verified_by) ?? child.at(-1) ?? said.find((i) => i.verified_by) ?? said.at(-1);
}

const read = <T,>(key: string): T | null => { try { return JSON.parse(localStorage.getItem(key) ?? 'null'); } catch { return null; } };
interface ToSay { day: string; id: string; again?: number } // again: how often there was no chance to say it
const suggested = () => read<ToSay>(SAY_KEY);
const WEEK = 7 * 86_400_000;
/** Forms that had a refresher in the last week. The same three words again so soon would teach nothing. */
const refreshed = () => Object.entries(read<Record<string, number>>(REFRESHED_KEY) ?? {}).filter(([, at]) => Date.now() - at < WEEK);

/** `all` is the phrases with the deleted ones, so that a grammar form the learner deleted is not taught again. */
export function Practice({ data, all, commit, pulls, asked, onAsked, skipped, picked, onFinished, next }: {
  data: Collection;
  all: Collection;
  commit: (records: Partial<Collection>) => Promise<boolean>;
  pulls: number; // goes up when another device's work has arrived
  asked: Pattern | null; // a form chosen in Study
  onAsked: () => void; // it has been dealt with
  skipped: Pattern | null; // the last form marked as known in Study
  picked: { ids: string[] } | null; // phrases to practise now, chosen elsewhere. A new object each time
  onFinished: () => void;
  next: { label: string; go: () => void } | null; // what to offer when the cards are done
}) {
  const start = (extra = 0): Entry[] => buildQueue(data.items, data.schedules, data.attempts, new Date(), extra).map((s) => ({ id: s.id, item_id: s.item_id, repeat: false }));
  const today = new Date().toDateString();
  const opening = (): { pattern: Pattern; teach: boolean } | null => {
    if (localStorage.getItem(LATER_KEY) === today) return null;
    const form = formForToday(all);
    if (form) return { pattern: form, teach: true };
    const weak = formToRefresh(all, new Date(), refreshed().map(([id]) => id));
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
  const [wrong, setWrong] = useState<Item | null>(null); // it went wrong for real: what did the learner want to say?
  const [tries, setTries] = useState(0); // first tries this session
  const [resting, setResting] = useState<'enough' | 'picked' | null>(null); // a good place to stop, though there is more
  const [goingOn, setGoingOn] = useState(false); // the learner wanted more, so it does not stop again
  const [lastPicked, setLastPicked] = useState(picked);
  const savingNote = useRef(false); // a second tap must not add it twice
  const humanCheck = useHumanCheck({ data, commit });
  const [showing, setShowing] = useState<string | null>(null); // stays on screen even if another device answers it

  // Skip anything deleted since the session was built, or already answered on another device.
  const seen = attemptedToday(data.attempts);
  const left = queue.flatMap((entry) => {
    const schedule = data.schedules.find((s) => s.id === entry.id);
    const item = data.items.find((i) => i.id === schedule?.item_id);
    return schedule && item && (entry.repeat || entry.extra || entry.id === showing || !seen.has(item.id)) ? [{ entry, schedule, item }] : [];
  });
  const finished = !left.length;
  const stopAt = taughtToday(all.items) ? STOP_AFTER_LESSON : STOP_AT;
  /** Due today counts as a real review, even if it is past what fits or its other direction is due as well. */
  const realToday = () => new Set([...start(), ...data.schedules.filter((s) => s.last_review && new Date(s.due_date) <= new Date() && !seen.has(s.item_id))].map((e) => e.id));
  if (left.length && left[0].entry.id !== showing) setShowing(left[0].entry.id);

  const picking = left.some((c) => c.entry.picked);

  // The app can stay open for days. Start the new day's session, keeping the card on screen.
  if (day !== today) {
    const real = realToday(); // a rehearsal yesterday may be due today, and the other way round
    const kept = left.map((c) => c.entry).filter((e, i) => !i || e.picked).map((e): Entry => (e.extra || e.picked ? { ...e, extra: real.has(e.id) ? undefined : true } : e));
    setDay(today);
    setQueue([...kept, ...start().filter((e) => !kept.some((k) => k.item_id === e.item_id))]);
    if (!opener || !touched) setOpener(opening()); // a lesson under way stays too
    setPractised(false);
    setTouched(!!opener && touched);
    setRepairs(0);
    setTries(0);
    setResting(null);
    setGoingOn(false);
  }
  // After the new day, so that a phrase chosen just past midnight is not lost.
  if (lastPicked !== picked) {
    setLastPicked(picked);
    setTouched(true);
    setResting(null);
    const real = realToday(); // the rest is rehearsal
    const set = (picked?.ids ?? []).flatMap((id): Entry[] => {
      const s = data.schedules.find((x) => x.item_id === id && x.direction === 'production');
      return s ? [{ id: s.id, item_id: id, repeat: false, picked: true, ...(!real.has(s.id) && { extra: true }) }] : [];
    });
    setQueue((q) => [...set, ...q.filter((e) => !set.some((x) => x.item_id === e.item_id))]);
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
    // What the learner picked, rehearsals and second tries still to come are kept.
    setQueue((q) => {
      const mine = q.filter((e) => e.picked);
      const fresh = start().filter((f) => !mine.some((e) => e.item_id === f.item_id));
      return [...mine, ...fresh, ...q.filter((e) => !e.picked && (e.repeat || e.extra) && !fresh.some((f) => f.item_id === e.item_id))];
    });
    setOpener(opening());
  }

  const another = known && !asked && nextForm(all);
  const done = practised && !asked && (!!resting || (finished && !opener && !another));
  function keepToSay(pick: ToSay | null) {
    if (pick) localStorage.setItem(SAY_KEY, JSON.stringify(pick)); else localStorage.removeItem(SAY_KEY);
    setToSay(pick);
  }
  useEffect(() => {
    if (!done) return;
    onFinished();
    const item = goodToday(data);
    if (item && suggested()?.day !== today) {
      keepToSay({ day: today, id: item.id });
    }
    const more = freshSentence(all);
    if (more) void commit(more);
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
  if (another && !picking) return screen(
    <div className="review-card lesson">
      <h2 ref={focusNew} tabIndex={-1}>You know <span lang={known.register ? undefined : 'ja'}>{known.form}</span></h2>
      <p>No lesson needed. It comes back once, in a month, to check. Would you like another one?</p>
      <p className="form-name"><strong lang={another.register ? undefined : 'ja'}>{another.form}</strong></p>
      <p>{another.meaning}</p>
      <button className="translate-btn" onClick={() => { setKnown(null); setResting(null); setOpener({ pattern: another, teach: true }); }}>Yes, this one</button>
      <button className="show-answer-btn" onClick={() => void knowToo(another)}>I know that one too</button>
      <button className="show-answer-btn" onClick={putOff}>No more grammar today</button>
    </div>,
  );
  const teaching = asked || (!picking && !resting); // the learner's own choice of cards comes before the app's choice of grammar
  if (pattern && teaching && (asked || opener?.teach)) {
    return screen(<Lesson key={pattern.id} pattern={pattern} data={all} commit={commit} onLater={putOff} onKnown={() => { onAsked(); setKnown(pattern); setStale(true); }} onDone={(missed) => {
      onAsked();
      setKnown(null);
      setPractised(true);
      setResting(null);
      if (missed) setQueue((q) => {
        const others = q.filter((e) => e.item_id !== missed.item_id); // it may be waiting for a second try already
        return [...others.slice(0, SECOND_TRY), { id: missed.id, item_id: missed.item_id, repeat: true }, ...others.slice(SECOND_TRY)];
      });
      setStale(true);
    }} />);
  }
  if (pattern && teaching) {
    const refresh = () => {
      localStorage.setItem(REFRESHED_KEY, JSON.stringify({ ...Object.fromEntries(refreshed()), [pattern.id]: Date.now() }));
      putOff();
    };
    return screen(<Build pattern={pattern} intro="A quick refresher first. This one went wrong a day or two ago." onDone={refresh} onLater={refresh} />);
  }

  const sayItem = data.items.find((i) => i.id === toSay?.id);
  const asking = sayItem && toSay!.day !== today;
  const saidCount = read<number>(SAID_KEY) ?? 0;

  function answerSaid(how: 'said' | 'no chance' | 'wrong') {
    const chances = (toSay?.again ?? 0) + 1;
    keepToSay(how === 'no chance' && chances < MAX_CHANCES ? { day: today, id: toSay!.id, again: chances } : null);
    if (how === 'said') localStorage.setItem(SAID_KEY, String(saidCount + 1));
    if (how !== 'wrong') return;
    setWrong(sayItem!);
    const s = data.schedules.find((x) => x.item_id === toSay?.id && x.direction === 'production');
    // Soon, but not in place of the card on screen.
    if (s && !left.some((c) => c.item.id === s.item_id)) setQueue((q) => [...q.slice(0, 3), { id: s.id, item_id: s.item_id, repeat: true, extra: true }, ...q.slice(3)]);
  }
  const didYou = asking ? (
    <section className="note said" aria-label="Yesterday's sentence">
      <p>Did you get to say this? <strong>{sayItem.prompt}</strong></p>
      <div className="phrase__actions">
        <button className="export-btn" onClick={() => answerSaid('said')}>I said it</button>
        <button className="export-btn" onClick={() => answerSaid('no chance')}>No chance yet</button>
        <button className="export-btn" onClick={() => answerSaid('wrong')}>It went wrong</button>
      </div>
    </section>
  ) : wrong && (
    <form className="note said" aria-label="What went wrong" onSubmit={(e) => {
      e.preventDefault();
      const text = String(new FormData(e.currentTarget).get('wanted')).trim();
      if (!text || savingNote.current) return;
      savingNote.current = true;
      void commit({ items: [newNote(text, wrong.context, wrong.audience ?? 'child')] }).then((saved) => { savingNote.current = false; if (saved) setWrong(null); });
    }}>
      <label className="input-label">What did you want to say?<input name="wanted" className="input-textarea" maxLength={300} placeholder="In English is fine" autoComplete="off" /></label>
      <div className="phrase__actions">
        <button className="export-btn">Save it for Translate</button>
        <button type="button" className="export-btn" onClick={() => setWrong(null)}>Skip</button>
      </div>
    </form>
  );

  const stopped = !!resting && (left.length > 0 || !!opener);
  const goOn = (cards?: Entry[]) => { setGoingOn(true); setResting(null); if (cards) setQueue(cards); };
  if (stopped || finished) {
    const due = stopped ? [] : start(); // anything saved or restored since the session was built
    const more = due.length ? due : start(5);
    const can = sayable(data);
    const before = sayable(data, new Date(Date.now() - WEEK));
    const title = stopped ? (resting === 'picked' ? 'Those are done' : 'That was the important part') : due.length ? 'More is ready' : practised ? 'Done for today!' : 'Nothing due right now';
    const suggestion = next && <button className="translate-btn" onClick={next.go}>{next.label}</button>;
    return screen(
      <>
        {didYou}
        <div className="review-empty">
          <div className="review-empty__icon" aria-hidden="true">✓</div>
          <h2>{title}</h2>
          {stopped && resting === 'enough' && <p>You can stop here. The rest can wait until tomorrow.</p>}
          {!stopped && !due.length && !practised && <p>Come back tomorrow, or save new phrases from Translate.</p>}
          {due.length > 0 && <button className="translate-btn" onClick={() => goOn(due)}>Practise {due.length}</button>}
          {sayItem && !asking && (
            <section className="reference" aria-label="Say this today">
              <p className="review-card__label">Say this for real {sayItem.audience && <span className="tag">To: {AUDIENCE_LABEL[sayItem.audience]}</span>} <VerifiedBadge item={sayItem} /></p>
              <p className="reference__japanese" lang="ja">{sayItem.kanji}</p>
              <p>{sayItem.prompt}</p>
              {sayItem.context && <p className="review-card__context">When it happens next: {sayItem.context}</p>}
              <HearIt text={sayItem.kanji} />
            </section>
          )}
          {(can > 0 || saidCount > 0) && (
            <p className="progress">
              {can > 0 && <>You can say <strong>{can}</strong> {can === 1 ? 'sentence' : 'sentences'} from memory{before > 0 && can > before && `. That is ${can - before} more than last week`}. </>}
              {saidCount > 0 && <>Said for real: <strong>{saidCount}</strong>.</>}
            </p>
          )}
          {stopped ? (
            <>
              {resting === 'enough' && suggestion}
              <button className={resting === 'enough' ? 'show-answer-btn' : 'translate-btn'} onClick={() => { if (resting === 'enough' || tries >= stopAt) goOn(); else setResting(null); }}>{resting === 'enough' ? `Do ${left.length} more` : "Go on with today's practice"}</button>
            </>
          ) : !due.length && (practised && humanCheck ? humanCheck : suggestion)}
          {!stopped && !due.length && more.length > 0 && <button className="show-answer-btn" onClick={() => goOn(more)}>Practise {more.length} more</button>}
        </div>
      </>,
    );
  }

  const [{ entry, schedule, item }] = left;
  const firsts = left.filter((c) => !c.entry.repeat && !c.entry.extra).length;

  async function finish(result: Result, then?: Then): Promise<boolean> {
    const { rating } = result;
    // Only the first try of the day moves the schedule. Another tab may have had it already.
    const scheduled = !entry.extra && !attemptedToday(data.attempts).has(item.id);
    const now = new Date();
    const attempt: Attempt = {
      ...result, id: crypto.randomUUID(), schedule_id: schedule.id, item_id: item.id, at: now.toISOString(),
      disputed: !!result.suggested && result.suggested !== rating, scheduled, was_new: !schedule.last_review,
    };
    const moved = then === 'aside' ? setAside(schedule, now) : applyRating(schedule, rating, now);
    if (!await commit({
      attempts: [attempt], ...((scheduled || then === 'aside') && { schedules: [moved] }),
      ...(then === 'remove' && { items: [{ ...item, deleted: true, updated_at: now.toISOString() }] }),
    })) return false;
    setPractised(true);
    if (mainIssue(result.grade) || rating === 'again') setRepairs((n) => n + 1);
    setShowing(null);
    const tried = tries + Number(!entry.repeat && !entry.extra);
    setTries(tried);
    const again: Entry | null = rating === 'again' && !entry.repeat && !then ? { ...entry, repeat: true } : null;
    const rest = left.slice(1).map((c) => c.entry);
    const enough = !goingOn && !(again && entry.picked) && !rest.some((e) => e.picked) && tried >= stopAt && rest.filter((e) => !e.repeat).length >= WORTH_STOPPING;
    const waiting = rest.some((e) => e.repeat); // second tries first, and then stop. The card just missed is too fresh for one
    if (entry.picked && !again && !rest.some((e) => e.picked)) setResting(rest.length || opener ? 'picked' : null);
    else if (enough && !waiting) setResting('enough');
    setQueue((q) => {
      let others = q.filter((e) => e !== entry);
      if (enough) others = [...others.filter((e) => e.repeat), ...others.filter((e) => !e.repeat)];
      const at = entry.picked ? Math.min(SECOND_TRY, others.filter((e) => e.picked).length) : SECOND_TRY;
      return again ? [...others.slice(0, at), again, ...others.slice(at)] : others;
    });
    return true;
  }

  async function knowCard() {
    if (!await commit({ schedules: [markKnown(schedule)] })) return;
    hush();
    setPractised(true);
    setShowing(null);
    if (entry.picked && !left.slice(1).some((c) => c.entry.picked)) setResting(left.length > 1 || opener ? 'picked' : null);
    setQueue((q) => q.filter((e) => e !== entry));
  }

  /** What was wrong the last time it was missed, to point at if it is missed again. */
  const lastPart = () => data.attempts.filter((a) => a.item_id === item.id && a.grade?.conveys_intent).sort((a, b) => b.at.localeCompare(a.at)).map((a) => mainIssue(a.grade)?.replacement).find(Boolean) ?? null;
  const ordinary = !entry.repeat && !entry.extra;
  const beyond = goingOn ? 0 : firsts - Math.max(entry.repeat ? 0 : 1, stopAt - tries); // cards after the stopping point
  const shown = picking ? left.map((c) => !!c.entry.picked).lastIndexOf(true) + 1 : left.length - (beyond >= WORTH_STOPPING ? beyond : 0);
  const minutes = minutesFor(shown, data.attempts);
  return screen(
    <>
      {didYou}
      {/* The key gives every card its own state, so a grade can never land on a different card. */}
      <Card key={`${entry.id} ${entry.repeat}`} item={item} production={schedule.direction === 'production'} tag={entry.extra ? 'Extra practice' : entry.repeat ? 'Second try' : undefined}
        left={`${shown} left${minutes ? `, about ${minutes} min` : ''}`} repair={repairs < MAX_REPAIRS} faded={cueFades(item, schedule.stability, all.items)}
        slips={ordinary && slipping(schedule, data.attempts) ? { part: lastPart() } : undefined}
        onKnown={ordinary && !schedule.last_review && item.id.startsWith('starter-') ? () => void knowCard() : undefined} onNext={finish} />
    </>,
  );
}
