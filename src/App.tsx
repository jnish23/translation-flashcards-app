import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Bookmark, Blocks, Languages, Settings as SettingsIcon } from 'lucide-react';
import { ApiError, backUpOnline, hasSynced, lastBackup, markChanged, needsBackup, pullOnline, pushOnline } from './api';
import type { Collection } from './backup';
import { LEGACY_KEY, LEGACY_SAVED_KEY, load, merge, openCollection, save } from './db';
import { Learn } from './Learn';
import { exportFile, installAndroidBack } from './native';
import { Phrases } from './Phrases';
import { type Pattern, taughtToday } from './patterns';
import { Practice } from './Practice';
import { begin, isTalk, type Scene, SCENES, talkFor } from './scenes';
import { buildQueue } from './schedule';
import { Settings } from './Settings';
import { canRecord, say } from './speech';
import { type Section, Study } from './Study';
import './App.css';

const VIEWS = [
  ['practice', 'Practice', 'A little practice', BookOpen],
  ['translate', 'Translate', 'Find your words', Languages],
  ['study', 'Study', 'Build it up', Blocks],
  ['phrases', 'Phrases', 'Words to keep', Bookmark],
  ['settings', 'Settings', 'Make it yours', SettingsIcon],
] as const;
type View = typeof VIEWS[number][0];

