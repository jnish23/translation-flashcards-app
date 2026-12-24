import { useState } from 'react';
import type { Collection } from './backup';
import { askText, soonest } from './exportAnki';
import { shareText } from './native';
import type { Item } from './types';
import { focusNew } from './useAnswer';

const KEY = 'human-check'; // when someone was last asked, and about which sentences
const AT_ONCE = 5; // few enough to ask of family every week
const WEEK = 7 * 86_400_000;

interface Asked { at: number; sent: Record<string, string> } // by id, the Japanese as it was sent
const wording = (i: Item) => `${i.kanji} ${i.reading}`;
const stored = (): Asked | null => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; } };

/** Once a week: a few sentences about to be used that no person has checked. Null while there is nothing to ask. */
export function useHumanCheck({ data, commit }: { data: Collection; commit: (records: Partial<Collection>) => Promise<boolean> }) {
  const [asked, setAsked] = useState(stored);
  const [error, setError] = useState('');
  const keep = (next: Asked) => { localStorage.setItem(KEY, JSON.stringify(next)); setAsked(next); };
  const waiting = data.items.filter((i) => asked?.sent[i.id] === wording(i) && !i.verified_by); // changed since: nobody has seen that wording
  const met = new Set(data.schedules.filter((s) => s.last_review).map((s) => s.item_id));
  const next = soonest(data).filter((i) => met.has(i.id)).slice(0, AT_ONCE);
  // Not in the first week: there is enough that is new.
  const week = asked ? Date.now() - asked.at > WEEK : data.attempts.some((a) => Date.now() - Date.parse(a.at) > WEEK);

  if (waiting.length) return (
    <section className="note" aria-label="Checked sentences">
      <p>You asked someone about {waiting.length} {waiting.length === 1 ? 'sentence' : 'sentences'}. What did they say?</p>
      <div className="phrase__actions">
        <button className="export-btn" onClick={() => {
          const name = window.prompt('Who checked them?', data.items.filter((i) => i.verified_at).sort((a, b) => b.verified_at!.localeCompare(a.verified_at!))[0]?.verified_by ?? '')?.trim();
          const now = new Date().toISOString();
          if (name) void commit({ items: waiting.map((i) => ({ ...i, verified_by: name, verified_at: now, updated_at: now })) }).then((saved) => { if (saved) keep({ at: asked!.at, sent: {} }); });
        }}>All of them sound natural</button>
        <button className="export-btn" onClick={() => keep({ at: asked!.at, sent: {} })}>Not all, I'll change them in Phrases</button>
      </div>
    </section>
  );
  if (!week || next.length < AT_ONCE) return null;
  return (
    <section className="note" aria-label="Ask someone">
      <p ref={error ? focusNew : undefined} tabIndex={-1}>{error || `No person has checked ${AT_ONCE} sentences you will use soon. Is there someone who could?`}</p>
      <div className="phrase__actions">
        <button className="export-btn" onClick={() => void shareText(askText(next)).then((sent) => { if (sent) keep({ at: Date.now(), sent: Object.fromEntries(next.map((i) => [i.id, wording(i)])) }); }, (e: unknown) => setError(e instanceof Error ? e.message : String(e)))}>Send them the {AT_ONCE}</button>
        <button className="export-btn" onClick={() => keep({ at: Date.now(), sent: {} })}>Not this week</button>
      </div>
    </section>
  );
}
