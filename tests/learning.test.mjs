import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveTask, buildLearningPrompt, parseLearningResponse } from '../src/learning.ts';
import { check, option, translations, scenarios } from './fixtures.mjs';

test('auto routes scripts and explicit overrides handle romaji and mixed input', () => {
  for (const phrase of ['こんにちは', 'ミズ', '水', 'ｺﾝﾆﾁﾊ', 'I want 水']) assert.equal(resolveTask('auto', phrase), 'check');
  for (const phrase of ['', 'I want water', 'mizu o nomitai', '123 🙂']) assert.equal(resolveTask('auto', phrase), 'auto');
  assert.equal(resolveTask('check', 'mizu o nomitai'), 'check');
  assert.equal(resolveTask('translate', 'I want 水'), 'translate');
});

test('prompts distinguish tasks and preserve intent', () => {
  const translation = buildLearningPrompt({ task: 'translate', phrase: 'water', context: 'family' });
  const feedback = buildLearningPrompt({ task: 'check', phrase: '水', context: 'I mean I want water; talking to my son' });
  assert.equal(JSON.parse(translation.user).intendedMeaning, undefined);
  assert.equal(JSON.parse(feedback.user).context, 'I mean I want water; talking to my son');
  assert.equal(JSON.parse(buildLearningPrompt({ task: 'check', phrase: '水', context: '' }).user).context, 'parental casual');
  assert.match(feedback.system, /Audience\/register notes alone/);
  assert.match(feedback.system, /keep its wording unchanged/);
  assert.match(feedback.system, /do not silently invent intent/);
});

test('translation validation requires three complete options and accepts fenced JSON', () => {
  assert.deepEqual(parseLearningResponse(`\n\x60\x60\x60json\n${JSON.stringify(translations)}\n\x60\x60\x60\n`, 'translate').response, translations);
  for (const bad of [{}, { options: [] }, { options: [option] }, { options: [...translations.options, option] }, { options: [option, option, { ...option, reading: 3 }] }]) {
    assert.throws(() => parseLearningResponse(JSON.stringify(bad), 'translate'), /Unexpected response/);
  }
  assert.throws(() => parseLearningResponse('not JSON', 'check'), /invalid JSON/);
});

for (const scenario of scenarios) test(`accepts complete feedback: ${scenario.name}`, () => {
  assert.deepEqual(parseLearningResponse(JSON.stringify(scenario.response), 'check'), { task: 'check', response: scenario.response });
});

test('rejects incomplete teaching fields, invalid verdicts, and malformed arrays', () => {
  const invalid = [
    { ...check, grammar: { verdict: 'fine', explanation: 'Fine' } },
    { ...check, naturalness: null },
    { ...check, interpretation: '' },
    { ...check, recommendation: { ...check.recommendation, english: '' } },
    { ...check, corrections: [{ ...check.corrections[0], kind: 'wrong' }] },
    { ...check, breakdown: [] },
    { ...check, breakdown: [{ text: '水', reading: null, explanation: 'water' }] },
  ];
  for (const bad of invalid) assert.throws(() => parseLearningResponse(JSON.stringify(bad), 'check'), /Unexpected response/);
  for (const field of Object.keys(check).filter(field => field !== 'meaningMatch')) {
    const bad = { ...check }; delete bad[field];
    assert.throws(() => parseLearningResponse(JSON.stringify(bad), 'check'), /Unexpected response/);
  }
});

test('missing or unexplained optional meaning comparison does not discard Japanese feedback', () => {
  for (const value of [undefined, null, { verdict: 'matches', explanation: '' }, { verdict: 'differs', explanation: '   ' }, { verdict: 'uncertain' }, { verdict: 'matches', explanation: null }]) {
    const result = parseLearningResponse(JSON.stringify({ ...check, meaningMatch: value }), 'check');
    assert.deepEqual(result.response.meaningMatch, { verdict: 'not_provided', explanation: '' });
    assert.deepEqual(result.response.recommendation, check.recommendation);
    assert.deepEqual(result.response.breakdown, check.breakdown);
  }
});

test('Auto accepts either task and validates the selected response', () => {
  for (const [task, response] of [['check', { ...check, originalJapanese: '水を飲むたい' }], ['translate', translations]]) {
    assert.deepEqual(parseLearningResponse(JSON.stringify({ task, response }), 'auto'), { task, response });
  }
  assert.throws(() => parseLearningResponse(JSON.stringify({ task: 'unknown', response: check }), 'auto'), /invalid task/);
  assert.throws(() => parseLearningResponse(JSON.stringify({ task: 'translate', response: check }), 'auto'), /exactly 3/);
  assert.throws(() => parseLearningResponse(JSON.stringify({ task: 'check', response: translations }), 'auto'), /Unexpected response/);
  const prompt = buildLearningPrompt({ task: 'auto', phrase: 'mizu o nomitai', context: '' });
  assert.match(prompt.system, /romaji/);
  assert.match(prompt.system, /genuinely ambiguous short Latin input prefer English/);
  assert.match(prompt.system, /originalJapanese/);
});
