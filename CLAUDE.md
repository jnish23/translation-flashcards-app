# Project: Japanese speaking practice

A personal app for one learner (N4 to N3): practise saying everyday Japanese to a
toddler, friends and other parents, get it graded, and review it on a schedule.
The brief is `japanese-app-prompt.md`. Progress, decisions and next steps are in
`PROGRESS.md`. Read both files before writing code.

## Architecture
- Vite + React + TypeScript, installed as a PWA from Vercel. The Android wrapper in
  `android/` is paused: it has no route to `/api`.
- `api/*.ts`: Vercel functions, one line of routing each. Logic is in `server/`.
  In development a small plugin in `vite.config.ts` runs them inside `npm run dev`.
- Files shared with the server import each other with a `.js` extension.
- One LLM provider, Claude (`server/claude.ts`), plus Gemini for speech to text only. The model is `CLAUDE_MODEL`, or
  `DEFAULT_MODEL` when that is unset.
- Environment variables are listed in `.env.example`. Never use the `VITE_` prefix for a
  secret: Vite publishes those values.
- Sign-in: `APP_PASSCODE` (16+ characters) gives a signed, HttpOnly cookie. Every function
  except login must be wrapped in `guarded`, which checks it before reading the body.

## Data (canonical types: `src/types.ts`)
Working copy is on the device in IndexedDB (`src/db.ts`), so practice opens offline.
- `Item`: something to say. English prompt, situation, audience, Japanese, and provenance
  (`source`, `source_model`, `verified_by`, `verified_at`). Set `updated_at` on every edit.
  Empty `kanji` means a note of something I couldn't say: no schedule, and not shown as a phrase, until
  some Japanese is approved. Editing the Japanese by hand sets `source` to `me` and clears the check.
  Deleting sets `deleted`; the record stays, so a restore cannot bring it back.
  `pattern` names the drill it belongs to, or is null. `kind` is `part`, `kanji` or `word` for the kanji section and
  null for a phrase. `App.tsx` splits the two, so phrases and their limits never see kanji cards.
- `Schedule`: FSRS state for one direction of one item, with a count of `reviews`.
- `Attempt`: append-only review log, including the grader's suggestion and any dispute.
  Never edit or delete attempts.

`src/backup.ts` validates every field on import and drops unknown ones, so a new field must
be added there too. When two copies of a record differ, `VERSION` in that file decides: the
latest edit of an item, and the schedule with more reviews behind it.

Sync goes through Neon (`server/backup.ts`): one append-only table, `records`, with a row per version of each record.
`App.tsx` pulls what is new on opening and on returning, then sends. Each answer is also sent by itself. `merge` in `src/db.ts`
compares and writes in one transaction. A record a pull cannot read is skipped and asked for again; an import refuses it. `save` never replaces a schedule with a shorter one.
A pull rebuilds the Practice session only if the learner has not touched it.

Built-in cards (starter, drills, kanji) have fixed ids and an `updated_at` of 1970, so any real edit is newer. A schedule's id
follows its item. Keep both, or two devices end up with doubles.

The version 1 deck in `localStorage.flashcards` is read on every open and never written or
deleted. Reading it again is harmless because of the version rules above.

## Scheduling (`src/schedule.ts`)
- FSRS-6, default weights, 90% retention, 180-day maximum. ts-fsrs is pinned to an exact version.
- Due dates are local midnight. Elapsed time is counted in local calendar days.
- 25 a day, 5 of them new, one after every three reviews. While reviews fill the day, only the learner's own newest phrase is added.
- A session stops after 12 first tries (8 with a lesson) if at least 3 cards are left, second tries first. "Going on" never stops again.
- Only the first attempt of the day moves the schedule. A failed one repeats once, five cards later, as practice.
- One direction per item per day, so a card cannot give away its pair.
- The learner's own newest phrase is first among each day's new cards.
- `extra` entries never move the schedule. `picked` ones come from "Practise these": a real review if due today, even past the limit, otherwise `extra`.
- `slipping`: three misses in the last five. `setAside` applies the miss, then moves the date a month on. `isAside` cards do not hold a grammar form back.
- `sayable` counts sentences right on two days and right the last time. It reads only the log.
- The Practice screen stays mounted while other tabs are open, and starts a new session when
  the date changes. Translate stays mounted too.

## Grading (`src/grading.ts`)
- Any natural answer is accepted. The reference is one example.
- Issues are `error`, `register` or `style`. The rating is computed from the issues
  (`ratingFor`), not chosen by the model. Style never lowers it.
- The grader is told whether the answer was spoken. A correction that sounds the same (暑い for 熱い) is
  dropped for speech, where the transcriber chose the kanji, and becomes a style note for typing.
  `settleIssue` in `server/grade.ts` enforces this, because the prompt alone did not.
- Spoken answers arrive in hiragana without spaces. The grader fills in `written` first, to read them
  properly; `parseGrade` drops it.
