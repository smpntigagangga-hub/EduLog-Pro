import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCheck,
  Save,
  Download,
  CalendarDays,
  AlertTriangle,
} from 'lucide-react';
import {
  calculateAttendanceSummary,
  downloadCsvFile,
  sortStudentsAlphabetically,
} from '../utils/calculations';
import {
  formatDateIndo,
  getTodayYmd,
  type AttendanceCode,
  type AttendanceSheet,
  type SchoolClass,
  type Semester,
  type Student,
  type UserProfile,
} from '../types/edulog';

import { AutoSaveIndicator, type AutoSaveStatus } from './AutoSaveIndicator';

interface AttendanceViewProps {
  user: UserProfile;
  activeClass: SchoolClass | null;
  activeSemester?: Semester;
  students: Student[];
  attendanceSheets: AttendanceSheet[];
  onSaveAttendance: (
    sheet: AttendanceSheet,
    options?: { silent?: boolean; skipRevision?: boolean },
  ) => Promise<boolean | void>;
  notify: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
}

const CODE_OPTIONS: Array<{ code: AttendanceCode; label: string; short: string; activeCls: string }> = [
  { code: 'H', label: 'Hadir', short: 'H', activeCls: 'bg-emerald-600 text-white border-emerald-600' },
  { code: 'S', label: 'Sakit', short: 'S', activeCls: 'bg-sky-600 text-white border-sky-600' },
  { code: 'I', label: 'Izin', short: 'I', activeCls: 'bg-amber-500 text-slate-950 border-amber-500' },
  { code: 'A', label: 'Alpa', short: 'A', activeCls: 'bg-rose-600 text-white border-rose-600' },
];

