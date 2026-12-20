import { useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  CartesianGrid,
} from 'recharts';
import {
  Users,
  ClipboardCheck,
  GraduationCap,
  BookOpenText,
  AlertTriangle,
  Megaphone,
  ArrowRight,
  Printer,
} from 'lucide-react';
import { DeveloperCard } from './DeveloperCard';
import {
  buildScoreDistribution,
  calculateAttendanceSummary,
  calculateStudentGradeSummary,
} from '../utils/calculations';
import {
  formatDateIndo,
  type AttendanceSheet,
  type GlobalSettings,
  type LearningObjective,
  type NavTab,
  type SchoolClass,
  type Student,
  type StudentGrade,
  type TeachingJournal,
  type UserProfile,
} from '../types/edulog';

interface DashboardViewProps {
  user: UserProfile;
  settings: GlobalSettings;
  activeClass: SchoolClass | null;
  students: Student[];
  tps: LearningObjective[];
  attendanceSheets: AttendanceSheet[];
  grades: StudentGrade[];
  journals: TeachingJournal[];
  onNavigate: (tab: NavTab) => void;
  onEditDeveloper?: () => void;
  onOpenPrint: () => void;
  onSeedDemo?: () => void;
  seeding?: boolean;
}

export function DashboardView({
  user,
  settings,
  activeClass,
  students,
  tps,
  attendanceSheets,
  grades,
  journals,
  onNavigate,
  onEditDeveloper,
  onOpenPrint,
  onSeedDemo,
  seeding,
}: DashboardViewProps) {
  const analytics = useMemo(() => {
    if (!activeClass) {
      return {
        avgScore: 0,
        masteryCount: 0,
        totalStudents: 0,
        avgAttendance: 100,
        distribution: [],
        masteryPie: [],
        warnings: [] as Array<{ student: Student; reason: string; score: number | null; attendance: number }>,
      };
    }

    const gradeMap = new Map(grades.map((g) => [g.studentId, g]));
    const summaries = students.map((s) =>
      calculateStudentGradeSummary(activeClass, s, tps, gradeMap.get(s.id)),
    );
    const validScores = summaries.map((s) => s.finalScore).filter((v): v is number => v !== null);
    const avgScore =
      validScores.length > 0
        ? Math.round((validScores.reduce((a, b) => a + b, 0) / validScores.length) * 10) / 10
        : 0;
    const masteryCount = summaries.filter((s) => s.isComplete).length;
    const notCompleteCount = validScores.length - masteryCount;

    const attSummaries = students.map((s) => calculateAttendanceSummary(s.id, attendanceSheets));
    const avgAttendance =
      attSummaries.length > 0
        ? Math.round((attSummaries.reduce((a, b) => a + b.percentage, 0) / attSummaries.length) * 10) /
          10
        : 100;

    const warnings = students
      .map((s, idx) => {
        const gs = summaries[idx];
        const att = attSummaries[idx];
        const reasons: string[] = [];
        if (gs.finalScore !== null && gs.finalScore < activeClass.kktp) {
          reasons.push(`Nilai di bawah KKTP (${gs.finalScore} < ${activeClass.kktp})`);
        }
        if (att.totalDays > 0 && att.percentage < 85) {
          reasons.push(`Kehadiran rendah (${att.percentage}%)`);
        }
        if (reasons.length === 0) return null;
        return { student: s, reason: reasons.join(' · '), score: gs.finalScore, attendance: att.percentage };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    return {
      avgScore,
      masteryCount,
      totalStudents: students.length,
      avgAttendance,
      distribution: buildScoreDistribution(summaries.map((s) => s.finalScore)),
      masteryPie: [
        { name: 'Tuntas', value: masteryCount, color: '#059669' },
        { name: 'Perlu Bimbingan', value: Math.max(0, notCompleteCount), color: '#D97706' },
      ],
      warnings,
    };
  }, [activeClass, students, tps, attendanceSheets, grades]);

  const recentJournals = useMemo(
    () => [...journals].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3),
    [journals],
  );

  if (!activeClass) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center space-y-4">
        <div className="mx-auto w-14 h-14 rounded-2xl bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
          <GraduationCap className="w-7 h-7" />
        </div>
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Selamat Datang, {user.fullName}
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
            Belum ada data kelas di akun Anda. Tambahkan kelas pertama Anda atau muat paket data
            contoh untuk langsung mengeksplorasi seluruh fitur.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            onClick={() => onNavigate('classes')}
            className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            Buat Kelas Pertama
          </button>
          {onSeedDemo && (
            <button
              onClick={onSeedDemo}
              disabled={seeding}
              className="px-5 py-2.5 rounded-xl border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
            >
              {seeding ? 'Memuat Data Contoh...' : 'Muat Data Contoh (10 Siswa, 3 TP)'}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Announcement Banner */}
      {settings.announcement && (
        <div className="flex items-start gap-3 p-4 rounded-2xl bg-gradient-to-r from-amber-50 via-orange-50/90 to-rose-50/60 dark:from-amber-950/45 dark:via-orange-950/30 dark:to-rose-950/20 border border-amber-200/90 dark:border-amber-800/60">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 text-white flex items-center justify-center shrink-0 mt-0.5">
            <Megaphone className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold text-amber-800 dark:text-amber-300">
              Pengumuman Sekolah
            </div>
            <p className="text-sm text-amber-950/85 dark:text-amber-100/90 leading-snug mt-0.5">
              {settings.announcement}
            </p>
          </div>
        </div>
      )}

      {/* Colorful Welcome & Quick Action Hero Banner */}
      <div className="rounded-2xl p-5 sm:p-6 bg-gradient-to-r from-indigo-600 via-violet-600 to-sky-600 text-white shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-medium text-indigo-100">
            Kelas {activeClass.name} · {activeClass.subject} · Semester {activeClass.semester}{' '}
            {activeClass.academicYear}
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-white mt-0.5 tracking-tight">
            Halo, {user.fullName.split(',')[0]}
          </h2>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            onClick={() => onNavigate('attendance')}
            className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white text-xs sm:text-sm font-bold shadow-sm transition-colors cursor-pointer"
          >
            Input Absensi
          </button>
          <button
            onClick={() => onNavigate('journals')}
            className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs sm:text-sm font-bold shadow-sm transition-colors cursor-pointer"
          >
            Tulis Jurnal
          </button>
          <button
            onClick={onOpenPrint}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/30 text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Pratinjau F4
          </button>
        </div>
      </div>

      {/* Colorful KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: 'Total Siswa Aktif',
            value: `${analytics.totalStudents}`,
            sub: `KKTP Kelas: ${activeClass.kktp}`,
            icon: Users,
            cardClass:
              'bg-gradient-to-br from-indigo-50 via-white to-violet-50/80 dark:from-indigo-950/55 dark:via-slate-900 dark:to-violet-950/30 border-indigo-200/80 dark:border-indigo-800/60',
            iconBg: 'bg-gradient-to-br from-indigo-500 to-violet-600 text-white',
            valueColor: 'text-indigo-950 dark:text-indigo-100',
          },
          {
            label: 'Rata-Rata Kehadiran',
            value: `${analytics.avgAttendance}%`,
            sub: `${attendanceSheets.length} hari tercatat`,
            icon: ClipboardCheck,
            cardClass:
              'bg-gradient-to-br from-emerald-50 via-white to-teal-50/80 dark:from-emerald-950/55 dark:via-slate-900 dark:to-teal-950/30 border-emerald-200/80 dark:border-emerald-800/60',
            iconBg: 'bg-gradient-to-br from-emerald-500 to-teal-600 text-white',
            valueColor: 'text-emerald-950 dark:text-emerald-100',
          },
          {
            label: 'Rata-Rata Nilai Akhir',
            value: `${analytics.avgScore}`,
            sub: `${analytics.masteryCount}/${analytics.totalStudents} siswa tuntas`,
            icon: GraduationCap,
            cardClass:
              'bg-gradient-to-br from-sky-50 via-white to-cyan-50/80 dark:from-sky-950/55 dark:via-slate-900 dark:to-cyan-950/30 border-sky-200/80 dark:border-sky-800/60',
            iconBg: 'bg-gradient-to-br from-sky-500 to-cyan-600 text-white',
            valueColor: 'text-sky-950 dark:text-sky-100',
          },
          {
            label: 'Jurnal Mengajar',
            value: `${journals.length}`,
            sub: `${tps.length} Tujuan Pembelajaran`,
            icon: BookOpenText,
            cardClass:
              'bg-gradient-to-br from-amber-50 via-white to-orange-50/80 dark:from-amber-950/55 dark:via-slate-900 dark:to-orange-950/30 border-amber-200/80 dark:border-amber-800/60',
            iconBg: 'bg-gradient-to-br from-amber-500 to-orange-500 text-white',
            valueColor: 'text-amber-950 dark:text-amber-100',
          },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className={`border rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3 transition-transform hover:-translate-y-0.5 ${kpi.cardClass}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {kpi.label}
                </span>
                <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 shadow-sm ${kpi.iconBg}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <div>
                <div className={`font-display text-2xl sm:text-3xl font-extrabold tabular-nums ${kpi.valueColor}`}>
                  {kpi.value}
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 tabular-nums">
                  {kpi.sub}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Distribusi Nilai Akhir Siswa
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Berdasarkan bobot Formatif {activeClass.weights.formativeWeight}% / Sumatif{' '}
                {activeClass.weights.summativeWeight}%
                {activeClass.weights.useStsSas
                  ? ` + STS ${activeClass.weights.stsWeight}% & SAS ${activeClass.weights.sasWeight}%`
                  : ''}
              </p>
            </div>
            <button
              onClick={() => onNavigate('grades')}
              className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              Buka Buku Nilai <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.distribution} margin={{ top: 8, right: 12, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
                <XAxis dataKey="range" tick={{ fontSize: 12, fill: '#64748b' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748b' }} />
                <Tooltip
                  cursor={{ fill: 'rgba(79,70,229,0.08)' }}
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid rgba(148,163,184,0.3)',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" name="Jumlah Siswa" radius={[8, 8, 0, 0]}>
                  {analytics.distribution.map((entry) => (
                    <Cell key={entry.range} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Ketuntasan KKTP ({activeClass.kktp})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Proporsi siswa tuntas dan perlu bimbingan.
            </p>
          </div>
          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={analytics.masteryPie}
                  cx="50%"
                  cy="50%"
                  innerRadius={52}
                  outerRadius={76}
                  paddingAngle={4}
                  dataKey="value"
                >
                  {analytics.masteryPie.map((slice) => (
                    <Cell key={slice.name} fill={slice.color} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
            {analytics.masteryPie.map((slice) => (
              <div key={slice.name} className="flex items-center justify-between">
                <span className="text-slate-600 dark:text-slate-400">{slice.name}</span>
                <span className="font-bold font-mono tabular-nums" style={{ color: slice.color }}>
                  {slice.value}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Early Warning & Recent Journals */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-500" />
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Peringatan Dini Siswa
            </h3>
          </div>
          {analytics.warnings.length === 0 ? (
            <p className="text-sm text-emerald-700 dark:text-emerald-400 py-6 text-center">
              Seluruh siswa berada di atas ambang KKTP dan tingkat kehadiran aman.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {analytics.warnings.map((w) => (
                <div key={w.student.id} className="py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {w.student.name}
                    </div>
                    <div className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">
                      {w.reason}
                    </div>
                  </div>
                  <span className="font-mono text-xs font-semibold text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                    {w.student.nis}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Jurnal Mengajar Terbaru
            </h3>
            <button
              onClick={() => onNavigate('journals')}
              className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              Lihat Semua <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {recentJournals.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
              Belum ada jurnal mengajar untuk kelas ini.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {recentJournals.map((j) => (
                <div key={j.id} className="py-3 space-y-1">
                  <div className="flex items-center justify-between gap-3">
                    <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {j.topic}
                    </div>
                    <span
                      className={`text-xs font-semibold shrink-0 ${
                        j.status === 'Terlaksana'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : j.status === 'Sebagian'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {j.status}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                    <span className="tabular-nums">{formatDateIndo(j.date)}</span>
                    {j.period && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{j.period}</span>
                      </>
                    )}
                    {j.method && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{j.method}</span>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      {/* Developer Info Card (Editable by Admin) */}
      <DeveloperCard
        settings={settings}
        compact
        canEdit={user.role === 'admin'}
        onEdit={onEditDeveloper}
      />
    </div>
  );
}
