import { useState } from 'react';
import type { Collection } from './backup';
import { exportToAnki } from './exportAnki';
import { AUDIENCE_LABEL } from './grading';
import { VerifiedBadge } from './Practice';
import type { Audience, Item } from './types';

// Full-width and half-width forms, and letter case, should not stop a search from matching.
const normalize = (text: string) => text.normalize('NFKC').toLowerCase();

export function Phrases({ data, commit }: {
  data: Collection;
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

  const change = (item: Item, fields: Partial<Item>) => void commit({ items: [{ ...item, ...fields, updated_at: new Date().toISOString() }] });

  function toggleVerified(item: Item) {
    if (item.verified_by) return change(item, { verified_by: null, verified_at: null });
    const name = window.prompt('Who checked that this sounds natural?')?.trim();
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
        <button className="export-btn" onClick={() => void exportToAnki(data).catch((e: unknown) => alert(e instanceof Error ? e.message : String(e)))}>Export to Anki</button>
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
              <p>{item.nuance}</p>
              {item.context && <p className="review-card__context">{item.context}</p>}
              <p className="review-card__context">{item.source === 'starter' ? 'Starter set' : 'Saved by you'}, written by {item.source_model ?? 'an AI model (not recorded)'}</p>
              <label className="input-label">Said to{' '}
                <select value={item.audience ?? ''} onChange={(e) => change(item, { audience: (e.target.value || null) as Audience | null })}>
                  <option value="">Not set</option>
                  {Object.entries(AUDIENCE_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <div className="phrase__actions">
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
