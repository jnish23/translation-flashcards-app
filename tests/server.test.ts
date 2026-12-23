import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sessionCookie } from '../server/auth';
import { gradeRequest, parseGrade } from '../server/grade';
import { ratingFor, soundsDifferent } from '../src/grading';
import type { GradeIssue } from '../src/types';
import * as login from '../api/login';
import * as roleplayApi from '../api/roleplay';
import { parseReview } from '../server/roleplay';
import { SCENES, type Turn } from '../src/scenes';
import * as gradeApi from '../api/grade';
import * as learnApi from '../api/learn';
import * as situationApi from '../api/situation';
import * as backupApi from '../api/backup';

process.env.APP_PASSCODE = 'correct-horse-battery';
process.env.ANTHROPIC_API_KEY = 'test-only';
const post = (body: unknown, cookie = '') => new Request('http://x/api', { method: 'POST', headers: { cookie }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const session = () => sessionCookie('correct-horse-battery').split(';')[0];
const g = { meaning: 'm', conveys_intent: true, uses_required_form: true, issues: [] as GradeIssue[], improved: { kanji: 'あ', reading: 'あ', romaji: 'a' }, feedback: 'f' };
const issue = (kind: GradeIssue['kind'], severity: GradeIssue['severity']): GradeIssue => ({ original: 'a', replacement: 'b', explanation: 'c', kind, severity });
const ask = { prompt: 'Hi', context: '', audience: 'child', reference: 'やあ', answer: 'やあ' };

test('sign-in sets a locked-down cookie that works; a wrong passcode does not', async () => {
  assert.equal((await login.POST(post({ passcode: 'wrong' }))).status, 401);
  const ok = await login.POST(post({ passcode: 'correct-horse-battery' }));
  const cookie = ok.headers.get('set-cookie')!;
  for (const flag of ['HttpOnly', 'Secure', 'SameSite=Strict']) assert.ok(cookie.includes(flag));
  assert.equal((await login.GET(new Request('http://x', { headers: { cookie } }))).status, 200);
});

test('every paid or private endpoint refuses missing, forged, expired and old-passcode sessions without calling out', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => { throw new Error('called out'); });
  const old = session();
  const expired = sessionCookie('correct-horse-battery', Date.now() - 181 * 864e5).split(';')[0];
  process.env.APP_PASSCODE = 'a-new-passcode-entirely';
  const cookies = ['', 'session=', 'session=9999999999999.abc', 'session=9999999999999', old];
  for (const api of [gradeApi.POST, learnApi.POST, roleplayApi.POST, situationApi.POST, backupApi.POST, backupApi.GET]) for (const c of cookies) assert.equal((await api(post(ask, c))).status, 401);
  process.env.APP_PASSCODE = 'correct-horse-battery';
  assert.equal((await gradeApi.POST(post(ask, expired))).status, 401);
  assert.equal(fetchMock.mock.callCount(), 0);
});

test('a missing or short passcode closes the server instead of opening it', async () => {
  process.env.APP_PASSCODE = 'short';
  assert.equal((await login.POST(post({ passcode: 'short' }))).status, 503);
  delete process.env.APP_PASSCODE;
  assert.equal((await login.POST(post({ passcode: '' }))).status, 400);
  assert.equal((await gradeApi.POST(post(ask, 'session=9999999999999.x'))).status, 503);
  process.env.APP_PASSCODE = 'correct-horse-battery';
});

test('bad input is refused', async () => {
  for (const body of ['not json', '[]', {}, { ...ask, answer: ' ' }, { ...ask, answer: 'あ'.repeat(501) }, { ...ask, reference: 'あ'.repeat(4001) }, { ...ask, audience: 'boss' }]) assert.equal((await gradeApi.POST(post(body, session()))).status, 400, JSON.stringify(body));
  assert.equal(gradeRequest({ ...ask, audience: null }).audience, null);
  assert.equal(gradeRequest({ ...ask, prompt: 'a'.repeat(1000) }).prompt.length, 1000); // the most Translate can save
});

