import { toRomaji } from 'wanakana';
import type { Collection } from './backup.js';
import { buildQueue, knownIds, newSchedule } from './schedule.js';
import type { Audience, Item, Schedule } from './types.js';

type Example = [audience: Audience, situation: string, english: string, kanji: string, reading: string, note?: string];

export interface Pattern {
  id: string;
  form: string;
  meaning: string;
  build: string[]; // the reusable parts, in order
  hook: string; // a short way to remember it
  register?: true; // one message for different listeners: the tone is the point, so no form is required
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
    examples: [
      ['child', 'In the kitchen', "You mustn't touch that. It's hot.", '触っちゃだめだよ。熱いよ。', 'さわっちゃだめだよ。あついよ。'],
      ['child', 'Walking near cars', "You mustn't go out into the road.", '道路に出ちゃだめだよ。', 'どうろにでちゃだめだよ。'],
      ['child', 'Meals: climbing on the furniture', "You mustn't stand on the chair.", '椅子の上に立っちゃだめだよ。', 'いすのうえにたっちゃだめだよ。'],
      ['child', 'Bath time', "You mustn't drink the bath water.", 'お風呂のお湯、飲んじゃだめだよ。', 'おふろのおゆ、のんじゃだめだよ。', 'Hot water is お湯, not 水.'],
    ],
  },
  {
    id: 'you', form: '〜よう / 〜おう', meaning: "Let's",
    build: ['う verbs: change the last sound to its お version, then add う: 行く → 行こう', 'る verbs: る becomes よう: 食べる → 食べよう', 'する → しよう, 来る → 来よう'],
    hook: 'う verbs move to a long お sound: "oh, let\'s!"',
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
    examples: [
      ['child', 'Tidying up together', 'Can you pass me that?', 'それ取ってくれる？', 'それとってくれる？'],
      ['child', 'After carrying the shopping', 'Thank you for helping.', '手伝ってくれてありがとう。', 'てつだってくれてありがとう。'],
      ['friend', 'Your hands are full', 'Can you hold this for a second?', 'ちょっとこれ持っててくれる？', 'ちょっとこれもっててくれる？'],
      ['stranger', 'Leaving the park: their child played with yours', 'Thank you for playing with my child today.', '今日はうちの子と遊んでくれて、ありがとうございました。', 'きょうはうちのことあそんでくれて、ありがとうございました。', 'Past tense, because the playing is over. If the adult had done the playing, 遊んでくださって would be more respectful.'],
    ],
  },
  {
    id: 'chau', form: '〜ちゃう', meaning: 'End up doing, or do completely',
    build: ['て form: 忘れる → 忘れて', 'て becomes ちゃう, and で becomes じゃう: 忘れちゃう, 飲んじゃう', 'Usually in the past: 忘れちゃった', 'The full form is 〜てしまう'],
    hook: 'It is done, and there is no taking it back: "oops", or "all gone".',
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
    examples: [
      ['child', 'Meals: food arrives', 'That looks yummy.', 'おいしそうだね。', 'おいしそうだね。'],
      ['child', 'Bedtime', 'You look sleepy.', '眠そうだね。', 'ねむそうだね。'],
      ['child', 'On the climbing frame', "You're about to fall. Be careful.", '落ちそうだよ。気をつけて。', 'おちそうだよ。きをつけて。'],
      ['friend', 'Looking at the sky', "It looks like it's going to rain.", '雨降りそうだね。', 'あめふりそうだね。'],
    ],
  },
  {
    id: 'eru', form: '〜える / 〜られる', meaning: 'Can',
    build: ['う verbs: change the last sound to its え version, then add る: 読む → 読める', 'る verbs: る becomes られる: 数える → 数えられる', 'する → できる, 来る → 来られる'],
    hook: 'う verbs move to the え sound for "able".',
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
    examples: [
      ['child', 'Looking up at the sky', 'That cloud looks like a rabbit.', 'あの雲、うさぎみたいだね。', 'あのくも、うさぎみたいだね。'],
      ['child', 'You hear drops on the window', 'It seems to be raining outside.', '外、雨みたいだね。', 'そと、あめみたいだね。'],
      ['friend', 'Cancelling plans', 'It seems my kid has caught a cold.', 'うちの子、風邪ひいたみたい。', 'うちのこ、かぜひいたみたい。'],
      ['stranger', 'The café shutters are down', "It looks like they're closed today.", '今日はお休みみたいですね。', 'きょうはおやすみみたいですね。'],
    ],
  },
  {
    id: 'ba', form: '〜ば', meaning: 'If',
    build: ['う verbs: change the last sound to its え version, then add ば: 押す → 押せば', 'る verbs: る becomes れば: 食べる → 食べれば', 'する → すれば, 来る → 来れば', 'Adjectives: い becomes ければ: 安い → 安ければ. いい → よければ'],
    hook: 'It answers "what does it take?": do this, and that follows.',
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
    examples: [
      ['child', 'Asked for a snack straight after lunch', "You just ate, and you're hungry already?", 'さっき食べたのに、もうおなかすいたの？', 'さっきたべたのに、もうおなかすいたの？'],
      ['child', 'At the front door in winter', "It's cold, and you don't want your jacket?", '寒いのに、上着いらないの？', 'さむいのに、うわぎいらないの？'],
      ['friend', 'Complaining about dinner', "I went to the trouble of cooking, and they wouldn't eat it.", 'せっかく作ったのに、食べてくれなかった。', 'せっかくつくったのに、たべてくれなかった。'],
      ['stranger', 'Small talk at a busy park', "It's crowded even though it's a weekday, isn't it?", '平日なのに、混んでいますね。', 'へいじつなのに、こんでいますね。'],
    ],
  },
  {
    id: 'saseru', form: '〜せる / 〜させる', meaning: 'Let, or make, someone do',
    build: ['う verbs: change the last sound to its あ version, then add せる: 飲む → 飲ませる', 'Verbs ending in う use わ: 払う → 払わせる', 'る verbs: る becomes させる: 食べる → 食べさせる', 'する → させる, 来る → 来させる'],
    hook: 'One form for both "let" and "make". The situation tells you which.',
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
      ['friend', 'You brought snacks', 'Do you want some, if you like?', 'よかったら食べる？', 'よかったらたべる？'],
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

export const patternOf = (item: Pick<Item, 'pattern'>) => PATTERNS.find((p) => p.id === item.pattern);

/** What the grader must see in the answer. Tone drills accept any wording that suits the listener. */
export function requiredForm(item: Pick<Item, 'pattern'>): string | null {
  const pattern = patternOf(item);
  return pattern && !pattern.register ? pattern.form : null;
}

export function patternItems(pattern: Pattern, now = Date.now()): Item[] {
  return pattern.examples.map(([audience, context, prompt, kanji, reading, note], i) => ({
    id: `pattern-${pattern.id}-${i + 1}`, prompt, context, audience, kanji, reading, romaji: toRomaji(reading),
    register: audience === 'stranger' ? 'polite' : 'casual', nuance: note ?? pattern.hook, kind: null, pattern: pattern.id,
    source: 'starter', source_model: 'claude-opus-5-6', verified_by: null, verified_at: null, deleted: false,
    updated_at: new Date(now).toISOString(),
    created_at: new Date(now + i).toISOString(), // a millisecond apart, to keep the order
  }));
}

/** What to save to start a drill. Ids are fixed, so one added again, or on another phone, keeps its progress. */
export function startPattern(pattern: Pattern, data: Pick<Collection, 'items' | 'schedules'>, now = Date.now()): { items: Item[]; schedules: Schedule[] } {
  const items = patternItems(pattern, now).filter((i) => !data.items.some((have) => have.id === i.id && !have.deleted));
  // A lesson shows the first two sentences, so ask for the others before those.
  const asked = [...items.slice(2), ...items.slice(0, 2)].filter((i) => !data.schedules.some((s) => s.id === i.id));
  return { items, schedules: asked.map((i, n) => ({ ...newSchedule(i.id, 'production', new Date(now + n).toISOString()), id: i.id })) };
}

/** How far a drill has got. `remembered` counts sentences said correctly again on a later day. */
export function progressOf(pattern: Pattern, { items, schedules }: Pick<Collection, 'items' | 'schedules'>) {
  const known = knownIds(schedules);
  const saved = items.filter((i) => i.pattern === pattern.id);
  const kept = saved.filter((i) => !i.deleted);
  const remembered = kept.filter((i) => known.has(i.id)).length;
  // Deleting every sentence also counts as finished with it, so the path does not get stuck.
  const state = !saved.length ? 'new' : remembered * 2 > kept.length || !kept.length ? 'done' : 'learning';
  return { state, remembered, total: kept.length } as const;
}

/** The form to teach next: the first one not started, once most of the one before it is remembered. Older ones may slip without holding it up. */
export function nextForm(data: Pick<Collection, 'items' | 'schedules'>): Pattern | null {
  const path = PATTERNS.filter((p) => !p.register);
  const at = path.findIndex((p) => progressOf(p, data).state === 'new');
  return at === 0 || (at > 0 && progressOf(path[at - 1], data).state === 'done') ? path[at] : null;
}

/** The next form, if today's session has room for all its sentences. */
export function formForToday(data: Collection, now = new Date()): Pattern | null {
  const form = nextForm(data);
  if (!form) return null;
  const added = startPattern(form, data, now.getTime() - 1000); // already due
  const queue = buildQueue([...data.items, ...added.items], [...data.schedules, ...added.schedules], data.attempts, now);
  return added.schedules.every((s) => queue.some((q) => q.id === s.id)) ? form : null;
}
