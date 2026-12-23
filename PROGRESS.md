# Progress

Brief: `japanese-app-prompt.md`. Architecture and rules: `CLAUDE.md`.

## Milestones
1. **Typed practice you can trust**: built on branch `milestone-1-typed-practice`. The Vercel preview works: sign-in and a practice session were done there on 2026-12-22. Not in production yet.
2. **Speaking**: built on the same branch. Recording, transcription and grading work on the learner's Android phone (2026-12-22). The first transcriber failed the 90% bar; `gemini-helium` passed and replaced it (below). A second set of sentences confirmed it, with a caveat noted below.
3. **"I couldn't say it"**: built 2026-12-22, on the preview. In Translate, "Save for later" keeps a note offline; "Find the Japanese" looks it up, and saving an option turns the note into a card. Phrases can send 15 unverified sentences at a time to someone, and the Japanese can be corrected there. The home-screen icon has a long-press shortcut. Not yet tried on a phone.
4. **Grammar and register drills**: built 2026-12-22, on the preview. Extended the same day, not pushed yet: 22 grammar forms taught one at a time (see "Grammar path"), and 4 "same message, different listener" sets, 100 sentences in all. Any of them can also be added by hand. A grammar drill has to be answered with its form: another natural answer is praised, then asked for again.
5. **Role-play**: built 2026-12-22, on the preview. Six scenes in Study (three with a toddler, two with another parent, one with a friend). Nothing is corrected until the end, then each line is reviewed and can be saved as a card. Conversations are not saved.
6. **Kanji and vocabulary**: built 2026-12-22, on the preview. Reworked the same day after the learner's feedback, not pushed yet: every card says Radical, Kanji or Vocabulary, in its own colour; there is everyday vocabulary beyond the learner's own phrases; and readings are typed. See "Kanji".

## Decisions
- 2026-12-22: Partial rebuild approved. Kept React, Vite, the PWA and Vercel. Replaced storage, scheduling and the browser-held API keys.
- 2026-12-22: Claude is the only provider for milestone 1. Transcription in milestone 2 needs a separate speech service.
- The app needs an API key. A Claude subscription login cannot be used by an app.
- Default model is Haiku, for cost. Set `CLAUDE_MODEL` to switch.
- The Android wrapper is paused, because it cannot reach `/api`.

- 2026-12-22: Romaji converts to hiragana while typing (`src/romaji.ts`, WanaKana plus fixes for double n, tch and capitals).
- 2026-12-22: Speech to text is `gemini-helium` with billing on, so Google does not use the recordings. It is told to write the sounds in hiragana. It replaced `gemini-transcribe-1`, which corrected 40% of deliberate mistakes. Claude's docs list no audio input. Test clips stay on the device (Cache Storage, `speech-test` and `speech-test-2`) so another service can be tried.
- "Hear it" uses the device's own Japanese voice, so it is free, and its quality depends on the phone.
- 2026-12-22: Same-sounding kanji (暑い for 熱い) cost nothing: ignored when spoken, a note when typed. A word that sounds different is still graded as heard, and "It misheard me" lets the learner fix the text and grade again.

## Grader comparison (2026-12-22)
53 answers with expected grades, `tests/grader/cases.json`, prompt g1 unless noted. Run through Claude Code
subagents in batches, **not** through the app's API path, so treat the numbers as a guide.

| Model | Effort | Match | Too strict | Too lenient |
| --- | --- | --- | --- | --- |
| Haiku 5.5 | low | 49 | 3 | 1 |
| Haiku 5.5 | low, prompt g2 | 49 | 2 | 2 |
| Haiku 5.5 | medium | 48 | 1 | 4 |
| Haiku 5.5 | high | 50 | 1 | 2 |
| Sonnet 5.6 | low | 53 | 0 | 0 |

Prompt g5 (current) adds the required form for drills. Same method, Haiku 5.5, 98 cases: 96, including all 13 drill
cases. Both misses were too lenient, and both are the ones listed under g4. The 26 cases for the eight newer forms,
added later and run once the same way: 26 of 26.

Prompt g4 is for hiragana-only transcripts, which Helium writes and which hide small mistakes. The
grader first writes the sentence out normally (`written`, not kept), and anything ungrammatical is an error, never
style. Same method, Haiku 5.5: 24 of 25 hiragana answers in both runs (g3: 23 and 22), and 59 of 60 older cases.
The gain is small, and the new rule names two patterns from the cases, so it is not proof. Still missed: ねぶそくんだよね
(needs な), and once 朝ごはんできたよ, which leaves out "sit down".