const claude = (text: string, stop_reason = 'end_turn') => async () => Response.json({ id: 'm', type: 'message', role: 'assistant', model: 'claude-haiku-5-5', content: [{ type: 'thinking', thinking: '', signature: '' }, { type: 'text', text }], stop_reason, usage: { input_tokens: 1, output_tokens: 1 } });

test('a grade records its model and prompt version; unusable answers become a clear error', async (t) => {
  const mock = t.mock.method(globalThis, 'fetch', claude(JSON.stringify(g)));
  const ok = await gradeApi.POST(post(ask, session()));
  const body = await ok.json();
  assert.equal(ok.status, 200);
  assert.deepEqual([body.model, typeof body.prompt_version], ['claude-haiku-5-5', 'string']);
  t.mock.method(console, 'error', () => {});
  for (const bad of [claude('{}'), claude('nope'), claude(JSON.stringify(g), 'max_tokens'), claude('', 'refusal')]) {
    mock.mock.mockImplementation(bad);
    assert.equal((await gradeApi.POST(post(ask, session()))).status, 502);
  }
});

test('grades with missing or invalid parts are rejected', () => {
  assert.deepEqual(parseGrade(JSON.stringify(g), false), g);
  for (const bad of [null, { ...g, conveys_intent: 'yes' }, { ...g, issues: [null] }, { ...g, issues: [{ ...issue('error', 'minor'), original_reading: 'あ', replacement_reading: 'い', kind: 'other' }] }, { ...g, improved: {} }]) assert.throws(() => parseGrade(JSON.stringify(bad), false));
});

test('a kanji that sounds the same is dropped when spoken, and only a note when typed', () => {
  const raw = (original_reading: string, replacement_reading: string) => JSON.stringify({ ...g, issues: [{ ...issue('error', 'major'), original_reading, replacement_reading }] });
  const kinds = (text: string, spoken: boolean) => parseGrade(text, spoken).issues.map((i) => `${i.kind} ${i.severity}`);
  assert.deepEqual(kinds(raw('あつい', 'アツイ。'), true), []);
  assert.deepEqual(kinds(raw('あつい', 'あつい'), false), ['style minor']);
  for (const spoken of [true, false]) for (const text of [raw('あける', 'はける'), raw('', '')]) assert.deepEqual(kinds(text, spoken), ['error major']);
  assert.deepEqual(parseGrade(raw('あける', 'はける'), true).issues, [issue('error', 'major')]); // readings are not stored
  assert.deepEqual([gradeRequest(ask).spoken, gradeRequest({ ...ask, spoken: true }).spoken], [false, true]);
});

test('the rating follows from the issues: style never counts against you', () => {
  assert.equal(ratingFor(g), 'good');
  assert.equal(ratingFor({ ...g, issues: [issue('style', 'major')] }), 'good');
  assert.equal(ratingFor({ ...g, issues: [issue('error', 'minor')] }), 'hard');
  assert.equal(ratingFor({ ...g, issues: [issue('register', 'major')] }), 'again');
  assert.equal(ratingFor({ ...g, conveys_intent: false }), 'again');
});

test('role-play: only known scenes, sensible lengths, and the learner speaks last', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => { throw new Error('called out'); });
  const me = { who: 'me', text: 'はい', spoken: false };
  const good = { task: 'reply', scene: SCENES[0].id, turns: [me] };
  for (const bad of [{ scene: 'nope' }, { turns: 'x' }, { turns: [] }, { turns: Array(30).fill(me) }, { turns: [{ who: 'them', text: 'a' }] }, { turns: [{ ...me, who: 'system' }] }, { turns: [{ ...me, text: 'あ'.repeat(501) }] }, { turns: [null] }, { task: 'other' }]) {
    assert.equal((await roleplayApi.POST(post({ ...good, ...bad }, session()))).status, 400, JSON.stringify(bad).slice(0, 80));
  }
  assert.equal(fetchMock.mock.callCount(), 0);
});

