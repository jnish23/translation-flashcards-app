import { toRomaji } from 'wanakana';
import type { Collection } from './backup.js';
import { hiragana } from './grading.js';
import { buildQueue, dueReviews, isAside, knownIds, knownSchedule, newSchedule } from './schedule.js';
import type { Audience, Item, Schedule } from './types.js';

/** One word to change into the form. `also` holds other right answers, in kana. */
export type Make = [word: string, reading: string, gloss: string, answer: string, answerReading: string, ...also: string[]];
type Example = [audience: Audience, situation: string, english: string, kanji: string, reading: string, note?: string];

export interface Pattern {
  id: string;
  form: string;
  meaning: string;
  build: string[]; // the reusable parts, in order
  hook: string; // a short way to remember it
  register?: true; // one message for different listeners: the tone is the point, so no form is required
  wrong?: [string, string]; // what the first example could be mistaken for, for the opening guess
  make?: Make[]; // words to change in the lesson. Every grammar form has these; a tone drill has neither
  examples: Example[];
}

// Written by an AI model and not yet checked by a person, so every card starts as unverified.
// Ids are saved with cards: never rename one, and only add examples at the end.
// The order of the grammar forms is the order they are taught in: each one uses only shapes met before it, or explains its own.
export const PATTERNS: Pattern[] = [
  {
    id: 'naide', form: '〜ないで', meaning: "Please don't",
    build: ['Plain negative: 投げる → 投げない', 'Add で: 投げないで', 'Add ね to soften it'],
    hook: 'ない is "not". で leaves the sentence open, so it sounds like a request and not an order.',
    wrong: ["You didn't throw your food.", "It's okay to throw your food."],
    make: [
      ['触る', 'さわる', 'touch', '触らないで', 'さわらないで', '触らないでください', 'さわらないでください'],
      ['開ける', 'あける', 'open', '開けないで', 'あけないで', '開けないでください', 'あけないでください'],
      ['押す', 'おす', 'push', '押さないで', 'おさないで', '押さないでください', 'おさないでください'],
    ],
    examples: [
      ['child', 'Meals: food is flying', "Don't throw your food.", 'ごはん投げないでね。', 'ごはんなげないでね。'],
      ['child', 'In a shop', "Don't run inside the shop.", 'お店の中で走らないでね。', 'おみせのなかではしらないでね。'],
      ['child', 'At the zoo, by the fence', "Don't put your hand in there.", 'そこに手を入れないでね。', 'そこにてをいれないでね。'],
      ['friend', 'Your friend apologises for being late', "Don't worry about it.", '気にしないで。', 'きにしないで。', '気にする is "to let something bother you".'],
    ],
  },
  {
    id: 'temoii', form: '〜てもいい', meaning: "It's okay to / May I?",
    build: ['て form: 食べる → 食べて', 'Add も: 食べても', 'Add いい: 食べてもいい'],
    hook: 'Literally "even if you do it, it is good".',
    wrong: ['You have to eat it now.', "You mustn't eat it yet."],
    make: [
      ['見る', 'みる', 'look at', '見てもいい', 'みてもいい'],
      ['飲む', 'のむ', 'drink', '飲んでもいい', 'のんでもいい'],
      ['使う', 'つかう', 'use', '使ってもいい', 'つかってもいい'],
    ],
    examples: [
      ['child', 'Meals: the food has cooled down', 'You can eat it now.', 'もう食べてもいいよ。', 'もうたべてもいいよ。'],
      ['child', 'At the park, on the picnic sheet', 'You can take your shoes off here.', 'ここで靴脱いでもいいよ。', 'ここでくつぬいでもいいよ。'],
      ['friend', 'Making plans', 'Can I bring my kid?', '子ども連れて行ってもいい？', 'こどもつれていってもいい？'],
      ['stranger', 'At a park event', 'May I take a photo?', '写真を撮ってもいいですか？', 'しゃしんをとってもいいですか？'],
    ],
  },
  {
    id: 'chadame', form: '〜ちゃだめ', meaning: "You mustn't",
    build: ['て form: 触る → 触って', 'て becomes ちゃ, and で becomes じゃ: 触っちゃ, 飲んじゃ', 'Add だめ: 触っちゃだめ'],
    hook: 'The spoken squeeze of ては: "as for doing that, no good".',
    wrong: ["Try touching that. It's hot.", "You touched that. It's hot."],
    make: [
      ['押す', 'おす', 'push', '押しちゃだめ', 'おしちゃだめ'],
      ['投げる', 'なげる', 'throw', '投げちゃだめ', 'なげちゃだめ'],
      ['噛む', 'かむ', 'bite', '噛んじゃだめ', 'かんじゃだめ'],
    ],
    examples: [
      ['child', 'In the kitchen', "You mustn't touch that. It's hot.", '触っちゃだめだよ。熱いよ。', 'さわっちゃだめだよ。あついよ。'],
      ['child', 'Walking near cars', "You mustn't go out into the road.", '道路に出ちゃだめだよ。', 'どうろにでちゃだめだよ。'],
      ['child', 'Meals: climbing on the furniture', "You mustn't stand on the chair.", '椅子の上に立っちゃだめだよ。', 'いすのうえにたっちゃだめだよ。'],
      ['child', 'Bath time', "You mustn't drink the bath water.", 'お風呂のお湯、飲んじゃだめだよ。', 'おふろのおゆ、のんじゃだめだよ。', 'Hot water is お湯, not 水.'],
    ],
  },
  {
    id: 'you', form: '〜よう / 〜おう', meaning: "Let's",
    build: ['う verbs: change the last sound to its お version, then add う: 行く → 行こう', 'る verbs: る becomes よう: 食べる → 食べよう', 'する → しよう, 来る (くる) → 来よう (こよう)'],
    hook: 'う verbs move to a long お sound: "oh, let\'s!"',
    wrong: ['Did you put the toys away?', "You mustn't put the toys away."],
    make: [
      ['帰る', 'かえる', 'go home (an う verb)', '帰ろう', 'かえろう'],
      ['寝る', 'ねる', 'go to sleep', '寝よう', 'ねよう'],
      ['遊ぶ', 'あそぶ', 'play', '遊ぼう', 'あそぼう'],
    ],
    examples: [
      ['child', 'Tidying up', "Let's put the toys away.", 'おもちゃ片付けよう。', 'おもちゃかたづけよう。'],
      ['child', 'At the zoo', "Let's go and see the giraffe.", 'きりんさん見に行こう。', 'きりんさんみにいこう。'],
      ['child', 'In the car', "Let's sing together.", '一緒に歌おう。', 'いっしょにうたおう。'],
      ['friend', 'Saying goodbye', "Let's have lunch together sometime.", '今度一緒にお昼食べよう。', 'こんどいっしょにおひるたべよう。'],
    ],
  },
  {
    id: 'tekara', form: '〜てから', meaning: 'After doing, and only then',
    build: ['て form: はく → はいて', 'Add から: はいてから'],
    hook: 'から is "from": from the point where that is done.',
    wrong: ["Let's brush your teeth after we read a book.", "Let's read a book while we brush your teeth."],
    make: [
      ['食べる', 'たべる', 'eat', '食べてから', 'たべてから'],
      ['洗う', 'あらう', 'wash', '洗ってから', 'あらってから'],
      ['飲む', 'のむ', 'drink', '飲んでから', 'のんでから'],
    ],
    examples: [
      ['child', 'Bedtime', "Let's read a book after we brush your teeth.", '歯みがきしてから、絵本読もうね。', 'はみがきしてから、えほんよもうね。'],
      ['child', 'At the front door', "Let's go after you put your socks on.", '靴下はいてから行こうね。', 'くつしたはいてからいこうね。'],
      ['friend', 'Meeting up in the evening', "I'll come after my kid falls asleep.", '子どもが寝てから行くね。', 'こどもがねてからいくね。', 'Going to where the listener is uses 行く, not 来る.'],
      ['stranger', 'Small talk about the neighbourhood', 'We moved here after our child was born.', '子どもが生まれてから、引っ越してきました。', 'こどもがうまれてから、ひっこしてきました。'],
    ],
  },
  {
    id: 'tara', form: '〜たら', meaning: 'When, once, or if',
    build: ['Past plain form: 洗う → 洗った', 'Add ら: 洗ったら'],
    hook: 'Past form + ら: imagine it is already done, then say what comes next.',
    wrong: ["Let's wash our hands after the snack.", "You washed your hands, but there's no snack."],
    make: [
      ['食べる', 'たべる', 'eat', '食べたら', 'たべたら'],
      ['帰る', 'かえる', 'go home (an う verb)', '帰ったら', 'かえったら'],
      ['飲む', 'のむ', 'drink', '飲んだら', 'のんだら'],
    ],
    examples: [
      ['child', 'Before a snack', "Once you've washed your hands, let's have a snack.", '手を洗ったら、おやつ食べようね。', 'てをあらったら、おやつたべようね。'],
      ['child', 'On the toilet or potty', "Tell me when you're done.", '終わったら教えてね。', 'おわったらおしえてね。'],
      ['friend', 'Meeting up later', 'Message me when you get there.', '着いたら連絡してね。', 'ついたられんらくしてね。'],
      ['stranger', 'Making plans with another parent', 'If it rains tomorrow, shall we make it another day?', '明日雨が降ったら、別の日にしましょうか？', 'あしたあめがふったら、べつのひにしましょうか？'],
    ],
  },
  {
    id: 'nakya', form: '〜なきゃ', meaning: 'Have to',
    build: ['Plain negative: 帰る → 帰らない', 'ない becomes なきゃ: 帰らなきゃ', 'More complete: 帰らなきゃいけない'],
    hook: 'Short for "if I don\'t, it won\'t do". The second half is left unsaid.',
    wrong: ["We don't have to go home yet.", "Let's not go home yet."],
    make: [
      ['寝る', 'ねる', 'go to sleep', '寝なきゃ', 'ねなきゃ', '寝なきゃいけない', 'ねなきゃいけない'],
      ['買う', 'かう', 'buy', '買わなきゃ', 'かわなきゃ', '買わなきゃいけない', 'かわなきゃいけない'],
      ['する', 'する', 'do', 'しなきゃ', 'しなきゃ', 'しなきゃいけない'],
    ],
    examples: [
      ['child', 'Leaving the park', 'We have to go home now.', 'もう帰らなきゃね。', 'もうかえらなきゃね。'],
      ['child', 'Back from outside', 'We have to wash our hands.', '手を洗わなきゃね。', 'てをあらわなきゃね。'],
      ['friend', 'Ending a call', 'I have to go and pick up my kid.', '子どもを迎えに行かなきゃ。', 'こどもをむかえにいかなきゃ。'],
      ['stranger', 'Ending a chat at the park', "Sorry, I have to get going soon.", 'すみません、そろそろ行かなきゃいけないんです。', 'すみません、そろそろいかなきゃいけないんです。'],
    ],
  },
  {
    id: 'temiru', form: '〜てみる', meaning: 'Try doing it and see',
    build: ['て form: 食べる → 食べて', 'Add みる, which changes like any る verb: 食べてみて, 食べてみたい'],
    hook: 'みる is "see": do it and see.',
    wrong: ['You already had a bite.', "Don't eat it in one bite."],
    make: [
      ['着る', 'きる', 'put on', '着てみる', 'きてみる'],
      ['飲む', 'のむ', 'drink', '飲んでみる', 'のんでみる'],
      ['聞く', 'きく', 'ask', '聞いてみる', 'きいてみる'],
    ],
    examples: [
      ['child', 'Meals: a new food', 'Try a bite.', '一口食べてみて。', 'ひとくちたべてみて。'],
      ['child', 'At the playground', 'Do you want to try going down the slide?', 'すべり台、すべってみる？', 'すべりだい、すべってみる？'],
      ['child', 'Getting dressed', 'Try doing it by yourself.', '自分でやってみて。', 'じぶんでやってみて。'],
      ['stranger', 'Another parent recommends a park', "I'd like to try going there sometime.", '今度行ってみたいです。', 'こんどいってみたいです。'],
    ],
  },
  {
    id: 'tekureru', form: '〜てくれる', meaning: 'Do it for me',
    build: ['て form: 取る → 取って', 'Add くれる: 取ってくれる', 'Thanking: 取ってくれて、ありがとう'],
    hook: 'くれる points at me: the kindness comes my way.',
    wrong: ['May I take that?', 'Shall I pass you that?'],
    make: [
      ['開ける', 'あける', 'open', '開けてくれる', 'あけてくれる'],
      ['待つ', 'まつ', 'wait', '待ってくれる', 'まってくれる'],
      ['貸す', 'かす', 'lend', '貸してくれる', 'かしてくれる'],
    ],
    examples: [
      ['child', 'Tidying up together', 'Can you pass me that?', 'それ取ってくれる？', 'それとってくれる？'],
      ['child', 'After carrying the shopping', 'Thank you for helping.', '手伝ってくれてありがとう。', 'てつだってくれてありがとう。'],
      ['friend', 'Your hands are full', 'Can you hold this for a second?', 'ちょっとこれ持っててくれる？', 'ちょっとこれもっててくれる？', '持ってて is short for 持っていて, "be holding". 持ってくれる？ is closer to "can you carry it?"'],
      ['stranger', 'Leaving the park: their child played with yours', 'Thank you for playing with my child today.', '今日はうちの子と遊んでくれて、ありがとうございました。', 'きょうはうちのことあそんでくれて、ありがとうございました。', 'Past tense, because the playing is over. If the adult had done the playing, 遊んでくださって would be more respectful.'],
    ],
  },
  {
    id: 'chau', form: '〜ちゃう', meaning: 'End up doing, or do completely',
    build: ['て form: 忘れる → 忘れて', 'て becomes ちゃう, and で becomes じゃう: 忘れちゃう, 飲んじゃう', 'Usually in the past: 忘れちゃった', 'The full form is 〜てしまう'],
    hook: 'It is done, and there is no taking it back: "oops", or "all gone".',
    wrong: ["Oh, it's about to fall.", "Oh, don't drop it."],
    make: [
      ['寝る', 'ねる', 'fall asleep', '寝ちゃう', 'ねちゃう', 'ねてしまう', '寝てしまう', 'ねちゃった', '寝ちゃった', 'ねてしまった', '寝てしまった'],
      ['こぼす', 'こぼす', 'spill', 'こぼしちゃう', 'こぼしちゃう', 'こぼしてしまう', 'こぼしちゃった', 'こぼしてしまった'],
      ['飲む', 'のむ', 'drink', '飲んじゃう', 'のんじゃう', 'のんでしまう', '飲んでしまう', 'のんじゃった', '飲んじゃった', 'のんでしまった', '飲んでしまった'],
    ],
    examples: [
      ['child', 'A toy slips off the table', 'Oh, it fell.', 'あ、落ちちゃったね。', 'あ、おちちゃったね。'],
      ['child', 'An empty plate', 'You ate it all up!', '全部食べちゃったね！', 'ぜんぶたべちゃったね！'],
      ['friend', 'At the till', 'Oh no, I forgot my wallet.', '財布忘れちゃった。', 'さいふわすれちゃった。'],
      ['stranger', 'Arriving late to meet another parent', "I'm sorry, I'm late.", 'すみません、遅れてしまいました。', 'すみません、おくれてしまいました。', 'With someone you are not close to, the full てしまう fits better.'],
    ],
  },
  {
    id: 'sugiru', form: '〜すぎる', meaning: 'Too much',
    build: ['Verb stem: 食べます → 食べすぎる', 'Adjective without い: 熱い → 熱すぎる'],
    hook: 'すぎる is "to pass by": it went past the right amount.',
    wrong: ['You ate it fast, huh?', "You didn't eat much, huh?"],
    make: [
      ['飲む', 'のむ', 'drink', '飲みすぎる', 'のみすぎる'],
      ['小さい', 'ちいさい', 'small', '小さすぎる', 'ちいさすぎる'],
      ['寝る', 'ねる', 'sleep', '寝すぎる', 'ねすぎる'],
    ],
    examples: [
      ['child', 'After a big dinner', 'You ate too much, huh?', '食べすぎちゃったね。', 'たべすぎちゃったね。'],
      ['child', 'Running a bath', "It's too hot, so let's wait a bit.", '熱すぎるから、ちょっと待とうね。', 'あつすぎるから、ちょっとまとうね。'],
      ['child', 'Trying on a hand-me-down', 'This is still too big, huh?', 'これ、まだ大きすぎるね。', 'これ、まだおおきすぎるね。'],
      ['friend', 'After shopping', 'I bought too much.', '買いすぎちゃった。', 'かいすぎちゃった。'],
    ],
  },
  {
    id: 'sou', form: '〜そう', meaning: 'Looks like, or about to',
    build: ['Adjective without い: おいしい → おいしそう', 'Exceptions: いい → よさそう, ない → なさそう. And かわいそう means "poor thing", not "looks cute"', 'Verb stem: 落ちます → 落ちそう', 'Careful: 寒いそうです, with い kept, means "I hear it is cold"'],
    hook: 'Judging by the look: cut the ending off, because you have not confirmed it yet.',
    wrong: ["That was yummy, wasn't it?", "I hear that's yummy."],
    make: [
      ['楽しい', 'たのしい', 'fun', '楽しそう', 'たのしそう'],
      ['痛い', 'いたい', 'painful', '痛そう', 'いたそう'],
      ['泣く', 'なく', 'cry', '泣きそう', 'なきそう'],
    ],
    examples: [
      ['child', 'Meals: food arrives', 'That looks yummy.', 'おいしそうだね。', 'おいしそうだね。'],
      ['child', 'Bedtime', 'You look sleepy.', '眠そうだね。', 'ねむそうだね。'],
      ['child', 'On the climbing frame', "You're about to fall. Be careful.", '落ちそうだよ。気をつけて。', 'おちそうだよ。きをつけて。'],
      ['friend', 'Looking at the sky', "It looks like it's going to rain.", '雨降りそうだね。', 'あめふりそうだね。'],
    ],
  },
  {
    id: 'eru', form: '〜える / 〜られる', meaning: 'Can',
    build: ['う verbs: change the last sound to its え version, then add る: 読む → 読める', 'る verbs: る becomes られる: 数える → 数えられる', 'する → できる, 来る (くる) → 来られる (こられる)'],
    hook: 'う verbs move to the え sound for "able".',
    wrong: ['Did you climb the stairs by yourself?', 'Do you want to climb the stairs by yourself?'],
    make: [
      ['飲む', 'のむ', 'drink', '飲める', 'のめる'],
      ['食べる', 'たべる', 'eat', '食べられる', 'たべられる', 'たべれる', '食べれる'],
      ['泳ぐ', 'およぐ', 'swim', '泳げる', 'およげる'],
    ],
    examples: [
      ['child', 'On the stairs', 'Can you climb the stairs by yourself?', '一人で階段のぼれる？', 'ひとりでかいだんのぼれる？'],
      ['child', 'Playing with blocks', 'You can count to ten? Wow!', '十まで数えられるの？すごいね！', 'じゅうまでかぞえられるの？すごいね！'],
      ['friend', 'Making plans', 'Can you come on Saturday?', '土曜日、来られる？', 'どようび、こられる？', 'Many people say 来れる in speech.'],
      ['stranger', 'Filling in a form', "I can't read kanji very well.", '漢字はあまり読めないんです。', 'かんじはあまりよめないんです。'],
    ],
  },
  {
    id: 'younaru', form: '〜ようになる', meaning: 'Has come to, can now',
    build: ['Dictionary or "can" form: 歩ける', 'Add ように: 歩けるように', 'Add なる, usually past: 歩けるようになった'],
    hook: 'なる is "become": it did not use to happen, and now it does.',
    wrong: ['You want to put your shoes on by yourself!', 'Please put your shoes on by yourself!'],
    make: [
      ['話せる', 'はなせる', 'can speak', '話せるようになる', 'はなせるようになる', 'はなせるようになった', '話せるようになった'],
      ['食べる', 'たべる', 'eat', '食べるようになる', 'たべるようになる', 'たべるようになった', '食べるようになった', 'たべられるようになる', '食べられるようになる', 'たべられるようになった', '食べられるようになった'],
      ['できる', 'できる', 'can do', 'できるようになる', 'できるようになる', 'できるようになった'],
    ],
    examples: [
      ['child', 'Praising at the front door', 'You can put your shoes on by yourself now!', '一人で靴はけるようになったね！', 'ひとりでくつはけるようになったね！'],
      ['friend', 'Talking about the baby', 'The baby sleeps until morning now.', '赤ちゃん、朝まで寝るようになったよ。', 'あかちゃん、あさまでねるようになったよ。'],
      ['stranger', 'Talking about your child', 'My child can walk now.', 'うちの子、歩けるようになりました。', 'うちのこ、あるけるようになりました。'],
      ['stranger', 'Talking about your child', "They've started talking a lot lately.", '最近、よく話すようになりました。', 'さいきん、よくはなすようになりました。'],
    ],
  },
  {
    id: 'takoto', form: '〜たことがある', meaning: 'Have done before',
    build: ['Past plain form: 行く → 行った', 'Add ことがある: 行ったことがある', 'が often drops in speech: 行ったことある？'],
    hook: 'こと is "experience" here: I have the experience of having gone.',
    wrong: ['Did you see this yesterday?', 'Do you want to see this?'],
    make: [
      ['食べる', 'たべる', 'eat', '食べたことがある', 'たべたことがある', 'たべたことある', '食べたことある'],
      ['乗る', 'のる', 'ride (an う verb)', '乗ったことがある', 'のったことがある', 'のったことある', '乗ったことある'],
      ['する', 'する', 'do', 'したことがある', 'したことがある', 'したことある'],
    ],
    examples: [
      ['child', 'Looking at an insect', 'Have you seen one of these before?', 'これ、見たことある？', 'これ、みたことある？'],
      ['friend', 'Choosing food', 'Have you ever eaten natto?', '納豆食べたことある？', 'なっとうたべたことある？'],
      ['stranger', 'Small talk with another parent', 'Have you been to that zoo?', 'あの動物園に行ったことがありますか？', 'あのどうぶつえんにいったことがありますか？'],
      ['stranger', 'Small talk about travel', "I've never been to Kyoto.", '京都には行ったことがないんです。', 'きょうとにはいったことがないんです。'],
    ],
  },
  {
    id: 'houga', form: '〜ほうがいい', meaning: 'You should, it would be better to',
    build: ['Past plain form: 着る → 着た', 'Add ほうがいい: 着たほうがいい', 'Advising against, use the plain negative: 触らないほうがいい'],
    hook: 'ほう is "side": the side where you did it is the better one.',
    wrong: ['You put your jacket on. Well done.', "You don't need your jacket."],
    make: [
      ['寝る', 'ねる', 'go to sleep', '寝たほうがいい', 'ねたほうがいい'],
      ['飲む', 'のむ', 'drink', '飲んだほうがいい', 'のんだほうがいい'],
      ['聞く', 'きく', 'ask', '聞いたほうがいい', 'きいたほうがいい'],
    ],
    examples: [
      ['child', 'Going out on a cold day', 'You should put your jacket on.', '上着、着たほうがいいよ。', 'うわぎ、きたほうがいいよ。'],
      ['child', 'Your child reaches for something on the ground', "It's dirty, so you'd better not touch it.", '汚いから、触らないほうがいいよ。', 'きたないから、さわらないほうがいいよ。'],
      ['friend', 'Your friend sounds ill', 'You should rest today.', '今日は休んだほうがいいよ。', 'きょうはやすんだほうがいいよ。'],
      ['stranger', 'Asking another parent about a popular event', 'Is it better to book?', '予約したほうがいいですか？', 'よやくしたほうがいいですか？'],
    ],
  },
  {
    id: 'teoku', form: '〜ておく / 〜とく', meaning: 'Do it ahead, or leave it that way',
    build: ['て form: 置く → 置いて', 'Add おく: 置いておく', 'In speech ておく becomes とく, and でおく becomes どく: 置いとく, 読んどく'],
    hook: 'おく is "put": you do it now and leave it in place for later.',
    wrong: ["Let's take the toy with us.", 'Did you leave the toy here?'],
    make: [
      ['作る', 'つくる', 'make', '作っておく', 'つくっておく', 'つくっとく', '作っとく'],
      ['洗う', 'あらう', 'wash', '洗っておく', 'あらっておく', 'あらっとく', '洗っとく'],
      ['調べる', 'しらべる', 'look up', '調べておく', 'しらべておく', 'しらべとく', '調べとく'],
    ],
    examples: [
      ['child', 'Mealtime: a toy in hand', "Let's leave the toy here.", 'おもちゃ、ここに置いておこうね。', 'おもちゃ、ここにおいておこうね。'],
      ['child', 'Getting ready to go out', "Let's go to the toilet before we leave.", '出かける前に、トイレ行っとこうね。', 'でかけるまえに、トイレいっとこうね。'],
      ['friend', 'Planning dinner out', "I'll book the restaurant.", 'お店、予約しとくね。', 'おみせ、よやくしとくね。'],
      ['stranger', 'Planning a picnic with other parents', "I'll buy the drinks beforehand.", '飲み物は私が買っておきます。', 'のみものはわたしがかっておきます。'],
    ],
  },
  {
    id: 'nagara', form: '〜ながら', meaning: 'While doing',
    build: ['Verb stem: 歩きます → 歩き', 'Add ながら: 歩きながら', 'The main action comes last: 歌いながら歩く'],
    hook: 'One person, two actions at once. The last one is the main one.',
    wrong: ['Eat first, and then go for a walk.', "Let's not eat after our walk."],
    make: [
      ['聞く', 'きく', 'listen', '聞きながら', 'ききながら'],
      ['見る', 'みる', 'watch', '見ながら', 'みながら'],
      ['飲む', 'のむ', 'drink', '飲みながら', 'のみながら'],
    ],
    examples: [
      ['child', 'Meals: up from the table', "Don't walk around while you're eating.", '食べながら歩かないでね。', 'たべながらあるかないでね。'],
      ['child', 'Tidying up', "Let's sing while we tidy up.", '歌いながら片付けよう。', 'うたいながらかたづけよう。'],
      ['friend', 'Leaving the café', "Let's talk while we walk.", '歩きながら話そう。', 'あるきながらはなそう。'],
      ['stranger', 'Introducing yourself', "I'm studying Japanese while raising a child.", '子育てをしながら、日本語を勉強しています。', 'こそだてをしながら、にほんごをべんきょうしています。'],
    ],
  },
  {
    id: 'mitai', form: '〜みたい', meaning: 'It seems, or it is like',
    build: ['Plain form: 閉まってる → 閉まってるみたい', 'Noun or な adjective, with nothing between: 雨みたい, 元気みたい', 'Before a noun みたいな, before a verb みたいに: 猫みたいな声'],
    hook: 'You are working it out from what you see or hear. 〜そう is only a first look: 雨が降りそう has not started yet.',
    wrong: ['I want to see the cloud and the rabbit.', 'The rabbit is looking at that cloud.'],
    make: [
      ['寝てる', 'ねてる', 'is asleep', '寝てるみたい', 'ねてるみたい'],
      ['夢', 'ゆめ', 'a dream', '夢みたい', 'ゆめみたい'],
      ['眠い', 'ねむい', 'sleepy', '眠いみたい', 'ねむいみたい'],
    ],
    examples: [
      ['child', 'Looking up at the sky', 'That cloud looks like a rabbit.', 'あの雲、うさぎみたいだね。', 'あのくも、うさぎみたいだね。'],
      ['child', 'You hear drops on the window', 'It seems to be raining outside.', '外、雨みたいだね。', 'そと、あめみたいだね。'],
      ['friend', 'Cancelling plans', 'It seems my kid has caught a cold.', 'うちの子、風邪ひいたみたい。', 'うちのこ、かぜひいたみたい。'],
      ['stranger', 'The café shutters are down', "It looks like they're closed today.", '今日はお休みみたいですね。', 'きょうはおやすみみたいですね。'],
    ],
  },
  {
    id: 'ba', form: '〜ば', meaning: 'If',
    build: ['う verbs: change the last sound to its え version, then add ば: 押す → 押せば', 'る verbs: る becomes れば: 食べる → 食べれば', 'する → すれば, 来る (くる) → 来れば (くれば)', 'Adjectives: い becomes ければ: 安い → 安ければ. いい → よければ', '〜ばいい asks or says what to do: どうすればいい？ "what should I do?"'],
    hook: 'It answers "what does it take?": do this, and that follows.',
    wrong: ['Press here after it opens.', "It opened, so don't press here."],
    make: [
      ['飲む', 'のむ', 'drink', '飲めば', 'のめば'],
      ['見る', 'みる', 'look', '見れば', 'みれば'],
      ['寒い', 'さむい', 'cold', '寒ければ', 'さむければ'],
    ],
    examples: [
      ['child', 'In front of a button door', 'If you press here, it opens.', 'ここを押せば、開くよ。', 'ここをおせば、あくよ。'],
      ['child', 'Your child is upset at failing', "If you practise, you'll be able to do it.", '練習すれば、できるようになるよ。', 'れんしゅうすれば、できるようになるよ。'],
      ['friend', 'Meeting at a new place', 'How should I get there?', 'どうやって行けばいい？', 'どうやっていけばいい？'],
      ['stranger', 'Making plans with another parent', 'If the weather is good, would you like to go to the park tomorrow?', '天気がよければ、明日公園に行きませんか？', 'てんきがよければ、あしたこうえんにいきませんか？'],
    ],
  },
  {
    id: 'noni', form: '〜のに', meaning: 'Even though',
    build: ['Plain form: 食べた → 食べたのに', 'Nouns and な adjectives add な: 休みなのに', 'It can end a sentence, with the rest unsaid: 買ったのに…'],
    hook: 'It carries surprise or disappointment: this is not what you expected.',
    wrong: ["You haven't eaten yet, so you're hungry?", "If you eat now, you won't get hungry."],
    make: [
      ['飲んだ', 'のんだ', 'drank', '飲んだのに', 'のんだのに'],
      ['静か', 'しずか', 'quiet (な adjective)', '静かなのに', 'しずかなのに'],
      ['高い', 'たかい', 'expensive', '高いのに', 'たかいのに'],
    ],
    examples: [
      ['child', 'Asked for a snack straight after lunch', "You just ate, and you're hungry already?", 'さっき食べたのに、もうおなかすいたの？', 'さっきたべたのに、もうおなかすいたの？'],
      ['child', 'At the front door in winter', "It's cold, and you don't want your jacket?", '寒いのに、上着いらないの？', 'さむいのに、うわぎいらないの？'],
      ['friend', 'Complaining about dinner', "I went to the trouble of cooking, and they wouldn't eat it.", 'せっかく作ったのに、食べてくれなかった。', 'せっかくつくったのに、たべてくれなかった。'],
      ['stranger', 'Small talk at a busy park', "It's crowded even though it's a weekday, isn't it?", '平日なのに、混んでいますね。', 'へいじつなのに、こんでいますね。'],
    ],
  },
  {
    id: 'saseru', form: '〜せる / 〜させる', meaning: 'Let, or make, someone do',
    build: ['う verbs: change the last sound to its あ version, then add せる: 飲む → 飲ませる', 'Verbs ending in う use わ: 払う → 払わせる', 'る verbs: る becomes させる: 食べる → 食べさせる', 'する → させる, 来る (くる) → 来させる (こさせる)', 'To ask "let me", use its て form: やらせて'],
    hook: 'One form for both "let" and "make". The situation tells you which.',
    wrong: ['My kid only wants sweets on weekends.', 'I only eat sweets on weekends.'],
    make: [
      ['遊ぶ', 'あそぶ', 'play', '遊ばせる', 'あそばせる'],
      ['手伝う', 'てつだう', 'help', '手伝わせる', 'てつだわせる'],
      ['考える', 'かんがえる', 'think about it', '考えさせる', 'かんがえさせる'],
    ],
    examples: [
      ['friend', 'Talking about sweets', 'I only let my kid eat sweets on weekends.', 'お菓子は週末だけ食べさせてるよ。', 'おかしはしゅうまつだけたべさせてるよ。'],
      ['friend', 'Asking your partner', 'Can you give our kid the medicine?', '子どもに薬飲ませてくれる？', 'こどもにくすりのませてくれる？'],
      ['friend', 'The bill arrives', 'Let me pay today.', '今日は払わせて。', 'きょうははらわせて。'],
      ['stranger', 'At a craft table at a park event', 'Could you let my child try it too?', 'うちの子にもやらせてもらえますか？', 'うちのこにもやらせてもらえますか？', '〜てもらえますか is a polite request. Word for word: "could I have you let my child do it?"'],
    ],
  },
  {
    id: 'r-wait', form: 'Asking someone to wait', meaning: 'One request, three listeners', register: true,
    build: ['Child: 〜ててね', 'Friend: 〜てて, and ね is fine here too', 'Adult stranger: 〜ていただけますか'],
    hook: 'The more distance, the more the request turns into a question.',
    examples: [
      ['child', "You're getting the snack ready", 'Wait a moment, okay?', 'ちょっと待っててね。', 'ちょっとまっててね。'],
      ['friend', "You forgot something at home", 'Wait a sec.', 'ちょっと待ってて。', 'ちょっとまってて。'],
      ['stranger', 'Another parent is ready to leave and you are not', 'Sorry, could you wait a moment?', 'すみません、ちょっと待っていただけますか？', 'すみません、ちょっとまっていただけますか？'],
    ],
  },
  {
    id: 'r-offer', form: 'Offering food', meaning: 'One offer, three listeners', register: true,
    build: ['Child: plain verb, rising', 'Friend: よかったら + plain verb', 'Adult stranger: よかったら + いかがですか'],
    hook: 'よかったら, "if you like", makes it easy to say no.',
    examples: [
      ['child', 'Snack time', 'Do you want some?', '食べる？', 'たべる？'],
      ['friend', 'You brought snacks', 'Want some? Only if you feel like it.', 'よかったら食べる？', 'よかったらたべる？'],
      ['stranger', 'You brought snacks to the park', 'Would you like some?', 'よかったら、いかがですか？', 'よかったら、いかがですか？'],
    ],
  },
  {
    id: 'r-lunch', form: 'Eating together', meaning: 'One invitation, three listeners', register: true,
    build: ["Child: 〜ようね, you are telling them the plan", 'Friend: 〜ない？', 'Adult stranger: よかったら + 〜ませんか'],
    hook: 'Inviting with a negative question leaves room to refuse.',
    examples: [
      ['child', 'Lunch at home', "Let's eat together.", '一緒に食べようね。', 'いっしょにたべようね。'],
      ['friend', 'Around noon', 'Do you want to have lunch together?', '一緒にお昼食べない？', 'いっしょにおひるたべない？'],
      ['stranger', 'Around noon, with a parent you have chatted to', 'Would you like to have lunch together?', 'よかったら、一緒にお昼を食べませんか？', 'よかったら、いっしょにおひるをたべませんか？'],
    ],
  },
  {
    id: 'r-sorry', form: 'Bumping into someone', meaning: 'One apology, three listeners', register: true,
    build: ['Child: ごめんね', 'Friend: ごめん', 'Adult stranger: すみません, then 〜ですか'],
    hook: 'ごめん is for people close to you. With others use すみません. You will also hear ごめんなさい.',
    examples: [
      ['child', 'You bumped your child', 'Sorry. Did that hurt?', 'ごめんね。痛かった？', 'ごめんね。いたかった？'],
      ['friend', 'You bumped your friend', 'Sorry, are you okay?', 'ごめん、大丈夫？', 'ごめん、だいじょうぶ？'],
      ['stranger', 'You bumped another parent', "I'm sorry, are you all right?", 'すみません、大丈夫ですか？', 'すみません、だいじょうぶですか？'],
    ],
  },
];