Prompt g3, Haiku 5.5 at the subagent's default effort, with spoken examples added: 60 of 60.
The first draft of g3 got 56 of 58 and accepted 開ける for はける, so the sound rule was tightened.

Prompt g2 told the grader to judge the sound, not the spelling. g1 marked 暑い for
熱い as a mistake. What Haiku still misses is borderline wording; it caught every clearly wrong answer.
One run each. The expected grades were written by a model and have not been checked by a person.

## Role-play review (2026-12-22)
Same method, Haiku 5.5. The first prompt missed 3 of 6 mistakes (するよう, たべるても, あるくて): it read past the wrong form.
It now has to copy the line and go through each form before judging. On `tests/grader/roleplay.json` (10 mistakes, 8
good lines): all 10 found and no good line marked wrong, in both runs. Six of the ten are those same mistakes, so only four
are new to it.
Replies stayed in character in all 8 tries, including one that told it to stop playing and explain grammar.

As a backstop, `soundsDifferent` compares a kana answer with the corrected version. If they differ and no mistake is
listed, the app says so. On the 98 grader cases it spoke up on 2 of 52 mistake-free grades: once for a mistake the
grader had missed, once for a dropped が, which was harmless.

## Speech test (2026-12-22, Android phone)
First set: 30 sentence pairs, the same recordings for all three. The sentences are in git history (`src/speechPairs.ts` at `8af562c`).

| Transcriber | Mistakes kept | Correct sentences garbled |
| --- | --- | --- |
| `gemini-transcribe-1` | 18 of 30 | 0 of 30 |
| `gemini-3.5-flash-lite`, by ear | 18 to 23 of 30 | at least 3 |
| **`gemini-helium`, by ear (chosen)** | **29 of 30** | **2 of 30** |

- Helium lost only 新しいの靴. It wrote あめがだから for 雨だから and たかえから for 高いから, which the learner can see and fix before grading.
- Helium needs billing: its free tier allows 20 requests a day. The learner added $10 on 2026-12-22. About $0.80 a month at 30 answers a day (some 430 tokens in and 30 out each, at $1.50 and $7.50 per million).

Notes on `gemini-transcribe-1`: 18 of 30 deliberate mistakes survived (60%). None of the 30 correct sentences gained a mistake.
- Particles: 10 of 12 survived. Lost: お風呂を, and 日本語を (the particle vanished).
- Verb and adjective forms, and similar: 8 of 18 survived. All four wrong て or たら forms were fixed.
- The learner redid a few until the mistake showed, so the true figure is lower.
- `gemini-3.5-flash-lite`, writing by ear, on the same recordings: 18 mistakes kept, 7 corrected, 5 unclear, so 23 of 30 at best. That misses the bar of 27. It also garbled at least 3 correct sentences (はいいてください, ておらってください, さんにんにます). Not used.
- Fallback if Helium proves unreliable: run the two free ones side by side and ask when they differ. They miss different things, so at least one showed 21 to 26 of 30.
- Second set (20 new pairs in toddler speech, what was heard hidden until the end), `gemini-helium`: the screen said 17 of 20 kept, which is under the bar of 18. Two of the three "corrected" ones still show a wrong form (かえよ for かえよう, ぬぎって for ぬぎて); the buttons were unclear and have been reworded. Counted by whether the mistake is still visible, it is 19 of 20. Only 触るないで was truly corrected. The screen reported no invented mistakes, but garbled correct sentences may have been marked as correct by hand, so that figure is not certain. Helium stays.

## Not verified yet
- Whether Helium answers fast and often enough for daily practice. The server retries a 5xx reply three times within 25 seconds. Google does not say that a normal paid account gets fewer 503 (overloaded) errors; its "priority" tier is served first, for about 1.8 times the price.
- `npm run eval:grader` and `npm run eval:roleplay` against the real API. Role-play has only run in the browser tests with made-up replies, and through subagents.
- Neon: the SQL has only run against a stand-in. After the first deployment, back up, then restore in a private window.
- Romaji conversion on a real phone keyboard. Android was only simulated.
- All 40 starter sentences: reviewed by models only.

## Before the first deployment
- Export a card backup from the current app. Opening the new version copies the old cards into the new store; the originals stay in place.
- Set `ANTHROPIC_API_KEY`, `APP_PASSCODE` and `DATABASE_URL` in Vercel.
- API keys saved in the browser by the old version are still there, unused. Remove them once the server route works.

## Known limits
- If a card is practised on two devices before they sync, only the schedule with more reviews is kept. All attempts are kept.
- `npm audit` lists 9 advisories in development tools (the Capacitor and Xcode chain). None ship in the app.

