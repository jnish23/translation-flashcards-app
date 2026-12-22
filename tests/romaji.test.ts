import { test } from 'node:test';
import assert from 'node:assert/strict';
import { romajiToKana } from '../src/romaji';

const type = (text: string) => [...text].reduce((value, key) => romajiToKana(value + key, true), '');

const WORDS: [string, string][] = [
  ['konnichiwa', 'こんにちわ'], ['konnnichiwa', 'こんにちわ'], ['onna', 'おんな'], ['minna', 'みんな'], ['sannin', 'さんにん'],
  ['hon', 'ほん'], ['honn', 'ほん'], ['honnwo', 'ほんを'], ["hon'ya", 'ほんや'], ["kin'en", 'きんえん'], ['kinen', 'きねん'], ['konnyaku', 'こんにゃく'],
  ['kitte', 'きって'], ['matcha', 'まっちゃ'], ['shimbun', 'しんぶん'], ['ra-men', 'らーめん'], ['ja', 'じゃ'], ['ryokou', 'りょこう'],
  ['atsui kara, fuufuu shite ne', 'あつい から, ふうふう して ね'], ['hon wo yomu', 'ほん を よむ'], ['Atsui', 'あつい'],
  ['LINEkoukan', 'LINEこうかん'], ['ライオンneteru', 'ライオンねてる'], ['寒いkara', '寒いから'], ['ごはん食べよう。', 'ごはん食べよう。'], ['5fun', '5ふん'],
];

test('romaji becomes the same kana whether typed letter by letter or all at once', () => {
  for (const [romaji, kana] of WORDS) {
    assert.equal(romajiToKana(type(romaji)), kana, `typed ${romaji}`);
    assert.equal(romajiToKana(romaji), kana, `whole ${romaji}`);
  }
});

test('while typing, an unfinished syllable stays in letters', () => {
  assert.deepEqual(['k', 'ky', 'kya', 'hon', 'honn', 'honni'].map(type), ['k', 'ky', 'きゃ', 'ほn', 'ほんn', 'ほんに']);
});
