import { useState } from 'react';
import { transcribe } from './api';

/** As a `ref`: what has just appeared takes the focus, so a keyboard or screen reader is not left behind. */
export const focusNew = (el: HTMLElement | null) => el?.focus();

/** What the learner said or typed, and the transcript to check before anything is graded. */
export function useAnswer() {
  const [answer, setAnswer] = useState('');
  const [clip, setClip] = useState<Blob | null>(null);
  const [heard, setHeard] = useState<string | null>(null); // the transcript before any correction; null = typed
  const [transcribing, setTranscribing] = useState(false);
  const [error, setError] = useState('');

  async function listen(recording: Blob) {
    setClip(recording);
    setHeard(null);
    setError('');
    setTranscribing(true);
    try {
      const text = await transcribe(recording);
      setHeard(text);
      setAnswer(text);
    } catch (err) {
      setError((err as Error).message);
    }
    setTranscribing(false);
  }

  function clear() {
    setAnswer('');
    setClip(null);
    setHeard(null);
    setError('');
  }

  return { answer, setAnswer, clip, heard, transcribing, error, setError, listen, clear };
}