export function AttendanceView({
  user,
  activeClass,
  activeSemester,
  students,
  attendanceSheets,
  onSaveAttendance,
  notify,
}: AttendanceViewProps) {
  const [subTab, setSubTab] = useState<'input' | 'recap'>('input');
  const [date, setDate] = useState(getTodayYmd());
  const [records, setRecords] = useState<Record<string, AttendanceCode>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [rangeStart, setRangeStart] = useState('2026-12-01');
  const [rangeEnd, setRangeEnd] = useState('2026-12-31');
  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<AutoSaveStatus>('idle');
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [editTick, setEditTick] = useState(0);
  const userTouchedRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const effectiveSemester: Semester = activeSemester || activeClass?.semester || 'Ganjil';

  const getSheetId = useCallback(
    (cls: SchoolClass, d: string, sem: Semester) =>
      sem === cls.semester ? `${cls.id}_${d}` : `${cls.id}_${d}_${sem.toLowerCase()}`,
    [],
  );

  const classSheets = useMemo(
    () =>
      attendanceSheets
        .filter((a) => a.classId === activeClass?.id)
        .sort((a, b) => a.date.localeCompare(b.date)),
    [attendanceSheets, activeClass?.id],
  );

  const latestRef = useRef({ activeClass, date, records, notes, classSheets, user, effectiveSemester });
  latestRef.current = { activeClass, date, records, notes, classSheets, user, effectiveSemester };
  const onSaveRef = useRef(onSaveAttendance);
  onSaveRef.current = onSaveAttendance;

  // Sync draft state when class, date, or semester changes
  useEffect(() => {
    if (!activeClass) return;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    userTouchedRef.current = false;
    setSaveStatus('idle');
    const targetId = getSheetId(activeClass, date, effectiveSemester);
    const existing = classSheets.find((a) => a.id === targetId) || classSheets.find((a) => a.date === date);
    if (existing) {
      setRecords({ ...existing.records });
      setNotes({ ...existing.notes });
      setLastSavedAt(existing.updatedAt || null);
    } else {
      const initial: Record<string, AttendanceCode> = {};
      students.forEach((s) => {
        initial[s.id] = 'H';
      });
      setRecords(initial);
      setNotes({});
      setLastSavedAt(null);
    }
  }, [activeClass?.id, date, effectiveSemester, classSheets.length, getSheetId]);

  const markAttendanceEdited = () => {
    userTouchedRef.current = true;
    setSaveStatus('pending');
    setEditTick((t) => t + 1);
  };

  const commitSheet = useCallback(async (silent: boolean) => {
    const {
      activeClass: cls,
      date: d,
      records: recs,
      notes: nts,
      classSheets: sheets,
      user: u,
      effectiveSemester: sem,
    } = latestRef.current;
    if (!cls) return false;
    const id = getSheetId(cls, d, sem);
    const existing = sheets.find((a) => a.id === id);
    const now = new Date().toISOString();
    const res = await onSaveRef.current(
      {
        id,
        ownerId: u.uid,
        classId: cls.id,
        date: d,
        records: recs,
        notes: nts,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      },
      silent ? { silent: true } : undefined,
    );
    const ok = res !== false;
    if (ok) {
      setLastSavedAt(now);
      setSaveStatus('saved');
      userTouchedRef.current = false;
    } else {
      setSaveStatus('error');
    }
    return ok;
  }, [getSheetId]);

  useEffect(() => {
    if (!userTouchedRef.current || editTick === 0 || !activeClass) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setSaveStatus('saving');
      void commitSheet(true);
    }, 1000);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [editTick, activeClass?.id, commitSheet]);

  const filteredSheets = useMemo(
    () => classSheets.filter((a) => a.date >= rangeStart && a.date <= rangeEnd),
    [classSheets, rangeStart, rangeEnd],
  );

  const sortedStudents = useMemo(
    () => sortStudentsAlphabetically(students),
    [students],
  );

  const handleMarkAllPresent = () => {
    const next: Record<string, AttendanceCode> = {};
    sortedStudents.forEach((s) => {
      next[s.id] = 'H';
    });
    setRecords(next);
    markAttendanceEdited();
    notify('info', 'Seluruh siswa ditandai Hadir. Perubahan tersimpan otomatis.');
  };

  const handleSave = async () => {
    if (!activeClass) return;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setSaving(true);
    setSaveStatus('saving');
    try {
      await commitSheet(false);
    } finally {
      setSaving(false);
    }
  };

  const handleExportRecap = () => {
    if (!activeClass) return;
    downloadCsvFile(
      `kehadiran_${activeClass.name}_${effectiveSemester}_${rangeStart}_${rangeEnd}.csv`,
      ['NIS', 'Nama Siswa', 'Hadir', 'Sakit', 'Izin', 'Alpa', 'Total Hari', 'Persentase (%)'],
      sortedStudents.map((s) => {
        const sum = calculateAttendanceSummary(s.id, filteredSheets);
        return [s.nis, s.name, sum.H, sum.S, sum.I, sum.A, sum.totalDays, sum.percentage];
      }),
    );
    notify('success', `Rekap kehadiran Semester ${effectiveSemester} berhasil diunduh (CSV).`);
  };

  if (!activeClass) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center text-sm text-slate-500">
        Pilih atau buat kelas terlebih dahulu di menu Kelas & Siswa.
      </div>
    );
  }

  const dailyCounts = sortedStudents.reduce(
    (acc, s) => {
      const code = records[s.id] || 'H';
      acc[code] += 1;
      return acc;
    },
    { H: 0, S: 0, I: 0, A: 0 } as Record<AttendanceCode, number>,
  );

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-xl w-fit">
          <button
            onClick={() => setSubTab('input')}
            className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
              subTab === 'input'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Input Harian
          </button>
          <button
            onClick={() => setSubTab('recap')}
            className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
              subTab === 'recap'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Rekap Periode ({classSheets.length} hari)
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleExportRecap}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            CSV Rekap
          </button>
        </div>
      </div>

      {subTab === 'input' ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <span
                className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${
                  (activeSemester || activeClass.semester) === 'Ganjil'
                    ? 'bg-sky-50 text-sky-700 border border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800'
                    : 'bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800'
                }`}
              >
                Semester {activeSemester || activeClass.semester}
              </span>
              <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2 tabular-nums">
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">H: {dailyCounts.H}</span>
                <span>·</span>
                <span className="text-sky-600 dark:text-sky-400 font-semibold">S: {dailyCounts.S}</span>
                <span>·</span>
                <span className="text-amber-600 dark:text-amber-400 font-semibold">I: {dailyCounts.I}</span>
                <span>·</span>
                <span className="text-rose-600 dark:text-rose-400 font-semibold">A: {dailyCounts.A}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <AutoSaveIndicator status={saveStatus} lastSavedAt={lastSavedAt} />
              <button
                onClick={handleMarkAllPresent}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-xs font-semibold cursor-pointer"
              >
                <CheckCheck className="w-4 h-4" />
                Hadir Semua
              </button>
              <button
                onClick={handleSave}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Menyimpan...' : 'Simpan Absensi'}
              </button>
            </div>
          </div>

          {/* Recorded dates quick chips */}
          {classSheets.length > 0 && (
            <div className="px-4 sm:px-5 py-2.5 bg-slate-50/70 dark:bg-slate-800/30 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2 overflow-x-auto">
              <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap shrink-0">
                Tanggal tercatat:
              </span>
              {classSheets.slice(-7).map((sh) => (
                <button
                  key={sh.id}
                  onClick={() => setDate(sh.date)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-mono whitespace-nowrap shrink-0 cursor-pointer border transition-colors ${
                    sh.date === date
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                  }`}
                >
                  {sh.date}
                </button>
              ))}
            </div>
          )}

          {/* Attendance Rows */}
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {sortedStudents.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500">
                Tambahkan siswa terlebih dahulu untuk mengisi kehadiran.
              </p>
            ) : (
              sortedStudents.map((stu, idx) => {
                const current = records[stu.id] || 'H';
                return (
                  <div
                    key={stu.id}
                    className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-slate-50/60 dark:hover:bg-slate-800/30"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="font-mono text-xs text-slate-400 w-6 tabular-nums">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {stu.name}
                        </div>
                        <div className="text-xs font-mono text-slate-500 tabular-nums">
                          {stu.nis} · {stu.gender}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                      <div className="flex items-center gap-1.5">
                        {CODE_OPTIONS.map((opt) => (
                          <button
                            key={opt.code}
                            onClick={() => {
                              setRecords((prev) => ({ ...prev, [stu.id]: opt.code }));
                              markAttendanceEdited();
                            }}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer min-w-[42px] ${
                              current === opt.code
                                ? opt.activeCls
                                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                            title={opt.label}
                          >
                            {opt.short}
                          </button>
                        ))}
                      </div>
                      <input
                        value={notes[stu.id] || ''}
                        onChange={(e) => {
                          setNotes((prev) => ({ ...prev, [stu.id]: e.target.value }));
                          markAttendanceEdited();
                        }}
                        placeholder="Catatan alasan (opsional)"
                        className="w-full sm:w-56 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Rekapitulasi Kehadiran — Kelas {activeClass.name}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Periode {formatDateIndo(rangeStart)} s.d. {formatDateIndo(rangeEnd)} (
                {filteredSheets.length} hari)
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <input
                type="date"
                value={rangeStart}
                onChange={(e) => setRangeStart(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
              />
              <span className="text-slate-400">s.d.</span>
              <input
                type="date"
                value={rangeEnd}
                onChange={(e) => setRangeEnd(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
              />
            </div>
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400 font-semibold">
                <tr>
                  <th className="py-3 px-4 text-left w-10">No</th>
                  <th className="py-3 px-4 text-left">NIS</th>
                  <th className="py-3 px-4 text-left">Nama Siswa</th>
                  <th className="py-3 px-3 text-center text-emerald-600">H</th>
                  <th className="py-3 px-3 text-center text-sky-600">S</th>
                  <th className="py-3 px-3 text-center text-amber-600">I</th>
                  <th className="py-3 px-3 text-center text-rose-600">A</th>
                  <th className="py-3 px-4 text-right">% Kehadiran</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                {sortedStudents.map((s, idx) => {
                  const sum = calculateAttendanceSummary(s.id, filteredSheets);
                  const low = sum.totalDays > 0 && sum.percentage < 85;
                  return (
                    <tr key={s.id} className={low ? 'bg-amber-50/50 dark:bg-amber-950/15' : ''}>
                      <td className="py-3 px-4 font-mono text-xs text-slate-500">{idx + 1}</td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-300">
                        {s.nis}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">
                        {s.name}
                        {low && (
                          <span className="ml-2 inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                            <AlertTriangle className="w-3 h-3" /> Perhatian
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-center font-mono">{sum.H}</td>
                      <td className="py-3 px-3 text-center font-mono">{sum.S}</td>
                      <td className="py-3 px-3 text-center font-mono">{sum.I}</td>
                      <td className="py-3 px-3 text-center font-mono">{sum.A}</td>
                      <td
                        className={`py-3 px-4 text-right font-mono font-bold ${
                          low
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {sum.percentage}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
            {sortedStudents.map((s) => {
              const sum = calculateAttendanceSummary(s.id, filteredSheets);
              const low = sum.totalDays > 0 && sum.percentage < 85;
              return (
                <div key={s.id} className="p-4 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {s.name}
                    </span>
                    <span
                      className={`font-mono text-sm font-bold tabular-nums ${
                        low ? 'text-rose-600' : 'text-emerald-600'
                      }`}
                    >
                      {sum.percentage}%
                    </span>
                  </div>
                  <div className="text-xs font-mono text-slate-500 flex items-center gap-3 tabular-nums">
                    <span>H: {sum.H}</span>
                    <span>S: {sum.S}</span>
                    <span>I: {sum.I}</span>
                    <span>A: {sum.A}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
