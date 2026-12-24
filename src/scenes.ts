import type { Audience } from './types.js';

export interface Line { japanese: string; reading: string; english: string }

export interface Scene {
  id: string;
  title: string;
  audience: Audience;
  setup: string; // told to the learner
  character: string; // told to the model
  opener: Line;
  other: Line; // a second way to begin, so that it does not always start the same
}

// Openers were written by an AI model and are not yet checked by a person.
export const SCENES: Scene[] = [
  {
    id: 'dinner', title: 'Dinner time', audience: 'child', setup: 'Your two-year-old has pushed the vegetables away. Get them to try a little.',
    character: "the learner's two-year-old child, who does not want the vegetables, but can be won over by blowing on them, a game, or a small promise",
    opener: { japanese: 'やだ！いらない！', reading: 'やだ！いらない！', english: "No! Don't want it!" },
    other: { japanese: 'これ、きらい！', reading: 'これ、きらい！', english: "Don't like this!" },
  },
  {
    id: 'park', title: 'Leaving the park', audience: 'child', setup: "It's time to go home, but your two-year-old wants to keep playing.",
    character: "the learner's two-year-old child, who wants one more go on the slide and gives in if offered a limit or something nice at home",
    opener: { japanese: 'まだあそぶ！', reading: 'まだあそぶ！', english: 'Still playing!' },
    other: { japanese: 'すべりだい、もういっかい！', reading: 'すべりだい、もういっかい！', english: 'Slide, one more time!' },
  },
  {
    id: 'bedtime', title: 'Bedtime', audience: 'child', setup: 'Your two-year-old is stalling at bedtime.',
    character: "the learner's two-year-old child at bedtime, who asks for another book, then water, then says it is dark and scary",
    opener: { japanese: 'えほん、もういっかい！', reading: 'えほん、もういっかい！', english: 'Book, again!' },
    other: { japanese: 'まだねむくない！', reading: 'まだねむくない！', english: 'Not sleepy yet!' },
  },
  {
    id: 'sandbox', title: 'At the sandbox', audience: 'stranger', setup: 'Another parent starts chatting while your children play together.',
    character: 'a friendly parent at the park, meeting the learner for the first time, whose three-year-old is playing next to the learner\'s child. Polite です/ます speech. Asks about the child, the neighbourhood and how often they come',
    opener: { japanese: 'こんにちは。お子さん、おいくつですか？', reading: 'こんにちは。おこさん、おいくつですか？', english: 'Hello. How old is your child?' },
    other: { japanese: 'こんにちは。この公園、よく来られるんですか？', reading: 'こんにちは。このこうえん、よくこられるんですか？', english: 'Hello. Do you come to this park often?' },
  },
  {
    id: 'contacts', title: 'Staying in touch', audience: 'stranger', setup: "You've been chatting with another parent. Suggest meeting again and swap contacts.",
    character: "a parent the learner has just spent an hour with at the park. Polite and warm, a little shy, happy to meet again but busy at weekends. Lets the learner make the suggestion",
    opener: { japanese: '今日は楽しかったですね。子どもたちも仲良く遊んでくれて。', reading: 'きょうはたのしかったですね。こどもたちもなかよくあそんでくれて。', english: 'Today was fun, wasn\'t it? And the kids played so nicely together.' },
    other: { japanese: 'もうこんな時間ですね。今日はありがとうございました。', reading: 'もうこんなじかんですね。きょうはありがとうございました。', english: 'Look how late it is. Thank you for today.' },
  },
  {
    id: 'plans', title: 'Making plans', audience: 'friend', setup: 'A friend wants to meet this weekend. Agree on a day, a time and a place.',
    character: 'a close friend of the learner, casual plain speech, free on Saturday afternoon or Sunday morning, open to any place that is easy with small children',
    opener: { japanese: '久しぶり！今週末、空いてる？', reading: 'ひさしぶり！こんしゅうまつ、あいてる？', english: 'Long time no see! Are you free this weekend?' },
    other: { japanese: 'ねえ、土曜か日曜、会えない？', reading: 'ねえ、どようかにちよう、あえない？', english: 'Hey, can we meet on Saturday or Sunday?' },
  },
  {
    id: 'bath', title: 'Bath time', audience: 'child', setup: "It's bath time, but your two-year-old is busy playing with toy trains.",
    character: "the learner's two-year-old child, who is playing with toy trains and does not want a bath, but likes bubbles and comes along if a toy can come too",
    opener: { japanese: 'おふろ、いや！', reading: 'おふろ、いや！', english: 'No bath!' },
    other: { japanese: 'でんしゃであそぶ！', reading: 'でんしゃであそぶ！', english: 'Playing trains!' },
  },
  {
    id: 'dressing', title: 'Getting dressed', audience: 'child', setup: 'You need to leave soon. Your two-year-old wants to do everything alone, and not in the clothes you chose.',
    character: "the learner's two-year-old child, who wants to dress without help, gets stuck, and refuses one of the clothes. Happy when given a choice or praised",
    opener: { japanese: 'じぶんで！', reading: 'じぶんで！', english: 'By myself!' },
    other: { japanese: 'これ、きない！', reading: 'これ、きない！', english: 'Not wearing this!' },
  },
  {
    id: 'pickup', title: 'Nursery pick-up', audience: 'stranger', setup: 'You are picking up your two-year-old from nursery. The teacher tells you about the day. Ask how it went.',
    character: "a nursery teacher handing the learner's child over at the end of the day. Polite and warm. Says the child ate well but hardly napped, answers questions about the day, and mentions something to bring tomorrow",
    opener: { japanese: 'お帰りなさい。今日も元気に遊んでいましたよ。', reading: 'おかえりなさい。きょうもげんきにあそんでいましたよ。', english: 'Welcome back. We had another day of happy playing.' },
    other: { japanese: 'お疲れさまです。今日はお昼寝、あまりしなかったんですよ。', reading: 'おつかれさまです。きょうはおひるね、あまりしなかったんですよ。', english: 'Hello. There was not much of a nap today.' },
  },
  {
    id: 'visit', title: 'A friend comes over', audience: 'friend', setup: 'A friend has just arrived at your home with their three-year-old. Make them feel welcome.',
    character: 'a close friend of the learner, visiting their home for the first time with a three-year-old. Casual plain speech. Has brought some sweets, asks where to put things, and is glad of a drink',
    opener: { japanese: 'おじゃまします！これ、よかったら食べて。', reading: 'おじゃまします！これ、よかったらたべて。', english: 'Hi, thanks for having us! This is for you, if you like.' },
    other: { japanese: 'おじゃまします！わあ、すてきなおうちだね。', reading: 'おじゃまします！わあ、すてきなおうちだね。', english: 'Hi, thanks for having us! Wow, what a lovely home.' },
  },
];

