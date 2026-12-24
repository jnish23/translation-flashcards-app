# Progress

Brief: `japanese-app-prompt.md`. Architecture and rules: `CLAUDE.md`.

## Milestones
1. **Typed practice you can trust**: built on branch `milestone-1-typed-practice`. The Vercel preview works: sign-in and a practice session were done there on 2026-12-22. Not in production yet.
2. **Speaking**: built on the same branch. Recording, transcription and grading work on the learner's Android phone (2026-12-22). The first transcriber failed the 90% bar; `gemini-helium` passed and replaced it (below). A second set of sentences confirmed it, with a caveat noted below.
3. **"I couldn't say it"**: built 2026-12-22, on the preview. In Translate, "Save for later" keeps a note offline; "Find the Japanese" looks it up, and saving an option turns the note into a card. Phrases can send 15 unverified sentences at a time to someone, and the Japanese can be corrected there. The home-screen icon has a long-press shortcut. Not yet tried on a phone.
4. **Grammar and register drills**: built 2026-12-22, on the preview. Extended the same day: 22 grammar forms taught one at a time (see "Grammar path"), and 4 "same message, different listener" sets, 100 sentences in all. Any of them can also be added by hand. A grammar drill has to be answered with its form: another natural answer is praised, then asked for again.
5. **Role-play**: built 2026-12-22, on the preview. Six scenes in Study (three with a toddler, two with another parent, one with a friend). Nothing is corrected until the end, then each line is reviewed and can be saved as a card. Conversations are not saved.
6. **Kanji and vocabulary**: built 2026-12-22, on the preview. Reworked the same day after the learner's feedback: every card says Radical, Kanji or Vocabulary, in its own colour; there is everyday vocabulary beyond the learner's own phrases; and answers are typed. See "Kanji".

**Second round, 2026-12-23** (on the preview): the learner found the grammar overwhelming and asked for up to ten improvements. See "Second round" below.

**Third round, 2026-12-23** (on the preview), both asked for by the learner: a grammar form already known can be swapped for another, and kanji cards are typed and graded by the app.

**Fourth round, 2026-12-23** (built, not pushed): repairs before production, and improvements chosen after looking at what learners like and dislike about other apps. See "Fourth round".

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
- Neon and sync: the SQL has never run against the real Neon. To check: practise on the phone, open the app on a laptop at the same address, and see the same cards and counts.
- Situations ("Get ready for something coming up"): the prompts have never run through the real API.
- Romaji conversion on a real phone keyboard. Android was only simulated.
- All 40 starter sentences: reviewed by models only.

