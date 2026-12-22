import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Sparkles,
  Table2,
  X,
} from 'lucide-react';
import type {
  CpTpAtpMatrixRow,
  LearningMaterial,
  LearningObjective,
  TpAtpMappingDoc,
  UserProfile,
} from '../../types/edulog';
import { isStaticHostWithoutBackend, runTpAtpAsyncJob } from '../../utils/tpAtpApi';
import {
  assignLeftoverTpsLocally,
  type LeftoverTpAssignment,
} from '../../utils/tpAtpLocalFallback';
import {
  getActiveTpsForMatrixRow,
  getLinkedTpsForMaterials,
  stripUndefinedForFirestore,
} from '../../utils/tpAtpPresets';

interface SisaTpViewProps {
  user: UserProfile;
  tps: LearningObjective[];
  materials: LearningMaterial[];
  mappings: TpAtpMappingDoc[];
  selectedDocId: string;
  onSelectDocId: (id: string) => void;
  onSaveMapping: (
    doc: TpAtpMappingDoc,
    summary: string,
    options?: { silent?: boolean; skipRevision?: boolean },
  ) => Promise<boolean | void>;
  onSaveTp: (
    tp: LearningObjective,
    previousCode?: string,
    options?: { silent?: boolean; skipRevision?: boolean },
  ) => Promise<boolean | void>;
  onOpenMatrix: () => void;
  onOpenBankTp: () => void;
  notify: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
}

export interface LeftoverTpEntry {
  tp: LearningObjective;
  status: 'excluded' | 'unlinked';
  materialNames: string[];
  rejectedInElements: string[];
  rejectedReasons: string[];
}

/**
 * Computes all TPs that are NOT currently active/shown in any row of the given matrix document.
 * TPs explicitly excluded by AI filter or manual toggle appear first with their rejection reasons.
 */
export function computeLeftoverTps(
  doc: TpAtpMappingDoc | null,
  tps: LearningObjective[],
  materials: LearningMaterial[],
): LeftoverTpEntry[] {
  if (!doc || !Array.isArray(doc.matrixRows)) return [];
  const matMap = new Map(materials.map((m) => [m.id, m]));
  const includedIds = new Set<string>();
  const excludedMap = new Map<string, { elements: Set<string>; reasons: Set<string> }>();

  doc.matrixRows.forEach((row, idx) => {
    const activeTps = getActiveTpsForMatrixRow(row, tps);
    activeTps.forEach((tp) => includedIds.add(tp.id));

    const linkedTps = getLinkedTpsForMaterials(row.materialIds, tps);
    const exclSet = new Set(row.excludedTpIds || []);
    const rowLabel = row.element.trim() || `Baris ${idx + 1}`;
    linkedTps.forEach((tp) => {
      if (!exclSet.has(tp.id)) return;
      if (!excludedMap.has(tp.id)) {
        excludedMap.set(tp.id, { elements: new Set(), reasons: new Set() });
      }
      const bucket = excludedMap.get(tp.id)!;
      bucket.elements.add(rowLabel);
      const reason = row.aiTpReasons?.[tp.id]?.trim();
      if (reason) bucket.reasons.add(reason);
    });
  });

  const out: LeftoverTpEntry[] = [];
  for (const tp of tps) {
    if (includedIds.has(tp.id)) continue;
    const exclInfo = excludedMap.get(tp.id);
    const matNames = (tp.materialIds || [])
      .map((id) => matMap.get(id)?.name || '')
      .filter(Boolean);
    if (matNames.length === 0 && tp.material?.trim()) {
      matNames.push(tp.material.trim());
    }
    out.push({
      tp,
      status: exclInfo ? 'excluded' : 'unlinked',
      materialNames: matNames,
      rejectedInElements: exclInfo ? Array.from(exclInfo.elements) : [],
      rejectedReasons: exclInfo ? Array.from(exclInfo.reasons) : [],
    });
  }

  return out.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'excluded' ? -1 : 1;
    return (a.tp.sequence ?? 0) - (b.tp.sequence ?? 0) || a.tp.code.localeCompare(b.tp.code);
  });
}

