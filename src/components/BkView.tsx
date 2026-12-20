import { useMemo, useState, type FormEvent } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
} from 'recharts';
import {
  Users,
  CheckCircle2,
  AlertTriangle,
  HeartHandshake,
  Search,
  Printer,
  Download,
  Plus,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import { compareStudentNames, downloadCsvFile } from '../utils/calculations';
import {
  createSafeId,
  formatDateIndo,
  getTodayYmd,
  type AppDataSnapshot,
  type AttendanceCode,
  type BkCase,
  type BkCaseCategory,
  type BkCaseStatus,
  type PrintDocType,
  type UserProfile,
} from '../types/edulog';

export interface BkAttendanceRow {
  key: string;
  studentId: string;
  classId: string;
  className: string;
  nis: string;
  name: string;
  gender: 'L' | 'P';
  H: number;
  S: number;
  I: number;
  A: number;
  totalDays: number;
  percentage: number;
  lastNote: string;
  needsAttention: boolean;
}

interface BkViewProps {
  user: UserProfile;
  snapshot: AppDataSnapshot;
  onSaveBkCase: (item: BkCase) => Promise<void>;
  onDeleteBkCase: (id: string) => Promise<void>;
  onOpenBkPrint: (payload: {
    docType: Extract<PrintDocType, 'bk_attendance' | 'bk_cases'>;
    rows: BkAttendanceRow[];
    cases: BkCase[];
    classFilterLabel: string;
    rangeLabel: string;
  }) => void;
  notify: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
}

const SEVERITY: Record<AttendanceCode, number> = {
  A: 4,
  S: 3,
  I: 2,
  H: 1,
};

export function BkView({
  user,
  snapshot,
  onSaveBkCase,
  onDeleteBkCase,
  onOpenBkPrint,
  notify,
}: BkViewProps) {
  const [tab, setTab] = useState<'recap' | 'attention' | 'cases'>('recap');
  const [classFilter, setClassFilter] = useState<string>('SEMUA');
  const [rangeStart, setRangeStart] = useState<string>('2026-12-01');
  const [rangeEnd, setRangeEnd] = useState<string>(getTodayYmd() > '2026-12-18' ? getTodayYmd() : '2026-12-31');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ALPA' | 'LOW'>('ALL');
  const [caseStatusFilter, setCaseStatusFilter] = useState<'ALL' | BkCaseStatus>('ALL');

  // Case modal state
  const [caseModalOpen, setCaseModalOpen] = useState(false);
  const [editingCase, setEditingCase] = useState<BkCase | null>(null);
  const [fStudentKey, setFStudentKey] = useState('');
  const [fDate, setFDate] = useState(getTodayYmd());
  const [fCategory, setFCategory] = useState<BkCaseCategory>('Kehadiran');
  const [fStatus, setFStatus] = useState<BkCaseStatus>('Baru');
  const [fNotes, setFNotes] = useState('');
  const [fAction, setFAction] = useState('');

  const masterClasses = snapshot.masterClasses || [];
  const masterStudents = snapshot.masterStudents || [];
  const bkCases = snapshot.bkCases || [];

  // Build unified class list from masterClasses + any extra class names created by teachers
  const classOptions = useMemo(() => {
    const map = new Map<string, { id: string; name: string }>();
    masterClasses.forEach((mc) => {
      map.set(mc.name.trim().toLowerCase(), { id: mc.id, name: mc.name });
    });
    snapshot.classes.forEach((cls) => {
      const norm = cls.name.trim().toLowerCase();
      if (!map.has(norm)) {
        map.set(norm, { id: cls.masterClassId || cls.id, name: cls.name });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [masterClasses, snapshot.classes]);

  // Aggregate school-wide attendance per student across all teacher classes
  const aggregatedRows = useMemo<BkAttendanceRow[]>(() => {
    const classById = new Map(snapshot.classes.map((c) => [c.id, c]));
    const masterClassById = new Map(masterClasses.map((mc) => [mc.id, mc]));

    // Map unified studentKey -> row accumulator
    const studentMap = new Map<
      string,
      {
        studentId: string;
        classId: string;
        className: string;
        nis: string;
        name: string;
        gender: 'L' | 'P';
        dailyStatus: Map<string, { code: AttendanceCode; note: string }>;
      }
    >();

    // Helper to resolve canonical key for a student
    const resolveStudentKey = (
      className: string,
      nis: string,
      fallbackId: string,
      masterStudentId?: string,
    ) => {
      if (masterStudentId) return `m:${masterStudentId}`;
      if (nis) return `n:${className.trim().toLowerCase()}:${nis.trim()}`;
      return `s:${fallbackId}`;
    };

    // Seed accumulator from masterStudents first so all school students appear even without attendance sheets yet
    masterStudents
      .filter((ms) => ms.active)
      .forEach((ms) => {
        const mc = masterClassById.get(ms.masterClassId);
        const cName = mc?.name || '-';
        const key = resolveStudentKey(cName, ms.nis, ms.id, ms.id);
        studentMap.set(key, {
          studentId: ms.id,
          classId: ms.masterClassId,
          className: cName,
          nis: ms.nis,
          name: ms.name,
          gender: ms.gender,
          dailyStatus: new Map(),
        });
      });

    // Ensure teacher-created students (including unlinked ones) are also represented
    const teacherStudentKeyMap = new Map<string, string>();
    snapshot.students
      .filter((s) => s.active)
      .forEach((s) => {
        const cls = classById.get(s.classId);
        const cName = cls?.name || '-';
        const key = resolveStudentKey(cName, s.nis, s.id, s.masterStudentId);
        teacherStudentKeyMap.set(s.id, key);
        if (!studentMap.has(key)) {
          studentMap.set(key, {
            studentId: s.masterStudentId || s.id,
            classId: cls?.masterClassId || s.classId,
            className: cName,
            nis: s.nis,
            name: s.name,
            gender: s.gender,
            dailyStatus: new Map(),
          });
        }
      });

    // Fold attendance sheets inside selected date range (deduplicating same student+date by highest severity)
    snapshot.attendance.forEach((sheet) => {
      if (rangeStart && sheet.date < rangeStart) return;
      if (rangeEnd && sheet.date > rangeEnd) return;
      Object.entries(sheet.records || {}).forEach(([stuId, code]) => {
        const key = teacherStudentKeyMap.get(stuId);
        if (!key) return;
        const acc = studentMap.get(key);
        if (!acc) return;
        const existing = acc.dailyStatus.get(sheet.date);
        const note = sheet.notes?.[stuId] || '';
        if (!existing || SEVERITY[code] > SEVERITY[existing.code]) {
          acc.dailyStatus.set(sheet.date, { code, note: note || existing?.note || '' });
        } else if (!existing.note && note) {
          acc.dailyStatus.set(sheet.date, { code: existing.code, note });
        }
      });
    });

    const rows: BkAttendanceRow[] = [];
    studentMap.forEach((acc, key) => {
      let H = 0;
      let S = 0;
      let I = 0;
      let A = 0;
      let lastNote = '';
      let lastDate = '';
      acc.dailyStatus.forEach((val, dt) => {
        if (val.code === 'H') H += 1;
        else if (val.code === 'S') S += 1;
        else if (val.code === 'I') I += 1;
        else if (val.code === 'A') A += 1;
        if (val.note && dt >= lastDate) {
          lastDate = dt;
          lastNote = val.note;
        }
      });
      const totalDays = H + S + I + A;
      const percentage = totalDays > 0 ? Math.round((H / totalDays) * 100) : 100;
      rows.push({
        key,
        studentId: acc.studentId,
        classId: acc.classId,
        className: acc.className,
        nis: acc.nis,
        name: acc.name,
        gender: acc.gender,
        H,
        S,
        I,
        A,
        totalDays,
        percentage,
        lastNote,
        needsAttention: A > 0 || (totalDays > 0 && percentage < 85),
      });
    });

    return rows.sort((a, b) => {
      const cmpClass = a.className.trim().localeCompare(b.className.trim(), 'id', {
        sensitivity: 'base',
        numeric: true,
      });
      if (cmpClass !== 0) return cmpClass;
      return compareStudentNames(a, b);
    });
  }, [snapshot.classes, snapshot.students, snapshot.attendance, masterClasses, masterStudents, rangeStart, rangeEnd]);

  const classScopedRows = useMemo(() => {
    if (classFilter === 'SEMUA') return aggregatedRows;
    return aggregatedRows.filter(
      (r) => r.className.trim().toLowerCase() === classFilter.trim().toLowerCase(),
    );
  }, [aggregatedRows, classFilter]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return classScopedRows
      .filter((r) => {
        if (statusFilter === 'ALPA') return r.A > 0;
        if (statusFilter === 'LOW') return r.totalDays > 0 && r.percentage < 85;
        return true;
      })
      .filter(
        (r) =>
          !q ||
          r.name.toLowerCase().includes(q) ||
          r.nis.toLowerCase().includes(q) ||
          r.className.toLowerCase().includes(q),
      );
  }, [classScopedRows, search, statusFilter]);

  const attentionRows = useMemo(
    () =>
      classScopedRows
        .filter((r) => r.needsAttention)
        .sort((a, b) => b.A - a.A || a.percentage - b.percentage),
    [classScopedRows],
  );

  const filteredCases = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bkCases
      .filter(
        (c) =>
          classFilter === 'SEMUA' ||
          c.className.trim().toLowerCase() === classFilter.trim().toLowerCase(),
      )
      .filter((c) => caseStatusFilter === 'ALL' || c.status === caseStatusFilter)
      .filter(
        (c) =>
          !q ||
          c.studentName.toLowerCase().includes(q) ||
          c.studentNis.toLowerCase().includes(q) ||
          c.notes.toLowerCase().includes(q),
      )
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [bkCases, classFilter, caseStatusFilter, search]);

  // KPI metrics
  const kpi = useMemo(() => {
    const totalStudents = classScopedRows.length;
    const rowsWithRecords = classScopedRows.filter((r) => r.totalDays > 0);
    const avgAttendance =
      rowsWithRecords.length > 0
        ? Math.round(
            rowsWithRecords.reduce((acc, r) => acc + r.percentage, 0) / rowsWithRecords.length,
          )
        : 100;
    const totalA = classScopedRows.reduce((acc, r) => acc + r.A, 0);
    const totalS = classScopedRows.reduce((acc, r) => acc + r.S, 0);
    const totalI = classScopedRows.reduce((acc, r) => acc + r.I, 0);
    const activeCases = bkCases.filter((c) => c.status !== 'Selesai').length;
    return {
      totalStudents,
      avgAttendance,
      totalA,
      totalS,
      totalI,
      attentionCount: attentionRows.length,
      activeCases,
    };
  }, [classScopedRows, attentionRows, bkCases]);

  // Chart data: Attendance % per class
  const classChartData = useMemo(() => {
    const map = new Map<string, { H: number; total: number; A: number }>();
    aggregatedRows.forEach((r) => {
      const cur = map.get(r.className) || { H: 0, total: 0, A: 0 };
      cur.H += r.H;
      cur.total += r.totalDays;
      cur.A += r.A;
      map.set(r.className, cur);
    });
    return Array.from(map.entries()).map(([name, val]) => ({
      name: `Kelas ${name}`,
      persen: val.total > 0 ? Math.round((val.H / val.total) * 100) : 100,
      alpa: val.A,
    }));
  }, [aggregatedRows]);

  const classFilterLabel =
    classFilter === 'SEMUA' ? 'Seluruh Kelas' : `Kelas ${classFilter}`;
  const rangeLabel = `${formatDateIndo(rangeStart)} s.d. ${formatDateIndo(rangeEnd)}`;

  const handleExportCsv = () => {
    downloadCsvFile(
      `rekap_kehadiran_bk_${classFilter === 'SEMUA' ? 'semua_kelas' : classFilter}.csv`,
      ['Kelas', 'NIS', 'Nama Siswa', 'L/P', 'Hadir', 'Sakit', 'Izin', 'Alpa', 'Persentase (%)', 'Catatan Terakhir'],
      filteredRows.map((r) => [
        r.className,
        r.nis,
        r.name,
        r.gender,
        r.H,
        r.S,
        r.I,
        r.A,
        r.percentage,
        r.lastNote,
      ]),
    );
    notify('success', 'Rekap kehadiran BK berhasil diekspor ke CSV.');
  };

  const openNewCase = (row?: BkAttendanceRow) => {
    setEditingCase(null);
    setFStudentKey(row?.key || aggregatedRows[0]?.key || '');
    setFDate(getTodayYmd());
    setFCategory(row && row.A > 0 ? 'Kehadiran' : 'Kehadiran');
    setFStatus('Baru');
    setFNotes(
      row && row.A > 0
        ? `Siswa tercatat Alpa ${row.A} kali (kehadiran ${row.percentage}%)${row.lastNote ? `. Catatan: ${row.lastNote}` : ''}.`
        : '',
    );
    setFAction('');
    setCaseModalOpen(true);
  };

  const openEditCase = (item: BkCase) => {
    setEditingCase(item);
    const match = aggregatedRows.find(
      (r) => r.studentId === item.studentId || r.nis === item.studentNis,
    );
    setFStudentKey(match?.key || '');
    setFDate(item.date);
    setFCategory(item.category);
    setFStatus(item.status);
    setFNotes(item.notes);
    setFAction(item.followUpAction);
    setCaseModalOpen(true);
  };

  const submitCase = async (e: FormEvent) => {
    e.preventDefault();
    const stu = aggregatedRows.find((r) => r.key === fStudentKey);
    if (!editingCase && !stu) {
      notify('warning', 'Pilih siswa terlebih dahulu.');
      return;
    }
    if (!fNotes.trim()) {
      notify('warning', 'Catatan permasalahan wajib diisi.');
      return;
    }
    const now = new Date().toISOString();
    const payload: BkCase = editingCase
      ? {
          ...editingCase,
          studentId: stu?.studentId || editingCase.studentId,
          studentName: stu?.name || editingCase.studentName,
          studentNis: stu?.nis || editingCase.studentNis,
          classId: stu?.classId || editingCase.classId,
          className: stu?.className || editingCase.className,
          date: fDate,
          category: fCategory,
          status: fStatus,
          notes: fNotes.trim(),
          followUpAction: fAction.trim() || 'Akan dijadwalkan tindak lanjut.',
          updatedAt: now,
        }
      : {
          id: createSafeId('bkcase'),
          studentId: stu!.studentId,
          studentName: stu!.name,
          studentNis: stu!.nis,
          classId: stu!.classId,
          className: stu!.className,
          counselorUid: user.uid,
          counselorName: user.fullName,
          date: fDate,
          category: fCategory,
          status: fStatus,
          notes: fNotes.trim(),
          followUpAction: fAction.trim() || 'Akan dijadwalkan tindak lanjut.',
          createdAt: now,
          updatedAt: now,
        };
    await onSaveBkCase(payload);
    setCaseModalOpen(false);
  };

  return (
    <div className="space-y-6">
      {/* BK Header & Primary Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Layanan Bimbingan & Konseling (BK)
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Rekap kehadiran seluruh siswa per kelas, deteksi dini ketidakhadiran, dan catatan tindak lanjut konseling.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Ekspor CSV
          </button>
          <button
            onClick={() =>
              onOpenBkPrint({
                docType: tab === 'cases' ? 'bk_cases' : 'bk_attendance',
                rows: tab === 'attention' ? attentionRows : filteredRows,
                cases: filteredCases,
                classFilterLabel,
                rangeLabel,
              })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Cetak F4 {tab === 'cases' ? 'Laporan BK' : 'Kehadiran'}
          </button>
          <button
            onClick={() => openNewCase()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Catat Konseling
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: 'Total Siswa',
            val: kpi.totalStudents,
            sub: classFilterLabel,
            icon: Users,
            color: 'text-indigo-600',
          },
          {
            label: 'Rata-rata Kehadiran',
            val: `${kpi.avgAttendance}%`,
            sub: `S:${kpi.totalS} · I:${kpi.totalI} · A:${kpi.totalA}`,
            icon: CheckCircle2,
            color: 'text-emerald-600',
          },
          {
            label: 'Perlu Perhatian',
            val: kpi.attentionCount,
            sub: 'Alpa > 0 atau < 85%',
            icon: AlertTriangle,
            color: 'text-amber-600',
          },
          {
            label: 'Konseling Aktif',
            val: kpi.activeCases,
            sub: `Dari ${bkCases.length} total catatan`,
            icon: HeartHandshake,
            color: 'text-rose-600',
          },
        ].map((k) => {
          const Icon = k.icon;
          return (
            <div
              key={k.label}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-1.5"
            >
              <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                <span>{k.label}</span>
                <Icon className={`w-4 h-4 ${k.color}`} />
              </div>
              <div className="font-display text-2xl sm:text-3xl font-extrabold tabular-nums">
                {k.val}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums truncate">
                {k.sub}
              </div>
            </div>
          );
        })}
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-end justify-between gap-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Filter Kelas
            </label>
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm font-semibold"
            >
              <option value="SEMUA">Semua Kelas Sekolah</option>
              {classOptions.map((c) => (
                <option key={c.id} value={c.name}>
                  Kelas {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Dari Tanggal
            </label>
            <input
              type="date"
              value={rangeStart}
              onChange={(e) => setRangeStart(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Sampai Tanggal
            </label>
            <input
              type="date"
              value={rangeEnd}
              onChange={(e) => setRangeEnd(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm font-mono"
            />
          </div>
        </div>
        <div className="relative w-full lg:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama / NIS siswa..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-xl w-fit max-w-full overflow-x-auto">
        {(
          [
            { id: 'recap', label: `Rekap Kehadiran (${filteredRows.length})` },
            { id: 'attention', label: `Perlu Perhatian (${attentionRows.length})` },
            { id: 'cases', label: `Catatan Konseling (${filteredCases.length})` },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              tab === t.id
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Recap Tab */}
      {tab === 'recap' && (
        <div className="space-y-5">
          {/* Class Comparison Bar Chart */}
          {classChartData.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Perbandingan Persentase Kehadiran per Kelas
                </h3>
                <span className="text-[11px] text-slate-500 tabular-nums">{rangeLabel}</span>
              </div>
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={classChartData} margin={{ top: 8, right: 16, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#64748b' }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748b' }} unit="%" />
                    <Tooltip
                      formatter={(val) => [`${val ?? 0}%`, 'Kehadiran']}
                      contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0', fontSize: 12 }}
                    />
                    <Bar dataKey="persen" radius={[8, 8, 0, 0]} maxBarSize={56}>
                      {classChartData.map((entry) => (
                        <Cell
                          key={entry.name}
                          fill={entry.persen < 85 ? '#f59e0b' : '#10b981'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="px-4 sm:px-5 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                Menampilkan {filteredRows.length} siswa · {classFilterLabel}
              </span>
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                {(
                  [
                    { id: 'ALL', label: 'Semua' },
                    { id: 'ALPA', label: 'Pernah Alpa' },
                    { id: 'LOW', label: '< 85%' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setStatusFilter(f.id)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                      statusFilter === f.id
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 font-semibold text-left">
                  <tr>
                    <th className="py-3 px-4 w-10">No</th>
                    <th className="py-3 px-3">Kelas</th>
                    <th className="py-3 px-3">NIS</th>
                    <th className="py-3 px-3">Nama Siswa</th>
                    <th className="py-3 px-2 text-center">L/P</th>
                    <th className="py-3 px-2 text-center">H</th>
                    <th className="py-3 px-2 text-center">S</th>
                    <th className="py-3 px-2 text-center">I</th>
                    <th className="py-3 px-2 text-center">A</th>
                    <th className="py-3 px-3 text-right">% Hadir</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredRows.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="py-10 text-center text-sm text-slate-500">
                        Tidak ada data siswa pada filter yang dipilih.
                      </td>
                    </tr>
                  ) : (
                    filteredRows.map((r, idx) => (
                      <tr
                        key={r.key}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                      >
                        <td className="py-3 px-4 font-mono text-xs text-slate-500 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="py-3 px-3 text-xs font-bold text-indigo-600 dark:text-indigo-400">
                          {r.className}
                        </td>
                        <td className="py-3 px-3 font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                          {r.nis}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {r.name}
                          </div>
                          {r.lastNote && (
                            <div className="text-[11px] text-slate-500 truncate max-w-xs">
                              {r.lastNote}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-2 text-center text-xs">{r.gender}</td>
                        <td className="py-3 px-2 text-center font-mono text-xs tabular-nums text-emerald-700 dark:text-emerald-400">
                          {r.H}
                        </td>
                        <td className="py-3 px-2 text-center font-mono text-xs tabular-nums text-sky-700 dark:text-sky-400">
                          {r.S}
                        </td>
                        <td className="py-3 px-2 text-center font-mono text-xs tabular-nums text-amber-700 dark:text-amber-400">
                          {r.I}
                        </td>
                        <td className="py-3 px-2 text-center font-mono text-xs tabular-nums font-bold text-rose-600 dark:text-rose-400">
                          {r.A}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs font-bold tabular-nums">
                          <span
                            className={
                              r.totalDays === 0
                                ? 'text-slate-400'
                                : r.percentage < 85
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                            }
                          >
                            {r.totalDays === 0 ? '-' : `${r.percentage}%`}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            onClick={() => openNewCase(r)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 cursor-pointer whitespace-nowrap"
                          >
                            <Plus className="w-3 h-3" />
                            Tindak Lanjut
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {filteredRows.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">
                  Tidak ada data siswa pada filter yang dipilih.
                </p>
              ) : (
                filteredRows.map((r) => (
                  <div key={r.key} className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                          {r.name}
                        </div>
                        <div className="text-xs text-slate-500 font-mono tabular-nums">
                          Kelas {r.className} · {r.nis} · {r.gender}
                        </div>
                      </div>
                      <span
                        className={`text-sm font-mono font-bold tabular-nums shrink-0 ${
                          r.totalDays === 0
                            ? 'text-slate-400'
                            : r.percentage < 85
                              ? 'text-rose-600'
                              : 'text-emerald-600'
                        }`}
                      >
                        {r.totalDays === 0 ? '-' : `${r.percentage}%`}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs tabular-nums">
                      <div className="flex items-center gap-3 font-mono">
                        <span className="text-emerald-600">H:{r.H}</span>
                        <span className="text-sky-600">S:{r.S}</span>
                        <span className="text-amber-600">I:{r.I}</span>
                        <span className="text-rose-600 font-bold">A:{r.A}</span>
                      </div>
                      <button
                        onClick={() => openNewCase(r)}
                        className="text-indigo-600 dark:text-indigo-400 font-semibold cursor-pointer"
                      >
                        + Tindak Lanjut
                      </button>
                    </div>
                    {r.lastNote && (
                      <p className="text-[11px] text-slate-500 leading-snug">{r.lastNote}</p>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Attention Tab */}
      {tab === 'attention' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          {attentionRows.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                Tidak ada siswa dengan alpa atau kehadiran di bawah 85% pada periode ini.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {attentionRows.map((r) => (
                <div
                  key={r.key}
                  className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-sm font-bold text-slate-900 dark:text-white">
                        {r.name}
                      </span>
                      <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                        Kelas {r.className}
                      </span>
                      <span className="text-xs font-mono text-slate-500 tabular-nums">{r.nis}</span>
                    </div>
                    <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      Hadir: {r.H} · Sakit: {r.S} · Izin: {r.I} ·{' '}
                      <strong className="text-rose-600 dark:text-rose-400">Alpa: {r.A}</strong> ·
                      Persentase:{' '}
                      <strong className={r.percentage < 85 ? 'text-rose-600' : 'text-amber-600'}>
                        {r.percentage}%
                      </strong>
                    </div>
                    {r.lastNote && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">{r.lastNote}</p>
                    )}
                  </div>
                  <button
                    onClick={() => openNewCase(r)}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold cursor-pointer shrink-0"
                  >
                    <HeartHandshake className="w-3.5 h-3.5" />
                    Buat Tindak Lanjut BK
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Counseling Cases Tab */}
      {tab === 'cases' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-4 sm:px-5 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              Catatan Konseling & Tindak Lanjut Siswa
            </span>
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
              {(['ALL', 'Baru', 'Dalam Pembinaan', 'Selesai'] as const).map((st) => (
                <button
                  key={st}
                  onClick={() => setCaseStatusFilter(st)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                    caseStatusFilter === st
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {st === 'ALL' ? 'Semua' : st}
                </button>
              ))}
            </div>
          </div>

          {filteredCases.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Belum ada catatan konseling BK pada filter ini.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredCases.map((item) => (
                <div key={item.id} className="p-4 sm:p-5 space-y-2">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-sm font-bold text-slate-900 dark:text-white">
                          {item.studentName}
                        </span>
                        <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                          Kelas {item.className}
                        </span>
                        <span className="text-xs text-slate-500 font-mono">{item.studentNis}</span>
                        <span className="text-xs text-slate-500">· {item.category}</span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {formatDateIndo(item.date)} · Guru BK: {item.counselorName}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`text-xs font-bold ${
                          item.status === 'Selesai'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : item.status === 'Dalam Pembinaan'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {item.status}
                      </span>
                      <button
                        onClick={() => openEditCase(item)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer"
                        aria-label="Edit catatan"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      {(user.role === 'admin' || item.counselorUid === user.uid) && (
                        <button
                          onClick={() => onDeleteBkCase(item.id)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                          aria-label="Hapus catatan"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                    {item.notes}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    <strong className="text-slate-800 dark:text-slate-200">Tindak Lanjut:</strong>{' '}
                    {item.followUpAction}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* BK Case Modal */}
      {caseModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px]">
          <form
            onSubmit={submitCase}
            className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {editingCase ? 'Edit Catatan Konseling BK' : 'Tambah Catatan Konseling BK'}
              </h3>
              <button
                type="button"
                onClick={() => setCaseModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold mb-1">Siswa</label>
                <select
                  value={fStudentKey}
                  onChange={(e) => setFStudentKey(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  required
                >
                  {aggregatedRows.map((r) => (
                    <option key={r.key} value={r.key}>
                      {r.className} — {r.name} ({r.nis})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Tanggal</label>
                <input
                  type="date"
                  value={fDate}
                  onChange={(e) => setFDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Kategori</label>
                <select
                  value={fCategory}
                  onChange={(e) => setFCategory(e.target.value as BkCaseCategory)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  <option value="Kehadiran">Kehadiran</option>
                  <option value="Kedisiplinan">Kedisiplinan</option>
                  <option value="Akademik">Akademik</option>
                  <option value="Sosial/Pribadi">Sosial/Pribadi</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold mb-1">Status Penanganan</label>
                <select
                  value={fStatus}
                  onChange={(e) => setFStatus(e.target.value as BkCaseStatus)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  <option value="Baru">Baru</option>
                  <option value="Dalam Pembinaan">Dalam Pembinaan</option>
                  <option value="Selesai">Selesai</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold mb-1">Uraian Permasalahan / Observasi</label>
                <textarea
                  rows={3}
                  value={fNotes}
                  onChange={(e) => setFNotes(e.target.value)}
                  placeholder="Tuliskan ringkasan absensi, perilaku, atau kebutuhan pendampingan siswa..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  required
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold mb-1">Tindak Lanjut / Rencana Pembinaan</label>
                <textarea
                  rows={2}
                  value={fAction}
                  onChange={(e) => setFAction(e.target.value)}
                  placeholder="Contoh: Pemanggilan orang tua, konseling individu, koordinasi wali kelas..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCaseModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer"
              >
                Simpan Catatan BK
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
