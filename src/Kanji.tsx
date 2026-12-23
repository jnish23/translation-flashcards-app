import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Volume2 } from 'lucide-react';
import type { Collection } from './backup';
import { type Dictionary, loadDictionary, nextLessons, readingFits, type Subject, subjectsFrom } from './subjects';
import { romajiToKana, typedKana } from './romaji';
import { applyRating, buildQueue, knownIds, knownSchedule, newSchedule } from './schedule';
import { say } from './speech';
import type { Item, Rating, Schedule } from './types';

type Commit = (records: Partial<Collection>) => Promise<boolean>;
type Kind = NonNullable<Item['kind']>;

const KIND: Record<Kind, [name: string, what: string]> = {
  part: ['Radical', 'A building block that appears inside kanji'],
  kanji: ['Kanji', 'One character, with a meaning and its readings'],
  word: ['Vocabulary', 'A real word you can say'],
};
const QUESTION: Record<Kind, string> = { part: 'What is this radical called?', kanji: 'What does this kanji mean? Type any one of its readings.', word: 'What does this word mean? Type how you say it.' };
const RATINGS: [Rating, string][] = [['again', 'Again'], ['hard', 'Hard'], ['good', 'Good']];

const HOW = <p className="input-hint"><strong>Radicals</strong> are the pieces, <strong>kanji</strong> are built from them, and <strong>vocabulary</strong> is the words that use those kanji. Each one unlocks once you have remembered its pieces on a later day. Kanji from your own phrases come first, then other everyday ones, starting with those that are the most useful for the least work. The names and stories were written by an AI model: they are memory pictures, not real history, and you can change them.</p>;

/** Radicals, then kanji, then vocabulary. `cards` are the phrases already saved. */
export function Kanji({ cards, study, commit }: { cards: Item[]; study: Collection; commit: Commit }) {
  const [dict, setDict] = useState<Dictionary | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => { loadDictionary().then(setDict, () => setFailed(true)); }, []);
  const subjects = useMemo(() => (dict ? subjectsFrom(cards, dict) : []), [cards, dict]);

  if (failed) return <div className="error-box" role="alert"><p>The kanji data did not load. Connect to the internet, close the app and open it again.</p></div>;
  if (!dict) return <p role="status">Loading the kanji…</p>;

  const queue = buildQueue(study.items, study.schedules, study.attempts);
  const due = queue.filter((s) => s.last_review);
  const lessons = nextLessons(subjects, study);
  const fresh = queue.filter((s) => !s.last_review);
  const quiz = due[0] ?? (lessons.length ? undefined : fresh[0]);
  const firstTime = !study.schedules.length;
  const known = <Known subjects={subjects} study={study} commit={commit} />;
  const item = quiz && study.items.find((i) => i.id === quiz.item_id);

  return (
    <div className="kanji-view">
      {firstTime && <>{HOW}{known}</>}
      {quiz && item ? <Quiz key={quiz.id} item={item} schedule={quiz} left={due.length + lessons.length * 2 + fresh.length} subject={subjects.find((s) => s.item.id === item.id)} subjects={subjects} study={study} commit={commit} />
        : lessons[0] ? <Lesson key={lessons[0].item.id} subject={lessons[0]} left={lessons.length} subjects={subjects} study={study} commit={commit} />
        : <div className="review-empty"><div className="review-empty__icon" aria-hidden="true">✓</div><h2>Nothing more today</h2><p>New ones unlock as you remember these.</p></div>}
      {!firstTime && known}
      <Credits />
    </div>
  );
}

/** Says which of the three this is, in words and in colour. */
function KindBanner({ kind, count }: { kind: Kind; count: string }) {
  return (
    <div className={`kind kind--${kind}`}>
      <strong>{KIND[kind][0]}</strong> <span className="review-counter">{count}</span>
      <p>{KIND[kind][1]}</p>
    </div>
  );
}

function Lesson({ subject, left, subjects, study, commit }: { subject: Subject; left: number; subjects: Subject[]; study: Collection; commit: Commit }) {
  const [item, setItem] = useState(subject.item);
  const [saving, setSaving] = useState(false);
  const save = async (schedule: Schedule) => {
    setSaving(true);
    if (!await commit({ items: [item], schedules: [schedule] })) setSaving(false);
  };
  return (
    <div className="review-card kanji-card">
      <KindBanner kind={item.kind!} count={`${left} to meet`} />
      <p className="kanji-card__glyph" lang="ja">{item.kanji}</p>
      <h2>{item.prompt}</h2>
      <Details item={item} subject={subject} subjects={subjects} study={study} />
      <EditStory item={item} onSave={setItem} />
      <button className="translate-btn" disabled={saving} onClick={() => void save({ ...newSchedule(item.id, 'recognition', new Date().toISOString()), id: item.id })}>Got it, ask me</button>
      <button className="show-answer-btn" disabled={saving} onClick={() => void save(knownSchedule(item.id))}>I know this already</button>
    </div>
  );
}

