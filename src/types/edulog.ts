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

export interface MasterClass {
  id: string;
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

export interface LearningObjective {
  id: string;
  ownerId: string;
  classId: string;
  code: string;
  description: string;
  weight: number;
  formativeColumns: string[];
  summativeColumns: string[];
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
}

export type NavTab =
  | 'dashboard'
  | 'classes'
  | 'attendance'
  | 'grades'
  | 'journals'
  | 'bk'
  | 'settings'
  | 'rapot'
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