/** Something to talk about for half a minute, to a friend who has just asked. In the same shape as a scene, so the review can use it. */
const talk = (id: string, title: string, japanese: string, reading: string, english: string) => {
  const opener = { japanese, reading, english };
  return { id: `talk-${id}`, title, audience: 'friend' as const, setup: `A friend asks: "${english}" The learner answers with a short talk of several sentences.`, character: 'a close friend of the learner', opener, other: opener };
};
export const TALKS: Scene[] = [
  talk('today', 'What you did today', '今日、何してた？', 'きょう、なにしてた？', 'What have you been doing today?'),
  talk('dinner', 'What you ate last night', '昨日の夜、何食べた？', 'きのうのよる、なにたべた？', 'What did you eat last night?'),
  talk('kid', 'How your child is doing', '最近、子どもどう？', 'さいきん、こどもどう？', 'How is your kid doing lately?'),
  talk('weekend', 'Your weekend', '週末、何してた？', 'しゅうまつ、なにしてた？', 'What did you do at the weekend?'),
  talk('plans', 'Your plans for next week', '来週、何か予定ある？', 'らいしゅう、なにかよていある？', 'Do you have any plans next week?'),
  talk('fun', 'Something nice that happened', '最近、何かいいことあった？', 'さいきん、なにかいいことあった？', 'Has anything nice happened lately?'),
];

/** Begins in one of two ways. Chosen once, so that what is heard, shown and tried again is the same line. */
export const begin = (scene: Scene): Scene => (Math.random() < 0.5 ? scene : { ...scene, opener: scene.other });
export const isTalk = (scene: Scene) => TALKS.some((t) => t.id === scene.id);

/** Two days a week there is something to tell. A different topic each time, then round again. */
export function talkFor(now = new Date()): Scene | null {
  const day = now.getDay();
  if (day !== 3 && day !== 6) return null;
  const week = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / (7 * 86_400_000));
  return TALKS[(week * 2 + Number(day === 6)) % TALKS.length];
}

export const MAX_TURNS = 10; // the learner's own; enough for a few minutes, and it bounds the cost

export interface Turn { who: 'me' | 'them'; text: string; spoken: boolean }
export interface Reply extends Line { over: boolean }
