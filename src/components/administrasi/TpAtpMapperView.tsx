import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Sparkles,
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Info,
  Save,
  Printer,
  Download,
  RefreshCw,
  Lock,
  Unlock,
  ArrowUp,
  ArrowDown,
  GitMerge,
  Scissors,
  ShieldCheck,
  Table2,
  LayoutGrid,
  ChevronRight,
  ChevronLeft,
  Pencil,
  RotateCcw,
  X,
  Link2,
  Loader2,
  FileSpreadsheet,
} from 'lucide-react';
import {
  createSafeId,
  formatDateIndo,
  type AtpValidationReport,
  type CurriculumElementItem,
  type CurriculumPlan,
  type GeneratedAtpItem,
  type LearningObjective,
  type MappingDiagnosticItem,
  type SchoolCalendar,
  type SchoolClass,
  type TpAtpMappingDoc,
  type TpElementMapping,
  type TpMappingConfidence,
  type TpMappingVerificationStatus,
  type UserProfile,
} from '../../types/edulog';
import {
  buildElementsFromPreset,
  computeLocalMappingDiagnostics,
  computeValidationFallback,
  createEmptyTpAtpMapping,
  isAtpTooSimilarToTp,
  sanitizeIssuesList,
  SUBJECT_ELEMENT_PRESETS,
  syncTpListIntoMappings,
  TP_CONFIDENCE_META,
  TP_VERIF_META,
  WORKFLOW_STATUS_META,
} from '../../utils/tpAtpPresets';
import { runTpAtpAsyncJob } from '../../utils/tpAtpApi';
import {
  exportTpAtpExcel,
  printGeneratedAtpWithLetterhead,
  printTpListWithLetterhead,
  printTpMappingWithLetterhead,
} from '../../utils/tpAtpExport';

interface TpAtpMapperViewProps {
  user: UserProfile;
  activeClass: SchoolClass | null;
  tps: LearningObjective[];
  cps: CurriculumPlan[];
  activeCalendar: SchoolCalendar | null;
  mappings: TpAtpMappingDoc[];
  onSaveMapping: (doc: TpAtpMappingDoc, summary: string) => Promise<void>;
  onDeleteMapping: (id: string) => Promise<void>;
  onSyncAtpToCurriculum: (plan: CurriculumPlan, summary: string) => Promise<void>;
  onOpenBankTp: () => void;
  notify: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
}

const STAGES = [
  { id: 1, short: 'CP & Elemen', title: 'Data CP & Elemen' },
  { id: 2, short: 'Daftar TP', title: 'Daftar TP' },
  { id: 3, short: 'Analisis AI', title: 'Analisis AI' },
  { id: 4, short: 'Pemetaan', title: 'Pemetaan TP' },
  { id: 5, short: 'Verifikasi', title: 'Verifikasi Guru' },
  { id: 6, short: 'Generate ATP', title: 'Generate ATP' },
  { id: 7, short: 'Edit & Validasi', title: 'Edit & Validasi ATP' },
  { id: 8, short: 'Simpan & Cetak', title: 'Simpan & Cetak' },
] as const;

