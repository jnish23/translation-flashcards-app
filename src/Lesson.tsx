import { useEffect, useRef, useState } from 'react';
import { AnswerInput } from './AnswerInput';
import type { Collection } from './backup';
import { Card, HearIt, PatternParts, type Result } from './Card';
import { hiragana } from './grading';
import { type Make, makeFits, knownForm, type Pattern, patternItems, progressOf, SAY, startPattern, TRY } from './patterns';
import { romajiToKana } from './romaji';
import { applyRating, attemptedToday } from './schedule';
import type { Attempt, Item, Schedule } from './types';
import { focusNew, useAnswer } from './useAnswer';

type Commit = (records: Partial<Collection>) => Promise<boolean>;

const Unverified = () => <span className="tag tag--unverified">Unverified</span>;

const logged = (result: Result, item: Item, scheduled: boolean, was_new = true): Attempt => ({
  ...result, id: crypto.randomUUID(), schedule_id: item.id, item_id: item.id, at: new Date().toISOString(),
  disputed: !!result.suggested && result.suggested !== result.rating, scheduled, was_new,
});

/**
 * One grammar form: try it first, and only then be taught. Understand one sentence, change three words, say a new sentence.
 * Tone drills have no words to change, and knowing one listener's version says nothing about the others, so they skip those steps.
 */
export function Lesson({ pattern, data, commit, onDone, onKnown, onLater }: { pattern: Pattern; data: Collection; commit: Commit; onDone: (missed?: Schedule) => void; onKnown: () => void; onLater: () => void }) {
  const [items] = useState(() => patternItems(pattern));
  const [step, setStep] = useState<'try' | 'hear' | 'rule' | 'make' | 'say'>(() => {
    if (pattern.register) return 'rule';
    // Already taught, or already tried and its answer seen: a right answer now would not show it was known.
    return data.items.some((i) => i.pattern === pattern.id && !i.deleted) || data.attempts.some((a) => a.item_id === items[TRY].id) ? 'hear' : 'try';
  });
  const later = <button className="show-answer-btn" onClick={onLater}>Not today</button>;
  const known = progressOf(pattern, data).state === 'new' && (
    <button className="show-answer-btn" onClick={() => void commit(knownForm(pattern, data)).then((saved) => { if (saved) onKnown(); })}>I know this already</button>
  );

  if (step === 'try') return (
    <>
      <p className="input-hint">Today's grammar. Try it before anything is explained. If you can already say it, there is no lesson.</p>
      <Card key="try" item={items[TRY]} production repair={false} onTeach={() => setStep('hear')} onNext={async (result) => {
        const attempts = [logged(result, items[TRY], false)];
        if (result.rating !== 'good') {
          if (!await commit({ attempts })) return false;
          setStep('hear');
          return true;
        }
        // Said correctly without help: no lesson, one check in a month.
        if (!await commit({ attempts, ...knownForm(pattern, data) })) return false;
        onDone();
        onKnown();
        return true;
      }} />
      {known}
      {later}
    </>
  );

  if (step === 'say') return (
    <>
      <Card key="say" item={items[SAY]} production tag="New sentence" repair onNext={async (result) => {
        const { items: added, schedules } = startPattern(pattern, data);
        const { id } = items[SAY];
        const mine = [...schedules, ...data.schedules].find((s) => s.item_id === id)!;
        const missed = result.rating === 'again';
        // In a lesson done again, a right answer straight after the teaching proves little, but a miss is a miss.
        const counts = schedules.includes(mine) || (missed && !attemptedToday(data.attempts).has(id));
        const changed = [...schedules.filter((s) => s !== mine), ...(counts ? [applyRating(mine, result.rating)] : [])];
        if (!await commit({ items: added, schedules: changed, attempts: [logged(result, items[SAY], counts, !mine.last_review)] })) return false;
        onDone(missed ? mine : undefined);
        return true;
      }} />
      {later}
    </>
  );

  if (step === 'make') return <Build pattern={pattern} onDone={() => setStep('say')} onLater={onLater} />;

  const first = items[0];
  return (
    <>
      <div className="review-card lesson">
        <p className="review-card__label">Today's grammar <Unverified /></p>
        {step === 'hear' ? <Guess item={first} wrong={pattern.wrong!} onDone={() => setStep('rule')} /> : (
          <>
            <h2 ref={focusNew} tabIndex={-1}><span lang={pattern.register ? undefined : 'ja'}>{pattern.form}</span></h2>
            <p><strong>{pattern.meaning}</strong></p>
            <p className="reference__japanese" lang="ja">{first.kanji}</p>
            <p>{first.prompt}</p>
            <HearIt text={first.kanji} />
            <PatternParts pattern={pattern} />
            <button className="translate-btn" onClick={() => setStep(pattern.make ? 'make' : 'say')}>{pattern.make ? 'Let me build it' : 'Let me say one'}</button>
          </>
        )}
      </div>
      {known}
      {later}
    </>
  );
}

