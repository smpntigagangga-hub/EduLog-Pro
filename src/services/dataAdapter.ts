import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { db, handleFirestoreError, OperationType, storage } from '../lib/firebase';
import {
  buildSeedTeacherData,
  createDefaultMasterData,
  createInitialSeedSnapshot,
  createSeedBkUsers,
} from '../data/seedData';
import {
  ADMIN_EMAIL,
  createSafeId,
  DEFAULT_GLOBAL_SETTINGS,
  DEFAULT_LETTERHEAD,
  DEFAULT_SCHOOL_ID,
  extractPublicDeveloperProfile,
  isSuperAdminUser,
  type AdminArchiveItem,
  type AppDataSnapshot,
  type AttendanceSheet,
  type AuditLog,
  type BkCase,
  type CalendarAnalysisRecord,
  type CurriculumPlan,
  type DocumentRevision,
  type DocumentTemplate,
  type EducationLevel,
  type EffectiveWeekPlan,
  type GlobalSettings,
  type HeroSlide,
  type LearningMaterial,
  type LearningObjective,
  type LessonPlan,
  type MasterClass,
  type MasterStudent,
  type OfficialScheduleFile,
  type ProtaPromesCloudRecord,
  type PublicDeveloperProfile,
  type PublicHeroConfig,
  type School,
  type SchoolCalendar,
  type SchoolClass,
  type Semester,
  type Student,
  type StudentGrade,
  type TeacherCalendarEvent,
  type TpAtpMappingDoc,
  type TeachingJournal,
  type TeachingSchedule,
  type UserProfile,
  type BackupManifest,
  type HybridActivityLog,
  type SchoolBackupConfig,
  MAX_HERO_SLIDES,
} from '../types/edulog';
import { resolveSchoolId } from '../utils/adminCalc';
import {
  deleteFileFromIndexedDb,
  loadFileFromIndexedDb,
  saveFileToIndexedDb,
} from '../utils/calendarFileDb';
import {
  deleteLocalDraftRecord,
  saveLocalDraftRecord,
} from './localHybridDb';

const LOCAL_STORAGE_KEY = 'edulog_pro_local_db_v1';
const DRAFT_PREFIX = 'edulog_pro_draft_';
const HERO_SLIDES_CACHE_KEY = 'edulog_hero_slides_v1';
const DEVELOPER_PROFILE_CACHE_KEY = 'edulog_developer_profile_v1';

export function loadCachedDeveloperProfile(): PublicDeveloperProfile | null {
  try {
    const raw = localStorage.getItem(DEVELOPER_PROFILE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PublicDeveloperProfile>;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.updatedAt !== 'string') return null;
    return parsed as PublicDeveloperProfile;
  } catch {
    return null;
  }
}

export function saveCachedDeveloperProfile(profile: PublicDeveloperProfile): void {
  try {
    localStorage.setItem(DEVELOPER_PROFILE_CACHE_KEY, JSON.stringify(profile));
  } catch {
    // storage full fallback
  }
}

export function mergeSettingsWithPublicDeveloper(
  base: GlobalSettings,
  dev: PublicDeveloperProfile | null,
): GlobalSettings {
  if (!dev) return base;
  return {
    ...base,
    ...(dev.defaultSchoolName !== undefined && dev.defaultSchoolName !== ''
      ? { defaultSchoolName: dev.defaultSchoolName }
      : {}),
    ...(dev.developerName !== undefined ? { developerName: dev.developerName } : {}),
    ...(dev.developerRole !== undefined ? { developerRole: dev.developerRole } : {}),
    ...(dev.developerSchool !== undefined ? { developerSchool: dev.developerSchool } : {}),
    ...(dev.developerEmail !== undefined ? { developerEmail: dev.developerEmail } : {}),
    ...(dev.developerPhone !== undefined ? { developerPhone: dev.developerPhone } : {}),
    ...(dev.developerWebsite !== undefined ? { developerWebsite: dev.developerWebsite } : {}),
    ...(dev.developerBio !== undefined ? { developerBio: dev.developerBio } : {}),
    ...(dev.developerPhotoUrl !== undefined ? { developerPhotoUrl: dev.developerPhotoUrl } : {}),
    ...(dev.updatedAt && (!base.updatedAt || dev.updatedAt > base.updatedAt)
      ? { updatedAt: dev.updatedAt }
      : {}),
  };
}

export function loadCachedHeroSlides(): HeroSlide[] {
  try {
    const raw = localStorage.getItem(HERO_SLIDES_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is HeroSlide =>
          item &&
          typeof item.id === 'string' &&
          typeof item.imageDataUrl === 'string' &&
          item.imageDataUrl.length > 0,
      )
      .slice(0, MAX_HERO_SLIDES);
  } catch {
    return [];
  }
}

export function saveCachedHeroSlides(slides: HeroSlide[]): void {
  try {
    localStorage.setItem(HERO_SLIDES_CACHE_KEY, JSON.stringify(slides.slice(0, MAX_HERO_SLIDES)));
  } catch {
    // storage full fallback
  }
}

