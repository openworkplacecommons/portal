import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { COOKIE_NAME, createGate, safeNext } from '../../services/gate/src/app.ts';
import { hashPassword, verifyPassword } from '../../services/gate/src/password.ts';
import { createRateLimiter } from '../../services/gate/src/rate-limit.ts';
import { createSession, verifySession } from '../../services/gate/src/session.ts';
import {
  fileSettingsStore,
  memorySettingsStore,
  parseSettings,
} from '../../services/gate/src/settings.ts';
import { loadOrCreateSecret } from '../../services/gate/src/config.ts';

const PASSWORD = 'correct horse battery';
const HOST = 'dev.example.test';
const secret = Buffer.alloc(32, 7);
let hash: string;

beforeAll(async () => {
  hash = await hashPassword(PASSWORD);
});

let server: Server | undefined;
afterEach(() => {
  server?.close();
  server = undefined;
});

async function start(opts: { privateMode?: boolean; maxFailures?: number } = {}) {
  const settings = memorySettingsStore({ privateMode: opts.privateMode ?? true, updatedAt: null });
  const handle = createGate({
    settings,
    passwordHash: () => hash,
    secret,
    rateLimiter: createRateLimiter(opts.maxFailures ?? 10),
    secureCookie: true,
  });
  server = createServer((req, res) => void handle(req, res));
  await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(server!.address() as AddressInfo).port}`;
  const request = (path: string, init: RequestInit = {}) =>
    fetch(base + path, {
      redirect: 'manual',
      ...init,
      headers: { 'X-Forwarded-Host': HOST, ...(init.headers as Record<string, string>) },
    });
  const post = (path: string, body: Record<string, string>, headers: Record<string, string> = {}) =>
    request(path, {
      method: 'POST',
      body: new URLSearchParams(body).toString(),
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Origin: `https://${HOST}`,
        ...headers,
      },
    });
  const login = async () => {
    const res = await post('/admin/login', { password: PASSWORD, next: '/' });
    expect(res.status).toBe(303);
    const cookie = res.headers.get('set-cookie') ?? '';
    return cookie.split(';')[0];
  };
  const csrfFor = async (cookie: string) => {
    const html = await (await request('/admin/', { headers: { Cookie: cookie } })).text();
    return /name="csrf" value="([^"]+)"/.exec(html)![1];
  };
  return { settings, request, post, login, csrfFor };
}

describe('password hashing', () => {
  it('verifies the right password only', async () => {
    expect(hash).toMatch(/^scrypt\$/);
    expect(await verifyPassword(PASSWORD, hash)).toBe(true);
    expect(await verifyPassword('wrong password!!', hash)).toBe(false);
    expect(await verifyPassword(PASSWORD, 'garbage')).toBe(false);
  });
  it('refuses short passwords', async () => {
    await expect(hashPassword('short')).rejects.toThrow();
  });
});

describe('sessions', () => {
  it('rejects tampered and expired tokens', () => {
    const now = Date.UTC(2026, 11, 21);
    const token = createSession(secret, now);
    expect(verifySession(secret, token, now)).toBeTruthy();
    expect(verifySession(secret, `${token}x`, now)).toBeNull();
    expect(verifySession(Buffer.alloc(32, 1), token, now)).toBeNull();
    expect(verifySession(secret, token, now + 13 * 3600 * 1000)).toBeNull();
  });
});

describe('settings', () => {
  it('falls back to private on unreadable data', () => {
    expect(parseSettings('not json').privateMode).toBe(true);
    expect(parseSettings('{"privateMode":"yes"}').privateMode).toBe(true);
    expect(parseSettings('{"privateMode":false}').privateMode).toBe(false);
  });
  it('persists to disk and creates a session secret once', () => {
    const dir = mkdtempSync(join(tmpdir(), 'gate-'));
    const store = fileSettingsStore(dir);
    expect(store.get().privateMode).toBe(true);
    store.update({ privateMode: false }, new Date('2026-12-21T00:00:00Z'));
    expect(fileSettingsStore(dir).get().privateMode).toBe(false);
    const a = loadOrCreateSecret(dir);
    expect(loadOrCreateSecret(dir).equals(a)).toBe(true);
    writeFileSync(join(dir, 'settings.json'), '{oops');
    expect(fileSettingsStore(dir).get().privateMode).toBe(true);
    expect(readFileSync(join(dir, 'session-secret'), 'utf8').length).toBeGreaterThan(40);
  });
});

