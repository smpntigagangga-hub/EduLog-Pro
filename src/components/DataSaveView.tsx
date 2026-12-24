import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  CloudOff,
  Database,
  Download,
  ExternalLink,
  FileText,
  FolderCheck,
  FolderPlus,
  HardDrive,
  Loader2,
  Pin,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  Unplug,
  Upload,
  XCircle,
} from 'lucide-react';
import { getDriveTokenInfo } from '../lib/firebase';
import {
  buildAppsScriptTemplate,
  checkSchoolDriveConnection,
  computeRetentionCandidates,
  connectSchoolDriveAccount,
  deleteDriveFile,
  disconnectSchoolDriveAccount,
  downloadArchiveJsonFile,
  downloadDriveFileText,
  ensureRppModularFolder,
  getDriveFolderUrl,
  initializeSchoolDriveFolders,
  parseAndSimulateRestore,
  runDataIntegrityCheck,
  runGoogleDriveBackup,
  syncAllLessonPlansToDrive,
  type ArchivePayload,
  type DataIntegrityReport,
} from '../services/googleDriveBackup';
import {
  appendHybridActivityLog,
  deleteLocalBackupRecord,
  getHybridStorageHealth,
  listLocalBackupRecords,
  listSyncQueueItems,
  saveLocalBackupRecord,
  subscribeHybridDbChanges,
  type HybridStorageHealth,
} from '../services/localHybridDb';
import {
  flushHybridSyncQueue,
  resolveConflictKeepServer,
  retrySingleQueueItem,
} from '../services/syncEngine';
import {
  appendCloudSyncLog,
  deleteCloudBackupRecord,
  fetchCloudBackupConfig,
  fetchCloudBackupRecords,
  saveCloudBackupConfig,
  saveCloudBackupRecord,
} from '../services/dataAdapter';
import {
  createSafeId,
  DEFAULT_BACKUP_SCHEDULE,
  formatWitaDateTime,
  HYBRID_BACKUP_MODULES,
  SCHOOL_BACKUP_TIMEZONE,
  SCHOOL_DRIVE_ROOT_FOLDER,
  SCHOOL_DRIVE_SUBFOLDERS,
  type AppDataSnapshot,
  type BackupManifest,
  type HybridBackupType,
  type HybridModuleKey,
  type LessonPlan,
  type RestoreSimulationResult,
  type SchoolBackupConfig,
  type SyncQueueItem,
  type UserProfile,
} from '../types/edulog';
import { formatFileSize } from '../utils/calendarFileDb';
import { resolveSchoolId } from '../utils/adminCalc';
import { ConfirmModal } from './Toast';

interface DataSaveViewProps {
  user: UserProfile;
  mode: 'cloud' | 'demo';
  online: boolean;
  snapshot: AppDataSnapshot;
  onExecuteRestore: (
    archive: ArchivePayload,
    selectedModules: HybridModuleKey[],
    overwriteConflicts: boolean,
  ) => Promise<{ ok: boolean; restoredCount: number; message: string }>;
  onBackupConfigChanged?: (cfg: SchoolBackupConfig) => void;
  onSyncRppMetadata?: (syncedPlans: LessonPlan[]) => Promise<void>;
  notify: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
}

const WEEKDAY_LABELS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

