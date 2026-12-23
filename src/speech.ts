export const canRecord = typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;

if ('speechSynthesis' in window) speechSynthesis.getVoices(); // Chrome fills the list only after it has been asked for once

/** Some phones have no Japanese voice, and then nothing may depend on hearing it. */
export const hasVoice = () => 'speechSynthesis' in window && speechSynthesis.getVoices().some((v) => v.lang.startsWith('ja'));

/** Reads Japanese aloud with the device's own voice. */
export function say(japanese: string) {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const speech = new SpeechSynthesisUtterance(japanese);
  speech.lang = 'ja-JP';
  speech.voice = speechSynthesis.getVoices().find((v) => v.lang.startsWith('ja')) ?? null;
  speechSynthesis.speak(speech);
}