export function TpAtpMapperView({
  user,
  activeClass,
  tps,
  cps,
  activeCalendar,
  mappings,
  onSaveMapping,
  onDeleteMapping,
  onSyncAtpToCurriculum,
  onOpenBankTp,
  notify,
}: TpAtpMapperViewProps) {
  const schoolId = user.schoolId || 'school_default';
  const sortedMappings = useMemo(
    () => [...mappings].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [mappings],
  );

  const [activeDocId, setActiveDocId] = useState<string>(sortedMappings[0]?.id || '');
  const [draft, setDraft] = useState<TpAtpMappingDoc>(() => {
    if (sortedMappings[0]) {
      return {
        ...sortedMappings[0],
        tpMappings: syncTpListIntoMappings(sortedMappings[0].tpMappings, tps),
      };
    }
    return createEmptyTpAtpMapping({
      ownerId: user.uid,
      schoolId,
      subject: activeClass?.subject || user.subject || 'Bahasa Indonesia',
      phase: user.educationLevel === 'SD' ? 'C' : user.educationLevel === 'SMP' ? 'D' : 'E',
      classId: activeClass?.id,
      className: activeClass?.name,
      academicYear: activeCalendar?.academicYear || activeClass?.academicYear || '2026/2027',
      semester: activeCalendar?.semester || activeClass?.semester || 'Ganjil',
      cpId: cps[0]?.id,
      cpText: cps[0]?.description || '',
      cpSourceReference: cps[0]?.sourceReference || '',
      tps,
    });
  });

  const [stage, setStage] = useState<number>(1);
  const [selectedTpIds, setSelectedTpIds] = useState<string[]>(() => tps.map((t) => t.id));
  const [dashboardView, setDashboardView] = useState<'table' | 'grouped'>('table');
  const [allowUnverifiedAtp, setAllowUnverifiedAtp] = useState(false);
  const [printAtpElementId, setPrintAtpElementId] = useState<string>('all');
  const [regenConfirmOpen, setRegenConfirmOpen] = useState(false);
  const [editingAtpId, setEditingAtpId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Element editor modal/inline state
  const [newElName, setNewElName] = useState('');
  const [newElDesc, setNewElDesc] = useState('');

  // Async AI progress state
  const [aiBusyLabel, setAiBusyLabel] = useState<string | null>(null);
  const [aiElapsed, setAiElapsed] = useState(0);
  const [aiError, setAiError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Keep TP list synchronized safely WITHOUT overwriting manual edits or IDs
  useEffect(() => {
    setDraft((prev) => {
      const synced = syncTpListIntoMappings(prev.tpMappings, tps);
      const changed =
        synced.length !== prev.tpMappings.length ||
        synced.some(
          (m, idx) =>
            m.tpId !== prev.tpMappings[idx]?.tpId ||
            m.tpCode !== prev.tpMappings[idx]?.tpCode ||
            m.tpDescription !== prev.tpMappings[idx]?.tpDescription,
        );
      if (!changed) return prev;
      return {
        ...prev,
        tpMappings: synced,
        mappingDiagnostics: computeLocalMappingDiagnostics(
          prev.elements,
          synced,
          prev.mappingDiagnostics.filter((d) => d.id.startsWith('diag_ai_')),
        ),
      };
    });
    setSelectedTpIds((prev) => {
      const valid = new Set(tps.map((t) => t.id));
      const kept = prev.filter((id) => valid.has(id));
      return kept.length > 0 ? kept : tps.map((t) => t.id);
    });
  }, [tps]);

  // Switch active saved mapping when selected
  const handleSelectSavedDoc = (id: string) => {
    const found = sortedMappings.find((m) => m.id === id);
    if (!found) return;
    setActiveDocId(found.id);
    setDraft({
      ...found,
      tpMappings: syncTpListIntoMappings(found.tpMappings, tps),
    });
    setAiError(null);
  };

  const handleCreateNewDoc = () => {
    const fresh = createEmptyTpAtpMapping({
      ownerId: user.uid,
      schoolId,
      subject: activeClass?.subject || user.subject || 'Bahasa Indonesia',
      phase: user.educationLevel === 'SD' ? 'C' : user.educationLevel === 'SMP' ? 'D' : 'E',
      classId: activeClass?.id,
      className: activeClass?.name,
      academicYear: activeCalendar?.academicYear || activeClass?.academicYear || '2026/2027',
      semester: activeCalendar?.semester || activeClass?.semester || 'Ganjil',
      cpId: cps[0]?.id,
      cpText: cps[0]?.description || '',
      cpSourceReference: cps[0]?.sourceReference || '',
      tps,
    });
    setActiveDocId(fresh.id);
    setDraft(fresh);
    setStage(1);
    setAiError(null);
    notify('info', 'Lembar kerja AI TP–ATP Mapper baru siap digunakan.');
  };

  const elMap = useMemo(() => new Map(draft.elements.map((e) => [e.id, e])), [draft.elements]);
  const tpObjMap = useMemo(() => new Map(tps.map((t) => [t.id, t])), [tps]);
  const tpMapById = useMemo(() => new Map(draft.tpMappings.map((m) => [m.tpId, m])), [draft.tpMappings]);

  const diagnostics = useMemo(
    () =>
      computeLocalMappingDiagnostics(
        draft.elements,
        draft.tpMappings,
        draft.mappingDiagnostics.filter((d) => d.id.startsWith('diag_ai_')),
      ),
    [draft.elements, draft.tpMappings, draft.mappingDiagnostics],
  );

  // Dashboard metrics
  const stats = useMemo(() => {
    const total = draft.tpMappings.length;
    const mapped = draft.tpMappings.filter(
      (m) => m.primaryElementId && elMap.has(m.primaryElementId),
    ).length;
    const approved = draft.tpMappings.filter((m) => m.verificationStatus === 'approved').length;
    const waiting = draft.tpMappings.filter((m) => m.verificationStatus === 'pending').length;
    const lowConf = draft.tpMappings.filter((m) => m.confidenceLevel === 'rendah' && m.analyzedAt).length;
    const problemCount = draft.tpMappings.filter((m) => m.issues.length > 0 || m.verificationStatus === 'needs_revision').length;
    const emptyElements = draft.elements.filter(
      (el) => !draft.tpMappings.some((m) => m.primaryElementId === el.id),
    );
    return { total, mapped, approved, waiting, lowConf, problemCount, emptyElements };
  }, [draft.tpMappings, draft.elements, elMap]);

  const allMappedVerified =
    stats.total > 0 &&
    draft.tpMappings.every(
      (m) =>
        m.verificationStatus === 'approved' ||
        m.verificationStatus === 'ignored',
    );

  const persistDoc = async (next: TpAtpMappingDoc, summary: string) => {
    setSaving(true);
    try {
      const now = new Date().toISOString();
      const nextVersion = next.version + (activeDocId === next.id && sortedMappings.some((x) => x.id === next.id) ? 1 : 0);
      const record: TpAtpMappingDoc = {
        ...next,
        mappingDiagnostics: computeLocalMappingDiagnostics(
          next.elements,
          next.tpMappings,
          next.mappingDiagnostics.filter((d) => d.id.startsWith('diag_ai_')),
        ),
        version: Math.max(1, nextVersion),
        history: [
          {
            version: Math.max(1, nextVersion),
            summary: summary.slice(0, 200),
            at: now,
            by: user.fullName,
          },
          ...next.history,
        ].slice(0, 35),
        updatedAt: now,
      };
      setDraft(record);
      setActiveDocId(record.id);
      await onSaveMapping(record, summary);
    } finally {
      setSaving(false);
    }
  };

  // ===== Stage 1: Element CRUD =====
  const handleLoadPreset = (presetKey: string) => {
    const fresh = buildElementsFromPreset(presetKey);
    setDraft((prev) => ({
      ...prev,
      elements: fresh,
      tpMappings: prev.tpMappings.map((m) => ({
        ...m,
        primaryElementId: '',
        aiRecommendedElementId: '',
        secondaryElementIds: [],
        verificationStatus: m.isManualOverride ? m.verificationStatus : 'unmapped',
      })),
    }));
    notify('info', 'Preset elemen dimuat. Silakan sesuaikan nama atau deskripsi sesuai CP.');
  };

  const handleAddElement = () => {
    if (!newElName.trim()) {
      notify('warning', 'Nama elemen wajib diisi.');
      return;
    }
    if (draft.elements.length >= 20) {
      notify('warning', 'Maksimal 20 elemen per mata pelajaran.');
      return;
    }
    const item: CurriculumElementItem = {
      id: createSafeId('elm'),
      name: newElName.trim().slice(0, 120),
      description: newElDesc.trim().slice(0, 600),
      cpExcerpt: '',
      order: draft.elements.length + 1,
    };
    setDraft((prev) => ({ ...prev, elements: [...prev.elements, item] }));
    setNewElName('');
    setNewElDesc('');
  };

  const handleUpdateElement = (id: string, patch: Partial<CurriculumElementItem>) => {
    setDraft((prev) => ({
      ...prev,
      elements: prev.elements.map((e) => (e.id === id ? { ...e, ...patch } : e)),
      atpItems: patch.name
        ? prev.atpItems.map((it) => (it.elementId === id ? { ...it, elementName: patch.name! } : it))
        : prev.atpItems,
    }));
  };

  const handleDeleteElement = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      elements: prev.elements.filter((e) => e.id !== id),
      tpMappings: prev.tpMappings.map((m) =>
        m.primaryElementId === id
          ? { ...m, primaryElementId: '', verificationStatus: 'unmapped' }
          : { ...m, secondaryElementIds: m.secondaryElementIds.filter((s) => s !== id) },
      ),
    }));
  };

  const handleImportExistingCp = (cpId: string) => {
    const found = cps.find((c) => c.id === cpId);
    if (!found) return;
    setDraft((prev) => ({
      ...prev,
      cpId: found.id,
      subject: found.subject || prev.subject,
      phase: found.phase || prev.phase,
      cpText: found.description || prev.cpText,
      cpSourceReference: found.sourceReference || prev.cpSourceReference,
    }));
    notify('success', `CP "${found.element || found.subject}" dimuat sebagai referensi resmi.`);
  };

  // ===== Stage 3: AI Analyze TP Elements =====
  const handleAnalyzeWithAi = async () => {
    if (draft.elements.length === 0) {
      notify('warning', 'Tambahkan minimal satu elemen CP pada Tahap 1.');
      return;
    }
    const targetTps = tps.filter((t) => selectedTpIds.includes(t.id));
    if (targetTps.length === 0) {
      notify('warning', 'Pilih minimal satu TP pada Tahap 2 untuk dianalisis.');
      return;
    }

    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setAiError(null);
    setAiBusyLabel('AI sedang membaca substansi TP & memetakan ke elemen...');
    setAiElapsed(0);

    const res = await runTpAtpAsyncJob<{
      mappings: Array<{
        tpId: string;
        primaryElementId: string;
        secondaryElementIds: string[];
        mainCompetency?: string;
        dominantActivity?: string;
        objectMaterial?: string;
        expectedProduct?: string;
        indicatorSummary?: string;
        cpAlignment?: string;
        rationale: string;
        confidenceLevel: TpMappingConfidence;
        confidenceNote?: string;
        issues: unknown[];
      }>;
      diagnostics: MappingDiagnosticItem[];
    }>(
      '/api/tp-atp/analyze-elements/start',
      {
        subject: draft.subject,
        phase: draft.phase,
        className: draft.className || '',
        cpText: draft.cpText,
        elements: draft.elements,
        tps: targetTps.map((t) => ({
          id: t.id,
          code: t.code,
          description: t.description,
          material: t.material || '',
          indicators: t.indicators || '',
        })),
      },
      (sec) => setAiElapsed(sec),
      ac.signal,
    );

    setAiBusyLabel(null);
    if (!res.ok) {
      setAiError(res.error);
      notify('error', res.error);
      return;
    }

    const now = new Date().toISOString();
    const aiMap = new Map(res.data.mappings.map((m) => [m.tpId, m]));
    let preservedManualCount = 0;

    const nextMappings: TpElementMapping[] = draft.tpMappings.map((cur) => {
      const aiRow = aiMap.get(cur.tpId);
      if (!aiRow) return cur;
      // NEVER overwrite teacher's manual override!
      if (cur.isManualOverride) {
        preservedManualCount += 1;
        return {
          ...cur,
          aiRecommendedElementId: aiRow.primaryElementId,
          mainCompetency: aiRow.mainCompetency || cur.mainCompetency,
          dominantActivity: aiRow.dominantActivity || cur.dominantActivity,
          objectMaterial: aiRow.objectMaterial || cur.objectMaterial,
          expectedProduct: aiRow.expectedProduct || cur.expectedProduct,
          indicatorSummary: aiRow.indicatorSummary || cur.indicatorSummary,
          cpAlignment: aiRow.cpAlignment || cur.cpAlignment,
          confidenceNote: aiRow.confidenceNote || cur.confidenceNote,
          issues: sanitizeIssuesList(aiRow.issues),
          analyzedAt: now,
        };
      }
      return {
        ...cur,
        primaryElementId: aiRow.primaryElementId,
        aiRecommendedElementId: aiRow.primaryElementId,
        secondaryElementIds: aiRow.secondaryElementIds,
        mainCompetency: aiRow.mainCompetency,
        dominantActivity: aiRow.dominantActivity,
        objectMaterial: aiRow.objectMaterial,
        expectedProduct: aiRow.expectedProduct,
        indicatorSummary: aiRow.indicatorSummary,
        cpAlignment: aiRow.cpAlignment,
        rationale: aiRow.rationale,
        confidenceLevel: aiRow.confidenceLevel,
        confidenceNote: aiRow.confidenceNote,
        verificationStatus: aiRow.primaryElementId ? 'pending' : 'unmapped',
        issues: sanitizeIssuesList(aiRow.issues),
        analyzedAt: now,
      };
    });

    const nextDiags = computeLocalMappingDiagnostics(
      draft.elements,
      nextMappings,
      res.data.diagnostics || [],
    );
    const updated: TpAtpMappingDoc = {
      ...draft,
      tpMappings: nextMappings,
      mappingDiagnostics: nextDiags,
      status: 'analyzed',
    };
    setDraft(updated);
    setStage(4);
    notify(
      'success',
      preservedManualCount > 0
        ? `Analisis AI selesai (${res.data.mappings.length} TP). ${preservedManualCount} koreksi manual guru tetap dipertahankan.`
        : `Analisis AI selesai memetakan ${res.data.mappings.length} TP. Silakan tinjau & verifikasi.`,
    );
  };

  // ===== Stage 4 & 5: Manual Correction & Verification =====
  const updateMappingRow = (tpId: string, patch: Partial<TpElementMapping>) => {
    setDraft((prev) => ({
      ...prev,
      tpMappings: prev.tpMappings.map((m) => (m.tpId === tpId ? { ...m, ...patch } : m)),
    }));
  };

  const handleApproveAllMappings = () => {
    setDraft((prev) => ({
      ...prev,
      tpMappings: prev.tpMappings.map((m) =>
        m.primaryElementId && m.verificationStatus !== 'ignored'
          ? { ...m, verificationStatus: 'approved' }
          : m,
      ),
      status: 'verified',
    }));
    notify('success', 'Seluruh TP yang sudah memiliki elemen disetujui.');
  };

  // ===== Stage 6: AI ATP Generator =====
  const executeGenerateAtp = async (overwriteManual: boolean) => {
    const scope = draft.atpSettings.scope;
    const eligibleTps = draft.tpMappings.filter(
      (m) =>
        m.primaryElementId &&
        m.verificationStatus !== 'ignored' &&
        (allowUnverifiedAtp || m.verificationStatus === 'approved') &&
        (scope === 'all' || m.primaryElementId === scope),
    );
    if (eligibleTps.length === 0) {
      notify(
        'warning',
        allowUnverifiedAtp
          ? 'Belum ada TP yang dipetakan ke elemen pada cakupan ini.'
          : 'Belum ada TP yang diverifikasi/disetujui. Setujui pemetaan pada Tahap 5 atau aktifkan opsi Draf Sementara.',
      );
      return;
    }

    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setAiError(null);
    setAiBusyLabel('AI sedang menyusun alur tujuan pembelajaran (ATP)...');
    setAiElapsed(0);

    const res = await runTpAtpAsyncJob<{
      atpItems: Array<{
        elementId: string;
        elementName: string;
        sourceTpIds: string[];
        sourceTpCodes: string[];
        formulation: string;
        pedagogicalRationale?: string;
        crossElementLink?: string;
        estimatedJp?: number;
      }>;
    }>(
      '/api/tp-atp/generate-atp/start',
      {
        subject: draft.subject,
        phase: draft.phase,
        className: draft.className || '',
        cpText: draft.cpText,
        scope,
        depthLevel: draft.atpSettings.depthLevel,
        languageStyle: draft.atpSettings.languageStyle,
        elements: draft.elements,
        mappedTps: eligibleTps.map((m) => ({
          tpId: m.tpId,
          tpCode: m.tpCode,
          tpDescription: m.tpDescription,
          primaryElementId: m.primaryElementId,
          mainCompetency: m.mainCompetency || '',
          timeAllocation: tpObjMap.get(m.tpId)?.timeAllocation ?? 0,
        })),
      },
      (sec) => setAiElapsed(sec),
      ac.signal,
    );

    setAiBusyLabel(null);
    if (!res.ok) {
      setAiError(res.error);
      notify('error', res.error);
      return;
    }

    const keptManualOrOther = draft.atpItems.filter((item) => {
      if (scope !== 'all' && item.elementId !== scope) return true;
      if (!overwriteManual && (item.isManualEdit || item.isLocked)) return true;
      return false;
    });

    const newRows: GeneratedAtpItem[] = res.data.atpItems.map((it, idx) => ({
      id: createSafeId('atpi'),
      order: keptManualOrOther.length + idx + 1,
      elementId: it.elementId,
      elementName: it.elementName,
      sourceTpIds: it.sourceTpIds,
      sourceTpCodes: it.sourceTpCodes,
      formulation: it.formulation,
      pedagogicalRationale: it.pedagogicalRationale,
      crossElementLink: it.crossElementLink,
      estimatedJp: it.estimatedJp,
      isManualEdit: false,
      isLocked: false,
      status: 'draft',
    }));

    const combined = [...keptManualOrOther, ...newRows].map((it, idx) => ({
      ...it,
      order: idx + 1,
    }));

    setDraft((prev) => ({
      ...prev,
      atpItems: combined,
      status: 'atp_ready',
    }));
    setStage(7);
    notify('success', `${newRows.length} rumusan ATP berhasil disusun AI. Silakan tinjau & sunting.`);
  };

  const handleTriggerGenerateAtp = () => {
    const hasProtected = draft.atpItems.some(
      (i) =>
        (i.isManualEdit || i.isLocked) &&
        (draft.atpSettings.scope === 'all' || i.elementId === draft.atpSettings.scope),
    );
    if (hasProtected) {
      setRegenConfirmOpen(true);
      return;
    }
    void executeGenerateAtp(false);
  };

  const handleAddManualAtpRow = () => {
    const firstEl = draft.elements[0];
    const firstTp = draft.tpMappings.find((m) => m.primaryElementId === firstEl?.id) || draft.tpMappings[0];
    const row: GeneratedAtpItem = {
      id: createSafeId('atpi'),
      order: draft.atpItems.length + 1,
      elementId: firstEl?.id || '',
      elementName: firstEl?.name || 'Umum',
      sourceTpIds: firstTp ? [firstTp.tpId] : [],
      sourceTpCodes: firstTp ? [firstTp.tpCode] : [],
      formulation: '',
      pedagogicalRationale: '',
      isManualEdit: true,
      isLocked: false,
      status: 'draft',
    };
    setDraft((prev) => ({ ...prev, atpItems: [...prev.atpItems, row] }));
    setEditingAtpId(row.id);
    setStage(7);
  };

  // ===== Stage 7: ATP Edit, Regenerate 1, Merge, Split, Validate =====
  const handleRegenSingleAtp = async (item: GeneratedAtpItem) => {
    if (item.isLocked) {
      notify('warning', 'Buka kunci baris ATP ini terlebih dahulu sebelum generate ulang.');
      return;
    }
    const sourceTps = item.sourceTpIds
      .map((id) => tpMapById.get(id))
      .filter((x): x is TpElementMapping => Boolean(x))
      .map((m) => ({ code: m.tpCode, description: m.tpDescription }));
    if (sourceTps.length === 0) {
      notify('warning', 'Baris ATP ini belum memiliki referensi TP sumber.');
      return;
    }

    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setAiBusyLabel(`Menyusun ulang rumusan ATP #${item.order}...`);
    setAiElapsed(0);
    const res = await runTpAtpAsyncJob<{
      formulation: string;
      pedagogicalRationale?: string;
      crossElementLink?: string;
      estimatedJp?: number;
    }>(
      '/api/tp-atp/regenerate-single-atp/start',
      {
        subject: draft.subject,
        phase: draft.phase,
        cpText: draft.cpText,
        elementName: item.elementName,
        sourceTps,
        currentFormulation: item.formulation,
        languageStyle: draft.atpSettings.languageStyle,
        depthLevel: draft.atpSettings.depthLevel,
        note: item.teacherNote || '',
      },
      (sec) => setAiElapsed(sec),
      ac.signal,
    );
    setAiBusyLabel(null);
    if (!res.ok) {
      notify('error', res.error);
      return;
    }
    setDraft((prev) => ({
      ...prev,
      atpItems: prev.atpItems.map((it) =>
        it.id === item.id
          ? {
              ...it,
              formulation: res.data.formulation || it.formulation,
              pedagogicalRationale: res.data.pedagogicalRationale || it.pedagogicalRationale,
              crossElementLink: res.data.crossElementLink ?? it.crossElementLink,
              estimatedJp: res.data.estimatedJp ?? it.estimatedJp,
              isManualEdit: false,
            }
          : it,
      ),
    }));
    notify('success', `Rumusan ATP #${item.order} berhasil diperbarui.`);
  };

  const handleMoveAtp = (idx: number, dir: -1 | 1) => {
    setDraft((prev) => {
      const list = [...prev.atpItems];
      const target = idx + dir;
      if (target < 0 || target >= list.length) return prev;
      const [moved] = list.splice(idx, 1);
      list.splice(target, 0, moved);
      return { ...prev, atpItems: list.map((it, i) => ({ ...it, order: i + 1 })) };
    });
  };

  const handleMergeWithNext = (idx: number) => {
    setDraft((prev) => {
      const list = [...prev.atpItems];
      if (idx >= list.length - 1) return prev;
      const cur = list[idx];
      const nxt = list[idx + 1];
      if (cur.isLocked || nxt.isLocked) {
        notify('warning', 'Buka kunci kedua baris ATP terlebih dahulu untuk menggabungkan.');
        return prev;
      }
      const mergedTpIds = Array.from(new Set([...cur.sourceTpIds, ...nxt.sourceTpIds]));
      const merged: GeneratedAtpItem = {
        ...cur,
        sourceTpIds: mergedTpIds,
        sourceTpCodes: mergedTpIds.map((id) => tpMapById.get(id)?.tpCode || id),
        formulation: `${cur.formulation.replace(/\.$/, '')}, kemudian ${nxt.formulation.charAt(0).toLowerCase()}${nxt.formulation.slice(1)}`,
        estimatedJp: (cur.estimatedJp || 0) + (nxt.estimatedJp || 0) || undefined,
        isManualEdit: true,
        status: 'draft',
      };
      list.splice(idx, 2, merged);
      return { ...prev, atpItems: list.map((it, i) => ({ ...it, order: i + 1 })) };
    });
  };

  const handleSplitAtp = (idx: number) => {
    setDraft((prev) => {
      const list = [...prev.atpItems];
      const cur = list[idx];
      if (!cur || cur.isLocked) return prev;
      const partB: GeneratedAtpItem = {
        ...cur,
        id: createSafeId('atpi'),
        formulation: `(Tahap lanjutan) ${cur.formulation}`,
        pedagogicalRationale: 'Pecahan tahap pembelajaran dari baris sebelumnya — silakan sesuaikan rumusan.',
        isManualEdit: true,
        status: 'draft',
      };
      list.splice(idx + 1, 0, partB);
      return { ...prev, atpItems: list.map((it, i) => ({ ...it, order: i + 1 })) };
    });
  };

  const handleValidateAtp = async () => {
    if (draft.atpItems.length === 0) {
      notify('warning', 'Belum ada butir ATP untuk diperiksa.');
      return;
    }
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setAiBusyLabel('AI sedang menjalankan pemeriksaan kualitas ATP 10-poin...');
    setAiElapsed(0);
    const res = await runTpAtpAsyncJob<AtpValidationReport>(
      '/api/tp-atp/validate-atp/start',
      {
        subject: draft.subject,
        phase: draft.phase,
        cpText: draft.cpText,
        elements: draft.elements,
        tpMappings: draft.tpMappings,
        atpItems: draft.atpItems,
      },
      (sec) => setAiElapsed(sec),
      ac.signal,
    );
    setAiBusyLabel(null);
    if (!res.ok) {
      const fallback = computeValidationFallback(draft, draft.atpItems);
      setDraft((prev) => ({ ...prev, atpValidation: fallback }));
      notify('warning', `Validasi AI tidak tersedia (${res.error}). Pemeriksaan struktur lokal ditampilkan.`);
      return;
    }
    setDraft((prev) => ({ ...prev, atpValidation: res.data }));
    notify('success', 'Laporan validasi kualitas ATP 10-poin selesai.');
  };

  // ===== Stage 8: Sync to official CurriculumPlan ATP =====
  const handleSyncToOfficialAtp = async () => {
    if (draft.atpItems.length === 0) {
      notify('warning', 'Susun minimal satu baris ATP terlebih dahulu.');
      return;
    }
    const orderedTpIds = Array.from(
      new Set(
        [...draft.atpItems]
          .sort((a, b) => a.order - b.order)
          .flatMap((it) => it.sourceTpIds)
          .filter((id) => tpObjMap.has(id)),
      ),
    );
    const tpAllocations: Record<string, { jp: number; notes?: string }> = {};
    draft.atpItems.forEach((it) => {
      it.sourceTpIds.forEach((id) => {
        if (!tpObjMap.has(id)) return;
        tpAllocations[id] = {
          jp: it.estimatedJp ?? tpObjMap.get(id)?.timeAllocation ?? 2,
          notes: `[${it.elementName}] ${it.formulation}`.slice(0, 300),
        };
      });
    });
    const now = new Date().toISOString();
    const atpPlanId = draft.linkedAtpId || createSafeId('atp');
    const plan: CurriculumPlan = {
      id: atpPlanId,
      ownerId: user.uid,
      schoolId,
      planType: 'atp',
      title: `ATP ${draft.subject} (${draft.semester}) — Hasil Pemetaan`,
      subject: draft.subject,
      phase: draft.phase,
      classId: draft.classId || activeClass?.id,
      academicYear: draft.academicYear,
      semester: draft.semester,
      cpId: draft.cpId,
      tpIds: orderedTpIds,
      tpAllocations,
      calendarVersion: activeCalendar?.version ?? 0,
      status: 'final',
      version: 1,
      createdAt: now,
      updatedAt: now,
    };
    await onSyncAtpToCurriculum(plan, `Menyinkronkan ATP hasil AI TP–ATP Mapper (${draft.subject})`);
    await persistDoc(
      { ...draft, linkedAtpId: atpPlanId, status: 'approved' },
      'Menyimpan & menyinkronkan ATP ke daftar ATP resmi',
    );
  };

  return (
    <div className="space-y-5">
      {/* Top Toolbar: Saved Workspaces & Workflow Status */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                AI TP–ATP Mapper
              </h2>
              <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${WORKFLOW_STATUS_META[draft.status].badgeClass}`}>
                {WORKFLOW_STATUS_META[draft.status].label}
              </span>
              <span className="text-[11px] font-mono text-slate-400">v{draft.version}</span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Pemetaan substansi TP ke elemen CP dinamis &amp; penyusunan alur ATP yang runtut. ID TP nilai dan rapor tidak pernah diubah.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {sortedMappings.length > 0 && (
              <select
                value={activeDocId}
                onChange={(e) => handleSelectSavedDoc(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold max-w-[240px]"
              >
                {sortedMappings.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.subject} · {m.semester} {m.academicYear} (v{m.version})
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={handleCreateNewDoc}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Plus className="w-3.5 h-3.5" /> Pemetaan Baru
            </button>
            {sortedMappings.some((m) => m.id === activeDocId) && (
              <button
                type="button"
                onClick={() => void onDeleteMapping(activeDocId)}
                className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs font-semibold cursor-pointer"
                title="Hapus lembar kerja pemetaan ini"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={() => void persistDoc(draft, `Menyimpan progres AI TP–ATP Mapper (${STAGES[stage - 1].short})`)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" /> {saving ? 'Menyimpan...' : 'Simpan'}
            </button>
          </div>
        </div>

        {/* 8-Stage Progress Stepper */}
        <div className="overflow-x-auto pb-1">
          <div className="flex items-center gap-1.5 min-w-max">
            {STAGES.map((st) => {
              const isActive = stage === st.id;
              const isDone =
                (st.id === 1 && draft.elements.length > 0 && draft.cpText.trim().length > 0) ||
                (st.id === 2 && tps.length > 0) ||
                (st.id === 3 && stats.mapped > 0) ||
                (st.id === 4 && stats.mapped > 0) ||
                (st.id === 5 && allMappedVerified) ||
                (st.id === 6 && draft.atpItems.length > 0) ||
                (st.id === 7 && draft.atpItems.length > 0 && Boolean(draft.atpValidation)) ||
                (st.id === 8 && draft.status === 'approved');
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setStage(st.id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold border transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                      : isDone
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900'
                        : 'bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <span className="font-mono font-bold">{st.id}</span>
                  <span>{st.short}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Global AI Progress / Error Banner */}
      {aiBusyLabel && (
        <div className="rounded-2xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/80 dark:bg-indigo-950/40 p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-indigo-900 dark:text-indigo-200">
          <div className="flex items-center gap-2.5 font-semibold">
            <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
            <span>{aiBusyLabel}</span>
            <span className="font-mono text-indigo-600 dark:text-indigo-400">({aiElapsed} dtk)</span>
          </div>
          <button
            type="button"
            onClick={() => abortRef.current?.abort()}
            className="px-3 py-1 rounded-lg border border-indigo-300 dark:border-indigo-700 text-[11px] font-semibold cursor-pointer"
          >
            Batalkan
          </button>
        </div>
      )}

      {aiError && !aiBusyLabel && (
        <div className="rounded-2xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-4 flex items-start justify-between gap-3 text-xs text-rose-800 dark:text-rose-200">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
            <div>
              <strong>Layanan AI tidak dapat menyelesaikan permintaan:</strong> {aiError}
              <div className="mt-1 text-[11px] opacity-90">
                Seluruh proses pemetaan TP ke elemen dan penyusunan ATP tetap dapat dilakukan secara manual.
              </div>
            </div>
          </div>
          <button type="button" onClick={() => setAiError(null)} className="p-1 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ==================== TAHAP 1: DATA CP & ELEMEN ==================== */}
      {stage === 1 && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Tahap 1 — Data Capaian Pembelajaran (CP) &amp; Identitas
              </h3>
              {cps.length > 0 && (
                <select
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) handleImportExistingCp(e.target.value);
                    e.target.value = '';
                  }}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
                >
                  <option value="">Impor dari Daftar CP tersimpan...</option>
                  {cps.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.subject} · Fase {c.phase} ({c.element || 'Umum'})
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Mata Pelajaran</label>
                <input
                  value={draft.subject}
                  onChange={(e) => setDraft((p) => ({ ...p, subject: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Fase</label>
                <input
                  value={draft.phase}
                  onChange={(e) => setDraft((p) => ({ ...p, phase: e.target.value }))}
                  placeholder="D"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Kelas</label>
                <input
                  value={draft.className || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, className: e.target.value }))}
                  placeholder="VII / VIII / IX"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Tahun Pelajaran</label>
                <input
                  value={draft.academicYear}
                  onChange={(e) => setDraft((p) => ({ ...p, academicYear: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Kurikulum</label>
                <input
                  value={draft.curriculumName}
                  onChange={(e) => setDraft((p) => ({ ...p, curriculumName: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Rumusan Capaian Pembelajaran (CP) Resmi — Sumber Utama AI (AI dilarang mengarang/mengubah CP ini)
              </label>
              <textarea
                rows={4}
                value={draft.cpText}
                onChange={(e) => setDraft((p) => ({ ...p, cpText: e.target.value }))}
                placeholder="Tempelkan rumusan CP resmi sesuai mata pelajaran dan fase..."
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Sumber Referensi SK / Dokumen Resmi (Opsional)</label>
              <input
                value={draft.cpSourceReference || ''}
                onChange={(e) => setDraft((p) => ({ ...p, cpSourceReference: e.target.value }))}
                placeholder="Contoh: Keputusan Kepala BSKAP tentang Capaian Pembelajaran..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              />
            </div>
          </div>

          {/* Dynamic Elements Editor */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Elemen Pembelajaran Dinamis ({draft.elements.length})
                </h4>
                <p className="text-[11px] text-slate-500">
                  Setiap mata pelajaran dapat memiliki jumlah dan nama elemen berbeda. Bebas tambah, ubah, atau hapus.
                </p>
              </div>
              <select
                defaultValue=""
                onChange={(e) => {
                  if (e.target.value) handleLoadPreset(e.target.value);
                  e.target.value = '';
                }}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
              >
                <option value="">Muat Preset Elemen Mapel...</option>
                {SUBJECT_ELEMENT_PRESETS.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2.5">
              {draft.elements.map((el, idx) => (
                <div
                  key={el.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2"
                >
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-lg bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-mono text-xs font-bold flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <input
                      value={el.name}
                      onChange={(e) => handleUpdateElement(el.id, { name: e.target.value })}
                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold"
                    />
                    <button
                      type="button"
                      onClick={() => handleDeleteElement(el.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer"
                      title="Hapus elemen"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={el.description}
                    onChange={(e) => handleUpdateElement(el.id, { description: e.target.value })}
                    placeholder="Deskripsi substansi elemen..."
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                  />
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <input
                value={newElName}
                onChange={(e) => setNewElName(e.target.value)}
                placeholder="Nama elemen baru..."
                className="sm:col-span-4 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              />
              <input
                value={newElDesc}
                onChange={(e) => setNewElDesc(e.target.value)}
                placeholder="Deskripsi singkat elemen..."
                className="sm:col-span-6 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              />
              <button
                type="button"
                onClick={handleAddElement}
                className="sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Tambah
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAHAP 2: DAFTAR TP ==================== */}
      {stage === 2 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Tahap 2 — Daftar TP Terintegrasi ({tps.length})
              </h3>
              <p className="text-xs text-slate-500">
                Menggunakan koleksi <code className="font-mono">learningObjectives</code> yang sama dengan Nilai &amp; Rapot. ID TP tidak pernah diubah atau digandakan.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setSelectedTpIds(
                    selectedTpIds.length === tps.length ? [] : tps.map((t) => t.id),
                  )
                }
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                {selectedTpIds.length === tps.length ? 'Batalkan Pilih Semua' : 'Pilih Semua TP'}
              </button>
              <button
                type="button"
                onClick={onOpenBankTp}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 text-xs font-semibold cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5" /> Kelola Bank TP
              </button>
            </div>
          </div>

          {tps.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-xs text-slate-500">
              Belum ada TP pada kelas aktif. Tambahkan TP terlebih dahulu di tab Bank TP Terintegrasi atau menu Nilai &amp; TP.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] font-bold text-slate-500">
                  <tr>
                    <th className="py-2.5 px-3 w-10 text-center">Pilih</th>
                    <th className="py-2.5 px-3 text-left w-24">Kode</th>
                    <th className="py-2.5 px-3 text-left">Rumusan TP</th>
                    <th className="py-2.5 px-3 text-left">Materi / Indikator</th>
                    <th className="py-2.5 px-3 text-center w-16">JP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {tps.map((tp) => {
                    const checked = selectedTpIds.includes(tp.id);
                    return (
                      <tr key={tp.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                        <td className="py-2.5 px-3 text-center">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelectedTpIds((prev) =>
                                prev.includes(tp.id)
                                  ? prev.filter((id) => id !== tp.id)
                                  : [...prev, tp.id],
                              )
                            }
                            className="rounded"
                          />
                        </td>
                        <td className="py-2.5 px-3 font-mono font-bold text-indigo-600 dark:text-indigo-400">
                          {tp.code}
                        </td>
                        <td className="py-2.5 px-3 text-slate-800 dark:text-slate-200">{tp.description}</td>
                        <td className="py-2.5 px-3 text-slate-500">
                          <div>{tp.material || '-'}</div>
                          {tp.indicators && <div className="text-[10px] line-clamp-1">{tp.indicators}</div>}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono">{tp.timeAllocation ?? '-'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAHAP 3: ANALISIS AI ==================== */}
      {stage === 3 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
          <div className="space-y-1">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Tahap 3 — Analisis Substansi &amp; Pemetaan Elemen dengan AI
            </h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              AI membaca substansi tiap TP (kompetensi utama, aktivitas dominan, objek/materi, produk/performa, dan keterkaitan CP) — bukan sekadar mencocokkan kata kunci. Koreksi manual guru yang sudah ada <strong>tidak akan ditimpa</strong>.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3.5 border border-slate-200 dark:border-slate-700">
              <div className="text-slate-500">Elemen CP Aktif</div>
              <div className="font-mono text-xl font-extrabold text-indigo-600 dark:text-indigo-400">
                {draft.elements.length}
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                {draft.elements.map((e) => e.name).join(', ') || 'Belum ada'}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3.5 border border-slate-200 dark:border-slate-700">
              <div className="text-slate-500">TP Dipilih untuk Analisis</div>
              <div className="font-mono text-xl font-extrabold text-emerald-600 dark:text-emerald-400">
                {selectedTpIds.length} / {tps.length}
              </div>
              <div className="text-[11px] text-slate-400">ID TP nilai tetap aman</div>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3.5 border border-slate-200 dark:border-slate-700">
              <div className="text-slate-500">Koreksi Manual Terlindungi</div>
              <div className="font-mono text-xl font-extrabold text-amber-600 dark:text-amber-400">
                {draft.tpMappings.filter((m) => m.isManualOverride).length}
              </div>
              <div className="text-[11px] text-slate-400">Tidak ditimpa analisis ulang</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              disabled={Boolean(aiBusyLabel) || selectedTpIds.length === 0 || draft.elements.length === 0}
              onClick={() => void handleAnalyzeWithAi()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" />
              {stats.mapped > 0 ? 'Analisis Ulang dengan AI' : 'Analisis & Petakan TP dengan AI'}
            </button>
            <button
              type="button"
              onClick={() => setStage(4)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
            >
              Lanjut Pemetaan Manual <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* ==================== TAHAP 4 & 5: DASHBOARD PEMETAAN & VERIFIKASI GURU ==================== */}
      {(stage === 4 || stage === 5) && (
        <div className="space-y-4">
          {/* KPI Summary Strip */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {[
              { label: 'Total TP', value: stats.total, cls: 'text-slate-900 dark:text-white' },
              { label: 'Berhasil Dipetakan', value: stats.mapped, cls: 'text-indigo-600 dark:text-indigo-400' },
              { label: 'Menunggu Verifikasi', value: stats.waiting, cls: 'text-amber-600 dark:text-amber-400' },
              { label: 'Keyakinan Rendah', value: stats.lowConf, cls: 'text-rose-600 dark:text-rose-400' },
              { label: 'Terdeteksi Masalah', value: stats.problemCount, cls: 'text-rose-600 dark:text-rose-400' },
              { label: 'Elemen Kosong', value: stats.emptyElements.length, cls: 'text-amber-600 dark:text-amber-400' },
            ].map((k) => (
              <div key={k.label} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3">
                <div className="text-[10px] font-semibold text-slate-500">{k.label}</div>
                <div className={`font-mono text-xl font-extrabold tabular-nums ${k.cls}`}>{k.value}</div>
              </div>
            ))}
          </div>

          {/* Visual Element Distribution Bars */}
          {draft.elements.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-slate-800 dark:text-slate-100">
                  Distribusi TP per Elemen
                </span>
                <span className="text-[11px] text-slate-500">
                  Jumlah TP tiap elemen tidak harus sama — sesuaikan keluasan CP.
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {draft.elements.map((el) => {
                  const cnt = draft.tpMappings.filter((m) => m.primaryElementId === el.id).length;
                  const pct = stats.total > 0 ? Math.round((cnt / stats.total) * 100) : 0;
                  return (
                    <div key={el.id} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">{el.name}</span>
                        <span className="font-mono font-bold text-slate-600 dark:text-slate-300">{cnt} TP</span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${cnt === 0 ? 'bg-amber-400 w-0' : 'bg-indigo-600'}`}
                          style={{ width: `${cnt > 0 ? Math.max(8, pct) : 0}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Diagnostics Panel */}
          {diagnostics.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-2">
              <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-500" />
                Deteksi TP Bermasalah &amp; Catatan Distribusi ({diagnostics.length})
              </div>
              <div className="space-y-1.5">
                {diagnostics.slice(0, 8).map((d) => (
                  <div
                    key={d.id}
                    className={`rounded-xl px-3 py-2 text-xs flex items-start gap-2 border ${
                      d.severity === 'warning'
                        ? 'bg-amber-50 border-amber-200 text-amber-900 dark:bg-amber-950/30 dark:border-amber-900 dark:text-amber-200'
                        : 'bg-sky-50 border-sky-200 text-sky-900 dark:bg-sky-950/30 dark:border-sky-900 dark:text-sky-200'
                    }`}
                  >
                    {d.severity === 'warning' ? (
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    ) : (
                      <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    )}
                    <span>{d.message}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* View Switcher & Bulk Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setDashboardView('table')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                  dashboardView === 'table'
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700'
                }`}
              >
                <Table2 className="w-3.5 h-3.5" /> Tabel Keseluruhan
              </button>
              <button
                type="button"
                onClick={() => setDashboardView('grouped')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                  dashboardView === 'grouped'
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" /> Kelompok per Elemen
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={Boolean(aiBusyLabel)}
                onClick={() => void handleAnalyzeWithAi()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Analisis Ulang AI
              </button>
              <button
                type="button"
                onClick={handleApproveAllMappings}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> Setujui Semua Pemetaan
              </button>
            </div>
          </div>

          {dashboardView === 'table' ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] font-bold text-slate-500">
                    <tr>
                      <th className="py-3 px-3 text-center w-10">No</th>
                      <th className="py-3 px-3 text-left w-20">Kode TP</th>
                      <th className="py-3 px-3 text-left min-w-[200px]">Rumusan TP</th>
                      <th className="py-3 px-3 text-left min-w-[180px]">Elemen (Koreksi Guru)</th>
                      <th className="py-3 px-3 text-left min-w-[140px]">Kompetensi Utama</th>
                      <th className="py-3 px-3 text-left min-w-[200px]">Alasan Pemetaan &amp; Catatan</th>
                      <th className="py-3 px-3 text-center w-24">Keyakinan AI</th>
                      <th className="py-3 px-3 text-center min-w-[155px]">Status Verifikasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {draft.tpMappings.map((m, idx) => (
                      <tr key={m.tpId} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 align-top">
                        <td className="py-3 px-3 text-center font-mono text-slate-400">{idx + 1}</td>
                        <td className="py-3 px-3 font-mono font-bold text-indigo-600 dark:text-indigo-400 whitespace-nowrap">
                          {m.tpCode}
                          {m.isManualOverride && (
                            <div className="text-[9px] font-sans font-semibold text-amber-600 mt-0.5">Koreksi Guru</div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-slate-800 dark:text-slate-200">
                          <div>{m.tpDescription}</div>
                          {m.issues.length > 0 && (
                            <div className="mt-1.5 space-y-1">
                              {m.issues.map((iss, ii) => (
                                <div key={ii} className="text-[10px] text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 px-2 py-0.5 rounded">
                                  • {iss.message}
                                </div>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 space-y-1.5">
                          <select
                            value={m.primaryElementId}
                            onChange={(e) =>
                              updateMappingRow(m.tpId, {
                                primaryElementId: e.target.value,
                                isManualOverride: true,
                                verificationStatus: e.target.value ? 'pending' : 'unmapped',
                              })
                            }
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
                          >
                            <option value="">-- Belum dipetakan --</option>
                            {draft.elements.map((el) => (
                              <option key={el.id} value={el.id}>
                                {el.name}
                              </option>
                            ))}
                          </select>
                          {m.secondaryElementIds.length > 0 && (
                            <div className="text-[10px] text-slate-500">
                              Sekunder: {m.secondaryElementIds.map((sid) => elMap.get(sid)?.name).filter(Boolean).join(', ')}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-slate-600 dark:text-slate-300">
                          <div>{m.mainCompetency || '-'}</div>
                          {m.dominantActivity && (
                            <div className="text-[10px] text-slate-400 mt-0.5">Aktivitas: {m.dominantActivity}</div>
                          )}
                        </td>
                        <td className="py-3 px-3 space-y-1.5">
                          <div className="text-slate-600 dark:text-slate-300 leading-relaxed">
                            {m.rationale || <span className="italic text-slate-400">Belum ada analisis AI.</span>}
                          </div>
                          {m.confidenceNote && (
                            <div className="text-[10px] text-amber-700 dark:text-amber-300">
                              Catatan keyakinan: {m.confidenceNote}
                            </div>
                          )}
                          <input
                            value={m.teacherNote || ''}
                            onChange={(e) => updateMappingRow(m.tpId, { teacherNote: e.target.value })}
                            placeholder="Catatan guru (opsional)..."
                            className="w-full px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px]"
                          />
                        </td>
                        <td className="py-3 px-3 text-center whitespace-nowrap">
                          {m.analyzedAt ? (
                            <span
                              className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full border ${TP_CONFIDENCE_META[m.confidenceLevel].badgeClass}`}
                              title={TP_CONFIDENCE_META[m.confidenceLevel].helper}
                            >
                              {TP_CONFIDENCE_META[m.confidenceLevel].label}
                            </span>
                          ) : (
                            <span className="text-[10px] text-slate-400">-</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <select
                            value={m.verificationStatus}
                            onChange={(e) =>
                              updateMappingRow(m.tpId, {
                                verificationStatus: e.target.value as TpMappingVerificationStatus,
                              })
                            }
                            className={`w-full px-2 py-1.5 rounded-lg border text-[11px] font-semibold ${TP_VERIF_META[m.verificationStatus].badgeClass}`}
                          >
                            <option value="unmapped">Belum Dipetakan</option>
                            <option value="pending">Menunggu Verifikasi</option>
                            <option value="approved">Disetujui</option>
                            <option value="needs_revision">Perlu Revisi</option>
                            <option value="ignored">Diabaikan</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {draft.elements.map((el) => {
                const items = draft.tpMappings.filter((m) => m.primaryElementId === el.id);
                return (
                  <div
                    key={el.id}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
                      <div>
                        <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                          {el.name}
                        </h4>
                        <p className="text-[11px] text-slate-500 mt-0.5">{el.description}</p>
                      </div>
                      <span className="shrink-0 font-mono text-xs font-bold px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                        {items.length} TP
                      </span>
                    </div>
                    {items.length === 0 ? (
                      <div className="text-xs italic text-amber-600 dark:text-amber-400 py-3">
                        Belum ada TP pada elemen ini. Tinjau kembali apakah CP elemen ini memerlukan TP tambahan.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {items.map((m) => (
                          <div
                            key={m.tpId}
                            className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 p-2.5 text-xs space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                                {m.tpCode}
                              </span>
                              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${TP_VERIF_META[m.verificationStatus].badgeClass}`}>
                                {TP_VERIF_META[m.verificationStatus].label}
                              </span>
                            </div>
                            <div className="text-slate-800 dark:text-slate-200">{m.tpDescription}</div>
                            {m.rationale && (
                              <div className="text-[11px] text-slate-500">Alasan AI: {m.rationale}</div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== TAHAP 6: GENERATE ATP ==================== */}
      {stage === 6 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
          <div className="space-y-1">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Tahap 6 — Pengaturan &amp; Generate ATP dengan AI
            </h3>
            <p className="text-xs text-slate-500">
              AI menyusun alur pembelajaran yang alami, operasional, bertahap secara pedagogis, dan tidak sekadar menyalin kalimat TP mentah.
            </p>
          </div>

          {!allMappedVerified && (
            <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-4 space-y-2 text-xs text-amber-900 dark:text-amber-200">
              <div className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                Pemetaan TP belum seluruhnya diverifikasi guru.
              </div>
              <p>
                Disarankan menyelesaikan verifikasi di Tahap 5 terlebih dahulu agar ATP disusun dari pemetaan final.
              </p>
              <label className="flex items-center gap-2 font-semibold cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={allowUnverifiedAtp}
                  onChange={(e) => setAllowUnverifiedAtp(e.target.checked)}
                  className="rounded"
                />
                <span>Buat Draf ATP Sementara (menggunakan pemetaan yang belum seluruhnya diverifikasi)</span>
              </label>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Cakupan Elemen</label>
              <select
                value={draft.atpSettings.scope}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    atpSettings: { ...p.atpSettings, scope: e.target.value },
                  }))
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
              >
                <option value="all">Generate ATP Semua Elemen</option>
                {draft.elements.map((el) => (
                  <option key={el.id} value={el.id}>
                    Elemen: {el.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Tingkat Kedalaman</label>
              <select
                value={draft.atpSettings.depthLevel}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    atpSettings: {
                      ...p.atpSettings,
                      depthLevel: e.target.value as 'ringkas' | 'standar' | 'mendalam',
                    },
                  }))
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
              >
                <option value="ringkas">Ringkas</option>
                <option value="standar">Standar</option>
                <option value="mendalam">Mendalam</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Gaya Bahasa</label>
              <select
                value={draft.atpSettings.languageStyle}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    atpSettings: {
                      ...p.atpSettings,
                      languageStyle: e.target.value as 'sederhana' | 'formal_akademik' | 'operasional',
                    },
                  }))
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
              >
                <option value="operasional">Operasional (Alami &amp; Berbasis Proses)</option>
                <option value="sederhana">Sederhana &amp; Lugas</option>
                <option value="formal_akademik">Formal–Akademik</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              disabled={Boolean(aiBusyLabel) || (!allMappedVerified && !allowUnverifiedAtp)}
              onClick={handleTriggerGenerateAtp}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" /> GENERATE ATP DENGAN AI
            </button>
            <button
              type="button"
              onClick={handleAddManualAtpRow}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Tambah Baris ATP Manual
            </button>
          </div>
        </div>
      )}

      {/* ==================== TAHAP 7: EDIT & VALIDASI ATP ==================== */}
      {stage === 7 && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Tahap 7 — Edit &amp; Validasi ATP ({draft.atpItems.length} butir)
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleAddManualAtpRow}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Tambah Baris
              </button>
              <button
                type="button"
                disabled={Boolean(aiBusyLabel)}
                onClick={handleTriggerGenerateAtp}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Generate Ulang
              </button>
              <button
                type="button"
                disabled={Boolean(aiBusyLabel) || draft.atpItems.length === 0}
                onClick={() => void handleValidateAtp()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <ShieldCheck className="w-3.5 h-3.5" /> Periksa Kualitas (10 Poin)
              </button>
            </div>
          </div>

          {/* 10-Point Validation Report */}
          {draft.atpValidation && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-indigo-600" />
                  Laporan Validasi Kualitas ATP
                </div>
                <span className="text-[11px] text-slate-400">
                  {formatDateIndo(draft.atpValidation.checkedAt.slice(0, 10))} · Keputusan akhir tetap pada guru
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300">{draft.atpValidation.summary}</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {draft.atpValidation.checks.map((chk, i) => (
                  <div
                    key={`${chk.key}_${i}`}
                    className={`rounded-xl border px-3 py-2 text-xs ${
                      chk.status === 'ok'
                        ? 'bg-emerald-50/60 border-emerald-200 text-emerald-900 dark:bg-emerald-950/30 dark:border-emerald-900 dark:text-emerald-200'
                        : 'bg-amber-50/70 border-amber-200 text-amber-900 dark:bg-amber-950/30 dark:border-amber-900 dark:text-amber-200'
                    }`}
                  >
                    <div className="font-bold flex items-center gap-1.5">
                      {chk.status === 'ok' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                      )}
                      {chk.label}
                    </div>
                    <div className="text-[11px] opacity-90 mt-0.5">{chk.detail}</div>
                  </div>
                ))}
              </div>
              {draft.atpValidation.recommendations.length > 0 && (
                <div className="text-xs space-y-1 pt-1 border-t border-slate-100 dark:border-slate-800">
                  <div className="font-bold text-slate-700 dark:text-slate-200">Rekomendasi Tinjauan:</div>
                  <ul className="list-disc pl-4 text-slate-600 dark:text-slate-300 space-y-0.5">
                    {draft.atpValidation.recommendations.map((rec, i) => (
                      <li key={i}>{rec}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* ATP Table */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] font-bold text-slate-500">
                  <tr>
                    <th className="py-3 px-3 text-center w-10">No</th>
                    <th className="py-3 px-3 text-left min-w-[140px]">Elemen</th>
                    <th className="py-3 px-3 text-center min-w-[110px]">Kode TP Acuan</th>
                    <th className="py-3 px-3 text-left min-w-[290px]">Rumusan ATP</th>
                    <th className="py-3 px-3 text-center w-20">Urutan</th>
                    <th className="py-3 px-3 text-left min-w-[180px]">Catatan</th>
                    <th className="py-3 px-3 text-right min-w-[165px]">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {draft.atpItems.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-500">
                        Belum ada rumusan ATP. Gunakan Tahap 6 (Generate AI) atau klik Tambah Baris.
                      </td>
                    </tr>
                  ) : (
                    draft.atpItems.map((item, idx) => {
                      const srcTexts = item.sourceTpIds
                        .map((id) => tpMapById.get(id)?.tpDescription || '')
                        .filter(Boolean);
                      const tooSimilar = isAtpTooSimilarToTp(srcTexts, item.formulation);
                      const isEditing = editingAtpId === item.id;
                      return (
                        <tr key={item.id} className="align-top hover:bg-slate-50/40 dark:hover:bg-slate-800/20">
                          <td className="py-3 px-3 text-center font-mono text-slate-400">{idx + 1}</td>
                          <td className="py-3 px-3">
                            <span className="font-semibold text-slate-800 dark:text-slate-100">
                              {item.elementName}
                            </span>
                            {item.crossElementLink && (
                              <div className="text-[10px] text-indigo-600 dark:text-indigo-400 mt-1">
                                Lintas: {item.crossElementLink}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3 text-center font-mono font-bold text-indigo-600 dark:text-indigo-400">
                            {item.sourceTpCodes.join(', ') || '-'}
                            {item.estimatedJp ? (
                              <div className="text-[10px] text-slate-400 font-normal mt-0.5">
                                ±{item.estimatedJp} JP
                              </div>
                            ) : null}
                          </td>
                          <td className="py-3 px-3 space-y-1.5">
                            {isEditing ? (
                              <div className="space-y-2">
                                <textarea
                                  rows={3}
                                  value={item.formulation}
                                  onChange={(e) =>
                                    setDraft((prev) => ({
                                      ...prev,
                                      atpItems: prev.atpItems.map((it) =>
                                        it.id === item.id
                                          ? { ...it, formulation: e.target.value, isManualEdit: true }
                                          : it,
                                      ),
                                    }))
                                  }
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-800 text-xs"
                                />
                                <button
                                  type="button"
                                  onClick={() => setEditingAtpId(null)}
                                  className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold cursor-pointer"
                                >
                                  Selesai Edit
                                </button>
                              </div>
                            ) : (
                              <>
                                <div className="text-slate-800 dark:text-slate-100 leading-relaxed">
                                  {item.formulation || <span className="italic text-slate-400">(kosong)</span>}
                                </div>
                                {item.pedagogicalRationale && (
                                  <div className="text-[10px] text-slate-500">
                                    Alasan alur: {item.pedagogicalRationale}
                                  </div>
                                )}
                                <div className="flex flex-wrap gap-1">
                                  {item.isManualEdit && (
                                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                                      Edit Manual
                                    </span>
                                  )}
                                  {item.isLocked && (
                                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                      Terkunci
                                    </span>
                                  )}
                                  {tooSimilar && (
                                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
                                      Terlalu mirip TP sumber — pertimbangkan revisi
                                    </span>
                                  )}
                                </div>
                              </>
                            )}
                          </td>
                          <td className="py-3 px-3 text-center">
                            <div className="inline-flex items-center gap-0.5">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => handleMoveAtp(idx, -1)}
                                className="p-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-30 cursor-pointer"
                                title="Naikkan urutan"
                              >
                                <ArrowUp className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === draft.atpItems.length - 1}
                                onClick={() => handleMoveAtp(idx, 1)}
                                className="p-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-30 cursor-pointer"
                                title="Turunkan urutan"
                              >
                                <ArrowDown className="w-3 h-3" />
                              </button>
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <input
                              value={item.teacherNote || ''}
                              onChange={(e) =>
                                setDraft((prev) => ({
                                  ...prev,
                                  atpItems: prev.atpItems.map((it) =>
                                    it.id === item.id ? { ...it, teacherNote: e.target.value } : it,
                                  ),
                                }))
                              }
                              placeholder="Catatan guru..."
                              className="w-full px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px]"
                            />
                          </td>
                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex flex-wrap justify-end gap-1">
                              <button
                                type="button"
                                disabled={item.isLocked}
                                onClick={() => setEditingAtpId(isEditing ? null : item.id)}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 disabled:opacity-30 cursor-pointer"
                                title="Edit ATP"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={item.isLocked || Boolean(aiBusyLabel)}
                                onClick={() => void handleRegenSingleAtp(item)}
                                className="p-1.5 rounded-lg text-teal-600 hover:bg-teal-50 disabled:opacity-30 cursor-pointer"
                                title="Generate ulang baris ATP ini"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={item.isLocked}
                                onClick={() => handleSplitAtp(idx)}
                                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                                title="Pecah menjadi 2 tahap alur"
                              >
                                <Scissors className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={idx >= draft.atpItems.length - 1 || item.isLocked}
                                onClick={() => handleMergeWithNext(idx)}
                                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                                title="Gabung dengan baris berikutnya"
                              >
                                <GitMerge className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setDraft((prev) => ({
                                    ...prev,
                                    atpItems: prev.atpItems.map((it) =>
                                      it.id === item.id
                                        ? {
                                            ...it,
                                            isLocked: !it.isLocked,
                                            status: !it.isLocked ? 'approved' : 'draft',
                                          }
                                        : it,
                                    ),
                                  }))
                                }
                                className={`p-1.5 rounded-lg cursor-pointer ${
                                  item.isLocked
                                    ? 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40'
                                    : 'text-slate-500 hover:bg-slate-100'
                                }`}
                                title={item.isLocked ? 'Buka kunci' : 'Setujui & kunci'}
                              >
                                {item.isLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                              </button>
                              <button
                                type="button"
                                disabled={item.isLocked}
                                onClick={() =>
                                  setDraft((prev) => ({
                                    ...prev,
                                    atpItems: prev.atpItems
                                      .filter((it) => it.id !== item.id)
                                      .map((it, i) => ({ ...it, order: i + 1 })),
                                  }))
                                }
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                                title="Hapus baris ATP"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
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

      {/* ==================== TAHAP 8: SIMPAN, SINKRON & CETAK ==================== */}
      {stage === 8 && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Tahap 8 — Simpan, Sinkronkan ke ATP Resmi &amp; Cetak / Ekspor
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Simpan lembar kerja pemetaan ke Cloud Firestore / mode offline, sinkronkan ke tab <strong>ATP</strong> EduLog Pro (terhubung ke RPP &amp; Dashboard), lalu cetak PDF atau unduh Excel.
              </p>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                disabled={saving}
                onClick={() => void persistDoc(draft, 'Menyimpan hasil akhir AI TP–ATP Mapper')}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
              >
                <Save className="w-4 h-4" /> Simpan Hasil Pemetaan &amp; ATP
              </button>
              <button
                type="button"
                disabled={draft.atpItems.length === 0 || saving}
                onClick={() => void handleSyncToOfficialAtp()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" /> Sinkronkan ke Daftar ATP Resmi
              </button>
              <button
                type="button"
                onClick={() => void exportTpAtpExcel(user, draft)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-600" /> Ekspor Excel (.xlsx)
              </button>
            </div>

            <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-3">
              <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                Cetak / Simpan PDF (Kop Surat Sekolah):
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => printTpMappingWithLetterhead(user, draft)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Printer className="w-3.5 h-3.5" /> Cetak Pemetaan TP per Elemen
                </button>
                <button
                  type="button"
                  onClick={() => printTpListWithLetterhead(user, draft)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Printer className="w-3.5 h-3.5" /> Cetak Daftar TP
                </button>
                <div className="flex items-center gap-1.5">
                  <select
                    value={printAtpElementId}
                    onChange={(e) => setPrintAtpElementId(e.target.value)}
                    className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
                  >
                    <option value="all">ATP: Semua Elemen</option>
                    {draft.elements.map((el) => (
                      <option key={el.id} value={el.id}>
                        ATP: {el.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => printGeneratedAtpWithLetterhead(user, draft, printAtpElementId)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> Cetak ATP / PDF
                  </button>
                </div>
              </div>
            </div>

            {draft.history.length > 0 && (
              <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-2">
                <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Riwayat Perubahan Pemetaan
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {draft.history.slice(0, 6).map((h, i) => (
                    <div key={i} className="py-1.5 flex items-center justify-between gap-2">
                      <span>
                        <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">v{h.version}</span>{' '}
                        {h.summary}
                      </span>
                      <span className="text-[11px] text-slate-400 whitespace-nowrap">
                        {h.by} · {formatDateIndo(h.at.slice(0, 10))}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Stage Navigation Footer */}
      <div className="flex items-center justify-between pt-1">
        <button
          type="button"
          disabled={stage === 1}
          onClick={() => setStage((s) => Math.max(1, s - 1))}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold cursor-pointer disabled:opacity-40"
        >
          <ChevronLeft className="w-4 h-4" /> Tahap Sebelumnya
        </button>
        <span className="text-[11px] font-semibold text-slate-500">
          Tahap {stage} dari {STAGES.length} — {STAGES[stage - 1].title}
        </span>
        <button
          type="button"
          disabled={stage === STAGES.length}
          onClick={() => setStage((s) => Math.min(STAGES.length, s + 1))}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-40"
        >
          Tahap Berikutnya <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* Confirm Overwrite Modal for Regenerate ATP */}
      {regenConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px]">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl">
            <h4 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Ada Baris ATP yang Diedit Manual / Dikunci
            </h4>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Pilih apakah Anda ingin <strong>mempertahankan</strong> seluruh hasil edit manual &amp; baris terkunci saat AI menyusun ulang, atau <strong>menimpa</strong> seluruh baris pada cakupan ini.
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setRegenConfirmOpen(false)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  setRegenConfirmOpen(false);
                  void executeGenerateAtp(false);
                }}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
              >
                Pertahankan Edit Manual
              </button>
              <button
                type="button"
                onClick={() => {
                  setRegenConfirmOpen(false);
                  void executeGenerateAtp(true);
                }}
                className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
              >
                Timpa Semua
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
