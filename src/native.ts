import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

export function installAndroidBack(view: () => string, goHome: () => void) {
  if (Capacitor.getPlatform() !== 'android') return;
  let disposed = false;
  const listener = App.addListener('backButton', () => {
    const dialog = document.querySelector<HTMLDialogElement>('dialog[open]');
    if (dialog) dialog.close();
    else if (view() !== 'practice') goHome();
    else void App.minimizeApp();
  });
  void listener.then(handle => { if (disposed) void handle.remove(); });
  return () => { disposed = true; void listener.then(handle => handle.remove()); };
}

export async function exportFile(name: string, contents: string, type: string) {
  if (Capacitor.isNativePlatform()) {
    await Filesystem.writeFile({ path: name, data: contents, directory: Directory.Cache, encoding: Encoding.UTF8 });
    const { uri } = await Filesystem.getUri({ path: name, directory: Directory.Cache });
    await Share.share({ title: name, files: [uri] });
  } else {
    const url = URL.createObjectURL(new Blob([contents], { type }));
    const a = document.createElement('a');
    a.href = url; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

/** The phone's share sheet, or the clipboard where there is none. Closing the sheet is not an error, but false: nothing was sent. */
export async function shareText(text: string): Promise<boolean> {
  if (navigator.share) return navigator.share({ text }).then(() => true, (e: Error) => { if (e.name !== 'AbortError') throw e; return false; });
  await navigator.clipboard.writeText(text);
  alert('Copied. Paste it into a message.');
  return true;
}
