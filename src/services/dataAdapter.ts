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
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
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
  extractPublicDeveloperProfile,
  type AdminArchiveItem,
  type AppDataSnapshot,
  type AttendanceSheet,
  type AuditLog,
  type BkCase,
  type CalendarAnalysisRecord,
  type CurriculumPlan,
  type DocumentRevision,
  type DocumentTemplate,
  type EffectiveWeekPlan,
  type GlobalSettings,
  type HeroSlide,
  type LearningMaterial,
  type LearningObjective,
  type LessonPlan,
  type MasterClass,
  type MasterStudent,
  type PublicDeveloperProfile,
  type PublicHeroConfig,
  type SchoolCalendar,
  type SchoolClass,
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
  const payload: GlobalSettings = {
    ...settings,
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

export async function fetchCloudSnapshotForUser(user: UserProfile): Promise<AppDataSnapshot> {
  const isAdmin = user.role === 'admin' || user.email === ADMIN_EMAIL;
  const isBk = user.role === 'bk' && user.status === 'active';
  const uid = user.uid;

  const loadScoped = async <T,>(
    colName: string,
    cap = 200,
    allowSchoolWideForBk = false,
  ): Promise<T[]> => {
    try {
      const q =
        isAdmin || (isBk && allowSchoolWideForBk)
          ? query(collection(db, colName), limit(cap))
          : query(collection(db, colName), where('ownerId', '==', uid), limit(cap));
      const snap = await getDocs(q);
      return snap.docs.map((d) => d.data() as T);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, colName);
    }
  };

  const loadCollectionAll = async <T,>(colName: string, cap = 300): Promise<T[]> => {
    try {
      const snap = await getDocs(query(collection(db, colName), limit(cap)));
      return snap.docs.map((d) => d.data() as T);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, colName);
    }
  };

  let users: UserProfile[] = [user];
  if (isAdmin) {
    try {
      const snap = await getDocs(query(collection(db, 'users'), limit(100)));
      users = snap.docs.map((d) => d.data() as UserProfile);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'users');
    }
  }

  let auditLogs: AuditLog[] = [];
  if (isAdmin) {
    try {
      const snap = await getDocs(query(collection(db, 'auditLogs'), limit(100)));
      auditLogs = snap.docs
        .map((d) => d.data() as AuditLog)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'auditLogs');
    }
  }

  const schoolId = resolveSchoolId(user);

  const loadOptionalSafe = async <T,>(fn: () => Promise<T[]>): Promise<T[]> => {
    try {
      return await fn();
    } catch (err) {
      console.warn('Optional collection fetch skipped:', err);
      return [];
    }
  };

  const loadSchoolShared = async <T,>(colName: string, cap = 100): Promise<T[]> =>
    loadOptionalSafe(async () => {
      const q = isAdmin
        ? query(collection(db, colName), limit(cap))
        : query(collection(db, colName), where('schoolId', '==', schoolId), limit(cap));
      const snap = await getDocs(q);
      return snap.docs.map((d) => d.data() as T);
    });

  const loadPersonalSafe = async <T,>(colName: string, cap = 150): Promise<T[]> =>
    loadOptionalSafe(async () => {
      const q = isAdmin
        ? query(collection(db, colName), limit(cap))
        : query(collection(db, colName), where('ownerId', '==', uid), limit(cap));
      const snap = await getDocs(q);
      return snap.docs.map((d) => d.data() as T);
    });

  const [
    settings,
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
    teachingSchedulesPersonal,
    documentTemplates,
    adminArchives,
    documentRevisions,
    tpAtpMappings,
    learningMaterials,
  ] = await Promise.all([
    fetchCloudGlobalSettings(),
    loadCollectionAll<MasterClass>('masterClasses', 100),
    loadCollectionAll<MasterStudent>('masterStudents', 500),
    loadScoped<SchoolClass>('classes', 100, true),
    loadScoped<Student>('students', 500, true),
    isBk ? Promise.resolve<LearningObjective[]>([]) : loadScoped<LearningObjective>('learningObjectives', 150),
    loadScoped<AttendanceSheet>('attendance', 500, true),
    isBk ? Promise.resolve<StudentGrade[]>([]) : loadScoped<StudentGrade>('grades', 1000),
    isBk ? Promise.resolve<TeachingJournal[]>([]) : loadScoped<TeachingJournal>('journals', 150),
    isAdmin || isBk ? loadCollectionAll<BkCase>('bkCases', 200) : Promise.resolve<BkCase[]>([]),
    isBk
      ? Promise.resolve<SchoolCalendar[]>([])
      : isAdmin
        ? loadSchoolShared<SchoolCalendar>('schoolCalendars', 50)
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
      ? loadOptionalSafe(async () => {
          const q = query(collection(db, 'calendarAnalyses'), limit(50));
          const snap = await getDocs(q);
          return snap.docs.map((d) => d.data() as CalendarAnalysisRecord);
        })
      : Promise.resolve<CalendarAnalysisRecord[]>([]),
    isBk ? Promise.resolve<TeacherCalendarEvent[]>([]) : loadPersonalSafe<TeacherCalendarEvent>('teacherCalendarEvents', 150),
    isBk ? Promise.resolve<EffectiveWeekPlan[]>([]) : loadPersonalSafe<EffectiveWeekPlan>('effectiveWeeks', 50),
    isBk ? Promise.resolve<CurriculumPlan[]>([]) : loadPersonalSafe<CurriculumPlan>('curriculumPlans', 150),
    isBk ? Promise.resolve<LessonPlan[]>([]) : loadPersonalSafe<LessonPlan>('lessonPlans', 200),
    isBk
      ? Promise.resolve<TeachingSchedule[]>([])
      : loadOptionalSafe(async () => {
          const q = isAdmin
            ? query(collection(db, 'teachingSchedules'), where('isOfficial', '==', true), limit(50))
            : query(
                collection(db, 'teachingSchedules'),
                where('schoolId', '==', schoolId),
                where('isOfficial', '==', true),
                limit(50),
              );
          const snap = await getDocs(q);
          return snap.docs.map((d) => d.data() as TeachingSchedule);
        }),
    isBk ? Promise.resolve<TeachingSchedule[]>([]) : loadPersonalSafe<TeachingSchedule>('teachingSchedules', 50),
    isBk ? Promise.resolve<DocumentTemplate[]>([]) : loadPersonalSafe<DocumentTemplate>('documentTemplates', 100),
    isBk ? Promise.resolve<AdminArchiveItem[]>([]) : loadPersonalSafe<AdminArchiveItem>('adminArchives', 200),
    isBk ? Promise.resolve<DocumentRevision[]>([]) : loadPersonalSafe<DocumentRevision>('documentRevisions', 200),
    isBk ? Promise.resolve<TpAtpMappingDoc[]>([]) : loadPersonalSafe<TpAtpMappingDoc>('tpAtpMappings', 60),
    isBk ? Promise.resolve<LearningMaterial[]>([]) : loadPersonalSafe<LearningMaterial>('learningMaterials', 150),
  ]);

  const scheduleMap = new Map<string, TeachingSchedule>();
  [...teachingSchedulesOfficial, ...teachingSchedulesPersonal].forEach((sch) => {
    scheduleMap.set(sch.id, sch);
  });

  return {
    users,
    settings,
    masterClasses,
    masterStudents,
    classes,
    students,
    learningObjectives,
    attendance,
    grades,
    journals,
    bkCases,
    auditLogs,
    schoolCalendars,
    calendarAnalyses,
    teacherCalendarEvents,
    effectiveWeeks,
    curriculumPlans,
    lessonPlans,
    teachingSchedules: Array.from(scheduleMap.values()),
    documentTemplates,
    adminArchives,
    documentRevisions,
    tpAtpMappings,
    learningMaterials,
  };
}

