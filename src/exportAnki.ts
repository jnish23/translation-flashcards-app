import type { Collection } from './backup.js';
import { exportFile } from './native';
import { HEARD } from './heard.js';
import type { Item } from './types';

const clean = (s: string) => s.replace(/[\t\r\n]+/g, ' ').trim();

export function ankiRows({ items, schedules }: Collection): string {
  const byId = new Map(items.map((i) => [i.id, i]));
  return schedules.flatMap((s) => {
    const item = byId.get(s.item_id);
    if (!item) return [];
    const english = clean(item.context ? `${item.prompt} (${item.context})` : item.prompt);
    const japanese = `${clean(item.kanji)} [${clean(item.reading)}]`;
    const [front, back] = s.direction === 'production' ? [english, japanese] : [clean(item.kanji), `${japanese}<br>${english}`];
    return [[front, `${back}<br>${clean(item.nuance)}`, `${s.direction} japanese-srs`].join('\t')];
  }).join('\n');
}

export const exportToAnki = (data: Collection) => exportFile('japanese-srs-export.txt', ankiRows(data), 'text/plain;charset=utf-8');

const LISTENER = { child: '子どもに', friend: '友達に', stranger: '初対面の大人に' };

/** Not yet checked by a person. The ones about to be said come first: those in learning now, then the learner's own, then the rest. */
export function soonest({ items, schedules }: Pick<Collection, 'items' | 'schedules'>): Item[] {
  const due = new Map(schedules.map((s) => [s.item_id, s]));
  const soon = (i: Item) => `${due.get(i.id)?.last_review ? 0 : i.source === 'starter' ? 2 : 1} ${due.get(i.id)?.due_date ?? '9'}`;
  return items.filter((i) => i.kanji && !i.verified_by).sort((a, b) => soon(a).localeCompare(soon(b)));
}

/** A message for family or friends. Verified ones drop out, so the next message holds the next few. */
export function askText(items: Item[]): string {
  return ['日本語を練習しています。不自然なところがあったら、番号と直し方を教えてください。',
    'I\'m practising Japanese. If anything sounds unnatural, please tell me the number and how you would say it.',
    ...items.map((i, n) => `${n + 1}. ${HEARD.has(i.id) ? `「${HEARD.get(i.id)!.japanese}」 → ` : ''}${i.kanji}\n(${[i.audience && LISTENER[i.audience], i.prompt, i.context].filter(Boolean).join(' / ')})`)].join('\n\n');
}