/**
 * One more sentence for each form, for when it has been learned. It is an ordinary card and names no form, so the learner
 * has to choose the grammar, as in real life. Any natural answer counts. Written by an AI model, unverified.
 */
const FRESH: Record<string, Example> = {
  naide: ['child', 'Drawing with crayons', "Don't draw on the wall.", '壁にかかないでね。', 'かべにかかないでね。'],
  temoii: ['stranger', 'At a busy play cafe, by an empty chair', 'Is it okay if I sit here?', 'ここに座ってもいいですか？', 'ここにすわってもいいですか？'],
  chadame: ['child', 'In the shop, with a snack you have not paid for', "You mustn't open it yet.", 'まだ開けちゃだめだよ。', 'まだあけちゃだめだよ。'],
  you: ['child', 'A quiet afternoon at home', "Let's call Grandma.", 'おばあちゃんに電話しよう。', 'おばあちゃんにでんわしよう。'],
  tekara: ['child', 'Your child wants ice cream before dinner', "Let's have ice cream after we eat dinner.", 'ごはん食べてから、アイス食べようね。', 'ごはんたべてから、アイスたべようね。'],
  tara: ['child', 'Before a nap', "When you wake up, let's go to the park.", '起きたら、公園行こうね。', 'おきたら、こうえんいこうね。'],
  nakya: ['child', 'Your child is still playing at bedtime', "It's nine already. We have to go to sleep.", 'もう九時だよ。寝なきゃね。', 'もうくじだよ。ねなきゃね。'],
  temiru: ['child', 'In a shoe shop', 'Try these shoes on.', 'この靴、はいてみて。', 'このくつ、はいてみて。'],
  tekureru: ['child', 'Tidying up together', 'Can you put this in the bin for me?', 'これ、ゴミ箱に捨ててくれる？', 'これ、ゴミばこにすててくれる？'],
  chau: ['child', 'At the table: a cup has tipped over', 'Oh, the milk got spilled.', 'あ、牛乳こぼれちゃったね。', 'あ、ぎゅうにゅうこぼれちゃったね。'],
  sugiru: ['friend', 'The morning after a party', 'I drank too much yesterday.', '昨日、飲みすぎちゃった。', 'きのう、のみすぎちゃった。'],
  sou: ['child', 'Reading a picture book about a bear', 'The bear looks happy.', 'くまさん、うれしそうだね。', 'くまさん、うれしそうだね。'],
  eru: ['friend', 'Choosing a restaurant', 'Can you eat spicy food?', '辛いもの、食べられる？', 'からいもの、たべられる？'],
  younaru: ['friend', 'Talking about your kids', 'My kid can say "thank you" now.', 'うちの子、「ありがとう」って言えるようになったよ。', 'うちのこ、「ありがとう」っていえるようになったよ。'],
  takoto: ['friend', 'Planning a trip to a farm', 'Have you ever ridden a horse?', '馬に乗ったことある？', 'うまにのったことある？'],
  houga: ['friend', 'Your friend has had a cough for two weeks', 'You should go to the doctor.', '病院に行ったほうがいいよ。', 'びょういんにいったほうがいいよ。'],
  teoku: ['friend', 'A friend is coming over', "I'll tidy the room before you come.", '来る前に、部屋片付けとくね。', 'くるまえに、へやかたづけとくね。'],
  nagara: ['friend', 'Talking about how you study', 'I always study while listening to music.', 'いつも音楽聞きながら勉強してるよ。', 'いつもおんがくききながらべんきょうしてるよ。'],
  mitai: ['child', 'A dog in the park is wagging its tail', 'It looks like the doggy wants to play.', 'わんわん、遊びたいみたいだね。', 'わんわん、あそびたいみたいだね。'],
  ba: ['friend', 'You are invited to a barbecue', 'What should I bring?', '何持って行けばいい？', 'なにもっていけばいい？'],
  noni: ['friend', 'On a tired morning', "Even though I slept a lot, I'm still sleepy.", 'いっぱい寝たのに、まだ眠い。', 'いっぱいねたのに、まだねむい。'],
  saseru: ['friend', 'Visiting a friend who has a new baby', 'Let me hold the baby.', '赤ちゃん、抱っこさせて。', 'あかちゃん、だっこさせて。'],
};

