import { expect, test, type Page } from '@playwright/test';

const grade = (o = {}) => ({ meaning: "It's hot, so blow on it.", conveys_intent: true, issues: [], improved: { kanji: '熱いからふーふーして', reading: 'あついからふーふーして', romaji: 'atsui kara fuufuu shite' }, feedback: 'Natural and warm.', model: 'claude-test', prompt_version: 'test', ...o });
const legacy = (i: number, o = {}) => ({ id: `old${i}`, card_type: 'production', prompt: `Old phrase ${i}`, context: 'parental casual', kanji: 'おはよう', reading: 'おはよう', romaji: 'ohayou', register: 'casual', nuance: 'Morning.', repetitions: 3, ease_factor: 1.3, interval: 6, due_date: '2026-01-01T00:00:00Z', created_at: '2025-10-01T00:00:00Z', ...o });
const stored = (page: Page, store: string) => page.evaluate((name) => new Promise<Record<string, unknown>[]>((resolve) => {
  indexedDB.open('japanese').onsuccess = (e) => {
    const request = (e.target as IDBOpenDBRequest).result.transaction(name).objectStore(name).getAll();
    request.onsuccess = () => resolve(request.result);
  };
}), store);
const tab = (page: Page, name: string) => page.getByRole('navigation').getByRole('button', { name }).click();

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.addInitScript(() => { if (!sessionStorage.getItem('lessons')) localStorage.setItem('grammar-later', new Date().toDateString()); }); // most tests are about something else
  await page.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'Not set up.' } }));
});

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
  await expect(page.getByText('Unverified').first()).toBeVisible();
  await page.getByRole('button', { name: 'Next' }).click();

  // Marked wrong, and the learner disagrees.
  reply = grade({ conveys_intent: false, issues: [{ original: '何歳', replacement: 'おいくつ', explanation: 'Because.', kind: 'error', severity: 'major' }] });
  await page.getByLabel('Your answer').fill('お子さんは何歳ですか');
  await page.getByRole('button', { name: 'Check my answer' }).click();
  await expect(page.getByRole('heading', { name: 'Not quite' })).toBeVisible();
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
  await expect(page.getByText('42 phrases')).toBeVisible();
  page.on('dialog', (d) => void d.accept());
  await page.getByText('Old phrase 3').click();
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('41 phrases')).toBeVisible();
  await page.reload();
  await tab(page, 'Phrases');
  await expect(page.getByText('41 phrases')).toBeVisible();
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
  await expect(page.getByText('41 phrases')).toBeVisible();
  page.on('dialog', (d) => void d.accept('Yuki'));
  await page.getByText('Good morning').click();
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
  await expect(page.getByText('41 phrases')).toBeVisible();
  // A window still running the old version saves one more.
  await page.evaluate((v) => localStorage.setItem('flashcards', v), JSON.stringify([legacy(1), legacy(2), null, legacy(9)]));
  await page.reload();
  await tab(page, 'Phrases');
  await expect(page.getByText('42 phrases')).toBeVisible();
  await expect(page.locator('.phrase').filter({ hasText: 'Old phrase 1' })).toHaveCount(0);
  await expect(page.locator('.phrase').filter({ hasText: 'Old phrase 9' })).toHaveCount(1);
});

