import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowLeft,
  BookMarked,
  CalendarDays,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  FolderArchive,
  GraduationCap,
  HeartHandshake,
  Layers,
  Loader2,
  Printer,
  RotateCcw,
  Search,
  SlidersHorizontal,
  TableProperties,
} from 'lucide-react';
import {
  DEFAULT_LETTERHEAD,
  formatDateIndo,
  getTodayYmd,
  type AdminArchiveItem,
  type AttendanceSheet,
  type BkCase,
  type CurriculumPlan,
  type EffectiveWeekPlan,
  type LearningMaterial,
  type LearningObjective,
  type LessonPlan,
  type LetterheadConfig,
  type MasterClass,
  type MasterStudent,
  type OfficialScheduleFile,
  type RpmRubricCriterion,
  type SchoolCalendar,
  type SchoolClass,
  type Semester,
  type Student,
  type StudentGrade,
  type TeachingJournal,
  type TeachingSchedule,
  type TpAtpMappingDoc,
  type UserProfile,
} from '../types/edulog';
import {
  calculateAttendanceSummary,
  calculateRapotRowSummary,
  calculateStudentGradeSummary,
  sortStudentsAlphabetically,
} from '../utils/calculations';
import {
  CALENDAR_CATEGORY_META,
  calculateEffectiveWeeksFromCalendar,
  INDO_DAYS,
  resolveSchoolId,
  splitScheduleTeachers,
} from '../utils/adminCalc';
import { StimulusPreviewCard } from './administrasi/rpp/StimulusPreviewCard';
import { getActiveTpsForMatrixRow } from '../utils/tpAtpPresets';
import {
  AGENDA_CODE_META,
  buildPromesItemsFromProtaMatrix,
  buildPromesWeekGrid,
  buildProtaMatrixFromMapping,
  distributePromesSequential,
  type PromesAgendaCode,
  type ProtaSemesterFilter,
} from '../utils/protaPromesCalc';
import {
  MonthlyAcademicCalendarPrint,
  type CalendarPrintScope,
} from './MonthlyAcademicCalendarPrint';
import {
  getLearningModelSpec,
  normalizeWorkspaceTableRows,
} from '../utils/rppModels';

export type CetakDocKey =
  | 'grades'
  | 'attendance'
  | 'journals'
  | 'rapot'
  | 'combined'
  | 'kalender'
  | 'minggu_efektif'
  | 'prota'
  | 'cp_tp_atp'
  | 'rpp'
  | 'jadwal'
  | 'arsip_indeks'
  | 'bk_cases'
  | 'bk_attendance';

type PaperSizeKey = 'F4' | 'A4';
type OrientationKey = 'portrait' | 'landscape';
type DensityKey = 'compact' | 'normal' | 'relaxed';
type FontFamilyKey = 'sans' | 'arial' | 'times' | 'calibri';
type ColWidthMode = 'auto' | 'equal' | 'manual';
type SchedulePrintMode = 'keseluruhan' | 'per_guru' | 'per_kelas';
type RppPackageKey = 'rpp_only' | 'rpp_lkpd' | 'rpp_assessment' | 'full_package';

interface PrintSettings {
  paperSize: PaperSizeKey;
  orientation: OrientationKey;
  marginTop: number;
  marginBottom: number;
  marginLeft: number;
  marginRight: number;
  scale: number;
  density: DensityKey;
  fontFamily: FontFamilyKey;
  fontSizePx: number;
  cellPadX: number;
  cellPadY: number;
  colWidthMode: ColWidthMode;
  columnWidths: Record<number, number>;
  showLetterhead: boolean;
  showSignatures: boolean;
  showPageBorder: boolean;
  printCity: string;
  printDate: string;
  customTitle: string;
}

interface CetakPusatViewProps {
  user: UserProfile;
  userClasses: SchoolClass[];
  selectedClassId: string;
  students: Student[];
  tps: LearningObjective[];
  materials?: LearningMaterial[];
  attendanceSheets: AttendanceSheet[];
  grades: StudentGrade[];
  journals: TeachingJournal[];
  masterClasses: MasterClass[];
  masterStudents: MasterStudent[];
  bkCases: BkCase[];
  schoolCalendars: SchoolCalendar[];
  effectiveWeeks: EffectiveWeekPlan[];
  curriculumPlans: CurriculumPlan[];
  tpAtpMappings: TpAtpMappingDoc[];
  lessonPlans: LessonPlan[];
  teachingSchedules: TeachingSchedule[];
  officialScheduleFiles: OfficialScheduleFile[];
  adminArchives: AdminArchiveItem[];
  allClasses?: SchoolClass[];
  activeSemester?: Semester;
  onSemesterChange?: (sem: Semester) => void;
  notify: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
}

interface CatalogItem {
  key: CetakDocKey;
  category: 'Penilaian & Kelas' | 'Administrasi Guru' | 'Bimbingan Konseling';
  title: string;
  description: string;
  defaultOrientation: OrientationKey;
  defaultPaper: PaperSizeKey;
  icon: typeof FileText;
  countLabel: string;
  available: boolean;
  roles: Array<'admin' | 'guru' | 'bk'>;
}

const PAPER_DIMS: Record<PaperSizeKey, { w: number; h: number; label: string }> = {
  F4: { w: 215, h: 330, label: 'F4 (215 × 330 mm)' },
  A4: { w: 210, h: 297, label: 'A4 (210 × 297 mm)' },
};

const DENSITY_META: Record<
  DensityKey,
  { label: string; fontSizePx: number; padX: number; padY: number }
> = {
  compact: { label: 'Rapat', fontSizePx: 9.5, padX: 5, padY: 3 },
  normal: { label: 'Normal', fontSizePx: 11, padX: 7, padY: 5 },
  relaxed: { label: 'Lega', fontSizePx: 12.5, padX: 9, padY: 7 },
};

const FONT_FAMILY_META: Record<FontFamilyKey, { label: string; css: string }> = {
  sans: { label: 'DM Sans (Modern)', css: '"DM Sans", Arial, sans-serif' },
  arial: { label: 'Arial (Resmi)', css: 'Arial, Helvetica, sans-serif' },
  times: { label: 'Times New Roman (Formal)', css: '"Times New Roman", Times, serif' },
  calibri: { label: 'Calibri (Rapi)', css: 'Calibri, "Segoe UI", Arial, sans-serif' },
};

const MM_TO_PX = 3.15;

const DAY_LABEL_MAP = new Map(INDO_DAYS.map((d) => [d.id, d.label]));

const STATUS_LABEL_ID: Record<string, string> = {
  draft: 'Draf',
  review: 'Ditinjau',
  final: 'Final',
  published: 'Diterbitkan',
  needs_update: 'Perlu Pembaruan',
  not_created: 'Belum Dibuat',
};