- A drill sends `required_form`. An answer that avoids the form is rated `again`, however natural. From 7 days of stability the form is no longer named (`cueFades`) and avoiding it costs nothing.
- `soundsDifferent` catches a correction the model made without listing it. Practice and role-play both show it.
- `src/Card.tsx` is one card from question to rating, shared by Practice and Lesson. After an error it offers one try at fixing it before showing the answer. A hint caps the rating at Hard. The right version is spoken by itself: the saved answer when the meaning was wrong, never a tidied version of another sentence. Autoplay goes through `sayIfSeen`, which stays silent for a hidden screen.
- Bump `GRADER_VERSION` when the prompt or schema changes. Run `npm run eval:grader`
  after any change to the prompt, schema or model.

## Speaking
- `src/Recorder.tsx` records a clip; `server/transcribe.ts` sends it to `gemini-helium` with
  `store: false`, told to write the sounds in hiragana. Dedicated transcribers corrected too many
  mistakes. Never send the expected answer or any hint with it: that hides the learner's mistakes.
- The transcript goes into the answer box to be checked before grading. `Attempt.heard` keeps the
  original transcript. A mishearing noticed after grading can be fixed and graded again; only the
  final grade is saved. Practice recordings stay in memory and are never saved.
- Settings has a speech test (`src/speechPairs.ts`) that measures how often transcription corrects
  a deliberate mistake. Repeat it with new sentences if the speech service or its instruction
  changes. Never put a sentence or pattern from the test into that instruction.

## Study
- `src/patterns.ts`: the drills. Item ids come from the pattern id and the position, so never rename an id or reorder
  examples; add new ones at the end. Changed wording does not reach cards already added. The order of the forms is the
  grammar path, `PATH`, with the tone sets woven in. `formForToday` decides whether Practice opens with a form (limits: `MAX_LEARNING`, `MAX_DUE`), `formToRefresh` whether with a refresher. `knownForm` is what a form marked as known saves: one sentence, checked in a month.
  `make` holds the words to change in a lesson, `wrong` the false meanings. `FRESH` has one later sentence per form (`fresh-<form>`, `pattern: null`), added one at a time by `freshSentence` once the form is learned.
- `src/heard.ts`: cards answered by ear. Only the situation is on screen, and reading the words is a hint. `taskFor` tells the grader that any true, fitting reply counts. Seeded under their own key, so devices already in use get them.
- `src/Lesson.tsx`: the steps of a lesson. No card is added until the learner has said a sentence, so a lesson left early is simply offered again.
- Situations (`server/situation.ts`, `src/Situation.tsx`): one call writes sentences, a second only rejects, never rewrites.
- `src/scenes.ts` and `server/roleplay.ts`: role-play. `begin` picks one of two openers, once. `TALKS` are for `src/Talk.tsx` ("Tell it three times", two days a week), reviewed by the same server call. The server keeps nothing: the app sends the scene id and the
  conversation each time. Replies must never correct the learner; the review at the end does.
- The review uses the grader's rules (`JUDGING`) and `settleIssue`. Run `npm run eval:roleplay` after changing either prompt.
- `src/AnswerInput.tsx` and `src/useAnswer.ts` are the speak-or-type box, shared with Practice.
- Study stays mounted, like Practice, so a conversation survives a tab change.

## Kanji (`src/Kanji.tsx`)
- `src/words.ts` finds dictionary words in a phrase, using its reading to choose. `src/subjects.ts` puts parts, kanji and
  words in teaching order (reasons in PROGRESS.md) and decides what unlocks: something is known at 3 days of FSRS
  stability (`knownIds` in `src/schedule.ts`). On screen a part is a "Radical" and a word is "Vocabulary".
- A card is saved only once it is started. Its id comes from the kanji, the part or the JMdict word id, so never change them.
- `src/stories.ts`: original names and stories. Never copy WaniKani's. A story may only use names in `PARTS` or `KANJI`.
  `USES` lists the everyday vocabulary for each kanji. A test fails if a built-in sentence brings in a kanji without a story.
- `meaningFits` and `readingFits` check typed answers on the device. No API call. `meaningFits` says `close` for a likely typing slip, which gets one more try.
- The app grades: Good or Again. `regrade` (behind "Back") applies the new rating to the schedule from before the answer, with one review more so that it wins in `VERSION`, and logs an attempt with `scheduled: false`. A card missed today is asked once more, last, as practice only.
- `src/data/*.json` is generated: see its README for licences and updating. Keep the credits on screen.

## Japanese content
Wrong Japanese is the biggest risk. Everything a model writes starts unverified and is
labelled so on screen. Only a person marks it as checked.

## Working rules
- Ask before deploying to production, deleting or migrating data, or adding a paid service.
- Explain a scheduling bug before fixing it.
- Checks: `npm test`, `npm run test:ui`, `npm run lint`, `npm run build`.
- Keep PROGRESS.md current, and this file when the architecture changes.