export async function seedCloudWorkspaceForTeacher(user: UserProfile): Promise<void> {
  // Creates classes first so Firestore rules exists()/get() checks succeed for child docs
  const seeded = buildSeedTeacherData(user.uid, user.fullName, user.nip);

  for (const cls of seeded.classes) {
    await setDoc(doc(db, 'classes', cls.id), cls);
  }
  await Promise.all([
    ...seeded.students.map((s) => setDoc(doc(db, 'students', s.id), s)),
    ...seeded.learningObjectives.map((tp) => setDoc(doc(db, 'learningObjectives', tp.id), tp)),
    ...seeded.attendance.map((a) => setDoc(doc(db, 'attendance', a.id), a)),
    ...seeded.grades.map((g) => setDoc(doc(db, 'grades', g.id), g)),
    ...seeded.journals.map((j) => setDoc(doc(db, 'journals', j.id), j)),
  ]);
}

export async function seedCloudMasterData(): Promise<{
  masterClasses: MasterClass[];
  masterStudents: MasterStudent[];
}> {
  const { masterClasses, masterStudents } = createDefaultMasterData();
  // Create masterClasses first so masterStudents rule exists() check passes
  for (const mc of masterClasses) {
    await setDoc(doc(db, 'masterClasses', mc.id), mc);
  }
  await Promise.all(masterStudents.map((ms) => setDoc(doc(db, 'masterStudents', ms.id), ms)));
  return { masterClasses, masterStudents };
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
  } catch {
    // non-fatal for user UX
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
  } catch {
    // non-fatal telemetry write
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

