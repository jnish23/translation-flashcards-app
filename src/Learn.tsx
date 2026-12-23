import { useRef, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { learn } from './api';
import type { Collection } from './backup';
import { AUDIENCE_LABEL, AUDIENCE_NOTE } from './grading';
import { resolveTask } from './learning';
import { JapaneseFeedback, OptionCard } from './LearningResults';
import { newSchedule } from './schedule';
import { Situation } from './Situation';
import type { Audience, InputMode, Item, LearningResult, TranslationOption } from './types';

export function Learn({ data, notes, commit }: { data: Collection; notes: Item[]; commit: (records: Partial<Collection>) => Promise<boolean> }) {
  const [phrase, setPhrase] = useState('');
  const [context, setContext] = useState('');
  const [audience, setAudience] = useState<Audience>('child');
  const [mode, setMode] = useState<InputMode>('auto');
  // What the results on screen came from. The inputs are cleared or changed for the next phrase.
  const [shown, setShown] = useState<{ result: LearningResult; model: string; phrase: string; context: string; audience: Audience; note?: Item } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const composing = useRef(false);
  const task = resolveTask(mode, phrase);

  /** Something I couldn't say: kept without Japanese, with no connection needed, until I look it up. */
  async function keepNote() {
    const now = new Date().toISOString();
    const note: Item = {
      id: crypto.randomUUID(), prompt: phrase.trim(), context: context.trim(), audience, kanji: '', reading: '', romaji: '', register: '', nuance: '',
      source: 'me', source_model: null, kind: null, pattern: null, verified_by: null, verified_at: null, created_at: now, updated_at: now, deleted: false,
    };
    if (await commit({ items: [note] })) { setPhrase(''); setContext(''); }
  }

  async function submit(note?: Item) {
    const text = note?.prompt ?? phrase;
    if (loading || composing.current || !text.trim()) return;
    setLoading(true);
    setError('');
    setShown(null);
    const request = note
      ? { phrase: note.prompt, context: note.context, audience: note.audience ?? audience, note }
      : { phrase: phrase.trim(), context: context.trim(), audience };
    try {
      // A note that mixes in English is something to say, not an attempt to check.
      const { result, model } = await learn({ task: note ? (/[a-z]/i.test(note.prompt) ? 'translate' : 'check') : task, phrase: request.phrase, context: `I am ${AUDIENCE_NOTE[request.audience]}. ${request.context}`.trim() });
      setShown({ result, model, ...request });
      if (!note) setPhrase('');
    } catch (err) {
      setError((err as Error).message);
    }
    setLoading(false);
  }

  async function save(option: TranslationOption, addRecognition: boolean): Promise<string> {
    if (!shown) return '';
    const prompt = shown.result.task === 'check' ? shown.result.response.recommendation.english : shown.phrase;
    if (data.items.some((i) => i.kanji === option.kanji && i.prompt === prompt && i.audience === shown.audience)) return 'Already saved';
    const now = new Date().toISOString();
    const { kanji, reading, romaji, register, nuance } = option;
    // The first option saved turns the note itself into the card.
    const note = notes.find((n) => n.id === shown.note?.id);
    const item: Item = {
      id: note?.id ?? crypto.randomUUID(), prompt, context: shown.context, audience: shown.audience, kanji, reading, romaji, register, nuance,
      source: 'ai', source_model: shown.model, kind: null, pattern: null, verified_by: null, verified_at: null, created_at: now, updated_at: now, deleted: false,
    };
    const schedules = [newSchedule(item.id, 'production', now)];
    if (addRecognition) schedules.push(newSchedule(item.id, 'recognition', now));
    return await commit({ items: [item], schedules }) ? 'Saved!' : '';
  }

  const composition = {
    onCompositionStart: () => { composing.current = true; },
    onCompositionEnd: () => { composing.current = false; },
    onKeyDown: (e: React.KeyboardEvent) => {
      if (composing.current || e.nativeEvent.isComposing || e.keyCode === 229) return;
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void submit(); }
    },
  };

  return (
    <>
      <section className="input-section" aria-busy={loading}>
        <fieldset className="input-mode" disabled={loading}>
          <legend className="input-label">Who are you talking to?</legend>
          <div className="input-mode__choices">
            {(Object.entries(AUDIENCE_LABEL) as [Audience, string][]).map(([value, label]) => (
              <label key={value} className={`mode-choice${audience === value ? ' mode-choice--active' : ''}`}>
                <input type="radio" name="audience" value={value} checked={audience === value} onChange={() => setAudience(value)} />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        <label htmlFor="phrase" className="input-label">{task === 'check' ? 'Your Japanese attempt' : 'What do you want to say?'}</label>
        <textarea id="phrase" className="input-textarea" rows={3} maxLength={1000} disabled={loading}
          placeholder="English, Japanese or romaji" value={phrase} onChange={(e) => setPhrase(e.target.value)} {...composition} />
        <label htmlFor="context" className="input-label">Situation or what I mean <span className="optional-tag">optional</span></label>
        <textarea id="context" className="input-textarea input-textarea--context" rows={2} maxLength={500} disabled={loading}
          placeholder="e.g. leaving the park" value={context} onChange={(e) => setContext(e.target.value)} {...composition} />
        <fieldset className="input-mode" disabled={loading}>
          <legend className="input-label">What should I do with it?</legend>
          <div className="input-mode__choices">
            {([['auto', 'Auto'], ['translate', 'Translate'], ['check', 'Check Japanese']] as const).map(([value, label]) => (
              <label key={value} className={`mode-choice${mode === value ? ' mode-choice--active' : ''}`}>
                <input type="radio" name="input-mode" value={value} checked={mode === value} onChange={() => setMode(value)} />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="translate-row">
          <button className="translate-btn" onClick={() => void submit()} disabled={loading || !phrase.trim()}>
            {loading ? 'Working…' : task === 'check' ? 'Check Japanese' : task === 'translate' ? 'Translate' : 'Get help'}
            <ArrowUpRight size={18} aria-hidden="true" />
          </button>
          <button className="export-btn" onClick={() => void keepNote()} disabled={loading || !phrase.trim()}>Save for later</button>
        </div>
      </section>

      <Situation commit={commit} />

      {notes.length > 0 && (
        <section className="notes" aria-label="Things I couldn't say">
          <h2>Things I couldn't say</h2>
          <ul className="phrase-list">
            {notes.map((n) => (
              <li key={n.id} className="note">
                <p>{n.prompt} {n.audience && <span className={`tag tag--${n.audience}`}>{AUDIENCE_LABEL[n.audience]}</span>}</p>
                {n.context && <p className="review-card__context">{n.context}</p>}
                <div className="phrase__actions">
                  <button className="export-btn" disabled={loading} onClick={() => void submit(n)}>Find the Japanese</button>
                  <button className="settings-remove-btn" onClick={() => { if (window.confirm(`Remove “${n.prompt}”?`)) void commit({ items: [{ ...n, deleted: true, updated_at: new Date().toISOString() }] }); }}>Remove</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {error && <div className="error-box" role="alert"><p>{error}</p></div>}

      {shown && (
        <section className="results-section" aria-label="Learning result">
          <p className="results-prompt">
            {shown.phrase}
            <span className="results-prompt__context">To: {AUDIENCE_LABEL[shown.audience]}{shown.context && `. ${shown.context}`}</span>
          </p>
          <p className="input-hint">Written by an AI model. Saved phrases stay marked unverified until a person checks them.</p>
          {shown.result.task === 'check'
            ? <JapaneseFeedback response={shown.result.response} originalPhrase={shown.phrase} onSave={save} />
            : <div className="options-grid">{shown.result.response.options.map((option, i) => <OptionCard key={i} option={option} onSave={save} />)}</div>}
        </section>
      )}
    </>
  );
}
