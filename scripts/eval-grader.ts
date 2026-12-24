// Runs the real grader over tests/grader/cases.json. Costs API credit.
//   npm run eval:grader                      default model
//   npm run eval:grader -- claude-sonnet-5-6 another model
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { GRADER_VERSION, ratingFor } from '../src/grading.js';
import { heardItems, taskFor } from '../src/heard.js';
import { starterItems } from '../src/starter.js';
import { PATTERNS, patternItems, requiredForm } from '../src/patterns.js';
import type { Rating } from '../src/types.js';
import { DEFAULT_MODEL } from '../server/claude.js';
import { grade } from '../server/grade.js';

interface Case { id: string; item: string; answer: string; spoken?: boolean; allow: Rating[]; why: string }
const ORDER: Rating[] = ['again', 'hard', 'good'];

const model = process.argv[2] ?? DEFAULT_MODEL;
const cases: Case[] = JSON.parse(readFileSync('tests/grader/cases.json', 'utf8'));
const items = new Map([...starterItems(), ...heardItems(() => ''), ...PATTERNS.flatMap((p) => patternItems(p))].map((i) => [i.id, i]));

const run = async (c: Case) => {
  const item = items.get(`starter-${c.item}`) ?? items.get(c.item);
  if (!item) throw new Error(`${c.id} points at a missing starter: ${c.item}`);
  const started = Date.now();
  try {
    const { grade: g, usage } = await grade({ ...item, prompt: taskFor(item), reference: item.kanji, answer: c.answer, form: requiredForm(item), spoken: c.spoken ?? false }, model);
    const rating = ratingFor(g);
    const rank = ORDER.indexOf(rating);
    const verdict = c.allow.includes(rating) ? 'ok' : rank < Math.min(...c.allow.map((a) => ORDER.indexOf(a))) ? 'too strict' : 'too lenient';
    return { ...c, rating, verdict, usage, ms: Date.now() - started, grade: g };
  } catch (error) {
    return { ...c, verdict: 'failed', error: String(error), usage: { input: 0, output: 0 }, ms: Date.now() - started };
  }
};

const results: Awaited<ReturnType<typeof run>>[] = [];
for (let i = 0; i < cases.length; i += 5) results.push(...await Promise.all(cases.slice(i, i + 5).map(run)));

const count = (v: string) => results.filter((r) => r.verdict === v).length;
const sum = (k: 'input' | 'output') => results.reduce((n, r) => n + r.usage[k], 0);
for (const r of results) {
  if (r.verdict !== 'ok') console.log(`${r.verdict.toUpperCase()}  ${r.id}  ${r.answer}\n    got ${'rating' in r ? r.rating : r.error}, wanted ${r.allow.join(' or ')} (${r.why})`);
}
const times = results.map((r) => r.ms).sort((a, b) => a - b);
console.log(`\n${model}, prompt ${GRADER_VERSION}: ${count('ok')}/${results.length} as expected, ${count('too strict')} too strict, ${count('too lenient')} too lenient, ${count('failed')} failed`);
console.log(`Average ${Math.round(sum('input') / results.length)} tokens in, ${Math.round(sum('output') / results.length)} out; median ${(times[times.length >> 1] / 1000).toFixed(1)} s`);
mkdirSync('eval-results', { recursive: true });
writeFileSync(`eval-results/${GRADER_VERSION}-${model}.json`, JSON.stringify(results, null, 2));
process.exitCode = count('ok') === results.length ? 0 : 1;
