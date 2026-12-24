import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { AppDataSnapshot, UserProfile } from '../types/edulog';

interface ResetDataViewProps {
  user: UserProfile;
  mode: 'cloud' | 'demo';
  snapshot: AppDataSnapshot;
  onExecuteReset: () => Promise<{
    ok: boolean;
    deletedCount: number;
    message: string;
  }>;
}

export function ResetDataView({
  user,
  mode,
  snapshot,
  onExecuteReset,
}: ResetDataViewProps) {
  const [confirmText, setConfirmText] = useState('');
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<{
    ok: boolean;
    deletedCount: number;
    message: string;
  } | null>(null);

  const counts = useMemo(() => {
    const uid = user.uid;
    const items = [
      {
        label: 'Kelas Saya',
        count: snapshot.classes.filter((c) => c.ownerId === uid).length,
      },
      {
        label: 'Siswa di Kelas Saya',
        count: snapshot.students.filter((s) => s.ownerId === uid).length,
      },
      {
        label: 'Absensi Harian',
        count: snapshot.attendance.filter((a) => a.ownerId === uid).length,
      },
      {
        label: 'Nilai Siswa',
        count: snapshot.grades.filter((g) => g.ownerId === uid).length,
      },
      {
        label: 'Jurnal Mengajar',
        count: snapshot.journals.filter((j) => j.ownerId === uid).length,
      },
      {
        label: 'Materi Pembelajaran',
        count: (snapshot.learningMaterials || []).filter((m) => m.ownerId === uid).length,
      },
      {
        label: 'Tujuan Pembelajaran (TP)',
        count: snapshot.learningObjectives.filter((t) => t.ownerId === uid).length,
      },
      {
        label: 'Acara Kalender Pribadi',
        count: (snapshot.teacherCalendarEvents || []).filter((e) => e.ownerId === uid).length,
      },
      {
        label: 'Minggu Efektif',
        count: (snapshot.effectiveWeeks || []).filter((w) => w.ownerId === uid).length,
      },
      {
        label: 'Rencana Kurikulum (CP/ATP)',
        count: (snapshot.curriculumPlans || []).filter((p) => p.ownerId === uid).length,
      },
      {
        label: 'Pemetaan TP–ATP',
        count: (snapshot.tpAtpMappings || []).filter((m) => m.ownerId === uid).length,
      },
      {
        label: 'RPP / RPM Modular',
        count: (snapshot.lessonPlans || []).filter((l) => l.ownerId === uid).length,
      },
      {
        label: 'Jadwal Mengajar Pribadi',
        count: (snapshot.teachingSchedules || []).filter(
          (s) => s.ownerId === uid && !s.isOfficial,
        ).length,
      },
      {
        label: 'Template Dokumen Pribadi',
        count: (snapshot.documentTemplates || []).filter(
          (t) => t.ownerId === uid && !t.isOfficial,
        ).length,
      },
      {
        label: 'Arsip Administrasi Pribadi',
        count: (snapshot.adminArchives || []).filter((a) => a.ownerId === uid).length,
      },
    ];
    const total = items.reduce((sum, item) => sum + item.count, 0);
    return { items, total };
  }, [snapshot, user.uid]);

  const canReset = confirmText.trim().toUpperCase() === 'RESET' && !running;

  const handleReset = async () => {
    if (!canReset) return;
    setRunning(true);
    setResult(null);
    try {
      const res = await onExecuteReset();
      setResult(res);
      if (res.ok) {
        setConfirmText('');
      }
    } catch (err) {
      setResult({
        ok: false,
        deletedCount: 0,
        message:
          err instanceof Error
            ? err.message
            : 'Terjadi kesalahan saat mereset data.',
      });
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/60 rounded-2xl p-6 shadow-sm">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
            <RotateCcw className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Reset Data Guru
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Hapus seluruh data pembelajaran yang sudah diisi oleh akun{' '}
              <span className="font-semibold text-slate-900 dark:text-white">
                {user.fullName}
              </span>{' '}
              ({user.email}) agar ruang kerja kembali kosong seperti baru.
            </p>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Mode aktif: {mode === 'cloud' ? 'Cloud (Firebase Firestore + draf perangkat)' : 'Lokal / Demo (perangkat ini)'}
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-rose-50/70 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/50 rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-rose-700 dark:text-rose-300 font-bold text-sm">
            <Trash2 className="w-4 h-4" />
            Data yang akan dihapus ({counts.total} catatan)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {counts.items.map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between text-xs bg-white/80 dark:bg-slate-900/70 border border-rose-100 dark:border-rose-900/40 rounded-xl px-3 py-2"
              >
                <span className="text-slate-700 dark:text-slate-300 truncate pr-2">
                  {item.label}
                </span>
                <span className="font-bold text-rose-600 dark:text-rose-400 shrink-0">
                  {item.count}
                </span>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-rose-700/80 dark:text-rose-300/80">
            Termasuk draf lokal &amp; antrean sinkronisasi yang tersimpan di browser untuk akun Anda.
          </p>
        </div>

        <div className="bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/50 rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-bold text-sm">
            <ShieldCheck className="w-4 h-4" />
            Data yang tetap aman &amp; TIDAK dihapus
          </div>
          <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-300 list-disc list-inside">
            <li>Akun login, profil guru, dan hak akses Anda.</li>
            <li>Pengaturan global sekolah &amp; profil pengembang.</li>
            <li>Data milik guru atau akun lain di sekolah.</li>
            <li>Kalender pendidikan resmi &amp; jadwal resmi sekolah.</li>
            <li>Data master kelas &amp; siswa yang dikelola Admin.</li>
            <li>Riwayat audit keamanan (bersifat permanen).</li>
          </ul>
        </div>
      </div>

      {result && (
        <div
          className={`rounded-2xl border p-4 flex items-start gap-3 text-sm ${
            result.ok
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
          }`}
        >
          {result.ok ? (
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
          )}
          <div>
            <p className="font-semibold">
              {result.ok ? 'Reset Berhasil' : 'Reset Gagal / Belum Lengkap'}
            </p>
            <p className="text-xs mt-0.5">{result.message}</p>
          </div>
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
        <div className="flex items-start gap-2.5 text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 rounded-xl p-3.5 text-xs">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <p>
            Tindakan ini <strong>tidak dapat dibatalkan</strong>. Pastikan Admin sudah membuat cadangan Google Drive jika Anda masih membutuhkan arsip data sebelumnya.
          </p>
        </div>

        <div className="space-y-2">
          <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200">
            Ketik <span className="font-mono font-bold text-rose-600 dark:text-rose-400">RESET</span> untuk mengonfirmasi penghapusan seluruh data Anda:
          </label>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder="Ketik RESET di sini..."
              disabled={running}
              className="flex-1 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono uppercase tracking-wider text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500 disabled:opacity-60"
            />
            <button
              type="button"
              disabled={!canReset}
              onClick={handleReset}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold shadow-sm transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              {running ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Menghapus Data...
                </>
              ) : (
                <>
                  <Trash2 className="w-4 h-4" />
                  Reset Semua Data Saya
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
