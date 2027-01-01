import {
  EDULOG_SCHEMA_VERSION,
  type BackupManifest,
  type HybridActivityLog,
  type LocalDraftRecord,
  type SyncQueueItem,
} from '../types/edulog';

const DB_NAME = 'edulog_pro_hybrid_v1';
const DB_VERSION = 1;

const STORE_DRAFTS = 'drafts';
const STORE_QUEUE = 'syncQueue';
const STORE_LOGS = 'activityLogs';
const STORE_BACKUPS = 'backupRecords';
const STORE_META = 'syncMeta';

const MAX_ACTIVITY_LOGS = 500;
const LEGACY_DRAFT_PREFIX = 'edulog_pro_draft_';

type Listener = () => void;
const listeners = new Set<Listener>();

export function subscribeHybridDbChanges(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notifyChange(): void {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignore subscriber errors
    }
  });
}

function isIdbAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openHybridDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!isIdbAvailable()) {
      reject(new Error('Browser ini tidak mendukung IndexedDB untuk penyimpanan lokal.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_DRAFTS)) {
        const draftStore = db.createObjectStore(STORE_DRAFTS, { keyPath: 'draftKey' });
        draftStore.createIndex('userId', 'userId', { unique: false });
        draftStore.createIndex('schoolId', 'schoolId', { unique: false });
        draftStore.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_QUEUE)) {
        const queueStore = db.createObjectStore(STORE_QUEUE, { keyPath: 'operationId' });
        queueStore.createIndex('syncStatus', 'syncStatus', { unique: false });
        queueStore.createIndex('entityKey', 'entityKey', { unique: false });
        queueStore.createIndex('idempotencyKey', 'idempotencyKey', { unique: true });
        queueStore.createIndex('userId', 'userId', { unique: false });
        queueStore.createIndex('schoolId', 'schoolId', { unique: false });
        queueStore.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_LOGS)) {
        const logStore = db.createObjectStore(STORE_LOGS, { keyPath: 'id' });
        logStore.createIndex('timestamp', 'timestamp', { unique: false });
        logStore.createIndex('schoolId', 'schoolId', { unique: false });
        logStore.createIndex('userId', 'userId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_BACKUPS)) {
        const backupStore = db.createObjectStore(STORE_BACKUPS, { keyPath: 'backupId' });
        backupStore.createIndex('createdAt', 'createdAt', { unique: false });
        backupStore.createIndex('schoolId', 'schoolId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Gagal membuka IndexedDB hybrid EduLog Pro.'));
  });
}

function runTx<T>(
  storeName: string,
  mode: IDBTransactionMode,
  executor: (store: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T | undefined> {
  return openHybridDb().then(
    (db) =>
      new Promise<T | undefined>((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        let reqResult: T | undefined;
        const req = executor(store);
        if (req) {
          req.onsuccess = () => {
            reqResult = req.result;
          };
          req.onerror = () => {
            reject(req.error || new Error(`Operasi IndexedDB gagal pada ${storeName}.`));
          };
        }
        tx.oncomplete = () => {
          db.close();
          resolve(reqResult);
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error || new Error(`Transaksi IndexedDB gagal pada ${storeName}.`));
        };
      }),
  );
}

// =====================================================================
// HEALTH & STORAGE QUOTA
// =====================================================================

export interface HybridStorageHealth {
  available: boolean;
  draftCount: number;
  queueTotal: number;
  queuedCount: number;
  sendingCount: number;
  syncedCount: number;
  conflictCount: number;
  failedCount: number;
  localBackupCount: number;
  logCount: number;
  usageBytes?: number;
  quotaBytes?: number;
  lastSyncAt?: string;
  lastBackupAt?: string;
}

export async function getHybridStorageHealth(schoolId?: string): Promise<HybridStorageHealth> {
  if (!isIdbAvailable()) {
    return {
      available: false,
      draftCount: 0,
      queueTotal: 0,
      queuedCount: 0,
      sendingCount: 0,
      syncedCount: 0,
      conflictCount: 0,
      failedCount: 0,
      localBackupCount: 0,
      logCount: 0,
    };
  }
  try {
    const [drafts, queue, backups, logs, lastSyncAt, lastBackupAt] = await Promise.all([
      listLocalDrafts(schoolId),
      listSyncQueueItems(schoolId),
      listLocalBackupRecords(schoolId),
      listHybridActivityLogs({ schoolId, limit: MAX_ACTIVITY_LOGS }),
      getSyncMeta('lastSyncAt'),
      getSyncMeta('lastBackupAt'),
    ]);

    let usageBytes: number | undefined;
    let quotaBytes: number | undefined;
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      try {
        const est = await navigator.storage.estimate();
        usageBytes = est.usage;
        quotaBytes = est.quota;
      } catch {
        // ignore quota API restrictions
      }
    }

    return {
      available: true,
      draftCount: drafts.length,
      queueTotal: queue.length,
      queuedCount: queue.filter((q) => q.syncStatus === 'queued' || q.syncStatus === 'local_only').length,
      sendingCount: queue.filter((q) => q.syncStatus === 'sending').length,
      syncedCount: queue.filter((q) => q.syncStatus === 'synced').length,
      conflictCount: queue.filter((q) => q.syncStatus === 'conflict').length,
      failedCount: queue.filter((q) => q.syncStatus === 'failed').length,
      localBackupCount: backups.length,
      logCount: logs.length,
      usageBytes,
      quotaBytes,
      lastSyncAt: typeof lastSyncAt === 'string' ? lastSyncAt : undefined,
      lastBackupAt: typeof lastBackupAt === 'string' ? lastBackupAt : undefined,
    };
  } catch {
    return {
      available: false,
      draftCount: 0,
      queueTotal: 0,
      queuedCount: 0,
      sendingCount: 0,
      syncedCount: 0,
      conflictCount: 0,
      failedCount: 0,
      localBackupCount: 0,
      logCount: 0,
    };
  }
}