export function loadLocalSnapshot(): AppDataSnapshot {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AppDataSnapshot;
      if (parsed && Array.isArray(parsed.users) && parsed.classes) {
        let needsSave = false;
        const defaults = createDefaultMasterData();
        if (!Array.isArray(parsed.masterClasses)) {
          parsed.masterClasses = defaults.masterClasses;
          needsSave = true;
        }
        if (!Array.isArray(parsed.masterStudents)) {
          parsed.masterStudents = defaults.masterStudents;
          needsSave = true;
        }
        if (!Array.isArray(parsed.bkCases)) {
          parsed.bkCases = defaults.bkCases;
          needsSave = true;
        }
        if (!parsed.users.some((u) => u.role === 'bk')) {
          const bkUsers = createSeedBkUsers().filter(
            (bu) => !parsed.users.some((existing) => existing.uid === bu.uid),
          );
          if (bkUsers.length > 0) {
            parsed.users = [...parsed.users, ...bkUsers];
            needsSave = true;
          }
        }
        if (!Array.isArray(parsed.schoolCalendars)) {
          parsed.schoolCalendars = [];
          needsSave = true;
        }
        if (!Array.isArray(parsed.calendarAnalyses)) {
          parsed.calendarAnalyses = [];
          needsSave = true;
        }
        if (!Array.isArray(parsed.teacherCalendarEvents)) {
          parsed.teacherCalendarEvents = [];
          needsSave = true;
        }
        if (!Array.isArray(parsed.effectiveWeeks)) {
          parsed.effectiveWeeks = [];
          needsSave = true;
        }
        if (!Array.isArray(parsed.curriculumPlans)) {
          parsed.curriculumPlans = [];
          needsSave = true;
        }
        if (!Array.isArray(parsed.lessonPlans)) {
          parsed.lessonPlans = [];
          needsSave = true;
        }
        if (!Array.isArray(parsed.teachingSchedules)) {
          parsed.teachingSchedules = [];
          needsSave = true;
        }
        if (!Array.isArray(parsed.documentTemplates)) {
          parsed.documentTemplates = [];
          needsSave = true;
        }
        if (!Array.isArray(parsed.adminArchives)) {
          parsed.adminArchives = [];
          needsSave = true;
        }
        if (!Array.isArray(parsed.documentRevisions)) {
          parsed.documentRevisions = [];
          needsSave = true;
        }
        if (!Array.isArray(parsed.tpAtpMappings)) {
          parsed.tpAtpMappings = [];
          needsSave = true;
        }
        if (!Array.isArray(parsed.learningMaterials)) {
          parsed.learningMaterials = [];
          needsSave = true;
        }
        if (!Array.isArray(parsed.protaPromesConfigs)) {
          parsed.protaPromesConfigs = [];
          needsSave = true;
        }
        if (!Array.isArray(parsed.schools)) {
          parsed.schools = [];
          needsSave = true;
        }
        if (!Array.isArray(parsed.officialScheduleFiles)) {
          parsed.officialScheduleFiles = [];
          needsSave = true;
        }
        if (needsSave) saveLocalSnapshot(parsed);
        return parsed;
      }
    }
  } catch {
    // ignore corrupt localStorage
  }
  const seed = createInitialSeedSnapshot();
  saveLocalSnapshot(seed);
  return seed;
}

export function saveLocalSnapshot(snapshot: AppDataSnapshot): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // storage full fallback
  }
}

export function resetLocalSnapshot(): AppDataSnapshot {
  const seed = createInitialSeedSnapshot();
  saveLocalSnapshot(seed);
  return seed;
}

// Offline draft auto-save helpers (sync localStorage compatibility + IndexedDB hybrid mirror)
export function saveDraft<T>(key: string, payload: T): void {
  try {
    localStorage.setItem(
      `${DRAFT_PREFIX}${key}`,
      JSON.stringify({ payload, savedAt: new Date().toISOString() }),
    );
  } catch {
    // ignore localStorage quota errors; IndexedDB mirror below handles larger payloads
  }
  const obj = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : null;
  void saveLocalDraftRecord({
    draftKey: key,
    entityId: typeof obj?.id === 'string' ? obj.id : key,
    entityType: key.startsWith('rpp_') ? 'LessonPlan' : 'Draft',
    module: key.startsWith('rpp_') ? 'RPP/RPM' : 'Administrasi',
    userId: typeof obj?.ownerId === 'string' ? obj.ownerId : 'local',
    schoolId: typeof obj?.schoolId === 'string' ? obj.schoolId : 'school_default',
    payload,
  }).catch(() => {
    // non-fatal mirror failure
  });
}

export function loadDraft<T>(key: string): { payload: T; savedAt: string } | null {
  try {
    const raw = localStorage.getItem(`${DRAFT_PREFIX}${key}`);
    if (!raw) return null;
    return JSON.parse(raw) as { payload: T; savedAt: string };
  } catch {
    return null;
  }
}

export function clearDraft(key: string): void {
  try {
    localStorage.removeItem(`${DRAFT_PREFIX}${key}`);
  } catch {
    // ignore
  }
  void deleteLocalDraftRecord(key).catch(() => {
    // non-fatal mirror delete
  });
}

// Cloud Firestore helpers
export async function fetchCloudUserProfile(uid: string): Promise<UserProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    return snap.exists() ? (snap.data() as UserProfile) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchPublicDeveloperProfile(): Promise<{
  profile: PublicDeveloperProfile | null;
  existsInCloud: boolean;
}> {
  try {
    const snap = await getDoc(doc(db, 'publicConfig', 'developer'));
    if (!snap.exists()) {
      return { profile: loadCachedDeveloperProfile(), existsInCloud: false };
    }
    const data = snap.data() as PublicDeveloperProfile;
    saveCachedDeveloperProfile(data);
    return { profile: data, existsInCloud: true };
  } catch {
    return { profile: loadCachedDeveloperProfile(), existsInCloud: false };
  }
}

export async function savePublicDeveloperProfile(
  profile: PublicDeveloperProfile,
): Promise<void> {
  const path = 'publicConfig/developer';
  try {
    await setDoc(doc(db, 'publicConfig', 'developer'), profile);
    saveCachedDeveloperProfile(profile);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchCloudGlobalSettings(): Promise<GlobalSettings> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'global'));
    if (snap.exists()) {
      const data = snap.data() as GlobalSettings;
      const dev = extractPublicDeveloperProfile(data);
      saveCachedDeveloperProfile(dev);
      return data;
    }
    return mergeSettingsWithPublicDeveloper(
      { ...DEFAULT_GLOBAL_SETTINGS },
      loadCachedDeveloperProfile(),
    );
  } catch {
    return mergeSettingsWithPublicDeveloper(
      { ...DEFAULT_GLOBAL_SETTINGS },
      loadCachedDeveloperProfile(),
    );
  }
}

