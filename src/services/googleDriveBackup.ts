import {
  clearInMemoryDriveAccessToken,
  connectGoogleDriveWithPopup,
  getDriveTokenInfo,
  getInMemoryDriveAccessToken,
  revokeInMemoryDriveAccessToken,
} from '../lib/firebase';
import {
  createSafeId,
  EDULOG_APP_VERSION,
  EDULOG_SCHEMA_VERSION,
  HYBRID_BACKUP_MODULES,
  SCHOOL_BACKUP_TIMEZONE,
  SCHOOL_DRIVE_ROOT_FOLDER,
  SCHOOL_DRIVE_SUBFOLDERS,
  type AppDataSnapshot,
  type BackupManifest,
  type DriveFolderMap,
  type HybridBackupType,
  type HybridModuleKey,
  type LessonPlan,
  type RestoreSimulationModuleDiff,
  type RestoreSimulationResult,
  type SchoolBackupConfig,
  type SchoolDriveSubfolderName,
  type UserProfile,
} from '../types/edulog';
import { appendHybridActivityLog, saveLocalBackupRecord } from './localHybridDb';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';

const SENSITIVE_KEY_RE =
  /^(accessToken|refreshToken|idToken|token|secret|clientSecret|apiKey|password|passcode|credential|authorization|cookie|privateKey)$/i;

export interface ArchivePayload {
  manifest: BackupManifest;
  data: Partial<Record<HybridModuleKey, Array<Record<string, unknown>>>>;
}

// =====================================================================
// SECURITY & CHECKSUM HELPERS
// =====================================================================

/**
 * Strips any authentication tokens, passwords, secrets, or API keys before serializing archives.
 */
export function stripSensitiveFieldsDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripSensitiveFieldsDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_RE.test(k)) continue;
      if (v === undefined) continue;
      out[k] = stripSensitiveFieldsDeep(v);
    }
    return out as T;
  }
  return value;
}

export async function computeSha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const arr = Array.from(new Uint8Array(digest));
  return arr.map((b) => b.toString(16).padStart(2, '0')).join('');
}

function escapeDriveQueryValue(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function getBackupSubfolderForType(type: HybridBackupType): SchoolDriveSubfolderName {
  if (type === 'daily') return '06_BACKUP_HARIAN';
  if (type === 'weekly') return '07_BACKUP_MINGGUAN';
  if (type === 'monthly') return '08_BACKUP_BULANAN';
  if (type === 'pre_restore') return '00_SYSTEM';
  return '06_BACKUP_HARIAN';
}

function getModuleArray(
  snapshot: AppDataSnapshot,
  moduleKey: HybridModuleKey,
): Array<Record<string, unknown>> {
  const raw = (snapshot as unknown as Record<string, unknown>)[moduleKey];
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'));
}

// =====================================================================
// GOOGLE DRIVE AUTHENTICATED FETCH
// =====================================================================

async function driveFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const token = getInMemoryDriveAccessToken();
  if (!token) {
    throw new Error(
      'Sesi Google Drive belum aktif di tab ini. Admin perlu menekan Hubungkan Google Drive untuk memberikan izin sementara.',
    );
  }
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(url, { ...init, headers });
  if (res.status === 401 || res.status === 403) {
    clearInMemoryDriveAccessToken();
    throw new Error(
      'Izin Google Drive berakhir atau ditolak (401/403). Silakan tekan Hubungkan Google Drive kembali.',
    );
  }
  return res;
}

export async function connectSchoolDriveAccount(): Promise<{
  email: string;
  connectedAt: string;
}> {
  const res = await connectGoogleDriveWithPopup();
  return { email: res.email, connectedAt: res.connectedAt };
}

export function disconnectSchoolDriveAccount(): void {
  revokeInMemoryDriveAccessToken();
}

export async function checkSchoolDriveConnection(): Promise<{
  ok: boolean;
  email: string | null;
  message: string;
}> {
  const info = getDriveTokenInfo();
  if (!info.connected) {
    return {
      ok: false,
      email: null,
      message: 'Token Google Drive belum aktif di sesi browser ini.',
    };
  }
  try {
    const res = await driveFetch(`${DRIVE_API_BASE}/about?fields=user(emailAddress,displayName)`);
    if (!res.ok) {
      throw new Error(`Status HTTP ${res.status}`);
    }
    const json = (await res.json()) as { user?: { emailAddress?: string } };
    return {
      ok: true,
      email: json.user?.emailAddress || info.email,
      message: `Terhubung ke Google Drive (${json.user?.emailAddress || info.email || 'akun sekolah'}).`,
    };
  } catch (err) {
    return {
      ok: false,
      email: info.email,
      message: err instanceof Error ? err.message : 'Gagal memeriksa koneksi Google Drive.',
    };
  }
}

// =====================================================================
// IDEMPOTENT FOLDER INITIALIZATION (ZERO DUPLICATES)
// =====================================================================

