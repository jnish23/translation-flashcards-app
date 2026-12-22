import { HttpError, requireSession } from './auth.js';

type Handler = (body: Record<string, unknown>) => Promise<unknown>;

const MAX_BODY = 4_000_000; // Vercel refuses bodies over 4.5 MB

export async function readBody(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (text.length > MAX_BODY) throw new HttpError(413, 'That request is too large.');
  let body: unknown;
  try { body = JSON.parse(text || '{}'); } catch { throw new HttpError(400, 'The request was not valid JSON.'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'The request was not a JSON object.');
  return body as Record<string, unknown>;
}

export function str(body: Record<string, unknown>, key: string, max: number, required = true): string {
  const value = body[key];
  if (typeof value !== 'string' || (required && !value.trim())) throw new HttpError(400, `Missing ${key}.`);
  if (value.length > max) throw new HttpError(400, `${key} is too long.`);
  return value;
}

export async function respond(work: () => Promise<Response>): Promise<Response> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof HttpError) return Response.json({ error: error.message }, { status: error.status });
    console.error(error);
    return Response.json({ error: 'Something went wrong on the server.' }, { status: 500 });
  }
}

/** Checks the session before reading the body or spending anything. */
export const guarded = (handler: Handler) => (request: Request): Promise<Response> =>
  respond(async () => {
    requireSession(request);
    return Response.json(await handler(request.method === 'GET' ? Object.fromEntries(new URL(request.url).searchParams) : await readBody(request)));
  });