export const patternOf = (item: Pick<Item, 'pattern'>) => PATTERNS.find((p) => p.id === item.pattern);

/** What the grader must see in the answer. Tone drills accept any wording that suits the listener. */
export function requiredForm(item: Pick<Item, 'pattern'>): string | null {
  const pattern = patternOf(item);
  return pattern && !pattern.register ? pattern.form : null;
}

// Which example a lesson uses for what. The first is the one to understand; the rest come in the days after.
export const TRY = 1; // asked before teaching anything
export const SAY = 2; // said at the end, not seen until then

export function patternItems(pattern: Pattern, now = Date.now()): Item[] {
  return pattern.examples.map(([audience, context, prompt, kanji, reading, note], i) => ({
    id: `pattern-${pattern.id}-${i + 1}`, prompt, context, audience, kanji, reading, romaji: toRomaji(reading),
    register: audience === 'stranger' ? 'polite' : 'casual', nuance: note ?? pattern.hook, kind: null, pattern: pattern.id,
    source: 'starter', source_model: 'claude-opus-5-6', verified_by: null, verified_at: null, deleted: false,
    updated_at: new Date(0).toISOString(), // any real edit, from any device, is newer
    created_at: new Date(now + i).toISOString(), // a millisecond apart, to keep the order
  }));
}