async function findFolderByName(name: string, parentId?: string): Promise<string | null> {
  const safeName = escapeDriveQueryValue(name);
  const parentClause = parentId ? ` and '${escapeDriveQueryValue(parentId)}' in parents` : '';
  const q = `mimeType = '${FOLDER_MIME}' and name = '${safeName}' and trashed = false${parentClause}`;
  const url = `${DRIVE_API_BASE}/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=10&supportsAllDrives=true`;
  const res = await driveFetch(url);
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gagal mencari folder "${name}" di Google Drive: ${res.status} ${errText}`);
  }
  const data = (await res.json()) as { files?: Array<{ id: string; name: string }> };
  return data.files && data.files.length > 0 ? data.files[0].id : null;
}

async function createFolder(name: string, parentId?: string): Promise<string> {
  const metadata: Record<string, unknown> = {
    name,
    mimeType: FOLDER_MIME,
  };
  if (parentId) metadata.parents = [parentId];
  const res = await driveFetch(`${DRIVE_API_BASE}/files?fields=id,name`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(metadata),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gagal membuat folder "${name}" di Google Drive: ${res.status} ${errText}`);
  }
  const data = (await res.json()) as { id: string };
  return data.id;
}

async function verifyFolderExistsById(folderId?: string): Promise<boolean> {
  if (!folderId) return false;
  try {
    const res = await driveFetch(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(folderId)}?fields=id,trashed,mimeType`,
    );
    if (!res.ok) return false;
    const data = (await res.json()) as { trashed?: boolean; mimeType?: string };
    return data.trashed !== true && data.mimeType === FOLDER_MIME;
  } catch {
    return false;
  }
}

export async function initializeSchoolDriveFolders(
  existing?: DriveFolderMap,
): Promise<DriveFolderMap> {
  let rootFolderId: string | null = null;
  if (existing?.rootFolderId && (await verifyFolderExistsById(existing.rootFolderId))) {
    rootFolderId = existing.rootFolderId;
  }
  if (!rootFolderId) {
    rootFolderId = await findFolderByName(SCHOOL_DRIVE_ROOT_FOLDER);
  }
  if (!rootFolderId) {
    rootFolderId = await createFolder(SCHOOL_DRIVE_ROOT_FOLDER);
  }

  const subfolders: Partial<Record<SchoolDriveSubfolderName, string>> = {};
  for (const name of SCHOOL_DRIVE_SUBFOLDERS) {
    const prevId = existing?.subfolders?.[name];
    let folderId: string | null = null;
    if (prevId && (await verifyFolderExistsById(prevId))) {
      folderId = prevId;
    }
    if (!folderId) {
      folderId = await findFolderByName(name, rootFolderId);
    }
    if (!folderId) {
      folderId = await createFolder(name, rootFolderId);
    }
    subfolders[name] = folderId;
  }

  return {
    rootFolderId,
    rootFolderName: SCHOOL_DRIVE_ROOT_FOLDER,
    subfolders,
    initializedAt: new Date().toISOString(),
  };
}

// =====================================================================
// MULTIPART UPLOAD + VERIFY DOWNLOAD
// =====================================================================

async function uploadJsonFileToDrive(params: {
  fileName: string;
  folderId: string;
  contentText: string;
}): Promise<{ id: string; name: string; size: number }> {
  const boundary = `edulog_boundary_${Date.now().toString(36)}`;
  const metadata = {
    name: params.fileName,
    mimeType: 'application/json',
    parents: [params.folderId],
  };
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${params.contentText}\r\n` +
    `--${boundary}--`;

  const res = await driveFetch(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,size`,
    {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    },
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gagal mengunggah file ke Google Drive (${res.status}): ${errText}`);
  }
  const data = (await res.json()) as { id: string; name: string; size?: string };
  return {
    id: data.id,
    name: data.name,
    size: Number(data.size || new TextEncoder().encode(params.contentText).byteLength),
  };
}

