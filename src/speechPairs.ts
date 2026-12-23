import { hiragana } from './grading.js';

type Row = [right: string, rightKana: string, wrong: string, wrongKana: string, rightMark: RegExp, wrongMark: RegExp];

// Each pair differs by one deliberate mistake. The marks find that spot in a transcript,
// in kanji or hiragana (は and を also as they sound). Written by an AI model, not yet checked by a person.
// The second set: the first one chose the transcriber, so it cannot also confirm it. Results of both are in PROGRESS.md.
const ROWS: Row[] = [
  // て, た and other verb endings, where transcribers corrected the most
  ['靴下を脱いで', 'くつしたをぬいで', '靴下を脱ぎて', 'くつしたをぬぎて', /(脱|ぬ)いで/, /(脱|ぬ)ぎっ?て/],
  ['おもちゃを貸して', 'おもちゃをかして', 'おもちゃを貸すて', 'おもちゃをかすて', /(貸|か)して/, /(貸|か)すて/],
  ['絵本を読んであげる', 'えほんをよんであげる', '絵本を読みてあげる', 'えほんをよみてあげる', /(読|よ)んで/, /(読|よ)みて/],
  ['ゆっくり歩いてね', 'ゆっくりあるいてね', 'ゆっくり歩きてね', 'ゆっくりあるきてね', /(歩|ある)いて/, /(歩|ある)きて/],
  ['お水をもう飲んだ？', 'おみずをもうのんだ？', 'お水をもう飲みた？', 'おみずをもうのみた？', /(飲|の)んだ/, /(飲|の)みた/],
  ['そろそろ帰ろう', 'そろそろかえろう', 'そろそろ帰よう', 'そろそろかえよう', /(帰|かえ)ろう/, /(帰|かえ|変え|替え)よ/],
  ['ご飯を食べよう', 'ごはんをたべよう', 'ご飯を食べろう', 'ごはんをたべろう', /(食|た)べよう/, /(食|た)べろう/],
  ['熱いから触らないで', 'あついからさわらないで', '熱いから触るないで', 'あついからさわるないで', /(触|さわ)らない/, /(触|さわ)るない/],
  ['お店で走らないで', 'おみせではしらないで', 'お店で走りないで', 'おみせではしりないで', /(走|はし)らない/, /(走|はし)りない/],
  ['終わったら遊ぼう', 'おわったらあそぼう', '終わるたら遊ぼう', 'おわるたらあそぼう', /(終わ|おわ)ったら/, /(終わ|おわ)るたら/],
  ['早く寝ないと疲れるよ', 'はやくねないとつかれるよ', '早く寝るないと疲れるよ', 'はやくねるないとつかれるよ', /(寝|ね)ないと/, /(寝|ね)るないと/],
  // adjectives
  ['まだ眠くないよ', 'まだねむくないよ', 'まだ眠いないよ', 'まだねむいないよ', /(眠|ねむ)くない/, /(眠|ねむ)いない/],
  ['公園は楽しかったね', 'こうえんはたのしかったね', '公園は楽しいだったね', 'こうえんはたのしいだったね', /(楽|たの)しかった/, /(楽|たの)しいだった/],
  ['赤い車が来たよ', 'あかいくるまがきたよ', '赤いの車が来たよ', 'あかいのくるまがきたよ', /(赤|あか)い(車|くるま)/, /(赤|あか)いの/],
  ['きれいな花だね', 'きれいなはなだね', 'きれいの花だね', 'きれいのはなだね', /(綺麗|きれい)な/, /(綺麗|きれい)の/],
  // particles
  ['椅子に座ってね', 'いすにすわってね', '椅子で座ってね', 'いすですわってね', /(椅子|いす)に/, /(椅子|いす)で/],
  ['手をつなごう', 'てをつなごう', '手につなごう', 'てにつなごう', /(手|て)[をお](つな|繋)/, /(手|て)に(つな|繋)/],
  ['雪が降ってるよ', 'ゆきがふってるよ', '雪を降ってるよ', 'ゆきをふってるよ', /(雪|ゆき)が/, /(雪|ゆき)[をお]/],
  ['一人でできたね', 'ひとりでできたね', '一人にできたね', 'ひとりにできたね', /(一人|1人|ひとり)で/, /(一人|1人|ひとり)に/],
  ['お茶が飲みたいです', 'おちゃがのみたいです', 'お茶に飲みたいです', 'おちゃにのみたいです', /(茶|ちゃ)[がをお]/, /(茶|ちゃ)に/],
];

export interface Clip { id: string; pair: number; mistake: boolean; text: string; kana: string }

/** Two passes, so the two halves of a pair are never read back to back. Half of each pass has the mistake. */
export const CLIPS: Clip[] = [0, 1].flatMap((pass) => ROWS.map((row, pair) => {
  const mistake = (pair + pass) % 2 === 1;
  return { id: `${pair}${mistake ? 'x' : 'o'}`, pair, mistake, text: row[mistake ? 2 : 0], kana: row[mistake ? 3 : 1] };
}));

export type Heard = 'right' | 'wrong' | 'unclear';

/** Which form the transcript shows at the spot that matters. */
export function whatWasHeard(pair: number, transcript: string): Heard {
  const text = hiragana(transcript);
  const [, , , , right, wrong] = ROWS[pair];
  if (right.test(text) === wrong.test(text)) return 'unclear';
  return right.test(text) ? 'right' : 'wrong';
}

export interface Summary { kept: number; fixed: number; fair: number; falseError: number; unclear: number }

/** `heard` holds the final judgement for each clip id. */
export function summarize(heard: Record<string, Heard>): Summary {
  const count = (mistake: boolean, value: Heard) => CLIPS.filter((c) => c.mistake === mistake && heard[c.id] === value).length;
  return {
    kept: count(true, 'wrong'), fixed: count(true, 'right'),
    fair: count(false, 'right'), falseError: count(false, 'wrong'),
    unclear: count(true, 'unclear') + count(false, 'unclear'),
  };
}
