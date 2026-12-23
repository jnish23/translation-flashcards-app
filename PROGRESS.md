# Progress

Brief: `japanese-app-prompt.md`. Architecture and rules: `CLAUDE.md`.

## Milestones
1. **Typed practice you can trust**: built on branch `milestone-1-typed-practice`. The Vercel preview works: sign-in and a practice session were done there on 2026-12-22. Not in production yet.
2. **Speaking**: built on the same branch. Recording, transcription and grading work on the learner's Android phone (2026-12-22). The first speech test failed the 90% bar (below), so another transcriber is being compared.
3. "I couldn't say it": capture, approve the Japanese, then make a card. Export unverified sentences for family to check.
4. Grammar and register drills.
5. Role-play, reviewed afterwards.
6. Kanji and vocabulary (KanjiVG, KANJIDIC2, JMdict, with a credits page).

## Decisions
- 2026-12-22: Partial rebuild approved. Kept React, Vite, the PWA and Vercel. Replaced storage, scheduling and the browser-held API keys.
- 2026-12-22: Claude is the only provider for milestone 1. Transcription in milestone 2 needs a separate speech service.
- The app needs an API key. A Claude subscription login cannot be used by an app.
- Default model is Haiku, for cost. Set `CLAUDE_MODEL` to switch.
- The Android wrapper is paused, because it cannot reach `/api`.

- 2026-12-22: Romaji converts to hiragana while typing (`src/romaji.ts`, WanaKana plus fixes for double n, tch and capitals).
- 2026-12-22: Speech to text is `gemini-transcribe-1`, free tier by the learner's choice (Google may use the recordings), or about $0.25 a month with billing on. Claude's docs list no audio input. If the speech test shows fewer than 90% of mistakes surviving, compare a second service; the test clips are kept on the device (Cache Storage, `speech-test`) for that.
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

Prompt g3 (current), Haiku 5.5 at the subagent's default effort, with spoken examples added: 60 of 60.
The first draft of g3 got 56 of 58 and accepted 開ける for はける, so the sound rule was tightened.

Prompt g2 told the grader to judge the sound, not the spelling. g1 marked 暑い for
熱い as a mistake. What Haiku still misses is borderline wording; it caught every clearly wrong answer.
One run each. The expected grades were written by a model and have not been checked by a person.

## Speech test (2026-12-22, Android phone, `gemini-transcribe-1`)
18 of 30 deliberate mistakes survived (60%). None of the 30 correct sentences gained a mistake.
- Particles: 10 of 12 survived. Lost: お風呂を, and 日本語を (the particle vanished).
- Verb and adjective forms, and similar: 8 of 18 survived. All four wrong て or たら forms were fixed.
- The learner redid a few until the mistake showed, so the true figure is lower.
- `gemini-3.5-flash-lite`, writing by ear, on the same recordings: 18 mistakes kept, 7 corrected, 5 unclear, so 23 of 30 at best. That misses the bar of 27. It also garbled at least 3 correct sentences (はいいてください, ておらってください, さんにんにます). Not used.
- `gemini-helium`: 8 of 60 clips done. The free tier allows 5 requests a minute and 20 a day (AI Studio, 2026-12-22), so it cannot serve a day of 25 cards without billing.
- The first two miss different things. Only 4 mistakes were lost by both (静かの, 降るたら, 新しいの, 日本語を), so at least one of them showed 21 to 26 of 30, depending on Flash-Lite's 5 unclear ones. Free limits per day: `gemini-transcribe-1` 300, Flash-Lite 500.
- Whichever transcriber wins needs a fresh set of sentences to confirm it, since this set chose it.

## Not verified yet
- Whether `gemini-helium`, told to write sounds in hiragana, keeps more mistakes, and whether it answers fast and often enough for Practice. Google does not say that a normal paid account gets fewer 503 (overloaded) errors. Its dearer "priority" tier is served first ($2.70 in, $13.50 out per million tokens, against $1.50 and $7.50). Billing raises the request limits, usually needs $5 up front, and stops Google using the recordings.
- `npm run eval:grader` against the real API.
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

## Next
- Decide: run both free transcribers in Practice and ask "which did you say?" when they differ (recommended), or pay to finish the Helium test. A service outside Gemini is the fallback (ask first).
- Then choose one for Practice, and confirm it on new sentences.
- Run `npm run eval:grader` with a real key.
- Then milestone 3.
