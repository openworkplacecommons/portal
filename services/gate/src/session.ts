import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

// Token: <expiry seconds>.<random id>.<HMAC-SHA256 of both>, all base64url-safe.
export const SESSION_TTL_SECONDS = 12 * 60 * 60;

function sign(secret: Buffer, data: string): string {
  return createHmac('sha256', secret).update(data).digest('base64url');
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function createSession(secret: Buffer, nowMs: number): string {
  const exp = Math.floor(nowMs / 1000) + SESSION_TTL_SECONDS;
  const id = randomBytes(16).toString('base64url');
  const data = `${exp}.${id}`;
  return `${data}.${sign(secret, `session:${data}`)}`;
}

/** Returns the session id when the token is authentic and unexpired. */
export function verifySession(
  secret: Buffer,
  token: string | undefined,
  nowMs: number,
): string | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [exp, id, mac] = parts;
  if (!/^\d{1,12}$/.test(exp) || !/^[A-Za-z0-9_-]{16,64}$/.test(id)) return null;
  if (!safeEqual(mac, sign(secret, `session:${exp}.${id}`))) return null;
  if (Number(exp) * 1000 <= nowMs) return null;
  return id;
}

/** CSRF token bound to one session. */
export function csrfToken(secret: Buffer, sessionId: string): string {
  return sign(secret, `csrf:${sessionId}`);
}

export function verifyCsrf(secret: Buffer, sessionId: string, token: string | undefined): boolean {
  return typeof token === 'string' && safeEqual(token, csrfToken(secret, sessionId));
}
