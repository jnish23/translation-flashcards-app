import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sessionCookie } from '../server/auth';
import { gradeRequest, parseGrade } from '../server/grade';
import { ratingFor } from '../src/grading';
import type { GradeIssue } from '../src/types';
import * as login from '../api/login';
import * as gradeApi from '../api/grade';
import * as learnApi from '../api/learn';
import * as backupApi from '../api/backup';

process.env.APP_PASSCODE = 'correct-horse-battery';
process.env.ANTHROPIC_API_KEY = 'test-only';
const post = (body: unknown, cookie = '') => new Request('http://x/api', { method: 'POST', headers: { cookie }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const session = () => sessionCookie('correct-horse-battery').split(';')[0];
const g = { meaning: 'm', conveys_intent: true, issues: [] as GradeIssue[], improved: { kanji: 'あ', reading: 'あ', romaji: 'a' }, feedback: 'f' };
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
  for (const api of [gradeApi.POST, learnApi.POST, backupApi.POST, backupApi.GET]) for (const c of cookies) assert.equal((await api(post(ask, c))).status, 401);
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