export function CetakPusatView({
  user,
  userClasses,
  selectedClassId,
  students,
  tps,
  materials = [],
  attendanceSheets,
  grades,
  journals,
  masterClasses,
  masterStudents,
  bkCases,
  schoolCalendars,
  effectiveWeeks,
  curriculumPlans,
  tpAtpMappings,
  lessonPlans,
  teachingSchedules,
  officialScheduleFiles,
  adminArchives,
  allClasses,
  activeSemester,
  onSemesterChange,
  notify,
}: CetakPusatViewProps) {
  const isBk = user.role === 'bk';
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [activeDocKey, setActiveDocKey] = useState<CetakDocKey | null>(null);

  // Contextual document selections
  const [printClassId, setPrintClassId] = useState<string>(selectedClassId || userClasses[0]?.id || '');
  const [selectedCalId, setSelectedCalId] = useState<string>(schoolCalendars[0]?.id || '');
  const [selectedEwId, setSelectedEwId] = useState<string>(effectiveWeeks[0]?.id || '');
  const [selectedMapId, setSelectedMapId] = useState<string>('');
  const [selectedRppId, setSelectedRppId] = useState<string>(
    lessonPlans.find((r) => !r.isArchived)?.id || '',
  );
  const [rppPackage, setRppPackage] = useState<RppPackageKey>('full_package');
  const [selectedSchId, setSelectedSchId] = useState<string>(teachingSchedules[0]?.id || '');
  const [scheduleMode, setScheduleMode] = useState<SchedulePrintMode>('keseluruhan');
  const [scheduleFilterValue, setScheduleFilterValue] = useState<string>('ALL');
  const [bkClassFilter, setBkClassFilter] = useState<string>('ALL');
  const [protaTargetJpOverride, setProtaTargetJpOverride] = useState<number>(() => {
    try {
      const raw = localStorage.getItem(`edulog_prota_matrix_cfg_${user.uid}_${resolveSchoolId(user)}`);
      if (raw) {
        const parsed = JSON.parse(raw) as { manualTargetJp?: number };
        if (typeof parsed?.manualTargetJp === 'number' && parsed.manualTargetJp > 0) {
          return parsed.manualTargetJp;
        }
      }
    } catch {
      // ignore
    }
    return 0;
  });
  const [protaJpPerWeekOverride, setProtaJpPerWeekOverride] = useState<number>(6);
  const currentSemester: Semester = activeSemester || 'Genap';

  const [protaSemesterFilter, setProtaSemesterFilter] = useState<ProtaSemesterFilter>(
    () => activeSemester || 'Genap',
  );
  const [protaPrintInclude, setProtaPrintInclude] = useState<'both' | 'prota' | 'prosem'>('both');
  const [calendarPrintScope, setCalendarPrintScope] = useState<CalendarPrintScope>(
    () => activeSemester || 'Genap',
  );
  const [calendarPrintLayout, setCalendarPrintLayout] = useState<
    'bulanan_dan_agenda' | 'bulanan' | 'agenda'
  >('bulanan_dan_agenda');
  const prevPropSemRef = useRef<Semester | undefined>(activeSemester);
  useEffect(() => {
    if (!activeSemester || prevPropSemRef.current === activeSemester) return;
    prevPropSemRef.current = activeSemester;
    setProtaSemesterFilter(activeSemester);
    setCalendarPrintScope(activeSemester);
    const matchingCal = schoolCalendars.find((c) => c.semester === activeSemester);
    setSelectedCalId(matchingCal?.id || '');
    const matchingEw = effectiveWeeks.find((e) => e.semester === activeSemester);
    setSelectedEwId(matchingEw?.id || '');
    const matchingMap = tpAtpMappings.find(
      (m) => Array.isArray(m.matrixRows) && m.semester === activeSemester,
    ) || tpAtpMappings.find((m) => m.semester === activeSemester);
    setSelectedMapId(matchingMap?.id || '');
    const matchingRpp = lessonPlans.find((r) => !r.isArchived && r.semester === activeSemester);
    setSelectedRppId(matchingRpp?.id || '');
    const matchingSch = teachingSchedules.find((s) => s.semester === activeSemester);
    setSelectedSchId(matchingSch?.id || '');
    setScheduleFilterValue('ALL');
  }, [activeSemester, schoolCalendars, effectiveWeeks, tpAtpMappings, lessonPlans, teachingSchedules]);

  const handleSelectSemester = (sem: Semester) => {
    prevPropSemRef.current = sem;
    setProtaSemesterFilter(sem);
    setCalendarPrintScope(sem);
    const matchingCal = schoolCalendars.find((c) => c.semester === sem);
    setSelectedCalId(matchingCal?.id || '');
    const matchingEw = effectiveWeeks.find((e) => e.semester === sem);
    setSelectedEwId(matchingEw?.id || '');
    const matchingMap = tpAtpMappings.find(
      (m) => Array.isArray(m.matrixRows) && m.semester === sem,
    ) || tpAtpMappings.find((m) => m.semester === sem);
    setSelectedMapId(matchingMap?.id || '');
    const matchingRpp = lessonPlans.find((r) => !r.isArchived && r.semester === sem);
    setSelectedRppId(matchingRpp?.id || '');
    const matchingSch = teachingSchedules.find((s) => s.semester === sem);
    setSelectedSchId(matchingSch?.id || '');
    setScheduleFilterValue('ALL');
    onSemesterChange?.(sem);
  };
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [pageRanges, setPageRanges] = useState<
    Array<{
      startY: number;
      endY: number;
      repeatHeader: { top: number; height: number } | null;
      endsInTable: boolean;
    }>
  >([{ startY: 0, endY: 1100, repeatHeader: null, endsInTable: false }]);
  const [horizontalOverflowPx, setHorizontalOverflowPx] = useState(0);
  const [detectedColumns, setDetectedColumns] = useState<Array<{ label: string; widthPx: number }>>([]);
  const [viewportWidth, setViewportWidth] = useState(760);
  const [displayZoomMode, setDisplayZoomMode] = useState<'fit' | '75' | '100'>('fit');
  const sheetContentRef = useRef<HTMLDivElement | null>(null);
  const previewViewportRef = useRef<HTMLDivElement | null>(null);

  const letterhead: LetterheadConfig = useMemo(
    () => ({
      ...DEFAULT_LETTERHEAD,
      schoolName: user.schoolName.toUpperCase(),
      teacherName: user.fullName,
      teacherNip: user.nip || '-',
      ...user.letterhead,
    }),
    [user],
  );

  const [settings, setSettings] = useState<PrintSettings>({
    paperSize: 'F4',
    orientation: 'portrait',
    marginTop: 14,
    marginBottom: 14,
    marginLeft: 16,
    marginRight: 14,
    scale: 100,
    density: 'normal',
    fontFamily: 'sans',
    fontSizePx: 11,
    cellPadX: 7,
    cellPadY: 5,
    colWidthMode: 'auto',
    columnWidths: {},
    showLetterhead: true,
    showSignatures: true,
    showPageBorder: false,
    printCity: letterhead.city || 'Lombok Utara',
    printDate: getTodayYmd(),
    customTitle: '',
  });

  // Keep class selection synced when active class changes
  useEffect(() => {
    if (selectedClassId && !printClassId) {
      setPrintClassId(selectedClassId);
    }
  }, [selectedClassId, printClassId]);

  const classesById = useMemo(
    () => new Map([...(allClasses || []), ...userClasses].map((c) => [c.id, c])),
    [allClasses, userClasses],
  );
  const resolveTpSem = (tp: LearningObjective): Semester => {
    if (tp.semester === 'Ganjil' || tp.semester === 'Genap') return tp.semester;
    return classesById.get(tp.classId)?.semester || 'Genap';
  };
  const resolveGradeSem = (g: StudentGrade): Semester => {
    if (g.id.endsWith('_ganjil')) return 'Ganjil';
    if (g.id.endsWith('_genap')) return 'Genap';
    return classesById.get(g.classId)?.semester || 'Genap';
  };
  const resolveAttSem = (a: AttendanceSheet): Semester => {
    if (a.id.endsWith('_ganjil')) return 'Ganjil';
    if (a.id.endsWith('_genap')) return 'Genap';
    return classesById.get(a.classId)?.semester || 'Genap';
  };
  const resolveJrnSem = (j: TeachingJournal): Semester => {
    if (j.id.endsWith('_ganjil')) return 'Ganjil';
    if (j.id.endsWith('_genap')) return 'Genap';
    return classesById.get(j.classId)?.semester || 'Genap';
  };
  const resolveBkCaseSem = (c: BkCase): Semester => {
    if (c.id.endsWith('_ganjil')) return 'Ganjil';
    if (c.id.endsWith('_genap')) return 'Genap';
    return classesById.get(c.classId)?.semester || 'Genap';
  };

  // All document pools strictly scoped to currentSemester (Ganjil vs Genap)
  const semesterTps = useMemo(
    () => tps.filter((t) => resolveTpSem(t) === currentSemester),
    [tps, classesById, currentSemester],
  );
  const semesterAttendanceSheets = useMemo(
    () => attendanceSheets.filter((a) => resolveAttSem(a) === currentSemester),
    [attendanceSheets, classesById, currentSemester],
  );
  const semesterBkCases = useMemo(
    () => bkCases.filter((c) => resolveBkCaseSem(c) === currentSemester),
    [bkCases, classesById, currentSemester],
  );
  const activeRpps = useMemo(
    () => lessonPlans.filter((r) => !r.isArchived && r.semester === currentSemester),
    [lessonPlans, currentSemester],
  );
  const activeCurriculum = useMemo(
    () => curriculumPlans.filter((c) => !c.isArchived && c.semester === currentSemester),
    [curriculumPlans, currentSemester],
  );
  const allVisibleCalendars = useMemo(
    () =>
      user.role === 'admin'
        ? schoolCalendars
        : schoolCalendars.filter((c) => c.status === 'published'),
    [schoolCalendars, user.role],
  );
  const visibleCalendars = useMemo(
    () => allVisibleCalendars.filter((c) => c.semester === currentSemester),
    [allVisibleCalendars, currentSemester],
  );
  const semesterEffectiveWeeks = useMemo(
    () => effectiveWeeks.filter((e) => e.semester === currentSemester),
    [effectiveWeeks, currentSemester],
  );
  const visibleSchedules = useMemo(
    () =>
      (user.role === 'admin'
        ? teachingSchedules
        : teachingSchedules.filter((s) => s.isOfficial && s.status === 'final')
      ).filter((s) => s.semester === currentSemester),
    [teachingSchedules, user.role, currentSemester],
  );
  const semesterOfficialScheduleFiles = useMemo(
    () => officialScheduleFiles.filter((f) => f.semester === currentSemester),
    [officialScheduleFiles, currentSemester],
  );
  const semesterArchives = useMemo(
    () => adminArchives.filter((a) => a.semester === currentSemester),
    [adminArchives, currentSemester],
  );

  const targetClass = useMemo(
    () => userClasses.find((c) => c.id === printClassId) || userClasses[0] || null,
    [userClasses, printClassId],
  );

  const classStudents = useMemo(
    () =>
      targetClass
        ? sortStudentsAlphabetically(students.filter((s) => s.classId === targetClass.id))
        : [],
    [students, targetClass],
  );
  const classTps = useMemo(
    () => (targetClass ? semesterTps.filter((t) => t.classId === targetClass.id) : []),
    [semesterTps, targetClass],
  );
  const classSheets = useMemo(
    () =>
      targetClass
        ? semesterAttendanceSheets
            .filter((a) => a.classId === targetClass.id)
            .sort((a, b) => a.date.localeCompare(b.date))
        : [],
    [semesterAttendanceSheets, targetClass],
  );
  const classGrades = useMemo(
    () =>
      targetClass
        ? grades.filter(
            (g) => g.classId === targetClass.id && resolveGradeSem(g) === currentSemester,
          )
        : [],
    [grades, targetClass, classesById, currentSemester],
  );
  const classGradeMap = useMemo(
    () => new Map(classGrades.map((g) => [g.studentId, g])),
    [classGrades],
  );
  const classJournals = useMemo(
    () =>
      targetClass
        ? journals
            .filter(
              (j) => j.classId === targetClass.id && resolveJrnSem(j) === currentSemester,
            )
            .sort((a, b) => a.date.localeCompare(b.date))
        : [],
    [journals, targetClass, classesById, currentSemester],
  );
  const tpMap = useMemo(() => new Map(classTps.map((t) => [t.id, t])), [classTps]);

  const targetCalendar = useMemo(
    () => visibleCalendars.find((c) => c.id === selectedCalId) || visibleCalendars[0] || null,
    [visibleCalendars, selectedCalId],
  );
  const targetEw = useMemo(
    () => semesterEffectiveWeeks.find((e) => e.id === selectedEwId) || semesterEffectiveWeeks[0] || null,
    [semesterEffectiveWeeks, selectedEwId],
  );
  const sortedAllTpAtpMappings = useMemo(() => {
    const scoreDoc = (m: TpAtpMappingDoc): number => {
      const hasFilledMatrix =
        Array.isArray(m.matrixRows) &&
        m.matrixRows.some(
          (r) =>
            Boolean(r.element?.trim()) ||
            Boolean(r.cpText?.trim()) ||
            (r.materialIds?.length || 0) > 0 ||
            (r.materialNames?.length || 0) > 0 ||
            (r.selectedTpIds?.length || 0) > 0 ||
            (r.atpSteps?.length || 0) > 0,
        );
      if (hasFilledMatrix) return 3;
      if (Array.isArray(m.matrixRows) && m.matrixRows.length > 0) return 2;
      if (
        (m.elements?.length || 0) > 0 ||
        (m.tpMappings?.length || 0) > 0 ||
        (m.atpItems?.length || 0) > 0
      ) {
        return 1;
      }
      return 0;
    };
    return [...tpAtpMappings].sort((a, b) => {
      const diff = scoreDoc(b) - scoreDoc(a);
      if (diff !== 0) return diff;
      return (b.updatedAt || '').localeCompare(a.updatedAt || '');
    });
  }, [tpAtpMappings]);

  const sortedTpAtpMappings = useMemo(
    () => sortedAllTpAtpMappings.filter((m) => m.semester === currentSemester),
    [sortedAllTpAtpMappings, currentSemester],
  );

  const protaSourceMappings = useMemo(
    () =>
      protaSemesterFilter === '1 Tahun'
        ? sortedAllTpAtpMappings
        : sortedAllTpAtpMappings.filter((m) => m.semester === protaSemesterFilter),
    [sortedAllTpAtpMappings, protaSemesterFilter],
  );

  const targetMapping = useMemo(
    () =>
      sortedTpAtpMappings.find((m) => m.id === selectedMapId) ||
      sortedTpAtpMappings[0] ||
      null,
    [sortedTpAtpMappings, selectedMapId],
  );
  const targetRpp = useMemo(
    () => activeRpps.find((r) => r.id === selectedRppId) || activeRpps[0] || null,
    [activeRpps, selectedRppId],
  );
  const targetSchedule = useMemo(
    () => visibleSchedules.find((s) => s.id === selectedSchId) || visibleSchedules[0] || null,
    [visibleSchedules, selectedSchId],
  );

  const catalog = useMemo<CatalogItem[]>(
    () => [
      {
        key: 'grades',
        category: 'Penilaian & Kelas',
        title: 'Daftar Nilai & TP',
        description: 'Rekap formatif per TP, UH, STS, SAS, nilai akhir, dan predikat kelas.',
        defaultOrientation: 'landscape',
        defaultPaper: 'F4',
        icon: GraduationCap,
        countLabel: targetClass ? `${classStudents.length} siswa · ${classTps.length} TP` : 'Belum ada kelas',
        available: userClasses.length > 0,
        roles: ['admin', 'guru'],
      },
      {
        key: 'attendance',
        category: 'Penilaian & Kelas',
        title: 'Rekap Kehadiran Siswa',
        description: 'Tabel kehadiran H/S/I/A lengkap beserta persentase kehadiran per siswa.',
        defaultOrientation: 'portrait',
        defaultPaper: 'F4',
        icon: ClipboardCheck,
        countLabel: targetClass ? `${classSheets.length} pertemuan` : 'Belum ada kelas',
        available: userClasses.length > 0,
        roles: ['admin', 'guru'],
      },
      {
        key: 'journals',
        category: 'Penilaian & Kelas',
        title: 'Jurnal & Refleksi Mengajar',
        description: 'Riwayat pelaksanaan KBM, materi, hambatan, refleksi, dan tindak lanjut.',
        defaultOrientation: 'portrait',
        defaultPaper: 'F4',
        icon: FileText,
        countLabel: targetClass ? `${classJournals.length} entri jurnal` : 'Belum ada kelas',
        available: userClasses.length > 0,
        roles: ['admin', 'guru'],
      },
      {
        key: 'rapot',
        category: 'Penilaian & Kelas',
        title: 'Rekap Nilai Rapot',
        description: 'Nilai akhir rapor beserta deskripsi capaian kompetensi tertinggi dan terendah.',
        defaultOrientation: 'landscape',
        defaultPaper: 'F4',
        icon: FileSpreadsheet,
        countLabel: targetClass ? `${classStudents.length} siswa` : 'Belum ada kelas',
        available: userClasses.length > 0,
        roles: ['admin', 'guru'],
      },
      {
        key: 'combined',
        category: 'Penilaian & Kelas',
        title: 'Bundel Gabungan Kelas',
        description: 'Satu dokumen cetak berisi Kehadiran, Daftar Nilai, dan Jurnal Mengajar.',
        defaultOrientation: 'landscape',
        defaultPaper: 'F4',
        icon: Layers,
        countLabel: targetClass ? `${targetClass.name}` : 'Belum ada kelas',
        available: userClasses.length > 0,
        roles: ['admin', 'guru'],
      },
      {
        key: 'kalender',
        category: 'Administrasi Guru',
        title: 'Kalender Pendidikan',
        description: 'Kalender pendidikan bulanan berwarna (Ganjil/Genap/1 Tahun) dan tabel agenda resmi.',
        defaultOrientation: 'landscape',
        defaultPaper: 'A4',
        icon: CalendarDays,
        countLabel:
          calendarPrintScope === '1 Tahun'
            ? `${allVisibleCalendars.length} kalender (1 Tahun)`
            : `${visibleCalendars.length} kalender (${calendarPrintScope})`,
        available:
          calendarPrintScope === '1 Tahun'
            ? allVisibleCalendars.length > 0
            : visibleCalendars.length > 0,
        roles: ['admin', 'guru', 'bk'],
      },
      {
        key: 'minggu_efektif',
        category: 'Administrasi Guru',
        title: 'Rincian Minggu Efektif',
        description: 'Perhitungan minggu kalender, minggu tidak efektif, hari efektif, dan total JP.',
        defaultOrientation: 'portrait',
        defaultPaper: 'A4',
        icon: Calculator,
        countLabel: `${semesterEffectiveWeeks.length} dokumen`,
        available: semesterEffectiveWeeks.length > 0,
        roles: ['admin', 'guru'],
      },
      {
        key: 'prota',
        category: 'Administrasi Guru',
        title: 'Prota & Prosem',
        description: 'Matriks Program Tahunan (Prota) dan distribusi mingguan Program Semester (Prosem).',
        defaultOrientation: 'landscape',
        defaultPaper: 'F4',
        icon: TableProperties,
        countLabel: `${protaSourceMappings.length + (protaSemesterFilter === '1 Tahun' ? curriculumPlans.filter((c) => !c.isArchived).length : activeCurriculum.length)} sumber TP–ATP`,
        available:
          protaSourceMappings.length > 0 ||
          (protaSemesterFilter === '1 Tahun'
            ? curriculumPlans.some((c) => !c.isArchived)
            : activeCurriculum.length > 0),
        roles: ['admin', 'guru'],
      },
      {
        key: 'cp_tp_atp',
        category: 'Administrasi Guru',
        title: 'Matriks CP–TP–ATP',
        description: 'Pemetaan elemen, Capaian Pembelajaran, Tujuan Pembelajaran, dan alur ATP.',
        defaultOrientation: 'landscape',
        defaultPaper: 'A4',
        icon: BookMarked,
        countLabel: `${sortedTpAtpMappings.length + activeCurriculum.length} dokumen`,
        available: sortedTpAtpMappings.length > 0 || activeCurriculum.length > 0,
        roles: ['admin', 'guru'],
      },
      {
        key: 'rpp',
        category: 'Administrasi Guru',
        title: 'RPP / RPM Modular',
        description: 'Rencana pembelajaran lengkap identitas, langkah KBM, diferensiasi, dan asesmen.',
        defaultOrientation: 'portrait',
        defaultPaper: 'A4',
        icon: FileText,
        countLabel: `${activeRpps.length} modul aktif`,
        available: activeRpps.length > 0,
        roles: ['admin', 'guru'],
      },
      {
        key: 'jadwal',
        category: 'Administrasi Guru',
        title: 'Jadwal Pelajaran',
        description: 'Jadwal keseluruhan, per guru, atau per kelas dalam format rapi siap tempel.',
        defaultOrientation: 'landscape',
        defaultPaper: 'F4',
        icon: Clock,
        countLabel: `${visibleSchedules.length} jadwal interaktif`,
        available: visibleSchedules.length > 0,
        roles: ['admin', 'guru', 'bk'],
      },
      {
        key: 'arsip_indeks',
        category: 'Administrasi Guru',
        title: 'Indeks Arsip & Rekap Supervisi',
        description: 'Daftar periksa kelengkapan administrasi, dokumen aktif, dan arsip semester.',
        defaultOrientation: 'portrait',
        defaultPaper: 'A4',
        icon: FolderArchive,
        countLabel: `${semesterArchives.length} arsip tersimpan`,
        available: true,
        roles: ['admin', 'guru'],
      },
      {
        key: 'bk_cases',
        category: 'Bimbingan Konseling',
        title: 'Laporan Kasus & Pembinaan BK',
        description: 'Rekap catatan konseling siswa, kategori masalah, tindak lanjut, dan status.',
        defaultOrientation: 'landscape',
        defaultPaper: 'F4',
        icon: HeartHandshake,
        countLabel: `${semesterBkCases.length} catatan BK`,
        available: true,
        roles: ['admin', 'bk'],
      },
      {
        key: 'bk_attendance',
        category: 'Bimbingan Konseling',
        title: 'Rekap Kehadiran Siswa (BK)',
        description: 'Pemantauan akumulasi ketidakhadiran siswa lintas kelas untuk tindak lanjut BK.',
        defaultOrientation: 'portrait',
        defaultPaper: 'F4',
        icon: ClipboardCheck,
        countLabel: `${masterStudents.length} siswa master`,
        available: true,
        roles: ['admin', 'bk'],
      },
    ],
    [
      targetClass,
      classStudents.length,
      classTps.length,
      classSheets.length,
      classJournals.length,
      userClasses.length,
      visibleCalendars.length,
      allVisibleCalendars.length,
      calendarPrintScope,
      semesterEffectiveWeeks.length,
      protaSourceMappings.length,
      protaSemesterFilter,
      curriculumPlans,
      sortedTpAtpMappings.length,
      activeCurriculum.length,
      activeRpps.length,
      visibleSchedules.length,
      semesterArchives.length,
      semesterBkCases.length,
      masterStudents.length,
    ],
  );

  const visibleCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return catalog
      .filter((item) => item.roles.includes(user.role))
      .filter((item) => (categoryFilter === 'ALL' ? true : item.category === categoryFilter))
      .filter((item) =>
        !q
          ? true
          : item.title.toLowerCase().includes(q) ||
            item.description.toLowerCase().includes(q) ||
            item.category.toLowerCase().includes(q),
      );
  }, [catalog, user.role, categoryFilter, searchQuery]);

  const categories = useMemo(
    () =>
      isBk
        ? ['ALL', 'Bimbingan Konseling', 'Administrasi Guru']
        : ['ALL', 'Penilaian & Kelas', 'Administrasi Guru', 'Bimbingan Konseling'].filter(
            (cat) => cat === 'ALL' || catalog.some((c) => c.roles.includes(user.role) && c.category === cat),
          ),
    [catalog, isBk, user.role],
  );

  const activeItemMeta = useMemo(
    () => catalog.find((c) => c.key === activeDocKey) || null,
    [catalog, activeDocKey],
  );

  const openPreview = (item: CatalogItem) => {
    setActiveDocKey(item.key);
    setScheduleFilterValue('ALL');
    setDetectedColumns([]);
    setSettings((prev) => ({
      ...prev,
      paperSize: item.defaultPaper,
      orientation: item.defaultOrientation,
      colWidthMode: 'auto',
      columnWidths: {},
      customTitle: '',
    }));
  };

  // Dynamic @page stylesheet synchronized with manual F4/A4, orientation, and margins
  useEffect(() => {
    if (!activeDocKey) return;
    const styleId = 'edulog-cetak-pusat-page';
    let el = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!el) {
      el = document.createElement('style');
      el.id = styleId;
      document.head.appendChild(el);
    }
    const dim = PAPER_DIMS[settings.paperSize];
    const w = settings.orientation === 'landscape' ? dim.h : dim.w;
    const h = settings.orientation === 'landscape' ? dim.w : dim.h;
    const supportsManualCols =
      activeDocKey !== 'combined' && activeDocKey !== 'arsip_indeks' && activeDocKey !== 'rpp';
    const colWidthRules =
      settings.colWidthMode === 'equal'
        ? `.cetak-paper-table { table-layout: fixed !important; }
           .cetak-paper-table th, .cetak-paper-table td { width: auto !important; word-break: break-word; }`
        : settings.colWidthMode === 'manual' && supportsManualCols
          ? `.cetak-paper-table { table-layout: fixed !important; }
             ${Object.entries(settings.columnWidths)
               .map(([idxStr, px]) => {
                 const colNum = Number(idxStr) + 1;
                 const safePx = Math.max(18, Math.min(480, Math.round(px)));
                 return `.cetak-paper-table th:nth-child(${colNum}), .cetak-paper-table td:nth-child(${colNum}) { width: ${safePx}px !important; max-width: ${safePx}px !important; word-break: break-word; }`;
               })
               .join('\n')}`
          : '';
    el.textContent = `
      .cetak-paper-table {
        width: 100% !important;
        border-collapse: separate !important;
        border-spacing: 0 !important;
      }
      .cetak-paper-table th,
      .cetak-paper-table td {
        border-top: 0 !important;
        border-left: 0 !important;
        border-right: 1px solid #334155 !important;
        border-bottom: 1px solid #334155 !important;
        box-sizing: border-box !important;
      }
      .cetak-paper-table tr > th:first-child,
      .cetak-paper-table tr > td:first-child {
        border-left: 1px solid #334155 !important;
      }
      .cetak-paper-table thead > tr:first-child > th,
      .cetak-paper-table thead > tr:first-child > td {
        border-top: 1px solid #334155 !important;
      }
      .cetak-paper-table thead > tr:last-child > th {
        border-bottom: 1.5px solid #1e293b !important;
      }
      .cetak-paper-table:not(:has(thead)) tbody > tr:first-child > th,
      .cetak-paper-table:not(:has(thead)) tbody > tr:first-child > td {
        border-top: 1px solid #334155 !important;
      }
      ${colWidthRules}
      @media print {
        @page {
          size: ${w}mm ${h}mm;
          margin: ${settings.marginTop}mm ${settings.marginRight}mm ${settings.marginBottom}mm ${settings.marginLeft}mm;
        }
        html, body {
          background: #ffffff !important;
          margin: 0 !important;
          padding: 0 !important;
          width: auto !important;
          height: auto !important;
          overflow: visible !important;
        }
        body > #root {
          display: none !important;
        }
        .print-only-portal {
          display: block !important;
          position: static !important;
          width: 100% !important;
          margin: 0 !important;
          padding: 0 !important;
          background: #ffffff !important;
        }
        .cetak-paper-table thead {
          display: table-header-group;
        }
        .cetak-paper-table tfoot {
          display: table-footer-group;
        }
        .cetak-paper-table tr {
          break-inside: avoid;
          page-break-inside: avoid;
        }
        .cetak-paper-section {
          break-inside: avoid;
          page-break-inside: avoid;
        }
      }
    `;
    return () => {
      el?.remove();
    };
  }, [
    activeDocKey,
    settings.paperSize,
    settings.orientation,
    settings.marginTop,
    settings.marginRight,
    settings.marginBottom,
    settings.marginLeft,
    settings.colWidthMode,
    settings.columnWidths,
  ]);

  const paperDim = PAPER_DIMS[settings.paperSize];
  const paperW = settings.orientation === 'landscape' ? paperDim.h : paperDim.w;
  const paperH = settings.orientation === 'landscape' ? paperDim.w : paperDim.h;
  const pageWPx = Math.round(paperW * MM_TO_PX);
  const pageHPx = Math.round(paperH * MM_TO_PX);
  const mTopPx = Math.round(settings.marginTop * MM_TO_PX);
  const mBottomPx = Math.round(settings.marginBottom * MM_TO_PX);
  const mLeftPx = Math.round(settings.marginLeft * MM_TO_PX);
  const mRightPx = Math.round(settings.marginRight * MM_TO_PX);
  const printWPx = Math.max(80, pageWPx - mLeftPx - mRightPx);
  const printHPx = Math.max(80, pageHPx - mTopPx - mBottomPx);
  const printableWMm = Math.max(20, paperW - settings.marginLeft - settings.marginRight);
  const printableHMm = Math.max(20, paperH - settings.marginTop - settings.marginBottom);
  const userScale = Math.max(0.5, Math.min(1.25, settings.scale / 100));
  const layoutWidthPx = Math.max(240, Math.round(printWPx / userScale));
  const layoutPageHeightPx = Math.max(80, Math.round(printHPx / userScale));

  // Measure real preview viewport width so physical F4/A4 sheets auto-fit nicely
  useEffect(() => {
    const el = previewViewportRef.current;
    if (!el || !activeDocKey) return;
    const update = () => {
      if (el.clientWidth > 0) setViewportWidth(el.clientWidth);
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [activeDocKey]);

  const fitScale = Math.max(0.32, Math.min(0.95, (viewportWidth - 52) / Math.max(1, pageWPx)));
  const displayScale =
    displayZoomMode === 'fit'
      ? fitScale
      : displayZoomMode === '75'
        ? 0.75
        : 1;

  // Measure rendered document height, table rows, and sections to build real F4/A4 pages
  useEffect(() => {
    if (!activeDocKey) return;
    let rafId = 0;
    const measurePages = () => {
      const el = sheetContentRef.current;
      if (!el) return;
      const totalH = Math.max(1, Math.ceil(el.scrollHeight));
      const overflow = Math.max(0, Math.ceil(el.scrollWidth - layoutWidthPx));
      setHorizontalOverflowPx(overflow);

      // Capture live column headers & rendered widths for per-column width controls
      const primaryTable = el.querySelector('table.cetak-paper-table');
      if (primaryTable) {
        const headerCells = primaryTable.querySelectorAll('thead tr:first-child > th');
        const cols: Array<{ label: string; widthPx: number }> = [];
        headerCells.forEach((th, idx) => {
          const rect = (th as HTMLElement).getBoundingClientRect();
          cols.push({
            label: (th.textContent || `Kolom ${idx + 1}`).trim() || `Kolom ${idx + 1}`,
            widthPx: Math.max(20, Math.round(rect.width)),
          });
        });
        setDetectedColumns(cols);
      } else {
        setDetectedColumns([]);
      }

      const containerTop = el.getBoundingClientRect().top;

      // Capture table bounds & thead bounds so Page 2+ can automatically repeat column headers
      const tables: Array<{
        top: number;
        bottom: number;
        theadTop: number;
        theadBottom: number;
        theadHeight: number;
      }> = [];
      el.querySelectorAll('table.cetak-paper-table').forEach((node) => {
        const tRect = (node as HTMLElement).getBoundingClientRect();
        if (tRect.height <= 0) return;
        const thead = node.querySelector('thead');
        const hRect = thead ? thead.getBoundingClientRect() : null;
        tables.push({
          top: tRect.top - containerTop,
          bottom: tRect.bottom - containerTop,
          theadTop: hRect ? hRect.top - containerTop : tRect.top - containerTop,
          theadBottom: hRect ? hRect.bottom - containerTop : tRect.top - containerTop,
          theadHeight: hRect ? Math.ceil(hRect.height) : 0,
        });
      });

      const blocks: Array<{ top: number; bottom: number; isRow: boolean }> = [];
      el.querySelectorAll('tr, .cetak-paper-section').forEach((node) => {
        const rect = (node as HTMLElement).getBoundingClientRect();
        if (rect.height <= 0) return;
        blocks.push({
          top: Math.max(0, rect.top - containerTop),
          bottom: Math.max(0, rect.bottom - containerTop),
          isRow: node.tagName.toLowerCase() === 'tr',
        });
      });
      blocks.sort((a, b) => a.top - b.top);

      const ranges: Array<{
        startY: number;
        endY: number;
        repeatHeader: { top: number; height: number } | null;
        endsInTable: boolean;
      }> = [];
      let cursor = 0;
      const maxPages = 60;
      while (cursor < totalH - 2 && ranges.length < maxPages) {
        // Check if cursor starts strictly inside a table's body -> repeat its <thead>
        const activeTable = tables.find(
          (t) => t.theadHeight > 0 && cursor >= t.theadBottom - 1 && cursor < t.bottom - 3,
        );
        const repeatHeader = activeTable
          ? {
              top: Math.max(0, Math.floor(activeTable.theadTop)),
              height: Math.ceil(activeTable.theadHeight) + 1,
            }
          : null;

        const availH = Math.max(
          60,
          layoutPageHeightPx - (repeatHeader ? repeatHeader.height : 0),
        );
        const idealEnd = cursor + availH;

        if (idealEnd >= totalH - 1) {
          ranges.push({
            startY: cursor,
            endY: totalH,
            repeatHeader,
            endsInTable: false,
          });
          break;
        }

        let endY = idealEnd;
        let nextCursor = idealEnd;
        const straddling = blocks.filter(
          (b) => b.top > cursor + 16 && b.top < idealEnd && b.bottom > idealEnd,
        );
        if (straddling.length > 0) {
          const earliest = straddling[0];
          if (earliest.top - cursor >= availH * 0.35) {
            // Break strictly BETWEEN previous row's bottom (including its full 1px border) and next row's top
            const prevEnding = blocks
              .filter((b) => b.bottom <= earliest.top + 1.5 && b.bottom > cursor + 16)
              .sort((a, b) => b.bottom - a.bottom)[0];
            endY = prevEnding ? Math.ceil(prevEnding.bottom) : Math.ceil(earliest.top);
            nextCursor = Math.floor(earliest.top);
            if (nextCursor < endY - 1) nextCursor = endY;
          }
        }

        const safeEnd = Math.min(totalH, Math.max(cursor + 40, endY));
        const endsInTable = tables.some(
          (t) => safeEnd > t.theadBottom + 4 && safeEnd < t.bottom - 3,
        );
        ranges.push({
          startY: cursor,
          endY: safeEnd,
          repeatHeader,
          endsInTable,
        });
        cursor = Math.max(safeEnd, nextCursor);
      }

      if (ranges.length === 0) {
        ranges.push({
          startY: 0,
          endY: Math.max(layoutPageHeightPx, totalH),
          repeatHeader: null,
          endsInTable: false,
        });
      }
      setPageRanges(ranges);
    };

    const schedule = () => {
      window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => window.setTimeout(measurePages, 35));
    };

    schedule();
    const el = sheetContentRef.current;
    let ro: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(schedule);
      ro.observe(el);
    }
    return () => {
      window.cancelAnimationFrame(rafId);
      ro?.disconnect();
    };
  }, [
    activeDocKey,
    layoutWidthPx,
    layoutPageHeightPx,
    settings.density,
    settings.fontFamily,
    settings.fontSizePx,
    settings.cellPadX,
    settings.cellPadY,
    settings.colWidthMode,
    settings.columnWidths,
    settings.showLetterhead,
    settings.showSignatures,
    settings.customTitle,
    settings.printCity,
    settings.printDate,
    printClassId,
    selectedCalId,
    selectedEwId,
    selectedMapId,
    selectedRppId,
    rppPackage,
    selectedSchId,
    scheduleMode,
    scheduleFilterValue,
    bkClassFilter,
    protaTargetJpOverride,
    protaJpPerWeekOverride,
    protaSemesterFilter,
    protaPrintInclude,
    calendarPrintScope,
    calendarPrintLayout,
    currentSemester,
    materials,
    tps,
  ]);

  const handleSavePdf = async () => {
    if (!activeDocKey || !sheetContentRef.current || generatingPdf) return;
    setGeneratingPdf(true);
    let tempHost: HTMLDivElement | null = null;
    try {
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
        import('html2canvas-pro'),
        import('jspdf'),
      ]);

      tempHost = document.createElement('div');
      tempHost.setAttribute('aria-hidden', 'true');
      tempHost.style.position = 'fixed';
      tempHost.style.left = '-10000px';
      tempHost.style.top = '0';
      tempHost.style.width = `${layoutWidthPx}px`;
      tempHost.style.backgroundColor = '#ffffff';
      tempHost.style.color = '#0f172a';
      tempHost.style.margin = '0';
      tempHost.style.padding = '0';
      tempHost.style.zIndex = '-1';
      tempHost.style.pointerEvents = 'none';

      const clone = sheetContentRef.current.cloneNode(true) as HTMLDivElement;
      clone.style.width = '100%';
      clone.style.maxWidth = 'none';
      clone.style.transform = 'none';
      clone.style.margin = '0';
      clone.style.boxShadow = 'none';
      clone.style.backgroundColor = '#ffffff';
      tempHost.appendChild(clone);
      document.body.appendChild(tempHost);

      await new Promise<void>((resolve) => {
        window.requestAnimationFrame(() => window.setTimeout(resolve, 40));
      });

      const canvas = await html2canvas(clone, {
        scale: 2,
        backgroundColor: '#ffffff',
        useCORS: true,
        allowTaint: false,
        logging: false,
        width: layoutWidthPx,
        windowWidth: Math.max(layoutWidthPx, 900),
      });

      const pdf = new jsPDF({
        orientation: settings.orientation,
        unit: 'mm',
        format: [paperDim.w, paperDim.h],
        compress: true,
      });

      const pxRatio = canvas.width / layoutWidthPx;
      const activeRanges =
        pageRanges.length > 0
          ? pageRanges
          : [
              {
                startY: 0,
                endY: Math.ceil(canvas.height / pxRatio),
                repeatHeader: null,
                endsInTable: false,
              },
            ];

      let addedPages = 0;
      for (const range of activeRanges) {
        const sy = Math.max(0, Math.floor(range.startY * pxRatio));
        const ey = Math.min(canvas.height, Math.ceil(range.endY * pxRatio));
        const sliceH = ey - sy;
        if (addedPages > 0 && sliceH <= 6) continue;
        if (sliceH <= 0) continue;

        if (addedPages > 0) {
          pdf.addPage([paperDim.w, paperDim.h], settings.orientation);
        }

        let bodyTopMm = settings.marginTop;

        // Repeat table header cleanly at the top of continuation pages
        if (range.repeatHeader) {
          const hsy = Math.max(0, Math.floor(range.repeatHeader.top * pxRatio));
          const hsh = Math.min(
            canvas.height - hsy,
            Math.ceil(range.repeatHeader.height * pxRatio),
          );
          if (hsh > 0) {
            const hCanvas = document.createElement('canvas');
            hCanvas.width = canvas.width;
            hCanvas.height = hsh;
            const hCtx = hCanvas.getContext('2d');
            if (hCtx) {
              hCtx.fillStyle = '#ffffff';
              hCtx.fillRect(0, 0, hCanvas.width, hCanvas.height);
              hCtx.drawImage(canvas, 0, hsy, canvas.width, hsh, 0, 0, canvas.width, hsh);
              const hHeightMm = (hsh * printableWMm) / canvas.width;
              pdf.addImage(
                hCanvas.toDataURL('image/png'),
                'PNG',
                settings.marginLeft,
                bodyTopMm,
                printableWMm,
                hHeightMm,
                undefined,
                'FAST',
              );
              bodyTopMm += hHeightMm;
            }
          }
        }

        const remainingMm = Math.max(10, settings.marginTop + printableHMm - bodyTopMm);
        const sliceCanvas = document.createElement('canvas');
        sliceCanvas.width = canvas.width;
        sliceCanvas.height = sliceH;
        const ctx = sliceCanvas.getContext('2d');
        if (!ctx) break;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
        ctx.drawImage(canvas, 0, sy, canvas.width, sliceH, 0, 0, canvas.width, sliceH);

        const imgData = sliceCanvas.toDataURL('image/png');
        const sliceHeightMm = Math.min(remainingMm, (sliceH * printableWMm) / canvas.width);

        pdf.addImage(
          imgData,
          'PNG',
          settings.marginLeft,
          bodyTopMm,
          printableWMm,
          sliceHeightMm,
          undefined,
          'FAST',
        );

        // Guarantee a crisp closed bottom line whenever a page ends in the middle of a table
        if (range.endsInTable) {
          pdf.setDrawColor(51, 65, 85);
          pdf.setLineWidth(0.28);
          const yLine = Math.min(settings.marginTop + printableHMm, bodyTopMm + sliceHeightMm);
          pdf.line(settings.marginLeft, yLine, settings.marginLeft + printableWMm, yLine);
        }

        if (settings.showPageBorder) {
          pdf.setDrawColor(15, 23, 42);
          pdf.setLineWidth(0.3);
          pdf.rect(settings.marginLeft, settings.marginTop, printableWMm, printableHMm);
        }

        addedPages += 1;
      }

      const rawBase = (settings.customTitle.trim() || activeItemMeta?.title || 'Dokumen-EduLog')
        .replace(/[^a-zA-Z0-9\s_-]/g, '')
        .trim()
        .replace(/\s+/g, '-')
        .slice(0, 60);
      const fileName = `${rawBase || 'Dokumen-EduLog'}-${settings.printDate || getTodayYmd()}.pdf`;
      pdf.save(fileName);
      notify('success', `PDF "${fileName}" (${Math.max(1, addedPages)} halaman) berhasil diunduh.`);
    } catch (err) {
      console.error('Gagal membuat PDF:', err);
      notify('error', 'Gagal membuat file PDF otomatis. Periksa gambar kop surat lalu coba lagi.');
    } finally {
      if (tempHost && tempHost.parentNode) {
        tempHost.parentNode.removeChild(tempHost);
      }
      setGeneratingPdf(false);
    }
  };

  const handlePrintNow = () => {
    if (!activeDocKey) return;
    let printTriggered = false;
    const onBeforePrint = () => {
      printTriggered = true;
    };
    window.addEventListener('beforeprint', onBeforePrint, { once: true });
    try {
      window.print();
    } catch {
      printTriggered = false;
    }
    window.setTimeout(() => {
      window.removeEventListener('beforeprint', onBeforePrint);
      if (!printTriggered) {
        notify(
          'warning',
          'Dialog cetak langsung diblokir oleh jendela pratinjau ini (Anda tidak perlu terhubung ke printer fisik). Mengunduh file PDF secara otomatis agar dapat langsung dicetak atau disimpan.',
        );
        void handleSavePdf();
      }
    }, 450);
  };

  const resetSettings = () => {
    if (!activeItemMeta) return;
    setSettings({
      paperSize: activeItemMeta.defaultPaper,
      orientation: activeItemMeta.defaultOrientation,
      marginTop: 14,
      marginBottom: 14,
      marginLeft: 16,
      marginRight: 14,
      scale: 100,
      density: 'normal',
      fontFamily: 'sans',
      fontSizePx: 11,
      cellPadX: 7,
      cellPadY: 5,
      colWidthMode: 'auto',
      columnWidths: {},
      showLetterhead: true,
      showSignatures: true,
      showPageBorder: false,
      printCity: letterhead.city || 'Lombok Utara',
      printDate: getTodayYmd(),
      customTitle: '',
    });
  };

  const scheduleOptions = useMemo(() => {
    if (!targetSchedule) return { teachers: [] as string[], classes: [] as string[] };
    const tSet = new Set<string>();
    const cSet = new Set<string>();
    for (const sl of targetSchedule.slots) {
      if (sl.className) cSet.add(sl.className);
      for (const t of splitScheduleTeachers(sl.teacherName)) {
        if (t) tSet.add(t);
      }
    }
    return {
      teachers: Array.from(tSet).sort((a, b) => a.localeCompare(b)),
      classes: Array.from(cSet).sort((a, b) => a.localeCompare(b)),
    };
  }, [targetSchedule]);

  const densityStyle = {
    fontSize: `${settings.fontSizePx}px`,
    cellPad: `${settings.cellPadY}px ${settings.cellPadX}px`,
  };

  const thStyle = {
    backgroundColor: '#f1f5f9',
    padding: densityStyle.cellPad,
    fontSize: densityStyle.fontSize,
    fontWeight: 700,
    color: '#0f172a',
  } as const;

  const tdStyle = {
    padding: densityStyle.cellPad,
    fontSize: densityStyle.fontSize,
    color: '#0f172a',
    verticalAlign: 'top' as const,
  };

  const getDocumentHeader = (): { title: string; subtitle: string } => {
    const classSub = targetClass
      ? `${targetClass.name} · ${targetClass.subject} · TA ${targetClass.academicYear} · Semester ${currentSemester}`
      : `Semester ${currentSemester}`;
    let title = activeItemMeta?.title.toUpperCase() || 'DOKUMEN CETAK';
    let subtitle = `${user.fullName} · Semester ${currentSemester}`;

    switch (activeDocKey) {
      case 'grades':
        title = 'DAFTAR NILAI DAN CAPAIAN TUJUAN PEMBELAJARAN';
        subtitle = classSub;
        break;
      case 'attendance':
        title = 'REKAPITULASI KEHADIRAN SISWA';
        subtitle = classSub;
        break;
      case 'journals':
        title = 'JURNAL DAN REFLEKSI MENGAJAR';
        subtitle = classSub;
        break;
      case 'rapot':
        title = 'REKAP NILAI RAPOT & DESKRIPSI KOMPETENSI';
        subtitle = classSub;
        break;
      case 'combined':
        title = 'BUNDEL ADMINISTRASI KELAS (ABSENSI, NILAI & JURNAL)';
        subtitle = classSub;
        break;
      case 'kalender': {
        const calScopeCals =
          calendarPrintScope === '1 Tahun'
            ? allVisibleCalendars
            : allVisibleCalendars.filter((c) => c.semester === calendarPrintScope);
        const primaryCal =
          calendarPrintScope === '1 Tahun' ? calScopeCals[0] || null : targetCalendar || calScopeCals[0] || null;
        title =
          calendarPrintScope === '1 Tahun'
            ? `KALENDER PENDIDIKAN TAHUN AJARAN ${primaryCal?.academicYear || targetClass?.academicYear || '2026/2027'}`
            : `KALENDER PENDIDIKAN SEMESTER ${calendarPrintScope.toUpperCase()}`;
        subtitle = primaryCal
          ? calendarPrintScope === '1 Tahun'
            ? `1 Tahun Pelajaran (Semester Ganjil & Genap) · TA ${primaryCal.academicYear}`
            : `TA ${primaryCal.academicYear} · ${formatDateIndo(primaryCal.startDate)} – ${formatDateIndo(primaryCal.endDate)}`
          : calendarPrintScope === '1 Tahun'
            ? 'Belum ada kalender pendidikan tersedia'
            : `Belum ada kalender Semester ${calendarPrintScope}`;
        break;
      }
      case 'minggu_efektif':
        title = `RINCIAN MINGGU EFEKTIF SEMESTER ${currentSemester.toUpperCase()}`;
        subtitle = targetEw
          ? `Mapel: ${targetEw.subject} · TA ${targetEw.academicYear} · ${targetEw.jpPerWeek} JP/Minggu`
          : `Belum ada data Minggu Efektif Semester ${currentSemester}`;
        break;
      case 'prota': {
        const semLabel =
          protaSemesterFilter === '1 Tahun' ? '1 Tahun' : `Semester ${protaSemesterFilter}`;
        title =
          protaPrintInclude === 'prota'
            ? 'PROGRAM TAHUNAN (PROTA)'
            : protaPrintInclude === 'prosem'
              ? 'PROGRAM SEMESTER (PROSEM)'
              : 'PROGRAM TAHUNAN (PROTA) & PROGRAM SEMESTER (PROSEM)';
        subtitle = targetMapping
          ? `${targetMapping.subject} · Fase ${targetMapping.phase}${targetMapping.className ? ` · Kelas ${targetMapping.className}` : ''} · TA ${targetMapping.academicYear} · ${semLabel}`
          : `${user.subject || 'Mata Pelajaran'} · ${semLabel}`;
        break;
      }
      case 'cp_tp_atp':
        title = 'PEMETAAN CP, TP, DAN ALUR TUJUAN PEMBELAJARAN (ATP)';
        subtitle = targetMapping
          ? `${targetMapping.subject} · Fase ${targetMapping.phase}${targetMapping.className ? ` · Kelas ${targetMapping.className}` : ''} · TA ${targetMapping.academicYear} · Semester ${currentSemester}`
          : `${user.subject || 'Mata Pelajaran'} · Semester ${currentSemester}`;
        break;
      case 'rpp':
        title = 'RENCANA PELAKSANAAN PEMBELAJARAN (RPP/RPM)';
        subtitle = targetRpp ? `${targetRpp.title} · Semester ${currentSemester}` : `Semester ${currentSemester}`;
        break;
      case 'jadwal':
        title = targetSchedule ? targetSchedule.title : `JADWAL PELAJARAN SEMESTER ${currentSemester.toUpperCase()}`;
        subtitle = targetSchedule
          ? `TA ${targetSchedule.academicYear} · Semester ${targetSchedule.semester} · Tampilan: ${scheduleMode === 'per_guru' ? 'Per Guru' : scheduleMode === 'per_kelas' ? 'Per Kelas' : 'Keseluruhan'}${scheduleFilterValue !== 'ALL' ? ` (${scheduleFilterValue})` : ''}`
          : `Semester ${currentSemester}`;
        break;
      case 'arsip_indeks':
        title = `DAFTAR INDEKS & ARSIP ADMINISTRASI GURU (SEMESTER ${currentSemester.toUpperCase()})`;
        subtitle = `${user.fullName}${user.subject ? ` · ${user.subject}` : ''} · Semester ${currentSemester}`;
        break;
      case 'bk_cases':
        title = `LAPORAN KASUS & PEMBINAAN BIMBINGAN KONSELING (SEMESTER ${currentSemester.toUpperCase()})`;
        subtitle = `${user.schoolName} · Filter Kelas: ${bkClassFilter === 'ALL' ? 'Seluruh Kelas' : bkClassFilter} · Semester ${currentSemester}`;
        break;
      case 'bk_attendance':
        title = `REKAPITULASI KEHADIRAN SISWA (BK · SEMESTER ${currentSemester.toUpperCase()})`;
        subtitle = `${user.schoolName} · Filter Kelas: ${bkClassFilter === 'ALL' ? 'Seluruh Kelas' : bkClassFilter} · Semester ${currentSemester}`;
        break;
    }

    return {
      title: settings.customTitle.trim() || title,
      subtitle,
    };
  };

  const renderLetterheadBlock = () =>
    settings.showLetterhead && (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '14px',
          paddingBottom: '10px',
          marginBottom: '12px',
          borderBottom: '3px double #0f172a',
        }}
      >
        {letterhead.logoDataUrl ? (
          <img
            src={letterhead.logoDataUrl}
            alt="Logo"
            style={{ width: '56px', height: '56px', objectFit: 'contain', flexShrink: 0 }}
          />
        ) : (
          <div
            style={{
              width: '48px',
              height: '48px',
              border: '1px solid #94a3b8',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '8px',
              fontWeight: 700,
              color: '#64748b',
              flexShrink: 0,
            }}
          >
            LOGO
          </div>
        )}
        <div style={{ flex: 1, textAlign: 'center', lineHeight: 1.3 }}>
          <div style={{ fontSize: '11px', fontWeight: 600, textTransform: 'uppercase' }}>
            {letterhead.agencyName}
          </div>
          <div style={{ fontSize: '16px', fontWeight: 800, textTransform: 'uppercase' }}>
            {letterhead.schoolName}
          </div>
          <div style={{ fontSize: '9.5px', color: '#334155' }}>
            {letterhead.address}
            {letterhead.phone ? ` · Telp. ${letterhead.phone}` : ''}
            {letterhead.email ? ` · ${letterhead.email}` : ''}
          </div>
        </div>
      </div>
    );

  const renderSignaturesBlock = () =>
    settings.showSignatures && (
      <div
        className="cetak-paper-section"
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '24px',
          marginTop: '24px',
          fontSize: '11px',
          color: '#0f172a',
        }}
      >
        <div style={{ textAlign: 'center' }}>
          <div>Mengetahui,</div>
          <div>Kepala Sekolah</div>
          <div style={{ height: '52px' }} />
          <div>
            <strong>
              <u>{letterhead.headmasterName || '.........................'}</u>
            </strong>
          </div>
          <div>NIP. {letterhead.headmasterNip || '-'}</div>
        </div>
        <div style={{ textAlign: 'center' }}>
          <div>
            {settings.printCity || letterhead.city}, {formatDateIndo(settings.printDate || getTodayYmd())}
          </div>
          <div>{isBk ? 'Guru Bimbingan Konseling' : 'Guru Mata Pelajaran'}</div>
          <div style={{ height: '52px' }} />
          <div>
            <strong>
              <u>{letterhead.teacherName || user.fullName}</u>
            </strong>
          </div>
          <div>NIP. {letterhead.teacherNip || user.nip || '-'}</div>
        </div>
      </div>
    );

  const renderGradesTable = (): ReactNode => {
    if (!targetClass) return <p style={{ fontSize: '11px', color: '#64748b' }}>Pilih kelas terlebih dahulu.</p>;
    return (
      <table className="cetak-paper-table" style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0 }}>
        <thead>
          <tr>
            <th style={{ ...thStyle, width: '32px', textAlign: 'center' }}>No</th>
            <th style={{ ...thStyle, width: '80px', textAlign: 'center' }}>NIS</th>
            <th style={{ ...thStyle, textAlign: 'left' }}>Nama Siswa</th>
            <th style={{ ...thStyle, width: '32px', textAlign: 'center' }}>L/P</th>
            {classTps.map((tp) => (
              <th key={tp.id} style={{ ...thStyle, textAlign: 'center' }}>
                {tp.code}
              </th>
            ))}
            <th style={{ ...thStyle, textAlign: 'center' }}>Formatif</th>
            <th style={{ ...thStyle, textAlign: 'center' }}>UH</th>
            <th style={{ ...thStyle, textAlign: 'center' }}>STS</th>
            <th style={{ ...thStyle, textAlign: 'center' }}>SAS</th>
            <th style={{ ...thStyle, textAlign: 'center' }}>Akhir</th>
            <th style={{ ...thStyle, textAlign: 'center' }}>Predikat</th>
          </tr>
        </thead>
        <tbody>
          {classStudents.length === 0 ? (
            <tr>
              <td colSpan={10 + classTps.length} style={{ ...tdStyle, textAlign: 'center' }}>
                Belum ada siswa di kelas ini.
              </td>
            </tr>
          ) : (
            classStudents.map((st, idx) => {
              const s = calculateStudentGradeSummary(targetClass, st, classTps, classGradeMap.get(st.id));
              return (
                <tr key={st.id}>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>{idx + 1}</td>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>{st.nis}</td>
                  <td style={tdStyle}>{st.name}</td>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>{st.gender}</td>
                  {classTps.map((tp) => {
                    const val = s.perTp.find((p) => p.tpId === tp.id)?.tpFinal;
                    return (
                      <td key={tp.id} style={{ ...tdStyle, textAlign: 'center' }}>
                        {val !== null && val !== undefined ? val : '-'}
                      </td>
                    );
                  })}
                  <td style={{ ...tdStyle, textAlign: 'center' }}>{s.formativeOverall ?? '-'}</td>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>{s.uhAvg ?? '-'}</td>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>{s.stsScore ?? '-'}</td>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>{s.sasScore ?? '-'}</td>
                  <td style={{ ...tdStyle, textAlign: 'center', fontWeight: 700 }}>{s.finalScore ?? '-'}</td>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>{s.predicate}</td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    );
  };

  const renderAttendanceTable = (): ReactNode => {
    if (!targetClass) return <p style={{ fontSize: '11px', color: '#64748b' }}>Pilih kelas terlebih dahulu.</p>;
    return (
      <table className="cetak-paper-table" style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0 }}>
        <thead>
          <tr>
            <th style={{ ...thStyle, width: '32px', textAlign: 'center' }}>No</th>
            <th style={{ ...thStyle, width: '85px', textAlign: 'center' }}>NIS</th>
            <th style={{ ...thStyle, textAlign: 'left' }}>Nama Siswa</th>
            <th style={{ ...thStyle, width: '34px', textAlign: 'center' }}>L/P</th>
            <th style={{ ...thStyle, width: '48px', textAlign: 'center' }}>H</th>
            <th style={{ ...thStyle, width: '48px', textAlign: 'center' }}>S</th>
            <th style={{ ...thStyle, width: '48px', textAlign: 'center' }}>I</th>
            <th style={{ ...thStyle, width: '48px', textAlign: 'center' }}>A</th>
            <th style={{ ...thStyle, width: '64px', textAlign: 'center' }}>Total</th>
            <th style={{ ...thStyle, width: '74px', textAlign: 'center' }}>% Hadir</th>
          </tr>
        </thead>
        <tbody>
          {classStudents.length === 0 ? (
            <tr>
              <td colSpan={10} style={{ ...tdStyle, textAlign: 'center' }}>
                Belum ada siswa di kelas ini.
              </td>
            </tr>
          ) : (
            classStudents.map((st, idx) => {
              const att = calculateAttendanceSummary(st.id, classSheets);
              return (
                <tr key={st.id}>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>{idx + 1}</td>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>{st.nis}</td>
                  <td style={tdStyle}>{st.name}</td>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>{st.gender}</td>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>{att.H}</td>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>{att.S}</td>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>{att.I}</td>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>{att.A}</td>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>{att.totalDays}</td>
                  <td style={{ ...tdStyle, textAlign: 'center', fontWeight: 700 }}>{att.percentage}%</td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    );
  };

  const renderJournalsTable = (): ReactNode => (
    <table className="cetak-paper-table" style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0 }}>
      <thead>
        <tr>
          <th style={{ ...thStyle, width: '32px', textAlign: 'center' }}>No</th>
          <th style={{ ...thStyle, width: '92px', textAlign: 'center' }}>Tanggal</th>
          <th style={{ ...thStyle, width: '58px', textAlign: 'center' }}>Jam</th>
          <th style={{ ...thStyle, textAlign: 'left' }}>Materi / Topik &amp; TP</th>
          <th style={{ ...thStyle, textAlign: 'left' }}>Metode &amp; Ringkasan</th>
          <th style={{ ...thStyle, textAlign: 'left' }}>Refleksi / Tindak Lanjut</th>
          <th style={{ ...thStyle, width: '76px', textAlign: 'center' }}>Status</th>
        </tr>
      </thead>
      <tbody>
        {classJournals.length === 0 ? (
          <tr>
            <td colSpan={7} style={{ ...tdStyle, textAlign: 'center' }}>
              Belum ada entri jurnal Semester {currentSemester} untuk kelas ini.
            </td>
          </tr>
        ) : (
          classJournals.map((j, idx) => (
            <tr key={j.id}>
              <td style={{ ...tdStyle, textAlign: 'center' }}>{idx + 1}</td>
              <td style={{ ...tdStyle, textAlign: 'center' }}>{formatDateIndo(j.date)}</td>
              <td style={{ ...tdStyle, textAlign: 'center' }}>{j.period || '-'}</td>
              <td style={tdStyle}>
                <div style={{ fontWeight: 700 }}>{j.topic}</div>
                {j.tpIds.length > 0 && (
                  <div style={{ fontSize: '9px', color: '#475569' }}>
                    TP: {j.tpIds.map((id) => tpMap.get(id)?.code || id).join(', ')}
                  </div>
                )}
              </td>
              <td style={tdStyle}>
                {j.method && <div><em>{j.method}</em></div>}
                <div>{j.summary || '-'}</div>
              </td>
              <td style={tdStyle}>
                <div>{j.reflectionGood || j.obstacles || '-'}</div>
                {j.followUp && (
                  <div style={{ marginTop: '2px', fontSize: '9px', color: '#334155' }}>
                    Tindak lanjut: {j.followUp}
                  </div>
                )}
              </td>
              <td style={{ ...tdStyle, textAlign: 'center' }}>{j.status}</td>
            </tr>
          ))
        )}
      </tbody>
    </table>
  );

  const renderRapotTable = (): ReactNode => {
    if (!targetClass) return <p style={{ fontSize: '11px', color: '#64748b' }}>Pilih kelas terlebih dahulu.</p>;
    return (
      <table className="cetak-paper-table" style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0 }}>
        <thead>
          <tr>
            <th style={{ ...thStyle, width: '32px', textAlign: 'center' }}>No</th>
            <th style={{ ...thStyle, width: '80px', textAlign: 'center' }}>NIS</th>
            <th style={{ ...thStyle, width: '150px', textAlign: 'left' }}>Nama Siswa</th>
            <th style={{ ...thStyle, width: '48px', textAlign: 'center' }}>TP</th>
            <th style={{ ...thStyle, width: '48px', textAlign: 'center' }}>UH</th>
            <th style={{ ...thStyle, width: '48px', textAlign: 'center' }}>STS</th>
            <th style={{ ...thStyle, width: '48px', textAlign: 'center' }}>SAS</th>
            <th style={{ ...thStyle, width: '56px', textAlign: 'center' }}>Rapor</th>
            <th style={{ ...thStyle, textAlign: 'left' }}>Deskripsi Capaian Kompetensi</th>
          </tr>
        </thead>
        <tbody>
          {classStudents.length === 0 ? (
            <tr>
              <td colSpan={9} style={{ ...tdStyle, textAlign: 'center' }}>
                Belum ada siswa di kelas ini.
              </td>
            </tr>
          ) : (
            classStudents.map((st, idx) => {
              const row = calculateRapotRowSummary(targetClass, st, classTps, classGradeMap.get(st.id));
              return (
                <tr key={st.id}>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>{idx + 1}</td>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>{st.nis}</td>
                  <td style={tdStyle}>{st.name}</td>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>{row.tpAvg ?? '-'}</td>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>{row.uhAvg ?? '-'}</td>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>{row.stsScore ?? '-'}</td>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>{row.sasScore ?? '-'}</td>
                  <td style={{ ...tdStyle, textAlign: 'center', fontWeight: 700 }}>{row.rapotScore ?? '-'}</td>
                  <td style={tdStyle}>
                    {[row.highestDescription, row.lowestDescription].filter(Boolean).join(' ') || '-'}
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    );
  };

  const renderCalendarContent = (): ReactNode => {
    const scopeCalendars =
      calendarPrintScope === '1 Tahun'
        ? allVisibleCalendars
        : targetCalendar && targetCalendar.semester === calendarPrintScope
          ? [targetCalendar]
          : allVisibleCalendars.filter((c) => c.semester === calendarPrintScope);

    if (scopeCalendars.length === 0) {
      return (
        <p style={{ fontSize: '11px', color: '#64748b' }}>
          {calendarPrintScope === '1 Tahun'
            ? 'Belum ada kalender pendidikan yang tersedia.'
            : `Belum ada kalender pendidikan untuk Semester ${calendarPrintScope}.`}
        </p>
      );
    }

    const seenKeys = new Set<string>();
    const combinedEvents = scopeCalendars
      .flatMap((c) => (c.events || []).map((ev) => ({ ...ev, _sem: c.semester })))
      .filter((ev) => {
        const key = `${ev.startDate}|${ev.endDate}|${(ev.title || '').trim().toLowerCase()}|${ev.category}`;
        if (seenKeys.has(key)) return false;
        seenKeys.add(key);
        return true;
      })
      .sort((a, b) => a.startDate.localeCompare(b.startDate));

    const academicYear =
      targetCalendar?.academicYear ||
      scopeCalendars[0]?.academicYear ||
      targetClass?.academicYear ||
      '2026/2027';

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        {calendarPrintLayout !== 'agenda' && (
          <MonthlyAcademicCalendarPrint
            calendars={scopeCalendars}
            scope={calendarPrintScope}
            academicYear={academicYear}
            fontSizePx={settings.fontSizePx}
          />
        )}

        {calendarPrintLayout !== 'bulanan' && (
          <div
            style={
              calendarPrintLayout === 'bulanan_dan_agenda'
                ? { breakBefore: 'page', pageBreakBefore: 'always', marginTop: '4px' }
                : undefined
            }
          >
            {calendarPrintLayout === 'bulanan_dan_agenda' && (
              <div
                style={{
                  fontSize: `${Math.max(10.5, settings.fontSizePx + 1)}px`,
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  color: '#0f172a',
                  marginBottom: '6px',
                  borderBottom: '1.5px solid #1e3a8a',
                  paddingBottom: '3px',
                }}
              >
                Daftar Rinci Agenda Kalender Pendidikan ({calendarPrintScope === '1 Tahun' ? '1 Tahun Ajaran' : `Semester ${calendarPrintScope}`} · TA {academicYear})
              </div>
            )}
            <table className="cetak-paper-table" style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0 }}>
              <thead>
                <tr>
                  <th style={{ ...thStyle, width: '34px', textAlign: 'center' }}>No</th>
                  <th style={{ ...thStyle, width: '160px', textAlign: 'center' }}>Tanggal</th>
                  <th style={{ ...thStyle, width: '120px', textAlign: 'left' }}>Kategori</th>
                  <th style={{ ...thStyle, textAlign: 'left' }}>Agenda / Kegiatan</th>
                  {calendarPrintScope === '1 Tahun' && (
                    <th style={{ ...thStyle, width: '68px', textAlign: 'center' }}>Semester</th>
                  )}
                  <th style={{ ...thStyle, width: '92px', textAlign: 'center' }}>Efektif</th>
                </tr>
              </thead>
              <tbody>
                {combinedEvents.length === 0 ? (
                  <tr>
                    <td
                      colSpan={calendarPrintScope === '1 Tahun' ? 6 : 5}
                      style={{ ...tdStyle, textAlign: 'center' }}
                    >
                      Belum ada agenda kalender.
                    </td>
                  </tr>
                ) : (
                  combinedEvents.map((ev, idx) => (
                    <tr key={`${ev.id}-${idx}`}>
                      <td style={{ ...tdStyle, textAlign: 'center' }}>{idx + 1}</td>
                      <td style={{ ...tdStyle, textAlign: 'center' }}>
                        {formatDateIndo(ev.startDate)}
                        {ev.endDate !== ev.startDate ? ` s.d. ${formatDateIndo(ev.endDate)}` : ''}
                      </td>
                      <td style={tdStyle}>{CALENDAR_CATEGORY_META[ev.category]?.label || ev.category}</td>
                      <td style={tdStyle}>
                        <strong>{ev.title}</strong>
                        {ev.description && (
                          <div style={{ fontSize: '9px', color: '#475569' }}>{ev.description}</div>
                        )}
                      </td>
                      {calendarPrintScope === '1 Tahun' && (
                        <td style={{ ...tdStyle, textAlign: 'center' }}>{ev._sem}</td>
                      )}
                      <td style={{ ...tdStyle, textAlign: 'center' }}>
                        {ev.affectsEffectiveWeek ? 'Tidak Efektif' : '-'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  };

  const renderEffectiveWeeksContent = (): ReactNode => {
    if (!targetEw) return <p style={{ fontSize: '11px', color: '#64748b' }}>Belum ada dokumen Minggu Efektif untuk Semester {currentSemester}.</p>;
    const cal =
      allVisibleCalendars.find((c) => c.id === targetEw.calendarId) ||
      allVisibleCalendars.find(
        (c) => c.academicYear === targetEw.academicYear && c.semester === targetEw.semester,
      ) ||
      visibleCalendars[0] ||
      null;
    const calc = calculateEffectiveWeeksFromCalendar(
      cal,
      targetEw.monthOverrides || [],
      targetEw.jpPerWeek,
      targetEw.meetingsPerWeek,
      targetEw.schoolDays,
      {
        calculationMode: targetEw.calculationMode || 'week_based',
        semester: targetEw.semester,
        academicYear: targetEw.academicYear,
      },
    );
    const metaLabelStyle = {
      border: 'none',
      padding: '2px 4px 2px 0',
      fontSize: densityStyle.fontSize,
      color: '#0f172a',
      verticalAlign: 'top' as const,
    };
    const secHeadStyle = {
      margin: '10px 0 4px',
      fontSize: `${Math.max(10, settings.fontSizePx + 0.5)}px`,
      fontWeight: 700,
      color: '#0f172a',
      borderLeft: '3.5px solid #3730a3',
      backgroundColor: '#f1f5f9',
      padding: '3px 8px',
    };
    const kelasFase = [targetEw.gradeLevel, targetEw.phase ? `Fase ${targetEw.phase}` : '']
      .filter(Boolean)
      .join(' / ') || '-';
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: densityStyle.fontSize, color: '#0f172a' }}>
        <div className="cetak-paper-section">
          <div style={secHeadStyle}>1. Identitas Administrasi</div>
          <table style={{ width: '100%', borderCollapse: 'collapse', border: 'none' }}>
            <tbody>
              <tr>
                <td style={{ ...metaLabelStyle, width: '18%' }}><strong>Satuan Pendidikan</strong></td>
                <td style={{ ...metaLabelStyle, width: '32%' }}>: {user.schoolName || '-'}</td>
                <td style={{ ...metaLabelStyle, width: '18%' }}><strong>Tahun Ajaran</strong></td>
                <td style={{ ...metaLabelStyle, width: '32%' }}>: {targetEw.academicYear}</td>
              </tr>
              <tr>
                <td style={metaLabelStyle}><strong>Mata Pelajaran</strong></td>
                <td style={metaLabelStyle}>: {targetEw.subject || '-'}</td>
                <td style={metaLabelStyle}><strong>Semester</strong></td>
                <td style={metaLabelStyle}>: {targetEw.semester} ({targetEw.semester === 'Ganjil' ? 'Juli–Desember' : 'Januari–Juni'})</td>
              </tr>
              <tr>
                <td style={metaLabelStyle}><strong>Kelas / Fase</strong></td>
                <td style={metaLabelStyle}>: {kelasFase}</td>
                <td style={metaLabelStyle}><strong>Alokasi JP / Minggu</strong></td>
                <td style={metaLabelStyle}>: {targetEw.jpPerWeek} JP</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div>
          <div style={secHeadStyle}>2. Tabel A: Perhitungan Alokasi Waktu per Bulan</div>
          <table className="cetak-paper-table" style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0 }}>
            <thead>
              <tr>
                <th style={{ ...thStyle, width: '32px', textAlign: 'center' }}>No</th>
                <th style={{ ...thStyle, width: '130px', textAlign: 'left' }}>Bulan</th>
                <th style={{ ...thStyle, width: '82px', textAlign: 'center' }}>Jumlah Minggu</th>
                <th style={{ ...thStyle, width: '82px', textAlign: 'center' }}>Minggu Efektif</th>
                <th style={{ ...thStyle, width: '92px', textAlign: 'center' }}>Minggu Tidak Efektif</th>
                <th style={{ ...thStyle, textAlign: 'left' }}>Keterangan Agenda Non-KBM</th>
              </tr>
            </thead>
            <tbody>
              {calc.rows.map((r, i) => (
                <tr key={r.monthKey}>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>{i + 1}</td>
                  <td style={tdStyle}>{r.monthLabel}</td>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>{r.calendarWeeks}</td>
                  <td style={{ ...tdStyle, textAlign: 'center', fontWeight: 700 }}>{r.effectiveWeeks}</td>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>{r.ineffectiveWeeks}</td>
                  <td style={tdStyle}>{r.note || '-'}</td>
                </tr>
              ))}
              <tr style={{ backgroundColor: '#e2e8f0', fontWeight: 700 }}>
                <td colSpan={2} style={{ ...tdStyle, textAlign: 'center', fontWeight: 700 }}>TOTAL</td>
                <td style={{ ...tdStyle, textAlign: 'center', fontWeight: 700 }}>{calc.totalCalendarWeeks}</td>
                <td style={{ ...tdStyle, textAlign: 'center', fontWeight: 700 }}>{calc.totalEffectiveWeeks}</td>
                <td style={{ ...tdStyle, textAlign: 'center', fontWeight: 700 }}>{calc.totalIneffectiveWeeks}</td>
                <td style={tdStyle}>{calc.totalEffectiveDays} hari belajar efektif</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div>
          <div style={secHeadStyle}>3. Tabel B: Rincian Minggu Tidak Efektif</div>
          <table className="cetak-paper-table" style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0 }}>
            <thead>
              <tr>
                <th style={{ ...thStyle, width: '32px', textAlign: 'center' }}>No</th>
                <th style={{ ...thStyle, width: '34%', textAlign: 'left' }}>Jenis Kegiatan / Agenda</th>
                <th style={{ ...thStyle, width: '92px', textAlign: 'center' }}>Jumlah Minggu</th>
                <th style={{ ...thStyle, textAlign: 'left' }}>Keterangan Bulan / Minggu ke-</th>
              </tr>
            </thead>
            <tbody>
              {calc.ineffectiveBreakdown.length === 0 ? (
                <tr>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>1</td>
                  <td style={tdStyle}>Tidak ada agenda minggu tidak efektif</td>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>0</td>
                  <td style={tdStyle}>-</td>
                </tr>
              ) : (
                calc.ineffectiveBreakdown.map((item, i) => (
                  <tr key={`${item.label}-${i}`}>
                    <td style={{ ...tdStyle, textAlign: 'center' }}>{i + 1}</td>
                    <td style={{ ...tdStyle, fontWeight: 600 }}>{item.label}</td>
                    <td style={{ ...tdStyle, textAlign: 'center' }}>{item.weekCount}</td>
                    <td style={tdStyle}>{item.monthWeekDetails || '-'}</td>
                  </tr>
                ))
              )}
              <tr style={{ backgroundColor: '#e2e8f0', fontWeight: 700 }}>
                <td colSpan={2} style={{ ...tdStyle, textAlign: 'center', fontWeight: 700 }}>TOTAL</td>
                <td style={{ ...tdStyle, textAlign: 'center', fontWeight: 700 }}>{calc.totalBreakdownWeeks}</td>
                <td style={tdStyle}>
                  {Math.abs(calc.totalBreakdownWeeks - calc.totalIneffectiveWeeks) < 0.05
                    ? 'Sesuai dengan Tabel A'
                    : `Selisih terhadap Tabel A (${calc.totalIneffectiveWeeks} minggu)`}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="cetak-paper-section">
          <div style={secHeadStyle}>4. Ringkasan Perhitungan Jam Pelajaran (JP)</div>
          <div style={{ border: '1px solid #cbd5e1', backgroundColor: '#f8fafc', padding: '7px 10px', lineHeight: 1.55 }}>
            <div>
              <strong>Minggu Efektif</strong> = Total Minggu dalam Semester − Total Minggu Tidak Efektif = {calc.totalCalendarWeeks} − {calc.totalIneffectiveWeeks} = <strong>{calc.totalEffectiveWeeks} minggu</strong>
            </div>
            <div>
              <strong>Total JP Efektif</strong> = Minggu Efektif × Alokasi JP per Minggu = {calc.totalEffectiveWeeks} × {targetEw.jpPerWeek} JP = <strong>{calc.expectedTotalJp} JP</strong>
            </div>
          </div>
        </div>

        <div className="cetak-paper-section">
          <div style={secHeadStyle}>5. Validasi / Catatan Penyusunan</div>
          <ul style={{ margin: '2px 0 0 18px', padding: 0, listStyleType: 'disc', lineHeight: 1.45 }}>
            {calc.validationNotes.map((n, i) => (
              <li key={`vn-${i}`} style={{ marginBottom: '2px' }}>{n}</li>
            ))}
            {calc.assumptions.map((a, i) => (
              <li key={`as-${i}`} style={{ marginBottom: '2px' }}><em>Asumsi:</em> {a}</li>
            ))}
            {targetEw.notes?.trim() && (
              <li style={{ marginBottom: '2px' }}><strong>Catatan Guru:</strong> {targetEw.notes.trim()}</li>
            )}
          </ul>
        </div>
      </div>
    );
  };

  const renderCpTpAtpContent = (): ReactNode => {
    const materialMap = new Map(materials.map((m) => [m.id, m]));
    const tpById = new Map(semesterTps.map((t) => [t.id, t]));

    type NormalizedMatrixRow = {
      key: string;
      element: string;
      cpText: string;
      matNames: string[];
      tpTexts: string[];
      atpSteps: string[];
    };

    const pushUnique = (list: string[], value?: string | null) => {
      const cleaned = (value || '').trim();
      if (cleaned && !list.includes(cleaned)) list.push(cleaned);
    };

    let displayRows: NormalizedMatrixRow[] = [];
    let metaSubject = user.subject || '-';
    let metaPhase = user.educationLevel === 'SD' ? 'C' : user.educationLevel === 'SMP' ? 'D' : 'E';
    let metaClassName = '';
    let metaAcademicYear = targetClass?.academicYear || '2026/2027';
    let metaSemester: Semester = currentSemester;
    let metaUpdatedAt = getTodayYmd();

    if (targetMapping) {
      metaSubject = targetMapping.subject || metaSubject;
      metaPhase = targetMapping.phase || metaPhase;
      metaClassName = targetMapping.className || '';
      metaAcademicYear = targetMapping.academicYear || metaAcademicYear;
      metaSemester = targetMapping.semester || metaSemester;
      metaUpdatedAt = (targetMapping.updatedAt || '').slice(0, 10) || getTodayYmd();

      if (Array.isArray(targetMapping.matrixRows) && targetMapping.matrixRows.length > 0) {
        displayRows = targetMapping.matrixRows.map((row, idx) => {
          const matNames: string[] = [];
          (row.materialIds || []).forEach((id, mIdx) => {
            pushUnique(matNames, materialMap.get(id)?.name || row.materialNames?.[mIdx]);
          });
          (row.materialNames || []).forEach((fallback) => pushUnique(matNames, fallback));

          const excluded = new Set(row.excludedTpIds || []);
          const tpTexts: string[] = [];
          getActiveTpsForMatrixRow(row, semesterTps).forEach((tp) => pushUnique(tpTexts, tp.description));
          (row.selectedTpIds || []).forEach((id) => {
            if (excluded.has(id)) return;
            const found = tpById.get(id);
            if (found) pushUnique(tpTexts, found.description);
          });

          const atpSteps = (row.atpSteps || []).map((s) => s.trim()).filter(Boolean);

          return {
            key: row.id || `mrow-${idx}`,
            element: row.element || '-',
            cpText: row.cpText || '-',
            matNames,
            tpTexts,
            atpSteps,
          };
        });
      } else if (
        (targetMapping.elements?.length || 0) > 0 ||
        (targetMapping.tpMappings?.length || 0) > 0 ||
        (targetMapping.atpItems?.length || 0) > 0 ||
        Boolean(targetMapping.cpText?.trim())
      ) {
        const sortedElements = [...(targetMapping.elements || [])].sort(
          (a, b) => (a.order || 0) - (b.order || 0),
        );
        const sortedAtp = [...(targetMapping.atpItems || [])].sort(
          (a, b) => (a.order || 0) - (b.order || 0),
        );
        const baseMaterial = targetMapping.materialId
          ? materialMap.get(targetMapping.materialId)?.name || targetMapping.materialName
          : targetMapping.materialName;

        if (sortedElements.length > 0) {
          displayRows = sortedElements.map((el, idx) => {
            const elMappings = (targetMapping.tpMappings || []).filter(
              (m) => m.primaryElementId === el.id,
            );
            const matNames: string[] = [];
            pushUnique(matNames, baseMaterial);
            elMappings.forEach((m) => {
              const tpObj = tpById.get(m.tpId);
              if (tpObj?.materialIds?.length) {
                tpObj.materialIds.forEach((mid) => pushUnique(matNames, materialMap.get(mid)?.name));
              } else {
                pushUnique(matNames, tpObj?.material || m.objectMaterial);
              }
            });

            const tpTexts: string[] = [];
            elMappings.forEach((m) => pushUnique(tpTexts, m.tpDescription));

            const atpSteps: string[] = [];
            sortedAtp
              .filter(
                (item) =>
                  item.elementId === el.id ||
                  (item.elementName &&
                    el.name &&
                    item.elementName.trim().toLowerCase() === el.name.trim().toLowerCase()),
              )
              .forEach((item) => pushUnique(atpSteps, item.formulation));

            return {
              key: el.id || `el-${idx}`,
              element: el.name || '-',
              cpText: el.cpExcerpt || el.description || targetMapping.cpText || '-',
              matNames,
              tpTexts,
              atpSteps,
            };
          });
        } else {
          const matNames: string[] = [];
          pushUnique(matNames, baseMaterial);
          const tpTexts: string[] = [];
          (targetMapping.tpMappings || []).forEach((m) => pushUnique(tpTexts, m.tpDescription));
          const atpSteps = sortedAtp
            .map((item) => (item.formulation || '').trim())
            .filter(Boolean);
          displayRows = [
            {
              key: targetMapping.id,
              element: '-',
              cpText: targetMapping.cpText || '-',
              matNames,
              tpTexts,
              atpSteps,
            },
          ];
        }
      }
    }

    if (displayRows.length === 0 && activeCurriculum.length > 0) {
      const cpPlans = activeCurriculum.filter((c) => c.planType === 'cp');
      const atpPlans = activeCurriculum.filter((c) => c.planType === 'atp');
      const sourceRows = cpPlans.length > 0 ? cpPlans : activeCurriculum;
      const first = sourceRows[0];
      if (!targetMapping && first) {
        metaSubject = first.subject || metaSubject;
        metaPhase = first.phase || metaPhase;
        metaAcademicYear = first.academicYear || metaAcademicYear;
        metaSemester = first.semester || metaSemester;
        metaUpdatedAt = (first.updatedAt || '').slice(0, 10) || metaUpdatedAt;
      }

      displayRows = sourceRows.map((c, idx) => {
        const subjectLower = (c.subject || '').trim().toLowerCase();
        const phaseLower = (c.phase || '').trim().toLowerCase();
        const elementLower = (c.element || c.title || '').trim().toLowerCase();

        const matchedTps = semesterTps.filter((tp) => {
          if (tp.cpId && tp.cpId === c.id) return true;
          const sameSubject =
            !subjectLower || !tp.subject || tp.subject.trim().toLowerCase() === subjectLower;
          const samePhase =
            !phaseLower || !tp.phase || tp.phase.trim().toLowerCase() === phaseLower;
          return sameSubject && samePhase && Boolean(tp.cpId === c.id);
        });

        const matNames: string[] = [];
        matchedTps.forEach((tp) => {
          if (tp.materialIds?.length) {
            tp.materialIds.forEach((mid) => pushUnique(matNames, materialMap.get(mid)?.name));
          } else {
            pushUnique(matNames, tp.material);
          }
        });
        if (matNames.length === 0 && idx === 0) {
          materials
            .filter(
              (m) =>
                (!subjectLower || (m.subject || '').trim().toLowerCase() === subjectLower) &&
                (!phaseLower || (m.phase || '').trim().toLowerCase() === phaseLower),
            )
            .forEach((m) => pushUnique(matNames, m.name));
        }

        const matchedAtp = atpPlans.filter(
          (a) =>
            (a.cpId && a.cpId === c.id) ||
            (elementLower && (a.element || '').trim().toLowerCase() === elementLower),
        );

        const tpTexts: string[] = [];
        matchedTps.forEach((tp) => pushUnique(tpTexts, tp.description));
        matchedAtp.forEach((a) => {
          (a.tpIds || []).forEach((tid) => {
            const tpObj = tpById.get(tid);
            if (!tpObj) return;
            pushUnique(tpTexts, tpObj.description);
            if (tpObj.materialIds?.length) {
              tpObj.materialIds.forEach((mid) => pushUnique(matNames, materialMap.get(mid)?.name));
            } else {
              pushUnique(matNames, tpObj.material);
            }
          });
        });

        const atpSteps = matchedAtp
          .map((a) => (a.description || a.title || '').trim())
          .filter(Boolean);

        return {
          key: c.id,
          element: c.element || c.title || '-',
          cpText: c.description || c.title || '-',
          matNames,
          tpTexts,
          atpSteps,
        };
      });
    }

    if (displayRows.length === 0) {
      return (
        <p style={{ fontSize: '11px', color: '#64748b' }}>
          Belum ada dokumen CP–TP–ATP tersimpan untuk Semester {currentSemester}.
        </p>
      );
    }

    const metaLabelStyle = {
      border: 'none',
      padding: '2px 4px 2px 0',
      fontSize: densityStyle.fontSize,
      color: '#0f172a',
      verticalAlign: 'top' as const,
    };
    const matrixThStyle = {
      backgroundColor: '#ffffff',
      color: '#000000',
      fontWeight: 700,
      textAlign: 'center' as const,
      verticalAlign: 'middle' as const,
      padding: `${Math.max(6, settings.cellPadY + 2)}px ${Math.max(6, settings.cellPadX)}px`,
      fontSize: densityStyle.fontSize,
      textTransform: 'uppercase' as const,
      lineHeight: 1.3,
    };

    return (
      <div>
        <table
          style={{
            width: '100%',
            borderCollapse: 'collapse',
            border: 'none',
            marginBottom: '10px',
          }}
        >
          <tbody>
            <tr>
              <td style={{ ...metaLabelStyle, width: '18%' }}><strong>Satuan Pendidikan</strong></td>
              <td style={{ ...metaLabelStyle, width: '32%' }}>: {user.schoolName || '-'}</td>
              <td style={{ ...metaLabelStyle, width: '18%' }}><strong>Tahun Pelajaran</strong></td>
              <td style={{ ...metaLabelStyle, width: '32%' }}>: {metaAcademicYear} (Semester {metaSemester})</td>
            </tr>
            <tr>
              <td style={metaLabelStyle}><strong>Mata Pelajaran</strong></td>
              <td style={metaLabelStyle}>: {metaSubject}</td>
              <td style={metaLabelStyle}><strong>Fase / Kelas</strong></td>
              <td style={metaLabelStyle}>: Fase {metaPhase}{metaClassName ? ` / ${metaClassName}` : ''}</td>
            </tr>
            <tr>
              <td style={metaLabelStyle}><strong>Guru Penyusun</strong></td>
              <td style={metaLabelStyle}>: {user.fullName}</td>
              <td style={metaLabelStyle}><strong>Tanggal</strong></td>
              <td style={metaLabelStyle}>: {formatDateIndo(metaUpdatedAt)}</td>
            </tr>
          </tbody>
        </table>

        <table className="cetak-paper-table" style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0 }}>
          <thead>
            <tr>
              <th style={{ ...matrixThStyle, width: '14%' }}>ELEMEN</th>
              <th style={{ ...matrixThStyle, width: '20%' }}>CP</th>
              <th style={{ ...matrixThStyle, width: '17%' }}>
                MATERI ESENSIAL
                <br />
                YANG DAPAT
                <br />
                DIGUNAKAN PADA
                <br />
                SETIAP CP
              </th>
              <th style={{ ...matrixThStyle, width: '24%' }}>TP</th>
              <th style={{ ...matrixThStyle, width: '25%' }}>ATP</th>
            </tr>
          </thead>
          <tbody>
            {displayRows.map((row) => (
              <tr key={row.key}>
                <td style={tdStyle}>{row.element || '-'}</td>
                <td style={{ ...tdStyle, whiteSpace: 'pre-line', lineHeight: 1.38 }}>
                  {row.cpText || '-'}
                </td>
                <td style={{ ...tdStyle, lineHeight: 1.38 }}>
                  {row.matNames.length > 0 ? (
                    row.matNames.map((n, i) => (
                      <div key={i} style={{ marginBottom: i < row.matNames.length - 1 ? '3px' : 0 }}>
                        {n}
                      </div>
                    ))
                  ) : (
                    <span style={{ color: '#64748b' }}>-</span>
                  )}
                </td>
                <td style={{ ...tdStyle, lineHeight: 1.38 }}>
                  {row.tpTexts.length > 0 ? (
                    <ul style={{ margin: 0, paddingLeft: '16px', listStyleType: 'disc' }}>
                      {row.tpTexts.map((txt, i) => (
                        <li key={i} style={{ marginBottom: '3px' }}>
                          {txt}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <span style={{ color: '#64748b' }}>-</span>
                  )}
                </td>
                <td style={{ ...tdStyle, lineHeight: 1.38 }}>
                  {row.atpSteps.length > 0 ? (
                    <ol style={{ margin: 0, paddingLeft: '16px', listStyleType: 'decimal' }}>
                      {row.atpSteps.map((step, i) => (
                        <li key={i} style={{ marginBottom: '3px' }}>
                          {step}
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <span style={{ color: '#64748b' }}>-</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  const renderProtaContent = (): ReactNode => {
    const schoolId = resolveSchoolId(user);
    let savedOverrides: Record<string, number> = {};
    let savedSemesterOverrides: Record<string, 'Ganjil' | 'Genap'> = {};
    let savedAtpMergeGroups: Array<{ id: string; memberKeys: string[]; label?: string }> = [];
    let savedManualTarget = 0;
    try {
      const raw = localStorage.getItem(`edulog_prota_matrix_cfg_${user.uid}_${schoolId}`);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          manualTargetJp?: number;
          jpOverrides?: Record<string, number>;
          semesterOverrides?: Record<string, 'Ganjil' | 'Genap'>;
          atpMergeGroups?: Array<{ id: string; memberKeys: string[]; label?: string }>;
        };
        if (parsed?.jpOverrides && typeof parsed.jpOverrides === 'object') {
          savedOverrides = parsed.jpOverrides;
        }
        if (parsed?.semesterOverrides && typeof parsed.semesterOverrides === 'object') {
          savedSemesterOverrides = parsed.semesterOverrides;
        }
        if (Array.isArray(parsed?.atpMergeGroups)) {
          savedAtpMergeGroups = parsed.atpMergeGroups;
        }
        if (typeof parsed?.manualTargetJp === 'number' && parsed.manualTargetJp > 0) {
          savedManualTarget = parsed.manualTargetJp;
        }
      }
    } catch {
      // ignore
    }

    let savedPromesOverrides: Record<string, Record<string, number>> = {};
    try {
      const rawPromes = localStorage.getItem(`edulog_prota_promes_${user.uid}_${schoolId}`);
      if (rawPromes) {
        const parsedPromes = JSON.parse(rawPromes) as {
          promesOverrides?: Record<string, Record<string, number>>;
        };
        if (parsedPromes?.promesOverrides && typeof parsedPromes.promesOverrides === 'object') {
          savedPromesOverrides = parsedPromes.promesOverrides;
        }
      }
    } catch {
      // ignore
    }

    const resolveSemMeta = (targetSem: Semester) => {
      const ew =
        effectiveWeeks.find(
          (e) =>
            e.semester === targetSem &&
            (!targetMapping?.subject ||
              e.subject.trim().toLowerCase() === targetMapping.subject.trim().toLowerCase()),
        ) ||
        effectiveWeeks.find((e) => e.semester === targetSem) ||
        null;
      const cal = allVisibleCalendars.find((c) => c.semester === targetSem) || null;
      const calc =
        ew && cal
          ? calculateEffectiveWeeksFromCalendar(
              cal,
              ew.monthOverrides || [],
              ew.jpPerWeek,
              ew.meetingsPerWeek,
              ew.schoolDays,
              {
                calculationMode: ew.calculationMode || 'week_based',
                semester: ew.semester,
                academicYear: ew.academicYear,
              },
            )
          : null;
      const jpWeek = protaJpPerWeekOverride > 0 ? protaJpPerWeekOverride : ew?.jpPerWeek || 6;
      const totalEffJp =
        protaTargetJpOverride > 0
          ? protaTargetJpOverride
          : savedManualTarget > 0
            ? savedManualTarget
            : calc && calc.totalJp > 0
              ? calc.totalJp
              : 102;
      const totalEffWeeks =
        calc && calc.totalEffectiveWeeks > 0 && protaTargetJpOverride === 0 && savedManualTarget === 0
          ? calc.totalEffectiveWeeks
          : Math.round((totalEffJp / Math.max(1, jpWeek)) * 10) / 10;
      return { ew, cal, calc, jpWeek, totalEffJp, totalEffWeeks };
    };

    const sem: Semester =
      protaSemesterFilter === 'Ganjil' || protaSemesterFilter === 'Genap'
        ? protaSemesterFilter
        : currentSemester;
    const { jpWeek: jpPerWeek, totalEffJp: totalEffectiveJp, totalEffWeeks: totalEffectiveWeeks } =
      resolveSemMeta(sem);

    const matrix = buildProtaMatrixFromMapping({
      mapping: null,
      allMappings: sortedAllTpAtpMappings,
      curriculumPlans:
        protaSemesterFilter === '1 Tahun'
          ? curriculumPlans.filter((c) => !c.isArchived)
          : curriculumPlans.filter((c) => !c.isArchived && c.semester === protaSemesterFilter),
      tps:
        protaSemesterFilter === '1 Tahun'
          ? tps
          : tps.filter((t) => resolveTpSem(t) === protaSemesterFilter),
      materials,
      totalEffectiveJp,
      jpOverrides: protaTargetJpOverride > 0 && protaTargetJpOverride !== savedManualTarget ? {} : savedOverrides,
      semesterOverrides: savedSemesterOverrides,
      atpMergeGroups: savedAtpMergeGroups,
      semesterFilter: protaSemesterFilter,
      fallbackSubject: user.subject || 'Bahasa Indonesia',
      fallbackPhase: user.educationLevel === 'SD' ? 'C' : user.educationLevel === 'SMP' ? 'D' : 'E',
      fallbackClassName: targetClass?.name || '',
      fallbackAcademicYear: targetClass?.academicYear || '2026/2027',
      fallbackSemester: sem,
    });

    if (matrix.rows.length === 0) {
      return (
        <p style={{ fontSize: '11px', color: '#64748b', padding: '16px 0' }}>
          {protaSemesterFilter === '1 Tahun'
            ? 'Belum ada dokumen CP–TP–ATP untuk disusun menjadi Prota & Prosem.'
            : `Belum ada data Matriks Prota & Prosem untuk Semester ${protaSemesterFilter}.`}
        </p>
      );
    }

    const metaLabelStyle = {
      border: 'none',
      padding: '2px 4px 2px 0',
      fontSize: densityStyle.fontSize,
      color: '#0f172a',
      verticalAlign: 'top' as const,
    };
    const matrixThStyle = {
      backgroundColor: '#ffffff',
      color: '#000000',
      fontWeight: 700,
      textAlign: 'center' as const,
      verticalAlign: 'middle' as const,
      padding: `${Math.max(6, settings.cellPadY + 2)}px ${Math.max(5, settings.cellPadX - 1)}px`,
      fontSize: densityStyle.fontSize,
      textTransform: 'uppercase' as const,
      lineHeight: 1.3,
    };

    const printCodeColors: Record<Exclude<PromesAgendaCode, ''>, { bg: string; text: string }> = {
      MPLS: { bg: '#e0f2fe', text: '#075985' },
      ASTS: { bg: '#ede9fe', text: '#5b21b6' },
      ASAS: { bg: '#fef3c7', text: '#92400e' },
      ASAT: { bg: '#ffedd5', text: '#9a3412' },
      UJN: { bg: '#fae8ff', text: '#86198f' },
      CM: { bg: '#ccfbf1', text: '#115e59' },
      RAPOR: { bg: '#d1fae5', text: '#065f46' },
      LBR: { bg: '#ffe4e6', text: '#9f1239' },
    };

    const renderProsemSection = (targetSem: Semester, addPageBreak: boolean) => {
      const semInfo = resolveSemMeta(targetSem);
      const semMatrix = buildProtaMatrixFromMapping({
        mapping: null,
        allMappings: sortedAllTpAtpMappings,
        curriculumPlans: curriculumPlans.filter((c) => !c.isArchived && c.semester === targetSem),
        tps: tps.filter((t) => resolveTpSem(t) === targetSem),
        materials,
        totalEffectiveJp: semInfo.totalEffJp,
        jpOverrides:
          protaTargetJpOverride > 0 && protaTargetJpOverride !== savedManualTarget ? {} : savedOverrides,
        semesterOverrides: savedSemesterOverrides,
        atpMergeGroups: savedAtpMergeGroups,
        semesterFilter: targetSem,
        fallbackSubject: user.subject || 'Bahasa Indonesia',
        fallbackPhase: user.educationLevel === 'SD' ? 'C' : user.educationLevel === 'SMP' ? 'D' : 'E',
        fallbackClassName: targetClass?.name || '',
        fallbackAcademicYear: targetClass?.academicYear || '2026/2027',
        fallbackSemester: targetSem,
      });

      const semGrid = buildPromesWeekGrid({
        academicYear: semMatrix.academicYear,
        semester: targetSem,
        calendar: semInfo.cal,
        rpePlan: semInfo.ew,
        fallbackJpPerWeek: semInfo.jpWeek,
      });
      const semItems = buildPromesItemsFromProtaMatrix(semMatrix, targetSem);
      const dist = distributePromesSequential(
        semItems,
        semGrid.weeks,
        semGrid.jpPerWeek,
        savedPromesOverrides,
      );

      const usedCodes = new Set<Exclude<PromesAgendaCode, ''>>();
      semGrid.weeks.forEach((w) => {
        if (!w.isEffective) {
          usedCodes.add((w.agendaCode || 'LBR') as Exclude<PromesAgendaCode, ''>);
        }
      });

      const compactFont = `${Math.max(7, settings.fontSizePx - 2)}px`;
      const weekCellStyle = {
        border: '1px solid #94a3b8',
        padding: '2px 1px',
        textAlign: 'center' as const,
        fontSize: compactFont,
        lineHeight: 1.15,
        WebkitPrintColorAdjust: 'exact' as const,
        printColorAdjust: 'exact' as const,
      };

      return (
        <div
          key={`prosem-${targetSem}`}
          style={{
            ...(addPageBreak ? { breakBefore: 'page', pageBreakBefore: 'always' } : {}),
            marginTop: addPageBreak ? '2px' : '12px',
          }}
        >
          <div
            style={{
              textAlign: 'center',
              marginBottom: '8px',
              paddingBottom: '4px',
              borderBottom: '1.5px solid #0f172a',
            }}
          >
            <div style={{ fontSize: `${Math.max(11, settings.fontSizePx + 1.5)}px`, fontWeight: 800, color: '#0f172a', letterSpacing: '0.3px' }}>
              PROGRAM SEMESTER (PROSEM) — SEMESTER {targetSem.toUpperCase()}
            </div>
            <div style={{ fontSize: `${Math.max(8.5, settings.fontSizePx - 0.8)}px`, color: '#334155', marginTop: '2px' }}>
              {semMatrix.subject} · Fase {semMatrix.phase}
              {semMatrix.className ? ` / ${semMatrix.className}` : ''} · TA {semMatrix.academicYear} · {semGrid.jpPerWeek} JP/Minggu · {semGrid.effectiveWeekCount} Minggu Efektif ({semGrid.effectiveJpQuota} JP)
            </div>
          </div>

          {semItems.length === 0 ? (
            <p style={{ fontSize: '10px', color: '#64748b', fontStyle: 'italic' }}>
              Belum ada poin ATP untuk Semester {targetSem}.
            </p>
          ) : (
            <>
              <table
                className="cetak-paper-table"
                style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  tableLayout: 'fixed',
                  WebkitPrintColorAdjust: 'exact',
                  printColorAdjust: 'exact',
                }}
              >
                <thead>
                  <tr style={{ backgroundColor: '#1e293b', color: '#ffffff' }}>
                    <th
                      rowSpan={2}
                      style={{
                        ...weekCellStyle,
                        width: '24px',
                        backgroundColor: '#1e293b',
                        color: '#ffffff',
                        fontWeight: 700,
                      }}
                    >
                      No
                    </th>
                    <th
                      rowSpan={2}
                      style={{
                        ...weekCellStyle,
                        width: '28%',
                        backgroundColor: '#1e293b',
                        color: '#ffffff',
                        fontWeight: 700,
                        textAlign: 'left',
                        padding: '3px 5px',
                      }}
                    >
                      Alur Tujuan Pembelajaran (ATP) / Materi
                    </th>
                    <th
                      rowSpan={2}
                      style={{
                        ...weekCellStyle,
                        width: '32px',
                        backgroundColor: '#1e293b',
                        color: '#ffffff',
                        fontWeight: 700,
                      }}
                    >
                      JP
                    </th>
                    {semGrid.months.map((m) => (
                      <th
                        key={m.monthKey}
                        colSpan={m.weeks.length}
                        style={{
                          ...weekCellStyle,
                          backgroundColor: '#1e293b',
                          color: '#ffffff',
                          fontWeight: 700,
                          padding: '3px 1px',
                          fontSize: compactFont,
                        }}
                      >
                        {m.shortMonth.toUpperCase()}
                      </th>
                    ))}
                    <th
                      rowSpan={2}
                      style={{
                        ...weekCellStyle,
                        width: '30px',
                        backgroundColor: '#0f172a',
                        color: '#ffffff',
                        fontWeight: 700,
                      }}
                    >
                      Jml
                    </th>
                  </tr>
                  <tr style={{ backgroundColor: '#334155', color: '#f8fafc' }}>
                    {semGrid.weeks.map((w) => (
                      <th
                        key={w.id}
                        style={{
                          ...weekCellStyle,
                          backgroundColor: !w.isEffective ? '#881337' : '#334155',
                          color: '#ffffff',
                          fontWeight: 700,
                          fontSize: `${Math.max(6.2, settings.fontSizePx - 2.6)}px`,
                        }}
                      >
                        M{w.weekIndexInMonth}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {semItems.map((item, idx) => {
                    const rowSum = dist.rowTotals[item.id] || 0;
                    const rowMismatch = rowSum !== (item.jp || 0);
                    return (
                      <tr key={item.id}>
                        <td style={{ ...weekCellStyle, color: '#334155', verticalAlign: 'middle' }}>
                          {idx + 1}
                        </td>
                        <td
                          style={{
                            ...weekCellStyle,
                            textAlign: 'left',
                            padding: '3px 5px',
                            verticalAlign: 'top',
                            fontSize: `${Math.max(7.2, settings.fontSizePx - 1.8)}px`,
                            lineHeight: 1.25,
                            wordBreak: 'break-word',
                          }}
                        >
                          <div style={{ fontWeight: 700, color: '#312e81', marginBottom: '1px' }}>
                            {item.code || `ATP ${idx + 1}`}
                          </div>
                          <div style={{ color: '#0f172a' }}>
                            {item.atpDescription || item.materialScope || '-'}
                          </div>
                        </td>
                        <td
                          style={{
                            ...weekCellStyle,
                            fontWeight: 700,
                            backgroundColor: '#f8fafc',
                            color: '#0f172a',
                            verticalAlign: 'middle',
                          }}
                        >
                          {item.jp}
                        </td>
                        {semGrid.weeks.map((w) => {
                          if (!w.isEffective) {
                            const code = (w.agendaCode || 'LBR') as Exclude<PromesAgendaCode, ''>;
                            const clr = printCodeColors[code] || { bg: '#ffe4e6', text: '#9f1239' };
                            return (
                              <td
                                key={w.id}
                                style={{
                                  ...weekCellStyle,
                                  backgroundColor: clr.bg,
                                  color: clr.text,
                                  fontWeight: 700,
                                  fontSize: `${Math.max(5.5, settings.fontSizePx - 3.2)}px`,
                                  verticalAlign: 'middle',
                                }}
                              >
                                {code}
                              </td>
                            );
                          }
                          const cellVal = dist.matrix[item.id]?.[w.id] || 0;
                          return (
                            <td
                              key={w.id}
                              style={{
                                ...weekCellStyle,
                                fontWeight: cellVal > 0 ? 700 : 400,
                                color: cellVal > 0 ? '#1e3a8a' : '#94a3b8',
                                backgroundColor: cellVal > 0 ? '#eef2ff' : '#ffffff',
                                verticalAlign: 'middle',
                              }}
                            >
                              {cellVal > 0 ? cellVal : ''}
                            </td>
                          );
                        })}
                        <td
                          style={{
                            ...weekCellStyle,
                            fontWeight: 700,
                            verticalAlign: 'middle',
                            backgroundColor: rowMismatch ? '#fef2f2' : '#ecfdf5',
                            color: rowMismatch ? '#b91c1c' : '#047857',
                          }}
                        >
                          {rowSum}
                        </td>
                      </tr>
                    );
                  })}
                  <tr style={{ backgroundColor: '#e0e7ff', fontWeight: 700 }}>
                    <td
                      colSpan={2}
                      style={{
                        ...weekCellStyle,
                        textAlign: 'right',
                        padding: '3px 6px',
                        backgroundColor: '#e0e7ff',
                        color: '#0f172a',
                        fontWeight: 800,
                      }}
                    >
                      TOTAL JP PER MINGGU
                    </td>
                    <td
                      style={{
                        ...weekCellStyle,
                        backgroundColor: '#e0e7ff',
                        color: '#0f172a',
                        fontWeight: 800,
                      }}
                    >
                      {dist.totalProtaJp}
                    </td>
                    {semGrid.weeks.map((w) => {
                      if (!w.isEffective) {
                        const code = (w.agendaCode || 'LBR') as Exclude<PromesAgendaCode, ''>;
                        const clr = printCodeColors[code] || { bg: '#ffe4e6', text: '#9f1239' };
                        return (
                          <td
                            key={w.id}
                            style={{
                              ...weekCellStyle,
                              backgroundColor: clr.bg,
                              color: clr.text,
                              fontWeight: 700,
                              fontSize: `${Math.max(5.5, settings.fontSizePx - 3.2)}px`,
                            }}
                          >
                            {code}
                          </td>
                        );
                      }
                      const wt = dist.weekTotals[w.id] || 0;
                      const over = semGrid.jpPerWeek > 0 && wt > semGrid.jpPerWeek;
                      return (
                        <td
                          key={w.id}
                          style={{
                            ...weekCellStyle,
                            backgroundColor: over ? '#fecdd3' : '#e0e7ff',
                            color: over ? '#881337' : '#1e3a8a',
                            fontWeight: 800,
                          }}
                        >
                          {wt}
                        </td>
                      );
                    })}
                    <td
                      style={{
                        ...weekCellStyle,
                        fontWeight: 800,
                        backgroundColor:
                          dist.totalPromesJp === dist.totalProtaJp &&
                          (semGrid.effectiveJpQuota === 0 || dist.totalPromesJp === semGrid.effectiveJpQuota)
                            ? '#d1fae5'
                            : '#fee2e2',
                        color:
                          dist.totalPromesJp === dist.totalProtaJp &&
                          (semGrid.effectiveJpQuota === 0 || dist.totalPromesJp === semGrid.effectiveJpQuota)
                            ? '#065f46'
                            : '#991b1b',
                      }}
                    >
                      {dist.totalPromesJp}
                    </td>
                  </tr>
                </tbody>
              </table>

              {usedCodes.size > 0 && (
                <div
                  style={{
                    marginTop: '6px',
                    padding: '4px 6px',
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#f8fafc',
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: '4px 10px',
                    fontSize: `${Math.max(7, settings.fontSizePx - 2)}px`,
                    color: '#0f172a',
                    breakInside: 'avoid',
                    pageBreakInside: 'avoid',
                  }}
                >
                  <strong style={{ textTransform: 'uppercase' }}>Keterangan Kode:</strong>
                  {Array.from(usedCodes).map((code) => {
                    const meta = AGENDA_CODE_META[code];
                    const clr = printCodeColors[code];
                    return (
                      <span key={code} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                        <span
                          style={{
                            display: 'inline-block',
                            padding: '0 4px',
                            fontWeight: 700,
                            backgroundColor: clr.bg,
                            color: clr.text,
                            border: '0.5px solid #94a3b8',
                            WebkitPrintColorAdjust: 'exact',
                            printColorAdjust: 'exact',
                          }}
                        >
                          {code}
                        </span>
                        <span>{meta.label}</span>
                      </span>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      );
    };

    const semLabelHeader =
      protaSemesterFilter === '1 Tahun' ? '1 Tahun (Ganjil & Genap)' : `Semester ${protaSemesterFilter}`;

    const showProta = protaPrintInclude !== 'prosem';
    const showProsem = protaPrintInclude !== 'prota';

    return (
      <div>
        <table
          style={{
            width: '100%',
            borderCollapse: 'collapse',
            border: 'none',
            marginBottom: '10px',
          }}
        >
          <tbody>
            <tr>
              <td style={{ ...metaLabelStyle, width: '18%' }}><strong>Satuan Pendidikan</strong></td>
              <td style={{ ...metaLabelStyle, width: '32%' }}>: {user.schoolName || '-'}</td>
              <td style={{ ...metaLabelStyle, width: '18%' }}><strong>Tahun Pelajaran</strong></td>
              <td style={{ ...metaLabelStyle, width: '32%' }}>: {matrix.academicYear} ({semLabelHeader})</td>
            </tr>
            <tr>
              <td style={metaLabelStyle}><strong>Mata Pelajaran</strong></td>
              <td style={metaLabelStyle}>: {matrix.subject}</td>
              <td style={metaLabelStyle}><strong>Fase / Kelas</strong></td>
              <td style={metaLabelStyle}>: Fase {matrix.phase}{matrix.className ? ` / ${matrix.className}` : ''}</td>
            </tr>
            <tr>
              <td style={metaLabelStyle}><strong>Guru Penyusun</strong></td>
              <td style={metaLabelStyle}>: {user.fullName}</td>
              <td style={metaLabelStyle}><strong>Tanggal</strong></td>
              <td style={metaLabelStyle}>: {formatDateIndo(matrix.updatedAt)}</td>
            </tr>
            <tr>
              <td style={metaLabelStyle}><strong>Alokasi JP / Minggu</strong></td>
              <td style={metaLabelStyle}>: {jpPerWeek} JP</td>
              <td style={metaLabelStyle}><strong>Minggu &amp; JP Efektif</strong></td>
              <td style={metaLabelStyle}>: {totalEffectiveWeeks} Minggu / {matrix.targetTotalJp} JP</td>
            </tr>
          </tbody>
        </table>

        {showProta && (
          <table className="cetak-paper-table" style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0 }}>
            <thead>
              <tr>
                <th style={{ ...matrixThStyle, width: '10%' }}>ELEMEN</th>
                <th style={{ ...matrixThStyle, width: '16%' }}>CP</th>
                <th style={{ ...matrixThStyle, width: '12%' }}>
                  MATERI ESENSIAL
                  <br />
                  YANG DAPAT
                  <br />
                  DIGUNAKAN PADA
                  <br />
                  SETIAP CP
                </th>
                <th style={{ ...matrixThStyle, width: '18%' }}>TP</th>
                <th style={{ ...matrixThStyle, width: '25%' }}>ATP</th>
                <th style={{ ...matrixThStyle, width: '10%' }}>
                  ALOKASI
                  <br />
                  WAKTU
                  <br />
                  (JP)
                </th>
                <th style={{ ...matrixThStyle, width: '9%' }}>SEMESTER</th>
              </tr>
            </thead>
            <tbody>
              {matrix.rows.map((row) => (
                <tr key={row.key}>
                  <td style={{ ...tdStyle, fontWeight: 700 }}>{row.element || '-'}</td>
                  <td style={{ ...tdStyle, whiteSpace: 'pre-line', lineHeight: 1.36 }}>
                    {row.cpText || '-'}
                  </td>
                  <td style={{ ...tdStyle, lineHeight: 1.36, fontWeight: 600 }}>
                    {row.materialNames.length > 0 ? (
                      row.materialNames.map((n, i) => (
                        <div key={i} style={{ marginBottom: i < row.materialNames.length - 1 ? '3px' : 0 }}>
                          {n}
                        </div>
                      ))
                    ) : (
                      <span style={{ color: '#64748b' }}>-</span>
                    )}
                  </td>
                  <td style={{ ...tdStyle, lineHeight: 1.36 }}>
                    {row.tpTexts.length > 0 ? (
                      <ul style={{ margin: 0, paddingLeft: '15px', listStyleType: 'disc' }}>
                        {row.tpTexts.map((txt, i) => (
                          <li key={i} style={{ marginBottom: '3px' }}>
                            {txt}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <span style={{ color: '#64748b' }}>-</span>
                    )}
                  </td>
                  <td style={{ ...tdStyle, lineHeight: 1.36 }}>
                    {row.atpSteps.length > 0 ? (
                      <ol style={{ margin: 0, paddingLeft: '16px', listStyleType: 'decimal' }}>
                        {row.atpSteps.map((st) => (
                          <li key={st.key} style={{ marginBottom: '4px' }}>
                            {st.text}
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <span style={{ color: '#64748b' }}>-</span>
                    )}
                  </td>
                  <td style={{ ...tdStyle, lineHeight: 1.36, textAlign: 'center', verticalAlign: 'top' }}>
                    {row.atpSteps.length > 0 ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                        {row.atpSteps.map((st) => (
                          <div key={st.key} style={{ whiteSpace: 'nowrap' }}>
                            {st.mergeGroupId && st.isMergePrimary === false ? (
                              <span style={{ color: '#64748b', fontSize: '9.5px' }}>
                                {st.number}. <em>ikut {st.mergedNumbers?.[0]}</em>
                              </span>
                            ) : st.mergeGroupId && (st.mergedCount || 0) > 1 ? (
                              <span>
                                <strong>{st.mergedLabel || st.number}:</strong> <strong>{st.jp} JP</strong>{' '}
                                <span style={{ fontSize: '9px', color: '#475569' }}>(Gabung)</span>
                              </span>
                            ) : (
                              <span>
                                {st.number}. <strong>{st.jp} JP</strong>
                              </span>
                            )}
                          </div>
                        ))}
                        <div
                          style={{
                            marginTop: '4px',
                            paddingTop: '3px',
                            borderTop: '1px solid #94a3b8',
                            fontWeight: 700,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          Subtotal: {row.rowTotalJp} JP
                        </div>
                      </div>
                    ) : (
                      <span style={{ color: '#64748b' }}>-</span>
                    )}
                  </td>
                  <td style={{ ...tdStyle, lineHeight: 1.36, textAlign: 'center', verticalAlign: 'top' }}>
                    {row.atpSteps.length > 0 ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                        {row.atpSteps.map((st) => (
                          <div key={st.key} style={{ whiteSpace: 'nowrap' }}>
                            {st.mergeGroupId && st.isMergePrimary === false ? (
                              <span style={{ color: '#64748b', fontSize: '9.5px' }}>
                                {st.number}. <em>ikut {st.mergedNumbers?.[0]}</em>
                              </span>
                            ) : st.mergeGroupId && (st.mergedCount || 0) > 1 ? (
                              <span>
                                {st.mergedLabel || st.number}: {st.semester}
                              </span>
                            ) : (
                              <span>
                                {st.number}. {st.semester}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <span style={{ color: '#64748b' }}>-</span>
                    )}
                  </td>
                </tr>
              ))}
              <tr style={{ backgroundColor: '#e2e8f0' }}>
                <td
                  colSpan={5}
                  style={{
                    ...tdStyle,
                    fontWeight: 800,
                    textAlign: 'right',
                    backgroundColor: '#e2e8f0',
                  }}
                >
                  TOTAL ALOKASI WAKTU (JP) — {matrix.totalAtpCount} poin ATP{' '}
                  {matrix.isExactMatch
                    ? '(Cocok 100% dengan Total JP Efektif)'
                    : `(Target RPE: ${matrix.targetTotalJp} JP)`}
                </td>
                <td
                  style={{
                    ...tdStyle,
                    fontWeight: 800,
                    textAlign: 'center',
                    backgroundColor: '#e2e8f0',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {matrix.grandTotalJp} JP
                </td>
                <td
                  style={{
                    ...tdStyle,
                    fontWeight: 700,
                    textAlign: 'center',
                    backgroundColor: '#e2e8f0',
                    fontSize: `${Math.max(8, settings.fontSizePx - 1.5)}px`,
                  }}
                >
                  Gj: {matrix.ganjilTotalJp} / Gn: {matrix.genapTotalJp}
                </td>
              </tr>
            </tbody>
          </table>
        )}

        {showProsem && (
          protaSemesterFilter === '1 Tahun' ? (
            <>
              {renderProsemSection('Ganjil', showProta)}
              {renderProsemSection('Genap', true)}
            </>
          ) : (
            renderProsemSection(protaSemesterFilter, showProta)
          )
        )}
      </div>
    );
  };

  const renderRppContent = (): ReactNode => {
    if (!targetRpp) return <p style={{ fontSize: '11px', color: '#64748b' }}>Belum ada dokumen RPP/RPM aktif untuk Semester {currentSemester}.</p>;
    const rpm = targetRpp.rpmData || {};
    const design = rpm.learningDesign;
    const exp = rpm.learningExperience;
    const assess = rpm.assessmentModule;
    const lkpd = rpm.lkpd;
    const rubric = rpm.rubric;
    const includeLkpd = rppPackage === 'rpp_lkpd' || rppPackage === 'full_package';
    const includeAssess = rppPackage === 'rpp_assessment' || rppPackage === 'full_package';

    const selectedTps = (targetRpp.tpIds || [])
      .map((id) => tps.find((t) => t.id === id))
      .filter((t): t is LearningObjective => Boolean(t));

    const modelLabel =
      design?.selectedModel === 'Lainnya'
        ? design.customModelName || 'Model Kustom'
        : design?.selectedModel
          ? getLearningModelSpec(design.selectedModel).label
          : targetRpp.learningModel || '-';

    const sectionTitleStyle = (bg: string, borderColor: string) => ({
      margin: '10px 0 4px',
      fontSize: `${Math.max(10, settings.fontSizePx + 0.5)}px`,
      fontWeight: 700,
      backgroundColor: bg,
      borderLeft: `4px solid ${borderColor}`,
      padding: '4px 8px',
      color: '#0f172a',
    });

    const idCellStyle = {
      border: 'none',
      padding: '2px 3px',
      fontSize: densityStyle.fontSize,
      color: '#0f172a',
      verticalAlign: 'top' as const,
    };

    const renderPhaseTable = (
      phase?: NonNullable<typeof exp>['memahami'],
      keyPrefix = 'p',
    ) => {
      if (!phase || !phase.steps?.length) {
        return (
          <p style={{ fontSize: densityStyle.fontSize, color: '#64748b', margin: '2px 0 6px' }}>
            Belum diisi.
          </p>
        );
      }
      return (
        <div key={keyPrefix} style={{ marginBottom: '6px' }}>
          <div
            style={{
              margin: '6px 0 3px',
              fontSize: densityStyle.fontSize,
              fontWeight: 700,
              color: '#0f172a',
            }}
          >
            {phase.title}{' '}
            <span style={{ fontWeight: 400, color: '#475569' }}>({phase.principleFocus})</span>
          </div>
          <table className="cetak-paper-table" style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0 }}>
            <thead>
              <tr>
                <th style={{ ...thStyle, width: '30px', textAlign: 'center' }}>No</th>
                <th style={{ ...thStyle, width: '145px', textAlign: 'left' }}>Tahap / Sintaks</th>
                <th style={{ ...thStyle, textAlign: 'left' }}>Aktivitas Pembelajaran (Guru &amp; Peserta Didik)</th>
                <th style={{ ...thStyle, width: '130px', textAlign: 'left' }}>Media &amp; Tautan TP</th>
                <th style={{ ...thStyle, width: '58px', textAlign: 'center' }}>Waktu</th>
              </tr>
            </thead>
            <tbody>
              {phase.steps.map((s, idx) => (
                <tr key={`${keyPrefix}-${idx}`}>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>{idx + 1}</td>
                  <td style={tdStyle}>
                    <strong>{s.syntaxLabel}</strong>
                    {s.principleTag && (
                      <div style={{ fontSize: `${Math.max(7, settings.fontSizePx - 1.5)}px`, color: '#0f766e', marginTop: '2px' }}>
                        {s.principleTag}
                      </div>
                    )}
                  </td>
                  <td style={{ ...tdStyle, whiteSpace: 'pre-line' }}>
                    <div>
                      <strong>Guru:</strong> {s.teacherActivity || '-'}
                    </div>
                    <div style={{ marginTop: '2px' }}>
                      <strong>Siswa:</strong> {s.studentActivity || '-'}
                    </div>
                  </td>
                  <td style={tdStyle}>
                    <div>{s.mediaResource || '-'}</div>
                    <div style={{ fontSize: `${Math.max(7, settings.fontSizePx - 1.5)}px`, color: '#475569', marginTop: '2px' }}>
                      TP: {s.tpLink || '-'}
                    </div>
                  </td>
                  <td style={{ ...tdStyle, textAlign: 'center', fontWeight: 700, whiteSpace: 'nowrap' }}>
                    {s.durationMinutes} mnt
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    };

    const renderRubricTable = (title: string, criteria: RpmRubricCriterion[], keyPrefix: string) => (
      <div key={keyPrefix} style={{ marginTop: '8px' }}>
        <div style={{ fontSize: densityStyle.fontSize, fontWeight: 700, marginBottom: '3px', color: '#0f172a' }}>
          {title}
        </div>
        <table className="cetak-paper-table" style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0 }}>
          <thead>
            <tr>
              <th style={{ ...thStyle, width: '112px', textAlign: 'left' }}>Aspek &amp; Bobot</th>
              <th style={{ ...thStyle, width: '112px', textAlign: 'left' }}>Indikator</th>
              <th style={{ ...thStyle, textAlign: 'left' }}>1 (Kurang)</th>
              <th style={{ ...thStyle, textAlign: 'left' }}>2 (Cukup)</th>
              <th style={{ ...thStyle, textAlign: 'left' }}>3 (Baik)</th>
              <th style={{ ...thStyle, textAlign: 'left' }}>4 (Sangat Baik)</th>
            </tr>
          </thead>
          <tbody>
            {criteria.map((c, idx) => (
              <tr key={`${keyPrefix}-${idx}`}>
                <td style={tdStyle}>
                  <strong>{c.aspect}</strong>
                  <div style={{ color: '#475569', marginTop: '1px' }}>
                    ({c.weightPercent}% · {c.tpLink})
                  </div>
                </td>
                <td style={tdStyle}>{c.indicator}</td>
                <td style={tdStyle}>{c.level1}</td>
                <td style={tdStyle}>{c.level2}</td>
                <td style={tdStyle}>{c.level3}</td>
                <td style={tdStyle}>{c.level4}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );

    const hasStructuredRpm = Boolean(
      design || exp || assess || lkpd || rubric || rpm.stimulus?.content,
    );

    const lkpdList =
      includeLkpd && lkpd
        ? lkpd.meetingLkpds && lkpd.meetingLkpds.length >= 2
          ? lkpd.meetingLkpds
          : [lkpd]
        : [];

    const classDisplay = targetRpp.className
      ? `Kelas ${targetRpp.className.replace(/^kelas\s+/i, '')}`
      : '-';
    const alokasiDisplay = `${targetRpp.timeAllocation || `${targetRpp.jpCount || 2} JP (${targetRpp.totalMinutes || 80} menit)`}${
      /pertemuan/i.test(targetRpp.timeAllocation || '')
        ? ''
        : ` (${targetRpp.meetingCount || 1} pertemuan)`
    }`;

    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
          fontSize: densityStyle.fontSize,
          lineHeight: 1.42,
          color: '#0f172a',
        }}
      >
        {/* A. IDENTITAS DAN INFORMASI UMUM */}
        <div
          className="cetak-paper-section"
          style={{
            backgroundColor: '#f8fafc',
            border: '1px solid #cbd5e1',
            padding: '8px 10px',
          }}
        >
          <div
            style={{
              margin: '0 0 6px',
              fontSize: `${Math.max(10.5, settings.fontSizePx + 1)}px`,
              fontWeight: 700,
              borderBottom: '1px solid #cbd5e1',
              paddingBottom: '4px',
            }}
          >
            A. IDENTITAS DAN INFORMASI UMUM
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse', border: 'none' }}>
            <tbody>
              <tr>
                <td style={{ ...idCellStyle, width: '148px' }}><strong>Satuan Pendidikan</strong></td>
                <td style={{ ...idCellStyle, width: '8px' }}>:</td>
                <td style={idCellStyle}>{rpm.schoolName || user.schoolName || '-'}</td>
                <td style={{ ...idCellStyle, width: '112px' }}><strong>Tahun Pelajaran</strong></td>
                <td style={{ ...idCellStyle, width: '8px' }}>:</td>
                <td style={idCellStyle}>{targetRpp.academicYear}</td>
              </tr>
              <tr>
                <td style={idCellStyle}><strong>Nama Guru / NIP</strong></td>
                <td style={idCellStyle}>:</td>
                <td style={idCellStyle}>
                  {rpm.teacherName || user.fullName || '-'}
                  {rpm.teacherNip ? ` / NIP ${rpm.teacherNip}` : user.nip ? ` / NIP ${user.nip}` : ''}
                </td>
                <td style={idCellStyle}><strong>Semester</strong></td>
                <td style={idCellStyle}>:</td>
                <td style={idCellStyle}>{targetRpp.semester}</td>
              </tr>
              <tr>
                <td style={idCellStyle}><strong>Mata Pelajaran</strong></td>
                <td style={idCellStyle}>:</td>
                <td style={idCellStyle}>{targetRpp.subject}</td>
                <td style={idCellStyle}><strong>Fase / Kelas</strong></td>
                <td style={idCellStyle}>:</td>
                <td style={idCellStyle}>Fase {targetRpp.phase} / {classDisplay}</td>
              </tr>
              <tr>
                <td style={idCellStyle}><strong>Elemen</strong></td>
                <td style={idCellStyle}>:</td>
                <td style={idCellStyle}>{targetRpp.element || '-'}</td>
                <td style={idCellStyle}><strong>Alokasi Waktu</strong></td>
                <td style={idCellStyle}>:</td>
                <td style={idCellStyle}>{alokasiDisplay}</td>
              </tr>
              <tr>
                <td style={idCellStyle}><strong>Materi Pembelajaran</strong></td>
                <td style={idCellStyle}>:</td>
                <td colSpan={4} style={idCellStyle}>
                  {(targetRpp.materialNames || []).filter(Boolean).join(', ') ||
                    targetRpp.unitName ||
                    targetRpp.title}
                </td>
              </tr>
              <tr>
                <td style={idCellStyle}><strong>Dimensi Profil Lulusan</strong></td>
                <td style={idCellStyle}>:</td>
                <td colSpan={4} style={idCellStyle}>
                  {(targetRpp.graduateDimensions || []).filter(Boolean).join(', ') ||
                    targetRpp.p5Profile ||
                    '-'}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* B. CAPAIAN, TUJUAN, DAN ALUR PEMBELAJARAN */}
        <div>
          <div style={sectionTitleStyle('#ecfdf5', '#059669')}>
            B. CAPAIAN, TUJUAN, DAN ALUR PEMBELAJARAN
          </div>
          {design?.cpTextSnapshot && (
            <div style={{ margin: '4px 0 6px', whiteSpace: 'pre-line' }}>
              <strong>Capaian Pembelajaran (CP):</strong> {design.cpTextSnapshot}
            </div>
          )}
          <div style={{ margin: '4px 0 2px' }}>
            <strong>Tujuan Pembelajaran (TP):</strong>
          </div>
          <ul style={{ margin: '0 0 6px 18px', padding: 0, listStyleType: 'disc' }}>
            {selectedTps.length > 0 ? (
              selectedTps.map((tp) => (
                <li key={tp.id} style={{ marginBottom: '2px' }}>
                  <strong>{tp.code}:</strong> {tp.description}
                </li>
              ))
            ) : (
              <li>Belum ada TP terpilih.</li>
            )}
          </ul>
          {design?.atpSteps && design.atpSteps.length > 0 && (
            <>
              <div style={{ margin: '4px 0 2px' }}>
                <strong>Alur Tujuan Pembelajaran (ATP):</strong>
              </div>
              <ol style={{ margin: '0 0 6px 18px', padding: 0, listStyleType: 'decimal' }}>
                {design.atpSteps.map((a, idx) => (
                  <li key={idx} style={{ marginBottom: '2px' }}>
                    {a.label}
                  </li>
                ))}
              </ol>
            </>
          )}
          <StimulusPreviewCard stimulus={rpm.stimulus} printable />
        </div>

        {/* C. DESAIN PEMBELAJARAN */}
        <div>
          <div style={sectionTitleStyle('#ecfdf5', '#059669')}>C. DESAIN PEMBELAJARAN</div>
          <table className="cetak-paper-table" style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0 }}>
            <tbody>
              <tr>
                <td style={{ ...tdStyle, width: '170px', fontWeight: 700, backgroundColor: '#f8fafc' }}>
                  Model Pembelajaran
                </td>
                <td style={tdStyle}>
                  <div>{modelLabel}</div>
                  {design?.modelRationale && (
                    <div style={{ color: '#475569', marginTop: '2px' }}>{design.modelRationale}</div>
                  )}
                </td>
              </tr>
              <tr>
                <td style={{ ...tdStyle, fontWeight: 700, backgroundColor: '#f8fafc' }}>
                  Strategi &amp; Metode
                </td>
                <td style={tdStyle}>
                  <div>{design?.pedagogicalStrategy || '-'}</div>
                  <div>{design?.methodDetail || targetRpp.method || '-'}</div>
                </td>
              </tr>
              <tr>
                <td style={{ ...tdStyle, fontWeight: 700, backgroundColor: '#f8fafc' }}>
                  Kemitraan Pembelajaran
                </td>
                <td style={{ ...tdStyle, whiteSpace: 'pre-line' }}>{design?.partnership || '-'}</td>
              </tr>
              <tr>
                <td style={{ ...tdStyle, fontWeight: 700, backgroundColor: '#f8fafc' }}>
                  Lingkungan Pembelajaran
                </td>
                <td style={{ ...tdStyle, whiteSpace: 'pre-line' }}>
                  {design?.learningEnvironment || '-'}
                </td>
              </tr>
              <tr>
                <td style={{ ...tdStyle, fontWeight: 700, backgroundColor: '#f8fafc' }}>
                  Pemanfaatan Digital
                </td>
                <td style={{ ...tdStyle, whiteSpace: 'pre-line' }}>
                  {design?.digitalUtilization || 'Opsional sesuai ketersediaan fasilitas.'}
                </td>
              </tr>
              <tr>
                <td style={{ ...tdStyle, fontWeight: 700, backgroundColor: '#f8fafc' }}>
                  Media &amp; Sumber Belajar
                </td>
                <td style={{ ...tdStyle, whiteSpace: 'pre-line' }}>
                  {design?.mediaResources ||
                    [targetRpp.media, targetRpp.sources].filter(Boolean).join('\n') ||
                    '-'}
                </td>
              </tr>
              <tr>
                <td style={{ ...tdStyle, fontWeight: 700, backgroundColor: '#f8fafc' }}>
                  Pengetahuan Awal
                </td>
                <td style={{ ...tdStyle, whiteSpace: 'pre-line' }}>
                  {design?.initialKnowledge || targetRpp.initialKnowledge || '-'}
                </td>
              </tr>
              <tr>
                <td style={{ ...tdStyle, fontWeight: 700, backgroundColor: '#f8fafc' }}>
                  Pertanyaan Pemantik
                </td>
                <td style={{ ...tdStyle, whiteSpace: 'pre-line' }}>
                  {design?.essentialQuestions || targetRpp.essentialQuestions || '-'}
                </td>
              </tr>
              <tr>
                <td style={{ ...tdStyle, fontWeight: 700, backgroundColor: '#f8fafc' }}>
                  Diferensiasi
                </td>
                <td style={{ ...tdStyle, whiteSpace: 'pre-line' }}>
                  {design?.differentiation || targetRpp.differentiation || '-'}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* D. PENGALAMAN BELAJAR (PEMBELAJARAN MENDALAM) */}
        <div>
          <div style={sectionTitleStyle('#ecfdf5', '#059669')}>
            D. PENGALAMAN BELAJAR (PEMBELAJARAN MENDALAM)
          </div>
          {exp?.meetingExperiences && exp.meetingExperiences.length >= 2 ? (
            exp.meetingExperiences.map((m) => {
              const mTotal =
                (m.memahami?.steps || []).reduce((a, b) => a + (Number(b.durationMinutes) || 0), 0) +
                (m.mengaplikasi?.steps || []).reduce((a, b) => a + (Number(b.durationMinutes) || 0), 0) +
                (m.merefleksi?.steps || []).reduce((a, b) => a + (Number(b.durationMinutes) || 0), 0);
              return (
                <div
                  key={`meet-${m.meetingNumber}`}
                  style={{
                    margin: '8px 0 10px',
                    border: '1px solid #c7d2fe',
                    borderLeft: '4px solid #4f46e5',
                    padding: '7px 9px',
                    backgroundColor: '#ffffff',
                  }}
                >
                  <div
                    style={{
                      margin: '0 0 4px',
                      fontSize: `${Math.max(10, settings.fontSizePx + 0.5)}px`,
                      fontWeight: 700,
                      color: '#312e81',
                    }}
                  >
                    PERTEMUAN {m.meetingNumber}: {m.title || `Pertemuan ${m.meetingNumber}`}{' '}
                    <span style={{ fontWeight: 400, color: '#475569' }}>
                      ({mTotal} menit{m.focusTp ? ` · Fokus ${m.focusTp}` : ''})
                    </span>
                  </div>
                  {renderPhaseTable(m.memahami, `m${m.meetingNumber}-mem`)}
                  {renderPhaseTable(m.mengaplikasi, `m${m.meetingNumber}-apl`)}
                  {renderPhaseTable(m.merefleksi, `m${m.meetingNumber}-ref`)}
                </div>
              );
            })
          ) : exp?.memahami || exp?.mengaplikasi || exp?.merefleksi ? (
            <>
              {renderPhaseTable(exp?.memahami, 'single-mem')}
              {renderPhaseTable(exp?.mengaplikasi, 'single-apl')}
              {renderPhaseTable(exp?.merefleksi, 'single-ref')}
            </>
          ) : (
            <table className="cetak-paper-table" style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0 }}>
              <tbody>
                <tr>
                  <td style={{ ...tdStyle, width: '140px', fontWeight: 700, backgroundColor: '#f8fafc' }}>Pendahuluan</td>
                  <td style={{ ...tdStyle, whiteSpace: 'pre-line' }}>{targetRpp.openingActivity || '-'}</td>
                </tr>
                <tr>
                  <td style={{ ...tdStyle, fontWeight: 700, backgroundColor: '#f8fafc' }}>Kegiatan Inti</td>
                  <td style={{ ...tdStyle, whiteSpace: 'pre-line' }}>{targetRpp.coreActivity || '-'}</td>
                </tr>
                <tr>
                  <td style={{ ...tdStyle, fontWeight: 700, backgroundColor: '#f8fafc' }}>Penutup</td>
                  <td style={{ ...tdStyle, whiteSpace: 'pre-line' }}>{targetRpp.closingActivity || '-'}</td>
                </tr>
              </tbody>
            </table>
          )}

          {(exp?.teacherReflection ||
            exp?.remedialEnrichment ||
            targetRpp.reflection ||
            targetRpp.remedialEnrichment) && (
            <table
              className="cetak-paper-table"
              style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0, marginTop: '6px' }}
            >
              <tbody>
                <tr>
                  <td style={{ ...tdStyle, width: '170px', fontWeight: 700, backgroundColor: '#f8fafc' }}>
                    Refleksi Guru
                  </td>
                  <td style={{ ...tdStyle, whiteSpace: 'pre-line' }}>
                    {exp?.teacherReflection || targetRpp.reflection || '-'}
                  </td>
                </tr>
                <tr>
                  <td style={{ ...tdStyle, fontWeight: 700, backgroundColor: '#f8fafc' }}>
                    Remedial &amp; Pengayaan
                  </td>
                  <td style={{ ...tdStyle, whiteSpace: 'pre-line' }}>
                    {exp?.remedialEnrichment || targetRpp.remedialEnrichment || '-'}
                  </td>
                </tr>
              </tbody>
            </table>
          )}
        </div>

        {/* Fallback legacy assessment for non-modular RPPs */}
        {!hasStructuredRpm && includeAssess && targetRpp.assessment && (
          <div>
            <div style={sectionTitleStyle('#eff6ff', '#2563eb')}>
              LAMPIRAN ASESMEN PEMBELAJARAN
            </div>
            <div style={{ whiteSpace: 'pre-line', padding: '4px 0' }}>{targetRpp.assessment}</div>
          </div>
        )}

        {/* LAMPIRAN ASESMEN PEMBELAJARAN (Modular) */}
        {includeAssess && assess && (
          <div>
            <div style={sectionTitleStyle('#eff6ff', '#2563eb')}>
              LAMPIRAN ASESMEN PEMBELAJARAN (SELARAS TP &amp; ATP)
            </div>

            {Array.isArray(assess.atpAnalyses) && assess.atpAnalyses.length > 0 && (
              <div style={{ marginBottom: '8px' }}>
                <div style={{ fontWeight: 700, margin: '6px 0 2px' }}>
                  Pemetaan Kata Kunci ATP Terpilih
                </div>
                <table className="cetak-paper-table" style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0 }}>
                  <thead>
                    <tr>
                      <th style={{ ...thStyle, textAlign: 'left', backgroundColor: '#eef2ff' }}>ATP</th>
                      <th style={{ ...thStyle, textAlign: 'left', backgroundColor: '#eef2ff' }}>Kata Kunci Inti</th>
                      <th style={{ ...thStyle, textAlign: 'left', backgroundColor: '#eef2ff' }}>Fokus Asesmen</th>
                      <th style={{ ...thStyle, textAlign: 'left', backgroundColor: '#eef2ff' }}>Instrumen</th>
                    </tr>
                  </thead>
                  <tbody>
                    {assess.atpAnalyses.map((a, idx) => (
                      <tr key={`atp-print-${idx}`}>
                        <td style={tdStyle}>
                          <strong>ATP {a.atpNumber}</strong>
                          {a.linkedTpCodes?.length ? ` [${a.linkedTpCodes.join(', ')}]` : ''}
                          <div style={{ marginTop: '2px' }}>{a.atpLabel}</div>
                        </td>
                        <td style={tdStyle}>{(a.keywords || []).join(', ') || '-'}</td>
                        <td style={tdStyle}>{a.alignedAssessmentFocus || '-'}</td>
                        <td style={tdStyle}>{a.recommendedInstrument || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div style={{ fontWeight: 700, margin: '6px 0 2px' }}>1. Asesmen Awal / Diagnostik</div>
            {assess.diagnostic?.summary && (
              <div style={{ margin: '0 0 4px' }}>{assess.diagnostic.summary}</div>
            )}
            <table className="cetak-paper-table" style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0 }}>
              <thead>
                <tr>
                  <th style={{ ...thStyle, width: '30px', textAlign: 'center' }}>No</th>
                  <th style={{ ...thStyle, textAlign: 'left' }}>Pertanyaan Lisan</th>
                  <th style={{ ...thStyle, textAlign: 'left' }}>Tujuan</th>
                  <th style={{ ...thStyle, textAlign: 'left' }}>Aspek Diamati</th>
                  <th style={{ ...thStyle, textAlign: 'left' }}>Interpretasi</th>
                </tr>
              </thead>
              <tbody>
                {(assess.diagnostic?.questions || []).length > 0 ? (
                  (assess.diagnostic?.questions || []).map((q, i) => (
                    <tr key={`diag-${i}`}>
                      <td style={{ ...tdStyle, textAlign: 'center' }}>{i + 1}</td>
                      <td style={tdStyle}>
                        <div>{q.question}</div>
                        {q.atpKeywordFocus && (
                          <div style={{ fontSize: '9px', color: '#92400e', marginTop: '2px' }}>
                            <strong>Kata Kunci:</strong> {q.atpKeywordFocus}
                          </div>
                        )}
                      </td>
                      <td style={tdStyle}>{q.purpose}</td>
                      <td style={tdStyle}>{q.observedAspect}</td>
                      <td style={tdStyle}>{q.interpretation}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5} style={{ ...tdStyle, textAlign: 'center', color: '#64748b' }}>
                      Belum ada pertanyaan diagnostik.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>

            <div style={{ fontWeight: 700, margin: '8px 0 2px' }}>
              2. Asesmen Formatif (Observasi Proses)
            </div>
            {assess.formative?.summary && (
              <div style={{ margin: '0 0 4px' }}>{assess.formative.summary}</div>
            )}
            <table className="cetak-paper-table" style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0 }}>
              <thead>
                <tr>
                  <th style={{ ...thStyle, textAlign: 'left' }}>Aspek</th>
                  <th style={{ ...thStyle, textAlign: 'left' }}>Indikator</th>
                  <th style={{ ...thStyle, textAlign: 'left' }}>Teknik</th>
                  <th style={{ ...thStyle, textAlign: 'left' }}>Contoh Bukti</th>
                  <th style={{ ...thStyle, textAlign: 'left' }}>Tindak Lanjut</th>
                </tr>
              </thead>
              <tbody>
                {(assess.formative?.observations || []).length > 0 ? (
                  (assess.formative?.observations || []).map((o, i) => (
                    <tr key={`form-${i}`}>
                      <td style={tdStyle}>
                        <div>{o.aspect}</div>
                        {o.atpKeywordFocus && (
                          <div style={{ fontSize: '9px', color: '#3730a3', marginTop: '2px' }}>
                            <strong>ATP:</strong> {o.atpKeywordFocus}
                          </div>
                        )}
                      </td>
                      <td style={tdStyle}>{o.indicator}</td>
                      <td style={tdStyle}>{o.technique}</td>
                      <td style={tdStyle}>{o.evidenceExample}</td>
                      <td style={tdStyle}>{o.followUpAction}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5} style={{ ...tdStyle, textAlign: 'center', color: '#64748b' }}>
                      Belum ada instrumen formatif.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>

            <div style={{ fontWeight: 700, margin: '8px 0 2px' }}>
              3. Asesmen Sumatif ({assess.summative?.alignedType || '-'})
            </div>
            <div style={{ margin: '0 0 3px' }}>
              <strong>{assess.summative?.instrumentTitle || ''}</strong>
              {assess.summative?.rationale ? ` — ${assess.summative.rationale}` : ''}
            </div>
            {assess.summative?.instructions && (
              <div style={{ margin: '0 0 3px' }}>
                <strong>Petunjuk:</strong> {assess.summative.instructions}
              </div>
            )}
            {(assess.summative?.tasks || []).length > 0 && (
              <ul style={{ margin: '0 0 4px 18px', padding: 0, listStyleType: 'disc' }}>
                {(assess.summative?.tasks || []).map((t, i) => (
                  <li key={`sum-${i}`} style={{ marginBottom: '2px' }}>
                    {t}
                  </li>
                ))}
              </ul>
            )}
            <div>
              <strong>Produk/Kinerja yang Diharapkan:</strong>{' '}
              {assess.summative?.expectedProduct || '-'}
            </div>
          </div>
        )}

        {/* LAMPIRAN RUBRIK PENILAIAN (SKALA 1–4) */}
        {includeAssess && rubric && (
          <div>
            <div style={sectionTitleStyle('#fef3c7', '#d97706')}>
              LAMPIRAN RUBRIK PENILAIAN (SKALA 1–4)
            </div>
            {rubric.scoreFormulaNote && (
              <div style={{ margin: '0 0 4px' }}>{rubric.scoreFormulaNote}</div>
            )}
            {renderRubricTable(
              rubric.lkpdRubricTitle || 'Rubrik Penilaian LKPD',
              rubric.lkpdCriteria || [],
              'rubric-lkpd',
            )}
            {rubric.includePresentationRubric &&
              rubric.presentationCriteria &&
              rubric.presentationCriteria.length > 0 &&
              renderRubricTable(
                'Rubrik Presentasi / Unjuk Kerja Lisan',
                rubric.presentationCriteria,
                'rubric-pres',
              )}
          </div>
        )}

        {/* LAMPIRAN LKPD */}
        {includeLkpd && lkpdList.length === 0 && (
          <div
            className="cetak-paper-section"
            style={{
              border: '1px dashed #94a3b8',
              backgroundColor: '#f8fafc',
              padding: '8px 10px',
              color: '#475569',
            }}
          >
            <strong>LAMPIRAN LKPD:</strong> LKPD belum dibuat pada RPP/RPM ini. Silakan buat LKPD di menu Administrasi Guru → RPP/RPM agar tampil otomatis di sini.
          </div>
        )}

        {lkpdList.map((item, idx) => {
          const headerTag = 'LKPD';
          return (
            <div
              key={`lkpd-${idx}`}
              style={{
                border: '1.5px solid #0f172a',
                padding: '10px 12px',
                backgroundColor: '#ffffff',
                marginTop: idx === 0 ? '8px' : '12px',
              }}
            >
              <div className="cetak-paper-section">
                <div
                  style={{
                    margin: '0 0 3px',
                    textAlign: 'center',
                    color: '#4338ca',
                    fontWeight: 700,
                    letterSpacing: '0.03em',
                    fontSize: `${Math.max(8.5, settings.fontSizePx - 0.5)}px`,
                  }}
                >
                  {headerTag}
                </div>
                <div
                  style={{
                    margin: '0 0 2px',
                    fontSize: `${Math.max(11.5, settings.fontSizePx + 2)}px`,
                    fontWeight: 800,
                    textAlign: 'center',
                  }}
                >
                  {item.title}
                </div>
                <div
                  style={{
                    margin: '0 0 7px',
                    textAlign: 'center',
                    color: '#475569',
                  }}
                >
                  {item.subtitle || `${targetRpp.subject} · ${classDisplay}`}
                  {item.approach ? ` · ${item.approach}` : ''}
                  {item.activityFormat ? ` · ${item.activityFormat}` : ''}
                  {item.estimatedMinutes ? ` · ±${item.estimatedMinutes} menit` : ''}
                </div>
                <div
                  style={{
                    border: '1px solid #cbd5e1',
                    padding: '5px 8px',
                    marginBottom: '8px',
                  }}
                >
                  Nama / Kelompok: ........................................ &nbsp;&nbsp; Kelas:{' '}
                  {targetRpp.className || '........'} &nbsp;&nbsp; Tanggal: ...................
                </div>
              </div>

              <div style={{ marginBottom: '5px' }}>
                <strong>Tujuan Pembelajaran:</strong> {item.objective || '-'}
              </div>

              {(item.studentInstructions || []).length > 0 && (
                <div style={{ marginBottom: '5px' }}>
                  <strong>Petunjuk Pengerjaan:</strong>
                  <ol style={{ margin: '2px 0 0 18px', padding: 0, listStyleType: 'decimal' }}>
                    {(item.studentInstructions || []).map((x, i) => (
                      <li key={i} style={{ marginBottom: '1px' }}>{x}</li>
                    ))}
                  </ol>
                </div>
              )}

              {(item.toolsAndMaterials || []).length > 0 && (
                <div style={{ marginBottom: '6px' }}>
                  <strong>Alat &amp; Bahan:</strong> {(item.toolsAndMaterials || []).join(', ')}
                </div>
              )}

              {item.stimulusText && (
                <div
                  className="cetak-paper-section"
                  style={{
                    backgroundColor: '#f8fafc',
                    border: '1px solid #cbd5e1',
                    padding: '7px 9px',
                    margin: '6px 0',
                  }}
                >
                  <strong>Stimulus / Informasi Pendukung:</strong>
                  <div style={{ marginTop: '3px', whiteSpace: 'pre-line' }}>{item.stimulusText}</div>
                </div>
              )}

              {(item.activitySteps || []).length > 0 && (
                <div style={{ marginBottom: '5px' }}>
                  <strong>Langkah Kegiatan:</strong>
                  <ol style={{ margin: '2px 0 0 18px', padding: 0, listStyleType: 'decimal' }}>
                    {(item.activitySteps || []).map((x, i) => (
                      <li key={i} style={{ marginBottom: '1px' }}>{x}</li>
                    ))}
                  </ol>
                </div>
              )}

              {(item.tasks || []).length > 0 && (
                <div style={{ marginBottom: '6px' }}>
                  <strong>Tantangan / Aktivitas:</strong>
                  <ol style={{ margin: '2px 0 0 18px', padding: 0, listStyleType: 'decimal' }}>
                    {(item.tasks || []).map((t, i) => (
                      <li key={i} style={{ marginBottom: '6px' }}>
                        <div>
                          {t.cognitiveLevel && (
                            <span
                              style={{
                                backgroundColor: '#e0e7ff',
                                color: '#312e81',
                                padding: '1px 5px',
                                borderRadius: '3px',
                                fontSize: `${Math.max(7, settings.fontSizePx - 1.5)}px`,
                                fontWeight: 700,
                                marginRight: '4px',
                              }}
                            >
                              {t.cognitiveLevel}
                            </span>
                          )}
                          {t.prompt}
                        </div>
                        {t.responseHint && (
                          <div style={{ color: '#64748b', fontSize: `${Math.max(7, settings.fontSizePx - 1)}px` }}>
                            Petunjuk: {t.responseHint}
                          </div>
                        )}
                        {t.answerSpace && (
                          <div
                            style={{
                              border: '1px dashed #94a3b8',
                              minHeight: '34px',
                              padding: '3px 6px',
                              marginTop: '3px',
                              color: '#94a3b8',
                              fontSize: `${Math.max(7, settings.fontSizePx - 1.5)}px`,
                            }}
                          >
                            Ruang jawaban ({t.answerSpace})
                          </div>
                        )}
                        {t.successNote && (
                          <div style={{ color: '#065f46', fontSize: `${Math.max(7, settings.fontSizePx - 1.5)}px`, marginTop: '2px' }}>
                            Indikator berhasil: {t.successNote}
                          </div>
                        )}
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              {item.creativeWorkspacePrompt && (
                <div
                  className="cetak-paper-section"
                  style={{
                    backgroundColor: '#f5f3ff',
                    border: '1.5px dashed #8b5cf6',
                    padding: '8px 10px',
                    margin: '6px 0',
                    minHeight: '72px',
                  }}
                >
                  <strong>
                    Ruang Karya Kreatif{item.activityFormat ? ` — ${item.activityFormat}` : ''}:
                  </strong>
                  <div style={{ marginTop: '3px', whiteSpace: 'pre-line' }}>
                    {item.creativeWorkspacePrompt}
                  </div>
                </div>
              )}

              {item.workspaceTable?.columns?.length ? (
                <div style={{ margin: '6px 0' }}>
                  <div style={{ fontWeight: 700, marginBottom: '3px' }}>
                    {item.workspaceTable.title}
                  </div>
                  <table className="cetak-paper-table" style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0 }}>
                    <thead>
                      <tr>
                        {item.workspaceTable.columns.map((c, ci) => (
                          <th key={ci} style={{ ...thStyle, textAlign: 'left' }}>{c}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {normalizeWorkspaceTableRows(item.workspaceTable.rows).map((r, ri) => (
                        <tr key={ri}>
                          {r.map((cell, ci) => (
                            <td key={ci} style={{ ...tdStyle, minHeight: '26px', height: '28px' }}>
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}

              {(item.successCriteria || []).length > 0 && (
                <div className="cetak-paper-section" style={{ margin: '6px 0' }}>
                  <strong>Kriteria Keberhasilan:</strong>
                  <ul style={{ margin: '2px 0 0 18px', padding: 0, listStyleType: 'disc' }}>
                    {(item.successCriteria || []).map((x, i) => (
                      <li key={i} style={{ marginBottom: '1px' }}>{x}</li>
                    ))}
                  </ul>
                </div>
              )}

              {item.scaffoldingHint && (
                <div
                  className="cetak-paper-section"
                  style={{
                    backgroundColor: '#f0fdfa',
                    border: '1px solid #99f6e4',
                    padding: '5px 8px',
                    margin: '6px 0',
                  }}
                >
                  <strong>Bantuan / Panduan Bertahap:</strong> {item.scaffoldingHint}
                </div>
              )}

              {item.expectedProduct && (
                <div style={{ margin: '6px 0 4px' }}>
                  <strong>Produk / Hasil Akhir:</strong> {item.expectedProduct}
                </div>
              )}

              {(item.studentReflection || []).length > 0 && (
                <div className="cetak-paper-section" style={{ marginTop: '5px' }}>
                  <strong>Refleksi Peserta Didik:</strong>
                  <ul style={{ margin: '2px 0 0 18px', padding: 0, listStyleType: 'disc' }}>
                    {(item.studentReflection || []).map((x, i) => (
                      <li key={i} style={{ marginBottom: '1px' }}>{x}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  const renderScheduleContent = (): ReactNode => {
    if (!targetSchedule) return <p style={{ fontSize: '11px', color: '#64748b' }}>Belum ada jadwal pelajaran Semester {currentSemester} yang diterbitkan.</p>;
    const sorted = [...targetSchedule.slots].sort((a, b) =>
      a.dayOfWeek !== b.dayOfWeek
        ? a.dayOfWeek - b.dayOfWeek
        : a.startTime.localeCompare(b.startTime) || a.periodLabel.localeCompare(b.periodLabel),
    );

    if (scheduleMode === 'keseluruhan') {
      return (
        <table className="cetak-paper-table" style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0 }}>
          <thead>
            <tr>
              <th style={{ ...thStyle, width: '76px', textAlign: 'center' }}>Hari</th>
              <th style={{ ...thStyle, width: '52px', textAlign: 'center' }}>Jam</th>
              <th style={{ ...thStyle, width: '92px', textAlign: 'center' }}>Waktu</th>
              <th style={{ ...thStyle, textAlign: 'left' }}>Mata Pelajaran</th>
              <th style={{ ...thStyle, width: '72px', textAlign: 'center' }}>Kelas</th>
              <th style={{ ...thStyle, textAlign: 'left' }}>Guru</th>
              <th style={{ ...thStyle, width: '68px', textAlign: 'center' }}>Ruang/JP</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((s) => (
              <tr key={s.id}>
                <td style={{ ...tdStyle, textAlign: 'center' }}>{DAY_LABEL_MAP.get(s.dayOfWeek) || s.dayOfWeek}</td>
                <td style={{ ...tdStyle, textAlign: 'center' }}>{s.periodLabel || '-'}</td>
                <td style={{ ...tdStyle, textAlign: 'center' }}>{s.startTime}–{s.endTime}</td>
                <td style={tdStyle}>{s.subject}</td>
                <td style={{ ...tdStyle, textAlign: 'center' }}>{s.className}</td>
                <td style={tdStyle}>{s.teacherName || '-'}</td>
                <td style={{ ...tdStyle, textAlign: 'center' }}>{s.room ? `${s.room} / ` : ''}{s.jp || 1} JP</td>
              </tr>
            ))}
          </tbody>
        </table>
      );
    }

    const groupMap = new Map<string, typeof sorted>();
    for (const s of sorted) {
      const keys = scheduleMode === 'per_kelas' ? [s.className || 'Tanpa Kelas'] : splitScheduleTeachers(s.teacherName);
      for (const k of keys) {
        const key = k || 'Tanpa Guru';
        if (scheduleFilterValue !== 'ALL' && key !== scheduleFilterValue) continue;
        const arr = groupMap.get(key) || [];
        arr.push(s);
        groupMap.set(key, arr);
      }
    }
    const groups = Array.from(groupMap.entries()).sort((a, b) => a[0].localeCompare(b[0]));

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        {groups.map(([key, slots]) => (
          <div key={key} className="cetak-paper-section">
            <div style={{ fontWeight: 700, fontSize: densityStyle.fontSize, marginBottom: '4px' }}>
              {scheduleMode === 'per_kelas' ? `Kelas: ${key}` : `Guru: ${key}`} ({slots.reduce((acc, s) => acc + (s.jp || 1), 0)} JP)
            </div>
            <table className="cetak-paper-table" style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0 }}>
              <thead>
                <tr>
                  <th style={{ ...thStyle, width: '74px', textAlign: 'center' }}>Hari</th>
                  <th style={{ ...thStyle, width: '48px', textAlign: 'center' }}>Jam</th>
                  <th style={{ ...thStyle, width: '90px', textAlign: 'center' }}>Waktu</th>
                  <th style={{ ...thStyle, textAlign: 'left' }}>Mata Pelajaran</th>
                  <th style={{ ...thStyle, textAlign: 'left' }}>{scheduleMode === 'per_kelas' ? 'Guru' : 'Kelas'}</th>
                  <th style={{ ...thStyle, width: '64px', textAlign: 'center' }}>JP</th>
                </tr>
              </thead>
              <tbody>
                {slots.map((s) => (
                  <tr key={`${key}_${s.id}`}>
                    <td style={{ ...tdStyle, textAlign: 'center' }}>{DAY_LABEL_MAP.get(s.dayOfWeek) || s.dayOfWeek}</td>
                    <td style={{ ...tdStyle, textAlign: 'center' }}>{s.periodLabel || '-'}</td>
                    <td style={{ ...tdStyle, textAlign: 'center' }}>{s.startTime}–{s.endTime}</td>
                    <td style={tdStyle}>{s.subject}</td>
                    <td style={tdStyle}>{scheduleMode === 'per_kelas' ? s.teacherName || '-' : s.className}</td>
                    <td style={{ ...tdStyle, textAlign: 'center' }}>{s.jp || 1}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>
    );
  };

  const renderArchiveIndexContent = (): ReactNode => {
    const items = [
      { label: 'Kalender Pendidikan', count: visibleCalendars.length },
      { label: 'Rincian Minggu Efektif', count: semesterEffectiveWeeks.length },
      { label: 'CP & ATP', count: activeCurriculum.length + sortedTpAtpMappings.length },
      { label: 'RPP / RPM Modular Aktif', count: activeRpps.length },
      { label: 'Jadwal Pelajaran & Dokumen Resmi', count: visibleSchedules.length + semesterOfficialScheduleFiles.length },
      { label: 'Arsip Tersimpan', count: semesterArchives.length },
    ];
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <table className="cetak-paper-table" style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0 }}>
          <thead>
            <tr>
              <th style={{ ...thStyle, width: '34px', textAlign: 'center' }}>No</th>
              <th style={{ ...thStyle, textAlign: 'left' }}>Komponen Administrasi (Semester {currentSemester})</th>
              <th style={{ ...thStyle, width: '90px', textAlign: 'center' }}>Jumlah</th>
              <th style={{ ...thStyle, width: '110px', textAlign: 'center' }}>Status</th>
            </tr>
          </thead>
          <tbody>
            {items.map((it, idx) => (
              <tr key={it.label}>
                <td style={{ ...tdStyle, textAlign: 'center' }}>{idx + 1}</td>
                <td style={tdStyle}>{it.label}</td>
                <td style={{ ...tdStyle, textAlign: 'center' }}>{it.count}</td>
                <td style={{ ...tdStyle, textAlign: 'center', fontWeight: 700 }}>
                  {it.count > 0 ? 'Tersedia' : 'Belum Ada'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {semesterArchives.length > 0 && (
          <div className="cetak-paper-section">
            <div style={{ fontWeight: 700, fontSize: densityStyle.fontSize, marginBottom: '4px' }}>
              Daftar Dokumen Arsip Tersimpan (Semester {currentSemester})
            </div>
            <table className="cetak-paper-table" style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0 }}>
              <thead>
                <tr>
                  <th style={{ ...thStyle, width: '34px', textAlign: 'center' }}>No</th>
                  <th style={{ ...thStyle, width: '90px', textAlign: 'center' }}>Jenis</th>
                  <th style={{ ...thStyle, textAlign: 'left' }}>Judul Dokumen</th>
                  <th style={{ ...thStyle, width: '110px', textAlign: 'center' }}>TA / Semester</th>
                  <th style={{ ...thStyle, width: '96px', textAlign: 'center' }}>Diarsipkan</th>
                </tr>
              </thead>
              <tbody>
                {semesterArchives.slice(0, 50).map((a, idx) => (
                  <tr key={a.id}>
                    <td style={{ ...tdStyle, textAlign: 'center' }}>{idx + 1}</td>
                    <td style={{ ...tdStyle, textAlign: 'center' }}>{a.docType.toUpperCase()}</td>
                    <td style={tdStyle}>{a.title}</td>
                    <td style={{ ...tdStyle, textAlign: 'center' }}>{a.academicYear} / {a.semester}</td>
                    <td style={{ ...tdStyle, textAlign: 'center' }}>{a.archivedAt.slice(0, 10)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  };

  const renderBkCasesContent = (): ReactNode => {
    const filtered = semesterBkCases.filter((c) => (bkClassFilter === 'ALL' ? true : c.className === bkClassFilter));
    return (
      <table className="cetak-paper-table" style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0 }}>
        <thead>
          <tr>
            <th style={{ ...thStyle, width: '32px', textAlign: 'center' }}>No</th>
            <th style={{ ...thStyle, width: '88px', textAlign: 'center' }}>Tanggal</th>
            <th style={{ ...thStyle, textAlign: 'left' }}>Siswa / Kelas</th>
            <th style={{ ...thStyle, width: '96px', textAlign: 'left' }}>Kategori</th>
            <th style={{ ...thStyle, textAlign: 'left' }}>Catatan</th>
            <th style={{ ...thStyle, textAlign: 'left' }}>Tindak Lanjut</th>
            <th style={{ ...thStyle, width: '84px', textAlign: 'center' }}>Status</th>
          </tr>
        </thead>
        <tbody>
          {filtered.length === 0 ? (
            <tr>
              <td colSpan={7} style={{ ...tdStyle, textAlign: 'center' }}>
                Belum ada laporan BK untuk Semester {currentSemester}.
              </td>
            </tr>
          ) : (
            filtered.map((c, idx) => (
              <tr key={c.id}>
                <td style={{ ...tdStyle, textAlign: 'center' }}>{idx + 1}</td>
                <td style={{ ...tdStyle, textAlign: 'center' }}>{formatDateIndo(c.date)}</td>
                <td style={tdStyle}>
                  <strong>{c.studentName}</strong>
                  <div style={{ fontSize: '9px', color: '#475569' }}>{c.className} · {c.studentNis}</div>
                </td>
                <td style={tdStyle}>{c.category}</td>
                <td style={tdStyle}>{c.notes}</td>
                <td style={tdStyle}>{c.followUpAction}</td>
                <td style={{ ...tdStyle, textAlign: 'center' }}>{c.status}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    );
  };

  const renderBkAttendanceContent = (): ReactNode => {
    const classMap = new Map(masterClasses.map((m) => [m.id, m.name]));
    const filtered = masterStudents.filter((s) =>
      bkClassFilter === 'ALL' ? true : classMap.get(s.masterClassId) === bkClassFilter,
    );
    return (
      <table className="cetak-paper-table" style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0 }}>
        <thead>
          <tr>
            <th style={{ ...thStyle, width: '32px', textAlign: 'center' }}>No</th>
            <th style={{ ...thStyle, width: '82px', textAlign: 'center' }}>NIS</th>
            <th style={{ ...thStyle, textAlign: 'left' }}>Nama Siswa</th>
            <th style={{ ...thStyle, width: '76px', textAlign: 'center' }}>Kelas</th>
            <th style={{ ...thStyle, width: '48px', textAlign: 'center' }}>H</th>
            <th style={{ ...thStyle, width: '48px', textAlign: 'center' }}>S</th>
            <th style={{ ...thStyle, width: '48px', textAlign: 'center' }}>I</th>
            <th style={{ ...thStyle, width: '48px', textAlign: 'center' }}>A</th>
            <th style={{ ...thStyle, width: '72px', textAlign: 'center' }}>% Hadir</th>
          </tr>
        </thead>
        <tbody>
          {filtered.length === 0 ? (
            <tr>
              <td colSpan={9} style={{ ...tdStyle, textAlign: 'center' }}>Belum ada data siswa master.</td>
            </tr>
          ) : (
            filtered.slice(0, 120).map((s, idx) => {
              const matchingIds = new Set(
                students.filter((st) => st.nis === s.nis || st.masterStudentId === s.id).map((st) => st.id),
              );
              let H = 0;
              let S = 0;
              let I = 0;
              let A = 0;
              for (const sh of semesterAttendanceSheets) {
                for (const id of matchingIds) {
                  const code = sh.records[id];
                  if (code === 'H') H += 1;
                  else if (code === 'S') S += 1;
                  else if (code === 'I') I += 1;
                  else if (code === 'A') A += 1;
                }
              }
              const total = H + S + I + A;
              const pct = total > 0 ? Math.round((H / total) * 1000) / 10 : 100;
              return (
                <tr key={s.id}>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>{idx + 1}</td>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>{s.nis}</td>
                  <td style={tdStyle}>{s.name}</td>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>{classMap.get(s.masterClassId) || '-'}</td>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>{H}</td>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>{S}</td>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>{I}</td>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>{A}</td>
                  <td style={{ ...tdStyle, textAlign: 'center', fontWeight: 700 }}>{pct}%</td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    );
  };

  const renderPaperSheetBody = (): ReactNode => {
    const header = getDocumentHeader();
    let content: ReactNode = null;
    switch (activeDocKey) {
      case 'grades':
        content = renderGradesTable();
        break;
      case 'attendance':
        content = renderAttendanceTable();
        break;
      case 'journals':
        content = renderJournalsTable();
        break;
      case 'rapot':
        content = renderRapotTable();
        break;
      case 'combined':
        content = (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
            <div>
              <div style={{ fontWeight: 700, marginBottom: '4px', fontSize: '11.5px' }}>A. Rekap Kehadiran Siswa</div>
              {renderAttendanceTable()}
            </div>
            <div>
              <div style={{ fontWeight: 700, marginBottom: '4px', fontSize: '11.5px' }}>B. Daftar Nilai &amp; TP</div>
              {renderGradesTable()}
            </div>
            <div>
              <div style={{ fontWeight: 700, marginBottom: '4px', fontSize: '11.5px' }}>C. Jurnal &amp; Refleksi Mengajar</div>
              {renderJournalsTable()}
            </div>
          </div>
        );
        break;
      case 'kalender':
        content = renderCalendarContent();
        break;
      case 'minggu_efektif':
        content = renderEffectiveWeeksContent();
        break;
      case 'prota':
        content = renderProtaContent();
        break;
      case 'cp_tp_atp':
        content = renderCpTpAtpContent();
        break;
      case 'rpp':
        content = renderRppContent();
        break;
      case 'jadwal':
        content = renderScheduleContent();
        break;
      case 'arsip_indeks':
        content = renderArchiveIndexContent();
        break;
      case 'bk_cases':
        content = renderBkCasesContent();
        break;
      case 'bk_attendance':
        content = renderBkAttendanceContent();
        break;
    }

    return (
      <div
        style={{
          fontFamily: FONT_FAMILY_META[settings.fontFamily].css,
          color: '#0f172a',
          backgroundColor: '#ffffff',
          boxSizing: 'border-box',
        }}
      >
        {renderLetterheadBlock()}
        <div style={{ textAlign: 'center', marginBottom: '12px' }}>
          <div style={{ fontSize: '13.5px', fontWeight: 800, letterSpacing: '0.01em' }}>
            {header.title}
          </div>
          {header.subtitle && (
            <div style={{ fontSize: '10px', color: '#334155', marginTop: '2px' }}>
              {header.subtitle}
            </div>
          )}
        </div>
        {content}
        {renderSignaturesBlock()}
      </div>
    );
  };

  // Mode 2: Live Preview & Manual Print Setup Workbench
  if (activeDocKey && activeItemMeta) {
    return (
      <div className="space-y-4">
        {/* Top Action Bar */}
        <div className="no-print bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setActiveDocKey(null)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Kembali
            </button>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                Pratinjau: {activeItemMeta.title}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {PAPER_DIMS[settings.paperSize].label} · {settings.orientation === 'landscape' ? 'Lanskap' : 'Potret'} · Margin {settings.marginTop}/{settings.marginRight}/{settings.marginBottom}/{settings.marginLeft} mm
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              {(['Ganjil', 'Genap'] as Semester[]).map((sem) => (
                <button
                  key={sem}
                  type="button"
                  onClick={() => handleSelectSemester(sem)}
                  className={`px-2.5 py-1 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                    currentSemester === sem
                      ? sem === 'Ganjil'
                        ? 'bg-sky-600 text-white shadow-xs'
                        : 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/70'
                  }`}
                >
                  {sem}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={resetSettings}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset
            </button>
            <button
              type="button"
              onClick={handlePrintNow}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-4 h-4" /> Cetak
            </button>
            <button
              type="button"
              onClick={() => void handleSavePdf()}
              disabled={generatingPdf}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              {generatingPdf ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              {generatingPdf ? 'Menyiapkan PDF...' : 'Simpan PDF'}
            </button>
          </div>
        </div>

        <div className="no-print grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Manual Settings Panel */}
          <aside className="xl:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
              <SlidersHorizontal className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                Pengaturan Tata Letak Manual
              </h3>
            </div>

            {/* Contextual Source Selector */}
            {['grades', 'attendance', 'journals', 'rapot', 'combined'].includes(activeDocKey) && userClasses.length > 0 && (
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  Pilih Kelas
                </label>
                <select
                  value={targetClass?.id || ''}
                  onChange={(e) => setPrintClassId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                >
                  {userClasses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} · {c.subject} ({c.semester})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {activeDocKey === 'kalender' && allVisibleCalendars.length > 0 && (
              <div className="space-y-2">
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    Periode Kalender
                  </label>
                  <select
                    value={calendarPrintScope}
                    onChange={(e) => {
                      const next = e.target.value as CalendarPrintScope;
                      setCalendarPrintScope(next);
                      if (next === 'Ganjil' || next === 'Genap') {
                        prevPropSemRef.current = next;
                        const matchingCal = allVisibleCalendars.find((c) => c.semester === next);
                        setSelectedCalId(matchingCal?.id || '');
                        onSemesterChange?.(next);
                      }
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
                  >
                    <option value="Ganjil">Semester Ganjil (Jul–Des)</option>
                    <option value="Genap">Semester Genap (Jan–Jun)</option>
                    <option value="1 Tahun">1 Tahun Penuh (Ganjil &amp; Genap)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    Tampilan Cetak
                  </label>
                  <select
                    value={calendarPrintLayout}
                    onChange={(e) =>
                      setCalendarPrintLayout(
                        e.target.value as 'bulanan_dan_agenda' | 'bulanan' | 'agenda',
                      )
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  >
                    <option value="bulanan_dan_agenda">Kalender Bulanan + Tabel Agenda</option>
                    <option value="bulanan">Kalender Bulanan Saja</option>
                    <option value="agenda">Tabel Agenda Saja</option>
                  </select>
                </div>

                {calendarPrintScope !== '1 Tahun' &&
                  allVisibleCalendars.filter((c) => c.semester === calendarPrintScope).length > 0 && (
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                        Pilih Kalender
                      </label>
                      <select
                        value={targetCalendar?.id || ''}
                        onChange={(e) => setSelectedCalId(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                      >
                        {allVisibleCalendars
                          .filter((c) => c.semester === calendarPrintScope)
                          .map((c) => (
                            <option key={c.id} value={c.id}>
                              TA {c.academicYear} · {c.semester} (v{c.version})
                            </option>
                          ))}
                      </select>
                    </div>
                  )}
              </div>
            )}

            {activeDocKey === 'minggu_efektif' && semesterEffectiveWeeks.length > 0 && (
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  Pilih Rincian Minggu Efektif (Semester {currentSemester})
                </label>
                <select
                  value={targetEw?.id || ''}
                  onChange={(e) => setSelectedEwId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                >
                  {semesterEffectiveWeeks.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.subject} · TA {e.academicYear} ({e.semester})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {(activeDocKey === 'cp_tp_atp' || activeDocKey === 'prota') && (
              <div className="space-y-2">
                {(activeDocKey === 'prota' ? protaSourceMappings : sortedTpAtpMappings).length > 0 && (
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                      {activeDocKey === 'prota'
                        ? 'Sumber Matriks CP–TP–ATP untuk Prota & Prosem'
                        : `Pilih Dokumen CP–TP–ATP (Semester ${currentSemester})`}
                    </label>
                    <select
                      value={targetMapping?.id || ''}
                      onChange={(e) => setSelectedMapId(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                    >
                      {(activeDocKey === 'prota' ? protaSourceMappings : sortedTpAtpMappings).map((m) => {
                        const isMatrix = Array.isArray(m.matrixRows) && m.matrixRows.length > 0;
                        const labelKind = isMatrix ? 'Matriks 5 Kolom' : 'Pemetaan TP–ATP';
                        const clsSuffix = m.className ? ` · ${m.className}` : '';
                        return (
                          <option key={m.id} value={m.id}>
                            [{labelKind}] {m.subject} · Fase {m.phase}{clsSuffix} ({m.academicYear} · {m.semester})
                          </option>
                        );
                      })}
                    </select>
                  </div>
                )}

                {activeDocKey === 'prota' && (
                  <div className="space-y-2 pt-1">
                    <div className="space-y-1">
                      <label className="text-[10.5px] font-semibold text-slate-600 dark:text-slate-400">
                        Isi Dokumen
                      </label>
                      <select
                        value={protaPrintInclude}
                        onChange={(e) =>
                          setProtaPrintInclude(e.target.value as 'both' | 'prota' | 'prosem')
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
                      >
                        <option value="both">Prota &amp; Prosem</option>
                        <option value="prota">Prota Saja</option>
                        <option value="prosem">Prosem Saja</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10.5px] font-semibold text-slate-600 dark:text-slate-400">
                        Filter Semester
                      </label>
                      <select
                        value={protaSemesterFilter}
                        onChange={(e) => {
                          const next = e.target.value as ProtaSemesterFilter;
                          setProtaSemesterFilter(next);
                          if (next === 'Ganjil' || next === 'Genap') {
                            prevPropSemRef.current = next;
                            onSemesterChange?.(next);
                          }
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
                      >
                        <option value="Ganjil">Ganjil</option>
                        <option value="Genap">Genap</option>
                        <option value="1 Tahun">1 Tahun</option>
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <label className="text-[10.5px] font-semibold text-slate-600 dark:text-slate-400">
                          Alokasi JP / Minggu
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={40}
                          value={protaJpPerWeekOverride}
                          onChange={(e) =>
                            setProtaJpPerWeekOverride(Math.max(1, Math.round(Number(e.target.value) || 6)))
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-center font-bold tabular-nums"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10.5px] font-semibold text-slate-600 dark:text-slate-400">
                          Total JP Efektif
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={400}
                          value={protaTargetJpOverride > 0 ? protaTargetJpOverride : ''}
                          placeholder="Otomatis RPE"
                          onChange={(e) =>
                            setProtaTargetJpOverride(
                              e.target.value.trim() === '' ? 0 : Math.max(0, Math.round(Number(e.target.value) || 0)),
                            )
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-center font-bold tabular-nums"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeDocKey === 'rpp' && activeRpps.length > 0 && (
              <div className="space-y-2.5">
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    Pilih Dokumen RPP/RPM
                  </label>
                  <select
                    value={targetRpp?.id || ''}
                    onChange={(e) => setSelectedRppId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  >
                    {activeRpps.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'rpp_only', label: 'RPP Saja' },
                      { id: 'rpp_lkpd', label: 'RPP + LKPD' },
                      { id: 'rpp_assessment', label: 'RPP + Asesmen' },
                      { id: 'full_package', label: 'Paket Lengkap' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setRppPackage(opt.id)}
                      className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                        rppPackage === opt.id
                          ? 'bg-slate-900 dark:bg-sky-600 text-white border-transparent'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {activeDocKey === 'jadwal' && visibleSchedules.length > 0 && (
              <div className="space-y-2.5">
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    Pilih Jadwal
                  </label>
                  <select
                    value={targetSchedule?.id || ''}
                    onChange={(e) => {
                      setSelectedSchId(e.target.value);
                      setScheduleFilterValue('ALL');
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  >
                    {visibleSchedules.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title} ({s.semester})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'keseluruhan', label: 'Semua' },
                      { id: 'per_guru', label: 'Per Guru' },
                      { id: 'per_kelas', label: 'Per Kelas' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setScheduleMode(m.id);
                        setScheduleFilterValue('ALL');
                      }}
                      className={`py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                        scheduleMode === m.id
                          ? 'bg-slate-900 dark:bg-sky-600 text-white border-transparent'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
                {scheduleMode !== 'keseluruhan' && (
                  <select
                    value={scheduleFilterValue}
                    onChange={(e) => setScheduleFilterValue(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  >
                    <option value="ALL">
                      {scheduleMode === 'per_guru' ? 'Semua Guru' : 'Semua Kelas'}
                    </option>
                    {(scheduleMode === 'per_guru' ? scheduleOptions.teachers : scheduleOptions.classes).map(
                      (name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ),
                    )}
                  </select>
                )}
              </div>
            )}

            {(activeDocKey === 'bk_cases' || activeDocKey === 'bk_attendance') && (
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  Filter Kelas (BK)
                </label>
                <select
                  value={bkClassFilter}
                  onChange={(e) => setBkClassFilter(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                >
                  <option value="ALL">Seluruh Kelas</option>
                  {masterClasses.map((m) => (
                    <option key={m.id} value={m.name}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Paper Size & Orientation */}
            <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  Ukuran Kertas
                </label>
                <select
                  value={settings.paperSize}
                  onChange={(e) => setSettings((p) => ({ ...p, paperSize: e.target.value as PaperSizeKey }))}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                >
                  <option value="F4">F4 (215×330 mm)</option>
                  <option value="A4">A4 (210×297 mm)</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  Orientasi
                </label>
                <select
                  value={settings.orientation}
                  onChange={(e) => setSettings((p) => ({ ...p, orientation: e.target.value as OrientationKey }))}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                >
                  <option value="portrait">Potret</option>
                  <option value="landscape">Lanskap</option>
                </select>
              </div>
            </div>

            {/* Manual Margins */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                Margin Kertas (mm)
              </label>
              <div className="grid grid-cols-4 gap-1.5">
                {(
                  [
                    { key: 'marginTop', label: 'Atas' },
                    { key: 'marginBottom', label: 'Bawah' },
                    { key: 'marginLeft', label: 'Kiri' },
                    { key: 'marginRight', label: 'Kanan' },
                  ] as const
                ).map((m) => (
                  <div key={m.key} className="space-y-0.5">
                    <span className="block text-[10px] text-slate-500 text-center">{m.label}</span>
                    <input
                      type="number"
                      min={5}
                      max={40}
                      value={settings[m.key]}
                      onChange={(e) =>
                        setSettings((p) => ({
                          ...p,
                          [m.key]: Math.max(5, Math.min(40, Number(e.target.value) || 5)),
                        }))
                      }
                      className="w-full px-1.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-center tabular-nums"
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Scale & Table Density */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                <span>Skala Isi Kertas</span>
                <span className="tabular-nums">{settings.scale}%</span>
              </div>
              <input
                type="range"
                min={55}
                max={120}
                step={5}
                value={settings.scale}
                onChange={(e) => setSettings((p) => ({ ...p, scale: Number(e.target.value) }))}
                className="w-full accent-sky-600"
              />
              <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
                Kecilkan skala jika tabel lebar agar tidak terpotong ke samping.
              </p>
            </div>

            {/* Font & Text Size Controls */}
            <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  Preset Kerapatan Tabel
                </label>
                <div className="grid grid-cols-3 gap-1">
                  {(Object.keys(DENSITY_META) as DensityKey[]).map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() =>
                        setSettings((p) => ({
                          ...p,
                          density: key,
                          fontSizePx: DENSITY_META[key].fontSizePx,
                          cellPadX: DENSITY_META[key].padX,
                          cellPadY: DENSITY_META[key].padY,
                        }))
                      }
                      className={`py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                        settings.density === key
                          ? 'bg-slate-900 dark:bg-sky-600 text-white border-transparent'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {DENSITY_META[key].label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  Jenis Huruf (Font)
                </label>
                <select
                  value={settings.fontFamily}
                  onChange={(e) =>
                    setSettings((p) => ({ ...p, fontFamily: e.target.value as FontFamilyKey }))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                >
                  {(Object.keys(FONT_FAMILY_META) as FontFamilyKey[]).map((key) => (
                    <option key={key} value={key}>
                      {FONT_FAMILY_META[key].label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  <span>Ukuran Tulisan</span>
                  <span className="tabular-nums">{settings.fontSizePx} px</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={7}
                    max={15}
                    step={0.5}
                    value={settings.fontSizePx}
                    onChange={(e) =>
                      setSettings((p) => ({ ...p, fontSizePx: Number(e.target.value) }))
                    }
                    className="flex-1 accent-sky-600"
                  />
                  <input
                    type="number"
                    min={7}
                    max={15}
                    step={0.5}
                    value={settings.fontSizePx}
                    onChange={(e) =>
                      setSettings((p) => ({
                        ...p,
                        fontSizePx: Math.max(7, Math.min(15, Number(e.target.value) || 10)),
                      }))
                    }
                    className="w-14 px-1.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-center tabular-nums"
                  />
                </div>
              </div>
            </div>

            {/* Column Width & Cell Padding Controls */}
            <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  Pengaturan Lebar Kolom
                </label>
                {settings.colWidthMode === 'manual' && (
                  <button
                    type="button"
                    onClick={() =>
                      setSettings((p) => ({ ...p, colWidthMode: 'auto', columnWidths: {} }))
                    }
                    className="text-[10.5px] font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    Reset
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-0.5">
                  <div className="flex items-center justify-between text-[10px] text-slate-500">
                    <span>Lebar Sel (Kiri-Kanan)</span>
                    <span className="tabular-nums">{settings.cellPadX}px</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={16}
                    step={1}
                    value={settings.cellPadX}
                    onChange={(e) =>
                      setSettings((p) => ({ ...p, cellPadX: Number(e.target.value) }))
                    }
                    className="w-full accent-sky-600"
                  />
                </div>
                <div className="space-y-0.5">
                  <div className="flex items-center justify-between text-[10px] text-slate-500">
                    <span>Tinggi Baris (Atas-Bawah)</span>
                    <span className="tabular-nums">{settings.cellPadY}px</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={12}
                    step={1}
                    value={settings.cellPadY}
                    onChange={(e) =>
                      setSettings((p) => ({ ...p, cellPadY: Number(e.target.value) }))
                    }
                    className="w-full accent-sky-600"
                  />
                </div>
              </div>

              {activeDocKey !== 'combined' && activeDocKey !== 'arsip_indeks' && activeDocKey !== 'rpp' && (
                <>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: 'auto', label: 'Otomatis' },
                        { id: 'equal', label: 'Sama Lebar' },
                        { id: 'manual', label: 'Manual' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          if (m.id === 'manual') {
                            const seeded: Record<number, number> = {};
                            detectedColumns.forEach((c, idx) => {
                              seeded[idx] = c.widthPx;
                            });
                            setSettings((p) => ({
                              ...p,
                              colWidthMode: 'manual',
                              columnWidths:
                                Object.keys(p.columnWidths).length > 0 ? p.columnWidths : seeded,
                            }));
                          } else {
                            setSettings((p) => ({ ...p, colWidthMode: m.id }));
                          }
                        }}
                        className={`py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                          settings.colWidthMode === m.id
                            ? 'bg-slate-900 dark:bg-sky-600 text-white border-transparent'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  {settings.colWidthMode === 'manual' && detectedColumns.length > 0 && (
                    <div className="max-h-48 overflow-y-auto pr-1 space-y-1.5 border border-slate-100 dark:border-slate-800 rounded-lg p-2 bg-slate-50/70 dark:bg-slate-800/40">
                      {detectedColumns.map((col, idx) => {
                        const val = settings.columnWidths[idx] ?? col.widthPx;
                        return (
                          <div key={`${col.label}_${idx}`} className="flex items-center gap-2 text-[11px]">
                            <span
                              className="w-24 truncate text-slate-700 dark:text-slate-300 font-medium shrink-0"
                              title={col.label}
                            >
                              {col.label}
                            </span>
                            <input
                              type="range"
                              min={20}
                              max={320}
                              step={2}
                              value={Math.min(320, Math.max(20, val))}
                              onChange={(e) =>
                                setSettings((p) => ({
                                  ...p,
                                  columnWidths: {
                                    ...p.columnWidths,
                                    [idx]: Number(e.target.value),
                                  },
                                }))
                              }
                              className="flex-1 min-w-0 accent-sky-600"
                            />
                            <input
                              type="number"
                              min={18}
                              max={480}
                              value={val}
                              onChange={(e) =>
                                setSettings((p) => ({
                                  ...p,
                                  columnWidths: {
                                    ...p.columnWidths,
                                    [idx]: Math.max(18, Math.min(480, Number(e.target.value) || 24)),
                                  },
                                }))
                              }
                              className="w-12 px-1 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] text-center tabular-nums shrink-0"
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Custom Title & Signature Date */}
            <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  Judul Cetak Kustom (opsional)
                </label>
                <input
                  value={settings.customTitle}
                  onChange={(e) => setSettings((p) => ({ ...p, customTitle: e.target.value }))}
                  placeholder="Biarkan kosong untuk judul otomatis"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    Kota Tanda Tangan
                  </label>
                  <input
                    value={settings.printCity}
                    onChange={(e) => setSettings((p) => ({ ...p, printCity: e.target.value }))}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    Tanggal Cetak
                  </label>
                  <input
                    type="date"
                    value={settings.printDate}
                    onChange={(e) => setSettings((p) => ({ ...p, printDate: e.target.value }))}
                    className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                </div>
              </div>
            </div>

            {/* Toggles */}
            <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-200">
              <label className="flex items-center justify-between cursor-pointer">
                <span>Tampilkan Kop Surat Sekolah</span>
                <input
                  type="checkbox"
                  checked={settings.showLetterhead}
                  onChange={(e) => setSettings((p) => ({ ...p, showLetterhead: e.target.checked }))}
                  className="accent-sky-600 w-4 h-4"
                />
              </label>
              <label className="flex items-center justify-between cursor-pointer">
                <span>Tampilkan Blok Tanda Tangan</span>
                <input
                  type="checkbox"
                  checked={settings.showSignatures}
                  onChange={(e) => setSettings((p) => ({ ...p, showSignatures: e.target.checked }))}
                  className="accent-sky-600 w-4 h-4"
                />
              </label>
              <label className="flex items-center justify-between cursor-pointer">
                <span>Tampilkan Garis Bingkai Halaman</span>
                <input
                  type="checkbox"
                  checked={settings.showPageBorder}
                  onChange={(e) => setSettings((p) => ({ ...p, showPageBorder: e.target.checked }))}
                  className="accent-sky-600 w-4 h-4"
                />
              </label>
            </div>
          </aside>

          {/* Multi-Page Real Physical Paper Preview Viewport */}
          <div className="xl:col-span-8 space-y-3">
            {/* Preview Status & Fit Controls */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2 text-slate-700 dark:text-slate-200">
                <span className="font-bold tabular-nums">
                  {pageRanges.length} Halaman {settings.paperSize}
                </span>
                <span className="text-slate-400">·</span>
                <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                  {paperW}×{paperH} mm ({settings.orientation === 'landscape' ? 'Lanskap' : 'Potret'})
                </span>
                {horizontalOverflowPx > 2 ? (
                  <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-semibold">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Lebar melebihi kertas (+{horizontalOverflowPx}px)
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Pas dalam kertas
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {horizontalOverflowPx > 2 && settings.orientation === 'portrait' && (
                  <button
                    type="button"
                    onClick={() => setSettings((p) => ({ ...p, orientation: 'landscape' }))}
                    className="px-2.5 py-1 rounded-md bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[11px] font-semibold cursor-pointer hover:bg-amber-200"
                  >
                    Ubah ke Lanskap
                  </button>
                )}
                {horizontalOverflowPx > 2 && (
                  <button
                    type="button"
                    onClick={() =>
                      setSettings((p) => ({
                        ...p,
                        scale: Math.max(55, Math.floor((p.scale * layoutWidthPx) / (layoutWidthPx + horizontalOverflowPx + 12) / 5) * 5),
                      }))
                    }
                    className="px-2.5 py-1 rounded-md bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 text-[11px] font-semibold cursor-pointer hover:bg-sky-200"
                  >
                    Sesuaikan Otomatis
                  </button>
                )}
                <div className="inline-flex rounded-md border border-slate-200 dark:border-slate-700 overflow-hidden text-[11px] font-semibold">
                  {([
                    { key: 'fit', label: 'Pas Layar' },
                    { key: '75', label: '75%' },
                    { key: '100', label: '100%' },
                  ] as const).map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setDisplayZoomMode(opt.key)}
                      className={`px-2 py-1 cursor-pointer ${
                        displayZoomMode === opt.key
                          ? 'bg-slate-900 dark:bg-sky-600 text-white'
                          : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Off-screen unscaled DOM source used for exact page-break measurement & PDF capture */}
            <div
              aria-hidden="true"
              style={{
                position: 'fixed',
                left: '-12000px',
                top: 0,
                width: `${layoutWidthPx}px`,
                backgroundColor: '#ffffff',
                color: '#0f172a',
                pointerEvents: 'none',
                zIndex: -1,
              }}
            >
              <div ref={sheetContentRef}>{renderPaperSheetBody()}</div>
            </div>

            {/* Stacked Real Physical Pages */}
            <div
              ref={previewViewportRef}
              className="bg-slate-200/85 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl p-4 sm:p-6 overflow-auto min-h-[540px] max-h-[82vh] space-y-6"
            >
              {pageRanges.map((range, idx) => {
                const sliceHeightPx = Math.min(printHPx, Math.ceil((range.endY - range.startY) * userScale));
                return (
                  <div key={`${idx}_${range.startY}_${range.endY}`} className="flex flex-col items-center gap-1.5">
                    <div
                      className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-400"
                      style={{ width: `${Math.round(pageWPx * displayScale)}px`, maxWidth: '100%' }}
                    >
                      <span>
                        Halaman {idx + 1} dari {pageRanges.length}
                      </span>
                      <span className="tabular-nums font-normal">
                        {settings.paperSize} · {paperW}×{paperH} mm
                      </span>
                    </div>

                    <div
                      style={{
                        width: `${Math.round(pageWPx * displayScale)}px`,
                        height: `${Math.round(pageHPx * displayScale)}px`,
                        position: 'relative',
                        flexShrink: 0,
                      }}
                    >
                      <div
                        style={{
                          width: `${pageWPx}px`,
                          height: `${pageHPx}px`,
                          backgroundColor: '#ffffff',
                          transform: `scale(${displayScale})`,
                          transformOrigin: 'top left',
                          boxShadow: '0 10px 28px rgba(15, 23, 42, 0.16)',
                          borderRadius: '3px',
                          position: 'relative',
                          overflow: 'hidden',
                        }}
                      >
                        {/* Margin Guide & Printable Box */}
                        <div
                          style={{
                            position: 'absolute',
                            top: `${mTopPx}px`,
                            left: `${mLeftPx}px`,
                            width: `${printWPx}px`,
                            height: `${printHPx}px`,
                            border: settings.showPageBorder
                              ? '1px solid #0f172a'
                              : '1px dashed rgba(148, 163, 184, 0.5)',
                            boxSizing: 'border-box',
                            overflow: 'hidden',
                          }}
                        >
                          {range.repeatHeader && (
                            <div
                              style={{
                                width: `${printWPx}px`,
                                height: `${Math.ceil(range.repeatHeader.height * userScale)}px`,
                                overflow: 'hidden',
                                position: 'relative',
                              }}
                            >
                              <div
                                style={{
                                  width: `${layoutWidthPx}px`,
                                  transform: `scale(${userScale})`,
                                  transformOrigin: 'top left',
                                }}
                              >
                                <div
                                  style={{
                                    transform: `translateY(-${range.repeatHeader.top}px)`,
                                  }}
                                >
                                  {renderPaperSheetBody()}
                                </div>
                              </div>
                            </div>
                          )}
                          <div
                            style={{
                              width: `${printWPx}px`,
                              height: `${Math.min(
                                printHPx - (range.repeatHeader ? Math.ceil(range.repeatHeader.height * userScale) : 0),
                                sliceHeightPx,
                              )}px`,
                              overflow: 'hidden',
                              position: 'relative',
                              boxSizing: 'border-box',
                              borderBottom: range.endsInTable ? '1px solid #334155' : 'none',
                            }}
                          >
                            <div
                              style={{
                                width: `${layoutWidthPx}px`,
                                transform: `scale(${userScale})`,
                                transformOrigin: 'top left',
                              }}
                            >
                              <div
                                style={{
                                  transform: `translateY(-${range.startY}px)`,
                                }}
                              >
                                {renderPaperSheetBody()}
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Subtle page number inside bottom margin */}
                        <div
                          style={{
                            position: 'absolute',
                            bottom: `${Math.max(6, Math.round(mBottomPx * 0.35))}px`,
                            right: `${mRightPx}px`,
                            fontSize: '9px',
                            color: '#94a3b8',
                            fontFamily: '"IBM Plex Mono", ui-monospace, monospace',
                          }}
                        >
                          Hal. {idx + 1} / {pageRanges.length}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Dedicated Print-Only Portal (clean zero-chrome output when window.print() runs) */}
        {createPortal(
          <div className="print-only-portal">
            <div
              style={
                settings.scale !== 100
                  ? {
                      transform: `scale(${Math.max(0.5, Math.min(1.25, settings.scale / 100))})`,
                      transformOrigin: 'top left',
                      width: `${100 / Math.max(0.5, Math.min(1.25, settings.scale / 100))}%`,
                    }
                  : undefined
              }
            >
              {renderPaperSheetBody()}
            </div>
          </div>,
          document.body,
        )}
      </div>
    );
  }

  // Mode 1: Document Print Catalog
  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1">
          <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Pusat Cetak Dokumen
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            Seluruh dokumen cetak tersedia di satu tempat. Klik <strong>Pratinjau</strong> untuk mengatur kertas (F4/A4), orientasi, margin, skala, kop surat, dan tanda tangan secara manual sebelum mencetak.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            {(['Ganjil', 'Genap'] as Semester[]).map((sem) => {
              const active = currentSemester === sem;
              return (
                <button
                  key={sem}
                  type="button"
                  onClick={() => handleSelectSemester(sem)}
                  className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? sem === 'Ganjil'
                        ? 'bg-sky-600 text-white shadow-xs'
                        : 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/70'
                  }`}
                >
                  Semester {sem}
                </button>
              );
            })}
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari dokumen yang akan dicetak..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm"
            />
          </div>
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg">
        {categories.map((cat) => {
          const active = categoryFilter === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {cat === 'ALL' ? 'Semua Dokumen' : cat}
            </button>
          );
        })}
      </div>

      {/* Grouped Document Grid */}
      {visibleCatalog.length === 0 ? (
        <div className="border border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          Tidak ada dokumen yang sesuai dengan pencarian Anda.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {visibleCatalog.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.key}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4" />
                    </div>
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums text-right">
                      {item.defaultPaper} · {item.defaultOrientation === 'landscape' ? 'Lanskap' : 'Potret'}
                    </span>
                  </div>
                  <div className="space-y-1">
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {item.category} · {item.countLabel}
                    </p>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      {item.title}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      {item.description}
                    </p>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {item.available ? 'Siap pratinjau' : 'Belum ada data'}
                  </span>
                  <button
                    type="button"
                    onClick={() => openPreview(item)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" /> Pratinjau
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