## Production checklist
The code is ready: a review on 2026-12-23 found nothing that loses or doubles data. These steps are left, in order:
1. In the current production app, export a card backup. The new version copies the old cards into its own store and leaves the originals.
2. In Vercel, for Production: `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `APP_PASSCODE` (random, 20 characters or more) and `DATABASE_URL`. Delete `VITE_ANTHROPIC_API_KEY` if it is there: Vite publishes it.
3. Set a monthly spending limit at Anthropic and at Google.
4. Deploy, with the learner's approval.
5. On the phone, open the app, wait a few seconds, close it fully and open it again. The old version has no update notice, so it shows itself once more.
6. Sign in, press "Back up now" in Settings, and speak and grade one answer. This is the first time the SQL runs against the real Neon.
7. Open the app on a second device and see the same cards.
8. Revoke the API keys used by the old version. They are still in the phone's browser storage, unused.

## Known limits
- If the same card is practised on two devices before they sync, the schedule with more reviews is kept, or the later one if equal. So an Again on one can be replaced by a later Good on the other. All attempts are kept.
- Editing a phrase on a device that has not caught up replaces an earlier edit from another device, because the whole phrase is saved. The replaced version stays in Neon, but no screen shows it.
- Each web address keeps its own data in the browser. The preview and production only share through the online backup, and only if they use the same database.
- `npm audit` lists 9 advisories in development tools (the Capacitor and Xcode chain). None ship in the app.

## Waiting for the learner
To approve:
- `npm run eval:grader` and `npm run eval:roleplay`: 133 and 6 calls to Claude, paid from the API credit.
- Pushing the fourth round to the preview.
- Production: see "Production checklist".

To try on the phone, on the preview:
1. Practice by voice: how long transcription takes, and any errors.
2. Translate, "Save for later", then "Find the Japanese". Long-press the home-screen icon for the shortcut (it may need reinstalling).
3. Phrases: send some sentences to someone to check, and correct one by hand.
4. Practice: the new grammar lesson. Does it feel lighter, and is a new form about every two days right? Does fixing a mistake aloud before seeing the answer help, or slow you down?
5. Study: a role-play by voice. Does the reply come fast enough, does it sound like a toddler or a parent, and is the review fair?
6. Study, Kanji: mark the kanji you know, then try a few days of it. Are the three kinds of card clear, is typing both the meaning and the reading too much, how often is a right meaning marked wrong, and is 5 new a day right?

7. Fourth round: does the stopping point after 12 cards come at the right time? Are the cards you answer by ear clear with your phone's voice? Is hearing the answer by itself welcome, or unwelcome in public? Does telling something three times feel useful?

Japanese for a person to check: 40 starter sentences, 20 lines to answer by ear (`src/heard.ts`), 100 drill sentences and 22 later ones with their notes (`src/patterns.ts`), 20 role-play openers and 6 talk questions (`src/scenes.ts`), the readings and meanings in the kanji stories (`src/stories.ts`), and the message that asks someone to check (`askText` in `src/exportAnki.ts`).

## Grammar path (2026-12-22, reworked 2026-12-23)
- Practice opens with one form at most, chosen by the app. First the learner tries a sentence with it. Right: the form is known, there is no lesson, and it is checked in a month. "I know this already" does the same without trying. Either way another form is offered, as often as the learner likes: only a lesson ends the day's grammar. In Study, "I know this, show me another" swaps the suggestion on the spot. Otherwise: guess what a sentence means, see how it is built, change three words, say a new sentence. The other sentences follow over the next days and become review.
- A new form waits while 3 are being learned, or when more than 14 reviews are due or done that day, or when its sentences do not fit in the day. A form is learned when more than half its sentences are remembered on a later day (3 days of FSRS stability).
- A form skipped as known gets its lesson if it is forgotten later. A form missed in the last two days can open a day as a short refresher (simulated: a quarter of days at 85% right, three quarters at 75%).
- Study shows the next form, those being learned, and a folded list of all. Any form can be started by hand.
- Order: ないで, てもいい, ちゃだめ, よう, てから, たら, なきゃ, てみる, てくれる, ちゃう, すぎる, そう, える, ようになる, たことがある, ほうがいい, ておく, ながら, みたい, ば, のに, させる, with a tone set (same message, different listener) after every third form until the four run out. It is a judgement, not from a study.
- Pace, simulated on the real code over 60 days with none known beforehand (forms and sets started by day 14, 30, 60): 65% right 4, 4, 5; 80% right 7, 13, 23; 90% right 8, 17, 26. Cards a day from day 15: 23, 17, 13. At 65% reviews fill the day and new forms almost stop; "Do it now anyway" is the way round it. No study was found that gives a number of new forms a day.
- Not built: choosing the form from the kinds of mistakes made. It needs a few weeks of real answers.

## Second round (2026-12-23)
Ideas were argued with one independent AI reviewer (agreed in round 2), and the code reviewed by another. Two more checked the Japanese and the sync. Built:
1. Grammar as a short interactive lesson chosen by the app (above).
2. The learner's own new phrases come first each day, ahead of the starter set.
3. Tone sets are part of the path, so register gets practised without choosing it.
4. After a mistake: one chance to fix it aloud, with the place marked, before the answer is shown (5 a session at most). The result screen shows the main fix, and the rest under "More".
5. "Give me a hint": the first sounds, never more than a third of the answer. The rating is then Hard at best.
6. Role-play: replies are heard before they are read, the forms being learned are suggested, and "Try this scene again" brings up to two corrections along.
7. "Get ready for something coming up" in Translate: sentences for a situation such as the dentist. A second model call can only reject. Up to 3 are kept, unverified.
8. Devices sync by themselves when the app opens, and after each answer.
9. "Say this for real today" at the end, and a question about it the next day.
10. One suggested next step when practice is done: kanji on days with new grammar, otherwise a role-play.

Also: "Hear it" in Translate and Phrases, minutes left in Practice, and sentences to be checked are sent in the order they will be needed.
Dropped after review: sorting mistakes into categories (too little data), role-play scenes written by the learner, and hiding the form's name.
Built all at once at the learner's request; the reviewer would have paused for a trial after the first few.

## Fourth round (2026-12-23)
Six agents researched other apps and audited this one. One independent AI reviewer argued the list over two rounds and agreed; a third was allowed and not needed. Two more checked the new Japanese (nine corrections, among them 十分, which a computer voice read as じゅうぶん), and others reviewed the code.

What learners say about other apps, and what was done about it:
- Piles of reviews make people quit (WaniKani forum). **A session now has a stopping point** after 12 cards, 8 on a day with a lesson. New cards are mixed in after every third review, so a short session still has some.
- The same cards fail for weeks, with no help (WaniKani forum; Anki suspends them). **After three misses in five** the wrong part is named, and the card can be set aside for a month or removed.
- People learn the sentence, not the grammar (Bunpro forum). **The form is no longer named** once a card is at 7 days of stability, any natural answer then counts, and each learned form brings one new sentence.
- Understanding does not turn into speaking. **20 cards are answered by ear**, and after a miss the learner hears the right version and says it again from memory.
- Talking to an AI feels aimless and lets mistakes pass (Hacker News). Role-play now has ten scenes with two openers each, "How do I say…?", and "Save the ones I got wrong".
- Telling the same thing again in less time helped fluency in classroom studies. **"Tell it three times"**, Wednesdays and Saturdays: 30, 25, 20 seconds.
- If-then plans help people act: the sentence for real life now says when to use it.

Also: "Practise these" in Phrases and Translate, "Slower", a sentence for a person to check once a week, one line of progress counted from the log, a second try for missed kanji, and "I know this already" on new starter cards.

Repairs: the first upload includes the old deck, a backup that has never worked is reported after a day, the app says when a new version is ready (checked with a production build), and Translate keeps its text when another tab is opened.

Changed scheduling rules: while reviews fill the day, one new card is still added if it is the learner's own. The second try comes five cards later instead of at the end.

Grader with replies to what was heard: the wording was tried on Haiku 5.5 through subagents, nine cases (`h01` to `h09`). First wording 7 of 9, after a change 9 of 9. One run each.

Held for later: hands-free listening, and refreshers with more words. Dropped: variations written by a model at practice time (unchecked Japanese), building sentences up in pieces, tags.
Limits of the research: mostly small studies, and forum posts by people who had a reason to write. Reddit could not be read.

Known limits: "Said for real" is counted on one device only. The stopping point counts from when the app was opened.

## Android
- Use the installed web app: Chrome on Android installs it as a real app, and it uses the same address and sync as the website.
- If a Play Store listing or an APK is wanted later, wrap the same site in a Trusted Web Activity. The Capacitor wrapper in `android/` is the poorer route: separate storage, no route to `/api`, no speech voice in its WebView. It only pays off for a widget or reminders that work offline.

## Kanji (milestone 6, 2026-12-22)
- Data: KANJIDIC2 and JMdict through jmdict-simplified 3.6.2+20261221203755, and KanjiVG r20260714, downloaded with the learner's permission. Their checksums matched GitHub's. Sources, licences and how to update: `src/data/README.md`. The app shows the credits under Study, Kanji.
- Order: radicals always before the kanji that use them, and a kanji's vocabulary as soon as all its kanji are taught. Kanji from the learner's own phrases and drills come first, then the starter set, then other everyday ones. Within each group: how often it is needed, divided by how many radicals it takes.
- Why not school order: Japanese children already speak the words, and school years follow writing, not use. Why not plain frequency: the list in KANJIDIC2 is from newspapers (国, 党, 政), and learning a kanji before its pieces wastes the pieces. The closest study found (Loach and Wang 2016, Chinese) puts pieces first and follows frequency, but by calculation only, with no learners. Xu, Chang and Perfetti (2014) found that beginners remembered characters better when those sharing a radical were taught together; read as an abstract only. Nothing found compares school order with others for adults learning Japanese.
- Typed meanings (2026-12-23): radicals need their name, kanji and words a meaning and a reading. Accepted: the meaning shown, the learner's own wording, every meaning in the dictionaries (`src/data/meanings.json`), and a short list in `ACCEPT` (`src/stories.ts`). One letter off (two in words of six or more) counts as a likely slip and gives one more try. Short words are close to many others, so a wrong word sometimes gets a second try too.
- Grading is Good or Again, never Hard. Right goes on to the next card; wrong first shows the answer. "Back" reopens the last card, where the grade can be changed. The change is added to the log as an unscheduled attempt, and the schedule is worked out again from before the answer.
- Typed readings: a word needs its own reading (or another the dictionary gives); a kanji accepts any one of its readings; a radical has none. Checked on the device, so it is free and works offline. In a study of 81 first-year students (Aoyama, abstract only), those who learned meaning and pronunciation kept the meaning better than those who learned the meaning alone.
- With every built-in sentence there are 174 radicals, 262 kanji and 379 words. Names and stories were written by an AI model and reviewed by a second one, which also found six words taught with the wrong one of several readings (本 as もと). A test now refuses a listed word whose reading is unclear. No person has checked them. WaniKani and Heisig were only compared from memory.
- Any other everyday kanji in a phrase works too, with KanjiVG's own parts, but starts without a story. The learner can write one.
- It has its own allowance, 25 reviews and 5 new a day, so it never takes room from speaking. In a simulation with 9 in 10 right and 70% of the kanji already known, everything is met in about 5 months, at about 21 cards a day.

Limits:
- Words are found by matching a dictionary of common words, so rare words, names, and most single kanji inside a longer run (昼 in お昼食べよう) are left out.
- A good meaning that is in none of the lists is marked wrong. "I was right, mark it right" corrects it, and adding the word under "Change the meaning or story" (after a semicolon) makes it count from then on.
- A near miss in a reading (きょ for きょう) is wrong, not a slip, because long and small sounds are what is being learned. Only leftover Latin letters count as a slip.
