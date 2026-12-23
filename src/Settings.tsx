import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, backUpOnline, checkSession, fetchBackup, lastBackup, login, resendAttempts } from './api';
import { type Collection, newerFrom, parseBackup, serializeBackup } from './backup';
import { load } from './db';
import { exportFile } from './native';
import { SpeechTest } from './SpeechTest';

interface Props {
  data: Collection;
  commit: (records: Partial<Collection>) => Promise<boolean>;
  onSignedIn: () => void;
  onRestored: () => void;
}

function Passcode({ onSignedIn }: Pick<Props, 'onSignedIn'>) {
  const [passcode, setPasscode] = useState('');
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    checkSession().then(() => setSignedIn(true), (error: ApiError) => {
      setSignedIn(false);
      if (error.status !== 401) setMessage(error.message);
    });
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setMessage('');
    try {
      await login(passcode.trim());
      setSignedIn(true);
      setPasscode('');
      onSignedIn();
    } catch (error) {
      setMessage((error as Error).message);
    }
  }

  return (
    <form className="settings-form" onSubmit={submit}>
      <h2 className="settings-heading">Connection</h2>
      {signedIn ? <p className="settings-status settings-status--ok" role="status">This device is signed in. Grading and translation are on.</p> : (
        <>
          <label htmlFor="passcode" className="input-label">Passcode</label>
          <input id="passcode" type="password" className="settings-input" value={passcode} onChange={(e) => setPasscode(e.target.value)} autoComplete="current-password" />
          <button className="translate-btn settings-save-btn" disabled={!passcode.trim()}>Sign in</button>
        </>
      )}
      {message && <p className="settings-status settings-status--error" role="alert">{message}</p>}
    </form>
  );
}

function Backups({ data, commit, onRestored }: Props) {
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState(lastBackup);

  const run = (work: () => Promise<string>) => async () => {
    setBusy(true);
    setStatus('');
    try { setStatus(await work()); } catch (error) { setStatus(error instanceof Error ? error.message : 'That did not work. Try again.'); }
    setBusy(false);
  };
  const add = async (incoming: Collection) => {
    const current = await load(); // not `data`: a download takes time, and practice goes on
    const records = newerFrom(current, incoming);
    if (!await commit(records)) throw new Error('This device could not save the backup.');
    resendAttempts();
    onRestored();
    const known = new Set(current.items.map((i) => i.id));
    const added = records.items.filter((i) => !known.has(i.id) && !i.deleted && !i.kind).length;
    return `Restored. ${added} phrases added, and progress updated where the backup was newer.`;
  };

  return (
    <section className="backup-panel">
      <h2>Sync and backups</h2>
      <p>{last ? `Last online backup: ${new Date(last).toLocaleString()}.` : 'No online backup yet.'} Devices signed in with the same passcode share their cards and progress by themselves, each time you open the app.</p>
      <div className="phrase__actions">
        <button className="export-btn" disabled={busy} onClick={run(async () => { setLast(await backUpOnline(load)); return 'Backed up online.'; })}>Back up now</button>
        <button className="export-btn" disabled={busy} onClick={run(async () => add(await fetchBackup()))}>Restore from online</button>
      </div>
      <p>You can also keep a file. Restoring adds what is missing and keeps whichever progress is newer. Files from the old version work too.</p>
      <button className="export-btn" disabled={busy} onClick={run(async () => {
        await exportFile('japanese-flashcards-backup.json', serializeBackup(data), 'application/json');
        return `File prepared with ${data.items.filter((i) => !i.deleted && !i.kind).length} phrases.`;
      })}>Export backup file</button>
      <label className="import-label">Import backup file
        <input type="file" accept=".json,application/json" disabled={busy} onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void run(async () => add(parseBackup(await file.text())))();
        }} />
      </label>
      <p role="status">{status}</p>
    </section>
  );
}

export function Settings(props: Props) {
  return <div className="settings-view"><Passcode onSignedIn={props.onSignedIn} /><SpeechTest /><Backups {...props} /></div>;
}
