import type { Collection } from './backup';
import { PatternParts } from './Card';
import { Kanji } from './Kanji';
import { formForToday, knownForm, learning, nextForm, type Pattern, PATH, progressOf } from './patterns';
import { Roleplay } from './Roleplay';
import type { Scene } from './scenes';

type Commit = (records: Partial<Collection>) => Promise<boolean>;

const SECTIONS = [['talk', 'Role-play'], ['grammar', 'Grammar'], ['kanji', 'Kanji']] as const;
export type Section = typeof SECTIONS[number][0];

/** `data` includes deleted items. `live` is the phrases, and `study` the kanji section's own cards. */
export function Study({ data, live, study, commit, section, onSection, scene, onScene, onKnown, onTeach }: {
  data: Collection; live: Collection; study: Collection; commit: Commit;
  section: Section; onSection: (section: Section) => void;
  scene: Scene | null; onScene: (scene: Scene | null) => void;
  onKnown: (pattern: Pattern) => void;
  onTeach: (pattern: Pattern) => void;
}) {
  return (
    <div className="phrases-view">
      <div className="section-choice" role="group" aria-label="What to study">
        {SECTIONS.map(([id, label]) => <button key={id} aria-pressed={section === id} onClick={() => onSection(id)}>{label}</button>)}
      </div>
      {/* Hidden, not removed, so a conversation is still there afterwards. */}
      <div hidden={section !== 'talk'}><Roleplay data={data} commit={commit} scene={scene} onScene={onScene} /></div>
      {section === 'grammar' && <Grammar data={{ ...live, items: data.items.filter((i) => !i.kind) }} commit={commit} onKnown={onKnown} onTeach={onTeach} />}
      {section === 'kanji' && <Kanji cards={live.items} study={study} commit={commit} />}
    </div>
  );
}

/** One form to do next and the few in progress. The rest are out of the way: the app chooses. */
function Grammar({ data, commit, onKnown, onTeach }: { data: Collection; commit: Commit; onKnown: (pattern: Pattern) => void; onTeach: (pattern: Pattern) => void }) {
  const today = formForToday(data);
  const next = today ?? nextForm(data);
  const now = learning(data);
  const met = PATH.filter((p) => progressOf(p, data).state !== 'new').length;
  const title = (p: Pattern) => <strong lang={p.register ? undefined : 'ja'}>{p.form}</strong>;
  return (
    <>
      <section className="notes">
        <h2>{today || !next ? 'Next' : 'Enough for today'}</h2>
        {next ? (
          <div className="note">
            <p className="form-name">{title(next)}</p>
            <p>{next.meaning}</p>
            {!today && <p className="input-hint">{now.length ? 'Practise the ones below first. This comes by itself when they are going well.' : 'This comes by itself tomorrow, or when fewer reviews are waiting.'}</p>}
            <div className="phrase__actions">
              <button className={today ? 'translate-btn' : 'export-btn'} onClick={() => onTeach(next)}>{today ? 'Start' : 'Do it now anyway'}</button>
              {progressOf(next, data).state === 'new' && <button className="export-btn" onClick={() => void commit(knownForm(next, data)).then((saved) => { if (saved) onKnown(next); })}>I know this, show me another</button>}
            </div>
          </div>
        ) : <p>You have met every form.</p>}
      </section>
      {now.length > 0 && (
        <section className="notes">
          <h2>Learning now</h2>
          <ul className="phrase-list">
            {now.slice(0, 3).map((p) => {
              const { remembered, total } = progressOf(p, data);
              return <li key={p.id} className="note"><p>{title(p)} {p.meaning}</p><p className="input-hint">{remembered} of {total} sentences remembered on a later day</p></li>;
            })}
          </ul>
        </section>
      )}
      <details className="phrase all-forms">
        <summary>All forms: {met} of {PATH.length} met</summary>
        <p className="input-hint">You never need to open this. The app picks the next one for you. All were written by an AI model and are unverified.</p>
        <ul className="phrase-list">
          {PATH.map((p) => {
            const { state } = progressOf(p, data);
            return (
              <li key={p.id}>
                <details className="phrase">
                  <summary><span className="phrase-row__kanji" lang={p.register ? undefined : 'ja'}>{p.form}</span><span>{p.meaning}</span>{state !== 'new' && <span><span className="tag tag--verified">{state === 'done' ? 'Learned' : 'Learning'}</span></span>}</summary>
                  <PatternParts pattern={p} />
                  <button className="export-btn" onClick={() => onTeach(p)}>{state === 'new' ? 'Learn this one' : 'Do the lesson again'}</button>
                </details>
              </li>
            );
          })}
        </ul>
      </details>
    </>
  );
}
