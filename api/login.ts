import { requireSession, sessionCookie } from '../server/auth.js';
import { readBody, respond, str } from '../server/http.js';

export const GET = (request: Request) => respond(async () => {
  requireSession(request);
  return Response.json({ ok: true });
});

export const POST = (request: Request) => respond(async () => {
  const cookie = sessionCookie(str(await readBody(request), 'passcode', 200));
  return Response.json({ ok: true }, { headers: { 'Set-Cookie': cookie } });
});
