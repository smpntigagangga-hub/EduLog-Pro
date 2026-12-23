import { deleteDoc, doc, getDoc, setDoc } from 'firebase/firestore';
import {
  auth,
  db,
  extractFirestoreErrorCode,
  formatSaveErrorMessage,
} from '../lib/firebase';
import {
  createSafeId,
  EDULOG_SCHEMA_VERSION,
  type HybridOperationType,
  type SyncQueueItem,
} from '../types/edulog';
import {
  appendHybridActivityLog,
  deleteSyncQueueItem,
  findQueueItemByIdempotencyKey,
  getSyncQueueItem,
  listSyncQueueItems,
  pruneSyncedQueueItems,
  putSyncQueueItem,
  setSyncMeta,
} from './localHybridDb';

const MAX_CONCURRENT_OPS = 2;
const MAX_AUTO_RETRIES = 6;
const BASE_BACKOFF_MS = 1_500;
const MAX_BACKOFF_MS = 60_000;

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) out[k] = stripUndefinedDeep(v);
    }
    return out as T;
  }
  return value;
}

function computeBackoffMs(retryCount: number): number {
  const exp = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * Math.pow(2, Math.max(0, retryCount - 1)));
  const jitter = Math.floor(Math.random() * 750);
  return Math.min(MAX_BACKOFF_MS, exp + jitter);
}

function buildIdempotencyKey(params: {
  collectionName: string;
  entityId: string;
  operationType: HybridOperationType;
  baseVersion?: number;
  updatedAt: string;
}): string {
  return `${params.collectionName}:${params.entityId}:${params.operationType}:v${params.baseVersion ?? 0}:${params.updatedAt}`;
}

export interface EnqueueSyncParams {
  collectionName: string;
  entityId: string;
  entityType: string;
  module: string;
  userId: string;
  userName: string;
  schoolId: string;
  operationType: HybridOperationType;
  payload?: Record<string, unknown>;
  baseVersion?: number;
  baseUpdatedAt?: string;
}

/**
 * Enqueues a mutation into IndexedDB with idempotency protection.
 * Deduplicates pending queued writes for the same entity so rapid edits do not flood Firestore.
 */
export async function enqueueHybridSyncOperation(
  params: EnqueueSyncParams,
): Promise<SyncQueueItem> {
  const now = new Date().toISOString();
  const payloadUpdatedAt =
    typeof params.payload?.updatedAt === 'string' ? params.payload.updatedAt : now;
  const idempotencyKey = buildIdempotencyKey({
    collectionName: params.collectionName,
    entityId: params.entityId,
    operationType: params.operationType,
    baseVersion: params.baseVersion,
    updatedAt: payloadUpdatedAt,
  });

  const existingByKey = await findQueueItemByIdempotencyKey(idempotencyKey);
  if (existingByKey) {
    return existingByKey;
  }

  const entityKey = `${params.collectionName}:${params.entityId}`;
  const all = await listSyncQueueItems(params.schoolId);
  const existingPending = all.find(
    (item) =>
      item.entityKey === entityKey &&
      (item.syncStatus === 'queued' || item.syncStatus === 'local_only' || item.syncStatus === 'failed'),
  );

  const item: SyncQueueItem = existingPending
    ? {
        ...existingPending,
        idempotencyKey,
        operationType: params.operationType,
        payload: params.payload ? stripUndefinedDeep(params.payload) : existingPending.payload,
        baseVersion: existingPending.baseVersion ?? params.baseVersion,
        baseUpdatedAt: existingPending.baseUpdatedAt ?? params.baseUpdatedAt,
        syncStatus: navigator.onLine ? 'queued' : 'local_only',
        nextRetryAt: undefined,
        lastError: undefined,
        updatedAt: now,
      }
    : {
        operationId: createSafeId('op'),
        idempotencyKey,
        entityKey,
        entityId: params.entityId,
        entityType: params.entityType,
        collectionName: params.collectionName,
        module: params.module,
        userId: params.userId,
        schoolId: params.schoolId,
        operationType: params.operationType,
        payload: params.payload ? stripUndefinedDeep(params.payload) : undefined,
        baseVersion: params.baseVersion,
        baseUpdatedAt: params.baseUpdatedAt,
        syncStatus: navigator.onLine ? 'queued' : 'local_only',
        retryCount: 0,
        schemaVersion: EDULOG_SCHEMA_VERSION,
        createdAt: now,
        updatedAt: now,
      };

  await putSyncQueueItem(item);
  await appendHybridActivityLog({
    id: createSafeId('hlog'),
    timestamp: now,
    userId: params.userId,
    userName: params.userName,
    schoolId: params.schoolId,
    module: params.module,
    entityId: params.entityId,
    operationType: params.operationType,
    storageTarget: 'indexeddb',
    status: 'pending',
    message:
      navigator.onLine
        ? `Perubahan ${params.module} tersimpan lokal dan masuk antrean sinkronisasi.`
        : `Sedang offline — perubahan ${params.module} tersimpan aman di perangkat.`,
  });

  return item;
}

