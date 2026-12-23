import { useCallback, useEffect, useMemo, useState } from 'react';
import { BookOpen, Bookmark, Blocks, Languages, Settings as SettingsIcon } from 'lucide-react';
import { backUpOnline, markChanged, needsBackup } from './api';
import type { Collection } from './backup';
import { LEGACY_KEY, LEGACY_SAVED_KEY, load, openCollection, save } from './db';
import { Learn } from './Learn';
import { exportFile, installAndroidBack } from './native';
import { Phrases } from './Phrases';
import type { Pattern } from './patterns';
import { Practice } from './Practice';
import { type Scene, SCENES } from './scenes';
import { buildQueue } from './schedule';
import { Settings } from './Settings';
import { say } from './speech';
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
  const [section, setSection] = useState<Section>('talk');
  const [scene, setScene] = useState<Scene | null>(null);
  const [asked, setAsked] = useState<Pattern | null>(null); // a grammar form chosen in Study, for Practice to teach
  const [restores, setRestores] = useState(0); // a restore starts a new practice session

  /** Saves first, then shows. Returns false, with a message on screen, if the device refused. */
  const commit = useCallback(async (records: Partial<Collection>): Promise<boolean> => {
    try {
      await save(records);
      markChanged();
      setData(await load());
      setError('');
      return true;
    } catch (err) {
      setError(`Not saved: ${err instanceof Error ? err.message : String(err)}. Export a backup from Settings, then try again.`);
      return false;
    }
  }, []);

  useEffect(() => installAndroidBack(() => view, () => setView('practice')), [view]);

  // Settings shows when the last backup happened, so a failure here (offline, not set up) stays quiet.
  const backUp = useCallback(() => { if (needsBackup()) backUpOnline(load).catch(() => {}); }, []);
  useEffect(backUp, [backUp]);

  // Coming back to the app: pick up changes made in another tab, and send anything not backed up.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') { load().then(setData, () => {}); backUp(); }
    };
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [backUp]);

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
  const today = new Date().toDateString();
  const taught = live.items.some((i) => i.pattern && new Date(i.created_at).toDateString() === today);
  const sceneToday = SCENES[Math.floor(Date.now() / 86_400_000) % SCENES.length];
  const next = taught
    ? (kanjiWaiting ? { label: `Kanji: ${kanjiWaiting} waiting`, go: () => { setSection('kanji'); setView('study'); } } : null)
    : { label: `A short talk: ${(scene ?? sceneToday).title}`, go: () => { setSection('talk'); if (!scene) { say(sceneToday.opener.japanese); setScene(sceneToday); } setView('study'); } };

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
        {unreadable > 0 && (
          <div className="error-box" role="alert">
            <p>Some cards from the old version could not be read. They have not been deleted. Save the old data as a file so they can be recovered.</p>
            <button className="export-btn" onClick={() => void keepOldData().catch(() => setError('The file was not saved. Try again.'))}>Save old data</button>
          </div>
        )}
        {/* These two stay mounted, so looking something up does not lose an answer or a conversation. */}
        <div hidden={view !== 'practice'}><Practice key={restores} data={live} all={all} commit={commit} asked={asked} onAsked={() => setAsked(null)} onFinished={backUp} next={next} /></div>
        <div hidden={view !== 'study'}><Study data={data} live={live} study={study} commit={commit} section={section} onSection={setSection} scene={scene} onScene={setScene} onTeach={(p) => { setAsked(p); setView('practice'); }} /></div>
        {view === 'translate' && <Learn data={live} notes={notes} commit={commit} />}
        {view === 'phrases' && <Phrases data={{ ...live, items: live.items.filter((i) => i.kanji) }} commit={commit} />}
        {view === 'settings' && <Settings data={data} commit={commit} onRestored={() => setRestores((n) => n + 1)} />}
      </main>
    </div>
  );
}
