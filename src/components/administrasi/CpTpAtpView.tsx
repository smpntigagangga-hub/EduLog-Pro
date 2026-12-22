import { useMemo, useState, type FormEvent } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  Copy,
  Printer,
  Download,
  GripVertical,
  ArrowUp,
  ArrowDown,
  AlertTriangle,
  CheckCircle2,
  Info,
  Save,
  X,
  Sparkles,
  BookMarked,
  Link2,
  Table2,
} from 'lucide-react';
import {
  createSafeId,
  type AdminDocStatus,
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
import {
  ADMIN_STATUS_META,
  checkAtpDiagnostics,
  checkTpUsage,
  resolveSchoolId,
} from '../../utils/adminCalc';
import {
  escapeHtml,
  exportAtpExcel,
  printDocumentWithLetterhead,
} from '../../utils/adminExport';
import { AiAssistantPanel, type AiAssistTask } from './AiAssistantPanel';
import { CpTpAtpMatrixView } from './CpTpAtpMatrixView';
import { TpAtpMapperView } from './TpAtpMapperView';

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
  totalEffectiveJp,
  tpAtpMappings,
  onSaveCurriculumPlan,
  onDeleteCurriculumPlan,
  onSaveTpAtpMapping,
  onDeleteTpAtpMapping,
  onSaveTp,
  onDeleteTp,
  onSaveMaterial,
  onDeleteMaterial,
  notify,
}: CpTpAtpViewProps) {
  const schoolId = resolveSchoolId(user);
  const [subTab, setSubTab] = useState<'matrix' | 'cp' | 'tp' | 'atp' | 'mapper'>('matrix');
  const [tpMaterialFilter, setTpMaterialFilter] = useState<string>('all');

  const materialMap = useMemo(() => new Map(materials.map((m) => [m.id, m])), [materials]);
  const filteredTps = useMemo(() => {
    if (tpMaterialFilter === 'all') return tps;
    if (tpMaterialFilter === 'unlinked') {
      return tps.filter((t) => !t.materialIds || t.materialIds.length === 0);
    }
    return tps.filter(
      (t) => Array.isArray(t.materialIds) && t.materialIds.includes(tpMaterialFilter),
    );
  }, [tps, tpMaterialFilter]);

  const cps = useMemo(
    () => curriculumPlans.filter((p) => p.planType === 'cp' && !p.isArchived),
    [curriculumPlans],
  );
  const atps = useMemo(
    () => curriculumPlans.filter((p) => p.planType === 'atp' && !p.isArchived),
    [curriculumPlans],
  );
  const tpMap = useMemo(() => new Map(tps.map((t) => [t.id, t])), [tps]);

  // AI Drawer state
  const [aiState, setAiState] = useState<{
    open: boolean;
    task: AiAssistTask;
    title: string;
    context: string;
    onApply: (text: string) => void;
  }>({ open: false, task: 'analyze_cp', title: '', context: '', onApply: () => {} });

  // CP modal
  const [cpModalOpen, setCpModalOpen] = useState(false);
  const [editingCp, setEditingCp] = useState<CurriculumPlan | null>(null);
  const [cpSubject, setCpSubject] = useState(activeClass?.subject || user.subject || 'Matematika');
  const [cpPhase, setCpPhase] = useState('D');
  const [cpElement, setCpElement] = useState('');
  const [cpDesc, setCpDesc] = useState('');
  const [cpSource, setCpSource] = useState('');
  const [cpYear, setCpYear] = useState(activeCalendar?.academicYear || '2026/2027');
  const [cpSemester, setCpSemester] = useState<Semester>(activeCalendar?.semester || 'Ganjil');
  const [cpStatus, setCpStatus] = useState<AdminDocStatus>('draft');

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

  // ATP selection & modal
  const [selectedAtpId, setSelectedAtpId] = useState<string>(atps[0]?.id || '');
  const activeAtp = atps.find((a) => a.id === selectedAtpId) || atps[0] || null;
  const [atpModalOpen, setAtpModalOpen] = useState(false);
  const [editingAtp, setEditingAtp] = useState<CurriculumPlan | null>(null);
  const [atpTitle, setAtpTitle] = useState('');
  const [atpSubject, setAtpSubject] = useState(activeClass?.subject || user.subject || 'Matematika');
  const [atpPhase, setAtpPhase] = useState('D');
  const [atpCpId, setAtpCpId] = useState('');
  const [atpStatus, setAtpStatus] = useState<AdminDocStatus>('draft');
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  const openNewCp = () => {
    setEditingCp(null);
    setCpSubject(activeClass?.subject || user.subject || 'Matematika');
    setCpPhase(user.educationLevel === 'SD' ? 'C' : user.educationLevel === 'SMP' ? 'D' : 'E');
    setCpElement('');
    setCpDesc('');
    setCpSource('');
    setCpYear(activeCalendar?.academicYear || '2026/2027');
    setCpSemester(activeCalendar?.semester || 'Ganjil');
    setCpStatus('draft');
    setCpModalOpen(true);
  };

  const openEditCp = (cp: CurriculumPlan) => {
    setEditingCp(cp);
    setCpSubject(cp.subject);
    setCpPhase(cp.phase);
    setCpElement(cp.element || '');
    setCpDesc(cp.description || '');
    setCpSource(cp.sourceReference || '');
    setCpYear(cp.academicYear);
    setCpSemester(cp.semester);
    setCpStatus(cp.status);
    setCpModalOpen(true);
  };

  const handleSaveCp = async (e: FormEvent) => {
    e.preventDefault();
    if (!cpDesc.trim()) {
      notify('warning', 'Isi deskripsi Capaian Pembelajaran (CP) wajib diisi.');
      return;
    }
    const now = new Date().toISOString();
    const payload: CurriculumPlan = editingCp
      ? {
          ...editingCp,
          subject: cpSubject.trim(),
          phase: cpPhase.trim(),
          academicYear: cpYear.trim(),
          semester: cpSemester,
          element: cpElement.trim(),
          description: cpDesc.trim().slice(0, 4000),
          sourceReference: cpSource.trim().slice(0, 400),
          status: cpStatus,
          version: editingCp.version + 1,
          updatedAt: now,
        }
      : {
          id: createSafeId('cp'),
          ownerId: user.uid,
          schoolId,
          planType: 'cp',
          subject: cpSubject.trim(),
          phase: cpPhase.trim(),
          classId: activeClass?.id,
          academicYear: cpYear.trim(),
          semester: cpSemester,
          element: cpElement.trim(),
          description: cpDesc.trim().slice(0, 4000),
          sourceReference: cpSource.trim().slice(0, 400),
          status: cpStatus,
          version: 1,
          createdAt: now,
          updatedAt: now,
        };
    await onSaveCurriculumPlan(
      payload,
      editingCp ? `Memperbarui CP ${payload.element || payload.subject}` : `Menambah CP ${payload.element || payload.subject}`,
    );
    setCpModalOpen(false);
  };

  const handleDuplicateCp = async (cp: CurriculumPlan) => {
    const now = new Date().toISOString();
    await onSaveCurriculumPlan(
      {
        ...cp,
        id: createSafeId('cp'),
        element: `${cp.element || 'CP'} (Salinan)`,
        status: 'draft',
        version: 1,
        createdAt: now,
        updatedAt: now,
      },
      `Menduplikasi CP ${cp.element || cp.subject}`,
    );
  };

  const openNewTp = () => {
    if (!activeClass && userClasses.length === 0) {
      notify('warning', 'Buat minimal satu kelas di menu Kelas & Siswa terlebih dahulu agar TP terhubung ke Buku Nilai.');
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
          cpId: tpCpId || undefined,
          subject: activeClass?.subject || user.subject || editingTp.subject,
          academicYear: activeCalendar?.academicYear || editingTp.academicYear,
          semester: activeCalendar?.semester || editingTp.semester,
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
          semester: activeCalendar?.semester || 'Ganjil',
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

  const openNewAtp = () => {
    setEditingAtp(null);
    setAtpTitle(`ATP ${activeClass?.subject || user.subject || 'Mapel'} ${activeCalendar?.semester || 'Ganjil'}`);
    setAtpSubject(activeClass?.subject || user.subject || 'Matematika');
    setAtpPhase(cps[0]?.phase || 'D');
    setAtpCpId(cps[0]?.id || '');
    setAtpStatus('draft');
    setAtpModalOpen(true);
  };

  const handleSaveAtpMeta = async (e: FormEvent) => {
    e.preventDefault();
    if (!atpTitle.trim()) return;
    const now = new Date().toISOString();
    const payload: CurriculumPlan = editingAtp
      ? {
          ...editingAtp,
          title: atpTitle.trim().slice(0, 200),
          subject: atpSubject.trim(),
          phase: atpPhase.trim(),
          cpId: atpCpId || undefined,
          status: atpStatus,
          calendarVersion: activeCalendar?.version ?? editingAtp.calendarVersion,
          version: editingAtp.version + 1,
          updatedAt: now,
        }
      : {
          id: createSafeId('atp'),
          ownerId: user.uid,
          schoolId,
          planType: 'atp',
          title: atpTitle.trim().slice(0, 200),
          subject: atpSubject.trim(),
          phase: atpPhase.trim(),
          classId: activeClass?.id,
          academicYear: activeCalendar?.academicYear || '2026/2027',
          semester: activeCalendar?.semester || 'Ganjil',
          cpId: atpCpId || undefined,
          tpIds: [],
          tpAllocations: {},
          calendarVersion: activeCalendar?.version ?? 0,
          status: atpStatus,
          version: 1,
          createdAt: now,
          updatedAt: now,
        };
    await onSaveCurriculumPlan(payload, editingAtp ? `Memperbarui ATP ${payload.title}` : `Membuat ATP ${payload.title}`);
    setSelectedAtpId(payload.id);
    setAtpModalOpen(false);
  };

  const updateAtpTpIds = async (nextTpIds: string[], summary: string) => {
    if (!activeAtp) return;
    await onSaveCurriculumPlan(
      {
        ...activeAtp,
        tpIds: nextTpIds,
        calendarVersion: activeCalendar?.version ?? activeAtp.calendarVersion,
        version: activeAtp.version + 1,
        updatedAt: new Date().toISOString(),
      },
      summary,
    );
  };

  const updateAtpAllocation = async (
    tpId: string,
    patch: { jp?: number; month?: string; weekLabel?: string; notes?: string },
  ) => {
    if (!activeAtp) return;
    const current = activeAtp.tpAllocations?.[tpId] || {
      jp: tpMap.get(tpId)?.timeAllocation ?? 4,
    };
    const nextAllocs = {
      ...(activeAtp.tpAllocations || {}),
      [tpId]: { ...current, ...patch },
    };
    await onSaveCurriculumPlan(
      {
        ...activeAtp,
        tpAllocations: nextAllocs,
        updatedAt: new Date().toISOString(),
      },
      `Mengubah alokasi TP pada ATP ${activeAtp.title || ''}`,
    );
  };

  const moveAtpTp = async (fromIdx: number, toIdx: number) => {
    if (!activeAtp) return;
    const list = [...(activeAtp.tpIds || [])];
    if (toIdx < 0 || toIdx >= list.length || fromIdx === toIdx) return;
    const [moved] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, moved);
    await updateAtpTpIds(list, 'Mengubah urutan TP dalam ATP');
  };

  const diagnostics = useMemo(
    () =>
      checkAtpDiagnostics(
        activeAtp,
        tps,
        totalEffectiveJp,
        activeCalendar?.version ?? null,
      ),
    [activeAtp, tps, totalEffectiveJp, activeCalendar],
  );

  const handlePrintCp = () => {
    const bodyHtml = cps
      .map(
        (cp, i) => `<div class="section-title">${i + 1}. ${escapeHtml(cp.subject)} — Fase ${escapeHtml(cp.phase)} ${cp.element ? `(${escapeHtml(cp.element)})` : ''}</div>
        <p>${escapeHtml(cp.description || '-')}</p>
        ${cp.sourceReference ? `<p style="font-size:9.5pt;color:#475569"><em>Sumber: ${escapeHtml(cp.sourceReference)}</em></p>` : ''}`,
      )
      .join('');
    printDocumentWithLetterhead({
      user,
      title: 'CAPAIAN PEMBELAJARAN (CP)',
      subtitle: `Tahun Ajaran ${activeCalendar?.academicYear || '2026/2027'} · Semester ${activeCalendar?.semester || 'Ganjil'}`,
      bodyHtml: bodyHtml || '<p>Belum ada data CP.</p>',
    });
  };

  const handlePrintAtp = () => {
    if (!activeAtp) return;
    const linkedCp = cps.find((c) => c.id === activeAtp.cpId);
    const rows = (activeAtp.tpIds || [])
      .map((id, idx) => {
        const tp = tpMap.get(id);
        if (!tp) return '';
        const alloc = activeAtp.tpAllocations?.[id];
        return `<tr>
          <td class="text-center">${idx + 1}</td>
          <td class="text-center"><strong>${escapeHtml(tp.code)}</strong></td>
          <td>${escapeHtml(tp.description)}</td>
          <td>${escapeHtml(tp.material || '-')}</td>
          <td class="text-center">${alloc?.jp ?? tp.timeAllocation ?? 0} JP</td>
          <td class="text-center">${escapeHtml([alloc?.month, alloc?.weekLabel].filter(Boolean).join(' / ') || '-')}</td>
        </tr>`;
      })
      .join('');
    printDocumentWithLetterhead({
      user,
      title: 'ALUR TUJUAN PEMBELAJARAN (ATP)',
      subtitle: `${activeAtp.title || activeAtp.subject} · Fase ${activeAtp.phase} · TA ${activeAtp.academicYear} · Semester ${activeAtp.semester}`,
      orientation: 'landscape',
      bodyHtml: `${linkedCp ? `<p><strong>CP (${escapeHtml(linkedCp.element || '-')}):</strong> ${escapeHtml(linkedCp.description || '-')}</p>` : ''}
      <table>
        <thead><tr><th style="width:6%">No</th><th style="width:10%">Kode</th><th>Tujuan Pembelajaran (TP)</th><th style="width:18%">Materi</th><th style="width:8%">JP</th><th style="width:16%">Bulan / Pekan</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="6" class="text-center">Belum ada TP di ATP ini.</td></tr>'}</tbody>
      </table>`,
    });
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'matrix', label: 'Tabel CP–TP–ATP (Siap Cetak)' },
              { id: 'mapper', label: `Alur AI Bertahap (${materials.length})` },
              { id: 'cp', label: `Capaian Pembelajaran (${cps.length})` },
              { id: 'tp', label: `Bank TP Terintegrasi (${tps.length})` },
              { id: 'atp', label: `Daftar ATP Resmi (${atps.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setSubTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                subTab === t.id
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : t.id === 'matrix'
                    ? 'bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-950/70'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              {t.id === 'matrix' && <Table2 className="w-3.5 h-3.5" />}
              {t.id === 'mapper' && <Sparkles className="w-3.5 h-3.5" />}
              {t.label}
            </button>
          ))}
        </div>
        <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-1.5 rounded-full">
          <Link2 className="w-3.5 h-3.5" />
          TP terhubung langsung ke Nilai, Jurnal & Rapot
        </div>
      </div>

      {/* CP TAB */}
      {subTab === 'cp' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button onClick={handlePrintCp} disabled={cps.length === 0} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold cursor-pointer disabled:opacity-50">
              <Printer className="w-3.5 h-3.5" /> Cetak CP
            </button>
            <button onClick={openNewCp} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer">
              <Plus className="w-4 h-4" /> Tambah / Tempel CP
            </button>
          </div>
          {cps.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-10 text-center space-y-2">
              <BookMarked className="w-8 h-8 mx-auto text-slate-400" />
              <p className="text-sm text-slate-500">Belum ada Capaian Pembelajaran (CP). Klik Tambah / Tempel CP untuk mulai.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {cps.map((cp) => (
                <article key={cp.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-bold text-indigo-600 dark:text-indigo-400">{cp.subject}</span>
                        <span aria-hidden="true">·</span>
                        <span>Fase {cp.phase}</span>
                        <span aria-hidden="true">·</span>
                        <span>TA {cp.academicYear} ({cp.semester})</span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${ADMIN_STATUS_META[cp.status].badgeClass}`}>
                          {ADMIN_STATUS_META[cp.status].label}
                        </span>
                      </div>
                      <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                        {cp.element || 'Capaian Pembelajaran Umum'}
                      </h3>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() =>
                          setAiState({
                            open: true,
                            task: 'suggest_tp',
                            title: 'Asisten Saran TP dari CP',
                            context: `Mapel: ${cp.subject}, Fase: ${cp.phase}\nCP: ${cp.description || ''}`,
                            onApply: (text) => {
                              notify('info', 'Salin rumusan TP yang dipilih di Bank TP Terintegrasi.');
                              navigator.clipboard?.writeText(text).catch(() => {});
                            },
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 text-xs font-semibold cursor-pointer"
                        title="Analisis CP & saran TP (opsional)"
                      >
                        <Sparkles className="w-3.5 h-3.5" /> Saran TP
                      </button>
                      <button onClick={() => handleDuplicateCp(cp)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" title="Duplikasi CP">
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => openEditCp(cp)} className="p-2 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer">
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => onDeleteCurriculumPlan(cp.id)} className="p-2 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-line leading-relaxed">
                    {cp.description}
                  </p>
                  {cp.sourceReference && (
                    <div className="text-[11px] text-slate-500 border-t border-slate-100 dark:border-slate-800 pt-2">
                      Sumber resmi: {cp.sourceReference}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TP TAB (Direct edit of existing LearningObjective) */}
      {subTab === 'tp' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Menggunakan koleksi <code className="font-mono">learningObjectives</code> yang sama dengan menu Nilai &amp; TP. Perubahan langsung tersinkron ke Gradebook, Jurnal, dan Nilai Rapot.
            </p>
            <button onClick={openNewTp} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer">
              <Plus className="w-4 h-4" /> Tambah TP
            </button>
          </div>
          <MaterialManagerPanel
            user={user}
            activeClass={activeClass}
            materials={materials}
            tps={tps}
            academicYear={activeCalendar?.academicYear || activeClass?.academicYear}
            semester={activeCalendar?.semester || activeClass?.semester}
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
                      const usage = checkTpUsage([tp.id], grades, curriculumPlans, lessonPlans, journals);
                      const linkedMats = (tp.materialIds || [])
                        .map((id) => materialMap.get(id))
                        .filter((m): m is LearningMaterial => Boolean(m));
                      return (
                        <tr key={tp.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                          <td className="py-3 px-4 font-mono font-bold text-indigo-600 dark:text-indigo-400">{tp.code}</td>
                          <td className="py-3 px-4 text-slate-800 dark:text-slate-200 max-w-md">{tp.description}</td>
                          <td className="py-3 px-3 text-slate-500 space-y-1">
                            {linkedMats.length > 0 ? (
                              <div className="flex flex-wrap gap-1">
                                {linkedMats.map((m) => (
                                  <span key={m.id} className="px-1.5 py-0.5 rounded bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-900 text-[10px] font-semibold text-sky-700 dark:text-sky-300">
                                    {m.name}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <div>{tp.material || <span className="text-amber-600">Belum terhubung materi</span>}</div>
                            )}
                            {tp.indicators && <div className="text-[10px] truncate max-w-[200px]">{tp.indicators}</div>}
                          </td>
                          <td className="py-3 px-3 text-center font-mono">{tp.timeAllocation ?? '-'}</td>
                          <td className="py-3 px-3 text-center whitespace-nowrap">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${usage.hasGrades ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300' : 'bg-slate-100 text-slate-500 dark:bg-slate-800'}`}>
                              {usage.gradedStudentCount} nilai · {usage.atpCount} ATP · {usage.rppCount} RPP
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <button onClick={() => openEditTp(tp)} className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer">
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button onClick={() => handleSafeDeleteTp(tp)} className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer" title={usage.hasGrades ? 'Terkunci: sudah ada nilai siswa' : 'Hapus TP'}>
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

      {/* ATP TAB */}
      {subTab === 'atp' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {atps.length > 0 && (
                <select
                  value={activeAtp?.id || ''}
                  onChange={(e) => setSelectedAtpId(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                >
                  {atps.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.title || a.subject} ({ADMIN_STATUS_META[a.status].label})
                    </option>
                  ))}
                </select>
              )}
              {activeAtp && (
                <>
                  <button
                    onClick={() => {
                      setEditingAtp(activeAtp);
                      setAtpTitle(activeAtp.title || activeAtp.subject);
                      setAtpSubject(activeAtp.subject);
                      setAtpPhase(activeAtp.phase);
                      setAtpCpId(activeAtp.cpId || '');
                      setAtpStatus(activeAtp.status);
                      setAtpModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" /> Info ATP
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDeleteCurriculumPlan(activeAtp.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-950/70 text-rose-700 dark:text-rose-300 text-xs font-semibold cursor-pointer"
                    title={`Hapus ATP ${activeAtp.title || activeAtp.subject}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Hapus ATP
                  </button>
                </>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {activeAtp && (
                <>
                  <button
                    onClick={() =>
                      exportAtpExcel({
                        atp: activeAtp,
                        cp: cps.find((c) => c.id === activeAtp.cpId),
                        tps,
                        schoolName: user.schoolName,
                        teacherName: user.fullName,
                      })
                    }
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> Excel
                  </button>
                  <button
                    onClick={handlePrintAtp}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" /> Cetak / PDF
                  </button>
                </>
              )}
              <button onClick={openNewAtp} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer">
                <Plus className="w-4 h-4" /> Buat ATP Baru
              </button>
            </div>
          </div>

          {!activeAtp ? (
            <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-10 text-center text-sm text-slate-500">
              Belum ada Alur Tujuan Pembelajaran (ATP). Klik Buat ATP Baru untuk menyusun urutan TP.
            </div>
          ) : (
            <div className="space-y-4">
              {/* Diagnostics */}
              {diagnostics.length > 0 && (
                <div className="space-y-2">
                  {diagnostics.map((d, i) => (
                    <div
                      key={i}
                      className={`rounded-xl px-4 py-2.5 text-xs flex items-center gap-2 border ${
                        d.level === 'warning'
                          ? 'bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-950/30 dark:border-amber-900 dark:text-amber-300'
                          : d.level === 'ok'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/30 dark:border-emerald-900 dark:text-emerald-300'
                            : 'bg-sky-50 border-sky-200 text-sky-800 dark:bg-sky-950/30 dark:border-sky-900 dark:text-sky-300'
                      }`}
                    >
                      {d.level === 'warning' ? <AlertTriangle className="w-4 h-4 shrink-0" /> : d.level === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <Info className="w-4 h-4 shrink-0" />}
                      <span>{d.message}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Add TP to ATP */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
                <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Tambahkan TP ke Urutan ATP (referensi ID — tidak menggandakan data TP)
                </div>
                <div className="flex flex-wrap gap-2">
                  {tps
                    .filter((t) => !(activeAtp.tpIds || []).includes(t.id))
                    .map((tp) => (
                      <button
                        key={tp.id}
                        type="button"
                        onClick={() => updateAtpTpIds([...(activeAtp.tpIds || []), tp.id], `Menambahkan ${tp.code} ke ATP`)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-dashed border-indigo-300 dark:border-indigo-700 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" /> {tp.code}
                      </button>
                    ))}
                  {tps.filter((t) => !(activeAtp.tpIds || []).includes(t.id)).length === 0 && (
                    <span className="text-xs text-slate-400">Semua TP sudah masuk ke ATP ini.</span>
                  )}
                </div>
              </div>

              {/* Ordered ATP List (Drag & Drop + Mobile Arrows) */}
              <div className="space-y-2.5">
                {(activeAtp.tpIds || []).map((tpId, idx) => {
                  const tp = tpMap.get(tpId);
                  if (!tp) return null;
                  const alloc = activeAtp.tpAllocations?.[tpId] || { jp: tp.timeAllocation ?? 4 };
                  return (
                    <div
                      key={tpId}
                      draggable
                      onDragStart={() => setDragIdx(idx)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => {
                        if (dragIdx !== null && dragIdx !== idx) moveAtpTp(dragIdx, idx);
                        setDragIdx(null);
                      }}
                      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center gap-3"
                    >
                      <div className="flex items-start gap-2.5 flex-1 min-w-0">
                        <GripVertical className="w-4 h-4 text-slate-400 mt-1 shrink-0 hidden sm:block cursor-grab" />
                        <div className="w-6 h-6 rounded-lg bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 font-mono text-xs font-bold flex items-center justify-center shrink-0">
                          {idx + 1}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="font-mono text-xs font-bold text-indigo-600 dark:text-indigo-400">{tp.code}</div>
                          <div className="text-xs sm:text-sm text-slate-800 dark:text-slate-200">{tp.description}</div>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <input
                          type="number"
                          min={0}
                          max={200}
                          value={alloc.jp ?? 0}
                          onChange={(e) => updateAtpAllocation(tpId, { jp: Number(e.target.value) })}
                          className="w-16 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono text-center"
                          title="Alokasi JP"
                        />
                        <span className="text-[11px] text-slate-400">JP</span>
                        <input
                          type="month"
                          value={alloc.month || ''}
                          onChange={(e) => updateAtpAllocation(tpId, { month: e.target.value })}
                          className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono"
                        />
                        <button onClick={() => moveAtpTp(idx, idx - 1)} disabled={idx === 0} className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-30 cursor-pointer" aria-label="Naikkan urutan">
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => moveAtpTp(idx, idx + 1)} disabled={idx === (activeAtp.tpIds || []).length - 1} className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-30 cursor-pointer" aria-label="Turunkan urutan">
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => updateAtpTpIds((activeAtp.tpIds || []).filter((id) => id !== tpId), `Mengeluarkan ${tp.code} dari ATP`)}
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                          title="Keluarkan dari ATP (TP asli tidak terhapus)"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 5-COLUMN BORDERED MATRIX TABLE TAB */}
      {subTab === 'matrix' && (
        <CpTpAtpMatrixView
          user={user}
          activeClass={activeClass}
          userClasses={userClasses}
          tps={tps}
          materials={materials}
          activeCalendar={activeCalendar}
          mappings={tpAtpMappings}
          onSaveMapping={onSaveTpAtpMapping}
          onDeleteMapping={onDeleteTpAtpMapping}
          onSaveTp={onSaveTp}
          onOpenBankTp={() => setSubTab('tp')}
          notify={notify}
        />
      )}

      {/* AI TP–ATP MAPPER TAB */}
      {subTab === 'mapper' && (
        <TpAtpMapperView
          user={user}
          activeClass={activeClass}
          tps={tps}
          materials={materials}
          cps={cps}
          activeCalendar={activeCalendar}
          mappings={tpAtpMappings}
          onSaveMapping={onSaveTpAtpMapping}
          onDeleteMapping={onDeleteTpAtpMapping}
          onSyncAtpToCurriculum={onSaveCurriculumPlan}
          onSaveMaterial={onSaveMaterial}
          onDeleteMaterial={onDeleteMaterial}
          onOpenBankTp={() => setSubTab('tp')}
          notify={notify}
        />
      )}

      {/* CP Modal */}
      {cpModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px]">
          <form onSubmit={handleSaveCp} className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold">{editingCp ? 'Edit Capaian Pembelajaran' : 'Tambah / Tempel CP'}</h3>
              <button type="button" onClick={() => setCpModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="col-span-2">
                <label className="block text-xs font-semibold mb-1">Mata Pelajaran</label>
                <input value={cpSubject} onChange={(e) => setCpSubject(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" required />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Fase</label>
                <input value={cpPhase} onChange={(e) => setCpPhase(e.target.value)} placeholder="D" className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" required />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Status</label>
                <select value={cpStatus} onChange={(e) => setCpStatus(e.target.value as AdminDocStatus)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
                  {(['draft', 'review', 'final'] as AdminDocStatus[]).map((s) => (
                    <option key={s} value={s}>{ADMIN_STATUS_META[s].label}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Elemen</label>
                <input value={cpElement} onChange={(e) => setCpElement(e.target.value)} placeholder="Contoh: Geometri / Bilangan" className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Sumber Referensi</label>
                <input value={cpSource} onChange={(e) => setCpSource(e.target.value)} placeholder="Nomor SK / Dokumen CP resmi" className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Deskripsi CP (Tempel teks resmi)</label>
              <textarea rows={5} value={cpDesc} onChange={(e) => setCpDesc(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" required />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCpModalOpen(false)} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer">Batal</button>
              <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold cursor-pointer"><Save className="w-3.5 h-3.5" /> Simpan CP</button>
            </div>
          </form>
        </div>
      )}

      {/* TP Modal */}
      {tpModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px]">
          <form onSubmit={handleSaveTpSubmit} className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold">{editingTp ? 'Edit TP (Terhubung ke Nilai & Rapot)' : 'Tambah TP Baru (Terintegrasi)'}</h3>
              <button type="button" onClick={() => setTpModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Kode TP</label>
                <input value={tpCode} onChange={(e) => setTpCode(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono" required />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Alokasi (JP)</label>
                <input type="number" min={0} max={200} value={tpHours} onChange={(e) => setTpHours(Number(e.target.value))} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Bobot (%)</label>
                <input type="number" min={0} max={100} value={tpWeight} onChange={(e) => setTpWeight(Number(e.target.value))} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Tautkan ke CP (Opsional)</label>
              <select value={tpCpId} onChange={(e) => setTpCpId(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
                <option value="">-- Tidak ditautkan --</option>
                {cps.map((cp) => (
                  <option key={cp.id} value={cp.id}>{cp.subject} · {cp.element || cp.phase}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Deskripsi TP (dipakai juga di deskripsi Nilai Rapot)</label>
              <textarea rows={3} value={tpDesc} onChange={(e) => setTpDesc(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" required />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Hubungkan ke Materi Pembelajaran</label>
              {materials.length === 0 ? (
                <p className="text-[11px] text-slate-500 bg-slate-50 dark:bg-slate-800/60 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2">
                  Belum ada materi terdaftar. Tambahkan di panel <strong>Kelola Materi Pembelajaran</strong> pada tab Bank TP Terintegrasi.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-32 overflow-y-auto p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40">
                  {materials.map((m) => {
                    const checked = tpMaterialIds.includes(m.id);
                    return (
                      <label key={m.id} className={`flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs cursor-pointer ${checked ? 'bg-indigo-100/80 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-200 font-semibold' : 'text-slate-700 dark:text-slate-300'}`}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setTpMaterialIds((prev) =>
                              prev.includes(m.id) ? prev.filter((id) => id !== m.id) : [...prev, m.id],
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
              <label className="block text-xs font-semibold mb-1">Ringkasan Materi (Opsional / otomatis terisi)</label>
              <input value={tpMaterial} onChange={(e) => setTpMaterial(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Indikator Ketercapaian (Opsional)</label>
              <textarea rows={2} value={tpIndicators} onChange={(e) => setTpIndicators(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setTpModalOpen(false)} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer">Batal</button>
              <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold cursor-pointer"><Save className="w-3.5 h-3.5" /> Simpan TP</button>
            </div>
          </form>
        </div>
      )}

      {/* ATP Modal */}
      {atpModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px]">
          <form onSubmit={handleSaveAtpMeta} className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold">{editingAtp ? 'Edit Informasi ATP' : 'Buat ATP Baru'}</h3>
              <button type="button" onClick={() => setAtpModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Judul ATP</label>
              <input value={atpTitle} onChange={(e) => setAtpTitle(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" required />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Mapel</label>
                <input value={atpSubject} onChange={(e) => setAtpSubject(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" required />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Fase</label>
                <input value={atpPhase} onChange={(e) => setAtpPhase(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" required />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Status</label>
                <select value={atpStatus} onChange={(e) => setAtpStatus(e.target.value as AdminDocStatus)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
                  {(['draft', 'review', 'final', 'needs_update'] as AdminDocStatus[]).map((s) => (
                    <option key={s} value={s}>{ADMIN_STATUS_META[s].label}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">CP Acuan</label>
              <select value={atpCpId} onChange={(e) => setAtpCpId(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
                <option value="">-- Pilih CP --</option>
                {cps.map((cp) => (
                  <option key={cp.id} value={cp.id}>{cp.subject} · {cp.element || cp.phase}</option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAtpModalOpen(false)} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer">Batal</button>
              <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 text-white text-xs font-semibold cursor-pointer"><Save className="w-3.5 h-3.5" /> Simpan ATP</button>
            </div>
          </form>
        </div>
      )}

      <AiAssistantPanel
        open={aiState.open}
        onClose={() => setAiState((s) => ({ ...s, open: false }))}
        task={aiState.task}
        title={aiState.title}
        contextText={aiState.context}
        subject={activeClass?.subject || user.subject || 'Umum'}
        onApplyText={aiState.onApply}
      />
    </div>
  );
}
