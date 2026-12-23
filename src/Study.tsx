import { useState } from 'react';
import type { Collection } from './backup';
import { Kanji } from './Kanji';
import { nextForm, type Pattern, PATTERNS, patternItems, progressOf, startPattern } from './patterns';
import { Examples, PatternParts } from './Practice';
import { Roleplay } from './Roleplay';

type Commit = (records: Partial<Collection>) => Promise<boolean>;

const SECTIONS = [['talk', 'Role-play'], ['grammar', 'Grammar'], ['kanji', 'Kanji']] as const;

/** `data` includes deleted items. `live` is the phrases, and `study` the kanji section's own cards. */
export function Study({ data, live, study, commit }: { data: Collection; live: Collection; study: Collection; commit: Commit }) {
  const [section, setSection] = useState<typeof SECTIONS[number][0]>('talk');
  return (
    <div className="phrases-view">
      <div className="section-choice" role="group" aria-label="What to study">
        {SECTIONS.map(([id, label]) => <button key={id} aria-pressed={section === id} onClick={() => setSection(id)}>{label}</button>)}
      </div>
      {/* Hidden, not removed, so a conversation is still there afterwards. */}
      <div hidden={section !== 'talk'}><Roleplay data={data} commit={commit} /></div>
      {section === 'grammar' && <Drills data={data} commit={commit} />}
      {section === 'kanji' && <Kanji cards={live.items} study={study} commit={commit} />}
    </div>
  );
}

/** The grammar path, in teaching order, then the tone drills. Any of them can be added early. */
function Drills({ data, commit }: { data: Collection; commit: Commit }) {
  const next = nextForm(data);
  return (
    <>
      <p className="input-hint">Practice teaches these one at a time, from the top. The next one comes once you have remembered most of the sentences of the one before on a later day. You can also add any of them yourself. All were written by an AI model and are unverified.</p>
      {([['Grammar path', false], ['Same message, different listener', true]] as const).map(([title, register]) => (
        <section key={title} className="notes">
          <h2>{title}</h2>
          <ul className="phrase-list">
            {PATTERNS.filter((p) => !!p.register === register).map((p) => <li key={p.id}><PatternCard pattern={p} next={p === next} data={data} commit={commit} /></li>)}
          </ul>
        </section>
      ))}
    </>
  );
}

function PatternCard({ pattern, next, data, commit }: { pattern: Pattern; next: boolean; data: Collection; commit: Commit }) {
  const all = patternItems(pattern);
  const missing = startPattern(pattern, data);
  const { state, remembered, total } = progressOf(pattern, data);

  return (
    <details className="phrase">
      <summary>
        <span className="phrase-row__kanji" lang={pattern.register ? undefined : 'ja'}>{pattern.form}</span>
        <span>{pattern.meaning}</span>
        {next && <span><span className="tag tag--child">Next</span></span>}
        {total > 0 && <span><span className="tag tag--verified">{state === 'done' ? 'Learned' : 'Learning'}, {remembered} of {total} remembered</span></span>}
      </summary>
      <PatternParts pattern={pattern} />
      <Examples items={all} />
      {missing.items.length > 0 && <button className="export-btn" onClick={() => void commit(missing)}>Add {missing.items.length} to practice</button>}
    </details>
  );
}