export default function App({ opened }: { opened: Awaited<ReturnType<typeof openCollection>> }) {
  const [view, setView] = useState<View>(() => (new URLSearchParams(location.search).has('note') ? 'translate' : 'practice')); // ?note is the home-screen shortcut
  const [data, setData] = useState(opened.data);
  const [unreadable, setUnreadable] = useState(opened.unreadable);
  const [error, setError] = useState('');
  const [round, setRound] = useState(0); // goes up to sync once more
  const [pulls, setPulls] = useState(0);
  const [behind, setBehind] = useState(''); // why this device has not synced, when that needs the learner
  const [updated, setUpdated] = useState(false); // a new version of the app has arrived
  const [section, setSection] = useState<Section>('talk');
  const [scene, setScene] = useState<Scene | null>(null);
  const [asked, setAsked] = useState<Pattern | null>(null); // a grammar form chosen in Study, for Practice to teach
  const [skipped, setSkipped] = useState<Pattern | null>(null); // a form marked as known in Study, for Practice not to open with
  const [picked, setPicked] = useState<{ ids: string[] } | null>(null); // phrases to practise now
  const [restores, setRestores] = useState(0); // a restore starts a new practice session

  /** Saves first, then shows. Returns false, with a message on screen, if the device refused. */
  const commit = useCallback(async (records: Partial<Collection>): Promise<boolean> => {
    try {
      await save(records);
      markChanged();
      pushOnline(records).catch(() => {}); // the next sync sends it
      setData(await load());
      setError('');
      return true;
    } catch (err) {
      setError(`Not saved: ${err instanceof Error ? err.message : String(err)}. Export a backup from Settings, then try again.`);
      return false;
    }
  }, []);

  useEffect(() => installAndroidBack(() => view, () => setView('practice')), [view]);

  // Other devices first, then send what is new here. Offline or not set up stays quiet, until it has been failing for days.
  const syncing = useRef<'no' | 'yes' | 'again'>('no');
  const backUp = useCallback(async () => {
    if (syncing.current !== 'no') { syncing.current = 'again'; return; } // e.g. signed in while the last try was still failing
    syncing.current = 'yes';
    // Each is tried again on the next open, and one failing must not stop the other.
    let problem: ApiError | null = null;
    const failed = (err: unknown) => { if (err instanceof ApiError && err.status) problem ??= err; }; // 0 is only a missing connection
    try { if (await pullOnline(merge)) { setData(await load()); setPulls((n) => n + 1); } } catch (err) { failed(err); }
    const last = lastBackup();
    try { if (needsBackup() || !last) await backUpOnline(load); } catch (err) { failed(err); }
    const { status, message } = (problem as ApiError | null) ?? { status: 0, message: '' };
    const old = (date: string, days: number) => Date.now() - new Date(date).getTime() > days * 86_400_000;
    if (hasSynced()) setBehind(status === 401 || (last && needsBackup() && old(last, 3)) ? 'This device has stopped syncing. Your practice is safe here, but other devices may not have it. You probably need to sign in again.' : '');
    // It has never worked, so nothing above would notice. A day of practice is worth protecting.
    else setBehind(status && (await load()).attempts.some((a) => old(a.at, 1)) ? `Your practice is only saved on this device. ${message}` : '');
    const again = syncing.current as string === 'again';
    syncing.current = 'no';
    if (again) setRound((n) => n + 1);
  }, []);
  useEffect(() => void backUp(), [backUp, round]);

  // Coming back to the app: pick up changes made in another tab or on another device, and send anything not backed up.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') { load().then(setData, () => {}); void backUp(); }
    };
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh); // two windows side by side are both visible all the time
    return () => { document.removeEventListener('visibilitychange', refresh); window.removeEventListener('focus', refresh); };
  }, [backUp]);

  // A phone can keep the app open for days. Look for a new version on returning, and let the learner choose when to change.
  useEffect(() => {
    const sw = navigator.serviceWorker;
    if (!sw?.controller) return; // the very first visit already has the newest
    const arrived = () => setUpdated(true);
    const look = () => { if (document.visibilityState === 'visible') sw.getRegistration().then((r) => r?.update()).catch(() => {}); };
    sw.addEventListener('controllerchange', arrived);
    document.addEventListener('visibilitychange', look);
    return () => { sw.removeEventListener('controllerchange', arrived); document.removeEventListener('visibilitychange', look); };
  }, []);

  async function keepOldData() {
    await exportFile('japanese-flashcards-old-data.txt', localStorage.getItem(LEGACY_KEY) ?? '', 'text/plain');
    localStorage.setItem(LEGACY_SAVED_KEY, '1');
    setUnreadable(0);
  }

  // Deleted phrases stay in storage as markers. Only Settings, which backs them up, sees them.
  // The kanji section keeps its cards in the same place, with its own daily allowance, so split them here.
  const [live, study, all] = useMemo(() => {
    const kanji = new Set(data.items.filter((i) => i.kind).map((i) => i.id));
    const pick = (mine: boolean) => ({
      items: data.items.filter((i) => !i.deleted && kanji.has(i.id) === mine),
      schedules: data.schedules.filter((s) => kanji.has(s.item_id) === mine),
      attempts: data.attempts.filter((a) => kanji.has(a.item_id) === mine),
    });
    const phrases = pick(false);
    return [phrases, pick(true), { ...phrases, items: data.items.filter((i) => !i.kind) }];
  }, [data]);
  const notes = live.items.filter((i) => !i.kanji);
  const badge: Partial<Record<View, number>> = { translate: notes.length };
  const kanjiWaiting = buildQueue(study.items, study.schedules, study.attempts).length;
  badge.practice = buildQueue(live.items, live.schedules, live.attempts).length;
  if (!badge.practice) badge.study = kanjiWaiting; // speaking comes first, so kanji only asks once that is done

  // One thing to do next. A day with new grammar has had enough new talking, so it offers the kanji.
  const startKanji = !study.schedules.length;
  const sceneToday = SCENES[Math.floor(Date.now() / 86_400_000) % SCENES.length];
  const talk = canRecord ? talkFor() : null;
  const speak = scene ?? talk ?? sceneToday;
  const next = !taughtToday(all.items)
    ? { label: `${isTalk(speak) ? 'Tell it three times' : 'A short talk'}: ${speak.title}`, go: () => { setSection('talk'); if (!scene) start(speak); setView('study'); } }
    : kanjiWaiting || startKanji ? { label: startKanji ? 'Start the kanji section' : `Kanji: ${kanjiWaiting} waiting`, go: () => { setSection('kanji'); setView('study'); } } : null;
  /** From here or from Study: said aloud at once, and it begins the same way everywhere. */
  const start = (chosen: Scene | null) => { const begun = chosen && begin(chosen); if (begun) say(begun.opener.japanese); setScene(begun); };
  const practise = (ids: string[]) => { setAsked(null); setPicked({ ids }); setView('practice'); };

  return (
    <div className="app">
      <header className="app__header">
        <div className="brand-mark" aria-hidden="true">言</div>
        <div><p className="eyebrow">JAPANESE FLASHCARDS</p><h1>{VIEWS.find(([v]) => v === view)![2]}</h1></div>
        <span className="header-note">日々のことば</span>
      </header>
      <nav className="app__nav" aria-label="Main navigation">
        {VIEWS.map(([id, label, , Icon]) => (
          <button key={id} className={`nav-tab${view === id ? ' nav-tab--active' : ''}`} aria-current={view === id ? 'page' : undefined} onClick={() => setView(id)}>
            <span className="nav-icon"><Icon size={21} strokeWidth={1.7} />{!!badge[id] && <span className="nav-tab__badge">{badge[id]}</span>}</span>
            <span>{label}</span>
          </button>
        ))}
      </nav>
      <main className="app__main">
        {error && <div className="error-box" role="alert"><p>{error}</p></div>}
        {updated && (
          <div className="note" role="status">
            <p>A new version of the app is ready. Finish what you are doing first.</p>
            <button className="export-btn" onClick={() => location.reload()}>Reload now</button>
          </div>
        )}
        {behind && view !== 'settings' && (
          <div className="error-box" role="alert">
            <p>{behind}</p>
            <button className="export-btn" onClick={() => setView('settings')}>Open Settings</button>
          </div>
        )}
        {unreadable > 0 && (
          <div className="error-box" role="alert">
            <p>Some cards from the old version could not be read. They have not been deleted. Save the old data as a file so they can be recovered.</p>
            <button className="export-btn" onClick={() => void keepOldData().catch(() => setError('The file was not saved. Try again.'))}>Save old data</button>
          </div>
        )}
        {/* These three stay mounted, so looking something up, or signing in, does not lose an answer or a conversation. */}
        <div hidden={view !== 'practice'}><Practice key={restores} data={live} all={all} commit={commit} pulls={pulls} asked={asked} onAsked={() => setAsked(null)} skipped={skipped} picked={picked} onFinished={() => void backUp()} next={next} /></div>
        <div hidden={view !== 'study'}><Study data={data} live={live} study={study} commit={commit} section={section} onSection={setSection} scene={scene} onScene={start} onKnown={setSkipped} onTeach={(p) => { setAsked(p); setView('practice'); }} /></div>
        <div hidden={view !== 'translate'}><Learn data={live} notes={notes} commit={commit} onPractise={practise} /></div>
        {view === 'phrases' && <Phrases data={{ ...live, items: live.items.filter((i) => i.kanji) }} commit={commit} onPractise={practise} />}
        {view === 'settings' && <Settings data={data} commit={commit} onSignedIn={() => void backUp()} onRestored={() => setRestores((n) => n + 1)} />}
      </main>
    </div>
  );
}
