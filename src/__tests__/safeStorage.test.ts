import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readJsonStorage, removeStorageKey, writeJsonStorage } from '../utils/safeStorage';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
  };
}

describe('safeStorage helpers', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('writes, reads, and removes JSON values cleanly', () => {
    expect(writeJsonStorage('k1', { count: 42, ok: true })).toBe(true);
    expect(readJsonStorage('k1', { count: 0, ok: false })).toEqual({ count: 42, ok: true });
    removeStorageKey('k1');
    expect(readJsonStorage('k1', { count: 0, ok: false })).toEqual({ count: 0, ok: false });
  });

  it('returns fallback and logs warning on corrupted JSON', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    localStorage.setItem('broken', '{not-json');
    expect(readJsonStorage('broken', { safe: true })).toEqual({ safe: true });
    expect(warnSpy).toHaveBeenCalledOnce();
  });

  it('returns false and warns when storage quota throws', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    expect(writeJsonStorage('big', { data: 'x' })).toBe(false);
    expect(warnSpy).toHaveBeenCalledOnce();
  });
});
