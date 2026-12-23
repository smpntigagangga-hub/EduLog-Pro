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
  RpmLearningDesign,
  RpmLearningExperience,
  RpmLkpdModule,
  RpmModelKey,
  RpmModuleHistoryEntry,
  RpmModuleKey,
  RpmModularData,
  RpmRubricModule,
  SchoolCalendar,
  SchoolClass,
  Semester,
  TpAtpMappingDoc,
  UserProfile,
} from '../../types/edulog';
import { createSafeId } from '../../types/edulog';
import {
  buildEmptyExperienceForModel,
  computeTotalMinutes,
  createEmptyRpmData,
  detectDefaultMinutesPerJp,
  extractRpmContextFromEdulog,
  getLearningModelSpec,
  GRADUATE_DIMENSIONS,
  LEARNING_MODELS,
  normalizeExperienceMinutes,
  pushModuleHistory,
  syncRpmToFlatLessonPlanFields,
} from '../../utils/rppModels';
import {
  generateAlignmentLocally,
  generateAssessmentLocally,
  generateDesignLocally,
  generateExperienceLocally,
  generateLkpdLocally,
  generateRubricLocally,
  type RppModuleGenContext,
} from '../../utils/rppLocalFallback';
import { isStaticHostWithoutBackend, runTpAtpAsyncJob } from '../../utils/tpAtpApi';
import { RppDashboard } from './rpp/RppDashboard';
import { RppSectionShell } from './rpp/RppSectionShell';
import { RppPrintPreview, type PrintPackageOption } from './rpp/RppPrintPreview';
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
  activeClass: SchoolClass | null;
  userClasses: SchoolClass[];
  tps: LearningObjective[];
  materials: LearningMaterial[];
  curriculumPlans: CurriculumPlan[];
  tpAtpMappings: TpAtpMappingDoc[];
  effectiveWeeks: EffectiveWeekPlan[];
  lessonPlans: LessonPlan[];
  activeCalendar: SchoolCalendar | null;
  onSaveRpp: (
    rpp: LessonPlan,
    summary: string,
    options?: { silent?: boolean; skipRevision?: boolean },
  ) => Promise<boolean | void>;
  onDeleteRpp: (id: string) => Promise<void>;
  onArchiveRpp: (rpp: LessonPlan) => Promise<void>;
  onSaveTemplateFromRpp: (rpp: LessonPlan) => Promise<void>;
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
  activeClass,
  userClasses,
  tps,
  materials,
  curriculumPlans,
  tpAtpMappings,
  effectiveWeeks,
  lessonPlans,
  activeCalendar,
  onSaveRpp,
  onDeleteRpp,
  onArchiveRpp,
  onSaveTemplateFromRpp,
  notify,
}: RppModularViewProps) {
  const [viewMode, setViewMode] = useState<'dashboard' | 'editor'>('dashboard');
  const [activeStage, setActiveStage] = useState<StageKey>('source');
  const [draft, setDraft] = useState<LessonPlan | null>(null);
  const [isEditingMap, setIsEditingMap] = useState<Record<string, boolean>>({});
  const [generatingKey, setGeneratingKey] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [isDirty, setIsDirty] = useState(false);

  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const defaultMinutesPerJp = detectDefaultMinutesPerJp(user.educationLevel);

  const createNewDraft = useCallback((): LessonPlan => {
    const now = new Date().toISOString();
    const subject = activeClass?.subject || user.subject || 'Bahasa Indonesia';
    const academicYear = activeCalendar?.academicYear || activeClass?.academicYear || '2025/2026';
    const semester: Semester = activeCalendar?.semester || activeClass?.semester || 'Ganjil';
    const phase =
      user.educationLevel === 'SD'
        ? 'C'
        : user.educationLevel === 'SMA' || user.educationLevel === 'SMK'
          ? 'E'
          : 'D';
    const jpCount = 2;
    const totalMinutes = computeTotalMinutes(jpCount, defaultMinutesPerJp);
    return {
      id: createSafeId('rpp'),
      ownerId: user.uid,
      schoolId: user.schoolId || 'default',
      title: `RPP/RPM ${subject} — Pertemuan 1`,
      subject,
      phase,
      classId: activeClass?.id,
      className: activeClass?.name,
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
  }, [activeCalendar, activeClass, defaultMinutesPerJp, user]);

  const openEditor = useCallback(
    (plan: LessonPlan, initialStage: StageKey = 'source') => {
      const normalized: LessonPlan = {
        ...plan,
        jpCount: plan.jpCount || 2,
        minutesPerJp: plan.minutesPerJp || defaultMinutesPerJp,
        totalMinutes:
          plan.totalMinutes ||
          computeTotalMinutes(plan.jpCount || 2, plan.minutesPerJp || defaultMinutesPerJp),
        graduateDimensions: plan.graduateDimensions || [],
        materialIds: plan.materialIds || [],
        materialNames: plan.materialNames || [],
        rpmData:
          plan.rpmData ||
          createEmptyRpmData({
            schoolName: user.letterhead?.schoolName || user.schoolName,
            teacherName: user.fullName,
            teacherNip: user.nip || '',
            totalMinutes: plan.totalMinutes || computeTotalMinutes(2, defaultMinutesPerJp),
          }),
      };
      setDraft(normalized);
      setActiveStage(initialStage);
      setIsDirty(false);
      setSaveState('idle');
      setViewMode('editor');
    },
    [defaultMinutesPerJp, user],
  );

  const handleDuplicateNextMeeting = async (plan: LessonPlan) => {
    const now = new Date().toISOString();
    const match = (plan.meetingNumber || '').match(/(\d+)/);
    const nextNum = match ? Number(match[1]) + 1 : 2;
    const nextMeetingLabel = `Pertemuan ${nextNum}`;
    const copy: LessonPlan = {
      ...plan,
      id: createSafeId('rpp'),
      title: `${plan.title.replace(/Pertemuan\s*\d+/i, '').trim()} — ${nextMeetingLabel}`,
      meetingNumber: nextMeetingLabel,
      status: 'draft',
      version: 1,
      isArchived: false,
      createdAt: now,
      updatedAt: now,
    };
    await onSaveRpp(copy, `Duplikasi untuk ${nextMeetingLabel}`);
    openEditor(copy, 'identity');
  };

  const edulogCtx = useMemo(() => {
    if (!draft) return null;
    return extractRpmContextFromEdulog({
      subject: draft.subject,
      phase: draft.phase,
      academicYear: draft.academicYear,
      semester: draft.semester,
      classId: draft.classId,
      materials,
      tps,
      curriculumPlans,
      tpAtpMappings,
      effectiveWeeks,
    });
  }, [draft, materials, tps, curriculumPlans, tpAtpMappings, effectiveWeeks]);

  const classScopedTps = useMemo(() => {
    if (!draft) return [];
    const byClass = draft.classId ? tps.filter((t) => t.classId === draft.classId) : tps;
    return byClass.length > 0 ? byClass : tps;
  }, [draft, tps]);

  const selectedTps = useMemo(() => {
    if (!draft) return [];
    const set = new Set(draft.tpIds);
    return tps.filter((t) => set.has(t.id));
  }, [draft, tps]);

  const selectedElementOption = useMemo(() => {
    if (!draft || !edulogCtx) return null;
    return (
      edulogCtx.elementOptions.find(
        (e) => e.element.toLowerCase() === (draft.element || '').toLowerCase(),
      ) || null
    );
  }, [draft, edulogCtx]);

  const mutateDraft = useCallback((updater: (prev: LessonPlan) => LessonPlan) => {
    setDraft((prev) => {
      if (!prev) return prev;
      return updater(prev);
    });
    setIsDirty(true);
    setSaveState('idle');
  }, []);

  const persistDraft = useCallback(
    async (planToSave: LessonPlan, summary: string, options?: { silent?: boolean; skipRevision?: boolean }) => {
      setSaveState('saving');
      const now = new Date().toISOString();
      const synced = syncRpmToFlatLessonPlanFields({
        ...planToSave,
        version: options?.skipRevision ? planToSave.version : (planToSave.version || 1) + 1,
        updatedAt: now,
      });
      const ok = await onSaveRpp(synced, summary, options);
      if (ok !== false) {
        setDraft(synced);
        setIsDirty(false);
        setSaveState('saved');
      } else {
        setSaveState('error');
      }
      return ok;
    },
    [onSaveRpp],
  );

  // Debounced auto-save for seamless editing without lost work
  useEffect(() => {
    if (viewMode !== 'editor' || !draft || !isDirty || generatingKey) return;
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    autoSaveTimerRef.current = setTimeout(() => {
      void persistDraft(draft, 'Simpan otomatis perubahan RPP/RPM', {
        silent: true,
        skipRevision: true,
      });
    }, 1800);
    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    };
  }, [draft, isDirty, viewMode, generatingKey, persistDraft]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const buildAiContext = useCallback((): RppModuleGenContext | null => {
    if (!draft) return null;
    const design = draft.rpmData?.learningDesign;
    const selectedModel: RpmModelKey = design?.selectedModel || 'PBL';
    const totalMinutes = computeTotalMinutes(draft.jpCount || 2, draft.minutesPerJp || defaultMinutesPerJp);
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
      atpSteps: (design?.atpSteps || selectedElementOption?.atpSteps || []).map((a) => ({
        label: a.label,
        element: a.element,
      })),
      jpCount: draft.jpCount || 2,
      minutesPerJp: draft.minutesPerJp || defaultMinutesPerJp,
      totalMinutes,
      meetingCount: draft.meetingCount || 1,
      meetingLabel: draft.meetingNumber,
      selectedModel,
      customModelName: design?.customModelName,
      graduateDimensions: draft.graduateDimensions || [],
      teacherNotes: draft.notes,
      existingDesign: draft.rpmData?.learningDesign,
      existingExperience: draft.rpmData?.learningExperience,
      existingAssessment: draft.rpmData?.assessmentModule,
      existingLkpd: draft.rpmData?.lkpd,
      existingRubric: draft.rpmData?.rubric,
    };
  }, [draft, defaultMinutesPerJp, selectedElementOption, selectedTps]);

  const applyModuleResult = useCallback(
    async (
      moduleKey: Exclude<RpmModuleKey, 'identity'>,
      engine: 'ai' | 'local',
      result: unknown,
    ) => {
      if (!draft) return;
      const labels: Record<string, string> = {
        design: 'Desain Pembelajaran',
        experience: 'Pengalaman Belajar',
        assessment: 'Asesmen Pembelajaran',
        lkpd: 'LKPD',
        rubric: 'Rubrik Penilaian',
        alignment: 'Validasi Keselarasan',
      };
      const rpmPrev: RpmModularData = draft.rpmData || {};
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

      if (moduleKey === 'design') {
        const d = result as RpmLearningDesign;
        nextRpm.learningDesign = {
          ...d,
          atpSteps: rpmPrev.learningDesign?.atpSteps || selectedElementOption?.atpSteps || [],
          cpTextSnapshot: d.cpTextSnapshot || selectedElementOption?.cpText || '',
        };
      } else if (moduleKey === 'experience') {
        nextRpm.learningExperience = result as RpmLearningExperience;
      } else if (moduleKey === 'assessment') {
        nextRpm.assessmentModule = result as RpmAssessmentModule;
      } else if (moduleKey === 'lkpd') {
        nextRpm.lkpd = result as RpmLkpdModule;
      } else if (moduleKey === 'rubric') {
        nextRpm.rubric = result as RpmRubricModule;
      } else if (moduleKey === 'alignment') {
        nextRpm.alignmentReport = result as RpmAlignmentReport;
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

      const nextPlan: LessonPlan = { ...draft, rpmData: nextRpm };
      setDraft(nextPlan);
      await persistDraft(
        nextPlan,
        `${engine === 'ai' ? 'AI Gemini' : 'Mode Lokal'} memperbarui modul ${labels[moduleKey]}`,
      );
      notify(
        'success',
        engine === 'ai'
          ? `Modul ${labels[moduleKey]} berhasil dihasilkan AI dan disimpan.`
          : `Modul ${labels[moduleKey]} disusun via Mode Lokal (Gratis) dan disimpan.`,
      );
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

      const runLocal = () => {
        if (moduleKey === 'design') return generateDesignLocally(ctx);
        if (moduleKey === 'experience') return generateExperienceLocally(ctx);
        if (moduleKey === 'assessment') return generateAssessmentLocally(ctx);
        if (moduleKey === 'lkpd') return generateLkpdLocally(ctx);
        if (moduleKey === 'rubric') return generateRubricLocally(ctx);
        return generateAlignmentLocally(ctx);
      };

      try {
        if (isStaticHostWithoutBackend()) {
          const localData = runLocal();
          await applyModuleResult(moduleKey, 'local', localData);
          return;
        }
        const modelSpec = getLearningModelSpec(ctx.selectedModel);
        const apiRes = await runTpAtpAsyncJob<unknown>(
          '/api/rpp/generate-module/start',
          {
            module: moduleKey,
            context: {
              ...ctx,
              modelSyntax: modelSpec.syntax,
            },
          },
          (sec) => setElapsedSec(sec),
          controller.signal,
        );
        if (apiRes.ok) {
          await applyModuleResult(moduleKey, 'ai', apiRes.data);
        } else {
          notify('info', `${apiRes.error} Menggunakan Mode Lokal (Gratis) sebagai cadangan.`);
          await applyModuleResult(moduleKey, 'local', runLocal());
        }
      } finally {
        setGeneratingKey(null);
        setElapsedSec(0);
      }
    },
    [applyModuleResult, buildAiContext, notify],
  );

  const handleSaveSingleModule = async (moduleKey: RpmModuleKey, label: string) => {
    if (!draft) return;
    const prevRpm = draft.rpmData || {};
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
    const nextPlan: LessonPlan = { ...draft, rpmData: nextRpm };
    setIsEditingMap((m) => ({ ...m, [moduleKey]: false }));
    const ok = await persistDraft(nextPlan, `Menyimpan modul ${label}`);
    if (ok !== false) notify('success', `Modul ${label} disimpan.`);
  };

  const handleResetSingleModule = async (moduleKey: Exclude<RpmModuleKey, 'identity'>, label: string) => {
    if (!draft) return;
    const nextRpm: RpmModularData = { ...(draft.rpmData || {}) };
    if (moduleKey === 'design') {
      nextRpm.learningDesign = createEmptyRpmData({
        schoolName: nextRpm.schoolName || user.schoolName,
        teacherName: nextRpm.teacherName || user.fullName,
        totalMinutes: draft.totalMinutes || 80,
      }).learningDesign;
    } else if (moduleKey === 'experience') {
      nextRpm.learningExperience = buildEmptyExperienceForModel(
        nextRpm.learningDesign?.selectedModel || 'PBL',
        draft.totalMinutes || 80,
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
    const nextPlan: LessonPlan = { ...draft, rpmData: nextRpm };
    setDraft(nextPlan);
    await persistDraft(nextPlan, `Reset modul ${label}`);
    notify('info', `Modul ${label} direset. Modul lainnya tetap aman.`);
  };

  const handleRestoreVersion = async (
    moduleKey: Exclude<RpmModuleKey, 'identity'>,
    entry: RpmModuleHistoryEntry,
  ) => {
    if (!draft) return;
    const nextRpm: RpmModularData = { ...(draft.rpmData || {}) };
    if (moduleKey === 'design') nextRpm.learningDesign = entry.snapshot as RpmLearningDesign;
    if (moduleKey === 'experience') nextRpm.learningExperience = entry.snapshot as RpmLearningExperience;
    if (moduleKey === 'assessment') nextRpm.assessmentModule = entry.snapshot as RpmAssessmentModule;
    if (moduleKey === 'lkpd') nextRpm.lkpd = entry.snapshot as RpmLkpdModule;
    if (moduleKey === 'rubric') nextRpm.rubric = entry.snapshot as RpmRubricModule;
    if (moduleKey === 'alignment') nextRpm.alignmentReport = entry.snapshot as RpmAlignmentReport;
    const nextPlan: LessonPlan = { ...draft, rpmData: nextRpm };
    setDraft(nextPlan);
    await persistDraft(nextPlan, `Memulihkan versi modul ${moduleKey}`);
    notify('success', 'Versi modul sebelumnya berhasil dipulihkan.');
  };

  if (viewMode === 'dashboard' || !draft) {
    return (
      <RppDashboard
        lessonPlans={lessonPlans}
        onCreateNew={() => openEditor(createNewDraft(), 'source')}
        onEdit={(plan) => openEditor(plan, 'source')}
        onPreview={(plan) => openEditor(plan, 'preview')}
        onDuplicateNextMeeting={(plan) => void handleDuplicateNextMeeting(plan)}
        onArchive={(plan) => void onArchiveRpp(plan)}
        onSaveTemplate={(plan) => void onSaveTemplateFromRpp(plan)}
        onDelete={(id) => void onDeleteRpp(id)}
      />
    );
  }

  const design = draft.rpmData?.learningDesign;
  const selectedModelKey: RpmModelKey = design?.selectedModel || 'PBL';
  const modelSpec = getLearningModelSpec(selectedModelKey);
  const stageIdx = STAGES.findIndex((s) => s.key === activeStage);
  const metaOf = (key: RpmModuleKey) => draft.rpmData?.moduleMeta?.[key];

  const toggleTpSelection = (tpId: string) => {
    mutateDraft((prev) => {
      const exists = prev.tpIds.includes(tpId);
      return {
        ...prev,
        tpIds: exists ? prev.tpIds.filter((id) => id !== tpId) : [...prev.tpIds, tpId],
      };
    });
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

  const handleTimeChange = (jpCount: number, minutesPerJp: number) => {
    mutateDraft((prev) => {
      const safeJp = Math.max(1, Math.min(40, Math.round(jpCount) || 1));
      const safeMin = Math.max(10, Math.min(120, Math.round(minutesPerJp) || 40));
      const total = computeTotalMinutes(safeJp, safeMin);
      const nextExp = prev.rpmData?.learningExperience
        ? normalizeExperienceMinutes(prev.rpmData.learningExperience, total)
        : undefined;
      return {
        ...prev,
        jpCount: safeJp,
        minutesPerJp: safeMin,
        totalMinutes: total,
        timeAllocation: `${safeJp} JP × ${safeMin} menit (${total} menit)`,
        rpmData: {
          ...(prev.rpmData || {}),
          learningExperience: nextExp,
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
            onClick={() => setViewMode('dashboard')}
            className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 shrink-0 cursor-pointer"
            title="Kembali ke daftar RPP/RPM"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 truncate">{draft.title}</h2>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {draft.subject} · Fase {draft.phase} · {draft.className || 'Semua Kelas'} · {draft.timeAllocation}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 inline-flex items-center gap-1.5">
            {saveState === 'saving' ? (
              <>
                <Loader2 className="w-3 h-3 animate-spin" />
                <span>Menyimpan...</span>
              </>
            ) : saveState === 'saved' ? (
              <>
                <Check className="w-3 h-3 text-emerald-600" />
                <span className="text-emerald-700">Tersimpan otomatis</span>
              </>
            ) : saveState === 'error' ? (
              <span className="text-rose-600">Gagal simpan otomatis</span>
            ) : isDirty ? (
              <span>Belum disimpan</span>
            ) : (
              <span>Siap</span>
            )}
          </span>

          <select
            value={draft.status}
            onChange={(e) => mutateDraft((p) => ({ ...p, status: e.target.value as AdminDocStatus }))}
            className="px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-700"
          >
            <option value="draft">Status: Draf</option>
            <option value="review">Status: Siap Ditinjau</option>
            <option value="needs_update">Status: Perlu Revisi</option>
            <option value="final">Status: Final / Disetujui</option>
          </select>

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
            onClick={() => void persistDraft(draft, 'Simpan manual dokumen RPP/RPM')}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Simpan Dokumen</span>
          </button>
        </div>
      </div>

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

      {/* STAGE 1: Integrasi Data Materi, Elemen, CP, TP & ATP */}
      {activeStage === 'source' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5 shadow-sm">
          <div>
            <h3 className="text-base font-bold text-slate-900">Tahap 1 — Ambil Data Pembelajaran dari EduLog Pro</h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Pilih kelas, mata pelajaran, materi, elemen, TP, dan ATP yang sudah tersedia. Sistem tidak akan membuat atau mengubah CP/TP/ATP tanpa persetujuan Anda.
            </p>
          </div>

          {edulogCtx && edulogCtx.warnings.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 space-y-1">
              {edulogCtx.warnings.map((w, i) => (
                <p key={i} className="text-xs text-amber-900 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>{w}</span>
                </p>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <label className="space-y-1">
              <span className="font-semibold text-slate-700">Kelas</span>
              <select
                value={draft.classId || ''}
                onChange={(e) => {
                  const cls = userClasses.find((c) => c.id === e.target.value);
                  mutateDraft((p) => ({
                    ...p,
                    classId: cls?.id || undefined,
                    className: cls?.name || undefined,
                    subject: cls?.subject || p.subject,
                    academicYear: cls?.academicYear || p.academicYear,
                    semester: cls?.semester || p.semester,
                  }));
                }}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="">-- Pilih Kelas --</option>
                {userClasses.map((c) => (
                  <option key={c.id} value={c.id}>{c.name} ({c.subject})</option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-700">Mata Pelajaran</span>
              <input
                type="text"
                value={draft.subject}
                onChange={(e) => mutateDraft((p) => ({ ...p, subject: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-700">Fase</span>
              <select
                value={draft.phase}
                onChange={(e) => mutateDraft((p) => ({ ...p, phase: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                {['A', 'B', 'C', 'D', 'E', 'F'].map((ph) => (
                  <option key={ph} value={ph}>Fase {ph}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-700">Semester / TP</span>
              <div className="flex gap-1.5">
                <select
                  value={draft.semester}
                  onChange={(e) => mutateDraft((p) => ({ ...p, semester: e.target.value as Semester }))}
                  className="px-2 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="Ganjil">Ganjil</option>
                  <option value="Genap">Genap</option>
                </select>
                <input
                  type="text"
                  value={draft.academicYear}
                  onChange={(e) => mutateDraft((p) => ({ ...p, academicYear: e.target.value }))}
                  className="w-full px-2 py-2 border border-slate-200 rounded-lg"
                />
              </div>
            </label>
          </div>

          {/* Element & CP Picker */}
          {edulogCtx && edulogCtx.elementOptions.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-800">Pilih Elemen &amp; CP (dari CP–TP–ATP)</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {edulogCtx.elementOptions.map((opt) => {
                  const isSelected = (draft.element || '').toLowerCase() === opt.element.toLowerCase();
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => {
                        mutateDraft((p) => ({
                          ...p,
                          element: opt.element,
                          cpId: opt.cpId,
                          tpIds: opt.linkedTpIds.length > 0 ? opt.linkedTpIds : p.tpIds,
                          rpmData: {
                            ...(p.rpmData || {}),
                            learningDesign: {
                              ...(p.rpmData?.learningDesign || { selectedModel: 'PBL' }),
                              cpTextSnapshot: opt.cpText,
                              atpSteps: opt.atpSteps,
                            },
                          },
                        }));
                      }}
                      className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-emerald-50 border-emerald-500 ring-1 ring-emerald-500/30'
                          : 'bg-white border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900">{opt.element}</span>
                        <span className="text-[10px] px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                          {opt.linkedTpIds.length} TP · {opt.atpSteps.length} ATP
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 line-clamp-2 mt-1">{opt.cpText || opt.sourceLabel}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Material Picker */}
          {edulogCtx && edulogCtx.materialOptions.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-800">Pilih Materi Pembelajaran (dari Kelola Materi)</p>
              <div className="flex flex-wrap gap-2">
                {edulogCtx.materialOptions.map((m) => {
                  const picked = (draft.materialIds || []).includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        mutateDraft((p) => {
                          const ids = p.materialIds || [];
                          const nextIds = picked ? ids.filter((x) => x !== m.id) : [...ids, m.id];
                          const nextNames = materials.filter((mm) => nextIds.includes(mm.id)).map((mm) => mm.name);
                          return {
                            ...p,
                            materialIds: nextIds,
                            materialNames: nextNames,
                            unitName: nextNames[0] || p.unitName,
                            title: nextNames[0] ? `RPP/RPM ${p.subject}: ${nextNames[0]} — ${p.meetingNumber || 'Pertemuan 1'}` : p.title,
                            rpmData: {
                              ...(p.rpmData || {}),
                              materialDescription: materials.filter((mm) => nextIds.includes(mm.id)).map((mm) => mm.description).filter(Boolean).join('\n'),
                            },
                          };
                        });
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                        picked
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {m.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* TP Multi-Select Picker (never mutates original TP) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-800">
                Pilih Tujuan Pembelajaran (TP) — {draft.tpIds.length} terpilih
              </p>
              <span className="text-[11px] text-slate-500">Teks asli TP terjaga (tidak diubah)</span>
            </div>
            {classScopedTps.length === 0 ? (
              <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl p-4">
                Belum ada TP pada kelas ini. Tambahkan di menu Nilai &amp; TP terlebih dahulu.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                {classScopedTps.map((tp) => {
                  const checked = draft.tpIds.includes(tp.id);
                  return (
                    <label
                      key={tp.id}
                      className={`flex items-start gap-2.5 p-3 rounded-xl border text-xs cursor-pointer ${
                        checked ? 'bg-emerald-50/70 border-emerald-400' : 'bg-white border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleTpSelection(tp.id)}
                        className="mt-0.5 accent-emerald-600"
                      />
                      <div>
                        <span className="font-bold text-slate-900">{tp.code}</span>
                        <span className="text-slate-700 ml-1.5">{tp.description}</span>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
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
            <label className="space-y-1">
              <span className="font-semibold text-slate-700">Jumlah JP</span>
              <input
                type="number"
                min={1}
                max={40}
                value={draft.jpCount || 2}
                onChange={(e) => handleTimeChange(Number(e.target.value), draft.minutesPerJp || defaultMinutesPerJp)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-700">Menit per JP</span>
              <input
                type="number"
                min={10}
                max={120}
                value={draft.minutesPerJp || defaultMinutesPerJp}
                onChange={(e) => handleTimeChange(draft.jpCount || 2, Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-700">Total Menit (Otomatis)</span>
              <input
                type="text"
                readOnly
                value={`${draft.totalMinutes || computeTotalMinutes(draft.jpCount || 2, draft.minutesPerJp || defaultMinutesPerJp)} menit`}
                className="w-full px-3 py-2 border border-emerald-200 bg-emerald-50 text-emerald-900 font-bold rounded-lg"
              />
            </label>
          </div>

          {edulogCtx?.effectiveWeeksRef && (
            <p className="text-[11px] bg-sky-50 border border-sky-200 text-sky-800 rounded-lg px-3 py-2">
              Referensi Minggu Efektif: <strong>{edulogCtx.effectiveWeeksRef}</strong>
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