/**
 * Records a confirmed Firebase operation in IndexedDB activity logs and updates lastSyncAt.
 * Never marks failed/queued writes as synced.
 */
export async function recordConfirmedCloudWrite(params: {
  userId: string;
  userName: string;
  schoolId: string;
  module: string;
  entityId: string;
  collectionName: string;
  operationType: HybridOperationType;
  message?: string;
}): Promise<void> {
  const now = new Date().toISOString();
  await setSyncMeta('lastSyncAt', now);
  await appendHybridActivityLog({
    id: createSafeId('hlog'),
    timestamp: now,
    userId: params.userId,
    userName: params.userName,
    schoolId: params.schoolId,
    module: params.module,
    entityId: params.entityId,
    operationType: params.operationType,
    storageTarget: 'firebase',
    status: 'success',
    message: params.message || `Data ${params.module} tersimpan dan terkonfirmasi di Firebase.`,
  });

  // Mark any matching queued item for this entity as synced
  const entityKey = `${params.collectionName}:${params.entityId}`;
  const all = await listSyncQueueItems(params.schoolId);
  for (const item of all) {
    if (
      item.entityKey === entityKey &&
      item.syncStatus !== 'synced' &&
      item.syncStatus !== 'conflict'
    ) {
      await putSyncQueueItem({
        ...item,
        syncStatus: 'synced',
        lastError: undefined,
        nextRetryAt: undefined,
        updatedAt: now,
      });
    }
  }
}

export async function recordFailedCloudWrite(params: {
  userId: string;
  userName: string;
  schoolId: string;
  module: string;
  entityId: string;
  collectionName: string;
  operationType: HybridOperationType;
  error: unknown;
  payload?: Record<string, unknown>;
  baseVersion?: number;
  baseUpdatedAt?: string;
}): Promise<void> {
  const now = new Date().toISOString();
  const msg = formatSaveErrorMessage(params.error, 'Gagal menyinkronkan ke Firebase.');
  await appendHybridActivityLog({
    id: createSafeId('hlog'),
    timestamp: now,
    userId: params.userId,
    userName: params.userName,
    schoolId: params.schoolId,
    module: params.module,
    entityId: params.entityId,
    operationType: params.operationType,
    storageTarget: 'firebase',
    status: 'error',
    message: `Gagal menyimpan ${params.module} ke Firebase. Draf lokal dipertahankan.`,
    errorDetail: msg,
  });

  if (params.payload) {
    const item = await enqueueHybridSyncOperation({
      collectionName: params.collectionName,
      entityId: params.entityId,
      entityType: params.module,
      module: params.module,
      userId: params.userId,
      userName: params.userName,
      schoolId: params.schoolId,
      operationType: params.operationType,
      payload: params.payload,
      baseVersion: params.baseVersion,
      baseUpdatedAt: params.baseUpdatedAt,
    });
    await putSyncQueueItem({
      ...item,
      syncStatus: 'failed',
      retryCount: item.retryCount + 1,
      nextRetryAt: Date.now() + computeBackoffMs(item.retryCount + 1),
      lastError: msg,
      updatedAt: now,
    });
  }
}

let activeFlushPromise: Promise<FlushSyncResult> | null = null;

export interface FlushSyncResult {
  processed: number;
  synced: number;
  conflicts: number;
  failed: number;
  skipped: number;
}

