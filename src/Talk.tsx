import { useRef, useState } from 'react';
import { AnswerInput } from './AnswerInput';
import { roleplayReview } from './api';
import { ListenAgain } from './Card';
import { mainIssue } from './grading';
import { Playback, RecordButton } from './Recorder';
import type { Scene } from './scenes';
import type { GradeIssue } from './types';
import { focusNew, useAnswer } from './useAnswer';

const LATER = [25, 20]; // seconds for the second and third time. The first may take the usual 30

/** The same short talk three times, each time with less time. Only the first is checked, so that the others can be fast. */
export function Talk({ scene, onLeave }: { scene: Scene; onLeave: () => void }) {
  const [fixes, setFixes] = useState<GradeIssue[] | null>(null); // null until the first telling has been checked
  const [clips, setClips] = useState<Blob[]>([]); // the later tellings, only in memory
  const [busy, setBusy] = useState(false);
  const input = useAnswer();
  const sending = useRef(false);

  async function check() {
    const text = input.answer.trim();
    if (!text || sending.current) return;
    sending.current = true;
    setBusy(true);
    input.setError('');
    try {
      const { turns } = await roleplayReview(scene.id, [{ who: 'them', text: scene.opener.japanese, spoken: false }, { who: 'me', text, spoken: input.heard !== null }]);
      const main = mainIssue(turns[0]);
      setFixes([...(main ? [main] : []), ...turns[0].issues.filter((i) => i !== main && i.kind !== 'style')].slice(0, 2));
    } catch (err) {
      input.setError((err as Error).message); // the text stays in the box
    }
    sending.current = false;
    setBusy(false);
  }

  const later = clips.length;
  return (
    <section className="roleplay">
      <button className="export-btn" onClick={onLeave}>Back to Study</button>
      <h2>Tell it three times: {scene.title}</h2>
      <p>A friend asks: <span lang="ja">{scene.opener.japanese}</span> {scene.opener.english}</p>
      <div className="phrase__actions"><ListenAgain text={scene.opener.japanese} /></div>
      {!fixes ? (
        <>
          <p className="input-hint">Talk for up to 30 seconds. It does not have to be perfect: you will tell it twice more, a little faster each time.</p>
          <AnswerInput input={input} disabled={busy} onSubmit={() => void check()}
            onError={<button type="button" className="export-btn" onClick={() => setFixes([])}>Go on without a check</button>}>
            <button className="translate-btn" disabled={!input.answer.trim() || busy || input.transcribing}>{busy ? 'Checking…' : 'Check it'}</button>
          </AnswerInput>
        </>
      ) : (
        <>
          {fixes.length > 0 && (
            <div className="reference">
              <p className="review-card__label">Get this right the next time <span className="tag tag--unverified">Unverified</span></p>
              {fixes.map((f, i) => <p key={i}><span lang="ja">{f.original}</span> → <strong lang="ja">{f.replacement}</strong> {f.explanation}</p>)}
            </div>
          )}
          {clips.map((clip, i) => <div key={i}><p className="review-card__label">Time {i + 2}</p><Playback clip={clip} /></div>)}
          <h3 key={later} ref={focusNew} tabIndex={-1}>{later < LATER.length ? `${later ? 'Once more' : 'Now tell it again'}, in ${LATER[later]} seconds` : 'That was three times. Did it get easier?'}</h3>
          {later < LATER.length
            ? <RecordButton key={later} label="Start talking" seconds={LATER[later]} onClip={(clip) => setClips([...clips, clip])} />
            : <button className="translate-btn" onClick={onLeave}>Done</button>}
        </>
      )}
    </section>
  );
}
