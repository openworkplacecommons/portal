import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export interface Settings {
  /** When true, only a signed-in admin can see the site. */
  privateMode: boolean;
  updatedAt: string | null;
}

export const DEFAULT_SETTINGS: Settings = { privateMode: true, updatedAt: null };

export interface SettingsStore {
  get(): Settings;
  update(patch: Partial<Pick<Settings, 'privateMode'>>, now: Date): Settings;
}

/** Parses stored settings. Anything unreadable falls back to private (fail closed). */
export function parseSettings(raw: string): Settings {
  try {
    const value: unknown = JSON.parse(raw);
    if (value && typeof value === 'object' && 'privateMode' in value) {
      const v = value as Record<string, unknown>;
      return {
        privateMode: v.privateMode !== false,
        updatedAt: typeof v.updatedAt === 'string' ? v.updatedAt : null,
      };
    }
  } catch {
    // fall through
  }
  return { ...DEFAULT_SETTINGS };
}

export function fileSettingsStore(dir: string): SettingsStore {
  const file = join(dir, 'settings.json');
  mkdirSync(dir, { recursive: true });
  let current: Settings;
  try {
    current = parseSettings(readFileSync(file, 'utf8'));
  } catch {
    current = { ...DEFAULT_SETTINGS };
  }
  return {
    get: () => ({ ...current }),
    update(patch, now) {
      const next: Settings = { ...current, ...patch, updatedAt: now.toISOString() };
      const tmp = `${file}.tmp`;
      writeFileSync(tmp, `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600 });
      renameSync(tmp, file);
      current = next;
      return { ...current };
    },
  };
}

export function memorySettingsStore(initial: Settings = DEFAULT_SETTINGS): SettingsStore {
  let current = { ...initial };
  return {
    get: () => ({ ...current }),
    update(patch, now) {
      current = { ...current, ...patch, updatedAt: now.toISOString() };
      return { ...current };
    },
  };
}
