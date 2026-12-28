import { useMemo, useState, type FormEvent } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  Save,
  X,
  Link2,
  Table2,
  ArrowLeft,
  Inbox,
} from 'lucide-react';
import {
  createSafeId,
  type CurriculumPlan,
  type LearningMaterial,
  type LearningObjective,
  type LessonPlan,
  type SchoolCalendar,
  type SchoolClass,
  type Semester,
  type StudentGrade,
  type TeachingJournal,
  type TpAtpMappingDoc,
  type UserProfile,
} from '../../types/edulog';
import { MaterialManagerPanel } from '../MaterialManagerPanel';
import { checkTpUsage } from '../../utils/adminCalc';
import { CpTpAtpMatrixView } from './CpTpAtpMatrixView';
import { SisaTpView, computeLeftoverTps } from './SisaTpView';

interface CpTpAtpViewProps {
  user: UserProfile;
  activeClass: SchoolClass | null;
  userClasses: SchoolClass[];
  tps: LearningObjective[];
  materials?: LearningMaterial[];
  curriculumPlans: CurriculumPlan[];
  grades: StudentGrade[];
  lessonPlans: LessonPlan[];
  journals: TeachingJournal[];
  activeCalendar: SchoolCalendar | null;
  totalEffectiveJp: number | null;
  tpAtpMappings: TpAtpMappingDoc[];
  activeSemester?: Semester;
  onSemesterChange?: (sem: Semester) => void;
  onSaveCurriculumPlan: (plan: CurriculumPlan, summary: string) => Promise<void>;
  onDeleteCurriculumPlan: (id: string) => Promise<void>;
  onSaveTpAtpMapping: (
    doc: TpAtpMappingDoc,
    summary: string,
    options?: { silent?: boolean; skipRevision?: boolean },
  ) => Promise<boolean | void>;
  onDeleteTpAtpMapping: (id: string) => Promise<void>;
  onSaveTp: (
    tp: LearningObjective,
    previousCode?: string,
    options?: { silent?: boolean; skipRevision?: boolean },
  ) => Promise<boolean | void>;
  onDeleteTp: (tpId: string) => void;
  onSaveMaterial?: (material: LearningMaterial) => Promise<void>;
  onDeleteMaterial?: (materialId: string) => void;
  notify: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
}