/** Kanji that a phone keyboard may choose for the endings. */
const plain = (s: string) => hiragana(s).replace('方が', 'ほうが').replace('過ぎ', 'すぎ').replace(/事(?=が?あ)/, 'こと').replace('駄目', 'だめ').replace(/良い(?=[よねだ]*$)/, 'いい');

/** Is this the word in its new form? Compared by sound, or as written with kanji. A closing ね or よ is fine, but だ only where it is right: never のめるだよ. */
export function makeFits(typed: string, [, , , ...answers]: Make): boolean {
  const said = plain(typed);
  return answers.map(plain).some((a) => said.startsWith(a) && (/(だめ|そう|みたい)$/.test(a) ? /^だ?よ?ね?$/ : /^よ?ね?$/).test(said.slice(a.length)));
}

/**
 * What to save when a lesson is finished. Ids are fixed, so one taught again, or on another phone, keeps its progress.
 * Two sentences are for today: the one said in the lesson, first, and the one tried before it. The others follow in
 * 2 and 4 days, so that a form a day does not pile up.
 */
export function startPattern(pattern: Pattern, data: Pick<Collection, 'items' | 'schedules'>, now = Date.now()): { items: Item[]; schedules: Schedule[] } {
  const items = patternItems(pattern).flatMap((i): Item[] => {
    const have = data.items.find((x) => x.id === i.id);
    if (have && !have.deleted) return [];
    // Newer than the deletion, or it would stay deleted on the other devices.
    return [{ ...i, created_at: new Date(now).toISOString(), ...(have && { updated_at: new Date(now).toISOString() }) }];
  });
  const later = (days: number) => { const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + days); return d.toISOString(); };
  const order = [SAY, TRY, ...pattern.examples.keys()].filter((n, at, all) => all.indexOf(n) === at);
  const schedules = order.map((n, at) => {
    const s = newSchedule(`pattern-${pattern.id}-${n + 1}`, 'production', new Date(now + at).toISOString());
    return at < 2 ? s : { ...s, due_date: later((at - 1) * 2) };
  });
  return { items, schedules: schedules.filter((s) => !data.schedules.some((have) => have.id === s.id)) };
}

