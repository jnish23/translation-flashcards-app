import type { Audience, Item } from './types';

/** Something I couldn't say: kept without Japanese until it is looked up in Translate. */
export function newNote(prompt: string, context: string, audience: Audience): Item {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(), prompt: prompt.trim(), context: context.trim(), audience, kanji: '', reading: '', romaji: '', register: '', nuance: '',
    source: 'me', source_model: null, kind: null, pattern: null, verified_by: null, verified_at: null, created_at: now, updated_at: now, deleted: false,
  };
}