export async function upsertCloudUserProfile(profile: UserProfile): Promise<void> {
  const path = `users/${profile.uid}`;
  try {
    await setDoc(doc(db, 'users', profile.uid), profile, { merge: false });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateCloudUserProfile(
  uid: string,
  patch: Partial<UserProfile>,
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), { ...patch, updatedAt: new Date().toISOString() });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveCloudGlobalSettings(settings: GlobalSettings): Promise<void> {
  const path = 'settings/global';
  const updatedAt = new Date().toISOString();
  let preservedLkpdInstruction = settings.lkpdSystemInstruction;
  if (preservedLkpdInstruction === undefined) {
    try {
      const existingSnap = await getDoc(doc(db, 'settings', 'global'));
      if (existingSnap.exists()) {
        const existingData = existingSnap.data() as Partial<GlobalSettings>;
        if (typeof existingData.lkpdSystemInstruction === 'string') {
          preservedLkpdInstruction = existingData.lkpdSystemInstruction;
        }
      }
    } catch {
      // ignore if offline
    }
  }
  const payload: GlobalSettings = {
    ...settings,
    ...(typeof preservedLkpdInstruction === 'string'
      ? { lkpdSystemInstruction: preservedLkpdInstruction.slice(0, 6000) }
      : {}),
    updatedAt,
  };
  try {
    await setDoc(doc(db, 'settings', 'global'), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
  const publicDev = extractPublicDeveloperProfile(payload);
  saveCachedDeveloperProfile(publicDev);
  try {
    await setDoc(doc(db, 'publicConfig', 'developer'), publicDev);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'publicConfig/developer');
  }
}

const LKPD_SYS_INST_CACHE_KEY = 'edulog_lkpd_sys_inst_v1';

export function loadCachedLkpdSystemInstruction(): string {
  try {
    const raw = localStorage.getItem(LKPD_SYS_INST_CACHE_KEY);
    return typeof raw === 'string' ? raw.slice(0, 6000) : '';
  } catch {
    return '';
  }
}

function saveCachedLkpdSystemInstruction(instruction: string): void {
  try {
    localStorage.setItem(LKPD_SYS_INST_CACHE_KEY, instruction.slice(0, 6000));
  } catch {
    // ignore storage errors
  }
}

export async function fetchCloudLkpdSystemInstruction(): Promise<string> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'global'));
    if (snap.exists()) {
      const data = snap.data() as Partial<GlobalSettings>;
      const val = typeof data.lkpdSystemInstruction === 'string' ? data.lkpdSystemInstruction.slice(0, 6000) : '';
      saveCachedLkpdSystemInstruction(val);
      return val;
    }
    return loadCachedLkpdSystemInstruction();
  } catch {
    return loadCachedLkpdSystemInstruction();
  }
}

export async function saveCloudLkpdSystemInstruction(instruction: string): Promise<string> {
  const path = 'settings/global';
  const clean = instruction.replace(/\r\n/g, '\n').trim().slice(0, 6000);
  const updatedAt = new Date().toISOString();
  try {
    const ref = doc(db, 'settings', 'global');
    const existingSnap = await getDoc(ref);
    const baseData: GlobalSettings = existingSnap.exists()
      ? (existingSnap.data() as GlobalSettings)
      : { ...DEFAULT_GLOBAL_SETTINGS };
    const payload: GlobalSettings = {
      ...baseData,
      lkpdSystemInstruction: clean,
      updatedAt,
    };
    await setDoc(ref, payload);
    saveCachedLkpdSystemInstruction(clean);
    return clean;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
    throw error;
  }
}

export async function fetchPublicHeroSlides(): Promise<HeroSlide[]> {
  try {
    const snap = await getDoc(doc(db, 'publicConfig', 'hero'));
    if (!snap.exists()) return loadCachedHeroSlides();
    const data = snap.data() as Partial<PublicHeroConfig>;
    if (!Array.isArray(data.slides)) return [];
    const clean = data.slides
      .filter(
        (s): s is HeroSlide =>
          !!s && typeof s.id === 'string' && typeof s.imageDataUrl === 'string' && s.imageDataUrl.length > 0,
      )
      .slice(0, MAX_HERO_SLIDES);
    saveCachedHeroSlides(clean);
    return clean;
  } catch {
    return loadCachedHeroSlides();
  }
}

