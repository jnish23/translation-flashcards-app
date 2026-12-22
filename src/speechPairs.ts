import { hiragana } from './grading.js';

type Row = [right: string, rightKana: string, wrong: string, wrongKana: string, rightMark: RegExp, wrongMark: RegExp];

// Each pair differs by one deliberate mistake. The marks find that spot in a transcript,
// in kanji or hiragana (は and を also as they sound). Written by an AI model, not yet checked by a person.
const ROWS: Row[] = [
  // particles
  ['公園で遊びました', 'こうえんであそびました', '公園に遊びました', 'こうえんにあそびました', /(公園|こうえん)で/, /(公園|こうえん)に/],
  ['電車に乗ります', 'でんしゃにのります', '電車を乗ります', 'でんしゃをのります', /(電車|でんしゃ)に/, /(電車|でんしゃ)[をお]/],
  ['七時に起きました', 'しちじにおきました', '七時で起きました', 'しちじでおきました', /(時|じ|7)に/, /(時|じ|7)で/],
  ['友達に会いました', 'ともだちにあいました', '友達を会いました', 'ともだちをあいました', /(友達|友だち|ともだち)に/, /(友達|友だち|ともだち)[をお]/],
  ['お風呂に入ります', 'おふろにはいります', 'お風呂を入ります', 'おふろをはいります', /(風呂|ふろ)に/, /(風呂|ふろ)[をお]/],
  ['日本に住んでいます', 'にほんにすんでいます', '日本で住んでいます', 'にほんですんでいます', /(日本|にほん)に/, /(日本|にほん)で/],
  ['子どもが熱を出しました', 'こどもがねつをだしました', '子どもが熱に出しました', 'こどもがねつにだしました', /(熱|ねつ)[をお]/, /(熱|ねつ)に/],
  ['犬が好きです', 'いぬがすきです', '犬を好きです', 'いぬをすきです', /(犬|いぬ)が/, /(犬|いぬ)[をお]/],
  ['日本語がわかります', 'にほんごがわかります', '日本語をわかります', 'にほんごをわかります', /(語|ご)(が|わ)/, /(語|ご)[をお]/], // 日本語わかります hides the mistake too
  ['バスで来ました', 'バスできました', 'バスを来ました', 'バスをきました', /ばすで/, /ばす[をお]/],
  ['誰が来ましたか', 'だれがきましたか', '誰は来ましたか', 'だれはきましたか', /(誰|だれ)が/, /(誰|だれ)[はわ]/],
  ['息子は二歳です', 'むすこはにさいです', '息子を二歳です', 'むすこをにさいです', /(息子|むすこ)[はわ]/, /(息子|むすこ)[をお]/],
  // verb and adjective forms
  ['朝ごはんを食べました', 'あさごはんをたべました', '朝ごはんを食べるました', 'あさごはんをたべるました', /(食|た)べました/, /べるました/],
  ['きのうは寒かったです', 'きのうはさむかったです', 'きのうは寒いでした', 'きのうはさむいでした', /(寒|さむ)かった/, /(寒|さむ)いでし/],
  ['この本は面白くないです', 'このほんはおもしろくないです', 'この本は面白いじゃないです', 'このほんはおもしろいじゃないです', /(白|しろ)くな/, /(白|しろ)い(じゃ|では)/],
  ['ここは静かじゃないです', 'ここはしずかじゃないです', 'ここは静かくないです', 'ここはしずかくないです', /(静|しず)か(じゃ|では)/, /(静|しず)かく/],
  ['靴を履いてください', 'くつをはいてください', '靴を履きてください', 'くつをはきてください', /(履|は|穿)いて/, /(履|は|穿)きて/],
  ['ちょっと待ってください', 'ちょっとまってください', 'ちょっと待ちてください', 'ちょっとまちてください', /(待|ま)って/, /(待|ま)ちて/],
  ['手を洗ってください', 'てをあらってください', '手を洗いてください', 'てをあらいてください', /(洗|あら)って/, /(洗|あら)いて/],
  ['早く寝てください', 'はやくねてください', '早い寝てください', 'はやいねてください', /(早|速|はや)く/, /(早|速|はや)い/],
  ['友達と話しました', 'ともだちとはなしました', '友達と話すました', 'ともだちとはなすました', /(話|はな)しました/, /(話|はな)すました/],
  ['静かな公園です', 'しずかなこうえんです', '静かの公園です', 'しずかのこうえんです', /(静|しず)かな/, /(静|しず)かの/],
  ['新しい靴を買いました', 'あたらしいくつをかいました', '新しいの靴を買いました', 'あたらしいのくつをかいました', /しい(靴|くつ)/, /しいの/],
  ['雨が降ったら帰ります', 'あめがふったらかえります', '雨が降るたら帰ります', 'あめがふるたらかえります', /(降|ふ)ったら/, /(降|ふ)るたら/],
  ['きのうは学校に行きませんでした', 'きのうはがっこうにいきませんでした', 'きのうは学校に行くませんでした', 'きのうはがっこうにいくませんでした', /(行|い)きません/, /(行|い)くません/],
  ['写真を撮ってもいいですか', 'しゃしんをとってもいいですか', '写真を撮るもいいですか', 'しゃしんをとるもいいですか', /(撮|取|と)って/, /(撮|取|と)るも/],
  ['寝る前に歯を磨きます', 'ねるまえにはをみがきます', '寝た前に歯を磨きます', 'ねたまえにはをみがきます', /(寝|ね)る(前|まえ)/, /(寝|ね)た(前|まえ)/],
  ['高いから買いません', 'たかいからかいません', '高いだから買いません', 'たかいだからかいません', /(高|たか)いから/, /(高|たか)いだから/],
  ['雨だから行けません', 'あめだからいけません', '雨から行けません', 'あめからいけません', /(雨|あめ)だから/, /(雨|あめ)から/],
  ['子どもが三人います', 'こどもがさんにんいます', '子どもが三人あります', 'こどもがさんにんあります', /います$/, /あります$/],
];

/** General models that can be told to write sounds, tried on the same recordings. */
export const RIVALS = { 'gemini-helium': 'Gemini Helium', 'gemini-3.5-flash-lite': 'Gemini Flash-Lite' };
export type Rival = keyof typeof RIVALS;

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
