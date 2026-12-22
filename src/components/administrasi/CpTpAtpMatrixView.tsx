import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Trash2,
  Printer,
  Download,
  Save,
  Sparkles,
  Loader2,
  ArrowUp,
  ArrowDown,
  Copy,
  Check,
  X,
  FilePlus2,
  SlidersHorizontal,
  BookOpen,
  AlertCircle,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import {
  createSafeId,
  type CpTpAtpMatrixRow,
  type LearningMaterial,
  type LearningObjective,
  type SchoolCalendar,
  type SchoolClass,
  type Semester,
  type TpAtpMappingDoc,
  type UserProfile,
} from '../../types/edulog';
import { resolveSchoolId } from '../../utils/adminCalc';
import { isStaticHostWithoutBackend, runTpAtpAsyncJob } from '../../utils/tpAtpApi';
import {
  exportCpTpAtpMatrixExcel,
  printCpTpAtpMatrixWithLetterhead,
} from '../../utils/tpAtpExport';
import {
  filterMatrixTpsLocally,
  generateElementTpsLocally,
  generateMatrixAtpLocally,
  type GeneratedElementTp,
} from '../../utils/tpAtpLocalFallback';
import {
  createEmptyMatrixDoc,
  createEmptyMatrixRow,
  getActiveTpsForMatrixRow,
  getLinkedTpsForMaterials,
  stripUndefinedForFirestore,
} from '../../utils/tpAtpPresets';

import { AutoSaveIndicator, type AutoSaveStatus } from '../AutoSaveIndicator';

interface CpTpAtpMatrixViewProps {
  user: UserProfile;
  activeClass: SchoolClass | null;
  userClasses: SchoolClass[];
  tps: LearningObjective[];
  materials: LearningMaterial[];
  activeCalendar: SchoolCalendar | null;
  mappings: TpAtpMappingDoc[];
  onSaveMapping: (
    doc: TpAtpMappingDoc,
    summary: string,
    options?: { silent?: boolean; skipRevision?: boolean },
  ) => Promise<boolean | void>;
  onDeleteMapping: (id: string) => Promise<void>;
  onSaveTp: (
    tp: LearningObjective,
    previousCode?: string,
    options?: { silent?: boolean; skipRevision?: boolean },
  ) => Promise<boolean | void>;
  onOpenBankTp: () => void;
  notify: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
}

