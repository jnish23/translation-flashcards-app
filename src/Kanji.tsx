import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Volume2 } from 'lucide-react';
import type { Collection } from './backup';
import { type Dictionary, loadDictionary, meaningFits, nextLessons, readingFits, type Subject, subjectsFrom } from './subjects';
import { romajiToKana, typedKana } from './romaji';
import { applyRating, buildQueue, knownIds, knownSchedule, midnight, newSchedule } from './schedule';
import { say } from './speech';
import type { Item, Rating, Schedule } from './types';
import { focusNew } from './useAnswer';

type Commit = (records: Partial<Collection>) => Promise<boolean>;
type Kind = NonNullable<Item['kind']>;

const KIND: Record<Kind, [name: string, what: string]> = {
  part: ['Radical', 'A building block that appears inside kanji'],
  kanji: ['Kanji', 'One character, with a meaning and its readings'],
  word: ['Vocabulary', 'A real word you can say'],
};
const ASK_MEANING: Record<Kind, string> = { part: 'What is this radical called?', kanji: 'What does this kanji mean?', word: 'What does this word mean?' };

/** The card answered last, so that its grade can be looked at again and changed. */
interface Answered { item: Item; before: Schedule; at: Date; meaning: string; reading: string; missed: string; graded: Rating; rating: Rating; again?: boolean } // again: the second try of the day, which is only practice

const HOW = <p className="input-hint"><strong>Radicals</strong> are the pieces, <strong>kanji</strong> are built from them, and <strong>vocabulary</strong> is the words that use those kanji. Each one unlocks once you have remembered its pieces on a later day. Kanji from your own phrases come first, then other everyday ones, starting with those that are the most useful for the least work. The names and stories were written by an AI model: they are memory pictures, not real history, and you can change them. You type each answer in English, and how it is said in romaji or kana. It is graded for you, and a likely typing slip gets a second try.</p>;

