import { useEffect, useRef, useState } from 'react';
import { Mic, Square } from 'lucide-react';

const LONGEST = 30; // seconds, in case it is left running

function problem(error: unknown): string {
  const name = (error as Error).name;
  if (name === 'NotAllowedError') return 'The microphone is blocked. Allow it for this site in your browser settings, or type instead.';
  if (name === 'NotFoundError') return 'No microphone was found. You can type instead.';
  return 'The microphone did not start. Close other apps that use it and try again, or type instead.';
}

/** One tap starts, the next one stops and hands over the clip. The microphone is only on in between. */
export function RecordButton({ label, disabled, seconds = LONGEST, onClip }: { label: string; disabled?: boolean; seconds?: number; onClip: (clip: Blob) => void }) {
  const [state, setState] = useState<'idle' | 'starting' | 'recording'>('idle');
  const [error, setError] = useState('');
  const recorder = useRef<MediaRecorder | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (recorder.current?.state === 'recording') recorder.current.stop();
    };
  }, []);

  async function start() {
    setState('starting');
    setError('');
    window.speechSynthesis?.cancel(); // do not record the phone's own voice
    let stream: MediaStream | null = null;
    const release = () => stream?.getTracks().forEach((track) => track.stop());
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) return release();
      const mimeType = ['audio/webm;codecs=opus', 'audio/mp4'].find((t) => MediaRecorder.isTypeSupported(t));
      const active = new MediaRecorder(stream, { mimeType });
      const parts: Blob[] = [];
      const began = Date.now();
      const limit = setTimeout(() => { if (active.state === 'recording') active.stop(); }, seconds * 1000);
      active.ondataavailable = (e) => parts.push(e.data);
      active.onstop = () => {
        clearTimeout(limit);
        release();
        if (!mounted.current) return;
        setState('idle');
        if (Date.now() - began < 500) setError('That was too short. Tap, speak, then tap again.');
        else onClip(new Blob(parts, { type: active.mimeType }));
      };
      active.start();
      recorder.current = active;
      setState('recording');
    } catch (err) {
      release();
      if (!mounted.current) return;
      setState('idle');
      setError(problem(err));
    }
  }

  const recording = state === 'recording';
  return (
    <>
      <button type="button" className={`record-btn${recording ? ' record-btn--on' : ''}`} disabled={disabled || state === 'starting'}
        onClick={() => { if (recording) recorder.current?.stop(); else void start(); }}>
        {recording ? <Square size={20} aria-hidden="true" /> : <Mic size={20} aria-hidden="true" />}
        {recording ? 'Listening… tap when done' : state === 'starting' ? 'Waiting for the microphone…' : label}
      </button>
      {error && <p className="record-error" role="alert">{error}</p>}
    </>
  );
}

/** Plays back a clip that exists only in memory. */
export function Playback({ clip }: { clip: Blob }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const next = URL.createObjectURL(clip);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [clip]);
  return url ? <audio className="playback" controls src={url} aria-label="Your recording" /> : null;
}