export function DataSaveView({
  user,
  mode,
  online,
  snapshot,
  onExecuteRestore,
  onBackupConfigChanged,
  onSyncRppMetadata,
  notify,
}: DataSaveViewProps) {
  const isAdmin = user.role === 'admin';
  const schoolId = resolveSchoolId(user);
  const schoolName = user.schoolName || 'SMPN 3 Gangga';

  const [config, setConfig] = useState<SchoolBackupConfig>(() => ({
    id: schoolId,
    schoolId,
    schoolName,
    driveConnected: false,
    schedule: { ...DEFAULT_BACKUP_SCHEDULE },
    updatedAt: new Date().toISOString(),
    updatedByUid: user.uid,
  }));
  const [driveSession, setDriveSession] = useState(() => getDriveTokenInfo());
  const [health, setHealth] = useState<HybridStorageHealth | null>(null);
  const [queueItems, setQueueItems] = useState<SyncQueueItem[]>([]);
  const [backups, setBackups] = useState<BackupManifest[]>([]);
  const [integrityReport, setIntegrityReport] = useState<DataIntegrityReport | null>(null);

  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [backupType, setBackupType] = useState<HybridBackupType>('manual');
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [restoreArchive, setRestoreArchive] = useState<ArchivePayload | null>(null);
  const [restoreSim, setRestoreSim] = useState<RestoreSimulationResult | null>(null);
  const [restoreModules, setRestoreModules] = useState<HybridModuleKey[]>([]);
  const [overwriteConflicts, setOverwriteConflicts] = useState(false);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  const [confirmDialog, setConfirmDialog] = useState<{
    open: boolean;
    title: string;
    description: string;
    danger?: boolean;
    onConfirm: () => void;
  }>({ open: false, title: '', description: '', onConfirm: () => {} });

  const refreshLocalState = useCallback(async () => {
    const [h, q, localBk] = await Promise.all([
      getHybridStorageHealth(schoolId),
      listSyncQueueItems(schoolId),
      listLocalBackupRecords(schoolId),
    ]);
    setHealth(h);
    setQueueItems(q);
    setDriveSession(getDriveTokenInfo());

    if (mode === 'cloud') {
      const cloudBk = await fetchCloudBackupRecords(schoolId, 60);
      const merged = new Map<string, BackupManifest>();
      for (const b of localBk) merged.set(b.backupId, b);
      for (const b of cloudBk) merged.set(b.backupId, b);
      setBackups(Array.from(merged.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    } else {
      setBackups(localBk);
    }
  }, [mode, schoolId]);

  const loadConfig = useCallback(async () => {
    if (mode === 'cloud') {
      const remote = await fetchCloudBackupConfig(schoolId);
      if (remote) {
        const normalized: SchoolBackupConfig = {
          ...remote,
          schedule: { ...DEFAULT_BACKUP_SCHEDULE, ...(remote.schedule || {}) },
        };
        setConfig(normalized);
        onBackupConfigChanged?.(normalized);
      }
    }
  }, [mode, onBackupConfigChanged, schoolId]);

  useEffect(() => {
    void loadConfig();
    void refreshLocalState();
    const unsub = subscribeHybridDbChanges(() => {
      void getHybridStorageHealth(schoolId).then(setHealth);
      void listSyncQueueItems(schoolId).then(setQueueItems);
    });
    return unsub;
  }, [loadConfig, refreshLocalState, schoolId]);

  const persistConfig = async (next: SchoolBackupConfig) => {
    const clean: SchoolBackupConfig = {
      ...next,
      id: schoolId,
      schoolId,
      schoolName,
      updatedAt: new Date().toISOString(),
      updatedByUid: user.uid,
    };
    setConfig(clean);
    onBackupConfigChanged?.(clean);
    if (mode === 'cloud' && isAdmin) {
      await saveCloudBackupConfig(clean);
    }
  };

  const rppDriveStats = useMemo(() => {
    const plans = snapshot.lessonPlans || [];
    const synced = plans.filter((p) => p.driveSyncStatus === 'synced' && Boolean(p.driveFileId)).length;
    const error = plans.filter((p) => p.driveSyncStatus === 'error').length;
    const pending = Math.max(0, plans.length - synced - error);
    return { total: plans.length, synced, pending, error };
  }, [snapshot.lessonPlans]);

  // ======================== GOOGLE DRIVE ACTIONS ========================

  const handleConnectDrive = async () => {
    if (!isAdmin) return;
    setBusyLabel('Menghubungkan ke 1 akun Google Drive resmi sekolah (akun login tetap)...');
    try {
      const res = await connectSchoolDriveAccount();
      setDriveSession(getDriveTokenInfo());
      const folders = await initializeSchoolDriveFolders(config.folderMap);
      const rppFolder = await ensureRppModularFolder(folders, config.rppFolderId);
      const nextCfg: SchoolBackupConfig = {
        ...config,
        driveConnected: true,
        driveAccountEmail: res.email || config.driveAccountEmail,
        driveConnectedAt: res.connectedAt,
        driveConnectedByUid: user.uid,
        driveConnectedByName: user.fullName,
        folderMap: folders,
        rppFolderId: rppFolder.folderId,
        rppFolderUrl: rppFolder.folderUrl,
      };
      await persistConfig(nextCfg);
      const logEntry = {
        id: createSafeId('hlog'),
        timestamp: new Date().toISOString(),
        userId: user.uid,
        userName: user.fullName,
        schoolId,
        module: 'Google Drive Sekolah',
        operationType: 'connect_drive',
        storageTarget: 'google_drive' as const,
        status: 'success' as const,
        message: `Akun Google Drive (${res.email || 'resmi sekolah'}) terhubung tanpa mengganti akun login. Folder ${SCHOOL_DRIVE_ROOT_FOLDER} & RPP_MODULAR siap digunakan.`,
      };
      await appendHybridActivityLog(logEntry);
      if (mode === 'cloud') void appendCloudSyncLog(logEntry);
      notify(
        'success',
        `Google Drive (${res.email || 'resmi sekolah'}) terhubung! Akun login Anda (${user.email}) tetap aktif.`,
      );
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? err.message : 'Gagal menghubungkan akun Google Drive sekolah.',
      );
    } finally {
      setBusyLabel(null);
    }
  };

  const handleCheckConnection = async () => {
    setBusyLabel('Memeriksa koneksi Google Drive...');
    try {
      const res = await checkSchoolDriveConnection();
      setDriveSession(getDriveTokenInfo());
      if (res.ok) {
        notify('success', res.message);
      } else {
        notify('warning', res.message);
      }
    } finally {
      setBusyLabel(null);
    }
  };

  const handleInitFolders = async () => {
    if (!isAdmin) return;
    setBusyLabel('Memverifikasi & membuat folder pusat sekolah serta RPP_MODULAR...');
    try {
      const folders = await initializeSchoolDriveFolders(config.folderMap);
      const rppFolder = await ensureRppModularFolder(folders, config.rppFolderId);
      await persistConfig({
        ...config,
        folderMap: folders,
        rppFolderId: rppFolder.folderId,
        rppFolderUrl: rppFolder.folderUrl,
      });
      notify(
        'success',
        `Folder ${SCHOOL_DRIVE_ROOT_FOLDER}, 10 subfolder, dan 03_ADMINISTRASI_GURU/RPP_MODULAR terverifikasi.`,
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal memeriksa folder Drive.');
    } finally {
      setBusyLabel(null);
    }
  };

  const handleSyncRppToDrive = async () => {
    if (!isAdmin) return;
    const tokenInfo = getDriveTokenInfo();
    if (!tokenInfo.connected) {
      notify(
        'warning',
        'Aktifkan koneksi Google Drive resmi sekolah terlebih dahulu sebelum menyinkronkan RPP guru.',
      );
      return;
    }
    const plans = snapshot.lessonPlans || [];
    if (plans.length === 0) {
      notify('info', 'Belum ada dokumen RPP/RPM yang perlu disinkronkan.');
      return;
    }
    setBusyLabel('Menyinkronkan seluruh RPP/RPM guru ke Google Drive sekolah...');
    try {
      const folders = config.folderMap?.rootFolderId
        ? config.folderMap
        : await initializeSchoolDriveFolders(config.folderMap);
      const result = await syncAllLessonPlansToDrive({
        plans,
        folderMap: folders,
        actor: user,
        schoolId,
        rppFolderId: config.rppFolderId,
        onProgress: (msg) => setBusyLabel(msg),
      });
      await persistConfig({
        ...config,
        folderMap: folders,
        rppFolderId: result.rppFolderId,
        rppFolderUrl: result.rppFolderUrl,
        lastSyncAt: new Date().toISOString(),
      });
      if (result.syncedPlans.length > 0 && onSyncRppMetadata) {
        await onSyncRppMetadata(result.syncedPlans);
      }
      await refreshLocalState();
      if (result.failedCount > 0) {
        notify(
          'warning',
          `Sinkronisasi RPP selesai: ${result.syncedCount} berhasil, ${result.failedCount} gagal.`,
        );
      } else {
        notify(
          'success',
          `${result.syncedCount} dokumen RPP/RPM berhasil disimpan ke Google Drive sekolah (03_ADMINISTRASI_GURU/RPP_MODULAR).`,
        );
      }
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? err.message : 'Gagal menyinkronkan RPP ke Google Drive sekolah.',
      );
    } finally {
      setBusyLabel(null);
    }
  };

  const handleDisconnectDrive = () => {
    if (!isAdmin) return;
    setConfirmDialog({
      open: true,
      title: 'Putuskan Koneksi Google Drive?',
      description:
        'Sesi akses Google Drive akan dibersihkan dari browser ini dan status koneksi dinonaktifkan. File backup yang sudah tersimpan di Google Drive sekolah tidak akan dihapus.',
      danger: true,
      onConfirm: async () => {
        setConfirmDialog((s) => ({ ...s, open: false }));
        disconnectSchoolDriveAccount();
        setDriveSession(getDriveTokenInfo());
        await persistConfig({ ...config, driveConnected: false });
        await appendHybridActivityLog({
          id: createSafeId('hlog'),
          timestamp: new Date().toISOString(),
          userId: user.uid,
          userName: user.fullName,
          schoolId,
          module: 'Google Drive Sekolah',
          operationType: 'disconnect_drive',
          storageTarget: 'google_drive',
          status: 'warning',
          message: 'Koneksi Google Drive sekolah diputuskan oleh Admin.',
        });
        notify('info', 'Koneksi Google Drive telah diputuskan dengan aman.');
      },
    });
  };

  // ======================== SYNC & BACKUP ACTIONS ========================

  const handleSyncNow = async () => {
    if (mode !== 'cloud') {
      notify('info', 'Mode demo aktif — data tersimpan lokal di perangkat ini.');
      return;
    }
    if (!online) {
      notify('warning', 'Anda sedang offline. Antrean akan dikirim otomatis saat koneksi pulih.');
      return;
    }
    setBusyLabel('Menyinkronkan antrean perubahan ke Firebase...');
    try {
      const res = await flushHybridSyncQueue({
        schoolId,
        userId: user.uid,
        userName: user.fullName,
        includeDueFailures: true,
        manualTrigger: true,
      });
      await refreshLocalState();
      if (res.processed === 0) {
        notify('info', 'Tidak ada antrean perubahan tertunda saat ini.');
      } else if (res.conflicts > 0 || res.failed > 0) {
        notify(
          'warning',
          `Sinkronisasi selesai: ${res.synced} berhasil, ${res.conflicts} konflik, ${res.failed} gagal.`,
        );
      } else {
        notify('success', `${res.synced} perubahan berhasil disinkronkan ke Firebase.`);
      }
    } finally {
      setBusyLabel(null);
    }
  };

  const handleBackupNow = async () => {
    if (!isAdmin) {
      notify('warning', 'Hanya Admin yang dapat menjalankan backup penuh sekolah ke Google Drive.');
      return;
    }
    const tokenInfo = getDriveTokenInfo();
    if (!tokenInfo.connected) {
      notify(
        'warning',
        'Sesi Google Drive belum aktif. Hubungkan Google Drive terlebih dahulu atau gunakan tombol Unduh Arsip.',
      );
      return;
    }
    setBusyLabel('Membuat snapshot konsisten & mengunggah ke Google Drive...');
    try {
      const folders = config.folderMap?.rootFolderId
        ? config.folderMap
        : await initializeSchoolDriveFolders(config.folderMap);

      const manifest = await runGoogleDriveBackup({
        snapshot,
        schoolId,
        schoolName,
        actor: user,
        backupType,
        modules: config.schedule.selectedModules,
        folderMap: folders,
        onProgress: (msg) => setBusyLabel(msg),
      });

      if (mode === 'cloud') {
        await saveCloudBackupRecord(manifest);
        await persistConfig({
          ...config,
          folderMap: folders,
          lastBackupAt: manifest.verifiedAt || manifest.createdAt,
          lastBackupStatus: manifest.verificationStatus,
          lastBackupId: manifest.backupId,
        });
      }

      // Check safe retention policy ONLY AFTER new backup succeeded & verified
      const candidates = computeRetentionCandidates({
        backups: [...backups, manifest],
        config,
        latestVerifiedBackupId: manifest.backupId,
      });
      if (candidates.length > 0) {
        notify(
          'info',
          `Backup terverifikasi! Ada ${candidates.length} backup lama melewati batas retensi yang dapat dibersihkan dari daftar.`,
        );
      } else {
        notify(
          'success',
          `Backup ${backupType} (${manifest.totalDocuments} dokumen) berhasil diunggah & terverifikasi SHA-256!`,
        );
      }
      await refreshLocalState();
    } catch (err) {
      await refreshLocalState();
      notify(
        'error',
        err instanceof Error
          ? err.message
          : 'Backup ke Google Drive gagal. Data di Firebase tetap aman.',
      );
    } finally {
      setBusyLabel(null);
    }
  };

  const handleDownloadArchive = async () => {
    setBusyLabel('Menyiapkan file arsip JSON terverifikasi...');
    try {
      const manifest = await downloadArchiveJsonFile({
        snapshot,
        schoolId,
        schoolName,
        actor: user,
        modules: isAdmin
          ? config.schedule.selectedModules
          : config.schedule.selectedModules.filter(
              (m) => !HYBRID_BACKUP_MODULES.find((x) => x.key === m)?.adminOnly,
            ),
      });
      await refreshLocalState();
      notify(
        'success',
        `Arsip JSON (${manifest.totalDocuments} dokumen) diunduh. SHA-256: ${manifest.checksumSha256.slice(0, 12)}…`,
      );
    } finally {
      setBusyLabel(null);
    }
  };

  const handleDownloadAppsScript = () => {
    const code = buildAppsScriptTemplate(config);
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `EduLog_Pro_Scheduler_${schoolId}.gs`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify('success', 'Template skrip pengingat backup Apps Script berhasil diunduh.');
  };

  const handleIntegrityCheck = () => {
    const report = runDataIntegrityCheck(snapshot);
    setIntegrityReport(report);
    if (report.ok) {
      notify('success', 'Pemeriksaan integritas selesai: seluruh relasi TP, Nilai, dan RPP utuh.');
    } else {
      notify('warning', `Ditemukan ${report.issues.length} catatan integritas yang perlu ditinjau.`);
    }
  };

  const handleTogglePin = async (b: BackupManifest) => {
    if (!isAdmin) return;
    const updated: BackupManifest = { ...b, pinned: !b.pinned };
    await saveLocalBackupRecord(updated);
    if (mode === 'cloud') {
      await saveCloudBackupRecord(updated);
    }
    await refreshLocalState();
    notify('info', updated.pinned ? 'Backup dipertahankan secara permanen.' : 'Pin backup dilepas.');
  };

  const handleDeleteBackup = (b: BackupManifest) => {
    if (!isAdmin) return;
    if (b.pinned) {
      notify('warning', 'Lepas pin terlebih dahulu sebelum menghapus backup penting ini.');
      return;
    }
    setConfirmDialog({
      open: true,
      title: `Hapus Backup ${b.backupType}?`,
      description: `Backup "${b.driveFileName || b.backupId}" (${b.totalDocuments} dokumen) akan dihapus dari daftar${b.driveFileId ? ' dan Google Drive' : ''}.`,
      danger: true,
      onConfirm: async () => {
        setConfirmDialog((s) => ({ ...s, open: false }));
        setBusyLabel('Menghapus backup...');
        try {
          if (b.driveFileId && getDriveTokenInfo().connected) {
            await deleteDriveFile(b.driveFileId);
          }
          if (b.manifestFileId && getDriveTokenInfo().connected) {
            await deleteDriveFile(b.manifestFileId);
          }
          await deleteLocalBackupRecord(b.backupId);
          if (mode === 'cloud') {
            await deleteCloudBackupRecord(b.backupId);
          }
          const logEntry = {
            id: createSafeId('hlog'),
            timestamp: new Date().toISOString(),
            userId: user.uid,
            userName: user.fullName,
            schoolId,
            module: 'Backup Sekolah',
            entityId: b.backupId,
            operationType: 'delete_backup',
            storageTarget: (b.storageLocation === 'google_drive' ? 'google_drive' : 'indexeddb') as 'google_drive' | 'indexeddb',
            status: 'warning' as const,
            message: `Backup ${b.backupId} dihapus oleh Admin.`,
          };
          await appendHybridActivityLog(logEntry);
          if (mode === 'cloud') void appendCloudSyncLog(logEntry);
          await refreshLocalState();
          notify('info', 'Catatan backup dihapus.');
        } catch (err) {
          notify('error', err instanceof Error ? err.message : 'Gagal menghapus backup.');
        } finally {
          setBusyLabel(null);
        }
      },
    });
  };

  // ======================== RESTORE FLOW ========================

  const simulateFromRawText = async (rawJsonText: string) => {
    setBusyLabel('Memvalidasi manifest, checksum SHA-256, dan simulasi perubahan...');
    try {
      const { simulation, archive } = await parseAndSimulateRestore({
        rawJsonText,
        currentSnapshot: snapshot,
        currentSchoolId: schoolId,
      });
      setRestoreSim(simulation);
      setRestoreArchive(archive);
      setRestoreModules(simulation.manifest.modules || []);
      setRestoreOpen(true);
    } finally {
      setBusyLabel(null);
    }
  };

  const handleUploadRestoreFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.json')) {
      notify('error', 'Unggah file arsip berformat .json hasil ekspor EduLog Pro.');
      return;
    }
    const text = await file.text();
    await simulateFromRawText(text);
  };

  const handleInspectDriveBackup = async (b: BackupManifest) => {
    if (!b.driveFileId) {
      notify('warning', 'File backup ini tidak memiliki ID Drive. Unggah arsip JSON secara manual.');
      return;
    }
    if (!getDriveTokenInfo().connected) {
      notify('warning', 'Hubungkan Google Drive terlebih dahulu untuk membaca arsip ini.');
      return;
    }
    setBusyLabel('Mengunduh & memverifikasi arsip dari Google Drive...');
    try {
      const text = await downloadDriveFileText(b.driveFileId);
      await simulateFromRawText(text);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal membaca backup dari Drive.');
    } finally {
      setBusyLabel(null);
    }
  };

  const handleConfirmRestore = () => {
    if (!isAdmin || !restoreArchive || !restoreSim?.valid) return;
    if (restoreModules.length === 0) {
      notify('warning', 'Pilih minimal satu modul untuk dipulihkan.');
      return;
    }
    setConfirmDialog({
      open: true,
      title: 'Konfirmasi Pemulihan Data Sekolah?',
      description: `Aplikasi akan membuat cadangan pengaman kondisi saat ini terlebih dahulu, lalu memulihkan ${restoreModules.length} modul dari backup "${restoreSim.manifest.backupId}" (${restoreSim.totalToAdd} tambah, ${restoreSim.totalToUpdate} perbarui${overwriteConflicts ? `, ${restoreSim.totalConflicts} konflik ditimpa` : ', konflik dilewati'}).`,
      danger: true,
      onConfirm: async () => {
        setConfirmDialog((s) => ({ ...s, open: false }));
        setBusyLabel('Membuat cadangan pengaman & memulihkan data bertahap...');
        try {
          const result = await onExecuteRestore(restoreArchive, restoreModules, overwriteConflicts);
          if (result.ok) {
            notify('success', result.message);
            setRestoreOpen(false);
            setRestoreSim(null);
            setRestoreArchive(null);
          } else {
            notify('error', result.message);
          }
          await refreshLocalState();
        } finally {
          setBusyLabel(null);
        }
      },
    });
  };

  // ======================== QUEUE / CONFLICT ACTIONS ========================

  const handleRetryQueueItem = async (item: SyncQueueItem, forceOverwrite = false) => {
    setBusyLabel(forceOverwrite ? 'Menyimpan versi lokal ke Firebase...' : 'Mencoba ulang sinkronisasi...');
    try {
      const res = await retrySingleQueueItem(item.operationId, user.fullName, forceOverwrite);
      await refreshLocalState();
      if (res === 'synced') notify('success', `${item.module} berhasil disinkronkan.`);
      else if (res === 'conflict') notify('warning', 'Konflik versi masih ada pada server.');
      else notify('error', 'Sinkronisasi belum berhasil — periksa pesan kesalahan.');
    } finally {
      setBusyLabel(null);
    }
  };

  const handleKeepServer = async (item: SyncQueueItem) => {
    await resolveConflictKeepServer(item.operationId, user.fullName);
    await refreshLocalState();
    notify('info', `Konflik ${item.module} diselesaikan dengan menggunakan versi server.`);
  };

  const activeQueue = useMemo(
    () =>
      queueItems.filter(
        (q) =>
          q.syncStatus === 'queued' ||
          q.syncStatus === 'local_only' ||
          q.syncStatus === 'sending' ||
          q.syncStatus === 'failed' ||
          q.syncStatus === 'conflict',
      ),
    [queueItems],
  );

  const toggleScheduleModule = (modKey: HybridModuleKey) => {
    if (!isAdmin) return;
    const exists = config.schedule.selectedModules.includes(modKey);
    const nextModules = exists
      ? config.schedule.selectedModules.filter((k) => k !== modKey)
      : [...config.schedule.selectedModules, modKey];
    void persistConfig({
      ...config,
      schedule: { ...config.schedule, selectedModules: nextModules },
    });
  };

  return (
    <div className="space-y-6">
      {/* Header banner */}
      <div className="rounded-2xl bg-gradient-to-r from-indigo-600 via-sky-600 to-emerald-600 p-5 sm:p-6 text-white shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold bg-white/15 px-2.5 py-1 rounded-full mb-2">
              <ShieldCheck className="w-3.5 h-3.5" />
              Penyimpanan Hybrid · Firebase + Google Drive + IndexedDB
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-extrabold">
              Simpan Data &amp; Backup Sekolah
            </h2>
            <p className="text-xs sm:text-sm text-white/90 mt-1 max-w-2xl">
              Firebase menyimpan data operasional aktif, IndexedDB menjaga draft &amp; antrean
              offline di perangkat, dan Google Drive resmi sekolah menjadi pusat arsip terverifikasi
              ({SCHOOL_BACKUP_TIMEZONE}).
            </p>
          </div>
          {busyLabel && (
            <div className="flex items-center gap-2 bg-slate-950/30 border border-white/25 rounded-xl px-3.5 py-2.5 text-xs font-semibold shrink-0">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>{busyLabel}</span>
            </div>
          )}
        </div>
      </div>

      {/* B. STATUS PENYIMPANAN */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <Database className="w-4 h-4 text-indigo-500" />
              Firebase Firestore
            </span>
            <span
              className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                mode === 'cloud' && online
                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
              }`}
            >
              {mode === 'cloud' ? (online ? 'Terhubung' : 'Offline') : 'Mode Demo'}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Sinkron terakhir: <strong className="text-slate-700 dark:text-slate-200">{formatWitaDateTime(health?.lastSyncAt)}</strong>
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Database operasional utama seluruh kelas, TP, nilai, rapor, &amp; RPP/RPM.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <HardDrive className="w-4 h-4 text-sky-500" />
              IndexedDB Lokal
            </span>
            <span
              className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                health?.available
                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
              }`}
            >
              {health?.available ? 'Aktif' : 'Tidak Tersedia'}
            </span>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
            <span>Draft: <strong>{health?.draftCount ?? 0}</strong></span>
            <span>Antrean: <strong>{health?.queuedCount ?? 0}</strong></span>
            <span>Konflik: <strong className={health?.conflictCount ? 'text-amber-600' : ''}>{health?.conflictCount ?? 0}</strong></span>
            <span>Gagal: <strong className={health?.failedCount ? 'text-rose-600' : ''}>{health?.failedCount ?? 0}</strong></span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {health?.usageBytes !== undefined
              ? `Pemakaian browser: ${formatFileSize(health.usageBytes)}`
              : 'Menyimpan draft & antrean sementara (bukan satu-satunya backup permanen).'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              {driveSession.connected ? (
                <Cloud className="w-4 h-4 text-emerald-500" />
              ) : (
                <CloudOff className="w-4 h-4 text-slate-400" />
              )}
              Google Drive Sekolah
            </span>
            <span
              className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                driveSession.connected
                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : config.driveConnected
                    ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {driveSession.connected
                ? 'Sesi Aktif'
                : config.driveConnected
                  ? 'Perlu Hubung Ulang'
                  : 'Belum Terhubung'}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Backup terakhir:{' '}
            <strong className="text-slate-700 dark:text-slate-200">
              {formatWitaDateTime(config.lastBackupAt || health?.lastBackupAt)}
            </strong>
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
            Akun: <strong>{driveSession.email || config.driveAccountEmail || '-'}</strong>
          </p>
        </div>
      </div>

      {/* A. KONEKSI GOOGLE DRIVE */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              A. Koneksi Google Drive Resmi Sekolah
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              1 akun Google Drive resmi sekolah untuk seluruh guru · Folder pusat:{' '}
              <strong>{SCHOOL_DRIVE_ROOT_FOLDER}</strong> · Izin minimum <code>drive.file</code>.
              Menghubungkan Drive <strong>tidak mengganti akun login Anda</strong> (
              <code>{user.email}</code>), dan token hanya disimpan di memori sesi.
            </p>
          </div>
          {isAdmin ? (
            <div className="flex flex-wrap gap-2">
              <button
                onClick={handleConnectDrive}
                disabled={Boolean(busyLabel)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
              >
                <Cloud className="w-3.5 h-3.5" />
                {driveSession.connected
                  ? 'Ganti / Segarkan Sesi Drive'
                  : config.driveConnected
                    ? 'Hubungkan Ulang (1 Klik)'
                    : 'Hubungkan Google Drive'}
              </button>
              <button
                onClick={handleCheckConnection}
                disabled={Boolean(busyLabel)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Periksa Koneksi
              </button>
              {driveSession.connected && (
                <>
                  <button
                    onClick={handleInitFolders}
                    disabled={Boolean(busyLabel)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-xs font-semibold cursor-pointer"
                  >
                    <FolderPlus className="w-3.5 h-3.5" />
                    Inisialisasi Folder
                  </button>
                  <button
                    onClick={handleDisconnectDrive}
                    disabled={Boolean(busyLabel)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-semibold cursor-pointer"
                  >
                    <Unplug className="w-3.5 h-3.5" />
                    Putuskan Koneksi
                  </button>
                </>
              )}
            </div>
          ) : (
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-3 py-1.5 rounded-xl">
              Dikelola oleh Administrator Sekolah
            </span>
          )}
        </div>

        {/* Clear explanation when registered Drive awaits 1-click session reconnect after reload/logout */}
        {config.driveConnected && !driveSession.connected && (
          <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/30 p-3.5 text-xs text-amber-900 dark:text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="space-y-0.5">
              <p className="font-bold">
                Akun Google Drive sekolah tetap terdaftar ({config.driveAccountEmail || 'resmi sekolah'})
              </p>
              <p className="text-[11px] text-amber-800/90 dark:text-amber-300/90">
                Demi keamanan, token izin Google Drive tidak disimpan di browser sehingga otomatis berakhir saat halaman dimuat ulang atau Anda keluar. Data aplikasi &amp; struktur folder tetap aman — klik <strong>Hubungkan Ulang (1 Klik)</strong> saat perlu mengunggah backup atau menyinkronkan RPP tertunda.
              </p>
            </div>
            {isAdmin && (
              <button
                onClick={handleConnectDrive}
                disabled={Boolean(busyLabel)}
                className="shrink-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
              >
                <Cloud className="w-3.5 h-3.5" />
                Hubungkan Ulang
              </button>
            )}
          </div>
        )}

        {/* RPP Modular Archive Sync Block */}
        <div className="rounded-xl border border-indigo-200/70 dark:border-indigo-900/60 bg-indigo-50/50 dark:bg-indigo-950/20 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-800 dark:text-indigo-300">
              <FileText className="w-4 h-4" />
              Arsip RPP Modular di Drive Sekolah (03_ADMINISTRASI_GURU / RPP_MODULAR)
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              Total: <strong>{rppDriveStats.total}</strong> · Tersimpan di Drive:{' '}
              <strong className="text-emerald-700 dark:text-emerald-400">{rppDriveStats.synced}</strong> ·{' '}
              Antre Drive Sekolah:{' '}
              <strong className={rppDriveStats.pending > 0 ? 'text-amber-700 dark:text-amber-400' : ''}>
                {rppDriveStats.pending}
              </strong>
              {rppDriveStats.error > 0 && (
                <>
                  {' '}
                  · Gagal:{' '}
                  <strong className="text-rose-600 dark:text-rose-400">{rppDriveStats.error}</strong>
                </>
              )}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Saat guru menyimpan RPP dari perangkat lain tanpa sesi Drive aktif, draf tersimpan aman di antrean dan dapat dicerminkan ke 1 Drive sekolah ini dengan satu klik.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {(config.rppFolderUrl || getDriveFolderUrl(config.rppFolderId)) && (
              <a
                href={config.rppFolderUrl || getDriveFolderUrl(config.rppFolderId)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 text-xs font-semibold hover:bg-indigo-50"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Buka Folder RPP
              </a>
            )}
            <button
              onClick={handleSyncRppToDrive}
              disabled={Boolean(busyLabel) || !isAdmin || !driveSession.connected}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
            >
              <Cloud className="w-3.5 h-3.5" />
              Sinkronkan RPP Guru ke Drive Sekolah
            </button>
          </div>
        </div>

        {/* Folder status grid */}
        {config.folderMap?.rootFolderId && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                <FolderCheck className="w-4 h-4" />
                Struktur Folder Terverifikasi (ID Pusat: <code>{config.folderMap.rootFolderId}</code>)
              </div>
              {getDriveFolderUrl(config.folderMap.rootFolderId) && (
                <a
                  href={getDriveFolderUrl(config.folderMap.rootFolderId)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  <ExternalLink className="w-3 h-3" />
                  Buka Folder Pusat
                </a>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {SCHOOL_DRIVE_SUBFOLDERS.map((name) => {
                const fid = config.folderMap?.subfolders?.[name];
                return (
                  <div
                    key={name}
                    title={fid ? `Folder ID: ${fid}` : 'Belum dibuat'}
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium truncate ${
                      fid
                        ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 text-slate-500'
                    }`}
                  >
                    {name}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* C. TINDAKAN MANUAL */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              C. Tindakan Manual
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Setiap backup diverifikasi ulang dengan checksum SHA-256 sebelum ditandai berhasil.
            </p>
          </div>
          {isAdmin && (
            <select
              value={backupType}
              onChange={(e) => setBackupType(e.target.value as HybridBackupType)}
              aria-label="Jenis backup"
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
            >
              <option value="manual">Backup Manual (06_BACKUP_HARIAN)</option>
              <option value="daily">Backup Harian (06_BACKUP_HARIAN)</option>
              <option value="weekly">Backup Mingguan (07_BACKUP_MINGGUAN)</option>
              <option value="monthly">Backup Bulanan (08_BACKUP_BULANAN)</option>
            </select>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <button
            onClick={handleSyncNow}
            disabled={Boolean(busyLabel)}
            className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            Sinkronkan Sekarang
          </button>
          <button
            onClick={handleBackupNow}
            disabled={Boolean(busyLabel) || !isAdmin}
            className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
          >
            <Save className="w-4 h-4" />
            Backup Sekarang
          </button>
          <button
            onClick={handleIntegrityCheck}
            disabled={Boolean(busyLabel)}
            className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" />
            Periksa Integritas Data
          </button>
          <button
            onClick={handleDownloadArchive}
            disabled={Boolean(busyLabel)}
            className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-900 dark:bg-slate-700 dark:hover:bg-slate-600 disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Unduh Arsip JSON
          </button>
          <button
            onClick={() => restoreInputRef.current?.click()}
            disabled={Boolean(busyLabel) || !isAdmin}
            className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            Pulihkan Backup
          </button>
          <input
            ref={restoreInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={handleUploadRestoreFile}
          />
        </div>

        {/* Integrity Report */}
        {integrityReport && (
          <div
            className={`rounded-xl border p-4 text-xs space-y-2 ${
              integrityReport.ok
                ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                : 'border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
            }`}
          >
            <div className="flex items-center justify-between font-bold">
              <span className="inline-flex items-center gap-1.5">
                {integrityReport.ok ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                )}
                Hasil Pemeriksaan Integritas ({formatWitaDateTime(integrityReport.checkedAt)})
              </span>
              <button
                onClick={() => setIntegrityReport(null)}
                className="underline cursor-pointer"
              >
                Tutup
              </button>
            </div>
            <div className="flex flex-wrap gap-4">
              <span>Kelas: <strong>{integrityReport.stats.totalClasses}</strong></span>
              <span>Siswa: <strong>{integrityReport.stats.totalStudents}</strong></span>
              <span>TP: <strong>{integrityReport.stats.totalTps}</strong></span>
              <span>Nilai: <strong>{integrityReport.stats.totalGrades}</strong></span>
              <span>RPP/RPM: <strong>{integrityReport.stats.totalLessonPlans}</strong></span>
            </div>
            {integrityReport.issues.length > 0 ? (
              <ul className="list-disc pl-5 space-y-0.5">
                {integrityReport.issues.map((msg) => (
                  <li key={msg}>{msg}</li>
                ))}
              </ul>
            ) : (
              <p>Seluruh relasi Kelas, Siswa, TP, Nilai, dan RPP/RPM konsisten.</p>
            )}
          </div>
        )}
      </section>

      {/* ANTREAN SINKRONISASI & RESOLUSI KONFLIK */}
      {activeQueue.length > 0 && (
        <section className="rounded-2xl border border-amber-200 dark:border-amber-900 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-500" />
            Antrean Sinkronisasi &amp; Konflik ({activeQueue.length})
          </h3>
          <div className="space-y-2">
            {activeQueue.map((item) => (
              <div
                key={item.operationId}
                className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <span>{item.module}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        item.syncStatus === 'conflict'
                          ? 'bg-amber-100 text-amber-700'
                          : item.syncStatus === 'failed'
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-sky-100 text-sky-700'
                      }`}
                    >
                      {item.syncStatus === 'local_only'
                        ? 'Tersimpan lokal'
                        : item.syncStatus === 'queued'
                          ? 'Menunggu sinkronisasi'
                          : item.syncStatus === 'sending'
                            ? 'Terkirim'
                            : item.syncStatus === 'conflict'
                              ? 'Konflik'
                              : 'Gagal'}
                    </span>
                  </div>
                  <p className="text-slate-500 dark:text-slate-400">
                    ID: <code>{item.entityId}</code> · Percobaan: {item.retryCount} · Diperbarui:{' '}
                    {formatWitaDateTime(item.updatedAt)}
                  </p>
                  {item.lastError && (
                    <p className="text-rose-600 dark:text-rose-400">{item.lastError}</p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  {item.syncStatus === 'conflict' ? (
                    <>
                      <button
                        onClick={() => handleRetryQueueItem(item, true)}
                        className="px-3 py-1.5 rounded-lg bg-amber-600 text-white font-semibold cursor-pointer"
                      >
                        Pakai Versi Lokal
                      </button>
                      <button
                        onClick={() => handleKeepServer(item)}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer"
                      >
                        Ambil Versi Server
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={() => handleRetryQueueItem(item, false)}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold cursor-pointer"
                    >
                      Coba Lagi
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* DAFTAR RIWAYAT BACKUP */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Daftar Riwayat Backup ({backups.length})
          </h3>
          <button
            onClick={refreshLocalState}
            className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Muat Ulang
          </button>
        </div>

        {backups.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
            Belum ada catatan backup. Tekan <strong>Backup Sekarang</strong> atau{' '}
            <strong>Unduh Arsip JSON</strong> untuk membuat backup terverifikasi pertama.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2 pr-3 font-semibold">Waktu (WITA)</th>
                  <th className="py-2 pr-3 font-semibold">Jenis &amp; Lokasi</th>
                  <th className="py-2 pr-3 font-semibold">Data</th>
                  <th className="py-2 pr-3 font-semibold">Status Integritas</th>
                  <th className="py-2 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {backups.map((b) => (
                  <tr key={b.backupId}>
                    <td className="py-2.5 pr-3 whitespace-nowrap">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {formatWitaDateTime(b.createdAt)}
                      </div>
                      <div className="text-[11px] text-slate-500">{b.createdByName}</div>
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="font-semibold uppercase text-[11px]">{b.backupType}</div>
                      <div className="text-[11px] text-slate-500">{b.storageLocation}</div>
                    </td>
                    <td className="py-2.5 pr-3 whitespace-nowrap">
                      <div>{b.totalDocuments} dok · {formatFileSize(b.fileSizeBytes)}</div>
                      <div className="text-[10px] font-mono text-slate-400">
                        SHA-256: {b.checksumSha256.slice(0, 10)}…
                      </div>
                    </td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                          b.verificationStatus === 'verified'
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : b.verificationStatus === 'failed'
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                              : 'bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                        }`}
                      >
                        {b.verificationStatus === 'verified' ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : (
                          <XCircle className="w-3 h-3" />
                        )}
                        {b.verificationStatus === 'verified' ? 'Terverifikasi' : b.verificationStatus}
                      </span>
                    </td>
                    <td className="py-2.5 text-right whitespace-nowrap">
                      {isAdmin && (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            onClick={() => handleTogglePin(b)}
                            title={b.pinned ? 'Lepas pin permanen' : 'Pertahankan permanen'}
                            className={`p-1.5 rounded-lg border cursor-pointer ${
                              b.pinned
                                ? 'border-indigo-400 bg-indigo-50 text-indigo-600'
                                : 'border-slate-200 dark:border-slate-700 text-slate-500'
                            }`}
                          >
                            <Pin className="w-3.5 h-3.5" />
                          </button>
                          {b.driveFileId && (
                            <button
                              onClick={() => handleInspectDriveBackup(b)}
                              title="Simulasi & Pulihkan"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 font-semibold cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              Pulihkan
                            </button>
                          )}
                          <button
                            onClick={() => handleDeleteBackup(b)}
                            title="Hapus catatan backup"
                            className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* D. PENGATURAN JADWAL, RETENSI & MODUL */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              D. Pengaturan Jadwal, Retensi &amp; Modul ({SCHOOL_BACKUP_TIMEZONE})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Catatan jujur: Backup terjadwal otomatis saat browser tertutup memerlukan scheduler
              eksternal (seperti Google Apps Script Trigger atau Cloud Scheduler).
            </p>
          </div>
          {isAdmin && (
            <button
              onClick={handleDownloadAppsScript}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Unduh Template Scheduler (.gs)
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2">
            <label className="flex items-center gap-2 font-bold">
              <input
                type="checkbox"
                disabled={!isAdmin}
                checked={config.schedule.dailyEnabled}
                onChange={(e) =>
                  void persistConfig({
                    ...config,
                    schedule: { ...config.schedule, dailyEnabled: e.target.checked },
                  })
                }
              />
              Backup Harian
            </label>
            <div className="flex items-center justify-between">
              <span>Jam (WITA)</span>
              <input
                type="time"
                disabled={!isAdmin}
                value={config.schedule.dailyTimeWita}
                onChange={(e) =>
                  void persistConfig({
                    ...config,
                    schedule: { ...config.schedule, dailyTimeWita: e.target.value },
                  })
                }
                className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent"
              />
            </div>
            <div className="flex items-center justify-between">
              <span>Retensi (hari)</span>
              <input
                type="number"
                min={1}
                max={365}
                disabled={!isAdmin}
                value={config.schedule.retentionDailyDays}
                onChange={(e) =>
                  void persistConfig({
                    ...config,
                    schedule: {
                      ...config.schedule,
                      retentionDailyDays: Math.max(1, Number(e.target.value) || 14),
                    },
                  })
                }
                className="w-20 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent text-right"
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2">
            <label className="flex items-center gap-2 font-bold">
              <input
                type="checkbox"
                disabled={!isAdmin}
                checked={config.schedule.weeklyEnabled}
                onChange={(e) =>
                  void persistConfig({
                    ...config,
                    schedule: { ...config.schedule, weeklyEnabled: e.target.checked },
                  })
                }
              />
              Backup Mingguan
            </label>
            <div className="flex items-center justify-between">
              <span>Hari</span>
              <select
                disabled={!isAdmin}
                value={config.schedule.weeklyDay}
                onChange={(e) =>
                  void persistConfig({
                    ...config,
                    schedule: { ...config.schedule, weeklyDay: Number(e.target.value) },
                  })
                }
                className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent"
              >
                {WEEKDAY_LABELS.map((lbl, idx) => (
                  <option key={lbl} value={idx}>{lbl}</option>
                ))}
              </select>
            </div>
            <div className="flex items-center justify-between">
              <span>Retensi (minggu)</span>
              <input
                type="number"
                min={1}
                max={104}
                disabled={!isAdmin}
                value={config.schedule.retentionWeeklyWeeks}
                onChange={(e) =>
                  void persistConfig({
                    ...config,
                    schedule: {
                      ...config.schedule,
                      retentionWeeklyWeeks: Math.max(1, Number(e.target.value) || 8),
                    },
                  })
                }
                className="w-20 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent text-right"
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2">
            <label className="flex items-center gap-2 font-bold">
              <input
                type="checkbox"
                disabled={!isAdmin}
                checked={config.schedule.monthlyEnabled}
                onChange={(e) =>
                  void persistConfig({
                    ...config,
                    schedule: { ...config.schedule, monthlyEnabled: e.target.checked },
                  })
                }
              />
              Backup Bulanan
            </label>
            <div className="flex items-center justify-between">
              <span>Tanggal</span>
              <input
                type="number"
                min={1}
                max={28}
                disabled={!isAdmin}
                value={config.schedule.monthlyDay}
                onChange={(e) =>
                  void persistConfig({
                    ...config,
                    schedule: {
                      ...config.schedule,
                      monthlyDay: Math.min(28, Math.max(1, Number(e.target.value) || 28)),
                    },
                  })
                }
                className="w-20 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent text-right"
              />
            </div>
            <div className="flex items-center justify-between">
              <span>Retensi (bulan)</span>
              <input
                type="number"
                min={1}
                max={60}
                disabled={!isAdmin}
                value={config.schedule.retentionMonthlyMonths}
                onChange={(e) =>
                  void persistConfig({
                    ...config,
                    schedule: {
                      ...config.schedule,
                      retentionMonthlyMonths: Math.max(1, Number(e.target.value) || 12),
                    },
                  })
                }
                className="w-20 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent text-right"
              />
            </div>
          </div>
        </div>

        {/* Selected modules */}
        <div className="pt-2 space-y-2">
          <div className="text-xs font-bold text-slate-700 dark:text-slate-300">
            Modul yang Dicadangkan ({config.schedule.selectedModules.length}/{HYBRID_BACKUP_MODULES.length})
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 text-xs">
            {HYBRID_BACKUP_MODULES.map((m) => (
              <label
                key={m.key}
                className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 px-2.5 py-1.5 cursor-pointer"
              >
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={config.schedule.selectedModules.includes(m.key)}
                  onChange={() => toggleScheduleModule(m.key)}
                />
                <span className="truncate">{m.label}</span>
              </label>
            ))}
          </div>
        </div>
      </section>

      {/* RESTORE SIMULATION MODAL */}
      {restoreOpen && restoreSim && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-2xl w-full max-h-[88vh] flex flex-col shadow-xl">
            <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base text-slate-900 dark:text-white">
                  Simulasi Pemulihan Backup
                </h3>
                <p className="text-xs text-slate-500">
                  Backup: <code>{restoreSim.manifest.backupId}</code> ·{' '}
                  {formatWitaDateTime(restoreSim.manifest.createdAt)}
                </p>
              </div>
              <button
                onClick={() => setRestoreOpen(false)}
                className="text-xs font-semibold text-slate-500 cursor-pointer"
              >
                Tutup
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="flex flex-wrap gap-2">
                <span className={`px-2.5 py-1 rounded-full font-bold ${restoreSim.checksumMatched ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                  SHA-256: {restoreSim.checksumMatched ? 'Cocok' : 'Tidak Cocok'}
                </span>
                <span className={`px-2.5 py-1 rounded-full font-bold ${restoreSim.schoolIdMatched ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                  Sekolah: {restoreSim.schoolIdMatched ? 'Sesuai' : 'Berbeda (Diblokir)'}
                </span>
                <span className={`px-2.5 py-1 rounded-full font-bold ${restoreSim.schemaCompatible ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                  Skema: {restoreSim.manifest.schemaVersion || '-'}
                </span>
              </div>

              {restoreSim.errors.length > 0 && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 dark:bg-rose-950/30 p-3 text-rose-700 dark:text-rose-300 space-y-1">
                  {restoreSim.errors.map((e) => <div key={e}>• {e}</div>)}
                </div>
              )}
              {restoreSim.warnings.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 dark:bg-amber-950/30 p-3 text-amber-800 dark:text-amber-300 space-y-1">
                  {restoreSim.warnings.map((w) => <div key={w}>• {w}</div>)}
                </div>
              )}

              <div className="space-y-1.5">
                <div className="font-bold">Pilih modul yang akan dipulihkan:</div>
                <div className="max-h-56 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
                  {restoreSim.diffs.map((d) => (
                    <label
                      key={d.module}
                      className="flex items-center justify-between px-3 py-2 cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={restoreModules.includes(d.module)}
                          onChange={(e) =>
                            setRestoreModules((prev) =>
                              e.target.checked
                                ? [...prev, d.module]
                                : prev.filter((k) => k !== d.module),
                            )
                          }
                        />
                        <strong>{d.label}</strong>
                      </span>
                      <span className="text-[11px] text-slate-500">
                        +{d.toAdd} tambah · ~{d.toUpdate} ubah · {d.conflicts} konflik
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={overwriteConflicts}
                  onChange={(e) => setOverwriteConflicts(e.target.checked)}
                />
                Timpa dokumen yang lebih baru di server saat terjadi konflik
              </label>
            </div>

            <div className="p-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
              <button
                onClick={() => setRestoreOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                onClick={handleConfirmRestore}
                disabled={!restoreSim.valid || restoreModules.length === 0 || Boolean(busyLabel)}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                Cadangkan &amp; Pulihkan Data
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={confirmDialog.open}
        title={confirmDialog.title}
        description={confirmDialog.description}
        danger={confirmDialog.danger}
        onCancel={() => setConfirmDialog((s) => ({ ...s, open: false }))}
        onConfirm={confirmDialog.onConfirm}
      />
    </div>
  );
}
