import { createServer } from 'node:http';
import { createGate } from './app.ts';
import { loadConfig, loadOrCreateSecret, passwordHashReader } from './config.ts';
import { createRateLimiter } from './rate-limit.ts';
import { fileSettingsStore } from './settings.ts';

const config = loadConfig();
const settings = fileSettingsStore(config.dataDir);
const passwordHash = passwordHashReader(config.passwordHashFile);
if (!passwordHash()) {
  console.warn(`No admin password hash at ${config.passwordHashFile}; sign-in is disabled.`);
}

const handle = createGate({
  settings,
  passwordHash,
  secret: loadOrCreateSecret(config.dataDir),
  rateLimiter: createRateLimiter(),
  secureCookie: config.secureCookie,
});

const server = createServer((req, res) => {
  handle(req, res).catch((err: unknown) => {
    console.error(err);
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end('error\n');
  });
});
server.requestTimeout = 10_000;
server.headersTimeout = 5_000;
server.listen(config.port, config.host, () => {
  console.log(
    `gate listening on ${config.host}:${config.port}, private mode ${settings.get().privateMode ? 'on' : 'off'}`,
  );
});

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
