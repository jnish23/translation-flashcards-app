# Progress

Brief: `japanese-app-prompt.md`. Architecture and rules: `CLAUDE.md`.

## Milestones
1. **Typed practice you can trust**: built on branch `milestone-1-typed-practice`. The Vercel preview works: sign-in and a practice session were done there on 2026-12-22. Not in production yet.
2. **Speaking**: built on the same branch. Recording, transcription and grading work on the learner's Android phone (2026-12-22). The first transcriber failed the 90% bar; `gemini-helium` passed and replaced it (below). A second set of sentences confirmed it, with a caveat noted below.
3. **"I couldn't say it"**: built 2026-12-22, not pushed. In Translate, "Save for later" keeps a note offline; "Find the Japanese" looks it up, and saving an option turns the note into a card. Phrases can send 15 unverified sentences at a time to someone, and the Japanese can be corrected there. The home-screen icon has a long-press shortcut. Not yet tried on a phone.
4. **Grammar and register drills**: built 2026-12-22, not pushed. Study lists 14 grammar forms and 4 "same message, different listener" sets, 68 sentences in all. Adding one puts its sentences into daily practice. A grammar drill has to be answered with its form: another natural answer is praised, then asked for again.
5. **Role-play**: built 2026-12-22, not pushed. Six scenes in Study (three with a toddler, two with another parent, one with a friend). Nothing is corrected until the end, then each line is reviewed and can be saved as a card. Conversations are not saved.
6. **Kanji and vocabulary**: planned below. Waiting for permission to download the data.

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
cases. Both misses were too lenient, and both are the ones listed under g4.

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
- Pushing the branch to the preview. Milestones 3 to 5 are only on this computer.
- `npm run eval:grader` and `npm run eval:roleplay`: 98 and 6 calls to Claude, paid from the API credit.
- Downloading the milestone 6 data (below).
- Production, after the checks under "Before the first deployment".

To try on the phone, once pushed:
1. Practice by voice: how long transcription takes, and any errors.
2. Translate, "Save for later", then "Find the Japanese". Long-press the home-screen icon for the shortcut (it may need reinstalling).
3. Phrases: send some sentences to someone to check, and correct one by hand.
4. Study: add a drill. Its sentences join the next session. Answer one without using the form.
5. Study: a role-play by voice. Does the reply come fast enough, does it sound like a toddler or a parent, and is the review fair?

Japanese for a person to check: 40 starter sentences, 68 drill sentences and their notes (`src/patterns.ts`), 6 role-play openers (`src/scenes.ts`), and the message that asks someone to check (`askText` in `src/exportAnki.ts`).

## Plan for milestone 6
Three files, turned into one small file in the app by a script. Nothing is downloaded yet.

| Data | Used for | Source | Licence | Size |
| --- | --- | --- | --- | --- |
| KANJIDIC2, English | meanings, readings, school grade | `scriptin/jmdict-simplified` release 3.6.2+20261221203755 | CC BY-SA 4.0 | exact file and size not confirmed; the all-language file is 15 MB |
| JMdict, common words, English | words, readings, meanings | same release, `jmdict-eng-common-…json.zip` | CC BY-SA 4.0 | 1.4 MB |
| KanjiVG | which parts a kanji is made of | `KanjiVG/kanjivg` release r20260714 | CC BY-SA 3.0 | not confirmed: the page did not list the files |

- Which kanji: the ones in the learner's own cards first. The starter and drill sentences use 137. KANJIDIC2 has only the old four-level JLPT, and no official kanji list exists for N5 to N1, so do not promise "N4 kanji".
- Order: a kanji unlocks when its parts are known, and a word when its kanji are known. Same FSRS schedule and daily cap as everything else, so a missed week stays manageable.
- Component names and memory stories are written for this app, editable, and not WaniKani's.
- Licence duties: a credits screen inside the app (a launch screen is not enough) with links to the licences, and a way to update the data regularly, which means running the script again. The generated file is shared under the same licences, KanjiVG's kept separate because its version differs. Leave out KANJIDIC2's SKIP codes, which are non-commercial.
- Open question: whether kanji practice shares the 25 a day or has its own small allowance.