function getNextTpCode(allTps: LearningObjective[]): string {
  let maxNum = 0;
  let usesHyphen = false;
  for (const tp of allTps) {
    const code = (tp.code || '').trim();
    const match = code.match(/TP([\s-]*)(\d+)/i);
    if (match) {
      if (match[1].includes('-')) usesHyphen = true;
      const n = parseInt(match[2], 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  const next = maxNum > 0 ? maxNum + 1 : allTps.length + 1;
  return usesHyphen ? `TP-${next}` : `TP ${next}`;
}

function normalizeDocForMatrix(doc: TpAtpMappingDoc): TpAtpMappingDoc {
  return {
    ...doc,
    matrixRows: Array.isArray(doc.matrixRows) && doc.matrixRows.length > 0
      ? doc.matrixRows.map((r) => ({
          id: r.id || createSafeId('mrow'),
          element: r.element || '',
          cpText: r.cpText || '',
          materialIds: Array.isArray(r.materialIds) ? r.materialIds : [],
          materialNames: Array.isArray(r.materialNames) ? r.materialNames : [],
          selectedTpIds: Array.isArray(r.selectedTpIds) ? r.selectedTpIds : [],
          excludedTpIds: Array.isArray(r.excludedTpIds) ? r.excludedTpIds : [],
          atpSteps: Array.isArray(r.atpSteps) ? r.atpSteps : [],
          ...(r.aiFilteredAt ? { aiFilteredAt: r.aiFilteredAt } : {}),
          ...(r.aiFilterSummary ? { aiFilterSummary: r.aiFilterSummary } : {}),
          ...(r.aiTpReasons && typeof r.aiTpReasons === 'object' ? { aiTpReasons: r.aiTpReasons } : {}),
          updatedAt: r.updatedAt || new Date().toISOString(),
        }))
      : [createEmptyMatrixRow()],
  };
}

export function CpTpAtpMatrixView({
  user,
  activeClass,
  userClasses,
  tps,
  materials,
  activeCalendar,
  mappings,
  onSaveMapping,
  onDeleteMapping,
  onSaveTp,
  onOpenBankTp,
  notify,
}: CpTpAtpMatrixViewProps) {
  const schoolId = resolveSchoolId(user);
  const materialMap = useMemo(() => new Map(materials.map((m) => [m.id, m])), [materials]);

  // Matrix documents are TpAtpMappingDoc records storing `matrixRows` (no single-material collision).
  const matrixDocs = useMemo(
    () =>
      mappings
        .filter((m) => Array.isArray(m.matrixRows))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [mappings],
  );

  const buildFreshDoc = (): TpAtpMappingDoc =>
    createEmptyMatrixDoc({
      ownerId: user.uid,
      schoolId,
      subject: activeClass?.subject || user.subject || 'Bahasa Indonesia',
      phase: user.educationLevel === 'SD' ? 'C' : user.educationLevel === 'SMP' ? 'D' : 'E',
      classId: activeClass?.id,
      className: activeClass?.name,
      academicYear: activeCalendar?.academicYear || activeClass?.academicYear || '2026/2027',
      semester: activeCalendar?.semester || activeClass?.semester || 'Ganjil',
    });

  const [doc, setDoc] = useState<TpAtpMappingDoc>(() =>
    matrixDocs[0] ? normalizeDocForMatrix(matrixDocs[0]) : buildFreshDoc(),
  );
  const [editSeq, setEditSeq] = useState(0);
  const [saveStatus, setSaveStatus] = useState<AutoSaveStatus>('idle');
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [generatingRowId, setGeneratingRowId] = useState<string | null>(null);
  const [filteringRowId, setFilteringRowId] = useState<string | null>(null);
  const [filterProgressText, setFilterProgressText] = useState('');
  const [creatingTpRowId, setCreatingTpRowId] = useState<string | null>(null);
  const [creatingTpText, setCreatingTpText] = useState('');
  const [generatingAll, setGeneratingAll] = useState(false);
  const [genProgressText, setGenProgressText] = useState('');
  const [openTpFilterRowId, setOpenTpFilterRowId] = useState<string | null>(null);
  const [replaceModalRowId, setReplaceModalRowId] = useState<string | null>(null);
  const [replaceTargetTpId, setReplaceTargetTpId] = useState('');
  const [isReplacingTp, setIsReplacingTp] = useState(false);
  const [confirmDeleteDoc, setConfirmDeleteDoc] = useState(false);
  const [confirmRegenRowId, setConfirmRegenRowId] = useState<string | null>(null);
  const [aiErrorBanner, setAiErrorBanner] = useState<string | null>(null);
  const [usingLocalMode, setUsingLocalMode] = useState<boolean>(() => isStaticHostWithoutBackend());
  const abortRef = useRef<AbortController | null>(null);
  const filterAbortRef = useRef<AbortController | null>(null);
  const createTpAbortRef = useRef<AbortController | null>(null);

  // Refs for race-safe debounced auto-save and async AI chains
  const docRef = useRef(doc);
  docRef.current = doc;
  const tpsRef = useRef(tps);
  tpsRef.current = tps;
  const materialMapRef = useRef(materialMap);
  materialMapRef.current = materialMap;
  const matrixDocsRef = useRef(matrixDocs);
  matrixDocsRef.current = matrixDocs;
  const onSaveMappingRef = useRef(onSaveMapping);
  onSaveMappingRef.current = onSaveMapping;
  const onSaveTpRef = useRef(onSaveTp);
  onSaveTpRef.current = onSaveTp;
  const activeClassRef = useRef(activeClass);
  activeClassRef.current = activeClass;
  const userClassesRef = useRef(userClasses);
  userClassesRef.current = userClasses;

  const editSeqRef = useRef(0);
  const savedSeqRef = useRef(0);
  const savingInFlightRef = useRef(false);
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const markEdited = useCallback(() => {
    editSeqRef.current += 1;
    setEditSeq(editSeqRef.current);
    setSaveStatus('pending');
  }, []);

  // Sync initial loaded doc from Firestore if we started with an empty unsaved doc
  const hydratedOnceRef = useRef(matrixDocs.length > 0);
  useEffect(() => {
    if (!hydratedOnceRef.current && editSeqRef.current === 0 && matrixDocs.length > 0) {
      hydratedOnceRef.current = true;
      setDoc(normalizeDocForMatrix(matrixDocs[0]));
      setLastSavedAt(matrixDocs[0].updatedAt || null);
    }
  }, [matrixDocs]);

  const rows = doc.matrixRows || [];
  const docExistsSaved = matrixDocs.some((d) => d.id === doc.id);

  // Show materials matching current subject first, then other subjects
  const orderedMaterials = useMemo(() => {
    const subj = (doc.subject || '').trim().toLowerCase();
    return [...materials].sort((a, b) => {
      const aMatch = subj && a.subject.toLowerCase().includes(subj) ? 0 : 1;
      const bMatch = subj && b.subject.toLowerCase().includes(subj) ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
      return a.name.localeCompare(b.name);
    });
  }, [materials, doc.subject]);

  const updateMeta = (patch: Partial<Pick<TpAtpMappingDoc, 'subject' | 'phase' | 'className' | 'academicYear' | 'semester'>>) => {
    setDoc((prev) => ({
      ...prev,
      ...patch,
      updatedAt: new Date().toISOString(),
    }));
    markEdited();
  };

  const updateRow = (rowId: string, updater: (row: CpTpAtpMatrixRow) => CpTpAtpMatrixRow) => {
    setDoc((prev) => ({
      ...prev,
      matrixRows: (prev.matrixRows || []).map((r) =>
        r.id === rowId ? { ...updater(r), updatedAt: new Date().toISOString() } : r,
      ),
      updatedAt: new Date().toISOString(),
    }));
    markEdited();
  };

  const handleSelectDocument = (id: string) => {
    const target = matrixDocs.find((d) => d.id === id);
    if (!target) return;
    if (editSeqRef.current > savedSeqRef.current) {
      void flushAutoSave();
    }
    setDoc(normalizeDocForMatrix(target));
    savedSeqRef.current = editSeqRef.current;
    setSaveStatus('idle');
    setLastSavedAt(target.updatedAt || null);
    setOpenTpFilterRowId(null);
    setAiErrorBanner(null);
  };

  const handleNewDocument = () => {
    if (editSeqRef.current > savedSeqRef.current) {
      void flushAutoSave();
    }
    setDoc(buildFreshDoc());
    savedSeqRef.current = editSeqRef.current;
    setSaveStatus('idle');
    setLastSavedAt(null);
    setOpenTpFilterRowId(null);
    setAiErrorBanner(null);
    notify('info', 'Lembar tabel CP–TP–ATP baru siap diisi. Setiap perubahan tersimpan otomatis.');
  };

  const handleAddRow = () => {
    const newRow = createEmptyMatrixRow();
    setDoc((prev) => ({
      ...prev,
      matrixRows: [...(prev.matrixRows || []), newRow],
      updatedAt: new Date().toISOString(),
    }));
    markEdited();
  };

  const handleDuplicateRow = (row: CpTpAtpMatrixRow) => {
    const copy: CpTpAtpMatrixRow = {
      ...row,
      id: createSafeId('mrow'),
      materialIds: [...row.materialIds],
      materialNames: [...(row.materialNames || [])],
      selectedTpIds: [...row.selectedTpIds],
      excludedTpIds: [...(row.excludedTpIds || [])],
      atpSteps: [...row.atpSteps],
      updatedAt: new Date().toISOString(),
    };
    setDoc((prev) => {
      const list = prev.matrixRows || [];
      const idx = list.findIndex((r) => r.id === row.id);
      const next = [...list];
      next.splice(idx + 1, 0, copy);
      return { ...prev, matrixRows: next, updatedAt: new Date().toISOString() };
    });
    markEdited();
  };

  const handleMoveRow = (rowId: string, dir: -1 | 1) => {
    setDoc((prev) => {
      const list = [...(prev.matrixRows || [])];
      const idx = list.findIndex((r) => r.id === rowId);
      const target = idx + dir;
      if (idx < 0 || target < 0 || target >= list.length) return prev;
      const [item] = list.splice(idx, 1);
      list.splice(target, 0, item);
      return { ...prev, matrixRows: list, updatedAt: new Date().toISOString() };
    });
    markEdited();
  };

  const handleDeleteRow = (rowId: string) => {
    setDoc((prev) => {
      const next = (prev.matrixRows || []).filter((r) => r.id !== rowId);
      return {
        ...prev,
        matrixRows: next.length > 0 ? next : [createEmptyMatrixRow()],
        updatedAt: new Date().toISOString(),
      };
    });
    markEdited();
  };

  const handleAddMaterialToRow = (rowId: string, materialId: string) => {
    if (!materialId) return;
    const mat = materialMap.get(materialId);
    if (!mat) return;
    const currentRow = (doc.matrixRows || []).find((r) => r.id === rowId);
    if (!currentRow || currentRow.materialIds.includes(materialId)) return;

    const nextIds = [...currentRow.materialIds, materialId];
    const nextNames = nextIds.map((id) => materialMap.get(id)?.name || '').filter(Boolean);
    const activeIds = getActiveTpsForMatrixRow(
      { materialIds: nextIds, excludedTpIds: currentRow.excludedTpIds },
      tps,
    ).map((tp) => tp.id);

    const updatedRow: CpTpAtpMatrixRow = {
      ...currentRow,
      materialIds: nextIds,
      materialNames: nextNames,
      selectedTpIds: activeIds,
      aiFilteredAt: undefined,
      aiFilterSummary: undefined,
      updatedAt: new Date().toISOString(),
    };

    updateRow(rowId, () => updatedRow);

    const linkedCount = getLinkedTpsForMaterials(nextIds, tps).length;
    if (linkedCount > 0) {
      if (currentRow.element.trim() || currentRow.cpText.trim()) {
        // Automatically analyze & filter TPs matching this row's Element/CP via AI
        void runFilterRowTps(updatedRow);
      } else {
        notify(
          'info',
          'Isi kolom Elemen atau CP lalu klik "Filter TP (AI)" agar AI hanya menampilkan TP yang sesuai elemen.',
        );
      }
    }
  };

  const handleRemoveMaterialFromRow = (rowId: string, materialId: string) => {
    updateRow(rowId, (r) => {
      const nextIds = r.materialIds.filter((id) => id !== materialId);
      const nextNames = nextIds.map((id) => materialMap.get(id)?.name || '').filter(Boolean);
      const linkedSet = new Set(getLinkedTpsForMaterials(nextIds, tps).map((t) => t.id));
      const nextExcluded = (r.excludedTpIds || []).filter((id) => linkedSet.has(id));
      const nextReasons: Record<string, string> = {};
      if (r.aiTpReasons) {
        Object.entries(r.aiTpReasons).forEach(([k, v]) => {
          if (linkedSet.has(k)) nextReasons[k] = v;
        });
      }
      const activeIds = getActiveTpsForMatrixRow(
        { materialIds: nextIds, excludedTpIds: nextExcluded },
        tps,
      ).map((tp) => tp.id);
      return {
        ...r,
        materialIds: nextIds,
        materialNames: nextNames,
        excludedTpIds: nextExcluded,
        selectedTpIds: activeIds,
        aiTpReasons: Object.keys(nextReasons).length > 0 ? nextReasons : undefined,
        ...(nextIds.length === 0 ? { aiFilteredAt: undefined, aiFilterSummary: undefined } : {}),
      };
    });
  };

  const handleToggleTpInRow = (rowId: string, tpId: string) => {
    updateRow(rowId, (r) => {
      const excluded = new Set(r.excludedTpIds || []);
      if (excluded.has(tpId)) {
        excluded.delete(tpId);
      } else {
        excluded.add(tpId);
      }
      const nextExcluded = Array.from(excluded);
      const activeIds = getActiveTpsForMatrixRow(
        { materialIds: r.materialIds, excludedTpIds: nextExcluded },
        tps,
      ).map((tp) => tp.id);
      return {
        ...r,
        excludedTpIds: nextExcluded,
        selectedTpIds: activeIds,
      };
    });
  };

  const buildPersistableDoc = useCallback(
    (sourceDoc: TpAtpMappingDoc, opts?: { bumpVersion?: boolean }): TpAtpMappingDoc => {
      const now = new Date().toISOString();
      const bumpVersion = opts?.bumpVersion ?? true;
      const curTps = tpsRef.current;
      const curMatMap = materialMapRef.current;
      const existsAlready = matrixDocsRef.current.some((d) => d.id === sourceDoc.id);

      const cleanedRows: CpTpAtpMatrixRow[] = (sourceDoc.matrixRows || []).slice(0, 40).map((r) => {
        const activeTps = getActiveTpsForMatrixRow(r, curTps);
        const matNames = r.materialIds
          .map((id, idx) => curMatMap.get(id)?.name || r.materialNames?.[idx] || '')
          .filter(Boolean);
        return {
          id: r.id || createSafeId('mrow'),
          element: (r.element || '').trim(),
          cpText: (r.cpText || '').trim(),
          materialIds: r.materialIds,
          materialNames: matNames,
          selectedTpIds: activeTps.map((tp) => tp.id),
          excludedTpIds: (r.excludedTpIds || []).slice(0, 100),
          atpSteps: (r.atpSteps || []).map((s) => s.trim()).filter(Boolean).slice(0, 12),
          ...(r.aiFilteredAt ? { aiFilteredAt: r.aiFilteredAt } : {}),
          ...(r.aiFilterSummary ? { aiFilterSummary: r.aiFilterSummary } : {}),
          ...(r.aiTpReasons && Object.keys(r.aiTpReasons).length > 0 ? { aiTpReasons: r.aiTpReasons } : {}),
          updatedAt: r.updatedAt || now,
        };
      });

      const nextVersion = bumpVersion
        ? existsAlready
          ? (sourceDoc.version || 1) + 1
          : sourceDoc.version || 1
        : Math.max(1, sourceDoc.version || 1);

      const history = bumpVersion
        ? [
            ...(sourceDoc.history || []).slice(-38),
            {
              version: nextVersion,
              summary: `Menyimpan tabel CP–TP–ATP (${cleanedRows.length} baris)`,
              at: now,
              by: user.fullName || 'Guru',
            },
          ]
        : (sourceDoc.history || []).slice(-39);

      const merged: TpAtpMappingDoc = {
        ...sourceDoc,
        ownerId: sourceDoc.ownerId || user.uid,
        schoolId: sourceDoc.schoolId || schoolId,
        subject: sourceDoc.subject.trim() || 'Mata Pelajaran',
        phase: sourceDoc.phase.trim() || 'D',
        academicYear: sourceDoc.academicYear.trim() || '2026/2027',
        curriculumName: 'Kurikulum Merdeka',
        cpText: cleanedRows
          .map((r) => (r.element ? `${r.element}: ${r.cpText}` : r.cpText))
          .filter(Boolean)
          .join('\n\n')
          .slice(0, 7800),
        matrixRows: cleanedRows,
        status: cleanedRows.some((r) => r.atpSteps.length > 0) ? 'atp_ready' : 'draft',
        version: nextVersion,
        history,
        updatedAt: now,
      };
      return stripUndefinedForFirestore(merged);
    },
    [schoolId, user.fullName, user.uid],
  );

  const hasMeaningfulContent = (sourceDoc: TpAtpMappingDoc) => {
    if (matrixDocsRef.current.some((d) => d.id === sourceDoc.id)) return true;
    return (sourceDoc.matrixRows || []).some(
      (r) =>
        r.element.trim().length > 0 ||
        r.cpText.trim().length > 0 ||
        r.materialIds.length > 0 ||
        r.atpSteps.some((s) => s.trim().length > 0),
    );
  };

  const flushAutoSave = useCallback(async () => {
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    if (savingInFlightRef.current) return;
    const seqAtStart = editSeqRef.current;
    if (seqAtStart <= savedSeqRef.current) return;

    const currentDoc = docRef.current;
    if (!hasMeaningfulContent(currentDoc)) return;

    savingInFlightRef.current = true;
    setSaveStatus('saving');
    const payload = buildPersistableDoc(currentDoc, { bumpVersion: false });
    const res = await onSaveMappingRef.current(
      payload,
      `Simpan otomatis tabel CP–TP–ATP ${payload.subject}`,
      { silent: true, skipRevision: true },
    );
    savingInFlightRef.current = false;

    const ok = res !== false;
    if (ok) {
      if (seqAtStart > savedSeqRef.current) {
        savedSeqRef.current = seqAtStart;
      }
      setLastSavedAt(payload.updatedAt);
      if (editSeqRef.current === seqAtStart) {
        setSaveStatus('saved');
      } else {
        setSaveStatus('pending');
        autoSaveTimerRef.current = setTimeout(() => {
          void flushAutoSave();
        }, 800);
      }
    } else {
      setSaveStatus('error');
    }
  }, [buildPersistableDoc]);

  // Debounced auto-save 1.2s after any user or AI change
  useEffect(() => {
    if (editSeq === 0 || editSeq <= savedSeqRef.current) return;
    if (!hasMeaningfulContent(docRef.current)) return;
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    autoSaveTimerRef.current = setTimeout(() => {
      void flushAutoSave();
    }, 1200);
    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    };
  }, [editSeq, flushAutoSave]);

  // Flush pending auto-save and abort active AI jobs on unmount
  useEffect(
    () => () => {
      abortRef.current?.abort();
      filterAbortRef.current?.abort();
      createTpAbortRef.current?.abort();
      if (editSeqRef.current > savedSeqRef.current) {
        void flushAutoSave();
      }
    },
    [flushAutoSave],
  );

  const handleSave = async () => {
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    setIsSaving(true);
    setSaveStatus('saving');
    const seqAtStart = editSeqRef.current;
    try {
      const payload = buildPersistableDoc(docRef.current, { bumpVersion: true });
      const res = await onSaveMapping(
        payload,
        `Menyimpan tabel matriks CP–TP–ATP ${payload.subject}`,
      );
      if (res !== false) {
        savedSeqRef.current = Math.max(savedSeqRef.current, seqAtStart);
        setLastSavedAt(payload.updatedAt);
        setSaveStatus('saved');
        // Only sync doc version/history when no newer keystrokes happened during save
        if (editSeqRef.current === seqAtStart) {
          setDoc((prev) => ({ ...prev, version: payload.version, history: payload.history }));
        }
      } else {
        setSaveStatus('error');
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteDoc = async () => {
    setConfirmDeleteDoc(false);
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    if (docExistsSaved) {
      await onDeleteMapping(doc.id);
    }
    const remaining = matrixDocs.filter((d) => d.id !== doc.id);
    setDoc(remaining[0] ? normalizeDocForMatrix(remaining[0]) : buildFreshDoc());
    savedSeqRef.current = editSeqRef.current;
    setSaveStatus('idle');
    setLastSavedAt(remaining[0]?.updatedAt || null);
  };

  const requestGenerateRowAtp = (row: CpTpAtpMatrixRow) => {
    const activeTps = getActiveTpsForMatrixRow(row, tps);
    const hasContent =
      Boolean(row.element.trim()) ||
      Boolean(row.cpText.trim()) ||
      row.materialIds.length > 0 ||
      activeTps.length > 0;
    if (!hasContent) {
      notify('warning', 'Isi minimal Elemen, CP, atau pilih Materi Esensial pada baris ini terlebih dahulu.');
      return;
    }
    if ((row.atpSteps || []).some((s) => s.trim().length > 0)) {
      setConfirmRegenRowId(row.id);
      return;
    }
    void runGenerateRowAtp(row);
  };

  const applyLocalAtpFallback = (row: CpTpAtpMatrixRow, matNames: string[], activeTps: LearningObjective[]) => {
    const steps = generateMatrixAtpLocally({
      element: row.element,
      cpText: row.cpText,
      materialNames: matNames,
      tps: activeTps.map((tp) => ({
        code: tp.code,
        description: tp.description,
        indicators: tp.indicators || '',
      })),
    });
    updateRow(row.id, (r) => ({ ...r, atpSteps: steps }));
    setUsingLocalMode(true);
    setAiErrorBanner(null);
    notify(
      'success',
      `Mode Lokal (Gratis): menyusun ${steps.length} langkah ATP untuk elemen "${row.element || 'baris ini'}". Silakan tinjau atau sesuaikan bila perlu.`,
    );
    return true;
  };

  const saveGeneratedElementTps = async (
    row: CpTpAtpMatrixRow,
    existingLinkedTps: LearningObjective[],
    generatedTps: GeneratedElementTp[],
    summaryLabel: string,
    sourceLabel: string,
  ): Promise<boolean> => {
    const cleanItems = generatedTps
      .map((item) => ({
        description: (item.description || '').trim().slice(0, 580),
        indicators: (item.indicators || '').trim().slice(0, 950),
        rationale: (item.rationale || '').trim(),
      }))
      .filter((item) => item.description.length >= 10);

    if (cleanItems.length === 0) {
      notify('warning', `Belum berhasil menyusun TP baru untuk elemen "${row.element || 'baris ini'}".`);
      return false;
    }

    const targetClassId =
      activeClassRef.current?.id || userClassesRef.current[0]?.id || tpsRef.current[0]?.classId;
    if (!targetClassId) {
      notify(
        'warning',
        'Buat atau pilih minimal satu kelas terlebih dahulu agar TP baru dapat disimpan otomatis ke Kelola TP.',
      );
      return false;
    }

    const curDoc = docRef.current;
    const matNames = row.materialIds
      .map((id, idx) => materialMapRef.current.get(id)?.name || row.materialNames?.[idx] || '')
      .filter(Boolean);
    const matLabel = matNames.join(', ').slice(0, 300);
    const maxSeq = tpsRef.current.reduce((max, t) => Math.max(max, t.sequence ?? 0), tpsRef.current.length);
    const now = new Date().toISOString();

    const poolForCode = [...tpsRef.current];
    const savedTps: LearningObjective[] = [];
    const savedReasons: Record<string, string> = {};

    for (let i = 0; i < cleanItems.length; i += 1) {
      const item = cleanItems[i];
      const nextCode = getNextTpCode(poolForCode);
      const newTp: LearningObjective = stripUndefinedForFirestore({
        id: createSafeId('tp'),
        ownerId: user.uid,
        classId: targetClassId,
        code: nextCode.slice(0, 40),
        description: item.description,
        weight: 100,
        formativeColumns: ['F1', 'F2'],
        summativeColumns: ['S1'],
        subject: (curDoc.subject || activeClassRef.current?.subject || user.subject || 'Umum').trim().slice(0, 100),
        phase: (curDoc.phase || 'D').trim().slice(0, 20),
        academicYear: (curDoc.academicYear || '2026/2027').trim().slice(0, 30),
        semester: curDoc.semester,
        materialIds: row.materialIds.slice(0, 20),
        material: matLabel,
        indicators: item.indicators,
        timeAllocation: 4,
        sequence: maxSeq + i + 1,
        createdAt: now,
        updatedAt: now,
      });

      const ok = await onSaveTpRef.current(newTp, undefined, { silent: true });
      if (ok === false) {
        continue;
      }
      poolForCode.push(newTp);
      savedTps.push(newTp);
      savedReasons[newTp.id] =
        item.rationale ||
        `${sourceLabel}: dibuat otomatis untuk mengisi elemen "${row.element || 'baris ini'}".`;
    }

    if (savedTps.length === 0) {
      notify('error', `Gagal menyimpan TP baru ke Kelola TP. Periksa koneksi internet Anda lalu coba lagi.`);
      return false;
    }

    const savedIds = savedTps.map((t) => t.id);
    const savedIdSet = new Set(savedIds);
    const previousUnmatchedIds = existingLinkedTps
      .filter((tp) => !savedIdSet.has(tp.id))
      .map((tp) => tp.id);

    updateRow(row.id, (r) => ({
      ...r,
      excludedTpIds: previousUnmatchedIds,
      selectedTpIds: savedIds,
      aiFilteredAt: now,
      aiFilterSummary: summaryLabel,
      aiTpReasons: {
        ...(r.aiTpReasons || {}),
        ...savedReasons,
      },
    }));

    const codes = savedTps.map((t) => t.code).join(', ');
    notify(
      'success',
      `${sourceLabel} otomatis membuat ${codes} sesuai elemen "${row.element || 'baris ini'}" dan menyimpannya ke Kelola TP. TP lama tetap aman.`,
    );
    return true;
  };

  const runGenerateMissingElementTp = async (
    row: CpTpAtpMatrixRow,
    existingLinkedTps: LearningObjective[],
  ): Promise<boolean> => {
    if (!row.element.trim() && !row.cpText.trim()) {
      notify('warning', 'Isi kolom Elemen atau CP terlebih dahulu agar AI dapat membuat TP yang sesuai.');
      return false;
    }
    if (row.materialIds.length === 0) {
      notify('warning', 'Pilih Materi Esensial pada baris ini terlebih dahulu.');
      return false;
    }

    const matObjs = row.materialIds
      .map((id) => materialMapRef.current.get(id))
      .filter((m): m is LearningMaterial => Boolean(m));
    const matNames = row.materialIds
      .map((id, idx) => materialMapRef.current.get(id)?.name || row.materialNames?.[idx] || '')
      .filter(Boolean);

    setCreatingTpRowId(row.id);
    setCreatingTpText(`Membuat & menyimpan TP baru untuk elemen "${row.element || 'baris ini'}"...`);

    try {
      if (isStaticHostWithoutBackend()) {
        const localGen = generateElementTpsLocally({
          element: row.element,
          cpText: row.cpText,
          materialNames: matNames,
          subject: docRef.current.subject,
        });
        setUsingLocalMode(true);
        setAiErrorBanner(null);
        return await saveGeneratedElementTps(
          row,
          existingLinkedTps,
          localGen.generatedTps,
          localGen.summary,
          'Mode Lokal (Gratis)',
        );
      }

      createTpAbortRef.current?.abort();
      const controller = new AbortController();
      createTpAbortRef.current = controller;

      const res = await runTpAtpAsyncJob<{
        summary: string;
        generatedTps: GeneratedElementTp[];
      }>(
        '/api/tp-atp/generate-element-tp/start',
        {
          subject: docRef.current.subject,
          phase: docRef.current.phase,
          className: docRef.current.className || '',
          element: row.element,
          cpText: row.cpText,
          materialNames: matNames,
          materialDescriptions: matObjs.map((m) => m.description || '').filter(Boolean),
          existingTps: existingLinkedTps.map((tp) => ({
            code: tp.code,
            description: tp.description,
            indicators: tp.indicators || '',
          })),
          desiredCount: 1,
        },
        (sec) =>
          setCreatingTpText(
            `AI merumuskan TP mendalam untuk elemen "${row.element || 'baris ini'}"... (${sec} dtk)`,
          ),
        controller.signal,
      );

      if (!res.ok) {
        if (/HTTP 405|Tidak dapat menghubungi|belum dikonfigurasi/i.test(res.error)) {
          const localGen = generateElementTpsLocally({
            element: row.element,
            cpText: row.cpText,
            materialNames: matNames,
            subject: docRef.current.subject,
          });
          setUsingLocalMode(true);
          setAiErrorBanner(null);
          return await saveGeneratedElementTps(
            row,
            existingLinkedTps,
            localGen.generatedTps,
            localGen.summary,
            'Mode Lokal (Gratis)',
          );
        }
        setAiErrorBanner(res.error);
        notify('warning', res.error);
        return false;
      }

      const generatedTps = Array.isArray(res.data.generatedTps) ? res.data.generatedTps : [];
      if (generatedTps.length === 0) {
        const localGen = generateElementTpsLocally({
          element: row.element,
          cpText: row.cpText,
          materialNames: matNames,
          subject: docRef.current.subject,
        });
        setUsingLocalMode(true);
        return await saveGeneratedElementTps(
          row,
          existingLinkedTps,
          localGen.generatedTps,
          localGen.summary,
          'Mode Lokal (Gratis)',
        );
      }

      setUsingLocalMode(false);
      setAiErrorBanner(null);
      return await saveGeneratedElementTps(
        row,
        existingLinkedTps,
        generatedTps,
        res.data.summary || `AI membuat ${generatedTps.length} TP baru sesuai elemen "${row.element || 'baris ini'}".`,
        'AI',
      );
    } finally {
      setCreatingTpRowId(null);
      setCreatingTpText('');
    }
  };

  const handleOpenReplaceModal = (row: CpTpAtpMatrixRow) => {
    const linked = getLinkedTpsForMaterials(row.materialIds, tps);
    const excl = new Set(row.excludedTpIds || []);
    const firstUnmatched = linked.find((t) => excl.has(t.id));
    setReplaceTargetTpId(firstUnmatched?.id || '');
    setReplaceModalRowId(row.id);
  };

  const handleConfirmReplaceOldTp = async () => {
    if (!replaceModalRowId || !replaceTargetTpId) return;
    const row = rows.find((r) => r.id === replaceModalRowId);
    if (!row) return;
    const linked = getLinkedTpsForMaterials(row.materialIds, tps);
    const excl = new Set(row.excludedTpIds || []);
    const oldTp = linked.find((t) => t.id === replaceTargetTpId);
    const active = linked.filter((t) => !excl.has(t.id));
    const sourceTp = active[active.length - 1];
    if (!oldTp || !sourceTp) {
      notify('warning', 'Pilih TP lama yang akan diperbarui terlebih dahulu.');
      return;
    }

    setIsReplacingTp(true);
    try {
      const now = new Date().toISOString();
      const mergedMatIds = Array.from(new Set([...(oldTp.materialIds || []), ...row.materialIds])).slice(0, 20);
      const mergedMatNames = mergedMatIds
        .map((id) => materialMapRef.current.get(id)?.name || '')
        .filter(Boolean)
        .join(', ')
        .slice(0, 300);

      const updatedOldTp: LearningObjective = stripUndefinedForFirestore({
        ...oldTp,
        description: sourceTp.description.trim().slice(0, 580),
        indicators: (sourceTp.indicators || '').trim().slice(0, 950),
        materialIds: mergedMatIds,
        material: mergedMatNames || oldTp.material || '',
        updatedAt: now,
      });

      const ok = await onSaveTpRef.current(updatedOldTp, oldTp.code, { silent: true });
      if (ok === false) {
        notify('error', `Gagal memperbarui ${oldTp.code} di Kelola TP.`);
        return;
      }

      updateRow(row.id, (r) => {
        const nextExcluded = (r.excludedTpIds || []).filter((id) => id !== oldTp.id);
        const nextSelected = Array.from(new Set([...(r.selectedTpIds || []), oldTp.id]));
        return {
          ...r,
          excludedTpIds: nextExcluded,
          selectedTpIds: nextSelected,
          aiTpReasons: {
            ...(r.aiTpReasons || {}),
            [oldTp.id]: `Isi TP diperbarui sesuai elemen "${r.element || 'baris ini'}" (kode & riwayat nilai tetap aman).`,
          },
        };
      });

      setReplaceModalRowId(null);
      setReplaceTargetTpId('');
      notify(
        'success',
        `${oldTp.code} diperbarui sesuai elemen "${row.element || 'baris ini'}" di Kelola TP (kode & riwayat nilai aman). Jika ${sourceTp.code} tidak diperlukan lagi, hapus duplikatnya di Bank TP.`,
      );
    } finally {
      setIsReplacingTp(false);
    }
  };

  const applyLocalTpFilterFallback = (row: CpTpAtpMatrixRow, linkedTps: LearningObjective[]) => {
    const localRes = filterMatrixTpsLocally({
      element: row.element,
      cpText: row.cpText,
      tps: linkedTps.map((tp) => ({
        id: tp.id,
        code: tp.code,
        description: tp.description,
        indicators: tp.indicators || '',
      })),
    });
    const matchedSet = new Set(localRes.matchedIds);
    const reasonsMap: Record<string, string> = {};
    localRes.evaluations.forEach((ev) => {
      reasonsMap[ev.tpId] = ev.reason;
    });
    const nextExcluded = linkedTps.filter((tp) => !matchedSet.has(tp.id)).map((tp) => tp.id);
    const matchedIdsClean = linkedTps.filter((tp) => matchedSet.has(tp.id)).map((tp) => tp.id);
    const nextRow: CpTpAtpMatrixRow = {
      ...row,
      excludedTpIds: nextExcluded,
      selectedTpIds: matchedIdsClean,
      aiFilteredAt: new Date().toISOString(),
      aiFilterSummary: localRes.summary,
      aiTpReasons: reasonsMap,
    };
    updateRow(row.id, () => nextRow);
    setUsingLocalMode(true);
    setAiErrorBanner(null);
    if (matchedIdsClean.length === 0) {
      if (row.element.trim() || row.cpText.trim()) {
        notify(
          'info',
          `Mode Lokal (Gratis): belum ada TP cocok dengan elemen "${row.element || 'baris ini'}". Menyusun TP baru secara otomatis...`,
        );
        void runGenerateMissingElementTp(nextRow, linkedTps);
      } else {
        notify(
          'info',
          `Mode Lokal (Gratis): dari ${linkedTps.length} TP, belum ada yang cocok dengan elemen "${row.element || 'baris ini'}". Klik "Pilih TP" untuk meninjau atau memilih manual.`,
        );
      }
    } else {
      notify(
        'success',
        `Mode Lokal (Gratis): menampilkan ${matchedIdsClean.length} dari ${linkedTps.length} TP sesuai elemen "${row.element || 'baris ini'}".`,
      );
    }
    return true;
  };

  const runGenerateRowAtp = async (row: CpTpAtpMatrixRow): Promise<boolean> => {
    setConfirmRegenRowId(null);
    setAiErrorBanner(null);

    const matObjs = row.materialIds.map((id) => materialMap.get(id)).filter((m): m is LearningMaterial => Boolean(m));
    const matNames = row.materialIds
      .map((id, idx) => materialMap.get(id)?.name || row.materialNames?.[idx] || '')
      .filter(Boolean);
    const activeTps = getActiveTpsForMatrixRow(row, tps);

    // Skip doomed HTTP 405 POST on unconfigured GitHub Pages and run free local engine directly
    if (isStaticHostWithoutBackend()) {
      return applyLocalAtpFallback(row, matNames, activeTps);
    }

    setGeneratingRowId(row.id);
    setGenProgressText('Menghubungi layanan AI...');
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const res = await runTpAtpAsyncJob<{ steps: string[] }>(
      '/api/tp-atp/generate-matrix-atp/start',
      {
        subject: doc.subject,
        phase: doc.phase,
        className: doc.className || '',
        element: row.element,
        cpText: row.cpText,
        materialNames: matNames,
        materialDescriptions: matObjs.map((m) => m.description || '').filter(Boolean),
        tps: activeTps.map((tp) => ({
          code: tp.code,
          description: tp.description,
          indicators: tp.indicators || '',
        })),
        desiredCount: Math.max(4, Math.min(8, activeTps.length > 0 ? activeTps.length + 3 : 5)),
      },
      (sec) => setGenProgressText(`Menyusun ATP mendalam dari mudah ke sulit... (${sec} dtk)`),
      controller.signal,
    );

    setGeneratingRowId(null);
    setGenProgressText('');

    if (!res.ok) {
      if (/HTTP 405|Tidak dapat menghubungi|belum dikonfigurasi/i.test(res.error)) {
        return applyLocalAtpFallback(row, matNames, activeTps);
      }
      setAiErrorBanner(res.error);
      notify('warning', res.error);
      return false;
    }

    const steps = (res.data.steps || []).map((s) => String(s).trim()).filter(Boolean);
    if (steps.length === 0) {
      return applyLocalAtpFallback(row, matNames, activeTps);
    }

    setUsingLocalMode(false);
    updateRow(row.id, (r) => ({ ...r, atpSteps: steps }));
    notify('success', `Berhasil menyusun ${steps.length} langkah ATP untuk elemen "${row.element || 'baris ini'}".`);
    return true;
  };

  const runFilterRowTps = async (row: CpTpAtpMatrixRow): Promise<boolean> => {
    const linkedTps = getLinkedTpsForMaterials(row.materialIds, tps);
    if (linkedTps.length === 0) {
      notify('warning', 'Belum ada TP yang terhubung ke materi esensial pada baris ini.');
      return false;
    }
    if (!row.element.trim() && !row.cpText.trim()) {
      notify('warning', 'Isi kolom Elemen atau CP terlebih dahulu agar AI dapat menyaring TP yang sesuai.');
      return false;
    }

    setAiErrorBanner(null);

    // Skip doomed HTTP 405 POST on unconfigured GitHub Pages and run free local engine directly
    if (isStaticHostWithoutBackend()) {
      return applyLocalTpFilterFallback(row, linkedTps);
    }

    setFilteringRowId(row.id);
    setFilterProgressText('AI menganalisis kesesuaian TP dengan elemen...');
    filterAbortRef.current?.abort();
    const controller = new AbortController();
    filterAbortRef.current = controller;

    const matNames = row.materialIds
      .map((id, idx) => materialMap.get(id)?.name || row.materialNames?.[idx] || '')
      .filter(Boolean);

    const res = await runTpAtpAsyncJob<{
      summary: string;
      matchedIds: string[];
      evaluations: Array<{ tpId: string; isMatch: boolean; reason: string }>;
    }>(
      '/api/tp-atp/filter-matrix-tps/start',
      {
        subject: doc.subject,
        phase: doc.phase,
        className: doc.className || '',
        element: row.element,
        cpText: row.cpText,
        materialNames: matNames,
        tps: linkedTps.map((tp) => ({
          id: tp.id,
          code: tp.code,
          description: tp.description,
          indicators: tp.indicators || '',
        })),
      },
      (sec) => setFilterProgressText(`Menganalisis kesesuaian TP dengan elemen... (${sec} dtk)`),
      controller.signal,
    );

    setFilteringRowId(null);
    setFilterProgressText('');

    if (!res.ok) {
      if (/HTTP 405|Tidak dapat menghubungi|belum dikonfigurasi/i.test(res.error)) {
        return applyLocalTpFilterFallback(row, linkedTps);
      }
      setAiErrorBanner(res.error);
      notify('warning', res.error);
      return false;
    }

    setUsingLocalMode(false);
    const matchedSet = new Set(res.data.matchedIds || []);
    const reasonsMap: Record<string, string> = {};
    (res.data.evaluations || []).forEach((ev) => {
      if (ev.tpId && ev.reason) {
        reasonsMap[ev.tpId] = ev.reason;
      }
    });
    const nextExcluded = linkedTps.filter((tp) => !matchedSet.has(tp.id)).map((tp) => tp.id);
    const matchedIdsClean = linkedTps.filter((tp) => matchedSet.has(tp.id)).map((tp) => tp.id);
    const now = new Date().toISOString();
    const summaryText =
      res.data.summary ||
      `${matchedIdsClean.length} dari ${linkedTps.length} TP cocok dengan elemen "${row.element || 'baris ini'}".`;

    const nextRow: CpTpAtpMatrixRow = {
      ...row,
      excludedTpIds: nextExcluded,
      selectedTpIds: matchedIdsClean,
      aiFilteredAt: now,
      aiFilterSummary: summaryText,
      aiTpReasons: reasonsMap,
    };

    updateRow(row.id, () => nextRow);

    if (matchedIdsClean.length === 0) {
      if (row.element.trim() || row.cpText.trim()) {
        notify(
          'info',
          `Belum ada TP sesuai elemen "${row.element || 'baris ini'}". AI otomatis membuatkan TP baru & menyimpannya ke Kelola TP...`,
        );
        await runGenerateMissingElementTp(nextRow, linkedTps);
      } else {
        notify(
          'info',
          `Dari ${linkedTps.length} TP pada materi ini, belum ada yang dinilai sesuai elemen "${row.element || 'baris ini'}". Klik "Pilih TP" untuk meninjau alasan AI.`,
        );
      }
    } else {
      notify(
        'success',
        `AI menampilkan ${matchedIdsClean.length} dari ${linkedTps.length} TP yang sesuai elemen "${row.element || 'baris ini'}".`,
      );
    }
    return true;
  };

  const handleGenerateAllEmpty = async () => {
    const targets = rows.filter(
      (r) =>
        (r.atpSteps || []).filter((s) => s.trim()).length === 0 &&
        (r.element.trim() || r.cpText.trim() || r.materialIds.length > 0),
    );
    if (targets.length === 0) {
      notify('info', 'Semua baris yang sudah terisi elemen/CP/materi sudah memiliki ATP.');
      return;
    }
    setGeneratingAll(true);
    let okCount = 0;
    for (let i = 0; i < targets.length; i += 1) {
      setGenProgressText(`Memproses baris ${i + 1} dari ${targets.length}...`);
      const ok = await runGenerateRowAtp(targets[i]);
      if (ok) okCount += 1;
      else break; // stop immediately on backend/hosting error
    }
    setGeneratingAll(false);
    setGenProgressText('');
    if (okCount > 0) {
      notify('success', `ATP berhasil dihasilkan otomatis untuk ${okCount} baris.`);
    }
  };

  const handlePrint = () => {
    printCpTpAtpMatrixWithLetterhead(user, buildPersistableDoc(doc), tps, materials);
  };

  const handleExportExcel = async () => {
    try {
      await exportCpTpAtpMatrixExcel(user, buildPersistableDoc(doc), tps, materials);
      notify('success', 'File Excel tabel CP–TP–ATP berhasil diunduh.');
    } catch (err) {
      console.error(err);
      notify('error', 'Gagal mengekspor Excel tabel CP–TP–ATP.');
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-4 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
              <BookOpen className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              Tabel CP–TP–ATP (Per Baris Elemen)
              <AutoSaveIndicator status={saveStatus} lastSavedAt={lastSavedAt} />
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Elemen & CP diisi manual → Materi Esensial dipilih dari Kelola Materi Pembelajaran → TP otomatis disaring AI sesuai elemen → ATP disusun mendalam mengacu TP secara urut (mudah ke sulit).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {matrixDocs.length > 0 && (
              <select
                value={docExistsSaved ? doc.id : ''}
                onChange={(e) => e.target.value && handleSelectDocument(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-100 max-w-[220px]"
                title="Pilih dokumen tersimpan"
              >
                {!docExistsSaved && <option value="">Draf Baru ({doc.subject})</option>}
                {matrixDocs.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.subject} · Fase {d.phase} ({d.semester} {d.academicYear})
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={handleNewDocument}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer"
            >
              <FilePlus2 className="w-3.5 h-3.5" /> Dokumen Baru
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              Simpan
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white text-xs font-semibold cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" /> Cetak Tabel
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/70 text-xs font-semibold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Excel
            </button>
            {docExistsSaved && (
              <button
                type="button"
                onClick={() => setConfirmDeleteDoc(true)}
                className="inline-flex items-center justify-center p-2 rounded-xl border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                title="Hapus dokumen tabel ini"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Metadata bar */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Mata Pelajaran</label>
            <input
              value={doc.subject}
              onChange={(e) => updateMeta({ subject: e.target.value })}
              placeholder="Bahasa Indonesia"
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Fase</label>
            <input
              value={doc.phase}
              onChange={(e) => updateMeta({ phase: e.target.value })}
              placeholder="D"
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Kelas (Opsional)</label>
            <input
              value={doc.className || ''}
              onChange={(e) => updateMeta({ className: e.target.value })}
              placeholder="IX / 9A"
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Tahun Pelajaran</label>
            <input
              value={doc.academicYear}
              onChange={(e) => updateMeta({ academicYear: e.target.value })}
              placeholder="2026/2027"
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Semester</label>
            <select
              value={doc.semester}
              onChange={(e) => updateMeta({ semester: e.target.value as Semester })}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium"
            >
              <option value="Ganjil">Ganjil</option>
              <option value="Genap">Genap</option>
            </select>
          </div>
        </div>
      </div>

      {/* Calm info badge when running in free local browser mode (GitHub Pages) */}
      {usingLocalMode && !aiErrorBanner && (
        <div className="flex items-start gap-2.5 p-3 rounded-xl bg-sky-50 dark:bg-sky-950/35 border border-sky-200 dark:border-sky-900 text-xs text-sky-900 dark:text-sky-200">
          <Sparkles className="w-4 h-4 shrink-0 mt-0.5 text-sky-600 dark:text-sky-400" />
          <div className="leading-relaxed">
            <strong>Mode Lokal (Gratis) aktif:</strong> penyaringan TP per elemen dan penyusunan draf ATP berjalan langsung di browser tanpa server berbayar atau error HTTP 405. Seluruh hasil tetap dapat ditinjau lewat <strong>Pilih TP</strong>, diedit manual, dicetak, dan diekspor ke Excel.
          </div>
        </div>
      )}

      {/* Warning banner when server AI returns an unexpected non-405 error */}
      {aiErrorBanner && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <div className="flex-1 leading-relaxed">
            <strong className="font-semibold">Pemberitahuan Layanan AI:</strong> {aiErrorBanner}
            <div className="mt-1 text-[11px] text-amber-800/80 dark:text-amber-300/80">
              Seluruh pengisian Elemen, CP, pemilihan Materi Esensial, TP otomatis, penyusunan ATP manual, cetak PDF, dan ekspor Excel tetap dapat digunakan sepenuhnya.
            </div>
          </div>
          <button
            type="button"
            onClick={() => setAiErrorBanner(null)}
            className="p-1 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-900/50 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Empty material helper */}
      {materials.length === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900 text-xs text-indigo-900 dark:text-indigo-200">
          <span>
            Belum ada data materi di <strong>Kelola Materi Pembelajaran</strong>. Tambahkan materi dan hubungkan TP terlebih dahulu agar kolom Materi Esensial & TP otomatis terisi.
          </span>
          <button
            type="button"
            onClick={onOpenBankTp}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold cursor-pointer hover:bg-indigo-700"
          >
            <ExternalLink className="w-3.5 h-3.5" /> Buka Bank TP & Materi
          </button>
        </div>
      )}

      {/* EXACT 5-COLUMN BORDERED MATRIX TABLE */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-300 dark:border-slate-700 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1060px] border-collapse text-slate-900 dark:text-slate-100">
            <thead>
              <tr className="bg-white dark:bg-slate-900">
                <th className="w-[14%] border-b border-r border-slate-800 dark:border-slate-500 px-3 py-3.5 text-center text-xs font-extrabold uppercase tracking-wide align-middle">
                  ELEMEN
                </th>
                <th className="w-[20%] border-b border-r border-slate-800 dark:border-slate-500 px-3 py-3.5 text-center text-xs font-extrabold uppercase tracking-wide align-middle">
                  CP
                </th>
                <th className="w-[17%] border-b border-r border-slate-800 dark:border-slate-500 px-3 py-3.5 text-center text-xs font-extrabold uppercase tracking-wide align-middle leading-snug">
                  MATERI ESENSIAL
                  <br />
                  YANG DAPAT
                  <br />
                  DIGUNAKAN PADA
                  <br />
                  SETIAP CP
                </th>
                <th className="w-[24%] border-b border-r border-slate-800 dark:border-slate-500 px-3 py-3.5 text-center text-xs font-extrabold uppercase tracking-wide align-middle">
                  TP
                </th>
                <th className="w-[25%] border-b border-slate-800 dark:border-slate-500 px-3 py-3.5 text-center text-xs font-extrabold uppercase tracking-wide align-middle">
                  ATP
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIdx) => {
                const linkedTps = getLinkedTpsForMaterials(row.materialIds, tps);
                const excludedSet = new Set(row.excludedTpIds || []);
                const activeTps = linkedTps.filter((tp) => !excludedSet.has(tp.id));
                const isGeneratingThis = generatingRowId === row.id;
                const isFilteringThis = filteringRowId === row.id;
                const showTpFilter = openTpFilterRowId === row.id;
                const availableToPick = orderedMaterials.filter(
                  (m) => !row.materialIds.includes(m.id),
                );

                return (
                  <tr
                    key={row.id}
                    className="align-top border-b border-slate-800 dark:border-slate-500 last:border-b-0 bg-white dark:bg-slate-900"
                  >
                    {/* COLUMN 1: ELEMEN (Manual) */}
                    <td className="border-r border-slate-800 dark:border-slate-500 p-2.5 align-top">
                      <div className="flex flex-col gap-2 h-full justify-between">
                        <div>
                          <div className="text-[10px] font-bold text-slate-400 uppercase mb-1">
                            Baris {rowIdx + 1}
                          </div>
                          <input
                            value={row.element}
                            onChange={(e) => updateRow(row.id, (r) => ({ ...r, element: e.target.value }))}
                            placeholder="Contoh: Menyimak"
                            className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 text-[13px] font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                          />
                        </div>
                        <div className="flex flex-wrap items-center gap-1 pt-2 border-t border-slate-100 dark:border-slate-800">
                          <button
                            type="button"
                            onClick={() => handleMoveRow(row.id, -1)}
                            disabled={rowIdx === 0}
                            className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 disabled:opacity-30 cursor-pointer"
                            title="Geser baris ke atas"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveRow(row.id, 1)}
                            disabled={rowIdx === rows.length - 1}
                            className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 disabled:opacity-30 cursor-pointer"
                            title="Geser baris ke bawah"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDuplicateRow(row)}
                            className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
                            title="Duplikat baris ini"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteRow(row.id)}
                            className="p-1 rounded hover:bg-rose-50 dark:hover:bg-rose-950/50 text-slate-500 hover:text-rose-600 cursor-pointer ml-auto"
                            title="Hapus baris"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </td>

                    {/* COLUMN 2: CP (Manual) */}
                    <td className="border-r border-slate-800 dark:border-slate-500 p-2.5 align-top">
                      <textarea
                        rows={6}
                        value={row.cpText}
                        onChange={(e) => updateRow(row.id, (r) => ({ ...r, cpText: e.target.value }))}
                        placeholder="Ketik atau tempel rumusan Capaian Pembelajaran (CP) sesuai elemen ini..."
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 text-[13px] leading-relaxed resize-y focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                      />
                    </td>

                    {/* COLUMN 3: MATERI ESENSIAL (from Kelola Materi Pembelajaran) */}
                    <td className="border-r border-slate-800 dark:border-slate-500 p-2.5 align-top space-y-2">
                      {row.materialIds.length > 0 && (
                        <div className="space-y-1.5">
                          {row.materialIds.map((matId, mIdx) => {
                            const mat = materialMap.get(matId);
                            const name = mat?.name || row.materialNames?.[mIdx] || 'Materi terhapus';
                            const tpCount = tps.filter(
                              (t) => Array.isArray(t.materialIds) && t.materialIds.includes(matId),
                            ).length;
                            return (
                              <div
                                key={matId}
                                className="flex items-start justify-between gap-1.5 px-2.5 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-900 text-[12.5px] leading-snug"
                              >
                                <div className="min-w-0">
                                  <div className="font-semibold text-indigo-950 dark:text-indigo-100 break-words">
                                    {name}
                                  </div>
                                  <div className="text-[10.5px] text-indigo-600 dark:text-indigo-400">
                                    {tpCount} TP terhubung
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveMaterialFromRow(row.id, matId)}
                                  className="p-0.5 rounded text-indigo-500 hover:text-rose-600 cursor-pointer shrink-0"
                                  title="Lepas materi dari baris ini"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      <select
                        value=""
                        onChange={(e) => handleAddMaterialToRow(row.id, e.target.value)}
                        className="w-full px-2 py-1.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-200 cursor-pointer focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                      >
                        <option value="">
                          {row.materialIds.length === 0
                            ? '-- Pilih Materi Esensial --'
                            : '+ Tambah materi lain...'}
                        </option>
                        {availableToPick.map((m) => {
                          const count = tps.filter(
                            (t) => Array.isArray(t.materialIds) && t.materialIds.includes(m.id),
                          ).length;
                          return (
                            <option key={m.id} value={m.id}>
                              {m.name} ({count} TP)
                            </option>
                          );
                        })}
                      </select>
                      {orderedMaterials.length === 0 && (
                        <button
                          type="button"
                          onClick={onOpenBankTp}
                          className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                        >
                          + Kelola materi di Bank TP
                        </button>
                      )}
                    </td>

                    {/* COLUMN 4: TP (AI-filtered bullets from linked materials) */}
                    <td className="border-r border-slate-800 dark:border-slate-500 p-2.5 align-top space-y-2">
                      {row.materialIds.length === 0 ? (
                        <div className="text-xs italic text-slate-400 py-2">
                          Otomatis dianalisis AI & ditampilkan sesuai Elemen setelah Anda memilih Materi Esensial.
                        </div>
                      ) : linkedTps.length === 0 ? (
                        <div className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-lg p-2.5 space-y-1.5">
                          <p>Belum ada TP yang dihubungkan ke materi ini.</p>
                          <button
                            type="button"
                            onClick={onOpenBankTp}
                            className="text-[11px] font-semibold underline cursor-pointer"
                          >
                            Atur TP di Kelola Materi Pembelajaran
                          </button>
                        </div>
                      ) : (
                        <>
                          {isFilteringThis || creatingTpRowId === row.id ? (
                            <div className="flex items-center gap-2 text-xs font-medium text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-900 rounded-lg px-2.5 py-2">
                              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                              <span>
                                {creatingTpRowId === row.id
                                  ? creatingTpText || 'AI sedang membuat & menyimpan TP baru sesuai elemen...'
                                  : filterProgressText || 'Menganalisis kesesuaian TP dengan elemen...'}
                              </span>
                            </div>
                          ) : activeTps.length === 0 ? (
                            <div className="text-xs text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-lg p-2.5 space-y-2 leading-relaxed">
                              <p>
                                {row.aiFilteredAt ? (
                                  <>
                                    Dari <strong>{linkedTps.length} TP</strong> pada materi ini, belum ada TP yang dinilai sesuai elemen{' '}
                                    <strong>&ldquo;{row.element || 'baris ini'}&rdquo;</strong>. Klik tombol di bawah agar AI langsung membuat &amp; menyimpan TP baru ke Kelola TP.
                                  </>
                                ) : (
                                  <>
                                    Semua TP sedang disembunyikan pada baris ini. Klik <strong>Pilih TP</strong> untuk menampilkan.
                                  </>
                                )}
                              </p>
                              <button
                                type="button"
                                onClick={() => void runGenerateMissingElementTp(row, linkedTps)}
                                disabled={Boolean(creatingTpRowId) || Boolean(filteringRowId) || Boolean(generatingRowId)}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                              >
                                <Sparkles className="w-3 h-3" />
                                Buat TP Otomatis (AI)
                              </button>
                            </div>
                          ) : (
                            <ul className="list-disc pl-5 space-y-1.5 text-[12.5px] leading-relaxed text-slate-800 dark:text-slate-100">
                              {activeTps.map((tp) => (
                                <li key={tp.id}>{tp.description}</li>
                              ))}
                            </ul>
                          )}

                          {row.aiFilteredAt && !isFilteringThis && creatingTpRowId !== row.id && (
                            <div className="text-[10.5px] leading-snug text-emerald-700 dark:text-emerald-300 bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900/60 rounded-lg px-2 py-1.5">
                              <strong>Disaring AI:</strong> {activeTps.length} dari {linkedTps.length} TP sesuai elemen{' '}
                              {row.element ? `"${row.element}"` : 'baris ini'}.
                              {row.aiFilterSummary ? <span className="block mt-0.5 opacity-90">{row.aiFilterSummary}</span> : null}
                            </div>
                          )}

                          {!row.aiFilteredAt && !isFilteringThis && creatingTpRowId !== row.id && !row.element.trim() && !row.cpText.trim() && (
                            <div className="text-[10.5px] leading-snug text-slate-500 bg-slate-50 dark:bg-slate-800/60 rounded-lg px-2 py-1.5">
                              Isi <strong>Elemen</strong> atau <strong>CP</strong> terlebih dahulu, lalu klik <strong>Filter TP (AI)</strong> agar hanya TP yang sesuai elemen yang ditampilkan.
                            </div>
                          )}

                          <div className="pt-1.5 flex flex-wrap items-center justify-between gap-1.5 border-t border-slate-100 dark:border-slate-800">
                            <span className="text-[10.5px] text-slate-500">
                              {activeTps.length}/{linkedTps.length} TP tampil
                            </span>
                            <div className="flex flex-wrap items-center gap-1">
                              {activeTps.length > 0 && linkedTps.some((tp) => excludedSet.has(tp.id)) && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenReplaceModal(row)}
                                  disabled={Boolean(creatingTpRowId) || Boolean(filteringRowId) || Boolean(generatingRowId)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950 cursor-pointer disabled:opacity-50"
                                  title="Ganti isi salah satu TP lama yang tidak sesuai elemen di Kelola TP (kode & riwayat nilai tetap aman)"
                                >
                                  <RefreshCw className="w-3 h-3" />
                                  Ganti TP Lama
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => void runFilterRowTps(row)}
                                disabled={Boolean(filteringRowId) || Boolean(creatingTpRowId) || Boolean(generatingRowId)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-950 cursor-pointer disabled:opacity-50"
                                title="Analisis ulang kesesuaian TP dengan Elemen dan CP menggunakan AI"
                              >
                                <Sparkles className="w-3 h-3" />
                                Filter TP (AI)
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setOpenTpFilterRowId((prev) => (prev === row.id ? null : row.id))
                                }
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <SlidersHorizontal className="w-3 h-3" />
                                {showTpFilter ? 'Selesai' : 'Pilih TP'}
                              </button>
                            </div>
                          </div>

                          {showTpFilter && (
                            <div className="p-2 rounded-lg border border-indigo-200 dark:border-indigo-900 bg-indigo-50/50 dark:bg-indigo-950/30 space-y-2">
                              <div className="text-[10.5px] font-semibold text-indigo-800 dark:text-indigo-200">
                                Semua TP dari materi terpilih ({linkedTps.length} TP) — centang yang tampil untuk elemen &ldquo;{row.element || 'baris ini'}&rdquo;:
                              </div>
                              {linkedTps.map((tp) => {
                                const checked = !excludedSet.has(tp.id);
                                const aiReason = row.aiTpReasons?.[tp.id];
                                return (
                                  <label
                                    key={tp.id}
                                    className={`flex items-start gap-2 text-[11.5px] cursor-pointer p-1.5 rounded-md ${
                                      checked
                                        ? 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100'
                                        : 'text-slate-500 dark:text-slate-400'
                                    }`}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => handleToggleTpInRow(row.id, tp.id)}
                                      className="mt-0.5 rounded border-slate-300 text-indigo-600 shrink-0"
                                    />
                                    <span className="min-w-0">
                                      <strong className="font-mono text-[10.5px] mr-1">{tp.code}</strong>
                                      {tp.description}
                                      {aiReason && (
                                        <span className={`block mt-0.5 text-[10.5px] ${checked ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                                          AI: {aiReason}
                                        </span>
                                      )}
                                    </span>
                                  </label>
                                );
                              })}
                            </div>
                          )}
                        </>
                      )}
                    </td>

                    {/* COLUMN 5: ATP (AI-generated natural process steps, inline editable) */}
                    <td className="p-2.5 align-top space-y-2">
                      {row.atpSteps.length > 0 ? (
                        <ol className="space-y-1.5">
                          {row.atpSteps.map((step, sIdx) => (
                            <li key={sIdx} className="flex items-start gap-1.5 group">
                              <span className="text-[12.5px] font-semibold text-slate-700 dark:text-slate-300 pt-1.5 min-w-[18px] text-right">
                                {sIdx + 1}.
                              </span>
                              <textarea
                                rows={Math.max(2, Math.ceil(step.length / 36))}
                                value={step}
                                onChange={(e) =>
                                  updateRow(row.id, (r) => {
                                    const next = [...r.atpSteps];
                                    next[sIdx] = e.target.value;
                                    return { ...r, atpSteps: next };
                                  })
                                }
                                placeholder="Tuliskan proses belajar..."
                                className="flex-1 px-2 py-1 rounded-md border border-transparent hover:border-slate-300 dark:hover:border-slate-600 focus:border-indigo-500 focus:bg-slate-50 dark:focus:bg-slate-800 bg-transparent text-[12.5px] leading-snug resize-y focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  updateRow(row.id, (r) => ({
                                    ...r,
                                    atpSteps: r.atpSteps.filter((_, i) => i !== sIdx),
                                  }))
                                }
                                className="p-1 mt-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer shrink-0 opacity-60 group-hover:opacity-100"
                                title="Hapus langkah ATP"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </li>
                          ))}
                        </ol>
                      ) : (
                        <div className="text-xs italic text-slate-400 py-1">
                          Klik <strong>Generate ATP (AI)</strong> untuk menyusun tahapan proses belajar yang alami (bukan salinan kalimat TP), atau tambah manual.
                        </div>
                      )}

                      {isGeneratingThis && (
                        <div className="flex items-center gap-1.5 text-[11px] font-medium text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/40 rounded-lg px-2.5 py-1.5">
                          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                          <span>{genProgressText || 'Menyusun ATP dengan AI...'}</span>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() => requestGenerateRowAtp(row)}
                          disabled={Boolean(generatingRowId) || Boolean(filteringRowId) || generatingAll}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                        >
                          <Sparkles className="w-3 h-3" />
                          {row.atpSteps.length > 0 ? 'Buat Ulang ATP (AI)' : 'Generate ATP (AI)'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateRow(row.id, (r) => ({
                              ...r,
                              atpSteps: [...r.atpSteps, ''],
                            }))
                          }
                          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" /> Langkah
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Bottom table action bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-700">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleAddRow}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 text-xs font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Tambah Baris (Elemen & CP Berikutnya)
            </button>
            <button
              type="button"
              onClick={handleGenerateAllEmpty}
              disabled={Boolean(generatingRowId) || Boolean(filteringRowId) || generatingAll}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {generatingAll ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              Generate Semua Baris Kosong (AI)
            </button>
          </div>
          <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5 text-emerald-600" />
            {rows.length} baris · {rows.filter((r) => r.atpSteps.some((s) => s.trim())).length} baris memiliki ATP
          </div>
        </div>
      </div>

      {/* Inline confirm overwrite ATP for a row */}
      {confirmRegenRowId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px]">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-xl">
            <h4 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Ganti Rumusan ATP Baris Ini?
            </h4>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Baris ini sudah memiliki langkah ATP. Jika Anda melanjutkan, AI akan mengganti langkah ATP pada baris ini dengan susunan baru yang lebih alami dan berorientasi proses.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmRegenRowId(null)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = rows.find((r) => r.id === confirmRegenRowId);
                  if (target) void runGenerateRowAtp(target);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" /> Ya, Buat Ulang ATP
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Inline confirm replace an unmatched old TP in Kelola TP */}
      {replaceModalRowId && (() => {
        const targetRow = rows.find((r) => r.id === replaceModalRowId);
        if (!targetRow) return null;
        const linked = getLinkedTpsForMaterials(targetRow.materialIds, tps);
        const excl = new Set(targetRow.excludedTpIds || []);
        const active = linked.filter((t) => !excl.has(t.id));
        const unmatched = linked.filter((t) => excl.has(t.id));
        const sourceTp = active[active.length - 1];
        if (!sourceTp || unmatched.length === 0) return null;
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px]">
            <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto">
              <div className="flex items-start justify-between gap-2">
                <h4 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Ganti Isi TP Lama di Kelola TP
                </h4>
                <button
                  type="button"
                  onClick={() => setReplaceModalRowId(null)}
                  className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Pilih satu TP lama yang tidak cocok dengan elemen <strong>&ldquo;{targetRow.element || 'baris ini'}&rdquo;</strong> untuk diperbarui isinya menggunakan rumusan baru (<strong>{sourceTp.code}</strong>). Kode dan riwayat nilai siswa pada TP tersebut tetap aman.
              </p>
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-900 text-xs space-y-1">
                <div className="font-semibold text-emerald-800 dark:text-emerald-300">
                  Rumusan baru yang akan diterapkan ({sourceTp.code}):
                </div>
                <div className="text-slate-800 dark:text-slate-100 leading-relaxed">
                  {sourceTp.description}
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-500">Pilih TP lama yang akan diganti:</div>
                {unmatched.map((tp) => {
                  const selected = replaceTargetTpId === tp.id;
                  const reason = targetRow.aiTpReasons?.[tp.id];
                  return (
                    <label
                      key={tp.id}
                      className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                        selected
                          ? 'border-amber-500 bg-amber-50/70 dark:bg-amber-950/40'
                          : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="replaceTargetTp"
                        checked={selected}
                        onChange={() => setReplaceTargetTpId(tp.id)}
                        className="mt-0.5 shrink-0"
                      />
                      <span className="min-w-0 space-y-0.5">
                        <span className="block text-slate-800 dark:text-slate-100">
                          <strong className="font-mono text-[11px] mr-1">{tp.code}</strong>
                          {tp.description}
                        </span>
                        {reason && (
                          <span className="block text-[10.5px] text-amber-700 dark:text-amber-400">
                            {reason}
                          </span>
                        )}
                      </span>
                    </label>
                  );
                })}
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setReplaceModalRowId(null)}
                  disabled={isReplacingTp}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmReplaceOldTp()}
                  disabled={!replaceTargetTpId || isReplacingTp}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {isReplacingTp ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                  Terapkan ke TP Terpilih
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Inline confirm delete document */}
      {confirmDeleteDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px]">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-xl">
            <h4 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Hapus Tabel CP–TP–ATP?
            </h4>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Dokumen tabel <strong>{doc.subject} (Fase {doc.phase} · {doc.semester} {doc.academicYear})</strong> akan dihapus. Data Materi dan TP di Bank TP tidak ikut terhapus.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteDoc(false)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleDeleteDoc}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" /> Hapus Dokumen
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
