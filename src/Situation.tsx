import { useState } from 'react';
import { situation } from './api';
import type { Collection } from './backup';
import { HearIt } from './Card';
import { AUDIENCE_LABEL } from './grading';
import { newSchedule } from './schedule';
import type { Audience, Item, Suggestion } from './types';

const MOST = 3; // at a time, so they really get learned

/** Something is coming up: get a few sentences for it, and pick the ones to learn. */
export function Situation({ commit, onPractise }: { commit: (records: Partial<Collection>) => Promise<boolean>; onPractise: (ids: string[]) => void }) {
  const [about, setAbout] = useState('');
  const [audience, setAudience] = useState<Audience>('stranger');
  const [found, setFound] = useState<{ sentences: Suggestion[]; model: string; about: string; audience: Audience } | null>(null);
  const [chosen, setChosen] = useState<ReadonlySet<number>>(new Set());
  const [status, setStatus] = useState<'idle' | 'working' | 'saving' | 'saved'>('idle');
  const [saved, setSaved] = useState<string[]>([]);
  const [error, setError] = useState('');

  async function ask() {
    setStatus('working');
    setError('');
    setFound(null);
    setChosen(new Set());
    try {
      setFound({ ...await situation(about.trim(), audience), about: about.trim(), audience });
    } catch (err) {
      setError((err as Error).message);
    }
    setStatus('idle');
  }

  function toggle(i: number) {
    const next = new Set(chosen);
    if (!next.delete(i)) next.add(i);
    setChosen(next);
  }

  async function save() {
    if (!found || status === 'saving') return; // a second tap must not add them twice
    setStatus('saving');
    const start = Date.now();
    const items = [...chosen].sort((a, b) => a - b).map((n, i): Item => {
      const { english, moment, kanji, reading, romaji, note } = found.sentences[n];
      const now = new Date(start + i).toISOString();
      return {
        id: crypto.randomUUID(), prompt: english, context: [found.about, moment].filter(Boolean).join(': '), audience: found.audience, kanji, reading, romaji,
        register: found.audience === 'stranger' ? 'polite' : 'casual', nuance: note, source: 'ai', source_model: found.model, kind: null, pattern: null,
        verified_by: null, verified_at: null, created_at: now, updated_at: now, deleted: false,
      };
    });
    if (!await commit({ items, schedules: items.map((i) => newSchedule(i.id, 'production', i.created_at)) })) return setStatus('idle');
    setStatus('saved');
    setSaved(items.map((i) => i.id));
    setFound(null);
    setAbout('');
  }

  return (
    <details className="phrase situation">
      <summary>Get ready for something coming up</summary>
      <form className="edit-form" onSubmit={(e) => { e.preventDefault(); if (about.trim() && status !== 'working') void ask(); }}>
        <label className="input-label">What is coming up?
          <input className="input-textarea" maxLength={300} value={about} placeholder="e.g. first visit to the dentist with a toddler" onChange={(e) => { setAbout(e.target.value); setStatus((s) => (s === 'saved' ? 'idle' : s)); }} />
        </label>
        <label className="input-label">Speaking to{' '}
          <select value={audience} onChange={(e) => setAudience(e.target.value as Audience)}>
            {Object.entries(AUDIENCE_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <button className="translate-btn" disabled={!about.trim() || status === 'working'}>{status === 'working' ? 'Writing, then checking…' : 'Find useful sentences'}</button>
      </form>
      {error && <div className="error-box" role="alert"><p>{error}</p></div>}
      <p role="status">{status === 'saved' ? 'Saved. They join your practice, at least one a day.' : found && !found.sentences.length ? 'None of the sentences passed the check. Try describing it another way.' : ''}</p>
      {status === 'saved' && <button className="export-btn" onClick={() => onPractise(saved)}>Practise {saved.length === 1 ? 'it' : 'them'} now</button>}
      {found && found.sentences.length > 0 && (
        <>
          <p className="input-hint">Pick up to {MOST}. <span className="tag tag--unverified">Unverified</span> One AI pass wrote these and a second one dropped the odd ones. No person has checked them.</p>
          <ul className="phrase-list">
            {found.sentences.map((s, i) => (
              <li key={i} className="note">
                <label className="recognition-check"><input type="checkbox" checked={chosen.has(i)} disabled={!chosen.has(i) && chosen.size >= MOST} onChange={() => toggle(i)} /> <strong>{s.english}</strong></label>
                <p className="review-card__context">{s.moment}</p>
                <p className="phrase-row__kanji" lang="ja">{s.kanji}</p>
                <p lang="ja">{s.reading}</p>
                <HearIt text={s.kanji} />
                <p>{s.note}</p>
              </li>
            ))}
          </ul>
          <button className="translate-btn" disabled={!chosen.size || status === 'saving'} onClick={() => void save()}>Learn {chosen.size || 'these'}</button>
        </>
      )}
    </details>
  );
}
