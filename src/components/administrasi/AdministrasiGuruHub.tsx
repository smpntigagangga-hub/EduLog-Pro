import { lazy, Suspense, useMemo, useState } from 'react';
import {
  FolderKanban,
  CalendarDays,
  Calculator,
  BookMarked,
  FileText,
  Clock,
  Archive,
  LayoutDashboard,
  ArrowRight,
  AlertTriangle,
  CheckCircle2,
  FilePenLine,
  RefreshCw,
  TableProperties,
} from 'lucide-react';
import type {
  AdminArchiveItem,
  AdminDocStatus,
  CalendarAnalysisRecord,
  CurriculumPlan,
  DocumentRevision,
  DocumentTemplate,
  EffectiveWeekPlan,
  LearningMaterial,
  LearningObjective,
  LessonPlan,
  OfficialScheduleFile,
  SchoolCalendar,
  SchoolBackupConfig,
  SchoolClass,
  Semester,
  StudentGrade,
  TeacherCalendarEvent,
  TeachingJournal,
  TeachingSchedule,
  TpAtpMappingDoc,
  UserProfile,
} from '../../types/edulog';
import {
  ADMIN_STATUS_META,
  calculateEffectiveWeeksFromCalendar,
  computeAdminModuleSummaries,
} from '../../utils/adminCalc';
import { ViewLoadingFallback } from '../ViewLoadingFallback';

const KalenderPendidikanView = lazy(() =>
  import('./KalenderPendidikanView').then((m) => ({ default: m.KalenderPendidikanView })),
);
const MingguEfektifView = lazy(() =>
  import('./MingguEfektifView').then((m) => ({ default: m.MingguEfektifView })),
);
const ProtaPromesView = lazy(() =>
  import('./ProtaPromesView').then((m) => ({ default: m.ProtaPromesView })),
);
const CpTpAtpView = lazy(() =>
  import('./CpTpAtpView').then((m) => ({ default: m.CpTpAtpView })),
);
const RppModularView = lazy(() =>
  import('./RppModularView').then((m) => ({ default: m.RppModularView })),
);
const JadwalPelajaranView = lazy(() =>
  import('./JadwalPelajaranView').then((m) => ({ default: m.JadwalPelajaranView })),
);
const ArsipDokumenView = lazy(() =>
  import('./ArsipDokumenView').then((m) => ({ default: m.ArsipDokumenView })),
);

type AdminGuruTab =
  | 'dashboard'
  | 'kalender'
  | 'minggu_efektif'
  | 'prota_promes'
  | 'cp_tp_atp'
  | 'rpp'
  | 'jadwal'
  | 'arsip';