function hasRemoteConflict(
  item: SyncQueueItem,
  remoteData: Record<string, unknown>,
): boolean {
  if (typeof item.baseVersion === 'number' && typeof remoteData.version === 'number') {
    if (remoteData.version > item.baseVersion) return true;
  }
  if (
    item.baseUpdatedAt &&
    typeof remoteData.updatedAt === 'string' &&
    remoteData.updatedAt.localeCompare(item.baseUpdatedAt) > 0
  ) {
    // Allow identical own write timestamp to pass idempotently
    const localUpdatedAt =
      typeof item.payload?.updatedAt === 'string' ? item.payload.updatedAt : undefined;
    if (remoteData.updatedAt !== localUpdatedAt) {
      return true;
    }
  }
  return false;
}

async function processSingleQueueItem(
  item: SyncQueueItem,
  userName: string,
  forceOverwrite: boolean,
): Promise<'synced' | 'conflict' | 'failed'> {
  const fbUser = auth.currentUser;
  if (!fbUser || fbUser.emailVerified === false) {
    await putSyncQueueItem({
      ...item,
      syncStatus: 'failed',
      lastError: 'Sesi login Firebase belum aktif atau email belum terverifikasi.',
      updatedAt: new Date().toISOString(),
    });
    return 'failed';
  }

  // Never allow sending another user's private queued operation unless admin (server rules also enforce)
  if (item.userId !== fbUser.uid) {
    await putSyncQueueItem({
      ...item,
      syncStatus: 'failed',
      lastError: 'UID pengguna aktif tidak sesuai dengan pemilik antrean sinkronisasi.',
      updatedAt: new Date().toISOString(),
    });
    return 'failed';
  }

  const sendingAt = new Date().toISOString();
  await putSyncQueueItem({
    ...item,
    syncStatus: 'sending',
    updatedAt: sendingAt,
  });

  try {
    const ref = doc(db, item.collectionName, item.entityId);

    if (item.operationType === 'delete') {
      await deleteDoc(ref);
    } else {
      if (!item.payload) {
        throw new Error('Payload operasi kosong sehingga tidak dapat dikirim.');
      }

      // Check version / updatedAt conflict before updating an existing document
      if (!forceOverwrite && (item.baseVersion !== undefined || item.baseUpdatedAt !== undefined)) {
        const remoteSnap = await getDoc(ref);
        if (remoteSnap.exists()) {
          const remoteData = remoteSnap.data() as Record<string, unknown>;
          if (hasRemoteConflict(item, remoteData)) {
            const conflictAt = new Date().toISOString();
            await putSyncQueueItem({
              ...item,
              syncStatus: 'conflict',
              conflictRemoteData: remoteData,
              lastError:
                'Ditemukan perubahan yang lebih baru di server Firebase. Pilih Pakai Versi Lokal atau Ambil Versi Server.',
              updatedAt: conflictAt,
            });
            await appendHybridActivityLog({
              id: createSafeId('hlog'),
              timestamp: conflictAt,
              userId: fbUser.uid,
              userName,
              schoolId: item.schoolId,
              module: item.module,
              entityId: item.entityId,
              operationType: item.operationType,
              storageTarget: 'firebase',
              status: 'conflict',
              message: `Konflik versi terdeteksi pada ${item.module}. Menunggu pilihan pengguna.`,
            });
            return 'conflict';
          }
        }
      }

      await setDoc(ref, stripUndefinedDeep(item.payload));
    }

    const doneAt = new Date().toISOString();
    await putSyncQueueItem({
      ...item,
      syncStatus: 'synced',
      lastError: undefined,
      conflictRemoteData: undefined,
      nextRetryAt: undefined,
      updatedAt: doneAt,
    });
    await setSyncMeta('lastSyncAt', doneAt);
    await appendHybridActivityLog({
      id: createSafeId('hlog'),
      timestamp: doneAt,
      userId: fbUser.uid,
      userName,
      schoolId: item.schoolId,
      module: item.module,
      entityId: item.entityId,
      operationType: item.operationType,
      storageTarget: 'firebase',
      status: 'success',
      message: `Antrean ${item.module} berhasil disinkronkan ke Firebase.`,
    });
    return 'synced';
  } catch (err) {
    const code = extractFirestoreErrorCode(err);
    const errMsg = formatSaveErrorMessage(err, 'Gagal mengirim perubahan ke Firebase.');
    const retryCount = item.retryCount + 1;
    const isPermanent = code === 'permission-denied' || code === 'invalid-argument';
    const nextRetryAt =
      isPermanent || retryCount >= MAX_AUTO_RETRIES ? undefined : Date.now() + computeBackoffMs(retryCount);
    const failAt = new Date().toISOString();

    await putSyncQueueItem({
      ...item,
      syncStatus: 'failed',
      retryCount,
      nextRetryAt,
      lastError: errMsg,
      updatedAt: failAt,
    });
    await appendHybridActivityLog({
      id: createSafeId('hlog'),
      timestamp: failAt,
      userId: fbUser.uid,
      userName,
      schoolId: item.schoolId,
      module: item.module,
      entityId: item.entityId,
      operationType: item.operationType,
      storageTarget: 'firebase',
      status: 'error',
      message: `Sinkronisasi ${item.module} gagal (percobaan ${retryCount}).`,
      errorDetail: errMsg,
    });
    return 'failed';
  }
}