test('role-play review: feedback follows line numbers, and spoken kanji are never the learner\'s fault', () => {
  const turns: Turn[] = [{ who: 'them', text: 'a', spoken: false }, { who: 'me', text: '暑い', spoken: true }, { who: 'them', text: 'b', spoken: false }, { who: 'me', text: 'はい', spoken: false }];
  const issue = { original: '暑い', original_reading: 'あつい', replacement: '熱い', replacement_reading: 'あつい', explanation: 'x', kind: 'error', severity: 'minor' };
  const entry = (line: number, english: string, issues: unknown[] = []) => ({ line, written: 'w', english, issues, improved: { kanji: 'あ', reading: 'あ', romaji: 'a', extra: 1 } });
  const answer = (list: unknown[]) => JSON.stringify({ turns: list, went_well: 'w', next_time: 'n' });
  const review = parseReview(answer([entry(4, 'yes'), entry(2, 'hot', [issue])]), turns);
  assert.deepEqual(review.turns, [{ english: 'hot', issues: [], improved: { kanji: 'あ', reading: 'あ', romaji: 'a' } }, { english: 'yes', issues: [], improved: { kanji: 'あ', reading: 'あ', romaji: 'a' } }]);
  for (const bad of ['', 'null', '{}', answer([entry(2, 'only one')]), answer([null, entry(2, 'x'), { line: 4 }])]) assert.throws(() => parseReview(bad, turns), /incomplete/);
});

test('a quiet correction is noticed, but not a different way of writing the same sounds', () => {
  assert.equal(soundsDifferent('もうたべるてもいいよ', 'もうたべてもいいよ。'), true);
  assert.equal(soundsDifferent('はい、あるくてごふん', 'はい、あるいてごふん'), true);
  for (const [said, reading] of [['むすこわふーふしてお', 'むすこはふーふーしてを'], ['ジャケットきて', 'じゃけっときて。'], ['手を洗って', 'てをあらいて']]) assert.equal(soundsDifferent(said, reading), false, said);
});

test('sentences for a situation: only those a second pass accepts, and none that were not checked', async (t) => {
  const line = (n: number, o = {}) => ({ english: `e${n}`, moment: 'm', kanji: `予約${n}`, reading: 'よやく', romaji: 'yoyaku', note: 'n', ...o });
  const answers: unknown[] = [];
  const sent: { system: string; messages: { content: string }[] }[] = [];
  t.mock.method(globalThis, 'fetch', async (_: string, init: RequestInit) => { sent.push(JSON.parse(init.body as string)); return claude(JSON.stringify(answers.shift()))(); });
  const ask = async (sentences: unknown, checks: unknown) => { answers.splice(0, 9, { sentences }, { checks }); return situationApi.POST(post({ about: 'the dentist', audience: 'stranger' }, session())); };
  const ok = (number: number, value: unknown = true) => ({ number, problem: 'none', ok: value });

  const good = await ask([line(1), line(2), line(3, { reading: '予やく' }), line(4), line(5)], [ok(1), ok(2, false), ok(4), ok(4, false)]);
  assert.deepEqual((await good.json()).sentences.map((s: { english: string }) => s.english), ['e1']); // 3 has kanji in its reading, so 5 is number 4
  assert.ok(sent[1].messages[0].content.includes('予約1') && !sent[1].messages[0].content.includes('予やく'));
  assert.deepEqual((await (await ask([line(1)], [ok(1, 'yes')])).json()).sentences, []);
  t.mock.method(console, 'error', () => {});
  assert.equal((await ask([line(1)], 'fine')).status, 502);
  assert.equal((await ask([], [])).status, 502);
  const calls = sent.length;
  for (const bad of [{ about: '', audience: 'child' }, { about: 'x'.repeat(301), audience: 'child' }, { about: 'x', audience: 'boss' }, { about: 'x', audience: 'toString' }, { about: 'x' }]) assert.equal((await situationApi.POST(post(bad, session()))).status, 400);
  assert.equal(sent.length, calls);
});
