import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  SlidersHorizontal,
  Download,
  X,
  Save,
  ArrowRight,
  ClipboardCheck,
  Award,
  CalendarClock,
} from 'lucide-react';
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
  averageNumbers,
  buildScoreDistribution,
  calculateStudentGradeSummary,
  downloadCsvFile,
  getClassUhColumns,
  getStudentUhScores,
  sortStudentsAlphabetically,
} from '../utils/calculations';
import {
  createSafeId,
  LEGACY_SUMMATIVE_UH_KEY,
  SUMMATIVE_UH_KEY,
  type LearningMaterial,
  type LearningObjective,
  type SchoolClass,
  type Semester,
  type Student,
  type StudentGrade,
  type UserProfile,
} from '../types/edulog';
import { MaterialManagerPanel } from './MaterialManagerPanel';

interface GradebookViewProps {
  user: UserProfile;
  activeClass: SchoolClass | null;
  activeSemester?: Semester;
  students: Student[];
  tps: LearningObjective[];
  grades: StudentGrade[];
  materials?: LearningMaterial[];
  onSaveClass: (cls: SchoolClass) => Promise<void>;
  onSaveTp: (tp: LearningObjective, previousCode?: string) => Promise<boolean | void>;
  onDeleteTp: (tpId: string) => void;
  onSaveMaterial?: (material: LearningMaterial) => Promise<void>;
  onDeleteMaterial?: (materialId: string) => void;
  onSaveGrade: (grade: StudentGrade) => Promise<void>;
  notify: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
}

