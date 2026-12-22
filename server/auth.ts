import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

const MAX_AGE = 180 * 24 * 60 * 60; // seconds
const COOKIE = 'session';

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function passcode(): string {
  const value = process.env.APP_PASSCODE ?? '';
  if (value.length < 16) throw new HttpError(503, 'The server has no passcode yet. Set APP_PASSCODE to at least 16 characters.');
  return value;
}

const same = (a: string, b: string) => {
  const hash = (s: string) => createHash('sha256').update(s).digest();
  return timingSafeEqual(hash(a), hash(b));
};

// Signed with the passcode itself, so changing the passcode signs every device out.
const sign = (expires: string) => createHmac('sha256', passcode()).update(expires).digest('base64url');

export function sessionCookie(attempt: string, now = Date.now()): string {
  if (!same(attempt, passcode())) throw new HttpError(401, 'That passcode is not right.');
  const expires = String(now + MAX_AGE * 1000);
  return `${COOKIE}=${expires}.${sign(expires)}; Path=/; Max-Age=${MAX_AGE}; HttpOnly; Secure; SameSite=Strict`;
}

export function requireSession(request: Request, now = Date.now()): void {
  const value = request.headers.get('cookie')?.split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) ?? '';
  const [expires, signature = ''] = value.split('.');
  if (!same(signature, sign(expires)) || !(Number(expires) > now)) throw new HttpError(401, 'Enter your passcode in Settings.');
}
