import { toRomaji } from 'wanakana';
import type { Line } from './scenes.js';
import type { Audience, Item } from './types.js';

type Row = [id: string, audience: Audience, situation: string, theyMean: string, they: string, theyReading: string, youMean: string, kanji: string, reading: string, note: string];

/**
 * Someone says something and the learner answers. On screen are only the situation and what is true, never the question,
 * so it has to be understood by ear. Written by an AI model and not yet checked by a person.
 * Ids are saved with cards: never rename one.
 * Phone voices read 十分 as じゅうぶん and a bare 行った as おこなった, so write 10分 and に行った.
 */
const ROWS: Row[] = [
  ['age', 'stranger', 'Another parent at the park. Your child turned two last month.', 'How old is your child?', 'お子さん、おいくつですか？', 'おこさん、おいくつですか？', 'My child turned two last month.', '先月、二歳になりました。', 'せんげつ、にさいになりました。', 'になりました says it has just happened. 二歳です is fine too.'],
  ['look', 'child', 'Your child has built a tall tower of blocks.', 'Look, look!', 'みてみて！', 'みてみて！', "Wow, it's so tall! Did you make it by yourself?", 'わあ、高いね！自分で作ったの？', 'わあ、たかいね！じぶんでつくったの？', '～の？ makes a question sound interested and gentle.'],
  ['late', 'friend', "You are meeting at a cafe. You're already there, and in no hurry.", "Sorry, I'll be about ten minutes late!", 'ごめん、10分くらい遅れる！', 'ごめん、じゅっぷんくらいおくれる！', "That's fine. Take your time.", '大丈夫だよ。ゆっくり来てね。', 'だいじょうぶだよ。ゆっくりきてね。', 'ゆっくり is "slowly", and here "without hurrying".'],
  ['knee', 'child', 'At the park. Your child comes to you in tears.', 'Ow!', 'いたい！', 'いたい！', 'Where does it hurt? Show me.', 'どこが痛いの？見せて。', 'どこがいたいの？みせて。', '見せて is the て form of 見せる, "to show".'],
  ['near', 'stranger', 'Chatting with another parent. You live about ten minutes away on foot.', 'Do you live around here?', 'この辺にお住まいなんですか？', 'このへんにおすまいなんですか？', "Yes, it's about ten minutes on foot.", 'はい、歩いて10分くらいです。', 'はい、あるいてじゅっぷんくらいです。', '歩いて, "walking", is how you say "on foot".'],
  ['up', 'child', 'Walking home. Your hands are full of shopping.', 'Pick me up!', 'だっこ！', 'だっこ！', 'Wait a little, okay? My hands are full right now.', 'ちょっと待ってね。今、荷物で手がいっぱいなんだ。', 'ちょっとまってね。いま、にもつでてがいっぱいなんだ。', '～なんだ gives a reason softly.'],
  ['tummy', 'child', 'On the sofa at home. Your child looks a bit unhappy.', 'My tummy hurts.', 'おなかいたい。', 'おなかいたい。', 'Shall I rub your tummy?', 'おなか、なでなでしようか？', 'おなか、なでなでしようか？', 'なでなで comes from なでる, "to stroke". Add する to use it as a verb.'],
  ['bring', 'friend', "A friend is coming for dinner. You're cooking, but have nothing to drink.", 'Shall I bring something?', '何か持って行こうか？', 'なにかもっていこうか？', 'Then could I ask you to bring drinks?', 'じゃあ、飲み物お願いしてもいい？', 'じゃあ、のみものおねがいしてもいい？', 'お願いしてもいい？ is a light way to accept an offer.'],
  ['thirsty', 'child', 'Out for a walk. You have water and tea in your bag.', "I'm thirsty.", 'のどかわいた。', 'のどかわいた。', 'Which do you want, water or tea?', 'お水とお茶、どっちがいい？', 'おみずとおちゃ、どっちがいい？', 'A と B、どっちがいい？ works for any two things.'],
  ['clothes', 'stranger', 'Another parent looks at what your child is wearing. A friend gave it to you.', 'Those are cute clothes.', 'かわいいお洋服ですね。', 'かわいいおようふくですね。', 'Thank you. A friend gave them to me.', 'ありがとうございます。友達にもらったんです。', 'ありがとうございます。ともだちにもらったんです。', 'もらう is "to receive", so the giver takes に.'],
  ['scared', 'child', 'Bedtime. The light is off.', "I'm scared.", 'こわい。', 'こわい。', "It's okay. I'm right beside you.", '大丈夫。そばにいるよ。', 'だいじょうぶ。そばにいるよ。', 'そば is "beside" someone. そばにいるよ is a natural way to comfort a child.'],
  ['open', 'child', 'Your child hands you a snack. Dinner is nearly ready.', 'Open it!', 'あけて！', 'あけて！', "Let's eat it after dinner.", 'ごはんのあとで食べようね。', 'ごはんのあとでたべようね。', 'Noun + のあとで is "after".'],
  ['lately', 'friend', 'A friend calls. You have been a bit busy, but you are well.', 'How have you been lately?', '最近どう？', 'さいきんどう？', "I'm a bit busy, but I'm doing well.", 'ちょっと忙しいけど、元気だよ。', 'ちょっといそがしいけど、げんきだよ。', 'けど joins two halves of a sentence, like "but".'],
  ['washed', 'child', "Before a snack. Your child's hands are still wet.", 'I washed my hands!', 'おててあらった！', 'おててあらった！', "Good job! Let's wipe them dry.", 'えらいね！ふきふきしようね。', 'えらいね！ふきふきしようね。', 'ふきふき comes from 拭く, "to wipe". えらい is praise for doing the right thing.'],
  ['nursery', 'stranger', 'Talking with another parent. Your child starts nursery in April.', 'Does your child go to nursery?', '保育園に通っているんですか？', 'ほいくえんにかよっているんですか？', 'No, my child starts in April.', 'いえ、四月から通うんです。', 'いえ、しがつからかようんです。', '通う is to go somewhere regularly.'],
  ['love', 'child', 'A hug before bed.', 'I love you!', 'だいすき！', 'だいすき！', 'I love you too. Big squeeze!', '大好きだよ。ぎゅーっ！', 'だいすきだよ。ぎゅーっ！', '大好き is what families really say. ぎゅー is the sound of a tight hug.'],
  ['time', 'friend', "You are meeting tomorrow. You're free from ten.", 'What time shall we say tomorrow?', '明日、何時にする？', 'あした、なんじにする？', 'Any time from ten is fine.', '十時からなら大丈夫だよ。', 'じゅうじからならだいじょうぶだよ。', 'なら is "if it is".'],
  ['foam', 'child', 'In the bath. You have a soapy sponge in your hand.', 'Wash my back!', 'せなか、あらって！', 'せなか、あらって！', "Let's scrub your back.", '背中、ごしごししようね。', 'せなか、ごしごししようね。', 'ごしごし is the sound word for scrubbing.'],
  ['hat', 'stranger', "Someone runs after you with a small hat. It is your child's.", "Excuse me, is this your child's hat?", 'すみません、これ、お子さんの帽子ですか？', 'すみません、これ、おこさんのぼうしですか？', "Oh, yes, it is! Thank you very much.", 'あ、そうです！ありがとうございます。', 'あ、そうです！ありがとうございます。', 'そうです answers "is it...?" without repeating the noun.'],
  ['skill', 'stranger', 'Another parent, after you have talked for a while. You feel you still have a long way to go.', 'Your Japanese is very good.', '日本語、お上手ですね。', 'にほんご、おじょうずですね。', 'Thank you. I still have a long way to go.', 'ありがとうございます。まだまだです。', 'ありがとうございます。まだまだです。', 'まだまだです is the usual modest reply.'],
];

const idOf = (id: string) => `heard-${id}`;

/** What is heard, by card id. */
export const HEARD: ReadonlyMap<string, Line> = new Map(ROWS.map(([id, , , english, japanese, reading]) => [idOf(id), { japanese, reading, english }]));

/** The cards. `created` gives each its place among the starter set: see src/db.ts. */
export const heardItems = (created: (i: number) => string): Item[] => ROWS.map(([id, audience, context, , , , prompt, kanji, reading, nuance], i) => ({
  id: idOf(id), prompt, context, audience, kanji, reading, romaji: toRomaji(reading), register: audience === 'stranger' ? 'polite' : 'casual', nuance,
  source: 'starter', source_model: 'claude-opus-5-6', kind: null, pattern: null, verified_by: null, verified_at: null, deleted: false,
  updated_at: new Date(0).toISOString(), created_at: created(i),
}));

/** What the grader is told was to be said. A reply is open: anything that fits what was heard, and is true here, will do. */
export const taskFor = (item: Pick<Item, 'id' | 'prompt'>) => (HEARD.has(item.id) ? `A fitting reply to "${HEARD.get(item.id)!.japanese}" for example: "${item.prompt}" Other replies are fine too, but one that says something untrue in this situation does not convey the intent.` : item.prompt);
