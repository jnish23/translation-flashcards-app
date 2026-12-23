// Runs the real role-play review over tests/grader/roleplay.json. Costs API credit.
//   npm run eval:roleplay
import { readFileSync } from 'node:fs';
import { soundsDifferent } from '../src/grading.js';
import { SCENES, type Turn } from '../src/scenes.js';
import type { RoleplayReview } from '../src/types.js';
import { roleplay } from '../server/roleplay.js';

type Line = { me: string; mistake: boolean } | { them: string };
const cases: { scene: string; lines: Line[] }[] = JSON.parse(readFileSync('tests/grader/roleplay.json', 'utf8'));

let caught = 0, planted = 0, invented = 0, clean = 0;
await Promise.all(cases.map(async ({ scene, lines }) => {
  const opener = SCENES.find((s) => s.id === scene)!.opener.japanese;
  const turns: Turn[] = [{ who: 'them', text: opener, spoken: false }, ...lines.map((l): Turn => ('me' in l ? { who: 'me', text: l.me, spoken: true } : { who: 'them', text: l.them, spoken: false }))];
  const review = await roleplay({ task: 'review', scene, turns }) as RoleplayReview;
  lines.filter((l) => 'me' in l).forEach((l, i) => {
    const { issues, improved } = review.turns[i];
    const flagged = issues.some((x) => x.kind !== 'style') || soundsDifferent(l.me, improved.reading);
    if (l.mistake) { planted++; if (flagged) caught++; else console.log(`MISSED    ${l.me}`); } else { clean++; if (flagged) { invented++; console.log(`INVENTED  ${l.me} → ${improved.kanji}`); } }
  });
}));
console.log(`${caught} of ${planted} mistakes shown, ${invented} of ${clean} good lines marked wrong`);
process.exitCode = caught === planted && !invented ? 0 : 1;