// =====================================================================
// DRAFTS
// =====================================================================

export async function saveLocalDraftRecord<T>(params: {
  draftKey: string;
  entityId: string;
  entityType: string;
  module: string;
  userId: string;
  schoolId: string;
  payload: T;
}): Promise<LocalDraftRecord<T> | null> {
  if (!isIdbAvailable()) return null;
  const now = new Date().toISOString();
  const existing = await getLocalDraftRecord<T>(params.draftKey);
  const record: LocalDraftRecord<T> = {
    draftKey: params.draftKey,
    entityId: params.entityId,
    entityType: params.entityType,
    module: params.module,
    userId: params.userId,
    schoolId: params.schoolId,
    payload: params.payload,
    schemaVersion: EDULOG_SCHEMA_VERSION,
    localVersion: (existing?.localVersion || 0) + 1,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };
  await runTx(STORE_DRAFTS, 'readwrite', (store) => store.put(record));
  notifyChange();
  return record;
}

export async function getLocalDraftRecord<T = unknown>(
  draftKey: string,
): Promise<LocalDraftRecord<T> | null> {
  if (!isIdbAvailable()) return null;
  const res = await runTx<LocalDraftRecord<T>>(STORE_DRAFTS, 'readonly', (store) =>
    store.get(draftKey),
  );
  return res || null;
}

export async function deleteLocalDraftRecord(draftKey: string): Promise<void> {
  if (!isIdbAvailable()) return;
  await runTx(STORE_DRAFTS, 'readwrite', (store) => store.delete(draftKey));
  notifyChange();
}

export async function listLocalDrafts(schoolId?: string): Promise<LocalDraftRecord[]> {
  if (!isIdbAvailable()) return [];
  const all =
    (await runTx<LocalDraftRecord[]>(STORE_DRAFTS, 'readonly', (store) => store.getAll())) || [];
  const filtered = schoolId ? all.filter((d) => d.schoolId === schoolId) : all;
  return filtered.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/**
 * Safely copies legacy `localStorage` drafts (`edulog_pro_draft_*`) into IndexedDB
 * without deleting the original record so existing recovery keeps working cleanly.
 */
export async function migrateLegacyLocalStorageDrafts(params: {
  userId: string;
  schoolId: string;
}): Promise<number> {
  if (!isIdbAvailable() || typeof localStorage === 'undefined') return 0;
  let migrated = 0;
  try {
    const already = await getSyncMeta('legacyDraftsMigratedAt');
    if (already) return 0;
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && k.startsWith(LEGACY_DRAFT_PREFIX)) keys.push(k);
    }
    for (const fullKey of keys) {
      const raw = localStorage.getItem(fullKey);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as { payload?: unknown; savedAt?: string };
      if (!parsed || parsed.payload === undefined) continue;
      const draftKey = fullKey.slice(LEGACY_DRAFT_PREFIX.length);
      const existing = await getLocalDraftRecord(draftKey);
      if (!existing) {
        await saveLocalDraftRecord({
          draftKey,
          entityId: draftKey,
          entityType: draftKey.startsWith('rpp_') ? 'LessonPlan' : 'Draft',
          module: draftKey.startsWith('rpp_') ? 'RPP/RPM' : 'Umum',
          userId: params.userId,
          schoolId: params.schoolId,
          payload: parsed.payload,
        });
        migrated += 1;
      }
    }
    await setSyncMeta('legacyDraftsMigratedAt', new Date().toISOString());
  } catch (err) {
    console.warn('[localHybridDb] Migrasi draf lama gagal:', err);
  }
  return migrated;
}

// =====================================================================
// IDEMPOTENT SYNC QUEUE
// =====================================================================

export async function putSyncQueueItem(item: SyncQueueItem): Promise<void> {
  if (!isIdbAvailable()) return;
  await runTx(STORE_QUEUE, 'readwrite', (store) => store.put(item));
  notifyChange();
}

export async function getSyncQueueItem(operationId: string): Promise<SyncQueueItem | null> {
  if (!isIdbAvailable()) return null;
  const res = await runTx<SyncQueueItem>(STORE_QUEUE, 'readonly', (store) =>
    store.get(operationId),
  );
  return res || null;
}