interface AdministrasiGuruHubProps {
  user: UserProfile;
  mode: 'cloud' | 'demo';
  activeClass: SchoolClass | null;
  userClasses: SchoolClass[];
  activeSemester?: Semester;
  onSemesterChange?: (sem: Semester) => void;
  tps: LearningObjective[];
  allTps?: LearningObjective[];
  materials?: LearningMaterial[];
  onNavigateToTp?: () => void;
  grades: StudentGrade[];
  journals: TeachingJournal[];
  schoolCalendars: SchoolCalendar[];
  calendarAnalyses: CalendarAnalysisRecord[];
  teacherCalendarEvents: TeacherCalendarEvent[];
  effectiveWeeks: EffectiveWeekPlan[];
  curriculumPlans: CurriculumPlan[];
  tpAtpMappings: TpAtpMappingDoc[];
  lessonPlans: LessonPlan[];
  teachingSchedules: TeachingSchedule[];
  officialScheduleFiles?: OfficialScheduleFile[];
  documentTemplates: DocumentTemplate[];
  adminArchives: AdminArchiveItem[];
  documentRevisions: DocumentRevision[];
  onSaveCalendar: (cal: SchoolCalendar, summary: string) => Promise<void>;
  onDeleteCalendar: (cal: SchoolCalendar) => Promise<void>;
  onSaveAnalysis: (record: CalendarAnalysisRecord) => Promise<boolean | void | { ok: boolean; error?: string }>;
  onApproveAnalysis: (
    record: CalendarAnalysisRecord,
    targetSemester: Semester,
    startDate: string,
    endDate: string,
    previousCalendar: SchoolCalendar | null,
  ) => Promise<boolean | void | { ok: boolean; error?: string }>;
  onDeleteAnalysis: (id: string, storagePath?: string, localFileId?: string) => Promise<void>;
  onSavePersonalEvent: (ev: TeacherCalendarEvent) => Promise<void>;
  onDeletePersonalEvent: (id: string) => Promise<void>;
  onSaveEffectiveWeekPlan: (
    plan: EffectiveWeekPlan,
    summary: string,
    options?: { silent?: boolean; skipRevision?: boolean },
  ) => Promise<boolean | void>;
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
  onSaveSchedule: (schedule: TeachingSchedule, summary: string) => Promise<void>;
  onDeleteSchedule: (id: string) => Promise<void>;
  onUploadOfficialFile?: (params: {
    file: File;
    title: string;
    academicYear: string;
    semester: Semester;
    isPublished: boolean;
  }) => Promise<void>;
  onToggleOfficialFilePublish?: (
    fileDoc: OfficialScheduleFile,
    isPublished: boolean,
  ) => Promise<void>;
  onDeleteOfficialFile?: (fileDoc: OfficialScheduleFile) => Promise<void>;
  onRestoreArchive: (item: AdminArchiveItem) => Promise<void>;
  onDeleteArchive: (id: string) => Promise<void>;
  onUseTemplate: (tpl: DocumentTemplate) => Promise<void>;
  onDeleteTemplate: (id: string) => Promise<void>;
  schoolBackupConfig?: SchoolBackupConfig | null;
  notify: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
}

const MODULE_ICONS = {
  kalender: CalendarDays,
  minggu_efektif: Calculator,
  cp_tp_atp: BookMarked,
  rpp: FileText,
  jadwal: Clock,
};