export function CpTpAtpView({
  user,
  activeClass,
  userClasses,
  tps,
  materials = [],
  curriculumPlans,
  grades,
  lessonPlans,
  journals,
  activeCalendar,
  tpAtpMappings,
  activeSemester: propSemester,
  onSemesterChange,
  onSaveTpAtpMapping,
  onDeleteTpAtpMapping,
  onSaveTp,
  onDeleteTp,
  onSaveMaterial,
  onDeleteMaterial,
  notify,
}: CpTpAtpViewProps) {
  const [subTab, setSubTab] = useState<'matrix' | 'sisa' | 'tp'>('matrix');
  const [tpMaterialFilter, setTpMaterialFilter] = useState<string>('all');
  const [selectedMatrixDocId, setSelectedMatrixDocId] = useState<string>('');
  const [localSemester, setLocalSemester] = useState<Semester>(
    activeCalendar?.semester || activeClass?.semester || 'Genap',
  );
  const activeSemester: Semester = propSemester || localSemester;
  const handleSelectSemester = (sem: Semester) => {
    setLocalSemester(sem);
    setSelectedMatrixDocId('');
    setTpMaterialFilter('all');
    onSemesterChange?.(sem);
  };

  const allMatrixDocs = useMemo(
    () =>
      tpAtpMappings
        .filter((m) => Array.isArray(m.matrixRows))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [tpAtpMappings],
  );
  const ganjilDocRowCount = useMemo(
    () => allMatrixDocs.find((m) => m.semester === 'Ganjil')?.matrixRows?.length || 0,
    [allMatrixDocs],
  );
  const genapDocRowCount = useMemo(
    () => allMatrixDocs.find((m) => m.semester === 'Genap')?.matrixRows?.length || 0,
    [allMatrixDocs],
  );
  const matrixDocs = useMemo(
    () => allMatrixDocs.filter((m) => m.semester === activeSemester),
    [allMatrixDocs, activeSemester],
  );

  // Strict semester separation for TP & Material analysis in CP-TP-ATP.
  // Keep records without an explicit semester tag visible so legacy items are never lost.
  const semesterMaterials = useMemo(
    () => materials.filter((m) => !m.semester || m.semester === activeSemester),
    [materials, activeSemester],
  );
  const semesterTps = useMemo(
    () => tps.filter((t) => !t.semester || t.semester === activeSemester),
    [tps, activeSemester],
  );

  const activeMatrixDoc =
    matrixDocs.find((d) => d.id === selectedMatrixDocId) || matrixDocs[0] || null;
  const sisaTpCount = useMemo(
    () => computeLeftoverTps(activeMatrixDoc, semesterTps, semesterMaterials).length,
    [activeMatrixDoc, semesterTps, semesterMaterials],
  );

  const materialMap = useMemo(
    () => new Map(semesterMaterials.map((m) => [m.id, m])),
    [semesterMaterials],
  );
  const filteredTps = useMemo(() => {
    if (tpMaterialFilter === 'all') return semesterTps;
    if (tpMaterialFilter === 'unlinked') {
      return semesterTps.filter((t) => !t.materialIds || t.materialIds.length === 0);
    }
    return semesterTps.filter(
      (t) => Array.isArray(t.materialIds) && t.materialIds.includes(tpMaterialFilter),
    );
  }, [semesterTps, tpMaterialFilter]);

  const cps = useMemo(
    () =>
      curriculumPlans.filter(
        (p) => p.planType === 'cp' && !p.isArchived && (!p.semester || p.semester === activeSemester),
      ),
    [curriculumPlans, activeSemester],
  );

  // TP modal (writes directly to existing LearningObjective!)
  const [tpModalOpen, setTpModalOpen] = useState(false);
  const [editingTp, setEditingTp] = useState<LearningObjective | null>(null);
  const [tpCode, setTpCode] = useState('');
  const [tpDesc, setTpDesc] = useState('');
  const [tpCpId, setTpCpId] = useState('');
  const [tpMaterial, setTpMaterial] = useState('');
  const [tpMaterialIds, setTpMaterialIds] = useState<string[]>([]);
  const [tpIndicators, setTpIndicators] = useState('');
  const [tpHours, setTpHours] = useState(4);
  const [tpWeight, setTpWeight] = useState(25);

  const openNewTp = () => {
    if (!activeClass && userClasses.length === 0) {
      notify(
        'warning',
        'Buat minimal satu kelas di menu Kelas & Siswa terlebih dahulu agar TP terhubung ke Buku Nilai.',
      );
      return;
    }
    setEditingTp(null);
    setTpCode(`TP-${tps.length + 1}`);
    setTpDesc('');
    setTpCpId(cps[0]?.id || '');
    setTpMaterial('');
    setTpMaterialIds(
      tpMaterialFilter !== 'all' && tpMaterialFilter !== 'unlinked' ? [tpMaterialFilter] : [],
    );
    setTpIndicators('');
    setTpHours(4);
    setTpWeight(25);
    setTpModalOpen(true);
  };

  const openEditTp = (tp: LearningObjective) => {
    setEditingTp(tp);
    setTpCode(tp.code);
    setTpDesc(tp.description);
    setTpCpId(tp.cpId || '');
    setTpMaterial(tp.material || '');
    setTpMaterialIds(Array.isArray(tp.materialIds) ? [...tp.materialIds] : []);
    setTpIndicators(tp.indicators || '');
    setTpHours(tp.timeAllocation ?? 4);
    setTpWeight(tp.weight);
    setTpModalOpen(true);
  };

  const handleSaveTpSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const targetClassId = editingTp?.classId || activeClass?.id || userClasses[0]?.id;
    if (!targetClassId) {
      notify('warning', 'Belum ada kelas aktif untuk menyimpan TP.');
      return;
    }
    if (!tpCode.trim() || !tpDesc.trim()) {
      notify('warning', 'Kode TP dan deskripsi wajib diisi.');
      return;
    }
    const now = new Date().toISOString();
    const cleanedMatIds = tpMaterialIds.filter((id) => materialMap.has(id)).slice(0, 20);
    const matLabel =
      cleanedMatIds
        .map((id) => materialMap.get(id)?.name || '')
        .filter(Boolean)
        .join(', ')
        .slice(0, 300) || tpMaterial.trim().slice(0, 300);
    const payload: LearningObjective = editingTp
      ? {
          ...editingTp,
          code: tpCode.trim().slice(0, 40),
          description: tpDesc.trim().slice(0, 600),
          weight: Math.max(0, Math.min(100, tpWeight)),
          ...(tpCpId ? { cpId: tpCpId } : {}),
          subject: activeClass?.subject || user.subject || editingTp.subject,
          academicYear: activeCalendar?.academicYear || editingTp.academicYear,
          semester: activeSemester,
          materialIds: cleanedMatIds,
          material: matLabel,
          indicators: tpIndicators.trim().slice(0, 1000),
          timeAllocation: Math.max(0, Math.min(200, tpHours)),
          updatedAt: now,
        }
      : {
          id: createSafeId('tp'),
          ownerId: user.uid,
          classId: targetClassId,
          code: tpCode.trim().slice(0, 40),
          description: tpDesc.trim().slice(0, 600),
          weight: Math.max(0, Math.min(100, tpWeight)),
          formativeColumns: ['F1', 'F2'],
          summativeColumns: ['S1'],
          ...(tpCpId ? { cpId: tpCpId } : {}),
          subject: activeClass?.subject || user.subject || 'Matematika',
          academicYear: activeCalendar?.academicYear || '2026/2027',
          semester: activeSemester,
          materialIds: cleanedMatIds,
          material: matLabel,
          indicators: tpIndicators.trim().slice(0, 1000),
          timeAllocation: Math.max(0, Math.min(200, tpHours)),
          sequence: tps.length + 1,
          createdAt: now,
          updatedAt: now,
        };
    await onSaveTp(payload, editingTp?.code);
    setTpModalOpen(false);
  };

  const handleSafeDeleteTp = (tp: LearningObjective) => {
    const usage = checkTpUsage([tp.id], grades, curriculumPlans, lessonPlans, journals);
    if (usage.hasGrades) {
      notify(
        'warning',
        `TP ${tp.code} tidak dapat dihapus karena sudah memiliki nilai pada ${usage.gradedStudentCount} siswa. Anda tetap dapat mengedit teksnya tanpa kehilangan nilai.`,
      );
      return;
    }
    onDeleteTp(tp.id);
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation: strictly Tabel CP–TP–ATP (Siap Cetak) + Sisa TP */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('matrix')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
              subTab === 'matrix'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-950/70'
            }`}
          >
            <Table2 className="w-3.5 h-3.5" />
            Tabel CP–TP–ATP (Siap Cetak)
          </button>
          <button
            type="button"
            onClick={() => setSubTab('sisa')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
              subTab === 'sisa'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Inbox className="w-3.5 h-3.5" />
            <span>Sisa TP</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                subTab === 'sisa'
                  ? 'bg-white/20 text-white'
                  : sisaTpCount > 0
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                    : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
              }`}
            >
              {sisaTpCount}
            </span>
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1">
            {([
              { sem: 'Ganjil' as Semester, count: ganjilDocRowCount },
              { sem: 'Genap' as Semester, count: genapDocRowCount },
            ]).map(({ sem, count }) => {
              const isSelected = activeSemester === sem;
              return (
                <button
                  key={sem}
                  type="button"
                  onClick={() => handleSelectSemester(sem)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    isSelected
                      ? sem === 'Ganjil'
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span>{sem}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                      isSelected
                        ? 'bg-white/20 text-white'
                        : count > 0
                          ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                          : 'bg-slate-100/70 dark:bg-slate-800/60 text-slate-400'
                    }`}
                  >
                    {count > 0 ? `${count} brs` : 'Kosong'}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-1.5 rounded-full">
            <Link2 className="w-3.5 h-3.5" />
            Terpisah per semester · terhubung ke Nilai &amp; Rapot
          </div>
        </div>
      </div>

      {/* 5-COLUMN BORDERED MATRIX TABLE TAB */}
      {subTab === 'matrix' && (
        <CpTpAtpMatrixView
          user={user}
          activeClass={activeClass}
          userClasses={userClasses}
          tps={semesterTps}
          materials={semesterMaterials}
          activeCalendar={activeCalendar}
          activeSemester={activeSemester}
          onSemesterChange={handleSelectSemester}
          mappings={matrixDocs}
          onSaveMapping={onSaveTpAtpMapping}
          onDeleteMapping={onDeleteTpAtpMapping}
          onSaveTp={onSaveTp}
          onOpenBankTp={() => setSubTab('tp')}
          notify={notify}
        />
      )}

      {/* SISA TP TAB */}
      {subTab === 'sisa' && (
        <SisaTpView
          user={user}
          tps={semesterTps}
          materials={semesterMaterials}
          mappings={matrixDocs}
          selectedDocId={activeMatrixDoc?.id || ''}
          onSelectDocId={setSelectedMatrixDocId}
          onSaveMapping={onSaveTpAtpMapping}
          onSaveTp={onSaveTp}
          onOpenMatrix={() => setSubTab('matrix')}
          onOpenBankTp={() => setSubTab('tp')}
          notify={notify}
        />
      )}

      {/* Integrated Bank TP & Material Manager (opened via links inside Matrix/Sisa TP) */}
      {subTab === 'tp' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSubTab('matrix')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Kembali ke Tabel CP–TP–ATP
              </button>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Menampilkan TP &amp; materi <strong>Semester {activeSemester}</strong> yang terhubung ke Buku Nilai, Jurnal, dan Rapot.
              </p>
            </div>
            <button
              type="button"
              onClick={openNewTp}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Tambah TP ({activeSemester})
            </button>
          </div>
          <MaterialManagerPanel
            user={user}
            activeClass={activeClass}
            materials={semesterMaterials}
            tps={semesterTps}
            academicYear={activeCalendar?.academicYear || activeClass?.academicYear}
            semester={activeSemester}
            selectedMaterialFilter={tpMaterialFilter}
            onSelectMaterialFilter={setTpMaterialFilter}
            onSaveMaterial={onSaveMaterial}
            onDeleteMaterial={onDeleteMaterial}
            notify={notify}
          />
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] font-bold text-slate-500">
                  <tr>
                    <th className="py-3 px-4 text-left w-24">Kode</th>
                    <th className="py-3 px-4 text-left">Deskripsi Tujuan Pembelajaran</th>
                    <th className="py-3 px-3 text-left">Materi / Indikator</th>
                    <th className="py-3 px-3 text-center">JP</th>
                    <th className="py-3 px-3 text-center">Keterkaitan</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredTps.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-500">
                        {tps.length === 0
                          ? 'Belum ada TP. Tambahkan TP di sini atau di menu Nilai & TP.'
                          : 'Belum ada TP yang terhubung dengan materi filter ini.'}
                      </td>
                    </tr>
                  ) : (
                    filteredTps.map((tp) => {
                      const usage = checkTpUsage(
                        [tp.id],
                        grades,
                        curriculumPlans,
                        lessonPlans,
                        journals,
                      );
                      const linkedMats = (tp.materialIds || [])
                        .map((id) => materialMap.get(id))
                        .filter((m): m is LearningMaterial => Boolean(m));
                      return (
                        <tr
                          key={tp.id}
                          className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30"
                        >
                          <td className="py-3 px-4 font-mono font-bold text-indigo-600 dark:text-indigo-400">
                            {tp.code}
                          </td>
                          <td className="py-3 px-4 text-slate-800 dark:text-slate-200 max-w-md">
                            {tp.description}
                          </td>
                          <td className="py-3 px-3 text-slate-500 space-y-1">
                            {linkedMats.length > 0 ? (
                              <div className="flex flex-wrap gap-1">
                                {linkedMats.map((m) => (
                                  <span
                                    key={m.id}
                                    className="px-1.5 py-0.5 rounded bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-900 text-[10px] font-semibold text-sky-700 dark:text-sky-300"
                                  >
                                    {m.name}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <div>
                                {tp.material || (
                                  <span className="text-amber-600">Belum terhubung materi</span>
                                )}
                              </div>
                            )}
                            {tp.indicators && (
                              <div className="text-[10px] truncate max-w-[200px]">
                                {tp.indicators}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3 text-center font-mono">
                            {tp.timeAllocation ?? '-'}
                          </td>
                          <td className="py-3 px-3 text-center whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                usage.hasGrades
                                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                  : 'bg-slate-100 text-slate-500 dark:bg-slate-800'
                              }`}
                            >
                              {usage.gradedStudentCount} nilai · {usage.atpCount} ATP ·{' '}
                              {usage.rppCount} RPP
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openEditTp(tp)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSafeDeleteTp(tp)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                              title={
                                usage.hasGrades ? 'Terkunci: sudah ada nilai siswa' : 'Hapus TP'
                              }
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TP Modal */}
      {tpModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px]">
          <form
            onSubmit={handleSaveTpSubmit}
            className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold">
                {editingTp
                  ? 'Edit TP (Terhubung ke Nilai & Rapot)'
                  : 'Tambah TP Baru (Terintegrasi)'}
              </h3>
              <button
                type="button"
                onClick={() => setTpModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Kode TP</label>
                <input
                  value={tpCode}
                  onChange={(e) => setTpCode(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Alokasi (JP)</label>
                <input
                  type="number"
                  min={0}
                  max={200}
                  value={tpHours}
                  onChange={(e) => setTpHours(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Bobot (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={tpWeight}
                  onChange={(e) => setTpWeight(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                />
              </div>
            </div>
            {cps.length > 0 && (
              <div>
                <label className="block text-xs font-semibold mb-1">
                  Tautkan ke CP (Opsional)
                </label>
                <select
                  value={tpCpId}
                  onChange={(e) => setTpCpId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  <option value="">-- Tidak ditautkan --</option>
                  {cps.map((cp) => (
                    <option key={cp.id} value={cp.id}>
                      {cp.subject} · {cp.element || cp.phase}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold mb-1">
                Deskripsi TP (dipakai juga di deskripsi Nilai Rapot)
              </label>
              <textarea
                rows={3}
                value={tpDesc}
                onChange={(e) => setTpDesc(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">
                Hubungkan ke Materi Pembelajaran
              </label>
              {materials.length === 0 ? (
                <p className="text-[11px] text-slate-500 bg-slate-50 dark:bg-slate-800/60 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2">
                  Belum ada materi terdaftar. Tambahkan di panel{' '}
                  <strong>Kelola Materi Pembelajaran</strong> di atas.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-32 overflow-y-auto p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40">
                  {semesterMaterials.map((m) => {
                    const checked = tpMaterialIds.includes(m.id);
                    return (
                      <label
                        key={m.id}
                        className={`flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs cursor-pointer ${
                          checked
                            ? 'bg-indigo-100/80 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-200 font-semibold'
                            : 'text-slate-700 dark:text-slate-300'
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
                          className="rounded border-slate-300 text-indigo-600"
                        />
                        <span className="truncate">{m.name}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">
                Ringkasan Materi (Opsional / otomatis terisi)
              </label>
              <input
                value={tpMaterial}
                onChange={(e) => setTpMaterial(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">
                Indikator Ketercapaian (Opsional)
              </label>
              <textarea
                rows={2}
                value={tpIndicators}
                onChange={(e) => setTpIndicators(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTpModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" /> Simpan TP
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