export async function flushHybridSyncQueue(params: {
  schoolId: string;
  userId: string;
  userName: string;
  includeDueFailures?: boolean;
  manualTrigger?: boolean;
}): Promise<FlushSyncResult> {
  if (activeFlushPromise) return activeFlushPromise;

  activeFlushPromise = (async () => {
    const result: FlushSyncResult = {
      processed: 0,
      synced: 0,
      conflicts: 0,
      failed: 0,
      skipped: 0,
    };
    if (!navigator.onLine || !auth.currentUser) {
      return result;
    }

    const nowMs = Date.now();
    const all = await listSyncQueueItems(params.schoolId);
    const eligible = all.filter((item) => {
      if (item.userId !== params.userId) return false;
      if (item.syncStatus === 'queued' || item.syncStatus === 'local_only') return true;
      if (item.syncStatus === 'failed') {
        if (params.manualTrigger) return true;
        if (params.includeDueFailures && item.nextRetryAt && item.nextRetryAt <= nowMs) return true;
      }
      return false;
    });

    result.skipped = all.length - eligible.length;
    if (eligible.length === 0) return result;

    // Bounded concurrency worker pool (MAX_CONCURRENT_OPS = 2)
    let cursor = 0;
    const worker = async () => {
      while (cursor < eligible.length) {
        const idx = cursor;
        cursor += 1;
        const item = eligible[idx];
        result.processed += 1;
        const status = await processSingleQueueItem(item, params.userName, false);
        if (status === 'synced') result.synced += 1;
        else if (status === 'conflict') result.conflicts += 1;
        else result.failed += 1;
      }
    };

    const workers = Array.from(
      { length: Math.min(MAX_CONCURRENT_OPS, eligible.length) },
      () => worker(),
    );
    await Promise.all(workers);
    await pruneSyncedQueueItems(80);
    return result;
  })();

  try {
    return await activeFlushPromise;
  } finally {
    activeFlushPromise = null;
  }
}

export async function retrySingleQueueItem(
  operationId: string,
  userName: string,
  forceOverwrite = false,
): Promise<'synced' | 'conflict' | 'failed'> {
  const item = await getSyncQueueItem(operationId);
  if (!item) return 'failed';
  return processSingleQueueItem(item, userName, forceOverwrite);
}

export async function resolveConflictKeepServer(
  operationId: string,
  userName: string,
): Promise<void> {
  const item = await getSyncQueueItem(operationId);
  if (!item) return;
  const now = new Date().toISOString();
  await appendHybridActivityLog({
    id: createSafeId('hlog'),
    timestamp: now,
    userId: item.userId,
    userName,
    schoolId: item.schoolId,
    module: item.module,
    entityId: item.entityId,
    operationType: 'conflict_resolved_server',
    storageTarget: 'firebase',
    status: 'success',
    message: `Konflik pada ${item.module} diselesaikan dengan mengambil versi server terbaru.`,
  });
  await deleteSyncQueueItem(operationId);
}
