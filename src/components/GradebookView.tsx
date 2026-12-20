import { useMemo, useState, type FormEvent } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  SlidersHorizontal,
  Printer,
  Download,
  X,
  Save,
  CheckCircle2,
  Ban,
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
  buildScoreDistribution,
  calculateStudentGradeSummary,
  downloadCsvFile,
  sortStudentsAlphabetically,
} from '../utils/calculations';
import {
  createSafeId,
  type LearningObjective,
  type SchoolClass,
  type Student,
  type StudentGrade,
  type UserProfile,
} from '../types/edulog';

interface GradebookViewProps {
  user: UserProfile;
  activeClass: SchoolClass | null;
  students: Student[];
  tps: LearningObjective[];
  grades: StudentGrade[];
  onSaveClass: (cls: SchoolClass) => Promise<void>;
  onSaveTp: (tp: LearningObjective, previousCode?: string) => Promise<void>;
  onDeleteTp: (tpId: string) => void;
  onSaveGrade: (grade: StudentGrade) => Promise<void>;
  onOpenPrint: () => void;
  notify: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
}

export function GradebookView({
  user,
  activeClass,
  students,
  tps,
  grades,
  onSaveClass,
  onSaveTp,
  onDeleteTp,
  onSaveGrade,
  onOpenPrint,
  notify,
}: GradebookViewProps) {
  const [viewMode, setViewMode] = useState<'matrix' | 'summary' | 'tp'>('matrix');
  const [activeTpId, setActiveTpId] = useState<string>('');
  const [tpModalOpen, setTpModalOpen] = useState(false);
  const [editingTp, setEditingTp] = useState<LearningObjective | null>(null);
  const [weightsOpen, setWeightsOpen] = useState(false);

  // TP Form
  const [tpCode, setTpCode] = useState('');
  const [tpDesc, setTpDesc] = useState('');
  const [tpWeight, setTpWeight] = useState(30);
  const [tpFormativeCols, setTpFormativeCols] = useState('Kuis 1, Tugas 1');
  const [tpHasSummative, setTpHasSummative] = useState(true);
  const [tpSummativeCols, setTpSummativeCols] = useState('Sumatif 1');

  // Weights Form
  const [wFormative, setWFormative] = useState(activeClass?.weights.formativeWeight ?? 40);
  const [wSummative, setWSummative] = useState(activeClass?.weights.summativeWeight ?? 60);
  const [wUseStsSas, setWUseStsSas] = useState(activeClass?.weights.useStsSas ?? false);
  const [wSts, setWSts] = useState(activeClass?.weights.stsWeight ?? 15);
  const [wSas, setWSas] = useState(activeClass?.weights.sasWeight ?? 25);
  const [wKktp, setWKktp] = useState(activeClass?.kktp ?? 75);

  const sortedStudents = useMemo(
    () => sortStudentsAlphabetically(students),
    [students],
  );

  const gradeMap = useMemo(() => new Map(grades.map((g) => [g.studentId, g])), [grades]);

  const currentTp = useMemo(
    () => tps.find((t) => t.id === activeTpId) || tps[0] || null,
    [tps, activeTpId],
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
        formativeWeight: Math.max(0, Number(wFormative) || 0),
        summativeWeight: Math.max(0, Number(wSummative) || 0),
        useStsSas: wUseStsSas,
        stsWeight: wUseStsSas ? Math.max(0, Number(wSts) || 0) : 0,
        sasWeight: wUseStsSas ? Math.max(0, Number(wSas) || 0) : 0,
      },
      updatedAt: new Date().toISOString(),
    });
    setWeightsOpen(false);
  };

  const openAddTp = () => {
    setEditingTp(null);
    setTpCode(`TP-${tps.length + 1}`);
    setTpDesc('');
    setTpWeight(Math.round(100 / Math.max(1, tps.length + 1)));
    setTpFormativeCols('Kuis 1, LKPD 1');
    setTpHasSummative(true);
    setTpSummativeCols('Sumatif 1');
    setTpModalOpen(true);
  };

  const openEditTp = (tp: LearningObjective) => {
    const hasSum = tp.summativeColumns.length > 0;
    setEditingTp(tp);
    setTpCode(tp.code);
    setTpDesc(tp.description);
    setTpWeight(tp.weight);
    setTpFormativeCols(tp.formativeColumns.join(', '));
    setTpHasSummative(hasSum);
    setTpSummativeCols(hasSum ? tp.summativeColumns.join(', ') : 'Sumatif 1');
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
    const parsedSummative = tpSummativeCols
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 5);
    const summativeColumns = tpHasSummative
      ? parsedSummative.length
        ? parsedSummative
        : ['Sumatif 1']
      : [];
    const trimmedCode = tpCode.trim();
    const normCode = trimmedCode.toLowerCase();
    const hasDuplicateCode = tps.some(
      (t) => t.id !== editingTp?.id && t.code.trim().toLowerCase() === normCode,
    );
    if (hasDuplicateCode) {
      notify('warning', `Kode ${trimmedCode} sudah ada di Bank TP Anda. Gunakan kode lain atau edit TP tersebut.`);
      return;
    }

    const now = new Date().toISOString();
    const payload: LearningObjective = editingTp
      ? {
          ...editingTp,
          code: trimmedCode,
          description: tpDesc.trim(),
          weight: Math.max(1, Math.min(100, Number(tpWeight) || 25)),
          formativeColumns: formativeColumns.length ? formativeColumns : ['Tugas 1'],
          summativeColumns,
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
          summativeColumns,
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

    const existing: StudentGrade = gradeMap.get(student.id) || {
      id: `${activeClass.id}_${student.id}`,
      ownerId: user.uid,
      classId: activeClass.id,
      studentId: student.id,
      tpScores: {},
      sts: null,
      sas: null,
      updatedAt: new Date().toISOString(),
    };

    const prevTp = existing.tpScores[tpId] || { formative: {}, summative: {} };
    const nextGrade: StudentGrade = {
      ...existing,
      tpScores: {
        ...existing.tpScores,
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
    await onSaveGrade(nextGrade);
  };

  const updateExamScore = async (student: Student, field: 'sts' | 'sas', rawVal: string) => {
    const parsed = rawVal.trim() === '' ? null : Math.max(0, Math.min(100, Number(rawVal)));
    if (rawVal.trim() !== '' && Number.isNaN(parsed)) return;
    const existing: StudentGrade = gradeMap.get(student.id) || {
      id: `${activeClass.id}_${student.id}`,
      ownerId: user.uid,
      classId: activeClass.id,
      studentId: student.id,
      tpScores: {},
      sts: null,
      sas: null,
      updatedAt: new Date().toISOString(),
    };
    await onSaveGrade({
      ...existing,
      [field]: parsed,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleExportCsv = () => {
    const headers = [
      'NIS',
      'Nama Siswa',
      ...tps.map((t) => `${t.code} (NA)`),
      ...(activeClass.weights.useStsSas ? ['STS', 'SAS'] : []),
      'Nilai Akhir',
      'Predikat',
      'Status KKTP',
      'Deskripsi Capaian Kompetensi',
    ];
    const rows = summaries.map(({ student, summary }) => {
      const g = gradeMap.get(student.id);
      return [
        student.nis,
        student.name,
        ...summary.perTp.map((p) => p.tpFinal ?? ''),
        ...(activeClass.weights.useStsSas ? [g?.sts ?? '', g?.sas ?? ''] : []),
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
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-xl w-fit">
          {(
            [
              { id: 'matrix', label: 'Matriks Nilai' },
              { id: 'summary', label: 'Nilai Akhir & Grafik' },
              { id: 'tp', label: `Kelola TP (${tps.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setViewMode(t.id)}
              className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === t.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
          <button
            onClick={onOpenPrint}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Cetak F4
          </button>
        </div>
      </div>

      {/* Mode 1: Interactive Matrix per TP */}
      {viewMode === 'matrix' && (
        <div className="space-y-4">
          {tps.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-8 text-center space-y-3">
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Belum ada Tujuan Pembelajaran (TP) pada kelas ini.
              </p>
              <button
                onClick={openAddTp}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Tambah TP Pertama
              </button>
            </div>
          ) : (
            <>
              {/* TP Selector Tabs */}
              <div className="flex flex-wrap items-center gap-2">
                {tps.map((tp) => {
                  const hasSum = tp.summativeColumns.length > 0;
                  return (
                    <button
                      key={tp.id}
                      onClick={() => setActiveTpId(tp.id)}
                      title={
                        hasSum
                          ? `Formatif & Sumatif (${tp.summativeColumns.join(', ')})`
                          : 'Tanpa asesmen sumatif (100% Formatif)'
                      }
                      className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                        currentTp?.id === tp.id
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-indigo-400'
                      }`}
                    >
                      {tp.code} ({tp.weight}%{hasSum ? '' : ' · F'})
                    </button>
                  );
                })}
                <button
                  onClick={openAddTp}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:border-indigo-400 hover:text-indigo-600 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Tambah TP
                </button>
              </div>

              {currentTp && (() => {
                const hasCurrentSummative = currentTp.summativeColumns.length > 0;
                return (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                  <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-bold">
                        <span className="text-indigo-600 dark:text-indigo-400">
                          {currentTp.code} · Bobot {currentTp.weight}%
                        </span>
                        <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                        {hasCurrentSummative ? (
                          <span className="text-emerald-600 dark:text-emerald-400">
                            Formatif {activeClass.weights.formativeWeight}% / Sumatif{' '}
                            {activeClass.weights.summativeWeight}%
                          </span>
                        ) : (
                          <span className="text-amber-600 dark:text-amber-400">
                            Sumatif Tidak Dilaksanakan (Formatif 100%)
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-medium text-slate-800 dark:text-slate-200 mt-0.5">
                        {currentTp.description}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <span className="text-[11px] text-slate-500 whitespace-nowrap hidden xl:inline">
                        Tersimpan otomatis saat berubah
                      </span>
                      <button
                        type="button"
                        onClick={() => openEditTp(currentTp)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/80 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Edit TP
                      </button>
                    </div>
                  </div>

                  {/* Desktop Spreadsheet Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400 font-semibold">
                        <tr>
                          <th className="py-3 px-4 text-left w-10">No</th>
                          <th className="py-3 px-4 text-left min-w-[200px]">Nama Siswa</th>
                          {currentTp.formativeColumns.map((col) => (
                            <th key={`f-${col}`} className="py-3 px-2 text-center text-indigo-600 dark:text-indigo-400">
                              F: {col}
                            </th>
                          ))}
                          <th className="py-3 px-2 text-center bg-indigo-50/50 dark:bg-indigo-950/30">
                            Rata F
                          </th>
                          {hasCurrentSummative && (
                            <>
                              {currentTp.summativeColumns.map((col) => (
                                <th key={`s-${col}`} className="py-3 px-2 text-center text-emerald-600 dark:text-emerald-400">
                                  S: {col}
                                </th>
                              ))}
                              <th className="py-3 px-2 text-center bg-emerald-50/50 dark:bg-emerald-950/30">
                                Rata S
                              </th>
                            </>
                          )}
                          <th className="py-3 px-3 text-center">NA TP</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                        {summaries.map(({ student, summary }, idx) => {
                          const g = gradeMap.get(student.id);
                          const tpEntry = g?.tpScores?.[currentTp.id];
                          const tpCalc = summary.perTp.find((p) => p.tpId === currentTp.id);
                          return (
                            <tr key={student.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                              <td className="py-2.5 px-4 font-mono text-xs text-slate-500">{idx + 1}</td>
                              <td className="py-2.5 px-4">
                                <div className="font-semibold text-slate-900 dark:text-white text-sm">
                                  {student.name}
                                </div>
                                <div className="text-[11px] font-mono text-slate-400">{student.nis}</div>
                              </td>
                              {currentTp.formativeColumns.map((col) => (
                                <td key={`f-${col}`} className="py-2 px-1.5 text-center">
                                  <input
                                    type="number"
                                    min={0}
                                    max={100}
                                    defaultValue={tpEntry?.formative?.[col] ?? ''}
                                    key={`${student.id}-${currentTp.id}-f-${col}-${tpEntry?.formative?.[col] ?? ''}`}
                                    onBlur={(e) =>
                                      updateScore(student, currentTp.id, 'formative', col, e.target.value)
                                    }
                                    className="w-16 px-2 py-1.5 text-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                  />
                                </td>
                              ))}
                              <td className="py-2.5 px-2 text-center font-mono text-xs font-bold bg-indigo-50/40 dark:bg-indigo-950/20 text-indigo-700 dark:text-indigo-300">
                                {tpCalc?.formativeAvg ?? '-'}
                              </td>
                              {hasCurrentSummative && (
                                <>
                                  {currentTp.summativeColumns.map((col) => (
                                    <td key={`s-${col}`} className="py-2 px-1.5 text-center">
                                      <input
                                        type="number"
                                        min={0}
                                        max={100}
                                        defaultValue={tpEntry?.summative?.[col] ?? ''}
                                        key={`${student.id}-${currentTp.id}-s-${col}-${tpEntry?.summative?.[col] ?? ''}`}
                                        onBlur={(e) =>
                                          updateScore(student, currentTp.id, 'summative', col, e.target.value)
                                        }
                                        className="w-16 px-2 py-1.5 text-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                      />
                                    </td>
                                  ))}
                                  <td className="py-2.5 px-2 text-center font-mono text-xs font-bold bg-emerald-50/40 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-300">
                                    {tpCalc?.summativeAvg ?? '-'}
                                  </td>
                                </>
                              )}
                              <td
                                className={`py-2.5 px-3 text-center font-mono text-xs font-extrabold ${
                                  tpCalc?.tpFinal !== null && tpCalc?.tpFinal !== undefined
                                    ? tpCalc.tpFinal >= activeClass.kktp
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : 'text-rose-600 dark:text-rose-400'
                                    : 'text-slate-400'
                                }`}
                              >
                                {tpCalc?.tpFinal ?? '-'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Card Layout */}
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
                              <div className="text-[11px] font-mono text-slate-400">{student.nis}</div>
                            </div>
                            <div className="text-right">
                              <div className="text-[10px] text-slate-400">
                                {hasCurrentSummative ? 'NA TP' : 'NA TP (100% F)'}
                              </div>
                              <div
                                className={`font-mono text-base font-extrabold tabular-nums ${
                                  tpCalc?.tpFinal !== null && (tpCalc?.tpFinal ?? 0) < activeClass.kktp
                                    ? 'text-rose-600'
                                    : 'text-emerald-600'
                                }`}
                              >
                                {tpCalc?.tpFinal ?? '-'}
                              </div>
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            {currentTp.formativeColumns.map((col) => (
                              <label key={`mf-${col}`} className="text-[11px] text-slate-500">
                                F: {col}
                                <input
                                  type="number"
                                  min={0}
                                  max={100}
                                  defaultValue={tpEntry?.formative?.[col] ?? ''}
                                  key={`m-${student.id}-${currentTp.id}-f-${col}-${tpEntry?.formative?.[col] ?? ''}`}
                                  onBlur={(e) =>
                                    updateScore(student, currentTp.id, 'formative', col, e.target.value)
                                  }
                                  className="mt-1 w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs"
                                />
                              </label>
                            ))}
                            {hasCurrentSummative &&
                              currentTp.summativeColumns.map((col) => (
                                <label key={`ms-${col}`} className="text-[11px] text-slate-500">
                                  S: {col}
                                  <input
                                    type="number"
                                    min={0}
                                    max={100}
                                    defaultValue={tpEntry?.summative?.[col] ?? ''}
                                    key={`m-${student.id}-${currentTp.id}-s-${col}-${tpEntry?.summative?.[col] ?? ''}`}
                                    onBlur={(e) =>
                                      updateScore(student, currentTp.id, 'summative', col, e.target.value)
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
                );
              })()}
            </>
          )}
        </div>
      )}

      {/* Mode 2: Final Grades, Competency Descriptions & Distribution Chart */}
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
                KKTP: {activeClass.kktp} · Deskripsi otomatis merangkum TP tertinggi dan terendah.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400 font-semibold">
                  <tr>
                    <th className="py-3 px-4 text-left min-w-[180px]">Siswa</th>
                    {tps.map((t) => (
                      <th key={t.id} className="py-3 px-2 text-center">
                        {t.code}
                      </th>
                    ))}
                    {activeClass.weights.useStsSas && (
                      <>
                        <th className="py-3 px-2 text-center">STS</th>
                        <th className="py-3 px-2 text-center">SAS</th>
                      </>
                    )}
                    <th className="py-3 px-3 text-center">NA</th>
                    <th className="py-3 px-2 text-center">Pred.</th>
                    <th className="py-3 px-4 text-left min-w-[260px]">Capaian Kompetensi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                  {summaries.map(({ student, summary }) => {
                    const g = gradeMap.get(student.id);
                    return (
                      <tr key={student.id}>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {student.name}
                          </div>
                          <div className="text-[11px] font-mono text-slate-400">{student.nis}</div>
                        </td>
                        {summary.perTp.map((p) => (
                          <td key={p.tpId} className="py-3 px-2 text-center font-mono text-xs">
                            {p.tpFinal ?? '-'}
                          </td>
                        ))}
                        {activeClass.weights.useStsSas && (
                          <>
                            <td className="py-2 px-1 text-center">
                              <input
                                type="number"
                                min={0}
                                max={100}
                                defaultValue={g?.sts ?? ''}
                                key={`sts-${student.id}-${g?.sts ?? ''}`}
                                onBlur={(e) => updateExamScore(student, 'sts', e.target.value)}
                                className="w-14 px-1.5 py-1 text-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs"
                              />
                            </td>
                            <td className="py-2 px-1 text-center">
                              <input
                                type="number"
                                min={0}
                                max={100}
                                defaultValue={g?.sas ?? ''}
                                key={`sas-${student.id}-${g?.sas ?? ''}`}
                                onBlur={(e) => updateExamScore(student, 'sas', e.target.value)}
                                className="w-14 px-1.5 py-1 text-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs"
                              />
                            </td>
                          </>
                        )}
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
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Mode 3: Manage TP */}
      {viewMode === 'tp' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Bank Tujuan Pembelajaran (Seluruh Kelas)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Cukup kelola TP sekali di sini — setiap TP yang ditambah, diubah, atau dihapus otomatis terbaca di seluruh kelas yang Anda ampu.
              </p>
            </div>
            <button
              onClick={openAddTp}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer shrink-0 w-fit"
            >
              <Plus className="w-4 h-4" /> Tambah TP
            </button>
          </div>
          {tps.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-8 text-center space-y-3">
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Belum ada Tujuan Pembelajaran (TP) pada kelas ini.
              </p>
              <button
                onClick={openAddTp}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Tambah TP Pertama
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {tps.map((tp) => {
                const hasSum = tp.summativeColumns.length > 0;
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
                    <div className="text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1">
                      <div>
                        Formatif:{' '}
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          {tp.formativeColumns.join(', ')}
                        </span>
                      </div>
                      <div>
                        Sumatif:{' '}
                        {hasSum ? (
                          <span className="font-medium text-emerald-700 dark:text-emerald-400">
                            {tp.summativeColumns.join(', ')}
                          </span>
                        ) : (
                          <span className="font-medium text-amber-600 dark:text-amber-400">
                            Tidak dilaksanakan (NA TP 100% dari Formatif)
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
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
            </div>
            <div className="space-y-2.5 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/80">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Pelaksanaan Asesmen Sumatif
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setTpHasSummative(true)}
                  className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                    tpHasSummative
                      ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-500 text-emerald-700 dark:text-emerald-300'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:border-emerald-300'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Melaksanakan</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTpHasSummative(false)}
                  className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                    !tpHasSummative
                      ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-500 text-amber-700 dark:text-amber-300'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:border-amber-300'
                  }`}
                >
                  <Ban className="w-4 h-4 shrink-0" />
                  <span>Tidak Melaksanakan</span>
                </button>
              </div>
              {tpHasSummative ? (
                <div className="pt-1">
                  <label className="block text-xs font-semibold mb-1">
                    Kolom Asesmen Sumatif (pisahkan dengan koma)
                  </label>
                  <input
                    value={tpSummativeCols}
                    onChange={(e) => setTpSummativeCols(e.target.value)}
                    placeholder="Sumatif 1"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                  />
                </div>
              ) : (
                <p className="text-[11px] text-amber-700 dark:text-amber-300 leading-relaxed pt-0.5">
                  Penilaian sumatif tidak dilaksanakan pada TP ini. Kolom sumatif disembunyikan dari
                  tabel nilai dan Nilai Akhir TP otomatis dihitung 100% dari rata-rata Formatif.
                </p>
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
            <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={wUseStsSas}
                onChange={(e) => setWUseStsSas(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              Sertakan Nilai STS & SAS pada Nilai Akhir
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