test('a second try left overnight counts once, and the pair card waits a day', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-22T21:00:00') });
  const pair = [legacy(1), legacy(2, { prompt: 'Old phrase 1', card_type: 'recognition', due_date: '2026-01-02T00:00:00Z' })];
  await page.addInitScript((v) => { localStorage.setItem('flashcards', v); localStorage.setItem('starterSeeded', '1'); }, JSON.stringify(pair));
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
  await expect(page.getByLabel('Your recording')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Hear it' })).toBeVisible();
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
  await expect(page.getByText('40 phrases')).toBeVisible(); // a note is not a phrase yet
  await tab(page, 'Practice');
  await expect(page.getByText('5 left')).toBeVisible();
  expect((await stored(page, 'schedules'))).toHaveLength(40);

  await tab(page, 'Translate');
  await page.getByRole('button', { name: 'Find the Japanese' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).first().click();
  await expect(page.getByRole('button', { name: 'Saved!' })).toBeVisible();
  await expect(list).toHaveCount(0);
  expect(asked).toMatchObject([{ task: 'translate', phrase: 'The 砂場 is closed today' }]);
  expect(asked[0].context).toContain('at the park');
  await page.getByRole('button', { name: 'Save', exact: true }).first().click(); // a second option is a card of its own
  await tab(page, 'Phrases');
  await expect(page.getByText('42 phrases')).toBeVisible();
  expect((await stored(page, 'schedules'))).toHaveLength(42);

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

test('a drill joins practice, needs its form, and says so when a natural answer avoids it', async ({ page }) => {
  const asked: Record<string, string>[] = [];
  let used = false;
  await page.route('**/api/grade', (route) => { asked.push(route.request().postDataJSON()); return route.fulfill({ json: grade({ uses_required_form: used }) }); });
  await page.goto('/');
  await tab(page, 'Study');
  await page.getByRole('button', { name: 'Grammar', exact: true }).click();
  await page.getByText('〜たら', { exact: true }).click();
  await page.screenshot({ path: 'screenshots/study.png' });
  await page.getByRole('button', { name: 'Add 4 to practice' }).click();
  await expect(page.getByText('Learning, 0 of 4 remembered')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add 4 to practice' })).toHaveCount(0);

  await page.reload(); // today's session is already built, so new cards join the next one
  await expect(page.locator('.review-card__prompt')).toHaveText('Message me when you get there.');
  await page.getByText('Use 〜たら').click();
  await expect(page.locator('.form-hint')).toContainText('Past plain form: 洗う → 洗った');
  await page.getByLabel('Your answer').fill('手を洗ってからね');
  await page.getByRole('button', { name: 'Check my answer' }).click();
  await expect(page.getByRole('heading', { name: 'Now try it with 〜たら' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Again', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.screenshot({ path: 'screenshots/drill.png', fullPage: true });
  await page.getByRole('button', { name: 'Next' }).click();
  used = true;
  await page.getByLabel('Your answer').fill('おわったらおしえて');
  await page.getByRole('button', { name: 'Check my answer' }).click();
  await expect(page.getByRole('heading', { name: 'Natural and correct' })).toBeVisible();
  expect(asked.map((a) => a.form)).toEqual(['〜たら', '〜たら']);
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
  expect((await stored(page, 'items')).filter((i) => i.context === 'Dinner time')).toMatchObject([{ kanji: 'ふーふーして食べよう', source: 'ai', source_model: 'claude-test', audience: 'child' }]);
  expect(await stored(page, 'schedules')).toHaveLength(41);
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
    await page.getByRole('button', { name: 'Show answer' }).click();
    await page.getByRole('button', { name: 'Again' }).click();
    await expect(glyph).not.toHaveText(shown!);
  }
  await page.getByRole('button', { name: 'Show answer' }).click();
  await expect(page.getByText('My own picture')).toBeVisible();
  await page.screenshot({ path: 'screenshots/kanji-quiz.png' });
  await page.getByRole('button', { name: 'Good' }).click();
  await expect.poll(async () => (await stored(page, 'attempts')).length).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  // A word: a wrong reading, then the right one.
  await expect(page.locator('.kind--word strong')).toHaveText('Vocabulary');
  const word = await glyph.textContent();
  const reading = (await stored(page, 'items')).find((i) => i.kind === 'word' && i.kanji === word)!.reading as string;
  const box = page.getByRole('textbox', { name: /Type how you say it/ });
  await box.pressSequentially('sakana');
  await expect(box).toHaveValue('さかな');
  await page.getByRole('button', { name: 'Check', exact: true }).click();
  await expect(page.getByText('is not a reading of this')).toBeVisible();
  await expect(page.locator('.reference__japanese')).toContainText(reading);
  await page.screenshot({ path: 'screenshots/kanji-word.png', fullPage: true });
  await page.getByRole('button', { name: 'Again' }).click();
  await expect.poll(async () => (await stored(page, 'attempts')).find((a) => a.answer === 'さかな')).toMatchObject({ suggested: 'again', rating: 'again', disputed: false });
  await page.getByText('How this works, sources and licences').click();
  await expect(page.getByRole('link', { name: 'KanjiVG' })).toBeVisible();

  await tab(page, 'Practice');
  await expect(page.locator('.review-session').getByText('5 left')).toBeVisible(); // still five phrases
  await tab(page, 'Phrases');
  await expect(page.getByText('40 phrases')).toBeVisible();
  expect((await stored(page, 'items')).filter((i) => i.kind)).toHaveLength(7);
});

test('the grammar path: a lesson, one sentence straight away, the next form when one is known, and not today', async ({ page }) => {
  await page.route('**/api/grade', (route) => route.fulfill({ json: grade({ uses_required_form: true }) }));
  await page.addInitScript(() => { sessionStorage.setItem('lessons', '1'); });
  await page.goto('/');
  await page.evaluate(() => localStorage.removeItem('grammar-later'));
  await page.reload();
  const form = page.locator('.lesson h2');
  await expect(form).toHaveText('〜ないで');
  await page.getByRole('button', { name: 'I know this already' }).click();
  await expect(form).toHaveText('〜てもいい');
  await page.screenshot({ path: 'screenshots/grammar-lesson.png', fullPage: true });
  await page.getByRole('button', { name: 'Now let me say one' }).click();
  await expect(page.locator('.review-card__prompt')).toHaveText('Can I bring my kid?'); // not one the lesson showed
  await expect(page.getByText('5 left')).toBeVisible();
  await page.getByLabel('Your answer').fill('子ども連れて行ってもいい？');
  await page.getByRole('button', { name: 'Check my answer' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.locator('.review-card__prompt')).toHaveText('May I take a photo?');
  await tab(page, 'Study');
  await page.getByRole('button', { name: 'Grammar', exact: true }).click();
  await expect(page.getByText('Learned, 4 of 4 remembered')).toBeVisible();
  await expect(page.getByText('Learning, 0 of 4 remembered')).toBeVisible();
  await page.screenshot({ path: 'screenshots/grammar-path.png' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
