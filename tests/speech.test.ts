import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLIPS, summarize, whatWasHeard } from '../src/speechPairs';
import { parseTranscript } from '../server/transcribe';
import { sessionCookie } from '../server/auth';
import * as api from '../api/transcribe';

process.env.APP_PASSCODE = 'correct-horse-battery';
const cookie = sessionCookie('correct-horse-battery').split(';')[0];
const post = (body: unknown, c = cookie) => api.POST(new Request('http://x/api', { method: 'POST', headers: { cookie: c }, body: JSON.stringify(body) }));
const clip = { audio: 'AAAA', type: 'audio/mp4' };
const heard = (text: string, status = 'completed') => JSON.stringify({ status, steps: [{ type: 'thought' }, { type: 'model_output', content: [{ type: 'text', text }] }] });

test('speech pairs: 40 clips, and every sentence is recognised as what it is in kanji and in kana', () => {
  assert.equal(new Set(CLIPS.map((c) => c.id)).size, 40);
  for (const c of CLIPS) for (const text of [c.text, c.kana, `${c.text}。`]) assert.equal(whatWasHeard(c.pair, text), c.mistake ? 'wrong' : 'right', text);
  assert.equal(whatWasHeard(0, 'こんにちは'), 'unclear');
  // Other ways a transcript may spell things.
  for (const [pair, text, want] of [[5, 'そろそろ変えよう。', 'wrong'], [5, 'そろそろかえよ', 'wrong'], [0, 'くつしたをぬぎって', 'wrong'], [14, 'キレイな花だね', 'right'], [16, '手を繋ごう', 'right'], [16, 'ておつなごう', 'right'], [18, '1 人でできたね', 'right']] as const) assert.equal(whatWasHeard(pair, text), want, text);
});

test('speech summary counts mistakes that were kept, fixed or invented', () => {
  const all = Object.fromEntries(CLIPS.map((c) => [c.id, c.mistake ? 'wrong' : 'right'] as const));
  assert.deepEqual(summarize(all), { kept: 20, fixed: 0, fair: 20, falseError: 0, unclear: 0 });
  assert.deepEqual(summarize({ ...all, '0x': 'right', '1o': 'wrong', '2o': 'unclear' }), { kept: 19, fixed: 1, fair: 18, falseError: 1, unclear: 1 });
});

test('transcribe: locked, literal, never told the expected answer, and not kept by Google', async (t) => {
  delete process.env.GEMINI_API_KEY;
  const mock = t.mock.method(globalThis, 'fetch', async () => new Response(heard('寒いでした')));
  assert.equal((await post(clip, '')).status, 401);
  assert.equal((await post(clip)).status, 503);
  process.env.GEMINI_API_KEY = 'test-only';
  assert.equal((await post({ ...clip, type: 'video/mp4' })).status, 400);
  assert.equal(mock.mock.callCount(), 0);
  assert.deepEqual(await (await post({ ...clip, reference: '寒かったです' })).json(), { text: '寒いでした' });
  const { system_instruction, ...sent } = JSON.parse((mock.mock.calls[0].arguments as unknown as [string, RequestInit])[1].body as string);
  assert.deepEqual(sent, {
    model: 'gemini-helium', store: false, generation_config: { thinking_level: 'minimal' },
    input: [{ type: 'text', text: 'Write down this recording.' }, { type: 'audio', data: 'AAAA', mime_type: 'audio/m4a' }],
  });
  // No sentence from the test may leak into the instructions.
  for (const c of CLIPS) assert.ok(!system_instruction.includes(c.kana.slice(-7)) && !system_instruction.includes(c.text));
});

test('transcribe: an overloaded service is asked again, but a limit is not', async (t) => {
  process.env.GEMINI_API_KEY = 'test-only';
  t.mock.method(console, 'error', () => {});
  t.mock.method(globalThis, 'setTimeout', (go: () => void) => { queueMicrotask(go); });
  let statuses = [503, 500, 200];
  const mock = t.mock.method(globalThis, 'fetch', async () => new Response(heard('さむいでした'), { status: statuses.shift() }));
  assert.deepEqual(await (await post(clip)).json(), { text: 'さむいでした' });
  assert.equal(mock.mock.callCount(), 3);
  statuses = [503, 503, 503, 503, 200];
  assert.equal((await post(clip)).status, 502);
  assert.equal(mock.mock.callCount(), 7);
  statuses = [429, 200];
  assert.equal((await post(clip)).status, 429);
  assert.equal(mock.mock.callCount(), 8);
});

test('transcribe: silence is empty, and failures become clear errors without leaking details', async (t) => {
  t.mock.method(globalThis, 'setTimeout', (go: () => void) => { queueMicrotask(go); });
  assert.equal(parseTranscript(JSON.stringify({ status: 'completed', steps: [] })), '');
  t.mock.method(console, 'error', () => {});
  for (const bad of ['', 'null', '{}', heard('a', 'failed')]) assert.throws(() => parseTranscript(bad), /incomplete/);
  const mock = t.mock.method(globalThis, 'fetch', async () => new Response('{}'));
  for (const [status, text, want, message] of [[400, 'API key not valid: secret', 502, /key was rejected/], [429, '', 429, /limit/], [500, 'secret', 502, /could not be transcribed/]] as const) {
    mock.mock.mockImplementation(async () => new Response(text, { status }));
    const response = await post(clip);
    const { error } = await response.json();
    assert.equal(response.status, want);
    assert.match(error, message);
    assert.doesNotMatch(error, /secret/);
  }
});