function Quiz({ item, schedule, subject, left, subjects, study, commit }: { item: Item; schedule: Schedule; subject?: Subject; left: number; subjects: Subject[]; study: Collection; commit: Commit }) {
  const [typed, setTyped] = useState('');
  const [shown, setShown] = useState(false);
  const [saving, setSaving] = useState(false);
  const answer = useRef<HTMLHeadingElement>(null);
  const id = useId();
  useEffect(() => { if (shown) answer.current?.focus(); }, [shown]);
  // The dictionary may have gained readings since this card was saved.
  const right = readingFits(typed, { ...item, reading: subject?.item.reading ?? item.reading }, subject?.also);
  const wrong = !!typed && !right;

  async function rate(rating: Rating) {
    setSaving(true);
    const saved = await commit({
      schedules: [applyRating(schedule, rating)],
      attempts: [{ id: crypto.randomUUID(), schedule_id: schedule.id, item_id: item.id, at: new Date().toISOString(), answer: typed, heard: null, grade: null, suggested: wrong ? 'again' : null, rating, disputed: wrong && rating !== 'again', scheduled: true, was_new: !schedule.last_review }],
    });
    if (!saved) setSaving(false);
  }

  return (
    <div className="review-card kanji-card">
      <KindBanner kind={item.kind!} count={`${left} left`} />
      <p className="kanji-card__glyph" lang="ja">{item.kanji}</p>
      {!shown ? (
        <form className="answer-form" onSubmit={(e) => { e.preventDefault(); setTyped(romajiToKana(typed).trim()); setShown(true); }}>
          <label htmlFor={id} className="input-label">{QUESTION[item.kind!]}</label>
          {item.kind !== 'part' && (
            <input id={id} className="input-textarea" lang="ja" maxLength={50} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoFocus
              placeholder="Romaji turns into hiragana" value={typed} onChange={(e) => setTyped(typedKana(e.target, e.nativeEvent as InputEvent))} />
          )}
          <button className="show-answer-btn">{typed ? 'Check' : 'Show answer'}</button>
        </form>
      ) : (
        <>
          <h2 ref={answer} tabIndex={-1}>{item.prompt}</h2>
          {typed && <p className={`verdict verdict--${right ? 'good' : 'again'}`}><span lang="ja">{typed}</span> {right ? 'is right.' : 'is not a reading of this. Choose Again, unless it was only a typing slip.'}</p>}
          <Details item={item} subject={subject} subjects={subjects} study={study} />
          <div className="review-rating" role="group" aria-label={typed ? 'Did you know the meaning too?' : 'How did it go?'}>
            {RATINGS.map(([value, label]) => <button key={value} className={`rating-btn rating-btn--${value}`} disabled={saving} onClick={() => void rate(value)}>{label}</button>)}
          </div>
          <EditStory item={item} onSave={(next) => void commit({ items: [next] })} />
        </>
      )}
    </div>
  );
}

function Details({ item, subject, subjects, study }: { item: Item; subject?: Subject; subjects: Subject[]; study: Collection }) {
  const mine = (i: Item) => study.items.find((s) => s.id === i.id) ?? i; // with any name the learner gave it
  const pieces = (subject?.needs ?? []).flatMap((id) => subjects.find((s) => s.item.id === id)?.item ?? []).map(mine);
  const uses = (subject?.uses ?? []).slice(0, 4).map(mine);
  return (
    <>
      {item.kind === 'word' && (
        <p className="reference__japanese" lang="ja">{item.reading} {'speechSynthesis' in window && <button type="button" className="bubble__btn" aria-label={`Hear: ${item.reading}`} onClick={() => say(item.kanji)}><Volume2 size={18} aria-hidden="true" /></button>}</p>
      )}
      {pieces.length > 0 && (
        <div>
          <p className="review-card__label">{item.kind === 'kanji' ? 'Built from these radicals' : 'Written with these kanji'}</p>
          <p className="kanji-card__parts">{pieces.map((p) => <span key={p.id} className={`tag kind--${p.kind}`}><span lang="ja">{p.kanji}</span> {p.prompt}</span>)}</p>
        </div>
      )}
      <p>{item.nuance || 'No story yet. Write one below: your own pictures stick best.'}</p>
      {uses.length > 0 && (
        <div>
          <p className="review-card__label">{item.kind === 'part' ? 'Kanji that use it' : 'Vocabulary that uses it'}</p>
          <ul className="kanji-card__uses">{uses.map((u) => <li key={u.id}><span lang="ja">{u.kanji}{u.kind === 'word' && `（${u.reading}）`}</span> {u.prompt}</li>)}</ul>
        </div>
      )}
      {item.kind === 'kanji' && <p className="input-hint">Readings: <span lang="ja">{(subject?.item ?? item).reading.replace(/\.([^、]+)/g, '（$1）')}</span>. Any one counts here. The vocabulary teaches you which to use when.</p>}
      {subject?.from && <p className="input-hint">From your phrase: <span lang="ja">{subject.from.kanji}</span></p>}
    </>
  );
}

