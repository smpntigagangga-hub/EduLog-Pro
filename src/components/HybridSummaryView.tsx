import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Cloud,
  CloudOff,
  Database,
  Filter,
  HardDrive,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { getDriveTokenInfo } from '../lib/firebase';
import {
  fetchCloudBackupConfig,
  fetchCloudBackupRecords,
  fetchCloudSyncLogs,
} from '../services/dataAdapter';
import {
  getHybridStorageHealth,
  listHybridActivityLogs,
  listLocalBackupRecords,
  subscribeHybridDbChanges,
  type HybridStorageHealth,
} from '../services/localHybridDb';
import {
  formatWitaDateTime,
  type AppDataSnapshot,
  type BackupManifest,
  type HybridActivityLog,
  type SchoolBackupConfig,
  type UserProfile,
} from '../types/edulog';
import { resolveSchoolId } from '../utils/adminCalc';

interface HybridSummaryViewProps {
  user: UserProfile;
  mode: 'cloud' | 'demo';
  online: boolean;
  snapshot: AppDataSnapshot;
}

type DateFilter = 'today' | '7d' | 'month' | 'custom';

function countUniqueById(items: Array<{ id?: string; uid?: string }> | undefined): number {
  if (!Array.isArray(items)) return 0;
  const ids = new Set<string>();
  for (const item of items) {
    const key = item.id || item.uid;
    if (key) ids.add(String(key));
  }
  return ids.size;
}

