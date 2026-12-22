import { neon } from '@neondatabase/serverless';
import { type Collection, parseCollection, VERSION } from '../src/backup.js';
import { HttpError } from './auth.js';

type Sql = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<Record<string, unknown>[]>;

const PAGE = 1000;

function database(): Sql {
  if (!process.env.DATABASE_URL) throw new HttpError(503, 'Online backup is not set up yet.');
  return neon(process.env.DATABASE_URL) as unknown as Sql;
}

/**
 * One append-only table with a row for every version of every record. A device with less
 * in it can therefore never hide or replace what another device backed up.
 */
export async function saveBackup(body: Record<string, unknown>, sql = database()): Promise<{ ok: true }> {
  let data: Collection;
  try { data = parseCollection(body); } catch (error) { throw new HttpError(400, (error as Error).message); }
  const rows = [
    ...data.items.map((r) => ({ key: `items/${r.id}`, version: VERSION.items(r), record: r })),
    ...data.schedules.map((r) => ({ key: `schedules/${r.id}`, version: VERSION.schedules(r), record: r })),
    ...data.attempts.map((r) => ({ key: `attempts/${r.id}`, version: VERSION.attempts(), record: r })),
  ];
  await sql`create table if not exists records (key text collate "C" not null, version text collate "C" not null, record jsonb not null, saved_at timestamptz not null default now(), primary key (key, version))`;
  await sql`insert into records (key, version, record)
    select r->>'key', r->>'version', r->'record' from jsonb_array_elements(${JSON.stringify(rows)}::jsonb) r
    on conflict do nothing`;
  return { ok: true };
}

/** The newest version of each record, a page at a time. `next` is where the following page starts. */
export async function readBackup(after = '', sql = database()): Promise<{ records: Record<string, unknown>[]; next: string | null }> {
  const [exists] = await sql`select to_regclass('records') as name`;
  if (!exists.name) return { records: [], next: null };
  const records = await sql`select distinct on (key) key, record from records where key > ${after} order by key, version desc limit ${PAGE}`;
  return { records, next: records.length === PAGE ? records[PAGE - 1].key as string : null };
}