export async function downloadDriveFileText(fileId: string): Promise<string> {
  const res = await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`,
  );
  if (!res.ok) {
    throw new Error(`Gagal membaca file dari Google Drive (${res.status}).`);
  }
  return res.text();
}

export async function deleteDriveFile(fileId: string): Promise<void> {
  const res = await driveFetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
  });
  if (!res.ok && res.status !== 404) {
    throw new Error(`Gagal menghapus file backup lama di Google Drive (${res.status}).`);
  }
}

// =====================================================================
// CONSISTENT SNAPSHOT, MANIFEST, UPLOAD & VERIFICATION
// =====================================================================

export async function buildConsistentArchiveSnapshot(params: {
  snapshot: AppDataSnapshot;
  schoolId: string;
  schoolName: string;
  actor: UserProfile;
  backupType: HybridBackupType;
  modules: HybridModuleKey[];
}): Promise<{ archive: ArchivePayload; dataJson: string; manifest: BackupManifest }> {
  const snapshotBoundaryIso = new Date().toISOString();
  const backupId = createSafeId(`bkp_${params.backupType}`);
  const data: Partial<Record<HybridModuleKey, Array<Record<string, unknown>>>> = {};
  const documentCounts: Partial<Record<HybridModuleKey, number>> = {};
  let totalDocuments = 0;

  // Capture consistent copy of every requested module with sensitive fields stripped
  for (const moduleKey of params.modules) {
    const rawList = getModuleArray(params.snapshot, moduleKey);
    const sanitizedList = stripSensitiveFieldsDeep(rawList);
    data[moduleKey] = sanitizedList;
    documentCounts[moduleKey] = sanitizedList.length;
    totalDocuments += sanitizedList.length;
  }

  const dataOnlyJson = JSON.stringify(data);
  const checksumSha256 = await computeSha256Hex(dataOnlyJson);
  const fileSizeBytes = new TextEncoder().encode(dataOnlyJson).byteLength;

  const manifest: BackupManifest = {
    backupId,
    schoolId: params.schoolId,
    schoolName: params.schoolName,
    createdAt: snapshotBoundaryIso,
    createdByUid: params.actor.uid,
    createdByName: params.actor.fullName,
    schemaVersion: EDULOG_SCHEMA_VERSION,
    applicationVersion: EDULOG_APP_VERSION,
    backupType: params.backupType,
    timezone: SCHOOL_BACKUP_TIMEZONE,
    snapshotBoundaryIso,
    modules: [...params.modules],
    documentCounts,
    totalDocuments,
    fileSizeBytes,
    checksumSha256,
    verificationStatus: 'pending',
    storageLocation: 'local_indexeddb',
  };

  const archive: ArchivePayload = { manifest, data };
  return {
    archive,
    dataJson: JSON.stringify(archive, null, 2),
    manifest,
  };
}

export async function runGoogleDriveBackup(params: {
  snapshot: AppDataSnapshot;
  schoolId: string;
  schoolName: string;
  actor: UserProfile;
  backupType: HybridBackupType;
  modules: HybridModuleKey[];
  folderMap: DriveFolderMap;
  onProgress?: (step: string) => void;
}): Promise<BackupManifest> {
  params.onProgress?.('Membentuk snapshot konsisten dan menghitung checksum SHA-256...');
  const { archive, dataJson, manifest } = await buildConsistentArchiveSnapshot(params);
  const targetFolderName = getBackupSubfolderForType(params.backupType);
  const targetFolderId =
    params.folderMap.subfolders[targetFolderName] || params.folderMap.rootFolderId;

  const uploadingManifest: BackupManifest = {
    ...manifest,
    verificationStatus: 'uploading',
    storageLocation: 'google_drive',
    driveFolderId: targetFolderId,
  };
  await saveLocalBackupRecord(uploadingManifest);

  const stamp = manifest.createdAt.replace(/[:.]/g, '-').slice(0, 19);
  const dataFileName = `edulog_${params.schoolId}_${params.backupType}_${stamp}_${manifest.backupId}.json`;
  const manifestFileName = `manifest_${manifest.backupId}.json`;

  try {
    params.onProgress?.(`Mengunggah arsip ke folder ${targetFolderName}...`);
    const uploadedData = await uploadJsonFileToDrive({
      fileName: dataFileName,
      folderId: targetFolderId,
      contentText: dataJson,
    });

    // MANDATORY VERIFICATION: Download back and recompute SHA-256 before marking as verified!
    params.onProgress?.('Memverifikasi integritas file yang tersimpan di Google Drive...');
    const downloadedText = await downloadDriveFileText(uploadedData.id);
    const parsedBack = JSON.parse(downloadedText) as Partial<ArchivePayload>;
    const downloadedDataJson = JSON.stringify(parsedBack?.data || {});
    const verifiedChecksum = await computeSha256Hex(downloadedDataJson);

    if (verifiedChecksum !== manifest.checksumSha256) {
      throw new Error(
        'Checksum hasil unduh ulang di Google Drive tidak cocok dengan checksum snapshot asli.',
      );
    }

    const verifiedManifest: BackupManifest = {
      ...uploadingManifest,
      fileSizeBytes: uploadedData.size,
      driveFileId: uploadedData.id,
      driveFileName: uploadedData.name,
      verificationStatus: 'verified',
      verificationMessage: 'Checksum SHA-256 terverifikasi cocok setelah unggah dan baca ulang.',
      verifiedAt: new Date().toISOString(),
    };

    const manifestFolderId =
      params.folderMap.subfolders['00_SYSTEM'] || params.folderMap.rootFolderId;
    const uploadedManifest = await uploadJsonFileToDrive({
      fileName: manifestFileName,
      folderId: manifestFolderId,
      contentText: JSON.stringify(verifiedManifest, null, 2),
    });
    verifiedManifest.manifestFileId = uploadedManifest.id;

    // Also append sync log entry in 09_LOG_SINKRONISASI (best-effort)
    const logFolderId = params.folderMap.subfolders['09_LOG_SINKRONISASI'];
    if (logFolderId) {
      uploadJsonFileToDrive({
        fileName: `log_${manifest.backupId}.json`,
        folderId: logFolderId,
        contentText: JSON.stringify(
          {
            event: 'backup_verified',
            backupId: verifiedManifest.backupId,
            schoolId: verifiedManifest.schoolId,
            backupType: verifiedManifest.backupType,
            totalDocuments: verifiedManifest.totalDocuments,
            checksumSha256: verifiedManifest.checksumSha256,
            createdBy: verifiedManifest.createdByName,
            verifiedAt: verifiedManifest.verifiedAt,
            dataFileId: verifiedManifest.driveFileId,
          },
          null,
          2,
        ),
      }).catch(() => {
        // non-fatal log upload
      });
    }

    await saveLocalBackupRecord(verifiedManifest);
    await appendHybridActivityLog({
      id: createSafeId('hlog'),
      timestamp: new Date().toISOString(),
      userId: params.actor.uid,
      userName: params.actor.fullName,
      schoolId: params.schoolId,
      module: 'Backup Sekolah',
      entityId: verifiedManifest.backupId,
      operationType: `backup_${params.backupType}`,
      storageTarget: 'google_drive',
      status: 'success',
      message: `Backup ${params.backupType} (${verifiedManifest.totalDocuments} dokumen) terverifikasi di Google Drive (${targetFolderName}).`,
    });

    // Keep archive usable for caller if needed
    void archive;
    return verifiedManifest;
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Gagal mengunggah atau memverifikasi backup.';
    const failedManifest: BackupManifest = {
      ...uploadingManifest,
      verificationStatus: 'failed',
      verificationMessage: errMsg,
    };
    await saveLocalBackupRecord(failedManifest);
    await appendHybridActivityLog({
      id: createSafeId('hlog'),
      timestamp: new Date().toISOString(),
      userId: params.actor.uid,
      userName: params.actor.fullName,
      schoolId: params.schoolId,
      module: 'Backup Sekolah',
      entityId: failedManifest.backupId,
      operationType: `backup_${params.backupType}`,
      storageTarget: 'google_drive',
      status: 'error',
      message: `Backup ${params.backupType} ke Google Drive gagal atau belum terverifikasi.`,
      errorDetail: errMsg,
    });
    throw err;
  }
}

export async function downloadArchiveJsonFile(params: {
  snapshot: AppDataSnapshot;
  schoolId: string;
  schoolName: string;
  actor: UserProfile;
  modules: HybridModuleKey[];
}): Promise<BackupManifest> {
  const { dataJson, manifest } = await buildConsistentArchiveSnapshot({
    ...params,
    backupType: 'manual',
  });
  const stamp = manifest.createdAt.replace(/[:.]/g, '-').slice(0, 19);
  const fileName = `edulog_archive_${params.schoolId}_${stamp}.json`;

  const blob = new Blob([dataJson], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  const recorded: BackupManifest = {
    ...manifest,
    verificationStatus: 'verified',
    verificationMessage: 'Arsip JSON terverifikasi dengan checksum SHA-256 dan diunduh ke perangkat.',
    storageLocation: 'local_download',
    driveFileName: fileName,
    verifiedAt: new Date().toISOString(),
  };
  await saveLocalBackupRecord(recorded);
  await appendHybridActivityLog({
    id: createSafeId('hlog'),
    timestamp: new Date().toISOString(),
    userId: params.actor.uid,
    userName: params.actor.fullName,
    schoolId: params.schoolId,
    module: 'Arsip JSON',
    entityId: recorded.backupId,
    operationType: 'download_archive',
    storageTarget: 'local_file',
    status: 'success',
    message: `Arsip JSON (${recorded.totalDocuments} dokumen) berhasil diunduh.`,
  });
  return recorded;
}

// =====================================================================
// RETENTION PRUNING (NEVER PRUNES BEFORE NEW BACKUP IS VERIFIED)
// =====================================================================

export function computeRetentionCandidates(params: {
  backups: BackupManifest[];
  config: SchoolBackupConfig;
  latestVerifiedBackupId: string;
}): BackupManifest[] {
  const verified = params.backups
    .filter(
      (b) =>
        b.verificationStatus === 'verified' &&
        !b.pinned &&
        b.backupId !== params.latestVerifiedBackupId &&
        b.storageLocation === 'google_drive',
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;
  const toPrune: BackupManifest[] = [];

  for (const b of verified) {
    const ageDays = (now - new Date(b.createdAt).getTime()) / dayMs;
    if (b.backupType === 'daily' && ageDays > params.config.schedule.retentionDailyDays) {
      toPrune.push(b);
    } else if (
      b.backupType === 'weekly' &&
      ageDays > params.config.schedule.retentionWeeklyWeeks * 7
    ) {
      toPrune.push(b);
    } else if (
      b.backupType === 'monthly' &&
      ageDays > params.config.schedule.retentionMonthlyMonths * 30
    ) {
      toPrune.push(b);
    }
  }
  return toPrune;
}

// =====================================================================
// SAFE RESTORE SIMULATION & VALIDATION (BLOCKS CROSS-SCHOOL RESTORE)
// =====================================================================

export async function parseAndSimulateRestore(params: {
  rawJsonText: string;
  currentSnapshot: AppDataSnapshot;
  currentSchoolId: string;
  selectedModules?: HybridModuleKey[];
}): Promise<{ simulation: RestoreSimulationResult; archive: ArchivePayload | null }> {
  const errors: string[] = [];
  const warnings: string[] = [];

  let parsed: Partial<ArchivePayload>;
  try {
    parsed = JSON.parse(params.rawJsonText) as Partial<ArchivePayload>;
  } catch {
    return {
      archive: null,
      simulation: {
        valid: false,
        errors: ['Format file arsip tidak valid (bukan JSON yang dapat dibaca).'],
        warnings: [],
        manifest: {
          backupId: '-',
          schoolId: '-',
          schoolName: '-',
          createdAt: '',
          createdByUid: '',
          createdByName: '',
          schemaVersion: '',
          applicationVersion: '',
          backupType: 'manual',
          timezone: SCHOOL_BACKUP_TIMEZONE,
          snapshotBoundaryIso: '',
          modules: [],
          documentCounts: {},
          totalDocuments: 0,
          fileSizeBytes: 0,
          checksumSha256: '',
          verificationStatus: 'failed',
          storageLocation: 'local_download',
        },
        diffs: [],
        totalToAdd: 0,
        totalToUpdate: 0,
        totalConflicts: 0,
        totalUnchanged: 0,
        checksumMatched: false,
        schoolIdMatched: false,
        schemaCompatible: false,
      },
    };
  }

  const manifest = parsed.manifest;
  const data = parsed.data;
  if (!manifest || !data || typeof data !== 'object') {
    errors.push('Manifest atau isi data backup tidak lengkap.');
    return {
      archive: null,
      simulation: {
        valid: false,
        errors,
        warnings,
        manifest: (manifest as BackupManifest) || {
          backupId: '-',
          schoolId: '-',
          schoolName: '-',
          createdAt: '',
          createdByUid: '',
          createdByName: '',
          schemaVersion: '',
          applicationVersion: '',
          backupType: 'manual',
          timezone: SCHOOL_BACKUP_TIMEZONE,
          snapshotBoundaryIso: '',
          modules: [],
          documentCounts: {},
          totalDocuments: 0,
          fileSizeBytes: 0,
          checksumSha256: '',
          verificationStatus: 'failed',
          storageLocation: 'local_download',
        },
        diffs: [],
        totalToAdd: 0,
        totalToUpdate: 0,
        totalConflicts: 0,
        totalUnchanged: 0,
        checksumMatched: false,
        schoolIdMatched: false,
        schemaCompatible: false,
      },
    };
  }

  const actualChecksum = await computeSha256Hex(JSON.stringify(data));
  const checksumMatched = actualChecksum === manifest.checksumSha256;
  if (!checksumMatched) {
    errors.push('Checksum SHA-256 tidak cocok — file arsip mungkin rusak atau telah diubah.');
  }

  const schoolIdMatched = manifest.schoolId === params.currentSchoolId;
  if (!schoolIdMatched) {
    errors.push(
      `ID sekolah arsip (${manifest.schoolId}) tidak sesuai dengan sekolah aktif (${params.currentSchoolId}). Pemulihan lintas sekolah diblokir demi keamanan.`,
    );
  }

  const schemaCompatible =
    typeof manifest.schemaVersion === 'string' &&
    manifest.schemaVersion.split('.')[0] === EDULOG_SCHEMA_VERSION.split('.')[0];
  if (!schemaCompatible) {
    warnings.push(
      `Versi skema arsip (${manifest.schemaVersion}) berbeda dari skema aktif (${EDULOG_SCHEMA_VERSION}).`,
    );
  }

  const targetModules =
    params.selectedModules && params.selectedModules.length > 0
      ? params.selectedModules
      : manifest.modules;

  const diffs: RestoreSimulationModuleDiff[] = [];
  let totalToAdd = 0;
  let totalToUpdate = 0;
  let totalConflicts = 0;
  let totalUnchanged = 0;

  for (const modKey of targetModules) {
    const meta = HYBRID_BACKUP_MODULES.find((m) => m.key === modKey);
    const backupItems = Array.isArray(data[modKey]) ? data[modKey]! : [];
    const currentItems = getModuleArray(params.currentSnapshot, modKey);
    const currentById = new Map<string, Record<string, unknown>>();
    for (const item of currentItems) {
      const id = String(item.id || item.uid || '');
      if (id) currentById.set(id, item);
    }

    let toAdd = 0;
    let toUpdate = 0;
    let conflicts = 0;
    let unchanged = 0;

    for (const bItem of backupItems) {
      const id = String(bItem.id || bItem.uid || '');
      if (!id) continue;
      const cur = currentById.get(id);
      if (!cur) {
        toAdd += 1;
        continue;
      }
      const bUpdated = typeof bItem.updatedAt === 'string' ? bItem.updatedAt : '';
      const cUpdated = typeof cur.updatedAt === 'string' ? cur.updatedAt : '';
      if (JSON.stringify(stripSensitiveFieldsDeep(cur)) === JSON.stringify(bItem)) {
        unchanged += 1;
      } else if (cUpdated && bUpdated && cUpdated.localeCompare(bUpdated) > 0) {
        conflicts += 1;
      } else {
        toUpdate += 1;
      }
    }

    diffs.push({
      module: modKey,
      label: meta?.label || modKey,
      backupCount: backupItems.length,
      currentCount: currentItems.length,
      toAdd,
      toUpdate,
      conflicts,
      unchanged,
    });
    totalToAdd += toAdd;
    totalToUpdate += toUpdate;
    totalConflicts += conflicts;
    totalUnchanged += unchanged;
  }

  if (totalConflicts > 0) {
    warnings.push(
      `Terdeteksi ${totalConflicts} dokumen yang lebih baru di database aktif dibandingkan file arsip.`,
    );
  }

  return {
    archive: { manifest, data },
    simulation: {
      valid: errors.length === 0,
      errors,
      warnings,
      manifest,
      diffs,
      totalToAdd,
      totalToUpdate,
      totalConflicts,
      totalUnchanged,
      checksumMatched,
      schoolIdMatched,
      schemaCompatible,
    },
  };
}

/**
 * Generates an optional Google Apps Script template so the school Admin can run
 * unattended daily/weekly/monthly Drive archival & reminders outside open browser tabs.
 */
export function buildAppsScriptTemplate(config: SchoolBackupConfig): string {
  return `/**
 * EduLog Pro — Template Scheduler Backup (Zona Waktu: ${config.schedule.timezone})
 * Folder Pusat: ${SCHOOL_DRIVE_ROOT_FOLDER}
 *
 * Catatan Keamanan:
 * - Tempelkan di https://script.google.com menggunakan akun Google resmi sekolah.
 * - Jangan menuliskan password, API key, atau client secret langsung di kode;
 *   gunakan Project Settings → Script Properties bila menghubungkan API eksternal.
 */
function jalankanPengingatBackupEduLog() {
  var folderId = '${config.folderMap?.rootFolderId || 'ISI_ROOT_FOLDER_ID'}';
  var emailAdmin = '${config.driveAccountEmail || 'ISI_EMAIL_ADMIN_SEKOLAH'}';
  var folder = DriveApp.getFolderById(folderId);
  var nama = folder.getName();
  Logger.log('Folder terverifikasi: ' + nama + ' (' + Utilities.formatDate(new Date(), '${SCHOOL_BACKUP_TIMEZONE}', 'yyyy-MM-dd HH:mm') + ' WITA)');
  // Tambahkan webhook atau trigger ekspor terjadwal sesuai kebutuhan sekolah.
  if (emailAdmin && emailAdmin.indexOf('@') > 0) {
    MailApp.sendEmail({
      to: emailAdmin,
      subject: '[EduLog Pro] Pengingat Backup Sekolah — ' + nama,
      body: 'Pengingat jadwal backup otomatis (' + '${config.schedule.dailyTimeWita}' + ' WITA). Pastikan backup terbaru telah terverifikasi di menu Simpan Data.'
    });
  }
}
`;
}

export interface DataIntegrityReport {
  checkedAt: string;
  ok: boolean;
  issues: string[];
  stats: {
    totalClasses: number;
    totalStudents: number;
    totalTps: number;
    totalGrades: number;
    totalLessonPlans: number;
    orphanStudents: number;
    orphanGrades: number;
    orphanTpRefsInRpp: number;
    orphanTpRefsInGrades: number;
  };
}

export function runDataIntegrityCheck(snapshot: AppDataSnapshot): DataIntegrityReport {
  const classIds = new Set((snapshot.classes || []).map((c) => c.id));
  const studentIds = new Set((snapshot.students || []).map((s) => s.id));
  const tpIds = new Set((snapshot.learningObjectives || []).map((tp) => tp.id));
  const issues: string[] = [];

  const orphanStudents = (snapshot.students || []).filter((s) => !classIds.has(s.classId)).length;
  if (orphanStudents > 0) {
    issues.push(`${orphanStudents} siswa tidak memiliki kelas aktif yang cocok.`);
  }

  const orphanGrades = (snapshot.grades || []).filter(
    (g) => !studentIds.has(g.studentId) || !classIds.has(g.classId),
  ).length;
  if (orphanGrades > 0) {
    issues.push(`${orphanGrades} data nilai mengacu ke kelas/siswa yang tidak ditemukan.`);
  }

  let orphanTpRefsInGrades = 0;
  for (const g of snapshot.grades || []) {
    for (const tpId of Object.keys(g.tpScores || {})) {
      if (!tpIds.has(tpId)) orphanTpRefsInGrades += 1;
    }
  }
  if (orphanTpRefsInGrades > 0) {
    issues.push(`${orphanTpRefsInGrades} entri nilai merujuk ke ID TP yang tidak ada di daftar TP aktif.`);
  }

  let orphanTpRefsInRpp = 0;
  for (const rpp of snapshot.lessonPlans || []) {
    for (const tpId of rpp.tpIds || []) {
      if (!tpIds.has(tpId)) orphanTpRefsInRpp += 1;
    }
  }
  if (orphanTpRefsInRpp > 0) {
    issues.push(`${orphanTpRefsInRpp} tautan TP di RPP/RPM tidak ditemukan pada data TP aktif.`);
  }

  return {
    checkedAt: new Date().toISOString(),
    ok: issues.length === 0,
    issues,
    stats: {
      totalClasses: (snapshot.classes || []).length,
      totalStudents: (snapshot.students || []).length,
      totalTps: (snapshot.learningObjectives || []).length,
      totalGrades: (snapshot.grades || []).length,
      totalLessonPlans: (snapshot.lessonPlans || []).length,
      orphanStudents,
      orphanGrades,
      orphanTpRefsInRpp,
      orphanTpRefsInGrades,
    },
  };
}

// =====================================================================
// RPP / RPM MODULAR STORAGE ON SINGLE OFFICIAL SCHOOL GOOGLE DRIVE
// =====================================================================

const DRIVE_ID_SAFE_RE = /^[a-zA-Z0-9_-]{4,200}$/;
export const RPP_MODULAR_DRIVE_FOLDER = 'RPP_MODULAR';

export function getDriveFolderUrl(folderId?: string): string | undefined {
  const id = String(folderId || '').trim();
  if (!DRIVE_ID_SAFE_RE.test(id)) return undefined;
  return `https://drive.google.com/drive/folders/${encodeURIComponent(id)}`;
}

