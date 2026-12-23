import type { Audience } from './types.js';

export interface Line { japanese: string; reading: string; english: string }

export interface Scene {
  id: string;
  title: string;
  audience: Audience;
  setup: string; // told to the learner
  character: string; // told to the model
  opener: Line;
}

// Openers were written by an AI model and are not yet checked by a person.
export const SCENES: Scene[] = [
  {
    id: 'dinner', title: 'Dinner time', audience: 'child', setup: 'Your two-year-old has pushed the vegetables away. Get them to try a little.',
    character: "the learner's two-year-old child, who does not want the vegetables, but can be won over by blowing on them, a game, or a small promise",
    opener: { japanese: 'やだ！いらない！', reading: 'やだ！いらない！', english: "No! Don't want it!" },
  },
  {
    id: 'park', title: 'Leaving the park', audience: 'child', setup: "It's time to go home, but your two-year-old wants to keep playing.",
    character: "the learner's two-year-old child, who wants one more go on the slide and gives in if offered a limit or something nice at home",
    opener: { japanese: 'まだあそぶ！', reading: 'まだあそぶ！', english: 'Still playing!' },
  },
  {
    id: 'bedtime', title: 'Bedtime', audience: 'child', setup: 'Your two-year-old is stalling at bedtime.',
    character: "the learner's two-year-old child at bedtime, who asks for another book, then water, then says it is dark and scary",
    opener: { japanese: 'えほん、もういっかい！', reading: 'えほん、もういっかい！', english: 'Book, again!' },
  },
  {
    id: 'sandbox', title: 'At the sandbox', audience: 'stranger', setup: 'Another parent starts chatting while your children play together.',
    character: 'a friendly parent at the park, meeting the learner for the first time, whose three-year-old is playing next to the learner\'s child. Polite です/ます speech. Asks about the child, the neighbourhood and how often they come',
    opener: { japanese: 'こんにちは。お子さん、おいくつですか？', reading: 'こんにちは。おこさん、おいくつですか？', english: 'Hello. How old is your child?' },
  },
  {
    id: 'contacts', title: 'Staying in touch', audience: 'stranger', setup: "You've been chatting with another parent. Suggest meeting again and swap contacts.",
    character: "a parent the learner has just spent an hour with at the park. Polite and warm, a little shy, happy to meet again but busy at weekends. Lets the learner make the suggestion",
    opener: { japanese: '今日は楽しかったですね。子どもたちも仲良く遊んでくれて。', reading: 'きょうはたのしかったですね。こどもたちもなかよくあそんでくれて。', english: 'Today was fun, wasn\'t it? And the kids played so nicely together.' },
  },
  {
    id: 'plans', title: 'Making plans', audience: 'friend', setup: 'A friend wants to meet this weekend. Agree on a day, a time and a place.',
    character: 'a close friend of the learner, casual plain speech, free on Saturday afternoon or Sunday morning, open to any place that is easy with small children',
    opener: { japanese: '久しぶり！今週末、空いてる？', reading: 'ひさしぶり！こんしゅうまつ、あいてる？', english: 'Long time no see! Are you free this weekend?' },
  },
];

export const MAX_TURNS = 10; // the learner's own; enough for a few minutes, and it bounds the cost

export interface Turn { who: 'me' | 'them'; text: string; spoken: boolean }
export interface Reply extends Line { over: boolean }
