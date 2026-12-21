import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export interface GateConfig {
  port: number;
  host: string;
  dataDir: string;
  passwordHashFile: string;
  secureCookie: boolean;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): GateConfig {
  return {
    port: Number(env.GATE_PORT ?? 8081),
    host: env.GATE_HOST ?? '0.0.0.0',
    dataDir: env.GATE_DATA_DIR ?? '/data',
    passwordHashFile: env.GATE_PASSWORD_HASH_FILE ?? '/run/secrets/admin_password_hash',
    secureCookie: env.GATE_INSECURE_COOKIE !== '1',
  };
}

/** Reads the hash on every sign-in, so rotating the file needs no restart. */
export function passwordHashReader(file: string): () => string | null {
  return () => {
    try {
      const value = readFileSync(file, 'utf8').trim();
      return value || null;
    } catch {
      return null;
    }
  };
}

/** The session signing key lives in the data volume and is created on first start. */
export function loadOrCreateSecret(dataDir: string): Buffer {
  const file = join(dataDir, 'session-secret');
  if (!existsSync(file)) {
    writeFileSync(file, randomBytes(32).toString('base64url'), { mode: 0o600, flag: 'wx' });
  }
  const secret = Buffer.from(readFileSync(file, 'utf8').trim(), 'base64url');
  if (secret.length < 32) throw new Error(`${file} is too short; delete it to regenerate.`);
  return secret;
}
