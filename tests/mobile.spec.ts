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
    for (const name of ['Practice', 'Translate', 'Phrases', 'Settings']) {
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
  await page.locator('.phrase').filter({ hasText: 'How old is your child?' }).locator('summary').click();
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
  await page.locator('.phrase').filter({ hasText: 'Old phrase 1' }).locator('summary').click();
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
  await page.locator('.phrase summary').first().click();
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
