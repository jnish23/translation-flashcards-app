export const canRecord = typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;

if ('speechSynthesis' in window) speechSynthesis.getVoices(); // Chrome fills the list only after it has been asked for once

/** Some phones have no Japanese voice, and then nothing may depend on hearing it. */
export const hasVoice = () => 'speechSynthesis' in window && speechSynthesis.getVoices().some((v) => v.lang.startsWith('ja'));

export const hush = () => { if ('speechSynthesis' in window) speechSynthesis.cancel(); };

/** Reads Japanese aloud with the device's own voice. */
export function say(japanese: string, rate = 1) {
  if (!('speechSynthesis' in window)) return;
  hush();
  speechSynthesis.speak(utterance(japanese, rate));
}

function utterance(japanese: string, rate = 1) {
  const speech = new SpeechSynthesisUtterance(japanese);
  speech.lang = 'ja-JP';
  speech.rate = rate;
  speech.voice = speechSynthesis.getVoices().find((v) => v.lang.startsWith('ja')) ?? null;
  return speech;
}

/** Without a tap, so only what is on screen, and only when there is a voice for it. Chrome stays silent before the first tap anyway. */
export function sayIfSeen(element: HTMLElement | null, ...japanese: string[]) {
  if (!element?.offsetParent || !hasVoice() || navigator.userActivation?.hasBeenActive === false) return;
  hush();
  for (const text of japanese) speechSynthesis.speak(utterance(text));
}
