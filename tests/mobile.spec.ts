import { expect, test, type Page } from '@playwright/test';

const grade = (o = {}) => ({ meaning: "It's hot, so blow on it.", conveys_intent: true, issues: [], improved: { kanji: '熱いからふーふーして', reading: 'あついからふーふーして', romaji: 'atsui kara fuufuu shite' }, feedback: 'Natural and warm.', model: 'claude-test', prompt_version: 'test', ...o });
const legacy = (i: number, o = {}) => ({ id: `old${i}`, card_type: 'production', prompt: `Old phrase ${i}`, context: 'parental casual', kanji: 'おはよう', reading: 'おはよう', romaji: 'ohayou', register: 'casual', nuance: 'Morning.', repetitions: 3, ease_factor: 1.3, interval: 6, due_date: '2026-01-01T00:00:00Z', created_at: '2025-10-01T00:00:00Z', ...o });
const stored = (page: Page, store: string) => page.evaluate((name) => new Promise<Record<string, unknown>[]>((resolve) => {
  indexedDB.open('japanese').onsuccess = (e) => {
    const db = (e.target as IDBOpenDBRequest).result;
    const request = db.transaction(name).objectStore(name).getAll();
    request.onsuccess = () => { db.close(); resolve(request.result); };
  };
}), store);
const tab = (page: Page, name: string) => page.getByRole('navigation').getByRole('button', { name }).click();

// Most tests are about something else. After setting a clock, call it again, so that it goes by that clock.
const noLesson = (page: Page) => page.addInitScript(() => { if (!sessionStorage.getItem('lessons')) localStorage.setItem('grammar-later', new Date().toDateString()); });

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await noLesson(page);
  // Voices differ between computers, so tests say themselves whether there is a Japanese one.
  await page.addInitScript(() => {
    const spoken: string[] = [];
    Object.assign(window, { spoken });
    Math.random = () => 0; // which of two openers a scene begins with
    speechSynthesis.getVoices = () => (sessionStorage.getItem('voice') ? [{ lang: 'ja-JP' }] : []) as SpeechSynthesisVoice[];
    speechSynthesis.speak = (u) => void spoken.push(u.text);
    Object.defineProperty(SpeechSynthesisUtterance.prototype, 'voice', { set() {}, get: () => null });
  });
  await page.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'Not set up.' } }));
});
const spoken = (page: Page) => page.evaluate(() => (window as unknown as { spoken: string[] }).spoken);
const withLessons = async (page: Page) => {
  await page.addInitScript(() => { sessionStorage.setItem('lessons', '1'); });
  await page.goto('/');
  await page.evaluate(() => localStorage.removeItem('grammar-later'));
  await page.reload();
};

test('answer, grade, dispute, fail, second try, and progress survives a reload', async ({ page }) => {
  const asked: Record<string, string>[] = [];
  let reply = grade();
  await page.route('**/api/grade', (route) => { asked.push(route.request().postDataJSON()); return route.fulfill({ json: reply }); });
  let backups = 0;
  await page.route('**/api/backup', (route) => { backups++; return route.fulfill({ json: { ok: true } }); });
  await page.goto('/');
  await expect(page.getByText('5 left')).toBeVisible();
  await expect(page.getByText('To: Child')).toBeVisible();
  await page.screenshot({ path: 'screenshots/practice.png', fullPage: true });

  await page.getByLabel('Your answer').fill('熱いからふーふーして');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Natural and correct' })).toBeFocused();
  expect(asked[0]).toMatchObject({ audience: 'child', answer: '熱いからふーふーして', reference: '熱いから、ふーふーしてね。' });
  await expect(page.getByText('Your sentence, fixed')).toHaveCount(0);
  await page.getByText(/^More: /).click();
  await expect(page.getByText('Unverified').first()).toBeVisible();
  await page.getByRole('button', { name: 'Next' }).click();

  // Marked wrong, and the learner disagrees.
  reply = grade({ issues: [{ original: '何歳', replacement: 'おいくつ', explanation: 'Because.', kind: 'error', severity: 'major' }] });
  await page.getByLabel('Your answer').fill('お子さんは何歳ですか');
  await page.getByRole('button', { name: 'Check my answer' }).click();
  // First a chance to fix it, with the place marked and the answer still hidden.
  await expect(page.getByRole('heading', { name: 'Nearly. Can you fix it yourself?' })).toBeFocused();
  await expect(page.getByText('Something is off here: 何歳')).toBeVisible();
  for (const hidden of ['おいくつ', 'Because.', 'Natural and warm.']) await expect(page.locator('.review-session')).not.toContainText(hidden);
  await page.screenshot({ path: 'screenshots/repair.png', fullPage: true });
  await page.getByRole('button', { name: 'I said it, show me the fix' }).click();
  await expect(page.getByRole('heading', { name: 'Not quite' })).toBeFocused();
  await expect(page.locator('.feedback-list')).toContainText('おいくつ');
  await page.screenshot({ path: 'screenshots/graded.png', fullPage: true });
  await page.getByRole('button', { name: 'Good', exact: true }).click();
  await page.getByRole('button', { name: 'Next' }).click();

  // Gave up: comes back once at the end, as practice only.
  await page.getByRole('button', { name: /show me/ }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  for (let i = 0; i < 2; i++) {
    await page.getByRole('button', { name: /show me/ }).click();
    await page.getByRole('button', { name: 'Good', exact: true }).click();
    await page.getByRole('button', { name: 'Next' }).click();
  }
  await expect(page.getByText('Second try')).toBeVisible();
  await page.getByRole('button', { name: /show me/ }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByText('Done for today!')).toBeVisible();
  await expect.poll(() => backups).toBeGreaterThan(0);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('changedSinceBackup'))).toBeNull();

  const attempts = await stored(page, 'attempts');
  expect(attempts).toHaveLength(6);
  expect(attempts.filter((a) => a.disputed)).toMatchObject([{ suggested: 'again', rating: 'good' }]);
  expect(attempts.filter((a) => !a.scheduled)).toHaveLength(1);
  expect((await stored(page, 'schedules')).filter((s) => s.last_review)).toHaveLength(5);
  await page.reload();
  await expect(page.getByText('Nothing due right now')).toBeVisible();
  await page.getByRole('button', { name: 'Practise 5 more' }).click();
  await expect(page.getByText('5 left')).toBeVisible();
});

test('without a server you can still compare the answer yourself', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Your answer').fill('あつい');
  await page.getByRole('button', { name: 'Check my answer' }).click();
  await expect(page.getByRole('alert')).toContainText('Not set up.');
  await expect(page.getByLabel('Your answer')).toHaveValue('あつい');
  await page.getByRole('button', { name: 'Compare it myself' }).click();
  await expect(page.getByRole('button', { name: 'Next' })).toBeDisabled();
  await page.getByRole('button', { name: 'Hard', exact: true }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByText('4 left')).toBeVisible();
});

test('the old deck moves across once and the original is untouched', async ({ page }) => {
  const old = JSON.stringify([legacy(1), legacy(2, { id: 'old2', prompt: 'Old phrase 1', card_type: 'recognition' }), legacy(3)]);
  await page.addInitScript((v) => { if (!localStorage.getItem('flashcards')) localStorage.setItem('flashcards', v); }, old);
  await page.goto('/');
  await expect(page.getByText('7 left')).toBeVisible(); // two old phrases are due, plus five new
  const schedules = await stored(page, 'schedules');
  expect(schedules.filter((s) => String(s.id).startsWith('old'))).toHaveLength(3);
  expect(await page.evaluate(() => localStorage.getItem('flashcards'))).toBe(old);
  await tab(page, 'Phrases');
  await expect(page.getByText('62 phrases')).toBeVisible();
  page.on('dialog', (d) => void d.accept());
  await page.getByText('Old phrase 3').click();
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('61 phrases')).toBeVisible();
  await page.reload();
  await tab(page, 'Phrases');
  await expect(page.getByText('61 phrases')).toBeVisible();
});

test('a damaged old deck is reported and kept, not replaced', async ({ page }) => {
  const damaged = JSON.stringify([legacy(1)]).slice(0, -5);
  await page.addInitScript((v) => { if (!localStorage.getItem('flashcards')) localStorage.setItem('flashcards', v); }, damaged);
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('could not be read');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save old data' }).click();
  await download;
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('flashcards'))).toBe(damaged);
});

test('a refused write says so and keeps you on the same card', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /show me/ }).click();
  await page.evaluate(() => { IDBObjectStore.prototype.put = () => { throw new DOMException('Full', 'QuotaExceededError'); }; });
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('alert')).toContainText('Not saved');
  await expect(page.getByText('5 left')).toBeVisible();
});

test('translate for an audience, save once, mark checked, back up and restore', async ({ page }) => {
  let asked: Record<string, string> = {};
  const option = (i: number) => ({ kanji: `おはよう${i}`, reading: 'おはよう', romaji: 'ohayou', register: 'casual', nuance: 'For a friend.' });
  await page.route('**/api/learn', (route) => { asked = route.request().postDataJSON(); return route.fulfill({ json: { model: 'claude-test', result: { task: 'translate', response: { options: [0, 1, 2].map(option) } } } }); });
  await page.goto('/');
  await tab(page, 'Translate');
  await page.getByRole('radio', { name: 'Friend' }).check();
  await page.getByLabel('What do you want to say?').fill('Good morning');
  await page.getByRole('button', { name: 'Get help' }).click();
  await expect(page.locator('.option-card')).toHaveCount(3);
  expect(asked.context).toContain('friend');
  const save = page.locator('.option-card').first().locator('.save-btn');
  await save.click();
  await expect(save).toHaveText('Saved!');
  await page.screenshot({ path: 'screenshots/translate.png', fullPage: true });
  await tab(page, 'Phrases');
  await expect(page.getByText('61 phrases')).toBeVisible();
  page.on('dialog', (d) => void d.accept('Yuki'));
  await page.locator('summary', { hasText: 'Good morning' }).click();
  await page.getByRole('button', { name: 'Someone checked this' }).click();
  await expect(page.getByText('Checked by Yuki')).toBeVisible();
  await page.screenshot({ path: 'screenshots/phrases.png' });

  await tab(page, 'Settings');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export backup file' }).click();
  const file = await (await download).path();
  await page.evaluate(() => { indexedDB.deleteDatabase('japanese'); localStorage.clear(); });
  await page.reload();
  await tab(page, 'Settings');
  await page.locator('input[type=file]').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: (await import('node:fs')).readFileSync(file) });
  await expect(page.getByText('Restored. 1 phrases added')).toBeVisible();
});

