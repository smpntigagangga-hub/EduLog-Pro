export type EducationLevel = 'SD' | 'SMP' | 'SMA' | 'SMK';
export type UserRole = 'admin' | 'guru' | 'bk';
export type AccountStatus = 'active' | 'pending' | 'suspended';
export type Semester = 'Ganjil' | 'Genap';
export type Gender = 'L' | 'P';
export type AttendanceCode = 'H' | 'S' | 'I' | 'A';
export type JournalStatus = 'Terlaksana' | 'Sebagian' | 'Tertunda';
export type RegistrationMode = 'auto' | 'approval';
export type PrintDocType =
  | 'attendance'
  | 'grades'
  | 'journals'
  | 'combined'
  | 'bk_attendance'
  | 'bk_cases';
export type BkCaseCategory = 'Kehadiran' | 'Kedisiplinan' | 'Akademik' | 'Sosial/Pribadi';
export type BkCaseStatus = 'Baru' | 'Dalam Pembinaan' | 'Selesai';

export interface LetterheadConfig {
  agencyName: string;
  schoolName: string;
  address: string;
  phone: string;
  email: string;
  city: string;
  headmasterName: string;
  headmasterNip: string;
  teacherName: string;
  teacherNip: string;
  logoDataUrl?: string;
}

export interface UserProfile {
  uid: string;
  email: string;
  fullName: string;
  nip?: string;
  schoolId?: string;
  schoolName: string;
  educationLevel: EducationLevel;
  subject?: string;
  role: UserRole;
  status: AccountStatus;
  assignedClassNames?: string[];
  avatarUrl?: string;
  letterhead?: LetterheadConfig;
  createdAt: string;
  updatedAt: string;
}

export interface GlobalSettings {
  registrationMode: RegistrationMode;
  defaultFormativeWeight: number;
  defaultSummativeWeight: number;
  defaultKktp: number;
  announcement: string;
  defaultAgencyName: string;
  defaultSchoolName: string;
  defaultAddress: string;
  developerName?: string;
  developerRole?: string;
  developerSchool?: string;
  developerEmail?: string;
  developerPhone?: string;
  developerWebsite?: string;
  developerBio?: string;
  developerPhotoUrl?: string;
  lkpdSystemInstruction?: string;
  updatedAt: string;
}

export interface GradeWeights {
  formativeWeight: number; // percentage e.g. 40
  summativeWeight: number; // percentage e.g. 60
  useStsSas: boolean;
  stsWeight: number; // percentage when useStsSas is true
  sasWeight: number; // percentage when useStsSas is true
  dailyTestColumns?: string[]; // dynamic Ulangan Harian columns per class
}

// Note: Firestore reserves map field names matching /^__.*__$/, so never wrap keys in double underscores.
export const SUMMATIVE_UH_KEY = 'sumatif_uh';
export const LEGACY_SUMMATIVE_UH_KEY = '__sumatif_uh__';
export const DEFAULT_UH_COLUMNS = ['UH 1', 'UH 2'];

export interface School {
  id: string;
  name: string;
  npsn?: string;
  educationLevel: EducationLevel;
  address?: string;
  city?: string;
  status: 'active' | 'inactive';
  adminUid?: string;
  adminName?: string;
  adminEmail?: string;
  createdAt: string;
  updatedAt: string;
}

