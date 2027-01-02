import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Save,
  AlertTriangle,
  CheckCircle2,
  Sparkles,
  BookOpen,
  UserCheck,
  Compass,
  Layers,
  ClipboardCheck,
  FileSpreadsheet,
  Table2,
  ShieldCheck,
  Printer,
  Copy,
  Check,
  Loader2,
  Search,
  RefreshCw,
  ExternalLink,
  RotateCcw,
  Cloud,
  Download,
  FileText,
  Image as ImageIcon,
  BarChart3,
  Upload,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  AdminDocStatus,
  CurriculumPlan,
  EffectiveWeekPlan,
  LearningMaterial,
  LearningObjective,
  LessonPlan,
  RpmAlignmentReport,
  RpmAssessmentModule,
  RpmAtpLink,
  RpmLearningDesign,
  RpmLearningExperience,
  RpmLkpdModule,
  RpmModelKey,
  RpmModuleHistoryEntry,
  RpmModuleKey,
  RpmModularData,
  RpmRubricModule,
  RpmStimulus,
  RpmStimulusChartData,
  RpmStimulusChartType,
  RpmStimulusComicData,
  RpmStimulusType,
  SchoolBackupConfig,
  SchoolCalendar,
  SchoolClass,
  Semester,
  TpAtpMappingDoc,
  UserProfile,
} from '../../types/edulog';
import { createSafeId, isSuperAdminUser } from '../../types/edulog';
import { auth, getInMemoryDriveAccessToken } from '../../lib/firebase';
import { resolveSchoolId } from '../../utils/adminCalc';
import {
  clearDraft,
  fetchCloudLkpdSystemInstruction,
  loadCachedLkpdSystemInstruction,
  loadDraft,
  saveCloudLkpdSystemInstruction,
  saveDraft,
} from '../../services/dataAdapter';
import {
  DEFAULT_LKPD_SYSTEM_INSTRUCTION,
  sanitizeLkpdSystemInstruction,
} from '../../utils/lkpdSystemInstruction';
import {
  getLocalDraftRecord,
  listLocalDrafts,
  subscribeHybridDbChanges,
} from '../../services/localHybridDb';
import { loadLessonPlanFromDrive } from '../../services/googleDriveBackup';
import {
  buildEmptyExperienceForModel,
  buildMeetingSchedules,
  computeTotalMinutes,
  createEmptyRpmData,
  detectDefaultMinutesPerJp,
  extractGradeLevel,
  filterMaterialsForGradeAndSearch,
  getAtpMatchKey,
  getDefaultGradeLevel,
  getElementNamesForTp,
  getElementsForMaterial,
  getLearningModelSpec,
  getTpsForMaterialAndElement,
  GRADE_LEVEL_GROUPS,
  GRADUATE_DIMENSIONS,
  LEARNING_MODELS,
  normalizeExperienceMinutes,
  pushModuleHistory,
  resolvePhaseFromGradeLevel,
  summarizeMeetingSchedules,
  syncRpmToFlatLessonPlanFields,
  toFirestoreSafeTableRows,
  type GradeLevel,
  type MaterialElementLink,
} from '../../utils/rppModels';
import type { RppModuleGenContext } from '../../utils/rppLocalFallback';
import { getProtaMatrixAtpsForRpp, type ProtaAtpRppOption } from '../../utils/protaPromesCalc';
import { runTpAtpAsyncJob } from '../../utils/tpAtpApi';
import { RppDashboard } from './rpp/RppDashboard';
import { RppSectionShell } from './rpp/RppSectionShell';
import { RppPrintPreview, type PrintPackageOption } from './rpp/RppPrintPreview';
import { StimulusPreviewCard } from './rpp/StimulusPreviewCard';
import {
  buildStimulusSummaryForAi,
  COMIC_PANEL_BACKGROUNDS,
  compressUploadedImageFile,
  getStimulusType,
  hasStimulusPayload,
  normalizeChartData,
  STIMULUS_CHART_PALETTE,
  svgToSafeDataUrl,
} from '../../utils/stimulusHelpers';
import {
  AlignmentStagePanel,
  AssessmentStagePanel,
  ExperienceStagePanel,
  LkpdStagePanel,
  RubricStagePanel,
  type StageKey,
} from './rpp/RppStagePanels';

