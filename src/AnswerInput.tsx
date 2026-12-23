import { type ReactNode, useId, useRef } from 'react';
import { Playback, RecordButton } from './Recorder';
import { typedKana } from './romaji';
import { canRecord } from './speech';
import type { useAnswer } from './useAnswer';

/** Speak or type. The children sit between the box and any error: usually the button that sends it. */
export function AnswerInput({ input, disabled, onSubmit, children, onError }: {
  input: ReturnType<typeof useAnswer>;
  disabled: boolean;
  onSubmit: () => void;
  children: ReactNode;
  onError?: ReactNode; // another way forward, shown with an error
}) {
  const { answer, setAnswer, clip, heard, transcribing, error, listen } = input;
  const busy = disabled || transcribing;
  const composing = useRef(false);
  const id = useId();

  return (
    <form className="answer-form" onSubmit={(e) => { e.preventDefault(); onSubmit(); }}>
      {canRecord && <RecordButton label={transcribing ? 'Writing down what you said…' : clip ? 'Record again' : 'Speak your answer'} disabled={busy} onClip={(c) => void listen(c)} />}
      {clip && <Playback clip={clip} />}
      <label htmlFor={id} className="input-label">{heard === null ? 'Your answer' : 'Is this what you said?'}</label>
      <textarea
        id={id} className="input-textarea" lang="ja" rows={2} maxLength={500} autoComplete="off"
        placeholder="Or type it. Romaji turns into hiragana." aria-describedby={heard === null ? undefined : `${id}-note`}
        // On a phone the keyboard would cover the microphone, so wait until there is a transcript to fix.
        autoFocus={!canRecord || heard !== null || matchMedia('(pointer: fine)').matches}
        value={answer} disabled={busy}
        autoCapitalize="none" autoCorrect="off" spellCheck={false}
        onChange={(e) => setAnswer(typedKana(e.target, e.nativeEvent as InputEvent))}
        onCompositionStart={() => { composing.current = true; }}
        onCompositionEnd={() => { composing.current = false; }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !composing.current && !e.nativeEvent.isComposing && e.keyCode !== 229) {
            e.preventDefault();
            onSubmit();
          }
        }}
      />
      {heard !== null && <p id={`${id}-note`} className="input-hint">It writes only the sounds. Fix anything it misheard, and if you made a mistake that it left out, put it back.</p>}
      {children}
      {error && (
        <div className="error-box" role="alert">
          <p>{error}</p>
          {clip && heard === null && <button type="button" className="export-btn" onClick={() => void listen(clip)}>Try the same recording</button>}
          {onError}
        </div>
      )}
    </form>
  );
}