/** What to save for a form the learner knows already: one sentence, to check in a month. */
export function knownForm(pattern: Pattern, data: Pick<Collection, 'items' | 'schedules'>, now = Date.now()): { items: Item[]; schedules: Schedule[] } {
  const id = `pattern-${pattern.id}-${TRY + 1}`;
  const items = startPattern(pattern, data, now).items.filter((i) => i.id === id);
  return { items, schedules: data.schedules.some((s) => s.item_id === id) ? [] : [knownSchedule(id, 'production', new Date(now))] };
}

/** How far a drill has got. `remembered` counts sentences said correctly again on a later day. */
export function progressOf(pattern: Pattern, { items, schedules }: Pick<Collection, 'items' | 'schedules'>) {
  const known = knownIds(schedules);
  const saved = items.filter((i) => i.pattern === pattern.id);
  const aside = new Set(schedules.filter((s) => isAside(s)).map((s) => s.item_id)); // must not hold the form back for a month
  const kept = saved.filter((i) => !i.deleted && !aside.has(i.id));
  const remembered = kept.filter((i) => known.has(i.id)).length;
  // Deleting or setting aside every sentence also counts as finished with it, so the path does not get stuck.
  const state = !saved.length ? 'new' : remembered * 2 > kept.length || !kept.length ? 'done' : 'learning';
  return { state, remembered, total: kept.length } as const;
}