export function GradebookView({
  user,
  activeClass,
  activeSemester,
  students,
  tps,
  grades,
  materials = [],
  onSaveClass,
  onSaveTp,
  onDeleteTp,
  onSaveMaterial,
  onDeleteMaterial,
  onSaveGrade,
  notify,
}: GradebookViewProps) {
  const effectiveSemester: Semester = activeSemester || activeClass?.semester || 'Ganjil';
  const [viewMode, setViewMode] = useState<'formative' | 'summative' | 'summary' | 'tp'>(
    'formative',
  );
  const [activeTpId, setActiveTpId] = useState<string>('');
  const [materialFilter, setMaterialFilter] = useState<string>('all');
  const [tpModalOpen, setTpModalOpen] = useState(false);
  const [editingTp, setEditingTp] = useState<LearningObjective | null>(null);
  const [weightsOpen, setWeightsOpen] = useState(false);

  // Add/Remove Ulangan Harian (UH) modal state
  const [uhModalOpen, setUhModalOpen] = useState(false);
  const [newUhName, setNewUhName] = useState('');
  const [uhToDelete, setUhToDelete] = useState<string | null>(null);

  // TP Form
  const [tpCode, setTpCode] = useState('');
  const [tpDesc, setTpDesc] = useState('');
  const [tpWeight, setTpWeight] = useState(30);
  const [tpFormativeCols, setTpFormativeCols] = useState('Kuis 1, Tugas 1');
  const [tpMaterialIds, setTpMaterialIds] = useState<string[]>([]);

  // Weights Form
  const [wFormative, setWFormative] = useState(activeClass?.weights.formativeWeight ?? 40);
  const [wSummative, setWSummative] = useState(activeClass?.weights.summativeWeight ?? 60);
  const [wUseStsSas, setWUseStsSas] = useState(activeClass?.weights.useStsSas ?? false);
  const [wSts, setWSts] = useState(activeClass?.weights.stsWeight ?? 15);
  const [wSas, setWSas] = useState(activeClass?.weights.sasWeight ?? 25);
  const [wKktp, setWKktp] = useState(activeClass?.kktp ?? 75);

  const sortedStudents = useMemo(() => sortStudentsAlphabetically(students), [students]);

  const gradeMap = useMemo(() => new Map(grades.map((g) => [g.studentId, g])), [grades]);

  const buildGradeDocId = (classId: string, studentId: string): string => {
    if (activeClass && effectiveSemester === activeClass.semester) {
      return `${classId}_${studentId}`;
    }
    return `${classId}_${studentId}_${effectiveSemester.toLowerCase()}`;
  };

  // Synchronous latest-grade cache prevents rapid Tab/switch edits from overwriting earlier scores.
  // Strictly scoped to (activeClass.id, effectiveSemester) so switching semester NEVER leaks scores.
  const latestGradesRef = useRef<Map<string, StudentGrade>>(new Map());
  const cacheScopeRef = useRef<string>('');
  const currentScopeKey = `${activeClass?.id || ''}__${effectiveSemester}`;
  if (cacheScopeRef.current !== currentScopeKey) {
    cacheScopeRef.current = currentScopeKey;
    latestGradesRef.current = new Map();
  }

  useEffect(() => {
    setActiveTpId('');
    setMaterialFilter('all');
  }, [activeClass?.id, effectiveSemester]);

  useEffect(() => {
    const next = new Map<string, StudentGrade>();
    grades.forEach((g) => {
      const local = latestGradesRef.current.get(g.studentId);
      if (
        local &&
        local.id === g.id &&
        local.classId === g.classId &&
        (local.updatedAt || '').localeCompare(g.updatedAt || '') > 0
      ) {
        next.set(g.studentId, local);
      } else {
        next.set(g.studentId, g);
      }
    });
    latestGradesRef.current.forEach((local, studentId) => {
      if (
        !next.has(studentId) &&
        activeClass &&
        local.classId === activeClass.id &&
        local.id === buildGradeDocId(activeClass.id, studentId)
      ) {
        next.set(studentId, local);
      }
    });
    latestGradesRef.current = next;
  }, [grades, activeClass, effectiveSemester]);

  const currentTp = useMemo(
    () => tps.find((t) => t.id === activeTpId) || tps[0] || null,
    [tps, activeTpId],
  );

  const semesterMaterials = useMemo(
    () =>
      materials.filter(
        (m) => (m.semester || activeClass?.semester || 'Genap') === effectiveSemester,
      ),
    [materials, activeClass?.semester, effectiveSemester],
  );

  const materialMap = useMemo(
    () => new Map(semesterMaterials.map((m) => [m.id, m])),
    [semesterMaterials],
  );

  const filteredTpsForTab = useMemo(() => {
    if (materialFilter === 'all') return tps;
    if (materialFilter === 'unlinked') {
      return tps.filter((tp) => !tp.materialIds || tp.materialIds.length === 0);
    }
    return tps.filter(
      (tp) => Array.isArray(tp.materialIds) && tp.materialIds.includes(materialFilter),
    );
  }, [tps, materialFilter]);

  const uhColumns = useMemo(
    () => (activeClass ? getClassUhColumns(activeClass) : []),
    [activeClass],
  );

  const summaries = useMemo(() => {
    if (!activeClass) return [];
    return sortedStudents.map((stu) => ({
      student: stu,
      summary: calculateStudentGradeSummary(activeClass, stu, tps, gradeMap.get(stu.id)),
    }));
  }, [activeClass, sortedStudents, tps, gradeMap]);

  const distribution = useMemo(
    () => buildScoreDistribution(summaries.map((x) => x.summary.finalScore)),
    [summaries],
  );

  const summativeStats = useMemo(() => {
    const classUhAvg = averageNumbers(summaries.map((x) => x.summary.uhAvg));
    const classStsAvg = averageNumbers(summaries.map((x) => x.summary.stsScore));
    const classSasAvg = averageNumbers(summaries.map((x) => x.summary.sasScore));
    const stsCount = summaries.filter((x) => x.summary.stsScore !== null).length;
    const sasCount = summaries.filter((x) => x.summary.sasScore !== null).length;
    return { classUhAvg, classStsAvg, classSasAvg, stsCount, sasCount };
  }, [summaries]);

  if (!activeClass) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center text-sm text-slate-500">
        Pilih atau buat kelas terlebih dahulu di menu Kelas & Siswa.
      </div>
    );
  }

  const openWeightsModal = () => {
    setWFormative(activeClass.weights.formativeWeight);
    setWSummative(activeClass.weights.summativeWeight);
    setWUseStsSas(activeClass.weights.useStsSas);
    setWSts(activeClass.weights.stsWeight);
    setWSas(activeClass.weights.sasWeight);
    setWKktp(activeClass.kktp);
    setWeightsOpen(true);
  };

  const submitWeights = async (e: FormEvent) => {
    e.preventDefault();
    await onSaveClass({
      ...activeClass,
      kktp: Math.max(0, Math.min(100, Number(wKktp) || 75)),
      weights: {
        ...activeClass.weights,
        formativeWeight: Math.max(0, Number(wFormative) || 0),
        summativeWeight: Math.max(0, Number(wSummative) || 0),
        useStsSas: wUseStsSas,
        stsWeight: wUseStsSas ? Math.max(0, Number(wSts) || 0) : 0,
        sasWeight: wUseStsSas ? Math.max(0, Number(wSas) || 0) : 0,
        dailyTestColumns: getClassUhColumns(activeClass),
      },
      updatedAt: new Date().toISOString(),
    });
    setWeightsOpen(false);
  };

  // Dynamic Ulangan Harian (UH) column management
  const openAddUhModal = () => {
    let nextNum = uhColumns.length + 1;
    const existingLower = new Set(uhColumns.map((c) => c.trim().toLowerCase()));
    while (existingLower.has(`uh ${nextNum}`)) {
      nextNum += 1;
    }
    setNewUhName(`UH ${nextNum}`);
    setUhModalOpen(true);
  };

  const submitAddUh = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = newUhName.trim().slice(0, 30);
    if (!cleaned) {
      notify('warning', 'Nama kolom Ulangan Harian wajib diisi.');
      return;
    }
    if (uhColumns.length >= 20) {
      notify('warning', 'Maksimal 20 kolom Ulangan Harian per kelas.');
      return;
    }
    if (uhColumns.some((c) => c.trim().toLowerCase() === cleaned.toLowerCase())) {
      notify('warning', `Kolom "${cleaned}" sudah ada. Gunakan nama lain.`);
      return;
    }
    const nextCols = [...uhColumns, cleaned];
    await onSaveClass({
      ...activeClass,
      weights: {
        ...activeClass.weights,
        dailyTestColumns: nextCols,
      },
      updatedAt: new Date().toISOString(),
    });
    setUhModalOpen(false);
    notify('success', `Kolom "${cleaned}" berhasil ditambahkan.`);
  };

  const confirmDeleteUh = async () => {
    if (!uhToDelete) return;
    if (uhColumns.length <= 1) {
      setUhToDelete(null);
      notify('warning', 'Minimal harus ada 1 kolom Ulangan Harian.');
      return;
    }
    const nextCols = uhColumns.filter((c) => c !== uhToDelete);
    await onSaveClass({
      ...activeClass,
      weights: {
        ...activeClass.weights,
        dailyTestColumns: nextCols,
      },
      updatedAt: new Date().toISOString(),
    });
    notify('info', `Kolom "${uhToDelete}" dihapus dari Ulangan Harian.`);
    setUhToDelete(null);
  };

  const openAddTp = () => {
    setEditingTp(null);
    setTpCode(`TP-${tps.length + 1}`);
    setTpDesc('');
    setTpWeight(Math.round(100 / Math.max(1, tps.length + 1)));
    setTpFormativeCols('Kuis 1, LKPD 1');
    setTpMaterialIds(
      materialFilter !== 'all' && materialFilter !== 'unlinked' ? [materialFilter] : [],
    );
    setTpModalOpen(true);
  };

  const openEditTp = (tp: LearningObjective) => {
    setEditingTp(tp);
    setTpCode(tp.code);
    setTpDesc(tp.description);
    setTpWeight(tp.weight);
    setTpFormativeCols(tp.formativeColumns.join(', '));
    setTpMaterialIds(Array.isArray(tp.materialIds) ? [...tp.materialIds] : []);
    setTpModalOpen(true);
  };

  const submitTp = async (e: FormEvent) => {
    e.preventDefault();
    if (!tpCode.trim() || !tpDesc.trim()) {
      notify('warning', 'Kode dan deskripsi TP wajib diisi.');
      return;
    }
    const formativeColumns = tpFormativeCols
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 10);
    const trimmedCode = tpCode.trim();
    const normCode = trimmedCode.toLowerCase();
    const hasDuplicateCode = tps.some(
      (t) => t.id !== editingTp?.id && t.code.trim().toLowerCase() === normCode,
    );
    if (hasDuplicateCode) {
      notify(
        'warning',
        `Kode ${trimmedCode} sudah ada di Bank TP Anda. Gunakan kode lain atau edit TP tersebut.`,
      );
      return;
    }

    const now = new Date().toISOString();
    const cleanedMaterialIds = tpMaterialIds.filter((id) => materialMap.has(id)).slice(0, 20);
    const materialSummary = cleanedMaterialIds
      .map((id) => materialMap.get(id)?.name || '')
      .filter(Boolean)
      .join(', ')
      .slice(0, 300);
    const payload: LearningObjective = editingTp
      ? {
          ...editingTp,
          code: trimmedCode,
          description: tpDesc.trim(),
          weight: Math.max(1, Math.min(100, Number(tpWeight) || 25)),
          formativeColumns: formativeColumns.length ? formativeColumns : ['Tugas 1'],
          summativeColumns: editingTp.summativeColumns,
          materialIds: cleanedMaterialIds,
          ...(materialSummary ? { material: materialSummary } : { material: editingTp.material || '' }),
          updatedAt: now,
        }
      : {
          id: createSafeId('tp'),
          ownerId: user.uid,
          classId: activeClass.id,
          code: trimmedCode,
          description: tpDesc.trim(),
          weight: Math.max(1, Math.min(100, Number(tpWeight) || 25)),
          formativeColumns: formativeColumns.length ? formativeColumns : ['Tugas 1'],
          summativeColumns: [],
          semester: effectiveSemester,
          materialIds: cleanedMaterialIds,
          ...(materialSummary ? { material: materialSummary } : {}),
          createdAt: now,
          updatedAt: now,
        };
    await onSaveTp(payload, editingTp?.code);
    setActiveTpId(payload.id);
    setTpModalOpen(false);
  };

  const updateScore = async (
    student: Student,
    tpId: string,
    kind: 'formative' | 'summative',
    column: string,
    rawVal: string,
  ) => {
    const parsed = rawVal.trim() === '' ? null : Math.max(0, Math.min(100, Number(rawVal)));
    if (rawVal.trim() !== '' && Number.isNaN(parsed)) return;

    const expectedId = buildGradeDocId(activeClass.id, student.id);
    const cached = latestGradesRef.current.get(student.id);
    const existing: StudentGrade =
      (cached && cached.id === expectedId ? cached : null) ||
      gradeMap.get(student.id) || {
        id: expectedId,
        ownerId: user.uid,
        classId: activeClass.id,
        studentId: student.id,
        tpScores: {},
        sts: null,
        sas: null,
        updatedAt: new Date().toISOString(),
      };

    const prevTp =
      tpId === SUMMATIVE_UH_KEY
        ? { formative: {}, summative: { ...getStudentUhScores(existing) } }
        : existing.tpScores[tpId] || { formative: {}, summative: {} };
    const cleanTpScores = { ...existing.tpScores };
    if (LEGACY_SUMMATIVE_UH_KEY in cleanTpScores) {
      delete cleanTpScores[LEGACY_SUMMATIVE_UH_KEY];
    }
    const nextGrade: StudentGrade = {
      ...existing,
      tpScores: {
        ...cleanTpScores,
        [tpId]: {
          ...prevTp,
          [kind]: {
            ...prevTp[kind],
            [column]: parsed,
          },
        },
      },
      updatedAt: new Date().toISOString(),
    };
    latestGradesRef.current.set(student.id, nextGrade);
    await onSaveGrade(nextGrade);
  };

  const updateExamScore = async (student: Student, field: 'sts' | 'sas', rawVal: string) => {
    const parsed = rawVal.trim() === '' ? null : Math.max(0, Math.min(100, Number(rawVal)));
    if (rawVal.trim() !== '' && Number.isNaN(parsed)) return;
    const expectedId = buildGradeDocId(activeClass.id, student.id);
    const cached = latestGradesRef.current.get(student.id);
    const existing: StudentGrade =
      (cached && cached.id === expectedId ? cached : null) ||
      gradeMap.get(student.id) || {
        id: expectedId,
        ownerId: user.uid,
        classId: activeClass.id,
        studentId: student.id,
        tpScores: {},
        sts: null,
        sas: null,
        updatedAt: new Date().toISOString(),
      };
    const nextGrade: StudentGrade = {
      ...existing,
      [field]: parsed,
      updatedAt: new Date().toISOString(),
    };
    latestGradesRef.current.set(student.id, nextGrade);
    await onSaveGrade(nextGrade);
  };

  const handleExportCsv = () => {
    const headers = [
      'NIS',
      'Nama Siswa',
      'Rata Formatif',
      ...uhColumns,
      'Rata UH',
      'STS',
      'SAS',
      'Rata Sumatif',
      'Nilai Akhir',
      'Predikat',
      'Status KKTP',
      'Deskripsi Capaian Kompetensi',
    ];
    const rows = summaries.map(({ student, summary }) => {
      const g = gradeMap.get(student.id);
      const uhMap = getStudentUhScores(g);
      return [
        student.nis,
        student.name,
        summary.formativeOverall ?? '',
        ...uhColumns.map((col) => uhMap?.[col] ?? ''),
        summary.uhAvg ?? '',
        summary.stsScore ?? '',
        summary.sasScore ?? '',
        summary.summativeOverall ?? '',
        summary.finalScore ?? '',
        summary.predicate,
        summary.isComplete ? 'Tuntas' : 'Perlu Bimbingan',
        summary.competencyDescription,
      ];
    });
    downloadCsvFile(`nilai_${activeClass.name}.csv`, headers, rows);
    notify('success', 'Daftar nilai berhasil diekspor ke CSV.');
  };

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-xl w-fit max-w-full overflow-x-auto">
          {(
            [
              {
                id: 'formative',
                label: 'Penilaian Formatif',
                activeCls:
                  'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm',
              },
              {
                id: 'summative',
                label: 'Penilaian Sumatif',
                activeCls:
                  'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-sm',
              },
              {
                id: 'summary',
                label: 'Nilai Akhir & Grafik',
                activeCls: 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm',
              },
              {
                id: 'tp',
                label: `Kelola TP (${tps.length})`,
                activeCls: 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm',
              },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setViewMode(t.id)}
              className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer whitespace-nowrap ${
                viewMode === t.id ? t.activeCls : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center px-3 py-1.5 rounded-xl text-xs font-bold border ${
              effectiveSemester === 'Ganjil'
                ? 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800'
                : 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800'
            }`}
          >
            Semester {effectiveSemester}
          </span>
          <button
            onClick={openWeightsModal}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Bobot & KKTP ({activeClass.kktp})
          </button>
          <button
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
        </div>
      </div>

      {/* Mode content keyed by class+semester so ScoreInputCell drafts never bleed across semesters */}
      <div key={`${activeClass.id}__${effectiveSemester}`} className="space-y-5">
      {/* Mode 1: Focused Formative Assessment per TP */}
      {viewMode === 'formative' && (
        <div className="space-y-4">
          {tps.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-8 text-center space-y-3">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                Belum ada Tujuan Pembelajaran (TP) untuk Semester {effectiveSemester}.
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Data nilai dan TP Semester Ganjil dan Genap dipisahkan secara ketat agar pengisian nilai tetap fokus dan tidak tercampur.
              </p>
              <button
                onClick={openAddTp}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Tambah TP Semester {effectiveSemester}
              </button>
            </div>
          ) : (
            <>
              {/* TP Selector Tabs */}
              <div className="flex flex-wrap items-center gap-2">
                {tps.map((tp) => (
                  <button
                    key={tp.id}
                    onClick={() => setActiveTpId(tp.id)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                      currentTp?.id === tp.id
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-indigo-400'
                    }`}
                  >
                    {tp.code} ({tp.weight}%)
                  </button>
                ))}
                <button
                  onClick={openAddTp}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:border-indigo-400 hover:text-indigo-600 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Tambah TP
                </button>
              </div>

              {currentTp && (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                  <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-gradient-to-r from-indigo-50/70 via-white to-violet-50/50 dark:from-indigo-950/35 dark:via-slate-900 dark:to-violet-950/20">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-bold">
                        <span className="text-indigo-700 dark:text-indigo-300">
                          Asesmen Formatif · {currentTp.code} · Bobot {currentTp.weight}%
                        </span>
                        <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-slate-600 dark:text-slate-400 font-semibold">
                          Kelas {activeClass.name}
                        </span>
                      </div>
                      <p className="text-sm font-medium text-slate-800 dark:text-slate-200 mt-0.5">
                        {currentTp.description}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditTp(currentTp)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 hover:bg-indigo-50 dark:hover:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Edit TP
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewMode('summative')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <span>Penilaian Sumatif</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Desktop Formative Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400 font-semibold">
                        <tr>
                          <th className="py-3 px-4 text-left w-10">No</th>
                          <th className="py-3 px-4 text-left min-w-[220px]">Nama Siswa</th>
                          {currentTp.formativeColumns.map((col) => (
                            <th
                              key={`f-${col}`}
                              className="py-3 px-2 text-center text-indigo-600 dark:text-indigo-400"
                            >
                              {col}
                            </th>
                          ))}
                          <th className="py-3 px-3 text-center bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300">
                            Rata F (TP)
                          </th>
                          <th className="py-3 px-3 text-center">Rata F Kelas</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                        {summaries.map(({ student, summary }, idx) => {
                          const g = gradeMap.get(student.id);
                          const tpEntry = g?.tpScores?.[currentTp.id];
                          const tpCalc = summary.perTp.find((p) => p.tpId === currentTp.id);
                          return (
                            <tr
                              key={student.id}
                              className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30"
                            >
                              <td className="py-2.5 px-4 font-mono text-xs text-slate-500">
                                {idx + 1}
                              </td>
                              <td className="py-2.5 px-4">
                                <div className="font-semibold text-slate-900 dark:text-white text-sm">
                                  {student.name}
                                </div>
                                <div className="text-[11px] font-mono text-slate-400">
                                  {student.nis}
                                </div>
                              </td>
                              {currentTp.formativeColumns.map((col) => (
                                <td key={`f-${col}`} className="py-2 px-1.5 text-center">
                                  <ScoreInputCell
                                    key={`${student.id}-${currentTp.id}-f-${col}`}
                                    value={tpEntry?.formative?.[col] ?? null}
                                    onCommit={(val) =>
                                      updateScore(
                                        student,
                                        currentTp.id,
                                        'formative',
                                        col,
                                        val,
                                      )
                                    }
                                    className="w-20 px-2 py-1.5 text-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                  />
                                </td>
                              ))}
                              <td
                                className={`py-2.5 px-3 text-center font-mono text-xs font-extrabold bg-indigo-50/40 dark:bg-indigo-950/20 ${
                                  tpCalc?.formativeAvg !== null &&
                                  tpCalc?.formativeAvg !== undefined
                                    ? tpCalc.formativeAvg >= activeClass.kktp
                                      ? 'text-indigo-700 dark:text-indigo-300'
                                      : 'text-rose-600 dark:text-rose-400'
                                    : 'text-slate-400'
                                }`}
                              >
                                {tpCalc?.formativeAvg ?? '-'}
                              </td>
                              <td className="py-2.5 px-3 text-center font-mono text-xs font-bold text-slate-700 dark:text-slate-300">
                                {summary.formativeOverall ?? '-'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Formative Cards */}
                  <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                    {summaries.map(({ student, summary }) => {
                      const g = gradeMap.get(student.id);
                      const tpEntry = g?.tpScores?.[currentTp.id];
                      const tpCalc = summary.perTp.find((p) => p.tpId === currentTp.id);
                      return (
                        <div key={student.id} className="p-4 space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <div className="text-sm font-bold text-slate-900 dark:text-white">
                                {student.name}
                              </div>
                              <div className="text-[11px] font-mono text-slate-400">
                                {student.nis}
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="text-[10px] text-slate-400">Rata F (TP)</div>
                              <div
                                className={`font-mono text-base font-extrabold tabular-nums ${
                                  tpCalc?.formativeAvg !== null &&
                                  (tpCalc?.formativeAvg ?? 0) < activeClass.kktp
                                    ? 'text-rose-600'
                                    : 'text-indigo-600 dark:text-indigo-400'
                                }`}
                              >
                                {tpCalc?.formativeAvg ?? '-'}
                              </div>
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            {currentTp.formativeColumns.map((col) => (
                              <label key={`mf-${col}`} className="text-[11px] text-slate-500">
                                {col}
                                <ScoreInputCell
                                  key={`m-${student.id}-${currentTp.id}-f-${col}`}
                                  value={tpEntry?.formative?.[col] ?? null}
                                  onCommit={(val) =>
                                    updateScore(
                                      student,
                                      currentTp.id,
                                      'formative',
                                      col,
                                      val,
                                    )
                                  }
                                  className="mt-1 w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs"
                                />
                              </label>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Mode 2: Dedicated Summative Assessment (UH dynamic + fixed STS + fixed SAS) */}
      {viewMode === 'summative' && (
        <div className="space-y-4">
          {/* 3-Component Summative Overview Strip */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* 1. Ulangan Harian (Dinamis) */}
            <div className="rounded-2xl border border-emerald-200/80 dark:border-emerald-800/60 bg-gradient-to-br from-emerald-50 via-white to-teal-50/70 dark:from-emerald-950/50 dark:via-slate-900 dark:to-teal-950/25 p-4 flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                  <ClipboardCheck className="w-4 h-4 shrink-0" />
                  <span>1. Ulangan Harian (UH)</span>
                </div>
                <div className="font-display text-2xl font-extrabold text-emerald-950 dark:text-emerald-100 tabular-nums">
                  {uhColumns.length} Kolom
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                  Dinamis · Rata kelas: <strong>{summativeStats.classUhAvg ?? '-'}</strong>
                </div>
              </div>
              <button
                type="button"
                onClick={openAddUhModal}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah UH
              </button>
            </div>

            {/* 2. Sumatif Tengah Semester (Tetap - 1x) */}
            <div className="rounded-2xl border border-sky-200/80 dark:border-sky-800/60 bg-gradient-to-br from-sky-50 via-white to-cyan-50/70 dark:from-sky-950/50 dark:via-slate-900 dark:to-cyan-950/25 p-4 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-bold text-sky-700 dark:text-sky-300">
                <CalendarClock className="w-4 h-4 shrink-0" />
                <span>2. Sumatif Tengah Semester (STS)</span>
              </div>
              <div className="font-display text-2xl font-extrabold text-sky-950 dark:text-sky-100 tabular-nums">
                {summativeStats.classStsAvg ?? '-'}
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                Tetap (1× penilaian) · {summativeStats.stsCount}/{sortedStudents.length} siswa dinilai
              </div>
            </div>

            {/* 3. Sumatif Akhir Semester (Tetap - 1x) */}
            <div className="rounded-2xl border border-violet-200/80 dark:border-violet-800/60 bg-gradient-to-br from-violet-50 via-white to-fuchsia-50/70 dark:from-violet-950/50 dark:via-slate-900 dark:to-fuchsia-950/25 p-4 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-bold text-violet-700 dark:text-violet-300">
                <Award className="w-4 h-4 shrink-0" />
                <span>3. Sumatif Akhir Semester (SAS)</span>
              </div>
              <div className="font-display text-2xl font-extrabold text-violet-950 dark:text-violet-100 tabular-nums">
                {summativeStats.classSasAvg ?? '-'}
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                Tetap (1× penilaian) · {summativeStats.sasCount}/{sortedStudents.length} siswa dinilai
              </div>
            </div>
          </div>

          {/* Dedicated Summative Table */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-gradient-to-r from-emerald-50/70 via-white to-sky-50/50 dark:from-emerald-950/35 dark:via-slate-900 dark:to-sky-950/20">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Penilaian Sumatif — Kelas {activeClass.name}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Nilai tersimpan otomatis saat berpindah kolom. Komponen kosong tidak menurunkan rata-rata sementara siswa.
                </p>
              </div>
              <button
                type="button"
                onClick={openAddUhModal}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-semibold cursor-pointer w-fit shrink-0"
              >
                <Plus className="w-3.5 h-3.5" /> Tambah Ulangan Harian
              </button>
            </div>

            {/* Desktop Grouped Summative Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-xs font-semibold">
                  <tr>
                    <th
                      rowSpan={2}
                      className="py-2.5 px-4 text-left w-10 bg-slate-50 dark:bg-slate-800/60 text-slate-500 border-b border-slate-200 dark:border-slate-700"
                    >
                      No
                    </th>
                    <th
                      rowSpan={2}
                      className="py-2.5 px-4 text-left min-w-[210px] bg-slate-50 dark:bg-slate-800/60 text-slate-500 border-b border-slate-200 dark:border-slate-700"
                    >
                      Nama Siswa
                    </th>
                    <th
                      colSpan={uhColumns.length + 1}
                      className="py-2 px-3 text-center bg-emerald-100/70 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-l border-r border-b border-emerald-200 dark:border-emerald-800/70"
                    >
                      Ulangan Harian (Dinamis — Jumlah Bisa Ditambah)
                    </th>
                    <th
                      colSpan={2}
                      className="py-2 px-3 text-center bg-sky-100/70 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 border-r border-b border-sky-200 dark:border-sky-800/70"
                    >
                      Penilaian Tetap (1×)
                    </th>
                    <th
                      rowSpan={2}
                      className="py-2.5 px-3 text-center bg-teal-50/80 dark:bg-teal-950/40 text-teal-800 dark:text-teal-300 border-b border-slate-200 dark:border-slate-700"
                    >
                      Rata Sumatif
                    </th>
                    <th
                      rowSpan={2}
                      className="py-2.5 px-3 text-center bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700"
                    >
                      NA Kelas
                    </th>
                  </tr>
                  <tr className="text-[11px]">
                    {uhColumns.map((col) => (
                      <th
                        key={`uh-h-${col}`}
                        className="py-2 px-2 text-center bg-emerald-50/60 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border-l border-b border-emerald-100 dark:border-emerald-900/50 whitespace-nowrap"
                      >
                        <div className="inline-flex items-center gap-1">
                          <span>{col}</span>
                          {uhColumns.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setUhToDelete(col)}
                              title={`Hapus kolom ${col}`}
                              aria-label={`Hapus kolom ${col}`}
                              className="p-0.5 rounded text-emerald-600/60 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer transition-colors"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </th>
                    ))}
                    <th className="py-2 px-2.5 text-center bg-emerald-100/50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 border-l border-r border-b border-emerald-200 dark:border-emerald-800/60 whitespace-nowrap">
                      Rata UH
                    </th>
                    <th className="py-2 px-3 text-center bg-sky-50/70 dark:bg-sky-950/35 text-sky-700 dark:text-sky-300 border-b border-sky-100 dark:border-sky-900/50 whitespace-nowrap">
                      STS
                    </th>
                    <th className="py-2 px-3 text-center bg-violet-50/70 dark:bg-violet-950/35 text-violet-700 dark:text-violet-300 border-r border-b border-violet-100 dark:border-violet-900/50 whitespace-nowrap">
                      SAS
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                  {summaries.map(({ student, summary }, idx) => {
                    const g = gradeMap.get(student.id);
                    const uhMap = getStudentUhScores(g);
                    return (
                      <tr
                        key={student.id}
                        className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30"
                      >
                        <td className="py-2.5 px-4 font-mono text-xs text-slate-500">{idx + 1}</td>
                        <td className="py-2.5 px-4">
                          <div className="font-semibold text-slate-900 dark:text-white text-sm">
                            {student.name}
                          </div>
                          <div className="text-[11px] font-mono text-slate-400">{student.nis}</div>
                        </td>
                        {uhColumns.map((col) => (
                          <td
                            key={`uh-c-${col}`}
                            className="py-2 px-1.5 text-center border-l border-slate-100 dark:border-slate-800/70"
                          >
                            <ScoreInputCell
                              key={`uh-${activeClass.id}-${student.id}-${col}`}
                              value={uhMap?.[col] ?? null}
                              onCommit={(val) =>
                                updateScore(
                                  student,
                                  SUMMATIVE_UH_KEY,
                                  'summative',
                                  col,
                                  val,
                                )
                              }
                              className="w-16 px-2 py-1.5 text-center rounded-lg border border-emerald-200/80 dark:border-emerald-800/60 bg-white dark:bg-slate-800 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            />
                          </td>
                        ))}
                        <td className="py-2.5 px-2.5 text-center font-mono text-xs font-bold bg-emerald-50/40 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-300 border-l border-r border-emerald-100 dark:border-emerald-900/40">
                          {summary.uhAvg ?? '-'}
                        </td>
                        <td className="py-2 px-1.5 text-center bg-sky-50/20 dark:bg-sky-950/10">
                          <ScoreInputCell
                            key={`sum-sts-${activeClass.id}-${student.id}`}
                            value={g?.sts ?? null}
                            onCommit={(val) => updateExamScore(student, 'sts', val)}
                            className="w-16 px-2 py-1.5 text-center rounded-lg border border-sky-200 dark:border-sky-800/70 bg-white dark:bg-slate-800 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-sky-500"
                          />
                        </td>
                        <td className="py-2 px-1.5 text-center bg-violet-50/20 dark:bg-violet-950/10 border-r border-slate-100 dark:border-slate-800">
                          <ScoreInputCell
                            key={`sum-sas-${activeClass.id}-${student.id}`}
                            value={g?.sas ?? null}
                            onCommit={(val) => updateExamScore(student, 'sas', val)}
                            className="w-16 px-2 py-1.5 text-center rounded-lg border border-violet-200 dark:border-violet-800/70 bg-white dark:bg-slate-800 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-violet-500"
                          />
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono text-xs font-extrabold bg-teal-50/40 dark:bg-teal-950/20 text-teal-700 dark:text-teal-300">
                          {summary.summativeOverall ?? '-'}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-center font-mono text-xs font-extrabold ${
                            summary.finalScore === null
                              ? 'text-slate-400'
                              : summary.isComplete
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {summary.finalScore ?? '-'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Summative Cards */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {summaries.map(({ student, summary }) => {
                const g = gradeMap.get(student.id);
                const uhMap = getStudentUhScores(g);
                return (
                  <div key={student.id} className="p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-slate-900 dark:text-white">
                          {student.name}
                        </div>
                        <div className="text-[11px] font-mono text-slate-400">{student.nis}</div>
                      </div>
                      <div className="flex items-center gap-3 text-right">
                        <div>
                          <div className="text-[10px] text-slate-400">Rata S</div>
                          <div className="font-mono text-sm font-bold text-teal-600 dark:text-teal-400 tabular-nums">
                            {summary.summativeOverall ?? '-'}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-400">NA</div>
                          <div
                            className={`font-mono text-base font-extrabold tabular-nums ${
                              summary.finalScore === null
                                ? 'text-slate-400'
                                : summary.isComplete
                                  ? 'text-emerald-600'
                                  : 'text-rose-600'
                            }`}
                          >
                            {summary.finalScore ?? '-'}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Ulangan Harian section */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                        <span>Ulangan Harian</span>
                        <span className="font-mono">Rata UH: {summary.uhAvg ?? '-'}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {uhColumns.map((col) => (
                          <label key={`muh-${col}`} className="text-[11px] text-slate-500">
                            <span className="flex items-center justify-between">
                              <span className="truncate">{col}</span>
                              {uhColumns.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => setUhToDelete(col)}
                                  className="text-slate-400 hover:text-rose-600 cursor-pointer"
                                  aria-label={`Hapus ${col}`}
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              )}
                            </span>
                            <ScoreInputCell
                              key={`muh-${activeClass.id}-${student.id}-${col}`}
                              value={uhMap?.[col] ?? null}
                              onCommit={(val) =>
                                updateScore(
                                  student,
                                  SUMMATIVE_UH_KEY,
                                  'summative',
                                  col,
                                  val,
                                )
                              }
                              className="mt-1 w-full px-2.5 py-2 rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-white dark:bg-slate-800 font-mono text-xs"
                            />
                          </label>
                        ))}
                      </div>
                    </div>

                    {/* Fixed STS & SAS section */}
                    <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <div className="text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                        Penilaian Tetap (1×)
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="text-[11px] text-sky-700 dark:text-sky-300">
                          STS (Tengah Semester)
                          <ScoreInputCell
                            key={`msts-${activeClass.id}-${student.id}`}
                            value={g?.sts ?? null}
                            onCommit={(val) => updateExamScore(student, 'sts', val)}
                            className="mt-1 w-full px-2.5 py-2 rounded-lg border border-sky-200 dark:border-sky-800/70 bg-white dark:bg-slate-800 font-mono text-xs text-slate-900 dark:text-white"
                          />
                        </label>
                        <label className="text-[11px] text-violet-700 dark:text-violet-300">
                          SAS (Akhir Semester)
                          <ScoreInputCell
                            key={`msas-${activeClass.id}-${student.id}`}
                            value={g?.sas ?? null}
                            onCommit={(val) => updateExamScore(student, 'sas', val)}
                            className="mt-1 w-full px-2.5 py-2 rounded-lg border border-violet-200 dark:border-violet-800/70 bg-white dark:bg-slate-800 font-mono text-xs text-slate-900 dark:text-white"
                          />
                        </label>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Mode 3: Final Grades, Competency Descriptions & Distribution Chart */}
      {viewMode === 'summary' && (
        <div className="space-y-5">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white mb-3">
              Distribusi Nilai Akhir Kelas {activeClass.name}
            </h3>
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={distribution} margin={{ top: 6, right: 12, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
                  <XAxis dataKey="range" tick={{ fontSize: 12, fill: '#64748b' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748b' }} />
                  <Tooltip />
                  <Bar dataKey="count" name="Jumlah Siswa" radius={[8, 8, 0, 0]}>
                    {distribution.map((b) => (
                      <Cell key={b.range} fill={b.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Rekap Nilai Akhir & Deskripsi Capaian Kompetensi
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                KKTP: {activeClass.kktp} · Gabungan Rata Formatif dan Penilaian Sumatif (UH, STS,
                SAS). Deskripsi otomatis merangkum TP tertinggi dan terendah.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400 font-semibold">
                  <tr>
                    <th className="py-3 px-4 text-left min-w-[180px]">Siswa</th>
                    <th className="py-3 px-2.5 text-center text-indigo-600 dark:text-indigo-400">
                      Rata F
                    </th>
                    <th className="py-3 px-2.5 text-center text-emerald-600 dark:text-emerald-400">
                      Rata UH
                    </th>
                    <th className="py-3 px-2.5 text-center text-sky-600 dark:text-sky-400">STS</th>
                    <th className="py-3 px-2.5 text-center text-violet-600 dark:text-violet-400">
                      SAS
                    </th>
                    <th className="py-3 px-2.5 text-center text-teal-600 dark:text-teal-400">
                      Rata S
                    </th>
                    <th className="py-3 px-3 text-center">NA</th>
                    <th className="py-3 px-2 text-center">Pred.</th>
                    <th className="py-3 px-4 text-left min-w-[260px]">Capaian Kompetensi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                  {summaries.map(({ student, summary }) => (
                    <tr key={student.id}>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {student.name}
                        </div>
                        <div className="text-[11px] font-mono text-slate-400">{student.nis}</div>
                      </td>
                      <td className="py-3 px-2.5 text-center font-mono text-xs">
                        {summary.formativeOverall ?? '-'}
                      </td>
                      <td className="py-3 px-2.5 text-center font-mono text-xs">
                        {summary.uhAvg ?? '-'}
                      </td>
                      <td className="py-3 px-2.5 text-center font-mono text-xs">
                        {summary.stsScore ?? '-'}
                      </td>
                      <td className="py-3 px-2.5 text-center font-mono text-xs">
                        {summary.sasScore ?? '-'}
                      </td>
                      <td className="py-3 px-2.5 text-center font-mono text-xs font-semibold">
                        {summary.summativeOverall ?? '-'}
                      </td>
                      <td
                        className={`py-3 px-3 text-center font-mono font-extrabold ${
                          summary.finalScore === null
                            ? 'text-slate-400'
                            : summary.isComplete
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {summary.finalScore ?? '-'}
                      </td>
                      <td className="py-3 px-2 text-center font-bold text-xs">
                        {summary.predicate}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        <span
                          className={`font-semibold mr-1.5 ${
                            summary.isComplete
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {summary.finalScore === null
                            ? ''
                            : summary.isComplete
                              ? '[Tuntas]'
                              : '[Remedial]'}
                        </span>
                        {summary.competencyDescription}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Mode 4: Unified TP Bank */}
      {viewMode === 'tp' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Bank Tujuan Pembelajaran (Seluruh Kelas)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Cukup kelola TP sekali di sini — setiap TP yang ditambah, diubah, atau dihapus
                otomatis terbaca di seluruh kelas yang Anda ampu. Penilaian Ulangan Harian, STS,
                dan SAS dilakukan di tab <strong>Penilaian Sumatif</strong>.
              </p>
            </div>
            <button
              onClick={openAddTp}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer shrink-0 w-fit"
            >
              <Plus className="w-4 h-4" /> Tambah TP
            </button>
          </div>

          <MaterialManagerPanel
            user={user}
            activeClass={activeClass}
            materials={semesterMaterials}
            tps={tps}
            academicYear={activeClass.academicYear}
            semester={effectiveSemester}
            selectedMaterialFilter={materialFilter}
            onSelectMaterialFilter={setMaterialFilter}
            onSaveMaterial={onSaveMaterial}
            onDeleteMaterial={onDeleteMaterial}
            notify={notify}
          />

          {tps.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-8 text-center space-y-3">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                Belum ada Tujuan Pembelajaran (TP) untuk Semester {effectiveSemester}.
              </p>
              <button
                onClick={openAddTp}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Tambah TP Semester {effectiveSemester}
              </button>
            </div>
          ) : filteredTpsForTab.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-8 text-center space-y-3">
              <p className="text-sm text-slate-600 dark:text-slate-400">
                {materialFilter === 'unlinked'
                  ? 'Semua TP sudah terhubung dengan materi pembelajaran.'
                  : 'Belum ada TP yang dihubungkan dengan materi ini. Edit TP atau tambah TP baru lalu centang materi terkait.'}
              </p>
              <button
                type="button"
                onClick={() => setMaterialFilter('all')}
                className="px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                Tampilkan Semua TP
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredTpsForTab.map((tp) => {
                const linkedMats = (tp.materialIds || [])
                  .map((id) => materialMap.get(id))
                  .filter((m): m is LearningMaterial => Boolean(m));
                return (
                  <div
                    key={tp.id}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
                          {tp.code} · Bobot {tp.weight}%
                        </div>
                        <p className="text-sm font-medium text-slate-900 dark:text-white mt-1 leading-relaxed">
                          {tp.description}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditTp(tp)}
                          title="Edit TP"
                          aria-label={`Edit ${tp.code}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteTp(tp.id)}
                          title="Hapus TP"
                          aria-label={`Hapus ${tp.code}`}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {linkedMats.length > 0 ? (
                        linkedMats.map((m) => (
                          <span
                            key={m.id}
                            className="inline-flex items-center px-2 py-0.5 rounded-md bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-900 text-[11px] font-semibold text-sky-700 dark:text-sky-300"
                          >
                            {m.name}
                          </span>
                        ))
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                          Belum terhubung materi
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
                      Kolom Formatif:{' '}
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {tp.formativeColumns.join(', ')}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
      </div>

      {/* Add Ulangan Harian Modal */}
      {uhModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px]">
          <form
            onSubmit={submitAddUh}
            className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold">Tambah Ulangan Harian</h3>
              <button
                type="button"
                onClick={() => setUhModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">
                Nama Kolom Ulangan Harian
              </label>
              <input
                value={newUhName}
                maxLength={30}
                onChange={(e) => setNewUhName(e.target.value)}
                placeholder="Contoh: UH 3 atau UH Bab 2"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                autoFocus
                required
              />
              <p className="mt-1.5 text-[11px] text-slate-500">
                Kolom ini akan ditambahkan untuk seluruh siswa di Kelas {activeClass.name}.
              </p>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setUhModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Tambah
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete UH Confirm Modal */}
      {uhToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px]">
          <div className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl">
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Hapus Kolom &quot;{uhToDelete}&quot;?
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Kolom ini tidak lagi ditampilkan dan tidak dihitung dalam rata-rata Ulangan Harian
              kelas {activeClass.name}. Kolom STS dan SAS tetap aman.
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setUhToDelete(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={confirmDeleteUh}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold cursor-pointer"
              >
                Hapus Kolom
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TP Modal */}
      {tpModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px]">
          <form
            onSubmit={submitTp}
            className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-bold">
                  {editingTp ? 'Edit Tujuan Pembelajaran' : 'Tambah Tujuan Pembelajaran'}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Perubahan otomatis berlaku untuk seluruh kelas yang Anda ampu.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTpModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="block text-xs font-semibold mb-1">Kode TP</label>
                <input
                  value={tpCode}
                  onChange={(e) => setTpCode(e.target.value)}
                  placeholder="TP-8.1"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Bobot (%)</label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={tpWeight}
                  onChange={(e) => setTpWeight(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Deskripsi TP</label>
              <textarea
                rows={3}
                value={tpDesc}
                onChange={(e) => setTpDesc(e.target.value)}
                placeholder="Peserta didik mampu..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">
                Kolom Asesmen Formatif (pisahkan dengan koma)
              </label>
              <input
                value={tpFormativeCols}
                onChange={(e) => setTpFormativeCols(e.target.value)}
                placeholder="Kuis 1, LKPD 1, Observasi"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
              <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                Penilaian sumatif (Ulangan Harian, STS, dan SAS) dikelola terpisah di tab{' '}
                <strong>Penilaian Sumatif</strong>.
              </p>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">
                Hubungkan ke Materi Pembelajaran (bisa pilih lebih dari satu)
              </label>
              {semesterMaterials.length === 0 ? (
                <p className="text-[11px] text-slate-500 bg-slate-50 dark:bg-slate-800/60 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2">
                  Belum ada materi terdaftar untuk Semester {effectiveSemester}. Tambahkan materi terlebih dahulu di panel <strong>Kelola Materi Pembelajaran</strong> pada tab Kelola TP.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-36 overflow-y-auto p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40">
                  {semesterMaterials.map((m) => {
                    const checked = tpMaterialIds.includes(m.id);
                    return (
                      <label
                        key={m.id}
                        className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition-colors ${
                          checked
                            ? 'bg-indigo-100/80 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-200 font-semibold'
                            : 'hover:bg-white dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setTpMaterialIds((prev) =>
                              prev.includes(m.id)
                                ? prev.filter((id) => id !== m.id)
                                : [...prev, m.id],
                            )
                          }
                          className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                        />
                        <span className="truncate">{m.name}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setTpModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold cursor-pointer"
              >
                <Save className="w-4 h-4" /> Simpan TP
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Weights Modal */}
      {weightsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px]">
          <form
            onSubmit={submitWeights}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl"
          >
            <h3 className="font-display text-lg font-bold">Pengaturan Bobot & KKTP</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Bobot Formatif (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={wFormative}
                  onChange={(e) => setWFormative(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Bobot Sumatif (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={wSummative}
                  onChange={(e) => setWSummative(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Batas Tuntas / KKTP</label>
              <input
                type="number"
                min={0}
                max={100}
                value={wKktp}
                onChange={(e) => setWKktp(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
              />
            </div>
            <label className="flex items-start gap-2 text-sm font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={wUseStsSas}
                onChange={(e) => setWUseStsSas(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>
                Atur bobot khusus STS & SAS pada Nilai Akhir
                <span className="block text-[11px] font-normal text-slate-500">
                  Jika dimatikan, Rata Sumatif dihitung merata dari UH, STS, dan SAS.
                </span>
              </span>
            </label>
            {wUseStsSas && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Bobot STS (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={wSts}
                    onChange={(e) => setWSts(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Bobot SAS (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={wSas}
                    onChange={(e) => setWSas(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                  />
                </div>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setWeightsOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold cursor-pointer"
              >
                Terapkan Bobot
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

interface ScoreInputCellProps {
  value: number | null;
  onCommit: (rawVal: string) => void | Promise<void>;
  className?: string;
}

function ScoreInputCell({ value, onCommit, className }: ScoreInputCellProps) {
  const initialStr = value === null || value === undefined ? '' : String(value);
  const [draft, setDraft] = useState<string>(initialStr);
  const focusedRef = useRef(false);
  const draftRef = useRef<string>(initialStr);
  const dirtyRef = useRef(false);
  const lastCommittedRef = useRef<string>(initialStr);
  const timerRef = useRef<number | null>(null);
  const onCommitRef = useRef(onCommit);

  useEffect(() => {
    onCommitRef.current = onCommit;
  });

  useEffect(() => {
    const nextStr = value === null || value === undefined ? '' : String(value);
    if (!focusedRef.current && !dirtyRef.current) {
      setDraft(nextStr);
      draftRef.current = nextStr;
      lastCommittedRef.current = nextStr;
    }
  }, [value]);

  const flushCommit = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (!dirtyRef.current) return;
    const raw = draftRef.current.trim();
    dirtyRef.current = false;
    if (raw === lastCommittedRef.current) return;
    lastCommittedRef.current = raw;
    void onCommitRef.current(raw);
  };

  useEffect(() => {
    return () => {
      flushCommit();
    };
  }, []);

  return (
    <input
      type="number"
      min={0}
      max={100}
      value={draft}
      onFocus={() => {
        focusedRef.current = true;
      }}
      onChange={(e) => {
        const next = e.target.value;
        setDraft(next);
        draftRef.current = next;
        dirtyRef.current = true;
        if (timerRef.current !== null) window.clearTimeout(timerRef.current);
        timerRef.current = window.setTimeout(() => {
          flushCommit();
        }, 350);
      }}
      onBlur={() => {
        focusedRef.current = false;
        flushCommit();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur();
        }
      }}
      className={className}
    />
  );
}
