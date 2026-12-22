import type { Collection } from './backup.js';
import { exportFile } from './native';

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
