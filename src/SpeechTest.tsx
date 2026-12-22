import { useState } from 'react';
import { transcribe } from './api';
import { Playback, RecordButton } from './Recorder';
import { canRecord } from './speech';
import { CLIPS, summarize, whatWasHeard, type Heard } from './speechPairs';

const KEY = 'speechTest';
interface Result { transcript: string; heard: Heard }
type Results = Record<string, Result>;

function saved(): Results {
  try { return (JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}) as Results; } catch { return {}; }
}

// Kept on the device so another transcription service can be tried without recording everything again.
const keepClip = async (id: string, clip: Blob) => (await caches.open('speech-test')).put(`/speech-test/${id}`, new Response(clip));

/** Does transcription quietly correct a learner's mistakes? Reads 30 sentence pairs to find out. */
export function SpeechTest() {
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [last, setLast] = useState<{ id: string; clip: Blob } | null>(null);

  const next = CLIPS.find((c) => !results[c.id]);
  const done = CLIPS.filter((c) => results[c.id]).length;
  const previous = last && results[last.id] ? CLIPS.find((c) => c.id === last.id) : undefined;

  function keep(changed: Results) {
    setResults(changed);
    localStorage.setItem(KEY, JSON.stringify(changed));
  }

  async function record(id: string, pair: number, clip: Blob) {
    setBusy(true);
    setError('');
    setLast({ id, clip });
    void keepClip(id, clip).catch(() => {}); // a convenience: the test works without it
    try {
      const transcript = await transcribe(clip);
      keep({ ...saved(), [id]: { transcript, heard: whatWasHeard(pair, transcript) } });
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  function redo(id: string) {
    const { [id]: _, ...rest } = results;
    setLast(null);
    keep(rest);
  }

  if (!canRecord) return null;
  return (
    <section className="backup-panel">
      <h2>Speech test</h2>
      <p>Transcription can quietly fix your mistakes, which would hide them from the grader. Read 60 short sentences, half with a deliberate mistake, to find out how often. It takes about 10 minutes, and you can stop and carry on later.</p>
      {!open && <button className="export-btn" onClick={() => setOpen(true)}>{done === 0 ? 'Start the test' : next ? `Carry on (${done} of ${CLIPS.length})` : 'See the result'}</button>}

      {open && next && (
        <div className="speech-test">
          <p className="review-card__label">{done + 1} of {CLIPS.length}{next.mistake && ' · the mistake is deliberate'}</p>
          <p className="reference__japanese" lang="ja">{next.text}</p>
          <p lang="ja">{next.kana}</p>
          <p>Read it exactly as written, at your normal speed. If you said the mistake but the text comes back corrected, leave it: that is what this test counts.</p>
          <RecordButton key={next.id} label={busy ? 'Writing down what you said…' : 'Record'} disabled={busy} onClip={(clip) => void record(next.id, next.pair, clip)} />
          {error && <p className="record-error" role="alert">{error}</p>}
          {previous && last && (
            <div className="reference">
              <p className="review-card__label">Last one, heard as</p>
              <p lang="ja">{results[previous.id].transcript}</p>
              <Playback clip={last.clip} />
              <button className="export-btn" onClick={() => redo(previous.id)}>I misread it, record again</button>
            </div>
          )}
        </div>
      )}
      {open && !next && <SpeechResult results={results} keep={keep} redo={redo} />}
    </section>
  );
}

function SpeechResult({ results, keep, redo }: { results: Results; keep: (r: Results) => void; redo: (id: string) => void }) {
  const s = summarize(Object.fromEntries(Object.entries(results).map(([id, r]) => [id, r.heard])));
  const unclear = CLIPS.filter((c) => results[c.id].heard === 'unclear');
  const mistakes = s.kept + s.fixed;
  const judge = (id: string, heard: Heard) => keep({ ...results, [id]: { ...results[id], heard } });

  return (
    <div className="speech-test" role="status">
      <p className="verdict">{s.kept} of {mistakes} mistakes came through as you said them.</p>
      <p>{s.fixed} were quietly corrected. {s.falseError} of {s.fair + s.falseError} correct sentences were written down with a mistake you did not make.</p>
      {unclear.length === 0 && (
        <p>{s.kept >= 0.9 * mistakes ? 'That is good enough to grade from speech, as long as you check the transcript.' : 'That is too many to trust. Check particles and endings in every transcript, and send these numbers to Claude so another service can be tried.'}</p>
      )}
      {unclear.length > 0 && <p>{unclear.length} need your eye. What does the transcript show?</p>}
      {unclear.map((c) => (
        <div key={c.id} className="reference">
          <p>You read: <span lang="ja">{c.text}</span></p>
          <p>It wrote: <span lang="ja">{results[c.id].transcript}</span></p>
          <div className="phrase__actions">
            <button className="export-btn" onClick={() => judge(c.id, 'right')}>Correct Japanese</button>
            <button className="export-btn" onClick={() => judge(c.id, 'wrong')}>The mistake</button>
            <button className="export-btn" onClick={() => redo(c.id)}>Neither, record again</button>
          </div>
        </div>
      ))}
      {s.fixed > 0 && (
        <details>
          <summary>What it corrected</summary>
          <ul>{CLIPS.filter((c) => c.mistake && results[c.id].heard === 'right').map((c) => <li key={c.id} lang="ja">{c.text} → {results[c.id].transcript}</li>)}</ul>
        </details>
      )}
      <button className="settings-remove-btn" onClick={() => { if (window.confirm('Delete these results and start again?')) keep({}); }}>Start again</button>
    </div>
  );
}