const TONES = PATTERNS.filter((p) => p.register);
/** The teaching order: the grammar forms, with a tone drill after every third until those run out. */
export const PATH = PATTERNS.filter((p) => !p.register).flatMap((p, i) => [p, ...(i % 3 === 2 ? TONES.slice((i - 2) / 3, (i + 1) / 3) : [])]);

export const nextForm = (data: Pick<Collection, 'items' | 'schedules'>) => PATH.find((p) => progressOf(p, data).state === 'new') ?? null;
export const learning = (data: Pick<Collection, 'items' | 'schedules'>) => PATH.filter((p) => progressOf(p, data).state === 'learning');

const MAX_LEARNING = 3; // forms at once
const MAX_DUE = 14; // reviews in the day, done or waiting. Both were chosen by simulation: see PROGRESS.md

/** Has there been a lesson today? One sentence of a form saved = already known; more = a lesson. */
export function taughtToday(items: Item[], now = new Date()) {
  const today = items.filter((i) => i.pattern && new Date(i.created_at).toDateString() === now.toDateString());
  return today.length > new Set(today.map((i) => i.pattern)).size;
}

/** A form skipped because its one sentence was right, and that sentence has since been forgotten. It needs its lesson after all. */
function lapsed({ items, attempts }: Collection): Pattern | undefined {
  return PATH.find((p) => {
    const saved = items.filter((i) => i.pattern === p.id); // with deleted ones: those were taught, and must stay deleted
    if (saved.length !== 1 || saved[0].deleted || p.examples.length < 2) return false;
    const last = attempts.filter((a) => a.scheduled && a.item_id === saved[0].id).sort((a, b) => a.at.localeCompare(b.at)).at(-1);
    return last?.rating === 'again';
  });
}