export async function findQueueItemByIdempotencyKey(
  idempotencyKey: string,
): Promise<SyncQueueItem | null> {
  if (!isIdbAvailable()) return null;
  const db = await openHybridDb();
  const res = await new Promise<SyncQueueItem | null>((resolve, reject) => {
    const tx = db.transaction(STORE_QUEUE, 'readonly');
    const idx = tx.objectStore(STORE_QUEUE).index('idempotencyKey');
    const req = idx.get(idempotencyKey);
    req.onsuccess = () => resolve((req.result as SyncQueueItem | undefined) || null);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return res;
}

export async function listSyncQueueItems(schoolId?: string): Promise<SyncQueueItem[]> {
  if (!isIdbAvailable()) return [];
  const all =
    (await runTx<SyncQueueItem[]>(STORE_QUEUE, 'readonly', (store) => store.getAll())) || [];
  const filtered = schoolId ? all.filter((item) => item.schoolId === schoolId) : all;
  return filtered.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function deleteSyncQueueItem(operationId: string): Promise<void> {
  if (!isIdbAvailable()) return;
  await runTx(STORE_QUEUE, 'readwrite', (store) => store.delete(operationId));
  notifyChange();
}

export async function pruneSyncedQueueItems(maxKeep = 80): Promise<void> {
  if (!isIdbAvailable()) return;
  const all = await listSyncQueueItems();
  const synced = all
    .filter((i) => i.syncStatus === 'synced')
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  if (synced.length <= maxKeep) return;
  const toDelete = synced.slice(maxKeep);
  const db = await openHybridDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_QUEUE, 'readwrite');
    const store = tx.objectStore(STORE_QUEUE);
    for (const item of toDelete) {
      store.delete(item.operationId);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  notifyChange();
}

// =====================================================================
// ACTIVITY LOGS
// =====================================================================

export async function appendHybridActivityLog(entry: HybridActivityLog): Promise<void> {
  if (!isIdbAvailable()) return;
  await runTx(STORE_LOGS, 'readwrite', (store) => store.put(entry));
  try {
    const all =
      (await runTx<HybridActivityLog[]>(STORE_LOGS, 'readonly', (store) => store.getAll())) || [];
    if (all.length > MAX_ACTIVITY_LOGS) {
      const sorted = all.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
      const removeList = sorted.slice(MAX_ACTIVITY_LOGS);
      const db = await openHybridDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_LOGS, 'readwrite');
        const store = tx.objectStore(STORE_LOGS);
        removeList.forEach((r) => store.delete(r.id));
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    }
  } catch (err) {
    console.warn('[localHybridDb] Pemangkasan log lokal gagal:', err);
  }
  notifyChange();
}

export async function listHybridActivityLogs(options?: {
  schoolId?: string;
  userId?: string;
  limit?: number;
}): Promise<HybridActivityLog[]> {
  if (!isIdbAvailable()) return [];
  const all =
    (await runTx<HybridActivityLog[]>(STORE_LOGS, 'readonly', (store) => store.getAll())) || [];
  let filtered = all;
  if (options?.schoolId) {
    filtered = filtered.filter((l) => l.schoolId === options.schoolId);
  }
  if (options?.userId) {
    filtered = filtered.filter((l) => l.userId === options.userId);
  }
  filtered.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  if (options?.limit && options.limit > 0) {
    return filtered.slice(0, options.limit);
  }
  return filtered;
}

// =====================================================================
// BACKUP MANIFEST RECORDS (Local metadata cache — never contains tokens)
// =====================================================================

export async function saveLocalBackupRecord(manifest: BackupManifest): Promise<void> {
  if (!isIdbAvailable()) return;
  await runTx(STORE_BACKUPS, 'readwrite', (store) => store.put(manifest));
  if (manifest.verificationStatus === 'verified') {
    await setSyncMeta('lastBackupAt', manifest.verifiedAt || manifest.createdAt);
  }
  notifyChange();
}

export async function listLocalBackupRecords(schoolId?: string): Promise<BackupManifest[]> {
  if (!isIdbAvailable()) return [];
  const all =
    (await runTx<BackupManifest[]>(STORE_BACKUPS, 'readonly', (store) => store.getAll())) || [];
  const filtered = schoolId ? all.filter((b) => b.schoolId === schoolId) : all;
  return filtered.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function deleteLocalBackupRecord(backupId: string): Promise<void> {
  if (!isIdbAvailable()) return;
  await runTx(STORE_BACKUPS, 'readwrite', (store) => store.delete(backupId));
  notifyChange();
}

// =====================================================================
// SYNC METADATA
// =====================================================================

export async function setSyncMeta(key: string, value: unknown): Promise<void> {
  if (!isIdbAvailable()) return;
  await runTx(STORE_META, 'readwrite', (store) =>
    store.put({ key, value, updatedAt: new Date().toISOString() }),
  );
  notifyChange();
}

export async function getSyncMeta<T = unknown>(key: string): Promise<T | null> {
  if (!isIdbAvailable()) return null;
  const record = await runTx<{ key: string; value: T }>(STORE_META, 'readonly', (store) =>
    store.get(key),
  );
  return record ? record.value : null;
}