export async function savePublicHeroSlides(slides: HeroSlide[]): Promise<void> {
  const path = 'publicConfig/hero';
  const payload: PublicHeroConfig = {
    slides: slides.slice(0, MAX_HERO_SLIDES).map((s) => ({
      id: s.id,
      imageDataUrl: s.imageDataUrl,
      ...(s.caption?.trim() ? { caption: s.caption.trim().slice(0, 120) } : {}),
    })),
    updatedAt: new Date().toISOString(),
  };
  try {
    await setDoc(doc(db, 'publicConfig', 'hero'), payload);
    saveCachedHeroSlides(payload.slides);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// =====================================================================
// MULTI-SEKOLAH (schools) & ADMIN SEKOLAH (admins)
// =====================================================================

const PUBLIC_SCHOOLS_CACHE_KEY = 'edulog_public_schools_v1';
const INLINE_SCHEDULE_MAX_BYTES = 650 * 1024; // ~650 KB -> safe under 920 KB dataUrl Firestore limit

export function loadCachedSchools(): School[] {
  try {
    const raw = localStorage.getItem(PUBLIC_SCHOOLS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (s): s is School => !!s && typeof s.id === 'string' && typeof s.name === 'string',
    );
  } catch {
    return [];
  }
}

export function saveCachedSchools(schools: School[]): void {
  try {
    localStorage.setItem(PUBLIC_SCHOOLS_CACHE_KEY, JSON.stringify(schools));
  } catch {
    // ignore storage quota errors
  }
}

export async function fetchPublicSchools(): Promise<School[]> {
  try {
    const snap = await getDocs(query(collection(db, 'schools'), limit(200)));
    const list = snap.docs
      .map((d) => d.data() as School)
      .filter((s) => !!s && typeof s.id === 'string' && typeof s.name === 'string')
      .sort((a, b) => a.name.localeCompare(b.name, 'id'));
    saveCachedSchools(list);
    return list;
  } catch {
    return loadCachedSchools();
  }
}

export async function saveCloudSchool(school: School): Promise<void> {
  const path = `schools/${school.id}`;
  // Never write adminEmail to public-read schools collection (PII isolation enforced by firestore.rules)
  const payload: Record<string, unknown> = {
    id: school.id,
    name: school.name.trim(),
    educationLevel: school.educationLevel,
    status: school.status,
    createdAt: school.createdAt,
    updatedAt: school.updatedAt,
  };
  if (school.npsn?.trim()) payload.npsn = school.npsn.trim();
  if (school.address?.trim()) payload.address = school.address.trim();
  if (school.city?.trim()) payload.city = school.city.trim();
  if (school.adminUid?.trim()) payload.adminUid = school.adminUid.trim();
  if (school.adminName?.trim()) payload.adminName = school.adminName.trim();
  try {
    await setDoc(doc(db, 'schools', school.id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCloudSchool(schoolId: string): Promise<void> {
  const path = `schools/${schoolId}`;
  try {
    await deleteDoc(doc(db, 'schools', schoolId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function setSchoolAdminRole(params: {
  targetUid: string;
  schoolId: string;
  makeAdmin: boolean;
  schoolName?: string;
  targetName?: string;
}): Promise<void> {
  const now = new Date().toISOString();
  const userPath = `users/${params.targetUid}`;
  try {
    const userPatch: Record<string, unknown> = {
      role: params.makeAdmin ? 'admin' : 'guru',
      status: 'active',
      schoolId: params.schoolId,
      updatedAt: now,
    };
    if (params.schoolName?.trim()) userPatch.schoolName = params.schoolName.trim();
    await updateDoc(doc(db, 'users', params.targetUid), userPatch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }

  const adminPath = `admins/${params.targetUid}`;
  try {
    if (params.makeAdmin) {
      await setDoc(doc(db, 'admins', params.targetUid), {
        uid: params.targetUid,
        schoolId: params.schoolId,
        assignedAt: now,
      });
    } else {
      await deleteDoc(doc(db, 'admins', params.targetUid));
    }
  } catch (error) {
    handleFirestoreError(error, params.makeAdmin ? OperationType.WRITE : OperationType.DELETE, adminPath);
  }

  // Update school document admin metadata when applicable (best-effort)
  try {
    const schoolSnap = await getDoc(doc(db, 'schools', params.schoolId));
    if (schoolSnap.exists()) {
      const existingSchool = schoolSnap.data() as School;
      if (params.makeAdmin) {
        await saveCloudSchool({
          ...existingSchool,
          adminUid: params.targetUid,
          adminName: params.targetName || existingSchool.adminName || '',
          updatedAt: now,
        });
      } else if (existingSchool.adminUid === params.targetUid) {
        await saveCloudSchool({
          ...existingSchool,
          adminUid: '',
          adminName: '',
          updatedAt: now,
        });
      }
    }
  } catch (err) {
    console.warn('[dataAdapter] Sinkronisasi tambahan role admin sekolah gagal:', err);
  }
}

export async function updateUserSchoolAssignment(
  uid: string,
  schoolId: string,
  schoolName: string,
  educationLevel: EducationLevel,
): Promise<void> {
  const now = new Date().toISOString();
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      schoolId,
      schoolName: schoolName.trim(),
      educationLevel,
      updatedAt: now,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
  try {
    const adminRef = doc(db, 'admins', uid);
    const adminSnap = await getDoc(adminRef);
    if (adminSnap.exists()) {
      await setDoc(adminRef, { uid, schoolId, assignedAt: now });
    }
  } catch (err) {
    console.warn('Could not sync admins marker schoolId:', err);
  }
}

// =====================================================================
// DOKUMEN JADWAL RESMI SEKOLAH (officialScheduleFiles)
// =====================================================================

function sanitizeScheduleFileName(fileName: string): string {
  return fileName
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/_{2,}/g, '_')
    .slice(0, 100);
}

const SCHEDULE_CHUNK_CHAR_SIZE = 540_000; // multiple of 4, safely under 600 KB Firestore rule cap
const MAX_SCHEDULE_CHUNKS = 30;
const STORAGE_UPLOAD_TIMEOUT_MS = 6_000;
let storageUnavailableInSession = false;

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error || new Error('Gagal membaca file.'));
    reader.readAsDataURL(file);
  });
}

function base64SliceToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function dataUrlToBlob(dataUrl: string, fallbackMime = 'application/octet-stream'): Blob {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    return new Blob([base64SliceToBytes(dataUrl)], { type: fallbackMime });
  }
  const header = dataUrl.slice(0, commaIdx);
  const mimeMatch = /^data:([^;,]+)/i.exec(header);
  const mime = mimeMatch?.[1] || fallbackMime;
  const payload = dataUrl.slice(commaIdx + 1);
  return new Blob([base64SliceToBytes(payload)], { type: mime });
}

const FIREBASE_STORAGE_ENABLED = import.meta.env.VITE_ENABLE_FIREBASE_STORAGE === 'true';

async function tryUploadToFirebaseStorage(
  path: string,
  file: File,
  mimeType: string,
): Promise<string> {
  if (!FIREBASE_STORAGE_ENABLED || storageUnavailableInSession) {
    throw new Error('storage-unavailable-cached');
  }
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    const uploadTask = (async () => {
      const storageRef = ref(storage, path);
      await uploadBytes(storageRef, file, { contentType: mimeType });
      return getDownloadURL(storageRef);
    })();
    const timeoutTask = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => reject(new Error('storage-timeout')), STORAGE_UPLOAD_TIMEOUT_MS);
    });
    return await Promise.race([uploadTask, timeoutTask]);
  } catch (err) {
    storageUnavailableInSession = true;
    throw err;
  } finally {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
  }
}

async function deleteScheduleChunks(fileId: string): Promise<void> {
  const chunksCol = collection(db, 'officialScheduleFiles', fileId, 'chunks');
  const snap = await getDocs(query(chunksCol, limit(MAX_SCHEDULE_CHUNKS + 5)));
  for (const d of snap.docs) {
    await deleteDoc(d.ref).catch(() => {
      // best-effort chunk cleanup
    });
  }
}

export async function loadOfficialScheduleFileBlob(
  fileDoc: OfficialScheduleFile,
): Promise<Blob | null> {
  const mimeType = fileDoc.mimeType || 'application/octet-stream';

  // 1. Inline dataUrl (small files <= 650 KB)
  if (fileDoc.dataUrl) {
    return dataUrlToBlob(fileDoc.dataUrl, mimeType);
  }

  // 2. Local IndexedDB cache (uploaded locally or previously fetched chunked file)
  const localKey = fileDoc.localFileId || fileDoc.id;
  try {
    const cached = await loadFileFromIndexedDb(localKey);
    if (cached?.blob) return cached.blob;
  } catch {
    // IndexedDB unavailable or missing cache entry
  }

  // 3. Cross-device Firestore chunked subcollection
  if (fileDoc.storageMode === 'firestore_chunked') {
    const chunksCol = collection(db, 'officialScheduleFiles', fileDoc.id, 'chunks');
    const snap = await getDocs(query(chunksCol, limit(MAX_SCHEDULE_CHUNKS + 5)));
    if (snap.empty) return null;
    const sorted = snap.docs
      .map((d) => d.data() as { index?: number; data?: string })
      .filter((c) => typeof c.index === 'number' && typeof c.data === 'string' && c.data.length > 0)
      .sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
    const expectedCount = fileDoc.chunkCount || sorted.length;
    if (sorted.length < expectedCount) {
      return null;
    }
    const byteParts = sorted.map((c) => base64SliceToBytes(c.data!));
    const blob = new Blob(byteParts, { type: mimeType });
    // Cache locally for instant repeat views/downloads with 0 extra Firestore reads
    try {
      const cachedFile = new File([blob], fileDoc.fileName, { type: mimeType });
      await saveFileToIndexedDb(fileDoc.id, cachedFile);
    } catch {
      // non-fatal cache failure
    }
    return blob;
  }

  return null;
}

export async function uploadAndSaveOfficialScheduleFile(params: {
  file: File;
  title: string;
  academicYear: string;
  semester: Semester;
  isPublished: boolean;
  user: UserProfile;
}): Promise<OfficialScheduleFile> {
  const now = new Date().toISOString();
  const id = createSafeId('schf');
  const schoolId = resolveSchoolId(params.user);
  const safeName = sanitizeScheduleFileName(params.file.name);
  const mimeType = params.file.type || 'application/octet-stream';

  const baseRecord: Omit<OfficialScheduleFile, 'storageMode'> = {
    id,
    schoolId,
    title: params.title.trim().slice(0, 180) || params.file.name,
    academicYear: params.academicYear.trim().slice(0, 20) || '2026/2027',
    semester: params.semester,
    fileName: params.file.name.slice(0, 220),
    mimeType: mimeType.slice(0, 120),
    fileSize: params.file.size,
    isPublished: params.isPublished,
    uploadedByUid: params.user.uid,
    uploadedByName: (params.user.fullName || params.user.email || 'Admin').slice(0, 120),
    createdAt: now,
    updatedAt: now,
  };

  // 1. Primary: Firebase Storage (only when VITE_ENABLE_FIREBASE_STORAGE=true)
  if (FIREBASE_STORAGE_ENABLED) {
    try {
      const path = `schools/${schoolId}/officialSchedules/${id}_${safeName}`;
      const downloadUrl = await tryUploadToFirebaseStorage(path, params.file, mimeType);
      const record: OfficialScheduleFile = {
        ...baseRecord,
        storageMode: 'firebase_storage',
        storagePath: path,
        downloadUrl,
      };
      await cloudPutDoc('officialScheduleFiles', record, OperationType.CREATE);
      return record;
    } catch (storageErr) {
      console.warn('Firebase Storage unavailable for official schedule file, using Firestore cloud fallback:', storageErr);
    }
  }

  // 2. Fallback A: inline base64 dataUrl in Firestore for small files (<= 650 KB)
  const encoded = await fileToDataUrl(params.file);
  if (params.file.size <= INLINE_SCHEDULE_MAX_BYTES && encoded && encoded.length <= 920000) {
    const record: OfficialScheduleFile = {
      ...baseRecord,
      storageMode: 'firestore_inline',
      dataUrl: encoded,
    };
    await cloudPutDoc('officialScheduleFiles', record, OperationType.CREATE);
    return record;
  }

  // 3. Fallback B: cross-device Firestore chunked subcollection (650 KB – ~10 MB)
  const commaIdx = encoded.indexOf(',');
  const base64Body = commaIdx >= 0 ? encoded.slice(commaIdx + 1) : encoded;
  const totalChunks = Math.ceil(base64Body.length / SCHEDULE_CHUNK_CHAR_SIZE);

  if (base64Body.length > 0 && totalChunks >= 1 && totalChunks <= MAX_SCHEDULE_CHUNKS) {
    // Create parent as draft first so Guru/BK never see an incomplete file during upload
    const initialRecord: OfficialScheduleFile = {
      ...baseRecord,
      isPublished: false,
      storageMode: 'firestore_chunked',
      chunkCount: totalChunks,
    };
    await cloudPutDoc('officialScheduleFiles', initialRecord, OperationType.CREATE);

    try {
      const BATCH_CONCURRENCY = 3;
      for (let i = 0; i < totalChunks; i += BATCH_CONCURRENCY) {
        const batchJobs: Promise<void>[] = [];
        for (let j = i; j < Math.min(i + BATCH_CONCURRENCY, totalChunks); j++) {
          const start = j * SCHEDULE_CHUNK_CHAR_SIZE;
          const slice = base64Body.slice(start, start + SCHEDULE_CHUNK_CHAR_SIZE);
          const chunkId = `chunk_${String(j).padStart(2, '0')}`;
          const chunkRef = doc(db, 'officialScheduleFiles', id, 'chunks', chunkId);
          batchJobs.push(setDoc(chunkRef, { fileId: id, index: j, data: slice }));
        }
        await Promise.all(batchJobs);
      }

      // Publish parent doc once all chunks are safely persisted
      const finalRecord: OfficialScheduleFile = {
        ...initialRecord,
        isPublished: params.isPublished,
        updatedAt: new Date().toISOString(),
      };
      if (params.isPublished) {
        await cloudPutDoc('officialScheduleFiles', finalRecord, OperationType.UPDATE);
      }
      // Cache locally for instant admin preview/download
      try {
        await saveFileToIndexedDb(id, params.file);
      } catch {
        // non-fatal local cache failure
      }
      return finalRecord;
    } catch (chunkErr) {
      console.error('Chunked Firestore upload failed, cleaning up partial document:', chunkErr);
      await deleteScheduleChunks(id).catch(() => {});
      await cloudDeleteDoc('officialScheduleFiles', id).catch(() => {});
    }
  }

  // 4. Last-resort local IndexedDB fallback (only if chunked Firestore write failed or exceeded max chunks)
  await saveFileToIndexedDb(id, params.file);
  const localRecord: OfficialScheduleFile = {
    ...baseRecord,
    storageMode: 'indexeddb',
    localFileId: id,
  };
  await cloudPutDoc('officialScheduleFiles', localRecord, OperationType.CREATE);
  return localRecord;
}

export async function togglePublishOfficialScheduleFile(
  fileDoc: OfficialScheduleFile,
  isPublished: boolean,
): Promise<OfficialScheduleFile> {
  const updated: OfficialScheduleFile = {
    ...fileDoc,
    isPublished,
    updatedAt: new Date().toISOString(),
  };
  await cloudPutDoc('officialScheduleFiles', updated, OperationType.UPDATE);
  return updated;
}

export async function deleteOfficialScheduleFile(fileDoc: OfficialScheduleFile): Promise<void> {
  // Delete chunk subcollection BEFORE parent doc so Master Gate rules pass
  if (fileDoc.storageMode === 'firestore_chunked' || (fileDoc.chunkCount || 0) > 0) {
    try {
      await deleteScheduleChunks(fileDoc.id);
    } catch {
      // ignore missing chunks
    }
  }
  if (fileDoc.storagePath) {
    try {
      await deleteObject(ref(storage, fileDoc.storagePath));
    } catch {
      // ignore missing storage object
    }
  }
  const localKeys = new Set([fileDoc.id, ...(fileDoc.localFileId ? [fileDoc.localFileId] : [])]);
  for (const key of localKeys) {
    try {
      await deleteFileFromIndexedDb(key);
    } catch {
      // ignore missing IndexedDB blob
    }
  }
  await cloudDeleteDoc('officialScheduleFiles', fileDoc.id);
}

export async function fetchCloudSnapshotForUser(user: UserProfile): Promise<AppDataSnapshot> {
  const isSuperAdmin = isSuperAdminUser(user);
  const isAdmin = isSuperAdmin || user.role === 'admin';
  const isBk = user.role === 'bk' && user.status === 'active';
  const uid = user.uid;
  const schoolId = resolveSchoolId(user);

  const loadScoped = async <T,>(
    colName: string,
    cap = 200,
    allowSchoolWideForBk = false,
  ): Promise<T[]> => {
    try {
      const q = isSuperAdmin
        ? query(collection(db, colName), limit(cap))
        : isAdmin || (isBk && allowSchoolWideForBk)
          ? query(collection(db, colName), where('ownerId', '==', uid), limit(cap))
          : query(collection(db, colName), where('ownerId', '==', uid), limit(cap));
      // For Admin Sekolah / BK on classes, students, attendance, allow reading all only if super admin,
      // otherwise fallback cleanly to scoped list matching firestore rules.
      if (!isSuperAdmin && (isAdmin || (isBk && allowSchoolWideForBk))) {
        try {
          const allSnap = await getDocs(query(collection(db, colName), limit(cap)));
          return allSnap.docs.map((d) => d.data() as T);
        } catch {
          const ownSnap = await getDocs(q);
          return ownSnap.docs.map((d) => d.data() as T);
        }
      }
      const snap = await getDocs(q);
      return snap.docs.map((d) => d.data() as T);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, colName);
    }
  };

  const loadOptionalSafe = async <T,>(fn: () => Promise<T[]>): Promise<T[]> => {
    try {
      return await fn();
    } catch (err) {
      console.warn('Optional collection fetch skipped:', err);
      return [];
    }
  };

  const loadSchoolIsolated = async <T,>(colName: string, cap = 300): Promise<T[]> =>
    loadOptionalSafe(async () => {
      const q = isSuperAdmin
        ? query(collection(db, colName), limit(cap))
        : query(collection(db, colName), where('schoolId', '==', schoolId), limit(cap));
      const snap = await getDocs(q);
      return snap.docs.map((d) => d.data() as T);
    });

  // Always scoped to the signed-in user's own schoolId (including Admin Pusat),
  // so each school admin independently owns and approves their own school's calendar.
  const loadOwnSchoolOnly = async <T,>(colName: string, cap = 100): Promise<T[]> =>
    loadOptionalSafe(async () => {
      const q = query(collection(db, colName), where('schoolId', '==', schoolId), limit(cap));
      const snap = await getDocs(q);
      return snap.docs.map((d) => d.data() as T);
    });

  let users: UserProfile[] = [user];
  if (isSuperAdmin) {
    try {
      const snap = await getDocs(query(collection(db, 'users'), limit(300)));
      users = snap.docs.map((d) => d.data() as UserProfile);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'users');
    }
  } else if (isAdmin) {
    users = await loadOptionalSafe(async () => {
      const snap = await getDocs(
        query(collection(db, 'users'), where('schoolId', '==', schoolId), limit(200)),
      );
      const list = snap.docs.map((d) => d.data() as UserProfile);
      return list.some((u) => u.uid === user.uid) ? list : [user, ...list];
    });
    if (users.length === 0) users = [user];
  }

  let auditLogs: AuditLog[] = [];
  if (isSuperAdmin) {
    try {
      const snap = await getDocs(query(collection(db, 'auditLogs'), limit(100)));
      auditLogs = snap.docs
        .map((d) => d.data() as AuditLog)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    } catch {
      auditLogs = [];
    }
  }

  const loadPersonalSafe = async <T,>(colName: string, cap = 150): Promise<T[]> =>
    loadOptionalSafe(async () => {
      const q = isSuperAdmin
        ? query(collection(db, colName), limit(cap))
        : query(collection(db, colName), where('ownerId', '==', uid), limit(cap));
      const snap = await getDocs(q);
      return snap.docs.map((d) => d.data() as T);
    });

  const [
    settings,
    schools,
    masterClasses,
    masterStudents,
    classes,
    students,
    learningObjectives,
    attendance,
    grades,
    journals,
    bkCases,
    schoolCalendars,
    calendarAnalyses,
    teacherCalendarEvents,
    effectiveWeeks,
    curriculumPlans,
    lessonPlans,
    teachingSchedulesOfficial,
    teachingSchedulesSchoolAdmin,
    officialScheduleFiles,
    documentTemplates,
    adminArchives,
    documentRevisions,
    tpAtpMappings,
    learningMaterials,
    protaPromesConfigs,
  ] = await Promise.all([
    fetchCloudGlobalSettings(),
    fetchPublicSchools(),
    loadSchoolIsolated<MasterClass>('masterClasses', 150),
    loadSchoolIsolated<MasterStudent>('masterStudents', 600),
    loadScoped<SchoolClass>('classes', 100, true),
    loadScoped<Student>('students', 500, true),
    isBk ? Promise.resolve<LearningObjective[]>([]) : loadScoped<LearningObjective>('learningObjectives', 150),
    loadScoped<AttendanceSheet>('attendance', 500, true),
    isBk ? Promise.resolve<StudentGrade[]>([]) : loadScoped<StudentGrade>('grades', 1000),
    isBk ? Promise.resolve<TeachingJournal[]>([]) : loadScoped<TeachingJournal>('journals', 150),
    isAdmin || isBk ? loadSchoolIsolated<BkCase>('bkCases', 200) : Promise.resolve<BkCase[]>([]),
    isAdmin
      ? loadOwnSchoolOnly<SchoolCalendar>('schoolCalendars', 50)
      : loadOptionalSafe(async () => {
          const q = query(
            collection(db, 'schoolCalendars'),
            where('schoolId', '==', schoolId),
            where('status', '==', 'published'),
            limit(50),
          );
          const snap = await getDocs(q);
          return snap.docs.map((d) => d.data() as SchoolCalendar);
        }),
    isAdmin
      ? loadOwnSchoolOnly<CalendarAnalysisRecord>('calendarAnalyses', 50)
      : Promise.resolve<CalendarAnalysisRecord[]>([]),
    isAdmin
      ? loadOwnSchoolOnly<TeacherCalendarEvent>('teacherCalendarEvents', 150)
      : Promise.resolve<TeacherCalendarEvent[]>([]),
    isBk ? Promise.resolve<EffectiveWeekPlan[]>([]) : loadPersonalSafe<EffectiveWeekPlan>('effectiveWeeks', 50),
    isBk ? Promise.resolve<CurriculumPlan[]>([]) : loadPersonalSafe<CurriculumPlan>('curriculumPlans', 150),
    isBk ? Promise.resolve<LessonPlan[]>([]) : loadPersonalSafe<LessonPlan>('lessonPlans', 200),
    loadOptionalSafe(async () => {
      const q = isSuperAdmin
        ? query(collection(db, 'teachingSchedules'), where('isOfficial', '==', true), limit(100))
        : isAdmin
          ? query(collection(db, 'teachingSchedules'), where('schoolId', '==', schoolId), limit(100))
          : query(
              collection(db, 'teachingSchedules'),
              where('schoolId', '==', schoolId),
              where('isOfficial', '==', true),
              where('status', '==', 'final'),
              limit(50),
            );
      const snap = await getDocs(q);
      return snap.docs.map((d) => d.data() as TeachingSchedule);
    }),
    isSuperAdmin
      ? loadPersonalSafe<TeachingSchedule>('teachingSchedules', 50)
      : Promise.resolve<TeachingSchedule[]>([]),
    loadOptionalSafe(async () => {
      const q = isSuperAdmin
        ? query(collection(db, 'officialScheduleFiles'), limit(100))
        : isAdmin
          ? query(collection(db, 'officialScheduleFiles'), where('schoolId', '==', schoolId), limit(100))
          : query(
              collection(db, 'officialScheduleFiles'),
              where('schoolId', '==', schoolId),
              where('isPublished', '==', true),
              limit(50),
            );
      const snap = await getDocs(q);
      return snap.docs
        .map((d) => d.data() as OfficialScheduleFile)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }),
    isBk ? Promise.resolve<DocumentTemplate[]>([]) : loadPersonalSafe<DocumentTemplate>('documentTemplates', 100),
    isBk ? Promise.resolve<AdminArchiveItem[]>([]) : loadPersonalSafe<AdminArchiveItem>('adminArchives', 200),
    isBk ? Promise.resolve<DocumentRevision[]>([]) : loadPersonalSafe<DocumentRevision>('documentRevisions', 200),
    isBk ? Promise.resolve<TpAtpMappingDoc[]>([]) : loadPersonalSafe<TpAtpMappingDoc>('tpAtpMappings', 60),
    isBk ? Promise.resolve<LearningMaterial[]>([]) : loadPersonalSafe<LearningMaterial>('learningMaterials', 150),
    isBk ? Promise.resolve<ProtaPromesCloudRecord[]>([]) : loadPersonalSafe<ProtaPromesCloudRecord>('protaPromesConfigs', 50),
  ]);

  const scheduleMap = new Map<string, TeachingSchedule>();
  [...teachingSchedulesOfficial, ...teachingSchedulesSchoolAdmin].forEach((sch) => {
    if (isSuperAdmin || (sch.schoolId || DEFAULT_SCHOOL_ID) === schoolId) {
      scheduleMap.set(sch.id, sch);
    }
  });

  // In-memory safety filter so even legacy docs never cross school boundaries for non-Super Admin
  const sameSchoolFilter = <T extends { schoolId?: string }>(items: T[]): T[] =>
    isSuperAdmin ? items : items.filter((item) => (item.schoolId || DEFAULT_SCHOOL_ID) === schoolId);
  const ownSchoolOnly = <T extends { schoolId?: string }>(items: T[]): T[] =>
    items.filter((item) => (item.schoolId || DEFAULT_SCHOOL_ID) === schoolId);

  return {
    users,
    settings,
    schools,
    masterClasses: sameSchoolFilter(masterClasses),
    masterStudents: sameSchoolFilter(masterStudents),
    classes,
    students,
    learningObjectives,
    attendance,
    grades,
    journals,
    bkCases: sameSchoolFilter(bkCases),
    auditLogs,
    schoolCalendars: ownSchoolOnly(schoolCalendars),
    calendarAnalyses: ownSchoolOnly(calendarAnalyses),
    teacherCalendarEvents: ownSchoolOnly(teacherCalendarEvents),
    effectiveWeeks,
    curriculumPlans,
    lessonPlans,
    teachingSchedules: Array.from(scheduleMap.values()),
    officialScheduleFiles: sameSchoolFilter(officialScheduleFiles),
    documentTemplates,
    adminArchives,
    documentRevisions,
    tpAtpMappings,
    learningMaterials,
    protaPromesConfigs,
  };
}

