import { useEffect, useMemo, useState, type FormEvent } from 'react';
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
  Download,
  Plus,
  Pencil,
  Trash2,
  X,
  SlidersHorizontal,
  Check,
  GraduationCap,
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
  type Semester,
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
  activeSemester?: Semester;
  onSemesterChange?: (sem: Semester) => void;
  onSaveAssignedClasses: (classNames: string[]) => Promise<void>;
  onSaveBkCase: (item: BkCase) => Promise<void>;
  onDeleteBkCase: (id: string) => Promise<void>;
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
  activeSemester,
  onSemesterChange,
  onSaveAssignedClasses,
  onSaveBkCase,
  onDeleteBkCase,
  notify,
}: BkViewProps) {
  const [localSemester, setLocalSemester] = useState<Semester>(activeSemester || 'Genap');
  const currentSemester: Semester = activeSemester || localSemester;
  const handleSelectSemester = (sem: Semester) => {
    setLocalSemester(sem);
    onSemesterChange?.(sem);
  };
  const savedAssigned = useMemo(
    () => (user.assignedClassNames || []).map((n) => n.trim()).filter(Boolean),
    [user.assignedClassNames],
  );
  const [scopeMode, setScopeMode] = useState<'assigned' | 'all'>(() =>
    user.role === 'bk' && (user.assignedClassNames?.length || 0) > 0 ? 'assigned' : 'all',
  );
  const [tab, setTab] = useState<'recap' | 'attention' | 'cases'>('recap');
  const [classFilter, setClassFilter] = useState<string>('SEMUA');
  const [rangeStart, setRangeStart] = useState<string>('2026-12-01');
  const [rangeEnd, setRangeEnd] = useState<string>(getTodayYmd() > '2026-12-18' ? getTodayYmd() : '2026-12-31');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ALPA' | 'LOW'>('ALL');
  const [caseStatusFilter, setCaseStatusFilter] = useState<'ALL' | BkCaseStatus>('ALL');

  // Assigned classes picker modal state
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [draftAssigned, setDraftAssigned] = useState<string[]>([]);
  const [savingAssigned, setSavingAssigned] = useState(false);
  const [assignSearch, setAssignSearch] = useState('');

  // Case modal state
  const [caseModalOpen, setCaseModalOpen] = useState(false);
  const [editingCase, setEditingCase] = useState<BkCase | null>(null);
  const [fStudentKey, setFStudentKey] = useState('');
  const [fShowAllStudents, setFShowAllStudents] = useState(false);
  const [fDate, setFDate] = useState(getTodayYmd());
  const [fCategory, setFCategory] = useState<BkCaseCategory>('Kehadiran');
  const [fStatus, setFStatus] = useState<BkCaseStatus>('Baru');
  const [fNotes, setFNotes] = useState('');
  const [fAction, setFAction] = useState('');

  const masterClasses = snapshot.masterClasses || [];
  const masterStudents = snapshot.masterStudents || [];
  const bkCases = snapshot.bkCases || [];

  const classById = useMemo(
    () => new Map(snapshot.classes.map((c) => [c.id, c])),
    [snapshot.classes],
  );
  const resolveAttendanceSem = (sheet: { id: string; classId: string }): Semester => {
    if (sheet.id.endsWith('_ganjil')) return 'Ganjil';
    if (sheet.id.endsWith('_genap')) return 'Genap';
    return classById.get(sheet.classId)?.semester || 'Genap';
  };
  const resolveBkCaseSem = (item: { id: string; classId: string }): Semester => {
    if (item.id.endsWith('_ganjil')) return 'Ganjil';
    if (item.id.endsWith('_genap')) return 'Genap';
    return classById.get(item.classId)?.semester || 'Genap';
  };

  // Close open case modal when switching semester so entries never cross semesters
  useEffect(() => {
    setCaseModalOpen(false);
    setEditingCase(null);
  }, [currentSemester]);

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
    return Array.from(map.values()).sort((a, b) =>
      a.name.trim().localeCompare(b.name.trim(), 'id', { sensitivity: 'base', numeric: true }),
    );
  }, [masterClasses, snapshot.classes]);

  const assignedSet = useMemo(
    () => new Set(savedAssigned.map((n) => n.trim().toLowerCase())),
    [savedAssigned],
  );

  // Only classes that belong to active scope (assigned vs all)
  const effectiveScopeMode: 'assigned' | 'all' =
    scopeMode === 'assigned' && assignedSet.size > 0 ? 'assigned' : 'all';

  const visibleClassOptions = useMemo(() => {
    if (effectiveScopeMode === 'assigned') {
      return classOptions.filter((c) => assignedSet.has(c.name.trim().toLowerCase()));
    }
    return classOptions;
  }, [classOptions, effectiveScopeMode, assignedSet]);

  // Reset single-class filter if it falls outside active visible options
  const activeClassFilter =
    classFilter === 'SEMUA' ||
    visibleClassOptions.some((c) => c.name.trim().toLowerCase() === classFilter.trim().toLowerCase())
      ? classFilter
      : 'SEMUA';

  // Aggregate school-wide attendance per student across all teacher classes (strictly for currentSemester)
  const aggregatedRows = useMemo<BkAttendanceRow[]>(() => {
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

    // Fold attendance sheets strictly for currentSemester inside selected date range (deduplicating same student+date by highest severity)
    snapshot.attendance.forEach((sheet) => {
      if (resolveAttendanceSem(sheet) !== currentSemester) return;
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
  }, [snapshot.classes, snapshot.students, snapshot.attendance, masterClasses, masterStudents, rangeStart, rangeEnd, currentSemester, classById]);

  // Rows within active BK scope (assigned classes vs all school classes)
  const scopedRows = useMemo(() => {
    if (effectiveScopeMode === 'assigned') {
      return aggregatedRows.filter((r) => assignedSet.has(r.className.trim().toLowerCase()));
    }
    return aggregatedRows;
  }, [aggregatedRows, effectiveScopeMode, assignedSet]);

  const classScopedRows = useMemo(() => {
    if (activeClassFilter === 'SEMUA') return scopedRows;
    return scopedRows.filter(
      (r) => r.className.trim().toLowerCase() === activeClassFilter.trim().toLowerCase(),
    );
  }, [scopedRows, activeClassFilter]);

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

  // Cases filtered strictly by currentSemester and active scope (assigned classes vs all)
  const scopedCases = useMemo(() => {
    const semCases = bkCases.filter((c) => resolveBkCaseSem(c) === currentSemester);
    if (effectiveScopeMode === 'assigned') {
      return semCases.filter((c) => assignedSet.has(c.className.trim().toLowerCase()));
    }
    return semCases;
  }, [bkCases, effectiveScopeMode, assignedSet, currentSemester, classById]);

  const filteredCases = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedCases
      .filter(
        (c) =>
          activeClassFilter === 'SEMUA' ||
          c.className.trim().toLowerCase() === activeClassFilter.trim().toLowerCase(),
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
  }, [scopedCases, activeClassFilter, caseStatusFilter, search]);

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
    const scopedByClassFilter =
      activeClassFilter === 'SEMUA'
        ? scopedCases
        : scopedCases.filter(
            (c) => c.className.trim().toLowerCase() === activeClassFilter.trim().toLowerCase(),
          );
    const activeCases = scopedByClassFilter.filter((c) => c.status !== 'Selesai').length;
    return {
      totalStudents,
      avgAttendance,
      totalA,
      totalS,
      totalI,
      attentionCount: attentionRows.length,
      activeCases,
      totalScopedCases: scopedByClassFilter.length,
    };
  }, [classScopedRows, attentionRows, scopedCases, activeClassFilter]);

  // Chart data: Attendance % per class inside current scope
  const classChartData = useMemo(() => {
    const map = new Map<string, { H: number; total: number; A: number }>();
    scopedRows.forEach((r) => {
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
  }, [scopedRows]);

  const classCountMap = useMemo(() => {
    const counts = new Map<string, number>();
    aggregatedRows.forEach((r) => {
      const norm = r.className.trim().toLowerCase();
      counts.set(norm, (counts.get(norm) || 0) + 1);
    });
    return counts;
  }, [aggregatedRows]);

  const classFilterLabel =
    activeClassFilter !== 'SEMUA'
      ? `Kelas ${activeClassFilter}`
      : effectiveScopeMode === 'assigned'
        ? `Kelas Binaan (${visibleClassOptions.map((c) => c.name).join(', ')})`
        : 'Seluruh Kelas';
  const rangeLabel = `${formatDateIndo(rangeStart)} s.d. ${formatDateIndo(rangeEnd)}`;

  const modalStudentOptions = useMemo(() => {
    if (fShowAllStudents || effectiveScopeMode === 'all') return aggregatedRows;
    return scopedRows.length > 0 ? scopedRows : aggregatedRows;
  }, [fShowAllStudents, effectiveScopeMode, aggregatedRows, scopedRows]);

  const filteredAssignOptions = useMemo(() => {
    const q = assignSearch.trim().toLowerCase();
    if (!q) return classOptions;
    return classOptions.filter((c) => c.name.toLowerCase().includes(q));
  }, [classOptions, assignSearch]);

  const openAssignModal = () => {
    setDraftAssigned([...savedAssigned]);
    setAssignSearch('');
    setAssignModalOpen(true);
  };

  const toggleDraftClass = (name: string) => {
    const norm = name.trim().toLowerCase();
    setDraftAssigned((prev) => {
      const exists = prev.some((p) => p.trim().toLowerCase() === norm);
      if (exists) return prev.filter((p) => p.trim().toLowerCase() !== norm);
      return [...prev, name.trim()];
    });
  };

  const submitAssignedClasses = async (e: FormEvent) => {
    e.preventDefault();
    setSavingAssigned(true);
    try {
      const cleaned = Array.from(
        new Map(draftAssigned.map((n) => [n.trim().toLowerCase(), n.trim()])).values(),
      )
        .sort((a, b) => a.localeCompare(b, 'id', { sensitivity: 'base', numeric: true }))
        .slice(0, 50);
      await onSaveAssignedClasses(cleaned);
      setScopeMode(cleaned.length > 0 ? 'assigned' : 'all');
      setClassFilter('SEMUA');
      setAssignModalOpen(false);
    } finally {
      setSavingAssigned(false);
    }
  };

  const handleExportCsv = () => {
    const suffix =
      activeClassFilter !== 'SEMUA'
        ? activeClassFilter
        : effectiveScopeMode === 'assigned'
          ? 'kelas_binaan'
          : 'semua_kelas';
    downloadCsvFile(
      `rekap_kehadiran_bk_${currentSemester}_${suffix}.csv`,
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
    notify('success', `Rekap kehadiran BK Semester ${currentSemester} berhasil diekspor ke CSV.`);
  };

  const openNewCase = (row?: BkAttendanceRow) => {
    setEditingCase(null);
    const defaultList = effectiveScopeMode === 'assigned' && scopedRows.length > 0 ? scopedRows : aggregatedRows;
    setFShowAllStudents(false);
    setFStudentKey(row?.key || defaultList[0]?.key || '');
    setFDate(getTodayYmd());
    setFCategory('Kehadiran');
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
    const inScoped = match
      ? scopedRows.some((r) => r.key === match.key)
      : true;
    setFShowAllStudents(!inScoped);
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
          id: `${createSafeId('bkcase')}_${currentSemester.toLowerCase()}`,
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
      {/* BK Colorful Header Banner & Primary Actions */}
      <div className="rounded-2xl p-5 sm:p-6 bg-gradient-to-r from-rose-600 via-pink-600 to-indigo-600 text-white shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold text-white tracking-tight">
            Layanan Bimbingan & Konseling (BK)
          </h2>
          <p className="text-xs sm:text-sm text-rose-100 mt-0.5">
            Rekap kehadiran seluruh siswa per kelas, deteksi dini ketidakhadiran, dan catatan tindak lanjut konseling.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex items-center p-1 rounded-xl bg-white/15 border border-white/25">
            {(['Ganjil', 'Genap'] as Semester[]).map((sem) => (
              <button
                key={sem}
                type="button"
                onClick={() => handleSelectSemester(sem)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  currentSemester === sem
                    ? 'bg-white text-indigo-700 shadow-sm'
                    : 'text-white/90 hover:bg-white/15'
                }`}
              >
                Semester {sem}
              </button>
            ))}
          </div>
          <button
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/30 text-white text-xs font-semibold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Ekspor CSV
          </button>
          <button
            onClick={() => openNewCase()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white text-xs font-bold shadow-sm cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Catat Konseling
          </button>
        </div>
      </div>

      {/* Kelas Binaan Selector Bar */}
      <div className="bg-gradient-to-r from-indigo-50/90 via-sky-50/70 to-emerald-50/70 dark:from-indigo-950/45 dark:via-slate-900 dark:to-emerald-950/30 border border-indigo-200/80 dark:border-indigo-900/60 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-sky-600 text-white flex items-center justify-center shrink-0 shadow-sm">
            <GraduationCap className="w-5 h-5" />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-display text-sm font-bold text-slate-900 dark:text-white">
                {user.role === 'admin' ? 'Cakupan Kelas BK' : 'Kelas Binaan Saya'}
              </span>
              <span
                className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                  currentSemester === 'Ganjil'
                    ? 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                    : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                }`}
              >
                Semester {currentSemester}
              </span>
              {savedAssigned.length > 0 ? (
                <span className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 tabular-nums">
                  {savedAssigned.length} dari {classOptions.length} kelas dipilih
                </span>
              ) : (
                <span className="text-xs text-amber-700 dark:text-amber-300 font-medium">
                  Belum dipilih — menampilkan seluruh kelas
                </span>
              )}
            </div>
            {savedAssigned.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300">
                <span className="font-medium text-slate-500 dark:text-slate-400">Fokus kelas:</span>
                {savedAssigned.map((clsName) => (
                  <button
                    key={clsName}
                    type="button"
                    onClick={() => {
                      setScopeMode('assigned');
                      setClassFilter(
                        activeClassFilter.trim().toLowerCase() === clsName.trim().toLowerCase()
                          ? 'SEMUA'
                          : clsName,
                      );
                    }}
                    className={`px-2 py-0.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                      activeClassFilter.trim().toLowerCase() === clsName.trim().toLowerCase()
                        ? 'bg-indigo-600 border-indigo-600 text-white'
                        : 'bg-white dark:bg-slate-900 border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100/70 dark:hover:bg-indigo-900/40'
                    }`}
                  >
                    {clsName}
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Pilih kelas yang Anda ampu agar rekap kehadiran, grafik, catatan konseling, dan cetak F4 fokus pada kelas binaan Anda.
              </p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {savedAssigned.length > 0 && (
            <div className="flex items-center gap-1 p-1 bg-white dark:bg-slate-900 border border-indigo-200/80 dark:border-indigo-800 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setScopeMode('assigned');
                  setClassFilter('SEMUA');
                }}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  effectiveScopeMode === 'assigned'
                    ? 'bg-gradient-to-r from-indigo-600 to-sky-600 text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Kelas Binaan ({savedAssigned.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setScopeMode('all');
                  setClassFilter('SEMUA');
                }}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  effectiveScopeMode === 'all'
                    ? 'bg-gradient-to-r from-indigo-600 to-sky-600 text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Semua ({classOptions.length})
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={openAssignModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-indigo-300 dark:border-indigo-700 hover:bg-indigo-100/70 dark:hover:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 text-xs font-bold cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            {savedAssigned.length > 0 ? 'Ubah Kelas Binaan' : 'Pilih Kelas Binaan'}
          </button>
        </div>
      </div>

      {/* Colorful KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: 'Total Siswa',
            val: kpi.totalStudents,
            sub: classFilterLabel,
            icon: Users,
            cardClass:
              'bg-gradient-to-br from-indigo-50 via-white to-violet-50/80 dark:from-indigo-950/55 dark:via-slate-900 dark:to-violet-950/30 border-indigo-200/80 dark:border-indigo-800/60',
            iconBg: 'bg-gradient-to-br from-indigo-500 to-violet-600 text-white',
            valueColor: 'text-indigo-950 dark:text-indigo-100',
          },
          {
            label: 'Rata-rata Kehadiran',
            val: `${kpi.avgAttendance}%`,
            sub: `S:${kpi.totalS} · I:${kpi.totalI} · A:${kpi.totalA}`,
            icon: CheckCircle2,
            cardClass:
              'bg-gradient-to-br from-emerald-50 via-white to-teal-50/80 dark:from-emerald-950/55 dark:via-slate-900 dark:to-teal-950/30 border-emerald-200/80 dark:border-emerald-800/60',
            iconBg: 'bg-gradient-to-br from-emerald-500 to-teal-600 text-white',
            valueColor: 'text-emerald-950 dark:text-emerald-100',
          },
          {
            label: 'Perlu Perhatian',
            val: kpi.attentionCount,
            sub: 'Alpa > 0 atau < 85%',
            icon: AlertTriangle,
            cardClass:
              'bg-gradient-to-br from-amber-50 via-white to-orange-50/80 dark:from-amber-950/55 dark:via-slate-900 dark:to-orange-950/30 border-amber-200/80 dark:border-amber-800/60',
            iconBg: 'bg-gradient-to-br from-amber-500 to-orange-500 text-white',
            valueColor: 'text-amber-950 dark:text-amber-100',
          },
          {
            label: 'Konseling Aktif',
            val: kpi.activeCases,
            sub: `Dari ${kpi.totalScopedCases} catatan di cakupan`,
            icon: HeartHandshake,
            cardClass:
              'bg-gradient-to-br from-rose-50 via-white to-pink-50/80 dark:from-rose-950/55 dark:via-slate-900 dark:to-pink-950/30 border-rose-200/80 dark:border-rose-800/60',
            iconBg: 'bg-gradient-to-br from-rose-500 to-pink-600 text-white',
            valueColor: 'text-rose-950 dark:text-rose-100',
          },
        ].map((k) => {
          const Icon = k.icon;
          return (
            <div
              key={k.label}
              className={`border rounded-2xl p-4 sm:p-5 space-y-2 transition-transform hover:-translate-y-0.5 ${k.cardClass}`}
            >
              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 font-semibold">
                <span>{k.label}</span>
                <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 shadow-sm ${k.iconBg}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <div className={`font-display text-2xl sm:text-3xl font-extrabold tabular-nums ${k.valueColor}`}>
                {k.val}
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-400 tabular-nums truncate">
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
              value={activeClassFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm font-semibold"
            >
              <option value="SEMUA">
                {effectiveScopeMode === 'assigned' ? 'Semua Kelas Binaan' : 'Semua Kelas Sekolah'}
              </option>
              {visibleClassOptions.map((c) => (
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
              Belum ada catatan konseling BK untuk Semester {currentSemester} pada filter ini.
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
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-semibold">Siswa</label>
                  {effectiveScopeMode === 'assigned' && (
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={fShowAllStudents}
                        onChange={(e) => setFShowAllStudents(e.target.checked)}
                        className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      Tampilkan semua kelas
                    </label>
                  )}
                </div>
                <select
                  value={fStudentKey}
                  onChange={(e) => setFStudentKey(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  required
                >
                  {modalStudentOptions.map((r) => (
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
      {/* Assign Classes Modal (Kelas Binaan Guru BK) */}
      {assignModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px]">
          <form
            onSubmit={submitAssignedClasses}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Pilih Kelas Binaan Guru BK
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Centang kelas yang menjadi tanggung jawab Anda agar tampilan lebih fokus.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAssignModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {classOptions.length > 5 && (
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={assignSearch}
                  onChange={(e) => setAssignSearch(e.target.value)}
                  placeholder="Cari nama kelas..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm"
                />
              </div>
            )}

            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                Terpilih: {draftAssigned.length} / {classOptions.length} kelas
              </span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setDraftAssigned(classOptions.map((c) => c.name))}
                  className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                >
                  Pilih Semua
                </button>
                <button
                  type="button"
                  onClick={() => setDraftAssigned([])}
                  className="font-semibold text-slate-500 hover:text-rose-600 hover:underline cursor-pointer"
                >
                  Kosongkan
                </button>
              </div>
            </div>

            <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl">
              {filteredAssignOptions.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-500">
                  Belum ada kelas tersedia.
                </p>
              ) : (
                filteredAssignOptions.map((c) => {
                  const norm = c.name.trim().toLowerCase();
                  const checked = draftAssigned.some((d) => d.trim().toLowerCase() === norm);
                  const count = classCountMap.get(norm) || 0;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => toggleDraftClass(c.name)}
                      className={`w-full px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                        checked
                          ? 'bg-indigo-50/80 dark:bg-indigo-950/40'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div>
                        <div className="text-sm font-bold text-slate-900 dark:text-white">
                          Kelas {c.name}
                        </div>
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          {count} siswa aktif
                        </div>
                      </div>
                      <span
                        className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                          checked
                            ? 'bg-indigo-600 border-indigo-600 text-white'
                            : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800'
                        }`}
                      >
                        {checked && <Check className="w-3.5 h-3.5" />}
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setAssignModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingAssigned}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {savingAssigned ? 'Menyimpan...' : 'Simpan Kelas Binaan'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
