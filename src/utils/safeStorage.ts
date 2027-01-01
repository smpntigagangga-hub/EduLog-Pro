/**
 * Safe JSON localStorage helpers that tolerate unavailable storage,
 * quota errors, and corrupted JSON payloads without crashing the UI.
 */
export function readJsonStorage<T>(key: string, fallback: T): T {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch (err) {
    console.warn(`[safeStorage] Gagal membaca data lokal (${key}):`, err);
    return fallback;
  }
}

export function writeJsonStorage<T>(key: string, value: T): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (err) {
    console.warn(`[safeStorage] Gagal menyimpan data lokal (${key}):`, err);
    return false;
  }
}

export function removeStorageKey(key: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(key);
  } catch (err) {
    console.warn(`[safeStorage] Gagal menghapus data lokal (${key}):`, err);
  }
}
