import { type ChangeEvent, type ReactNode, useId, useRef } from 'react';
import { Playback, RecordButton } from './Recorder';
import { romajiToKana } from './romaji';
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

  function type(e: ChangeEvent<HTMLTextAreaElement>) {
    const box = e.target;
    const { data, inputType, isComposing } = e.nativeEvent as InputEvent;
    // A Japanese keyboard does its own converting. Android's English one also "composes", but in plain letters.
    const japaneseKeyboard = isComposing && /[^ -~]/.test(data ?? '');
    if (!japaneseKeyboard && !inputType?.startsWith('delete')) {
      const before = box.value.slice(0, box.selectionStart);
      const after = box.value.slice(box.selectionStart);
      const kana = romajiToKana(before, true);
      if (kana !== before) {
        box.value = kana + after;
        box.setSelectionRange(kana.length, kana.length); // otherwise the cursor jumps to the end
      }
    }
    setAnswer(box.value);
  }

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
        onChange={type}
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