/** Work out the meaning from the situation, before the rule. The choices differ only in what the grammar says. */
function Guess({ item, wrong, onDone }: { item: Item; wrong: [string, string]; onDone: () => void }) {
  const [picked, setPicked] = useState<string | null>(null);
  // Any fixed order will do, as long as the right one is not always in the same place.
  const choices = [item.prompt, ...wrong].sort((a, b) => a.length % 7 - b.length % 7 || a.localeCompare(b));
  return (
    <>
      <p>{item.context}</p>
      <p ref={focusNew} tabIndex={-1} className="reference__japanese" lang="ja">{item.kanji}</p>
      <p lang="ja">{item.reading}</p>
      <HearIt text={item.kanji} />
      <p id="guess">What does it mean?</p>
      <div className="choices" role="group" aria-labelledby="guess">
        {choices.map((c) => (
          <button key={c} className={`show-answer-btn${picked && c === item.prompt ? ' choice--right' : ''}`} disabled={!!picked} aria-pressed={picked === c} onClick={() => setPicked(c)}>{c}</button>
        ))}
      </div>
      {picked && (
        <>
          <p ref={focusNew} tabIndex={-1} className={`verdict verdict--${picked === item.prompt ? 'good' : 'hard'}`}>{picked === item.prompt ? 'Yes, that is it.' : `It means: ${item.prompt}`}</p>
          <button className="translate-btn" onClick={onDone}>See how it works</button>
        </>
      )}
    </>
  );
}

/** Change three words into the form. Checked on the device, so it works offline. A miss comes back once. */
export function Build({ pattern, intro, onDone, onLater }: { pattern: Pattern; intro?: string; onDone: () => void; onLater: () => void }) {
  const [queue, setQueue] = useState(() => pattern.make!.map((word) => ({ word, again: false })));
  const [{ word, again }] = queue;
  function next(right: boolean) {
    const rest = [...queue.slice(1), ...(right || again ? [] : [{ word, again: true }])];
    if (rest.length) setQueue(rest); else onDone();
  }
  return (
    <>
      {intro && <p className="input-hint">{intro}</p>}
      <BuildOne key={`${word[0]} ${again}`} pattern={pattern} word={word} left={queue.length} again={again} onNext={next} />
      <button className="show-answer-btn" onClick={onLater}>Not today</button>
    </>
  );
}

function BuildOne({ pattern, word, left, again, onNext }: { pattern: Pattern; word: Make; left: number; again: boolean; onNext: (right: boolean) => void }) {
  const input = useAnswer();
  const [checked, setChecked] = useState<string | null>(null);
  const result = useRef<HTMLParagraphElement>(null);
  const [text, reading, gloss, answer, answerReading] = word;
  const right = checked !== null && makeFits(checked, word);
  useEffect(() => { if (checked !== null) result.current?.focus(); }, [checked]);

  return (
    <div className="review-card lesson">
      <p className="review-card__label">{again ? 'Once more' : 'Change the word'} <Unverified /> <span className="review-counter">{left} left</span></p>
      <p className="build"><strong lang="ja">{text}</strong>{hiragana(text) !== reading && <span lang="ja">{reading}</span>}<span>{gloss}</span></p>
      <p>Make it <strong lang="ja">{pattern.form}</strong></p>
      <details className="form-hint"><summary>How it is built</summary><PatternParts pattern={pattern} /></details>
      {checked === null ? (
        <>
          <AnswerInput input={input} disabled={false} onSubmit={() => { const typed = romajiToKana(input.answer).trim(); if (typed && !input.transcribing) setChecked(typed); }}>
            <button className="translate-btn" disabled={!input.answer.trim() || input.transcribing}>Check</button>
          </AnswerInput>
          <button className="show-answer-btn" onClick={() => setChecked('')}>Show me</button>
        </>
      ) : (
        <>
          <p ref={result} tabIndex={-1} className={`verdict verdict--${right ? 'good' : 'again'}`}>{right ? 'Yes!' : checked ? <>You: <span lang="ja">{checked}</span></> : 'Here it is.'}</p>
          <p className="reference__japanese" lang="ja">{answer}</p>
          {answer !== answerReading && <p lang="ja">{answerReading}</p>}
          <HearIt text={answer} />
          <p>Say it out loud once.</p>
          <button className="translate-btn" onClick={() => onNext(right)}>Next</button>
          {!right && checked && input.heard !== null && <button className="show-answer-btn" onClick={() => onNext(true)}>I said it right, it misheard me</button>}
        </>
      )}
    </div>
  );
}