export interface OfficialScheduleFile {
  id: string;
  schoolId: string;
  title: string;
  academicYear: string;
  semester: Semester;
  fileName: string;
  mimeType: string;
  fileSize: number;
  storageMode: 'firebase_storage' | 'firestore_inline' | 'firestore_chunked' | 'indexeddb';
  storagePath?: string;
  downloadUrl?: string;
  dataUrl?: string;
  localFileId?: string;
  chunkCount?: number;
  isPublished: boolean;
  uploadedByUid: string;
  uploadedByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface MasterClass {
  id: string;
  schoolId?: string;
  name: string;
  academicYear: string;
  semester: Semester;
  educationLevel: EducationLevel;
  homeroomTeacher?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MasterStudent {
  id: string;
  schoolId?: string;
  masterClassId: string;
  nis: string;
  name: string;
  gender: Gender;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BkCase {
  id: string;
  schoolId?: string;
  studentId: string;
  studentName: string;
  studentNis: string;
  classId: string;
  className: string;
  counselorUid: string;
  counselorName: string;
  date: string; // YYYY-MM-DD
  category: BkCaseCategory;
  notes: string;
  followUpAction: string;
  status: BkCaseStatus;
  createdAt: string;
  updatedAt: string;
}

export interface SchoolClass {
  id: string;
  ownerId: string;
  schoolId?: string;
  masterClassId?: string;
  name: string;
  academicYear: string;
  semester: Semester;
  educationLevel: EducationLevel;
  subject: string;
  teacherName?: string;
  kktp: number;
  weights: GradeWeights;
  createdAt: string;
  updatedAt: string;
}

export interface Student {
  id: string;
  ownerId: string;
  classId: string;
  masterStudentId?: string;
  nis: string;
  name: string;
  gender: Gender;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LearningMaterial {
  id: string;
  ownerId: string;
  schoolId: string;
  name: string;
  subject: string;
  phase: string;
  classId?: string;
  className?: string;
  academicYear: string;
  semester?: Semester;
  description?: string;
  createdAt: string;
  updatedAt: string;
}

export interface LearningObjective {
  id: string;
  ownerId: string;
  classId: string;
  code: string;
  description: string;
  weight: number;
  formativeColumns: string[];
  summativeColumns: string[];
  // Optional Administrasi Guru curriculum fields (backward-compatible)
  cpId?: string;
  subject?: string;
  phase?: string;
  academicYear?: string;
  semester?: Semester;
  material?: string;
  materialIds?: string[]; // Many-to-many link to LearningMaterial.id without duplicating TPs
  indicators?: string;
  timeAllocation?: number; // JP
  sequence?: number;
  createdAt: string;
  updatedAt: string;
}

export interface AttendanceSheet {
  id: string;
  ownerId: string;
  classId: string;
  date: string; // YYYY-MM-DD
  records: Record<string, AttendanceCode>;
  notes: Record<string, string>;
  createdAt: string;
  updatedAt: string;
}

export interface TpScoreEntry {
  formative: Record<string, number | null>;
  summative: Record<string, number | null>;
}

export interface StudentGrade {
  id: string;
  ownerId: string;
  classId: string;
  studentId: string;
  tpScores: Record<string, TpScoreEntry>;
  sts?: number | null;
  sas?: number | null;
  updatedAt: string;
}

export interface TeachingJournal {
  id: string;
  ownerId: string;
  classId: string;
  date: string;
  period?: string;
  topic: string;
  tpIds: string[];
  method?: string;
  summary?: string;
  obstacles?: string;
  reflectionGood?: string;
  reflectionChallenge?: string;
  reflectionFeedback?: string;
  followUp?: string;
  status: JournalStatus;
  resourceLink?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorName: string;
  action: string;
  target?: string;
  details?: string;
  createdAt: string;
}

export type AdminDocStatus =
  | 'not_created'
  | 'draft'
  | 'review'
  | 'final'
  | 'needs_update';

export type CalendarEventCategory =
  | 'libur'
  | 'kegiatan_sekolah'
  | 'asesmen'
  | 'ujian'
  | 'kegiatan_khusus'
  | 'pribadi';

export type CalendarDetailCategory =
  | 'hari_belajar_efektif'
  | 'libur_nasional'
  | 'libur_keagamaan'
  | 'libur_daerah'
  | 'libur_sekolah'
  | 'asesmen'
  | 'ujian'
  | 'kegiatan_sekolah'
  | 'pembagian_rapor'
  | 'kegiatan_lainnya';

export type CalendarAnalysisStatus =
  | 'not_uploaded'
  | 'processing'
  | 'analyzed'
  | 'needs_verification'
  | 'awaiting_approval'
  | 'approved'
  | 'rejected'
  | 'superseded';

export type CalendarImpactLevel = 'none' | 'partial' | 'full';
export type CalendarVerificationStatus =
  | 'ok'
  | 'needs_verification'
  | 'conflict'
  | 'approved'
  | 'rejected';

export interface CalendarExtractedEvent {
  id: string;
  name: string;
  startDate: string; // YYYY-MM-DD or '' if unreadable
  endDate: string; // YYYY-MM-DD or '' if unreadable
  category: CalendarDetailCategory;
  description?: string;
  semester: 'Ganjil' | 'Genap' | 'Tahunan';
  sourcePage: number; // 1-indexed page or sheet number; 0 if unknown
  sourceQuote?: string;
  confidence: number; // 0..1
  impactLevel: CalendarImpactLevel;
  partialJpRatio?: number; // e.g. 0.5 means 50% JP reduced on partial day
  verificationStatus: CalendarVerificationStatus;
  adminNote?: string;
}

export interface CalendarCalculationConfig {
  schoolDays: number[]; // ISO weekdays 1=Mon..7=Sun
  jpPerDay: Record<string, number>; // key '1'..'7' -> JP count
  jpDurationMinutes: number; // e.g. 40
  dailyHours?: Record<string, string>; // key '1'..'7' -> e.g. '07:00-13:20'
  weekendHolidayPolicy: 'ignore' | 'flag_only';
  partialDayPolicy: 'keep_full' | 'reduce_half' | 'custom_ratio';
  partialWeekPolicy: 'count_as_partial' | 'proportional_threshold';
  schoolActivityPolicy: 'effective' | 'non_effective' | 'by_event_flag';
  notes?: string;
}

export interface CalendarConflictItem {
  id: string;
  message: string;
  eventIds: string[];
  sourcePage?: number;
}

export interface CalendarSemesterSpan {
  semester: Semester;
  startDate: string;
  endDate: string;
}

export interface CalendarAnalysisRecord {
  id: string;
  schoolId: string;
  schoolName: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  fileExt: string;
  storageMode: 'firebase_storage' | 'indexeddb';
  storagePath?: string;
  downloadUrl?: string;
  localFileId?: string;
  pageCount?: number;
  uploadedByUid: string;
  uploadedByName: string;
  uploadedAt: string;
  // Extracted document identity
  issuerName?: string;
  region?: string;
  academicYear: string;
  semesterScope: 'Ganjil' | 'Genap' | 'Tahunan';
  schoolYearStart?: string;
  schoolYearEnd?: string;
  semesterSpans: CalendarSemesterSpan[];
  extractedEvents: CalendarExtractedEvent[];
  conflicts: CalendarConflictItem[];
  warnings: string[];
  rawAiSummary?: string;
  calcConfig: CalendarCalculationConfig;
  // Review & approval state
  analysisStatus: CalendarAnalysisStatus;
  reviewedByUid?: string;
  reviewedByName?: string;
  reviewedAt?: string;
  approvedByUid?: string;
  approvedByName?: string;
  approvedAt?: string;
  rejectionNote?: string;
  revisionNote?: string;
  version: number;
  previousCalendarId?: string;
  linkedCalendarId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  category: CalendarEventCategory;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  affectsEffectiveWeek: boolean;
  description?: string;
  // Optional AI Calendar Analyzer provenance fields
  detailCategory?: CalendarDetailCategory;
  impactLevel?: CalendarImpactLevel;
  partialJpRatio?: number;
  sourcePage?: number;
  confidence?: number;
  verificationStatus?: CalendarVerificationStatus;
}

export interface SchoolCalendar {
  id: string;
  schoolId: string;
  schoolName: string;
  academicYear: string;
  semester: Semester;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  schoolDays: number[]; // 1=Mon..7=Sun (ISO weekday)
  status: 'draft' | 'published';
  version: number;
  changeSummary?: string;
  events: CalendarEvent[];
  updatedByUid: string;
  updatedByName: string;
  // Optional AI Calendar Analyzer & approval audit fields
  approvalStatus?: CalendarAnalysisStatus;
  approvedByUid?: string;
  approvedByName?: string;
  approvedAt?: string;
  analysisId?: string;
  sourceFileName?: string;
  calcConfig?: CalendarCalculationConfig;
  createdAt: string;
  updatedAt: string;
}

export interface TeacherCalendarEvent {
  id: string;
  ownerId: string;
  schoolId: string;
  academicYear: string;
  semester: Semester;
  title: string;
  category: CalendarEventCategory;
  startDate: string;
  endDate: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
}

export interface EffectiveWeekMonthOverride {
  monthKey: string; // YYYY-MM
  manualIneffectiveWeeks?: number | null;
  manualEffectiveWeeks?: number | null;
  note?: string;
}

export interface EffectiveWeekPlan {
  id: string;
  ownerId: string;
  schoolId: string;
  calendarId?: string;
  calendarVersion: number;
  academicYear: string;
  semester: Semester;
  subject: string;
  gradeLevel?: string;
  phase?: string;
  jpPerWeek: number;
  meetingsPerWeek: number;
  calculationMode?: 'week_based' | 'day_based';
  schoolDays: number[];
  monthOverrides: EffectiveWeekMonthOverride[];
  status: AdminDocStatus;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AtpTpAllocation {
  jp: number;
  month?: string; // e.g. '2026-07' or 'Juli'
  weekLabel?: string; // e.g. 'Minggu 1–2'
  notes?: string;
}

export interface CurriculumPlan {
  id: string;
  ownerId: string;
  schoolId: string;
  planType: 'cp' | 'atp';
  subject: string;
  phase: string;
  classId?: string;
  academicYear: string;
  semester: Semester;
  // CP fields
  element?: string;
  description?: string;
  sourceReference?: string;
  // ATP fields (references LearningObjective IDs — never duplicates TP objects!)
  title?: string;
  cpId?: string;
  tpIds?: string[];
  tpAllocations?: Record<string, AtpTpAllocation>;
  calendarVersion?: number;
  status: AdminDocStatus;
  version: number;
  isArchived?: boolean;
  createdAt: string;
  updatedAt: string;
}

export type RpmModelKey =
  | 'PBL'
  | 'PjBL'
  | 'Discovery Learning'
  | 'Inquiry Learning'
  | 'Cooperative Learning'
  | 'CTL'
  | 'Direct Instruction'
  | 'Lainnya';

export type RpmModuleKey =
  | 'identity'
  | 'design'
  | 'experience'
  | 'assessment'
  | 'lkpd'
  | 'rubric'
  | 'alignment';

export interface RpmAtpLink {
  id: string;
  label: string;
  element?: string;
  tpCodes?: string[];
  estimatedJp?: number;
}

export interface RpmLearningDesign {
  selectedModel: RpmModelKey;
  customModelName?: string;
  modelFitStatus?: 'sesuai' | 'perlu_penyesuaian';
  modelRationale?: string;
  modelWarning?: string;
  suggestedAlternativeModel?: string;
  pedagogicalStrategy?: string;
  methodDetail?: string;
  partnership?: string;
  learningEnvironment?: string;
  digitalUtilization?: string;
  mediaResources?: string;
  differentiation?: string;
  essentialQuestions?: string;
  initialKnowledge?: string;
  recommendedDimensions?: string[];
  dimensionRecommendationReason?: string;
  atpSteps?: RpmAtpLink[];
  cpTextSnapshot?: string;
}

export interface RpmActivityStep {
  id: string;
  syntaxLabel: string;
  teacherActivity: string;
  studentActivity: string;
  mediaResource: string;
  durationMinutes: number;
  tpLink: string;
  assessmentLink: string;
  principleTag: 'Mindful' | 'Meaningful' | 'Joyful' | 'Mindful & Meaningful' | 'Meaningful & Joyful' | 'Mindful & Joyful';
  specialNote?: string;
}

export interface RpmPhaseBlock {
  title: string;
  subtitle: string;
  principleFocus: string;
  steps: RpmActivityStep[];
}

export interface RpmMeetingExperience {
  meetingNumber: number;
  title?: string;
  focusTp?: string;
  targetMinutes?: number;
  memahami: RpmPhaseBlock;
  mengaplikasi: RpmPhaseBlock;
  merefleksi: RpmPhaseBlock;
}

export interface RpmLearningExperience {
  memahami: RpmPhaseBlock;
  mengaplikasi: RpmPhaseBlock;
  merefleksi: RpmPhaseBlock;
  meetingExperiences?: RpmMeetingExperience[];
  teacherReflection?: string;
  remedialEnrichment?: string;
}

export interface RpmTpElementAnalysis {
  tpCode: string;
  tpDescription: string;
  competency: string;
  materialObject: string;
  activityType: string;
  expectedProductOrPerformance: string;
  indicators: string[];
  recommendedSummativeType: string;
}

export interface RpmAtpKeywordAnalysis {
  atpNumber: number;
  atpLabel: string;
  linkedTpCodes?: string[];
  keywords: string[];
  cognitiveAction: string;
  alignedAssessmentFocus: string;
  recommendedInstrument: string;
}

export interface RpmDiagnosticQuestion {
  question: string;
  purpose: string;
  observedAspect: string;
  interpretation: string;
  atpKeywordFocus?: string;
}

export interface RpmFormativeObservation {
  aspect: string;
  indicator: string;
  technique: string;
  evidenceExample: string;
  followUpAction: string;
  atpKeywordFocus?: string;
}

export interface RpmAssessmentModule {
  tpAnalyses: RpmTpElementAnalysis[];
  atpAnalyses?: RpmAtpKeywordAnalysis[];
  diagnostic: {
    summary: string;
    questions: RpmDiagnosticQuestion[];
  };
  formative: {
    summary: string;
    technique: string;
    observations: RpmFormativeObservation[];
  };
  summative: {
    alignedType: string;
    rationale: string;
    instrumentTitle: string;
    instructions: string;
    tasks: string[];
    expectedProduct: string;
    answerKeyOrCriteria: string;
  };
}

export interface RpmLkpdModule {
  meetingNumber?: number;
  activityFormat?: string;
  approach?: string;
  estimatedMinutes?: number;
  teacherGuidance?: string;
  creativeWorkspacePrompt?: string;
  title: string;
  subtitle?: string;
  objective: string;
  studentInstructions: string[];
  toolsAndMaterials: string[];
  stimulusText: string;
  activitySteps: string[];
  tasks: Array<{
    number: number;
    cognitiveLevel?: string;
    prompt: string;
    responseHint?: string;
    answerSpace?: string;
    successNote?: string;
  }>;
  workspaceTable: {
    title: string;
    columns: string[];
    rows: Array<{ cells: string[] } | string[]>;
  };
  successCriteria?: string[];
  scaffoldingHint?: string;
  qualityChecklist?: string[];
  expectedProduct: string;
  studentReflection: string[];
  meetingLkpds?: RpmLkpdModule[];
}

export interface RpmRubricCriterion {
  id: string;
  aspect: string;
  indicator: string;
  tpLink: string;
  weightPercent: number;
  level1: string;
  level2: string;
  level3: string;
  level4: string;
}

export interface RpmRubricModule {
  scoreFormulaNote: string;
  lkpdRubricTitle: string;
  lkpdCriteria: RpmRubricCriterion[];
  includePresentationRubric: boolean;
  presentationRationale: string;
  presentationCriteria: RpmRubricCriterion[];
  teacherScoringNotes?: string;
}

export interface RpmAlignmentItem {
  dimension: string;
  sourceRef: string;
  targetRef: string;
  status: 'Sesuai' | 'Perlu perbaikan' | 'Belum terukur';
  finding: string;
  recommendation: string;
}

export interface RpmAlignmentReport {
  overallStatus: 'Sesuai' | 'Perlu perbaikan' | 'Belum terukur';
  overallScorePercent: number;
  summary: string;
  checks: RpmAlignmentItem[];
  checkedAt: string;
  engine?: 'ai' | 'local';
}

export interface RpmModuleHistoryEntry {
  id: string;
  savedAt: string;
  label: string;
  engine?: 'ai' | 'manual' | 'local';
  snapshot: unknown;
}

export interface RpmModuleMeta {
  updatedAt?: string;
  engine?: 'ai' | 'manual' | 'local';
  history?: RpmModuleHistoryEntry[];
}

export type RpmStimulusType = 'text' | 'image' | 'chart' | 'comic';
export type RpmStimulusChartType = 'bar' | 'line' | 'pie';

export interface RpmStimulusChartPoint {
  label: string;
  value: number;
  color?: string;
}

export interface RpmStimulusChartData {
  chartType: RpmStimulusChartType;
  title?: string;
  subtitle?: string;
  xLabel?: string;
  yLabel?: string;
  unit?: string;
  source?: string;
  points: RpmStimulusChartPoint[];
}

export interface RpmStimulusComicDialogue {
  speaker: string;
  text: string;
}

export interface RpmStimulusComicPanel {
  panelNumber: number;
  setting: string;
  characters: string;
  visualDescription: string;
  imageDataUrl?: string;
  caption?: string;
  dialogue: RpmStimulusComicDialogue[];
  bgColor?: string;
}

export interface RpmStimulusComicData {
  title?: string;
  style?: string;
  panels: RpmStimulusComicPanel[];
}

export interface RpmStimulus {
  type?: RpmStimulusType;
  title: string;
  brief: string;
  content: string;
  imageDataUrl?: string;
  imageAlt?: string;
  chartData?: RpmStimulusChartData;
  comicData?: RpmStimulusComicData;
  updatedAt?: string;
  engine?: 'ai' | 'manual';
}

export interface RpmMeetingScheduleItem {
  meetingNumber: number;
  jp: number;
  minutesPerJp: number;
  targetMinutes: number;
}

export interface RpmModularData {
  workflowStatus?: 'draf' | 'sedang_ai' | 'siap_tinjau' | 'disetujui' | 'perlu_revisi';
  approvedAt?: string;
  materialDescription?: string;
  teacherNip?: string;
  schoolName?: string;
  teacherName?: string;
  effectiveWeeksRef?: string;
  jpPerMeeting?: number;
  meetingSchedules?: RpmMeetingScheduleItem[];
  stimulus?: RpmStimulus;
  learningDesign?: RpmLearningDesign;
  learningExperience?: RpmLearningExperience;
  assessmentModule?: RpmAssessmentModule;
  lkpd?: RpmLkpdModule;
  rubric?: RpmRubricModule;
  alignmentReport?: RpmAlignmentReport;
  moduleMeta?: Partial<Record<RpmModuleKey, RpmModuleMeta>>;
  printPackage?: 'rpp_only' | 'rpp_lkpd' | 'rpp_assessment' | 'full_package';
}

export interface LessonPlan {
  id: string;
  ownerId: string;
  schoolId: string;
  title: string;
  subject: string;
  phase: string;
  classId?: string;
  className?: string;
  academicYear: string;
  semester: Semester;
  planScope: 'meeting' | 'unit' | 'semester';
  meetingNumber?: string;
  unitName?: string;
  element?: string;
  materialIds?: string[];
  materialNames?: string[];
  jpCount?: number;
  minutesPerJp?: number;
  totalMinutes?: number;
  graduateDimensions?: string[];
  timeAllocation: string;
  meetingCount: number;
  cpId?: string;
  atpId?: string;
  tpIds: string[];
  // 18 Editable Modular RPP Sections (kept synced for backward compatibility & archive)
  initialKnowledge?: string;
  p5Profile?: string;
  learningModel?: string;
  method?: string;
  media?: string;
  sources?: string;
  essentialQuestions?: string;
  openingActivity?: string;
  coreActivity?: string;
  closingActivity?: string;
  differentiation?: string;
  assessment?: string;
  reflection?: string;
  remedialEnrichment?: string;
  attachments?: string;
  notes?: string;
  // Structured RPM/RPP Modular Generator data (native Firestore map)
  rpmData?: RpmModularData;
  // School Google Drive Modular RPP storage linkage
  driveFileId?: string;
  driveFolderId?: string;
  driveWebViewLink?: string;
  driveSyncedAt?: string;
  driveSyncStatus?: 'synced' | 'pending_drive' | 'error';
  driveChecksumSha256?: string;
  storageMode?: 'google_drive' | 'hybrid' | 'firebase';
  status: AdminDocStatus;
  calendarVersion?: number;
  version: number;
  isArchived?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ScheduleSlot {
  id: string;
  dayOfWeek: number; // 1=Senin .. 6=Sabtu
  periodLabel: string; // e.g. 'Jam 1–2'
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  subject: string;
  className: string;
  teacherName?: string;
  room?: string;
  jp: number;
}

export interface TeachingSchedule {
  id: string;
  ownerId: string;
  schoolId: string;
  isOfficial: boolean;
  academicYear: string;
  semester: Semester;
  title: string;
  breakTimes?: string;
  slots: ScheduleSlot[];
  status: AdminDocStatus;
  sourceFileName?: string;
  aiSummary?: string;
  publishedAt?: string;
  publishedByName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ScheduleAnalysisResult {
  title: string;
  academicYear: string;
  semester: Semester;
  breakTimes: string;
  summary: string;
  warnings: string[];
  slots: ScheduleSlot[];
  detectedClasses: string[];
  detectedTeachers: string[];
}

export interface DocumentTemplate {
  id: string;
  ownerId: string;
  schoolId: string;
  isOfficial: boolean;
  docType: 'cp' | 'atp' | 'rpp' | 'jadwal';
  name: string;
  description?: string;
  contentJson: string; // JSON string payload capped in rules
  createdAt: string;
  updatedAt: string;
}

export interface AdminArchiveItem {
  id: string;
  ownerId: string;
  schoolId: string;
  docType: 'kalender' | 'minggu_efektif' | 'cp' | 'atp' | 'rpp' | 'jadwal';
  docId: string;
  title: string;
  academicYear: string;
  semester: Semester;
  subject?: string;
  status: AdminDocStatus;
  archivedAt: string;
  snapshotJson: string;
}

export interface DocumentRevision {
  id: string;
  ownerId: string;
  schoolId: string;
  docType: 'kalender' | 'minggu_efektif' | 'cp' | 'atp' | 'rpp' | 'jadwal';
  docId: string;
  version: number;
  summary: string;
  changedByUid: string;
  changedByName: string;
  createdAt: string;
  snapshotJson?: string;
}

// ===== AI TP–ATP Mapper Types (references existing LearningObjective IDs) =====
export type TpMappingConfidence = 'tinggi' | 'sedang' | 'rendah';
export type TpMappingVerificationStatus =
  | 'unmapped'
  | 'pending'
  | 'approved'
  | 'not_relevant'
  | 'ignored'
  | 'needs_revision';

export type TpMappingIssueType =
  | 'unmapped'
  | 'possible_wrong_element'
  | 'too_general'
  | 'dual_competency'
  | 'overlap'
  | 'duplicate'
  | 'weak_cp_link'
  | 'element_empty'
  | 'imbalanced_distribution';

export interface CurriculumElementItem {
  id: string;
  name: string;
  description: string;
  cpExcerpt?: string;
  order: number;
}

export interface TpMappingIssue {
  type: TpMappingIssueType;
  severity: 'info' | 'warning';
  message: string;
  relatedTpIds?: string[];
}

export interface TpElementMapping {
  tpId: string; // Exact existing LearningObjective.id — NEVER mutated or replaced
  tpCode: string;
  tpDescription: string;
  primaryElementId: string; // Empty string if unmapped
  aiRecommendedElementId?: string;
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
  verificationStatus: TpMappingVerificationStatus;
  isManualOverride: boolean;
  teacherNote?: string;
  issues: TpMappingIssue[];
  analyzedAt?: string;
}

export interface MappingDiagnosticItem {
  id: string;
  type: TpMappingIssueType;
  severity: 'info' | 'warning';
  message: string;
  elementId?: string;
  tpIds?: string[];
}

export interface GeneratedAtpItem {
  id: string;
  order: number;
  elementId: string;
  elementName: string;
  sourceTpIds: string[]; // Existing LearningObjective.id references
  sourceTpCodes: string[];
  formulation: string;
  pedagogicalRationale?: string;
  crossElementLink?: string;
  estimatedJp?: number;
  teacherNote?: string;
  isManualEdit: boolean;
  isLocked: boolean;
  status: 'draft' | 'approved';
}

export interface AtpValidationCheck {
  key: string;
  label: string;
  status: 'ok' | 'warning';
  detail: string;
}

export interface AtpValidationReport {
  checkedAt: string;
  summary: string;
  checks: AtpValidationCheck[];
  recommendations: string[];
}

export interface AtpGenerationSettings {
  scope: string; // 'all' or specific CurriculumElementItem.id
  depthLevel: 'ringkas' | 'standar' | 'mendalam';
  languageStyle: 'sederhana' | 'formal_akademik' | 'operasional';
}

export interface TpAtpRevisionEntry {
  version: number;
  summary: string;
  at: string;
  by: string;
}

export type TpAtpWorkflowStatus =
  | 'draft'
  | 'analyzed'
  | 'verified'
  | 'atp_ready'
  | 'approved';

export interface CpTpAtpMatrixRow {
  id: string;
  element: string;
  cpText: string;
  materialIds: string[];
  materialNames?: string[];
  /** Existing LearningObjective.id values included in this row (never duplicated/mutated). */
  selectedTpIds: string[];
  /** Manual exclusion IDs so auto-sync keeps newly linked TPs checked by default while remembering teacher unchecks. */
  excludedTpIds?: string[];
  /** Natural, process-oriented ATP steps (without leading numbering). */
  atpSteps: string[];
  /** Timestamp of the last AI element-relevance filter run on this row's TPs. */
  aiFilteredAt?: string;
  /** Short AI summary explaining how many TPs matched the row's element. */
  aiFilterSummary?: string;
  /** Per-TP concise AI rationale (keyed by existing LearningObjective.id). */
  aiTpReasons?: Record<string, string>;
  updatedAt: string;
}

export interface TpAtpMappingDoc {
  id: string;
  ownerId: string;
  schoolId: string;
  subject: string;
  phase: string;
  classId?: string;
  className?: string;
  academicYear: string;
  semester: Semester;
  curriculumName: string;
  materialId?: string; // Links directly to LearningMaterial.id
  materialName?: string;
  materialDescription?: string;
  cpId?: string;
  cpText: string;
  cpSourceReference?: string;
  elements: CurriculumElementItem[];
  tpMappings: TpElementMapping[];
  mappingDiagnostics: MappingDiagnosticItem[];
  atpItems: GeneratedAtpItem[];
  atpSettings: AtpGenerationSettings;
  atpValidation?: AtpValidationReport;
  /** Row-by-row 5-column CP–TP–ATP matrix table (ELEMEN | CP | MATERI ESENSIAL | TP | ATP). */
  matrixRows?: CpTpAtpMatrixRow[];
  linkedAtpId?: string;
  status: TpAtpWorkflowStatus;
  version: number;
  history: TpAtpRevisionEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface AppDataSnapshot {
  users: UserProfile[];
  settings: GlobalSettings;
  masterClasses: MasterClass[];
  masterStudents: MasterStudent[];
  classes: SchoolClass[];
  students: Student[];
  learningObjectives: LearningObjective[];
  attendance: AttendanceSheet[];
  grades: StudentGrade[];
  journals: TeachingJournal[];
  bkCases: BkCase[];
  auditLogs: AuditLog[];
  // Administrasi Guru collections (optional for backward compatibility)
  schoolCalendars?: SchoolCalendar[];
  calendarAnalyses?: CalendarAnalysisRecord[];
  teacherCalendarEvents?: TeacherCalendarEvent[];
  effectiveWeeks?: EffectiveWeekPlan[];
  curriculumPlans?: CurriculumPlan[];
  lessonPlans?: LessonPlan[];
  teachingSchedules?: TeachingSchedule[];
  officialScheduleFiles?: OfficialScheduleFile[];
  schools?: School[];
  documentTemplates?: DocumentTemplate[];
  adminArchives?: AdminArchiveItem[];
  documentRevisions?: DocumentRevision[];
  tpAtpMappings?: TpAtpMappingDoc[];
  learningMaterials?: LearningMaterial[];
  protaPromesConfigs?: ProtaPromesCloudRecord[];
}

export interface ProtaPromesCloudRecord {
  id: string;
  ownerId: string;
  schoolId: string;
  academicYear: string;
  subject: string;
  gradeLevel: string;
  phase: string;
  matrixConfigJson: string;
  promesOverridesJson: string;
  notes?: string;
  updatedAt: string;
}

export type NavTab =
  | 'dashboard'
  | 'classes'
  | 'attendance'
  | 'grades'
  | 'journals'
  | 'bk'
  | 'settings'
  | 'administrasi'
  | 'rapot'
  | 'cetak'
  | 'save_data'
  | 'storage_summary'
  | 'reset_data'
  | 'admin';

export interface PrintOptions {
  docType: PrintDocType;
  orientation: 'portrait' | 'landscape';
  marginTop: number;
  marginBottom: number;
  marginLeft: number;
  marginRight: number;
  scale: number; // 75 to 110
  autoFit: boolean;
  showLetterhead: boolean;
  showSignatures: boolean;
  showPageNumbers: boolean;
  headerColor: string;
}

export const ADMIN_EMAIL = 'indrakusuma07@guru.smp.belajar.id';
export const DEFAULT_SCHOOL_ID = 'school_default';

export function isSuperAdminEmail(email?: string | null): boolean {
  return (email || '').trim().toLowerCase() === ADMIN_EMAIL.toLowerCase();
}

export function isSuperAdminUser(user?: Pick<UserProfile, 'email'> | null): boolean {
  return isSuperAdminEmail(user?.email);
}

export const DEFAULT_LETTERHEAD: LetterheadConfig = {
  agencyName: 'DINAS PENDIDIKAN DAN KEBUDAYAAN',
  schoolName: 'SMP NEGERI 1 NUSANTARA',
  address: 'Jl. Pendidikan Raya No. 45, Kota Bandung, Jawa Barat 40115',
  phone: '(022) 420-1234',
  email: 'info@smpn1nusantara.sch.id',
  city: 'Bandung',
  headmasterName: 'Drs. Hendra Wijaya, M.Pd.',
  headmasterNip: '19690412 199403 1 007',
  teacherName: 'Indra Kusuma, M.Pd.',
  teacherNip: '19870518 201101 1 003',
};

export const DEFAULT_GLOBAL_SETTINGS: GlobalSettings = {
  registrationMode: 'approval',
  defaultFormativeWeight: 40,
  defaultSummativeWeight: 60,
  defaultKktp: 75,
  announcement:
    'Batas akhir unggah nilai Sumatif Akhir Semester (SAS) dan cetak rekap administrasi F4 adalah tanggal 20 Desember 2026.',
  defaultAgencyName: DEFAULT_LETTERHEAD.agencyName,
  defaultSchoolName: DEFAULT_LETTERHEAD.schoolName,
  defaultAddress: DEFAULT_LETTERHEAD.address,
  developerName: 'Indra Kusuma, M.Pd.',
  developerRole: 'Guru & Pengembang Aplikasi',
  developerSchool: 'SMP Negeri 1 Nusantara',
  developerEmail: ADMIN_EMAIL,
  developerPhone: '0812-3456-7890',
  developerWebsite: 'https://smpntigagangga-hub.github.io/EduLog-Pro/',
  developerBio:
    'Berdedikasi menghadirkan perangkat administrasi pendidikan digital yang praktis, rapi, dan ramah digunakan oleh guru di seluruh Indonesia.',
  developerPhotoUrl: '',
  updatedAt: new Date().toISOString(),
};

export interface HeroSlide {
  id: string;
  imageDataUrl: string;
  caption?: string;
}

export interface PublicHeroConfig {
  slides: HeroSlide[];
  updatedAt: string;
}

export interface PublicDeveloperProfile {
  defaultSchoolName?: string;
  developerName?: string;
  developerRole?: string;
  developerSchool?: string;
  developerEmail?: string;
  developerPhone?: string;
  developerWebsite?: string;
  developerBio?: string;
  developerPhotoUrl?: string;
  updatedAt: string;
}

export const extractPublicDeveloperProfile = (
  settings: GlobalSettings,
): PublicDeveloperProfile => ({
  defaultSchoolName: (settings.defaultSchoolName ?? '').trim().slice(0, 200),
  developerName: (settings.developerName ?? '').trim().slice(0, 120),
  developerRole: (settings.developerRole ?? '').trim().slice(0, 120),
  developerSchool: (settings.developerSchool ?? '').trim().slice(0, 160),
  developerEmail: (settings.developerEmail ?? '').trim().slice(0, 254),
  developerPhone: (settings.developerPhone ?? '').trim().slice(0, 40),
  developerWebsite: (settings.developerWebsite ?? '').trim().slice(0, 300),
  developerBio: (settings.developerBio ?? '').trim().slice(0, 600),
  developerPhotoUrl: (settings.developerPhotoUrl ?? '').trim(),
  updatedAt: settings.updatedAt || new Date().toISOString(),
});

export const MAX_DEVELOPER_PHOTO_DATA_URL_LENGTH = 120000;
export const MAX_HERO_SLIDES = 6;
export const MAX_HERO_SLIDE_DATA_URL_LENGTH = 110000;
export const HERO_SLIDE_INTERVAL_MS = 5000;

export const isSafeUrl = (url?: string): boolean => {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
};

export const isSafeImageSrc = (src?: string): boolean => {
  if (!src) return false;
  const trimmed = src.trim();
  if (!trimmed) return false;
  if (isSafeUrl(trimmed)) return true;
  if (trimmed.length > MAX_DEVELOPER_PHOTO_DATA_URL_LENGTH) return false;
  return /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed);
};

export const isImageDataUrl = (src?: string): boolean => {
  if (!src) return false;
  return /^data:image\/(jpeg|png|webp);base64,/.test(src.trim());
};

export const createSafeId = (prefix: string): string => {
  const rand = Math.random().toString(36).slice(2, 8);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '_');
};

export const formatDateIndo = (ymd: string): string => {
  if (!ymd || ymd.length < 10) return ymd || '-';
  const months = [
    'Januari',
    'Februari',
    'Maret',
    'April',
    'Mei',
    'Juni',
    'Juli',
    'Agustus',
    'September',
    'Oktober',
    'November',
    'Desember',
  ];
  const [y, m, d] = ymd.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return ymd;
  return `${d} ${months[m - 1] ?? ''} ${y}`;
};

export const getTodayYmd = (): string => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

// =====================================================================
// HYBRID STORAGE SYSTEM (Firebase + Google Drive Sekolah + IndexedDB)
// =====================================================================

export const EDULOG_APP_VERSION = '2.5.0';
export const EDULOG_SCHEMA_VERSION = '2026.1';
export const SCHOOL_DRIVE_ROOT_FOLDER = 'EDULOG_PRO_SMPN_3_GANGGA';
export const SCHOOL_BACKUP_TIMEZONE = 'Asia/Makassar';

export const SCHOOL_DRIVE_SUBFOLDERS = [
  '00_SYSTEM',
  '01_DATA_PENGGUNA',
  '02_DATA_PEMBELAJARAN',
  '03_ADMINISTRASI_GURU',
  '04_PENILAIAN_RAPOR',
  '05_DOKUMEN_LAMPIRAN',
  '06_BACKUP_HARIAN',
  '07_BACKUP_MINGGUAN',
  '08_BACKUP_BULANAN',
  '09_LOG_SINKRONISASI',
] as const;

export type SchoolDriveSubfolderName = (typeof SCHOOL_DRIVE_SUBFOLDERS)[number];

export interface DriveFolderMap {
  rootFolderId: string;
  rootFolderName: string;
  subfolders: Partial<Record<SchoolDriveSubfolderName, string>>;
  initializedAt: string;
}

export type SyncOperationStatus =
  | 'local_only'
  | 'queued'
  | 'sending'
  | 'synced'
  | 'conflict'
  | 'failed';

export type HybridOperationType = 'create' | 'update' | 'delete';

export type HybridStorageTarget = 'indexeddb' | 'firebase' | 'google_drive' | 'local_file';

export type HybridBackupType = 'manual' | 'daily' | 'weekly' | 'monthly' | 'pre_restore';

export type HybridBackupVerificationStatus =
  | 'pending'
  | 'uploading'
  | 'verified'
  | 'failed'
  | 'incomplete';

export type HybridModuleKey =
  | 'users'
  | 'masterClasses'
  | 'masterStudents'
  | 'classes'
  | 'students'
  | 'learningMaterials'
  | 'curriculumPlans'
  | 'tpAtpMappings'
  | 'learningObjectives'
  | 'schoolCalendars'
  | 'calendarAnalyses'
  | 'teacherCalendarEvents'
  | 'effectiveWeeks'
  | 'lessonPlans'
  | 'teachingSchedules'
  | 'documentTemplates'
  | 'adminArchives'
  | 'documentRevisions'
  | 'attendance'
  | 'grades'
  | 'journals'
  | 'protaPromesConfigs'
  | 'bkCases'
  | 'auditLogs';

export const HYBRID_BACKUP_MODULES: Array<{
  key: HybridModuleKey;
  label: string;
  folder: SchoolDriveSubfolderName;
  adminOnly?: boolean;
}> = [
  { key: 'users', label: 'Data Pengguna', folder: '01_DATA_PENGGUNA', adminOnly: true },
  { key: 'masterClasses', label: 'Master Kelas', folder: '01_DATA_PENGGUNA' },
  { key: 'masterStudents', label: 'Master Siswa', folder: '01_DATA_PENGGUNA' },
  { key: 'classes', label: 'Kelas Guru', folder: '02_DATA_PEMBELAJARAN' },
  { key: 'students', label: 'Siswa Kelas', folder: '02_DATA_PEMBELAJARAN' },
  { key: 'learningMaterials', label: 'Materi Pembelajaran', folder: '02_DATA_PEMBELAJARAN' },
  { key: 'curriculumPlans', label: 'CP & ATP', folder: '03_ADMINISTRASI_GURU' },
  { key: 'tpAtpMappings', label: 'Pemetaan TP–ATP', folder: '03_ADMINISTRASI_GURU' },
  { key: 'learningObjectives', label: 'Tujuan Pembelajaran (TP)', folder: '02_DATA_PEMBELAJARAN' },
  { key: 'schoolCalendars', label: 'Kalender Pendidikan', folder: '03_ADMINISTRASI_GURU' },
  { key: 'calendarAnalyses', label: 'Analisis Kalender AI', folder: '03_ADMINISTRASI_GURU', adminOnly: true },
  { key: 'teacherCalendarEvents', label: 'Agenda Guru', folder: '03_ADMINISTRASI_GURU' },
  { key: 'effectiveWeeks', label: 'Minggu Efektif', folder: '03_ADMINISTRASI_GURU' },
  { key: 'protaPromesConfigs', label: 'Prota & Prosem (Konfigurasi & Distribusi)', folder: '03_ADMINISTRASI_GURU' },
  { key: 'lessonPlans', label: 'RPP/RPM, LKPD & Rubrik', folder: '03_ADMINISTRASI_GURU' },
  { key: 'teachingSchedules', label: 'Jadwal Mengajar', folder: '03_ADMINISTRASI_GURU' },
  { key: 'documentTemplates', label: 'Template Dokumen', folder: '05_DOKUMEN_LAMPIRAN' },
  { key: 'adminArchives', label: 'Arsip Dokumen', folder: '05_DOKUMEN_LAMPIRAN' },
  { key: 'documentRevisions', label: 'Riwayat Revisi', folder: '05_DOKUMEN_LAMPIRAN' },
  { key: 'attendance', label: 'Kehadiran Siswa', folder: '04_PENILAIAN_RAPOR' },
  { key: 'grades', label: 'Gradebook & Nilai', folder: '04_PENILAIAN_RAPOR' },
  { key: 'journals', label: 'Jurnal Mengajar', folder: '02_DATA_PEMBELAJARAN' },
  { key: 'bkCases', label: 'Kasus BK', folder: '01_DATA_PENGGUNA', adminOnly: true },
  { key: 'auditLogs', label: 'Log Audit', folder: '09_LOG_SINKRONISASI', adminOnly: true },
];

export const DEFAULT_BACKUP_MODULES: HybridModuleKey[] = HYBRID_BACKUP_MODULES.map((m) => m.key);

export interface LocalDraftRecord<T = unknown> {
  draftKey: string;
  entityId: string;
  entityType: string;
  module: string;
  userId: string;
  schoolId: string;
  payload: T;
  schemaVersion: string;
  localVersion: number;
  createdAt: string;
  updatedAt: string;
}

export interface SyncQueueItem {
  operationId: string;
  idempotencyKey: string;
  entityKey: string; // `${collection}:${entityId}`
  entityId: string;
  entityType: string;
  collectionName: string;
  module: string;
  userId: string;
  schoolId: string;
  operationType: HybridOperationType;
  payload?: Record<string, unknown>;
  baseVersion?: number;
  baseUpdatedAt?: string;
  syncStatus: SyncOperationStatus;
  retryCount: number;
  nextRetryAt?: number;
  lastError?: string;
  conflictRemoteData?: Record<string, unknown>;
  schemaVersion: string;
  createdAt: string;
  updatedAt: string;
}

export interface HybridActivityLog {
  id: string;
  timestamp: string;
  userId: string;
  userName: string;
  schoolId: string;
  module: string;
  entityId?: string;
  operationType: string;
  storageTarget: HybridStorageTarget;
  status: 'success' | 'warning' | 'error' | 'pending' | 'conflict';
  message: string;
  errorDetail?: string;
}

export interface BackupScheduleConfig {
  timezone: string; // default 'Asia/Makassar'
  dailyEnabled: boolean;
  dailyTimeWita: string; // HH:mm
  weeklyEnabled: boolean;
  weeklyDay: number; // 0 = Minggu ... 6 = Sabtu
  weeklyTimeWita: string;
  monthlyEnabled: boolean;
  monthlyDay: number; // 1..28
  monthlyTimeWita: string;
  retentionDailyDays: number;
  retentionWeeklyWeeks: number;
  retentionMonthlyMonths: number;
  notifyOnBackupError: boolean;
  notifyOnSyncConflict: boolean;
  selectedModules: HybridModuleKey[];
}

export const DEFAULT_BACKUP_SCHEDULE: BackupScheduleConfig = {
  timezone: SCHOOL_BACKUP_TIMEZONE,
  dailyEnabled: true,
  dailyTimeWita: '18:00',
  weeklyEnabled: true,
  weeklyDay: 6, // Sabtu
  weeklyTimeWita: '19:00',
  monthlyEnabled: true,
  monthlyDay: 28,
  monthlyTimeWita: '20:00',
  retentionDailyDays: 14,
  retentionWeeklyWeeks: 8,
  retentionMonthlyMonths: 12,
  notifyOnBackupError: true,
  notifyOnSyncConflict: true,
  selectedModules: DEFAULT_BACKUP_MODULES,
};

export interface SchoolBackupConfig {
  id: string; // schoolId
  schoolId: string;
  schoolName: string;
  driveConnected: boolean;
  driveAccountEmail?: string;
  driveConnectedAt?: string;
  driveConnectedByUid?: string;
  driveConnectedByName?: string;
  folderMap?: DriveFolderMap;
  rppFolderId?: string;
  rppFolderUrl?: string;
  schedule: BackupScheduleConfig;
  lastBackupAt?: string;
  lastBackupStatus?: HybridBackupVerificationStatus;
  lastBackupId?: string;
  lastSyncAt?: string;
  updatedAt: string;
  updatedByUid: string;
}

export interface BackupManifest {
  backupId: string;
  schoolId: string;
  schoolName: string;
  createdAt: string;
  createdByUid: string;
  createdByName: string;
  schemaVersion: string;
  applicationVersion: string;
  backupType: HybridBackupType;
  timezone: string;
  snapshotBoundaryIso: string;
  modules: HybridModuleKey[];
  documentCounts: Partial<Record<HybridModuleKey, number>>;
  totalDocuments: number;
  fileSizeBytes: number;
  checksumSha256: string;
  verificationStatus: HybridBackupVerificationStatus;
  verificationMessage?: string;
  storageLocation: 'google_drive' | 'local_indexeddb' | 'local_download';
  driveFolderId?: string;
  driveFileId?: string;
  driveFileName?: string;
  manifestFileId?: string;
  pinned?: boolean;
  verifiedAt?: string;
}

export interface RestoreSimulationModuleDiff {
  module: HybridModuleKey;
  label: string;
  backupCount: number;
  currentCount: number;
  toAdd: number;
  toUpdate: number;
  conflicts: number;
  unchanged: number;
}

export interface RestoreSimulationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  manifest: BackupManifest;
  diffs: RestoreSimulationModuleDiff[];
  totalToAdd: number;
  totalToUpdate: number;
  totalConflicts: number;
  totalUnchanged: number;
  checksumMatched: boolean;
  schoolIdMatched: boolean;
  schemaCompatible: boolean;
}

export const formatWitaDateTime = (iso?: string | null): string => {
  if (!iso) return '-';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return `${d.toLocaleString('id-ID', {
      timeZone: SCHOOL_BACKUP_TIMEZONE,
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })} WITA`;
  } catch {
    return iso;
  }
};
