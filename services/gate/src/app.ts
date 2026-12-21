import type { IncomingMessage, ServerResponse } from 'node:http';
import { verifyPassword } from './password.ts';
import { loginPage, settingsPage } from './pages.ts';
import type { RateLimiter } from './rate-limit.ts';
import {
  SESSION_TTL_SECONDS,
  createSession,
  csrfToken,
  verifyCsrf,
  verifySession,
} from './session.ts';
import type { SettingsStore } from './settings.ts';

export const COOKIE_NAME = 'owc_admin';
const MAX_BODY_BYTES = 8 * 1024;

export interface GateDeps {
  settings: SettingsStore;
  /** Reads the stored admin password hash, or null when none is configured. */
  passwordHash: () => string | null;
  secret: Buffer;
  rateLimiter: RateLimiter;
  /** Set the Secure flag on the session cookie (true behind HTTPS). */
  secureCookie: boolean;
  now?: () => number;
}

const SECURITY_HEADERS: Record<string, string> = {
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'Content-Security-Policy':
    "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
};

function send(
  res: ServerResponse,
  status: number,
  body = '',
  headers: Record<string, string> = {},
) {
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    ...(body ? { 'Content-Type': 'text/html; charset=utf-8' } : {}),
    ...headers,
  });
  res.end(body);
}

function redirect(res: ServerResponse, location: string, headers: Record<string, string> = {}) {
  send(res, 303, '', { Location: location, ...headers });
}

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

/** Only same-site absolute paths; anything else goes to the home page. */
export function safeNext(value: string | null | undefined): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || /[\\\r\n\t]/.test(value)) {
    return '/';
  }
  return value.slice(0, 2048);
}

function readForm(req: IncomingMessage): Promise<URLSearchParams | null> {
  return new Promise((resolve) => {
    const type = req.headers['content-type'] ?? '';
    if (!type.startsWith('application/x-www-form-urlencoded')) {
      req.resume();
      resolve(null);
      return;
    }
    const chunks: Buffer[] = [];
    let size = 0;
    let done = false;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        done = true;
        resolve(null);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!done) resolve(new URLSearchParams(Buffer.concat(chunks).toString('utf8')));
    });
    req.on('error', () => {
      if (!done) resolve(null);
    });
  });
}

/** Rejects cross-site form posts: the Origin (or Referer) must match the Host. */
function sameOrigin(req: IncomingMessage): boolean {
  const forwarded = req.headers['x-forwarded-host'];
  const host = (typeof forwarded === 'string' && forwarded) || req.headers.host;
  const source = req.headers.origin ?? req.headers.referer;
  if (!host || typeof source !== 'string') return false;
  try {
    return new URL(source).host === host;
  } catch {
    return false;
  }
}

function clientKey(req: IncomingMessage): string {
  const real = req.headers['x-real-ip'];
  return (typeof real === 'string' && real) || req.socket.remoteAddress || 'unknown';
}

export function createGate(deps: GateDeps) {
  const now = deps.now ?? Date.now;

  const sessionCookie = (value: string, maxAge: number) =>
    [
      `${COOKIE_NAME}=${value}`,
      'Path=/',
      'HttpOnly',
      'SameSite=Lax',
      `Max-Age=${maxAge}`,
      ...(deps.secureCookie ? ['Secure'] : []),
    ].join('; ');

  const currentSession = (req: IncomingMessage) =>
    verifySession(deps.secret, parseCookies(req.headers.cookie)[COOKIE_NAME], now());

  return async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://gate.invalid');
    const path = url.pathname;
    const method = req.method ?? 'GET';

    // Nginx auth_request subrequest: 204 lets the page through, 401 sends the visitor to sign in.
    if (path === '/_gate/check') {
      const open = !deps.settings.get().privateMode;
      send(res, open || currentSession(req) ? 204 : 401);
      return;
    }

    if (path === '/_gate/health') {
      res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' });
      res.end('ok\n');
      return;
    }

    if (path === '/admin') {
      redirect(res, '/admin/');
      return;
    }

    if (path === '/admin/' && (method === 'GET' || method === 'HEAD')) {
      const sid = currentSession(req);
      if (!sid) {
        send(res, 200, loginPage({ next: safeNext(url.searchParams.get('next')) }));
        return;
      }
      send(
        res,
        200,
        settingsPage({
          settings: deps.settings.get(),
          csrf: csrfToken(deps.secret, sid),
          saved: url.searchParams.get('saved') === '1',
        }),
      );
      return;
    }

    if (method !== 'POST' || !['/admin/login', '/admin/logout', '/admin/settings'].includes(path)) {
      send(res, 404, '<!doctype html><title>Not found</title><p>Not found.</p>');
      return;
    }

    if (!sameOrigin(req)) {
      send(res, 403, '<!doctype html><title>Forbidden</title><p>Cross-site request refused.</p>');
      return;
    }
    const form = await readForm(req);
    if (!form) {
      send(res, 400, '<!doctype html><title>Bad request</title><p>Bad request.</p>');
      return;
    }

    if (path === '/admin/login') {
      const key = clientKey(req);
      const next = safeNext(form.get('next'));
      if (deps.rateLimiter.blocked(key, now())) {
        send(res, 429, loginPage({ next, error: 'Too many attempts. Try again in 15 minutes.' }), {
          'Retry-After': '900',
        });
        return;
      }
      const hash = deps.passwordHash();
      const ok = hash !== null && (await verifyPassword(form.get('password') ?? '', hash));
      if (!ok) {
        deps.rateLimiter.fail(key, now());
        send(res, 401, loginPage({ next, error: 'That password is not right.' }));
        return;
      }
      deps.rateLimiter.reset(key);
      const token = createSession(deps.secret, now());
      redirect(res, next === '/' ? '/admin/' : next, {
        'Set-Cookie': sessionCookie(token, SESSION_TTL_SECONDS),
      });
      return;
    }

    const sid = currentSession(req);
    if (!sid || !verifyCsrf(deps.secret, sid, form.get('csrf') ?? undefined)) {
      send(res, 403, '<!doctype html><title>Forbidden</title><p>Sign in again.</p>');
      return;
    }

    if (path === '/admin/logout') {
      redirect(res, '/admin/', { 'Set-Cookie': sessionCookie('', 0) });
      return;
    }

    const choice = form.get('privateMode');
    if (choice !== 'on' && choice !== 'off') {
      send(res, 400, '<!doctype html><title>Bad request</title><p>Choose a visibility.</p>');
      return;
    }
    deps.settings.update({ privateMode: choice === 'on' }, new Date(now()));
    redirect(res, '/admin/?saved=1');
  };
}
