import { useState } from 'react';
import type { Collection } from './backup';
import { askText, exportToAnki, soonest } from './exportAnki';
import { AUDIENCE_LABEL } from './grading';
import { HEARD } from './heard';
import { shareText } from './native';
import { HearIt, VerifiedBadge } from './Card';
import { toRomaji } from 'wanakana';
import type { Audience, Item } from './types';

const ASK_AT_ONCE = 15; // few enough that someone will really read them

// Full-width and half-width forms, and letter case, should not stop a search from matching.
const normalize = (text: string) => text.normalize('NFKC').toLowerCase();

const PRACTISE_AT_ONCE = 10;

export function Phrases({ data, commit, onPractise }: {
  data: Collection;
  onPractise: (ids: string[]) => void;
  commit: (records: Partial<Collection>) => Promise<boolean>;
}) {
  const [query, setQuery] = useState('');
  const words = normalize(query).split(/\s+/).filter(Boolean);
  const visible = data.items
    .filter((i) => {
      const text = normalize([i.prompt, i.kanji, i.reading, i.romaji, i.context, i.audience && AUDIENCE_LABEL[i.audience]].join('\n'));
      return words.every((w) => text.includes(w));
    })
    .sort((a, b) => Number(a.source === 'starter') - Number(b.source === 'starter') || b.created_at.localeCompare(a.created_at));

  const unverified = soonest({ ...data, items: visible }).slice(0, ASK_AT_ONCE);
  const some = visible.slice(0, PRACTISE_AT_ONCE);

  const change = (item: Item, fields: Partial<Item>) => void commit({ items: [{ ...item, ...fields, updated_at: new Date().toISOString() }] });

  function toggleVerified(item: Item) {
    if (item.verified_by) return change(item, { verified_by: null, verified_at: null });
    const name = window.prompt('Who checked that this sounds natural?', data.items.filter((i) => i.verified_at).sort((a, b) => b.verified_at!.localeCompare(a.verified_at!))[0]?.verified_by ?? '')?.trim();
    if (name) change(item, { verified_by: name, verified_at: new Date().toISOString() });
  }

  return (
    <div className="phrases-view">
      <div className="phrase-search">
        <input type="search" className="phrase-search__input" value={query} onChange={(e) => setQuery(e.target.value)}
          placeholder="Search English, Japanese or situation" aria-label="Search phrases" enterKeyHint="search" autoComplete="off" spellCheck={false} />
      </div>
      <div className="deck-header">
        <p className="deck-count">{words.length ? `${visible.length} of ${data.items.length}` : data.items.length} phrases</p>
        {words.length > 0 && some.length > 0 && <button className="translate-btn" onClick={() => onPractise(some.map((i) => i.id))}>Practise {some.length === visible.length ? 'these' : 'the first'} {some.length}</button>}
        <button className="export-btn" onClick={() => void exportToAnki(data).catch((e: unknown) => alert(e instanceof Error ? e.message : String(e)))}>Export to Anki</button>
        {unverified.length > 0 && <button className="export-btn" onClick={() => void shareText(askText(unverified)).catch((e: unknown) => alert(e instanceof Error ? e.message : String(e)))}>Ask someone to check {unverified.length}</button>}
      </div>
      {!visible.length && <div className="deck-empty"><p>{words.length ? `No phrases match “${query.trim()}”.` : 'No phrases saved yet.'}</p></div>}
      <ul className="phrase-list">
        {visible.map((item) => (
          <li key={item.id}>
            <details className="phrase">
              <summary>
                <span>{item.prompt}</span>
                <span className="phrase-row__kanji" lang="ja">{item.kanji}</span>
                <span>{item.audience && <span className={`tag tag--${item.audience}`}>{AUDIENCE_LABEL[item.audience]}</span>}<VerifiedBadge item={item} /></span>
              </summary>
              <p lang="ja">{item.reading}</p>
              <HearIt text={item.kanji} />
              <p>{item.nuance}</p>
              {HEARD.has(item.id) && <p>When you hear: <span lang="ja">{HEARD.get(item.id)!.japanese}</span></p>}
              {item.context && <p className="review-card__context">{item.context}</p>}
              <p className="review-card__context">{item.source === 'me' ? 'Edited by you' : `${item.pattern ? 'Drill' : item.source === 'starter' ? 'Starter set' : 'Saved by you'}, written by ${item.source_model ?? 'an AI model (not recorded)'}`}</p>
              <EditJapanese key={item.updated_at} item={item} onSave={(kanji, reading) => change(item, { kanji, reading, romaji: toRomaji(reading), source: 'me', source_model: null, verified_by: null, verified_at: null })} />
              <label className="input-label">Said to{' '}
                <select value={item.audience ?? ''} onChange={(e) => change(item, { audience: (e.target.value || null) as Audience | null })}>
                  <option value="">Not set</option>
                  {Object.entries(AUDIENCE_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <div className="phrase__actions">
                <button className="export-btn" onClick={() => onPractise([item.id])}>Practise this now</button>
                <button className="export-btn" onClick={() => toggleVerified(item)}>{item.verified_by ? 'Remove the check' : 'Someone checked this'}</button>
                <button className="settings-remove-btn" onClick={() => { if (window.confirm(`Delete “${item.prompt}”? This cannot be undone.`)) change(item, { deleted: true }); }}>Delete</button>
              </div>
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** For corrections from family. The edit counts as new Japanese, so it starts unverified again. */
function EditJapanese({ item, onSave }: { item: Item; onSave: (kanji: string, reading: string) => void }) {
  const [kanji, setKanji] = useState(item.kanji);
  const [reading, setReading] = useState(item.reading);
  const changed = kanji.trim() !== item.kanji || reading.trim() !== item.reading;
  return (
    <details>
      <summary>Change the Japanese</summary>
      <form className="edit-form" onSubmit={(e) => { e.preventDefault(); onSave(kanji.trim(), reading.trim()); }}>
        <label className="input-label">Japanese<textarea className="input-textarea" lang="ja" rows={2} maxLength={500} value={kanji} onChange={(e) => setKanji(e.target.value)} /></label>
        <label className="input-label">In kana<textarea className="input-textarea" lang="ja" rows={2} maxLength={500} value={reading} onChange={(e) => setReading(e.target.value)} /></label>
        <button className="export-btn" disabled={!changed || !kanji.trim() || !reading.trim()}>Save the change</button>
      </form>
    </details>
  );
}