const CONFIDENCE_STYLE: Record<
  LeftoverTpAssignment['confidence'],
  { label: string; cls: string }
> = {
  tinggi: {
    label: 'Cocok Tinggi',
    cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900',
  },
  sedang: {
    label: 'Mendekati (Sedang)',
    cls: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900',
  },
  rendah: {
    label: 'Terdekat (Perlu Tinjau)',
    cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-900',
  },
};

export function SisaTpView({
  user,
  tps,
  materials,
  mappings,
  selectedDocId,
  onSelectDocId,
  onSaveMapping,
  onSaveTp,
  onOpenMatrix,
  onOpenBankTp,
  notify,
}: SisaTpViewProps) {
  const matrixDocs = useMemo(
    () =>
      mappings
        .filter((m) => Array.isArray(m.matrixRows))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [mappings],
  );

  const activeDoc =
    matrixDocs.find((d) => d.id === selectedDocId) || matrixDocs[0] || null;
  const rows = activeDoc?.matrixRows || [];
  const validRows = useMemo(
    () => rows.filter((r) => r.id && (r.element.trim() || r.cpText.trim())),
    [rows],
  );

  const leftoverEntries = useMemo(
    () => computeLeftoverTps(activeDoc, tps, materials),
    [activeDoc, tps, materials],
  );
  const excludedCount = leftoverEntries.filter((e) => e.status === 'excluded').length;
  const unlinkedCount = leftoverEntries.filter((e) => e.status === 'unlinked').length;

  const [recommendations, setRecommendations] = useState<
    Record<string, LeftoverTpAssignment>
  >({});
  const [selectedOverrides, setSelectedOverrides] = useState<Record<string, string>>({});
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzingTpId, setAnalyzingTpId] = useState<string | null>(null);
  const [progressText, setProgressText] = useState('');
  const [applyingAll, setApplyingAll] = useState(false);
  const [applyingTpId, setApplyingTpId] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<'all' | 'excluded' | 'unlinked'>('all');
  const [aiErrorBanner, setAiErrorBanner] = useState<string | null>(null);
  const [usingLocalMode, setUsingLocalMode] = useState<boolean>(() =>
    isStaticHostWithoutBackend(),
  );
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  // Clear stale AI recommendations when switching matrix document
  useEffect(() => {
    setRecommendations({});
    setSelectedOverrides({});
    setAiErrorBanner(null);
  }, [activeDoc?.id]);

  const visibleEntries = useMemo(() => {
    if (filterMode === 'all') return leftoverEntries;
    return leftoverEntries.filter((e) => e.status === filterMode);
  }, [leftoverEntries, filterMode]);

  const matMap = useMemo(() => new Map(materials.map((m) => [m.id, m])), [materials]);

  const buildRowPayload = () =>
    validRows.map((r, idx) => ({
      rowId: r.id,
      element: r.element.trim() || `Baris ${idx + 1}`,
      cpText: (r.cpText || '').trim(),
      materialNames: r.materialIds
        .map((id, mIdx) => matMap.get(id)?.name || r.materialNames?.[mIdx] || '')
        .filter(Boolean),
    }));

  const runAnalyze = async (targets: LeftoverTpEntry[]) => {
    if (!activeDoc) {
      notify('warning', 'Belum ada dokumen Tabel CP–TP–ATP yang tersimpan.');
      return null;
    }
    if (validRows.length === 0) {
      notify(
        'warning',
        'Isi minimal satu baris Elemen atau CP pada Tabel CP–TP–ATP terlebih dahulu.',
      );
      return null;
    }
    if (targets.length === 0) {
      notify('info', 'Tidak ada Sisa TP yang perlu dianalisis.');
      return null;
    }

    setAiErrorBanner(null);
    const rowPayload = buildRowPayload();
    const tpPayload = targets.map((e) => ({
      id: e.tp.id,
      code: e.tp.code,
      description: e.tp.description,
      indicators: e.tp.indicators || '',
      materialNames: e.materialNames,
      rejectedReasons: e.rejectedReasons,
    }));

    const applyLocal = (): Record<string, LeftoverTpAssignment> => {
      const localRes = assignLeftoverTpsLocally({
        rows: rowPayload,
        leftoverTps: tpPayload,
      });
      setUsingLocalMode(true);
      const map: Record<string, LeftoverTpAssignment> = {};
      localRes.assignments.forEach((a) => {
        map[a.tpId] = a;
      });
      setRecommendations((prev) => ({ ...prev, ...map }));
      notify(
        'info',
        `Mode Lokal (Gratis): merekomendasikan elemen terdekat untuk ${localRes.assignments.length} Sisa TP.`,
      );
      return map;
    };

    if (isStaticHostWithoutBackend()) {
      return applyLocal();
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const res = await runTpAtpAsyncJob<{
      summary: string;
      assignments: LeftoverTpAssignment[];
    }>(
      '/api/tp-atp/assign-leftover-tps/start',
      {
        subject: activeDoc.subject,
        phase: activeDoc.phase,
        className: activeDoc.className || '',
        rows: rowPayload,
        leftoverTps: tpPayload,
      },
      (sec) =>
        setProgressText(
          `AI menganalisis kedekatan ${targets.length} Sisa TP ke elemen... (${sec} dtk)`,
        ),
      controller.signal,
    );

    if (!res.ok) {
      if (/HTTP 405|Tidak dapat menghubungi|belum dikonfigurasi/i.test(res.error)) {
        return applyLocal();
      }
      setAiErrorBanner(res.error);
      notify('warning', res.error);
      return null;
    }

    setUsingLocalMode(false);
    const list = Array.isArray(res.data.assignments) ? res.data.assignments : [];
    const map: Record<string, LeftoverTpAssignment> = {};
    list.forEach((a) => {
      if (a.tpId && a.targetRowId) map[a.tpId] = a;
    });
    setRecommendations((prev) => ({ ...prev, ...map }));
    return map;
  };

  /**
   * Inserts one or more leftover TPs into their assigned matrix rows so they immediately
   * show up inside Tabel CP–TP–ATP (and persist safely in Firestore).
   */
  const commitAssignments = async (
    items: Array<{ entry: LeftoverTpEntry; targetRowId: string; reason: string }>,
  ): Promise<number> => {
    if (!activeDoc || items.length === 0) return 0;

    const now = new Date().toISOString();
    const updatedRows: CpTpAtpMatrixRow[] = (activeDoc.matrixRows || []).map((r) => ({
      ...r,
      materialIds: [...r.materialIds],
      materialNames: [...(r.materialNames || [])],
      selectedTpIds: [...(r.selectedTpIds || [])],
      excludedTpIds: [...(r.excludedTpIds || [])],
      aiTpReasons: r.aiTpReasons ? { ...r.aiTpReasons } : {},
    }));
    const rowById = new Map(updatedRows.map((r) => [r.id, r]));

    const tpsToUpdate: LearningObjective[] = [];
    let insertedCount = 0;

    for (const { entry, targetRowId, reason } of items) {
      const targetRow = rowById.get(targetRowId);
      if (!targetRow) continue;

      const tp = entry.tp;
      const tpMatIds = Array.isArray(tp.materialIds) ? [...tp.materialIds] : [];
      const hasOverlap =
        tpMatIds.length > 0 && targetRow.materialIds.some((id) => tpMatIds.includes(id));

      if (!hasOverlap) {
        if (targetRow.materialIds.length > 0) {
          // Link TP to target row's primary material so getActiveTpsForMatrixRow displays it immediately
          const nextMatIds = Array.from(new Set([...tpMatIds, targetRow.materialIds[0]])).slice(
            0,
            20,
          );
          const nextMatLabel = nextMatIds
            .map((id) => matMap.get(id)?.name || '')
            .filter(Boolean)
            .join(', ')
            .slice(0, 300);
          tpsToUpdate.push(
            stripUndefinedForFirestore({
              ...tp,
              materialIds: nextMatIds,
              material: nextMatLabel || tp.material || '',
              updatedAt: now,
            }),
          );
        } else if (tpMatIds.length > 0) {
          // Target row has no material yet: adopt the TP's primary material
          const matIdToAdd = tpMatIds[0];
          if (!targetRow.materialIds.includes(matIdToAdd)) {
            targetRow.materialIds.push(matIdToAdd);
            const matName = matMap.get(matIdToAdd)?.name;
            if (matName && !targetRow.materialNames?.includes(matName)) {
              targetRow.materialNames = [...(targetRow.materialNames || []), matName];
            }
          }
        }
      }

      // Remove from excludedTpIds and record in selectedTpIds + aiTpReasons
      targetRow.excludedTpIds = (targetRow.excludedTpIds || []).filter((id) => id !== tp.id);
      targetRow.selectedTpIds = Array.from(new Set([...(targetRow.selectedTpIds || []), tp.id]));
      targetRow.aiTpReasons = {
        ...(targetRow.aiTpReasons || {}),
        [tp.id]: reason || `Dimasukkan dari Sisa TP ke elemen "${targetRow.element || 'baris tujuan'}".`,
      };
      targetRow.updatedAt = now;
      insertedCount += 1;
    }

    if (insertedCount === 0) return 0;

    // Persist TP material-link updates first (keeps code, description, and grade links untouched)
    for (const updatedTp of tpsToUpdate) {
      const ok = await onSaveTp(updatedTp, updatedTp.code, { silent: true });
      if (ok === false) {
        notify('error', `Gagal memperbarui tautan materi untuk ${updatedTp.code}.`);
        return 0;
      }
    }

    const updatedDoc: TpAtpMappingDoc = stripUndefinedForFirestore({
      ...activeDoc,
      matrixRows: updatedRows,
      version: (activeDoc.version || 1) + 1,
      history: [
        ...(activeDoc.history || []).slice(-38),
        {
          version: (activeDoc.version || 1) + 1,
          summary: `Memasukkan ${insertedCount} Sisa TP ke elemen terdekat`,
          at: now,
          by: user.fullName || 'Guru',
        },
      ],
      updatedAt: now,
    });

    const okDoc = await onSaveMapping(
      updatedDoc,
      `Memasukkan ${insertedCount} Sisa TP ke Tabel CP–TP–ATP`,
      { silent: true },
    );
    if (okDoc === false) {
      notify('error', 'Gagal menyimpan perubahan ke Tabel CP–TP–ATP. Periksa koneksi internet Anda.');
      return 0;
    }

    setRecommendations((prev) => {
      const next = { ...prev };
      items.forEach(({ entry }) => delete next[entry.tp.id]);
      return next;
    });
    setSelectedOverrides((prev) => {
      const next = { ...prev };
      items.forEach(({ entry }) => delete next[entry.tp.id]);
      return next;
    });

    return insertedCount;
  };

  const handleAnalyzeAll = async () => {
    setAnalyzing(true);
    setProgressText(`AI menganalisis ${visibleEntries.length} Sisa TP...`);
    try {
      const map = await runAnalyze(visibleEntries);
      if (map && Object.keys(map).length > 0) {
        notify(
          'success',
          `Analisis selesai untuk ${Object.keys(map).length} Sisa TP. Tinjau rekomendasi lalu klik "Masukkan Semua ke Tabel" atau masukkan satu per satu.`,
        );
      }
    } finally {
      setAnalyzing(false);
      setProgressText('');
    }
  };

  const handleAnalyzeAndInsertAll = async () => {
    setAnalyzing(true);
    setProgressText(`AI menganalisis mendalam ${visibleEntries.length} Sisa TP...`);
    try {
      const map = await runAnalyze(visibleEntries);
      if (!map) return;
      const batch = visibleEntries
        .map((entry) => {
          const rec = map[entry.tp.id];
          if (!rec) return null;
          return {
            entry,
            targetRowId: rec.targetRowId,
            reason: `Dimasukkan AI dari Sisa TP (${rec.confidence}): ${rec.reason}`,
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));

      if (batch.length === 0) {
        notify('warning', 'Belum ada rekomendasi elemen yang dapat diterapkan.');
        return;
      }

      setProgressText(`Memasukkan ${batch.length} Sisa TP ke tabel...`);
      const count = await commitAssignments(batch);
      if (count > 0) {
        notify(
          'success',
          `Berhasil menganalisis & memasukkan ${count} Sisa TP ke elemen yang paling mendekati di Tabel CP–TP–ATP.`,
        );
      }
    } finally {
      setAnalyzing(false);
      setProgressText('');
    }
  };

  const handleAnalyzeOne = async (entry: LeftoverTpEntry) => {
    setAnalyzingTpId(entry.tp.id);
    setProgressText(`Menganalisis ${entry.tp.code}...`);
    try {
      const map = await runAnalyze([entry]);
      if (map && map[entry.tp.id]) {
        const rec = map[entry.tp.id];
        const rowLabel =
          validRows.find((r) => r.id === rec.targetRowId)?.element || 'baris terdekat';
        notify('success', `${entry.tp.code} paling mendekati elemen "${rowLabel}".`);
      }
    } finally {
      setAnalyzingTpId(null);
      setProgressText('');
    }
  };

  const handleInsertOne = async (entry: LeftoverTpEntry) => {
    const rec = recommendations[entry.tp.id];
    const targetRowId =
      selectedOverrides[entry.tp.id] || rec?.targetRowId || validRows[0]?.id || '';
    if (!targetRowId) {
      notify('warning', 'Pilih baris elemen tujuan terlebih dahulu.');
      return;
    }
    const targetRow = validRows.find((r) => r.id === targetRowId);
    setApplyingTpId(entry.tp.id);
    try {
      const reason = rec
        ? `Dimasukkan AI dari Sisa TP (${rec.confidence}): ${rec.reason}`
        : `Dimasukkan manual dari Sisa TP ke elemen "${targetRow?.element || 'baris tujuan'}".`;
      const count = await commitAssignments([{ entry, targetRowId, reason }]);
      if (count > 0) {
        notify(
          'success',
          `${entry.tp.code} berhasil dimasukkan ke elemen "${targetRow?.element || 'baris tujuan'}" di Tabel CP–TP–ATP.`,
        );
      }
    } finally {
      setApplyingTpId(null);
    }
  };

  const handleInsertRecommendedBatch = async () => {
    const batch = visibleEntries
      .map((entry) => {
        const rec = recommendations[entry.tp.id];
        const targetRowId = selectedOverrides[entry.tp.id] || rec?.targetRowId;
        if (!targetRowId) return null;
        return {
          entry,
          targetRowId,
          reason: rec
            ? `Dimasukkan AI dari Sisa TP (${rec.confidence}): ${rec.reason}`
            : 'Dimasukkan dari Sisa TP ke elemen pilihan guru.',
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    if (batch.length === 0) {
      notify('info', 'Jalankan analisis AI terlebih dahulu atau pilih elemen tujuan.');
      return;
    }

    setApplyingAll(true);
    try {
      const count = await commitAssignments(batch);
      if (count > 0) {
        notify(
          'success',
          `Berhasil memasukkan ${count} Sisa TP ke Tabel CP–TP–ATP.`,
        );
      }
    } finally {
      setApplyingAll(false);
    }
  };

  const recommendedVisibleCount = visibleEntries.filter(
    (e) => Boolean(recommendations[e.tp.id] || selectedOverrides[e.tp.id]),
  ).length;

  return (
    <div className="space-y-4">
      {/* Header & Bulk Actions */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-4 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
              <span>Sisa TP</span>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                {leftoverEntries.length} TP belum masuk tabel
              </span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Daftar TP yang tidak masuk ke Tabel CP–TP–ATP karena tidak cocok dengan elemen atau belum terhubung ke baris mana pun. Gunakan analisis AI untuk memasukkannya ke elemen yang paling mendekati.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {matrixDocs.length > 1 && (
              <select
                value={activeDoc?.id || ''}
                onChange={(e) => onSelectDocId(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-100 max-w-[220px]"
                title="Pilih dokumen Tabel CP–TP–ATP"
              >
                {matrixDocs.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.subject} · Fase {d.phase} ({d.semester} {d.academicYear})
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={onOpenMatrix}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Tabel CP–TP–ATP
            </button>
          </div>
        </div>

        {activeDoc && visibleEntries.length > 0 && validRows.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `Semua (${leftoverEntries.length})` },
                  { id: 'excluded', label: `Tidak Cocok Elemen (${excludedCount})` },
                  { id: 'unlinked', label: `Belum Terhubung (${unlinkedCount})` },
                ] as const
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setFilterMode(chip.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                    filterMode === chip.id
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleAnalyzeAll()}
                disabled={analyzing || applyingAll || Boolean(analyzingTpId) || Boolean(applyingTpId)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-950 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {analyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                Analisis AI Saja
              </button>
              {recommendedVisibleCount > 0 && (
                <button
                  type="button"
                  onClick={() => void handleInsertRecommendedBatch()}
                  disabled={analyzing || applyingAll || Boolean(applyingTpId)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {applyingAll ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                  Masukkan Rekomendasi ({recommendedVisibleCount})
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleAnalyzeAndInsertAll()}
                disabled={analyzing || applyingAll || Boolean(analyzingTpId) || Boolean(applyingTpId)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {analyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                Analisis &amp; Masukkan Semua ke Elemen Terdekat
              </button>
            </div>
          </div>
        )}

        {(analyzing || analyzingTpId) && progressText && (
          <div className="flex items-center gap-2 text-xs font-medium text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-900 rounded-xl px-3 py-2">
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            <span>{progressText}</span>
          </div>
        )}
      </div>

      {usingLocalMode && !aiErrorBanner && (
        <div className="flex items-start gap-2.5 p-3 rounded-xl bg-sky-50 dark:bg-sky-950/35 border border-sky-200 dark:border-sky-900 text-xs text-sky-900 dark:text-sky-200">
          <Sparkles className="w-4 h-4 shrink-0 mt-0.5 text-sky-600 dark:text-sky-400" />
          <div className="leading-relaxed">
            <strong>Mode Lokal (Gratis) aktif:</strong> pencocokan Sisa TP ke elemen terdekat berjalan langsung di browser tanpa server berbayar atau error HTTP 405.
          </div>
        </div>
      )}

      {aiErrorBanner && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <div className="flex-1 leading-relaxed">
            <strong className="font-semibold">Pemberitahuan Layanan AI:</strong> {aiErrorBanner}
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

      {/* Empty states */}
      {!activeDoc ? (
        <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-10 text-center space-y-3">
          <Table2 className="w-8 h-8 mx-auto text-slate-400" />
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Belum ada dokumen Tabel CP–TP–ATP yang tersimpan. Isi elemen dan materi terlebih dahulu di tab <strong>Tabel CP–TP–ATP (Siap Cetak)</strong>.
          </p>
          <button
            type="button"
            onClick={onOpenMatrix}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold cursor-pointer hover:bg-indigo-700"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Buka Tabel CP–TP–ATP
          </button>
        </div>
      ) : leftoverEntries.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900 rounded-2xl p-10 text-center space-y-2">
          <CheckCircle2 className="w-9 h-9 mx-auto text-emerald-600 dark:text-emerald-400" />
          <h4 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Tidak Ada Sisa TP
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
            Seluruh TP ({tps.length} TP) sudah masuk ke dalam baris elemen pada Tabel CP–TP–ATP <strong>{activeDoc.subject}</strong>.
          </p>
          <div className="pt-2 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={onOpenMatrix}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold cursor-pointer hover:bg-indigo-700"
            >
              <Table2 className="w-3.5 h-3.5" /> Lihat Tabel CP–TP–ATP
            </button>
            <button
              type="button"
              onClick={onOpenBankTp}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Kelola Bank TP &amp; Materi
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {validRows.length === 0 && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
              Tabel CP–TP–ATP belum memiliki baris Elemen/CP yang terisi. Lengkapi minimal satu baris Elemen terlebih dahulu agar AI dapat menempatkan Sisa TP.
            </div>
          )}

          {visibleEntries.map((entry) => {
            const { tp } = entry;
            const rec = recommendations[tp.id];
            const selectedRowId =
              selectedOverrides[tp.id] || rec?.targetRowId || validRows[0]?.id || '';
            const confMeta = rec ? CONFIDENCE_STYLE[rec.confidence] : null;
            const isBusyThis = analyzingTpId === tp.id || applyingTpId === tp.id;

            return (
              <div
                key={tp.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3 shadow-sm"
              >
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-900 px-2 py-0.5 rounded-md">
                        {tp.code}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold border ${
                          entry.status === 'excluded'
                            ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900'
                            : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                        }`}
                      >
                        {entry.status === 'excluded'
                          ? 'Tidak cocok elemen di tabel'
                          : 'Belum terhubung ke baris tabel'}
                      </span>
                      {entry.materialNames.length > 0 && (
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          Materi: <strong className="text-slate-700 dark:text-slate-200">{entry.materialNames.join(', ')}</strong>
                        </span>
                      )}
                    </div>

                    <p className="text-sm text-slate-900 dark:text-slate-100 leading-relaxed">
                      {tp.description}
                    </p>

                    {tp.indicators && (
                      <p className="text-[11.5px] text-slate-500 dark:text-slate-400 leading-relaxed">
                        <strong>Indikator:</strong> {tp.indicators}
                      </p>
                    )}

                    {entry.status === 'excluded' && (
                      <div className="text-[11px] text-amber-800 dark:text-amber-300 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/60 rounded-lg px-2.5 py-1.5 space-y-0.5">
                        <div>
                          <strong>Sebelumnya ditolak di elemen:</strong>{' '}
                          {entry.rejectedInElements.join(', ')}
                        </div>
                        {entry.rejectedReasons.length > 0 && (
                          <div className="opacity-90">{entry.rejectedReasons[0]}</div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Per-TP AI Recommendation & Insert controls */}
                  {validRows.length > 0 && (
                    <div className="md:w-[300px] shrink-0 space-y-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-[10.5px] font-bold uppercase tracking-wide text-slate-500">
                          Elemen Tujuan
                        </label>
                        {confMeta && (
                          <span
                            className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold border ${confMeta.cls}`}
                          >
                            {confMeta.label}
                          </span>
                        )}
                      </div>

                      <select
                        value={selectedRowId}
                        onChange={(e) =>
                          setSelectedOverrides((prev) => ({
                            ...prev,
                            [tp.id]: e.target.value,
                          }))
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-100"
                      >
                        {validRows.map((r, rIdx) => (
                          <option key={r.id} value={r.id}>
                            Baris {rIdx + 1}: {r.element.trim() || '(Tanpa nama elemen)'}
                          </option>
                        ))}
                      </select>

                      {rec && (
                        <p className="text-[11px] leading-relaxed text-emerald-800 dark:text-emerald-300 bg-emerald-50/80 dark:bg-emerald-950/35 border border-emerald-200/80 dark:border-emerald-900/60 rounded-lg px-2 py-1.5">
                          <strong>Analisis AI:</strong> {rec.reason}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <button
                          type="button"
                          onClick={() => void handleAnalyzeOne(entry)}
                          disabled={isBusyThis || analyzing || applyingAll}
                          className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {analyzingTpId === tp.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Sparkles className="w-3 h-3" />
                          )}
                          Analisis AI
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleInsertOne(entry)}
                          disabled={isBusyThis || analyzing || applyingAll || !selectedRowId}
                          className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {applyingTpId === tp.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <ArrowRight className="w-3 h-3" />
                          )}
                          Masukkan
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
