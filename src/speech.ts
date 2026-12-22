export const canRecord = typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;

/** Reads Japanese aloud with the device's own voice. */
export function say(japanese: string) {
  speechSynthesis.cancel();
  const speech = new SpeechSynthesisUtterance(japanese);
  speech.lang = 'ja-JP';
  speech.voice = speechSynthesis.getVoices().find((v) => v.lang.startsWith('ja')) ?? null;
  speechSynthesis.speak(speech);
}
