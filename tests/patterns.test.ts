import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hintFor, ratingFor } from '../src/grading';
import { cueFades, formForToday, formToRefresh, freshItems, freshSentence, knownForm, makeFits, nextForm, PATH, PATTERNS, patternItems, progressOf, requiredForm, startPattern, TRY } from '../src/patterns';
import { buildQueue, knownSchedule, newSchedule, setAside } from '../src/schedule';
import { HEARD, heardItems } from '../src/heard';
import { SCENES, TALKS, talkFor } from '../src/scenes';
import { starterItems } from '../src/starter';
import { type Collection, parseBackup, serializeBackup } from '../src/backup';
import type { Attempt } from '../src/types';

const items = PATTERNS.flatMap((p) => patternItems(p));

test('drills: ids are unique, readings are pure kana, and every one starts unverified', () => {
  assert.equal(new Set([...items, ...starterItems()].map((i) => i.id)).size, items.length + starterItems().length);
  for (const i of items) {
    assert.match(i.reading, /^[\p{Script=Hiragana}\p{Script=Katakana}ー、。？！]+$/u, i.id);
    assert.match(i.romaji, /^[a-z\s.,?!'-]+$/, `${i.id} ${i.romaji}`);
    // The kana written in the sentence must appear, in order, in its reading.
    assert.match(i.reading, new RegExp(i.kanji.replace(/[\p{Script=Han}]+/gu, '.+')), i.id);
    assert.equal(i.verified_by, null);
  }
  for (const p of PATTERNS) assert.ok(p.examples.length >= 3 && p.build.length >= 2, p.id);
});

test('sentences to hear and new sentences for old forms: unique ids, pure kana, unverified', () => {
  const more = [...heardItems(() => ''), ...freshItems()];
  assert.equal(new Set([...items, ...starterItems(), ...more].map((i) => i.id)).size, items.length + starterItems().length + more.length);
  assert.equal(freshItems().length, PATTERNS.filter((p) => !p.register).length);
  const lines = [...HEARD.values(), ...SCENES.flatMap((s) => [s.opener, s.other]), ...TALKS.map((s) => s.opener)].map((l) => ({ id: l.english, kanji: l.japanese, reading: l.reading }));
  for (const i of [...more, ...lines]) {
    assert.match(i.reading, /^[\p{Script=Hiragana}\p{Script=Katakana}ー、。？！「」]+$/u, i.id);
    assert.match(i.reading, new RegExp(i.kanji.replace(/[\p{Script=Han}\d]+/gu, '.+')), i.id);
  }
  assert.ok(more.every((i) => i.verified_by === null && i.pattern === null && i.romaji));
});

test('there is a talk on two days a week, a different one each time', () => {
  const days = Array.from({ length: 21 }, (_, i) => talkFor(new Date(2026, 11, 20 + i))?.id);
  assert.equal(days.filter(Boolean).length, 6);
  assert.equal(new Set(days.filter(Boolean)).size, 6);
});

test('tone drills ask for no form; grammar drills do, and avoiding the form means Again', () => {
  const by = (id: string) => requiredForm(items.find((i) => i.pattern === id)!);
  assert.equal(by('tara'), '〜たら');
  assert.equal(by('r-wait'), null);
  assert.equal(requiredForm(starterItems()[0]), null);
  assert.equal(ratingFor({ conveys_intent: true, issues: [], uses_required_form: false }), 'again');
  assert.equal(ratingFor({ conveys_intent: true, issues: [] }), 'good'); // a grade from before drills
});

// An independent check of the words to change in a lesson: the forms are worked out here from the verb's class.
const A = 'わかがさたなばまら', I = 'いきぎしちにびみり', E = 'えけげせてねべめれ', O = 'おこごそとのぼもろ', U = 'うくぐすつぬぶむる';
const TE: Record<string, string> = { う: 'って', つ: 'って', る: 'って', む: 'んで', ぶ: 'んで', ぬ: 'んで', く: 'いて', ぐ: 'いで', す: 'して' };
const ICHIDAN = new Set(['あける', 'みる', 'なげる', 'ねる', 'たべる', 'きる', 'しらべる', 'かんがえる', 'できる']);
function shapes(v: string) {
  if (v === 'する') return { nai: 'しな', te: 'して', stem: 'し', vol: 'しよう', can: 'できる', ba: 'すれば', let: 'させる' };
  const stem = v.slice(0, -1);
  if (ICHIDAN.has(v)) return { nai: `${stem}な`, te: `${stem}て`, stem, vol: `${stem}よう`, can: `${stem}られる`, ba: `${stem}れば`, let: `${stem}させる` };
  const at = U.indexOf(v.at(-1)!);
  return { nai: `${stem}${A[at]}な`, te: stem + TE[v.at(-1)!], stem: stem + I[at], vol: `${stem}${O[at]}う`, can: `${stem}${E[at]}る`, ba: `${stem}${E[at]}ば`, let: `${stem}${A[at]}せる` };
}
const past = (te: string) => te.replace(/て$/, 'た').replace(/で$/, 'だ');
const BUILD: Record<string, (v: string) => string> = {
  naide: (v) => `${shapes(v).nai}いで`, temoii: (v) => `${shapes(v).te}もいい`, chadame: (v) => shapes(v).te.replace(/て$/, 'ちゃ').replace(/で$/, 'じゃ') + 'だめ', you: (v) => shapes(v).vol,
  tekara: (v) => `${shapes(v).te}から`, tara: (v) => `${past(shapes(v).te)}ら`, nakya: (v) => `${shapes(v).nai}きゃ`, temiru: (v) => `${shapes(v).te}みる`, tekureru: (v) => `${shapes(v).te}くれる`,
  chau: (v) => shapes(v).te.replace(/て$/, 'ちゃう').replace(/で$/, 'じゃう'), sugiru: (v) => (v.endsWith('い') ? v.slice(0, -1) : shapes(v).stem) + 'すぎる', sou: (v) => (v.endsWith('い') ? v.slice(0, -1) : shapes(v).stem) + 'そう',
  eru: (v) => shapes(v).can, younaru: (v) => `${v}ようになる`, takoto: (v) => `${past(shapes(v).te)}ことがある`, houga: (v) => `${past(shapes(v).te)}ほうがいい`, teoku: (v) => `${shapes(v).te}おく`,
  nagara: (v) => `${shapes(v).stem}ながら`, mitai: (v) => `${v}みたい`, ba: (v) => (v.endsWith('い') ? `${v.slice(0, -1)}ければ` : shapes(v).ba), noni: (v) => (v === 'しずか' ? 'しずかなのに' : `${v}のに`), saseru: (v) => shapes(v).let,
};

test('lesson words are built correctly, by voice or with kanji, and a wrong form is not accepted', () => {
  for (const p of PATTERNS) {
    assert.equal(!!p.make, !p.register, p.id);
    assert.equal(!!p.wrong, !p.register, p.id);
    if (p.wrong) assert.equal(new Set([...p.wrong, p.examples[0][2]]).size, 3);
    for (const word of p.make ?? []) {
      const [text, reading, , answer, answerReading] = word;
      assert.equal(answerReading, BUILD[p.id](reading), `${p.id} ${text}`);
      assert.match(answerReading, new RegExp(`^${answer.replace(/[\p{Script=Han}]+/gu, '.+')}$`), answer);
      for (const ok of [answer, answerReading, `${answerReading}ね。`, `${answer}よ`]) assert.ok(makeFits(ok, word), ok);
      for (const bad of ['', reading, `${answerReading}か`, answerReading.slice(0, -1)]) assert.ok(!makeFits(bad, word), `${p.id} ${bad}`);
    }
  }
});

test('a new day starts with one of the learner\'s own phrases, then a drill, then the starter set, and it survives a backup', () => {
  const mine = patternItems(PATTERNS[0]);
  const own = { ...starterItems()[0], id: 'own', source: 'ai' as const };
  const all = [...starterItems(), ...mine, own];
  const schedules = all.map((i) => newSchedule(i.id, 'production', i.created_at));
  const now = new Date(Date.now() + 1000);
  assert.deepEqual(buildQueue(all, schedules, [], now).map((s) => s.item_id), ['own', ...mine.map((i) => i.id)]);
  const second = { ...own, id: 'own2' };
  const said = [{ item_id: 'own', scheduled: true, was_new: true, at: now.toISOString() } as Attempt];
  assert.equal(buildQueue([...all, second], [...schedules, newSchedule('own2', 'production', own.created_at)], said, now)[0].item_id, mine[0].id); // one a day
  const full = { items: mine, schedules, attempts: [] };
  assert.deepEqual(parseBackup(serializeBackup(full)), full);
});

const at = (day: number) => new Date(2026, 11, 22 + day, 9);
const none: Collection = { items: starterItems(), schedules: starterItems().map((i) => newSchedule(i.id, 'production', at(-1).toISOString())), attempts: [] };
const teach = (data: Collection, day: number, form = nextForm(data)!): Collection => {
  const added = startPattern(form, data, at(day).getTime() - 1000);
  return { ...data, items: [...data.items, ...added.items], schedules: [...data.schedules, ...added.schedules] };
};
const know = (data: Collection, day: number, form = nextForm(data)!): Collection => {
  const added = knownForm(form, data, at(day).getTime());
  return { ...data, items: [...data.items, ...added.items], schedules: [...data.schedules, ...added.schedules] };
};
const naide = [1, 2, 3, 4].map((n) => `pattern-naide-${n}`);

test('a lesson puts two sentences in today, the one it ends with first, and the others in the days after', () => {
  const data = teach(none, 0);
  const drills = (day: number) => buildQueue(data.items, data.schedules, [], at(day)).map((s) => s.item_id).filter((id) => naide.includes(id));
  assert.deepEqual(drills(0), [naide[2], naide[1]]);
  assert.deepEqual([drills(1).length, drills(2).length, drills(4).length], [2, 3, 4]);
  assert.deepEqual(progressOf(PATTERNS[0], data), { state: 'learning', remembered: 0, total: 4 });
});

test('one lesson a day, however many forms are known already; and never more than three being learned', () => {
  assert.equal(formForToday(none, at(0))?.id, 'naide');
  const known = know(none, 0);
  assert.equal(progressOf(PATTERNS[0], known).state, 'done'); // one sentence is enough
  assert.equal(formForToday(known, at(0))?.id, 'temoii');
  assert.equal(formForToday(know(known, 0), at(0))?.id, 'chadame');
  assert.equal(formForToday(teach(know(known, 0), 0), at(0)), null); // the lesson ends it for the day
  let data = teach(none, 0);
  assert.equal(formForToday(data, at(0)), null);
  data = teach(teach(data, 1), 2);
  assert.equal(formForToday(data, at(3)), null);
  data = { ...data, schedules: data.schedules.map((s) => (s.item_id.startsWith('pattern') ? { ...knownSchedule(s.item_id, 'production', at(2)), stability: naide.slice(0, 3).includes(s.item_id) ? 5 : 1 } : s)) };
  assert.equal(formForToday(data, at(3))?.id, 'r-wait');
});

test('nothing new while many reviews wait, and a deleted form is not taught again', () => {
  const late = Array.from({ length: 20 }, (_, i) => ({ ...starterItems()[0], id: `late${i}` }));
  const behind = { ...none, items: [...none.items, ...late], schedules: [...none.schedules, ...late.map((i) => knownSchedule(i.id, 'production', at(-60)))] };
  assert.equal(formForToday(behind, at(0)), null);
  assert.equal(formForToday({ ...behind, items: behind.items.map((i) => (i.id.startsWith('late') ? { ...i, deleted: true } : i)) }, at(0))?.id, 'naide');
  const data = teach(none, 0);
  const gone = { ...data, items: data.items.map((i) => (i.pattern ? { ...i, deleted: true } : i)) };
  assert.equal(nextForm(gone)?.id, 'temoii');
  assert.ok(startPattern(PATTERNS[0], gone).items.every((i) => i.updated_at > '2026')); // chosen by hand again: newer than the deletion
  assert.ok(startPattern(PATTERNS[0], none).items.every((i) => i.updated_at < '1971')); // otherwise a correction on another device wins
});

test('every form and tone drill is on the path once, with tone drills between the forms', () => {
  assert.deepEqual(new Set(PATH), new Set(PATTERNS));
  assert.equal(PATH.length, PATTERNS.length);
  assert.deepEqual(PATH.flatMap((p, i) => (p.register ? [i] : [])), [3, 7, 11, 15]);
});

test('a form that went wrong this week is offered as a refresher, on a later day without new grammar', () => {
  const missed = (day: number, rating: 'again' | 'good', n = 0) => ({ item_id: naide[n], at: at(day).toISOString(), rating }) as Attempt;
  const data = teach(none, 0);
  const id = (attempts: Attempt[], day: number) => formToRefresh({ ...data, attempts }, at(day))?.id;
  assert.equal(id([missed(1, 'again')], 2), 'naide');
  assert.equal(id([missed(1, 'again')], 1), undefined); // not straight after the miss
  assert.equal(id([missed(1, 'again'), missed(3, 'good', 1)], 4), undefined);
  assert.equal(id([missed(1, 'again')], 9), undefined);
  assert.equal(id([], 2), undefined);
});

test('a full day stays full: answering the reviews does not make room for a new form', () => {
  const late = Array.from({ length: 30 }, (_, i) => ({ ...starterItems()[0], id: `late${i}` }));
  const schedules = [...none.schedules, ...late.map((i) => knownSchedule(i.id, 'production', at(-60)))];
  const answered = (n: number, was_new = false) => late.slice(0, n).map((i) => ({ item_id: i.id, scheduled: true, was_new, at: at(0).toISOString() }) as Attempt);
  const day = { ...none, items: [...none.items, ...late], schedules };
  for (const n of [0, 16, 25, 30]) assert.equal(formForToday({ ...day, attempts: answered(n) }, at(0)), null, String(n));
  assert.equal(formForToday({ ...none, items: day.items, attempts: answered(5, true) }, at(0)), null); // the five new ones are used up
  assert.equal(formForToday({ ...none, items: day.items, attempts: answered(3, true) }, at(0))?.id, 'naide');
});

test('a form skipped as known gets its lesson once its one sentence is forgotten', () => {
  const known = know(know(none, 0), 0);
  const forgot = { ...known, attempts: [{ item_id: naide[TRY], scheduled: true, was_new: false, rating: 'again', at: at(30).toISOString() } as Attempt] };
  assert.equal(formForToday(known, at(31))?.id, 'chadame');
  assert.equal(formForToday(forgot, at(31))?.id, 'naide');
  assert.equal(formForToday(teach(forgot, 31, PATTERNS[0]), at(32))?.id, 'chadame');
  // Taught, and then all but one sentence deleted: that is not the same, and the deleted ones must stay away.
  const taught = teach(none, 0, PATTERNS[0]);
  const pruned = { ...taught, items: taught.items.map((i) => (i.pattern && i.id !== naide[TRY] ? { ...i, deleted: true } : i)), attempts: forgot.attempts };
  assert.notEqual(formForToday(pruned, at(31))?.id, 'naide');
});

test('a hint never gives the answer away', () => {
  assert.deepEqual(['たべる？', 'ちょっとまっててね。', 'あ、おちちゃったね。', 'はい'].map(hintFor), ['た', 'ちょっ', 'あお', 'は']);
  for (const i of [...items, ...starterItems()]) assert.ok(hintFor(i.reading).length <= 3 && hintFor(i.reading).length * 2 < i.reading.length, i.reading);
});

test('building a word: what the lesson itself teaches is accepted, and the classic mistake is not', () => {
  const word = (id: string, n: number) => PATTERNS.find((p) => p.id === id)!.make![n];
  for (const [id, n, typed] of [['nakya', 0, '寝なきゃいけない'], ['chau', 1, 'こぼしちゃった'], ['younaru', 0, '話せるようになった'], ['teoku', 0, '作っとく'], ['houga', 0, '寝た方がいいよ'], ['sugiru', 0, '飲み過ぎる'], ['takoto', 0, '食べた事がある'], ['chadame', 0, '押しちゃ駄目だよ'], ['temoii', 0, '見ても良いよ'], ['sou', 0, 'たのしそうだね']] as const) assert.ok(makeFits(typed, word(id, n)), typed);
  for (const [id, n, typed] of [['eru', 0, 'のめるだよ'], ['sugiru', 0, 'のみすぎるだよ'], ['temoii', 0, 'みてもいいだよ']] as const) assert.ok(!makeFits(typed, word(id, n)), typed);
});

test('a learned form is no longer named, and gives one new sentence at a time', () => {
  const now = new Date(2026, 11, 22, 9);
  const tara = patternItems(PATTERNS.find((p) => p.id === 'tara')!);
  const naide = patternItems(PATTERNS.find((p) => p.id === 'naide')!);
  assert.ok(cueFades(tara[0], 7, tara));
  assert.ok(!cueFades(tara[0], 6.9, tara) && !cueFades(tara[0], null, tara));
  assert.ok(!cueFades(tara[0], 30, [tara[0]])); // the one check of a form marked as known names it
  const tone = PATTERNS.find((p) => p.register)!;
  assert.ok(!cueFades(patternItems(tone)[0], 30, patternItems(tone)));

  const known = (list: typeof tara) => list.map((i) => ({ ...knownSchedule(i.id, 'production', now), stability: 30 }));
  assert.equal(freshSentence({ items: tara, schedules: tara.map((i) => newSchedule(i.id, 'production', now.toISOString())) }, now), null);
  const learned = { items: [...tara, ...naide], schedules: known([...tara, ...naide]) };
  const first = freshSentence(learned, now)!;
  assert.match(first.items[0].id, /^fresh-(tara|naide)$/);
  assert.equal(first.schedules[0].due_date, new Date(2026, 11, 23).toISOString());
  const withFirst = { items: [...learned.items, ...first.items], schedules: [...learned.schedules, ...first.schedules] };
  assert.equal(freshSentence(withFirst, now), null); // one still waiting
  const second = freshSentence({ ...withFirst, items: withFirst.items.map((i) => (i.id === first.items[0].id ? { ...i, deleted: true } : i)) }, now)!;
  assert.notEqual(second.items[0].id, first.items[0].id); // a deleted one never comes back
});

test('a sentence set aside does not hold its form back', () => {
  const now = new Date();
  const pattern = PATTERNS.find((p) => p.id === 'tara')!;
  const cards = patternItems(pattern);
  const schedules = cards.map((i, n) => (n ? setAside(newSchedule(i.id, 'production', now.toISOString()), now) : knownSchedule(i.id, 'production', now)));
  assert.equal(progressOf(pattern, { items: cards, schedules }).state, 'done');
});

test('a form that had its refresher this week is not refreshed again', () => {
  const cards = patternItems(PATTERNS.find((p) => p.id === 'tara')!);
  const attempts = [{ item_id: cards[0].id, rating: 'again', at: new Date(2026, 11, 21, 9).toISOString() } as Attempt];
  const now = new Date(2026, 11, 22, 9);
  assert.equal(formToRefresh({ items: cards, schedules: [], attempts }, now)?.id, 'tara');
  assert.equal(formToRefresh({ items: cards, schedules: [], attempts }, now, ['tara']), null);
});