interface RppModularViewProps {
  user: UserProfile;
  mode?: 'cloud' | 'demo';
  activeClass: SchoolClass | null;
  tps: LearningObjective[];
  materials: LearningMaterial[];
  curriculumPlans: CurriculumPlan[];
  tpAtpMappings: TpAtpMappingDoc[];
  effectiveWeeks: EffectiveWeekPlan[];
  schoolCalendars?: SchoolCalendar[];
  lessonPlans: LessonPlan[];
  activeCalendar: SchoolCalendar | null;
  activeSemester?: Semester;
  onSemesterChange?: (sem: Semester) => void;
  onSaveRpp: (
    rpp: LessonPlan,
    summary: string,
    options?: {
      silent?: boolean;
      skipRevision?: boolean;
      onError?: (message: string, code: string) => void;
      onCompactFallback?: (reason: 'drive_only' | 'local_only') => void;
      onIndexSaveFailed?: (reason: 'drive_only' | 'local_only', message: string) => void;
    },
  ) => Promise<boolean | void>;
  onDeleteRpp: (id: string) => Promise<void>;
  onArchiveRpp: (rpp: LessonPlan) => Promise<void>;
  onSaveTemplateFromRpp: (rpp: LessonPlan) => Promise<void>;
  onNavigateToTp?: () => void;
  onOpenCpTpAtp?: () => void;
  onOpenProtaPromes?: () => void;
  schoolBackupConfig?: SchoolBackupConfig | null;
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const STAGES: Array<{ key: StageKey; label: string; shortLabel: string; icon: typeof BookOpen }> = [
  { key: 'source', label: '1. Materi & TP', shortLabel: 'Materi & TP', icon: BookOpen },
  { key: 'identity', label: '2. Identitas & Dimensi', shortLabel: 'Identitas', icon: UserCheck },
  { key: 'design', label: '3. Desain Pembelajaran', shortLabel: 'Desain', icon: Compass },
  { key: 'experience', label: '4. Pengalaman Belajar', shortLabel: 'Pengalaman', icon: Layers },
  { key: 'assessment', label: '5. Asesmen', shortLabel: 'Asesmen', icon: ClipboardCheck },
  { key: 'lkpd', label: '6. LKPD', shortLabel: 'LKPD', icon: FileSpreadsheet },
  { key: 'rubric', label: '7. Rubrik', shortLabel: 'Rubrik', icon: Table2 },
  { key: 'alignment', label: '8. Validasi', shortLabel: 'Validasi', icon: ShieldCheck },
  { key: 'preview', label: '9. Pratinjau & Simpan', shortLabel: 'Pratinjau', icon: Printer },
];

export function RppModularView({
  user,
  mode = 'cloud',
  activeClass,
  tps,
  materials,
  curriculumPlans,
  tpAtpMappings,
  effectiveWeeks,
  schoolCalendars = [],
  lessonPlans,
  activeCalendar,
  activeSemester,
  onSemesterChange,
  onSaveRpp,
  onDeleteRpp,
  onArchiveRpp,
  onSaveTemplateFromRpp,
  onNavigateToTp,
  onOpenCpTpAtp,
  onOpenProtaPromes,
  schoolBackupConfig,
  notify,
}: RppModularViewProps) {
  const [viewMode, setViewMode] = useState<'dashboard' | 'editor'>('dashboard');
  const [semesterFilter, setSemesterFilter] = useState<'Ganjil' | 'Genap' | 'ALL'>(
    activeSemester || 'ALL',
  );
  const prevPropSemRef = useRef<Semester | undefined>(activeSemester);
  useEffect(() => {
    if (!activeSemester || prevPropSemRef.current === activeSemester) return;
    prevPropSemRef.current = activeSemester;
    setSemesterFilter(activeSemester);
  }, [activeSemester]);
  const [activeStage, setActiveStage] = useState<StageKey>('source');
  const [draft, setDraft] = useState<LessonPlan | null>(null);
  const [isEditingMap, setIsEditingMap] = useState<Record<string, boolean>>({});
  const [generatingKey, setGeneratingKey] = useState<string | null>(null);
  const [generatingStimulus, setGeneratingStimulus] = useState(false);
  const [uploadingStimulusImage, setUploadingStimulusImage] = useState(false);
  const [preferredChartType, setPreferredChartType] = useState<'auto' | RpmStimulusChartType>('auto');
  const [preferredArtStyle, setPreferredArtStyle] = useState<'chibi' | 'anime' | 'flat'>('chibi');
  const [lkpdTeacherBrief, setLkpdTeacherBrief] = useState('');
  const [lkpdPreferredApproach, setLkpdPreferredApproach] = useState('');
  const isLkpdSystemAdmin = isSuperAdminUser(user);
  const [lkpdSystemInstruction, setLkpdSystemInstruction] = useState<string>(
    () => loadCachedLkpdSystemInstruction() || DEFAULT_LKPD_SYSTEM_INSTRUCTION,
  );
  const [savedLkpdSystemInstruction, setSavedLkpdSystemInstruction] = useState<string>(
    () => loadCachedLkpdSystemInstruction(),
  );
  const [savingLkpdSystemInstruction, setSavingLkpdSystemInstruction] = useState(false);
  const lkpdSysFetchedRef = useRef(false);
  const lastSyncedLkpdDraftIdRef = useRef<string | null>(null);
  useEffect(() => {
    const nextId = draft?.id ?? null;
    if (lastSyncedLkpdDraftIdRef.current === nextId) return;
    lastSyncedLkpdDraftIdRef.current = nextId;
    setLkpdTeacherBrief(draft?.rpmData?.lkpd?.teacherGuidance || '');
    setLkpdPreferredApproach('');
  }, [draft?.id, draft?.rpmData?.lkpd?.teacherGuidance]);
  useEffect(() => {
    if (mode !== 'cloud' || activeStage !== 'lkpd' || lkpdSysFetchedRef.current) return;
    lkpdSysFetchedRef.current = true;
    let active = true;
    void fetchCloudLkpdSystemInstruction().then((remote) => {
      if (!active) return;
      setSavedLkpdSystemInstruction(remote);
      setLkpdSystemInstruction(remote || DEFAULT_LKPD_SYSTEM_INSTRUCTION);
    });
    return () => {
      active = false;
    };
  }, [mode, activeStage]);
  const handleSaveLkpdSystemInstruction = useCallback(async () => {
    if (!isLkpdSystemAdmin) {
      notify('error', 'Hanya Admin yang dapat mengubah Instruksi Sistem LKPD.');
      return;
    }
    const clean = sanitizeLkpdSystemInstruction(lkpdSystemInstruction);
    if (!clean) {
      notify('error', 'Instruksi sistem tidak boleh kosong. Gunakan Reset ke Default bila ingin kembali ke bawaan.');
      return;
    }
    setSavingLkpdSystemInstruction(true);
    try {
      const saved = await saveCloudLkpdSystemInstruction(clean);
      setSavedLkpdSystemInstruction(saved);
      setLkpdSystemInstruction(saved);
      notify('success', 'Instruksi sistem AI LKPD berhasil disimpan dan aktif untuk semua guru.');
    } catch {
      notify('error', 'Gagal menyimpan instruksi sistem LKPD. Pastikan Anda masuk sebagai Admin.');
    } finally {
      setSavingLkpdSystemInstruction(false);
    }
  }, [isLkpdSystemAdmin, lkpdSystemInstruction, notify]);
  const handleResetLkpdSystemInstruction = useCallback(() => {
    if (!isLkpdSystemAdmin) return;
    setLkpdSystemInstruction(DEFAULT_LKPD_SYSTEM_INSTRUCTION);
    notify('info', 'Teks instruksi dikembalikan ke bawaan. Klik "Simpan Instruksi Sistem" untuk menerapkan.');
  }, [isLkpdSystemAdmin, notify]);
  const stimulusFileInputRef = useRef<HTMLInputElement | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [saveState, setSaveState] = useState<'idle' | 'waiting' | 'saving' | 'saved' | 'error'>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [materialSearch, setMaterialSearch] = useState('');
  const [recoverableBackup, setRecoverableBackup] = useState<{
    payload: LessonPlan;
    savedAt: string;
  } | null>(null);
  const [localDraftPlans, setLocalDraftPlans] = useState<LessonPlan[]>([]);

  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const savingRef = useRef(false);
  const editVersionRef = useRef(0);
  const dirtyRef = useRef(false);
  const saveStateRef = useRef<'idle' | 'waiting' | 'saving' | 'saved' | 'error'>('idle');
  const latestDraftRef = useRef<LessonPlan | null>(null);
  const onSaveRppRef = useRef(onSaveRpp);
  const queuedSaveRef = useRef<{
    plan: LessonPlan;
    summary: string;
    options?: { silent?: boolean; skipRevision?: boolean };
    version: number;
    resolvers: Array<(ok: boolean) => void>;
  } | null>(null);

  useEffect(() => {
    latestDraftRef.current = draft;
  }, [draft]);

  useEffect(() => {
    saveStateRef.current = saveState;
  }, [saveState]);

  useEffect(() => {
    onSaveRppRef.current = onSaveRpp;
  }, [onSaveRpp]);

  // Recover unsynced local RPP drafts (localStorage + IndexedDB) so RPPs never vanish after refresh
  const refreshLocalDraftPlans = useCallback(async () => {
    const found = new Map<string, LessonPlan>();
    const schoolId = resolveSchoolId(user);
    const collect = (raw: unknown) => {
      if (!raw || typeof raw !== 'object') return;
      const plan = raw as LessonPlan;
      if (!plan.id || typeof plan.id !== 'string') return;
      if (plan.ownerId && plan.ownerId !== user.uid && user.role !== 'admin') return;
      const prev = found.get(plan.id);
      if (!prev || (plan.updatedAt || '').localeCompare(prev.updatedAt || '') >= 0) {
        found.set(plan.id, plan);
      }
    };

    try {
      if (typeof localStorage !== 'undefined') {
        const prefix = 'edulog_pro_draft_rpp_';
        for (let i = 0; i < localStorage.length; i += 1) {
          const key = localStorage.key(i);
          if (!key || !key.startsWith(prefix)) continue;
          try {
            const parsed = JSON.parse(localStorage.getItem(key) || 'null') as { payload?: unknown } | null;
            collect(parsed?.payload);
          } catch {
            // ignore corrupted draft entry
          }
        }
      }
    } catch {
      // ignore storage access issues
    }

    try {
      const idbDrafts = await listLocalDrafts(schoolId);
      for (const rec of idbDrafts) {
        if (rec.draftKey.startsWith('rpp_')) {
          collect(rec.payload);
        }
      }
    } catch {
      // ignore IDB read failures
    }

    setLocalDraftPlans(Array.from(found.values()));
  }, [user]);

  useEffect(() => {
    if (viewMode !== 'dashboard') return;
    void refreshLocalDraftPlans();
    return subscribeHybridDbChanges(() => {
      void refreshLocalDraftPlans();
    });
  }, [viewMode, lessonPlans, refreshLocalDraftPlans]);

  const dashboardLessonPlans = useMemo(() => {
    const map = new Map<string, LessonPlan>();
    for (const plan of lessonPlans) {
      map.set(plan.id, plan);
    }
    for (const localPlan of localDraftPlans) {
      const cloudPlan = map.get(localPlan.id);
      if (!cloudPlan) {
        map.set(localPlan.id, localPlan);
      } else if ((localPlan.updatedAt || '').localeCompare(cloudPlan.updatedAt || '') > 0) {
        map.set(localPlan.id, {
          ...cloudPlan,
          ...localPlan,
          createdAt: cloudPlan.createdAt || localPlan.createdAt,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      (b.updatedAt || '').localeCompare(a.updatedAt || ''),
    );
  }, [lessonPlans, localDraftPlans]);

  const semesterCounts = useMemo(() => {
    let ganjil = 0;
    let genap = 0;
    for (const p of dashboardLessonPlans) {
      if (p.semester === 'Genap') genap += 1;
      else ganjil += 1;
    }
    return { ganjil, genap, total: dashboardLessonPlans.length };
  }, [dashboardLessonPlans]);

  const filteredDashboardLessonPlans = useMemo(() => {
    if (semesterFilter === 'ALL') return dashboardLessonPlans;
    return dashboardLessonPlans.filter((p) => (p.semester || 'Ganjil') === semesterFilter);
  }, [dashboardLessonPlans, semesterFilter]);

  // Keep open draft's Google Drive metadata synchronized when parent updates lessonPlans
  useEffect(() => {
    if (!draft) return;
    const latest = lessonPlans.find((p) => p.id === draft.id);
    if (!latest) return;
    if (
      latest.driveFileId !== draft.driveFileId ||
      latest.driveSyncStatus !== draft.driveSyncStatus ||
      latest.driveWebViewLink !== draft.driveWebViewLink ||
      latest.driveSyncedAt !== draft.driveSyncedAt
    ) {
      setDraft((prev) =>
        prev && prev.id === latest.id
          ? {
              ...prev,
              driveFileId: latest.driveFileId,
              driveFolderId: latest.driveFolderId,
              driveWebViewLink: latest.driveWebViewLink,
              driveSyncedAt: latest.driveSyncedAt,
              driveSyncStatus: latest.driveSyncStatus,
              driveChecksumSha256: latest.driveChecksumSha256,
              storageMode: latest.storageMode,
            }
          : prev,
      );
    }
  }, [lessonPlans, draft]);

  const handleDownloadRppJson = useCallback((plan: LessonPlan) => {
    const safeName = (plan.title || plan.id || 'rpp_modular')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .slice(0, 60);
    const json = JSON.stringify(plan, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `edulog_${safeName}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify('success', 'File JSON RPP/RPM berhasil diunduh ke perangkat Anda.');
  }, [notify]);

  const defaultMinutesPerJp = detectDefaultMinutesPerJp(user.educationLevel);

  const defaultGradeLevel: GradeLevel = useMemo(
    () => getDefaultGradeLevel(user.educationLevel),
    [user.educationLevel],
  );

  const createNewDraft = useCallback((): LessonPlan => {
    const now = new Date().toISOString();
    const initialGrade: GradeLevel = extractGradeLevel(activeClass?.name) || defaultGradeLevel;
    const academicYear = activeCalendar?.academicYear || activeClass?.academicYear || '2025/2026';
    const semester: Semester =
      (semesterFilter === 'Ganjil' || semesterFilter === 'Genap' ? semesterFilter : undefined) ||
      activeSemester ||
      activeCalendar?.semester ||
      activeClass?.semester ||
      'Ganjil';
    const phase = resolvePhaseFromGradeLevel(initialGrade, user.educationLevel);
    const defaultSubject = user.subject || activeClass?.subject || 'Belum Dipilih';
    const jpCount = 2;
    const totalMinutes = computeTotalMinutes(jpCount, defaultMinutesPerJp);
    return {
      id: createSafeId('rpp'),
      ownerId: user.uid,
      schoolId: resolveSchoolId(user),
      title: 'RPP/RPM Baru — Pertemuan 1',
      subject: defaultSubject,
      phase,
      classId: undefined,
      className: initialGrade,
      academicYear,
      semester,
      planScope: 'meeting',
      meetingNumber: 'Pertemuan 1',
      jpCount,
      minutesPerJp: defaultMinutesPerJp,
      totalMinutes,
      timeAllocation: `${jpCount} JP × ${defaultMinutesPerJp} menit (${totalMinutes} menit)`,
      meetingCount: 1,
      tpIds: [],
      materialIds: [],
      materialNames: [],
      graduateDimensions: [],
      status: 'draft',
      calendarVersion: activeCalendar?.version,
      version: 1,
      createdAt: now,
      updatedAt: now,
      rpmData: createEmptyRpmData({
        schoolName: user.letterhead?.schoolName || user.schoolName,
        teacherName: user.fullName,
        teacherNip: user.nip || '',
        totalMinutes,
      }),
    };
  }, [activeCalendar, activeClass, activeSemester, defaultGradeLevel, defaultMinutesPerJp, semesterFilter, user]);

  const openEditor = useCallback(
    (plan: LessonPlan, initialStage: StageKey = 'source') => {
      const normalizedGrade = extractGradeLevel(plan.className) || defaultGradeLevel;
      const normalized: LessonPlan = {
        ...plan,
        classId: undefined,
        className: normalizedGrade,
        phase: plan.phase || resolvePhaseFromGradeLevel(normalizedGrade, user.educationLevel),
        jpCount: plan.jpCount || 2,
        minutesPerJp: plan.minutesPerJp || defaultMinutesPerJp,
        totalMinutes:
          plan.totalMinutes ||
          computeTotalMinutes(plan.jpCount || 2, plan.minutesPerJp || defaultMinutesPerJp),
        graduateDimensions: plan.graduateDimensions || [],
        materialIds: plan.materialIds || [],
        materialNames: plan.materialNames || [],
        tpIds: plan.tpIds || [],
        rpmData:
          plan.rpmData ||
          createEmptyRpmData({
            schoolName: user.letterhead?.schoolName || user.schoolName,
            teacherName: user.fullName,
            teacherNip: user.nip || '',
            totalMinutes: plan.totalMinutes || computeTotalMinutes(2, defaultMinutesPerJp),
          }),
      };

      const localBackup = loadDraft<LessonPlan>(`rpp_${plan.id}`);
      const missingRpmDataInitial = !plan.rpmData?.learningDesign && !plan.rpmData?.learningExperience;
      const hydratedFromLocal =
        missingRpmDataInitial && localBackup?.payload?.rpmData
          ? { ...normalized, rpmData: localBackup.payload.rpmData }
          : normalized;
      if (
        localBackup?.payload &&
        localBackup.savedAt &&
        localBackup.savedAt.localeCompare(plan.updatedAt || '') > 0 &&
        !missingRpmDataInitial
      ) {
        setRecoverableBackup(localBackup);
      } else {
        setRecoverableBackup(null);
      }

      editVersionRef.current = 0;
      dirtyRef.current = false;
      setMaterialSearch('');
      setDraft(hydratedFromLocal);
      latestDraftRef.current = hydratedFromLocal;
      setActiveStage(initialStage);
      setSaveState('idle');
      setSaveError(null);
      setViewMode('editor');

      // Check IndexedDB draft asynchronously for lossless recovery (e.g. if Firestore only held compact index)
      void getLocalDraftRecord<LessonPlan>(`rpp_${plan.id}`).then((idbRec) => {
        if (!idbRec?.payload) return;
        const idbNewer = (idbRec.updatedAt || '').localeCompare(plan.updatedAt || '') > 0;
        const missingRpmData = !normalized.rpmData?.learningDesign && !normalized.rpmData?.learningExperience;
        if (idbNewer || (missingRpmData && Boolean(idbRec.payload.rpmData))) {
          if (editVersionRef.current === 0 && latestDraftRef.current?.id === plan.id) {
            if (missingRpmData && idbRec.payload.rpmData) {
              const restored = { ...normalized, rpmData: idbRec.payload.rpmData };
              setDraft(restored);
              latestDraftRef.current = restored;
            } else if (idbNewer) {
              setRecoverableBackup({ payload: idbRec.payload, savedAt: idbRec.updatedAt });
            }
          }
        }
      });

      // Hydrate latest lossless RPP JSON directly from connected school Google Drive when available
      if (plan.driveFileId && getInMemoryDriveAccessToken()) {
        void loadLessonPlanFromDrive(plan.driveFileId)
          .then((drivePlan) => {
            if (editVersionRef.current !== 0 || latestDraftRef.current?.id !== plan.id) return;
            const driveNewer =
              (drivePlan.updatedAt || '').localeCompare(plan.updatedAt || '') >= 0;
            const localMissingRpm =
              !latestDraftRef.current?.rpmData?.learningDesign &&
              Boolean(drivePlan.rpmData?.learningDesign);
            if (driveNewer || localMissingRpm) {
              const merged: LessonPlan = {
                ...normalized,
                ...drivePlan,
                id: plan.id,
                ownerId: plan.ownerId,
                schoolId: plan.schoolId,
                createdAt: plan.createdAt || drivePlan.createdAt,
                driveFileId: plan.driveFileId,
                driveFolderId: drivePlan.driveFolderId || plan.driveFolderId,
                driveWebViewLink: drivePlan.driveWebViewLink || plan.driveWebViewLink,
                driveSyncStatus: 'synced',
                storageMode: 'google_drive',
              };
              setDraft(merged);
              latestDraftRef.current = merged;
            }
          })
          .catch(() => {
            // Non-fatal; editor keeps Firestore/IndexedDB copy safely
          });
      }
    },
    [defaultGradeLevel, defaultMinutesPerJp, user],
  );

  const handleDuplicateNextMeeting = async (plan: LessonPlan) => {
    const now = new Date().toISOString();
    const match = (plan.meetingNumber || '').match(/(\d+)/);
    const nextNum = match ? Number(match[1]) + 1 : 2;
    const nextMeetingLabel = `Pertemuan ${nextNum}`;
    const copy: LessonPlan = {
      ...plan,
      id: createSafeId('rpp'),
      schoolId: resolveSchoolId(user),
      classId: undefined,
      className: extractGradeLevel(plan.className) || defaultGradeLevel,
      title: `${plan.title.replace(/Pertemuan\s*\d+/i, '').trim()} — ${nextMeetingLabel}`,
      meetingNumber: nextMeetingLabel,
      status: 'draft',
      version: 1,
      isArchived: false,
      createdAt: now,
      updatedAt: now,
    };
    const ok = await onSaveRpp(copy, `Duplikasi untuk ${nextMeetingLabel}`);
    if (ok !== false) {
      openEditor(copy, 'identity');
    }
  };

  // Current grade level strictly normalized as I–XII (SD / SMP / SMA)
  const currentGradeLevel: GradeLevel = useMemo(
    () => extractGradeLevel(draft?.className) || defaultGradeLevel,
    [defaultGradeLevel, draft?.className],
  );

  // Stage 1 Step B: Real LearningMaterial options filtered by grade & search (unrestricted materials kept!)
  const filteredMaterials = useMemo(() => {
    if (!draft) return [];
    return filterMaterialsForGradeAndSearch({
      materials,
      gradeLevel: currentGradeLevel,
      teacherSubject: user.subject,
      isAdmin: user.role === 'admin',
      searchQuery: materialSearch,
    });
  }, [draft, materials, currentGradeLevel, user.subject, user.role, materialSearch]);

  // Selected material (single primary source driving subject, elements, and TPs)
  const selectedMaterial = useMemo<LearningMaterial | null>(() => {
    if (!draft || !draft.materialIds || draft.materialIds.length === 0) return null;
    const primaryId = draft.materialIds[0];
    return materials.find((m) => m.id === primaryId) || null;
  }, [draft, materials]);

  // Stage 1 Step C: Subject automatically derived from selected material (NEVER typed manually!)
  const autoSubject = useMemo(() => {
    if (!selectedMaterial) return '';
    return (selectedMaterial.subject || '').trim();
  }, [selectedMaterial]);

  // Stage 1 Step D: STRICT ID-based elements linked ONLY to selectedMaterial.id
  const elementOptions = useMemo<MaterialElementLink[]>(() => {
    if (!selectedMaterial) return [];
    return getElementsForMaterial(selectedMaterial, tpAtpMappings, tps);
  }, [selectedMaterial, tpAtpMappings, tps]);

  const selectedElementOption = useMemo<MaterialElementLink | null>(() => {
    if (!draft?.element || elementOptions.length === 0) return null;
    const target = draft.element.trim().toLowerCase();
    return elementOptions.find((e) => e.element.trim().toLowerCase() === target) || null;
  }, [draft?.element, elementOptions]);

  // All TPs genuinely connected to selectedMaterial (used for empty-state distinction)
  const materialAllTps = useMemo(() => {
    if (!selectedMaterial) return [];
    return getTpsForMaterialAndElement(selectedMaterial, null, tps);
  }, [selectedMaterial, tps]);

  // Stage 1 Step E: TPs strictly filtered by selectedMaterial AND selectedElementOption (if chosen)
  const filteredStageTps = useMemo(() => {
    if (!selectedMaterial) return [];
    return getTpsForMaterialAndElement(selectedMaterial, selectedElementOption, tps);
  }, [selectedMaterial, selectedElementOption, tps]);

  const selectedTps = useMemo(() => {
    if (!draft) return [];
    const set = new Set(draft.tpIds);
    return tps.filter((t) => set.has(t.id));
  }, [draft, tps]);

  // Stage 1 Step F: ATP strictly synced from Matriks Program Tahunan (Prota)
  // filtered by selected semester, element, material, and TPs (including Gabung ATP merges & JP).
  const protaAtpResult = useMemo(() => {
    if (!draft) return { options: [] as ProtaAtpRppOption[], oppositeSemesterCount: 0, targetTotalJp: 0 };
    const schoolId = resolveSchoolId(user);
    return getProtaMatrixAtpsForRpp({
      userId: user.uid,
      schoolId,
      semester: draft.semester,
      selectedElement: selectedElementOption?.element || draft.element,
      selectedMaterialId: selectedMaterial?.id,
      selectedTps,
      tpAtpMappings,
      curriculumPlans,
      tps,
      materials,
      effectiveWeeks,
      schoolCalendars: schoolCalendars.length > 0 ? schoolCalendars : activeCalendar ? [activeCalendar] : [],
      academicYear: draft.academicYear,
      subject: autoSubject || draft.subject,
      fallbackPhase: draft.phase,
      fallbackClassName: draft.className || '',
    });
  }, [
    draft,
    user,
    selectedElementOption?.element,
    selectedMaterial?.id,
    selectedTps,
    tpAtpMappings,
    curriculumPlans,
    tps,
    materials,
    effectiveWeeks,
    schoolCalendars,
    activeCalendar,
    autoSubject,
    // Refresh live Prota localStorage overrides when switching back to source stage/editor
    viewMode,
    activeStage,
  ]);

  const connectedAtpOptions = protaAtpResult.options;
  const oppositeSemesterAtpCount = protaAtpResult.oppositeSemesterCount;

  const isAtpItemSelected = useCallback(
    (opt: RpmAtpLink, list: RpmAtpLink[]) => {
      const optKey = getAtpMatchKey(opt);
      return list.some(
        (item) => (opt.id && item.id && item.id === opt.id) || getAtpMatchKey(item) === optKey,
      );
    },
    [],
  );

  const selectedAtpSteps = useMemo<RpmAtpLink[]>(() => {
    const saved = draft?.rpmData?.learningDesign?.atpSteps || [];
    if (connectedAtpOptions.length > 0) {
      return connectedAtpOptions.filter((opt) => isAtpItemSelected(opt, saved));
    }
    return saved;
  }, [connectedAtpOptions, isAtpItemSelected, draft?.rpmData?.learningDesign?.atpSteps]);

  const effectiveWeeksRef = useMemo(() => {
    if (!draft) return '';
    const norm = (s?: string) => (s || '').trim().toLowerCase();
    const targetSubj = autoSubject || draft.subject;
    const match = effectiveWeeks.find(
      (ew) =>
        norm(ew.subject) === norm(targetSubj) &&
        ew.semester === draft.semester &&
        ew.academicYear === draft.academicYear,
    );
    return match
      ? `${match.jpPerWeek} JP/minggu · ${match.meetingsPerWeek} pertemuan/minggu (Kalender v${match.calendarVersion})`
      : '';
  }, [draft, autoSubject, effectiveWeeks]);

  const mutateDraft = useCallback((updater: (prev: LessonPlan) => LessonPlan) => {
    editVersionRef.current += 1;
    dirtyRef.current = true;
    setDraft((prev) => {
      if (!prev) return prev;
      const next = updater(prev);
      latestDraftRef.current = next;
      // Always back up locally immediately so work is never lost on network/permission failure
      saveDraft(`rpp_${next.id}`, next);
      return next;
    });
    setSaveError(null);
    setSaveState('waiting');
  }, []);

  const drainSaveQueue = useCallback(async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    try {
      while (queuedSaveRef.current) {
        const job = queuedSaveRef.current;
        queuedSaveRef.current = null;

        setSaveState('saving');
        setSaveError(null);

        // Guard auth readiness in cloud mode before writing
        if (mode === 'cloud' && !auth.currentUser) {
          saveDraft(`rpp_${job.plan.id}`, job.plan);
          const msg =
            'Sesi login Firebase belum aktif. Draf tersimpan di perangkat; silakan login ulang lalu tekan Coba Simpan Lagi.';
          setSaveError(msg);
          setSaveState('error');
          job.resolvers.forEach((resolve) => resolve(false));
          break;
        }

        const now = new Date().toISOString();
        const synced = syncRpmToFlatLessonPlanFields({
          ...job.plan,
          version: job.options?.skipRevision ? Math.max(1, job.plan.version || 1) : (job.plan.version || 1) + 1,
          updatedAt: now,
        });

        let capturedErr = '';
        let usedCompactFallback: 'drive_only' | 'local_only' | null = null;
        let indexSaveFailedReason: 'drive_only' | 'local_only' | null = null;
        const ok = await onSaveRpp(synced, job.summary, {
          ...job.options,
          onError: (msg) => {
            capturedErr = msg;
          },
          onCompactFallback: (reason) => {
            usedCompactFallback = reason;
          },
          onIndexSaveFailed: (reason, msg) => {
            indexSaveFailedReason = reason;
            capturedErr = msg;
          },
        });

        if (ok !== false && !indexSaveFailedReason) {
          // Only mark as saved & clear local backup if no newer local edits happened
          // AND Firestore did not fall back to a compact index that omits rpmData.
          if (editVersionRef.current === job.version) {
            dirtyRef.current = false;
            if (!usedCompactFallback) {
              clearDraft(`rpp_${synced.id}`);
            } else {
              // Keep lossless local backup safe in IndexedDB/localStorage
              saveDraft(`rpp_${synced.id}`, synced);
            }
            setDraft((prev) => (prev && prev.id === synced.id ? { ...prev, version: synced.version, updatedAt: synced.updatedAt } : prev));
            setSaveError(null);
            setSaveState('saved');
          } else {
            setSaveState('waiting');
          }
          job.resolvers.forEach((resolve) => resolve(true));
        } else {
          // Keep local backup intact so user never loses changes (even if Drive upload succeeded)
          saveDraft(`rpp_${job.plan.id}`, latestDraftRef.current || synced);
          void refreshLocalDraftPlans();
          const fallbackMsg =
            capturedErr ||
            'Gagal menyimpan ke database. Draf lokal Anda tetap aman — tekan Coba Simpan Lagi.';
          setSaveError(fallbackMsg);
          setSaveState('error');
          job.resolvers.forEach((resolve) => resolve(false));
        }
      }
    } finally {
      savingRef.current = false;
    }
  }, [mode, onSaveRpp]);

  const persistDraft = useCallback(
    (
      planToSave: LessonPlan,
      summary: string,
      options?: { silent?: boolean; skipRevision?: boolean },
    ): Promise<boolean> => {
      return new Promise<boolean>((resolve) => {
        if (autoSaveTimerRef.current) {
          clearTimeout(autoSaveTimerRef.current);
          autoSaveTimerRef.current = null;
        }
        const version = editVersionRef.current;
        saveDraft(`rpp_${planToSave.id}`, planToSave);
        const existingResolvers = queuedSaveRef.current?.resolvers || [];
        queuedSaveRef.current = {
          plan: planToSave,
          summary,
          options,
          version,
          resolvers: [...existingResolvers, resolve],
        };
        void drainSaveQueue();
      });
    },
    [drainSaveQueue],
  );

  // Debounced auto-save: fires only while in 'waiting' state, serialized through drainSaveQueue
  useEffect(() => {
    if (viewMode !== 'editor' || !draft || saveState !== 'waiting' || generatingKey) return;
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    autoSaveTimerRef.current = setTimeout(() => {
      const current = latestDraftRef.current;
      if (!current) return;
      void persistDraft(current, 'Simpan otomatis perubahan RPP/RPM', {
        silent: true,
        skipRevision: true,
      });
    }, 1500);
    return () => {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
    };
  }, [draft, saveState, viewMode, generatingKey, persistDraft]);

  // Guard against accidental refresh/close while changes are still saving or waiting
  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (dirtyRef.current || saveStateRef.current === 'waiting' || saveStateRef.current === 'saving') {
        const cur = latestDraftRef.current;
        if (cur) saveDraft(`rpp_${cur.id}`, cur);
        event.preventDefault();
        event.returnValue = '';
      }
    };
    const handlePageHide = () => {
      if (dirtyRef.current && latestDraftRef.current) {
        saveDraft(`rpp_${latestDraftRef.current.id}`, latestDraftRef.current);
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, []);

  // Flush unsaved edits on unmount instead of discarding the debounce timer
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
      if (dirtyRef.current && latestDraftRef.current && !savingRef.current) {
        const pending = latestDraftRef.current;
        saveDraft(`rpp_${pending.id}`, pending);
        if (mode !== 'cloud' || auth.currentUser) {
          const synced = syncRpmToFlatLessonPlanFields({
            ...pending,
            version: Math.max(1, pending.version || 1),
            updatedAt: new Date().toISOString(),
          });
          void onSaveRppRef.current(synced, 'Simpan otomatis sebelum keluar halaman', {
            silent: true,
            skipRevision: true,
          });
        }
      }
    };
  }, [mode]);

  const buildAiContext = useCallback((): RppModuleGenContext | null => {
    if (!draft) return null;
    const design = draft.rpmData?.learningDesign;
    const selectedModel: RpmModelKey = design?.selectedModel || 'PBL';
    const meetingCount = Math.max(1, Math.round(Number(draft.meetingCount) || 1));
    const fallbackMinPerJp = Math.max(10, Math.round(Number(draft.minutesPerJp) || defaultMinutesPerJp));
    const fallbackJpPerMeet = Math.max(
      1,
      Math.round(Number(draft.rpmData?.jpPerMeeting) || ((Number(draft.jpCount) || 2) / meetingCount) || 2),
    );
    const meetingSchedules = buildMeetingSchedules(
      meetingCount,
      fallbackJpPerMeet,
      fallbackMinPerJp,
      draft.rpmData?.meetingSchedules,
    );
    const scheduleSummary = summarizeMeetingSchedules(meetingSchedules);
    const totalJp = scheduleSummary.totalJp;
    const totalMinutes = scheduleSummary.totalMinutes;
    const jpPerMeeting = scheduleSummary.avgJpPerMeeting;
    const minutesPerJp = scheduleSummary.firstMinutesPerJp;
    const stim = draft.rpmData?.stimulus;
    const hasStimulus = hasStimulusPayload(stim) || Boolean(stim?.title?.trim() || stim?.brief?.trim());
    return {
      subject: draft.subject,
      phase: draft.phase,
      className: draft.className || '',
      semester: draft.semester,
      academicYear: draft.academicYear,
      element: draft.element || '',
      cpText: design?.cpTextSnapshot || selectedElementOption?.cpText || '',
      materialNames: draft.materialNames || [],
      materialDescription: draft.rpmData?.materialDescription || '',
      tps: selectedTps.map((t) => ({
        id: t.id,
        code: t.code,
        description: t.description,
        indicators: t.indicators,
      })),
      atpSteps: selectedAtpSteps.map((a) => ({
        id: a.id,
        label: a.label,
        element: a.element,
        ...(a.tpCodes?.length ? { tpCodes: a.tpCodes } : {}),
        ...(a.estimatedJp ? { estimatedJp: a.estimatedJp } : {}),
      })),
      jpCount: totalJp,
      jpPerMeeting,
      minutesPerJp,
      totalMinutes,
      meetingCount,
      ...(meetingCount >= 2 ? { meetingSchedules } : {}),
      meetingLabel: draft.meetingNumber,
      stimulus: hasStimulus && stim
        ? {
            title: (stim.title || '').trim(),
            brief: (stim.brief || '').trim(),
            content: buildStimulusSummaryForAi(stim),
          }
        : undefined,
      selectedModel,
      customModelName: design?.customModelName,
      graduateDimensions: draft.graduateDimensions || [],
      teacherNotes: draft.notes,
      existingDesign: draft.rpmData?.learningDesign,
      existingExperience: draft.rpmData?.learningExperience,
      existingAssessment: draft.rpmData?.assessmentModule,
      existingLkpd: draft.rpmData?.lkpd,
      existingRubric: draft.rpmData?.rubric,
      ...(lkpdTeacherBrief.trim() ? { lkpdTeacherBrief: lkpdTeacherBrief.trim() } : {}),
      ...(lkpdPreferredApproach.trim() ? { lkpdPreferredApproach: lkpdPreferredApproach.trim() } : {}),
      ...(sanitizeLkpdSystemInstruction(lkpdSystemInstruction)
        ? { lkpdSystemInstruction: sanitizeLkpdSystemInstruction(lkpdSystemInstruction) }
        : {}),
    };
  }, [draft, defaultMinutesPerJp, selectedElementOption, selectedTps, selectedAtpSteps, lkpdTeacherBrief, lkpdPreferredApproach, lkpdSystemInstruction]);

  const applyModuleResult = useCallback(
    async (
      moduleKey: Exclude<RpmModuleKey, 'identity'>,
      engine: 'ai' | 'local',
      result: unknown,
    ) => {
      const baseDraft = latestDraftRef.current || draft;
      if (!baseDraft) return;
      const labels: Record<string, string> = {
        design: 'Desain Pembelajaran',
        experience: 'Pengalaman Belajar',
        assessment: 'Asesmen Pembelajaran',
        lkpd: 'LKPD',
        rubric: 'Rubrik Penilaian',
        alignment: 'Validasi Keselarasan',
      };
      const rpmPrev: RpmModularData = baseDraft.rpmData || {};
      const snapshotToSave =
        moduleKey === 'design'
          ? rpmPrev.learningDesign
          : moduleKey === 'experience'
            ? rpmPrev.learningExperience
            : moduleKey === 'assessment'
              ? rpmPrev.assessmentModule
              : moduleKey === 'lkpd'
                ? rpmPrev.lkpd
                : moduleKey === 'rubric'
                  ? rpmPrev.rubric
                  : rpmPrev.alignmentReport;

      let nextRpm: RpmModularData = snapshotToSave
        ? pushModuleHistory(
            rpmPrev,
            moduleKey,
            rpmPrev.moduleMeta?.[moduleKey]?.engine || 'manual',
            `Versi sebelum regenerate (${labels[moduleKey]})`,
            snapshotToSave,
          )
        : { ...rpmPrev };

      try {
        if (!result || typeof result !== 'object') {
          notify('error', `Hasil AI untuk modul ${labels[moduleKey]} kosong atau tidak valid. Silakan coba Generate Ulang.`);
          return;
        }
        const obj = result as Record<string, unknown>;
        if (moduleKey === 'design') {
          const d = obj as unknown as RpmLearningDesign;
          nextRpm.learningDesign = {
            ...d,
            recommendedDimensions: Array.isArray(d.recommendedDimensions) ? d.recommendedDimensions : [],
            atpSteps: rpmPrev.learningDesign?.atpSteps || [],
            cpTextSnapshot: d.cpTextSnapshot || selectedElementOption?.cpText || '',
          };
        } else if (moduleKey === 'experience') {
          const e = obj as unknown as Partial<RpmLearningExperience>;
          const ensurePhase = (
            phase: RpmLearningExperience['memahami'] | undefined,
            title: string,
            subtitle: string,
            principleFocus: string,
          ) => ({
            title: phase?.title || title,
            subtitle: phase?.subtitle || subtitle,
            principleFocus: phase?.principleFocus || principleFocus,
            steps: Array.isArray(phase?.steps) ? phase.steps : [],
          });
          const activeSchedules =
            Array.isArray(rpmPrev.meetingSchedules) && rpmPrev.meetingSchedules.length >= 2
              ? rpmPrev.meetingSchedules
              : undefined;
          const rawMeetings = Array.isArray(e.meetingExperiences) ? e.meetingExperiences : [];
          const meetingExperiences =
            rawMeetings.length >= 2
              ? rawMeetings.map((m, idx) => ({
                  meetingNumber: Math.max(1, Math.round(Number(m?.meetingNumber) || idx + 1)),
                  title: String(m?.title ?? `Pertemuan ${idx + 1}`).trim(),
                  focusTp: String(m?.focusTp ?? '').trim() || undefined,
                  targetMinutes:
                    activeSchedules?.[idx]?.targetMinutes ||
                    Math.max(20, Math.round(Number(m?.targetMinutes) || 0)) ||
                    undefined,
                  memahami: ensurePhase(m?.memahami, 'Memahami (Pendahuluan)', 'Menghadirkan kesadaran penuh dan kesiapan belajar', 'Mindful & Meaningful'),
                  mengaplikasi: ensurePhase(m?.mengaplikasi, 'Mengaplikasi (Kegiatan Inti)', 'Penerapan sintaks pembelajaran', 'Meaningful & Joyful'),
                  merefleksi: ensurePhase(m?.merefleksi, 'Merefleksi (Penutup)', 'Penguatan makna dan refleksi diri', 'Mindful & Joyful'),
                }))
              : undefined;
          const firstMeeting = meetingExperiences?.[0];
          const rawExperience: RpmLearningExperience = {
            memahami: firstMeeting
              ? firstMeeting.memahami
              : ensurePhase(e.memahami, 'Memahami (Pendahuluan)', 'Menghadirkan kesadaran penuh dan kesiapan belajar', 'Mindful & Meaningful'),
            mengaplikasi: firstMeeting
              ? firstMeeting.mengaplikasi
              : ensurePhase(e.mengaplikasi, 'Mengaplikasi (Kegiatan Inti)', 'Penerapan sintaks pembelajaran', 'Meaningful & Joyful'),
            merefleksi: firstMeeting
              ? firstMeeting.merefleksi
              : ensurePhase(e.merefleksi, 'Merefleksi (Penutup)', 'Penguatan makna dan refleksi diri', 'Mindful & Joyful'),
            ...(meetingExperiences ? { meetingExperiences } : {}),
            teacherReflection: String(e.teacherReflection ?? ''),
            remedialEnrichment: String(e.remedialEnrichment ?? ''),
          };
          nextRpm.learningExperience = normalizeExperienceMinutes(
            rawExperience,
            baseDraft.totalMinutes || 80,
            activeSchedules,
          );
        } else if (moduleKey === 'assessment') {
          const a = obj as unknown as Partial<RpmAssessmentModule>;
          const cleanAtpAnalyses = Array.isArray(a.atpAnalyses)
            ? a.atpAnalyses
                .map((item, idx) => ({
                  atpNumber: Math.max(1, Math.round(Number(item?.atpNumber) || idx + 1)),
                  atpLabel: String(item?.atpLabel ?? '').trim(),
                  ...(Array.isArray(item?.linkedTpCodes) && item.linkedTpCodes.length > 0
                    ? { linkedTpCodes: item.linkedTpCodes.map((c) => String(c ?? '').trim()).filter(Boolean) }
                    : {}),
                  keywords: (Array.isArray(item?.keywords) ? item.keywords : [])
                    .map((k) => String(k ?? '').trim())
                    .filter(Boolean)
                    .slice(0, 8),
                  cognitiveAction: String(item?.cognitiveAction ?? '').trim(),
                  alignedAssessmentFocus: String(item?.alignedAssessmentFocus ?? '').trim(),
                  recommendedInstrument: String(item?.recommendedInstrument ?? '').trim(),
                }))
                .filter((item) => item.atpLabel || item.keywords.length > 0)
            : [];
          nextRpm.assessmentModule = {
            tpAnalyses: Array.isArray(a.tpAnalyses) ? a.tpAnalyses : [],
            ...(cleanAtpAnalyses.length > 0 ? { atpAnalyses: cleanAtpAnalyses } : {}),
            diagnostic: {
              summary: String(a.diagnostic?.summary ?? ''),
              questions: (Array.isArray(a.diagnostic?.questions) ? a.diagnostic.questions : []).map((q) => ({
                question: String(q?.question ?? ''),
                purpose: String(q?.purpose ?? ''),
                observedAspect: String(q?.observedAspect ?? ''),
                interpretation: String(q?.interpretation ?? ''),
                ...(String(q?.atpKeywordFocus ?? '').trim()
                  ? { atpKeywordFocus: String(q.atpKeywordFocus).trim() }
                  : {}),
              })),
            },
            formative: {
              summary: String(a.formative?.summary ?? ''),
              technique: String(a.formative?.technique ?? ''),
              observations: (Array.isArray(a.formative?.observations) ? a.formative.observations : []).map((o) => ({
                aspect: String(o?.aspect ?? ''),
                indicator: String(o?.indicator ?? ''),
                technique: String(o?.technique ?? ''),
                evidenceExample: String(o?.evidenceExample ?? ''),
                followUpAction: String(o?.followUpAction ?? ''),
                ...(String(o?.atpKeywordFocus ?? '').trim()
                  ? { atpKeywordFocus: String(o.atpKeywordFocus).trim() }
                  : {}),
              })),
            },
            summative: {
              alignedType: String(a.summative?.alignedType ?? ''),
              rationale: String(a.summative?.rationale ?? ''),
              instrumentTitle: String(a.summative?.instrumentTitle ?? ''),
              instructions: String(a.summative?.instructions ?? ''),
              tasks: Array.isArray(a.summative?.tasks) ? a.summative.tasks : [],
              expectedProduct: String(a.summative?.expectedProduct ?? ''),
              answerKeyOrCriteria: String(a.summative?.answerKeyOrCriteria ?? ''),
            },
          };
        } else if (moduleKey === 'lkpd') {
          const normalizeSingleLkpd = (raw: Partial<RpmLkpdModule>, fallbackNum?: number): RpmLkpdModule => {
            const cols = Array.isArray(raw.workspaceTable?.columns)
              ? raw.workspaceTable.columns.map((c) => String(c ?? '').trim()).filter(Boolean)
              : [];
            const savedGuidance = String(raw.teacherGuidance ?? lkpdTeacherBrief ?? '').trim();
            return {
              ...(fallbackNum || raw.meetingNumber ? { meetingNumber: Number(raw.meetingNumber) || fallbackNum } : {}),
              ...(raw.activityFormat ? { activityFormat: String(raw.activityFormat).trim() } : {}),
              ...(raw.approach ? { approach: String(raw.approach).trim() } : {}),
              ...(Number.isFinite(Number(raw.estimatedMinutes)) && Number(raw.estimatedMinutes) > 0
                ? { estimatedMinutes: Math.round(Number(raw.estimatedMinutes)) }
                : {}),
              ...(savedGuidance ? { teacherGuidance: savedGuidance } : {}),
              ...(raw.creativeWorkspacePrompt ? { creativeWorkspacePrompt: String(raw.creativeWorkspacePrompt).trim() } : {}),
              title: String(raw.title ?? (fallbackNum ? `LKPD Pertemuan ${fallbackNum}` : 'LKPD')),
              subtitle: String(raw.subtitle ?? ''),
              objective: String(raw.objective ?? ''),
              studentInstructions: Array.isArray(raw.studentInstructions) ? raw.studentInstructions : [],
              toolsAndMaterials: Array.isArray(raw.toolsAndMaterials) ? raw.toolsAndMaterials : [],
              stimulusText: String(raw.stimulusText ?? ''),
              activitySteps: Array.isArray(raw.activitySteps) ? raw.activitySteps : [],
              tasks: Array.isArray(raw.tasks)
                ? raw.tasks.map((t, idx) => ({
                    number: Math.max(1, Number(t?.number) || idx + 1),
                    ...(t?.cognitiveLevel ? { cognitiveLevel: String(t.cognitiveLevel).trim() } : {}),
                    prompt: String(t?.prompt ?? ''),
                    ...(t?.responseHint ? { responseHint: String(t.responseHint).trim() } : {}),
                    ...(t?.answerSpace ? { answerSpace: String(t.answerSpace).trim() } : {}),
                    ...(t?.successNote ? { successNote: String(t.successNote).trim() } : {}),
                  }))
                : [],
              workspaceTable:
                cols.length > 0 && raw.workspaceTable
                  ? {
                      title: String(raw.workspaceTable.title ?? 'Tabel Kerja Peserta Didik'),
                      columns: cols,
                      rows: toFirestoreSafeTableRows(raw.workspaceTable.rows),
                    }
                  : { title: '', columns: [], rows: [] },
              ...(Array.isArray(raw.successCriteria) && raw.successCriteria.length > 0
                ? { successCriteria: raw.successCriteria.map((x) => String(x ?? '').trim()).filter(Boolean) }
                : {}),
              ...(raw.scaffoldingHint ? { scaffoldingHint: String(raw.scaffoldingHint).trim() } : {}),
              ...(Array.isArray(raw.qualityChecklist) && raw.qualityChecklist.length > 0
                ? { qualityChecklist: raw.qualityChecklist.map((x) => String(x ?? '').trim()).filter(Boolean).slice(0, 8) }
                : {}),
              expectedProduct: String(raw.expectedProduct ?? ''),
              studentReflection: Array.isArray(raw.studentReflection) ? raw.studentReflection : [],
            };
          };
          const lkpdRaw = obj as unknown as Partial<RpmLkpdModule>;
          const rawList = Array.isArray(lkpdRaw.meetingLkpds) ? lkpdRaw.meetingLkpds : [];
          if (rawList.length >= 2) {
            const meetingLkpds = rawList.map((item, idx) => normalizeSingleLkpd(item || {}, idx + 1));
            nextRpm.lkpd = {
              ...meetingLkpds[0],
              meetingLkpds,
            };
          } else {
            nextRpm.lkpd = normalizeSingleLkpd(lkpdRaw);
          }
        } else if (moduleKey === 'rubric') {
          const r = obj as unknown as Partial<RpmRubricModule>;
          nextRpm.rubric = {
            scoreFormulaNote: String(r.scoreFormulaNote ?? 'Nilai akhir = (Skor perolehan / Skor maksimal) × 100.'),
            lkpdRubricTitle: String(r.lkpdRubricTitle ?? 'Rubrik Penilaian LKPD'),
            lkpdCriteria: Array.isArray(r.lkpdCriteria) ? r.lkpdCriteria : [],
            includePresentationRubric: Boolean(r.includePresentationRubric),
            presentationRationale: String(r.presentationRationale ?? ''),
            presentationCriteria: Array.isArray(r.presentationCriteria) ? r.presentationCriteria : [],
            teacherScoringNotes: r.teacherScoringNotes ? String(r.teacherScoringNotes) : undefined,
          };
        } else if (moduleKey === 'alignment') {
          const al = obj as unknown as Partial<RpmAlignmentReport>;
          nextRpm.alignmentReport = {
            overallStatus: al.overallStatus || 'Perlu perbaikan',
            overallScorePercent: Number(al.overallScorePercent) || 0,
            summary: String(al.summary ?? ''),
            checks: Array.isArray(al.checks) ? al.checks : [],
            checkedAt: al.checkedAt || new Date().toISOString(),
            engine: 'ai',
          };
        }
      } catch (err) {
        notify(
          'error',
          `Format hasil AI untuk modul ${labels[moduleKey]} tidak lengkap (${err instanceof Error ? err.message : 'kesalahan format'}). Draf lama tetap aman — silakan tekan Generate Ulang.`,
        );
        return;
      }

      nextRpm = {
        ...nextRpm,
        moduleMeta: {
          ...(nextRpm.moduleMeta || {}),
          [moduleKey]: {
            ...(nextRpm.moduleMeta?.[moduleKey] || {}),
            updatedAt: new Date().toISOString(),
            engine,
          },
        },
      };

      const nextPlan: LessonPlan = { ...baseDraft, rpmData: nextRpm };
      editVersionRef.current += 1;
      latestDraftRef.current = nextPlan;
      saveDraft(`rpp_${nextPlan.id}`, nextPlan);
      setDraft(nextPlan);
      const ok = await persistDraft(
        nextPlan,
        `${engine === 'ai' ? 'AI Gemini' : 'Mode Lokal'} memperbarui modul ${labels[moduleKey]}`,
        { silent: true },
      );
      if (ok) {
        notify(
          'success',
          engine === 'ai'
            ? `Modul ${labels[moduleKey]} berhasil dihasilkan AI dan disimpan.`
            : `Modul ${labels[moduleKey]} disusun via Mode Lokal (Gratis) dan disimpan.`,
        );
      } else {
        notify(
          'error',
          `Modul ${labels[moduleKey]} sudah dibuat di editor & cadangan perangkat, namun belum tersimpan ke database. Periksa pesan error di bagian atas lalu tekan Coba Simpan Lagi.`,
        );
      }
    },
    [draft, notify, persistDraft, selectedElementOption],
  );

  const handleGenerateModule = useCallback(
    async (moduleKey: Exclude<RpmModuleKey, 'identity'>) => {
      const ctx = buildAiContext();
      if (!ctx || ctx.tps.length === 0) {
        notify('error', 'Pilih minimal 1 Tujuan Pembelajaran (TP) pada tahap 1 terlebih dahulu.');
        setActiveStage('source');
        return;
      }
      setGeneratingKey(moduleKey);
      setElapsedSec(0);
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const modelSpec = getLearningModelSpec(ctx.selectedModel);
        const apiRes = await runTpAtpAsyncJob<unknown>(
          '/api/rpp/generate-module/start',
          {
            module: moduleKey,
            context: {
              ...ctx,
              modelSyntax: modelSpec.syntax,
              requestNonce: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
            },
          },
          (sec) => setElapsedSec(sec),
          controller.signal,
        );
        if (apiRes.ok) {
          await applyModuleResult(moduleKey, 'ai', apiRes.data);
        } else {
          notify(
            'error',
            `Gagal menghasilkan modul via AI real-time: ${apiRes.error || 'Layanan AI tidak merespons.'}`,
          );
        }
      } catch (err) {
        if ((err as { name?: string })?.name !== 'AbortError') {
          notify(
            'error',
            err instanceof Error
              ? `Gagal menghubungi AI Gemini: ${err.message}`
              : 'Gagal menghubungi layanan AI Gemini.',
          );
        }
      } finally {
        setGeneratingKey(null);
        setElapsedSec(0);
      }
    },
    [applyModuleResult, buildAiContext, notify],
  );

  const handleSaveSingleModule = async (moduleKey: RpmModuleKey, label: string) => {
    const baseDraft = latestDraftRef.current || draft;
    if (!baseDraft) return;
    const prevRpm = baseDraft.rpmData || {};
    const snap =
      moduleKey === 'design'
        ? prevRpm.learningDesign
        : moduleKey === 'experience'
          ? prevRpm.learningExperience
          : moduleKey === 'assessment'
            ? prevRpm.assessmentModule
            : moduleKey === 'lkpd'
              ? prevRpm.lkpd
              : moduleKey === 'rubric'
                ? prevRpm.rubric
                : moduleKey === 'alignment'
                  ? prevRpm.alignmentReport
                  : undefined;

    const nextRpm = snap
      ? pushModuleHistory(prevRpm, moduleKey, 'manual', `Simpan manual ${label}`, snap)
      : prevRpm;
    const nextPlan: LessonPlan = { ...baseDraft, rpmData: nextRpm };
    editVersionRef.current += 1;
    latestDraftRef.current = nextPlan;
    saveDraft(`rpp_${nextPlan.id}`, nextPlan);
    setDraft(nextPlan);
    setIsEditingMap((m) => ({ ...m, [moduleKey]: false }));
    const ok = await persistDraft(nextPlan, `Menyimpan modul ${label}`, { silent: true });
    if (ok) {
      notify('success', `Modul ${label} disimpan.`);
    } else {
      notify('error', `Modul ${label} belum tersimpan ke database. Draf lokal tetap aman — silakan tekan Coba Simpan Lagi.`);
    }
  };

  const handleResetSingleModule = async (moduleKey: Exclude<RpmModuleKey, 'identity'>, label: string) => {
    const baseDraft = latestDraftRef.current || draft;
    if (!baseDraft) return;
    const nextRpm: RpmModularData = { ...(baseDraft.rpmData || {}) };
    if (moduleKey === 'design') {
      nextRpm.learningDesign = createEmptyRpmData({
        schoolName: nextRpm.schoolName || user.schoolName,
        teacherName: nextRpm.teacherName || user.fullName,
        totalMinutes: baseDraft.totalMinutes || 80,
      }).learningDesign;
    } else if (moduleKey === 'experience') {
      nextRpm.learningExperience = buildEmptyExperienceForModel(
        nextRpm.learningDesign?.selectedModel || 'PBL',
        baseDraft.totalMinutes || 80,
        selectedTps.map((t) => t.code),
      );
    } else if (moduleKey === 'assessment') {
      delete nextRpm.assessmentModule;
    } else if (moduleKey === 'lkpd') {
      delete nextRpm.lkpd;
    } else if (moduleKey === 'rubric') {
      delete nextRpm.rubric;
    } else if (moduleKey === 'alignment') {
      delete nextRpm.alignmentReport;
    }
    const nextPlan: LessonPlan = { ...baseDraft, rpmData: nextRpm };
    editVersionRef.current += 1;
    latestDraftRef.current = nextPlan;
    saveDraft(`rpp_${nextPlan.id}`, nextPlan);
    setDraft(nextPlan);
    const ok = await persistDraft(nextPlan, `Reset modul ${label}`, { silent: true });
    if (ok) {
      notify('info', `Modul ${label} direset. Modul lainnya tetap aman.`);
    } else {
      notify('error', `Modul ${label} direset di editor, namun belum tersimpan ke database.`);
    }
  };

  const handleRestoreVersion = async (
    moduleKey: Exclude<RpmModuleKey, 'identity'>,
    entry: RpmModuleHistoryEntry,
  ) => {
    const baseDraft = latestDraftRef.current || draft;
    if (!baseDraft) return;
    const nextRpm: RpmModularData = { ...(baseDraft.rpmData || {}) };
    if (moduleKey === 'design') nextRpm.learningDesign = entry.snapshot as RpmLearningDesign;
    if (moduleKey === 'experience') nextRpm.learningExperience = entry.snapshot as RpmLearningExperience;
    if (moduleKey === 'assessment') nextRpm.assessmentModule = entry.snapshot as RpmAssessmentModule;
    if (moduleKey === 'lkpd') {
      const lkpdSnap = entry.snapshot as RpmLkpdModule;
      nextRpm.lkpd = lkpdSnap?.workspaceTable
        ? {
            ...lkpdSnap,
            workspaceTable: {
              ...lkpdSnap.workspaceTable,
              rows: toFirestoreSafeTableRows(lkpdSnap.workspaceTable.rows),
            },
          }
        : lkpdSnap;
    }
    if (moduleKey === 'rubric') nextRpm.rubric = entry.snapshot as RpmRubricModule;
    if (moduleKey === 'alignment') nextRpm.alignmentReport = entry.snapshot as RpmAlignmentReport;
    const nextPlan: LessonPlan = { ...baseDraft, rpmData: nextRpm };
    editVersionRef.current += 1;
    latestDraftRef.current = nextPlan;
    saveDraft(`rpp_${nextPlan.id}`, nextPlan);
    setDraft(nextPlan);
    const ok = await persistDraft(nextPlan, `Memulihkan versi modul ${moduleKey}`, { silent: true });
    if (ok) {
      notify('success', 'Versi modul sebelumnya berhasil dipulihkan.');
    } else {
      notify('error', 'Versi dipulihkan di editor, namun belum tersimpan ke database.');
    }
  };

  if (viewMode === 'dashboard' || !draft) {
    return (
      <div className="space-y-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Filter Semester RPP:
            </span>
            <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              {([
                { key: 'Ganjil' as const, label: 'Ganjil', count: semesterCounts.ganjil },
                { key: 'Genap' as const, label: 'Genap', count: semesterCounts.genap },
                { key: 'ALL' as const, label: 'Semua', count: semesterCounts.total },
              ]).map((opt) => {
                const active = semesterFilter === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => {
                      setSemesterFilter(opt.key);
                      if (opt.key === 'Ganjil' || opt.key === 'Genap') {
                        prevPropSemRef.current = opt.key;
                        onSemesterChange?.(opt.key);
                      }
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      active
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/70'
                    }`}
                  >
                    <span>{opt.label}</span>
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${
                        active
                          ? 'bg-white/20 text-white'
                          : 'bg-slate-200/80 dark:bg-slate-700 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {opt.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          {semesterFilter !== 'ALL' && (
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Menampilkan {filteredDashboardLessonPlans.length} dari {semesterCounts.total} RPP/RPM · Draf baru otomatis Semester <strong>{semesterFilter}</strong>
            </span>
          )}
        </div>

        <RppDashboard
          lessonPlans={filteredDashboardLessonPlans}
          onCreateNew={() => openEditor(createNewDraft(), 'source')}
          onEdit={(plan) => openEditor(plan, 'source')}
          onPreview={(plan) => openEditor(plan, 'preview')}
          onDuplicateNextMeeting={(plan) => void handleDuplicateNextMeeting(plan)}
          onArchive={(plan) => void onArchiveRpp(plan)}
          onSaveTemplate={(plan) => void onSaveTemplateFromRpp(plan)}
          onDelete={(id) => void onDeleteRpp(id)}
        />
      </div>
    );
  }

  const design = draft.rpmData?.learningDesign;
  const selectedModelKey: RpmModelKey = design?.selectedModel || 'PBL';
  const modelSpec = getLearningModelSpec(selectedModelKey);
  const stageIdx = STAGES.findIndex((s) => s.key === activeStage);
  const metaOf = (key: RpmModuleKey) => draft.rpmData?.moduleMeta?.[key];

  const toSavedAtpLink = (opt: ProtaAtpRppOption): RpmAtpLink => ({
    id: opt.id,
    label: opt.label,
    element: opt.element,
    ...(opt.tpCodes?.length ? { tpCodes: opt.tpCodes } : {}),
    ...(opt.estimatedJp !== undefined ? { estimatedJp: opt.estimatedJp } : {}),
  });

  const getAllowedProtaAtps = (
    prevPlan: LessonPlan,
    nextSelectedTps: LearningObjective[],
    nextElement: string | undefined,
  ): ProtaAtpRppOption[] => {
    if (nextSelectedTps.length === 0) return [];
    const schoolId = resolveSchoolId(user);
    return getProtaMatrixAtpsForRpp({
      userId: user.uid,
      schoolId,
      semester: prevPlan.semester,
      selectedElement: nextElement,
      selectedMaterialId: prevPlan.materialIds?.[0],
      selectedTps: nextSelectedTps,
      tpAtpMappings,
      curriculumPlans,
      tps,
      materials,
      effectiveWeeks,
      schoolCalendars: schoolCalendars.length > 0 ? schoolCalendars : activeCalendar ? [activeCalendar] : [],
      academicYear: prevPlan.academicYear,
      subject: autoSubject || prevPlan.subject,
      fallbackPhase: prevPlan.phase,
      fallbackClassName: prevPlan.className || '',
    }).options;
  };

  const toggleTpSelection = (tpId: string) => {
    mutateDraft((prev) => {
      const exists = prev.tpIds.includes(tpId);
      const nextTpIds = exists ? prev.tpIds.filter((id) => id !== tpId) : [...prev.tpIds, tpId];
      const nextSelectedTps = tps.filter((t) => nextTpIds.includes(t.id));
      const allowedAtps = getAllowedProtaAtps(
        prev,
        nextSelectedTps,
        selectedElementOption?.element || prev.element,
      );
      const prevAtps = prev.rpmData?.learningDesign?.atpSteps || [];
      const nextAtps =
        nextSelectedTps.length === 0
          ? []
          : allowedAtps.filter((opt) => isAtpItemSelected(opt, prevAtps)).map(toSavedAtpLink);
      return {
        ...prev,
        tpIds: nextTpIds,
        atpId: nextAtps[0]?.id,
        rpmData: {
          ...(prev.rpmData || {}),
          learningDesign: {
            ...(prev.rpmData?.learningDesign || { selectedModel: 'PBL' }),
            atpSteps: nextAtps,
          },
        },
      };
    });
  };

  const toggleAtpSelection = (atp: ProtaAtpRppOption) => {
    mutateDraft((prev) => {
      const current = prev.rpmData?.learningDesign?.atpSteps || [];
      const exists = isAtpItemSelected(atp, current);
      const nextAtps = exists
        ? connectedAtpOptions
            .filter(
              (opt) =>
                !(opt.id === atp.id && getAtpMatchKey(opt) === getAtpMatchKey(atp)) &&
                isAtpItemSelected(opt, current),
            )
            .map(toSavedAtpLink)
        : connectedAtpOptions
            .filter((opt) => opt.id === atp.id || isAtpItemSelected(opt, current))
            .map(toSavedAtpLink);
      return {
        ...prev,
        atpId: nextAtps[0]?.id,
        rpmData: {
          ...(prev.rpmData || {}),
          learningDesign: {
            ...(prev.rpmData?.learningDesign || { selectedModel: 'PBL' }),
            atpSteps: nextAtps,
          },
        },
      };
    });
  };

  const handleSelectAllAtps = () => {
    const savedList = connectedAtpOptions.map(toSavedAtpLink);
    mutateDraft((prev) => ({
      ...prev,
      atpId: savedList[0]?.id,
      rpmData: {
        ...(prev.rpmData || {}),
        learningDesign: {
          ...(prev.rpmData?.learningDesign || { selectedModel: 'PBL' }),
          atpSteps: savedList,
        },
      },
    }));
  };

  const handleClearAtps = () => {
    mutateDraft((prev) => ({
      ...prev,
      atpId: undefined,
      rpmData: {
        ...(prev.rpmData || {}),
        learningDesign: {
          ...(prev.rpmData?.learningDesign || { selectedModel: 'PBL' }),
          atpSteps: [],
        },
      },
    }));
  };

  const toggleDimension = (dimKey: string) => {
    mutateDraft((prev) => {
      const current = prev.graduateDimensions || [];
      const exists = current.includes(dimKey);
      return {
        ...prev,
        graduateDimensions: exists ? current.filter((d) => d !== dimKey) : [...current, dimKey],
      };
    });
  };

  const handleSelectModel = (modelKey: RpmModelKey) => {
    mutateDraft((prev) => {
      const nextDesign: RpmLearningDesign = {
        ...(prev.rpmData?.learningDesign || { selectedModel: modelKey }),
        selectedModel: modelKey,
      };
      const prevExp = prev.rpmData?.learningExperience;
      const hasFilledCore = prevExp?.mengaplikasi?.steps?.some((s) => s.teacherActivity.trim().length > 10);
      const nextExp = hasFilledCore
        ? prevExp
        : buildEmptyExperienceForModel(
            modelKey,
            prev.totalMinutes || 80,
            selectedTps.map((t) => t.code),
          );
      return {
        ...prev,
        rpmData: {
          ...(prev.rpmData || {}),
          learningDesign: nextDesign,
          learningExperience: nextExp,
        },
      };
    });
  };

  const applyMeetingSchedules = (
    prev: LessonPlan,
    schedules: ReturnType<typeof buildMeetingSchedules>,
  ): LessonPlan => {
    const summary = summarizeMeetingSchedules(schedules);
    const nextExp = prev.rpmData?.learningExperience
      ? normalizeExperienceMinutes(
          prev.rpmData.learningExperience,
          summary.totalMinutes,
          schedules,
        )
      : undefined;
    return {
      ...prev,
      meetingCount: summary.meetingCount,
      jpCount: summary.totalJp,
      minutesPerJp: summary.firstMinutesPerJp,
      totalMinutes: summary.totalMinutes,
      timeAllocation: summary.allocationLabel,
      rpmData: {
        ...(prev.rpmData || {}),
        jpPerMeeting: summary.avgJpPerMeeting,
        meetingSchedules: summary.meetingCount >= 2 ? schedules : undefined,
        learningExperience: nextExp,
      },
    };
  };

  const handleTimeChange = (jpPerMeeting: number, minutesPerJp: number, meetingCount?: number) => {
    mutateDraft((prev) => {
      const safeMeetings = Math.max(
        1,
        Math.min(20, Math.round(meetingCount ?? prev.meetingCount ?? 1) || 1),
      );
      const safeJpPerMeeting = Math.max(1, Math.min(20, Math.round(jpPerMeeting) || 1));
      const safeMin = Math.max(10, Math.min(120, Math.round(minutesPerJp) || 40));
      const prevMeetings = Math.max(1, Math.round(Number(prev.meetingCount) || 1));
      const schedules = buildMeetingSchedules(
        safeMeetings,
        safeJpPerMeeting,
        safeMin,
        safeMeetings !== prevMeetings ? prev.rpmData?.meetingSchedules : undefined,
      );
      return applyMeetingSchedules(prev, schedules);
    });
  };

  const handleMeetingScheduleChange = (
    meetingIndex: number,
    patch: { jp?: number; minutesPerJp?: number },
  ) => {
    mutateDraft((prev) => {
      const curMeetings = Math.max(1, Math.round(Number(prev.meetingCount) || 1));
      const fallbackMin = Math.max(10, Math.round(Number(prev.minutesPerJp) || defaultMinutesPerJp));
      const fallbackJp = Math.max(
        1,
        Math.round(Number(prev.rpmData?.jpPerMeeting) || ((Number(prev.jpCount) || 2) / curMeetings) || 2),
      );
      const current = buildMeetingSchedules(
        curMeetings,
        fallbackJp,
        fallbackMin,
        prev.rpmData?.meetingSchedules,
      );
      const updated = current.map((item, idx) => {
        if (idx !== meetingIndex) return item;
        const nextJp =
          patch.jp !== undefined
            ? Math.max(1, Math.min(20, Math.round(Number(patch.jp) || 1)))
            : item.jp;
        const nextMin =
          patch.minutesPerJp !== undefined
            ? Math.max(10, Math.min(120, Math.round(Number(patch.minutesPerJp) || fallbackMin)))
            : item.minutesPerJp;
        return {
          ...item,
          jp: nextJp,
          minutesPerJp: nextMin,
          targetMinutes: computeTotalMinutes(nextJp, nextMin),
        };
      });
      return applyMeetingSchedules(prev, updated);
    });
  };

  const handleApplyUniformMeetingSchedule = () => {
    mutateDraft((prev) => {
      const curMeetings = Math.max(1, Math.round(Number(prev.meetingCount) || 1));
      const fallbackMin = Math.max(10, Math.round(Number(prev.minutesPerJp) || defaultMinutesPerJp));
      const fallbackJp = Math.max(
        1,
        Math.round(Number(prev.rpmData?.jpPerMeeting) || ((Number(prev.jpCount) || 2) / curMeetings) || 2),
      );
      const current = buildMeetingSchedules(
        curMeetings,
        fallbackJp,
        fallbackMin,
        prev.rpmData?.meetingSchedules,
      );
      const first = current[0];
      const uniform = buildMeetingSchedules(curMeetings, first.jp, first.minutesPerJp);
      return applyMeetingSchedules(prev, uniform);
    });
  };

  const patchStimulus = (patch: Partial<RpmStimulus>) => {
    mutateDraft((prev) => {
      const existing = prev.rpmData?.stimulus;
      return {
        ...prev,
        rpmData: {
          ...(prev.rpmData || {}),
          stimulus: {
            type: existing?.type || 'text',
            title: existing?.title || '',
            brief: existing?.brief || '',
            content: existing?.content || '',
            ...(existing || {}),
            ...patch,
          },
        },
      };
    });
  };

  const handleUploadStimulusImage = async (file: File | null | undefined) => {
    if (!file) return;
    setUploadingStimulusImage(true);
    try {
      const dataUrl = await compressUploadedImageFile(file);
      mutateDraft((prev) => {
        const existing = prev.rpmData?.stimulus;
        const nextType: RpmStimulusType = existing?.type === 'comic' ? 'comic' : 'image';
        return {
          ...prev,
          rpmData: {
            ...(prev.rpmData || {}),
            stimulus: {
              ...(existing || {}),
              type: nextType,
              title: existing?.title || file.name.replace(/\.[^.]+$/, ''),
              brief: existing?.brief || '',
              content: existing?.content || '',
              imageDataUrl: dataUrl,
              imageAlt: existing?.imageAlt || existing?.title || file.name.replace(/\.[^.]+$/, ''),
              updatedAt: new Date().toISOString(),
              engine: 'manual',
            },
          },
        };
      });
      notify('success', 'Gambar stimulus berhasil diunggah dan dikompres otomatis.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mengunggah gambar stimulus.');
    } finally {
      setUploadingStimulusImage(false);
      if (stimulusFileInputRef.current) {
        stimulusFileInputRef.current.value = '';
      }
    }
  };

  const handleGenerateStimulus = async () => {
    const base = latestDraftRef.current || draft;
    if (!base) return;
    const stim = base.rpmData?.stimulus;
    const stimulusType = getStimulusType(stim);
    const title = (stim?.title || '').trim();
    const brief = (stim?.brief || '').trim();
    if (!title && !brief) {
      notify('error', 'Isi judul atau gambaran singkat stimulus terlebih dahulu.');
      return;
    }
    setGeneratingStimulus(true);
    try {
      const apiRes = await runTpAtpAsyncJob<{
        type?: RpmStimulusType;
        content?: string;
        imageAlt?: string;
        svgMarkup?: string;
        chartData?: RpmStimulusChartData;
        comicData?: RpmStimulusComicData;
      }>('/api/rpp/generate-stimulus/start', {
        title,
        brief,
        stimulusType,
        chartType: stimulusType === 'chart' && preferredChartType !== 'auto' ? preferredChartType : undefined,
        artStyle: stimulusType === 'image' || stimulusType === 'comic' ? preferredArtStyle : undefined,
        subject: base.subject,
        className: base.className || '',
        materialNames: base.materialNames || [],
        tps: selectedTps.map((t) => ({ code: t.code, description: t.description })),
        atpSteps: selectedAtpSteps.map((a) => ({
          label: a.label,
          element: a.element,
          tpCodes: a.tpCodes,
        })),
      });

      if (!apiRes.ok || !apiRes.data) {
        notify(
          'error',
          `Gagal membuat stimulus AI: ${apiRes.ok ? 'Respons kosong.' : apiRes.error}`,
        );
        return;
      }

      const d = apiRes.data;
      const now = new Date().toISOString();
      if (stimulusType === 'chart' && d.chartData?.points?.length) {
        const cleanChart = normalizeChartData(d.chartData);
        patchStimulus({
          type: 'chart',
          title: title || cleanChart.title || 'Grafik Data Stimulus',
          content: String(d.content ?? '').trim(),
          chartData: cleanChart,
          updatedAt: now,
          engine: 'ai',
        });
        notify('success', 'Stimulus grafik berhasil dibuat oleh AI Gemini.');
      } else if (stimulusType === 'comic' && Array.isArray(d.comicData?.panels) && d.comicData.panels.length > 0) {
        const cleanPanels = d.comicData.panels.slice(0, 6).map((p, idx) => {
          const rawPanel = p as unknown as { svgMarkup?: string; imageDataUrl?: string };
          const safePanelImg = rawPanel.svgMarkup
            ? svgToSafeDataUrl(String(rawPanel.svgMarkup))
            : rawPanel.imageDataUrl && /^data:image\//i.test(rawPanel.imageDataUrl)
              ? rawPanel.imageDataUrl
              : '';
          return {
            panelNumber: Math.max(1, Math.round(Number(p.panelNumber) || idx + 1)),
            setting: String(p.setting ?? '').trim(),
            characters: String(p.characters ?? '').trim(),
            visualDescription: String(p.visualDescription ?? '').trim(),
            ...(safePanelImg ? { imageDataUrl: safePanelImg } : {}),
            caption: String(p.caption ?? '').trim() || undefined,
            bgColor: COMIC_PANEL_BACKGROUNDS[idx % COMIC_PANEL_BACKGROUNDS.length],
            dialogue: (Array.isArray(p.dialogue) ? p.dialogue : [])
              .slice(0, 4)
              .map((line) => ({
                speaker: String(line?.speaker ?? 'Tokoh').trim(),
                text: String(line?.text ?? '').trim(),
              }))
              .filter((line) => line.text),
          };
        });
        patchStimulus({
          type: 'comic',
          title: title || String(d.comicData.title ?? '').trim() || 'Komik Stimulus',
          content: String(d.content ?? '').trim(),
          comicData: {
            title: String(d.comicData.title ?? title).trim() || undefined,
            style: String(d.comicData.style ?? 'Ilustrasi Edukasi').trim() || undefined,
            panels: cleanPanels,
          },
          updatedAt: now,
          engine: 'ai',
        });
        const illustratedCount = cleanPanels.filter((panel) => Boolean(panel.imageDataUrl)).length;
        notify(
          'success',
          illustratedCount > 0
            ? `Stimulus komik bergambar (${illustratedCount}/${cleanPanels.length} panel) berhasil dibuat oleh AI.`
            : 'Stimulus komik berhasil dibuat oleh AI Gemini.',
        );
      } else if (stimulusType === 'image') {
        const safeSvgUrl = d.svgMarkup ? svgToSafeDataUrl(d.svgMarkup) : '';
        if (!safeSvgUrl && !String(d.content ?? '').trim()) {
          notify('error', 'AI belum menghasilkan ilustrasi yang valid. Coba ulang atau unggah gambar dari perangkat.');
          return;
        }
        patchStimulus({
          type: 'image',
          title: title || 'Ilustrasi Pembelajaran',
          content: String(d.content ?? '').trim(),
          ...(safeSvgUrl ? { imageDataUrl: safeSvgUrl } : {}),
          imageAlt: String(d.imageAlt ?? title).trim() || undefined,
          updatedAt: now,
          engine: 'ai',
        });
        notify('success', 'Ilustrasi gambar stimulus berhasil dibuat oleh AI Gemini.');
      } else if (String(d.content ?? '').trim()) {
        patchStimulus({
          type: 'text',
          title: title || 'Stimulus Pembelajaran',
          content: String(d.content ?? '').trim(),
          updatedAt: now,
          engine: 'ai',
        });
        notify('success', 'Stimulus teks berhasil dibuat oleh AI Gemini.');
      } else {
        notify('error', 'Gagal membuat stimulus AI: Respons kosong.');
      }
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? `Gagal menghubungi AI Gemini: ${err.message}` : 'Gagal membuat stimulus AI.',
      );
    } finally {
      setGeneratingStimulus(false);
    }
  };

  const handleSelectGradeLevel = (grade: GradeLevel) => {
    mutateDraft((prev) => {
      const currentMat = prev.materialIds?.[0]
        ? materials.find((m) => m.id === prev.materialIds?.[0]) || null
        : null;
      const matGrade = extractGradeLevel(currentMat?.className);
      const keepCurrentMat = Boolean(currentMat && (!matGrade || matGrade === grade));
      return {
        ...prev,
        classId: undefined,
        className: grade,
        phase: resolvePhaseFromGradeLevel(grade),
        ...(keepCurrentMat
          ? {}
          : {
              materialIds: [],
              materialNames: [],
              unitName: undefined,
              element: undefined,
              cpId: undefined,
              atpId: undefined,
              tpIds: [],
              rpmData: {
                ...(prev.rpmData || {}),
                materialDescription: '',
                learningDesign: {
                  ...(prev.rpmData?.learningDesign || { selectedModel: 'PBL' }),
                  cpTextSnapshot: '',
                  atpSteps: [],
                },
              },
            }),
      };
    });
  };

  const handleSelectMaterial = (mat: LearningMaterial) => {
    const matElements = getElementsForMaterial(mat, tpAtpMappings, tps);
    const singleElement = matElements.length === 1 ? matElements[0] : null;
    const matSubject = (mat.subject || '').trim();
    mutateDraft((prev) => ({
      ...prev,
      classId: undefined,
      className: currentGradeLevel,
      phase: resolvePhaseFromGradeLevel(currentGradeLevel),
      subject: matSubject || prev.subject || 'Belum Diatur',
      materialIds: [mat.id],
      materialNames: [mat.name],
      unitName: mat.name,
      title: `RPP/RPM ${matSubject ? `${matSubject}: ` : ''}${mat.name} — ${prev.meetingNumber || 'Pertemuan 1'}`,
      // Strictly clear previous element & TP selection when switching material so nothing leaks!
      element: singleElement ? singleElement.element : undefined,
      cpId: singleElement ? singleElement.cpId : undefined,
      atpId: undefined,
      tpIds: [],
      rpmData: {
        ...(prev.rpmData || {}),
        materialDescription: mat.description || '',
        learningDesign: {
          ...(prev.rpmData?.learningDesign || { selectedModel: 'PBL' }),
          cpTextSnapshot: singleElement ? singleElement.cpText : '',
          atpSteps: [],
        },
      },
    }));
  };

  const handleSelectElement = (opt: MaterialElementLink | null) => {
    mutateDraft((prev) => {
      if (!opt) {
        const nextTpIds = prev.tpIds.filter((id) => materialAllTps.some((tp) => tp.id === id));
        const nextSelectedTps = tps.filter((t) => nextTpIds.includes(t.id));
        const allowedAtps = getAllowedProtaAtps(prev, nextSelectedTps, undefined);
        const prevAtps = prev.rpmData?.learningDesign?.atpSteps || [];
        const nextAtps = allowedAtps.filter((a) => isAtpItemSelected(a, prevAtps)).map(toSavedAtpLink);
        return {
          ...prev,
          element: undefined,
          cpId: undefined,
          atpId: nextAtps[0]?.id,
          // Keep only TPs that actually belong to the selected material
          tpIds: nextTpIds,
          rpmData: {
            ...(prev.rpmData || {}),
            learningDesign: {
              ...(prev.rpmData?.learningDesign || { selectedModel: 'PBL' }),
              cpTextSnapshot: '',
              atpSteps: nextAtps,
            },
          },
        };
      }
      const allowedTpIds = new Set(opt.linkedTpIds);
      const nextTpIds = prev.tpIds.filter((id) => allowedTpIds.has(id));
      const nextSelectedTps = tps.filter((t) => nextTpIds.includes(t.id));
      const allowedAtps = getAllowedProtaAtps(prev, nextSelectedTps, opt.element);
      const prevAtps = prev.rpmData?.learningDesign?.atpSteps || [];
      const nextAtps = allowedAtps.filter((a) => isAtpItemSelected(a, prevAtps)).map(toSavedAtpLink);
      return {
        ...prev,
        element: opt.element,
        cpId: opt.cpId,
        atpId: nextAtps[0]?.id,
        // Drop any previously checked TP that does not belong to this element
        tpIds: nextTpIds,
        rpmData: {
          ...(prev.rpmData || {}),
          learningDesign: {
            ...(prev.rpmData?.learningDesign || { selectedModel: 'PBL' }),
            cpTextSnapshot: opt.cpText,
            atpSteps: nextAtps,
          },
        },
      };
    });
  };

  return (
    <div className="space-y-4">
      {/* Top Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shadow-sm">
        <div className="flex items-start gap-3 min-w-0">
          <button
            type="button"
            onClick={() => {
              if (dirtyRef.current && latestDraftRef.current) {
                void persistDraft(latestDraftRef.current, 'Simpan otomatis saat kembali ke daftar', {
                  silent: true,
                  skipRevision: true,
                }).finally(() => {
                  setViewMode('dashboard');
                });
              } else {
                setViewMode('dashboard');
              }
            }}
            className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 shrink-0 cursor-pointer"
            title="Kembali ke daftar RPP/RPM"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 truncate">{draft.title}</h2>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {autoSubject || draft.subject} · Fase {draft.phase} · Kelas {currentGradeLevel} · {draft.timeAllocation}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span
            className={`text-[11px] font-medium px-2.5 py-1 rounded-full inline-flex items-center gap-1.5 ${
              saveState === 'saving'
                ? 'bg-sky-50 text-sky-700'
                : saveState === 'saved'
                  ? 'bg-emerald-50 text-emerald-700'
                  : saveState === 'error'
                    ? 'bg-rose-50 text-rose-700'
                    : saveState === 'waiting'
                      ? 'bg-amber-50 text-amber-700'
                      : 'bg-slate-100 text-slate-600'
            }`}
          >
            {saveState === 'saving' ? (
              <>
                <Loader2 className="w-3 h-3 animate-spin" />
                <span>Menyimpan...</span>
              </>
            ) : saveState === 'saved' ? (
              <>
                <Check className="w-3 h-3 text-emerald-600" />
                <span>Tersimpan otomatis</span>
              </>
            ) : saveState === 'error' ? (
              <>
                <AlertTriangle className="w-3 h-3 text-rose-600" />
                <span>Gagal menyimpan</span>
              </>
            ) : saveState === 'waiting' ? (
              <span>Menunggu penyimpanan</span>
            ) : (
              <span>Belum ada perubahan</span>
            )}
          </span>

          {saveState === 'error' && (
            <button
              type="button"
              onClick={() => void persistDraft(latestDraftRef.current || draft, 'Coba simpan ulang RPP/RPM')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Coba Simpan Lagi</span>
            </button>
          )}

          <select
            value={draft.status}
            onChange={(e) => {
              const nextStatus = e.target.value as AdminDocStatus;
              const base = latestDraftRef.current || draft;
              const nextPlan: LessonPlan = {
                ...base,
                status: nextStatus,
                updatedAt: new Date().toISOString(),
              };
              editVersionRef.current += 1;
              dirtyRef.current = true;
              latestDraftRef.current = nextPlan;
              saveDraft(`rpp_${nextPlan.id}`, nextPlan);
              setDraft(nextPlan);
              setSaveError(null);
              const label =
                nextStatus === 'final'
                  ? 'Final / Disetujui'
                  : nextStatus === 'review'
                    ? 'Siap Ditinjau'
                    : nextStatus === 'needs_update'
                      ? 'Perlu Revisi'
                      : 'Draf';
              void persistDraft(nextPlan, `Mengubah status RPP menjadi ${label}`);
            }}
            className="px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-700"
          >
            <option value="draft">Status: Draf</option>
            <option value="review">Status: Siap Ditinjau</option>
            <option value="needs_update">Status: Perlu Revisi</option>
            <option value="final">Status: Final / Disetujui</option>
          </select>

          {draft.driveSyncStatus === 'synced' && draft.driveWebViewLink ? (
            <a
              href={draft.driveWebViewLink}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 inline-flex items-center gap-1 hover:bg-emerald-100"
              title="Buka dokumen RPP di Google Drive resmi sekolah"
            >
              <Cloud className="w-3 h-3" />
              <span>Drive</span>
              <ExternalLink className="w-2.5 h-2.5" />
            </a>
          ) : draft.driveSyncStatus === 'pending_drive' ? (
            <span
              className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200 inline-flex items-center gap-1"
              title="Tersimpan aman; Admin dapat menyinkronkan ke 1 Drive resmi sekolah dari Panel Admin → Simpan Data"
            >
              <Cloud className="w-3 h-3" />
              <span>Antre Drive</span>
            </span>
          ) : draft.driveSyncStatus === 'error' ? (
            <span
              className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200 inline-flex items-center gap-1"
              title="Unggah ke Drive belum berhasil; data tetap aman di draf lokal"
            >
              <Cloud className="w-3 h-3" />
              <span>Gagal Drive</span>
            </span>
          ) : schoolBackupConfig?.driveConnected ? (
            <span
              className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 inline-flex items-center gap-1"
              title={`Terhubung ke Drive sekolah (${schoolBackupConfig.driveAccountEmail || 'resmi'})`}
            >
              <Cloud className="w-3 h-3" />
              <span>Drive Siap</span>
            </span>
          ) : null}

          <button
            type="button"
            onClick={() => handleDownloadRppJson(latestDraftRef.current || draft)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 text-xs font-medium hover:bg-slate-50 cursor-pointer"
            title="Unduh cadangan JSON RPP/RPM lengkap ke perangkat"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Unduh JSON</span>
          </button>

          <button
            type="button"
            onClick={() => void handleDuplicateNextMeeting(draft)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 text-xs font-medium hover:bg-slate-50 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Duplikasi</span>
          </button>

          <button
            type="button"
            onClick={() => void persistDraft(latestDraftRef.current || draft, 'Simpan manual dokumen RPP/RPM')}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Simpan Dokumen</span>
          </button>
        </div>
      </div>

      {/* Explicit Save Error Banner (keeps form data safe) */}
      {saveState === 'error' && saveError && (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-rose-900">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Gagal menyimpan ke database</p>
              <p className="mt-0.5">{saveError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void persistDraft(latestDraftRef.current || draft, 'Coba simpan ulang RPP/RPM')}
            className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 text-white font-semibold hover:bg-rose-700 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Coba Simpan Lagi</span>
          </button>
        </div>
      )}

      {/* Recoverable Local Draft Backup Notice */}
      {recoverableBackup && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-amber-900">
          <div className="flex items-start gap-2">
            <RotateCcw className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Ditemukan cadangan lokal yang lebih baru</p>
              <p className="mt-0.5">
                Tersimpan di perangkat pada{' '}
                {new Date(recoverableBackup.savedAt).toLocaleString('id-ID')}. Pulihkan jika perubahan terakhir belum sempat masuk ke database.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                clearDraft(`rpp_${draft.id}`);
                setRecoverableBackup(null);
              }}
              className="px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white text-amber-900 font-medium hover:bg-amber-100 cursor-pointer"
            >
              Abaikan
            </button>
            <button
              type="button"
              onClick={() => {
                editVersionRef.current += 1;
                setDraft(recoverableBackup.payload);
                latestDraftRef.current = recoverableBackup.payload;
                setRecoverableBackup(null);
                setSaveState('waiting');
              }}
              className="px-3 py-1.5 rounded-lg bg-amber-600 text-white font-semibold hover:bg-amber-700 cursor-pointer"
            >
              Pulihkan Draf
            </button>
          </div>
        </div>
      )}