function EditStory({ item, onSave }: { item: Item; onSave: (item: Item) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(item.prompt);
  const [story, setStory] = useState(item.nuance);
  if (!open) return <button type="button" className="export-btn" onClick={() => setOpen(true)}>Change the {item.kind === 'part' ? 'name' : 'meaning'} or story</button>;
  return (
    <form className="note" onSubmit={(e) => { e.preventDefault(); onSave({ ...item, prompt: name.trim(), nuance: story.trim(), updated_at: new Date().toISOString() }); setOpen(false); }}>
      <label className="input-label">{item.kind === 'part' ? 'Name' : 'Meaning'}<input className="input-textarea" required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label className="input-label">Story<textarea className="input-textarea" rows={3} maxLength={500} value={story} onChange={(e) => setStory(e.target.value)} /></label>
      <button className="export-btn">Save my version</button>
    </form>
  );
}

/** Every kanji, in teaching order. Skipping the known ones also skips their radicals. */
function Known({ subjects, study, commit }: { subjects: Subject[]; study: Collection; commit: Commit }) {
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const all = subjects.filter((s) => s.item.kind === 'kanji');
  const started = new Set(study.schedules.map((s) => s.item_id));
  const known = knownIds(study.schedules);
  const count = all.filter((s) => known.has(s.item.id)).length;

  function toggle(id: string) {
    const next = new Set(chosen);
    if (!next.delete(id)) next.add(id);
    setChosen(next);
  }
  async function save() {
    const items = all.filter((s) => chosen.has(s.item.id)).map((s) => s.item);
    if (await commit({ items, schedules: items.map((i) => knownSchedule(i.id)) })) setChosen(new Set());
  }

  return (
    <details className="phrase" open={!started.size || undefined}>
      <summary>Kanji: {count} of {all.length} known</summary>
      <p>Tap the ones you already know, so you are not taught them or their radicals. The ones from your phrases are first. Each comes back once in a month as a check.</p>
      <div className="kanji-grid">
        {all.map(({ item }) => {
          const state = known.has(item.id) ? 'known' : started.has(item.id) ? 'learning' : 'new';
          return state === 'new'
            ? <button key={item.id} lang="ja" aria-pressed={chosen.has(item.id)} onClick={() => toggle(item.id)}>{item.kanji}</button>
            : <span key={item.id} lang="ja" className={`kanji-grid--${state}`} title={state}>{item.kanji}</span>;
        })}
      </div>
      {chosen.size > 0 && <button className="translate-btn" onClick={() => void save()}>I know these {chosen.size}</button>}
    </details>
  );
}

function Credits() {
  const link = (href: string, text: string) => <a href={href} target="_blank" rel="noreferrer">{text}</a>;
  return (
    <details className="phrase">
      <summary>How this works, sources and licences</summary>
      {HOW}
      <p>Words and kanji come from the {link('https://www.edrdg.org/wiki/index.php/JMdict-EDICT_Dictionary_Project', 'JMdict')} and {link('https://www.edrdg.org/wiki/index.php/KANJIDIC_Project', 'KANJIDIC2')} dictionary files. They are the property of the {link('https://www.edrdg.org/', 'Electronic Dictionary Research and Development Group')}, and are used in conformance with the Group's {link('https://www.edrdg.org/edrdg/licence.html', 'licence')} ({link('https://creativecommons.org/licenses/by-sa/4.0/', 'CC BY-SA 4.0')}). They were converted by {link('https://github.com/scriptin/jmdict-simplified', 'jmdict-simplified')}, and shortened for this app.</p>
      <p>Most radicals come from {link('https://kanjivg.tagaini.net/', 'KanjiVG')}, copyright Ulrich Apel ({link('https://creativecommons.org/licenses/by-sa/3.0/', 'CC BY-SA 3.0')}), shortened for this app. Some were simplified by hand.</p>
      <p>The shortened files are in {link('https://github.com/jnish23/translation-flashcards-app/tree/main/src/data', 'the source code')}, under the same licences.</p>
    </details>
  );
}
