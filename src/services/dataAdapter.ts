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
import { buildSeedTeacherData, createInitialSeedSnapshot } from '../data/seedData';
import {
  ADMIN_EMAIL,
  createSafeId,
  DEFAULT_GLOBAL_SETTINGS,
  DEFAULT_LETTERHEAD,
  type AppDataSnapshot,
  type AttendanceSheet,
  type GlobalSettings,
  type LearningObjective,
  type SchoolClass,
  type Student,
  type StudentGrade,
  type TeachingJournal,
  type UserProfile,
  type AuditLog,
} from '../types/edulog';

const LOCAL_STORAGE_KEY = 'edulog_pro_local_db_v1';
const DRAFT_PREFIX = 'edulog_pro_draft_';

export function loadLocalSnapshot(): AppDataSnapshot {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AppDataSnapshot;
      if (parsed && Array.isArray(parsed.users) && parsed.classes) {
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

// Offline draft auto-save helpers
export function saveDraft<T>(key: string, payload: T): void {
  try {
    localStorage.setItem(
      `${DRAFT_PREFIX}${key}`,
      JSON.stringify({ payload, savedAt: new Date().toISOString() }),
    );
  } catch {
    // ignore
  }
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

export async function fetchCloudGlobalSettings(): Promise<GlobalSettings> {
  const path = 'settings/global';
  try {
    const snap = await getDoc(doc(db, 'settings', 'global'));
    if (snap.exists()) return snap.data() as GlobalSettings;
    return { ...DEFAULT_GLOBAL_SETTINGS };
  } catch {
    return { ...DEFAULT_GLOBAL_SETTINGS };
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
  try {
    await setDoc(doc(db, 'settings', 'global'), {
      ...settings,
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchCloudSnapshotForUser(user: UserProfile): Promise<AppDataSnapshot> {
  const isAdmin = user.role === 'admin' || user.email === ADMIN_EMAIL;
  const uid = user.uid;

  const loadScoped = async <T,>(colName: string, cap = 200): Promise<T[]> => {
    try {
      const q = isAdmin
        ? query(collection(db, colName), limit(cap))
        : query(collection(db, colName), where('ownerId', '==', uid), limit(cap));
      const snap = await getDocs(q);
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

  const [settings, classes, students, learningObjectives, attendance, grades, journals] =
    await Promise.all([
      fetchCloudGlobalSettings(),
      loadScoped<SchoolClass>('classes', 50),
      loadScoped<Student>('students', 250),
      loadScoped<LearningObjective>('learningObjectives', 150),
      loadScoped<AttendanceSheet>('attendance', 200),
      loadScoped<StudentGrade>('grades', 250),
      loadScoped<TeachingJournal>('journals', 150),
    ]);

  return {
    users,
    settings,
    classes,
    students,
    learningObjectives,
    attendance,
    grades,
    journals,
    auditLogs,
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

export async function cloudPutDoc<T extends { id: string }>(
  colName: string,
  payload: T,
  operation: OperationType = OperationType.WRITE,
): Promise<void> {
  const path = `${colName}/${payload.id}`;
  try {
    await setDoc(doc(db, colName, payload.id), payload);
  } catch (error) {
    handleFirestoreError(error, operation, path);
  }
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
  const now = new Date().toISOString();
  return {
    uid,
    email,
    fullName: overrides.fullName.trim(),
    nip: overrides.nip?.trim() || '',
    schoolName: overrides.schoolName.trim(),
    educationLevel: overrides.educationLevel || 'SMP',
    subject: overrides.subject?.trim() || 'Matematika',
    role: isAdminEmail ? 'admin' : 'guru',
    status: isAdminEmail || registrationMode === 'auto' ? 'active' : 'pending',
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
