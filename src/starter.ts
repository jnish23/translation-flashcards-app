import type { Audience, Item } from './types.js';

type Row = [id: string, audience: Audience, situation: string, english: string, kanji: string, reading: string, romaji: string, note: string];

// Written by an AI model and not yet checked by a person, so every one starts as unverified.
// Order is the order they are introduced: parenting and meeting people are interleaved.
const ROWS: Row[] = [
  ['c-hot', 'child', 'Meals: the food is hot', "It's hot, so blow on it.", '熱いから、ふーふーしてね。', 'あついから、ふーふーしてね。', 'atsui kara, fuufuu shite ne.', 'ふーふーする is the everyday word for blowing on hot food.'],
  ['s-age', 'stranger', 'Another parent at the park', 'How old is your child?', 'お子さん、おいくつですか？', 'おこさん、おいくつですか？', 'okosan, oikutsu desu ka?', "Use お子さん for someone else's child, never for your own."],
  ['c-more', 'child', 'Meals: the plate is empty', 'Do you want some more?', 'もっと食べる？', 'もっとたべる？', 'motto taberu?', 'Offering with a plain verb and rising tone.'],
  ['c-shoes', 'child', 'Getting dressed: at the front door', 'Can you put your shoes on by yourself?', '自分で靴はける？', 'じぶんでくつはける？', 'jibun de kutsu hakeru?', 'はく is for things worn on the feet and legs; はける is "can put on".'],
  ['f-park', 'friend', 'Making plans by message', 'Do you want to go to the park together this weekend?', '今週末、一緒に公園行かない？', 'こんしゅうまつ、いっしょにこうえんいかない？', 'konshuumatsu, issho ni kouen ikanai?', 'The plain negative question is the normal casual invitation.'],
  ['c-bath', 'child', 'Bath time', "It's bath time. Let's get in together.", 'お風呂の時間だよ。一緒に入ろう。', 'おふろのじかんだよ。いっしょにはいろう。', 'ofuro no jikan da yo. issho ni hairou.', 'You 入る a bath in Japanese.'],
  ['c-climb', 'child', 'Setting limits at the park', "That's dangerous, so don't climb up there.", '危ないから、そこに登らないでね。', 'あぶないから、そこにのぼらないでね。', 'abunai kara, soko ni noboranaide ne.', 'Reason + から, then ～ないでね for a gentle "don\'t".'],
  ['s-mine', 'stranger', 'Another parent asks about your child', 'Mine is two.', 'うちの子は二歳です。', 'うちのこはにさいです。', 'uchi no ko wa nisai desu.', 'うちの子 is the natural way to say "my child" to others.'],
  ['c-hurt', 'child', 'Comforting after a fall', "That hurt, didn't it? You're okay now.", '痛かったね。もう大丈夫だよ。', 'いたかったね。もうだいじょうぶだよ。', 'itakatta ne. mou daijoubu da yo.', 'Naming the feeling first, with past tense + ね, is how you show sympathy.'],
  ['c-teeth', 'child', 'Bedtime', "Let's brush your teeth before bed.", '寝る前に、歯みがきしようね。', 'ねるまえに、はみがきしようね。', 'neru mae ni, hamigaki shiyou ne.', 'Dictionary form + 前に means "before doing".'],
  ['s-slow', 'stranger', 'A conversation is going too fast', "I'm still learning Japanese, so could you speak a little more slowly?", 'まだ日本語を勉強中なので、もう少しゆっくり話していただけますか？', 'まだにほんごをべんきょうちゅうなので、もうすこしゆっくりはなしていただけますか？', 'mada nihongo o benkyouchuu na node, mou sukoshi yukkuri hanashite itadakemasu ka?', '～ていただけますか is a polite request, good for strangers, teachers and staff.'],
  ['c-hand', 'child', 'Crossing the road', "A car's coming, so hold my hand.", '車が来るから、手つないでね。', 'くるまがくるから、てつないでね。', 'kuruma ga kuru kara, te tsunaide ne.', '手をつなぐ is "hold hands"; を often drops in speech.'],
  ['c-elephant', 'child', 'At the zoo', 'Look, the elephant is eating its food!', '見て、ぞうさんがごはん食べてるよ！', 'みて、ぞうさんがごはんたべてるよ！', 'mite, zousan ga gohan tabeteru yo!', 'Animals get さん when talking to small children.'],
  ['f-late', 'friend', 'Messaging on the way to meet', "Sorry, it looks like I'll be a little late.", 'ごめん、ちょっと遅れそう。', 'ごめん、ちょっとおくれそう。', 'gomen, chotto okuresou.', 'Verb stem + そう means "it looks like".'],
  ['c-jacket', 'child', 'Getting dressed: going out', "It's cold, so let's put a jacket on.", '寒いから、上着着ようね。', 'さむいから、うわぎきようね。', 'samui kara, uwagi kiyou ne.', '着る is for clothes on the upper or whole body (jackets, pajamas); はく is for the feet and legs.'],
  ['c-hit', 'child', 'Setting limits', "No hitting. It hurts.", '叩いちゃだめだよ。痛いよ。', 'たたいちゃだめだよ。いたいよ。', 'tataicha dame da yo. itai yo.', '～ちゃだめ is the spoken form of ～てはだめ.'],
  ['s-play', 'stranger', 'Getting on well with another parent', "If you'd like, shall we play together sometime?", 'よかったら、今度一緒に遊びませんか？', 'よかったら、こんどいっしょにあそびませんか？', 'yokattara, kondo issho ni asobimasen ka?', 'よかったら softens an invitation so it is easy to decline.'],
  ['c-onebook', 'child', 'Bedtime: setting a limit', "One more book, then it's sleep time.", 'あと一冊読んだら、ねんねだよ。', 'あといっさつよんだら、ねんねだよ。', 'ato issatsu yondara, nenne da yo.', '～たら here means "once we have"; ねんね is a toddler word for sleep.'],
  ['c-rain', 'child', "Explaining why you can't go out", "It's raining, so we can't go outside.", '雨が降ってるから、お外に行けないんだ。', 'あめがふってるから、おそとにいけないんだ。', 'ame ga futteru kara, osoto ni ikenai n da.', '～んだ gives the sentence an explaining tone.'],
  ['s-seat', 'stranger', 'A crowded cafe or bench', 'Excuse me, is this seat free?', 'すみません、ここ空いていますか？', 'すみません、ここあいていますか？', 'sumimasen, koko aite imasu ka?', '空く (あく) is "to become free".'],
  ['c-dry', 'child', 'After the bath', "Let's dry you off properly so you don't catch a cold.", '風邪ひかないように、ちゃんと拭こうね。', 'かぜひかないように、ちゃんとふこうね。', 'kaze hikanai you ni, chanto fukou ne.', '～ないように means "so that ... doesn\'t happen".'],
  ['c-fiveminutes', 'child', 'Leaving the park', "Let's play five more minutes and then go home.", 'あと五分遊んだら、帰ろうね。', 'あとごふんあそんだら、かえろうね。', 'ato gofun asondara, kaerou ne.', 'あと + amount means "... more".'],
  ['s-name', 'stranger', 'Introducing yourself', "Nice to meet you. I'm [your name].", 'はじめまして。田中といいます。よろしくお願いします。', 'はじめまして。たなかといいます。よろしくおねがいします。', 'hajimemashite. tanaka to iimasu. yoroshiku onegaishimasu.', 'Say your own name in place of 田中.'],
  ['c-sit', 'child', 'Meals: standing up while eating', "If you don't sit down to eat, you'll spill it.", '座って食べないと、こぼしちゃうよ。', 'すわってたべないと、こぼしちゃうよ。', 'suwatte tabenai to, koboshichau yo.', '～ないと gives the consequence of not doing something.'],
  ['c-book', 'child', 'Bedtime', 'Which picture book shall we read?', 'どの絵本読む？', 'どのえほんよむ？', 'dono ehon yomu?', 'Picture books are 絵本. どの goes before a noun.'],
  ['f-fever', 'friend', 'Cancelling plans', 'My kid has a fever, so can we do it another time?', '子どもが熱出しちゃって、また今度でもいい？', 'こどもがねつだしちゃって、またこんどでもいい？', 'kodomo ga netsu dashichatte, mata kondo demo ii?', '～ちゃって gives a reason with a feeling of "unfortunately".'],
  ['c-rinse', 'child', 'Washing hair in the bath', "I'm going to rinse your hair. Close your eyes.", '髪流すよ。おめめつぶってね。', 'かみながすよ。おめめつぶってね。', 'kami nagasu yo. omeme tsubutte ne.', 'おめめ is the toddler word for eyes.'],
  ['s-near', 'stranger', 'Small talk with another parent', 'Do you live nearby?', 'お近くにお住まいですか？', 'おちかくにおすまいですか？', 'ochikaku ni osumai desu ka?', 'お住まいですか is a more respectful way to say 住んでいますか.'],
  ['c-scared', 'child', 'Comforting after a loud noise', "That was scary, wasn't it? I'm right here.", '怖かったね。ここにいるよ。', 'こわかったね。ここにいるよ。', 'kowakatta ne. koko ni iru yo.', 'No subject needed; いるよ is enough.'],
  ['c-turns', 'child', 'At the slide', "Let's take turns.", '順番こしようね。', 'じゅんばんこしようね。', 'junbanko shiyou ne.', '順番こ is the child-friendly form of 順番.'],
  ['s-sorry', 'stranger', 'Your child pushed another child', "I'm sorry, my child pushed yours. Are they okay?", 'すみません、うちの子が押してしまって。大丈夫ですか？', 'すみません、うちのこがおしてしまって。だいじょうぶですか？', 'sumimasen, uchi no ko ga oshite shimatte. daijoubu desu ka?', '～てしまって shows regret and trails off politely.'],
  ['c-lion', 'child', 'At the zoo', "The lion is sleeping, so let's watch quietly.", 'ライオンさん寝てるから、静かに見ようね。', 'ライオンさんねてるから、しずかにみようね。', 'raionsan neteru kara, shizuka ni miyou ne.', '静かに is the adverb form of 静か.'],
  ['f-tired', 'friend', 'Chatting about parenting', "I haven't been getting enough sleep lately.", '最近、ずっと寝不足なんだよね。', 'さいきん、ずっとねぶそくなんだよね。', 'saikin, zutto nebusoku nan da yo ne.', '～なんだよね shares something about yourself and invites a reply.'],
  ['c-proud', 'child', 'Praising', 'You did it all by yourself! Amazing!', '一人でできたね！すごい！', 'ひとりでできたね！すごい！', 'hitori de dekita ne! sugoi!', '自分でできたね is just as natural.'],
  ['s-cold', 'stranger', 'Small talk about the weather', "It's gotten cold lately, hasn't it?", '最近、寒くなってきましたね。', 'さいきん、さむくなってきましたね。', 'saikin, samuku natte kimashita ne.', '～てきました describes a change up to now.'],
  ['c-breakfast', 'child', 'Meals: calling to the table', "Breakfast is ready. Let's sit down.", '朝ごはんできたよ。座ろうね。', 'あさごはんできたよ。すわろうね。', 'asagohan dekita yo. suwarou ne.', 'できた covers "is ready".'],
  ['s-line', 'stranger', 'Staying in touch with another parent', "If you don't mind, shall we exchange LINE contacts?", 'よかったら、LINE交換しませんか？', 'よかったら、ラインこうかんしませんか？', 'yokattara, rain koukan shimasen ka?', 'LINE is the usual way to stay in touch in Japan.'],
  ['f-fun', 'friend', 'Saying goodbye after meeting up', "That was fun. Let's hang out again!", '楽しかったね。また遊ぼう！', 'たのしかったね。またあそぼう！', 'tanoshikatta ne. mata asobou!', 'Adults also use 遊ぶ for spending time with friends.'],
  ['s-often', 'stranger', 'Small talk at the park', 'Do you come to this park often?', 'この公園にはよく来られるんですか？', 'このこうえんにはよくこられるんですか？', 'kono kouen ni wa yoku korareru n desu ka?', '来られる here is respectful, not "can come". よく来るんですか is also fine.'],
  ['s-leave', 'stranger', 'Ending a chat politely', "Well, we should get going. Let's play again sometime.", 'じゃあ、そろそろ帰りますね。また遊びましょうね。', 'じゃあ、そろそろかえりますね。またあそびましょうね。', 'jaa, sorosoro kaerimasu ne. mata asobimashou ne.', 'そろそろ signals that it is about time.'],
];

export function starterItems(now = Date.now()): Item[] {
  return ROWS.map(([id, audience, context, prompt, kanji, reading, romaji, nuance], i) => ({
    id: `starter-${id}`, prompt, context, audience, kanji, reading, romaji,
    register: audience === 'stranger' ? 'polite' : 'casual', nuance,
    source: 'starter', source_model: 'claude-opus-5-6', kind: null, pattern: null, verified_by: null, verified_at: null, deleted: false,
    updated_at: new Date(0).toISOString(), // any real edit, from any device, is newer
    // A millisecond apart and in the past: this keeps the order, and all are due at once.
    created_at: new Date(now - ROWS.length + i).toISOString(),
  }));
}