export function getDriveFileUrl(fileId?: string): string | undefined {
  const id = String(fileId || '').trim();
  if (!DRIVE_ID_SAFE_RE.test(id)) return undefined;
  return `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`;
}

export function buildRppDriveFileName(plan: Pick<LessonPlan, 'id' | 'subject' | 'title'>): string {
  const safeId = String(plan.id || 'rpp')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 80);
  return `rpp_${safeId}.json`;
}

async function verifyDriveFileExists(fileId?: string): Promise<boolean> {
  if (!fileId || !DRIVE_ID_SAFE_RE.test(fileId)) return false;
  try {
    const res = await driveFetch(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?fields=id,trashed,mimeType`,
    );
    if (!res.ok) return false;
    const data = (await res.json()) as { trashed?: boolean; mimeType?: string };
    return data.trashed !== true && data.mimeType !== FOLDER_MIME;
  } catch {
    return false;
  }
}

async function findFileByNameInFolder(fileName: string, folderId: string): Promise<string | null> {
  const safeName = escapeDriveQueryValue(fileName);
  const safeFolder = escapeDriveQueryValue(folderId);
  const q = `name = '${safeName}' and '${safeFolder}' in parents and mimeType != '${FOLDER_MIME}' and trashed = false`;
  const url = `${DRIVE_API_BASE}/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=5&supportsAllDrives=true`;
  const res = await driveFetch(url);
  if (!res.ok) return null;
  const data = (await res.json()) as { files?: Array<{ id: string; name: string }> };
  return data.files && data.files.length > 0 ? data.files[0].id : null;
}

async function updateJsonFileInDrive(params: {
  fileId: string;
  fileName: string;
  contentText: string;
}): Promise<{ id: string; name: string; size: number }> {
  const boundary = `edulog_patch_${Date.now().toString(36)}`;
  const metadata = {
    name: params.fileName,
    mimeType: 'application/json',
  };
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${params.contentText}\r\n` +
    `--${boundary}--`;

  const res = await driveFetch(
    `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(params.fileId)}?uploadType=multipart&fields=id,name,size`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    },
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gagal memperbarui file RPP di Google Drive (${res.status}): ${errText}`);
  }
  const data = (await res.json()) as { id: string; name: string; size?: string };
  return {
    id: data.id,
    name: data.name,
    size: Number(data.size || new TextEncoder().encode(params.contentText).byteLength),
  };
}

/**
 * Idempotently locates or creates `EDULOG_PRO_SMPN_3_GANGGA/03_ADMINISTRASI_GURU/RPP_MODULAR`.
 */
export async function ensureRppModularFolder(
  folderMap: DriveFolderMap,
  cachedRppFolderId?: string,
): Promise<{ folderId: string; folderUrl: string }> {
  if (cachedRppFolderId && (await verifyFolderExistsById(cachedRppFolderId))) {
    return {
      folderId: cachedRppFolderId,
      folderUrl: getDriveFolderUrl(cachedRppFolderId) || '',
    };
  }
  const adminParentId =
    folderMap.subfolders?.['03_ADMINISTRASI_GURU'] || folderMap.rootFolderId;
  if (!adminParentId) {
    throw new Error('Struktur folder Google Drive sekolah belum diinisialisasi.');
  }
  let folderId = await findFolderByName(RPP_MODULAR_DRIVE_FOLDER, adminParentId);
  if (!folderId) {
    folderId = await createFolder(RPP_MODULAR_DRIVE_FOLDER, adminParentId);
  }
  return {
    folderId,
    folderUrl: getDriveFolderUrl(folderId) || '',
  };
}

export interface SaveLessonPlanToDriveResult {
  driveFileId: string;
  driveFolderId: string;
  driveWebViewLink: string;
  driveSyncedAt: string;
  driveChecksumSha256: string;
  fileName: string;
}

/**
 * Saves one RPP Modular JSON document directly into the connected official school Google Drive.
 * Updates the existing file in-place when `plan.driveFileId` is valid (zero duplicate files).
 */
export async function saveLessonPlanToDrive(params: {
  plan: LessonPlan;
  folderMap: DriveFolderMap;
  rppFolderId?: string;
}): Promise<SaveLessonPlanToDriveResult> {
  const { folderId } = await ensureRppModularFolder(params.folderMap, params.rppFolderId);
  const fileName = buildRppDriveFileName(params.plan);
  const syncedAt = new Date().toISOString();

  // Strip sensitive fields before writing to Google Drive
  const payload = stripSensitiveFieldsDeep({
    ...params.plan,
    driveFolderId: folderId,
    driveSyncedAt: syncedAt,
    driveSyncStatus: 'synced' as const,
    storageMode: 'google_drive' as const,
  });
  const contentText = JSON.stringify(payload, null, 2);
  const checksum = await computeSha256Hex(contentText);

  let targetFileId: string | null = null;
  if (params.plan.driveFileId && (await verifyDriveFileExists(params.plan.driveFileId))) {
    targetFileId = params.plan.driveFileId;
  } else {
    targetFileId = await findFileByNameInFolder(fileName, folderId);
  }

  const uploaded = targetFileId
    ? await updateJsonFileInDrive({ fileId: targetFileId, fileName, contentText })
    : await uploadJsonFileToDrive({ fileName, folderId, contentText });

  return {
    driveFileId: uploaded.id,
    driveFolderId: folderId,
    driveWebViewLink: getDriveFileUrl(uploaded.id) || '',
    driveSyncedAt: syncedAt,
    driveChecksumSha256: checksum,
    fileName: uploaded.name,
  };
}

export async function loadLessonPlanFromDrive(driveFileId: string): Promise<LessonPlan> {
  if (!DRIVE_ID_SAFE_RE.test(String(driveFileId || '').trim())) {
    throw new Error('ID file Google Drive RPP tidak valid.');
  }
  const text = await downloadDriveFileText(driveFileId);
  const parsed = JSON.parse(text) as LessonPlan;
  if (!parsed || typeof parsed !== 'object' || !parsed.id) {
    throw new Error('Isi file RPP dari Google Drive tidak sesuai format EduLog Pro.');
  }
  return parsed;
}

export async function deleteLessonPlanFromDrive(driveFileId: string): Promise<void> {
  if (!DRIVE_ID_SAFE_RE.test(String(driveFileId || '').trim())) return;
  await deleteDriveFile(driveFileId);
}

/**
 * Mirrors all teachers' RPP Modular records into the single official school Google Drive folder.
 * Used by Admin when teachers saved drafts from devices without an active Drive session token.
 */
export async function syncAllLessonPlansToDrive(params: {
  plans: LessonPlan[];
  folderMap: DriveFolderMap;
  actor: UserProfile;
  schoolId: string;
  rppFolderId?: string;
  onProgress?: (msg: string) => void;
}): Promise<{
  syncedPlans: LessonPlan[];
  syncedCount: number;
  failedCount: number;
  rppFolderId: string;
  rppFolderUrl: string;
  errors: string[];
}> {
  params.onProgress?.('Memastikan folder 03_ADMINISTRASI_GURU/RPP_MODULAR tersedia...');
  const folderInfo = await ensureRppModularFolder(params.folderMap, params.rppFolderId);
  const syncedPlans: LessonPlan[] = [];
  const errors: string[] = [];
  let syncedCount = 0;
  let failedCount = 0;

  for (let i = 0; i < params.plans.length; i += 1) {
    const plan = params.plans[i];
    params.onProgress?.(
      `Menyinkronkan RPP (${i + 1}/${params.plans.length}): ${plan.title || plan.id}...`,
    );
    try {
      const res = await saveLessonPlanToDrive({
        plan,
        folderMap: params.folderMap,
        rppFolderId: folderInfo.folderId,
      });
      syncedPlans.push({
        ...plan,
        driveFileId: res.driveFileId,
        driveFolderId: res.driveFolderId,
        driveWebViewLink: res.driveWebViewLink,
        driveSyncedAt: res.driveSyncedAt,
        driveChecksumSha256: res.driveChecksumSha256,
        driveSyncStatus: 'synced',
        storageMode: 'google_drive',
      });
      syncedCount += 1;
    } catch (err) {
      failedCount += 1;
      errors.push(
        `${plan.title || plan.id}: ${err instanceof Error ? err.message : 'Gagal unggah ke Drive'}`,
      );
    }
  }

  await appendHybridActivityLog({
    id: createSafeId('hlog'),
    timestamp: new Date().toISOString(),
    userId: params.actor.uid,
    userName: params.actor.fullName,
    schoolId: params.schoolId,
    module: 'RPP Modular',
    entityId: folderInfo.folderId,
    operationType: 'sync_rpp_to_drive',
    storageTarget: 'google_drive',
    status: failedCount === 0 ? 'success' : 'error',
    message: `Sinkronisasi RPP ke Drive sekolah: ${syncedCount} berhasil, ${failedCount} gagal.`,
    errorDetail: errors.length > 0 ? errors.slice(0, 3).join(' | ') : undefined,
  });

  return {
    syncedPlans,
    syncedCount,
    failedCount,
    rppFolderId: folderInfo.folderId,
    rppFolderUrl: folderInfo.folderUrl,
    errors,
  };
}