      {/* Horizontal 9-Stage Stepper */}
      <div className="bg-white border border-slate-200 rounded-2xl p-2 overflow-x-auto">
        <div className="flex items-center gap-1 min-w-max">
          {STAGES.map((st, idx) => {
            const Icon = st.icon;
            const active = activeStage === st.key;
            return (
              <button
                key={st.key}
                type="button"
                onClick={() => setActiveStage(st.key)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{idx + 1}. {st.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* STAGE 1: Kelas -> Materi -> Mapel Otomatis -> Elemen -> TP */}
      {activeStage === 'source' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5 shadow-sm">
          <div>
            <h3 className="text-base font-bold text-slate-900">Tahap 1 — Materi &amp; Tujuan Pembelajaran</h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Ikuti alur: <strong>Kelas → Materi → Mata Pelajaran (otomatis) → Elemen → TP → ATP</strong>. Sistem mengambil data asli dari EduLog Pro tanpa menggandakan atau mengubah TP asli.
            </p>
          </div>

          {/* A. Kelas (Tingkatan Umum: SD I–VI, SMP VII–IX, SMA X–XII) */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-800">A. Kelas (Tingkatan Umum)</p>
              <span className="text-[11px] text-slate-500">
                Fase {draft.phase} · Disimpan sebagai Kelas {currentGradeLevel}
              </span>
            </div>
            <div className="space-y-2.5">
              {GRADE_LEVEL_GROUPS.map((group) => (
                <div
                  key={group.level}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-700">{group.label}</span>
                    <span className="text-[11px] text-slate-500">{group.phaseHint}</span>
                  </div>
                  <div
                    className={`grid gap-2 ${
                      group.grades.length > 3 ? 'grid-cols-3 sm:grid-cols-6' : 'grid-cols-3'
                    }`}
                  >
                    {group.grades.map((grade) => {
                      const active = currentGradeLevel === grade;
                      return (
                        <button
                          key={grade}
                          type="button"
                          onClick={() => handleSelectGradeLevel(grade)}
                          aria-pressed={active}
                          className={`py-2 px-2.5 rounded-xl border text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                            active
                              ? 'bg-emerald-600 border-emerald-600 text-white shadow-sm'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          Kelas {grade}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* B. Materi Pembelajaran (sumber utama seluruh data) */}
          <div className="space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-800">
                B. Materi Pembelajaran ({filteredMaterials.length} tersedia)
              </p>
              <div className="relative w-full sm:w-72">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={materialSearch}
                  onChange={(e) => setMaterialSearch(e.target.value)}
                  placeholder="Cari materi pembelajaran..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                />
              </div>
            </div>

            {filteredMaterials.length === 0 ? (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs text-slate-600 space-y-2">
                <p>
                  {materialSearch.trim()
                    ? `Tidak ada materi yang cocok dengan pencarian "${materialSearch.trim()}" pada Kelas ${currentGradeLevel}.`
                    : `Belum ada materi pembelajaran di database untuk Kelas ${currentGradeLevel}.`}
                </p>
                {onOpenCpTpAtp && (
                  <button
                    type="button"
                    onClick={onOpenCpTpAtp}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 font-semibold hover:bg-slate-100 cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Kelola Materi di CP, TP &amp; ATP</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-1">
                {filteredMaterials.map((mat) => {
                  const picked = selectedMaterial?.id === mat.id;
                  const matGrade = extractGradeLevel(mat.className);
                  return (
                    <button
                      key={mat.id}
                      type="button"
                      onClick={() => handleSelectMaterial(mat)}
                      className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                        picked
                          ? 'bg-emerald-50 border-emerald-500 ring-1 ring-emerald-500/30'
                          : 'bg-white border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900">{mat.name}</span>
                        <span className="shrink-0 text-[10px] font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                          {matGrade ? `Kelas ${matGrade}` : 'Semua Kelas'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1 line-clamp-1">
                        {mat.subject ? `Mapel: ${mat.subject}` : 'Mata pelajaran belum diatur'}
                        {mat.description ? ` · ${mat.description}` : ''}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* C. Mata Pelajaran Otomatis (read-only dari materi terpilih) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="sm:col-span-1 space-y-1">
              <p className="font-bold text-slate-800">C. Mata Pelajaran (Otomatis)</p>
              <div
                className={`px-3 py-2 rounded-lg border font-semibold ${
                  selectedMaterial && autoSubject
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-slate-50 border-slate-200 text-slate-500'
                }`}
              >
                {selectedMaterial
                  ? autoSubject || 'Belum diatur pada materi ini'
                  : 'Otomatis setelah memilih materi'}
              </div>
            </div>
            <label className="space-y-1">
              <span className="font-semibold text-slate-700">Semester</span>
              <select
                value={draft.semester}
                onChange={(e) => mutateDraft((p) => ({ ...p, semester: e.target.value as Semester }))}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="Ganjil">Ganjil</option>
                <option value="Genap">Genap</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-700">Tahun Pelajaran</span>
              <input
                type="text"
                value={draft.academicYear}
                onChange={(e) => mutateDraft((p) => ({ ...p, academicYear: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </label>
          </div>

          {selectedMaterial && !autoSubject && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Mata pelajaran pada materi ini belum lengkap.</p>
                <p className="mt-0.5">
                  Lengkapi mata pelajaran untuk materi <strong>{selectedMaterial.name}</strong> di menu Kelola Materi terlebih dahulu.
                </p>
              </div>
            </div>
          )}

          {/* D. Elemen Pembelajaran (strictly linked to selectedMaterial.id) */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-800">
                D. Elemen Pembelajaran {selectedMaterial ? `(${elementOptions.length} terhubung)` : ''}
              </p>
              {selectedElementOption && elementOptions.length > 1 && (
                <button
                  type="button"
                  onClick={() => handleSelectElement(null)}
                  className="text-[11px] font-medium text-emerald-700 hover:underline cursor-pointer"
                >
                  Tampilkan semua elemen terhubung
                </button>
              )}
            </div>

            {!selectedMaterial ? (
              <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                Pilih materi pembelajaran terlebih dahulu untuk menampilkan elemen yang terhubung.
              </p>
            ) : elementOptions.length === 0 ? (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 text-xs text-amber-900 space-y-2">
                <p className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    Materi <strong>{selectedMaterial.name}</strong> belum memiliki pemetaan elemen pada tabel CP, TP &amp; ATP. Sistem tidak menampilkan elemen lain atau membuat relasi otomatis.
                  </span>
                </p>
                {onOpenCpTpAtp && (
                  <button
                    type="button"
                    onClick={onOpenCpTpAtp}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-900 font-semibold hover:bg-amber-100 cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Buka CP, TP &amp; ATP</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {elementOptions.map((opt) => {
                  const isSelected = selectedElementOption?.key === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => handleSelectElement(isSelected ? null : opt)}
                      className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-emerald-50 border-emerald-500 ring-1 ring-emerald-500/30'
                          : 'bg-white border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900">{opt.element}</span>
                        <span className="text-[10px] px-2 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                          {opt.linkedTpIds.length} TP · {opt.atpSteps.length} ATP
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 line-clamp-2 mt-1">{opt.cpText || opt.sourceLabel}</p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* E. Tujuan Pembelajaran (TP) — strictly linked to selectedMaterial & selectedElement */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-800">
                E. Tujuan Pembelajaran (TP) — {draft.tpIds.length} terpilih
              </p>
              <span className="text-[11px] text-slate-500">Hanya TP asli terhubung ke materi · tidak dimodifikasi</span>
            </div>

            {!selectedMaterial ? (
              <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl p-4">
                Pilih materi pembelajaran terlebih dahulu untuk memuat Tujuan Pembelajaran yang sesuai.
              </p>
            ) : materialAllTps.length === 0 ? (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-900 space-y-2.5">
                <p className="flex items-start gap-2 font-medium">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    Belum ada Tujuan Pembelajaran yang terhubung dengan materi ini. Silakan periksa pengelolaan TP terlebih dahulu.
                  </span>
                </p>
                {onNavigateToTp && (
                  <button
                    type="button"
                    onClick={onNavigateToTp}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 text-white font-semibold hover:bg-amber-700 cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Buka Kelola TP</span>
                  </button>
                )}
              </div>
            ) : filteredStageTps.length === 0 ? (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs text-slate-600 space-y-2">
                <p>
                  Belum ada TP pada materi <strong>{selectedMaterial.name}</strong> yang masuk ke elemen{' '}
                  <strong>{selectedElementOption?.element}</strong>.
                </p>
                <button
                  type="button"
                  onClick={() => handleSelectElement(null)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 font-semibold hover:bg-slate-100 cursor-pointer"
                >
                  <span>Tampilkan {materialAllTps.length} TP pada materi ini</span>
                </button>
              </div>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {filteredStageTps.map((tp) => {
                  const checked = draft.tpIds.includes(tp.id);
                  const relatedElements = getElementNamesForTp(tp.id, elementOptions);
                  return (
                    <label
                      key={tp.id}
                      className={`flex items-start gap-2.5 p-3 rounded-xl border text-xs cursor-pointer transition-colors ${
                        checked ? 'bg-emerald-50/70 border-emerald-400' : 'bg-white border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleTpSelection(tp.id)}
                        className="mt-0.5 accent-emerald-600 shrink-0"
                      />
                      <div className="space-y-1 min-w-0">
                        <div>
                          <span className="font-bold text-slate-900">{tp.code}</span>
                          <span className="text-slate-700 ml-1.5">{tp.description}</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5 text-[10px]">
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-medium">
                            Materi: {selectedMaterial.name}
                          </span>
                          {relatedElements.length > 0 ? (
                            relatedElements.map((elName) => (
                              <span
                                key={elName}
                                className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-medium"
                              >
                                Elemen: {elName}
                              </span>
                            ))
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-medium">
                              Belum dipetakan ke elemen
                            </span>
                          )}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          {/* F. Pemilihan ATP (Alur Tujuan Pembelajaran) — strictly synced from Matriks Program Tahunan (Prota) */}
          <div className="space-y-2 pt-4 border-t border-slate-200">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-slate-800">
                  F. Pemilihan ATP dari Matriks Prota — {selectedAtpSteps.length} terpilih
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Diambil langsung dari <strong>Matriks Program Tahunan (Prota) Semester {draft.semester}</strong> sesuai elemen &amp; TP terpilih (termasuk hasil Gabung ATP &amp; alokasi JP).
                </p>
              </div>
              {connectedAtpOptions.length > 0 && (
                <div className="flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={handleSelectAllAtps}
                    className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold hover:bg-emerald-100 cursor-pointer"
                  >
                    Pilih Semua
                  </button>
                  {selectedAtpSteps.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearAtps}
                      className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-600 font-semibold hover:bg-slate-100 cursor-pointer"
                    >
                      Kosongkan
                    </button>
                  )}
                </div>
              )}
            </div>

            {selectedTps.length === 0 ? (
              <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl p-4">
                Pilih minimal 1 Tujuan Pembelajaran (TP) pada bagian E untuk memuat ATP dari Matriks Prota yang sesuai.
              </p>
            ) : connectedAtpOptions.length === 0 ? (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-900 space-y-2.5">
                <p className="flex items-start gap-2 font-medium">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    {oppositeSemesterAtpCount > 0 ? (
                      <>
                        Tidak ada ATP pada <strong>Matriks Prota Semester {draft.semester}</strong> untuk elemen &amp; TP terpilih (ditemukan <strong>{oppositeSemesterAtpCount} ATP</strong> di <strong>Semester {draft.semester === 'Ganjil' ? 'Genap' : 'Ganjil'}</strong>). Periksa kolom Semester di Matriks Prota atau sesuaikan semester RPP ini.
                      </>
                    ) : (
                      <>
                        Belum ada ATP pada <strong>Matriks Program Tahunan (Prota)</strong> yang terhubung dengan elemen &amp; TP terpilih. Silakan periksa halaman Prota &amp; Promes atau CP, TP &amp; ATP.
                      </>
                    )}
                  </span>
                </p>
                <div className="flex flex-wrap gap-2">
                  {onOpenProtaPromes && (
                    <button
                      type="button"
                      onClick={onOpenProtaPromes}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 text-white font-semibold hover:bg-amber-700 cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Buka Prota &amp; Promes</span>
                    </button>
                  )}
                  {onOpenCpTpAtp && (
                    <button
                      type="button"
                      onClick={onOpenCpTpAtp}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-900 font-semibold hover:bg-amber-100 cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Buka CP, TP &amp; ATP</span>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {connectedAtpOptions.map((atp) => {
                  const checked = isAtpItemSelected(atp, draft.rpmData?.learningDesign?.atpSteps || []);
                  return (
                    <label
                      key={atp.id}
                      className={`flex items-start gap-2.5 p-3 rounded-xl border text-xs cursor-pointer transition-colors ${
                        checked ? 'bg-sky-50/80 border-sky-400' : 'bg-white border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleAtpSelection(atp)}
                        className="mt-0.5 accent-sky-600 shrink-0"
                      />
                      <div className="space-y-1.5 min-w-0 flex-1">
                        {atp.isMerged && atp.mergedTexts && atp.mergedTexts.length > 0 ? (
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-bold text-indigo-900">
                                ATP {atp.displayNumber}
                              </span>
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 font-semibold">
                                Gabungan Prota ({atp.mergedTexts.length} ATP)
                              </span>
                            </div>
                            <ul className="space-y-0.5 text-slate-800 leading-relaxed pl-3.5 list-disc">
                              {atp.mergedTexts.map((txt, tIdx) => (
                                <li key={`${atp.id}-sub-${tIdx}`}>
                                  {atp.mergedNumbers?.[tIdx] ? (
                                    <strong className="text-slate-700 mr-1">
                                      ATP {atp.mergedNumbers[tIdx]}:
                                    </strong>
                                  ) : null}
                                  <span>{txt}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : (
                          <div className="text-slate-800 leading-relaxed">
                            <span className="font-bold text-sky-900 mr-1.5">
                              ATP {atp.displayNumber}.
                            </span>
                            <span>{atp.label}</span>
                          </div>
                        )}
                        <div className="flex flex-wrap gap-1.5 text-[10px]">
                          {atp.element && (
                            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-medium">
                              Elemen: {atp.element}
                            </span>
                          )}
                          {atp.matchedTpCodes.length > 0 && (
                            <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-medium">
                              TP: {atp.matchedTpCodes.join(', ')}
                            </span>
                          )}
                          {atp.estimatedJp !== undefined && atp.estimatedJp > 0 ? (
                            <span className="px-2 py-0.5 rounded bg-sky-100 text-sky-800 font-bold">
                              {atp.estimatedJp} JP
                            </span>
                          ) : null}
                          <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-medium">
                            {atp.semester}
                          </span>
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          {/* G. Stimulus Pembelajaran (Opsional · AI Real-Time) */}
          {(() => {
            const stim = draft.rpmData?.stimulus;
            const stimType = getStimulusType(stim);
            const hasAnyStim = hasStimulusPayload(stim);
            const stimTypeOptions: Array<{
              key: RpmStimulusType;
              label: string;
              desc: string;
              icon: typeof FileText;
            }> = [
              { key: 'text', label: 'Teks', desc: 'Narasi / Studi Kasus', icon: FileText },
              { key: 'image', label: 'Gambar', desc: 'Ilustrasi AI / Upload', icon: ImageIcon },
              { key: 'chart', label: 'Grafik', desc: 'Batang / Garis / Lingkaran', icon: BarChart3 },
              { key: 'comic', label: 'Komik', desc: 'Strip 3–4 Panel', icon: BookOpen },
            ];
            const briefPlaceholder: Record<RpmStimulusType, string> = {
              text: 'Ceritakan singkat isu/fenomena/data yang ingin dijadikan bahan bacaan siswa...',
              image: 'Jelaskan adegan, objek, atau diagram yang ingin divisualisasikan untuk siswa...',
              chart: 'Jelaskan topik data & perbandingan yang ingin ditampilkan dalam grafik (mis. volume sampah plastik 2021–2025)...',
              comic: 'Jelaskan tokoh, konflik/situasi lucu, dan pesan utama yang ingin dimuat dalam komik 4 panel...',
            };
            const aiBtnLabel: Record<RpmStimulusType, string> = {
              text: hasAnyStim ? 'Generate Ulang Teks AI' : 'Generate Teks AI',
              image: stim?.imageDataUrl ? 'Generate Ulang Ilustrasi AI' : 'Generate Ilustrasi AI',
              chart: stim?.chartData?.points?.length ? 'Generate Ulang Grafik AI' : 'Generate Grafik AI',
              comic: stim?.comicData?.panels?.length ? 'Generate Ulang Komik AI' : 'Generate Komik AI',
            };

            return (
              <div className="space-y-3 pt-4 border-t border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-slate-800">
                      G. Stimulus Pembelajaran (Opsional · AI Real-Time)
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Pilih format <strong>Teks</strong>, <strong>Gambar</strong>, <strong>Grafik</strong>, atau <strong>Komik</strong>. Stimulus dipakai otomatis pada Desain, Pengalaman Belajar, Asesmen, LKPD, dan cetak RPP/RPM.
                    </p>
                  </div>
                  {(hasAnyStim || stim?.title || stim?.brief) && (
                    <button
                      type="button"
                      onClick={() =>
                        mutateDraft((prev) => ({
                          ...prev,
                          rpmData: {
                            ...(prev.rpmData || {}),
                            stimulus: undefined,
                          },
                        }))
                      }
                      className="text-[11px] font-medium text-rose-600 hover:underline cursor-pointer"
                    >
                      Hapus Stimulus
                    </button>
                  )}
                </div>

                {/* Format Stimulus Selector */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {stimTypeOptions.map((opt) => {
                    const active = stimType === opt.key;
                    const Icon = opt.icon;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => patchStimulus({ type: opt.key })}
                        aria-pressed={active}
                        className={`text-left p-2.5 rounded-xl border transition-colors cursor-pointer flex items-center gap-2.5 ${
                          active
                            ? 'bg-indigo-600 border-indigo-600 text-white shadow-sm'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-indigo-600'}`} />
                        <div className="min-w-0">
                          <div className="text-xs font-bold leading-tight">{opt.label}</div>
                          <div className={`text-[10px] truncate ${active ? 'text-indigo-100' : 'text-slate-500'}`}>
                            {opt.desc}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <label className="space-y-1">
                    <span className="font-semibold text-slate-700">Judul Stimulus</span>
                    <input
                      type="text"
                      value={stim?.title || ''}
                      onChange={(e) => patchStimulus({ title: e.target.value })}
                      placeholder="mis. Darurat Sampah Plastik di Sungai Sekitar Sekolah"
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-slate-700">Gambaran Singkat Stimulus</span>
                    <textarea
                      rows={2}
                      value={stim?.brief || ''}
                      onChange={(e) => patchStimulus({ brief: e.target.value })}
                      placeholder={briefPlaceholder[stimType]}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                    />
                  </label>
                </div>

                {/* Actions row */}
                <div className="flex flex-wrap items-center gap-2">
                  {stimType === 'chart' && (
                    <select
                      value={preferredChartType}
                      onChange={(e) => setPreferredChartType(e.target.value as 'auto' | RpmStimulusChartType)}
                      className="px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                      aria-label="Jenis Grafik"
                    >
                      <option value="auto">Jenis: Otomatis AI</option>
                      <option value="bar">Grafik Batang</option>
                      <option value="line">Grafik Garis</option>
                      <option value="pie">Diagram Lingkaran</option>
                    </select>
                  )}

                  {(stimType === 'image' || stimType === 'comic') && (
                    <select
                      value={preferredArtStyle}
                      onChange={(e) => setPreferredArtStyle(e.target.value as 'chibi' | 'anime' | 'flat')}
                      className="px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                      aria-label="Gaya Ilustrasi AI"
                    >
                      <option value="chibi">Gaya: Anime Chibi (Imut)</option>
                      <option value="anime">Gaya: Anime / Manga</option>
                      <option value="flat">Gaya: Flat / Diagram</option>
                    </select>
                  )}

                  <button
                    type="button"
                    disabled={generatingStimulus || (!stim?.title?.trim() && !stim?.brief?.trim())}
                    onClick={() => void handleGenerateStimulus()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                  >
                    {generatingStimulus ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Menyusun {stimType === 'image' ? 'Ilustrasi' : stimType === 'chart' ? 'Grafik' : stimType === 'comic' ? 'Komik' : 'Stimulus'} AI...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{aiBtnLabel[stimType]}</span>
                      </>
                    )}
                  </button>

                  {(stimType === 'image' || stimType === 'comic') && (
                    <>
                      <input
                        ref={stimulusFileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        className="hidden"
                        onChange={(e) => void handleUploadStimulusImage(e.target.files?.[0])}
                      />
                      <button
                        type="button"
                        disabled={uploadingStimulusImage}
                        onClick={() => stimulusFileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                      >
                        {uploadingStimulusImage ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Upload className="w-3.5 h-3.5" />
                        )}
                        <span>{stimType === 'comic' ? 'Upload Gambar Komik' : 'Upload Gambar'}</span>
                      </button>
                    </>
                  )}

                  {stimType === 'chart' && !stim?.chartData?.points?.length && (
                    <button
                      type="button"
                      onClick={() =>
                        patchStimulus({
                          type: 'chart',
                          chartData: {
                            chartType: preferredChartType === 'auto' ? 'bar' : preferredChartType,
                            title: stim?.title || 'Data Pengamatan',
                            xLabel: 'Kategori',
                            yLabel: 'Jumlah',
                            unit: '',
                            points: [
                              { label: 'Kategori A', value: 25, color: STIMULUS_CHART_PALETTE[0] },
                              { label: 'Kategori B', value: 40, color: STIMULUS_CHART_PALETTE[1] },
                              { label: 'Kategori C', value: 30, color: STIMULUS_CHART_PALETTE[2] },
                            ],
                          },
                          engine: 'manual',
                          updatedAt: new Date().toISOString(),
                        })
                      }
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Isi Data Grafik Manual</span>
                    </button>
                  )}

                  {stim?.engine === 'ai' && (
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                      Dihasilkan AI Gemini
                    </span>
                  )}
                </div>

                {/* Live Preview */}
                {hasAnyStim && <StimulusPreviewCard stimulus={stim} />}

                {/* Inline Chart Editor */}
                {stimType === 'chart' && stim?.chartData && (
                  <div className="rounded-xl border border-sky-200 bg-sky-50/40 p-3.5 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-sky-950">Edit Data Grafik</span>
                      <button
                        type="button"
                        onClick={() => {
                          const cur = stim.chartData!;
                          if (cur.points.length >= 12) return;
                          patchStimulus({
                            chartData: {
                              ...cur,
                              points: [
                                ...cur.points,
                                {
                                  label: `Data ${cur.points.length + 1}`,
                                  value: 10,
                                  color: STIMULUS_CHART_PALETTE[cur.points.length % STIMULUS_CHART_PALETTE.length],
                                },
                              ],
                            },
                            engine: 'manual',
                          });
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-sky-200 text-sky-700 font-semibold hover:bg-sky-100/60 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Tambah Baris</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <label className="space-y-1">
                        <span className="font-semibold text-slate-700">Bentuk</span>
                        <select
                          value={stim.chartData.chartType}
                          onChange={(e) =>
                            patchStimulus({
                              chartData: {
                                ...stim.chartData!,
                                chartType: e.target.value as RpmStimulusChartType,
                              },
                              engine: 'manual',
                            })
                          }
                          className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                        >
                          <option value="bar">Batang</option>
                          <option value="line">Garis</option>
                          <option value="pie">Lingkaran</option>
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="font-semibold text-slate-700">Satuan</span>
                        <input
                          type="text"
                          value={stim.chartData.unit || ''}
                          onChange={(e) =>
                            patchStimulus({
                              chartData: { ...stim.chartData!, unit: e.target.value },
                              engine: 'manual',
                            })
                          }
                          placeholder="%, kg, orang"
                          className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                        />
                      </label>
                      <label className="space-y-1 col-span-2">
                        <span className="font-semibold text-slate-700">Sumber Data (Opsional)</span>
                        <input
                          type="text"
                          value={stim.chartData.source || ''}
                          onChange={(e) =>
                            patchStimulus({
                              chartData: { ...stim.chartData!, source: e.target.value },
                              engine: 'manual',
                            })
                          }
                          placeholder="mis. Data Simulasi EduLog / BPS"
                          className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                        />
                      </label>
                    </div>
                    <div className="space-y-1.5">
                      {stim.chartData.points.map((pt, idx) => (
                        <div key={`pt-${idx}`} className="flex items-center gap-2">
                          <input
                            type="text"
                            value={pt.label}
                            onChange={(e) => {
                              const nextPts = stim.chartData!.points.map((p, i) =>
                                i === idx ? { ...p, label: e.target.value } : p,
                              );
                              patchStimulus({
                                chartData: { ...stim.chartData!, points: nextPts },
                                engine: 'manual',
                              });
                            }}
                            placeholder="Label"
                            className="flex-1 px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                          />
                          <input
                            type="number"
                            step="any"
                            value={pt.value}
                            onChange={(e) => {
                              const nextPts = stim.chartData!.points.map((p, i) =>
                                i === idx ? { ...p, value: Number(e.target.value) || 0 } : p,
                              );
                              patchStimulus({
                                chartData: { ...stim.chartData!, points: nextPts },
                                engine: 'manual',
                              });
                            }}
                            className="w-28 px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                          />
                          <button
                            type="button"
                            disabled={stim.chartData!.points.length <= 1}
                            onClick={() => {
                              const nextPts = stim.chartData!.points.filter((_, i) => i !== idx);
                              patchStimulus({
                                chartData: { ...stim.chartData!, points: nextPts },
                                engine: 'manual',
                              });
                            }}
                            className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 disabled:opacity-40 cursor-pointer"
                            aria-label="Hapus baris data"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Inline Comic Editor */}
                {stimType === 'comic' && stim?.comicData?.panels?.length ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3.5 space-y-2.5 text-xs">
                    <p className="font-bold text-amber-950">Edit Panel Komik (opsional)</p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {stim.comicData.panels.map((panel, pIdx) => (
                        <div key={`edit-panel-${pIdx}`} className="bg-white border border-amber-200 rounded-lg p-2.5 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-800">Panel {panel.panelNumber}</span>
                            <input
                              type="text"
                              value={panel.setting}
                              onChange={(e) => {
                                const nextPanels = stim.comicData!.panels.map((p, i) =>
                                  i === pIdx ? { ...p, setting: e.target.value } : p,
                                );
                                patchStimulus({
                                  comicData: { ...stim.comicData!, panels: nextPanels },
                                  engine: 'manual',
                                });
                              }}
                              placeholder="Latar tempat"
                              className="w-40 px-2 py-1 border border-slate-200 rounded text-[11px]"
                            />
                          </div>
                          <input
                            type="text"
                            value={panel.visualDescription}
                            onChange={(e) => {
                              const nextPanels = stim.comicData!.panels.map((p, i) =>
                                i === pIdx ? { ...p, visualDescription: e.target.value } : p,
                              );
                              patchStimulus({
                                comicData: { ...stim.comicData!, panels: nextPanels },
                                engine: 'manual',
                              });
                            }}
                            placeholder="Deskripsi adegan visual"
                            className="w-full px-2 py-1 border border-slate-200 rounded text-[11px]"
                          />
                          {(panel.dialogue || []).map((d, dIdx) => (
                            <div key={`dlg-${dIdx}`} className="flex gap-1.5">
                              <input
                                type="text"
                                value={d.speaker}
                                onChange={(e) => {
                                  const nextDlg = panel.dialogue.map((x, j) =>
                                    j === dIdx ? { ...x, speaker: e.target.value } : x,
                                  );
                                  const nextPanels = stim.comicData!.panels.map((p, i) =>
                                    i === pIdx ? { ...p, dialogue: nextDlg } : p,
                                  );
                                  patchStimulus({
                                    comicData: { ...stim.comicData!, panels: nextPanels },
                                    engine: 'manual',
                                  });
                                }}
                                placeholder="Tokoh"
                                className="w-24 px-2 py-1 border border-slate-200 rounded text-[11px] font-semibold"
                              />
                              <input
                                type="text"
                                value={d.text}
                                onChange={(e) => {
                                  const nextDlg = panel.dialogue.map((x, j) =>
                                    j === dIdx ? { ...x, text: e.target.value } : x,
                                  );
                                  const nextPanels = stim.comicData!.panels.map((p, i) =>
                                    i === pIdx ? { ...p, dialogue: nextDlg } : p,
                                  );
                                  patchStimulus({
                                    comicData: { ...stim.comicData!, panels: nextPanels },
                                    engine: 'manual',
                                  });
                                }}
                                placeholder="Dialog tokoh..."
                                className="flex-1 px-2 py-1 border border-slate-200 rounded text-[11px]"
                              />
                            </div>
                          ))}
                          <input
                            type="text"
                            value={panel.caption || ''}
                            onChange={(e) => {
                              const nextPanels = stim.comicData!.panels.map((p, i) =>
                                i === pIdx ? { ...p, caption: e.target.value } : p,
                              );
                              patchStimulus({
                                comicData: { ...stim.comicData!, panels: nextPanels },
                                engine: 'manual',
                              });
                            }}
                            placeholder="Narasi / keterangan panel (opsional)"
                            className="w-full px-2 py-1 border border-slate-200 rounded text-[11px]"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}

                {/* Narrative / Observation Caption */}
                {(hasAnyStim || generatingStimulus || stimType === 'text') && (
                  <label className="block space-y-1 text-xs">
                    <span className="font-semibold text-slate-700">
                      {stimType === 'text'
                        ? 'Teks Stimulus Pembelajaran (dapat diedit manual)'
                        : 'Narasi Pengantar / Keterangan Pengamatan (dapat diedit manual)'}
                    </span>
                    <textarea
                      rows={stimType === 'text' ? 5 : 3}
                      value={stim?.content || ''}
                      onChange={(e) =>
                        patchStimulus({
                          content: e.target.value,
                          engine: 'manual',
                          updatedAt: new Date().toISOString(),
                        })
                      }
                      placeholder={
                        stimType === 'text'
                          ? 'Hasil stimulus AI akan muncul di sini atau ketik manual...'
                          : 'Tambahkan pengantar singkat atau pertanyaan pengamatan siswa...'
                      }
                      className="w-full px-3 py-2.5 border border-indigo-200 bg-indigo-50/30 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 leading-relaxed"
                    />
                  </label>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {/* STAGE 2: Identitas & Dimensi Profil Lulusan */}
      {activeStage === 'identity' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5 shadow-sm">
          <div>
            <h3 className="text-base font-bold text-slate-900">Tahap 2 — Identitas &amp; Informasi Umum</h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Identitas sekolah &amp; guru diambil otomatis dari profil EduLog Pro. Hitungan total menit dihitung otomatis.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            <label className="space-y-1 sm:col-span-2">
              <span className="font-semibold text-slate-700">Judul RPP/RPM</span>
              <input
                type="text"
                value={draft.title}
                onChange={(e) => mutateDraft((p) => ({ ...p, title: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-700">Nomor / Label Pertemuan</span>
              <input
                type="text"
                value={draft.meetingNumber || ''}
                onChange={(e) => mutateDraft((p) => ({ ...p, meetingNumber: e.target.value }))}
                placeholder="mis. Pertemuan 1"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-700">Satuan Pendidikan</span>
              <input
                type="text"
                value={draft.rpmData?.schoolName || user.schoolName}
                onChange={(e) => mutateDraft((p) => ({ ...p, rpmData: { ...(p.rpmData || {}), schoolName: e.target.value } }))}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-700">Nama Guru</span>
              <input
                type="text"
                value={draft.rpmData?.teacherName || user.fullName}
                onChange={(e) => mutateDraft((p) => ({ ...p, rpmData: { ...(p.rpmData || {}), teacherName: e.target.value } }))}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-700">NIP (Opsional)</span>
              <input
                type="text"
                value={draft.rpmData?.teacherNip || user.nip || ''}
                onChange={(e) => mutateDraft((p) => ({ ...p, rpmData: { ...(p.rpmData || {}), teacherNip: e.target.value } }))}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </label>
          </div>

          {(() => {
            const curMeetings = Math.max(1, Math.round(Number(draft.meetingCount) || 1));
            const curMinPerJp = Math.max(10, Math.round(Number(draft.minutesPerJp) || defaultMinutesPerJp));
            const curJpPerMeeting = Math.max(
              1,
              Math.round(Number(draft.rpmData?.jpPerMeeting) || ((Number(draft.jpCount) || 2) / curMeetings) || 2),
            );
            const schedules = buildMeetingSchedules(
              curMeetings,
              curJpPerMeeting,
              curMinPerJp,
              draft.rpmData?.meetingSchedules,
            );
            const summary = summarizeMeetingSchedules(schedules);
            return (
              <div className="space-y-3">
                {curMeetings === 1 ? (
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                    <label className="space-y-1">
                      <span className="font-semibold text-slate-700">Jumlah Pertemuan</span>
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={curMeetings}
                        onChange={(e) => handleTimeChange(curJpPerMeeting, curMinPerJp, Number(e.target.value))}
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold text-slate-700">JP per Pertemuan</span>
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={schedules[0].jp}
                        onChange={(e) => handleTimeChange(Number(e.target.value), schedules[0].minutesPerJp, 1)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold text-slate-700">Menit per JP</span>
                      <input
                        type="number"
                        min={10}
                        max={120}
                        value={schedules[0].minutesPerJp}
                        onChange={(e) => handleTimeChange(schedules[0].jp, Number(e.target.value), 1)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold text-slate-700">Total JP &amp; Menit (Otomatis)</span>
                      <input
                        type="text"
                        readOnly
                        value={`${summary.totalJp} JP · ${summary.totalMinutes} menit`}
                        className="w-full px-3 py-2 border border-emerald-200 bg-emerald-50 text-emerald-900 font-bold rounded-lg"
                      />
                    </label>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <label className="space-y-1">
                        <span className="font-semibold text-slate-700">Jumlah Pertemuan</span>
                        <input
                          type="number"
                          min={1}
                          max={20}
                          value={curMeetings}
                          onChange={(e) => handleTimeChange(schedules[0].jp, schedules[0].minutesPerJp, Number(e.target.value))}
                          className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="font-semibold text-slate-700">Total JP (Otomatis)</span>
                        <input
                          type="text"
                          readOnly
                          value={`${summary.totalJp} JP`}
                          className="w-full px-3 py-2 border border-emerald-200 bg-emerald-50 text-emerald-900 font-bold rounded-lg"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="font-semibold text-slate-700">Total Menit (Otomatis)</span>
                        <input
                          type="text"
                          readOnly
                          value={`${summary.totalMinutes} menit`}
                          className="w-full px-3 py-2 border border-emerald-200 bg-emerald-50 text-emerald-900 font-bold rounded-lg"
                        />
                      </label>
                    </div>

                    <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3.5 space-y-2.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-bold text-indigo-950">
                            Rincian JP &amp; Menit per Pertemuan ({curMeetings} Pertemuan)
                          </p>
                          <p className="text-[11px] text-indigo-800/80">
                            Atur JP dan menit tiap pertemuan secara fleksibel. Total &amp; pengaturan Pengalaman Belajar ikut berubah otomatis.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={handleApplyUniformMeetingSchedule}
                          className="px-2.5 py-1.5 rounded-lg bg-white border border-indigo-200 text-indigo-700 text-[11px] font-semibold hover:bg-indigo-100/60 cursor-pointer shrink-0"
                        >
                          Samakan Semua (= Pertemuan 1)
                        </button>
                      </div>

                      <div className="space-y-2">
                        {schedules.map((item, idx) => (
                          <div
                            key={item.meetingNumber}
                            className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end bg-white border border-indigo-100 rounded-xl p-2.5"
                          >
                            <div className="sm:col-span-3 flex items-center sm:pb-2">
                              <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-bold">
                                Pertemuan {item.meetingNumber}
                              </span>
                            </div>
                            <label className="sm:col-span-3 space-y-1">
                              <span className="font-semibold text-slate-700">JP per Pertemuan</span>
                              <input
                                type="number"
                                min={1}
                                max={20}
                                value={item.jp}
                                onChange={(e) =>
                                  handleMeetingScheduleChange(idx, { jp: Number(e.target.value) })
                                }
                                className="w-full px-3 py-1.5 border border-slate-200 rounded-lg"
                              />
                            </label>
                            <label className="sm:col-span-3 space-y-1">
                              <span className="font-semibold text-slate-700">Menit per JP</span>
                              <input
                                type="number"
                                min={10}
                                max={120}
                                value={item.minutesPerJp}
                                onChange={(e) =>
                                  handleMeetingScheduleChange(idx, { minutesPerJp: Number(e.target.value) })
                                }
                                className="w-full px-3 py-1.5 border border-slate-200 rounded-lg"
                              />
                            </label>
                            <label className="sm:col-span-3 space-y-1">
                              <span className="font-semibold text-slate-700">Durasi (Otomatis)</span>
                              <input
                                type="text"
                                readOnly
                                value={`${item.targetMinutes} menit`}
                                className="w-full px-3 py-1.5 border border-emerald-200 bg-emerald-50 text-emerald-900 font-bold rounded-lg"
                              />
                            </label>
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                )}
                <p className="text-[11px] bg-emerald-50/70 border border-emerald-200 text-emerald-900 rounded-lg px-3 py-2">
                  Perhitungan otomatis:{' '}
                  {curMeetings === 1 ? (
                    <>
                      <strong>
                        {summary.totalJp} JP × {summary.firstMinutesPerJp} menit = {summary.totalMinutes} menit
                      </strong>
                      .
                    </>
                  ) : (
                    <>
                      <strong>
                        {schedules
                          .map((s) => `P${s.meetingNumber} (${s.jp} JP × ${s.minutesPerJp} mnt = ${s.targetMinutes} mnt)`)
                          .join(' + ')}
                      </strong>{' '}
                      → Total <strong>{summary.totalJp} JP ({summary.totalMinutes} menit)</strong>. Pengaturan durasi tiap pertemuan terkoneksi otomatis ke Pengalaman Belajar RPM/RPP.
                    </>
                  )}
                </p>
              </div>
            );
          })()}

          {effectiveWeeksRef && (
            <p className="text-[11px] bg-sky-50 border border-sky-200 text-sky-800 rounded-lg px-3 py-2">
              Referensi Minggu Efektif: <strong>{effectiveWeeksRef}</strong>
            </p>
          )}

          {/* 8 Dimensi Profil Lulusan */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-slate-900">Dimensi Profil Lulusan (Pilih sesuai kebutuhan)</p>
                <p className="text-[11px] text-slate-500">Sistem tidak memilih semua dimensi otomatis. Keputusan akhir ada pada guru.</p>
              </div>
              {design?.recommendedDimensions && design.recommendedDimensions.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    mutateDraft((p) => ({
                      ...p,
                      graduateDimensions: design.recommendedDimensions || [],
                    }))
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-medium hover:bg-emerald-100 cursor-pointer"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>Terapkan Rekomendasi AI ({design.recommendedDimensions.length})</span>
                </button>
              )}
            </div>

            {design?.dimensionRecommendationReason && (
              <p className="text-[11px] text-emerald-800 bg-emerald-50/60 border border-emerald-200 rounded-lg px-3 py-2">
                Rekomendasi AI: {design.recommendedDimensions?.join(', ')} — {design.dimensionRecommendationReason}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {GRADUATE_DIMENSIONS.map((dim) => {
                const active = (draft.graduateDimensions || []).includes(dim.key);
                const recommended = design?.recommendedDimensions?.includes(dim.key);
                return (
                  <button
                    key={dim.key}
                    type="button"
                    onClick={() => toggleDimension(dim.key)}
                    className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                      active
                        ? 'bg-emerald-50 border-emerald-500 text-emerald-900'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-semibold">{dim.label}</span>
                      {recommended && !active && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 font-semibold">
                          Saran AI
                        </span>
                      )}
                      {active && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">{dim.description}</p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* STAGE 3: Desain Pembelajaran */}
      {activeStage === 'design' && (
        <RppSectionShell
          title="Desain Pembelajaran & Praktik Pedagogis"
          subtitle="TP readonly · ATP terhubung · Model pembelajaran beserta sintaks wajib · Kemitraan, Lingkungan, & Digital opsional"
          hasContent={Boolean(design?.essentialQuestions)}
          isGenerating={generatingKey === 'design'}
          generatingElapsedSec={elapsedSec}
          isEditing={Boolean(isEditingMap.design)}
          onToggleEdit={() => setIsEditingMap((m) => ({ ...m, design: !m.design }))}
          onGenerate={() => void handleGenerateModule('design')}
          onSaveSection={() => void handleSaveSingleModule('design', 'Desain Pembelajaran')}
          onResetSection={() => void handleResetSingleModule('design', 'Desain Pembelajaran')}
          history={metaOf('design')?.history}
          onRestoreVersion={(entry) => void handleRestoreVersion('design', entry)}
          lastEngine={metaOf('design')?.engine}
          lastUpdatedAt={metaOf('design')?.updatedAt}
        >
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              {LEARNING_MODELS.map((m) => {
                const picked = selectedModelKey === m.key;
                return (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => handleSelectModel(m.key)}
                    className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                      picked
                        ? 'bg-emerald-50 border-emerald-500 text-emerald-900'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <p className="font-bold text-xs">{m.shortLabel}</p>
                    <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">{m.description}</p>
                  </button>
                );
              })}
            </div>

            {selectedModelKey === 'Lainnya' && (
              <input
                type="text"
                placeholder="Nama model pembelajaran kustom..."
                value={design?.customModelName || ''}
                onChange={(e) =>
                  mutateDraft((p) => ({
                    ...p,
                    rpmData: {
                      ...(p.rpmData || {}),
                      learningDesign: {
                        ...(p.rpmData?.learningDesign || { selectedModel: 'Lainnya' }),
                        customModelName: e.target.value,
                      },
                    },
                  }))
                }
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            )}

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
              <p className="font-semibold text-slate-800 mb-1.5">Sintaks Resmi {modelSpec.label}:</p>
              <ol className="list-decimal ml-4 space-y-0.5 text-slate-700">
                {modelSpec.syntax.map((s, i) => <li key={i}>{s}</li>)}
              </ol>
            </div>

            {design?.modelFitStatus === 'perlu_penyesuaian' && design.modelWarning && (
              <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 text-amber-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Catatan Kesesuaian Model</p>
                  <p className="mt-0.5">{design.modelWarning}</p>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {[
                { key: 'initialKnowledge', label: 'Pengetahuan Awal / Kesiapan Siswa' },
                { key: 'essentialQuestions', label: 'Pertanyaan Pemantik' },
                { key: 'pedagogicalStrategy', label: 'Strategi Pedagogis' },
                { key: 'methodDetail', label: 'Metode Pembelajaran' },
                { key: 'partnership', label: 'Kemitraan Pembelajaran' },
                { key: 'learningEnvironment', label: 'Lingkungan Pembelajaran' },
                { key: 'digitalUtilization', label: 'Pemanfaatan Digital (Opsional)' },
                { key: 'mediaResources', label: 'Media & Sumber Belajar' },
              ].map((field) => {
                const value = String((design as Record<string, unknown> | undefined)?.[field.key] ?? '');
                return (
                  <div key={field.key} className="space-y-1">
                    <p className="font-semibold text-slate-700">{field.label}</p>
                    {isEditingMap.design ? (
                      <textarea
                        rows={3}
                        value={value}
                        onChange={(e) =>
                          mutateDraft((p) => ({
                            ...p,
                            rpmData: {
                              ...(p.rpmData || {}),
                              learningDesign: {
                                ...(p.rpmData?.learningDesign || { selectedModel: selectedModelKey }),
                                [field.key]: e.target.value,
                              },
                            },
                          }))
                        }
                        className="w-full p-2 border border-slate-200 rounded-lg"
                      />
                    ) : (
                      <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-700 whitespace-pre-line min-h-[54px]">
                        {value || <span className="italic text-slate-400">Belum diisi.</span>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="space-y-1">
              <p className="font-semibold text-slate-700">Diferensiasi (Konten, Proses, Produk)</p>
              {isEditingMap.design ? (
                <textarea
                  rows={3}
                  value={design?.differentiation || ''}
                  onChange={(e) =>
                    mutateDraft((p) => ({
                      ...p,
                      rpmData: {
                        ...(p.rpmData || {}),
                        learningDesign: {
                          ...(p.rpmData?.learningDesign || { selectedModel: selectedModelKey }),
                          differentiation: e.target.value,
                        },
                      },
                    }))
                  }
                  className="w-full p-2 border border-slate-200 rounded-lg"
                />
              ) : (
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-700 whitespace-pre-line">
                  {design?.differentiation || <span className="italic text-slate-400">Belum diisi.</span>}
                </div>
              )}
            </div>
          </div>
        </RppSectionShell>
      )}

      {/* STAGE 4 */}
      {activeStage === 'experience' && (
        <ExperienceStagePanel
          experience={draft.rpmData?.learningExperience}
          totalMinutes={draft.totalMinutes || computeTotalMinutes(draft.jpCount || 2, draft.minutesPerJp || defaultMinutesPerJp)}
          meetingSchedules={
            Math.max(1, Math.round(Number(draft.meetingCount) || 1)) >= 2
              ? buildMeetingSchedules(
                  Math.max(1, Math.round(Number(draft.meetingCount) || 1)),
                  Math.max(1, Math.round(Number(draft.rpmData?.jpPerMeeting) || ((Number(draft.jpCount) || 2) / Math.max(1, Math.round(Number(draft.meetingCount) || 1))) || 2)),
                  Math.max(10, Math.round(Number(draft.minutesPerJp) || defaultMinutesPerJp)),
                  draft.rpmData?.meetingSchedules,
                )
              : undefined
          }
          selectedModelLabel={selectedModelKey === 'Lainnya' ? design?.customModelName || 'Model Kustom' : modelSpec.label}
          onChange={(next) => mutateDraft((p) => ({ ...p, rpmData: { ...(p.rpmData || {}), learningExperience: next } }))}
          stage={{
            isGenerating: generatingKey === 'experience',
            elapsedSec,
            isEditing: Boolean(isEditingMap.experience),
            onToggleEdit: () => setIsEditingMap((m) => ({ ...m, experience: !m.experience })),
            onGenerate: () => void handleGenerateModule('experience'),
            onSaveSection: () => void handleSaveSingleModule('experience', 'Pengalaman Belajar'),
            onResetSection: () => void handleResetSingleModule('experience', 'Pengalaman Belajar'),
            history: metaOf('experience')?.history,
            onRestoreVersion: (entry) => void handleRestoreVersion('experience', entry),
            lastEngine: metaOf('experience')?.engine,
            lastUpdatedAt: metaOf('experience')?.updatedAt,
          }}
        />
      )}

      {/* STAGE 5 */}
      {activeStage === 'assessment' && (
        <AssessmentStagePanel
          assessment={draft.rpmData?.assessmentModule}
          onChange={(next) => mutateDraft((p) => ({ ...p, rpmData: { ...(p.rpmData || {}), assessmentModule: next } }))}
          stage={{
            isGenerating: generatingKey === 'assessment',
            elapsedSec,
            isEditing: Boolean(isEditingMap.assessment),
            onToggleEdit: () => setIsEditingMap((m) => ({ ...m, assessment: !m.assessment })),
            onGenerate: () => void handleGenerateModule('assessment'),
            onSaveSection: () => void handleSaveSingleModule('assessment', 'Asesmen Pembelajaran'),
            onResetSection: () => void handleResetSingleModule('assessment', 'Asesmen Pembelajaran'),
            history: metaOf('assessment')?.history,
            onRestoreVersion: (entry) => void handleRestoreVersion('assessment', entry),
            lastEngine: metaOf('assessment')?.engine,
            lastUpdatedAt: metaOf('assessment')?.updatedAt,
          }}
        />
      )}

      {/* STAGE 6 */}
      {activeStage === 'lkpd' && (
        <LkpdStagePanel
          lkpd={draft.rpmData?.lkpd}
          onChange={(next) => mutateDraft((p) => ({ ...p, rpmData: { ...(p.rpmData || {}), lkpd: next } }))}
          systemInstruction={lkpdSystemInstruction}
          onSystemInstructionChange={setLkpdSystemInstruction}
          canEditSystemInstruction={isLkpdSystemAdmin}
          isSystemInstructionCustom={Boolean(savedLkpdSystemInstruction.trim())}
          savingSystemInstruction={savingLkpdSystemInstruction}
          onSaveSystemInstruction={() => void handleSaveLkpdSystemInstruction()}
          onResetSystemInstruction={handleResetLkpdSystemInstruction}
          teacherBrief={lkpdTeacherBrief}
          onTeacherBriefChange={(val) => {
            setLkpdTeacherBrief(val);
            if (draft.rpmData?.lkpd) {
              mutateDraft((p) => ({
                ...p,
                rpmData: {
                  ...(p.rpmData || {}),
                  lkpd: p.rpmData?.lkpd ? { ...p.rpmData.lkpd, teacherGuidance: val } : p.rpmData?.lkpd,
                },
              }));
            }
          }}
          preferredApproach={lkpdPreferredApproach}
          onPreferredApproachChange={setLkpdPreferredApproach}
          targetMinutes={draft.totalMinutes}
          stage={{
            isGenerating: generatingKey === 'lkpd',
            elapsedSec,
            isEditing: Boolean(isEditingMap.lkpd),
            onToggleEdit: () => setIsEditingMap((m) => ({ ...m, lkpd: !m.lkpd })),
            onGenerate: () => void handleGenerateModule('lkpd'),
            onSaveSection: () => void handleSaveSingleModule('lkpd', 'LKPD'),
            onResetSection: () => void handleResetSingleModule('lkpd', 'LKPD'),
            history: metaOf('lkpd')?.history,
            onRestoreVersion: (entry) => void handleRestoreVersion('lkpd', entry),
            lastEngine: metaOf('lkpd')?.engine,
            lastUpdatedAt: metaOf('lkpd')?.updatedAt,
          }}
        />
      )}

      {/* STAGE 7 */}
      {activeStage === 'rubric' && (
        <RubricStagePanel
          rubric={draft.rpmData?.rubric}
          onChange={(next) => mutateDraft((p) => ({ ...p, rpmData: { ...(p.rpmData || {}), rubric: next } }))}
          stage={{
            isGenerating: generatingKey === 'rubric',
            elapsedSec,
            isEditing: Boolean(isEditingMap.rubric),
            onToggleEdit: () => setIsEditingMap((m) => ({ ...m, rubric: !m.rubric })),
            onGenerate: () => void handleGenerateModule('rubric'),
            onSaveSection: () => void handleSaveSingleModule('rubric', 'Rubrik Penilaian'),
            onResetSection: () => void handleResetSingleModule('rubric', 'Rubrik Penilaian'),
            history: metaOf('rubric')?.history,
            onRestoreVersion: (entry) => void handleRestoreVersion('rubric', entry),
            lastEngine: metaOf('rubric')?.engine,
            lastUpdatedAt: metaOf('rubric')?.updatedAt,
          }}
        />
      )}

      {/* STAGE 8 */}
      {activeStage === 'alignment' && (
        <AlignmentStagePanel
          report={draft.rpmData?.alignmentReport}
          stage={{
            isGenerating: generatingKey === 'alignment',
            elapsedSec,
            onGenerate: () => void handleGenerateModule('alignment'),
            onSaveSection: () => void handleSaveSingleModule('alignment', 'Validasi Keselarasan'),
            onResetSection: () => void handleResetSingleModule('alignment', 'Validasi Keselarasan'),
            history: metaOf('alignment')?.history,
            onRestoreVersion: (entry) => void handleRestoreVersion('alignment', entry),
            lastEngine: metaOf('alignment')?.engine,
            lastUpdatedAt: metaOf('alignment')?.updatedAt,
          }}
        />
      )}

      {/* STAGE 9 */}
      {activeStage === 'preview' && (
        <RppPrintPreview
          plan={draft}
          user={user}
          selectedTps={selectedTps}
          printPackage={(draft.rpmData?.printPackage || 'full_package') as PrintPackageOption}
          onChangePackage={(pkg) =>
            mutateDraft((p) => ({ ...p, rpmData: { ...(p.rpmData || {}), printPackage: pkg } }))
          }
        />
      )}

      {/* Footer Prev/Next Stage Navigation */}
      <div className="flex items-center justify-between pt-2">
        <button
          type="button"
          disabled={stageIdx <= 0}
          onClick={() => setActiveStage(STAGES[Math.max(0, stageIdx - 1)].key)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs sm:text-sm font-medium hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Tahap Sebelumnya</span>
        </button>
        <button
          type="button"
          disabled={stageIdx >= STAGES.length - 1}
          onClick={() => setActiveStage(STAGES[Math.min(STAGES.length - 1, stageIdx + 1)].key)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-medium hover:bg-emerald-700 disabled:opacity-40 cursor-pointer"
        >
          <span>Tahap Berikutnya</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
