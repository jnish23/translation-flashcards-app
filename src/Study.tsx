import type { Collection } from './backup';
import { AUDIENCE_LABEL } from './grading';
import { type Pattern, PATTERNS, patternItems } from './patterns';
import { PatternParts } from './Practice';
import { Roleplay } from './Roleplay';
import { newSchedule } from './schedule';

type Commit = (records: Partial<Collection>) => Promise<boolean>;

/** Role-play, and drills to choose from. Adding one puts its sentences into the normal daily session. */
export function Study({ data, commit }: { data: Collection; commit: Commit }) { // data includes deleted items
  return (
    <div className="phrases-view">
      <Roleplay data={data} commit={commit}>
        <p className="input-hint">Add a drill and its sentences join your daily practice from the next session, a few new ones a day. All were written by an AI model and are unverified.</p>
        {([['Grammar forms', false], ['Same message, different listener', true]] as const).map(([title, register]) => (
          <section key={title} className="notes">
            <h2>{title}</h2>
            <ul className="phrase-list">
              {PATTERNS.filter((p) => !!p.register === register).map((p) => <li key={p.id}><PatternCard pattern={p} data={data} commit={commit} /></li>)}
            </ul>
          </section>
        ))}
      </Roleplay>
    </div>
  );
}

function PatternCard({ pattern, data, commit }: { pattern: Pattern; data: Collection; commit: Commit }) {
  const all = patternItems(pattern);
  const missing = all.filter((i) => !data.items.some((have) => have.id === i.id && !have.deleted));
  const learned = data.schedules.filter((s) => s.last_review && all.some((i) => i.id === s.item_id)).length;

  // Ids are fixed, so a drill added again, or on another phone, keeps its progress.
  const add = () => commit({
    items: missing,
    schedules: missing.filter((i) => !data.schedules.some((s) => s.id === i.id)).map((i) => ({ ...newSchedule(i.id, 'production', i.created_at), id: i.id })),
  });

  return (
    <details className="phrase">
      <summary>
        <span className="phrase-row__kanji" lang={pattern.register ? undefined : 'ja'}>{pattern.form}</span>
        <span>{pattern.meaning}</span>
        {missing.length < all.length && <span><span className="tag tag--verified">In practice, {learned} of {all.length} started</span></span>}
      </summary>
      <PatternParts pattern={pattern} />
      <ul className="examples">
        {all.map((i) => (
          <li key={i.id}>
            <span lang="ja">{i.kanji}</span>
            <span>{i.prompt} {i.audience && <span className={`tag tag--${i.audience}`}>{AUDIENCE_LABEL[i.audience]}</span>}</span>
          </li>
        ))}
      </ul>
      {missing.length > 0 && <button className="export-btn" onClick={() => void add()}>Add {missing.length} to practice</button>}
    </details>
  );
}