export function AdministrasiGuruHub({
  user,
  mode,
  activeClass,
  userClasses,
  activeSemester: controlledSemester,
  onSemesterChange: onControlledSemesterChange,
  tps,
  allTps,
  materials = [],
  onNavigateToTp,
  grades,
  journals,
  schoolCalendars,
  calendarAnalyses,
  teacherCalendarEvents,
  effectiveWeeks,
  curriculumPlans,
  tpAtpMappings,
  lessonPlans,
  teachingSchedules,
  officialScheduleFiles = [],
  documentTemplates,
  adminArchives,
  documentRevisions,
  onSaveCalendar,
  onDeleteCalendar,
  onSaveAnalysis,
  onApproveAnalysis,
  onDeleteAnalysis,
  onSavePersonalEvent,
  onDeletePersonalEvent,
  onSaveEffectiveWeekPlan,
  onSaveCurriculumPlan,
  onDeleteCurriculumPlan,
  onSaveTpAtpMapping,
  onDeleteTpAtpMapping,
  onSaveTp,
  onDeleteTp,
  onSaveMaterial,
  onDeleteMaterial,
  onSaveRpp,
  onDeleteRpp,
  onArchiveRpp,
  onSaveTemplateFromRpp,
  onSaveSchedule,
  onDeleteSchedule,
  onUploadOfficialFile,
  onToggleOfficialFilePublish,
  onDeleteOfficialFile,
  onRestoreArchive,
  onDeleteArchive,
  onUseTemplate,
  onDeleteTemplate,
  schoolBackupConfig,
  notify,
}: AdministrasiGuruHubProps) {
  const isBk = user.role === 'bk';
  const [subTab, setSubTab] = useState<AdminGuruTab>(isBk ? 'jadwal' : 'dashboard');

  const sortedCalendars = useMemo(
    () => [...schoolCalendars].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [schoolCalendars],
  );
  const semesterStorageKey = `edulog_admin_active_semester_${user.uid}`;
  const [localActiveSemester, setLocalActiveSemester] = useState<Semester>(() => {
    try {
      const saved = localStorage.getItem(semesterStorageKey);
      if (saved === 'Ganjil' || saved === 'Genap') return saved;
    } catch {
      // ignore
    }
    const pub = sortedCalendars.find((c) => c.status === 'published') || sortedCalendars[0];
    return pub?.semester || activeClass?.semester || 'Genap';
  });
  const activeSemester: Semester = controlledSemester || localActiveSemester;

  const handleSemesterChange = (sem: Semester) => {
    setLocalActiveSemester(sem);
    onControlledSemesterChange?.(sem);
    try {
      localStorage.setItem(semesterStorageKey, sem);
    } catch {
      // ignore
    }
  };

  const activeCalendar =
    sortedCalendars.find((c) => c.semester === activeSemester && c.status === 'published') ||
    sortedCalendars.find((c) => c.semester === activeSemester) ||
    sortedCalendars.find((c) => c.status === 'published') ||
    sortedCalendars[0] ||
    null;
  const activeCalendarForSemester =
    sortedCalendars.find((c) => c.semester === activeSemester && c.status === 'published') ||
    sortedCalendars.find((c) => c.semester === activeSemester) ||
    null;

  const cps = useMemo(
    () => curriculumPlans.filter((p) => p.planType === 'cp' && !p.isArchived),
    [curriculumPlans],
  );
  const atps = useMemo(
    () => curriculumPlans.filter((p) => p.planType === 'atp' && !p.isArchived),
    [curriculumPlans],
  );
  const activeRpps = useMemo(
    () => lessonPlans.filter((r) => !r.isArchived),
    [lessonPlans],
  );

  const moduleSummaries = useMemo(
    () =>
      computeAdminModuleSummaries({
        activeCalendar,
        effectiveWeeks,
        cps,
        tps,
        atps,
        lessonPlans,
        schedules: teachingSchedules,
      }),
    [activeCalendar, effectiveWeeks, cps, tps, atps, lessonPlans, teachingSchedules],
  );

  const latestEffectiveWeekPlan = useMemo(
    () => [...effectiveWeeks].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] || null,
    [effectiveWeeks],
  );

  const totalEffectiveJp = useMemo(() => {
    if (!activeCalendar || !latestEffectiveWeekPlan) return null;
    const calc = calculateEffectiveWeeksFromCalendar(
      activeCalendar,
      latestEffectiveWeekPlan.monthOverrides || [],
      latestEffectiveWeekPlan.jpPerWeek,
      latestEffectiveWeekPlan.meetingsPerWeek,
      latestEffectiveWeekPlan.schoolDays,
      {
        calculationMode: latestEffectiveWeekPlan.calculationMode || 'week_based',
        semester: latestEffectiveWeekPlan.semester,
        academicYear: latestEffectiveWeekPlan.academicYear,
      },
    );
    return calc.totalJp;
  }, [activeCalendar, latestEffectiveWeekPlan]);

  // Overall progress based strictly on real module statuses
  const progressInfo = useMemo(() => {
    const scoreMap: Record<AdminDocStatus, number> = {
      not_created: 0,
      needs_update: 50,
      draft: 40,
      review: 75,
      final: 100,
    };
    const total = moduleSummaries.reduce((s, m) => s + scoreMap[m.status], 0);
    const pct = moduleSummaries.length > 0 ? Math.round(total / moduleSummaries.length) : 0;
    const finalCount = moduleSummaries.filter((m) => m.status === 'final').length;
    return { pct, finalCount, totalModules: moduleSummaries.length };
  }, [moduleSummaries]);

  // Real recent, draft, and needs-update document lists
  const docFeed = useMemo(() => {
    const items: Array<{
      id: string;
      tab: AdminGuruTab;
      kind: string;
      title: string;
      status: AdminDocStatus;
      updatedAt: string;
    }> = [];
    const calVer = activeCalendar?.version ?? null;

    if (activeCalendar) {
      items.push({
        id: activeCalendar.id,
        tab: 'kalender',
        kind: 'Kalender',
        title: `Kalender TA ${activeCalendar.academicYear} (${activeCalendar.semester})`,
        status: activeCalendar.status === 'published' ? 'final' : 'draft',
        updatedAt: activeCalendar.updatedAt,
      });
    }
    effectiveWeeks.forEach((p) => {
      const outdated = calVer !== null && p.calendarVersion < calVer;
      items.push({
        id: p.id,
        tab: 'minggu_efektif',
        kind: 'Minggu Efektif',
        title: `RME ${p.subject} (${p.semester})`,
        status: outdated ? 'needs_update' : p.status,
        updatedAt: p.updatedAt,
      });
    });
    curriculumPlans
      .filter((c) => !c.isArchived)
      .forEach((c) => {
        const outdated =
          c.planType === 'atp' &&
          calVer !== null &&
          c.calendarVersion !== undefined &&
          c.calendarVersion < calVer;
        items.push({
          id: c.id,
          tab: 'cp_tp_atp',
          kind: c.planType.toUpperCase(),
          title: c.title || `${c.planType.toUpperCase()} ${c.subject}${c.element ? ` — ${c.element}` : ''}`,
          status: outdated ? 'needs_update' : c.status,
          updatedAt: c.updatedAt,
        });
      });
    activeRpps.forEach((r) => {
      const outdated =
        calVer !== null && r.calendarVersion !== undefined && r.calendarVersion < calVer;
      items.push({
        id: r.id,
        tab: 'rpp',
        kind: 'RPP Modular',
        title: r.title,
        status: outdated ? 'needs_update' : r.status,
        updatedAt: r.updatedAt,
      });
    });
    teachingSchedules.forEach((s) => {
      items.push({
        id: s.id,
        tab: 'jadwal',
        kind: 'Jadwal',
        title: s.title,
        status: s.status,
        updatedAt: s.updatedAt,
      });
    });

    items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return {
      recent: items.slice(0, 5),
      drafts: items.filter((i) => i.status === 'draft' || i.status === 'review'),
      needsUpdate: items.filter((i) => i.status === 'needs_update'),
    };
  }, [activeCalendar, effectiveWeeks, curriculumPlans, activeRpps, teachingSchedules]);

  const calendarChangeNotices = useMemo(() => {
    const notices: string[] = [];
    if (!activeCalendar) return notices;
    if (latestEffectiveWeekPlan && latestEffectiveWeekPlan.calendarVersion < activeCalendar.version) {
      notices.push(
        `Rincian Minggu Efektif (${latestEffectiveWeekPlan.subject}) disusun berdasarkan kalender v${latestEffectiveWeekPlan.calendarVersion}, sedangkan kalender resmi sudah v${activeCalendar.version}. Periksa ulang perhitungan minggu efektif.`,
      );
    }
    const outdatedAtps = atps.filter(
      (a) => a.calendarVersion !== undefined && a.calendarVersion < activeCalendar.version,
    );
    if (outdatedAtps.length > 0) {
      notices.push(
        `${outdatedAtps.length} ATP perlu ditinjau ulang karena kalender sekolah diperbarui ke v${activeCalendar.version}.`,
      );
    }
    const outdatedRpps = activeRpps.filter(
      (r) => r.calendarVersion !== undefined && r.calendarVersion < activeCalendar.version,
    );
    if (outdatedRpps.length > 0) {
      notices.push(
        `${outdatedRpps.length} RPP Modular terkait kalender versi lama. Dokumen final tidak diubah otomatis.`,
      );
    }
    return notices;
  }, [activeCalendar, latestEffectiveWeekPlan, atps, activeRpps]);

  const allNavItems: Array<{ id: AdminGuruTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'dashboard', label: 'Ringkasan', icon: LayoutDashboard },
    { id: 'kalender', label: 'Kalender', icon: CalendarDays },
    { id: 'minggu_efektif', label: 'Minggu Efektif', icon: Calculator },
    { id: 'cp_tp_atp', label: 'CP, TP & ATP', icon: BookMarked },
    { id: 'prota_promes', label: 'Prota & Promes', icon: TableProperties },
    { id: 'rpp', label: 'RPP Modular', icon: FileText },
    { id: 'jadwal', label: 'Jadwal', icon: Clock },
    { id: 'arsip', label: 'Arsip & Riwayat', icon: Archive },
  ];
  const navItems = isBk
    ? allNavItems.filter((item) => item.id === 'kalender' || item.id === 'jadwal')
    : allNavItems;

  const subjectLabel = activeClass?.subject || user.subject || '-';
  const academicYearLabel =
    activeCalendarForSemester?.academicYear ||
    activeCalendar?.academicYear ||
    activeClass?.academicYear ||
    '2026/2027';
  const semesterLabel = activeSemester;

  return (
    <div className="space-y-6">
      {/* Sub-navigation bar + persistent Semester Ganjil/Genap switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = subTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSubTab(item.id)}
                className={`shrink-0 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="shrink-0 inline-flex items-center gap-2 self-start lg:self-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-1 shadow-xs">
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 pl-2 pr-0.5 uppercase tracking-wide">
            Semester
          </span>
          {(['Ganjil', 'Genap'] as Semester[]).map((sem) => {
            const isSelected = activeSemester === sem;
            return (
              <button
                key={sem}
                type="button"
                onClick={() => handleSemesterChange(sem)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  isSelected
                    ? sem === 'Ganjil'
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {sem}
              </button>
            );
          })}
        </div>
      </div>

      {/* DASHBOARD */}
      {subTab === 'dashboard' && (
        <div className="space-y-6">
          {/* Identity Banner */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                    <FolderKanban className="w-5 h-5" />
                  </div>
                  <div>
                    <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
                      Administrasi Guru
                    </h1>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Pusat perencanaan kurikulum terintegrasi dengan Bank TP, Nilai, Jurnal & Nilai Rapot.
                    </p>
                  </div>
                </div>
              </div>

              <div className="w-full lg:w-72 space-y-1.5">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span className="text-slate-600 dark:text-slate-300">Progres Administrasi</span>
                  <span className="text-indigo-600 dark:text-indigo-400 tabular-nums">
                    {progressInfo.pct}% ({progressInfo.finalCount}/{progressInfo.totalModules} Final)
                  </span>
                </div>
                <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-indigo-600 transition-all duration-300"
                    style={{ width: `${progressInfo.pct}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
              <div>
                <div className="text-slate-400">Nama Guru</div>
                <div className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                  {user.fullName}
                </div>
              </div>
              <div>
                <div className="text-slate-400">NIP</div>
                <div className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                  {user.nip || '-'}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Sekolah</div>
                <div className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                  {user.schoolName}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Mata Pelajaran</div>
                <div className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                  {subjectLabel}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Tahun Ajaran</div>
                <div className="font-semibold text-slate-800 dark:text-slate-100">
                  {academicYearLabel}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Semester</div>
                <div className="font-semibold text-slate-800 dark:text-slate-100">
                  {semesterLabel}
                </div>
              </div>
            </div>
          </div>

          {/* Calendar change notifications */}
          {calendarChangeNotices.length > 0 && (
            <div className="rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-800 dark:text-amber-300">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                Pemberitahuan Perubahan Kalender Sekolah
                {activeCalendar?.changeSummary ? ` — "${activeCalendar.changeSummary}"` : ''}
              </div>
              <ul className="list-disc pl-5 text-xs text-amber-800 dark:text-amber-200 space-y-1">
                {calendarChangeNotices.map((msg, idx) => (
                  <li key={idx}>{msg}</li>
                ))}
              </ul>
            </div>
          )}

          {/* 5 Module Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {moduleSummaries.map((mod) => {
              const Icon = MODULE_ICONS[mod.id];
              const meta = ADMIN_STATUS_META[mod.status];
              return (
                <div
                  key={mod.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between gap-4 hover:border-indigo-300 dark:hover:border-indigo-800 transition-colors"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                        <Icon className="w-5 h-5" />
                      </div>
                      <span
                        className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full ${meta.badgeClass}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
                        {meta.label}
                      </span>
                    </div>
                    <div className="space-y-1">
                      <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
                        {mod.title}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                        {mod.description}
                      </p>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      {mod.countLabel}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSubTab(mod.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      Buka
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}

            {/* Arsip Administrasi quick card */}
            <div className="bg-slate-50 dark:bg-slate-900/60 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-5 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="w-10 h-10 rounded-xl bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center border border-slate-200 dark:border-slate-700">
                  <Archive className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
                    Arsip & Riwayat Revisi
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Kelola arsip semester, template siap pakai, serta catatan riwayat perubahan dokumen.
                  </p>
                </div>
              </div>
              <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {adminArchives.length} arsip · {documentTemplates.length} template
                </span>
                <button
                  type="button"
                  onClick={() => setSubTab('arsip')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs font-semibold cursor-pointer"
                >
                  Buka
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Real document status panels */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                Dokumen Terbaru ({docFeed.recent.length})
              </div>
              {docFeed.recent.length === 0 ? (
                <p className="text-xs text-slate-400">Belum ada dokumen.</p>
              ) : (
                <ul className="space-y-2">
                  {docFeed.recent.map((item) => (
                    <li key={`${item.kind}_${item.id}`}>
                      <button
                        type="button"
                        onClick={() => setSubTab(item.tab)}
                        className="w-full text-left p-2.5 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                            {item.title}
                          </span>
                          <span className="text-[10px] text-slate-400 shrink-0">
                            {item.kind}
                          </span>
                        </div>
                        <div className="mt-1 text-[10px] text-slate-400">
                          {ADMIN_STATUS_META[item.status].label} · {item.updatedAt.slice(0, 10)}
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
                <FilePenLine className="w-4 h-4 text-amber-500" />
                Draf & Perlu Diperiksa ({docFeed.drafts.length})
              </div>
              {docFeed.drafts.length === 0 ? (
                <p className="text-xs text-slate-400">Tidak ada dokumen draf saat ini.</p>
              ) : (
                <ul className="space-y-2">
                  {docFeed.drafts.slice(0, 5).map((item) => (
                    <li key={`d_${item.kind}_${item.id}`}>
                      <button
                        type="button"
                        onClick={() => setSubTab(item.tab)}
                        className="w-full text-left p-2.5 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
                      >
                        <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                          {item.title}
                        </div>
                        <div className="text-[10px] text-amber-600 dark:text-amber-400">
                          {item.kind} · {ADMIN_STATUS_META[item.status].label}
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
                <RefreshCw className="w-4 h-4 text-rose-500" />
                Perlu Diperbarui ({docFeed.needsUpdate.length})
              </div>
              {docFeed.needsUpdate.length === 0 ? (
                <p className="text-xs text-slate-400">Seluruh dokumen selaras dengan kalender terbaru.</p>
              ) : (
                <ul className="space-y-2">
                  {docFeed.needsUpdate.slice(0, 5).map((item) => (
                    <li key={`u_${item.kind}_${item.id}`}>
                      <button
                        type="button"
                        onClick={() => setSubTab(item.tab)}
                        className="w-full text-left p-2.5 rounded-xl hover:bg-rose-50/50 dark:hover:bg-rose-950/20 transition-colors cursor-pointer"
                      >
                        <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                          {item.title}
                        </div>
                        <div className="text-[10px] text-rose-600 dark:text-rose-400">
                          {item.kind} · Kalender diperbarui
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      <Suspense fallback={<ViewLoadingFallback label="Memuat modul administrasi..." />}>
      {subTab === 'kalender' && (
        <KalenderPendidikanView
          user={user}
          mode={mode}
          calendars={schoolCalendars}
          analyses={calendarAnalyses}
          personalEvents={teacherCalendarEvents}
          revisions={documentRevisions.filter((r) => r.docType === 'kalender')}
          activeSemester={activeSemester}
          onSemesterChange={handleSemesterChange}
          onSaveCalendar={onSaveCalendar}
          onDeleteCalendar={onDeleteCalendar}
          onSaveAnalysis={onSaveAnalysis}
          onApproveAnalysis={onApproveAnalysis}
          onDeleteAnalysis={onDeleteAnalysis}
          onSavePersonalEvent={onSavePersonalEvent}
          onDeletePersonalEvent={onDeletePersonalEvent}
          notify={notify}
        />
      )}

      {subTab === 'minggu_efektif' && (
        <MingguEfektifView
          user={user}
          calendars={schoolCalendars}
          plans={effectiveWeeks}
          defaultSubject={activeClass?.subject || user.subject || 'Matematika'}
          activeSemester={activeSemester}
          onSemesterChange={handleSemesterChange}
          onSavePlan={onSaveEffectiveWeekPlan}
          notify={notify}
        />
      )}

      {subTab === 'prota_promes' && (
        <ProtaPromesView
          user={user}
          activeClass={activeClass}
          schoolCalendars={schoolCalendars}
          effectiveWeeks={effectiveWeeks}
          curriculumPlans={curriculumPlans}
          tpAtpMappings={tpAtpMappings}
          tps={allTps ?? tps}
          materials={materials}
          activeSemester={activeSemester}
          onSemesterChange={handleSemesterChange}
          notify={notify}
        />
      )}

      {subTab === 'cp_tp_atp' && (
        <CpTpAtpView
          user={user}
          activeClass={activeClass}
          userClasses={userClasses}
          tps={tps}
          materials={materials}
          curriculumPlans={curriculumPlans}
          grades={grades}
          lessonPlans={lessonPlans}
          journals={journals}
          activeCalendar={activeCalendarForSemester}
          totalEffectiveJp={totalEffectiveJp}
          tpAtpMappings={tpAtpMappings}
          activeSemester={activeSemester}
          onSemesterChange={handleSemesterChange}
          onSaveCurriculumPlan={onSaveCurriculumPlan}
          onDeleteCurriculumPlan={onDeleteCurriculumPlan}
          onSaveTpAtpMapping={onSaveTpAtpMapping}
          onDeleteTpAtpMapping={onDeleteTpAtpMapping}
          onSaveTp={onSaveTp}
          onDeleteTp={onDeleteTp}
          onSaveMaterial={onSaveMaterial}
          onDeleteMaterial={onDeleteMaterial}
          notify={notify}
        />
      )}

      {subTab === 'rpp' && (
        <RppModularView
          user={user}
          mode={mode}
          activeClass={activeClass}
          tps={allTps ?? tps}
          materials={materials || []}
          curriculumPlans={curriculumPlans}
          tpAtpMappings={tpAtpMappings}
          effectiveWeeks={effectiveWeeks}
          schoolCalendars={schoolCalendars}
          lessonPlans={lessonPlans}
          activeCalendar={activeCalendarForSemester || activeCalendar}
          activeSemester={activeSemester}
          onSemesterChange={handleSemesterChange}
          onSaveRpp={onSaveRpp}
          onDeleteRpp={onDeleteRpp}
          onArchiveRpp={onArchiveRpp}
          onSaveTemplateFromRpp={onSaveTemplateFromRpp}
          onNavigateToTp={onNavigateToTp}
          onOpenCpTpAtp={() => setSubTab('cp_tp_atp')}
          onOpenProtaPromes={() => setSubTab('prota_promes')}
          schoolBackupConfig={schoolBackupConfig}
          notify={notify}
        />
      )}

      {subTab === 'jadwal' && (
        <JadwalPelajaranView
          user={user}
          schedules={teachingSchedules}
          officialScheduleFiles={officialScheduleFiles}
          activeCalendar={activeCalendarForSemester || activeCalendar}
          activeSemester={activeSemester}
          onSemesterChange={handleSemesterChange}
          defaultSubject={activeClass?.subject || user.subject || 'Matematika'}
          onSaveSchedule={onSaveSchedule}
          onDeleteSchedule={onDeleteSchedule}
          onUploadOfficialFile={onUploadOfficialFile}
          onToggleOfficialFilePublish={onToggleOfficialFilePublish}
          onDeleteOfficialFile={onDeleteOfficialFile}
          notify={notify}
        />
      )}

      {subTab === 'arsip' && (
        <ArsipDokumenView
          user={user}
          archives={adminArchives}
          revisions={documentRevisions}
          templates={documentTemplates}
          schoolCalendars={schoolCalendars}
          effectiveWeeks={effectiveWeeks}
          curriculumPlans={curriculumPlans}
          lessonPlans={lessonPlans}
          teachingSchedules={teachingSchedules}
          officialScheduleFiles={officialScheduleFiles}
          onRestoreArchive={onRestoreArchive}
          onDeleteArchive={onDeleteArchive}
          onArchiveRpp={onArchiveRpp}
          onUseTemplate={async (tpl) => {
            await onUseTemplate(tpl);
            if (tpl.docType === 'rpp') setSubTab('rpp');
          }}
          onDeleteTemplate={onDeleteTemplate}
          onNavigateModule={(tab) => setSubTab(tab)}
          notify={notify}
        />
      )}
      </Suspense>
    </div>
  );
}
