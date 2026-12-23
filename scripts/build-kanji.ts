// Rebuilds src/data/*.json from the three openly licensed sources. See src/data/README.md.
//   npm run build:kanji -- <folder holding the three unpacked files>
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const folder = process.argv[2];
if (!folder) throw new Error('Give the folder that holds the unpacked files.');
const read = (name: RegExp) => {
  const file = readdirSync(folder, { recursive: true }).map(String).find((f) => name.test(f));
  if (!file) throw new Error(`No file matching ${name} in ${folder}`);
  return readFileSync(join(folder, file), 'utf8');
};

interface Kanjidic { characters: { literal: string; misc: { grade: number | null; frequency: number | null }; readingMeaning: { groups: { readings: { type: string; value: string }[]; meanings: { value: string }[] }[] } | null }[] }
interface JMdict { words: { id: string; kanji: { common: boolean; text: string; tags: string[] }[]; kana: { common: boolean; text: string; tags: string[]; appliesToKanji: string[] }[]; sense: { partOfSpeech: string[]; misc: string[]; gloss: { text: string }[] }[] }[] }

// Every other meaning, by kanji or by JMdict id. Never shown: only accepted when typed. Notes in place of a meaning are too long to be typed.
const meanings: Record<string, string> = {};
const accept = (key: string, shown: string[], all: string[]) => {
  const rest = [...new Set(all)].filter((m) => !shown.includes(m) && m.length <= 40 && !m.includes(';')).join('; ');
  if (rest) meanings[key] = rest;
};

// KANJIDIC2: the everyday (jōyō) kanji, with two meanings, the readings, the school grade and the place in a newspaper frequency list.
const kanji: Record<string, [meaning: string, readings: string, grade: number, rank: number]> = {};
for (const { literal, misc, readingMeaning } of (JSON.parse(read(/^.*kanjidic2-en.*\.json$/)) as Kanjidic).characters) {
  if (!misc.grade || misc.grade > 8) continue;
  const groups = readingMeaning?.groups ?? [];
  const readings = groups.flatMap((g) => g.readings).filter((r) => r.type === 'ja_on' || r.type === 'ja_kun').map((r) => r.value.replace(/^-|-$/g, ''));
  kanji[literal] = [groups.flatMap((g) => g.meanings).slice(0, 2).map((m) => m.value).join(', '), [...new Set(readings)].slice(0, 10).join('、'), misc.grade, misc.frequency ?? 2501];
  const all = groups.flatMap((g) => g.meanings).map((m) => m.value);
  accept(literal, all.slice(0, 2), all);
}

// KanjiVG: the first named parts inside each kanji.
const SAME: Record<string, string> = { '𠂊': '⺈', '飠': '食', '⻞': '食', '辶': '⻌' }; // one name for each shape
const parts: Record<string, string> = {};
for (const [, code, body] of read(/^.*kanjivg.*\.xml$/).matchAll(/<kanji id="kvg:kanji_([0-9a-f]{5})">([\s\S]*?)<\/kanji>/g)) {
  const self = String.fromCodePoint(parseInt(code, 16));
  if (!kanji[self]) continue;
  const found = new Set<string>();
  let depth = 0;
  let inside = 0; // the depth of the part being skipped over; 0 = none
  for (const [tag, attributes] of body.matchAll(/<g\b([^>]*)>|<\/g>/g)) {
    if (tag === '</g>') { if (depth === inside) inside = 0; depth--; continue; }
    depth++;
    const element = /kvg:element="([^"]+)"/.exec(attributes)?.[1];
    if (!inside && element && element !== self) { found.add(SAME[element] ?? element); inside = depth; }
  }
  if (found.size > 1) parts[self] = [...found].join(' ');
}

// JMdict: common words that start with a kanji (not phrases such as 雨が降る), and how each one changes when conjugated.
const HAN = /\p{Script=Han}/u;
const words: [id: string, text: string, reading: string, meaning: string, kind: string, also?: string][] = [];
for (const w of (JSON.parse(read(/^.*jmdict-eng-common.*\.json$/)) as JMdict).words) {
  const sense = w.sense[0];
  const pos = sense.partOfSpeech;
  const kind = pos.some((p) => p.startsWith('v1')) ? '1' : pos.some((p) => p.startsWith('v5')) ? '5' : pos.includes('vk') ? 'k' : pos.some((p) => p.startsWith('adj-i')) ? 'i' : '';
  for (const k of w.kanji.filter((k) => k.common && HAN.test(k.text[0]) && [...k.text].every((c) => !HAN.test(c) || c === '々' || kanji[c]))) {
    const [kana, ...others] = w.kana.filter((r) => (r.appliesToKanji.includes('*') || r.appliesToKanji.includes(k.text)) && !r.tags.includes('sk')).sort((a, b) => Number(b.common) - Number(a.common));
    if (kana?.common && !/が/.test(k.text)) words.push([w.id, k.text, kana.text, sense.gloss.slice(0, 2).map((g) => g.text).join('; '), kind, ...(others.length ? [others.map((o) => o.text).join('、')] as [string] : [] as [])]);
    if (words.at(-1)?.[0] === w.id) accept(w.id, sense.gloss.slice(0, 2).map((g) => g.text), w.sense.flatMap((s) => s.gloss).map((g) => g.text));
  }
}

const save = (name: string, rows: string[], [open, close]: string) => writeFileSync(`src/data/${name}.json`, `${open}\n${rows.join(',\n')}\n${close}\n`);
const entries = (o: Record<string, unknown>) => Object.entries(o).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`);
save('kanji', entries(kanji), '{}');
save('parts', entries(parts), '{}');
save('meanings', entries(meanings), '{}');
save('words', words.map((w) => JSON.stringify(w)), '[]');
console.log(`${Object.keys(kanji).length} kanji, ${Object.keys(parts).length} with parts, ${words.length} words`);