/** Radicals, then kanji, then vocabulary. `cards` are the phrases already saved. */
export function Kanji({ cards, study, commit }: { cards: Item[]; study: Collection; commit: Commit }) {
  const [dict, setDict] = useState<Dictionary | null>(null);
  const [failed, setFailed] = useState(false);
  const [last, setLast] = useState<Answered | null>(null);
  const [looking, setLooking] = useState(false); // at the last answer, not at the next card
  useEffect(() => { loadDictionary().then(setDict, () => setFailed(true)); }, []);
  const subjects = useMemo(() => (dict ? subjectsFrom(cards, dict) : []), [cards, dict]);

  if (failed) return <div className="error-box" role="alert"><p>The kanji data did not load. Connect to the internet, close the app and open it again.</p></div>;
  if (!dict) return <p role="status">Loading the kanji…</p>;

  const queue = buildQueue(study.items, study.schedules, study.attempts);
  const due = queue.filter((s) => s.last_review);
  const lessons = nextLessons(subjects, study);
  const fresh = queue.filter((s) => !s.last_review);
  // Missed today and not asked again yet. Last, so that something else has come in between if possible.
  const now = midnight(new Date()).getTime();
  const missed = study.schedules.filter((s) => {
    const today = study.attempts.filter((a) => a.schedule_id === s.id && Date.parse(a.at) >= now);
    return today.length === 1 && today[0].rating === 'again' && study.items.some((i) => i.id === s.item_id);
  });
  const quiz = due[0] ?? (lessons.length ? undefined : fresh[0] ?? missed[0]);
  const secondTry = !!quiz && quiz === missed[0];
  const firstTime = !study.schedules.length;
  const known = <Known subjects={subjects} study={study} commit={commit} />;
  const item = quiz && study.items.find((i) => i.id === quiz.item_id);

  const left = due.length + lessons.length * 2 + fresh.length + missed.length;

  const record = (a: Answered, scheduled: boolean, schedule?: Schedule) => commit({
    ...(schedule && { schedules: [schedule] }),
    attempts: [{ id: crypto.randomUUID(), schedule_id: a.before.id, item_id: a.item.id, at: new Date().toISOString(), answer: [a.meaning, a.reading].filter(Boolean).join(' / '), heard: null, grade: null, suggested: a.graded, rating: a.rating, disputed: a.rating !== a.graded, scheduled, was_new: !a.before.last_review }],
  });

  /** A right answer goes straight on to the next card. A wrong one shows what it should have been. */
  async function answered(a: Answered) {
    setLast(a);
    setLooking(a.rating === 'again');
    const saved = await (a.again ? record(a, false) : record(a, true, applyRating(a.before, a.rating, a.at)));
    if (!saved) { setLast(last); setLooking(false); }
    return saved;
  }

  /** Worked out again from before the answer. One review more than the first grade, so it replaces it on every device. */
  async function regrade(a: Answered, rating: Rating) {
    const now = study.schedules.find((s) => s.id === a.before.id) ?? a.before;
    const changed = { ...a, rating };
    if (!await record(changed, false, { ...applyRating(a.before, rating, a.at), reviews: now.reviews + 1 })) return;
    setLast(changed);
    setLooking(false);
  }

  if (last && looking) return (
    <div className="kanji-view">
      <Answer last={last} item={study.items.find((i) => i.id === last.item.id) ?? last.item} left={left} subject={subjects.find((s) => s.item.id === last.item.id)} subjects={subjects} study={study} commit={commit}
        onNext={() => setLooking(false)} onRegrade={(rating) => regrade(last, rating)} />
    </div>
  );

  return (
    <div className="kanji-view">
      {last && (
        <div className="last-answer">
          <p role="status" className={`verdict verdict--${last.rating}`}>{last.rating === 'good' ? '✓' : '✗'} <span lang="ja">{last.item.kanji}</span> {last.item.prompt}{last.item.kind === 'word' && <span lang="ja">（{last.item.reading}）</span>}</p>
          <button className="export-btn" onClick={() => setLooking(true)}>Back</button>
        </div>
      )}
      {firstTime && <>{HOW}{known}</>}
      {quiz && item ? <Quiz key={`${quiz.id} ${secondTry}`} item={item} schedule={quiz} left={left} again={secondTry} subject={subjects.find((s) => s.item.id === item.id)} onAnswer={answered} />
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

function Quiz({ item, schedule, subject, left, again, onAnswer }: { item: Item; schedule: Schedule; subject?: Subject; left: number; again: boolean; onAnswer: (a: Answered) => Promise<boolean> }) {
  const [meaning, setMeaning] = useState('');
  const [reading, setReading] = useState('');
  const [slip, setSlip] = useState<'' | 'meaning' | 'reading'>(''); // what looked like a typing slip
  const [saving, setSaving] = useState(false);
  const meaningBox = useRef<HTMLInputElement>(null);
  const readingBox = useRef<HTMLInputElement>(null);
  const spoken = item.kind !== 'part';
  const typing = { className: 'input-textarea', autoComplete: 'off', autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false };

  async function grade(rating: Rating, said = reading, missed = '') {
    setSaving(true);
    if (!await onAnswer({ item, before: schedule, at: new Date(), meaning: meaning.trim(), reading: said, missed, graded: rating, rating, again })) setSaving(false);
  }

  function check(e: FormEvent) {
    e.preventDefault();
    if (!meaning.trim()) return meaningBox.current?.focus();
    if (spoken && !reading.trim()) return readingBox.current?.focus();
    const said = romajiToKana(reading).trim();
    setReading(said);
    const means = meaningFits(meaning, [item.prompt, ...subject?.means ?? []]);
    // The dictionary may have gained readings since this card was saved.
    const says = !spoken || readingFits(said, { ...item, reading: subject?.item.reading ?? item.reading }, subject?.also) ? 'right' : /[a-z]/i.test(said) ? 'close' : 'wrong';
    if (means === 'right' && says === 'right') return void grade('good', said);
    if (slip || means === 'wrong' || says === 'wrong') return void grade('again', said, [means !== 'right' && 'meaning', says !== 'right' && 'reading'].filter(Boolean).join(' and '));
    setSlip(means === 'close' ? 'meaning' : 'reading');
    (means === 'close' ? meaningBox : readingBox).current?.focus();
  }

  return (
    <div className="review-card kanji-card">
      <KindBanner kind={item.kind!} count={`${left} left`} />
      {again && <p className="input-hint">Second try</p>}
      <p className="kanji-card__glyph" lang="ja">{item.kanji}</p>
      <form className="answer-form" noValidate onSubmit={check}>
        <label className="input-label">{ASK_MEANING[item.kind!]}
          <input ref={meaningBox} {...typing} lang="en" maxLength={100} autoFocus enterKeyHint={spoken ? 'next' : 'done'} placeholder="In English" value={meaning} onChange={(e) => setMeaning(e.target.value)} />
        </label>
        {spoken && (
          <label className="input-label">{item.kind === 'word' ? 'How do you say it?' : 'Any one of its readings'}
            <input ref={readingBox} {...typing} lang="ja" maxLength={50} enterKeyHint="done" placeholder="Romaji turns into hiragana" value={reading} onChange={(e) => setReading(typedKana(e.target, e.nativeEvent as InputEvent))} />
          </label>
        )}
        {slip && <p role="alert" className="verdict verdict--hard">Close. Is there a typing slip in the {slip}? Try once more.</p>}
        <button className="translate-btn" disabled={saving}>Check</button>
        <button type="button" className="show-answer-btn" disabled={saving} onClick={() => void grade('again')}>I don't know</button>
      </form>
    </div>
  );
}

/** What the answer should have been. Shown after a mistake, and by "Back". */
function Answer({ last, item, left, subject, subjects, study, commit, onNext, onRegrade }: { last: Answered; item: Item; left: number; subject?: Subject; subjects: Subject[]; study: Collection; commit: Commit; onNext: () => void; onRegrade: (rating: Rating) => Promise<void> }) {
  const [saving, setSaving] = useState(false);
  const good = last.rating === 'good';
  return (
    <div className="review-card kanji-card">
      <KindBanner kind={item.kind!} count={`${left} left`} />
      <p className="kanji-card__glyph" lang="ja">{item.kanji}</p>
      <h2 ref={focusNew} tabIndex={-1}>{item.prompt}</h2>
      <p className={`verdict verdict--${last.rating}`}>{good ? 'Marked right.' : last.missed ? `Wrong ${last.missed}.` : 'Marked wrong.'} {last.meaning || last.reading ? <>You typed: {last.meaning} <span lang="ja">{last.reading}</span></> : 'You did not know it.'}</p>
      <button className="translate-btn" disabled={saving} onClick={onNext}>Next</button>
      {!last.again && <button className="show-answer-btn" disabled={saving} onClick={() => { setSaving(true); void onRegrade(good ? 'again' : 'good').finally(() => setSaving(false)); }}>{good ? 'Mark it wrong instead' : 'I was right, mark it right'}</button>}
      <Details item={item} subject={subject} subjects={subjects} study={study} />
      <EditStory item={item} onSave={(next) => void commit({ items: [next] })} />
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
