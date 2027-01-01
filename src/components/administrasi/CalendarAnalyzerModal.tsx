import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  FileSpreadsheet,
  FileText,
  GitCompare,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { formatSaveErrorMessage, getAuthBearerHeaders } from '../../lib/firebase';
import {
  createSafeId,
  formatDateIndo,
  type CalendarAnalysisRecord,
  type CalendarAnalysisStatus,
  type CalendarCalculationConfig,
  type CalendarConflictItem,
  type CalendarDetailCategory,
  type CalendarExtractedEvent,
  type CalendarImpactLevel,
  type CalendarSemesterSpan,
  type SchoolCalendar,
  type Semester,
  type UserProfile,
} from '../../types/edulog';
import { INDO_DAYS, resolveSchoolId } from '../../utils/adminCalc';
import {
  ANALYSIS_STATUS_META,
  DEFAULT_CALC_CONFIG,
  DETAIL_CATEGORY_META,
  diffCalendarVersions,
  runDeterministicCalendarCalculation,
} from '../../utils/calendarAnalyzerEngine';
import {
  fileToBase64,
  formatFileSize,
  loadFileFromIndexedDb,
  saveFileToIndexedDb,
  uploadCalendarFileToCloud,
  validateCalendarFile,
} from '../../utils/calendarFileDb';

type WizardStep = 'upload' | 'analyze' | 'verify' | 'params' | 'approve';

interface CalendarAnalyzerModalProps {
  open: boolean;
  onClose: () => void;
  user: UserProfile;
  mode: 'cloud' | 'demo';
  initialAnalysis?: CalendarAnalysisRecord | null;
  existingCalendars: SchoolCalendar[];
  onSaveAnalysis: (record: CalendarAnalysisRecord) => Promise<boolean | void | { ok: boolean; error?: string }>;
  onApproveAnalysis: (
    record: CalendarAnalysisRecord,
    targetSemester: Semester,
    startDate: string,
    endDate: string,
    previousCalendar: SchoolCalendar | null,
  ) => Promise<boolean | void | { ok: boolean; error?: string }>;
  notify: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
}

const PRE_APPROVAL_WARNING =
  'Kalender Pendidikan belum disahkan oleh Admin. Data ini masih berupa hasil analisis dan belum dapat digunakan sebagai acuan resmi sekolah.';