export function HybridSummaryView({ user, mode, online, snapshot }: HybridSummaryViewProps) {
  const isAdmin = user.role === 'admin';
  const schoolId = resolveSchoolId(user);

  const [health, setHealth] = useState<HybridStorageHealth | null>(null);
  const [config, setConfig] = useState<SchoolBackupConfig | null>(null);
  const [backups, setBackups] = useState<BackupManifest[]>([]);
  const [logs, setLogs] = useState<HybridActivityLog[]>([]);
  const [loading, setLoading] = useState(false);

  const [dateFilter, setDateFilter] = useState<DateFilter>('7d');
  const [rangeStart, setRangeStart] = useState<string>('');
  const [rangeEnd, setRangeEnd] = useState<string>('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [h, localBk, localLogs] = await Promise.all([
        getHybridStorageHealth(schoolId),
        listLocalBackupRecords(schoolId),
        listHybridActivityLogs({
          schoolId,
          userId: isAdmin ? undefined : user.uid,
          limit: 300,
        }),
      ]);
      setHealth(h);

      if (mode === 'cloud') {
        const [cfg, cloudBk, cloudLogs] = await Promise.all([
          fetchCloudBackupConfig(schoolId),
          fetchCloudBackupRecords(schoolId, 60),
          fetchCloudSyncLogs(user, 200),
        ]);
        setConfig(cfg);

        const bkMap = new Map<string, BackupManifest>();
        for (const b of localBk) bkMap.set(b.backupId, b);
        for (const b of cloudBk) bkMap.set(b.backupId, b);
        setBackups(
          Array.from(bkMap.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        );

        const logMap = new Map<string, HybridActivityLog>();
        for (const l of localLogs) logMap.set(l.id, l);
        for (const l of cloudLogs) logMap.set(l.id, l);
        setLogs(
          Array.from(logMap.values()).sort((a, b) => b.timestamp.localeCompare(a.timestamp)),
        );
      } else {
        setBackups(localBk);
        setLogs(localLogs);
      }
    } finally {
      setLoading(false);
    }
  }, [isAdmin, mode, schoolId, user]);

  useEffect(() => {
    void loadAll();
    const unsub = subscribeHybridDbChanges(() => {
      void getHybridStorageHealth(schoolId).then(setHealth);
    });
    return unsub;
  }, [loadAll, schoolId]);

  const driveSession = getDriveTokenInfo();

  // Filter authorized data cleanly (Guru sees own records + shared school records; Admin sees all)
  const scoped = useMemo(() => {
    const owned = <T extends { ownerId?: string }>(arr: T[] | undefined): T[] => {
      const list = Array.isArray(arr) ? arr : [];
      if (isAdmin) return list;
      return list.filter((item) => item.ownerId === user.uid);
    };

    const users = isAdmin ? snapshot.users || [] : [user];
    const materials = owned(snapshot.learningMaterials);
    const cpPlans = owned(snapshot.curriculumPlans).filter((c) => c.planType === 'cp');
    const atpPlans = owned(snapshot.curriculumPlans).filter((c) => c.planType === 'atp');
    const tps = owned(snapshot.learningObjectives);
    const calendars = snapshot.schoolCalendars || [];
    const effectiveWeeks = owned(snapshot.effectiveWeeks);
    const lessonPlans = owned(snapshot.lessonPlans);
    const classes = owned(snapshot.classes);
    const grades = owned(snapshot.grades);
    const students = owned(snapshot.students);
    const docs = [
      ...owned(snapshot.documentTemplates),
      ...owned(snapshot.adminArchives),
      ...owned(snapshot.teachingSchedules),
    ];

    // Derived components inside LessonPlan (displayed separately, NOT double-counted in total!)
    const lkpdCount = lessonPlans.filter(
      (r) => r.rpmData?.lkpd && (r.rpmData.lkpd.title || r.rpmData.lkpd.tasks?.length),
    ).length;
    const rubricCount = lessonPlans.filter(
      (r) =>
        r.rpmData?.rubric &&
        ((r.rpmData.rubric.lkpdCriteria?.length || 0) > 0 ||
          (r.rpmData.rubric.presentationCriteria?.length || 0) > 0),
    ).length;

    const rapotStudentIds = new Set(grades.map((g) => g.studentId));
    const rapotReadyCount = students.filter((s) => rapotStudentIds.has(s.id)).length;

    // Distinct entity total (zero double counting of LKPD/Rubrik/Rapot!)
    const totalEntities =
      countUniqueById(users) +
      countUniqueById(materials) +
      countUniqueById(cpPlans) +
      countUniqueById(tps) +
      countUniqueById(atpPlans) +
      countUniqueById(calendars) +
      countUniqueById(effectiveWeeks) +
      countUniqueById(lessonPlans) +
      countUniqueById(classes) +
      countUniqueById(grades) +
      countUniqueById(docs);

    return {
      totalEntities,
      modules: [
        { label: 'Data Pengguna', count: countUniqueById(users), note: isAdmin ? 'Seluruh akun sekolah' : 'Profil aktif Anda', derived: false },
        { label: 'Materi', count: countUniqueById(materials), note: 'Entitas unik learningMaterials', derived: false },
        { label: 'CP dan Elemen', count: countUniqueById(cpPlans), note: 'Dokumen CP resmi', derived: false },
        { label: 'TP (LearningObjective)', count: countUniqueById(tps), note: 'Terhubung ke Nilai & RPP', derived: false },
        { label: 'ATP', count: countUniqueById(atpPlans), note: 'Alur Tujuan Pembelajaran', derived: false },
        { label: 'Kalender Pendidikan', count: countUniqueById(calendars), note: 'Kalender sekolah resmi', derived: false },
        { label: 'Minggu Efektif', count: countUniqueById(effectiveWeeks), note: 'Rencana pekan efektif', derived: false },
        { label: 'RPP/RPM', count: countUniqueById(lessonPlans), note: 'Dokumen modular utama', derived: false },
        { label: 'LKPD', count: lkpdCount, note: 'Bagian dari RPP/RPM (tidak dihitung ganda)', derived: true },
        { label: 'Rubrik', count: rubricCount, note: 'Bagian dari RPP/RPM (tidak dihitung ganda)', derived: true },
        { label: 'Gradebook', count: countUniqueById(classes), note: 'Buku nilai per kelas aktif', derived: false },
        { label: 'Nilai', count: countUniqueById(grades), note: 'Entri nilai unik siswa', derived: false },
        { label: 'Rapot', count: rapotReadyCount, note: 'Siswa dengan nilai siap rapor (turunan)', derived: true },
        { label: 'Dokumen', count: countUniqueById(docs), note: 'Template, arsip & jadwal', derived: false },
      ],
    };
  }, [isAdmin, snapshot, user]);

  const backupStats = useMemo(() => {
    const verified = backups.filter((b) => b.verificationStatus === 'verified').length;
    const failed = backups.filter((b) => b.verificationStatus === 'failed').length;
    return { verified, failed };
  }, [backups]);

  const filteredLogs = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const sevenDaysAgo = now.getTime() - 7 * 24 * 60 * 60 * 1000;
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

    return logs.filter((l) => {
      const ts = new Date(l.timestamp).getTime();
      if (Number.isNaN(ts)) return true;
      if (dateFilter === 'today') return ts >= startOfToday;
      if (dateFilter === '7d') return ts >= sevenDaysAgo;
      if (dateFilter === 'month') return ts >= startOfMonth;
      if (dateFilter === 'custom') {
        if (rangeStart && ts < new Date(`${rangeStart}T00:00:00`).getTime()) return false;
        if (rangeEnd && ts > new Date(`${rangeEnd}T23:59:59`).getTime()) return false;
      }
      return true;
    });
  }, [dateFilter, logs, rangeEnd, rangeStart]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-indigo-900 to-sky-900 p-5 sm:p-6 text-white shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold bg-white/15 px-2.5 py-1 rounded-full mb-2">
            <Activity className="w-3.5 h-3.5" />
            Data Aktual Layanan Penyimpanan
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold">
            Ringkasan Penyimpanan &amp; Aktivitas
          </h2>
          <p className="text-xs sm:text-sm text-white/85 mt-1">
            Statistik langsung dari Firebase Firestore, IndexedDB lokal, dan riwayat backup Google
            Drive sekolah ({isAdmin ? 'cakupan seluruh sekolah' : 'cakupan akun Anda'}).
          </p>
        </div>
        <button
          onClick={loadAll}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold cursor-pointer shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Segarkan Data
        </button>
      </div>

      {/* Service Connection Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Database className="w-5 h-5 text-indigo-500" />
            <div>
              <div className="font-bold text-slate-900 dark:text-white">Firebase</div>
              <div className="text-[11px] text-slate-500">
                Sinkron: {formatWitaDateTime(health?.lastSyncAt)}
              </div>
            </div>
          </div>
          <span className={`px-2 py-0.5 rounded-full font-bold ${mode === 'cloud' && online ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
            {mode === 'cloud' ? (online ? 'Online' : 'Offline') : 'Demo'}
          </span>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <HardDrive className="w-5 h-5 text-sky-500" />
            <div>
              <div className="font-bold text-slate-900 dark:text-white">IndexedDB</div>
              <div className="text-[11px] text-slate-500">
                {health?.draftCount ?? 0} draft · {health?.queuedCount ?? 0} antrean
              </div>
            </div>
          </div>
          <span className={`px-2 py-0.5 rounded-full font-bold ${health?.available ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
            {health?.available ? 'Aktif' : 'Nonaktif'}
          </span>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            {driveSession.connected ? (
              <Cloud className="w-5 h-5 text-emerald-500" />
            ) : (
              <CloudOff className="w-5 h-5 text-slate-400" />
            )}
            <div>
              <div className="font-bold text-slate-900 dark:text-white">Google Drive</div>
              <div className="text-[11px] text-slate-500">
                Backup: {formatWitaDateTime(config?.lastBackupAt || health?.lastBackupAt)}
              </div>
            </div>
          </div>
          <span className={`px-2 py-0.5 rounded-full font-bold ${driveSession.connected ? 'bg-emerald-100 text-emerald-700' : config?.driveConnected ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-600'}`}>
            {driveSession.connected ? 'Aktif' : config?.driveConnected ? 'Re-auth' : 'Belum'}
          </span>
        </div>
      </div>

      {/* Main KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-[11px] font-semibold text-slate-500">Total Entitas Unik</div>
          <div className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1">
            {scoped.totalEntities}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-[11px] font-semibold text-slate-500">Di Firebase</div>
          <div className="text-2xl font-extrabold text-indigo-600 dark:text-indigo-400 mt-1">
            {mode === 'cloud' ? scoped.totalEntities : 0}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-[11px] font-semibold text-slate-500">Menunggu Sinkron</div>
          <div className="text-2xl font-extrabold text-amber-600 mt-1">
            {health?.queuedCount ?? 0}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-[11px] font-semibold text-slate-500">Gagal / Konflik</div>
          <div className="text-2xl font-extrabold text-rose-600 mt-1">
            {(health?.failedCount ?? 0) + (health?.conflictCount ?? 0)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-[11px] font-semibold text-slate-500">Backup Berhasil</div>
          <div className="text-2xl font-extrabold text-emerald-600 mt-1">
            {backupStats.verified}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-[11px] font-semibold text-slate-500">Backup Gagal</div>
          <div className="text-2xl font-extrabold text-rose-500 mt-1">
            {backupStats.failed}
          </div>
        </div>
      </div>

      {/* Ringkasan per Modul */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-indigo-500" />
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Ringkasan Data per Modul (Tanpa Duplikasi)
          </h3>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3">
          {scoped.modules.map((m) => (
            <div
              key={m.label}
              className={`rounded-xl border p-3 ${
                m.derived
                  ? 'border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
              }`}
            >
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                {m.label}
              </div>
              <div className="text-xl font-extrabold text-slate-900 dark:text-white mt-0.5">
                {m.count}
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5 line-clamp-2">{m.note}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Riwayat Aktivitas dengan Filter */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Filter className="w-4 h-4 text-indigo-500" />
            Riwayat Aktivitas Penyimpanan ({filteredLogs.length})
          </h3>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {(
              [
                ['today', 'Hari ini'],
                ['7d', '7 hari terakhir'],
                ['month', 'Bulan ini'],
                ['custom', 'Rentang tanggal'],
              ] as Array<[DateFilter, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setDateFilter(key)}
                className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                  dateFilter === key
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {dateFilter === 'custom' && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="date"
              value={rangeStart}
              onChange={(e) => setRangeStart(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent"
            />
            <span>s.d.</span>
            <input
              type="date"
              value={rangeEnd}
              onChange={(e) => setRangeEnd(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent"
            />
          </div>
        )}

        {filteredLogs.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-6">
            Belum ada aktivitas penyimpanan pada rentang waktu yang dipilih.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 pr-3 font-semibold">Waktu (WITA)</th>
                  <th className="py-2 pr-3 font-semibold">Pengguna</th>
                  <th className="py-2 pr-3 font-semibold">Modul &amp; Aksi</th>
                  <th className="py-2 pr-3 font-semibold">Lokasi</th>
                  <th className="py-2 font-semibold">Hasil &amp; Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredLogs.slice(0, 100).map((log) => (
                  <tr key={log.id}>
                    <td className="py-2 pr-3 whitespace-nowrap text-slate-500">
                      {formatWitaDateTime(log.timestamp)}
                    </td>
                    <td className="py-2 pr-3 whitespace-nowrap font-semibold">
                      {log.userName}
                    </td>
                    <td className="py-2 pr-3">
                      <div className="font-semibold text-slate-900 dark:text-white">{log.module}</div>
                      <div className="text-[11px] text-slate-400">{log.operationType}</div>
                    </td>
                    <td className="py-2 pr-3 uppercase text-[11px] font-semibold text-slate-500">
                      {log.storageTarget}
                    </td>
                    <td className="py-2">
                      <div className="flex items-start gap-1.5">
                        {log.status === 'success' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                        ) : log.status === 'error' ? (
                          <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                        ) : log.status === 'conflict' ? (
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                        ) : (
                          <Clock className="w-3.5 h-3.5 text-sky-500 shrink-0 mt-0.5" />
                        )}
                        <div>
                          <div>{log.message}</div>
                          {log.errorDetail && (
                            <div className="text-[11px] text-rose-600 dark:text-rose-400">
                              {log.errorDetail}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