describe('safeNext', () => {
  it('allows only same-site paths', () => {
    expect(safeNext('/catalogue/')).toBe('/catalogue/');
    for (const bad of ['//evil.test', 'https://evil.test', '/\\evil.test', null, 'x']) {
      expect(safeNext(bad)).toBe('/');
    }
  });
});

describe('gate', () => {
  it('blocks the site in private mode and lets it through when open', async () => {
    const gate = await start();
    expect((await gate.request('/_gate/check')).status).toBe(401);
    gate.settings.update({ privateMode: false }, new Date());
    expect((await gate.request('/_gate/check')).status).toBe(204);
  });

  it('signs in, lets the admin through and toggles private mode', async () => {
    const gate = await start();
    const login = await gate.post('/admin/login', { password: PASSWORD, next: '/' });
    const setCookie = login.headers.get('set-cookie') ?? '';
    expect(setCookie).toMatch(new RegExp(`^${COOKIE_NAME}=`));
    expect(setCookie).toMatch(/HttpOnly/);
    expect(setCookie).toMatch(/Secure/);
    expect(setCookie).toMatch(/SameSite=Lax/);
    const cookie = setCookie.split(';')[0];

    expect((await gate.request('/_gate/check', { headers: { Cookie: cookie } })).status).toBe(204);
    const page = await gate.request('/admin/', { headers: { Cookie: cookie } });
    expect(page.headers.get('x-robots-tag')).toMatch(/noindex/);
    expect(await page.text()).toContain('Site visibility');

    const csrf = await gate.csrfFor(cookie);
    const save = await gate.post(
      '/admin/settings',
      { csrf, privateMode: 'off' },
      { Cookie: cookie },
    );
    expect(save.status).toBe(303);
    expect(gate.settings.get().privateMode).toBe(false);
    expect((await gate.request('/_gate/check')).status).toBe(204);
  });

  it('returns to the requested page after sign-in', async () => {
    const gate = await start();
    const res = await gate.post('/admin/login', { password: PASSWORD, next: '/catalogue/' });
    expect(res.headers.get('location')).toBe('/catalogue/');
    const evil = await gate.post('/admin/login', { password: PASSWORD, next: '//evil.test' });
    expect(evil.headers.get('location')).toBe('/admin/');
  });

  it('rejects a wrong password and rate-limits repeated failures', async () => {
    const gate = await start({ maxFailures: 2 });
    const bad = () => gate.post('/admin/login', { password: 'nope nope nope', next: '/' });
    expect((await bad()).status).toBe(401);
    expect((await bad()).status).toBe(401);
    expect((await bad()).status).toBe(429);
    expect((await gate.post('/admin/login', { password: PASSWORD, next: '/' })).status).toBe(429);
  });

  it('refuses cross-site posts and missing CSRF tokens', async () => {
    const gate = await start();
    const cross = await gate.post(
      '/admin/login',
      { password: PASSWORD },
      { Origin: 'https://evil.test' },
    );
    expect(cross.status).toBe(403);
    const cookie = await gate.login();
    const noCsrf = await gate.post('/admin/settings', { privateMode: 'off' }, { Cookie: cookie });
    expect(noCsrf.status).toBe(403);
    expect(gate.settings.get().privateMode).toBe(true);
  });

  it('refuses settings changes without a session', async () => {
    const gate = await start();
    const res = await gate.post('/admin/settings', { csrf: 'x', privateMode: 'off' });
    expect(res.status).toBe(403);
    expect(gate.settings.get().privateMode).toBe(true);
  });

  it('signs out', async () => {
    const gate = await start();
    const cookie = await gate.login();
    const csrf = await gate.csrfFor(cookie);
    const res = await gate.post('/admin/logout', { csrf }, { Cookie: cookie });
    expect(res.headers.get('set-cookie')).toMatch(/Max-Age=0/);
  });

  it('escapes the next parameter on the sign-in page', async () => {
    const gate = await start();
    const html = await (await gate.request('/admin/?next=/%22%3E%3Cscript%3E')).text();
    expect(html).not.toContain('"><script>');
  });
});