export function CalendarAnalyzerModal({
  open,
  onClose,
  user,
  mode,
  initialAnalysis,
  existingCalendars,
  onSaveAnalysis,
  onApproveAnalysis,
  notify,
}: CalendarAnalyzerModalProps) {
  const schoolId = resolveSchoolId(user);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<WizardStep>('upload');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [previewPage, setPreviewPage] = useState<number>(1);
  const [storageNotice, setStorageNotice] = useState<string>('');

  const [record, setRecord] = useState<CalendarAnalysisRecord | null>(null);
  const [academicYearHint, setAcademicYearHint] = useState('2026/2027');
  const [semesterHint, setSemesterHint] = useState<'Ganjil' | 'Genap' | 'Tahunan'>('Ganjil');

  const [isProcessing, setIsProcessing] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [processError, setProcessError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [savingAction, setSavingAction] = useState<
    'analyzed' | 'awaiting_approval' | 'rejected' | 'approve' | null
  >(null);
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');

  const [targetSemester, setTargetSemester] = useState<Semester>('Ganjil');
  const [semStart, setSemStart] = useState('2026-07-13');
  const [semEnd, setSemEnd] = useState('2026-12-18');
  const [revisionNote, setRevisionNote] = useState('');

  // Initialize from initialAnalysis when opened
  useEffect(() => {
    if (!open) return;
    setProcessError('');
    setActionError('');
    setActionSuccess('');
    setSavingAction(null);
    setStorageNotice('');
    setSelectedFile(null);
    setPreviewPage(1);

    if (initialAnalysis) {
      setRecord(initialAnalysis);
      setAcademicYearHint(initialAnalysis.academicYear || '2026/2027');
      setSemesterHint(initialAnalysis.semesterScope || 'Ganjil');
      const firstSpan = initialAnalysis.semesterSpans?.[0];
      setTargetSemester(
        firstSpan?.semester || (initialAnalysis.semesterScope === 'Genap' ? 'Genap' : 'Ganjil'),
      );
      setSemStart(firstSpan?.startDate || initialAnalysis.schoolYearStart || '2026-07-13');
      setSemEnd(firstSpan?.endDate || initialAnalysis.schoolYearEnd || '2026-12-18');
      setRevisionNote(initialAnalysis.revisionNote || initialAnalysis.rejectionNote || '');
      setStep(
        initialAnalysis.extractedEvents.length > 0 ? 'verify' : 'analyze',
      );

      // Try loading document preview from cloud URL or IndexedDB
      if (initialAnalysis.downloadUrl) {
        setPreviewUrl(initialAnalysis.downloadUrl);
      } else if (initialAnalysis.localFileId) {
        loadFileFromIndexedDb(initialAnalysis.localFileId)
          .then((stored) => {
            if (stored?.blob) {
              setPreviewUrl(URL.createObjectURL(stored.blob));
            } else {
              setPreviewUrl('');
            }
          })
          .catch(() => setPreviewUrl(''));
      } else {
        setPreviewUrl('');
      }
    } else {
      setRecord(null);
      setPreviewUrl('');
      setRevisionNote('');
      setStep('upload');
    }
  }, [open, initialAnalysis]);

  // Revoke object URLs on unmount/change
  useEffect(() => {
    return () => {
      if (previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  // Previous official published calendar for diffing
  const previousOfficialCalendar = useMemo(() => {
    const targetAy = record?.academicYear || academicYearHint;
    return (
      existingCalendars
        .filter(
          (c) =>
            c.schoolId === schoolId &&
            c.status === 'published' &&
            c.academicYear === targetAy &&
            c.semester === targetSemester,
        )
        .sort((a, b) => b.version - a.version)[0] || null
    );
  }, [existingCalendars, schoolId, record?.academicYear, academicYearHint, targetSemester]);

  const activeEvents = useMemo(
    () =>
      (record?.extractedEvents || []).filter(
        (ev) => ev.semester === 'Tahunan' || ev.semester === targetSemester,
      ),
    [record?.extractedEvents, targetSemester],
  );

  const calcResult = useMemo(
    () =>
      runDeterministicCalendarCalculation(
        semStart,
        semEnd,
        activeEvents,
        record?.calcConfig || DEFAULT_CALC_CONFIG,
      ),
    [semStart, semEnd, activeEvents, record?.calcConfig],
  );

  const versionDiff = useMemo(
    () =>
      diffCalendarVersions(
        previousOfficialCalendar,
        semStart,
        semEnd,
        activeEvents,
        record?.calcConfig || DEFAULT_CALC_CONFIG,
      ),
    [previousOfficialCalendar, semStart, semEnd, activeEvents, record?.calcConfig],
  );

  if (!open) return null;

  const handleFileChosen = async (file: File) => {
    const check = validateCalendarFile(file);
    if (!check.ok) {
      notify('error', check.error || 'Format atau ukuran file tidak valid.');
      setProcessError(check.error || 'Format file tidak valid.');
      return;
    }

    setProcessError('');
    setStorageNotice('');
    setSelectedFile(file);

    if (previewUrl.startsWith('blob:')) URL.revokeObjectURL(previewUrl);
    if (check.ext === 'pdf' || check.ext === 'jpg' || check.ext === 'jpeg' || check.ext === 'png') {
      setPreviewUrl(URL.createObjectURL(file));
    } else {
      setPreviewUrl('');
    }

    const analysisId = createSafeId('cana');
    const now = new Date().toISOString();
    let storageMode: 'firebase_storage' | 'indexeddb' = 'indexeddb';
    let storagePath: string | undefined;
    let downloadUrl: string | undefined;
    let localFileId: string | undefined;

    const storageEnabled = import.meta.env.VITE_ENABLE_FIREBASE_STORAGE === 'true';
    if (mode === 'cloud' && storageEnabled) {
      try {
        const uploaded = await uploadCalendarFileToCloud({ schoolId, analysisId, file });
        storageMode = 'firebase_storage';
        storagePath = uploaded.storagePath;
        downloadUrl = uploaded.downloadUrl;
        setStorageNotice('Dokumen asli tersimpan di Firebase Storage.');
      } catch (err) {
        console.warn('Firebase Storage upload unavailable, falling back to IndexedDB:', err);
        localFileId = analysisId;
        await saveFileToIndexedDb(analysisId, file);
        storageMode = 'indexeddb';
        setStorageNotice(
          'File sumber disimpan di browser ini (IndexedDB). Seluruh hasil analisis AI kalender tetap tersimpan di Cloud Firestore.',
        );
      }
    } else if (mode === 'cloud') {
      localFileId = analysisId;
      await saveFileToIndexedDb(analysisId, file);
      storageMode = 'indexeddb';
      setStorageNotice(
        'File sumber disimpan di browser ini (mode gratis tanpa Firebase Storage). Seluruh hasil analisis AI kalender tetap tersimpan di Cloud Firestore dan sinkron di semua perangkat.',
      );
    } else {
      localFileId = analysisId;
      await saveFileToIndexedDb(analysisId, file);
      storageMode = 'indexeddb';
      setStorageNotice(
        'Mode demo/offline: file asli disimpan di IndexedDB browser ini (tidak disimpan di localStorage dan bukan penyimpanan cloud).',
      );
    }

    const nextRecord: CalendarAnalysisRecord = {
      id: analysisId,
      schoolId,
      schoolName: user.schoolName,
      fileName: file.name,
      fileSize: file.size,
      mimeType: file.type || 'application/octet-stream',
      fileExt: check.ext,
      storageMode,
      storagePath,
      downloadUrl,
      localFileId,
      uploadedByUid: user.uid,
      uploadedByName: user.fullName,
      uploadedAt: now,
      academicYear: academicYearHint.trim() || '2026/2027',
      semesterScope: semesterHint,
      semesterSpans: [
        {
          semester: semesterHint === 'Genap' ? 'Genap' : 'Ganjil',
          startDate: semStart,
          endDate: semEnd,
        },
      ],
      extractedEvents: [],
      conflicts: [],
      warnings: [],
      calcConfig: { ...DEFAULT_CALC_CONFIG },
      analysisStatus: 'not_uploaded',
      version: previousOfficialCalendar ? previousOfficialCalendar.version + 1 : 1,
      previousCalendarId: previousOfficialCalendar?.id,
      createdAt: now,
      updatedAt: now,
    };

    setRecord(nextRecord);
    setStep('analyze');
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handleFileChosen(file);
  };

  const runAiAnalysis = async () => {
    if (!record) return;
    setIsProcessing(true);
    setElapsedSeconds(0);
    setProcessError('');
    setRecord((prev) => (prev ? { ...prev, analysisStatus: 'processing' } : prev));

    try {
      let blob: Blob | null = selectedFile;
      if (!blob && record.localFileId) {
        const stored = await loadFileFromIndexedDb(record.localFileId);
        blob = stored?.blob || null;
      }
      if (!blob && record.downloadUrl) {
        const resp = await fetch(record.downloadUrl);
        if (resp.ok) blob = await resp.blob();
      }
      if (!blob) {
        throw new Error(
          'File sumber tidak ditemukan di perangkat ini. Silakan unggah ulang dokumen Kalender Pendidikan.',
        );
      }

      const fileBase64 = await fileToBase64(blob);
      const authHeaders = await getAuthBearerHeaders();
      const startRes = await fetch('/api/calendar/analyze/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          fileName: record.fileName,
          mimeType: record.mimeType,
          base64Data: fileBase64,
          academicYearHint,
          semesterHint,
        }),
      });

      const startPayload = await startRes.json().catch(() => null);
      if (!startRes.ok) {
        if (startRes.status === 405) {
          throw new Error(
            'Endpoint backend AI (/api/calendar/analyze) tidak tersedia pada hosting statis ini (HTTP 405 Method Not Allowed). Pastikan Anda membuka EduLog Pro dari URL aplikasi AI Studio / server Node.js (bukan GitHub Pages statis), atau publikasikan ulang aplikasi jika membuka tautan Shared App. Anda tetap dapat melanjutkan secara manual atau memakai tombol "Impor Excel/CSV".',
          );
        }
        const serverMsg =
          startPayload?.error ||
          startPayload?.message ||
          `Server mengembalikan status HTTP ${startRes.status}.`;
        throw new Error(serverMsg);
      }

      const jobId = typeof startPayload?.jobId === 'string' ? startPayload.jobId : '';
      let payload: Record<string, unknown> | null = null;

      if (jobId) {
        const maxWaitMs = 180000; // 3 minutes ceiling
        const startedAt = Date.now();
        while (Date.now() - startedAt < maxWaitMs) {
          await new Promise((r) => window.setTimeout(r, 2000));
          setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000));

          const pollAuthHeaders = await getAuthBearerHeaders();
          const pollRes = await fetch(`/api/calendar/analyze/status/${encodeURIComponent(jobId)}`, {
            headers: pollAuthHeaders,
          });
          const pollData = await pollRes.json().catch(() => null);
          if (!pollRes.ok) {
            throw new Error(
              pollData?.error ||
                `Gagal memeriksa status analisis (HTTP ${pollRes.status}).`,
            );
          }
          if (pollData?.status === 'done' && pollData.result) {
            payload = pollData.result as Record<string, unknown>;
            break;
          }
          if (pollData?.status === 'error') {
            throw new Error(
              pollData?.error || 'Analisis dokumen gagal pada server AI.',
            );
          }
        }
        if (!payload) {
          throw new Error(
            'Waktu tunggu analisis melebihi 3 menit. Coba unggah dokumen yang lebih ringkas (misalnya per semester atau gambar resolusi sedang) atau lanjutkan input manual.',
          );
        }
      } else {
        payload = (
          startPayload?.result && typeof startPayload.result === 'object'
            ? startPayload.result
            : startPayload
        ) as Record<string, unknown>;
      }

      const extractedEvents: CalendarExtractedEvent[] = Array.isArray(payload?.events)
        ? payload.events.map((ev: Record<string, unknown>, idx: number) => {
            const cat = (ev.category as CalendarDetailCategory) || 'kegiatan_lainnya';
            const meta = DETAIL_CATEGORY_META[cat] || DETAIL_CATEGORY_META.kegiatan_lainnya;
            return {
              id: createSafeId(`aev_${idx}`),
              name: String(ev.name || ev.title || `Agenda ${idx + 1}`).slice(0, 140),
              startDate: typeof ev.startDate === 'string' ? ev.startDate : '',
              endDate: typeof ev.endDate === 'string' ? ev.endDate : '',
              category: meta ? cat : 'kegiatan_lainnya',
              description: typeof ev.description === 'string' ? ev.description : '',
              semester:
                ev.semester === 'Ganjil' || ev.semester === 'Genap' || ev.semester === 'Tahunan'
                  ? ev.semester
                  : semesterHint,
              sourcePage: Number(ev.sourcePage) || 0,
              sourceQuote: typeof ev.sourceQuote === 'string' ? ev.sourceQuote : undefined,
              confidence: typeof ev.confidence === 'number' ? ev.confidence : 0.7,
              impactLevel:
                ev.impactLevel === 'none' || ev.impactLevel === 'partial' || ev.impactLevel === 'full'
                  ? ev.impactLevel
                  : meta.defaultImpact,
              partialJpRatio:
                typeof ev.partialJpRatio === 'number' ? ev.partialJpRatio : undefined,
              verificationStatus:
                ev.verificationStatus === 'ok' ||
                ev.verificationStatus === 'needs_verification' ||
                ev.verificationStatus === 'conflict'
                  ? ev.verificationStatus
                  : !ev.startDate
                    ? 'needs_verification'
                    : 'ok',
            };
          })
        : [];

      const conflicts: CalendarConflictItem[] = Array.isArray(payload?.conflicts)
        ? payload.conflicts.map((c: Record<string, unknown>, idx: number) => ({
            id: createSafeId(`cnf_${idx}`),
            message: String(c.message || 'Konflik tanggal ditemukan.'),
            eventIds: Array.isArray(c.eventIds) ? (c.eventIds as string[]) : [],
            sourcePage: Number(c.sourcePage) || undefined,
          }))
        : [];

      const rawSpans = Array.isArray(payload?.semesters)
        ? payload.semesters
        : Array.isArray(payload?.semesterSpans)
          ? payload.semesterSpans
          : [];
      const spans: CalendarSemesterSpan[] = rawSpans
        .filter(
          (s: Record<string, unknown>) =>
            (s.semester === 'Ganjil' || s.semester === 'Genap') &&
            typeof s.startDate === 'string' &&
            typeof s.endDate === 'string' &&
            s.startDate &&
            s.endDate,
        )
        .map((s: Record<string, unknown>) => ({
          semester: s.semester as Semester,
          startDate: s.startDate as string,
          endDate: s.endDate as string,
        }));

      const hasVerificationFlag =
        conflicts.length > 0 ||
        extractedEvents.some(
          (e) =>
            e.verificationStatus === 'needs_verification' ||
            e.verificationStatus === 'conflict' ||
            !e.startDate,
        );

      const nextStatus: CalendarAnalysisStatus = hasVerificationFlag
        ? 'needs_verification'
        : 'analyzed';

      const updated: CalendarAnalysisRecord = {
        ...record,
        issuerName: typeof payload?.issuerName === 'string' ? payload.issuerName : record.issuerName,
        region: typeof payload?.region === 'string' ? payload.region : record.region,
        academicYear:
          typeof payload?.academicYear === 'string' && payload.academicYear.trim()
            ? payload.academicYear.trim()
            : record.academicYear,
        schoolYearStart:
          typeof payload?.schoolYearStart === 'string' ? payload.schoolYearStart : undefined,
        schoolYearEnd:
          typeof payload?.schoolYearEnd === 'string' ? payload.schoolYearEnd : undefined,
        semesterSpans: spans.length > 0 ? spans : record.semesterSpans,
        extractedEvents,
        conflicts,
        warnings: Array.isArray(payload?.warnings)
          ? payload.warnings.map((w: unknown) => String(w))
          : [],
        rawAiSummary: typeof payload?.summary === 'string' ? payload.summary : undefined,
        pageCount: Number(payload?.pageCount) || undefined,
        analysisStatus: nextStatus,
        updatedAt: new Date().toISOString(),
      };

      setRecord(updated);
      if (spans.length > 0) {
        const chosen = spans.find((s) => s.semester === targetSemester) || spans[0];
        setTargetSemester(chosen.semester);
        setSemStart(chosen.startDate);
        setSemEnd(chosen.endDate);
      }
      const saveRes = await onSaveAnalysis(updated);
      const saveOk = typeof saveRes === 'object' && saveRes !== null ? saveRes.ok : saveRes !== false;
      if (!saveOk) {
        const msg =
          (typeof saveRes === 'object' && saveRes?.error) ||
          'Hasil ekstraksi AI berhasil dibaca, tetapi belum tersimpan ke database. Periksa hak akses Admin sekolah atau koneksi internet lalu coba simpan ulang di tahap 5.';
        setProcessError(msg);
        setActionError(msg);
      } else {
        notify(
          'success',
          `Analisis AI selesai: ${extractedEvents.length} agenda diekstrak (${hasVerificationFlag ? 'perlu verifikasi' : 'siap ditinjau'}).`,
        );
      }
      setStep('verify');
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal menghubungi layanan AI Calendar Analyzer.';
      setProcessError(msg);
      setRecord((prev) =>
        prev ? { ...prev, analysisStatus: 'needs_verification', updatedAt: new Date().toISOString() } : prev,
      );
      notify('error', msg);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleStartManualEntry = () => {
    if (!record) return;
    setProcessError('');
    setRecord({
      ...record,
      analysisStatus: 'needs_verification',
      updatedAt: new Date().toISOString(),
    });
    setStep('verify');
  };

  const updateEventField = (
    eventId: string,
    patch: Partial<CalendarExtractedEvent>,
  ) => {
    setRecord((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        extractedEvents: prev.extractedEvents.map((ev) =>
          ev.id === eventId ? { ...ev, ...patch } : ev,
        ),
        updatedAt: new Date().toISOString(),
      };
    });
  };

  const addManualEvent = () => {
    const newEv: CalendarExtractedEvent = {
      id: createSafeId('mev'),
      name: '',
      startDate: semStart,
      endDate: semStart,
      category: 'libur_nasional',
      semester: targetSemester,
      sourcePage: 0,
      confidence: 1,
      impactLevel: 'full',
      verificationStatus: 'ok',
    };
    setRecord((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        extractedEvents: [newEv, ...prev.extractedEvents],
        updatedAt: new Date().toISOString(),
      };
    });
  };

  const removeEvent = (eventId: string) => {
    setRecord((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        extractedEvents: prev.extractedEvents.filter((e) => e.id !== eventId),
        updatedAt: new Date().toISOString(),
      };
    });
  };

  const updateCalcConfig = (patch: Partial<CalendarCalculationConfig>) => {
    setRecord((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        calcConfig: { ...prev.calcConfig, ...patch },
        updatedAt: new Date().toISOString(),
      };
    });
  };

  const persistWithStatus = async (status: CalendarAnalysisStatus, note?: string) => {
    if (!record || isSaving) return;
    const trimmedNote = (note ?? revisionNote).slice(0, 1000);
    setActionError('');
    setActionSuccess('');
    setIsSaving(true);
    setSavingAction(
      status === 'awaiting_approval' || status === 'rejected' ? status : 'analyzed',
    );
    try {
      const updated: CalendarAnalysisRecord = {
        ...record,
        semesterSpans: [
          ...record.semesterSpans.filter((s) => s.semester !== targetSemester),
          { semester: targetSemester, startDate: semStart, endDate: semEnd },
        ],
        analysisStatus: status,
        revisionNote: trimmedNote,
        rejectionNote: status === 'rejected' ? trimmedNote : record.rejectionNote,
        reviewedByUid: user.uid,
        reviewedByName: (user.fullName || 'Admin').slice(0, 120),
        reviewedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      const saveRes = await onSaveAnalysis(updated);
      const saveOk = typeof saveRes === 'object' && saveRes !== null ? saveRes.ok : saveRes !== false;
      if (!saveOk) {
        setActionError(
          (typeof saveRes === 'object' && saveRes?.error) ||
            (user.role !== 'admin'
              ? 'Hanya Admin sekolah yang dapat menyimpan atau mengubah status analisis kalender.'
              : 'Gagal menyimpan ke database. Pastikan akun Anda memiliki akses Admin sekolah yang terverifikasi, lalu coba ulang.'),
        );
        return;
      }
      setRecord(updated);
      const successMsg = `Status analisis diperbarui: ${ANALYSIS_STATUS_META[status].label}.`;
      setActionSuccess(successMsg);
      notify('success', successMsg);
    } catch (err) {
      const msg = formatSaveErrorMessage(
        err,
        'Gagal menyimpan perubahan status analisis kalender. Silakan coba ulang.',
      );
      setActionError(msg);
      notify('error', msg);
    } finally {
      setIsSaving(false);
      setSavingAction(null);
    }
  };

  const handleApproveAndPublish = async () => {
    if (!record || isSaving) return;
    setActionError('');
    setActionSuccess('');
    const ymdRegex = /^\d{4}-\d{2}-\d{2}$/;
    if (!ymdRegex.test(semStart) || !ymdRegex.test(semEnd) || semEnd < semStart) {
      const msg = 'Tanggal mulai dan akhir semester harus valid serta tanggal akhir tidak boleh sebelum tanggal mulai.';
      setActionError(msg);
      notify('warning', msg);
      return;
    }
    const invalidDates = activeEvents.filter((e) => !ymdRegex.test(e.startDate) || !e.name.trim());
    if (invalidDates.length > 0) {
      const msg = `Masih ada ${invalidDates.length} agenda tanpa nama atau tanggal valid (YYYY-MM-DD). Lengkapi atau hapus sebelum pengesahan.`;
      setActionError(msg);
      notify('warning', msg);
      setStep('verify');
      return;
    }

    setIsSaving(true);
    setSavingAction('approve');
    try {
      const now = new Date().toISOString();
      const approvedRecord: CalendarAnalysisRecord = {
        ...record,
        semesterSpans: [
          ...record.semesterSpans.filter((s) => s.semester !== targetSemester),
          { semester: targetSemester, startDate: semStart, endDate: semEnd },
        ],
        analysisStatus: 'approved',
        reviewedByUid: user.uid,
        reviewedByName: (user.fullName || 'Admin').slice(0, 120),
        reviewedAt: now,
        approvedByUid: user.uid,
        approvedByName: (user.fullName || 'Admin').slice(0, 120),
        approvedAt: now,
        revisionNote: revisionNote.trim().slice(0, 1000),
        updatedAt: now,
      };
      const approveRes = await onApproveAnalysis(
        approvedRecord,
        targetSemester,
        semStart,
        semEnd,
        previousOfficialCalendar,
      );
      const approveOk =
        typeof approveRes === 'object' && approveRes !== null ? approveRes.ok : approveRes !== false;
      if (!approveOk) {
        setActionError(
          (typeof approveRes === 'object' && approveRes?.error) ||
            (user.role !== 'admin'
              ? 'Hanya Admin sekolah yang dapat mengesahkan dan menerbitkan kalender resmi.'
              : 'Gagal mengesahkan kalender resmi ke database. Pastikan akun Anda memiliki akses Admin sekolah yang terverifikasi, lalu coba ulang.'),
        );
        return;
      }
      onClose();
    } catch (err) {
      const msg = formatSaveErrorMessage(
        err,
        'Gagal mengesahkan dan menerbitkan kalender resmi. Silakan coba ulang.',
      );
      setActionError(msg);
      notify('error', msg);
    } finally {
      setIsSaving(false);
      setSavingAction(null);
    }
  };

  const steps: Array<{ id: WizardStep; label: string }> = [
    { id: 'upload', label: '1. Unggah' },
    { id: 'analyze', label: '2. Analisis AI' },
    { id: 'verify', label: '3. Verifikasi' },
    { id: 'params', label: '4. Parameter JP' },
    { id: 'approve', label: '5. Diff & Sah' },
  ];

  const canNavigateTo = (id: WizardStep) => {
    if (id === 'upload') return true;
    return Boolean(record);
  };

  const pdfPreviewSrc =
    previewUrl && record?.fileExt === 'pdf'
      ? `${previewUrl}#page=${Math.max(1, previewPage)}`
      : previewUrl;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/60 backdrop-blur-[2px]">
      <div className="w-full max-w-6xl max-h-[94vh] flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                AI Calendar Analyzer — Kalender Pendidikan Resmi
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                AI hanya mengekstrak tanggal &amp; kegiatan. Perhitungan hari, minggu &amp; JP dilakukan secara deterministik.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {record && (
              <span
                className={`hidden sm:inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full ${ANALYSIS_STATUS_META[record.analysisStatus].badgeClass}`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${ANALYSIS_STATUS_META[record.analysisStatus].dotClass}`} />
                {ANALYSIS_STATUS_META[record.analysisStatus].label}
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Tutup"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Stepper */}
        <div className="px-5 py-2.5 bg-slate-50 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 flex gap-1.5 overflow-x-auto">
          {steps.map((s) => {
            const active = step === s.id;
            const enabled = canNavigateTo(s.id);
            return (
              <button
                key={s.id}
                type="button"
                disabled={!enabled}
                onClick={() => setStep(s.id)}
                className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-indigo-600 text-white'
                    : enabled
                      ? 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer'
                      : 'text-slate-400 cursor-not-allowed'
                }`}
              >
                {s.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* STEP 1: UPLOAD */}
          {step === 'upload' && (
            <div className="max-w-2xl mx-auto space-y-5 py-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Tahun Pelajaran (Acuan)</label>
                  <input
                    value={academicYearHint}
                    onChange={(e) => setAcademicYearHint(e.target.value)}
                    placeholder="2026/2027"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Cakupan Semester</label>
                  <select
                    value={semesterHint}
                    onChange={(e) =>
                      setSemesterHint(e.target.value as 'Ganjil' | 'Genap' | 'Tahunan')
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  >
                    <option value="Ganjil">Semester Ganjil</option>
                    <option value="Genap">Semester Genap</option>
                    <option value="Tahunan">Tahunan (Ganjil + Genap)</option>
                  </select>
                </div>
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-2xl p-10 text-center space-y-3 cursor-pointer transition-colors ${
                  dragActive
                    ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30'
                    : 'border-slate-300 dark:border-slate-700 hover:border-indigo-400 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                }`}
              >
                <Upload className="w-10 h-10 mx-auto text-indigo-600 dark:text-indigo-400" />
                <div className="space-y-1">
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    Seret &amp; lepas dokumen Kalender Pendidikan ke sini
                  </div>
                  <p className="text-xs text-slate-500">
                    atau klik untuk memilih file dari perangkat Anda
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-1.5 text-[10px] font-mono text-slate-500">
                  {['PDF (digital/scan)', 'DOCX', 'XLSX', 'XLS', 'CSV', 'JPG', 'PNG'].map((f) => (
                    <span
                      key={f}
                      className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                    >
                      {f}
                    </span>
                  ))}
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                    Maks. 10 MB
                  </span>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.docx,.xlsx,.xls,.csv,.jpg,.jpeg,.png"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) void handleFileChosen(file);
                  }}
                />
              </div>

              {processError && (
                <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{processError}</span>
                </div>
              )}

              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3.5 text-[11px] text-slate-600 dark:text-slate-300 space-y-1">
                <div className="font-bold">Kebijakan Penyimpanan &amp; Keamanan:</div>
                <ul className="list-disc pl-4 space-y-0.5">
                  <li>
                    Mode Cloud (gratis): file sumber disimpan di <strong>IndexedDB</strong> browser, sementara hasil analisis kalender otomatis tersimpan di <strong>Cloud Firestore</strong>.
                  </li>
                  <li>
                    Mode Demo/Offline: file disimpan di <strong>IndexedDB</strong> browser (tidak pernah dimasukkan ke <code>localStorage</code>).
                  </li>
                  <li>Kunci API AI hanya berada di sisi server (<code>/api/calendar/analyze</code>), tidak pernah diekspos ke browser.</li>
                </ul>
              </div>
            </div>
          )}

          {/* STEP 2: ANALYZE */}
          {step === 'analyze' && record && (
            <div className="max-w-2xl mx-auto space-y-4 py-2">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-2 text-xs">
                <div className="flex items-start gap-3">
                  {record.fileExt === 'xlsx' || record.fileExt === 'xls' || record.fileExt === 'csv' ? (
                    <FileSpreadsheet className="w-8 h-8 text-emerald-600 shrink-0" />
                  ) : (
                    <FileText className="w-8 h-8 text-indigo-600 shrink-0" />
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="font-bold text-slate-900 dark:text-white truncate">
                      {record.fileName}
                    </div>
                    <div className="text-slate-500 flex flex-wrap gap-x-2 gap-y-0.5">
                      <span>{formatFileSize(record.fileSize)}</span>
                      <span>·</span>
                      <span className="uppercase">{record.fileExt}</span>
                      <span>·</span>
                      <span>Diunggah oleh {record.uploadedByName}</span>
                      <span>·</span>
                      <span>{formatDateIndo(record.uploadedAt.slice(0, 10))}</span>
                    </div>
                    <div className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                      Penyimpanan: {record.storageMode === 'firebase_storage' ? 'Firebase Storage (Cloud)' : 'IndexedDB (Lokal browser)'}
                    </div>
                  </div>
                </div>
                {storageNotice && (
                  <div className="text-[11px] text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-xl px-3 py-2">
                    {storageNotice}
                  </div>
                )}
              </div>

              {processError && (
                <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-4 text-xs text-rose-800 dark:text-rose-200 space-y-2">
                  <div className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    Analisis AI gagal atau tidak tersedia
                  </div>
                  <p>{processError}</p>
                  <p className="text-[11px] opacity-80">
                    Anda dapat mencoba ulang, mengunggah dokumen lain, atau melanjutkan secara manual untuk mengisi daftar agenda sambil tetap memanfaatkan mesin perhitungan deterministik.
                  </p>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => void runAiAnalysis()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
                >
                  {isProcessing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Membaca &amp; Menganalisis Dokumen...
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      Mulai Analisis Dokumen (AI)
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={handleStartManualEntry}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer"
                >
                  Isi / Verifikasi Manual
                </button>
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => setStep('upload')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Ganti File
                </button>
              </div>
              {isProcessing && (
                <p className="text-center text-[11px] text-slate-500 tabular-nums">
                  Mohon tunggu ({elapsedSeconds} dtk) — analisis berjalan di latar belakang server sehingga tidak terkena batas timeout HTTP 504.
                </p>
              )}
            </div>
          )}

          {/* STEP 3: PREVIEW & VERIFY */}
          {step === 'verify' && record && (
            <div className="space-y-4">
              <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-2.5 text-xs text-amber-900 dark:text-amber-200 font-semibold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                {PRE_APPROVAL_WARNING}
              </div>

              {(record.warnings.length > 0 || record.conflicts.length > 0) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  {record.warnings.length > 0 && (
                    <div className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50/60 dark:bg-amber-950/30 p-3 space-y-1">
                      <div className="font-bold text-amber-800 dark:text-amber-300">
                        Peringatan Pembacaan ({record.warnings.length})
                      </div>
                      <ul className="list-disc pl-4 space-y-0.5 text-amber-900 dark:text-amber-200">
                        {record.warnings.map((w, i) => (
                          <li key={i}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {record.conflicts.length > 0 && (
                    <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50/60 dark:bg-rose-950/30 p-3 space-y-1">
                      <div className="font-bold text-rose-800 dark:text-rose-300">
                        Konflik Tanggal Ditemukan ({record.conflicts.length})
                      </div>
                      <ul className="list-disc pl-4 space-y-0.5 text-rose-900 dark:text-rose-200">
                        {record.conflicts.map((c) => (
                          <li key={c.id}>
                            {c.message}
                            {c.sourcePage ? ` (hlm. ${c.sourcePage})` : ''}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                {/* Left: Source Document Preview */}
                <div className="lg:col-span-5 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col bg-slate-50 dark:bg-slate-950/50 min-h-[380px]">
                  <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold truncate">{record.fileName}</span>
                    {record.fileExt === 'pdf' && (
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="text-[10px] text-slate-400">Hlm.</span>
                        <input
                          type="number"
                          min={1}
                          value={previewPage}
                          onChange={(e) => setPreviewPage(Math.max(1, Number(e.target.value) || 1))}
                          className="w-12 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 font-mono text-[11px] bg-white dark:bg-slate-800"
                        />
                      </div>
                    )}
                  </div>
                  <div className="flex-1 flex items-center justify-center p-2">
                    {record.fileExt === 'pdf' && pdfPreviewSrc ? (
                      <iframe
                        key={pdfPreviewSrc}
                        src={pdfPreviewSrc}
                        title="Pratinjau Dokumen Kalender PDF"
                        className="w-full h-[460px] rounded-lg border-0 bg-white"
                      />
                    ) : (record.fileExt === 'jpg' || record.fileExt === 'jpeg' || record.fileExt === 'png') && previewUrl ? (
                      <img
                        src={previewUrl}
                        alt={record.fileName}
                        className="max-h-[460px] w-auto object-contain rounded-lg"
                      />
                    ) : (
                      <div className="p-6 text-center text-xs text-slate-500 space-y-2">
                        <FileSpreadsheet className="w-10 h-10 mx-auto text-slate-400" />
                        <div className="font-semibold text-slate-700 dark:text-slate-200">
                          Pratinjau visual tidak tersedia untuk format .{record.fileExt}
                        </div>
                        <p>
                          Ukuran: {formatFileSize(record.fileSize)} · Tersimpan di{' '}
                          {record.storageMode === 'firebase_storage' ? 'Firebase Storage' : 'IndexedDB lokal'}.
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Right: Metadata + Editable Events */}
                <div className="lg:col-span-7 space-y-4">
                  <div className="border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3 text-xs">
                    <div className="font-bold text-slate-900 dark:text-white">
                      Identitas Dokumen &amp; Rentang Semester Target
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                          Instansi Penerbit
                        </label>
                        <input
                          value={record.issuerName || ''}
                          onChange={(e) =>
                            setRecord({ ...record, issuerName: e.target.value })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                          Wilayah / Daerah
                        </label>
                        <input
                          value={record.region || ''}
                          onChange={(e) =>
                            setRecord({ ...record, region: e.target.value })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                          Tahun Pelajaran
                        </label>
                        <input
                          value={record.academicYear}
                          onChange={(e) =>
                            setRecord({ ...record, academicYear: e.target.value })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                          Semester yang Disahkan
                        </label>
                        <select
                          value={targetSemester}
                          onChange={(e) => {
                            const sem = e.target.value as Semester;
                            setTargetSemester(sem);
                            const span = record.semesterSpans.find((s) => s.semester === sem);
                            if (span) {
                              setSemStart(span.startDate);
                              setSemEnd(span.endDate);
                            }
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-semibold"
                        >
                          <option value="Ganjil">Ganjil</option>
                          <option value="Genap">Genap</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                          Awal Semester
                        </label>
                        <input
                          type="date"
                          value={semStart}
                          onChange={(e) => setSemStart(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                          Akhir Semester
                        </label>
                        <input
                          type="date"
                          value={semEnd}
                          onChange={(e) => setSemEnd(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Extracted Events List */}
                  <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                    <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold">
                        Daftar Agenda Hasil Ekstraksi ({record.extractedEvents.length})
                      </span>
                      <button
                        type="button"
                        onClick={addManualEvent}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        Tambah Agenda
                      </button>
                    </div>
                    <div className="max-h-[340px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                      {record.extractedEvents.length === 0 ? (
                        <div className="p-6 text-center text-xs text-slate-500">
                          Belum ada agenda. Klik &quot;Tambah Agenda&quot; untuk menambahkan manual.
                        </div>
                      ) : (
                        record.extractedEvents.map((ev) => {
                          const needsFix =
                            !ev.startDate ||
                            ev.verificationStatus === 'needs_verification' ||
                            ev.verificationStatus === 'conflict';
                          return (
                            <div
                              key={ev.id}
                              className={`p-3 space-y-2 text-xs ${
                                needsFix ? 'bg-amber-50/40 dark:bg-amber-950/15' : ''
                              }`}
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                <input
                                  value={ev.name}
                                  onChange={(e) => updateEventField(ev.id, { name: e.target.value })}
                                  placeholder="Nama kegiatan / libur"
                                  className="flex-1 min-w-[160px] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-semibold"
                                />
                                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                  Keyakinan {Math.round((ev.confidence ?? 0) * 100)}%
                                </span>
                                {ev.sourcePage > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => setPreviewPage(ev.sourcePage)}
                                    className="inline-flex items-center gap-1 text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                                  >
                                    <Eye className="w-3 h-3" />
                                    Hlm. {ev.sourcePage}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => removeEvent(ev.id)}
                                  className="p-1 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer"
                                  title="Hapus agenda"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>

                              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                                <input
                                  type="date"
                                  value={ev.startDate}
                                  onChange={(e) =>
                                    updateEventField(ev.id, {
                                      startDate: e.target.value,
                                      endDate: ev.endDate && ev.endDate >= e.target.value ? ev.endDate : e.target.value,
                                      verificationStatus: e.target.value ? 'ok' : 'needs_verification',
                                    })
                                  }
                                  className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-[11px]"
                                />
                                <input
                                  type="date"
                                  value={ev.endDate}
                                  onChange={(e) =>
                                    updateEventField(ev.id, { endDate: e.target.value })
                                  }
                                  className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-[11px]"
                                />
                                <select
                                  value={ev.category}
                                  onChange={(e) => {
                                    const nextCat = e.target.value as CalendarDetailCategory;
                                    updateEventField(ev.id, {
                                      category: nextCat,
                                      impactLevel: DETAIL_CATEGORY_META[nextCat].defaultImpact,
                                    });
                                  }}
                                  className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px]"
                                >
                                  {(Object.keys(DETAIL_CATEGORY_META) as CalendarDetailCategory[]).map(
                                    (cat) => (
                                      <option key={cat} value={cat}>
                                        {DETAIL_CATEGORY_META[cat].short}
                                      </option>
                                    ),
                                  )}
                                </select>
                                <select
                                  value={ev.impactLevel}
                                  onChange={(e) =>
                                    updateEventField(ev.id, {
                                      impactLevel: e.target.value as CalendarImpactLevel,
                                    })
                                  }
                                  className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px]"
                                >
                                  <option value="none">Efektif (0% potong)</option>
                                  <option value="partial">Parsial</option>
                                  <option value="full">Tidak efektif (penuh)</option>
                                </select>
                                <select
                                  value={ev.semester}
                                  onChange={(e) =>
                                    updateEventField(ev.id, {
                                      semester: e.target.value as 'Ganjil' | 'Genap' | 'Tahunan',
                                    })
                                  }
                                  className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px]"
                                >
                                  <option value="Ganjil">Ganjil</option>
                                  <option value="Genap">Genap</option>
                                  <option value="Tahunan">Tahunan</option>
                                </select>
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                {ev.impactLevel === 'partial' && (
                                  <label className="inline-flex items-center gap-1 text-[10px] text-slate-600 dark:text-slate-300">
                                    Rasio JP dipotong:
                                    <input
                                      type="number"
                                      min={0.1}
                                      max={1}
                                      step={0.1}
                                      value={ev.partialJpRatio ?? 0.5}
                                      onChange={(e) =>
                                        updateEventField(ev.id, {
                                          partialJpRatio: Math.min(1, Math.max(0.1, Number(e.target.value) || 0.5)),
                                        })
                                      }
                                      className="w-14 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 font-mono bg-white dark:bg-slate-800"
                                    />
                                  </label>
                                )}
                                <input
                                  value={ev.adminNote || ''}
                                  onChange={(e) =>
                                    updateEventField(ev.id, { adminNote: e.target.value })
                                  }
                                  placeholder="Catatan verifikasi admin (opsional)"
                                  className="flex-1 min-w-[160px] px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px]"
                                />
                                {ev.sourceQuote && (
                                  <span
                                    className="text-[10px] italic text-slate-400 truncate max-w-[200px]"
                                    title={ev.sourceQuote}
                                  >
                                    &ldquo;{ev.sourceQuote}&rdquo;
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 4: PARAMETERS & LIVE RECALC */}
          {step === 'params' && record && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-4 text-xs">
                <div className="flex items-center gap-2 font-bold text-sm text-slate-900 dark:text-white">
                  <SlidersHorizontal className="w-4 h-4 text-indigo-600" />
                  Konfigurasi Hari Belajar, JP per Hari &amp; Kebijakan Perhitungan
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
                  {INDO_DAYS.map((day) => {
                    const active = record.calcConfig.schoolDays.includes(day.id);
                    const jpVal = record.calcConfig.jpPerDay[String(day.id)] ?? 0;
                    const hoursVal = record.calcConfig.dailyHours?.[String(day.id)] || '';
                    return (
                      <div
                        key={day.id}
                        className={`rounded-xl border p-2.5 space-y-2 ${
                          active
                            ? 'border-indigo-300 dark:border-indigo-800 bg-indigo-50/40 dark:bg-indigo-950/20'
                            : 'border-slate-200 dark:border-slate-700 opacity-65'
                        }`}
                      >
                        <label className="flex items-center gap-1.5 font-bold cursor-pointer">
                          <input
                            type="checkbox"
                            checked={active}
                            onChange={() => {
                              const nextDays = active
                                ? record.calcConfig.schoolDays.length > 1
                                  ? record.calcConfig.schoolDays.filter((x) => x !== day.id)
                                  : record.calcConfig.schoolDays
                                : [...record.calcConfig.schoolDays, day.id].sort((a, b) => a - b);
                              updateCalcConfig({ schoolDays: nextDays });
                            }}
                          />
                          {day.label}
                        </label>
                        <div>
                          <label className="block text-[10px] text-slate-500">Jumlah JP</label>
                          <input
                            type="number"
                            min={0}
                            max={16}
                            disabled={!active}
                            value={jpVal}
                            onChange={(e) =>
                              updateCalcConfig({
                                jpPerDay: {
                                  ...record.calcConfig.jpPerDay,
                                  [String(day.id)]: Math.max(0, Math.min(16, Number(e.target.value) || 0)),
                                },
                              })
                            }
                            className="w-full px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-500">Jam (opsional)</label>
                          <input
                            value={hoursVal}
                            disabled={!active}
                            placeholder="07:00–13:20"
                            onChange={(e) =>
                              updateCalcConfig({
                                dailyHours: {
                                  ...(record.calcConfig.dailyHours || {}),
                                  [String(day.id)]: e.target.value,
                                },
                              })
                            }
                            className="w-full px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-[10px]"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      Durasi 1 JP (menit)
                    </label>
                    <input
                      type="number"
                      min={20}
                      max={90}
                      value={record.calcConfig.jpDurationMinutes}
                      onChange={(e) =>
                        updateCalcConfig({
                          jpDurationMinutes: Math.max(20, Math.min(90, Number(e.target.value) || 40)),
                        })
                      }
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      Libur di Akhir Pekan
                    </label>
                    <select
                      value={record.calcConfig.weekendHolidayPolicy}
                      onChange={(e) =>
                        updateCalcConfig({
                          weekendHolidayPolicy: e.target.value as 'ignore' | 'flag_only',
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    >
                      <option value="ignore">Abaikan</option>
                      <option value="flag_only">Tandai saja</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      Hari Belajar Parsial
                    </label>
                    <select
                      value={record.calcConfig.partialDayPolicy}
                      onChange={(e) =>
                        updateCalcConfig({
                          partialDayPolicy: e.target.value as CalendarCalculationConfig['partialDayPolicy'],
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    >
                      <option value="keep_full">Hitung penuh</option>
                      <option value="reduce_half">Kurangi 50%</option>
                      <option value="custom_ratio">Rasio per agenda</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      Minggu Parsial
                    </label>
                    <select
                      value={record.calcConfig.partialWeekPolicy}
                      onChange={(e) =>
                        updateCalcConfig({
                          partialWeekPolicy: e.target.value as CalendarCalculationConfig['partialWeekPolicy'],
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    >
                      <option value="count_as_partial">Pisahkan minggu parsial</option>
                      <option value="proportional_threshold">Ambang batas ≥ 80%</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      Kegiatan Sekolah
                    </label>
                    <select
                      value={record.calcConfig.schoolActivityPolicy}
                      onChange={(e) =>
                        updateCalcConfig({
                          schoolActivityPolicy: e.target.value as CalendarCalculationConfig['schoolActivityPolicy'],
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    >
                      <option value="by_event_flag">Ikuti flag agenda</option>
                      <option value="effective">Tetap efektif</option>
                      <option value="non_effective">Tidak efektif</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Live Preview Summary */}
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3 tabular-nums">
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3 text-center">
                  <div className="font-mono text-xl font-extrabold">{calcResult.totalCalendarWeeks}</div>
                  <div className="text-[11px] text-slate-500">Mg Kalender</div>
                </div>
                <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 p-3 text-center">
                  <div className="font-mono text-xl font-extrabold text-emerald-700 dark:text-emerald-300">
                    {calcResult.effectiveWeeks} / {calcResult.partialWeeks}
                  </div>
                  <div className="text-[11px] text-slate-500">Mg Efektif / Parsial</div>
                </div>
                <div className="rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 p-3 text-center">
                  <div className="font-mono text-xl font-extrabold text-rose-700 dark:text-rose-300">
                    {calcResult.ineffectiveWeeks}
                  </div>
                  <div className="text-[11px] text-slate-500">Mg Tdk Efektif</div>
                </div>
                <div className="rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-900 p-3 text-center">
                  <div className="font-mono text-xl font-extrabold text-sky-700 dark:text-sky-300">
                    {calcResult.totalEffectiveDays}
                  </div>
                  <div className="text-[11px] text-slate-500">Hari Efektif</div>
                </div>
                <div className="rounded-xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900 p-3 text-center">
                  <div className="font-mono text-xl font-extrabold text-indigo-700 dark:text-indigo-300">
                    {calcResult.totalEffectiveJp} JP
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {calcResult.totalEffectiveMinutes.toLocaleString('id-ID')} menit
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 5: VERSION DIFF & APPROVAL */}
          {step === 'approve' && record && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-4 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 shrink-0 text-amber-600 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-bold">{PRE_APPROVAL_WARNING}</div>
                  <p className="text-[11px]">
                    Setelah Anda klik <strong>Sahkan &amp; Terbitkan Kalender Resmi</strong>, kalender ini akan tersedia bagi seluruh guru di sekolah yang sama. Versi lama akan ditandai sebagai digantikan dan dokumen ATP/RPP guru tidak diubah otomatis.
                  </p>
                </div>
              </div>

              {/* Version Diff Card */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3 text-xs">
                <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
                  <GitCompare className="w-4 h-4 text-indigo-600" />
                  Perbandingan dengan Kalender Resmi Sebelumnya
                </div>
                {!versionDiff ? (
                  <p className="text-slate-500">
                    Belum ada kalender resmi terbit sebelumnya untuk TA {record.academicYear} Semester {targetSemester}. Pengesahan akan menerbitkan <strong>Versi 1</strong>.
                  </p>
                ) : (
                  <div className="space-y-3">
                    <div className="grid grid-cols-3 gap-2 tabular-nums text-center">
                      <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-2.5">
                        <div className="font-mono text-sm font-extrabold">
                          {versionDiff.effectiveWeeksDelta >= 0 ? '+' : ''}
                          {versionDiff.effectiveWeeksDelta}
                        </div>
                        <div className="text-[10px] text-slate-500">Selisih Mg Efektif</div>
                      </div>
                      <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-2.5">
                        <div className="font-mono text-sm font-extrabold">
                          {versionDiff.effectiveDaysDelta >= 0 ? '+' : ''}
                          {versionDiff.effectiveDaysDelta}
                        </div>
                        <div className="text-[10px] text-slate-500">Selisih Hari Efektif</div>
                      </div>
                      <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-2.5">
                        <div className="font-mono text-sm font-extrabold">
                          {versionDiff.effectiveJpDelta >= 0 ? '+' : ''}
                          {versionDiff.effectiveJpDelta} JP
                        </div>
                        <div className="text-[10px] text-slate-500">Selisih Total JP</div>
                      </div>
                    </div>
                    {versionDiff.semesterRangeChanged && (
                      <div className="text-amber-700 dark:text-amber-300 font-semibold">
                        Rentang semester berubah: {versionDiff.oldRange} → {versionDiff.newRange}
                      </div>
                    )}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 p-2.5">
                        <div className="font-bold text-emerald-700 dark:text-emerald-300 mb-1">
                          Ditambahkan ({versionDiff.addedEvents.length})
                        </div>
                        <ul className="space-y-0.5 text-[11px] max-h-28 overflow-y-auto">
                          {versionDiff.addedEvents.map((e) => (
                            <li key={e.id}>+ {e.name} ({e.startDate})</li>
                          ))}
                          {versionDiff.addedEvents.length === 0 && <li className="text-slate-400">-</li>}
                        </ul>
                      </div>
                      <div className="rounded-xl border border-rose-200 dark:border-rose-900 p-2.5">
                        <div className="font-bold text-rose-700 dark:text-rose-300 mb-1">
                          Dihapus ({versionDiff.removedEvents.length})
                        </div>
                        <ul className="space-y-0.5 text-[11px] max-h-28 overflow-y-auto">
                          {versionDiff.removedEvents.map((e) => (
                            <li key={e.id}>− {e.title} ({e.startDate})</li>
                          ))}
                          {versionDiff.removedEvents.length === 0 && <li className="text-slate-400">-</li>}
                        </ul>
                      </div>
                      <div className="rounded-xl border border-amber-200 dark:border-amber-900 p-2.5">
                        <div className="font-bold text-amber-700 dark:text-amber-300 mb-1">
                          Tanggal Berubah ({versionDiff.changedDates.length})
                        </div>
                        <ul className="space-y-0.5 text-[11px] max-h-28 overflow-y-auto">
                          {versionDiff.changedDates.map((c, i) => (
                            <li key={i}>
                              ~ {c.name}: {c.oldRange} → {c.newRange}
                            </li>
                          ))}
                          {versionDiff.changedDates.length === 0 && <li className="text-slate-400">-</li>}
                        </ul>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold">
                    Catatan Revisi / Pengesahan / Alasan Penolakan
                  </label>
                  <span className="text-[10px] text-slate-400 tabular-nums">
                    {revisionNote.length}/1000
                  </span>
                </div>
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={revisionNote}
                  onChange={(e) => setRevisionNote(e.target.value)}
                  placeholder="Contoh: Telah diverifikasi sesuai SK Dinas Pendidikan Provinsi Nomor..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                />
              </div>

              {actionError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2"
                >
                  <XCircle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
                  <div className="flex-1 leading-relaxed">{actionError}</div>
                </div>
              )}

              {actionSuccess && !actionError && (
                <div
                  role="status"
                  className="rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-200 flex items-start gap-2"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 mt-0.5" />
                  <div className="flex-1 leading-relaxed">{actionSuccess}</div>
                </div>
              )}

              {user.role !== 'admin' && (
                <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
                  Akun Anda bukan Admin sekolah sehingga tidak dapat menyimpan atau mengesahkan kalender resmi.
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void persistWithStatus('analyzed')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  {savingAction === 'analyzed' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  {savingAction === 'analyzed' ? 'Menyimpan...' : 'Simpan Draf'}
                </button>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void persistWithStatus('awaiting_approval')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  {savingAction === 'awaiting_approval' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  {savingAction === 'awaiting_approval' ? 'Menyimpan...' : 'Tandai Menunggu Pengesahan'}
                </button>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void persistWithStatus('rejected', revisionNote)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  {savingAction === 'rejected' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5" />
                  )}
                  {savingAction === 'rejected' ? 'Menyimpan...' : 'Tolak / Minta Revisi'}
                </button>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void handleApproveAndPublish()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  {savingAction === 'approve' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ShieldCheck className="w-4 h-4" />
                  )}
                  {savingAction === 'approve' ? 'Mengesahkan...' : 'Sahkan & Terbitkan Kalender Resmi'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer Navigation */}
        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/30 flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={step === 'upload'}
            onClick={() => {
              const order: WizardStep[] = ['upload', 'analyze', 'verify', 'params', 'approve'];
              const idx = order.indexOf(step);
              if (idx > 0) setStep(order[idx - 1]);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold disabled:opacity-40 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Sebelumnya
          </button>

          {record && step !== 'approve' && (
            <button
              type="button"
              onClick={() => {
                const order: WizardStep[] = ['upload', 'analyze', 'verify', 'params', 'approve'];
                const idx = order.indexOf(step);
                if (idx >= 0 && idx < order.length - 1) setStep(order[idx + 1]);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
            >
              Lanjut
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
