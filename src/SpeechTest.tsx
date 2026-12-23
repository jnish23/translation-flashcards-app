import { useEffect, useRef, useState } from 'react';
import { ApiError, NOTHING_HEARD, transcribe } from './api';
import { Playback, RecordButton } from './Recorder';
import { canRecord } from './speech';
import { CLIPS, RIVALS, summarize, whatWasHeard, type Heard, type Rival } from './speechPairs';

const KEY = 'speechTest';
interface Result { transcript: string; heard: Heard }
type Results = Record<string, Result>;

const rivals = Object.keys(RIVALS) as Rival[];
const rivalKey = (rival: Rival) => `${KEY}:${rival}`;

function saved(key = KEY): Results {
  try { return (JSON.parse(localStorage.getItem(key) ?? '{}') ?? {}) as Results; } catch { return {}; }
}

// Kept on the device so another transcription service can be tried without recording everything again.
const savedClips = () => caches.open('speech-test');
const keepClip = async (id: string, clip: Blob) => (await savedClips()).put(`/speech-test/${id}`, new Response(clip));

/** A clip that is recorded again makes the other transcribers' answers for it out of date. */
function forget(ids: string[]) {
  for (const rival of rivals) {
    const left = Object.entries(saved(rivalKey(rival))).filter(([id]) => !ids.includes(id));
    localStorage.setItem(rivalKey(rival), JSON.stringify(Object.fromEntries(left)));
  }
}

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
    forget([id]);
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
      {open && !next && (
        <>
          <SpeechResult results={results} keep={keep} redo={redo} restart={() => { keep({}); forget(CLIPS.map((c) => c.id)); }} />
          <h3>Other transcribers</h3>
          <p>These run on the recordings you already made. They write what they hear in hiragana. Each takes about 6 minutes, you can run both at once, and this screen has to stay open.</p>
          {rivals.map((rival) => <RivalTest key={rival} rival={rival} />)}
        </>
      )}
    </section>
  );
}

const PACE = 6_000; // ms between clips, for the free tier's limit per minute
const LIMIT_WAIT = 60_000;

function RivalTest({ rival }: { rival: Rival }) {
  const [results, setResults] = useState(() => saved(rivalKey(rival)));
  const [state, setState] = useState<'idle' | 'running' | 'waiting' | 'retrying' | 'finished'>('idle');
  const [note, setNote] = useState('');
  const mounted = useRef(true);
  const done = CLIPS.filter((c) => results[c.id]).length;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  function keep(changed: Results) {
    setResults(changed);
    localStorage.setItem(rivalKey(rival), JSON.stringify(changed));
  }

  async function run() {
    setState('running');
    setNote('');
    const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    let missing = 0;
    let failures = 0; // in a row, on the same clip
    // A phone that goes to sleep stops the run. Not every browser can stay awake, and the test works without it.
    const awake = await navigator.wakeLock?.request('screen').catch(() => null);
    try {
      const clips = await savedClips();
      for (const c of CLIPS) {
        while (mounted.current && !saved(rivalKey(rival))[c.id]) {
          const file = await clips.match(`/speech-test/${c.id}`);
          if (!file) { missing++; break; }
          let transcript = '';
          try {
            transcript = await transcribe(await file.blob(), rival);
          } catch (err) {
            const status = err instanceof ApiError ? err.status : 0;
            if ([0, 429, 502].includes(status) && ++failures < 6) { // no connection, over the limit, or no usable reply
              setState(status === 429 ? 'waiting' : 'retrying');
              await pause(status === 429 ? LIMIT_WAIT : PACE * 2 ** (failures - 1)); // an overloaded service needs longer each time
              setState('running');
              continue;
            }
            if (status !== NOTHING_HEARD) throw err;
          }
          if (!mounted.current) return;
          failures = 0;
          keep({ ...saved(rivalKey(rival)), [c.id]: { transcript, heard: whatWasHeard(c.pair, transcript) } });
          await pause(PACE);
        }
      }
      if (missing) setNote(`Left out, because the recording is no longer on this phone: ${missing}.`);
      setState('finished');
    } catch (err) {
      setNote((err as Error).message);
      setState('idle');
    } finally {
      void awake?.release();
    }
  }

  const finished = done === CLIPS.length || (state === 'finished' && done > 0);
  return (
    <div className="speech-test">
      <h4>{RIVALS[rival]}</h4>
      {note && <p className="record-error" role="alert">{note}</p>}
      {finished ? <SpeechResult results={results} keep={keep} restart={() => { keep({}); setState('idle'); }} /> : (
        <button className="export-btn" disabled={state !== 'idle' && state !== 'finished'} onClick={() => void run()}>
          {state === 'waiting' ? `Waiting a minute for the free limit (${done} of ${CLIPS.length})`
            : state === 'retrying' ? `The service is not answering, trying again (${done} of ${CLIPS.length})`
            : state === 'running' ? `Listening to your recordings (${done} of ${CLIPS.length})`
            : `${done ? 'Carry on with' : 'Try'} ${RIVALS[rival]}${done ? ` (${done} of ${CLIPS.length})` : ''}`}
        </button>
      )}
    </div>
  );
}

function SpeechResult({ results, keep, redo, restart }: { results: Results; keep: (r: Results) => void; redo?: (id: string) => void; restart: () => void }) {
  const s = summarize(Object.fromEntries(Object.entries(results).map(([id, r]) => [id, r.heard])));
  const unclear = CLIPS.filter((c) => results[c.id]?.heard === 'unclear');
  const mistakes = s.kept + s.fixed;
  const judge = (id: string, heard: Heard) => keep({ ...results, [id]: { ...results[id], heard } });

  return (
    <div className="speech-test" role="status">
      <p className="verdict">{s.kept} of {mistakes} mistakes came through as you said them.</p>
      <p>{s.fixed} were quietly corrected. {s.falseError} of {s.fair + s.falseError} correct sentences were written down with a mistake you did not make.</p>
      {unclear.length === 0 && (
        <p>{s.kept >= 0.9 * mistakes && s.fair >= 0.9 * (s.fair + s.falseError) ? 'That is good enough to grade from speech, as long as you check the transcript.' : 'That is not reliable enough to trust. Check particles and endings in every transcript.'}</p>
      )}
      {unclear.length > 0 && <p>{unclear.length} need your eye. What does the transcript show?</p>}
      {unclear.map((c) => (
        <div key={c.id} className="reference">
          <p>You read: <span lang="ja">{c.text}</span></p>
          <p>It wrote: <span lang="ja">{results[c.id].transcript || '(nothing)'}</span></p>
          <div className="phrase__actions">
            <button className="export-btn" onClick={() => judge(c.id, 'right')}>Correct Japanese</button>
            <button className="export-btn" onClick={() => judge(c.id, 'wrong')}>The mistake</button>
            {redo && <button className="export-btn" onClick={() => redo(c.id)}>Neither, record again</button>}
          </div>
        </div>
      ))}
      {([['What it corrected', true, 'right'], ['Mistakes it invented', false, 'wrong']] as const).map(([title, mistake, heard]) => {
        const list = CLIPS.filter((c) => c.mistake === mistake && results[c.id]?.heard === heard);
        return list.length > 0 && (
          <details key={title}>
            <summary>{title}</summary>
            <ul>{list.map((c) => <li key={c.id} lang="ja">{c.text} → {results[c.id].transcript}</li>)}</ul>
          </details>
        );
      })}
      <button className="settings-remove-btn" onClick={() => { if (window.confirm('Delete these results and start again?')) restart(); }}>Start again</button>
    </div>
  );
}