export async function seedCloudWorkspaceForTeacher(user: UserProfile): Promise<void> {
  // Creates classes first so Firestore rules exists()/get() checks succeed for child docs
  const seeded = buildSeedTeacherData(user.uid, user.fullName, user.nip);
  const schoolId = resolveSchoolId(user);

  for (const cls of seeded.classes) {
    await setDoc(doc(db, 'classes', cls.id), { ...cls, schoolId });
  }
  await Promise.all([
    ...seeded.students.map((s) => setDoc(doc(db, 'students', s.id), s)),
    ...seeded.learningObjectives.map((tp) => setDoc(doc(db, 'learningObjectives', tp.id), tp)),
    ...seeded.attendance.map((a) => setDoc(doc(db, 'attendance', a.id), a)),
    ...seeded.grades.map((g) => setDoc(doc(db, 'grades', g.id), g)),
    ...seeded.journals.map((j) => setDoc(doc(db, 'journals', j.id), j)),
  ]);
}

export async function seedCloudMasterData(schoolId: string = DEFAULT_SCHOOL_ID): Promise<{
  masterClasses: MasterClass[];
  masterStudents: MasterStudent[];
}> {
  const { masterClasses, masterStudents } = createDefaultMasterData();
  const scopedClasses = masterClasses.map((mc) => ({ ...mc, schoolId }));
  const scopedStudents = masterStudents.map((ms) => ({ ...ms, schoolId }));
  // Create masterClasses first so masterStudents rule exists() check passes
  for (const mc of scopedClasses) {
    await setDoc(doc(db, 'masterClasses', mc.id), mc);
  }
  await Promise.all(scopedStudents.map((ms) => setDoc(doc(db, 'masterStudents', ms.id), ms)));
  return { masterClasses: scopedClasses, masterStudents: scopedStudents };
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

export async function cloudPutDoc<T extends { id: string }>(
  colName: string,
  payload: T,
  operation: OperationType = OperationType.WRITE,
): Promise<void> {
  const path = `${colName}/${payload.id}`;
  try {
    await setDoc(doc(db, colName, payload.id), stripUndefinedDeep(payload));
  } catch (error) {
    handleFirestoreError(error, operation, path);
  }
}

export async function fetchCloudDocRaw(
  colName: string,
  id: string,
): Promise<Record<string, unknown> | null> {
  const snap = await getDoc(doc(db, colName, id));
  if (!snap.exists()) return null;
  return snap.data() as Record<string, unknown>;
}

export async function cloudDeleteDoc(colName: string, id: string): Promise<void> {
  const path = `${colName}/${id}`;
  try {
    await deleteDoc(doc(db, colName, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function appendCloudAuditLog(
  actor: UserProfile,
  action: string,
  target: string,
  details: string,
): Promise<AuditLog> {
  const entry: AuditLog = {
    id: createSafeId('log'),
    actorUid: actor.uid,
    actorName: actor.fullName,
    action,
    target,
    details,
    createdAt: new Date().toISOString(),
  };
  try {
    await setDoc(doc(db, 'auditLogs', entry.id), entry);
  } catch (err) {
    console.warn('[dataAdapter] Gagal menulis audit log ke cloud:', err);
  }
  return entry;
}

export function buildDefaultUserProfile(
  uid: string,
  email: string,
  overrides: Partial<UserProfile> & { fullName: string; schoolName: string },
  registrationMode: 'auto' | 'approval',
): UserProfile {
  const isAdminEmail = email.toLowerCase() === ADMIN_EMAIL.toLowerCase();
  const requestedRole = overrides.role === 'bk' ? 'bk' : 'guru';
  const role = isAdminEmail ? 'admin' : requestedRole;
  // Guru BK accounts always start as pending so Admin strictly controls who can log in as BK
  const status = isAdminEmail
    ? 'active'
    : role === 'bk'
      ? 'pending'
      : registrationMode === 'auto'
        ? 'active'
        : 'pending';
  const now = new Date().toISOString();
  return {
    uid,
    email,
    fullName: overrides.fullName.trim(),
    nip: overrides.nip?.trim() || '',
    schoolId: overrides.schoolId?.trim() || DEFAULT_SCHOOL_ID,
    schoolName: overrides.schoolName.trim(),
    educationLevel: overrides.educationLevel || 'SMP',
    subject:
      overrides.subject?.trim() || (role === 'bk' ? 'Bimbingan & Konseling' : 'Matematika'),
    role,
    status,
    avatarUrl: overrides.avatarUrl || '',
    letterhead: overrides.letterhead || {
      ...DEFAULT_LETTERHEAD,
      schoolName: overrides.schoolName.trim().toUpperCase(),
      teacherName: overrides.fullName.trim(),
      teacherNip: overrides.nip?.trim() || '-',
    },
    createdAt: now,
    updatedAt: now,
  };
}

// =====================================================================
// HYBRID BACKUP CONFIG, MANIFESTS & SYNC LOGS (Cloud Firestore)
// =====================================================================

export async function fetchCloudBackupConfig(
  schoolId: string,
): Promise<SchoolBackupConfig | null> {
  try {
    const snap = await getDoc(doc(db, 'systemBackupConfig', schoolId));
    return snap.exists() ? (snap.data() as SchoolBackupConfig) : null;
  } catch {
    return null;
  }
}

export async function saveCloudBackupConfig(config: SchoolBackupConfig): Promise<void> {
  const path = `systemBackupConfig/${config.schoolId}`;
  try {
    await setDoc(doc(db, 'systemBackupConfig', config.schoolId), stripUndefinedDeep(config));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchCloudBackupRecords(
  schoolId: string,
  maxItems = 50,
): Promise<BackupManifest[]> {
  try {
    const q = query(
      collection(db, 'backupRecords'),
      where('schoolId', '==', schoolId),
      limit(maxItems),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as BackupManifest)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch {
    return [];
  }
}

export async function saveCloudBackupRecord(manifest: BackupManifest): Promise<void> {
  const path = `backupRecords/${manifest.backupId}`;
  try {
    await setDoc(doc(db, 'backupRecords', manifest.backupId), stripUndefinedDeep(manifest));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCloudBackupRecord(backupId: string): Promise<void> {
  const path = `backupRecords/${backupId}`;
  try {
    await deleteDoc(doc(db, 'backupRecords', backupId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function appendCloudSyncLog(entry: HybridActivityLog): Promise<void> {
  try {
    await setDoc(doc(db, 'syncLogs', entry.id), stripUndefinedDeep(entry));
  } catch (err) {
    console.warn('[dataAdapter] Gagal menulis sync log ke cloud:', err);
  }
}

export async function fetchCloudSyncLogs(
  user: UserProfile,
  maxItems = 150,
): Promise<HybridActivityLog[]> {
  try {
    const isAdmin = user.role === 'admin' || user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase();
    const q = isAdmin
      ? query(collection(db, 'syncLogs'), limit(maxItems))
      : query(collection(db, 'syncLogs'), where('userId', '==', user.uid), limit(maxItems));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as HybridActivityLog)
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  } catch {
    return [];
  }
}