## Waiting for the learner
To approve:
- `npm run eval:grader` and `npm run eval:roleplay`: 124 and 6 calls to Claude, paid from the API credit.
- Pushing the grammar path and the kanji rework to the preview.
- Production, after the checks under "Before the first deployment".

To try on the phone, on the preview:
1. Practice by voice: how long transcription takes, and any errors.
2. Translate, "Save for later", then "Find the Japanese". Long-press the home-screen icon for the shortcut (it may need reinstalling).
3. Phrases: send some sentences to someone to check, and correct one by hand.
4. Practice: the grammar lesson at the start. Try "Now let me say one", and answer one without using the form. Is one or two new forms a week the right pace?
5. Study: a role-play by voice. Does the reply come fast enough, does it sound like a toddler or a parent, and is the review fair?
6. Study, Kanji: mark the kanji you know, then try a few days of it. Are the three kinds of card clear, does typing the reading help, and is 5 new a day right?

Japanese for a person to check: 40 starter sentences, 100 drill sentences and their notes (`src/patterns.ts`), 6 role-play openers (`src/scenes.ts`), the readings and meanings in the kanji stories (`src/stories.ts`), and the message that asks someone to check (`askText` in `src/exportAnki.ts`).

## Grammar path (2026-12-22)
- Practice opens with a lesson when a form is due: meaning, how to build it, two examples. Then the learner says a sentence the lesson did not show. "I know this already" skips to the next form, with one check in a month. "Not today" puts it off until tomorrow.
- The next form comes once more than half of the newest one's sentences are remembered on a later day (3 days of FSRS stability, as for kanji), and only when today's 5 new and 25 in all have room for all its sentences. A lapse in an older form does not hold it up.
- Order: ないで, てもいい, ちゃだめ, よう, てから, たら, なきゃ, てみる, てくれる, ちゃう, すぎる, そう, える, ようになる, たことがある, ほうがいい, ておく, ながら, みたい, ば, のに, させる. It is a judgement: useful with a toddler first, and each form after the shapes it is built from. No study was found to base it on.
- Simulated: with 8 in 10 right, a form every 3 to 4 days and all 22 in about 11 weeks. With 65% right it slows down by itself, because reviews fill the day.
- Not built: choosing the next form from the mistakes made. It needs a few weeks of real answers first.

## Kanji (milestone 6, 2026-12-22)
- Data: KANJIDIC2 and JMdict through jmdict-simplified 3.6.2+20261221203755, and KanjiVG r20260714, downloaded with the learner's permission. Their checksums matched GitHub's. Sources, licences and how to update: `src/data/README.md`. The app shows the credits under Study, Kanji.
- Order: radicals always before the kanji that use them, and a kanji's vocabulary as soon as all its kanji are taught. Kanji from the learner's own phrases and drills come first, then the starter set, then other everyday ones. Within each group: how often it is needed, divided by how many radicals it takes.
- Why not school order: Japanese children already speak the words, and school years follow writing, not use. Why not plain frequency: the list in KANJIDIC2 is from newspapers (国, 党, 政), and learning a kanji before its pieces wastes the pieces. The closest study found (Loach and Wang 2016, Chinese) puts pieces first and follows frequency, but by calculation only, with no learners. Xu, Chang and Perfetti (2014) found that beginners remembered characters better when those sharing a radical were taught together; read as an abstract only. Nothing found compares school order with others for adults learning Japanese.
- Typed readings: a word needs its own reading (or another the dictionary gives); a kanji accepts any one of its readings; a radical has none. Checked on the device, so it is free and works offline. In a study of 81 first-year students (Aoyama, abstract only), those who learned meaning and pronunciation kept the meaning better than those who learned the meaning alone. The meaning is still self-graded.
- With every drill added there are 172 radicals, 242 kanji and 352 words. Names and stories were written by an AI model and reviewed by a second one, which also found six words taught with the wrong one of several readings (本 as もと). A test now refuses a listed word whose reading is unclear. No person has checked them. WaniKani and Heisig were only compared from memory.
- Any other everyday kanji in a phrase works too, with KanjiVG's own parts, but starts without a story. The learner can write one.
- It has its own allowance, 25 reviews and 5 new a day, so it never takes room from speaking. In a simulation with 9 in 10 right and 70% of the kanji already known, everything is met in about 5 months, at about 21 cards a day.

Limits:
- Words are found by matching a dictionary of common words, so rare words, names, and most single kanji inside a longer run (昼 in お昼食べよう) are left out.
- A correct typed reading says nothing about the meaning: the learner still has to be honest about that.