test('no sideways scrolling in light or dark on any screen', async ({ page }) => {
  await page.goto('/');
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    for (const name of ['Practice', 'Translate', 'Study', 'Phrases', 'Settings']) {
      await tab(page, name);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${colorScheme}`).toBe(true);
    }
  }
  await tab(page, 'Practice');
  await page.getByRole('button', { name: /show me/ }).click();
  await page.screenshot({ path: 'screenshots/practice-dark.png', fullPage: true });
});

test('real sign-in: wrong passcode refused, right one remembered, missing keys explained', async ({ page }) => {
  await page.unroute('**/api/**');
  await page.goto('/');
  await page.getByLabel('Your answer').fill('あつい');
  await page.getByRole('button', { name: 'Check my answer' }).click();
  await expect(page.getByRole('alert')).toContainText('Enter your passcode in Settings.');
  await tab(page, 'Settings');
  await page.getByLabel('Passcode').fill('wrong');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toContainText('not right');
  await page.getByLabel('Passcode').fill('only-for-browser-tests');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('This device is signed in')).toBeVisible();
  await tab(page, 'Practice');
  await expect(page.getByLabel('Your answer')).toHaveValue('あつい'); // not lost by the trip to Settings
  await page.reload();
  await tab(page, 'Settings');
  await expect(page.getByText('This device is signed in')).toBeVisible();
  expect(await page.evaluate(() => document.cookie)).toBe('');
  await page.getByRole('button', { name: 'Back up now' }).click();
  await expect(page.getByText('Online backup is not set up yet.')).toBeVisible();
  await page.screenshot({ path: 'screenshots/settings.png', fullPage: true });
  await tab(page, 'Practice');
  await page.getByLabel('Your answer').fill('あつい');
  await page.getByRole('button', { name: 'Check my answer' }).click();
  await expect(page.getByRole('alert')).toContainText('no ANTHROPIC_API_KEY');
  await speak(page, 'Speak your answer');
  await expect(page.getByRole('alert')).toContainText('no GEMINI_API_KEY');
});

test('switching tabs keeps the session; deleting the graded phrase does not rate another card', async ({ page }) => {
  await page.route('**/api/grade', (route) => route.fulfill({ json: grade() }));
  page.on('dialog', (d) => void d.accept());
  await page.goto('/');
  await page.getByRole('button', { name: /show me/ }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByText('5 left')).toBeVisible(); // four, plus the second try
  await page.getByLabel('Your answer').fill('お子さんは何歳ですか');
  await page.getByRole('button', { name: 'Check my answer' }).click();
  await expect(page.getByRole('heading', { name: 'Natural and correct' })).toBeVisible();
  await tab(page, 'Phrases');
  await tab(page, 'Practice');
  await expect(page.getByRole('heading', { name: 'Natural and correct' })).toBeVisible();
  await expect(page.getByText('5 left')).toBeVisible();

  await tab(page, 'Phrases');
  await page.locator('.phrase').filter({ hasText: 'How old is your child?' }).locator('summary').first().click();
  await page.getByRole('button', { name: 'Delete' }).click();
  await tab(page, 'Practice');
  await expect(page.getByText('Do you want some more?')).toBeVisible();
  await expect(page.getByLabel('Your answer')).toHaveValue('');
  await expect(page.getByText('4 left')).toBeVisible();
  expect(await stored(page, 'attempts')).toHaveLength(1);
});

test('left open overnight, the next day starts by itself with the normal limits', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-22T21:00:00') });
  await noLesson(page);
  await page.goto('/');
  for (let i = 0; i < 5; i++) {
    await page.getByRole('button', { name: /show me/ }).click();
    await page.getByRole('button', { name: 'Good', exact: true }).click();
    await page.getByRole('button', { name: 'Next' }).click();
  }
  await expect(page.getByText('Done for today!')).toBeVisible();
  await page.clock.setFixedTime(new Date('2026-12-23T07:00:00'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.getByRole('button', { name: 'Not today' }).click(); // the next grammar form is offered on a new day
  await expect(page.getByText('5 left')).toBeVisible();
});

test('a second window cannot move the same schedule twice in a day', async ({ page, context }) => {
  await page.goto('/');
  const other = await context.newPage();
  await other.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'Not set up.' } }));
  await other.goto('/');
  for (const [window, name] of [[page, 'Good'], [other, 'Again']] as const) {
    await window.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await window.getByRole('button', { name: /show me/ }).click();
    await window.getByRole('button', { name, exact: true }).click();
    await window.getByRole('button', { name: 'Next' }).click();
    await expect(window.getByText('How old is your child?')).toBeVisible();
  }
  expect((await stored(page, 'attempts')).map((a) => a.scheduled).sort()).toEqual([false, true]);
  const [moved] = (await stored(page, 'schedules')).filter((s) => s.last_review);
  expect(new Date(String(moved.due_date)).getTime()).toBeGreaterThan(Date.now() + 864e5 / 24);
  expect(Number(moved.stability)).toBeGreaterThan(1); // still the Good, not the Again
});

test('a stalled connection ends in a choice, and kana answers are not called corrected', async ({ page }) => {
  await page.addInitScript(() => { const timeout = AbortSignal.timeout.bind(AbortSignal); AbortSignal.timeout = () => timeout(200); });
  let stall = true;
  await page.route('**/api/grade', (route) => (stall ? undefined : route.fulfill({ json: grade() })));
  await page.goto('/');
  await page.getByLabel('Your answer').fill('あついからふーふーして');
  await page.getByRole('button', { name: 'Check my answer' }).click();
  await expect(page.getByRole('button', { name: 'Compare it myself' })).toBeVisible();
  stall = false;
  await page.getByRole('button', { name: 'Check my answer' }).click();
  await page.getByText(/^More: /).click();
  await expect(page.getByText('Your sentence in normal writing')).toBeVisible();
  await expect(page.getByText('Your sentence, fixed')).toHaveCount(0);
});

test('one damaged old card: the rest move, deletions stick, and late additions still arrive', async ({ page }) => {
  await page.addInitScript((v) => { if (!localStorage.getItem('flashcards')) localStorage.setItem('flashcards', v); }, JSON.stringify([legacy(1), legacy(2), null]));
  page.on('dialog', (d) => void d.accept());
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('could not be read');
  await tab(page, 'Phrases');
  await page.locator('.phrase').filter({ hasText: 'Old phrase 1' }).locator('summary').first().click();
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('61 phrases')).toBeVisible();
  // A window still running the old version saves one more.
  await page.evaluate((v) => localStorage.setItem('flashcards', v), JSON.stringify([legacy(1), legacy(2), null, legacy(9)]));
  await page.reload();
  await tab(page, 'Phrases');
  await expect(page.getByText('62 phrases')).toBeVisible();
  await expect(page.locator('.phrase').filter({ hasText: 'Old phrase 1' })).toHaveCount(0);
  await expect(page.locator('.phrase').filter({ hasText: 'Old phrase 9' })).toHaveCount(1);
});

test('a second try left overnight counts once, and the pair card waits a day', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-22T21:00:00') });
  await noLesson(page);
  const pair = [legacy(1), legacy(2, { prompt: 'Old phrase 1', card_type: 'recognition', due_date: '2026-01-02T00:00:00Z' })];
  await page.addInitScript((v) => { localStorage.setItem('flashcards', v); localStorage.setItem('starterSeeded', '1'); localStorage.setItem('heardSeeded', '1'); }, JSON.stringify(pair));
  await page.goto('/');
  await expect(page.getByText('1 left')).toBeVisible();
  await page.getByRole('button', { name: /show me/ }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByText('Second try')).toBeVisible();
  await page.clock.setFixedTime(new Date('2026-12-23T07:00:00'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.getByRole('button', { name: 'Not today' }).click(); // the next grammar form is offered on a new day
  await expect(page.getByText('1 left')).toBeVisible();
  await page.getByRole('button', { name: /show me/ }).click();
  await page.getByRole('button', { name: 'Good', exact: true }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByText('Done for today!')).toBeVisible();
  expect((await stored(page, 'attempts')).every((a) => a.scheduled)).toBe(true);
});

test('restoring starts a new session, and a database closed by the phone is reopened', async ({ page }) => {
  await page.addInitScript(() => {
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (...args) {
      const request = open.apply(this, args);
      request.addEventListener('success', () => { (window as unknown as { db: IDBDatabase }).db = request.result; });
      return request;
    };
  });
  await page.goto('/');
  await expect(page.getByText('5 left')).toBeVisible();
  const far = new Date(Date.now() + 40 * 864e5).toISOString();
  const [items, schedules] = [await stored(page, 'items'), await stored(page, 'schedules')];
  const backup = { version: 2, items, attempts: [], schedules: schedules.map((s) => ({ ...s, stability: 46, difficulty: 5, reviews: 5, last_review: '2026-12-01T00:00:00.000Z', due_date: far })) };
  await tab(page, 'Settings');
  await page.locator('input[type=file]').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await expect(page.getByText('Restored.')).toBeVisible();
  await tab(page, 'Practice');
  await expect(page.getByText('Nothing due right now')).toBeVisible(); // not the five from before

  await page.evaluate(() => (window as unknown as { db: IDBDatabase }).db.close());
  await tab(page, 'Phrases');
  await page.locator('.phrase summary:visible').first().click();
  await page.getByLabel('Said to').first().selectOption('friend');
  await expect(page.getByLabel('Said to').first()).toHaveValue('friend');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('romaji turns into hiragana while typing, without disturbing the cursor or a Japanese keyboard', async ({ page, context }) => {
  const asked: Record<string, string>[] = [];
  await page.route('**/api/grade', (route) => { asked.push(route.request().postDataJSON()); return route.fulfill({ json: grade() }); });
  await page.goto('/');
  const box = page.getByLabel('Your answer');
  await box.pressSequentially('konnichiwa, minna no hon');
  await expect(box).toHaveValue('こんにちわ, みんな の ほn');
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.type('ka');
  await expect(box).toHaveValue('こかんにちわ, みんな の ほn');
  await page.keyboard.press('Backspace');
  await page.keyboard.type('ki'); // the cursor stayed where the typing was
  await expect(box).toHaveValue('こきんにちわ, みんな の ほn');

  // What phone keyboards do: text arrives as a "composition" that is rewritten with every key.
  const cdp = await context.newCDPSession(page);
  const compose = (text: string) => cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
  await box.fill('');
  for (const text of ['ｋ', 'か', 'かｎ', 'かん', 'かんｊ', 'かんじ', '漢字']) {
    await compose(text);
    await expect(box).toHaveValue(text); // a Japanese keyboard is left to do its own work
  }
  await cdp.send('Input.insertText', { text: '漢字' });
  await expect(box).toHaveValue('漢字');
  await compose('k'); // an English Android keyboard
  await compose('ka');
  await expect(box).toHaveValue('漢字か');
  await compose('r');
  await compose('ra');
  await expect(box).toHaveValue('漢字から');

  await box.fill('');
  await box.pressSequentially('gohan');
  await page.getByRole('button', { name: 'Check my answer' }).click();
  await expect(page.getByText('You: ごはん')).toBeVisible();
  expect(asked[0].answer).toBe('ごはん');
});

/** Lets a test check that the microphone is really released. */
const watchMicrophone = (page: Page) => page.addInitScript(() => {
  const media = navigator.mediaDevices;
  const original = media.getUserMedia.bind(media);
  const w = window as unknown as { tracks: MediaStreamTrack[] };
  w.tracks = [];
  media.getUserMedia = async (c) => { const stream = await original(c); w.tracks.push(...stream.getTracks()); return stream; };
});
const openMics = (page: Page) => page.evaluate(() => (window as unknown as { tracks: MediaStreamTrack[] }).tracks.filter((t) => t.readyState === 'live').length);
async function speak(page: Page, start: string | RegExp) {
  await page.getByRole('button', { name: start, exact: true }).click();
  await expect(page.getByRole('button', { name: /Listening/ })).toBeVisible();
  await page.waitForTimeout(700);
  await page.getByRole('button', { name: /Listening/ }).click();
}

test('speak, correct the transcript, then get graded and play it back', async ({ page }) => {
  await watchMicrophone(page);
  const sent: Record<string, string>[] = [];
  await page.route('**/api/transcribe', (route) => { sent.push(route.request().postDataJSON()); return route.fulfill({ json: { text: '熱いから、ふうふして。' } }); });
  const asked: Record<string, string>[] = [];
  await page.route('**/api/grade', (route) => { asked.push(route.request().postDataJSON()); return route.fulfill({ json: grade() }); });
  await page.goto('/');
  await speak(page, 'Speak your answer');
  const box = page.getByLabel('Is this what you said?');
  await expect(box).toHaveValue('熱いから、ふうふして。');
  expect(asked).toHaveLength(0); // nothing is graded before the transcript is seen
  expect(sent[0].type).toMatch(/^audio\/(webm|mp4)/);
  expect(sent[0].audio.length).toBeGreaterThan(500);
  expect(Object.keys(sent[0]).sort()).toEqual(['audio', 'type']);
  expect(await openMics(page)).toBe(0);
  const seconds = () => page.getByLabel('Your recording').evaluate((a: HTMLAudioElement) => a.play().then(() => a.readyState));
  expect(await seconds()).toBeGreaterThan(1);
  await page.screenshot({ path: 'screenshots/speaking.png', fullPage: true });
  await box.fill('熱いから、ふうふうして。');
  await page.getByRole('button', { name: 'Check my answer' }).click();
  await expect(page.getByRole('heading', { name: 'Natural and correct' })).toBeVisible();
  expect(asked[0].answer).toBe('熱いから、ふうふうして。');
  await page.getByText(/^More: /).click();
  await expect(page.getByLabel('Your recording')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Hear it' }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByLabel('Your recording')).toHaveCount(0);
  expect(await stored(page, 'attempts')).toMatchObject([{ heard: '熱いから、ふうふして。', answer: '熱いから、ふうふうして。' }]);
});

test('a failed transcription keeps the recording, and typing still works', async ({ page }) => {
  let fail = true;
  await page.route('**/api/transcribe', (route) => (fail ? route.fulfill({ status: 502, json: { error: 'No answer.' } }) : route.fulfill({ json: { text: 'あつい' } })));
  await page.goto('/');
  await speak(page, 'Speak your answer');
  await expect(page.getByRole('alert')).toContainText('No answer.');
  await expect(page.getByLabel('Your recording')).toBeVisible();
  await page.getByLabel('Your answer').fill('ふうふう');
  await expect(page.getByRole('button', { name: 'Check my answer' })).toBeEnabled();
  fail = false;
  await page.getByRole('button', { name: 'Try the same recording' }).click();
  await expect(page.getByLabel('Is this what you said?')).toHaveValue('あつい');
});

test('a blocked microphone is explained, and leaving mid-recording turns it off', async ({ page }) => {
  await watchMicrophone(page);
  await page.goto('/');
  await tab(page, 'Settings');
  await page.getByRole('button', { name: 'Start the test' }).click();
  await page.getByRole('button', { name: 'Record' }).click();
  await expect(page.getByRole('button', { name: /Listening/ })).toBeVisible();
  expect(await openMics(page)).toBe(1);
  await tab(page, 'Phrases');
  await expect.poll(() => openMics(page)).toBe(0);
  await tab(page, 'Practice');
  await page.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError')); });
  await page.getByRole('button', { name: 'Speak your answer' }).click();
  await expect(page.getByRole('alert')).toContainText('microphone is blocked');
  await expect(page.getByRole('button', { name: 'Speak your answer' })).toBeEnabled();
});

test('speech test: records, resumes after a reload, and reports what was corrected', async ({ page }) => {
  let text = 'くつしたをぬいで';
  await page.route('**/api/transcribe', (route) => route.fulfill({ json: { text } }));
  await page.goto('/');
  await tab(page, 'Settings');
  await page.getByRole('button', { name: 'Start the test' }).click();
  await expect(page.getByText('1 of 40')).toBeVisible();
  await speak(page, 'Record');
  await expect(page.getByText('2 of 40 · the mistake is deliberate')).toBeVisible();
  text = 'おもちゃをかして'; // quietly fixed: かすて was read
  await speak(page, 'Record');
  await expect(page.getByText('3 of 40')).toBeVisible();
  await expect(page.getByText('おもちゃをかして')).toHaveCount(0); // seeing it would sway what gets recorded again
  await page.screenshot({ path: 'screenshots/speech-test.png', fullPage: true });
  expect(await page.evaluate(async () => (await (await caches.open('speech-test-2')).keys()).length)).toBe(2);
  await page.reload();
  await tab(page, 'Settings');
  await expect(page.getByRole('button', { name: 'Carry on (2 of 40)' })).toBeVisible();

  // Fill in the rest: one more needs a person to decide.
  await page.evaluate(() => {
    const results = JSON.parse(localStorage.getItem('speechTest2')!);
    for (let pair = 0; pair < 20; pair++) for (const kind of ['o', 'x']) results[`${pair}${kind}`] ??= { transcript: 't', heard: kind === 'o' ? 'right' : 'wrong' };
    results['5x'] = { transcript: 'ごはんたべ', heard: 'unclear' };
    localStorage.setItem('speechTest2', JSON.stringify(results));
  });
  await page.reload();
  await tab(page, 'Settings');
  await page.getByRole('button', { name: 'See the result' }).click();
  await expect(page.getByText('18 of 19 mistakes came through')).toBeVisible();
  await page.getByRole('button', { name: 'It hid my mistake' }).click();
  await expect(page.getByText('18 of 20 mistakes came through')).toBeVisible();
  await expect(page.getByText('2 were quietly corrected.')).toBeVisible();
  await expect(page.getByText('good enough to grade from speech')).toBeVisible();
});

test('a mishearing noticed after grading can be fixed and graded again', async ({ page }) => {
  await page.route('**/api/transcribe', (route) => route.fulfill({ json: { text: 'あけるから' } }));
  const asked: Record<string, unknown>[] = [];
  await page.route('**/api/grade', (route) => {
    asked.push(route.request().postDataJSON());
    return route.fulfill({ json: asked.length === 1 ? grade({ conveys_intent: false }) : grade() });
  });
  await page.goto('/');
  await speak(page, 'Speak your answer');
  await page.getByRole('button', { name: 'Check my answer' }).click();
  await expect(page.getByRole('heading', { name: 'Not quite' })).toBeVisible();
  await page.getByRole('button', { name: 'It misheard me, fix the text' }).click();
  const box = page.getByLabel('Is this what you said?');
  await expect(box).toBeFocused();
  await expect(box).toHaveValue('あけるから');
  await expect(page.getByLabel('Your recording')).toBeVisible();
  await box.fill('あついから');
  await page.getByRole('button', { name: 'Check my answer' }).click();
  await expect(page.getByRole('heading', { name: 'Natural and correct' })).toBeVisible();
  await page.screenshot({ path: 'screenshots/misheard.png', fullPage: true });
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByText('4 left')).toBeVisible();
  expect(asked.map((a) => [a.answer, a.spoken])).toEqual([['あけるから', true], ['あついから', true]]);
  expect(await stored(page, 'attempts')).toMatchObject([{ heard: 'あけるから', answer: 'あついから', rating: 'good', disputed: false }]);
});

test("something I couldn't say: noted offline, looked up later, then corrected by family", async ({ page }) => {
  const asked: Record<string, string>[] = [];
  const option = (i: number) => ({ kanji: `砂場が閉まってる${i}`, reading: `すなばがしまってる${i}`, romaji: 'sunaba', register: 'casual', nuance: 'Plain.' });
  await page.route('**/api/learn', (route) => { asked.push(route.request().postDataJSON()); return route.fulfill({ json: { model: 'claude-test', result: { task: 'translate', response: { options: [0, 1, 2].map(option) } } } }); });
  await page.addInitScript(() => { Object.defineProperty(navigator, 'share', { value: (d: ShareData) => { (window as unknown as { shared: string }).shared = d.text!; return Promise.resolve(); } }); });
  await page.goto('/?note');
  await page.getByLabel('What do you want to say?').fill('The 砂場 is closed today');
  await page.getByLabel(/Situation/).fill('at the park');
  await page.getByRole('button', { name: 'Save for later' }).click();
  const list = page.getByRole('region', { name: "Things I couldn't say" });
  await expect(list).toBeVisible();
  await page.reload();
  await expect(list).toContainText('The 砂場 is closed today');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'screenshots/notes.png', fullPage: true });
  await tab(page, 'Phrases');
  await expect(page.getByText('60 phrases')).toBeVisible(); // a note is not a phrase yet
  await tab(page, 'Practice');
  await expect(page.getByText('5 left')).toBeVisible();
  expect((await stored(page, 'schedules'))).toHaveLength(60);

  await tab(page, 'Translate');
  await page.getByRole('button', { name: 'Find the Japanese' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).first().click();
  await expect(page.getByRole('button', { name: 'Saved!' })).toBeVisible();
  await expect(list).toHaveCount(0);
  expect(asked).toMatchObject([{ task: 'translate', phrase: 'The 砂場 is closed today' }]);
  expect(asked[0].context).toContain('at the park');
  await page.getByRole('button', { name: 'Save', exact: true }).first().click(); // a second option is a card of its own
  await tab(page, 'Phrases');
  await expect(page.getByText('62 phrases')).toBeVisible();
  expect((await stored(page, 'schedules'))).toHaveLength(62);

  await page.getByRole('button', { name: 'Ask someone to check 15' }).click();
  expect(await page.evaluate(() => (window as unknown as { shared: string }).shared)).toContain('1. 砂場が閉まってる');
  await page.getByLabel('Search phrases').fill('砂場が閉まってる0');
  await page.getByRole('listitem').getByText('The 砂場 is closed today').click();
  await page.getByText('Change the Japanese').click();
  await page.getByRole('textbox', { name: 'Japanese', exact: true }).fill('砂場が閉まってる0ね');
  await page.getByLabel('In kana').fill('すなばがしまってるね');
  await page.getByRole('button', { name: 'Save the change' }).click();
  await expect(page.getByText('Edited by you')).toBeVisible();
  expect((await stored(page, 'items')).filter((i) => i.source === 'me')).toMatchObject([{ kanji: '砂場が閉まってる0ね', romaji: 'sunabagashimatterune', verified_by: null, source_model: null }]);
});

test('a form chosen by hand is taught, needs its form, and says so when a natural answer avoids it', async ({ page }) => {
  const asked: Record<string, string>[] = [];
  let used = false;
  await page.route('**/api/grade', (route) => { asked.push(route.request().postDataJSON()); return route.fulfill({ json: grade({ uses_required_form: used }) }); });
  await page.goto('/');
  await tab(page, 'Study');
  await page.getByRole('button', { name: 'Grammar', exact: true }).click();
  await expect(page.getByText('〜たら', { exact: true })).toBeHidden(); // not a wall of grammar
  await page.getByText(/^All forms: 0 of 26/).click();
  await page.getByText('〜たら', { exact: true }).click();
  await page.getByRole('button', { name: 'Learn this one' }).click();

  await expect(page.locator('.review-card__prompt')).toHaveText("Tell me when you're done.");
  await page.getByLabel('Your answer').fill('終わってからね');
  await page.getByRole('button', { name: 'Check my answer' }).click();
  await expect(page.getByRole('heading', { name: 'Now try it with 〜たら' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Again', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.screenshot({ path: 'screenshots/drill.png', fullPage: true });
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByText('What does it mean?')).toBeVisible(); // so it is taught
  await page.getByRole('button', { name: "Let's wash our hands after the snack." }).click();
  await expect(page.getByText("It means: Once you've washed your hands")).toBeVisible();
  expect(asked.map((a) => a.form)).toEqual(['〜たら']);
  used = true;
  await page.reload(); // left in the middle: nothing half added
  expect((await stored(page, 'items')).filter((i) => i.pattern)).toHaveLength(0);
  await expect(page.locator('.review-session').getByText('5 left')).toBeVisible();
});

test('role-play: talk without corrections, survive a failed reply and a tab change, then review and keep a card', async ({ page }) => {
  const asked: { task: string; scene: string; turns: { who: string; text: string }[] }[] = [];
  let fail = true;
  await page.route('**/api/roleplay', (route) => {
    const body = route.request().postDataJSON();
    asked.push(body);
    if (body.task === 'review') {
      const issue = { original: 'ふーふーするて', replacement: 'ふーふーして', explanation: 'する becomes して.', kind: 'error', severity: 'minor' };
      const improved = { kanji: 'ふーふーして食べよう', reading: 'ふーふーしてたべよう', romaji: 'fuufuu shite tabeyou' };
      return route.fulfill({ json: { model: 'claude-test', went_well: 'You offered a choice.', next_time: 'Practise the te form.', turns: [{ english: "Let's blow on it and eat", issues: [issue], improved }, { english: 'Well done!', issues: [], improved: { kanji: '上手！', reading: 'じょうず！', romaji: 'jouzu!' } }] } });
    }
    if (fail) { fail = false; return route.fulfill({ status: 502, json: { error: 'No answer.' } }); }
    return route.fulfill({ json: { japanese: 'ふーふー！', reading: 'ふーふー！', english: 'Blow, blow!', over: asked.filter((a) => a.task === 'reply').length > 2 } });
  });
  await page.goto('/');
  await tab(page, 'Study');
  await page.getByRole('button', { name: 'Start: Dinner time' }).click();
  await expect(page.getByText('やだ！いらない！').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Finish and review' })).toHaveCount(0);
  const box = page.getByRole('textbox', { name: 'Your answer' });
  await box.fill('ふーふーするて食べよう');
  await page.getByRole('button', { name: 'Say it' }).click();
  await expect(page.getByRole('alert')).toContainText('No answer.');
  await expect(box).toHaveValue('ふーふーするて食べよう');
  await page.getByRole('button', { name: 'Say it' }).click();
  await expect(page.getByText('ふーふー！').first()).toBeVisible();
  await expect(box).toHaveValue('');
  await expect(page.getByText('する becomes して.')).toHaveCount(0); // no correction mid-conversation
  await tab(page, 'Translate');
  await tab(page, 'Study');
  await box.fill('じょうず！');
  await page.getByRole('button', { name: 'Say it' }).click();
  await expect(page.getByText("That's a good place to stop.")).toBeVisible();
  await page.screenshot({ path: 'screenshots/roleplay.png', fullPage: true });
  await page.getByRole('button', { name: 'Finish and review' }).click();
  await expect(page.getByText('You offered a choice.')).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'ふーふーするて食べよう' }).getByText('する becomes して.')).toBeVisible();
  await page.getByRole('button', { name: 'Save as a card' }).first().click();
  await expect(page.getByRole('button', { name: 'Saved!' })).toBeVisible();
  await page.screenshot({ path: 'screenshots/roleplay-review.png', fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(asked.at(-1)!.turns.map((t) => t.who)).toEqual(['them', 'me', 'them', 'me']); // ends on the learner's own line
  expect((await stored(page, 'items')).filter((i) => String(i.context).startsWith('Dinner time. They said: '))).toMatchObject([{ kanji: 'ふーふーして食べよう', source: 'ai', source_model: 'claude-test', audience: 'child' }]);
  expect(await stored(page, 'schedules')).toHaveLength(61);
});

test('kanji: skip known ones, meet a new one, change its story, answer it, and leave speaking practice alone', async ({ page }) => {
  await page.goto('/');
  await tab(page, 'Study');
  await page.getByRole('button', { name: 'Kanji', exact: true }).click();
  await page.getByRole('button', { name: '子', exact: true }).click();
  await page.getByRole('button', { name: '食', exact: true }).click();
  await page.screenshot({ path: 'screenshots/kanji.png' });
  await page.getByRole('button', { name: 'I know these 2' }).click();
  await expect(page.getByText(/^Kanji: 2 of/)).toBeVisible();
  const glyph = page.locator('.kanji-card__glyph');
  await expect(page.getByText('5 to meet')).toBeVisible();
  const first = await glyph.textContent();
  await page.screenshot({ path: 'screenshots/kanji-lesson.png' });
  await page.getByRole('button', { name: /^Change the/ }).click();
  await page.getByRole('textbox', { name: 'Story' }).fill('My own picture');
  await page.getByRole('button', { name: 'Save my version' }).click();
  await expect(page.getByText('My own picture')).toBeVisible();
  await page.getByRole('button', { name: 'Got it, ask me' }).click();
  await expect(glyph).not.toHaveText(first!);
  for (let i = 4; i > 0; i--) {
    await expect(page.getByText(`${i} to meet`)).toBeVisible();
    await page.getByRole('button', { name: 'Got it, ask me' }).click();
  }
  await expect(page.locator('.kanji-card').getByText('5 left')).toBeVisible();
  await expect(page.locator('.kanji-card h2')).toHaveCount(0); // the answer is hidden
  while (await glyph.textContent() !== first) {
    const shown = await glyph.textContent();
    await page.getByRole('button', { name: "I don't know" }).click();
    await expect(page.getByText('You did not know it.')).toBeVisible();
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(glyph).not.toHaveText(shown!);
  }
  // The meaning is typed. A slip gets one more try, and a right answer moves on by itself.
  const card = (await stored(page, 'items')).find((i) => i.kind && i.kanji === first)!;
  const [name, said] = [card.prompt, card.reading].map((x) => String(x).split(/[,、]/)[0]);
  const meaning = page.getByRole('textbox', { name: 'What does this kanji mean?' });
  await expect(meaning).toBeFocused();
  await page.getByRole('textbox', { name: 'Any one of its readings' }).fill(said);
  await meaning.fill(`${name}x`);
  await meaning.press('Enter');
  await expect(page.getByText('Close. Is there a typing slip in the meaning?')).toBeVisible();
  expect((await stored(page, 'attempts')).filter((a) => a.item_id === `kanji-${first}`)).toHaveLength(0);
  await page.screenshot({ path: 'screenshots/kanji-quiz.png' });
  await meaning.fill(name);
  await meaning.press('Enter');
  await expect(glyph).not.toHaveText(first!);
  const strip = page.locator('.last-answer');
  await expect(strip).toContainText(`✓ ${first} ${name}`);
  // Back: the grade can be changed, and changed again, without a second review of the card.
  const schedule = async () => (await stored(page, 'schedules')).find((s) => s.id === `kanji-${first}`)!;
  const good = await schedule();
  await strip.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByText('My own picture')).toBeVisible();
  await page.getByRole('button', { name: 'Mark it wrong instead' }).click();
  await expect(strip).toContainText('✗');
  expect((await schedule()).stability).toBeLessThan(good.stability as number);
  await strip.getByRole('button', { name: 'Back' }).click();
  await page.screenshot({ path: 'screenshots/kanji-back.png' });
  await page.getByRole('button', { name: 'I was right, mark it right' }).click();
  await expect(strip).toContainText('✓');
  expect(await schedule()).toEqual({ ...good, reviews: 3 });
  expect((await stored(page, 'attempts')).filter((a) => a.item_id === `kanji-${first}`).map((a) => a.scheduled).sort()).toEqual([false, false, true]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  // Those missed above come round once more, last, as practice that cannot be graded again.
  const again = page.locator('.kanji-card').getByText('Second try');
  while (await page.locator('.kind--word').count() === 0) {
    const shown = await glyph.textContent();
    const second = await again.count();
    await page.getByRole('button', { name: "I don't know" }).click();
    await expect(page.getByRole('button', { name: 'I was right, mark it right' })).toHaveCount(second ? 0 : 1);
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(glyph).not.toHaveText(shown!);
  }
  // A word: its meaning and its reading. Enter goes to the box still empty.
  await expect(page.locator('.kind--word strong')).toHaveText('Vocabulary');
  const word = await glyph.textContent();
  const { reading, prompt } = (await stored(page, 'items')).find((i) => i.kind === 'word' && i.kanji === word) as { reading: string; prompt: string };
  await page.getByRole('textbox', { name: 'What does this word mean?' }).fill(prompt);
  await page.keyboard.press('Enter');
  const box = page.getByRole('textbox', { name: 'How do you say it?' });
  await expect(box).toBeFocused();
  await box.pressSequentially('sakana');
  await expect(box).toHaveValue('さかな');
  await page.getByRole('button', { name: 'Check', exact: true }).click();
  await expect(page.getByText('Wrong reading. You typed:')).toBeVisible();
  await expect(page.locator('.reference__japanese')).toContainText(reading);
  await page.screenshot({ path: 'screenshots/kanji-word.png', fullPage: true });
  await page.getByRole('button', { name: 'Next' }).click();
  await expect.poll(async () => (await stored(page, 'attempts')).find((a) => a.answer === `${prompt} / さかな`)).toMatchObject({ suggested: 'again', rating: 'again', disputed: false });
  await page.getByText('How this works, sources and licences').click();
  await expect(page.getByRole('link', { name: 'KanjiVG' })).toBeVisible();

  await tab(page, 'Practice');
  await expect(page.locator('.review-session').getByText('5 left')).toBeVisible(); // still five phrases
  await tab(page, 'Phrases');
  await expect(page.getByText('60 phrases')).toBeVisible();
  expect((await stored(page, 'items')).filter((i) => i.kind)).toHaveLength(7);
});

test('today\'s grammar: try it, understand it, build it, say it, and it becomes review', async ({ page }) => {
  await page.route('**/api/grade', (route) => route.fulfill({ json: grade({ uses_required_form: true }) }));
  await withLessons(page);
  await expect(page.locator('.review-card__prompt')).toHaveText("Don't run inside the shop.");
  await expect(page.getByText('Use 〜ないで')).toBeVisible();
  await page.screenshot({ path: 'screenshots/grammar-try.png', fullPage: true });
  await page.getByRole('button', { name: 'I don\'t know this one yet, teach me' }).click();
  await expect(page.getByText('ごはん投げないでね。', { exact: true })).toBeVisible();
  await expect(page.getByText('Plain negative')).toHaveCount(0); // the rule waits until the guess
  await page.getByRole('button', { name: "Don't throw your food." }).click();
  await expect(page.getByText('Yes, that is it.')).toBeVisible();
  await page.screenshot({ path: 'screenshots/grammar-guess.png', fullPage: true });
  await page.getByRole('button', { name: 'See how it works' }).click();
  await expect(page.getByText('Plain negative: 投げる → 投げない')).toBeVisible();
  await page.screenshot({ path: 'screenshots/grammar-rule.png', fullPage: true });
  await page.getByRole('button', { name: 'Let me build it' }).click();

  const box = page.getByLabel('Your answer');
  await expect(page.getByText('3 left')).toBeVisible();
  await box.pressSequentially('sawarunaide'); // wrong on purpose
  await box.press('Enter');
  await expect(page.getByText('You: さわるないで')).toBeFocused();
  await expect(page.locator('.lesson .reference__japanese')).toHaveText('触らないで');
  await page.screenshot({ path: 'screenshots/grammar-build.png', fullPage: true });
  await page.getByRole('button', { name: 'Next' }).click();
  for (const [text, typed] of [['開ける', '開けないで'], ['押す', 'おさないでね'], ['触る', 'さわらないで']]) { // the miss comes back
    await expect(page.locator('.build strong')).toHaveText(text);
    await box.fill(typed);
    await page.getByRole('button', { name: 'Check', exact: true }).click();
    await expect(page.getByText('Yes!')).toBeVisible();
    await page.getByRole('button', { name: 'Next' }).click();
  }
  await expect(page.locator('.review-card__prompt')).toHaveText("Don't put your hand in there.");
  await box.fill('そこに手を入れないでね');
  await page.getByRole('button', { name: 'Check my answer' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.locator('.review-card__prompt')).toHaveText("Don't run inside the shop."); // tried before, now for real
  await expect(page.locator('.review-session').getByText('4 left')).toBeVisible();
  const drills = (await stored(page, 'schedules')).filter((s) => String(s.id).startsWith('pattern'));
  expect(drills).toHaveLength(4);
  expect(drills.filter((s) => new Date(String(s.due_date)) > new Date())).toHaveLength(3); // one said just now, two for later

  await tab(page, 'Study');
  await page.getByRole('button', { name: 'Grammar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Enough for today' })).toBeVisible();
  await expect(page.getByText('0 of 4 sentences remembered on a later day')).toBeVisible();
  await page.screenshot({ path: 'screenshots/grammar-path.png', fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('forms already known are skipped, another is offered each time, and any day can go without', async ({ page }) => {
  await page.route('**/api/grade', (route) => route.fulfill({ json: grade({ uses_required_form: true }) }));
  await withLessons(page);
  for (const prompt of ["Don't run inside the shop.", 'You can take your shoes off here.']) {
    await expect(page.locator('.review-card__prompt')).toHaveText(prompt);
    await page.getByLabel('Your answer').fill('はい');
    await page.getByRole('button', { name: 'Check my answer' }).click();
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByRole('heading', { name: 'You know' })).toBeFocused();
    if (prompt.startsWith("Don't")) await page.getByRole('button', { name: 'Yes, this one' }).click();
  }
  await page.screenshot({ path: 'screenshots/grammar-another.png' });
  await page.getByRole('button', { name: 'No more grammar today' }).click();
  await expect(page.locator('.review-card__prompt')).toHaveText("It's hot, so blow on it."); // straight to the cards
  expect((await stored(page, 'schedules')).filter((s) => String(s.id).startsWith('pattern'))).toMatchObject([{ reviews: 1, stability: 30 }, { reviews: 1, stability: 30 }]);

  await page.evaluate(() => { indexedDB.deleteDatabase('japanese'); localStorage.clear(); });
  await page.reload();
  await page.getByRole('button', { name: 'Not today' }).click();
  await expect(page.locator('.review-session').getByText('5 left')).toBeVisible();
  await page.reload();
  await expect(page.locator('.review-session').getByText('5 left')).toBeVisible();
});

test('a form can be marked as known without trying it, in Practice and in Study', async ({ page }) => {
  await withLessons(page);
  await expect(page.locator('.review-card__prompt')).toHaveText("Don't run inside the shop.");
  // In Study the next one takes its place, and Practice does not open with the old one.
  await tab(page, 'Study');
  await page.getByRole('button', { name: 'Grammar', exact: true }).click();
  await expect(page.locator('.form-name')).toHaveText('〜ないで');
  await page.getByRole('button', { name: 'I know this, show me another' }).click();
  await expect(page.locator('.form-name')).toHaveText('〜てもいい');
  await page.screenshot({ path: 'screenshots/grammar-next.png', fullPage: true });
  await tab(page, 'Practice');
  await expect(page.locator('.review-card__prompt')).toHaveText('You can take your shoes off here.');
  await page.getByRole('button', { name: 'I know this already' }).click();
  await expect(page.getByRole('heading', { name: 'You know 〜てもいい' })).toBeVisible();
  await page.getByRole('button', { name: 'I know that one too' }).click();
  await expect(page.getByRole('heading', { name: 'You know 〜ちゃだめ' })).toBeVisible();
  await page.getByRole('button', { name: 'Yes, this one' }).click(); // a tone set, which has no try first
  await expect(page.locator('.lesson h2')).toBeVisible();
  expect((await stored(page, 'schedules')).filter((s) => String(s.id).startsWith('pattern'))).toHaveLength(3);
  expect(await stored(page, 'attempts')).toHaveLength(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('a hint, then a sentence to say for real, and the next day it can be practised again', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-22T09:00:00') });
  await noLesson(page);
  await page.route('**/api/grade', (route) => route.fulfill({ json: grade() }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Give me a hint' }).click();
  await expect(page.getByText('It starts with あつい…')).toBeFocused();
  for (let i = 0; i < 5; i++) {
    await page.getByLabel('Your answer').fill('はい');
    await page.getByRole('button', { name: 'Check my answer' }).click();
    await expect(page.getByRole('button', { name: i ? 'Good' : 'Hard', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: 'Good', exact: true })).toHaveCount(i ? 1 : 0);
    await page.getByRole('button', { name: 'Next' }).click();
  }
  const attempts = await stored(page, 'attempts');
  expect(attempts.filter((a) => a.rating === 'hard')).toMatchObject([{ suggested: 'hard', disputed: false }]);
  const today = page.getByRole('region', { name: 'Say this today' });
  await expect(today.getByText('Unverified')).toBeVisible();
  const sentence = await today.locator('p').nth(2).textContent();
  await expect(page.getByRole('button', { name: /^A short talk: / })).toBeVisible();
  await page.screenshot({ path: 'screenshots/done.png', fullPage: true });

  await page.clock.setFixedTime(new Date('2026-12-23T07:00:00'));
  await page.reload();
  await page.getByRole('button', { name: 'Not today' }).click();
  const asked = page.getByRole('region', { name: "Yesterday's sentence" });
  await expect(asked).toContainText(sentence!);
  await page.screenshot({ path: 'screenshots/did-you-say-it.png', fullPage: true });
  const before = Number((await page.locator('.review-counter').textContent())!.split(' ')[0]);
  await asked.getByRole('button', { name: 'It went wrong' }).click();
  await expect(asked).toHaveCount(0);
  await expect(page.locator('.review-counter')).toContainText(`${before + 1} left`);
});

test('role-play: heard before it is read, and the second time starts from the corrections', async ({ page }) => {
  await page.route('**/api/roleplay', (route) => {
    if (route.request().postDataJSON().task === 'reply') return route.fulfill({ json: { japanese: 'ふーふー！', reading: 'ふーふー！', english: 'Blow!', over: false } });
    const issue = { original: 'ふーふーするて', replacement: 'ふーふーして', explanation: 'する becomes して.', kind: 'error', severity: 'minor' };
    return route.fulfill({ json: { model: 'claude-test', went_well: 'Good.', next_time: 'More.', turns: [{ english: 'Blow on it', issues: [issue], improved: { kanji: 'ふーふーして', reading: 'ふーふーして', romaji: 'fuufuu shite' } }] } });
  });
  await page.addInitScript(() => sessionStorage.setItem('voice', '1'));
  await page.goto('/');
  await tab(page, 'Study');
  await page.getByRole('button', { name: 'Start: Dinner time' }).click();
  expect(await spoken(page)).toEqual(['やだ！いらない！']);
  await expect(page.getByText('やだ！いらない！').first()).toHaveCount(0);
  await page.screenshot({ path: 'screenshots/roleplay-listen.png', fullPage: true });
  await page.getByRole('button', { name: 'Show the words' }).click();
  await expect(page.getByText('やだ！いらない！').first()).toBeVisible();
  await page.getByRole('textbox', { name: 'Your answer' }).fill('ふーふーするて');
  await page.getByRole('button', { name: 'Say it' }).click();
  await expect(page.getByRole('button', { name: 'Hear it again' })).toHaveCount(1);
  expect(await spoken(page)).toEqual(['やだ！いらない！', 'ふーふー！']);
  await page.getByRole('button', { name: 'Finish and review' }).click();
  await expect(page.getByText('ふーふー！').first()).toBeVisible();
  await page.getByRole('button', { name: 'Try this scene again' }).click();
  await expect(page.locator('.roleplay .reference')).toContainText('ふーふーするて → ふーふーして');
});

test('getting ready for something: pick up to three checked sentences and learn them', async ({ page }) => {
  let asked: Record<string, string> = {};
  const line = (n: number) => ({ english: `Sentence ${n}`, moment: 'at the desk', kanji: `予約${n}です`, reading: 'よやくです', romaji: 'yoyaku desu', note: 'Polite.' });
  await page.route('**/api/situation', (route) => { asked = route.request().postDataJSON(); return route.fulfill({ json: { model: 'claude-test', sentences: [1, 2, 3, 4].map(line) } }); });
  await page.goto('/');
  await tab(page, 'Translate');
  await page.getByText('Get ready for something coming up').click();
  await page.getByLabel('What is coming up?').fill('the dentist');
  await page.getByRole('button', { name: 'Find useful sentences' }).click();
  for (const n of [1, 3, 4]) await page.getByRole('checkbox', { name: `Sentence ${n}` }).check();
  await expect(page.getByRole('checkbox', { name: 'Sentence 2' })).toBeDisabled();
  await page.screenshot({ path: 'screenshots/situation.png', fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Learn 3' }).evaluate(async (b: HTMLButtonElement) => { b.click(); await Promise.resolve(); b.click(); }); // an impatient double tap
  await expect(page.getByText('Saved. They join your practice')).toBeVisible();
  expect(asked).toEqual({ about: 'the dentist', audience: 'stranger' });
  expect((await stored(page, 'items')).filter((i) => i.source === 'ai')).toHaveLength(3);
  await page.reload();
  await expect(page.locator('.review-card__prompt')).toHaveText('Sentence 4'); // the newest, ahead of the starter set
  await expect(page.getByText('the dentist: at the desk')).toBeVisible();
});

test('work done on another device arrives by itself, and never under the learner\'s hands', async ({ page }) => {
  let records: { key: string; record: unknown }[] = [];
  const since: (string | null)[] = [];
  const sent: Record<string, unknown[]>[] = [];
  await page.route('**/api/backup**', (route) => {
    if (route.request().method() === 'POST') { sent.push(route.request().postDataJSON()); return route.fulfill({ json: { ok: true } }); }
    since.push(new URL(route.request().url()).searchParams.get('since'));
    return route.fulfill({ json: { records, next: null, at: '2026-12-23T08:00:00.000Z' } });
  });
  await page.goto('/');
  await expect(page.locator('.review-card__prompt')).toHaveText("It's hot, so blow on it.");
  await expect.poll(() => since.length).toBeGreaterThan(0);
  const back = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  // The laptop has already done the first card, and the phone was only looked at.
  const answered = (await stored(page, 'schedules')).find((s) => s.id === 'starter-c-hot')!;
  const done = (id: string) => [{ key: `schedules/${id}`, record: { ...answered, id, item_id: id, stability: 5, difficulty: 5, reviews: 1, last_review: new Date().toISOString(), due_date: new Date(Date.now() + 5 * 864e5).toISOString() } }, { key: `attempts/a-${id}`, record: { id: `a-${id}`, schedule_id: id, item_id: id, at: new Date().toISOString(), answer: 'x', heard: null, grade: null, suggested: null, rating: 'good', disputed: false, scheduled: true, was_new: true } }];
  records = done('starter-c-hot');
  await back();
  await expect(page.locator('.review-card__prompt')).toHaveText('How old is your child?');
  await expect(page.locator('.review-counter')).toHaveText('4 left');
  expect(since.at(-1)).toBe('2026-12-23T07:55:00.000Z');
  // This time an answer is half typed.
  await page.getByLabel('Your answer').click();
  await page.getByLabel('Your answer').fill('おこさん');
  records = done('starter-s-age');
  await back();
  await expect.poll(async () => (await stored(page, 'attempts')).length).toBe(2);
  await expect(page.getByLabel('Your answer')).toHaveValue('おこさん');
  // An answer given here goes up by itself, with nothing else.
  sent.length = 0;
  await page.evaluate(() => localStorage.setItem('lastOnlineBackup', new Date().toISOString()));
  await page.getByRole('button', { name: /show me/ }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).toMatchObject({ items: [], attempts: [{ item_id: 'starter-s-age', scheduled: false }] });
});

test('a lesson can be put off at any step, and a failed try is not asked again as if it were new', async ({ page }) => {
  await page.route('**/api/grade', (route) => route.fulfill({ json: grade({ conveys_intent: false }) }));
  await withLessons(page);
  await page.getByLabel('Your answer').fill('はしる');
  await page.getByRole('button', { name: 'Check my answer' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByText('What does it mean?')).toBeVisible();
  await page.reload(); // the phone closed the app
  await expect(page.getByText('What does it mean?')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Not today' })).toBeVisible();
  await page.getByRole('button', { name: "Don't throw your food." }).click();
  await page.getByRole('button', { name: 'See how it works' }).click();
  await expect(page.getByRole('heading', { name: '〜ないで' })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Not today' })).toBeVisible();
  await page.getByRole('button', { name: 'Let me build it' }).click();
  for (let i = 0; i < 6; i++) { // every word missed, so each comes back once
    await expect(page.getByRole('button', { name: 'Not today' })).toBeVisible();
    await page.getByRole('button', { name: 'Show me' }).click();
    await page.getByRole('button', { name: 'Next' }).click();
  }
  await expect(page.locator('.review-card__prompt')).toHaveText("Don't put your hand in there.");
  await page.getByRole('button', { name: 'Not today' }).click();
  await expect(page.locator('.review-session').getByText('5 left')).toBeVisible();
  expect((await stored(page, 'items')).filter((i) => i.pattern)).toHaveLength(0);
});

test('a lesson in the middle of a session keeps the second tries, and its own miss comes back too', async ({ page }) => {
  await page.goto('/');
  for (let i = 0; i < 2; i++) {
    await page.getByRole('button', { name: /show me/ }).click();
    await page.getByRole('button', { name: 'Next' }).click();
  }
  await expect(page.locator('.review-counter')).toHaveText('5 left'); // three, and two second tries
  await tab(page, 'Study');
  await page.getByRole('button', { name: 'Grammar', exact: true }).click();
  await page.getByRole('button', { name: /^(Start|Do it now anyway)$/ }).click();
  await page.getByRole('button', { name: /teach me/ }).click();
  await page.getByRole('button', { name: "Don't throw your food." }).click();
  await page.getByRole('button', { name: 'See how it works' }).click();
  await page.getByRole('button', { name: 'Let me build it' }).click();
  for (let i = 0; i < 6; i++) {
    await page.getByRole('button', { name: 'Show me' }).click();
    await page.getByRole('button', { name: 'Next' }).click();
  }
  await page.getByRole('button', { name: /show me/ }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.locator('.review-counter')).toHaveText('5 left'); // two new ones still fit today, and three second tries
  for (let i = 0; i < 2; i++) {
    await page.getByRole('button', { name: /show me/ }).click();
    await page.getByRole('button', { name: 'Good', exact: true }).click();
    await page.getByRole('button', { name: 'Next' }).click();
  }
  await expect(page.getByText('Second try')).toBeVisible();
  await expect(page.locator('.review-counter')).toContainText('3 left');
});

test('a lesson done again: a miss counts as a miss, and "Not today" works on the first tap', async ({ page }) => {
  const teachAgain = async () => {
    await tab(page, 'Study');
    await page.getByRole('button', { name: 'Grammar', exact: true }).click();
    if (await page.getByText('〜たら', { exact: true }).isHidden()) await page.getByText(/^All forms/).click();
    await page.getByText('〜ないで', { exact: true }).last().click();
    await page.getByRole('button', { name: 'Do the lesson again' }).click();
    await page.locator('.choices button').first().click();
    await page.getByRole('button', { name: 'See how it works' }).click();
    await page.getByRole('button', { name: 'Let me build it' }).click();
    for (let i = 0; i < 6; i++) {
      await page.getByRole('button', { name: 'Show me' }).click();
      await page.getByRole('button', { name: 'Next' }).click();
    }
  };
  await withLessons(page);
  // The day's own form, started from Study.
  await tab(page, 'Study');
  await page.getByRole('button', { name: 'Grammar', exact: true }).click();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: 'Not today' }).click();
  await expect(page.locator('.review-session').getByText('5 left')).toBeVisible();

  // Learned long ago, and not due for weeks.
  await page.evaluate(() => new Promise<void>((resolve) => {
    const day = 864e5;
    const open = indexedDB.open('japanese');
    open.onsuccess = () => {
      const tx = open.result.transaction(['items', 'schedules'], 'readwrite');
      const all = tx.objectStore('items').getAll();
      all.onsuccess = () => {
        for (let n = 1; n <= 4; n++) {
          const id = `pattern-naide-${n}`;
          tx.objectStore('items').put({ ...all.result[0], id, pattern: 'naide', prompt: `Old ${n}`, created_at: new Date(Date.now() - 60 * day).toISOString() });
          tx.objectStore('schedules').put({ id, item_id: id, direction: 'production', created_at: new Date(Date.now() - 60 * day).toISOString(), stability: 40, difficulty: 5, reviews: 4, last_review: new Date(Date.now() - 5 * day).toISOString(), due_date: new Date(Date.now() + 35 * day).toISOString() });
        }
      };
      tx.oncomplete = () => { open.result.close(); resolve(); };
    };
  }));
  await page.reload();
  await teachAgain();
  await page.getByRole('button', { name: /show me/ }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  const said = async () => (await stored(page, 'schedules')).filter((s) => String(s.id).startsWith('pattern-naide') && s.reviews !== 4);
  await expect.poll(async () => (await said()).length).toBe(1);
  const [missed] = await said();
  expect(missed).toMatchObject({ reviews: 5 });
  expect(Number(missed.stability)).toBeLessThan(10);
  expect(await stored(page, 'attempts')).toMatchObject([{ rating: 'again', scheduled: true, was_new: false }]);
});

test('a voice list that arrives late does not take away words already shown', async ({ page }) => {
  await page.goto('/');
  await tab(page, 'Study');
  await page.getByRole('button', { name: 'Start: Dinner time' }).click();
  await expect(page.getByText('やだ！いらない！').first()).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem('voice', '1'));
  await page.getByRole('textbox', { name: 'Your answer' }).fill('はい');
  await expect(page.getByText('やだ！いらない！').first()).toBeVisible();
});

test('a dropped database is fetched again, an old window cannot shorten a history, and signing in syncs', async ({ page }) => {
  const online: { key: string; record: unknown }[] = [];
  const since: string[] = [];
  let status = 200;
  let slow = Promise.resolve();
  await page.route('**/api/backup**', async (route) => {
    if (route.request().method() === 'POST') return route.fulfill({ json: { ok: true } });
    if (status !== 200) { await slow; return route.fulfill({ status: 401, json: { error: 'Sign in first.' } }); }
    const from = new URL(route.request().url()).searchParams.get('since')!;
    since.push(from);
    return route.fulfill({ json: { records: from ? [] : online, next: null, at: '2026-12-23T08:00:00.000Z' } });
  });
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('pulledUpTo'))).not.toBeNull();

  // The browser drops the database and keeps the rest.
  const hot = (await stored(page, 'schedules')).find((s) => s.id === 'starter-c-hot')!;
  online.push(...(await stored(page, 'items')).map((record) => ({ key: `items/${record.id}`, record })), ...(await stored(page, 'schedules')).map((record) => ({ key: `schedules/${record.id}`, record })));
  // First with the app open: the pull under way must not mark everything as fetched.
  await page.evaluate(() => new Promise((done) => { indexedDB.deleteDatabase('japanese').onsuccess = done; }));
  for (let i = 0; i < 2; i++) {
    const count = since.length;
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect.poll(() => since.length).toBeGreaterThan(count);
  }
  await expect.poll(async () => (await stored(page, 'items')).length).toBe(60);
  // Then with the app closed.
  await page.goto('/pwa-192.png'); // the same address, without the app
  await page.evaluate(() => new Promise((done) => { indexedDB.deleteDatabase('japanese').onsuccess = done; }));
  const seen = since.length;
  await page.goto('/');
  await expect(page.locator('.review-counter')).toHaveText('5 left');
  expect(since[seen]).toBe('');

  // Another window pulled eight reviews. This one has not noticed, and answers.
  await page.evaluate((s) => new Promise<void>((resolve) => {
    const open = indexedDB.open('japanese');
    open.onsuccess = () => { const tx = open.result.transaction('schedules', 'readwrite'); tx.objectStore('schedules').put(s); tx.oncomplete = () => { open.result.close(); resolve(); }; };
  }), { ...hot, stability: 120, difficulty: 5, reviews: 8, last_review: new Date(Date.now() - 864e5).toISOString() });
  await page.getByRole('button', { name: /show me/ }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect.poll(async () => (await stored(page, 'attempts')).length).toBe(1);
  expect((await stored(page, 'schedules')).find((s) => s.id === hot.id)).toMatchObject({ reviews: 8, stability: 120 });

  // Signed out: said once it used to work, and signing in catches up without reopening the app.
  await page.evaluate(() => localStorage.removeItem('lastOnlineBackup')); // even on a device that has only ever read
  status = 401;
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByRole('alert')).toContainText('stopped syncing');
  await page.getByRole('button', { name: 'Open Settings' }).click();
  await page.route('**/api/login', (route) => route.fulfill(route.request().method() === 'POST' ? { json: { ok: true } } : { status: 401, json: { error: 'no' } }));
  await tab(page, 'Phrases');
  await tab(page, 'Settings');
  let answer = () => {};
  slow = new Promise((done) => { answer = done; });
  await page.evaluate(() => window.dispatchEvent(new Event('focus'))); // a try that is still waiting to be refused
  const waiting = page.waitForRequest('**/api/login');
  status = 200;
  const before = since.length;
  await page.getByLabel('Passcode').fill('not-a-real-one');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await waiting;
  answer();
  await expect.poll(() => since.length).toBeGreaterThan(before);
  await tab(page, 'Practice');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('a backup that has never worked is reported after a day, and Translate keeps its text while signing in', async ({ page }) => {
  await page.goto('/');
  await tab(page, 'Translate');
  await page.getByLabel('What do you want to say?').fill('Wash your hands');
  await tab(page, 'Settings');
  await tab(page, 'Translate');
  await expect(page.getByLabel('What do you want to say?')).toHaveValue('Wash your hands');
  await tab(page, 'Practice');
  await page.getByRole('button', { name: /show me/ }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect.poll(async () => (await stored(page, 'attempts')).length).toBe(1);
  await expect(page.getByText('only saved on this device')).toHaveCount(0);
  await page.clock.setFixedTime(new Date(Date.now() + 2 * 86_400_000));
  await noLesson(page);
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('Your practice is only saved on this device. Not set up.');
});

/** The old app's cards, already met, due long ago. */
const deckOf = (page: Page, cards: ReturnType<typeof legacy>[]) => page.addInitScript((v) => { for (const key of ['starterSeeded', 'heardSeeded']) localStorage.setItem(key, '1'); localStorage.setItem('flashcards', v); }, JSON.stringify(cards));
const miss = async (page: Page) => { await page.getByRole('button', { name: /show me/ }).click(); await page.getByRole('button', { name: 'Next' }).click(); };
const pass = async (page: Page) => {
  await page.getByLabel('Your answer').fill('はい');
  await page.getByRole('button', { name: 'Check my answer' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
};

test('a good place to stop after 12 cards, second tries first, and no second stop after going on', async ({ page }) => {
  await page.route('**/api/grade', (route) => route.fulfill({ json: grade() }));
  await deckOf(page, Array.from({ length: 20 }, (_, i) => legacy(i, { due_date: `2026-01-${String(i + 1).padStart(2, '0')}T00:00:00Z` })));
  await page.goto('/');
  await expect(page.getByText('12 left')).toBeVisible(); // the ones after the stop are not counted yet
  await miss(page);
  for (let i = 0; i < 5; i++) await pass(page);
  await expect(page.getByText('Second try')).toBeVisible(); // five cards later
  await pass(page);
  for (let i = 0; i < 5; i++) await pass(page);
  await expect(page.getByRole('heading', { name: 'That was the important part' })).toHaveCount(0);
  await miss(page); // the twelfth: too fresh for a second try, so it stops all the same
  await expect(page.getByRole('heading', { name: 'That was the important part' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Say this today' })).toBeVisible();
  await page.screenshot({ path: 'screenshots/stop.png', fullPage: true });
  await page.getByRole('button', { name: 'Do 9 more' }).click();
  for (let i = 0; i < 9; i++) await pass(page);
  await expect(page.getByRole('heading', { name: 'Done for today!' })).toBeVisible();
});

test('practise these now: a real review if it is due, rehearsal if it was done today, and a sync leaves the set alone', async ({ page }) => {
  await page.route('**/api/grade', (route) => route.fulfill({ json: grade() }));
  await deckOf(page, [...Array.from({ length: 30 }, (_, i) => legacy(i)), legacy(40, { prompt: 'Zoo one', due_date: '2026-02-01T00:00:00Z' }), legacy(41, { prompt: 'Zoo two', due_date: '2099-01-01T00:00:00Z' })]);
  await page.goto('/');
  await pass(page);
  await tab(page, 'Phrases');
  await page.getByLabel('Search phrases').fill('Zoo');
  await page.getByRole('button', { name: 'Practise these 2' }).click();
  await expect(page.locator('.review-card__prompt')).toContainText('Zoo');
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await pass(page);
  await expect(page.locator('.review-card__prompt')).toContainText('Zoo');
  await pass(page);
  await expect(page.getByRole('heading', { name: 'Those are done' })).toBeVisible();
  const log = await stored(page, 'attempts');
  expect(log.filter((a) => a.scheduled)).toHaveLength(2); // Zoo one was past what fits today, but due
  expect(log.filter((a) => !a.scheduled)).toMatchObject([{ item_id: 'old41' }]);

  // The one answered first today, again.
  const first = log.find((a) => !['old40', 'old41'].includes(String(a.item_id)))!.item_id as string;
  await tab(page, 'Phrases');
  await page.getByLabel('Search phrases').fill(first.replace('old', 'Old phrase '));
  await page.locator('.phrase:visible').first().locator('summary').first().click();
  await page.getByRole('button', { name: 'Practise this now' }).first().click();
  await expect(page.getByText('Extra practice')).toBeVisible();
  await pass(page);
  await page.getByRole('button', { name: "Go on with today's practice" }).click();
  await expect(page.locator('.review-card__prompt')).toContainText('Old phrase');
});

test('a card that keeps slipping: the wrong part is named, and it can be set aside for a month', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-20T09:00:00') });
  await noLesson(page);
  await deckOf(page, [legacy(1)]);
  await page.route('**/api/grade', (route) => route.fulfill({ json: grade({ conveys_intent: true, issues: [{ original: 'おはよ', replacement: 'おはようございます', explanation: 'x', kind: 'error', severity: 'major' }] }) }));
  await page.goto('/');
  for (const day of ['21', '22', '23']) {
    await page.getByLabel('Your answer').fill('おはよ');
    await page.getByRole('button', { name: 'Check my answer' }).click();
    await page.getByRole('button', { name: 'I said it, show me the fix' }).click();
    await page.getByRole('button', { name: 'Again', exact: true }).click();
    if (day === '23') break;
    await expect(page.getByText('This one keeps slipping.')).toHaveCount(0);
    await page.getByRole('button', { name: 'Next' }).click();
    await expect.poll(async () => (await stored(page, 'attempts')).length).toBe(Number(day) - 20);
    await page.clock.setFixedTime(new Date(`2026-12-${day}T09:00:00`));
    await noLesson(page);
    await page.reload();
  }
  await expect(page.getByText('Watch this part: おはようございます')).toBeVisible();
  await page.screenshot({ path: 'screenshots/slipping.png', fullPage: true });
  await page.getByRole('button', { name: 'Set it aside for a month' }).click();
  await expect(page.getByRole('heading', { name: 'Done for today!' })).toBeVisible(); // no second try either
  const [s] = await stored(page, 'schedules');
  expect(s.reviews).toBe(4); // one from the old app, and three misses
  expect(new Date(s.due_date as string).getTime()).toBeGreaterThan(new Date('2027-01-20T00:00:00').getTime());
});

test('heard, not read: the question is spoken, the words are a hint, and the grader is told the reply is open', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('voice', '1'));
  let asked: Record<string, string> = {};
  await page.route('**/api/grade', (route) => { asked = route.request().postDataJSON(); return route.fulfill({ json: grade() }); });
  await page.goto('/');
  await tab(page, 'Phrases');
  await page.getByLabel('Search phrases').fill('My child turned two');
  await page.locator('.phrase:visible').first().locator('summary').first().click();
  await page.getByRole('button', { name: 'Practise this now' }).first().click();
  await expect(page.getByText('They say something. Answer in Japanese.')).toBeVisible();
  await expect(page.locator('.review-session')).not.toContainText('お子さん');
  await expect(page.locator('.review-session')).not.toContainText('turned two last month.”');
  await page.getByRole('button', { name: 'Hear it again' }).click();
  expect(await spoken(page)).toContain('お子さん、おいくつですか？');
  await page.screenshot({ path: 'screenshots/heard.png', fullPage: true });
  await page.getByRole('button', { name: 'Show the words' }).click();
  await expect(page.getByText('お子さん、おいくつですか？')).toBeVisible();
  await page.getByLabel('Your answer').fill('にさいです');
  await page.getByRole('button', { name: 'Check my answer' }).click();
  await expect(page.getByRole('button', { name: 'Hard', exact: true })).toHaveAttribute('aria-pressed', 'true');
  expect(asked.prompt).toContain('A fitting reply to "お子さん、おいくつですか？"');
  await page.screenshot({ path: 'screenshots/heard-answer.png', fullPage: true });
});

test('after a miss: the right version is heard, then said again with the words hidden', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('voice', '1'));
  await page.route('**/api/grade', (route) => route.fulfill({ json: grade({ conveys_intent: false, meaning: 'It is summer.', improved: { kanji: '夏です', reading: 'なつです', romaji: 'natsu desu' } }) }));
  await page.goto('/');
  await page.getByLabel('Your answer').fill('なつです');
  await page.getByRole('button', { name: 'Check my answer' }).click();
  const card = page.locator('.answer-result');
  await expect(card.getByText('熱いから、ふーふーしてね。').first()).toBeVisible(); // the answer to learn, not a tidy version of another sentence
  await expect(card.getByText('夏です').first()).toBeHidden();
  expect(await spoken(page)).toEqual(['熱いから、ふーふーしてね。']);
  await page.screenshot({ path: 'screenshots/miss.png', fullPage: true });
  await page.getByRole('button', { name: 'Say it from memory' }).click();
  await expect(page.getByRole('heading', { name: 'Now say the whole sentence, from memory' })).toBeFocused();
  await expect(page.locator('.review-session')).not.toContainText('ふーふー');
  await page.getByRole('button', { name: 'I said it, next' }).click();
  await expect(page.getByText("It's hot, so blow on it.")).toHaveCount(0);
  expect(await stored(page, 'attempts')).toMatchObject([{ rating: 'again' }]);
});

test('tell it three times: the first is checked, the next two are only recorded', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-23T09:00:00') }); // a Wednesday
  await noLesson(page);
  const issues = [1, 2, 3].map((n) => ({ original: `x${n}`, replacement: `y${n}`, explanation: `Because ${n}.`, kind: 'error', severity: 'minor' }));
  let asked: { scene?: string; turns?: unknown[] } = {};
  await page.route('**/api/roleplay', (route) => { asked = route.request().postDataJSON(); return route.fulfill({ json: { model: 'm', went_well: '', next_time: '', turns: [{ english: 'x', issues, improved: { kanji: 'x', reading: 'x', romaji: 'x' } }] } }); });
  await page.goto('/');
  await tab(page, 'Study');
  await page.getByRole('button', { name: /^Tell it three times: / }).click();
  await page.getByRole('textbox', { name: 'Your answer' }).fill('こうえんにいった');
  await page.getByRole('button', { name: 'Check it' }).click();
  await expect(page.getByRole('heading', { name: 'Now tell it again, in 25 seconds' })).toBeFocused();
  expect(asked.scene).toMatch(/^talk-/);
  expect(asked.turns).toHaveLength(2);
  await expect(page.getByText('y2')).toBeVisible();
  await expect(page.getByText('y3')).toHaveCount(0); // two at most
  await page.screenshot({ path: 'screenshots/talk.png', fullPage: true });
});

test('after the stop, a chosen phrase that is missed comes back, and going on shows cards again', async ({ page }) => {
  await page.route('**/api/grade', (route) => route.fulfill({ json: grade() }));
  await deckOf(page, [...Array.from({ length: 16 }, (_, i) => legacy(i, { due_date: `2026-01-${String(i + 1).padStart(2, '0')}T00:00:00Z` })), legacy(40, { prompt: 'Zoo', due_date: '2099-01-01T00:00:00Z' })]);
  await page.goto('/');
  for (let i = 0; i < 12; i++) await pass(page);
  await expect(page.getByRole('button', { name: 'Do 4 more' })).toBeVisible();
  const choose = async () => {
    await tab(page, 'Phrases');
    await page.getByLabel('Search phrases').fill('Zoo');
    await page.getByRole('button', { name: 'Practise these 1' }).click();
    await expect(page.getByText('1 left')).toBeVisible();
  };
  await choose();
  await miss(page);
  await expect(page.locator('.review-card__prompt')).toHaveText('Zoo'); // its second try, not the stop
  await pass(page);
  await page.getByRole('button', { name: "Go on with today's practice" }).click();
  for (let i = 0; i < 4; i++) await pass(page); // 12 tries were made before, but it does not stop again
  await expect(page.getByRole('heading', { name: 'Done for today!' })).toBeVisible();
  await choose();
  await pass(page);
  await expect(page.getByRole('heading', { name: 'Done for today!' })).toBeVisible(); // nothing left to go on with
});

test('a rehearsal left overnight counts as the review once it is due', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-22T21:00:00') });
  await noLesson(page);
  await page.route('**/api/grade', (route) => route.fulfill({ json: grade() }));
  await deckOf(page, [legacy(1, { due_date: new Date('2026-12-23T00:00:00').toISOString() })]);
  await page.goto('/');
  await tab(page, 'Phrases');
  await page.getByLabel('Search phrases').fill('Old');
  await page.getByRole('button', { name: 'Practise these 1' }).click();
  await expect(page.getByText('Extra practice')).toBeVisible();
  await page.clock.setFixedTime(new Date('2026-12-23T07:00:00'));
  await noLesson(page);
  await page.evaluate(() => { localStorage.setItem('grammar-later', new Date().toDateString()); document.dispatchEvent(new Event('visibilitychange')); });
  await expect(page.getByText('Extra practice')).toHaveCount(0);
  await pass(page);
  await expect.poll(() => stored(page, 'attempts')).toMatchObject([{ scheduled: true }]);
});

test('the weekly check: closing the share sheet is not asking, and wording changed since is not marked as checked', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-22T09:00:00') });
  await noLesson(page);
  await page.route('**/api/grade', (route) => route.fulfill({ json: grade() }));
  await page.addInitScript(() => {
    navigator.share = () => (sessionStorage.getItem('send') ? Promise.resolve() : Promise.reject(new DOMException('', 'AbortError')));
  });
  await deckOf(page, Array.from({ length: 6 }, (_, i) => legacy(i, { due_date: '2026-12-01T00:00:00Z' })));
  await page.goto('/');
  await pass(page);
  await expect.poll(async () => (await stored(page, 'attempts')).length).toBe(1);
  await page.clock.setFixedTime(new Date('2026-12-31T09:00:00'));
  await noLesson(page);
  await page.reload();
  while (await page.getByLabel('Your answer').count()) { await pass(page); await page.waitForTimeout(150); }
  await page.getByRole('button', { name: 'Send them the 5' }).click();
  await expect(page.getByText('What did they say?')).toHaveCount(0);
  await page.evaluate(() => sessionStorage.setItem('send', '1'));
  await page.getByRole('button', { name: 'Send them the 5' }).click();
  await expect(page.getByText('You asked someone about 5 sentences')).toBeVisible();
  await page.screenshot({ path: 'screenshots/checked.png', fullPage: true });
  const sent = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('human-check')!).sent));
  await tab(page, 'Phrases');
  await page.getByLabel('Search phrases').fill(sent[0].replace('old', 'Old phrase '));
  const phrase = page.locator('.phrase:visible').first();
  await phrase.locator('summary').first().click();
  await phrase.getByText('Change the Japanese').click();
  await phrase.getByRole('textbox', { name: 'Japanese' }).fill('おはようさん');
  await phrase.getByRole('button', { name: 'Save the change' }).click();
  await tab(page, 'Practice');
  await expect(page.getByText('You asked someone about 4 sentences')).toBeVisible();
});

test('after the stop, another grammar form opens its lesson straight away', async ({ page }) => {
  await page.route('**/api/grade', (route) => route.fulfill({ json: grade() }));
  await deckOf(page, Array.from({ length: 17 }, (_, i) => legacy(i, { due_date: `2026-01-${String(i + 1).padStart(2, '0')}T00:00:00Z` })));
  await page.goto('/');
  for (let i = 0; i < 12; i++) await pass(page);
  await expect(page.getByRole('heading', { name: 'That was the important part' })).toBeVisible();
  await tab(page, 'Study');
  await page.getByRole('button', { name: 'Grammar', exact: true }).click();
  await page.getByRole('button', { name: /^(Start|Do it now anyway)$/ }).click();
  await page.getByRole('button', { name: 'I know this already' }).click();
  await page.getByRole('button', { name: 'Yes, this one' }).click();
  await expect(page.getByRole('button', { name: "I don't know this one yet, teach me" })).toBeVisible();
});

test('a phrase due in both directions is a real review when it is chosen', async ({ page }) => {
  await page.route('**/api/grade', (route) => route.fulfill({ json: grade() }));
  await deckOf(page, [legacy(1, { due_date: '2026-02-01T00:00:00Z' }), legacy(2, { prompt: 'Old phrase 1', card_type: 'recognition', due_date: '2026-01-02T00:00:00Z' })]);
  await page.goto('/');
  await tab(page, 'Phrases');
  await page.getByLabel('Search phrases').fill('Old');
  await page.getByRole('button', { name: 'Practise these 1' }).click();
  await expect(page.getByText('Say this in Japanese')).toBeVisible();
  await expect(page.getByText('Extra practice')).toHaveCount(0);
  await pass(page);
  await expect(page.getByRole('heading', { name: 'Done for today!' })).toBeVisible();
  expect(await stored(page, 'attempts')).toMatchObject([{ scheduled: true }]);
});