/** What Practice opens with: the next form, unless the learner has enough on already. At most one lesson a day. Forms already known do not count. */
export function formForToday(data: Collection, now = new Date()): Pattern | null {
  const { items, schedules, attempts } = data;
  if (taughtToday(items, now)) return null;
  const reviewed = attempts.filter((a) => a.scheduled && !a.was_new && new Date(a.at).toDateString() === now.toDateString()).length;
  if (reviewed + dueReviews(items, schedules, attempts, now).length > MAX_DUE) return null;
  const form = lapsed(data) ?? (learning(data).length < MAX_LEARNING ? nextForm(data) : null);
  if (!form) return null;
  // What it adds for today has to fit in today.
  const added = startPattern(form, data, now.getTime() - 1000);
  const queue = new Set(buildQueue([...items.filter((i) => !i.deleted), ...added.items], [...schedules, ...added.schedules], attempts, now).map((s) => s.id));
  return added.schedules.every((s) => new Date(s.due_date) > now || queue.has(s.id)) ? form : null;
}

/** On a day without a new form: one whose latest answer was a miss in the last couple of days, to build again. `recent` had their turn this week. */
export function formToRefresh({ items, attempts }: Collection, now = new Date(), recent: string[] = []): Pattern | null {
  if (taughtToday(items, now)) return null;
  const of = new Map(items.filter((i) => i.pattern && !i.deleted).map((i) => [i.id, i.pattern]));
  const seen = new Set<string | null>();
  for (const a of [...attempts].sort((x, y) => y.at.localeCompare(x.at))) {
    if (now.getTime() - new Date(a.at).getTime() > 2.5 * 86_400_000) break;
    const id = of.get(a.item_id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const pattern = PATTERNS.find((p) => p.id === id);
    if (a.rating === 'again' && pattern?.make && !recent.includes(id) && new Date(a.at).toDateString() !== now.toDateString()) return pattern;
  }
  return null;
}

/** A form learned some time ago is no longer named on its cards. The one card of a form marked as known still names it: that is what it checks. */
export function cueFades(item: Item, stability: number | null, items: Item[]): boolean {
  return !!requiredForm(item) && (stability ?? 0) >= 7 && items.filter((i) => i.pattern === item.pattern).length > 1;
}

/** The next new sentence for a form that has been learned, from tomorrow on. One at a time, and never again once deleted. */
export function freshSentence(data: Pick<Collection, 'items' | 'schedules'>, now = new Date()): { items: Item[]; schedules: Schedule[] } | null {
  const have = new Map(data.items.map((i) => [i.id, i]));
  if (data.schedules.some((s) => s.item_id.startsWith('fresh-') && !s.last_review && have.get(s.item_id)?.deleted === false)) return null;
  const pattern = PATH.find((p) => {
    const { state, remembered } = progressOf(p, data);
    return FRESH[p.id] && state === 'done' && remembered > 0 && !have.has(`fresh-${p.id}`);
  });
  if (!pattern) return null;
  const item = freshItems(now.getTime()).find((i) => i.id === `fresh-${pattern.id}`)!;
  const tomorrow = new Date(now);
  tomorrow.setHours(24, 0, 0, 0);
  return { items: [item], schedules: [{ ...newSchedule(item.id, 'production', now.toISOString()), due_date: tomorrow.toISOString() }] };
}

export const freshItems = (now = Date.now()): Item[] => PATTERNS.filter((p) => FRESH[p.id])
  .map((p) => ({ ...patternItems({ ...p, examples: [FRESH[p.id]] }, now)[0], id: `fresh-${p.id}`, pattern: null }));
